import { describe, expect, it } from 'vitest';
import { train } from '../../../../../lib/live/move';
import { newRolling, rolling } from './rolling';
import { ARRIVE_MS, STOP_BEFORE_MS } from './times';

const LENGTH = 15_000;
const at = (t: number, over: { n?: number; arrives?: boolean; calm?: boolean } = {}) => {
  const { n = 4, arrives = true, calm = false } = over;
  const out = newRolling();
  rolling(n, t, LENGTH, arrives, calm, out);
  return out;
};

describe('the train as it is drawn', () => {
  it('is within a hand of where the room counts the throws with it', () => {
    for (const n of [2, 3, 4, 5, 6]) {
      for (let t = 0; t <= LENGTH; t += 37) {
        const { xs } = at(t, { n });
        // the couplings have play: the last wagon follows the first by less than a third of a second
        xs.forEach((x, i) => expect(Math.abs(x - train.wagonX(i, n, t))).toBeLessThan(34));
        at(t, { n, calm: true }).xs.forEach((x, i) => expect(x).toBeCloseTo(train.wagonX(i, n, t), 6));
      }
    }
  });

  it('never jumps: in from the right, to and fro, a jolt at zero, and it stands', () => {
    let before = at(-STOP_BEFORE_MS - ARRIVE_MS);
    expect(before.xs[0]).toBeGreaterThan(1500);
    for (let t = -STOP_BEFORE_MS - ARRIVE_MS + 10; t < LENGTH + 2500; t += 10) {
      const now = at(t);
      now.xs.forEach((x, i) => expect(Math.abs(x - before.xs[i])).toBeLessThan(18));
      // nobody drives through the wagon before it
      for (let i = 1; i < 4; i++) expect(now.xs[i] - now.xs[i - 1]).toBeGreaterThan(230);
      before = now;
    }
    before.xs.forEach((x, i) => expect(x).toBeCloseTo(train.wagonX(i, 4, LENGTH), 0));
  });

  it('stands before the opening when its arrival was not seen', () => {
    expect(at(-3000, { arrives: false }).xs).toEqual(at(-100, { arrives: false }).xs);
  });
});
