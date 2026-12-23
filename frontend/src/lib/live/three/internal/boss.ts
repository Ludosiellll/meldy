/**
 * The boss «Дедлайн», as the teacher picks: `skeleton` (KayKit Skeleton Warrior with an alarm clock strapped to its
 * chest and red eyes) or `clock` (our own alarm-clock brute built from primitives). Either is one SkinnedMesh with a
 * few material groups and one outline hull: the clock's moving parts (hands, bells, hammer, legs, arms) are bones.
 */
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SKELETON_FIT } from '../crew.gen';
import type { Blobs } from './blobs';
import { canvasTexture, FONT, hullMaterial, toon, type SharedUniforms } from './materials';
import { merged, roundBox } from './place';
import { UNITS } from './crowd';

import type { BossKind, BossPhase } from '../types';
import { GAITS, POINT_S, STOMP_BLOW, STOMP_S, STRIKES, STRIKE_BLOW, STRIKE_S, mixPose, runPose, smooth, stagePose, strikePose, whirl, type ClockPose } from './clockPose';

/** Seconds from setPhase('stomp') to the blow on the floor. */
export const STOMP_IMPACT: Record<BossKind, number> = { skeleton: 0.7, clock: STOMP_BLOW };
/** A new phase takes the clock over from the pose it is in, over this long. */
const TAKE_OVER_S = 0.12;
/** The shadow's radius against the height, and how it shrinks and fades as the boss leaves the ground by its height. */
const SHADOW_R = 0.42;

const RED = '#e2283d';
const GOLD = '#ffcf3a';
const DARK = '#2a2235';

/** A geometry with every attribute the boss mesh needs, bound rigidly to one bone. */
function rigid(g: THREE.BufferGeometry, bone: number, color: THREE.ColorRepresentation, matrix?: THREE.Matrix4): THREE.BufferGeometry {
  if (matrix) g.applyMatrix4(matrix);
  const n = g.attributes.position.count;
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
  if (!g.attributes.normal) g.computeVertexNormals();
  const c = new THREE.Color(color);
  const col = new Float32Array(n * 3);
  const si = new Uint16Array(n * 4);
  const sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
    si[i * 4] = bone;
    sw[i * 4] = 1;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  for (const key of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color', 'skinIndex', 'skinWeight'].includes(key)) g.deleteAttribute(key);
  return g;
}

/** A copy of a loaded geometry with plain float attributes (the files store normals and uvs quantized). */
function floatify(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const key of ['position', 'normal', 'uv', 'skinIndex', 'skinWeight']) {
    const a = src.getAttribute(key) as THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined;
    if (!a) continue;
    const n = a.count;
    const size = a.itemSize;
    const out = key === 'skinIndex' ? new Uint16Array(n * size) : new Float32Array(n * size);
    for (let i = 0; i < n; i++) {
      out[i * size] = a.getX(i);
      if (size > 1) out[i * size + 1] = a.getY(i);
      if (size > 2) out[i * size + 2] = a.getZ(i);
      if (size > 3) out[i * size + 3] = a.getW(i);
    }
    g.setAttribute(key, new THREE.BufferAttribute(out, size));
  }
  if (src.index) g.setIndex(src.index.clone());
  return g;
}

/** The merged mesh carries colours: white for a part that has a picture. */
function white(g: THREE.BufferGeometry): THREE.BufferGeometry {
  return g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
}

function dialTexture(): THREE.CanvasTexture {
  return canvasTexture(512, 512, (g, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const grd = g.createRadialGradient(cx, cy - 60, 40, cx, cy, 250);
    grd.addColorStop(0, '#fffdf5');
    grd.addColorStop(1, '#f1e3c4');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(cx, cy, 250, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = DARK;
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      const big = i % 5 === 0;
      g.save();
      g.translate(cx, cy);
      g.rotate(a);
      g.fillRect(-(big ? 7 : 3), -236, big ? 14 : 6, big ? 38 : 16);
      g.restore();
    }
    g.font = `800 64px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    ([['12', 0], ['3', 90], ['6', 180], ['9', 270]] as const).forEach(([s, deg]) => {
      const a = (deg / 180) * Math.PI;
      g.fillText(s, cx + Math.sin(a) * 168, cy - Math.cos(a) * 168);
    });
  });
}

interface ClockBones {
  root: THREE.Bone;
  minute: THREE.Bone;
  hour: THREE.Bone;
  bells: THREE.Bone[];
  hammer: THREE.Bone;
}

/**
 * How round the small clocks are against the one on the stage: the one on the skeleton's chest, and a whole clock lower
 * than SMALL_M metres (a hunter beside the first one). Their corners do not show at that size, and three hunters over a
 * class of forty would pass a frame's budget of triangles.
 */
const COARSE = 0.55;
const SMALL_M = 4;
/** Segments of a round part. */
const seg = (n: number, round: number) => Math.max(4, Math.round(n * round));

/**
 * The alarm clock as parts on bones. `parent` gets the clock's root bone at `place` (local to it); returns the parts
 * (in the parent's rest world space) by material: 0 toon colours, 1 the dial.
 */
function buildClock(
  parent: THREE.Object3D,
  place: THREE.Matrix4,
  bones: THREE.Bone[],
  options: { face: boolean; round: number },
): { parts: THREE.BufferGeometry[][]; bones: ClockBones } {
  const root = new THREE.Bone();
  root.name = 'clock';
  place.decompose(root.position, root.quaternion, root.scale);
  parent.add(root);
  const mk = (name: string, x: number, y: number, z: number, rz = 0) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    b.rotation.z = rz;
    root.add(b);
    return b;
  };
  const minute = mk('minute', 0, 0, 0.38);
  const hour = mk('hour', 0, 0, 0.38);
  const bellL = mk('bell.l', -0.55, 0.92, 0, 0.55);
  const bellR = mk('bell.r', 0.55, 0.92, 0, -0.55);
  const hammer = mk('hammer', 0, 1.0, 0);
  const all = [root, minute, hour, bellL, bellR, hammer];
  const base = bones.length;
  bones.push(...all);
  parent.updateMatrixWorld(true);
  const idx = (b: THREE.Bone) => base + all.indexOf(b);
  const w = (b: THREE.Bone) => b.matrixWorld.clone();
  const toonParts: THREE.BufferGeometry[] = [];
  const dialParts: THREE.BufferGeometry[] = [];
  const add = (geo: THREE.BufferGeometry, bone: THREE.Bone, color: string, local?: THREE.Matrix4) => {
    const m = w(bone);
    if (local) m.multiply(local);
    toonParts.push(rigid(geo, idx(bone), color, m));
  };
  const T = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s?: readonly [number, number, number]) =>
    new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(...(s ?? [1, 1, 1])));
  const n = (k: number) => seg(k, options.round);
  add(new THREE.CylinderGeometry(1, 1, 0.7, n(48)), root, RED, T(0, 0, 0, Math.PI / 2));
  add(new THREE.TorusGeometry(0.93, 0.09, n(12), n(48)), root, GOLD, T(0, 0, 0.36));
  dialParts.push(rigid(new THREE.CircleGeometry(0.9, n(48)), idx(root), '#ffffff', w(root).multiply(T(0, 0, 0.352))));
  add(new THREE.BoxGeometry(0.045, 0.62, 0.03), minute, DARK, T(0, 0.26, 0));
  add(new THREE.BoxGeometry(0.06, 0.42, 0.03), hour, DARK, T(0, 0.16, 0.01));
  add(new THREE.CylinderGeometry(0.07, 0.07, 0.06, n(16)), root, GOLD, T(0, 0, 0.4, Math.PI / 2));
  for (const bell of [bellL, bellR]) {
    add(new THREE.SphereGeometry(0.42, n(28), n(14), 0, Math.PI * 2, 0, Math.PI / 2), bell, GOLD, T(0, 0.05, 0));
    add(new THREE.SphereGeometry(0.08, n(10), n(8)), bell, GOLD, T(0, 0.5, 0));
  }
  add(new THREE.CylinderGeometry(0.035, 0.035, 0.42, n(8)), hammer, DARK, T(0, 0.2, 0));
  add(new THREE.SphereGeometry(0.09, n(12), n(8)), hammer, DARK, T(0, 0.42, 0));
  add(new THREE.TorusGeometry(0.3, 0.06, n(8), n(20), Math.PI), root, DARK, T(0, 0.98, -0.2));
  if (options.face) {
    // an angry face on the dial: eyes, brows, a mouth with teeth
    const brow = roundBox(0.55, 0.13, 0.08, 2, 0.05);
    for (const sx of [-1, 1]) {
      add(new THREE.SphereGeometry(0.26, n(20), n(14)), root, '#ffffff', T(sx * 0.46, 0.38, 0.4, 0, 0, 0, [1, 0.8, 0.35]));
      add(new THREE.SphereGeometry(0.11, n(14), n(10)), root, '#15151f', T(sx * 0.4, 0.33, 0.49, 0, 0, 0, [1, 1, 0.4]));
      add(brow.clone(), root, DARK, T(sx * 0.46, 0.68, 0.46, 0, 0, sx * 0.42));
    }
    add(roundBox(0.9, 0.3, 0.06, 2, 0.1), root, '#3a0f1a', T(0, -0.52, 0.43));
    for (let i = 0; i < 4; i++) add(new THREE.ConeGeometry(0.07, 0.14, 4), root, '#ffffff', T(-0.3 + i * 0.2, -0.43, 0.48, 0, 0, Math.PI));
  }
  return { parts: [toonParts, dialParts], bones: { root, minute, hour, bells: [bellL, bellR], hammer } };
}

function glowSprite(color: string, size: number): THREE.Sprite {
  const tex = canvasTexture(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.35, 'rgba(255,255,255,.45)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  s.scale.setScalar(size);
  return s;
}

/** One geometry with a group for each part, in the materials' order; the parts are left as they are. */
function grouped(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const out = mergeGeometries(parts, true);
  if (!out) throw new Error('the boss did not merge');
  return out;
}

const _v = new THREE.Vector3();

export class BossImpl {
  readonly group = new THREE.Group();
  readonly stompImpactS: number;
  phase: BossPhase = 'idle';
  /** 0…1: how hard the stage's red light glows. */
  alarm = 0.25;
  private readonly mesh: THREE.SkinnedMesh;
  private readonly hull: THREE.SkinnedMesh;
  private readonly clock: ClockBones;
  private readonly glow: THREE.Sprite;
  private readonly eyeGlow: THREE.Sprite;
  private readonly disposables: { dispose(): void }[] = [];
  private t = 0;
  private phaseT = 0;
  private facing = 0;
  private target = 0;
  private x = 0;
  private y = 0;
  /** Height over the floor, map units; undefined: what is under it. */
  private z: number | undefined;
  private size = 1;
  private tilt = 0;
  private roll = 0;
  /** Metres in a unit of its model, and how far its own move lifts it off its place now, metres (a leap). */
  private readonly modelScale: number;
  private lifted = 0;
  // skeleton
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  private headBone: THREE.Bone | null = null;
  private hips: THREE.Bone | null = null;
  private restHips = 0;
  private rising = false;
  private pending: BossPhase | null = null;
  // clock
  private body: THREE.Bone | null = null;
  private legs: THREE.Bone[] = [];
  private arms: THREE.Bone[] = [];
  // a chase: how it runs (GAITS) and the blow it is dealing (seconds since it began; -1 — none)
  private gait = 0;
  private strikeT = -1;
  private strikeKind = 0;
  private strikes = 0;
  /** The clock's pose as last drawn, and the one a new phase took over from. */
  private drawn: ClockPose | null = null;
  private from: ClockPose | null = null;
  private fromT = 0;

  constructor(
    readonly kind: BossKind,
    ramp: THREE.Texture,
    shared: SharedUniforms,
    skeletonGltf: GLTF | null,
    readonly height: number,
    /** Height of what is under a map point, map units. */
    private readonly groundAt: (x: number, y: number) => number,
  ) {
    this.group.name = `boss ${kind}`;
    this.stompImpactS = STOMP_IMPACT[kind];
    const own = <T extends { dispose(): void }>(x: T) => {
      this.disposables.push(x);
      return x;
    };
    const dial = own(dialTexture());
    let geometry: THREE.BufferGeometry;
    let hullGeometry: THREE.BufferGeometry;
    let materials: THREE.Material[];
    let skeleton: THREE.Skeleton;
    const holder = new THREE.Group();
    if (kind === 'skeleton') {
      if (!skeletonGltf) throw new Error('the skeleton model is not loaded');
      const { scene } = skeletonGltf;
      scene.updateMatrixWorld(true);
      const meshes: THREE.SkinnedMesh[] = [];
      scene.traverse((o) => {
        if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh);
      });
      const part = (material: string) => {
        const mesh = meshes.find((m) => m.name !== 'outline' && (m.material as THREE.Material).name === material);
        if (!mesh) throw new Error(`no ${material} in the skeleton`);
        return mesh;
      };
      const outline = meshes.find((m) => m.name === 'outline');
      if (!outline) throw new Error('no outline in the skeleton');
      const body = part('skeleton');
      const { bones, boneInverses } = body.skeleton;
      const { map } = body.material as THREE.MeshStandardMaterial;
      const scale = height / (SKELETON_FIT.maxY - SKELETON_FIT.minY);
      this.modelScale = scale;
      // the clock on the chest
      const chest = bones.find((b) => b.name === 'chest') as THREE.Bone;
      this.headBone = bones.find((b) => b.name === 'head') ?? null;
      this.hips = bones.find((b) => b.name === 'hips') ?? null;
      this.restHips = this.hips?.position.y ?? 0;
      const cp = new THREE.Vector3().setFromMatrixPosition(chest.matrixWorld);
      const clockWorld = new THREE.Matrix4().compose(
        new THREE.Vector3(0, cp.y + (height * 0.06) / scale, SKELETON_FIT.chestZ + 0.05 / scale),
        new THREE.Quaternion(),
        new THREE.Vector3(1, 1, 0.6).multiplyScalar((height * 0.105) / scale),
      );
      const all = [...bones];
      const clock = buildClock(chest, chest.matrixWorld.clone().invert().multiply(clockWorld), all, { face: false, round: COARSE });
      // inverse bind matrices of the new bones: their rest pose
      const inverses = [...boneInverses, ...all.slice(bones.length).map((b) => b.matrixWorld.clone().invert())];
      this.clock = clock.bones;
      const brass = merged(clock.parts[0]);
      geometry = grouped([white(floatify(body.geometry)), white(floatify(part('Glow').geometry)), brass, merged(clock.parts[1])]);
      hullGeometry = merged([floatify(outline.geometry), brass]);
      skeleton = new THREE.Skeleton(all, inverses);
      materials = [
        own(toon('#ffffff', ramp, { map: map ? own(map) : null })),
        own(new THREE.MeshBasicMaterial({ color: '#ff2236' })),
        own(toon('#ffffff', ramp, { vertexColors: true })),
        own(new THREE.MeshBasicMaterial({ map: dial })),
      ];
      scene.scale.setScalar(scale);
      scene.position.y = -SKELETON_FIT.minY * scale;
      // keep only the bones: the merged mesh takes the place of the file's
      for (const mesh of meshes) {
        mesh.geometry.dispose();
        mesh.removeFromParent();
      }
      holder.add(scene);
      this.mixer = new THREE.AnimationMixer(scene);
      for (const clip of skeletonGltf.animations) this.actions.set(clip.name, this.mixer.clipAction(clip));
    } else {
      // our own brute: a big alarm clock on legs, with fists
      const round = height < SMALL_M ? COARSE : 1;
      const n = (k: number) => seg(k, round);
      const bones: THREE.Bone[] = [];
      const body = new THREE.Bone();
      body.name = 'body';
      holder.add(body);
      bones.push(body);
      const toonParts: THREE.BufferGeometry[] = [];
      const clock = buildClock(body, new THREE.Matrix4().compose(new THREE.Vector3(0, 2.75, 0), new THREE.Quaternion(), new THREE.Vector3(1.55, 1.55, 1.55)), bones, { face: true, round });
      const limb = (name: string, x: number, y: number) => {
        const b = new THREE.Bone();
        b.name = name;
        b.position.set(x, y, 0);
        body.add(b);
        bones.push(b);
        return b;
      };
      const legs = [limb('leg.l', -0.75, 1.35), limb('leg.r', 0.75, 1.35)];
      const arms = [limb('arm.l', -1.45, 2.6), limb('arm.r', 1.45, 2.6)];
      holder.updateMatrixWorld(true);
      const shoe = roundBox(0.62, 0.32, 0.85, round < 1 ? 2 : 3, 0.14);
      legs.forEach((leg) => {
        const m = leg.matrixWorld;
        const bi = bones.indexOf(leg);
        toonParts.push(rigid(new THREE.CylinderGeometry(0.13, 0.13, 1.1, n(10)), bi, DARK, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, -0.55, 0))));
        toonParts.push(rigid(shoe.clone(), bi, RED, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, -1.15, 0.12))));
      });
      arms.forEach((arm, i) => {
        const sx = i ? 1 : -1;
        const m = arm.matrixWorld;
        const bi = bones.indexOf(arm);
        const rot = new THREE.Matrix4().compose(new THREE.Vector3(sx * 0.4, -0.25, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, sx * 1.1)), new THREE.Vector3(1, 1, 1));
        toonParts.push(rigid(new THREE.CylinderGeometry(0.1, 0.1, 1.0, n(10)), bi, DARK, m.clone().multiply(rot)));
        toonParts.push(rigid(new THREE.SphereGeometry(0.3, n(16), n(12)), bi, '#ffffff', m.clone().multiply(new THREE.Matrix4().makeTranslation(sx * 0.85, -0.5, 0.1))));
      });
      this.clock = clock.bones;
      this.body = body;
      this.legs = legs;
      this.arms = arms;
      hullGeometry = merged([...clock.parts[0], ...toonParts]);
      geometry = grouped([hullGeometry, merged(clock.parts[1])]);
      skeleton = new THREE.Skeleton(bones);
      materials = [own(toon('#ffffff', ramp, { vertexColors: true })), own(new THREE.MeshBasicMaterial({ map: dial }))];
      this.modelScale = height / 4.6;
      holder.scale.setScalar(this.modelScale);
    }
    own(geometry);
    own(hullGeometry);
    this.mesh = new THREE.SkinnedMesh(geometry, materials);
    this.mesh.name = `boss ${kind}`;
    this.mesh.frustumCulled = false;
    this.mesh.bind(skeleton, new THREE.Matrix4());
    this.hull = new THREE.SkinnedMesh(hullGeometry, own(hullMaterial(shared)));
    this.hull.name = `boss ${kind} outline`;
    this.hull.frustumCulled = false;
    this.hull.bind(skeleton, new THREE.Matrix4());
    holder.add(this.mesh, this.hull);
    this.group.add(holder);
    this.glow = glowSprite('#ff2a3a', height * 1.25);
    this.glow.position.set(0, height * 0.55, -1.2);
    this.glow.renderOrder = -1;
    this.eyeGlow = glowSprite('#ff2236', height * 0.42);
    this.eyeGlow.visible = kind === 'skeleton';
    this.group.add(this.glow, this.eyeGlow);
    own(this.glow.material);
    own(this.eyeGlow.material);
    own(this.glow.material.map as THREE.Texture);
    own(this.eyeGlow.material.map as THREE.Texture);
    this.setPhase('idle');
  }

  setPosition(x: number, y: number, z?: number): void {
    this.x = x;
    this.y = y;
    this.z = z;
  }

  setBody(b: { scale?: number; tilt?: number; roll?: number }): void {
    this.size = Math.max(0, b.scale ?? this.size);
    this.tilt = b.tilt ?? this.tilt;
    this.roll = b.roll ?? this.roll;
  }

  setFacing(rad: number): void {
    this.target = rad;
  }

  get striking(): boolean {
    return this.strikeT >= 0;
  }

  setGait(gait: number): void {
    this.gait = ((Math.trunc(gait) % GAITS) + GAITS) % GAITS;
    if (this.kind === 'skeleton' && this.phase === 'chase' && this.current && !this.striking) this.current.timeScale = SKELETON_GAIT[this.gait];
  }

  strike(landed = false): void {
    if (this.phase !== 'chase') this.setPhase('chase');
    this.strikeKind = this.strikes++ % STRIKES;
    if (this.kind === 'skeleton') {
      // its one blow: the jump chop, from the swing (a lunge) or from just before it comes down (a catch)
      this.strikeT = 0;
      this.play(SKELETON_CLIPS.stomp.clip, false, landed ? 0.52 : 0.3, 1.45);
    } else {
      this.strikeT = landed ? STRIKE_BLOW - 0.05 : 0;
    }
  }

  setPhase(phase: BossPhase): void {
    if (this.kind === 'clock' && phase !== this.phase && this.drawn) {
      this.from = this.drawn;
      // whole turns left over from a whirl are not unwound
      this.from.ry -= Math.round(this.from.ry / (Math.PI * 2)) * Math.PI * 2;
      this.fromT = 0;
    }
    if (phase !== 'chase') this.strikeT = -1;
    if (this.kind === 'skeleton') {
      if (phase === this.phase && this.current && !(phase === 'stomp' || phase === 'point')) return;
      if (this.phase === 'stunned' && phase !== 'stunned') {
        // get back up before anything else
        this.rising = true;
        this.pending = phase;
        this.play('Death_C_Skeletons_Resurrect', false);
        this.phase = phase;
        this.phaseT = 0;
        return;
      }
      this.phase = phase;
      this.phaseT = 0;
      this.rising = false;
      this.play(SKELETON_CLIPS[phase].clip, SKELETON_CLIPS[phase].loop, phase === 'point' ? SKELETON_POINT_FROM : 0, phase === 'chase' ? SKELETON_GAIT[this.gait] : 1);
    } else {
      this.phase = phase;
      this.phaseT = 0;
    }
  }

  private play(name: string, loop: boolean, from = 0, speed = 1): void {
    const next = this.actions.get(name);
    if (!next) return;
    next.reset();
    next.time = from;
    next.timeScale = speed;
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    next.clampWhenFinished = !loop;
    next.enabled = true;
    next.setEffectiveWeight(1);
    next.play();
    if (this.current && this.current !== next) this.current.crossFadeTo(next, 0.2, false);
    this.current = next;
  }

  setEffects(on: boolean): void {
    this.glow.visible = on;
    this.eyeGlow.visible = on && this.kind === 'skeleton';
  }

  setOutlines(on: boolean): void {
    this.hull.visible = on;
  }

  update(dt: number): void {
    const step = dt > 0 ? dt : 0;
    this.t += step;
    this.phaseT += step;
    if (this.strikeT >= 0 && this.kind === 'clock') {
      this.strikeT += step;
      if (this.strikeT >= STRIKE_S) this.strikeT = -1;
    }
    const t = this.t;
    // place
    let d = this.target - this.facing;
    d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
    this.facing += Math.max(-step * 6, Math.min(step * 6, d));
    this.group.visible = this.size > 0.01;
    this.group.position.set(this.x / UNITS, (this.z ?? this.groundAt(this.x, this.y)) / UNITS, this.y / UNITS);
    this.group.rotation.set(this.tilt, this.facing, this.roll, 'YXZ');
    this.group.scale.setScalar(Math.max(0.01, this.size));
    // the clock: hands tick, bells ring while it threatens
    const c = this.clock;
    c.minute.rotation.z = -t * 6;
    c.hour.rotation.z = -t * 0.5;
    // it rings while it threatens, and in a chase as its run or its blow says (the clock's pose; the skeleton: at a blow)
    const pose = this.kind === 'clock' ? this.updateClock(step) : null;
    const ring = pose ? pose.ring : this.phase === 'warn' || this.phase === 'roar' || this.striking ? 1 : 0;
    const r = Math.sin(t * 70);
    c.bells[0].rotation.x = Math.sin(t * 70) * 0.16 * ring;
    c.bells[1].rotation.x = Math.sin(t * 70 + 1) * 0.16 * ring;
    c.hammer.rotation.z = r * 0.6 * ring;
    // how hot the stage glows
    const pulse = Math.abs(Math.sin(t * 9));
    this.alarm =
      this.phase === 'warn' ? 0.55 + 0.45 * pulse : this.phase === 'stomp' ? 1 : this.phase === 'roar' ? 0.6 + 0.3 * pulse : this.phase === 'stunned' ? 0.05 : this.phase === 'chase' ? (this.striking ? 0.9 : 0.5) : 0.25;
    (this.glow.material as THREE.SpriteMaterial).opacity = 0.25 + 0.5 * this.alarm;
    if (!pose) this.updateSkeleton(step);
  }

  /** The soft shadow on what is under it: the higher it is, the smaller and the fainter. */
  pushShadow(blobs: Blobs): void {
    if (!this.group.visible) return;
    const { x, y, z } = this.group.position;
    const floor = this.groundAt(this.x, this.y) / UNITS;
    const up = Math.min(1, Math.max(0, y - floor + this.lifted) / this.height);
    const r = SHADOW_R * this.height * this.size * (1 - 0.35 * up);
    blobs.push(x, floor + 0.02, z, r, 1 - 0.6 * up, 0, 0, 0, 0);
  }

  private updateSkeleton(step: number): void {
    const mixer = this.mixer as THREE.AnimationMixer;
    if (this.phase === 'stomp' && this.current && !this.current.isRunning() && this.phaseT > 0.3) this.setPhase('idle');
    if (this.phase === 'point') {
      const { from, to, rate } = SKELETON_POINT_HOLD;
      if (this.phaseT > POINT_S) this.setPhase('idle');
      else this.current?.setEffectiveTimeScale(this.phaseT > from && this.phaseT < to ? rate : 1);
    }
    if (this.strikeT >= 0) {
      this.strikeT += step;
      // the chop came down (or its clip is over): it runs on
      if (this.strikeT > 0.15 && (!this.current || !this.current.isRunning() || this.strikeT > SKELETON_STRIKE_S)) {
        this.strikeT = -1;
        if (this.phase === 'chase') this.play(SKELETON_CLIPS.chase.clip, true, 0, SKELETON_GAIT[this.gait]);
      }
    }
    if (this.rising && this.current && !this.current.isRunning()) {
      this.rising = false;
      const next = this.pending ?? 'idle';
      this.pending = null;
      this.phase = next === 'stunned' ? 'idle' : next;
      this.play(SKELETON_CLIPS[this.phase].clip, SKELETON_CLIPS[this.phase].loop);
    }
    mixer.update(step);
    if (this.hips) this.lifted = Math.max(0, this.hips.position.y - this.restHips) * this.modelScale;
    if (this.headBone) {
      this.group.updateMatrixWorld(true);
      this.headBone.getWorldPosition(_v);
      this.group.worldToLocal(_v);
      this.eyeGlow.position.set(_v.x, _v.y + 0.05, _v.z + 0.55);
      (this.eyeGlow.material as THREE.SpriteMaterial).opacity = this.phase === 'stunned' ? 0.1 : 0.5 + 0.4 * Math.abs(Math.sin(this.t * 5));
    }
  }

  /** The clock's bones for this frame; returns the pose it is drawn in. */
  private updateClock(step: number): ClockPose {
    if ((this.phase === 'stomp' && this.phaseT > STOMP_S) || (this.phase === 'point' && this.phaseT > POINT_S)) this.setPhase('idle');
    let pose = this.phase === 'chase' ? this.chasePose() : stagePose(this.phase, this.t, this.phaseT);
    if (this.from) {
      this.fromT += step;
      const k = smooth(this.fromT / TAKE_OVER_S);
      pose = mixPose(this.from, pose, k);
      if (k >= 1) this.from = null;
    }
    this.drawn = pose;
    this.lifted = pose.y * this.modelScale;
    const body = this.body as THREE.Bone;
    body.position.set(0, pose.y, pose.z);
    body.rotation.set(pose.rx, pose.ry, pose.rz);
    body.scale.set(pose.sx, pose.sy, pose.sx);
    this.legs.forEach((l, i) => {
      l.rotation.x = pose.legs[i];
      l.scale.y = 1 - 0.3 * pose.lift[i];
    });
    this.arms.forEach((a, i) => a.rotation.set(pose.ax[i], (i ? -1 : 1) * pose.ay[i], (i ? 1 : -1) * pose.az[i]));
    if (this.phase === 'stunned') {
      this.clock.minute.rotation.z = -this.t * 20;
      this.clock.hour.rotation.z = this.t * 14;
    }
    return pose;
  }

  /** The clock's pose in a chase: its run, and over it the blow it is dealing (in softly, out softly into the run). */
  private chasePose(): ClockPose {
    const run = runPose(this.gait, this.phaseT);
    const k = this.strikeT;
    if (k < 0) return run;
    const weight = smooth(k / 0.06) * (1 - smooth((k - (STRIKE_S - 0.2)) / 0.2));
    const pose = mixPose(run, strikePose(this.strikeKind, k), weight);
    pose.ry += whirl(this.strikeKind, k, this.strikes % 2 === 0);
    return pose;
  }

  dispose(): void {
    this.mixer?.stopAllAction();
    for (const d of this.disposables) d.dispose();
    this.group.removeFromParent();
  }
}

/** The skeleton runs its one clip faster or slower by its gait; its blow is cut off after this long. */
const SKELETON_GAIT = [1.15, 0.92, 1.35];
const SKELETON_STRIKE_S = 0.9;
/** Where in its long taunt the skeleton throws an arm out at the class, seconds, and how long it stands like that. */
const SKELETON_POINT_FROM = 1.35;
const SKELETON_POINT_HOLD = { from: 0.38, to: 0.85, rate: 0.2 };

const SKELETON_CLIPS: Record<BossPhase, { clip: string; loop: boolean }> = {
  idle: { clip: 'Idle_Combat', loop: true },
  warn: { clip: 'Taunt', loop: true },
  stomp: { clip: '1H_Melee_Attack_Jump_Chop', loop: false },
  point: { clip: 'Taunt_Longer', loop: false },
  roar: { clip: 'Taunt_Longer', loop: true },
  stunned: { clip: 'Death_C_Skeletons', loop: false },
  chase: { clip: 'Running_C', loop: true },
};
