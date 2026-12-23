import { useEffect, useState } from 'react';
import type { SheetData } from '../../../types/sheet';
import { sheetWords } from '../copySheet';
import { useSheet } from '../kit/useSheet';

/** Long enough to read the line and reach «Вернуть». */
const SHOWN_MS = 8000;

/** The line at the bottom with «Вернуть», and what is only read out. */
export function Toast({ data }: { data: SheetData }) {
  const toast = useSheet(data, (now) => now.toast);
  const said = useSheet(data, (now) => now.said);
  const exam = useSheet(data, (now) => now.exam);
  const [kept, setKept] = useState(false);
  useEffect(() => {
    if (!toast || toast.stay || kept) return undefined;
    const timer = window.setTimeout(data.hush, SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [data, toast, kept]);
  return (
    <>
      <div className="kf-toast-at" role="status">
        {toast ? (
          <div key={toast.id} className="kf-toast" data-toast="" onPointerEnter={() => setKept(true)} onPointerLeave={() => setKept(false)} onFocus={() => setKept(true)} onBlur={() => setKept(false)}>
            <span>{toast.words}</span>
            {toast.back ? <button type="button" onClick={() => { setKept(false); data.undo(); data.hush(); }}>{sheetWords(exam).toast.back}</button> : null}
          </div>
        ) : null}
      </div>
      <p className="kf-sr" aria-live="polite">{said}</p>
    </>
  );
}
