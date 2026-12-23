"""«Полоса препятствий» in the room (live_move_rounds.TrackRule, docs/live/MODE_TRACK.md): the course, its bars and
balls against the file both sides are tested on (contracts/live/track_cases.json, course.test.ts), the line-up, the
hold until the start, the pushes, who is put where after the result, and a class of scripted pupils that must reach
its gates in time.

    python backend/tests/test_live_track.py --rounds 200     the acceptance run (the suite plays 15 rounds a time)
    python backend/tests/test_live_track.py --write-cases    writes the shared file anew
"""
import gc
import json
import math
import random
import sys
import time
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import live_move as lm  # noqa: E402
import live_move_rounds as rounds  # noqa: E402
from live_rounds_fake import Lesson, pid  # noqa: E402

CASES_PATH = Path(__file__).resolve().parents[2] / "contracts" / "live" / "track_cases.json"
TIMES = (10, 15, 20, 30)


def bar_cases() -> list[dict]:
    return [{"bar": list(b), "t": t, "angle": round(rounds.bar_angle(b, t), 3)}
            for b in rounds.course(30, 4).bars for t in (0, 137, 1000, 7777, 26950)]


def hit_cases() -> list[dict]:
    """Places and moments over the whole track, half of them hits, with what the room does."""
    rnd = random.Random(5)
    out: list[dict] = []
    for time_s, seed in ((10, 3), (15, 734211), (30, 99)):
        c = rounds.course(time_s, 4)
        plan = rounds.ball_plan(c, seed)
        for want in (True, False) * 10:
            while True:
                x, y, t = round(rnd.uniform(40, 1160), 1), round(rnd.uniform(640, c.h - 40), 1), rnd.randrange(0, time_s * 1000)
                hit = rounds.strike(c, rounds.rolling(c, plan, t), x, y, t)
                if (hit is not None) == want:
                    break
            out.append({"time_s": time_s, "seed": seed, "x": x, "y": y, "t": t,
                        "hit": hit and [round(hit[0], 4), round(hit[1], 4), hit[2]]})
    return out


def build_cases() -> dict:
    return {
        "courses": [{"time_s": t, "n": n, "map": rounds.course(t, n).map_json(), "bars": [list(b) for b in rounds.course(t, n).bars],
                     "land": rounds.course(t, n).land} for t in TIMES for n in range(2, 7)],
        "bars": bar_cases(),
        "balls": [{"time_s": t, "seed": s, "balls": [list(b) for b in rounds.ball_plan(rounds.course(t, 4), s)]}
                  for t, s in ((10, 0), (15, 7), (15, 734211), (20, 2147483645), (30, 99))],
        "clean_ms": {str(t): rounds.course(t, 4).clean_ms for t in TIMES},
        "hits": hit_cases(),
    }


# ─────────────── the course ───────────────


def test_the_course_is_the_shared_one():
    shared = json.loads(CASES_PATH.read_text(encoding="utf-8"))
    assert json.loads(json.dumps(build_cases())) == shared
    assert len(shared["courses"]) == 20 and len(shared["hits"]) == 60


def test_a_push_never_goes_back_and_a_ball_never_pushes_into_the_wall():
    rnd = random.Random(11)
    seen = {"bar": 0, "ball": 0}
    for _ in range(60_000):
        c = rounds.course(rnd.choice(TIMES), rnd.randint(2, 6))
        t = rnd.uniform(0, c.time_s * 1000)
        x, y = rnd.uniform(38, 1162), rnd.uniform(260, c.h - 38)
        hit = rounds.strike(c, rounds.rolling(c, rounds.ball_plan(c, rnd.randrange(1 << 30)), t), x, y, t)
        if hit is None:
            continue
        ux, uy, what = hit
        seen[what] += 1
        assert math.hypot(ux, uy) == pytest.approx(1)
        if what == "bar":
            assert uy <= -0.24 and t < c.time_s * 1000 - rounds.FOLD_MS
        else:
            assert uy == 0 and (ux > 0 if x < 116 else ux < 0 if x > 1084 else True)
    assert min(seen.values()) > 200


def test_the_last_ball_lands_in_time_and_no_wave_repeats_the_last_ones_lane():
    for time_s in TIMES:
        c = rounds.course(time_s, 4)
        for seed in range(200):
            plan = rounds.ball_plan(c, seed)
            assert plan[-1][0] + rounds.FLY_MS <= time_s * 1000 - rounds.LAST_LAND_MS
            waves = [(plan[i][1], plan[i + 1][1]) for i in range(0, len(plan), 2)]
            assert all(a != b for a, b in waves) and all(w[0] not in v for v, w in zip(waves[1:], waves))


# ─────────────── the round in the room ───────────────


def test_the_map_the_line_and_the_hold_until_the_start():
    w = Lesson("track", 45)
    w.begin()
    change = [e for e in w.events if e["t"] == "map"]
    assert len(change) == 1 and change[0]["world"] == "track" and w.room.world == "track"
    st = w.game.state(False)
    assert st["kind"] == "track" and st["chase"] is False and 0 <= st["seed"] < 2147483646
    ps = w.players
    assert (ps[0].x, ps[0].y) == (600, 1760) and (ps[1].x, ps[2].x) == (544, 656)
    assert {p.y for p in ps[:20]} == {1760} and {p.y for p in ps[20:40]} == {1820}
    assert min(math.hypot(a.x - b.x, a.y - b.y) for i, a in enumerate(ps) for b in ps[:i]) >= 2 * lm.PLAYER_R
    before = [(p.x, p.y) for p in ps]
    for _ in range(59):                                         # the countdown: the stick does nothing
        for p in ps:
            w.room.push_commands(p, p.last_rx + 1, [(0, -127, 0)])
        w.room.step()
    assert w.now < w.opens and [(p.x, p.y) for p in ps] == before
    for p in ps:
        w.room.push_commands(p, p.last_rx + 1, [(0, -127, 0)])
    w.room.step()
    assert w.now == w.opens and all(p.y == y - 13 for p, (_, y) in zip(ps, before))


def test_the_start_rows_take_turns():
    w = Lesson("track", 24)
    first = []
    for _ in range(4):
        w.begin()
        first.append({p.id for p in w.players if p.y == 1760})
        w.play()
        w.game.apply(w.result(0), w.now)
        w.game.ghosts.clear()
    assert all(len(row) == 20 for row in first) and set().union(*first[:2]) == {p.id for p in w.players}
    assert all(sum(p.id in row for row in first) >= 3 for p in w.players)       # each once in the back at most


def test_one_who_comes_late_starts_as_far_as_the_time_left_allows():
    w = Lesson("track", 3)
    w.begin()
    assert w.join(7).y == 1760                                  # still in the countdown: the start line
    w.to(w.opens + 5000)
    assert w.join(8).y == 1760                                  # 10 s left are enough for the whole run
    w.to(w.closes - 4000)
    assert w.join(9).y == 700 + 260 * 2.5
    w.to(w.closes - 1000)
    assert w.join(10).y == 700
    assert w.join(3 - 3).id == w.players[0].id                  # a reconnect stays where it is


def test_a_room_that_learns_of_the_round_late_puts_everyone_where_they_can_still_make_it():
    w = Lesson("track", 4)
    w.begin(elapsed_ms=11_500)                                  # 3.5 s left
    assert w.game.phase == "open" and {p.y for p in w.players} == {700 + 260 * 2.0}
    assert not any(w.room.frozen(p) for p in w.players)


def test_a_bar_pushes_on_holds_a_moment_and_then_lets_be():
    w = Lesson("track", 1)
    w.begin()
    p = w.players[0]
    w.to(w.opens)
    bar = w.game.rule.course.bars[0]
    a = rounds.bar_angle(bar, 50)
    p.x, p.y = bar[0] - 120 * math.cos(a), bar[1] - 120 * math.sin(a)     # on the arm that turns towards the gates
    at = (p.x, p.y)
    w.step()
    hit = w.now
    assert w.room.flags(p) & lm.F_FROZEN and w.room.flags(p) & lm.F_CAUGHT and (p.x, p.y) == at
    steps = []
    for _ in range(rounds.PUSH_TICKS):
        x, y = p.x, p.y
        w.step()
        steps.append(math.hypot(p.x - x, p.y - y))
        assert p.y < y
    assert max(steps) <= 16.7 and math.hypot(p.x - at[0], p.y - at[1]) == pytest.approx(150, abs=1)
    x, y = p.x, p.y
    w.to(hit + rounds.HIT_HOLD_MS)
    assert (p.x, p.y) == (x, y) and not w.room.flags(p) & lm.F_FROZEN
    p.x, p.y = bar[0], bar[1] - 60                              # under an arm again within the 2 s: nothing
    while w.now < hit + rounds.HIT_SAFE_MS - 50:
        w.step()
        assert not w.room.flags(p) & lm.F_FROZEN and w.room.flags(p) & lm.F_CAUGHT
    assert not [e for e in w.events if e.get("t") == "ev"] and w.states == 1      # no event, no state: the flag says it


def test_ghosts_and_phones_that_are_away_are_left_alone():
    w = Lesson("track", 2)
    w.begin()
    ghost, away = w.players
    ghost.mode_flags |= lm.F_GHOST
    w.room.set_connected(away, False)
    w.to(w.opens)
    bar = w.game.rule.course.bars[1]
    for p in (ghost, away):
        p.x, p.y = bar[0], bar[1] - 90
    w.to(w.opens + 8000)
    assert {(p.x, p.y) for p in (ghost, away)} == {(bar[0], bar[1] - 90)}


def test_the_answer_is_the_pen_and_its_time_is_less_the_clean_run():
    w = Lesson("track", 4)
    w.begin()
    a, b, c, d = w.players
    clean = w.game.rule.course.clean_ms
    assert clean == 4385
    w.to(w.opens + 3000)
    a.x, a.y = 160, 400                                         # sooner than anyone can run: 0
    w.to(w.opens + 7000)
    b.x, b.y = 450, 400
    c.x, c.y = 740, 400
    w.to(w.opens + 9000)
    c.x, c.y = 1030, 400                                        # changes its mind: the last pen counts
    got = {x["p"]: (x["c"], x["e"]) for x in w.play()}
    assert got == {pid(0): (0, 0), pid(1): (1, 7050 - clean), pid(2): (3, 9050 - clean)}
    assert all(isinstance(e, int) for _, e in got.values())


def test_after_the_result_the_wrong_pens_are_emptied_and_everyone_waits():
    w = Lesson("track", 24)
    w.begin()
    w.to(w.closes - 200)
    for i, p in enumerate(w.players):
        p.x, p.y = (160 + 290 * (i % 5), 420) if i % 5 < 4 else (300 + 20 * i, 1200)     # every fifth is still on the track
    was = {p.id: (p.x, p.y) for p in w.players}
    w.play()
    assert w.game.apply(w.result(key=1), w.now)
    st = w.game.state(True)
    res = st["res"]
    assert res["back_at"] == res["at"] + 3700 and st["kind"] == "track" and st["floor"] == "down"
    for i, p in enumerate(w.players):
        x, y = was[p.id]
        assert w.room.frozen(p) and (p.id in res["fell"]) == (i % 5 != 1)
        if i % 5 in (1, 4):
            assert (p.x, p.y) == (x, y)
        else:
            assert abs(p.x - x) <= 80 and 850 <= p.y <= 1250 and w.room.map.zone_index(p.x, p.y) == 0
    w.to(res["back_at"])
    assert w.game.floor == "up" and not any(w.room.frozen(p) for p in w.players)


def test_the_arena_comes_back_with_the_next_round_on_it():
    w = Lesson("track", 5)
    w.begin()
    w.play()
    w.game.apply(w.result(0), w.now)
    w.game.set_phase("leaderboard")
    assert w.game.state(False)["kind"] == "track" and w.room.world == "track"      # the class still stands there
    w.game.round_kind = "stand"
    w.begin()
    assert [e["world"] for e in w.events if e["t"] == "map"] == ["arena"] and w.game.state(False)["kind"] == "stand"
    assert all(w.room.map.zone_index(p.x, p.y) == 0 for p in w.players) and "seed" not in w.game.state(False)
    w.play()
    w.game.apply(w.result(0), w.now)
    w.begin()
    assert not [e for e in w.events if e["t"] == "map"]                            # the same floor: no message


def test_the_map_event_stays_small():
    size = {}
    for time_s in TIMES:
        for n in range(2, 7):
            w = Lesson("track", 0, options=n, time_s=time_s)
            w.begin()
            size[time_s, n] = len(json.dumps(w.events[0], separators=(",", ":"), ensure_ascii=False).encode())
    print(f"\nmap event of the track: {min(size.values())}-{max(size.values())} bytes")
    assert max(size.values()) <= 900


def test_a_tick_with_60_players_on_the_track_stays_under_2_ms():
    w = Lesson("track", 60, options=6, time_s=30)
    w.begin()
    w.plan()
    pupils, w.pupils = w.pupils, {}
    w.to(w.opens)
    w.pupils = pupils
    real = w.room.step
    cost = []

    def step() -> None:
        c0 = time.thread_time()
        real()
        if w.room.tick % lm.SNAP_EVERY == 0:
            head, body = w.room.snapshot_parts()
            for p in w.players:
                b"".join((head, lm.pack_ack(p.ack), body))
        cost.append((time.thread_time() - c0) * 1000)

    w.room.step = step                                          # type: ignore[method-assign]
    gc.collect()
    gc.freeze()                                                 # the suite's heap is not the room's (test_live_mixed.py)
    try:
        w.to(w.closes - 100)
    finally:
        gc.unfreeze()
    cost.sort()
    print(f"\ntrack tick with 60 players (CPU): p50 {cost[len(cost) // 2]:.3f} ms, p99 {cost[int(len(cost) * 0.99)]:.3f} ms")
    assert len(cost) > 500 and cost[int(len(cost) * 0.99)] <= 2.0


# ─────────────── a class of pupils ───────────────


class WatchedPushes(dict):
    """The rule's pushes with every one of them counted."""

    def __init__(self, w: Lesson) -> None:
        self.w = w
        self.hits = self.late_bars = self.back = 0

    def __setitem__(self, player_id: int, push: list[float]) -> None:
        super().__setitem__(player_id, push)
        self.hits += 1
        self.back += push[1] > 0
        self.late_bars += push[1] != 0 and self.w.now >= self.w.closes - rounds.FOLD_MS    # only a bar pushes forward


def play_rounds(time_s: int, count: int, players: int = 30, options: int = 4) -> dict[str, float]:
    """``count`` rounds with scripted pupils: how many end in the gate they chose, and every push looked at."""
    own = hits = late_bars = back = 0
    for k in range(count):
        w = Lesson("track", players, options=options, time_s=time_s, seed=k * 7919 + 13, game_id=f"round-{time_s}-{k}")
        w.begin()
        wants = w.plan()
        pushes = w.game.rule.pushes = WatchedPushes(w)
        got = {a["p"]: a["c"] for a in w.play()}
        own += sum(got.get(p.pid) == wants[p.id] for p in w.players)
        hits, late_bars, back = hits + pushes.hits, late_bars + pushes.late_bars, back + pushes.back
    n = count * players
    return {"own": 100 * own / n, "hits": hits / n, "late_bars": late_bars, "back": back}


#: The share of a class in its own gate at zero (DESIGN: 97.5 / 99.2 / 99.0 / 99.5 % in the model).
WANTED = {10: 97.0, 15: 98.5, 20: 98.5, 30: 98.5}


@pytest.mark.parametrize("time_s", TIMES)
def test_a_class_reaches_its_gates(time_s):
    r = play_rounds(time_s, 15)
    print(f"\n{time_s} s: {r['own']:.1f} % in their own gate, {r['hits']:.2f} hits a pupil")
    assert r["own"] >= WANTED[time_s] - 1.0                     # 450 pupils: a point of slack for the smaller sample
    assert r["hits"] > 0.4 and r["late_bars"] == 0 and r["back"] == 0


if __name__ == "__main__":
    if "--write-cases" in sys.argv:
        CASES_PATH.write_text(json.dumps(build_cases(), ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
        print(f"wrote {CASES_PATH}")
    if "--rounds" in sys.argv:
        number = int(sys.argv[sys.argv.index("--rounds") + 1])
        for seconds in TIMES:
            r = play_rounds(seconds, number)
            print(f"{seconds} s, {number} rounds of 30: {r['own']:.2f} % in their own gate (wanted {WANTED[seconds]}), "
                  f"{r['hits']:.2f} hits a pupil, bars in the last 3 s {r['late_bars']}, pushes back {r['back']}", flush=True)
