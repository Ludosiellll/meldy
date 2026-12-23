import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import DocView from '../DocView';
import { DOC } from '../copyStudio';
import { gradeDoc, missingRequired, questionNumbers, stepsOf, visibleBlocks, type Answers, type DocResultView } from '../docRun';
import type { LivePage } from './lookModel';

/**
 * The renderer of a pupil's page takes the focus when it appears, as it should for a pupil. Beside the settings it must
 * leave the focus on the button that has just been pressed.
 */
export function useCalmStart(calm: boolean): void {
  const was = useRef<Element | null>(null);
  // Before the effects of everything inside, and then after all of them.
  useLayoutEffect(() => { was.current = document.activeElement; }, []);
  useEffect(() => {
    if (!calm || document.activeElement === was.current) return;
    if (was.current instanceof HTMLElement && was.current !== document.body) was.current.focus({ preventScroll: true });
    else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }, []);
}

const NOTHING: Answers = {};

export interface PupilPageProps {
  live: LivePage;
  dark: boolean;
  /** The step it opens on, and the question to bring into view there. */
  from?: number;
  at?: string | null;
  /** Answers that stand there from the start. */
  given?: Answers;
  /** The page with less on it, for the step shown (lookModel.ts shortened). */
  cut?: (live: LivePage, at: number) => LivePage;
  calm?: boolean;
  imageUrl?: (path: string) => string;
  /** «Завершить»: what these answers give, by the author's own keys. Nothing is sent anywhere. */
  onFinish: (result: DocResultView) => void;
}

/** The test as its pupil goes through it (DocView, mode «take»: the very page of an attempt), kept on this screen only. */
export function PupilPage({ live, dark, from = 0, at: question = null, given = NOTHING, cut, calm = false, imageUrl, onFinish }: PupilPageProps) {
  const { doc, items } = live;
  const shown = useMemo(() => visibleBlocks(doc, items), [doc, items]);
  const steps = useMemo(() => stepsOf(doc, shown), [doc, shown]);
  const [asked, setAsked] = useState(from);
  const [answers, setAnswers] = useState<Answers>({});
  const [missing, setMissing] = useState<number[]>([]);
  const [jump, setJump] = useState(question ? { blockId: question, key: 0 } : null);
  useCalmStart(calm);

  const at = Math.min(asked, steps.length - 1);
  const drawn = useMemo(() => (cut ? cut(live, at) : live), [cut, live, at]);
  const all = useMemo(() => ({ ...given, ...answers }), [given, answers]);
  const go = (next: number) => {
    setMissing([]);
    setJump(null);
    setAsked(next);
  };
  const forward = (then: () => void) => {
    // One at a time a pupil may leave a question and go on; elsewhere the required ones are named first.
    const numbers = questionNumbers(shown);
    const gaps = doc.layout === 'one_by_one' ? [] : missingRequired(steps[at].blocks, all, numbers);
    if (gaps.length === 0) return then();
    setMissing(gaps);
    const first = shown.find((block) => numbers.get(block.id) === gaps[0]);
    if (first) setJump((was) => ({ blockId: first.id, key: (was?.key ?? 0) + 1 }));
  };

  return (
    <DocView
      mode="take"
      className="kl-page"
      doc={drawn.doc}
      items={drawn.items}
      dark={dark}
      imageUrl={imageUrl}
      answers={all}
      onAnswer={(itemId, answer) => {
        setAnswers((was) => ({ ...was, [itemId]: answer }));
        if (missing.length > 0) setMissing([]);
      }}
      at={at}
      jump={jump}
      missing={missing}
      canBack
      onBack={() => go(at - 1)}
      onNext={() => forward(() => go(at + 1))}
      onFinish={() => forward(() => onFinish(gradeDoc(doc, items, all)))}
      stepLabel={steps.length > 1 ? DOC.step(at + 1, steps.length) : undefined}
      top={steps.length > 1 ? (
        <div className="dv-progress" aria-hidden="true">
          <span>{DOC.step(at + 1, steps.length)}</span>
          <span className="dv-progress-bar"><span style={{ width: `${((at + 1) / steps.length) * 100}%` }} /></span>
        </div>
      ) : null}
    />
  );
}

/** What a pupil sees at the end. `onAgain`: «Пройти ещё раз». */
export function PupilResult({ live, dark, result, calm = false, imageUrl, onAgain }: { live: LivePage; dark: boolean; result: DocResultView; calm?: boolean; imageUrl?: (path: string) => string; onAgain?: () => void }) {
  useCalmStart(calm);
  return <DocView mode="answer" className="kl-page" doc={live.doc} items={live.items} dark={dark} imageUrl={imageUrl} result={result} onSubmit={() => result} onRestart={onAgain} />;
}
