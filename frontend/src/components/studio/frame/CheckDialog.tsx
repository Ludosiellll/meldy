import { useMemo, useState } from 'react';
import type { SheetData } from '../../../types/sheet';
import { sheetWords } from '../copySheet';
import { UiIcon } from '../icons';
import { useSheet } from '../kit/useSheet';
import { chevron } from '../write/QuestionFoot';
import { answerRows, checkList, type CheckRow } from './checkList';
import { Dialog } from './Dialog';

/** So many rows of a list before «Показать все». */
const SHOWN = 6;
/** The table of answers is open while it is this short, and never draws more than so many. */
const ANSWERS_OPEN = 20;
const ANSWERS_MOST = 300;

function Rows({ rows, head, tone, words, onPress }: { rows: readonly CheckRow[]; head: string; tone: 'unseen' | 'look'; words: ReturnType<typeof sheetWords>['check']; onPress: (row: CheckRow) => void }) {
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  const label = (row: CheckRow) => row.fix?.words ?? { finish: words.finish, answer: words.answer, open: words.open, name: words.name }[row.act!];
  return (
    <section className="kf-check" data-tone={tone}>
      <h3>{head}</h3>
      <ul data-long={all && rows.length > SHOWN ? '' : undefined}>
        {(all ? rows : rows.slice(0, SHOWN)).map((row) => (
          <li key={row.key}>
            <span><b>{row.n}</b>{row.words}</span>
            {row.act ? <button type="button" className="sh-words" data-check={row.id ?? row.key} onClick={() => onPress(row)}>{label(row)}</button> : null}
          </li>
        ))}
      </ul>
      {!all && rows.length > SHOWN ? <button type="button" className="sh-words" data-check-all="" onClick={() => setAll(true)}>{words.all(rows.length)}</button> : null}
    </section>
  );
}

interface CheckBodyProps {
  data: SheetData;
  /** To the question, the name of the test, the question that waits for an answer. */
  onGo: (row: CheckRow) => void;
}
/** What is missing, what is worth a look, with one press where one is enough, and the table of answers. */
export function CheckBody({ data, onGo }: CheckBodyProps) {
  const doc = useSheet(data, (now) => now.doc);
  const questions = useSheet(data, (now) => now.questions);
  const exam = useSheet(data, (now) => now.exam);
  const { check } = sheetWords(exam);
  // Both read the data as it is now, and it is another one with the page or its questions.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const list = useMemo(() => checkList(data), [data, doc, questions]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const answers = useMemo(() => answerRows(data, ANSWERS_MOST), [data, doc, questions]);

  const press = (row: CheckRow) => {
    if (row.fix) {
      data.fix(row.fix.fix);
      // People have met this question: what is asked about it stands under it, on the sheet.
      const hold = row.id ? data.get().questions.get(row.id)?.hold : null;
      if (!hold) return;
      onGo({ ...row, act: 'answer' });
    } else onGo(row);
  };
  return (
    <>
      <p className="kf-sum">{list.ready ? check.sum(list.ready, list.points) : list.asked ? check.noReady : check.empty}</p>
      <Rows rows={list.unseen} head={check.unseen(list.unseen.length)} tone="unseen" words={check} onPress={press} />
      <Rows rows={list.look} head={check.look} tone="look" words={check} onPress={press} />
      {list.ready && !list.unseen.length && !list.look.length ? <p className="kf-good"><UiIcon name="check" />{check.good}</p> : null}
      {answers.length ? (
        <details className="kf-answers" open={list.ready <= ANSWERS_OPEN}>
          <summary>{check.answers}{chevron}</summary>
          <ol>{answers.map(({ id, n, words }) => <li key={id}><span>{n}</span><b>{words}</b></li>)}</ol>
          {list.ready > ANSWERS_MOST ? <p>{check.answersCut(ANSWERS_MOST, list.ready)}</p> : null}
        </details>
      ) : null}
    </>
  );
}

/** «Проверить тест». */
export function CheckDialog({ data, onClose, onGo }: CheckBodyProps & { onClose: () => void }) {
  const exam = useSheet(data, (now) => now.exam);
  return <Dialog title={sheetWords(exam).check.title} onClose={onClose}><CheckBody data={data} onGo={onGo} /></Dialog>;
}
