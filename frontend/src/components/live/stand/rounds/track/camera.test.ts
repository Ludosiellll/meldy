/** The shots of the track's camera: what must be seen is inside the free band of the picture. */
import { describe, expect, it } from 'vitest';
import type { Band } from '../types';
import { onScreen, phoneShot, PhoneCamera, ProjectorCamera, trackShots, type Point3, type Scene } from './camera';

const FULL: Band = { top: 206 / 900, bottom: 812 / 900, aspect: 16 / 9 };
const BATTLE: Band = { top: 306 / 900, bottom: 0.988, aspect: 16 / 9 };
const LENGTHS = [700, 1100, 1500, 2000];

const share = (p: Point3, shot: Parameters<typeof onScreen>[1], band: Band, fov?: number) => (1 - onScreen(p, shot, band.aspect, 600, fov).y) / 2;
const scene = (over: Partial<Scene> = {}): Scene => ({ at: 0, dt: 1 / 60, toStart: -1, toZero: 10_000, crowd: 1800, sinceBlow: null, rightX: null, thrown: false, ...over });

describe('the projector’s shots', () => {
  it.each([['in the full game', FULL], ['in a battle', BATTLE]])('%s: the boss, the letters and the track are in the band', (_, band) => {
    for (const length of LENGTHS) {
      const { gates, blow, run, start } = trackShots(length, band);
      expect(share([600, 120, 455], gates, band)).toBeGreaterThanOrEqual(band.top - 0.001);
      expect(share([600, 740, 0], gates, band)).toBeLessThanOrEqual(band.bottom + 0.001);
      expect(share([600, 1110, 0], blow, band)).toBeLessThanOrEqual(band.bottom + 0.001);
      expect(share([600, 264, 250], run, band)).toBeGreaterThanOrEqual(band.top - 0.001);
      // three rows of the class at the start
      expect(share([600, 660 + length + 130, 0], start, band)).toBeLessThanOrEqual(band.bottom + 0.001);
      for (const shot of [gates, blow, run, start]) expect(Math.abs(onScreen([0, 600, 0], shot, band.aspect, 600).x)).toBeLessThan(1);
    }
  });

  it('comes back from the gates to the class before the start', () => {
    const camera = new ProjectorCamera(false);
    camera.fit(1100, FULL);
    camera.begin(5, 3000);
    const { gates, start } = trackShots(1100, FULL);
    const first = camera.frame(scene({ at: 5, toStart: 3000, toZero: Infinity }))!.eye.y;
    expect(first).toBeCloseTo(gates.y + gates.dist * Math.cos(Math.PI / 6), 0);
    const last = camera.frame(scene({ at: 7.3, toStart: 700, toZero: Infinity }))!.eye.y;
    expect(last).toBeCloseTo(start.y + start.dist * Math.cos(Math.PI / 6), 0);
  });

  it('has the gates in the last three seconds, and goes back at the blow', () => {
    const camera = new ProjectorCamera(false);
    camera.fit(1100, FULL);
    camera.begin(0, 0);
    let eye = 0;
    const run = (seconds: number, over: Partial<Scene>) => {
      for (let i = 0; i < seconds * 60; i++) eye = camera.frame(scene(over))!.eye.y;
      return eye;
    };
    const { gates, blow } = trackShots(1100, FULL);
    expect(run(3, { toZero: 2900 })).toBeCloseTo(gates.y + gates.dist * Math.cos(Math.PI / 6), -1);
    expect(run(1.1, { toZero: -800, sinceBlow: 0.5, thrown: true })).toBeCloseTo(blow.y + blow.dist * Math.cos(Math.PI / 6), -1);
  });

  it('stays back when everyone is let go: the ghosts are down there', () => {
    const camera = new ProjectorCamera(false);
    camera.fit(1100, FULL);
    camera.begin(0, 0);
    let eye = 0;
    for (let i = 0; i < 180; i++) eye = camera.frame(scene({ toZero: 2900 - i * 16 }))!.eye.y;
    for (let i = 0; i < 180; i++) eye = camera.frame(scene({ toZero: -6000 }))!.eye.y;
    const { blow } = trackShots(1100, FULL);
    expect(eye).toBeCloseTo(blow.y + blow.dist * Math.cos(Math.PI / 6), -1);
  });

  it('with less motion it stands, and cuts once', () => {
    const camera = new ProjectorCamera(true);
    camera.fit(2000, FULL);
    camera.begin(0, 3000);
    const eyes = new Set<number>();
    for (let left = 20_000; left > -2000; left -= 100) eyes.add(camera.frame(scene({ toZero: left, crowd: 600 + left / 10 }))!.eye.y);
    expect(eyes.size).toBe(2);
  });
});

describe('the phone’s shots', () => {
  it.each([['390 × 844', { top: 206 / 844, bottom: 640 / 844, aspect: 390 / 844 }], ['360 × 640', { top: 222 / 640, bottom: 470 / 640, aspect: 360 / 640 }]])('%s: the feet stand on the band’s bottom', (_, band) => {
    for (let y = 300; y <= 2700; y += 200) {
      const shot = phoneShot(y, band);
      expect(share([600, y + 34, 0], shot, band, 44)).toBeCloseTo(band.bottom, 3);
      expect(shot.dist).toBeLessThanOrEqual(1300);
    }
    // before the gates the letters are under the card
    expect(share([600, 264, 250], phoneShot(900, band), band, 44)).toBeGreaterThan(band.top - 0.02);
  });

  it('stands behind the own character at once, then follows it without a jump', () => {
    const camera = new PhoneCamera();
    camera.fit(1100, { top: 0.24, bottom: 0.76, aspect: 0.46 });
    camera.begin();
    expect(camera.frame(scene(), null)).toBeNull();
    const x0 = camera.frame(scene(), { x: 300, y: 1760 })!.eye.x;
    expect(x0).toBeCloseTo(600 - 300 * 0.8);
    const x1 = camera.frame(scene(), { x: 340, y: 1700 })!.eye.x;
    expect(x1 - x0).toBeGreaterThan(0);
    expect(x1 - x0).toBeLessThan(8);
  });

  it('on its side, the park beside the question’s card is still drawn', () => {
    const at = (band: Band) => {
      const camera = new PhoneCamera();
      camera.fit(1100, band);
      camera.begin();
      camera.frame(scene(), { x: 600, y: 1400 });
      return camera;
    };
    const bush = [-1000, 700] as const;
    expect(at({ top: 0.1, bottom: 0.9, aspect: 844 / 390 }).sees(...bush)).toBe(true);
    expect(at({ top: 0.24, bottom: 0.76, aspect: 0.46 }).sees(...bush)).toBe(false);
  });
});
