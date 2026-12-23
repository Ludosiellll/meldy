/**
 * The arena of «Встань на ответ» and «Убеги от Дедлайна»: a floor of tiles laid on the server's map, the answer zones
 * in colour with their letter and answer, the boss's stage, and the collapse: every tile outside the right zone drops
 * in a ripple that starts under the stage.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  COLLAPSE,
  EDGE_S,
  TILE_TARGET,
  dropHeight,
  edgeGlow,
  floorRect,
  impactOf,
  layoutTiles,
  planCollapse,
  riseHeight,
  rowShake,
  shakeAmount,
  stageOf,
  tileIndexAt,
  type ArenaShape,
  type MoveMap,
  type Point,
  type TileLayout,
} from '../arenaPlan';
import type { ArenaLook, CameraSpec, World } from '../types';
import { ZONE_COLOURS } from '../constants';
import { UNITS } from './crowd';
import { Labels, type LabelSpot } from './labels';
import { canvasTexture, makeRamp, toon, type SharedUniforms } from './materials';
import { Place, merged, painted, shaded } from './place';
import { TILE_COVER, tileGeometry } from './tile';

export { ZONE_COLOURS };
const LETTERS: Record<string, string> = { A: 'А', B: 'Б', C: 'В', D: 'Г', E: 'Д', F: 'Е' };
/** The floor's plain tiles (and a closed zone's), in a light check. */
const PLAIN = ['#e6d9c1', '#efe5d1'];
const FRAME = '#3a3360';
const STAGE = '#2c2650';
const TILE_DEPTH = 0.7;
/** The stage's top over the floor, and how deep its column goes, metres. */
const STAGE_TOP = 0.3;
const COLUMN = 9;
/** The pit's floor under the tiles, metres, and what a tile's colour turns into on its way there. */
const PIT_DEPTH = 6.5;
const PIT = new THREE.Color('#1a1838');
/** The upright signs lean back a little, towards a camera from above. */
const LEAN = -0.25;
/** The stomp's ring over the floor: how long it runs and how far, metres. */
const RING_S = 0.5;
const RING_R = 9;
const BRIGHTEN_S = 0.3;

/** The letter shown for a zone id: the server's A–D become А–Г. */
export function zoneLetter(id: string): string {
  return LETTERS[id] ?? id;
}

/** What the arena asks of the kit. */
export interface ArenaHooks {
  /** The boss's blow, at a map point: `r` is the radius of what it stands on. */
  blow(x: number, y: number, r: number): void;
}

const RING_VERT = /* glsl */ `
varying vec2 vAt;
void main() {
  vAt = (modelMatrix * vec4(position, 1.0)).xz;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}
`;
/** The ring is drawn on a sheet as large as the floor: it cannot run up the walls or over the edge. */
const RING_FRAG = /* glsl */ `
uniform vec2 from;
uniform float radius;
uniform float fade;
varying vec2 vAt;
void main() {
  float d = distance(vAt, from) - radius;
  // a sharp front, a soft tail
  float a = smoothstep(0.12, 0.0, d) * smoothstep(-1.1, 0.0, d) * fade;
  if (a < 0.01) discard;
  gl_FragColor = vec4(1.0, 0.62, 0.3, a);
  #include <colorspace_fragment>
}
`;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _one = new THREE.Vector3(1, 1, 1);
const _zero = new THREE.Vector3(0, 0, 0);
const _c = new THREE.Color();
const _white = new THREE.Color('#ffffff');

export class ArenaImpl extends Place implements World {
  readonly id = 'arena';
  readonly light = 'arena';
  readonly camera: CameraSpec;
  readonly layout: TileLayout;
  /** The boss's place; `z`: the top of the stage over the floor, map units. */
  readonly stage: { x: number; y: number; z: number };
  readonly impact: Point;
  /** The floor's outline, map units (the shape's grid, or the whole map). */
  readonly bounds: { x: number; y: number; w: number; h: number };
  /** Where the red light of the boss's alarm shines from: in front of the stage and low, so it is on the floor round it. */
  readonly redAt: THREE.Vector3;
  effects = true;
  /** Radius of the stage inside the floor, map units (0: it stands beyond the far edge). */
  private readonly stageR: number;
  /** Zones that take no answer now (by index): plain tiles, no sign. */
  private readonly closed: boolean[];
  private readonly tiles: THREE.InstancedMesh;
  private readonly labels: Labels;
  private readonly labelSpots: LabelSpot[] = [];
  /** The signs behind the far zones: the index of each one's triangles, to leave out a closed zone's. */
  private readonly signs: { zone: number; index: number[] }[] = [];
  private readonly signMesh: THREE.Mesh | null;
  private readonly baseColors: THREE.Color[];
  /** How far each tile's colour has gone into the pit's, 0…1. */
  private readonly dark: Float32Array;
  private readonly drop: Float64Array;
  private readonly riseAt: Float64Array;
  private readonly riseFrom: Float64Array;
  private readonly ring: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private blowAt = Infinity;
  private blown = false;
  /** Tiles move or change colour: written each frame. */
  private animating = false;
  private seed = 1;
  /** Seconds of the kit's clock. */
  private now = 0;
  // the start's glow and the last seconds' tremble, kit seconds
  private edgesAt = -Infinity;
  private trembleFrom = Infinity;
  private trembleUntil = -Infinity;
  /** Tiles on the edge of a zone, and how far each tile is from the stage (0…1 of the farthest). */
  private readonly edge: boolean[];
  private readonly far: Float32Array;
  /** Each zone's brightness now and wanted. */
  private readonly bright: Float32Array;
  private readonly brightTo: Float32Array;

  constructor(
    readonly map: MoveMap,
    ramp: THREE.Texture,
    shared: SharedUniforms,
    private readonly hooks: ArenaHooks,
    readonly shape: ArenaShape = {},
    look: ArenaLook = {},
  ) {
    super('arena', shared);
    const zones = map.zones ?? [];
    this.camera = { arena: map };
    this.layout = layoutTiles(map, TILE_TARGET, shape);
    this.stage = { ...stageOf(map, shape), z: STAGE_TOP * UNITS };
    this.impact = impactOf(map, shape);
    this.bounds = floorRect(map, shape);
    this.stageR = shape.stage && shape.stage.length >= 3 ? shape.stage[2] : 0;
    this.closed = zones.map(() => false);
    this.bright = new Float32Array(zones.length);
    this.brightTo = new Float32Array(zones.length);
    const tiles = this.layout.tiles;
    this.baseColors = tiles.map(() => new THREE.Color());
    this.drop = new Float64Array(tiles.length).fill(Infinity);
    this.riseAt = new Float64Array(tiles.length).fill(Infinity);
    this.riseFrom = new Float64Array(tiles.length);
    this.dark = new Float32Array(tiles.length);
    const { cols, rows } = this.layout;
    const zoneOf = (col: number, row: number) => (col < 0 || row < 0 || col >= cols || row >= rows ? -1 : tiles[row * cols + col].zone);
    this.edge = tiles.map((t) => t.zone >= 0 && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => zoneOf(t.col + dx, t.row + dy) !== t.zone));
    this.far = Float32Array.from(tiles, (t) => Math.hypot(t.x - this.impact.x, t.y - this.impact.y));
    const farthest = this.far.reduce((a, b) => Math.max(a, b), 1);
    this.far.forEach((d, i) => (this.far[i] = d / farthest));

    this.tiles = this.buildTiles();
    this.buildScenery(ramp);
    this.signMesh = this.buildSigns(ramp, Math.min(1, Math.max(0.3, look.signScale ?? 1)));
    this.labels = new Labels(
      this.labelSpots,
      { x0: this.layout.x0 / UNITS, z0: this.layout.y0 / UNITS, sx: this.layout.sx / UNITS, sz: this.layout.sy / UNITS, cols, rows },
      TILE_DEPTH / 2,
      LEAN,
    );
    this.own(this.labels);
    this.group.add(this.labels.mesh);
    this.ring = this.buildRing();
    this.redAt = new THREE.Vector3(this.stage.x / UNITS, 3, (this.stage.y + this.stageR) / UNITS + (this.stageR ? 2 : 5.5));
    this.paintTiles();
    this.writeTiles();
  }

  // ── what stands there ──

  private buildTiles(): THREE.InstancedMesh {
    const { sx, sy, tiles } = this.layout;
    const mesh = new THREE.InstancedMesh(
      this.own(tileGeometry(sx / UNITS, sy / UNITS, TILE_DEPTH)),
      this.own(toon('#ffffff', this.own(makeRamp([170, 210, 240, 255])), { vertexColors: true })),
      tiles.length,
    );
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.name = 'floor tiles';
    this.group.add(this.own(mesh));
    return mesh;
  }

  /** The frame, the map's walls and pillars, the stage with its hazard band, and the pit under the floor. */
  private buildScenery(ramp: THREE.Texture): void {
    const { map, stageR } = this;
    const gridded = !!this.shape.floor;
    const FX = this.bounds.x / UNITS;
    const FZ = this.bounds.y / UNITS;
    const W = this.bounds.w / UNITS;
    const H = this.bounds.h / UNITS;
    const parts: THREE.BufferGeometry[] = [];
    const box = (x: number, y: number, z: number, w: number, h: number, d: number, r: number, colour: string) =>
      parts.push(painted(new RoundedBoxGeometry(w, h, d, 2, r).translate(x, y, z), colour));
    // on the server's grid the map's own walls are the floor's border; without one the whole map gets a frame
    if (!gridded) {
      for (const [x, z, w, d] of [[W / 2, -1.3, W + 3.6, 2.6], [W / 2, H + 0.6, W + 3.6, 1.2], [-0.8, H / 2, 1.2, H + 4.4], [W + 0.8, H / 2, 1.2, H + 4.4]]) box(x, -0.2, z, w, 1, d, 0.2, FRAME);
    }
    for (const s of map.solids ?? []) {
      if (s.rect && s.rect.length >= 4) {
        const [x, y, w, h] = s.rect.map((v) => v / UNITS);
        if (gridded) box(x + w / 2, -0.2, y + h / 2, w, 1, h, 0.2, FRAME);
        else box(x + w / 2, 0.55, y + h / 2, w, 1.1, h, 0.12, '#6a5fa8');
      } else if (s.circle && s.circle.length >= 3 && !(stageR && s.circle[0] === this.stage.x && s.circle[1] === this.stage.y)) {
        const [x, y, r] = s.circle.map((v) => v / UNITS);
        parts.push(painted(new THREE.CylinderGeometry(r, r, 1.1, 24).translate(x, 0.55, y), '#6a5fa8'));
      }
    }
    // the stage: beyond the far edge, or a round column in the floor that stays when the tiles around it drop
    const x = this.stage.x / UNITS;
    const z = this.stage.y / UNITS;
    const r = stageR ? stageR / UNITS : 4.6;
    parts.push(
      painted(
        stageR ? new THREE.CylinderGeometry(r, r * 0.92, COLUMN, 40).translate(x, STAGE_TOP - COLUMN / 2, z) : new THREE.CylinderGeometry(r, 5, 1.2, 40).translate(x, STAGE_TOP - 0.6, z),
        STAGE,
      ),
    );
    this.add(merged(parts), toon('#ffffff', ramp, { vertexColors: true }), 'frame and stage', true);
    const glow = this.add(new THREE.TorusGeometry(stageR ? r * 0.86 : 4.3, stageR ? 0.07 : 0.12, 6, 48), new THREE.MeshBasicMaterial({ color: '#ff3b4a' }), 'stage ring');
    glow.rotation.x = Math.PI / 2;
    glow.position.set(x, STAGE_TOP + 0.01, z);
    const stripes = this.own(canvasTexture(512, 64, hazardStripes));
    stripes.wrapS = THREE.RepeatWrapping;
    stripes.repeat.set(stageR ? Math.max(2, Math.round(r * 1.3)) : 6, 1);
    const bandR = stageR ? r + 0.02 : 5.02;
    const band = this.add(new THREE.CylinderGeometry(bandR, bandR, 0.35, 48, 1, true), toon('#ffffff', ramp, { map: stripes }), 'stage band');
    band.position.set(x, stageR ? 0.1 : 0.05, z);

    // the pit: walls that go dark downwards, a floor that is lighter towards the viewer, so a hole reads as depth
    const wall = (w: number) => new THREE.PlaneGeometry(w, PIT_DEPTH + 0.2, 1, 2).translate(0, -(PIT_DEPTH + 0.2) / 2, 0);
    const down = (g: THREE.BufferGeometry) => shaded(g, 'y', -0.2, '#3a3268', -PIT_DEPTH, '#141330');
    const front = gridded ? map.h / UNITS + 0.05 : H + 1.25;
    this.add(
      merged([
        down(wall(W).translate(FX + W / 2, 0, FZ)),
        down(wall(H).rotateY(Math.PI / 2).translate(FX, 0, FZ + H / 2)),
        down(wall(H).rotateY(-Math.PI / 2).translate(FX + W, 0, FZ + H / 2)),
        shaded(new THREE.PlaneGeometry(W, H).rotateX(-Math.PI / 2).translate(FX + W / 2, -PIT_DEPTH, FZ + H / 2), 'z', FZ, '#0c0d22', FZ + H, '#2b2457'),
        // just in front of the frame's front face and overlapping it, so no gap shows the pit below the frame
        shaded(new THREE.PlaneGeometry(W + 3.6, 16).translate(FX + W / 2, -8.35, front), 'y', -0.35, '#2f2858', -16, '#121230'),
      ]),
      new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }),
      'pit',
    );
  }

  /** Every zone's place for its label, and the signs on legs behind the far zones. */
  private buildSigns(ramp: THREE.Texture, scale: number): THREE.Mesh | null {
    const { map } = this;
    const parts: THREE.BufferGeometry[] = [];
    const owners: number[] = [];
    (map.zones ?? []).forEach((zone, zi) => {
      const [x, y, w, h] = zone.rect;
      const flat = y + h / 2 >= map.h / 2;
      const width = Math.min((w / UNITS) * 0.92, 11.2) * scale;
      const height = width * (140 / 1024);
      const cx = (x + w / 2) / UNITS;
      const at = flat
        ? new THREE.Vector3(cx, 0, (y + h) / UNITS - height / 2 - 0.25)
        : // at the zone's far edge, high enough to read over the heads and the name tags
          new THREE.Vector3(cx, 3.05, y < 160 ? -1.3 : y / UNITS - 1);
      this.labelSpots.push({ letter: zoneLetter(zone.id), colour: ZONE_COLOURS[zi % ZONE_COLOURS.length], at, width, height, flat });
      if (flat) return;
      const board = new RoundedBoxGeometry(width + 0.4, height + 0.37, 0.25, 2, 0.1).rotateX(LEAN).translate(0, 0, -0.16);
      const legs = [-1, 1].map((side) => new RoundedBoxGeometry(0.22, at.y, 0.22, 2, 0.06).translate(side * (width / 2 - 0.9 * scale), -at.y / 2, -0.25));
      parts.push(merged([board, ...legs]).translate(at.x, at.y, at.z));
      owners.push(zi);
    });
    if (!parts.length) return null;
    const counts = parts.map((p) => (p.index as THREE.BufferAttribute).count);
    const geometry = merged(parts);
    const index = Array.from((geometry.index as THREE.BufferAttribute).array);
    let start = 0;
    counts.forEach((count, i) => {
      this.signs.push({ zone: owners[i], index: index.slice(start, start + count) });
      start += count;
    });
    return this.add(geometry, toon(FRAME, ramp), 'signs', true);
  }

  private buildRing(): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
    const { x, y, w, h } = this.bounds;
    const material = new THREE.ShaderMaterial({
      vertexShader: RING_VERT,
      fragmentShader: RING_FRAG,
      uniforms: { from: { value: new THREE.Vector2(this.impact.x / UNITS, this.impact.y / UNITS) }, radius: { value: 0 }, fade: { value: 0 } },
      transparent: true,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.own(new THREE.PlaneGeometry(w / UNITS, h / UNITS)), this.own(material));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set((x + w / 2) / UNITS, 0.06, (y + h / 2) / UNITS);
    ring.renderOrder = 0.7;
    ring.visible = false;
    ring.name = 'shock ring';
    this.group.add(ring);
    return ring;
  }

  /** What the shader warm-up must see once: the ring is hidden until the first blow. */
  showForWarmUp(on: boolean): void {
    this.ring.visible = on;
  }

  // ── the game's moments ──

  /** Each tile's colour at rest: its zone's (a closed zone's tiles plain), or the floor's check. */
  private paintTiles(): void {
    this.layout.tiles.forEach((t, i) => {
      const c = this.baseColors[i];
      if (t.zone >= 0 && !this.closed[t.zone]) {
        c.set(ZONE_COLOURS[t.zone % ZONE_COLOURS.length]);
        if ((t.col + t.row) % 2) c.offsetHSL(0, -0.02, 0.06);
      } else {
        c.set(PLAIN[(t.col + t.row) % 2]);
        if (t.zone >= 0) c.offsetHSL(0, -0.04, -0.05);
      }
    });
  }

  setClosedZones(ids: readonly string[]): void {
    const zones = this.map.zones ?? [];
    let changed = false;
    zones.forEach((z, i) => {
      const off = ids.includes(z.id);
      if (off === this.closed[i]) return;
      changed = true;
      this.closed[i] = off;
      this.labels.show(i, !off);
    });
    if (!changed) return;
    this.paintTiles();
    this.signMesh?.geometry.setIndex(this.signs.flatMap((s) => (this.closed[s.zone] ? [] : s.index)));
    this.animating = true;
  }

  setZoneLabels(labels: Partial<Record<string, string>>): void {
    (this.map.zones ?? []).forEach((z, i) => this.labels.setText(i, labels[z.id] ?? ''));
  }

  collapse(correctZoneId: string | readonly string[], tStart: number): void {
    this.seed = (this.seed * 1103515245 + 12345) & 0x7fffffff;
    planCollapse(this.map, this.layout, correctZoneId, tStart, this.seed, this.drop, this.impact);
    this.riseAt.fill(Infinity);
    this.blowAt = tStart;
    this.blown = false;
    this.trembleFrom = Infinity;
    this.animating = true;
  }

  restore(): void {
    const imp = this.impact;
    this.layout.tiles.forEach((t, i) => {
      const h = this.heightOf(i);
      if (h < 0 || this.drop[i] !== Infinity) {
        this.riseFrom[i] = Math.min(0, h);
        this.riseAt[i] = this.now + Math.hypot(t.x - imp.x, t.y - imp.y) * COLLAPSE.perUnit * 0.5;
      }
      this.drop[i] = Infinity;
    });
    this.blowAt = Infinity;
    this.trembleFrom = Infinity;
    this.brightTo.fill(0);
    this.animating = true;
  }

  lightEdges(at: number): void {
    this.edgesAt = at;
    this.animating = true;
  }

  tremble(from: number, until: number): void {
    this.trembleFrom = from;
    this.trembleUntil = until;
    this.animating = true;
  }

  brighten(zoneIds: readonly string[], by: number): void {
    (this.map.zones ?? []).forEach((z, i) => (this.brightTo[i] = zoneIds.includes(z.id) ? by : 0));
    this.animating = true;
  }

  /** Height of the tile top at index i at kit second `at` (default: the last update), map units. */
  private heightOf(i: number, at = this.now): number {
    if (this.riseAt[i] !== Infinity) return riseHeight(at, this.riseAt[i], this.riseFrom[i]);
    return dropHeight(at, this.drop[i]);
  }

  floorAt(x: number, y: number, at?: number): number {
    const i = tileIndexAt(this.layout, x, y);
    return i < 0 ? 0 : this.heightOf(i, at);
  }

  fallsAt(x: number, y: number): number {
    const i = tileIndexAt(this.layout, x, y);
    return i < 0 ? Infinity : this.drop[i];
  }

  /** Height of what is under a map point for one who does not fall (the boss): the stage or the floor, map units. */
  groundAt(x: number, y: number): number {
    if (this.stageR) return Math.hypot(x - this.stage.x, y - this.stage.y) < this.stageR ? this.stage.z : 0;
    return y < 0 ? this.stage.z : 0;
  }

  update(dt: number, now: number): void {
    this.now = now;
    const ran = now - this.blowAt;
    this.ring.visible = this.effects && ran >= 0 && ran < RING_S;
    if (this.ring.visible) {
      const u = ran / RING_S;
      const { radius, fade } = this.ring.material.uniforms;
      radius.value = (this.stageR / UNITS || 1) + (RING_R - 1) * (1 - (1 - u) * (1 - u));
      fade.value = 0.85 * (1 - u * u);
    }
    if (ran >= 0 && !this.blown) {
      this.blown = true;
      // a blow found long after it (a state seen late) makes no dust and no jolt
      if (ran < 0.5) this.hooks.blow(this.impact.x, this.impact.y, this.stageR || 100);
    }
    if (!this.animating) return;
    let busy = now < this.trembleUntil && this.trembleFrom !== Infinity;
    if (now < this.edgesAt + EDGE_S.all) busy = true;
    for (let i = 0; i < this.bright.length; i++) {
      const d = this.brightTo[i] - this.bright[i];
      if (Math.abs(d) < 1e-3) this.bright[i] = this.brightTo[i];
      else {
        this.bright[i] += d * (1 - Math.exp((-dt * 4) / BRIGHTEN_S));
        busy = true;
      }
    }
    this.animating = this.writeTiles() || busy;
  }

  /** Every tile's place and colour now, and the labels on them; true while one of them is on its way. */
  private writeTiles(): boolean {
    const { now } = this;
    const { tiles, rows } = this.layout;
    let busy = false;
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      let y = 0;
      let rx = 0;
      let rz = 0;
      let shake = 0;
      if (this.riseAt[i] !== Infinity) {
        y = riseHeight(now, this.riseAt[i], this.riseFrom[i]);
        if (now < this.riseAt[i] + COLLAPSE.rise) busy = true;
        else this.riseAt[i] = Infinity;
      } else if (this.drop[i] !== Infinity) {
        const start = this.drop[i];
        shake = shakeAmount(now, start);
        y = dropHeight(now, start);
        if (now > start) {
          rx = (((i * 7919) % 100) / 100 - 0.5) * 1.8 * (now - start);
          rz = (((i * 104729) % 100) / 100 - 0.5) * 1.8 * (now - start);
        }
        if (y > COLLAPSE.gone) busy = true;
      } else {
        shake = rowShake(now, this.trembleFrom, this.trembleUntil, t.row / Math.max(1, rows - 1));
      }
      if (shake > 0) {
        const s = now * 80 + i;
        _p.set(t.x / UNITS, -TILE_DEPTH / 2 + Math.sin(s * 1.1) * 0.04 * shake, t.y / UNITS);
        _e.set(Math.sin(s * 0.9) * 0.03 * shake, 0, Math.cos(s) * 0.03 * shake);
      } else {
        _p.set(t.x / UNITS, -TILE_DEPTH / 2 + y / UNITS, t.y / UNITS);
        _e.set(rx, 0, rz);
      }
      _m.compose(_p, _q.setFromEuler(_e), t.under || y <= COLLAPSE.gone ? _zero : _one);
      this.tiles.setMatrixAt(i, _m);
      _c.copy(this.baseColors[i]);
      if (t.zone >= 0 && !this.closed[t.zone]) {
        if (this.bright[t.zone] > 0) _c.multiplyScalar(1 + this.bright[t.zone]);
        if (this.edge[i]) _c.lerp(_white, edgeGlow(now, this.edgesAt, this.far[i]));
      }
      this.dark[i] = Math.min(1, Math.max(0, -y / UNITS / PIT_DEPTH));
      this.tiles.setColorAt(i, _c.lerp(PIT, this.dark[i]));
    }
    this.tiles.instanceMatrix.needsUpdate = true;
    if (this.tiles.instanceColor) this.tiles.instanceColor.needsUpdate = true;
    this.labels.follow(this.tiles, this.dark, PIT);
    return busy;
  }

  /**
   * Points the camera keeps in the picture so every zone's sign is whole: the tops of the upright signs and the four
   * corners of the labels lying on the floor (metres).
   */
  labelPoints(): THREE.Vector3[] {
    return this.labelSpots.flatMap(({ at, width, height, flat }) =>
      flat
        ? [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([dx, dz]) => new THREE.Vector3(at.x + (dx * width) / 2, 0, at.z + (dz * height) / 2))
        : [new THREE.Vector3(at.x, at.y + 0.9, at.z - 0.4)],
    );
  }
}

function hazardStripes(g: CanvasRenderingContext2D, w: number, h: number): void {
  g.fillStyle = '#ffcf3a';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#1d1b2e';
  for (let x = -64; x < w; x += 48) {
    g.beginPath();
    g.moveTo(x, h);
    g.lineTo(x + 24, 0);
    g.lineTo(x + 48, 0);
    g.lineTo(x + 24, h);
    g.fill();
  }
}
