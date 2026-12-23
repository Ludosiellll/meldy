/** Snowballs in the air: the class's, the wagons' and the boss's. Each knows where it goes when it leaves the hand. */
import type { SnowWorld } from '../../../../../lib/live/three';
import { mix, share } from './ease';

export interface Spot {
  x: number;
  y: number;
  z: number;
}

export interface Ball {
  from: Spot;
  to: Spot;
  /** Kit seconds. */
  start: number;
  land: number;
  /** How much higher than a straight line it goes, map units. */
  arc: number;
  /** Its size as it leaves and as it lands. */
  size: number;
  big?: number;
  /** Before `start` it is in a hand: puts `out` where the hand has it, `k` 0…1 through the swing. It flies from there. */
  hand?: (k: number, out: Spot) => void;
  /** …and since when. */
  taken?: number;
  /** Called once, by the first frame that finds it landed. */
  landed?: (b: Ball) => void;
}

/** Where a ball is at kit second `at`. */
export function flight(b: Ball, at: number, out: Spot): Spot {
  const k = share((at - b.start) / Math.max(1e-3, b.land - b.start));
  out.x = mix(b.from.x, b.to.x, k);
  out.y = mix(b.from.y, b.to.y, k);
  out.z = mix(b.from.z, b.to.z, k) + b.arc * 4 * k * (1 - k);
  return out;
}

/** Snow heaps up to a ball rather than coming out of nothing. */
const GROW_S = 0.06;
/** A ball in the hand is packed to this much of its size as it leaves. */
const PACKED = 0.8;

export class Air {
  private readonly balls: (Ball | null)[];
  private readonly spot: Spot = { x: 0, y: 0, z: 0 };

  /** The world's balls from `first` on are its own. */
  constructor(
    private readonly world: () => SnowWorld | null,
    private readonly first: number,
    count: number,
  ) {
    this.balls = Array.from({ length: count }, () => null);
  }

  /** Every place taken (a hundred at once): the ball lands all the same, unseen. */
  launch(b: Ball): void {
    const i = this.balls.indexOf(null);
    if (i >= 0) this.balls[i] = b;
    else b.landed?.(b);
  }

  frame(at: number): void {
    const world = this.world();
    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i];
      if (!b) continue;
      if (at >= b.land) {
        this.balls[i] = null;
        world?.ball(this.first + i, 0, 0, 0, 0);
        b.landed?.(b);
        continue;
      }
      if (at < b.start) {
        const k = b.hand ? share((at - (b.taken ?? b.start)) / (b.start - (b.taken ?? b.start))) : 0;
        b.hand?.(k, b.from);
        world?.ball(this.first + i, b.from.x, b.from.y, b.from.z, b.size * PACKED * share(k * 3));
        continue;
      }
      const { x, y, z } = flight(b, at, this.spot);
      const k = share((at - b.start) / (b.land - b.start));
      const grown = share((at - b.start + 0.01) / GROW_S);
      world?.ball(this.first + i, x, y, z, mix(b.size, b.big ?? b.size, k) * (b.hand ? mix(PACKED, 1, grown) : grown));
    }
  }

  clear(): void {
    const world = this.world();
    this.balls.forEach((b, i) => b && world?.ball(this.first + i, 0, 0, 0, 0));
    this.balls.fill(null);
  }
}
