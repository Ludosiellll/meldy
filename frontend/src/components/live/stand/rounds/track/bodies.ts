/**
 * How the class moves on the track besides running: thrown over by a bar or a ball, dropped in at the start, waiting in
 * a pen, thrown up by its floor, bowled over, glad. Every movement is a curve of the time since its moment, so it is
 * the same on a fast and on a slow screen. Pure (bodies.test.ts).
 *
 * Map units, seconds, radians about the hips (`lean` forward, `roll` to its right).
 */
import { track } from '../../../../../lib/live/move';
import { easeOutBack } from '../../plan';
import type { ActorDraw } from '../types';

const TAU = Math.PI * 2;
const share = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => {
  const u = share(v);
  return u * u * (3 - 2 * u);
};
/** Up and down again in 0…1. */
const arc = (u: number) => (u <= 0 || u >= 1 ? 0 : 4 * u * (1 - u));
/** The body gives way as it comes down and springs back. */
const thud = (s: number) => (s < 0 || s > 0.4 ? 0 : 0.22 * Math.exp(-s * 9) * Math.cos(s * 16));

/** Facing the viewer, and facing the gates. */
export const TO_CLASS = 0;
export const TO_GATES = Math.PI;

// ── a hit ──

/** In the air as long as the room pushes it; it lies until it may move again, and is on its feet by a jump. */
const HIT_AIR_S = track.PUSH_MS / 1000;
const HIT_FREE_S = track.HIT_HOLD_MS / 1000;
const HIT_TOP = 62;
const HIT_BOUNCE = 12;
const KIP_S = 0.26;
/** When all of a hit has been drawn. */
export const HIT_S = HIT_FREE_S + KIP_S;

/**
 * Knocked over `s` seconds ago, pushed towards `facing` by the room: over once in the air, flat on its back, up again.
 * The run it is let go into has begun under it by then. False: it is over.
 */
export function knocked(s: number, facing: number, calm: boolean, out: ActorDraw): boolean {
  if (s < 0 || s >= HIT_S) return false;
  if (s < HIT_AIR_S) {
    const u = s / HIT_AIR_S;
    out.facing = facing;
    out.z = HIT_TOP * arc(u);
    out.pose = u < 0.45 || calm ? 'fall' : 'lie';
    out.rate = u < 0.45 ? 1.6 : 2.8;
    if (!calm) out.lean = TAU * u;
    return true;
  }
  const down = s - HIT_AIR_S;
  if (s < HIT_FREE_S - 0.06) {
    out.facing = facing;
    out.pose = 'lie';
    out.rate = 2.8;
    out.z = HIT_BOUNCE * arc(down / 0.16);
    out.squash = calm ? 0 : thud(down);
    return true;
  }
  // to its feet with a spring; the legs are the walk's own already
  out.z = calm ? 0 : 15 * arc((s - HIT_FREE_S + 0.06) / KIP_S);
  return true;
}

// ── the start ──

const DROP_FROM = 620;
export const DROP_S = 0.5;
/** The class comes down within this long, the first ones in the middle. */
export const DROP_SPREAD_S = 0.75;
export const dropDelay = (seed: number) => seed * DROP_SPREAD_S;

/** Let down at the start `s` seconds after its turn came (negative: not yet). False: it stands. */
export function droppedIn(s: number, out: ActorDraw): boolean {
  if (s >= DROP_S) return false;
  out.facing = TO_GATES;
  if (s < 0) {
    out.hidden = true;
    return true;
  }
  const u = s / DROP_S;
  out.z = Math.max(0, DROP_FROM * (1 - u * u));
  out.pose = 'fall';
  out.lean = 0.18 * (1 - u);
  return true;
}

/** On its marks: `left` seconds before the start it bends, and is off with the barrier. */
export function onMarks(left: number, seed: number, calm: boolean, out: ActorDraw): void {
  out.facing = TO_GATES;
  out.pose = 'ready';
  out.rate = 0.9 + 0.35 * seed;
  if (calm) return;
  const k = smooth((0.95 - left - 0.25 * seed) / 0.3);
  out.lean = 0.24 * k;
  out.squash = 0.09 * k;
}

// ── in a pen ──

const HOP_S = 0.36;

/** Waiting in its pen: turned to the class, a hop now and then, each at its own times. */
export function waiting(at: number, seed: number, calm: boolean, out: ActorDraw): void {
  out.pose = 'idle';
  out.facing = TO_CLASS + (seed - 0.5) * 0.7;
  if (calm) return;
  const every = 1.1 + 1.1 * ((seed * 7.3) % 1);
  const s = (at + seed * 11) % every;
  if (s < 0.1) out.squash = 0.1 * smooth(s / 0.1);
  else if (s < 0.1 + HOP_S) {
    const u = (s - 0.1) / HOP_S;
    out.z = (20 + 12 * seed) * arc(u);
    out.squash = -0.06 * (1 - u);
    out.pose = 'cheer';
  }
}

/** The last seconds in a pen: it looks at the floor it stands on. */
export function wary(at: number, seed: number, calm: boolean, out: ActorDraw): void {
  out.pose = 'ready';
  out.rate = 1.1 + 0.5 * seed;
  out.facing = TO_CLASS + (seed - 0.5) * 0.5;
  out.lean = 0.2 + (calm ? 0 : 0.05 * Math.sin(at * (3 + 2 * seed) + seed * 20));
}

/** The floor trembles, `k` (0…1) of the way to the blow: arms out, from foot to foot. */
export function shaken(at: number, k: number, seed: number, calm: boolean, out: ActorDraw): void {
  wary(at, seed, calm, out);
  if (calm) return;
  out.pose = 'ready';
  out.rate = 1.8;
  out.upper = 'cheer';
  out.lean = 0.12;
  out.roll = (0.04 + 0.07 * k) * Math.sin(at * (31 + 6 * seed) + seed * 40);
  out.squash = 0.03 * k * Math.sin(at * 53 + seed * 17);
}

// ── thrown up by its floor ──

/** The floor turns up this far in so long, and lies down again this long after the blow. */
export const FLIP = (60 * Math.PI) / 180;
export const FLIP_S = 0.14;
const FLIP_CALM_S = 0.4;
export const CLOSE_AFTER_S = 2;
export const CLOSE_S = 0.3;

/** How far a wrong floor is turned up `s` seconds after the blow. */
export function flipAngle(s: number, calm: boolean): number {
  if (s <= 0) return 0;
  const shut = 1 - smooth((s - CLOSE_AFTER_S) / CLOSE_S);
  if (calm) return FLIP * smooth(s / FLIP_CALM_S) * shut;
  const u = s / FLIP_S;
  // up like a spring: past its end, and still in three tenths
  const up = u < 1 ? u * u * (1.6 - 0.6 * u) : 1 + 0.13 * Math.exp(-(s - FLIP_S) * 11) * Math.sin((s - FLIP_S) * 34);
  return FLIP * up * shut;
}

/** One thrown up by its floor: where it stood, and its own way to fly. */
export interface Thrown {
  x: number;
  y: number;
  seed: number;
}

const RIDE_S = 0.1;
/** Whoever is thrown comes down this far inside the rails. */
const RAIL_IN = 70;
/** How long it is in the air by its seed, how high over its way it goes, and how it comes down. */
const flightS = (seed: number) => 1.12 + 0.22 * ((seed * 3.7) % 1);
const topOf = (seed: number) => 290 + 150 * ((seed * 5.3) % 1);
const BOUNCE = 18;
const BOUNCE_S = 0.3;

/** Seconds after the blow at which it comes down. */
export const landsAt = (seed: number) => RIDE_S + flightS(seed);

/**
 * `s` seconds after the blow; `out.x`, `out.y` come in as the place the room put it down at. It rides its floor up,
 * leaves it, turns over in the air and comes down flat.
 */
export function thrown(p: Thrown, s: number, calm: boolean, out: ActorDraw): void {
  const to = { x: Math.min(track.TRACK_W - RAIL_IN, Math.max(RAIL_IN, out.x)), y: out.y };
  const hinge = Math.max(0, track.GATE_Y - p.y);
  const side = p.seed < 0.5 ? -1 : 1;
  out.ghost = false;
  out.ice = false;
  out.facing = TO_CLASS + side * 0.5 * ((p.seed * 9.1) % 1);
  const ride = Math.min(Math.max(0, s), RIDE_S);
  const angle = flipAngle(ride, calm);
  const from = { y: track.GATE_Y - hinge * Math.cos(angle), z: hinge * Math.sin(angle) };
  if (s < RIDE_S) {
    out.x = p.x;
    out.y = from.y;
    out.z = from.z;
    out.pose = 'fall';
    out.lean = calm ? 0 : angle;
    return;
  }
  const air = flightS(p.seed);
  const u = (s - RIDE_S) / air;
  if (u < 1) {
    out.x = p.x + (to.x - p.x) * u;
    out.y = from.y + (to.y - from.y) * u;
    out.z = from.z * (1 - u) + topOf(p.seed) * arc(u);
    out.pose = u < 0.52 || calm ? 'fall' : 'lie';
    out.rate = 1.5;
    if (calm) return;
    const turns = p.seed > 0.62 ? 2 : 1;
    out.lean = angle + (TAU * turns - angle) * u;
    out.roll = side * (0.35 + 0.5 * ((p.seed * 2.9) % 1)) * Math.sin(Math.PI * u);
    return;
  }
  const down = s - RIDE_S - air;
  out.pose = 'lie';
  out.rate = 1.5;
  out.z = calm ? 0 : BOUNCE * arc(down / BOUNCE_S);
  out.squash = calm ? 0 : thud(down) + 0.5 * thud(down - BOUNCE_S);
}

// ── bowled over on the track ──

const SKITTLE_S = 0.85;
const SKITTLE_TOP = 190;
/** How far from its place it comes down; it is drawn back there as it gets up. */
const ASIDE = 70;
const RAIL = 150;

export const skittleLands = SKITTLE_S;

/** Struck by a ball of the blow `s` seconds ago: up over it like a skittle, down flat a little aside. */
export function bowled(s: number, seed: number, calm: boolean, out: ActorDraw): boolean {
  out.ghost = false;
  if (s < 0) {
    out.pose = 'ready';
    out.facing = TO_GATES;
    return true;
  }
  // by the rails to the middle: nobody comes down on the grass
  const side = out.x < RAIL ? 1 : out.x > track.TRACK_W - RAIL ? -1 : seed < 0.5 ? -1 : 1;
  const u = Math.min(1, s / SKITTLE_S);
  out.ice = false;
  out.x += side * ASIDE * u;
  out.y += 34 * u;
  out.facing = TO_GATES + side * 0.6;
  if (u < 1) {
    out.z = (SKITTLE_TOP + 50 * seed) * arc(u);
    out.pose = u < 0.45 || calm ? 'fall' : 'lie';
    out.rate = 1.7;
    if (!calm) {
      out.lean = -TAU * u;
      out.roll = side * 0.7 * Math.sin(Math.PI * u);
    }
    return true;
  }
  const down = s - SKITTLE_S;
  out.pose = 'lie';
  out.rate = 1.7;
  out.z = calm ? 0 : BOUNCE * arc(down / BOUNCE_S);
  out.squash = calm ? 0 : thud(down);
  return true;
}

// ── glad ──

/** Right: it faces the class and hops, every third one struts. */
export function glad(s: number, id: number, seed: number, calm: boolean, out: ActorDraw): boolean {
  const own = s - 0.12 - 0.3 * seed;
  out.facing = TO_CLASS + (seed - 0.5) * 0.4;
  if (own < 0) {
    out.pose = 'idle';
    return true;
  }
  if (id % 3 === 0) {
    out.pose = 'taunt';
    out.rate = 0.9 + 0.2 * seed;
    return true;
  }
  out.pose = 'cheer';
  if (calm) return true;
  const every = 0.62 + 0.3 * ((seed * 6.1) % 1);
  const u = ((own + seed) % every) / 0.4;
  out.z = (26 + 14 * seed) * arc(u);
  out.squash = u >= 1 && u < 1.2 ? 0.06 : 0;
  return true;
}

// ── a spring for the letters ──

/** 1 → 1.3 → 1 in three tenths, with a little too much on the way back. */
export function letterPop(s: number): number {
  if (s <= 0 || s >= 0.45) return 1;
  return s < 0.3 ? 1 + 0.3 * Math.sin((Math.PI * s) / 0.3) : 1 - 0.05 * Math.sin((Math.PI * (s - 0.3)) / 0.15);
}

/** 0 → 1 with overshoot in `d` seconds. */
export const popIn = (s: number, d: number) => (s <= 0 ? 0 : s >= d ? 1 : easeOutBack(s / d));
