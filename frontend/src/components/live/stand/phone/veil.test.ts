import { describe, expect, it } from 'vitest';
import { veil, veilStep } from './veil';

describe('veil', () => {
  it('thins out only whoever stands in front of the own hero, close by', () => {
    expect(veil(0, 40)).toBeCloseTo(0.2);
    expect(veil(20, 25)).toBeCloseTo(0.2);
    for (const [dx, dy] of [[0, -20], [0, 0], [60, 30], [-60, 30], [0, 120]]) expect(veil(dx, dy)).toBe(1);
  });

  it('has no jump anywhere a character can walk', () => {
    for (let dy = -10; dy < 110; dy += 1) {
      for (let dx = -60; dx < 60; dx += 1) {
        expect(Math.abs(veil(dx, dy) - veil(dx + 1, dy))).toBeLessThan(0.12);
        expect(Math.abs(veil(dx, dy) - veil(dx, dy + 1))).toBeLessThan(0.12);
      }
    }
  });

  it('comes and goes in about a third of a second, and arrives', () => {
    let solid = 1;
    for (let i = 0; i < 20; i++) solid = veilStep(solid, 0.2, 1 / 60);
    expect(solid).toBeLessThan(0.26);
    for (let i = 0; i < 60; i++) solid = veilStep(solid, 1, 1 / 60);
    expect(solid).toBe(1);
  });
});
