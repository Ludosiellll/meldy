import { memo, useLayoutEffect, useRef } from 'react';
import type { SheetHold } from '../../../types/sheet';
import { lackOf } from '../../../lib/studio/sheetModel';
import { keyLine, RULE, ruleWords } from '../copySheet';
import type { QuestionType } from '../copyStudio';
import { useSheet } from '../kit/useSheet';
import { useRoom } from './room';
import { bringIn } from './view';

/**
 * What waits under a question: a yes for a new right answer, the reason why something stays as it was, or another tab's
 * words. It stands in the question itself, so the answer is read beside what it is about. `rest`: under a question left
 * already, whose words came back: it is read there when the person looks, and takes neither the sheet nor the caret.
 */
export const Hold = memo(function Hold({ id, hold, kind, n, rest = false }: { id: string; hold: SheetHold; kind: QuestionType; n: number; rest?: boolean }) {
  const { data, place, words, exam, acts } = useRoom();
  const box = useRef<HTMLDivElement>(null);
  const flash = useSheet(place, (state) => state.flash);
  // In sight with the question it is about, where both fit.
  useLayoutEffect(() => { const block = box.current?.closest('[data-id]'); if (block && !rest) bringIn(block, box.current, false); }, [hold, flash, rest]);

  // Pressed by the keyboard, a button goes away with the focus in it: the focus returns to the question.
  const end = (act: () => void) => () => {
    const inside = box.current?.contains(document.activeElement);
    acts.maybeGone(id, act);
    if (inside && !rest && acts.indexOf(id) >= 0) place.open(id);
  };
  if (hold.status === 'changed') {
    const { theirs } = hold;
    const there = [theirs.stem, lackOf(theirs) ? '' : `${words.question.answer} ${keyLine(theirs)}`].filter(Boolean).join(' ');
    return (
      <div ref={box} key={flash} className="kw-hold" data-hold="changed" data-flash={flash || undefined} role="group" aria-label={RULE.changed}>
        <p role="status">{RULE.changed}</p>
        <div className="kw-hold-row" data-keep="">
          <button type="button" className="sh-ink" data-mine="" onClick={end(() => data.resolve(id, 'mine'))}>{RULE.mine}</button>
          <button type="button" className="sh-line" data-theirs="" onClick={end(() => data.resolve(id, 'theirs'))}>{RULE.theirs}</button>
        </div>
        <p className="kw-hold-n">{RULE.there(there)}</p>
      </div>
    );
  }
  const said = ruleWords(hold, kind, n, exam);
  const removal = hold.what === 'delete';
  return (
    <div ref={box} key={flash} className="kw-hold" data-hold={hold.status} data-flash={flash || undefined} role={removal && said.yes ? 'alertdialog' : 'group'} aria-label={said.text}>
      <p role="status">{said.text}</p>
      <div className="kw-hold-row" data-keep="">
        {said.yes ? (
          <>
            <button type="button" className={removal ? 'sh-line' : 'sh-ink'} data-bad={removal || undefined} data-yes="" onClick={end(() => data.answer(id, true))}>{said.yes}</button>
            <button type="button" className="sh-line" data-no="" onClick={end(() => data.answer(id, false))}>{said.no}</button>
          </>
        ) : (
          <>
            {said.copy ? <button type="button" className="sh-ink" data-copy="" onClick={() => { data.dismiss(id); acts.copy(id); }}>{RULE.copy}</button> : null}
            <button type="button" className="sh-line" data-ok="" onClick={end(() => data.dismiss(id))}>{RULE.ok}</button>
          </>
        )}
      </div>
    </div>
  );
});
