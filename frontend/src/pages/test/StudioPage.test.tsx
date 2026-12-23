import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSheet, type FakeSheet, type SheetExample } from '../../components/studio/testkit/fakeSheet';
import { EXAMPLES } from '../../components/studio/testkit/examples';

const now = vi.hoisted(() => ({ read: {} as Record<string, unknown> }));
vi.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('../../components/studio/useSheetData', () => ({ useSheetData: () => now.read }));
vi.mock('./OldStudio', () => ({ default: () => <p>прежний вид</p> }));

import StudioPage from './StudioPage';

const ready = (from: SheetExample): FakeSheet => {
  const data = createFakeSheet(from);
  now.read = { phase: 'ready', data, error: null, again: vi.fn() };
  return data;
};
const rest = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
async function open(search = '', id = 'test-1') {
  render(<MemoryRouter initialEntries={[`/exams/c/${id}/studio${search}`]}><Routes><Route path="/exams/c/:id/studio" element={<StudioPage />} /><Route path="*" element={<p>другая страница</p>} /></Routes></MemoryRouter>);
  await rest();
}
const tab = () => document.querySelector<HTMLElement>('.kf')?.dataset.tabNow;
const openNow = () => document.querySelector<HTMLElement>('[data-open]')?.dataset.id ?? null;

beforeEach(() => { vi.useFakeTimers(); Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1100 }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('the addresses of the constructor', () => {
  it('opens on the sheet; the title of the tab is the name of the test', async () => {
    ready(EXAMPLES.chemistry10());
    await open();
    expect(tab()).toBe('write');
    expect(document.title).toContain('Кислоты и основания, 9 Б');
  });
  it('?view=list opens the contents, ?view=text the text, ?block= the question', async () => {
    const data = ready(EXAMPLES.chemistry10());
    const { id } = data.get().doc.blocks[6];
    await open('?view=list');
    expect(document.querySelector('[data-toc]')).not.toBeNull();
    cleanup();
    await open('?view=text');
    expect(tab()).toBe('text');
    cleanup();
    await open(`?block=${id}`);
    expect(openNow()).toBe(id);
    cleanup();
    await open('?block=gone');
    expect([tab(), openNow()]).toEqual(['write', null]);
  });
  it('comes back to the question it was left at', async () => {
    const data = ready(EXAMPLES.chemistry10());
    const { id } = data.get().doc.blocks[3];
    await open(`?block=${id}`);
    cleanup();
    await open();
    expect(openNow()).toBe(id);
  });
  it('?old=1 is the constructor as it was', async () => {
    ready(EXAMPLES.empty());
    await open('?old=1');
    await rest();
    expect(screen.getByText('прежний вид')).toBeTruthy();
    expect(document.querySelector('.kf')).toBeNull();
  });
});

describe('before there is a test to show', () => {
  it('says it is opening, that it is gone, and what to do when it did not open', async () => {
    now.read = { phase: 'loading', data: null, error: null, again: vi.fn() };
    await open();
    expect(screen.getByRole('status').textContent?.replace(/\u00a0/g, ' ')).toMatch(/^Открываем/);
    cleanup();
    now.read = { phase: 'gone', data: null, error: null, again: vi.fn() };
    await open();
    expect(screen.getByRole('link').getAttribute('href')).toBe('/exams');
    cleanup();
    const again = vi.fn();
    now.read = { phase: 'error', data: null, error: 'Нет связи.', again };
    await open();
    expect(screen.getByRole('alert').textContent).toContain('Нет связи.');
    fireEvent.click(screen.getByRole('button'));
    expect(again).toHaveBeenCalledTimes(1);
  });
});
