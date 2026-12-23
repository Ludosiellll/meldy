"""Bots for the movement rounds (LOCAL ONLY: the local games of live_stand_local.py and live_mixed_local.py, and the
tests that play hundreds of rounds in the room). One ``Pupil`` plays the four kinds as pupils do: some run at once and
think on the way, a quarter stands and thinks first, some are careful, some clumsy, some never look at the red rings.
``BotPhone`` is a pupil's phone: it reads what the room sends and makes one command a tick.

A pupil sees what a phone gets: its own place, the monsters, the rings of the snowballs in the air and the round's
``state``; bars, balls and wagons come from the same formulas the screens draw them with.
"""
from __future__ import annotations

import asyncio
import json
import math
import random
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import live_move as lm  # noqa: E402
import live_move_rounds as rounds  # noqa: E402

Command = tuple[int, int, int]              # joystick x, y and buttons, as lm.encode_input takes them


@dataclass
class Seen:
    """What a phone shows its owner at one moment."""

    t: float                                                   # room ms
    x: float
    y: float
    held: bool = False
    hunters: list[tuple[float, float]] = field(default_factory=list)
    rings: list[dict[str, Any]] = field(default_factory=list)  # the «lob» events so far


def stick(dx: float, dy: float, push: float = 1.0) -> Command:
    d = math.hypot(dx, dy) or 1.0
    return round(127 * push * dx / d), round(127 * push * dy / d), 0


def choose(rnd: random.Random, n: int, keys: list[int], skill: float, idle: float = 0.06) -> int | None:
    """What a pupil answers: a right option with probability ``skill``, a few answer nothing, the rest are wrong."""
    roll = rnd.random()
    if roll < skill:
        return rnd.choice(keys)
    if roll > 1 - idle:
        return None
    return rnd.choice([z for z in range(n) if z not in keys] or keys)


def spot_in(rect: list[float], rnd: random.Random) -> tuple[float, float]:
    """A place inside a zone, away from its edges."""
    x, y, w, h = rect
    return x + 50 + rnd.random() * (w - 100), y + 40 + rnd.random() * (h - 80)


class Pupil:
    """``keen``: always at once, careful and on time (a game where everybody is right). ``sees``: ms between two
    looks that can tell a run from a stop; over a socket a character answers its stick some ticks late."""

    def __init__(self, rnd: random.Random, keen: bool = False, sees: int = 50) -> None:
        self.rnd = rnd
        self.keen = keen
        self.sees = sees
        self.kind = "stand"
        self.option: int | None = None

    def begin(self, st: dict[str, Any], option: int | None, now: float) -> None:
        """A new round: ``st`` is the room's state message, ``option`` what this pupil will answer (None: nothing)."""
        rnd = self.rnd
        self.kind = st.get("kind") or ("chase" if st.get("chase") else "stand")
        self.option = option
        self.n = len(st["q"]["options"])
        self.opens, self.closes = st["opens"], st["closes"]
        self.time_s = round((self.closes - self.opens) / 1000)
        t = self.time_s
        self.manner = "careful" if self.keen else rnd.choices(["straight", "careful", "clumsy"], [0.5, 0.3, 0.2])[0]
        self.waits = not self.keen and rnd.random() < 0.25                     # stands and thinks first
        self.knows = self.opens + 1000 * (0.7 if self.keen else max(0.5, rnd.gauss(t * 0.3, t * 0.13)))
        self.starts = self.knows if self.waits else self.opens + 1000 * rnd.uniform(0.25, 0.7)
        self.turn = 0.0                                                        # a clumsy one's wandering, rad
        self.count = 0
        self.last: tuple[float, float, float] | None = None                    # when and where it was seen running
        self.aside = 0                                                         # commands left of a step round a post
        if self.kind in ("stand", "chase"):
            self._begin_arena(now)
        elif self.kind == "track":
            self._begin_track(st)
        else:
            self._begin_snow()

    def command(self, s: Seen) -> Command | None:
        """This moment's command, None when the stick rests."""
        if s.t >= self.closes - 100:
            return None                                                        # zero: the stick is let go
        move = {"stand": self._arena, "chase": self._arena, "track": self._track, "snow": self._snow}[self.kind](s)
        if move is None:
            return None
        self.count += 1
        if self.manner == "clumsy" and self.kind != "snow" and move[2] == 0:
            if self.count % 8 == 0:
                self.turn = self.rnd.gauss(0, 0.5)
            c, d = math.cos(self.turn), math.sin(self.turn)
            return round(0.75 * (move[0] * c - move[1] * d)), round(0.75 * (move[0] * d + move[1] * c)), 0
        return move

    # ── «Встань на ответ», «Убеги от Дедлайна» ──

    def _begin_arena(self, now: float) -> None:
        rnd = self.rnd
        zones = rounds.ARENA["zones"]
        self.goal = spot_in(zones[self.option]["rect"], rnd) if self.option is not None else None
        # on the floor one may run before the start: most do, some think first, a few change their mind on the way
        early = self.keen or rnd.random() < 0.8
        self.starts = now + (rnd.uniform(0, 1200) if early else rnd.uniform(3000, 8000))
        self.second: tuple[float, tuple[float, float]] | None = None
        if self.goal is not None and self.n > 1 and not self.keen and rnd.random() < 0.12:
            other = rnd.choice([z for z in range(self.n) if z != self.option])
            self.second = (now + rnd.uniform(3000, 7000), self.goal)
            self.goal = spot_in(zones[other]["rect"], rnd)

    def _arena(self, s: Seen) -> Command | None:
        if self.second is not None and s.t >= self.second[0]:
            self.goal, self.second = self.second[1], None
        if s.held or s.t < self.starts:
            return None
        for hx, hy in s.hunters:
            d = math.hypot(s.x - hx, s.y - hy)
            if d < 150 and self.manner != "clumsy":
                # away from it and round it, not into the wall
                ax, ay = (s.x - hx) / (d or 1), (s.y - hy) / (d or 1)
                side = 1 if (800 - s.x) * -ay + (520 - s.y) * ax >= 0 else -1
                return stick(ax - ay * 0.8 * side, ay + ax * 0.8 * side)
        if self.goal is None:
            return None
        dx, dy = self.goal[0] - s.x, self.goal[1] - s.y
        if math.hypot(dx, dy) < 24:
            return None
        cx, cy = s.x - rounds.STAGE[0], s.y - rounds.STAGE[1]
        if math.hypot(cx, cy) < 130:                                           # round the stage, not into it
            dx, dy = dx + cx * 1.5, dy + cy * 1.5
        return stick(dx, dy)

    # ── «Полоса препятствий» ──

    def _begin_track(self, st: dict[str, Any]) -> None:
        rnd = self.rnd
        self.course = rounds.course(self.time_s, self.n)
        self.balls = rounds.ball_plan(self.course, st["seed"])
        bay = (rounds.TRACK_W - 40) / self.n
        self.bay = bay
        self.pen_x = 20 + bay * ((self.option or 0) + 0.5)
        self.stand_x = self.pen_x + rnd.uniform(-0.3, 0.3) * bay
        self.stand_y = rnd.uniform(300, 520)

    def _pen(self, x: float, y: float) -> int:
        """1 + the pen a place is in, or 0."""
        return min(self.n, int((x - 20) / self.bay) + 1) if y < rounds.GATE_Y + 20 else 0

    def _track(self, s: Seen) -> Command | None:
        if s.held or s.t < self.starts:
            self.last = None
            return None
        t = s.t - self.opens
        if self.option is None:
            tx, ty = s.x, rounds.GATE_Y + 220                                  # never makes up its mind
        elif s.t < self.knows:
            tx, ty = s.x, rounds.GATE_Y + 120                                  # runs while thinking
        else:
            near = abs(s.x - self.pen_x) < self.bay * 0.35
            tx = self.pen_x if s.y > rounds.GATE_Y + 40 else self.stand_x
            ty = self.stand_y if near or s.y < rounds.GATE_Y else rounds.GATE_Y + 60
        if self.option is not None and self._pen(s.x, s.y) not in (0, self.option + 1):
            tx, ty = s.x, rounds.GATE_Y + 80                                   # out of a wrong pen first
        dx, dy = tx - s.x, ty - s.y
        if math.hypot(dx, dy) < 10:
            self.last = None
            return None
        if self.last is None:
            self.last = (s.t, s.x, s.y)
        elif s.t >= self.last[0] + self.sees:
            if math.hypot(s.x - self.last[1], s.y - self.last[2]) < 1:
                self.aside = 8                                                 # a post in the way
                self.side = self.rnd.choice((-1, 1))
            self.last = (s.t, s.x, s.y)
        if self.aside:
            self.aside -= 1
            return stick(self.side, -0.3)
        if self.manner == "careful" and s.y > rounds.GATE_Y + 40:
            for left_ms, bx in self.balls:
                if t < left_ms + 300:
                    continue
                by = rounds.ball_y(self.course, left_ms, max(t, left_ms + rounds.FLY_MS))
                if 0 < s.y - by < 320 and abs(bx - s.x) < 110:
                    if 80 < s.x < rounds.TRACK_W - 80:
                        return stick(1 if s.x >= bx else -1, -0.4)
                    return stick(1 if s.x < rounds.TRACK_W / 2 else -1, -0.4)
            d = math.hypot(dx, dy)
            step = lm.PLAYER_SPEED / lm.TICK_HZ
            ahead = [(s.x + dx / d * step * j, s.y + dy / d * step * j, t + 50 * j) for j in range(1, 14)]
            if any(rounds.strike(self.course, (), *a) for a in ahead) and not any(rounds.strike(self.course, (), s.x, s.y, a[2]) for a in ahead):
                self.last = None
                return None                                                    # lets the bar pass
        return stick(dx, dy)

    # ── «Снежки» ──

    def _begin_snow(self) -> None:
        rnd = self.rnd
        self.notice = 300 if self.keen else rnd.choices([350, 800, 9000], [0.5, 0.35, 0.15])[0]   # ms to see a ring
        self.again = 1000 * min(6, max(0.3, rnd.lognormvariate(-0.2, 0.7)))    # to throw again after the snow
        self.row_y = rnd.uniform(560, 850)
        self.off = rnd.uniform(-0.4, 0.4) * rounds.wagon_gap(self.n)
        self.thrown = False
        self.next_throw = 0.0

    def _snow(self, s: Seen) -> Command | None:
        if s.held:
            if self.thrown:
                self.thrown = False
                self.next_throw = 0.0
            self.next_throw = max(self.next_throw, s.t + self.again)
            return None
        if s.t < self.opens - 2000 + (self.starts - self.opens):
            return None
        t = s.t - self.opens
        knows = self.option is not None and s.t >= self.knows
        tx = rounds.wagon_x(self.option, self.n, t + rounds.THROW_MS) + self.off if knows else s.x
        ty = self.row_y
        for ring in s.rings:
            if ring["at"] + self.notice < s.t < ring["land"]:
                for x, y in ring["s"]:
                    if math.hypot(s.x - x, s.y - y) < rounds.LOB_R + 25:
                        tx = s.x + (200 if s.x >= x else -200)
                        ty = s.y + (s.y - y) * 2
        dx, dy = tx - s.x, ty - s.y
        go = stick(dx, dy) if math.hypot(dx, dy) > 13 else (0, 0, 0)
        if knows and s.t >= self.next_throw and (not self.thrown or self.rnd.random() < 0.02) \
                and rounds.aim(s.x, self.n, t) == self.option:
            self.thrown = True
            self.next_throw = s.t + rounds.COOL_MS + self.rnd.uniform(0, 400)
            return go[0], go[1], self.option + 1
        return go if go != (0, 0, 0) else None


class BotPhone:
    """A pupil's phone behind a socket: ``take`` every message, ``command`` once a tick. ``answers(st)`` gives what the
    pupil goes for in the round of this state. Between the rounds of a full game it strolls about."""

    #: over a socket a character answers its stick some ticks late: it takes this long to see that a post stops it
    SEES_MS = 400

    def __init__(self, rnd: random.Random, answers: Callable[[dict[str, Any]], int | None], keen: bool = False) -> None:
        self.rnd = rnd
        self.answers = answers
        self.pupil = Pupil(rnd, keen, self.SEES_MS)
        self.you: int | None = None
        self.state: dict[str, Any] | None = None
        self.seen: Seen | None = None
        self.rings: list[dict[str, Any]] = []
        self.qi = -1
        self.goal: tuple[float, float] | None = None
        self.goal_until = 0.0

    def take(self, message: str | bytes) -> None:
        if isinstance(message, bytes):
            snap = lm.decode_snapshot(message)
            me = next((e for e in snap["ents"] if e[0] == self.you), None) if snap else None
            if me is not None:
                self.rings = [r for r in self.rings if r["land"] > snap["t"]]
                self.seen = Seen(snap["t"], me[1] / lm.Q, me[2] / lm.Q, bool(me[3] & lm.F_FROZEN),
                                 [(e[1] / lm.Q, e[2] / lm.Q) for e in snap["ents"] if e[3] & 0b11 == lm.KIND_NPC], self.rings)
            return
        obj = json.loads(message)
        if obj.get("t") == "welcome":
            self.you = obj.get("you")
        elif obj.get("t") == "stand" and obj.get("k") == "state":
            self.state = obj
        elif obj.get("k") == "lob":
            self.rings.append(obj)

    def command(self) -> Command | None:
        st, seen = self.state, self.seen
        if st is None or seen is None or st.get("round") == "tap":
            return None
        if st["phase"] in ("countdown", "open"):
            if st["qi"] != self.qi:
                self.qi = st["qi"]
                self.pupil.begin(st, self.answers(st), seen.t)
            return self.pupil.command(seen)
        if st["phase"] == "ended" or "round" in st or (st["phase"] == "reveal" and st["floor"] == "down"):
            return None                                    # in a battle everyone goes back to the buttons
        return self._stroll(seen, rounds.RULES[st.get("kind") or "stand"].world == "arena")

    def _stroll(self, s: Seen, arena: bool) -> Command | None:
        if s.t > self.goal_until:
            self.goal_until = s.t + self.rnd.uniform(1500, 4500)
            if self.rnd.random() < 0.35:
                self.goal = None
            elif arena:
                self.goal = (self.rnd.uniform(80, 1520), self.rnd.uniform(200, 840))
            else:
                self.goal = (s.x + self.rnd.uniform(-200, 200), s.y + self.rnd.uniform(-150, 150))
        if self.goal is None or math.hypot(self.goal[0] - s.x, self.goal[1] - s.y) < 24:
            return None
        return stick(self.goal[0] - s.x, self.goal[1] - s.y)


async def drive(ws: Any, phone: BotPhone) -> None:
    """The phone's side of one connection: a command a tick, however late the loop wakes up, and a ping every 2 s (a
    socket silent for 15 s is dropped)."""
    seq = 0
    due = last_ping = time.monotonic()
    while True:
        due += 1 / lm.TICK_HZ
        await asyncio.sleep(max(0.0, due - time.monotonic()))
        now = time.monotonic()
        if now - due > 0.2:
            due = now                                      # the machine stood still: the time is dropped, not caught up
        if now - last_ping > 2.0:
            last_ping = now
            await ws.send(json.dumps({"t": "ping", "c": 0}))
        cmd = phone.command()
        if cmd is not None:
            seq += 1
            await ws.send(lm.encode_input(seq, [cmd]))
