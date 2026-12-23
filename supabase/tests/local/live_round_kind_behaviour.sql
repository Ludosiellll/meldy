-- LOCAL ONLY; NEVER RUN AGAINST THE LIVE PROJECT. Behaviour of supabase/migrations/20261223090000_live_round_kind.sql on
-- the scratch database of live_game_run.sh, after the whole live order: the setting «Какая» (its refusals, every value in
-- a stand game and in a battle with movement rounds, what the host's settings say and what the players' state does not),
-- a game without the setting as before (its settings key for key), the table's own check, and a round of a stand game
-- whose kind is a new one closed as any other: the same write, the same points. One transaction, rolled back. A failure
-- raises; success prints LIVE ROUND KIND BEHAVIOUR PASSED.
\set ON_ERROR_STOP 1
begin;
create temp table ctx (k text primary key, v text);
grant all on ctx to authenticated, anon, service_role;
create or replace function pg_temp.c(p_k text) returns text language sql stable as $fn$
  select v from pg_temp.ctx where k = p_k
$fn$;
create or replace function pg_temp.put(p_k text, p_v text) returns void language sql as $fn$
  insert into pg_temp.ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v
$fn$;
create or replace function pg_temp.tok(p_n integer) returns text language sql immutable as $fn$
  select 'tok' || lpad(p_n::text, 40, '0')
$fn$;
-- Who calls: a role ('postgres' = the session's own), the JWT's sub, and the caller's address (x-forwarded-for).
create or replace function pg_temp.who(p_role text, p_sub text default null, p_ip text default null) returns void
language plpgsql as $fn$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claim.sub', coalesce(p_sub, ''), true);
  perform set_config('request.jwt.claim.role', case when p_role = 'postgres' then '' else p_role end, true);
  perform set_config('request.headers', case when p_ip is null then '{}' else jsonb_build_object('x-forwarded-for', p_ip)::text end, true);
  if p_role <> 'postgres' then
    perform set_config('role', p_role, true);
  end if;
end;
$fn$;
-- The outcome of a statement: 'ok', or the body's code/details@status of a PGRST refusal, or SQLSTATE/detail.
create or replace function pg_temp.e(p_sql text) returns text language plpgsql as $fn$
declare v_detail text; v_msg jsonb;
begin
  execute p_sql;
  return 'ok';
exception
  when others then
    get stacked diagnostics v_detail = pg_exception_detail;
    if sqlstate = 'PGRST' then
      v_msg := sqlerrm::jsonb;
      perform set_config('live_test.headers', coalesce(v_detail::jsonb -> 'headers', '{}')::text, true);
      return (v_msg ->> 'code') || '/' || coalesce(v_msg ->> 'details', '') || '@' || coalesce(v_detail::jsonb ->> 'status', '?');
    end if;
    return sqlstate || '/' || coalesce(v_detail, '');
end;
$fn$;
create or replace function pg_temp.eq(p_what text, p_got text, p_want text) returns void language plpgsql as $fn$
begin
  if p_got is distinct from p_want then
    raise exception 'FAILED: % — got %, expected %', p_what, coalesce(p_got, 'NULL'), coalesce(p_want, 'NULL');
  end if;
end;
$fn$;
create or replace function pg_temp.keys(p jsonb) returns text language sql stable as $fn$
  select string_agg(k, ',' order by k) from jsonb_object_keys(p) k
$fn$;
-- The time machine: every time of a game (and the address throttle) moves back by p_s seconds. Runs as the session.
create or replace function pg_temp.tick(p_game uuid, p_s numeric) returns void language plpgsql as $fn$
declare v_role text := current_user; v_i interval := make_interval(secs => p_s::double precision);
begin
  perform set_config('role', 'none', true);
  update public.live_games set created_at = created_at - v_i, state_at = state_at - v_i, q_ready_at = q_ready_at - v_i,
         q_opens_at = q_opens_at - v_i, q_closes_at = q_closes_at - v_i, ended_at = ended_at - v_i,
         tg_posted_at = tg_posted_at - v_i, tg_edit_at = tg_edit_at - v_i, tg_sync_at = tg_sync_at - v_i,
         tg_final_at = tg_final_at - v_i
   where id = p_game;
  update public.live_questions set opens_at = opens_at - v_i, closes_at = closes_at - v_i, closed_at = closed_at - v_i
   where game_id = p_game;
  update public.live_players set joined_at = joined_at - v_i, kicked_at = kicked_at - v_i where game_id = p_game;
  update public.live_answers set at = at - v_i where game_id = p_game;
  if v_role <> 'postgres' then
    perform set_config('role', v_role, true);
  end if;
end;
$fn$;
create or replace function pg_temp.key_of(p_game uuid, p_qi integer) returns integer language plpgsql as $fn$
declare v_role text := current_user; v integer;
begin
  perform set_config('role', 'none', true);
  select key into v from public.live_questions where game_id = p_game and qi = p_qi;
  if v_role <> 'postgres' then
    perform set_config('role', v_role, true);
  end if;
  return v;
end;
$fn$;
create or replace function pg_temp.st(p_game uuid, p_tok text, p_since bigint default null) returns jsonb language sql as $fn$
  select public.live_state(p_game, p_tok, p_since)
$fn$;
create or replace function pg_temp.hs(p_game uuid, p_host text, p_since bigint default null) returns jsonb language sql as $fn$
  select public.live_host_state(p_game, p_host, p_since)
$fn$;
create or replace function pg_temp.spts(p_e integer, p_t integer, p_s integer, p_speed boolean, p_ghost boolean) returns integer language plpgsql as $fn$
declare v_role text := current_user; v integer;
begin
  perform set_config('role', 'none', true);
  v := meldy_private.live_stand_points(p_e, p_t, p_s, p_speed, p_ghost);
  if v_role <> 'postgres' then
    perform set_config('role', v_role, true);
  end if;
  return v;
end;
$fn$;
create or replace function pg_temp.close(p_game uuid, p_host text, p_qi integer, p_answers jsonb) returns text language sql as $fn$
  select pg_temp.e(format('select public.live_stand_close(%L, %L, %s, %L)', p_game, p_host, p_qi, p_answers))
$fn$;
-- Author A may create again: the games made so far are over and older than the hour the limit counts.
create or replace function pg_temp.over() returns void language plpgsql as $fn$
begin
  perform pg_temp.who('postgres');
  update public.live_games set state = 'ended', ended_at = now() where owner_id = 'aaaaaaaa-0000-0000-0000-000000000001' and state <> 'ended';
  update public.live_games set created_at = created_at - interval '2 hours' where owner_id = 'aaaaaaaa-0000-0000-0000-000000000001';
  perform pg_temp.who('authenticated', 'aaaaaaaa-0000-0000-0000-000000000001');
end;
$fn$;
create or replace function pg_temp.make(p_settings jsonb) returns text language sql as $fn$
  select pg_temp.e(format('select public.live_create(%L, %L)', pg_temp.c('src'), p_settings))
$fn$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

-- ─── 1. An exam of six one-answer questions ───
do $t$
declare r jsonb;
begin
  perform pg_temp.who('authenticated', 'aaaaaaaa-0000-0000-0000-000000000001');
  r := public.container_create('Вид раунда', null, '[{"title":"Всё"}]');
  perform public.container_items_add((r -> 'subjects' -> 0 ->> 'id')::uuid, (select jsonb_agg(jsonb_build_object('ref', 'k:' || i,
    'stem', 'Вопрос ' || i, 'options', jsonb_build_array('a', 'b', 'c', 'd'), 'correct', jsonb_build_array(i % 4))) from generate_series(1, 6) i));
  perform pg_temp.put('src', format('{"container_id": "%s", "subject_ids": ["%s"], "count": 6}', r ->> 'container_id', r -> 'subjects' -> 0 ->> 'id'));
  perform pg_temp.who('postgres');
end
$t$;

-- ─── 2. What the setting refuses ───
do $t$
begin
  perform pg_temp.who('authenticated', 'aaaaaaaa-0000-0000-0000-000000000001');
  perform pg_temp.eq('an unknown kind', pg_temp.make('{"mode": "stand", "round_kind": "tower"}'), '22023/round_kind@400');
  perform pg_temp.eq('a number', pg_temp.make('{"mode": "stand", "round_kind": 1}'), '22023/round_kind@400');
  perform pg_temp.eq('null', pg_temp.make('{"mode": "stand", "round_kind": null}'), '22023/round_kind@400');
  perform pg_temp.eq('a kind in a battle without movement rounds', pg_temp.make('{"mode": "boss", "round_kind": "chase"}'), '22023/round_kind@400');
  perform pg_temp.eq('the same with stand_every 0', pg_temp.make('{"stand_every": 0, "round_kind": "snow"}'), '22023/round_kind@400');
  perform pg_temp.eq('«Все по очереди» fits any game', pg_temp.make('{"mode": "boss", "round_kind": "mix"}'), 'ok');
  perform pg_temp.over();
  perform pg_temp.who('postgres');
end
$t$;

-- ─── 3. Every value, in «Встань на ответ» and in a battle of every 3rd question ───
do $t$
declare r jsonb; h jsonb; v_k text; v_n integer; v_g uuid; v_mixed jsonb; v_want text;
begin
  foreach v_n in array array[0, 3] loop
    foreach v_k in array array['', 'mix', 'stand', 'chase', 'track', 'snow'] loop
      perform pg_temp.over();
      r := public.live_create(pg_temp.c('src')::jsonb, jsonb_build_object('mode', case when v_n = 0 then 'stand' else 'boss' end, 'stand_every', v_n)
             || case when v_k = '' then '{}'::jsonb else jsonb_build_object('round_kind', v_k) end);
      v_g := (r ->> 'game_id')::uuid;
      perform pg_temp.who('anon');
      h := pg_temp.hs(v_g, r ->> 'host_token');
      -- the keys of a game whose teacher named no kind are the keys of every game before this migration
      v_want := case when v_n = 0 then 'boss,chat_names,mode,speed,time_s,who' else 'boss,chat_names,mode,speed,stand_every,time_s,who' end;
      if v_k not in ('', 'mix') then
        v_want := replace(v_want, 'mode,', 'mode,round_kind,');
      end if;
      perform pg_temp.eq('the keys of the settings: «' || v_k || '», every ' || v_n, pg_temp.keys(h -> 'settings'), v_want);
      perform pg_temp.eq('the kind in the settings: «' || v_k || '», every ' || v_n, h -> 'settings' ->> 'round_kind', nullif(nullif(v_k, ''), 'mix'));
      -- which questions are movement rounds does not depend on the kind
      if v_n = 3 then
        v_mixed := coalesce(v_mixed, h -> 'mixed');
        perform pg_temp.eq('the plan of the battle: «' || v_k || '»', h ->> 'mixed', v_mixed::text);
      end if;
      perform public.live_join(r ->> 'pin', 'Игрок', pg_temp.tok(9), null);
      perform pg_temp.eq('a player''s state never says it: «' || v_k || '», every ' || v_n,
                         strpos(pg_temp.st(v_g, pg_temp.tok(9))::text, 'round_kind')::text, '0');
      perform pg_temp.who('postgres');
      perform pg_temp.eq('kept with the game: «' || v_k || '», every ' || v_n, (select round_kind from public.live_games where id = v_g),
                         coalesce(nullif(v_k, ''), 'mix'));
    end loop;
  end loop;
  perform pg_temp.eq('the plan has its two rounds', v_mixed::text, '{"every": 3, "rounds": [2, 5]}');
end
$t$;

-- ─── 4. The table's own check, whoever writes ───
do $t$
declare v_g uuid;
begin
  perform pg_temp.over();
  v_g := (public.live_create(pg_temp.c('src')::jsonb, '{"mode": "boss"}') ->> 'game_id')::uuid;
  perform pg_temp.who('postgres');
  perform pg_temp.eq('a plain battle keeps mix', left(pg_temp.e(format('update public.live_games set round_kind = ''track'' where id = %L', v_g)), 5), '23514');
  perform pg_temp.eq('an unknown kind', left(pg_temp.e(format('update public.live_games set round_kind = ''tower'', mode = ''stand'' where id = %L', v_g)), 5), '23514');
end
$t$;

-- ─── 5. A round of a new kind closes as any other: too early refused, the same points by the same milliseconds ───
do $t$
declare r jsonb; v_g uuid; v_host text; v_k text; v_key integer; v_got text; v_first text;
begin
  foreach v_k in array array['stand', 'track', 'snow'] loop
    perform pg_temp.over();
    r := public.live_create(pg_temp.c('src')::jsonb, jsonb_build_object('mode', 'stand', 'round_kind', v_k, 'time_s', 15));
    v_g := (r ->> 'game_id')::uuid;
    v_host := r ->> 'host_token';
    perform pg_temp.who('anon');
    for i in 1 .. 3 loop
      perform pg_temp.put('p' || i, public.live_join(r ->> 'pin', 'Игрок ' || i, pg_temp.tok(i), null) ->> 'player_id');
    end loop;
    perform public.live_next(v_g, v_host, 'lobby');
    perform pg_temp.tick(v_g, 5);
    v_key := pg_temp.key_of(v_g, 0);
    perform pg_temp.eq('an early write: ' || v_k, pg_temp.close(v_g, v_host, 0, '[]'), 'ML004/early@400');
    perform pg_temp.tick(v_g, 13.2);
    r := public.live_stand_close(v_g, v_host, 0, jsonb_build_array(
           jsonb_build_object('p', pg_temp.c('p1'), 'c', v_key, 'e', 7501), jsonb_build_object('p', pg_temp.c('p2'), 'c', (v_key + 1) % 4, 'e', 1)));
    -- who, right or not, the points, the milliseconds, fell or not
    select string_agg(concat_ws('/', c.k, x ->> 'ok', x ->> 'pts', x ->> 'ms', x ->> 'fell'), ' ' order by c.k) into v_got
      from jsonb_array_elements(r -> 'rows') x join pg_temp.ctx c on c.v = x ->> 'p' and c.k like 'p_';
    perform pg_temp.eq('the close: ' || v_k, v_got, format('p1/true/%s/7501/false p2/false/0/1/true p3/false/0/true', pg_temp.spts(7501, 15, 1, true, false)));
    v_first := coalesce(v_first, v_got);
    perform pg_temp.eq('the same as «Встань на ответ»: ' || v_k, v_got, v_first);
    perform pg_temp.who('postgres');
  end loop;
end
$t$;
rollback;
\echo LIVE ROUND KIND BEHAVIOUR PASSED
