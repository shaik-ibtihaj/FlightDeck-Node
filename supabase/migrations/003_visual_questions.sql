begin;

alter table public.questions
 add column question_image text,
 add column option_images jsonb,
 drop constraint questions_question_text_check,
 drop constraint questions_option_a_check, drop constraint questions_option_b_check,
 drop constraint questions_option_c_check, drop constraint questions_option_d_check,
 add check(length(question_text)<=4000 and (btrim(question_text)<>'' or question_image is not null)),
 add check(length(option_a)<=2000 and (btrim(option_a)<>'' or coalesce(option_images->>0,'')<>'')),
 add check(length(option_b)<=2000 and (btrim(option_b)<>'' or coalesce(option_images->>1,'')<>'')),
 add check(length(option_c)<=2000 and (btrim(option_c)<>'' or coalesce(option_images->>2,'')<>'')),
 add check(length(option_d)<=2000 and (btrim(option_d)<>'' or coalesce(option_images->>3,'')<>''));

-- Each document owns immutable copies of its distinct diagrams. Deletion cascades
-- clean up just that document, even when another paper or attempt uses the same bytes.
create table public.exam_media (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 paper_id uuid references public.question_papers(id) on delete cascade,
 attempt_id uuid references public.exam_attempts(id) on delete cascade,
 hash text not null, mime text not null, bytes bytea not null,
 check(num_nonnulls(paper_id,attempt_id)=1),
 check(octet_length(bytes) between 1 and 500000),
 check(hash=encode(sha256(bytes),'hex')),
 check(case mime when 'image/png' then substr(bytes,1,8)=decode('89504e470d0a1a0a','hex')
  when 'image/jpeg' then substr(bytes,1,3)=decode('ffd8ff','hex')
  when 'image/webp' then substr(bytes,1,4)=decode('52494646','hex') and substr(bytes,9,4)=decode('57454250','hex')
  else false end),
 unique(paper_id,hash), unique(attempt_id,hash)
);
create index exam_media_owner_hash on public.exam_media(user_id,hash);
alter table public.exam_media enable row level security;
revoke all on public.exam_media from public, anon, authenticated;
grant select on public.exam_media to authenticated;
create policy read_own_diagrams on public.exam_media for select to authenticated using(user_id=(select auth.uid()));

create function public.fd_attach_media(p_bank jsonb,p_assets jsonb,p_paper uuid,p_attempt uuid)
returns void language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=public.fd_require_user(); refs text[]; ref text; asset jsonb; total_bytes bigint;
begin
 select array_agg(distinct r.value) into refs from jsonb_array_elements(p_bank) q
 cross join lateral jsonb_array_elements_text(jsonb_build_array(q->>'image')||coalesce(q->'optionImages','[]')) r(value)
 where r.value is not null and r.value<>'';
 refs:=coalesce(refs,'{}');
 if cardinality(refs)>128 or exists(select 1 from jsonb_object_keys(coalesce(p_assets,'{}')) k where not(k=any(refs))) then
  raise exception 'Too many diagrams or unused diagram data.';
 end if;
 foreach ref in array refs loop
  if exists(select 1 from public.exam_media where hash=ref and user_id=owner_id and (paper_id=p_paper or attempt_id=p_attempt)) then continue; end if;
  asset:=p_assets->ref;
  if asset is not null then
   insert into public.exam_media(user_id,paper_id,attempt_id,hash,mime,bytes)
   values(owner_id,p_paper,p_attempt,ref,asset->>'type',decode(asset->>'data','base64'));
  else
   insert into public.exam_media(user_id,paper_id,attempt_id,hash,mime,bytes)
   select owner_id,p_paper,p_attempt,ref,mime,bytes from public.exam_media where user_id=owner_id and hash=ref limit 1;
   if not found then raise exception 'A referenced diagram is missing. Upload the ZIP again.'; end if;
  end if;
 end loop;
 delete from public.exam_media where (paper_id=p_paper or attempt_id=p_attempt) and user_id=owner_id and not(hash=any(refs));
 select sum(octet_length(bytes)) into total_bytes from public.exam_media where paper_id=p_paper or attempt_id=p_attempt;
 if total_bytes>2000000 then raise exception 'Diagrams exceed 2 MB per paper.'; end if;
end;$$;
revoke all on function public.fd_attach_media(jsonb,jsonb,uuid,uuid) from public,anon,authenticated;


create or replace function public.fd_validate(p_payload jsonb) returns void language plpgsql immutable set search_path='' as $$
declare q jsonb; v_seen text[]:='{}'; v_text text;
begin
 if coalesce(jsonb_typeof(p_payload),'')<>'object' or octet_length((p_payload-'media'-'qs')::text)>1100000 or
  octet_length(coalesce(p_payload->'media','{}')::text)>2750000 or
  coalesce(jsonb_typeof(p_payload->'media'),'object')<>'object' or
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
   length(q->>'text')>4000 or (btrim(q->>'text')='' and coalesce(q->>'image','')='') or coalesce(jsonb_typeof(q->'opts'),'')<>'array' then raise exception 'Invalid question.'; end if;
  if jsonb_array_length(q->'opts')<>4 or coalesce(jsonb_typeof(q->'key'),'')<>'number' or (q->>'key')::numeric<>trunc((q->>'key')::numeric) or
   (q->>'key')::integer not between 0 and 3 or length(coalesce(q->>'explanation',''))>4000 then raise exception 'Invalid options or answer.'; end if;
  if q ? 'image' and (jsonb_typeof(q->'image')<>'string' or q->>'image' !~ '^[0-9a-f]{64}$') then raise exception 'Invalid diagram identifier.'; end if;
  if q ? 'optionImages' then
   if jsonb_typeof(q->'optionImages')<>'array' or jsonb_array_length(q->'optionImages')<>4 then raise exception 'Invalid option diagrams.'; end if;
   if exists(select 1 from jsonb_array_elements(q->'optionImages') r where jsonb_typeof(r)<>'string' or (r#>>'{}'<>'' and r#>>'{}' !~ '^[0-9a-f]{64}$')) then raise exception 'Invalid option diagram.'; end if;
  end if;
  if exists(select 1 from jsonb_array_elements(q->'opts') with ordinality o(v,n) where jsonb_typeof(v)<>'string' or length(v#>>'{}')>2000 or
   (btrim(v#>>'{}')='' and coalesce(q->'optionImages'->>(n::int-1),'')='')) or
   (select count(distinct (lower(btrim(v)),coalesce(q->'optionImages'->>(n::int-1),''))) from jsonb_array_elements_text(q->'opts') with ordinality o(v,n))<>4 then
   raise exception 'Four distinct options with text or a diagram are required.';
  end if;
  v_text:=jsonb_build_array(lower(regexp_replace(btrim(q->>'text'),'\s+',' ','g')),q->>'image',
   case when exists(select 1 from jsonb_array_elements_text(q->'optionImages') r where r<>'') then
    (select jsonb_agg(pair order by pair) from (select jsonb_build_array(lower(btrim(v)),q->'optionImages'->>(n::int-1)) pair
     from jsonb_array_elements_text(q->'opts') with ordinality o(v,n)) pairs) end)::text;
  if v_text=any(v_seen) then raise exception 'Duplicate question.'; end if;v_seen:=array_append(v_seen,v_text);
 end loop;
end;$$;

create or replace function public.fd_save_paper(p_id uuid,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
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
  insert into public.questions(paper_id,question_text,option_a,option_b,option_c,option_d,correct_answer,explanation,question_order,question_image,option_images)
  values(p_id,q->>'text',q->'opts'->>0,q->'opts'->>1,q->'opts'->>2,q->'opts'->>3,(q->>'key')::integer,coalesce(q->>'explanation',''),v_order,q->>'image',q->'optionImages');
  v_order:=v_order+1;
 end loop;
 perform public.fd_attach_media(p_payload->'bank',p_payload->'media',p_id,null);
 return to_jsonb(v_paper);
end;$$;

create or replace function public.fd_start_attempt(p_id uuid,p_paper_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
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
  select jsonb_strip_nulls(jsonb_build_object('image',q.question_image,'optionImages',q.option_images,'id',q.id,'text',q.question_text,'opts',jsonb_build_array(q.option_a,q.option_b,q.option_c,q.option_d),'key',q.correct_answer,'explanation',q.explanation,
   'order',(select jsonb_agg(n) from (select n from generate_series(0,3) n order by random()+q.question_order*0) shuffled))) item
  from public.questions q where q.paper_id=p_paper_id order by random() limit v_paper.total_questions
 ) selected;
 if coalesce(jsonb_array_length(v_snapshot),0)<>v_paper.total_questions then raise exception 'Paper has insufficient questions.'; end if;
 select jsonb_agg(jsonb_build_object('pick',null,'flag',false,'seconds',0)) into v_answers from generate_series(1,v_paper.total_questions);
 insert into public.exam_attempts(id,user_id,paper_id,paper_title,subject,total_questions,maximum_score,positive_marks,negative_marks,started_at,expires_at,snapshot,draft_answers,skipped_questions)
 values(p_id,v_user,p_paper_id,v_paper.title,v_paper.subject,v_paper.total_questions,v_paper.total_questions*v_paper.positive_marks,v_paper.positive_marks,v_paper.negative_marks,v_now,v_now+make_interval(mins=>v_paper.duration_minutes),v_snapshot,v_answers,v_paper.total_questions)
 returning * into v_attempt;
 perform public.fd_attach_media(v_snapshot,null,null,p_id);
 return to_jsonb(v_attempt);
end;$$;

create or replace function public.fd_import(p_source_key text,p_kind text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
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
  perform public.fd_attach_media(v_snapshot,p_payload->'media',null,v_id);
  perform public.fd_finalize(v_id);
 end if;
 insert into public.imported_records(user_id,source_key,record_kind,record_id) values(v_user,p_source_key,p_kind,v_id);
 return jsonb_build_object('id',v_id,'already_imported',false);
end;$$;

commit;
