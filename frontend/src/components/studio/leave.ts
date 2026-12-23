import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ComponentProps } from 'react';
import { useLocation } from 'react-router-dom';
import { hasSheetCopy } from '../../lib/draftRescue';
import { setLeaveCheck } from '../../lib/leaveCheck';
import type { SaveLine, SheetData } from '../../types/sheet';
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

const LEAVE = {
  unsaved: 'Тест не сохранён',
  slow: 'Сохраняем тест',
  slowMore: 'Связь медленная, подождите немного.',
  offline: 'Нет связи.',
  stale: 'Страницу поменяли в другой вкладке.',
  kept: 'Последние правки останутся в этом браузере. Они сохранятся, когда вы снова откроете тест здесь.',
  lost: 'Если выйти, последние правки пропадут.',
  save: 'Сохранить и выйти',
  go: 'Выйти',
  stay: 'Остаться',
} as const;
/** A save this long is said aloud: until then the press on a link simply takes a moment. */
const SLOW = 1000;

/** Not on the server yet. A question that waits for its author is: its words lie among the drafts. */
const isUnsaved = (save: SaveLine) => save.kind === 'saving' || save.kind === 'offline' || save.kind === 'failed' || save.kind === 'stale';
type Way = LeaveStep | { kind: 'out'; done: (go: boolean) => void };
type Why = 'saving' | 'slow' | Extract<SaveLine['kind'], 'offline' | 'failed' | 'stale'>;

/**
 * Leaving the new constructor. What was written goes to the server first, and mostly that is all: the page is left a
 * moment later and nothing is asked. The question comes only when it cannot go, and says where the words are then.
 * Returns what the question is drawn with (data/LeaveSheet.tsx), or null.
 */
export function useSheetLeave(data: SheetData | null, navigate: (to: string) => void): ComponentProps<typeof LeavePrompt> | null {
  const unsaved = useSyncExternalStore(data?.subscribe ?? NEVER, () => data !== null && isUnsaved(data.get().save));
  const [asked, setAsked] = useState<{ why: Why; message?: string; busy?: boolean } | null>(null);
  const way = useRef<Way | null>(null);
  const goRef = useRef<(step: LeaveStep) => void>(() => undefined);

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
    setAsked({ why: 'saving' });
    void save();
  }, [save]);

  goRef.current = useLeaveGuard(unsaved, ask, navigate);
  useEffect(() => (unsaved ? setLeaveCheck(() => new Promise<boolean>((done) => ask({ kind: 'out', done }))) : undefined), [unsaved, ask]);
  // The network came back while the question stood: there is nothing to ask about any more.
  useEffect(() => { if (!unsaved && way.current) settle(true); }, [unsaved, asked, settle]);
  const why = asked?.why;
  useEffect(() => {
    if (why !== 'saving') return undefined;
    const timer = window.setTimeout(() => setAsked({ why: 'slow' }), SLOW);
    return () => window.clearTimeout(timer);
  }, [why]);

  if (!asked || !data || why === 'saving') return null;
  const slow = why === 'slow';
  const kept = hasSheetCopy(data.get().testId) ? LEAVE.kept : LEAVE.lost;
  const cause = why === 'offline' ? LEAVE.offline : why === 'stale' ? LEAVE.stale : asked.message;
  return {
    title: slow ? LEAVE.slow : LEAVE.unsaved,
    text: slow ? LEAVE.slowMore : [cause, kept].filter(Boolean).join(' '),
    problem: null,
    busy: asked.busy ?? false,
    // While it is on its way, or was changed in another tab, there is nothing to press for it here.
    saveLabel: slow || why === 'stale' ? null : LEAVE.save,
    discardLabel: LEAVE.go,
    stayLabel: LEAVE.stay,
    onSave: () => { setAsked({ ...asked, busy: true }); void save(); },
    onDiscard: () => settle(true),
    onStay: () => settle(false),
  };
}
const NEVER = () => () => undefined;
