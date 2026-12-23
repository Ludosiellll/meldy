"""Which kind a movement round is (live_move_rounds.kind_of, docs/live/MOVE.md): «Все по очереди», a chosen kind, and
the gate that keeps a screen from before the new places on the arena. The gate is checked where it lives, in
StandMode/MixedMode with the sockets of a room."""
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import live_move as lm  # noqa: E402
import live_move_mixed as mixed  # noqa: E402
import live_move_rounds as rounds  # noqa: E402
import live_move_stand as stand  # noqa: E402
from live_rounds_fake import GAME, Lesson  # noqa: E402

SETTINGS = ("mix", "stand", "chase", "track", "snow")
GAMES = [f"00000000-0000-4000-8000-0000000000{i:02d}" for i in range(12)]


def test_all_in_turn_plays_every_kind_and_never_begins_with_the_hunt():
    firsts = set()
    for g in GAMES:
        turn = [rounds.kind_of(i, "mix", g, True) for i in range(8)]
        assert sorted(turn[:4]) == ["chase", "snow", "stand", "track"] and turn[4:] == turn[:4]
        assert turn[0] != "chase" and turn == [rounds.kind_of(i, "mix", g, True) for i in range(8)]
        assert [rounds.kind_of(i, "mix", g, False) for i in range(4)] == ["stand", "chase", "stand", "chase"]
        firsts.add(turn[0])
    assert firsts == {"stand", "track", "snow"}


def test_a_kind_that_is_not_ready_is_never_played(monkeypatch):
    monkeypatch.setattr(rounds, "KINDS_READY", ("stand", "chase"))
    for g in GAMES:
        for s in SETTINGS + ("lava", ""):
            assert {rounds.kind_of(i, s, g, True) for i in range(8)} <= {"stand", "chase"}


# ─────────────── the gate ───────────────


def runner(hosts: list[bool], phones: list[bool]) -> SimpleNamespace:
    def conn(role: str, worlds: bool) -> SimpleNamespace:
        return SimpleNamespace(role=role, worlds=worlds, player=None, send_text=lambda _t: None)

    return SimpleNamespace(game_id=GAME, hosts=[conn("host", w) for w in hosts],
                           conns={i: conn("player", w) for i, w in enumerate(phones)}, send_events=lambda: None)


def mode_of(kind: str, setting: str | None, hosts: list[bool], phones: list[bool]) -> stand.StandMode:
    state = {"q_count": 8, "settings": {"time_s": 15, **({"round_kind": setting} if setting else {})},
             "mixed": {"every": 2, "rounds": [1, 3, 5, 7]}}
    r = runner(hosts, phones)
    mode = (stand.StandMode if kind == "stand" else mixed.MixedMode)(r, state, None)
    for h in r.hosts:
        mode.greet(h)
    return mode


def played(mode: stand.StandMode) -> set[str]:
    return {mode.game.kind_for(qi) for qi in ((1, 3, 5, 7) if mode.kind == "mixed" else range(8))}


@pytest.mark.parametrize("game", ["stand", "mixed"])
@pytest.mark.parametrize("setting", [None, *SETTINGS])
def test_a_projector_from_before_the_places_never_leaves_the_arena(game, setting):
    for hosts in ([False], [True, False]):                      # a second old tab is enough
        for phones in ([], [True, True], [True, False]):
            mode = mode_of(game, setting, hosts, phones)
            assert played(mode) <= {"stand", "chase"}
            assert set(mode.game.kinds()) <= {"stand", "chase"}
            assert mode.game.hello()["kinds"] == mode.game.kinds()


@pytest.mark.parametrize("game", ["stand", "mixed"])
def test_an_old_phone_keeps_the_turn_on_the_arena_but_not_the_teachers_choice(game):
    every = {"stand", "track", "snow", "chase"}
    assert played(mode_of(game, None, [True], [True, True])) == played(mode_of(game, "mix", [True], [])) == every
    old = mode_of(game, "mix", [True], [True, False])
    assert played(old) == {"stand", "chase"} and set(old.game.kinds()) == every      # it may leave any minute
    for kind in SETTINGS[1:]:
        assert played(mode_of(game, kind, [True], [True, False])) == {kind}


def test_the_projectors_last_word_holds_while_it_reloads():
    mode = mode_of("stand", "track", [True], [True])
    mode.runner.hosts.clear()
    assert played(mode) == {"track"}
    mode = mode_of("stand", "track", [False], [True])
    mode.runner.hosts.clear()
    assert played(mode) == {"stand", "chase"}


# ─────────────── what goes over the wire ───────────────


def test_the_welcome_and_the_map_event_name_the_world():
    w = Lesson("snow", 1)
    assert w.room.place()["world"] == "arena" and [z["id"] for z in w.room.place()["map"]["zones"]] == list("АБВГДЕ")
    w.begin()
    assert w.room.place()["world"] == "snow"
    bare = lm.Room("g")
    assert "world" not in bare.place()                          # a room without a mode
    bare.set_map(lm.default_map())
    assert bare.events[-1]["t"] == "map" and "world" not in bare.events[-1]


def test_the_state_says_the_kind_while_the_class_stands_in_its_place():
    w = Lesson("snow", 2)
    assert "kind" not in w.game.state(False)                    # the lobby
    w.begin()
    assert w.game.state(True)["kind"] == "snow" and "seed" not in w.game.state(True)
    w.play()
    w.game.apply(w.result(0), w.now)
    for phase in ("leaderboard", "podium"):
        w.game.set_phase(phase)
        assert w.game.state(False)["kind"] == "snow"
    w.game.set_phase("lobby")
    assert "kind" not in w.game.state(False)


def test_a_round_that_was_over_before_the_room_came_is_shown_on_the_arena():
    w = Lesson("track", 2)
    w.begin(elapsed_ms=20_000)
    assert w.game.state(True)["kind"] == "stand" and w.room.world == "arena"
