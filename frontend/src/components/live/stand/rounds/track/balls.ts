/**
 * Where the balls of the course are drawn. A ball waits on the wall over its lane, so the class sees which lane is next;
 * the boss's stomp knocks it over the gates; it comes down on its mark and rolls, from there on exactly where the room
 * counts its hits (lib/live/move/course.ts). At the blow six more sweep the track of those who did not arrive. Pure.
 */
import { track } from '../../../../../lib/live/move';

/** The wall the balls wait on: its line on the map and its height (worlds/track.ts). */
export const WALL_Y = 178;
export const WALL_Z = 185;
/** It pops up this long before it is knocked off, and grows to its size in so long. */
const WAITS_MS = 1500;
const POPS_MS = 320;
/** How high over the straight line from the wall to the track it flies. */
const LOB = 250;
/** This share of the flight it only rises. */
const UP_FIRST = 0.09;
/** The hop after it comes down: how high and how long. */
const HOP = 26;
const HOP_MS = 260;
/** How flat it lands, how flat it is for a moment when it is knocked off. */
const SQUASH_LAND = 0.22;
const SQUASH_KNOCK = 0.3;
/** The balls of the blow: how far apart in time they are knocked off, how long they fly, how fast they sweep. */
const SWEEP_FLY_MS = 420;
const SWEEP_V = 700;
export const LANES: readonly number[] = [100, 300, 500, 700, 900, 1100];

export interface DrawnBall {
  x: number;
  y: number;
  /** Height of its lowest point. */
  z: number;
  /** How far it has turned towards the viewer, radians. */
  spin: number;
  squash: number;
  scale: number;
  /** 0…1: the ring where it comes down is this far closed; 0: no ring. */
  ring: number;
}

export const newBall = (): DrawnBall => ({ x: 0, y: 0, z: 0, spin: 0, squash: 0, scale: 1, ring: 0 });

const share = (v: number) => Math.min(1, Math.max(0, v));
/** Out of nothing with a little too much, then its size. */
const pop = (k: number) => (k >= 1 ? 1 : k <= 0 ? 0 : 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2);
/** A dent that comes at once and goes in `ms`, with one swing back. */
const dent = (t: number, ms: number) => (t < 0 || t > ms * 2 ? 0 : Math.exp((-t / ms) * 2.2) * Math.cos((t / ms) * 3.6));

/** One ball of the plan at `t` ms of the round. False: it is not there. */
export function planBall(c: track.Course, ball: track.Ball, t: number, out: DrawnBall): boolean {
  const since = t - ball.leftMs;
  if (since < -WAITS_MS) return false;
  out.x = ball.x;
  out.squash = out.ring = 0;
  out.scale = 1;
  if (since < 0) {
    // it waits, and shivers as the boss is in the air over it
    out.y = WALL_Y;
    out.z = WALL_Z;
    out.spin = 0.12 * Math.sin(since / 70) * share((since + 500) / 300);
    out.scale = pop((since + WAITS_MS) / POPS_MS);
    out.squash = 0.12 * dent(since + WAITS_MS - POPS_MS, 160);
    out.ring = share((since + 700) / 1400);
    return true;
  }
  if (since < track.FLY_MS) {
    flown(since / track.FLY_MS, track.GATE_Y + c.land, track.FLY_MS, track.BALL_V, out);
    out.squash = SQUASH_KNOCK * dent(since, 110);
    out.ring = share((since + 700) / 1400);
    return true;
  }
  const y = track.ballY(c, ball, t);
  if (y === null) return false;
  const landed = since - track.FLY_MS;
  const u = landed / HOP_MS;
  out.y = y;
  out.z = u < 1 ? HOP * 4 * u * (1 - u) : 0;
  out.spin = FLIGHT_TURN + (y - track.GATE_Y - c.land) / track.BALL_R;
  out.squash = SQUASH_LAND * dent(landed, 90) + (u > 1 ? 0.1 * dent(landed - HOP_MS, 90) : 0);
  return true;
}

/** How far a ball has turned when it comes down. */
const FLIGHT_TURN = 7;

/** `u` of a flight from the wall to `land`: fast off the wall, held back by the air to the speed it rolls on with. */
function flown(u: number, land: number, ms: number, roll: number, out: DrawnBall): void {
  const far = land - WALL_Y;
  // up first, clear of the letters on the wall's edge, then away
  const left = Math.min(1, (1 - u) / (1 - UP_FIRST));
  const end = Math.min(1, (roll * ms * (1 - UP_FIRST)) / 1000 / far);
  // from 0 to 1 with the slope `end` at 1
  const k = 1 - left * left * (1 - end) - left * end;
  out.y = WALL_Y + far * k;
  out.z = Math.max(0, WALL_Z * (1 - u) + LOB * 4 * u * (1 - u));
  out.spin = FLIGHT_TURN * u;
}

/** One of the six at the blow, `t` ms after it (negative: it waits on the wall). `end`: where the track ends, map y. */
export function sweepBall(lane: number, t: number, end: number, out: DrawnBall): boolean {
  const own = t - ((lane * 5) % LANES.length) * 25;
  if (own < -650) return false;
  out.x = LANES[lane];
  out.squash = out.ring = 0;
  out.scale = 1;
  if (own < 0) {
    out.y = WALL_Y;
    out.z = WALL_Z;
    out.spin = 0;
    out.scale = pop((own + 650) / POPS_MS);
    return true;
  }
  const land = track.GATE_Y + 90;
  if (own < SWEEP_FLY_MS) {
    flown(own / SWEEP_FLY_MS, land, SWEEP_FLY_MS, SWEEP_V, out);
    out.squash = SQUASH_KNOCK * dent(own, 90);
    return true;
  }
  const rolls = (own - SWEEP_FLY_MS) / 1000;
  out.y = land + rolls * SWEEP_V;
  out.z = Math.abs(Math.sin(rolls * 9)) * 34 * Math.exp(-rolls * 1.6);
  out.spin = FLIGHT_TURN + (rolls * SWEEP_V) / track.BALL_R;
  return out.y <= end + track.BALL_R * 2;
}

/** Whose ball it is that bowls over a character at `x`. */
export function laneAt(x: number): number {
  let lane = 0;
  LANES.forEach((at, i) => {
    if (Math.abs(at - x) < Math.abs(LANES[lane] - x)) lane = i;
  });
  return lane;
}

/** When the ball of its lane reaches a character there, seconds after the blow. */
export function sweptAt(x: number, y: number): number {
  const lane = laneAt(x);
  const own = SWEEP_FLY_MS / 1000 + Math.max(0, y - track.BALL_R * 0.8 - track.GATE_Y - 90) / SWEEP_V;
  return own + ((lane * 5) % LANES.length) * 0.025;
}
