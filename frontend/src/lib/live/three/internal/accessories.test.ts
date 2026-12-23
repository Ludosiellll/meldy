import { describe, expect, it } from 'vitest';
import { ACCESSORIES } from '../look';
import { accessoryPair } from './accessories';

describe('accessoryPair', () => {
  it.each(ACCESSORIES)('%s has at most 400 triangles and everything the crowd shader reads', (id) => {
    const g = accessoryPair([id]);
    expect(g.index!.count / 3).toBeLessThanOrEqual(400);
    const n = g.attributes.position.count;
    for (const [name, size] of [['normal', 3], ['kitColor', 4], ['kitPart', 1]] as const) {
      expect(g.attributes[name].itemSize).toBe(size);
      expect(g.attributes[name].count).toBe(n);
    }
  });

  it('marks whose each vertex is, and the blades that turn', () => {
    const { kitPart } = accessoryPair(['propeller', 'tophat']).attributes;
    expect([...new Set(kitPart.array)].sort()).toEqual([0, 1, 2]);
  });
});
