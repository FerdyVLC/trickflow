-- Temporada: ficha única de cada rider, resultados publicados y rankings con puntos por evento.
-- Las fichas se crean y se enlazan solas al apuntar riders. No guardan ningún dato personal: solo nombre y club.

-- Clave para comparar nombres sin acentos, mayúsculas ni signos
create or replace function public.name_key(t text) returns text language sql immutable set search_path = public as $$
  select trim(regexp_replace(translate(lower(coalesce(t, '')), 'áàäâãéèëêíìïîóòöôõúùüûñç', 'aaaaaeeeeiiiiooooouuuunc'), '[^[:alnum:]]+', ' ', 'g'));
$$;

-- Cada organizador tiene sus propias fichas
create table public.riders (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null check (char_length(name) between 1 and 120),
  club text check (char_length(club) <= 120),
  keys text[] not null default '{}',      -- nombres con los que se le reconoce (el suyo y los de las fichas unidas)
  created_at timestamptz not null default now()
);
create index on public.riders (owner_id);
create index on public.riders using gin (keys);

alter table public.athletes add column rider_id uuid references public.riders(id) on delete set null;
create index on public.athletes (rider_id);

-- El nombre de la ficha siempre está entre sus claves
create or replace function public.rider_keys() returns trigger language plpgsql set search_path = public as $$
begin
  if not name_key(new.name) = any(new.keys) then new.keys := new.keys || name_key(new.name); end if;
  return new;
end $$;
create trigger riders_keys before insert or update on public.riders for each row execute function public.rider_keys();

-- Enlaza cada rider del evento con su ficha, o la crea.
-- Dos personas de la misma categoría nunca comparten ficha, aunque se llamen igual.
create or replace function public.link_rider() returns trigger language plpgsql security definer set search_path = public as $$
declare o uuid; k text := name_key(new.name); r uuid;
begin
  select owner_id into o from events where id = new.event_id;
  if tg_op = 'UPDATE' then
    if new.rider_id is distinct from old.rider_id and new.rider_id is not null then
      if not exists (select 1 from riders where id = new.rider_id and owner_id = o) then raise exception 'La ficha es de otra organización'; end if;
      return new;
    end if;
    -- La ficha se ha borrado: no se vuelve a crear
    if new.rider_id is null and old.rider_id is not null then return new; end if;
    if new.rider_id is not null and name_key(old.name) = k then
      -- Corrige acentos o mayúsculas en la ficha si solo tiene esta participación
      if new.name <> old.name and not exists (select 1 from athletes where rider_id = new.rider_id and id <> new.id) then
        update riders set name = new.name where id = new.rider_id;
      end if;
      return new;
    end if;
  end if;
  select x.id into r from riders x
    where x.owner_id = o and x.keys @> array[k]
      and not exists (select 1 from athletes a where a.rider_id = x.id and a.category_id = new.category_id and a.id <> new.id)
    order by (name_key(x.club) = name_key(new.club)) desc, x.created_at, x.id limit 1;
  if r is null and tg_op = 'UPDATE' and new.rider_id is not null and not exists (select 1 from athletes where rider_id = new.rider_id and id <> new.id) then
    -- Era una errata en un rider sin más participaciones: se corrige su ficha
    update riders set name = new.name, keys = '{}' where id = new.rider_id;
    return new;
  end if;
  if r is null then insert into riders (owner_id, name, club) values (o, new.name, new.club) returning id into r; end if;
  new.rider_id := r;
  return new;
end $$;
create trigger athletes_link before insert or update of name, rider_id on public.athletes for each row execute function public.link_rider();

-- Una ficha sin participaciones no se conserva
create or replace function public.drop_empty_rider() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.rider_id is not null and (tg_op = 'DELETE' or new.rider_id is distinct from old.rider_id) then
    delete from riders r where r.id = old.rider_id and not exists (select 1 from athletes a where a.rider_id = r.id);
  end if;
  return null;
end $$;
create trigger athletes_unlink after delete or update of name, rider_id on public.athletes for each row execute function public.drop_empty_rider();
revoke execute on function public.rider_keys(), public.link_rider(), public.drop_empty_rider() from public, anon, authenticated;

-- Fichas para los riders que ya existen
update public.athletes set name = name where rider_id is null;

alter table public.riders enable row level security;
revoke all on public.riders from anon, authenticated;
grant select on public.riders to anon, authenticated;
grant update (name, club) on public.riders to authenticated;
create policy "leer fichas" on public.riders for select using (
  owner_id = (select auth.uid()) or exists (select 1 from public.athletes a where a.rider_id = riders.id and public.can_read_event(a.event_id)));
create policy "editar fichas" on public.riders for update using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- Une dos fichas de la misma persona
create or replace function public.merge_riders(keep uuid, gone uuid) returns void language plpgsql security definer set search_path = public as $$
declare k text[];
begin
  if keep = gone or (select count(*) from riders where id in (keep, gone) and owner_id = auth.uid()) <> 2 then raise exception 'Solo puedes unir dos fichas tuyas'; end if;
  if exists (select 1 from athletes a join athletes b on b.category_id = a.category_id where a.rider_id = keep and b.rider_id = gone) then
    raise exception 'Compitieron en la misma categoría: no pueden ser la misma persona';
  end if;
  select keys into k from riders where id = gone;
  update riders set keys = array(select distinct unnest(keys || k)) where id = keep;
  update athletes set rider_id = keep where rider_id = gone;
end $$;
-- Saca una participación a una ficha nueva (dos personas con el mismo nombre)
create or replace function public.split_rider(a uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare x athletes; r uuid;
begin
  select t.* into x from athletes t join riders o on o.id = t.rider_id where t.id = a and o.owner_id = auth.uid();
  if x.id is null then raise exception 'Solo puedes separar fichas tuyas'; end if;
  insert into riders (owner_id, name, club) values (auth.uid(), x.name, x.club) returning id into r;
  update athletes set rider_id = r where id = a;
  return r;
end $$;
revoke execute on function public.merge_riders(uuid, uuid), public.split_rider(uuid) from public, anon, authenticated;
grant execute on function public.merge_riders(uuid, uuid), public.split_rider(uuid) to authenticated;

-- ===== Resultados publicados =====
-- Copia oficial del resultado: es lo que cuenta para los rankings y el historial
alter table public.events add column results_at timestamptz;
create table public.results (
  category_id uuid not null references public.categories(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  label text not null,                                   -- categoría o subcategoría en la que puntúa
  position int check (position > 0),                     -- null: sin puesto
  total numeric(7,2),
  out text check (out in ('dns', 'dnf', 'dsq')),
  tied boolean not null default false,
  primary key (category_id, athlete_id),
  check (position is null or out is null)
);
create index on public.results (event_id);
create index on public.results (athlete_id);
alter table public.results enable row level security;
revoke all on public.results from anon, authenticated;
grant select on public.results to anon, authenticated;
create policy "leer resultados" on public.results for select using (public.can_read_event(event_id));

-- d: [{athlete_id, label, position, total, out, tied}]. Sustituye lo publicado; con una lista vacía lo retira.
create or replace function public.publish_results(e uuid, d jsonb) returns void language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_director(e) then raise exception 'Solo el director publica los resultados'; end if;
  perform 1 from events where id = e for update;
  delete from results where event_id = e;
  insert into results (category_id, athlete_id, event_id, label, position, total, out, tied)
    select a.category_id, a.id, e, x.label, x.position, x.total, x.out, coalesce(x.tied, false)
    from jsonb_to_recordset(d) x(athlete_id uuid, label text, position int, total numeric, out text, tied boolean)
    join athletes a on a.id = x.athlete_id and a.event_id = e;
  get diagnostics n = row_count;
  if n <> jsonb_array_length(d) then raise exception 'Algún rider no es de este evento'; end if;
  update events set results_at = case when n > 0 then now() end where id = e;
end $$;
revoke execute on function public.publish_results(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.publish_results(uuid, jsonb) to authenticated;

-- ===== Rankings =====
create table public.circuits (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null check (char_length(name) between 1 and 120),
  points numeric[] not null check (cardinality(points) between 1 and 200 and 0 <= all(points)),  -- puntos del 1.º, 2.º, 3.º...
  best_of int check (best_of > 0),                       -- resultados que cuentan por rider; null = todos
  club_best int check (club_best > 0),                   -- riders que suman por club en cada evento y categoría; null = todos
  category_map jsonb not null default '{}' check (jsonb_typeof(category_map) = 'object'),  -- {clave: nombre con el que cuenta, o null si no cuenta}
  published boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.circuit_events (
  circuit_id uuid not null references public.circuits(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  weight numeric(5,2) not null default 1 check (weight > 0),
  primary key (circuit_id, event_id)
);
create index on public.circuits (owner_id);
create index on public.circuit_events (event_id);
alter table public.circuits enable row level security;
alter table public.circuit_events enable row level security;
revoke all on public.circuits, public.circuit_events from anon;
grant select on public.circuits, public.circuit_events to anon;
create policy "leer rankings" on public.circuits for select using (published or owner_id = (select auth.uid()));
create policy "crear rankings" on public.circuits for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "editar rankings" on public.circuits for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "borrar rankings" on public.circuits for delete to authenticated using (owner_id = (select auth.uid()));
create policy "leer eventos del ranking" on public.circuit_events for select using (exists (select 1 from public.circuits c where c.id = circuit_id));
-- Solo entran eventos del mismo organizador: así las fichas de los riders son las mismas en todos
create policy "añadir eventos al ranking" on public.circuit_events for insert to authenticated with check (
  exists (select 1 from public.circuits c join public.events e on e.id = event_id where c.id = circuit_id and c.owner_id = (select auth.uid()) and e.owner_id = c.owner_id));
create policy "cambiar eventos del ranking" on public.circuit_events for update to authenticated
  using (exists (select 1 from public.circuits c where c.id = circuit_id and c.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.circuits c join public.events e on e.id = event_id where c.id = circuit_id and c.owner_id = (select auth.uid()) and e.owner_id = c.owner_id));
create policy "quitar eventos del ranking" on public.circuit_events for delete to authenticated using (
  exists (select 1 from public.circuits c where c.id = circuit_id and c.owner_id = (select auth.uid())));
