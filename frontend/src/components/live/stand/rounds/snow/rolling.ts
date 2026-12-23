/**
 * Where the train is drawn at a moment of the round: where the room counts it (lib/live/move/train.ts), and round that
 * what a train does: it comes in from the right and brakes with a jolt, its wagons follow the engine one after another
 * at a turn, and at zero the wheels lock and they run into each other. A function of the time alone, so a screen that
 * joins in the middle, or drops frames, is at the right place at once.
 */
import { train } from '../../../../../lib/live/move';
import { share } from './ease';
import { ARRIVE_LEAST_MS, ARRIVE_MS, STOP_BEFORE_MS } from './times';

const { PERIOD_MS, swing, wagonX } = train;

export interface Rolling {
  xs: number[];
  /** Radians along the rails, positive: to the left, the way the engine looks. */
  rocks: number[];
  engine: number;
  engineRock: number;
  /** How fast it goes, map units a second. */
  speed: number;
}

export const newRolling = (): Rolling => ({ xs: [], rocks: [], engine: 0, engineRock: 0, speed: 0 });

/** It rolls in from this far, still going this fast when the brakes bite, map units (a second). */
const FROM = 1150;
const JOLT = 240;
/** Each wagon does it this much after the one before it: the couplings have play. */
const PLAY_S = 0.045;
const LAG_MS = 35;
/** The stop at zero is as hard as if it had gone at least this fast. */
const LOCK = 190;
/** How it swings after a stop. */
const SWING = 15;
const FADE = 6.5;

/** Past the place and back again, `s` seconds after a stop at `v` units a second. */
const recoil = (v: number, s: number) => (s <= 0 ? 0 : (v * Math.exp(-FADE * s) * Math.sin(SWING * s)) / SWING);

/** Map units to the right of its place, `s` seconds before (above 0) or after its stop. */
function arriving(s: number): number {
  if (s <= 0) return -recoil(JOLT, -s);
  const all = ARRIVE_MS / 1000;
  const brake = (FROM - JOLT * all) / (all * all);
  return JOLT * s + brake * s * s;
}

/**
 * `t`: ms after the opening (below 0 in the countdown), `length`: how long the round is open, ms. `arrives`: the
 * countdown was seen from its start. `calm`: no jolts and no swing.
 */
export function rolling(n: number, t: number, length: number, arrives: boolean, calm: boolean, out: Rolling): Rolling {
  const turn = (2 * Math.PI) / PERIOD_MS;
  const speedAt = (ms: number) => swing(n) * turn * 1000 * Math.cos(turn * ms);
  const stopped = t - length;
  out.speed = t > 0 && stopped < 0 ? speedAt(t) : 0;
  const crash = speedAt(length);
  const lock = Math.sign(crash) * Math.max(LOCK, Math.abs(crash));
  const place = (i: number): [x: number, rock: number] => {
    const car = i + 1;
    const lag = calm ? 0 : LAG_MS * car;
    let x = wagonX(i, n, share(Math.max(0, t - lag) / length) * length);
    if (calm) return [x, 0];
    let rock = 0;
    if (t < 0 && arrives) {
      const s = (-STOP_BEFORE_MS - t) / 1000 + PLAY_S * car;
      x += arriving(s);
      if (s > 0) {
        // the brakes push it forward, harder and harder, and the wheels rattle under it
        rock = 0.035 * share((ARRIVE_MS / 1000 - s) * 1.5) + 0.008 * Math.sin(x / 19 + car * 2);
        out.speed = -(JOLT + 600 * s);
      } else rock = 0.05 * Math.exp(FADE * s) * Math.cos(SWING * s);
    } else if (t > 0) {
      const s = (stopped - lag) / 1000;
      if (s > 0) {
        x += recoil(lock, s);
        rock = -Math.sign(lock) * 0.075 * Math.exp(-5 * s) * Math.cos(SWING * s);
      } else {
        const k = Math.cos(turn * (t - lag));
        // it leans back as it sets off and rattles with the way it has made
        rock = 0.018 * Math.sin(turn * (t - lag)) + 0.009 * Math.abs(k) * Math.sin(x / 9 + car * 2);
      }
    }
    return [x, rock];
  };
  out.xs.length = out.rocks.length = n;
  for (let i = 0; i < n; i++) [out.xs[i], out.rocks[i]] = place(i);
  // the engine goes where a wagon before the first one would
  [out.engine, out.engineRock] = place(-1);
  return out;
}

/** Whether a countdown with this much left is long enough to show the train come in, ms. */
export const canArrive = (left: number): boolean => left >= ARRIVE_LEAST_MS;
