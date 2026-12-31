-- El director ve con qué email entra cada persona de su equipo. Los demás siguen viendo solo el nombre y la función.
create or replace function public.team_emails(e uuid) returns table (user_id uuid, email text) language sql stable security definer set search_path = public as $$
  select m.user_id, lower(u.email)::text from event_members m join auth.users u on u.id = m.user_id where m.event_id = e and public.is_director(e);
$$;
revoke execute on function public.team_emails(uuid) from public, anon, authenticated;
grant execute on function public.team_emails(uuid) to authenticated;
