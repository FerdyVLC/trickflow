grant all on all tables in schema public to authenticated, anon;
\set ON_ERROR_STOP 0
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-00000000000d','dir@x.es'),
 ('00000000-0000-0000-0000-000000000001','j1@x.es'),
 ('00000000-0000-0000-0000-000000000002','j2@x.es'),
 ('00000000-0000-0000-0000-000000000009','otro@x.es');
set role authenticated;
set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
insert into events(id,name) values ('10000000-0000-0000-0000-000000000000','Test') ;
insert into event_members values ('10000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-000000000001','judge','J1');
insert into event_invites(event_id,email,role,display_name) values ('10000000-0000-0000-0000-000000000000','nuevo@x.es','judge','Nuevo');
insert into categories(id,event_id,name) values ('20000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000000','Senior');
insert into rounds(id,event_id,category_id,idx,name) values ('30000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000000','20000000-0000-0000-0000-000000000000',0,'Final');
insert into athletes(id,event_id,category_id,name) values ('40000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000000','20000000-0000-0000-0000-000000000000','Rider');
insert into heats(id,event_id,category_id,round_id,number) values ('50000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000000','20000000-0000-0000-0000-000000000000','30000000-0000-0000-0000-000000000000',1);
insert into heat_athletes(heat_id,athlete_id,event_id,start_order) values ('50000000-0000-0000-0000-000000000000','40000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000000',1);
\echo '--- juez puntua serie no iniciada (debe fallar)'
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
insert into scores(heat_id,athlete_id,ride,event_id,value) values ('50000000-0000-0000-0000-000000000000','40000000-0000-0000-0000-000000000000',0,'10000000-0000-0000-0000-000000000000',50);
\echo '--- juez intenta iniciar serie (0 filas)'
update heats set status='live' where id='50000000-0000-0000-0000-000000000000';
set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
update heats set status='live', started_at=now() where id='50000000-0000-0000-0000-000000000000';
\echo '--- juez puntua (ok)'
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
insert into scores(heat_id,athlete_id,ride,event_id,value) values ('50000000-0000-0000-0000-000000000000','40000000-0000-0000-0000-000000000000',0,'10000000-0000-0000-0000-000000000000',55.5);
\echo '--- nota > 100 (falla)'
insert into scores(heat_id,athlete_id,ride,event_id,value) values ('50000000-0000-0000-0000-000000000000','40000000-0000-0000-0000-000000000000',1,'10000000-0000-0000-0000-000000000000',120);
\echo '--- ride fuera de formato (falla)'
insert into scores(heat_id,athlete_id,ride,event_id,value) values ('50000000-0000-0000-0000-000000000000','40000000-0000-0000-0000-000000000000',7,'10000000-0000-0000-0000-000000000000',20);
\echo '--- juez escribe nota en nombre de otro (falla)'
insert into scores(heat_id,athlete_id,ride,judge_id,event_id,value) values ('50000000-0000-0000-0000-000000000000','40000000-0000-0000-0000-000000000000',2,'00000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000000',20);
\echo '--- usuario ajeno puntua (falla)'
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000009';
insert into scores(heat_id,athlete_id,ride,event_id,value) values ('50000000-0000-0000-0000-000000000000','40000000-0000-0000-0000-000000000000',0,'10000000-0000-0000-0000-000000000000',99);
\echo '--- usuario ajeno lee notas (1 fila: evento publico)'
select count(*) from scores;
\echo '--- usuario ajeno borra categoria (0 filas)'
delete from categories;
\echo '--- anon lee eventos'
reset request.jwt.claim.sub; set role anon; select count(*) from events;
reset role;
\echo '--- registro con invitacion crea miembro'
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000005','nuevo@x.es');
select role, display_name from event_members where user_id='00000000-0000-0000-0000-000000000005';
\echo '--- director aprueba ride'
set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
insert into ride_status(heat_id,athlete_id,ride,event_id,approved) values ('50000000-0000-0000-0000-000000000000','40000000-0000-0000-0000-000000000000',0,'10000000-0000-0000-0000-000000000000',true);
select approved, event_id is not null from ride_status;
