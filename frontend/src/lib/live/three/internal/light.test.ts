import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Light } from './light';

// the test browser draws no pictures; the numbers are what is checked here
beforeEach(() => void vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null));

function make() {
  const scene = new THREE.Scene();
  const light = new Light(scene);
  const [hemi, sun, rim] = scene.children as THREE.Light[];
  return { scene, light, hemi, sun, rim, fog: scene.fog as THREE.Fog };
}

describe('the light', () => {
  it('goes from one look to the next softly, or at once', () => {
    const { light, sun, fog } = make();
    expect(sun.intensity).toBeCloseTo(2.2);
    light.set('day', 1);
    expect(fog.near).toBe(46);
    light.update(0.5);
    expect(fog.near).toBeCloseTo((46 + 70) / 2);
    light.update(0.5);
    expect([fog.near, sun.intensity]).toEqual([70, expect.closeTo(2.3)]);
    light.set('dusk');
    light.update(0);
    expect(sun.intensity).toBeCloseTo(1.6);
    expect(`#${light.day.value.getHexString()}`).toBe('#dde4f7');
  });

  it('turns back from the middle of a change without a jump', () => {
    const { light, fog } = make();
    light.set('day', 1);
    light.update(0.5);
    const half = fog.near;
    light.set('arena', 1);
    expect(fog.near).toBeCloseTo(half);
    light.update(2);
    expect(fog.near).toBeCloseTo(46);
  });

  it('darkens in the last seconds and dips at the blow', () => {
    const { light, hemi, rim, sun } = make();
    light.setTension(1);
    light.update(0.016);
    expect(hemi.intensity).toBeCloseTo(0.95);
    expect(rim.intensity).toBeCloseTo(0.9 * 1.3);
    light.setTension(0);
    light.dip();
    light.update(0.001);
    expect(sun.intensity).toBeLessThan(1.4);
    light.update(0.2);
    expect(sun.intensity).toBeCloseTo(2.2);
  });

  it('moves the arena’s fog behind its floor, and leaves the other looks theirs', () => {
    const { light, fog } = make();
    light.set('dusk');
    light.arenaFog(30, 50);
    expect(fog.near).not.toBe(30);
    light.set('arena');
    expect([fog.near, fog.far]).toEqual([30, 50]);
  });
});
