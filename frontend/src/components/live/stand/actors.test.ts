/** How a character moves on both screens: walking, running and standing by each screen's rule, the fall, the climb. */
import { describe, expect, it } from 'vitest';
import { COLLAPSE, dropHeight } from '../../../lib/live/three/arenaPlan';
import { FALL_S, PHONE_WALK, PROJECTOR_WALK, RISE_S, THROWN, climbTo, fallFrame, hop, hopSeconds, newDraw, newWalk, seedOf, thrown, walkDrawn, walkTo, type FallPlan, type WalkRule } from './actors';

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

it('a ghost climbs from under the floor where it fell to where the room has it now, and no higher', () => {
  const out = newDraw();
  climbTo({ x: 100, y: 200 }, { x: 400, y: 500 }, 0, out);
  expect(out).toMatchObject({ x: 100, y: 200, z: -170 });
  let z = out.z;
  for (let k = 0.02; k <= 1; k += 0.02) {
    climbTo({ x: 100, y: 200 }, { x: 400, y: 500 }, k, out);
    expect(out.z).toBeGreaterThan(z);
    expect(out.z).toBeLessThanOrEqual(0);
    z = out.z;
  }
  climbTo({ x: 100, y: 200 }, { x: 400, y: 500 }, 1.2, out);
  expect(out).toMatchObject({ x: 400, y: 500 });
  expect(out.z).toBeCloseTo(0);
});

describe('a hop', () => {
  it('crouches, stretches as it leaves the floor, reaches its height and is back on the floor for the next one', () => {
    const out = newDraw();
    const all = hopSeconds(20);
    const seen = Array.from({ length: 200 }, (_, i) => {
      out.z = out.squash = 0;
      const up = hop((i / 200) * all * 2, 20, out);
      return { up, z: out.z, squash: out.squash };
    });
    expect(Math.max(...seen.map((s) => s.z))).toBeCloseTo(20, 1);
    expect(Math.min(...seen.map((s) => s.z))).toBe(0);
    expect(Math.max(...seen.map((s) => s.squash))).toBeCloseTo(0.13, 1);
    // shape and height come and go: nothing jumps between two frames of 120 a second
    for (let i = 1; i < seen.length; i++) {
      expect(Math.abs(seen[i].squash - seen[i - 1].squash)).toBeLessThan(0.05);
      expect(Math.abs(seen[i].z - seen[i - 1].z)).toBeLessThan(4);
    }
    expect(seen.filter((s, i) => i > 0 && s.z > 0 && seen[i - 1].z === 0)).toHaveLength(2);
    // twice as high takes longer, as weight does
    expect(hopSeconds(40) - 0.2).toBeCloseTo((all - 0.2) * Math.SQRT2);
  });
});

describe('a catch', () => {
  /** Thrown 500 units to the right in half a second by the room, drawn at `fps`. */
  const flight = (fps: number, calm = false) => {
    const w = { x: 0, y: 0 };
    const frames = [];
    for (let u = 0; u < 1.2; u += 1 / fps) {
      const out = Object.assign(newDraw(), { x: 500 * Math.min(1, u * 2), facing: u < 0.5 ? Math.PI / 2 : null });
      const flies = thrown(u, w, 1 / fps, calm, out);
      frames.push({ u, flies, step: Math.hypot(out.x - w.x, out.y - w.y), ...out });
      w.x = out.x;
    }
    return frames;
  };

  it('flies with its face to the hunter, turns once, lands on its back, slides to a stop and is up when the room lets it go', () => {
    const f = flight(60);
    const at = (u: number) => f.find((x) => x.u >= u)!;
    expect(at(0.22).z).toBeCloseTo(70, 0);
    expect(at(0.2).facing).toBeCloseTo(1.5 * Math.PI);
    expect(at(THROWN.fly - 0.03).lean).toBeLessThan(-5.5);
    expect(at(THROWN.fly + 0.02)).toMatchObject({ pose: 'lie', z: 0, lean: 0 });
    // still sliding after it landed, slower and slower, less than a tile a frame
    expect(at(0.5).step).toBeGreaterThan(at(0.7).step);
    expect(at(0.7).step).toBeGreaterThan(0.5);
    expect(Math.max(...f.map((x) => x.step))).toBeLessThan(20);
    expect(at(0.9).pose).toBe('getup');
    expect(at(1.01).flies).toBe(false);
    expect(at(1.01).step).toBeLessThan(6);
  });

  it('no further than 60 units between two frames at 30 a second; asked for less motion, it does not turn over', () => {
    expect(Math.max(...flight(30).map((x) => x.step))).toBeLessThan(60);
    expect(flight(60, true).every((x) => x.lean === 0)).toBe(true);
  });
});
