/**
 * The players of one body model or one pair of hats: an InstancedMesh, with its outline or a ghost's depth pass drawn from
 * the same instances. A player holds a slot; when one leaves, the last takes its place.
 */
import * as THREE from 'three';
import { uploadFirst } from './upload';

/** Players a batch holds; the kit draws up to this many players (the server's room holds 60). */
export const MAX_PLAYERS = 64;

export interface Slot {
  batch: Batch | null;
  index: number;
}

export interface Pass {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

export class Batch {
  readonly mesh: THREE.InstancedMesh;
  readonly outline: THREE.InstancedMesh | null;
  /** A ghost's depth alone, before its colour. */
  readonly depth: THREE.InstancedMesh | null;
  /** The player's row in the pose texture, and how solid a ghost is. */
  readonly anim = new Float32Array(MAX_PLAYERS * 2);
  /** The clothes' colour (linear); in w a body says whether a hat replaces its own, a hat who wears it (materials.ts). */
  readonly tint = new Float32Array(MAX_PLAYERS * 4);
  private readonly animAttr = new THREE.InstancedBufferAttribute(this.anim, 2);
  private readonly tintAttr = new THREE.InstancedBufferAttribute(this.tint, 4);
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly owners: (Slot | null)[] = [];
  count = 0;

  constructor(name: string, main: Pass, extra: { outline?: Pass; depth?: Pass } = {}) {
    this.animAttr.setUsage(THREE.DynamicDrawUsage);
    this.tintAttr.setUsage(THREE.DynamicDrawUsage);
    this.mesh = this.pass(main, name);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.outline = extra.outline ? this.pass(extra.outline, `${name} outline`) : null;
    this.depth = extra.depth ? this.pass(extra.depth, `${name} depth`) : null;
  }

  private pass({ geometry: source, material }: Pass, name: string): THREE.InstancedMesh {
    // the model's own buffers, with this batch's instances beside them
    const geometry = new THREE.BufferGeometry();
    for (const [key, attr] of Object.entries(source.attributes)) geometry.setAttribute(key, attr);
    geometry.index = source.index;
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    geometry.setAttribute('kitAnim', this.animAttr);
    geometry.setAttribute('kitTint', this.tintAttr);
    this.geometries.push(geometry);
    const mesh = new THREE.InstancedMesh(geometry, material, MAX_PLAYERS);
    if (this.mesh) mesh.instanceMatrix = this.mesh.instanceMatrix;
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.visible = false;
    mesh.name = name;
    return mesh;
  }

  get matrices(): Float32Array {
    return this.mesh.instanceMatrix.array as Float32Array;
  }

  add(slot: Slot): void {
    if (this.count >= MAX_PLAYERS) throw new Error(`more than ${MAX_PLAYERS} players`);
    slot.batch = this;
    slot.index = this.count++;
    this.owners[slot.index] = slot;
  }

  remove(slot: Slot): void {
    const last = this.count - 1;
    const i = slot.index;
    if (i !== last) {
      const moved = this.owners[last] as Slot;
      this.matrices.copyWithin(i * 16, last * 16, last * 16 + 16);
      this.anim.copyWithin(i * 2, last * 2, last * 2 + 2);
      this.tint.copyWithin(i * 4, last * 4, last * 4 + 4);
      this.owners[i] = moved;
      moved.index = i;
    }
    this.owners[last] = null;
    this.count = last;
    slot.batch = null;
    slot.index = -1;
  }

  /** Shows the first `n` instances. */
  show(n: number, outlines: boolean): void {
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (this.outline) {
      this.outline.count = n;
      this.outline.visible = n > 0 && outlines;
    }
    if (this.depth) {
      this.depth.count = n;
      this.depth.visible = n > 0;
    }
  }

  /** After the frame's writes: upload and show what is used. */
  finish(outlines: boolean): void {
    const n = this.count;
    this.show(n, outlines);
    if (n === 0) return;
    uploadFirst(this.mesh.instanceMatrix, n);
    uploadFirst(this.animAttr, n);
    uploadFirst(this.tintAttr, n);
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    this.mesh.dispose();
    this.outline?.dispose();
    this.depth?.dispose();
  }
}
