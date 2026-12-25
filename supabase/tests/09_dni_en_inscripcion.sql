-- Se ejecuta después de 01_rls_checks.sql, en una base sin las demás pruebas. Se detiene en el primer fallo.
-- aquí se comprueba también que las de inscripciones están cerradas. Se detiene en el primer fallo.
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
create or replace function pg_temp.reg(name text, extra jsonb default '{}') returns text language sql as $$
  select format('select register_rider(''10000000-0000-0000-0000-000000000000'', %L)', jsonb_build_object('name', name, 'birth', '2000-05-05', 'email', 'a@b.es', 'consent', true, 'cats', jsonb_build_array('20000000-0000-0000-0000-0000000000aa')) || extra) $$;
create or replace function pg_temp.dni(nm text) returns boolean language sql security definer as $$ select p.spanish_id from public.riders r left join public.rider_private p on p.rider_id = r.id where r.name = nm $$;
create or replace function pg_temp.rid(nm text) returns uuid language sql security definer as $$ select id from public.registrations where name = nm $$;
\set ev '10000000-0000-0000-0000-000000000000'

set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
insert into categories(id,event_id,name) values ('20000000-0000-0000-0000-0000000000aa',:'ev','Open');
update events set reg_open=true;
set role anon; reset request.jwt.claim.sub;
select pg_temp.eq(asks_spanish_id(:'ev'), false, 'sin ranking oficial no se pregunta');
do $$ begin execute pg_temp.reg('Ana', '{"spanish_id":true}'); end $$;
select pg_temp.eq(pg_temp.dni('Ana'), null::boolean, 'ni se guarda aunque llegue');

set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
insert into circuits(id,name,points,two_rankings) values ('60000000-0000-0000-0000-000000000001','Liga','{1000}',true);
insert into circuit_events(circuit_id,event_id) values ('60000000-0000-0000-0000-000000000001',:'ev');
set role anon; reset request.jwt.claim.sub;
select pg_temp.eq(asks_spanish_id(:'ev'), true, 'se pregunta si suma en una liga oficial');
set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
delete from circuits; update events set two_rankings=true;
set role anon; reset request.jwt.claim.sub;
select pg_temp.eq(asks_spanish_id(:'ev'), true, 'y si es una competición oficial');
select pg_temp.fails(pg_temp.reg('Bea'), 'DNI español');
select pg_temp.fails(pg_temp.reg('Bea', '{"spanish_id":"quizá"}'), 'DNI español');
do $$ begin execute pg_temp.reg('Bea', '{"spanish_id":true}'); execute pg_temp.reg('Cai', '{"spanish_id":false}'); execute pg_temp.reg('Ana', '{"spanish_id":true,"birth":"2001-01-01"}'); end $$;
select pg_temp.eq(pg_temp.dni('Bea'), true, 'el sí llega a la ficha');
select pg_temp.eq(pg_temp.dni('Cai'), false, 'el no también');
select pg_temp.eq(cardinality(official_athletes(:'ev')), 2, 'y salen en el oficial los que dicen que sí');
select pg_temp.fails('select spanish_id from registrations', 'denied');

set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
insert into categories(id,event_id,name) values ('20000000-0000-0000-0000-0000000000ab',:'ev','Master');
update events set reg_approval=true;
set role anon; reset request.jwt.claim.sub;
do $$ begin execute pg_temp.reg('Cai', '{"spanish_id":true,"cats":["20000000-0000-0000-0000-0000000000ab"]}'); execute pg_temp.reg('Dan', '{"spanish_id":true}'); end $$;
select pg_temp.eq((select count(*) from riders where name='Dan'), 0::bigint, 'sin confirmar aún no hay ficha');
set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
do $$ begin perform set_registration(r.id, x.category_id, 'confirmed') from registrations r join registration_entries x on x.registration_id = r.id where x.status = 'pending'; end $$;
select pg_temp.eq(pg_temp.dni('Dan'), true, 'al confirmar llega a la ficha');
select pg_temp.eq(pg_temp.dni('Cai'), false, 'no pisa lo que ya estaba marcado');
delete from registrations;
select pg_temp.eq(pg_temp.dni('Bea'), true, 'borrar los datos de contacto no quita la marca');
reset role;
\echo TODO OK 09
