/**
 * «Полоса препятствий» from above, for a phone without WebGL (phone/sprites.ts draws the characters between `under` and
 * `over`): the track with its marks, the pens with their letters, the bars and the balls where the room has them at the
 * moment the own character's step reaches it. At the blow the wrong floors turn up over the pit.
 *
 * Map units throughout. Between frames it keeps the course, where everyone last stood in a pen (the room has put the
 * fallen elsewhere before their floor turns up) and when somebody was hit.
 */
import { F_CAUGHT, F_FROZEN, F_GHOST, resKeys, track, type Pose, type StandState } from '../../../../../lib/live/move';
import { LETTERS, ZONE_COLOURS } from '../../phone/letters';
import { newDraw, seedOf } from '../../actors';
import type { FlatActor, FlatRound } from '../types';
import { newBall, planBall, WALL_Y } from './balls';
import { CLOSE_AFTER_S, flipAngle, HIT_S, knocked, landsAt, letterPop, popIn, thrown } from './bodies';

/** Units across the screen; the character stands this far below the middle of the free band: the way is ahead of it. */
const ACROSS = 620;
const AHEAD = 210;
/** The own command reaches the room this long after it is given (scene.ts). */
const OWN_MS = 90;
/** The blow after zero, ms (rounds/blow.ts). */
const BLOW_MS = 750;
const FOLD_MS = 340;
/** The letters' place on the wall, clear of the names in the pens; above the middle of the band by so much at the most;
 *  small ones, side by side. */
const WALL = track.PEN_TOP - 100;
const SIGNS_UP = 160;
const SIGN = 70;
const SIGN_STEP = 80;
/** How fast the view comes after the character, 1/s; farther than this it is there at once. */
const FOLLOW = 9;
const FAR = 900;
/** It goes after a thrown one this long after the blow. */
const THROWN_S = 0.35;
/** From above a height is seen as so much of a step up the screen. */
const LIFT = 0.5;
const TAU = Math.PI * 2;

const INK = '#23213f';
const WHITE = '#ffffff';
const BAR_TINTS = ['#ff4d5e', '#ffb71f', '#3d86ff', '#ffb71f', '#ff4d5e'];
const BALL_TINTS = ['#ff4d5e', '#ffc531', '#36c47c', '#4d8dff'];
const PETALS = ['#ffffff', '#ffe066', '#ff9ec4'];

type G = CanvasRenderingContext2D;

/** What a frame draws, worked out once in `under` for both halves. */
interface Now {
  c: track.Course;
  balls: readonly track.Ball[];
  /** ms of the round now, and where the bars and the balls are drawn. */
  now: number;
  t: number;
  /** Seconds after the blow of a result, negative before it; null: no result. */
  since: number | null;
  right: readonly number[];
  tremble: boolean;
}

const lessMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export class FlatTrack implements FlatRound {
  private course: track.Course | null = null;
  private balls: readonly track.Ball[] = [];
  private key = '';
  /** Where the view is, the room ms of the last frame, and the ms between it and the one before. */
  private readonly eye = { x: 600, y: 0, at: -Infinity, dt: 0 };
  private meY = 0;
  private readonly ball = newBall();
  private readonly stood = new Map<number, { x: number; y: number }>();
  private readonly hits = new Map<number, number>();
  private readonly body = newDraw();
  private readonly calm = lessMotion();
  private readonly out: FlatActor = { x: 0, y: 0, z: 0, turn: 0, ghost: false };

  view(st: StandState, me: { x: number; y: number }): { x: number; y: number; w: number } {
    const { eye } = this;
    // the room puts the fallen elsewhere with the result: the view stays with their pen until the blow has thrown them
    const since = st.phase === 'reveal' && st.res && st.closes !== null ? (eye.at - st.closes - BLOW_MS) / 1000 : Infinity;
    const pace = since < THROWN_S ? 0 : since < CLOSE_AFTER_S ? FOLLOW / 3 : FOLLOW;
    const far = Math.hypot(me.x - eye.x, me.y - eye.y) > FAR || eye.at === -Infinity;
    const k = far ? 1 : 1 - Math.exp((-pace * eye.dt) / 1000);
    eye.x += (me.x - eye.x) * k;
    eye.y += (me.y - eye.y) * k;
    this.meY = eye.y;
    return { x: this.eyeX(), y: eye.y - AHEAD, w: ACROSS };
  }

  /** The middle of the screen across the track: a little of the grass is seen, no more. */
  private eyeX(): number {
    const edge = ACROSS / 2 - 40;
    return Math.min(track.TRACK_W - edge, Math.max(edge, this.eye.x));
  }

  /** Thrown over by a bar or a ball, or thrown up by its floor; null: as the room has it. */
  actor(id: number, p: Pose, st: StandState, t: number): FlatActor | null {
    const { body } = this;
    const res = st.phase === 'reveal' && st.floor === 'down' ? st.res : null;
    if (res?.fell.includes(id) && st.closes !== null) {
      const from = this.stood.get(id);
      const seed = seedOf(id);
      const since = (t - st.closes - BLOW_MS) / 1000;
      if (since >= CLOSE_AFTER_S + 0.4 * seed) return null;
      Object.assign(body, { x: p.x, y: p.y, z: 0, lean: 0, pose: 'idle' });
      if (from) thrown({ ...from, seed }, since, this.calm, body);
      return this.tell(from && since >= landsAt(seed) ? Math.PI / 2 : body.lean, false);
    }
    if (st.phase === 'open' || st.phase === 'countdown') {
      if (p.y < track.GATE_Y) this.stood.set(id, { x: p.x, y: p.y });
      else this.stood.delete(id);
    }
    const down = (p.flags & F_CAUGHT) !== 0;
    if (!down) this.hits.delete(id);
    else if (!this.hits.has(id)) this.hits.set(id, t);
    const s = down ? (t - this.hits.get(id)!) / 1000 : HIT_S;
    if (s >= HIT_S || (p.flags & F_FROZEN) === 0) return null;
    Object.assign(body, { x: p.x, y: p.y, z: 0, lean: 0, pose: 'idle' });
    knocked(s, 0, this.calm, body);
    return this.tell(body.pose === 'lie' && body.lean === 0 ? Math.PI / 2 : body.lean, (p.flags & F_GHOST) !== 0);
  }

  private tell(turn: number, ghost: boolean): FlatActor {
    const { body, out } = this;
    out.x = body.x;
    out.y = body.y;
    out.z = body.z * LIFT;
    out.turn = turn;
    out.ghost = ghost;
    return out;
  }

  under(g: G, st: StandState, t: number): void {
    const { eye } = this;
    eye.dt = Math.min(100, Math.max(0, t - eye.at));
    eye.at = t;
    const n = this.at(st, t);
    if (!n) return;
    this.ground(g, n.c);
    this.pens(g, n);
    this.barrier(g, n.c, n.now);
    n.c.bars.forEach((bar, i) => this.bar(g, bar, i, n));
    this.eachBall(g, n, (y) => y <= this.meY);
  }

  over(g: G, st: StandState, t: number): void {
    const n = this.at(st, t);
    if (!n) return;
    this.eachBall(g, n, (y) => y > this.meY);
    this.letters(g, n);
  }

  event(): void {}

  private at(st: StandState, t: number): Now | null {
    const options = st.q?.options.length ?? 0;
    if (options === 0 || st.opens === null || st.closes === null) return null;
    const key = `${st.qi} ${options} ${st.seed ?? 0} ${st.closes - st.opens}`;
    if (key !== this.key) {
      this.key = key;
      this.course = track.course((st.closes - st.opens) / 1000, options);
      this.balls = track.ballPlan(this.course, st.seed ?? 0);
    }
    const res = st.phase === 'reveal' && st.floor === 'down' ? st.res : null;
    const now = t - st.opens;
    return {
      c: this.course!, balls: this.balls, now, t: now + OWN_MS,
      since: res ? (t - st.closes - BLOW_MS) / 1000 : null,
      right: res ? resKeys(res) : [],
      tremble: t >= st.closes && t < st.closes + BLOW_MS - 250 && st.floor !== 'up',
    };
  }

  // ── the place ──

  private ground(g: G, c: track.Course): void {
    const w = track.TRACK_W;
    // only what the screen shows: a course is four screens long
    const top = this.meY - AHEAD - 1100;
    const bottom = this.meY - AHEAD + 1100;
    rect(g, -900, top, w + 1800, bottom - top, '#56b56a');
    for (let y = Math.floor(top / 480) * 480; y < bottom; y += 480) rect(g, -900, y, w + 1800, 240, '#62c074');
    for (let k = Math.floor(top / 130); k * 130 < bottom; k++) {
      const far = 70 + ((k * 7919) % 97);
      flower(g, k % 2 ? w + far : -far, k * 130, PETALS[((k % 3) + 3) % 3]);
    }
    // the wall over the pens, its edge, the track
    rect(g, -30, 0, w + 60, track.PEN_TOP, '#4348b0');
    rect(g, -30, track.PEN_TOP - 26, w + 60, 20, '#ffd34d');
    rect(g, 0, track.GATE_Y, w, c.h - track.GATE_Y, '#5d6bd0');
    for (let y = track.GATE_Y + 150; y < c.startY - 60; y += 300) rect(g, 0, y, w, 150, '#6876dc');
    g.fillStyle = '#8f9bf2';
    for (let x = 200; x < w; x += 200) for (let y = track.GATE_Y + 60; y < c.startY - 60; y += 120) g.fillRect(x - 3, y, 6, 56);
    g.strokeStyle = '#8f9bf2';
    g.lineWidth = 9;
    for (let x = 100; x < w; x += 200) {
      g.beginPath();
      g.arc(x, track.GATE_Y + c.land, 74, 0, TAU);
      g.stroke();
    }
    rect(g, 0, track.GATE_Y, w, 20, '#f6f4ff');
    rect(g, 0, c.startY + 90, w, c.h - c.startY - 90, '#ffcf5a');
    for (let k = 0; k < 24; k++) for (let row = 0; row < 2; row++) rect(g, k * 50, c.startY + row * 46, 50, 46, (k + row) % 2 ? INK : WHITE);
    // the padding along both sides
    for (let y = Math.max(track.PEN_TOP, Math.floor(top / 100) * 100); y < Math.min(c.h, bottom); y += 100) {
      for (const x of [-26, w]) rect(g, x, y, 26, 100, (y / 100) % 2 < 1 ? '#ec5d5f' : '#29a8e0');
    }
  }

  private pens(g: G, n: Now): void {
    const { c, since, right } = n;
    const deep = track.GATE_Y - track.PEN_TOP;
    rect(g, 0, track.PEN_TOP, track.TRACK_W, deep, '#17153a');
    c.pens.forEach((p, i) => {
      const wrong = since !== null && !right.includes(i);
      const up = wrong ? flipAngle(since, this.calm) : 0;
      const shake = n.tremble ? 3 * Math.sin(n.now / 11 + i * 2) : 0;
      const h = deep * Math.cos(up);
      g.save();
      g.translate(p.x + p.w / 2 + shake, track.GATE_Y);
      // turned up about its near edge: seen from above it is shorter and in the shade
      g.beginPath();
      round(g, -p.w / 2, -h, p.w, h, 14);
      g.fillStyle = ZONE_COLOURS[i % ZONE_COLOURS.length];
      g.fill();
      if (up > 0) {
        g.fillStyle = `rgba(23, 21, 58, ${(0.34 * up).toFixed(3)})`;
        g.fill();
      } else if (since !== null && since > 0) {
        g.fillStyle = `rgba(255, 255, 255, ${(0.75 * Math.exp(-since * 4) + 0.14).toFixed(3)})`;
        g.fill();
      }
      g.lineWidth = 8;
      g.strokeStyle = 'rgba(17, 19, 38, 0.28)';
      g.stroke();
      if (wrong && since > 0 && since < CLOSE_AFTER_S) cross(g, -h / 2, 62 * popIn(since - 0.08, 0.2));
      g.restore();
    });
    for (let i = 1; i < c.pens.length; i++) rect(g, c.pens[i].x - 11, track.PEN_TOP, 10, deep, '#ec5d5f');
  }

  /**
   * The letters: on the wall over their pens, and while that is above the screen in a row under the question's card, in
   * order, each over its pen or as near to it as the screen's edge lets it be.
   */
  private letters(g: G, n: Now): void {
    const { c, since, right } = n;
    const last = c.pens.length - 1;
    const top = this.meY - AHEAD - SIGNS_UP;
    const far = Math.min(1, Math.max(0, (top - WALL) / 200));
    const middle = this.eyeX();
    c.pens.forEach((p, i) => {
      const wrong = since !== null && !right.includes(i);
      if (wrong && since > 0 && since < CLOSE_AFTER_S) return;
      const home = p.x + p.w / 2;
      const seen = Math.max(middle - ACROSS / 2 + 48 + SIGN_STEP * i, Math.min(middle + ACROSS / 2 - 48 - SIGN_STEP * (last - i), home));
      const size = Math.min(104, p.w - 40) * (1 - far) + SIGN * far;
      plate(g, home + (seen - home) * far, Math.max(WALL, top), size * (since !== null && !wrong ? letterPop(since) : 1), LETTERS[i], ZONE_COLOURS[i % ZONE_COLOURS.length]);
    });
  }

  /** The barrier across the start: down and away with the start. */
  private barrier(g: G, c: track.Course, now: number): void {
    const k = Math.min(1, Math.max(0, now / 260));
    if (k >= 1) return;
    g.globalAlpha = 1 - k;
    for (let i = 0; i < 12; i++) rect(g, i * 100, c.startY - 26 + 12 * k, 100, 18 * (1 - 0.5 * k), i % 2 ? WHITE : '#ff4d5e');
    g.globalAlpha = 1;
  }

  // ── what turns and rolls ──

  private bar(g: G, bar: track.Bar, i: number, n: Now): void {
    const stop = n.c.timeS * 1000 - track.FOLD_MS;
    const fold = Math.min(1, Math.max(0, (n.t - stop) / FOLD_MS));
    const reach = track.BAR_R * (1 - fold * fold) + 30 * fold;
    g.save();
    g.translate(bar.x, bar.y);
    g.save();
    g.translate(8, 14);
    g.rotate(track.barAngle(bar, Math.min(n.t, stop)));
    g.beginPath();
    round(g, -reach, -track.BAR_HALF, 2 * reach, 2 * track.BAR_HALF, track.BAR_HALF);
    g.fillStyle = 'rgba(17, 19, 38, 0.2)';
    g.fill();
    g.restore();
    g.rotate(track.barAngle(bar, Math.min(n.t, stop)));
    g.beginPath();
    round(g, -reach, -22, 2 * reach, 44, 22);
    g.fillStyle = WHITE;
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = BAR_TINTS[i % BAR_TINTS.length];
    for (let x = -reach + 40; x < reach; x += 80) g.fillRect(x, -24, 40, 48);
    g.restore();
    g.lineWidth = 5;
    g.strokeStyle = INK;
    g.stroke();
    g.restore();
    disc(g, bar.x, bar.y, 38, '#2b2f86', INK);
    disc(g, bar.x, bar.y, 17, fold > 0 ? '#3fe08a' : '#ff3b4e', WHITE);
  }

  private eachBall(g: G, n: Now, mine: (y: number) => boolean): void {
    n.balls.forEach((plan, i) => {
      const { ball } = this;
      if (!planBall(n.c, plan, n.t, ball) || !mine(ball.y <= WALL_Y ? -Infinity : ball.y)) return;
      const tint = BALL_TINTS[i % BALL_TINTS.length];
      if (ball.ring > 0) {
        g.beginPath();
        g.arc(ball.x, track.GATE_Y + n.c.land, 78 * (1.9 - 0.9 * ball.ring), 0, TAU);
        g.lineWidth = 12;
        g.strokeStyle = tint;
        g.stroke();
      }
      // from above a ball in the air is larger, and its shade is aside of it
      const r = track.BALL_R * ball.scale * (1 + ball.z / 900);
      if (r < 1) return;
      g.beginPath();
      g.ellipse(ball.x + 10 + ball.z * 0.12, ball.y + 16 + ball.z * 0.3, r * 0.96, r * 0.9, 0, 0, TAU);
      g.fillStyle = 'rgba(17, 19, 38, 0.24)';
      g.fill();
      beachBall(g, ball.x, ball.y - (ball.y > WALL_Y ? ball.z * 0.2 : 0), r, ball.spin, tint);
    });
  }
}

/** A ball with its poles to the sides, turned by `spin` towards the viewer: six stripes from pole to pole. */
function beachBall(g: G, x: number, y: number, r: number, spin: number, tint: string): void {
  g.save();
  g.translate(x, y);
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
  g.fillStyle = WHITE;
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = tint;
  const wide = TAU / 6;
  for (let k = 0; k < 3; k++) {
    // the part of the stripe on the seen half: from -90° to 90° about the axis through the poles
    const from = ((((spin + (k * TAU) / 3 + Math.PI / 2) % TAU) + TAU) % TAU) - Math.PI / 2;
    for (const start of [from, from - TAU]) {
      const a = Math.max(-Math.PI / 2, start);
      const b = Math.min(Math.PI / 2, start + wide);
      if (a >= b) continue;
      g.beginPath();
      meridian(g, r, Math.sin(a), false);
      meridian(g, r, Math.sin(b), true);
      g.fill();
    }
  }
  g.restore();
  for (const side of [-1, 1]) {
    g.beginPath();
    g.ellipse(side * r * 0.95, 0, r * 0.09, r * 0.24, 0, 0, TAU);
    g.fillStyle = '#e9edf5';
    g.fill();
  }
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
  g.lineWidth = 6;
  g.strokeStyle = INK;
  g.stroke();
  g.restore();
}

/** Half an ellipse from pole to pole, `k` (-1…1) of the radius below the middle. */
function meridian(g: G, r: number, k: number, back: boolean): void {
  const below = k >= 0;
  if (back) g.ellipse(0, 0, r, Math.abs(k) * r, 0, 0, below ? Math.PI : -Math.PI, !below);
  else g.ellipse(0, 0, r, Math.abs(k) * r, 0, Math.PI, below ? 0 : TAU, below);
}

function rect(g: G, x: number, y: number, w: number, h: number, colour: string): void {
  g.fillStyle = colour;
  g.fillRect(x, y, w, h);
}

/** A rounded rectangle as a path (arcTo: older phones have no roundRect). */
function round(g: G, x: number, y: number, w: number, h: number, corner: number): void {
  const r = Math.max(0, Math.min(corner, w / 2, h / 2));
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function disc(g: G, x: number, y: number, r: number, fill: string, edge: string): void {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 5;
  g.strokeStyle = edge;
  g.stroke();
}

function flower(g: G, x: number, y: number, colour: string): void {
  g.fillStyle = colour;
  g.fillRect(x - 12, y - 4, 24, 8);
  g.fillRect(x - 4, y - 12, 8, 24);
}

function cross(g: G, y: number, r: number): void {
  if (r <= 0) return;
  g.lineWidth = 26;
  g.lineCap = 'round';
  g.strokeStyle = WHITE;
  g.beginPath();
  // flat on a floor that stands up: shorter from above
  g.moveTo(-r, y - r * 0.55);
  g.lineTo(r, y + r * 0.55);
  g.moveTo(r, y - r * 0.55);
  g.lineTo(-r, y + r * 0.55);
  g.stroke();
}

/** A letter on its plate, `size` to a side. */
function plate(g: G, x: number, y: number, size: number, letter: string, colour: string): void {
  g.beginPath();
  round(g, x - size / 2, y - size / 2, size, size, size * 0.22);
  g.fillStyle = WHITE;
  g.fill();
  const s = size * 0.82;
  g.beginPath();
  round(g, x - s / 2, y - s / 2, s, s, s * 0.2);
  g.fillStyle = colour;
  g.fill();
  g.fillStyle = WHITE;
  g.font = `800 ${Math.round(size * 0.62)}px Onest, system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(letter, x, y + size * 0.04);
}

export const flat: FlatRound = new FlatTrack();
