/**
 * Every Russian word of «Отправить»: the settings as rows, the links, the game (konstr/DESIGN.md §6). As on the sheet,
 * an exam has participants and is not a test: sendWords(exam) gives the whole set. The cards of «Тесты» and the page of
 * the test say the state of a link in these same words.
 */
import type { QuizAccent, QuizListRow, QuizProtection, QuizReview } from '../../types/quiz';
import { dateWords } from '../../lib/quizzes/quizModel';
import { NBSP } from '../containers/copyImport';
import type { QuizWho } from '../quiz/setupModel';
import { count, sheetWords, tie, tied } from '../studio/copySheet';

const questions = (n: number) => count(n, 'вопрос', 'вопроса', 'вопросов');
const minutes = (n: number) => ({ 60: '1 час', 90: '1,5 часа', 120: '2 часа', 180: '3 часа', 240: '4 часа' })[n] ?? count(n, 'минута', 'минуты', 'минут');
/** «30 декабря»: the hour is said only when it is not the end of the day. */
export const dayWords = (iso: string | null, now: Date = new Date()): string => dateWords(iso, now).replace(/,\u00a023:59$/, '');

function build(exam: boolean) {
  const one = exam ? 'участник' : 'ученик';
  const Many = exam ? 'Участники' : 'Ученики';
  const test = exam ? 'экзамен' : 'тест';
  const Test = exam ? 'Экзамен' : 'Тест';
  const { bar } = sheetWords(exam);
  return tied({
    title: bar.send, another: 'Ещё одна ссылка', anotherNote: `Для ${exam ? 'другой группы' : 'другого класса'}: у неё свой срок и свои результаты.`,
    ways: { link: 'По ссылке', game: 'Игра в классе' }, waysLabel: 'Как провести',
    loading: 'Загружаем ссылки…', failed: 'Ссылки не загрузились.', again: 'Ещё раз',
    before: 'Перед отправкой',
    empty: 'Сначала добавьте вопрос.', openQuestion: 'Открыть вопрос', openQuestions: 'К вопросам',
    rows: {
      who: { label: 'Кто может писать', options: { guests: 'Все, у кого есть ссылка', link: 'Кто вошёл в Meldy', members: `Только участники ${test}а` } satisfies Record<QuizWho, string> },
      time: { label: 'Сколько времени', none: 'Не ограничено', some: minutes },
      closes: { label: 'До какого дня', days: (date: string, n: number) => `До ${date}, ${count(n, 'день', 'дня', 'дней')}`, until: (date: string) => `До ${date}`, closed: 'Закрыта', at: 'Выбрать день и время', never: 'Без срока', field: 'День и время, когда закроется' },
      attempts: { label: 'Сколько попыток', some: (n: number) => ({ 1: 'Одна', 2: 'Две', 3: 'Три', 5: 'Пять' })[n] ?? String(n), any: 'Сколько угодно' },
      review: {
        label: `Что ${one} увидит в конце`,
        options: { answers: 'Балл и верные ответы', mistakes_then_answers: 'Балл сразу, ответы после срока', mistakes: 'Балл и свои ошибки', score: 'Только балл' } satisfies Record<QuizReview, string>,
        early: `Без входа ${one} может открыть ${test} в другом браузере и увидеть ответы заранее.`, later: 'Показать ответы после срока',
        noEnd: 'У ссылки нет срока, поэтому ответы откроются, когда вы её закроете.',
        noWhy: 'Пояснения к вопросам видны только вместе с верными ответами.',
      },
      title: { label: `Название для ${exam ? 'участников' : 'учеников'}` },
      opens: { label: 'Когда откроется', now: 'Сразу', at: 'Выбрать день и время', field: 'День и время, когда откроется' },
      look: { label: 'Оформление', own: 'Ваше', plain: 'Простое', note: 'Обложку и цвет для этой ссылки можно выбрать отдельно.', fewer: `Каждому меньше вопросов, чем в ${test}е, можно дать только с простым оформлением.` },
      subjects: { label: 'Предметы', of: (n: number) => (n ? questions(n) : 'нет готовых вопросов') },
      set: { label: 'Набор вопросов', same: 'Одинаковый у всех', own: 'Свой у каждого' },
      order: { label: 'Порядок вопросов', same: `Как в ${test}е`, mixed: 'Вперемешку' },
      options: { label: 'Порядок вариантов', mixed: 'Вперемешку', same: `Как в ${test}е` },
      count: { label: 'Сколько вопросов каждому', all: (n: number) => `Все, ${n}`, most: (n: number) => `${n}, больше нельзя`, draw: (n: number, of: number) => `Каждый ${one} получит ${questions(n)} из ${of}, выбранных случайно.` },
      back: { label: 'Вернуться к прошлым вопросам', yes: 'Можно', no: 'Нельзя' },
      pass: { label: 'Проходной балл', none: 'Нет', some: (n: number) => `${n} %` },
      grading: { label: 'Какую попытку засчитать', best: 'Лучшую', last: 'Последнюю' },
      guard: {
        label: 'Защита от списывания', options: { off: 'Выключена', normal: 'Обычная', strict: 'Строгая' } satisfies Record<QuizProtection, string>,
        notes: { off: '', normal: 'Вопрос скрывается, если уйти со страницы. Вы увидите каждый уход.', strict: 'Как обычная, но на весь экран и без копирования. Второй телефон сайт не заметит.' } satisfies Record<QuizProtection, string>,
      },
      leaves: { label: 'Завершить попытку', some: (n: number) => `После ${count(n, 'ухода', 'уходов', 'уходов')}` },
      practice: { label: 'После сдачи предложить тренировку', no: 'Нет', yes: 'Да', note: `Кнопка появится после срока. В тренировке видны все ответы ${test}а.` },
      cover: { label: 'Обложка', none: 'Нет', add: 'Загрузить', replace: 'Заменить', off: 'Убрать' },
      accent: { label: 'Цвет', options: { blue: 'Синий', green: 'Зелёный', orange: 'Оранжевый', violet: 'Фиолетовый', pink: 'Розовый', graphite: 'Графит' } satisfies Record<QuizAccent, string> },
    },
    more: 'Ещё настройки', moreUsual: 'Когда откроется, проходной балл, защита от списывания',
    get: 'Получить ссылку', getting: 'Готовим ссылку…', cancel: 'Отмена',
    problems: { when: 'Выберите день и время.', window: 'Ссылка закроется раньше, чем откроется. Поменяйте одну из дат.', past: 'Этот день уже прошёл. Ссылка сразу закроется.', subjects: 'Отметьте хотя бы один предмет.', offline: 'Нет связи. Ссылка появится, когда связь вернётся и вы нажмёте ещё раз.', changed: `${Test} поменяли в другой вкладке. Обновите страницу.` },
    edit: {
      title: 'Настройки ссылки', save: 'Сохранить настройки', saving: 'Сохраняем…', saved: 'Настройки сохранены',
      locked: (writing: boolean) => `${Test} по этой ссылке уже ${writing ? 'пишут' : 'писали'}. Время, порядок и число вопросов, защиту от списывания поменять нельзя. Остальное можно.`,
    },
    link: {
      missing: 'Этой ссылки уже нет.',
      nobody: { open: 'Пока никто не начал. Здесь будет видно, кто пишет и кто сдал.', not_yet: 'Ссылку можно отправить заранее, она откроется сама.', closed: 'По этой ссылке никто не писал.' } satisfies Record<QuizListRow['state'], string>,
      closed: 'Писать по этой ссылке уже нельзя. Чтобы открыть её снова, поменяйте в настройках «До какого дня».',
      edited: `Кто ещё не начал, увидит ${test} с правками.`,
      plain: 'В этой ссылке простое оформление. Чтобы было ваше, сделайте ещё одну ссылку.',
      copy: 'Скопировать ссылку', copied: 'Ссылка скопирована', copyFailed: 'Не получилось скопировать. Выделите адрес и скопируйте сами.',
      qr: 'QR на весь экран', qrLabel: 'QR-код ссылки', share: 'Поделиться', asPupil: `Открыть как ${one}`,
      results: 'Открыть результаты', settings: 'Изменить настройки', close: 'Закрыть', remove: 'Удалить',
    },
    ask: {
      no: 'Отмена',
      close: 'Закрыть ссылку?', closeYes: 'Закрыть ссылку', closed: 'Ссылка закрыта',
      closeText: (writing: number) => (writing ? `Сейчас ${test} ${writing % 10 === 1 && writing % 100 !== 11 ? 'пишет' : 'пишут'} ${exam ? count(writing, 'участник', 'участника', 'участников') : count(writing, 'ученик', 'ученика', 'учеников')}. Засчитаем ответы, которые уже есть.` : `Начать ${test} по ней будет нельзя. Результаты останутся.`),
      remove: (title: string) => `Удалить «${title}»?`, removeYes: 'Удалить', removeText: 'Ссылка перестанет открываться, все результаты по ней пропадут.', removed: 'Ссылка удалена',
    },
    game: {
      how: `Вопросы на большом экране. ${Many} заходят с телефонов по коду и отвечают.`,
      time: 'Время на вопрос', seconds: (n: number) => count(n, 'секунда', 'секунды', 'секунд'),
      fit: (n: number) => `Для игры ${n % 10 === 1 && n % 100 !== 11 ? 'подходит' : 'подходят'} ${questions(n)}.`, unfit: 'Порядка, пар, пропусков и развёрнутых ответов в игре не бывает.',
      none: 'Для игры нужны вопросы с вариантами, коротким ответом или числом.', start: 'Начать игру',
    },
    page: {
      edit: 'Изменить вопросы', links: 'Ссылки', noLinks: `${Test} ещё не отправляли. Здесь появятся ссылки и результаты.`, more: 'Что ещё можно',
      keys: 'Вопросы и ключи', keysNote: 'Поиск, сомнения, ответы от ИИ',
      group: 'Пригласить группу', groupNote: 'Участники учат эти вопросы',
      contest: 'Соревнование', contestNote: 'Кто больше ответит за неделю',
      duel: 'Дуэль', duelNote: 'Один на один по этим вопросам',
      settings: 'Настройки', settingsNote: 'Имя в списке, это тест или экзамен',
      remove: `Удалить ${test}`, removeNote: 'Вместе со ссылками и результатами',
    },
  });
}
export type SendWords = ReturnType<typeof build>;
const WORDS = { test: build(false), exam: build(true) };
export const sendWords = (exam: boolean): SendWords => WORDS[exam ? 'exam' : 'test'];

type LinkFacts = Pick<QuizListRow, 'state' | 'opens_at' | 'closes_at' | 'writing' | 'finished' | 'avg_percent'>;
/** «Открыта до 30 декабря». */
export function linkState({ state, opens_at, closes_at }: Pick<LinkFacts, 'state' | 'opens_at' | 'closes_at'>, now: Date = new Date()): string {
  if (state === 'closed') return 'Закрыта';
  if (state === 'not_yet') return tie(`Откроется ${dayWords(opens_at, now)}`);
  return closes_at ? tie(`Открыта до ${dayWords(closes_at, now)}`) : 'Открыта без срока';
}
/** «Пишут 3», «Сдали 9», «Средний результат 64 %»: what there is of it. */
export function linkCounts({ writing, finished, avg_percent }: Pick<LinkFacts, 'writing' | 'finished' | 'avg_percent'>): string[] {
  return [
    writing > 0 && `${writing === 1 ? 'Пишет' : 'Пишут'}${NBSP}${writing}`,
    finished > 0 && `${finished === 1 ? 'Сдал' : 'Сдали'}${NBSP}${finished}`,
    finished > 0 && avg_percent !== null && `Средний${NBSP}результат${NBSP}${Math.round(avg_percent)}${NBSP}%`,
  ].filter((words): words is string => Boolean(words));
}

/** «Тесты»: the page of all tests and exams, and a card of it. */
export const TESTS = tied({
  title: 'Тесты', exams: 'Экзамены', add: 'Новый тест', addExam: 'Новый экзамен',
  questions, notSent: 'Ещё не отправлен', unfinished: (n: number) => `Дописать: ${n}`,
  edit: 'Изменить', results: 'Результаты', link: 'Ссылка', moreLinks: (n: number) => `Ещё ${count(n, 'ссылка', 'ссылки', 'ссылок')}`,
  game: 'Провести игру в классе', removeAsk: (name: string) => `Удалить «${name}»?`, removeText: 'Вопросы, ссылки и все результаты пропадут.', removed: (exam: boolean) => `${exam ? 'Экзамен' : 'Тест'} удалён.`,
});
