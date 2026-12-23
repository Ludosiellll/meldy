/**
 * The bodies as they were packed before the lighter ones (assets.gen.ts): skinned parts, the cape and the hat as separate
 * meshes under the rig. Turned here into the form of the new files. Goes away with those files.
 */
import * as THREE from 'three';
import { jointIndex, JOINTS } from './bake';
import { BODY_HEIGHT, type BodyFit } from './bodies';

function firstSkinned(root: THREE.Object3D): THREE.SkinnedMesh {
  let found: THREE.SkinnedMesh | null = null;
  root.traverse((o) => {
    if (!found && (o as THREE.SkinnedMesh).isSkinnedMesh) found = o as THREE.SkinnedMesh;
  });
  if (!found) throw new Error('no skinned mesh in a body');
  return found;
}

/** The rig's joint for a bone (JOINTS by the loader's spelling of the names), -1 for one that moves nothing. */
function jointsOf(bones: THREE.Bone[]): number[] {
  const names = JOINTS.map((n) => THREE.PropertyBinding.sanitizeNodeName(n));
  return bones.map((b) => names.indexOf(b.name));
}

export function legacyBody(scene: THREE.Object3D): { geometry: THREE.BufferGeometry; fit: BodyFit } {
  scene.updateMatrixWorld(true);
  const { bones, boneInverses } = firstSkinned(scene).skeleton;
  const jointOf = jointsOf(bones);
  const pos: number[] = [];
  const nrm: number[] = [];
  const uv: number[] = [];
  const packed: number[] = [];
  const index: number[] = [];
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  const joints = new THREE.Vector4();
  const weights = new THREE.Vector4();
  let headTop = -Infinity;
  let headMinX = Infinity;
  let headMaxX = -Infinity;
  let minY = Infinity;
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    let toBind: THREE.Matrix4;
    let rigid = -1;
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
      toBind = (mesh as THREE.SkinnedMesh).bindMatrix;
    } else {
      let p: THREE.Object3D | null = mesh.parent;
      while (p && !bones.includes(p as THREE.Bone)) p = p.parent;
      if (!p) return;
      const bone = bones.indexOf(p as THREE.Bone);
      rigid = jointOf[bone];
      toBind = boneInverses[bone].clone().invert().multiply(p.matrixWorld.clone().invert()).multiply(mesh.matrixWorld);
    }
    nm.getNormalMatrix(toBind);
    const geo = mesh.geometry;
    const { position: P, normal: N, uv: U, skinIndex: J, skinWeight: W } = geo.attributes;
    const isHat = /_(Hat|Helmet)$/.test(mesh.name) ? 1 : 0;
    const isHead = /_Head(_Hooded)?$/.test(mesh.name);
    const base = pos.length / 3;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(toBind);
      pos.push(v.x, v.y, v.z);
      minY = Math.min(minY, v.y);
      if (isHead) {
        headTop = Math.max(headTop, v.y);
        headMinX = Math.min(headMinX, v.x);
        headMaxX = Math.max(headMaxX, v.x);
      }
      n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      nrm.push(n.x, n.y, n.z);
      uv.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0);
      if (rigid >= 0) {
        packed.push(rigid, rigid, 255, isHat);
        continue;
      }
      // the two strongest bones carry the vertex
      joints.fromBufferAttribute(J as THREE.BufferAttribute, i);
      weights.fromBufferAttribute(W as THREE.BufferAttribute, i);
      const order = [0, 1, 2, 3].sort((k, l) => weights.getComponent(l) - weights.getComponent(k));
      const [wa, wb] = [weights.getComponent(order[0]), weights.getComponent(order[1])];
      const ja = jointOf[joints.getComponent(order[0])];
      packed.push(ja, wb > 0 ? jointOf[joints.getComponent(order[1])] : ja, Math.round((255 * wa) / (wa + wb)), isHat);
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) index.push(base + geo.index.getX(i));
    else for (let i = 0; i < P.count; i++) index.push(base + i);
    geo.dispose();
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('kitBones', new THREE.Uint8BufferAttribute(packed, 4));
  geometry.setIndex(index);
  const scale = BODY_HEIGHT / (headTop - minY);
  const head = new THREE.Vector3().setFromMatrixPosition(boneInverses[jointOf.indexOf(jointIndex('head'))].clone().invert());
  // accessories are modelled for a head 0.62 m wide (style board), sitting 6 cm into the top of the head
  return { geometry, fit: { scale, lift: -minY * scale, place: [head.x, headTop - 0.06 / scale, head.z, (headMaxX - headMinX) / 0.62] } };
}
