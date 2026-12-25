import { act, cleanup, renderHook } from '@testing-library/react';
import { StrictMode, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContainerSummary } from '../../types/container';
import { subject, summary } from '../containers/testkit/fixtures';
import { onServer, TEST_ID, type OnServer } from './data/testkit/onServer';
import { EXAMPLES } from './testkit/examples';

const now = vi.hoisted(() => ({ read: {} as Record<string, unknown>, server: null as unknown }));
vi.mock('../../lib/containers/hooks', () => ({ useContainerData: () => now.read }));
vi.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'user' } }) }));
vi.mock('./data/sheetServer', () => ({ sheetServer: () => now.server }));

import { useSheetData } from './useSheetData';

const rest = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const wrapper = ({ children }: { children: ReactNode }) => <StrictMode><MemoryRouter>{children}</MemoryRouter></StrictMode>;
const about = (more: Partial<ContainerSummary> = {}) => summary({ id: TEST_ID, title: 'Кислоты и основания, 9 Б', kind: 'test', role: 'owner', subjects: [subject({ id: '00000000-0000-4000-8000-0000000000a1' })], ...more });
const read = (more: object = {}, of: ContainerSummary | null = about()) => ({ data: of && { summary: of, items: new Map() }, loading: !of, offline: false, unavailable: false, error: null, reload: vi.fn(), ...more });
const open = () => renderHook(() => useSheetData(TEST_ID), { wrapper });
let base: OnServer;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  base = onServer(EXAMPLES.chemistry5());
  now.server = base.server;
  now.read = read();
});
afterEach(async () => { cleanup(); await vi.advanceTimersByTimeAsync(5000); vi.useRealTimers(); });

describe('useSheetData', () => {
  it('gives one object for the life of the page, and draws nothing itself when a letter is typed', async () => {
    let drawn = 0;
    const { result, rerender } = renderHook(() => { drawn += 1; return useSheetData(TEST_ID); }, { wrapper });
    expect(result.current.phase).toBe('loading');
    await rest(10);
    expect(result.current).toMatchObject({ phase: 'ready', error: null });
    const { data } = result.current;
    expect(data?.get()).toMatchObject({ testId: TEST_ID, exam: false, questions: { size: 5 } });
    now.read = read();
    rerender();
    await rest(10);
    expect(result.current.data).toBe(data);
    drawn = 0;
    act(() => data!.setHead({ title: 'Кислоты' }, 'title'));
    await rest(3000);
    expect([drawn, base.server.stored?.doc.title]).toEqual([0, 'Кислоты']);
  });
  it('sends what is left when the page is left, and the next one opens on it', async () => {
    const first = open();
    await rest(10);
    act(() => first.result.current.data!.setHead({ title: 'Кислоты' }, 'title'));
    base.server.pause = 300;
    first.unmount();
    const second = open();
    await rest(3000);
    expect(base.server.stored?.doc.title).toBe('Кислоты');
    expect(second.result.current.data?.get().doc.title).toBe('Кислоты');
  });
  it('is not for a test of someone else, nor for one that is gone', async () => {
    now.read = read({}, about({ role: 'member' }));
    const other = open();
    await rest(10);
    expect(other.result.current).toMatchObject({ phase: 'gone', data: null });
    now.read = { ...read({}, null), loading: false, error: 'Нет такого теста', gone: true };
    other.rerender();
    expect(other.result.current.phase).toBe('gone');
    now.read = read();
    base.server.fault = () => ({ code: 'P0002' });
    other.rerender();
    await rest(10);
    expect(other.result.current.phase).toBe('gone');
    expect(base.server.calls.some((call) => call.name === 'save')).toBe(false);
  });
  it('says why it did not open, and opens on «ещё раз» or when the network is back', async () => {
    base.server.fault = () => ({ code: 'XX000' });
    const { result } = open();
    await rest(10);
    expect(result.current).toMatchObject({ phase: 'error', error: expect.stringMatching(/./) });
    base.server.fault = () => 'offline';
    act(() => result.current.again());
    await rest(10);
    expect(result.current).toMatchObject({ phase: 'error', error: expect.stringContaining('Нет связи') });
    base.server.fault = () => null;
    act(() => { window.dispatchEvent(new Event('online')); });
    await rest(10);
    expect(result.current.phase).toBe('ready');
  });
  it('does not open a test out of the browser’s memory for writing', async () => {
    now.read = read({ offline: true });
    const { result } = open();
    await rest(10);
    expect(result.current).toMatchObject({ phase: 'error', data: null });
    expect(base.server.calls).toEqual([]);
  });
});
