-- Se ejecuta después de 01_rls_checks.sql, en una base sin 02 ni 05. Se detiene en el primer fallo.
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
\set liga '60000000-0000-0000-0000-000000000001'

set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
insert into circuits(id,name,points,published) values (:'liga','Liga','{1000,860}',true);
insert into athletes(event_id,category_id,name,club) values ('10000000-0000-0000-0000-000000000000','20000000-0000-0000-0000-000000000000','Lucía Ferrer','Royals');
select pg_temp.eq(add_circuit_rider(:'liga','LUCIA ferrer'), pg_temp.r('Lucía Ferrer'), 'apunta la ficha que ya existe');
select pg_temp.eq(add_circuit_rider(:'liga','Lucia Ferrer','royals'), pg_temp.r('Lucía Ferrer'), 'repetir no duplica');
select pg_temp.eq(add_circuit_rider(:'liga','Lucia Ferrer','Alcoy') <> pg_temp.r('Lucía Ferrer'), true, 'mismo nombre y otro club es otra persona');
select add_circuit_rider(:'liga','Nora Nueva');
select pg_temp.eq((select count(*) from circuit_riders), 3::bigint, 'tres en la liga');
select pg_temp.fails(format('select add_circuit_rider(%L,'' - '')', :'liga'), 'Escribe el nombre');
-- Compite, se borra la participación y sigue en la liga
insert into athletes(id,event_id,category_id,name) values ('40000000-0000-0000-0000-0000000000c1','10000000-0000-0000-0000-000000000000','20000000-0000-0000-0000-000000000000','nora nueva');
select pg_temp.eq((select rider_id from athletes where id='40000000-0000-0000-0000-0000000000c1'), pg_temp.r('Nora Nueva'), 'al competir se enlaza sola');
set role anon; reset request.jwt.claim.sub;
select pg_temp.eq((select count(*) from circuit_riders), 3::bigint, 'el público lee los identificadores');
select pg_temp.eq((select count(*) from circuit_riders c join riders r on r.id=c.rider_id where r.club='Alcoy'), 0::bigint, 'pero no el nombre de quien no ha competido');
select pg_temp.fails('delete from circuit_riders', 'denied');
select pg_temp.fails(format('select add_circuit_rider(%L,''X'')', :'liga'), 'denied');
set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
delete from athletes where id='40000000-0000-0000-0000-0000000000c1';
select pg_temp.eq(pg_temp.r('Nora Nueva') is not null, true, 'la ficha sigue mientras esté en la liga');
-- Unir fichas conserva la liga
select merge_riders(pg_temp.r('Lucía Ferrer'), pg_temp.r('Lucia Ferrer'));
select pg_temp.eq((select count(*) from circuit_riders), 2::bigint, 'unidas, una sola vez');
select pg_temp.eq(pg_temp.r('Lucia Ferrer'), null::uuid, 'la otra ficha desaparece');
insert into circuits(id,name,points) values ('60000000-0000-0000-0000-000000000002','Otra','{1}');
select add_circuit_rider('60000000-0000-0000-0000-000000000002','Lucy F');
select merge_riders(pg_temp.r('Lucía Ferrer'), pg_temp.r('Lucy F'));
select pg_temp.eq((select count(*) from circuit_riders where rider_id=pg_temp.r('Lucía Ferrer')), 2::bigint, 'hereda la liga de la otra');
delete from circuit_riders where rider_id=pg_temp.r('Nora Nueva');
select pg_temp.eq(pg_temp.r('Nora Nueva'), null::uuid, 'fuera de la liga y sin competir no se conserva');
-- Otra organización
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000009';
insert into circuits(id,name,points) values ('60000000-0000-0000-0000-000000000009','Ajena','{1}');
select pg_temp.fails(format('select add_circuit_rider(%L,''X'')', :'liga'), 'tus ligas');
select pg_temp.fails(format('insert into circuit_riders values (%L,%L)', '60000000-0000-0000-0000-000000000009', pg_temp.r('Lucía Ferrer')), 'row-level security');
select pg_temp.fails(format('insert into circuit_riders values (%L,%L)', :'liga', pg_temp.r('Lucía Ferrer')), 'row-level security');
delete from circuit_riders;
update circuits set members_only=true where id=:'liga';
set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
select pg_temp.eq((select count(*) from circuit_riders), 2::bigint, 'nadie más la toca');
select pg_temp.eq((select members_only from circuits where id=:'liga'), false, 'ni cambia quién suma');
select add_circuit_rider(:'liga','Solo Lista');
delete from circuits where id=:'liga';
select pg_temp.eq(pg_temp.r('Solo Lista'), null::uuid, 'borrar la liga limpia las fichas vacías');
reset role;
\echo TODO OK 06
