/**
 * The drafts of question editors kept through a login that ends by itself (release 52's open point: the session ran out
 * — the refresh failed, or the account signed out in another tab — and the sign-in page took the place of the page,
 * with the question's changes not saved). An open editor holding changes registers here (keepOnSessionLost); when
 * AuthContext hears a sign-out the app did not ask for, it calls sessionLost() before the page goes, and every such
 * editor's draft is written to this tab's sessionStorage (it lives through the sign-in page and Google's round trip in
 * the same tab, and goes with the tab). Back on the page, the editor of that question takes its draft (takeRescued) when
 * the question is still as it was, and the page says which question waits (rescuedFor). «Выйти» from the account menu
 * is the author's own choice and keeps nothing (the leave check asked first). A draft older than a day is dropped.
 */

const KEY = 'meldy_rescued_drafts';
const LOST = 'meldy:session-lost';
const DAY_MS = 24 * 60 * 60 * 1000;

export interface RescuedDraft {
  containerId: string;
  /** null — a new question not added yet. */
  itemId: string | null;
  /** The question as it was when the editor opened it (the editor's stamp): a question changed since takes nothing. */
  stamp: string;
  draft: unknown;
  at: number;
}

type Saver = () => RescuedDraft | null;

const savers = new Set<Saver>();
let listening = false;

const keyOf = (containerId: string, itemId: string | null) => `${containerId}:${itemId ?? 'new'}`;
const isObj = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function isRescued(value: unknown): value is RescuedDraft {
  return (
    isObj(value) &&
    typeof value.containerId === 'string' &&
    (value.itemId === null || typeof value.itemId === 'string') &&
    typeof value.stamp === 'string' &&
    typeof value.at === 'number' &&
    isObj(value.draft)
  );
}

function read(now = Date.now()): Record<string, RescuedDraft> {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (!isObj(parsed)) return {};
    const out: Record<string, RescuedDraft> = {};
    for (const [key, value] of Object.entries(parsed)) if (isRescued(value) && now - value.at < DAY_MS) out[key] = value;
    return out;
  } catch {
    return {};
  }
}

function write(all: Record<string, RescuedDraft>): void {
  try {
    if (Object.keys(all).length === 0) window.sessionStorage.removeItem(KEY);
    else window.sessionStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // storage full or blocked: nothing more can be kept
  }
}

/** Every registered editor holding changes writes its draft now. */
export function rescueNow(): void {
  if (savers.size === 0) return;
  const all = read();
  for (const saver of savers) {
    let kept: RescuedDraft | null = null;
    try {
      kept = saver();
    } catch {
      kept = null;
    }
    if (kept) all[keyOf(kept.containerId, kept.itemId)] = kept;
  }
  write(all);
}

/** An open editor: `saver` gives its draft while it holds changes (null otherwise). The returned function takes it back. */
export function keepOnSessionLost(saver: Saver): () => void {
  if (!listening && typeof window !== 'undefined') {
    window.addEventListener(LOST, rescueNow);
    listening = true;
  }
  savers.add(saver);
  return () => {
    savers.delete(saver);
  };
}

/** The session ended without the app asking (AuthContext): the open editors keep their drafts before the page goes. */
export function sessionLost(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(LOST));
}

/** The kept draft of a question, taken out of the store: only while the question is as it was (`stamp`). */
export function takeRescued(containerId: string, itemId: string | null, stamp: string): unknown | null {
  if (typeof window === 'undefined') return null;
  const all = read();
  const key = keyOf(containerId, itemId);
  const kept = all[key];
  if (!kept) return null;
  delete all[key];
  write(all);
  return kept.stamp === stamp ? kept.draft : null;
}

/** The questions of an exam with a kept draft (oldest first): the page says they wait. */
export function rescuedFor(containerId: string): RescuedDraft[] {
  if (typeof window === 'undefined') return [];
  return Object.values(read())
    .filter((kept) => kept.containerId === containerId)
    .sort((a, b) => a.at - b.at);
}

// ─────────────────────────────────────────────── the new constructor: what the server has not taken yet

/**
 * The sheet's unsent work (components/studio/data): written at every pause and when the tab is closed, until the server
 * has it all. It outlives the tab, so it lies in localStorage: one record per person, test and tab, because two tabs
 * open on one test must not write over each other. A record is taken over by the next tab that opens the test, unless
 * the tab that wrote it is still open — each holds a lock with the name of its record as long as it lives.
 */
export interface SheetCopy {
  v: 1;
  at: number;
  /** The page as it was last saved and as it stands here (null: the same); raw, the reader makes them safe. */
  base: { doc: unknown; drafts: unknown };
  /** The page that was on its way when this was written. */
  sent: { doc: unknown; drafts: unknown } | null;
  doc: unknown;
  drafts: unknown;
  /** By the row's id, or by the ref of a new question: the words the changes were written over, and those that were sent without an answer heard. */
  was: Record<string, { draft?: unknown; sent?: unknown }>;
  /** Questions taken off the page whose rows are still there, by the row's id or the ref. */
  off: string[];
}
const SHEET = 'meldy_sheet';
const MONTH_MS = 30 * DAY_MS;

const isCopy = (value: unknown): value is SheetCopy =>
  isObj(value) && value.v === 1 && typeof value.at === 'number' && isObj(value.base) && isObj(value.was) && Array.isArray(value.off) && (value.sent === null || isObj(value.sent)) && 'doc' in value && 'drafts' in value;

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null; // blocked: there is no copy, and nothing else changes
  }
}
function keysOf(store: Storage, prefix: string): string[] {
  return Array.from({ length: store.length }, (_, at) => store.key(at) ?? '').filter((key) => key.startsWith(prefix));
}
/** The records of tabs that are open now; without the locks of the browser every other tab counts as closed. */
async function openTabs(): Promise<Set<string>> {
  try {
    const { held = [] } = await window.navigator.locks.query();
    return new Set(held.map((lock) => lock.name ?? ''));
  } catch {
    return new Set();
  }
}

export interface SheetCopies {
  /** Null: the server has everything. False: the browser did not keep it. */
  write: (copy: Omit<SheetCopy, 'v' | 'at'> | null) => boolean;
  /** What closed tabs left, the oldest first. `forget` once this tab has written it down as its own. */
  left: () => Promise<{ copies: SheetCopy[]; forget: () => void }>;
  /** The tab is done with the test. */
  close: () => void;
}

export function sheetCopies(owner: string, testId: string): SheetCopies {
  const store = typeof window === 'undefined' ? null : storage();
  const prefix = `${SHEET}:${owner}:${testId}:`;
  const own = `${prefix}${Math.random().toString(36).slice(2, 12)}`;
  let release: () => void = () => undefined;
  try {
    void window.navigator.locks.request(own, () => new Promise<void>((done) => { release = done; })).catch(() => undefined);
  } catch {
    // no locks in this browser
  }
  return {
    write: (copy) => {
      if (!store) return false;
      if (!copy) {
        store.removeItem(own);
        return true;
      }
      try {
        store.setItem(own, JSON.stringify({ v: 1, at: Date.now(), ...copy } satisfies SheetCopy));
        return true;
      } catch {
        return false; // full: what was written before stays
      }
    },
    left: async () => {
      if (!store) return { copies: [], forget: () => undefined };
      const open = await openTabs();
      const keys = keysOf(store, prefix).filter((key) => key !== own && !open.has(key));
      const copies = keys.flatMap((key): SheetCopy[] => {
        try {
          const copy: unknown = JSON.parse(store.getItem(key) ?? 'null');
          return isCopy(copy) && Date.now() - copy.at < MONTH_MS ? [copy] : [];
        } catch {
          return [];
        }
      });
      return { copies: copies.sort((a, b) => a.at - b.at), forget: () => keys.forEach((key) => store.removeItem(key)) };
    },
    close: () => release(),
  };
}
/** Something of this test lies in the browser now: said to those who leave with words that were not sent. */
export function hasSheetCopy(testId: string): boolean {
  const store = storage();
  return store !== null && keysOf(store, `${SHEET}:`).some((key) => key.includes(`:${testId}:`));
}
/** The session ended without the app asking, or the tab goes: the last moment to write a copy. */
export function onLastMoment(write: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const hidden = () => { if (document.visibilityState === 'hidden') write(); };
  window.addEventListener('pagehide', write);
  window.addEventListener(LOST, write);
  document.addEventListener('visibilitychange', hidden);
  return () => {
    window.removeEventListener('pagehide', write);
    window.removeEventListener(LOST, write);
    document.removeEventListener('visibilitychange', hidden);
  };
}
