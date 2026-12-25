import { useCallback, useEffect, useState } from 'react';
import { listQuizzes } from '../../api/quizzes';
import { NEW_ID } from '../studio/data/newTest';
import type { Uuid } from '../../types/container';
import type { QuizListRow, QuizRow } from '../../types/quiz';

export interface LinksState {
  /** Null: not read yet. */
  rows: QuizListRow[] | null;
  failed: boolean;
  reload: () => void;
  /** What an answer of the server says of a link, before the list is read again. */
  put: (row: QuizRow) => void;
  drop: (id: Uuid) => void;
}
const NOBODY = { people: 0, writing: 0, finished: 0, avg_percent: null };

/** The links of the test, the newest first; read again whenever the person comes back to the tab. */
export function useLinks(testId: Uuid): LinksState {
  const [rows, setRows] = useState<QuizListRow[] | null>(testId === NEW_ID ? [] : null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(() => {
    if (testId === NEW_ID) return;
    listQuizzes(testId).then((found) => { setRows(found); setFailed(false); }, () => setFailed(true));
  }, [testId]);
  useEffect(() => {
    reload();
    const seen = () => { if (document.visibilityState === 'visible') reload(); };
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, [reload]);
  const put = useCallback((row: QuizRow) => setRows((now) => {
    const was = now?.find((one) => one.id === row.id);
    const next: QuizListRow = { ...NOBODY, ...was, ...row };
    return was ? now!.map((one) => (one.id === row.id ? next : one)) : [next, ...(now ?? [])];
  }), []);
  const drop = useCallback((id: Uuid) => setRows((now) => now?.filter((one) => one.id !== id) ?? null), []);
  return { rows, failed, reload, put, drop };
}
