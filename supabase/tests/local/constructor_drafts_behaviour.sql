-- LOCAL ONLY; NEVER RUN AGAINST THE LIVE PROJECT. Behaviour of supabase/migrations/20261223120000_constructor_drafts.sql
-- on the scratch database of constructor_drafts_run.sh. One transaction, rolled back. A = aaaa…1 (the author), B another
-- author, C and D members who learn the questions, guests by their tokens. Covers:
--  1. the table «state × change» of the constructor's design: each change of a question in each state (nobody, somebody
--     writes, somebody answered, members learn it), asked and with the author's yes, the counts it answers with, and that
--     an answer other than «saved» writes nothing;
--  2. people, not attempts: two attempts of one guest are one, the author's trial counts for nothing, writing and
--     answered never count one person twice, an attempt left for 61 minutes no longer holds the question unless its time
--     limit still runs, a member who left is not counted;
--  3. lines changing places: finished and open attempts keep what was chosen and their scores, in all four kinds with
--     lines; Co and CO are two options; equal options; an open doubt; the author's trial that chose a removed option;
--     what members chose day by day; the same table and the same answers for lines that are only a picture;
--  4. content_rev and two tabs: what moves it and what does not, «changed» with the row, a repeated call, a patch that
--     does not fit the other tab's row;
--  5. an attempt open while the question changes: an answer that no longer fits is named, the others are saved, what was
--     saved stays; taking an answer back still removes it;
--  6. the drafts: saved with the page and alone, kept by the call of three parameters, one revision, the limits, who may
--     read them, nothing of them in what a pupil gets;
--  7. deleting one and many, a repeated ref, the call of two parameters as before.
-- A failure raises; success prints CONSTRUCTOR DRAFTS BEHAVIOUR PASSED.
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.ok(p boolean, p_what text) returns void language plpgsql as $fn$
begin
  if p is distinct from true then raise exception 'FAILED: %', p_what; end if;
end;
$fn$;
create or replace function pg_temp.is(p_got anyelement, p_want anyelement, p_what text) returns void language plpgsql as $fn$
begin
  if p_got is distinct from p_want then raise exception 'FAILED: % — %, expected %', p_what, p_got, p_want; end if;
end;
$fn$;
create or replace function pg_temp.expect_error(p_sql text, p_state text, p_detail text, p_what text)
returns void language plpgsql as $fn$
declare
  v_detail text;
begin
  execute p_sql;
  raise exception 'FAILED: % — no error, expected SQLSTATE %', p_what, p_state;
exception
  when others then
    get stacked diagnostics v_detail = pg_exception_detail;
    if sqlstate = 'P0001' and sqlerrm like 'FAILED:%' then raise; end if;
    if sqlstate is distinct from p_state or (p_detail is not null and v_detail is distinct from p_detail) then
      raise exception 'FAILED: % — SQLSTATE % (%, %), expected % %', p_what, sqlstate, sqlerrm, v_detail, p_state, p_detail;
    end if;
end;
$fn$;
create temp table ctx (k text primary key, v text);
create or replace function pg_temp.c(p_k text) returns text language sql stable as $fn$ select v from pg_temp.ctx where k = p_k $fn$;
create or replace function pg_temp.put(p_k text, p_v text) returns void language sql as $fn$
  insert into pg_temp.ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v
$fn$;
create or replace function pg_temp.id(p_ref text) returns uuid language sql stable as $fn$
  select v::uuid from pg_temp.ctx where k = 'id:' || p_ref
$fn$;
create or replace function pg_temp.as_user(p_user text) returns void language sql as $fn$
  select set_config('request.jwt.claim.sub', p_user, true)
$fn$;
create or replace function pg_temp.tok(n int) returns text language sql as $fn$ select 'tok0000000' || n || repeat('Z', 32) $fn$;
create or replace function pg_temp.row(p_ref text) returns public.test_items language sql stable as $fn$
  select i from public.test_items i where i.id = pg_temp.id(p_ref)
$fn$;

-- An exam of A with a question of every kind and an open quiz of them all.
create or replace function pg_temp.exam(p_title text) returns void language plpgsql as $fn$
declare
  v_s uuid;
begin
  perform pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001');
  perform pg_temp.put('x', public.container_create(p_title, null, '[{"title":"Вопросы"}]') ->> 'container_id');
  select s.id into v_s from public.container_subjects s where s.container_id = pg_temp.c('x')::uuid;
  perform pg_temp.put('s', v_s::text);
  perform public.container_items_add(v_s, '[
    {"ref":"one","stem":"Один","kind":"single","options":["а","б","в"],"correct":[1]},
    {"ref":"many","stem":"Несколько","kind":"multiple","options":["а","б","в","г"],"correct":[0,1]},
    {"ref":"word","stem":"Слово","kind":"short","answers":["хлорид"]},
    {"ref":"num","stem":"Число","kind":"number","answers":["98"],"tolerance":0.1,"unit":"г"},
    {"ref":"ord","stem":"Порядок","kind":"order","options":["А","Б","В"]},
    {"ref":"mat","stem":"Пары","kind":"match","options":["л1","л2"],"answers":["п1","п2","лишний"]},
    {"ref":"gap","stem":"Столицы: ___ и ___","kind":"cloze","answers":["Москва","Париж"]},
    {"ref":"ess","stem":"Своими словами","kind":"essay"}]');
  perform pg_temp.put('id:' || i.import_ref, i.id::text) from public.test_items i where i.container_id = pg_temp.c('x')::uuid;
  perform pg_temp.put('code', public.quiz_create(pg_temp.c('x')::uuid, jsonb_build_object(
    'title', 'Проверка', 'subject_ids', jsonb_build_array(v_s), 'item_count', 8, 'guests', true, 'attempts', 5)) ->> 'code');
end;
$fn$;
create or replace function pg_temp.start(n int) returns uuid language sql as $fn$
  select (public.quiz_guest_start(pg_temp.c('code'), 'Ученик ' || n, pg_temp.tok(n)) ->> 'attempt_id')::uuid
$fn$;
-- What the page sends for the lines of `p_ref` it means (file indexes): the places it shows them in.
create or replace function pg_temp.shown(p_ref text, p_attempt uuid, p_file int[]) returns jsonb language sql stable as $fn$
  select jsonb_agg(case when f < 0 then f else array_position(meldy_private.quiz_item_perm(i, p_attempt), f::smallint) - 1 end order by n)
    from public.test_items i, unnest(p_file) with ordinality u(f, n) where i.id = pg_temp.id(p_ref)
$fn$;
create or replace function pg_temp.say(n int, p_attempt uuid, variadic p_answers jsonb[]) returns jsonb language sql as $fn$
  select public.quiz_guest_answer(p_attempt, pg_temp.tok(n), to_jsonb(p_answers))
$fn$;
create or replace function pg_temp.a(p_ref text, p_field text, p_value jsonb) returns jsonb language sql stable as $fn$
  select jsonb_build_object('item_id', pg_temp.id(p_ref), p_field, p_value)
$fn$;
-- The whole quiz answered: all right but «many» (а, в) and the pairs (crossed).
create or replace function pg_temp.answer_all(n int, p_attempt uuid) returns jsonb language sql as $fn$
  select pg_temp.say(n, p_attempt, pg_temp.a('one', 'chosen', '[1]'), pg_temp.a('many', 'chosen', '[0, 2]'),
    pg_temp.a('word', 'text', '"Хлорид"'), pg_temp.a('num', 'text', '"98,1 г"'),
    pg_temp.a('ord', 'chosen', pg_temp.shown('ord', p_attempt, '{0,1,2}')),
    pg_temp.a('mat', 'chosen', pg_temp.shown('mat', p_attempt, '{1,0}')),
    pg_temp.a('gap', 'texts', '["Москва", "Рим"]'), pg_temp.a('ess', 'text', '"Мой ответ"'))
$fn$;
-- The saved answer of a question and what it is worth now.
create or replace function pg_temp.kept(p_ref text, p_attempt uuid) returns text language sql stable as $fn$
  select coalesce(w.chosen::text, w.text) || ' ' || g.credit
    from meldy_private.quiz_graded(null, p_attempt) g
    join public.quiz_answers w on w.attempt_id = g.attempt_id and w.item_id = g.item_id
   where g.item_id = pg_temp.id(p_ref)
$fn$;
create or replace function pg_temp.edit(p_ref text, p_patch jsonb, p_yes boolean default false, p_seen int default null)
returns jsonb language sql as $fn$ select public.container_item_update(pg_temp.id(p_ref), p_patch, p_yes, p_seen) $fn$;
create or replace function pg_temp.short(r jsonb) returns text language sql as $fn$
  select concat_ws(' ', r ->> 'status', r ->> 'what')
$fn$;
-- A change tried and taken back: what the server answers, and that it wrote exactly when it says so.
create or replace function pg_temp.try(p_ref text, p_patch jsonb, p_yes boolean) returns jsonb language plpgsql as $fn$
declare
  v_was public.test_items := pg_temp.row(p_ref);
  r jsonb;
begin
  begin
    r := pg_temp.edit(p_ref, p_patch, p_yes);
    if (r ->> 'status' = 'saved') is distinct from (to_jsonb(pg_temp.row(p_ref)) is distinct from to_jsonb(v_was)) then
      raise exception 'FAILED: % % — % but the row says otherwise', p_ref, p_patch, r;
    end if;
    raise exception 'back' using errcode = 'P9999';
  exception when sqlstate 'P9999' then null;
  end;
  return r;
end;
$fn$;

insert into auth.users (id) values
  ('aaaaaaaa-0000-0000-0000-000000000001'), ('bbbbbbbb-0000-0000-0000-000000000002'), ('cccccccc-0000-0000-0000-000000000003'),
  ('dddddddd-0000-0000-0000-000000000004') on conflict do nothing;

-- 1. The table. Expected answers by state: nobody, somebody writes, somebody answered, members learn it.
create temp table change (n int generated always as identity, what text, ref text, patch jsonb, nobody text, writing text, answered text, members text,
                          pictures boolean not null default false);
insert into change (what, ref, patch, nobody, writing, answered, members) values
  ('the question''s words',     'one',  '{"stem":"Один?"}',                          'saved', 'saved', 'saved', 'saved'),
  ('an option''s words',        'one',  '{"options":["а","бэ","в"]}',                'saved', 'saved', 'saved', 'saved'),
  ('all the options'' words',   'one',  '{"options":["раз","два","три"]}',           'saved', 'saved', 'saved', 'saved'),
  ('the explanation',           'one',  '{"explanation":"Потому что"}',              'saved', 'saved', 'saved', 'saved'),
  ('code',                      'one',  '{"code":true}',                             'saved', 'saved', 'saved', 'saved'),
  ('the order kept',            'one',  '{"keep_order":true}',                       'saved', 'saved', 'saved', 'saved'),
  ('points',                    'one',  '{"points":5}',                              'saved', 'saved', 'saved', 'saved'),
  ('the essay''s words',        'ess',  '{"stem":"Другими словами"}',                'saved', 'saved', 'saved', 'saved'),
  ('the text around the gaps',  'gap',  '{"stem":"Города: ___ и ___."}',             'saved', 'saved', 'saved', 'saved'),
  ('a line''s words',           'ord',  '{"options":["А1","Б","В"]}',                'saved', 'saved', 'saved', 'ask members'),
  ('a pair''s words',           'mat',  '{"answers":["п1","второй","лишний"]}',      'saved', 'saved', 'saved', 'ask members'),
  ('the right option',          'one',  '{"correct":[2]}',                           'saved', 'ask key', 'ask key', 'ask members'),
  ('one more right option',     'many', '{"correct":[0,1,3]}',                       'saved', 'ask key', 'ask key', 'ask members'),
  ('one more accepted word',    'word', '{"answers":["хлорид","хлориды"]}',          'saved', 'ask key', 'ask key', 'ask members'),
  ('the number',                'num',  '{"answers":["99"]}',                        'saved', 'ask key', 'ask key', 'ask members'),
  ('the tolerance',             'num',  '{"tolerance":0.5}',                         'saved', 'ask key', 'ask key', 'ask members'),
  ('the unit',                  'num',  '{"unit":"кг"}',                             'saved', 'ask key', 'ask key', 'ask members'),
  ('the word of a gap',         'gap',  '{"answers":["Москва","Рим"]}',              'saved', 'ask key', 'ask key', 'ask members'),
  ('partial scores',            'many', '{"partial":true}',                          'saved', 'ask partial', 'ask partial', 'saved'),
  ('an option added',           'one',  '{"options":["а","б","в","г"]}',             'saved', 'closed added', 'saved', 'ask members'),
  ('an option added in front',  'one',  '{"options":["г","а","б","в"],"correct":[2]}', 'saved', 'closed added', 'saved', 'ask members'),
  ('a right option added',      'one',  '{"options":["а","б","в","г"],"correct":[3]}', 'saved', 'closed added', 'ask key', 'ask members'),
  ('a free option removed',     'one',  '{"options":["а","б"]}',                     'saved', 'closed removed', 'saved', 'ask members'),
  ('a chosen option removed',   'many', '{"options":["а","б","г"]}',                 'saved', 'closed removed', 'closed removed', 'ask members'),
  ('a right option removed',    'many', '{"options":["а","в","г"],"correct":[0]}',   'saved', 'closed removed', 'ask key', 'ask members'),
  ('two wrong options swapped', 'one',  '{"options":["в","б","а"]}',                 'saved', 'closed moved', 'saved', 'saved'),
  ('the right option moved',    'one',  '{"options":["б","а","в"],"correct":[0]}',   'saved', 'closed moved', 'saved', 'ask members'),
  ('another word made right',   'one',  '{"options":["б","а","в"]}',                 'saved', 'closed moved', 'ask key', 'ask members'),
  ('the same, two right',       'many', '{"options":["в","б","а","г"],"correct":[0,1]}', 'saved', 'closed moved', 'ask key', 'ask members'),
  ('two lines swapped',         'ord',  '{"options":["Б","А","В"]}',                 'saved', 'closed moved', 'ask key', 'ask members'),
  ('pairs moved whole',         'mat',  '{"options":["л2","л1"],"answers":["п2","п1","лишний"]}', 'saved', 'closed moved', 'saved', 'ask members'),
  ('other pairs',               'mat',  '{"answers":["п2","п1","лишний"]}',          'saved', 'closed moved', 'ask key', 'ask members'),
  ('a line added',              'ord',  '{"options":["А","Б","В","Г"]}',             'saved', 'closed count', 'closed count', 'ask members'),
  ('a line removed',            'ord',  '{"options":["А","Б"]}',                     'saved', 'closed count', 'closed count', 'ask members'),
  ('a pair added',              'mat',  '{"options":["л1","л2","л3"],"answers":["п1","п2","п3","лишний"]}', 'saved', 'closed count', 'closed count', 'ask members'),
  ('a spare answer added',      'mat',  '{"answers":["п1","п2","лишний","ещё"]}',    'saved', 'closed count', 'closed count', 'ask members'),
  ('a gap added',               'gap',  '{"stem":"___, ___ и ___","answers":["Москва","Париж","Рим"]}', 'saved', 'closed count', 'closed count', 'ask members'),
  ('several right answers',     'one',  '{"kind":"multiple"}',                       'saved', 'closed kind', 'closed kind', 'ask members'),
  ('a short answer instead',    'one',  '{"kind":"short","options":[],"correct":[],"answers":["б"]}', 'saved', 'closed kind', 'closed kind', 'ask members'),
  ('the right answer taken off','one',  '{"correct":[]}',                            'saved', 'closed no_key', 'closed no_key', 'ask members');

-- The same for lines that are only a picture. Their words are written by the page and name the place («Рисунок Б»), so a
-- picture that moves leaves the words where they were. «images» here: one letter for each line's picture (pg_temp.pics).
insert into change (pictures, what, ref, patch, nobody, writing, answered, members) values
  (true, 'a picture replaced',         'one',  '{"images":"adc"}',                      'saved', 'saved', 'saved', 'saved'),
  (true, 'words for a picture',        'one',  '{"options":["Рисунок А","Выход","Рисунок В"]}', 'saved', 'saved', 'saved', 'saved'),
  (true, 'two wrong pictures swapped', 'one',  '{"images":"cba"}',                      'saved', 'closed moved', 'saved', 'saved'),
  (true, 'the right picture moved',    'one',  '{"images":"bac","correct":[0]}',        'saved', 'closed moved', 'saved', 'ask members'),
  (true, 'moved and given words',      'one',  '{"images":"bac","options":["Выход","Рисунок Б","Рисунок В"],"correct":[0]}', 'saved', 'closed moved', 'saved', 'ask members'),
  (true, 'another picture made right', 'one',  '{"images":"bac"}',                      'saved', 'closed moved', 'ask key', 'ask members'),
  (true, 'a free picture removed',     'one',  '{"options":["Рисунок А","Рисунок Б"],"images":"bc","correct":[0]}', 'saved', 'closed removed', 'saved', 'ask members'),
  (true, 'a chosen picture removed',   'many', '{"options":["Рисунок А","Рисунок Б","Рисунок В"],"images":"abd"}', 'saved', 'closed removed', 'closed removed', 'ask members'),
  (true, 'a picture added in front',   'one',  '{"options":["Рисунок А","Рисунок Б","Рисунок В","Рисунок Г"],"images":"dabc","correct":[2]}', 'saved', 'closed added', 'saved', 'ask members'),
  (true, 'two lines swapped',          'ord',  '{"images":"bac"}',                      'saved', 'closed moved', 'ask key', 'ask members'),
  (true, 'pairs moved whole',          'mat',  '{"images":"ba","answers":["п2","п1","лишний"]}', 'saved', 'closed moved', 'saved', 'ask members'),
  (true, 'other pairs',                'mat',  '{"images":"ba"}',                       'saved', 'closed moved', 'ask key', 'ask members');
create or replace function pg_temp.pics(p_letters text) returns jsonb language sql stable as $fn$
  select jsonb_build_object('stem', '[]'::jsonb, 'options', jsonb_agg(jsonb_build_array(pg_temp.c('x') || '/' || repeat(l, 64) || '.png') order by n))
    from regexp_split_to_table(p_letters, '') with ordinality u(l, n)
$fn$;
-- An exam of pg_temp.exam whose lines are pictures.
create or replace function pg_temp.exam_of_pictures(p_title text) returns void language plpgsql as $fn$
begin
  perform pg_temp.exam(p_title);
  perform public.container_item_update(pg_temp.id('one'), jsonb_build_object('options', '["Рисунок А","Рисунок Б","Рисунок В"]'::jsonb, 'images', pg_temp.pics('abc')));
  perform public.container_item_update(pg_temp.id('many'), jsonb_build_object('options', '["Рисунок А","Рисунок Б","Рисунок В","Рисунок Г"]'::jsonb, 'images', pg_temp.pics('abcd')));
  perform public.container_item_update(pg_temp.id('ord'), jsonb_build_object('options', '["Рисунок А","Рисунок Б","Рисунок В"]'::jsonb, 'images', pg_temp.pics('abc')));
  perform public.container_item_update(pg_temp.id('mat'), jsonb_build_object('options', '["Рисунок А","Рисунок Б"]'::jsonb, 'images', pg_temp.pics('ab')));
end;
$fn$;
-- The pictures behind a saved answer, in its order, and what it is worth.
create or replace function pg_temp.kept_pics(p_ref text, p_attempt uuid) returns text language sql stable as $fn$
  select (select string_agg(substr(i.images -> 'options' -> k::int ->> 0, 38, 1), '' order by n) from unnest(w.chosen) with ordinality u(k, n)) || ' ' || g.credit
    from meldy_private.quiz_graded(null, p_attempt) g
    join public.quiz_answers w on w.attempt_id = g.attempt_id and w.item_id = g.item_id
    join public.test_items i on i.id = g.item_id
   where g.item_id = pg_temp.id(p_ref)
$fn$;

create or replace function pg_temp.check_table(p_state text, p_counts text, p_pictures boolean default false) returns int language plpgsql as $fn$
declare
  v record;
  r jsonb;
  v_want text;
  v_n int := 0;
begin
  for v in select * from pg_temp.change c where c.pictures = p_pictures order by n loop
    v_want := to_jsonb(v) ->> p_state;
    if p_pictures and v.patch ? 'images' then
      v.patch := v.patch || jsonb_build_object('images', pg_temp.pics(v.patch ->> 'images'));
      v.what := 'pictures, ' || v.what;
    end if;
    r := pg_temp.try(v.ref, v.patch, false);
    perform pg_temp.is(pg_temp.short(r), v_want, p_state || ': ' || v.what);
    if r ->> 'status' in ('ask', 'closed') then
      perform pg_temp.is(concat_ws(' ', r ->> 'shown', r ->> 'answered', r ->> 'writing'), p_counts, p_state || ': the people of ' || v.what);
    end if;
    -- the author's yes opens an ask, never a closed
    perform pg_temp.is(pg_temp.short(pg_temp.try(v.ref, v.patch, true)), case when v_want like 'closed%' then v_want else 'saved' end,
                       p_state || ', with a yes: ' || v.what);
    v_n := v_n + 2;
  end loop;
  return v_n;
end;
$fn$;
create or replace function pg_temp.try_delete(p_ref text, p_yes boolean) returns text language plpgsql as $fn$
declare
  r jsonb;
begin
  begin
    r := public.container_items_delete(pg_temp.c('x')::uuid, array[pg_temp.id(p_ref)], p_yes);
    perform pg_temp.ok((r ->> 'status' = 'deleted') = (pg_temp.row(p_ref) is null), 'delete says what it did');
    raise exception 'back' using errcode = 'P9999';
  exception when sqlstate 'P9999' then null;
  end;
  return pg_temp.short(r);
end;
$fn$;

do $t$
declare
  v_a uuid;
  v_n int;
  r jsonb;
begin
  perform pg_temp.exam('Таблица');
  v_n := pg_temp.check_table('nobody', '');
  perform pg_temp.is(pg_temp.try_delete('one', false), 'deleted', 'nobody: deleted at once');
  perform pg_temp.is(public.container_items_people(pg_temp.c('x')::uuid), '{"items": [], "writing": 0}'::jsonb, 'nobody: no people');

  v_a := pg_temp.start(1);
  v_n := v_n + pg_temp.check_table('writing', '0 0 1');
  perform pg_temp.is(pg_temp.try_delete('one', true), 'closed delete', 'writing: not deleted even with a yes');

  -- the same pupil has answered and still writes: counted once, as writing
  perform pg_temp.answer_all(1, v_a);
  r := pg_temp.try('one', '{"correct":[2]}', false);
  perform pg_temp.is(concat_ws(' ', r ->> 'what', r ->> 'answered', r ->> 'writing'), 'key 0 1', 'one person is counted once');

  perform public.quiz_guest_finish(v_a, pg_temp.tok(1));
  v_n := v_n + pg_temp.check_table('answered', '1 1 0');
  perform pg_temp.is(pg_temp.try_delete('one', false), 'ask delete', 'answered: a delete asks');
  perform pg_temp.is(pg_temp.try_delete('one', true), 'deleted', 'answered: a delete with a yes');
  perform pg_temp.is((pg_temp.try('many', '{"options":["а","б","г"]}', true) ->> 'chosen')::int, 1, 'how many chose the removed option');

  -- and a second one writes: both numbers, a shape stays closed
  perform pg_temp.start(2);
  r := pg_temp.try('one', '{"correct":[2]}', false);
  perform pg_temp.is(concat_ws(' ', r ->> 'status', r ->> 'what', r ->> 'answered', r ->> 'writing'), 'ask key 1 1', 'one answered, another writes');
  perform pg_temp.is(pg_temp.short(pg_temp.try('one', '{"options":["а","б","в","г"]}', true)), 'closed added', 'the strictest state wins');

  -- 2. An attempt left alone: closed for an hour, then not.
  update public.quiz_attempts set started_at = now() - interval '59 minutes' where finished_at is null;
  perform pg_temp.is(pg_temp.short(pg_temp.try('one', '{"options":["а","б","в","г"]}', false)), 'closed added', 'begun 59 minutes ago');
  update public.quiz_attempts set started_at = now() - interval '61 minutes' where finished_at is null;
  perform pg_temp.is(pg_temp.short(pg_temp.try('one', '{"options":["а","б","в","г"]}', false)), 'saved', 'begun 61 minutes ago');
  perform pg_temp.say(2, (select id from public.quiz_attempts where finished_at is null), pg_temp.a('word', 'text', '"да"'));
  perform pg_temp.is(pg_temp.short(pg_temp.try('one', '{"options":["а","б","в","г"]}', false)), 'closed added', 'answered just now');
  update public.quiz_answers set answered_at = now() - interval '61 minutes'
   where attempt_id = (select id from public.quiz_attempts where finished_at is null);
  r := pg_temp.try('word', '{"answers":["хлориды"]}', false);
  perform pg_temp.is(concat_ws(' ', r ->> 'what', r ->> 'answered', r ->> 'writing'), 'key 2 0', 'the answer of an attempt left alone still counts');

  -- people, not attempts: the first pupil begins again and hands in again
  v_a := pg_temp.start(1);
  perform pg_temp.answer_all(1, v_a);
  perform public.quiz_guest_finish(v_a, pg_temp.tok(1));
  r := pg_temp.try('one', '{"correct":[2]}', false);
  perform pg_temp.is(concat_ws(' ', r ->> 'shown', r ->> 'answered'), '1 1', 'two attempts of one person');
  -- the author's trial counts for nothing
  perform public.quiz_start(pg_temp.c('code'), 'Я сам');
  perform pg_temp.is((select o ->> 'writing' from public.container_items_people(pg_temp.c('x')::uuid) o), '0', 'the author''s trial is nobody');
  perform pg_temp.ok(v_n = 6 * (select count(*) from pg_temp.change where not pictures), 'every row of the table in the three states');
end
$t$;

-- an attempt with a time limit is written until its time is over, however long nothing has been saved; a link that only
-- closes some day gives its attempts a deadline too, and that one holds nothing
do $t$
declare
  v_a uuid;
  v_quiz uuid;
begin
  perform pg_temp.exam('На время');
  select id into v_quiz from public.quizzes where code = pg_temp.c('code');
  update public.quizzes set time_limit_s = 10800 where id = v_quiz;
  v_a := pg_temp.start(1);
  update public.quiz_attempts set started_at = now() - interval '61 minutes', deadline_at = now() + interval '119 minutes' where id = v_a;
  perform pg_temp.is((public.container_items_people(pg_temp.c('x')::uuid) ->> 'writing')::int, 1, 'silent for 61 minutes of three hours: writes');
  perform pg_temp.is(pg_temp.short(pg_temp.try('one', '{"options":["б","а","в"],"correct":[0]}', true)), 'closed moved', 'silent for 61 minutes of three hours: an option is not moved');
  perform pg_temp.is(pg_temp.short(pg_temp.try('one', '{"kind":"multiple"}', true)), 'closed kind', 'nor the kind changed');
  perform pg_temp.is(pg_temp.try_delete('one', true), 'closed delete', 'nor the question deleted');
  perform pg_temp.say(1, v_a, pg_temp.a('one', 'chosen', '[1]'));
  update public.quiz_answers set answered_at = now() - interval '61 minutes' where attempt_id = v_a;
  perform pg_temp.is(pg_temp.try('one', '{"correct":[2]}', false) ->> 'writing', '1', 'nor counted as one who has answered');
  update public.quiz_attempts set started_at = now() - interval '3 hours 10 seconds', deadline_at = now() - interval '10 seconds' where id = v_a;
  perform pg_temp.is(pg_temp.short(pg_temp.try('one', '{"options":["б","а","в"],"correct":[0]}', true)), 'closed moved', 'the last answers may still come');
  update public.quiz_attempts set started_at = now() - interval '3 hours 30 seconds', deadline_at = now() - interval '30 seconds' where id = v_a;
  perform pg_temp.is(pg_temp.short(pg_temp.try('one', '{"options":["б","а","в"],"correct":[0]}', false)), 'saved', 'the time is over');

  perform pg_temp.exam('До конца месяца');
  update public.quizzes set closes_at = now() + interval '30 days' where code = pg_temp.c('code');
  v_a := pg_temp.start(1);
  perform pg_temp.ok((select deadline_at > now() + interval '29 days' from public.quiz_attempts where id = v_a), 'the link''s end is the attempt''s deadline');
  perform pg_temp.is(pg_temp.short(pg_temp.try('one', '{"kind":"multiple"}', true)), 'closed kind', 'begun just now');
  update public.quiz_attempts set started_at = now() - interval '61 minutes' where id = v_a;
  perform pg_temp.is(pg_temp.short(pg_temp.try('one', '{"kind":"multiple"}', true)), 'saved', 'left alone, it does not hold the question for a month');
end
$t$;

-- lines that are only a picture, in the same states
do $t$
declare
  v_a uuid;
  v_n int;
begin
  perform pg_temp.exam_of_pictures('Рисунки');
  v_n := pg_temp.check_table('nobody', '', true);
  v_a := pg_temp.start(1);
  v_n := v_n + pg_temp.check_table('writing', '0 0 1', true);
  perform pg_temp.answer_all(1, v_a);
  perform public.quiz_guest_finish(v_a, pg_temp.tok(1));
  v_n := v_n + pg_temp.check_table('answered', '1 1 0', true);
  perform pg_temp.ok(v_n = 6 * (select count(*) from pg_temp.change where pictures), 'every picture row in the three states');
end
$t$;

-- members: C learns every question, D left the exam, the author's own progress is not another's
do $t$
declare
  v_x uuid;
  r jsonb;
begin
  perform pg_temp.exam('Учат');
  v_x := pg_temp.c('x')::uuid;
  insert into public.container_members (container_id, user_id) values (v_x, 'cccccccc-0000-0000-0000-000000000003');
  insert into public.container_members (container_id, user_id, left_at) values (v_x, 'dddddddd-0000-0000-0000-000000000004', now());
  insert into public.test_item_states (user_id, item_id, container_id, subject_id, item_rev, seen, right_count)
    select u.id, i.id, v_x, i.subject_id, i.rev, 1, 1
      from public.test_items i, (values ('cccccccc-0000-0000-0000-000000000003'::uuid), ('dddddddd-0000-0000-0000-000000000004'),
                                        ('aaaaaaaa-0000-0000-0000-000000000001')) u(id)
     where i.container_id = v_x;
  perform pg_temp.check_table('members', '0 0 0');
  r := pg_temp.try('one', '{"correct":[2]}', false);
  perform pg_temp.is((r ->> 'members')::int, 1, 'one member learns it');
  perform pg_temp.is(pg_temp.try_delete('one', false), 'ask delete', 'a learnt question asks before a delete');
  -- options moved and another one marked, at the index of the former: a new answer all the same
  insert into public.test_key_doubts (item_id, user_id, container_id, item_rev, proposed)
    values (pg_temp.id('one'), 'cccccccc-0000-0000-0000-000000000003', v_x, 1, '{2}');
  r := pg_temp.try('one', '{"options":["б","а","в"]}', true);
  perform pg_temp.is(concat_ws(' ', r ->> 'status', r ->> 'rev_changed', r ->> 'doubts_resolved'), 'saved true 1', 'a new answer at the old index');
  -- somebody answered as well: the key is asked about, and the members are named beside it only when they start anew
  perform pg_temp.answer_all(3, pg_temp.start(3));
  r := pg_temp.try('one', '{"correct":[2]}', false);
  perform pg_temp.is(concat_ws(' ', r ->> 'what', r ->> 'members'), 'key 1', 'a key and a member');
  r := pg_temp.try('many', '{"partial":true}', false);
  perform pg_temp.is(concat_ws(' ', r ->> 'what', r ->> 'members'), 'partial 0', 'partial scores restart nobody');
  -- after a yes nobody learns the old question any more
  perform public.quiz_guest_finish((select id from public.quiz_attempts where guest_hash is not null and finished_at is null
                                      and quiz_id in (select id from public.quizzes where container_id = v_x)), pg_temp.tok(3));
  perform pg_temp.edit('num', '{"answers":["97"]}', true);
  r := pg_temp.try('num', '{"answers":["98"]}', false);
  perform pg_temp.is(concat_ws(' ', r ->> 'what', r ->> 'members'), 'key 0', 'a restarted question has no learners');
end
$t$;
do $t$
declare
  v_x uuid;
  r jsonb;
begin
  perform pg_temp.exam_of_pictures('Учат рисунки');
  v_x := pg_temp.c('x')::uuid;
  insert into public.container_members (container_id, user_id) values (v_x, 'cccccccc-0000-0000-0000-000000000003');
  insert into public.test_item_states (user_id, item_id, container_id, subject_id, item_rev, seen, right_count)
    select 'cccccccc-0000-0000-0000-000000000003', i.id, v_x, i.subject_id, i.rev, 1, 1 from public.test_items i where i.container_id = v_x;
  perform pg_temp.check_table('members', '0 0 0', true);
  -- another right order under the same words is another key: learning starts anew, the history has it, the words stay
  insert into public.test_key_doubts (item_id, user_id, container_id, item_rev, proposed)
    values (pg_temp.id('ord'), 'cccccccc-0000-0000-0000-000000000003', v_x, (pg_temp.row('ord')).rev, '{}');
  r := pg_temp.edit('ord', jsonb_build_object('images', pg_temp.pics('cba')), true);
  perform pg_temp.is(concat_ws(' ', r ->> 'status', r ->> 'rev_changed', r ->> 'doubts_resolved', r ->> 'rev' = (pg_temp.row('ord')).rev::text), 'saved true 1 t', 'another order of pictures');
  perform pg_temp.is((pg_temp.row('ord')).options, '["Рисунок А","Рисунок Б","Рисунок В"]'::jsonb, 'their words are as they were');
  perform pg_temp.ok(exists (select 1 from public.test_item_key_changes k where k.item_id = pg_temp.id('ord') and k.rev = (pg_temp.row('ord')).rev), 'the history has it');
end
$t$;

-- 3. The answers go with their lines.
do $t$
declare
  v_done uuid; v_open uuid; v_mine uuid;
  v_percent text;
begin
  perform pg_temp.exam('Строки');
  v_done := pg_temp.start(1);
  perform pg_temp.answer_all(1, v_done);
  v_percent := public.quiz_guest_finish(v_done, pg_temp.tok(1)) ->> 'percent';
  -- an attempt left alone for more than an hour: open, answered
  v_open := pg_temp.start(2);
  perform pg_temp.answer_all(2, v_open);
  update public.quiz_attempts set started_at = now() - interval '2 hours' where id = v_open;
  update public.quiz_answers set answered_at = now() - interval '2 hours' where attempt_id = v_open;
  -- the author's trial, which chose «в»
  v_mine := (public.quiz_start(pg_temp.c('code'), 'Я сам') ->> 'attempt_id')::uuid;
  perform public.quiz_answer(v_mine, jsonb_build_array(pg_temp.a('one', 'chosen', '[2]')));
  insert into public.test_key_doubts (item_id, user_id, container_id, item_rev, proposed)
    values (pg_temp.id('one'), 'cccccccc-0000-0000-0000-000000000003', pg_temp.c('x')::uuid, 1, '{2}');

  perform pg_temp.is(pg_temp.short(pg_temp.edit('one', '{"options":["в","б","а"]}')), 'saved', 'two wrong options swapped');
  perform pg_temp.is(pg_temp.kept('one', v_mine), '{0} 0', 'the trial still says «в»');
  perform pg_temp.is((select proposed from public.test_key_doubts where item_id = pg_temp.id('one')), '{0}'::smallint[], 'the open doubt still says «в»');
  perform pg_temp.is(pg_temp.short(pg_temp.edit('one', '{"options":["б","в","а"],"correct":[0]}')), 'saved', 'the right option moved');
  perform pg_temp.is(pg_temp.kept('one', v_done) || ' / ' || pg_temp.kept('one', v_open), '{0} 1 / {0} 1', 'both pupils still say «б», right');
  perform pg_temp.is(pg_temp.short(pg_temp.edit('one', '{"options":["б","а"]}')), 'saved', 'an option only the author chose is removed');
  perform pg_temp.is(pg_temp.kept('one', v_mine), '{9} 0', 'the trial points at no option');
  perform pg_temp.is(pg_temp.short(pg_temp.edit('one', '{"options":["б","а","новый"]}')), 'saved', 'an option added in its place');
  perform pg_temp.is(pg_temp.kept('one', v_mine), '{9} 0', 'and still at no option');

  perform pg_temp.is(pg_temp.short(pg_temp.edit('many', '{"options":["г","в","б","а"],"correct":[2,3]}')), 'saved', 'the options turned round');
  perform pg_temp.is(pg_temp.kept('many', v_done), '{1,3} 0', '«а» and «в» in their new places');
  perform pg_temp.is(pg_temp.short(pg_temp.edit('ord', '{"options":["Б","А","В"]}')), 'ask key', 'another right order asks');
  perform pg_temp.edit('ord', '{"options":["Б","А","В"]}', true);
  perform pg_temp.is(pg_temp.kept('ord', v_done), '{1,0,2} 0', 'the pupil''s order is А, Б, В, wrong now');
  perform pg_temp.edit('ord', '{"options":["А","Б","В"]}', true);
  perform pg_temp.is(pg_temp.kept('ord', v_done), '{0,1,2} 1', 'and right again after the change back');
  perform pg_temp.is(pg_temp.short(pg_temp.edit('mat', '{"options":["л2","л1"],"answers":["лишний","п1","п2"]}')), 'ask key', 'pairs moved apart ask');
  perform pg_temp.is(pg_temp.short(pg_temp.edit('mat', '{"options":["л2","л1"],"answers":["п2","п1","лишний"]}')), 'saved', 'pairs moved whole');
  perform pg_temp.is(pg_temp.kept('mat', v_done), '{1,0} 0', 'л2 is still with п1 and л1 with п2');
  perform pg_temp.edit('mat', '{"answers":["п1","п2","лишний"]}', true);
  perform pg_temp.is(pg_temp.kept('mat', v_done), '{0,1} 1', 'the crossed pairs are the right ones now');
  perform pg_temp.edit('mat', '{"answers":["п2","п1","лишний"]}', true);
  perform pg_temp.is(public.quiz_guest_result(v_done, pg_temp.tok(1)) ->> 'percent', v_percent, 'the finished result is what it was');

  -- words that differ in case only, equal words, a line moved and corrected at once
  perform pg_temp.is(meldy_private.lines_map('{Co,CO,x}', '{CO,Co,x}'), '{1,0,2}'::smallint[], 'Co and CO');
  perform pg_temp.is(meldy_private.lines_map('{натрий,калий,х}', '{Калий,Натрий,х}'), '{1,0,2}'::smallint[], 'capital letters put while moving');
  perform pg_temp.is(meldy_private.lines_map('{соль,соль,х}', '{соль,х}'), '{0,NULL,1}'::smallint[], 'one of two equal lines removed');
  perform pg_temp.is(meldy_private.lines_map('{а,б,б}', '{б,а,б}'), '{1,0,2}'::smallint[], 'equal lines');
  perform pg_temp.is(meldy_private.lines_map('{а,б,в}', '{в,бэ,а}'), '{2,1,0}'::smallint[], 'a corrected line between two moved');
  perform pg_temp.is(meldy_private.lines_map('{а,б,в}', '{раз,два,три}'), '{0,1,2}'::smallint[], 'all corrected');
  perform pg_temp.is(meldy_private.lines_map('{а,б,в,г}', '{бэ,в,г}'), null::smallint[], 'removed and corrected at once: cannot be told');
  perform pg_temp.is(meldy_private.lines_map('{}', '{}'), '{}'::smallint[], 'no lines');
  -- words and pictures
  perform pg_temp.is(meldy_private.lines_map('{см,см,см}', '{см,см,см}', '{a,b,c}', '{c,b,a}'), '{2,1,0}'::smallint[], 'equal words, other pictures');
  perform pg_temp.is(meldy_private.lines_map('{см,см,см}', '{см,см}', '{a,b,c}', '{b,c}'), '{NULL,0,1}'::smallint[], 'equal words, one picture removed');
  perform pg_temp.is(meldy_private.lines_map('{вход,выход}', '{вход,выход}', '{a,b}', '{b,a}'), '{0,1}'::smallint[], 'written words are the line, whatever its picture');
  perform pg_temp.is(meldy_private.lines_map('{NULL,NULL,х}', '{х,NULL,у}', '{a,b,NULL}', '{NULL,a,b}'), '{1,2,0}'::smallint[], 'a picture that moved and got words');
  perform pg_temp.is(meldy_private.lines_map('{NULL,NULL}', '{NULL,NULL}', '{a,b}', '{b,d}'), '{1,0}'::smallint[], 'one moved, one replaced');
  perform pg_temp.is(meldy_private.lines_map('{NULL,NULL,NULL}', '{NULL,NULL}', '{a,b,c}', '{b,d}'), null::smallint[], 'one removed, one replaced: cannot be told');
  perform pg_temp.is(pg_temp.short(pg_temp.try('many', '{"options":["гэ","в","б"],"correct":[2]}', true)), 'closed count', 'what cannot be told is not guessed');
end
$t$;

do $t$
declare
  v_a uuid;
  v_percent text;
begin
  perform pg_temp.exam_of_pictures('Рисунки едут');
  v_a := pg_temp.start(1);
  perform pg_temp.answer_all(1, v_a);
  v_percent := public.quiz_guest_finish(v_a, pg_temp.tok(1)) ->> 'percent';
  perform pg_temp.is(concat_ws(', ', pg_temp.kept_pics('one', v_a), pg_temp.kept_pics('many', v_a), pg_temp.kept_pics('ord', v_a)), 'b 1, ac 0, abc 1', 'what was chosen');
  perform pg_temp.is(pg_temp.short(pg_temp.edit('one', jsonb_build_object('images', pg_temp.pics('cba')))), 'saved', 'two wrong pictures swapped');
  perform pg_temp.is(pg_temp.kept_pics('one', v_a), 'b 1', 'the same picture');
  -- what the page sends when the first picture is taken away: the words by place, the pictures and the key one up
  perform pg_temp.is(pg_temp.short(pg_temp.edit('one', jsonb_build_object('options', '["Рисунок А","Рисунок Б"]'::jsonb, 'correct', '[0]'::jsonb, 'images', pg_temp.pics('ba')))), 'saved', 'a picture nobody chose is removed');
  perform pg_temp.is(pg_temp.kept_pics('one', v_a), 'b 1', 'still the same picture');
  perform pg_temp.is(pg_temp.short(pg_temp.edit('many', jsonb_build_object('images', pg_temp.pics('dcba'), 'correct', '[2,3]'::jsonb))), 'saved', 'the pictures turned round');
  perform pg_temp.is(pg_temp.kept_pics('many', v_a), 'ca 0', '«а» and «в» in their new places');
  perform pg_temp.is(pg_temp.short(pg_temp.edit('mat', jsonb_build_object('images', pg_temp.pics('ba'), 'answers', '["п2","п1","лишний"]'::jsonb))), 'saved', 'pairs moved whole');
  perform pg_temp.is(pg_temp.kept('mat', v_a), '{1,0} 0', 'each picture is still with the other''s pair');
  perform pg_temp.is(public.quiz_guest_result(v_a, pg_temp.tok(1)) ->> 'percent', v_percent, 'the finished result is what it was');
  perform pg_temp.is(pg_temp.short(pg_temp.edit('ord', jsonb_build_object('images', pg_temp.pics('bac')))), 'ask key', 'another right order asks');
  perform pg_temp.edit('ord', jsonb_build_object('images', pg_temp.pics('bac')), true);
  perform pg_temp.is(pg_temp.kept_pics('ord', v_a), 'abc 0', 'the pupil''s order is what it was, wrong now');
end
$t$;

-- What members chose day by day goes along while the key is the same: the author is told of the most chosen wrong option.
do $t$
declare
  v_x uuid;
  r jsonb;
begin
  perform pg_temp.exam('Ошибаются');
  v_x := pg_temp.c('x')::uuid;
  insert into auth.users (id) select ('eeeeeeee-0000-0000-0000-00000000000' || g)::uuid from generate_series(1, 3) g on conflict do nothing;
  for g in 1..3 loop
    insert into public.container_members (container_id, user_id) values (v_x, ('eeeeeeee-0000-0000-0000-00000000000' || g)::uuid);
    perform pg_temp.as_user('eeeeeeee-0000-0000-0000-00000000000' || g);
    r := public.record_test_answers(jsonb_build_array(jsonb_build_object('client_event_id', 'constructor' || g, 'item_id', pg_temp.id('one'), 'rev', 1,
      'chosen', '[2]'::jsonb, 'kind', 'single', 'step', 'new', 'source', 'web', 'answered_at', now(), 'shown_order', '[2,0,1]'::jsonb, 'day', current_date)));
    perform pg_temp.is(r -> 'results' -> 0 ->> 'status', 'saved', 'a member answers «в»');
  end loop;
  perform pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001');
  perform pg_temp.is(public.container_doubts(v_x) -> 0 -> 'top_wrong', '[2]'::jsonb, 'most chose «в»');
  perform pg_temp.is(pg_temp.short(pg_temp.edit('one', '{"options":["в","б","а"]}')), 'saved', 'two wrong options swapped');
  perform pg_temp.is(public.container_doubts(v_x) -> 0 -> 'top_wrong', '[0]'::jsonb, 'it is still «в»');
  perform pg_temp.is((select distinct shown_order from public.test_answers where item_id = pg_temp.id('one')), '{0,2,1}'::smallint[], 'and it was shown first');
  -- another key: the old answers are of another rev and stay as they were given
  perform pg_temp.edit('one', '{"options":["б","в","а"],"correct":[0]}', true);
  perform pg_temp.is((select distinct chosen from public.test_answers where item_id = pg_temp.id('one')), '{0}'::smallint[], 'answers to an older key stay');
end
$t$;

-- 4. content_rev and two tabs.
do $t$
declare
  r jsonb;
  v_rev int;
begin
  perform pg_temp.exam('Две вкладки');
  perform pg_temp.is((pg_temp.row('one')).content_rev, 1, 'a new question');
  r := pg_temp.edit('one', '{"stem":"Первая вкладка"}', false, 1);
  perform pg_temp.is(concat_ws(' ', r ->> 'status', r ->> 'content_rev', r ->> 'rev_changed'), 'saved 2 false', 'the first tab');
  -- the second tab saw 1
  r := pg_temp.edit('one', '{"stem":"Вторая вкладка"}', false, 1);
  perform pg_temp.is(concat_ws(' ', r ->> 'status', r -> 'row' ->> 'stem', r -> 'row' ->> 'content_rev'), 'changed Первая вкладка 2', 'the second tab');
  perform pg_temp.is((pg_temp.row('one')).stem, 'Первая вкладка', 'nothing written over it');
  -- the first tab's answer was lost and it sends the same again
  r := pg_temp.edit('one', '{"stem":"Первая вкладка"}', false, 1);
  perform pg_temp.is(concat_ws(' ', r ->> 'status', r ->> 'content_rev', r -> 'row' ->> 'stem'), 'saved 2 Первая вкладка', 'a repeated call');
  perform pg_temp.ok(not pg_temp.edit('one', '{"stem":"Ещё"}', false, 2) ? 'row', 'the row comes only to a page that is behind');
  -- one tab removed an option, the other still marks it
  perform pg_temp.edit('one', '{"options":["а","б"]}', false, 3);
  perform pg_temp.is(pg_temp.edit('one', '{"correct":[2]}', false, 3) ->> 'status', 'changed', 'a patch that no longer fits');
  perform pg_temp.expect_error(format('select public.container_item_update(%L, %L, false, 4)', pg_temp.id('one'), '{"correct":[2]}'),
                               '22023', null, 'the same from a page that is not behind');
  perform pg_temp.expect_error(format('select public.container_item_update(%L, %L, false, 4)', pg_temp.id('one'), '{"stem":""}'), '22023', null, 'no words');
  perform pg_temp.expect_error(format('select public.container_item_update(%L, %L, false, 4)', pg_temp.id('one'), '{"options":["а","  "]}'), '22023', null, 'an empty option');
  perform pg_temp.is(pg_temp.edit('one', '{}', false, 4) ->> 'content_rev', '4', 'nothing to change');
  -- what a person did not write leaves it alone
  v_rev := (pg_temp.row('one')).content_rev;
  perform public.container_items_reorder(pg_temp.c('s')::uuid, (select array_agg(id order by position desc) from public.test_items where subject_id = pg_temp.c('s')::uuid));
  update public.test_items set flags = '{ai_key}' where id = pg_temp.id('one');
  perform pg_temp.is((pg_temp.row('one')).content_rev, v_rev, 'moved in the exam, marked by the AI');
  perform pg_temp.ok((pg_temp.row('one')).position = 8, 'it did move');
  -- the call of two parameters counts too: an old tab beside a new one is noticed
  perform public.container_item_update(pg_temp.id('one'), '{"points":3}');
  perform pg_temp.is(pg_temp.edit('one', '{"points":4}', false, v_rev) ->> 'status', 'changed', 'an old tab''s change is noticed');
  -- somebody else's
  perform pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002');
  perform pg_temp.expect_error(format('select public.container_item_update(%L, %L, true)', pg_temp.id('one'), '{"stem":"Чужой"}'), 'P0002', null, 'another author''s update');
  perform pg_temp.expect_error(format('select public.container_items_delete(%L, %L)', pg_temp.c('x'), array[pg_temp.id('one')]), 'P0002', 'container', 'another author''s delete');
  perform pg_temp.expect_error(format('select public.container_items_people(%L)', pg_temp.c('x')), 'P0002', 'container', 'another author''s people');
  perform pg_temp.as_user('');
  perform pg_temp.expect_error(format('select public.container_item_update(%L, %L, true)', pg_temp.id('one'), '{"stem":"Никто"}'), '28000', null, 'signed out');
  perform pg_temp.expect_error(format('select public.container_items_delete(%L, %L)', pg_temp.c('x'), array[pg_temp.id('one')]), '28000', null, 'signed out');
end
$t$;

-- 5. An attempt open while an old tab changes the questions (the call of two parameters asks nobody).
do $t$
declare
  v_a uuid;
  r jsonb;
begin
  perform pg_temp.exam('Открытая попытка');
  v_a := pg_temp.start(1);
  perform pg_temp.answer_all(1, v_a);
  perform pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001');
  perform public.container_item_update(pg_temp.id('one'), '{"kind":"short","options":[],"correct":[],"answers":["б"]}');
  perform public.container_item_update(pg_temp.id('many'), '{"options":["а","б"]}');
  perform public.container_item_update(pg_temp.id('gap'), '{"stem":"___, ___ и ___","answers":["Москва","Париж","Рим"]}');
  perform public.container_item_update(pg_temp.id('word'), '{"kind":"number","answers":["17"]}');
  delete from public.test_items where id = pg_temp.id('ess');
  -- the pupil's page still shows the old ones
  r := pg_temp.say(1, v_a, pg_temp.a('one', 'chosen', '[0]'), pg_temp.a('many', 'chosen', '[3]'), pg_temp.a('gap', 'texts', '["Москва", "Париж"]'),
                   pg_temp.a('ess', 'text', '"Ещё"'), pg_temp.a('num', 'text', '"98"'), pg_temp.a('word', 'text', '"хлор"'));
  perform pg_temp.is((r ->> 'saved')::int, 2, 'the answers that fit are saved');
  perform pg_temp.is((select string_agg((s ->> 'why') || ':' || (select substr(k, 4) from pg_temp.ctx where k like 'id:%' and v = s ->> 'item_id'), ' ' order by n)
                        from jsonb_array_elements(r -> 'skipped') with ordinality u(s, n)), 'changed:one changed:many changed:gap gone:ess', 'the others are named');
  perform pg_temp.is((select string_agg(coalesce(w.chosen::text, w.text), ' ' order by i.import_ref) from public.quiz_answers w join public.test_items i on i.id = w.item_id
                       where w.attempt_id = v_a and i.import_ref in ('one', 'many', 'gap', 'num')), E'Москва\nРим {0,2} 98 {1}', 'what was saved before stays');
  -- unticking on the old page does not take the answer to the new question away, taking an answer back does
  perform pg_temp.is(pg_temp.say(1, v_a, pg_temp.a('one', 'chosen', '[]')) -> 'skipped' -> 0 ->> 'why', 'changed', 'an empty choice for a short answer');
  perform pg_temp.is(pg_temp.say(1, v_a, pg_temp.a('one', 'chosen', '[1]') || '{"text":null}') -> 'skipped' -> 0 ->> 'why', 'changed', 'both fields, the present one empty');
  perform pg_temp.is(pg_temp.say(1, v_a, pg_temp.a('num', 'text', '""')), pg_temp.say(1, v_a, pg_temp.a('num', 'text', 'null')), 'an answer taken back');
  perform pg_temp.is(pg_temp.kept('num', v_a), null::text, 'is removed');
  perform pg_temp.is(pg_temp.kept('one', v_a), '{1} 0', 'the old choice is still there');
  -- a question that never was in the attempt, and what is no list of answers, are refused as before
  perform pg_temp.expect_error(format('select public.quiz_guest_answer(%L, %L, %L)', v_a, pg_temp.tok(1),
    '[{"item_id":"99999999-0000-4000-8000-000000000009","chosen":[0]}]'), '22023', 'item', 'a question of nobody');
  perform pg_temp.expect_error(format('select public.quiz_guest_answer(%L, %L, %L)', v_a, pg_temp.tok(1), '{}'), '22023', 'answers', 'no list');
  perform pg_temp.expect_error(format('select public.quiz_guest_answer(%L, %L, %L)', v_a, pg_temp.tok(2), jsonb_build_array(pg_temp.a('num', 'text', '"1"'))),
    'P0002', 'attempt', 'another pupil''s attempt');
  perform pg_temp.ok(public.quiz_guest_finish(v_a, pg_temp.tok(1)) ? 'percent', 'the attempt is handed in');
end
$t$;

-- a new page: the key is changed with a yes while a pupil writes, and the next answer is checked by it
do $t$
declare
  v_a uuid;
begin
  perform pg_temp.exam('Новый ключ');
  v_a := pg_temp.start(1);
  perform pg_temp.say(1, v_a, pg_temp.a('one', 'chosen', '[2]'));
  perform pg_temp.edit('one', '{"correct":[2]}', true);
  perform pg_temp.is(pg_temp.kept('one', v_a), '{2} 1', 'checked by the new key');
  perform pg_temp.ok(not pg_temp.say(1, v_a, pg_temp.a('one', 'chosen', '[1]')) ? 'skipped', 'and goes on answering');
  -- a link for members only: the same count, for a person with an account
  perform public.quiz_close((select id from public.quizzes where code = pg_temp.c('code')));
  insert into public.container_members (container_id, user_id) values (pg_temp.c('x')::uuid, 'cccccccc-0000-0000-0000-000000000003');
  perform pg_temp.put('code', public.quiz_create(pg_temp.c('x')::uuid, jsonb_build_object('title', 'Свои', 'subject_ids', jsonb_build_array(pg_temp.c('s')),
    'item_count', 8, 'members_only', true)) ->> 'code');
  perform pg_temp.as_user('cccccccc-0000-0000-0000-000000000003');
  perform public.quiz_start(pg_temp.c('code'), 'Своя');
  perform pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001');
  perform pg_temp.is(pg_temp.short(pg_temp.edit('one', '{"kind":"multiple"}', true)), 'closed kind', 'a member writes');
  perform pg_temp.is((public.container_items_people(pg_temp.c('x')::uuid) ->> 'writing')::int, 1, 'nobody writes by the closed link, the member does');
end
$t$;

-- 6. The drafts.
do $t$
declare
  v_x uuid;
  v_doc jsonb := '{"v":1,"title":"Т","theme":{"accent":"blue","background":{"kind":"plain"},"font":"onest","radius":"soft","density":"airy","answers":"list","buttons":"pill"},"layout":"one_by_one","blocks":[],"results":{"bands":[],"cta":null}}';
  v_drafts jsonb := '{"v":1,"parts":[{"id":"abcdefgh1","after":null,"block":{"type":"heading","text":""}}],"edits":{}}';
  r jsonb;
begin
  perform pg_temp.exam('Черновики');
  v_x := pg_temp.c('x')::uuid;
  perform pg_temp.expect_error(format('select public.test_doc_save(%L, null, 0, %L)', v_x, v_drafts), '22023', 'doc', 'drafts before the page');
  perform pg_temp.is((public.test_doc_save(v_x, v_doc, 0, v_drafts) ->> 'rev')::int, 1, 'the page and the drafts');
  perform pg_temp.is(public.test_doc_get(v_x) -> 'drafts', v_drafts, 'the drafts read back');
  r := public.test_doc_save(v_x, null, 1, '{"v":1,"parts":[]}');
  perform pg_temp.is(concat_ws(' ', r ->> 'rev', public.test_doc_get(v_x) -> 'doc' = v_doc), '2 t', 'the drafts alone: a new revision, the same page');
  perform pg_temp.is((public.test_doc_save(v_x, v_doc || '{"title":"Т2"}', 2, null) ->> 'rev')::int, 3, 'the page alone');
  perform pg_temp.is((public.test_doc_save(v_x, v_doc || '{"title":"Т3"}', 3) ->> 'rev')::int, 4, 'the call of three parameters');
  perform pg_temp.is(public.test_doc_get(v_x) -> 'drafts', '{"v":1,"parts":[]}'::jsonb, 'both leave the drafts');
  -- another tab
  perform pg_temp.expect_error(format('select public.test_doc_save(%L, null, 3, %L)', v_x, v_drafts), 'MC020', 'stale', 'drafts over an older page');
  perform pg_temp.expect_error(format('select public.test_doc_save(%L, null, null, %L)', v_x, v_drafts), 'MC020', 'stale', 'no revision');
  perform pg_temp.expect_error(format('select public.test_doc_save(%L, %L, 3, %L)', v_x, v_doc, v_drafts), 'MC020', 'stale', 'both over an older page');
  -- the limits; a refused page takes its drafts with it
  perform pg_temp.expect_error(format('select public.test_doc_save(%L, null, 4, %L)', v_x, '[]'), '22023', 'drafts', 'a list');
  perform pg_temp.expect_error(format('select public.test_doc_save(%L, null, 4, %L)', v_x, '{"v":2}'), '22023', 'drafts', 'another version');
  perform pg_temp.expect_error(format('select public.test_doc_save(%L, null, 4, %L)', v_x, '{"parts":[]}'), '22023', 'drafts', 'no version');
  perform pg_temp.expect_error(format('select public.test_doc_save(%L, null, 4, null)', v_x), '22023', 'doc', 'nothing to save');
  perform pg_temp.expect_error(format('select public.test_doc_save(%L, %L, 4, %L)', v_x, v_doc || '{"html":1}', v_drafts), '22023', 'version', 'a page the rules refuse');
  perform pg_temp.expect_error(format('select public.test_doc_save(%L, null, 4, %L)', v_x, jsonb_build_object('v', 1, 'x', repeat('я', 131072))), '22023', 'drafts_size', 'more than 256 KB');
  perform pg_temp.is(public.test_doc_get(v_x) -> 'drafts', '{"v":1,"parts":[]}'::jsonb, 'a refused save keeps what was there');
  perform pg_temp.is((public.test_doc_save(v_x, null, 4, jsonb_build_object('v', 1, 'x', repeat('я', 131060))) ->> 'rev')::int, 5, '256 KB');
  perform pg_temp.is((public.test_doc_save(v_x, null, 5, '{}') ->> 'rev')::int, 6, 'nothing unfinished any more');
  -- what a pupil gets of the page has none of it
  perform public.test_doc_save(v_x, v_doc || jsonb_build_object('blocks', jsonb_build_array(jsonb_build_object('type', 'question', 'id', 'question01',
    'item_id', pg_temp.id('one'), 'points', 1, 'required', false))), 6, '{"v":1,"parts":[],"edits":{"secret":"черновик автора"}}');
  perform pg_temp.put('code', public.quiz_create(v_x, '{"title":"Как в студии","design":true,"guests":true}') ->> 'code');
  r := public.quiz_guest_start(pg_temp.c('code'), 'Ученик 1', pg_temp.tok(1));
  perform pg_temp.ok(r -> 'design' ? 'blocks' and strpos(r::text, 'черновик автора') = 0 and strpos(r::text, 'drafts') = 0, 'the attempt carries no drafts');
end
$t$;
do $t$
declare
  v_user text;
  v_save text := format('select public.test_doc_save(%L, null, 7, %L)', pg_temp.c('x'), '{}');
  v_get text := format('select public.test_doc_get(%L)', pg_temp.c('x'));
begin
  -- a member, another author, a signed-out page, anon: neither the functions nor the table
  foreach v_user in array array['cccccccc-0000-0000-0000-000000000003', 'bbbbbbbb-0000-0000-0000-000000000002'] loop
    perform pg_temp.as_user(v_user);
    set local role authenticated;
    perform pg_temp.expect_error(v_get, 'P0002', 'container', 'the drafts read by ' || v_user);
    perform pg_temp.expect_error(v_save, 'P0002', 'container', 'the drafts written by ' || v_user);
    perform pg_temp.expect_error('select drafts from public.test_docs', '42501', null, 'the table read by ' || v_user);
    perform pg_temp.expect_error('select meldy_private.item_people(null, null, null)', '42501', null, 'a private function run by ' || v_user);
    reset role;
  end loop;
  perform pg_temp.as_user('');
  set local role authenticated;
  perform pg_temp.expect_error(v_get, '28000', null, 'signed out');
  perform pg_temp.expect_error(v_save, '28000', null, 'signed out');
  reset role;
  set local role anon;
  perform pg_temp.expect_error(v_get, '42501', null, 'anon reads');
  perform pg_temp.expect_error(v_save, '42501', null, 'anon writes');
  perform pg_temp.expect_error('select drafts from public.test_docs', '42501', null, 'anon reads the table');
  perform pg_temp.expect_error('select public.container_items_people(null)', '42501', null, 'anon counts people');
  perform pg_temp.expect_error('select public.container_items_delete(null, null)', '42501', null, 'anon deletes');
  perform pg_temp.expect_error('select public.container_item_update(null, null, true)', '42501', null, 'anon updates');
  reset role;
end
$t$;

-- 7. Deleting many, a repeated ref, the call of two parameters.
do $t$
declare
  v_a uuid;
  r jsonb;
begin
  perform pg_temp.exam('Удаление');
  v_a := pg_temp.start(1);
  perform pg_temp.say(1, v_a, pg_temp.a('one', 'chosen', '[1]'), pg_temp.a('many', 'chosen', '[0, 1]'));
  perform public.quiz_guest_finish(v_a, pg_temp.tok(1));
  r := public.container_items_delete(pg_temp.c('x')::uuid, array[pg_temp.id('one'), pg_temp.id('many'), '99999999-0000-4000-8000-000000000009'::uuid]);
  perform pg_temp.is(concat_ws(' ', r ->> 'status', jsonb_array_length(r -> 'items'), r -> 'items' -> 0 ->> 'answered'), 'ask 2 1', 'two of three asked about');
  perform pg_temp.ok((pg_temp.row('one')).id is not null and (pg_temp.row('many')).id is not null, 'all or nothing');
  r := public.container_items_delete(pg_temp.c('x')::uuid, array[pg_temp.id('one'), pg_temp.id('many'), '99999999-0000-4000-8000-000000000009'::uuid], true);
  perform pg_temp.is(concat_ws(' ', r ->> 'status', jsonb_array_length(r -> 'ids')), 'deleted 2', 'the two deleted');
  perform pg_temp.is(public.container_items_delete(pg_temp.c('x')::uuid, array[pg_temp.id('one')], true), '{"ids": [], "status": "deleted"}'::jsonb, 'deleted twice');
  perform pg_temp.expect_error(format('select public.container_items_delete(%L, %L)', pg_temp.c('x'), '{}'), '22023', 'items', 'nothing to delete');
  -- another exam's question is passed over
  perform pg_temp.put('other', pg_temp.id('ord')::text);
  perform pg_temp.exam('Другой');
  perform pg_temp.is(public.container_items_delete(pg_temp.c('x')::uuid, array[pg_temp.c('other')::uuid], true) -> 'ids', '[]'::jsonb, 'another exam''s question');
  perform pg_temp.ok(exists (select 1 from public.test_items where id = pg_temp.c('other')::uuid), 'is still there');

  -- the tab was closed between the question and the page: the same ref gives the same question
  r := public.container_items_add(pg_temp.c('s')::uuid, '[{"ref":"q:abcdefgh1","stem":"Раз","options":["а","б"],"correct":[]}]');
  perform pg_temp.is(public.container_items_add(pg_temp.c('s')::uuid, '[{"ref":"q:abcdefgh1","stem":"Раз","options":["а","б"],"correct":[]}]') -> 'items', r -> 'items', 'one question, not two');

  -- today's site: no question, no refusal, the same keys as before
  perform pg_temp.exam('Прежний сайт');
  v_a := pg_temp.start(2);
  perform pg_temp.answer_all(2, v_a);
  r := public.container_item_update(pg_temp.id('one'), '{"kind":"multiple","correct":[0,2]}');
  perform pg_temp.is((select string_agg(k, ',' order by k) from jsonb_object_keys(r) k), 'ai_key,doubts_resolved,id,points,rev,rev_changed', 'the keys of the old call');
  perform pg_temp.is((pg_temp.row('one')).kind, 'multiple', 'it saves while they write');
end
$t$;

select 'CONSTRUCTOR DRAFTS BEHAVIOUR PASSED';
rollback;
