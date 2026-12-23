/**
 * «Дедлайн» on the wall over the gates: every stomp of his knocks the next balls off it, the last one springs the wrong
 * floors. He threatens in the last seconds; then he reels, roars or struts by what the class did, and when nobody
 * erred he goes over the wall backwards.
 */
import type { track } from '../../../../../lib/live/move';
import type { BossPhase } from '../../../../../lib/live/three';
import type { RoundCtx } from '../types';

/** After the blow of a stomp he stands so long before he may do another thing, seconds. */
const STOMP_OUT_S = 0.6;
/** From the blow to what he makes of it; to his fall: the floors that hid him are on their way down again. */
const ANSWER_S = 1.6;
const FALLS_S = 1.75;
/** The fall over the wall: he sways, goes over, is gone; and how long he climbs back. */
const SWAY_S = 0.6;
const OVER_S = 0.55;
const CLIMB_S = 0.7;
/** The wall's back edge, map y; how deep he lies behind it. */
const EDGE_Y = -10;
const GONE_Z = -260;

/** What he does with a result. */
export type Outcome = 'over' | 'stunned' | 'roar' | 'strut';

export class TrackBoss {
  /** Moments a stomp comes down, ms of the round, in order. */
  private stomps: number[] = [];
  private lanes: number[] = [];
  private next = 0;
  private want: BossPhase = 'idle';
  private busyUntil = -Infinity;
  private outcome: { how: Outcome; at: number; told: boolean } | null = null;
  /** Kit second he went over the wall, or began to climb back. */
  private fellAt: number | null = null;
  private climbAt: number | null = null;
  /** A battle is over: he stays where he fell. */
  private beaten = false;

  constructor(
    private readonly ctx: RoundCtx,
    private readonly place: { x: number; y: number; z: number },
  ) {}

  /** A question is laid: he stands on his podium, or climbs back to it. `at`: kit second. */
  lay(balls: readonly track.Ball[], at: number, film: boolean): void {
    this.stomps = [];
    this.lanes = [];
    for (const b of balls) {
      if (this.stomps[this.stomps.length - 1] === b.leftMs) this.lanes[this.lanes.length - 1] += (b.x - 600) / 2;
      else {
        this.stomps.push(b.leftMs);
        this.lanes.push((b.x - 600) / 2);
      }
    }
    this.next = 0;
    this.want = 'idle';
    this.busyUntil = -Infinity;
    this.outcome = null;
    if (this.fellAt !== null) this.climb(at, film);
    this.stand(at);
  }

  /** The balls that were knocked off before `t` (a reload) are not stomped for. */
  skip(t: number): void {
    const lead = this.ctx.boss.stompImpactS * 1000;
    while (this.next < this.stomps.length && this.stomps[this.next] - lead < t - 100) this.next++;
  }

  private climb(at: number, film: boolean): void {
    this.fellAt = null;
    this.climbAt = film && !this.ctx.calm ? at : null;
    this.ctx.boss.setPhase('idle');
  }

  /** `t`: ms of the round; `last`: the last seconds run, or the class waits for the blow. */
  frame(at: number, t: number, last: boolean): void {
    const { boss } = this.ctx;
    if (this.beaten) {
      this.stand(at);
      return;
    }
    const lead = boss.stompImpactS;
    if (this.next < this.stomps.length && t >= this.stomps[this.next] - lead * 1000) {
      const late = t - this.stomps[this.next];
      // a frame that came after the balls had gone does not stomp for them
      if (late < 0) this.stomp(at - late / 1000);
      if (!this.outcome) boss.setFacing(Math.atan2(this.lanes[this.next] * 0.8, 900));
      this.next++;
    }
    this.want = last ? 'warn' : 'idle';
    if (!this.outcome && at >= this.busyUntil) {
      if (boss.phase !== this.want) boss.setPhase(this.want);
      if (last) boss.setFacing(0);
    }
    this.answer(at);
    this.stand(at);
  }

  /** Jumps now to come down at kit second `lands`. */
  stomp(lands: number): void {
    this.ctx.boss.setPhase('stomp');
    this.busyUntil = lands + STOMP_OUT_S;
  }

  /** The result is here, its blow is at kit second `blow`. */
  end(how: Outcome, blow: number): void {
    this.outcome = { how, at: blow + (how === 'over' ? FALLS_S : ANSWER_S), told: false };
  }

  private answer(at: number): void {
    const { outcome, ctx } = this;
    if (!outcome || outcome.told || at < outcome.at) return;
    outcome.told = true;
    ctx.boss.setFacing(0);
    if (outcome.how === 'strut') ctx.boss.setPhase('warn');
    else ctx.boss.setPhase(outcome.how === 'roar' ? 'roar' : 'stunned');
    ctx.cue(outcome.how === 'roar' || outcome.how === 'strut' ? 'roar' : 'stun');
    if (outcome.how === 'over') this.fellAt = at;
  }

  /** Everyone is let go: he is himself again. */
  back(at: number, film: boolean): void {
    if (this.beaten) return;
    if (this.fellAt !== null) this.climb(at, film);
    this.outcome = null;
    this.busyUntil = -Infinity;
    this.ctx.boss.setPhase('idle');
  }

  /** A battle's last blow: over the wall for good. */
  beat(at: number): void {
    this.beaten = true;
    this.outcome = null;
    this.fellAt ??= at;
    this.ctx.boss.setPhase('stunned');
  }

  /** As he was found: upright, whole. */
  leave(): void {
    this.outcome = null;
    this.fellAt = this.climbAt = null;
    this.ctx.boss.setBody({ scale: 1, tilt: 0, roll: 0 });
    if (!this.beaten) this.ctx.boss.setPhase('idle');
    this.beaten = false;
  }

  /** Where he is and how he leans at kit second `at`. */
  private stand(at: number): void {
    const { boss, calm } = this.ctx;
    const { x, y, z } = this.place;
    if (this.fellAt !== null) {
      const s = at - this.fellAt;
      const sway = Math.min(1, s / SWAY_S);
      const u = Math.max(0, (s - SWAY_S) / OVER_S);
      const back = -0.3 * Math.sin(sway * Math.PI * 1.5) * sway;
      if (calm) {
        boss.setBody({ scale: 1, tilt: 0, roll: 0 });
        boss.setPosition(x, y, z);
        return;
      }
      boss.setBody({ scale: u > 2.4 ? 0 : 1, tilt: u > 0 ? 0.3 - 1.9 * Math.min(1, u) : back * (s > SWAY_S * 0.6 ? -1 : 1), roll: 0.1 * Math.sin(s * 9) * (1 - sway) });
      boss.setPosition(x, y + (EDGE_Y - y) * Math.min(1, u) - 60 * Math.max(0, u - 1), Math.max(GONE_Z, z + 60 * Math.min(1, u) - 420 * Math.max(0, u - 0.4) ** 2));
      return;
    }
    if (this.climbAt !== null) {
      const u = (at - this.climbAt) / CLIMB_S;
      if (u < 1) {
        const k = 1 - (1 - Math.max(0, u)) ** 3;
        boss.setBody({ scale: 1, tilt: 0.25 * (1 - k), roll: 0.12 * Math.sin(u * 12) * (1 - k) });
        boss.setPosition(x, EDGE_Y + (y - EDGE_Y) * k, z - 260 * (1 - k) + 70 * 4 * k * (1 - k));
        return;
      }
      this.climbAt = null;
    }
    boss.setBody({ scale: 1, tilt: 0, roll: 0 });
    boss.setPosition(x, y, z);
  }
}
