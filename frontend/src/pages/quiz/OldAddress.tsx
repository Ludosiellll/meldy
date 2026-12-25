import { useEffect, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { listQuizzes, quizResults } from '../../api/quizzes';
import { linkPath, linkSettingsPath, newLinkPath, sendPath } from '../../components/send/paths';
import { PASTE_PATH } from '../../components/quick/paths';
import type { Uuid } from '../../types/container';

/** Where the list of links, the settings and the link's own page stood before «Отправить»: their addresses lead there. */
export function OldLinks({ to }: { to: 'list' | 'new' | 'edit' | 'link' }) {
  const { id = '', quizId = '' } = useParams();
  const [test, link] = [id as Uuid, quizId as Uuid];
  return <Navigate replace to={{ list: sendPath(test), new: newLinkPath(test), edit: linkSettingsPath(test, link), link: linkPath(test, link) }[to]} />;
}

/** Of a test, the link it was made for (its first); of a link, the test it is of. */
async function placeOf(id: Uuid): Promise<string> {
  try {
    const rows = await listQuizzes(id);
    return rows.length ? linkPath(id, rows[rows.length - 1].id) : sendPath(id);
  } catch {
    return quizResults(id).then(({ quiz }) => linkPath(quiz.container_id, id), () => sendPath(id));
  }
}

/** /tests/quick: ready questions into a new test. /tests/quick/:id: the test it became, with its link opened. */
export function OldQuick() {
  const { id } = useParams();
  const [to, setTo] = useState<string | null>(id ? null : PASTE_PATH);
  useEffect(() => {
    if (!id) return undefined;
    let gone = false;
    void placeOf(id as Uuid).then((path) => { if (!gone) setTo(path); });
    return () => { gone = true; };
  }, [id]);
  return to ? <Navigate replace to={to} /> : null;
}
