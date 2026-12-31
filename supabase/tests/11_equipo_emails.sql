-- Se ejecuta después de 01_rls_checks.sql, en una base sin 02. Se detiene en el primer fallo.
\set ON_ERROR_STOP 1
reset role;
create or replace function pg_temp.eq(got anyelement, want anyelement, what text) returns void language plpgsql as $$
begin if got is distinct from want then raise exception '%: % en vez de %', what, got, want; end if; raise notice 'ok: %', what; end $$;
\set ev '10000000-0000-0000-0000-000000000000'
set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
select pg_temp.eq((select email from team_emails(:'ev') where user_id = '00000000-0000-0000-0000-000000000001'), 'j1@x.es', 'el director ve el email de su equipo');
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
select pg_temp.eq((select count(*) from team_emails(:'ev')), 0::bigint, 'un juez no');
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000009';
select pg_temp.eq((select count(*) from team_emails(:'ev')), 0::bigint, 'ni alguien de fuera');
reset role;
select pg_temp.eq(has_function_privilege('anon', 'public.team_emails(uuid)', 'execute'), false, 'ni sin cuenta');
\echo TODO OK 11
