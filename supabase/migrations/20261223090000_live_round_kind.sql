-- live_round_kind (which movement game a game's movement rounds play: the teacher's pick, or all of them in turn)
-- Repo file: supabase/migrations/20261223090000_live_round_kind.sql. Base: 20261106090000_live_calm.sql (the newest
-- bodies of the two functions below) and every live migration before it.
-- Why: until now the room chose the kind of a movement round by itself (every second one a chase). Two more kinds come
-- («Полоса препятствий», «Снежки»), and a teacher who wants one of them had no way to say so. The setup gets one more
-- choice, «Какая»; this file keeps it with the game, so a reopened projector and a restarted room play the same.
-- Contract: docs/live/CONTRACT.md §8 (the setting), §15 (the screens).
-- Check after the apply: supabase/tests/live_round_kind.sql (catalog only; read-only). Local rehearsal (never live):
-- supabase/tests/local/live_game_run.sh, its round kind stage (live_round_kind_behaviour.sql).
-- Rollback: supabase/rollback/20261223090000_live_round_kind_down.sql (the games keep their rows; a running one goes on
-- with the kinds in turn from its next room on).
-- Release order: the Space and the site first (both read a missing key as 'mix'), then this file, then the site with the
-- choice shown (ROUND_KIND_PICK in frontend/src/lib/live/types.ts): before this file live_create ignores the key, and a
-- teacher's pick would be lost without a word.
-- What changes:
-- 1. live_games.round_kind text not null default 'mix': mix | stand | chase | track | snow; one other than mix only in a
--    game with movement rounds (live_games_round_kind_check). settings.round_kind in live_create (22023 round_kind).
-- 2. JSON: settings.round_kind in the host's state, only when it is not 'mix'. Every other game's JSON is as before, key
--    for key; the players' state never says it (their phones hear the kind of each round from the room).
-- mode keeps its two values: every kind is closed by the same live_stand_close with the same points.
-- Changed functions (whole bodies, as 20261106090000 left them plus the change): live_create, live_host_json.
-- Re-runnable: IF NOT EXISTS, OR REPLACE, guarded blocks. The whole file is one request (supabase/migrate.py).

-- A lock held by a busy game must not queue the site's queries behind this apply: give up after 2 s and try again later
-- (one request, one transaction: nothing of it stays).
set local lock_timeout = '2s';

do $do$
begin
  if not exists (select 1 from information_schema.columns c
                  where c.table_schema = 'public' and c.table_name = 'live_games' and c.column_name = 'calm') then
    raise exception 'the base is expected: 20261106090000_live_calm.sql and every live migration before it';
  end if;
end;
$do$;

-- ─────────────────────────────────────────── 1. The column ───────────────────────────────────────────

alter table public.live_games add column if not exists round_kind text not null default 'mix';
do $do$
begin
  if not exists (select 1 from pg_catalog.pg_constraint k
                  where k.conrelid = 'public.live_games'::regclass and k.conname = 'live_games_round_kind_check') then
    alter table public.live_games add constraint live_games_round_kind_check
      check (round_kind in ('mix', 'stand', 'chase', 'track', 'snow') and (round_kind = 'mix' or mode = 'stand' or stand_every > 0));
  end if;
end;
$do$;
comment on column public.live_games.round_kind is 'Which movement game the movement rounds play: mix (all in turn, the room decides) or one for every round: stand, chase, track, snow.';

-- ─────────────────────────────────────────── 2. Create ───────────────────────────────────────────

-- 2a. As 20261106090000 2a, plus settings.round_kind (left out: 'mix').
create or replace function public.live_create(p_source jsonb, p_settings jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $fn$
declare
  v_user uuid := auth.uid();
  v_settings jsonb := coalesce(p_settings, '{}'::jsonb);
  v_mode text;
  v_boss text;
  v_time integer;
  v_speed boolean;
  v_who text;
  v_names boolean;
  v_every integer;
  v_teams integer;
  v_wide boolean;
  v_text boolean;
  v_quiz public.quizzes;
  v_container uuid;
  v_title text;
  v_subjects uuid[];
  v_count integer;
  v_candidates uuid[];
  v_items uuid[];
  v_drawn integer;
  v_skipped integer;
  v_token text := meldy_private.live_new_token(32);
  v_g public.live_games;
  v_item public.test_items;
  v_kind text;
  v_shown smallint[];
  v_keys smallint[];
  v_flags jsonb;
  v_bot text;
  v_ord integer;
  v_ranges jsonb;
  v_calm boolean;
  v_rkind text;
begin
  if v_user is null then
    perform meldy_private.live_fail('28000', null, 401);
  end if;
  -- Settings (defaults for the keys left out).
  if pg_catalog.jsonb_typeof(v_settings) <> 'object' then
    perform meldy_private.live_fail('22023', 'settings');
  end if;
  v_mode := coalesce(v_settings ->> 'mode', 'boss');
  if v_mode not in ('boss', 'stand') then
    perform meldy_private.live_fail('22023', 'mode');
  end if;
  v_boss := coalesce(v_settings ->> 'boss', 'clock');
  if v_boss not in ('clock', 'skeleton') then
    perform meldy_private.live_fail('22023', 'boss');
  end if;
  if v_settings ? 'time_s' and (pg_catalog.jsonb_typeof(v_settings -> 'time_s') <> 'number'
                                or not ((v_settings ->> 'time_s') = any (case when v_mode = 'stand' then array['15', '20', '30']
                                                                              else array['10', '20', '30'] end))) then
    perform meldy_private.live_fail('22023', 'time_s');
  end if;
  v_time := coalesce((v_settings ->> 'time_s')::integer, case when v_mode = 'stand' then 15 else 20 end);
  if v_settings ? 'speed' and pg_catalog.jsonb_typeof(v_settings -> 'speed') <> 'boolean' then
    perform meldy_private.live_fail('22023', 'speed');
  end if;
  v_speed := coalesce((v_settings ->> 'speed')::boolean, true);
  v_who := coalesce(v_settings ->> 'who', 'pin');
  if v_who not in ('pin', 'members') or (v_settings ? 'who' and pg_catalog.jsonb_typeof(v_settings -> 'who') <> 'string') then
    perform meldy_private.live_fail('22023', 'who');
  end if;
  if v_settings ? 'chat_names' and pg_catalog.jsonb_typeof(v_settings -> 'chat_names') <> 'boolean' then
    perform meldy_private.live_fail('22023', 'chat_names');
  end if;
  v_names := coalesce((v_settings ->> 'chat_names')::boolean, true);
  if v_settings ? 'stand_every' and (pg_catalog.jsonb_typeof(v_settings -> 'stand_every') <> 'number'
                                     or (v_settings ->> 'stand_every') not in ('0', '3', '5', '10')
                                     or (v_mode = 'stand' and (v_settings ->> 'stand_every') <> '0')) then
    perform meldy_private.live_fail('22023', 'stand_every');
  end if;
  v_every := coalesce((v_settings ->> 'stand_every')::integer, 0);
  -- Which movement game the rounds play: 'mix' leaves it to the room (it takes turns); a named one plays every time,
  -- so a battle without movement rounds has nothing to name.
  if v_settings ? 'round_kind' and (pg_catalog.jsonb_typeof(v_settings -> 'round_kind') <> 'string'
                                    or (v_settings ->> 'round_kind') not in ('mix', 'stand', 'chase', 'track', 'snow')
                                    or ((v_settings ->> 'round_kind') <> 'mix' and v_mode = 'boss' and v_every = 0)) then
    perform meldy_private.live_fail('22023', 'round_kind');
  end if;
  v_rkind := coalesce(v_settings ->> 'round_kind', 'mix');
  if v_settings ? 'teams' and (pg_catalog.jsonb_typeof(v_settings -> 'teams') <> 'number'
                               or (v_settings ->> 'teams') not in ('0', '2', '3', '4')) then
    perform meldy_private.live_fail('22023', 'teams');
  end if;
  v_teams := coalesce((v_settings ->> 'teams')::integer, 0);
  -- «Без спешки»: points only for right answers (a battle only; no points for speed then)
  if v_settings ? 'calm' and (pg_catalog.jsonb_typeof(v_settings -> 'calm') <> 'boolean'
                              or (v_mode <> 'boss' and (v_settings ->> 'calm')::boolean)) then
    perform meldy_private.live_fail('22023', 'calm');
  end if;
  v_calm := coalesce((v_settings ->> 'calm')::boolean, false);
  if v_calm then
    v_speed := false;
  end if;
  -- Every game takes 5–6 options and pictures: the arena has six zones (20261031090000_live_wide_rounds.sql).
  v_wide := true;
  -- Several right answers in every game; a text answer wherever a button question can be (not «Встань на ответ»).
  v_text := v_mode <> 'stand';
  -- The source.
  if p_source is null or pg_catalog.jsonb_typeof(p_source) <> 'object' then
    perform meldy_private.live_fail('22023', 'source');
  end if;
  if p_source ? 'quiz_id' then
    if (p_source ->> 'quiz_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      perform meldy_private.live_fail('22023', 'quiz_id');
    end if;
    select q.* into v_quiz from public.quizzes q where q.id = (p_source ->> 'quiz_id')::uuid;
    if not found then
      perform meldy_private.live_fail('P0002', 'quiz', 404);
    end if;
    if v_quiz.owner_id <> v_user
       or not exists (select 1 from public.containers c where c.id = v_quiz.container_id and c.owner_id = v_user) then
      perform meldy_private.live_fail('42501', 'author', 403);
    end if;
    v_container := v_quiz.container_id;
    v_title := v_quiz.title;
  elsif p_source ? 'container_id' then
    if (p_source ->> 'container_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      perform meldy_private.live_fail('22023', 'container_id');
    end if;
    v_container := (p_source ->> 'container_id')::uuid;
    select c.title into v_title from public.containers c where c.id = v_container;
    if not found then
      perform meldy_private.live_fail('P0002', 'container', 404);
    end if;
    if not exists (select 1 from public.containers c where c.id = v_container and c.owner_id = v_user) then
      perform meldy_private.live_fail('42501', 'author', 403);
    end if;
    if pg_catalog.jsonb_typeof(p_source -> 'subject_ids') is distinct from 'array'
       or pg_catalog.jsonb_array_length(p_source -> 'subject_ids') not between 1 and 50
       or exists (select 1 from pg_catalog.jsonb_array_elements(p_source -> 'subject_ids') s
                   where pg_catalog.jsonb_typeof(s) <> 'string'
                      or (s #>> '{}') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
      perform meldy_private.live_fail('22023', 'subject_ids');
    end if;
    select pg_catalog.array_agg(distinct (s #>> '{}')::uuid) into v_subjects
      from pg_catalog.jsonb_array_elements(p_source -> 'subject_ids') s;
    if exists (select 1 from pg_catalog.unnest(v_subjects) x(id)
                where not exists (select 1 from public.container_subjects cs where cs.id = x.id and cs.container_id = v_container)) then
      perform meldy_private.live_fail('22023', 'subject_ids');
    end if;
    if pg_catalog.jsonb_typeof(p_source -> 'count') is distinct from 'number'
       or (p_source ->> 'count') !~ '^[0-9]{1,2}$' or (p_source ->> 'count')::integer not between 3 and 30 then
      perform meldy_private.live_fail('22023', 'count');
    end if;
    v_count := (p_source ->> 'count')::integer;
  else
    perform meldy_private.live_fail('22023', 'source');
  end if;
  -- One author's creates in turn; the limits.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('live.create:' || v_user::text, 0));
  update public.live_games g
     set state = 'ended', state_at = pg_catalog.now(), ended_at = pg_catalog.now(), end_reason = 'expired', rev = g.rev + 1
   where g.id in (select x.id from public.live_games x
                   where x.state <> 'ended' and x.created_at < pg_catalog.now() - interval '3 hours'
                   order by x.created_at limit 200);
  delete from public.live_games g
   where g.id in (select x.id from public.live_games x
                   where x.state = 'ended' and x.ended_at < pg_catalog.now() - interval '8 days'
                   order by x.ended_at limit 50);
  if (select pg_catalog.count(*) from public.live_games g
       where g.owner_id = v_user and g.created_at > pg_catalog.now() - interval '1 hour') >= 10 then
    perform meldy_private.live_fail('ML005', 'create', 429, meldy_private.live_retry_after(
      (select pg_catalog.min(g.created_at) from public.live_games g
        where g.owner_id = v_user and g.created_at > pg_catalog.now() - interval '1 hour'), interval '1 hour'));
  end if;
  if (select pg_catalog.count(*) from public.live_games g
       where g.owner_id = v_user and g.state not in ('podium', 'ended')) >= 3 then
    perform meldy_private.live_fail('ML009', null);
  end if;
  -- The questions.
  if v_quiz.id is not null then
    v_candidates := meldy_private.quiz_draw(v_quiz);
    select coalesce(pg_catalog.array_agg(x.id order by x.ord), '{}'::uuid[]) into v_items
      from pg_catalog.unnest(v_candidates) with ordinality as x(id, ord)
      join public.test_items i on i.id = x.id
     where (meldy_private.live_playable(i, v_wide) or meldy_private.live_more(i, v_text) is not null);
    v_skipped := pg_catalog.cardinality(v_candidates) - pg_catalog.cardinality(v_items);
    v_items := v_items[1:30];
  else
    v_candidates := meldy_private.quiz_pool(v_container, v_subjects);
    select coalesce(pg_catalog.array_agg(x.id order by x.ord), '{}'::uuid[]) into v_items
      from (select y.id, y.ord
              from pg_catalog.unnest(v_candidates) with ordinality as y(id, ord)
              join public.test_items i on i.id = y.id
             where (meldy_private.live_playable(i, v_wide) or meldy_private.live_more(i, v_text) is not null)
             order by pg_catalog.random()
             limit v_count) x;
    v_skipped := pg_catalog.cardinality(v_candidates)
                 - (select pg_catalog.count(*)::integer from pg_catalog.unnest(v_candidates) y(id)
                      join public.test_items i on i.id = y.id
                     where (meldy_private.live_playable(i, v_wide) or meldy_private.live_more(i, v_text) is not null));
  end if;
  -- A battle with movement rounds: choice questions on the rounds' places; a text answer that finds no place is skipped.
  if v_mode = 'boss' and v_every > 0 then
    v_drawn := pg_catalog.cardinality(v_items);
    v_items := meldy_private.live_arrange(v_items,
                 (select pg_catalog.array_agg(i.kind = 'short' order by x.ord)
                    from pg_catalog.unnest(v_items) with ordinality as x(id, ord) join public.test_items i on i.id = x.id),
                 v_every);
    v_skipped := v_skipped + v_drawn - pg_catalog.cardinality(v_items);
  end if;
  if pg_catalog.cardinality(v_items) = 0 then
    perform meldy_private.live_fail('ML008', v_skipped::text);
  end if;
  -- The game, with a PIN no open game holds.
  for v_attempt in 1 .. 30 loop
    begin
      insert into public.live_games (owner_id, container_id, quiz_id, title, pin, topic, host_hash, time_s, speed, who,
                                     chat_names, q_count, skipped, mode, boss_kind, round_kind, stand_every, teams, calm)
      values (v_user, v_container, v_quiz.id, pg_catalog.left(pg_catalog.btrim(v_title), 200),
              (100000 + pg_catalog.floor(pg_catalog.random() * 900000))::integer::text,
              meldy_private.live_new_token(16), meldy_private.live_hash(v_token), v_time, v_speed, v_who, v_names,
              pg_catalog.cardinality(v_items), v_skipped, v_mode, v_boss, v_rkind, v_every, v_teams, v_calm)
      returning * into v_g;
      exit;
    exception
      when unique_violation then
        if v_attempt = 30 then
          raise;
        end if;
    end;
  end loop;
  v_ord := 0;
  for v_item in
    select i.* from pg_catalog.unnest(v_items) with ordinality as x(id, ord) join public.test_items i on i.id = x.id order by x.ord
  loop
    v_kind := coalesce(meldy_private.live_more(v_item, v_text), 'single');
    -- a number on a movement round's place (every question of «Встань на ответ»): four ranges on the floor, the right
    -- one at a random place
    if v_kind = 'number' and (v_mode = 'stand' or (v_every > 0 and meldy_private.live_stand_round(v_every, v_g.q_count, v_ord))) then
      v_ranges := meldy_private.live_ranges(v_item.answers, v_item.tolerance, 4, pg_catalog.floor(pg_catalog.random() * 4)::integer);
      v_keys := (select pg_catalog.array_agg(x.k::smallint order by x.o)
                   from pg_catalog.jsonb_array_elements_text(v_ranges -> 'keys') with ordinality as x(k, o));
      insert into public.live_questions (game_id, qi, item_id, text, options, shown, key, kind, keys, forms, explanation, tolerance,
                                         unit, bounds)
      values (v_g.id, v_ord, v_item.id, v_item.stem, v_ranges -> 'options', '{0,1,2,3}'::smallint[], v_keys[1], 'number',
              case when pg_catalog.cardinality(v_keys) > 1 then v_keys end, v_item.answers,
              nullif(pg_catalog.btrim(v_item.explanation), ''), v_item.tolerance, nullif(pg_catalog.btrim(v_item.unit), ''),
              (select pg_catalog.array_agg(x.b::numeric order by x.o)
                 from pg_catalog.jsonb_array_elements_text(v_ranges -> 'bounds') with ordinality as x(b, o)));
    elsif v_kind in ('short', 'number') then
      insert into public.live_questions (game_id, qi, item_id, text, options, shown, key, kind, forms, explanation, tolerance, unit)
      values (v_g.id, v_ord, v_item.id, v_item.stem, '[]'::jsonb, '{}'::smallint[], -1, v_kind, v_item.answers,
              nullif(pg_catalog.btrim(v_item.explanation), ''),
              case when v_kind = 'number' then v_item.tolerance end,
              case when v_kind = 'number' then nullif(pg_catalog.btrim(v_item.unit), '') end);
    else
      if v_item.keep_order then
        select pg_catalog.array_agg(s::smallint order by s) into v_shown
          from pg_catalog.generate_series(0, pg_catalog.jsonb_array_length(v_item.options) - 1) s;
      else
        select pg_catalog.array_agg(s::smallint order by pg_catalog.random()) into v_shown
          from pg_catalog.generate_series(0, pg_catalog.jsonb_array_length(v_item.options) - 1) s;
      end if;
      v_keys := case when v_kind = 'multiple'
                     then (select pg_catalog.array_agg((pg_catalog.array_position(v_shown, c) - 1)::smallint order by pg_catalog.array_position(v_shown, c))
                             from (select distinct c from pg_catalog.unnest(v_item.correct) c) k) end;
      insert into public.live_questions (game_id, qi, item_id, text, options, shown, key, kind, keys, explanation)
      values (v_g.id, v_ord, v_item.id, v_item.stem,
              (select pg_catalog.jsonb_agg(v_item.options -> s.f::integer order by s.n)
                 from pg_catalog.unnest(v_shown) with ordinality as s(f, n)),
              v_shown, coalesce(v_keys[1], (pg_catalog.array_position(v_shown, v_item.correct[1]) - 1)::smallint), v_kind, v_keys,
              nullif(pg_catalog.btrim(v_item.explanation), ''));
    end if;
    v_ord := v_ord + 1;
  end loop;
  select c.flags, c.bot_username into v_flags, v_bot from bot.config c where c.id = 1;
  v_bot := coalesce(v_bot, 'Meldyteach_bot');
  return pg_catalog.jsonb_build_object(
    'game_id', v_g.id, 'pin', v_g.pin, 'topic', v_g.topic, 'host_token', v_token, 'q_count', v_g.q_count,
    'skipped', v_g.skipped,
    'join_url', 'https://ludosiel-studyforge.hf.space/play?pin=' || v_g.pin,
    'tg_url', case when coalesce(v_flags ->> 'live_direct', 'false') = 'true'
                   then 'https://t.me/' || v_bot || '/play?startapp=' || v_g.pin
                   else 'https://t.me/' || v_bot || '?start=play_' || v_g.pin end);
end;
$fn$;

-- ─────────────────────────────────────────── 3. The host's state ───────────────────────────────────────────

-- 3a. As 20261106090000 4b, plus settings.round_kind of a game whose teacher picked one kind.
create or replace function meldy_private.live_host_json(p_g public.live_games)
returns jsonb
language plpgsql
stable
set search_path = ''
as $fn$
declare
  v_closed jsonb := meldy_private.live_closed_json(p_g);
  v_q public.live_questions;
  v_result jsonb;
  v_final jsonb;
  v_mixed boolean := p_g.mode = 'boss' and coalesce(p_g.stand_every, 0) > 0;
  v_teams boolean := coalesce(p_g.teams, 0) > 0;
begin
  if v_closed is not null then
    select q.* into v_q from public.live_questions q where q.game_id = p_g.id and q.qi = p_g.qi;
    v_result := v_closed || pg_catalog.jsonb_build_object(
      'hits', coalesce(v_q.hits, '[]'::jsonb), 'frozen_now', pg_catalog.to_jsonb(coalesce(v_q.frozen_now, '{}'::uuid[])),
      'thawed', pg_catalog.to_jsonb(coalesce(v_q.thawed, '{}'::uuid[])))
      || case when v_q.kind = 'number' and pg_catalog.jsonb_array_length(v_q.options) = 0 then pg_catalog.jsonb_build_object('spread', coalesce(v_q.spread, '[]'::jsonb)) else '{}'::jsonb end;
  end if;
  if p_g.state in ('podium', 'ended') and p_g.won is not null then
    v_final := (select pg_catalog.jsonb_build_object('won', p_g.won, 'accuracy_pct',
                         meldy_private.live_accuracy(coalesce(pg_catalog.sum(p.right_n), 0)::integer, pg_catalog.count(*)::integer,
                                                     p_g.qi + 1))
                  from public.live_players p where p.game_id = p_g.id and p.kicked_at is null);
  end if;
  return meldy_private.live_base_json(p_g) || pg_catalog.jsonb_build_object(
    'pin', p_g.pin,
    'topic', p_g.topic,
    'settings', pg_catalog.jsonb_build_object('mode', p_g.mode, 'time_s', p_g.time_s, 'speed', p_g.speed, 'who', p_g.who,
                                              'chat_names', p_g.chat_names)
                || case when p_g.mode = 'boss' and not v_mixed then '{}'::jsonb else pg_catalog.jsonb_build_object('boss', p_g.boss_kind) end
                || case when v_mixed then pg_catalog.jsonb_build_object('stand_every', p_g.stand_every) else '{}'::jsonb end
                || case when v_teams then pg_catalog.jsonb_build_object('teams', p_g.teams) else '{}'::jsonb end
                || case when p_g.calm then '{"calm": true}'::jsonb else '{}'::jsonb end
                || case when p_g.round_kind <> 'mix' then pg_catalog.jsonb_build_object('round_kind', p_g.round_kind) else '{}'::jsonb end,
    'skipped', p_g.skipped,
    'roster', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                 'player_id', p.id, 'name', p.name, 'look', p.look, 'dmg', p.dmg, 'right', p.right_n, 'streak', p.streak,
                 'frozen', p.frozen, 'joined_at', meldy_private.live_iso(p.joined_at),
                 'answered', p_g.qi >= 0 and exists (select 1 from public.live_answers a
                                                      where a.game_id = p_g.id and a.qi = p_g.qi and a.player_id = p.id))
                 || case when v_teams then pg_catalog.jsonb_build_object('team', p.team) else '{}'::jsonb end
                 order by p.joined_at, p.id), '[]'::jsonb)
                 from public.live_players p where p.game_id = p_g.id and p.kicked_at is null),
    'answered_ids', case when p_g.state = 'open' then
                      (select coalesce(pg_catalog.jsonb_agg(a.player_id order by a.at, a.player_id), '[]'::jsonb)
                         from public.live_answers a join public.live_players p on p.id = a.player_id
                        where a.game_id = p_g.id and a.qi = p_g.qi and p.kicked_at is null)
                    else '[]'::jsonb end,
    'result', v_result,
    'final', v_final);
end;
$fn$;
