-- Se ejecuta después de 01_rls_checks.sql. Se detiene en el primer fallo.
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
grant all on all tables in schema public to authenticated, anon;
create or replace function pg_temp.sc(ride int, val numeric, judge text default null) returns text language sql as $$
  select format('insert into scores(heat_id,athlete_id,ride,event_id,value%s) values (''50000000-0000-0000-0000-000000000000'',''40000000-0000-0000-0000-000000000000'',%s,''10000000-0000-0000-0000-000000000000'',%s%s)',
    case when judge is null then '' else ',judge_id' end, ride, val, case when judge is null then '' else ','''||judge||'''' end) $$;

set role authenticated;
set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
insert into event_members values ('10000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-000000000002','head_judge','JP');
update events set require_approval=true where id='10000000-0000-0000-0000-000000000000';
update categories set max_run=80, max_trick=20;
update rounds set runs=2, tricks=1, count_runs=1, count_tricks=1;
select pg_temp.fails('update rounds set runs=null', 'rounds_format_check');

-- Juez: formato de la ronda, máximos y bloqueo de aprobadas (el ride 0 quedó aprobado en 01)
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
select pg_temp.fails(pg_temp.sc(3, 10), 'fuera del formato');
select pg_temp.fails(pg_temp.sc(1, 81), 'máximo');
select pg_temp.fails(pg_temp.sc(2, 21), 'máximo');
do $$ begin execute pg_temp.sc(1, 70); execute pg_temp.sc(2, 15); end $$;
select pg_temp.fails('update scores set value=10 where ride=0', 'aprobada');
select pg_temp.fails('delete from scores where ride=0', 'aprobada');
select pg_temp.fails($$select set_rider_status('50000000-0000-0000-0000-000000000000','40000000-0000-0000-0000-000000000000','dns')$$, 'juez principal');
select pg_temp.eq((select count(*) from scores), 3::bigint, 'el juez ve también las pendientes');

-- Público: solo la aprobada
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000009';
select pg_temp.eq((select count(*) from scores), 1::bigint, 'el público solo ve la aprobada');
reset request.jwt.claim.sub; set role anon;
select pg_temp.eq((select count(*) from scores), 1::bigint, 'sin sesión solo se ve la aprobada');

-- Juez principal: corrige, completa la nota de un juez del panel y marca al rider
set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';
update scores set value=60 where ride=0;
select pg_temp.eq((select value from scores where ride=0), 60.0, 'el juez principal corrige una aprobada');
delete from scores where ride=1;
do $$ begin execute pg_temp.sc(1, 72, '00000000-0000-0000-0000-000000000001') || ' on conflict (heat_id,athlete_id,ride,judge_id) do update set value=excluded.value'; end $$;
select pg_temp.eq((select value from scores where ride=1), 72.0, 'el juez principal completa la nota que falta');
select pg_temp.fails(pg_temp.sc(1, 72, '00000000-0000-0000-0000-000000000009'), 'row-level security');
select set_rider_status('50000000-0000-0000-0000-000000000000','40000000-0000-0000-0000-000000000000','dsq');
select pg_temp.eq((select status from heat_athletes), 'dsq', 'rider descalificado');
select pg_temp.fails($$select set_rider_status('50000000-0000-0000-0000-000000000000','40000000-0000-0000-0000-000000000000','xx')$$, 'check constraint');
select set_rider_status('50000000-0000-0000-0000-000000000000','40000000-0000-0000-0000-000000000000',null);

-- Serie cerrada: el juez no borra; el juez principal sí corrige
update heats set status='done';
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
select pg_temp.fails('delete from scores where ride=1', 'no está en marcha');
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';
update scores set value=71 where ride=1;

-- Borrado del evento en cascada por su dueño
set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
delete from events where id='10000000-0000-0000-0000-000000000000';
reset role;
select pg_temp.eq((select count(*) from scores), 0::bigint, 'borrar el evento borra sus notas');
\echo TODO OK
