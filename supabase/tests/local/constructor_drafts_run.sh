#!/usr/bin/env bash
# LOCAL ONLY; NEVER AGAINST THE LIVE PROJECT. Rehearsal of supabase/migrations/20261223120000_constructor_drafts.sql (the
# author's unfinished work, one rule for a change of a question that has people, answers that go with their lines) on a
# scratch PostgreSQL 16 cluster: the base in the live order (question_kinds_base.sh, then every later migration before
# this one) → which existing contracts and behaviours hold on it → the contract constructor_drafts.sql and
# constructor_drafts_behaviour.sql fail before → three tests sent and answered → the migration twice (the second changes
# nothing in the catalog; neither table is rewritten; the functions the live site calls are untouched; the tests sent
# before give the same questions, go on, and tell the same results) → the contract, the behaviour and the races
# (constructor_drafts_locks.sh) → every existing contract and behaviour that held still holds → the rollback twice (each
# replaced function byte for byte as its file wrote it, the catalog of the base) → the existing ones again → the
# migration with unfinished work saved, the rollback over it (the work stays, the page opens and saves as before), the
# migration again (the work is there) → the rollback once it is empty (the base's catalog) → the migration again (the
# same catalog as the first apply), the contract and the behaviour again. The last line is CONSTRUCTOR DRAFTS CHECKS
# PASSED and the exit code 0 only when every step is green.
# Env (optional): DRAFTS_PG_PORT (54478), DRAFTS_WORK (${TMPDIR:-/tmp}/meldy-drafts), PG_BIN (/usr/lib/postgresql/16/bin).
set -u -o pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
SB=$(cd "$HERE/../.." && pwd)
ROOT=$(cd "$SB/.." && pwd)
PORT=${DRAFTS_PG_PORT:-54478}
WORK=${DRAFTS_WORK:-${TMPDIR:-/tmp}/meldy-drafts}
PG_BIN=${PG_BIN:-/usr/lib/postgresql/16/bin}
export PGHOST=127.0.0.1 PGPORT=$PORT PGUSER=postgres
PSQL=(psql -X -q -At -v ON_ERROR_STOP=1)
DB=drafts
FAILS=0
OKS=0
ok() { printf '  ok    %s\n' "$1"; OKS=$((OKS + 1)); }
bad() { printf '  FAIL  %s\n' "$1"; FAILS=$((FAILS + 1)); }
is() { if [ "$1" = "$2" ]; then ok "$3"; else bad "$3: «$1», expected «$2»"; fi; }
as_pg() { if [ "$(id -u)" = 0 ]; then unshare --user --map-user=1000 --map-group=1000 bash -c "$1"; else bash -c "$1"; fi; }
mkdir -p "$WORK"
STARTED=0
if ! "$PG_BIN/pg_isready" -q -h 127.0.0.1 -p "$PORT"; then
  mkdir -p "$WORK/pg"
  if [ ! -f "$WORK/pg/data/PG_VERSION" ]; then
    as_pg "'$PG_BIN/initdb' -D '$WORK/pg/data' -U postgres -A trust -E UTF8 --locale=C.UTF-8 > '$WORK/pg/initdb.log' 2>&1" \
      || { echo "initdb failed: $WORK/pg/initdb.log"; exit 2; }
  fi
  as_pg "'$PG_BIN/pg_ctl' -D '$WORK/pg/data' -l '$WORK/pg/server.log' -o \"-p $PORT -c unix_socket_directories='' -c listen_addresses=127.0.0.1\" -w start" >/dev/null \
    || { echo "the cluster did not start: $WORK/pg/server.log"; exit 2; }
  STARTED=1
fi
stop_all() { if [ $STARTED = 1 ]; then as_pg "'$PG_BIN/pg_ctl' -D '$WORK/pg/data' -m fast -w stop" >/dev/null; fi; }
trap stop_all EXIT
q() { "${PSQL[@]}" -d $DB -c "$1"; }
# One request, one transaction, as supabase/migrate.py sends a file.
run() { "${PSQL[@]}" -1 -d $DB -f "$1" > "$WORK/last.log" 2>&1 || { echo "    $1 failed:"; grep -v NOTICE "$WORK/last.log" | head -6 | sed 's/^/    /'; return 1; }; }
step() { if run "$2"; then ok "$1"; else bad "$1"; fi; }
# A behaviour file passes when its own last line is printed. The shared cases are read by psql through \set lines.
VARS=$(printf '\\set names `cat %q`\n\\set looks `cat %q`\n\\set numbers `cat %q`\n\\set pages `cat %q`\n\\set grades `cat %q`\n' \
  "$ROOT/contracts/live/name_cases.json" "$ROOT/contracts/live/default_looks.json" "$ROOT/contracts/kinds/number_vectors.json" \
  "$ROOT/contracts/studio/test_doc_pages_cases.json" "$ROOT/contracts/kinds/grade_vectors.json")
# The marker is the last 'X PASSED' the file selects, or the line a file \echo-es (containers_behaviour.sql and others).
marker() { { grep -o "'[A-Z][A-Z0-9 _-]* PASSED'" "$1" | tr -d "'"; grep -o '^\\echo [A-Z][A-Z0-9 _-]* PASSED$' "$1" | sed 's/^\\echo //'; } | tail -1; }
passes() { local out m; m=$(marker "$1"); out=$({ echo "$VARS"; cat "$1"; } | "${PSQL[@]}" -d $DB 2>&1)
           if [ -n "$m" ] && echo "$out" | grep -q "$m"; then return 0; fi
           echo "$out" | grep -v NOTICE | grep -i -m3 'error\|failed' | sed 's/^/    /'; return 1; }
holds() { local out; out=$("${PSQL[@]}" -d $DB -f "$1" 2>&1) && ! echo "$out" | grep -Eq '"contract_ok" ?: ?false'; }
fingerprint() {
  q "select md5(concat_ws('|',
     (select string_agg(p.oid::regprocedure::text || pg_get_functiondef(p.oid) || coalesce(p.proacl::text, ''), '' order by p.oid::regprocedure::text)
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public', 'meldy_private', 'bot') and p.prokind in ('f', 'p')),
     (select string_agg(n.nspname || '.' || c.relname || ':' || c.relkind::text || ':' || c.relrowsecurity::text || ':' || coalesce(c.relacl::text, ''), ','
                        order by n.nspname, c.relname)
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname in ('public', 'meldy_private', 'bot') and c.relkind in ('r', 'p', 'i', 'v', 'S')),
     (select string_agg(table_schema || '.' || table_name || '.' || column_name || ' ' || data_type || ' ' || is_nullable || ' '
                        || coalesce(column_default, ''), ',' order by table_schema, table_name, column_name)
        from information_schema.columns where table_schema in ('public', 'meldy_private', 'bot')),
     (select string_agg(conrelid::regclass::text || '.' || conname || ' ' || pg_get_constraintdef(oid) || ' ' || convalidated::text, ',' order by conrelid::regclass::text, conname)
        from pg_constraint where connamespace in ('public'::regnamespace, 'meldy_private'::regnamespace, 'bot'::regnamespace)),
     (select string_agg(indexdef, ',' order by schemaname, tablename, indexname) from pg_indexes
       where schemaname in ('public', 'meldy_private', 'bot')),
     (select string_agg(t.tgrelid::regclass::text || '.' || t.tgname || ' ' || pg_get_triggerdef(t.oid), ',' order by t.tgrelid::regclass::text, t.tgname)
        from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
       where n.nspname in ('public', 'meldy_private', 'bot') and not t.tgisinternal),
     (select string_agg(schemaname || '.' || tablename || '.' || policyname || cmd || roles::text || coalesce(qual, '') || coalesce(with_check, ''), ','
                        order by schemaname, tablename, policyname)
        from pg_policies where schemaname in ('public', 'storage', 'bot'))))"
}

MIG=$SB/migrations/20261223120000_constructor_drafts.sql
DOWN=$SB/rollback/20261223120000_constructor_drafts_down.sql
CONTRACT=$SB/tests/constructor_drafts.sql
BEHAVIOUR=$HERE/constructor_drafts_behaviour.sql
# The functions this file replaces, and the file each comes back from (its newest body before this one).
REPLACED=("public.test_doc_get(uuid)|migrations/20261019100000_test_docs.sql"
          "meldy_private.quiz_answer_for(uuid, uuid, text, jsonb)|migrations/20261101090200_question_kinds_quiz.sql")
# What this file must not touch: what the live site calls, the guard of a question's rev, what chooses a link's questions.
KEPT=("public.container_item_update(uuid, jsonb)" "public.test_doc_save(uuid, jsonb, integer)" "public.container_items_add(uuid, jsonb)"
      "public.test_items_guard()" "meldy_private.quiz_pool(uuid, uuid[])" "meldy_private.quiz_doc_items(uuid)")
defs() { local f; for f in "$@"; do q "select md5(pg_get_functiondef('${f%%|*}'::regprocedure)) || coalesce((select proacl::text from pg_proc where oid = '${f%%|*}'::regprocedure), 'none')"; done; }
acl() { local f; for f in "$@"; do q "select coalesce(proacl::text, 'none') from pg_proc where oid = '${f%%|*}'::regprocedure"; done; }
# The body of `name`'s CREATE OR REPLACE in `file`, character for character (between «as $fn$» and «$fn$;»).
file_body() { awk -v head="create or replace function $1(" 'index($0, head) == 1 { on = 1; next } on && /^as \$fn\$$/ { body = 1; next } body && /^\$fn\$;$/ { exit } body { print }' "$2"; }
db_body() { q "select prosrc from pg_proc where oid = '$1'::regprocedure" | sed '/./,$!d'; }
bodies_are() {
  local f sig file ok=1
  for f in "${REPLACED[@]}"; do
    sig=${f%%|*}; file=${f##*|}
    [ "$(db_body "$sig")" = "$(file_body "${sig%%(*}" "$SB/$file")" ] || { echo "    $sig differs from $file"; ok=0; }
  done
  [ $ok = 1 ]
}
nodes() { q "select pg_relation_filenode('public.test_items') || ' ' || pg_relation_filenode('public.test_docs')"; }
all_hold() {  # <when>
  local n=0 f
  for f in "${OLD_CONTRACTS[@]}"; do if holds "$f"; then n=$((n + 1)); else bad "$1: the contract $(basename "$f")"; fi; done
  is $n ${#OLD_CONTRACTS[@]} "$1 every existing contract holds ($n)"
  n=0
  for f in "${OLD_BEHAVIOURS[@]}"; do if passes "$f" > "$WORK/why"; then n=$((n + 1)); else bad "$1: the behaviour $(basename "$f")"; cat "$WORK/why"; fi; done
  is $n ${#OLD_BEHAVIOURS[@]} "$1 every existing behaviour holds ($n)"
}
# An exam with a page, written by its author through the functions.
X=dddddddd-0000-4000-8000-0000000000e1
as_author() { "${PSQL[@]}" -d $DB -c "select set_config('request.jwt.claim.sub', 'dddddddd-0000-4000-8000-000000000004', false)" -c "set role authenticated" -c "$1" 2>&1 | tail -1; }
PAGE='{"v":1,"title":"Т","theme":{"accent":"blue","background":{"kind":"plain"},"font":"onest","radius":"soft","density":"airy","answers":"list","buttons":"pill"},"layout":"one_by_one","blocks":[],"results":{"bands":[],"cta":null}}'

# Tests sent before the migration, with what an author can have left in them: questions still in the palette's words («Новый
# вопрос», «Вариант 1», «ответ»), with and without a right answer; a link of one such question; a page of the studio.
# links: what a pupil who goes on, one who opens the link now and one who has handed in get, and what the author is told.
O=dddddddd-0000-4000-8000-000000000005
sent_links() { "${PSQL[@]}" -d $DB > "$WORK/last.log" 2>&1 <<SQL
begin;
insert into auth.users (id) values ('$O') on conflict do nothing;
select set_config('request.jwt.claim.sub', '$O', true);
do \$d\$
declare
  v_c uuid; v_s uuid; v_one uuid; v_code text; v_a uuid; v_tok text;
  v_page jsonb := '$PAGE';
begin
  v_c := (public.container_create('Отправленный тест', null, '[{"title":"Вопросы"},{"title":"Один вопрос"}]') ->> 'container_id')::uuid;
  select s.id into v_s from public.container_subjects s where s.container_id = v_c and s.title = 'Вопросы';
  select s.id into v_one from public.container_subjects s where s.container_id = v_c and s.title = 'Один вопрос';
  perform public.container_items_add(v_s, (select jsonb_agg(x || jsonb_build_object('ref', 'sent:' || n) order by n) from jsonb_array_elements('[
    {"stem":"Снег белый","options":["Верно","Неверно"],"correct":[0]},
    {"stem":"Новое утверждение","options":["Верно","Неверно"],"correct":[1],"keep_order":true},
    {"stem":"Новый вопрос","options":["Вариант 1","Вариант 2","Вариант 3","Вариант 4"],"correct":[2]},
    {"stem":"Новый вопрос","kind":"multiple","options":["Вариант 1","Вариант 2"],"correct":[0,1]},
    {"stem":"Новый вопрос","kind":"short","answers":["ответ"]},
    {"stem":"Новый вопрос","kind":"number","answers":["0"]},
    {"stem":"Новый вопрос","kind":"order","options":["Вариант 1","Вариант 2","Вариант 3"]},
    {"stem":"Новый вопрос","kind":"match","options":["Вариант 1","Вариант 2"],"answers":["ответ 1","ответ 2"]},
    {"stem":"Новый вопрос ___","kind":"cloze","answers":["ответ"]},
    {"stem":"Новый вопрос","kind":"essay"},
    {"stem":"Новый вопрос","options":["Вариант 1","Вариант 2"],"correct":[]}]') with ordinality u(x, n)));
  perform public.container_items_add(v_one, '[{"ref":"sent:one","stem":"Новое утверждение","options":["Верно","Неверно"],"correct":[0]}]');
  perform public.test_doc_save(v_c, v_page || jsonb_build_object('blocks', (select jsonb_agg(jsonb_build_object('type', 'question',
    'id', 'block' || lpad(i.position::text, 4, '0'), 'item_id', i.id, 'points', 1, 'required', false) order by i.position)
    from public.test_items i where i.subject_id = v_s)), 0);
  foreach v_code in array array[
    public.quiz_create(v_c, jsonb_build_object('title', '1', 'subject_ids', jsonb_build_array(v_s), 'item_count', 10, 'guests', true)) ->> 'code',
    public.quiz_create(v_c, jsonb_build_object('title', '2', 'subject_ids', jsonb_build_array(v_one), 'item_count', 1, 'guests', true)) ->> 'code',
    public.quiz_create(v_c, '{"title":"3","design":true,"guests":true}') ->> 'code'] loop
    for v_n in 1..2 loop  -- the first hands in, the second writes
      v_tok := 'tok000000001' || v_n || repeat('Z', 30);
      v_a := (public.quiz_guest_start(v_code, 'Ученик ' || v_n, v_tok) ->> 'attempt_id')::uuid;
      perform public.quiz_guest_answer(v_a, v_tok, (select jsonb_agg(jsonb_build_object('item_id', i.id, 'chosen', '[1]'::jsonb))
        from public.test_items i, public.quiz_attempts a where a.id = v_a and i.id = any (a.item_ids) and i.kind in ('single', 'multiple')));
      if v_n = 1 then perform public.quiz_guest_finish(v_a, v_tok); end if;
    end loop;
  end loop;
end
\$d\$;
commit;
SQL
}
links() { "${PSQL[@]}" -d $DB 2>&1 <<SQL
begin;
select 'goes on', q.title, r - 'server_now' from public.quizzes q, lateral public.quiz_guest_start(q.code, 'Ученик 2', 'tok0000000012' || repeat('Z', 30)) r
 where q.owner_id = '$O' order by q.title;
select 'cover', q.title, public.quiz_preview(q.code) - 'server_now' from public.quizzes q where q.owner_id = '$O' order by q.title;
select set_config('request.jwt.claim.sub', '$O', true) \g /dev/null
select 'results', q.title, public.quiz_results(q.id) - 'server_now' from public.quizzes q where q.owner_id = '$O' order by q.title;
select 'answers', a.id, public.quiz_attempt_answers(a.id) from public.quiz_attempts a join public.quizzes q on q.id = a.quiz_id where q.owner_id = '$O' order by a.id;
select 'marks', g from public.quiz_attempts a join public.quizzes q on q.id = a.quiz_id, lateral meldy_private.quiz_graded(null, a.id) g where q.owner_id = '$O' order by a.id, g.ord;
select 'opens', q.title, (select string_agg(i ->> 'id', ',' order by i ->> 'id') from jsonb_array_elements(r -> 'items') i)
  from public.quizzes q, lateral public.quiz_guest_start(q.code, 'Новый', 'tok0000000019' || repeat('Z', 30)) r where q.owner_id = '$O' order by q.title;
rollback;
SQL
}

# The base: the live order up to the file before this one.
if bash "$HERE/question_kinds_base.sh" $DB "$WORK" > "$WORK/base.out" 2>&1; then ok "$(tail -1 "$WORK/base.out")"
else bad "base"; tail -8 "$WORK/base.out" | sed 's/^/    /'; echo "CONSTRUCTOR DRAFTS CHECKS FAILED"; exit 1; fi
N=0
for f in $(cd "$SB/migrations" && ls 2026*.sql); do
  [[ "$f" > "20261031090000_live_wide_rounds.sql" && "$f" < "20261223120000" ]] || continue
  if run "$SB/migrations/$f"; then N=$((N + 1)); else bad "base: $f"; fi
done
ok "base: $N more migrations in the live order, up to the one before 20261223120000"
OLD_CONTRACTS=()
for f in "$SB"/tests/*.sql; do
  case "$(basename "$f")" in constructor_drafts*) continue ;; esac
  holds "$f" && OLD_CONTRACTS+=("$f")
done
OLD_BEHAVIOURS=()
for f in "$HERE"/*_behaviour.sql; do
  case "$(basename "$f")" in constructor_drafts*) continue ;; esac
  passes "$f" > /dev/null 2>&1 && OLD_BEHAVIOURS+=("$f")
done
ok "on the base: ${#OLD_CONTRACTS[@]} existing contracts and ${#OLD_BEHAVIOURS[@]} existing behaviours hold (each must still hold)"
for name in quizzes test_builder test_docs studio_pages question_kinds question_kinds_quiz item_points ai_key_flag quiz_protection quiz_stats quiz_telegram \
            live_challenge live_duel live_mixed; do
  printf '%s\n' "${OLD_CONTRACTS[@]}" | grep -q "/$name.sql$" && printf '%s\n' "${OLD_BEHAVIOURS[@]}" | grep -q "/${name}_behaviour.sql$" \
    && ok "among them the contract and the behaviour of $name" || bad "$name does not hold on the base"
done

FBEFORE=$(fingerprint)
DBEFORE=$(defs "${REPLACED[@]}")
ABEFORE=$(acl "${REPLACED[@]}")
KBEFORE=$(defs "${KEPT[@]}")
NODES=$(nodes)
bodies_are && ok "on the base each of the two replaced functions is its file's body" || bad "the base's functions are not the files' bodies"
if holds "$CONTRACT" > /dev/null 2>&1; then bad "constructor_drafts.sql passes before the migration (it tests nothing)"; else ok "constructor_drafts.sql fails before the migration"; fi
if passes "$BEHAVIOUR" > /dev/null 2>&1; then bad "constructor_drafts_behaviour passes before the migration (it tests nothing)"
else ok "constructor_drafts_behaviour fails before the migration"; fi
if sent_links; then ok "three tests sent and answered before the migration"; else bad "three tests sent"; grep -v NOTICE "$WORK/last.log" | head -4; fi
links > "$WORK/links.before"
is "$(grep -c '^opens' "$WORK/links.before") $(grep -c ERROR "$WORK/links.before")" "3 0" "each of them opens"
step "migration, first apply" "$MIG"
FMIG=$(fingerprint)
[ "$FMIG" != "$FBEFORE" ] && ok "the migration changed the catalog" || bad "the migration changed nothing"
step "migration, second apply (re-runnable)" "$MIG"
is "$(fingerprint)" "$FMIG" "a second apply changes nothing in the catalog"
is "$(acl "${REPLACED[@]}")" "$ABEFORE" "the replaced functions keep their grants"
is "$(defs "${KEPT[@]}")" "$KBEFORE" "what the live site calls is untouched, grants and all"
is "$(nodes)" "$NODES" "neither table is rewritten"
links > "$WORK/links.after"
if cmp -s "$WORK/links.before" "$WORK/links.after"; then ok "the tests sent before give the same questions, go on, and tell the same results"
else bad "a test sent before the migration changed"; diff "$WORK/links.before" "$WORK/links.after" | cut -c1-200 | head -6; fi
q "delete from public.containers where owner_id = '$O'; delete from auth.users where id = '$O'" > /dev/null
step "contract: constructor_drafts.sql" "$CONTRACT"
if passes "$BEHAVIOUR"; then ok "behaviour: constructor_drafts_behaviour.sql"; else bad "behaviour: constructor_drafts_behaviour.sql"; fi
if bash "$HERE/constructor_drafts_locks.sh" $DB "$WORK/locks" > "$WORK/locks.out" 2>&1; then OKS=$((OKS + $(grep -c '^  ok' "$WORK/locks.out")))
else FAILS=$((FAILS + 1)); fi
cat "$WORK/locks.out"
all_hold "after the migration"
step "rollback, first run" "$DOWN"
step "rollback, second run (re-runnable)" "$DOWN"
is "$(defs "${REPLACED[@]}")" "$DBEFORE" "the rollback restores the two functions byte for byte, with their grants"
bodies_are && ok "after the rollback each body is its file's, character for character" || bad "after the rollback a body differs from its file"
is "$(fingerprint)" "$FBEFORE" "the rollback restores the catalog before the migration"
if holds "$CONTRACT" > /dev/null 2>&1; then bad "constructor_drafts.sql passes after the rollback"; else ok "constructor_drafts.sql fails after the rollback"; fi
if passes "$BEHAVIOUR" > /dev/null 2>&1; then bad "constructor_drafts_behaviour passes after the rollback"; else ok "constructor_drafts_behaviour fails after the rollback"; fi
all_hold "after the rollback"

# A rollback over unfinished work: it stays, unread, and comes back with the migration.
step "migration again (before unfinished work)" "$MIG"
q "insert into auth.users (id) values ('dddddddd-0000-4000-8000-000000000004') on conflict do nothing;
   insert into public.containers (id, owner_id, title) values ('$X', 'dddddddd-0000-4000-8000-000000000004', 'Недописанное')" > /dev/null
is "$(as_author "select public.test_doc_save('$X', '$PAGE', 0, '{\"v\":1,\"parts\":[{\"id\":\"a\"}]}') ->> 'rev'")" 1 "a page with unfinished work saved"
step "the rollback over it" "$DOWN"
is "$(q "select drafts from public.test_docs where container_id = '$X'")" '{"v": 1, "parts": [{"id": "a"}]}' "the unfinished work stays"
is "$(as_author "select public.test_doc_get('$X') ? 'drafts'")" f "the page opens as before"
is "$(as_author "select public.test_doc_save('$X', '$PAGE', 1) ->> 'rev'")" 2 "and saves as before"
step "the migration over it" "$MIG"
is "$(as_author "select public.test_doc_get('$X') -> 'drafts'")" '{"v": 1, "parts": [{"id": "a"}]}' "the unfinished work is back"
is "$(fingerprint)" "$FMIG" "the same catalog as the first apply"
q "delete from public.containers where id = '$X'; delete from auth.users where id = 'dddddddd-0000-4000-8000-000000000004'" > /dev/null
step "rollback once nothing is unfinished" "$DOWN"
is "$(fingerprint)" "$FBEFORE" "then the catalog is the base's again"

step "migration again" "$MIG"
is "$(fingerprint)" "$FMIG" "applied again: the same catalog as the first apply"
step "contract again" "$CONTRACT"
if passes "$BEHAVIOUR"; then ok "behaviour again"; else bad "behaviour again"; fi

echo
if [ $FAILS = 0 ]; then echo "$OKS checks green"; echo "CONSTRUCTOR DRAFTS CHECKS PASSED"; exit 0; fi
echo "$FAILS failed, $OKS green"; echo "CONSTRUCTOR DRAFTS CHECKS FAILED"; exit 1
