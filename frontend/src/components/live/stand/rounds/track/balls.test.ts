/** The balls are drawn where the room counts its hits, and come to that place without a jump. */
import { describe, expect, it } from 'vitest';
import { track } from '../../../../../lib/live/move';
import { LANES, newBall, planBall, sweepBall, sweptAt, WALL_Y, WALL_Z } from './balls';

const c = track.course(15, 4);
const plan = track.ballPlan(c, 41);

describe('a ball of the plan', () => {
  it('rolls exactly where the room has it', () => {
    const out = newBall();
    for (const ball of plan) {
      for (let t = ball.leftMs + track.FLY_MS; t < 15_000; t += 50) {
        const y = track.ballY(c, ball, t);
        expect(planBall(c, ball, t, out)).toBe(y !== null);
        if (y !== null) expect([out.x, out.y]).toEqual([ball.x, y]);
      }
    }
  });

  it('waits on the wall over its lane, flies over the letters and comes down on its mark', () => {
    const [ball] = plan;
    const out = newBall();
    expect(planBall(c, ball, ball.leftMs - 1600, out)).toBe(false);
    expect(planBall(c, ball, ball.leftMs - 100, out)).toBe(true);
    expect([out.x, out.y, out.z, out.scale]).toEqual([ball.x, WALL_Y, WALL_Z, 1]);
    // the letters' upper edge is 250 up at y 264
    for (let t = 0; t < track.FLY_MS; t += 10) {
      planBall(c, ball, ball.leftMs + t, out);
      expect(Math.hypot(out.y - 264, out.z + track.BALL_R - 250)).toBeGreaterThan(70);
    }
    planBall(c, ball, ball.leftMs + track.FLY_MS - 1, out);
    expect(out.y).toBeCloseTo(track.GATE_Y + c.land, -1);
    expect(out.z).toBeLessThan(3);
  });

  it('never jumps from one frame to the next', () => {
    const [ball] = plan;
    const a = newBall();
    const b = newBall();
    for (let t = ball.leftMs - 1100; t < ball.leftMs + 4000; t += 16) {
      planBall(c, ball, t, a);
      planBall(c, ball, t + 16, b);
      expect(Math.hypot(b.y - a.y, b.z - a.z)).toBeLessThan(65);
    }
  });
});

describe('the balls of the blow', () => {
  it('reach a character of their lane when it is told', () => {
    const out = newBall();
    for (const [x, y] of [[130, 700], [560, 1100], [910, 1800]]) {
      const s = sweptAt(x, y);
      const lane = LANES.reduce((best, at, i) => (Math.abs(at - x) < Math.abs(LANES[best] - x) ? i : best), 0);
      expect(sweepBall(lane, s * 1000 + 1, c.h, out)).toBe(true);
      expect(Math.abs(out.y - y)).toBeLessThan(track.BALL_R * 1.4);
    }
  });

  it('leave the track', () => {
    expect(LANES.some((_, lane) => sweepBall(lane, 4000, c.h, newBall()))).toBe(false);
  });
});
