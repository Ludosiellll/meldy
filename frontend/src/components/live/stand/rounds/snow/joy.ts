/**
 * How the right ones show it: they turn to the viewer and hop, each at its own pace, every third in its own way, the
 * fastest twice as high under a handful of paper. The last hop is always landed.
 */
import type { ActorDraw } from '../types';
import { share } from './ease';

/** How high, map units. */
const HIGH = { right: 20, fastest: 42 };
/** What pulls them down, map units a second squared: snappier than the real thing. */
const PULL = 900;
/** On the ground between two hops: the kit bends the knees of the landing, then a crouch for the next one. */
const GROUND_S = 0.18;
const CROUCH = 0.12;
/** One in three jeers at the boss instead: the seeds over this. */
const JEERS = 2 / 3;

export interface Joy {
  /** 0…1, the character's own. */
  seed: number;
  fastest: boolean;
}

/** One hop of a height, from the bent knees to the landing. */
const hopS = (high: number): number => 2 * Math.sqrt((2 * high) / PULL) + GROUND_S;

/** The character `s` seconds into a cheer of `length`. Returns whether it is still at it. */
export function joy({ seed, fastest }: Joy, s: number, length: number, calm: boolean, out: ActorDraw): boolean {
  const jeers = !fastest && seed > JEERS;
  const pace = 0.9 + 0.3 * seed;
  const high = fastest ? HIGH.fastest : HIGH.right;
  const all = hopS(high) / pace;
  // the hops that fit
  const end = calm || jeers ? length : Math.floor(length / all) * all;
  if (s < 0 || s >= end) return false;
  out.pose = jeers ? 'taunt' : 'cheer';
  out.rate = pace;
  out.facing = (seed - 0.5) * 0.5;
  if (calm || jeers) return true;
  const u = (s % all) * pace;
  if (u < GROUND_S) out.squash = CROUCH * Math.sin(Math.PI * share((u / GROUND_S - 0.4) / 0.6));
  else {
    const k = (u - GROUND_S) / (hopS(high) - GROUND_S);
    out.z = high * 4 * k * (1 - k);
    // stretched as it leaves the ground
    out.squash = -0.06 * share(1 - 2 * k);
  }
  return true;
}
