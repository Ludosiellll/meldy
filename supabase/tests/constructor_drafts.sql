-- Run once after migration 20261223120000_constructor_drafts.sql: the read-only check of that apply. A DO block that
-- raises nothing when every check holds (supabase/migrate.py); it raises the name of the first one that does not. Catalog
-- only, plus calls of the pure functions of the rule on words made here: nothing of the database is read or written.
-- Checks: public.test_docs.drafts (jsonb, not null, {}, an object of at most 262144 bytes) with no client right on the
-- table, read by test_doc_get and test_doc_save and by no other function; public.test_items.content_rev (integer, not
-- null, 1) grown by the trigger test_items_content_rev; the four doors of the author (container_item_update with p_yes,
-- container_items_delete, container_items_people, test_doc_save with p_drafts) SECURITY DEFINER with an empty
-- search_path, for authenticated and not for anon; the functions of two and three parameters still there beside them, and
-- no default that would let a call of the live site mean either; the functions of the rule private; the rule tells lines
-- that moved from lines that changed, by their words and by their pictures; quiz_answer_for names what it left out.
-- The behaviour is rehearsed locally: supabase/tests/local/constructor_drafts_run.sh.
DO $check$
DECLARE
  v_fn text;
  v_role text;
  v_case record;
  v_answer text;
BEGIN
  -- 1. The columns.
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns c
                  WHERE c.table_schema = 'public' AND c.table_name = 'test_docs' AND c.column_name = 'drafts'
                    AND c.data_type = 'jsonb' AND c.is_nullable = 'NO' AND c.column_default = '''{}''::jsonb') THEN
    RAISE EXCEPTION 'test_docs_drafts_column';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint k
                  WHERE k.conrelid = 'public.test_docs'::regclass AND k.conname = 'test_docs_drafts_check' AND k.convalidated
                    AND pg_catalog.pg_get_constraintdef(k.oid) LIKE '%jsonb_typeof(drafts) = ''object''%'
                    AND pg_catalog.pg_get_constraintdef(k.oid) LIKE '%octet_length((drafts)::text) <= 262144%') THEN
    RAISE EXCEPTION 'test_docs_drafts_check';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns c
                  WHERE c.table_schema = 'public' AND c.table_name = 'test_items' AND c.column_name = 'content_rev'
                    AND c.data_type = 'integer' AND c.is_nullable = 'NO' AND c.column_default = '1') THEN
    RAISE EXCEPTION 'test_items_content_rev_column';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_trigger t
                  WHERE t.tgrelid = 'public.test_items'::regclass AND t.tgname = 'test_items_content_rev' AND t.tgenabled = 'O'
                    AND t.tgfoid = pg_catalog.to_regprocedure('meldy_private.bump_content_rev()')
                    AND pg_catalog.pg_get_triggerdef(t.oid) LIKE '%BEFORE UPDATE%new.explanation%new.points%'
                    AND pg_catalog.pg_get_triggerdef(t.oid) NOT LIKE '%new.position%') THEN
    RAISE EXCEPTION 'test_items_content_rev_trigger';
  END IF;

  -- 2. The doors of the author; the ones the live site calls beside them.
  FOREACH v_fn IN ARRAY ARRAY['public.container_item_update(uuid,jsonb,boolean,integer)', 'public.container_items_delete(uuid,uuid[],boolean)',
                              'public.container_items_people(uuid)', 'public.test_doc_save(uuid,jsonb,integer,jsonb)', 'public.test_doc_get(uuid)',
                              'public.container_item_update(uuid,jsonb)', 'public.test_doc_save(uuid,jsonb,integer)'] LOOP
    IF pg_catalog.to_regprocedure(v_fn) IS NULL THEN
      RAISE EXCEPTION 'function_missing: %', v_fn;
    END IF;
    IF NOT (SELECT p.prosecdef FROM pg_catalog.pg_proc p WHERE p.oid = v_fn::regprocedure)
       OR NOT coalesce((SELECT p.proconfig @> ARRAY['search_path=""'] FROM pg_catalog.pg_proc p WHERE p.oid = v_fn::regprocedure), false) THEN
      RAISE EXCEPTION 'definer_search_path: %', v_fn;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles r WHERE r.rolname = 'authenticated')
       AND NOT pg_catalog.has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'granted_to_authenticated: %', v_fn;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles r WHERE r.rolname = 'anon')
       AND pg_catalog.has_function_privilege('anon', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'not_anon: %', v_fn;
    END IF;
  END LOOP;
  -- With a default for p_yes or p_drafts a call of the live site would fit two functions, and PostgREST would refuse it.
  IF (SELECT p.pronargdefaults FROM pg_catalog.pg_proc p WHERE p.oid = 'public.container_item_update(uuid,jsonb,boolean,integer)'::regprocedure) <> 1
     OR (SELECT p.pronargdefaults FROM pg_catalog.pg_proc p WHERE p.oid = 'public.test_doc_save(uuid,jsonb,integer,jsonb)'::regprocedure) <> 0 THEN
    RAISE EXCEPTION 'old_calls_are_not_ambiguous';
  END IF;

  -- 3. What is private, and who reads the drafts.
  FOREACH v_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    CONTINUE WHEN NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles r WHERE r.rolname = v_role);
    FOREACH v_fn IN ARRAY ARRAY['meldy_private.bump_content_rev()', 'meldy_private.quiz_others(uuid,uuid)', 'meldy_private.item_people(uuid,uuid,integer)',
                                'meldy_private.quizzes_hold(uuid)', 'meldy_private.lines_map(text[],text[],text[],text[])',
                                'meldy_private.item_lines(public.test_items)',
                                'meldy_private.item_change(public.test_items,public.test_items)',
                                'meldy_private.item_change_held(public.test_items,public.test_items,boolean)',
                                'meldy_private.answers_follow(public.test_items,public.test_items)',
                                'meldy_private.quiz_answer_foreign(text,jsonb)', 'meldy_private.quiz_answer_for(uuid,uuid,text,jsonb)'] LOOP
      IF pg_catalog.to_regprocedure(v_fn) IS NULL THEN
        RAISE EXCEPTION 'function_missing: %', v_fn;
      END IF;
      IF pg_catalog.has_function_privilege(v_role, v_fn, 'EXECUTE') THEN
        RAISE EXCEPTION 'private: % runs %', v_role, v_fn;
      END IF;
    END LOOP;
    IF pg_catalog.has_any_column_privilege(v_role, 'public.test_docs', 'SELECT, INSERT, UPDATE')
       OR pg_catalog.has_table_privilege(v_role, 'public.test_docs', 'SELECT, INSERT, UPDATE, DELETE') THEN
      RAISE EXCEPTION 'test_docs_no_client_right: %', v_role;
    END IF;
  END LOOP;
  SELECT pg_catalog.string_agg(DISTINCT p.proname, ', ') INTO v_answer
    FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname IN ('public', 'meldy_private', 'bot') AND p.prosrc ~ '\mdrafts\M' AND p.proname NOT IN ('test_doc_get', 'test_doc_save');
  IF v_answer IS NOT NULL THEN
    RAISE EXCEPTION 'drafts_read_by: %', v_answer;
  END IF;

  -- 4. The rule tells a line that moved from a line that changed.
  FOR v_case IN SELECT * FROM (VALUES
      ('{а,б,в}', '{в,б,а}', '{}', '{}', '{2,1,0}'), ('{а,б,в}', '{а,бэ,в}', '{}', '{}', '{0,1,2}'),
      ('{а,б,в}', '{а,в}', '{}', '{}', '{0,NULL,1}'), ('{а,б}', '{в,а,б}', '{}', '{}', '{1,2}'),
      ('{Co,CO}', '{CO,Co}', '{}', '{}', '{1,0}'), ('{а,б,в,г}', '{бэ,в,г}', '{}', '{}', NULL),
      ('{NULL,NULL,NULL}', '{NULL,NULL}', '{a,b,c}', '{b,c}', '{NULL,0,1}'), ('{см,см}', '{см,см}', '{a,b}', '{b,a}', '{1,0}'),
      ('{вход,выход}', '{вход,выход}', '{a,b}', '{b,a}', '{0,1}')) AS t(was, now, was_pictures, now_pictures, want) LOOP
    IF meldy_private.lines_map(v_case.was::text[], v_case.now::text[], v_case.was_pictures::text[], v_case.now_pictures::text[])
       IS DISTINCT FROM v_case.want::smallint[] THEN
      RAISE EXCEPTION 'lines_map: % to %, % to %', v_case.was, v_case.now, v_case.was_pictures, v_case.now_pictures;
    END IF;
  END LOOP;
  IF (SELECT pg_catalog.array_to_string(l.o_words, ';', '-') || ' ' || pg_catalog.array_to_string(l.o_pictures, ';', '-')
        FROM meldy_private.item_lines(pg_catalog.jsonb_populate_record(NULL::public.test_items,
               '{"options": ["Рисунок А", "вход", "Рисунок В"], "images": {"stem": [], "options": [["a"], ["b"], []]}}'::jsonb)) l)
     IS DISTINCT FROM '-;вход;Рисунок В ["a"];["b"];-' THEN
    RAISE EXCEPTION 'item_lines: a line that is only a picture has no words';
  END IF;

  -- 5. The pupil's answers.
  FOR v_case IN SELECT * FROM (VALUES
      ('short', '{"chosen": [0]}', true), ('short', '{"chosen": [0], "text": null}', true), ('single', '{"text": null}', true),
      ('short', '{"text": null}', false), ('single', '{"chosen": []}', false), ('cloze', '{"text": "а"}', true),
      ('cloze', '{"texts": ["а"], "text": null}', false), ('single', '{}', false)) AS t(kind, answer, want) LOOP
    IF meldy_private.quiz_answer_foreign(v_case.kind, v_case.answer::jsonb) IS DISTINCT FROM v_case.want THEN
      RAISE EXCEPTION 'quiz_answer_foreign: % %', v_case.kind, v_case.answer;
    END IF;
  END LOOP;
  v_answer := pg_catalog.pg_get_functiondef('meldy_private.quiz_answer_for(uuid,uuid,text,jsonb)'::regprocedure);
  IF pg_catalog.strpos(v_answer, 'jsonb_build_object(''skipped'', v_skipped)') = 0 OR pg_catalog.strpos(v_answer, 'for key share') = 0 THEN
    RAISE EXCEPTION 'answers_are_skipped_not_refused';
  END IF;
END
$check$;
