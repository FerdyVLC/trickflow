-- Competiciones trasladadas desde otra aplicación, datos privados de cada ficha y puntos de liga según el número de riders.
-- Solo añade columnas opcionales y una tabla: lo que ya existe sigue funcionando igual.

-- Con texto, el evento viene de otra aplicación y no tiene series: su resultado es el publicado allí y no se recalcula.
-- El texto explica cómo se puntuó.
alter table public.events add column imported text check (char_length(imported) between 1 and 500);
-- Notas con las que se obtuvo el resultado: [{l: ronda o truco, v: nota o null, j: [nota de cada juez]}]
alter table public.results add column detail jsonb check (jsonb_typeof(detail) = 'array');

-- Volver a publicar sustituye lo publicado por lo que sale de las series: en un evento sin series lo borraría
create or replace function public.publish_results(e uuid, d jsonb) returns void language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_director(e) then raise exception 'Solo el director publica los resultados'; end if;
  perform 1 from events where id = e for update;
  if (select imported from events where id = e) is not null then raise exception 'Los resultados de este evento vienen de otra aplicación y no se vuelven a calcular'; end if;
  delete from results where event_id = e;
  insert into results (category_id, athlete_id, event_id, label, position, total, out, tied)
    select a.category_id, a.id, e, x.label, x.position, x.total, x.out, coalesce(x.tied, false)
    from jsonb_to_recordset(d) x(athlete_id uuid, label text, position int, total numeric, out text, tied boolean)
    join athletes a on a.id = x.athlete_id and a.event_id = e;
  get diagnostics n = row_count;
  if n <> jsonb_array_length(d) then raise exception 'Algún rider no es de este evento'; end if;
  update events set results_at = case when n > 0 then now() end where id = e;
end $$;

-- Puntos cuando compiten pocos: {"1": [48], "2": [52, 48]}. Con otro número de riders se usa points
alter table public.circuits add column points_small jsonb not null default '{}' check (jsonb_typeof(points_small) = 'object');

-- Datos personales de la ficha. Nunca son públicos: solo los ve y los cambia quien la tiene
create table public.rider_private (
  rider_id uuid primary key references public.riders(id) on delete cascade,
  birth date,
  license text check (char_length(license) <= 60),
  federation text check (char_length(federation) <= 120)
);
alter table public.rider_private enable row level security;
revoke all on public.rider_private from anon, authenticated;
grant select, insert, update, delete on public.rider_private to authenticated;
create policy "datos privados de tus fichas" on public.rider_private for all to authenticated
  using (exists (select 1 from public.riders r where r.id = rider_id and r.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.riders r where r.id = rider_id and r.owner_id = (select auth.uid())));

-- Al unir dos fichas se conservan también los datos privados que solo tenía la otra
create or replace function public.merge_riders(keep uuid, gone uuid) returns void language plpgsql security definer set search_path = public as $$
declare k text[];
begin
  if keep = gone or (select count(*) from riders where id in (keep, gone) and owner_id = auth.uid()) <> 2 then raise exception 'Solo puedes unir dos fichas tuyas'; end if;
  if exists (select 1 from athletes a join athletes b on b.category_id = a.category_id where a.rider_id = keep and b.rider_id = gone) then
    raise exception 'Compitieron en la misma categoría: no pueden ser la misma persona';
  end if;
  select keys into k from riders where id = gone;
  update riders set keys = array(select distinct unnest(keys || k)) where id = keep;
  insert into rider_private as p select keep, birth, license, federation from rider_private where rider_id = gone
    on conflict (rider_id) do update set birth = coalesce(p.birth, excluded.birth), license = coalesce(p.license, excluded.license), federation = coalesce(p.federation, excluded.federation);
  insert into circuit_riders select circuit_id, keep from circuit_riders where rider_id = gone on conflict do nothing;
  update athletes set rider_id = keep where rider_id = gone;
  delete from circuit_riders where rider_id = gone;
end $$;
