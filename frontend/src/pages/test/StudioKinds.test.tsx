import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ItemInput, TestItem } from '../../types/container';
import type { TestDoc } from '../../types/testDoc';

/**
 * The studio with a question of every kind, against a server that keeps the rules of container_items_add: a copy and a
 * deletion taken back bring the question whole (a number, a match and a text with gaps came back without their key — the
 * server refused them, and the question was gone).
 */

const api = vi.hoisted(() => ({
  addItems: vi.fn(),
  updateItem: vi.fn(),
  deleteItem: vi.fn(),
  reorderItems: vi.fn(),
  fetchTestDoc: vi.fn(),
  saveTestDoc: vi.fn(),
  state: { summary: null as unknown, items: null as unknown },
}));
vi.mock('../../api/containers', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../api/containers')>();
  return { ...real, addItems: api.addItems, updateItem: api.updateItem, deleteItem: api.deleteItem, reorderItems: api.reorderItems };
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
import { ContainerApiError } from '../../api/containers';
import { subject, summary } from '../../components/containers/testkit/fixtures';
import { EVERY_KIND, refusedItem } from '../../components/containers/testkit/kinds';
import { STUDIO } from '../../components/studio/copyStudio';
import { emptyDoc } from '../../lib/studio/doc';

const EXAM = '11111111-2222-4333-8444-555555555555';
const SUBJ = '22222222-3333-4444-8555-666666666666';
const kinds = Object.keys(EVERY_KIND);
const uid = (at: number) => `c0000000-0000-4000-8000-${String(at + 1).padStart(12, '0')}`;
const blockId = (at: number) => `qblock${String(at + 1).padStart(6, '0')}`;
const ROWS: TestItem[] = kinds.map((kind, at) => ({ ...EVERY_KIND[kind], id: uid(at), container_id: EXAM, subject_id: SUBJ, position: at + 1, file_no: String(at + 1), images: null, flags: [] }));

const frame = (id: string) => document.querySelector<HTMLElement>(`[data-block="${id}"]`) as HTMLElement;
const order = () => Array.from(document.querySelectorAll<HTMLElement>('.st-block')).map((node) => node.dataset.block);
const saying = () => document.querySelector('.st-page > p.sr-only[role="status"]');
const sent = (call = 0) => api.addItems.mock.calls[call][1][0] as ItemInput;

/** What the question itself is, without the names of its row. */
const content = ({ stem, options, correct, answers, kind, key_source, code, keep_order, explanation, points, tolerance, unit, partial, material_ids }: TestItem) => ({
  stem, options, correct, kind, key_source, code, keep_order, explanation, points,
  ...(answers.length > 0 ? { answers } : {}),
  ...(tolerance ? { tolerance } : {}),
  ...(unit ? { unit } : {}),
  ...(partial ? { partial } : {}),
  ...(material_ids?.length ? { material_ids } : {}),
});

async function openStudio() {
  const doc: TestDoc = { ...emptyDoc('Все виды'), layout: 'one_page', blocks: ROWS.map((row, at) => ({ type: 'question', id: blockId(at), item_id: row.id, points: 1, required: false })) };
  api.fetchTestDoc.mockResolvedValue({ container_id: EXAM, doc, rev: 3, updated_at: '2026-12-20T08:00:00Z' });
  render(
    <MemoryRouter initialEntries={[`/exams/c/${EXAM}/studio`]}>
      <Routes>
        <Route path="/exams/c/:id/studio" element={<StudioPage />} />
      </Routes>
    </MemoryRouter>,
  );
  await waitFor(() => expect(order()).toHaveLength(ROWS.length));
}

/** The question of block `at` deleted (the author says yes), and its row gone. */
async function removeQuestion(at: number) {
  fireEvent.keyDown(frame(blockId(at)), { key: 'Delete' });
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: STUDIO.removeYes }));
  await waitFor(() => expect(api.deleteItem).toHaveBeenCalledWith(uid(at)));
  expect(order()).not.toContain(blockId(at));
}

beforeEach(() => {
  api.state.summary = summary({ id: EXAM, title: 'Все виды', exam_date: null, subjects: [subject({ id: SUBJ, title: 'Вопросы', exam_date: null, oral: null, topic_titles: [], topics: [] })], owner: { members: 0, doubts_open: 0, links: [] } });
  api.state.items = new Map(ROWS.map((row) => [row.id, row]));
  let made = 0;
  api.addItems.mockReset().mockImplementation(async (subjectId: string, inputs: ItemInput[]) => {
    const why = inputs.map(refusedItem).find((reason) => reason !== null);
    if (why) throw new ContainerApiError('22023', 'invalid item', { status: 400, detail: `item 1: ${why}` });
    return [{ subject_id: subjectId, added: inputs.length, in_container: 20, items: inputs.map((input) => ({ ref: input.ref, id: `aaaaaaaa-bbbb-4ccc-8ddd-${String((made += 1)).padStart(12, '0')}`, position: 50 + made })) }];
  });
  api.updateItem.mockReset().mockImplementation(async (id: string) => ({ id, rev: 2, rev_changed: false, doubts_resolved: 0 }));
  api.deleteItem.mockReset().mockResolvedValue(undefined);
  api.saveTestDoc.mockReset().mockImplementation(async (_id: string, _doc: TestDoc, rev: number) => ({ rev: rev + 1, updated_at: '2026-12-20T08:00:01Z' }));
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('a question of every kind, copied and brought back', () => {
  it.each(kinds.map((kind, at) => [kind, at] as const))('%s: Ctrl+D makes the same question', async (_, at) => {
    await openStudio();
    fireEvent.click(frame(blockId(at)));
    fireEvent.keyDown(frame(blockId(at)), { key: 'd', code: 'KeyD', ctrlKey: true });
    await waitFor(() => expect(order()).toHaveLength(ROWS.length + 1));
    expect(order().indexOf(blockId(at))).toBe(at);
    expect(sent()).toMatchObject(content(ROWS[at]));
  });

  it.each(kinds.map((kind, at) => [kind, at] as const))('%s: deleted and brought back with Ctrl+Z', async (_, at) => {
    await openStudio();
    await removeQuestion(at);
    fireEvent.keyDown(window, { key: 'z', code: 'KeyZ', ctrlKey: true });
    await waitFor(() => expect(within(frame(blockId(at))).getAllByText(ROWS[at].stem.split('___')[0].trim(), { exact: false })[0]).toBeInTheDocument());
    expect(sent()).toMatchObject(content(ROWS[at]));
    expect(saying()).not.toHaveTextContent(STUDIO.rowFailed);
  });

  it('an essay whose lecture was deleted meanwhile comes back without it, and the author is told', async () => {
    const real = api.addItems.getMockImplementation() as (subjectId: string, inputs: ItemInput[]) => Promise<unknown>;
    api.addItems.mockImplementation(async (subjectId: string, inputs: ItemInput[]) => {
      if (inputs[0].material_ids) throw new ContainerApiError('22023', 'invalid item', { status: 400, detail: 'item 1: material_ids' });
      return real(subjectId, inputs);
    });
    const at = kinds.indexOf('essay');
    await openStudio();
    await removeQuestion(at);
    fireEvent.keyDown(window, { key: 'z', code: 'KeyZ', ctrlKey: true });
    await waitFor(() => expect(saying()).toHaveTextContent(STUDIO.lecturesDropped));
    expect(within(frame(blockId(at))).getByText(ROWS[at].stem)).toBeInTheDocument();
    expect(api.addItems).toHaveBeenCalledTimes(2);
    expect(sent(1)).toMatchObject({ kind: 'essay', stem: ROWS[at].stem });
  });
});

describe('a number’s tolerance and unit', () => {
  it('once saved, the question is saved: another block opens without «не сохранено»', async () => {
    const at = kinds.indexOf('number');
    await openStudio();
    fireEvent.click(frame(blockId(at)));
    const side = screen.getByRole('complementary', { name: STUDIO.panelsLabel });
    fireEvent.change(within(side).getByLabelText('Допуск, ±'), { target: { value: '0,3' } });
    fireEvent.change(within(side).getByLabelText('Единица'), { target: { value: 'g' } });
    fireEvent.click(within(side).getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(api.updateItem).toHaveBeenCalledWith(uid(at), { tolerance: '0.3', unit: 'g' }));
    await within(side).findByText(STUDIO.editorSaved);
    fireEvent.click(frame(blockId(0)));
    expect(within(side).getByLabelText('Текст вопроса')).toHaveValue(ROWS[0].stem);
  });
});
