/**
 * The hunters of «Убеги от Дедлайна» (docs/live/MODE_RUN.md): the boss leaps off its stage and runs where the room's
 * first hunter is, a smaller copy of it, grown out of a puff of dust, where each other one is. When the room takes them
 * off the floor (two seconds before zero) the copies go as they came and the boss leaps back on its stage: the stomp is
 * from there. How a hunter runs, lunges and strikes: hunt.ts.
 */
import { STAGE_BOSS_HEIGHT, type Boss, type BossBody } from '../../../../../lib/live/three';
import { KIND_NPC, type Pose } from '../../../../../lib/live/move';
import { smooth } from '../../actors';
import { BossCopies } from '../../bossCopies';
import { Hunter, nearestHunter, nearestPrey } from '../../hunt';
import type { RoundCtx, RoundFrame } from '../types';
import { Leap, landing } from './leap';

/** The other hunters are this much of the boss's height. */
const COPY_SCALE = 0.62;
/** And on a phone, where they stand between its camera and its hero, this much of that. */
const PHONE_SCALE = 0.8;
/** A copy grows, and shrinks, this long. */
const GROW_S = 0.3;
const PUFF = 9;
/** Dust round a boss that comes down, map units from its middle: on the floor, on its stage. */
const FEET = { floor: 45, stage: 96 };

interface Grown {
  hunter: Hunter<Boss & BossBody>;
  /** Kit second it came, or began to go. */
  since: number;
  grown: boolean;
  /** The last frame the room had it in. */
  seen: number;
}

export class Pack {
  /** The boss as the first hunter. */
  private readonly lead: Hunter;
  private readonly leap: Leap;
  private readonly copies: BossCopies;
  /** The other hunters by entity id, and those that are going. */
  private readonly others = new Map<number, Grown>();
  private readonly going: Grown[] = [];
  /** The boss is off its stage: it hunts, or is on its way there or back. */
  private away = false;
  private hunts = false;
  private frames = 0;
  // reused every frame
  private readonly crowd: Pose[] = [];

  constructor(private readonly ctx: RoundCtx) {
    const { boss, bossKind, kit, arena, side } = ctx;
    this.lead = new Hunter(boss, 0, arena.stage.x, arena.stage.y);
    this.leap = new Leap(boss);
    this.copies = new BossCopies(() => kit, bossKind, STAGE_BOSS_HEIGHT[bossKind] * COPY_SCALE * (side === 'phone' ? PHONE_SCALE : 1));
    this.copies.prepare();
  }

  /** Where the boss is now. */
  get at(): { readonly x: number; readonly y: number } {
    return this.lead;
  }

  /** It is off its stage. */
  get hunting(): boolean {
    return this.away;
  }

  /** `alarm`: the last seconds are on, a boss back on its stage rings. */
  frame(f: RoundFrame, alarm: boolean): void {
    const { crowd } = this;
    this.frames++;
    crowd.length = 0;
    for (const pose of f.poses.values()) crowd.push(pose);
    let led = false;
    for (const [id, pose] of f.poses) {
      if ((pose.flags & 3) !== KIND_NPC) continue;
      const prey = nearestPrey(pose.x, pose.y, crowd);
      if (!led) {
        led = true;
        this.hunt(pose, prey, f);
      } else this.other(id, pose, prey, f);
    }
    for (const [id, g] of this.others) if (g.seen !== this.frames) this.send(id, g, f.at);
    this.shrink(f.at);
    if (!led && this.away) this.comeHome(f.at, alarm);
  }

  /** The boss where the room's first hunter is: it leaps there from its stage, then runs. */
  private hunt(pose: Pose, prey: number | null, f: RoundFrame): void {
    const { lead, leap, ctx } = this;
    const { stage } = ctx.arena;
    if (!this.hunts) {
      const up = this.away ? 0 : (stage.z ?? 0);
      this.hunts = this.away = true;
      ctx.boss.setPhase('chase');
      ctx.cue('roar');
      leap.take(lead.x, lead.y, up, f.at);
    }
    if (leap.flying) {
      if (!leap.frame(pose.x, pose.y, 0, f.at)) return;
      lead.x = pose.x;
      lead.y = pose.y;
      landing(ctx, pose.x, pose.y, FEET.floor);
    }
    lead.frame(pose.x, pose.y, f.dt, prey);
  }

  private other(id: number, pose: Pose, prey: number | null, f: RoundFrame): void {
    const g = this.others.get(id) ?? this.join(id, pose, f.at);
    if (!g) return;
    g.seen = this.frames;
    if (!g.grown) {
      const age = (f.at - g.since) / GROW_S;
      g.grown = age >= 1;
      g.hunter.model.setBody({ scale: smooth(age) });
    }
    g.hunter.frame(pose.x, pose.y, f.dt, prey);
  }

  /** null: its model is not loaded yet, the hunter waits a frame or two. */
  private join(id: number, { x, y }: Pose, at: number): Grown | null {
    const model = this.copies.make();
    if (!model) return null;
    model.setBody({ scale: 0 });
    model.setPhase('chase');
    this.puff(x, y);
    // each copy runs its own way: the stomp, the leaps, the stomp…
    const g = { hunter: new Hunter(model, 1 + (this.others.size % 2), x, y), since: at, grown: false, seen: this.frames };
    this.others.set(id, g);
    return g;
  }

  /** The room has it no more: it goes in a puff of dust. */
  private send(id: number, g: Grown, at: number): void {
    this.others.delete(id);
    g.since = at;
    this.going.push(g);
    this.puff(g.hunter.x, g.hunter.y);
  }

  private shrink(at: number): void {
    for (let i = this.going.length - 1; i >= 0; i--) {
      const { hunter, since } = this.going[i];
      const left = 1 - smooth((at - since) / GROW_S);
      if (left > 0) hunter.model.setBody({ scale: left });
      else {
        hunter.model.dispose();
        this.going.splice(i, 1);
      }
    }
  }

  private puff(x: number, y: number): void {
    this.ctx.kit.burst('dust', { x, y, z: 30 }, PUFF, { ring: 20, speed: 130, up: 90, size: 1.8 });
  }

  /** Back on the stage in one leap. */
  private comeHome(at: number, alarm: boolean): void {
    const { lead, leap, ctx } = this;
    const { stage } = ctx.arena;
    if (this.hunts) {
      this.hunts = false;
      ctx.boss.setPhase('chase');
      leap.take(lead.x, lead.y, 0, at);
    }
    if (!leap.frame(stage.x, stage.y, stage.z ?? 0, at)) return;
    this.settle();
    landing(ctx, stage.x, stage.y, FEET.stage);
    ctx.boss.setPhase(alarm ? 'warn' : 'idle');
  }

  /** The boss stands on its stage. */
  private settle(): void {
    const { arena, boss } = this.ctx;
    this.leap.stop();
    this.away = this.hunts = false;
    this.lead.x = arena.stage.x;
    this.lead.y = arena.stage.y;
    boss.setPosition(arena.stage.x, arena.stage.y);
    boss.setFacing(0);
  }

  /** The boss on its stage, nobody else, at once. */
  home(): void {
    this.clear();
    if (this.away) this.settle();
  }

  /** It caught a character: the hunter next to it deals its blow (the character flies off: the room says so). */
  caught(id: number): void {
    const a = this.ctx.actors.get(id);
    const hunters: Hunter[] = [...this.others.values()].map((g) => g.hunter);
    if (this.hunts) hunters.push(this.lead);
    (a ? nearestHunter(a.x, a.y, hunters) : this.lead)?.caught();
  }

  dispose(): void {
    this.clear();
  }

  private clear(): void {
    for (const g of [...this.others.values(), ...this.going]) g.hunter.model.dispose();
    this.others.clear();
    this.going.length = 0;
  }
}
