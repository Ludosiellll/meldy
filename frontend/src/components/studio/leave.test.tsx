import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mayLeave } from '../../lib/leaveCheck';
import { sheetCopies } from '../../lib/draftRescue';
import type { SheetData } from '../../types/sheet';
import { openSheet } from './data/openSheet';
import { onServer, TEST_ID } from './data/testkit/onServer';
import LeaveSheet from './data/LeaveSheet';
import { useSheetLeave } from './leave';
import { EXAMPLES } from './testkit/examples';

/** Leaving the constructor: what was written goes first, and only what cannot go is asked about. */
const rest = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const dialog = () => screen.queryByRole('dialog')?.textContent ?? null;
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

function Page({ data, went }: { data: SheetData; went: (to: string) => void }) {
  const navigate = useNavigate();
  const question = useSheetLeave(data, (to) => { went(to); navigate(to); });
  return <><a href="/exams">К тестам</a>{question ? <LeaveSheet {...question} /> : null}</>;
}
async function open({ copies = true } = {}) {
  const { server, meta } = onServer(EXAMPLES.chemistry5());
  const { data } = await openSheet({ server, meta, copies: copies ? sheetCopies('user', TEST_ID) : null });
  const went = vi.fn();
  render(<MemoryRouter initialEntries={['/exams/c/1/studio']}><Page data={data} went={went} /></MemoryRouter>);
  await rest();
  const title = (words: string) => act(() => data.setHead({ title: words }, 'title'));
  const leave = async () => { fireEvent.click(screen.getByText('К тестам')); await rest(); };
  return { data, server, went, title, leave };
}
/** Whether the browser would ask before the tab is closed. */
const holdsTab = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('leaving the constructor', () => {
  it('asks nothing when everything is saved, or can be on the way out', async () => {
    const { server, went, title, leave } = await open();
    expect(holdsTab()).toBe(false);
    title('Кислоты');
    expect(holdsTab()).toBe(true);
    await leave();
    expect([dialog(), server.stored?.doc.title]).toEqual([null, 'Кислоты']);
    expect(went.mock.calls).toEqual([['/exams']]);
  });
  it('says there is no network and where the words are; «Остаться» stays, «Выйти» goes', async () => {
    const { server, went, title, leave } = await open();
    server.fault = () => 'offline';
    title('Кислоты');
    await leave();
    expect(dialog()?.replace(/\u00a0/g, ' ')).toContain('Нет связи. Последние правки останутся в этом браузере.');
    press('Остаться');
    expect([dialog(), went.mock.calls.length]).toEqual([null, 0]);
    await leave();
    press('Выйти');
    await rest();
    expect(went).toHaveBeenCalledWith('/exams');
  });
  it('does not promise a copy the browser did not keep', async () => {
    const { server, title, leave } = await open({ copies: false });
    server.fault = () => 'offline';
    title('Кислоты');
    await leave();
    expect(dialog()?.replace(/\u00a0/g, ' ')).toContain('Если выйти, последние правки пропадут.');
  });
  it('saves and goes on «Сохранить и выйти», or by itself once the network is back', async () => {
    for (const byItself of [false, true]) {
      const { server, went, title, leave } = await open();
      server.fault = () => 'offline';
      title('Кислоты');
      await leave();
      server.fault = () => null;
      if (byItself) await rest(6000);
      else { press('Сохранить и выйти'); await rest(); }
      expect([dialog(), server.stored?.doc.title]).toEqual([null, 'Кислоты']);
      expect(went).toHaveBeenCalledTimes(1);
      cleanup();
    }
  });
  it('does not stand silent while a slow save is on its way', async () => {
    const { server, went, title, leave } = await open();
    server.pause = 3000;
    title('Кислоты');
    await leave();
    expect(dialog()).toBeNull();
    await rest(1100);
    expect(dialog()).toContain('Сохраняем тест');
    expect(screen.queryByRole('button', { name: 'Сохранить и выйти' })).toBeNull();
    await rest(6000);
    expect([dialog(), went.mock.calls.length]).toEqual([null, 1]);
  });
  it('holds «Выйти» of the account menu the same way', async () => {
    const { server, title } = await open();
    expect(await mayLeave()).toBe(true);
    title('Кислоты');
    let gone = mayLeave();
    await rest();
    expect(await gone).toBe(true);
    server.fault = () => 'offline';
    title('Соли');
    gone = mayLeave();
    await rest();
    press('Остаться');
    expect(await gone).toBe(false);
  });
});
