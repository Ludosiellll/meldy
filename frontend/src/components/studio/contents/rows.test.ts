import { describe, expect, it } from 'vitest';
import type { SheetState } from '../../../types/sheet';
import { newBlock } from '../../../lib/studio/doc';
import { example, EXAMPLES, question } from '../testkit/examples';
import { createFakeSheet } from '../testkit/fakeSheet';
import { contentsRows, dropIndex, foldKey, foldOf, NO_FILTER, ROWS_DRAWN, rowsInView, unfinishedCount } from './rows';

const big: SheetState = createFakeSheet(EXAMPLES.big(), { pause: 0 }).get();
const find = (words: string, state = big) => contentsRows(state, { ...NO_FILTER, find: words });
const numbers = (rows: ReturnType<typeof contentsRows>) => rows.map((row) => (row.kind === 'question' ? row.n : row.kind));

describe('the rows of the contents', () => {
  it('names every page with the number of its questions, and folds one', () => {
    const rows = contentsRows(big, NO_FILTER);
    expect(rows.length).toBe(964);
    expect(rows.filter((row) => row.kind === 'page')).toEqual([
      { kind: 'page', page: 0, title: 'Сложение', questions: 240, shut: false },
      { kind: 'page', page: 1, title: 'Вычитание', questions: 240, shut: false },
      { kind: 'page', page: 2, title: 'Умножение', questions: 240, shut: false },
      { kind: 'page', page: 3, title: 'Деление', questions: 240, shut: false },
    ]);
    const { blocks } = big.doc;
    const folded = contentsRows(big, { ...NO_FILTER, shut: new Set([foldKey(blocks, 241)]) });
    expect(folded.length).toBe(724);
    expect(folded[241]).toMatchObject({ kind: 'page', page: 1, questions: 240, shut: true });
    expect(folded[242]).toMatchObject({ kind: 'page', page: 2 });
  });

  it('knows the page a block is folded with', () => {
    const { blocks } = big.doc;
    expect(foldOf(blocks, blocks[10].id)).toBe('first');
    expect(foldOf(blocks, blocks[250].id)).toBe(blocks[241].id);
    expect(foldOf(blocks, blocks[241].id)).toBe(blocks[241].id);
  });

  it('puts the question of that number first, then those with the number in their words', () => {
    const rows = find('412');
    expect(rows[0]).toMatchObject({ n: 412 });
    expect(rows.slice(1).every((row) => row.kind === 'question' && row.words.includes('412'))).toBe(true);
    expect(find(' 12 ')[0]).toMatchObject({ n: 12 });
  });

  it('finds words in any case, with ё written as е, over a line break; pages and headings are not among them', () => {
    const state = createFakeSheet(example('Зелень', [
      { ...newBlock('heading'), text: 'Хвойные' },
      question('single', 'Какая ёлка\nвыше?', { options: ['а', 'б'], correct: [0] }),
      newBlock('page'),
      question('single', 'Что цветёт весной?', { options: ['а', 'б'], correct: [0] }),
    ]), { pause: 0 }).get();
    expect(numbers(contentsRows(state, NO_FILTER))).toEqual(['page', 'heading', 1, 'page', 2]);
    expect(find('ЕЛКА выше', state)).toEqual([expect.objectContaining({ n: 1, words: 'Какая ёлка выше?' })]);
    expect(numbers(find('цветет', state))).toEqual([2]);
    expect(find('хвойные', state)).toEqual([]);
  });

  it('leaves only the unfinished ones, with what each lacks', () => {
    expect(unfinishedCount(big.questions)).toBe(8);
    const rows = contentsRows(big, { ...NO_FILTER, unfinished: true });
    expect(numbers(rows)).toEqual([18, 102, 258, 342, 498, 582, 738, 822]);
    expect(rows.every((row) => row.kind === 'question' && row.lack === 'answer')).toBe(true);
  });

  it('does not count the head of the sheet for a page', () => {
    const cover = { ...newBlock('cover'), title: 'Зелень', subtitle: 'После темы' };
    const state = createFakeSheet(example('Зелень', [cover, { ...newBlock('page'), title: 'Первая' }, question('single', 'Раз?')]), { pause: 0 }).get();
    expect(contentsRows(state, NO_FILTER)[0]).toMatchObject({ kind: 'page', title: 'Первая', questions: 1 });
  });
});

describe('the rows in the page', () => {
  it('are never more than forty, at any height of a window', () => {
    for (const seen of [1, 12, 25, 33, 37]) {
      for (const first of [0, 7, 1000, 1990, 5000]) {
        const { from, to } = rowsInView(2000, first, seen);
        expect(to - from).toBeLessThanOrEqual(ROWS_DRAWN);
        expect(from).toBeGreaterThanOrEqual(0);
        expect(to).toBeLessThanOrEqual(2000);
        if (first < 1990) expect(from <= first && to >= first + seen).toBe(true);
      }
    }
    expect(rowsInView(3, 0, 20)).toEqual({ from: 0, to: 3 });
    expect(rowsInView(0, 0, 20)).toEqual({ from: 0, to: 0 });
  });
});

describe('a row put between two others', () => {
  const words = (stem: string) => question('single', stem, { options: ['а', 'б'], correct: [0] });
  const made = example('Порядок', [{ ...newBlock('cover'), title: 'Порядок', subtitle: 'тест' }, words('1'), { ...newBlock('text'), text: 'к вопросу 2' }, words('2'), { ...newBlock('page'), title: 'Дальше' }, words('3'), words('4')]);
  const data = createFakeSheet(made, { pause: 0 });
  const { blocks } = data.get().doc;
  const stem = (id: string) => data.get().questions.get(id)?.draft.stem;
  const rows = contentsRows(data.get(), NO_FILTER);
  const idOf = (n: number) => { const row = rows.find((one) => one.kind === 'question' && one.n === n); return row?.kind === 'question' ? row.id : ''; };
  // page, 1, 2, page, 3, 4
  const after = (n: number, gap: number, list = rows) => {
    const index = dropIndex(blocks, list, idOf(n), gap);
    if (index === null) return null;
    const left = blocks.filter((block) => block.id !== idOf(n));
    left.splice(index, 0, blocks.find((block) => block.id === idOf(n))!);
    return left.map((block) => (block.type === 'question' ? stem(block.id) : block.type)).join(' ');
  };

  it('stands right after the row above it', () => {
    expect(after(4, 2)).toBe('cover 1 4 text 2 page 3');
    expect(after(1, 5)).toBe('cover text 2 page 3 1 4');
    expect(after(1, 6)).toBe('cover text 2 page 3 4 1');
  });
  it('goes to the start of a page, below its name and below the head of the sheet', () => {
    expect(after(3, 1)).toBe('cover 3 1 text 2 page 4');
    expect(after(1, 4)).toBe('cover text 2 page 1 3 4');
    expect(after(2, 0)).toBe('cover 2 1 text page 3 4');
  });
  it('becomes the last of a folded page', () => {
    const folded = contentsRows(data.get(), { ...NO_FILTER, shut: new Set(['first']) });
    expect(after(4, 1, folded)).toBe('cover 1 text 2 4 page 3');
  });
  it('stays when it is put back where it was', () => {
    expect(after(1, 1)).toBeNull();
    expect(after(1, 2)).toBeNull();
    expect(after(4, 6)).toBeNull();
    expect(dropIndex(blocks, rows, 'gone', 2)).toBeNull();
  });
});
