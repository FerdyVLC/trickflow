-- Ajustes tras los avisos de Supabase (seguridad y rendimiento)
alter function public.is_director(uuid) set search_path = public;
alter function public.can_run_heats(uuid) set search_path = public;
alter function public.fill_event_from_heat() set search_path = public;

-- Funciones de trigger: nadie las llama por la API
revoke execute on function public.check_score() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
-- Invitar solo con sesión iniciada
revoke execute on function public.invite_member(uuid, text, public.member_role, text) from public, anon;
grant execute on function public.invite_member(uuid, text, public.member_role, text) to authenticated;

-- auth.uid() evaluado una vez por consulta
alter policy "perfil propio" on public.profiles using (id = (select auth.uid())) with check (id = (select auth.uid()));
alter policy "crear eventos" on public.events with check (owner_id = (select auth.uid()));
alter policy "borrar eventos" on public.events using (owner_id = (select auth.uid()));
alter policy "juez escribe sus notas" on public.scores with check (
  judge_id = (select auth.uid()) and public.has_event_role((select event_id from public.heats where id = heat_id), array['judge','head_judge','director']::public.member_role[]));
alter policy "juez corrige sus notas" on public.scores using (judge_id = (select auth.uid()) or public.can_run_heats(event_id)) with check (judge_id = (select auth.uid()) or public.can_run_heats(event_id));
alter policy "borrar notas" on public.scores using (judge_id = (select auth.uid()) or public.can_run_heats(event_id));

-- Índices de claves foráneas
create index if not exists athletes_event_idx on public.athletes (event_id);
create index if not exists event_members_user_idx on public.event_members (user_id);
create index if not exists events_owner_idx on public.events (owner_id);
create index if not exists heat_athletes_athlete_idx on public.heat_athletes (athlete_id);
create index if not exists heats_category_idx on public.heats (category_id);
create index if not exists heats_round_idx on public.heats (round_id);
create index if not exists ride_status_athlete_idx on public.ride_status (athlete_id);
create index if not exists ride_status_updated_by_idx on public.ride_status (updated_by);
create index if not exists rounds_event_idx on public.rounds (event_id);
create index if not exists scores_athlete_idx on public.scores (athlete_id);
create index if not exists scores_judge_idx on public.scores (judge_id);
