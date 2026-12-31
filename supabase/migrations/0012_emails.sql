-- Emails automáticos: invitación al equipo, inscripción recibida y plaza confirmada después.
-- La base de datos los pone en cola en la misma operación que los provoca; /api/emails los recoge, los redacta y los manda con Resend.
-- Si el envío falla, la inscripción o la invitación quedan hechas igualmente y se reintenta cada 5 minutos.
-- Solo añade tablas, funciones y disparadores. invite_member conserva sus parámetros y su respuesta.

do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then create extension if not exists pg_net with schema extensions; end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then create extension if not exists pg_cron with schema pg_catalog; end if;
end $$;

-- Una sola fila. La clave se crea aquí, no sale de la base de datos salvo para llamar a la app, y no está en el repositorio.
create table public.email_config (
  one boolean primary key default true check (one),
  url text not null default 'https://trickflow.vercel.app/api/emails',
  secret uuid not null default gen_random_uuid(),
  daily_cap int not null default 80   -- Resend gratuito da 100 al día; el resto queda para las cuentas (confirmar registro, contraseña)
);
insert into public.email_config default values;

create table public.emails (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  kind text not null check (kind in ('invite', 'member', 'registration', 'place')), -- member: invitado que ya tenía cuenta
  to_email text not null,
  name text,
  role public.member_role,
  registration_id uuid references public.registrations(id) on delete cascade,
  category_id uuid references public.categories(id) on delete cascade,
  created_at timestamptz not null default now(),
  next_try timestamptz not null default now(),
  attempts int not null default 0,
  sent_at timestamptz,
  failed_at timestamptz,
  error text
);
create index on public.emails (event_id);
create index on public.emails (registration_id);
create index on public.emails (category_id);
create index on public.emails (to_email, created_at);
create index on public.emails (next_try) where sent_at is null and failed_at is null;

alter table public.email_config enable row level security;
alter table public.emails enable row level security;
revoke all on public.email_config, public.emails from anon, authenticated;
-- El director ve si han salido los de su evento
grant select (id, event_id, kind, to_email, registration_id, category_id, created_at, sent_at, failed_at) on public.emails to authenticated;
create policy "el director ve los envíos" on public.emails for select using (public.is_director(event_id));

-- ===== Poner en cola =====
create or replace function public.poke_emails() returns void language plpgsql security definer set search_path = public as $$
declare k email_config;
begin
  if not exists (select 1 from emails where sent_at is null and failed_at is null and next_try <= now()) then return; end if;
  select * into k from email_config;
  -- pg_net llama al terminar la operación, sin hacer esperar a nadie
  perform net.http_post(url := k.url, body := '{}'::jsonb, headers := jsonb_build_object('Content-Type', 'application/json', 'x-email-key', k.secret), timeout_milliseconds := 30000);
exception when others then raise warning 'No se pudo avisar del envío de emails: %', sqlerrm;
end $$;
create or replace function public.emails_queued() returns trigger language plpgsql security definer set search_path = public as $$
begin perform public.poke_emails(); return null; end $$;
create trigger emails_queued after insert on public.emails for each statement execute function public.emails_queued();

-- Como mucho 10 al día a la misma dirección, para que nadie use la app para molestar
create or replace function public.queue_email(e uuid, k text, mail text, nm text, r public.member_role, reg uuid, c uuid) returns void language plpgsql security definer set search_path = public as $$
declare over boolean := (select count(*) from emails where to_email = lower(trim(mail)) and failed_at is null and created_at > now() - interval '1 day') >= 10;
begin
  insert into emails (event_id, kind, to_email, name, role, registration_id, category_id, failed_at, error)
    values (e, k, lower(trim(mail)), nm, r, reg, c, case when over then now() end, case when over then 'Demasiados emails a esta dirección' end);
end $$;

create or replace function public.email_registration() returns trigger language plpgsql security definer set search_path = public as $$
begin perform public.queue_email(new.event_id, 'registration', new.email, null, null, new.id, null); return null; end $$;
create trigger email_registration after insert on public.registrations for each row execute function public.email_registration();

create or replace function public.email_place() returns trigger language plpgsql security definer set search_path = public as $$
declare r registrations;
begin
  select * into r from registrations where id = new.registration_id;
  -- Si entra al apuntarse, o el primer email aún no se ha redactado, ya lo cuenta ese email
  if r.created_at = now() or exists (select 1 from emails where registration_id = r.id and kind = 'registration' and attempts = 0 and sent_at is null and failed_at is null) then return null; end if;
  perform public.queue_email(new.event_id, 'place', r.email, null, null, r.id, new.category_id);
  return null;
end $$;
create trigger email_place after update of status on public.registration_entries for each row
  when (new.status = 'confirmed' and old.status is distinct from 'confirmed') execute function public.email_place();

create or replace function public.invite_member(e uuid, mail text, r public.member_role, name text)
returns text language plpgsql security definer set search_path = public, auth as $$
declare u uuid;
begin
  mail := lower(trim(mail));
  if not public.is_director(e) then raise exception 'Solo el director puede invitar'; end if;
  if mail !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Escribe un email válido'; end if;
  select id into u from auth.users where lower(email) = mail;
  if u is not null then
    insert into event_members (event_id, user_id, role, display_name) values (e, u, r, name)
    on conflict (event_id, user_id) do update set role = excluded.role, display_name = excluded.display_name;
    if u <> auth.uid() then perform public.queue_email(e, 'member', mail, name, r, null, null); end if;
    return 'member';
  end if;
  insert into event_invites (event_id, email, role, display_name) values (e, mail, r, name)
  on conflict (event_id, email) do update set role = excluded.role, display_name = excluded.display_name;
  perform public.queue_email(e, 'invite', mail, name, r, null, null);
  return 'invited';
end $$;

-- ===== Enviar: solo la app, con la clave =====
create or replace function public.check_email_key(k uuid) returns void language plpgsql stable security definer set search_path = public as $$
begin if k is null or not exists (select 1 from email_config where secret = k) then raise exception 'No autorizado'; end if; end $$;

-- Entrega hasta 20 emails con lo que hace falta para redactarlos y los aparta 5 minutos para que nadie más los coja
create or replace function public.claim_emails(k uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare room int; ids uuid[];
begin
  perform public.check_email_key(k);
  perform pg_advisory_xact_lock(hashtext('trickflow:emails'));
  update emails set failed_at = now(), error = coalesce(error, 'Caducado') where sent_at is null and failed_at is null and created_at < now() - interval '3 days';
  -- Lo que ya no viene a cuento: invitación retirada o usada, plaza perdida
  delete from emails m where sent_at is null and failed_at is null and next_try <= now() and (
    (kind = 'invite' and not exists (select 1 from event_invites i where i.event_id = m.event_id and i.email = m.to_email))
    or (kind = 'place' and not exists (select 1 from registration_entries x where x.registration_id = m.registration_id and x.category_id = m.category_id and x.status = 'confirmed' and x.athlete_id is not null)));
  -- El cupo de Resend va por día natural UTC. Los que otra llamada está enviando también cuentan
  select c.daily_cap - (select count(*) from emails where sent_at >= date_trunc('day', now(), 'UTC') or (sent_at is null and failed_at is null and attempts > 0 and next_try > now())) into room from email_config c;
  with due as (select id from emails where sent_at is null and failed_at is null and next_try <= now()
      order by kind = 'registration', created_at limit greatest(least(room, 20), 0) for update),
    up as (update emails m set attempts = attempts + 1, next_try = now() + interval '5 minutes' from due where m.id = due.id returning m.id)
  select array_agg(id) into ids from up;
  return coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'to', m.to_email, 'name', coalesce(r.name, m.name), 'role', m.role, 'token', r.token,
      'category', (select c.name from categories c where c.id = m.category_id),
      'event', jsonb_build_object('id', e.id, 'name', e.name, 'starts_on', e.starts_on, 'place', e.place, 'info', case when r.id is not null then e.reg_info end),
      'entries', public.registration_status(r.token)->'entries') order by m.kind = 'registration', m.created_at)
    from emails m join events e on e.id = m.event_id left join registrations r on r.id = m.registration_id where m.id = any(ids)), '[]');
end $$;

-- res: sent, failed (no tiene arreglo), retry (fallo pasajero, 5 intentos) u hold (problema de cupo o de la cuenta: espera sin gastar intentos)
create or replace function public.finish_email(k uuid, i uuid, res text, err text default null, wait_min int default 60) returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.check_email_key(k);
  update emails set error = left(err, 300),
    sent_at = case when res = 'sent' then now() end,
    failed_at = case when res = 'failed' or (res = 'retry' and attempts >= 5) then now() end,
    attempts = case when res = 'hold' then attempts - 1 else attempts end,
    next_try = case res when 'hold' then now() + make_interval(mins => greatest(wait_min, 1)) when 'retry' then now() + make_interval(mins => 5 * attempts * attempts) else next_try end
  where id = i and sent_at is null and failed_at is null;
end $$;

revoke execute on function public.poke_emails(), public.emails_queued(), public.queue_email(uuid, text, text, text, public.member_role, uuid, uuid), public.email_registration(), public.email_place(), public.check_email_key(uuid),
  public.claim_emails(uuid), public.finish_email(uuid, uuid, text, text, int) from public, anon, authenticated;
grant execute on function public.claim_emails(uuid), public.finish_email(uuid, uuid, text, text, int) to anon;

-- ===== Reintentos y limpieza =====
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('emails-pendientes', '*/5 * * * *', 'select public.poke_emails()');
    perform cron.schedule('emails-limpieza', '15 4 * * *', $c$delete from public.emails where created_at < now() - interval '30 days'; delete from cron.job_run_details where end_time < now() - interval '7 days'$c$);
  end if;
end $$;
