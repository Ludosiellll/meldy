/**
 * The words around a new test: the «Экзамены | Тесты» switch, the goal choice of «Первые шаги» and of the first-run
 * guide, the older studio's paste that gave no questions. What happened and what to do, one thought in one short
 * sentence, a verb and its object on a button.
 */
/** What the empty field of «Вставить готовые вопросы» shows: how questions are written. */
export const QUICK = {
  textPlaceholder: ['1. Сколько будет 2 + 2?', 'а) 3', 'б) 4 *', 'в) 5', '', '2. Столица Франции?', 'Ответ: Париж'].join('\n'),
} as const;

/** «Экзамены | Тесты» on «Экзамены»: what the cards say beside the words of the links (components/send/copySend.ts). */
export const TESTS_VIEW = {
  switchLabel: 'Что показать',
  exams: 'Экзамены',
  tests: 'Тесты',
  title: 'Тесты',
  listLabel: 'Ваши тесты',
  noQuestions: 'Пока без вопросов',
  empty: 'Тестов пока нет. Напишите первый вопрос или вставьте готовые.',
  more: 'Ещё',
  moreOf: (title: string) => `Ещё: ${title}`,
  page: 'Страница теста',
  pageNote: 'Ссылки, группа, соревнование',
  membersFirst: 'Сначала уберите участников группы. Тогда тест можно будет удалить.',
} as const;

/** The goal at the start: «Первые шаги» on «Сегодня» and the first-run guide's first card. */
export const GOAL = {
  lede: 'Выберите, с чего начать. Второе можно сделать потом.',
  exam: {
    title: 'Готовлюсь к экзамену',
    text: 'Загрузите вопросы к экзамену. Meldy разложит их по дням.',
    action: 'Новый экзамен',
  },
  test: {
    title: 'Даю тест ученикам',
    text: 'Напишите вопросы или вставьте готовые и получите ссылку. Ученикам вход не нужен.',
    action: 'Новый тест',
  },
  /** The teacher's second step (owner, 21.10): the test as a game in class; the guide's «Игра в классе» shows how. */
  game: {
    title: 'Провести игру в классе',
    text: 'Тест можно провести как игру на проекторе. Ученики играют с телефонов.',
    action: 'Посмотреть ролик',
  },
  tryFirst: 'Сначала посмотреть?',
  tryLink: 'Попробовать на примере',
} as const;

/** The first-run guide: its first card, the way out, and the three cards for a teacher (firstRun.ts adds «Игры» to each way). */
export const GUIDE_START = {
  kicker: 'Знакомство с Meldy',
  title: 'Что вы хотите сделать?',
  lede: 'Покажем только нужное. Остальное откроется по кнопке «?» вверху.',
  ledePhone: 'Покажем только нужное. Остальное откроется в меню профиля.',
  examSteps: '5 коротких шагов',
  testSteps: '4 коротких шага',
  all: 'Показать все разделы',
  skip: 'Пропустить знакомство',
  next: 'Дальше',
  close: 'Закрыть',
  /** The last card of the teacher's way: it opens a new test. */
  startTest: 'Сделать тест',
  test: [
    {
      title: 'Новый тест',
      text: 'Откройте «Экзамены», затем «Тесты». Нажмите «Новый тест», напишите вопросы или вставьте готовые. Потом нажмите «Отправить ученикам».',
    },
    {
      title: 'Как ученик пишет',
      text: 'Ученик открывает ссылку и пишет своё имя. Входить в Meldy ему не нужно. После «Завершить» он видит свой результат.',
    },
    {
      title: 'Результаты',
      text: 'Откройте тест в «Тестах». Там видно, кто пишет и кто сдал. Таблицу можно скачать для Excel.',
    },
  ],
  /** «Экзамены» as an empty page shows it: the button there is «Выбрать файлы». */
  examsEmpty:
    'Нажмите «Выбрать файлы» и загрузите вопросы к экзамену. Можно один общий файл или по файлу на предмет. Верные ответы Meldy возьмёт из файла.',
} as const;

/** The studio: a paste that gave no questions, and why «Отправить по ссылке» waits (with no key, STUDIO.sendWhy says it). */
export const STUDIO_PASTE = {
  noneTitle: 'Вопросов не нашлось',
  noneText: 'Похоже на вопросы из Word. Meldy может сделать из них вопросы с вариантами.',
  make: 'Сделать вопросами',
  making: 'Делаем вопросы…',
  asText: 'Оставить текстом',
  notFound: 'В тексте нет вопросов. Начните вопрос с номера «1.». Вариант начните с буквы «а)».',
  failed: 'Не получилось сделать вопросы. Попробуйте ещё раз.',
  /** Why «Отправить по ссылке» waits, said on the page. */
  sendWaitsEmpty: 'Чтобы отправить тест, добавьте в него вопросы.',
  /** «Проверка теста»: no question has its key. */
  checkNoKeyed: 'В тесте нет вопросов с верным ответом. Без них тест не отправить.',
} as const;
