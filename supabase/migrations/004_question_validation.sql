begin;

create or replace function public.fd_validate(p_payload jsonb) returns void language plpgsql immutable set search_path='' as $$
declare q jsonb; v_seen text[]:='{}'; v_text text; v_index integer; v_option integer;
 v_value jsonb; v_ref text; v_prompt text; v_choice text; v_letters text:='ABCD'; v_pair jsonb; v_options jsonb[];
 v_duplicate integer;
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
 for q,v_index in select value,ordinality from jsonb_array_elements(p_payload->'bank') with ordinality loop
  if coalesce(jsonb_typeof(q),'')<>'object' or coalesce(jsonb_typeof(q->'text'),'')<>'string' or length(q->>'text')>4000 then
   raise exception 'Question %: Question text must be at most 4000 characters.',v_index;
  end if;
  if q ? 'image' and (jsonb_typeof(q->'image')<>'string' or q->>'image' !~ '^[0-9a-f]{64}$') then
   raise exception 'Question %: The question image reference is invalid.',v_index;
  end if;
  v_prompt:=regexp_replace(q->>'text','^\s+|\s+$','','g');
  if v_prompt='' and coalesce(q->>'image','')='' then
   raise exception 'Question %: Required question text is missing.',v_index;
  end if;
  if (case when jsonb_typeof(q->'opts')='array' then jsonb_array_length(q->'opts')<>4 else true end) then
   raise exception 'Question %: Include four options, A through D.',v_index;
  end if;
  if q ? 'optionImages' and (case when jsonb_typeof(q->'optionImages')='array' then jsonb_array_length(q->'optionImages')<>4 else true end) then
   raise exception 'Question %: Include one image slot for each option A through D.',v_index;
  end if;
  v_options:='{}';
  for v_option in 0..3 loop
   v_value:=q->'opts'->v_option;
   v_ref:=coalesce(q->'optionImages'->>v_option,'');
   if q ? 'optionImages' and (jsonb_typeof(q->'optionImages'->v_option)<>'string' or (v_ref<>'' and v_ref !~ '^[0-9a-f]{64}$')) then
    raise exception 'Question %: Option % has an invalid image reference.',v_index,substr(v_letters,v_option+1,1);
   end if;
   if jsonb_typeof(v_value)<>'string' or length(v_value#>>'{}')>2000 then
    raise exception 'Question %: Option % text must be at most 2000 characters.',v_index,substr(v_letters,v_option+1,1);
   end if;
   v_choice:=regexp_replace(v_value#>>'{}','^\s+|\s+$','','g');
   if v_choice='' and v_ref='' then
    raise exception 'Question %: Option % is missing. Add text or an image.',v_index,substr(v_letters,v_option+1,1);
   end if;
   v_pair:=jsonb_build_array(lower(v_choice),v_ref);
   v_duplicate:=array_position(v_options,v_pair);
   if v_duplicate is not null then
    raise exception 'Question %: Options % and % are identical.',v_index,substr(v_letters,v_duplicate,1),substr(v_letters,v_option+1,1);
   end if;
   v_options:=array_append(v_options,v_pair);
  end loop;
  v_text:=jsonb_build_array(lower(regexp_replace(v_prompt,'\s+',' ','g')),q->>'image',
   case when exists(select 1 from unnest(v_options) pair where pair->>1<>'') then
    (select jsonb_agg(pair order by pair) from unnest(v_options) pair) end)::text;
  v_duplicate:=array_position(v_seen,v_text);
  if v_duplicate is not null then raise exception 'Question %: This duplicates question %.',v_index,v_duplicate;end if;
  v_seen:=array_append(v_seen,v_text);
  if coalesce(jsonb_typeof(q->'key'),'')<>'number' then
   raise exception 'Question %: The correct answer must be A, B, C or D.',v_index;
  end if;
  if (q->>'key')::numeric not in (0,1,2,3) then
   raise exception 'Question %: The correct answer must be A, B, C or D.',v_index;
  end if;
  if length(coalesce(q->>'explanation',''))>4000 then
   raise exception 'Question %: The explanation must be at most 4000 characters.',v_index;
  end if;
 end loop;
end;$$;

commit;
