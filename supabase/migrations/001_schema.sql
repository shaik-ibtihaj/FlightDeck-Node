begin;

create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 full_name text not null default '' check (length(full_name)<=180),
 email text not null default '', avatar_url text not null default '',
 preferences jsonb not null default '{"theme":"light","minutes":36,"plus":3,"minus":1}'::jsonb,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.question_papers (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 title text not null check (length(btrim(title)) between 1 and 180), description text not null default '' check(length(description)<=2000),
 subject text not null default '' check(length(subject)<=100), total_questions integer not null check(total_questions between 1 and 500),
 duration_minutes integer not null check(duration_minutes between 1 and 1440),
 positive_marks numeric(10,2) not null check(positive_marks>0 and positive_marks<=10000),
 negative_marks numeric(10,2) not null check(negative_marks>=0 and negative_marks<=10000),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.questions (
 id uuid primary key default gen_random_uuid(), paper_id uuid not null references public.question_papers(id) on delete cascade,
 question_text text not null check(length(btrim(question_text)) between 1 and 4000),
 option_a text not null check(length(btrim(option_a)) between 1 and 2000), option_b text not null check(length(btrim(option_b)) between 1 and 2000),
 option_c text not null check(length(btrim(option_c)) between 1 and 2000), option_d text not null check(length(btrim(option_d)) between 1 and 2000),
 correct_answer integer not null check(correct_answer between 0 and 3), explanation text not null default '' check(length(explanation)<=4000),
 question_order integer not null check(question_order>=0), unique(paper_id,question_order)
);
create table public.exam_attempts (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 paper_id uuid references public.question_papers(id) on delete set null, paper_title text not null, subject text not null default '',
 total_questions integer not null check(total_questions between 1 and 500), attempted_questions integer not null default 0,
 correct_answers integer not null default 0, incorrect_answers integer not null default 0, skipped_questions integer not null default 0,
 total_score numeric(12,2) not null default 0, maximum_score numeric(12,2) not null check(maximum_score>0),
 accuracy numeric(6,2) not null default 0, duration_seconds integer not null default 0 check(duration_seconds>=0),
 positive_marks numeric(10,2) not null, negative_marks numeric(10,2) not null,
 started_at timestamptz not null default now(), expires_at timestamptz not null, submitted_at timestamptz,
 status text not null default 'in_progress' check(status in ('in_progress','completed')),
 snapshot jsonb not null check(jsonb_typeof(snapshot)='array'),
 draft_answers jsonb not null check(jsonb_typeof(draft_answers)='array'),
 revision bigint not null default 0 check(revision>=0), position integer not null default 0 check(position>=0),
 is_imported boolean not null default false,
 check(expires_at>started_at), check(jsonb_array_length(snapshot)=total_questions),
 check(jsonb_array_length(draft_answers)=total_questions)
);
create table public.attempt_answers (
 id uuid primary key default gen_random_uuid(), attempt_id uuid not null references public.exam_attempts(id) on delete cascade,
 question_id uuid references public.questions(id) on delete set null,
 snapshot_index integer not null check(snapshot_index>=0), selected_answer integer check(selected_answer between 0 and 3),
 correct_answer integer not null check(correct_answer between 0 and 3), is_correct boolean not null,
 marked_for_review boolean not null default false, time_spent_seconds integer not null default 0 check(time_spent_seconds>=0),
 marks numeric(10,2) not null, unique(attempt_id,snapshot_index)
);
create table public.imported_records (
 user_id uuid not null references auth.users(id) on delete cascade, source_key text not null check(length(source_key)<=160),
 record_kind text not null check(record_kind in ('paper','attempt')), record_id uuid not null,
 created_at timestamptz not null default now(), primary key(user_id,source_key)
);
create table public.rate_windows (
 user_id uuid not null references auth.users(id) on delete cascade, action text not null, bucket bigint not null,
 requests integer not null check(requests>0), primary key(user_id,action,bucket)
);
create index question_papers_user_created on public.question_papers(user_id,created_at desc);
create index exam_attempts_user_started on public.exam_attempts(user_id,started_at desc);
create index exam_attempts_paper on public.exam_attempts(paper_id);
create index attempt_answers_question on public.attempt_answers(question_id);

alter table public.profiles enable row level security;
alter table public.question_papers enable row level security;
alter table public.questions enable row level security;
alter table public.exam_attempts enable row level security;
alter table public.attempt_answers enable row level security;
alter table public.imported_records enable row level security;
alter table public.rate_windows enable row level security;

create policy profile_owner on public.profiles for all to authenticated using(id=(select auth.uid())) with check(id=(select auth.uid()));
create policy paper_owner on public.question_papers for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy question_owner on public.questions for all to authenticated
 using(exists(select 1 from public.question_papers p where p.id=paper_id and p.user_id=(select auth.uid())))
 with check(exists(select 1 from public.question_papers p where p.id=paper_id and p.user_id=(select auth.uid())));
create policy attempt_owner on public.exam_attempts for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy answer_owner on public.attempt_answers for all to authenticated
 using(exists(select 1 from public.exam_attempts a where a.id=attempt_id and a.user_id=(select auth.uid())))
 with check(exists(select 1 from public.exam_attempts a where a.id=attempt_id and a.user_id=(select auth.uid())));
create policy import_owner on public.imported_records for select to authenticated using(user_id=(select auth.uid()));
-- No client policy/grants on rate_windows. Only restricted server-side SQL functions use it.
revoke all on public.profiles,public.question_papers,public.questions,public.exam_attempts,public.attempt_answers,public.imported_records,public.rate_windows from public,anon,authenticated;
grant select on public.profiles,public.question_papers,public.questions,public.exam_attempts,public.attempt_answers,public.imported_records to authenticated;
-- All mutations go through ownership-checking RPCs. Raw REST writes cannot bypass scoring/deadlines.

create function public.fd_new_profile() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.profiles(id,full_name,email,avatar_url)
 values(new.id,left(coalesce(new.raw_user_meta_data->>'full_name',new.raw_user_meta_data->>'name',''),180),coalesce(new.email,''),coalesce(new.raw_user_meta_data->>'avatar_url',''))
 on conflict(id) do nothing;
 return new;
end;$$;
revoke all on function public.fd_new_profile() from public,anon,authenticated;
create trigger flightdeck_profile_created after insert on auth.users for each row execute function public.fd_new_profile();
insert into public.profiles(id,full_name,email,avatar_url)
 select id,left(coalesce(raw_user_meta_data->>'full_name',raw_user_meta_data->>'name',''),180),coalesce(email,''),coalesce(raw_user_meta_data->>'avatar_url','') from auth.users
 on conflict(id) do nothing;
commit;
