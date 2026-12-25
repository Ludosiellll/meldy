/**
 * Every word of the landing v3 and its reel (owner, 2026-10-19: «неважно какую ты концепцию берешь, но она должна
 * быть… особенно про конструктор не забудь»; «убрать иишные надписи и это подчеркивание волной»). Rules for this
 * file (copy3.test.ts checks them): short plain sentences that say what happens, real numbers from the example; no
 * eyebrow labels, no «не X, а Y» contrasts, no heading built around an em dash, no slogans, no disclaimers, no
 * exclamation marks. Words of the app's own screens come from the screens' copy files.
 */

/** The page's one face: the title is «Meldy — <FACE with a small first letter>» (index.html, manifest, README). */
export const FACE = 'Подготовка к экзамену, тесты и игры для класса';
export const SITE_TITLE_V3 = `Meldy — ${FACE.charAt(0).toLowerCase()}${FACE.slice(1)}`;

/** The first screen's heading is the page's name itself (23.12: the games are named too). */
export const HEADLINE = FACE;
/** The one sentence under it: what the visitor gives and what Meldy makes. */
export const INTRO = 'Загрузите лекцию или вопросы. Meldy сделает конспект, карточки и план по дням.';
/** What the app is, for the manifest (vite.config.ts). */
export const LEAD =
  'Meldy сделает из лекции конспект и карточки. Вопросы к экзамену разложит по дням. По своему тесту можно провести игру в классе.';

export const SITE = 'https://ludosiel-studyforge.hf.space';

/** Russian typesetting: a word of one or two letters («к», «и», «по», «из») keeps to the word after it. */
export const bind = (text: string): string => text.replace(/(?<=^|[\s(«\u00a0])([а-яё]{1,2}) /gi, '$1\u00a0');

/** The public test the deck agent made (author «Команда Meldy», 5 questions on price elasticity); same-site path. */
export const SAMPLE_TEST_URL = '/k/kb0dxmwb21fb';

export const CTA = {
  example: 'Попробовать на примере',
  /** The same button in the header; a phone has room for its first word only, beside «Войти». */
  exampleShort: 'Попробовать',
  exampleRest: '\u00a0на\u00a0примере',
  /** Under the blue button: why it costs nothing to press. */
  exampleNote: 'Готовый пример, аккаунт не нужен',
  /** The public example test, for someone who builds one: what their students will see. */
  test: 'Пройти тест как ученик',
  signIn: 'Войти',
  /** Beside the last blue button, for who has seen the page to its end. */
  signUp: 'Создать аккаунт',
  build: 'Собрать свой тест',
  game: 'Провести игру',
  /** A student with the code from the projector (/play is open to guests). */
  code: 'Ввести код игры',
} as const;

/** The links of the header that comes after the first screen: the page's three parts. */
export const NAV = [
  { id: 'games', label: 'Игры' },
  { id: 'study', label: 'Учёба' },
  { id: 'builder', label: 'Конструктор' },
] as const;

/** The drawn film at the top: what it shows, for who does not see it, and the names of its one button. */
export const FILM = {
  alt: 'Рисованный ролик. Студент засыпает над стопкой конспектов, просыпается и бежит за жёлтой точкой по дням недели до экзамена. Он ловит точку, и она встаёт в конец слова «Meldy.».',
  watch: 'Посмотреть ролик',
  stop: 'Остановить ролик',
  go: 'Продолжить ролик',
  again: 'Посмотреть ролик ещё раз',
} as const;

/**
 * The first screen's two doors (owner, 21.11 and 23.12): the main choice of the page. A door leads to its part of the page;
 * the link beside it creates an account of that role (Register ?role= remembers the choice, so the app never asks).
 * `signUpLabel` is the link's full name for a screen reader, where two links say the same words.
 */
export const DOORS = {
  student: {
    who: 'Я учусь',
    to: '#study',
    signUp: 'Создать аккаунт',
    signUpLabel: 'Создать аккаунт студента',
    signUpUrl: '/register?role=student',
  },
  teacher: {
    who: 'Я преподаю',
    to: '#games',
    signUp: 'Создать аккаунт',
    signUpLabel: 'Создать аккаунт преподавателя',
    signUpUrl: '/register?role=teacher',
  },
} as const;

/** The reel's chapters, in its order (the bar under the reel and the transcript). */
export const CHAPTER_LABELS = {
  lecture: 'Лекция',
  file: 'Вопросы кафедры',
  plan: 'План',
  session: 'Занятие',
  ticket: 'Билет вслух',
  learn: 'Осталось выучить',
  group: 'Группа',
  game: 'Игра в классе',
  builder: 'Конструктор',
} as const;

/**
 * What the reel says, scene by scene: one or two short sentences each. The yellow dot of the wordmark ends the last
 * sentence on screen, so the sentences are kept without their final period here.
 */
export const SAY = {
  lecture: ['Вы загружаете лекцию на 82 минуты', 'Из неё Meldy делает конспект, выжимку, самопроверку и карточки'],
  file: ['В файле кафедры 960 вопросов по 4 предметам', 'Верные ответы Meldy берёт из файла'],
  plan: ['Вопросы разложены на 18 дней до экзамена', 'Экзамен перенесли. План пересчитан на новую дату'],
  session: ['Сегодня 20 вопросов, около 10 минут', 'Видно, сколько вопросов уже выучено'],
  ticket: ['Билет 7 вы отвечаете вслух', 'Экзаменатор спрашивает о том, что вы пропустили'],
  learn: ['Экзамен разбит на темы', 'Ответили на последний вопрос, и тема выучена'],
  group: ['Одна ссылка, и экзамен есть у всей группы', 'В 20:00 бот присылает план на день'],
  game: ['Класс играет на проекторе, ученики заходят из Telegram', 'Кто не успел к верному ответу, проваливается'],
  build: ['Свой тест собирается из блоков', 'Блоки перетаскиваются на страницу'],
  media: ['Можно поставить свою картинку, фон и видео'],
  look: ['Цвет, шрифт и баллы вы задаёте сами', 'Сообщение после теста зависит от баллов'],
  send: ['Тест уходит по ссылке или QR-коду'],
  take: ['Участник отвечает без аккаунта'],
  stats: ['Результаты видно, пока участники пишут'],
} as const;

/** The example the reel follows: the /try example's lecture and its question 7 (data/ticketExample.ts Q7). */
export const EXAMPLE = {
  subject: 'Микроэкономика',
  lecture: 'Лекция 6. Эластичность спроса',
  lectureMeta: 'Микроэкономика, 82 минуты',
  quoteAt: '41:12',
  quote: 'Если спрос эластичный, снижение цены увеличивает выручку.',
  question: 'Эластичность спроса и выручка продавца',
  testStem: 'Спрос неэластичный. Что будет с выручкой, если поднять цену?',
  testOptions: ['Снизится', 'Вырастет', 'Не изменится'],
  testRight: 1,
  examinerAsk: 'А если спрос неэластичный, как продавцу увеличить выручку?',
  protocol: '3 из 4 главных мыслей вы назвали сами. Ещё одну после вопроса экзаменатора.',
  testTitle: 'Эластичность спроса',
  testSubtitle: 'Микроэкономика, 5 вопросов',
  link: 'ludosiel-studyforge.hf.space/k/kb0dxmwb21fb',
  author: 'Команда Meldy',
} as const;

/*
 * The page's own words (owner, 2026-10-21: «бесят эти надписи, ты когда их читаешь нихуя не понятно»; rules in the
 * project notes, «Простые слова»): a first-year student or a teacher reads each line once on a phone and knows what
 * Meldy does for them and what to press. The result, not the rule; one short sentence a thought; no chains through
 * «—», «:» or «·»; everyday words, never our own terms; a button is a verb and its object; a number first, with its
 * noun. copy3.test.ts holds the parts a test can see.
 */

/** The games' part: the names and the rules themselves are in games.ts, one entry a game. */
export const GAMES_SECTION = {
  /** The heading counts the games the page really shows. */
  title: (count: number): string => `${({ 2: 'Две игры', 3: 'Три игры', 4: 'Четыре игры', 5: 'Пять игр' } as Record<number, string>)[count] ?? 'Игры'} для класса`,
  text: 'Вопросы берутся из вашего теста. Ученики входят с телефона по коду, аккаунт им не нужен.',
  pick: 'Игры для класса',
  stop: 'Остановить запись',
  go: 'Показать запись',
} as const;

/** The student's part: one recording and one or two sentences a thing (owner, 21.10: plain words). */
export const STUDY = {
  title: 'Подготовка к экзамену',
  text: 'Загрузите документ, фото, аудио или видео. Вопросы к экзамену Meldy возьмёт из файла.',
  /** True as said: the bot sends the day's plan at the hour the student picked (supabase/functions/_shared/bot/tick.ts). */
  plan: { title: 'План по дням', text: 'Вопросы из файла разложены по дням до экзамена. План на день приходит в Telegram.' },
  lecture: { title: 'Конспект и карточки', text: 'У каждого раздела видно, откуда он взят в лекции.' },
  /**
   * The phone answering aloud (owner, 19.11: the phone played with no word of what happens on it): the line of the step
   * that plays is lit (lib/footage.ts LANDING_ORAL_STEPS).
   */
  oral: {
    title: 'Устный экзамен',
    steps: ['Вы отвечаете вслух', 'Meldy слышит главное', 'Экзаменатор задаёт вопрос', 'Видно, что вы назвали, а\u00a0что\u00a0нет'],
  },
} as const;

/** The recorded game's own words (its projector shows them): the reel's. */
export const GAME = {
  mode: 'Встань на ответ',
  question: 'Какая планета ближе всего к Солнцу?',
  options: ['Меркурий', 'Венера', 'Марс', 'Земля'],
  of: 'Вопрос 1 из 3',
  onAnswer: 'Вы на ответе',
  run: 'Бегите к ответу',
  right: 'Верно',
  points: '+980',
  close: 'Закрыть',
  chat: '9 «Б» класс',
  chatMeta: '31 участник',
  bot: 'Meldy',
  /** The bot's lines; a number keeps to its word and the PIN stays whole (\u00a0). */
  post: ['Игра по тесту «Повторение». 3\u00a0вопроса.', 'Заходите по PIN\u00a0123\u00a0456.', 'Играют 30'],
  play: 'Играть',
} as const;

/** The small studio's switch on a phone (MiniStudio): the participant's view, which a wider screen shows on the right. */
const TAKE_TAB = 'Глазами ученика';

export const BUILDER_SECTION = {
  title: 'Конструктор тестов',
  /** The last sentence is the exam's group line (containers/GroupLine: the group's numbers, never a name). */
  text: 'Напишите вопрос прямо здесь и нажмите на букву верного ответа. Готовый тест отправляют ссылкой или QR-кодом. Ученикам не нужен аккаунт, а их ответы вы видите сразу. Экзамен можно открыть всей группе и видеть, как она готовится.',
  takeTab: TAKE_TAB,
} as const;

/** The end of the page: the same student, holding the dot out. */
export const FINAL = {
  title: 'Пример открывается без регистрации',
} as const;

/** lib/telemetry's note in the page's words (the same facts; the profile keeps its own line). */
export const FOOTER_NOTE = 'Meldy собирает статистику использования и отчёты об ошибках. Тексты лекций и ответы туда не попадают.';
/** The link to /privacy after the note (audit of 07.11: the site said nowhere what it keeps and how to delete it). */
export const FOOTER_PRIVACY = 'Данные и приватность';
