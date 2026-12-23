import { describe, expect, it } from 'vitest';
import type { SheetDraft } from '../../types/sheet';
import type { DocBlock, TestDoc } from '../../types/testDoc';
import { docProblems, emptyDoc, normalizeDoc } from './doc';
import { draftsToStore, joinWork, mergePages, readDrafts, splitWork, unfinishedWords, wholeBlock } from './drafts';
import { blankDraft } from './sheetModel';

const TEST = '00000000-0000-4000-8000-000000000001';
const row = (n: number) => `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const asked = (n: number, points = 1): DocBlock => ({ type: 'question', id: `question${n}`, item_id: row(n), points, required: false });
const heading = (id: string, text: string): DocBlock => ({ type: 'heading', id, text, size: 'l' });
const page = (title: string, ...blocks: DocBlock[]): TestDoc => ({ ...emptyDoc('x'), title, blocks });
const written = (stem: string): SheetDraft => ({ ...blankDraft('single'), stem });
/** What the database gives back: other keys first, nothing undefined. */
const stored = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const split = (doc: TestDoc, words: Record<string, SheetDraft> = {}) => splitWork(doc, (id) => !(id in words), (id) => words[id], {}, TEST);

describe('the page cut in two', () => {
  const doc = page('', { type: 'cover', id: 'cover001', title: '', subtitle: '', image: null, align: 'left' }, heading('heading1', ''), asked(1), asked(2, 3), { type: 'video', id: 'video001', url: '', caption: 'Опыт' }, asked(3));
  const words = { question2: written('Какая'), question3: written('') };
  const { doc: sent, drafts } = split(doc, words);

  it('gives the server a page it takes, and the rest beside it', () => {
    expect(sent.title).toBe('Новый тест');
    expect(sent.blocks.map((block) => block.id)).toEqual(['cover001', 'question1']);
    expect(docProblems(sent, [row(1)], TEST)).toEqual([]);
    expect(drafts).toMatchObject({ title: '', parts: [{ id: 'heading1', after: 'cover001' }, { id: 'question2', after: 'question1', block: { points: 3, draft: { stem: 'Какая' } } }, { id: 'video001', after: 'question2' }, { id: 'question3', after: 'video001' }] });
  });
  it('is the same page when it is put together', () => {
    const back = joinWork(normalizeDoc(stored(sent)).doc, readDrafts(stored(draftsToStore(drafts))), new Set([row(1)]), () => undefined);
    expect(back.doc).toEqual({ ...doc, blocks: doc.blocks.map((block) => (block.id in words ? { ...block, item_id: `q:${block.id}` } : block)) });
    expect([...back.words]).toEqual(Object.entries(words));
  });
  it('puts a part whose neighbour is gone at the end, and one that is on the page already only once', () => {
    const { doc: now } = joinWork(page('', asked(1)), readDrafts({ v: 1, parts: [{ id: 'heading9', after: 'deleted1', block: { type: 'heading', text: '', size: 'm' } }, { id: 'question1', after: null, block: { type: 'question', draft: {} } }] }), new Set([row(1)]), () => undefined);
    expect(now.blocks.map((block) => block.id)).toEqual(['question1', 'heading9']);
  });
  it('takes the row that was made for a question before the page could be saved', () => {
    const { doc: now, words: left } = joinWork(page('Тест', asked(1)), drafts, new Set([row(1), row(7)]), (id) => (id === 'question2' ? row(7) : undefined));
    expect(now.blocks.find((block) => block.id === 'question2')).toMatchObject({ item_id: row(7), points: 3 });
    expect([...left.keys()]).toEqual(['question3']);
  });
  it('keeps the words after the test while they are not whole', () => {
    const results = { bands: [{ from: 0, to: 200, title: '', text: '', image: null }], cta: { label: 'Дальше', url: '' } };
    const cut = split({ ...page('Тест'), results });
    expect(docProblems(cut.doc, [], TEST)).toEqual([]);
    expect(joinWork(cut.doc, readDrafts(stored(cut.drafts)), new Set(), () => undefined).doc.results).toEqual(results);
  });
  it('knows a part the server would not take', () => {
    expect([heading('heading1', 'Часть 1'), heading('heading2', ' '), { type: 'image', id: 'image001', path: '', caption: '', width: 'wide' } as DocBlock].map((block) => wholeBlock(block as Parameters<typeof wholeBlock>[0], TEST))).toEqual([true, false, false]);
  });
});

describe('what is read is not taken on trust', () => {
  it.each([null, 7, 'x', [], {}, { v: 2, parts: [] }, { v: 1, parts: 'x', edits: [] }])('%j is no drafts', (raw) => {
    expect(readDrafts(raw)).toEqual({ v: 1, parts: [], edits: {} });
    expect(draftsToStore(readDrafts(raw))).toEqual({});
  });
  it('keeps what can be read of a spoiled question and drops what is no block', () => {
    const { parts, edits } = readDrafts({
      v: 1,
      parts: [
        { id: 'question1', block: { type: 'question', points: 1000, draft: { stem: 5, options: [{ text: 'а' }, null, { pictures: ['p', 3] }], correct: [0, 9, 'x'], kind: 'riddle' } } },
        { id: 'bad id', block: { type: 'heading' } }, { id: 'question2', block: { type: 'question' } }, { id: 'unknown1', block: { type: 'game' } }, null,
      ],
      edits: { [row(1)]: { base: 'x', draft: {} }, [row(2)]: { base: 3, draft: { stem: 'Цела' }, lines: [1, 'x'] } },
    });
    expect(parts).toMatchObject([{ id: 'question1', after: null, block: { points: 1, required: false, draft: { stem: '', options: [{ text: 'а', pictures: [] }, { text: '', pictures: ['p'] }], correct: [0] } } }]);
    expect(edits).toMatchObject({ [row(2)]: { base: 3, draft: { stem: 'Цела' }, lines: [1, null] } });
    expect(Object.keys(edits)).toHaveLength(1);
  });
  it('two readings are the same text, whatever order the keys come in', () => {
    const edit = (base: number) => ({ base, draft: written(`${base}`) });
    const one = readDrafts({ v: 1, parts: [], edits: { [row(1)]: edit(1), [row(2)]: edit(2) } });
    const other = readDrafts({ edits: { [row(2)]: edit(2), [row(1)]: edit(1) }, parts: [], v: 1 });
    expect(JSON.stringify(one)).toBe(JSON.stringify(other));
  });
});

describe('two pages made from one', () => {
  const base = page('Тест', asked(1), asked(2), asked(3));
  const ids = (doc: TestDoc) => doc.blocks.map((block) => block.id.replace('question', ''));
  it('has the new blocks of both, each behind its neighbour', () => {
    const mine = page('Тест', asked(1), asked(4), asked(2), asked(3));
    const theirs = page('Тест', asked(1), asked(2), asked(3), asked(5));
    expect(ids(mergePages(base, mine, theirs).doc)).toEqual(['1', '4', '2', '3', '5']);
  });
  it('keeps the order of the side that moved something', () => {
    const moved = page('Тест', asked(3), asked(1), asked(2));
    expect([ids(mergePages(base, moved, base).doc), ids(mergePages(base, base, moved).doc)]).toEqual([['3', '1', '2'], ['3', '1', '2']]);
  });
  it('lets a block go that one side took off, unless the other wrote in it', () => {
    const without = page('Тест', asked(1), asked(3));
    expect(ids(mergePages(base, base, without).doc)).toEqual(['1', '3']);
    expect(ids(mergePages(base, page('Тест', asked(1), asked(2, 5), asked(3)), without).doc)).toEqual(['1', '2', '3']);
  });
  it('asks only about a part both changed, each in its own way', () => {
    const named = (title: string) => ({ ...base, title });
    expect(mergePages(base, named('Мой'), base)).toMatchObject({ clash: false, doc: { title: 'Мой' } });
    expect(mergePages(base, base, named('Их'))).toMatchObject({ clash: false, doc: { title: 'Их' } });
    expect(mergePages(base, named('Один'), named('Один')).clash).toBe(false);
    expect(mergePages(base, named('Мой'), named('Их'))).toMatchObject({ clash: true, doc: { title: 'Мой' } });
    expect(mergePages(base, named('Мой'), named('Их'), { theirsWin: true })).toMatchObject({ clash: true, doc: { title: 'Их' } });
  });
  it('does not take its own lost save for another tab', () => {
    const sent = { ...base, title: 'Ки' };
    expect(mergePages(base, { ...base, title: 'Кислоты' }, sent, { sent })).toMatchObject({ clash: false, doc: { title: 'Кислоты' } });
  });
});

it('tells the earlier view everything that was written in the unfinished questions', () => {
  const pairs: SheetDraft = { ...blankDraft('match'), stem: 'Соедините', options: [{ text: 'HCl', pictures: [] }, { text: 'NaOH', pictures: [] }], rights: ['кислота', ''], explanation: 'По составу' };
  expect(unfinishedWords({ v: 1, parts: [{ id: 'question1', after: null, block: { type: 'question', draft: pairs } }, { id: 'question2', after: null, block: { type: 'question', draft: blankDraft('single') } }], edits: { [row(1)]: { base: 1, draft: written('Какая среда?') } } }))
    .toEqual(['Соедините\nHCl — кислота\nNaOH\nПо составу', 'Какая среда?']);
  expect(unfinishedWords(undefined)).toEqual([]);
});
