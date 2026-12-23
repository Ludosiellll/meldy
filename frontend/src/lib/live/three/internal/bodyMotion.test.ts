import { describe, expect, it } from 'vitest';
import { BodyMotion, DIP_LAND, DIP_STEP, footDown, gaitAt, gaitRate } from './bodyMotion';

/** Runs `seconds` at `fps`; `at(t)` says the speed, the height and whether it falls. */
function play(m: BodyMotion, seconds: number, fps: number, at: (t: number) => { v?: number; z?: number; fall?: boolean }, each?: () => void): void {
  const n = Math.round(seconds * fps);
  for (let i = 1; i <= n; i++) {
    const { v = 0, z = 0, fall = false } = at(i / fps);
    m.step(1 / fps, v, z, fall);
    each?.();
  }
}

describe('the pace of a run', () => {
  it('keeps the feet with the ground between the slowest and the fastest look of a clip', () => {
    expect(gaitRate('run', 215)).toBe(1);
    expect(gaitRate('run', 260)).toBeCloseTo(1.21, 2);
    expect(gaitRate('run', 30)).toBe(0.6);
    expect(gaitRate('run', 900)).toBe(1.35);
  });

  it('jogs below 110 units a second and does not flicker at the edge', () => {
    expect(gaitAt(109, false)).toBe('jog');
    expect(gaitAt(120, true)).toBe('jog');
    expect(gaitAt(120, false)).toBe('run');
    expect(gaitAt(131, true)).toBe('run');
  });

  it('counts each footfall once, over the end of the clip too', () => {
    const feet: number[] = [];
    let turn = 0;
    for (let i = 0; i < 300; i++) {
      const next = (turn + 0.031) % 1;
      const foot = footDown('run', turn, next);
      if (foot) feet.push(foot);
      turn = next;
    }
    // 9.3 turns of the clip: left and right in turn
    expect(feet.length).toBeGreaterThanOrEqual(18);
    expect(feet.length).toBeLessThanOrEqual(19);
    feet.forEach((f, i) => i > 0 && expect(f).toBe(-feet[i - 1]));
  });
});

describe('the body on the move', () => {
  it('turns the short way in about 0.3 s, without going past', () => {
    const m = new BodyMotion(0.2, false);
    m.turnTo(3, true);
    m.turnTo(-3, false);
    let most = 0;
    play(m, 0.3, 60, () => ({}), () => (most = Math.max(most, m.yaw)));
    expect(m.yaw).toBeGreaterThan(3.2);
    expect(most).toBeLessThanOrEqual(2 * Math.PI - 3 + 1e-6);
    expect(Math.abs(m.yaw - (2 * Math.PI - 3))).toBeLessThan(0.03);
  });

  it('leans into the start, stays a little forward, leans back to stop, and ends upright', () => {
    const m = new BodyMotion(0.2, false);
    let start = 0;
    play(m, 0.4, 60, () => ({ v: 260 }), () => (start = Math.max(start, m.lean)));
    play(m, 1, 60, () => ({ v: 260 }));
    const run = m.lean;
    expect(run).toBeCloseTo(0.05, 2);
    expect(start).toBeGreaterThan(run + 0.02);
    let back = 0;
    play(m, 0.4, 60, () => ({ v: 0 }), () => (back = Math.min(back, m.lean)));
    expect(back).toBeLessThan(-0.02);
    play(m, 1, 60, () => ({ v: 0 }));
    expect(m.lean).toBeCloseTo(0, 2);
  });

  it('banks into a bend, never over the most', () => {
    const m = new BodyMotion(0.2, false);
    let yaw = 0;
    play(m, 0.6, 60, () => ({ v: 260 }), () => m.turnTo((yaw += 3 / 60), false));
    // it turns to its left and leans to its left
    expect(m.roll).toBeLessThan(-0.08);
    for (let i = 0; i < 60; i++) {
      m.turnTo((yaw += 0.5), false);
      m.step(1 / 60, 260, 0, false);
      expect(Math.abs(m.roll)).toBeLessThanOrEqual(0.2201);
    }
  });

  it('dips as deep as asked, on a landing more than on a start, and settles', () => {
    const land = new BodyMotion(0.2, false);
    play(land, 0.48, 120, (t) => ({ z: Math.max(0, 60 * Math.sin(Math.PI * Math.min(1, t / 0.49))) }));
    let deep = 0;
    let landings = 0;
    for (let i = 0; i < 120; i++) {
      land.step(1 / 120, 0, 0, false);
      deep = Math.max(deep, land.dip);
      if (land.landed > 0) landings++;
    }
    expect(landings).toBe(1);
    expect(deep).toBeCloseTo(DIP_LAND, 1);
    expect(land.dip).toBeCloseTo(0, 2);
    const start = new BodyMotion(0.2, false);
    deep = 0;
    play(start, 0.5, 120, () => ({ v: 200 }), () => (deep = Math.max(deep, start.dip)));
    expect(deep).toBeCloseTo(DIP_STEP, 1);
  });

  it('tumbles down a pit, each its own way, and stands straight when it is back', () => {
    const leans = [0.1, 0.35, 0.6, 0.85].map((seed) => {
      const m = new BodyMotion(seed, false);
      play(m, 0.6, 60, (t) => ({ z: -400 * t * t, fall: true }));
      expect(Math.abs(m.tumbleLean)).toBeGreaterThan(0.4);
      expect(Math.abs(m.tumbleLean)).toBeLessThan(1.6);
      const turned = m.tumbleLean;
      m.step(1 / 60, 0, 0, false);
      expect(m.tumbleLean).toBe(0);
      return turned.toFixed(2);
    });
    expect(new Set(leans).size).toBe(4);
  });

  it('moves the same at 60 and at 12 frames a second', () => {
    const at = (t: number) => ({ v: t < 0.5 ? 260 : 0 });
    const a = new BodyMotion(0.2, false);
    const b = new BodyMotion(0.2, false);
    for (const [m, fps] of [[a, 60], [b, 12]] as const) {
      m.turnTo(2, false);
      play(m, 1, fps, at);
    }
    expect(b.yaw).toBeCloseTo(a.yaw, 4);
    expect(b.lean).toBeCloseTo(a.lean, 1);
    expect(Math.abs(b.dip)).toBeLessThan(0.05);
  });

  it('only turns when the system asks for less motion', () => {
    const m = new BodyMotion(0.2, true);
    m.turnTo(1, false);
    play(m, 1, 60, (t) => ({ v: 260, z: t < 0.5 ? 30 : -50, fall: t > 0.5 }));
    expect(m.yaw).toBeCloseTo(1, 3);
    expect([m.lean, m.roll, m.dip, m.tumbleLean, m.tumbleRoll]).toEqual([0, 0, 0, 0, 0]);
  });
});
