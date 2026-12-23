import { describe, expect, it } from 'vitest';
import { newDraw } from '../../actors';
import { joy, type Joy } from './joy';

/** Heights and poses of a cheer of 1.6 s, 60 frames a second. */
function cheer(who: Joy, calm = false) {
  const frames = Array.from({ length: 120 }, (_, i) => {
    const out = newDraw();
    const on = joy(who, i / 60, 1.6, calm, out);
    return { on, z: out.z, pose: out.pose };
  });
  return { frames, top: Math.max(...frames.map((f) => f.z)) };
}

describe('the right ones', () => {
  it('hop at their own pace and stand on the ground when it is over', () => {
    const [a, b] = [cheer({ seed: 0.1, fastest: false }), cheer({ seed: 0.6, fastest: false })];
    expect(a.top).toBeCloseTo(20, 0);
    expect(a.frames.map((f) => f.z)).not.toEqual(b.frames.map((f) => f.z));
    for (const { frames } of [a, b]) {
      const last = frames.filter((f) => f.on).pop()!;
      expect(last.z).toBeLessThan(6);
      expect(frames[frames.length - 1].on).toBe(false);
    }
  });

  it('the fastest twice as high', () => {
    expect(cheer({ seed: 0.9, fastest: true }).top).toBeCloseTo(42, 0);
  });

  it('every third jeers, and with less motion nobody leaves the ground', () => {
    expect(cheer({ seed: 0.9, fastest: false }).frames[10].pose).toBe('taunt');
    expect(cheer({ seed: 0.1, fastest: false }, true).top).toBe(0);
  });
});
