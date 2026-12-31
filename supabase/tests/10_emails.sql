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
create or replace function pg_temp.reg(name text, extra jsonb default '{}') returns void language plpgsql as $$
begin perform register_rider('10000000-0000-0000-0000-000000000000', jsonb_build_object('name', name, 'birth', '2000-05-05', 'email', name||'@b.es', 'consent', true, 'cats', jsonb_build_array('20000000-0000-0000-0000-0000000000aa')) || extra); end $$;
create or replace function pg_temp.q() returns text language sql security definer as $$ select coalesce(string_agg(kind||':'||to_email, ' ' order by kind, to_email), '') from public.emails where sent_at is null and failed_at is null $$;
create or replace function pg_temp.key() returns uuid language sql security definer as $$ select secret from public.email_config $$;
create or replace function pg_temp.sent() returns int language plpgsql as $$
declare j jsonb := claim_emails(pg_temp.key()); x jsonb;
begin for x in select * from jsonb_array_elements(j) loop perform finish_email(pg_temp.key(), (x->>'id')::uuid, 'sent'); end loop; return jsonb_array_length(j); end $$;
create or replace function pg_temp.tok(nm text) returns uuid language sql security definer as $$ select token from public.registrations where name = nm $$;
\set ev '10000000-0000-0000-0000-000000000000'
\set dir '''00000000-0000-0000-0000-00000000000d'''

-- Equipo
set role authenticated; set request.jwt.claim.sub=:dir;
select pg_temp.fails($$select invite_member('10000000-0000-0000-0000-000000000000','nada','judge','X')$$, 'email válido');
select pg_temp.eq(invite_member(:'ev',' Nueva@X.es ','judge','Nueva'), 'invited', 'sin cuenta queda invitada');
select pg_temp.eq(invite_member(:'ev','otro@x.es','head_judge','Otro'), 'member', 'con cuenta entra');
select pg_temp.eq(invite_member(:'ev','dir@x.es','director','Dir'), 'member', 'el director se apunta a sí mismo');
select pg_temp.eq(pg_temp.q(), 'invite:nueva@x.es member:otro@x.es', 'un email a cada invitado y ninguno a uno mismo');
select pg_temp.eq((select count(*) from emails), 2::bigint, 'el director ve los envíos');
select pg_temp.fails('select error from emails', 'denied');
select pg_temp.fails('select * from email_config', 'denied');
select pg_temp.fails($$insert into emails(event_id,kind,to_email) values ('10000000-0000-0000-0000-000000000000','invite','a@a.es')$$, 'denied');
select pg_temp.fails($$select queue_email('10000000-0000-0000-0000-000000000000','invite','a@a.es',null,null,null,null)$$, 'denied');
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
select pg_temp.eq((select count(*) from emails), 0::bigint, 'un juez no los ve');
select pg_temp.fails($$select invite_member('10000000-0000-0000-0000-000000000000','a@a.es','judge','X')$$, 'Solo el director');

-- Enviar pide la clave
set role anon; reset request.jwt.claim.sub;
select pg_temp.fails('select count(*) from emails', 'denied');
select pg_temp.fails('select claim_emails(gen_random_uuid())', 'No autorizado');
select pg_temp.fails('select claim_emails(null)', 'No autorizado');
select pg_temp.fails($$select finish_email(gen_random_uuid(), gen_random_uuid(), 'sent')$$, 'No autorizado');
create temp table got as select claim_emails(pg_temp.key()) j;
select pg_temp.eq(jsonb_array_length(j), 2, 'con la clave se recogen') from got;
select pg_temp.eq(j->0->'event'->>'name', 'Test', 'con los datos del evento') from got;
select pg_temp.eq(pg_temp.sent(), 0, 'lo que se está enviando no se coge dos veces');
do $$ begin perform finish_email(pg_temp.key(), (j->0->>'id')::uuid, 'sent') from got; perform finish_email(pg_temp.key(), (j->1->>'id')::uuid, 'retry', '500') from got; end $$;
reset role;
select pg_temp.eq((select count(*) from emails where sent_at is not null), 1::bigint, 'enviado');
select pg_temp.eq((select next_try > now() and error = '500' from emails where sent_at is null), true, 'el que falla espera');
delete from emails;

-- Inscripciones
set role authenticated; set request.jwt.claim.sub=:dir;
insert into categories(id,event_id,name,capacity) values ('20000000-0000-0000-0000-0000000000aa',:'ev','Open',1), ('20000000-0000-0000-0000-0000000000ab',:'ev','Master',null);
update events set reg_open=true, reg_info='Trae casco';
set role anon; reset request.jwt.claim.sub;
do $$ begin perform pg_temp.reg('Ana'); perform pg_temp.reg('Bea'); perform pg_temp.reg('Cai'); end $$;
select pg_temp.eq(pg_temp.q(), 'registration:ana@b.es registration:bea@b.es registration:cai@b.es', 'uno por inscripción, también si entra al momento');
delete from got; insert into got select claim_emails(pg_temp.key());
select pg_temp.eq((select string_agg(x->>'name'||' '||(x->'entries'->0->>'status')||coalesce(x->'entries'->0->>'place',''), ', ' order by x->>'name') from got, jsonb_array_elements(j) x), 'Ana confirmed, Bea waitlist1, Cai waitlist2', 'con el estado de cada una');
select pg_temp.eq(j->0->'event'->>'info', 'Trae casco', 'y la información del director') from got;
do $$ begin perform finish_email(pg_temp.key(), (x->>'id')::uuid, 'sent') from got, jsonb_array_elements(j) x; end $$;
do $$ begin perform cancel_registration(pg_temp.tok('Ana'), '20000000-0000-0000-0000-0000000000aa'); end $$;
select pg_temp.eq(pg_temp.q(), 'place:bea@b.es', 'al quedar plaza se avisa a la primera de la espera');
do $$ begin perform cancel_registration(pg_temp.tok('Bea'), '20000000-0000-0000-0000-0000000000aa'); end $$;
delete from got; insert into got select claim_emails(pg_temp.key());
select pg_temp.eq((select string_agg(x->>'to'||' '||(x->>'category'), ',') from got, jsonb_array_elements(j) x), 'cai@b.es Open', 'si la pierde antes del envío no se le avisa');
do $$ begin perform finish_email(pg_temp.key(), (x->>'id')::uuid, 'sent') from got, jsonb_array_elements(j) x; end $$;

-- Con aprobación, el email de plaza sale al confirmar el director
set role authenticated; set request.jwt.claim.sub=:dir;
update events set reg_approval=true;
set role anon; reset request.jwt.claim.sub;
do $$ begin perform pg_temp.reg('Dan', '{"cats":["20000000-0000-0000-0000-0000000000ab"]}'); perform pg_temp.reg('Eva', '{"cats":["20000000-0000-0000-0000-0000000000ab"]}'); end $$;
set role authenticated; set request.jwt.claim.sub=:dir;
do $$ begin perform set_registration(r.id, '20000000-0000-0000-0000-0000000000ab', 'confirmed') from registrations r where name='Dan'; end $$;
select pg_temp.eq(pg_temp.q(), 'registration:dan@b.es registration:eva@b.es', 'si el primero aún no ha salido, no hace falta otro');
set role anon; reset request.jwt.claim.sub;
select pg_temp.eq(pg_temp.sent(), 2, 'salen los dos');
set role authenticated; set request.jwt.claim.sub=:dir;
do $$ begin perform set_registration(r.id, '20000000-0000-0000-0000-0000000000ab', 'confirmed') from registrations r where name='Eva'; end $$;
select pg_temp.eq(pg_temp.q(), 'place:eva@b.es', 'al confirmarla después, sí');
delete from registrations where name='Eva';
select pg_temp.eq(pg_temp.q(), '', 'borrar sus datos borra también sus emails');

-- Límites
do $$ begin for i in 1..12 loop perform invite_member('10000000-0000-0000-0000-000000000000','pesado@x.es','judge','P'); end loop; end $$;
select pg_temp.eq((select count(*) from emails where to_email='pesado@x.es' and failed_at is null), 10::bigint, 'como mucho 10 al día por dirección');
reset role;
update email_config set daily_cap = (select count(*) from emails where sent_at is not null) + 3;
set role anon;
select pg_temp.eq(pg_temp.sent(), 3, 'respeta el cupo del día');
select pg_temp.eq(pg_temp.sent(), 0, 'y no pasa de ahí');
reset role;
update email_config set daily_cap = 80;
set role anon;
delete from got; insert into got select claim_emails(pg_temp.key());
do $$ begin perform finish_email(pg_temp.key(), (x->>'id')::uuid, 'hold', '429', 30) from got, jsonb_array_elements(j) x; end $$;
reset role;
select pg_temp.eq((select count(*) from emails where sent_at is null and failed_at is null and attempts = 0 and next_try > now() + interval '29 min'), 7::bigint, 'esperar por cupo no gasta intentos');
update emails set attempts=4, next_try=now() where sent_at is null and failed_at is null;
set role anon;
delete from got; insert into got select claim_emails(pg_temp.key());
do $$ begin perform finish_email(pg_temp.key(), (x->>'id')::uuid, 'retry', '500') from got, jsonb_array_elements(j) x; end $$;
select pg_temp.eq(pg_temp.q(), '', 'al quinto fallo se deja');
reset role;
\echo TODO OK 10
