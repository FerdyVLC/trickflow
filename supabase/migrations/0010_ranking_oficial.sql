-- Dos rankings en los campeonatos oficiales: el de la competición, con todos, y el oficial, solo con riders con DNI español.
-- Solo añade columnas opcionales y funciones: lo que ya existe sigue con un único ranking.

alter table public.events add column two_rankings boolean not null default false;
alter table public.circuits add column two_rankings boolean not null default false;

-- Sí, no o sin indicar (null). No se guarda el número del documento
alter table public.rider_private add column spanish_id boolean;

-- El dato es privado. El público solo puede saber quién está en un ranking oficial que ya puede ver, no quién se queda fuera por no estar marcado.
create or replace function public.official_athletes(e uuid) returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(a.id), '{}') from events ev join athletes a on a.event_id = ev.id join rider_private p on p.rider_id = a.rider_id
  where ev.id = e and ev.two_rankings and p.spanish_id and public.can_read_event(e);
$$;
create or replace function public.official_riders(c uuid) returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct a.rider_id), '{}') from circuits k join circuit_events x on x.circuit_id = k.id join athletes a on a.event_id = x.event_id join rider_private p on p.rider_id = a.rider_id
  where k.id = c and k.two_rankings and (k.published or k.owner_id = auth.uid()) and p.spanish_id and public.can_read_event(x.event_id);
$$;
revoke execute on function public.official_athletes(uuid), public.official_riders(uuid) from public;
grant execute on function public.official_athletes(uuid), public.official_riders(uuid) to anon, authenticated;

-- Al unir dos fichas se conserva también si tiene DNI español
create or replace function public.merge_riders(keep uuid, gone uuid) returns void language plpgsql security definer set search_path = public as $$
declare k text[];
begin
  if keep = gone or (select count(*) from riders where id in (keep, gone) and owner_id = auth.uid()) <> 2 then raise exception 'Solo puedes unir dos fichas tuyas'; end if;
  if exists (select 1 from athletes a join athletes b on b.category_id = a.category_id where a.rider_id = keep and b.rider_id = gone) then
    raise exception 'Compitieron en la misma categoría: no pueden ser la misma persona';
  end if;
  select keys into k from riders where id = gone;
  update riders set keys = array(select distinct unnest(keys || k)) where id = keep;
  insert into rider_private as p (rider_id, birth, license, federation, spanish_id) select keep, birth, license, federation, spanish_id from rider_private where rider_id = gone
    on conflict (rider_id) do update set birth = coalesce(p.birth, excluded.birth), license = coalesce(p.license, excluded.license),
      federation = coalesce(p.federation, excluded.federation), spanish_id = coalesce(p.spanish_id, excluded.spanish_id);
  insert into circuit_riders select circuit_id, keep from circuit_riders where rider_id = gone on conflict do nothing;
  update athletes set rider_id = keep where rider_id = gone;
  delete from circuit_riders where rider_id = gone;
end $$;
