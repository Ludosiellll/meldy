import { describe, expect, it } from 'vitest';
import { train } from '../../../../../lib/live/move';

/** As the room decides it (backend/live_move_rounds.py `reaches`): half a gap worse than the nearest is still good. */
function roomTakes(x: number, i: number, n: number, t: number): boolean {
  const off = (w: number) => Math.abs(x - train.wagonX(w, n, t + train.THROW_MS));
  return off(i) <= off(train.aim(x, n, t)) + train.wagonGap(n) / 2;
}

describe('the letter on the button', () => {
  it('is the wagon that takes the ball: 1,000 presses of a runner, 40 to 250 ms on their way to the room', () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 1000; i++) {
      const n = 2 + Math.floor(random() * 5);
      const x = 40 + random() * 1520;
      const t = random() * 14_700;
      const letter = train.aim(x, n, t);
      // the runner goes on at full speed meanwhile
      const late = 40 + random() * 210;
      const ran = Math.max(40, Math.min(1560, x + (random() < 0.5 ? -1 : 1) * 260 * (late / 1000)));
      expect(roomTakes(ran, letter, n, t + late)).toBe(true);
    }
  });
});
