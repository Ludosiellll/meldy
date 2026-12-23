import { describe, expect, it } from 'vitest';
import { yardGround } from './yardGround';
import { MOUND, TRACK_Y, WALL_Y } from './yardPlan';

describe('the ground of the yard', () => {
  const g = yardGround({ width: 1600, wallY: WALL_Y, trackY: TRACK_Y, mound: MOUND, lamps: [{ x: 20, y: 430 }] });
  const p = g.attributes.position;
  const corner = (i: number) => (g.index ? g.index.getX(i) : i);
  const corners = g.index?.count ?? p.count;

  it('has no triangle so long that it runs from the horizon to behind the camera: it was drawn without its fog', () => {
    let longest = 0;
    for (let i = 0; i < corners; i += 3) {
      for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
        const [m, n] = [corner(i + a), corner(i + b)];
        longest = Math.max(longest, Math.hypot(p.getX(m) - p.getX(n), p.getY(m) - p.getY(n), p.getZ(m) - p.getZ(n)));
      }
    }
    expect(longest).toBeLessThan(100);
  });

  it('stays light: at most 4,000 triangles', () => {
    expect(corners / 3).toBeLessThanOrEqual(4000);
  });

  it('is flat where the class walks and where the train rolls', () => {
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      if (x > 0 && x < 32 && z > WALL_Y / 50 && z < 20) expect(Math.abs(y)).toBeLessThan(0.1);
    }
  });
});
