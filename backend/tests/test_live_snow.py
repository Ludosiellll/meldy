"""«Снежки» in the room (live_move_rounds.SnowRule, docs/live/MODE_SNOW.md): the train and the volleys against the
file both sides are tested on (contracts/live/train_cases.json, train.test.ts), presses that must not be lost, the
last throw that counts, the snow that takes an answer and the throw that brings it back with its first time.

    python backend/tests/test_live_snow.py --rounds 200      the acceptance run (the suite plays 15 rounds a time)
    python backend/tests/test_live_snow.py --write-cases     writes the shared file anew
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

CASES_PATH = Path(__file__).resolve().parents[2] / "contracts" / "live" / "train_cases.json"
TIMES = (10, 15, 20, 30)


def build_cases() -> dict:
    return {
        "wagons": [{"n": n, "t": t, "x": [round(rounds.wagon_x(i, n, t), 3) for i in range(n)]}
                   for n in range(2, 7) for t in (0, 1750, 5250, 12345)],
        "aim": [{"n": n, "x": x, "t": t, "option": rounds.aim(x, n, t), "reaches": [rounds.reaches(x, i, n, t) for i in range(n)]}
                for n in range(2, 7) for x, t in ((40, 0), (500, 2000), (812.5, 6100), (1560, 14000))],
        "volleys": {str(t): rounds.volleys(t) for t in TIMES},
        "balls": [[n, rounds.balls_for(n)] for n in (1, 8, 16, 17, 24, 40, 60)],
    }


def throw(w: Lesson, p: lm.Player, option: int, at_ms: float | None = None) -> None:
    """One command with the button down, as client.press sends it."""
    w.room.push_commands(p, p.last_rx + 1, [(0, 0, option + 1)], at_ms)


def under(w: Lesson, p: lm.Player, option: int) -> None:
    """Puts a character opposite a wagon as it will be when a ball thrown now lands."""
    p.x = min(1560.0, max(40.0, rounds.wagon_x(option, w.options, w.now + 50 - w.opens + rounds.THROW_MS)))


def answer(w: Lesson, p: lm.Player) -> tuple[int, float] | None:
    rec = w.game.track.get(p.id)
    return None if rec is None or rec[0] == 0 else (rec[0] - 1, rec[1] - w.opens)


def calm(w: Lesson) -> None:
    """No volleys in this round."""
    w.game.rule.plan.clear()


# ─────────────── the train ───────────────


def test_the_train_and_the_volleys_are_the_shared_ones():
    shared = json.loads(CASES_PATH.read_text(encoding="utf-8"))
    assert json.loads(json.dumps(build_cases())) == shared
    assert [rounds.volleys(t)[-1] + rounds.LOB_FLY_MS <= t * 1000 - 3500 for t in TIMES] == [True] * 4
    assert [len(rounds.volleys(t)) for t in TIMES] == [2, 4, 7, 12]


def test_every_wagon_can_be_reached_from_the_yard_and_the_letter_on_the_button_counts():
    rnd = random.Random(3)
    for _ in range(20_000):
        n, t, x = rnd.randint(2, 6), rnd.uniform(0, 30_000), rnd.uniform(40, 1560)
        shown = rounds.aim(x, n, t)
        assert all(40 <= rounds.wagon_x(i, n, t) <= 1560 for i in range(n))
        assert rounds.reaches(x, shown, n, t + rnd.uniform(40, 250))       # the room looks this much later


# ─────────────── the round in the room ───────────────


def test_the_yard_the_rows_and_running_before_the_start():
    w = Lesson("snow", 24)
    w.begin()
    change = [e for e in w.events if e["t"] == "map"]
    assert len(change) == 1 and change[0]["world"] == "snow" and change[0]["map"]["zones"] == []
    assert len(json.dumps(change[0], separators=(",", ":"))) <= 320
    st = w.game.state(False)
    assert st["kind"] == "snow" and "seed" not in st and st["chase"] is False
    ps = w.players
    assert {p.y for p in ps} == {780, 690, 600} and max(p.x for p in ps) - min(p.x for p in ps) > 1300
    assert min(math.hypot(a.x - b.x, a.y - b.y) for i, a in enumerate(ps) for b in ps[:i]) >= 60
    y = ps[0].y
    throw(w, ps[0], 0)
    w.room.push_commands(ps[1], 1, [(0, -127, 0)])
    w.to(w.opens + 100)
    assert ps[1].y == 690 - 13 and ps[0].y == y                             # one may walk
    assert answer(w, ps[0]) is None and not ps[0].mode_zone                 # a throw before the start is none


def test_a_throw_is_an_answer_and_every_screen_sees_it():
    w = Lesson("snow", 2)
    w.begin()
    calm(w)
    p, other = w.players
    w.to(w.opens + 1000)
    under(w, p, 2)
    throw(w, p, 2)
    w.step()
    assert answer(w, p) == (2, 1000)                                        # the moment it reached the room
    assert w.room.flags(p) >> lm.ZONE_SHIFT == 3 and w.room.flags(p) & rounds.F_THROW
    assert w.room.flags(other) >> lm.ZONE_SHIFT == 0 and w.room.zones() == {}
    w.to(w.now + 250)
    assert w.room.flags(p) & rounds.F_THROW
    w.step()
    assert not w.room.flags(p) & rounds.F_THROW and w.room.flags(p) >> lm.ZONE_SHIFT == 3
    assert not [e for e in w.events if e.get("t") == "ev"] and w.states == 1
    assert w.play() == [{"p": pid(0), "c": 2, "e": 1000}]


def test_a_throw_far_from_the_wagon_does_not_count_and_costs_nothing():
    w = Lesson("snow", 1)
    w.begin()
    calm(w)
    p = w.players[0]
    w.to(w.opens + 1000)
    p.x = 40.0                                                              # opposite wagon А
    throw(w, p, 3)
    w.step()
    assert answer(w, p) is None and not w.room.flags(p) & rounds.F_THROW
    throw(w, p, 5)                                                          # no such wagon
    w.step()
    throw(w, p, 0)
    w.step()
    assert answer(w, p) == (0, 1100)


def test_a_press_of_one_command_two_in_one_tick_and_presses_at_zero():
    # one command, then the stick alone: counted
    w = Lesson("snow", 4)
    w.begin()
    calm(w)
    a, b, c, d = w.players
    w.to(w.opens + 2000)
    under(w, a, 1)
    w.room.push_commands(a, 1, [(0, 0, 2), (127, 0, 0), (127, 0, 0)])
    # two commands applied in one tick, the button in the first of them: the throw is not lost, and it is one
    under(w, b, 1)
    w.room.push_commands(b, 1, [(0, 0, 0)] * 4)
    w.room.push_commands(b, 5, [(0, 0, 2), (0, 0, 0)])
    assert len(b.queue) > lm.CATCH_UP_ABOVE
    throws = []
    for _ in range(10):
        w.step()
        throws.append(bool(w.room.flags(b) & rounds.F_THROW))
    assert answer(w, a) == (1, 2000) and answer(w, b) == (1, 2000) and sum(throws) == rounds.THROW_TICKS
    # the last millisecond counts; one that was on its way at zero too, for as long as a step may be, and no later one
    w.to(w.closes - 50)
    under(w, c, 1)
    under(w, d, 1)
    throw(w, c, 1, w.closes - 1)
    throw(w, d, 1, w.closes + rounds.LATE_MS - 1)
    throw(w, b, 2, w.closes + rounds.LATE_MS)
    got = {x["p"]: (x["c"], x["e"]) for x in w.play()}
    assert got[pid(2)] == (1, 14_999) and got[pid(3)] == (1, 15_000) and got[pid(1)] == (1, 2000)
    assert not any(w.room.flags(p) & rounds.F_THROW for p in w.players)     # no arm stays up in the result


def test_two_presses_of_one_tick_are_one_throw_and_the_next_waits():
    w = Lesson("snow", 1)
    w.begin()
    calm(w)
    p = w.players[0]
    w.to(w.opens + 1000)
    under(w, p, 0)
    throw(w, p, 0)
    w.step()
    under(w, p, 1)
    throw(w, p, 1)                                                          # 50 ms later: the hand is empty
    w.step()
    assert answer(w, p) == (0, 1000)
    w.to(w.opens + 1000 + rounds.COOL_MS - 100)
    under(w, p, 1)
    throw(w, p, 1)                                                          # a second on the phone, 0.9 s here
    w.step()
    assert answer(w, p) == (1, 1900)


def test_the_last_throw_counts_and_a_second_into_the_same_wagon_keeps_its_time():
    w = Lesson("snow", 1)
    w.begin()
    calm(w)
    p = w.players[0]
    for at, option, wanted in ((1000, 1, (1, 1000)), (3000, 1, (1, 1000)), (5000, 2, (2, 5000)), (7000, 1, (1, 7000))):
        w.to(w.opens + at)
        under(w, p, option)
        throw(w, p, option)
        w.step()
        assert answer(w, p) == wanted


def bury(w: Lesson, p: lm.Player) -> int:
    """A volley on this character alone; the room ms it landed."""
    w.game.rule.flying.append((w.now + 50, [[round(p.x), round(p.y)]]))
    w.step()
    assert w.room.flags(p) & lm.F_FROZEN and w.room.flags(p) & lm.F_CAUGHT
    return w.now


def test_the_snow_takes_the_answer_and_the_same_wagon_gives_it_back_to_the_millisecond():
    w = Lesson("snow", 2, time_s=30)
    w.begin()
    calm(w)
    p, q = w.players
    w.to(w.opens + 1000)
    for who in (p, q):
        under(w, who, 2)
        throw(w, who, 2, w.now + 37.5)
        who.y = 600 if who is p else 820
    w.step()
    assert answer(w, p) == answer(w, q) == (2, 1037.5)
    w.to(w.opens + 4000)
    at = bury(w, p)
    assert answer(w, p) is None and p.mode_zone == 0 and w.room.flags(p) >> lm.ZONE_SHIFT == 0
    assert answer(w, q) == (2, 1037.5)                                      # 220 units away: untouched
    throw(w, p, 2)
    w.step()
    assert answer(w, p) is None                                             # under the snow nobody throws
    w.to(at + rounds.BURY_MS)
    assert not w.room.frozen(p)
    under(w, p, 2)
    throw(w, p, 2)
    w.step()
    assert answer(w, p) == (2, 1037.5) and p.mode_zone == 3
    # safe for 2 s after getting up, then the snow can come again; another wagon counts from its own throw
    w.game.rule.flying.append((w.now + 50, [[round(p.x), round(p.y)]]))
    w.step()
    assert not w.room.frozen(p)
    w.to(at + rounds.BURY_MS + rounds.BURY_SAFE_MS)
    at = bury(w, p)
    w.to(at + rounds.BURY_MS)
    under(w, p, 0)
    throw(w, p, 0)
    w.step()
    assert answer(w, p) == (0, w.now - 50 - w.opens)
    w.to(w.now + 1000)
    under(w, p, 2)
    throw(w, p, 2)
    w.step()
    assert answer(w, p) == (2, w.now - 50 - w.opens)                        # the first time was given up with the change


def test_the_answer_can_be_kept_under_the_snow(monkeypatch):
    monkeypatch.setattr(rounds, "BURY_CLEARS", False)
    w = Lesson("snow", 1)
    w.begin()
    calm(w)
    p = w.players[0]
    w.to(w.opens + 1000)
    under(w, p, 1)
    throw(w, p, 1)
    w.step()
    bury(w, p)
    assert answer(w, p) == (1, 1000) and p.mode_zone == 2


def test_a_volley_tells_where_it_lands_and_aims_at_crowds():
    w = Lesson("snow", 24)
    w.begin()
    for i, p in enumerate(w.players):
        p.x, p.y = (300 + 20 * (i % 4), 600 + 25 * (i // 4)) if i < 16 else (700 + 100 * (i - 16), 800)
    ghost = w.players[20]
    ghost.mode_flags |= lm.F_GHOST
    w.to(w.opens + 2500)
    lob = [e for e in w.events if e.get("k") == "lob"]
    assert len(lob) == 1 and lob[0]["land"] - lob[0]["at"] == 1400 and lob[0]["at"] == w.opens + 2500
    assert len(lob[0]["s"]) == 3 and lob[0]["s"][0][0] < 400                # the crowd first
    for i, a in enumerate(lob[0]["s"]):
        assert all(math.dist(a, b) > 219 for b in lob[0]["s"][:i])
    ghost.x, ghost.y = lob[0]["s"][0]
    w.to(lob[0]["land"])
    down = [p for p in w.players if w.room.frozen(p)]
    for p in w.players:
        near = min(math.dist((p.x, p.y), s) for s in lob[0]["s"])
        assert w.room.frozen(p) == (near < rounds.LOB_R and p is not ghost)
    assert len(down) >= 8


def test_a_lob_event_stays_small():
    w = Lesson("snow", 60, options=6, time_s=30)
    w.room.tick = 3 * 3600 * lm.TICK_HZ                                     # three hours into the game: long numbers
    w.begin()
    w.to(w.closes)
    size = [len(json.dumps(e, separators=(",", ":")).encode()) for e in w.events if e.get("k") == "lob"]
    print(f"\nlob: {len(size)} volleys, {min(size)}-{max(size)} bytes")
    assert len(size) == 12 and max(size) <= 130


def test_nobody_is_moved_by_the_result_and_everyone_waits():
    w = Lesson("snow", 6)
    w.begin()
    calm(w)
    w.to(w.opens + 1000)
    for i, p in enumerate(w.players[:4]):
        under(w, p, i)
        throw(w, p, i)
    w.play()
    was = [(p.x, p.y) for p in w.players]
    assert w.game.apply(w.result(key=1), w.now)
    res = w.game.state(True)["res"]
    assert [(p.x, p.y) for p in w.players] == was and all(w.room.frozen(p) for p in w.players)
    assert sorted(res["fell"]) == [p.id for i, p in enumerate(w.players) if i != 1] and res["back_at"] == res["at"] + 3700
    assert [w.room.flags(p) >> lm.ZONE_SHIFT for p in w.players] == [1, 2, 3, 4, 0, 0]      # the wagons keep their load
    w.to(res["back_at"])
    assert not any(w.room.frozen(p) for p in w.players)
    w.game.set_phase("leaderboard")
    assert not any(p.mode_zone for p in w.players)


def test_a_reconnect_keeps_its_answer_and_one_who_comes_late_gets_a_free_place():
    w = Lesson("snow", 10)
    w.begin()
    calm(w)
    p = w.players[4]
    w.to(w.opens + 1000)
    under(w, p, 3)
    throw(w, p, 3)
    w.step()
    at = (p.x, p.y)
    w.room.set_connected(p, False)
    w.to(w.opens + 3000)
    assert w.join(4) is p and (p.x, p.y) == at and answer(w, p) == (3, 1000)
    late = w.join(11)
    assert min(math.hypot(late.x - o.x, late.y - o.y) for o in w.players if o is not late) > 100 and late.y >= 530
    assert {a["p"] for a in w.play()} == {pid(4)}


def test_a_tick_with_60_throwers_stays_under_2_ms():
    w = Lesson("snow", 60, options=6, time_s=30)
    w.begin()
    w.plan()
    w.to(w.opens)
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

    w.room.step = step                                                      # type: ignore[method-assign]
    gc.collect()
    gc.freeze()                                                             # the suite's heap is not the room's (test_live_mixed.py)
    try:
        w.to(w.closes - 100)
    finally:
        gc.unfreeze()
    cost.sort()
    print(f"\nsnow tick with 60 players (CPU): p50 {cost[len(cost) // 2]:.3f} ms, p99 {cost[int(len(cost) * 0.99)]:.3f} ms, "
          f"max {cost[-1]:.3f} ms")
    assert len(cost) > 500 and cost[int(len(cost) * 0.99)] <= 2.0


# ─────────────── a class of pupils ───────────────


def play_rounds(time_s: int, count: int, players: int = 24, options: int = 4) -> dict[str, float]:
    """``count`` rounds with scripted pupils: who has no answer at zero, who was buried and when."""
    silent = wrong = buried = late = 0
    for k in range(count):
        w = Lesson("snow", players, options=options, time_s=time_s, seed=k * 131 + 7, game_id=f"round-{time_s}-{k}")
        w.begin()
        wants = w.plan()
        down: dict[int, bool] = {}
        while w.decided is None:
            w.step()
            if w.now >= w.closes:
                continue
            for p in w.players:
                held = w.room.frozen(p)
                if held and not down.get(p.id):
                    buried += 1
                    late += w.now > w.closes - 3500
                down[p.id] = held
        got = {a["p"]: a["c"] for a in w.decided}
        silent += sum(p.pid not in got for p in w.players)
        wrong += sum(p.pid in got and got[p.pid] != wants[p.id] for p in w.players)
    n = count * players
    return {"silent": 100 * silent / n, "wrong": 100 * wrong / n, "buried": buried / n, "late": late}


@pytest.mark.parametrize("time_s", TIMES)
def test_a_class_has_its_answers_in_time(time_s):
    r = play_rounds(time_s, 15)
    print(f"\n{time_s} s: {r['silent']:.2f} % without an answer, {r['buried']:.2f} burials a pupil")
    assert r["silent"] <= 1.5 and r["wrong"] == 0 and r["late"] == 0 and r["buried"] > 0.05


if __name__ == "__main__":
    if "--write-cases" in sys.argv:
        CASES_PATH.write_text(json.dumps(build_cases(), separators=(",", ":")) + "\n", encoding="utf-8")
        print(f"wrote {CASES_PATH}")
    if "--rounds" in sys.argv:
        number = int(sys.argv[sys.argv.index("--rounds") + 1])
        for seconds in TIMES:
            r = play_rounds(seconds, number)
            print(f"{seconds} s, {number} rounds of 24: {r['silent']:.2f} % without an answer (wanted 1 or less), "
                  f"{r['wrong']:.2f} % in another wagon, {r['buried']:.2f} burials a pupil, in the last 3.5 s {r['late']}", flush=True)
