/**
 * Dev only: contact sheets of the models the games ship, drawn with the kit's own toon ramp, hull and lights. It reads
 * the files as they lie in public/game, so a sheet shows what a class will get. scripts/game-kit.mjs opens
 * game-sheets.html and calls `window.__sheet(name, options)`.
 */
import '@fontsource-variable/onest/wght.css';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { BODY_FILES, BODY_FIT, ANIMS_FILE, JOINTS, SKELETON_FILE, SKELETON_FIT } from '../src/lib/live/three/crew.gen';
import { PROP_FILES, PROPS, TUB, type PropInfo, type PropName } from '../src/lib/live/three/props.gen';
import { hullMaterial, makeRamp, sharedUniforms, toon } from '../src/lib/live/three/internal/materials';

type BodyId = keyof typeof BODY_FILES;
type WorldId = keyof typeof PROP_FILES;
const BODIES = Object.keys(BODY_FILES) as BodyId[];
/** The outline's width on a 1080p projector, px. */
const LINE_PX = 2;

declare global {
  interface Window {
    __sheet?: (name: string, options: Record<string, string>) => Promise<void>;
  }
}

const loader = new GLTFLoader();
const cache = new Map<string, Promise<GLTF>>();
const load = (url: string) => {
  let g = cache.get(url);
  if (!g) cache.set(url, (g = loader.loadAsync(url)));
  return g;
};
const ship = (file: string) => load(`/game/${file}`);

const ramp = makeRamp([120, 170, 215, 255]);
const shared = sharedUniforms(1);
const hull = hullMaterial(shared);

function lights(hemisphere: [string, string, number], sun: [string, number]): THREE.Object3D[] {
  const s = new THREE.DirectionalLight(sun[0], sun[1]);
  s.position.set(-12, 30, 16);
  const rim = new THREE.DirectionalLight('#9cc4ff', 0.9);
  rim.position.set(6, 12, -25);
  return [new THREE.HemisphereLight(...hemisphere), s, rim];
}
const ARENA = () => lights(['#ffffff', '#5a4a7a', 1.25], ['#fff1dc', 2.2]);
const WORLD_LIGHT: Record<WorldId, () => THREE.Object3D[]> = {
  track: () => lights(['#ffffff', '#6f9a63', 1.35], ['#fff1dc', 2.3]),
  snow: () => lights(['#dfe8ff', '#7f8fc2', 1.15], ['#ffd9b0', 1.6]),
};
const GROUND: Record<WorldId, [string, string]> = { track: ['#5d6bd0', '#a9d3f7'], snow: ['#a9bbdf', '#6f80bd'] };

// ------------------------------------------------------------------ models

/** The toon look of a prop: the world's atlas, and the tint on the vertices marked for it. */
function propMaterial(map: THREE.Texture | null, tint: string): THREE.Material {
  const mat = toon('#ffffff', ramp, { map });
  const kitTint = { value: new THREE.Color(tint) };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.kitTint = kitTint;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float _tint;\nvarying float vTint;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTint = _tint;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 kitTint;\nvarying float vTint;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= mix(vec3(1.0), kitTint, vTint);');
  };
  mat.customProgramCacheKey = () => 'sheet-prop';
  return mat;
}

async function prop(id: PropName, tint?: string, outline = true): Promise<THREE.Group> {
  const info: PropInfo = PROPS[id];
  const mesh = (await ship(PROP_FILES[info.set])).scene.getObjectByName(id) as THREE.Mesh;
  const group = new THREE.Group();
  group.add(new THREE.Mesh(mesh.geometry, propMaterial((mesh.material as THREE.MeshStandardMaterial).map, tint ?? info.tint ?? '#ffffff')));
  if (outline) {
    const shell = new THREE.BufferGeometry();
    shell.setAttribute('position', mesh.geometry.attributes.position);
    shell.setAttribute('normal', mesh.geometry.attributes._smooth);
    shell.setIndex(mesh.geometry.index);
    group.add(new THREE.Mesh(shell, hull));
  }
  return group;
}

/** The skin matrices of the bodies' joints `t` seconds into a clip of the shipped rig. */
async function posed(clipName: string, t: number): Promise<THREE.Matrix4[]> {
  const g = await ship(ANIMS_FILE);
  const bones = JOINTS.map((n) => g.scene.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(n)) as THREE.Object3D);
  const mixer = new THREE.AnimationMixer(g.scene);
  mixer.stopAllAction();
  g.scene.updateMatrixWorld(true);
  const inverse = bones.map((b) => b.matrixWorld.clone().invert());
  const clip = g.animations.find((c) => c.name === clipName);
  if (!clip) throw new Error(`no clip ${clipName}`);
  const action = mixer.clipAction(clip);
  action.play();
  action.time = Math.min(t, clip.duration);
  mixer.update(0);
  g.scene.updateMatrixWorld(true);
  const out = bones.map((b, i) => b.matrixWorld.clone().multiply(inverse[i]));
  action.stop();
  mixer.uncacheRoot(g.scene);
  g.scene.updateMatrixWorld(true);
  return out;
}

/** A body's geometry with its skin applied here, so that the sheet needs no crowd shader. */
function skinned(source: THREE.BufferGeometry, skin: THREE.Matrix4[]): THREE.BufferGeometry {
  const g = source.clone();
  const { position, normal, _bones: bones } = source.attributes;
  const pos = new Float32Array(position.count * 3);
  const nrm = new Float32Array(position.count * 3);
  const p = new THREE.Vector3();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    const w = bones.getZ(i) / 255;
    v.set(0, 0, 0);
    n.set(0, 0, 0);
    for (const [joint, share] of [[bones.getX(i), w], [bones.getY(i), 1 - w]]) {
      v.addScaledVector(p.fromBufferAttribute(position, i).applyMatrix4(skin[joint]), share);
      n.addScaledVector(p.fromBufferAttribute(normal, i).transformDirection(skin[joint]), share);
    }
    v.toArray(pos, i * 3);
    n.normalize().toArray(nrm, i * 3);
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  return g;
}

/** The triangles without the body's own hat: how the kit draws it under a hat the pupil chose. */
function bareheaded(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const index = Array.from(g.index!.array);
  const out = g.clone();
  out.setIndex(index.filter((_, i) => g.attributes._bones.getW(index[i - (i % 3)]) === 0));
  return out;
}

async function body(id: BodyId, clip: string, t: number, bare = false): Promise<THREE.Group> {
  const g = (await ship(BODY_FILES[id])).scene;
  const skin = await posed(clip, t);
  const solid = g.getObjectByName('body') as THREE.Mesh;
  const shell = g.getObjectByName('outline') as THREE.Mesh;
  const [solidGeo, shellGeo] = [solid.geometry, shell.geometry].map((x) => skinned(bare ? bareheaded(x) : x, skin));
  const group = new THREE.Group();
  group.add(new THREE.Mesh(solidGeo, toon('#ffffff', ramp, { map: (solid.material as THREE.MeshStandardMaterial).map })));
  group.add(new THREE.Mesh(shellGeo, hull));
  group.scale.setScalar(BODY_FIT[id].scale);
  group.position.y = BODY_FIT[id].lift;
  return new THREE.Group().add(group);
}

/** The author's own file, whole: the weapons hidden, everything else as three draws it. */
async function sourceBody(id: BodyId, folder: string, clip: string, t: number, bare: boolean): Promise<THREE.Group> {
  const file = { knight: 'Knight', mage: 'Mage', barbarian: 'Barbarian', rogue: 'Rogue', hooded: 'Rogue_Hooded' }[id];
  // a fresh load for each figure: a skinned scene cannot stand in two poses
  const g = await loader.loadAsync(`${folder}/${file}.glb`);
  const meshes: THREE.Mesh[] = [];
  g.scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
  });
  for (const m of meshes) {
    m.frustumCulled = false;
    if (!/_(ArmLeft|ArmRight|Body|Head|Head_Hooded|LegLeft|LegRight|Cape|Hat|Helmet)$/.test(m.name) || (bare && /_(Hat|Helmet)$/.test(m.name))) {
      m.visible = false;
      continue;
    }
    m.material = toon('#ffffff', ramp, { map: (m.material as THREE.MeshStandardMaterial).map });
    const shell = m instanceof THREE.SkinnedMesh ? new THREE.SkinnedMesh(m.geometry, hull) : new THREE.Mesh(m.geometry, hull);
    if (m instanceof THREE.SkinnedMesh) (shell as THREE.SkinnedMesh).bind(m.skeleton, m.bindMatrix);
    shell.frustumCulled = false;
    shell.position.copy(m.position);
    shell.quaternion.copy(m.quaternion);
    shell.scale.copy(m.scale);
    m.parent?.add(shell);
  }
  const mixer = new THREE.AnimationMixer(g.scene);
  const found = g.animations.find((c) => c.name === clip);
  if (!found) throw new Error(`no clip ${clip} in the source`);
  mixer.clipAction(found).play();
  mixer.setTime(t);
  g.scene.scale.setScalar(BODY_FIT[id].scale);
  return new THREE.Group().add(g.scene);
}

/** The skeleton, at rest or `t` seconds into a clip. */
async function boss(height: number, clip?: string, t = 0): Promise<THREE.Group> {
  // a fresh load for each figure: a skinned scene cannot stand in two poses
  const { scene: g, animations } = await loader.loadAsync(`/game/${SKELETON_FILE}`);
  const meshes: THREE.Mesh[] = [];
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
  });
  for (const m of meshes) {
    m.frustumCulled = false;
    const src = m.material as THREE.MeshStandardMaterial;
    m.material = m.name === 'outline' ? hull : src.name === 'Glow' ? new THREE.MeshBasicMaterial({ color: '#ff2236' }) : toon('#ffffff', ramp, { map: src.map });
  }
  if (clip) {
    const mixer = new THREE.AnimationMixer(g);
    const action = mixer.clipAction(animations.find((c) => c.name === clip)!);
    action.setLoop(THREE.LoopOnce, 1).clampWhenFinished = true;
    action.play();
    mixer.setTime(t);
  }
  g.scale.setScalar(height / (SKELETON_FIT.maxY - SKELETON_FIT.minY));
  return new THREE.Group().add(g);
}

// ------------------------------------------------------------------ the sheet

interface Cell {
  x: number;
  y: number;
  w: number;
  h: number;
  what: THREE.Object3D;
  light?: () => THREE.Object3D[];
  background?: string;
  camera: THREE.PerspectiveCamera;
}

/** Looks at the middle of a box from `turn` degrees round it and `tilt` above, `px` pixels a metre. */
function lookAt(centre: THREE.Vector3, w: number, h: number, px: number, turn: number, tilt: number): THREE.PerspectiveCamera {
  const fov = 12; // a long lens: the sides keep their proportions
  const far = h / px / 2 / Math.tan((fov * Math.PI) / 360);
  const c = new THREE.PerspectiveCamera(fov, w / h, far * 0.2, far * 3);
  const a = (turn * Math.PI) / 180;
  const e = (tilt * Math.PI) / 180;
  c.position.set(centre.x + far * Math.sin(a) * Math.cos(e), centre.y + far * Math.sin(e), centre.z + far * Math.cos(a) * Math.cos(e));
  c.lookAt(centre);
  return c;
}

function draw(width: number, height: number, cells: Cell[], labels: [number, number, string][]): void {
  const sheet = document.getElementById('sheet') as HTMLDivElement;
  sheet.replaceChildren();
  sheet.style.width = `${width}px`;
  sheet.style.height = `${height}px`;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(width, height);
  renderer.autoClear = false;
  renderer.setScissorTest(true);
  renderer.setClearColor('#20223c');
  renderer.clear();
  for (const c of cells) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(c.background ?? '#3a3d63');
    scene.add(c.what, ...(c.light ?? ARENA)());
    shared.kitOutline.value = (2 * LINE_PX) / c.h;
    shared.kitAspect.value = c.w / c.h;
    renderer.setViewport(c.x, height - c.y - c.h, c.w, c.h);
    renderer.setScissor(c.x, height - c.y - c.h, c.w, c.h);
    renderer.render(scene, c.camera);
  }
  sheet.append(renderer.domElement);
  for (const [x, y, text] of labels) {
    const s = document.createElement('span');
    s.style.left = `${x}px`;
    s.style.top = `${y}px`;
    s.textContent = text;
    sheet.append(s);
  }
}

/** Every prop of a world from the front, the right, the back and the left, all sides of one prop at one scale. */
async function propSheet(world: WorldId): Promise<void> {
  const ids = (Object.keys(PROPS) as PropName[]).filter((id) => PROPS[id].set === world);
  const [w, h] = [200, 180];
  const cells: Cell[] = [];
  const labels: [number, number, string][] = [];
  for (const [i, id] of ids.entries()) {
    const x0 = (i % 2) * (w * 4 + 16);
    const y0 = Math.floor(i / 2) * (h + 8);
    const info: PropInfo = PROPS[id];
    const what = await prop(id);
    const box = new THREE.Box3().setFromObject(what);
    const size = box.getSize(new THREE.Vector3());
    const px = Math.min((w - 20) / Math.hypot(size.x, size.z), (h - 44) / (size.y + 0.35 * Math.max(size.x, size.z)));
    for (const [k, turn] of [0, 90, 180, 270].entries()) {
      cells.push({ x: x0 + k * w, y: y0, w: w - 2, h, what: what.clone(), light: WORLD_LIGHT[world], background: GROUND[world][0], camera: lookAt(box.getCenter(new THREE.Vector3()), w, h, px, turn, 18) });
      labels.push([x0 + k * w + 6, y0 + h - 18, ['front', 'right', 'back', 'left'][k]]);
    }
    const measured = size.toArray().map((v) => v.toFixed(2)).join(' × ');
    labels.push([x0 + 6, y0 + 4, `${id}   ${measured} m   ${info.tris} tri${info.tint ? `   tint ${info.tint}` : ''}`]);
  }
  draw(w * 8 + 16, Math.ceil(ids.length / 2) * (h + 8), cells, labels);
}

/** The props of a world standing among the heroes, seen as the projector sees them. */
async function styleSheet(world: WorldId): Promise<void> {
  const [w, h] = [1600, 900];
  const all = new THREE.Group();
  const [ground, sky] = GROUND[world];
  const floor = new THREE.Mesh(new THREE.CircleGeometry(80, 64), toon(ground, ramp));
  floor.rotation.x = -Math.PI / 2;
  all.add(floor);
  const put = (o: THREE.Object3D, x: number, z: number, turn = 0, y = 0) => {
    o.position.set(x, y, z);
    o.rotation.y = (turn * Math.PI) / 180;
    all.add(o);
  };
  const colours = ['#ff6f61', '#4d8dff', '#ffc531', '#36c47c'];
  if (world === 'track') {
    for (let i = 0; i < 4; i++) put(await prop(i % 2 ? 'arch' : 'arch-wide', colours[i]), -9 + i * 6, -4);
    for (let i = 0; i < 9; i++) for (const x of [-12.6, 12.6]) put(await prop('railing', i % 2 ? '#d83135' : undefined), x, -3 + i * 2, x < 0 ? 90 : -90);
    for (const [i, x] of [-6, 0, 6].entries()) put(await prop('swiper', ['#ff4d5a', '#ffc531', '#4d8dff'][i]), x, 2.5, 20 + i * 50);
    put(await prop('ball'), -9, 6.5, 40, 1.56);
    put(await prop('ball', '#ff6f61'), 9.4, 7, 110, 1.56);
    for (const x of [-12.8, 12.8]) put(await prop('flag'), x, -4.2);
    for (const [i, id] of (['tree-round', 'tree-tall', 'tree-pine', 'rock', 'bush'] as const).entries()) for (const s of [-1, 1]) put(await prop(id), s * (15.5 + (i % 2) * 2), -8 + i * 4, i * 70);
    put(await boss(5.2), 0, -8);
  } else {
    for (let i = 0; i < 4; i++) {
      put(await prop('wagon', colours[i]), -7 + i * 6, -3.2, 0, 0.15);
      if (!i) continue; // the first wagon stays empty
      const load = await prop('load');
      load.scale.setScalar(TUB.taper + ((1 - TUB.taper) * i) / 3);
      put(load, -7 + i * 6, -3.2, 0, 0.15 + TUB.floor + ((TUB.full - TUB.floor) * i) / 3);
    }
    put(await prop('loco'), -13.2, -3.2, 0, 0.15);
    for (let i = -8; i <= 8; i++) put(await prop('rails'), i * 2.9, -3.2);
    for (let i = -3; i <= 3; i++) put(await prop('wall'), i * 4.15, 4.6);
    for (const x of [-15.5, 15.5]) {
      put(await prop('lantern'), x, 4.4);
      put(await prop('snowman'), x * 0.9, 0.6, x < 0 ? 20 : -20);
      put(await prop('bank'), x * 0.98, 10);
    }
    for (let i = 0; i < 12; i++) put(await prop(i % 2 ? 'fir-a' : 'fir-b'), -19 + i * 3.5, -11 - (i % 3) * 1.5, i * 50);
    put(await prop('snowman-hat'), 5, -8);
    put(await boss(5.2), -1, -8);
    put(await prop('heap'), 9, 8);
    for (let i = 0; i < 5; i++) put(await prop('snowball'), -6 + i * 3, 2 - i * 0.6, 0, 2 + Math.sin(i) * 0.8);
  }
  const clips = ['Running_A', 'Unarmed_Idle', 'Throw', 'Cheer', 'Idle'];
  for (let i = 0; i < 14; i++) put(await body(BODIES[i % 5], clips[(i * 3) % 5], 0.35 + i * 0.05), -6 + (i % 7) * 2, i < 7 ? 6.6 : 9.4, world === 'snow' && i % 3 ? 180 : (i * 67) % 90 - 45);
  // the one in the heap: only the head and the hat are to be seen
  if (world === 'snow') put(await body('knight', 'Idle', 0), 9, 8);
  const camera = new THREE.PerspectiveCamera(38, w / h, 1, 200);
  camera.position.set(0, 17, 33);
  camera.lookAt(0, 0.5, 1);
  draw(w, h, [{ x: 0, y: 0, w, h, what: all, light: WORLD_LIGHT[world], background: sky, camera }], []);
}

/** Clip, moment, turn, and whether without the own hat. */
const FIGURES: readonly (readonly [string, number, number, boolean])[] = [
  ['Idle', 0.3, 20, false],
  ['Running_A', 0.2, 55, false],
  ['Cheer', 0.8, -30, false],
  ['Jump_Idle', 0.3, 160, false],
  ['Idle', 0.3, 20, true],
  ['Running_A', 0.2, -120, true],
];

/** The author's bodies over the shipped ones, `px` pixels tall. */
async function bodySheet(folder: string, px: number): Promise<void> {
  const w = Math.round(px * 1.25);
  const h = Math.round(px * 1.45);
  const n = FIGURES.length;
  const cells: Cell[] = [];
  const labels: [number, number, string][] = [];
  for (const [i, id] of BODIES.entries()) {
    for (const [k, [clip, t, turn, bare]] of FIGURES.entries()) {
      for (const [row, make] of [() => sourceBody(id, folder, clip, t, bare), () => body(id, clip, t, bare)].entries()) {
        cells.push({ x: (k + (i % 2) * n) * w, y: (Math.floor(i / 2) * 2 + row) * h, w: w - 1, h: h - 1, what: await make(), camera: lookAt(new THREE.Vector3(0, 1.3, 0), w, h, px / 2.2, turn, 30) });
      }
    }
    const light = (await ship(BODY_FILES[id])).scene;
    const tris = (n: string) => ((light.getObjectByName(n) as THREE.Mesh).geometry.index?.count ?? 0) / 3;
    labels.push([(i % 2) * n * w + 4, Math.floor(i / 2) * 2 * h + 3, `${id}: the author's`]);
    labels.push([(i % 2) * n * w + 4, (Math.floor(i / 2) * 2 + 1) * h + 3, `shipped: ${tris('body')} tri, outline ${tris('outline')}`]);
  }
  draw(2 * n * w, 6 * h, cells, labels);
}

/** Every clip of a body or of the skeleton boss as a strip of ten moments, seen as the projector sees the class. */
async function clipSheet(id: BodyId | 'skeleton'): Promise<void> {
  const { animations } = await ship(id === 'skeleton' ? SKELETON_FILE : ANIMS_FILE);
  const [w, h, n] = [150, 170, 10];
  const cells: Cell[] = [];
  const labels: [number, number, string][] = [];
  for (const [row, clip] of animations.entries()) {
    for (let k = 0; k < n; k++) {
      const t = (clip.duration * k) / (n - 1);
      cells.push({ x: k * w, y: row * h, w: w - 1, h: h - 1, what: id === 'skeleton' ? await boss(2.6, clip.name, t) : await body(id, clip.name, t), camera: lookAt(new THREE.Vector3(0, 1.2, 0), w, h, 50, 40, 25) });
      labels.push([k * w + 4, row * h + h - 18, t.toFixed(2)]);
    }
    labels.push([4, row * h + 3, `${clip.name} ${clip.duration.toFixed(2)} s`]);
  }
  draw(w * n, h * animations.length, cells, labels);
}

window.__sheet = async (name, o) => {
  await document.fonts.load('500 13px "Onest Variable"');
  if (name === 'props') await propSheet(o.world as WorldId);
  else if (name === 'style') await styleSheet(o.world as WorldId);
  else if (name === 'bodies') await bodySheet(o.folder, Number(o.px));
  else if (name === 'clips') await clipSheet(o.body as BodyId | 'skeleton');
  else throw new Error(`no sheet ${name}`);
};
