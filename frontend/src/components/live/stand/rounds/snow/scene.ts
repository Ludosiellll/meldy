/**
 * «Снежки» as both screens draw it: the train where the room counts the throws with it, the class's snowballs into its
 * wagons, the boss's volleys and who is under them, and the blow (finale.ts). This file keeps the order of things in a
 * frame; each part knows only its own.
 */
import type { CameraSpec, SnowWorld } from '../../../../../lib/live/three';
import { F_CAUGHT, F_FROZEN, train, type Pose as EntityPose, type RoundEvent, type StandResult, type StandState } from '../../../../../lib/live/move';
import { MOUND, TRACK_Y, TRACK_Z } from '../../../../../lib/live/three/worlds/yardPlan';
import { Blow } from '../blow';
import type { ActorDraw, ActorView, Band, RoundChange, RoundCtx, RoundFrame, RoundScene } from '../types';
import { Air } from './air';
import { BossAct } from './bossAct';
import { share, soft } from './ease';
import { Finale } from './finale';
import { Heaps } from './heaps';
import { canArrive, newRolling, rolling } from './rolling';
import { blend, follow, Shots } from './shots';
import { Throws } from './throws';
import { PULL_FROM_S, PULL_S, PUSH_FROM_S, PUSH_S, STOP_BEFORE_MS } from './times';
import { Volley } from './volley';
import { Wagons } from './wagons';

/** The world's snowballs: the first six are the boss's (volley.ts), the others fly to and from the class. */
const FLYING = { first: 6, count: 66 };
/** Its heaps: one for each of the class, then the snow at the boss's feet, then where his balls came down. */
const CLASS_HEAPS = 64;
const SPLATS = CLASS_HEAPS + 3;
/** The camera leaves the rails when the train stands, this long. */
const LEAVE_MS = 900;
/** The engine puffs once for so many map units of its way, and at least this often it could. */
const PUFF_EVERY = 95;
const PUFF_LEAST_S = 0.16;
/** Where the wheels throw up snow. */
const WHEELS = { y: TRACK_Y + 45, z: TRACK_Z };
const HELD_FLAGS = F_FROZEN | F_CAUGHT;

export class SnowScene implements RoundScene {
  readonly ready: Promise<void>;
  private world: SnowWorld | null = null;
  private n = 0;
  /** The question laid, whether its train is seen coming in, and which of its moments have been played. */
  private laidQi = -1;
  /** The blow of this result has been played. */
  private struck = false;
  private arrives = false;
  private stoppedQi = -1;
  private warnedQi = -1;
  private zeroQi = -1;
  private lobs = 0;
  private readonly blow = new Blow();
  private fell: ReadonlySet<number> = new Set();
  /** The room has let everyone go after this result. */
  private let = false;
  private readonly roll = newRolling();
  private readonly ahead = newRolling();
  private puffedAt = -Infinity;
  private puffedWay = 0;
  private opens = 0;
  private closes = Infinity;
  private readonly held = new Set<number>();
  private readonly air: Air;
  private readonly throws: Throws;
  private readonly wagons: Wagons;
  private readonly heaps: Heaps;
  private readonly boss: BossAct;
  private readonly volley: Volley;
  private readonly finale: Finale;
  private shots: Shots | null = null;
  private readonly free: Band = { top: 0, bottom: 1, aspect: 1 };

  constructor(private readonly ctx: RoundCtx) {
    const world = () => this.world;
    this.air = new Air(world, FLYING.first, FLYING.count);
    this.wagons = new Wagons(ctx.calm);
    this.throws = new Throws(ctx, this.air, (i, ms) => this.wagonAt(i, ms), (i, side, where) => this.lands(i, side, where));
    this.heaps = new Heaps(ctx, world, CLASS_HEAPS);
    this.boss = new BossAct(ctx);
    this.volley = new Volley(ctx, world, () => this.boss.handZ, SPLATS);
    this.finale = new Finale(ctx, { world, air: this.air, heaps: this.heaps, wagons: this.wagons, boss: this.boss, volley: this.volley, xs: () => this.roll.xs, pile: CLASS_HEAPS });
    this.ready = ctx.kit.createWorld('snow').then((w) => void (this.world = w));
  }

  // ── the round's moments ──

  enter(st: StandState, late: boolean): void {
    this.lay(st, true);
    // found already played: the end of it stands there, no film
    if (late && st.res) this.reveal(st, st.res, true);
  }

  change(what: RoundChange, st: StandState): void {
    this.lay(st, what === 'question');
    if (what === 'open') this.ctx.cue('start');
    else if (what === 'reveal' && st.res) this.reveal(st, st.res, false);
    else if (what === 'late' && st.res) this.reveal(st, st.res, true);
    else if (what === 'back') {
      this.finale.back(this.ctx.kit.now());
      if (this.fell.size > 0) this.ctx.cue('rise');
      this.let = true;
      this.ctx.cue('back');
    }
  }

  leave(): void {
    this.clear();
    this.laidQi = -1;
    this.ctx.kit.setTension(0);
    this.boss.leave();
  }

  /** The world is the kit's: it goes with it. */
  dispose(): void {}

  private clear(): void {
    this.blow.clear();
    this.struck = this.let = false;
    this.finale.clear();
    this.air.clear();
    this.throws.clear();
    this.heaps.clear();
    this.volley.clear();
    this.held.clear();
    this.fell = new Set();
  }

  /** A wagon for each answer of the question, all empty. */
  private lay(st: StandState, anew: boolean): void {
    const { world, ctx } = this;
    const n = st.q?.options.length ?? 0;
    if (!world || n === 0 || (!anew && st.qi === this.laidQi)) return;
    this.clear();
    this.laidQi = st.qi;
    this.n = n;
    this.lobs = 0;
    this.opens = st.opens ?? 0;
    this.closes = st.closes ?? Infinity;
    const now = ctx.serverNow();
    this.arrives = !ctx.calm && now !== null && canArrive(this.opens - now);
    if (!this.arrives) this.stoppedQi = st.qi;
    this.wagons.lay(n);
    this.boss.reset(ctx.kit.now());
    ctx.kit.setTension(0);
    world.lay(n, ctx.letters, ctx.colours);
    this.volley.pack(ctx.kit.now(), st.players);
  }

  private reveal(st: StandState, res: StandResult, late: boolean): void {
    const now = this.ctx.kit.now();
    const zero = this.ctx.kitAt(st.closes ?? res.at);
    this.fell = new Set(res.fell);
    if (late) this.finale.plan(res, now - 60);
    else {
      this.blow.plan(zero, now);
      this.finale.plan(res, this.blow.when ?? now);
    }
  }

  event(e: RoundEvent): void {
    if (e.k !== 'lob' || !this.world) return;
    const now = this.ctx.kit.now();
    this.volley.start(e, now);
    this.boss.throws(now);
    this.ctx.cue('lob', this.lobs++);
  }

  /** The phone's own button: its throw is drawn at once, the room hears of it a moment later. */
  press(option: number): void {
    const { ctx } = this;
    const a = ctx.you === null ? undefined : ctx.actors.get(ctx.you);
    const t = ctx.serverNow();
    if (a && t !== null) this.throws.press(a, option, ctx.kit.now(), t, this.closes);
  }

  // ── each frame ──

  frame(f: RoundFrame): void {
    const { world } = this;
    const st = f.state;
    if (!world || !st || this.n === 0) return;
    if (f.t !== null && this.closes < Infinity) {
      this.moments(st.qi, f.t, f.at);
      rolling(this.n, f.t - this.opens, this.closes - this.opens, this.arrives, this.ctx.calm, this.roll);
      this.see(f, f.t);
    }
    if (this.finale.on && (this.blow.frame(f.at) || (this.blow.when === null && !this.struck))) {
      this.struck = true;
      this.ctx.kit.setTension(0);
      if (this.blow.when !== null) this.ctx.cue('blow');
      this.finale.start(f.poses, f.at);
    }
    this.finale.frame(f.at);
    this.air.frame(f.at);
    this.volley.frame(f.at);
    this.heaps.frame(f.at);
    this.boss.frame(f.dt, f.at);
    this.wagons.frame(world, this.roll, this.throws.counts(this.n), this.ctx.actors.size, this.finale.at(f.at), f.dt, f.at);
    this.steam(world, f);
  }

  /** The stop of the train, the last seconds and zero, each once a question. */
  private moments(qi: number, t: number, at: number): void {
    const { ctx } = this;
    if (this.stoppedQi !== qi && t >= this.opens - STOP_BEFORE_MS) {
      this.stoppedQi = qi;
      // a picture that was away for the stop does not tell of it in the middle of the round
      if (t < this.opens) {
        ctx.cue('train');
        this.brakes(7);
      }
    }
    const left = this.closes - t;
    if (left <= ctx.hello.alarm_ms && left > 0) {
      ctx.kit.setTension(1 - left / ctx.hello.alarm_ms);
      if (this.warnedQi !== qi) {
        this.warnedQi = qi;
        ctx.cue('warn');
        this.boss.set('threat', at);
      }
    }
    if (left <= 0 && this.zeroQi !== qi) {
      this.zeroQi = qi;
      this.warnedQi = qi;
      if (left > -1500) {
        ctx.cue('zero');
        this.brakes(4);
      }
      this.boss.set('peer', at);
    }
  }

  /** Snow from under the wheels. */
  private brakes(pieces: number): void {
    const { kit } = this.ctx;
    for (const x of this.roll.xs) kit.burst('snow', { x: x - 50, ...WHEELS }, pieces, { speed: 190, up: 110, size: 1.2 });
  }

  /** The characters as the room has them: who threw, who was hit, who is out again. */
  private see(f: RoundFrame, t: number): void {
    const { actors } = this.ctx;
    for (const [id, pose] of f.poses) {
      const a = actors.get(id);
      if (!a) continue;
      if (!this.finale.on || f.at < (this.blow.when ?? -Infinity)) this.throws.see(a, pose.flags, f.at, t, this.closes);
      const under = (pose.flags & HELD_FLAGS) === HELD_FLAGS;
      if (under === this.held.has(id)) continue;
      if (under) {
        this.held.add(id);
        this.heaps.bury(id, pose.x, pose.y, a.seed, f.at, f.at + train.BURY_MS / 1000, false);
        this.ctx.cue('buried');
      } else {
        this.held.delete(id);
        this.heaps.release(id, f.at);
      }
    }
  }

  /** The middle of a wagon at a room ms. */
  private wagonAt(i: number, ms: number): number {
    return rolling(this.n, ms - this.opens, this.closes - this.opens, false, this.ctx.calm, this.ahead).xs[i] ?? 800;
  }

  /** A ball of the class is in its wagon. */
  private lands(wagon: number, side: number, where: { x: number; y: number; z: number }): void {
    this.wagons.hit(wagon, side);
    this.ctx.kit.burst('snow', { ...where, z: where.z + 22 }, 4, { speed: 110, up: 210, size: 1.25 });
    this.ctx.cue('land', wagon);
  }

  private steam(world: SnowWorld, f: RoundFrame): void {
    const speed = Math.abs(this.roll.speed);
    this.puffedWay += speed * f.dt;
    if (this.puffedWay < PUFF_EVERY || f.at - this.puffedAt < PUFF_LEAST_S) return;
    this.puffedWay = 0;
    this.puffedAt = f.at;
    world.steam(speed > 300 ? 2 : 1);
  }

  /** Under the snow, throwing, cheering, or waiting with its eyes on the train. */
  actor(a: ActorView, _pose: EntityPose, f: RoundFrame, out: ActorDraw): boolean {
    // the room makes a ghost of who missed with the result; the picture not before it is out from under the snow
    const waits = out.ghost && this.fell.has(a.id) && (!this.let || this.heaps.holds(a.id, f.at));
    if (waits) out.ghost = false;
    if (this.heaps.draw(a.id, f.at, out)) return true;
    if (this.throws.draw(a, f.at, out)) return true;
    if (out.pose !== 'idle') return waits;
    if (this.finale.draw(a, f.at, out)) return true;
    const x = this.finale.on ? 800 : (this.roll.xs[a.zone] ?? 800);
    out.facing = Math.atan2(x - a.x, TRACK_Y - a.y) + (a.seed - 0.5) * 0.3;
    return true;
  }

  camera(f: RoundFrame, band: Band): CameraSpec | null {
    if (!this.world) return null;
    const s = this.finale.on && this.blow.when !== null ? f.at - this.blow.when : -Infinity;
    const push = this.ctx.calm ? 0 : soft((s - PUSH_FROM_S) / PUSH_S) * (1 - soft((s - PULL_FROM_S) / PULL_S));
    if (this.ctx.side === 'phone') {
      const me = this.ctx.you === null ? undefined : this.ctx.actors.get(this.ctx.you);
      return me ? follow(me, band, push) : null;
    }
    const free = Object.assign(this.free, band);
    free.top += this.ctx.second();
    const { wide, close, rails } = (this.shots ??= new Shots(free)).fit(free);
    // nearer through the last seconds, and there until the end of the blow
    const left = f.t === null || this.ctx.calm ? Infinity : this.closes - f.t;
    const nears = this.let || (this.finale.on && this.blow.when === null) ? 0 : soft(1 - left / this.ctx.hello.alarm_ms) * (1 - soft((s - PULL_FROM_S) / PULL_S));
    if (Math.max(push, nears) > 0) return blend(wide, close, Math.max(push, nears));
    if (!this.arrives || f.t === null) return wide;
    // at the rails while the train comes in, then back over the class
    const gone = soft(share((f.t - (this.opens - STOP_BEFORE_MS + 120)) / LEAVE_MS));
    this.boss.looks = Math.atan2(rails.eye.x - MOUND.x, rails.eye.y - MOUND.y) * (1 - gone);
    return blend(rails, wide, gone);
  }

  answerAt(option: number): { x: number; y: number; z: number } | null {
    const x = option < this.n ? this.roll.xs[option] : undefined;
    return x === undefined ? null : { x, y: TRACK_Y, z: TRACK_Z };
  }

  blowAt(): number | null {
    return this.blow.when;
  }

  settled(): boolean {
    return this.blow.seen;
  }

  /** The class's blow in a battle is its snow: the round has drawn it. */
  bossBlow(defeated: boolean): boolean {
    if (defeated) this.finale.defeated();
    return true;
  }
}
