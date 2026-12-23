/**
 * The hunters of «Убеги от Дедлайна» (docs/live/MODE_RUN.md): the boss leaves its stage and runs where the room's
 * first hunter is, a smaller copy of it where each other one is. When the room takes them off the floor (two seconds
 * before zero) the copies go and the boss runs back to its stage: the stomp is from there. How a hunter runs, lunges
 * and strikes: hunt.ts.
 */
import { STAGE_BOSS_HEIGHT } from '../../../../../lib/live/three';
import { KIND_NPC } from '../../../../../lib/live/move';
import { BossCopies } from '../../bossCopies';
import { Hunter, nearestHunter, nearestPrey } from '../../hunt';
import type { RoundCtx, RoundFrame } from '../types';

/** The other hunters are this much of the boss's height. */
const COPY_SCALE = 0.62;
/** And on a phone, where they stand between its camera and its hero, this much of that. */
const PHONE_SCALE = 0.8;
/** The boss runs back to its stage this fast, map units a second. */
const HOME_SPEED = 700;

export class Pack {
  /** The boss as the first hunter. */
  private readonly lead: Hunter;
  private readonly copies: BossCopies;
  /** The other hunters by entity id. */
  private readonly others = new Map<number, Hunter>();
  private away = false;

  constructor(private readonly ctx: RoundCtx) {
    const { boss, bossKind, kit, side } = ctx;
    this.lead = new Hunter(boss, 0, ctx.arena.stage.x, ctx.arena.stage.y);
    this.copies = new BossCopies(() => kit, bossKind, STAGE_BOSS_HEIGHT[bossKind] * COPY_SCALE * (side === 'phone' ? PHONE_SCALE : 1));
    this.copies.prepare();
  }

  /** `alarm`: the last seconds are on, a boss back on its stage rings. */
  frame(f: RoundFrame, alarm: boolean): void {
    const everyone = [...f.poses.values()];
    const seen = new Set<number>();
    let led = false;
    for (const [id, pose] of f.poses) {
      if ((pose.flags & 3) !== KIND_NPC) continue;
      const prey = nearestPrey(pose.x, pose.y, everyone);
      if (!led) {
        led = true;
        if (!this.away) {
          this.away = true;
          this.ctx.cue('roar');
        }
        this.lead.frame(pose.x, pose.y, f.dt, prey);
        continue;
      }
      seen.add(id);
      (this.others.get(id) ?? this.join(id, pose.x, pose.y))?.frame(pose.x, pose.y, f.dt, prey);
    }
    for (const [id, h] of this.others) if (!seen.has(id)) this.drop(id, h);
    if (!led && this.away) this.run(f.dt, alarm);
  }

  /** null: its model is not loaded yet, the hunter waits a frame or two. */
  private join(id: number, x: number, y: number): Hunter | null {
    const model = this.copies.make();
    if (!model) return null;
    model.setPhase('chase');
    // each copy runs its own way: the stomp, the leaps, the stomp…
    const h = new Hunter(model, 1 + (this.others.size % 2), x, y);
    this.others.set(id, h);
    return h;
  }

  private drop(id: number, h: Hunter): void {
    h.model.dispose();
    this.others.delete(id);
  }

  /** Back to the stage at a run. */
  private run(dt: number, alarm: boolean): void {
    const { stage } = this.ctx.arena;
    const { lead } = this;
    const dx = stage.x - lead.x;
    const dy = stage.y - lead.y;
    const d = Math.hypot(dx, dy);
    const step = HOME_SPEED * Math.max(dt, 0);
    if (d > step && d >= 1) {
      lead.frame(lead.x + (dx / d) * step, lead.y + (dy / d) * step, dt, null);
      return;
    }
    this.home();
    this.ctx.boss.setPhase(alarm ? 'warn' : 'idle');
  }

  /** The boss on its stage, nobody else. */
  home(): void {
    for (const [id, h] of this.others) this.drop(id, h);
    if (!this.away) return;
    const { arena, boss } = this.ctx;
    this.away = false;
    this.lead.x = arena.stage.x;
    this.lead.y = arena.stage.y;
    boss.setPosition(arena.stage.x, arena.stage.y);
    boss.setFacing(0);
  }

  /** It caught a character: the hunter next to it deals its blow, the character is thrown (the room moves it). */
  caught(id: number): void {
    this.ctx.cue('hit');
    const a = this.ctx.actors.get(id);
    const hunters = this.away ? [this.lead, ...this.others.values()] : this.others.values();
    (a ? nearestHunter(a.x, a.y, hunters) : this.lead)?.caught();
    a?.player.setPose('hit');
  }

  dispose(): void {
    for (const [id, h] of this.others) this.drop(id, h);
  }
}
