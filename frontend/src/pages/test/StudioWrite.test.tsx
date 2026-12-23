import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ItemInput, TestItem } from '../../types/container';
import type { TestDoc } from '../../types/testDoc';

/**
 * Typing on a chosen question: the letters go into its text (they were lost), Space and Backspace leave it alone (they
 * turned the page and asked to delete it), «Удалить вопрос?» opens on the answer that keeps the question, and the
 * settings of the next block open at their top.
 */

const api = vi.hoisted(() => ({
  addItems: vi.fn(),
  updateItem: vi.fn(),
  deleteItem: vi.fn(),
  fetchTestDoc: vi.fn(),
  saveTestDoc: vi.fn(),
  state: { summary: null as unknown, items: null as unknown },
}));
vi.mock('../../api/containers', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../api/containers')>();
  return { ...real, addItems: api.addItems, updateItem: api.updateItem, deleteItem: api.deleteItem, reorderItems: vi.fn() };
});
vi.mock('../../api/testDocs', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../api/testDocs')>()), fetchTestDoc: api.fetchTestDoc, saveTestDoc: api.saveTestDoc }));
vi.mock('../../lib/containers/hooks', () => ({
  useContainerData: () => ({ data: { summary: api.state.summary, items: api.state.items, planInput: null, oralWithoutPoints: 0 }, loading: false, offline: false, unavailable: false, error: null, gone: false, reload: vi.fn() }),
}));
vi.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ user: null, session: null, loading: false }) }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: null, session: null, loading: false }) }));
vi.mock('../../lib/supabase', () => ({ supabase: { rpc: vi.fn(), storage: { from: vi.fn() }, from: vi.fn() } }));
vi.mock('../../api/quizzes', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../api/quizzes')>()), itemPercents: vi.fn(async () => []), listQuizzes: vi.fn(async () => []) }));
vi.mock('../../api/social', () => ({ getProfile: vi.fn(async () => ({ onboarding_status: {} })), markOnboardingTourSeen: vi.fn(async () => undefined) }));

import StudioPage from './StudioPage';
import { EDITOR } from '../../components/containers/copyImport';
import { item, subject, summary } from '../../components/containers/testkit/fixtures';
import { STUDIO } from '../../components/studio/copyStudio';
import { emptyDoc } from '../../lib/studio/doc';
import { DRAFT_WORDS } from '../../lib/studio/checker';

const EXAM = '11111111-2222-4333-8444-555555555555';
const SUBJ = '22222222-3333-4444-8555-666666666666';
const uid = (n: number) => `c0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const question = (n: number, stem: string): TestItem => item({ id: uid(n), container_id: EXAM, subject_id: SUBJ, position: n, file_no: String(n), stem, options: ['Вода', 'Соль', 'Сахар'], correct: [0] });
const Q1 = question(1, 'Что кипит при 100 °C?');
const Q2 = question(2, 'Что добывают в шахтах Солигорска?');

const block = (id: string) => document.querySelector<HTMLElement>(`[data-block="${id}"]`) as HTMLElement;
const last = () => Array.from(document.querySelectorAll<HTMLElement>('.st-block')).pop() as HTMLElement;
const side = () => screen.getByRole('complementary', { name: STUDIO.panelsLabel });
const stem = () => screen.getByLabelText<HTMLTextAreaElement>('Текст вопроса');
const marked = (field: HTMLTextAreaElement) => field.value.slice(field.selectionStart, field.selectionEnd);

function screenOf(width: number, height: number, touch: boolean) {
  vi.stubGlobal('innerWidth', width);
  vi.stubGlobal('innerHeight', height);
  window.matchMedia = ((query: string) => ({
    matches: query.includes('hover: hover') ? !touch : /max-width:\s*(\d+)/.test(query) ? width <= Number(/max-width:\s*(\d+)/.exec(query)?.[1]) : false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
}

async function openStudio(blocks?: TestDoc['blocks']) {
  const doc: TestDoc = {
    ...emptyDoc('Минералы'),
    layout: 'one_page',
    blocks: blocks ?? [
      { type: 'heading', id: 'head00000001', text: 'Часть первая', size: 'l' },
      { type: 'question', id: 'qblock000001', item_id: Q1.id, points: 1, required: false },
      { type: 'question', id: 'qblock000002', item_id: Q2.id, points: 1, required: false },
    ],
  };
  api.fetchTestDoc.mockResolvedValue({ container_id: EXAM, doc, rev: 3, updated_at: '2026-12-20T08:00:00Z' });
  render(
    <MemoryRouter initialEntries={[`/exams/c/${EXAM}/studio`]}>
      <Routes>
        <Route path="/exams/c/:id/studio" element={<StudioPage />} />
      </Routes>
    </MemoryRouter>,
  );
  if (doc.blocks.length > 0) await waitFor(() => expect(document.querySelectorAll('.st-block')).toHaveLength(doc.blocks.length));
  else await waitFor(() => expect(document.querySelector('.st-start')).not.toBeNull());
}

const realMatchMedia = window.matchMedia;
beforeEach(() => {
  screenOf(1440, 900, false);
  api.state.summary = summary({ id: EXAM, title: 'Минералы', exam_date: null, subjects: [subject({ id: SUBJ, title: 'Вопросы', exam_date: null, oral: null, topic_titles: [], topics: [] })], owner: { members: 0, doubts_open: 0, links: [] } });
  api.state.items = new Map([Q1, Q2].map((row) => [row.id, row]));
  let made = 0;
  api.addItems.mockReset().mockImplementation(async (subjectId: string, inputs: ItemInput[]) => [
    { subject_id: subjectId, added: inputs.length, in_container: 9, items: inputs.map((input) => ({ ref: input.ref, id: `aaaaaaaa-bbbb-4ccc-8ddd-${String((made += 1)).padStart(12, '0')}`, position: 50 + made })) },
  ]);
  api.updateItem.mockReset().mockImplementation(async (id: string) => ({ id, rev: 2, rev_changed: false, doubts_resolved: 0 }));
  api.deleteItem.mockReset().mockResolvedValue(undefined);
  api.saveTestDoc.mockReset().mockImplementation(async (_id: string, _doc: TestDoc, rev: number) => ({ rev: rev + 1, updated_at: '2026-12-20T08:00:01Z' }));
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.unstubAllGlobals();
  window.matchMedia = realMatchMedia;
});

describe('keys on a chosen question', () => {
  it('Space and Backspace leave it alone: nothing is asked, nothing goes, the page stays', async () => {
    await openStudio();
    fireEvent.click(block('qblock000001'));
    // A key the page took (its default prevented) neither scrolls nor goes back.
    expect(fireEvent.keyDown(block('qblock000001'), { key: ' ', code: 'Space' })).toBe(false);
    expect(fireEvent.keyDown(block('qblock000001'), { key: 'Backspace' })).toBe(false);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(document.querySelectorAll('.st-block')).toHaveLength(3);
    expect(api.deleteItem).not.toHaveBeenCalled();
  });

  it('Delete asks, and the next key press keeps the question: the focus is on «Оставить»', async () => {
    const user = userEvent.setup();
    await openStudio();
    await user.click(block('qblock000001'));
    await user.keyboard('{Delete}');
    expect(within(screen.getByRole('alertdialog')).getByRole('button', { name: STUDIO.removeNo })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(block('qblock000001')).toBeInTheDocument();
    expect(block('qblock000001')).toHaveFocus();
    expect(api.deleteItem).not.toHaveBeenCalled();
  });

  it('Escape closes the question «Удалить?», and the focus comes back to the block', async () => {
    const user = userEvent.setup();
    await openStudio();
    await user.click(block('qblock000002'));
    await user.keyboard('{Delete}');
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(block('qblock000002')).toHaveFocus();
  });

  it('a letter goes into the question’s text, after its words', async () => {
    const user = userEvent.setup();
    await openStudio();
    await user.click(block('qblock000001'));
    await user.keyboard('Да');
    expect(stem()).toHaveFocus();
    expect(stem()).toHaveValue(`${Q1.stem}Да`);
  });

  it('a letter opens the question’s settings when «Оформление» stood there', async () => {
    const user = userEvent.setup();
    await openStudio();
    await user.click(block('qblock000001'));
    await user.click(within(side()).getByRole('tab', { name: STUDIO.panels.design }));
    block('qblock000001').focus();
    await user.keyboard('Ы');
    expect(stem()).toHaveValue(`${Q1.stem}Ы`);
  });

  it('a letter typed over a question that waits for an answer about the open one does not go into the open one', async () => {
    const user = userEvent.setup();
    await openStudio();
    await user.click(block('qblock000001'));
    await user.keyboard('!');
    await user.click(block('qblock000002'));
    await user.keyboard('ф');
    expect(stem()).toHaveValue(`${Q1.stem}!`);
  });

  it('Ctrl and a letter stay a command; a heading keeps its own keys', async () => {
    await openStudio();
    fireEvent.click(block('qblock000001'));
    block('qblock000001').focus();
    fireEvent.keyDown(block('qblock000001'), { key: 'c', code: 'KeyC', ctrlKey: true });
    expect(block('qblock000001')).toHaveFocus();
    fireEvent.click(block('head00000001'));
    fireEvent.keyDown(block('head00000001'), { key: 'Backspace' });
    expect(document.querySelectorAll('.st-block')).toHaveLength(2);
  });
});

describe('the settings column', () => {
  /** The column scrolled down, as after the last field of a long question. */
  const down = () => {
    side().scrollTop = 420;
    expect(side().scrollTop).toBe(420);
  };

  it('starts at its top for the question chosen, and for another panel', async () => {
    await openStudio();
    fireEvent.click(block('qblock000001'));
    down();
    fireEvent.click(block('qblock000002'));
    expect(stem()).toHaveValue(Q2.stem);
    expect(side().scrollTop).toBe(0);
    down();
    fireEvent.click(within(side()).getByRole('tab', { name: STUDIO.panels.result }));
    expect(side().scrollTop).toBe(0);
  });

  it('stays where it is while the same question is changed, and while «Проверка» goes through the questions', async () => {
    await openStudio();
    fireEvent.click(block('qblock000001'));
    down();
    fireEvent.click(within(side()).getByRole('button', { name: STUDIO.pointsMore }));
    expect(side().scrollTop).toBe(420);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(STUDIO.check) }));
    down();
    fireEvent.click(block('qblock000002'));
    expect(side().scrollTop).toBe(420);
  });
});

describe('a question just added', () => {
  it('from the palette: the cursor is in its text, the sample words are marked, typing replaces them', async () => {
    const user = userEvent.setup();
    await openStudio();
    await user.click(within(screen.getByRole('complementary', { name: STUDIO.palette })).getByRole('button', { name: STUDIO.qtypes.single }));
    await waitFor(() => expect(document.querySelectorAll('.st-block')).toHaveLength(4));
    await waitFor(() => expect(stem()).toHaveFocus());
    expect(marked(stem())).toBe(DRAFT_WORDS.stem);
    expect(last()).toHaveAttribute('data-selected');
    await user.keyboard('Чем чистят медь?');
    expect(stem()).toHaveValue('Чем чистят медь?');
  });

  it('Ctrl+Z before anything is typed takes it back, as any other block just added', async () => {
    const user = userEvent.setup();
    await openStudio();
    await user.click(within(screen.getByRole('complementary', { name: STUDIO.palette })).getByRole('button', { name: STUDIO.qtypes.single }));
    await waitFor(() => expect(stem()).toHaveFocus());
    // The page takes the key: the browser's own undo has nothing to do in a field nobody typed in.
    expect(fireEvent.keyDown(stem(), { key: 'я', code: 'KeyZ', ctrlKey: true })).toBe(false);
    await waitFor(() => expect(document.querySelectorAll('.st-block')).toHaveLength(3));
  });

  it('once something was typed Ctrl+Z is the field’s own, the words taken back and the question saved included', async () => {
    const user = userEvent.setup();
    await openStudio();
    await user.click(within(screen.getByRole('complementary', { name: STUDIO.palette })).getByRole('button', { name: STUDIO.qtypes.single }));
    await waitFor(() => expect(stem()).toHaveFocus());
    const undo = () => fireEvent.keyDown(stem(), { key: 'z', code: 'KeyZ', ctrlKey: true });
    await user.keyboard('Чем чистят медь?');
    expect(undo()).toBe(true);
    fireEvent.change(stem(), { target: { value: DRAFT_WORDS.stem } });
    expect(undo()).toBe(true);
    await user.type(stem(), '!');
    await user.click(within(side()).getByRole('button', { name: 'Сохранить' }));
    await within(side()).findByText(STUDIO.editorSaved);
    expect(undo()).toBe(true);
    // Nor is the page undone from another question's text.
    await user.click(block('qblock000001'));
    expect(undo()).toBe(true);
    expect(document.querySelectorAll('.st-block')).toHaveLength(4);
  });

  it('a text with gaps: the words are marked, its gap stays', async () => {
    const user = userEvent.setup();
    await openStudio();
    await user.click(within(screen.getByRole('complementary', { name: STUDIO.palette })).getByRole('button', { name: STUDIO.qtypes.cloze }));
    await waitFor(() => expect(stem()).toHaveFocus());
    expect(marked(stem())).toBe(DRAFT_WORDS.stem);
    await user.keyboard('Медь чистят');
    expect(stem()).toHaveValue('Медь чистят ___');
  });

  it('the first question of an empty test: the same', async () => {
    const user = userEvent.setup();
    api.state.items = new Map();
    await openStudio([]);
    await user.click(within(document.querySelector<HTMLElement>('.st-start') as HTMLElement).getByRole('button', { name: STUDIO.qtypes.truefalse }));
    await waitFor(() => expect(stem()).toHaveFocus());
    expect(marked(stem())).toBe(DRAFT_WORDS.statement);
  });

  it('while the open question holds changes, its own answer comes first; then the cursor goes to the new one', async () => {
    const user = userEvent.setup();
    await openStudio();
    await user.click(block('qblock000001'));
    await user.keyboard('!');
    await user.click(within(screen.getByRole('complementary', { name: STUDIO.palette })).getByRole('button', { name: STUDIO.qtypes.single }));
    await waitFor(() => expect(document.querySelectorAll('.st-block')).toHaveLength(4));
    expect(stem()).toHaveValue(`${Q1.stem}!`);
    await user.click(within(side()).getByRole('button', { name: 'Не сохранять' }));
    await waitFor(() => expect(stem()).toHaveValue(DRAFT_WORDS.stem));
    expect(stem()).toHaveFocus();
  });

  it('on a touch screen the settings open without the keyboard', async () => {
    screenOf(390, 844, true);
    const user = userEvent.setup();
    await openStudio();
    await user.click(screen.getByRole('button', { name: STUDIO.palette }));
    await user.click(within(screen.getByRole('dialog', { name: STUDIO.palette })).getByRole('button', { name: STUDIO.qtypes.single }));
    const sheet = await screen.findByRole('dialog', { name: STUDIO.panelsLabel });
    expect(within(sheet).getByLabelText('Текст вопроса')).not.toHaveFocus();
    expect(sheet).toHaveFocus();
  });
});

describe('the answer of a new question', () => {
  it('the palette’s «0» is no answer until the author writes one; a «0» of theirs is', async () => {
    const user = userEvent.setup();
    api.state.items = new Map();
    await openStudio([]);
    await user.click(within(screen.getByRole('complementary', { name: STUDIO.palette })).getByRole('button', { name: STUDIO.qtypes.number }));
    await waitFor(() => expect(stem()).toHaveFocus());
    await user.keyboard('Чему равен синус нуля?');
    const number = () => within(side()).getByLabelText('Верное число');
    expect(number()).toHaveValue('');
    expect(within(side()).getByText(EDITOR.noAnswer)).toBeInTheDocument();
    await user.click(within(side()).getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(api.updateItem).toHaveBeenLastCalledWith(expect.any(String), { stem: 'Чему равен синус нуля?' }));
    expect(await within(last()).findByText(STUDIO.hints.questionSampleKey)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: STUDIO.send })).toBeDisabled();

    await user.type(number(), '0');
    expect(within(side()).queryByText(EDITOR.noAnswer)).toBeNull();
    await user.click(within(side()).getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(api.updateItem).toHaveBeenLastCalledWith(expect.any(String), { answers: ['0'] }));
    await waitFor(() => expect(screen.getByRole('button', { name: STUDIO.send })).toBeEnabled());
    expect(number()).toHaveValue('0');
    expect(within(last()).queryByText(STUDIO.hints.questionSampleKey)).toBeNull();
  });

  it.each([
    ['short', EDITOR.forms, 'Столица Беларуси?', 'Минск'],
    ['number', 'Верное число', 'Сколько рёбер у куба?', '12'],
    ['cloze', 'Пропуск 1: верные ответы', 'Медь плавится при', '1085 °C'],
  ] as const)('%s: its first answer saved, the question is saved: nothing goes twice, another block opens at once', async (type, label, text, answer) => {
    const user = userEvent.setup();
    await openStudio();
    await user.click(within(screen.getByRole('complementary', { name: STUDIO.palette })).getByRole('button', { name: STUDIO.qtypes[type] }));
    await waitFor(() => expect(stem()).toHaveFocus());
    await user.keyboard(text);
    const field = () => within(side()).getByLabelText(label);
    await user.type(field(), answer);
    const save = () => within(side()).getByRole('button', { name: 'Сохранить' });
    await user.click(save());
    await waitFor(() => expect(api.updateItem).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({ answers: [answer] })));
    await within(side()).findByText(STUDIO.editorSaved);
    expect(save()).toBeDisabled();
    expect(document.querySelector('.st-bar')?.textContent).not.toMatch(/не сохран/i);
    await user.click(block('qblock000001'));
    expect(stem()).toHaveValue(Q1.stem);
    expect(api.updateItem).toHaveBeenCalledTimes(1);
  });
});
