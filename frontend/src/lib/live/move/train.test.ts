import { describe, expect, it } from 'vitest';
import shared from '../../../../../contracts/live/train_cases.json';
import { aim, swing, wagonGap, wagonX } from './train';

// The train as backend/live_move_rounds.py counts the throws with (contracts/live/train_cases.json, test_live_snow.py).
describe('«Снежки»: the train', () => {
  it('is where the room has it', () => {
    for (const { n, t, x } of shared.wagons) x.forEach((at, i) => expect(wagonX(i, n, t)).toBeCloseTo(at, 3));
  });

  it('puts the letter of the wagon the room counts on the button', () => {
    for (const { n, x, t, option } of shared.aim) expect(aim(x, n, t)).toBe(option);
  });

  it('keeps every wagon in front of the yard', () => {
    for (let n = 2; n <= 6; n++) {
      expect(800 - swing(n) - ((n - 1) / 2) * wagonGap(n)).toBeGreaterThanOrEqual(40);
    }
  });
});
