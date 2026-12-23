/**
 * A battle outside its movement rounds (the button questions, the lobby, the five best, the podium): the class stands
 * round the boss, from the database's roster, whoever has a phone in the room (formation.ts has the places). A hit
 * leaps at the boss, an answer hops, a wrong answer stands in ice.
 */
import type { Arena } from '../../../lib/live/three';
import type { StandFloor } from '../../../lib/live/move';
import type { Actor, BattleRow, Crowd } from './crowd';
import { facing, leapAt, leapPoint, ringSpots, type Spot } from './formation';

/** A battle's class runs to its places round the boss this fast (map units a second). */
const FORM_SPEED = 520;
/** A character drawn this long after the class formed came in now: it hops in. */
const JOIN_HOP_AFTER_S = 0.6;
const UPRIGHT = { spin: 0, lean: 0, roll: 0, squash: 0, alpha: 1 };

export class Ring {
  /** Kit second the class was sent to its places; null: a movement round is on. */
  private since: number | null = null;
  private rows: readonly BattleRow[] = [];
  private spots = new Map<string, Spot>();
  private stage: Spot = { x: 0, y: 0 };
  /** The battle's ice by live_players.id (the database's word). */
  private iced: ReadonlySet<string> = new Set();

  constructor(private readonly crowd: Crowd) {}

  get on(): boolean {
    return this.since !== null;
  }

  /** Whoever stands elsewhere runs to its place. */
  form(now: number): void {
    this.since = now;
    for (const a of this.crowd.all()) {
      a.placed = !!a.player;
      a.upper = null;
      // whatever the round did with its body is over
      a.player?.playUpper?.(null);
      a.player?.setBody?.(UPRIGHT);
    }
    this.crowd.want(this.rows);
  }

  /** A movement round: the room's positions draw everyone. */
  break(): void {
    this.since = null;
    for (const a of this.crowd.all()) a.leapAt = -Infinity;
    this.crowd.calm();
    this.crowd.want([]);
  }

  /** The database's players in joining order: their places, and who is drawn without a phone. */
  setRoster(rows: readonly BattleRow[]): void {
    this.rows = rows.slice();
    if (this.on) this.crowd.want(this.rows);
  }

  /** The places round the stage for the roster. */
  layout(arena: Arena, floor: StandFloor | null): void {
    this.stage = arena.stage;
    const { w, h } = arena.map;
    const f = floor ? { x0: floor.x, y0: floor.y, x1: floor.x + floor.cols * floor.tile, y1: floor.y + floor.rows * floor.tile } : { x0: 0, y0: 0, x1: w, y1: h };
    const spots = ringSpots(this.rows.length, arena.stage, f);
    this.spots = new Map(this.rows.map((r, i) => [r.pid, spots[i]]));
  }

  /** The battle's ice; `instant`: as it is, without growing or breaking. */
  setIced(pids: ReadonlySet<string>, instant: boolean): void {
    this.iced = pids;
    if (!this.on) return;
    for (const a of this.crowd.all()) this.ice(a, instant);
  }

  private ice(a: Actor, instant: boolean): void {
    const want = !!a.pid && this.iced.has(a.pid);
    if (want === a.iced || !a.player) return;
    a.iced = want;
    a.player.setIce(want, instant);
  }

  private standing(pid: string): Actor | undefined {
    if (!this.on || !this.spots.has(pid)) return undefined;
    for (const a of this.crowd.all()) if (a.pid === pid) return a;
    return undefined;
  }

  /** An answer came in: the player's character hops. */
  hop(pid: string): void {
    const a = this.standing(pid);
    if (a && !Number.isFinite(a.leapAt)) a.player?.setPose('jump');
  }

  /** A hit: the character leaps at the boss and back (it lands formation.LEAP_OUT_S after kit second `now`). */
  strike(pid: string, now: number): void {
    const a = this.standing(pid);
    if (!a?.player) return;
    a.leapAt = now;
    a.player.setPose('jump');
  }

  /** One frame: each character at its place facing the boss, running there if it stands elsewhere. */
  frame(dt: number, now: number, at: number): void {
    for (const a of this.crowd.all()) {
      const spot = a.pid ? this.spots.get(a.pid) : undefined;
      // a room's character the roster does not have (kicked, or not the database's yet) is not drawn now
      if (spot) this.stand(a, spot, dt, now, at);
      else if (a.player) this.crowd.hide(a);
    }
  }

  private stand(a: Actor, spot: Spot, dt: number, now: number, at: number): void {
    const boss = this.stage;
    const isNew = !a.player;
    const p = this.crowd.show(a, spot.x, spot.y)?.player;
    if (!p) return;
    if (isNew) {
      a.placed = true;
      a.iced = false;
      p.setFacing(facing(spot, boss), true);
      // one who joins while the class stands here hops in
      if (now - (this.since ?? now) > JOIN_HOP_AFTER_S) p.setPose('jump');
    }
    p.setGhost(false);
    p.setAway(false);
    this.ice(a, true);
    let z = 0;
    let moving = false;
    if (Number.isFinite(a.leapAt)) {
      const leap = leapAt(at - a.leapAt);
      if (leap.done) a.leapAt = -Infinity;
      const to = leapPoint(spot, boss, leap.k);
      a.x = to.x;
      a.y = to.y;
      z = leap.z;
    } else {
      const dx = spot.x - a.x;
      const dy = spot.y - a.y;
      const d = Math.hypot(dx, dy);
      const step = FORM_SPEED * Math.max(0, dt);
      moving = a.placed && d > step && d >= 1;
      a.placed = true;
      a.x = moving ? a.x + (dx / d) * step : spot.x;
      a.y = moving ? a.y + (dy / d) * step : spot.y;
      if (moving) p.setFacing(Math.atan2(dx, dy));
    }
    if (!moving) p.setFacing(facing(a, boss));
    p.setPosition(a.x, a.y, z);
    p.setSpeed?.(moving ? FORM_SPEED : 0);
    // in ice a character slides, it does not run
    if (moving && !a.iced) p.setPose('run');
    else if (at >= a.cheerFrom && at < a.cheerUntil && !a.iced) p.setPose('cheer');
    else p.setPose('idle');
  }
}
