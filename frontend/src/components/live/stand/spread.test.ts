/** The crowd drawn aside: apart where it stands on one spot, never in another zone than the one it is counted in. */
import { describe, expect, it } from 'vitest';
import { STAND_ARENA, mapFromJson } from '../../../lib/live/move';
import { rng } from '../../../lib/live/three/arenaPlan';
import { newDraw, newWalk } from './actors';
import { Spread, type Stander } from './spread';

const ARENA = mapFromJson(STAND_ARENA);
const zones = ARENA.zones.map((z) => z.rect!);
/** The room's rule (stand.ts): the zone that holds the middle of its feet. */
const zoneOf = (x: number, y: number) => zones.findIndex((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
const stander = (id: number, x: number, y: number, over: Partial<Stander> = {}): Stander => ({ ...newWalk(x, y), id, zone: zoneOf(x, y), hitAt: -1, ...over });

/** Draws the same crowd for `frames` frames. */
function settle(s: Spread, all: Stander[], frames = 60, at = 0) {
  for (let i = 0; i < frames; i++) {
    s.begin();
    for (const a of all) s.add(a, { ...newDraw(), x: a.x, y: a.y }, at);
    s.solve(1 / 60);
  }
}

describe('the crowd', () => {
  it('200 random crowds: every one is drawn in the zone the room counts it in', () => {
    const r = rng(1223);
    for (let round = 0; round < 200; round++) {
      const s = new Spread();
      s.setMap(ARENA);
      const heaps = Array.from({ length: 3 }, () => {
        const z = zones[Math.floor(r() * 4)];
        // on the very edge every other time
        return { x: z.x + z.w * (r() < 0.5 ? Math.round(r()) : r()), y: z.y + z.h * (r() < 0.5 ? Math.round(r()) : r()) };
      });
      const all = Array.from({ length: 40 }, (_, id) => {
        const h = heaps[Math.floor(r() * 3)];
        return stander(id, h.x + (r() - 0.5) * 80, h.y + (r() - 0.5) * 80, r() < 0.2 ? { speed: 260, running: true } : {});
      });
      settle(s, all, 30);
      for (const a of all) expect(zoneOf(a.x + s.dx(a.id), a.y + s.dy(a.id))).toBe(a.zone);
    }
  });

  it('two on one spot stand apart; one running by, one thrown and one asked to hold still are where the room has them', () => {
    const s = new Spread();
    s.setMap(ARENA);
    const two = [stander(1, 300, 340), stander(2, 300, 340)];
    settle(s, two);
    expect(Math.hypot(s.dx(1) - s.dx(2), s.dy(1) - s.dy(2))).toBeGreaterThan(35);
    const moving = [stander(1, 300, 340), stander(2, 304, 340, { speed: 200 }), stander(3, 300, 344, { hitAt: 0 })];
    settle(s, moving, 60, 0.3);
    for (const a of moving) expect(Math.hypot(s.dx(a.id), s.dy(a.id))).toBeLessThan(0.1);
    // on its feet again it makes room
    settle(s, moving, 60, 1.5);
    expect(Math.hypot(s.dx(3), s.dy(3))).toBeGreaterThan(5);
  });

  it('without zones it stays inside the fence', () => {
    const s = new Spread();
    s.setMap({ w: 1000, h: 800, zones: [], rects: [{ x: 0, y: 0, w: 1000, h: 300 }, { x: 0, y: 760, w: 1000, h: 40 }, { x: 0, y: 300, w: 30, h: 500 }, { x: 970, y: 300, w: 30, h: 500 }] });
    const all = Array.from({ length: 12 }, (_, id) => stander(id, 38, 310, { zone: id % 2 }));
    settle(s, all);
    expect(all.some((a) => Math.hypot(s.dx(a.id), s.dy(a.id)) > 10)).toBe(true);
    for (const a of all) {
      expect(a.x + s.dx(a.id)).toBeGreaterThanOrEqual(36);
      expect(a.y + s.dy(a.id)).toBeGreaterThanOrEqual(306);
    }
  });
});
