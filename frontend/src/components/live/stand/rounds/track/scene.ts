/**
 * «Полоса препятствий» as the screens draw it: the course laid for the question's answers, the bars and the balls
 * exactly where the room counts its hits with them (lib/live/move/course.ts), the boss on the wall over the gates, and
 * the blow that turns up the floor of every wrong pen.
 */
import type { CameraSpec, TrackWorld } from '../../../../../lib/live/three';
import { resKeys, track, type Pose as EntityPose, type StandResult, type StandState } from '../../../../../lib/live/move';
import { Blow } from '../blow';
import type { ActorDraw, ActorView, RoundChange, RoundCtx, RoundFrame, RoundScene } from '../types';

/** The world draws this many balls at once: as many as roll together on the longest course. */
const SLOTS = 8;
/** The rope drops, a bar rises, a wrong floor turns up and lies down again, seconds. */
const ROPE_S = 0.18;
const FOLD_S = 0.3;
const FLIP_S = 0.14;
const CLOSE_S = 0.3;
/** How far a wrong floor turns up, radians. */
const FLIP = 1.05;
/** The wrong floors lie down again this long after the blow. */
const CLOSE_AFTER_S = 2;
/** A ball leaves the boss's hand this high, and flies this much higher on its way, map units. */
const HAND_Z = 400;
const ARC_Z = 160;

const share = (v: number) => Math.min(1, Math.max(0, v));

export class TrackScene implements RoundScene {
  readonly ready: Promise<void>;
  private world: TrackWorld | null = null;
  private course: track.Course | null = null;
  private balls: readonly track.Ball[] = [];
  /** The question laid, and the ones whose last seconds and zero have been played. */
  private laidQi = -1;
  private warnedQi = -1;
  private zeroQi = -1;
  private readonly blow = new Blow();
  private wrong: readonly number[] = [];
  /** Where those who missed stood when the result came. */
  private readonly fell = new Map<number, { x: number; y: number }>();

  constructor(private readonly ctx: RoundCtx) {
    this.ready = ctx.kit.createWorld('track').then((world) => void (this.world = world));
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
    this.ctx.boss.setPhase('idle');
  }

  /** The world is the kit's: it goes with it. */
  dispose(): void {}

  /** The course of the question: its pens, its letters, its bars and its balls. */
  private lay(st: StandState, anew: boolean): void {
    const { world, ctx } = this;
    const n = st.q?.options.length ?? 0;
    if (!world || n === 0 || (!anew && st.qi === this.laidQi)) return;
    this.laidQi = st.qi;
    this.blow.clear();
    const c = track.course(ctx.hello.time_s, n);
    this.course = c;
    this.balls = track.ballPlan(c, st.seed ?? 0);
    const zones = c.pens.map((p, i) => ({ id: ctx.letters[i], rect: [p.x, p.y, p.w, p.h] as [number, number, number, number] }));
    world.lay({ map: { w: track.TRACK_W, h: c.h, zones }, bars: c.bars.map((b) => [b.x, b.y]) }, ctx.letters, ctx.colours);
  }

  private reveal(st: StandState, res: StandResult): void {
    const { actors, kit } = this.ctx;
    this.blow.plan(this.ctx.kitAt(st.closes ?? res.at), kit.now());
    const right = resKeys(res);
    this.wrong = (this.course?.pens ?? []).map((_, i) => i).filter((i) => !right.includes(i));
    this.fell.clear();
    for (const id of res.fell) {
      const a = actors.get(id);
      if (a) this.fell.set(id, { x: a.x, y: a.y });
    }
  }

  event(): void {}

  // ── each frame ──

  frame(f: RoundFrame): void {
    const { world, course: c } = this;
    const st = f.state;
    if (!world || !c || !st) return;
    if (st.opens !== null && st.closes !== null && f.t !== null) {
      const t = f.t - st.opens;
      this.moments(st.qi, st.closes - f.t);
      world.rope(share(t / 1000 / ROPE_S));
      // the last seconds: the bars stop where they are and rise
      const stop = c.timeS * 1000 - track.FOLD_MS;
      const fold = share((t - stop) / 1000 / FOLD_S);
      c.bars.forEach((bar, i) => world.bar(i, track.barAngle(bar, Math.min(t, stop)), fold));
      this.roll(world, c, t);
    }
    if (this.blow.frame(f.at)) {
      const { res } = st;
      this.ctx.cue('blow');
      this.ctx.cue('cheer');
      this.ctx.boss.setPhase(res && res.stood * 2 >= res.of ? 'stunned' : 'roar');
    }
    const since = this.blow.when === null ? -1 : f.at - this.blow.when;
    const up = FLIP * share(since / FLIP_S) * (1 - share((since - CLOSE_AFTER_S) / CLOSE_S));
    const shaking = this.blow.when !== null && since < 0 ? 1 : 0;
    c.pens.forEach((_, i) => world.plate(i, this.wrong.includes(i) ? up : 0, shaking));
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

  /** The balls in the air and on the track at `t` ms of the round. */
  private roll(world: TrackWorld, c: track.Course, t: number): void {
    for (let slot = 0; slot < SLOTS; slot++) world.noBall(slot);
    this.balls.forEach((ball, i) => {
      const slot = i % SLOTS;
      const flown = (t - ball.leftMs) / track.FLY_MS;
      if (flown < 0) return;
      if (flown < 1) {
        const { stage } = world;
        const y = stage.y + (track.GATE_Y + c.land - stage.y) * flown;
        const z = HAND_Z * (1 - flown) + ARC_Z * 4 * flown * (1 - flown);
        world.ball(slot, stage.x + (ball.x - stage.x) * flown, y, z, flown * 4, 0);
        return;
      }
      const y = track.ballY(c, ball, t);
      if (y !== null) world.ball(slot, ball.x, y, 0, 4 + (y - track.GATE_Y - c.land) / track.BALL_R, 0);
    });
  }

  /** Whoever missed stands in its pen until the blow: the room takes it out, a ghost, with the result. */
  actor(a: ActorView, _pose: EntityPose, f: RoundFrame, out: ActorDraw): boolean {
    const stood = this.fell.get(a.id);
    if (!stood || this.blow.when === null || f.at >= this.blow.when) return false;
    out.x = stood.x;
    out.y = stood.y;
    out.pose = 'idle';
    out.facing = null;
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
