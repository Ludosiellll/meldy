/**
 * «Полоса препятствий» as numbers: the course, its turning bars and its balls — the same formulas the room decides the
 * hits with (backend/live_move_rounds.py), so a screen draws a bar where it strikes. Times are ms after the round opened
 * (`serverNow() - state.opens`). Checked by both sides against contracts/live/track_cases.json (course.test.ts,
 * test_live_track.py); the rules are in docs/live/MODE_TRACK.md.
 */

export const TRACK_W = 1200;
/** The gates' line; the pens lie behind it (smaller y). */
export const GATE_Y = 600;
/** The far end of the pens. */
export const PEN_TOP = 240;
/** From the gates to the start line, by the round's seconds: 10, 15, 20, 30. */
const runOf = (timeS: number) => (timeS >= 30 ? 2000 : timeS >= 20 ? 1500 : timeS >= 15 ? 1100 : 700);
/** An arm's length, how near its axis a hit is, the post in the middle. */
export const BAR_R = 186;
export const BAR_HALF = 26;
export const POST_R = 26;
/** The bars draw into their posts this long before zero and hit nobody any more. */
export const FOLD_MS = 3000;
export const BALL_R = 78;
/** Units a second along the track. */
export const BALL_V = 180;
/** A ball's flight from the boss's hand to the track. */
export const FLY_MS = 700;
const WAVE_MS = 2600;
const FIRST_MS = 600;
const LAST_LAND_MS = 1500;
const LANES = 6;
/** A hit moves a character this far, over this long; it stands up when HIT_HOLD_MS are over. */
export const PUSH = 150;
export const PUSH_MS = 450;
export const HIT_HOLD_MS = 750;
const PLAYER_SPEED = 260;

export interface Bar {
  x: number;
  y: number;
  /** rad/s; the sign is the way it turns. */
  speed: number;
  /** rad at the opening. */
  start: number;
}

/** A pen behind its gate; its index is the option's. */
export interface Pen {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Course {
  timeS: number;
  n: number;
  /** From the gates to the start line. */
  length: number;
  /** The map's height. */
  h: number;
  startY: number;
  bars: readonly Bar[];
  pens: readonly Pen[];
  /** Balls land this far before the gates. */
  land: number;
  /** The run without a hit: the room takes it off the answer's time. */
  cleanMs: number;
}

/** A ball: when it leaves the boss, ms after the opening, and its lane's middle. */
export interface Ball {
  leftMs: number;
  x: number;
}

const tenth = (v: number) => Math.round(v * 10) / 10;

/** The course of a round of `timeS` seconds (`hello.time_s`) and `n` options. */
export function course(timeS: number, n: number): Course {
  const length = runOf(timeS);
  const near = (x: number, d: number, speed: number, start: number): Bar => ({ x, y: GATE_Y + d, speed, start });
  const bars = [near(200, 330, 1.1, 0.4), near(600, 330, -1.1, 1.2), near(1000, 330, 1.1, 2.1)];
  if (length >= 1600) bars.push(near(400, 1150, -1.1, 0.9), near(800, 1150, 1.1, 2.0));
  const bay = (TRACK_W - 40) / n;
  const pens = Array.from({ length: n }, (_, i) => ({ x: tenth(26 + bay * i), y: PEN_TOP, w: tenth(bay - 12), h: GATE_Y - PEN_TOP + 20 }));
  return {
    timeS,
    n,
    length,
    h: 800 + length,
    startY: GATE_Y + length + 60,
    bars,
    pens,
    land: Math.min(850, length - 250),
    cleanMs: Math.round(((length + 40) * 1000) / PLAYER_SPEED),
  };
}

/** The balls of a round from the seed in its state: the same on every screen and in the room. */
export function ballPlan(c: Course, seed: number): Ball[] {
  // Park and Miller's generator: every product stays exact in a double
  let s = (seed % 2147483646) + 1;
  const next = () => (s = (s * 48271) % 2147483647);
  const out: Ball[] = [];
  let last = -1;
  for (let t = FIRST_MS; t + FLY_MS <= c.timeS * 1000 - LAST_LAND_MS; t += WAVE_MS) {
    const lanes = Array.from({ length: LANES }, (_, i) => i).filter((i) => i !== last);
    const [a] = lanes.splice(next() % lanes.length, 1);
    const [b] = lanes.splice(next() % lanes.length, 1);
    last = a;
    out.push({ leftMs: t, x: 100 + 200 * a }, { leftMs: t, x: 100 + 200 * b });
  }
  return out;
}

/** A bar's angle, rad: one arm points along it, the other the opposite way. */
export function barAngle(bar: Bar, t: number): number {
  return bar.start + (bar.speed * t) / 1000;
}

/** Whether the bars are down and strike. */
export function barsDown(c: Course, t: number): boolean {
  return t < c.timeS * 1000 - FOLD_MS;
}

/** Where a ball rolls, from its landing (`leftMs + FLY_MS`) until it leaves the track; before that: null. */
export function ballY(c: Course, ball: Ball, t: number): number | null {
  const rolls = t - ball.leftMs - FLY_MS;
  if (rolls < 0) return null;
  const y = GATE_Y + c.land + (rolls * BALL_V) / 1000;
  return y <= c.h + BALL_R ? y : null;
}
