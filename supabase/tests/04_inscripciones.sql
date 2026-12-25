-- Se ejecuta después de 01_rls_checks.sql, en una base sin 02. No des permisos generales a las tablas después de las migraciones:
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
create or replace function pg_temp.st(nm text) returns text language sql security definer as $$
  select string_agg(x.status::text, ',' order by x.n) from public.registration_entries x join public.registrations r on r.id = x.registration_id where r.name = nm $$;
create or replace function pg_temp.tok(nm text) returns uuid language sql security definer as $$ select token from public.registrations where name = nm $$;
create or replace function pg_temp.rid(nm text) returns uuid language sql security definer as $$ select id from public.registrations where name = nm $$;

set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
insert into categories(id,event_id,name,capacity,min_age,max_age) values ('20000000-0000-0000-0000-0000000000aa','10000000-0000-0000-0000-000000000000','U18+',2,18,40);
update events set starts_on='2027-06-01', reg_fields='[{"id":"f1","label":"Talla","required":true}]';

set role anon; reset request.jwt.claim.sub;
select pg_temp.fails(pg_temp.reg('Ana'), 'no está abierta');
set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
update events set reg_open=true, reg_closes_at=now()-interval '1 min';
set role anon; reset request.jwt.claim.sub;
select pg_temp.fails(pg_temp.reg('Ana'), 'no está abierta');
set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
update events set reg_closes_at=now()+interval '1 day', reg_max_categories=1;

set role anon; reset request.jwt.claim.sub;
select pg_temp.fails(pg_temp.reg('Ana'), 'Falta responder: Talla');
do $$ begin execute pg_temp.reg('Ana', '{"answers":{"f1":"M","otro":"x"}}'); end $$;
select pg_temp.eq(pg_temp.st('Ana'), 'confirmed', 'con plaza queda confirmada');
select pg_temp.eq((select count(*) from athletes where name='Ana'), 1::bigint, 'y aparece como rider');
select pg_temp.fails(pg_temp.reg('ana', '{"answers":{"f1":"M"}}'), 'como máximo');
select pg_temp.fails(pg_temp.reg('Peque', '{"answers":{"f1":"M"},"birth":"2015-01-01"}'), 'tutor');
select pg_temp.fails(pg_temp.reg('Peque', '{"answers":{"f1":"M"},"birth":"2015-01-01","guardian":"Marta"}'), 'Por edad');
select pg_temp.fails(pg_temp.reg('Sin', '{"answers":{"f1":"M"},"consent":false}'), 'aceptar');
select pg_temp.fails(pg_temp.reg('Sin', '{"answers":{"f1":"M"},"cats":[]}'), 'al menos una');
select pg_temp.fails(pg_temp.reg('Sin', '{"answers":{"f1":"M"},"email":"nada"}'), 'email');
select pg_temp.fails(pg_temp.reg('Sin', '{"answers":{"f1":"M"},"cats":["20000000-0000-0000-0000-000000000000"]}'), 'sorteo hecho');
select pg_temp.eq(pg_temp.st('Sin'), null, 'un rechazo no deja nada guardado');
do $$ begin execute pg_temp.reg('Bea', '{"answers":{"f1":"S"}}'); execute pg_temp.reg('Carla', '{"answers":{"f1":"S"}}'); execute pg_temp.reg('Dani', '{"answers":{"f1":"S"}}'); end $$;
select pg_temp.eq(pg_temp.st('Bea')||' '||pg_temp.st('Carla')||' '||pg_temp.st('Dani'), 'confirmed waitlist waitlist', 'sin plazas va a la lista de espera');
select pg_temp.eq((registration_status(pg_temp.tok('Dani'))->'entries'->0->>'place')::int, 2, 've su puesto en la espera');
select pg_temp.eq(registration_status(pg_temp.tok('Dani')) ? 'email', false, 'el enlace no enseña datos de contacto');
select pg_temp.eq(registration_status(gen_random_uuid()), null, 'un código inventado no devuelve nada');

-- Datos personales cerrados
select pg_temp.fails('select * from registrations', 'permission denied');
select pg_temp.fails('select * from registration_entries', 'permission denied');
select pg_temp.fails($$select set_registration(gen_random_uuid(),gen_random_uuid(),'confirmed')$$, 'permission denied');
select pg_temp.fails($$select reg_confirm(gen_random_uuid(),gen_random_uuid())$$, 'permission denied');
set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
select pg_temp.eq((select count(*) from registrations), 0::bigint, 'un juez no lee inscripciones');
select pg_temp.fails(format('select set_registration(%L,%L,''cancelled'')', pg_temp.rid('Ana'), '20000000-0000-0000-0000-0000000000aa'), 'Solo el director');

-- Cancelar da la plaza al primero de la espera
set role anon; reset request.jwt.claim.sub;
do $$ begin perform cancel_registration(pg_temp.tok('Ana'), '20000000-0000-0000-0000-0000000000aa'); end $$;
select pg_temp.eq(pg_temp.st('Ana')||' '||pg_temp.st('Carla')||' '||pg_temp.st('Dani'), 'cancelled confirmed waitlist', 'cancelar da paso al siguiente');
select pg_temp.eq((select count(*) from athletes where name='Ana'), 0::bigint, 'y sale de la lista de riders');

-- Director
set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
select pg_temp.eq((select count(*) from registrations), 4::bigint, 'el director las lee');
update registrations set paid=true where name='Bea';
select pg_temp.eq((select paid from registrations where name='Bea'), true, 'marca el pago');
select pg_temp.fails($$update registrations set email='x@x.es'$$, 'permission denied');
do $$ begin perform set_registration(pg_temp.rid('Dani'), '20000000-0000-0000-0000-0000000000aa', 'confirmed'); end $$;
select pg_temp.eq(pg_temp.st('Dani'), 'confirmed', 'el director puede pasar del límite de plazas');
do $$ begin perform set_registration(pg_temp.rid('Bea'), '20000000-0000-0000-0000-0000000000aa', 'waitlist'); end $$;
select pg_temp.eq(pg_temp.st('Bea'), 'waitlist', 'y devolver a la espera');
update events set reg_approval=true;
do $$ begin execute pg_temp.reg('Eva', '{"answers":{"f1":"S"}}'); end $$;
select pg_temp.eq(pg_temp.st('Eva'), 'pending', 'con aprobación queda pendiente');
insert into rounds(id,event_id,category_id,idx,name) values ('30000000-0000-0000-0000-0000000000aa','10000000-0000-0000-0000-000000000000','20000000-0000-0000-0000-0000000000aa',0,'Final');
insert into heats(id,event_id,category_id,round_id,number) values ('50000000-0000-0000-0000-0000000000aa','10000000-0000-0000-0000-000000000000','20000000-0000-0000-0000-0000000000aa','30000000-0000-0000-0000-0000000000aa',1);
insert into heat_athletes(heat_id,athlete_id,event_id,start_order) select '50000000-0000-0000-0000-0000000000aa',id,event_id,1 from athletes where name='Dani';
select pg_temp.fails(format('select set_registration(%L,%L,''cancelled'')', pg_temp.rid('Dani'), '20000000-0000-0000-0000-0000000000aa'), 'está en una serie');
select pg_temp.fails(format('select cancel_registration(%L,%L)', pg_temp.tok('Dani'), '20000000-0000-0000-0000-0000000000aa'), 'avisa a la organización');
delete from registrations;
select pg_temp.eq((select count(*) from athletes where name='Dani'), 1::bigint, 'borrar los datos personales no quita al rider');
reset role;
\echo TODO OK 04
