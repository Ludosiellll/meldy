import { describe, expect, it } from 'vitest';
import { EVERY_KIND, refusedItem } from '../../components/containers/testkit/kinds';
import { inputOf } from '../../components/containers/keys/editorModel';
import type { QuestionType } from '../../components/studio/copyStudio';
import type { SheetDraft, SheetField } from '../../types/sheet';
import { emptyDoc, newBlock } from './doc';
import { blankDraft, blankPart, cleanDraft, fieldWords, formList, headOf, joinForms, lackOf, numberRange, refusal, sheetDraft, sheetKind, sheetPageOf, sheetPages, tidyDraft, turnKind, typed, withHead } from './sheetModel';

const KINDS = Object.keys(EVERY_KIND) as QuestionType[];
const write = (draft: SheetDraft, words: Partial<Record<SheetField, string>>) => (Object.entries(words) as Array<[SheetField, string]>).reduce((now, [field, text]) => typed(now, field, text), draft);

describe('a question of each kind', () => {
  it('starts empty: no sample word can become an answer', () => {
    for (const kind of KINDS) {
      const draft = blankDraft(kind);
      expect(sheetKind(draft)).toBe(kind);
      expect(lackOf(draft)).toBe(kind === 'truefalse' ? 'statement' : 'stem');
      const own = kind === 'truefalse' ? ['Верно', 'Неверно'] : [];
      expect(draft.options.map((option) => option.text).filter(Boolean)).toEqual(own);
      expect([draft.forms, draft.numbers ?? '', draft.explanation].join('')).toBe('');
    }
  });

  it('is read from its row and goes back the same', () => {
    for (const kind of KINDS) {
      const draft = sheetDraft(EVERY_KIND[kind]);
      expect(sheetKind(draft)).toBe(kind);
      expect(lackOf(draft)).toBeNull();
      expect(refusedItem(inputOf(cleanDraft(draft), '1', 'q:1'))).toBeNull();
      const { stem, options, correct, answers } = EVERY_KIND[kind];
      expect(inputOf(cleanDraft(draft), '1', 'q:1')).toMatchObject({ stem, options, ...(kind === 'order' ? {} : { correct }), ...(answers.length ? { answers } : {}) });
    }
  });

  it('is «верно / неверно» because it was made so, not because of its words', () => {
    const typedSo = write(blankDraft('single'), { 'opt:0': 'Верно', 'opt:1': 'Неверно' });
    expect(sheetKind(typedSo)).toBe('single');
  });
});

describe('the fields', () => {
  it('writes and reads every field by its name in the page', () => {
    const cases: Array<[QuestionType, SheetField]> = [
      ['single', 'stem'], ['single', 'why'], ['single', 'opt:2'], ['short', 'form:0'], ['number', 'num'], ['number', 'tol'], ['number', 'unit'],
      ['order', 'item:1'], ['match', 'left:0'], ['match', 'right:1'],
    ];
    for (const [kind, field] of cases) expect(fieldWords(typed(blankDraft(kind), field, 'слово'), field)).toBe('слово');
    const more = { ...blankDraft('match'), extras: [''] };
    expect(fieldWords(typed(more, 'extra:0', 'лишнее'), 'extra:0')).toBe('лишнее');
    const cloze = typed(blankDraft('cloze'), 'stem', 'Небо ___, трава ___');
    expect(fieldWords(typed(cloze, 'gap:1', 'зелёная'), 'gap:1')).toBe('зелёная');
  });

  it('keeps each accepted word in its own field, «;» in it becomes a comma', () => {
    const two = { ...blankDraft('short'), forms: joinForms(['Париж', '']) };
    expect(formList(two)).toEqual(['Париж', '']);
    expect(formList(typed(two, 'form:1', 'г. Париж; столица'))).toEqual(['Париж', 'г. Париж, столица']);
  });
});

describe('another kind', () => {
  const single = { ...write(blankDraft('single'), { stem: 'Столица Франции?', 'opt:0': 'Лион', 'opt:1': 'Париж' }), correct: [1] };

  it('carries the words over and finds every one of them on the way back', () => {
    const short = turnKind(single, 'short');
    expect(formList(short)).toEqual(['Париж']);
    expect(short.stem).toBe('Столица Франции?');
    const back = turnKind(typed(short, 'stem', 'Главный город Франции?'), 'single');
    expect(back.options).toEqual(single.options);
    expect(back.correct).toEqual([1]);
    expect(back.stem).toBe('Главный город Франции?');
  });

  it('makes items of options, a number of a right number, and options of a written answer', () => {
    expect(turnKind(single, 'order').options.map((option) => option.text)).toEqual(['Лион', 'Париж']);
    const sum = { ...write(blankDraft('single'), { 'opt:0': '4', 'opt:1': '5' }), correct: [0] };
    expect(turnKind(sum, 'number').numbers).toBe('4');
    expect(turnKind(single, 'number').numbers).toBe('');
    const made = turnKind(typed(blankDraft('short'), 'form:0', 'Париж'), 'single');
    expect(made.options.map((option) => option.text)).toEqual(['Париж', '', '', '']);
    expect(made.correct).toEqual([0]);
  });

  it('keeps the other marks of «несколько ответов» until the options change', () => {
    const many = { ...write(blankDraft('multiple'), { 'opt:0': 'два', 'opt:1': 'три', 'opt:2': 'четыре' }), correct: [0, 2], partial: true };
    const one = turnKind(many, 'single');
    expect([one.correct, one.partial]).toEqual([[0], false]);
    expect(turnKind(one, 'multiple')).toMatchObject({ correct: [0, 2], partial: true });
    expect(turnKind(typed(one, 'opt:2', 'пять'), 'multiple').correct).toEqual([0]);
  });

  it('never sends what another kind holds', () => {
    expect(cleanDraft(turnKind(single, 'short'))).not.toHaveProperty('aside');
  });
});

describe('what is missing', () => {
  const of = (kind: QuestionType, words: Partial<Record<SheetField, string>>, more: Partial<SheetDraft> = {}) => lackOf({ ...write(blankDraft(kind), { stem: 'Вопрос', ...words }), ...more });
  it('says the first thing first', () => {
    expect(of('single', { 'opt:0': 'а' })).toBe('options');
    expect(of('single', { 'opt:0': 'а', 'opt:2': 'б' })).toBe('answer');
    expect(of('single', { 'opt:0': 'а', 'opt:2': 'б' }, { correct: [2] })).toBeNull();
    expect(of('truefalse', {})).toBe('answer');
    expect(of('short', {})).toBe('answer');
    expect(of('number', {})).toBe('number');
    expect(of('number', { num: 'много' })).toBe('number');
    expect(of('number', { num: '9,8' })).toBeNull();
    expect(of('order', { 'item:0': 'раз' })).toBe('items');
    expect(of('match', { 'left:0': 'NaCl', 'right:0': 'соль' })).toBe('pairs');
    expect(of('match', { 'left:0': 'NaCl', 'right:0': 'соль', 'left:1': 'CuO' })).toBe('pair');
    expect(of('cloze', {})).toBe('gaps');
    expect(of('cloze', { stem: 'Небо ___, трава ___', 'gap:0': 'синее' })).toBe('gap:1');
    expect(of('essay', {})).toBeNull();
  });
  it('leaves no question that cannot be sent without a reason', () => {
    expect(of('single', { 'opt:0': 'а', 'opt:1': 'б'.repeat(601) }, { correct: [0] })).toBe('refused:option_long');
  });
  it('counts a picture as words', () => {
    expect(of('single', { stem: '', 'opt:0': 'а', 'opt:1': 'б' }, { stemPictures: ['c/a.png'], correct: [0] })).toBeNull();
  });
});

describe('empty lines', () => {
  it('go when the question is left, once two written ones remain, and the mark follows its line', () => {
    const draft = { ...write(blankDraft('single'), { 'opt:1': 'б', 'opt:3': 'г' }), correct: [3] };
    expect(tidyDraft(draft)).toMatchObject({ options: [{ text: 'б' }, { text: 'г' }], correct: [1] });
    const one = write(blankDraft('single'), { 'opt:1': 'б' });
    expect(tidyDraft(one)).toBe(one);
  });
  it('leave a question with nothing to take away the same object', () => {
    for (const kind of KINDS) {
      const draft = sheetDraft(EVERY_KIND[kind]);
      expect(tidyDraft(draft)).toBe(draft);
    }
  });
});

describe('a number and its tolerance', () => {
  it('says the edges in Russian', () => {
    expect(numberRange({ numbers: '98', tolerance: '0,1', unit: 'г/моль' })).toEqual({ from: '97,9', to: '98,1', unit: 'г/моль' });
    expect(numberRange({ numbers: '0', tolerance: '0.5' })).toEqual({ from: '−0,5', to: '0,5', unit: '' });
    expect(numberRange({ numbers: '98', tolerance: '' })).toBeNull();
    expect(numberRange({ numbers: 'много', tolerance: '1' })).toBeNull();
  });
});

describe('a press known to be refused', () => {
  const nobody = { shown: 0, answered: 0, writing: 0, members: 0 };
  it('closes everything while they write, the kind and the number of lines once they have answered', () => {
    const whats = ['kind', 'added', 'removed', 'count', 'moved'] as const;
    expect(whats.filter((what) => refusal({ ...nobody, writing: 1 }, what))).toEqual([...whats]);
    expect(whats.filter((what) => refusal({ ...nobody, answered: 1 }, what))).toEqual(['kind', 'count']);
    expect(whats.filter((what) => refusal({ ...nobody, members: 4 }, what))).toEqual([]);
  });
});

describe('the head of the sheet', () => {
  const cover = { ...newBlock('cover'), title: 'Кислоты', subtitle: 'Химия' };
  it('is the cover that stands first under the same name', () => {
    expect(headOf({ ...emptyDoc('Кислоты'), blocks: [cover] })).toEqual({ title: 'Кислоты', sub: 'Химия', image: null, cover });
    expect(headOf({ ...emptyDoc('Проценты'), blocks: [cover] }).cover).toBeNull();
    expect(headOf({ ...emptyDoc('Кислоты'), blocks: [newBlock('text'), cover] }).cover).toBeNull();
  });
  it('makes a cover for the line under the name, keeps both names one, and drops a cover that holds nothing', () => {
    const doc = { ...emptyDoc('Кислоты'), blocks: [] };
    const written = withHead(doc, { sub: 'Химия' });
    expect(written.blocks).toHaveLength(1);
    const renamed = withHead(written, { title: 'Основания' });
    expect(headOf(renamed)).toMatchObject({ title: 'Основания', sub: 'Химия' });
    expect(renamed.blocks[0].id).toBe(written.blocks[0].id);
    expect(withHead(renamed, { sub: '' }).blocks).toEqual([]);
    expect(withHead(doc, { title: 'Основания' }).blocks).toEqual([]);
  });
  it('never touches another cover', () => {
    const doc = { ...emptyDoc('Проценты'), blocks: [cover] };
    expect(withHead(doc, { title: 'Доли' }).blocks).toEqual([cover]);
  });
});

describe('the pages of the sheet', () => {
  const part = (type: 'text' | 'page') => blankPart(type);
  it('is one sheet up to 400 parts, then a page at a time', () => {
    const small = { blocks: [part('text'), part('page'), part('text')] };
    expect(sheetPages(small)).toEqual({ paged: false, ranges: [{ start: 0, end: 3 }] });
    const big = { blocks: [part('page'), ...Array.from({ length: 300 }, () => part('text')), part('page'), ...Array.from({ length: 300 }, () => part('text'))] };
    const { paged, ranges } = sheetPages(big);
    expect([paged, ranges.length]).toEqual([true, 2]);
    expect(sheetPageOf(big, big.blocks[400].id)).toBe(1);
    expect(sheetPageOf(small, small.blocks[2].id)).toBe(0);
  });
});
