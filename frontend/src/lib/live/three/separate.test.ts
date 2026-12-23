import { describe, expect, it } from 'vitest';
import { rng } from './arenaPlan';
import { ABSENT, EDGE, FIXED, NEAR, PUSH, ROOMY, separate, Separation, STANDS, type Rect, type Standing } from './separate';

/** The room's four zones (docs/live/MODE_STAND.md §3). */
const ZONES: Rect[] = [[80, 220, 600, 240], [920, 220, 600, 240], [80, 580, 600, 240], [920, 580, 600, 240]];

function crowd(list: { x: number; y: number; role?: number }[]): Standing {
  const s: Standing = {
    x: Float64Array.from(list, (p) => p.x),
    y: Float64Array.from(list, (p) => p.y),
    zone: Int16Array.from(list, (p) => zoneOf(p.x, p.y)),
    role: Uint8Array.from(list, (p) => p.role ?? STANDS),
    dx: new Float64Array(list.length),
    dy: new Float64Array(list.length),
  };
  return s;
}

/** The room's own rule: a player is in the zone that holds the middle of its feet. */
function zoneOf(x: number, y: number): number {
  return ZONES.findIndex(([zx, zy, w, h]) => x >= zx && x < zx + w && y >= zy && y < zy + h);
}

function nearest(s: Standing, drawn: boolean): number {
  let least = Infinity;
  for (let i = 0; i < s.x.length; i++) {
    for (let j = i + 1; j < s.x.length; j++) {
      const at = (k: number) => [s.x[k] + (drawn ? s.dx[k] : 0), s.y[k] + (drawn ? s.dy[k] : 0)];
      const [a, b] = [at(i), at(j)];
      least = Math.min(least, Math.hypot(a[0] - b[0], a[1] - b[1]));
    }
  }
  return least;
}

describe('separate', () => {
  it('never draws anybody over the edge of a zone, or further than allowed: 1,000 random crowds', () => {
    const r = rng(20261223);
    for (let round = 0; round < 1000; round++) {
      const n = 2 + Math.floor(r() * 39);
      // heaps about a few points, some of them on the very edges
      const heaps = Array.from({ length: 1 + Math.floor(r() * 4) }, () => {
        const [zx, zy, w, h] = ZONES[Math.floor(r() * 4)];
        return { x: zx + w * (r() < 0.4 ? Math.round(r()) : r()), y: zy + h * (r() < 0.4 ? Math.round(r()) : r()) };
      });
      const s = crowd(
        Array.from({ length: n }, () => {
          const h = heaps[Math.floor(r() * heaps.length)];
          const wide = 5 + r() * 90;
          return { x: h.x + (r() - 0.5) * wide, y: h.y + (r() - 0.5) * wide, role: r() < 0.15 ? Math.floor(r() * 3) : STANDS };
        }),
      );
      separate(n, s, ZONES);
      for (let i = 0; i < n; i++) {
        const [x, y] = [s.x[i] + s.dx[i], s.y[i] + s.dy[i]];
        expect(zoneOf(x, y)).toBe(s.zone[i]);
        expect(Math.hypot(s.dx[i], s.dy[i])).toBeLessThanOrEqual(PUSH + 1e-9);
        if (s.role[i] !== STANDS) expect([s.dx[i], s.dy[i]]).toEqual([0, 0]);
        if (s.zone[i] < 0 || s.role[i] !== STANDS) continue;
        // six units inside, or no nearer to the edge than it stands
        const [zx, zy, w, h] = ZONES[s.zone[i]];
        const inside = (px: number, py: number) => Math.min(px - zx, zx + w - px, py - zy, zy + h - py);
        expect(inside(x, y)).toBeGreaterThanOrEqual(Math.min(EDGE, inside(s.x[i], s.y[i])) - 1e-9);
      }
    }
  });

  it('parts two on one spot to a body apart, and a heap of six so that each can be seen', () => {
    const two = crowd([{ x: 300, y: 340 }, { x: 300, y: 340 }]);
    separate(2, two, ZONES);
    expect(nearest(two, true)).toBeGreaterThan(NEAR - 1);
    const six = crowd(Array.from({ length: 6 }, (_, i) => ({ x: 300 + (i % 3) * 6, y: 340 + Math.floor(i / 3) * 6 })));
    separate(6, six, ZONES);
    expect(nearest(six, true)).toBeGreaterThan(15);
  });

  it('leaves those with room where they are', () => {
    const s = crowd([{ x: 300, y: 340 }, { x: 300 + NEAR, y: 340 }, { x: 300, y: 340 - NEAR }]);
    separate(3, s, ZONES);
    expect([...s.dx, ...s.dy]).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it('makes room for the phone’s own hero, who stays put, and takes no notice of one running by', () => {
    const s = crowd([{ x: 300, y: 340, role: FIXED }, { x: 310, y: 340 }, { x: 320, y: 345, role: ABSENT }]);
    separate(3, s, ZONES);
    expect([s.dx[0], s.dy[0]]).toEqual([0, 0]);
    expect(s.dx[1]).toBeGreaterThan(15);
    const alone = crowd([{ x: 310, y: 340 }, { x: 320, y: 345, role: ABSENT }]);
    separate(2, alone, ZONES);
    expect(alone.dx[0]).toBe(0);
  });

  it('gives the same crowd the same places every time', () => {
    const list = Array.from({ length: 12 }, (_, i) => ({ x: 400 + (i % 4) * 9, y: 300 + (i % 3) * 7 }));
    const [a, b] = [crowd(list), crowd(list)];
    separate(12, a, ZONES);
    separate(12, b, ZONES);
    expect([...a.dx]).toEqual([...b.dx]);
  });
});

describe('room for a face and a name', () => {
  it('those in a zone get more of it and stay inside; those in none do not', () => {
    const at = Array.from({ length: 5 }, (_, i) => ({ x: 300 + (i % 3) * 4, y: 340 + i }));
    const s = crowd(at);
    separate(5, s, ZONES, true);
    expect(nearest(s, true)).toBeGreaterThan(NEAR * 1.5);
    for (let i = 0; i < 5; i++) expect(Math.hypot(s.dx[i], s.dy[i])).toBeLessThanOrEqual(ROOMY.push + 1e-9);
    const out = crowd([{ x: 800, y: 700 }, { x: 804, y: 700 }]);
    separate(2, out, ZONES, true);
    expect(nearest(out, true)).toBeLessThan(NEAR + 1);
  });
});

describe('Separation', () => {
  it('moves them aside smoothly, and back when one leaves', () => {
    const sep = new Separation();
    let was = 0;
    let most = 0;
    const frame = (both: boolean) => {
      sep.begin();
      sep.add(7, 300, 340, 0, 'stands');
      if (both) sep.add(9, 304, 340, 0, 'stands');
      sep.solve(1 / 60, ZONES);
      most = Math.max(most, Math.abs(sep.dx(7) - was));
      was = sep.dx(7);
    };
    for (let i = 0; i < 20; i++) frame(true);
    // nine tenths of the way in a third of a second
    expect(sep.dx(7)).toBeLessThan(-0.88 * 18);
    expect(sep.dx(9)).toBeGreaterThan(0.88 * 18);
    for (let i = 0; i < 60; i++) frame(false);
    expect(Math.abs(sep.dx(7))).toBeLessThan(0.1);
    expect(sep.dx(9)).toBe(0);
    // units a frame: a run is 4.3
    expect(most).toBeLessThan(3);
  });

  it('keeps one who runs off with its push still on it out of the next zone', () => {
    const sep = new Separation();
    const step = (x: number, zone: number, how: 'stands' | 'moves') => {
      sep.begin();
      sep.add(1, x, 340, zone, how);
      sep.add(2, x - 10, 340, zone, 'stands');
      sep.solve(1 / 60, ZONES);
      return x + sep.dx(1);
    };
    for (let i = 0; i < 40; i++) step(640, 0, 'stands');
    for (let x = 644; x < 700; x += 4.3) {
      const zone = zoneOf(x, 340);
      expect(zoneOf(step(x, zone, 'moves'), 340)).toBe(zone);
    }
  });

  it('holds a full room', () => {
    const sep = new Separation();
    for (let round = 0; round < 3; round++) {
      sep.begin();
      for (let i = 0; i < 60; i++) sep.add(1000 * round + i, 300 + (i % 10) * 12, 300 + Math.floor(i / 10) * 12, 0, 'stands');
      sep.solve(1 / 60, ZONES);
    }
    expect(Math.hypot(sep.dx(2000), sep.dy(2000))).toBeGreaterThan(0);
  });
});
