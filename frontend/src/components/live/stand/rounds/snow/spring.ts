/** Longest step it is counted in, and a frame after which the swing is over anyway, seconds. */
const STEP = 1 / 90;
const STALE_S = 0.25;

/** A thing that is knocked and swings back to 0: a wagon on its wheels, the boss under snowballs. */
export class Spring {
  at = 0;
  private speed = 0;

  constructor(
    private readonly stiffness: number,
    private readonly damping: number,
  ) {}

  kick(speed: number): void {
    this.speed += speed;
  }

  step(dt: number): number {
    if (dt > STALE_S) this.reset();
    for (let left = dt; this.moving && left > 1e-6; left -= STEP) {
      const h = Math.min(STEP, left);
      this.speed -= (this.stiffness * this.at + this.damping * this.speed) * h;
      this.at += this.speed * h;
    }
    return this.at;
  }

  reset(): void {
    this.at = this.speed = 0;
  }

  private get moving(): boolean {
    if (Math.abs(this.at) > 1e-4 || Math.abs(this.speed) > 1e-3) return true;
    this.reset();
    return false;
  }
}
