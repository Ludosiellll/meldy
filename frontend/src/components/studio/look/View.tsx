import { startTransition, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ViewProps } from '../../../types/sheet';
import { sheetWords } from '../copySheet';
import type { DocResultView } from '../docRun';
import { useSheet, useSheetSize } from '../kit/useSheet';
import { useDark } from '../useDark';
import { Devices, type Device } from './Devices';
import { keepTab } from './keepTab';
import { livePage, stepOf } from './lookModel';
import { PupilPage, PupilResult } from './PupilPage';
import './look.css';

/** Asked for in copySheet.ts (view): a test without a finished question has nothing to show. */
const NOTHING = 'Здесь пока нет ни одного готового вопроса.';

/**
 * «Посмотреть» (konstr/DESIGN.md §3): the test as its pupil has it now, over the whole screen, opened on the question
 * the author was at. It can be gone through to the end: the answers stay on this screen and nothing is sent. An
 * unfinished question is not here, as it is not at the pupil's; the page opens on the one before it.
 */
export default function View({ data, at, onClose }: ViewProps) {
  const page = useSheet(data, () => data.seen());
  const exam = useSheet(data, (now) => now.exam);
  const live = useMemo(() => livePage(page), [page]);
  const dark = useDark();
  const { phone } = useSheetSize();
  const [device, setDevice] = useState<Device>('desktop');
  const [start, setStart] = useState(() => ({ round: 0, step: stepOf(live, at, data.get().doc.blocks.map((block) => block.id)), at }));
  const [result, setResult] = useState<DocResultView | null>(null);
  // A thousand questions on one page take a moment: the screen answers the press first and can be left meanwhile.
  const [drawn, setDrawn] = useState(false);
  const back = useRef<HTMLButtonElement>(null);
  const words = sheetWords(exam);

  useEffect(() => {
    const from = document.activeElement;
    back.current?.focus({ preventScroll: true });
    startTransition(() => setDrawn(true));
    return () => { if (from instanceof HTMLElement) from.focus({ preventScroll: true }); };
  }, []);

  return createPortal(
    <div
      className="kl-view"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kl-view-name"
      tabIndex={-1}
      onKeyDown={(event) => {
        // The keys of the sheet under it are not for this page.
        event.stopPropagation();
        if (event.key === 'Escape') onClose();
        else keepTab(event);
      }}
    >
      <header className="kl-view-bar">
        <h2 id="kl-view-name">{words.view.title}</h2>
        {phone ? null : <Devices words={words.look} device={device} onDevice={setDevice} />}
        <button ref={back} type="button" className="sh-ink" onClick={onClose}>{words.view.back}</button>
      </header>
      <div className="kl-stage" data-device={phone ? undefined : device}>
        <div className="kl-frame" data-device={device}>
          <div className="kl-scroll">
            {live.items.size === 0 ? <p className="kl-nothing">{NOTHING}</p> : !drawn ? null : result ? (
              <PupilResult live={live} dark={dark} result={result} onAgain={() => { setResult(null); setStart((was) => ({ round: was.round + 1, step: 0, at: null })); }} />
            ) : (
              <PupilPage key={start.round} live={live} dark={dark} from={start.step} at={start.at} calm={start.round === 0} onFinish={setResult} />
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
