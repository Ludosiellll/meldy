"""POST /api/exams/parse-bank (bank_api.py): подключение к приложению, 401 без сессии, лимит 30 запросов
в минуту и 400 в день на пользователя (429 с Retry-After), ошибки {"detail", "code"} по-русски, key_mode, key_text, format, форма ответа
предпросмотра (предметы, темы, вопросы с вариантами и открытые) — и ничего не пишется в базу, единицы
не списываются, модель не зовётся.

Supabase — подменённый транспорт httpx, который записывает каждый запрос; quota.charge, quota.reserve
и BaseAgent.run подменены так, что вызов роняет тест.
"""
import asyncio
import functools
import os
import re
import sys
import threading
import time
from pathlib import Path

import httpx
import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import bank_api  # noqa: E402
import bank_parse  # noqa: E402
import child_work  # noqa: E402
import parse_child  # noqa: E402
import quota  # noqa: E402
import supabase_rest  # noqa: E402
from agents.base import BaseAgent  # noqa: E402
from ratelimit import RATE_LIMIT_DETAIL, limiter, user_or_ip_key  # noqa: E402

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "banks"
PATH = "/api/exams/parse-bank"
TOKENS = {"token-a": "user-a", "token-b": "user-b"}
BANK_TEXT = (
    "Дисциплина: Основы программирования\n"
    "Тема 1. События\n"
    "1. Какой оператор вычитает и сразу присваивает результат?\nа) +=\nб) **-=**\nв) =-\n"
    "2. Что делает директива #region?\nа) **сворачивает блок кода**\nб) удаляет код\n"
    "3. Объясните, что вернёт items?.Count ?? 0, если items равно null.\n"
)
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def blank_pdf() -> bytes:
    """PDF с одной пустой страницей: текстового слоя нет, как у скана."""
    objects = [b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
               b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>"]
    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for number, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += b"%d 0 obj\n" % number + body + b"\nendobj\n"
    xref = len(out)
    out += b"xref\n0 4\n0000000000 65535 f \n" + b"".join(b"%010d 00000 n \n" % offset for offset in offsets)
    out += b"trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % xref
    return bytes(out)


SCAN_PDF = blank_pdf()


def assert_error(response, status: int, code: str, detail: str | None = None) -> None:
    assert response.status_code == status, response.text
    body = response.json()
    assert set(body) == {"detail", "code"} and body["code"] == code
    assert re.search(r"[А-Яа-яЁё]", body["detail"]) and len(body["detail"]) <= 200
    assert not re.search(r"Error|Exception|Traceback|http", body["detail"])
    if detail is not None:
        assert body["detail"] == detail


def fixture_file(name: str, mime: str = "application/octet-stream"):
    return {"file": (name, (FIXTURES / name).read_bytes(), mime)}


@pytest.fixture
def api(monkeypatch):
    import main

    async def fake_user(request):
        token = request.headers.get("authorization", "").removeprefix("Bearer ").strip()
        if token not in TOKENS:
            raise HTTPException(status_code=401, detail="Требуется войти в аккаунт")
        return {"id": TOKENS[token]}

    sent: list[httpx.Request] = []

    def database(request: httpx.Request) -> httpx.Response:
        sent.append(request)
        return httpx.Response(500, json={"message": "в этом тесте базы нет"})

    async def charged(*args, **kwargs):
        raise AssertionError("разбор банка не тратит единиц")

    async def model(*args, **kwargs):
        raise AssertionError("разбор банка не зовёт модель")

    monkeypatch.setattr(main, "require_authenticated_user", fake_user)
    monkeypatch.setattr(main.limiter, "enabled", False)
    monkeypatch.delenv("MAX_UPLOAD_BYTES", raising=False)
    monkeypatch.setattr(supabase_rest, "_transport", httpx.MockTransport(database))
    monkeypatch.setattr(quota, "charge", charged)
    monkeypatch.setattr(quota, "reserve", charged)
    monkeypatch.setattr(BaseAgent, "run", model)
    client = TestClient(main.app, headers={"Authorization": "Bearer token-a"})
    client.sent = sent
    client.main = main
    yield client


# ── Подключение, сессия, лимит ──────────────────────────────────────────────────


def test_route_is_declared_with_its_full_path_and_mounted_in_main(api):
    assert {(route.path, frozenset(route.methods)) for route in bank_api.router.routes} == {(PATH, frozenset({"POST"}))}
    assert api.main.bank_router is bank_api.router
    assert api.post(PATH, data={"text": BANK_TEXT}).status_code == 200  # маршрут живой в приложении


def test_without_a_session_the_answer_is_401_and_nothing_is_read(monkeypatch):
    import main

    sent = []
    monkeypatch.setattr(supabase_rest, "_transport", httpx.MockTransport(lambda request: sent.append(request) or httpx.Response(500)))
    client = TestClient(main.app)
    response = client.post(PATH, data={"text": BANK_TEXT})
    assert response.status_code == 401 and response.json() == {"detail": "Требуется войти в аккаунт"}
    file_response = client.post(PATH, files=fixture_file("01_table_rows_bold.docx", DOCX))
    assert file_response.status_code == 401 and sent == []


def test_the_route_itself_refuses_a_request_without_a_signed_in_user(monkeypatch):
    monkeypatch.setattr(limiter, "enabled", False)
    bare = FastAPI()
    bare.include_router(bank_api.router)  # без middleware main.py
    assert_error(TestClient(bare).post(PATH, data={"text": BANK_TEXT}), 401, "auth", "Требуется войти в аккаунт")


def test_the_limit_is_30_a_minute_and_400_a_day_per_user(api, monkeypatch):
    """Пакет из 24 вариантов (владелец, 2026-11-04) читается за один раз: по 10 в минуту половина файлов получала 429."""
    limits = {
        name: [(str(limit.limit), limit.key_func) for limit in values]
        for name, values in api.main.limiter._route_limits.items()
        if name.startswith("bank_api.")
    }
    assert limits == {"bank_api.parse_test_bank": [("30 per 1 minute", user_or_ip_key), ("400 per 1 day", user_or_ip_key)]}

    monkeypatch.setattr(api.main.limiter, "enabled", True)
    api.main.limiter.reset()
    try:
        for _ in range(30):
            assert api.post(PATH, data={"text": BANK_TEXT}).status_code == 200
        limited = api.post(PATH, data={"text": BANK_TEXT})
        assert limited.status_code == 429 and limited.json()["detail"] == RATE_LIMIT_DETAIL
        assert 1 <= int(limited.headers["Retry-After"]) <= 61  # клиент ждёт столько и повторяет сам
        other_user = api.post(PATH, data={"text": BANK_TEXT}, headers={"Authorization": "Bearer token-b"})
        assert other_user.status_code == 200
    finally:
        api.main.limiter.reset()


class Blocking:
    """Подменный разбор: держит поток, пока тест не отпустит; считает, сколько разборов идёт сразу."""

    def __init__(self):
        self.release = threading.Event()
        self.lock = threading.Lock()
        self.running = 0
        self.most = 0

    def __call__(self, text, **options):
        with self.lock:
            self.running += 1
            self.most = max(self.most, self.running)
        try:
            self.release.wait(10)
            return bank_parse.parse_bank_text(text, **options)
        finally:
            with self.lock:
                self.running -= 1

    def wait_running(self, count: int) -> None:
        deadline = time.monotonic() + 5
        while self.running < count and time.monotonic() < deadline:
            time.sleep(0.01)
        assert self.running == count


def post_in_thread(api, token: str, results: list) -> threading.Thread:
    thread = threading.Thread(target=lambda: results.append(
        api.post(PATH, data={"text": BANK_TEXT}, headers={"Authorization": f"Bearer {token}"})))
    thread.start()
    return thread


def test_at_most_two_parses_per_user_and_three_in_all_run_at_once(api, monkeypatch, parse_in_thread):
    """Разбор — работа процессора и памяти: третий файл того же пользователя и четвёртый разбор на сервере ждут места
    (здесь — 0,3 с), потом 429 parse_busy с Retry-After; очередь чтения клиента ждёт и повторяет сама."""
    blocking = Blocking()
    monkeypatch.setattr(bank_api, "parse_bank_text", blocking)
    monkeypatch.setattr(bank_api, "PARSE_WAIT_SECONDS", 0.3)
    monkeypatch.setitem(TOKENS, "token-c", "user-c")
    results: list = []
    threads = [post_in_thread(api, "token-a", results) for _ in range(2)]
    blocking.wait_running(2)
    third = api.post(PATH, data={"text": BANK_TEXT})
    assert_error(third, 429, "parse_busy", bank_api.PARSE_BUSY_DETAIL)
    assert third.headers["Retry-After"] == str(bank_api.PARSE_RETRY_AFTER_SECONDS)
    threads.append(post_in_thread(api, "token-b", results))  # другой пользователь — третье место на сервере
    blocking.wait_running(3)
    assert_error(api.post(PATH, data={"text": BANK_TEXT}, headers={"Authorization": "Bearer token-c"}), 429, "parse_busy")
    blocking.release.set()
    for thread in threads:
        thread.join(10)
    assert [r.status_code for r in results] == [200, 200, 200] and blocking.most == 3
    assert bank_api.parse_slots.busy == 0 and not bank_api.parse_slots.users
    assert api.post(PATH, data={"text": BANK_TEXT}).status_code == 200


def test_a_parse_waits_for_a_free_place_before_refusing(api, monkeypatch, parse_in_thread):
    blocking = Blocking()
    monkeypatch.setattr(bank_api, "parse_bank_text", blocking)
    monkeypatch.setattr(bank_api, "PARSE_WAIT_SECONDS", 5)
    results: list = []
    threads = [post_in_thread(api, "token-a", results) for _ in range(2)]
    blocking.wait_running(2)
    threading.Timer(0.3, blocking.release.set).start()
    started = time.monotonic()
    assert api.post(PATH, data={"text": BANK_TEXT}).status_code == 200 and time.monotonic() - started >= 0.25
    for thread in threads:
        thread.join(10)
    assert [r.status_code for r in results] == [200, 200] and blocking.most == 2


def test_places_go_in_the_order_people_came_and_a_waiter_at_its_own_limit_does_not_hold_the_line(parse_in_thread):
    """Места — по очереди прихода (было — кто первым спросит после освобождения); ждущий, у которого уже свои
    PARSE_PER_USER разборов, не держит тех, кто за ним."""
    async def scenario():
        slots = bank_api.ParseSlots(per_user=1, total=1)
        started: list[str] = []
        release = {name: threading.Event() for name in ("a", "b", "c", "d")}

        async def parse(user: str, name: str):
            async with slots.hold(user, 5) as run:
                started.append(name)
                await run(lambda: release[name].wait(5))

        first = asyncio.ensure_future(parse("user-a", "a"))
        while not started:
            await asyncio.sleep(0.01)
        later = []
        for user, name in (("user-b", "b"), ("user-c", "c"), ("user-d", "d")):
            later.append(asyncio.ensure_future(parse(user, name)))
            await asyncio.sleep(0.05)  # b, c, d come in this order
        for name in ("a", "b", "c"):
            release[name].set()
            while len(started) < "abcd".index(name) + 2:
                await asyncio.sleep(0.01)
        release["d"].set()
        await asyncio.gather(first, *later)
        assert started == ["a", "b", "c", "d"]

        # per_user 1, total 2: A's second request waits for A's own place; B, who came after it, starts at once
        slots = bank_api.ParseSlots(per_user=1, total=2)
        gate = threading.Event()
        order: list[str] = []

        async def go(user: str, name: str):
            async with slots.hold(user, 5) as run:
                order.append(name)
                await run(lambda: gate.wait(5))

        tasks = [asyncio.ensure_future(go("user-a", "a1"))]
        await asyncio.sleep(0.05)
        tasks.append(asyncio.ensure_future(go("user-a", "a2")))
        await asyncio.sleep(0.05)
        tasks.append(asyncio.ensure_future(go("user-b", "b1")))
        await asyncio.sleep(0.3)
        assert order == ["a1", "b1"]
        gate.set()
        await asyncio.gather(*tasks)
        assert order == ["a1", "b1", "a2"] and not slots.waiting and slots.busy == 0

    asyncio.run(scenario())


def test_a_busy_answer_does_not_count_against_the_limit(api, monkeypatch, parse_in_thread):
    """«Сервер занят» — не вина пользователя: 30 разборов в минуту остаются его, сколько бы раз сервер ни просил ждать."""
    blocking = Blocking()
    monkeypatch.setattr(bank_api, "parse_bank_text", blocking)
    monkeypatch.setattr(bank_api, "PARSE_WAIT_SECONDS", 0.2)
    monkeypatch.setitem(TOKENS, "token-c", "user-c")
    monkeypatch.setattr(api.main.limiter, "enabled", True)
    api.main.limiter.reset()
    try:
        blocking.release.set()
        for _ in range(29):
            assert api.post(PATH, data={"text": BANK_TEXT}).status_code == 200
        blocking.release.clear()
        results: list = []
        threads = [post_in_thread(api, token, results) for token in ("token-b", "token-b", "token-c")]
        blocking.wait_running(3)
        for _ in range(3):
            assert_error(api.post(PATH, data={"text": BANK_TEXT}), 429, "parse_busy")
        blocking.release.set()
        for thread in threads:
            thread.join(10)
        assert api.post(PATH, data={"text": BANK_TEXT}).status_code == 200  # the 30th
        limited = api.post(PATH, data={"text": BANK_TEXT})
        assert limited.status_code == 429 and limited.json()["detail"] == RATE_LIMIT_DETAIL
    finally:
        api.main.limiter.reset()


def test_a_busy_answer_of_ones_own_two_parses_counts_against_the_limit(api, monkeypatch, parse_in_thread):
    """Свои два места заняты самим пользователем: «подождите» — его, и такой запрос считается (иначе можно слать без
    конца ждущие запросы с файлом до 16 МБ каждый). Другой пользователь при этом не ждёт."""
    blocking = Blocking()
    monkeypatch.setattr(bank_api, "parse_bank_text", blocking)
    monkeypatch.setattr(bank_api, "PARSE_WAIT_SECONDS", 0.05)
    monkeypatch.setattr(api.main.limiter, "enabled", True)
    api.main.limiter.reset()
    try:
        results: list = []
        threads = [post_in_thread(api, "token-b", results) for _ in range(2)]
        blocking.wait_running(2)
        answers = [api.post(PATH, data={"text": BANK_TEXT}, headers={"Authorization": "Bearer token-b"}) for _ in range(30)]
        assert [a.json().get("code") for a in answers[:28]] == ["parse_busy"] * 28
        assert answers[-1].status_code == 429 and answers[-1].json()["detail"] == RATE_LIMIT_DETAIL  # 2 + 28 = 30 a minute
        blocking.release.set()
        assert api.post(PATH, data={"text": BANK_TEXT}).status_code == 200  # user-a never waited
        for thread in threads:
            thread.join(10)
    finally:
        api.main.limiter.reset()


def test_a_key_file_is_read_in_the_same_place(api, monkeypatch, parse_in_thread):
    """Файл ключа — тоже разбор файла: в том же месте, что и файл с вопросами (не сбоку от мест)."""
    seen = []
    real = bank_api.read_key_file

    def read(contents, name):
        seen.append((bank_api.parse_slots.busy, dict(bank_api.parse_slots.users)))
        return real(contents, name)

    monkeypatch.setattr(bank_api, "read_key_file", read)
    response = api.post(PATH, data={"text": BANK_TEXT}, files={"key_file": ("key.txt", "1 – б\n2 – а\n".encode(), "text/plain")})
    assert response.status_code == 200, response.text
    assert seen == [(1, {"user-a": 1})]


def test_a_cancelled_request_keeps_its_place_until_its_parse_ends(parse_in_thread):
    """Разбор в потоке (без сервера форков): отменённый посреди разбора запрос (клиент ушёл) не освобождает место раньше
    потока — иначе пять отмен — пять потоков разбора сразу."""
    slots = bank_api.ParseSlots(per_user=1, total=1)
    release = threading.Event()

    async def scenario():
        async def parse():
            async with slots.hold("user-a", 0) as run:
                return await run(lambda: release.wait(5))

        task = asyncio.ensure_future(parse())
        while not slots.busy:
            await asyncio.sleep(0.01)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
        assert slots.busy == 1  # поток ещё работает
        with pytest.raises(bank_parse.BankError) as refused:
            async with slots.hold("user-a", 0):
                pass
        assert refused.value.code == "parse_busy"
        release.set()
        while slots.busy:
            await asyncio.sleep(0.01)
        assert not slots.users

    asyncio.run(scenario())


# ── Пределы разбора: дочерний процесс (parse_child.py) ─────────────────────────

in_child = pytest.mark.skipif(not parse_child.available(), reason="no fork server on this platform")


@in_child
def test_the_parse_runs_in_a_child_process(api, monkeypatch):
    """Разбор — в дочернем процессе: не держит ни цикл событий, ни GIL сервера, и его можно остановить."""
    monkeypatch.setattr(bank_api, "parse_bank_text", child_work.where)
    seen = api.post(PATH, data={"text": BANK_TEXT}).json()
    assert seen["pid"] != os.getpid() and seen["loop"] is False


@in_child
def test_a_parse_past_its_time_is_stopped_refused_and_its_place_given_back(api, monkeypatch, tmp_path):
    """Разбор, который не кончается (регулярное выражение с перебором, бомба): через PARSE_SECONDS (здесь — 0,5 с
    вместо минуты) его процесс убит — процессор свободен, место отдано, ответ 413 parse_too_long. Поток так не
    остановить."""
    monkeypatch.setattr(bank_api, "PARSE_SECONDS", 0.5)
    monkeypatch.setattr(bank_api, "parse_bank_text", child_work.spin)
    started = time.monotonic()
    response = api.post(PATH, data={"text": str(tmp_path / "pid")})
    assert_error(response, 413, "parse_too_long", bank_api.PARSE_TOO_LONG_DETAIL)
    assert response.json()["detail"] == "Файл слишком сложный: разбор занял больше минуты. Разбейте его на части или вставьте текст."
    assert time.monotonic() - started < 5
    assert bank_api.parse_slots.busy == 0 and not bank_api.parse_slots.users
    assert child_work.gone(child_work.pid_from(tmp_path / "pid"))
    monkeypatch.setattr(bank_api, "parse_bank_text", bank_parse.parse_bank_text)
    assert api.post(PATH, data={"text": BANK_TEXT}).status_code == 200


@in_child
def test_a_key_file_past_its_time_is_refused_in_the_key_file_s_words(api, monkeypatch, tmp_path):
    monkeypatch.setattr(bank_api, "PARSE_SECONDS", 0.5)
    monkeypatch.setattr(bank_api, "read_key_file", child_work.spin_key)
    response = api.post(PATH, data={"text": BANK_TEXT},
                        files={"key_file": ("key.txt", str(tmp_path / "pid").encode(), "text/plain")})
    assert_error(response, 413, "key_file_parse_too_long",
                 "Файл ключа: файл слишком сложный: разбор занял больше минуты. Разбейте его на части или вставьте текст.")
    assert bank_api.parse_slots.busy == 0 and child_work.gone(child_work.pid_from(tmp_path / "pid"))


@in_child
def test_a_parse_over_its_memory_cap_is_refused(api, monkeypatch, tmp_path):
    """Больше PARSE_MEMORY_BYTES (здесь — 64 МБ вместо гигабайта) — 413 parse_too_big, место отдано. Настоящий файл
    тоже: XML, которому не хватило памяти, — не «файл не прочитан», а «не хватило памяти»."""
    monkeypatch.setattr(bank_api, "PARSE_MEMORY_BYTES", 64 << 20)
    monkeypatch.setattr(bank_api, "parse_bank_text", child_work.hungry)
    response = api.post(PATH, data={"text": str(tmp_path / "pid")})
    assert_error(response, 413, "parse_too_big", bank_api.PARSE_TOO_BIG_DETAIL)
    assert response.json()["detail"] == "Файл слишком сложный: на разбор не хватило памяти. Разбейте его на части или вставьте текст."
    assert bank_api.parse_slots.busy == 0 and child_work.gone(child_work.pid_from(tmp_path / "pid"))
    monkeypatch.setattr(bank_api, "PARSE_MEMORY_BYTES", 4 << 20)
    csharp = {"file": ("csharp_table.docx", (FIXTURES / "synthetic" / "csharp_table.docx").read_bytes(), DOCX)}
    assert_error(api.post(PATH, files=csharp), 413, "parse_too_big", bank_api.PARSE_TOO_BIG_DETAIL)
    assert bank_api.parse_slots.busy == 0


WILD = FIXTURES / "wild" / "files"


@in_child
def test_a_file_reads_the_same_in_a_child_process_as_in_a_thread(api, monkeypatch):
    """Ответ маршрута — те же байты, что при разборе в потоке (как до дочернего процесса): каждый формат, картинки,
    ключ строками и отдельным файлом, отказ."""
    def wild(name: str):
        return {"file": (name, (WILD / name).read_bytes(), "application/octet-stream")}

    questions = ("16_questions_only.docx", (FIXTURES / "16_questions_only.docx").read_bytes(), DOCX)
    key = ("Ключ.txt", (FIXTURES / "16_key.txt").read_bytes(), "text/plain")
    asks = [
        {"files": fixture_file("01_table_rows_bold.docx", DOCX)},
        {"files": wild("w111_pictures.docx"), "data": {"pictures": "1"}},
        {"files": fixture_file("11_columns_key.xlsx")},
        {"files": wild("k01_csv_english_letter_key.csv")},
        {"files": wild("k04_html_word_export_red_key.html")},
        {"files": wild("k09_pdf_bold_font_key.pdf")},
        {"files": wild(next(path.name for path in sorted(WILD.glob("*.xml"))))},
        {"files": wild(next(path.name for path in sorted(WILD.glob("*.md"))))},
        {"data": {"text": BANK_TEXT, "key_text": "1 – а\n2 – б"}},
        {"files": {"file": questions, "key_file": key}, "data": {"key_section": "0"}},
        {"files": {"file": ("Тест.docx", b"broken", DOCX)}},
    ]
    in_child = [api.post(PATH, **ask) for ask in asks]
    monkeypatch.setattr(bank_api, "PARSE_IN_CHILD", False)
    in_thread = [api.post(PATH, **ask) for ask in asks]
    assert [r.status_code for r in in_child] == [200] * 10 + [422]
    assert [(r.status_code, r.content) for r in in_child] == [(r.status_code, r.content) for r in in_thread]
    assert any(item["images"] for item in in_child[1].json()["items"])


@in_child
def test_a_cancelled_request_stops_its_parse_and_frees_its_place_at_once(tmp_path):
    """Отменённый посреди разбора запрос (клиент ушёл): процесс разбора убит сразу и место свободно тогда же, а не когда
    разбор кончится сам (этот — никогда)."""
    slots = bank_api.ParseSlots(per_user=1, total=1)
    pid_file = tmp_path / "pid"

    async def scenario():
        async def parse():
            async with slots.hold("user-a", 0) as run:
                return await run(functools.partial(child_work.spin, str(pid_file)))

        task = asyncio.ensure_future(parse())
        deadline = time.monotonic() + 5
        while not (pid_file.exists() and pid_file.read_text()) and time.monotonic() < deadline:
            await asyncio.sleep(0.01)
        assert slots.busy == 1
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
        started = time.monotonic()
        while slots.busy and time.monotonic() - started < 5:
            await asyncio.sleep(0.01)
        assert time.monotonic() - started < 2 and slots.busy == 0 and not slots.users
        async with slots.hold("user-a", 0):  # the place is free again
            pass

    asyncio.run(scenario())
    assert child_work.gone(int(pid_file.read_text()))


def test_without_a_fork_server_the_parse_runs_in_a_thread_and_says_so_once(api, monkeypatch, capsys):
    """Нет сервера форков (Windows) или процесс не запустить — разбор в потоке, как раньше; в журнал — один раз."""
    monkeypatch.setattr(bank_api, "_thread_said", False)
    monkeypatch.setattr(parse_child, "available", lambda: False)
    assert [api.post(PATH, data={"text": BANK_TEXT}).status_code for _ in range(2)] == [200, 200]
    assert capsys.readouterr().out.count("Bank parse: in a thread") == 1

    def no_child(self):
        raise parse_child.Unavailable("ConnectionRefusedError: the fork server is gone")

    monkeypatch.setattr(bank_api, "_thread_said", False)
    monkeypatch.setattr(parse_child, "available", lambda: True)
    monkeypatch.setattr(parse_child.Job, "run", no_child)
    responses = [api.post(PATH, data={"text": BANK_TEXT}) for _ in range(2)]
    assert [r.status_code for r in responses] == [200, 200] and responses[0].json()["stats"]["items"] == 3
    logged = capsys.readouterr().out
    assert logged.count("Bank parse: in a thread") == 1 and "the fork server is gone" in logged


# ── Ответ ───────────────────────────────────────────────────────────────────────


def test_pasted_text_returns_the_preview_and_nothing_is_written_or_charged(api, quota_on):
    response = api.post(PATH, data={"text": BANK_TEXT})
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["method"] == "rules" and body["layout"] == "numbered_paragraphs"
    assert body["subjects"] == [{"index": 1, "title": "Основы программирования", "evidence": "heading", "items": 3}]
    assert body["topics"] == [{"index": 1, "title": "Тема 1. События", "subject": 1, "items": 3}]
    assert body["key_source"] == {"bold": 2} and body["format_signal"] == "bold" and body["marker"] is None
    first, second, third = body["items"]
    assert first == {
        "position": 1, "label": "1", "subject": 1, "topic": 1, "kind": "single",
        "text": "Какой оператор вычитает и сразу присваивает результат?", "options": ["+=", "-=", "=-"], "correct": [1],
        "order": [], "pairs": [], "answer": None, "evidence": "bold", "flags": [], "code": True, "where": "строка 3",
        "marks": {"bold": [0, 1, 0]}, "images": None,
        # этап 2: строки вопроса в нумерации фрагментов, уверенность разбора и её причины
        "lines": [3, 6], "confidence": 1.0, "doubts": [],
    }
    assert body["doubtful"] == 0 and body["source_lines"] == [] and body["line_count"] == 10
    assert body["ai_offer"] == {"worth": False, "reasons": [], "questions": 0, "units": 0, "doubtful": 0}
    assert second["options"] == ["сворачивает блок кода", "удаляет код"] and second["correct"] == [0]
    assert third["kind"] == "open" and third["options"] == [] and third["correct"] == [] and third["flags"] == []
    assert third["text"] == "Объясните, что вернёт items?.Count ?? 0, если items равно null." and third["marks"] == {"bold": []}
    assert body["stats"] == {"items": 3, "with_key": 2, "no_key": 0, "ambiguous": 0, "to_check": 0, "duplicates": 0,
                             "kinds": {"single": 2, "open": 1}, "options": {"0": 1, "2": 1, "3": 1}, "gaps": [], "key_lists": 0}
    assert body["warnings"] == [] and api.sent == []


def test_docx_txt_md_and_xlsx_files_are_parsed(api):
    owner = api.post(PATH, files=fixture_file("01_table_rows_bold.docx", DOCX)).json()
    assert owner["stats"]["items"] == 12 and owner["key_source"] == {"bold": 12} and len(owner["topics"]) == 3
    assert owner["items"][0]["where"] == "таблица 1, строка 3"
    mytest = api.post(PATH, files=fixture_file("07_mytest_plusminus.txt", "text/plain")).json()
    assert mytest["marker"] == "plus_minus" and mytest["stats"]["items"] == 7
    markdown = api.post(PATH, files={"file": ("Тест.MD", BANK_TEXT.encode(), "text/markdown")}).json()
    assert markdown["key_source"] == {"bold": 2}
    sheet = api.post(PATH, files=fixture_file("11_columns_key.xlsx")).json()
    assert sheet["layout"] == "table_option_columns" and sheet["key_source"] == {"key_column": 12}
    assert sheet["items"][0]["where"] == "лист 1, строка 3"
    session = api.post(PATH, files=fixture_file("20_two_subjects.docx", DOCX)).json()
    assert [(s["title"], s["items"]) for s in session["subjects"]] == [("Основы программирования", 12), ("История Беларуси", 6)]
    assert api.sent == []


def test_key_mode_key_text_and_format_are_passed_to_the_parser(api):
    owner = fixture_file("01_table_rows_bold.docx", DOCX)
    first = api.post(PATH, files=owner, data={"key_mode": "first_option"}).json()
    assert first["key_source"] == {"first_option": 12}
    none = api.post(PATH, files=owner, data={"key_mode": "none"}).json()
    assert none["key_source"] == {} and none["stats"]["no_key"] == 12
    key_text = (FIXTURES / "16_key.txt").read_text(encoding="utf-8")
    keyed = api.post(PATH, files=fixture_file("16_questions_only.docx", DOCX), data={"key_text": key_text}).json()
    assert keyed["key_source"] == {"key_text": 12} and keyed["stats"]["no_key"] == 0
    subpoints = fixture_file("26_open_subpoints.txt", "text/plain")
    auto = api.post(PATH, files=subpoints).json()
    assert auto["stats"]["kinds"] == {"single": 3, "open": 2}
    opened = api.post(PATH, files=subpoints, data={"format": "open"}).json()
    assert opened["stats"]["kinds"] == {"open": 5}
    assert opened["items"][0]["text"] == "Экономические системы:\nа) традиционная;\nб) рыночная;\nв) смешанная."
    as_test = api.post(PATH, files=fixture_file("24_open_list.txt", "text/plain"), data={"format": "test"})
    assert_error(as_test, 422, "no_items", bank_parse.NO_TEST_ITEMS_DETAIL)



def test_a_key_file_beside_the_questions_supplies_the_key_and_its_errors_say_key_file(api):
    """Ключ отдельным файлом (владелец, 2026-10-14): «16_key.txt» рядом с «16_questions_only.docx»."""
    questions = ("16_questions_only.docx", (FIXTURES / "16_questions_only.docx").read_bytes(), DOCX)
    key = ("Ключ.txt", (FIXTURES / "16_key.txt").read_bytes(), "text/plain")
    keyed = api.post(PATH, files={"file": questions, "key_file": key}).json()
    assert keyed["key_source"] == {"key_text": 12} and keyed["key_file"] == {
        "sections": [{"title": "", "variant": None, "count": 12}], "used": 0}
    chosen = api.post(PATH, files={"file": questions, "key_file": key}, data={"key_section": "0"}).json()
    assert chosen["key_file"]["used"] == 0
    empty = api.post(PATH, files={"file": questions, "key_file": ("Ключ.txt", "ответы позже".encode(), "text/plain")})
    assert_error(empty, 422, "no_keys", "Файл ключа: в файле ключа не нашли пар «номер — ответ»: нужна таблица «1 | А» или строки «1 – А».")
    old = api.post(PATH, files={"file": questions, "key_file": ("Ключ.doc", b"\xd0\xcf\x11\xe0", "application/msword")})
    assert old.status_code == 415 and old.json()["code"] == "key_file_old_doc"
    assert api.post(PATH, files={"file": questions}, data={"key_section": "один"}).status_code == 400



def test_pictures_come_only_when_the_page_asks_for_them(api):
    """pictures=1 — страница, которая сохраняет картинки; без него (закэшированная старая страница) — флаг has_image."""
    import io as _io
    from docx import Document as _Document
    import test_bank_parse as tbp
    doc = _Document()
    doc.add_paragraph("1. Что на схеме?")
    doc.add_picture(_io.BytesIO(tbp.png((255, 0, 0))))
    doc.add_paragraph("а) ").add_run("Блок-схема").bold = True
    doc.add_paragraph("б) Таблица")
    buffer = _io.BytesIO()
    doc.save(buffer)
    file = {"file": ("bank.docx", buffer.getvalue(), DOCX)}
    old = api.post(PATH, files=file).json()
    assert old["pictures"] == {} and "has_image" in old["items"][0]["flags"]
    new = api.post(PATH, files=file, data={"pictures": "1"}).json()
    assert len(new["pictures"]) == 1 and new["items"][0]["images"]["stem"] and "has_image" not in new["items"][0]["flags"]


RESPONSE_KEYS = {"method", "layout", "layouts_seen", "variant", "pictures", "confidence", "key_source", "format_signal", "format_signals",
                 "mark_share", "marker", "markers", "subjects", "topics", "skipped", "warnings", "items", "stats",
                 "doubtful", "line_count", "source_lines", "ai_offer"}
ITEM_KEYS = {"position", "label", "subject", "topic", "kind", "text", "options", "correct", "order", "pairs", "answer",
             "evidence", "flags", "code", "where", "marks", "images", "lines", "confidence", "doubts"}


def test_synthetic_banks_come_back_whole_and_in_the_same_shape(api):
    """Синтетические банки: ключ одной строкой в конце DOCX и код между вопросом и «+»/«-» в TXT — через маршрут
    приходят все вопросы с ключами, код остаётся в тексте вопроса; форма ответа прежняя."""
    keylist = api.post(PATH, files=fixture_file("synthetic/networks_keylist_slice.docx", DOCX))
    assert keylist.status_code == 200, keylist.text
    body = keylist.json()
    assert set(body) == RESPONSE_KEYS and all(set(item) == ITEM_KEYS for item in body["items"])
    assert body["stats"]["items"] == 50 and body["key_source"] == {"key_list": 50} and body["stats"]["to_check"] == 0
    route = next(item for item in body["items"] if item["text"].startswith("Дан фрагмент таблицы маршрутизации"))
    assert "\n0.0.0.0        0.0.0.0          192.168.1.1    192.168.1.10\n" in route["text"] and len(route["options"]) == 5
    plus = api.post(PATH, files=fixture_file("synthetic/os_plus_slice.txt", "text/plain")).json()
    assert set(plus) == RESPONSE_KEYS and plus["marker"] == "plus_minus"
    assert plus["stats"]["items"] == 55 and plus["key_source"] == {"marker": 55} and plus["stats"]["options"] == {"5": 55}
    fork = next(item for item in plus["items"] if "fork();" in item["text"])
    assert fork["text"].splitlines()[1:3] == ["#include <stdio.h>", "#include <unistd.h>"] and len(fork["options"]) == 5
    assert api.sent == []


# ── Ошибки ──────────────────────────────────────────────────────────────────────


@pytest.mark.parametrize(("request_kwargs", "status", "code", "detail"), [
    ({"files": {"file": ("Тест.doc", b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"\0" * 64, "application/msword")}}, 415, "old_doc",
     "Это файл Word старого формата (.doc). Откройте его в Word, сохраните как DOCX и загрузите снова."),
    ({"files": {"file": ("Тест.odt", b"anything", "application/vnd.oasis.opendocument.text")}}, 415, "unsupported",
     "Этот формат не читаем. Подойдут Word (DOCX), Excel (XLSX), PDF, текст (TXT, MD, CSV), HTML и Moodle XML."),
    ({"files": {"file": ("Тест.pdf", SCAN_PDF, "application/pdf")}}, 422, "scan_pdf",
     "В этом PDF нет текста — это скан. Пришлите Word или текстовый файл."),
    ({"files": {"file": ("Тест.xls", b"\xd0\xcf\x11\xe0", "application/vnd.ms-excel")}}, 415, "unsupported", None),
    ({"files": {"file": ("Тест.docx", b"not a zip at all", DOCX)}}, 422, "unreadable",
     "Не удалось прочитать файл. Сохраните его заново в Word как DOCX и попробуйте ещё раз."),
    ({"files": {"file": ("Тест.txt", b"", "text/plain")}}, 422, "empty_file", "Файл пустой. Выберите другой файл."),
    ({"data": {"text": "Просто строка без вопросов"}}, 422, "no_items",
     "Не нашли вопросов. Проверьте, что в файле есть пронумерованные вопросы."),
    ({"data": {"text": "\n".join(f"{n}. Вопрос {n}?" for n in range(1, 2002))}}, 413, "too_many",
     "В файле больше 2000 вопросов. Разделите его на части и загрузите по очереди."),
    ({"files": {"text": (None, "1. Вопрос?\n" + "а" * 2_000_000)}}, 413, "too_much_text", bank_parse.TOO_MUCH_TEXT_DETAIL),
    ({"data": {"text": "1. Вопрос?\n" + "а" * 2_000_000}}, 413, "too_much_text", bank_parse.TOO_MUCH_TEXT_DETAIL),  # поле больше 8 МБ
    ({"data": {"text": BANK_TEXT}, "files": {"file": ("Тест.txt", BANK_TEXT.encode(), "text/plain")}}, 400, "both_inputs", None),
    ({"data": {"text": "   "}}, 400, "no_input", None),
    ({"data": {"text": BANK_TEXT, "key_mode": "teacher"}}, 400, "bad_form", None),
    ({"data": {"text": BANK_TEXT, "format": "essay"}}, 400, "bad_form", None),
    ({"data": {"text": BANK_TEXT, "key_text": "1 – а\n" * 6000}}, 400, "key_text_too_long", None),
])
def test_errors_come_with_a_code_and_a_russian_text(api, request_kwargs, status, code, detail):
    assert_error(api.post(PATH, **request_kwargs), status, code, detail)
    assert api.sent == []


def test_a_file_over_the_upload_limit_is_413_file_too_big(api, monkeypatch):
    monkeypatch.setenv("MAX_UPLOAD_BYTES", "1000")
    response = api.post(PATH, files={"file": ("Тест.txt", ("1. Вопрос?\nа) да\nб) нет\n" * 100).encode(), "text/plain")})
    assert_error(response, 413, "file_too_big", "Файл слишком большой. Максимальный размер: 1000 байт")


def test_old_word_and_unknown_formats_are_refused_before_the_upload_is_read(api, monkeypatch):
    monkeypatch.setenv("MAX_UPLOAD_BYTES", "10")  # файл больше предела, но ответ — про формат
    big_odt = {"file": ("Тест.odt", b"PK" + b"0" * 1000, "application/vnd.oasis.opendocument.text")}
    assert_error(api.post(PATH, files=big_odt), 415, "unsupported")
    big_doc = {"file": ("Тест.doc", b"\xd0\xcf\x11\xe0" + b"0" * 1000, "application/msword")}
    assert_error(api.post(PATH, files=big_doc), 415, "old_doc")


# ── Без базы, без единиц, вне цикла событий ─────────────────────────────────────


def test_nothing_is_written_to_the_database_and_no_units_are_charged(api, quota_on):
    responses = [
        api.post(PATH, data={"text": BANK_TEXT}),
        api.post(PATH, files=fixture_file("01_table_rows_bold.docx", DOCX), data={"key_mode": "none"}),
        api.post(PATH, files=fixture_file("11_columns_key.xlsx")),
        api.post(PATH, files={"file": ("Тест.docx", b"broken", DOCX)}),
    ]
    assert [response.status_code for response in responses] == [200, 200, 200, 422]
    assert api.sent == []  # ни одного запроса к Supabase: ни записи, ни списания, ни журнала вызовов
    for module in ("bank_api", "bank_parse", "bank_docx"):
        source = (Path(__file__).resolve().parents[1] / f"{module}.py").read_text(encoding="utf-8")
        assert not re.search(r"^\s*(?:import|from)\s+(?:supabase_rest|quota|agents|exams_parse|ocr)\b", source, re.M), module


def test_parsing_runs_off_the_event_loop(api, monkeypatch, parse_in_thread):
    seen = {}
    real = bank_api.parse_bank_text

    def spy(*args, **kwargs):
        try:
            asyncio.get_running_loop()
            seen["loop"] = True
        except RuntimeError:
            seen["loop"] = False
        return real(*args, **kwargs)

    monkeypatch.setattr(bank_api, "parse_bank_text", spy)
    assert api.post(PATH, data={"text": BANK_TEXT}).status_code == 200
    assert seen == {"loop": False}


# ── Файл «вопросы и ответы»: страница импорта получает пометку answers_file (answer_blocks.py) ────────────


def test_a_file_of_questions_with_ready_answers_is_noted_so_the_page_can_send_it_to_the_right_door(api):
    answers = "\n".join(
        part
        for n in range(1, 7)
        for part in (
            f"Вопрос {n}. Опишите растение номер {n} и условия его жизни.",
            "Ответ:",
            f"Строение: у растения номер {n} есть корень, стебель и листья.",
            f"Условия: растению номер {n} нужны свет, вода и почва.",
        )
    )
    response = api.post("/api/exams/parse-bank", data={"text": answers})
    assert response.status_code == 200, response.text
    codes = [warning["code"] for warning in response.json()["warnings"]]
    assert codes.count("answers_file") == 1
    message = next(warning["message"] for warning in response.json()["warnings"] if warning["code"] == "answers_file")
    assert "по билетам" in message and "лекции" in message
    # an ordinary test has no such note
    plain = api.post("/api/exams/parse-bank", data={"text": "1. Столица Франции?\nа) Париж\nб) Рим\nОтвет: а\n\n2. Столица Италии?\nа) Париж\nб) Рим\nОтвет: б"})
    assert plain.status_code == 200, plain.text
    assert "answers_file" not in [warning["code"] for warning in plain.json()["warnings"]]
