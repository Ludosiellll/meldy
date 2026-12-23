"""A whole «Встань на ответ» game on this machine, for the projector page (LOCAL ONLY, never the Space's app).

The real room (live_move_api's socket and live_move_stand) with the game's database in memory
(tests/live_stand_fake.FakeLiveDb), the live RPCs the projector calls (live_host_state, live_next, live_kick,
live_end) answered at /rest/v1/rpc/<name> as PostgREST would, and N bots that join, walk about in the lobby and play
each question over the socket as pupils do (live_bots.py): most are right, some are slow, a few answer nothing.

    python backend/scripts/live_stand_local.py --local --bots 30 --kind snow --port 8000

--kind: every question of one kind (stand, chase, track, snow), or mix for «Все по очереди». --right all | none: a
game where everybody is right, or nobody. --options 4,3,6: questions with that many options, in this order.

Then run the frontend with VITE_SUPABASE_URL=http://127.0.0.1:8000 and /api proxied to this port with WebSockets
(frontend/scripts/stand-local.mjs does both), and open /live/<game> with the host token in sessionStorage:
the script prints both. Refuses to start without --local.

    python backend/scripts/live_stand_local.py --local --auto --record game.json

plays the teacher itself (start, next after each reveal and top five, the end) and records what a projector
receives: every message of a host socket with its time, and the database's host state whenever it changes. The
projector page replays such a file frame by frame (stand-local.mjs replay) for a smooth video on a machine without
a GPU.
"""
from __future__ import annotations

import argparse
import asyncio
import base64
import json
import os
import random
import sys
import time
from pathlib import Path
from typing import Awaitable, Callable

HERE = Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[1]))
sys.path.insert(0, str(HERE.parents[1] / "tests"))
sys.path.insert(0, str(HERE.parent))

import uvicorn  # noqa: E402
from fastapi import FastAPI, Request  # noqa: E402
from fastapi.responses import JSONResponse, Response  # noqa: E402
from websockets.asyncio.client import connect  # noqa: E402
from websockets.exceptions import ConnectionClosed  # noqa: E402

import live_move_api as api  # noqa: E402
import live_move_rounds as rounds  # noqa: E402
from live_bots import BotPhone, choose, drive  # noqa: E402
from live_stand_fake import FakeLiveDb, FakeRefusal  # noqa: E402

GAME = "5a1d0c3e-7b2f-4c11-9a6e-1f0e2d3c4b5a"
HOST = "local-stand-host-token-".ljust(43, "h")

QUESTIONS = [
    ("Какая планета ближе всего к Солнцу?", ["Меркурий", "Венера", "Марс", "Земля"], 0),
    ("Сколько байт в килобайте по стандарту ГОСТ?", ["1000", "1024", "512"], 1),
    ("Какой уровень изоляции исключает фантомное чтение?", ["READ COMMITTED", "REPEATABLE READ", "SERIALIZABLE", "READ UNCOMMITTED"], 2),
    ("Столица Австралии", ["Сидней", "Канберра"], 1),
    ("Какой газ растения поглощают днём?", ["Кислород", "Азот", "Углекислый газ", "Водород"], 2),
    ("Сколько сторон у шестиугольника?", ["5", "6", "8", "7"], 1),
    ("Какая планета самая большая?", ["Венера", "Юпитер", "Марс", "Сатурн", "Уран", "Нептун"], 1),
]

NAMES = ["Алина", "Артём", "Ева", "Миша", "Соня", "Тимур", "Вера", "Глеб", "Даша", "Егор", "Катя", "Лёва", "Маша",
         "Никита", "Оля", "Паша", "Рита", "Саша", "Таня", "Федя", "Юля", "Ярик", "Лиза", "Илья", "Дима", "Аня", "Костя",
         "Женя", "Вика", "Роман", "Полина", "Стас", "Ксюша", "Денис", "Настя", "Гоша", "Лена", "Марк", "Ира", "Влад"]
BODIES = ["round", "square", "drop", "bean", "cloud"]
COLOURS = ["blue", "yellow", "green", "pink", "sky", "orange", "violet", "teal"]
HATS = ["none", "cap", "beanie", "phones", "flower", "antenna", "bow", "none", "crown", "grad"]


def pid(i: int) -> str:
    return f"00000000-0000-4000-8000-{i:012d}"


def token(i: int) -> str:
    return f"P{i:02d}".ljust(43, "x")


class DbVerifier:
    """The token check against the fake database: the host gets its whole live_host_state, as SupabaseVerifier."""

    def __init__(self, db: FakeLiveDb) -> None:
        self.db = db

    async def verify(self, game, tok, role):
        await asyncio.sleep(0)
        if game != GAME:
            raise api.Refused(api.CLOSE_BAD_TOKEN, "bad_token")
        if role == "host" and tok == HOST:
            st = self.db.host_state_sync()
            return api.Identity("host", None, "", None, st["state"], st)
        if role == "player" and tok.startswith("P"):
            i = int(tok[1:3])
            p = self.db.players.get(pid(i))
            if p is not None and not p["kicked"]:
                return api.Identity("player", pid(i), p["name"], p["look"], self.db.state)
        raise api.Refused(api.CLOSE_BAD_TOKEN, "bad_token")


def name_of(i: int) -> str:
    """The class's names, and «Алина 2» once they have run out."""
    again = i // len(NAMES)
    return NAMES[i % len(NAMES)] + (f" {again + 1}" if again else "")


class Bot:
    """A phone of the class. ``right``: "some" (the bot's own skill), "all" (always, and never late) or "none"."""

    def __init__(self, i: int, url: str, db: FakeLiveDb, skill: float, seed: int, right: str = "some") -> None:
        self.i = i
        self.url = url
        self.db = db
        self.skill = {"all": 1.0, "none": 0.0}.get(right, skill)
        self.rng = random.Random(seed)
        self.phone = BotPhone(self.rng, self._answer, keen=right == "all")

    def _answer(self, st: dict) -> int | None:
        q = self.db.questions[st["qi"]]
        return choose(self.rng, q["n"], [q["key"]], self.skill)

    async def run(self) -> None:
        while self.db.state != "ended":
            try:
                async with connect(self.url, max_queue=None) as ws:
                    await ws.send(json.dumps({"t": "hello", "v": 1, "game": GAME, "token": token(self.i), "role": "player", "worlds": 1}))
                    await asyncio.gather(self._read(ws), drive(ws, self.phone))
            except (ConnectionClosed, OSError):
                pass
            await asyncio.sleep(2 + self.rng.random())

    async def _read(self, ws) -> None:
        async for msg in ws:
            self.phone.take(msg)


class Recorder:
    """A host socket that plays the teacher (with --auto) and writes what a projector receives. ``host_state()`` and
    ``go_on(state)`` are the teacher's calls to the database (live_host_state, live_next)."""

    def __init__(self, url: str, game: str, host_token: str, host_state: Callable[[], Awaitable[dict]],
                 go_on: Callable[[str], Awaitable[None]], bots: int, auto: bool, poll_s: float = 0.1) -> None:
        self.url = url
        self.game = game
        self.host_token = host_token
        self.host_state = host_state
        self.go_on = go_on
        self.bots = bots
        self.auto = auto
        self.poll_s = poll_s
        self.t0 = time.monotonic()
        self.ws_log: list[list] = []          # [ms, "t" | "b", text or base64]
        self.db_log: list[list] = []          # [ms, host state]
        self.phase = "lobby"
        self.since = time.monotonic()
        self.done = asyncio.Event()

    def ms(self) -> float:
        return round((time.monotonic() - self.t0) * 1000.0, 1)

    async def run(self) -> None:
        async with connect(self.url, max_queue=None) as ws:
            self.t0 = time.monotonic()
            await ws.send(json.dumps({"t": "hello", "v": 1, "game": self.game, "token": self.host_token, "role": "host", "worlds": 1}))
            reader = asyncio.get_running_loop().create_task(self._read(ws))
            try:
                await self._drive(ws)
            finally:
                reader.cancel()

    async def _read(self, ws) -> None:
        async for msg in ws:
            if isinstance(msg, bytes):
                self.ws_log.append([self.ms(), "b", base64.b64encode(msg).decode()])
            else:
                self.ws_log.append([self.ms(), "t", msg])
                obj = json.loads(msg)
                if obj.get("t") == "stand" and obj.get("k") == "state" and obj["phase"] != self.phase:
                    self.phase = obj["phase"]
                    self.since = time.monotonic()

    async def _drive(self, ws) -> None:
        last = None
        last_ping = 0.0
        while True:
            await asyncio.sleep(self.poll_s)
            now = time.monotonic()
            if now - last_ping > 2:
                last_ping = now
                await ws.send(json.dumps({"t": "ping", "c": 0}))
            st = await self.host_state()
            key = (st["rev"], [(r["player_id"], r["frozen"], r["answered"]) for r in st["roster"]])
            if key != last:
                last = key
                self.db_log.append([self.ms(), st])
            if not self.auto:
                continue
            t = now - self.since
            moved = False
            if self.phase == "lobby" and len(st["roster"]) >= self.bots and t > 4:
                moved = True
            elif self.phase == "reveal" and t > 7.5:
                moved = True
            elif self.phase == "leaderboard" and t > 5:
                moved = True
            elif self.phase == "podium" and t > 9:
                self.done.set()
                return
            if moved and st["state"] == self.phase:
                await self.go_on(self.phase)
                await ws.send(json.dumps({"t": "cmd", "op": "sync"}))
                self.since = now + 100          # until the room says the next phase

    def save(self, path: str) -> None:
        with open(path, "w") as f:
            json.dump({"game": self.game, "host_token": self.host_token, "ws": self.ws_log, "db": self.db_log}, f, ensure_ascii=False)


def make_app(db: FakeLiveDb) -> FastAPI:
    app = FastAPI()
    app.include_router(api.router)
    cors = {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*"}

    @app.options("/{rest:path}")
    async def preflight(rest: str) -> Response:
        return Response(status_code=204, headers=cors)

    @app.get("/auth/v1/health")
    async def health() -> Response:
        return JSONResponse({"ok": True}, headers=cors)

    def fail(e: FakeRefusal) -> JSONResponse:
        return JSONResponse({"code": e.code, "message": e.code, "details": e.details, "hint": None}, status_code=e.status, headers=cors)

    @app.post("/rest/v1/rpc/{name}")
    async def rpc(name: str, request: Request) -> Response:
        args = await request.json()
        if args.get("p_game") not in (None, GAME):
            return fail(FakeRefusal(404, "P0002", "game"))
        if "p_host_token" in args and args["p_host_token"] != HOST:
            return fail(FakeRefusal(403, "42501", "host"))
        try:
            if name == "live_host_state":
                return JSONResponse(db.host_state_sync(args.get("p_since_rev")), headers=cors)
            if name == "live_next":
                db.settle()
                if args.get("p_expect") != db.state:
                    return fail(FakeRefusal(409, "ML011", db.state))
                db.next()
                return JSONResponse(db.host_state_sync(), headers=cors)
            if name == "live_kick":
                db.kick(args["p_player"])
                return JSONResponse({"ok": True}, headers=cors)
            if name == "live_end":
                db.end()
                return JSONResponse({"ok": True}, headers=cors)
        except FakeRefusal as e:
            return fail(e)
        return fail(FakeRefusal(400, "22023", name))

    return app


async def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--local", action="store_true", help="required: this is a local tool")
    ap.add_argument("--bots", type=int, default=30)
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--time", type=int, default=15)
    ap.add_argument("--questions", type=int, default=4)
    ap.add_argument("--options", default="", help="questions with this many options, in this order: 4,3,6")
    ap.add_argument("--kind", default=rounds.MIX, choices=[rounds.MIX, *rounds.RULES], help="the kind of every round, or all in turn")
    ap.add_argument("--right", default="some", choices=["some", "all", "none"], help="who answers right")
    ap.add_argument("--boss", default="clock", choices=["clock", "skeleton"])
    ap.add_argument("--join-s", type=float, default=12.0, help="the bots join over this many seconds")
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--auto", action="store_true", help="play the teacher (start, next, the end)")
    ap.add_argument("--record", default="", help="write what a projector receives to this file (with --auto)")
    ap.add_argument("--questions-file", default="", help='the game\'s own questions: a JSON list of [text, [options], right index]')
    a = ap.parse_args()
    if not a.local:
        raise SystemExit("live_stand_local.py is a local tool: pass --local")
    os.environ.setdefault("LIVE_MOVE_ORIGINS", "http://127.0.0.1:3000,http://localhost:3000")
    if a.questions_file:
        # a film's own questions (the deck's game clip): every one of them is played
        qs = [(str(t), [str(o) for o in opts], int(k)) for t, opts, k in json.loads(Path(a.questions_file).read_text(encoding="utf-8"))]
    elif a.options:
        rest = list(QUESTIONS)
        qs = [rest.pop(next(i for i, q in enumerate(rest) if len(q[1]) == int(n))) for n in a.options.split(",")]
    else:
        qs = QUESTIONS[: a.questions]
    db = FakeLiveDb(GAME, HOST, [(len(o), k) for _t, o, k in qs], time_s=a.time, boss=a.boss, round_kind=a.kind)
    for q, (text, options, _k) in zip(db.questions, qs):
        q["text"] = text
        q["options"] = options
    api.hub = api.Hub(verifier=DbVerifier(db), limits=api.Limits(), source=db)
    api.hub.origins |= {o for o in os.environ["LIVE_MOVE_ORIGINS"].split(",") if o}
    app = make_app(db)
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=a.port, log_level="warning", lifespan="off", ws_max_size=65536))
    task = asyncio.create_task(server.serve())
    while not server.started:
        await asyncio.sleep(0.05)
    url = f"ws://127.0.0.1:{a.port}{api.WS_PATH}"
    print(json.dumps({"game": GAME, "host_token": HOST, "url": url}), flush=True)
    rng = random.Random(a.seed)
    bots: list[asyncio.Task] = []

    async def host_state() -> dict:
        return db.host_state_sync()

    async def go_on(_state: str) -> None:
        db.next()

    recorder = Recorder(url, GAME, HOST, host_state, go_on, a.bots, a.auto) if (a.auto or a.record) else None
    rec_task = asyncio.create_task(recorder.run()) if recorder else None
    # the bots join once the projector has opened the room (a phone before the host gets 4404 and retries anyway)
    while GAME not in api.hub.rooms:
        await asyncio.sleep(0.2)
    if recorder:
        await asyncio.sleep(2.0)                      # a moment of the empty arena first
    for i in range(a.bots):
        look = {"body": BODIES[(i * 3) % 5], "colour": COLOURS[(i * 5 + 1) % 8], "eyes": "round", "hat": HATS[(i * 7 + 2) % len(HATS)]}
        db.join(pid(i), name_of(i), look)
        skill = 0.45 + rng.random() * 0.45
        bots.append(asyncio.create_task(Bot(i, url, db, skill, a.seed * 100 + i, a.right).run()))
        await asyncio.sleep(a.join_s / max(1, a.bots) * (0.5 + rng.random()))
    if recorder and a.auto:
        await recorder.done.wait()
        if a.record:
            recorder.save(a.record)
            print(json.dumps({"recorded": a.record, "messages": len(recorder.ws_log), "states": len(recorder.db_log)}), flush=True)
        server.should_exit = True
        for t in bots:
            t.cancel()
        if rec_task:
            rec_task.cancel()
    await task


if __name__ == "__main__":
    asyncio.run(main())
