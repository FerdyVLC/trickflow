-- Inscripción online. Los datos personales van en tablas privadas que solo lee el director;
-- al confirmar una inscripción se crea el rider público con su nombre y su club.
-- Solo añade columnas opcionales, tablas y funciones: lo que ya existe sigue funcionando igual.

alter table public.events
  add column reg_open boolean not null default false,
  add column reg_opens_at timestamptz,
  add column reg_closes_at timestamptz,
  add column reg_approval boolean not null default false,          -- el director confirma cada inscripción
  add column reg_max_categories int check (reg_max_categories > 0), -- por rider; null = sin límite
  add column reg_age_year boolean not null default false,          -- true: edad que cumple en el año del evento
  add column reg_info text check (char_length(reg_info) <= 3000),
  add column reg_fields jsonb not null default '[]' check (jsonb_typeof(reg_fields) = 'array'); -- [{id, label, required}]

alter table public.categories
  add column min_age int check (min_age between 0 and 120),
  add column max_age int check (max_age between 0 and 120),
  add column capacity int check (capacity > 0);

-- Ronda en la que entra el rider: 0 = la primera; los cabezas de serie pueden entrar más tarde
alter table public.athletes add column entry_round int not null default 0 check (entry_round >= 0);

create table public.registrations (
  id uuid primary key default gen_random_uuid(),
  token uuid not null unique default gen_random_uuid(),  -- enlace privado de quien se apunta
  event_id uuid not null references public.events(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 100),
  club text check (char_length(club) <= 100),
  birth date not null,
  email text not null check (char_length(email) <= 200),
  phone text check (char_length(phone) <= 40),
  guardian text check (char_length(guardian) <= 100),
  answers jsonb not null default '{}',
  paid boolean not null default false,
  created_at timestamptz not null default now()
);
create type public.entry_status as enum ('pending', 'confirmed', 'waitlist', 'cancelled');
create table public.registration_entries (
  registration_id uuid not null references public.registrations(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  status public.entry_status not null,
  athlete_id uuid references public.athletes(id) on delete set null,
  n bigint generated always as identity,                 -- orden de llegada
  primary key (registration_id, category_id)
);
create index on public.registrations (event_id);
create index on public.registration_entries (event_id);
create index on public.registration_entries (category_id);
create index on public.registration_entries (athlete_id);

alter table public.registrations enable row level security;
alter table public.registration_entries enable row level security;
revoke all on public.registrations, public.registration_entries from anon;
revoke all on public.registrations, public.registration_entries from authenticated;
grant select, delete, update (paid) on public.registrations to authenticated;
grant select on public.registration_entries to authenticated;
create policy "el director lee inscripciones" on public.registrations for select using (public.is_director(event_id));
create policy "el director marca el pago" on public.registrations for update using (public.is_director(event_id)) with check (public.is_director(event_id));
create policy "el director borra inscripciones" on public.registrations for delete using (public.is_director(event_id));
create policy "el director lee sus categorias" on public.registration_entries for select using (public.is_director(event_id));

-- ===== Funciones internas =====
create or replace function public.reg_drawn(c uuid) returns boolean language sql stable set search_path = public as $$
  select exists (select 1 from heats where category_id = c);
$$;
create or replace function public.reg_confirm(reg uuid, c uuid) returns void language plpgsql set search_path = public as $$
declare a uuid;
begin
  insert into athletes (event_id, category_id, name, club, seed)
    select r.event_id, c, r.name, r.club, coalesce((select max(seed) from athletes where category_id = c), 0) + 1 from registrations r where r.id = reg
    returning id into a;
  update registration_entries set status = 'confirmed', athlete_id = a where registration_id = reg and category_id = c;
end $$;
-- Si queda plaza, entra el primero de la lista de espera
create or replace function public.reg_promote(c uuid) returns void language plpgsql set search_path = public as $$
declare cap int; appr boolean; w uuid;
begin
  select k.capacity, e.reg_approval into cap, appr from categories k join events e on e.id = k.event_id where k.id = c;
  if appr or public.reg_drawn(c) then return; end if;
  loop
    exit when cap is not null and (select count(*) from athletes where category_id = c) >= cap;
    select registration_id into w from registration_entries where category_id = c and status = 'waitlist' order by n limit 1;
    exit when w is null;
    perform public.reg_confirm(w, c);
  end loop;
end $$;
create or replace function public.reg_release(reg uuid, c uuid, s public.entry_status) returns void language plpgsql set search_path = public as $$
declare a uuid;
begin
  select athlete_id into a from registration_entries where registration_id = reg and category_id = c;
  if a is not null and exists (select 1 from heat_athletes where athlete_id = a) then
    raise exception 'El sorteo ya está hecho y el rider está en una serie';
  end if;
  update registration_entries set status = s, athlete_id = null where registration_id = reg and category_id = c;
  delete from athletes where id = a;
end $$;
revoke execute on function public.reg_drawn(uuid), public.reg_confirm(uuid, uuid), public.reg_promote(uuid), public.reg_release(uuid, uuid, public.entry_status) from public, anon, authenticated;

-- ===== Lo que puede llamar cualquiera =====
-- d: {name, club, birth, email, phone, guardian, consent, cats: [uuid], answers: {id: texto}}. Devuelve el código privado.
create or replace function public.register_rider(e uuid, d jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare
  ev events; c categories; f jsonb; reg uuid; tok uuid; ids uuid[]; ref date; b date; yrs int; others int; ans jsonb := '{}'; v text;
  nm text := regexp_replace(trim(coalesce(d->>'name', '')), '\s+', ' ', 'g');
  mail text := lower(trim(coalesce(d->>'email', '')));
begin
  select * into ev from events where id = e;
  if ev.id is null or not public.can_read_event(e) then raise exception 'Evento no encontrado'; end if;
  if not ev.reg_open or now() < coalesce(ev.reg_opens_at, '-infinity') or now() >= coalesce(ev.reg_closes_at, 'infinity') then
    raise exception 'La inscripción no está abierta';
  end if;
  if char_length(nm) < 2 then raise exception 'Escribe el nombre y los apellidos'; end if;
  if mail !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Escribe un email válido'; end if;
  if (d->>'consent') is distinct from 'true' then raise exception 'Hay que aceptar el uso de los datos'; end if;
  begin b := (d->>'birth')::date; exception when others then b := null; end;
  ref := coalesce(ev.starts_on, current_date);
  if b is null or b > current_date or b < date '1900-01-01' then raise exception 'Revisa la fecha de nacimiento'; end if;
  if extract(year from age(ref, b)) < 18 and char_length(trim(coalesce(d->>'guardian', ''))) < 2 then
    raise exception 'Si el rider es menor, escribe el nombre de su madre, padre o tutor';
  end if;
  yrs := case when ev.reg_age_year then extract(year from ref) - extract(year from b) else extract(year from age(ref, b)) end;

  select array_agg(distinct x::uuid) into ids from jsonb_array_elements_text(case when jsonb_typeof(d->'cats') = 'array' then d->'cats' else '[]' end) x;
  if ids is null then raise exception 'Elige al menos una categoría'; end if;
  -- Bloquea el evento y las categorías: dos inscripciones a la vez no pueden ocupar la misma plaza
  perform 1 from events where id = e for update;
  perform 1 from categories where id = any(ids) order by id for update;
  if (select count(*) from categories where id = any(ids) and event_id = e) <> cardinality(ids) then raise exception 'Categoría no encontrada'; end if;
  if (select count(*) from registrations where event_id = e) >= 2000 then raise exception 'La inscripción está completa'; end if;

  select count(*) into others from registration_entries x join registrations r on r.id = x.registration_id
    where r.event_id = e and lower(r.name) = lower(nm) and r.birth = b and x.status <> 'cancelled' and not (x.status = 'confirmed' and x.athlete_id is null);
  if ev.reg_max_categories is not null and others + cardinality(ids) > ev.reg_max_categories then
    raise exception 'Cada rider puede apuntarse como máximo a % categoría(s)', ev.reg_max_categories;
  end if;

  for f in select * from jsonb_array_elements(ev.reg_fields) loop
    v := left(trim(coalesce(d->'answers'->>(f->>'id'), '')), 500);
    if v = '' and (f->>'required')::boolean then raise exception 'Falta responder: %', f->>'label'; end if;
    if v <> '' then ans := ans || jsonb_build_object(f->>'id', v); end if;
  end loop;

  insert into registrations (event_id, name, club, birth, email, phone, guardian, answers)
    values (e, nm, nullif(trim(d->>'club'), ''), b, mail, nullif(trim(d->>'phone'), ''), nullif(trim(d->>'guardian'), ''), ans)
    returning id, token into reg, tok;
  for c in select * from categories where id = any(ids) order by position, id loop
    if public.reg_drawn(c.id) then raise exception '% ya tiene el sorteo hecho', c.name; end if;
    if yrs < c.min_age or yrs > c.max_age then raise exception 'Por edad no puede competir en %', c.name; end if;
    if exists (select 1 from registration_entries x join registrations r on r.id = x.registration_id
        where x.category_id = c.id and r.id <> reg and lower(r.name) = lower(nm) and r.birth = b and x.status <> 'cancelled' and not (x.status = 'confirmed' and x.athlete_id is null)) then
      raise exception '% ya está en %', nm, c.name;
    end if;
    insert into registration_entries (registration_id, category_id, event_id, status)
      values (reg, c.id, e, case when ev.reg_approval then 'pending' else 'waitlist' end::entry_status);
    -- Sin aprobación entra al final de la cola y pasa si hay plaza; así nadie se salta la lista de espera
    perform public.reg_promote(c.id);
  end loop;
  return tok;
end $$;

-- Lo que ve quien tiene el enlace privado: sin email, teléfono ni fecha de nacimiento
create or replace function public.registration_status(t uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('event_id', r.event_id, 'name', r.name, 'paid', r.paid, 'entries', (
    select jsonb_agg(jsonb_build_object('category_id', x.category_id, 'category', c.name,
      'status', case when x.status = 'confirmed' and x.athlete_id is null then 'cancelled' else x.status::text end,
      'drawn', exists (select 1 from heats h where h.category_id = c.id),
      'place', case when x.status = 'waitlist' then (select count(*) from registration_entries q where q.category_id = x.category_id and q.status = 'waitlist' and q.n <= x.n) end) order by c.position, c.name)
    from registration_entries x join categories c on c.id = x.category_id where x.registration_id = r.id))
  from registrations r where r.token = t;
$$;

create or replace function public.cancel_registration(t uuid, c uuid) returns void language plpgsql security definer set search_path = public as $$
declare reg uuid;
begin
  select id into reg from registrations where token = t;
  if reg is null then raise exception 'Inscripción no encontrada'; end if;
  perform 1 from categories where id = c for update;
  if public.reg_drawn(c) then raise exception 'El sorteo ya está hecho: avisa a la organización'; end if;
  perform public.reg_release(reg, c, 'cancelled');
  perform public.reg_promote(c);
end $$;

-- ===== Solo el director =====
create or replace function public.set_registration(reg uuid, c uuid, s public.entry_status) returns void language plpgsql security definer set search_path = public as $$
declare x registration_entries;
begin
  select * into x from registration_entries where registration_id = reg and category_id = c;
  if x.registration_id is null or not public.is_director(x.event_id) then raise exception 'Solo el director gestiona las inscripciones'; end if;
  perform 1 from categories where id = c for update;
  select * into x from registration_entries where registration_id = reg and category_id = c;
  if s = 'confirmed' then
    if x.athlete_id is null then perform public.reg_confirm(reg, c); end if;
    return;
  end if;
  perform public.reg_release(reg, c, s);
  if s = 'cancelled' then perform public.reg_promote(c); end if;
end $$;

revoke execute on function public.register_rider(uuid, jsonb), public.registration_status(uuid), public.cancel_registration(uuid, uuid), public.set_registration(uuid, uuid, public.entry_status) from public, anon, authenticated;
grant execute on function public.register_rider(uuid, jsonb), public.registration_status(uuid), public.cancel_registration(uuid, uuid) to anon, authenticated;
grant execute on function public.set_registration(uuid, uuid, public.entry_status) to authenticated;
