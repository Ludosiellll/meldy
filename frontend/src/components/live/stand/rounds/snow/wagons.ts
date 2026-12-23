/** The wagons as they are drawn: how full, how they rock when a ball lands, how they fire and how they tip over. */
import type { SnowWorld } from '../../../../../lib/live/three';
import { mix, settle, share } from './ease';
import { Spring } from './spring';
import type { Rolling } from './rolling';
import { TIP, TIP_S, TREMBLE_S } from './times';

/** The snow in a wagon follows what landed in it this fast, 1/s; out of a tipped one it slides faster. */
const FILL_RATE = 7;
const SPILL_RATE = 11;
/** A quarter of the class already fills half a wagon. */
const FULLNESS = 2;
/** A letter's jump at a landing, map units, and how much bigger the right one stands after the blow. */
const LETTER_HOP = 9;
const LETTER_WON = 0.32;

interface Wagon {
  load: number;
  rock: Spring;
  press: Spring;
  letter: Spring;
}

/** What the answer does to the train; null until the result is here. */
export interface Verdict {
  /** Seconds from the blow, below 0 before it. */
  s: number;
  right: readonly number[];
  /** How much of its snow the right wagon has fired, 0…1. */
  fired: number;
}

export class Wagons {
  private readonly all: Wagon[] = [];
  private readonly rocks: number[] = [];
  private readonly tilts: number[] = [];

  constructor(private readonly calm: boolean) {}

  lay(n: number): void {
    this.all.length = 0;
    for (let i = 0; i < n; i++) this.all.push({ load: 0, rock: new Spring(230, 8), press: new Spring(420, 15), letter: new Spring(520, 13) });
  }

  /** How full it is drawn, 0…1. */
  load(i: number): number {
    return this.all[i]?.load ?? 0;
  }

  /** A snowball came down in it. */
  hit(i: number, side: number): void {
    const w = this.all[i];
    if (!w || this.calm) return;
    // three degrees either way
    w.rock.kick(side * 0.95);
    w.press.kick(1.1);
    w.letter.kick(23);
  }

  /** It fires: down on its wheels and back. */
  recoil(i: number): void {
    const w = this.all[i];
    if (!w || this.calm) return;
    w.press.kick(1.6);
    w.rock.kick((i % 2 ? 1 : -1) * 0.25);
  }

  /**
   * Draws the train. `counts`: how many snowballs lie in each wagon, of a class of `of`; `at`: the frame's kit second.
   */
  frame(world: SnowWorld, r: Rolling, counts: ArrayLike<number>, of: number, verdict: Verdict | null, dt: number, at: number): void {
    const n = this.all.length;
    this.rocks.length = this.tilts.length = n;
    for (let i = 0; i < n; i++) {
      const w = this.all[i];
      const right = verdict !== null && verdict.right.includes(i);
      const wrong = verdict !== null && !right && verdict.s >= 0;
      const full = Math.min(1, (FULLNESS * (counts[i] ?? 0)) / Math.max(1, of));
      const want = wrong ? 0 : right ? full * (1 - 0.85 * verdict.fired) : full;
      w.load += (want - w.load) * Math.min(1, dt * (wrong ? SPILL_RATE : FILL_RATE));
      // no crumb is left in an empty wagon
      if (want === 0 && w.load < 0.02) w.load = 0;
      // it strains before the blow
      const strain = right && verdict.s < 0 ? share(1 - verdict.s / TREMBLE_S) : 0;
      this.rocks[i] = r.rocks[i] + w.rock.step(dt) + (this.calm ? 0 : strain * 0.03 * Math.sin(at * 70));
      this.tilts[i] = wrong ? TIP * (this.calm ? share(verdict.s / 0.4) : settle(verdict.s / TIP_S, 2.4)) : 0;
      world.load(i, w.load, strain * 0.3);
      world.press(i, w.press.step(dt) - strain * 0.05);
      const won = right && verdict.s >= 0 ? LETTER_WON * (this.calm ? share(verdict.s / 0.4) : settle(verdict.s / 0.3)) : 0;
      const hop = w.letter.step(dt);
      world.wagonLetter(i, 1 + won + mix(0, 0.1, share(hop)), hop * LETTER_HOP + won * 40);
    }
    world.train(r.xs, this.tilts, this.rocks);
    world.engine(r.engine, r.engineRock);
  }
}
