-- Se ejecuta después de 01_rls_checks.sql, en una base sin 02, 05 ni 06. Se detiene en el primer fallo.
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

set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
insert into events(id,name,published,imported) values ('10000000-0000-0000-0000-0000000000f1','Trasladado',true,'Dos rondas');
insert into categories(id,event_id,name) values ('20000000-0000-0000-0000-0000000000f1','10000000-0000-0000-0000-0000000000f1','U14'),('20000000-0000-0000-0000-0000000000f2','10000000-0000-0000-0000-0000000000f1','U18');
insert into athletes(id,event_id,category_id,name) values ('40000000-0000-0000-0000-0000000000f1','10000000-0000-0000-0000-0000000000f1','20000000-0000-0000-0000-0000000000f1','Lía Uno'),('40000000-0000-0000-0000-0000000000f2','10000000-0000-0000-0000-0000000000f1','20000000-0000-0000-0000-0000000000f2','Lía Dos');
reset role;
insert into results(category_id,athlete_id,event_id,label,position,total,detail) values ('20000000-0000-0000-0000-0000000000f1','40000000-0000-0000-0000-0000000000f1','10000000-0000-0000-0000-0000000000f1','U14',1,18.13,'[{"l":"Ronda 1","v":18.13}]');
set role authenticated;
select pg_temp.fails('select publish_results(''10000000-0000-0000-0000-0000000000f1'',''[]'')', 'otra aplicación');
select pg_temp.eq((select count(*) from results where event_id='10000000-0000-0000-0000-0000000000f1'), 1::bigint, 'no se puede borrar un resultado trasladado al volver a publicar');

insert into rider_private values (pg_temp.r('Lía Uno'),'2014-05-06',null,null),(pg_temp.r('Lía Dos'),'2000-01-01','ABC1','Fed');
select pg_temp.eq((select count(*) from rider_private), 2::bigint, 'el dueño ve los datos privados');
select merge_riders(pg_temp.r('Lía Uno'), pg_temp.r('Lía Dos'));
select pg_temp.eq((select birth||'/'||license||'/'||federation from rider_private), '2014-05-06/ABC1/Fed', 'al unir se conservan los datos de las dos');

-- Otra cuenta y el público ven la ficha del evento público, pero no sus datos
set request.jwt.claim.sub='00000000-0000-0000-0000-0000000000a1';
select pg_temp.eq((select count(*) from riders where name='Lía Uno'), 1::bigint, 'la ficha es pública');
select pg_temp.eq((select count(*) from rider_private), 0::bigint, 'sus datos privados no');
select pg_temp.fails(format('insert into rider_private values (%L,null,null,null)', pg_temp.r('Lía Uno')), 'row-level security');
update rider_private set license='X';
set role anon; reset request.jwt.claim.sub;
select pg_temp.eq((select count(*) from riders where name='Lía Uno'), 1::bigint, 'el público ve la ficha');
select pg_temp.fails('select * from rider_private', 'denied');
reset role;
select pg_temp.eq((select license from rider_private), 'ABC1', 'nadie más los cambia');
