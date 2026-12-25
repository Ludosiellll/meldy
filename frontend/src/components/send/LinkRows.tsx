import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { QuizListRow } from '../../types/quiz';
import { linkCounts, linkState, TESTS } from './copySend';
import { linkPath, resultsPath } from './paths';
import '../studio/kit/kit.css';
import './linkRows.css';

/** The links of a test as lines, on its card and on its page: the name, how it is, its results and the link itself. */
export function LinkRows({ testId, rows, label, after }: { testId: string; rows: readonly QuizListRow[]; label: string; after?: ReactNode }) {
  return (
    <ul className="lr" aria-label={label}>
      {rows.map((row) => (
        <li key={row.id} data-link={row.id}>
          <b>{row.title}</b>
          <span className="lr-state">{[linkState(row), ...linkCounts(row)].join(' · ')}</span>
          <span className="lr-acts">
            {/* Before anyone has opened it there is nothing in the results. */}
            {row.writing + row.finished > 0 ? <Link className="sh-words" to={resultsPath(testId, row.id)}>{TESTS.results}</Link> : null}
            <Link className="sh-words" to={linkPath(testId, row.id)}>{TESTS.link}</Link>
          </span>
        </li>
      ))}
      {after ? <li>{after}</li> : null}
    </ul>
  );
}
