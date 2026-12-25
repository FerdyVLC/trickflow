-- La inscripción online pregunta si el rider tiene DNI español cuando la competición, o una liga en la que suma, tiene ranking oficial.
-- La respuesta pasa a su ficha. Solo añade una columna opcional y una función: el resto de inscripciones sigue igual.

alter table public.registrations add column spanish_id boolean;   -- null: no se preguntó

create or replace function public.asks_spanish_id(e uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.can_read_event(e) and (exists (select 1 from events where id = e and two_rankings)
    or exists (select 1 from circuit_events x join circuits k on k.id = x.circuit_id where x.event_id = e and k.two_rankings));
$$;
revoke execute on function public.asks_spanish_id(uuid) from public;
grant execute on function public.asks_spanish_id(uuid) to anon, authenticated;

-- Al confirmar, la respuesta completa la ficha. Si el organizador ya lo había marcado, vale lo suyo.
create or replace function public.reg_confirm(reg uuid, c uuid) returns void language plpgsql set search_path = public as $$
declare a uuid; rid uuid;
begin
  insert into athletes (event_id, category_id, name, club, seed)
    select r.event_id, c, r.name, r.club, coalesce((select max(seed) from athletes where category_id = c), 0) + 1 from registrations r where r.id = reg
    returning id, rider_id into a, rid;
  update registration_entries set status = 'confirmed', athlete_id = a where registration_id = reg and category_id = c;
  insert into rider_private as p (rider_id, spanish_id) select rid, r.spanish_id from registrations r where r.id = reg and rid is not null and r.spanish_id is not null
    on conflict (rider_id) do update set spanish_id = coalesce(p.spanish_id, excluded.spanish_id);
end $$;

-- d: {name, club, birth, email, phone, guardian, consent, spanish_id, cats: [uuid], answers: {id: texto}}. Devuelve el código privado.
create or replace function public.register_rider(e uuid, d jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare
  ev events; c categories; f jsonb; reg uuid; tok uuid; ids uuid[]; ref date; b date; yrs int; others int; ans jsonb := '{}'; v text; dni boolean;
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
  if public.asks_spanish_id(e) then
    dni := case d->>'spanish_id' when 'true' then true when 'false' then false end;
    if dni is null then raise exception 'Indica si el rider tiene DNI español'; end if;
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

  insert into registrations (event_id, name, club, birth, email, phone, guardian, answers, spanish_id)
    values (e, nm, nullif(trim(d->>'club'), ''), b, mail, nullif(trim(d->>'phone'), ''), nullif(trim(d->>'guardian'), ''), ans, dni)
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
