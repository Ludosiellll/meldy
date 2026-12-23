import type { TestItem } from '../../types/container';

/**
 * The words a question new from the studio's palette starts with (container_items_add needs a valid row: a stem,
 * 2–8 options, a short answer's form, a number) and what of them a question still holds. They are samples, never the
 * author's answer: a question whose key is still the palette's has no answer yet.
 *
 * An answer the author gave may be the same word — «0» is a common right number. The two are told apart by the row's
 * key_source: the palette leaves it 'none' (studio/newQuestion.ts), and the database makes it 'manual' with the first
 * answer the author saves. The rows made before that rule say 'manual' from the start; there the untouched stem beside
 * the untouched key tells, and under a stem of the author's own the answer is taken for theirs.
 */
export const DRAFT_WORDS = {
  stem: 'Новый вопрос',
  statement: 'Новое утверждение',
  option: (n: number) => `Вариант ${n}`,
  form: 'ответ',
  number: '0',
  right: (n: number) => `ответ ${n}`,
} as const;

const DRAFT_OPTION = /^Вариант \d{1,2}$/;

type Row = Pick<TestItem, 'kind' | 'stem' | 'options' | 'correct' | 'answers'> & Partial<Pick<TestItem, 'images' | 'key_source' | 'tolerance' | 'unit'>>;

/** The question's text is still the palette's (a text with gaps starts with its one gap after the words). */
export function hasSampleStem(item: Pick<TestItem, 'stem'>): boolean {
  const stem = item.stem.trim().replace(/ ___$/, '');
  return stem === DRAFT_WORDS.stem || stem === DRAFT_WORDS.statement;
}

/** The question still holds the palette's words: its stem, all its options or its only form. */
export function isDraftQuestion(item: Pick<TestItem, 'kind' | 'stem' | 'options' | 'answers'>): boolean {
  if (hasSampleStem(item)) return true;
  if (item.kind === 'short' || item.kind === 'cloze') return item.answers.length === 1 && item.answers[0].trim() === DRAFT_WORDS.form;
  if (item.kind === 'number' || item.kind === 'essay') return false;
  return item.options.length > 0 && item.options.every((option) => DRAFT_OPTION.test(option.trim()));
}

/** An option still the palette's, in the palette's place, with no picture to say what it is. */
const isSampleOption = (item: Row, index: number) => item.options[index].trim() === DRAFT_WORDS.option(index + 1) && !item.images?.options?.[index]?.length;

/**
 * The palette's options left among the author's own (file indexes). «Вариант 1», «Вариант 2», «Оба» are the author's:
 * a page that starts with the first two in a row speaks of the variants of a picture or of a paper.
 */
function leftOptions(item: Row): number[] {
  const left = item.options.map((_, index) => index).filter((index) => isSampleOption(item, index));
  return left[0] === 0 && left[1] === 1 ? [] : left;
}

/** The palette's words left among the author's: options and, in a match, right items. */
export function leftWords(item: Row): string[] {
  const rights = item.kind === 'match' ? item.answers.filter((answer, index) => answer.trim() === DRAFT_WORDS.right(index + 1)) : [];
  return [...leftOptions(item).map((index) => item.options[index].trim()), ...rights.map((right) => right.trim())];
}

/** The question's key is still the palette's: nobody has given the answer yet. */
export function isSampleKey(item: Row): boolean {
  const untouched = () => item.key_source === 'none' || hasSampleStem(item);
  const only = (word: string) => item.answers.length === 1 && item.answers[0].trim() === word;
  switch (item.kind) {
    case 'short':
    case 'cloze':
      return only(DRAFT_WORDS.form) && untouched();
    case 'number':
      return only(DRAFT_WORDS.number) && !item.tolerance && !item.unit && untouched();
    case 'match':
      return item.answers.length > 0 && item.answers.every((answer, index) => answer.trim() === DRAFT_WORDS.right(index + 1));
    case 'order':
      return item.options.length > 0 && item.options.every((_, index) => isSampleOption(item, index));
    case 'essay':
      return false;
    default: {
      // A tick is the author's, but not on words nobody wrote.
      const samples = hasSampleStem(item) ? item.options.map((_, index) => index).filter((index) => isSampleOption(item, index)) : leftOptions(item);
      return item.correct.length > 0 && item.correct.every((index) => samples.includes(index));
    }
  }
}
