import { describe, expect, it } from 'vitest';
import { offside } from './offside';
import { PhoneCamera } from './track/camera';

describe('the answers outside the phone’s picture', () => {
  it('are to the side they stand on; those in the picture are not named', () => {
    const camera = new PhoneCamera();
    const band = { top: 0.24, bottom: 0.76, aspect: 390 / 844 };
    camera.fit(1100, band);
    camera.begin();
    const scene = { at: 0, dt: 1 / 60, toStart: 0, toZero: 10_000, crowd: 1800, sinceBlow: null, rightX: null, thrown: false };
    const spec = camera.frame(scene, { x: 600, y: 1760 })!;
    const pens = [150, 450, 750, 1050].map((x) => offside({ x, y: 264, z: 252 }, spec, band.aspect));
    expect(pens).toEqual([-1, 0, 0, 1]);
  });
});
