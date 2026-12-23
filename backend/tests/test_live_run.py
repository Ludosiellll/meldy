"""«Убеги от Дедлайна» in the room (live_move_rounds.ChaseRule, docs/live/MODE_RUN.md): «Дедлайн» leaves its stage and
hunts the class while the question runs; a catch throws the character off the zone it held, over a few ticks, and
holds it a moment; the hunters spread over the class and go back before zero, and the round is decided by the zones.

    python backend/tests/test_live_run.py --rounds 60      the acceptance run (the suite plays 4 rounds a class)
"""
import json
import math
import random
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import live_move as lm  # noqa: E402
import live_move_mixed as mixed  # noqa: E402
import live_move_rounds as rounds  # noqa: E402
from live_rounds_fake import Lesson  # noqa: E402
from test_live_stand import CENTRE, World, pid  # noqa: E402


def to_chase(w: World) -> None:
    """Question 0 played and closed with everyone right (no ghosts), question 1 (a chase) announced."""
    for p in w.ps:
        w.put(p, 1)                                         # the key of question 0 is Б
    w.start()
    w.to_deadline()
    w.close()
    w.next()
    w.start()


def loose(w: World, ms: float = 50) -> lm.Npc:
    """The moment the hunters may catch, ``ms`` later; the first of them."""
    w.at(w.opens + rounds.HUNT_GRACE_MS + ms)
    return next(iter(w.room.npcs.values()))


def frozen(room: lm.Room, p: lm.Player) -> bool:
    return bool(room.flags(p) & lm.F_FROZEN)


def test_every_second_question_is_a_chase_and_the_state_says_so():
    w = World(4, chase=True)
    w.start()
    assert w.game.state(False)["chase"] is False
    w.at(w.opens + 1000)
    assert not w.room.npcs                                  # question 0: «Встань на ответ», nobody hunts
    w.to_deadline()
    w.close()
    w.next()
    w.start()
    st = w.game.state(False)
    assert st["chase"] is True and st["kind"] == "chase" and st["caught"] == 0
    assert not w.room.npcs                                  # not in the countdown
    w.at(w.opens + 50)
    assert len(w.room.npcs) == 1                            # out at the open: one hunter for four players
    hunter = next(iter(w.room.npcs.values()))
    assert hunter.speed == rounds.HUNT_SPEED and hunter.kind == "hunter"
    assert any(e.get("t") == "add" and e["e"][1] == lm.KIND_NPC for e in w.room.events)
    w.at(w.closes - rounds.HUNT_STOP_MS + 100)
    assert not w.room.npcs                                  # called back before zero
    assert any(e.get("t") == "del" and e["id"] == hunter.id for e in w.room.events)
    w.to_deadline()
    assert not w.room.npcs
    w.close()
    w.next()
    w.start()
    assert w.game.state(False)["chase"] is False            # question 2: «Встань на ответ» again


def test_more_hunters_for_a_bigger_class():
    assert [rounds.hunters_for(n) for n in (1, 12, 13, 24, 25, 60)] == [1, 1, 2, 2, 3, 3]


def test_the_hunters_warn_first_and_come_down_apart():
    w = World(30, chase=True)
    to_chase(w)
    w.at(w.opens + 50)
    down = [(n.x, n.y) for n in w.room.npcs.values()]
    assert len(down) == 3 and all(math.dist(a, b) >= rounds.HUNT_GAP for i, a in enumerate(down) for b in down[:i])
    w.put(w.ps[0], xy=(down[0][0], down[0][1] + 40))        # a pupil who runs right into one
    w.at(w.opens + rounds.HUNT_GRACE_MS)
    assert [(n.x, n.y) for n in w.room.npcs.values()] == down and w.game.catches == 0
    w.run(100)
    assert w.game.catches == 1


def test_a_catch_throws_the_character_off_its_zone_over_some_ticks_and_holds_it():
    w = World(4, chase=True)
    to_chase(w)
    p0 = w.ps[0]
    w.put(p0, 0)                                            # holds А
    for p in w.ps[1:]:
        w.put(p, 3)
        p.caught_until = 1 << 40                            # only p0 can be caught here
    hunter = loose(w)
    hunter.x, hunter.y = p0.x + 30, p0.y                    # right beside it
    before = (p0.x, p0.y)
    w.room.step()
    assert frozen(w.room, p0) and w.room.flags(p0) & lm.F_CAUGHT and w.game.catches == 1
    assert {"t": "ev", "k": "caught", "id": p0.id, "by": hunter.id} in w.room.events
    way = [before, (p0.x, p0.y)]
    for _ in range(14):
        w.room.step()
        way.append((p0.x, p0.y))
    steps = [math.dist(a, b) for a, b in zip(way, way[1:])]
    assert 8 <= sum(s > 0 for s in steps) <= 13 and max(steps) <= 55        # no jump: a flight the phones can follow
    assert way[-1][0] < before[0] and math.dist(way[-1], before) > 100      # away from the hunter, to its right
    assert w.room.map.zone_index(p0.x, p0.y) == 0                           # off А and off every zone
    w.run(rounds.CAUGHT_MS - 14 * 50)
    assert not frozen(w.room, p0)                           # it can run back
    assert w.room.tick < p0.caught_until                    # and is not caught again at once


def test_a_throw_never_crosses_a_wall_or_the_stage_and_its_steps_stay_short():
    m = lm.parse_map(rounds.ARENA)
    rnd = random.Random(4)
    sx, sy, sr = rounds.STAGE
    held = 0
    for _ in range(4000):
        x, y = lm.move_circle(m, rnd.uniform(40, 1560), rnd.uniform(180, 860), 0.0, 0.0, lm.PLAYER_R)
        a = rnd.uniform(0, 2 * math.pi)
        way = [(x, y)] + rounds.throw_path(m, x + 40 * math.cos(a), y + 40 * math.sin(a), x, y)
        assert 9 <= len(way) <= 14
        for (ax, ay), (bx, by) in zip(way, way[1:]):
            assert math.dist((ax, ay), (bx, by)) <= rounds.KNOCK_TICK
            assert 37 < bx < 1563 and 177 < by < 863 and math.dist((bx, by), (sx, sy)) > sr + lm.PLAYER_R - 2
        held += m.zone_index(*way[-1]) > 0
    assert held < 40                                        # it hardly ever ends in a zone


def test_ghosts_and_held_characters_are_not_hunted():
    w = World(2, chase=True)
    to_chase(w)
    hunter = loose(w)
    p0, p1 = w.ps
    p0.mode_flags |= lm.F_GHOST
    assert not w.game.can_chase(w.room, hunter, p0)
    p1.frozen_until = w.room.tick + 10
    assert not w.game.can_chase(w.room, hunter, p1)
    p1.frozen_until = 0
    assert w.game.can_chase(w.room, hunter, p1)


def test_the_one_caught_lately_is_spared_while_there_is_anybody_else():
    w = World(3, chase=True)
    to_chase(w)
    hunter = loose(w)
    near, far, ghost = w.ps
    ghost.mode_flags |= lm.F_GHOST
    w.put(near, xy=(hunter.x + 45, hunter.y))
    w.put(far, xy=(300.0, 520.0))
    w.room.step()
    assert w.game.catches == 1 and frozen(w.room, near)
    w.run(rounds.SAFE_MS)
    assert w.room.tick >= near.caught_until
    w.put(near, xy=(hunter.x + 60, hunter.y))
    w.room.step()
    assert hunter.target == far.id                          # twenty times farther, and still the next
    far.mode_flags |= lm.F_GHOST
    w.put(near, xy=(hunter.x + 60, hunter.y))
    w.room.step()
    assert hunter.target == near.id                         # nobody else is left


def test_two_hunters_take_two_prey_and_one_that_stays_about_runs_to_the_farthest():
    w = World(20, chase=True)
    to_chase(w)
    a = loose(w)
    b = [n for n in w.room.npcs.values() if n is not a][0]
    for i, p in enumerate(w.ps):
        w.put(p, xy=(1400.0, 300.0) if i == 0 else (300.0 + 10 * i, 520.0))
    b.x, b.y = a.x + 10, a.y
    w.room.step()
    assert a.target != b.target and {a.target, b.target} <= {p.id for p in w.ps}
    w.run(1000)
    assert math.dist((a.x, a.y), (b.x, b.y)) >= rounds.HUNT_GAP - 15
    # a hunter with nobody it can reach stays about; three seconds later it is sent right across the floor
    rule = w.game.rule
    w.room.remove_npcs()
    n = w.room.add_npc("hunter")
    n.speed = 0.0
    n.x, n.y = 300.0, 300.0
    start = w.room.tick
    while not rule.goals:
        w.room.step()
    assert (w.room.tick - start) * 50 == pytest.approx(rounds.STUCK_MS, abs=100) and rule.goals[n.id][0] == w.ps[0].id
    w.room.step()
    assert n.target == w.ps[0].id


def test_the_number_of_catches_goes_out_once_a_second_at_most():
    w = World(8, chase=True)
    to_chase(w)
    hunter = loose(w, 1000)
    changes = w.changes
    for p in w.ps[:4]:
        hunter.paused_until = 0
        hunter.x, hunter.y = p.x + 20, p.y
        w.room.step()
    assert w.game.catches >= 3 and w.changes <= changes + 1
    w.run(1000)
    assert w.changes == changes + 2 and w.game.state(False)["caught"] == w.game.catches


def test_the_round_is_decided_by_where_they_stand_at_zero():
    w = World(3, chase=True)
    to_chase(w)
    p0, p1, p2 = w.ps
    w.at(w.opens + 1000)
    w.put(p0, 2)                                            # the key of question 1 is В
    w.put(p1, 0)
    w.put(p2)
    for p in w.ps:
        p.caught_until = 1 << 40
    qi, answers = w.to_deadline()
    assert qi == 1
    assert {a["p"]: a["c"] for a in answers} == {pid(0): 2, pid(1): 0}
    res = w.close()
    assert {r["p"]: r["ok"] for r in res["rows"]}[pid(0)] is True


def test_a_mixed_game_from_before_the_new_places_hunts_in_every_second_movement_round():
    g = mixed.MixedGame(every=3, q_count=12, rounds=[2, 5, 8, 11])
    assert [g.kind_for(qi) for qi in (2, 5, 8, 11)] == ["stand", "chase", "stand", "chase"]


# ─────────────── a class of pupils ───────────────


def play_rounds(players: int, count: int, time_s: int = 15) -> dict[str, float]:
    """``count`` hunts with scripted pupils; every catch, every flight and every «state» looked at."""
    catches = again = early = close = ticks = own = 0
    longest = rate = most = 0.0
    for k in range(count):
        w = Lesson("chase", players, time_s=time_s, seed=k * 17 + 5, game_id=f"round-{k}")
        w.begin()
        wants = w.plan()
        rule = w.game.rule
        last: dict[int, int] = {}
        told: list[int] = []
        times: dict[int, int] = {}
        real = rule.on_catch

        def on_catch(game, npc, p):
            nonlocal again, early
            others = [o for o in w.players if o is not p and rule.can_chase(w.room, npc, o)
                      and w.now - last.get(o.id, -10**9) >= 6000]
            again += w.now - last.get(p.id, -10**9) < 6000 and bool(others)
            early += w.now < w.opens + 1200
            last[p.id] = w.now
            times[p.id] = times.get(p.id, 0) + 1
            real(game, npc, p)

        rule.on_catch = on_catch                            # type: ignore[method-assign]
        while w.decided is None:
            was = {p.id: (p.x, p.y) for p in w.players}
            states = w.states
            w.step()
            told += [w.now] * (w.states - states)
            for p in w.players:
                if w.room.frozen(p):
                    longest = max(longest, math.dist(was[p.id], (p.x, p.y)))
            npcs = list(w.room.npcs.values())
            for i, a in enumerate(npcs):
                for b in npcs[:i]:
                    ticks += 1
                    close += math.dist((a.x, a.y), (b.x, b.y)) < rounds.HUNT_GAP - 20
        catches += w.game.catches
        most = max([most, *times.values()])
        rate = max([rate, *(sum(t <= u < t + 1000 for u in told) for t in told)])
        got = {a["p"]: a["c"] for a in w.decided}
        own += sum(got.get(p.pid) == wants[p.id] for p in w.players)
    return {"catches": catches / count, "again": again, "early": early, "longest": longest, "rate": rate, "most": most,
            "close": 100 * close / max(1, ticks), "own": 100 * own / count / players}


@pytest.mark.parametrize("players", [3, 13, 30, 60])
def test_a_class_is_hunted_fairly(players):
    r = play_rounds(players, 4)
    print(f"\n{players} pupils: {json.dumps(r)}")
    assert r["again"] == 0 and r["early"] == 0 and r["longest"] <= 55 and r["rate"] <= 1
    assert r["catches"] >= 1 and r["close"] <= 5


def test_centres_of_the_zones_used_here_are_inside_them():
    m = lm.parse_map(rounds.ARENA)
    assert [m.zone_index(*CENTRE[i]) for i in range(4)] == [1, 2, 3, 4]


if __name__ == "__main__" and "--rounds" in sys.argv:
    for number in (4, 12, 24, 30, 60):
        print(number, "pupils:", json.dumps(play_rounds(number, int(sys.argv[sys.argv.index("--rounds") + 1]))), flush=True)
