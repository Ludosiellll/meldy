/**
 * The place of «Полоса препятствий»: a track between rails from the start line to the gates, a pen behind each gate
 * with a floor that springs up, bars that turn, balls that roll, and the far wall the boss stands on. It draws what it
 * is told; where a bar or a ball is at a moment is the course's business (lib/live/move/course.ts).
 */
import * as THREE from 'three';
import { rng, type MoveMap } from '../arenaPlan';
import { UNITS } from '../internal/crowd';
import { toon } from '../internal/materials';
import { merged, painted, Place, type WorldTools } from '../internal/place';
import type { CameraSpec, PropBatch, PropSpot, World } from '../types';
import { Letters, LETTERS } from './letters';

/** What the track is laid by: the server's map (pens are its zones) and the bars' posts, `[x, y, …]`. */
export interface TrackCourse {
  map: MoveMap;
  bars: ReadonlyArray<readonly number[]>;
}

const BARS = 5;
const BALLS = 8;
const RAILS = 90;
/** Radius of a ball and half the length of a bar, map units. */
const BALL_R = 78;
const BAR_R = 186;
/** From a pen's far end to its gate, map units. */
const PEN = 360;
const WALL_TOP = 255;
/** Middle of the letters over the gates. */
const LETTER_Z = 232;
const FOLD = (80 * Math.PI) / 180;
const BAR_TINTS = ['#ff4d5e', '#ffc531', '#4d8dff', '#ffc531', '#ff4d5e'];
const BALL_TINTS = ['#ff4d5e', '#ffc531', '#36c47c', '#4d8dff'];
const RAIL_TINTS = ['#ec5d5f', '#29a8e0'];

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _pivot = new THREE.Matrix4();

export class TrackWorld extends Place implements World {
  readonly id = 'track';
  readonly light = 'day';
  readonly stage = { x: 600, y: 120, z: WALL_TOP };
  /** The gates and the boss over them, from in front. */
  readonly camera: CameraSpec = { eye: { x: 600, y: 2650, z: 1180 }, target: { x: 600, y: 620, z: 0 }, fov: 38, shift: { x: 0, y: 0.06 } };
  private readonly ground: THREE.Mesh;
  private readonly rope_: THREE.Mesh;
  private readonly plates: THREE.InstancedMesh;
  private readonly letters = new Letters(1.9);
  private readonly bars: PropBatch;
  private readonly balls: PropBatch;
  /** Laid once a round. */
  private readonly narrow: PropBatch;
  private readonly wide: PropBatch;
  private readonly rails: PropBatch;
  private readonly flags: PropBatch;
  private readonly nature: { batch: PropBatch; count: number; near: number }[];
  private course: TrackCourse | null = null;
  private pens: { x: number; w: number; y: number }[] = [];
  private readonly flip = new Float32Array(LETTERS);
  private readonly shake = new Float32Array(LETTERS);
  /** The one place handed to the batches each frame. */
  private readonly at: PropSpot = { x: 0, y: 0 };

  constructor(tools: WorldTools) {
    super('track', tools.shared);
    const { ramp } = tools;
    const props = (...args: Parameters<WorldTools['props']['create']>) => this.own(tools.props.create(args[0], args[1], args[2], this.group));
    this.ground = this.add(new THREE.BufferGeometry(), toon('#ffffff', ramp, { vertexColors: true }), 'ground');
    this.rope_ = this.add(new THREE.BoxGeometry(23.2, 0.09, 0.09), toon('#fff6e0', ramp), 'rope');
    this.plates = this.own(new THREE.InstancedMesh(this.own(new THREE.BoxGeometry(1, 0.3, 1).translate(0, -0.15, -0.5)), this.own(toon('#ffffff', ramp)), LETTERS));
    this.plates.frustumCulled = false;
    this.plates.count = 0;
    this.plates.name = 'plates';
    this.group.add(this.plates, this.own(this.letters).mesh);
    this.bars = props('swiper', BARS, { outline: true, shadow: 1.2 });
    this.balls = props('ball', BALLS, { outline: true, shadow: 1.5 });
    this.narrow = props('arch', LETTERS, { outline: true });
    this.wide = props('arch-wide', 3, { outline: true });
    this.rails = props('railing', RAILS);
    this.flags = props('flag', 2, { outline: true });
    this.nature = (
      [['tree-round', 8, 330, 1.9], ['tree-tall', 6, 420, 2.2], ['tree-pine', 8, 300, 1.4], ['rock', 4, 260, 2], ['bush', 5, 150, 0.9]] as const
    ).map(([id, count, near, shadow]) => ({ batch: props(id, count, { shadow }), count, near }));
    for (let i = 0; i < BALLS; i++) this.balls.set(i, null);
    for (let i = 0; i < BARS; i++) this.bars.set(i, null);
  }

  /** Once a round, before it is seen: the length of the course, the pens and their letters. */
  lay(course: TrackCourse, letters: readonly string[], colours: readonly string[]): void {
    this.course = course;
    const { map } = course;
    const zones = map.zones ?? [];
    const n = Math.min(LETTERS, zones.length);
    const gate = (zones[0]?.rect[1] ?? 0) + PEN;
    this.pens = zones.slice(0, n).map(({ rect: [x, y, w] }) => ({ x: x + w / 2, w, y }));
    this.ground.geometry.dispose();
    this.ground.geometry = groundGeometry(map, gate, this.pens[0]?.y ?? 0);
    this.rope_.position.set(map.w / 2 / UNITS, 0.9, (map.h - 200) / UNITS);
    this.letters.lay(letters.slice(0, n), colours);
    this.plates.count = n;
    const colour = new THREE.Color();
    const wide = n <= 3;
    this.pens.forEach((pen, i) => {
      this.plates.setColorAt(i, colour.set(colours[i % colours.length]));
      const arch = { x: pen.x, y: gate, tint: colours[i % colours.length] };
      if (wide) this.wide.set(i, arch);
      else this.narrow.set(i, arch);
      this.flip[i] = this.shake[i] = 0;
      this.letters.set(i, pen.x, gate - 10, LETTER_Z, 1, 0.12);
    });
    if (this.plates.instanceColor) this.plates.instanceColor.needsUpdate = true;
    this.wide.commit(wide ? n : 0);
    this.narrow.commit(wide ? 0 : n);
    this.layRails(map, gate);
    this.layNature(map, gate);
    for (let i = 0; i < BARS; i++) this.bar(i, i * 0.8, 0);
    for (let i = 0; i < BALLS; i++) this.balls.set(i, null);
  }

  /** A rail every two metres down both sides and between the pens, red and blue in turn. */
  private layRails(map: MoveMap, gate: number): void {
    let k = 0;
    const rail = (x: number, y: number, turn: number) => {
      if (k < RAILS) this.rails.set(k, { x, y, turn, tint: RAIL_TINTS[Math.floor(y / 100) % 2] });
      k++;
    };
    for (let y = this.pens[0]?.y + 50; y < map.h - 40; y += 100) {
      rail(8, y, Math.PI / 2);
      rail(map.w - 8, y, -Math.PI / 2);
    }
    for (let i = 1; i < this.pens.length; i++) {
      const x = (this.pens[i - 1].x + this.pens[i - 1].w / 2 + this.pens[i].x - this.pens[i].w / 2) / 2;
      for (let y = gate - PEN + 50; y < gate; y += 100) rail(x, y, Math.PI / 2);
    }
    this.rails.commit(Math.min(k, RAILS));
    [-1, 1].forEach((side, i) => this.flags.set(i, { x: map.w / 2 + side * (map.w / 2 + 45), y: map.h - 200, turn: side < 0 ? 0 : Math.PI }));
    this.flags.commit();
  }

  /** Trees, rocks and bushes along both sides: the same ones every time. */
  private layNature(map: MoveMap, gate: number): void {
    const random = rng(7);
    for (const { batch, count, near } of this.nature) {
      for (let i = 0; i < count; i++) {
        const out = near + random() * 520;
        const y = gate - 420 + ((i + random() * 0.8) / count) * (map.h - gate + 420);
        batch.set(i, { x: i % 2 ? map.w + out : -out, y, turn: random() * 6.28, scale: 0.85 + random() * 0.4 });
      }
      batch.commit();
    }
  }

  /** A bar at the map angle `angle`, as the room counts it; `up01`: folded up out of the way. */
  bar(i: number, angle: number, up01: number): void {
    const post = this.course?.bars[i];
    if (!post || i >= BARS) {
      this.bars.set(i, null);
      return;
    }
    const { at } = this;
    at.x = post[0];
    at.y = post[1];
    at.turn = -angle;
    at.roll = FOLD * up01;
    // the lower arm must not go into the floor
    at.z = Math.max(0, BAR_R * Math.sin(FOLD * up01) - 40);
    at.tilt = at.squash = 0;
    at.tint = BAR_TINTS[i];
    this.bars.set(i, at);
  }

  /** A ball, `z` the height of its lowest point; `spin` how far it has rolled to the viewer, radians. */
  ball(slot: number, x: number, y: number, z: number, spin: number, squash: number): void {
    const { at } = this;
    at.x = x;
    at.y = y;
    at.z = z + BALL_R * (1 - squash);
    at.turn = at.roll = 0;
    at.tilt = spin;
    at.squash = squash;
    at.tint = BALL_TINTS[slot % BALL_TINTS.length];
    this.balls.set(slot, at);
  }

  noBall(slot: number): void {
    this.balls.set(slot, null);
  }

  /** The rope at the start: 0 across the track, 1 on the ground. */
  rope(k01: number): void {
    this.rope_.position.y = 0.05 + 0.85 * (1 - k01);
  }

  /** The floor of a pen turned up about its front edge by `angle` radians, trembling by `shake01`. */
  plate(i: number, angle: number, shake01: number): void {
    this.flip[i] = angle;
    this.shake[i] = shake01;
  }

  letter(i: number, scale: number): void {
    const pen = this.pens[i];
    if (pen) this.letters.set(i, pen.x, pen.y + PEN - 10, LETTER_Z, scale, 0.12);
  }

  update(_dt: number, now: number): void {
    this.pens.forEach((pen, i) => {
      const s = this.shake[i];
      _p.set(pen.x / UNITS, 0.04 + 0.03 * s * Math.sin(now * 88 + i * 2.1), (pen.y + PEN) / UNITS);
      _e.set(this.flip[i] + 0.006 * s * Math.sin(now * 71 + i), 0, 0.004 * s * Math.sin(now * 80 + i));
      _m.compose(_p, _q.setFromEuler(_e), _s.set(1, 1, 1)).multiply(_pivot.makeScale(pen.w / UNITS, 1, PEN / UNITS));
      this.plates.setMatrixAt(i, _m);
    });
    this.plates.instanceMatrix.needsUpdate = true;
    this.bars.commit();
    this.balls.commit();
  }

  override dispose(): void {
    super.dispose();
    this.ground.geometry.dispose();
  }
}

/** The still ground in one mesh: grass, the track with its stripes, the start line, the pit under the pens, the wall. */
function groundGeometry(map: MoveMap, gate: number, penTop: number): THREE.BufferGeometry {
  const w = map.w / UNITS;
  const mid = w / 2;
  const top = penTop / UNITS;
  const end = map.h / UNITS;
  const parts: THREE.BufferGeometry[] = [];
  const flat = (x: number, z: number, sx: number, sz: number, y: number, colour: string) =>
    parts.push(painted(new THREE.PlaneGeometry(sx, sz).rotateX(-Math.PI / 2).translate(x, y, z), colour));
  const box = (x: number, y: number, z: number, sx: number, sy: number, sz: number, colour: string) => parts.push(painted(new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z), colour));
  flat(mid, end / 2, 190, 220, -0.25, '#56b56a');
  const from = gate / UNITS;
  flat(mid, (from + end + 6) / 2, w, end + 6 - from, 0, '#5d6bd0');
  for (let z = from + 3; z < end + 3; z += 6) flat(mid, z, w, 3, 0.012, '#6876dc');
  // the start line: two rows of squares
  const line = (map.h - 200) / UNITS;
  for (let k = 0; k < 24; k++) for (let row = 0; row < 2; row++) flat((k + 0.5) * (w / 24), line + row, w / 24, 1, 0.024, (k + row) % 2 ? '#23213f' : '#f6f4ff');
  flat(mid, (top + from) / 2, w, from - top, -0.22, '#22204c');
  box(mid, WALL_TOP / UNITS / 2 - 0.3, top / 2, w + 3, WALL_TOP / UNITS + 0.6, top, '#3a3f9e');
  box(mid, WALL_TOP / UNITS - 0.1, top + 0.05, w + 3.2, 0.5, 0.5, '#ffd34d');
  return merged(parts);
}
