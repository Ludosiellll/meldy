/**
 * How a character moves, on the projector and on the phone alike: a walk, a run or standing told from the room's
 * positions, the fall with its tile, the climb out of the pit as a ghost. One set of rules for both screens; what the
 * two need differently (how fast is a run, how it is measured) is a WalkRule. Pure, tested in actors.test.ts.
 */
import { COLLAPSE, dropHeight } from '../../../lib/live/three/arenaPlan';
import { easeOutBack } from './plan';
import type { ActorDraw } from './rounds/types';

/** When a character runs, turns and jumps. */
export interface WalkRule {
  /** Map units a second over which it runs. */
  run: number;
  /** How quickly its measured speed follows the steps, 1/s; 0: the speed of each frame's own step. */
  ease: number;
  /** A run ends after this long without a step, seconds. */
  rest: number;
  /** A longer step is the room putting it elsewhere, not a run; Infinity: every step is walked. */
  snap: number;
  /** It turns with a step longer than this, map units, or (`turnAt` 0) with any step of a run. */
  turnAt: number;
}

/** The projector draws snapshots interpolated between two others: even steps, an eased speed. */
export const PROJECTOR_WALK: WalkRule = { run: 45, ease: 12, rest: 0, snap: 120, turnAt: 0.4 };
/**
 * The phone's own character is predicted and may miss a step on a frame (a command a little late): a run ends only
 * after a short stillness, or the clip would start again at every such frame.
 */
export const PHONE_WALK: WalkRule = { run: 25, ease: 0, rest: 0.12, snap: Infinity, turnAt: 0 };

/** A character's walk over the frames. `x`, `y`: where it was drawn last. */
export interface Walk {
  x: number;
  y: number;
  speed: number;
  running: boolean;
  /** Seconds since its last running step. */
  still: number;
  /** It has been drawn before: without that there is no step to measure. */
  placed: boolean;
}

export const newWalk = (x = 0, y = 0): Walk => ({ x, y, speed: 0, running: false, still: 0, placed: false });

/** A character standing or running at x, y: every other field of `out` as nothing special happens to it. */
export function walkTo(w: Walk, x: number, y: number, dt: number, rule: WalkRule, out: ActorDraw): void {
  const dx = x - w.x;
  const dy = y - w.y;
  const d = Math.hypot(dx, dy);
  let turned = false;
  if (!w.placed || d > rule.snap) w.speed = 0;
  else if (dt > 0) {
    const step = d / dt;
    w.speed = rule.ease > 0 ? w.speed + (step - w.speed) * Math.min(1, dt * rule.ease) : step;
    turned = rule.turnAt > 0 ? d > rule.turnAt : w.speed > rule.run;
  } else if (rule.ease === 0) w.speed = 0;
  w.placed = true;
  if (w.speed > rule.run) {
    w.running = true;
    w.still = 0;
  } else if (w.running) {
    w.still += Math.max(0, dt);
    if (w.still >= rule.rest) w.running = false;
  }
  out.x = x;
  out.y = y;
  out.z = 0;
  out.pose = w.running ? 'run' : 'idle';
  out.facing = turned ? Math.atan2(dx, dy) : null;
  out.ghost = false;
  out.ice = true;
  out.spin = out.lean = out.roll = out.squash = 0;
  out.alpha = out.rate = 1;
  out.upper = null;
  out.hidden = false;
}

/** After a frame: where the character was drawn. A round that moved it itself leaves it standing. */
export function walkDrawn(w: Walk, out: Readonly<ActorDraw>, moved: boolean): void {
  w.x = out.x;
  w.y = out.y;
  if (!moved) return;
  w.speed = 0;
  w.running = false;
}

/** A draw to be filled by walkTo: one per screen, reused for every character. */
export function newDraw(): ActorDraw {
  return { x: 0, y: 0, z: 0, pose: 'idle', facing: null, ghost: false, ice: true, spin: 0, lean: 0, roll: 0, squash: 0, alpha: 1, rate: 1, upper: null, hidden: false };
}

/** A number of 0…1 for a character's id, spread evenly over neighbouring ids and the same on every screen. */
export function seedOf(id: number): number {
  const k = Math.abs(id) * 0.6180339887498949;
  return k - Math.floor(k);
}

/** Up to 0.36 s by the id: a class that cheers all at once looks like one character copied. */
export const cheerDelay = (id: number): number => ((Math.abs(id) * 7) % 10) * 0.04;

// ── the fall ──

/** A fallen character drops this long before it rises as a ghost, seconds. */
export const FALL_S = 0.75;
/** How long a ghost takes to climb out of the pit, seconds. */
export const RISE_S = 1.0;
/** A fall is seen once a frame shows it this far in (~70 map units down); a frame that would skip that shows it so. */
const FALL_SEEN_S = 0.33;
/** A ghost climbs from this far under the floor, map units. */
const CLIMB_FROM = 170;

/** A character of `res.fell`, kit seconds: its tile starts to drop; it rises as a ghost; whether its tile drops at all. */
export interface FallPlan {
  start: number;
  rise: number;
  tile: boolean;
  /** A frame has drawn it at least FALL_SEEN_S into its fall. */
  drawn: boolean;
}

/** How a fallen character is drawn in one frame: in the pit (held where it stood) at height `z`, or climbing out. */
export type FallFrame = { pit: true; z: number; falling: boolean } | { pit: false; climb: number };

/**
 * A fallen character in the frame drawn at kit second `at`: still on its shaking tile, dropping with it (or by itself
 * when its tile stays: a phone gone away), then climbing out as a ghost (`climb` 0…1). Every fallen character is
 * drawn falling in at least one frame: a frame that comes after its whole fall without one (a slow projector) shows
 * it in the fall, and its climb starts from that frame.
 */
export function fallFrame(f: FallPlan, at: number): FallFrame {
  if (at < f.start) return { pit: true, z: 0, falling: false };
  let u = at - f.start;
  if (at >= f.rise) {
    if (f.drawn) return { pit: false, climb: (at - f.rise) / RISE_S };
    // no frame showed its fall deep enough (it fell between two frames): this one does, the climb starts after it
    f.rise = at;
    u = FALL_SEEN_S;
  }
  if (u >= FALL_SEEN_S) f.drawn = true;
  const z = f.tile ? dropHeight(f.start + u, f.start) : -650 * u * u;
  return { pit: true, z: Math.max(COLLAPSE.gone, z), falling: true };
}

/** The climb at `k` (0…1): from where it fell to where the room has it now, up through the floor. */
export function climbTo(from: { x: number; y: number }, to: { x: number; y: number }, k: number, out: ActorDraw): void {
  const m = Math.min(1, k * 1.4);
  out.x = from.x + (to.x - from.x) * m;
  out.y = from.y + (to.y - from.y) * m;
  out.z = -CLIMB_FROM + CLIMB_FROM * easeOutBack(k);
}
