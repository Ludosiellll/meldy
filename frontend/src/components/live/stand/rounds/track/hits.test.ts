/** Which bar or ball it was: by the room's own rule for a hit (backend/live_move_rounds.py, strike). */
import { describe, expect, it } from 'vitest';
import { track } from '../../../../../lib/live/move';
import { barDistance, whatHit } from './hits';

const c = track.course(15, 4);
const balls = track.ballPlan(c, 41);

describe('what hit', () => {
  it('a character on a bar’s arm was hit by that bar', () => {
    c.bars.forEach((bar, index) => {
      const a = track.barAngle(bar, 5000);
      const at = { x: bar.x + 120 * Math.cos(a), y: bar.y + 120 * Math.sin(a) };
      expect(barDistance(bar, 5000, at.x, at.y)).toBeCloseTo(0);
      expect(whatHit(c, [], 5000, at.x, at.y)).toEqual({ by: 'bar', index });
      // the other arm too
      expect(whatHit(c, [], 5000, 2 * bar.x - at.x, 2 * bar.y - at.y)).toEqual({ by: 'bar', index });
    });
  });

  it('a character at a ball was hit by the ball', () => {
    const t = balls[0].leftMs + track.FLY_MS + 400;
    const y = track.ballY(c, balls[0], t)!;
    expect(whatHit(c, balls, t, balls[0].x + 60, y - 50)).toEqual({ by: 'ball', index: 0 });
  });

  it('nothing near: nothing', () => {
    expect(whatHit(c, balls, 100, 600, 1700)).toBeNull();
    // the arms are in
    const bar = c.bars[0];
    expect(whatHit(c, [], 14_000, bar.x + 20, bar.y)).toBeNull();
  });
});
