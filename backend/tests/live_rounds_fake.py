"""A class in the real room without sockets and without a database: ``live_move_stand.StandGame`` with one chosen kind
of round, played by the pupils of scripts/live_bots.py or moved by hand. Rounds run as fast as the machine allows, the
room's clock is its ticks. ``Phone`` puts one of those pupils behind a real socket."""
from __future__ import annotations

import asyncio
import random
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

import live_move as lm  # noqa: E402
import live_move_stand as stand  # noqa: E402
from live_bots import BotPhone, Pupil, Seen, drive  # noqa: E402

GAME = "0b1e3c1e-0000-4000-8000-000000000001"


def pid(i: int) -> str:
    return f"00000000-0000-4000-8000-{i:012d}"


class Lesson:
    def __init__(self, kind: str, players: int, *, options: int = 4, time_s: int = 15, seed: int = 1,
                 game_id: str = GAME) -> None:
        self.rnd = random.Random(seed)
        self.options = options
        self.game = stand.StandGame(time_s=time_s, q_count=8, game_id=game_id, round_kind=kind)
        self.game.screens = lambda: (True, True)
        self.room = lm.Room(game_id, stand.arena_map(), hooks=self.game, world="arena")
        self.game.room = self.room
        self.decided: list[dict[str, Any]] | None = None
        self.states = 0                                     # «state» messages the room asked for
        self.events: list[dict[str, Any]] = []              # everything the room sent since the round began
        self.game.on_decide = self._decide
        self.game.on_change = self._changed
        self.pupils: dict[int, Pupil] = {}
        for i in range(players):
            self.join(i)

    def _decide(self, _qi: int, answers: list[dict[str, Any]]) -> None:
        self.decided = answers

    def _changed(self) -> None:
        self.states += 1

    def join(self, i: int) -> lm.Player:
        p, _ = self.room.add_player(pid(i), f"p{i}", None)
        self.game.on_player(p)
        return p

    @property
    def players(self) -> list[lm.Player]:
        return list(self.room.players.values())

    @property
    def now(self) -> int:
        return self.room.t_ms()

    def begin(self, countdown_ms: int = 3000, elapsed_ms: int = 0) -> None:
        """The next question. ``elapsed_ms``: the room learns of it this long after it opened."""
        self.decided = None
        self.events = []
        self.states = 0
        self.opens = self.now + countdown_ms - elapsed_ms - (countdown_ms if elapsed_ms else 0)
        self.closes = self.opens + self.game.time_s * 1000
        q = {"text": "?", "options": ["да"] * self.options}
        self.game.begin(self.game.qi + 1, q, self.opens, self.closes, self.now)
        self._collect()

    def plan(self, option: Any = "any", keen: bool = False) -> dict[int, int | None]:
        """Pupils for everyone; ``option``: a number or None for all, "any": at random. Returns who wants what."""
        wants = {}
        for p in self.players:
            pupil = self.pupils[p.id] = Pupil(random.Random(self.rnd.random()), keen)
            wants[p.id] = self.rnd.randrange(self.options) if option == "any" else option
            pupil.begin(self.game.state(False), wants[p.id], self.now)
        return wants

    def _collect(self) -> None:
        self.events += self.room.events
        self.room.events.clear()

    def step(self) -> None:
        if self.pupils:
            hunters = [(n.x, n.y) for n in self.room.npcs.values()]
            rings = [e for e in self.events if e.get("k") == "lob"]
            for p in self.players:
                cmd = self.pupils[p.id].command(Seen(self.now, p.x, p.y, self.room.frozen(p), hunters, rings))
                if cmd is not None:
                    self.room.push_commands(p, p.last_rx + 1, [cmd])
        self.room.step()
        self._collect()

    def to(self, ms: float) -> None:
        while self.now < ms:
            self.step()

    def play(self) -> list[dict[str, Any]]:
        """To the answers."""
        while self.decided is None:
            self.step()
        return self.decided

    def result(self, key: int) -> dict[str, Any]:
        """What the database would answer (nobody a ghost before): only what the room draws from."""
        got = {a["p"]: a for a in self.decided or []}
        rows = []
        for p in self.players:
            a = got.get(p.pid)
            ok = a is not None and a["c"] == key
            rows.append({"p": p.pid, "ok": ok, "c": a and a["c"], "ms": a and a["e"], "pts": 500 if ok else 0,
                         "ghost": not ok, "fell": not ok, "revived": False, "out": False, "total": 0, "place": 1})
        return {"qi": self.game.qi, "key": key, "counts": [], "active": len(rows), "rows": rows}



class Phone:
    """A pupil that plays over the test's socket (``client`` reads it and hands every message to ``tap``)."""

    def __init__(self, client: Any, i: int, choice: Any) -> None:
        self.phone = BotPhone(random.Random(i), lambda st: choice(st["qi"]), keen=True)
        self.phone.you = client.you
        client.tap = self.phone.take
        self.task = asyncio.get_running_loop().create_task(drive(client.ws, self.phone))

    def stop(self) -> None:
        self.task.cancel()
