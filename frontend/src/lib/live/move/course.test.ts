import { describe, expect, it } from 'vitest';
import shared from '../../../../../contracts/live/track_cases.json';
import { BALL_R, ballPlan, ballY, BAR_HALF, BAR_R, barAngle, barsDown, course, GATE_Y, POST_R, type Bar } from './course';

// The course as backend/live_move_rounds.py lays it (contracts/live/track_cases.json, checked by test_live_track.py).
describe('«Полоса препятствий»: the course', () => {
  it('has the room’s posts, pens, height, start line and clean run, for every time and number of options', () => {
    expect(shared.courses).toHaveLength(20);
    for (const { time_s, n, map, bars, land } of shared.courses) {
      const c = course(time_s, n);
      expect([c.h, c.land]).toEqual([map.h, land]);
      expect(c.bars.map((b) => [b.x, b.y, b.speed, b.start])).toEqual(bars);
      expect(c.pens.map((p) => [p.x, p.y, p.w, p.h])).toEqual(map.zones.map((z) => z.rect));
      expect(map.solids.filter((s) => 'circle' in s)).toEqual(bars.map(([x, y]) => ({ circle: [x, y, POST_R] })));
      expect(map.spawns).toEqual([[600, c.startY]]);
      expect(c.cleanMs).toBe(shared.clean_ms[String(time_s) as keyof typeof shared.clean_ms]);
    }
  });

  it('turns the bars as the room does', () => {
    for (const { bar, t, angle } of shared.bars) {
      const [x, y, speed, start] = bar;
      expect(barAngle({ x, y, speed, start }, t)).toBeCloseTo(angle, 3);
    }
  });

  it('throws the room’s balls from the seed', () => {
    for (const { time_s, seed, balls } of shared.balls) {
      expect(ballPlan(course(time_s, 4), seed).map((b) => [b.leftMs, b.x])).toEqual(balls);
    }
  });

  it('draws a bar or a ball where the room says it hit, and nothing where it did not', () => {
    const onArm = (b: Bar, x: number, y: number, t: number) => {
      const a = barAngle(b, t);
      const dx = x - b.x;
      const dy = y - b.y;
      return Math.hypot(dx, dy) <= BAR_R + 12 && Math.abs(dy * Math.cos(a) - dx * Math.sin(a)) < BAR_HALF;
    };
    const seen = { bar: 0, ball: 0, none: 0 };
    for (const { time_s, seed, x, y, t, hit } of shared.hits) {
      const c = course(time_s, 4);
      const bar = barsDown(c, t) && c.bars.some((b) => onArm(b, x, y, t));
      const ball = ballPlan(c, seed).some((b) => {
        const by = ballY(c, b, t);
        return by !== null && Math.hypot(x - b.x, y - by) < BALL_R + 6;
      });
      expect([bar || ball, bar ? 'bar' : ball ? 'ball' : null]).toEqual([hit !== null, hit ? hit[2] : null]);
      seen[bar ? 'bar' : ball ? 'ball' : 'none'] += 1;
    }
    expect(Math.min(seen.bar, seen.ball, seen.none)).toBeGreaterThan(3);
  });

  it('knows a ball only while it rolls', () => {
    const c = course(15, 4);
    const [first] = ballPlan(c, 1);
    expect(ballY(c, first, first.leftMs + 699)).toBeNull();
    expect(ballY(c, first, first.leftMs + 700)).toBe(GATE_Y + c.land);
    expect(ballY(c, first, first.leftMs + 700 + 1000)).toBe(GATE_Y + c.land + 180);
    expect(ballY(c, first, 60_000)).toBeNull();
  });
});
