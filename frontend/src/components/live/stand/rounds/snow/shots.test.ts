import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { CameraPlace } from '../../../../../lib/live/three';
import { MOUND, TRACK_Y } from '../../../../../lib/live/three/worlds/yardPlan';
import { follow, Shots } from './shots';

/** Where a point of the map is on the screen, shares of its width and height from the top left. */
function seen(c: CameraPlace, aspect: number, p: { x: number; y: number; z: number }) {
  const at = ({ x, y, z }: { x: number; y: number; z: number }) => new THREE.Vector3(x, z, y);
  const camera = new THREE.PerspectiveCamera(c.fov, aspect, 1, 20_000);
  camera.position.copy(at(c.eye));
  camera.lookAt(at(c.target));
  camera.updateMatrixWorld();
  const v = at(p).project(camera);
  return { x: (v.x + 1) / 2 + c.shift.x, y: (1 - v.y) / 2 + c.shift.y };
}

const BANDS = [
  ['a full game at 16:9', { top: 0.228, bottom: 0.902, aspect: 16 / 9 }],
  ['a battle at 16:9', { top: 0.333, bottom: 0.988, aspect: 16 / 9 }],
  ['a full game at 4:3', { top: 0.21, bottom: 0.9, aspect: 4 / 3 }],
] as const;
/** The horns of the bigger boss. */
const CROWN = { ...MOUND, z: MOUND.z + 330 };

describe('the camera of the yard', () => {
  it.each(BANDS)('%s: the boss under the board, the whole yard over the bottom', (_name, band) => {
    const { wide } = new Shots(band);
    expect(seen(wide, band.aspect, CROWN).y).toBeGreaterThan(band.top);
    for (const x of [40, 1560]) {
      const front = seen(wide, band.aspect, { x, y: 860, z: 0 });
      expect(front.y).toBeLessThan(band.bottom + 0.001);
      expect(front.x).toBeGreaterThan(0.02);
      expect(front.x).toBeLessThan(0.98);
    }
  });

  it.each(BANDS)('%s: at the rails the class is behind the camera, the boss and the rails are in the picture', (_name, band) => {
    const { rails } = new Shots(band);
    expect(rails.eye.y).toBeLessThan(485);
    expect(seen(rails, band.aspect, CROWN).y).toBeGreaterThan(band.top - 0.03);
    expect(seen(rails, band.aspect, { x: 745, y: TRACK_Y, z: 0 }).y).toBeLessThan(1);
    expect(rails.fov).toBeLessThan(66);
  });

  it('is counted again when the shape of the screen changes', () => {
    const shots = new Shots(BANDS[0][1]);
    const { wide } = shots;
    expect(shots.fit(BANDS[0][1]).wide).toBe(wide);
    expect(shots.fit(BANDS[1][1]).wide).not.toEqual(wide);
  });

  it.each([
    ['390×844', { top: 0.29, bottom: 0.8, aspect: 390 / 844 }, 844, 96],
    ['360×640', { top: 0.34, bottom: 0.76, aspect: 360 / 640 }, 640, 60],
  ])('the phone at %s has its hero in the middle and the letters under the card, wherever it runs', (_name, band, height, least) => {
    for (const x of [40, 800, 1560]) {
      for (const y of [530, 700, 860]) {
        const place = follow({ x, y }, band, 0);
        const feet = seen(place, band.aspect, { x, y, z: 0 });
        const head = seen(place, band.aspect, { x, y, z: 95 });
        expect(Math.abs(feet.x - 0.5)).toBeLessThan(0.2);
        expect(feet.y).toBeLessThan(band.bottom);
        expect((feet.y - head.y) * height).toBeGreaterThan(least);
        expect(seen(place, band.aspect, { x, y: TRACK_Y + 76, z: 130 }).y).toBeGreaterThan(band.top);
      }
    }
  });

  it('the phone at the blow has the boss over its own hero, both whole', () => {
    const band = { top: 0.22, bottom: 0.8, aspect: 390 / 844 };
    for (const x of [40, 370, 800, 1560]) {
      const me = { x, y: 640 };
      const place = follow(me, band, 1);
      const feet = seen(place, band.aspect, { ...me, z: 0 });
      const [crown, boots] = [seen(place, band.aspect, CROWN), seen(place, band.aspect, MOUND)];
      for (const p of [feet, crown, boots]) expect(p.x).toBeCloseTo(0.5, 1);
      expect(crown.y).toBeGreaterThan(band.top);
      expect(boots.y).toBeLessThan(seen(place, band.aspect, { ...me, z: 115 }).y);
      expect(feet.y).toBeLessThan(band.bottom);
    }
  });
});
