/**
 * What stands still on «Полоса препятствий», merged into two meshes: the ground (the park, the track with its marks, the
 * pit under the pens, the wall the boss stands on) and the bunting along the sides, which moves in the wind. Metres;
 * x to the right, z to the viewer. Everything here is laid once a round.
 */
import * as THREE from 'three';
import { rng } from '../arenaPlan';
import { merged, painted, roundBox, shaded } from '../internal/place';

/** The course in metres, as the builders below need it. */
export interface GroundPlan {
  width: number;
  /** The gates' line, the far and the near end of the pens, the start line, the end of the map. */
  gate: number;
  penTop: number;
  start: number;
  end: number;
  /** Where the balls come down, and the middles of their lanes. */
  land: number;
  lanes: readonly number[];
  pens: readonly { x: number; w: number }[];
  /** The options' colours, one a pen. */
  colours: readonly string[];
  wallTop: number;
  /** The boss's podium on the wall. */
  boss: { x: number; z: number };
}

/** Radius of the marks where the balls land. */
export const LANDING_R = 1.55;
/** Height of the podium over the wall. */
export const PODIUM = 0.35;

/** The longest piece of the ground, metres. */
const PIECE = 12;

const GRASS = '#56b56a';
const GRASS_LIGHT = '#62c074';
const GRASS_DARK = '#4aa761';
const PATH = '#ecdcb4';
const TRACK = '#5d6bd0';
const TRACK_LIGHT = '#6876dc';
const MARK = '#8f9bf2';
const START = '#ffcf5a';
const INK = '#23213f';
const PAPER = '#f6f4ff';
const PIT = ['#17153a', '#2b2860'] as const;
const WALL = '#4348b0';
const WALL_DARK = '#33378f';
const EDGE = '#ffd34d';

class Parts {
  readonly list: THREE.BufferGeometry[] = [];

  add(part: THREE.BufferGeometry, colour: string): void {
    this.list.push(painted(part, colour));
  }

  /**
   * A rectangle lying at height `y`: its middle and its sides. A long one is cut across: a triangle that reaches far
   * behind the camera loses its depth there, and the path came out in front of the rails for a frame.
   */
  flat(x: number, z: number, w: number, d: number, y: number, colour: string): void {
    this.add(new THREE.PlaneGeometry(w, d, 1, Math.ceil(d / PIECE)).rotateX(-Math.PI / 2).translate(x, y, z), colour);
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number, colour: string, round = 0): void {
    this.add((round > 0 ? roundBox(w, h, d, 1, round) : new THREE.BoxGeometry(w, h, d, 1, 1, Math.ceil(d / PIECE))).translate(x, y, z), colour);
  }

  /** A lying ring; `inner` 0: a disc. */
  ring(x: number, z: number, inner: number, outer: number, y: number, colour: string, sides = 28): void {
    this.add(new THREE.RingGeometry(inner, outer, sides, 1).rotateX(-Math.PI / 2).translate(x, y, z), colour);
  }

  /** A roll of padding along x, its ends round. */
  roll(x: number, y: number, z: number, length: number, r: number, colour: string): void {
    this.add(new THREE.CapsuleGeometry(r, length - 2 * r, 2, 10).rotateZ(Math.PI / 2).translate(x, y, z), colour);
  }

  post(x: number, y: number, z: number, r: number, h: number, colour: string, sides = 14, top = r): void {
    this.add(new THREE.CylinderGeometry(top, r, h, sides).translate(x, y + h / 2, z), colour);
  }
}

export function groundGeometry(p: GroundPlan): THREE.BufferGeometry {
  const parts = new Parts();
  park(parts, p);
  course(parts, p);
  pit(parts, p);
  wall(parts, p);
  return merged(parts.list);
}

/** Grass in mown strips with worn patches, a path down both sides, hills behind the wall in place of a bare horizon. */
function park(o: Parts, p: GroundPlan): void {
  const mid = p.width / 2;
  // so far and so wide that the haze ends it, not an edge; a phone looks over its end: there the haze stands up as the sky
  const far = -400;
  const near = p.end + 40;
  o.flat(mid, (far + near) / 2, 1000, near - far, -0.27, GRASS);
  o.add(new THREE.PlaneGeometry(1000, 160).translate(mid, 79, far), GRASS);
  for (let z = -20; z < near; z += 11) o.flat(mid, z, 240, 5.5, -0.262, GRASS_LIGHT);
  const random = rng(21);
  for (let i = 0; i < 26; i++) {
    const out = 6 + random() * 26;
    const x = i % 2 ? p.width + out : -out;
    const r = 1.6 + random() * 2.8;
    o.add(new THREE.CircleGeometry(r, 11).rotateX(-Math.PI / 2).scale(1.35, 1, 1).translate(x, -0.255 + i * 2e-4, -4 + random() * (p.end + 14)), i % 3 ? GRASS_DARK : GRASS_LIGHT);
  }
  for (const side of [-1, 1]) {
    const x = mid + side * (mid + 2.3);
    o.flat(x, (p.penTop - 8 + p.end + 10) / 2, 2.5, p.end - p.penTop + 18, -0.24, PATH);
    // the edge of the path the track throws its shade on
    o.flat(mid + side * (mid + 0.62), (p.penTop + p.end + 1) / 2, 0.9, p.end - p.penTop + 1, -0.232, '#7f9a6d');
  }
  flowers(o, p, random);
  // the hills: the far ones paler, so they stand behind each other
  const hills: readonly [number, number, number, number, number, string][] = [
    [-52, -58, 34, 9, 20, '#4fa58a'], [8, -70, 44, 8, 20, '#58ab96'], [66, -60, 38, 10, 20, '#4fa58a'],
    [-26, -44, 26, 6.4, 14, '#4aa76c'], [40, -46, 30, 5.6, 14, '#4aa76c'], [-72, -38, 26, 7.5, 16, '#469f66'], [94, -36, 26, 8, 16, '#469f66'],
  ];
  for (const [x, z, rx, ry, rz, colour] of hills) {
    o.add(new THREE.SphereGeometry(1, 18, 4, 0, Math.PI, 0, Math.PI / 2).scale(rx, ry, rz).translate(x + mid - 12, -0.5, z), colour);
  }
}

/** Little crosses of petals beside the path. */
function flowers(o: Parts, p: GroundPlan, random: () => number): void {
  const petals = ['#ffffff', '#ffe066', '#ff9ec4', '#ffffff'];
  for (let i = 0; i < 72; i++) {
    const out = 4 + random() * 9;
    const x = i % 2 ? p.width + out : -out;
    const z = p.penTop - 4 + random() * (p.end - p.penTop + 8);
    const s = 0.13 + random() * 0.09;
    const turn = random() * 3;
    for (const [w, d] of [[s * 3, s], [s, s * 3]]) {
      o.add(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).rotateY(turn).translate(x, -0.2, z), petals[i % petals.length]);
    }
  }
}

/** The track: a slab over the grass, stripes across it, the lanes of the balls, arrows to the gates, the start. */
function course(o: Parts, p: GroundPlan): void {
  const mid = p.width / 2;
  const half = 0.35;
  o.box(mid, -0.15, (p.gate + p.end + half) / 2, p.width + 2 * half, 0.29, p.end - p.gate + half, '#4b57b4');
  o.flat(mid, (p.gate + p.end) / 2, p.width, p.end - p.gate, 0, TRACK);
  for (let z = p.gate + 3; z + 1.5 < p.start; z += 6) o.flat(mid, z, p.width, 3, 0.01, TRACK_LIGHT);
  // shade along the rails: the padding stands on the track
  for (const x of [0.32, p.width - 0.32]) o.flat(x, (p.gate + p.end) / 2, 0.5, p.end - p.gate, 0.016, '#4c59b8');
  // the lanes, dashed
  for (let i = 1; i < p.lanes.length; i++) {
    const x = (p.lanes[i - 1] + p.lanes[i]) / 2;
    for (let z = p.gate + 1.2; z < p.start - 1; z += 2.4) o.flat(x, z, 0.12, 1.1, 0.02, MARK);
  }
  // where the balls come down: a mark in every lane
  for (const x of p.lanes) {
    o.ring(x, p.land, LANDING_R - 0.2, LANDING_R, 0.022, MARK);
    o.ring(x, p.land, 0, 0.34, 0.022, MARK, 14);
  }
  // arrows the way of the run, in the two lanes' width, not over the balls' marks
  for (let z = p.gate + 3.4; z < p.start - 3; z += 7.2) {
    if (Math.abs(z - p.land) < 3.2) continue;
    for (const x of [mid / 2, mid, mid * 1.5]) arrow(o, x, z);
  }
  // the line of the gates
  o.flat(mid, p.gate + 0.22, p.width, 0.44, 0.024, PAPER);
  start(o, p);
}

/** Two bars that meet in a point at the far end. */
function arrow(o: Parts, x: number, z: number): void {
  for (const side of [-1, 1]) {
    const bar = new THREE.PlaneGeometry(1.5, 0.42).rotateX(-Math.PI / 2).rotateY(side * -0.72);
    o.add(bar.translate(x + side * 0.52, 0.02 + (side > 0 ? 0.001 : 0), z), MARK);
  }
}

/** The start: its own floor behind two rows of squares, and the slot the barrier drops into between two posts. */
function start(o: Parts, p: GroundPlan): void {
  const mid = p.width / 2;
  o.flat(mid, (p.start + 1.9 + p.end) / 2, p.width, p.end - p.start - 1.9, 0.012, START);
  for (let z = p.start + 3.1; z < p.end - 0.4; z += 1.2) o.flat(mid, z, p.width, 0.08, 0.018, '#f0b640');
  const squares = 24;
  const w = p.width / squares;
  for (let k = 0; k < squares; k++) for (let row = 0; row < 2; row++) o.flat((k + 0.5) * w, p.start + 0.45 + row * 0.95, w, 0.95, 0.024, (k + row) % 2 ? INK : PAPER);
  o.flat(mid, p.start - 0.3, p.width - 0.6, 0.5, 0.026, '#2f3480');
  for (const x of [0.1, p.width - 0.1]) {
    o.post(x, 0, p.start - 0.3, 0.42, 1.25, '#ffffff');
    o.post(x, 0.45, p.start - 0.3, 0.45, 0.4, '#ff4d5e');
    o.add(new THREE.SphereGeometry(0.42, 14, 4, 0, Math.PI * 2, 0, Math.PI / 2).translate(x, 1.25, p.start - 0.3), '#ff4d5e');
  }
}

/** Under the floors of the pens: a hole with lit edges, so a floor that goes up leaves something behind. */
function pit(o: Parts, p: GroundPlan): void {
  const mid = p.width / 2;
  const deep = -1.7;
  const depth = p.gate - p.penTop;
  const z = (p.penTop + p.gate) / 2;
  o.flat(mid, z, p.width, depth, deep, PIT[0]);
  o.list.push(shaded(new THREE.PlaneGeometry(p.width, -deep).translate(mid, deep / 2, p.penTop), 'y', deep, PIT[0], 0, PIT[1]));
  for (const x of [0, p.width]) {
    o.list.push(shaded(new THREE.PlaneGeometry(depth, -deep).rotateY(x === 0 ? Math.PI / 2 : -Math.PI / 2).translate(x, deep / 2, z), 'y', deep, PIT[0], 0, PIT[1]));
  }
  for (let i = 1; i < p.pens.length; i++) {
    const x = (p.pens[i - 1].x + p.pens[i - 1].w / 2 + p.pens[i].x - p.pens[i].w / 2) / 2;
    o.box(x, deep / 2, z, 0.22, -deep, depth, WALL_DARK);
  }
}

/** The far wall, padded like a bouncy castle: a panel in the colour of each gate, columns between, towers at the ends. */
function wall(o: Parts, p: GroundPlan): void {
  const mid = p.width / 2;
  const h = p.wallTop;
  const face = p.penTop;
  o.box(mid, h / 2 - 0.3, face / 2, p.width + 1.4, h + 0.6, face, WALL, 0.3);
  p.pens.forEach((pen, i) => {
    // the same colour in the shade: the letter before it and the floor stay the brightest
    const panel = `#${new THREE.Color(p.colours[i % p.colours.length]).multiplyScalar(0.62).getHexString()}`;
    o.box(pen.x, h * 0.42, face - 0.02, pen.w - 0.75, h * 0.7, 0.2, panel, 0.1);
  });
  for (let i = 1; i < p.pens.length; i++) {
    const x = (p.pens[i - 1].x + p.pens[i].x) / 2;
    o.post(x, -0.3, face - 0.02, 0.32, h + 0.2, WALL_DARK, 12);
  }
  // the edge the boss looks over
  o.roll(mid, h - 0.08, face - 0.02, p.width + 1.6, 0.36, EDGE);
  for (const side of [-1, 1]) {
    const x = mid + side * (mid + 1.5);
    o.post(x, -0.3, face - 1.7, 1.75, h + 1.5, WALL_DARK, 18, 1.6);
    o.add(new THREE.TorusGeometry(1.62, 0.3, 6, 16).rotateX(Math.PI / 2).translate(x, h + 1.2, face - 1.7), EDGE);
    o.add(new THREE.TorusGeometry(1.7, 0.2, 5, 16).rotateX(Math.PI / 2).translate(x, h * 0.42, face - 1.7), '#5a60cc');
    o.add(new THREE.ConeGeometry(1.75, 2.3, 18).translate(x, h + 2.35, face - 1.7), '#ff6f61');
    o.add(new THREE.SphereGeometry(0.28, 8, 5).translate(x, h + 3.6, face - 1.7), EDGE);
  }
  // the boss's podium
  o.post(p.boss.x, h - 0.1, p.boss.z, 1.8, PODIUM + 0.1, '#ff6f61', 22, 1.68);
  o.add(new THREE.TorusGeometry(1.72, 0.12, 5, 22).rotateX(Math.PI / 2).translate(p.boss.x, h + PODIUM - 0.03, p.boss.z), EDGE);
}

/** Pennants on a cord between posts along both sides. `flag`: how far a point may swing in the wind (its corner). */
export function buntingGeometry(p: GroundPlan): THREE.BufferGeometry {
  const colours = ['#ff6f61', '#ffffff', '#4d8dff', '#ffc531', '#ffffff', '#36c47c', '#b07cff'];
  const span = 6;
  const top = 3.1;
  const parts: THREE.BufferGeometry[] = [];
  const swinging = (part: THREE.BufferGeometry, swing: (i: number) => number) => {
    part.setAttribute('flag', new THREE.BufferAttribute(Float32Array.from({ length: part.attributes.position.count }, (_, i) => swing(i)), 1));
    parts.push(part);
  };
  for (const x of [-1, p.width + 1]) {
    for (let z = p.gate - 1, post = 0; z < p.end + span; z += span, post++) {
      swinging(painted(new THREE.CylinderGeometry(0.07, 0.09, top + 0.4, 5, 1, true).translate(x, top / 2 - 0.2, z), '#f6f4ff'), () => 0);
      swinging(painted(new THREE.SphereGeometry(0.16, 6, 4).translate(x, top + 0.08, z), '#ffd34d'), () => 0);
      const flags = 7;
      const at = (k: number) => ({ y: top - 0.75 * 4 * (k / flags) * (1 - k / flags), z: z + (k / flags) * span });
      for (let k = 0; k < flags; k++) {
        const a = at(k + 0.1);
        const b = at(k + 0.9);
        const flag = new THREE.BufferGeometry();
        flag.setAttribute('position', new THREE.Float32BufferAttribute([x, a.y, a.z, x, b.y, b.z, x, (a.y + b.y) / 2 - 0.78, (a.z + b.z) / 2], 3));
        const side = x < 0 ? 1 : -1;
        flag.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: 3 }, () => [side * 0.6, 0.6, 0.5]).flat(), 3));
        swinging(painted(flag, colours[(k + post * 3) % colours.length]), (i) => (i === 2 ? 1 : 0));
      }
    }
  }
  return merged(parts);
}
