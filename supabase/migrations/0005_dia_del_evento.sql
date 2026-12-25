-- El día del evento: cronograma editable, cronómetro de run y subcategorías que compiten juntas.
-- Solo añade columnas opcionales y funciones: lo que ya existe sigue funcionando igual.

-- schedule: bloques en orden, [{round|title, min, day, track, at}]; vacío = orden automático.
-- tracks: nombre de cada pista; vacío = una sola.
alter table public.events
  add column schedule jsonb not null default '[]' check (jsonb_typeof(schedule) = 'array'),
  add column tracks text[] not null default '{}';

-- Duración de una run para el cronómetro; null = sin cuenta atrás
alter table public.categories add column run_seconds int check (run_seconds between 5 and 600);

-- Riders de una misma categoría y sorteo con resultado separado
alter table public.athletes add column division text;

-- Rider en pista y su cuenta atrás: {a: rider, r: ride, sec: duración, start: ms del servidor o null si está en pausa, left: ms que quedaban}
alter table public.heats add column clock jsonb;

-- La hora la pone el servidor para que todos los móviles vean la misma cuenta atrás
create or replace function public.server_now() returns bigint language sql volatile set search_path = '' as $$
  select (extract(epoch from clock_timestamp()) * 1000)::bigint;
$$;

-- Con permisos de quien llama: la política «llevar series» solo deja al director y al juez principal
create or replace function public.set_clock(h uuid, action text, a uuid default null, r int default null, sec int default null) returns void
language plpgsql set search_path = public as $$
declare t bigint := public.server_now(); c jsonb; st heat_status;
begin
  if not public.can_run_heats((select event_id from heats where id = h)) then
    raise exception 'Solo el juez principal puede llevar el cronómetro';
  end if;
  select clock, status into c, st from heats where id = h for update;
  if action = 'start' then
    if st <> 'live' then raise exception 'La serie no está en marcha'; end if;
    if r is null or r < 0 or sec is null or sec not between 0 and 600 then raise exception 'Datos del cronómetro no válidos'; end if;
    if not exists (select 1 from heat_athletes where heat_id = h and athlete_id = a) then raise exception 'El rider no está en esta serie'; end if;
    c := jsonb_build_object('a', a, 'r', r, 'sec', sec, 'start', t, 'left', sec * 1000);
  elsif action = 'pause' then
    if c is null or c->>'start' is null then return; end if;
    c := c || jsonb_build_object('left', greatest(0, (c->>'left')::bigint - (t - (c->>'start')::bigint)), 'start', null);
  elsif action = 'resume' then
    if c is null or c->>'start' is not null then return; end if;
    c := c || jsonb_build_object('start', t);
  elsif action = 'clear' then c := null;
  else raise exception 'Acción no válida';
  end if;
  update heats set clock = c where id = h;
end $$;
revoke execute on function public.set_clock(uuid, text, uuid, int, int) from public, anon;
grant execute on function public.set_clock(uuid, text, uuid, int, int) to authenticated;
grant execute on function public.server_now() to anon, authenticated;
