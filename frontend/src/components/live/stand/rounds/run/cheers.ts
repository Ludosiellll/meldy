/**
 * The moment after the blow: whoever stands on the right answer turns to the class and hops for joy, every third in his
 * own way, the fastest twice as high under a handful of paper. Whoever is back from the pit hops out of his ghost.
 * Each hops at his own pace, so a class never looks like one character copied, and everyone lands before he runs on.
 */
import { cheerDelay, hop, hopSeconds, smooth } from '../../actors';
import type { ActorDraw, ActorView, RoundCtx } from '../types';

/** How high, map units: a winner, the fastest of the round, one who is back. */
const HOP = { right: 20, fastest: 42, back: 30 };
/** Pieces of paper over the fastest. */
const PAPER = 12;
/** One in three taunts: the seeds over this. */
const TAUNTS = 2 / 3;

interface Cheer {
  from: number;
  /** Kit second it is over; Infinity: until it is stopped. */
  until: number;
  height: number;
  rate: number;
  taunts: boolean;
  /** The fastest's paper is still to fly. */
  paper: boolean;
}

export class Cheers {
  private readonly all = new Map<number, Cheer>();

  constructor(private readonly ctx: RoundCtx) {}

  /** A right one cheers from kit second `from` on, each a little later than the last one. Returns when it begins. */
  win(a: ActorView, from: number, fastest: boolean): number {
    const start = from + cheerDelay(a.id);
    const taunts = !fastest && a.seed > TAUNTS;
    this.all.set(a.id, { from: start, until: Infinity, height: fastest ? HOP.fastest : HOP.right, rate: 0.9 + 0.25 * a.seed, taunts, paper: fastest });
    return start;
  }

  /** One is back: a single hop out of the ghost, or (a revival) a few. */
  back(id: number, from: number, hops: number): void {
    this.all.set(id, { from, until: from + hops * hopSeconds(HOP.back), height: HOP.back, rate: 1, taunts: false, paper: false });
  }

  /** Everything planned comes `by` seconds earlier. */
  hurry(by: number): void {
    for (const c of this.all.values()) {
      c.from -= by;
      c.until -= by;
    }
  }

  /** Nobody starts another hop from kit second `at` on. */
  stop(at: number): void {
    for (const c of this.all.values()) this.last(c, at);
  }

  clear(): void {
    this.all.clear();
  }

  private last(c: Cheer, at: number): void {
    const all = hopSeconds(c.height) / c.rate;
    c.until = Math.min(c.until, at <= c.from ? at : c.from + Math.ceil((at - c.from) / all) * all);
  }

  /** Draws a cheering character; false: it does not cheer now. */
  draw(a: ActorView, at: number, out: ActorDraw): boolean {
    const c = this.all.get(a.id);
    if (!c || at < c.from) return false;
    if (at >= c.until) {
      this.all.delete(a.id);
      return false;
    }
    const runs = out.pose !== 'idle';
    if (runs && c.until === Infinity) this.last(c, at);
    const t = (at - c.from) * c.rate;
    const { calm, side, arena, kit } = this.ctx;
    if (!runs) {
      // to the camera, which stands in front of the floor's middle
      out.facing = side === 'phone' ? 0 : Math.atan2(arena.map.w / 2 - a.x, arena.map.h * 2 - a.y);
      out.rate = c.rate;
      out.pose = c.taunts ? 'taunt' : 'cheer';
    }
    if (calm || c.taunts) return true;
    const up = hop(t, c.height, out);
    if (!runs && up) out.pose = 'fall';
    if (c.paper && up) {
      c.paper = false;
      kit.burst('paper', { x: a.x, y: a.y, z: 110 }, PAPER, { up: 260, speed: 90 });
    }
    return true;
  }
}

/** How long the blow's wave takes over the floor, units a second, and how long a character ducks under it. */
const WAVE = 1500;
const DUCK_S = 0.3;

/** The blow goes through the floor under everyone who still stands on it: he ducks as it passes. */
export function duck(a: ActorView, stage: { x: number; y: number }, since: number, out: ActorDraw): void {
  const u = (since - Math.hypot(a.x - stage.x, a.y - stage.y) / WAVE) / DUCK_S;
  if (u > 0 && u < 1) out.squash += 0.16 * smooth(u / 0.3) * (1 - smooth((u - 0.3) / 0.7));
}

/** One in five looks round while everybody else looks at the boss. */
const LOOKS_ROUND = 0.2;

/**
 * The last seconds: whoever stands is on his guard and looks at «Дедлайн»; one in five looks round at the others; one
 * who is on no answer yet hops on the spot, looking for a place.
 */
export function wait(a: ActorView, boss: { x: number; y: number }, at: number, calm: boolean, out: ActorDraw): void {
  const lost = a.zone < 0;
  out.pose = 'ready';
  out.rate = 1.5;
  out.facing = Math.atan2(boss.x - a.x, boss.y - a.y);
  // to one side, a moment there, to the other
  if (lost || a.seed < LOOKS_ROUND) out.facing += Math.max(-1, Math.min(1, 2.5 * Math.sin(at * 2.3 + a.seed * 40)));
  if (lost && !calm && hop(at + a.seed, 12, out)) out.pose = 'fall';
}
