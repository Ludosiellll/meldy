/**
 * The place of «Полоса препятствий»: a padded track in a park from the start to the gates, a pen behind each gate with
 * a floor that springs up, bars that turn, balls that wait on the wall and roll, and the boss's podium up there. It
 * draws what it is told; where a bar or a ball is at a moment is the course's business (lib/live/move/course.ts).
 */
import * as THREE from 'three';
import { rng, type MoveMap } from '../arenaPlan';
import { UNITS } from '../internal/crowd';
import { toon, type SharedUniforms } from '../internal/materials';
import { merged, painted, Place, roundBox, type WorldTools } from '../internal/place';
import type { CameraSpec, PropBatch, PropId, PropSpot, World } from '../types';
import { Letters, LETTERS } from './letters';
import { Bars } from './trackBars';
import { buntingGeometry, groundGeometry, LANDING_R, PODIUM, type GroundPlan } from './trackGround';

/** What the track is laid by: the server's map (pens are its zones) and the bars' posts, `[x, y, …]`. */
export interface TrackCourse {
  map: MoveMap;
  bars: ReadonlyArray<readonly number[]>;
  /** Where the balls come down, map y; without it before the bars. */
  land?: number;
}

/** Drawn at once: the balls that wait and roll on the longest course, and the six of the blow. */
const BALLS = 14;
const LANES = [100, 300, 500, 700, 900, 1100];
const MARKS = 6;
const RAILS = 96;
/** Radius of a ball, map units. */
const BALL_R = 78;
/** From a pen's far end to its gate, map units; how high a gate is; up to so many pens have the wide one. */
const PEN = 360;
const GATE_UP = 200;
const WIDE = 3;
export const WALL_TOP = 185;
const BOSS = { x: 600, y: 120 };
/** The letters hang on the wall's edge, each over its pen: whoever stands in the pen is under it, not behind it. */
const LETTER = { side: 2.3, y: 264, z: 192 };
const BALL_TINTS = ['#ff4d5e', '#ffc531', '#36c47c', '#4d8dff'];
const RAIL_TINTS = ['#ec5d5f', '#29a8e0'];
/** The barrier at the start: across the track, on the floor, down in its slot. */
const ROPE = { up: 0.98, floor: 0.2, slot: -0.32 };
/** The side of a cross on a wrong floor, metres, and how far up the floor it is: over the gate when it is turned up. */
const CROSS = 2.9;
const CROSS_UP = 0.66;

const SKY_TOP = '#2f56b8';
/** Map units a thing of the park keeps for itself, a metre of its shade: crowns may touch, a tree does not grow out of a rock. */
const ROOM = 42;
/** Trees, rocks and bushes: how many, how near to the track and how far out, the radius of their shade. */
const NATURE: readonly (readonly [PropId, number, number, number, number])[] = [
  ['tree-round', 12, 300, 1100, 1.9],
  ['tree-tall', 8, 420, 1200, 2.2],
  ['tree-pine', 14, 280, 1300, 1.4],
  ['rock', 6, 260, 700, 2],
  ['bush', 10, 215, 520, 0.9],
];

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _white = new THREE.Color('#ffffff');
const _pivot = new THREE.Matrix4();

export class TrackWorld extends Place implements World {
  readonly id = 'track';
  readonly light = 'day';
  readonly stage = { ...BOSS, z: WALL_TOP + PODIUM * UNITS };
  /** The gates and the boss over them, from in front. */
  readonly camera: CameraSpec = { eye: { x: 600, y: 2650, z: 1180 }, target: { x: 600, y: 620, z: 0 }, fov: 38, shift: { x: 0, y: 0.06 } };
  private readonly ground: THREE.Mesh;
  private readonly bunting: THREE.Mesh;
  private readonly rope_: THREE.Mesh;
  private readonly plates: THREE.InstancedMesh;
  private readonly crosses: THREE.InstancedMesh;
  private readonly marks: THREE.InstancedMesh;
  private readonly letters = new Letters(LETTER.side);
  private readonly bars: Bars;
  private readonly balls: PropBatch;
  /** Laid once a round. */
  private readonly narrow: PropBatch;
  private readonly wide: PropBatch;
  private readonly rails: PropBatch;
  private readonly flags: PropBatch;
  private readonly nature: { batch: PropBatch; capacity: number; near: number; far: number; room: number }[];
  /** The things along the sides, and which of them are in the picture: the others are not drawn. */
  private readonly rows = new Map<PropBatch, { spots: PropSpot[]; seen: boolean[] }>();
  private pens: { x: number; w: number; y: number }[] = [];
  private colours: readonly string[] = [];
  /** How far each gate has sunk into its slot, 0…1. */
  private readonly sunk = new Float32Array(LETTERS);
  private readonly flip = new Float32Array(LETTERS);
  private readonly shake = new Float32Array(LETTERS);
  private readonly cross_ = new Float32Array(LETTERS);
  private readonly tints = Array.from({ length: LETTERS }, () => new THREE.Color());
  private drawnBalls = 0;
  private drawnMarks = 0;
  /** The one place handed to the batches each frame. */
  private readonly at: PropSpot = { x: 0, y: 0 };

  constructor(tools: WorldTools) {
    super('track', tools.shared);
    const { ramp } = tools;
    const props = (...args: Parameters<WorldTools['props']['create']>) => this.own(tools.props.create(args[0], args[1], args[2], this.group));
    const copies = (geometry: THREE.BufferGeometry, material: THREE.Material, count: number, name: string) => {
      const mesh = this.own(new THREE.InstancedMesh(geometry, this.own(material), count));
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.name = name;
      this.group.add(mesh);
      return mesh;
    };
    this.ground = this.add(new THREE.BufferGeometry(), intoTheSky(toon('#ffffff', ramp, { vertexColors: true })), 'ground');
    this.bunting = this.add(new THREE.BufferGeometry(), inTheWind(toon('#ffffff', ramp, { vertexColors: true, side: THREE.DoubleSide }), tools.shared), 'bunting');
    this.rope_ = this.add(ropeGeometry(), toon('#ffffff', ramp, { vertexColors: true }), 'rope', true);
    this.plates = copies(new THREE.BufferGeometry(), toon('#ffffff', ramp, { vertexColors: true }), LETTERS, 'plates');
    this.crosses = copies(this.own(crossGeometry()), toon('#ffffff', ramp), LETTERS, 'crosses');
    this.marks = copies(this.own(new THREE.RingGeometry(0.8, 1, 32).rotateX(-Math.PI / 2)), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false }), MARKS, 'marks');
    this.group.add(this.own(this.letters).mesh);
    this.bars = this.own(new Bars(tools, this.group));
    this.balls = props('ball', BALLS, { outline: true, shadow: 1.5 });
    this.narrow = props('arch', LETTERS, { outline: true });
    this.wide = props('arch-wide', 3, { outline: true });
    this.rails = props('railing', RAILS);
    this.flags = props('flag', 4, { outline: true });
    this.nature = NATURE.map(([id, capacity, near, far, shadow]) => ({ batch: props(id, capacity, { shadow }), capacity, near, far, room: shadow * ROOM }));
    this.balls.commit(0);
  }

  /** Once a round, before it is seen: the length of the course, the pens and their letters. */
  lay(course: TrackCourse, letters: readonly string[], colours: readonly string[]): void {
    const { map } = course;
    const zones = map.zones ?? [];
    const n = Math.min(LETTERS, zones.length);
    const gate = (zones[0]?.rect[1] ?? 0) + PEN;
    this.pens = zones.slice(0, n).map(({ rect: [x, y, w] }) => ({ x: x + w / 2, w, y }));
    const plan: GroundPlan = {
      width: map.w / UNITS,
      gate: gate / UNITS,
      penTop: (gate - PEN) / UNITS,
      start: (map.h - 200) / UNITS,
      end: (map.h - 20) / UNITS,
      land: (course.land ?? gate + 850) / UNITS,
      lanes: LANES.map((x) => x / UNITS),
      pens: this.pens.map((p) => ({ x: p.x / UNITS, w: p.w / UNITS })),
      colours,
      wallTop: WALL_TOP / UNITS,
      boss: { x: BOSS.x / UNITS, z: BOSS.y / UNITS },
    };
    this.replace(this.ground, groundGeometry(plan));
    this.replace(this.bunting, buntingGeometry(plan));
    this.replace(this.plates, plateGeometry((this.pens[0]?.w ?? 200) / UNITS, PEN / UNITS));
    this.rope_.position.set(map.w / 2 / UNITS, ROPE.up, plan.start - 0.3);
    this.letters.lay(letters.slice(0, n), colours);
    this.plates.count = n;
    this.colours = colours;
    this.pens.forEach((pen, i) => {
      this.tints[i].set(colours[i % colours.length]);
      this.sunk[i] = NaN;
      this.gate(i, 0);
      this.flip[i] = this.shake[i] = this.cross_[i] = 0;
      this.glow(i, 0);
      this.letter(i, 1);
    });
    (n <= WIDE ? this.narrow : this.wide).commit(0);
    this.bars.lay(course.bars);
    this.rows.clear();
    this.layRails(map, gate);
    this.layNature(map, gate);
    this.rope(0);
  }

  private replace(mesh: THREE.Mesh, geometry: THREE.BufferGeometry): void {
    mesh.geometry.dispose();
    mesh.geometry = geometry;
  }

  /** A rail every two metres down both sides, across the start's back and between the pens, red and blue in turn. */
  private layRails(map: MoveMap, gate: number): void {
    const spots: PropSpot[] = [];
    const rail = (x: number, y: number, turn: number, k = Math.floor(y / 100)) => spots.push({ x, y, turn, tint: RAIL_TINTS[k % 2] });
    for (let y = gate - PEN + 50; y < map.h - 40; y += 100) {
      rail(-6, y, Math.PI / 2);
      rail(map.w + 6, y, -Math.PI / 2);
    }
    for (let i = 1; i < this.pens.length; i++) {
      const x = (this.pens[i - 1].x + this.pens[i - 1].w / 2 + this.pens[i].x - this.pens[i].w / 2) / 2;
      for (let y = gate - PEN + 50; y < gate; y += 100) rail(x, y, Math.PI / 2);
    }
    for (let k = 0; k < map.w / 100; k++) rail(50 + k * 100, map.h - 6, Math.PI, k);
    this.stand(this.rails, spots.slice(0, RAILS));
    [-1, 1].forEach((side, i) => {
      const x = map.w / 2 + side * (map.w / 2 + 70);
      const turn = side < 0 ? 0 : Math.PI;
      this.flags.set(i * 2, { x, y: map.h - 215, turn, tint: '#ff4d5e' });
      this.flags.set(i * 2 + 1, { x, y: gate + 20, turn, tint: '#ffc531' });
    });
    this.flags.commit();
  }

  /** Trees, rocks and bushes along both sides: the same ones every time, the small ones near, the woods behind. */
  private layNature(map: MoveMap, gate: number): void {
    const random = rng(7);
    const from = gate - 760;
    const taken: { x: number; y: number; r: number }[] = [];
    for (const { batch, capacity, near, far, room } of this.nature) {
      const spots: PropSpot[] = [];
      for (let i = 0; i < capacity; i++) {
        const y = from + ((i + random() * 0.9) / capacity) * (map.h + 120 - from);
        const at = () => {
          const out = near + random() ** 1.6 * (far - near);
          return i % 2 ? map.w + out : -out;
        };
        const free = (x: number) => taken.every((t) => Math.hypot(t.x - x, t.y - y) > t.r + room);
        let x = at();
        for (let tries = 0; tries < 12 && !free(x); tries++) x = at();
        taken.push({ x, y, r: room });
        spots.push({ x, y, turn: random() * 6.28, scale: 0.85 + random() * 0.45 });
      }
      this.stand(batch, spots);
    }
  }

  /** Puts a batch down and remembers it for seen(). */
  private stand(batch: PropBatch, spots: PropSpot[]): void {
    spots.forEach((s, i) => batch.set(i, s));
    batch.commit(spots.length);
    this.rows.set(batch, { spots, seen: spots.map(() => true) });
  }

  /** What the camera does not see of the rails and the park is not drawn. */
  seen(sees: (x: number, y: number) => boolean): void {
    for (const [batch, { spots, seen }] of this.rows) {
      let changed = false;
      spots.forEach((s, i) => {
        const now = sees(s.x, s.y);
        changed ||= now !== seen[i];
        seen[i] = now;
      });
      if (!changed) continue;
      let n = 0;
      spots.forEach((s, i) => seen[i] && batch.set(n++, s));
      batch.commit(n);
    }
  }

  /**
   * A bar at the map angle `angle`, as the room counts it; `in01`: its arms pulled in, out of the way; `bend`: their ends
   * behind by this much, radians; `jolt`: the drum pressed down, a share of its height.
   */
  bar(i: number, angle: number, in01: number, bend = 0, jolt = 0): void {
    this.bars.set(i, angle, in01, bend, jolt);
  }

  /** One more ball for this frame, `z` the height of its lowest point; `spin`: how far it has rolled to the viewer, radians. */
  ball(tint: number, x: number, y: number, z: number, spin: number, squash: number, scale = 1): void {
    if (this.drawnBalls >= BALLS) return;
    const { at } = this;
    at.x = x;
    at.y = y;
    at.z = z + BALL_R * scale * (1 - squash);
    at.turn = at.roll = 0;
    at.tilt = spin;
    at.squash = squash;
    at.scale = scale;
    at.tint = BALL_TINTS[tint % BALL_TINTS.length];
    this.balls.set(this.drawnBalls++, at);
  }

  /** One more ring for this frame on the track where a ball comes down: `size` 1 fits the ball. */
  mark(tint: number, x: number, y: number, size: number): void {
    if (this.drawnMarks >= MARKS) return;
    _m.compose(_p.set(x / UNITS, 0.05, y / UNITS), _q.identity(), _s.set(LANDING_R * size, 1, LANDING_R * size));
    this.marks.setMatrixAt(this.drawnMarks, _m);
    this.marks.setColorAt(this.drawnMarks++, _c.set(BALL_TINTS[tint % BALL_TINTS.length]).lerp(_white, 0.35));
    if (this.marks.instanceColor) this.marks.instanceColor.needsUpdate = true;
  }

  /** The barrier at the start: 0 across the track, 1 on the floor, 2 down in its slot. */
  rope(k: number): void {
    this.rope_.position.y = k < 1 ? ROPE.up + (ROPE.floor - ROPE.up) * k : ROPE.floor + (ROPE.slot - ROPE.floor) * Math.min(1, k - 1);
    this.rope_.visible = k < 2;
  }

  /** The gate of a pen sunk into the track, 0…1: a phone's own character in the pen is not seen through it. */
  gate(i: number, k: number): void {
    const pen = this.pens[i];
    if (!pen || this.sunk[i] === k) return;
    this.sunk[i] = k;
    const n = this.pens.length;
    const batch = n <= WIDE ? this.wide : this.narrow;
    batch.set(i, { x: pen.x, y: pen.y + PEN, z: -GATE_UP * k, tint: this.colours[i % this.colours.length] });
    batch.commit(n);
  }

  /** The floor of a pen turned up about its front edge by `angle` radians, trembling by `shake01`. */
  plate(i: number, angle: number, shake01: number): void {
    this.flip[i] = angle;
    this.shake[i] = shake01;
  }

  /** The cross on a wrong floor, 0: none. */
  cross(i: number, scale: number): void {
    this.cross_[i] = scale;
  }

  /** The floor of a pen lights up: 0 its own colour, 1 white. */
  glow(i: number, k: number): void {
    this.plates.setColorAt(i, _c.lerpColors(this.tints[i], _white, k));
    if (this.plates.instanceColor) this.plates.instanceColor.needsUpdate = true;
  }

  /** The letter over a pen, `scale` of its size. */
  letter(i: number, scale: number): void {
    const pen = this.pens[i];
    if (pen) this.letters.set(i, pen.x, LETTER.y, LETTER.z, scale, 0.2);
  }

  update(_dt: number, now: number): void {
    this.pens.forEach((pen, i) => {
      const s = this.shake[i];
      _p.set(pen.x / UNITS, 0.03 + 0.03 * s * Math.sin(now * 88 + i * 2.1), (pen.y + PEN) / UNITS);
      _e.set(this.flip[i] + 0.006 * s * Math.sin(now * 71 + i), 0, 0.004 * s * Math.sin(now * 80 + i));
      _m.compose(_p, _q.setFromEuler(_e), _s.setScalar(1));
      this.plates.setMatrixAt(i, _m);
      _m.multiply(_pivot.makeScale(this.cross_[i], this.cross_[i], this.cross_[i]).setPosition(0, 0.03, (-PEN / UNITS) * CROSS_UP));
      this.crosses.setMatrixAt(i, _m);
    });
    this.crosses.count = this.cross_.some((k) => k > 0) ? this.pens.length : 0;
    this.plates.instanceMatrix.needsUpdate = this.crosses.instanceMatrix.needsUpdate = true;
    this.bars.commit();
    this.balls.commit(this.drawnBalls);
    this.marks.count = this.drawnMarks;
    this.marks.instanceMatrix.needsUpdate = true;
    this.drawnBalls = this.drawnMarks = 0;
  }

  override setOutlines(on: boolean): void {
    super.setOutlines(on);
    this.bars.setOutlines(on);
  }

  override dispose(): void {
    super.dispose();
    for (const mesh of [this.ground, this.bunting, this.plates]) mesh.geometry.dispose();
  }
}

/**
 * The far grass goes over into the sky without an edge: its haze is pale over the hills and as deep as the sky (light.ts,
 * `day`) at the top of the picture, where white names and numbers stand on it.
 */
function intoTheSky(material: THREE.MeshToonMaterial): THREE.MeshToonMaterial {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.skyTop = { value: new THREE.Color(SKY_TOP).convertLinearToSRGB() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vHeight;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvHeight = gl_Position.yw;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vHeight;\nuniform vec3 skyTop;')
      .replace('#include <fog_fragment>', `#ifdef USE_FOG
        vec3 haze = mix(fogColor, skyTop, smoothstep(0.35, 1.0, vHeight.x / vHeight.y));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, haze, smoothstep(fogNear, fogFar, vFogDepth));
      #endif`);
  };
  material.customProgramCacheKey = () => 'meldy-into-the-sky';
  return material;
}

/** The pennants' loose corners swing; the geometry says which they are (`flag`). */
function inTheWind(material: THREE.MeshToonMaterial, shared: SharedUniforms): THREE.MeshToonMaterial {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.kitTime = shared.kitTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float flag;\nuniform float kitTime;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x += flag * 0.16 * sin(kitTime * 3.1 + position.z * 0.9);\ntransformed.z += flag * 0.1 * sin(kitTime * 2.3 + position.z * 0.5);');
  };
  material.customProgramCacheKey = () => 'meldy-bunting';
  return material;
}

/** The barrier: a padded beam in twelve pieces, red and white. */
function ropeGeometry(): THREE.BufferGeometry {
  const pieces = 12;
  const long = 23.2 / pieces;
  return merged(Array.from({ length: pieces }, (_, i) =>
    painted(new THREE.CapsuleGeometry(0.2, long - 0.34, 1, 8).rotateZ(Math.PI / 2).translate((i + 0.5 - pieces / 2) * long, 0, 0), i % 2 ? '#ffffff' : '#ff4d5e')));
}

/** A pen's floor with its hinge at the origin: a padded frame in a darker shade, the field in the option's colour. */
function plateGeometry(w: number, d: number): THREE.BufferGeometry {
  const parts = [
    painted(roundBox(w, 0.34, d, 1, 0.12).translate(0, -0.17, -d / 2), '#c4c4c4'),
    painted(new THREE.PlaneGeometry(w - 0.7, d - 0.7).rotateX(-Math.PI / 2).translate(0, 0.012, -d / 2), '#ffffff'),
  ];
  // two rows of studs across the field: a floor that turns is seen turning
  for (let k = -1; k <= 1; k++) for (const z of [0.18, 0.82]) parts.push(painted(new THREE.CircleGeometry(0.16, 10).rotateX(-Math.PI / 2).translate((k * (w - 1.6)) / 2, 0.02, -d * z), '#d9d9d9'));
  return merged(parts);
}

/** Two bars crossed, flat on the floor. */
function crossGeometry(): THREE.BufferGeometry {
  const bar = (turn: number) => roundBox(CROSS, 0.14, 0.62, 1, 0.07).rotateY(turn);
  return merged([bar(Math.PI / 4), bar(-Math.PI / 4)]);
}
