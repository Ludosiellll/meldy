"""Fills the organisers' template (base.pptx: title, five copies of the content slide, contacts) with Meldy's deck."""
import os
import sys
from pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from PIL import Image

BASE, OUT, WORK = sys.argv[1], sys.argv[2], sys.argv[3]
QR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'qr.png')
MEDIA = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'cf11', 'media', 'product') + os.sep
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
SOFT = RGBColor(0xF3, 0xE3, 0xF5)
INK = RGBColor(0x2A, 0x10, 0x38)
MUTE = RGBColor(0x5B, 0x47, 0x66)
YELLOW = RGBColor(0xFF, 0xE6, 0x00)
ORANGE = RGBColor(0xE2, 0x4A, 0x3B)
BLUE = RGBColor(0x5C, 0x9D, 0xE8)
FONT = 'Calibri'

prs = Presentation(BASE)
slides = list(prs.slides)


def text(slide, x, y, w, h, value, size, bold=False, color=WHITE, align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP, name=None, spacing=None):
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    if name:
        box.name = name
    frame = box.text_frame
    frame.word_wrap = True
    frame.margin_left = frame.margin_right = frame.margin_top = frame.margin_bottom = 0
    frame.vertical_anchor = anchor
    lines = value if isinstance(value, list) else [value]
    for index, line in enumerate(lines):
        para = frame.paragraphs[0] if index == 0 else frame.add_paragraph()
        para.alignment = align
        if spacing is not None and index > 0:
            para.space_before = Pt(spacing)
        run = para.add_run()
        run.text = line
        run.font.size = Pt(size)
        run.font.bold = bold
        run.font.name = FONT
        run.font.color.rgb = color
    return box


def card(slide, x, y, w, h, fill=WHITE, radius=0.07, name=None):
    shape = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
    shape.adjustments[0] = radius
    shape.fill.solid()
    shape.fill.fore_color.rgb = fill
    shape.line.fill.background()
    shape.shadow.inherit = False
    if name:
        shape.name = name
    return shape


def dot(slide, x, y, d, fill, label=None, size=30, color=INK):
    shape = slide.shapes.add_shape(MSO_SHAPE.OVAL, Inches(x), Inches(y), Inches(d), Inches(d))
    shape.fill.solid()
    shape.fill.fore_color.rgb = fill
    shape.line.fill.background()
    shape.shadow.inherit = False
    if label:
        frame = shape.text_frame
        frame.margin_left = frame.margin_right = frame.margin_top = frame.margin_bottom = 0
        frame.vertical_anchor = MSO_ANCHOR.MIDDLE
        para = frame.paragraphs[0]
        para.alignment = PP_ALIGN.CENTER
        run = para.add_run()
        run.text = label
        run.font.size = Pt(size)
        run.font.bold = True
        run.font.name = FONT
        run.font.color.rgb = color
    return shape


def picture(slide, path, x, y, w=None, h=None, alt=''):
    pic = slide.shapes.add_picture(path, Inches(x), Inches(y), Inches(w) if w else None, Inches(h) if h else None)
    pic._element.xpath('./p:nvPicPr/p:cNvPr')[0].set('descr', alt)
    return pic


def title(slide, value, lines=1):
    return text(slide, 2.0, 1.3, 12.3, 0.85 * lines, value, 50, bold=True, name='Заголовок')


def clear(slide):
    """A copy of the template's content slide: its one line of text goes, the background stays."""
    for shape in list(slide.shapes):
        if shape.has_text_frame and shape.text_frame.text.strip():
            shape._element.getparent().remove(shape._element)


def notes(slide, value):
    slide.notes_slide.notes_text_frame.text = value


def set_text(shape, lines):
    """Keeps the template's own run formatting: the first run takes the words, the others are emptied."""
    paras = shape.text_frame.paragraphs
    for index, para in enumerate(paras):
        runs = para.runs
        for run_index, run in enumerate(runs):
            run.text = (lines[index] if index < len(lines) else '') if run_index == 0 else ''


# ── 1. title ──
s = slides[0]
for shape in list(s.shapes):
    if not shape.has_text_frame:
        continue
    value = shape.text_frame.text.strip()
    if value == 'Место работы/учебы':
        set_text(shape, ['Бобруйский государственный лесотехнический колледж'])
        shape.text_frame.word_wrap = True
    elif value.startswith('Название'):
        set_text(shape, ['Meldy: подготовка к\u00a0экзаменам'])
        shape.width = Inches(8.0)
    elif value == 'фото проекта':
        shape._element.getparent().remove(shape._element)
# the photo: a phone with an oral answer, centred in the template's white square (0.67–6.58 in, 0.67–6.80 in)
phone = Image.open(MEDIA + '08-oral-answer.jpg').convert('RGB')
phone.save(WORK + '/phone.png')
ph = 5.55
pw = ph * phone.width / phone.height
picture(s, WORK + '/phone.png', 0.67 + (5.905 - pw) / 2, 0.67 + (6.13 - ph) / 2, h=ph, alt='Meldy на телефоне: ответ вслух на вопрос экзамена')
notes(s, 'Здравствуйте. Наш проект называется Meldy. Это сайт, который помогает готовиться к экзаменам по вопросам кафедры и по своим лекциям.')

# ── 2. relevance ──
s = slides[1]
clear(s)
title(s, 'Перед экзаменом нужно выучить сотни вопросов', 2)
text(s, 2.0, 3.25, 12.3, 0.6, 'Сколько учить в день и что уже выучено, каждый считает сам', 28, color=SOFT)
stats = [('240', 'вопросов в одном экзамене по программированию'), ('≈ 25', 'человек в группе, и так у каждого'), ('≈ 1,5 млн', 'школьников, учащихся и студентов в Беларуси')]
for index, (number, label) in enumerate(stats):
    x = 2.0 + index * 4.2
    card(s, x, 4.25, 3.9, 3.75)
    text(s, x + 0.3, 4.65, 3.4, 1.2, number, 54, bold=True, color=INK)
    text(s, x + 0.3, 6.1, 3.3, 2.1, label, 26, color=MUTE)
text(s, 2.0, 8.35, 12.3, 0.45, 'Данные Министерства образования и Белстата за 2025 год', 20, color=SOFT)
notes(s, 'Перед экзаменом нужно выучить сотни вопросов. В одном нашем экзамене по программированию их 240. Сколько учить в день и что уже выучено, каждый считает сам. Так у всей группы, а по стране это около полутора миллионов школьников, учащихся колледжей и студентов. Если спросят: школьников 1 058 693, в колледжах и училищах 184 тысячи, студентов 229 тысяч, всего около 1,47 миллиона.')

# ── 3. goal and tasks ──
s = slides[2]
clear(s)
title(s, 'Цель: прийти на экзамен и знать ответ на каждый вопрос', 2)
tasks = [
    ('Лекции', 'Из лекции сделать конспект, карточки, самопроверку и подкаст'),
    ('Экзамены', 'По вопросам кафедры составить план по дням и проверять ответы вслух'),
    ('Конструктор', 'Дать преподавателю собрать свой тест с картинками и видео'),
    ('Контрольные', 'Тест по ссылке без аккаунта и игра всей группой на паре'),
]
for index, (head, line) in enumerate(tasks):
    x = 2.0 + (index % 2) * 6.3
    y = 3.75 + (index // 2) * 2.95
    dot(s, x, y, 0.95, YELLOW, str(index + 1), 34)
    text(s, x + 1.25, y + 0.02, 4.6, 0.7, head, 36, bold=True)
    text(s, x + 1.25, y + 0.85, 4.6, 1.7, line, 26, color=SOFT)
notes(s, 'Наша цель: учащийся приходит на экзамен и знает ответ на каждый вопрос. Задач четыре, по одной на каждую часть Meldy. Первая про лекции: из лекции получить конспект, карточки, самопроверку и подкаст. Вторая про экзамены: по вопросам кафедры составить план по дням и проверять ответы вслух. Третья про конструктор тестов для преподавателя. Четвёртая про контрольные: тест по ссылке и игра на паре.')

# ── 4. how it looks ──
s = slides[3]
clear(s)
title(s, 'Как это выглядит')
shots = [('07-exam-plan.jpg', 2.1, 2.6, 6.2, 'План по дням из вопросов кафедры', 'Страница экзамена: сколько вопросов учить сегодня'),
         ('12-game.jpg', 2.1, 6.5, 6.2, 'Игра на паре для всей группы', 'Игра на паре: герои на арене отвечают на вопрос')]
for name, x, y, w, caption, alt in shots:
    im = Image.open(MEDIA + name)
    h = w * im.height / im.width
    card(s, x - 0.1, y - 0.1, w + 0.2, h + 0.2, radius=0.04)
    picture(s, MEDIA + name, x, y, w=w, alt=alt)
    text(s, x - 0.1, y + h + 0.2, w + 0.2, 0.45, caption, 24, bold=True)
ph = 6.1
pw = ph * phone.width / phone.height
card(s, 10.3 - 0.1, 2.6 - 0.1, pw + 0.2, ph + 0.2, radius=0.06)
picture(s, WORK + '/phone.png', 10.3, 2.6, h=ph, alt='Ответ вслух: экзаменатор задаёт уточняющий вопрос')
text(s, 10.2, 2.6 + ph + 0.2, 4.2, 0.9, ['Ответ вслух проверяется', 'по лекциям учащегося'], 24, bold=True)
notes(s, 'Вот как это выглядит. Слева страница экзамена: Meldy сам считает, сколько вопросов учить сегодня. Справа ответ вслух: учащийся отвечает голосом, а Meldy проверяет ответ по его же лекциям и задаёт уточняющий вопрос. Внизу игра на паре: вся группа отвечает на вопросы теста с телефонов.')

# ── 5. novelty ──
s = slides[4]
clear(s)
title(s, 'Новизна: лекции, экзамены и тесты в\u00a0одном сервисе', 2)
head = ['', 'Meldy', 'Чат-боты', 'Сервисы карточек', 'Конструкторы тестов']
rows = [
    ('Конспект, карточки и тест из своей лекции', 'да', 'по просьбе', 'частично', 'частично'),
    ('Видно, откуда в лекции взят раздел', 'да', 'частично', 'нет', 'нет'),
    ('План по дням из вопросов кафедры', 'да', 'нет', 'частично', 'нет'),
    ('Ответ вслух проверяется по лекциям', 'да', 'частично', 'нет', 'нет'),
    ('Тест по ссылке без аккаунта', 'да', 'нет', 'частично', 'да'),
]
widths = [4.3, 1.4, 1.9, 2.1, 2.6]
table = s.shapes.add_table(len(rows) + 1, 5, Inches(2.0), Inches(3.3), Inches(sum(widths)), Inches(0.85 * (len(rows) + 1))).table
for col, width in enumerate(widths):
    table.columns[col].width = Inches(width)
for r, row in enumerate([head] + [list(row) for row in rows]):
    table.rows[r].height = Inches(0.85)
    for c, value in enumerate(row):
        cell = table.cell(r, c)
        cell.fill.solid()
        cell.fill.fore_color.rgb = YELLOW if c == 1 else (RGBColor(0xEE, 0xE3, 0xF2) if r == 0 else WHITE)
        cell.vertical_anchor = MSO_ANCHOR.MIDDLE
        cell.margin_left = cell.margin_right = Inches(0.18)
        para = cell.text_frame.paragraphs[0]
        para.alignment = PP_ALIGN.LEFT if c == 0 else PP_ALIGN.CENTER
        run = para.add_run()
        run.text = value
        run.font.size = Pt(22)
        run.font.name = FONT
        run.font.bold = r == 0 or c == 1
        run.font.color.rgb = INK if (r == 0 or c < 2 or value == 'да') else MUTE
text(s, 2.0, 8.65, 12.3, 1.0, ['Уровень новизны: новое в стране. Другого сервиса, где всё это есть вместе,', 'мы не нашли (обзоры рынка 4 и 18 октября 2026 года).'], 24)
notes(s, 'Чем Meldy отличается. Чат-бот сделает конспект, если попросить. Сервис карточек поможет повторять. Конструктор тестов разошлёт тест по ссылке. Meldy делает всё это с одними и теми же лекциями: показывает, откуда взят каждый раздел, строит план по вопросам кафедры и проверяет ответ вслух. Другого сервиса, где это есть вместе, мы не нашли. Если спросят: сравнивали типы сервисов, без названий; «частично» значит, что функция есть не полностью.')

# ── 6. advantages ──
s = slides[5]
clear(s)
title(s, 'Преимущества')
groups = [
    ('Технические', BLUE, ['Работает в браузере на телефоне и компьютере, устанавливать ничего не нужно', 'Ответы проверяются по лекциям самого учащегося', 'Тестовые вопросы проверяются без ИИ']),
    ('Экономические', YELLOW, ['Бесплатно: около 5 лекций или 25 ответов вслух в день', 'PRO: 5 $ в месяц', 'Учреждению образования: 1 $ за учащегося в месяц']),
    ('Социальные', ORANGE, ['Подходит школьникам, учащимся колледжей и студентам', 'Группа получает общий экзамен по одной ссылке', 'Преподаватель проводит контрольную и игру на паре']),
]
for index, (head_text, colour, lines) in enumerate(groups):
    x = 2.0 + index * 4.2
    card(s, x, 2.75, 3.9, 6.0)
    dot(s, x + 0.3, 3.16, 0.36, colour)
    text(s, x + 0.82, 3.07, 3.0, 0.6, head_text, 28, bold=True, color=INK)
    text(s, x + 0.3, 4.0, 3.35, 4.6, lines, 24, color=INK, spacing=16)
notes(s, 'Преимущества. Технические: Meldy работает в браузере на телефоне и компьютере, устанавливать ничего не нужно. Ответы он проверяет по лекциям самого учащегося. Экономические: есть бесплатный дневной лимит, его хватает примерно на пять лекций или двадцать пять ответов вслух. PRO стоит 5 долларов в месяц, а для учреждения образования 1 доллар за учащегося. Социальные: Meldy подходит школьникам, учащимся и студентам, а преподаватель проводит контрольную и игру на паре.')

# ── 7. it works ──
s = slides[6]
clear(s)
title(s, 'Meldy уже работает')
facts = [
    ('Сайт открыт', 'ludosiel-studyforge.hf.space, на телефоне и компьютере'),
    ('Сделали сами', 'React и TypeScript, Python и FastAPI, база данных Supabase, бот в Telegram'),
    ('10 434 автотеста', 'проверяют сайт и сервер перед каждым выпуском'),
]
for index, (head_text, line) in enumerate(facts):
    y = 2.95 + index * 2.25
    dot(s, 2.0, y + 0.08, 0.5, YELLOW)
    text(s, 2.85, y, 6.6, 0.7, head_text, 36, bold=True)
    text(s, 2.85, y + 0.8, 6.6, 1.2, line, 26, color=SOFT)
card(s, 10.15, 2.85, 4.2, 5.75)
picture(s, QR, 10.5, 3.15, w=3.5, alt='QR-код: пример Meldy без регистрации, ludosiel-studyforge.hf.space/try')
text(s, 10.15, 6.85, 4.2, 0.6, 'Пример без регистрации', 26, bold=True, color=INK, align=PP_ALIGN.CENTER)
text(s, 10.15, 7.5, 4.2, 0.5, 'Наведите камеру телефона', 21, color=MUTE, align=PP_ALIGN.CENTER)
notes(s, 'Meldy уже работает, это не макет. Сайт открыт, его можно попробовать прямо сейчас: наведите камеру на код, пример открывается без регистрации. Сайт и сервер мы написали сами. Перед каждым выпуском их проверяют больше десяти тысяч автотестов: 7 539 у сайта и 2 895 у сервера.')

# ── 8. contacts ──
s = slides[7]
for shape in list(s.shapes):
    if shape.has_text_frame and shape.text_frame.text.strip():
        shape._element.getparent().remove(shape._element)
text(s, 2.0, 1.3, 12.3, 0.85, 'Контакты', 50, bold=True, name='Заголовок')
text(s, 2.0, 2.7, 7.6, 0.5, 'Сайт проекта', 24, color=SOFT)
text(s, 2.0, 3.2, 7.8, 0.7, 'ludosiel-studyforge.hf.space', 36, bold=True)
text(s, 2.0, 4.3, 7.6, 0.5, 'Пример без регистрации', 24, color=SOFT)
text(s, 2.0, 4.8, 7.8, 0.7, 'ludosiel-studyforge.hf.space/try', 36, bold=True)
text(s, 2.0, 5.9, 7.6, 0.5, 'Авторы', 24, color=SOFT)
text(s, 2.0, 6.4, 7.8, 0.7, 'Фамилия Имя, телефон или Telegram', 32, bold=True, name='Контакты авторов (впишите)')
card(s, 10.15, 2.5, 4.2, 4.9)
picture(s, QR, 10.5, 2.75, w=3.5, alt='QR-код: пример Meldy без регистрации')
text(s, 10.15, 6.45, 4.2, 0.6, 'Попробовать сейчас', 26, bold=True, color=INK, align=PP_ALIGN.CENTER)
notes(s, 'Спасибо за внимание. Сайт проекта и пример без регистрации на слайде. Готовы ответить на вопросы.')

prs.save(OUT)
print('saved', OUT, len(prs.slides))
