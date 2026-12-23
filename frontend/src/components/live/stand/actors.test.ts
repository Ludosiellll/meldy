/** How a character moves on both screens: walking, running and standing by each screen's rule, the fall, the climb. */
import { describe, expect, it } from 'vitest';
import { COLLAPSE, dropHeight } from '../../../lib/live/three/arenaPlan';
import { FALL_S, PHONE_WALK, PROJECTOR_WALK, RISE_S, climbTo, fallFrame, newDraw, newWalk, seedOf, walkDrawn, walkTo, type FallPlan, type WalkRule } from './actors';

/** Walks at `speed` units a second to the right for `seconds`; the poses drawn. */
function walk(rule: WalkRule, speed: number, seconds: number, gap = 1 / 60) {
  const w = newWalk(100, 100);
  const out = newDraw();
  const poses: string[] = [];
  walkTo(w, 100, 100, gap, rule, out);
  walkDrawn(w, out, false);
  for (let t = 0; t < seconds; t += gap) {
    walkTo(w, w.x + speed * gap, 100, gap, rule, out);
    walkDrawn(w, out, false);
    poses.push(out.pose);
  }
  return { w, out, poses };
}

describe('a walk told from the positions', () => {
  it('stands at first sight, wherever the room puts it', () => {
    const w = newWalk();
    const out = newDraw();
    walkTo(w, 900, 400, 1 / 60, PROJECTOR_WALK, out);
    expect(out).toMatchObject({ x: 900, y: 400, z: 0, pose: 'idle', facing: null });
  });

  it('runs over each screen\'s own speed, turned where it goes', () => {
    expect(walk(PROJECTOR_WALK, 260, 1).out).toMatchObject({ pose: 'run', facing: Math.PI / 2 });
    expect(walk(PROJECTOR_WALK, 40, 1).out.pose).toBe('idle');
    expect(walk(PHONE_WALK, 40, 1).out).toMatchObject({ pose: 'run', facing: Math.PI / 2 });
    expect(walk(PHONE_WALK, 20, 1).out).toMatchObject({ pose: 'idle', facing: null });
  });

  it('the projector eases into a run, the phone runs from the first step', () => {
    expect(walk(PROJECTOR_WALK, 260, 0.2).poses[0]).toBe('run');
    expect(walk(PROJECTOR_WALK, 60, 0.02).poses[0]).toBe('idle');
    expect(walk(PHONE_WALK, 60, 0.02).poses[0]).toBe('run');
  });

  it('a step lost on the phone does not stop the run; a short stillness does', () => {
    const { w, out } = walk(PHONE_WALK, 260, 0.5);
    walkTo(w, w.x, w.y, 1 / 60, PHONE_WALK, out);
    expect(out.pose).toBe('run');
    walkTo(w, w.x, w.y, 0.12, PHONE_WALK, out);
    expect(out.pose).toBe('idle');
  });

  it('a jump of the room is no run on the projector', () => {
    const { w, out } = walk(PROJECTOR_WALK, 260, 0.5);
    walkTo(w, w.x + 400, w.y, 1 / 60, PROJECTOR_WALK, out);
    expect(out).toMatchObject({ pose: 'idle', facing: null });
  });

  it('a character the round moved itself stands when the round lets it go', () => {
    const { w, out } = walk(PROJECTOR_WALK, 260, 0.5);
    out.x = 20;
    walkDrawn(w, out, true);
    expect(w).toMatchObject({ x: 20, speed: 0, running: false });
  });

  it('forgets what a round drew in the frame before', () => {
    const out = Object.assign(newDraw(), { spin: 2, lean: 1, roll: 1, squash: 0.2, alpha: 0, upper: 'wave' as const, hidden: true, ice: false, ghost: true, z: 50 });
    walkTo(newWalk(), 1, 2, 0.1, PROJECTOR_WALK, out);
    expect(out).toEqual({ ...newDraw(), x: 1, y: 2 });
  });
});

it('a seed is fixed for an id and spread for neighbours', () => {
  const seeds = Array.from({ length: 30 }, (_, i) => seedOf(i + 1));
  expect(seedOf(7)).toBe(seeds[6]);
  expect(seeds.every((s) => s >= 0 && s < 1)).toBe(true);
  const sorted = [...seeds].sort((a, b) => a - b);
  expect(Math.max(...sorted.slice(1).map((s, i) => s - sorted[i]))).toBeLessThan(0.1);
});

describe('a fallen character, frame by frame', () => {
  const plan = (start = 10, tile = true): FallPlan => ({ start, rise: start + FALL_S, tile, drawn: false });

  it('waits on its shaking tile, drops with it, then climbs out as a ghost (60 fps)', () => {
    const f = plan();
    expect(fallFrame(f, 9.9)).toEqual({ pit: true, z: 0, falling: false });
    const mid = fallFrame(f, 10.4);
    expect(mid).toEqual({ pit: true, z: dropHeight(10.4, 10), falling: true });
    expect(fallFrame(f, 10.74)).toMatchObject({ pit: true, falling: true });
    expect(fallFrame(f, 10.75 + RISE_S / 2)).toEqual({ pit: false, climb: 0.5 });
    expect(f.rise).toBe(10 + FALL_S);
  });

  it('falls by itself when its tile stays (a phone that went away), never below the pit', () => {
    const f = plan(10, false);
    const x = fallFrame(f, 10.3);
    expect(x).toMatchObject({ pit: true, falling: true });
    expect(x.pit && x.z).toBeCloseTo(-650 * 0.3 * 0.3, 6);
    expect(fallFrame({ ...plan(10, false), rise: 99 }, 12)).toEqual({ pit: true, z: COLLAPSE.gone, falling: true });
  });

  it('at any frame rate every fallen character is drawn falling at least once, deep enough to see, then climbs', () => {
    for (const gap of [1 / 60, 0.5, 0.8, 1, 2, 5]) {
      for (const phase of [0, 0.21, 0.66]) {
        const f = plan();
        const frames = [];
        for (let at = 9 + phase; at < 16; at += gap) frames.push({ at, ...fallFrame(f, at) });
        const falling = frames.filter((x) => x.pit && x.falling);
        expect(falling.length, `${gap} ${phase}`).toBeGreaterThanOrEqual(1);
        expect(falling.every((x) => x.pit && x.z <= 0)).toBe(true);
        expect(falling.some((x) => x.pit && x.z < -40)).toBe(true);
        // a frame that would have skipped the whole fall shows it ~70 units down (the tile, by then, maybe gone)
        if (!frames.some((x) => x.at >= 10 && x.at < 10 + FALL_S)) expect(falling.some((x) => x.pit && x.z <= -60 && x.z >= -80)).toBe(true);
        // after the fall: climbing, never back in the pit
        const last = frames.lastIndexOf(falling[falling.length - 1]);
        expect(frames.slice(last + 1).every((x) => !x.pit)).toBe(true);
        expect(frames.slice(last + 1).every((x) => !x.pit && x.climb > 0)).toBe(true);
      }
    }
  });
});

it('a ghost climbs from under the floor where it fell to where the room has it now', () => {
  const out = newDraw();
  climbTo({ x: 100, y: 200 }, { x: 400, y: 500 }, 0, out);
  expect(out).toMatchObject({ x: 100, y: 200 });
  expect(out.z).toBeCloseTo(-170);
  climbTo({ x: 100, y: 200 }, { x: 400, y: 500 }, 1, out);
  expect(out).toMatchObject({ x: 400, y: 500 });
  expect(out.z).toBeCloseTo(0);
});
