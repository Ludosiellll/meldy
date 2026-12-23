import { describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { merged, roundBox } from './place';

/** Every corner of every triangle: its place and its normal, in the order they are drawn. */
function corners(g: THREE.BufferGeometry): number[] {
  const loose = g.index ? g.toNonIndexed() : g;
  const { position: p, normal: n } = loose.attributes;
  return Array.from({ length: p.count }, (_, i) => [p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i)]).flat();
}

describe('roundBox', () => {
  it.each([
    [0.55, 0.13, 0.08, 2, 0.05],
    [0.62, 0.32, 0.85, 3, 0.14],
    [26, 1, 0.4, 2, 0.2],
  ])('is the box of three, %d x %d x %d, with shared vertices', (...size) => {
    const ours = roundBox(...size);
    const theirs = new RoundedBoxGeometry(...size);
    const a = corners(ours);
    const b = corners(theirs);
    expect(a).toHaveLength(b.length);
    expect(Math.max(...a.map((v, i) => Math.abs(v - b[i])))).toBeLessThan(1e-4);
    expect(ours.attributes.position.count).toBeLessThan(theirs.attributes.position.count / 3);
  });
});

describe('merged', () => {
  it('keeps every triangle and drops what one of the parts lacks', () => {
    const out = merged([roundBox(1, 1, 1, 2, 0.1), new RoundedBoxGeometry(1, 1, 1, 2, 0.1)]);
    expect(out.index?.count).toBe(2 * 6 * 25 * 6);
    expect(Object.keys(out.attributes).sort()).toEqual(['normal', 'position']);
  });
});
