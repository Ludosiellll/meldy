/**
 * How a character's body answers to its own movement: it turns with weight, leans into a run and a bend, dips when it
 * sets off, stops or lands, and tumbles when the floor goes. Pure, no allocation per frame, and the same at any frame
 * rate: the springs are solved exactly, so a projector at 10 frames a second shows the same movement in fewer pictures.
 *
 * Map units and seconds in, radians and shares of the height out.
 */
import type { Gait } from '../pose';

/** Ground speed of each run clip as it was animated, units/s (the planted foot's speed under a body 2.2 m tall). */
const PACE: Readonly<Record<Gait, number>> = { run: 215, jog: 135, sprint: 220 };
/** Where in the clip the left foot comes down, 0…1; the right one half a turn later. */
const LEFT_DOWN: Readonly<Record<Gait, number>> = { run: 0.117, jog: 0.042, sprint: 0.138 };

/** A run slower than this is a jog; it picks up again a little later, so a speed at the edge does not flicker. */
const JOG_BELOW = 110;
const RUN_ABOVE = 130;

/** Stiffness of the turn and the leans, rad/s: a turn is over in about 0.3 s. */
const STIFF = 14;
const LEAN_RUN = 0.05;
const LEAN_START = 0.12;
const LEAN_BEND = 0.05;
const LEAN_BEND_MOST = 0.22;
/** A run at the room's full speed (backend/live_move.py), units/s. */
const FULL_SPEED = 260;
/** How long the body needs to believe a change of speed, s, and the change that gives the whole lean, units/s. */
const HEED_S = 0.12;
const HEED_SPEED = 130;

/** The dip: a spring with a little bounce, its peak 0.06 s after the kick. */
const DIP_W = 20;
const DIP_Z = 0.45;
const DIP_D = DIP_W * Math.sqrt(1 - DIP_Z * DIP_Z);
/** Peak of that spring for a kick of 1/s, so a kick can be given as the dip it makes. */
const DIP_PEAK = Math.exp((-DIP_Z * DIP_W * Math.acos(DIP_Z)) / DIP_D) / DIP_W;
export const DIP_LAND = 0.22;
export const DIP_STEP = 0.1;
/** A hop of this height (units) lands with the whole dip. */
const HOP = 17.5;
/** How long a body takes to start turning when the floor goes, s. */
const TIP_S = 0.12;
const SETS_OFF = 90;
const STANDS = 40;

/** The clip a run is shown with at this speed. */
export function gaitAt(speed: number, jogging: boolean): 'run' | 'jog' {
  return speed < (jogging ? RUN_ABOVE : JOG_BELOW) ? 'jog' : 'run';
}

/** The clip's pace for a speed: feet stay where they are put down, within what still looks like a run. */
export function gaitRate(gait: Gait, speed: number): number {
  return Math.min(1.35, Math.max(0.6, speed / PACE[gait]));
}

/** The foot that came down while the clip went from `before` to `now` (both 0…1 of it): -1 left, 1 right, 0 none. */
export function footDown(gait: Gait, before: number, now: number): -1 | 0 | 1 {
  const left = LEFT_DOWN[gait];
  if (passed(left, before, now)) return -1;
  return passed((left + 0.5) % 1, before, now) ? 1 : 0;
}

function passed(mark: number, before: number, now: number): boolean {
  return before <= now ? before < mark && mark <= now : mark > before || mark <= now;
}

/** One step of a critically damped spring; the new speed is left in `_v` (a plain variable would be a new number each time). */
const _v = new Float64Array(1);
function settle(x: number, v: number, to: number, w: number, dt: number): number {
  const e = x - to;
  const k = v + w * e;
  const d = Math.exp(-w * dt);
  _v[0] = (v - w * k * dt) * d;
  return to + (e + k * dt) * d;
}

export class BodyMotion {
  /** Map angle the body faces, and where it is turning to. */
  yaw = 0;
  private yawTo = 0;
  private yawV = 0;
  /** Forward, and to its right, about the feet. */
  lean = 0;
  roll = 0;
  private leanV = 0;
  private rollV = 0;
  /** Share of the height lost to the dip (a little below 0 as it springs back). */
  dip = 0;
  private dipV = 0;
  /** What it falls with, about the hips. */
  tumbleLean = 0;
  tumbleRoll = 0;
  /** Height it came down from in this step, units (0: it did not land). */
  landed = 0;
  /** The speed the body has got used to. */
  private heeded = 0;
  private moving = false;
  private top = 0;
  private fell = 0;
  private readonly spinLean: number;
  private readonly spinRoll: number;

  /** `seed`: 0…1, each character's own way to fall. `calm`: the system asks for less motion: it only turns. */
  constructor(
    seed: number,
    private readonly calm: boolean,
  ) {
    const other = (seed * 7.13) % 1;
    this.spinLean = (seed < 0.5 ? -1 : 1) * (1.2 + 1.4 * ((seed * 2) % 1));
    this.spinRoll = (other < 0.5 ? -1 : 1) * (1.2 + 1.4 * ((other * 2) % 1));
  }

  turnTo(yaw: number, instant: boolean): void {
    this.yawTo = yaw;
    if (!instant) return;
    this.yaw = yaw;
    this.yawV = 0;
  }

  /** A dip of this share of the height at its deepest. */
  kick(amount: number): void {
    if (!this.calm) this.dipV += amount / DIP_PEAK;
  }

  /** `v`: ground speed, units/s; `z`: height over the floor, units (negative: in the pit); `falling`: nothing under its feet. */
  step(dt: number, v: number, z: number, falling: boolean): void {
    this.landed = 0;
    // the short way round
    this.yawTo -= Math.round((this.yawTo - this.yaw) / (Math.PI * 2)) * Math.PI * 2;
    this.yaw = settle(this.yaw, this.yawV, this.yawTo, STIFF, dt);
    this.yawV = _v[0];
    if (this.calm) return;
    this.air(z);
    this.fall(dt, falling && z < 0);
    let lean = 0;
    let roll = 0;
    if (z <= 0 && !falling) {
      this.heeded += (v - this.heeded) * (1 - Math.exp(-dt / HEED_S));
      const push = Math.min(1, Math.max(-1, (v - this.heeded) / HEED_SPEED));
      lean = LEAN_RUN * Math.min(1, v / FULL_SPEED) + LEAN_START * push;
      // turning to its left (the angle grows) it banks to its left
      roll = -LEAN_BEND * this.yawV * Math.min(1, v / PACE.run);
      roll = Math.min(LEAN_BEND_MOST, Math.max(-LEAN_BEND_MOST, roll));
      if (this.moving ? v < STANDS : v > SETS_OFF) {
        this.moving = !this.moving;
        this.kick(DIP_STEP);
      }
    }
    this.lean = settle(this.lean, this.leanV, lean, STIFF, dt);
    this.leanV = _v[0];
    this.roll = settle(this.roll, this.rollV, roll, STIFF, dt);
    this.rollV = _v[0];
    this.spring(dt);
  }

  private air(z: number): void {
    if (z > 0.5) {
      this.top = Math.max(this.top, z);
      return;
    }
    // a step off a kerb is not a landing
    if (this.top > 5 && z > -5) {
      this.landed = this.top;
      this.kick(DIP_LAND * Math.min(1, Math.max(0.4, Math.sqrt(this.top / HOP))));
    }
    this.top = 0;
  }

  private fall(dt: number, falling: boolean): void {
    if (!falling) {
      this.fell = this.tumbleLean = this.tumbleRoll = 0;
      return;
    }
    this.fell += dt;
    // it tips over first, then turns at its own pace
    const t = this.fell - TIP_S * (1 - Math.exp(-this.fell / TIP_S));
    this.tumbleLean = this.spinLean * t;
    this.tumbleRoll = this.spinRoll * t;
  }

  private spring(dt: number): void {
    const x = this.dip;
    const v = this.dipV;
    if (Math.abs(x) < 1e-5 && Math.abs(v) < 1e-4) {
      this.dip = this.dipV = 0;
      return;
    }
    const a = DIP_Z * DIP_W;
    const e = Math.exp(-a * dt);
    const c = Math.cos(DIP_D * dt);
    const s = Math.sin(DIP_D * dt);
    this.dip = e * (x * c + ((v + a * x) / DIP_D) * s);
    this.dipV = e * (v * c - ((a * v + DIP_W * DIP_W * x) / DIP_D) * s);
  }
}
