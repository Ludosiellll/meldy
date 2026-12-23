import { describe, expect, it } from 'vitest';
import { ACCESSORIES } from '../look';
import { accessoryGeometry } from './accessories';

describe('accessoryGeometry', () => {
  it.each(ACCESSORIES)('%s has at most 400 triangles and everything the crowd shader reads', (id) => {
    const g = accessoryGeometry(id);
    expect(g.index!.count / 3).toBeLessThanOrEqual(400);
    const n = g.attributes.position.count;
    for (const [name, size] of [['normal', 3], ['kitColor', 4], ['kitSpin', 1]] as const) {
      expect(g.attributes[name].itemSize).toBe(size);
      expect(g.attributes[name].count).toBe(n);
    }
  });
});
