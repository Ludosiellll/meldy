import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ComponentProps } from 'react';
import { useLocation } from 'react-router-dom';
import { hasSheetCopy } from '../../lib/draftRescue';
import { setLeaveCheck } from '../../lib/leaveCheck';
import type { SaveLine, SheetData } from '../../types/sheet';
import { sheetWords } from './copySheet';
import type LeavePrompt from './LeavePrompt';

/**
 * Leaving the studio while something is not saved asks first (owner, 04.11: «если выйти по стрелке, ничего не
 * меняется»). The app runs on BrowserRouter, which has no blocker (useBlocker needs a data router), so the studio holds
 * the ways out itself while `active`:
 *
 * - a click on a link of this site that goes to another address (the studio's «Назад», the app's top line and tabs, any
 *   other in-app link), caught before the router's own handler (the capture phase) — a click with a modifier, a link to
 *   another site, a new tab or a download goes as usual;
 * - the browser's «Назад» and «Вперёд»: the move is taken back at once (the router never hears of it; the history's
 *   index, React Router's `idx` in history.state, says how far it went) and asked about; going on replays it;
 * - closing or reloading the tab: the browser's own question (beforeunload).
 *
 * `ask` gets the step; `go(step)` (from useLeaveGuard) takes it without asking again.
 */

export type LeaveStep = { kind: 'link'; to: string } | { kind: 'history'; delta: number };

const indexOf = (state: unknown): number | null => {
  const idx = state && typeof state === 'object' ? (state as { idx?: unknown }).idx : null;
  return typeof idx === 'number' && Number.isInteger(idx) ? idx : null;
};

export function useLeaveGuard(active: boolean, ask: (step: LeaveStep) => void, navigate: (to: string) => void): (step: LeaveStep) => void {
  const askRef = useRef(ask);
  askRef.current = ask;
  // The page's own address as the router has it (a link to it is no way out).
  const location = useLocation();
  const here = useRef('');
  here.current = `${location.pathname}${location.search}${location.hash}`;
  /** A step let through: the next history move is not held. */
  const released = useRef(false);

  useEffect(() => {
    if (!active) return undefined;
    released.current = false;
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (!anchor || (anchor.target && anchor.target !== '_self') || anchor.hasAttribute('download')) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      const to = `${url.pathname}${url.search}${url.hash}`;
      if (to === here.current) return;
      event.preventDefault();
      event.stopPropagation();
      askRef.current({ kind: 'link', to });
    };
    // The index the page stands at; a move away is undone with the opposite move, whose own popstate is swallowed.
    let at = indexOf(window.history.state);
    let undoing = false;
    const onPop = (event: PopStateEvent) => {
      if (released.current) return;
      if (undoing) {
        undoing = false;
        event.stopImmediatePropagation();
        return;
      }
      const next = indexOf(event.state);
      if (at === null || next === null || next === at) {
        at = next ?? at;
        return;
      }
      event.stopImmediatePropagation();
      const delta = next - at;
      undoing = true;
      window.history.go(-delta);
      askRef.current({ kind: 'history', delta });
    };
    const onUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    document.addEventListener('click', onClick, true);
    window.addEventListener('popstate', onPop, true);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('popstate', onPop, true);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [active]);

  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  return useRef((step: LeaveStep) => {
    released.current = true;
    if (step.kind === 'link') navigateRef.current(step.to);
    else window.history.go(step.delta);
  }).current;
}

// ─────────────────────────────────────────────── the constructor that saves by itself

/** A save this long is said aloud: until then the press on a link simply takes a moment. */
const SLOW = 1000;

/** Not on the server yet. A question that waits for its author is: its words lie among the drafts. */
const isUnsaved = (save: SaveLine) => save.kind === 'saving' || save.kind === 'offline' || save.kind === 'failed' || save.kind === 'stale';
type Way = LeaveStep | { kind: 'out'; done: (go: boolean) => void };
type Why = 'text' | 'saving' | 'slow' | Extract<SaveLine['kind'], 'offline' | 'failed' | 'stale'>;
/** «Править текстом» while it holds words that are not on the sheet. */
export interface HeldText {
  /** Puts them there. False: they stay in the text, and the page says why. */
  apply: () => Promise<boolean>;
  /** The text as the sheet is, again. */
  drop: () => void;
}

/**
 * Leaving the new constructor. What was written goes to the server first, and mostly that is all: the page is left a
 * moment later and nothing is asked. The question comes only when it cannot go, and says where the words are then. A
 * text not applied yet (`held`) is always asked about: only its author knows whether it is meant.
 * Returns what the question is drawn with (data/LeaveSheet.tsx), or null.
 */
export function useSheetLeave(data: SheetData | null, navigate: (to: string) => void, held: HeldText | null = null): ComponentProps<typeof LeavePrompt> | null {
  const unsaved = useSyncExternalStore(data?.subscribe ?? NEVER, () => data !== null && isUnsaved(data.get().save));
  const [asked, setAsked] = useState<{ why: Why; message?: string; busy?: boolean } | null>(null);
  const way = useRef<Way | null>(null);
  const goRef = useRef<(step: LeaveStep) => void>(() => undefined);
  const heldRef = useRef(held);
  heldRef.current = held;
  const active = unsaved || held !== null;

  const settle = useCallback((goes: boolean) => {
    const step = way.current;
    way.current = null;
    setAsked(null);
    if (!step) return;
    if (step.kind === 'out') step.done(goes);
    else if (goes) goRef.current(step);
  }, []);
  const save = useCallback(async () => {
    const step = way.current;
    const outcome = await data?.save();
    // Answered meanwhile («Остаться»), or another way out was pressed.
    if (way.current !== step) return;
    if (!outcome || outcome.kind === 'saved' || outcome.kind === 'waits') settle(true);
    else setAsked({ why: outcome.kind, message: outcome.kind === 'failed' ? outcome.message : undefined });
  }, [data, settle]);
  const ask = useCallback((step: Way) => {
    if (way.current?.kind === 'out') way.current.done(false);
    way.current = step;
    if (heldRef.current) { setAsked({ why: 'text' }); return; }
    setAsked({ why: 'saving' });
    void save();
  }, [save]);

  goRef.current = useLeaveGuard(active, ask, navigate);
  useEffect(() => (active ? setLeaveCheck(() => new Promise<boolean>((done) => ask({ kind: 'out', done }))) : undefined), [active, ask]);
  // The network came back while the question stood: there is nothing to ask about any more.
  useEffect(() => { if (!active && way.current) settle(true); }, [active, asked, settle]);
  const why = asked?.why;
  useEffect(() => {
    if (why !== 'saving') return undefined;
    const timer = window.setTimeout(() => setAsked({ why: 'slow' }), SLOW);
    return () => window.clearTimeout(timer);
  }, [why]);

  // While the text is put on the sheet its own page asks what it has to.
  if (!asked || !data || why === 'saving' || (why === 'text' && asked.busy)) return null;
  const words = sheetWords(data.get().exam);
  const { leave } = words;
  const { busy = false } = asked;
  const buttons = { problem: null, busy, discardLabel: leave.go, stayLabel: leave.stay, onStay: () => settle(false) };
  if (why === 'text') {
    return {
      ...buttons, title: words.text.held, text: words.text.heldNote, saveLabel: leave.apply,
      onSave: () => {
        setAsked({ why, busy: true });
        const step = way.current;
        void held?.apply().then((applied) => { if (way.current === step) { if (applied) void save(); else settle(false); } });
      },
      // What stands on the sheet still goes to the server first.
      onDiscard: () => { if (unsaved) { setAsked({ why: 'saving' }); void save(); } else settle(true); },
    };
  }
  const slow = why === 'slow';
  const kept = hasSheetCopy(data.get().testId) ? leave.kept : leave.lost;
  const cause = why === 'offline' ? leave.offline : why === 'stale' ? leave.stale : asked.message;
  return {
    ...buttons,
    title: slow ? leave.slow : leave.unsaved,
    text: slow ? leave.slowMore : [cause, kept].filter(Boolean).join(' '),
    // While it is on its way, or was changed in another tab, there is nothing to press for it here.
    saveLabel: slow || why === 'stale' ? null : leave.save,
    onSave: () => { setAsked({ ...asked, busy: true }); void save(); },
    onDiscard: () => settle(true),
  };
}
const NEVER = () => () => undefined;
