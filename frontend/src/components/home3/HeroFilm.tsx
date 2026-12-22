import { useEffect, useState } from 'react';
import { LANDING_FILM_PHONE, LANDING_FILM_WIDE } from '../../lib/footage';
import Footage from '../film/Footage';
import { usePrefersReducedMotion } from '../landing/usePrefersReducedMotion';
import { FILM } from './copy3';

type State = 'still' | 'playing' | 'paused' | 'ended';

const LABEL: Record<State, string> = { still: FILM.watch, playing: FILM.stop, paused: FILM.go, ended: FILM.again };
const ICON: Record<State, string> = {
  still: 'M8 5.5v13l11-6.5z',
  paused: 'M8 5.5v13l11-6.5z',
  playing: 'M8 6v12M16 6v12',
  ended: 'M4.5 12a7.5 7.5 0 1 0 2.6-5.7M4.5 4v4.5H9',
};

/**
 * The landing's drawn film over its picture (HeroTop): it starts by itself, plays once and stays on its last drawing.
 * Its one button stops it, lets it go on and shows it again (a picture that moves for longer than five seconds must
 * be possible to stop). With reduced motion or on a thin connection nothing is fetched until the button is pressed.
 */
export default function HeroFilm({ phone, thin }: { phone: boolean; thin: boolean }) {
  const reduce = usePrefersReducedMotion();
  const [asked, setAsked] = useState(false);
  const [held, setHeld] = useState(false);
  /** A press while there is no video (its parts failed) gives the player another try. */
  const [tries, setTries] = useState(0);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [state, setState] = useState<State>('still');
  const on = asked || !(reduce || thin);

  // What the button offers follows the video itself: a browser may refuse to start it (a power saver).
  useEffect(() => {
    if (!video) {
      setState('still');
      return undefined;
    }
    const read = () => setState(video.ended ? 'ended' : video.paused ? 'paused' : 'playing');
    const events = ['playing', 'pause', 'ended'] as const;
    for (const name of events) video.addEventListener(name, read);
    return () => {
      for (const name of events) video.removeEventListener(name, read);
    };
  }, [video]);

  const press = () => {
    if (state === 'playing') {
      setHeld(true);
      return;
    }
    setAsked(true);
    setHeld(false);
    // Here, inside the press: a video that was refused may start now, and an ended one starts again.
    if (video) void video.play()?.catch(() => undefined);
    else if (on) setTries((n) => n + 1);
  };

  return (
    <>
      {on ? <Footage key={tries} ref={setVideo} footage={phone ? LANDING_FILM_PHONE : LANDING_FILM_WIDE} still={false} play={!held} once /> : null}
      <button type="button" className="p3-film-btn" aria-label={LABEL[state]} title={LABEL[state]} onClick={press}>
        <svg viewBox="0 0 24 24" fill={state === 'still' || state === 'paused' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={ICON[state]} />
        </svg>
      </button>
    </>
  );
}
