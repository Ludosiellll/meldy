/**
 * The camera of «Полоса препятствий» for both screens. It never turns: it stands at one tilt and goes back and forth
 * along the track, nearer or farther. A shot is found once for a course and a screen by fitting points of the world
 * into the free band of the picture; between the shots a spring moves it. Pure (camera.test.ts).
 *
 * Map units: x, y on the map (y grows to the viewer), z up.
 */
import type { CameraSpec } from '../../../../../lib/live/three';
import type { Band } from '../types';

const DEG = Math.PI / 180;
export const TILT = 30 * DEG;
export const FOV = 38;

/** Where the camera looks: the point of the track in the picture's middle, how far it is, and the lens's shift. */
export interface Shot {
  y: number;
  dist: number;
  /** Share of the picture's height the image is moved down. */
  shift: number;
}

export type Point3 = readonly [x: number, y: number, z: number];

/** Where a point is on the picture: shares of its half-width and half-height from the middle, up positive. */
export function onScreen(p: Point3, shot: Shot, aspect: number, x0: number, fov = FOV): { x: number; y: number } {
  const back = p[1] - shot.y;
  const depth = shot.dist - (p[2] * Math.sin(TILT) + back * Math.cos(TILT));
  const half = Math.max(1, depth) * Math.tan((fov * DEG) / 2);
  return { x: (p[0] - x0) / (half * aspect), y: (p[2] * Math.cos(TILT) - back * Math.sin(TILT)) / half - 2 * shot.shift };
}

/** A line of the screen, a share of its height from the top, as onScreen counts. */
const lineAt = (share: number) => 1 - 2 * share;

/**
 * The shot from the nearest place where `top` and `bottom` fit between the band's lines and `half` map units to each
 * side of the middle fit into the picture at the bottom point's row. The camera looks at `y`.
 */
export function fitShot(top: Point3, bottom: Point3, half: number, y: number, band: Band, least = 0, fov = FOV): Shot {
  const room = lineAt(band.top) - lineAt(band.bottom);
  let near = Math.max(400, least);
  let far = 6000;
  const fits = (dist: number) => {
    const shot = { y, dist, shift: 0 };
    const a = onScreen(top, shot, band.aspect, top[0], fov);
    const b = onScreen(bottom, shot, band.aspect, bottom[0], fov);
    const side = onScreen([half, bottom[1] - 300, 0], shot, band.aspect, 0, fov);
    return a.y - b.y <= room && side.x <= 1;
  };
  if (!fits(near)) {
    for (let i = 0; i < 24; i++) {
      const mid = (near + far) / 2;
      if (fits(mid)) far = mid;
      else near = mid;
    }
    near = far;
  }
  const shot = { y, dist: near, shift: 0 };
  // the top point on the band's line: what is under the board is what the class reads
  shot.shift = (onScreen(top, shot, band.aspect, top[0], fov).y - lineAt(band.top)) / 2;
  return shot;
}

/** One step of a critically damped spring from `x` with speed `v` to `to`. */
function spring(s: { x: number; v: number }, to: number, w: number, dt: number): void {
  const e = s.x - to;
  const k = s.v + w * e;
  const d = Math.exp(-w * dt);
  s.v = (s.v - w * k * dt) * d;
  s.x = to + (e + k * dt) * d;
}

const smooth = (k: number) => {
  const u = Math.min(1, Math.max(0, k));
  return u * u * (3 - 2 * u);
};
const mix = (a: Shot, b: Shot, k: number): Shot => ({ y: a.y + (b.y - a.y) * k, dist: a.dist + (b.dist - a.dist) * k, shift: a.shift + (b.shift - a.shift) * k });

/** The countdown: a look at the gates, then back over the course to the class. */
const LOOK_S = 0.3;
const BACK_S = 1.9;
/** With less time than this before the start there is no flight: it stands on the class. */
const FLIGHT_MS = 2400;
/** How fast it follows the class, and how fast it settles on the gates for the end, rad/s. */
const FOLLOW = 3;
const SETTLE = 2.6;
/** The blow throws the camera back this fast. */
const BACK_OFF = 7;
const LAST_MS = 3000;
/** It has left the start's shot when the class has run this far. */
const LEAVES = 420;
/** The class comes to the gates: from here to here along the track the boss comes into the picture, map y. */
const ARRIVES_FROM = 1080;
const ARRIVES_TO = 760;
/** The push to the right gate after the blow, seconds from the blow, and how far. */
const PUSH_FROM = 1.2;
const PUSH_TO = 2.8;
const PUSH = 0.1;

export interface TrackShots {
  /** The boss and the gates, for the first look and the end of the run. */
  gates: Shot;
  /** The same with more of the track before the gates: whoever is thrown comes down in it. */
  blow: Shot;
  /** The class at the start; with the letters in it where the course is short enough. */
  start: Shot;
  /** Following the class: `y` goes with it down to `run.y`. */
  run: Shot;
}

/** What the camera needs to know of a frame. */
export interface Scene {
  /** Kit second. */
  at: number;
  dt: number;
  /** ms to the start (negative: it runs), ms to zero. */
  toStart: number;
  toZero: number;
  /** Where the class is along the track; null: nobody is on it. */
  crowd: number | null;
  /** Seconds since the blow, null before it; the middle of the right gate, null: none or several. */
  sinceBlow: number | null;
  rightX: number | null;
}

/** The spec with everything in it: the round moves it in place, no new one a frame. */
export interface Spec extends CameraSpec {
  eye: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
  shift: { x: number; y: number };
}

/** The one spec a camera hands out, moved in place. */
class Stand {
  private readonly spec: Spec;

  constructor(fov: number) {
    this.spec = { eye: { x: 600, y: 0, z: 0 }, target: { x: 600, y: 0, z: 0 }, fov, shift: { x: 0, y: 0 } };
  }

  put(shot: Shot, x: number): Spec {
    const { spec } = this;
    spec.eye.x = spec.target.x = x;
    spec.target.y = shot.y;
    spec.eye.y = shot.y + shot.dist * Math.cos(TILT);
    spec.eye.z = shot.dist * Math.sin(TILT);
    spec.shift.y = shot.shift;
    return spec;
  }

  /** The map y the camera stands over: nothing nearer is seen. */
  get y(): number {
    return this.spec.eye.y;
  }
}

/** What a round asks of its camera, on either screen. `me`: the phone's own character. */
export interface TrackCamera {
  fit(length: number, band: Band): void;
  begin(at: number, toStart: number): void;
  jump(s: Scene): void;
  frame(s: Scene, me: { x: number; y: number } | null): Spec | null;
  nearest(): number;
}

/** The projector's camera over a round. */
export class ProjectorCamera implements TrackCamera {
  private shots: TrackShots | null = null;
  private key = '';
  /** Kit second of the first look; null: no flight in this countdown. */
  private flight: number | null = null;
  /** It has not left the start: a new shape of the picture moves it at once. */
  private begins = false;
  /** 0: following the class, 1: on the gates. */
  private readonly end = { x: 0, v: 0 };
  /** 0: near the gates, 1: back for the thrown ones. */
  private readonly wide = { x: 0, v: 0 };
  private readonly y = { x: 0, v: 0 };
  private readonly stand = new Stand(FOV);

  /** `calm`: less motion: it stands so that the whole track is seen, then cuts to the gates. */
  constructor(private readonly calm: boolean) {}

  /** The course or the picture's shape changed. */
  fit(length: number, band: Band): void {
    const key = `${length} ${band.top.toFixed(4)} ${band.bottom.toFixed(4)} ${band.aspect.toFixed(4)}`;
    if (key === this.key) return;
    this.key = key;
    this.shots = trackShots(length, band, this.calm);
    if (this.begins) this.y.x = this.shots.start.y;
  }

  /** A question is laid; `toStart`: ms before the start. */
  begin(at: number, toStart: number): void {
    this.flight = !this.calm && toStart >= FLIGHT_MS ? at : null;
    this.end.x = this.end.v = this.wide.x = this.wide.v = this.y.v = 0;
    this.y.x = this.shots?.start.y ?? 0;
    this.begins = true;
  }

  /** Straight to where a round in progress has it (a reload). */
  jump(s: Scene): void {
    this.flight = null;
    this.begins = false;
    this.end.x = this.arrival(s);
    this.wide.x = s.sinceBlow === null ? 0 : 1;
    this.end.v = this.wide.v = this.y.v = 0;
    if (this.shots) this.y.x = this.follow(this.shots, s.crowd);
  }

  private follow({ start, run }: TrackShots, crowd: number | null): number {
    return Math.min(start.y, Math.max(run.y, crowd ?? run.y));
  }

  /** The shot at a place along the track: from the start's to the following one over the first few steps. */
  private along({ start, run }: TrackShots, y: number): Shot {
    const k = start.y - run.y < 1 ? 1 : smooth((start.y - y) / Math.min(LEAVES, start.y - run.y));
    return { ...mix(start, run, k), y };
  }

  /** How much the class has come to the gates: all the way in the last seconds, whoever is still on the track. */
  private arrival(s: Scene): number {
    if (s.toZero <= LAST_MS) return 1;
    return s.crowd === null ? 0 : smooth((ARRIVES_FROM - s.crowd) / (ARRIVES_FROM - ARRIVES_TO));
  }

  frame(s: Scene): Spec | null {
    const { shots } = this;
    if (!shots) return null;
    if (this.calm) return this.stand.put(s.toZero <= LAST_MS ? shots.blow : shots.start, 600);
    const dt = Math.min(0.1, Math.max(0, s.dt));
    const running = s.toStart <= 0;
    spring(this.y, running ? this.follow(shots, s.crowd) : shots.start.y, FOLLOW, dt);
    if (running) this.begins = false;
    spring(this.end, running ? this.arrival(s) : 0, SETTLE, dt);
    spring(this.wide, s.sinceBlow === null || s.sinceBlow < 0 ? 0 : 1, BACK_OFF, dt);
    let shot = mix(this.along(shots, this.y.x), mix(shots.gates, shots.blow, this.wide.x), this.end.x);
    if (this.flight !== null) {
      const k = (s.at - this.flight - LOOK_S) / BACK_S;
      if (k < 1) shot = mix(shots.gates, shot, smooth(k));
      else this.flight = null;
    }
    let x = 600;
    if (s.sinceBlow !== null && s.rightX !== null) {
      const k = smooth((s.sinceBlow - PUSH_FROM) / 0.7) * (1 - smooth((s.sinceBlow - PUSH_TO + 0.5) / 0.6));
      shot = { ...shot, dist: shot.dist * (1 - PUSH * k) };
      x += (s.rightX - 600) * PUSH * 1.6 * k;
    }
    return this.stand.put(shot, x);
  }

  nearest(): number {
    return this.stand.y;
  }
}

/** The boss's head on the wall; the letters on the wall's edge; how far out the track's rails are. */
const BOSS_TOP: Point3 = [600, 120, 455];
const LETTERS: Point3 = [600, 264, 252];
const HALF = 650;
/** The gates' line; how much of the track before it is seen in the last seconds, and how much from the blow on. */
const GATE = 600;
const BEFORE = 400;
const BLOW_BEFORE = 600;
/** How much of the track the following shot shows below the letters when it has reached the gates. */
const RUN_BEFORE = 1000;

/** The start is shown from no farther than this: the class before the letters. */
const START_FAR = 2050;

/** The shots for a course of this length on a screen of this shape; `whole`: the start's shot shows all of it. */
export function trackShots(length: number, band: Band, whole = false): TrackShots {
  const start = GATE + length + 60;
  const gates = fitShot(BOSS_TOP, [600, GATE + BEFORE, 0], HALF, GATE, band);
  const blow = fitShot(BOSS_TOP, [600, GATE + BLOW_BEFORE, 0], HALF, GATE, band);
  const run = fitShot(LETTERS, [600, GATE + RUN_BEFORE, 0], HALF, GATE + 600, band);
  // three rows of the class above the bottom edge
  const last: Point3 = [600, start + 140, 0];
  const all = fitShot(LETTERS, last, HALF, last[1] - 500, band);
  const from = { ...run, y: Math.max(run.y, last[1] - (GATE + RUN_BEFORE - run.y)) };
  // the shortest course is seen whole from the start: nothing to follow
  return { gates, blow, run: all.y <= run.y ? all : run, start: whole || all.dist <= START_FAR ? all : from };
}

// ── the phone ──

const PHONE_FOV = 44;
/** How near and how far it may stand behind the own character. */
const NEAR = 1000;
const FAR = 1300;
/** The feet stand this far above the band's bottom, map units of the track. */
const FEET = 34;
/** How much of the way aside it goes with the character. */
const ASIDE = 0.8;
const STEP = 50;
/** How fast it follows, rad/s. */
const PHONE_FOLLOW = 9;

/**
 * Behind the own character: the letters under the question's card, the feet above the stick. The nearer to the gates,
 * the nearer the camera. The shots are found once for a screen, one every STEP units of the track.
 */
export class PhoneCamera implements TrackCamera {
  private shots: Shot[] = [];
  private key = '';
  private readonly x = { x: 600, v: 0 };
  private readonly y = { x: GATE, v: 0 };
  private placed = false;
  private readonly stand = new Stand(PHONE_FOV);

  fit(length: number, band: Band): void {
    const key = `${length} ${band.top.toFixed(4)} ${band.bottom.toFixed(4)} ${band.aspect.toFixed(4)}`;
    if (key === this.key) return;
    this.key = key;
    this.shots = [];
    for (let y = PEN_TOP; y <= GATE + length + 200; y += STEP) this.shots.push(phoneShot(y, band));
  }

  begin(): void {
    this.placed = false;
  }

  jump(): void {
    this.placed = false;
  }

  frame(s: Scene, me: { x: number; y: number } | null): Spec | null {
    if (this.shots.length === 0 || (!me && !this.placed)) return null;
    if (me && !this.placed) {
      this.placed = true;
      this.x.x = me.x;
      this.y.x = me.y;
      this.x.v = this.y.v = 0;
    } else if (me) {
      const dt = Math.min(0.1, Math.max(0, s.dt));
      spring(this.x, me.x, PHONE_FOLLOW, dt);
      spring(this.y, me.y, PHONE_FOLLOW, dt);
    }
    const k = Math.min(this.shots.length - 1.001, Math.max(0, (this.y.x - PEN_TOP) / STEP));
    const i = Math.floor(k);
    return this.stand.put(mix(this.shots[i], this.shots[i + 1], k - i), 600 + (this.x.x - 600) * ASIDE);
  }

  nearest(): number {
    return this.stand.y;
  }
}

const PEN_TOP = 240;

/** The shot behind a character at `y`: its feet on the band's bottom, the letters below its top when they fit. */
export function phoneShot(y: number, band: Band): Shot {
  const feet: Point3 = [600, y + FEET, 0];
  const shot = fitShot(LETTERS, feet, 0, y, band, NEAR, PHONE_FOV);
  shot.dist = Math.min(FAR, shot.dist);
  shot.shift = 0;
  shot.shift = (onScreen(feet, shot, band.aspect, 600, PHONE_FOV).y - lineAt(band.bottom)) / 2;
  return shot;
}
