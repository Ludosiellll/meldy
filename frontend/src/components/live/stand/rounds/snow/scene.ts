/**
 * «Снежки» as the screens draw it: the train where the room counts the throws with it (lib/live/move/train.ts), each
 * wagon as full as its share of the class, the boss's snowballs with the rings they come down in, and the blow that
 * tips the wrong wagons over.
 */
import type { CameraSpec, SnowWorld } from '../../../../../lib/live/three';
import { resKeys, train, type LobEvent, type Pose as EntityPose, type RoundEvent, type StandResult, type StandState } from '../../../../../lib/live/move';
import { Blow } from '../blow';
import type { ActorDraw, ActorView, RoundChange, RoundCtx, RoundFrame, RoundScene } from '../types';

/** The world has this many rings, and a volley takes a ring and a ball for each of its places. */
const RINGS = 6;
/** The snow in a wagon follows its share of the class this fast, 1/s. */
const LOAD_RATE = 4;
/** A wrong wagon tips this far towards the class, radians, in this many seconds. */
const TIP = 0.49;
const TIP_S = 0.25;
/** A snowball leaves the boss's hand this high, and flies this much higher on its way, map units. */
const HAND_Z = 220;
const ARC_Z = 260;

const share = (v: number) => Math.min(1, Math.max(0, v));

export class SnowScene implements RoundScene {
  readonly ready: Promise<void>;
  private world: SnowWorld | null = null;
  private wagons = 0;
  /** The question laid, and the ones whose last seconds and zero have been played. */
  private laidQi = -1;
  private warnedQi = -1;
  private zeroQi = -1;
  private readonly blow = new Blow();
  private wrong: readonly number[] = [];
  private fell: ReadonlySet<number> = new Set();
  /** The boss's snowballs on their way. */
  private lob: LobEvent | null = null;
  private readonly xs: number[] = [];
  private readonly tilts: number[] = [];
  private readonly loads: number[] = [];
  private readonly thrown: number[] = [];

  constructor(private readonly ctx: RoundCtx) {
    this.ready = ctx.kit.createWorld('snow').then((world) => void (this.world = world));
  }

  // ── the round's moments ──

  enter(st: StandState): void {
    this.ctx.boss.setPhase('idle');
    this.lay(st, true);
  }

  change(what: RoundChange, st: StandState): void {
    if (what === 'question') this.ctx.boss.setPhase('idle');
    this.lay(st, what === 'question');
    if (what === 'reveal' && st.res) this.reveal(st, st.res);
    else if (what === 'back') {
      this.ctx.boss.setPhase('idle');
      this.ctx.cue('back');
    }
  }

  leave(): void {
    this.blow.clear();
    this.lob = null;
    this.ctx.boss.setPhase('idle');
  }

  /** The world is the kit's: it goes with it. */
  dispose(): void {}

  /** A wagon for each answer of the question, all empty. */
  private lay(st: StandState, anew: boolean): void {
    const { world, ctx } = this;
    const n = st.q?.options.length ?? 0;
    if (!world || n === 0 || (!anew && st.qi === this.laidQi)) return;
    this.laidQi = st.qi;
    this.wagons = n;
    this.blow.clear();
    this.lob = null;
    this.loads.length = this.tilts.length = this.xs.length = 0;
    world.lay(n, ctx.letters, ctx.colours);
  }

  private reveal(st: StandState, res: StandResult): void {
    this.blow.plan(this.ctx.kitAt(st.closes ?? res.at), this.ctx.kit.now());
    const right = resKeys(res);
    this.wrong = Array.from({ length: this.wagons }, (_, i) => i).filter((i) => !right.includes(i));
    this.fell = new Set(res.fell);
  }

  event(e: RoundEvent): void {
    if (e.k !== 'lob') return;
    this.lob = e;
    this.ctx.cue('lob');
  }

  // ── each frame ──

  frame(f: RoundFrame): void {
    const { world } = this;
    const st = f.state;
    if (!world || !st || this.wagons === 0) return;
    if (this.blow.frame(f.at)) {
      const { res } = st;
      this.ctx.cue('blow');
      this.ctx.cue('cheer');
      this.ctx.boss.setPhase(res && res.stood * 2 >= res.of ? 'stunned' : 'roar');
    }
    if (st.opens !== null && st.closes !== null && f.t !== null) {
      this.moments(st.qi, st.closes - f.t);
      this.train(world, Math.min(f.t, st.closes) - st.opens, f.at);
      this.volley(world, f.t);
    }
    this.load(world, f.dt);
  }

  /** The last seconds and zero, each once a question. */
  private moments(qi: number, left: number): void {
    if (left <= this.ctx.hello.alarm_ms && this.warnedQi !== qi) {
      this.warnedQi = qi;
      this.ctx.boss.setPhase('warn');
      this.ctx.cue('warn');
    }
    if (left <= 0 && this.zeroQi !== qi) {
      this.zeroQi = qi;
      this.ctx.cue('zero');
    }
  }

  /** The wagons at `t` ms of the round: they stand from zero on, and the wrong ones tip at the blow. */
  private train(world: SnowWorld, t: number, at: number): void {
    const tipped = this.blow.when === null ? 0 : share((at - this.blow.when) / TIP_S);
    for (let i = 0; i < this.wagons; i++) {
      this.xs[i] = train.wagonX(i, this.wagons, Math.max(0, t));
      this.tilts[i] = this.wrong.includes(i) ? TIP * tipped : 0;
    }
    world.train(this.xs, this.tilts);
  }

  /** The boss's snowballs in the air at room ms `t`, and where they come down. */
  private volley(world: SnowWorld, t: number): void {
    const { lob } = this;
    const flown = lob ? (t - lob.at) / (lob.land - lob.at) : 1;
    for (let i = 0; i < RINGS; i++) {
      const spot = lob?.s[i];
      if (!spot || flown >= 1) {
        world.ring(i, 0, 0, -1);
        world.ball(i, 0, 0, 0, 0);
        continue;
      }
      const k = share(flown);
      const { stage } = world;
      world.ring(i, spot[0], spot[1], k);
      world.ball(i, stage.x + (spot[0] - stage.x) * k, stage.y + (spot[1] - stage.y) * k, HAND_Z * (1 - k) + ARC_Z * 4 * k * (1 - k), 2);
    }
    if (flown >= 1) this.lob = null;
  }

  /** Each wagon is as full as its share of the class; a tipped one empties. */
  private load(world: SnowWorld, dt: number): void {
    const { actors } = this.ctx;
    const { thrown } = this;
    thrown.length = 0;
    for (const a of actors.values()) if (a.zone >= 0) thrown[a.zone] = (thrown[a.zone] ?? 0) + 1;
    for (let i = 0; i < this.wagons; i++) {
      const full = (this.tilts[i] ?? 0) > 0 ? 0 : Math.min(1, (2 * (thrown[i] ?? 0)) / Math.max(1, actors.size));
      const now = this.loads[i] ?? 0;
      const next = now + (full - now) * Math.min(1, dt * LOAD_RATE);
      // no crumb is left in an empty wagon
      this.loads[i] = full === 0 && next < 0.02 ? 0 : next;
      world.load(i, this.loads[i]);
    }
  }

  /** Whoever missed stays solid until the blow: the room makes it a ghost with the result. */
  actor(a: ActorView, _pose: EntityPose, f: RoundFrame, out: ActorDraw): boolean {
    if (!out.ghost || !this.fell.has(a.id) || this.blow.when === null || f.at >= this.blow.when) return false;
    out.ghost = false;
    return true;
  }

  camera(): CameraSpec | null {
    return this.ctx.side === 'projector' ? (this.world?.camera ?? null) : null;
  }

  blowAt(): number | null {
    return this.blow.when;
  }

  settled(): boolean {
    return this.blow.seen;
  }

  bossBlow(): boolean {
    return false;
  }
}
