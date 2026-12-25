import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContainerApiError, createContainer, setContainerKind } from '../../../api/containers';
import { sheetCopies } from '../../../lib/draftRescue';
import { typed } from '../../../lib/studio/sheetModel';
import { memoryServer, type MemoryServer } from './testkit/memoryServer';
import { newTest } from './newTest';
import { openSheet } from './openSheet';

vi.mock('../../../api/containers', async (original) => ({ ...(await original<object>()), createContainer: vi.fn(), setContainerKind: vi.fn(async () => undefined) }));

const ID = '00000000-0000-4000-8000-000000000007';
const SUBJECT = '00000000-0000-4000-8000-0000000000b7';
const rest = (ms = 3000) => vi.advanceTimersByTimeAsync(ms);
let server: MemoryServer;
const open = async () => {
  const onMade = vi.fn();
  const sheet = await openSheet(newTest({ serverOf: () => server, copiesOf: (id) => sheetCopies('u1', id), onMade }));
  await rest(0);
  return { ...sheet, onMade };
};

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  server = memoryServer({ containerId: ID });
  vi.mocked(createContainer).mockReset().mockResolvedValue({ container_id: ID, subjects: [{ id: SUBJECT, position: 1, title: 'Вопросы' }] } as never);
  vi.mocked(setContainerKind).mockClear();
});
afterEach(() => { vi.useRealTimers(); });

describe('a test that is not made yet', () => {
  it('leaves nothing behind while nothing is written, an empty question or not', async () => {
    const { data, close, onMade } = await open();
    expect(data.get().save).toEqual({ kind: 'empty' });
    data.addQuestion('single', 0);
    await rest();
    expect(data.get().save).toEqual({ kind: 'empty' });
    await close();
    expect(createContainer).not.toHaveBeenCalled();
    expect(onMade).not.toHaveBeenCalled();
    expect(Object.keys(localStorage)).toEqual([]);
  });
  it('is made by the first word, once, as a test, and goes on as any other', async () => {
    const { data, onMade } = await open();
    const id = data.addQuestion('single', 0)!;
    data.edit(id, (draft) => typed(draft, 'stem', 'Сколько'), 'stem');
    await rest();
    expect(createContainer).toHaveBeenCalledTimes(1);
    expect(setContainerKind).toHaveBeenCalledWith(ID, 'test');
    expect(onMade).toHaveBeenCalledWith(ID);
    expect(data.get().testId).toBe(ID);
    expect(server.stored?.drafts).toMatchObject({ parts: [{ block: { draft: { stem: 'Сколько' } } }] });
    data.setHead({ title: 'Проценты, 7 А' }, 'title');
    await rest();
    expect(server.title).toBe('Проценты, 7 А');
    data.edit(id, (draft) => ({ ...draft, options: [{ text: '1', pictures: [] }, { text: '2', pictures: [] }], correct: [0] }));
    data.leave(id);
    await rest();
    expect(server.calls.find((call) => call.name === 'add')?.args[0]).toBe(SUBJECT);
    expect(createContainer).toHaveBeenCalledTimes(1);
    // And emptied again it is still the same test: what was wiped is wiped on the server too.
    data.setHead({ title: '' }, 'title');
    data.remove(id);
    await rest();
    expect(server.stored?.doc.blocks).toEqual([]);
  });
  it('ready questions make it too, and a picture asks for its id', async () => {
    const { data } = await open();
    data.addReady([{ ref: 'a:1', stem: 'Сколько?', options: ['1', '2'], correct: [0] }], 0);
    await rest();
    expect(server.rowsById.size).toBe(1);
    expect(await data.ownId()).toBe(ID);
    expect(createContainer).toHaveBeenCalledTimes(1);
  });
  it('without a network the words wait in the browser, and the next new test finds them', async () => {
    vi.mocked(createContainer).mockRejectedValue(new ContainerApiError('network', 'Нет связи', { status: 0 }));
    const first = await open();
    first.data.setHead({ title: 'Проценты' }, 'title');
    await rest();
    expect(first.data.get().save.kind).toBe('offline');
    await first.close();
    vi.mocked(createContainer).mockResolvedValue({ container_id: ID, subjects: [{ id: SUBJECT, position: 1, title: 'Вопросы' }] } as never);
    const second = await open();
    await rest();
    expect(second.data.get().doc.title).toBe('Проценты');
    expect(server.title).toBe('Проценты');
    expect(Object.keys(localStorage)).toEqual([]);
  });
});
