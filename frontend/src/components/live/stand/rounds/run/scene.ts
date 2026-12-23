/**
 * The run round as the projector and the phone draw it: the answers on the zones' signs, the alarm, the boss's jump at
 * zero and its blow, the floor that drops under everyone but the right zones, the fallen climbing out as ghosts, the
 * floor's return. In a chase a Pack of hunters runs after the class first.
 *
 * Every moment is planned on the kit's clock and played once, on any frame rate: the drop is on screen for at least
 * one frame before the floor returns (FloorShow), and every fallen character is drawn in its fall (fallFrame).
 */
import type { CameraSpec, Pose } from '../../../../../lib/live/three';
import { collapseDownAfter } from '../../../../../lib/live/three/arenaPlan';
import { F_GHOST, resKeys, type Pose as EntityPose, type StandResult, type StandState } from '../../../../../lib/live/move';
import { FALL_S, cheerDelay, climbTo, fallFrame, type FallPlan } from '../../actors';
import { FloorShow, isPlayed } from '../../plan';
import type { ActorDraw, ActorView, RoundChange, RoundCtx, RoundFrame, RoundScene } from '../types';
import type { Pack } from './pack';

/** A result that came late drops the floor this long after now, seconds: never in a frame already drawn. */
const AT_ONCE_S = 0.05;
/** One whose tile stays (a phone that went away) falls by itself this long after the blow. */
const FALL_ALONE_S = 0.35;
/** The right ones cheer from here to here after the blow; those who came back, after the floor's return. */
const CHEER_S = { from: 0.45, until: 3.2 };
const BACK_CHEER_S = { from: 0.25, until: 1.8 };
/** A floor drawn below this has gone from under a character: it falls. */
const STEP_DOWN = -4;

interface Fall extends FallPlan {
  /** Where it stood: it is held there meanwhile. */
  x: number;
  y: number;
}

interface Cheer {
  from: number;
  until: number;
}

export class RunScene implements RoundScene {
  private readonly zones: readonly string[];
  /** Seconds from a collapse's start until the whole gap is down. */
  private readonly downAfter: number;
  private readonly floor = new FloorShow();
  private dropped: readonly string[] = [];
  private dropAt = -Infinity;
  private readonly falls = new Map<number, Fall>();
  private readonly cheers = new Map<number, Cheer>();
  // the question's moments, so each plays once
  private warnedQi = -1;
  private stompedQi = -1;
  /** Kit seconds of the blow, the first cheer and the first ghost rising (Infinity: none coming). */
  private impactAt = Infinity;
  private blowHeard = true;
  private cheerAt = Infinity;
  private riseAt = Infinity;

  constructor(
    private readonly ctx: RoundCtx,
    private readonly pack: Pack | null,
  ) {
    const { arena, hello } = ctx;
    this.zones = (arena.map.zones ?? []).map((z) => z.id);
    this.downAfter = collapseDownAfter(arena.map, { floor: hello.floor, stage: hello.stage });
  }

  // ── the round's moments ──

  enter(st: StandState): void {
    this.settle();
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
    this.impactAt = this.cheerAt = this.riseAt = Infinity;
    this.blowHeard = true;
  }

  /** The question's options on their zones; the zones it does not use take no answer. */
  private label(st: StandState): void {
    const { arena } = this.ctx;
    const options = st.q?.options;
    arena.setZoneLabels(options ? Object.fromEntries(this.zones.map((id, i) => [id, options[i] ?? ''])) : {});
    arena.setClosedZones(options ? this.zones.slice(options.length) : []);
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
    const fell = new Set(res.fell);
    const right = resKeys(res);
    for (const a of actors.values()) {
      if (fell.has(a.id)) {
        const drops = arena.fallsAt(a.x, a.y);
        const tile = Number.isFinite(drops);
        const start = tile ? drops : impact + FALL_ALONE_S;
        this.falls.set(a.id, { x: a.x, y: a.y, start, rise: start + FALL_S, tile, drawn: false });
        this.riseAt = Math.min(this.riseAt, start + FALL_S);
      } else if ((a.flags & F_GHOST) === 0 && right.includes(a.zone)) {
        const from = impact + CHEER_S.from + cheerDelay(a.id);
        this.cheers.set(a.id, { from, until: impact + CHEER_S.until });
        this.cheerAt = Math.min(this.cheerAt, from);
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
    for (const c of this.cheers.values()) {
      c.from -= by;
      c.until -= by;
    }
    for (const f of this.falls.values()) {
      const drops = arena.fallsAt(f.x, f.y);
      f.tile = Number.isFinite(drops);
      f.start = f.tile ? drops : f.start - by;
      f.rise = f.start + FALL_S;
    }
  }

  /** The floor comes back: the tiles rise, the fallen of `res.back` are back. */
  private floorUp(res: StandResult): void {
    const { arena, boss, kit, mixed } = this.ctx;
    this.floor.reset();
    arena.restore();
    if (boss.phase !== 'stunned') boss.setPhase('idle');
    this.ctx.cue('back');
    const now = kit.now();
    for (const id of res.back) {
      this.falls.delete(id);
      // a battle brings back everyone who fell (a miss, not a revival): nobody cheers
      if (!mixed) this.cheers.set(id, { from: now + BACK_CHEER_S.from, until: now + BACK_CHEER_S.until });
    }
  }

  event(e: Readonly<Record<string, unknown>>): void {
    if (e.k === 'caught' && typeof e.id === 'number') this.pack?.caught(e.id);
  }

  // ── each frame ──

  frame(f: RoundFrame): void {
    const { boss, hello } = this.ctx;
    const st = f.state;
    const left = st && st.phase === 'open' && st.closes !== null && f.t !== null ? st.closes - f.t : Infinity;
    const alarm = left <= hello.alarm_ms;
    if (st && alarm && this.warnedQi !== st.qi) {
      this.warnedQi = st.qi;
      boss.setPhase('warn');
      this.ctx.cue('warn');
    }
    // zero: the boss jumps; its blow drops the floor as soon as the room's result is here
    if (st && left <= 0 && this.stompedQi !== st.qi) this.stomp(st.qi, f.now);
    const by = this.floor.frame(f.at);
    if (by > 0) this.hurry(by);
    if (!this.blowHeard && f.at >= this.impactAt) {
      this.blowHeard = true;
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
    this.pack?.frame(f, alarm);
  }

  actor(a: ActorView, pose: EntityPose, f: RoundFrame, out: ActorDraw): boolean {
    const fall = this.falls.get(a.id);
    if (fall) {
      this.fallen(fall, a.id, pose, f.at, out);
      return true;
    }
    let own = false;
    // a frame the floor's return waits for shows the moment before it: the room has everyone moving again, but
    // whoever stood stays where it stood (not walking over the gap still drawn)
    if (this.floor.waits) {
      out.x = a.x;
      out.y = a.y;
      out.facing = null;
      out.pose = 'idle';
      own = true;
    }
    if (!out.ghost) {
      out.z = this.ctx.arena.floorAt(out.x, out.y, f.at);
      if (out.z < STEP_DOWN) {
        out.pose = 'fall';
        return true;
      }
    }
    const cheer = this.cheers.get(a.id);
    if (out.pose === 'idle' && cheer && f.at >= cheer.from && f.at < cheer.until) {
      out.pose = 'cheer';
      own = true;
    }
    return own || out.z !== 0;
  }

  /** In the pit: held where it stood, dropping with its tile; then out of it as a ghost, to where the room has it now. */
  private fallen(fall: Fall, id: number, pose: EntityPose, at: number, out: ActorDraw): void {
    const ff = fallFrame(fall, at);
    let shown: Pose = 'idle';
    out.facing = null;
    out.ice = false;
    out.ghost = !ff.pit;
    if (ff.pit) {
      out.x = fall.x;
      out.y = fall.y;
      out.z = ff.z;
      if (ff.falling) shown = 'fall';
    } else {
      climbTo(fall, pose, ff.climb, out);
      if (ff.climb >= 1) this.falls.delete(id);
    }
    out.pose = shown;
  }

  camera(): CameraSpec | null {
    return null;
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
