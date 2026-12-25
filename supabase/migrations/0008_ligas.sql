-- Ligas: patinadores apuntados. Los rankings de temporada (circuits) pasan a llamarse ligas en la app.

-- true: solo suman los riders de la lista; false: todos los que compiten en sus eventos
alter table public.circuits add column members_only boolean not null default false;

create table public.circuit_riders (
  circuit_id uuid not null references public.circuits(id) on delete cascade,
  rider_id uuid not null references public.riders(id) on delete cascade,
  primary key (circuit_id, rider_id)
);
create index on public.circuit_riders (rider_id);
alter table public.circuit_riders enable row level security;
revoke all on public.circuit_riders from anon, authenticated;
grant select on public.circuit_riders to anon, authenticated;
grant insert, delete on public.circuit_riders to authenticated;
-- Solo el identificador: el nombre lo protege la política de las fichas, que oculta a quien no ha competido en un evento visible
create policy "leer riders de la liga" on public.circuit_riders for select using (exists (select 1 from public.circuits c where c.id = circuit_id));
create policy "apuntar riders a la liga" on public.circuit_riders for insert to authenticated with check (
  exists (select 1 from public.circuits c join public.riders r on r.id = rider_id where c.id = circuit_id and c.owner_id = (select auth.uid()) and r.owner_id = c.owner_id));
create policy "quitar riders de la liga" on public.circuit_riders for delete to authenticated using (
  exists (select 1 from public.circuits c where c.id = circuit_id and c.owner_id = (select auth.uid())));

-- Una ficha sin participaciones se conserva mientras esté apuntada a una liga
create or replace function public.drop_empty_rider() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.rider_id is not null and (tg_op = 'DELETE' or new.rider_id is distinct from old.rider_id) then
    delete from riders r where r.id = old.rider_id
      and not exists (select 1 from athletes a where a.rider_id = r.id) and not exists (select 1 from circuit_riders l where l.rider_id = r.id);
  end if;
  return null;
end $$;
create trigger circuit_riders_unlink after delete on public.circuit_riders for each row execute function public.drop_empty_rider();

-- Al unir dos fichas, la que queda conserva las ligas de las dos
create or replace function public.merge_riders(keep uuid, gone uuid) returns void language plpgsql security definer set search_path = public as $$
declare k text[];
begin
  if keep = gone or (select count(*) from riders where id in (keep, gone) and owner_id = auth.uid()) <> 2 then raise exception 'Solo puedes unir dos fichas tuyas'; end if;
  if exists (select 1 from athletes a join athletes b on b.category_id = a.category_id where a.rider_id = keep and b.rider_id = gone) then
    raise exception 'Compitieron en la misma categoría: no pueden ser la misma persona';
  end if;
  select keys into k from riders where id = gone;
  update riders set keys = array(select distinct unnest(keys || k)) where id = keep;
  insert into circuit_riders select circuit_id, keep from circuit_riders where rider_id = gone on conflict do nothing;
  update athletes set rider_id = keep where rider_id = gone;
  delete from circuit_riders where rider_id = gone;
end $$;

-- Apunta por nombre a un patinador. Usa su ficha si existe; si no, la crea, y se enlaza sola cuando compita.
create or replace function public.add_circuit_rider(c uuid, rider_name text, rider_club text default null) returns uuid language plpgsql security definer set search_path = public as $$
declare n text := trim(rider_name); cl text := nullif(trim(rider_club), ''); r uuid;
begin
  if not exists (select 1 from circuits where id = c and owner_id = auth.uid()) then raise exception 'Solo puedes apuntar riders a tus ligas'; end if;
  if coalesce(name_key(n), '') = '' then raise exception 'Escribe el nombre del rider'; end if;
  -- Con el mismo nombre puede haber dos personas: si se indica el club, tiene que coincidir o no constar en la ficha
  select x.id into r from riders x
    where x.owner_id = auth.uid() and x.keys @> array[name_key(n)] and (cl is null or x.club is null or name_key(x.club) = name_key(cl))
    order by (name_key(x.club) = name_key(cl)) desc nulls last, exists (select 1 from circuit_riders l where l.circuit_id = c and l.rider_id = x.id), x.created_at, x.id limit 1;
  if r is null then insert into riders (owner_id, name, club) values (auth.uid(), n, cl) returning id into r; end if;
  insert into circuit_riders values (c, r) on conflict do nothing;
  return r;
end $$;
revoke execute on function public.add_circuit_rider(uuid, text, text) from public, anon, authenticated;
grant execute on function public.add_circuit_rider(uuid, text, text) to authenticated;
