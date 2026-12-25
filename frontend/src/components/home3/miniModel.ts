/**
 * The small constructor on the landing without a screen: its questions, what each still lacks, and what a pupil gets
 * for them. The rules are the real sheet's (lib/studio/sheetModel.ts), cut down to three kinds.
 */
import { EXAMPLE } from './copy3';

export type MiniKind = 'one' | 'tf' | 'word';
export interface MiniQuestion {
  id: number;
  kind: MiniKind;
  stem: string;
  /** «one»: what can be chosen. */
  options: string[];
  /** The right one: an option's place, 0 for «Верно» and 1 for «Неверно»; null while none is marked. */
  right: number | null;
  /** «word»: what has to be written. */
  word: string;
  points: number;
}
export type MiniLack = 'stem' | 'options' | 'right' | 'word';

export const MOST_QUESTIONS = 8;
export const MOST_OPTIONS = 6;
export const LETTERS = 'АБВГДЕ';
export const TF = ['Верно', 'Неверно'] as const;

const question = (kind: MiniKind, stem: string, rest: Partial<MiniQuestion> = {}): Omit<MiniQuestion, 'id'> => ({ kind, stem, options: [], right: null, word: '', points: 1, ...rest });

/** The first question is done and the second waits for one press on a letter: that press is what the section shows. */
export const START: MiniQuestion[] = [
  { id: 1, ...question('tf', 'Спрос на соль почти не меняется, когда меняется её цена.', { right: 0 }) },
  { id: 2, ...question('one', EXAMPLE.testStem, { options: [...EXAMPLE.testOptions] }) },
];
/** «Вставить готовые вопросы». */
export const READY = [
  question('one', 'Какой спрос эластичнее?', { options: ['На соль', 'На путёвки в отпуск'], right: 1 }),
  question('word', 'Как называется рынок, на котором всего один продавец?', { word: 'монополия' }),
  question('one', 'Что относится к постоянным издержкам фирмы?', { options: ['Оплата сырья', 'Аренда помещения', 'Сдельная оплата труда'], right: 1 }),
];
export const blank = (kind: MiniKind): Omit<MiniQuestion, 'id'> => question(kind, '', kind === 'one' ? { options: ['', '', ''] } : {});

/** What pupils do not see yet, and why; null: the question is ready. */
export function lackOf({ kind, stem, options, right, word }: MiniQuestion): MiniLack | null {
  if (!stem.trim()) return 'stem';
  if (kind === 'word') return word.trim() ? null : 'word';
  if (kind === 'one' && options.filter((one) => one.trim()).length < 2) return 'options';
  return right === null || (kind === 'one' && !options[right]?.trim()) ? 'right' : null;
}
/** The options a pupil gets, with their places: the empty ones are left out. */
export const shownOptions = ({ kind, options }: MiniQuestion): Array<{ at: number; text: string }> =>
  (kind === 'tf' ? [...TF] : options).map((text, at) => ({ at, text: text.trim() })).filter((one) => one.text);

const plain = (text: string) => text.trim().toLowerCase().replace(/ё/g, 'е');
export type MiniAnswer = number | string;
export const isRight = (one: MiniQuestion, answer: MiniAnswer | undefined): boolean =>
  one.kind === 'word' ? typeof answer === 'string' && plain(answer) === plain(one.word) : answer !== undefined && answer === one.right;

const BANDS = [
  { from: 80, title: 'Отлично' },
  { from: 50, title: 'Хороший результат' },
  { from: 0, title: 'Тему стоит повторить' },
];
export function resultOf(ready: MiniQuestion[], answers: Record<number, MiniAnswer>) {
  const right = ready.filter((one) => isRight(one, answers[one.id]));
  const sum = (list: MiniQuestion[]) => list.reduce((all, one) => all + one.points, 0);
  const [got, max] = [sum(right), sum(ready)];
  const percent = max ? Math.round((got / max) * 100) : 0;
  return { right: right.length, got, max, percent, title: BANDS.find((band) => percent >= band.from)!.title };
}

const plural = (n: number, one: string, few: string, many: string) => {
  const [last, teen] = [n % 10, n % 100 > 10 && n % 100 < 20];
  return !teen && last === 1 ? one : !teen && last >= 2 && last <= 4 ? few : many;
};
const NBSP = '\u00a0';
export const questionsWord = (n: number) => `${n}${NBSP}${plural(n, 'вопрос', 'вопроса', 'вопросов')}`;
export const pointsWord = (n: number) => plural(n, 'балл', 'балла', 'баллов');
/** «3 из 4 баллов»: the case is of the second number. */
export const ofPoints = (got: number, max: number) => `${got} из${NBSP}${max}${NBSP}${plural(max, 'балла', 'баллов', 'баллов')}`;
