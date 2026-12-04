"""Вопросы с готовыми ответами в лекции: пункты ответа по правилам, без модели.

Владелец, 04.12: «мы 21 декабря будем писать аккредитацию, 4 вопроса на каждый билет, 120 вопросов (4 предмета по 30
вопросов) нужно будет письменно вручную отвечать… сейчас скину билеты и ответы на них». Файл «вопросы и ответы» —
обычная лекция экзамена, только особого вида: строка вопроса («Вопрос 7. Дайте определение…»), строка «Ответ:» и
абзацы ответа до следующего вопроса. Для такого вопроса не нужны ни сверка моделью, ни пункты от модели: ответ уже
написан, и он точный. Здесь — три вещи, все чистые функции:

- blocks(text) — вопросы с ответами в тексте лекции (как его отдаёт parser.extract_text: абзац — строка);
- find(question, materials) — блок, чей вопрос совпадает с вопросом экзамена (с точностью до формулировки: в билетах
  «Дайте определение понятию „фотосинтез“», в файле ответов «Дайте определение фотосинтезу»), и только если он один
  такой;
- rubric(question, material, block) — эталон в форме oral.validate_rubric: абзацы ответа становятся пунктами,
  заголовок пункта — слова до «:» или «—», текст пункта — сам абзац (в source_quote, без обрезки), origin —
  "answer". Пунктов от 3 до 6: лишние сливаются с соседом, недостающие получаются делением длинного абзаца на
  предложения.

Кто зовёт: oral_api._build_rubric (эталон одного вопроса и запись шпаргалки — бесплатно, без модели) и
exams_map.run_mapping (сверка: вопрос «есть» без судьи).
"""

from __future__ import annotations

import functools
import re
from dataclasses import dataclass
from difflib import SequenceMatcher
from typing import Any, Iterable, Sequence

import oral
from retrieval import STOPWORDS

ORIGIN = "answer"
MODEL_NAME = "answer-file"
MIN_POINTS = oral.MIN_POINTS
MAX_POINTS = oral.MAX_POINTS
POINT_TEXT_CHARS = 1600
HEADING_WORDS = 7
HEADING_CHARS = 70
HEAD_LINE_CHARS = 90
MIN_BLOCKS = 2  # одна пара «вопрос — ответ» в лекции — случайность (пример в тексте), а не файл ответов
MIN_ANSWER_CHARS = 20
MATCH_EXACT = 1.0
MATCH_MIN = 0.93
MATCH_MARGIN = 0.04
REASON = "В лекции есть этот вопрос с готовым ответом."

# «Вопрос 7. …», «Вопрос № 7: …», «7. …», «7) …»
_QUESTION_RE = re.compile(r"^\s*(?:вопрос\s*)?(?:№\s*)?(\d{1,3})\s*[.):]\s*(?P<text>\S.*)$", re.IGNORECASE)
_NAMED_QUESTION_RE = re.compile(r"^\s*вопрос\s*(?:№\s*)?\d{1,3}\s*[.):]", re.IGNORECASE)
_ANSWER_RE = re.compile(r"^\s*(?:ответ|эталон(?:ный)?\s+ответ(?:а)?|эталон)\s*[:.]?\s*(?P<rest>.*)$", re.IGNORECASE)
_HEADING_RE = re.compile(r"^(?P<head>[^.:;—–]{2,%d}?)\s*(?::|—|–)\s+\S" % HEADING_CHARS)
_SENTENCE_RE = re.compile(r"(?<=[.!?…])\s+(?=[«\"(A-ZА-ЯЁ0-9])")
_MARKUP_RE = re.compile(r"(?<!\*)\*(?!\s)([^*\n]{1,80}?)(?<!\s)\*(?!\*)")  # *курсив* из Markdown: звёздочки не текст
_DEFINE_RE = re.compile(r"^\s*(?:дайте|сформулируйте)\s+определени", re.IGNORECASE)
_LETTERS_RE = re.compile(r"[^\W\d_]")


@dataclass(frozen=True)
class Block:
    """Вопрос лекции и абзацы его ответа (по порядку, без пустых)."""

    number: int
    question: str
    lines: tuple[str, ...]

    @property
    def chars(self) -> int:
        return sum(len(line) for line in self.lines)


def _clean(line: str) -> str:
    return _MARKUP_RE.sub(r"\1", " ".join(line.split()))


def _parse_blocks(text: str) -> tuple[Block, ...]:
    lines = [_clean(line) for line in (text or "").split("\n")]
    filled = [index for index, line in enumerate(lines) if line]
    starts: list[tuple[int, int, int, str, str]] = []  # (строка вопроса, строка ответа, номер, вопрос, остаток «Ответ: …»)
    for at, index in enumerate(filled[:-1]):
        question = _QUESTION_RE.match(lines[index])
        if question is None:
            continue
        answer = _ANSWER_RE.match(lines[filled[at + 1]])
        if answer is None or _QUESTION_RE.match(lines[filled[at + 1]]):
            continue
        starts.append((index, filled[at + 1], int(question.group(1)), question.group("text").strip(), answer.group("rest").strip()))
    # «7. …» без слова «Вопрос» годится, только когда так размечен весь файл: одинокая нумерованная строка перед
    # «Ответ: …» бывает и в обычной лекции (пример задачи).
    named = sum(1 for index, *_ in starts if _NAMED_QUESTION_RE.match(lines[index]))
    if named and named < len(starts):
        starts = [start for start in starts if _NAMED_QUESTION_RE.match(lines[start[0]])]
    found: list[Block] = []
    for position, (_, answer_line, number, question, rest) in enumerate(starts):
        end = starts[position + 1][0] if position + 1 < len(starts) else len(lines)
        body = ([rest] if rest else []) + [line for line in lines[answer_line + 1:end] if line]
        block = Block(number, question, tuple(body))
        if block.chars >= MIN_ANSWER_CHARS and len(question) >= 3:
            found.append(block)
    return tuple(found) if len(found) >= MIN_BLOCKS else ()


@functools.lru_cache(maxsize=32)
def _cached_blocks(text: str) -> tuple[Block, ...]:
    return _parse_blocks(text)


def blocks(text: Any) -> tuple[Block, ...]:
    """Вопросы с ответами в тексте лекции; () — это не файл ответов."""
    return _cached_blocks(text) if isinstance(text, str) and text else ()


# ── Поиск блока по вопросу экзамена ──────────────────────────────────────────────


def _comparable(text: Any) -> str:
    """Текст вопроса для сравнения: как oral.normalize, но «#» и «+» остаются словами — иначе «C#» и «C++» оба
    становятся «c», и два почти одинаковых первых вопроса двух предметов не различить."""
    value = text if isinstance(text, str) else ""
    return oral.normalize(value.replace("#", " sharp ").replace("+", " plus "))


def _similarity(left: str, right: str) -> float:
    """Похожесть двух текстов, 0..1. Пара, которая заведомо не дотягивает до порога с запасом на отрыв
    (быстрые верхние оценки difflib), не сравнивается посимвольно: её счёт — 0."""
    if left == right:
        return MATCH_EXACT
    if not left or not right:
        return 0.0
    matcher = SequenceMatcher(None, left, right, autojunk=False)
    floor = MATCH_MIN - MATCH_MARGIN
    if matcher.real_quick_ratio() < floor or matcher.quick_ratio() < floor:
        return 0.0
    return matcher.ratio()


def find(question: Any, materials: Sequence[Any]) -> tuple[Any, Block] | None:
    """(лекция, блок) для вопроса экзамена, или None. Точное совпадение текста (oral.normalize) — сразу; иначе
    самый похожий вопрос, если он похож не меньше MATCH_MIN и больше второго по похожести на MATCH_MARGIN: в билете
    и в файле ответов формулировка расходится на пару слов (на настоящих файлах похожесть от 0,96), а самый
    близкий чужой вопрос — до 0,91. Чужой ответ хуже, чем никакого: не нашли — вопрос идёт обычным путём."""
    wanted = _comparable(question)
    if len(wanted) < 3:
        return None
    best: tuple[float, Any, Block] | None = None
    second = 0.0
    for material in materials:
        for block in blocks(getattr(material, "text", None)):
            score = _similarity(wanted, _comparable(block.question))
            if score == MATCH_EXACT:
                return material, block
            if best is None or score > best[0]:
                second = best[0] if best is not None else second
                best = (score, material, block)
            elif score > second:
                second = score
    if best is None or best[0] < MATCH_MIN or best[0] - second < MATCH_MARGIN:
        return None
    return best[1], best[2]


# ── Абзацы ответа → пункты ───────────────────────────────────────────────────────


@dataclass
class _Point:
    title: str
    lines: list[str]

    @property
    def text(self) -> str:
        return "\n".join(self.lines)


def _heading(line: str) -> str:
    match = _HEADING_RE.match(line)
    if match is None:
        return ""
    head = match.group("head").strip()
    return head if len(head.split()) <= HEADING_WORDS else ""


def _first_words(line: str, limit: int = 5) -> str:
    """Начало абзаца как заголовок: до первой запятой или скобки, не больше limit слов, с «…» при обрезке."""
    clause = re.split(r"[,;(]", line, maxsplit=1)[0].strip().rstrip(".:")
    parts = clause.split()
    if len(parts) <= limit:
        return clause
    return " ".join(parts[:limit]) + "…"


def _grouped(lines: Sequence[str]) -> list[_Point]:
    """Абзац — пункт. Короткая строка с «:» в конце («Основные компоненты:») — заголовок списка: его строки идут
    в этот же пункт, пока предыдущая кончается «;» или «,» (последняя строка списка кончается точкой)."""
    points: list[_Point] = []
    open_list: _Point | None = None
    for line in lines:
        if open_list is not None and (not open_list.lines or open_list.lines[-1].rstrip().endswith((";", ","))):
            open_list.lines.append(line)
            continue
        open_list = None
        if line.endswith(":") and len(line) <= HEAD_LINE_CHARS:
            open_list = _Point(line[:-1].strip(), [])
            points.append(open_list)
            continue
        points.append(_Point(_heading(line), [line]))
    return [point for point in points if point.lines]


def _merge_extra(points: list[_Point]) -> list[_Point]:
    """Больше MAX_POINTS: два соседних пункта с наименьшей общей длиной становятся одним (заголовок — первого)."""
    points = list(points)
    while len(points) > MAX_POINTS:
        at = min(range(len(points) - 1), key=lambda i: len(points[i].text) + len(points[i + 1].text))
        left, right = points[at], points[at + 1]
        title = left.title or right.title
        points[at:at + 2] = [_Point(title, left.lines + right.lines)]
    return points


def _split_short(points: list[_Point]) -> list[_Point]:
    """Меньше MIN_POINTS: сначала список (пункт из нескольких строк) расходится на строки — каждая становится
    пунктом со своим заголовком; затем самый длинный пункт из одного абзаца делится на предложения (заголовок
    остаётся у первого). Делить нечего — пунктов остаётся сколько есть."""
    points = list(points)
    while len(points) < MIN_POINTS:
        lists = [(len(point.lines), index) for index, point in enumerate(points) if len(point.lines) > 1]
        if lists:
            _, at = max(lists)
            points[at:at + 1] = [_Point(_heading(line), [line]) for line in points[at].lines]
            continue
        candidates = [
            (len(point.text), index)
            for index, point in enumerate(points)
            if len(point.lines) == 1 and len(_SENTENCE_RE.split(point.lines[0])) > 1
        ]
        if not candidates:
            break
        _, at = max(candidates)
        point = points[at]
        sentences = [part.strip() for part in _SENTENCE_RE.split(point.lines[0]) if part.strip()]
        room = MIN_POINTS - len(points) + 1
        if len(sentences) > room:  # хвост предложений остаётся одним пунктом
            sentences = sentences[:room - 1] + [" ".join(sentences[room - 1:])]
        parts = [_Point(point.title if number == 0 else _heading(sentence), [sentence]) for number, sentence in enumerate(sentences)]
        points[at:at + 1] = parts
    return points


def _titled(points: list[_Point], question: str) -> list[_Point]:
    """У каждого пункта заголовок, и все разные: без заголовка — «Определение» у первого пункта вопроса «Дайте
    определение…», иначе первые слова абзаца; повтор получает номер."""
    seen: dict[str, int] = {}
    for index, point in enumerate(points):
        title = point.title
        if not title:
            title = "Определение" if index == 0 and _DEFINE_RE.match(question) else _first_words(point.lines[0])
        title = oral._clip_words(title, oral.TITLE_CHARS) or f"Пункт {index + 1}"
        key = oral.normalize(title)
        seen[key] = seen.get(key, 0) + 1
        if seen[key] > 1:
            title = oral._clip_words(f"{title} ({seen[key]})", oral.TITLE_CHARS)
        point.title = title
    return points


def points(block: Block) -> list[tuple[str, str]]:
    """(заголовок, текст) пунктов ответа: от MIN_POINTS (если ответ делится) до MAX_POINTS."""
    made = _titled(_merge_extra(_split_short(_grouped(block.lines))), block.question)
    return [(point.title, point.text[:POINT_TEXT_CHARS]) for point in made]


# ── Якоря: по каким словам пункт узнаётся в ответе ──────────────────────────────


def _stem(word: str) -> str:
    """Начало слова, по которому oral.part_match узнаёт его формы («фазы» → «фаз»: «фаза», «фазу»; «световая» →
    «светов»): слово до 5 букв — без последней буквы, длиннее — без двух, не короче 3 и не длиннее 8."""
    cut = 1 if len(word) <= 5 else 2
    return word[: max(3, min(8, len(word) - cut))]


def _anchor_words(text: str) -> Iterable[str]:
    for word in oral.words(text):
        if len(word) < 4 or word in STOPWORDS or word.isdigit():
            continue
        if not _LETTERS_RE.search(word):
            continue
        yield word


def _anchors(title: str, text: str, taken: set[str]) -> list[list[str]]:
    """До трёх групп по одному началу слова: сначала слова заголовка, затем текста; начало, занятое другим
    пунктом, не берётся (по нему пункты не различить). Пусто только у пункта без единого годного слова."""
    groups: list[list[str]] = []
    for word in list(_anchor_words(title)) + list(_anchor_words(text)):
        variant = oral._clean_variant(_stem(word))
        if variant is None or variant in taken:
            continue
        taken.add(variant)
        groups.append([variant])
        if len(groups) >= 3:
            break
    return groups


# ── Эталон ───────────────────────────────────────────────────────────────────────


def rubric(question: Any, material: Any, block: Block) -> dict | None:
    """Эталон ответа из блока лекции, в форме oral.validate_rubric (origin — "answer"); None — пунктов нет."""
    made = points(block)
    if not made:
        return None
    taken: set[str] = set()
    items: list[dict] = []
    for number, (title, text) in enumerate(made, start=1):
        anchors = _anchors(title, text, taken)
        if not anchors:  # все слова заняты соседями: пусть узнаётся по своему заголовку
            anchors = _anchors(title, text, set())
        first = text.split("\n", 1)[0]
        items.append(
            {
                "id": f"p{number}",
                "title": title,
                "essential": True,
                "source_quote": text,
                "source_ids": [],
                "anchors": anchors,
                "followup": {
                    "question": oral._clip_words(f"Что нужно написать в пункте «{title}»?", oral.FOLLOWUP_QUESTION_CHARS),
                    "expected": oral._clip_sentences(first, oral.FOLLOWUP_EXPECTED_CHARS) or oral._clip_words(first, oral.FOLLOWUP_EXPECTED_CHARS),
                },
            }
        )
    return {
        "v": 1,
        "question": " ".join(str(question or "").split()),
        "coverage": "full",
        "coverage_note": "",
        "fragments_considered": 0,
        "fragments_total": 0,
        "materials": [
            {
                "key": "M1",
                "material_id": str(getattr(material, "id", "") or ""),
                "title": oral._clean_title(getattr(material, "title", "")),
            }
        ],
        "points": items,
        "nearest": [],
        "origin": ORIGIN,
    }


def rubric_for(question: Any, materials: Sequence[Any]) -> dict | None:
    """Эталон вопроса экзамена из лекции с готовыми ответами, или None: такой лекции нет или вопрос в ней не найден."""
    found = find(question, materials)
    if found is None:
        return None
    material, block = found
    return rubric(question, material, block)


def answered_row(question: Any) -> bool:
    """Строка exam_questions вопроса, на который лекция отвечает сама: сверка пишет ей «есть» с методом «по
    словам» (exams_map._answered_in_lectures) — у остальных вопросов «по словам» бывает только «нет» или
    «не проверено»."""
    return isinstance(question, dict) and question.get("coverage") == "full" and question.get("coverage_method") == "lexical"


def evidence_passages(block: Block, passages: Sequence[Any], limit: int = 3) -> list[Any]:
    """Фрагменты лекции, в которых лежит блок (для доказательств сверки): те, где есть начало вопроса или начало
    одного из абзацев ответа, по порядку, не больше limit."""
    probes = [oral.normalize(line)[:60] for line in (block.question, *block.lines) if len(line) >= 20]
    probes = [probe for probe in probes if len(probe) >= 16]
    hits = []
    for passage in passages:
        body = oral.normalize(getattr(passage, "text", ""))
        if any(probe in body for probe in probes):
            hits.append(passage)
            if len(hits) >= limit:
                break
    return hits
