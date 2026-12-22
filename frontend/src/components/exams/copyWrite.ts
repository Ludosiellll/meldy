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
  how: 'Сначала ответ учится по одному пункту, потом вспоминается целиком. Вопрос выучен, когда вы вспомнили все его пункты в два разных дня.',
  days: (n: number) => (n === 0 ? 'Экзамен сегодня' : `До экзамена ${count(n, DAYS)}`),
  // the exam has passed: no plan by days, the training stays
  practiceTitle: 'Тренировка',
  practiceNote: 'Плана по дням больше нет, но заниматься можно дальше.',
  practiceAllLearned: 'Все вопросы выучены. Можно решать билеты.',
  practiceBack: 'К подготовке',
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
  progress: (index: number, total: number) => `Вопрос ${index} из ${total}`,
  quit: 'Закончить',
  readTitle: 'Прочитайте ответ',
  readNext: 'Учить по пунктам',
  readSkip: 'Уже знаю',
  // learning an answer point by point
  drillTitle: (index: number, total: number) => `Пункт ${index} из ${total}`,
  drillAgainTitle: 'Повторите, что не вспомнили',
  drillAsk: 'Вспомните, что в этом пункте.',
  drillShow: 'Показать',
  drillKnow: 'Помню',
  drillAgain: 'Ещё раз',
  recallTitle: 'Вспомните весь ответ',
  recallNote: 'Про себя или на бумаге. Сначала план, потом каждый пункт.',
  showPlan: 'Показать план ответа',
  planTitle: 'План ответа',
  check: 'Проверить себя',
  checkTitle: 'Отметьте, что вспомнили',
  marks: { covered: 'Помню', partial: 'Частично', missing: 'Не помню' } as const,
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
  ticketCheckTitle: 'Отметьте, что вы написали',
  ticketMarks: { covered: 'Написано', partial: 'Частично', missing: 'Пропущено' } as const,

  // the end
  doneTitle: 'Занятие окончено',
  ticketDoneTitle: (number: number | null) => (number === null ? 'Билет проверен' : `Билет № ${number} проверен`),
  doneLine: (written: number, total: number) => `Вы вспомнили ${written} из ${count(total, OF_POINTS)}.`,
  ticketDoneLine: (written: number, total: number) => `Написано ${written} из ${count(total, OF_POINTS)}.`,
  doneMissed: 'Что повторить',
  doneNone: 'Ничего не пропущено.',
  doneBack: 'К плану на сегодня',
  timeSpent: (text: string) => `Время: ${text}`,
} as const;
