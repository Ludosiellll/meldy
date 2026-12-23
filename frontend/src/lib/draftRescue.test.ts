import { afterEach, describe, expect, it, vi } from 'vitest';
import { hasSheetCopy, keepOnSessionLost, onLastMoment, rescuedFor, sessionLost, sheetCopies, takeRescued, type SheetCopy } from './draftRescue';

const C = 'c-1';
const draft = { stem: 'Новый текст', options: [] };

afterEach(() => {
  window.sessionStorage.clear();
  vi.useRealTimers();
});

describe('draftRescue: drafts kept through a login that ran out', () => {
  it('keeps the draft of an editor holding changes when the session is lost, and gives it back once', () => {
    const stop = keepOnSessionLost(() => ({ containerId: C, itemId: 'i1', stamp: 's1', draft, at: Date.now() }));
    sessionLost();
    stop();
    expect(rescuedFor(C).map((kept) => kept.itemId)).toEqual(['i1']);
    expect(rescuedFor('other')).toEqual([]);
    expect(takeRescued(C, 'i1', 's1')).toEqual(draft);
    expect(takeRescued(C, 'i1', 's1')).toBeNull();
    expect(rescuedFor(C)).toEqual([]);
  });

  it('gives nothing back for a question changed since (another stamp), and forgets it', () => {
    const stop = keepOnSessionLost(() => ({ containerId: C, itemId: 'i1', stamp: 's1', draft, at: Date.now() }));
    sessionLost();
    stop();
    expect(takeRescued(C, 'i1', 's2')).toBeNull();
    expect(rescuedFor(C)).toEqual([]);
  });

  it('keeps nothing for an editor without changes, nor after it went', () => {
    const stopQuiet = keepOnSessionLost(() => null);
    const stopGone = keepOnSessionLost(() => ({ containerId: C, itemId: 'i2', stamp: 's', draft, at: Date.now() }));
    stopGone();
    sessionLost();
    stopQuiet();
    expect(rescuedFor(C)).toEqual([]);
    expect(window.sessionStorage.length).toBe(0);
  });

  it('keeps a new question not added yet under its own key, and several questions at once', () => {
    const stopA = keepOnSessionLost(() => ({ containerId: C, itemId: null, stamp: '', draft, at: 1_000 }));
    const stopB = keepOnSessionLost(() => ({ containerId: C, itemId: 'i3', stamp: 's', draft, at: 2_000 }));
    vi.useFakeTimers();
    vi.setSystemTime(5_000);
    sessionLost();
    stopA();
    stopB();
    expect(rescuedFor(C).map((kept) => kept.itemId)).toEqual([null, 'i3']);
    expect(takeRescued(C, null, '')).toEqual(draft);
  });

  it('drops a draft older than a day and ignores what is not a kept draft', () => {
    const stop = keepOnSessionLost(() => ({ containerId: C, itemId: 'i1', stamp: 's', draft, at: Date.now() - 25 * 60 * 60 * 1000 }));
    sessionLost();
    stop();
    expect(rescuedFor(C)).toEqual([]);
    window.sessionStorage.setItem('meldy_rescued_drafts', '{"c-1:i9": {"containerId": "c-1", "itemId": 7}}');
    expect(rescuedFor(C)).toEqual([]);
    window.sessionStorage.setItem('meldy_rescued_drafts', 'not json');
    expect(rescuedFor(C)).toEqual([]);
    expect(takeRescued(C, 'i9', 's')).toBeNull();
  });

  it('a saver that throws keeps nothing and stops no other', () => {
    const stopBad = keepOnSessionLost(() => {
      throw new Error('gone');
    });
    const stopGood = keepOnSessionLost(() => ({ containerId: C, itemId: 'i4', stamp: 's', draft, at: Date.now() }));
    sessionLost();
    stopBad();
    stopGood();
    expect(rescuedFor(C).map((kept) => kept.itemId)).toEqual(['i4']);
  });
});

describe('the unsent work of the new constructor', () => {
  const copy = (title: string): Omit<SheetCopy, 'v' | 'at'> => ({ base: { doc: {}, drafts: {} }, sent: null, doc: { title }, drafts: {}, was: {}, off: [] });
  const titles = (copies: SheetCopy[]) => copies.map(({ doc }) => (doc as { title: string }).title);
  /** The locks of a browser: held while the tab that took them lives. */
  function browser() {
    const held = new Set<string>();
    vi.stubGlobal('navigator', Object.create(navigator, { locks: { value: {
      request: async (name: string, work: () => Promise<void>) => { held.add(name); await work(); held.delete(name); },
      query: async () => ({ held: [...held].map((name) => ({ name })) }),
    } } }));
  }
  afterEach(() => { localStorage.clear(); vi.unstubAllGlobals(); });

  it('is taken over by the next tab once the first is closed, and forgotten when it is written down', async () => {
    browser();
    const first = sheetCopies('user', 'test');
    first.write(copy('Кислоты'));
    const second = sheetCopies('user', 'test');
    expect((await second.left()).copies).toEqual([]);
    first.close();
    await Promise.resolve();
    const { copies, forget } = await second.left();
    expect(titles(copies)).toEqual(['Кислоты']);
    expect(hasSheetCopy('test')).toBe(true);
    forget();
    expect([hasSheetCopy('test'), localStorage.length]).toEqual([false, 0]);
  });
  it('two tabs keep two records, the older one first; another person and another test see neither', async () => {
    vi.useFakeTimers();
    const [first, second] = [sheetCopies('user', 'test'), sheetCopies('user', 'test')];
    second.write(copy('Вторая'));
    vi.advanceTimersByTime(1000);
    first.write(copy('Первая'));
    expect(titles((await sheetCopies('user', 'test').left()).copies)).toEqual(['Вторая', 'Первая']);
    expect((await sheetCopies('other', 'test').left()).copies).toEqual([]);
    expect((await sheetCopies('user', 'test2').left()).copies).toEqual([]);
    first.write(null);
    expect(titles((await sheetCopies('user', 'test').left()).copies)).toEqual(['Вторая']);
  });
  it('drops what is older than a month or is no copy', async () => {
    vi.useFakeTimers();
    sheetCopies('user', 'test').write(copy('Старая'));
    localStorage.setItem('meldy_sheet:user:test:broken', '{');
    localStorage.setItem('meldy_sheet:user:test:other', '{"v":1,"at":1}');
    vi.advanceTimersByTime(31 * 24 * 60 * 60 * 1000);
    const { copies, forget } = await sheetCopies('user', 'test').left();
    expect(copies).toEqual([]);
    forget();
    expect(localStorage.length).toBe(0);
  });
  it('says so when the browser is full, and keeps what was there', async () => {
    const tab = sheetCopies('user', 'test');
    expect(tab.write(copy('Кислоты'))).toBe(true);
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError'); });
    expect(tab.write(copy('Кислоты и соли'))).toBe(false);
    full.mockRestore();
    expect(titles((await sheetCopies('user', 'test').left()).copies)).toEqual(['Кислоты']);
  });
  it('is written at the last moment: the tab goes, or the session ended', () => {
    const write = vi.fn();
    const forget = onLastMoment(write);
    window.dispatchEvent(new Event('pagehide'));
    sessionLost();
    expect(write).toHaveBeenCalledTimes(2);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(write).toHaveBeenCalledTimes(2);
    forget();
    window.dispatchEvent(new Event('pagehide'));
    expect(write).toHaveBeenCalledTimes(2);
  });
});
