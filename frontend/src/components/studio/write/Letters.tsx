import type { SheetDraft } from '../../../types/sheet';
import { letter } from '../../containers/copyImport';
import type { SheetWords } from '../copySheet';

/**
 * The letter of an option is where the right answer is marked. The press itself is caught by the sheet (hand.ts): on a
 * question at rest it only marks when there is no right answer yet. Not a stop of Tab: the letter is one ← away from the
 * start of its line, or Alt+Enter without leaving it.
 */
export function letterMark(at: number, right: boolean, square: boolean, words: SheetWords) {
  return (
    <button
      type="button" className="kw-letter" data-mark={at} data-square={square || undefined} aria-pressed={right} tabIndex={-1}
      title={right ? words.question.rightHint : words.question.markHint} aria-label={words.question.mark(at, right)}
    >
      {letter(at)}
    </button>
  );
}

/** «Верно» and «Неверно»: the same marks, said by words. Open, they are stops of Tab: the question has no other line. */
export function trueFalseMarks(draft: Pick<SheetDraft, 'options' | 'correct'>, open: boolean) {
  return draft.options.map((option, at) => (
    <button key={at} type="button" className="kw-tf-b" data-mark={at} aria-pressed={draft.correct.includes(at)} tabIndex={open ? undefined : -1}>
      {option.text}
    </button>
  ));
}
