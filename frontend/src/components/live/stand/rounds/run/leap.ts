/** A leap of «Дедлайн» over the floor: off its stage to where it hunts, and back. The same time however far. */
import { smooth } from '../../actors';
import type { RoundCtx } from '../types';

export const LEAP_S = 0.45;
/** How high it goes over the straight line, map units: the farther, the higher. */
const HEIGHT = { least: 70, perUnit: 0.16, most: 170 };
/** It leans into the first half of its flight and back before it lands, radians. */
const LEAN = 0.3;
/** What its landing raises. */
const DUST = 10;
export const LANDING_JOLT = 0.12;

/** The dust and the jolt of a landing of the boss, `r` map units round its feet. */
export function landing({ kit, view }: Pick<RoundCtx, 'kit' | 'view'>, x: number, y: number, r: number): void {
  view.shake(LANDING_JOLT);
  kit.burst('dust', { x, y, z: 8 }, DUST, { ring: r, speed: 220, up: 40, size: 1.5 });
}

export class Leap {
  private from = { x: 0, y: 0, z: 0 };
  private start = -Infinity;
  private on = false;

  constructor(private readonly boss: RoundCtx['boss']) {}

  /** In the air. */
  get flying(): boolean {
    return this.on;
  }

  /** It takes off from x, y, z at kit second `at`. */
  take(x: number, y: number, z: number, at: number): void {
    Object.assign(this.from, { x, y, z });
    this.start = at;
    this.on = true;
  }

  /** On its way to a place, which may be moving itself; true in the frame it lands there. */
  frame(x: number, y: number, z: number, at: number): boolean {
    if (!this.on) return false;
    const { boss, from } = this;
    const k = (at - this.start) / LEAP_S;
    if (k >= 1) {
      this.stop();
      return true;
    }
    const dx = x - from.x;
    const dy = y - from.y;
    const far = Math.hypot(dx, dy);
    const high = Math.min(HEIGHT.most, HEIGHT.least + HEIGHT.perUnit * far);
    if (far > 1) boss.setFacing(Math.atan2(dx, dy));
    boss.setPosition(from.x + dx * k, from.y + dy * k, from.z + (z - from.z) * k + high * 4 * k * (1 - k));
    boss.setBody({ tilt: LEAN * smooth(k / 0.25) * (1 - smooth((k - 0.5) / 0.5)) });
    return false;
  }

  /** Down at once, wherever it was. */
  stop(): void {
    this.on = false;
    this.boss.setBody({ tilt: 0 });
  }
}
