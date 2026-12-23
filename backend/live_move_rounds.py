"""The four kinds of a movement round, one rule object each, and which kind a round is.

- ``stand``: «Встань на ответ» (docs/live/MODE_STAND.md). The answer is the zone a character stands in at zero.
- ``chase``: «Убеги от Дедлайна» (MODE_RUN.md). The same floor, and «Дедлайн» hunts the class while the round is open.
- ``track``: «Полоса препятствий» (MODE_TRACK.md). A run up to the gates past turning bars and rolling balls; the
  answer is the pen a character stands in at zero.
- ``snow``: «Снежки» (MODE_SNOW.md). A train of answers goes to and fro, the answer is the wagon of the last throw.

``StandGame`` (live_move_stand.py) and ``MixedGame`` (live_move_mixed.py) hold one ``RoundRule`` for the length of a
round and never ask which kind it is. The track and the train are pure formulas of the round's time, the number of
options, a seed and the ms since the round opened: every screen draws the same bars, balls and wagons from them, so
they cost no bytes. ``frontend/src/lib/live/move/course.ts`` and ``train.ts`` are the same formulas; the two sides
are tested against one file each, ``contracts/live/track_cases.json`` and ``train_cases.json``.
"""

from __future__ import annotations

import math
import random
import zlib
from collections import deque
from dataclasses import dataclass
from functools import lru_cache
from typing import TYPE_CHECKING, Any, Iterable, Iterator

import live_move as lm

if TYPE_CHECKING:  # the games import this module
    from live_move_stand import StandGame

LATE_MS = 250            # what a pupil did before zero reaches the room up to this long after it
HOLD = 1 << 40           # frozen «until further notice» (a tick far away)
FLOOR_MS = 3400          # from the result to the floor's return
PLACE_HOLD_MS = 3700     # the same in a place of its own: the flight back, the avalanche and getting up take longer

LETTERS = ["А", "Б", "В", "Г", "Д", "Е"]

# The arena of «stand» and «chase» (MODE_STAND.md §3): zone i is option i; the letters are for display. Six zones on the
# tile grid: А Б on the far row's corners, В Г on the near row's, Д Е in the middle column above and below the stage; a
# question with fewer options closes the rest (a character on a closed zone answers nothing).
ARENA: dict[str, Any] = {
    "w": 1600, "h": 900,
    "solids": [
        {"rect": [0, 0, 1600, 160]},                                   # the back wall under the question board
        {"rect": [0, 160, 20, 740]}, {"rect": [1580, 160, 20, 740]}, {"rect": [0, 880, 1600, 20]},
        {"circle": [800, 520, 80]},                                    # the stage, where «Дедлайн» stands
    ],
    "zones": [
        {"id": "А", "rect": [80, 220, 420, 240]}, {"id": "Б", "rect": [1100, 220, 420, 240]},
        {"id": "В", "rect": [80, 580, 420, 240]}, {"id": "Г", "rect": [1100, 580, 420, 240]},
        {"id": "Д", "rect": [560, 220, 480, 180]}, {"id": "Е", "rect": [560, 640, 480, 180]},
    ],
    "spawns": [[560, 520], [1040, 520], [300, 520], [1300, 520]],
    "npc_spawns": [[800, 520]],
}
STAGE = [800, 520, 80]

# Where the arena lines people up: two rows along the corridor between the zones (y 490 and 550 are outside every zone),
# clear of the stage, the nearest to the stage first. Everyone starts as far from every zone as the others.
LINE_ROWS = (490.0, 550.0)
LINE_STEP = 40.0
LINE_CLEAR = 100.0           # |x − stage x| below this is the stage (radius 80 + a character's 18)


def line_spots() -> list[tuple[float, float]]:
    xs = [60.0 + LINE_STEP * k for k in range(int((1540.0 - 60.0) / LINE_STEP) + 1)]
    xs = [x for x in xs if abs(x - STAGE[0]) >= LINE_CLEAR]
    spots = [(x, y) for x in xs for y in LINE_ROWS]
    spots.sort(key=lambda s: (abs(s[0] - STAGE[0]), s[0], s[1]))
    return spots


LINE = line_spots()


def spread(entity_id: int, step: float) -> float:
    """A number in 0…1 of an entity, the same in every room; neighbours in the roster land far apart."""
    return entity_id * step % 1.0


# ─────────────────────────────────────────── The rule of a round ───────────────────────────────────────────


class RoundRule:
    """What differs between the kinds. A new object for every round. ``game`` is the ``StandGame`` that holds it."""

    id = "stand"
    world = "arena"            # the place it is played in: the map's name on the wire
    hold_ms = FLOOR_MS         # back_at = the result's moment + this
    by_place = True            # the answer is where they stand; False: the rule writes ``game.track`` itself
    starts_held = False        # nobody moves before the round opens

    def map(self, n: int, time_s: int) -> dict[str, Any]:
        return ARENA

    def spot(self, game: "StandGame", p: lm.Player, k: int | None, late: bool) -> tuple[float, float]:
        """Where the k-th of the line-up starts; None: one who arrives after it. ``late``: the round is open already."""
        return LINE[(len(game.placed) if k is None else k) % len(LINE)]

    def begin(self, game: "StandGame") -> None:
        """The map is set and everyone is on their spot."""

    def tick(self, game: "StandGame", now_ms: float) -> None:
        """Each tick while the round is open, until the answers are read."""

    def answer(self, game: "StandGame", p: lm.Player) -> tuple[int, float] | None:
        """(option + 1 or 0, ms after the opening it is counted from), None when the player was never seen."""
        rec = game.track.get(p.id)
        return None if rec is None else (rec[0], rec[1] - game.opens_ms)

    def close(self, game: "StandGame") -> None:
        """The answers are read, or the round is over: whatever the rule keeps going stops."""

    def apply(self, game: "StandGame", fell: set[int], now_ms: float) -> None:
        """After the result: where the fallen are put and who is held (the arena: as the game has set it)."""

    def extra(self, game: "StandGame") -> dict[str, Any]:
        """Fields of ``state`` that belong to the kind."""
        return {"kind": self.id}

    # ── the npcs (RoomHooks) ──

    def can_chase(self, room: lm.Room, npc: lm.Npc, p: lm.Player) -> bool:
        return False

    def prey_score(self, room: lm.Room, npc: lm.Npc, p: lm.Player, distance: float) -> float:
        return distance

    def on_catch(self, game: "StandGame", npc: lm.Npc, p: lm.Player) -> None:
        pass


class StandRule(RoundRule):
    """«Встань на ответ»: the base rule."""


def free_to_play(room: lm.Room, p: lm.Player) -> bool:
    """Who obstacles, hunters and snowballs may touch: connected, not a ghost, not held, not just hit."""
    return (p.connected and not p.mode_flags & lm.F_GHOST and room.tick >= p.frozen_until and room.tick >= p.caught_until)


# ─────────────────────────────────────────── «Убеги от Дедлайна» ───────────────────────────────────────────

HUNT_SPEED = 215.0           # a player runs 260: the hunter can be escaped, not by standing still
HUNT_GRACE_MS = 1200         # they land in front of the stage and warn; nobody is caught this long after the start
HUNT_STOP_MS = 2000          # the hunters are called back this long before zero (the stomp is from the stage)
HUNT_FROM = (800.0, 630.0)   # where they come down: in front of the stage
HUNT_GAP = 160.0             # hunters come down and run at least this far apart
KNOCK = 180.0                # a catch throws the character at least this far from the hunter
KNOCK_MAX = 700.0            # and on until it is off every zone (it loses the zone it held)
KNOCK_TICK = 55.0            # at most this much of the way a tick: 110 between two snapshots, under the phones' 120
KNOCK_TICKS = (8, 13)        # the throw takes this long
CAUGHT_MS = 1500             # and it cannot move this long
SAFE_MS = 2000               # nobody catches it again this long after a catch
SPARE_MS = 6000              # nor this long while there is anybody else to run after
SPARE_COST = 4000.0          # (more than the arena's diagonal: a character caught lately is the last choice)
FOLLOWED_COST = 300.0        # another hunter is after it already
HUNTER_REST_MS = 1000        # the hunter stands and roars this long after a catch
STUCK_R, STUCK_MS = 200.0, 3000   # a hunter that stayed this near this long runs to the farthest one
COUNT_MS = 1000              # the boards' «Поймал N» goes out at most this often


def hunters_for(players: int) -> int:
    """One hunter, a second past 12 players, a third past 24."""
    return 1 + (players > 12) + (players > 24)


def throw_path(m: lm.GameMap, hx: float, hy: float, px: float, py: float) -> list[tuple[float, float]]:
    """Where a character caught at (px, py) by a hunter at (hx, hy) is on each of the next ticks: KNOCK units away
    from the hunter, on until it is out of every zone (towards the stage when a wall stops it). The way is found in
    steps shorter than a character, so no wall or the stage is crossed, and then walked at an even pace."""
    dx, dy = px - hx, py - hy
    d = math.hypot(dx, dy)
    if d < 1e-6:
        dx, dy, d = 0.0, 1.0, 1.0
    step = lm.PLAYER_R * 0.9
    ux, uy = dx / d * step, dy / d * step
    way = [(px, py)]
    gone = 0.0
    while gone < KNOCK or (m.zone_index(px, py) and gone < KNOCK_MAX):
        x, y = lm.move_circle(m, px, py, ux, uy, lm.PLAYER_R)
        if math.hypot(x - px, y - py) < step * 0.3:
            cx, cy = STAGE[0] - px, STAGE[1] - py          # a wall: on towards the stage's centre
            c = math.hypot(cx, cy) or 1.0
            ux, uy = cx / c * step, cy / c * step
            x, y = lm.move_circle(m, px, py, ux, uy, lm.PLAYER_R)
        px, py = x, y
        way.append((px, py))
        gone += step
    return walk(way)


def walk(way: list[tuple[float, float]]) -> list[tuple[float, float]]:
    """A broken line as equal steps, one a tick, at most KNOCK_TICK long."""
    at = [0.0]
    for a, b in zip(way, way[1:]):
        at.append(at[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    length = min(at[-1], KNOCK_TICK * KNOCK_TICKS[1])         # sliding along a wall can make the way longer than its steps
    ticks = max(math.ceil(length / KNOCK_TICK), KNOCK_TICKS[0])
    out = []
    i = 0
    for k in range(1, ticks + 1):
        s = length * k / ticks
        while i < len(way) - 2 and at[i + 1] < s:
            i += 1
        leg = at[i + 1] - at[i]
        q = min(1.0, (s - at[i]) / leg) if leg > 0 else 1.0
        out.append((way[i][0] + (way[i + 1][0] - way[i][0]) * q, way[i][1] + (way[i + 1][1] - way[i][1]) * q))
    return out


class ChaseRule(RoundRule):
    """«Дедлайн» leaves its stage and hunts while the round is open, until HUNT_STOP_MS before zero. A catch throws the
    character off its zone; the round is decided as any other."""

    id = "chase"

    def __init__(self) -> None:
        self.loose = False                                      # they may catch now
        self.flights: dict[int, deque[tuple[float, float]]] = {}  # entity id → where it is thrown through
        self.spared: dict[int, int] = {}                        # entity id → tick until which others go first
        self.posts: dict[int, tuple[float, float, int]] = {}    # hunter → where and since when it stays about
        self.goals: dict[int, tuple[int, int]] = {}             # hunter → (the far one it was sent after, until tick)
        self.told_ms = 0.0                                      # when the boards last learned the number of catches
        self.untold = False

    def begin(self, game: "StandGame") -> None:
        self.told_ms = game.opens_ms

    def tick(self, game: "StandGame", now_ms: float) -> None:
        room = game.room
        for pid, way in list(self.flights.items()):
            p = room.players.get(pid)
            if p is not None:
                p.x, p.y = way.popleft()
            if p is None or not way:
                del self.flights[pid]
        out = now_ms < game.closes_ms - HUNT_STOP_MS
        self.loose = out and now_ms >= game.opens_ms + HUNT_GRACE_MS
        if not out:
            room.remove_npcs()
        elif not room.npcs:
            self._send_out(room)
        elif self.loose:
            self._keep_moving(room)
        if self.untold and now_ms - self.told_ms >= COUNT_MS:
            self.untold = False
            self.told_ms = now_ms
            game.changed()

    def _send_out(self, room: lm.Room) -> None:
        n = hunters_for(sum(1 for p in room.players.values() if p.connected))
        for k in range(n):
            npc = room.add_npc("hunter")
            npc.speed = HUNT_SPEED
            npc.x, npc.y = lm.move_circle(room.map, HUNT_FROM[0] + (k - (n - 1) / 2) * HUNT_GAP, HUNT_FROM[1],
                                          0.0, 0.0, npc.r)

    def _keep_moving(self, room: lm.Room) -> None:
        """Hunters neither run in one heap nor feed on one crowd."""
        npcs = list(room.npcs.values())
        for i, a in enumerate(npcs):
            for b in npcs[i + 1:]:
                self._part(room, a, b)
        stuck_ticks = STUCK_MS * room.tick_hz // 1000
        for n in npcs:
            x, y, since = self.posts.setdefault(n.id, (n.x, n.y, room.tick))
            if math.hypot(n.x - x, n.y - y) > STUCK_R:
                self.posts[n.id] = (n.x, n.y, room.tick)
            elif room.tick - since >= stuck_ticks:
                self.posts[n.id] = (n.x, n.y, room.tick)
                prey = [p for p in room.players.values() if self.can_chase(room, n, p) and room.tick >= self.spared.get(p.id, 0)]
                if prey:
                    far = max(prey, key=lambda p: math.hypot(p.x - n.x, p.y - n.y))
                    self.goals[n.id] = (far.id, room.tick + stuck_ticks)

    def _part(self, room: lm.Room, a: lm.Npc, b: lm.Npc) -> None:
        """Two hunters too close: the one farther from its prey gives way, so the other's hunt goes on."""
        dx, dy = a.x - b.x, a.y - b.y
        d = math.hypot(dx, dy)
        if d >= HUNT_GAP:
            return
        if d < 1e-6:
            dx, dy, d = 1.0, 0.0, 1.0

        def to_prey(n: lm.Npc) -> float:
            p = room.players.get(n.target)
            return -1.0 if room.tick < n.paused_until else math.inf if p is None else math.hypot(p.x - n.x, p.y - n.y)

        away, sign = (a, 1.0) if to_prey(a) >= to_prey(b) else (b, -1.0)
        if room.tick < away.paused_until:
            return
        push = sign * min(HUNT_GAP - d, HUNT_SPEED / room.tick_hz)
        away.x, away.y = lm.move_circle(room.map, away.x, away.y, dx / d * push, dy / d * push, away.r)

    def close(self, game: "StandGame") -> None:
        game.room.remove_npcs()

    def can_chase(self, room: lm.Room, npc: lm.Npc, p: lm.Player) -> bool:
        return self.loose and free_to_play(room, p)

    def prey_score(self, room: lm.Room, npc: lm.Npc, p: lm.Player, distance: float) -> float:
        goal = self.goals.get(npc.id)
        if goal is not None and goal[0] == p.id and room.tick < goal[1]:
            return -1.0
        score = distance
        if room.tick < self.spared.get(p.id, 0):
            score += SPARE_COST
        for other in room.npcs.values():
            if other is not npc and other.target == p.id:
                score += FOLLOWED_COST
        return score

    def on_catch(self, game: "StandGame", npc: lm.Npc, p: lm.Player) -> None:
        """Caught: thrown off the zone it held, held CAUGHT_MS, safe for SAFE_MS; the hunter rests HUNTER_REST_MS."""
        room = game.room
        # from the next tick on: in this one the character made its own step already
        self.flights[p.id] = deque([(p.x, p.y), *throw_path(room.map, npc.x, npc.y, p.x, p.y)])
        p.frozen_until = max(p.frozen_until, room.tick + room.ticks(CAUGHT_MS))
        p.caught_until = room.tick + room.ticks(SAFE_MS)
        npc.paused_until = room.tick + room.ticks(HUNTER_REST_MS)
        self.spared[p.id] = room.tick + room.ticks(SPARE_MS)
        self.goals.pop(npc.id, None)
        game.catches += 1
        self.untold = True
        room.emit({"t": "ev", "k": "caught", "id": p.id, "by": npc.id})


# ─────────────────────────────────────────── «Полоса препятствий» ───────────────────────────────────────────

TRACK_W = 1200
GATE_Y = 600.0               # the gates' line; the pens lie behind it (smaller y)
RUN = {10: 700, 15: 1100, 20: 1500, 30: 2000}   # the round's seconds → units from the gates to the start line
START_GAP, ROW_GAP, ROW, FILE_GAP = 60.0, 60.0, 20, 56.0    # the line-up: 20 a row
BAR_R, BAR_HALF, POST_R = 186.0, 26.0, 26.0     # an arm's length; a hit is this near its axis; the post
FOLD_MS = 3000               # the bars draw in this long before zero and hit nobody any more
BALL_R, BALL_V = 78.0, 180.0
FLY_MS, WAVE_MS, FIRST_MS = 700, 2600, 600      # a ball's flight over the gates; between the waves; the first one
LAST_LAND_MS = 1500          # the last ball lands this long before zero or earlier
PUSH, PUSH_TICKS = 150.0, 9  # a hit moves the character this far
PUSH_ON = 0.25               # and never back: at least this share of it goes towards the gates (a bar)
HIT_HOLD_MS, HIT_SAFE_MS = 750, 2000


@dataclass(frozen=True)
class Course:
    time_s: int
    n: int
    length: int                                         # from the gates to the start line
    h: int
    bars: tuple[tuple[float, float, float, float], ...]  # x, y, rad/s, rad at the opening
    land: int                                           # balls land this far before the gates

    @property
    def start_y(self) -> float:
        return GATE_Y + self.length + START_GAP

    @property
    def clean_ms(self) -> int:
        """The run without a hit: taken off the answer's time, or the track would pay less than the floor."""
        return round((self.length + 40) * 1000 / lm.PLAYER_SPEED)

    def map_json(self) -> dict[str, Any]:
        h, n = self.h, self.n
        bay = (TRACK_W - 40) / n
        top, depth = 240, int(GATE_Y) - 240
        solids: list[dict[str, Any]] = [
            {"rect": [0, 0, TRACK_W, top]}, {"rect": [0, top, 20, h - top]}, {"rect": [TRACK_W - 20, top, 20, h - top]},
            {"rect": [0, h - 20, TRACK_W, 20]},
        ]
        solids += [{"rect": [round(20 + bay * i - 6, 1), top, 12, depth]} for i in range(1, n)]    # rails between the pens
        solids += [{"circle": [x, y, POST_R]} for x, y, _, _ in self.bars]
        zones = [{"id": LETTERS[i], "rect": [round(20 + bay * i + 6, 1), top, round(bay - 12, 1), depth + 20]} for i in range(n)]
        return {"w": TRACK_W, "h": h, "solids": solids, "zones": zones, "spawns": [[600, 600 + self.length + 60]]}


@lru_cache(maxsize=32)
def course(time_s: int, n: int) -> Course:
    length = RUN[max((t for t in RUN if t <= time_s), default=min(RUN))]
    bars = [(200, 330, 1.1, 0.4), (600, 330, -1.1, 1.2), (1000, 330, 1.1, 2.1)]
    if length >= 1600:
        bars += [(400, 1150, -1.1, 0.9), (800, 1150, 1.1, 2.0)]
    return Course(time_s, n, length, 800 + length, tuple((x, GATE_Y + d, w, a) for x, d, w, a in bars), min(850, length - 250))


def dice(seed: int) -> Iterator[int]:
    """Park and Miller's generator: every product stays exact in a double, so JavaScript throws the same."""
    s = seed % 2147483646 + 1
    while True:
        s = s * 48271 % 2147483647
        yield s


def ball_plan(c: Course, seed: int) -> list[tuple[int, float]]:
    """(ms after the opening the ball leaves the boss, its lane's x): two in every wave, never where the last wave's
    first one ran."""
    throw = dice(seed)
    out: list[tuple[int, float]] = []
    last = -1
    t = FIRST_MS
    while t + FLY_MS <= c.time_s * 1000 - LAST_LAND_MS:
        lanes = [i for i in range(6) if i != last]
        a = lanes.pop(next(throw) % len(lanes))
        b = lanes.pop(next(throw) % len(lanes))
        last = a
        out += [(t, 100.0 + 200 * a), (t, 100.0 + 200 * b)]
        t += WAVE_MS
    return out


def bar_angle(bar: tuple[float, float, float, float], t: float) -> float:
    return bar[3] + bar[2] * t / 1000


def ball_y(c: Course, left_ms: float, t: float) -> float:
    """Where a ball on the ground is; before it lands this is above the place it will land at."""
    return GATE_Y + c.land + (t - left_ms - FLY_MS) * BALL_V / 1000


def rolling(c: Course, balls: Iterable[tuple[int, float]], t: float) -> list[tuple[float, float]]:
    """The balls on the ground at t: (x, y)."""
    return [(x, ball_y(c, t0, t)) for t0, x in balls if t >= t0 + FLY_MS and ball_y(c, t0, t) <= c.h + BALL_R]


def strike(c: Course, balls: Iterable[tuple[float, float]], x: float, y: float, t: float) -> tuple[float, float, str] | None:
    """What hits a character whose middle is at (x, y) at t: a unit vector to push it along and "bar" or "ball". A bar
    pushes the way it turns, bent so that it never throws back; a ball pushes aside, from the outer lanes inwards."""
    if t < c.time_s * 1000 - FOLD_MS:
        for bar in c.bars:
            dx, dy = x - bar[0], y - bar[1]
            if dx * dx + dy * dy > (BAR_R + 12) ** 2:
                continue
            a = bar_angle(bar, t)
            ca, sa = math.cos(a), math.sin(a)
            if abs(dy * ca - dx * sa) < BAR_HALF:
                arm = 1 if dx * ca + dy * sa >= 0 else -1
                s = arm * (1 if bar[2] > 0 else -1)
                ux, uy = -sa * s, min(ca * s, -PUSH_ON)
                q = math.hypot(ux, uy)
                return ux / q, uy / q, "bar"
    for bx, by in balls:
        dx, dy = x - bx, y - by
        if dx * dx + dy * dy < (BALL_R + 6) ** 2:
            side = 1.0 if dx >= 0 else -1.0
            if bx > 1000:
                side = -1.0
            if bx < 200:
                side = 1.0
            return side, 0.0, "ball"
    return None


class TrackRule(RoundRule):
    id = "track"
    world = "track"
    hold_ms = PLACE_HOLD_MS
    starts_held = True

    def __init__(self) -> None:
        self.course = course(15, 4)
        self.seed = 0
        self.balls: list[tuple[int, float]] = []
        self.pushes: dict[int, list[float]] = {}          # entity id → [step x, step y, ticks left]

    def map(self, n: int, time_s: int) -> dict[str, Any]:
        self.course = course(time_s, min(max(n, 2), len(LETTERS)))
        return self.course.map_json()

    def spot(self, game: "StandGame", p: lm.Player, k: int | None, late: bool) -> tuple[float, float]:
        k = len(game.placed) if k is None else k
        file = k % ROW
        x = TRACK_W / 2 + (file + 1) // 2 * (-1) ** file * FILE_GAP
        c = self.course
        y = c.start_y + k // ROW * ROW_GAP
        if late:
            # too late for the whole run: as far from the gates as the time left allows
            left = (game.closes_ms - game.room.t_ms()) / 1000
            if left < c.length / lm.PLAYER_SPEED + 2:
                y = min(y, GATE_Y + 100 + max(0.0, lm.PLAYER_SPEED * (left - 1.5)))
        return x, y

    def begin(self, game: "StandGame") -> None:
        self.seed = game.seed()
        self.balls = ball_plan(self.course, self.seed)

    def tick(self, game: "StandGame", now_ms: float) -> None:
        room = game.room
        for pid, push in list(self.pushes.items()):
            p = room.players.get(pid)
            if p is not None:
                p.x, p.y = lm.move_circle(room.map, p.x, p.y, push[0], push[1], lm.PLAYER_R)
            push[2] -= 1
            if p is None or push[2] <= 0:
                del self.pushes[pid]
        if now_ms >= game.closes_ms:
            return
        t = now_ms - game.opens_ms
        balls = rolling(self.course, self.balls, t)
        for p in room.players.values():
            if not free_to_play(room, p):
                continue
            hit = strike(self.course, balls, p.x, p.y, t)
            if hit is not None:
                self.pushes[p.id] = [hit[0] * PUSH / PUSH_TICKS, hit[1] * PUSH / PUSH_TICKS, PUSH_TICKS]
                p.frozen_until = room.tick + room.ticks(HIT_HOLD_MS)
                p.caught_until = room.tick + room.ticks(HIT_SAFE_MS)

    def answer(self, game: "StandGame", p: lm.Player) -> tuple[int, float] | None:
        """The arrival less the clean run: the fastest are paid as on the floor, where one can stand on the answer
        before the round opens. The order of the class does not change."""
        rec = game.track.get(p.id)
        return None if rec is None else (rec[0], rec[1] - game.opens_ms - self.course.clean_ms)

    def apply(self, game: "StandGame", fell: set[int], now_ms: float) -> None:
        """Everyone waits for the floor. Who stood in a wrong pen is put on the track at once: the screens draw the
        flight to that place."""
        room = game.room
        for p in room.players.values():
            p.frozen_until = HOLD
            if p.id in fell and game.at_decision.get(p.id):
                x = p.x + (spread(p.id, 0.5698402910) - 0.5) * 160
                p.x, p.y = lm.move_circle(room.map, x, GATE_Y + 250 + 400 * spread(p.id, 0.7548776662), 0.0, 0.0, lm.PLAYER_R)

    def extra(self, game: "StandGame") -> dict[str, Any]:
        return {"kind": self.id, "seed": self.seed}


# ─────────────────────────────────────────── «Снежки» ───────────────────────────────────────────

F_THROW = 1 << 7             # the character throws (THROW_TICKS): every screen draws the ball from it
THROW_TICKS = 6
PERIOD_MS = 7000             # the train there and back
THROW_MS = 900               # from the press to the wagon
COOL_MS = 1000               # between two throws of one player, as the button shows it
COOL_SLACK_MS = 150          # presses a second apart can reach the room closer than that: they still count
LOB_FIRST_MS, LOB_EVERY_MS, LOB_FLY_MS, LOB_R = 2500, 2000, 1400, 110.0
LOB_QUIET_MS = 3500          # the last volley lands this long before zero or earlier
BURY_MS, BURY_SAFE_MS = 1200, 2000
BURY_CLEARS = True           # under snow the answer is lost until the next throw

YARD: dict[str, Any] = {
    "w": 1600, "h": 900,
    "solids": [{"rect": [0, 0, 1600, 512]},                             # the snow wall and everything behind it
               {"rect": [0, 512, 22, 388]}, {"rect": [1578, 512, 22, 388]}, {"rect": [0, 878, 1600, 22]}],
    "zones": [], "spawns": [[400, 700], [800, 700], [1200, 700]],
}
YARD_ROWS = (780.0, 690.0, 600.0)
YARD_X = (60.0, 1540.0)


def wagon_gap(n: int) -> float:
    return min(300.0, 1200.0 / n)


def swing(n: int) -> float:
    return 150.0 if n <= 3 else 75.0


def wagon_x(i: int, n: int, t: float) -> float:
    return 800.0 + swing(n) * math.sin(2 * math.pi * t / PERIOD_MS) + (i - (n - 1) / 2) * wagon_gap(n)


def aim(x: float, n: int, t: float) -> int:
    """The wagon a ball thrown at t from x lands in: the nearest one when it lands."""
    return min(range(n), key=lambda i: abs(x - wagon_x(i, n, t + THROW_MS)))


def reaches(x: float, i: int, n: int, t: float) -> bool:
    """Whether the option pressed counts. The phone chose the letter a moment earlier: half a gap worse than the
    nearest wagon is still the letter the player saw."""
    best = abs(x - wagon_x(aim(x, n, t), n, t + THROW_MS))
    return abs(x - wagon_x(i, n, t + THROW_MS)) <= best + wagon_gap(n) / 2


def volleys(time_s: int) -> list[int]:
    """When the boss throws, ms after the opening."""
    return list(range(LOB_FIRST_MS, time_s * 1000 - LOB_QUIET_MS - LOB_FLY_MS + 1, LOB_EVERY_MS))


def balls_for(players: int) -> int:
    return max(2, min(6, math.ceil(players / 8)))


def lob_spots(free: list[tuple[float, float]], players: int, rnd: random.Random) -> list[tuple[float, float]]:
    """Where a volley falls, over the players who can be hit: two of three balls where most of them stand together, one
    at random, apart from each other while there is room."""
    out: list[tuple[float, float]] = []
    for q in range(min(balls_for(players), len(free))):
        far = [p for p in free if all(math.hypot(p[0] - a, p[1] - b) > 2 * LOB_R for a, b in out)] or free
        if q % 3 == 2:
            out.append(rnd.choice(far))
        else:
            out.append(max(far, key=lambda p: (sum(math.hypot(p[0] - o[0], p[1] - o[1]) < LOB_R for o in far), rnd.random())))
    return out


class SnowRule(RoundRule):
    id = "snow"
    world = "snow"
    hold_ms = PLACE_HOLD_MS
    by_place = False

    def __init__(self) -> None:
        self.rnd = random.Random(0)
        self.plan: deque[float] = deque()                       # room ms of the volleys to come
        self.flying: deque[tuple[int, list[list[int]]]] = deque()   # (room ms it lands, where)
        self.lost: dict[int, tuple[int, float]] = {}            # entity id → the answer the snow took
        self.ready_ms: dict[int, float] = {}                    # entity id → room ms it may throw again
        self.arms: dict[int, int] = {}                          # entity id → tick its throw flag goes down

    def map(self, n: int, time_s: int) -> dict[str, Any]:
        return YARD

    def spot(self, game: "StandGame", p: lm.Player, k: int | None, late: bool) -> tuple[float, float]:
        """Three rows over the whole width; one who comes later gets the freest place."""
        room = game.room
        if k is None:
            others = [(o.x, o.y) for o in room.players.values() if o is not p]
            places = [(YARD_X[0] + 74.0 * i, y) for y in YARD_ROWS for i in range(21)]
            return max(places, key=lambda s: min((math.hypot(s[0] - x, s[1] - y) for x, y in others), default=0.0))
        row = k % len(YARD_ROWS)
        files = math.ceil(len(room.players) / len(YARD_ROWS))
        x = YARD_X[0] + (YARD_X[1] - YARD_X[0]) * (k // len(YARD_ROWS) + 0.5 + (row - 1) * 0.3) / files
        return x, YARD_ROWS[row]

    def begin(self, game: "StandGame") -> None:
        now = game.room.t_ms()
        self.rnd = random.Random(game.seed())
        self.plan = deque(t for t in (game.opens_ms + v for v in volleys(game.time_s)) if t > now)

    def tick(self, game: "StandGame", now_ms: float) -> None:
        room = game.room
        for p in room.players.values():
            option, at = p.pressed - 1, p.pressed_ms
            if option >= 0:
                p.pressed = 0
                self._throw(game, p, option, at)
            if self.arms.get(p.id) == room.tick:
                p.mode_flags &= ~F_THROW
        while self.flying and now_ms >= self.flying[0][0]:
            self._land(game, self.flying.popleft()[1], now_ms)
        while self.plan and now_ms >= self.plan[0]:
            self._lob(game, self.plan.popleft())

    def _throw(self, game: "StandGame", p: lm.Player, option: int, at_ms: float) -> None:
        """A press the room received at ``at_ms``; one made before zero may come a moment after it, as a step may
        (``LATE_MS``), and counts as made at zero. The last throw counts; a throw into the wagon that has the answer
        already keeps its time, and one into the wagon the snow took it from brings the first time back."""
        room = game.room
        if (option >= game.n or not game.opens_ms <= at_ms < game.closes_ms + LATE_MS or room.frozen(p)
                or at_ms < self.ready_ms.get(p.id, 0.0) or not reaches(p.x, option, game.n, at_ms - game.opens_ms)):
            return
        at_ms = min(at_ms, game.closes_ms)
        self.ready_ms[p.id] = at_ms + COOL_MS - COOL_SLACK_MS
        zone = option + 1
        if game.track.get(p.id, (0, 0.0))[0] != zone:
            lost = self.lost.pop(p.id, (0, 0.0))
            game.track[p.id] = (zone, lost[1] if lost[0] == zone else at_ms)
        p.mode_zone = zone
        p.mode_flags |= F_THROW
        self.arms[p.id] = room.tick + THROW_TICKS

    def _lob(self, game: "StandGame", at_ms: float) -> None:
        room = game.room
        free = [(p.x, p.y) for p in room.players.values()
                if p.connected and not p.mode_flags & lm.F_GHOST and not room.frozen(p)]
        spots = [[round(x), round(y)] for x, y in lob_spots(free, sum(p.connected for p in room.players.values()), self.rnd)]
        if spots:
            at = int(at_ms)
            self.flying.append((at + LOB_FLY_MS, spots))
            room.emit({"t": "ev", "k": "lob", "at": at, "land": at + LOB_FLY_MS, "s": spots})

    def _land(self, game: "StandGame", spots: list[list[int]], now_ms: float) -> None:
        room = game.room
        for p in room.players.values():
            if not free_to_play(room, p) or all(math.hypot(p.x - x, p.y - y) >= LOB_R for x, y in spots):
                continue
            p.frozen_until = room.tick + room.ticks(BURY_MS)
            p.caught_until = room.tick + room.ticks(BURY_MS + BURY_SAFE_MS)
            if BURY_CLEARS:
                rec = game.track.get(p.id, (0, 0.0))
                if rec[0]:
                    self.lost[p.id] = rec
                game.track[p.id] = (0, now_ms)
                p.mode_zone = 0

    def close(self, game: "StandGame") -> None:
        for p in game.room.players.values():
            p.mode_flags &= ~F_THROW

    def apply(self, game: "StandGame", fell: set[int], now_ms: float) -> None:
        """Nobody is moved: everyone stands where the snow finds them until it is over."""
        for p in game.room.players.values():
            p.frozen_until = HOLD


# ─────────────────────────────────────────── Which kind a round is ───────────────────────────────────────────

RULES: dict[str, type[RoundRule]] = {"stand": StandRule, "track": TrackRule, "snow": SnowRule, "chase": ChaseRule}
KINDS_READY = ("stand", "track", "snow", "chase")   # what the room plays, in the order of «Все по очереди»
MIX = "mix"                                         # settings.round_kind of «Все по очереди» (and of every older game)


def kinds_for(worlds: bool) -> tuple[str, ...]:
    """The kinds in turn; a screen from before the new places knows only the arena."""
    return tuple(k for k in KINDS_READY if worlds or RULES[k].world == "arena")


def kind_of(i: int, setting: str, game_id: str, worlds: bool) -> str:
    """The kind of the i-th movement round of a game (from 0). «Все по очереди»: the kinds in turn, the first one by the
    game's id, never the hunt; the same after the room restarts. A chosen kind the screens cannot show gives way to the
    same turn."""
    order = kinds_for(worlds)
    if setting in order:
        return setting
    first = zlib.crc32(game_id.encode()) % max(1, len(order) - 1)      # the hunt is the last of the order
    return order[(first + i) % len(order)]


def round_seed(game_id: str, qi: int) -> int:
    return (zlib.crc32(game_id.encode()) + qi * 7919) % 2147483646


def worlds_ok(setting: str, hosts: bool, phones: bool) -> bool:
    """Whether a round may leave the arena. The projector must know the places; in «Все по очереди» every phone in the
    room too, while a kind the teacher chose is played even if one old phone draws the arena under it."""
    return hosts and (phones or setting in RULES)
