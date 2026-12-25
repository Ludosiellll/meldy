/**
 * The test open in the constructor (types/sheet.ts SheetLoad). React holds only which test it is; the test itself lives
 * outside (components/studio/data), so a letter draws one question and not the page around it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CONTAINER_ERROR_TEXT, isGone, isOffline } from '../../api/containers';
import { useAuth } from '../../hooks/useAuth';
import { sheetCopies } from '../../lib/draftRescue';
import { useContainerData } from '../../lib/containers/hooks';
import type { Uuid } from '../../types/container';
import type { SheetLoad } from '../../types/sheet';
import { errorText } from '../containers/copyImport';
import { defaultSubject, takesItems } from '../test/buildModel';
import { newTest } from './data/newTest';
import { openSheet, type OpenSheet } from './data/openSheet';
import { sheetServer } from './data/sheetServer';

type Opened = Pick<SheetLoad, 'phase' | 'error' | 'data'>;
const LOADING: Opened = { phase: 'loading', error: null, data: null };
const GONE: Opened = { phase: 'gone', error: null, data: null };
const failed = (error: string): Opened => ({ phase: 'error', error, data: null });

/** A page that was just left may still be sending: the next one reads the test after it, but does not wait for ever. */
let leaving: Promise<unknown> = Promise.resolve();
const LEAVE_WAIT = 4000;
const left = () => Promise.race([leaving, new Promise((done) => { window.setTimeout(done, LEAVE_WAIT); })]);

export function useSheetData(containerId: Uuid): SheetLoad {
  const read = useContainerData(containerId);
  const { user } = useAuth();
  const [search] = useSearchParams();
  const [attempt, setAttempt] = useState(0);
  const which = `${containerId} ${attempt}`;
  const [opened, setOpened] = useState<{ which: string; now: Opened }>({ which, now: LOADING });
  const userId = user?.id ?? null;
  const { data: found, reload } = read;
  const summary = found?.summary.id === containerId ? found.summary : null;
  // A test kept in the browser is for learning; it is written in only as the server has it now.
  const ready = summary !== null && !read.offline && summary.role === 'owner';

  useEffect(() => {
    if (!ready || !userId) return undefined;
    let gone = false;
    let sheet: OpenSheet | null = null;
    const set = (now: Opened) => setOpened({ which, now });
    set(LOADING);
    const items = [...found!.items.values()];
    const subjects = summary!.subjects.filter(takesItems);
    const subject = subjects.find((one) => one.id === search.get('s')) ?? defaultSubject(subjects, items);
    const open = async () => {
      await left();
      if (gone) return;
      try {
        const next = await openSheet({
          meta: {
            testId: containerId, exam: (summary!.kind ?? 'exam') === 'exam', listTitle: summary!.title,
            subjects: subjects.map(({ id, title }) => ({ id, title })), subjectId: (subject?.id ?? '') as Uuid,
          },
          server: sheetServer(containerId, () => items),
          copies: sheetCopies(userId, containerId),
        });
        if (gone) { leaving = next.close(); return; }
        sheet = next;
        set({ phase: 'ready', error: null, data: next.data });
      } catch (error) {
        if (!gone) set(isGone(error) ? GONE : failed(errorText(error)));
        if (!gone && isOffline(error)) window.addEventListener('online', retry, { once: true });
      }
    };
    const retry = () => setAttempt((now) => now + 1);
    void open();
    return () => {
      gone = true;
      window.removeEventListener('online', retry);
      if (sheet) leaving = sheet.close();
    };
    // What was read is only the start: read again later, it must not open the test a second time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [containerId, userId, ready, attempt]);

  const again = useCallback(() => { reload(); setAttempt((now) => now + 1); }, [reload]);
  // The address may be of another test already, before the effect has left the one that was open.
  if (ready) return { ...(opened.which === which ? opened.now : LOADING), again };
  if (read.gone || (summary && summary.role !== 'owner')) return { ...GONE, again };
  if (read.offline) return { ...failed(CONTAINER_ERROR_TEXT.network), again };
  if (read.unavailable) return { ...failed(CONTAINER_ERROR_TEXT.unavailable), again };
  if (read.error) return { ...failed(read.error), again };
  return { ...LOADING, again };
}

/** The sheet of a test that is not made yet (data/newTest.ts). `onMade`: it is, by its first word; the sheet stays the same. */
export function useNewSheet(onMade: (id: Uuid) => void): SheetLoad {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [attempt, setAttempt] = useState(0);
  const [now, setNow] = useState<Opened>(LOADING);
  const made = useRef(onMade);
  made.current = onMade;
  useEffect(() => {
    if (!userId) return undefined;
    let gone = false;
    let sheet: OpenSheet | null = null;
    setNow(LOADING);
    const start = newTest({
      serverOf: (id) => sheetServer(id, () => []),
      copiesOf: (id) => sheetCopies(userId, id),
      onMade: (id) => { if (!gone) made.current(id); },
    });
    void left().then(() => (gone ? null : openSheet(start))).then((next) => {
      if (!next) return;
      if (gone) { leaving = next.close(); return; }
      sheet = next;
      setNow({ phase: 'ready', error: null, data: next.data });
    }).catch((error) => { if (!gone) setNow(failed(errorText(error))); });
    return () => {
      gone = true;
      if (sheet) leaving = sheet.close();
    };
  }, [userId, attempt]);
  const again = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...now, again };
}
