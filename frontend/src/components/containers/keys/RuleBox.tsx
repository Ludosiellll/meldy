import { useEffect, useRef } from 'react';
import { RULE, type RuleWords } from '../../studio/copySheet';
import '../../studio/kit/kit.css';
import './ruleBox.css';

/**
 * What waits under a question in «Вопросы и ключи» and «Ключ неверный?»: a yes to a new right answer or a deletion, the
 * reason why something stays as it was, or another tab's words. The same box as the new constructor's (studio/write),
 * with the same sentences and buttons, in the question itself. The page says what each button does.
 */
export interface RuleBoxProps {
  words: RuleWords;
  /** A quiet line under the buttons. */
  note?: string;
  /** A deletion: its button is red, and the focus waits on «Оставить». */
  bad?: boolean;
  busy?: boolean;
  onYes?: () => void;
  /** «Вернуть…», «Оставить», «Понятно». */
  onNo: () => void;
  onCopy?: () => void;
}

/** The answer is asked for where the author looks: the box comes into view and takes the focus from the pressed button. */
function useCame<T extends HTMLElement>(what: string, busy: boolean) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const box = ref.current;
    if (busy || !box) return;
    box.scrollIntoView?.({ block: 'nearest' });
    // A bar pinned to the bottom may lie over its buttons: the middle of the screen is free.
    const { left, bottom } = box.getBoundingClientRect();
    const over = document.elementFromPoint?.(left + 24, bottom - 8);
    if (over && !box.contains(over)) box.scrollIntoView?.({ block: 'center' });
    (box.querySelector<HTMLElement>('[data-first]') ?? box).focus({ preventScroll: true });
  }, [what, busy]);
  return ref;
}

export default function RuleBox({ words, note, bad = false, busy = false, onYes, onNo, onCopy }: RuleBoxProps) {
  const ref = useCame<HTMLDivElement>(words.text, busy);
  return (
    <div ref={ref} className="kr-box" role={bad && words.yes ? 'alertdialog' : 'group'} aria-label={words.text} tabIndex={-1} aria-busy={busy || undefined}>
      <p role="status">{words.text}</p>
      <div className="kr-row">
        {words.yes ? (
          <>
            <button type="button" className={bad ? 'sh-line' : 'sh-ink'} data-bad={bad ? '' : undefined} disabled={busy} onClick={onYes}>
              {words.yes}
            </button>
            <button type="button" className="sh-line" data-first={bad ? '' : undefined} disabled={busy} onClick={onNo}>
              {words.no}
            </button>
          </>
        ) : (
          <>
            {words.copy && onCopy ? (
              <button type="button" className="sh-ink" disabled={busy} onClick={onCopy}>
                {RULE.copy}
              </button>
            ) : null}
            <button type="button" className="sh-line" disabled={busy} onClick={onNo}>
              {RULE.ok}
            </button>
          </>
        )}
      </div>
      {note ? <p className="kr-note">{note}</p> : null}
    </div>
  );
}

/** Another tab changed the same thing. `onMine` absent: the author's answer means nothing in the question as it is now. */
export function ChangedBox({ there, busy = false, onMine, onTheirs }: { there: string; busy?: boolean; onMine?: () => void; onTheirs: () => void }) {
  const ref = useCame<HTMLDivElement>(there, busy);
  return (
    <div ref={ref} className="kr-box" role="group" aria-label={RULE.changed} tabIndex={-1} aria-busy={busy || undefined}>
      <p role="status">{RULE.changed}</p>
      <div className="kr-row">
        {onMine ? (
          <button type="button" className="sh-ink" disabled={busy} onClick={onMine}>
            {RULE.mine}
          </button>
        ) : null}
        <button type="button" className="sh-line" disabled={busy} onClick={onTheirs}>
          {RULE.theirs}
        </button>
      </div>
      <p className="kr-note">{there}</p>
    </div>
  );
}
