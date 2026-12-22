import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SheetQuestion } from '../lib/exams/cheatSheet';
import type { OralAttemptPayload } from '../lib/oral/oralPersistence';

const mocks = vi.hoisted(() => ({
  fetchSheet: vi.fn(),
  startSheetWrite: vi.fn(async () => undefined),
  loadExamBundle: vi.fn(),
  fetchSheetEvents: vi.fn(),
  saveOralAttempt: vi.fn(),
}));
vi.mock('../lib/supabase', () => ({ supabase: {} }));
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'user-1' }, loading: false }) }));
vi.mock('../api/cheatSheet', () => ({
  fetchSheet: mocks.fetchSheet,
  startSheetWrite: mocks.startSheetWrite,
  getSheetWrite: () => IDLE,
  subscribeSheetWrites: () => () => undefined,
}));
vi.mock('../api/exams', () => ({ loadExamBundle: mocks.loadExamBundle }));
vi.mock('../api/learning', () => ({ fetchSheetEvents: mocks.fetchSheetEvents }));
vi.mock('../lib/oral/oralPersistence', () => ({ saveOralAttempt: mocks.saveOralAttempt }));

import ExamWrite, { pointBody } from './ExamWrite';

const IDLE = { examId: 'e1', phase: 'idle', done: 0, total: 0, written: 0, failed: 0, unverifiable: 0, busy: 0, capped: 0, limit: false, results: {}, message: null, seq: 0, stopping: false };
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function question(n: number, subject: string, withPoints = true): SheetQuestion {
  return {
    question_id: uuid(n),
    position: n,
    label: String(n),
    section: null,
    text: `Вопрос ${n} про ${subject}?`,
    question_hash: n.toString(16).padStart(32, '0'),
    coverage: 'full',
    coverage_method: 'lexical',
    coverage_reason: '',
    missing_note: '',
    rubric: withPoints
      ? {
          rubric_id: uuid(1000 + n),
          built_at: '2026-12-01T10:00:00Z',
          coverage: 'full',
          coverage_note: '',
          materials: [{ key: 'M1', material_id: uuid(5000), title: subject }],
          points: [1, 2].map((k) => ({ id: `p${k}`, title: `Пункт ${k} вопроса ${n}`, short: '', essential: true, source_quote: `Текст пункта ${k} вопроса ${n}.`, source_ids: [] })),
          origin: 'answer',
        }
      : null,
  };
}

const QUESTIONS = [question(1, 'Ботаника'), question(2, 'Зоология'), question(3, 'Ботаника'), question(4, 'Зоология')];

function sheet(questions = QUESTIONS, extra: Record<string, unknown> = {}) {
  return { examId: 'e1', mappingState: 'done', questions, toWrite: 0, units: 0, unwritable: 0, job: null, ...extra };
}

function bundle(extra: Record<string, unknown> = {}) {
  return {
    exam: {
      id: 'e1',
      title: 'Аккредитация',
      kind: 'exam',
      exam_date: null,
      ticket_layout: { mode: 'fixed', per_ticket: 2, tickets: [{ number: 1, question_ids: [uuid(1), uuid(2)] }, { number: 2, question_ids: [uuid(3), uuid(4)] }] },
      ...extra,
    },
    questions: [],
    materialIds: [],
  };
}

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/exams/e1/write']}>
      <Routes>
        <Route path="/exams/:id/write" element={<ExamWrite />} />
        <Route path="*" element={<p>другая страница</p>} />
      </Routes>
    </MemoryRouter>,
  );

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const mark = (point: string, word: string) => fireEvent.click(within(screen.getByRole('group', { name: point })).getByRole('button', { name: word }));

beforeEach(() => {
  mocks.fetchSheet.mockReset().mockResolvedValue(sheet());
  mocks.loadExamBundle.mockReset().mockResolvedValue(bundle());
  mocks.fetchSheetEvents.mockReset().mockResolvedValue([]);
  mocks.saveOralAttempt.mockReset().mockResolvedValue({ sessionId: 's', duplicate: false, events: 3, mistakesAdded: 0, mistakesExisting: 0, cardAdded: false });
  mocks.startSheetWrite.mockClear();
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('«Письменная подготовка»', () => {
  it('opens when the page is mounted twice in a row', async () => {
    render(
      <StrictMode>
        <MemoryRouter initialEntries={['/exams/e1/write']}>
          <Routes>
            <Route path="/exams/:id/write" element={<ExamWrite />} />
          </Routes>
        </MemoryRouter>
      </StrictMode>,
    );
    expect(await screen.findByText('4 новых вопроса')).toBeInTheDocument();
  });

  it('says what today holds and how a question is learnt', async () => {
    renderPage();
    expect(await screen.findByText('4 новых вопроса')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Письменная подготовка' })).toBeInTheDocument();
    expect(screen.getByText(/Сначала ответ учится по одному пункту, потом вспоминается целиком\. Вопрос выучен, когда вы вспомнили все его пункты в два разных дня/)).toBeInTheDocument();
    expect(screen.getByText('Выучено 0 из 4')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'К экзамену' })).toHaveAttribute('href', '/exams/e1');
    // progress by subject, as the answers' files name them
    const subjects = screen.getByRole('heading', { name: 'По предметам' }).parentElement!;
    expect(within(subjects).getAllByRole('listitem').map((row) => row.textContent)).toEqual(['Ботаника0 из 2', 'Зоология0 из 2']);
  });

  it('a new question is read, learnt point by point and recalled whole after the others; every checked answer is saved by its points', async () => {
    mocks.fetchSheet.mockResolvedValue(sheet(QUESTIONS.slice(0, 2)));
    renderPage();
    await screen.findByText('2 новых вопроса');
    press('Начать');
    // reading the first answer
    expect(screen.getByText('Вопрос 1 из 2')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Вопрос 1 про Ботаника?' })).toBeInTheDocument();
    expect(screen.getByText('Текст пункта 1 вопроса 1.')).toBeInTheDocument();
    press('Учить по пунктам');
    // point by point: the plan stays on the screen, the point's words are closed until asked for
    expect(screen.getByRole('heading', { name: 'Пункт 1 из 2' })).toBeInTheDocument();
    expect(screen.getByText('Пункт 2 вопроса 1')).toBeInTheDocument();
    expect(screen.getByText('Вспомните, что в этом пункте.')).toBeInTheDocument();
    expect(screen.queryByText('Текст пункта 1 вопроса 1.')).toBeNull();
    press('Показать');
    expect(screen.getByText('Текст пункта 1 вопроса 1.')).toBeInTheDocument();
    // not remembered: the point comes again after the other one
    press('Ещё раз');
    expect(screen.getByRole('heading', { name: 'Пункт 2 из 2' })).toBeInTheDocument();
    press('Показать');
    press('Помню');
    expect(screen.getByRole('heading', { name: 'Пункт 1 из 2' })).toBeInTheDocument();
    expect(screen.queryByText('Текст пункта 1 вопроса 1.')).toBeNull();
    press('Показать');
    press('Помню');
    // the second answer; a student who knows it goes on without the points
    expect(screen.getByRole('heading', { level: 2, name: 'Вопрос 2 про Зоология?' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Прочитайте ответ' })).toBeInTheDocument();
    press('Уже знаю');
    // the first, whole, from memory: the answer is not on the screen; the plan is one press away
    expect(screen.getByRole('heading', { level: 2, name: 'Вопрос 1 про Ботаника?' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Вспомните весь ответ' })).toBeInTheDocument();
    expect(screen.queryByText('Текст пункта 1 вопроса 1.')).toBeNull();
    press('Показать план ответа');
    expect(screen.getByText('Пункт 1 вопроса 1')).toBeInTheDocument();
    expect(screen.queryByText('Текст пункта 1 вопроса 1.')).toBeNull();
    press('Проверить себя');
    // every point needs its mark before the answer can be saved
    expect(screen.getByRole('button', { name: 'Дальше' })).toBeDisabled();
    mark('Пункт 1 вопроса 1', 'Помню');
    mark('Пункт 2 вопроса 1', 'Частично');
    await act(async () => press('Дальше'));
    const first = mocks.saveOralAttempt.mock.calls[0] as [string, OralAttemptPayload];
    expect(first[0]).toBe('user-1');
    expect(first[1]).toMatchObject({ exam_question_id: uuid(1), rubric_id: uuid(1001), input: 'text', make_card: false, followup: null });
    expect(first[1].points.map((point) => [point.id, point.status])).toEqual([
      ['p1', 'covered'],
      ['p2', 'partial'],
    ]);
    // the point not remembered in full is gone through once more right away
    expect(await screen.findByRole('heading', { name: 'Повторите, что не вспомнили' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Вопрос 1 про Ботаника?' })).toBeInTheDocument();
    press('Показать');
    expect(screen.getByText('Текст пункта 2 вопроса 1.')).toBeInTheDocument();
    expect(screen.queryByText('Текст пункта 1 вопроса 1.')).toBeNull();
    press('Помню');
    // the second: a point left out is gone through too, and the question comes back at the end of the run
    expect(screen.getByRole('heading', { level: 2, name: 'Вопрос 2 про Зоология?' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Вспомните весь ответ' })).toBeInTheDocument();
    press('Проверить себя');
    mark('Пункт 1 вопроса 2', 'Не помню');
    mark('Пункт 2 вопроса 2', 'Помню');
    expect(screen.getByText('Этот вопрос вернётся в конце занятия.')).toBeInTheDocument();
    await act(async () => press('Дальше'));
    expect(await screen.findByRole('heading', { name: 'Повторите, что не вспомнили' })).toBeInTheDocument();
    press('Показать');
    press('Помню');
    expect(screen.getByRole('heading', { name: 'Вспомните весь ответ' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Вопрос 2 про Зоология?' })).toBeInTheDocument();
    press('Проверить себя');
    mark('Пункт 1 вопроса 2', 'Помню');
    mark('Пункт 2 вопроса 2', 'Помню');
    await act(async () => press('Готово'));
    expect(mocks.saveOralAttempt).toHaveBeenCalledTimes(3);
    // the end: what was remembered, by each question's last answer, and what was not
    expect(await screen.findByRole('heading', { name: 'Занятие окончено' })).toBeInTheDocument();
    expect(screen.getByText(/Вы вспомнили 3 из 4 пунктов\./)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Что повторить' })).toBeInTheDocument();
    expect(screen.getByText('Пункт 2 вопроса 1')).toBeInTheDocument();
    // the page reads the answers again for the new plan
    await waitFor(() => expect(mocks.fetchSheetEvents.mock.calls.length).toBeGreaterThanOrEqual(2));
    press('К плану на сегодня');
    expect(await screen.findByRole('heading', { name: 'Сегодня' })).toBeInTheDocument();
  });

  it('new questions go in groups: two are learnt, then recalled, and only then the next two are read', async () => {
    renderPage();
    await screen.findByText('4 новых вопроса');
    press('Начать');
    expect(screen.getByRole('heading', { name: 'Прочитайте ответ' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Вопрос 1 про Ботаника?' })).toBeInTheDocument();
    press('Уже знаю');
    expect(screen.getByRole('heading', { level: 2, name: 'Вопрос 2 про Зоология?' })).toBeInTheDocument();
    press('Уже знаю');
    // the first two are recalled before the third is read
    for (const n of [1, 2]) {
      expect(screen.getByRole('heading', { name: 'Вспомните весь ответ' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 2, name: new RegExp(`^Вопрос ${n} про`) })).toBeInTheDocument();
      expect(screen.getByText(`Вопрос ${n} из 4`)).toBeInTheDocument();
      press('Проверить себя');
      mark(`Пункт 1 вопроса ${n}`, 'Помню');
      mark(`Пункт 2 вопроса ${n}`, 'Помню');
      await act(async () => press('Дальше'));
    }
    expect(await screen.findByRole('heading', { name: 'Прочитайте ответ' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Вопрос 3 про Ботаника?' })).toBeInTheDocument();
  });

  it('a ticket is the exam’s own, with its clock; its questions are written first and then checked one by one', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Билет на 25 минут' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Билет №'), { target: { value: '2' } });
    press('Открыть');
    expect(screen.getByText('Билет № 2')).toBeInTheDocument();
    expect(screen.getByRole('timer')).toHaveTextContent(/Осталось 2[45]:\d\d/);
    const sheetList = screen.getAllByRole('listitem').map((row) => row.textContent);
    expect(sheetList).toEqual(['БотаникаВопрос 3 про Ботаника?', 'ЗоологияВопрос 4 про Зоология?']);
    press('Проверить ответы');
    expect(screen.getByText('Билет № 2 · Вопрос 1 из 2')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Отметьте, что вы написали' })).toBeInTheDocument();
    mark('Пункт 1 вопроса 3', 'Написано');
    mark('Пункт 2 вопроса 3', 'Написано');
    await act(async () => press('Дальше'));
    await screen.findByText('Билет № 2 · Вопрос 2 из 2');
    mark('Пункт 1 вопроса 4', 'Написано');
    mark('Пункт 2 вопроса 4', 'Пропущено');
    await act(async () => press('Готово'));
    // a ticket is not repeated on a missed point: it ends as the exam would
    expect(await screen.findByRole('heading', { name: 'Билет № 2 проверен' })).toBeInTheDocument();
    expect(mocks.saveOralAttempt).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/Написано 3 из 4 пунктов\. Время: \d+:\d\d/)).toBeInTheDocument();
  });

  it('keeps the marks when a save fails and lets the student try again', async () => {
    mocks.fetchSheet.mockResolvedValue(sheet(QUESTIONS.slice(0, 1)));
    mocks.fetchSheetEvents.mockResolvedValue([]);
    mocks.saveOralAttempt.mockRejectedValueOnce(new Error('network'));
    renderPage();
    await screen.findByText('1 новый вопрос');
    press('Начать');
    press('Уже знаю');
    press('Проверить себя');
    mark('Пункт 1 вопроса 1', 'Помню');
    mark('Пункт 2 вопроса 1', 'Помню');
    await act(async () => press('Готово'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Результат не сохранился. Проверьте связь.');
    expect(within(screen.getByRole('group', { name: 'Пункт 1 вопроса 1' })).getByRole('button', { name: 'Помню' })).toHaveAttribute('aria-pressed', 'true');
    await act(async () => press('Попробовать ещё раз'));
    expect(await screen.findByRole('heading', { name: 'Занятие окончено' })).toBeInTheDocument();
    // one answer, one id: the retry is the same attempt
    const ids = mocks.saveOralAttempt.mock.calls.map((call) => (call[1] as OralAttemptPayload).attempt_id);
    expect(ids[0]).toBe(ids[1]);
  });

  it('offers to prepare the points when they are not there yet, and says it is free for a file with answers', async () => {
    mocks.fetchSheet.mockResolvedValue(sheet([question(1, 'Ботаника', false), question(2, 'Ботаника', false)], { toWrite: 2, units: 0 }));
    renderPage();
    expect(await screen.findByText(/Пункты ответа ещё не подготовлены: 2 вопроса\. Ответы уже есть в вашем файле, это бесплатно\./)).toBeInTheDocument();
    press('Подготовить пункты');
    expect(mocks.startSheetWrite).toHaveBeenCalledWith('e1');
    expect(screen.queryByRole('heading', { name: 'Сегодня' })).toBeNull();
  });

  it('says so when the questions could not be read', async () => {
    mocks.fetchSheet.mockRejectedValue(new Error('offline'));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Не получилось загрузить вопросы.');
    mocks.fetchSheet.mockResolvedValue(sheet());
    press('Попробовать ещё раз');
    expect(await screen.findByText('4 новых вопроса')).toBeInTheDocument();
  });
});

describe('the exam’s day has come and gone (22.12)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 22, 9, 0, 0) });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('the day after: names the day, plans nothing by the date, and training starts as before', async () => {
    mocks.loadExamBundle.mockResolvedValue(bundle({ exam_date: '2026-12-21' }));
    renderPage();
    expect(await screen.findByText('Экзамен прошёл 21 декабря')).toBeInTheDocument();
    expect(screen.queryByText(/сегодня/i)).toBeNull();
    expect(screen.getByRole('heading', { name: 'Тренировка' })).toBeInTheDocument();
    expect(screen.getByText('4 новых вопроса')).toBeInTheDocument();
    expect(screen.getByText('Плана по дням больше нет, но заниматься можно дальше.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Случайный билет' })).toBeEnabled();
    expect(screen.getByRole('heading', { name: 'По предметам' })).toBeInTheDocument();
    press('Начать');
    expect(await screen.findByText('Вопрос 1 из 4')).toBeInTheDocument();
  });

  it('names a credit by its kind', async () => {
    mocks.loadExamBundle.mockResolvedValue(bundle({ kind: 'credit', exam_date: '2026-12-20' }));
    renderPage();
    expect(await screen.findByText('Зачёт прошёл 20 декабря')).toBeInTheDocument();
  });

  it('on the day itself: «Экзамен сегодня» and the day’s plan', async () => {
    mocks.loadExamBundle.mockResolvedValue(bundle({ exam_date: '2026-12-22' }));
    renderPage();
    expect(await screen.findByText('Экзамен сегодня')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Сегодня' })).toBeInTheDocument();
  });
});

describe('a point’s text under its heading', () => {
  it('does not say the heading twice', () => {
    expect(pointBody('Парадигмы', 'Парадигмы: объектная и процедурная.')).toBe('Объектная и процедурная.');
    // a definition keeps its term: «C# — язык…» is the sentence itself
    expect(pointBody('C#', 'C# — язык платформы .NET.')).toBe('C# — язык платформы .NET.');
    expect(pointBody('Виды', 'Виды:')).toBe('Виды:');
    expect(pointBody('Пункт', '')).toBe('Пункт');
  });
});
