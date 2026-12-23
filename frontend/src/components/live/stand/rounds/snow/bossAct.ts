/**
 * What the boss does on his mound. Between volleys he steps from place to place beside his pile of snowballs, and jeers
 * when there is nobody to throw at (a whole class of ghosts); he threatens in the last seconds, bends over the train at
 * zero, rocks under the class's snowballs, and is gone while the snowman stands in his place.
 */
import { STAGE_BOSS_HEIGHT } from '../../../../../lib/live/three';
import { MOUND } from '../../../../../lib/live/three/worlds/yardPlan';
import type { RoundCtx } from '../types';
import { mix, settle, share, soft } from './ease';
import { Spring } from './spring';

export type Act =
  /** The round goes on. */
  | 'ready'
  /** The last seconds. */
  | 'threat'
  /** From zero to the blow: what is in the wagons? */
  | 'peer'
  /** The class's snowballs fly at him. */
  | 'under fire'
  /** A snowman stands in his place. */
  | 'gone'
  /** He shook it off, or broke out of the snowman. */
  | 'roar'
  /** Nobody was right. */
  | 'taunt';

/** Bigger than on his stage in the arena: he stands far behind the train and must be read from the last desk. */
const BIG = 1.42;
/** His own swing is over, and he stands again. */
const STRIKE_S = 0.66;
/** He steps to another place every so often, map units and seconds. */
const STEPS = [-88, -20, 34, -34] as const;
const STEP_EVERY_S = 1.7;
const STEP_S = 0.36;
/** Nobody to throw at for this long (a whole class of ghosts): he jeers, so long, so often. */
const BORED_S = 2.9;
const BORED_EVERY_S = 4.3;
const JEER_S = 1.7;

const PHASES = { ready: 'idle', threat: 'warn', peer: 'idle', 'under fire': 'idle', gone: 'idle', roar: 'roar', taunt: 'warn' } as const;

export class BossAct {
  private act: Act = 'ready';
  /** Kit second the act began, and of the last throw. */
  private since = 0;
  private threw = -Infinity;
  private striking = false;
  private readonly back = new Spring(150, 8);
  private readonly side = new Spring(130, 7);
  private x = 0;
  /** Where he looks while he waits, radians from the class: at the camera when it is not over the class. */
  looks = 0;
  private readonly height: number;

  constructor(private readonly ctx: RoundCtx) {
    this.height = STAGE_BOSS_HEIGHT[ctx.bossKind] * 50 * BIG;
  }

  get doing(): Act {
    return this.act;
  }

  /** Over his head: where a snowball leaves from. */
  get handZ(): number {
    return MOUND.z + this.height * 1.05;
  }

  set(act: Act, at: number): void {
    if (act === this.act) return;
    this.act = act;
    this.since = at;
    this.striking = false;
    // the wait for somebody to throw at begins anew
    if (act === 'ready') this.threw = at;
    this.ctx.boss.setPhase(PHASES[act]);
  }

  /** A new round, at kit second `at`. */
  reset(at: number): void {
    this.act = 'ready';
    this.since = this.threw = at;
    this.striking = false;
    this.back.reset();
    this.side.reset();
    this.ctx.boss.setPhase('idle');
  }

  /** He throws a volley. */
  throws(at: number): void {
    this.threw = at;
    this.striking = true;
    this.ctx.boss.strike();
  }

  /** A snowball of the class hits him from the left (−1) or the right (1). */
  hit(from: number): void {
    if (this.ctx.calm) return;
    this.back.kick(-0.75);
    this.side.kick(from * 0.6);
  }

  frame(dt: number, at: number): void {
    const { boss, calm } = this.ctx;
    const s = at - this.since;
    if (this.striking && at - this.threw >= STRIKE_S) {
      this.striking = false;
      boss.setPhase(PHASES[this.act]);
    }
    let z = 0;
    let tilt = this.back.step(dt);
    let roll = this.side.step(dt);
    let facing = 0;
    let scale = BIG;
    if (this.act === 'ready' && !this.striking) {
      this.bored(at);
      z = calm ? 0 : this.step(at);
      facing = this.looks + Math.sin(at * 0.9) * 0.35;
      roll += calm ? 0 : Math.sin(at * 3.1) * 0.025;
    } else if (this.act === 'threat' && !calm) {
      // he stamps with both feet, and the mound shakes
      const k = (s * 1.9) % 1;
      z = 22 * 4 * k * (1 - k);
      facing = Math.sin(s * 2.4) * 0.3;
    } else if (this.act === 'peer') {
      tilt += 0.2 * soft(s / 0.3);
      facing = Math.sin(s * 5) * 0.45 * soft(s / 0.3);
    } else if (this.act === 'taunt' && !calm) {
      const k = (s * 2.6) % 1;
      z = 22 * 4 * k * (1 - k);
      roll += Math.sin(s * 8.2) * 0.1;
    } else if (this.act === 'gone') scale = 0;
    else if (this.act === 'roar') {
      // out of the snow: he shakes himself like a dog
      const k = share(s / 0.7);
      if (!calm) {
        roll += Math.sin(s * 34) * 0.16 * (1 - k);
        scale = BIG * mix(0.72, 1, settle(s / 0.28, 2.6));
      }
    }
    boss.setBody({ scale, tilt, roll });
    boss.setFacing(facing);
    boss.setPosition(MOUND.x + this.x, MOUND.y, MOUND.z + z);
  }

  /** From one place to the next with a hop: the height of it. */
  private step(at: number): number {
    const n = Math.floor(at / STEP_EVERY_S);
    const k = share((at - n * STEP_EVERY_S) / STEP_S);
    const from = STEPS[((n - 1) % 4 + 4) % 4];
    this.x = mix(from, STEPS[n % 4], soft(k));
    return 26 * 4 * k * (1 - k);
  }

  /** Nobody to throw at: now and then he shows what he thinks of them. */
  private bored(at: number): void {
    const since = at - this.threw - BORED_S;
    const turn = Math.floor(since / BORED_EVERY_S);
    const jeers = since > 0 && since - turn * BORED_EVERY_S < JEER_S;
    const phase = jeers ? (turn % 2 ? 'warn' : 'roar') : 'idle';
    if (this.ctx.boss.phase !== phase) this.ctx.boss.setPhase(phase);
  }

  /** The boss is given back as he was found. */
  leave(): void {
    const { boss, arena } = this.ctx;
    this.act = 'ready';
    this.x = 0;
    boss.setPhase('idle');
    boss.setBody({ scale: 1, tilt: 0, roll: 0 });
    boss.setFacing(0);
    boss.setPosition(arena.stage.x, arena.stage.y);
  }
}
