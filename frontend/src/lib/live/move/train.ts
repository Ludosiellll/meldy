/**
 * «Снежки» as numbers: where the wagons are and which of them a snowball reaches — the same formulas the room counts
 * the throws with (backend/live_move_rounds.py), so the letter on the button is the answer that counts. Times are ms
 * after the round opened (`serverNow() - state.opens`). Checked by both sides against contracts/live/train_cases.json
 * (train.test.ts, test_live_snow.py); the rules are in docs/live/MODE_SNOW.md.
 */

/** The train there and back. */
export const PERIOD_MS = 7000;
/** From the press to the wagon. */
export const THROW_MS = 900;
/** Between two throws of one player. */
export const COOL_MS = 1000;
/** The ring of a boss's snowball: who stands inside when it lands is under the snow for BURY_MS. */
export const LOB_R = 110;
export const BURY_MS = 1200;

/** Between the middles of two wagons. */
export function wagonGap(n: number): number {
  return Math.min(300, 1200 / n);
}

/** How far the train goes to each side. */
export function swing(n: number): number {
  return n <= 3 ? 150 : 75;
}

/** The middle of wagon `i` of `n`. */
export function wagonX(i: number, n: number, t: number): number {
  return 800 + swing(n) * Math.sin((2 * Math.PI * t) / PERIOD_MS) + (i - (n - 1) / 2) * wagonGap(n);
}

/** The option a snowball thrown now from `x` lands in: the wagon nearest when it lands. */
export function aim(x: number, n: number, t: number): number {
  let best = 0;
  for (let i = 1; i < n; i++) {
    if (Math.abs(x - wagonX(i, n, t + THROW_MS)) < Math.abs(x - wagonX(best, n, t + THROW_MS))) best = i;
  }
  return best;
}
