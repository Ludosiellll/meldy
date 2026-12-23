/**
 * The round's result waits for the blow. The room sends it at zero, before the picture's blow (the boss lands, the
 * pens tip over); the scene says when that frame is drawn, and until then the board and the pills stay with the
 * question. It is never kept back for long: a result that is old when it comes, a round without its picture, and a
 * picture that is late are told without it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { StandState } from '../../../lib/live/move';
import { STALE_MS } from './plan';

/** The result is told this long after it came, blow or not (a projector drawing one frame a second). */
export const TELL_AT_LATEST_MS = 1200;

export interface Blow {
  /** The result may be shown; true whenever none is kept back. */
  told: boolean;
  /** The scene has drawn the blow of question `qi`. */
  blow(qi: number): void;
}

/**
 * `drawn`: the round's picture is on the screen. `serverNow`: the room's clock. `latest`: told by then, blow or not (a
 * phone waits for the player's own tile, which falls after the blow).
 */
export function useBlow(rs: StandState | null, drawn: boolean, serverNow: () => number | null, latest = TELL_AT_LATEST_MS): Blow {
  const res = rs?.phase === 'reveal' ? rs.res : null;
  const qi = res ? res.qi : null;
  const [toldQi, setToldQi] = useState<number | null>(null);
  // judged once, when the result is first here: nothing will be played for it
  const first = useRef<{ qi: number; atOnce: boolean } | null>(null);
  if (res && first.current?.qi !== res.qi) {
    const now = serverNow();
    first.current = { qi: res.qi, atOnce: res.void === true || (now !== null && now - res.at > STALE_MS) };
  }
  const told = qi === null || toldQi === qi || !drawn || first.current?.atOnce === true;
  useEffect(() => {
    if (qi === null) return undefined;
    // what was told stays told (the picture may come on in the middle of a reveal)
    if (told) {
      setToldQi(qi);
      return undefined;
    }
    const t = setTimeout(() => setToldQi(qi), latest);
    return () => clearTimeout(t);
  }, [qi, told, latest]);
  // in the same frame as the blow, not one later
  const blow = useCallback((of: number) => flushSync(() => setToldQi(of)), []);
  return { told, blow };
}
