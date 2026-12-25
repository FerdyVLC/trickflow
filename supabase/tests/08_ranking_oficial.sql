-- Se ejecuta después de 01_rls_checks.sql, en una base sin las demás pruebas. Se detiene en el primer fallo.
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
create or replace function pg_temp.r(n text) returns uuid language sql security definer as $$ select id from public.riders where name = n order by created_at limit 1 $$;

create or replace function pg_temp.a(n text) returns uuid language sql security definer as $$ select id from public.athletes where name = n order by created_at limit 1 $$;
\set ev '10000000-0000-0000-0000-0000000000e1'
\set liga '60000000-0000-0000-0000-0000000000e1'

set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
insert into events(id,name,published) values (:'ev','Autonómico',true),('10000000-0000-0000-0000-0000000000e2','Privado',false);
insert into categories(id,event_id,name) values ('20000000-0000-0000-0000-0000000000e1',:'ev','U14'),('20000000-0000-0000-0000-0000000000e2','10000000-0000-0000-0000-0000000000e2','U14'),('20000000-0000-0000-0000-0000000000e3',:'ev','U18');
insert into athletes(event_id,category_id,name) values (:'ev','20000000-0000-0000-0000-0000000000e1','Con Dni'),(:'ev','20000000-0000-0000-0000-0000000000e1','Sin Dni'),(:'ev','20000000-0000-0000-0000-0000000000e1','Sin Marcar'),
  ('10000000-0000-0000-0000-0000000000e2','20000000-0000-0000-0000-0000000000e2','Solo Privado'),(:'ev','20000000-0000-0000-0000-0000000000e3','Con Dni Bis');
insert into rider_private(rider_id,spanish_id) values (pg_temp.r('Con Dni'),true),(pg_temp.r('Sin Dni'),false),(pg_temp.r('Solo Privado'),true),(pg_temp.r('Con Dni Bis'),null);
insert into circuits(id,name,points,published) values (:'liga','Liga','{1000,860}',true);
insert into circuit_events(circuit_id,event_id) values (:'liga',:'ev'),(:'liga','10000000-0000-0000-0000-0000000000e2');

set role anon; reset request.jwt.claim.sub;
select pg_temp.eq(cardinality(official_athletes(:'ev')), 0, 'sin ranking oficial no se sabe quién tiene DNI');
select pg_temp.eq(cardinality(official_riders(:'liga')), 0, 'ni en la liga');
set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-0000000000a1';
update events set two_rankings=true; update circuits set two_rankings=true;
set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
select pg_temp.eq((select count(*) from events where two_rankings) + (select count(*) from circuits where two_rankings), 0::bigint, 'otra cuenta no lo activa');
update events set two_rankings=true; update circuits set two_rankings=true;
select pg_temp.eq(cardinality(official_riders(:'liga')), 2, 'el dueño ve a todos los suyos');

set role anon; reset request.jwt.claim.sub;
select pg_temp.eq(official_athletes(:'ev'), array[pg_temp.a('Con Dni')], 'el público ve quién está en el oficial');
select pg_temp.eq(cardinality(official_athletes('10000000-0000-0000-0000-0000000000e2')), 0, 'de un evento privado no');
select pg_temp.eq(official_riders(:'liga'), array[pg_temp.r('Con Dni')], 'en la liga, solo por sus eventos públicos');
select pg_temp.fails('select spanish_id from rider_private', 'denied');
set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
update circuits set published=false;
set role anon; reset request.jwt.claim.sub;
select pg_temp.eq(cardinality(official_riders(:'liga')), 0, 'una liga sin publicar no dice nada');

set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
select merge_riders(pg_temp.r('Con Dni Bis'), pg_temp.r('Con Dni'));
select pg_temp.eq((select spanish_id from rider_private where rider_id=pg_temp.r('Con Dni Bis')), true, 'al unir fichas se conserva el dato');
reset role;
\echo TODO OK 08
