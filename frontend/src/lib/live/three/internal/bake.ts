/**
 * The clips of the characters turned into the numbers of internal/rig.ts, once for all five bodies: they share the rig,
 * and the rest pose in the clips' file is the pose the bodies are bound in.
 */
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { BAKE_FPS, bakedRows, POSE_CLIPS, POSES, type BakedClip, type Pose } from '../pose';
import type { Breath } from './breathe';
import { RigBake, type Rig } from './rig';

/** The bones that move a vertex of a body, parents first: the columns of the pose texture. */
export const JOINTS = [
  'hips',
  'spine',
  'chest',
  'upperarm.l',
  'lowerarm.l',
  'wrist.l',
  'hand.l',
  'upperarm.r',
  'lowerarm.r',
  'wrist.r',
  'hand.r',
  'head',
  'upperleg.l',
  'lowerleg.l',
  'foot.l',
  'toes.l',
  'upperleg.r',
  'lowerleg.r',
  'foot.r',
  'toes.r',
] as const;
export type Joint = (typeof JOINTS)[number];

export function jointIndex(name: Joint): number {
  return JOINTS.indexOf(name);
}

/** The clip of a pose in the file, or the one that stands in for it. */
function clipFor(pose: Pose, clips: THREE.AnimationClip[]): THREE.AnimationClip {
  const { clip, or } = POSE_CLIPS[pose];
  const found = clips.find((c) => c.name === clip) ?? clips.find((c) => c.name === or);
  if (!found) throw new Error(`no clip ${clip}`);
  return found;
}

export async function bakeRig(file: Pick<GLTF, 'scene' | 'animations'>, breath: Breath): Promise<Rig> {
  const { scene, animations } = file;
  scene.updateMatrixWorld(true);
  const bones = JOINTS.map((name) => {
    const bone = scene.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
    if (!bone) throw new Error(`no bone ${name}`);
    return bone;
  });
  const inverses = bones.map((b) => b.matrixWorld.clone().invert());
  const parent = new Int8Array(bones.length);
  const pivot = new Float32Array(bones.length * 3);
  bones.forEach((bone, j) => {
    let p = bone.parent;
    while (p && !bones.includes(p)) p = p.parent;
    parent[j] = p ? bones.indexOf(p) : -1;
    new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld).toArray(pivot, j * 3);
  });
  // poses of one clip share its rows
  const layout = {} as Record<Pose, BakedClip>;
  const baked = new Map<THREE.AnimationClip, BakedClip>();
  let rows = 0;
  for (const pose of POSES) {
    const clip = clipFor(pose, animations);
    let info = baked.get(clip);
    if (!info) {
      info = { row: rows, rows: bakedRows(clip.duration), duration: clip.duration };
      rows += info.rows;
      baked.set(clip, info);
    }
    layout[pose] = info;
  }
  const bake = new RigBake(JOINTS, parent, pivot, rows);
  const mixer = new THREE.AnimationMixer(scene);
  const m = new THREE.Matrix4();
  const frame = new Float64Array(bones.length * 12);
  for (const [clip, info] of baked) {
    const action = mixer.clipAction(clip);
    action.play();
    for (let k = 0; k < info.rows; k++) {
      action.time = Math.min(k / BAKE_FPS, clip.duration);
      mixer.update(0);
      scene.updateMatrixWorld(true);
      for (let j = 0; j < bones.length; j++) {
        const e = m.multiplyMatrices(bones[j].matrixWorld, inverses[j]).elements;
        for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) frame[j * 12 + r * 4 + c] = e[c * 4 + r];
      }
      bake.row(info.row + k, frame, k === 0);
      await breath.take();
    }
    action.stop();
    mixer.uncacheAction(clip);
  }
  mixer.uncacheRoot(scene);
  return bake.finish(layout);
}
