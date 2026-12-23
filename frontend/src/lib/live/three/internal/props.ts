/**
 * The models of the worlds (props.gen.ts): one file a world, one node a prop, one material and one small picture for
 * all of them. A batch is many copies of one prop in one draw call, and one more where it has an outline.
 */
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { PROPS, PROP_FILES, type PropInfo } from '../props.gen';
import type { MotionKit, PropBatch, PropId, PropSpot } from '../types';
import type { Blobs } from './blobs';
import { UNITS } from './crowd';
import { hullMaterial, toon, type SharedUniforms } from './materials';

export type PropSet = keyof typeof PROP_FILES;
type PropOptions = Parameters<MotionKit['createProps']>[2];

/** Every prop the interface names is in the files, and the other way round it does not have to be. */
const INFO: Record<PropId, PropInfo> = PROPS;

/** What the batches of one world's props share. */
interface Atlas {
  material: THREE.Material;
  map: THREE.Texture | null;
  users: number;
}

/** One prop, ready to be drawn many times. */
interface Model {
  geometry: THREE.BufferGeometry;
  /** The same triangles with normals averaged at the corners: a hull without gaps at the edges. */
  hull: THREE.BufferGeometry;
  atlas: Atlas;
  /** The colour of its tinted part when a spot gives none. */
  tint: string;
  users: number;
}

const _m = new THREE.Matrix4();
const _squash = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _gone = new THREE.Matrix4().makeScale(0, 0, 0);

/** The toon look with the picture's colours; the instance's colour only where the model says so (`_tint`). */
function propMaterial(ramp: THREE.Texture, map: THREE.Texture | null): THREE.Material {
  const mat = toon('#ffffff', ramp, { map });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float _tint;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor = mix(vec3(1.0), vColor, _tint);');
  };
  mat.customProgramCacheKey = () => 'meldy-prop';
  return mat;
}

class Batch implements PropBatch {
  readonly mesh: THREE.InstancedMesh;
  readonly outline: THREE.InstancedMesh | null;
  /** Metres; 0: none. */
  private readonly shadow: number;
  private readonly tints: string[];
  private live: number;

  constructor(
    readonly model: Model,
    hull: THREE.Material | null,
    readonly capacity: number,
    options: PropOptions,
    private readonly gone: (batch: Batch) => void,
  ) {
    this.live = capacity;
    this.shadow = options?.shadow ?? 0;
    this.mesh = new THREE.InstancedMesh(model.geometry, model.atlas.material, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.outline = hull ? new THREE.InstancedMesh(model.hull, hull, capacity) : null;
    if (this.outline) {
      this.outline.instanceMatrix = this.mesh.instanceMatrix;
      this.outline.frustumCulled = false;
      this.mesh.add(this.outline);
    }
    this.tints = Array<string>(capacity).fill(model.tint);
    for (let i = 0; i < capacity; i++) {
      this.mesh.setMatrixAt(i, _gone);
      this.mesh.setColorAt(i, _c.set(model.tint));
    }
  }

  set(i: number, at: PropSpot | null): void {
    if (i < 0 || i >= this.capacity) return;
    if (!at) {
      this.mesh.setMatrixAt(i, _gone);
      return;
    }
    const scale = at.scale ?? 1;
    const squash = at.squash ?? 0;
    _p.set(at.x / UNITS, (at.z ?? 0) / UNITS, at.y / UNITS);
    _q.setFromEuler(_e.set(at.tilt ?? 0, at.turn ?? 0, at.roll ?? 0, 'YXZ'));
    _m.compose(_p, _q, _s.setScalar(scale));
    if (squash !== 0) {
      // straight down in the world, however the prop is turned: a rolling ball is flat where it meets the ground
      _squash.makeScale(1 + squash / 2, 1 - squash, 1 + squash / 2);
      _squash.setPosition((-_p.x * squash) / 2, _p.y * squash, (-_p.z * squash) / 2);
      _m.premultiply(_squash);
    }
    this.mesh.setMatrixAt(i, _m);
    const tint = at.tint ?? this.model.tint;
    if (tint !== this.tints[i]) {
      this.tints[i] = tint;
      this.mesh.setColorAt(i, _c.set(tint));
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }

  commit(count = this.capacity): void {
    this.live = Math.min(this.capacity, Math.max(0, count));
    this.mesh.count = this.live;
    if (this.outline) this.outline.count = this.live;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** A soft shadow under each copy; it stays on the floor and fades as the prop goes up. */
  pushShadows(blobs: Blobs): void {
    if (this.shadow <= 0 || !this.mesh.visible || !this.mesh.parent?.visible) return;
    const m = this.mesh.instanceMatrix.array;
    for (let i = 0; i < this.live; i++) {
      const k = i * 16;
      // the size it is drawn at: the length of the matrix's first column
      const scale = Math.hypot(m[k], m[k + 1], m[k + 2]);
      if (scale < 0.05) continue;
      const h = Math.max(0, m[k + 13]);
      const r = this.shadow * scale * Math.max(0.4, 1 - 0.12 * h);
      blobs.push(m[k + 12], 0.02, m[k + 14], r, Math.max(0.25, 1 - 0.15 * h), 0, 0, 0, 0);
    }
  }

  dispose(): void {
    this.gone(this);
    this.outline?.dispose();
    this.mesh.dispose();
    this.mesh.removeFromParent();
  }
}

/** A prop its file does not have: nothing is drawn in its place. */
class NoBatch implements PropBatch {
  constructor(readonly capacity: number) {}
  set(): void {}
  commit(): void {}
  dispose(): void {}
}

export class Props {
  private readonly models = new Map<PropId, Model>();
  private readonly loads = new Map<PropSet, Promise<boolean>>();
  private readonly batches: Batch[] = [];
  private readonly hull: THREE.Material;
  private outlines = true;

  constructor(
    private readonly ramp: THREE.Texture,
    shared: SharedUniforms,
    private readonly fetchFile: (file: string) => Promise<GLTF>,
    /** Where a batch is drawn when its maker names no place of its own. */
    private readonly scene: THREE.Object3D,
  ) {
    this.hull = hullMaterial(shared);
  }

  /** The files of a world, once; false: they did not come. A failed try is forgotten, so the next one asks again. */
  load(set: PropSet): Promise<boolean> {
    const known = this.loads.get(set);
    if (known) return known;
    const ask = this.fetchFile(PROP_FILES[set]).then(
      (file) => {
        this.add(file.scene);
        return true;
      },
      () => {
        this.loads.delete(set);
        return false;
      },
    );
    this.loads.set(set, ask);
    return ask;
  }

  /** Takes the props of a loaded file over: a mesh for each, named by its PropId, with one material between them. */
  add(root: THREE.Object3D): void {
    let atlas: Atlas | null = null;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      if (!mesh.isMesh || !(mesh.name in INFO)) return;
      if (!atlas) {
        const map = mesh.material.map;
        atlas = { material: propMaterial(this.ramp, map), map, users: 0 };
      }
      mesh.material.dispose();
      const geometry = mesh.geometry;
      const hull = new THREE.BufferGeometry();
      hull.setAttribute('position', geometry.attributes.position);
      hull.setAttribute('normal', geometry.attributes._smooth ?? geometry.attributes.normal);
      hull.setIndex(geometry.index);
      geometry.deleteAttribute('_smooth');
      const id = mesh.name as PropId;
      this.models.set(id, { geometry, hull, atlas, tint: INFO[id].tint ?? '#ffffff', users: 0 });
    });
  }

  create(id: PropId, capacity: number, options: PropOptions = {}, parent: THREE.Object3D = this.scene): PropBatch {
    const model = this.models.get(id);
    if (!model) return new NoBatch(capacity);
    model.users++;
    model.atlas.users++;
    const batch = new Batch(model, options.outline ? this.hull : null, capacity, options, (b) => this.release(b));
    batch.mesh.name = `prop ${id}`;
    if (batch.outline) batch.outline.visible = this.outlines;
    this.batches.push(batch);
    parent.add(batch.mesh);
    return batch;
  }

  /** The last batch of a prop takes its buffers off the graphics card (they come back with the next one). */
  private release(batch: Batch): void {
    const i = this.batches.indexOf(batch);
    if (i < 0) return;
    this.batches.splice(i, 1);
    const { model } = batch;
    if (--model.users === 0) {
      model.geometry.dispose();
      model.hull.dispose();
    }
    if (--model.atlas.users === 0) {
      model.atlas.material.dispose();
      model.atlas.map?.dispose();
    }
  }

  setOutlines(on: boolean): void {
    this.outlines = on;
    for (const b of this.batches) if (b.outline) b.outline.visible = on;
  }

  pushShadows(blobs: Blobs): void {
    for (let i = 0; i < this.batches.length; i++) this.batches[i].pushShadows(blobs);
  }

  dispose(): void {
    for (const b of this.batches.slice()) b.dispose();
    this.models.clear();
    this.hull.dispose();
  }
}
