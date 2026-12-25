import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakePictures } from '../testkit/fakePictures';
import { createFakeSheet } from '../testkit/fakeSheet';
import { example, question } from '../testkit/examples';
import { newBlock } from '../../../lib/studio/doc';
import { Frame } from './Frame';
import { createPlace } from './place';

vi.mock('../../../api/materials', () => ({ listLectures: vi.fn(async () => []) }));
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
const budget = await vi.hoisted(async () => (await import('../testkit/commits')).watchCommits());

/**
 * The whole page at once, the way it stands on a teacher's screen: a letter costs the same with 30 questions and with a
 * test at its limit of 2,100 blocks, and nothing around the question is drawn for it.
 */
const pages = (n: number) => example('Весь курс', Array.from({ length: n }, (_, at) => (at > 0 && at % 200 === 0 ? { ...newBlock('page'), title: `Глава ${at / 200 + 1}` } : question('single', `Вопрос ${at + 1}`, { options: ['а', 'б', 'в', 'г'], correct: [at % 4] }))));
async function stand(n: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1366 });
  const data = createFakeSheet(pages(n), { pause: 0 });
  const place = createPlace(data);
  render(<MemoryRouter><Frame data={data} place={place} pictures={createFakePictures(data, 0)} userId="u1" go={vi.fn()} /></MemoryRouter>);
  await act(async () => undefined);
  const id = [...data.get().questions.keys()][1];
  act(() => place.goTo(id, 'stem'));
  const type = (value: string) => fireEvent.change(document.querySelector('[data-open] [data-f="stem"]')!, { target: { value } });
  return { data, place, type };
}

/** jsdom lays nothing out: the sheet draws its first questions, as it does before the first look at the window. */
beforeEach(() => { vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} }); localStorage.clear(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe.each([30, 2100])('the page of a test of %i blocks', (n) => {
  it('a letter: one commit, the question and its line in the contents, nothing of the bars', async () => {
    const s = await stand(n);
    s.type('Вопрос 2 а');
    const commits = await budget.counted(() => { s.type('Вопрос 2 аб'); });
    expect(commits).toHaveLength(1);
    expect(commits[0].length, commits[0].join(', ')).toBeLessThanOrEqual(18);
    for (const name of ['TopBar', 'Slot', 'Contents', 'Page', 'Frame']) expect(commits[0]).not.toContain(name);
  });
  it('a save draws the line of the bar, not the bar and not the sheet', async () => {
    const s = await stand(n);
    s.type('Другой вопрос');
    const commits = await budget.counted(async () => { await s.data.save(); });
    for (const name of ['TopBar', 'Slot', 'Page', 'Frame']) expect(commits.flat()).not.toContain(name);
  });
  it('no more than 40 lines of the contents are in the page', async () => {
    await stand(n);
    expect(document.querySelectorAll('[data-toc]').length).toBeLessThanOrEqual(40);
  });
});
