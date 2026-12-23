/** The projector's camera: still by default, a move that settles in its time, the point it goes to keeps its place. */
import { describe, expect, it, vi } from 'vitest';
import type { CameraPlace, MoveMap } from '../../../lib/live/three';
import { ProjectorCam, TILT, arenaSpec } from './camera';

const MAP: MoveMap = { w: 1600, h: 900 };
const BAND = { top: 0.2, bottom: 0.9, aspect: 16 / 9 };
const STILL: CameraPlace = { eye: { x: 800, y: 1900, z: 1500 }, target: { x: 800, y: 520, z: 0 }, fov: 38, shift: { x: 0, y: 0.05 } };

function cam() {
  const c = new ProjectorCam();
  const framing = vi.fn(() => STILL);
  c.fit({ framing }, MAP, BAND);
  return { c, framing };
}

const flat = ({ eye, target }: CameraPlace) => [eye.x, eye.y, eye.z, target.x, target.y, target.z];
/** Where a point of the floor is seen from this camera: its direction, as two tangents. */
function seen({ eye, target }: CameraPlace, p: { x: number; y: number }) {
  const f = [target.x - eye.x, target.y - eye.y, target.z - eye.z];
  const d = [p.x - eye.x, p.y - eye.y, -eye.z];
  const len = Math.hypot(...f);
  const depth = (d[0] * f[0] + d[1] * f[1] + d[2] * f[2]) / len;
  // it never turns to a side: x of the map is x of the screen
  const up = [-(f[0] * f[2]) / len, -(f[1] * f[2]) / len, (f[0] ** 2 + f[1] ** 2) / len].map((v, _i, all) => v / Math.hypot(...all));
  return [d[0] / depth, (d[0] * up[0] + d[1] * up[1] + d[2] * up[2]) / depth];
}

describe('the projector’s camera over the arena', () => {
  it('asks for the still fit once per shape of the screen, with the board and the buttons kept free', () => {
    const { c, framing } = cam();
    c.fit({ framing }, MAP, { ...BAND });
    expect(framing).toHaveBeenCalledTimes(1);
    c.fit({ framing }, MAP, { ...BAND, aspect: 4 / 3 });
    expect(framing).toHaveBeenCalledTimes(2);
    const spec = arenaSpec(MAP, BAND);
    expect(spec).toMatchObject({ arena: MAP, tilt: TILT, margins: { top: 0.2 } });
    expect(spec.margins!.bottom).toBeCloseTo(0.1);
  });

  it('stands still until told, and comes back to exactly that place', () => {
    const { c } = cam();
    expect(flat(c.frame(1 / 60, 0, null, 1))).toEqual(flat(STILL));
    for (let i = 0; i < 60; i++) c.frame(1 / 60, 0.12, { x: 300, y: 300 }, 0.5);
    expect(c.frame(0, 0.12, { x: 300, y: 300 }, 0.5).eye.x).toBeLessThan(760);
    for (let i = 0; i < 240; i++) c.frame(1 / 60, 0, null, 0.6);
    flat(c.frame(0, 0, null, 0.6)).forEach((v, i) => expect(v).toBeCloseTo(flat(STILL)[i], 3));
    c.frame(1, 0.1, null, 0.1);
    c.reset();
    expect(flat(c.frame(0, 0, null, 1))).toEqual(flat(STILL));
  });

  it('goes over to the still view of a changed board, it does not cut to it', () => {
    const { c } = cam();
    c.frame(1 / 60, 0, null, 0.6);
    const farther: CameraPlace = { ...STILL, eye: { x: 800, y: 1990, z: 1590 }, shift: { x: 0, y: 0.08 } };
    c.fit({ framing: () => farther }, MAP, { ...BAND, top: 0.24 });
    const first = c.frame(1 / 60, 0, null, 0.6);
    expect(first.eye.y - 1900).toBeLessThan(5);
    expect(first.shift.y - 0.05).toBeLessThan(0.003);
    for (let i = 0; i < 90; i++) c.frame(1 / 60, 0, null, 0.6);
    const last = c.frame(0, 0, null, 0.6);
    flat(last).forEach((v, i) => expect(v).toBeCloseTo(flat(farther)[i], 0));
    expect(last.shift.y).toBeCloseTo(0.08, 3);
  });

  it('is nearly there in the time it is given, at any frame rate, and never goes past', () => {
    for (const fps of [10, 30, 60]) {
      const { c } = cam();
      let last = 0;
      for (let i = 1; i <= fps; i++) {
        const gone = STILL.eye.z - c.frame(1 / fps, 0.08, null, 1).eye.z;
        expect(gone).toBeGreaterThanOrEqual(last);
        last = gone;
      }
      expect(last / (STILL.eye.z * 0.08)).toBeGreaterThan(0.94);
      expect(last / (STILL.eye.z * 0.08)).toBeLessThanOrEqual(1);
    }
  });

  it('the zone it goes to keeps its place on the screen while the rest grows round it', () => {
    const { c } = cam();
    const zone = { x: 330, y: 330 };
    const before = seen(STILL, zone);
    const edge = seen(STILL, { x: 20, y: 160 });
    let shot = STILL;
    for (let i = 0; i < 200; i++) shot = c.frame(1 / 60, 0.12, zone, 1.6);
    seen(shot, zone).forEach((v, i) => expect(v).toBeCloseTo(before[i], 4));
    expect(Math.hypot(...seen(shot, { x: 20, y: 160 }).map((v, i) => v - before[i]))).toBeGreaterThan(1.1 * Math.hypot(...edge.map((v, i) => v - before[i])));
  });
});
