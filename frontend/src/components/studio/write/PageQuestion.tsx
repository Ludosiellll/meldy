import { memo, useState, type ReactNode } from 'react';
import type { SheetDraft, SheetHold, SheetQuestion } from '../../../types/sheet';
import { waitsFor } from '../../../types/sheet';
import { formList } from '../../../lib/studio/sheetModel';
import { gapPieces } from '../../../lib/kinds/cloze';
import { LIMITS } from '../../containers/keys/editorModel';
import QText from '../../kinds/QText';
import { keyLine, lackWords, waitWords } from '../copySheet';
import { percentWords } from '../itemPercents';
import { uiIcon } from '../icons';
import { useSheet } from '../kit/useSheet';
import { AnswerFields } from './AnswerFields';
import { Field } from './Field';
import { Hold } from './Hold';
import { letterMark, trueFalseMarks } from './Letters';
import { Picture, PictureOnWay } from './Picture';
import { QuestionFoot } from './QuestionFoot';
import { useRoom } from './room';

interface QuestionProps {
  id: string;
  n: number;
  open: boolean;
  /** Nothing above it, nothing below it. */
  first: boolean;
  last: boolean;
}
/** A question of the sheet: print at rest, fields while it is written. It hears only its own changes. */
export const PageQuestion = memo(function PageQuestion({ id, n, open, first, last }: QuestionProps) {
  const { data } = useRoom();
  const question = useSheet(data, (state) => state.questions.get(id));
  if (!question) return null;
  return (
    <>
      <NumberBox id={id} n={n} open={open} />
      {open ? <Written question={question} n={n} first={first} last={last} /> : <Printed question={question} n={n} />}
    </>
  );
});

/** The number in the margin, as on an exam form. The question is dragged by it. */
function NumberBox({ id, n, open }: { id: string; n: number; open: boolean }) {
  const { words: { question: q }, size } = useRoom();
  return <span className="kw-no" data-drag={id} title={size.phone ? undefined : q.dragQuestion} aria-hidden="true">{open && size.phone ? q.no(n) : n}</span>;
}

const pale = (words: string) => <span className="kw-pale" data-pale="">{words}</span>;

/** The text of a question at rest; its gaps hold their answers. */
function stemWords(draft: SheetDraft, hint: string): ReactNode {
  if (!draft.stem.trim()) return pale(hint);
  if (draft.code) return draft.stem;
  if (draft.kind !== 'cloze') return <QText text={draft.stem} />;
  const pieces = gapPieces(draft.stem);
  return pieces.map((piece, at) => (
    <span key={at}>
      <QText text={piece} />
      {at < pieces.length - 1 ? <b className="kw-gap-w" data-to={`gap:${at}`}>{(draft.gaps?.[at] ?? '').split(';')[0].trim() || '…'}</b> : null}
    </span>
  ));
}

function Printed({ question, n }: { question: SheetQuestion; n: number }) {
  const { words, exam } = useRoom();
  const { question: q, foot } = words;
  const { draft, lack, hold, percent } = question;
  const waits = waitsFor(hold);
  return (
    <div className="kw-q">
      <div className="kw-q-top">
        <p className="kw-stem" data-code={draft.code || undefined} data-to="stem">{stemWords(draft, draft.trueFalse ? q.statement : q.stem)}</p>
        <p className="kw-q-side">
          {waits ? <button type="button" className="kw-wait" data-held="">{waitWords(waits)}</button> : lack ? <span className="kw-lack" data-lack={lack}>{lackWords(lack, exam)}</span> : <span>{foot.points(question.points)}</span>}
          {percent ? <span>{percentWords(percent)}</span> : null}
        </p>
      </div>
      {draft.stemPictures.map((path) => <Picture key={path} path={path} />)}
      <PictureOnWay kind="stem" id={question.id} />
      {printedAnswer(question, words)}
      {draft.explanation.trim() ? <p className="kw-why" data-to="why"><span>{foot.whyLabel} </span><QText text={draft.explanation} /></p> : null}
      {hold?.status === 'closed' ? <Hold id={question.id} hold={hold} kind={question.kind} n={n} rest /> : null}
    </div>
  );
}

function printedAnswer({ id, kind, draft }: SheetQuestion, words: ReturnType<typeof useRoom>['words']): ReactNode {
  const q = words.question;
  switch (kind) {
    case 'single':
    case 'multiple':
      return (
        <ol className="kw-opts">
          {draft.options.map((option, at) => {
            const right = draft.correct.includes(at);
            return (
              <li key={at} className="kw-o" data-right={right || undefined}>
                {letterMark(at, right, kind === 'multiple', words)}
                <span className="kw-o-t" data-code={draft.code || undefined} data-to={`opt:${at}`}>
                  {option.text ? draft.code ? option.text : <QText text={option.text} /> : option.pictures.length ? null : pale(q.option(at))}
                  {option.pictures.map((path) => <Picture key={path} path={path} />)}
                  <PictureOnWay kind="option" id={id} index={at} />
                </span>
              </li>
            );
          })}
        </ol>
      );
    case 'truefalse':
      return <div className="kw-tf">{trueFalseMarks(draft, false)}</div>;
    case 'short':
    case 'number': {
      const written = kind === 'short' ? formList(draft).some((form) => form.trim()) : (draft.numbers ?? '').trim();
      return (
        <p className="kw-ans" data-to={kind === 'short' ? 'form:0' : 'num'}>
          <span className="kw-quiet">{q.answer}</span> {written ? <b>{keyLine(draft)}</b> : pale(kind === 'short' ? q.noAnswer : q.noNumber)}
        </p>
      );
    }
    case 'order':
      return (
        <ol className="kw-lines">
          {draft.options.map((option, at) => (
            <li key={at} className="kw-line" data-to={`item:${at}`}><span className="kw-line-n">{at + 1}</span><span>{option.text ? <QText text={option.text} /> : pale(q.item(at))}</span></li>
          ))}
        </ol>
      );
    case 'match': {
      const extras = (draft.extras ?? []).filter((extra) => extra.trim());
      return (
        <div className="kw-pairs">
          {draft.options.map((option, at) => (
            <p key={at} className="kw-pair">
              <span data-to={`left:${at}`}>{option.text ? <QText text={option.text} /> : pale(q.left)}</span>
              <span className="kw-pair-r" data-to={`right:${at}`}>{(draft.rights?.[at] ?? '').trim() ? <QText text={draft.rights![at]} /> : pale(q.pair)}</span>
            </p>
          ))}
          {extras.length ? <p className="kw-pair" data-extra=""><span className="kw-quiet">{q.extras}</span><span className="kw-pair-r" data-to="extra:0">{extras.join(', ')}</span></p> : null}
        </div>
      );
    }
    case 'essay':
      return <p className="kw-ans" data-to="stem"><span className="kw-quiet">{q.essay} {draft.materialIds?.length ? q.essayMeldy : q.essayMe}</span></p>;
    case 'cloze':
      return null;
  }
}

/** Pupils see an earlier version, or a limit is passed: said under the answer, where the hand is. */
function Under({ question }: { question: SheetQuestion }) {
  const { words, exam } = useRoom();
  const { lack, hold, behind } = question;
  if (hold || !lack) return null;
  const refused = lack.startsWith('refused:');
  if (!refused && !behind) return null;
  return (
    <p className="kw-note-l" data-lack={lack}>
      {refused ? <span className="kw-lack">{lackWords(lack, exam)}</span> : null}
      {behind ? <span> {words.question.behind}</span> : null}
    </p>
  );
}

function Written({ question, n, first, last }: { question: SheetQuestion; n: number; first: boolean; last: boolean }) {
  const { data, place, words } = useRoom();
  const { question: q, foot } = words;
  const { id, kind, draft, hold } = question;
  // «Пояснение» was pressed: its field stands there while it is still empty.
  const [explains, setExplains] = useState(false);
  const called = useSheet(place, (state) => state.caret?.id === id && state.caret.field === 'why');
  if (called && !explains) setExplains(true);
  const why = explains || called || draft.explanation !== '';
  return (
    <div className="kw-q" data-held-open={hold ? '' : undefined}>
      <div className="kw-fw"><Field id={id} name="stem" value={draft.stem} label={q.no(n)} hint={kind === 'truefalse' ? q.statement : kind === 'cloze' ? q.whole : q.stem} max={LIMITS.stem} className={`kw-stem${draft.code ? ' kw-code' : ''}`} /></div>
      {draft.stemPictures.map((path, at) => <Picture key={path} path={path} onOff={() => data.edit(id, (now) => ({ ...now, stemPictures: now.stemPictures.filter((_, i) => i !== at) }))} />)}
      <PictureOnWay kind="stem" id={id} />
      <AnswerFields id={id} draft={draft} hold={hold} />
      {why ? (
        <div className="kw-why-edit">
          <div className="kw-why-h">
            <span className="kw-quiet">{foot.why}</span>
            <span className="kw-note-l">{foot.whyNote}</span>
            <button type="button" className="sh-icon" aria-label={foot.whyOff} title={foot.whyOff} onClick={() => { setExplains(false); if (draft.explanation) data.edit(id, (now) => ({ ...now, explanation: '' })); place.open(id, 'stem'); }}>{uiIcon('close')}</button>
          </div>
          <div className="kw-fw"><Field id={id} name="why" value={draft.explanation} label={foot.why} hint={foot.whyHint} max={LIMITS.explanation} long /></div>
        </div>
      ) : null}
      <Under question={question} />
      {hold ? <Hold id={id} hold={hold as SheetHold} kind={kind} n={n} /> : null}
      <QuestionFoot id={id} kind={kind} points={question.points} why={why} first={first} last={last} />
    </div>
  );
}
