begin;

create function public.fd_require_user() returns uuid language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Sign in required.'; end if;
 return auth.uid();
end;$$;

create function public.fd_limit(p_action text,p_max integer,p_seconds integer) returns void language plpgsql security definer set search_path='' as $$
declare v_user uuid:=public.fd_require_user(); v_bucket bigint:=floor(extract(epoch from clock_timestamp())/p_seconds); v_count integer;
begin
 insert into public.rate_windows(user_id,action,bucket,requests) values(v_user,p_action,v_bucket,1)
 on conflict(user_id,action,bucket) do update set requests=public.rate_windows.requests+1 returning requests into v_count;
 if v_count>p_max then raise exception 'Too many requests. Wait before retrying.'; end if;
 delete from public.rate_windows where user_id=v_user and action=p_action and bucket<v_bucket-2;
end;$$;

create function public.fd_validate(p_payload jsonb) returns void language plpgsql immutable set search_path='' as $$
declare q jsonb; v_seen text[]:='{}'; v_text text;
begin
 if coalesce(jsonb_typeof(p_payload),'')<>'object' or octet_length(p_payload::text)>1100000 or
  coalesce(jsonb_typeof(p_payload->'bank'),'')<>'array' then raise exception 'Invalid paper.'; end if;
 if exists(select 1 from unnest(array['count','minutes','plus','minus']) field where coalesce(jsonb_typeof(p_payload->field),'')<>'number') or
  coalesce(jsonb_typeof(p_payload->'name'),'')<>'string' then raise exception 'Invalid paper settings.';end if;
 if jsonb_array_length(p_payload->'bank') not between 1 and 500 or
  length(btrim(coalesce(p_payload->>'name',''))) not between 1 and 180 or
  length(coalesce(p_payload->>'subject',''))>100 or length(coalesce(p_payload->>'description',''))>2000 or
  (p_payload->>'count')::numeric<>trunc((p_payload->>'count')::numeric) or
  (p_payload->>'count')::integer not between 1 and jsonb_array_length(p_payload->'bank') or
  (p_payload->>'minutes')::numeric<>trunc((p_payload->>'minutes')::numeric) or
  (p_payload->>'minutes')::integer not between 1 and 1440 or
  (p_payload->>'plus')::numeric not between 0.01 and 10000 or
  (p_payload->>'minus')::numeric not between 0 and 10000 or
  not(p_payload ?& array['name','count','minutes','plus','minus']) then raise exception 'Invalid paper settings.'; end if;
 for q in select value from jsonb_array_elements(p_payload->'bank') loop
  if coalesce(jsonb_typeof(q),'')<>'object' or coalesce(jsonb_typeof(q->'text'),'')<>'string' or
   length(btrim(q->>'text')) not between 1 and 4000 or coalesce(jsonb_typeof(q->'opts'),'')<>'array' then raise exception 'Invalid question.'; end if;
  if jsonb_array_length(q->'opts')<>4 or coalesce(jsonb_typeof(q->'key'),'')<>'number' or (q->>'key')::numeric<>trunc((q->>'key')::numeric) or
   (q->>'key')::integer not between 0 and 3 or length(coalesce(q->>'explanation',''))>4000 then raise exception 'Invalid options or answer.'; end if;
  if exists(select 1 from jsonb_array_elements(q->'opts') o where jsonb_typeof(o)<>'string' or length(btrim(o#>>'{}')) not between 1 and 2000) or
   (select count(distinct lower(btrim(value))) from jsonb_array_elements_text(q->'opts'))<>4 then raise exception 'Four distinct nonempty options are required.'; end if;
  v_text:=lower(regexp_replace(btrim(q->>'text'),'\s+',' ','g'));
  if v_text=any(v_seen) then raise exception 'Duplicate question.'; end if;v_seen:=array_append(v_seen,v_text);
 end loop;
end;$$;

create function public.fd_profile() returns jsonb language plpgsql security definer set search_path='' as $$
declare v_user uuid:=public.fd_require_user(); v_profile public.profiles;
begin
 insert into public.profiles(id,full_name,email,avatar_url)
 select id,left(coalesce(raw_user_meta_data->>'full_name',raw_user_meta_data->>'name',''),180),coalesce(email,''),coalesce(raw_user_meta_data->>'avatar_url','') from auth.users where id=v_user
 on conflict(id) do nothing;
 select * into v_profile from public.profiles where id=v_user;
 return to_jsonb(v_profile);
end;$$;
create function public.fd_update_profile(p_name text,p_preferences jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_user uuid:=public.fd_require_user(); v_profile public.profiles;
begin
 perform public.fd_limit('profile',30,60);
 if length(btrim(p_name)) not between 1 and 180 or jsonb_typeof(p_preferences)<>'object' or octet_length(p_preferences::text)>2000 then raise exception 'Invalid profile.'; end if;
 if not(p_preferences ?& array['theme','minutes','plus','minus']) or coalesce(p_preferences->>'theme','') not in ('light','dark') or
  exists(select 1 from unnest(array['minutes','plus','minus']) field where coalesce(jsonb_typeof(p_preferences->field),'')<>'number') or
  (p_preferences->>'minutes')::numeric<>trunc((p_preferences->>'minutes')::numeric) or (p_preferences->>'minutes')::integer not between 1 and 1440 or
  (p_preferences->>'plus')::numeric not between 0.01 and 10000 or (p_preferences->>'minus')::numeric not between 0 and 10000 then raise exception 'Invalid examination preferences.';end if;
 p_preferences:=jsonb_build_object('theme',p_preferences->>'theme','minutes',(p_preferences->>'minutes')::integer,'plus',(p_preferences->>'plus')::numeric,'minus',(p_preferences->>'minus')::numeric);
 update public.profiles set full_name=btrim(p_name),preferences=p_preferences,updated_at=clock_timestamp() where id=v_user returning * into v_profile;
 return to_jsonb(v_profile);
end;$$;

create function public.fd_save_paper(p_id uuid,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_user uuid:=public.fd_require_user(); v_paper public.question_papers; q jsonb; v_order integer:=0;
begin
 perform public.fd_limit('paper',30,60);perform public.fd_validate(p_payload);
 -- The lock also serializes retries before an ID exists.
 perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
 select * into v_paper from public.question_papers where id=p_id for update;
 if found and v_paper.user_id<>v_user then raise exception 'Paper not found.'; end if;
 insert into public.question_papers(id,user_id,title,description,subject,total_questions,duration_minutes,positive_marks,negative_marks)
 values(p_id,v_user,btrim(p_payload->>'name'),coalesce(p_payload->>'description',''),coalesce(p_payload->>'subject',''),(p_payload->>'count')::integer,(p_payload->>'minutes')::integer,(p_payload->>'plus')::numeric,(p_payload->>'minus')::numeric)
 on conflict(id) do update set title=excluded.title,description=excluded.description,subject=excluded.subject,total_questions=excluded.total_questions,duration_minutes=excluded.duration_minutes,positive_marks=excluded.positive_marks,negative_marks=excluded.negative_marks,updated_at=clock_timestamp()
 returning * into v_paper;
 delete from public.questions where paper_id=p_id;
 for q in select value from jsonb_array_elements(p_payload->'bank') loop
  insert into public.questions(paper_id,question_text,option_a,option_b,option_c,option_d,correct_answer,explanation,question_order)
  values(p_id,q->>'text',q->'opts'->>0,q->'opts'->>1,q->'opts'->>2,q->'opts'->>3,(q->>'key')::integer,coalesce(q->>'explanation',''),v_order);
  v_order:=v_order+1;
 end loop;
 return to_jsonb(v_paper);
end;$$;
create function public.fd_delete_paper(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 delete from public.question_papers where id=p_id and user_id=public.fd_require_user();
 if not found then raise exception 'Paper not found.'; end if;
 delete from public.imported_records where user_id=auth.uid() and record_kind='paper' and record_id=p_id;
 return '{"ok":true}'::jsonb;
end;$$;

create function public.fd_start_attempt(p_id uuid,p_paper_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_user uuid:=public.fd_require_user(); v_paper public.question_papers; v_attempt public.exam_attempts;
 v_snapshot jsonb; v_answers jsonb; v_now timestamptz:=clock_timestamp();
begin
 perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
 select * into v_attempt from public.exam_attempts where id=p_id;
 if found then
  if v_attempt.user_id<>v_user or v_attempt.paper_id is distinct from p_paper_id then raise exception 'Attempt not found.'; end if;
  return to_jsonb(v_attempt);
 end if;
 perform public.fd_limit('start',60,3600);
 select * into v_paper from public.question_papers where id=p_paper_id and user_id=v_user for share;
 if not found then raise exception 'Paper not found.'; end if;
 select jsonb_agg(item) into v_snapshot from (
  select jsonb_build_object('id',q.id,'text',q.question_text,'opts',jsonb_build_array(q.option_a,q.option_b,q.option_c,q.option_d),'key',q.correct_answer,'explanation',q.explanation,
   'order',(select jsonb_agg(n) from (select n from generate_series(0,3) n order by random()+q.question_order*0) shuffled)) item
  from public.questions q where q.paper_id=p_paper_id order by random() limit v_paper.total_questions
 ) selected;
 if coalesce(jsonb_array_length(v_snapshot),0)<>v_paper.total_questions then raise exception 'Paper has insufficient questions.'; end if;
 select jsonb_agg(jsonb_build_object('pick',null,'flag',false,'seconds',0)) into v_answers from generate_series(1,v_paper.total_questions);
 insert into public.exam_attempts(id,user_id,paper_id,paper_title,subject,total_questions,maximum_score,positive_marks,negative_marks,started_at,expires_at,snapshot,draft_answers,skipped_questions)
 values(p_id,v_user,p_paper_id,v_paper.title,v_paper.subject,v_paper.total_questions,v_paper.total_questions*v_paper.positive_marks,v_paper.positive_marks,v_paper.negative_marks,v_now,v_now+make_interval(mins=>v_paper.duration_minutes),v_snapshot,v_answers,v_paper.total_questions)
 returning * into v_attempt;
 return to_jsonb(v_attempt);
end;$$;

create function public.fd_finalize(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.exam_attempts; q jsonb; answer jsonb; v_index integer:=0; v_pick integer; v_correct integer:=0; v_wrong integer:=0;
 v_score numeric:=0; v_mark numeric; v_question uuid; v_end timestamptz;
begin
 select * into a from public.exam_attempts where id=p_id and user_id=public.fd_require_user() for update;
 if not found then raise exception 'Attempt not found.'; end if;
 if a.status='completed' then return to_jsonb(a); end if;
 v_end:=least(clock_timestamp(),a.expires_at);
 for q in select value from jsonb_array_elements(a.snapshot) loop
  answer:=a.draft_answers->v_index;v_pick:=(answer->>'pick')::integer;
  if v_pick is null then v_mark:=0;
  elsif v_pick=(q->>'key')::integer then v_mark:=a.positive_marks;v_correct:=v_correct+1;
  else v_mark:=-a.negative_marks;v_wrong:=v_wrong+1;end if;
  v_score:=v_score+v_mark;v_question:=null;
  if q ? 'id' then select id into v_question from public.questions where id=(q->>'id')::uuid and paper_id=a.paper_id; end if;
  insert into public.attempt_answers(attempt_id,question_id,snapshot_index,selected_answer,correct_answer,is_correct,marked_for_review,time_spent_seconds,marks)
  values(a.id,v_question,v_index,v_pick,(q->>'key')::integer,coalesce(v_pick=(q->>'key')::integer,false),coalesce((answer->>'flag')::boolean,false),least(coalesce((answer->>'seconds')::integer,0),greatest(0,floor(extract(epoch from(v_end-a.started_at)))::integer)),v_mark)
  on conflict(attempt_id,snapshot_index) do nothing;
  v_index:=v_index+1;
 end loop;
 update public.exam_attempts set status='completed',submitted_at=v_end,duration_seconds=greatest(0,floor(extract(epoch from(v_end-started_at)))::integer),
  attempted_questions=v_correct+v_wrong,correct_answers=v_correct,incorrect_answers=v_wrong,skipped_questions=total_questions-v_correct-v_wrong,
  total_score=v_score,accuracy=case when v_correct+v_wrong>0 then round(v_correct::numeric/(v_correct+v_wrong)*100,2) else 0 end
 where id=a.id returning * into a;
 return to_jsonb(a);
end;$$;

create function public.fd_progress(p_id uuid,p_answers jsonb,p_revision bigint,p_position integer,p_submit boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.exam_attempts; answer jsonb;
begin
 perform public.fd_limit('progress',240,60);
 select * into a from public.exam_attempts where id=p_id and user_id=public.fd_require_user() for update;
 if not found then raise exception 'Attempt not found.'; end if;
 if a.status='completed' then return to_jsonb(a); end if;
 if clock_timestamp()>=a.expires_at then return public.fd_finalize(p_id); end if;
 if coalesce(jsonb_typeof(p_answers),'')<>'array' or jsonb_array_length(p_answers)<>a.total_questions or p_revision is null or p_revision<0 or p_position is null or p_position not between 0 and a.total_questions-1 or p_submit is null then raise exception 'Invalid progress.'; end if;
 for answer in select value from jsonb_array_elements(p_answers) loop
  if coalesce(jsonb_typeof(answer),'')<>'object' or not(answer ?& array['pick','flag','seconds']) or
   (answer->'pick'<>'null'::jsonb and (jsonb_typeof(answer->'pick')<>'number' or (answer->>'pick')::numeric<>trunc((answer->>'pick')::numeric) or (answer->>'pick')::integer not between 0 and 3)) or
   coalesce(jsonb_typeof(answer->'flag'),'')<>'boolean' or coalesce(jsonb_typeof(answer->'seconds'),'')<>'number' or
   (answer->>'seconds')::numeric<>trunc((answer->>'seconds')::numeric) or (answer->>'seconds')::integer not between 0 and 86400 then raise exception 'Invalid answer.'; end if;
 end loop;
 if p_revision>a.revision then
  update public.exam_attempts set draft_answers=p_answers,revision=p_revision,position=p_position where id=p_id returning * into a;
 end if;
 if p_submit then return public.fd_finalize(p_id); end if;
 return to_jsonb(a);
end;$$;

create function public.fd_delete_attempt(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 delete from public.exam_attempts where id=p_id and user_id=public.fd_require_user();
 if not found then raise exception 'Attempt not found.'; end if;
 delete from public.imported_records where user_id=auth.uid() and record_kind='attempt' and record_id=p_id;
 return '{"ok":true}'::jsonb;
end;$$;

create function public.fd_settle() returns integer language plpgsql security definer set search_path='' as $$
declare v_user uuid:=public.fd_require_user(); v_id uuid; v_count integer:=0;
begin
 for v_id in select id from public.exam_attempts where user_id=v_user and status='in_progress' and expires_at<=clock_timestamp() order by expires_at limit 20 for update skip locked loop
  perform public.fd_finalize(v_id);v_count:=v_count+1;
 end loop;
 return v_count;
end;$$;

create function public.fd_import(p_source_key text,p_kind text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_user uuid:=public.fd_require_user(); v_id uuid:=gen_random_uuid(); v_existing public.imported_records; v_snapshot jsonb; v_answers jsonb;
 v_started timestamptz; v_seconds integer; q jsonb;
begin
 if p_source_key is null or length(p_source_key) not between 1 and 160 or p_kind is null or p_kind not in ('paper','attempt') then raise exception 'Invalid import.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(v_user::text||p_source_key,0));
 select * into v_existing from public.imported_records where user_id=v_user and source_key=p_source_key;
 if found then return jsonb_build_object('id',v_existing.record_id,'already_imported',true); end if;
 perform public.fd_limit('import',30,60);perform public.fd_validate(p_payload);
 if p_kind='paper' then perform public.fd_save_paper(v_id,p_payload);
 else
  v_snapshot:=p_payload->'qs';
  if coalesce(jsonb_typeof(v_snapshot),'')<>'array' or jsonb_array_length(v_snapshot)<>(p_payload->>'count')::integer then raise exception 'Invalid historical attempt.'; end if;
  for q in select value from jsonb_array_elements(v_snapshot) loop
   if coalesce(jsonb_typeof(q->'order'),'')<>'array' or jsonb_array_length(q->'order')<>4 or
    (select count(distinct value) from jsonb_array_elements(q->'order'))<>4 or
    exists(select 1 from jsonb_array_elements(q->'order') n where jsonb_typeof(n)<>'number' or (n#>>'{}')::numeric<>trunc((n#>>'{}')::numeric) or (n#>>'{}')::integer not between 0 and 3) or
    not(q ? 'pick') or (q->'pick'<>'null'::jsonb and ((q->>'pick')::numeric<>trunc((q->>'pick')::numeric) or (q->>'pick')::integer not between 0 and 3)) then raise exception 'Invalid historical answer.'; end if;
  end loop;
  -- Validate the actual snapshot as well as its companion bank; never trust a client score.
  perform public.fd_validate(jsonb_set(p_payload,'{bank}',v_snapshot));
  select jsonb_agg(jsonb_build_object('pick',value->'pick','flag',coalesce((value->>'flag')::boolean,false),'seconds',0)) into v_answers from jsonb_array_elements(v_snapshot);
  v_seconds:=greatest(0,least((p_payload->>'seconds')::integer,(p_payload->>'minutes')::integer*60));
  v_started:=least(clock_timestamp(),to_timestamp(coalesce((p_payload->>'created')::numeric,extract(epoch from clock_timestamp())*1000)/1000))-make_interval(secs=>v_seconds);
  insert into public.exam_attempts(id,user_id,paper_title,subject,total_questions,maximum_score,positive_marks,negative_marks,started_at,expires_at,snapshot,draft_answers,is_imported)
  values(v_id,v_user,p_payload->>'name',coalesce(p_payload->>'subject',''),(p_payload->>'count')::integer,(p_payload->>'count')::integer*(p_payload->>'plus')::numeric,(p_payload->>'plus')::numeric,(p_payload->>'minus')::numeric,v_started,v_started+make_interval(secs=>greatest(1,v_seconds)),v_snapshot,v_answers,true);
  perform public.fd_finalize(v_id);
 end if;
 insert into public.imported_records(user_id,source_key,record_kind,record_id) values(v_user,p_source_key,p_kind,v_id);
 return jsonb_build_object('id',v_id,'already_imported',false);
end;$$;

create function public.fd_delete_data() returns jsonb language plpgsql security definer set search_path='' as $$
declare v_user uuid:=public.fd_require_user();
begin
 delete from public.exam_attempts where user_id=v_user;
 delete from public.question_papers where user_id=v_user;
 delete from public.imported_records where user_id=v_user;
 delete from public.rate_windows where user_id=v_user;
 delete from public.profiles where id=v_user;
 return '{"ok":true}'::jsonb;
end;$$;

-- Postgres grants new functions to PUBLIC by default. Revoke every helper explicitly.
revoke all on function public.fd_require_user(),public.fd_limit(text,integer,integer),public.fd_validate(jsonb),public.fd_finalize(uuid),
 public.fd_profile(),public.fd_update_profile(text,jsonb),public.fd_save_paper(uuid,jsonb),public.fd_delete_paper(uuid),
 public.fd_start_attempt(uuid,uuid),public.fd_progress(uuid,jsonb,bigint,integer,boolean),public.fd_delete_attempt(uuid),public.fd_settle(),public.fd_import(text,text,jsonb),public.fd_delete_data()
 from public,anon,authenticated;
grant execute on function public.fd_profile(),public.fd_update_profile(text,jsonb),public.fd_save_paper(uuid,jsonb),public.fd_delete_paper(uuid),
 public.fd_start_attempt(uuid,uuid),public.fd_progress(uuid,jsonb,bigint,integer,boolean),public.fd_delete_attempt(uuid),public.fd_settle(),public.fd_import(text,text,jsonb),public.fd_delete_data()
 to authenticated;
commit;
