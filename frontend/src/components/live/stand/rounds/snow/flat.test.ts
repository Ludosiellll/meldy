import { describe, expect, it } from 'vitest';
import { F_CAUGHT, F_FROZEN, F_THROW, type Pose } from '../../../../../lib/live/move';
import { flagsIn, revealed } from '../../fakeKit';
import { FlatSnow } from './flat';
import { fight } from './yard.testing';

/** A canvas that writes down the calls it gets. */
function paper() {
  const calls: [string, ...unknown[]][] = [];
  const c = new Proxy({} as Record<string, unknown>, {
    get: (o, name: string) => o[name] ?? ((...args: unknown[]) => void calls.push([name, ...args])),
  }) as unknown as CanvasRenderingContext2D;
  return { c, calls, of: (name: string) => calls.filter(([n]) => n === name) };
}

const draw = (flat: FlatSnow, part: 'under' | 'over', t: number, poses = new Map<number, Pose>(), st = fight()) => {
  const p = paper();
  flat[part](p.c, st, t, poses);
  return p;
};

describe('the snow yard without 3D', () => {
  it('draws a wagon with its letter for each answer', () => {
    expect(draw(new FlatSnow(), 'under', 12_000).of('fillText').map(([, text]) => text)).toEqual(['А', 'Б', 'В', 'Г']);
  });

  it('a throw is in the air for as long as the room counts, then it is over', () => {
    const flat = new FlatSnow();
    const at = (more: number) => new Map([[1, { x: 700, y: 700, flags: flagsIn(1, more) }]]);
    draw(flat, 'under', 12_000, at(0));
    draw(flat, 'under', 12_030, at(F_THROW));
    expect(draw(flat, 'over', 12_500, at(0)).of('arc')).toHaveLength(1);
    draw(flat, 'under', 13_000, at(0));
    expect(draw(flat, 'over', 13_000, at(0)).of('arc')).toHaveLength(0);
  });

  it('a ring fills up under each ball and goes with it', () => {
    const flat = new FlatSnow();
    draw(flat, 'under', 12_000);
    flat.event({ t: 'ev', k: 'lob', at: 12_000, land: 13_400, s: [[300, 650], [900, 700]] });
    const rings = (t: number) => draw(flat, 'under', t).of('ellipse').filter(([, , , , ry]) => (ry as number) > 0);
    expect(rings(12_700).map(([, x, y, rx]) => [x, y, rx])).toEqual([[300, 650, 55], [900, 700, 55]]);
    expect(rings(13_400)).toHaveLength(0);
  });

  it('snow lies on whoever is held', () => {
    const flat = new FlatSnow();
    const poses = new Map([[1, { x: 700, y: 700, flags: flagsIn(-1, F_FROZEN | F_CAUGHT) }], [2, { x: 300, y: 700, flags: flagsIn(1) }]]);
    draw(flat, 'under', 12_000, poses);
    expect(draw(flat, 'over', 12_000, poses).of('closePath')).toHaveLength(1);
  });

  it('turns the wrong wagons over at the blow and not before', () => {
    const flat = new FlatSnow();
    const st = revealed({ kind: 'snow' });
    const turns = (t: number) => draw(flat, 'under', t, new Map(), st).of('rotate').length;
    draw(flat, 'under', 20_100, new Map(), st);
    expect(turns(20_800)).toBe(0);
    expect(turns(21_300)).toBe(6);
  });
});
