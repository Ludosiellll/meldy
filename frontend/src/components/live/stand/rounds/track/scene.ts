/**
 * «Полоса препятствий» as the projector and the phone draw it. The class is let down at the start, the barrier drops,
 * the bars and the balls go exactly where the room counts its hits with them (lib/live/move/course.ts), whoever is hit
 * goes over in the air, the boss on the wall stomps the balls down; three seconds before zero the bars draw their arms
 * in, at zero every floor trembles alike, and the blow turns up the wrong ones with everyone on them.
 *
 * What it draws of a moment is a function of the time since it (bodies.ts, balls.ts, boss.ts), so a slow screen shows
 * the same movement in fewer pictures. The right floor gives nothing away until QUIET_S before the blow.
 */
import type { CameraSpec, TrackWorld } from '../../../../../lib/live/three';
import { F_FROZEN, F_GHOST, KIND_PLAYER, resKeys, track, type Pose as EntityPose, type StandResult, type StandState } from '../../../../../lib/live/move';
import { Blow } from '../blow';
import type { ActorDraw, ActorView, Band, RoundChange, RoundCtx, RoundFrame, RoundScene } from '../types';
import { LANES, newBall, planBall, sweepBall, sweptAt, WALL_Y, WALL_Z } from './balls';
import {
  bowled, CLOSE_AFTER_S, dropDelay, droppedIn, flipAngle, glad, HIT_S, knocked, landsAt, letterPop, onMarks, popIn, shaken, skittleLands, thrown, waiting, wary, type Thrown,
} from './bodies';
import { TrackBoss } from './boss';
import { PhoneCamera, ProjectorCamera, type Scene, type TrackCamera } from './camera';
import { whatHit } from './hits';

/** The barrier: on the floor, its bounce, in its slot. */
const ROPE_S = 0.16;
const ROPE_BOUNCE_S = 0.3;
const ROPE_SINK_S = 0.25;
/** A bar's arms are in this long after it stopped striking. */
const FOLD_S = 0.34;
/** A bar holds still for this long when it hits, and has caught up with its angle this much later. */
const HOLD_S = 0.06;
const CATCH_UP_S = 0.16;
/** The blow is this long after zero (rounds/blow.ts). */
const AFTER_ZERO_MS = 750;
/** The right floor stops trembling this long before the blow. */
const QUIET_S = 0.25;
/** The fallen rise as ghosts from CLOSE_AFTER_S after the blow, not all at once. */
const RISE_SPREAD_S = 0.4;
/** A battle's fallen are on their feet, and may freeze, this long after they came down. */
const LIES_S = 0.2;
const GETS_UP_S = 0.95;
/** The class is let down when the camera comes back from the gates, and stands before the start. */
const DROPS_AFTER_S = 0.9;
/**
 * Room ms of the characters as they are drawn less `serverNow()`. The projector draws everyone between two snapshots, a
 * little in the past (MoveClient's delayMs); the phone's own character runs ahead of the room by its command's way.
 */
const PEOPLE_MS = { projector: -100, phone: 90 } as const;
const NOTHING = { x: 600, y: 120, z: 202 };

const share = (v: number) => Math.min(1, Math.max(0, v));

/** A bar's last hit, kit second and what it had turned by then. */
interface Knock {
  at: number;
}

/** One of `res.fell`, from the result on. */
interface Fallen extends Thrown {
  id: number;
  /** It stood in a pen: its floor throws it; else a ball of the blow bowls it over, this long after the blow. */
  swept: number | null;
  heard: boolean;
}

export class TrackScene implements RoundScene {
  readonly ready: Promise<void>;
  private world: TrackWorld | null = null;
  private boss: TrackBoss | null = null;
  private course: track.Course | null = null;
  private balls: readonly track.Ball[] = [];
  /** The question laid, and the ones whose start, last seconds and zero have been played. */
  private laidQi = -1;
  private startedQi = -1;
  private warnedQi = -1;
  private zeroQi = -1;
  private readonly blow = new Blow();
  /** No film for this result: it was seen late. */
  private still = false;
  private right: readonly number[] = [];
  private wrong: readonly number[] = [];
  private readonly fallen = new Map<number, Fallen>();
  private sweeps = false;
  private paper = false;
  private riseHeard = false;
  /** Everyone is let go again. */
  private free = true;
  /** Kit second the class began to be let down; null: it just stands. */
  private dropFrom: number | null = null;
  private readonly knocks: Knock[] = Array.from({ length: 5 }, () => ({ at: -Infinity }));
  /** The way each one was knocked, from the kit second its flag rose. */
  private readonly hits = new Map<number, { at: number; x: number; y: number; facing: number }>();
  /** Kit second of the last bounce of each ball off a character. */
  private readonly bumps = new Map<number, number>();
  private readonly drawn = newBall();
  private readonly camera_: TrackCamera;
  private readonly ys = new Float64Array(256);
  private readonly info: Scene = { at: 0, dt: 0, toStart: 0, toZero: Infinity, crowd: null, sinceBlow: null, rightX: null };
  /** The camera goes to its place at once in the next frame (a round entered in its middle). */
  private jumps = false;

  constructor(private readonly ctx: RoundCtx) {
    this.camera_ = ctx.side === 'phone' ? new PhoneCamera() : new ProjectorCamera(ctx.calm);
    this.ready = ctx.kit.createWorld('track').then((world) => {
      this.world = world;
      this.boss = new TrackBoss(ctx, world.stage ?? NOTHING);
    });
  }

  // ── the round's moments ──

  enter(st: StandState, late: boolean): void {
    this.lay(st, true, late);
    if (st.phase === 'reveal' && st.floor === 'down' && st.res) this.seenLate(st.res);
  }

  change(what: RoundChange, st: StandState): void {
    this.lay(st, what === 'question', false);
    if (what === 'reveal' && st.res) this.reveal(st, st.res);
    else if (what === 'late' && st.res) this.seenLate(st.res);
    else if (what === 'back') this.letGo();
  }

  leave(): void {
    this.blow.clear();
    this.fallen.clear();
    this.hits.clear();
    this.boss?.leave();
  }

  /** The world is the kit's: it goes with it. */
  dispose(): void {}

  /** The course of the question: its pens, its letters, its bars and its balls. */
  private lay(st: StandState, anew: boolean, late: boolean): void {
    const { world, ctx } = this;
    const n = st.q?.options.length ?? 0;
    if (!world || n === 0 || (!anew && st.qi === this.laidQi)) return;
    this.laidQi = st.qi;
    this.clear();
    const c = track.course(ctx.hello.time_s, n);
    this.course = c;
    this.balls = track.ballPlan(c, st.seed ?? 0);
    const zones = c.pens.map((p, i) => ({ id: ctx.letters[i], rect: [p.x, p.y, p.w, p.h] as [number, number, number, number] }));
    world.lay({ map: { w: track.TRACK_W, h: c.h, zones }, bars: c.bars.map((b) => [b.x, b.y]), land: track.GATE_Y + c.land }, ctx.letters, ctx.colours);
    const at = ctx.kit.now();
    const now = ctx.serverNow();
    const toStart = st.opens !== null && now !== null ? st.opens - now : 0;
    this.boss?.lay(this.balls, at, !late);
    if (toStart < 0) this.boss?.skip(-toStart);
    // time for the camera to come back and for the last one to land before the start
    const drops = !ctx.calm && !late && toStart > (DROPS_AFTER_S + 1.5) * 1000;
    this.dropFrom = drops ? at + DROPS_AFTER_S : null;
    this.camera_.begin(at, late ? 0 : toStart);
    this.jumps = late;
    if (late && toStart < 0) this.startedQi = st.qi;
  }

  private clear(): void {
    this.blow.clear();
    this.fallen.clear();
    this.hits.clear();
    this.bumps.clear();
    for (const k of this.knocks) k.at = -Infinity;
    this.right = this.wrong = [];
    this.sweeps = this.paper = this.still = this.riseHeard = false;
    this.free = true;
  }

  /** The result: who flies, who is bowled over, what the boss makes of it. */
  private reveal(st: StandState, res: StandResult): void {
    const { actors, kit } = this.ctx;
    this.blow.plan(this.ctx.kitAt(st.closes ?? res.at), kit.now());
    const blow = this.blow.when ?? kit.now();
    this.take(res);
    for (const id of res.fell) {
      const a = actors.get(id);
      if (!a) continue;
      const inPen = a.zone >= 0 || a.y < track.GATE_Y;
      const swept = inPen ? null : sweptAt(a.x, a.y);
      if (!inPen) this.sweeps = true;
      this.fallen.set(id, { id, x: a.x, y: a.y, seed: a.seed, swept, heard: false });
    }
    const nobodyErred = res.of > 0 && res.stood >= res.of;
    this.boss?.end(nobodyErred ? 'over' : res.stood === 0 ? 'strut' : res.stood * 2 >= res.of ? 'stunned' : 'roar', blow);
  }

  /** A result already played: the wrong floors up, the fallen where the room has them. */
  private seenLate(res: StandResult): void {
    this.take(res);
    this.still = true;
  }

  private take(res: StandResult): void {
    this.right = resKeys(res);
    this.wrong = (this.course?.pens ?? []).map((_, i) => i).filter((i) => !this.right.includes(i));
    this.free = false;
  }

  private letGo(): void {
    this.free = true;
    this.still = false;
    this.fallen.clear();
    this.boss?.back(this.ctx.kit.now(), true);
    this.ctx.cue('back');
  }

  event(): void {}

  // ── each frame ──

  frame(f: RoundFrame): void {
    const { world, course: c } = this;
    const st = f.state;
    if (!world || !c || !st) return;
    const timed = st.opens !== null && st.closes !== null && f.t !== null;
    if (timed) {
      const now = f.t! - st.opens!;
      // the bars and the balls stand where they were when the characters were where they are drawn
      const t = now + PEOPLE_MS[this.ctx.side];
      this.moments(st, f, now, st.closes! - f.t!);
      this.rope(world, now / 1000);
      this.turnBars(world, c, t, f.at);
      this.roll(world, c, t, f.at);
      this.boss?.frame(f.at, now, st.closes! - f.t! <= this.ctx.hello.alarm_ms && !this.free);
      this.info.toStart = -now;
      this.info.toZero = st.phase === 'countdown' || st.phase === 'open' || st.phase === 'reveal' ? st.closes! - f.t! : Infinity;
    }
    this.play(world, c, st, f);
    this.crowd(f);
  }

  /** The start, the last seconds and zero, each once a question. */
  private moments(st: StandState, f: RoundFrame, now: number, left: number): void {
    const { ctx } = this;
    if (now >= 0 && this.startedQi !== st.qi) {
      this.startedQi = st.qi;
      if (now < 600) this.start(f);
    }
    if (left <= ctx.hello.alarm_ms && this.warnedQi !== st.qi) {
      this.warnedQi = st.qi;
      this.free = false;
      if (left > 0) ctx.cue('warn');
    }
    // the last stomp comes down with the blow
    if (left <= ctx.boss.stompImpactS * 1000 - AFTER_ZERO_MS && this.zeroQi !== st.qi) {
      this.zeroQi = st.qi;
      if (left > -600) this.boss?.stomp(f.at + (left + AFTER_ZERO_MS) / 1000);
    }
    if (left <= 0 && this.lockedQi !== st.qi) {
      this.lockedQi = st.qi;
      if (left > -600) ctx.cue('zero');
    }
  }

  private lockedQi = -1;

  /** Off: dust from under everyone. */
  private start(f: RoundFrame): void {
    const { ctx } = this;
    ctx.cue('start');
    let k = 0;
    for (const p of f.poses.values()) {
      if ((p.flags & 3) !== KIND_PLAYER || k++ > 40) continue;
      ctx.kit.burst('dust', { x: p.x, y: p.y + 14, z: 8 }, 2, { speed: 120 });
    }
  }

  private rope(world: TrackWorld, s: number): void {
    if (s <= 0) return world.rope(0);
    if (s < ROPE_S) return world.rope((s / ROPE_S) ** 2);
    const b = (s - ROPE_S) / ROPE_BOUNCE_S;
    if (b < 1) return world.rope(1 - 0.3 * 4 * b * (1 - b));
    world.rope(1 + share((s - ROPE_S - ROPE_BOUNCE_S) / ROPE_SINK_S));
  }

  /** The bars by the room's clock; a bar that hits stands for a blink and its ends whip. */
  private turnBars(world: TrackWorld, c: track.Course, t: number, at: number): void {
    const stop = c.timeS * 1000 - track.FOLD_MS;
    const down = (t - stop) / 1000;
    const drawIn = down <= 0 ? 0 : share(down / FOLD_S);
    // the arms reach a little farther, then go in
    const fold = drawIn <= 0 || drawIn >= 1 ? drawIn : drawIn < 0.25 ? -0.05 * Math.sin((Math.PI * drawIn) / 0.25) : ((drawIn - 0.25) / 0.75) ** 2;
    c.bars.forEach((bar, i) => {
      const angle = track.barAngle(bar, Math.min(t, stop));
      const since = at - this.knocks[i].at;
      let behind = 0;
      let bend = 0;
      if (since >= 0 && since < 0.6) {
        const held = Math.min(since, HOLD_S) * (1 - share((since - HOLD_S) / CATCH_UP_S));
        behind = bar.speed * held;
        bend = Math.sign(bar.speed) * 0.2 * Math.exp(-since * 7) * Math.cos(since * 26);
      } else if (down > 0 && down < 0.5) bend = -Math.sign(bar.speed) * 0.1 * Math.exp(-down * 8) * Math.sin(down * 24);
      world.bar(i, angle - behind, fold, bend, since >= 0 && since < 0.25 ? 0.1 * Math.sin((Math.PI * since) / 0.25) : 0);
    });
  }

  /** The balls on the wall, in the air and on the track at `t` ms of the round. */
  private roll(world: TrackWorld, c: track.Course, t: number, at: number): void {
    const b = this.drawn;
    this.balls.forEach((ball, i) => {
      if (!planBall(c, ball, t, b)) return;
      const bump = at - (this.bumps.get(i) ?? -Infinity);
      if (bump < 0.4) {
        // it gives where it struck, and hops
        b.squash += 0.12 * Math.exp(-bump * 9) * Math.cos(bump * 20);
        b.z += 16 * Math.max(0, 1 - (bump / 0.17 - 1) ** 2);
      }
      world.ball(i, b.x, b.y, b.z, b.spin, b.squash, b.scale);
      if (b.ring > 0) world.mark(i, b.x, track.GATE_Y + c.land, 1.9 - 0.9 * b.ring);
      this.sounds(i, t - ball.leftMs);
    });
  }

  /** The knock and the landing of each ball, heard once; the balls of one wave together. */
  private readonly heard = new Set<string>();
  private sounds(i: number, since: number): void {
    if (since < 0 || since > track.FLY_MS + 300) return;
    const moment = since < track.FLY_MS ? 'throw' : 'bounce';
    const key = `${this.laidQi} ${i} ${moment}`;
    if (this.heard.has(key)) return;
    this.heard.add(key);
    const ball = this.balls[i];
    const { kit, cue } = { kit: this.ctx.kit, cue: this.ctx.cue.bind(this.ctx) };
    if (moment === 'throw') {
      cue('throw');
      kit.burst('dust', { x: ball.x, y: WALL_Y, z: WALL_Z }, 3, { speed: 160, ring: 1 });
    } else {
      cue('bounce', i % 5);
      kit.burst('dust', { x: ball.x, y: track.GATE_Y + (this.course?.land ?? 0), z: 6 }, 7, { speed: 230, ring: 1 });
    }
  }

  /** The trembling, the blow and what comes of it. */
  private play(world: TrackWorld, c: track.Course, st: StandState, f: RoundFrame): void {
    const { ctx, blow } = this;
    if (blow.frame(f.at)) this.strike(c, st);
    const zero = st.closes !== null ? ctx.kitAt(st.closes) : Infinity;
    const when = blow.when;
    const since = when === null ? (this.still ? CLOSE_AFTER_S - 0.5 : -1) : f.at - when;
    const trembling = !this.free && !this.still && f.at >= zero && since < 0;
    const k = share(((f.at - zero) * 1000) / AFTER_ZERO_MS);
    const angle = this.free ? 0 : flipAngle(since, ctx.calm);
    c.pens.forEach((_, i) => {
      const wrong = this.wrong.includes(i);
      const quiet = !wrong && when !== null && since >= -QUIET_S;
      world.plate(i, wrong ? angle : 0, trembling && !quiet && !ctx.calm ? 0.35 + 0.65 * k : 0);
      world.cross(i, wrong && !this.free && since > 0 ? popIn(since - 0.1, 0.22) * (since > CLOSE_AFTER_S ? 1 - share((since - CLOSE_AFTER_S) / 0.2) : 1) : 0);
      if (wrong && !this.free && since > 0) {
        world.letter(i, since < CLOSE_AFTER_S ? 1 - share(since / 0.16) : popIn(since - CLOSE_AFTER_S - 0.15, 0.3));
      } else world.letter(i, !wrong && since > 0 && !this.free && !ctx.calm ? letterPop(since) : 1);
      if (!wrong) world.glow(i, !this.free && since > 0 ? 0.75 * Math.exp(-since * 5) + 0.16 * (1 - share((since - 2.6) / 0.5)) : 0);
    });
    if (this.sweeps && when !== null) {
      const b = this.drawn;
      for (let lane = 0; lane < LANES.length; lane++) if (sweepBall(lane, since * 1000, c.h, b)) world.ball(lane + 1, b.x, b.y, b.z, b.spin, b.squash, b.scale);
    }
    if (!this.riseHeard && when !== null && since >= CLOSE_AFTER_S && this.fallen.size > 0 && !this.free) {
      this.riseHeard = true;
      if (!ctx.mixed) ctx.cue('rise');
    }
  }

  /** The first frame of the blow. */
  private strike(c: track.Course, st: StandState): void {
    const { ctx } = this;
    const { kit, calm } = ctx;
    ctx.cue('blow');
    if (st.res && st.res.stood > 0) ctx.cue('cheer');
    if (!calm) ctx.view.shake(0.3);
    for (const i of this.wrong) {
      const p = c.pens[i];
      const pieces = Math.max(3, Math.round(p.w / 60));
      for (let k = 0; k < pieces; k++) kit.burst('dust', { x: p.x + ((k + 0.5) * p.w) / pieces, y: track.GATE_Y - 20, z: 6 }, 2, { speed: 210, up: 60 });
    }
    if (calm || this.paper) return;
    this.paper = true;
    const erred = this.fallen.size > 0;
    for (const i of this.right) {
      const p = c.pens[i];
      if (!p) continue;
      const pieces = Math.round((erred ? 150 : 190) / this.right.length);
      for (const [dx, tint] of [[-0.28, ctx.colours[i]], [0.28, ctx.colours[i]], [0, '#ffffff']] as const) {
        kit.burst('paper', { x: p.x + p.w / 2 + dx * p.w, y: track.GATE_Y - 60, z: 60 }, Math.round(pieces / 3), { tint, up: 700, speed: 260, size: 1.5 });
      }
    }
  }

  /** Where the class is along the track: a third of it is nearer to the gates. */
  private crowd(f: RoundFrame): void {
    let n = 0;
    for (const p of f.poses.values()) if ((p.flags & 3) === KIND_PLAYER && n < this.ys.length) this.ys[n++] = p.y;
    const { info } = this;
    info.at = f.at;
    info.dt = f.dt;
    if (n > 0) {
      const sorted = this.ys.subarray(0, n).sort();
      info.crowd = sorted[Math.min(n - 1, Math.floor(n * 0.35))];
    } else info.crowd = null;
    const when = this.blow.when;
    info.sinceBlow = when === null || this.free ? null : f.at - when;
    const pen = this.right.length === 1 ? this.course?.pens[this.right[0]] : undefined;
    info.rightX = pen ? pen.x + pen.w / 2 : null;
  }

  // ── the characters ──

  actor(a: ActorView, pose: EntityPose, f: RoundFrame, out: ActorDraw): boolean {
    const st = f.state;
    if (!st || !this.course) return false;
    const fell = this.fallen.get(a.id);
    if (fell && this.blow.when !== null) return this.fall(fell, a, f, out);
    if (st.phase === 'countdown' || (st.opens !== null && f.t !== null && f.t < st.opens)) return this.before(a, st, f, out);
    if (this.hit(a, pose, f, st, out)) return true;
    if (out.pose !== 'idle' && out.pose !== 'cheer') return this.runs(a, f, st, out);
    if (this.free && st.phase === 'reveal') return false;
    if (a.zone < 0) return this.standsOnTrack(out);
    return this.inPen(a, f, st, out);
  }

  /** The countdown: let down at the start, on its marks. */
  private before(a: ActorView, st: StandState, f: RoundFrame, out: ActorDraw): boolean {
    const { calm } = this.ctx;
    if (this.dropFrom !== null) {
      const s = f.at - this.dropFrom - dropDelay(a.seed);
      if (droppedIn(s, out)) return true;
    }
    onMarks(st.opens !== null && f.t !== null ? (st.opens - f.t) / 1000 : 3, a.seed, calm, out);
    return true;
  }

  /** Off in a sprint, a run then; the last seconds in a sprint again. */
  private runs(a: ActorView, f: RoundFrame, st: StandState, out: ActorDraw): boolean {
    if (st.opens === null || st.closes === null || f.t === null || out.pose !== 'run') return false;
    if (f.t - st.opens > 250 + 200 * a.seed && st.closes - f.t > this.ctx.hello.alarm_ms) return false;
    out.pose = 'sprint';
    return true;
  }

  private standsOnTrack(out: ActorDraw): boolean {
    out.pose = 'ready';
    return true;
  }

  private inPen(a: ActorView, f: RoundFrame, st: StandState, out: ActorDraw): boolean {
    const { calm } = this.ctx;
    const when = this.blow.when;
    if (when !== null && f.at >= when) {
      if ((a.flags & F_GHOST) !== 0) return false;
      return glad(f.at - when, a.id, a.seed, calm, out);
    }
    if (this.still || st.closes === null || f.t === null) return false;
    const left = (st.closes - f.t) / 1000;
    if (left > this.ctx.hello.alarm_ms / 1000) waiting(f.at, a.seed, calm, out);
    else if (left > 0) wary(f.at, a.seed, calm, out);
    else {
      const quiet = when !== null && f.at >= when - QUIET_S && this.right.includes(a.zone);
      if (quiet) wary(f.at, a.seed, true, out);
      else shaken(f.at, share((-left * 1000) / AFTER_ZERO_MS), a.seed, calm, out);
    }
    return true;
  }

  /** Struck by a bar or a ball: its flight, and the bar's and the ball's own answer to it. */
  private hit(a: ActorView, pose: EntityPose, f: RoundFrame, st: StandState, out: ActorDraw): boolean {
    if (a.hitAt < 0 || f.at - a.hitAt > HIT_S || (a.flags & F_GHOST) !== 0 && (pose.flags & F_FROZEN) === 0) return false;
    let h = this.hits.get(a.id);
    if (!h || h.at !== a.hitAt) {
      h = { at: a.hitAt, x: a.x, y: a.y, facing: Math.PI };
      this.hits.set(a.id, h);
      this.struck(a, f, st);
    }
    // the room pushes it for a while: the way it goes is the way it falls
    const dx = pose.x - h.x;
    const dy = pose.y - h.y;
    if (Math.hypot(dx, dy) > 8) h.facing = Math.atan2(dx, dy);
    return knocked(f.at - h.at, h.facing, this.ctx.calm, out);
  }

  private struck(a: ActorView, f: RoundFrame, st: StandState): void {
    const { ctx, course: c } = this;
    if (!c || st.opens === null || f.t === null || f.at - a.hitAt > 0.3) return;
    const t = f.t - st.opens + PEOPLE_MS[ctx.side];
    const by = whatHit(c, this.balls, t, a.x, a.y);
    if (by?.by === 'bar') this.knocks[by.index].at = a.hitAt;
    else if (by) this.bumps.set(by.index, a.hitAt);
    if (ctx.side === 'projector' || a.id === ctx.you) ctx.cue('hit');
    ctx.kit.burst('dust', { x: a.x, y: a.y, z: 45 }, 5, { speed: 190, up: 60 });
  }

  /** One of the fallen from the result on: in its pen, thrown up or bowled over, then a ghost or on its feet. */
  private fall(p: Fallen, a: ActorView, f: RoundFrame, out: ActorDraw): boolean {
    const { ctx } = this;
    const { calm, mixed } = ctx;
    const since = f.at - this.blow.when!;
    const home = { x: out.x, y: out.y };
    const lands = p.swept === null ? landsAt(p.seed) : p.swept + skittleLands;
    const rises = Math.max(CLOSE_AFTER_S, lands + 0.35) + RISE_SPREAD_S * p.seed;
    if (since < 0) {
      out.ghost = false;
      out.ice = false;
      out.x = p.x;
      out.y = p.y;
      if (p.swept === null) shaken(f.at, share(1 + (since * 1000) / AFTER_ZERO_MS), p.seed, calm, out);
      else bowled(-1, p.seed, calm, out);
      return true;
    }
    if (!mixed && since >= rises) return false;
    const lies = lands + LIES_S + 0.25 * p.seed;
    if (mixed && since >= lies + GETS_UP_S) return false;
    if (p.swept === null) thrown(p, since, calm, out);
    else {
      out.x = p.x;
      out.y = p.y;
      bowled(since - p.swept, p.seed, calm, out);
    }
    if (since >= lands && !p.heard) {
      p.heard = true;
      if (since < lands + 0.4) {
        ctx.cue('land', a.id % 5);
        ctx.kit.burst('dust', { x: out.x, y: out.y, z: 6 }, 5, { speed: 200, ring: 1 });
      }
    }
    if (mixed && since >= lies) {
      // up again where the room has it; its ice waits until it stands
      const k = share((since - lies) / GETS_UP_S);
      out.x += (home.x - out.x) * k;
      out.y += (home.y - out.y) * k;
      out.pose = 'getup';
      out.rate = 2.2;
      out.z = 0;
      out.squash = 0;
    }
    return true;
  }

  // ── the camera and the screen's questions ──

  camera(_f: RoundFrame, band: Band): CameraSpec | null {
    const { course: c, info } = this;
    if (!c || !this.world) return null;
    const me = this.ctx.you === null ? null : (this.ctx.actors.get(this.ctx.you) ?? null);
    this.camera_.fit(c.length, band);
    if (this.jumps) this.camera_.jump(info);
    // a page that has just come has no characters yet: it jumps until it knows where the class is
    this.jumps &&= info.crowd === null;
    const spec = this.camera_.frame(info, me);
    this.world.seen(this.camera_.nearest() + 200);
    return spec;
  }

  blowAt(): number | null {
    return this.blow.when;
  }

  settled(): boolean {
    return this.blow.seen;
  }

  bossBlow(defeated: boolean): boolean {
    if (defeated) this.boss?.beat(this.ctx.kit.now());
    return defeated;
  }
}
