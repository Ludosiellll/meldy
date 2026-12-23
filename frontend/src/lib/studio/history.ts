/**
 * «Отменить / Повторить» of the studio (Ctrl+Z / Ctrl+Shift+Z): a stack of whole documents, pure. A step is one change
 * of the page; typing into one block is one step while the keys keep coming (each within COALESCE_MS of the last one),
 * so Ctrl+Z takes back the word typed, not one letter. At most HISTORY_LIMIT steps back are kept.
 */
import type { TestDoc } from '../../types/testDoc';
import { sameValue } from './doc';

export const HISTORY_LIMIT = 100;
export const COALESCE_MS = 1000;

export interface DocHistory {
  readonly past: readonly TestDoc[];
  readonly present: TestDoc;
  readonly future: readonly TestDoc[];
  /** The coalescing key of the latest step (typing in one block), null for any other change. */
  readonly key: string | null;
  /** When the latest step was recorded (ms, the caller's clock). */
  readonly at: number;
}

/** A fresh history (a loaded document, or the one another tab saved after «Обновить»). */
export function startHistory(doc: TestDoc, at = 0): DocHistory {
  return { past: [], present: doc, future: [], key: null, at };
}

/** The key that makes typing into one field of one block a single step. */
export const typingKey = (blockId: string, field = 'text'): string => `type:${blockId}:${field}`;

const same = (a: TestDoc, b: TestDoc) => sameValue(a, b);

/**
 * The page changed to `doc` at `at` (ms). With a `key` equal to the latest step's, recorded within COALESCE_MS of it,
 * the change joins that step. Any new step drops what «Повторить» could bring back. A change to the same page records
 * nothing.
 */
export function record(history: DocHistory, doc: TestDoc, at: number, key: string | null = null): DocHistory {
  if (same(doc, history.present)) return history;
  if (key !== null && key === history.key && at >= history.at && at - history.at < COALESCE_MS) {
    return { ...history, present: doc, future: [], at };
  }
  const past = [...history.past, history.present];
  return { past: past.length > HISTORY_LIMIT ? past.slice(past.length - HISTORY_LIMIT) : past, present: doc, future: [], key, at };
}

/** The present page replaced without a step (ids of new questions bound after a save, say). */
export function amend(history: DocHistory, doc: TestDoc): DocHistory {
  return doc === history.present ? history : { ...history, present: doc };
}

export const canUndo = (history: DocHistory): boolean => history.past.length > 0;
export const canRedo = (history: DocHistory): boolean => history.future.length > 0;

export function undo(history: DocHistory): DocHistory {
  if (!canUndo(history)) return history;
  const past = history.past.slice(0, -1);
  return { past, present: history.past[history.past.length - 1], future: [history.present, ...history.future], key: null, at: history.at };
}

export function redo(history: DocHistory): DocHistory {
  if (!canRedo(history)) return history;
  return { past: [...history.past, history.present], present: history.future[0], future: history.future.slice(1), key: null, at: history.at };
}

// ─────────────────────────────────────────────── the sheet

/**
 * The same history for the new constructor, where one step may touch questions and the page together: it keeps whole
 * states of any kind, and lives outside React, so that a letter stays one redraw. `record` is called before a change
 * with the state as it was, which is taken only when a step begins (a letter joins the step before it).
 */
export interface Steps<T> {
  record: (was: () => T, at: number, key?: string | null) => void;
  /** The state to go to, or null at the end; `now` is what the way back leads to. */
  undo: (now: T) => T | null;
  redo: (now: T) => T | null;
  /** What was learned since (another tab's words) goes into every step: undoing one's own change must not undo theirs. */
  amend: (change: (state: T) => T) => void;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

export function createSteps<T>(limit = HISTORY_LIMIT): Steps<T> {
  let past: T[] = [];
  let future: T[] = [];
  let latest = { key: null as string | null, at: 0 };
  const travel = (from: T[], to: T[], now: T): T | null => {
    const there = from.pop();
    if (there === undefined) return null;
    to.push(now);
    latest = { key: null, at: 0 };
    return there;
  };
  return {
    record: (was, at, key = null) => {
      future = [];
      if (key !== null && key === latest.key && at >= latest.at && at - latest.at < COALESCE_MS) {
        latest = { key, at };
        return;
      }
      past.push(was());
      if (past.length > limit) past.shift();
      latest = { key, at };
    },
    undo: (now) => travel(past, future, now),
    redo: (now) => travel(future, past, now),
    amend: (change) => {
      past = past.map(change);
      future = future.map(change);
    },
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
  };
}
