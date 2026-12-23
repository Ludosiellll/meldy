/**
 * The blow of a round whose answers are not the floor (docs/live/MODE_TRACK.md, MODE_SNOW.md): at zero everything holds
 * its breath, and the result is played at one moment after it, the same for the picture, the board and the pills. Kit
 * seconds.
 */

/** The blow comes this long after zero, and this long after the room's result if that was late. */
const AFTER_ZERO_S = 0.75;
const AFTER_RESULT_S = 0.45;
/** What it did is seen once a frame this much later was drawn: the return of everyone waits for it. */
const SEEN_S = 0.3;

export class Blow {
  /** Infinity: none is planned. */
  private at = Infinity;
  private drawn = Infinity;

  /** The result is here at `now`; `zero`: when the question closed. */
  plan(zero: number, now: number): void {
    this.at = Math.max(zero + AFTER_ZERO_S, now + AFTER_RESULT_S);
    this.drawn = -Infinity;
  }

  clear(): void {
    this.at = this.drawn = Infinity;
  }

  /** A frame drawn at `at`: true in the first one that shows the blow. */
  frame(at: number): boolean {
    const first = at >= this.at && this.drawn < this.at;
    this.drawn = Math.max(this.drawn, at);
    return first;
  }

  /** null: none is planned. */
  get when(): number | null {
    return Number.isFinite(this.at) ? this.at : null;
  }

  /** Frames have shown what it did, or there was nothing to show. */
  get seen(): boolean {
    return this.at === Infinity || this.drawn >= this.at + SEEN_S;
  }
}
