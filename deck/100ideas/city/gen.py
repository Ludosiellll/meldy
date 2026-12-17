"""Writes the HTML slides of the city-stage deck into deck/100ideas/city/slides/ (run once; the HTML is the source)."""
import os
import sys

OUT = sys.argv[1]
CF = '../../../cf11'
HEAD = '''<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<title>{n} · {title} — Meldy · 100 идей для Беларуси</title>
<link rel="stylesheet" href="{cf}/design/deck.css">
<link rel="stylesheet" href="{cf}/design/stage.css">
<link rel="stylesheet" href="../design/city.css">
</head>
<body>
<main class="slide dark city"{tr}>

'''
FRAME = '<img class="frame" data-pptx="image" data-src="../design/{bg}.jpg" data-name="!!{name}" src="../design/{bg}.jpg" aria-label="Фон конкурса «100 идей для Беларуси»" alt="">\n'
STAGE = '<div class="stage" data-pptx="shape" data-name="!!stage"></div>\n\n'
MARK = '<div class="mark" data-pptx="text" data-name="!!word">Meldy</div>\n<div class="mark-dot" data-pptx="shape" data-name="!!dot"></div>\n\n'
PARTS = ['Лекции', 'Экзамены', 'Конструктор', 'Контрольные']


def page(n, slug, title, body, notes, bg='bg-content', stage=True):
    # Титул, первый слайд на сцене и контакты меняют фон целиком: им обычное затухание, остальным Morph.
    tr = ' data-transition="fade"' if n in ('01', '02', '13') else ''
    html = HEAD.format(n=n, title=title, cf=CF, tr=tr) + FRAME.format(bg=bg, name='frame' if bg == 'bg-content' else 'cover')
    if stage:
        html += STAGE
    html += body.strip('\n') + '\n\n<template data-pptx="notes">' + notes.strip() + '</template>\n</main>\n</body>\n</html>\n'
    with open(os.path.join(OUT, f'{n}-{slug}.html'), 'w', encoding='utf8') as f:
        f.write(html)


def sec(text):
    return f'<div class="sec" data-pptx="title">{text}</div>\n'


def claim(text, one=False):
    cls = 'claim one' if one else 'claim'
    return f'<div class="{cls}" data-pptx="text" data-anim="rise" data-anim-dur="700" data-anim-order="1">{text}</div>\n\n'


def nav(current, count=''):
    items = [f'<b>{p}{count}</b>' if i == current else p for i, p in enumerate(PARTS)]
    return '<div class="nav" data-pptx="text" data-name="!!nav">' + ' · '.join(items) + '</div>\n\n'


def film(name, label):
    src = f'{CF}/media/motion/{name}'
    return (f'<img class="film" data-pptx="video" data-src="{src}.mp4" data-poster="{src}.jpg" data-loop src="{src}.jpg" '
            f'aria-label="{label}" alt="">\n')


# ───────────────────────── 01 title: the organisers' own slide
page('01', 'title', 'Титул', '''
<!-- Места и размеры — из макета организаторов (1920 px = его 20 дюймов): квадрат для фото 64, 64, 567 × 589; имя с
     x 728; учреждение y 476; название проекта 233, 739. Слово «ПРОЕКТ» нарисовано на их фоне. В квадрате фото — кадр
     арены игры «Встань на ответ» на моделях самой игры: босс Дедлайн и игроки на плитках ответов (design/specs-arena.json,
     снято инструментом из ../print/tools). Название проекта тёмное, как надписи организаторов на их жёлтой ленте:
     белое на жёлтой полосе читается плохо. -->
<img data-pptx="image" data-src="../design/arena-roar.jpg" src="../design/arena-roar.jpg" aria-label="Игра Meldy: будильник Дедлайн и игроки на плитках ответов" alt="" style="left:64px;top:64px;width:567px;height:589px" data-anim="settle" data-anim-trigger="after" data-anim-dur="700" data-anim-order="1">

<!-- Имена авторов приходят из private/fill.json (в git его нет), см. README. -->
<div class="on" data-pptx="text" data-fill="author1-surname" style="left:728px;top:140px;font-size:64px;line-height:74px;font-weight:700;letter-spacing:-.02em" data-anim="rise" data-anim-trigger="with" data-anim-delay="200" data-anim-dur="700" data-anim-order="1">Фамилия</div>
<div class="on" data-pptx="text" data-fill="author1-name" style="left:728px;top:214px;font-size:44px;line-height:54px;font-weight:500;color:rgba(255,255,255,.82)" data-anim="rise" data-anim-trigger="with" data-anim-delay="200" data-anim-dur="700" data-anim-order="1">Имя Отчество</div>
<div class="on" data-pptx="text" data-fill="author2-surname" style="left:728px;top:296px;font-size:64px;line-height:74px;font-weight:700;letter-spacing:-.02em" data-anim="rise" data-anim-trigger="with" data-anim-delay="300" data-anim-dur="700" data-anim-order="1">Фамилия</div>
<div class="on" data-pptx="text" data-fill="author2-name" style="left:728px;top:370px;font-size:44px;line-height:54px;font-weight:500;color:rgba(255,255,255,.82)" data-anim="rise" data-anim-trigger="with" data-anim-delay="300" data-anim-dur="700" data-anim-order="1">Имя Отчество</div>
<div class="on" data-pptx="text" style="left:728px;top:476px;font-size:48px;line-height:58px;font-weight:600;letter-spacing:-.01em" data-anim="fade" data-anim-trigger="with" data-anim-delay="500" data-anim-dur="600" data-anim-order="1">Бобруйский государственный<br>лесотехнический колледж</div>
<div class="on" data-pptx="title" style="left:233px;top:739px;font-size:68px;line-height:80px;font-weight:700;letter-spacing:-.02em;color:#2b1036">Meldy: подготовка<br>к&nbsp;экзаменам</div>
''', '''
Здравствуйте. Мы представляем проект Meldy. Это сайт для подготовки к экзаменам. Он делает конспекты из лекций, составляет план по вопросам кафедры и проверяет ответы вслух.

На фото кадр из игры Meldy. Будильник — это Дедлайн, дата экзамена. К ней мы и готовим.
''', bg='bg-title', stage=False)

# ───────────────────────── 02 relevance
REL = [(452, '1', 'вопрос', 400, 3, ''), (572, '240', 'вопросов в&nbsp;одном экзамене', 4600, 4, ''),
       (692, '≈&nbsp;25', 'человек в&nbsp;группе', 7300, 5, ''), (812, '≈&nbsp;1,5&nbsp;млн', 'школьников и&nbsp;студентов', 12300, 6, ' yl')]
rows = ''
for y, num, cap, delay, order, cls in REL:
    a = f'data-anim="fade" data-anim-trigger="with" data-anim-delay="{delay}" data-anim-dur="500" data-anim-order="{order}"'
    rows += f'<div class="n44{cls}" data-pptx="text" style="left:198px;top:{y}px" {a}>{num}</div>\n'
    rows += f'<div class="c26" data-pptx="text" style="left:198px;top:{y + 54}px" {a}>{cap}</div>\n'
page('02', 'relevance', 'Актуальность', sec('Актуальность') + MARK + claim('Перед экзаменом нужно выучить<br>сотни вопросов') + '<div class="t30m" data-pptx="text" style="left:198px;top:360px" data-anim="fade" data-anim-trigger="with" data-anim-delay="300" data-anim-dur="600" data-anim-order="1">Сколько учить в&nbsp;день и&nbsp;что выучено, все считают сами</div>\n' + f'''
<!-- Ролик прошлой колоды (cf11/motion/relevance-zoom.html): от одного вопроса экзамена к телефону, группе из 25 человек
     и карте Беларуси. Идёт один раз и останавливается на карте; числа слева выходят, когда ролик до них доходит. Заставка — его первый кадр. -->
<img data-pptx="video" data-src="{CF}/media/motion/relevance-zoom.mp4" data-poster="{CF}/media/motion/relevance-zoom-first.jpg" src="{CF}/media/motion/relevance-zoom-first.jpg" aria-label="От одного вопроса экзамена до всей страны" alt="" style="left:588px;top:440px;width:776px;height:488px;border-radius:22px" data-anim="fade" data-anim-trigger="after" data-anim-dur="500" data-anim-order="2">

''' + rows, '''
Перед экзаменом нужно выучить сотни вопросов. Вот один вопрос экзамена по C#. А всего в этом экзамене их двести сорок. Столько же учит каждый в группе, а в группе около двадцати пяти человек. По всей стране к экзаменам готовятся около полутора миллионов школьников и студентов.

И почти каждый сам считает, сколько учить в день и что уже выучено.

Если спросят: школьников 1 058 693 на начало 2025/2026 учебного года (Министерство образования, по данным СМИ). Учащихся колледжей 116,6 тысячи в ССО и 67,5 тысячи в ПТО (Министерство образования, август 2025 года). Студентов вузов 229 тысяч (Белстат, «Образование в Республике Беларусь в 2025 году»). Всего около 1,47 миллиона, на слайде округлено до 1,5 миллиона. 25 человек — обычный класс или группа. Точка на карте — один класс или группа. Жёлтая точка — наша группа в Бобруйске. 240 — столько вопросов в нашем примере экзамена по C#.
''')

# ───────────────────────── 03 goal and tasks
TASKS = [('Лекции', 'Сделать из&nbsp;лекции конспект, карточки и&nbsp;самопроверку'),
         ('Экзамены', 'Составить план по&nbsp;дням и&nbsp;проверять ответы вслух'),
         ('Конструктор', 'Дать преподавателю собрать свой тест'),
         ('Контрольные', 'Дать пройти тест по&nbsp;ссылке и&nbsp;сыграть в&nbsp;него на&nbsp;паре')]
body = sec('Цель и задачи') + MARK + claim('Студент приходит на&nbsp;экзамен<br>и&nbsp;знает ответы на&nbsp;все вопросы кафедры')
for i, (part, task) in enumerate(TASKS):
    y = 412 + i * 134
    o = i + 2
    body += f'<div class="rule" data-pptx="shape" style="top:{y - 30}px"></div>\n'
    body += f'<div class="mk" data-pptx="shape" style="left:198px;top:{y}px" data-anim="settle" data-anim-trigger="after" data-anim-dur="400" data-anim-order="{o}">{i + 1}</div>\n'
    body += f'<div class="part" data-pptx="text" style="left:270px;top:{y + 2}px" data-anim="fade" data-anim-trigger="with" data-anim-dur="400" data-anim-order="{o}">{part}</div>\n'
    body += f'<div class="t30" data-pptx="text" style="left:540px;top:{y + 3}px" data-anim="fade" data-anim-trigger="with" data-anim-delay="100" data-anim-dur="500" data-anim-order="{o}">{task}</div>\n\n'
body += f'<div class="rule" data-pptx="shape" style="top:{412 + 4 * 134 - 30}px"></div>\n'
page('03', 'goal', 'Цель и задачи', body, '''
Наша цель простая. Студент приходит на экзамен и знает ответы на все вопросы кафедры.

Для этого у нас четыре задачи, по одной на каждую часть Meldy. Первая: сделать из лекции конспект, карточки и самопроверку и показать, откуда в лекции взят каждый раздел. Вторая: по вопросам кафедры составить план по дням и проверять ответы вслух. Третья: дать преподавателю собрать свой тест. И четвёртая: дать пройти этот тест по ссылке без аккаунта или сыграть в него всей группой на паре.

Если спросят, как Meldy считает выученное. Вопрос выучен, когда студент ответил на него верно в два разных дня.
''')

# ───────────────────────── 04 novelty
COLS = [(730, 160), (895, 160), (1060, 172)]
TABLE = [('Конспект, карточки и&nbsp;тест из&nbsp;лекции', 'по&nbsp;просьбе', 'частично', 'частично'),
         ('Видно, откуда в&nbsp;лекции взят раздел', 'частично', 'нет', 'нет'),
         ('План по&nbsp;дням из&nbsp;вопросов кафедры', 'нет', 'частично', 'нет'),
         ('Ответ вслух проверяется по&nbsp;лекциям', 'частично', 'нет', 'нет'),
         ('Тест по&nbsp;ссылке без&nbsp;аккаунта', 'нет', 'частично', 'да')]
A2 = 'data-anim="fade" data-anim-trigger="with" data-anim-dur="400" data-anim-order="2"'
A3 = 'data-anim="fade" data-anim-trigger="with" data-anim-dur="500" data-anim-order="3"'
body = sec('Новизна и оригинальность') + MARK + claim('Meldy помогает с&nbsp;лекциями,<br>экзаменами и&nbsp;тестами сразу')
body += '<!-- Столбец Meldy — светлая бумага приложения, единственное светлое на сцене. -->\n'
body += '<div class="col-m" data-pptx="shape" style="left:1238px;top:372px;width:126px;height:562px" data-anim="settle" data-anim-trigger="after" data-anim-dur="600" data-anim-order="3"></div>\n'
body += f'<div class="mh" data-pptx="text" style="left:1238px;top:394px;width:126px" {A3}>Meldy</div>\n\n'
heads = ['Чат-боты', 'Сервисы<br>карточек', 'Конструкторы<br>тестов']
for k, ((x, w), h) in enumerate(zip(COLS, heads)):
    top = 398 if k == 0 else 383
    trig = 'data-anim="fade" data-anim-trigger="after" data-anim-dur="400" data-anim-order="2"' if k == 0 else A2
    body += f'<div class="th" data-pptx="text" style="left:{x}px;top:{top}px;width:{w}px" {trig}>{h}</div>\n'
body += '\n'
for r, row in enumerate(TABLE):
    y = 482 + r * 92
    body += f'<div class="rule" data-pptx="shape" style="top:{y - 22}px;width:1030px"></div>\n'
    body += f'<div class="tr" data-pptx="text" style="left:198px;top:{y}px" {A2}>{row[0]}</div>\n'
    for (x, w), cell in zip(COLS, row[1:]):
        ink = ';color:var(--ink)' if cell == 'да' else ''
        body += f'<div class="td" data-pptx="text" style="left:{x}px;top:{y}px;width:{w}px{ink}" {A2}>{cell}</div>\n'
    body += f'<div class="td yes" data-pptx="text" style="left:1238px;top:{y}px;width:126px" {A3}>да</div>\n\n'
page('04', 'novelty', 'Новизна и оригинальность', body, '''
Чем Meldy отличается от других. Чат-бот сделает конспект, если его попросить. Сервис карточек поможет повторять. Конструктор тестов разошлёт тест по ссылке. Но это три разных сервиса, и материал каждый раз приходится переносить из одного в другой.

Meldy работает с одними и теми же лекциями от начала до конца. У каждого раздела конспекта видно, откуда он взят. План строится по вопросам кафедры. Ответ вслух проверяется по лекциям самого студента. А тест преподаватель отправляет одной ссылкой. Сервиса, где всё это есть вместе, мы не нашли.

Если спросят: мы сравнивали типы сервисов, без названий. Это обзоры рынка от 4 и 18 октября 2026 года. «Частично» значит, что так умеют не все сервисы этого типа. Или что это делается только по просьбе пользователя. Тест по ссылке без аккаунта конструкторы тестов умеют давно. Поэтому у них в этой строке «да».

Если спросят про уровень новизны (в отрасли, в стране, в СНГ, в мире): среди сервисов, которые мы нашли в двух обзорах, такого нет. Какой уровень назвать, решите заранее.
''')

# ───────────────────────── 05–10 the product, one film a slide
FILMS = [
    ('05', 'lectures', 0, ' 1/2', 'Meldy делает из&nbsp;лекции 5&nbsp;материалов', True, 'lecture-film',
     'Лекцию загружают, Meldy готовит материалы, открывается конспект', '''
Начнём с лекций. Студент открывает «Разобрать лекцию». Лекцию можно загрузить файлом, текстом, ссылкой или записью с пары. Здесь это видеозапись лекции по экономике.

Потом студент отмечает, что из неё сделать: конспект, карточки, самопроверку, выжимку и подкаст.

Meldy читает лекцию и готовит всё сразу. Жёлтая точка на полосе показывает, сколько уже готово.

Первым открывается конспект с главными тезисами.

Под каждым разделом стоит ссылка на фрагмент лекции. Нажимаем, и открывается то место лекции, из которого взят раздел. Так любой пункт конспекта можно проверить по своему же материалу.

О записи: приложение запущено на нашем компьютере без интернета. Ответы нейросети в нём сохранены заранее: это то, что Meldy сделал из этой лекции на сайте.
'''),
    ('06', 'study', 0, ' 2/2', 'Лекцию учат по&nbsp;карточкам,<br>самопроверке и&nbsp;подкасту', False, 'study-film',
     'Карточка, вопрос самопроверки с пояснением и подкаст по лекции', '''
По этим материалам лекцию учат.

Карточка — это вопрос, а на обороте ответ из лекции. Рядом номер фрагмента, откуда он взят. Потом карточки появляются в разделе «Повторение», по дням.

В самопроверке студент отвечает на вопросы, а после проверки видит пояснение к каждому ответу.

А подкаст можно слушать по дороге на пару. Двое ведущих, Макс и Софья, обсуждают лекцию в двенадцати репликах.

О записи: та же лекция, что на прошлом слайде. Звука в ролике нет, реплики подкаста идут сами.
'''),
    ('07', 'plan', 1, ' 1/2', 'По&nbsp;вопросам кафедры Meldy<br>составляет план по&nbsp;дням', False, 'plan-film',
     'Файл с вопросами кафедры, 240 вопросов, дата экзамена и план по дням', '''
Теперь экзамены. Преподаватель выдаёт список вопросов, и студент загружает этот файл в Meldy.

Meldy находит в нём двести сорок вопросов. Правильные ответы он берёт из самого файла: там они выделены жирным.

Студент ставит дату экзамена и время, которое готов учить в день. И Meldy сразу считает, сколько минут в день нужно, чтобы пройти все вопросы к экзамену.

После сохранения видно задание на сегодня.

А план по дням показывает весь путь до экзамена. Если день пропущен, его вопросы сами переходят на следующие.

О записи: приложение запущено на нашем компьютере. Файл с вопросами настоящий: 240 вопросов по C# в 12 темах. Все числа на странице экзамена и в плане считает само приложение.
'''),
    ('08', 'oral', 1, ' 2/2', 'Meldy проверяет ответ вслух<br>по&nbsp;лекциям студента', False, 'oral-film',
     'Ответ вслух: слева слова с экрана крупно, справа телефон студента', '''
Теперь ответ вслух. Студент получает вопрос билета и отвечает голосом, как на экзамене. Meldy записывает его слова текстом и по ходу отмечает, какие главные пункты уже прозвучали.

Потом Meldy сверяет ответ с лекциями самого студента.

Здесь студент сказал, что аномалии бывают, но не назвал какие. И Meldy переспросил, как сделал бы экзаменатор.

В конце видно, что сказано и что пропущено: два главных пункта из трёх студент назвал сам.

И к каждому пункту есть цитата из лекции. Её не пишет нейросеть: код вырезает её из лекции слово в слово.

О записи: приложение на телефоне, запущено на нашем компьютере. Распознавание речи и проверка ответа в записи сохранены заранее: это ответ живого сайта от 21 октября. Слева те же слова крупно, они переписаны с экрана без изменений.

Если спросят, насколько точна проверка: мы взяли 11 ответов, оценка которых известна заранее. В них 42 пункта. Meldy верно оценил 41.
'''),
    ('09', 'studio', 2, '', 'Преподаватель собирает тест<br>и&nbsp;отправляет ссылку', False, 'studio-film',
     'Конструктор теста: блоки, картинка, видео, вопросы, оформление, ссылка и QR-код', '''
Третья часть нужна преподавателю. Это конструктор тестов. Преподаватель называет тест и попадает в конструктор: слева блоки, посередине страница теста, справа настройки.

Картинку он перетаскивает с компьютера на страницу. Видео вставляют ссылкой на YouTube, RuTube или VK Видео.

Вопрос добавляется одним нажатием. Здесь это вопрос «верно или неверно»: преподаватель пишет утверждение и отмечает верный ответ.

Оформление выбирают из готовых тем. Перед отправкой тест можно открыть так, как его увидит ученик.

Потом «Отправить по ссылке», и преподаватель получает ссылку и QR-код. Ученикам аккаунт не нужен: они открывают ссылку и проходят тест. А преподаватель видит результаты каждого.

О записи: приложение запущено на нашем компьютере. Всё, что видно, преподаватель делает сам, нейросеть в конструкторе не участвует.

Если спросят: в конструкторе 8 видов блоков и 9 видов вопросов. Тестовые вопросы проверяются без ИИ.
'''),
    ('10', 'game', 3, '', 'Контрольную можно сыграть<br>всей группой на&nbsp;паре', False, 'game-film',
     'Игра «Встань на ответ»: проектор и телефон одного игрока', '''
Четвёртая часть — контрольные. Тест можно пройти по ссылке, а можно сыграть в него всей группой прямо на паре. Игра называется «Встань на ответ». Слева проектор в классе, справа телефон одной студентки. Класс заходит с телефонов по QR-коду.

Вопрос виден и на проекторе, и на каждом телефоне. Ответы лежат на полу, и каждый бежит к своему.

Когда время выходит, пол под неверными ответами проваливается.

В конце трое лучших поднимаются на пьедестал, а у каждого на телефоне остаётся разбор его ошибок.

О записи: настоящая игра 13 ноября 2026 года. Сервер игры запущен у нас на компьютере, вместо студентов 28 ботов. Проектор и телефон показывают одну и ту же игру в одно и то же время. Вырезано только ожидание, ничего не ускорено.
'''),
]
for n, slug, cur, count, text, one, clip, label, notes in FILMS:
    page(n, slug, 'Описание проекта', sec('Описание проекта') + nav(cur, count) + claim(text, one) + film(clip, label), notes)

# ───────────────────────── 11 advantages
ADV = [('Технические', 'Нужен только браузер на&nbsp;телефоне или компьютере', 'Ответ вслух проверяется по&nbsp;лекциям самого студента'),
       ('Экономические', 'Бесплатно около 5&nbsp;лекций или 25&nbsp;ответов вслух в&nbsp;день', 'PRO 5&nbsp;$ в&nbsp;месяц, учебному заведению 1&nbsp;$ за&nbsp;ученика'),
       ('Социальные', 'Студентам лекции весь семестр и&nbsp;план перед сессией', 'Преподавателям свои тесты и&nbsp;игра на&nbsp;паре')]
body = sec('Преимущества проекта') + MARK + claim('Начать можно бесплатно,<br>с&nbsp;телефона или компьютера')
for i, (name, a, b) in enumerate(ADV):
    y = 414 + i * 168
    o = i + 2
    trig = 'after' if True else 'with'
    body += f'<div class="rule" data-pptx="shape" style="top:{y - 30}px"></div>\n'
    body += f'<div class="part" data-pptx="text" style="left:198px;top:{y + 18}px" data-anim="fade" data-anim-trigger="after" data-anim-dur="400" data-anim-order="{o}">{name}</div>\n'
    body += f'<div class="t30" data-pptx="text" style="left:510px;top:{y}px" data-anim="fade" data-anim-trigger="with" data-anim-delay="100" data-anim-dur="500" data-anim-order="{o}">{a}<br>{b}</div>\n\n'
body += f'<div class="rule" data-pptx="shape" style="top:{414 + 3 * 168 - 30}px"></div>\n'
page('11', 'advantages', 'Преимущества проекта', body, '''
Преимущества по трём группам, как просит положение.

Технические. Meldy открывается в браузере на телефоне или компьютере, устанавливать ничего не нужно. Ответ вслух он проверяет по лекциям самого студента и к каждому пункту показывает цитату из лекции.

Экономические. Пользоваться можно бесплатно, с дневным лимитом. Это примерно пять лекций или двадцать пять ответов вслух в день. PRO стоит пять долларов в месяц, лимит в нём в десять раз больше. Школе, колледжу или вузу мы предлагаем лицензию: один доллар за ученика в месяц.

Социальные. Студентам Meldy нужен весь семестр, для лекций, и перед сессией, для плана по дням. Преподавателям — для своих тестов, контрольных по ссылке и игры на паре.

Если спросят, продаётся ли PRO уже сейчас: оплаты на сайте пока нет, цены — это наш план.

Если спросят про лимит: бесплатно 100 единиц в день, в PRO 1000. Одна лекция стоит 20 единиц, проверка ответа вслух 4 единицы.
''')

# ───────────────────────── 12 it works
F = 'data-anim="fade" data-anim-trigger="{t}" data-anim-dur="450" data-anim-order="{o}"'
body = sec('Реализуемость') + MARK + claim('Meldy уже работает.<br><span class="dim">Попробовать можно без&nbsp;регистрации</span>')
body += f'''<div class="c26" data-pptx="text" style="left:198px;top:420px" {F.format(t='after', o=2)}>Сайт</div>
<div class="t36" data-pptx="text" data-href="https://ludosiel-studyforge.hf.space" style="left:198px;top:456px;font-weight:600" {F.format(t='with', o=2)}>ludosiel-studyforge.hf.space</div>

<div class="c26" data-pptx="text" style="left:198px;top:552px" {F.format(t='after', o=3)}>Сделали сами</div>
<div class="t30" data-pptx="text" style="left:198px;top:588px" {F.format(t='with', o=3)}>React, TypeScript, Python, FastAPI, Supabase</div>

<div class="c26" data-pptx="text" style="left:198px;top:684px" {F.format(t='after', o=4)}>Автотесты перед каждым выпуском</div>
<div class="big yl" data-pptx="text" style="left:194px;top:724px;font-size:120px;line-height:124px" {F.format(t='with', o=4)}>10&nbsp;434</div>
<div class="c26" data-pptx="text" style="left:198px;top:860px" {F.format(t='with', o=4)}>7&nbsp;539 у&nbsp;сайта и&nbsp;2&nbsp;895 у&nbsp;сервера</div>

<!-- QR ведёт на пример без регистрации: https://ludosiel-studyforge.hf.space/try (cf11/design/v2/qr-try.svg). -->
<div class="qr-card" data-pptx="shape" style="left:1020px;top:420px;width:344px;height:344px" data-anim="settle" data-anim-trigger="after" data-anim-dur="500" data-anim-order="5"></div>
<img data-pptx="image" data-src="{CF}/design/v2/qr-try.svg" data-href="https://ludosiel-studyforge.hf.space/try" src="{CF}/design/v2/qr-try.svg" aria-label="QR-код примера без регистрации" alt="" style="left:1048px;top:448px;width:288px;height:288px" data-anim="settle" data-anim-trigger="with" data-anim-dur="500" data-anim-order="5">
<div class="t30" data-pptx="text" style="left:992px;top:790px;width:400px;text-align:center;font-weight:600" {F.format(t='with', o=5)}>Пример без&nbsp;регистрации</div>
'''
page('12', 'works', 'Реализуемость', body, '''
Meldy уже работает. Сайт открыт, и попробовать его можно без регистрации, по QR-коду на экране.

Сделали мы его сами. Сайт написан на React и TypeScript, сервер на Python и FastAPI, база данных Supabase. Языковые модели Gemini и Groq.

Сайт и сервер проверяют десять тысяч четыреста тридцать четыре автотеста. Новая версия выходит, только если прошли все.

Если спросят, из чего 10 434: 7 539 тестов сайта в Vitest и 2 895 тестов сервера в pytest. Посчитано 11 декабря 2026 года. Тесты бота в это число не входят.

Если спросят, что нужно пользователю: браузер на телефоне или компьютере, для ответов вслух микрофон. Telegram по желанию.
''')

# ───────────────────────── 13 contacts: the organisers' own slide
page('13', 'contacts', 'Контакты', f'''
<!-- Слайд организаторов «Контакты автора/авторов проекта. Ссылки на сайт проекта», разложен как их титул: фото слева,
     слова справа, на жёлтой полосе вместо названия проекта QR на пример. На фото та же арена, что на титуле: Дедлайн
     оглушён, игроки радуются (design/specs-arena.json). -->
<img data-pptx="image" data-src="../design/arena-win.jpg" src="../design/arena-win.jpg" aria-label="Игра Meldy: Дедлайн оглушён, игроки радуются" alt="" style="left:64px;top:64px;width:567px;height:589px">

<div class="on" data-pptx="title" style="left:728px;top:96px;font-size:84px;line-height:96px;font-weight:700;letter-spacing:-.02em">Контакты</div>
<div class="on" data-pptx="text" data-fill="author1" style="left:728px;top:228px;font-size:44px;line-height:58px;font-weight:600">Фамилия Имя Отчество</div>
<div class="on" data-pptx="text" data-fill="author2" style="left:728px;top:286px;font-size:44px;line-height:58px;font-weight:600">Фамилия Имя Отчество</div>
<div class="on" data-pptx="text" data-fill="contact" style="left:728px;top:372px;font-size:36px;line-height:46px;color:rgba(255,255,255,.82)">телефон или Telegram</div>
<div class="on" data-pptx="text" style="left:728px;top:476px;font-size:30px;line-height:40px;color:rgba(255,255,255,.82)">Сайт проекта</div>
<div class="on" data-pptx="text" data-href="https://ludosiel-studyforge.hf.space" style="left:728px;top:518px;font-size:40px;line-height:52px;font-weight:600">ludosiel-studyforge.hf.space</div>

<div class="qr-card" data-pptx="shape" style="left:233px;top:756px;width:220px;height:220px;border-radius:24px"></div>
<img data-pptx="image" data-src="{CF}/design/v2/qr-try.svg" data-href="https://ludosiel-studyforge.hf.space/try" src="{CF}/design/v2/qr-try.svg" aria-label="QR-код примера без регистрации" alt="" style="left:251px;top:774px;width:184px;height:184px">
<div class="on" data-pptx="text" style="left:492px;top:800px;font-size:48px;line-height:58px;font-weight:700;letter-spacing:-.02em;color:#2b1036">Пример без&nbsp;регистрации</div>
<div class="on" data-pptx="text" data-href="https://ludosiel-studyforge.hf.space/try" style="left:492px;top:868px;font-size:32px;line-height:42px;font-weight:600;color:#2b1036">ludosiel-studyforge.hf.space/try</div>
''', '''
Спасибо за внимание. Сайт проекта и пример без регистрации на экране: наведите камеру на код.

Мы готовы ответить на ваши вопросы.
''', bg='bg-title', stage=False)
print('written', len(os.listdir(OUT)))
