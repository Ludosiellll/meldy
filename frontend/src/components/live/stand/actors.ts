/**
 * How a character moves, on the projector and on the phone alike: a walk, a run or standing told from the room's
 * positions, a hop, the flight of a caught one, the fall with its tile, the climb out of the pit as a ghost. One set of
 * rules for both screens; what the two need differently (how fast is a run, how it is measured) is a WalkRule. Pure,
 * tested in actors.test.ts.
 */
import { COLLAPSE, dropHeight } from '../../../lib/live/three/arenaPlan';
import type { ActorDraw } from './rounds/types';

/** 0…1 with a soft start and end. */
export function smooth(k: number): number {
  const u = Math.min(1, Math.max(0, k));
  return u * u * (3 - 2 * u);
}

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
  out.rooted = false;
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
  return { x: 0, y: 0, z: 0, pose: 'idle', facing: null, ghost: false, ice: true, spin: 0, lean: 0, roll: 0, squash: 0, alpha: 1, rate: 1, upper: null, hidden: false, rooted: false };
}

/** A number of 0…1 for a character's id, spread evenly over neighbouring ids and the same on every screen. */
export function seedOf(id: number): number {
  const k = Math.abs(id) * 0.6180339887498949;
  return k - Math.floor(k);
}

/** Up to 0.36 s by the id: a class that cheers all at once looks like one character copied. */
export const cheerDelay = (id: number): number => ((Math.abs(id) * 7) % 10) * 0.04;

// ── hops ──

/** On the floor before each hop: the landing of the last one, then a crouch. */
const HOP_GROUND_S = 0.2;
/** How deep the crouch is, and how much taller the body is as it leaves the floor (shares of its height). */
const CROUCH = 0.13;
const STRETCH = 0.06;

/** Seconds from one landing to the next for hops this high (map units). */
export const hopSeconds = (height: number): number => HOP_GROUND_S + 2 * Math.sqrt((2 * height) / COLLAPSE.gravity);

/**
 * Hops on the spot, one after another, `t` seconds after the first crouch began: a crouch, a stretch as it leaves the
 * floor, a free fall back (the kit bends the knees at the landing). Sets the height and the shape; true: the legs are off
 * the floor or about to be.
 */
export function hop(t: number, height: number, out: ActorDraw): boolean {
  const all = hopSeconds(height);
  const s = Math.max(0, t) % all;
  if (s < HOP_GROUND_S) {
    const g = s / HOP_GROUND_S;
    out.squash = CROUCH * smooth((g - 0.25) / 0.4) - (CROUCH + STRETCH) * smooth((g - 0.7) / 0.3);
    return g > 0.7;
  }
  const u = (s - HOP_GROUND_S) / (all - HOP_GROUND_S);
  out.z = height * 4 * u * (1 - u);
  out.squash = -STRETCH * (1 - smooth(u / 0.6));
  return u < 0.85;
}

// ── a catch ──

/** Seconds after the hunter's blow: in the air, going down on its back, getting up, on its feet by itself. */
export const THROWN = { fly: 0.45, back: 0.2, up: 0.85, over: 1 } as const;
/** How high it is thrown, map units. */
const THROW_HEIGHT = 70;
/** How closely it follows the room's place, 1/s: the room stops it dead, on the screen it slides to a stop. */
const SLIDE = 9;

/**
 * A caught character `u` seconds after the blow, on its way to where the room has it: thrown with its face to the hunter,
 * once over in the air, down on its back, a slide, up again. False: it is on its feet, the room moves it. `w`: where it
 * was drawn last; `out` comes as the walk left it. `calm`: no somersault.
 */
export function thrown(u: number, w: { readonly x: number; readonly y: number }, dt: number, calm: boolean, out: ActorDraw): boolean {
  if (!(u >= 0) || u >= THROWN.over) return false;
  const k = 1 - Math.exp(-SLIDE * Math.max(0, dt));
  out.x = w.x + (out.x - w.x) * k;
  out.y = w.y + (out.y - w.y) * k;
  if (out.facing !== null) out.facing += Math.PI;
  out.ice = false;
  if (u < THROWN.fly) {
    const f = u / THROWN.fly;
    out.z = THROW_HEIGHT * 4 * f * (1 - f);
    if (!calm) out.lean = -2 * Math.PI * f;
  }
  out.pose = u < THROWN.back ? 'fall' : u < THROWN.up ? 'lie' : 'getup';
  // on its back by the time it lands; up before the room lets it run
  out.rate = out.pose === 'getup' ? 2.2 : u < THROWN.fly ? 2 : 1;
  return true;
}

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

/** The climb at `k` (0…1): from where it fell to where the room has it now, up through the floor and no higher. */
export function climbTo(from: { x: number; y: number }, to: { x: number; y: number }, k: number, out: ActorDraw): void {
  const m = smooth(k * 1.4);
  out.x = from.x + (to.x - from.x) * m;
  out.y = from.y + (to.y - from.y) * m;
  out.z = -CLIMB_FROM * (1 - Math.min(1, k)) ** 3;
}
