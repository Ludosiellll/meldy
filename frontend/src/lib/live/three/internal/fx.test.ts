import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Fx } from './fx';
import type { SharedUniforms } from './materials';

function make() {
  const kitTime = { value: 10 };
  const fx = new Fx({ kitTime } as unknown as SharedUniforms, { value: new THREE.Color('#ffffff') });
  const [puffs, bits] = fx.group.children as THREE.Mesh<THREE.InstancedBufferGeometry>[];
  return { fx, kitTime, puffs, bits };
}

describe('bursts', () => {
  it('draws nothing at rest, a batch while its pieces fly, nothing after the last', () => {
    const { fx, kitTime, puffs, bits } = make();
    fx.end();
    expect([puffs.visible, bits.visible]).toEqual([false, false]);
    fx.burst('dust', 1, 0, 2, 24);
    fx.end();
    expect([puffs.visible, bits.visible, puffs.geometry.instanceCount]).toEqual([true, false, 24]);
    kitTime.value += 2;
    fx.end();
    expect(puffs.visible).toBe(false);
    // the next one starts from the first place again
    fx.burst('snow', 0, 0, 0, 5);
    fx.end();
    expect(puffs.geometry.instanceCount).toBe(5);
  });

  it('keeps to its places: the oldest pieces give way', () => {
    const { fx, bits } = make();
    for (let i = 0; i < 4; i++) fx.burst('paper', 0, 0, 0, 150);
    fx.end();
    expect(bits.geometry.instanceCount).toBe(320);
  });

  it('starts a ring on its circle, flying away from the middle', () => {
    const { fx, puffs } = make();
    fx.burst('dust', 3, 0.1, 4, 12, { ring: 2 });
    const from = puffs.geometry.attributes.fxFrom;
    const vel = puffs.geometry.attributes.fxVel;
    for (let i = 0; i < 12; i++) {
      const [dx, dz] = [from.getX(i) - 3, from.getZ(i) - 4];
      expect(Math.hypot(dx, dz)).toBeCloseTo(2, 4);
      expect(dx * vel.getX(i) + dz * vel.getZ(i)).toBeGreaterThan(0);
      expect(from.getW(i)).toBe(10);
    }
  });

  it('drops the dust on a slow machine and keeps the rest', () => {
    const { fx, puffs, bits } = make();
    fx.dust = false;
    fx.burst('dust', 0, 0, 0, 10);
    fx.burst('chips', 0, 0, 0, 10);
    fx.end();
    expect([puffs.visible, bits.visible]).toEqual([false, true]);
  });
});
