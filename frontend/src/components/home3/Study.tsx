/**
 * The student's part of the landing (owner, 23.12): the plan by days, the summary with its cards, and the oral exam on a
 * phone. The recordings stand on one floor line, as the figure of the film does. Each opens on a result, never on an
 * upload form.
 *
 * Every video is decoration (components/film/Footage: aria-hidden; the words under it say what it shows). It plays only
 * while on screen and the tab is seen, loads only near the window, and before the window's load event shows its poster
 * alone (`still`). A narrow screen gets the app's phone layout of the lecture, chosen once when the page opens.
 */
import { useEffect, useState, type ReactNode } from 'react';
import Footage from '../film/Footage';
import {
  LANDING_LECTURE_PHONE,
  LANDING_LECTURE_WIDE,
  LANDING_ORAL,
  LANDING_ORAL_STEPS,
  LANDING_PLAN,
  footageStep,
  type Footage as FootageDef,
} from '../../lib/footage';
import { STUDY, bind } from './copy3';

function Shot({ name, footage, title, children, player }: { name: string; footage: FootageDef; title: string; children: ReactNode; player: ReactNode }) {
  return (
    <article className={`p3-shot p3-shot--${name}`}>
      <div className="p3-shot-pic">
        <div className="p3-shot-frame" style={{ aspectRatio: `${footage.width} / ${footage.height}` }}>
          {player}
        </div>
      </div>
      <div className="p3-shot-say">
        <h3>{title}</h3>
        {children}
      </div>
    </article>
  );
}

export default function Study({ narrow, still }: { narrow: boolean; still: boolean | undefined }) {
  const lecture = narrow ? LANDING_LECTURE_PHONE : LANDING_LECTURE_WIDE;

  // The line that is lit follows the phone: the step whose part of the video plays (LANDING_ORAL_STEPS).
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!video) return undefined;
    const tick = () => setStep(footageStep(LANDING_ORAL_STEPS, video.currentTime));
    video.addEventListener('timeupdate', tick);
    tick();
    return () => video.removeEventListener('timeupdate', tick);
  }, [video]);

  return (
    <section id="study" className="p3-study" data-cut={narrow ? 'phone' : 'wide'} aria-labelledby="study-h">
      <div className="p3-study-head">
        <h2 id="study-h" className="p3-h2">
          {bind(STUDY.title)}
        </h2>
        <p>{bind(STUDY.text)}</p>
      </div>
      <Shot name="plan" footage={LANDING_PLAN} title={bind(STUDY.plan.title)} player={<Footage footage={LANDING_PLAN} still={still} />}>
        <p>{bind(STUDY.plan.text)}</p>
      </Shot>
      <Shot name="lecture" footage={lecture} title={bind(STUDY.lecture.title)} player={<Footage footage={lecture} still={still} />}>
        <p>{bind(STUDY.lecture.text)}</p>
      </Shot>
      <Shot name="oral" footage={LANDING_ORAL} title={STUDY.oral.title} player={<Footage ref={setVideo} footage={LANDING_ORAL} still={still} />}>
        <ol className="p3-steps">
          {STUDY.oral.steps.map((text, n) => (
            <li key={text} data-on={n === step ? '' : undefined}>
              {bind(text)}
            </li>
          ))}
        </ol>
      </Shot>
    </section>
  );
}
