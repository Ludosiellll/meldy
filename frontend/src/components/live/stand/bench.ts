/**
 * The projector drawn by hand, for the scripts (scripts/stand-local.mjs): the cost of a frame measured, and one frame
 * at a time for a recording on a machine too slow for real time. Reaches into the kit's view on purpose: nothing of
 * this is needed on a lesson.
 */
import type { Kit, View } from '../../../lib/live/three';

export interface Stat {
  mean: number;
  p50: number;
  p95: number;
  max: number;
}

export interface Bench {
  frames: number;
  total: Stat;
  scene: Stat;
  kitAndDraw: Stat;
  update: Stat;
  draw: Stat;
  drawCalls: number;
}

type OpenView = View & {
  renderOnce(dt: number): void;
  renderer: { getContext(): WebGL2RenderingContext; info: { render: { calls: number } } };
};

function stat(list: number[]): Stat {
  const s = list.slice().sort((a, b) => a - b);
  const at = (q: number) => s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? 0;
  return { mean: s.reduce((a, b) => a + b, 0) / Math.max(1, s.length), p50: at(0.5), p95: at(0.95), max: s[s.length - 1] ?? 0 };
}

/** Exactly one frame, `dt` seconds after the last one (the loop is stopped). */
export function drawFrame(kit: Kit, view: View, scene: (dt: number, now: number) => void, dt: number): void {
  scene(dt, kit.now());
  kit.update(dt);
  (view as OpenView).renderOnce(dt);
}

/**
 * `frames` frames back to back with the loop stopped, each after waiting for the GPU: the scene's own work
 * (positions, poses, timer, counts), the kit's update, handing the draw calls over. Milliseconds of JavaScript.
 */
export function benchFrames(kit: Kit, view: View, scene: (dt: number, now: number) => void, frames: number): Bench {
  const { renderer } = view as OpenView;
  const gl = renderer.getContext();
  const parts = { total: [] as number[], scene: [] as number[], update: [] as number[], draw: [] as number[] };
  const dt = 1 / 60;
  for (let i = 0; i < frames; i++) {
    gl.finish();
    const t0 = performance.now();
    scene(dt, kit.now());
    const t1 = performance.now();
    kit.update(dt);
    const t2 = performance.now();
    (view as OpenView).renderOnce(dt);
    const t3 = performance.now();
    parts.scene.push(t1 - t0);
    parts.update.push(t2 - t1);
    parts.draw.push(t3 - t2);
    parts.total.push(t3 - t0);
  }
  return {
    frames,
    total: stat(parts.total),
    scene: stat(parts.scene),
    kitAndDraw: stat(parts.total.map((t, i) => t - parts.scene[i])),
    update: stat(parts.update),
    draw: stat(parts.draw),
    drawCalls: renderer.info.render.calls,
  };
}
