-- Se ejecuta después de 01_rls_checks.sql, en una base sin 02. Se detiene en el primer fallo.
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
create or replace function pg_temp.r(a text) returns uuid language sql security definer as $$ select rider_id from public.athletes where id = ('40000000-0000-0000-0000-0000000000'||a)::uuid $$;

set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
insert into events(id,name,published) values ('10000000-0000-0000-0000-000000000002','Segundo',true),('10000000-0000-0000-0000-000000000003','Privado',false);
insert into categories(id,event_id,name) values ('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','Senior'),('20000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000003','Senior');
insert into athletes(id,event_id,category_id,name,club) values
 ('40000000-0000-0000-0000-0000000000a1','10000000-0000-0000-0000-000000000000','20000000-0000-0000-0000-000000000000','Lucía Ferrer','A'),
 ('40000000-0000-0000-0000-0000000000a2','10000000-0000-0000-0000-000000000000','20000000-0000-0000-0000-000000000000','Lucía Ferrer','B'),
 ('40000000-0000-0000-0000-0000000000a3','10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002','LUCIA  FERRER','b'),
 ('40000000-0000-0000-0000-0000000000a4','10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002','Pol Vdial',null),
 ('40000000-0000-0000-0000-0000000000a5','10000000-0000-0000-0000-000000000000','20000000-0000-0000-0000-000000000000','Pol Vidal',null),
 ('40000000-0000-0000-0000-0000000000a6','10000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000003','Secreto',null);
select pg_temp.eq(pg_temp.r('a1') <> pg_temp.r('a2'), true, 'dos del mismo nombre en una categoría no comparten ficha');
select pg_temp.eq(pg_temp.r('a3'), pg_temp.r('a2'), 'en otro evento se reconoce por nombre y club');
select pg_temp.eq(pg_temp.r('00') is not null, true, 'un rider cualquiera tiene ficha');
update athletes set name='Pol Vidal' where id='40000000-0000-0000-0000-0000000000a4';
select pg_temp.eq(pg_temp.r('a4'), pg_temp.r('a5'), 'corregir la errata une la ficha');
select pg_temp.eq((select count(*) from riders where name ilike 'pol%'), 1::bigint, 'y no deja una vacía');
update athletes set name='Pau Vidal' where id='40000000-0000-0000-0000-0000000000a4';
select pg_temp.eq(pg_temp.r('a4') <> pg_temp.r('a5'), true, 'cambiar a otro nombre separa');
select pg_temp.fails(format('select merge_riders(%L,%L)', pg_temp.r('a1'), pg_temp.r('a2')), 'misma categoría');
select merge_riders(pg_temp.r('a5'), pg_temp.r('a4'));
select pg_temp.eq(pg_temp.r('a4'), pg_temp.r('a5'), 'unir fichas');
insert into categories(id,event_id,name) values ('20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000003','Master');
insert into athletes(id,event_id,category_id,name) values ('40000000-0000-0000-0000-0000000000a7','10000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000004','pau vidal');
select pg_temp.eq(pg_temp.r('a7'), pg_temp.r('a5'), 'recuerda el nombre de la ficha unida');
select split_rider('40000000-0000-0000-0000-0000000000a7');
select pg_temp.eq(pg_temp.r('a7') <> pg_temp.r('a5'), true, 'separar una participación');
delete from athletes where id='40000000-0000-0000-0000-0000000000a7';
select pg_temp.eq((select count(*) from riders where name='pau vidal'), 0::bigint, 'sin participaciones no queda ficha');

-- Otra organización
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000009';
insert into events(id,name) values ('10000000-0000-0000-0000-000000000009','Ajeno');
insert into categories(id,event_id,name) values ('20000000-0000-0000-0000-000000000009','10000000-0000-0000-0000-000000000009','X');
insert into athletes(id,event_id,category_id,name) values ('40000000-0000-0000-0000-0000000000b1','10000000-0000-0000-0000-000000000009','20000000-0000-0000-0000-000000000009','Lucía Ferrer');
select pg_temp.eq(pg_temp.r('b1') not in (pg_temp.r('a1'), pg_temp.r('a2')), true, 'cada organización tiene sus fichas');
select pg_temp.fails(format('update athletes set rider_id=%L where id=''40000000-0000-0000-0000-0000000000b1''', pg_temp.r('a1')), 'otra organización');
select pg_temp.fails(format('select merge_riders(%L,%L)', pg_temp.r('b1'), pg_temp.r('a1')), 'fichas tuyas');
select pg_temp.fails('select split_rider(''40000000-0000-0000-0000-0000000000a1'')', 'fichas tuyas');
update riders set name='Pirata' where id=pg_temp.r('a1');
select pg_temp.eq((select count(*) from riders where name='Secreto'), 0::bigint, 'la ficha de un evento privado no se ve');
select pg_temp.fails('select publish_results(''10000000-0000-0000-0000-000000000000'',''[]'')', 'Solo el director');
select pg_temp.fails('insert into riders(name) values (''X'')', 'denied');
select pg_temp.fails('insert into results(category_id,athlete_id,event_id,label) values (''20000000-0000-0000-0000-000000000009'',''40000000-0000-0000-0000-0000000000b1'',''10000000-0000-0000-0000-000000000009'',''X'')', 'denied');

set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
select pg_temp.eq((select count(*) from riders where name='Pirata'), 0::bigint, 'nadie más edita la ficha');
select publish_results('10000000-0000-0000-0000-000000000000','[{"athlete_id":"40000000-0000-0000-0000-0000000000a1","label":"Senior","position":1,"total":90.5,"out":null,"tied":false},{"athlete_id":"40000000-0000-0000-0000-0000000000a2","label":"Senior","position":null,"total":0,"out":"dns","tied":false}]');
select pg_temp.eq((select count(*) from results), 2::bigint, 'publica');
select pg_temp.eq((select results_at is not null from events where name='Test'), true, 'marca la fecha');
select pg_temp.fails('select publish_results(''10000000-0000-0000-0000-000000000000'',''[{"athlete_id":"40000000-0000-0000-0000-0000000000a3","label":"Senior","position":1}]'')', 'no es de este evento');
select pg_temp.eq((select count(*) from results), 2::bigint, 'si falla, queda lo anterior');
insert into circuits(id,name,points) values ('60000000-0000-0000-0000-000000000001','Liga','{1000,860}');
insert into circuit_events values ('60000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000000',1.5);
select pg_temp.fails('insert into circuit_events values (''60000000-0000-0000-0000-000000000001'',''10000000-0000-0000-0000-000000000009'')', 'row-level security');

set role anon; reset request.jwt.claim.sub;
select pg_temp.eq((select count(*) from circuits), 0::bigint, 'ranking sin publicar, oculto');
select pg_temp.eq((select count(*) from circuit_events), 0::bigint, 'y sus eventos');
select pg_temp.eq((select count(*) from results), 2::bigint, 'el público ve los resultados');
select pg_temp.fails('update riders set name=''x''', 'denied');
select pg_temp.fails('insert into circuits(name,points) values (''x'',''{1}'')', 'denied');
set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
update circuits set published=true;
update events set published=false where name='Test';
set role anon; reset request.jwt.claim.sub;
select pg_temp.eq((select count(*) from circuits), 1::bigint, 'publicado, se ve');
select pg_temp.eq((select count(*) from results), 0::bigint, 'los resultados de un evento privado no');
set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-000000000009';
update circuits set name='Robado'; delete from circuit_events; delete from circuits;
set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
select pg_temp.eq((select count(*) from circuit_events), 1::bigint, 'otro no lo puede tocar');
select publish_results('10000000-0000-0000-0000-000000000000','[]');
select pg_temp.eq((select results_at from events where name='Test'), null::timestamptz, 'retirar los resultados');
delete from events where name='Test';
reset role;
\echo TODO OK 05
