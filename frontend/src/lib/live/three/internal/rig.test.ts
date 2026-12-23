import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { rng } from '../arenaPlan';
import { clipFrame, POSE_CLIPS, POSES, type Pose } from '../pose';
import { JOINTS } from '../crew.gen';
import { bakeRig, jointIndex } from './bake';
import { BodyPose } from './bodyPose';
import { Breath } from '../breathe';
import { clipsFile } from './clips.testing';
import { jointAt, MATRIX_STRIDE, mixPose, newPose, readPose, rigBytes, writeMatrices, type Rig } from './rig';

/** Metres to a model unit, about: a body is 2.2 m and 2.2 units high. */
const FRAME = 1 / 60;
const J = JOINTS.length;

let file: GLTF;
let rig: Rig;
beforeAll(async () => {
  file = await clipsFile();
  rig = await bakeRig(file, new Breath());
});

/** Where every joint is in written matrices. */
function joints(m: Float32Array): THREE.Vector3[] {
  return JOINTS.map((_, j) => new THREE.Vector3(jointAt(rig, m, 0, j, 0), jointAt(rig, m, 0, j, 1), jointAt(rig, m, 0, j, 2)));
}

function farthest(a: THREE.Vector3[], b: THREE.Vector3[]): number {
  return Math.max(...a.map((p, j) => p.distanceTo(b[j])));
}

describe('the baked rig', () => {
  it('takes at most 270 KB', () => {
    expect(rigBytes(rig)).toBeLessThan(270 * 1024);
  });

  it('shows a clip as its file has it, between the baked frames too', () => {
    const mixer = new THREE.AnimationMixer(file.scene);
    const bones = JOINTS.map((n) => file.scene.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(n))!);
    const out = new Float32Array(J * MATRIX_STRIDE);
    const pose = newPose(rig);
    for (const [name, clip] of [['run', 'Running_A'], ['cheer', 'Cheer'], ['lie', 'Death_A']] as [Pose, string][]) {
      const action = mixer.clipAction(file.animations.find((c) => c.name === clip)!);
      action.play();
      for (const t of [0.02, 0.211, 0.4, 0.655]) {
        action.time = t;
        mixer.update(0);
        file.scene.updateMatrixWorld(true);
        const want = bones.map((b) => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld));
        readPose(rig, clipFrame(rig.clips[name], t, POSE_CLIPS[name].end === 'loop'), pose);
        writeMatrices(rig, pose, out, 0);
        expect(farthest(joints(out), want)).toBeLessThan(0.012);
      }
      action.stop();
    }
  });

  it('blends by turning: an arm half way between two poses is as long as in either', () => {
    const a = newPose(rig);
    const b = newPose(rig);
    readPose(rig, rig.clips.cheer.row + 20, a);
    readPose(rig, rig.clips.run.row + 3, b);
    mixPose(a, b, 0.5, a);
    const out = new Float32Array(J * MATRIX_STRIDE);
    writeMatrices(rig, a, out, 0);
    const at = joints(out);
    const [elbow, wrist] = [jointIndex('lowerarm.r'), jointIndex('wrist.r')];
    const bind = new THREE.Vector3().fromArray(rig.pivot, elbow * 3).distanceTo(new THREE.Vector3().fromArray(rig.pivot, wrist * 3));
    expect(at[elbow].distanceTo(at[wrist])).toBeCloseTo(bind, 4);
  });
});

describe('a body from pose to pose', () => {
  it('has no jump at a switch, however soon the switch is cut short by the next', () => {
    const r = rng(7);
    const body = new BodyPose(rig, 0.3);
    const out = new Float32Array(J * MATRIX_STRIDE);
    body.step(FRAME);
    body.write(out, 0);
    let was = joints(out);
    let most = 0;
    let cuts = 0;
    let wait = 0;
    for (let i = 0; i < 6000; i++) {
      const { switches } = body.machine;
      if (--wait < 0) {
        wait = Math.floor(r() * 14);
        if (body.machine.weight < 1) cuts++;
        body.machine.set(POSES[Math.floor(r() * POSES.length)]);
      }
      body.step(FRAME);
      body.write(out, 0);
      const now = joints(out);
      if (body.machine.switches !== switches) most = Math.max(most, farthest(now, was));
      was = now;
    }
    expect(cuts).toBeGreaterThan(200);
    expect(most).toBeLessThan(0.05);
  });

  it('throws with the arms while the legs run on', () => {
    const plain = new BodyPose(rig, 0);
    const armed = new BodyPose(rig, 0);
    const a = new Float32Array(J * MATRIX_STRIDE);
    const b = new Float32Array(J * MATRIX_STRIDE);
    let arms = 0;
    let was: THREE.Vector3[] | null = null;
    let most = 0;
    for (let i = 0; i < 120; i++) {
      for (const p of [plain, armed]) p.machine.set('run');
      armed.upper.play(i >= 30 && i < 100 ? 'throw' : null);
      for (const p of [plain, armed]) p.step(FRAME);
      plain.write(a, 0);
      armed.write(b, 0);
      const [pa, pb] = [joints(a), joints(b)];
      for (const leg of ['hips', 'upperleg.l', 'foot.l', 'foot.r'] as const) {
        expect(pa[jointIndex(leg)].distanceTo(pb[jointIndex(leg)])).toBeLessThan(1e-6);
      }
      arms = Math.max(arms, pa[jointIndex('hand.r')].distanceTo(pb[jointIndex('hand.r')]));
      if (was && i === 30) most = farthest(pb, was);
      was = pb;
    }
    expect(arms).toBeGreaterThan(0.3);
    expect(most).toBeLessThan(0.2);
    // and it has let go
    expect(joints(a)[jointIndex('hand.r')].distanceTo(joints(b)[jointIndex('hand.r')])).toBeLessThan(1e-6);
  });
});
