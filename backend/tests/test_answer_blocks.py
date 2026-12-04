"""Лекция «вопросы и ответы»: блоки, поиск вопроса экзамена, пункты по правилам, эталон (answer_blocks.py).

Все тексты выдуманы; настоящих файлов владельца здесь нет и не должно быть.
"""

from dataclasses import dataclass

import pytest

import answer_blocks
import oral

QA = """Вопросы и ответы по ботанике
Вопрос 1. Дайте определение фотосинтезу. Назовите его фазы. Объясните роль хлорофилла.
Ответ:
Фотосинтез — процесс образования органических веществ из углекислого газа и воды на свету.

Фазы: световая (в тилакоидах, образуются АТФ и НАДФ·H) и темновая (цикл Кальвина в строме).
Хлорофилл: пигмент, который поглощает красный и синий свет и отдаёт энергию реакционному центру.
Значение: кислород атмосферы и первичная продукция для всех цепей питания.
Вопрос 2. Назовите и охарактеризуйте ткани растений.
Ответ:
Ткани растений:
образовательная — делящиеся клетки верхушек побега и корня;
покровная — кожица и пробка, защита и газообмен;
проводящая — ксилема несёт воду, флоэма несёт сахара.
Вопрос 3. Опишите строение цветка.
Ответ: Цветок состоит из цветоножки, цветоложа, околоцветника, тычинок и пестика. Околоцветник бывает простым и двойным. Тычинка состоит из нити и пыльника. Пестик состоит из завязи, столбика и рыльца.
"""

LECTURE = """Лекция 4. Клетка растения
Клетка растения окружена клеточной стенкой из целлюлозы. В цитоплазме лежат пластиды и крупная вакуоль.
Пример. 1. Сколько хромосом у гороха?
Ответ: четырнадцать, по семь в гамете, и это видно под микроскопом.
"""


@dataclass
class Material:
    id: str
    title: str
    text: str


def test_blocks_are_the_questions_with_their_answers_and_an_ordinary_lecture_has_none():
    found = answer_blocks.blocks(QA)
    assert [block.number for block in found] == [1, 2, 3]
    assert found[0].question == "Дайте определение фотосинтезу. Назовите его фазы. Объясните роль хлорофилла."
    assert len(found[0].lines) == 4 and found[0].lines[0].startswith("Фотосинтез — процесс")
    assert found[0].lines[-1].startswith("Значение:")
    # «Ответ: …» with words on its own line: the words are the answer's first paragraph
    assert found[2].lines[0].startswith("Цветок состоит из цветоножки")
    # one numbered line before «Ответ: …» in a lecture is an example, not an answers file
    assert answer_blocks.blocks(LECTURE) == ()
    assert answer_blocks.blocks("") == () and answer_blocks.blocks(None) == ()


def test_a_question_is_found_by_its_words_even_when_the_ticket_says_it_a_little_differently():
    material = Material("m1", "Ответы", QA)
    exact = answer_blocks.find("Опишите строение цветка.", [material])
    assert exact is not None and exact[1].number == 3 and exact[0] is material
    # a ticket's wording: «понятию „фотосинтез“» for «фотосинтезу»
    close = answer_blocks.find("Дайте определение понятию «фотосинтез». Назовите его фазы. Объясните роль хлорофилла.", [material])
    assert close is not None and close[1].number == 1
    # another question of the same subject is not this one's answer: better none than a stranger's
    assert answer_blocks.find("Дайте определение дыханию растений. Назовите его этапы.", [material]) is None
    assert answer_blocks.find("", [material]) is None
    assert answer_blocks.find("Опишите строение цветка.", [Material("m2", "Лекция", LECTURE)]) is None


def test_two_questions_that_differ_only_in_a_sign_are_told_apart():
    sharp = "Вопрос 1. Кто придумал ноту до# и где она стоит на клавиатуре? Опишите её звучание.\nОтвет:\nДо# — чёрная клавиша справа от до, на полтона выше."
    plus = "Вопрос 1. Кто придумал ноту до+ и где она стоит на клавиатуре? Опишите её звучание.\nОтвет:\nДо+ — условная запись увеличенного трезвучия от до."
    filler = "\nВопрос 2. Опишите мажорную гамму.\nОтвет:\nМажорная гамма строится по схеме тон, тон, полутон, три тона, полутон."
    materials = [Material("a", "Первый", sharp + filler), Material("b", "Второй", plus + filler.replace("мажорную", "минорную"))]
    one = answer_blocks.find("Кто придумал ноту до# и где она стоит на клавиатуре? Опишите её звучание.", materials)
    two = answer_blocks.find("Кто придумал ноту до+ и где она стоит на клавиатуре? Опишите её звучание.", materials)
    assert one is not None and one[0].id == "a" and "чёрная клавиша" in one[1].lines[0]
    assert two is not None and two[0].id == "b" and "трезвучия" in two[1].lines[0]


def test_paragraphs_become_points_with_the_words_before_the_colon_or_dash_as_headings():
    first, second, third = answer_blocks.blocks(QA)
    assert [title for title, _ in answer_blocks.points(first)] == ["Фотосинтез", "Фазы", "Хлорофилл", "Значение"]
    assert answer_blocks.points(first)[1][1].startswith("Фазы: световая")
    # a list under «Ткани растений:» is one point; with too few points it opens into its lines
    titles = [title for title, _ in answer_blocks.points(second)]
    assert titles == ["образовательная", "покровная", "проводящая"]
    # one long paragraph: its sentences, the first under «Определение»-like first words
    parts = answer_blocks.points(third)
    assert len(parts) == 3 and parts[0][1].startswith("Цветок состоит") and parts[2][1].startswith("Тычинка состоит")
    assert parts[2][1].endswith("столбика и рыльца.")


def test_more_than_six_paragraphs_join_their_shortest_neighbours_and_headings_never_repeat():
    lines = tuple(f"Свойство {n}: описание свойства номер {n} " + "слово " * n for n in range(1, 10))
    made = answer_blocks.points(answer_blocks.Block(1, "Назовите свойства.", lines))
    assert len(made) == answer_blocks.MAX_POINTS == 6
    assert sum(text.count("\n") + 1 for _, text in made) == 9  # nothing is lost
    same = answer_blocks.points(answer_blocks.Block(1, "Назовите виды.", ("Вид: первый, самый частый.", "Вид: второй, редкий.", "Вид: третий, особый.")))
    assert [title for title, _ in same] == ["Вид", "Вид (2)", "Вид (3)"]
    plain = answer_blocks.points(answer_blocks.Block(1, "Дайте определение алгоритму.", ("Это конечная последовательность точных действий.", "Свойства: дискретность и массовость.", "Формы записи: словесная и блок-схема.")))
    assert plain[0][0] == "Определение"


def test_the_rubric_has_the_shape_the_app_reads_and_says_where_it_is_from():
    material = Material("m1", "Ответы по ботанике", QA)
    rubric = answer_blocks.rubric_for("Дайте определение фотосинтезу. Назовите его фазы. Объясните роль хлорофилла.", [material])
    assert rubric is not None and rubric["origin"] == "answer" and rubric["coverage"] == "full"
    assert rubric["materials"] == [{"key": "M1", "material_id": "m1", "title": "Ответы по ботанике"}]
    points = rubric["points"]
    assert [point["id"] for point in points] == ["p1", "p2", "p3", "p4"]
    assert all(point["essential"] is True and point["source_ids"] == [] for point in points)
    # the point's text is the answer's own paragraph, whole
    assert points[1]["source_quote"] == "Фазы: световая (в тилакоидах, образуются АТФ и НАДФ·H) и темновая (цикл Кальвина в строме)."
    for point in points:
        assert point["anchors"] and all(oral._clean_variant(variant) == variant for group in point["anchors"] for variant in group)
        assert point["followup"]["question"] and point["followup"]["expected"]
        assert len(point["title"]) <= oral.TITLE_CHARS
    # a point is recognised by words of its own: no stem belongs to two points
    stems = [variant for point in points for group in point["anchors"] for variant in group]
    assert len(stems) == len(set(stems))
    assert oral.probably_named(points[1]["anchors"], oral.words("сначала идёт световая фаза, потом темновая"))
    assert answer_blocks.rubric_for("Чего в файле нет вовсе, никак", [material]) is None


def test_markdown_stars_are_not_text_and_long_points_are_cut():
    text = "Вопрос 1. Назовите виды памяти.\nОтвет:\nВиды: *оперативная* и *постоянная* память.\nВопрос 2. Назовите шины.\nОтвет:\nШины: адреса, данных и управления, и это все три шины."
    (first, _) = answer_blocks.blocks(text)
    assert first.lines == ("Виды: оперативная и постоянная память.",)
    long = answer_blocks.Block(1, "Опишите.", tuple(f"Часть {n}: " + "очень длинное описание " * 120 for n in range(1, 4)))
    assert all(len(body) <= answer_blocks.POINT_TEXT_CHARS for _, body in answer_blocks.points(long))


@pytest.mark.parametrize("limit", [1, 2])
def test_evidence_is_the_lectures_fragments_that_hold_the_block(limit):
    from retrieval import material_passages

    passages = material_passages("m1", "Ответы", QA)
    block = answer_blocks.blocks(QA)[1]
    found = answer_blocks.evidence_passages(block, passages, limit)
    assert 1 <= len(found) <= limit
    assert any("ткани растений" in oral.normalize(passage.text) for passage in found)
