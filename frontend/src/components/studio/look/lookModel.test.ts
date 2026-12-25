import { describe, expect, it } from 'vitest';
import { READY_THEMES } from '../../../lib/studio/templates';
import type { ResultBand } from '../../../types/testDoc';
import { questionNumbers, visibleBlocks } from '../docRun';
import { example, EXAMPLES, question } from '../testkit/examples';
import { createFakeSheet } from '../testkit/fakeSheet';
import { addBand, bandOrder, ctaWhole, dropBand, finishedResults, hexOf, LIVE_QUESTIONS, livePage, moveBorder, resultAt, sampleAnswer, shortened, stepOf, withAccent, withOwnAccent, withSample, withScheme } from './lookModel';

const band = (from: number, to: number, title = 'Слова'): ResultBand => ({ from, to, title, text: '', image: null });
const edges = (bands: readonly ResultBand[] | null) => bands?.map(({ from, to }) => [from, to]);
const live = (made = EXAMPLES.chemistry10()) => livePage(createFakeSheet(made).seen());

describe('the colour', () => {
  const [calm, bright] = READY_THEMES.map((ready) => ready.theme);

  it('reads a colour code as people write it', () => {
    expect(['#ABC', 'aabbcc', ' #AaBbCc ', '#abcd', 'синий'].map(hexOf)).toEqual(['#aabbcc', '#aabbcc', '#aabbcc', null, null]);
  });
  it('takes a soft background along and leaves the others', () => {
    expect(withAccent(bright, 'green').background).toEqual({ kind: 'soft', tone: 'green' });
    expect(withAccent(calm, 'green').background).toEqual(calm.background);
  });
  it('darkens an own colour until white words are read on it', () => {
    expect(withOwnAccent(calm, '#ffee00').accent).not.toEqual({ custom: '#ffee00' });
    expect(withOwnAccent(calm, '#123456').accent).toEqual({ custom: '#123456' });
  });
});

describe('the messages after the test', () => {
  it('starts with one for everybody and halves the last one after it', () => {
    const one = addBand([]);
    expect(edges(one)).toEqual([[0, 100]]);
    expect(edges(addBand(one!))).toEqual([[0, 49], [50, 100]]);
  });
  it('fills the end of the scale first when it is free', () => {
    expect(edges(addBand([band(0, 60)]))).toEqual([[0, 60], [61, 100]]);
  });
  it('has no seventh, and none where the last one is a single percent', () => {
    let bands: ResultBand[] = [];
    for (let next = addBand(bands); next; next = addBand(bands)) bands = next;
    expect(bands).toHaveLength(6);
    expect(addBand([band(0, 99), band(100, 100)])).toBeNull();
  });
  it('moves a border together with the message before it', () => {
    expect(edges(moveBorder([band(0, 49), band(50, 100)], 1, 70))).toEqual([[0, 69], [70, 100]]);
    // In the order of the page, not of the percents.
    expect(edges(moveBorder([band(50, 100), band(0, 49)], 0, 70))).toEqual([[70, 100], [0, 69]]);
  });
  it('leaves every message at least one percent', () => {
    expect(edges(moveBorder([band(0, 49), band(50, 80), band(81, 100)], 1, 0))).toEqual([[0, 0], [1, 80], [81, 100]]);
    expect(edges(moveBorder([band(0, 49), band(50, 80), band(81, 100)], 1, 999))).toEqual([[0, 79], [80, 80], [81, 100]]);
  });
  it('keeps the gap an older test has', () => {
    expect(edges(moveBorder([band(0, 20), band(50, 100)], 1, 60))).toEqual([[0, 20], [60, 100]]);
    expect(edges(moveBorder([band(0, 20), band(50, 100)], 1, 10))).toEqual([[0, 9], [10, 100]]);
  });
  it('gives the percents of a message taken away to its neighbour', () => {
    const three = [band(0, 49), band(50, 80), band(81, 100)];
    expect(edges(dropBand(three, 1))).toEqual([[0, 80], [81, 100]]);
    expect(edges(dropBand(three, 0))).toEqual([[0, 80], [81, 100]]);
    expect(dropBand([band(0, 100)], 0)).toEqual([]);
  });
  it('stands in the order of the percents', () => {
    expect(bandOrder([band(50, 100), band(0, 49)])).toEqual([1, 0]);
  });
  it('adds the beginning of an address only where one is meant', () => {
    expect(['meldy.ru/x', ' example.org ', 'https://a.ru', 'htt', 'моя ссылка', 'mailto:a@b.ru'].map(withScheme)).toEqual(['https://meldy.ru/x', 'https://example.org', 'https://a.ru', 'htt', 'моя ссылка', 'mailto:a@b.ru']);
  });
  it('shows a pupil only what is finished', () => {
    const { doc } = live();
    const shown = finishedResults({ ...doc, results: { bands: [band(0, 49, ' '), band(50, 100)], cta: { label: 'К материалам', url: 'htt' } } });
    expect(edges(shown.results.bands)).toEqual([[50, 100]]);
    expect(shown.results.cta).toBeNull();
    expect(ctaWhole({ label: 'К материалам', url: 'https://meldy.ru' })).toBe(true);
    expect(finishedResults(doc)).toBe(doc);
  });
  it('says the percent the points really make', () => {
    const { doc, items } = live(EXAMPLES.chemistry5());
    const result = resultAt({ ...doc, results: { bands: [band(0, 74, 'Ниже'), band(75, 100, 'Выше')], cta: null } }, items, 80);
    expect(result.percent).toBe(Math.round((100 * result.score) / result.max));
    expect(result.band?.title).toBe('Выше');
  });
});

describe('the live page', () => {
  it('opens on the step of the question in every layout, or on the one before an unfinished question', () => {
    const page = live();
    const order = page.doc.blocks.map((block) => block.id);
    const at = (layout: 'one_by_one' | 'one_page', id: string | null) => stepOf({ ...page, doc: { ...page.doc, layout } }, id, order);
    expect(at('one_by_one', 'q6')).toBe(5);
    expect(at('one_page', 'q6')).toBe(0);
    expect(at('one_by_one', null)).toBe(0);
    const without = { ...page, items: new Map([...page.items].filter(([, item]) => item !== [...page.items.values()][5])) };
    expect(stepOf({ ...without, doc: { ...without.doc, layout: 'one_by_one' } }, 'q6', order)).toBe(4);
  });
  it('draws only the beginning of a long page, with every number as it was', () => {
    const page = live(EXAMPLES.big());
    const long = { ...page, doc: { ...page.doc, layout: 'pages' as const } };
    const cut = shortened(long, 1);
    const numbers = questionNumbers(visibleBlocks(cut.doc, cut.items));
    const all = questionNumbers(visibleBlocks(long.doc, long.items));
    const first = long.doc.blocks.findIndex((block) => block.type === 'page');
    const second = long.doc.blocks.slice(first).filter((block) => block.type === 'question').slice(0, LIVE_QUESTIONS);
    expect(second.every((block) => numbers.get(block.id) === all.get(block.id))).toBe(true);
    expect(cut.doc.blocks.length).toBeLessThan(long.doc.blocks.length);
    const short = live();
    expect(shortened(short, 0)).toBe(short);
  });
  it('has something to try a colour on in an empty test', () => {
    const empty = live(EXAMPLES.empty());
    expect(withSample(empty).items.size).toBe(1);
    expect(sampleAnswer(withSample(empty))).toEqual({ sample: { chosen: [0] } });
    const words = live(example('Проверка', [question('short', 'Как называется реакция?', { forms: ['нейтрализация'] })]));
    expect(withSample(words)).toBe(words);
    expect(sampleAnswer(words)).toEqual({});
  });
});
