import { describe, expect, it } from 'vitest';
import { Blow } from './blow';

describe('the blow', () => {
  it('waits after zero, and after a result that came late', () => {
    const blow = new Blow();
    expect(blow.when).toBeNull();
    blow.plan(20, 20.25);
    expect(blow.when).toBeCloseTo(20.75);
    blow.plan(20, 21);
    expect(blow.when).toBeCloseTo(21.45);
    blow.clear();
    expect(blow.when).toBeNull();
  });

  it('is told once, and seen by a frame a little later, however slow the frames', () => {
    const blow = new Blow();
    expect(blow.seen).toBe(true);
    blow.plan(20, 20.25);
    expect(blow.frame(20.5)).toBe(false);
    expect(blow.frame(20.8)).toBe(true);
    expect(blow.frame(20.85)).toBe(false);
    expect(blow.seen).toBe(false);
    blow.frame(21.1);
    expect(blow.seen).toBe(true);
    blow.plan(40, 40);
    expect(blow.frame(43)).toBe(true);
    expect(blow.seen).toBe(true);
  });
});
