import { memo } from 'react';
import type { SheetDraft, SheetHold } from '../../../types/sheet';
import { formList, sheetKind } from '../../../lib/studio/sheetModel';
import { gapCount } from '../../../lib/kinds/cloze';
import { LIMITS } from '../../containers/keys/editorModel';
import { numberLine, type SheetWords } from '../copySheet';
import { uiIcon } from '../icons';
import { Field } from './Field';
import { letterMark, trueFalseMarks } from './Letters';
import { LINE_MAX, roomForExtra } from './acts';
import { Picture, pictureIcon, PictureOnWay } from './Picture';
import { useRoom } from './room';
import { addLine, lineTool } from './Row';
import { Essay } from './Essay';

/** «Нажмите на букву верного ответа»: once there is something to choose from and nothing is chosen. */
function askWords(draft: SheetDraft, q: SheetWords['question']): string {
  if (draft.correct.length) return '';
  if (draft.trueFalse) return draft.stem.trim() ? q.markTrue : '';
  const written = draft.options.filter((option) => option.text.trim() || option.pictures.length).length;
  return written < 2 ? '' : draft.multiple ? q.markMany : q.markOne;
}

interface OptionProps {
  id: string;
  at: number;
  text: string;
  picture: string | null;
  right: boolean;
  square: boolean;
  code: boolean;
  /** Two options stay, whatever happens to the rest. */
  spare: boolean;
}
/** One option. A key typed in another line does not draw it again. */
const Option = memo(function Option({ id, at, text, picture, right, square, code, spare }: OptionProps) {
  const { data, acts, pictures, words } = useRoom();
  const q = words.question;
  return (
    <li className="kw-o" data-right={right || undefined}>
      {letterMark(at, right, square, words)}
      <div className="kw-fw kw-row">
        <div className="kw-row-in">
          <Field id={id} name={`opt:${at}`} value={text} label={q.option(at)} hint={q.option(at)} max={LIMITS.option} className={code ? 'kw-code' : undefined} />
          {picture ? <Picture path={picture} onOff={() => data.edit(id, (draft) => ({ ...draft, options: draft.options.map((option, i) => (i === at ? { ...option, pictures: [] } : option)) }))} /> : null}
          <PictureOnWay kind="option" id={id} index={at} />
        </div>
        {right ? <span className="kw-o-tag">{q.right}</span> : null}
        <span className="kw-tools">
          {picture ? null : lineTool(pictureIcon, q.optionPicture(at), () => pictures.pick({ kind: 'option', blockId: id, index: at }))}
          {spare && !right ? lineTool('close', q.optionOff(at), () => acts.dropLine(id, 'opt', at), { drop: at }) : null}
        </span>
      </div>
    </li>
  );
});

/** The answer of an open question, written and marked where it stands. */
export function AnswerFields({ id, draft, hold }: { id: string; draft: SheetDraft; hold: SheetHold | null }) {
  const { acts, words: { question: q } } = useRoom();
  const ask = hold ? '' : askWords(draft, q);
  const asking = <p className="kw-ask" role="status">{ask}</p>;
  switch (sheetKind(draft)) {
    case 'single':
    case 'multiple':
      return (
        <>
          <ol className="kw-opts" data-edit="">
            {draft.options.map((option, at) => (
              <Option
                key={at} id={id} at={at} text={option.text} picture={option.pictures[0] ?? null} right={draft.correct.includes(at)}
                square={Boolean(draft.multiple)} code={draft.code} spare={draft.options.length > LIMITS.optionsMin}
              />
            ))}
          </ol>
          <div className="kw-under">
            {draft.options.length < LINE_MAX ? addLine(q.addOption, () => acts.addLine(id, 'opt')) : null}
            {asking}
          </div>
        </>
      );
    case 'truefalse':
      return <div className="kw-tf">{trueFalseMarks(draft, true)}{asking}</div>;
    case 'short': {
      const forms = formList(draft);
      return (
        <div className="kw-answer">
          <span className="kw-quiet">{q.answer}</span>
          {forms.map((form, at) => (
            <span className="kw-form" key={at}>
              {at ? <span className="kw-quiet">{q.or}</span> : null}
              <span className="kw-fw kw-row" data-short="">
                <span className="kw-row-in"><Field id={id} name={`form:${at}`} value={form} label={`${q.answer} ${at + 1}`} hint={q.noAnswer} max={LIMITS.form} /></span>
                {forms.length > 1 ? <span className="kw-tools">{lineTool('close', q.formOff, () => acts.dropLine(id, 'form', at), { drop: at })}</span> : null}
              </span>
            </span>
          ))}
          {forms.length < LIMITS.forms ? addLine(q.addForm, () => acts.addLine(id, 'form')) : null}
        </div>
      );
    }
    case 'number':
      return (
        <>
          <div className="kw-answer">
            <span className="kw-quiet">{q.answer}</span>
            <span className="kw-fw" data-number=""><Field id={id} name="num" value={draft.numbers ?? ''} label={q.answer} hint={q.noNumber} max={LIMITS.form} mode="decimal" /></span>
            <span className="kw-mini"><span className="kw-quiet">{q.tolerance}</span><span className="kw-fw" data-small=""><Field id={id} name="tol" value={draft.tolerance ?? ''} label={q.tolerance} hint="0" max={LIMITS.unit} mode="decimal" /></span></span>
            <span className="kw-mini"><span className="kw-quiet">{q.unit}</span><span className="kw-fw" data-small=""><Field id={id} name="unit" value={draft.unit ?? ''} label={q.unit} max={LIMITS.unit} /></span></span>
          </div>
          <p className="kw-note-l">{numberLine(draft)}</p>
        </>
      );
    case 'order':
      return (
        <>
          <ol className="kw-lines" data-edit="">
            {draft.options.map((option, at) => (
              <li key={at} className="kw-line" data-row={at}>
                <span className="kw-line-n" data-grab={at} title={q.drag}>{at + 1}</span>
                <div className="kw-fw kw-row">
                  <div className="kw-row-in"><Field id={id} name={`item:${at}`} value={option.text} label={q.item(at)} hint={q.item(at)} max={LIMITS.option} /></div>
                  <LineMoves id={id} at={at} last={at === draft.options.length - 1} spare={draft.options.length > LIMITS.optionsMin} />
                </div>
              </li>
            ))}
          </ol>
          <div className="kw-under">
            {draft.options.length < LINE_MAX ? addLine(q.addItem, () => acts.addLine(id, 'item')) : null}
            <p className="kw-note-l">{q.orderNote}</p>
          </div>
        </>
      );
    case 'match':
      return (
        <>
          <div className="kw-pairs" data-edit="">
            {draft.options.map((option, at) => (
              <div className="kw-pair" key={at}>
                <div className="kw-fw"><Field id={id} name={`left:${at}`} value={option.text} label={`${q.left} ${at + 1}`} hint={q.left} max={LIMITS.option} /></div>
                <div className="kw-fw kw-row">
                  <div className="kw-row-in"><Field id={id} name={`right:${at}`} value={draft.rights?.[at] ?? ''} label={`${q.pair} ${at + 1}`} hint={q.pair} max={LIMITS.right} /></div>
                  {draft.options.length > LIMITS.optionsMin ? <span className="kw-tools">{lineTool('close', q.pairOff(at), () => acts.dropLine(id, 'pair', at), { drop: at })}</span> : null}
                </div>
              </div>
            ))}
            {(draft.extras ?? []).map((extra, at) => (
              <div className="kw-pair" data-extra="" key={`extra ${at}`}>
                <span className="kw-quiet">{q.extra}</span>
                <div className="kw-fw kw-row">
                  <div className="kw-row-in"><Field id={id} name={`extra:${at}`} value={extra} label={q.extra} hint={q.extras} max={LIMITS.right} /></div>
                  <span className="kw-tools">{lineTool('close', q.extraOff, () => acts.dropLine(id, 'extra', at))}</span>
                </div>
              </div>
            ))}
          </div>
          <div className="kw-under">
            {draft.options.length < LINE_MAX ? addLine(q.addPair, () => acts.addLine(id, 'pair')) : null}
            {roomForExtra(draft) ? addLine(q.addExtra, () => acts.addLine(id, 'extra')) : null}
          </div>
        </>
      );
    case 'cloze':
      return <Gaps id={id} draft={draft} />;
    case 'essay':
      return <Essay id={id} chosen={draft.materialIds ?? []} />;
  }
}

/** Up, down and away of a line of «Порядок»; apart, so that a key typed in the line leaves its buttons alone. */
const LineMoves = memo(function LineMoves({ id, at, last, spare }: { id: string; at: number; last: boolean; spare: boolean }) {
  const { acts, words: { question: q, foot } } = useRoom();
  return (
    <span className="kw-tools">
      {lineTool('up', foot.up, () => acts.moveItem(id, at, at - 1), { off: at === 0 })}
      {lineTool('down', foot.down, () => acts.moveItem(id, at, at + 1), { off: last })}
      {spare ? lineTool('close', q.itemOff(at), () => acts.dropLine(id, 'item', at), { drop: at }) : null}
    </span>
  );
});

function Gaps({ id, draft }: { id: string; draft: SheetDraft }) {
  const { acts, words: { question: q } } = useRoom();
  const count = gapCount(draft.stem);
  const make = () => {
    const stem = document.querySelector<HTMLTextAreaElement>(`[data-open][data-id="${id}"] [data-f="stem"]`);
    if (stem) acts.makeGap(id, stem.selectionStart, stem.selectionEnd);
  };
  return (
    <>
      <div className="kw-under" data-first="">
        {count < LIMITS.gaps ? <button type="button" className="kw-add" data-gap="" data-keep="" onClick={make}>{uiIcon('plus')}{q.makeGap}</button> : null}
        <p className="kw-note-l">{count ? '' : `${q.noGaps} `}{q.gapHow}</p>
      </div>
      {Array.from({ length: count }, (_, at) => (
        <div className="kw-answer" key={at}>
          <span className="kw-quiet">{q.gap(at)}</span>
          <span className="kw-fw" data-short=""><Field id={id} name={`gap:${at}`} value={draft.gaps?.[at] ?? ''} label={q.gap(at)} hint={q.gapWord} max={LIMITS.gapForm} /></span>
        </div>
      ))}
    </>
  );
}
