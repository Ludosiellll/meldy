import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Analytics, { ledgerFoot, ledgerFootParts, mappingDateText, splitExams, SETTLE_WAIT } from './Analytics';
import { danglingControls } from '../test/a11y';
import { PHONE_QUERY } from '../lib/usePhone';
import { ContainerApiError } from '../api/containers';

const db = vi.hoisted(() => {
  const state = {
    tables: {} as Record<string, Array<() => { data?: unknown; error?: unknown }>>,
    queries: [] as Array<{ table: string; calls: Array<[string, unknown[]]> }>,
    fetchMaterialEvents: vi.fn(),
    fetchQuestionEvents: vi.fn(),
    syncFlashcards: vi.fn(),
  };
  const from = (table: string) => {
    const entry = { table, calls: [] as Array<[string, unknown[]]> };
    state.queries.push(entry);
    const handlers = state.tables[table] ?? [];
    // Each query of a table takes the next scripted answer; the last one repeats.
    const answer = handlers.length > 1 ? handlers.shift()! : handlers[0];
    const builder: Record<string, unknown> = {};
    for (const method of ['select', 'eq', 'gte', 'in', 'order', 'limit', 'range']) {
      builder[method] = (...args: unknown[]) => {
        entry.calls.push([method, args]);
        return builder;
      };
    }
    builder.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
      Promise.resolve({ data: [], error: null, ...(answer?.() ?? {}) }).then(resolve, reject);
    return builder;
  };
  return Object.assign(state, { from });
});

vi.mock('../lib/supabase', () => ({ supabase: { from: (table: string) => db.from(table) } }));
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
vi.mock('../api/learning', () => ({
  fetchMaterialEvents: (...args: unknown[]) => db.fetchMaterialEvents(...args),
  fetchQuestionEvents: (...args: unknown[]) => db.fetchQuestionEvents(...args),
}));
vi.mock('../api/flashcards', () => ({ syncFlashcards: (...args: unknown[]) => db.syncFlashcards(...args) }));
// Answers to the questions of an exam's file per day (test_answer_days, as «Профиль» reads them): none unless a test gives some.
const answerDays = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('../api/containers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/containers')>()),
  fetchAnswerDays: (...args: unknown[]) => answerDays.fetch(...args),
}));
// The exam containers of the account (package D1's hook): none unless a test gives some.
const layer = vi.hoisted(() => ({ containers: [] as Array<{ id: string; title: string } & Record<string, unknown>> }));
vi.mock('../lib/containers/hooks', () => ({
  useContainersOverview: () => ({
    data: { v: 1, day: '2026-10-03', containers: layer.containers.map((c) => ({ exam_date: null, created_at: '', role: 'owner', items: 240, items_updated_at: null, subjects: [], answers_today: 0, settings: null, ...c })), attached_exam_ids: [] },
    loading: false,
    offline: false,
    unavailable: false,
    error: null,
    reload: () => undefined,
  }),
}));

const cardsOf = (n: number) => ({ flashcards: Array.from({ length: n }, (_, i) => ({ question: `Вопрос ${i + 1}?`, answer: `Ответ ${i + 1}` })) });
const quizOf = (n: number) => Array.from({ length: n }, (_, i) => ({ question: `Тест ${i + 1}` }));

const materials = [
  { id: 'm1', title: 'Энтропия', subject: 'Физика', created_at: '2026-10-01T10:00:00Z', text_only: null, flashcards_json: cardsOf(6), quiz: quizOf(5) },
  { id: 'm2', title: 'Новая лекция', subject: '', created_at: '2026-10-02T10:00:00Z', text_only: null, flashcards_json: cardsOf(2), quiz: quizOf(2) },
  { id: 'm3', title: 'Лекция текстом', subject: '', created_at: '2026-09-30T10:00:00Z', text_only: true, flashcards_json: { flashcards: [] }, quiz: null },
  { id: 'm4', title: 'Инфляция', subject: '', created_at: '2026-09-29T10:00:00Z', text_only: null, flashcards_json: cardsOf(2), quiz: quizOf(2) },
];

// Now is 3 October 2026, 12:00 local: three cards of «Энтропия» are consolidated, two are learning
// (one forgotten after a success), one is new and due; «Инфляция» is all consolidated; «Новая
// лекция» has cards that never reached review.
const local = (day: number, hour: number) => new Date(2026, 9, day, hour, 0, 0).toISOString();
const demoCards = [
  ...[0, 1, 2].map((i) => ({ id: `c${i}`, material_id: 'm1', repetitions: 2, next_review: local(9, 9), last_reviewed_at: local(2, 9) })),
  { id: 'c3', material_id: 'm1', repetitions: 1, next_review: local(4, 9), last_reviewed_at: local(3, 9) },
  { id: 'c4', material_id: 'm1', repetitions: 0, next_review: local(4, 9), last_reviewed_at: local(3, 9) },
  { id: 'c5', material_id: 'm1', repetitions: 0, next_review: local(1, 9), last_reviewed_at: null },
  { id: 'c6', material_id: 'm4', repetitions: 3, next_review: local(20, 9), last_reviewed_at: local(1, 9) },
  { id: 'c7', material_id: 'm4', repetitions: 3, next_review: local(20, 9), last_reviewed_at: local(1, 9) },
];

function event(kind: string, day: string, correct: boolean | null, material: string | null, id: string, extra: Record<string, unknown> = {}) {
  return { id, created_at: `${day}T10:00:00Z`, local_date: day, material_id: material, kind, item_key: `${kind}:${id}`, correct, score: correct ? 1 : 0, confidence: null, source_ids: [], session_id: null, payload: {}, ...extra };
}

function quizEvent(session: string, index: number, correct: boolean, day: string, retake: boolean) {
  return { ...event('quiz_answer', day, correct, 'm1', `${session}-${index}`), item_key: `quiz:m1:${index}`, session_id: session, payload: { v: 1, index, retake } };
}

const demoQuiz = [
  ...[true, true, true, true, false].map((ok, i) => quizEvent('s1', i, ok, '2026-10-02', false)),
  ...[true, true, true, true, true].map((ok, i) => quizEvent('s2', i, ok, '2026-10-03', true)),
];

// Twelve card answers to «Энтропия» on 3 October, the first day of the journal, six recalled: 50 %.
const demoJournal = Array.from({ length: 12 }, (_, i) => event('card_review', '2026-10-03', i % 2 === 0, 'm1', `r${i}`));

function examAnswer(hash: string, day: string, correct: boolean, id: string, createdAt = `${day}T12:00:00Z`) {
  return {
    id, created_at: createdAt, local_date: day, material_id: null, kind: 'exam_answer', item_key: `q:${hash}`,
    correct, score: correct ? 0.8 : 0.3, confidence: null, source_ids: [], session_id: `session-${id}`, payload: { grade: correct ? 4 : 2 },
  };
}

function setTable(table: string, ...answers: Array<() => { data?: unknown; error?: unknown }>) {
  db.tables[table] = answers;
}

function setJournal(journal: unknown[], quiz: unknown[] = demoQuiz) {
  db.fetchMaterialEvents.mockReset().mockImplementation(async ({ kinds }: { kinds: string[] }) => (kinds.includes('quiz_answer') ? quiz : journal));
}

function args(table: string, method: string): unknown[][] {
  return db.queries
    .filter((query) => query.table === table)
    .flatMap((query) => query.calls.filter(([name]) => name === method).map(([, a]) => a));
}

function renderProgress(url = '/analytics') {
  return render(<MemoryRouter initialEntries={[url]}><Analytics /></MemoryRouter>);
}

const plain = (s: string | null | undefined) => (s ?? '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();

beforeEach(() => {
  layer.containers = [];
  db.queries.length = 0;
  for (const table of Object.keys(db.tables)) delete db.tables[table];
  setTable('materials', () => ({ data: materials }));
  setTable('flashcard_progress', () => ({ data: demoCards }));
  setTable('study_sessions', () => ({ data: [] }));
  setTable('exam_sessions', () => ({ data: [] }));
  setTable('mistake_diary', () => ({ data: [] }));
  setTable('exams', () => ({ data: [] }));
  setTable('exam_questions', () => ({ data: [] }));
  setJournal(demoJournal);
  answerDays.fetch.mockReset().mockResolvedValue([]);
  db.fetchQuestionEvents.mockReset().mockResolvedValue([]);
  db.syncFlashcards.mockReset().mockResolvedValue({ inserted: 2, skipped: 0 });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  // The demo data is dated 1–3 October 2026; only Date is faked, so timers and waitFor stay real.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 9, 3, 12, 0, 0));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function todayKey() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
}

/** The row of a lecture in «Лекции». */
async function lectureRow(title: string) {
  const list = (await screen.findByRole('heading', { name: 'Лекции' })).closest('section') as HTMLElement;
  return within(list).getByRole('link', { name: title }).closest('li') as HTMLElement;
}

function tile(name: string) {
  return screen.getByRole('heading', { name }).closest('article') as HTMLElement;
}

describe('Progress page', () => {
  it('answers three questions first, then the gaps, exams, lectures and days; no tabs, no spinner', async () => {
    const { container } = renderProgress();
    expect(await screen.findByRole('heading', { name: 'Что подтянуть' })).toBeInTheDocument();
    expect(container.querySelector('[role="tablist"], .animate-spin')).toBeNull();
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
      'Карточки',
      'Вспомнили с 3 октября',
      'Повторения на неделю',
      'Что подтянуть',
      'Экзамены',
      'Лекции',
      'Занятия по дням',
    ]);
    // «Оценки из зачётки» left the site (owner, 06.11): no way to it from «Прогресс».
    expect(screen.queryByRole('link', { name: 'Оценки из зачётки' })).toBeNull();
  });

  it('opens the knowledge map from one row that says what the map shows', async () => {
    renderProgress();
    await screen.findByRole('heading', { level: 2, name: 'Лекции' });
    expect(screen.getByRole('link', { name: /^Карта знаний:\s*ваши лекции, общие для них понятия и вопросы экзамена$/ })).toHaveAttribute('href', '/knowledge-map');
  });

  it('calls the lectures section by the menu’s word: «Все лекции», not «Библиотека»', async () => {
    renderProgress();
    const section = (await screen.findByRole('heading', { level: 2, name: 'Лекции' })).closest('section') as HTMLElement;
    expect(within(section).getByRole('link', { name: 'Все лекции' })).toHaveAttribute('href', '/library');
    expect(screen.queryByText('Библиотека')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/разметк/i);
  });

  it('says what happened in the last 7 days under the title', async () => {
    setTable('study_sessions', () => ({ data: [{ date: todayKey(), cards_reviewed: 6 }] }));
    renderProgress();
    expect(await screen.findByText('За 7 дней: 6 ответов на карточки и 2 самопроверки.')).toBeInTheDocument();
  });

  it('names the day of the last study when the week was empty', async () => {
    setTable('study_sessions', () => ({ data: [{ date: '2026-09-20', cards_reviewed: 4 }] }));
    setJournal([], []);
    renderProgress();
    expect(await screen.findByText('За 7 дней занятий не было. Последнее занятие было 20 сентября.')).toBeInTheDocument();
  });

  it('shows the cards by state: consolidated, learning, new', async () => {
    renderProgress();
    await screen.findByRole('heading', { name: 'Что подтянуть' });
    const cards = tile('Карточки');
    expect(plain(cards.querySelector('.pg-big')?.textContent)).toBe('5 из 8');
    expect(within(cards).getByText('закреплены')).toBeInTheDocument();
    expect(Array.from(cards.querySelectorAll('.pg-keys li')).map((li) => plain(li.textContent))).toEqual(['закреплены 5', 'учатся 2', 'новые 1']);
  });

  it('shows the share of recalled card answers only from ten answers', async () => {
    renderProgress();
    await screen.findByRole('heading', { name: 'Что подтянуть' });
    const memory = tile('Вспомнили с 3 октября');
    expect(plain(memory.querySelector('.pg-big')?.textContent)).toBe('50 %');
    expect(within(memory).getByText('6 из 12 ответов на карточки')).toBeInTheDocument();
    expect(Array.from(memory.querySelectorAll('.pg-keys li')).map((li) => plain(li.textContent))).toEqual(['вспомнили 6', 'не вспомнили 6']);
    cleanup();

    setJournal(demoJournal.slice(0, 4));
    renderProgress();
    await screen.findByRole('heading', { name: 'Что подтянуть' });
    const few = tile('Вспомнили с 3 октября');
    expect(few.querySelector('.pg-big, .pg-state')).toBeNull();
    expect(within(few).getByText('Пока 4 ответа на карточки. Долю покажем после 10, осталось 6.')).toBeInTheDocument();
    cleanup();

    setJournal([]);
    renderProgress();
    await screen.findByRole('heading', { name: 'Что подтянуть' });
    const none = tile('Вспомнили с 3 октября');
    expect(within(none).getByText('Ответов на карточки с 3 октября пока нет.')).toBeInTheDocument();
    expect(none.textContent).not.toMatch(/\b0\b/);
  });

  it('counts recall from the first day of the journal, then over 30 days', async () => {
    // Answers of 2 October predate the journal and cannot exist; the tile starts on 3 October.
    setJournal([event('card_review', '2026-10-02', true, 'm1', 'old'), ...demoJournal]);
    renderProgress();
    await screen.findByRole('heading', { name: 'Что подтянуть' });
    expect(within(tile('Вспомнили с 3 октября')).getByText('6 из 12 ответов на карточки')).toBeInTheDocument();
    cleanup();

    vi.setSystemTime(new Date(2026, 10, 10, 12, 0, 0));
    setJournal(Array.from({ length: 10 }, (_, i) => event('card_review', i < 5 ? '2026-10-12' : '2026-11-10', i < 9, 'm1', `n${i}`)));
    renderProgress();
    await screen.findByRole('heading', { name: 'Что подтянуть' });
    const memory = tile('Вспомнили за 30 дней');
    expect(plain(memory.querySelector('.pg-big')?.textContent)).toBe('90 %');
    expect(within(memory).getByText('9 из 10 ответов на карточки')).toBeInTheDocument();
  });

  it('shows the reviews of the coming week by the cards’ schedule and sends to review', async () => {
    renderProgress();
    await screen.findByRole('heading', { name: 'Что подтянуть' });
    const ahead = tile('Повторения на неделю');
    expect(plain(ahead.querySelector('.pg-big')?.textContent)).toBe('1');
    expect(within(ahead).getByText('карточка ждёт сейчас')).toBeInTheDocument();
    expect(Array.from(ahead.querySelectorAll('.pg-mini-val')).map((v) => v.textContent)).toEqual(['1', '2', '3']);
    expect(within(ahead).getByText('Завтра 2 карточки, всего на неделю 6.')).toBeInTheDocument();
    // «Повторить» is for mistakes (copy audit of 06.11): the button opens the cards.
    expect(within(ahead).getByRole('link', { name: 'К карточкам' })).toHaveAttribute('href', '/review');
    // With cards waiting, this tile comes first on a phone (LIB-25).
    expect(ahead).toHaveAttribute('data-lead');
  });

  it('says which due cards wait now and which come later today (decision 4)', async () => {
    setTable('flashcard_progress', () => ({ data: [...demoCards, { id: 'l1', material_id: 'm1', repetitions: 1, next_review: local(3, 18), last_reviewed_at: local(2, 9) }] }));
    renderProgress();
    await screen.findByRole('heading', { name: 'Что подтянуть' });
    const ahead = tile('Повторения на неделю');
    expect(plain(ahead.querySelector('.pg-big')?.textContent)).toBe('1');
    expect(within(ahead).getByText('карточка ждёт сейчас')).toBeInTheDocument();
    expect(within(ahead).getByText('ещё 1 — позже сегодня')).toBeInTheDocument();
    // The bar of today holds both.
    expect(ahead.querySelector('.pg-mini-val')?.textContent).toBe('2');
  });

  it('names the cards that came from answers to tickets, in all and per lecture (decision 4)', async () => {
    const followUps = ['f1', 'f2'].map((id) => ({ id, material_id: 'm1', origin: 'oral_followup', repetitions: 0, next_review: local(4, 9), last_reviewed_at: null }));
    setTable('flashcard_progress', () => ({ data: [...demoCards, ...followUps] }));
    renderProgress();
    await screen.findByRole('heading', { name: 'Что подтянуть' });
    expect(plain(tile('Карточки').querySelector('.pg-big')?.textContent)).toBe('5 из 10');
    expect(within(tile('Карточки')).getByText('Всего 10: 8 из лекций, 2 из ответов на билеты.')).toBeInTheDocument();
    const row = await lectureRow('Энтропия');
    expect(within(row).getByText('закреплено 3 из 8 · новых 3')).toBeInTheDocument();
    expect(within(row).getByText('6 из лекции, 2 из ответов на билеты')).toBeInTheDocument();
    // A lecture without such cards says nothing about them.
    expect(within(await lectureRow('Инфляция')).queryByText(/из ответов на билеты/)).toBeNull();
  });

  it('lists what to work on with one action each, the most telling first', async () => {
    renderProgress();
    const todo = (await screen.findByRole('heading', { name: 'Что подтянуть' })).closest('section') as HTMLElement;
    const rows = Array.from(todo.querySelectorAll('.pg-todo-row'));
    expect(rows.map((row) => plain(row.querySelector('.pg-todo-t')?.textContent))).toEqual([
      '«Энтропия»: вспомнили 6 из 12 ответов с 3 октября',
      '«Новая лекция»: 2 карточки не добавлены в повторение',
      'Самопроверка не пройдена в 2 лекциях. Начните с «Новая лекция»',
    ]);
    expect(within(rows[0] as HTMLElement).getByRole('link', { name: 'К карточкам' })).toHaveAttribute('href', '/review?material=m1');
    expect(within(rows[1] as HTMLElement).getByRole('button', { name: 'Добавить' })).toBeEnabled();
    expect(within(rows[2] as HTMLElement).getByRole('link', { name: 'Пройти самопроверку: Новая лекция' })).toHaveAttribute('href', '/library/m2?section=quiz');
  });

  it('adds cards that never reached review and then offers to repeat them', async () => {
    const added = { id: 'n1', material_id: 'm2', repetitions: 0, next_review: local(3, 8), last_reviewed_at: null };
    setTable('flashcard_progress', () => ({ data: demoCards }), () => ({ data: [...demoCards, added] }));
    const user = userEvent.setup();
    renderProgress();
    const todo = (await screen.findByRole('heading', { name: 'Что подтянуть' })).closest('section') as HTMLElement;

    await user.click(within(todo).getByRole('button', { name: 'Добавить' }));
    expect(db.syncFlashcards).toHaveBeenCalledWith('user-1', 'm2', cardsOf(2).flashcards);
    const row = await lectureRow('Новая лекция');
    expect(await within(row).findByRole('link', { name: 'Повторить 1 карточку: Новая лекция' })).toHaveAttribute('href', '/review?material=m2');
  });

  it('says that adding failed without losing the row', async () => {
    db.syncFlashcards.mockRejectedValue(new Error('offline'));
    const user = userEvent.setup();
    renderProgress();
    const todo = (await screen.findByRole('heading', { name: 'Что подтянуть' })).closest('section') as HTMLElement;
    await user.click(within(todo).getByRole('button', { name: 'Добавить' }));
    expect(await within(todo).findByText(/Не получилось добавить/)).toBeInTheDocument();
    expect(within(todo).getByRole('button', { name: 'Добавить' })).toBeEnabled();
  });

  it('says there are no gaps only when every source was read', async () => {
    setTable('materials', () => ({ data: [materials[0]] }));
    setTable('flashcard_progress', () => ({ data: demoCards.slice(0, 3) }));
    setJournal([], [...demoQuiz]);
    renderProgress();
    expect(await screen.findByText('Пробелов нет. Карточки в повторении, самопроверки пройдены, открытых ошибок нет.')).toBeInTheDocument();
    cleanup();

    setTable('mistake_diary', () => ({ data: null, error: { code: '08006', message: 'offline' } }));
    renderProgress();
    expect(await screen.findByText('Часть данных не загрузилась, поэтому список может быть неполным.')).toBeInTheDocument();
  });

  it('an old link to the gradebook (?tab=gradebook) opens «Прогресс» (the gradebook left the site 06.11)', async () => {
    renderProgress('/analytics?tab=gradebook');
    expect(await screen.findByRole('heading', { level: 1, name: 'Прогресс' })).toBeInTheDocument();
    expect(screen.queryByText('Оценки из зачётки')).toBeNull();
    expect(document.title).toBe('Прогресс — Meldy');
  });

  it('names the browser tab after the page', async () => {
    renderProgress();
    await screen.findByRole('heading', { name: 'Что подтянуть' });
    expect(document.title).toBe('Прогресс — Meldy');
  });

  it('explains how the numbers are made', async () => {
    const user = userEvent.setup();
    renderProgress();
    const how = await screen.findByRole('button', { name: 'Как считается' });
    expect(how).toHaveAttribute('aria-expanded', 'false');
    // Closed, the text is not rendered: aria-controls names it only while it is there (QA 2026-10-07).
    expect(how).not.toHaveAttribute('aria-controls');
    expect(danglingControls()).toEqual([]);
    await user.click(how);
    expect(how).toHaveAttribute('aria-controls', 'progress-how');
    expect(danglingControls()).toEqual([]);
    expect(screen.getByText(/«Закреплены» — карточки, которые вы вспомнили два раза подряд в разные дни/)).toBeInTheDocument();
    expect(screen.getByText(/Долю показываем от 10 ответов, у лекции — от 5/)).toBeInTheDocument();
  });
});

describe('Lectures', () => {
  it('shows each lecture with its cards, test, recall and next step, the ones with something to do first', async () => {
    renderProgress();
    const row = await lectureRow('Энтропия');
    expect(within(row).getByText('самопроверка 4 из 5, 2 окт. · повторно 5 из 5')).toBeInTheDocument();
    expect(within(row).getByText('закреплено 3 из 6 · новых 1')).toBeInTheDocument();
    expect(plain(row.querySelector('.pg-lec-share')?.textContent)).toBe('вспомнили 50 %');
    expect(within(row).getByText('6 из 12 с 3 окт.')).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: 'Повторить 1 карточку: Энтропия' })).toHaveAttribute('href', '/review?material=m1');

    const list = row.closest('ul') as HTMLElement;
    expect(Array.from(list.querySelectorAll('.pg-lec-t')).map((link) => link.textContent)).toEqual(['Энтропия', 'Новая лекция', 'Инфляция']);
    expect(within(await lectureRow('Новая лекция')).getByText('2 карточки не в повторении')).toBeInTheDocument();
    expect(within(await lectureRow('Инфляция')).getByRole('link', { name: 'Пройти самопроверку: Инфляция' })).toHaveAttribute('href', '/library/m4?section=quiz');
  });

  it('keeps text-only lectures apart: they have no cards or test by design', async () => {
    renderProgress();
    const section = (await screen.findByRole('heading', { name: 'Лекции' })).closest('section') as HTMLElement;
    const group = section.querySelector('details') as HTMLElement;
    expect(plain(group.querySelector('summary')?.textContent)).toBe('Только текст — 1 лекция');
    expect(within(group).getByRole('link', { name: 'Лекция текстом' })).toHaveAttribute('href', '/library/m3');
    expect(section.querySelector('.pg-lectures')?.textContent).not.toContain('Лекция текстом');
  });

  it('never prints a red 0 % or a mastery percentage for an untouched lecture', async () => {
    renderProgress();
    const row = await lectureRow('Новая лекция');
    expect(row.querySelector('.pg-lec-share')).toBeNull();
    expect(plain(document.body.textContent)).not.toMatch(/(^|\s)0 %/);
    expect(screen.queryByText(/Освоено|освоения|Профиль навыков/)).not.toBeInTheDocument();
  });

  it('shows error lines instead of zeros when the cards cannot be read, and retries', async () => {
    setTable('flashcard_progress', () => ({ data: null, error: { code: '08006', message: 'offline' } }), () => ({ data: demoCards }));
    const user = userEvent.setup();
    renderProgress();

    const alert = await screen.findByText(/Карточки не загрузились, их счётчики не показаны/);
    expect(screen.getByText('Карточки не загрузились.')).toBeInTheDocument();
    expect(screen.getByText('Расписание карточек не загрузилось.')).toBeInTheDocument();
    expect(screen.queryByText(/закреплено \d/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Повторить \d/ })).not.toBeInTheDocument();
    // The tests still show: they come from another source.
    expect(within(await lectureRow('Энтропия')).getByText('самопроверка 4 из 5, 2 окт. · повторно 5 из 5')).toBeInTheDocument();

    await user.click(within(alert.closest('p')!).getByRole('button', { name: 'Попробовать ещё раз' }));
    expect(await screen.findByText('закреплено 3 из 6 · новых 1')).toBeInTheDocument();
  });
});

describe('Progress sources', () => {
  it('reads only the small parts of the materials and the last 32 days of card answers', async () => {
    renderProgress();
    await screen.findByRole('heading', { name: 'Что подтянуть' });
    expect(args('materials', 'select')).toEqual([['id, title, subject, created_at, text_only:summary_json->text_only, flashcards_json, quiz:quiz_json->quiz']]);
    expect(db.fetchMaterialEvents).toHaveBeenCalledWith({ kinds: ['quiz_answer'] });
    expect(db.fetchMaterialEvents).toHaveBeenCalledWith({ kinds: ['card_review', 'exam_answer'], sinceDays: 32 });
  });

  it('keeps answers to exam tickets out of the old oral exam statistics', async () => {
    setTable('exam_sessions', () => ({
      data: [
        { id: 'x1', kind: 'professor', score: 72, subject: 'Физика', completed_at: '2026-09-30T10:00:00Z' },
        { id: 'x2', kind: 'oral_ticket', score: 90, subject: 'Макроэкономика', completed_at: '2026-10-02T10:00:00Z' },
      ],
    }));
    renderProgress();

    expect(await screen.findByRole('heading', { name: 'Устные экзамены (прежний формат)' })).toBeInTheDocument();
    expect(screen.getByText('Пройдено: 1. Последний 30 сент.: 72 балла из 100.')).toBeInTheDocument();
    expect(screen.queryByText(/Макроэкономика/)).not.toBeInTheDocument();
    expect(args('exam_sessions', 'eq')).toContainEqual(['kind', 'professor']);
  });

  it('names open mistakes by topic and sends to the diary', async () => {
    setTable('mistake_diary', () => ({
      data: [
        { topic: 'Физика', material_id: 'm1' },
        { topic: 'Физика', material_id: null },
        { topic: 'Химия', material_id: null },
        { topic: '', material_id: null },
      ],
    }));
    renderProgress();

    const todo = (await screen.findByRole('heading', { name: 'Что подтянуть' })).closest('section') as HTMLElement;
    const row = within(todo).getByText('4 открытые ошибки: Физика, Химия').closest('li') as HTMLElement;
    expect(within(row).getByRole('link', { name: 'Разобрать' })).toHaveAttribute('href', '/mistakes');
    expect(within(await lectureRow('Энтропия')).getByText(/1 открытая ошибка/)).toBeInTheDocument();
    expect(args('mistake_diary', 'eq')).toContainEqual(['is_resolved', false]);
  });

  it('sums the activity of a day and labels the chart', async () => {
    const key = todayKey();
    setTable('study_sessions', () => ({ data: [{ date: key, cards_reviewed: 3 }, { date: key, cards_reviewed: 4 }, { date: '2026-10-02', cards_reviewed: 1 }] }));
    renderProgress();

    expect(await screen.findByRole('heading', { name: 'Занятия по дням' })).toBeInTheDocument();
    expect(screen.getByText(/^Ответы на карточки по дням; больше всего 7 — /)).toBeInTheDocument();
    // Today's cards (3 October) and the two demo tests (2 and 3 October): two days of study, both in a row
    // (a day with a test is a day of study for the streak too).
    expect(screen.getByText('За 30 дней: 8 ответов на карточки, 2 самопроверки, занятия в 2 из 30 дней, сейчас 2 дня подряд.')).toBeInTheDocument();
    expect(screen.getByText('сегодня')).toBeInTheDocument();
  });

  it('counts answers to tickets in the days of study and in the columns (LIB-12)', async () => {
    // Only ticket answers: the header counts them, so the days below do too.
    setJournal([examAnswer('a'.repeat(32), '2026-10-02', true, 't1'), examAnswer('b'.repeat(32), '2026-10-03', false, 't2'), examAnswer('c'.repeat(32), '2026-10-03', true, 't3')], []);
    renderProgress();
    expect(await screen.findByText('За 7 дней: 3 ответа на билеты.')).toBeInTheDocument();
    expect(screen.getByText('За 30 дней: 3 ответа на билеты, занятия в 2 из 30 дней, сейчас 2 дня подряд.')).toBeInTheDocument();
    expect(screen.getByText(/^Ответы на билеты по дням; больше всего 2 — /)).toBeInTheDocument();
    expect(document.querySelectorAll('.pg-bar-part[data-kind="exams"]')).toHaveLength(2);
    expect(screen.queryByText(/ответов на карточки и тестов не было/)).toBeNull();
  });

  it('stacks the answers to cards and to tickets of a day and names both', async () => {
    setTable('study_sessions', () => ({ data: [{ date: todayKey(), cards_reviewed: 5 }, { date: '2026-10-02', cards_reviewed: 1 }] }));
    setJournal([...demoJournal, examAnswer('a'.repeat(32), '2026-10-03', true, 't1')], []);
    renderProgress();
    expect(await screen.findByText('За 30 дней: 6 ответов на карточки, 1 ответ на билеты, занятия в 2 из 30 дней, сейчас 2 дня подряд.')).toBeInTheDocument();
    expect(screen.getByText(/^Ответы на карточки и билеты по дням; больше всего 6 — /)).toBeInTheDocument();
    const today = document.querySelectorAll('.sf-bars-day')[29];
    expect(today.querySelector('.sf-bars-val')?.textContent).toBe('6');
    expect(Array.from(today.querySelectorAll('.pg-bar-part')).map((part) => part.getAttribute('data-kind'))).toEqual(['exams', 'cards']);
    // Without answers to an exam's questions the key and the screen readers' table are as before.
    expect(Array.from(document.querySelectorAll('.pg-bar-keys li')).map((li) => plain(li.textContent))).toEqual(['на карточки', 'на билеты']);
    expect(Array.from(document.querySelectorAll('.pg-bars th')).map((th) => th.textContent)).toEqual(['День', 'На карточки', 'На билеты']);
  });

  it('says when a newcomer has nothing at all, with one way to start (LIB-14)', async () => {
    setTable('materials', () => ({ data: [] }));
    setTable('flashcard_progress', () => ({ data: [] }));
    setJournal([], []);
    renderProgress();

    expect(await screen.findByText('За 30 дней занятий не было.')).toBeInTheDocument();
    expect(screen.getByText('Здесь будет видно, как вы запоминаете лекции. Начните с разбора первой лекции.')).toBeInTheDocument();
    // No lectures and no cards (UX audit of 06.11): no empty lecture tiles, no «Что подтянуть» that only offers a lecture.
    expect(screen.queryByRole('region', { name: 'Сводка' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Что подтянуть' })).toBeNull();
    expect(screen.queryByText(/Повторять пока нечего/)).toBeNull();
    // The one way to start is still there: «Лекции» offers the first lecture.
    const lectures = screen.getByRole('heading', { name: 'Лекции' }).closest('section') as HTMLElement;
    expect(within(lectures).getByRole('link', { name: 'Разобрать лекцию' })).toHaveAttribute('href', '/analyze');
    // No map of lectures without a lecture.
    expect(screen.queryByRole('heading', { name: 'Карта знаний' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Открыть карту знаний' })).toBeNull();
  });

  it('puts the exams and the days of study first for an account without lectures and cards', async () => {
    setTable('materials', () => ({ data: [] }));
    setTable('flashcard_progress', () => ({ data: [] }));
    renderProgress();
    const exams = await screen.findByRole('heading', { name: 'Экзамены' });
    const days = screen.getByRole('heading', { name: 'Занятия по дням' });
    const lectures = screen.getByRole('heading', { name: 'Лекции' });
    expect(exams.compareDocumentPosition(days) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(days.compareDocumentPosition(lectures) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 2 })[0]).toBe(exams);
  });

  it('speaks of the exam to a group student who has not answered yet, not of a first lecture', async () => {
    layer.containers = [{ id: 'c-1', title: 'Анатомия', role: 'member', exam_date: '2026-10-22' }];
    setTable('materials', () => ({ data: [] }));
    setTable('flashcard_progress', () => ({ data: [] }));
    setJournal([], []);
    renderProgress();
    expect(await screen.findByText('Здесь будет видно, сколько вопросов экзамена вы выучили.')).toBeInTheDocument();
    expect(screen.queryByText(/Начните с разбора первой лекции/)).toBeNull();
    const exams = screen.getByRole('heading', { name: 'Экзамены' }).closest('section') as HTMLElement;
    expect(within(exams).getByRole('link', { name: 'Анатомия' })).toHaveAttribute('href', '/exams/c/c-1');
  });

  it('keeps the page as it was for an account with lectures: the tiles, «Что подтянуть», then the exams and the map', async () => {
    renderProgress();
    const todo = await screen.findByRole('heading', { name: 'Что подтянуть' });
    expect(screen.getByRole('region', { name: 'Сводка' })).toBeInTheDocument();
    expect(todo.compareDocumentPosition(screen.getByRole('heading', { name: 'Экзамены' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('link', { name: /^Карта знаний/ })).toBeInTheDocument();
  });

  it('names only what happened in 30 days and draws no empty axis', async () => {
    setJournal([], []);
    setTable('flashcard_progress', () => ({ data: [] }));
    renderProgress();

    expect(await screen.findByText('За 30 дней занятий не было.')).toBeInTheDocument();
    expect(screen.queryByText('сегодня')).toBeNull();
    expect(screen.queryByText(/0 ответов|0 дней подряд|занятия в 0/)).toBeNull();
    expect(within(tile('Карточки')).getByText('Карточек в повторении пока нет. Они появятся после разбора лекции и после ответов на билеты.')).toBeInTheDocument();
    expect(within(tile('Повторения на неделю')).queryByRole('link', { name: 'К карточкам' })).toBeNull();
  });

  it('offers to add an exam when there is none', async () => {
    renderProgress();
    const exams = (await screen.findByRole('heading', { name: 'Экзамены' })).closest('section') as HTMLElement;
    expect(within(exams).getByText(/Добавьте список вопросов к экзамену/)).toBeInTheDocument();
    expect(within(exams).getByRole('link', { name: 'Новый экзамен' })).toHaveAttribute('href', '/exams/new');
  });

  it('shows each exam container’s figure with the way to its page, in «Экзамены»’s order (usability m7)', async () => {
    const subject = (n: number, seen: number, twoDays: number) => ({
      id: `s-${n}`, position: n, title: `Предмет ${n}`, exam_date: '2026-10-22', oral_exam_id: null, has_oral: false, keyed: 240, no_key: 0,
      seen, two_days: twoDays, open_errors: 0, seen_today: 0, doubted: 0, stale: 0,
    });
    layer.containers = [
      { id: 'c-1', title: 'Аккредитация', exam_date: '2026-10-22', items: 960, subjects: [subject(1, 180, 61), subject(2, 120, 40), subject(3, 60, 22), subject(4, 50, 20)] },
      { id: 'c-2', title: 'Зимняя сессия', exam_date: '2027-01-12', items: 240, subjects: [{ ...subject(1, 0, 0), exam_date: '2027-01-12' }] },
    ];
    setTable('exams', () => ({ data: [{ id: 'e1', title: 'Макроэкономика', exam_date: '2026-10-15', mapped_at: null }] }));
    renderProgress();
    const exams = (await screen.findByRole('heading', { name: 'Экзамены' })).closest('section') as HTMLElement;
    const rows = within(exams).getAllByRole('listitem').filter((row) => row.parentElement?.classList.contains('sf-ledger'));
    // The nearest date first: the oral exam of 15 October, the container of 22 October, then January.
    expect(rows.map((row) => within(row).getAllByRole('link')[0].textContent)).toEqual(['Макроэкономика', 'Аккредитация', 'Зимняя сессия']);
    const accr = rows[1];
    expect(within(accr).getByRole('link', { name: 'Аккредитация' })).toHaveAttribute('href', '/exams/c/c-1');
    expect(plain(accr.querySelector('.sf-ledger-meta')?.textContent)).toBe('22 октября, через 19 дней · 4 предмета, 960 вопросов');
    expect(plain(accr.querySelector('.sf-ledger-fig')?.textContent)).toBe('143 из 960');
    expect(plain(accr.querySelector('.sf-ledger-cap')?.textContent)).toBe('выучено');
    expect(plain(accr.querySelector('.sf-ledger-foot')?.textContent)).toBe('Видели 410');
    // Before any answer: its date and size, no 0 to start with; no link to the list in place of the figures.
    expect(within(rows[2]).getByRole('link', { name: 'Зимняя сессия' })).toHaveAttribute('href', '/exams/c/c-2');
    expect(rows[2].querySelector('.sf-ledger-fig')).toBeNull();
    expect(within(exams).queryByRole('link', { name: /Ответы по вопросам экзаменов/ })).toBeNull();
  });

  it('draws the page once, when every source has answered: no block pushes the others down (usability m7, CLS)', async () => {
    let release: () => void = () => undefined;
    const late = new Promise<void>((resolve) => {
      release = resolve;
    });
    db.fetchMaterialEvents.mockReset().mockImplementation(async ({ kinds }: { kinds: string[] }) => {
      if (!kinds.includes('quiz_answer')) await late;
      return kinds.includes('quiz_answer') ? demoQuiz : demoJournal;
    });
    renderProgress();
    expect(await screen.findByText('Загружаем страницу…')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Что подтянуть' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Экзамены' })).toBeNull();
    release();
    expect(await screen.findByRole('heading', { name: 'Что подтянуть' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Экзамены' })).toBeInTheDocument();
    expect(screen.queryByText('Загружаем страницу…')).toBeNull();
  });

  it('a source slower than the wait fills its own block later; a «Попробовать ещё раз» never hides the page again', async () => {
    SETTLE_WAIT.ms = 60;
    try {
      // The journal hangs: after the wait the page is drawn, the journal's parts wait in their own blocks.
      db.fetchMaterialEvents.mockReset().mockImplementation(async ({ kinds }: { kinds: string[] }) => {
        if (!kinds.includes('quiz_answer')) await new Promise(() => undefined);
        return demoQuiz;
      });
      setTable('exams', () => ({ data: null, error: { message: 'down' } }), () => ({ data: [] }));
      renderProgress();
      const exams = (await screen.findByRole('heading', { name: 'Экзамены' })).closest('section') as HTMLElement;
      expect(screen.getByRole('heading', { name: 'Что подтянуть' })).toBeInTheDocument();
      within(exams).getByRole('button', { name: 'Попробовать ещё раз' }).click();
      // Read again: the page stays, the block fills in.
      expect(await within(exams).findByText(/Добавьте список вопросов к экзамену/)).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Что подтянуть' })).toBeInTheDocument();
      expect(screen.queryByText('Загружаем страницу…')).toBeNull();
    } finally {
      SETTLE_WAIT.ms = 2500;
    }
  });

  it('with exam containers only: their rows instead of «Добавьте список вопросов…»; without any container, the card', async () => {
    layer.containers = [{ id: 'c-1', title: 'Аккредитация' }];
    const view = renderProgress();
    let exams = (await screen.findByRole('heading', { name: 'Экзамены' })).closest('section') as HTMLElement;
    expect(await within(exams).findByRole('link', { name: 'Аккредитация' })).toHaveAttribute('href', '/exams/c/c-1');
    expect(within(exams).queryByText(/Добавьте список вопросов к экзамену/)).toBeNull();
    view.unmount();

    layer.containers = [];
    renderProgress();
    exams = (await screen.findByRole('heading', { name: 'Экзамены' })).closest('section') as HTMLElement;
    expect(await within(exams).findByText(/Добавьте список вопросов к экзамену/)).toBeInTheDocument();
    expect(within(exams).queryByRole('link', { name: 'Аккредитация' })).toBeNull();
  });

  it('the oral exams failing with containers on the page: «Остальные экзамены не загрузились.»', async () => {
    layer.containers = [{ id: 'c-1', title: 'Аккредитация' }];
    setTable('exams', () => ({ data: null, error: { message: 'down' } }));
    renderProgress();
    const exams = (await screen.findByRole('heading', { name: 'Экзамены' })).closest('section') as HTMLElement;
    expect(within(exams).getByRole('link', { name: 'Аккредитация' })).toBeInTheDocument();
    expect(within(exams).getByRole('alert')).toHaveTextContent(/^Остальные экзамены не загрузились\./);
  });

  it('says that an exam list was not mapped yet instead of «0 из N»', async () => {
    setTable('exams', () => ({ data: [{ id: 'e1', title: 'Макроэкономика', exam_date: '2026-10-15', mapped_at: null }] }));
    setTable('exam_questions', () => ({
      data: ['a', 'b', 'c'].map((ch, index) => ({ id: `q${index}`, exam_id: 'e1', section: null, question_hash: ch.repeat(32), coverage: null })),
    }));
    renderProgress();

    const row = (await screen.findByRole('link', { name: 'Макроэкономика' })).closest('li')!;
    expect(within(row).getByText('Сверки с лекциями ещё не было.')).toBeInTheDocument();
    expect(within(row).queryByText(/Есть в ваших лекциях/)).not.toBeInTheDocument();
    expect(within(row).queryByText(/Сверка с лекциями от/)).not.toBeInTheDocument();
    expect(args('exams', 'select')).toEqual([['id, title, kind, exam_date, mapped_at, ticket_layout']]);
  });

  it('names unmapped and word-only questions of an interrupted mapping and dates the mapping', async () => {
    setTable('exams', () => ({ data: [{ id: 'e1', title: 'Макроэкономика', exam_date: '2026-10-15', mapped_at: '2026-09-30T12:40:00Z' }] }));
    setTable('exam_questions', () => ({
      data: [
        { id: 'q1', exam_id: 'e1', section: null, question_hash: 'a'.repeat(32), coverage: 'full' },
        { id: 'q2', exam_id: 'e1', section: null, question_hash: 'b'.repeat(32), coverage: 'unverified' },
        { id: 'q3', exam_id: 'e1', section: null, question_hash: 'c'.repeat(32), coverage: null },
      ],
    }));
    renderProgress();

    const row = (await screen.findByRole('link', { name: 'Макроэкономика' })).closest('li')!;
    expect(
      within(row).getByText(/^Есть в ваших лекциях 1 из 3 · только по словам 1 · не сверено 1\. Сверка с лекциями от 30 сентября, \d{1,2}:\d{2}\.$/),
    ).toBeInTheDocument();
  });

  it('dates a mapping in the words of the exam sheet', () => {
    expect(mappingDateText(null)).toBeNull();
    expect(mappingDateText('garbage')).toBeNull();
    expect(mappingDateText('2026-01-21T12:40:00Z')).toMatch(/^Сверка с лекциями от 21 января, \d{1,2}:\d{2}\.$/);
  });

  it('shows the exam card: confirmed questions, what it means for tickets, answers since, and the gap to fix', async () => {
    const [a, b, c] = ['a', 'b', 'c'].map((ch) => ch.repeat(32));
    setTable('exams', () => ({ data: [{ id: 'e1', title: 'Экзамен: макроэкономика', kind: 'exam', exam_date: '2026-10-15', ticket_layout: { mode: 'random', per_ticket: 2 } }] }));
    setTable('exam_questions', () => ({
      data: [
        { id: 'q1', exam_id: 'e1', section: null, question_hash: a, coverage: 'full' },
        { id: 'q2', exam_id: 'e1', section: null, question_hash: b, coverage: 'partial' },
        { id: 'q3', exam_id: 'e1', section: null, question_hash: c, coverage: 'none' },
      ],
    }));
    db.fetchQuestionEvents.mockResolvedValue([
      examAnswer(a, '2026-10-01', true, '1'),
      examAnswer(a, '2026-10-02', true, '2'),
      examAnswer(b, '2026-10-02', false, '3'),
    ]);
    renderProgress();

    const exams = (await screen.findByRole('heading', { name: 'Экзамены' })).closest('section') as HTMLElement;
    const link = await within(exams).findByRole('link', { name: 'Макроэкономика' });
    expect(link).toHaveAttribute('href', '/exams/e1');
    const row = link.closest('li') as HTMLElement;
    expect(within(row).getByText(/ответы на билеты с 1 октября$/)).toBeInTheDocument();
    expect(within(row).getByText('Есть в ваших лекциях 1 из 3 · частично 1 · нет 1.')).toBeInTheDocument();
    expect(row.querySelector('.sf-ledger-fig')?.textContent).toBe('1 из 3');
    expect(within(row).getByText('вопросов выучено')).toBeInTheDocument();
    // C(1, 2) / C(3, 2): no ticket has both questions confirmed yet — a small line of the foot, no big «0 %».
    expect(row.querySelectorAll('.sf-ledger-fig')).toHaveLength(1);
    expect(within(row).queryByText('билетов, где подтверждены оба вопроса')).toBeNull();
    expect((row.querySelector('.sf-ledger-foot')?.textContent ?? '').replace(/ /g, ' ')).toBe(
      'Ответ полный, ещё не выучено — 0, ответ неполный — 1. В 0 % билетов выучены оба вопроса.',
    );
    expect(row.textContent).not.toMatch(/зачт[её]н|засчит|вслух/i);
    expect(db.fetchQuestionEvents).toHaveBeenCalledWith([a, b, c]);

    const todo = screen.getByRole('heading', { name: 'Что подтянуть' }).closest('section') as HTMLElement;
    const gap = within(todo).getByText('«Макроэкономика»: 1 вопрос нет ни в одной лекции').closest('li') as HTMLElement;
    expect(within(gap).getByRole('link', { name: 'Показать вопросы' })).toHaveAttribute('href', '/exams/e1?filter=cov:none');
  });

  it('counts «подтверждено» by the rule: two days and 20 hours between the first and the last passed answer', async () => {
    const [a, b, c] = ['a', 'b', 'c'].map((ch) => ch.repeat(32));
    setTable('exams', () => ({ data: [{ id: 'e1', title: 'Микроэкономика', kind: 'exam', exam_date: '2026-10-15', ticket_layout: { mode: 'random', per_ticket: 2 } }] }));
    setTable('exam_questions', () => ({
      data: [a, b, c].map((hash, index) => ({ id: `q${index}`, exam_id: 'e1', section: null, question_hash: hash, coverage: 'full' })),
    }));
    db.fetchQuestionEvents.mockResolvedValue([
      // 23:59 and 0:01: two days, two minutes — ответ полный, ещё не выучено.
      examAnswer(a, '2026-10-01', true, '1', '2026-10-01T20:59:00Z'),
      examAnswer(a, '2026-10-02', true, '2', '2026-10-01T21:01:00Z'),
      // 1:00 and 21:00 of one day — ответ полный, ещё не выучено.
      examAnswer(b, '2026-10-02', true, '3', '2026-10-01T22:00:00Z'),
      examAnswer(b, '2026-10-02', true, '4', '2026-10-02T18:00:00Z'),
      // 10:00, 18:00 and 8:00 the next day — подтверждено.
      examAnswer(c, '2026-10-01', true, '5', '2026-10-01T07:00:00Z'),
      examAnswer(c, '2026-10-01', true, '6', '2026-10-01T15:00:00Z'),
      examAnswer(c, '2026-10-02', true, '7', '2026-10-02T05:00:00Z'),
    ]);
    renderProgress();
    const row = (await screen.findByRole('link', { name: 'Микроэкономика' })).closest('li') as HTMLElement;
    expect(row.querySelector('.sf-ledger-fig')?.textContent).toBe('1 из 3');
    expect(row.querySelector('.sf-ledger-foot')?.textContent).toMatch(/^Ответ полный, ещё не выучено — 2, ответ неполный — 0\. /);
  });

  it('words the ledger foot with «названо достаточно» and «ответили» (no «засчитано», Ф1), and the confirmed tickets as a small line', () => {
    const summary = { total: 40, confirmed: 7, once: 3, notPassed: 2, untested: 28, since: '2026-10-01', stale: 0 };
    const confidence = { ratedKnow: 18, ratedKnowAnswered: 10, ratedKnowPassed: 8, enoughData: true };
    expect(ledgerFoot({ summary, confidence, confirmedTickets: 3, perTicket: 2 }).replace(/ /g, ' ')).toBe(
      'Ответ полный, ещё не выучено — 3, ответ неполный — 2. В 3 % билетов выучены оба вопроса. Вы отметили «знаю» у 18 вопросов. Вы ответили на 10 из них, и в 8 ответ был полным.',
    );
    expect(ledgerFoot({ summary: { ...summary, confirmed: 0 }, confidence, confirmedTickets: 0, perTicket: 2 })).not.toContain('Билетов');
    expect(ledgerFoot({ summary, confidence: { ...confidence, enoughData: false }, confirmedTickets: null, perTicket: 1 })).toBe(
      'Ответ полный, ещё не выучено — 3, ответ неполный — 2. Пока мало ответов, чтобы сравнить их с вашими отметками «знаю».',
    );
    expect(ledgerFoot({ summary: { ...summary, confirmed: 0, once: 0, notPassed: 0 }, confidence: { ...confidence, enoughData: false }, confirmedTickets: null, perTicket: 2 })).toBe(
      'Ответов по билетам ещё не было. Пока мало ответов, чтобы сравнить их с вашими отметками «знаю».',
    );
  });

  it('keeps the other blocks when exams fail', async () => {
    setTable('exams', () => ({ data: null, error: { code: '42P01', message: 'missing' } }));
    renderProgress();

    expect(await screen.findByText(/Экзамены не загрузились/)).toBeInTheDocument();
    expect(within(await lectureRow('Энтропия')).getByText('самопроверка 4 из 5, 2 окт. · повторно 5 из 5')).toBeInTheDocument();
  });
});

/** A phone for usePhone (max-width 639px): jsdom has no matchMedia of its own. */
function phoneScreen() {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (media: string) => ({ matches: media === PHONE_QUERY, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
  });
}

describe('on a phone (10_Project/Phone_Declutter_2026-10-08)', () => {
  beforeEach(phoneScreen);
  afterEach(() => {
    delete (window as unknown as { matchMedia?: unknown }).matchMedia;
  });

  it('says the three tiles in one card, with the page’s one blue «К карточкам»', async () => {
    renderProgress();
    await screen.findByRole('heading', { name: 'Что подтянуть' });
    for (const name of ['Карточки', 'Вспомнили с 3 октября', 'Повторения на неделю']) expect(screen.queryByRole('heading', { name })).toBeNull();
    const summary = screen.getByRole('region', { name: 'Сводка' });
    expect(summary.querySelector('.pg-big')?.textContent).toBe('1');
    expect(within(summary).getByText('карточка ждёт сейчас')).toBeInTheDocument();
    expect(within(summary).getByRole('link', { name: 'К карточкам' })).toHaveAttribute('href', '/review');
    expect(within(summary).getByText('Завтра 2 карточки, всего на неделю 6.')).toBeInTheDocument();
    expect(within(summary).getByText('Закреплено 5 из 8 · учатся 2 · новых 1')).toBeInTheDocument();
    expect(within(summary).getByText(/^Вспомнили\s50\s%\sс\s3\sоктября:\s6\sиз\s12\sответов$/)).toBeInTheDocument();
    // No week of bars: the line says it.
    expect(summary.querySelector('.pg-mini')).toBeNull();
    // One blue pill on the screen: the rows' «Повторить» are quiet (Analytics.css), the top one is the button.
    expect(document.querySelectorAll('.sf-primary')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Повторить 1 карточку: Энтропия' })).not.toHaveClass('sf-primary');
  });

  it('leaves out a part without data: no share before ten answers, no state bar of new cards only', async () => {
    setJournal(demoJournal.slice(0, 4));
    setTable('flashcard_progress', () => ({ data: [{ id: 'n1', material_id: 'm1', repetitions: 0, next_review: local(3, 8), last_reviewed_at: null }] }));
    renderProgress();
    await screen.findByRole('heading', { name: 'Что подтянуть' });
    const summary = screen.getByRole('region', { name: 'Сводка' });
    expect(within(summary).queryByText(/Вспомнили/)).toBeNull();
    expect(within(summary).getByText('Закреплено 0 из 1 · новых 1')).toBeInTheDocument();
    expect(summary.querySelector('.pg-state')).toBeNull();
    expect(within(summary).getByText('На следующие 6 дней повторений нет.')).toBeInTheDocument();
    // A lecture's all-grey bar is marked so a phone leaves it out.
    expect((await lectureRow('Энтропия')).querySelector('.pg-state')).toHaveAttribute('data-fresh');
  });

  it('names where the cards came from, and says when nothing waits now', async () => {
    const followUps = ['f1', 'f2'].map((id) => ({ id, material_id: 'm1', origin: 'oral_followup', repetitions: 0, next_review: local(4, 9), last_reviewed_at: null }));
    setTable('flashcard_progress', () => ({ data: [...demoCards.filter((card) => card.id !== 'c5'), ...followUps] }));
    renderProgress();
    await screen.findByRole('heading', { name: 'Что подтянуть' });
    const summary = screen.getByRole('region', { name: 'Сводка' });
    expect(within(summary).getByText('Сейчас повторять нечего')).toBeInTheDocument();
    expect(within(summary).queryByRole('link', { name: 'Повторить' })).toBeNull();
    expect(within(summary).getByText('Карточки: 7 из лекций, 2 из ответов на билеты.')).toBeInTheDocument();
    expect(document.querySelectorAll('.sf-primary')).toHaveLength(0);
  });

  it('keeps one way to the first lecture for a newcomer', async () => {
    setTable('materials', () => ({ data: [] }));
    setTable('flashcard_progress', () => ({ data: [] }));
    setJournal([], []);
    renderProgress();
    const lectures = (await screen.findByRole('heading', { name: 'Лекции' })).closest('section') as HTMLElement;
    expect(within(lectures).getByRole('link', { name: 'Разобрать лекцию' })).toHaveAttribute('href', '/analyze');
    // No card about cards that never were, and no «Что подтянуть» with only a lecture in it (UX audit of 06.11).
    expect(screen.queryByRole('region', { name: 'Сводка' })).toBeNull();
    expect(screen.queryByText(/Карточек в повторении пока нет/)).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Что подтянуть' })).toBeNull();
    expect(screen.queryByRole('link', { name: /Карта знаний/ })).toBeNull();
  });

  it('offers the first lecture under «Карточек пока нет» when «Что подтянуть» does not', async () => {
    // Lectures with cards that never reached review: «Что подтянуть» offers «Добавить», not a new lecture.
    setTable('flashcard_progress', () => ({ data: [] }));
    renderProgress();
    await screen.findByRole('heading', { name: 'Что подтянуть' });
    const summary = screen.getByRole('region', { name: 'Сводка' });
    expect(within(summary).getByRole('link', { name: 'Разобрать лекцию' })).toHaveAttribute('href', '/analyze');
  });

  it('calls the way to the mistakes «Дневник ошибок» (here «Разобрать» also means a lecture)', async () => {
    setTable('mistake_diary', () => ({ data: [{ topic: 'Физика', material_id: 'm1' }, { topic: 'Химия', material_id: null }] }));
    renderProgress();
    const todo = (await screen.findByRole('heading', { name: 'Что подтянуть' })).closest('section') as HTMLElement;
    const row = within(todo).getByText('2 открытые ошибки: Физика, Химия').closest('li') as HTMLElement;
    expect(within(row).getByRole('link', { name: 'Дневник ошибок' })).toHaveAttribute('href', '/mistakes');
    expect(within(row).queryByRole('link', { name: 'Разобрать' })).toBeNull();
  });

  it('makes «Все экзамены» and «Все лекции» ink links, and an exam’s meta its day: «15 октября, через 12 дней»', async () => {
    setTable('exams', () => ({ data: [{ id: 'e1', title: 'Макроэкономика', kind: 'exam', exam_date: '2026-10-15', mapped_at: null }] }));
    setTable('exam_questions', () => ({ data: [{ id: 'q0', exam_id: 'e1', section: null, question_hash: 'a'.repeat(32), coverage: null }] }));
    renderProgress();
    const row = (await screen.findByRole('link', { name: 'Макроэкономика' })).closest('li') as HTMLElement;
    const meta = row.querySelector('.sf-ledger-meta') as HTMLElement;
    expect(meta.firstChild?.textContent).toBe('15\u00a0октября, через 12\u00a0дней');
    for (const name of ['Все экзамены', 'Все лекции']) {
      const link = screen.getByRole('link', { name });
      expect(link).toHaveClass('sf-link');
      expect(link).not.toHaveAttribute('data-muted');
    }
  });

  it('draws the days of study as columns only from five days with answers, and keeps the sentence', async () => {
    const twoDays = [examAnswer('a'.repeat(32), '2026-10-02', true, 't1'), examAnswer('b'.repeat(32), '2026-10-03', false, 't2')];
    setJournal(twoDays, []);
    const view = renderProgress();
    expect(await screen.findByText('За 30 дней: 2 ответа на билеты, занятия в 2 из 30 дней, сейчас 2 дня подряд.')).toBeInTheDocument();
    expect(document.querySelector('.pg-bars')).toBeNull();
    view.unmount();

    const fiveDays = ['2026-09-27', '2026-09-29', '2026-09-30', '2026-10-02', '2026-10-03'].map((day, i) => examAnswer(String(i).repeat(32), day, true, `t${i}`));
    setJournal(fiveDays, []);
    renderProgress();
    expect(await screen.findByText(/^За 30 дней: 5 ответов на билеты, занятия в 5 из 30 дней/)).toBeInTheDocument();
    expect(document.querySelector('.pg-bars')).not.toBeNull();
    expect(document.querySelectorAll('.pg-bar-part[data-kind="exams"]')).toHaveLength(5);
  });

  it('counts the days with answers to an exam’s questions among the five that bring the columns', async () => {
    // Two days of tickets and three of the exam's questions: five days with answers, so the columns are drawn.
    setJournal([examAnswer('a'.repeat(32), '2026-10-02', true, 't1'), examAnswer('b'.repeat(32), '2026-10-03', false, 't2')], []);
    answerDays.fetch.mockResolvedValue([
      { local_date: '2026-09-26', answers: 20 },
      { local_date: '2026-09-28', answers: 18 },
      { local_date: '2026-09-30', answers: 25 },
    ]);
    renderProgress();
    expect(
      await screen.findByText('За 30 дней: 2 ответа на билеты, 63 ответа на вопросы экзаменов, занятия в 5 из 30 дней, сейчас 2 дня подряд.'),
    ).toBeInTheDocument();
    expect(document.querySelectorAll('.pg-bar-part[data-kind="exams"]')).toHaveLength(5);
    expect(screen.getByText(/^Ответы на билеты и вопросы экзаменов по дням; больше всего 25 — /)).toBeInTheDocument();
  });

  it('makes the map one row', async () => {
    renderProgress();
    await screen.findByRole('heading', { name: 'Что подтянуть' });
    expect(screen.queryByRole('heading', { name: 'Карта знаний' })).toBeNull();
    expect(document.querySelector('.pg-map-art')).toBeNull();
    expect(screen.getByRole('link', { name: /^Карта знаний:\s*лекции и понятия$/ })).toHaveAttribute('href', '/knowledge-map');
  });
});

describe('what a phone leaves out of an exam card (marked, on every size)', () => {
  it('marks the answers’ start, the counts of a finished mapping and an empty self-assessment', async () => {
    const [a, b, c] = ['a', 'b', 'c'].map((ch) => ch.repeat(32));
    setTable('exams', () => ({ data: [{ id: 'e1', title: 'Макроэкономика', kind: 'exam', exam_date: '2026-10-15', mapped_at: '2026-10-01T09:00:00Z', ticket_layout: { mode: 'random', per_ticket: 2 } }] }));
    setTable('exam_questions', () => ({
      data: [a, b, c].map((hash, index) => ({ id: `q${index}`, exam_id: 'e1', section: null, question_hash: hash, coverage: index === 2 ? 'none' : 'full' })),
    }));
    db.fetchQuestionEvents.mockResolvedValue([examAnswer(a, '2026-10-01', true, '1')]);
    renderProgress();
    const row = (await screen.findByRole('link', { name: 'Макроэкономика' })).closest('li') as HTMLElement;
    expect(row.querySelector('.pg-exam-since')?.textContent).toBe(' · ответы на билеты с 1 октября');
    expect(within(row).getByText(/^Есть в ваших лекциях 2 из 3/)).toHaveAttribute('data-mapped');
    const foot = row.querySelector('.sf-ledger-foot') as HTMLElement;
    // «Пока мало ответов…» under every exam repeated itself: the line comes when there is something to compare.
    expect(foot.textContent).not.toMatch(/Пока мало ответов/);
    expect(ledgerFoot({ ...ledgerInput(), confirmedTickets: null, perTicket: 2 }).startsWith(foot.textContent ?? '-')).toBe(true);
  });

  it('keeps a list that was never mapped in sight', async () => {
    setTable('exams', () => ({ data: [{ id: 'e1', title: 'Макроэкономика', exam_date: '2026-10-15', mapped_at: null }] }));
    setTable('exam_questions', () => ({ data: [{ id: 'q0', exam_id: 'e1', section: null, question_hash: 'a'.repeat(32), coverage: null }] }));
    renderProgress();
    const row = (await screen.findByRole('link', { name: 'Макроэкономика' })).closest('li') as HTMLElement;
    expect(within(row).getByText('Сверки с лекциями ещё не было.')).not.toHaveAttribute('data-mapped');
  });

  it('splits the foot into its sentences', () => {
    const summary = { total: 40, confirmed: 7, once: 3, notPassed: 2, untested: 28, since: '2026-10-01', stale: 0 };
    const parts = ledgerFootParts({ summary, confidence: { ratedKnow: 0, ratedKnowAnswered: 0, ratedKnowPassed: 0, enoughData: false }, confirmedTickets: 3, perTicket: 2 });
    expect(parts.map((part) => [part.key, Boolean(part.empty)])).toEqual([
      ['answers', false],
      ['tickets', false],
      ['self', true],
    ]);
  });
});

/** The ledger input of the exam above: one question named enough once, two untested. */
function ledgerInput() {
  return {
    summary: { total: 3, confirmed: 0, once: 1, notPassed: 0, untested: 2, since: '2026-10-01', stale: 0 },
    confidence: { ratedKnow: 0, ratedKnowAnswered: 0, ratedKnowPassed: 0, enoughData: false },
  };
}

describe('the days of study', () => {
  it('keeps a short word with the next one, a number with its word and a dash with the number before it', async () => {
    setJournal([examAnswer('a'.repeat(32), '2026-10-02', true, 't1'), examAnswer('b'.repeat(32), '2026-10-03', false, 't2'), examAnswer('c'.repeat(32), '2026-10-03', true, 't3')], []);
    renderProgress();
    const line = await screen.findByText(/^За 30 дней: 3 ответа на билеты/);
    expect(line.textContent).toContain('занятия в\u00a02\u00a0из\u00a030\u00a0дней');
    expect(screen.getByText(/^Ответы на билеты по дням/).textContent).toMatch(/больше всего 2\u00a0— 3\u00a0окт\.$/);
  });

  it('keeps «ни в одной» whole in the row about questions in no lecture', async () => {
    setTable('exams', () => ({ data: [{ id: 'e1', title: 'Макроэкономика', kind: 'exam', exam_date: '2026-10-15', mapped_at: '2026-10-01T09:00:00Z' }] }));
    setTable('exam_questions', () => ({ data: [{ id: 'q0', exam_id: 'e1', section: null, question_hash: 'a'.repeat(32), coverage: 'none' }] }));
    renderProgress();
    const todo = (await screen.findByRole('heading', { name: 'Что подтянуть' })).closest('section') as HTMLElement;
    expect((await within(todo).findByText(/нет ни в одной лекции$/)).textContent).toBe('«Макроэкономика»: 1\u00a0вопрос нет ни\u00a0в\u00a0одной лекции');
  });

  it('keeps the screen readers’ table in a box that takes no room (it stretched the page by its 30 rows)', async () => {
    setTable('study_sessions', () => ({ data: [{ date: todayKey(), cards_reviewed: 3 }, { date: '2026-10-02', cards_reviewed: 1 }] }));
    renderProgress();
    await screen.findByText(/^Ответы на карточки по дням/);
    const table = screen.getByRole('table', { name: 'Ответов по дням' });
    expect(table).not.toHaveClass('sr-only');
    expect(table.parentElement).toHaveClass('sr-only');
    expect(table.parentElement?.tagName).toBe('DIV');
  });
});

describe('the exam container’s answers in the week and in the days of study (usability m7, package PG)', () => {
  // Today is 3 October 2026; the week is 27 September – 3 October, the 30 days 4 September – 3 October.
  const examDays = [
    { local_date: '2026-10-03', answers: 24 },
    { local_date: '2026-10-01', answers: 31 },
    { local_date: '2026-09-25', answers: 40 },
  ];

  it('reads the days once, 60 days back, with the read «Профиль» uses (api/containers.fetchAnswerDays)', async () => {
    answerDays.fetch.mockResolvedValue(examDays);
    renderProgress();
    await screen.findByRole('heading', { name: 'Занятия по дням' });
    expect(answerDays.fetch).toHaveBeenCalledTimes(1);
    expect(answerDays.fetch).toHaveBeenCalledWith('2026-08-04');
  });

  it('counts them in the week under the title, named apart from the cards, tickets and tests', async () => {
    setTable('study_sessions', () => ({ data: [{ date: todayKey(), cards_reviewed: 6 }] }));
    answerDays.fetch.mockResolvedValue(examDays);
    renderProgress();
    // 24 today and 31 on 1 October are in the week; the 40 of 25 September are not.
    expect(await screen.findByText('За 7 дней: 6 ответов на карточки, 2 самопроверки и 55 ответов на вопросы экзаменов.')).toBeInTheDocument();
  });

  it('a student of the exam container only: the week of answers, not «Начните с разбора первой лекции»', async () => {
    setTable('materials', () => ({ data: [] }));
    setTable('flashcard_progress', () => ({ data: [] }));
    setJournal([], []);
    answerDays.fetch.mockResolvedValue(examDays);
    renderProgress();
    expect(await screen.findByText('За 7 дней: 55 ответов на вопросы экзаменов.')).toBeInTheDocument();
    expect(screen.queryByText(/Начните с разбора первой лекции/)).toBeNull();
    expect(screen.getByText('За 30 дней: 95 ответов на вопросы экзаменов, занятия в 3 из 30 дней, сейчас 1 день подряд.')).toBeInTheDocument();
    expect(screen.queryByText('За 30 дней занятий не было.')).toBeNull();
  });

  it('a quiet week names the last day of study across every kind', async () => {
    setTable('study_sessions', () => ({ data: [{ date: '2026-09-20', cards_reviewed: 4 }] }));
    setJournal([], []);
    answerDays.fetch.mockResolvedValue([{ local_date: '2026-09-25', answers: 40 }]);
    renderProgress();
    expect(await screen.findByText('За 7 дней занятий не было. Последнее занятие было 25 сентября.')).toBeInTheDocument();
  });

  it('counts them in «Занятия по дням»: the sentence, the days, the days in a row and the columns', async () => {
    setTable('study_sessions', () => ({ data: [{ date: todayKey(), cards_reviewed: 5 }] }));
    answerDays.fetch.mockResolvedValue(examDays);
    renderProgress();
    // 3 October has cards, a test and the exam's questions: one day. 2 October a test, 1 October the exam's questions:
    // three days in a row (two without them). 25 September is the fourth day of study.
    expect(
      await screen.findByText('За 30 дней: 5 ответов на карточки, 95 ответов на вопросы экзаменов, 2 самопроверки, занятия в 4 из 30 дней, сейчас 3 дня подряд.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Ответы на карточки и вопросы экзаменов по дням; больше всего 40 — 25 сент.')).toBeInTheDocument();
    const days = document.querySelectorAll('.sf-bars-day');
    expect(days).toHaveLength(30);
    const today = days[29];
    expect(today.querySelector('.sf-bars-val')?.textContent).toBe('29');
    expect(Array.from(today.querySelectorAll('.pg-bar-part')).map((part) => part.getAttribute('data-kind'))).toEqual(['exams', 'cards']);
    expect(days[27].querySelector('.sf-bars-val')?.textContent).toBe('31');
    // The ink says what it counts; the screen readers' table has every kind apart.
    expect(Array.from(document.querySelectorAll('.pg-bar-keys li')).map((li) => plain(li.textContent))).toEqual(['на карточки', 'на вопросы экзаменов']);
    const table = screen.getByRole('table', { name: 'Ответов по дням' });
    expect(within(table).getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['День', 'На карточки', 'На билеты', 'На вопросы экзаменов']);
    const rows = within(table).getAllByRole('row');
    expect(rows[rows.length - 1].textContent).toBe('3 окт.5024');
  });

  it('names the ink «на билеты и вопросы экзаменов» when it holds both', async () => {
    setTable('study_sessions', () => ({ data: [{ date: todayKey(), cards_reviewed: 5 }] }));
    setJournal([...demoJournal, examAnswer('a'.repeat(32), '2026-10-03', true, 't1')], []);
    answerDays.fetch.mockResolvedValue(examDays);
    renderProgress();
    expect(
      await screen.findByText('За 30 дней: 5 ответов на карточки, 1 ответ на билеты, 95 ответов на вопросы экзаменов, занятия в 3 из 30 дней, сейчас 1 день подряд.'),
    ).toBeInTheDocument();
    expect(screen.getByText(/^Ответы на карточки, билеты и вопросы экзаменов по дням;/)).toBeInTheDocument();
    expect(Array.from(document.querySelectorAll('.pg-bar-keys li')).map((li) => plain(li.textContent))).toEqual(['на карточки', 'на билеты и вопросы экзаменов']);
    expect(document.querySelectorAll('.sf-bars-day')[29].querySelector('.sf-bars-val')?.textContent).toBe('30');
  });

  it('says in «Как считается» that they count and that a day counts once; without them, what it said before', async () => {
    const user = userEvent.setup();
    answerDays.fetch.mockResolvedValue(examDays);
    const view = renderProgress();
    await user.click(await screen.findByRole('button', { name: 'Как считается' }));
    expect(
      screen.getByText(/^«Занятия по дням» — ответы на карточки, на билеты и на вопросы экзаменов \(в занятиях и в «Как на экзамене»\) за\s+каждый день;/),
    ).toHaveTextContent(/День с ответами разных видов считается\s+один раз\.$/);
    view.unmount();

    answerDays.fetch.mockResolvedValue([]);
    renderProgress();
    await user.click(await screen.findByRole('button', { name: 'Как считается' }));
    expect(screen.getByText(/^«Занятия по дням» — ответы на карточки и на билеты за каждый день;/)).toBeInTheDocument();
    expect(screen.queryByText(/вопросы экзаменов/)).toBeNull();
  });

  it('a database without exam containers: the page as before, no error', async () => {
    setTable('study_sessions', () => ({ data: [{ date: todayKey(), cards_reviewed: 6 }] }));
    answerDays.fetch.mockRejectedValue(new ContainerApiError('unavailable', 'Не получилось.'));
    renderProgress();
    expect(await screen.findByText('За 7 дней: 6 ответов на карточки и 2 самопроверки.')).toBeInTheDocument();
    expect(screen.getByText('За 30 дней: 6 ответов на карточки, 2 самопроверки, занятия в 2 из 30 дней, сейчас 2 дня подряд.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a failed read: with exam containers the days say so and read again; without any, the page stays quiet', async () => {
    layer.containers = [{ id: 'c-1', title: 'Аккредитация' }];
    answerDays.fetch.mockRejectedValueOnce(new ContainerApiError('network', 'Нет сети.')).mockResolvedValue(examDays);
    const view = renderProgress();
    const section = (await screen.findByRole('heading', { name: 'Занятия по дням' })).closest('section') as HTMLElement;
    expect(await within(section).findByRole('alert')).toHaveTextContent(/^Ответы на вопросы экзаменов не загрузились, их дни здесь не учтены\./);
    expect(within(section).queryByText(/вопросы экзаменов,/)).toBeNull();
    await userEvent.setup().click(within(section).getByRole('button', { name: 'Попробовать ещё раз' }));
    expect(await within(section).findByText(/95 ответов на вопросы экзаменов/)).toBeInTheDocument();
    expect(within(section).queryByRole('alert')).toBeNull();
    // The week under the title counts them once they came.
    expect(screen.getByText('За 7 дней: 2 самопроверки и 55 ответов на вопросы экзаменов.')).toBeInTheDocument();
    view.unmount();

    layer.containers = [];
    answerDays.fetch.mockReset().mockRejectedValue(new ContainerApiError('network', 'Нет сети.'));
    renderProgress();
    const quiet = (await screen.findByRole('heading', { name: 'Занятия по дням' })).closest('section') as HTMLElement;
    expect(within(quiet).queryByRole('alert')).toBeNull();
  });

  it('the page waits for them before it draws, as for every other source (no layout shift)', async () => {
    let release: () => void = () => undefined;
    answerDays.fetch.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve(examDays);
        }),
    );
    renderProgress();
    expect(await screen.findByText('Загружаем страницу…')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Занятия по дням' })).toBeNull();
    release();
    expect(await screen.findByText('За 7 дней: 2 самопроверки и 55 ответов на вопросы экзаменов.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Занятия по дням' })).toBeInTheDocument();
  });

  it('a run made only of the exam’s questions is a run of days in a row', async () => {
    // A run made only of the exam's questions: 30 September – 3 October.
    setJournal([], []);
    answerDays.fetch.mockResolvedValue(['2026-09-30', '2026-10-01', '2026-10-02', '2026-10-03'].map((local_date) => ({ local_date, answers: 10 })));
    renderProgress();
    expect(await screen.findByText(/^За 30 дней: 40 ответов на вопросы экзаменов, занятия в 4 из 30 дней, сейчас 4 дня подряд\.$/)).toBeInTheDocument();
  });
});

describe('what only takes room is one tap away', () => {
  const day = (date: string | null, answered = false) => ({ date, answered });

  it('folds the exams that passed more than a week ago and the ones nobody has answered', () => {
    const rows = [day('2026-10-15'), day('2026-09-30', true), day(null, true), day('2026-09-10', true), day(null), day(null)];
    const split = splitExams(rows, (row) => row, '2026-10-03');
    expect(split.shown).toEqual(rows.slice(0, 3));
    expect(split.folded).toEqual(rows.slice(3));
    expect([split.past, split.untouched]).toEqual([1, 2]);
  });

  it('keeps one new exam in sight, and one exam when all of them passed', () => {
    expect(splitExams([day(null), day('2026-10-15')], (row) => row, '2026-10-03').folded).toEqual([]);
    const past = [day('2026-06-01', true), day('2026-01-10', true)];
    expect(splitExams(past, (row) => row, '2026-10-03').shown).toEqual([past[0]]);
    expect(splitExams([], (row: { date: null; answered: boolean }) => row, '2026-10-03').shown).toEqual([]);
  });

  it('puts them under one line that says why, with their cards inside', async () => {
    setTable('exams', () => ({
      data: [
        { id: 'e1', title: 'Макроэкономика', kind: 'exam', exam_date: '2026-10-15' },
        { id: 'e2', title: 'История', kind: 'exam', exam_date: '2026-06-01' },
        { id: 'e3', title: 'Физика', kind: 'exam', exam_date: null },
        { id: 'e4', title: 'Химия', kind: 'exam', exam_date: null },
      ],
    }));
    renderProgress();
    const summary = await screen.findByText(/^Ещё 3 экзамена/);
    expect(plain(summary.textContent)).toBe('Ещё 3 экзамена: 1 прошёл, 2 без ответов');
    const fold = summary.closest('details') as HTMLElement;
    expect(fold).not.toHaveAttribute('open');
    expect(within(fold).getAllByRole('link', { hidden: true }).map((link) => link.textContent)).toEqual(expect.arrayContaining(['История', 'Физика', 'Химия']));
    expect(fold.contains(screen.getByRole('link', { name: 'Макроэкономика' }))).toBe(false);
  });

  it('shows the first five lectures and folds the rest', async () => {
    setTable('materials', () => ({
      data: Array.from({ length: 9 }, (_, i) => ({
        id: `m${i + 1}`,
        title: `Лекция ${i + 1}`,
        subject: null,
        created_at: '2026-09-01T10:00:00Z',
        text_only: null,
        flashcards_json: [{ question: `В ${i}?`, answer: 'О' }],
        quiz: null,
      })),
    }));
    renderProgress();
    const summary = await screen.findByText(/^Ещё 4 лекции$/);
    const section = summary.closest('section') as HTMLElement;
    expect(section.querySelectorAll('.pg-lectures')[0].children).toHaveLength(5);
    expect((summary.closest('details') as HTMLElement).querySelectorAll('.pg-lec')).toHaveLength(4);
  });
});
