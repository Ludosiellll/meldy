/**
 * The class's throws. The room says only that somebody threw and into which wagon (F_THROW and the zone); the ball
 * itself is drawn here: out of the hand at the end of the swing, into the wagon where the train will be when it lands.
 */
import { F_THROW, ZONE_SHIFT, train } from '../../../../../lib/live/move';
import { TRACK_Y, TUB_Z } from '../../../../../lib/live/three/worlds/yardPlan';
import type { ActorDraw, ActorView, RoundCtx } from '../types';
import type { Air, Ball } from './air';
import { mix, share } from './ease';

/** The snapshots are drawn this much later than they were made: the ball has been on its way for so long, seconds. */
const HEARD_S = 0.1;
/** From the start of the clip to the open hand (`throw` in pose.ts), and how long the arms are taken for it. */
const RELEASE_S = 0.17;
const SWING_S = 0.5;
/** A ball thrown at the last moment is in its wagon before the blow. */
const LAST_LANDING_S = 0.6;
const ARC = 170;
const SIZE = 1.25;
/** The right hand from behind the hip to over the head, map units from the body's middle: ahead of it, beside it, up. */
const HAND = { ahead: [-16, 22], beside: [27, 14], z: [44, 106] } as const;
/** Balls come down this far to either side of a wagon's middle. */
const WIDE = 60;

interface Thrower {
  flags: number;
  /** The last throw: kit second, and where it goes along the rails. */
  at: number;
  x: number;
  /** The wagon its snow lies in, -1: none; and how many of its balls are still in the air. */
  lies: number;
  flying: number;
}

export class Throws {
  private readonly all = new Map<number, Thrower>();
  private readonly counted: number[] = [];

  constructor(
    private readonly ctx: RoundCtx,
    private readonly air: Air,
    /** The middle of a wagon at a room ms. */
    private readonly wagonAt: (i: number, ms: number) => number,
    private readonly landed: (wagon: number, side: number, where: Ball['to']) => void,
  ) {}

  clear(): void {
    this.all.clear();
  }

  private of(id: number): Thrower {
    let w = this.all.get(id);
    if (!w) this.all.set(id, (w = { flags: 0, at: -Infinity, x: 0, lies: -1, flying: 0 }));
    return w;
  }

  /** A character as the room has it in this frame. `closes`: the round's end, room ms. */
  see(a: ActorView, flags: number, at: number, t: number, closes: number): void {
    const known = this.all.has(a.id);
    const w = this.of(a.id);
    const wagon = (flags >> ZONE_SHIFT) - 1;
    const threw = (flags & F_THROW) !== 0 && (w.flags & F_THROW) === 0;
    w.flags = flags;
    // the phone's own throw is in the air since its press
    const own = a.id === this.ctx.you && at - w.at < 0.8;
    if (known && threw && wagon >= 0 && !own) this.begin(a, w, wagon, at, t, closes, HEARD_S);
    // seen for the first time, or its answer went (a burial, a new round): what the room says is what lies there
    else if (w.flying === 0) w.lies = wagon;
  }

  /** The phone's own throw, at the press. */
  press(a: ActorView, wagon: number, at: number, t: number, closes: number): void {
    this.begin(a, this.of(a.id), wagon, at, t, closes, 0);
  }

  private begin(a: ActorView, w: Thrower, wagon: number, at: number, t: number, closes: number, late: number): void {
    const last = at + (closes - t) / 1000 + LAST_LANDING_S;
    const land = Math.max(at + RELEASE_S + 0.2, Math.min(at + train.THROW_MS / 1000 - late, last));
    const side = a.seed * 2 - 1;
    const to = { x: this.wagonAt(wagon, t + (land - at) * 1000) + side * WIDE, y: TRACK_Y, z: TUB_Z };
    const turn = Math.atan2(to.x - a.x, to.y - a.y);
    w.at = at;
    w.x = to.x;
    w.flying++;
    this.ctx.cue('throw', a.id % 3);
    this.air.launch({
      from: { x: a.x, y: a.y, z: HAND.z[0] },
      to,
      taken: at,
      // the thrower runs on meanwhile: the ball goes with it
      hand: (k, out) => {
        const ahead = mix(HAND.ahead[0], HAND.ahead[1], k * k);
        const beside = mix(HAND.beside[0], HAND.beside[1], k);
        out.x = a.x + Math.sin(turn) * ahead - Math.cos(turn) * beside;
        out.y = a.y + Math.cos(turn) * ahead + Math.sin(turn) * beside;
        out.z = mix(HAND.z[0], HAND.z[1], share(k * 1.3));
      },
      start: at + RELEASE_S,
      land,
      arc: ARC,
      size: SIZE,
      landed: () => {
        w.flying--;
        w.lies = wagon;
        this.landed(wagon, side >= 0 ? -1 : 1, to);
      },
    });
  }

  /** How many snowballs lie in each of `n` wagons: one for each answer that has landed. */
  counts(n: number): readonly number[] {
    const { counted } = this;
    counted.length = n;
    counted.fill(0);
    for (const id of this.ctx.actors.keys()) {
      const lies = this.all.get(id)?.lies ?? -1;
      if (lies >= 0 && lies < n) counted[lies]++;
    }
    return counted;
  }

  /** The arms of a throw over whatever the legs do; the body turns to the wagon, half way while it runs. */
  draw(a: ActorView, at: number, out: ActorDraw): boolean {
    const w = this.all.get(a.id);
    if (!w || at - w.at >= SWING_S || at < w.at) return false;
    out.upper = 'throw';
    const to = Math.atan2(w.x - a.x, TRACK_Y - a.y);
    if (out.pose === 'idle') out.facing = to;
    else if (out.facing !== null) out.facing = halfway(out.facing, to);
    return true;
  }
}

function halfway(a: number, b: number): number {
  let d = b - a;
  d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
  return a + d / 2;
}
