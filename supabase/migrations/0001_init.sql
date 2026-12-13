-- TrickFlow: esquema inicial
-- Evento > categorías (formato) > rondas > series (heats) > riders en la serie > notas de cada juez por ride.

create extension if not exists pgcrypto;

create type public.heat_status as enum ('scheduled', 'live', 'done');
create type public.member_role as enum ('director', 'head_judge', 'judge');

-- Perfil visible de cada usuario (nombre que ven los demás)
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  created_at timestamptz not null default now()
);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict default auth.uid(),
  name text not null check (char_length(name) between 1 and 120),
  discipline text not null default 'Roller Freestyle',
  starts_on date,
  start_time time default '10:00',
  place text,
  max_score numeric(5,1) not null default 100 check (max_score > 0),
  drop_high_low boolean not null default false,
  require_approval boolean not null default false,
  hide_names boolean not null default false,
  changeover_min int not null default 2 check (changeover_min between 0 and 60),
  published boolean not null default true,           -- visible para el público
  created_at timestamptz not null default now()
);

-- Quién hace qué en cada evento. Los jueces del panel son miembros con rol 'judge'.
create table public.event_members (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.member_role not null,
  display_name text not null default '',
  primary key (event_id, user_id)
);

-- Invitaciones por email antes de que el juez tenga cuenta
create table public.event_invites (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  email text not null,
  role public.member_role not null,
  display_name text not null default '',
  created_at timestamptz not null default now(),
  unique (event_id, email)
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  name text not null,
  position int not null default 0,
  preset text not null default 'street',
  runs int not null default 2 check (runs between 0 and 10),
  tricks int not null default 3 check (tricks between 0 and 10),
  count_runs int not null default 1,
  count_tricks int not null default 1,
  heat_minutes int not null default 12 check (heat_minutes between 1 and 120),
  check (runs + tricks > 0),
  check (count_runs between 0 and runs and count_tricks between 0 and tricks),
  check (count_runs + count_tricks > 0)
);

create table public.rounds (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  idx int not null,                    -- 0 = primera ronda; la última es la final
  name text not null,
  heat_size int not null default 10 check (heat_size between 1 and 60),
  advance int not null default 0 check (advance >= 0),  -- cuántos pasan a la siguiente
  unique (category_id, idx)
);

create table public.athletes (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  name text not null,
  club text,
  seed int not null default 0,
  created_at timestamptz not null default now()
);

create table public.heats (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  round_id uuid not null references public.rounds(id) on delete cascade,
  number int not null,
  status public.heat_status not null default 'scheduled',
  started_at timestamptz,
  ended_at timestamptz,
  unique (round_id, number)
);

create table public.heat_athletes (
  heat_id uuid not null references public.heats(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  start_order int not null,
  primary key (heat_id, athlete_id)
);

-- Una fila por juez, rider, serie y ride (run o truco)
create table public.scores (
  heat_id uuid not null references public.heats(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  ride int not null check (ride >= 0),
  judge_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  event_id uuid not null references public.events(id) on delete cascade,
  value numeric(5,1) not null check (value >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (heat_id, athlete_id, ride, judge_id)
);

-- Decisiones del juez principal sobre cada ride
create table public.ride_status (
  heat_id uuid not null references public.heats(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  ride int not null,
  event_id uuid not null references public.events(id) on delete cascade,
  approved boolean not null default false,
  dns boolean not null default false,
  updated_by uuid references auth.users(id) default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (heat_id, athlete_id, ride)
);

create index on public.categories (event_id);
create index on public.athletes (category_id);
create index on public.heats (event_id);
create index on public.heat_athletes (event_id);
create index on public.scores (event_id);
create index on public.ride_status (event_id);

-- ===== Funciones de permisos =====
create or replace function public.has_event_role(e uuid, roles public.member_role[])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from events where id = e and owner_id = auth.uid())
      or exists (select 1 from event_members m where m.event_id = e and m.user_id = auth.uid() and m.role = any(roles));
$$;

create or replace function public.is_director(e uuid) returns boolean language sql stable as $$
  select public.has_event_role(e, array['director']::public.member_role[]);
$$;

create or replace function public.can_run_heats(e uuid) returns boolean language sql stable as $$
  select public.has_event_role(e, array['director','head_judge']::public.member_role[]);
$$;

create or replace function public.can_read_event(e uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from events where id = e and (published or owner_id = auth.uid()))
      or exists (select 1 from event_members where event_id = e and user_id = auth.uid());
$$;

-- Un juez solo puede puntuar series en vivo de su evento, dentro de la escala y en un ride que exista
create or replace function public.check_score() returns trigger language plpgsql security definer set search_path = public as $$
declare h heats; c categories; ev events;
begin
  select * into h from heats where id = new.heat_id;
  if h is null then raise exception 'Serie no encontrada'; end if;
  select * into c from categories where id = h.category_id;
  select * into ev from events where id = h.event_id;
  new.event_id := h.event_id;
  if h.status <> 'live' and not public.can_run_heats(h.event_id) then
    raise exception 'La serie no está en marcha';
  end if;
  if new.ride >= c.runs + c.tricks then raise exception 'Ride fuera del formato'; end if;
  if new.value > ev.max_score then raise exception 'Nota por encima del máximo (%)', ev.max_score; end if;
  if not exists (select 1 from heat_athletes where heat_id = new.heat_id and athlete_id = new.athlete_id) then
    raise exception 'El rider no está en esta serie';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger scores_check before insert or update on public.scores for each row execute function public.check_score();

-- Rellena event_id en tablas hijas para poder filtrar el tiempo real por evento
create or replace function public.fill_event_from_heat() returns trigger language plpgsql as $$
begin
  select event_id into new.event_id from public.heats where id = new.heat_id;
  return new;
end $$;
create trigger heat_athletes_event before insert on public.heat_athletes for each row execute function public.fill_event_from_heat();
create trigger ride_status_event before insert or update on public.ride_status for each row execute function public.fill_event_from_heat();

-- Al registrarse: perfil y aceptación automática de invitaciones pendientes
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, display_name) values (new.id, coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)))
  on conflict do nothing;
  insert into event_members (event_id, user_id, role, display_name)
    select event_id, new.id, role, display_name from event_invites where lower(email) = lower(new.email)
  on conflict do nothing;
  delete from event_invites where lower(email) = lower(new.email);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ===== RLS =====
alter table public.profiles enable row level security;
alter table public.events enable row level security;
alter table public.event_members enable row level security;
alter table public.event_invites enable row level security;
alter table public.categories enable row level security;
alter table public.rounds enable row level security;
alter table public.athletes enable row level security;
alter table public.heats enable row level security;
alter table public.heat_athletes enable row level security;
alter table public.scores enable row level security;
alter table public.ride_status enable row level security;

create policy "perfil propio" on public.profiles for all using (id = auth.uid()) with check (id = auth.uid());
create policy "perfiles legibles" on public.profiles for select using (true);

create policy "leer eventos" on public.events for select using (public.can_read_event(id));
create policy "crear eventos" on public.events for insert to authenticated with check (owner_id = auth.uid());
create policy "editar eventos" on public.events for update using (public.is_director(id)) with check (public.is_director(id));
create policy "borrar eventos" on public.events for delete using (owner_id = auth.uid());

create policy "leer miembros" on public.event_members for select using (public.can_read_event(event_id));
create policy "gestionar miembros" on public.event_members for all using (public.is_director(event_id)) with check (public.is_director(event_id));
create policy "gestionar invitaciones" on public.event_invites for all using (public.is_director(event_id)) with check (public.is_director(event_id));

-- Estructura del evento: lectura pública, escritura del director
create policy "leer categorias" on public.categories for select using (public.can_read_event(event_id));
create policy "dirigir categorias" on public.categories for all using (public.is_director(event_id)) with check (public.is_director(event_id));
create policy "leer rondas" on public.rounds for select using (public.can_read_event(event_id));
create policy "dirigir rondas" on public.rounds for all using (public.is_director(event_id)) with check (public.is_director(event_id));
create policy "leer riders" on public.athletes for select using (public.can_read_event(event_id));
create policy "dirigir riders" on public.athletes for all using (public.is_director(event_id)) with check (public.is_director(event_id));
create policy "leer series" on public.heats for select using (public.can_read_event(event_id));
create policy "crear series" on public.heats for insert with check (public.is_director(event_id));
create policy "borrar series" on public.heats for delete using (public.is_director(event_id));
create policy "llevar series" on public.heats for update using (public.can_run_heats(event_id)) with check (public.can_run_heats(event_id));
create policy "leer riders en serie" on public.heat_athletes for select using (public.can_read_event(event_id));
create policy "dirigir riders en serie" on public.heat_athletes for all using (public.is_director((select event_id from public.heats where id = heat_id))) with check (public.is_director((select event_id from public.heats where id = heat_id)));

-- Notas: todos leen; cada juez escribe solo las suyas; el juez principal puede corregir
create policy "leer notas" on public.scores for select using (public.can_read_event(event_id));
create policy "juez escribe sus notas" on public.scores for insert with check (
  judge_id = auth.uid() and public.has_event_role((select event_id from public.heats where id = heat_id), array['judge','head_judge','director']::public.member_role[]));
create policy "juez corrige sus notas" on public.scores for update using (judge_id = auth.uid() or public.can_run_heats(event_id)) with check (judge_id = auth.uid() or public.can_run_heats(event_id));
create policy "borrar notas" on public.scores for delete using (judge_id = auth.uid() or public.can_run_heats(event_id));

create policy "leer estado rides" on public.ride_status for select using (public.can_read_event(event_id));
create policy "juez principal decide" on public.ride_status for all using (public.can_run_heats(event_id))
  with check (public.can_run_heats((select event_id from public.heats where id = heat_id)));

-- ===== Tiempo real =====
alter publication supabase_realtime add table public.events, public.event_members, public.heats, public.heat_athletes, public.scores, public.ride_status, public.athletes, public.categories, public.rounds;
-- Necesario para que los borrados lleguen filtrados por event_id
alter table public.event_members replica identity full;
alter table public.heats replica identity full;
alter table public.heat_athletes replica identity full;
alter table public.scores replica identity full;
alter table public.ride_status replica identity full;
alter table public.athletes replica identity full;
alter table public.categories replica identity full;
alter table public.rounds replica identity full;

-- Invitar a un juez o director por email: si ya tiene cuenta entra directo, si no queda invitado
create or replace function public.invite_member(e uuid, mail text, r public.member_role, name text)
returns text language plpgsql security definer set search_path = public, auth as $$
declare u uuid;
begin
  if not public.is_director(e) then raise exception 'Solo el director puede invitar'; end if;
  select id into u from auth.users where lower(email) = lower(mail);
  if u is not null then
    insert into event_members (event_id, user_id, role, display_name) values (e, u, r, name)
    on conflict (event_id, user_id) do update set role = excluded.role, display_name = excluded.display_name;
    return 'member';
  end if;
  insert into event_invites (event_id, email, role, display_name) values (e, lower(mail), r, name)
  on conflict (event_id, email) do update set role = excluded.role, display_name = excluded.display_name;
  return 'invited';
end $$;
grant execute on function public.invite_member(uuid, text, public.member_role, text) to authenticated;
