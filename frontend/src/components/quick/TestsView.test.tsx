import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ listQuizzes: vi.fn(), deleteContainer: vi.fn(), fetchUnfinished: vi.fn(), confirm: vi.fn(), alert: vi.fn() }));
vi.mock('../../api/quizzes', () => ({ listQuizzes: api.listQuizzes }));
vi.mock('../../api/containers', async (original) => ({ ...(await original<object>()), deleteContainer: api.deleteContainer, fetchUnfinished: api.fetchUnfinished }));
vi.mock('../../contexts/ConfirmContext', () => ({ useConfirm: () => ({ confirm: api.confirm, alert: api.alert }) }));
vi.mock('../../lib/containers/bankCache', () => ({ forgetBank: vi.fn(async () => undefined) }));

import TestsView, { CARD_LINKS, NewTestButton, ViewSwitch } from './TestsView';
import { TESTS_VIEW } from './copyQuick';
import { TESTS } from '../send/copySend';
import { TEST_HOME } from '../test/copyTest';
import type { OverviewContainer } from '../../types/container';
import type { QuizListRow } from '../../types/quiz';

/* «Тесты» on «Экзамены» (konstr/DESIGN.md §2, decision 12): a card of a test, its links, its «⋯». */

function test(id: string, title: string, items: number, keyed = items): OverviewContainer {
  return {
    id, title, kind: 'test', exam_date: null, created_at: '2026-10-14T10:00:00Z', role: 'owner', items, items_updated_at: null,
    subjects: items > 0 ? [{ keyed, no_key: items - keyed }] : [], answers_today: 0, settings: null,
  } as OverviewContainer;
}

function quiz(id: string, patch: Partial<QuizListRow> = {}): QuizListRow {
  return {
    id, container_id: 'c-1', code: 'k7m2p9q4r8st', title: `Контрольная ${id}`, subject_ids: [], item_count: 12, same_set: true,
    shuffle_items: false, shuffle_options: true, time_limit_s: null, opens_at: null, closes_at: null, closed_at: null, attempts: 1,
    grading: 'best', allow_back: true, pass_percent: null, review: 'mistakes_then_answers', members_only: false, guests: true,
    cover_path: null, accent: 'blue', offer_practice: false, created_at: '', updated_at: '', state: 'open', started: true,
    people: 20, writing: 3, finished: 17, avg_percent: 71, ...patch,
  };
}

const removed = vi.fn();
const Where = () => { const { pathname, search } = useLocation(); return <output data-testid="where">{pathname + search}</output>; };
function renderView(tests: OverviewContainer[]) {
  return render(
    <MemoryRouter initialEntries={['/exams']}>
      <Routes>
        <Route path="*" element={<><TestsView tests={tests} onRemoved={removed} /><Where /></>} />
      </Routes>
    </MemoryRouter>,
  );
}
const plain = (node: Element | null) => (node?.textContent ?? '').replace(/\u00a0/g, ' ');
const cardOf = async (title: string) => (await screen.findByRole('link', { name: title })).closest('li')!;
const openMenu = (card: HTMLElement) => fireEvent.click(within(card).getByRole('button', { name: /^Ещё: / }));
const item = (key: string) => document.querySelector<HTMLButtonElement>(`[role=menu] [data-key="${key}"]`)!;

beforeEach(() => {
  for (const one of Object.values(api)) one.mockReset();
  removed.mockReset();
  api.fetchUnfinished.mockResolvedValue(new Map());
});
afterEach(() => cleanup());

describe('a card of a test', () => {
  it('has the two latest links, each with its state, its counts, its results and itself; the rest on the test’s page', async () => {
    api.listQuizzes.mockResolvedValue([quiz('q-1'), quiz('q-2', { state: 'closed', writing: 0, finished: 24 }), quiz('q-3')]);
    // Three have no key, one of them an essay.
    api.fetchUnfinished.mockResolvedValue(new Map([['c-1', 2]]));
    renderView([test('c-1', 'Кислоты и основания', 12, 9), test('c-5', 'Все готовы', 4)]);
    const card = await cardOf('Кислоты и основания');
    await within(card).findByRole('list');
    const rows = [...card.querySelectorAll('[data-link]')];
    expect(rows).toHaveLength(CARD_LINKS);
    expect(plain(rows[0])).toContain('Открыта без срока · Пишут 3 · Сдали 17 · Средний результат 71 %');
    expect(plain(rows[1])).toContain('Закрыта · Сдали 24');
    expect([...rows[0].querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['/exams/c/c-1/quizzes/q-1', '/exams/c/c-1/send?link=q-1']);
    expect(within(card).getByRole('link', { name: /^Ещё 1/ })).toHaveAttribute('href', '/exams/c/c-1');
    expect(plain(card)).toContain('12 вопросов');
    expect(plain(card)).toContain('Дописать: 2');
    expect(api.fetchUnfinished).toHaveBeenCalledWith(['c-1']);
    expect(within(card).getByRole('link', { name: 'Изменить: Кислоты и основания' })).toHaveAttribute('href', '/exams/c/c-1/studio');
    expect(within(card).getByRole('link', { name: 'Ещё одна ссылка' })).toHaveAttribute('href', '/exams/c/c-1/send?new=1');
  });

  it('not sent yet: says so and offers «Отправить ученикам»; a link nobody opened has no results', async () => {
    api.listQuizzes.mockImplementation(async (id: string) => (id === 'c-2' ? [] : [quiz('q-9', { writing: 0, finished: 0, avg_percent: null })]));
    renderView([test('c-2', 'Входной тест', 8), test('c-1', 'Кислоты', 5)]);
    const fresh = await cardOf('Входной тест');
    expect(await within(fresh).findByText(/Ещё не отправлен/)).toBeInTheDocument();
    expect(within(fresh).getByRole('link', { name: 'Отправить ученикам' })).toHaveAttribute('href', '/exams/c/c-2/send');
    const quiet = (await cardOf('Кислоты')).querySelector('[data-link]')!;
    expect([...quiet.querySelectorAll('a')].map(plain)).toEqual([TESTS.link]);
  });

  it('a read that failed offers it again', async () => {
    api.listQuizzes.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([quiz('q-1')]);
    renderView([test('c-1', 'Кислоты и основания', 12)]);
    fireEvent.click(await screen.findByRole('button', { name: 'Ещё раз' }));
    expect(await screen.findByRole('link', { name: TESTS.link })).toBeInTheDocument();
  });
});

describe('«⋯» of a card', () => {
  it('leads to the game and to the test’s page; with no key the game says what it needs', async () => {
    api.listQuizzes.mockResolvedValue([]);
    renderView([test('c-1', 'Кислоты', 12), test('c-3', 'Без ключей', 6, 0), test('c-4', 'Пустой', 0)]);
    openMenu(await cardOf('Без ключей'));
    expect(item('game')).toBeDisabled();
    expect(plain(item('game'))).toContain(TEST_HOME.sendWhyKey);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    openMenu(await cardOf('Пустой'));
    expect(plain(item('game'))).toContain(TEST_HOME.sendWhyEmpty);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    openMenu(await cardOf('Кислоты'));
    await act(async () => { fireEvent.click(item('game')); });
    expect(screen.getByTestId('where')).toHaveTextContent('/live/new?c=c-1');
    openMenu(await cardOf('Кислоты'));
    await act(async () => { fireEvent.click(item('page')); });
    expect(screen.getByTestId('where')).toHaveTextContent('/exams/c/c-1');
  });

  it('deletes only after a yes, and says it is done', async () => {
    api.listQuizzes.mockResolvedValue([]);
    api.confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    api.deleteContainer.mockResolvedValue(undefined);
    renderView([test('c-1', 'Кислоты', 12)]);
    openMenu(await cardOf('Кислоты'));
    await act(async () => { fireEvent.click(item('remove')); });
    expect(api.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: TESTS.removeAsk('Кислоты'), message: TESTS.removeText }));
    expect(api.deleteContainer).not.toHaveBeenCalled();
    openMenu(await cardOf('Кислоты'));
    await act(async () => { fireEvent.click(item('remove')); });
    await vi.waitFor(() => expect(removed).toHaveBeenCalledWith('c-1'));
    expect(screen.getByText('Тест удалён.')).toHaveAttribute('role', 'status');
  });

  it('a test people study as a group is not deleted: it says who is first', async () => {
    api.listQuizzes.mockResolvedValue([]);
    api.confirm.mockResolvedValue(true);
    api.deleteContainer.mockRejectedValue(Object.assign(new Error('members'), { code: 'MC009' }));
    renderView([test('c-1', 'Кислоты', 12)]);
    openMenu(await cardOf('Кислоты'));
    await act(async () => { fireEvent.click(item('remove')); });
    await vi.waitFor(() => expect(api.alert).toHaveBeenCalledWith(expect.objectContaining({ message: TESTS_VIEW.membersFirst })));
    expect(removed).not.toHaveBeenCalled();
  });
});

describe('the list, its door and its switch', () => {
  it('no test yet: one line, nothing is read; «?» opens the «Тесты» chapter', () => {
    renderView([]);
    expect(screen.getByText(TESTS_VIEW.empty)).toBeInTheDocument();
    expect(api.listQuizzes).not.toHaveBeenCalled();
    expect(document.querySelector('[data-guide-chapter="tests"]')).not.toBeNull();
  });

  it('one door to a new test: an empty sheet', () => {
    render(<MemoryRouter><NewTestButton /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Новый тест' })).toHaveAttribute('href', '/tests/new');
  });

  it('the switch says which list is shown and the counts', () => {
    const onChange = vi.fn();
    render(<ViewSwitch view="exams" exams={3} tests={2} onChange={onChange} />);
    expect(screen.getByRole('button', { name: 'Экзамены 3' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Тесты 2' }));
    expect(onChange).toHaveBeenCalledWith('tests');
    cleanup();
    render(<ViewSwitch view="tests" exams={null} tests={0} onChange={onChange} />);
    expect(screen.getByRole('button', { name: 'Экзамены' })).toHaveAttribute('aria-pressed', 'false');
  });
});
