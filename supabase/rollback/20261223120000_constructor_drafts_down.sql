-- Rollback of supabase/migrations/20261223120000_constructor_drafts.sql: public.test_doc_get as
-- 20261019100000_test_docs.sql wrote it, meldy_private.quiz_pool and meldy_private.quiz_answer_for as
-- 20261101090200_question_kinds_quiz.sql wrote them, meldy_private.quiz_doc_items as 20261107090500_studio_pages.sql
-- wrote it, each byte for byte (CREATE OR REPLACE keeps the grants); the new functions, the trigger
-- test_items_content_rev and public.test_items.content_rev dropped; then public.test_docs.drafts with its check, but only
-- when no page has unfinished work in it. Re-runnable.
--
-- What is lost: nothing people wrote. A column that holds unfinished work stays, unread, and applying the migration again
-- finds it there; to drop it after all, empty it first and run this file again. The saved answers that moved with their
-- lines stay moved: they name the lines where they are now. Roll the site back first: the site of this release calls
-- container_item_update with p_yes and test_doc_save with p_drafts.

set local lock_timeout = '2s';

-- 1. The replaced bodies, as their files wrote them.
-- public.test_doc_get: as 20261019100000_test_docs.sql left it.
create or replace function public.test_doc_get(p_container_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from public.containers c where c.id = p_container_id and c.owner_id = v_user) then
    raise exception 'container not found' using errcode = 'P0002', detail = 'container';
  end if;
  return (select pg_catalog.jsonb_build_object('container_id', d.container_id, 'doc', d.doc, 'rev', d.rev,
                                               'updated_at', d.updated_at)
            from public.test_docs d where d.container_id = p_container_id);
end;
$fn$;

-- meldy_private.quiz_pool: as 20261101090200_question_kinds_quiz.sql left it.
create or replace function meldy_private.quiz_pool(p_container uuid, p_subjects uuid[])
returns uuid[]
language sql
stable
set search_path = ''
as $fn$
  select coalesce(pg_catalog.array_agg(i.id order by s.position, s.created_at, i.position, i.id), '{}'::uuid[])
    from public.test_items i
    join public.container_subjects s on s.id = i.subject_id
   where i.container_id = p_container and i.subject_id = any (p_subjects)
     and (i.keyed or i.kind = 'essay')
$fn$;

-- meldy_private.quiz_doc_items: as 20261107090500_studio_pages.sql left it.
create or replace function meldy_private.quiz_doc_items(p_container uuid)
returns uuid[]
language sql
stable
set search_path = ''
as $fn$
  select coalesce(pg_catalog.array_agg(x.id order by x.ord), '{}'::uuid[])
    from (select i.id, pg_catalog.min(b.ord) as ord
            from public.test_docs d
           cross join lateral pg_catalog.jsonb_array_elements(
                   case when pg_catalog.jsonb_typeof(d.doc -> 'blocks') = 'array' then d.doc -> 'blocks' else '[]'::jsonb end)
                   with ordinality as b(x, ord)
            join public.test_items i
              on i.id = case when pg_catalog.jsonb_typeof(b.x) = 'object' and b.x ->> 'type' = 'question'
                                  and (b.x ->> 'item_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                             then (b.x ->> 'item_id')::uuid end
             and i.container_id = d.container_id and (i.keyed or i.kind = 'essay')
           where d.container_id = p_container
           group by i.id) x
$fn$;

-- meldy_private.quiz_answer_for: as 20261101090200_question_kinds_quiz.sql left it.
create or replace function meldy_private.quiz_answer_for(p_attempt_id uuid, p_user uuid, p_guest text, p_answers jsonb)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $fn$
declare
  v_a public.quiz_attempts%rowtype;
  v_i public.test_items%rowtype;
  v_x jsonb;
  v_item uuid;
  v_empty boolean;
  v_valid boolean;
  v_chosen smallint[];
  v_text text;
  v_el jsonb;
  v_n integer := 0;
begin
  select a.quiz_id into v_a.quiz_id from public.quiz_attempts a
   where a.id = p_attempt_id and (a.user_id = p_user or a.guest_hash = p_guest);
  if not found then
    raise exception 'attempt not found' using errcode = 'P0002', detail = 'attempt';
  end if;
  perform meldy_private.quiz_settle(v_a.quiz_id);
  select a.* into v_a from public.quiz_attempts a where a.id = p_attempt_id for update;
  if v_a.finished_at is not null then
    raise exception 'attempt is over' using errcode = 'MC012', detail = 'finished';
  end if;
  if v_a.deadline_at is not null and pg_catalog.now() > v_a.deadline_at + interval '20 seconds' then
    raise exception 'attempt is over' using errcode = 'MC012', detail = 'time';
  end if;
  if p_answers is null or pg_catalog.jsonb_typeof(p_answers) is distinct from 'array' then
    raise exception 'invalid answers' using errcode = '22023', detail = 'answers';
  end if;
  if pg_catalog.jsonb_array_length(p_answers) not between 1 and 200 then
    raise exception 'invalid answers' using errcode = '22023', detail = 'answers';
  end if;
  for v_x in select x from pg_catalog.jsonb_array_elements(p_answers) x loop
    if pg_catalog.jsonb_typeof(v_x) is distinct from 'object' or pg_catalog.jsonb_typeof(v_x -> 'item_id') is distinct from 'string'
       or (v_x ->> 'item_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'invalid answers' using errcode = '22023', detail = 'item';
    end if;
    v_item := (v_x ->> 'item_id')::uuid;
    if not (v_item = any (v_a.item_ids)) then
      raise exception 'invalid answers' using errcode = '22023', detail = 'item';
    end if;
    select i.* into v_i from public.test_items i where i.id = v_item;
    if not found then
      raise exception 'invalid answers' using errcode = '22023', detail = 'item';
    end if;
    if v_i.kind not in ('single', 'multiple', 'short') then
      -- a new kind (release 48): shown indices → file indices, graded by grade_item, the per-kind limits
      v_el := meldy_private.quiz_answer_file(v_i, v_a.id, v_x);
      v_empty := v_el is null;
      if not v_empty then
        select g.o_valid, g.o_chosen, g.o_text into v_valid, v_chosen, v_text from meldy_private.grade_item(v_i, v_el) g;
        if not v_valid or (v_i.kind = 'number' and pg_catalog.char_length(v_text) > 200) then
          raise exception 'invalid answers' using errcode = '22023',
            detail = case when v_i.kind in ('number', 'essay') then 'text' when v_i.kind = 'cloze' then 'texts'
                          else 'chosen' end;
        end if;
      end if;
    elsif v_i.kind = 'short' then
      v_empty := coalesce(pg_catalog.jsonb_typeof(v_x -> 'text'), 'null') = 'null'
                 or (pg_catalog.jsonb_typeof(v_x -> 'text') = 'string' and public.meldy_short_norm(v_x ->> 'text') = '');
    else
      v_empty := coalesce(pg_catalog.jsonb_typeof(v_x -> 'chosen'), 'null') = 'null' or v_x -> 'chosen' = '[]'::jsonb;
    end if;
    if v_empty then
      delete from public.quiz_answers w where w.attempt_id = v_a.id and w.item_id = v_item;
    elsif v_i.kind not in ('single', 'multiple', 'short') then
      insert into public.quiz_answers (attempt_id, item_id, chosen, text, answered_at)
      values (v_a.id, v_item, case when v_i.kind in ('order', 'match') then v_chosen end,
              case when v_i.kind in ('number', 'cloze', 'essay') then v_text end, pg_catalog.now())
      on conflict (attempt_id, item_id) do update
        set chosen = excluded.chosen, text = excluded.text, answered_at = excluded.answered_at;
    else
      select g.o_valid, g.o_chosen, g.o_text into v_valid, v_chosen, v_text
        from meldy_private.grade_answer(v_i.kind, pg_catalog.jsonb_array_length(v_i.options), v_i.correct, v_i.answers,
               case when v_i.kind = 'short' then pg_catalog.jsonb_build_object('text', v_x -> 'text')
                    else pg_catalog.jsonb_build_object('chosen', v_x -> 'chosen') end) g;
      if not v_valid or (v_i.kind = 'short' and pg_catalog.char_length(v_text) > 200) then
        raise exception 'invalid answers' using errcode = '22023',
          detail = case when v_i.kind = 'short' then 'text' else 'chosen' end;
      end if;
      insert into public.quiz_answers (attempt_id, item_id, chosen, text, answered_at)
      values (v_a.id, v_item, case when v_i.kind <> 'short' then v_chosen end,
              case when v_i.kind = 'short' then v_text end, pg_catalog.now())
      on conflict (attempt_id, item_id) do update
        set chosen = excluded.chosen, text = excluded.text, answered_at = excluded.answered_at;
    end if;
    v_n := v_n + 1;
  end loop;
  return pg_catalog.jsonb_build_object('saved', v_n, 'server_now', pg_catalog.now(), 'deadline_at', v_a.deadline_at);
end;
$fn$;

-- 2. The new functions, from the author's doors inwards.
drop function if exists public.container_item_update(uuid, jsonb, boolean, integer), public.container_items_delete(uuid, uuid[], boolean),
  public.container_items_people(uuid), public.test_doc_save(uuid, jsonb, integer, jsonb);
drop function if exists meldy_private.answers_follow(public.test_items, public.test_items),
  meldy_private.item_change_held(public.test_items, public.test_items, boolean),
  meldy_private.item_change(public.test_items, public.test_items), meldy_private.lines_map(text[], text[]),
  meldy_private.quizzes_hold(uuid), meldy_private.item_people(uuid, uuid, integer), meldy_private.quiz_others(uuid, uuid),
  meldy_private.quiz_answer_foreign(text, jsonb), meldy_private.item_blank(public.test_items);

-- 3. The columns.
drop trigger if exists test_items_content_rev on public.test_items;
drop function if exists meldy_private.bump_content_rev();
alter table public.test_items drop column if exists content_rev;
do $do$
begin
  if exists (select 1 from pg_catalog.pg_attribute a
              where a.attrelid = 'public.test_docs'::regclass and a.attname = 'drafts' and not a.attisdropped) then
    if exists (select 1 from public.test_docs d where d.drafts <> '{}'::jsonb) then
      raise notice 'test_docs.drafts stays: it holds unfinished work';
    else
      alter table public.test_docs drop column drafts;
    end if;
  end if;
end;
$do$;
