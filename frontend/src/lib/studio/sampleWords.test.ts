import { describe, expect, it } from 'vitest';
import type { DocBlock, TestDoc } from '../../types/testDoc';
import type { TestItem } from '../../types/container';
import { item } from '../../components/containers/testkit/fixtures';
import { EVERY_KIND } from '../../components/containers/testkit/kinds';
import { draftChanged, draftFor, draftOf, draftProblems, keyMissing, patchedRow, patchOf, type Draft } from '../../components/containers/keys/editorModel';
import { draftInput } from '../../components/studio/newQuestion';
import { isKeyed, itemFromInput } from '../../components/test/buildModel';
import type { QuestionType } from '../../components/studio/copyStudio';
import { checkTest } from './checker';
import { emptyDoc } from './doc';
import { DRAFT_WORDS, isSampleKey, leftWords } from './sampleWords';

/** A question just added from the palette, as the row the page keeps. */
const fresh = (type: QuestionType): TestItem => itemFromInput({ ...draftInput(type, 'r'), file_no: '1' }, `new-${type}`, 1, 's-1', 'c-1');
/** The same question as releases before this one made it: its key called the author's from the start. */
const older = (type: QuestionType): TestItem => ({ ...fresh(type), key_source: 'manual' });
const hintsOf = (row: TestItem) => {
  const doc: TestDoc = { ...emptyDoc('Тест'), blocks: [{ type: 'question', id: 'b-1', item_id: row.id, points: 1, required: false } as DocBlock] };
  return checkTest(doc, [row]).map((hint) => [hint.id.split(':')[0], hint.level, hint.message]);
};
const KEYED: QuestionType[] = ['short', 'number', 'match', 'cloze', 'order'];

describe('the palette’s words are not an answer', () => {
  it.each(KEYED)('%s: a new question has no answer, and says so itself (key_source none)', (type) => {
    expect(draftInput(type, 'r').key_source).toBe('none');
    expect(isSampleKey(fresh(type))).toBe(true);
    expect(isKeyed(fresh(type))).toBe(false);
  });

  it.each([
    ['short', 'впишите верный ответ'],
    ['number', 'впишите верное число'],
    ['match', 'впишите пары'],
    ['cloze', 'впишите слова для пропусков'],
    ['order', 'впишите пункты в верном порядке'],
  ] as const)('%s: with the text written and the answer not, the check asks for the answer', (type, words) => {
    const stem = type === 'cloze' ? 'Медь плавится при ___ градусах' : 'Сколько рёбер у куба?';
    const row = { ...fresh(type), stem };
    expect(isSampleKey(row)).toBe(true);
    expect(isKeyed(row)).toBe(false);
    expect(hintsOf(row)).toEqual([['no_key', 'fix', `Вопрос 1: ${words}.`]]);
  });

  it('a question not written at all is one line, in its kind’s words', () => {
    expect(hintsOf(fresh('number'))).toEqual([['draft', 'fix', 'Вопрос 1: напишите вопрос и верное число.']]);
    expect(hintsOf(fresh('match'))).toEqual([['draft', 'fix', 'Вопрос 1: напишите вопрос и пары.']]);
    expect(hintsOf(fresh('single'))).toEqual([['draft', 'fix', 'Вопрос 1: напишите вопрос и варианты ответа, отметьте верный.']]);
  });

  it('a question from before, still whole as the palette made it, has none either', () => {
    for (const type of KEYED) expect(isKeyed(older(type)), type).toBe(false);
  });

  it('a tick on an option nobody wrote is no answer; the option left is named', () => {
    const single = { ...fresh('single'), stem: 'Самый лёгкий газ?', options: ['Водород', 'Гелий', 'Азот', 'Вариант 4'] };
    expect(isKeyed({ ...single, correct: [0] })).toBe(true);
    expect(isKeyed({ ...single, correct: [3] })).toBe(false);
    expect(leftWords(single)).toEqual(['Вариант 4']);
    expect(hintsOf({ ...single, correct: [0] })).toEqual([['sample', 'fix', 'Вопрос 1: «Вариант 4» остался от образца. Впишите своё или уберите его.']]);
    expect(isKeyed({ ...fresh('single'), correct: [1] })).toBe(false);
  });
});

describe('the same words used on purpose are an answer', () => {
  it('a number whose right answer is 0', () => {
    const typed = { ...fresh('number'), stem: 'Чему равен синус нуля?', key_source: 'manual' as const };
    expect(isSampleKey(typed)).toBe(false);
    expect(isKeyed(typed)).toBe(true);
    expect(hintsOf(typed)).toEqual([]);
    // With a tolerance or a unit the author wrote it too.
    expect(isSampleKey({ ...fresh('number'), unit: 'м' })).toBe(false);
    expect(isSampleKey({ ...fresh('number'), tolerance: 0.5 })).toBe(false);
  });

  it('a short answer «ответ» under a text of the author’s own still counts', () => {
    expect(isKeyed({ ...older('short'), stem: 'Что ждут после вопроса?' })).toBe(true);
  });

  it('«Вариант 1», «Вариант 2», «Оба»: the variants of a picture', () => {
    const both = item({ id: 'v', stem: 'На каком рисунке кристалл?', options: ['Вариант 1', 'Вариант 2', 'Оба'], correct: [1], key_source: 'manual' });
    expect(isKeyed(both)).toBe(true);
    expect(leftWords(both)).toEqual([]);
    const all = item({ id: 'w', stem: 'Какой график верный?', options: ['Вариант 1', 'Вариант 2', 'Вариант 3', 'Вариант 4'], correct: [2], key_source: 'manual' });
    expect(isKeyed(all)).toBe(true);
    // An option that is a picture is written by its picture.
    const pictured = item({ id: 'x', stem: 'Где соль?', options: ['Сахар', 'Вариант 2'], correct: [1], key_source: 'manual', images: { stem: [], options: [[], ['c/2.png']] } });
    expect(isKeyed(pictured)).toBe(true);
    expect(leftWords(pictured)).toEqual([]);
  });

  it('no finished question of any kind is touched, wherever its key came from', () => {
    for (const [kind, row] of Object.entries(EVERY_KIND)) {
      for (const key_source of ['none', 'manual', 'bold'] as const) {
        expect(isSampleKey({ ...row, key_source }), `${kind} ${key_source}`).toBe(false);
        expect(leftWords(row), kind).toEqual([]);
      }
    }
  });
});

describe('the editor of a sample', () => {
  const saved = (row: TestItem, patch: NonNullable<ReturnType<typeof patchOf>>): TestItem => ({ ...row, ...patchedRow(patch, 2) });

  it.each([['short', 'forms'], ['number', 'numbers'], ['cloze', 'gaps']] as const)('%s: its answer opens empty, and the text is saved without it', (type, field) => {
    const row = fresh(type);
    const draft = draftOf(row);
    expect([draft[field] ?? ''].flat().join('')).toBe('');
    expect(patchOf(row, draft)).toBeNull();
    const stem = type === 'cloze' ? 'Медь плавится при ___' : 'Сколько рёбер у куба?';
    const written = { ...draft, stem };
    expect(keyMissing(written)).toBe(true);
    expect(draftProblems(written)).toEqual([]);
    expect(patchOf(row, written)).toEqual({ stem });
    expect(isKeyed(saved(row, { stem }))).toBe(false);
  });

  it('the sample’s own word, typed, is the author’s answer', () => {
    const number = { ...fresh('number'), stem: 'Чему равен синус нуля?' };
    const patch = patchOf(number, { ...draftOf(number), numbers: '0' });
    expect(patch).toEqual({ answers: ['0'] });
    expect(isKeyed(saved(number, patch as NonNullable<typeof patch>))).toBe(true);
    const short = { ...fresh('short'), stem: 'Что ждут после вопроса?' };
    expect(patchOf(short, { ...draftOf(short), forms: DRAFT_WORDS.form })).toEqual({ answers: [DRAFT_WORDS.form] });
  });

  // The studio keeps the editor open after a save: the draft goes on, with the row as the save left it.
  it.each([
    ['short', { stem: 'Столица Беларуси?', forms: 'Минск' }, { forms: '' }, 'forms'],
    ['number', { stem: 'Сколько рёбер у куба?', numbers: '12' }, { numbers: '' }, 'numbers'],
    ['cloze', { stem: 'Медь плавится при ___', gaps: ['1085 °C'] }, { gaps: [''] }, 'gap_forms'],
  ] as const)('%s: with its first answer saved nothing is left to send, and the answer wiped is a change that needs one', (type, typed, wiped, problem) => {
    const row = fresh(type);
    const draft = { ...draftOf(row), ...typed } as Draft;
    const now = saved(row, patchOf(row, draft) as NonNullable<ReturnType<typeof patchOf>>);
    const kept = draftFor(now, draft);
    expect(patchOf(now, draft)).toBeNull();
    expect(draftChanged(now, draft)).toBe(false);
    expect(draftProblems({ ...kept, ...wiped } as Draft)).toEqual([problem]);
    expect(draftChanged(now, { ...draft, ...wiped } as Draft)).toBe(true);
  });

  it('the sample’s own word saved under the sample’s own text: nothing is left to send either', () => {
    const row = fresh('number');
    const draft = { ...draftOf(row), numbers: '0' };
    const now = saved(row, patchOf(row, draft) as NonNullable<ReturnType<typeof patchOf>>);
    expect(patchOf(now, draft)).toBeNull();
  });

  it('a question from before gets its own text: the sample beside it stays a sample', () => {
    const row = older('number');
    const patch = patchOf(row, { ...draftOf(row), stem: 'Сколько рёбер у куба?' });
    expect(patch).toEqual({ stem: 'Сколько рёбер у куба?', key_source: 'none' });
    expect(isKeyed(saved(row, patch as NonNullable<typeof patch>))).toBe(false);
  });

  it('a unit or a tolerance without the number is asked about, and a second gap too', () => {
    const number = fresh('number');
    expect(draftProblems({ ...draftOf(number), unit: 'кг' })).toEqual(['numbers']);
    const cloze = fresh('cloze');
    expect(draftProblems({ ...draftOf(cloze), stem: 'Соль — это ___ и ___' })).toEqual(['gap_forms']);
    expect(draftProblems({ ...draftOf(cloze), stem: 'Пропуска нет' })).toEqual(['gaps']);
  });
});
