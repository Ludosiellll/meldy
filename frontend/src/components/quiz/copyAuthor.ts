/**
 * The author's words of «Контрольная» (spec meldy-notes 10_Project/Quiz_and_Editor_Spec_2026-10-16.md §2.1, §2.3): the
 * results of a link with their people and questions. The settings of a link speak in components/send/copySend.ts; the
 * words both sides share (states, errors, plurals) are in copyQuiz.ts. Plain Russian, no exclamation marks.
 */
import { plural, QUIZ } from './copyQuiz';
import type { QuizGuardKind, QuizState } from '../../types/quiz';

const people = (n: number) => `${n} ${plural(n, 'человек', 'человека', 'человек')}`;
/** «6 баллов», «1 балл», «3 балла». */
export const pointsWord = (n: number) => `${n} ${plural(n, 'балл', 'балла', 'баллов')}`;

/** The head of a link's results: /exams/c/:id/quizzes/:quizId. */
export const QA_LIST = {
  title: 'Ссылки',
  authorOnly: 'Результаты видит только автор экзамена.',
  toExam: 'К экзамену',
  /** The same of a test (containers.kind 'test', release 47.3): the questions and the author are the test's. */
  authorOnlyTest: 'Результаты видит только автор теста.',
  toTest: 'К тесту',
  /** «пишут 2 · сдали 5 · средний 71 %» (attempts; the average leaves the author out); nobody but the author — «пока никто не писал». */
  counts: (writing: number, finished: number, avg: number | null, anyone: boolean) =>
    anyone ? [`пишут ${writing}`, `сдали ${finished}`, avg === null ? null : `средний ${Math.round(avg)} %`].filter(Boolean).join(' · ') : 'пока никто не писал',
  meta: (count: number, seconds: number | null) => [QUIZ.questions(count), seconds ? QUIZ.minutes(Math.round(seconds / 60)) : QUIZ.noTimer].join(' · '),
} as const;

/** A cover of a link with the plain look (components/send/Cover.tsx), and the button that makes the link. */
export const QA_SETUP = {
  coverUploading: 'Загружаем обложку…',
  coverType: 'Это не картинка. Подойдут JPEG, PNG, GIF, WebP и фото с телефона.',
  coverSize: 'Картинка больше 3 МБ даже после сжатия.',
  coverHeic: 'Браузер не может открыть этот формат. Сохраните фото как JPEG или сделайте снимок экрана.',
  coverRefused: 'Эту картинку не получилось сохранить. Подойдут PNG, JPEG, GIF, WebP до 3 МБ.',
  coverFailed: 'Обложка не загрузилась. Попробуйте ещё раз.',
  create: 'Получить ссылку',
} as const;

/** The stats page: /exams/c/:id/quizzes/:quizId (spec §2.3). */
export const QA_STATS = {
  loading: 'Загружаем результаты…',
  loadFailed: 'Не получилось загрузить результаты.',
  notFound: 'Этой ссылки уже нет.',
  retry: 'Попробовать ещё раз',
  toList: 'К ссылкам',
  created: 'Ссылка готова. Отправьте её ученикам.',
  saved: 'Настройки сохранены.',
  closedHint: 'Чтобы открыть снова, поменяйте в настройках «До какого дня».',
  link: 'Ссылка для участников',
  copy: 'Скопировать',
  copied: 'Скопировано',
  copiedLine: 'Ссылка скопирована.',
  copyFailed: 'Не получилось скопировать. Выделите ссылку в поле и скопируйте сами.',
  /** Sharing the link (release 47): a QR on the whole screen, the phone's sharing, the page as a taker sees it. */
  qr: 'Показать QR-код',
  qrTitle: 'QR-код ссылки на контрольную',
  qrHint: 'Наведите камеру телефона на код или наберите адрес.',
  qrClose: 'Закрыть',
  share: 'Поделиться',
  asTaker: 'Открыть как ученик',
  asTakerLabel: 'Открыть как ученик (в новой вкладке)',
  edit: 'Изменить настройки',
  close: 'Закрыть ссылку',
  closeAsk: (writing: number) =>
    writing > 0
      ? `Закрыть ссылку сейчас? Ещё ${plural(writing, 'пишет', 'пишут', 'пишут')} ${people(writing)}. Засчитаем ответы, которые уже есть.`
      : 'Закрыть ссылку сейчас? Начать новую попытку будет нельзя.',
  closeYes: 'Закрыть',
  remove: 'Удалить',
  removeAsk: (title: string) => `Удалить «${title}»? Все попытки и результаты пропадут.`,
  removeYes: 'Удалить',
  no: 'Отмена',
  summary: (writing: number, done: number, avg: number | null, passed: number | null) =>
    [
      `Пишут ${writing}`,
      `Сдали ${done}`,
      avg === null ? null : `Средний результат ${avg} %`,
      passed === null || done === 0 ? null : `Набрали проходной балл ${passed} из ${done}`,
    ]
      .filter(Boolean)
      .join(' · '),
  /** No attempts but the author's: what is true in each state. A closed one ends with closedHint, said only there. */
  nobody: {
    open: 'Пока никто не писал. Результаты появятся здесь.',
    not_yet: 'Ссылку можно отправить заранее, она откроется сама.',
    closed: 'По этой ссылке никто не писал.',
  } as Record<QuizState, string>,
  onlyOwn: {
    open: 'Пока писали только вы, ваши попытки не считаем. Результаты учеников появятся здесь.',
    not_yet: 'Писали только вы, ваши попытки не считаем. Ссылку можно отправить заранее, она откроется сама.',
    closed: 'Писали только вы, ваши попытки не считаем.',
  } as Record<QuizState, string>,
  tabs: 'Результаты',
  tabPeople: 'Участники',
  tabQuestions: 'Вопросы',
  tabRepeat: 'Повторить',
  download: 'Скачать таблицу',
  downloading: 'Готовим таблицу…',
  downloadFailed: 'Не получилось собрать таблицу. Попробуйте ещё раз.',
  stale: (time: string) => `Нет связи. Результаты на ${time}. Обновим, когда связь вернётся.`,
} as const;

/** «Участники»: one row a person, their answers in a sheet. */
export const QA_PEOPLE = {
  title: 'Участники',
  own: '(вы)',
  ownHint: 'Ваши попытки отмечены «(вы)», в средний результат они не входят.',
  /** Beside the name of somebody who wrote without an account (release 47). */
  guest: 'без входа',
  guestHint: 'Попытки без входа считаются по браузеру.',
  sort: 'Порядок',
  sortOption: (key: 'name' | 'result' | 'time') => ({ name: 'по имени', result: 'по результату', time: 'по времени' })[key],
  head: { name: 'Имя', status: 'Статус', result: 'Результат', minutes: 'Время', attempts: 'Попытки' },
  writing: (answered: number, total: number, left: string | null) => `пишет, ${answered} из ${total}${left ? `, осталось ${left}` : ''}`,
  done: (time: string) => `сдано ${time}`,
  time: 'время вышло',
  /** Still unfinished, the clock at 00:00: the server takes the last answers for 20 s more, then closes it. */
  timeOver: 'время вышло, ответы сдаются',
  closed: 'закрыта',
  /** The strict level ended the attempt (finish_reason 'protection'). */
  guardEnded: 'завершена из-за уходов со страницы',
  /** The mark of an attempt with events (a counted one, a copy or a paste). */
  flag: (counted: number) => (counted > 0 ? `${counted} ${plural(counted, 'уход', 'ухода', 'уходов')}` : 'копирование'),
  flagLabel: (counted: number) =>
    counted > 0 ? `Уходил со страницы ${counted} ${plural(counted, 'раз', 'раза', 'раз')}` : 'Копировал или вставлял текст',
  /** Signals, not accusations (spec «Выпуск 49»): «отметки», never «нарушения». */
  onlyFlagged: 'Только с отметками',
  noneFlagged: 'Попыток с отметками нет.',
  /** Release 49: many answers in very little time (lib/quizzes/analysis.ts fastSign). */
  fast: 'быстро',
  /** Neutral (review 2026-11-05: «Ответил» named a man): «20 ответов за 40 секунд». */
  fastLabel: (answers: number, seconds: number) =>
    `${answers} ${plural(answers, 'ответ', 'ответа', 'ответов')} за ${seconds} ${plural(seconds, 'секунду', 'секунды', 'секунд')}`,
  /** Under the list when any mark is shown: what the marks are and are not. */
  notProof:
    'Отметки видите только вы. Это не доказательство: со страницы уводят и звонок, и уведомление, а быстро отвечает и тот, кто знает. Решайте сами, стоит ли поговорить.',
  /** The timeline of «Защита от списывания» in the answers sheet. */
  eventsTitle: 'Что записала защита',
  eventsLoading: 'Загружаем записи…',
  eventsFailed: 'Не получилось загрузить записи.',
  eventsNone: 'Ничего не записано.',
  eventsCount: (n: number) => `${n} ${plural(n, 'уход', 'ухода', 'уходов')} со страницы.`,
  eventsLimits: 'Второй телефон и фото экрана сайт не заметит. Звонок и погасший экран записываются как уход.',
  eventKind: (kind: QuizGuardKind) =>
    ({
      hidden: 'Ушёл со страницы: другое приложение, блокировка экрана или звонок',
      blur: 'Открыл окно поверх страницы: ассистент, поиск по экрану, шторка уведомлений',
      split: 'Уменьшил окно: разделённый экран или плавающее окно',
      fullscreen: 'Вышел из полноэкранного режима',
      copy: 'Пытался скопировать текст',
      paste: 'Вставил текст в ответ',
      reload: 'Открыл страницу заново',
    })[kind],
  /** «вопрос 2» with a no-break space: on a phone the number never wraps alone. */
  eventQ: (n: number) => `вопрос ${n}`,
  eventMs: (ms: number) => {
    const s = Math.max(1, Math.round(ms / 1000));
    return s < 60 ? `${s} с` : `${Math.floor(s / 60)} мин ${s % 60} с`;
  },
  result: (correct: number, total: number, percent: number | null) => `${correct} из ${total}${percent === null ? '' : ` · ${percent} %`}`,
  /** A quiz «как в студии» whose questions weigh their points (release 47.2): the participant's «6 баллов из 8 · 75 %». */
  points: (score: number, max: number, percent: number | null) => `${pointsWord(score)} из ${max}${percent === null ? '' : ` · ${percent} %`}`,
  /** 0 — under a minute (quizModel.minutesTaken). */
  minutes: (n: number) => (n === 0 ? 'меньше минуты' : `${n} мин`),
  attempts: (used: number, allowed: number | null) => (allowed === null ? `попытка ${used}` : `попытка ${used} из ${allowed}`),
  empty: 'Пока никто не начал.',
  open: (name: string) => `Ответы: ${name}`,
  attemptSwitch: 'Попытка',
  attemptTab: (n: number) => `Попытка ${n}`,
  loading: 'Загружаем ответы…',
  loadFailed: 'Не получилось загрузить ответы.',
  attemptGone: 'Этой попытки уже нет. Её сбросили или удалили.',
  retry: 'Попробовать ещё раз',
  noAnswers: 'В этой попытке пока нет ответов.',
  unanswered: (n: number) => `${n} ${plural(n, 'вопрос', 'вопроса', 'вопросов')} без ответа.`,
  context: (subject: string, no: string) => `${subject} · № ${no}`.replace(/^ · /, ''),
  gone: 'Этот вопрос удалили.',
  answer: (text: string) => `Ответ: ${text}`,
  key: (text: string) => `Верный ответ: ${text}`,
  forms: (text: string) => `Принимаем: ${text}`,
  noKey: 'Верный ответ не отмечен.',
  right: 'верно',
  wrong: 'неверно',
  reset: 'Сбросить попытку',
  resetAsk: (n: number) => `Сбросить попытку ${n}? Ответы пропадут, человек сможет пройти заново.`,
  resetYes: 'Сбросить',
  resetNo: 'Отмена',
} as const;

/** «Вопросы»: the hardest first, the picks of each option, the common wrong short answers. */
export const QA_QUESTIONS = {
  /** Release 48: essays the author has not marked yet; the share of credit on a question with partial credit. */
  essaysWaiting: (n: number) => `Ждут вашей оценки: ${n}`,
  creditLine: (credit: number, shown: number) => `В среднем засчитано ${Math.round((100 * credit) / Math.max(1, shown))} %`,
  title: 'Вопросы',
  hint: 'Сначала самые трудные. Ваши попытки не считаем.',
  line: (context: string, correct: number, shown: number, percent: number | null) =>
    shown > 0 ? `${context}: ${correct} из ${shown} ответили верно${percent === null ? '' : ` (${percent} %)`}` : `${context}: пока никто не отвечал`,
  gone: 'Этот вопрос удалили.',
  picks: 'Кто что выбрал',
  keyWord: 'верный',
  noAnswer: (n: number) => `${n} без ответа`,
  wrongTexts: 'Частые неверные ответы',
  wrongText: (text: string, n: number) => `«${text}» · ${n} ${plural(n, 'раз', 'раза', 'раз')}`,
  edit: 'Изменить',
  empty: 'Вопросы появятся здесь, когда ученики начнут писать. Ваши попытки не считаем.',
} as const;

/**
 * Release 49 (lib/quizzes/analysis.ts): how well each question tells those who know from those who do not, the trap
 * option, the usual time, retakes and another quiz of the same exam. Plain words, no «дискриминативность».
 */
export const QA_ANALYSIS = {
  verdict: {
    good: 'Хорошо отличает тех, кто знает, от тех, кто нет.',
    weak: 'Отличает знающих слабо.',
    poor: 'Почти не отличает знающих от незнающих. Этот вопрос стоит переписать.',
    reverse: 'Сильные ученики ошибаются здесь чаще слабых. Проверьте верный ответ или перепишите вопрос.',
  },
  /** The share right among the strongest and the weakest 27 % (by the rest of their attempt). */
  groups: (upper: number, lower: number) => `Из сильных верно ${upper} %, из слабых\u00a0— ${lower} %.`,
  /** Under the threshold: no verdict yet. */
  wait: (min: number, now: number) =>
    `Насколько каждый вопрос отличает знающих, скажем, когда сдадут хотя бы ${min} человек. Сейчас сдали ${now}.`,
  how: 'Сильные и слабые — по остальным вопросам той же попытки.',
  rewrite: (numbers: string) => `Стоит переписать: ${numbers}.`,
  trap: (letter: string, n: number, answered: number) => `Ловушка — вариант ${letter}: его выбрали ${n} из ${answered}.`,
  trapWord: 'ловушка',
  time: (text: string) => `Обычно отвечают за ${text}.`,
  retakes: (people: number, first: number, last: number) =>
    `Пересдавали ${people} ${plural(people, 'человек', 'человека', 'человек')}: в первый раз в среднем ${first} %, в последний — ${last} %.`,
  compare: 'Сравнить с',
  compareNone: 'не сравнивать',
  compareOption: (title: string, n: number) => `${title} (${n} ${plural(n, 'сдал', 'сдали', 'сдали')})`,
  compareLine: (title: string, common: number, here: number, there: number) =>
    `На ${common} ${plural(common, 'общем вопросе', 'общих вопросах', 'общих вопросах')}: здесь верно ${here} %, в «${title}» — ${there} %.`,
  compareNoCommon: (title: string) => `У «${title}» нет общих вопросов с этой контрольной.`,
  compareItem: (title: string, percent: number, shown: number) => `В «${title}»: ${percent} % из ${shown}.`,
  compareHint: 'Каждому классу — своя контрольная из этого теста, и их можно сравнить по тем же вопросам.',
  compareLoading: 'Считаем сравнение…',
  compareFailed: 'Не получилось посчитать сравнение. Выберите контрольную ещё раз.',
  loading: 'Считаем разбор…',
  failed: 'Не получилось посчитать разбор. Результаты выше — верные.',
  retry: 'Попробовать ещё раз',
} as const;

/** «Повторить»: who should repeat what, and the one button that sends each member their mistakes into training. */
export const QA_REPEAT = {
  tab: 'Повторить',
  title: 'Кому что повторить',
  hint: 'По последней попытке каждого: неверные ответы, засчитанные частично и вопросы без ответа.',
  empty: 'Здесь появится, кому что повторить, когда ученики сдадут контрольную.',
  allRight: 'всё верно',
  count: (n: number) => `${n} ${plural(n, 'вопрос', 'вопроса', 'вопросов')}`,
  guest: 'без входа',
  outside: (test: boolean) => (test ? 'не в тесте' : 'не в экзамене'),
  sent: 'в тренировке',
  send: 'Отправить каждому его ошибки в тренировку',
  sending: 'Отправляем…',
  sendHow: (test: boolean) =>
    `Каждому, кто с аккаунтом и состоит в ${test ? 'тесте' : 'экзамене'}, — вопросы с ошибками из его последней попытки. Они придут в его повторение. Нажать ещё раз можно: отправленное не задвоится.`,
  guests: (n: number) =>
    `${n} ${plural(n, 'человек писал', 'человека писали', 'человек писали')} без входа. Им отправить нельзя: у гостя нет тренировки. Свой разбор они видят после сдачи.`,
  outsidePractice: (n: number, test: boolean) =>
    `${n} ${plural(n, 'человек', 'человека', 'человек')} не в ${test ? 'тесте' : 'экзамене'}. Они могут сами нажать «Тренировать эти вопросы» после закрытия контрольной.`,
  outsideNoPractice: (n: number, test: boolean) =>
    `${n} ${plural(n, 'человек', 'человека', 'человек')} не в ${test ? 'тесте' : 'экзамене'}, им отправить нельзя. Чтобы они могли тренироваться сами, включите в настройках «После сдачи предложить тренировать эти вопросы».`,
  done: (people: number, answers: number) =>
    `Отправили: ${people} ${plural(people, 'человеку', 'людям', 'людям')}, ${answers} ${plural(answers, 'вопрос', 'вопроса', 'вопросов')} в повторение.`,
  nothingNew: 'Новых ошибок нет: всё уже в тренировке.',
  /** A big class goes in batches of 50 (quiz_send_mistakes): the line while it goes. */
  progress: (done: number, total: number) => `Отправляем: ${done} из ${total}…`,
  /** Mistakes not sent: the person has answered them in training since the attempt. */
  learned: (n: number) =>
    `${n} ${plural(n, 'вопрос', 'вопроса', 'вопросов')} не ${plural(n, 'отправлен', 'отправлены', 'отправлены')}: участники уже повторили их сами после контрольной.`,
  nothing: 'Отправлять нечего: у участников экзамена нет ошибок.',
  failed: 'Не получилось отправить. Попробуйте ещё раз.',
} as const;

/**
 * Telegram on the results page (release 49, 20261105090100_quiz_telegram): the bot tells the author who finished and
 * the summary at the close; the link goes into a group chat of the exam with one press.
 */
export const QA_TELEGRAM = {
  title: 'Telegram',
  notice: 'Сообщать о сдачах',
  noticeOption: (mode: 'each' | 'digest' | 'off') => ({ each: 'о каждой работе', digest: 'сводкой раз в час', off: 'не сообщать' })[mode],
  noticeHint: (mode: 'each' | 'digest' | 'off') =>
    ({
      each: 'Бот напишет, кто сдал и сколько набрал. Не больше трёх сообщений за 10 минут, дальше — сводкой. С\u00a022 до\u00a08 молчит. Когда контрольная закроется, пришлёт итог.',
      digest: 'Раз в час — одно сообщение со всеми, кто сдал. С\u00a022 до\u00a08 бот молчит. Когда контрольная закроется, пришлёт итог.',
      off: 'Бот может писать вам, кто сдал контрольную и с каким результатом, и прислать итог после закрытия.',
    })[mode],
  notLinked: 'Подключите Telegram — и бот напишет, кто сдал контрольную и с каким результатом.',
  link: 'Подключить Telegram',
  blocked: 'Бот в Telegram остановлен. Откройте чат с ботом и нажмите «Перезапустить», тогда он сможет писать.',
  toGroup: (title: string | null) => (title ? `Отправить ссылку в «${title}»` : 'Отправить ссылку в беседу'),
  shared: (title: string | null) => `Бот отправит ссылку в «${title ?? 'беседу'}» в течение минуты.`,
  already: (title: string | null) => `Сегодня ссылка уже ушла в «${title ?? 'беседу'}».`,
  sharedBefore: (when: string) => `Ссылка уходила в беседу ${when}.`,
  closed: 'Контрольная закрыта: ссылку отправлять незачем.',
  noGroup: 'Этой беседы больше нет у экзамена. Обновите страницу.',
  noLink: 'Сначала подключите Telegram.',
  /** telegram_quiz_notice refused: the Telegram link went meanwhile (22023 link). */
  linkGone: 'Telegram больше не подключён. Подключите его, и бот сможет писать.',
  shareAnywhere: 'Поделиться в Telegram',
  shareText: (title: string) => `Контрольная «${title}»`,
  saving: 'Сохраняем…',
  failed: 'Не получилось. Попробуйте ещё раз.',
} as const;

/** P0002 of a quiz function: the quiz, not the exam, is gone. */
export const QA_ERRORS: Record<string, string> = {
  P0002: 'Этой ссылки уже нет.',
  '42501': 'Это может сделать только автор.',
};
