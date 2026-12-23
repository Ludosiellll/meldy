-- constructor_drafts: what the new test constructor needs from the server (owner, 23.12: «может и конструктор стоит как-то
-- переделать по-удобнее и понятнее?»). Repo file: supabase/migrations/20261223120000_constructor_drafts.sql. Base: the
-- live order up to 20261109090100_bot_support.sql (20261223090000_live_round_kind.sql may come before or after: the two
-- share nothing). Replaced here, each its newest earlier body with this file's change: public.test_doc_get
-- (20261019100000_test_docs.sql), meldy_private.quiz_answer_for (20261101090200_question_kinds_quiz.sql).
-- Check after the apply: supabase/tests/constructor_drafts.sql (read-only). Local rehearsal (never live):
-- supabase/tests/local/constructor_drafts_run.sh. Rollback: supabase/rollback/20261223120000_constructor_drafts_down.sql.
--
-- Why. The new page writes a question where the pupil reads it and saves by itself. Three things were missing:
-- (a) a place for what the server cannot take yet (a question of two words), so «Сохранено» is true for it too;
-- (b) one answer to «may this change be made while pupils write, or after they answered?», the same for every way of
--     changing a question; until now each was saved at once, and a swap of two options moved the pupils' saved answers
--     to other options;
-- (c) a pupil whose page still shows the old question lost every answer of a call for one that no longer fits.
--
-- 1. public.test_docs.drafts: the author's unfinished work beside the page, one revision for both. At most 262144 bytes.
--    Only test_doc_get and test_doc_save touch it: quizzes, games, the bot and the exports read doc and test_items.
--    test_doc_save(exam, doc, rev, drafts) is new; the function of three parameters stays, as it was, for the site that
--    is live now, and it leaves the drafts alone.
-- 2. public.test_items.content_rev: grows with every change of what a person wrote (the trigger
--    test_items_content_rev), and with nothing else: a question moved, a doubt or the AI's mark leave it.
-- 3. The rule: meldy_private.item_change says what a change is, meldy_private.item_change_held whether it must wait and
--    why, by the people of the question (meldy_private.item_people). The public doors:
--    container_item_update(item, patch, yes, seen), container_items_delete(exam, items, yes), container_items_people(exam).
--    The new container_item_update calls the one of two parameters for the write itself, judges what came out and takes
--    it back when it is held, so the checks of a patch stay in one place. The old one stays callable, unchanged, until
--    no open tab uses it; then its grant goes, and with it the policy «Test items: delete own».
-- 4. meldy_private.answers_follow: when lines of a question change places, the saved answers go with their lines. A line
--    is known by its words, one that is only a picture by the picture (meldy_private.lines_map, meldy_private.item_lines).
-- 5. meldy_private.quiz_answer_for: an answer that no longer fits its question is left out and named in «skipped»; the
--    others are saved, and what was saved for it before stays.
--
-- Locks: a change that can matter to pupils takes the exam's quizzes FOR SHARE before the question, so an attempt starts
-- either before the count (and is counted) or after the change (and shows the new question). quiz_answer_for takes the
-- question FOR KEY SHARE, so an answer is checked against the question it is stored for.
-- Neither table is rewritten: both columns have constant defaults. lock_timeout 2s: a busy table makes the apply fail at
-- once instead of queueing the pupils' answers behind it.
-- Re-runnable: IF NOT EXISTS, OR REPLACE, the check added only when missing; a second apply leaves the catalog as the
-- first one did. The whole file is one request (supabase/migrate.py).

set local lock_timeout = '2s';

do $do$
begin
  if pg_catalog.to_regprocedure('public.container_item_update(uuid, jsonb)') is null
     or pg_catalog.strpos(pg_catalog.pg_get_functiondef('public.container_item_update(uuid, jsonb)'::regprocedure),
                          '''points'', v_new.points') = 0
     or pg_catalog.to_regprocedure('public.test_doc_save(uuid, jsonb, integer)') is null
     or pg_catalog.strpos(pg_catalog.pg_get_functiondef('public.test_doc_save(uuid, jsonb, integer)'::regprocedure),
                          'octet_length(p_doc::text) > 524288') = 0
     or pg_catalog.to_regprocedure('meldy_private.quiz_answer_file(public.test_items, uuid, jsonb)') is null
     or pg_catalog.to_regclass('public.quiz_answers_item_idx') is null
     or not exists (select 1 from pg_catalog.pg_attribute a
                     where a.attrelid = 'public.quiz_attempts'::regclass and a.attname = 'guest_hash' and not a.attisdropped) then
    raise exception 'the base is expected: 20261107090700_item_points.sql on 20261107090500_studio_pages.sql';
  end if;
end;
$do$;

-- 1. The columns. test_items first: a pupil who goes on with an attempt reads the questions, then the page, and the other
--    order made a deadlock of the two whenever they met. A start of a studio quiz reads both the other way round within
--    one statement: the meeting is rare, and then one of the two is refused and may be repeated.
alter table public.test_items add column if not exists content_rev integer not null default 1;
comment on column public.test_items.content_rev is
  'Grows with every change of what a person wrote in the question (rev grows with the key only). A page sends the one it saw, and a change made in another tab is noticed. 20261223120000_constructor_drafts.';

create or replace function meldy_private.bump_content_rev()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  new.content_rev := old.content_rev + 1;
  return new;
end;
$fn$;
create or replace trigger test_items_content_rev
  before update on public.test_items
  for each row
  when ((old.kind, old.stem, old.options, old.correct, old.answers, old.tolerance, old.unit, old.partial, old.images, old.code,
         old.keep_order, old.explanation, old.material_ids, old.points, old.file_no, old.topic)
        is distinct from
        (new.kind, new.stem, new.options, new.correct, new.answers, new.tolerance, new.unit, new.partial, new.images, new.code,
         new.keep_order, new.explanation, new.material_ids, new.points, new.file_no, new.topic))
  execute function meldy_private.bump_content_rev();

alter table public.test_docs add column if not exists drafts jsonb not null default '{}'::jsonb;
do $do$
begin
  if not exists (select 1 from pg_catalog.pg_constraint k
                  where k.conrelid = 'public.test_docs'::regclass and k.conname = 'test_docs_drafts_check') then
    alter table public.test_docs add constraint test_docs_drafts_check
      check (jsonb_typeof(drafts) = 'object' and octet_length(drafts::text) <= 262144);
  end if;
end;
$do$;
comment on column public.test_docs.drafts is
  'The author''s unfinished work: questions and parts of the page the server would refuse. Read by test_doc_get only; no pupil, game or export sees it. {}: nothing unfinished. 20261223120000_constructor_drafts.';

-- 2. Who meets a question. The author's own trial attempts never count.
-- 2a. The attempts of other people at the quizzes of an exam (p_item null: all of them; else those that hold it).
--     writes: not handed in, and its time limit still runs (to the 20 seconds its last answers are taken after it), or
--     begun or answered within the last hour. An attempt without a time limit that was left open would otherwise keep the
--     question closed to its author until the link ends; with one, somebody may well think, or write without a network,
--     for longer than an hour. deadline_at alone does not say it: a link that closes some day sets it too.
--     who: the person, numbered within the answer (a number groups 60 000 answers in memory, a guest's hash does not).
create or replace function meldy_private.quiz_others(p_container uuid, p_item uuid)
returns table (attempt_id uuid, item_ids uuid[], who bigint, done boolean, writes boolean)
language sql
stable
set search_path = ''
as $fn$
  select t.id, t.item_ids, pg_catalog.dense_rank() over (order by coalesce(t.user_id::text, t.guest_hash)), t.finished_at is not null,
         t.finished_at is null
         and ((q.time_limit_s is not null and t.deadline_at > pg_catalog.now() - interval '20 seconds')
              or greatest(t.started_at, (select pg_catalog.max(w.answered_at) from public.quiz_answers w where w.attempt_id = t.id))
                 > pg_catalog.now() - interval '60 minutes')
    from public.quizzes q
    join public.quiz_attempts t on t.quiz_id = q.id
   where q.container_id = p_container and t.user_id is distinct from q.owner_id
     and (p_item is null or p_item = any (t.item_ids))
$fn$;

-- 2b. The people of each question (p_item null: of every question that has any), each person once:
--     writing: write a quiz with it now; answered: have a saved answer to it and are not writing now; shown: handed in a
--     quiz with it; members: learn it day by day and have answered it since its key last changed (p_rev: as of that rev
--     of the question, for a change already written and not yet judged; null: its present one).
--     «offset 0» keeps the answers of each attempt a lookup by its index: without it the planner reads the whole table,
--     everybody's answers.
create or replace function meldy_private.item_people(p_container uuid, p_item uuid, p_rev integer)
returns table (item_id uuid, shown integer, answered integer, writing integer, members integer)
language sql
stable
set search_path = ''
as $fn$
  with person as (
    select x.id, o.who, pg_catalog.bool_or(o.done) as shown, pg_catalog.bool_or(x.answered) as answered,
           pg_catalog.bool_or(o.writes) as writes
      from meldy_private.quiz_others(p_container, p_item) o
     cross join lateral (
           select u.id, false as answered from pg_catalog.unnest(case when p_item is null then o.item_ids else array[p_item] end) as u(id)
           union all
           (select w.item_id, true from public.quiz_answers w
             where w.attempt_id = o.attempt_id and (p_item is null or w.item_id = p_item) offset 0)) x
     group by x.id, o.who
  ), taken as (
    select p.id, pg_catalog.count(*) filter (where p.shown) as shown,
           pg_catalog.count(*) filter (where p.answered and not p.writes) as answered,
           pg_catalog.count(*) filter (where p.writes) as writing
      from person p
     group by p.id
  ), learnt as (
    select s.item_id as id, pg_catalog.count(*) as members
      from public.test_item_states s
      join public.test_items i on i.id = s.item_id and s.item_rev = coalesce(p_rev, i.rev)
      join public.containers c on c.id = s.container_id and c.owner_id <> s.user_id
      join public.container_members m on m.container_id = s.container_id and m.user_id = s.user_id
                                     and m.left_at is null and m.removed_at is null
     where s.item_id = any (case when p_item is null then array(select n.id from public.test_items n where n.container_id = p_container)
                                 else array[p_item] end)
       and s.container_id = p_container and s.seen > 0
     group by s.item_id
  )
  select coalesce(t.id, l.id), coalesce(t.shown, 0)::integer, coalesce(t.answered, 0)::integer,
         coalesce(t.writing, 0)::integer, coalesce(l.members, 0)::integer
    from taken t
    full join learnt l on l.id = t.id
$fn$;

-- 2c. Before a count: no attempt of the exam starts until the end of the transaction, and those whose time is over are
--     finished.
create or replace function meldy_private.quizzes_hold(p_container uuid)
returns void
language plpgsql
volatile
set search_path = ''
as $fn$
begin
  perform 1 from public.quizzes q where q.container_id = p_container order by q.id for share;
  perform meldy_private.quiz_settle(q.id) from public.quizzes q where q.container_id = p_container;
end;
$fn$;

-- 3. The rule.
-- 3a. Where each old line of a question went: map[old + 1] = its new index, null inside = the line is gone; null as a
--     whole = it cannot be told. A line is known by its words and its pictures together, then by its words (exactly: Co
--     and CO are two options; then without case and spaces), then by its pictures, each time in its own place before any
--     other. As many lines unknown on both sides are the same lines corrected, in their order. A null in the words: the
--     line has none of its own (3b).
create or replace function meldy_private.lines_map(p_old text[], p_new text[], p_old_pictures text[] default '{}', p_new_pictures text[] default '{}')
returns smallint[]
language plpgsql
immutable
set search_path = ''
as $fn$
declare
  v_map smallint[] := pg_catalog.array_fill(null::smallint, array[pg_catalog.cardinality(p_old)]);
  v_lost integer[];
  v_free integer[] := array(select pg_catalog.generate_series(1, pg_catalog.cardinality(p_new)));
  i integer;
  j integer;
begin
  for v_pass in 1..8 loop
    exit when pg_catalog.array_position(v_map, null) is null;
    for i in 1..pg_catalog.cardinality(p_old) loop
      continue when v_map[i] is not null;
      -- odd passes: in its own place; even ones: the first such line anywhere
      select f into j from pg_catalog.unnest(v_free) f
       where (f = i or v_pass % 2 = 0)
         and case (v_pass + 1) / 2
               when 1 then p_new[f] is not distinct from p_old[i] and p_new_pictures[f] is not distinct from p_old_pictures[i]
               when 2 then p_new[f] = p_old[i]
               when 3 then public.meldy_short_norm(p_new[f]) = public.meldy_short_norm(p_old[i])
               else p_new_pictures[f] = p_old_pictures[i] end
       order by f limit 1;
      if found then
        v_map[i] := j - 1;
        v_free := pg_catalog.array_remove(v_free, j);
      end if;
    end loop;
  end loop;
  v_lost := array(select n from pg_catalog.unnest(v_map) with ordinality as u(x, n) where x is null order by n);
  if pg_catalog.cardinality(v_lost) = pg_catalog.cardinality(v_free) then
    for i in 1..pg_catalog.cardinality(v_lost) loop
      v_map[v_lost[i]] := v_free[i] - 1;
    end loop;
  elsif v_lost <> '{}' and v_free <> '{}' then
    return null;
  end if;
  return v_map;
end;
$fn$;

-- 3b. The lines of a question for 3a. A line that is only a picture is stored under words the page makes from its place
--     («Рисунок Б», frontend/src/types/container.ts pictureOption): they stay where they are when the picture moves, so
--     they are no words of the line.
create or replace function meldy_private.item_lines(p_i public.test_items, out o_words text[], out o_pictures text[])
language sql
immutable
set search_path = ''
as $fn$
  select coalesce(pg_catalog.array_agg(case when l.pictures is null or l.x !~ '^Рисунок [А-Я0-9]{1,2}$' then l.x end order by l.n), '{}'),
         coalesce(pg_catalog.array_agg(l.pictures order by l.n), '{}')
    from (select u.x, u.n, nullif(p_i.images -> 'options' -> (u.n - 1)::integer, '[]'::jsonb)::text as pictures
            from pg_catalog.jsonb_array_elements_text(p_i.options) with ordinality as u(x, n)) l
$fn$;

-- 3c. What a change of a question is.
--     o_shape: what it does to the lines or the kind, or null: kind, no_key (the right answer taken off), added, removed,
--     moved, count (lines of another number, and it cannot be told which).
--     o_score: what it does to the results of saved answers, or null: key, partial.
--     o_left, o_right: where the lines went (3a); o_right: the right-hand lines of a match, which are words only.
create or replace function meldy_private.item_change(p_old public.test_items, p_new public.test_items,
                                                     out o_shape text, out o_score text, out o_left smallint[], out o_right smallint[])
language plpgsql
immutable
set search_path = ''
as $fn$
declare
  v_choice boolean := p_new.kind in ('single', 'multiple');
  v_old integer := pg_catalog.jsonb_array_length(p_old.options);
  v_new integer := pg_catalog.jsonb_array_length(p_new.options);
  v_key boolean;
begin
  if p_new.kind <> p_old.kind then
    o_shape := 'kind';
    return;
  end if;
  if p_old.keyed and not p_new.keyed then
    o_shape := 'no_key';
    return;
  end if;
  select meldy_private.lines_map(a.o_words, b.o_words, a.o_pictures, b.o_pictures) into o_left
    from meldy_private.item_lines(p_old) a, meldy_private.item_lines(p_new) b;
  if p_new.kind = 'match' then
    o_right := meldy_private.lines_map(p_old.answers, p_new.answers);
  end if;
  if o_left is null
     or (not v_choice and v_new <> v_old)
     or (p_new.kind in ('match', 'cloze') and pg_catalog.cardinality(p_new.answers) <> pg_catalog.cardinality(p_old.answers)) then
    o_shape := 'count';
    return;
  end if;
  o_shape := case
    when pg_catalog.array_position(o_left, null) is not null then 'removed'
    when v_new > v_old then 'added'
    when exists (select 1 from pg_catalog.unnest(o_left) with ordinality as u(x, n) where x <> n - 1)
      or exists (select 1 from pg_catalog.unnest(o_right) with ordinality as u(x, n) where x <> n - 1) then 'moved' end;
  v_key := case
    when v_choice then
      -- the right options, looked for where their lines are now
      array(select o_left[k + 1] as at from pg_catalog.unnest(p_old.correct) k order by at)
      is distinct from array(select k from pg_catalog.unnest(p_new.correct) k order by k)
    when p_new.kind = 'order' then o_shape = 'moved'
    when p_new.kind = 'match' then exists (select 1 from pg_catalog.unnest(o_left) with ordinality as u(x, n) where x <> o_right[n])
    else p_new.rev <> p_old.rev end;
  o_score := case when v_key then 'key' when p_new.partial <> p_old.partial then 'partial' end;
end;
$fn$;

-- 3d. Must this change wait? null: it is saved. Else {status, what, shown, answered, writing, members, chosen}:
--     closed: not while they write, or not any more, whatever the author says; ask: only with the author's yes.
--     members: those whose learning of the question starts anew with this change. chosen: people who chose an option that
--     is being removed.
create or replace function meldy_private.item_change_held(p_old public.test_items, p_new public.test_items, p_yes boolean)
returns jsonb
language plpgsql
stable
set search_path = ''
as $fn$
declare
  v_c record;
  v_p record;
  v_chosen integer := 0;
  v_status text;
  v_what text;
begin
  select * into v_c from meldy_private.item_change(p_old, p_new);
  if v_c.o_shape is null and v_c.o_score is null and p_new.rev = p_old.rev then
    return null;
  end if;
  select coalesce(pg_catalog.max(p.shown), 0) as shown, coalesce(pg_catalog.max(p.answered), 0) as answered,
         coalesce(pg_catalog.max(p.writing), 0) as writing,
         case when p_new.rev <> p_old.rev then coalesce(pg_catalog.max(p.members), 0) else 0 end as members
    into v_p
    from meldy_private.item_people(p_old.container_id, p_old.id, p_old.rev) p;
  if v_c.o_shape = 'removed' then
    select pg_catalog.count(distinct o.who) into v_chosen
      from meldy_private.quiz_others(p_old.container_id, p_old.id) o
      join public.quiz_answers w on w.attempt_id = o.attempt_id and w.item_id = p_old.id
     where exists (select 1 from pg_catalog.unnest(w.chosen) k where v_c.o_left[k + 1] is null);
  end if;
  if v_c.o_shape is not null and v_p.writing > 0
     or v_c.o_shape = 'no_key' and v_p.shown + v_p.answered > 0
     or v_c.o_shape in ('kind', 'count') and v_p.answered > 0
     or v_chosen > 0 then
    v_status := 'closed';
    v_what := v_c.o_shape;
  elsif v_c.o_score is not null and v_p.answered + v_p.writing > 0 then
    v_status := 'ask';
    v_what := v_c.o_score;
  elsif v_p.members > 0 then
    v_status := 'ask';
    v_what := 'members';
  end if;
  if v_status is null or (v_status = 'ask' and p_yes is true) then
    return null;
  end if;
  return pg_catalog.jsonb_build_object('status', v_status, 'what', v_what, 'shown', v_p.shown, 'answered', v_p.answered,
                                       'writing', v_p.writing, 'members', v_p.members, 'chosen', v_chosen);
end;
$fn$;

-- 3e. The saved answers go with their lines, in finished attempts too: their page shows what was chosen. An option that
--     is gone becomes 9, which no option can be (only the author's own trial attempt can hold one: 3d). An open doubt of a
--     member names options as well. So do the answers members gave day by day; while the key is the same they still
--     count, and container_doubts names the most chosen wrong option by them.
create or replace function meldy_private.answers_follow(p_old public.test_items, p_new public.test_items)
returns void
language plpgsql
volatile
set search_path = ''
as $fn$
declare
  v_c record;
begin
  select * into v_c from meldy_private.item_change(p_old, p_new);
  if v_c.o_shape is null or v_c.o_shape not in ('moved', 'removed', 'added') then
    return;
  end if;
  if p_new.kind in ('single', 'multiple') then
    -- the same rev: no option came or went, so each has its place
    update public.test_answers a
       set chosen = array(select v_c.o_left[k + 1] as at from pg_catalog.unnest(a.chosen) k order by at),
           shown_order = (select pg_catalog.array_agg(v_c.o_left[k + 1] order by n) from pg_catalog.unnest(a.shown_order) with ordinality as u(k, n))
     where a.item_id = p_old.id and p_new.rev = p_old.rev and a.item_rev = p_old.rev;
    update public.quiz_answers w set chosen = x.chosen
      from (select a.attempt_id, (select pg_catalog.array_agg(coalesce(v_c.o_left[k + 1], 9)::smallint
                                                              order by coalesce(v_c.o_left[k + 1], 9))
                                    from pg_catalog.unnest(a.chosen) k) as chosen
              from public.quiz_answers a where a.item_id = p_old.id and a.chosen is not null) x
     where w.attempt_id = x.attempt_id and w.item_id = p_old.id and w.chosen <> x.chosen;
    update public.test_key_doubts d
       set proposed = array(select v_c.o_left[k + 1] as at from pg_catalog.unnest(d.proposed) k
                             where v_c.o_left[k + 1] is not null order by at)
     where d.item_id = p_old.id and d.resolved_at is null;
  elsif p_new.kind = 'order' then
    update public.quiz_answers w
       set chosen = (select pg_catalog.array_agg(coalesce(v_c.o_left[k + 1], k) order by n) from pg_catalog.unnest(w.chosen) with ordinality as u(k, n))
     where w.item_id = p_old.id and w.chosen is not null;
  elsif p_new.kind = 'match' then
    -- chosen[left] = right, -1 for none: the pair moves with its left line and points at the same right one
    update public.quiz_answers w
       set chosen = (select pg_catalog.array_agg(case when k < 0 then k else coalesce(v_c.o_right[k + 1], k) end order by v_c.o_left[n])
                       from pg_catalog.unnest(w.chosen) with ordinality as u(k, n))
     where w.item_id = p_old.id and w.chosen is not null;
  end if;
end;
$fn$;

-- 4. The author's doors.
-- 4a. A change of one question. p_yes: false asks, true is the author's «Поменять» (it answers an ask, never a closed).
--     p_seen: the content_rev the page saw, null for none. Answers
--       {status: 'saved', content_rev, …everything the function of two parameters answers},
--       {status: 'ask' | 'closed', …} of 3d, or {status: 'changed', row}: another tab changed the question. With any but
--     «saved» nothing is written. A repeated call whose answer was lost finds its own words there: that is «saved», with
--     the row, because the page may be behind in other fields.
create or replace function public.container_item_update(p_item_id uuid, p_patch jsonb, p_yes boolean, p_seen integer default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $fn$
declare
  v_user uuid := auth.uid();
  v_old public.test_items%rowtype;
  v_new public.test_items%rowtype;
  v_saved jsonb;
  v_held jsonb;
  v_stale boolean;
  v_c record;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_patch ?| array['kind', 'options', 'correct', 'answers', 'tolerance', 'unit', 'partial', 'images'] then
    perform meldy_private.quizzes_hold(i.container_id)
       from public.test_items i join public.containers c on c.id = i.container_id
      where i.id = p_item_id and c.owner_id = v_user;
  end if;
  select i.* into v_old from public.test_items i join public.containers c on c.id = i.container_id
   where i.id = p_item_id and c.owner_id = v_user
     for update of i;
  if not found then
    raise exception 'item not found' using errcode = 'P0002';
  end if;
  v_stale := coalesce(p_seen <> v_old.content_rev, false);
  begin
    v_saved := public.container_item_update(p_item_id, p_patch);
    select i.* into v_new from public.test_items i where i.id = p_item_id;
    if v_new.content_rev <> v_old.content_rev then
      select * into v_c from meldy_private.item_change(v_old, v_new);
      if v_c.o_score = 'key' and v_new.rev = v_old.rev then
        -- A new answer that test_items_guard did not see, because it compares places and words, so rev stayed. Said in two
        -- steps it is a new answer like any other: learning starts anew, doubts are settled, the history has it.
        if v_new.kind in ('single', 'multiple') then
          -- options moved and another one marked in one patch, and the new right one stands where the former stood: first
          -- the former one in its new place
          v_saved := public.container_item_update(p_item_id, pg_catalog.jsonb_build_object(
            'correct', array(select v_c.o_left[k + 1] from pg_catalog.unnest(v_old.correct) k)));
          v_saved := public.container_item_update(p_item_id, pg_catalog.jsonb_build_object('correct', v_new.correct))
                     || pg_catalog.jsonb_build_object('doubts_resolved', v_saved -> 'doubts_resolved');
        else
          -- the pictures of an order or of pairs changed places under the same words: first other words
          update public.test_items i
             set options = (select pg_catalog.jsonb_agg(n::text || ' ' || pg_catalog.md5(x) order by n)
                              from pg_catalog.jsonb_array_elements_text(v_new.options) with ordinality as u(x, n))
           where i.id = p_item_id;
          v_saved := public.container_item_update(p_item_id, pg_catalog.jsonb_build_object('options', v_new.options));
        end if;
        select i.* into v_new from public.test_items i where i.id = p_item_id;
      end if;
      if not v_stale then
        v_held := meldy_private.item_change_held(v_old, v_new, p_yes);
      end if;
      if v_stale or v_held is not null then
        -- takes the write back: this block is undone whole
        raise exception 'held' using errcode = 'MC021';
      end if;
      perform meldy_private.answers_follow(v_old, v_new);
    end if;
  exception
    when sqlstate 'MC021' then
      return coalesce(v_held, pg_catalog.jsonb_build_object('status', 'changed', 'row', pg_catalog.to_jsonb(v_old)));
    when invalid_parameter_value then
      -- The patch was made for the question as the page saw it; on the one stored now it may not fit.
      if not v_stale then
        raise;
      end if;
      return pg_catalog.jsonb_build_object('status', 'changed', 'row', pg_catalog.to_jsonb(v_old));
  end;
  return v_saved || pg_catalog.jsonb_build_object('status', 'saved', 'content_rev', v_new.content_rev)
         || case when v_stale then pg_catalog.jsonb_build_object('row', pg_catalog.to_jsonb(v_new)) else '{}'::jsonb end;
end;
$fn$;

-- 4b. Deleting questions of one exam: all of them or none. Ids of other exams and of questions already gone are passed
--     over. {status: 'deleted', ids}, or {status: 'closed' | 'ask', what: 'delete', items: [those with people]}.
create or replace function public.container_items_delete(p_container_id uuid, p_item_ids uuid[], p_yes boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $fn$
declare
  v_user uuid := auth.uid();
  v_ids uuid[];
  v_people jsonb;
  v_writing boolean;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  -- no key: a new right answer on its way holds its question and then needs this row by a foreign key (the history of keys)
  perform 1 from public.containers c where c.id = p_container_id and c.owner_id = v_user for no key update;
  if not found then
    raise exception 'container not found' using errcode = 'P0002', detail = 'container';
  end if;
  if p_item_ids is null or pg_catalog.cardinality(p_item_ids) not between 1 and 2100 then
    raise exception 'invalid items' using errcode = '22023', detail = 'items';
  end if;
  perform meldy_private.quizzes_hold(p_container_id);
  select coalesce(pg_catalog.array_agg(i.id), '{}') into v_ids
    from public.test_items i where i.container_id = p_container_id and i.id = any (p_item_ids);
  select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(p) order by p.item_id), pg_catalog.bool_or(p.writing > 0)
    into v_people, v_writing
    from meldy_private.item_people(p_container_id, case when pg_catalog.cardinality(v_ids) = 1 then v_ids[1] end, null) p
   where p.item_id = any (v_ids) and p.shown + p.answered + p.writing + p.members > 0;
  if v_writing or (v_people is not null and p_yes is not true) then
    return pg_catalog.jsonb_build_object('status', case when v_writing then 'closed' else 'ask' end, 'what', 'delete',
                                         'items', v_people);
  end if;
  delete from public.test_items i where i.id = any (v_ids);
  return pg_catalog.jsonb_build_object('status', 'deleted', 'ids', pg_catalog.to_jsonb(v_ids));
end;
$fn$;

-- 4c. The same numbers for the page, before anything is changed: every question that has people, and how many people
--     write any quiz of the exam now (their attempts may hold different questions, so it is not in the rows).
create or replace function public.container_items_people(p_container_id uuid)
returns jsonb
language plpgsql
volatile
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
  perform meldy_private.quiz_settle(q.id) from public.quizzes q where q.container_id = p_container_id;
  return pg_catalog.jsonb_build_object(
    'writing', (select pg_catalog.count(distinct o.who) from meldy_private.quiz_others(p_container_id, null) o where o.writes),
    'items', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(p) order by p.item_id)
                         from meldy_private.item_people(p_container_id, null, null) p
                        where p.shown + p.answered + p.writing + p.members > 0), '[]'::jsonb));
end;
$fn$;

-- 4d. The page and the unfinished work under one revision. p_drafts null: the drafts stay. p_doc null: the page stays and
--     only the drafts are written, so a pause in typing does not send a page of 960 questions; the page must be there.
create or replace function public.test_doc_save(p_container_id uuid, p_doc jsonb, p_rev integer, p_drafts jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $fn$
declare
  v_user uuid := auth.uid();
  v_saved jsonb;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_drafts is not null and (pg_catalog.jsonb_typeof(p_drafts) <> 'object'
                                or (p_drafts <> '{}'::jsonb and p_drafts -> 'v' is distinct from '1'::jsonb)) then
    raise exception 'invalid drafts' using errcode = '22023', detail = 'drafts';
  end if;
  if pg_catalog.octet_length(p_drafts::text) > 262144 then
    raise exception 'invalid drafts' using errcode = '22023', detail = 'drafts_size';
  end if;
  if p_doc is not null then
    v_saved := public.test_doc_save(p_container_id, p_doc, p_rev);
    if p_drafts is not null then
      update public.test_docs d set drafts = p_drafts where d.container_id = p_container_id;
    end if;
    return v_saved;
  end if;
  perform 1 from public.containers c where c.id = p_container_id and c.owner_id = v_user for update;
  if not found then
    raise exception 'container not found' using errcode = 'P0002', detail = 'container';
  end if;
  if p_drafts is null
     or (p_rev = 0 and not exists (select 1 from public.test_docs d where d.container_id = p_container_id)) then
    raise exception 'invalid document' using errcode = '22023', detail = 'doc';
  end if;
  update public.test_docs d set drafts = p_drafts, rev = d.rev + 1, updated_at = pg_catalog.now()
   where d.container_id = p_container_id and d.rev = p_rev
  returning pg_catalog.jsonb_build_object('rev', d.rev, 'updated_at', d.updated_at) into v_saved;
  if not found then
    raise exception 'stale' using errcode = 'MC020', detail = 'stale';
  end if;
  return v_saved;
end;
$fn$;

-- 4e. The stored page (public.test_doc_get (20261019100000_test_docs.sql)) + the drafts.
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
                                               'updated_at', d.updated_at, 'drafts', d.drafts)
            from public.test_docs d where d.container_id = p_container_id);
end;
$fn$;

-- 5. The pupil's answers.
-- 5a. The answer was given to a question of another kind: it says nothing for the present one, but something for another.
create or replace function meldy_private.quiz_answer_foreign(p_kind text, p_x jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $fn$
  select coalesce(p_x -> x.own, 'null'::jsonb) = 'null'::jsonb
         and exists (select 1 from pg_catalog.unnest(array['chosen', 'text', 'texts']) f
                      where f <> x.own and p_x ? f and (p_x -> f <> 'null'::jsonb or not p_x ? x.own))
    from (select case when p_kind in ('short', 'number', 'essay') then 'text' when p_kind = 'cloze' then 'texts' else 'chosen' end as own) x
$fn$;

-- 5b. Saving answers (meldy_private.quiz_answer_for (20261101090200_question_kinds_quiz.sql)): an answer that does not fit
--     the question as it is now is left out and named, {skipped: [{item_id, why: 'changed' | 'gone'}]}; the others are
--     saved and what was saved for it before stays. «skipped» is there only when something was. A question that never
--     was in the attempt is refused as before.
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
  v_why text;
  v_empty boolean;
  v_valid boolean;
  v_chosen smallint[];
  v_text text;
  v_el jsonb;
  v_n integer := 0;
  v_skipped jsonb := '[]'::jsonb;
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
    -- for key share: a change of the question on its way is waited for, so the answer is checked against what it is
    -- stored for
    select i.* into v_i from public.test_items i where i.id = v_item for key share;
    v_why := case when not found then 'gone' when meldy_private.quiz_answer_foreign(v_i.kind, v_x) then 'changed' end;
    if v_why is null then
      if v_i.kind not in ('single', 'multiple', 'short') then
        -- a new kind (release 48): shown indices → file indices, graded by grade_item, the per-kind limits
        v_el := meldy_private.quiz_answer_file(v_i, v_a.id, v_x);
        v_empty := v_el is null;
      elsif v_i.kind = 'short' then
        v_el := pg_catalog.jsonb_build_object('text', v_x -> 'text');
        v_empty := coalesce(pg_catalog.jsonb_typeof(v_x -> 'text'), 'null') = 'null'
                   or (pg_catalog.jsonb_typeof(v_x -> 'text') = 'string' and public.meldy_short_norm(v_x ->> 'text') = '');
      else
        v_el := pg_catalog.jsonb_build_object('chosen', v_x -> 'chosen');
        v_empty := coalesce(pg_catalog.jsonb_typeof(v_x -> 'chosen'), 'null') = 'null' or v_x -> 'chosen' = '[]'::jsonb;
      end if;
      if not v_empty then
        select g.o_valid, g.o_chosen, g.o_text into v_valid, v_chosen, v_text from meldy_private.grade_item(v_i, v_el) g;
        if not v_valid or (v_i.kind in ('short', 'number') and pg_catalog.char_length(v_text) > 200) then
          v_why := 'changed';
        end if;
      end if;
    end if;
    if v_why is not null then
      v_skipped := v_skipped || pg_catalog.jsonb_build_object('item_id', v_item, 'why', v_why);
      continue;
    end if;
    if v_empty then
      delete from public.quiz_answers w where w.attempt_id = v_a.id and w.item_id = v_item;
    else
      insert into public.quiz_answers (attempt_id, item_id, chosen, text, answered_at)
      values (v_a.id, v_item, case when v_i.kind in ('single', 'multiple', 'order', 'match') then v_chosen end,
              case when v_i.kind in ('short', 'number', 'cloze', 'essay') then v_text end, pg_catalog.now())
      on conflict (attempt_id, item_id) do update
        set chosen = excluded.chosen, text = excluded.text, answered_at = excluded.answered_at;
    end if;
    v_n := v_n + 1;
  end loop;
  return pg_catalog.jsonb_build_object('saved', v_n, 'server_now', pg_catalog.now(), 'deadline_at', v_a.deadline_at)
         || case when v_skipped = '[]'::jsonb then '{}'::jsonb else pg_catalog.jsonb_build_object('skipped', v_skipped) end;
end;
$fn$;

-- 6. Grants (re-runnable). Supabase gives new public functions to anon and authenticated, PostgreSQL gives every new
--    function to PUBLIC: taken back. The replaced functions keep theirs.
revoke all on function meldy_private.bump_content_rev(), meldy_private.quiz_others(uuid, uuid), meldy_private.item_people(uuid, uuid, integer),
  meldy_private.quizzes_hold(uuid), meldy_private.lines_map(text[], text[], text[], text[]), meldy_private.item_lines(public.test_items),
  meldy_private.item_change(public.test_items, public.test_items),
  meldy_private.item_change_held(public.test_items, public.test_items, boolean),
  meldy_private.answers_follow(public.test_items, public.test_items), meldy_private.quiz_answer_foreign(text, jsonb)
  from public, anon, authenticated;
revoke all on function public.container_item_update(uuid, jsonb, boolean, integer), public.container_items_delete(uuid, uuid[], boolean),
  public.container_items_people(uuid), public.test_doc_save(uuid, jsonb, integer, jsonb) from public, anon;
grant execute on function public.container_item_update(uuid, jsonb, boolean, integer), public.container_items_delete(uuid, uuid[], boolean),
  public.container_items_people(uuid), public.test_doc_save(uuid, jsonb, integer, jsonb) to authenticated;
