#!/usr/bin/env bash
# LOCAL ONLY; NEVER AGAINST THE LIVE PROJECT. Two people at once on 20261223120000_constructor_drafts.sql: the author
# changes a question while a pupil begins or answers. For each pair the first one does its work and holds the
# transaction for a second; the second one starts meanwhile, must wait, and must then see what the first one did:
#   start, then edit      the attempt is counted: the change of the options is closed
#   edit, then start      the attempt shows the new options
#   edit, then answer     an answer to the option that was removed is left out, not stored against another one
#   answer, then edit     the answer is counted: its option is not removed
#   start, then delete    the question is not deleted
#   edit, then edit       two tabs that saw the same question: one is saved, the other hears of it
#   save, then save       two tabs that write their drafts over the same revision: one is saved, one is stale
#   key, then delete      one tab is in the middle of a new right answer (it holds the question and goes for the exam's
#                         row by a foreign key) while another deletes the question: the answer is saved, then it is deleted
# Then a crowd: four pupils answer all the questions 200 times, each in its own order, while the author 200 times changes
# words and keys, tries to move and remove options and reads who writes. Green when nobody met a deadlock and every saved
# answer names an option of its question.
# Usage: constructor_drafts_locks.sh <database> <work dir>   (PGHOST / PGPORT / PGUSER from the environment)
set -u -o pipefail
DB=$1
WORK=$2
mkdir -p "$WORK"
PSQL=(psql -X -q -At -d "$DB")
A=c0d50000-0000-4000-8000-0000000000aa
FAILS=0
ok() { printf '  ok    locks: %s\n' "$1"; }
bad() { printf '  FAIL  locks: %s: %s\n' "$1" "$2"; FAILS=$((FAILS + 1)); }

"${PSQL[@]}" -v ON_ERROR_STOP=1 >/dev/null <<SQL || { echo "  FAIL  locks: setup"; exit 1; }
insert into auth.users (id) values ('$A') on conflict do nothing;
create table public.cdl (k text primary key, v text);
grant select on public.cdl to authenticated, anon;
SQL

# A new exam of A with six questions of three options (б is right) and an open quiz of them, its ids in public.cdl.
# <idle>: a guest has begun and left it two hours ago (nobody writes now).
setup() {
  "${PSQL[@]}" -v ON_ERROR_STOP=1 >/dev/null <<SQL
begin;
select set_config('request.jwt.claim.sub', '$A', true);
do \$d\$
declare v_c uuid; v_s uuid; v_code text; v_a uuid;
begin
  v_c := (public.container_create('Гонка', null, '[{"title":"Вопросы"}]') ->> 'container_id')::uuid;
  select id into v_s from public.container_subjects where container_id = v_c;
  perform public.container_items_add(v_s, (select jsonb_agg(jsonb_build_object('ref', 'q:' || n, 'kind', 'single', 'stem', 'Вопрос ' || n,
    'options', '["а","б","в"]'::jsonb, 'correct', '[1]'::jsonb)) from generate_series(1, 6) n));
  v_code := public.quiz_create(v_c, jsonb_build_object('title', 'Гонка', 'subject_ids', jsonb_build_array(v_s), 'item_count', 6, 'guests', true)) ->> 'code';
  perform public.test_doc_save(v_c, '{"v":1,"title":"Т","theme":{"accent":"blue","background":{"kind":"plain"},"font":"onest","radius":"soft","density":"airy","answers":"list","buttons":"pill"},"layout":"one_by_one","blocks":[],"results":{"bands":[],"cta":null}}', 0);
  delete from public.cdl;
  insert into public.cdl select 'q' || position, id::text from public.test_items where container_id = v_c;
  insert into public.cdl values ('c', v_c::text), ('code', v_code);
  if '$1' = 'idle' then
    v_a := (public.quiz_guest_start(v_code, 'Ученик 1', 'tok0000000001' || repeat('Z', 30)) ->> 'attempt_id')::uuid;
    update public.quiz_attempts set started_at = now() - interval '2 hours' where id = v_a;
    insert into public.cdl values ('a', v_a::text);
  end if;
end
\$d\$;
commit;
SQL
}
GET="select (select v from public.cdl where k = 'c') as c, (select v from public.cdl where k = 'code') as code, (select v from public.cdl where k = 'a') as a, (select v from public.cdl where k = 'q1') as q \\gset"
AUTHOR="select set_config('request.jwt.claim.sub', '$A', true) \\g /dev/null
set local role authenticated;"
TOK="'tok0000000001' || repeat('Z', 30)"
START="select 'began ' || (r -> 'items' -> 0 is not null) || ' ' || coalesce((select jsonb_array_length(i -> 'options')::text from jsonb_array_elements(r -> 'items') i where i ->> 'id' = :'q'), 'gone') from public.quiz_guest_start(:'code', 'Ученик 1', $TOK) r;"
ANSWER="select coalesce('left out ' || (r -> 'skipped' -> 0 ->> 'why'), 'saved ' || (r ->> 'saved')) from public.quiz_guest_answer(:'a', $TOK, jsonb_build_array(jsonb_build_object('item_id', :'q', 'chosen', '[2]'::jsonb))) r;"
edit() { echo "$AUTHOR
select concat_ws(' ', r ->> 'status', r ->> 'what') from public.container_item_update(:'q', '$1', true, 1) r;"; }
DELETE="$AUTHOR
select concat_ws(' ', r ->> 'status', r ->> 'what') from public.container_items_delete(:'c', array[:'q'::uuid], true) r;"
# The same in two calls with time between them, so that the other tab is certainly in the middle of it.
KEY="$AUTHOR
select r ->> 'status' from public.container_item_update(:'q', '{\"stem\":\"Слова\"}', true) r;
select pg_sleep(1) \\g /dev/null
select r ->> 'status' from public.container_item_update(:'q', '{\"correct\":[0]}', true) r;"
DRAFTS="$AUTHOR
select 'rev ' || (public.test_doc_save(:'c', null, 1, '{\"v\":1,\"parts\":[]}') ->> 'rev');"

pair() {  # <what> <setup> <first> <second> <first says> <second says>
  setup "$2" || { bad "$1" "setup"; return; }
  "${PSQL[@]}" > "$WORK/t1" 2>&1 <<SQL &
$GET
begin;
$3
select pg_sleep(1) \g /dev/null
commit;
SQL
  local t1=$! began
  sleep 0.4
  began=$(date +%s%N)
  "${PSQL[@]}" > "$WORK/t2" 2>&1 <<SQL
$GET
begin;
$4
commit;
SQL
  local waited=$((($(date +%s%N) - began) / 1000000))
  wait $t1
  if [ "$(cat "$WORK/t1")" = "$5" ] && grep -q "$6" "$WORK/t2" && [ $waited -gt 300 ]; then ok "$1 — ${5//$'\n'/, }; waited, then: $6"
  else bad "$1" "first «$(head -2 "$WORK/t1" | tr '\n' ' ')», second «$(head -2 "$WORK/t2" | tr '\n' ' ')» after $waited ms"; fi
}
NO_V='{"options":["а","б"]}'
pair 'start, then edit'   ''   "$START"         "$(edit "$NO_V")" 'began true 3'  'closed removed'
pair 'edit, then start'   ''   "$(edit "$NO_V")" "$START"         'saved'         'began true 2'
pair 'edit, then answer'  idle "$(edit "$NO_V")" "$ANSWER"        'saved'         'left out changed'
pair 'answer, then edit'  idle "$ANSWER"        "$(edit "$NO_V")" 'saved 1'       'closed removed'
pair 'start, then delete' ''   "$START"         "$DELETE"         'began true 3'  'closed delete'
pair 'edit, then edit'    ''   "$(edit '{"stem":"Первая"}')" "$(edit '{"stem":"Вторая"}')" 'saved' 'changed'
pair 'save, then save'    ''   "$DRAFTS"        "$DRAFTS"         'rev 2'         'ERROR:  stale'
pair 'key, then delete'   ''   "$KEY"           "$DELETE"         $'saved\nsaved' 'deleted'

# The crowd: one session each, every call its own transaction.
setup ''
pupil() {
  {
    echo "$GET"
    echo "select public.quiz_guest_start(:'code', 'Ученик $1', 'tok000000001$1' || repeat('Z', 30)) ->> 'attempt_id' as a \gset"
    echo "insert into public.cdl values ('p$1', :'a');"
    for _ in $(seq 200); do
      echo "select 'done' from public.quiz_guest_answer(:'a', 'tok000000001$1' || repeat('Z', 30), (select jsonb_agg(jsonb_build_object(
        'item_id', v, 'chosen', jsonb_build_array((random() * 2)::int)) order by random()) from public.cdl where k ~ '^q'));"
    done
  } | "${PSQL[@]}"
}
PATCHES=('{"stem":"Другие слова N"}' '{"correct":[0]}' '{"correct":[2]}' '{"options":["в","а","б"]}' '{"options":["а","б"],"correct":[0]}')
author() {
  # Not before all four have begun: the options are open until then.
  until [ "$("${PSQL[@]}" -c "select count(*) from public.cdl where k ~ '^p'")" = 4 ]; do sleep 0.05; done
  {
    echo "select set_config('request.jwt.claim.sub', '$A', false) \g /dev/null"
    echo "$GET"
    for n in $(seq 200); do
      echo "select 'done ' || (r ->> 'status') from public.container_item_update((select v from public.cdl where k = 'q$((n % 6 + 1))')::uuid,
        '${PATCHES[$((n % 5))]/N/$n}', true, null) r;"
      [ $((n % 10)) = 0 ] && echo "select 'people' from public.container_items_people(:'c');"
    done
  } | "${PSQL[@]}"
}
PIDS=()
for p in 1 2 3 4; do pupil $p > "$WORK/p$p" 2>&1 & PIDS+=($!); done
author > "$WORK/author" 2>&1 & PIDS+=($!)
wait "${PIDS[@]}"
SAID="$(cat "$WORK"/p[1-4] | grep -c '^done') calls of the pupils, the author's changes $(grep -c '^done saved' "$WORK/author") saved and $(grep -c '^done closed' "$WORK/author") closed"
if grep -hq 'ERROR' "$WORK"/p[1-4] "$WORK/author"; then bad 'a crowd' "$(grep -h -m1 ERROR "$WORK"/p[1-4] "$WORK/author"); $SAID"
elif [ "$SAID" = "800 calls of the pupils, the author's changes 120 saved and 80 closed" ]; then ok "a crowd: $SAID, no deadlock"
else bad 'a crowd' "$SAID"; fi
UNFIT=$("${PSQL[@]}" -c "select count(*) from public.quiz_answers w join public.test_items i on i.id = w.item_id
  where i.container_id = (select v from public.cdl where k = 'c')::uuid and (w.chosen[1] not between 0 and jsonb_array_length(i.options) - 1)")
[ "$UNFIT" = 0 ] && ok 'every saved answer names an option of its question' || bad 'the answers after the crowd' "$UNFIT name no option"

"${PSQL[@]}" >/dev/null -c "delete from public.containers where owner_id = '$A'" -c "drop table public.cdl" -c "delete from auth.users where id = '$A'"
[ $FAILS = 0 ]
