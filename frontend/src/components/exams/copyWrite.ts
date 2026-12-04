/**
 * The words of «Письменная подготовка» (pages/ExamWrite.tsx). The owner's rules for the app's own words: plain, what
 * happens and what to press; no «ИИ» where no model works (here none does: the points are the answer's own
 * paragraphs and the student marks them).
 */
const plural = (n: number, forms: readonly [string, string, string]): string => {
  const a = Math.abs(n) % 10;
  const b = Math.abs(n) % 100;
  return forms[a === 1 && b !== 11 ? 0 : a >= 2 && a <= 4 && (b < 10 || b >= 20) ? 1 : 2];
};
const count = (n: number, forms: readonly [string, string, string]) => `${n} ${plural(n, forms)}`;
const QUESTIONS = ['вопрос', 'вопроса', 'вопросов'] as const;
const DAYS = ['день', 'дня', 'дней'] as const;
/** After «из N»: «из 1 пункта», «из 4 пунктов». */
const OF_POINTS = ['пункта', 'пунктов', 'пунктов'] as const;

export const WRITE = {
  title: 'Письменная подготовка',
  back: 'К экзамену',
  how: 'Пишите ответ по памяти, потом сверяйте с пунктами. Вопрос выучен, когда все его пункты написаны в два разных дня.',
  days: (n: number) => (n === 0 ? 'Экзамен сегодня' : `До экзамена ${count(n, DAYS)}`),
  learned: (done: number, total: number) => `Выучено ${done} из ${total}`,
  todayTitle: 'Сегодня',
  today: (fresh: number, reviews: number) =>
    fresh > 0 && reviews > 0
      ? `${count(fresh, ['новый вопрос', 'новых вопроса', 'новых вопросов'])} и ${reviews} на повторение`
      : fresh > 0
        ? count(fresh, ['новый вопрос', 'новых вопроса', 'новых вопросов'])
        : `${count(reviews, QUESTIONS)} на повторение`,
  todayNone: 'На сегодня всё. Завтра вернутся вопросы на повторение.',
  todayNoneNew: (later: number) => `На сегодня всё. Завтра: повторение и новые вопросы, их осталось ${later}.`,
  allLearned: 'Все вопросы выучены. До экзамена решайте билеты.',
  later: (n: number) => `Ещё ${count(n, ['новый вопрос', 'новых вопроса', 'новых вопросов'])} ждут следующих дней.`,
  start: 'Начать',
  more: 'Взять ещё новых',
  ticketTitle: (minutes: number) => `Билет на ${minutes} минут`,
  ticketText: 'Вопросы билета, как на экзамене. Пишите на бумаге, потом проверьте себя по пунктам.',
  ticketRandom: 'Случайный билет',
  ticketPick: 'Билет №',
  ticketGo: 'Открыть',
  subjectsTitle: 'По предметам',
  subjectLine: (learned: number, total: number) => `${learned} из ${total}`,
  without: (n: number) => `${count(n, QUESTIONS)} без пунктов ответа: в лекциях их нет.`,

  // getting the points ready
  needMapping: 'Сначала сверьте вопросы с лекциями. Это делается на странице экзамена.',
  needPoints: (n: number) => `Пункты ответа ещё не подготовлены: ${count(n, QUESTIONS)}.`,
  pointsFree: 'Ответы уже есть в вашем файле, это бесплатно.',
  pointsCost: (units: number) => `Это займёт ${units} из дневного лимита.`,
  prepare: 'Подготовить пункты',
  preparing: (done: number, total: number) => (total > 0 ? `Готовим пункты: ${done} из ${total}` : 'Готовим пункты…'),
  prepareFailed: 'Не все пункты получилось подготовить. Попробуйте ещё раз.',
  loadFailed: 'Не получилось загрузить вопросы. Проверьте связь и попробуйте ещё раз.',
  retry: 'Попробовать ещё раз',
  empty: 'У экзамена пока нет вопросов.',

  // the run
  progress: (index: number, total: number) => `${index} из ${total}`,
  quit: 'Закончить',
  readTitle: 'Прочитайте ответ',
  readNext: 'Понятно, дальше',
  readNote: 'Чуть позже вы напишете его по памяти.',
  recallTitle: 'Напишите ответ по памяти',
  recallNote: 'На бумаге, как на экзамене. Можно коротко, по пунктам.',
  showPlan: 'Показать план ответа',
  planTitle: 'План ответа',
  check: 'Проверить себя',
  checkTitle: 'Отметьте, что вы написали',
  marks: { covered: 'Написано', partial: 'Частично', missing: 'Пропущено' } as const,
  next: 'Дальше',
  finish: 'Готово',
  saving: 'Сохраняем…',
  saveFailed: 'Результат не сохранился. Проверьте связь.',
  again: 'Этот вопрос вернётся в конце занятия.',

  // a ticket
  ticketName: (number: number | null) => (number === null ? 'Билет' : `Билет № ${number}`),
  timeLeft: (text: string) => `Осталось ${text}`,
  timeOver: 'Время вышло',
  ticketCheck: 'Проверить ответы',
  ticketNote: 'Напишите ответы на все вопросы. Потом нажмите «Проверить ответы».',

  // the end
  doneTitle: 'Занятие окончено',
  ticketDoneTitle: (number: number | null) => (number === null ? 'Билет проверен' : `Билет № ${number} проверен`),
  doneLine: (written: number, total: number) => `Написано ${written} из ${count(total, OF_POINTS)}.`,
  doneMissed: 'Что пропущено',
  doneNone: 'Ничего не пропущено.',
  doneBack: 'К плану на сегодня',
  timeSpent: (text: string) => `Время: ${text}`,
} as const;
