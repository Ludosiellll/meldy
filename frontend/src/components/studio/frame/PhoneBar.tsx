import { useEffect, useRef, useState, type RefObject } from 'react';
import type { Place, SheetData } from '../../../types/sheet';
import { sheetWords } from '../copySheet';
import { UiIcon } from '../icons';
import { useSheet } from '../kit/useSheet';
import { takesKeyboard } from '../phone';

/** Long enough for a press on the sheet to land before the bar comes back under the finger. */
const BACK_MS = 250;

/** The phone's keyboard is up for a field inside `ref`. */
function useWriting(ref: RefObject<HTMLElement>): boolean {
  const [writing, setWriting] = useState(false);
  const timer = useRef(0);
  useEffect(() => {
    const inside = (target: EventTarget | null) => target instanceof Node && Boolean(ref.current?.contains(target)) && takesKeyboard(target);
    const later = () => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setWriting(inside(document.activeElement)), BACK_MS);
    };
    const come = (event: FocusEvent) => {
      if (!inside(event.target)) { later(); return; }
      window.clearTimeout(timer.current);
      setWriting(true);
    };
    document.addEventListener('focusin', come);
    document.addEventListener('focusout', later);
    return () => {
      window.clearTimeout(timer.current);
      document.removeEventListener('focusin', come);
      document.removeEventListener('focusout', later);
    };
  }, [ref]);
  return writing;
}

interface PhoneBarProps {
  data: SheetData;
  place: Place;
  /** What the bar makes way for while it is written in. */
  sheet: RefObject<HTMLElement>;
  onAdd: () => void;
  onOther: (anchor: HTMLElement) => void;
  onSend: () => void;
}
/** The bottom of a phone: one more question, another kind, sending. An open question has its own «+ Вопрос». */
export function PhoneBar({ data, place, sheet, onAdd, onOther, onSend }: PhoneBarProps) {
  const open = useSheet(place, (now) => now.open !== null);
  const exam = useSheet(data, (now) => now.exam);
  const writing = useWriting(sheet);
  const { add, bar } = sheetWords(exam);
  if (writing) return null;
  return (
    <div className="kf-phone" data-phonebar="">
      {open ? null : (
        <>
          <button type="button" className="sh-ink" data-add="question" onClick={onAdd}><UiIcon name="plus" />{add.question}</button>
          <button type="button" className="sh-line" data-add="other" aria-haspopup="menu" onClick={(event) => onOther(event.currentTarget)}>{add.otherShort}</button>
        </>
      )}
      <button type="button" className="sh-blue" data-act="send" aria-label={bar.send} onClick={onSend}>{bar.sendShort}</button>
    </div>
  );
}
