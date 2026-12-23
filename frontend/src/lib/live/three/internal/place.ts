/**
 * What every world is built of (the arena, worlds/track.ts, worlds/snow.ts): one group that is shown or hidden whole,
 * the meshes that carry an outline, and everything to free with it. Still scenery is merged into as few meshes as its
 * materials allow: a mesh is a draw call.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MotionKit } from '../types';
import { hullMaterial, type SharedUniforms } from './materials';
import type { Props } from './props';

/** What the kit lends to a world of worlds/. */
export interface WorldTools {
  ramp: THREE.Texture;
  shared: SharedUniforms;
  /** Give the world's group as the parent, so its props are shown and hidden with it. */
  props: Pick<Props, 'create'>;
  burst: MotionKit['burst'];
}

export class Place {
  readonly group = new THREE.Group();
  private readonly hulls: THREE.Object3D[] = [];
  private readonly owned: { dispose(): void }[] = [];
  private hull: THREE.Material | null = null;

  constructor(
    name: string,
    protected readonly shared: SharedUniforms,
  ) {
    this.group.name = name;
  }

  /** Frees it with the place. */
  protected own<T extends { dispose(): void }>(thing: T): T {
    this.owned.push(thing);
    return thing;
  }

  /** A mesh of the scenery; `outline`: with the dark hull round it. The geometry and the material are the place's now. */
  protected add(geometry: THREE.BufferGeometry, material: THREE.Material, name: string, outline = false): THREE.Mesh {
    const mesh = new THREE.Mesh(this.own(geometry), this.own(material));
    mesh.name = name;
    this.group.add(mesh);
    if (outline) {
      this.hull ??= this.own(hullMaterial(this.shared));
      const hull = new THREE.Mesh(geometry, this.hull);
      hull.name = `${name} outline`;
      mesh.add(hull);
      this.hulls.push(hull);
    }
    return mesh;
  }

  setActive(on: boolean): void {
    this.group.visible = on;
  }

  setOutlines(on: boolean): void {
    for (const h of this.hulls) h.visible = on;
  }

  dispose(): void {
    for (const thing of this.owned) thing.dispose();
    this.group.removeFromParent();
  }
}

/**
 * A box with round edges, the shape of three's RoundedBoxGeometry. Theirs comes in loose triangles (675 to 1,800
 * vertices): welding them costs more than building the box with an index in the first place. No texture coordinates.
 */
export function roundBox(w: number, h: number, d: number, segments: number, radius: number): THREE.BufferGeometry {
  // an odd number of cells a side: the middle one is the flat face, the others bend round the edge
  const n = segments * 2 + 1;
  const r = Math.min(w / 2, h / 2, d / 2, radius);
  const g = new THREE.BoxGeometry(1, 1, 1, n, n, n);
  g.deleteAttribute('uv');
  const p = g.attributes.position.array;
  const normals = g.attributes.normal.array;
  const half = [w / 2 - r, h / 2 - r, d / 2 - r];
  const v = [0, 0, 0];
  for (let i = 0; i < p.length; i += 3) {
    for (let a = 0; a < 3; a++) v[a] = p[i + a] - (Math.sign(p[i + a]) * 0.5) / n;
    const length = Math.hypot(v[0], v[1], v[2]);
    for (let a = 0; a < 3; a++) {
      normals[i + a] = v[a] / length;
      p[i + a] = half[a] * Math.sign(p[i + a]) + (v[a] / length) * r;
    }
  }
  return g;
}

/** A part painted in one colour, for merging with parts of other colours (a material with `vertexColors`). */
export function painted(part: THREE.BufferGeometry, colour: THREE.ColorRepresentation): THREE.BufferGeometry {
  const c = new THREE.Color(colour);
  const n = part.attributes.position.count;
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(out, i * 3);
  part.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return part;
}

/** A part whose colour runs from `at0` to `at1` along an axis (the pit's walls and floor): no texture, no draw call. */
export function shaded(part: THREE.BufferGeometry, axis: 'x' | 'y' | 'z', at0: number, colour0: string, at1: number, colour1: string): THREE.BufferGeometry {
  const a = new THREE.Color(colour0);
  const b = new THREE.Color(colour1);
  const c = new THREE.Color();
  const p = part.attributes.position;
  const out = new Float32Array(p.count * 3);
  const read = { x: p.getX, y: p.getY, z: p.getZ }[axis].bind(p);
  for (let i = 0; i < p.count; i++) c.copy(a).lerp(b, Math.min(1, Math.max(0, (read(i) - at0) / (at1 - at0)))).toArray(out, i * 3);
  part.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return part;
}

/** One geometry of many parts, indexed; the parts are freed. Only what all of them have is kept. */
export function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const keep = Object.keys(parts[0].attributes).filter((key) => parts.every((p) => p.attributes[key]));
  for (const p of parts) {
    for (const key of Object.keys(p.attributes)) if (!keep.includes(key)) p.deleteAttribute(key);
    if (!p.index) p.setIndex([...Array(p.attributes.position.count).keys()]);
  }
  const out = mergeGeometries(parts);
  if (!out) throw new Error('the parts do not merge');
  for (const p of parts) p.dispose();
  return out;
}
