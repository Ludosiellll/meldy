import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { TILE_COVER, tileGeometry } from './tile';

describe('the floor tile', () => {
  const g = tileGeometry(1.2, 1.2, 0.8);
  const p = g.attributes.position;
  const index = g.index as THREE.BufferAttribute;
  const corner = (i: number) => new THREE.Vector3().fromBufferAttribute(p, index.getX(i));

  it('is 20 triangles, no wider than its place in the grid, its top at half its depth', () => {
    expect(index.count / 3).toBe(20);
    g.computeBoundingBox();
    const { min, max } = g.boundingBox as THREE.Box3;
    expect([max.x, max.y, max.z, min.y]).toEqual([0.6, 0.4, 0.6, -0.4].map((v) => expect.closeTo(v, 5)));
    // the plate reaches the next tile, the tile itself leaves the gap
    let widest = 0;
    for (let i = 0; i < p.count; i++) if (g.attributes.color.getX(i) === 1) widest = Math.max(widest, p.getX(i));
    expect(widest).toBeCloseTo(0.6 * TILE_COVER);
  });

  it('turns every triangle outwards, and the walls a little down: the camera over a joint never sees them edge-on', () => {
    const middle = new THREE.Vector3();
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)];
      const face = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      middle.copy(a).add(b).add(c).divideScalar(3);
      expect(face.y > 0.99 || face.dot(middle.setY(0).normalize()) > 0).toBe(true);
      if (Math.abs(face.y) < 0.5) expect(face.y).toBeLessThan(0);
    }
  });
});
