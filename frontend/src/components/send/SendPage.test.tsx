import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QuizListRow, QuizSettings } from '../../types/quiz';

const api = vi.hoisted(() => ({ listQuizzes: vi.fn(), createQuiz: vi.fn(), updateQuiz: vi.fn(), closeQuiz: vi.fn(), deleteQuiz: vi.fn() }));
vi.mock('../../api/quizzes', () => api);
vi.mock('../../lib/clipboard', () => ({ copyText: vi.fn(async () => true) }));

import { copyText } from '../../lib/clipboard';
import { createFakeSheet, type SheetExample } from '../studio/testkit/fakeSheet';
import { EXAMPLES } from '../studio/testkit/examples';
import SendPage from './SendPage';

/* «Отправить» over a sheet without a server, the calls of the links stubbed by a small list that answers as the database does. */

let rows: QuizListRow[] = [];
const row = (id: string, patch: Partial<QuizListRow> = {}): QuizListRow => ({
  id, container_id: 'test-1', code: `code${id}`, title: `Ссылка ${id}`, subject_ids: ['s'], item_count: 5, same_set: true, shuffle_items: false, shuffle_options: true,
  time_limit_s: null, opens_at: null, closes_at: null, closed_at: null, attempts: 1, grading: 'best', allow_back: true, pass_percent: null, review: 'answers',
  members_only: false, guests: true, cover_path: null, accent: 'blue', offer_practice: false, design: true, protection: 'off', protection_limit: 3, created_at: '', updated_at: '',
  state: 'open', started: false, people: 0, writing: 0, finished: 0, avg_percent: null, ...patch,
});
const plain = (node: Element | null | undefined) => (node?.textContent ?? '').replace(/\u00a0/g, ' ');
const one = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector);
const rest = () => act(async () => { await Promise.resolve(); await new Promise((done) => setTimeout(done, 0)); });
const press = async (selector: string) => {
  const target = one(selector);
  if (!target) throw new Error(`no ${selector}`);
  fireEvent.click(target);
  await rest();
};
const choose = (id: string, words: string | RegExp) => {
  const select = one<HTMLSelectElement>(`[data-set=${id}]`)!;
  const option = [...select.options].find((each) => (typeof words === 'string' ? plain(each) === words : words.test(plain(each))))!;
  fireEvent.change(select, { target: { value: option.value } });
};
const chosen = (id: string) => { const select = one<HTMLSelectElement>(`[data-set=${id}]`)!; return plain(select.options[select.selectedIndex]); };
const more = () => { const box = one<HTMLDetailsElement>('.sn-more')!; box.open = true; fireEvent(box, new Event('toggle')); };

const onGo = vi.fn();
const onWrite = vi.fn();
const Where = () => <output data-testid="where">{useLocation().search}</output>;
async function open(from: SheetExample = EXAMPLES.chemistry5(), search = '') {
  const data = createFakeSheet(from);
  render(<MemoryRouter initialEntries={[`/exams/c/test-1/send${search}`]}><SendPage data={data} onGo={onGo} onWrite={onWrite} /><Where /></MemoryRouter>);
  await rest();
  return data;
}

beforeEach(() => {
  rows = [];
  sessionStorage.clear();
  onGo.mockReset();
  onWrite.mockReset();
  for (const each of Object.values(api)) each.mockReset();
  api.listQuizzes.mockImplementation(async () => rows);
  api.createQuiz.mockImplementation(async (_id: string, settings: QuizSettings) => {
    const { time_limit_min, ...same } = settings;
    const made = row(`q${rows.length + 1}`, { ...same, time_limit_s: time_limit_min === null ? null : time_limit_min * 60 });
    rows = [made, ...rows];
    return made;
  });
  api.updateQuiz.mockImplementation(async (id: string, patch: Partial<QuizSettings>) => {
    rows = rows.map((each) => (each.id === id ? { ...each, ...patch } : each));
    return rows.find((each) => each.id === id);
  });
  api.closeQuiz.mockImplementation(async (id: string) => { rows = rows.map((each) => (each.id === id ? { ...each, state: 'closed' as const } : each)); return rows.find((each) => each.id === id); });
  api.deleteQuiz.mockImplementation(async (id: string) => { rows = rows.filter((each) => each.id !== id); });
});
afterEach(() => cleanup());

describe('a test that was not sent yet', () => {
  it('shows the settings at once; one press makes the link of the page as it is and opens it, ready to be copied', async () => {
    await open();
    expect([chosen('who'), chosen('time'), chosen('attempts'), chosen('review')]).toEqual(['Все, у кого есть ссылка', 'Не ограничено', 'Одна', 'Балл и верные ответы']);
    expect(chosen('closes')).toMatch(/^До .+, 7 дней$/);
    expect(plain(one('[data-get]'))).toBe('Получить ссылку');
    await press('[data-get]');
    const [id, settings] = api.createQuiz.mock.calls[0];
    expect(id).toBe('test-1');
    expect(settings).toMatchObject({ title: 'Кислоты и основания, 9 Б', design: true, guests: true, item_count: 5, attempts: 1 });
    expect(screen.getByTestId('where')).toHaveTextContent('?link=q1');
    expect(document.activeElement).toBe(one('[data-copy]'));
    await press('[data-copy]');
    expect(copyText).toHaveBeenCalledWith(`${window.location.origin}/k/codeq1`);
    expect(plain(one('[data-copy]'))).toBe('Ссылка скопирована');
    expect(one('[data-as-pupil]')).toHaveAttribute('href', '/k/codeq1');
  });
  it('warns that without signing in the answers can be seen early, and puts them off in one press', async () => {
    await open();
    expect(plain(one('.sn-rows'))).toContain('Без входа ученик может открыть тест в другом браузере');
    await press('[data-later]');
    expect(chosen('review')).toBe('Балл сразу, ответы после срока');
  });
  it('with nothing to send says what is missing and leads there', async () => {
    await open(EXAMPLES.begun());
    expect(one<HTMLButtonElement>('[data-get]')!.disabled).toBe(true);
    await press('[data-why]');
    expect(onGo).toHaveBeenCalledTimes(1);
    cleanup();
    await open(EXAMPLES.empty());
    await press('[data-why]');
    expect(onWrite).toHaveBeenCalledTimes(1);
  });
  it('has every setting of the older form under «Ещё настройки»', async () => {
    await open(EXAMPLES.chemistry10());
    more();
    expect([...document.querySelectorAll('.sn-more [data-set]')].map((each) => each.getAttribute('data-set'))).toEqual(['title', 'opens', 'look', 'count', 'options', 'back', 'pass', 'guard', 'practice']);
    choose('look', 'Простое');
    choose('attempts', 'Две');
    choose('guard', 'Строгая');
    choose('count', '5');
    expect([...document.querySelectorAll('.sn-more [data-set]')].map((each) => each.getAttribute('data-set'))).toEqual(['title', 'opens', 'look', 'accent', 'count', 'set', 'order', 'options', 'back', 'pass', 'grading', 'guard', 'leaves', 'practice']);
    expect(one('[data-cover]')).not.toBeNull();
  });
  it('no network: the link is not made, the choice stays', async () => {
    const data = await open();
    act(() => data.server.online(false));
    choose('time', '20 минут');
    act(() => data.setHead({ title: 'Кислоты' }, 'title'));
    await press('[data-get]');
    expect(api.createQuiz).not.toHaveBeenCalled();
    expect(plain(screen.getByRole('alert'))).toContain('Нет связи');
    expect(chosen('time')).toBe('20 минут');
  });
});

describe('a test with links', () => {
  it('two links, each of its own name, state and results; one is opened at a time', async () => {
    rows = [row('q2', { title: '9 Б', writing: 2, finished: 1, avg_percent: 64 }), row('q1', { title: '9 А', state: 'closed', finished: 24, avg_percent: 71 })];
    await open();
    const list = [...document.querySelectorAll('[data-link]')];
    expect(list.map((each) => plain(each.querySelector('h2 span')))).toEqual(['9 Б', '9 А']);
    expect(plain(list[0])).toContain('Пишут 2 · Сдал 1 · Средний результат 64 %');
    expect(list[0].querySelector('[data-link-act=results]')).toHaveAttribute('href', '/exams/c/test-1/quizzes/q2');
    fireEvent.click(within(list[1] as HTMLElement).getByRole('button', { name: /9 А/ }));
    await rest();
    expect(screen.getByTestId('where')).toHaveTextContent('?link=q1');
    const shut = one('[data-link=q1]')!;
    // A closed one hands out no address; its results and its settings stay.
    expect([shut.querySelector('[data-copy]'), shut.querySelector('[data-link-act=close]')]).toEqual([null, null]);
    expect(shut.querySelector('[data-link-act=results]')).toHaveAttribute('href', '/exams/c/test-1/quizzes/q1');
  });
  it('«Ещё одна ссылка» has its own settings and its own name, and leaves the first as it was', async () => {
    rows = [row('q1', { title: '9 А' })];
    const was = rows[0];
    await open();
    await press('[data-another]');
    expect(screen.getByTestId('where')).toHaveTextContent('?new=1');
    more();
    fireEvent.change(one('[data-set=title]')!, { target: { value: '9 Б' } });
    choose('time', '20 минут');
    await press('[data-get]');
    expect(api.createQuiz.mock.calls[0][1]).toMatchObject({ title: '9 Б', time_limit_min: 20 });
    expect(api.updateQuiz).not.toHaveBeenCalled();
    expect(rows).toHaveLength(2);
    expect(rows[1]).toBe(was);
  });
  it('one that was begun: what the server locks cannot be changed and it says why; the rest can', async () => {
    rows = [row('q1', { started: true, writing: 2, protection: 'strict' })];
    await open(EXAMPLES.chemistry5(), '?edit=q1');
    more();
    const off = [...document.querySelectorAll<HTMLSelectElement>('select[data-set]')].filter((each) => each.disabled).map((each) => each.dataset.set);
    expect(off).toEqual(['time', 'look', 'count', 'options', 'guard', 'leaves']);
    expect(plain(one('.sn-form'))).toContain('Тест по этой ссылке уже пишут.');
    choose('review', 'Только балл');
    await press('[data-get]');
    expect(api.updateQuiz.mock.calls).toEqual([['q1', { review: 'score' }]]);
    expect(screen.getByTestId('where')).toHaveTextContent('?link=q1');
  });
  it('closes and deletes only after a yes', async () => {
    rows = [row('q1', { writing: 3 })];
    await open();
    await press('[data-link-act=close]');
    expect(plain(one('[role=dialog]'))).toContain('Сейчас тест пишут 3 ученика.');
    expect(api.closeQuiz).not.toHaveBeenCalled();
    await press('[data-yes]');
    expect(api.closeQuiz).toHaveBeenCalledWith('q1');
    expect(plain(one('[data-link=q1] h2'))).toContain('Закрыта');
    await press('[data-link-act=remove]');
    await press('[data-yes]');
    expect(api.deleteQuiz).toHaveBeenCalledWith('q1');
    // None is left: the settings of a new one.
    expect(one('[data-get]')).not.toBeNull();
  });
  it('an address of a link that is gone says so; the list can be asked for again', async () => {
    rows = [row('q1')];
    await open(EXAMPLES.chemistry5(), '?link=gone');
    expect(plain(one('.sn-card'))).toContain('Этой ссылки уже нет.');
    cleanup();
    api.listQuizzes.mockRejectedValueOnce(new Error('offline'));
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Ещё раз' }));
    await rest();
    expect(one('[data-link=q1]')).not.toBeNull();
  });
});

describe('the game and the exam', () => {
  it('the game takes the time of a question with it', async () => {
    await open(EXAMPLES.chemistry5(), '?game=1');
    choose('seconds', '30 секунд');
    expect(one('[data-game-start]')).toHaveAttribute('href', '/live/new?c=test-1&time=30');
  });
  it('an exam has participants and is not a test, on every part of the page', async () => {
    const said: string[] = [];
    const read = () => said.push(plain(one('.sn')) + [...document.querySelectorAll('[aria-label]')].map((each) => each.getAttribute('aria-label')).join(' '));
    await open(EXAMPLES.exam());
    more();
    choose('look', 'Простое');
    choose('guard', 'Строгая');
    choose('practice', 'Да');
    read();
    cleanup();
    await open(EXAMPLES.exam(), '?game=1');
    read();
    cleanup();
    rows = [row('q1', { title: '1 группа', writing: 1, started: true })];
    await open(EXAMPLES.exam());
    read();
    await press('[data-link-act=close]');
    read();
    cleanup();
    await open(EXAMPLES.exam(), '?edit=q1');
    read();
    expect(said.join(' ').match(/.{0,30}(?<![а-яё])(?:тест|ученик)[а-яё]*.{0,20}/gi) ?? []).toEqual([]);
  });
});
