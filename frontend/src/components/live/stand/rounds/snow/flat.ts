/**
 * «Снежки» on a phone without 3D (phone/sprites.ts draws the characters): the yard from above and the train beyond its
 * wall as a row of side pictures, where the room counts the throws with it. Red rings fill up under the boss's balls, a
 * heap lies on whoever is under the snow, and at the blow the wrong wagons turn over. All of it in map units, straight
 * onto the canvas; nothing is loaded.
 */
import { F_CAUGHT, F_FROZEN, F_THROW, KIND_PLAYER, ZONE_SHIFT, kindOf, resKeys, train, type LobEvent, type Pose, type RoundEvent, type StandState } from '../../../../../lib/live/move';
import { LETTERS, ZONE_COLOURS } from '../../phone/letters';
import type { FlatRound } from '../types';
import { mix, settle, share } from './ease';
import { newRolling, rolling } from './rolling';

type Canvas = CanvasRenderingContext2D;

/** Across the phone: two or three wagons and the ground to run on. */
const VIEW = 760;
/** The rails lie nearer here than in the room behind the picture: the train and the own character on one screen. */
const RAIL_Y = 322;
const WALL = { y: 492, h: 26, block: 200 };
const TUB = { high: 128, low: 92, wheel: 19 };
const INK = '#16233f';
const HELD = F_FROZEN | F_CAUGHT;
/** The result is played this long after zero, ms, as the phone's other flat rounds do. */
const BLOW_MS = 850;
const TURN_MS = 320;
const BURY_MS = 260;

interface Throw {
  x: number;
  y: number;
  wagon: number;
  at: number;
}

export class FlatSnow implements FlatRound {
  private readonly roll = newRolling();
  private qi = -1;
  /** Room ms of this question's blow. */
  private blow = Infinity;
  private lob: LobEvent | null = null;
  private readonly flags = new Map<number, number>();
  private throws: Throw[] = [];
  private readonly loads: number[] = [];

  view(_st: StandState, me: { x: number; y: number }): { x: number; y: number; w: number } {
    return { x: mix(me.x, 800, 0.25), y: 480 + (me.y - 695) * 0.5, w: VIEW };
  }

  answerX(option: number): number | null {
    return this.roll.xs[option] ?? null;
  }

  event(e: RoundEvent): void {
    if (e.k === 'lob') this.lob = e;
  }

  under(c: Canvas, st: StandState, t: number, poses: ReadonlyMap<number, Pose>): void {
    const n = st.q?.options.length ?? 0;
    this.follow(st, t, poses, n);
    c.fillStyle = '#dfe9f8';
    c.fillRect(-900, -900, 3400, 2700);
    // the trampled yard is a little darker, so white balls and heaps are seen on it
    c.fillStyle = '#c6d5ee';
    c.fillRect(20, WALL.y, 1560, 900 - WALL.y);
    this.rails(c);
    if (n > 0) this.train(c, st, t, n);
    this.wall(c);
    this.rings(c, t);
  }

  over(c: Canvas, st: StandState, t: number, poses: ReadonlyMap<number, Pose>): void {
    const fell = t >= this.blow && st.floor === 'down' ? st.res?.fell : undefined;
    const buried = settle((t - this.blow) / BURY_MS);
    for (const [id, p] of poses) {
      if (kindOf(p.flags) !== KIND_PLAYER) continue;
      if (fell?.includes(id)) heap(c, p.x, p.y, buried);
      else if ((p.flags & HELD) === HELD) heap(c, p.x, p.y, 1);
    }
    for (const b of this.throws) {
      const k = share((t - b.at) / train.THROW_MS);
      ball(c, mix(b.x, this.roll.xs[b.wagon] ?? 800, k), mix(b.y - 80, RAIL_Y - TUB.high, k) - 90 * 4 * k * (1 - k), 15);
    }
    if (!this.lob) return;
    const k = share((t - this.lob.at) / (this.lob.land - this.lob.at));
    for (const [x, y] of this.lob.s) {
      c.fillStyle = `rgba(22, 35, 63, ${0.1 + 0.2 * k})`;
      oval(c, x, y, 18 + 26 * k, 8 + 11 * k);
      ball(c, mix(800, x, k), mix(-120, y - 24, k) - 150 * 4 * k * (1 - k), mix(16, 38, k));
    }
  }

  /** Who threw since the last frame, how full the wagons are, and when the blow is. */
  private follow(st: StandState, t: number, poses: ReadonlyMap<number, Pose>, n: number): void {
    if (st.qi !== this.qi) {
      this.qi = st.qi;
      this.lob = null;
      this.throws = [];
      this.loads.length = 0;
      this.flags.clear();
      this.blow = Infinity;
    }
    if (st.phase === 'reveal' && st.res && this.blow === Infinity) this.blow = Math.max((st.closes ?? st.res.at) + BLOW_MS, t);
    if (this.lob && t >= this.lob.land) this.lob = null;
    this.throws = this.throws.filter((b) => t < b.at + train.THROW_MS);
    const full = Array.from({ length: n }, () => 0);
    let players = 0;
    for (const [id, p] of poses) {
      if (kindOf(p.flags) !== KIND_PLAYER) continue;
      players++;
      const wagon = (p.flags >> ZONE_SHIFT) - 1;
      if (wagon >= 0 && wagon < n) full[wagon]++;
      const before = this.flags.get(id);
      this.flags.set(id, p.flags);
      if (before !== undefined && (p.flags & F_THROW) !== 0 && (before & F_THROW) === 0 && wagon >= 0) this.throws.push({ x: p.x, y: p.y, wagon, at: t });
    }
    full.forEach((count, i) => {
      this.loads[i] = mix(this.loads[i] ?? 0, Math.min(1, (2 * count) / Math.max(1, players)), 0.05);
    });
  }

  private rails(c: Canvas): void {
    c.fillStyle = '#9b7358';
    for (let x = -300; x < 1900; x += 46) c.fillRect(x, RAIL_Y - 5, 20, 15);
    c.fillStyle = '#5a6780';
    c.fillRect(-300, RAIL_Y - 5, 2200, 6);
  }

  private wall(c: Canvas): void {
    c.fillStyle = '#ffffff';
    c.strokeStyle = '#8fa6cc';
    c.lineWidth = 4;
    for (let x = 0; x < 1600; x += WALL.block) box(c, x + 2, WALL.y - WALL.h, WALL.block - 4, WALL.h, 9);
  }

  private train(c: Canvas, st: StandState, t: number, n: number): void {
    const opens = st.opens ?? t;
    const closes = st.closes ?? Infinity;
    rolling(n, t - opens, closes - opens, false, true, this.roll);
    this.engine(c, this.roll.engine);
    const right = t >= this.blow ? resKeys(st.res) : null;
    const turned = settle((t - this.blow) / TURN_MS);
    for (let i = 0; i < n; i++) {
      c.save();
      c.translate(this.roll.xs[i], RAIL_Y);
      const wrong = right !== null && !right.includes(i);
      if (wrong) {
        c.translate(0, -TUB.high / 2);
        c.rotate(Math.PI * turned);
        c.translate(0, TUB.high / 2);
      }
      wagon(c, train.wagonGap(n) * 0.46, ZONE_COLOURS[i], wrong ? 0 : this.loads[i]);
      // the letter stays upright whatever its wagon does
      if (wrong) c.rotate(-Math.PI * turned);
      letter(c, LETTERS[i], wrong ? 74 * share(turned) - 72 * (1 - share(turned)) : -72, right !== null && !wrong ? 1 + 0.35 * turned : 1, ZONE_COLOURS[i]);
      c.restore();
    }
  }

  private engine(c: Canvas, x: number): void {
    c.save();
    c.translate(x, RAIL_Y);
    c.strokeStyle = INK;
    c.lineWidth = 5;
    c.fillStyle = '#2b3750';
    box(c, -78, -150, 30, 60, 5);
    c.fillStyle = '#1f7a52';
    box(c, -100, -100, 140, 66, 14);
    box(c, 18, -146, 84, 112, 8);
    c.fillStyle = '#bfe3ff';
    box(c, 40, -128, 40, 36, 5);
    c.fillStyle = '#2b3750';
    box(c, -112, -38, 220, 16, 4);
    for (const at of [-70, -6, 66]) wheel(c, at);
    c.restore();
  }

  private rings(c: Canvas, t: number): void {
    if (!this.lob) return;
    const k = share((t - this.lob.at) / (this.lob.land - this.lob.at));
    c.lineWidth = 7;
    for (const [x, y] of this.lob.s) {
      c.fillStyle = 'rgba(255, 77, 77, 0.35)';
      oval(c, x, y, train.LOB_R * k, train.LOB_R * k);
      c.strokeStyle = '#e5362e';
      c.beginPath();
      c.arc(x, y, train.LOB_R - 3, 0, Math.PI * 2);
      c.stroke();
    }
  }
}

/** A wagon from its side, on the rail at 0: `half` its width, `load` how full. */
function wagon(c: Canvas, half: number, colour: string, load: number): void {
  const [top, floor] = [half, half - 34];
  c.strokeStyle = INK;
  c.lineWidth = 5;
  if (load > 0.03) {
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.ellipse(0, -TUB.high + 6, top - 14, 8 + 40 * load, 0, Math.PI, Math.PI * 2);
    c.fill();
    c.stroke();
  }
  c.fillStyle = colour;
  c.beginPath();
  c.moveTo(-top, -TUB.high);
  c.lineTo(top, -TUB.high);
  c.lineTo(floor, -TUB.high + TUB.low);
  c.lineTo(-floor, -TUB.high + TUB.low);
  c.closePath();
  c.fill();
  c.stroke();
  c.fillStyle = '#5a6780';
  box(c, -floor - 8, -40, 2 * floor + 16, 14, 4);
  wheel(c, -floor + 16);
  wheel(c, floor - 16);
}

function wheel(c: Canvas, x: number): void {
  c.fillStyle = '#b3323f';
  c.beginPath();
  c.arc(x, -TUB.wheel, TUB.wheel, 0, Math.PI * 2);
  c.fill();
  c.stroke();
}

function letter(c: Canvas, text: string, y: number, scale: number, colour: string): void {
  const s = 60 * scale;
  c.lineWidth = 5;
  c.strokeStyle = colour;
  c.fillStyle = '#ffffff';
  box(c, -s / 2, y - s / 2, s, s, 14);
  c.fillStyle = '#0b121c';
  c.font = `800 ${Math.round(46 * scale)}px Onest, system-ui, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, 0, y + 3);
}

function ball(c: Canvas, x: number, y: number, r: number): void {
  c.fillStyle = '#ffffff';
  c.strokeStyle = '#6f88b5';
  c.lineWidth = 4;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
  c.stroke();
}

/** Snow up to the neck of whoever stands at this place, `k` 0…1 of its size. */
function heap(c: Canvas, x: number, y: number, k: number): void {
  c.save();
  c.translate(x, y + 14);
  c.scale(k, k);
  c.fillStyle = '#ffffff';
  c.strokeStyle = '#8fa6cc';
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(-66, 0);
  c.quadraticCurveTo(-62, -48, -30, -52);
  c.quadraticCurveTo(-4, -80, 26, -56);
  c.quadraticCurveTo(60, -52, 66, 0);
  c.closePath();
  c.fill();
  c.stroke();
  c.restore();
}

function oval(c: Canvas, x: number, y: number, rx: number, ry: number): void {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  c.fill();
}

function box(c: Canvas, x: number, y: number, w: number, h: number, r: number): void {
  c.beginPath();
  // a browser old enough to have no WebGL may lack rounded corners, too
  if (c.roundRect) c.roundRect(x, y, w, h, r);
  else c.rect(x, y, w, h);
  c.fill();
  c.stroke();
}
