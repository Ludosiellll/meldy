/**
 * The blow of «Снежки», told in the seconds since it (times.ts). One rule for everybody: each answer is one snowball.
 * A right one flies out of its wagon at the boss; a wrong one comes back out of the tipped wagon and buries its
 * thrower. Then the boss is a snowman, or shakes the snow off, and at the end everyone gets out from under it.
 */
import type { SnowWorld } from '../../../../../lib/live/three';
import { MOUND, TRACK_Y, TUB_Z } from '../../../../../lib/live/three/worlds/yardPlan';
import { ZONE_SHIFT, isGhost, resKeys, type Pose, type StandResult } from '../../../../../lib/live/move';
import type { ActorDraw, ActorView, RoundCtx } from '../types';
import { cheerDelay } from '../../actors';
import type { Air, Spot } from './air';
import type { BossAct } from './bossAct';
import { mix, settle, share } from './ease';
import type { Heaps } from './heaps';
import { joy } from './joy';
import {
  BURST_S, CHEER_FROM_S, CHEER_UNTIL_S, FILM_S, REST_S, SHOTS, SHOTS_S, SHOT_FLIGHT_S, SPILL_FLIGHT_S, SPILL_S, SPILL_WAVE_S, STIR_S, TAUNT_S, VERDICT_S,
} from './times';
import type { Volley } from './volley';
import type { Verdict, Wagons } from './wagons';

/** The class's rows, map units: how far a wave has gone. */
const NEAR_Y = 530;
const FAR_Y = 860;
/** The snow at the boss's feet: heaps of the world from the first one on, beside and before him. */
const PILE = [{ x: -78, y: 34, k: 1.1 }, { x: 74, y: 40, k: 1.2 }, { x: 4, y: 74, k: 1.35 }];
const CHEST_Z = MOUND.z + 170;
/** The snowman against its model: as big as the boss it stands for. */
const MAN = 1.12;
/** Pieces of paper over the fastest. */
const PAPER = 12;

type Move = readonly [s: number, play: () => void];

export class Finale {
  /** Kit second of the blow; Infinity: no result yet. */
  private blow = Infinity;
  private res: StandResult | null = null;
  private right: readonly number[] = [];
  /** Characters by their answer, as they were at the blow. */
  private readonly won = new Set<number>();
  /** What is still to come, in order. */
  private moves: Move[] = [];
  private shots = 0;
  private fired = 0;
  private hits = 0;
  /** The boss as a snowman: this result's, or a battle's end. */
  private snowman = false;
  private stays = false;
  /** The fastest one's paper has flown. */
  private paper = false;
  private readonly verdict: Verdict = { s: 0, right: [], fired: 0 };

  constructor(
    private readonly ctx: RoundCtx,
    private readonly parts: {
      world: () => SnowWorld | null;
      air: Air;
      heaps: Heaps;
      wagons: Wagons;
      boss: BossAct;
      volley: Volley;
      /** The middles of the wagons now. */
      xs: () => readonly number[];
      /** The first of the world's heaps that is not the class's. */
      pile: number;
    },
  ) {}

  get on(): boolean {
    return this.res !== null;
  }

  /** What the train needs of it at kit second `at`; null: no result yet. */
  at(at: number): Verdict | null {
    if (!this.res) return null;
    const { verdict } = this;
    verdict.s = at - this.blow;
    verdict.right = this.right;
    verdict.fired = this.shots > 0 ? this.fired / this.shots : 0;
    return verdict;
  }

  /** The result is here; its blow comes at kit second `blow`. */
  plan(res: StandResult, blow: number): void {
    this.clear();
    this.res = res;
    this.blow = blow;
    this.right = resKeys(res);
    this.snowman = res.stood * 2 >= res.of && res.stood > 0;
  }

  clear(): void {
    this.res = null;
    this.blow = Infinity;
    this.moves = [];
    this.won.clear();
    this.shots = this.fired = this.hits = 0;
    this.snowman = this.stays = this.paper = false;
    const world = this.parts.world();
    world?.snowman(0);
    PILE.forEach((_, i) => world?.heap(this.parts.pile + i, 0, 0, 0));
  }

  /** The class's blow in a battle. The boss who has no strength left stays a snowman. */
  defeated(): void {
    this.snowman = this.stays = true;
  }

  /** The end of the hold: everybody gets out. */
  back(at: number): void {
    for (const id of this.ctx.actors.keys()) this.parts.heaps.release(id, at + 0.12 * share((this.ctx.actors.get(id)?.seed ?? 0)));
  }

  /** The first frame at or after the blow: what everyone did, and what comes of it. */
  start(poses: ReadonlyMap<number, Pose>, at: number): void {
    const { ctx } = this;
    const answered = [...ctx.actors.values()].map((a) => ({ a, wagon: ((poses.get(a.id)?.flags ?? a.flags) >> ZONE_SHIFT) - 1 }));
    const winners = answered.filter((p) => this.right.includes(p.wagon));
    winners.forEach(({ a }) => this.won.add(a.id));
    const film = at - this.blow <= FILM_S;
    for (const { a, wagon } of answered) if (!this.won.has(a.id)) this.spill(a, wagon, film);
    this.moves = [];
    if (!film) {
      this.parts.boss.set('ready', at);
      return;
    }
    if (!ctx.calm) ctx.view.shake(winners.length > 0 ? 0.4 : 0.25);
    if (winners.length > 0) {
      this.shots = Math.min(SHOTS, winners.length);
      this.parts.boss.set('under fire', at);
      this.volley(winners.slice(0, this.shots));
      this.moves.push([VERDICT_S, () => this.fall()], [CHEER_FROM_S - 0.15, () => ctx.cue('cheer', this.won.size)]);
    } else {
      this.moves.push([TAUNT_S, () => {
        this.parts.boss.set('taunt', at);
        ctx.cue('roar');
      }]);
    }
    // the show is over: he packs the next snowball
    this.moves.push([REST_S, () => {
      if (this.stays) return;
      this.parts.boss.set('ready', ctx.kit.now());
      if (this.shots > 0) this.parts.volley.pack(ctx.kit.now(), ctx.actors.size);
    }]);
    this.moves.sort((a, b) => a[0] - b[0]);
  }

  /** The right wagons fire: one ball for each right answer. */
  private volley(winners: readonly { a: ActorView; wagon: number }[]): void {
    const { ctx } = this;
    const { air, wagons, boss } = this.parts;
    const xs = this.parts.xs();
    winners.forEach(({ a, wagon }, i) => {
      const s = winners.length > 1 ? (i / (winners.length - 1)) * SHOTS_S : 0.1;
      const start = this.blow + s;
      const from = { x: xs[wagon] + (a.seed - 0.5) * 90, y: TRACK_Y, z: TUB_Z + 20 };
      const side = ((i * 0.382) % 1) * 2 - 1;
      const to = { x: MOUND.x + side * 55, y: MOUND.y + 50, z: CHEST_Z + ((i * 0.618) % 1) * 110 - 40 };
      this.moves.push([s, () => {
        this.fired++;
        wagons.recoil(wagon);
        ctx.kit.burst('snow', { ...from, z: from.z + 14 }, 3, { speed: 120, up: 260, size: 1.3 });
      }]);
      air.launch({
        from, to, start, land: start + SHOT_FLIGHT_S, arc: 210, size: 1.35,
        landed: () => {
          this.hits++;
          boss.hit(-side || 1);
          ctx.kit.burst('snow', to, 4, { speed: 210, up: 190, size: 1.6 });
          ctx.cue('land', i);
          ctx.cue('hit');
        },
      });
    });
  }

  /** The tipped wagon's snow comes down on one who erred. A ghost it goes through. */
  private spill(a: ActorView, wagon: number, film: boolean): void {
    const { ctx } = this;
    const { air, heaps } = this.parts;
    // who erred just now is a ghost to the room already, not to the picture
    const ghost = isGhost(a.flags) && !this.res?.fell.includes(a.id);
    const land = this.blow + SPILL_S + SPILL_FLIGHT_S + SPILL_WAVE_S * share((a.y - NEAR_Y) / (FAR_Y - NEAR_Y)) + 0.05 * a.seed;
    if (!ghost) heaps.bury(a.id, a.x, a.y, a.seed, film ? land : this.blow, Infinity, true);
    if (!film) return;
    air.launch({
      from: this.spillsFrom(a, wagon), to: { x: a.x, y: a.y, z: ghost ? 10 : 80 }, start: land - SPILL_FLIGHT_S, land, arc: 90, size: 1.6, big: 2.7,
      landed: () => {
        ctx.kit.burst('snow', { x: a.x, y: a.y, z: 40 }, 5, { speed: 220, up: 210, size: 1.5 });
        ctx.cue('buried');
      },
    });
  }

  /** Out of its own wagon, else the nearest wrong one; every wagon being right, from the boss himself. */
  private spillsFrom(a: ActorView, wagon: number): Spot {
    const xs = this.parts.xs();
    const off = (i: number) => (this.right.includes(i) ? Infinity : Math.abs(xs[i] - a.x));
    const from = wagon >= 0 ? wagon : xs.reduce((best, _x, i) => (off(i) < off(best) ? i : best), 0);
    if (off(from) === Infinity) return { x: MOUND.x, y: MOUND.y + 40, z: this.parts.boss.handZ };
    return { x: xs[from] + (a.seed - 0.5) * 120, y: TRACK_Y + 90, z: 90 };
  }

  /** All the snow is on him: a snowman, or not enough. */
  private fall(): void {
    const { ctx } = this;
    const at = ctx.kit.now();
    const { boss } = this.parts;
    const chest = { x: MOUND.x, y: MOUND.y + 40, z: MOUND.z + 90 };
    if (this.snowman) {
      boss.set('gone', at);
      this.parts.volley.clear();
      ctx.cue('snowman');
      ctx.kit.burst('snow', chest, 26, { speed: 300, up: 260, size: 2.6 });
      this.moves.push([BURST_S, () => !this.stays && this.breakOut()]);
      return;
    }
    boss.set('roar', at);
    ctx.cue('roar');
    ctx.kit.burst('snow', chest, 22, { speed: 380, up: 280, size: 1.9 });
    if (!ctx.calm) ctx.view.shake(0.2);
  }

  /** The snowman flies apart and there he is again. */
  private breakOut(): void {
    const { ctx } = this;
    const chest = { x: MOUND.x, y: MOUND.y + 30, z: MOUND.z + 120 };
    this.snowman = false;
    this.parts.boss.set('roar', ctx.kit.now());
    ctx.cue('burst');
    ctx.kit.burst('snow', chest, 34, { speed: 420, up: 380, size: 2.6 });
    if (!ctx.calm) ctx.view.shake(0.35);
  }

  frame(at: number): void {
    if (!this.res) return;
    const s = at - this.blow;
    while (this.moves.length > 0 && s >= this.moves[0][0]) {
      const [when, play] = this.moves.shift() as Move;
      play();
      this.moves.sort((a, b) => a[0] - b[0]);
    }
    const world = this.parts.world();
    const { calm } = this.ctx;
    const gone = this.parts.boss.doing === 'gone';
    if (gone) {
      const born = s - VERDICT_S;
      const stir = this.stays || calm ? 0 : share((s - STIR_S) / (BURST_S - STIR_S));
      const size = MAN * (calm ? share(born / 0.4) : settle(born / 0.3, 2.2)) * (1 + 0.14 * stir);
      world?.snowman(size, calm ? 0 : Math.sin(born * 2.2) * 0.03 + Math.sin(at * 52) * 0.06 * stir, calm ? 0 : 0.25 * Math.exp(-born * 6) * Math.cos(born * 18));
    } else world?.snowman(0);
    // the snow that hit him lies about his feet until he shakes it off
    const pile = this.shots === 0 || s > VERDICT_S && !gone ? 0 : share(this.hits / Math.max(6, this.shots));
    PILE.forEach((p, i) => world?.heap(this.parts.pile + i, MOUND.x + p.x, MOUND.y + p.y, p.k * (pile <= 0 ? 0 : gone ? 0.75 : mix(0.4, 1.25, pile)), 0, MOUND.z - 8, i * 2));
  }

  /** The right ones hop for joy, their faces to the viewer; until then the class looks at the boss. */
  draw(a: ActorView, at: number, out: ActorDraw): boolean {
    if (!this.won.has(a.id) || out.pose !== 'idle') return false;
    const late = cheerDelay(a.id);
    const s = at - this.blow - CHEER_FROM_S - late;
    const fastest = a.id === this.res?.fastest?.id;
    if (!joy({ seed: a.seed, fastest }, s, CHEER_UNTIL_S - CHEER_FROM_S - late, this.ctx.calm, out)) return false;
    if (fastest && !this.paper) {
      this.paper = true;
      this.ctx.kit.burst('paper', { x: a.x, y: a.y, z: 115 }, PAPER, { up: 270, speed: 100 });
    }
    return true;
  }
}
