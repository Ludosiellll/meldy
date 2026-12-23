/**
 * The run round as the projector and the phone draw it: the answers on the zones' signs, the boss that lands on its
 * stage and points as the round starts, the last seconds with everyone on guard, its jump at zero and its blow, the
 * floor that drops under everyone but the right zones, the right ones' joy, the fallen climbing out as ghosts, the
 * floor's return. In a chase a Pack of hunters runs after the class first.
 *
 * Every moment is planned on the kit's clock and played once, on any frame rate: the drop is on screen for at least
 * one frame before the floor returns (FloorShow), and every fallen character is drawn in its fall (fallFrame).
 */
import type { CameraSpec } from '../../../../../lib/live/three';
import { collapseDownAfter } from '../../../../../lib/live/three/arenaPlan';
import { F_GHOST, resKeys, type Pose as EntityPose, type RoundEvent, type StandResult, type StandState } from '../../../../../lib/live/move';
import { FALL_S, climbTo, fallFrame, seedOf, thrown, type FallPlan } from '../../actors';
import { ProjectorCam } from '../../camera';
import { FloorShow, isPlayed } from '../../plan';
import type { ActorDraw, ActorView, Band, RoundChange, RoundCtx, RoundFrame, RoundScene } from '../types';
import { Cheers, duck, wait } from './cheers';
import { landing } from './leap';
import type { Pack } from './pack';

/** A start or a zero found later than this is not played: the page came in the middle, seconds. */
const LATE_S = 0.6;
/** Where the dust of the boss's landing starts, map units from its middle: the edge of its stage. */
const STAGE_EDGE = 96;
/** A result that came late drops the floor this long after now, seconds: never in a frame already drawn. */
const AT_ONCE_S = 0.05;
/** One whose tile stays (a phone that went away) falls by itself this long after the blow. */
const FALL_ALONE_S = 0.35;
/** The right ones cheer from here after the blow; those who came back, after the floor's return. */
const CHEER_AFTER_S = 0.3;
const BACK_AFTER_S = 0.1;
/** A revival hops this many times. */
const REVIVED_HOPS = 3;
/** A floor drawn below this has gone from under a character: it falls. */
const STEP_DOWN = -4;
/** On a tile about to go: how long it totters before, and how far to its sides, radians. */
const TOTTER_S = 0.3;
const TOTTER = 0.08;
/** Its tile is gone and it hangs in the air a moment, as long as its id says. */
const HANG_S = { least: 0.06, more: 0.06 };
/** The right zones' tiles, once the floor is down: this much brighter. */
const BRIGHTER = 0.12;
const LOOK_AFTER_S = 1;
/**
 * A battle's board is lower: a second row of answers under it takes this much more of the height from the arena. The
 * floor is as wide as the screen there, so it comes down by half of that, and the far signs stay clear in the push too.
 */
const SECOND_ROW = 72 / 900;
const ONE_ROW = 4;
/** The camera's moves: how far of the way, and how long they take, seconds. */
const PUSH = { last: 0.08, lastS: 0.25, outS: 1.2, right: 0.12, rightS: 1.6, homeS: 0.6, cutS: 0.001 };

interface Fall extends FallPlan {
  /** Where it stood: it is held there meanwhile. */
  x: number;
  y: number;
  /** Kit second its tile goes; it follows a moment later (`start`). */
  gone: number;
}

export class RunScene implements RoundScene {
  private readonly zones: readonly string[];
  /** Seconds from a collapse's start until the whole gap is down. */
  private readonly downAfter: number;
  private readonly floor = new FloorShow();
  private readonly cam = new ProjectorCam();
  private readonly cheers: Cheers;
  private dropped: readonly string[] = [];
  private dropAt = -Infinity;
  private readonly falls = new Map<number, Fall>();
  // the question's moments, so each plays once
  private leaptQi = -1;
  private startedQi = -1;
  private warnedQi = -1;
  private stompedQi = -1;
  /** Kit seconds of the blow, the first cheer, the first ghost rising and the look at the right zone (Infinity: none coming). */
  private impactAt = Infinity;
  private blowHeard = true;
  private cheerAt = Infinity;
  private riseAt = Infinity;
  private lookAt = Infinity;
  /** 0…1 through the last seconds, and 1 until the blow. */
  private tension = 0;
  /** The floor is down, or on its way there. */
  private gap = false;
  /** Where the camera goes: to the far wall in the last seconds (the far signs then stay under the board), to the only right zone. */
  private readonly wall: { x: number; y: number };
  /** The part of the screen the arena has, and whether the answers take a second row of it. */
  private readonly free: Band = { top: 0, bottom: 1, aspect: 1 };
  private twoRows = false;
  private readonly right = { x: 0, y: 0 };

  constructor(
    private readonly ctx: RoundCtx,
    private readonly pack: Pack | null,
  ) {
    const { arena, hello } = ctx;
    this.zones = (arena.map.zones ?? []).map((z) => z.id);
    this.downAfter = collapseDownAfter(arena.map, { floor: hello.floor, stage: hello.stage });
    this.cheers = new Cheers(ctx);
    this.wall = { x: arena.map.w / 2, y: 0 };
  }

  // ── the round's moments ──

  enter(st: StandState): void {
    this.settle();
    this.cam.reset();
    this.ctx.boss.setPhase('idle');
    this.label(st);
    if (st.phase === 'reveal' && st.floor === 'down' && st.res) this.alreadyDown(st, st.res);
  }

  change(what: RoundChange, st: StandState): void {
    if (what === 'question' || !isPlayed(st)) {
      this.settle();
      this.ctx.boss.setPhase('idle');
    }
    this.label(st);
    if (!st.res) return;
    if (what === 'reveal') this.reveal(st, st.res);
    else if (what === 'late') this.alreadyDown(st, st.res);
    else if (what === 'back') this.floorUp(st.res);
  }

  leave(): void {
    this.settle();
    this.pack?.home();
    if (this.ctx.boss.phase !== 'stunned') this.ctx.boss.setPhase('idle');
  }

  dispose(): void {
    this.pack?.dispose();
  }

  /** The floor whole, nobody falling, nothing planned. */
  private settle(): void {
    this.ctx.arena.restore();
    this.floor.reset();
    this.falls.clear();
    this.cheers.clear();
    this.impactAt = this.cheerAt = this.riseAt = this.lookAt = Infinity;
    this.blowHeard = true;
    this.gap = false;
    this.tense(0);
  }

  /** The question's options on their zones; the zones it does not use take no answer. */
  private label(st: StandState): void {
    const { arena } = this.ctx;
    const options = st.q?.options;
    this.twoRows = (options?.length ?? 0) > ONE_ROW;
    arena.setZoneLabels(options ? Object.fromEntries(this.zones.map((id, i) => [id, options[i] ?? ''])) : {});
    arena.setClosedZones(options ? this.zones.slice(options.length) : []);
  }

  private tense(k: number): void {
    if (k === this.tension) return;
    this.tension = k;
    this.ctx.kit.setTension(k);
  }

  /** The start: the boss jumps in time to land on its stage as the question opens, and points at the class: go. */
  private start(st: StandState, t: number, at: number): void {
    if (st.opens === null || this.startedQi === st.qi || (st.phase !== 'countdown' && st.phase !== 'open')) return;
    const { arena, boss, cue } = this.ctx;
    const left = (st.opens - t) / 1000;
    if (left > 0) {
      if (left <= boss.stompImpactS && this.leaptQi !== st.qi) {
        this.leaptQi = st.qi;
        boss.setPhase('stomp');
      }
      return;
    }
    this.startedQi = st.qi;
    if (left < -LATE_S) return;
    cue('start');
    arena.lightEdges(at);
    landing(this.ctx, arena.stage.x, arena.stage.y, STAGE_EDGE);
    // in a chase it has no time to point: it is off after the class
    if (!this.pack) boss.setPhase('point');
  }

  private stomp(qi: number, now: number): void {
    const { boss } = this.ctx;
    this.stompedQi = qi;
    boss.setPhase('stomp');
    this.impactAt = now + boss.stompImpactS;
    this.blowHeard = false;
    this.ctx.cue('zero');
  }

  /** The boss jumped at zero (frame): the floor goes at its blow; a result that came late drops it at once. */
  private reveal(st: StandState, res: StandResult): void {
    const { arena, actors, kit } = this.ctx;
    const now = kit.now();
    if (this.stompedQi !== st.qi) this.stomp(st.qi, now);
    const impact = Math.max(this.impactAt, now + AT_ONCE_S);
    this.drop(res, impact);
    this.cheers.clear();
    this.lookAt = impact + LOOK_AFTER_S;
    const fell = new Set(res.fell);
    const right = resKeys(res);
    for (const a of actors.values()) {
      if (fell.has(a.id)) {
        const drops = arena.fallsAt(a.x, a.y);
        const tile = Number.isFinite(drops);
        const gone = tile ? drops : impact + FALL_ALONE_S;
        const start = gone + HANG_S.least + HANG_S.more * seedOf(a.id);
        this.falls.set(a.id, { x: a.x, y: a.y, gone, start, rise: start + FALL_S, tile, drawn: false });
        this.riseAt = Math.min(this.riseAt, start + FALL_S);
      } else if ((a.flags & F_GHOST) === 0 && right.includes(a.zone)) {
        this.cheerAt = Math.min(this.cheerAt, this.cheers.win(a, impact + CHEER_AFTER_S, res.fastest?.id === a.id));
      }
    }
  }

  /** Seen late: the floor is already down, the fallen already ghosts. */
  private alreadyDown(st: StandState, res: StandResult): void {
    this.stompedQi = st.qi;
    this.drop(res, this.ctx.kit.now() - 10);
  }

  private drop(res: StandResult, at: number): void {
    this.dropped = resKeys(res).map((k) => this.zones[k] ?? '');
    this.dropAt = at;
    this.gap = true;
    this.ctx.arena.collapse(this.dropped, at);
    this.floor.drop(at + this.downAfter);
  }

  /**
   * The floor's return waits and this frame would still come before the floor is down (frames slower than its down
   * time): the whole drop moves `by` seconds earlier, the falls and the cheers with it, so this frame shows it down.
   */
  private hurry(by: number): void {
    const { arena } = this.ctx;
    this.dropAt -= by;
    arena.collapse(this.dropped, this.dropAt);
    this.impactAt -= by;
    this.riseAt -= by;
    this.cheerAt -= by;
    this.lookAt -= by;
    this.cheers.hurry(by);
    for (const f of this.falls.values()) {
      const drops = arena.fallsAt(f.x, f.y);
      const hang = f.start - f.gone;
      f.tile = Number.isFinite(drops);
      f.gone = f.tile ? drops : f.gone - by;
      f.start = f.gone + hang;
      f.rise = f.start + FALL_S;
    }
  }

  /** The floor comes back: the tiles rise, the fallen of `res.back` are back. */
  private floorUp(res: StandResult): void {
    const { arena, boss, kit, mixed } = this.ctx;
    this.floor.reset();
    arena.restore();
    this.gap = false;
    this.lookAt = Infinity;
    if (boss.phase !== 'stunned') boss.setPhase('idle');
    this.ctx.cue('back');
    const now = kit.now();
    this.cheers.stop(now);
    for (const id of res.back) {
      const f = this.falls.get(id);
      const at = f ?? this.ctx.actors.get(id);
      this.falls.delete(id);
      // out of the ghost with a hop in a puff; a battle brings back everyone who fell (a miss, not a revival)
      this.cheers.back(id, now + BACK_AFTER_S, mixed ? 1 : REVIVED_HOPS);
      if (at) kit.burst('dust', { x: at.x, y: at.y, z: 40 }, 6, { ring: 12, speed: 90, up: 80, size: 1.3 });
    }
  }

  event(e: RoundEvent): void {
    if (e.k === 'caught') this.pack?.caught(e.id);
  }

  // ── each frame ──

  frame(f: RoundFrame): void {
    const { arena, boss, calm, hello } = this.ctx;
    const st = f.state;
    if (st && f.t !== null) this.start(st, f.t, f.at);
    const left = st && st.phase === 'open' && st.closes !== null && f.t !== null ? st.closes - f.t : Infinity;
    const alarm = left <= hello.alarm_ms;
    if (st && alarm) {
      if (this.warnedQi !== st.qi) {
        this.warnedQi = st.qi;
        // hunters still on the floor: the boss rings when it is back on its stage
        if (!this.pack?.hunting) boss.setPhase('warn');
        if (!calm) arena.tremble(f.at, f.at + Math.max(0, left) / 1000);
        this.ctx.cue('warn');
      }
      this.tense(Math.min(1, 1 - left / hello.alarm_ms));
      // zero: the boss jumps; its blow drops the floor as soon as the room's result is here
      if (left <= 0 && this.stompedQi !== st.qi) this.stomp(st.qi, f.now);
    }
    const by = this.floor.frame(f.at);
    if (by > 0) this.hurry(by);
    if (!this.blowHeard && f.at >= this.impactAt) {
      this.blowHeard = true;
      this.tense(0);
      this.ctx.cue('blow');
    }
    if (f.at >= this.cheerAt) {
      this.cheerAt = Infinity;
      this.ctx.cue('cheer');
    }
    if (f.at >= this.riseAt) {
      this.riseAt = Infinity;
      this.ctx.cue('rise');
    }
    if (f.at >= this.lookAt && this.lookAt !== -Infinity) {
      this.lookAt = -Infinity;
      arena.brighten(this.dropped, BRIGHTER);
    }
    this.pack?.frame(f, alarm);
  }

  actor(a: ActorView, pose: EntityPose, f: RoundFrame, out: ActorDraw): boolean {
    const { arena, calm, kit } = this.ctx;
    const fall = this.falls.get(a.id);
    if (fall) {
      this.fallen(fall, a, pose, f.at, out);
      return true;
    }
    if (a.hitAt >= 0) {
      if (a.hitAt === f.at) {
        this.ctx.cue('hit');
        kit.burst('dust', { x: a.x, y: a.y, z: 60 }, 7, { ring: 8, speed: 190, up: 60, size: 1.3 });
      }
      if (thrown(f.at - a.hitAt, a, f.dt, calm, out)) {
        this.slide(a, f, out);
        return true;
      }
    }
    // a frame the floor's return waits for shows the moment before it: the room has everyone moving again, but
    // whoever stood stays where it stood (not walking over the gap still drawn)
    const { waits } = this.floor;
    if (waits) {
      out.x = a.x;
      out.y = a.y;
      out.facing = null;
      out.pose = 'idle';
    }
    if (out.ghost) return waits;
    // the floor is on its way back: whoever runs off his zone before the tile is there does not dip with it
    const floor = arena.floorAt(out.x, out.y, f.at);
    out.z = this.gap ? floor : Math.max(0, floor);
    if (out.z < STEP_DOWN) {
      out.pose = 'fall';
      return true;
    }
    if (waits) return true;
    if (this.cheers.draw(a, f.at, out)) return true;
    const since = f.at - this.impactAt;
    if (since > 0 && this.gap && !calm) duck(a, arena.stage, since, out);
    else if (this.tension > 0 && out.pose === 'idle') wait(a, this.pack?.at ?? arena.stage, f.at, calm, out);
    return true;
  }

  /** The dust under one who slides on his back, a puff every few frames. */
  private slide(a: ActorView, f: RoundFrame, out: ActorDraw): void {
    if (out.z > 0 || out.pose !== 'lie' || f.dt <= 0) return;
    const fast = Math.hypot(out.x - a.x, out.y - a.y) / f.dt > 120;
    if (fast && Math.floor(f.at * 25) !== Math.floor((f.at - f.dt) * 25)) this.ctx.kit.burst('dust', { x: out.x, y: out.y, z: 6 }, 1, { speed: 40, up: 40, size: 1.4 });
  }

  /**
   * On its shaking tile, arms going up; a moment in the air; down the pit; then out of it as a ghost, to where the room
   * has it now.
   */
  private fallen(fall: Fall, a: ActorView, pose: EntityPose, at: number, out: ActorDraw): void {
    const ff = fallFrame(fall, at);
    out.facing = null;
    out.ice = false;
    out.ghost = !ff.pit;
    out.pose = 'idle';
    if (!ff.pit) {
      climbTo(fall, pose, ff.climb, out);
      if (ff.climb >= 1) this.falls.delete(a.id);
      return;
    }
    out.x = fall.x;
    out.y = fall.y;
    out.z = ff.z;
    if (ff.falling || at >= fall.gone) out.pose = 'fall';
    else if (at > fall.gone - TOTTER_S) {
      const k = 1 - (fall.gone - at) / TOTTER_S;
      out.pose = 'ready';
      out.rate = 2;
      if (k > 0.4) out.upper = 'fall';
      if (!this.ctx.calm) out.roll = TOTTER * Math.sin(at * 38 + a.seed * 6) * Math.min(1, k * 2);
    } else if (this.blowHeard && !this.ctx.calm) duck(a, this.ctx.arena.stage, at - this.impactAt, out);
    else wait(a, this.ctx.arena.stage, at, true, out);
  }

  /**
   * The projector's camera: in as the seconds run out, back at the blow, a step towards the right zone while the class
   * looks at who stood, home with the floor. Asked for less motion, it stands still. The phone's follows its own character.
   */
  camera(f: RoundFrame, band: Band): CameraSpec | null {
    const { side, calm, mixed, view, arena } = this.ctx;
    if (side === 'phone') return null;
    const { cam, free } = this;
    free.top = band.top + (mixed && this.twoRows ? SECOND_ROW : 0);
    free.bottom = band.bottom;
    free.aspect = band.aspect;
    cam.fit(view, arena.map, free);
    if (calm) return cam.frame(1, 0, null, PUSH.cutS);
    if (this.tension > 0) return cam.frame(f.dt, PUSH.last * this.tension, this.wall, PUSH.lastS);
    if (!this.gap) return cam.frame(f.dt, 0, null, PUSH.homeS);
    const only = this.dropped.length === 1 ? arena.map.zones?.find((z) => z.id === this.dropped[0]) : undefined;
    if (this.lookAt !== -Infinity || !only) return cam.frame(f.dt, 0, null, PUSH.outS);
    const [x, y, w, h] = only.rect;
    this.right.x = x + w / 2;
    this.right.y = y + h / 2;
    return cam.frame(f.dt, PUSH.right, this.right, PUSH.rightS);
  }

  blowAt(): number | null {
    return Number.isFinite(this.impactAt) ? this.impactAt : null;
  }

  settled(): boolean {
    return this.floor.up();
  }

  bossBlow(): boolean {
    return false;
  }
}
