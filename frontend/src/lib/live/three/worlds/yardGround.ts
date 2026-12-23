/**
 * The still ground of the snow yard in one mesh: the trampled snow the class stands on, soft drifts round it, the bed
 * of the rails, and the mound the boss stands on. Colours are per vertex: no texture, one draw call.
 */
import * as THREE from 'three';
import { rng } from '../arenaPlan';
import { UNITS } from '../internal/crowd';
import { merged, painted, shaded } from '../internal/place';

export interface YardPlan {
  /** The map's width, and the line of the wall: the class is on the near side of it, map units. */
  width: number;
  wallY: number;
  trackY: number;
  /** The boss's place: the top of the mound. */
  mound: { x: number; y: number; z: number };
  /** Warm light lies on the snow round these. */
  lamps: readonly { x: number; y: number }[];
}

const SNOW = '#aebfe2';
const SHADE = '#93a6d3';
const TRODDEN = '#9fb0da';
const CREST = '#c9d5f0';
const WARM = '#ffd7a6';
const BED = '#8193c6';

/** How far the uneven snow goes, metres; the part of it the eye is on, and how far apart its points are there and beyond. */
const NEAR = { x0: -26, x1: 58, z0: -26, z1: 30 };
const SEEN = { x0: -4, x1: 36, z0: -5, z1: 22 };
const CELL = 1.5;
const COARSE = 3.2;
const LAMP_R = 4.2;
const HILLS = { x0: -120, x1: 120, z0: -58, z1: -25, high: 6.5 };

const share = (v: number) => Math.min(1, Math.max(0, v));
const soft = (v: number) => share(v) * share(v) * (3 - 2 * share(v));

/** Even bumps from a small table of random numbers, 0…1. */
function bumps(seed: number): (x: number, z: number) => number {
  const random = rng(seed);
  const table = Float32Array.from({ length: 256 }, () => random());
  const at = (i: number, j: number) => table[(((i * 37 + j * 91) % 256) + 256) % 256];
  return (x, z) => {
    const [i, j] = [Math.floor(x), Math.floor(z)];
    const [u, v] = [soft(x - i), soft(z - j)];
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
}

/** Lines of the grid from `from` to `to`, close together between `near` and `far`. */
function lines(from: number, near: number, far: number, to: number): number[] {
  const out = [from];
  for (const [a, b, cell] of [[from, near, COARSE], [near, far, CELL], [far, to, COARSE]]) {
    const n = Math.ceil((b - a) / cell);
    for (let i = 1; i <= n; i++) out.push(a + ((b - a) * i) / n);
  }
  return out;
}

function snowField(plan: YardPlan): THREE.BufferGeometry {
  const xs = lines(NEAR.x0, SEEN.x0, SEEN.x1, NEAR.x1);
  const zs = lines(NEAR.z0, SEEN.z0, SEEN.z1, NEAR.z1);
  const g = new THREE.PlaneGeometry(1, 1, xs.length - 1, zs.length - 1).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, xs[i % xs.length], 0, zs[Math.floor(i / xs.length)]);
  const drift = bumps(3);
  const patch = bumps(8);
  const [snow, shade, trodden, crest, warm] = [SNOW, SHADE, TRODDEN, CREST, WARM].map((c) => new THREE.Color(c));
  const colour = new THREE.Color();
  const out = new Float32Array(p.count * 3);
  const [wall, track] = [plan.wallY / UNITS, plan.trackY / UNITS];
  for (let i = 0; i < p.count; i++) {
    const [x, z] = [p.getX(i), p.getZ(i)];
    // flat where someone walks or rolls, up to the drifts at the sides, behind the rails and in front
    const side = Math.max(0, -1 - x, x - plan.width / UNITS - 1);
    const walked = z > wall - 0.5 && side === 0 ? 1 : 0;
    const flat = Math.max(walked, 1 - soft((Math.abs(z - track) - 2.6) / 2.4));
    const high = drift(x / 7, z / 5) * (1 - flat);
    p.setY(i, high * (side > 0 || z < track ? 1.3 : 0.45));
    colour.copy(snow).lerp(shade, 0.55 * patch(x / 4.5, z / 2.6));
    colour.lerp(trodden, 0.6 * walked).lerp(crest, soft(high * 1.2));
    for (const lamp of plan.lamps) colour.lerp(warm, 0.42 * soft(1 - Math.hypot(x - lamp.x / UNITS, z - lamp.y / UNITS) / LAMP_R));
    colour.toArray(out, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Low hills behind the firs: the far snow sinks into the dark of the fog, and without them the horizon is a line across
 * the sky.
 */
function hills(plan: YardPlan): THREE.BufferGeometry {
  const { x0, x1, z0, z1 } = HILLS;
  const mid = plan.width / 2 / UNITS;
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, 36, 7).rotateX(-Math.PI / 2).translate(mid, 0, (z0 + z1) / 2);
  const p = g.attributes.position;
  const crest = bumps(5);
  for (let i = 0; i < p.count; i++) {
    const [x, z] = [p.getX(i), p.getZ(i)];
    const deep = (z1 - z) / (z1 - z0);
    p.setY(i, -0.05 + HILLS.high * soft(deep * 2.4) * soft((1 - deep) * 2.4) * (0.3 + 0.7 * crest(x / 13, z / 11)));
  }
  g.computeVertexNormals();
  return shaded(g, 'y', 0, SNOW, HILLS.high, CREST);
}

/** A mound with a flat top, wide, steep towards the rails: the boss stands over the train with his snowballs. */
function mound({ x, y, z }: YardPlan['mound']): THREE.BufferGeometry {
  const top = z / UNITS;
  const side: [number, number][] = [[11.5, -0.03], [9.6, 0.1], [7.8, 0.32], [6.6, 0.58], [5.8, 0.82], [5.1, 0.96], [4.4, 1], [0, 1]];
  const g = new THREE.LatheGeometry(side.map(([r, h]) => new THREE.Vector2(Math.max(0.001, r), h * top)), 36);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * (p.getZ(i) > 0 ? 0.29 : 0.62));
  g.computeVertexNormals();
  g.translate(x / UNITS, 0, y / UNITS);
  return shaded(g, 'y', 0, SHADE, top, '#dbe4f7');
}

export function yardGround(plan: YardPlan): THREE.BufferGeometry {
  const mid = plan.width / 2 / UNITS;
  return merged([
    // the far snow, under everything; in cells: a triangle from the horizon to behind the camera loses its fog
    painted(new THREE.PlaneGeometry(700, 580, 10, 10).rotateX(-Math.PI / 2).translate(mid, -0.06, -250), SNOW),
    snowField(plan),
    hills(plan),
    painted(new THREE.BoxGeometry(110, 0.3, 4.4, 8).translate(mid, 0.15, plan.trackY / UNITS), BED),
    mound(plan.mound),
  ]);
}
