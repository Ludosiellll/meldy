/**
 * The kit itself (the lazily loaded chunk with three.js): loads the KayKit files, builds the crowd, and hands out
 * players, bosses, arenas and the view.
 */
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ANIMS_FILE, BODY_FILES, BODY_FIT, SKELETON_FILE } from '../crew.gen';
import { MODELS, toPlayerLook, type PlayerLook } from '../look';
import type { ArenaShape, MoveMap } from '../arenaPlan';
import type {
  Arena, ArenaLook, Boss, BossBody, BossKind, BossOptions, BossPhase, BurstKind, BurstOptions, Kit, LightLook, LoadOptions, MotionKit, Player, PropBatch, PropId,
  View, ViewOptions, World, WorldId,
} from '../types';
import { SnowWorld } from '../worlds/snow';
import { TrackWorld } from '../worlds/track';
import { buildBodies, type BakedBodies } from './bodies';
import { Blobs } from './blobs';
import { Breath } from '../breathe';
import { Ice } from './ice';
import { BossImpl } from './boss';
import { BLOB_CAPACITY, Crowd, CrowdPlayer, MAX_PLAYERS, UNITS } from './crowd';
import { Fx } from './fx';
import { Light } from './light';
import { makeRamp, sharedUniforms, FONT, type SharedUniforms } from './materials';
import { prefersLessMotion } from './calm';
import type { Place } from './place';
import { Props } from './props';
import { Tags } from './tags';
import { ArenaImpl } from './arena';
import { ViewImpl } from './view';

const BASE = `${import.meta.env.BASE_URL ?? '/'}game/`;
/** Soft shadows besides the players' own (a ring and a shadow each when somebody falls), the bosses' and their copies'. */
const PROP_SHADOWS = 80;
/** The puff behind a running foot, and the five round a landing. */
const STEP: BurstOptions = { speed: 30, up: 34, size: 1 };
const LANDING_PUFFS = 5;
const LANDING: BurstOptions = { speed: 130, up: 30, ring: 14, size: 0.8 };

function remove<T>(list: T[], item: T): void {
  const i = list.indexOf(item);
  if (i >= 0) list.splice(i, 1);
}

function load(loader: GLTFLoader, file: string): Promise<GLTF> {
  return loader.loadAsync(BASE + file);
}

async function fontsReady(): Promise<void> {
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  if (!fonts) return;
  const want = Promise.all([fonts.load(`700 32px ${FONT}`, 'Аа'), fonts.load(`800 64px ${FONT}`, 'Аа12')]).then(() => undefined);
  await Promise.race([want.catch(() => undefined), new Promise<void>((r) => setTimeout(r, 1500))]);
}

class BossFacade implements Boss, BossBody {
  stamp = -1;
  constructor(
    readonly impl: BossImpl,
    private readonly kit: KitImpl,
  ) {}
  get kind(): BossKind {
    return this.impl.kind;
  }
  get phase(): BossPhase {
    return this.impl.phase;
  }
  get stompImpactS(): number {
    return this.impl.stompImpactS;
  }
  get striking(): boolean {
    return this.impl.striking;
  }
  setPhase(phase: BossPhase): void {
    this.impl.setPhase(phase);
  }
  setGait(gait: number): void {
    this.impl.setGait(gait);
  }
  strike(landed?: boolean): void {
    this.impl.strike(landed);
  }
  setPosition(x: number, y: number, z?: number): void {
    this.impl.setPosition(x, y, z);
  }
  setFacing(rad: number): void {
    this.impl.setFacing(rad);
  }
  setBody(b: { scale?: number; tilt?: number; roll?: number }): void {
    this.impl.setBody(b);
  }
  update(dt: number): void {
    this.stamp = this.kit.crowd.frame;
    this.impl.update(dt);
  }
  dispose(): void {
    remove(this.kit.bosses, this);
    this.impl.dispose();
  }
}

class ArenaFacade implements Arena {
  stamp = -1;
  constructor(
    readonly impl: ArenaImpl,
    private readonly kit: KitImpl,
  ) {}
  get map(): MoveMap {
    return this.impl.map;
  }
  get stage(): { x: number; y: number; z?: number } {
    return this.impl.stage;
  }
  setZoneLabels(labels: Partial<Record<string, string>>): void {
    this.impl.setZoneLabels(labels);
  }
  setClosedZones(ids: readonly string[]): void {
    this.impl.setClosedZones(ids);
  }
  collapse(correctZoneId: string | readonly string[], tStart?: number): void {
    this.impl.collapse(correctZoneId, tStart ?? this.kit.now());
  }
  restore(): void {
    this.impl.restore();
  }
  lightEdges(at?: number): void {
    this.impl.lightEdges(at ?? this.kit.now());
  }
  tremble(from: number, until: number): void {
    this.impl.tremble(from, until);
  }
  brighten(zoneIds: readonly string[], by: number): void {
    this.impl.brighten(zoneIds, by);
  }
  floorAt(x: number, y: number, at?: number): number {
    return this.impl.floorAt(x, y, at);
  }
  fallsAt(x: number, y: number): number {
    return this.impl.fallsAt(x, y);
  }
  update(dt: number): void {
    this.stamp = this.kit.crowd.frame;
    if (this.impl.group.visible) this.impl.update(dt, this.kit.now());
  }
  dispose(): void {
    remove(this.kit.arenas, this);
    this.impl.dispose();
  }
}

/** A world's models: the pauses after a try that failed, and how long all of them may take. */
const PROPS_RETRY_MS = [600, 1800, 3500];
const PROPS_WAIT_MS = 15_000;

export class KitImpl implements Kit {
  readonly scene = new THREE.Scene();
  readonly shared: SharedUniforms;
  readonly ramp: THREE.DataTexture;
  readonly crowd: Crowd;
  readonly tags: Tags;
  readonly blobs: Blobs;
  readonly ice: Ice;
  readonly fx: Fx;
  readonly light: Light;
  readonly props: Props;
  readonly bosses: BossFacade[] = [];
  readonly arenas: ArenaFacade[] = [];
  /** The worlds beside the arena, built by createWorld. */
  private readonly worlds = new Map<WorldId, Promise<World & Place>>();
  private readonly built: (World & Place)[] = [];
  /** The world the camera, the bosses and the light belong to. */
  private active: WorldId = 'arena';
  private skeleton: Promise<GLTF> | null = null;
  private skeletonGltf: GLTF | null = null;
  private view: ViewImpl | null = null;
  private time = 0;
  private seed = 1;
  private outlines = true;
  private effects = true;
  private readonly calm = prefersLessMotion();
  /** Where the last foot came down: one object for all of them. */
  private readonly foot = { x: 0, y: 0, z: 0 };

  private constructor(
    private readonly loader: GLTFLoader,
    baked: BakedBodies,
  ) {
    this.shared = sharedUniforms(MODELS.length);
    this.ramp = makeRamp([120, 170, 215, 255]);
    this.tags = new Tags();
    this.blobs = new Blobs(BLOB_CAPACITY + PROP_SHADOWS);
    // a block per player, and the chips of the blocks breaking at once
    this.ice = new Ice(MAX_PLAYERS * 7);
    this.crowd = new Crowd(baked, this.shared, this.ramp, this.tags, this.blobs, this.ice);
    this.crowd.onFootfall = (kind, x, y) => this.footfall(kind, x, y);
    this.light = new Light(this.scene, (x, z) => this.blobs.setLight(x, z));
    this.fx = new Fx(this.shared, this.light.day);
    this.props = new Props(this.ramp, this.shared, (file) => load(this.loader, file), this.scene);
    this.scene.add(this.crowd.group, this.blobs.mesh, this.ice.mesh, this.fx.group, this.tags.mesh);
  }

  static async load(options: LoadOptions = {}): Promise<KitImpl> {
    const loader = new GLTFLoader();
    const skeleton = options.boss === 'skeleton' ? load(loader, SKELETON_FILE) : null;
    // awaited below; when a body fails first, its own failure must not surface as an unhandled rejection (each
    // failed try of the phone's arena would report one)
    skeleton?.catch(() => undefined);
    const [bodies, anims] = await Promise.all([
      Promise.all(MODELS.map((m) => load(loader, BODY_FILES[m]))),
      load(loader, ANIMS_FILE),
      fontsReady(),
    ]);
    const breath = new Breath();
    const baked = await buildBodies(bodies, anims, BODY_FIT);
    await breath.take();
    const kit = new KitImpl(loader, baked);
    if (skeleton) {
      kit.skeleton = skeleton;
      kit.skeletonGltf = await skeleton;
    }
    return kit;
  }

  async loadBoss(kind: BossKind): Promise<void> {
    if (kind !== 'skeleton' || this.skeletonGltf) return;
    if (!this.skeleton) this.skeleton = load(this.loader, SKELETON_FILE);
    this.skeletonGltf = await this.skeleton;
  }

  now(): number {
    return this.time;
  }

  createPlayer(look: PlayerLook, name: string): Player {
    return new CrowdPlayer(this.crowd, toPlayerLook(look), name, this.seed++);
  }

  createBoss(kind: BossKind, options: BossOptions = {}): Boss & BossBody {
    let gltf: GLTF | null = null;
    if (kind === 'skeleton') {
      if (!this.skeletonGltf) throw new Error("the skeleton is not loaded: loadKit({ boss: 'skeleton' }) or kit.loadBoss('skeleton') first");
      gltf = this.skeletonGltf;
      // the boss takes the loaded scene over: a second skeleton needs a fresh load
      this.skeletonGltf = null;
      this.skeleton = null;
    }
    const impl = new BossImpl(kind, this.ramp, this.shared, gltf, options.height ?? (kind === 'skeleton' ? 6.0 : 6.6), (x, y) => this.groundAt(x, y));
    impl.setOutlines(this.outlines);
    impl.setEffects(this.effects);
    this.scene.add(impl.group);
    const boss = new BossFacade(impl, this);
    this.bosses.push(boss);
    this.toStage(boss);
    return boss;
  }

  createArena(map: MoveMap, shape?: ArenaShape, look?: ArenaLook): Arena {
    const impl = new ArenaImpl(map, this.ramp, this.shared, { blow: (x, y, r) => this.blow(x, y, r) }, shape, look);
    impl.setOutlines(this.outlines);
    impl.effects = this.effects;
    impl.setActive(this.active === 'arena');
    this.scene.add(impl.group);
    const arena = new ArenaFacade(impl, this);
    // the newest one is the arena of setWorld('arena')
    this.arenas.unshift(arena);
    if (this.active === 'arena') this.enterWorld();
    return arena;
  }

  // ── the worlds ──

  loadProps(set: 'track' | 'snow'): Promise<boolean> {
    return this.props.load(set);
  }

  createProps(id: PropId, capacity: number, options?: Parameters<MotionKit['createProps']>[2]): PropBatch {
    return this.props.create(id, capacity, options);
  }

  createWorld(id: 'track'): Promise<TrackWorld>;
  createWorld(id: 'snow'): Promise<SnowWorld>;
  createWorld(id: 'track' | 'snow'): Promise<World & Place> {
    let world = this.worlds.get(id);
    if (!world) {
      world = this.buildWorld(id);
      this.worlds.set(id, world);
      // the next question that needs it asks again
      world.catch(() => this.worlds.delete(id));
    }
    return world;
  }

  /** A world without its train or its gates cannot be played: a few tries, then its round goes on the board alone. */
  private async fetchProps(id: 'track' | 'snow'): Promise<void> {
    const until = Date.now() + PROPS_WAIT_MS;
    for (const pause of PROPS_RETRY_MS) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<false>((done) => (timer = setTimeout(() => done(false), Math.max(0, until - Date.now()))));
      const came = await Promise.race([this.props.load(id), late]);
      clearTimeout(timer);
      if (came) return;
      if (Date.now() + pause >= until) break;
      await new Promise((done) => setTimeout(done, pause));
    }
    throw new Error(`the models of the world ${id} did not come`);
  }

  private async buildWorld(id: 'track' | 'snow'): Promise<World & Place> {
    await this.fetchProps(id);
    const breath = new Breath();
    await breath.take();
    const tools = { ramp: this.ramp, shared: this.shared, props: this.props, burst: this.burst.bind(this) };
    const world = id === 'track' ? new TrackWorld(tools) : new SnowWorld(tools);
    world.setActive(false);
    world.setOutlines(this.outlines);
    this.scene.add(world.group);
    this.built.push(world);
    return world;
  }

  /** The world being played in; null: an arena not created yet. */
  private world(): (World & Place) | null {
    if (this.active === 'arena') return this.arenas[0]?.impl ?? null;
    return this.built.find((w) => w.id === this.active) ?? null;
  }

  setWorld(id: WorldId): void {
    if (id !== 'arena' && !this.built.some((w) => w.id === id)) throw new Error(`the world ${id} is not built: await kit.createWorld('${id}') first`);
    this.active = id;
    this.enterWorld();
  }

  /** Shows the active world alone; the bosses go to its stage, the light and the camera are its own. */
  private enterWorld(): void {
    const world = this.world();
    if (!world) return;
    for (const a of this.arenas) a.impl.setActive(a.impl === world);
    for (const w of this.built) w.setActive(w === world);
    for (const b of this.bosses) this.toStage(b);
    this.setLight(world.light);
    this.crowd.setWorld(this.active);
    this.view?.setCamera(world.camera);
  }

  private toStage(boss: BossFacade): void {
    const { x, y, z } = this.world()?.stage ?? { x: 800, y: -160 };
    boss.impl.setPosition(x, y, z);
  }

  /** What a boss stands on when it is told no height, map units. */
  private groundAt(x: number, y: number): number {
    return this.active === 'arena' ? (this.arenas[0]?.impl.groundAt(x, y) ?? 0) : 0;
  }

  setLight(look: LightLook, seconds = 0): void {
    this.light.set(look, seconds);
  }

  setTension(k: number): void {
    this.light.setTension(k);
  }

  burst(kind: BurstKind, at: { x: number; y: number; z?: number }, n: number, options: BurstOptions = {}): void {
    // paper is a celebration and nothing else: not where the system asks for less motion
    if (kind === 'paper' && this.calm) return;
    const { speed, up, ring, tint, size } = options;
    const metres = (v: number | undefined) => (v === undefined ? undefined : v / UNITS);
    this.fx.burst(kind, at.x / UNITS, (at.z ?? 0) / UNITS, at.y / UNITS, n, { speed: metres(speed), up: metres(up), ring: metres(ring), tint, size });
  }

  /** The boss's blow on the arena: a jolt, the light drops for a moment, dust and chips fly from under the stage's edge. */
  private blow(x: number, y: number, r: number): void {
    this.view?.shake(0.35);
    this.light.dip();
    this.burst('dust', { x, y, z: 12 }, 24, { ring: r + 16, speed: 420, up: 45, size: 2.1 });
    this.burst('chips', { x, y, z: 10 }, 12, { ring: r + 6 });
  }

  /** A foot comes down: a puff at each step of a run, five where somebody lands. In the yard it is snow. */
  private footfall(kind: 'step' | 'land', x: number, y: number): void {
    const { foot } = this;
    foot.x = x;
    foot.y = y;
    foot.z = this.groundAt(x, y) + 5;
    const what = this.active === 'snow' ? 'snow' : 'dust';
    if (kind === 'step') this.burst(what, foot, 1, STEP);
    else this.burst(what, foot, LANDING_PUFFS, LANDING);
  }

  // ── the frame ──

  mount(canvas: HTMLCanvasElement, options: ViewOptions = {}): View {
    if (this.view) throw new Error('the kit is already on a canvas');
    if (options.transparent) this.light.clear();
    this.view = new ViewImpl(this, canvas, options);
    const world = this.world();
    if (world) this.view.setCamera(world.camera);
    return this.view;
  }

  update(dt: number): void {
    // the whole step, however long: the kit's seconds are real seconds (a projector at 2 fps must not run slow)
    const step = dt > 0 ? dt : 0;
    const frame = this.crowd.frame;
    this.time += step;
    this.shared.kitTime.value = this.time;
    this.tags.begin();
    this.blobs.begin();
    this.ice.begin();
    // the bosses' shadows first: when the room is full, a player's ring goes before the shadow of the boss
    let alarm = 0.25;
    for (let i = 0; i < this.bosses.length; i++) {
      const b = this.bosses[i];
      if (b.stamp !== frame) b.update(step);
      b.impl.pushShadow(this.blobs);
      alarm = Math.max(alarm, b.impl.alarm);
    }
    const players = this.crowd.players;
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      if (p.stamp !== frame) p.update(step);
      p.write();
    }
    for (let i = 0; i < this.arenas.length; i++) if (this.arenas[i].stamp !== frame) this.arenas[i].update(step);
    if (this.active !== 'arena') this.world()?.update(step, this.time);
    this.props.pushShadows(this.blobs);
    this.light.alarm(this.active === 'arena' ? (this.arenas[0]?.impl.redAt ?? null) : null, alarm);
    this.light.update(step);
    this.crowd.finish();
    this.blobs.end();
    this.ice.end();
    this.fx.end();
    this.crowd.frame = frame + 1;
  }

  /** Before each draw: the name tags in depth order for this camera. */
  prepareRender(camera: THREE.Camera): void {
    this.tags.end(camera);
  }

  setLook(outlines: boolean, effects: boolean): void {
    this.outlines = outlines;
    this.effects = effects;
    this.fx.dust = effects;
    this.crowd.outlines = outlines;
    for (const b of this.crowd.batches) if (b.outline) b.outline.visible = outlines && b.count > 0;
    for (const a of this.arenas) {
      a.impl.setOutlines(outlines);
      a.impl.effects = effects;
    }
    for (const w of this.built) w.setOutlines(outlines);
    this.props.setOutlines(outlines);
    for (const b of this.bosses) {
      b.impl.setOutlines(outlines);
      b.impl.setEffects(effects);
    }
  }

  /**
   * What the first frames of a round will need, in parts, each to be drawn once: a part is one block of work for the
   * browser. Only its own things are visible while it is drawn.
   */
  warmUpParts(): { roots: THREE.Object3D[]; show(): void; hide(): void }[] {
    const { crowd, fx, arenas } = this;
    const floors = arenas.map((a) => a.impl.group);
    const bosses = this.bosses.map((b) => b.impl.group);
    const small = [fx.group, this.blobs.mesh, this.ice.mesh, this.tags.mesh];
    const worlds = this.built.map((w) => w.group);
    const all = [...floors, ...bosses, crowd.group, ...small, ...worlds];
    const part = (roots: THREE.Object3D[], prepare: (on: boolean) => void = () => undefined) => {
      let seen: boolean[] = [];
      return {
        roots,
        show: () => {
          seen = all.map((o) => o.visible);
          for (const o of all) o.visible = roots.includes(o);
          prepare(true);
        },
        hide: () => {
          prepare(false);
          all.forEach((o, i) => (o.visible = seen[i]));
        },
      };
    };
    return [
      part(floors, (on) => arenas.forEach((a) => a.impl.showForWarmUp(on))),
      part(bosses),
      part([crowd.group], (on) => crowd.showAllForWarmUp(on)),
      part(small, (on) => fx.showForWarmUp(on)),
      ...worlds.map((w) => part([w])),
    ];
  }

  /** Map units to the scene's metres (for the dev preview). */
  static readonly UNITS = UNITS;

  dispose(): void {
    this.view?.dispose();
    this.view = null;
    for (const b of this.bosses.slice()) b.dispose();
    for (const a of this.arenas.slice()) a.dispose();
    for (const w of this.built) w.dispose();
    this.props.dispose();
    this.fx.dispose();
    this.light.dispose();
    this.crowd.dispose();
    this.tags.dispose();
    this.blobs.dispose();
    this.ice.dispose();
    this.ramp.dispose();
    this.scene.clear();
    if (this.skeletonGltf) {
      this.skeletonGltf.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.geometry.dispose();
          (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((m) => m.dispose());
        }
      });
    }
  }
}

export function loadKitImpl(options?: LoadOptions): Promise<Kit> {
  return KitImpl.load(options);
}
