/** The small map on a canvas that writes down the order of drawing. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STAND_ARENA, mapFromJson, type Pose, type RosterEntry } from '../../../../lib/live/move';
import { ArenaMap } from './map';

afterEach(() => vi.restoreAllMocks());

describe('the small map', () => {
  it('names the open zones over the crowd in them, and draws the own character over all', () => {
    const drawn: string[] = [];
    let path = '';
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((): unknown => {
      const g: Record<string, unknown> = {
        arc: () => void (path = 'dot'),
        arcTo: () => void (path = 'zone'),
        fill: () => void drawn.push(path === 'dot' ? String(g.fillStyle) : path),
        fillText: (t: string) => void drawn.push(t),
      };
      return new Proxy(g, { get: (o, k: string) => o[k] ?? (() => undefined), set: (o, k: string, v) => ((o[k] = v), true) });
    }) as never);
    const map = new ArenaMap(document.createElement('canvas'));
    map.resize(156, 86, 2);
    map.setMap(mapFromJson(STAND_ARENA));
    map.setFloor({ options: 3, keep: null });
    const pose = (id: number): Pose => ({ id, x: 300, y: 300, dir: 0, flags: 0 }) as Pose;
    const roster = new Map<number, RosterEntry>();
    map.draw(new Map([[1, pose(1)], [2, pose(2)]]), pose(2), roster, '#ff00aa');
    expect(drawn.filter((d) => /^[А-Я]$/.test(d))).toEqual(['А', 'Б', 'В']);
    expect(drawn.indexOf('А')).toBeGreaterThan(drawn.indexOf('#8b93a3'));
    expect(drawn.indexOf('#ff00aa')).toBeGreaterThan(drawn.indexOf('В'));
    expect(drawn.indexOf('#8b93a3')).toBeGreaterThan(-1);
  });
});
