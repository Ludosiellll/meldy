/** The class's flights: they begin and end where the room has the character, and nothing jumps on the way. */
import { describe, expect, it } from 'vitest';
import { track } from '../../../../../lib/live/move';
import { newDraw } from '../../actors';
import type { ActorDraw } from '../types';
import { bowled, CLOSE_AFTER_S, CLOSE_S, dropDelay, DROP_SPREAD_S, droppedIn, FLIP, flipAngle, HIT_S, knocked, landsAt, letterPop, shaken, skittleLands, thrown, waiting } from './bodies';

const SEEDS = [0, 0.13, 0.37, 0.5, 0.66, 0.81, 0.99];
const draw = (x = 0, y = 0): ActorDraw => ({ ...newDraw(), x, y });

/** The longest step between two frames of a curve. */
function longest(of: (s: number) => ActorDraw, from: number, to: number): number {
  let most = 0;
  for (let s = from; s < to; s += 1 / 60) {
    const a = of(s);
    const b = of(s + 1 / 60);
    most = Math.max(most, Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z));
  }
  return most;
}

describe('a hit', () => {
  const at = (s: number, calm = false) => {
    const out = draw();
    return { over: !knocked(s, 1, calm, out), out };
  };

  it('is in the air while the room pushes, lies until the room lets it go, and ends on its feet', () => {
    expect(at(0.2).out.z).toBeGreaterThan(40);
    expect(at(track.PUSH_MS / 1000 + 0.01).out.pose).toBe('lie');
    expect(at(0.65).out).toMatchObject({ pose: 'lie', lean: 0 });
    expect(at(track.HIT_HOLD_MS / 1000).out.pose).not.toBe('lie');
    expect(at(HIT_S).over).toBe(true);
    expect(longest((s) => at(s).out, 0, HIT_S)).toBeLessThan(14);
  });

  it('turns over once, and not at all with less motion', () => {
    expect(at(0.225).out.lean).toBeCloseTo(Math.PI, 0);
    expect(at(0.225, true).out.lean).toBe(0);
  });
});

describe('the start', () => {
  it('everyone is let down, and stands before the last second', () => {
    for (const seed of SEEDS) {
      const out = draw();
      expect(droppedIn(-0.1, out)).toBe(true);
      expect(out.hidden).toBe(true);
      expect(dropDelay(seed)).toBeLessThanOrEqual(DROP_SPREAD_S);
      expect(droppedIn(0.5, draw())).toBe(false);
    }
  });
});

describe('a wrong floor', () => {
  it('is up in a blink, stays, and lies flat again', () => {
    expect(flipAngle(0, false)).toBe(0);
    expect(flipAngle(0.14, false)).toBeCloseTo(FLIP, 1);
    expect(flipAngle(1.5, false)).toBeCloseTo(FLIP, 2);
    expect(flipAngle(CLOSE_AFTER_S + CLOSE_S, false)).toBe(0);
  });

  it('throws everyone from where it stood to where the room has it', () => {
    for (const seed of SEEDS) {
      const from = { x: 200, y: 400, seed };
      const at = (s: number) => {
        const out = draw(260, 1010);
        thrown(from, s, false, out);
        return out;
      };
      expect(at(0)).toMatchObject({ x: 200, y: 400, z: 0 });
      expect(at(landsAt(seed) + 0.4)).toMatchObject({ x: 260, y: 1010, z: 0, pose: 'lie' });
      expect(at(0.7).z).toBeGreaterThan(250);
      // 60 frames a second: under half a metre a frame but for the kick itself
      expect(longest(at, 0.12, landsAt(seed) + 0.4)).toBeLessThan(40);
      expect(landsAt(seed)).toBeLessThan(CLOSE_AFTER_S - 0.3);
    }
  });
});

describe('bowled over', () => {
  it('goes up when the ball is there and comes down beside its place', () => {
    const at = (s: number) => {
      const out = draw(500, 900);
      bowled(s, 0.3, false, out);
      return out;
    };
    expect(at(-0.1)).toMatchObject({ x: 500, y: 900, z: 0 });
    expect(at(0.4).z).toBeGreaterThan(150);
    expect(at(skittleLands + 0.5)).toMatchObject({ pose: 'lie', z: 0 });
    expect(Math.hypot(at(2).x - 500, at(2).y - 900)).toBeLessThan(90);
    expect(longest(at, 0, 1.5)).toBeLessThan(25);
  });
});

describe('the pens', () => {
  it('no two wait in lockstep, and nobody hops with less motion', () => {
    const tops = SEEDS.map((seed) => {
      let first = -1;
      for (let s = 0; s < 3 && first < 0; s += 1 / 60) {
        const out = draw();
        waiting(s, seed, false, out);
        if (out.z > 5) first = s;
      }
      return Math.round(first * 20);
    });
    expect(new Set(tops).size).toBeGreaterThan(4);
    for (let s = 0; s < 3; s += 0.05) {
      const out = draw();
      waiting(s, 0.4, true, out);
      shaken(s, 1, 0.4, true, out);
      expect([out.z, out.roll]).toEqual([0, 0]);
    }
  });

  it('the letter is back at its size', () => {
    expect(letterPop(0.15)).toBeCloseTo(1.3, 1);
    expect(letterPop(1)).toBe(1);
  });
});
