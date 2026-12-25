-- Resultado correcto: formato por ronda, escalas por tipo de ride, tamaño del panel,
-- estado del rider (DNS/DNF/DSQ), corrección del juez principal y aprobación efectiva.
-- Solo añade columnas opcionales: lo que ya existe sigue funcionando igual.

-- Formato propio de una ronda; con todo a null usa el de la categoría
alter table public.rounds
  add column runs int, add column tricks int, add column count_runs int, add column count_tricks int,
  add constraint rounds_format_check check (
    num_nonnulls(runs, tricks, count_runs, count_tricks) = 0
    or (num_nonnulls(runs, tricks, count_runs, count_tricks) = 4
        and runs between 0 and 10 and tricks between 0 and 10 and runs + tricks > 0
        and count_runs between 0 and runs and count_tricks between 0 and tricks and count_runs + count_tricks > 0));

-- Nota máxima de runs y de trucos; null = la del evento
alter table public.categories
  add column max_run numeric(5,1) check (max_run > 0),
  add column max_trick numeric(5,1) check (max_trick > 0);

-- Jueces necesarios para que una nota cuente; null = todos los del panel
alter table public.events add column panel_size int check (panel_size between 1 and 20);

-- Rider fuera del resultado de la serie
alter table public.heat_athletes add column status text check (status in ('dns', 'dnf', 'dsq'));

-- El juez principal no puede editar heat_athletes (es del director): solo este dato, con esta función
create or replace function public.set_rider_status(h uuid, a uuid, s text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_run_heats((select event_id from heats where id = h)) then
    raise exception 'Solo el juez principal puede cambiar el estado de un rider';
  end if;
  update heat_athletes set status = s where heat_id = h and athlete_id = a;
  if not found then raise exception 'El rider no está en esta serie'; end if;
end $$;
revoke execute on function public.set_rider_status(uuid, uuid, text) from public, anon;
grant execute on function public.set_rider_status(uuid, uuid, text) to authenticated;

-- Validación de notas: formato de la ronda, máximo por tipo y bloqueo de las aprobadas
create or replace function public.check_score() returns trigger language plpgsql security definer set search_path = public as $$
declare h heats; c categories; r rounds; ev events; n_runs int; n_tricks int; top numeric;
begin
  select * into h from heats where id = new.heat_id;
  if h is null then raise exception 'Serie no encontrada'; end if;
  select * into c from categories where id = h.category_id;
  select * into r from rounds where id = h.round_id;
  select * into ev from events where id = h.event_id;
  new.event_id := h.event_id;
  if not public.can_run_heats(h.event_id) then
    if h.status <> 'live' then raise exception 'La serie no está en marcha'; end if;
    if ev.require_approval and exists (select 1 from ride_status s
        where s.heat_id = new.heat_id and s.athlete_id = new.athlete_id and s.ride = new.ride and s.approved) then
      raise exception 'La nota ya está aprobada: pide el cambio al juez principal';
    end if;
  end if;
  n_runs := coalesce(r.runs, c.runs);
  n_tricks := coalesce(r.tricks, c.tricks);
  if new.ride >= n_runs + n_tricks then raise exception 'Ride fuera del formato'; end if;
  top := coalesce(case when new.ride < n_runs then c.max_run else c.max_trick end, ev.max_score);
  if new.value > top then raise exception 'Nota por encima del máximo (%)', top; end if;
  if not exists (select 1 from heat_athletes where heat_id = new.heat_id and athlete_id = new.athlete_id) then
    raise exception 'El rider no está en esta serie';
  end if;
  new.updated_at := now();
  return new;
end $$;

-- Un juez tampoco puede borrar su nota con la serie cerrada o la nota aprobada
create or replace function public.check_score_delete() returns trigger language plpgsql security definer set search_path = public as $$
declare h heats; ev events;
begin
  select * into h from heats where id = old.heat_id;
  select * into ev from events where id = old.event_id;
  -- Borrados en cascada (evento, serie o cuenta) y tareas de administración
  if h.id is null or ev.id is null or auth.uid() is null or public.can_run_heats(old.event_id) then return old; end if;
  if h.status <> 'live' then raise exception 'La serie no está en marcha'; end if;
  if ev.require_approval and exists (select 1 from ride_status s
      where s.heat_id = old.heat_id and s.athlete_id = old.athlete_id and s.ride = old.ride and s.approved) then
    raise exception 'La nota ya está aprobada: pide el cambio al juez principal';
  end if;
  return old;
end $$;
revoke execute on function public.check_score_delete() from public, anon, authenticated;
create trigger scores_check_delete before delete on public.scores for each row execute function public.check_score_delete();

-- El juez principal puede poner la nota que le falta a un juez del panel
create policy "juez principal completa notas" on public.scores for insert with check (
  public.can_run_heats((select event_id from public.heats where id = heat_id))
  and exists (select 1 from public.event_members m
    where m.event_id = (select event_id from public.heats where id = heat_id) and m.user_id = judge_id and m.role = 'judge'));

-- Con aprobación obligatoria, el público no lee la nota hasta que se aprueba
create or replace function public.can_read_score(e uuid, h uuid, a uuid, r int) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_event_role(e, array['director','head_judge','judge']::public.member_role[])
      or (public.can_read_event(e) and (
        not (select require_approval from events where id = e)
        or exists (select 1 from ride_status s where s.heat_id = h and s.athlete_id = a and s.ride = r and s.approved)));
$$;
alter policy "leer notas" on public.scores using (public.can_read_score(event_id, heat_id, athlete_id, ride));
