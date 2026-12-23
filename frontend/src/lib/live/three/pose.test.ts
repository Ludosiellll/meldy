import { describe, expect, it } from 'vitest';
import {
  BAKE_FPS, FADE_INTO_RUN_S, FADE_LYING_S, FADE_OUT_OF_RUN_S, FADE_S, POSES, PoseMachine, UPPER_IN_S, UPPER_OUT_S, UpperPose, bakedRows, clipFrame,
  type BakedClip, type Pose,
} from './pose';

const DUR: Partial<Record<Pose, number>> = { run: 0.8, sprint: 0.8, jump: 1.17, cheer: 1.67, hit: 0.87, lie: 0.8, wave: 1.3, land: 0.67, getup: 2.33, throw: 1.37, nod: 0.67 };
const FRAME = 1 / 60;

function layout(): Record<Pose, BakedClip> {
  const out = {} as Record<Pose, BakedClip>;
  let row = 0;
  for (const p of POSES) {
    const d = DUR[p] ?? 1.07;
    out[p] = { row, rows: bakedRows(d), duration: d };
    row += out[p].rows;
  }
  return out;
}

describe('baked clip frames', () => {
  it('needs one row per 1/30 s plus the end', () => {
    expect(bakedRows(1)).toBe(31);
    expect(bakedRows(0.8)).toBe(25);
    expect(bakedRows(1.07)).toBe(34);
  });

  it('wraps a loop and stops a one-shot on its last frame, never past the rows it has', () => {
    const c: BakedClip = { row: 100, rows: bakedRows(1), duration: 1 };
    expect(clipFrame(c, 0, true)).toBe(100);
    expect(clipFrame(c, 0.5, true)).toBeCloseTo(115);
    expect(clipFrame(c, 1.25, true)).toBeCloseTo(107.5);
    expect(clipFrame(c, 5, false)).toBeLessThan(100 + c.rows - 1);
    expect(clipFrame(c, 5, false)).toBeGreaterThan(100 + c.rows - 1.01);
    expect(clipFrame(c, -1, false)).toBe(100);
    // the frame after the one shown (row + 1) is always a baked row
    for (let t = 0; t < 3; t += 0.013) {
      expect(Math.floor(clipFrame(c, t, true)) + 1).toBeLessThan(100 + c.rows);
      expect(Math.floor(clipFrame(c, t, false)) + 1).toBeLessThan(100 + c.rows);
    }
    expect(BAKE_FPS).toBe(30);
  });
});

describe('the pose machine', () => {
  it('starts idle at its phase and loops', () => {
    const clips = layout();
    const m = new PoseMachine(clips, 0.5);
    expect(m.pose).toBe('idle');
    expect(m.weight).toBe(1);
    expect(m.frame).toBeCloseTo(clips.idle.row + 0.5 * 1.07 * BAKE_FPS, 3);
    m.step(1.07);
    expect(m.frame).toBeCloseTo(clips.idle.row + 0.5 * 1.07 * BAKE_FPS, 3);
  });

  it('counts a switch and lets the new clip take over: quickly into a run, slowly out of it', () => {
    const m = new PoseMachine(layout());
    for (const [pose, seconds] of [['run', FADE_INTO_RUN_S], ['idle', FADE_OUT_OF_RUN_S], ['cheer', FADE_S]] as const) {
      const before = m.switches;
      m.set(pose);
      expect(m.switches).toBe(before + 1);
      expect(m.weight).toBe(0);
      m.step(seconds / 2);
      expect(m.weight).toBeCloseTo(0.5);
      m.step(seconds / 2 + 1e-6);
      expect(m.weight).toBe(1);
    }
  });

  it('takes its time between lying and standing, but not at the end of a rise: it stands by then', () => {
    const clips = layout();
    const m = new PoseMachine(clips);
    const half = () => {
      m.step(FADE_LYING_S / 2);
      return m.weight;
    };
    m.set('lie');
    m.step(1);
    m.set('run');
    expect(half()).toBeCloseTo(0.5);
    m.set('getup');
    expect(half()).toBeCloseTo(0.5);
    m.step(clips.getup.duration);
    expect(m.pose).toBe('run');
    m.step(FADE_INTO_RUN_S);
    expect(m.weight).toBe(1);
  });

  it('does not restart the pose already shown', () => {
    const m = new PoseMachine(layout());
    m.set('run');
    m.step(0.3);
    m.set('run');
    expect(m.t).toBeCloseTo(0.3);
  });

  it('goes from a run to a jog in the middle of the step', () => {
    const clips = layout();
    const m = new PoseMachine(clips);
    m.set('run');
    m.step(clips.run.duration * 0.6);
    m.set('jog');
    expect(m.turn).toBeCloseTo(0.6);
  });

  it('plays at the rate it is told, and fades in real seconds all the same', () => {
    const m = new PoseMachine(layout());
    m.set('run');
    m.rate = 0.5;
    m.step(FADE_INTO_RUN_S);
    expect(m.t).toBeCloseTo(FADE_INTO_RUN_S / 2);
    expect(m.weight).toBe(1);
  });

  it('plays a hit to its end even when run is asked every frame, then runs', () => {
    const m = new PoseMachine(layout());
    m.set('run');
    m.step(0.2);
    m.set('hit');
    for (let i = 0; i < 40; i++) {
      m.set('run');
      m.step(FRAME);
      expect(m.pose).toBe('hit');
    }
    m.step(0.3);
    expect(m.pose).toBe('run');
  });

  it('runs out of a landing at once: feet must not slide', () => {
    const m = new PoseMachine(layout());
    m.set('land');
    m.step(0.1);
    m.set('idle');
    expect(m.pose).toBe('land');
    m.set('run');
    expect(m.pose).toBe('run');
  });

  it('goes back to idle after a jump when nothing else was asked', () => {
    const m = new PoseMachine(layout());
    m.set('jump');
    m.step(1.2);
    expect(m.pose).toBe('idle');
  });

  it('lets a fall cut a hit short: the floor is gone', () => {
    const m = new PoseMachine(layout());
    m.set('hit');
    m.step(0.1);
    m.set('fall');
    expect(m.pose).toBe('fall');
  });

  it('keeps lie on its last frame until another pose', () => {
    const clips = layout();
    const m = new PoseMachine(clips);
    m.set('lie');
    m.step(5);
    expect(m.pose).toBe('lie');
    expect(m.frame).toBeGreaterThan(clips.lie.row + clips.lie.rows - 1.01);
    m.set('lie');
    expect(m.t).toBe(5);
    m.set('idle');
    expect(m.pose).toBe('idle');
  });

  it('ignores a step of zero, negative or NaN seconds', () => {
    const m = new PoseMachine(layout());
    m.step(0);
    m.step(-1);
    m.step(Number.NaN);
    expect(m.t).toBe(0);
  });
});

describe('the second pose of the arms', () => {
  const play = (u: UpperPose, pose: Pose | null, seconds: number) => {
    for (let t = 0; t < seconds - 1e-9; t += FRAME) {
      u.play(pose);
      u.step(FRAME);
    }
  };

  it('comes in, plays once though it is asked every frame, and lets go by itself', () => {
    const u = new UpperPose(layout());
    play(u, 'throw', UPPER_IN_S + FRAME);
    expect(u.weight).toBe(1);
    play(u, 'throw', 3);
    expect(u.starts).toBe(1);
    expect(u.pose).toBeNull();
    expect(u.weight).toBe(0);
  });

  it('a throw is faster than its clip unless the caller says how fast', () => {
    const pace = (rate?: number) => {
      const u = new UpperPose(layout());
      u.play('throw', rate);
      const from = u.t;
      u.step(FRAME);
      return (u.t - from) / FRAME;
    };
    expect(pace()).toBeCloseTo(1.5);
    expect(pace(1)).toBeCloseTo(1);
  });

  it('starts again after null', () => {
    const u = new UpperPose(layout());
    play(u, 'throw', 0.3);
    play(u, null, FRAME);
    play(u, 'throw', 0.1);
    expect(u.starts).toBe(2);
    expect(u.weight).toBeGreaterThan(0.9);
  });

  it('holds a loop until it is let go', () => {
    const u = new UpperPose(layout());
    play(u, 'cheer', 5);
    expect(u.weight).toBe(1);
    play(u, null, UPPER_OUT_S + 2 * FRAME);
    expect(u.pose).toBeNull();
  });
});
