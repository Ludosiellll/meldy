-- Run once after migration 20261223090000_live_round_kind.sql: the read-only check of that apply (run the other
-- live_*.sql too). A DO block that raises nothing when every check holds (supabase/migrate.py); it raises the name of
-- the first one that does not. Catalog only.
-- Checks: live_games.round_kind (not null, default 'mix') and its check (the five values; one other than 'mix' only in a
-- game with movement rounds); live_create takes settings.round_kind (22023 round_kind) and writes it; the host's settings
-- name it only when it is not 'mix', and no other function of the game's reads it (the close, the points and the players'
-- state are the same for every kind); mode keeps its two values. The behaviour is rehearsed locally:
-- supabase/tests/local/live_game_run.sh (live_round_kind_behaviour.sql).
DO $check$
DECLARE
  v_src text;
  v_def text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns c
                  WHERE c.table_schema = 'public' AND c.table_name = 'live_games' AND c.column_name = 'round_kind'
                    AND c.data_type = 'text' AND c.is_nullable = 'NO' AND c.column_default = '''mix''::text') THEN
    RAISE EXCEPTION 'round_kind_column';
  END IF;
  SELECT pg_catalog.pg_get_constraintdef(k.oid) INTO v_def FROM pg_catalog.pg_constraint k
   WHERE k.conrelid = 'public.live_games'::regclass AND k.conname = 'live_games_round_kind_check';
  IF v_def IS NULL OR v_def NOT LIKE '%''mix''%''stand''%''chase''%''track''%''snow''%' OR v_def NOT LIKE '%stand_every > 0%'
     OR v_def NOT LIKE '%mode = ''stand''%' THEN
    RAISE EXCEPTION 'round_kind_check';
  END IF;
  SELECT p.prosrc INTO v_src FROM pg_catalog.pg_proc p WHERE p.oid = 'public.live_create(jsonb,jsonb)'::regprocedure;
  IF pg_catalog.strpos(v_src, 'perform meldy_private.live_fail(''22023'', ''round_kind'');') = 0
     OR pg_catalog.strpos(v_src, '(v_settings ->> ''round_kind'') not in (''mix'', ''stand'', ''chase'', ''track'', ''snow'')') = 0
     OR pg_catalog.strpos(v_src, 'v_rkind := coalesce(v_settings ->> ''round_kind'', ''mix'');') = 0
     OR pg_catalog.strpos(v_src, 'boss_kind, round_kind, stand_every, teams, calm)') = 0
     OR pg_catalog.strpos(v_src, 'v_boss, v_rkind, v_every, v_teams, v_calm)') = 0 THEN
    RAISE EXCEPTION 'create_takes_round_kind';
  END IF;
  IF pg_catalog.strpos(v_src, 'v_mode not in (''boss'', ''stand'')') = 0 THEN
    RAISE EXCEPTION 'mode_keeps_two_values';
  END IF;
  SELECT p.prosrc INTO v_src FROM pg_catalog.pg_proc p WHERE p.oid = 'meldy_private.live_host_json(public.live_games)'::regprocedure;
  IF pg_catalog.strpos(v_src, 'case when p_g.round_kind <> ''mix'' then') = 0 THEN
    RAISE EXCEPTION 'settings_say_round_kind';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
              WHERE n.nspname IN ('public', 'meldy_private', 'bot') AND p.prokind = 'f'
                AND pg_catalog.strpos(p.prosrc, 'round_kind') > 0
                AND p.oid NOT IN ('public.live_create(jsonb,jsonb)'::regprocedure, 'meldy_private.live_host_json(public.live_games)'::regprocedure)) THEN
    RAISE EXCEPTION 'only_create_and_host_know_it';
  END IF;
END
$check$;
