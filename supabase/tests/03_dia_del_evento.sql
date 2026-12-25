-- Se ejecuta después de 01_rls_checks.sql, en una base sin 02 (que termina borrando el evento). Se detiene en el primer fallo.
\set ON_ERROR_STOP 1
reset role;
create or replace function pg_temp.fails(q text, msg text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm not ilike '%'||msg||'%' then raise exception 'Error inesperado: % (se esperaba %)', sqlerrm, msg; end if;
    raise notice 'ok, rechazado: %', sqlerrm; return;
  end;
  raise exception 'Debía fallar: %', q;
end $$;
create or replace function pg_temp.eq(got anyelement, want anyelement, what text) returns void language plpgsql as $$
begin if got is distinct from want then raise exception '%: % en vez de %', what, got, want; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.ck(action text, extra text default '') returns text language sql as $$
  select format('select set_clock(''50000000-0000-0000-0000-000000000000'',%L%s)', action, extra) $$;
create or replace function pg_temp.start(r int, sec int, ath text default '40000000-0000-0000-0000-000000000000') returns text language sql as $$
  select pg_temp.ck('start', format(',%L,%s,%s', ath, r, sec)) $$;
grant all on all tables in schema public to authenticated, anon;
insert into event_members values ('10000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-000000000002','head_judge','JP');
update heats set status='live' where id='50000000-0000-0000-0000-000000000000';

-- Solo el juez principal y el director llevan el cronómetro
set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
select pg_temp.fails(pg_temp.start(0, 45), 'juez principal');
set role anon; reset request.jwt.claim.sub;
select pg_temp.fails(pg_temp.start(0, 45), 'permission denied');
select pg_temp.eq(server_now() > 1700000000000, true, 'el público lee la hora del servidor');

set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';
select pg_temp.fails(pg_temp.start(0, 45, '40000000-0000-0000-0000-00000000ffff'), 'no está en esta serie');
select pg_temp.fails(pg_temp.start(0, 5000), 'no válidos');
do $$ begin execute pg_temp.start(0, 45); end $$;
select pg_temp.eq((select (clock->>'left')::int from heats), 45000, 'cuenta atrás en marcha');
select pg_sleep(0.3);
do $$ begin execute pg_temp.ck('pause'); end $$;
select pg_temp.eq((select clock->>'start' is null and (clock->>'left')::int between 40000 and 44750 from heats), true, 'la pausa guarda lo que queda');
do $$ begin execute pg_temp.ck('resume'); end $$;
select pg_temp.eq((select clock->>'start' is not null from heats), true, 'sigue');
do $$ begin execute pg_temp.ck('clear'); end $$;
select pg_temp.eq((select clock is null from heats), true, 'se quita de pista');
update heats set status='done';
select pg_temp.fails(pg_temp.start(0, 45), 'no está en marcha');

-- El cronograma y los riders de la serie son del director
update events set schedule='[{"title":"x"}]';
select pg_temp.eq((select schedule from events), '[]'::jsonb, 'el juez principal no cambia el cronograma');
delete from heat_athletes;
select pg_temp.eq((select count(*) from heat_athletes), 1::bigint, 'el juez principal no saca riders');
set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
update events set schedule='[{"title":"Comida","min":30,"day":0,"track":0}]', tracks='{Street,Park}';
select pg_temp.eq((select schedule->0->>'title' from events), 'Comida', 'el director guarda el cronograma');
select pg_temp.fails($$update events set schedule='{}'$$, 'check constraint');
insert into heats(id,event_id,category_id,round_id,number) select '50000000-0000-0000-0000-000000000002',event_id,category_id,round_id,number+50 from heats limit 1;
update heat_athletes set heat_id='50000000-0000-0000-0000-000000000002', start_order=1, status=null;
select pg_temp.eq((select heat_id::text from heat_athletes), '50000000-0000-0000-0000-000000000002', 'el director pasa un rider a otra serie');
insert into heat_athletes(heat_id,athlete_id,event_id,start_order) select heat_id,athlete_id,event_id,7 from heat_athletes on conflict (heat_id,athlete_id) do update set start_order=excluded.start_order;
select pg_temp.eq((select start_order from heat_athletes), 7, 'el director cambia el orden de salida');
reset role;
\echo TODO OK 03
