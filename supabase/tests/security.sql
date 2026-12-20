-- Run against a disposable Supabase test project AFTER migrations 001 and 002.
-- This transaction creates temporary test identities and ALWAYS rolls back.
-- It tests real PostgreSQL RLS and RPC permissions; it does not test Google login.
begin;
insert into auth.users(id,email,raw_user_meta_data)
values ('f1000000-0000-4000-8000-000000000001','flightdeck-rls-a@example.invalid','{"full_name":"RLS test A"}'),
       ('f2000000-0000-4000-8000-000000000002','flightdeck-rls-b@example.invalid','{"full_name":"RLS test B"}');

set local role authenticated;
set local request.jwt.claim.sub='f1000000-0000-4000-8000-000000000001';
select public.fd_save_paper('f3000000-0000-4000-8000-000000000003','{"name":"Private RLS paper","subject":"Security","count":2,"minutes":1,"plus":3,"minus":1,"bank":[{"text":"Q1","opts":["A","B","C","D"],"key":1},{"text":"Q2","opts":["A","B","C","D"],"key":2}]}');
select public.fd_start_attempt('f4000000-0000-4000-8000-000000000004','f3000000-0000-4000-8000-000000000003');
do $$begin
 assert (select count(*) from public.question_papers where id='f3000000-0000-4000-8000-000000000003')=1,'Owner cannot read paper';
 assert (select count(*) from public.questions where paper_id='f3000000-0000-4000-8000-000000000003')=2,'Owner cannot read children';
 assert (select count(*) from public.profiles where id='f2000000-0000-4000-8000-000000000002')=0,'Profiles leaked';
 begin
  update public.exam_attempts set total_score=999999 where id='f4000000-0000-4000-8000-000000000004';
  raise exception 'Raw score mutation was allowed';
 exception when insufficient_privilege then null; end;
 begin
  insert into public.question_papers(user_id,title,total_questions,duration_minutes,positive_marks,negative_marks)
  values('f2000000-0000-4000-8000-000000000002','Forged ownership',1,1,3,1);
  raise exception 'Raw ownership assignment was allowed';
 exception when insufficient_privilege then null; end;
end;$$;

set local request.jwt.claim.sub='f2000000-0000-4000-8000-000000000002';
do $$begin
 assert (select count(*) from public.question_papers where id='f3000000-0000-4000-8000-000000000003')=0,'Other account paper leaked';
 assert (select count(*) from public.questions where paper_id='f3000000-0000-4000-8000-000000000003')=0,'Other account questions leaked';
 assert (select count(*) from public.exam_attempts where id='f4000000-0000-4000-8000-000000000004')=0,'Other account attempt leaked';
 begin
  perform public.fd_delete_paper('f3000000-0000-4000-8000-000000000003');raise exception 'Expected ownership denial';
 exception when raise_exception then if sqlerrm='Expected ownership denial' then raise;end if;end;
 begin
  perform public.fd_progress('f4000000-0000-4000-8000-000000000004','[]',1,0,true);raise exception 'Expected ownership denial';
 exception when raise_exception then if sqlerrm='Expected ownership denial' then raise;end if;end;
 begin
  perform public.fd_start_attempt('f5000000-0000-4000-8000-000000000005','f3000000-0000-4000-8000-000000000003');raise exception 'Expected ownership denial';
 exception when raise_exception then if sqlerrm='Expected ownership denial' then raise;end if;end;
 begin
  perform public.fd_finalize('f4000000-0000-4000-8000-000000000004');raise exception 'Private helper was callable';
 exception when insufficient_privilege then null;end;
end;$$;

set local request.jwt.claim.sub='f1000000-0000-4000-8000-000000000001';
do $$declare a jsonb; answers jsonb; deadline text;begin
 select to_jsonb(t) into a from public.exam_attempts t where id='f4000000-0000-4000-8000-000000000004';deadline:=a->>'expires_at';
 select jsonb_agg(jsonb_build_object('pick',case when n=0 then (value->>'key')::integer else null end,'flag',false,'seconds',1) order by n)
 into answers from jsonb_array_elements(a->'snapshot') with ordinality q(value,ordinal) cross join lateral(select (ordinal-1)::integer n) x;
 a:=public.fd_progress('f4000000-0000-4000-8000-000000000004',answers,1,1,false);
 assert (a->'draft_answers'->0->>'pick') is not null,'Answer not saved';
 a:=public.fd_start_attempt('f4000000-0000-4000-8000-000000000004','f3000000-0000-4000-8000-000000000003');
 assert a->>'expires_at'=deadline,'Retry reset deadline';
 a:=public.fd_progress('f4000000-0000-4000-8000-000000000004',answers,2,1,true);
 assert (a->>'total_score')::numeric=3,'Authoritative score wrong';
 assert (a->>'skipped_questions')::integer=1,'Skipped count wrong';
 a:=public.fd_progress('f4000000-0000-4000-8000-000000000004',answers,2,1,true);
 assert (select count(*) from public.attempt_answers where attempt_id='f4000000-0000-4000-8000-000000000004')=2,'Duplicate answer records';
 perform public.fd_delete_paper('f3000000-0000-4000-8000-000000000003');
 select to_jsonb(t) into a from public.exam_attempts t where id='f4000000-0000-4000-8000-000000000004';
 assert jsonb_array_length(a->'snapshot')=2,'Deleting paper destroyed history';
end;$$;
do $$declare payload jsonb:='{"name":"Import test","count":1,"minutes":1,"plus":3,"minus":1,"bank":[{"text":"Imported Q","opts":["A","B","C","D"],"key":1}]}'; first_result jsonb; retry_result jsonb;begin
 first_result:=public.fd_import('flightdeck:v1:security-import','paper',payload);
 retry_result:=public.fd_import('flightdeck:v1:security-import','paper',payload);
 assert first_result->>'id'=retry_result->>'id','Import retry duplicated record';
 assert (retry_result->>'already_imported')::boolean,'Import retry was not identified';
 perform public.fd_delete_paper((first_result->>'id')::uuid);
 retry_result:=public.fd_import('flightdeck:v1:security-import','paper',payload);
 assert first_result->>'id'<>retry_result->>'id','Deleted imported paper could not be imported again';
end;$$;
set local request.jwt.claim.sub='f2000000-0000-4000-8000-000000000002';
do $$begin
 assert (select count(*) from public.attempt_answers where attempt_id='f4000000-0000-4000-8000-000000000004')=0,'Answers leaked across accounts';
 assert (select count(*) from public.imported_records)=0,'Import registry leaked across accounts';
end;$$;
reset role;
set local role anon;
do $$begin
 begin perform * from public.exam_attempts;raise exception 'Anonymous private data access was allowed';exception when insufficient_privilege then null;end;
 begin perform public.fd_profile();raise exception 'Anonymous RPC access was allowed';exception when insufficient_privilege then null;end;
end;$$;
reset role;
rollback;
