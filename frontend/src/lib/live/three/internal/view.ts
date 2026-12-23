/**
 * The renderer on a canvas: camera, frame loop, adaptive quality, pause while the tab is hidden, and the numbers the
 * perf harness reads.
 */
import * as THREE from 'three';
import { QUALITY_LEVELS, QualityGovernor } from '../quality';
import type { MoveMap } from '../arenaPlan';
import { floorRect, impactOf, stageOf } from '../arenaPlan';
import type { CameraPlace, CameraSpec, FrameStats, ViewOptions } from '../types';
import { Breath } from '../breathe';
import { prefersLessMotion } from './calm';
import type { KitImpl } from './game3d';
import { UNITS } from './crowd';

const HISTORY = 240;
const _v = new THREE.Vector3();
type Point3 = { x: number; y: number; z: number };
const NO_SHIFT = { x: 0, y: 0 };

function percentile(values: Float32Array, n: number, p: number, scratch: Float32Array): number {
  if (n === 0) return 0;
  scratch.set(values.subarray(0, n));
  const sorted = scratch.subarray(0, n).sort();
  return sorted[Math.min(n - 1, Math.floor(p * (n - 1) + 0.5))];
}

export class ViewImpl {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 400);
  private readonly governor = new QualityGovernor();
  private auto = true;
  private readonly maxRatio: number;
  private raf = 0;
  private running = false;
  private last = 0;
  private onFrame: ((dt: number, now: number) => void) | null = null;
  private readonly observer: ResizeObserver | null;
  private readonly onVisibility: () => void;
  private readonly frameMs = new Float32Array(HISTORY);
  private readonly cpuMs = new Float32Array(HISTORY);
  private readonly scratch = new Float32Array(HISTORY);
  private filled = 0;
  private at = 0;
  private shakeLeft = 0;
  private shakeStrength = 0;
  private readonly base = { eye: new THREE.Vector3(), target: new THREE.Vector3() };
  /** The arena the camera keeps whole at every size of the canvas; null: it stands where it was put. */
  private fitTo: CameraSpec | null = null;
  /** The lens shift of an eye/target camera, shares of the view (CameraSpec.shift). */
  private readonly shift = { x: 0, y: 0 };
  /** Least ms between two drawn frames (setMaxFps; 0: every animation frame). */
  private minGap = 0;
  private lastCalls = 0;
  private lastTris = 0;
  private width = 1;
  private height = 1;
  private disposed = false;

  constructor(
    private readonly kit: KitImpl,
    readonly canvas: HTMLCanvasElement,
    options: ViewOptions = {},
  ) {
    this.maxRatio = options.maxPixelRatio ?? 1.5;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: options.antialias ?? true,
      alpha: options.transparent ?? false,
      preserveDrawingBuffer: options.preserveDrawingBuffer ?? false,
      powerPreference: 'high-performance',
    });
    if (!this.renderer.capabilities.isWebGL2) throw new Error('WebGL 2 is needed for the 3D games');
    // WebGL drawn by the CPU (no GPU, or one the browser blocks: SwiftShader, llvmpipe) gave the projector 2–3 frames a
    // second at the best quality: the 2D board instead, which holds 60 (speed audit 07.11, PERF-5). A pinned quality
    // (?q=0…5, a recording on a CPU-only browser) keeps 3D on purpose.
    if (typeof options.quality !== 'number' && softwareRenderer(this.renderer)) {
      this.renderer.dispose();
      throw new Error('WebGL runs without a GPU here: the 2D board instead');
    }
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setClearColor(0x000000, options.transparent ? 0 : 1);
    if (typeof options.quality === 'number') this.setQuality(options.quality);
    if (options.maxFps) this.setMaxFps(options.maxFps);
    this.kit.tags.scale = options.tagScale ?? 1;
    this.kit.tags.tall = options.tagPx ?? null;
    this.kit.tags.declutter = options.tagDeclutter ?? true;
    if (options.tagHeight !== undefined) this.kit.crowd.tagY = options.tagHeight;
    this.observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => this.resize()) : null;
    this.observer?.observe(canvas);
    this.onVisibility = () => {
      if (document.hidden) this.pause();
      else if (this.running) this.resume();
    };
    document.addEventListener('visibilitychange', this.onVisibility);
    this.camera.position.set(0, 10, 20);
    this.camera.lookAt(0, 0, 0);
    this.resize();
  }

  /** Follows the canvas's CSS size; called by a ResizeObserver, call it yourself where there is none. */
  resize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.canvas.clientWidth || this.canvas.width);
    const h = Math.max(1, this.canvas.clientHeight || this.canvas.height);
    this.width = w;
    this.height = h;
    const level = QUALITY_LEVELS[this.governor.level];
    const ratio = Math.min(window.devicePixelRatio || 1, this.maxRatio) * level.scale;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.kit.shared.kitAspect.value = w / h;
    this.kit.tags.setViewport(w, h);
    if (this.fitTo) this.fit();
    else this.applyShift();
  }

  /** The eye/target camera's lens shift for the current size (a view offset; none when there is no shift). */
  private applyShift(): void {
    const { x, y } = this.shift;
    if (x === 0 && y === 0) {
      if (this.camera.view?.enabled) this.camera.clearViewOffset();
      return;
    }
    this.camera.setViewOffset(this.width, this.height, -x * this.width, -y * this.height, this.width, this.height);
  }

  /** Puts the camera in map units: eye and target (x, y on the map, z the height), field of view in degrees. */
  setCamera(spec: CameraSpec): void {
    this.fitTo = spec.arena ? spec : null;
    if (spec.arena) {
      this.fit();
      return;
    }
    this.place(spec.eye ?? { x: 0, y: 1000, z: 500 }, spec.target ?? { x: 0, y: 0, z: 0 }, spec.fov ?? this.camera.fov, spec.shift);
  }

  private place(eye: Point3, target: Point3, fov: number, shift: { x?: number; y?: number } = NO_SHIFT): void {
    this.shift.x = shift.x ?? 0;
    this.shift.y = shift.y ?? 0;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this.applyShift();
    this.base.eye.set(eye.x / UNITS, eye.z / UNITS, eye.y / UNITS);
    this.base.target.set(target.x / UNITS, target.z / UNITS, target.y / UNITS);
    this.placeCamera(0);
  }

  /** Where the camera stands for this spec at the canvas's size now; the camera itself does not move. */
  framing(spec: CameraSpec): CameraPlace {
    if (spec.arena) return this.frameArena(spec, spec.arena);
    const { fov = this.camera.fov, shift = NO_SHIFT } = spec;
    return { eye: spec.eye ?? { x: 0, y: 1000, z: 500 }, target: spec.target ?? { x: 0, y: 0, z: 0 }, fov, shift: { x: shift.x ?? 0, y: shift.y ?? 0 } };
  }

  private fit(): void {
    const { fitTo } = this;
    if (!fitTo?.arena) return;
    const at = this.frameArena(fitTo, fitTo.arena);
    this.place(at.eye, at.target, at.fov, at.shift);
  }

  /** The 3/4 view of the arena from the front: the whole floor and the boss on its stage, as tight as fits. */
  private frameArena(spec: CameraSpec, map: MoveMap): CameraPlace {
    const margins = { top: 0, bottom: 0, left: 0, right: 0, ...(spec.margins ?? {}) };
    // the arena drawn for this map (its floor, its stage), or one made up from the map alone
    const drawn = this.kit.arenas.find((a) => a.impl.map === map)?.impl;
    const arena = drawn ?? { bounds: floorRect(map), stage: stageOf(map), impact: impactOf(map) };
    const b = arena.bounds;
    const X0 = b.x / UNITS;
    const Z0 = b.y / UNITS;
    const W = b.w / UNITS;
    const H = b.h / UNITS;
    const stage = arena.stage;
    const inside = stage.y >= b.y;
    // a stage inside the floor: aim at the floor's middle; one beyond the far edge: a little behind the middle
    const target = new THREE.Vector3(X0 + W / 2, 0, Z0 + H / 2 - (inside ? 0 : H * 0.15));
    const tilt = (Math.min(89, Math.max(5, spec.tilt ?? (Math.atan2(17, 33) * 180) / Math.PI)) * Math.PI) / 180;
    const dir = new THREE.Vector3(0, Math.sin(tilt), Math.cos(tilt));
    const bossTop = this.kit.bosses.length ? this.kit.bosses[0].impl.height + 0.8 : 7.4;
    // the floor's corners (the frame may be cut at the front), the signs' tops and the top of a boss on its stage
    const points = [
      new THREE.Vector3(X0, 0, Z0 + H),
      new THREE.Vector3(X0 + W, 0, Z0 + H),
      new THREE.Vector3(X0, 0, Z0),
      new THREE.Vector3(X0 + W, 0, Z0),
      new THREE.Vector3(stage.x / UNITS, bossTop, stage.y / UNITS),
      new THREE.Vector3(arena.impact.x / UNITS, 0, arena.impact.y / UNITS),
      ...(drawn ? drawn.labelPoints() : []),
    ];
    const lim = { l: -1 + 2 * margins.left, r: 1 - 2 * margins.right, b: -1 + 2 * margins.bottom, t: 1 - 2 * margins.top };
    // as close as the picture fits between the margins; then the lens shifts it to their middle (no tilt changes)
    const fov = spec.fov ?? 38;
    const camera = new THREE.PerspectiveCamera(fov, this.width / this.height, 0.1, 400);
    let dist = Math.max(W, H) * 0.4;
    const box = { x0: 0, x1: 0, y0: 0, y1: 0 };
    for (let k = 0; k < 300; k++) {
      camera.position.copy(target).addScaledVector(dir, dist);
      camera.lookAt(target);
      camera.updateMatrixWorld(true);
      box.x0 = box.y0 = Infinity;
      box.x1 = box.y1 = -Infinity;
      let behind = false;
      for (const p of points) {
        _v.copy(p).project(camera);
        if (_v.z > 1) behind = true;
        box.x0 = Math.min(box.x0, _v.x);
        box.x1 = Math.max(box.x1, _v.x);
        box.y0 = Math.min(box.y0, _v.y);
        box.y1 = Math.max(box.y1, _v.y);
      }
      if (!behind && box.x1 - box.x0 <= lim.r - lim.l && box.y1 - box.y0 <= lim.t - lim.b) break;
      dist *= 1.02;
    }
    // the fog begins behind the floor, wherever the picture's shape puts the camera
    this.kit.light.arenaFog(dist * 1.25, dist * 2.1);
    const eye = camera.position;
    return {
      eye: { x: eye.x * UNITS, y: eye.z * UNITS, z: eye.y * UNITS },
      target: { x: target.x * UNITS, y: target.z * UNITS, z: 0 },
      fov,
      shift: { x: ((lim.l + lim.r) / 2 - (box.x0 + box.x1) / 2) / 2, y: -((lim.b + lim.t) / 2 - (box.y0 + box.y1) / 2) / 2 },
    };
  }

  private placeCamera(dt: number): void {
    this.camera.position.copy(this.base.eye);
    if (this.shakeLeft > 0) {
      this.shakeLeft = Math.max(0, this.shakeLeft - dt);
      const u = 0.8 - this.shakeLeft;
      const a = this.shakeStrength * Math.exp(-u * 5);
      this.camera.position.x += Math.sin(u * 63) * a;
      this.camera.position.y += Math.cos(u * 51) * a;
    }
    this.camera.lookAt(this.base.target);
    this.camera.updateMatrixWorld(true);
  }

  /** A short jolt of the camera (the stomp); none where the system asks for less motion (accessibility audit 07.11, A11Y-6). */
  shake(strength = 0.35): void {
    if (prefersLessMotion()) return;
    this.shakeLeft = 0.8;
    this.shakeStrength = strength * (this.base.eye.distanceTo(this.base.target) / 37);
  }

  /** Draws one frame now (without advancing anything). */
  renderOnce(dt = 0): void {
    if (this.disposed) return;
    this.placeCamera(dt);
    this.kit.prepareRender(this.camera);
    this.renderer.render(this.kit.scene, this.camera);
    this.lastCalls = this.renderer.info.render.calls;
    this.lastTris = this.renderer.info.render.triangles;
  }

  /** One frame: your callback, the kit's update, the draw. What the loop runs; the perf harness calls it directly. */
  frame(dt: number): number {
    const t0 = performance.now();
    if (this.onFrame) this.onFrame(dt, this.kit.now());
    this.kit.update(dt);
    this.renderOnce(dt);
    return performance.now() - t0;
  }

  /** Runs the frame loop (requestAnimationFrame). `onFrame` runs first each frame: move the players there. */
  start(onFrame?: (dt: number, now: number) => void): void {
    this.onFrame = onFrame ?? null;
    this.running = true;
    if (!document.hidden) this.resume();
  }

  stop(): void {
    this.running = false;
    this.pause();
  }

  private resume(): void {
    if (this.raf || this.disposed) return;
    this.last = performance.now();
    this.governor.reset();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const interval = now - this.last;
      // capped: skip this animation frame whole (2 ms of slack for a display's uneven timing)
      if (this.minGap > 0 && interval < this.minGap - 2) return;
      this.last = now;
      // the real time since the last frame, however long: the kit's clock (the stomp, the floor's drop, the poses)
      // keeps the room's pace on a slow machine instead of falling behind it (the room's `floor: up` is real time)
      const dt = interval / 1000;
      const cpu = this.frame(dt);
      this.record(interval, cpu);
      if (this.auto && this.governor.push(interval)) this.applyQuality();
    };
    this.raf = requestAnimationFrame(loop);
  }

  private pause(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private record(interval: number, cpu: number): void {
    this.frameMs[this.at] = interval;
    this.cpuMs[this.at] = cpu;
    this.at = (this.at + 1) % HISTORY;
    if (this.filled < HISTORY) this.filled++;
  }

  /** Records a frame measured outside the loop (the perf harness). */
  recordFrame(interval: number, cpu: number): void {
    this.record(interval, cpu);
  }

  setMaxFps(fps: number): void {
    this.minGap = fps > 0 ? 1000 / fps : 0;
  }

  /** 'auto' lets frame times choose; a number pins a level (0 best … 5 cheapest). */
  setQuality(level: 'auto' | number): void {
    if (level === 'auto') {
      this.auto = true;
      return;
    }
    this.auto = false;
    this.governor.force(level);
    this.applyQuality();
  }

  private applyQuality(): void {
    const level = QUALITY_LEVELS[this.governor.level];
    this.kit.setLook(level.outlines, level.effects);
    this.resize();
  }

  /**
   * Compiles every shader and uploads the textures before the round, so the first frames do not stall. In parts, with
   * the browser's turn between them: the lobby and the phone's buttons answer meanwhile. The parts are drawn into one
   * corner pixel: a world built while the game is on the screen is compiled without a flash of it.
   */
  async warmUp(): Promise<void> {
    const { kit, renderer } = this;
    const { scene } = kit;
    const breath = new Breath();
    for (const part of kit.warmUpParts()) {
      for (const root of part.roots) {
        if (this.disposed) return;
        // the driver compiles beside the page where it can; the draw below then finds the programs ready
        await renderer.compileAsync(root, this.camera, scene);
      }
      if (this.disposed) return;
      renderer.setScissor(0, 0, 1, 1);
      renderer.setScissorTest(true);
      part.show();
      kit.prepareRender(this.camera);
      renderer.render(scene, this.camera);
      part.hide();
      renderer.setScissorTest(false);
      await breath.take();
    }
    this.renderOnce();
  }

  stats(): FrameStats {
    const n = this.filled;
    let fSum = 0;
    let cSum = 0;
    for (let i = 0; i < n; i++) {
      fSum += this.frameMs[i];
      cSum += this.cpuMs[i];
    }
    const level = this.governor.level;
    return {
      frames: n,
      fps: n && fSum > 0 ? (1000 * n) / fSum : 0,
      frameMs: { mean: n ? fSum / n : 0, p95: percentile(this.frameMs, n, 0.95, this.scratch) },
      cpuMs: { mean: n ? cSum / n : 0, p95: percentile(this.cpuMs, n, 0.95, this.scratch) },
      drawCalls: this.lastCalls,
      triangles: this.lastTris,
      quality: level,
      pixelRatio: this.renderer.getPixelRatio(),
      width: this.width,
      height: this.height,
      players: this.kit.crowd.players.length,
    };
  }

  resetStats(): void {
    this.filled = 0;
    this.at = 0;
  }

  dispose(): void {
    if (this.disposed) return;
    this.stop();
    this.disposed = true;
    this.observer?.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

/** Whether the context is drawn by the CPU: SwiftShader, llvmpipe and the like (the renderer's name, where the browser tells it). */
export function softwareRenderer(renderer: Pick<THREE.WebGLRenderer, 'getContext'>): boolean {
  try {
    const gl = renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info') as { UNMASKED_RENDERER_WEBGL: number } | null;
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
    return SOFTWARE_GL.test(name);
  } catch {
    return false;
  }
}

const SOFTWARE_GL = /swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render/i;
