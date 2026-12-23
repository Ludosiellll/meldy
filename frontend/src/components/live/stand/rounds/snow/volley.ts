/**
 * The boss's snowballs. Between volleys they are packed one after another into a pile at his side. When the room says
 * so he swings: they gather over his head, the rings are on the ground from the first moment and fill up, and the balls
 * come down in them when the room counts who is hit.
 */
import { MOUND } from '../../../../../lib/live/three/worlds/yardPlan';
import type { SnowWorld } from '../../../../../lib/live/three';
import type { LobEvent } from '../../../../../lib/live/move';
import type { RoundCtx } from '../types';
import { flight, type Ball, type Spot } from './air';
import { mix, settle, share, soft } from './ease';

/** From the start of his blow to the open hands. */
export const SWING_S = 0.28;
/** The world has this many rings; a volley takes a ring and a ball of the same number for each of its places. */
const PLACES = 6;
const ARC = 230;
/** A ball on the pile, over his head and as it comes down on somebody. */
const SIZE = 1.7;
const BIG = 3.1;
/** The first one is ready this long after a throw, the others one after another. */
const PACK_S = 0.75;
const PACK_EACH_S = 0.22;
/** The snow of a ball lies this long where it burst. */
const MELT_S = 0.9;
/** The two clocks never differ by so much while the picture runs. */
const AWAY_S = 0.3;
/** Where they lie, from the middle of the mound: three below, two over them, one on top. */
const PILE = [[196, 26], [146, 26], [171, 68], [246, 26], [221, 68], [196, 110]] as const;

export class Volley {
  private lob: LobEvent | null = null;
  private readonly balls: Ball[] = [];
  private readonly spot: Spot = { x: 0, y: 0, z: 0 };
  /** Kit seconds: the event, and the landing. */
  private from = 0;
  private land = 0;
  /** The pile: how many, and since when it is packed; Infinity: there is none. */
  private stock = 3;
  private packs = Infinity;
  /** Where the last volley came down; it melts from there. */
  private readonly left: Ball['to'][] = [];
  private leftAt = 0;

  constructor(
    private readonly ctx: RoundCtx,
    private readonly world: () => SnowWorld | null,
    /** Over his head, map units. */
    private readonly handZ: () => number,
    /** The first of the world's heaps for the snow his balls leave on the ground. */
    private readonly splats: number,
  ) {}

  /** A new round: he begins a pile at kit second `at`. A volley has a ball for every eight of the class. */
  pack(at: number, players: number): void {
    this.clear();
    this.stock = Math.min(PLACES, Math.max(2, Math.ceil(players / 8)));
    this.packs = at - PACK_S + 0.2;
  }

  /** The event came at kit second `now`. */
  start(e: LobEvent, now: number): void {
    this.lob = e;
    this.from = this.ctx.kitAt(e.at);
    this.land = this.ctx.kitAt(e.land);
    this.stock = Math.min(PLACES, e.s.length);
    const start = Math.min(now + SWING_S, this.land - 0.3);
    this.balls.length = 0;
    e.s.slice(0, PLACES).forEach(([x, y], i) => {
      const from = { x: MOUND.x + (i - (this.stock - 1) / 2) * 34, y: MOUND.y + 30, z: this.handZ() + 12 * (i % 2) };
      this.balls.push({ from, to: { x, y, z: 40 }, start, land: this.land, arc: ARC, size: SIZE, big: BIG });
    });
    this.packs = now + SWING_S;
  }

  frame(at: number): void {
    const world = this.world();
    if (!world) return;
    if (this.lob) this.keepTime(this.lob);
    if (this.lob && at >= this.land) this.crash(at - this.land < 0.4);
    if (this.lob) this.fly(world, at);
    else this.lie(world, at);
    if (this.left.length > 0) this.melt(world, at - this.leftAt);
  }

  /** A tab that was away has a clock of its own left behind: the balls go by the room's. */
  private keepTime(lob: LobEvent): void {
    const gone = this.ctx.kitAt(lob.land) - this.land;
    if (Math.abs(gone) < AWAY_S) return;
    this.from += gone;
    this.land += gone;
    for (const b of this.balls) {
      b.start += gone;
      b.land += gone;
    }
  }

  private fly(world: SnowWorld, at: number): void {
    const fill = share((at - this.from) / (this.land - this.from));
    this.balls.forEach((b, i) => {
      world.ring(i, b.to.x, b.to.y, fill);
      if (at < b.start) {
        const k = soft(1 - (b.start - at) / SWING_S);
        const [x, z] = PILE[i];
        world.ball(i, mix(MOUND.x + x, b.from.x, k), mix(MOUND.y, b.from.y, k), mix(MOUND.z + z, b.from.z, k) + 60 * k * (1 - k), SIZE);
        return;
      }
      const { x, y, z } = flight(b, at, this.spot);
      world.ball(i, x, y, z, mix(SIZE, BIG, share((at - b.start) / (b.land - b.start))));
    });
  }

  /** The pile grows again. */
  private lie(world: SnowWorld, at: number): void {
    for (let i = 0; i < PLACES; i++) {
      const k = i < this.stock ? (at - this.packs - PACK_S - PACK_EACH_S * i) / 0.3 : 0;
      const [x, z] = PILE[i];
      world.ball(i, MOUND.x + x, MOUND.y, MOUND.z + z, k > 0 ? SIZE * (this.ctx.calm ? share(k) : settle(k, 2)) : 0);
    }
  }

  /** The snow of a ball lies where it burst, and sinks away. */
  private melt(world: SnowWorld, s: number): void {
    const k = share(s / MELT_S);
    this.left.forEach(({ x, y }, i) => world.heap(this.splats + i, x, y, k < 1 ? 1.5 * (1 - k * k) : 0, 0.55 + 0.35 * k, 0, i));
    if (k >= 1) this.left.length = 0;
  }

  /** They are down: snow flies from every ring. */
  private crash(seen: boolean): void {
    const { ctx, balls } = this;
    this.lob = null;
    this.left.length = 0;
    this.leftAt = this.land;
    balls.forEach(({ to }, i) => {
      this.world()?.ring(i, 0, 0, -1);
      if (!seen) return;
      this.left.push(to);
      ctx.kit.burst('snow', { x: to.x, y: to.y, z: 14 }, 8, { speed: 330, up: 250, size: 2, ring: 45 });
      ctx.kit.burst('snow', { x: to.x, y: to.y, z: 26 }, 4, { speed: 170, up: 380, size: 3.4 });
    });
    if (!seen) return;
    ctx.cue('land', 0);
    if (!ctx.calm) ctx.view.shake(0.1);
  }

  /** No pile, no rings, nothing in the air. */
  clear(): void {
    const world = this.world();
    for (let i = 0; i < PLACES; i++) {
      world?.ring(i, 0, 0, -1);
      world?.ball(i, 0, 0, 0, 0);
      world?.heap(this.splats + i, 0, 0, 0);
    }
    this.lob = null;
    this.left.length = 0;
    this.packs = Infinity;
    this.balls.length = 0;
  }
}
