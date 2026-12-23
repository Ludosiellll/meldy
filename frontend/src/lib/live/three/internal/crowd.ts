/**
 * The players: one InstancedMesh per body model and per pair of hats (and one more set for ghosts), so 40 players cost
 * at most 22 draw calls whatever they wear, 38 when some of them are ghosts. Each player owns a slot in its body's batch
 * and in its hat's, and a row in the pose texture; a frame writes a matrix and the colour into the slots and the joints
 * into the row.
 */
import * as THREE from 'three';
import { JOINTS } from '../crew.gen';
import { accessoryIndex, ACCESSORIES, clothesHex, MODELS, modelIndex, type PlayerLook } from '../look';
import { isGait, smoothstep, type Pose } from '../pose';
import type { Motion, WorldId } from '../types';
import { accessoryPair } from './accessories';
import { jointIndex } from './bake';
import { Batch, MAX_PLAYERS, type Slot } from './batch';
import type { BakedBodies } from './bodies';
import { BodyMotion, footDown, gaitAt, gaitRate } from './bodyMotion';
import { BodyPose } from './bodyPose';
import { prefersLessMotion } from './calm';
import { crowdMaterial, ghostIn, type CrowdPart, type CrowdVariant, type SharedUniforms } from './materials';
import { jointAt, MATRIX_STRIDE } from './rig';
import { TAG_AWAY, TAG_GHOST, TAG_LIVING, type Tags } from './tags';
import { OVER, type Blobs } from './blobs';
import { BREAK_S, FORM_S, ICE_CHIP_S, breakScale, formScale, type Ice } from './ice';

export { MAX_PLAYERS } from './batch';
/** Blobs the crowd and the bosses can need at once: a shadow and a team's ring each, the own hero's, the bosses'. */
export const BLOB_CAPACITY = MAX_PLAYERS * 2 + 16;
/** Map units per metre. */
export const UNITS = 50;
/** Where the name tag sits over the feet, metres. */
const TAG_Y = 2.95;
/** How long a ghost takes to come out of the body, and to go back into it, s. */
const GHOST_IN_S = 0.25;
const GHOST_OUT_S = 0.15;
/** How long it takes from where the body was last drawn to where it is told to be, s, and the most of a pit it climbs, m. */
const RISE_S = 0.5;
const RISE_MOST = 4;
/** A foot raises dust above this speed, units/s. */
const DUST_SPEED = 150;
/** A landing from this height raises all the dust there is, units. */
const HARD_LANDING = 75;

const FOOT = [jointIndex('foot.l'), jointIndex('foot.r')];

/**
 * A foot has come down: the kit raises dust there. `hard` 0…1: a run's speed against the full one, a landing's height.
 * Map units.
 */
export type Footfall = (kind: 'step' | 'land', x: number, y: number, hard: number) => void;

export class Crowd {
  readonly group = new THREE.Group();
  readonly batches: Batch[] = [];
  /** [layer][model] body batches; layer 0 solid, 1 ghost. Hats go in pairs: [layer][index >> 1]. */
  private readonly bodyBatches: Batch[][] = [[], []];
  private readonly accBatches: Batch[][] = [[], []];
  private readonly materials: THREE.Material[] = [];
  private readonly ghosts: THREE.MeshToonMaterial[] = [];
  private readonly accGeometries: THREE.BufferGeometry[] = [];
  /** The joints of every player in this frame: a row a player, three texels a joint. */
  readonly poses: Float32Array;
  private readonly poseTexture: THREE.DataTexture;
  private readonly freeRows: number[] = [];
  /** Every live player (an array: iterating it each frame allocates nothing). */
  readonly players: CrowdPlayer[] = [];
  outlines = true;
  /** How high over the feet the name tags sit, metres (ViewOptions.tagHeight). */
  tagY = TAG_Y;
  /** Counts the kit's frames (see CrowdPlayer.stamp). */
  frame = 0;
  onFootfall: Footfall | null = null;
  readonly calm = prefersLessMotion();

  constructor(
    readonly baked: BakedBodies,
    readonly shared: SharedUniforms,
    ramp: THREE.Texture,
    readonly tags: Tags,
    readonly blobs: Blobs,
    readonly ice: Ice,
  ) {
    this.group.name = 'crowd';
    this.poses = new Float32Array(MAX_PLAYERS * JOINTS.length * MATRIX_STRIDE);
    this.poseTexture = new THREE.DataTexture(this.poses, JOINTS.length * 3, MAX_PLAYERS, THREE.RGBAFormat, THREE.FloatType);
    shared.kitPose.value = this.poseTexture;
    for (let i = MAX_PLAYERS - 1; i >= 0; i--) this.freeRows.push(i);
    const make = (part: CrowdPart, variant: CrowdVariant, map: THREE.Texture | null = null) => {
      const m = crowdMaterial(part, variant, shared, ramp, map, MODELS.length);
      this.materials.push(m);
      if (variant === 'ghost') this.ghosts.push(m);
      return m;
    };
    const outlineBody = make('body', 'outline');
    const depthBody = make('body', 'depth');
    baked.bodies.forEach((body, i) => {
      const { geometry, outline, texture, model } = body;
      this.bodyBatches[0][i] = new Batch(`body ${model}`, { geometry, material: make('body', 'solid', texture) }, { outline: { geometry: outline, material: outlineBody } });
      this.bodyBatches[1][i] = new Batch(`ghost ${model}`, { geometry, material: make('body', 'ghost', texture) }, { depth: { geometry, material: depthBody } });
      shared.kitPlace.value[i].fromArray(body.fit.place);
    });
    shared.kitHead.value = jointIndex('head');
    const accSolid = make('acc', 'solid');
    const accOutline = make('acc', 'outline');
    const accGhost = make('acc', 'ghost');
    for (let i = 0; i < ACCESSORIES.length; i += 2) {
      const ids = ACCESSORIES.slice(i, i + 2);
      const geometry = accessoryPair(ids);
      this.accGeometries.push(geometry);
      this.accBatches[0].push(new Batch(`hats ${ids.join(', ')}`, { geometry, material: accSolid }, { outline: { geometry, material: accOutline } }));
      this.accBatches[1].push(new Batch(`ghost hats ${ids.join(', ')}`, { geometry, material: accGhost }));
    }
    // Draw order: solid bodies and hats, their outlines, then the ghosts: first the depth of all their bodies, then the
    // hats (they keep their own depth), then the bodies. Only the nearest side of the nearest ghost shows: a crowd of
    // them stays a crowd of characters, see-through against the floor but not against each other.
    for (const b of this.bodyBatches[1]) {
      b.mesh.renderOrder = 7;
      if (b.depth) b.depth.renderOrder = 5;
    }
    for (const b of this.accBatches[1]) b.mesh.renderOrder = 6;
    for (const layer of [0, 1]) {
      for (const b of [...this.bodyBatches[layer], ...this.accBatches[layer]]) {
        this.batches.push(b);
        this.group.add(b.mesh);
        if (b.outline) this.group.add(b.outline);
        if (b.depth) this.group.add(b.depth);
      }
    }
  }

  /** The ghosts stand out against this place's ground. */
  setWorld(world: WorldId): void {
    for (const m of this.ghosts) ghostIn(world, m);
  }

  bodyBatch(ghost: boolean, model: number): Batch {
    return this.bodyBatches[ghost ? 1 : 0][model];
  }

  accBatch(ghost: boolean, acc: number): Batch {
    return this.accBatches[ghost ? 1 : 0][acc >> 1];
  }

  /** A row of the pose texture for a new player. */
  takeRow(): number {
    const row = this.freeRows.pop();
    if (row === undefined) throw new Error(`more than ${MAX_PLAYERS} players`);
    return row;
  }

  giveRow(row: number): void {
    this.freeRows.push(row);
  }

  /** Every batch visible with one instance, for compiling the shaders before a round. */
  showAllForWarmUp(on: boolean): void {
    this.ice.showForWarmUp(on);
    for (const b of this.batches) b.show(on ? Math.max(1, b.count) : b.count, on || this.outlines);
  }

  finish(): void {
    for (let i = 0; i < this.batches.length; i++) this.batches[i].finish(this.outlines);
    if (this.players.length > 0) this.poseTexture.needsUpdate = true;
  }

  dispose(): void {
    for (const p of this.players.slice()) p.dispose();
    for (const b of this.batches) b.dispose();
    for (const m of this.materials) m.dispose();
    for (const g of this.accGeometries) g.dispose();
    for (const body of this.baked.bodies) {
      body.geometry.dispose();
      body.outline.dispose();
      body.texture.dispose();
    }
    this.poseTexture.dispose();
  }
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _air = new THREE.Quaternion();
const _ground = new THREE.Euler(0, 0, 0, 'YXZ');
/** In the air: the turn about the body's own long axis is the innermost, so a screw stays a screw in a somersault. */
const _inAir = new THREE.Euler(0, 0, 0, 'XZY');
const _at = new THREE.Vector3();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _v = new THREE.Vector3();
const _white = new THREE.Color('#ffffff');

export class CrowdPlayer implements Motion {
  readonly model: number;
  readonly acc: number;
  private readonly color = new THREE.Color();
  private readonly posed: BodyPose;
  private readonly motion: BodyMotion;
  private readonly body: Slot = { batch: null, index: -1 };
  private readonly hat: Slot = { batch: null, index: -1 };
  private readonly row: number;
  private readonly tag: number;
  private readonly phase: number;
  /** The pose asked for last, and how fast. */
  private asked: Pose = 'idle';
  private askedRate = 1;
  /** Units/s as told; -1: never told, a run then plays as it was animated. */
  private speed = -1;
  /** The foot that came down in this frame (an index of FOOT), -1: none. */
  private foot = -1;
  /** The team's colour (a ring round the feet, the name tag), or null. */
  private team: THREE.Color | null = null;
  private teamHex: string | null = null;
  private x = 0;
  private y = 0;
  private z = 0;
  // setBody
  private spin = 0;
  private lean = 0;
  private roll = 0;
  private squash = 0;
  private alpha = 1;
  private ghost = false;
  /** 0 in the body … 1 all ghost. */
  private spirit = 0;
  /** Where the player was last drawn (metres; NaN: not yet), and where a new ghost left its body. */
  private readonly drawn = new THREE.Vector3(NaN, 0, 0);
  private readonly left = new THREE.Vector3();
  /** When it became a ghost, this player's time. */
  private ghostAt = -1e9;
  private away = false;
  private iced = false;
  /** This player's time of the last ice change (−∞: drawn as it is, no growing or breaking). */
  private iceAt = -1e9;
  private readonly seed: number;
  private own = false;
  private time = 0;
  private disposed = false;
  /** The kit frame this player was last updated in. */
  stamp = -1;

  constructor(
    private readonly crowd: Crowd,
    readonly look: PlayerLook,
    readonly name: string,
    seed: number,
  ) {
    this.model = modelIndex(look.body);
    this.acc = accessoryIndex(look.hat);
    const hex = clothesHex(look.colour);
    this.color.set(hex);
    this.phase = (((seed * 0.6180339887) % 1) + 1) % 1;
    this.seed = seed;
    this.row = crowd.takeRow();
    this.posed = new BodyPose(crowd.baked.rig, this.phase);
    this.motion = new BodyMotion(this.phase, crowd.calm);
    // No name, no tag: a phone knows only its own player's name (CONTRACT §5), so the others carry none there.
    this.tag = name.trim() ? crowd.tags.add(name, hex) : -1;
    this.attach();
    crowd.players.push(this);
  }

  get pose(): Pose {
    const shown = this.posed.machine.pose;
    // a slow run is shown with another clip; it is still the run that was asked for
    return isGait(shown) && isGait(this.asked) ? this.asked : shown;
  }

  /** Dev only (thumbnails): clothes in this colour instead of the look's. */
  overrideTint(hex: string): void {
    this.color.set(hex);
  }

  setPose(pose: Pose, rate = 1): void {
    this.asked = pose;
    this.askedRate = rate;
    this.posed.machine.set(this.shownFor(pose));
  }

  /** The clip for a pose: a run told to be slow is a jog. */
  private shownFor(pose: Pose): Pose {
    return pose === 'run' && this.speed >= 0 ? gaitAt(this.speed, this.posed.machine.pose === 'jog') : pose;
  }

  setSpeed(unitsPerS: number): void {
    this.speed = Math.max(0, unitsPerS);
  }

  setBody(b: { spin?: number; lean?: number; roll?: number; squash?: number; alpha?: number }): void {
    this.spin = b.spin ?? 0;
    this.lean = b.lean ?? 0;
    this.roll = b.roll ?? 0;
    this.squash = b.squash ?? 0;
    this.alpha = b.alpha ?? 1;
  }

  playUpper(pose: Pose | null, rate?: number): void {
    this.posed.upper.play(pose, rate);
  }

  setAway(on: boolean): void {
    this.away = on;
  }

  setIce(on: boolean, instant = false): void {
    if (on === this.iced) return;
    this.iced = on;
    this.iceAt = instant ? -1e9 : this.time;
  }

  setOwn(on: boolean): void {
    this.own = on;
  }

  setTeam(hex: string | null): void {
    if (hex === this.teamHex || this.disposed) return;
    this.teamHex = hex;
    this.team = hex ? new THREE.Color(hex) : null;
    this.crowd.tags.setPill(this.tag, hex);
  }

  setGhost(on: boolean): void {
    if (on === this.ghost || this.disposed) return;
    this.detach();
    this.ghost = on;
    this.attach();
    this.left.copy(this.drawn);
    this.ghostAt = on && !Number.isNaN(this.drawn.x) ? this.time : -1e9;
  }

  /** Map angle the player faces: 0 = towards +y (down the map, to the viewer), π/2 = towards +x. */
  setFacing(rad: number, instant = false): void {
    this.motion.turnTo(rad, instant);
  }

  /** Map units; z = height over the floor (negative: below it, falling). */
  setPosition(x: number, y: number, z = 0): void {
    this.x = x;
    this.y = y;
    this.z = z;
  }

  /** Advances the pose and the turn by dt seconds (the kit calls it each frame for a player not updated by hand). */
  update(dt: number): void {
    this.stamp = this.crowd.frame;
    if (this.disposed) return;
    const step = dt > 0 ? dt : 0;
    this.time += step;
    const { posed, motion } = this;
    const { machine } = posed;
    const want = this.shownFor(this.asked);
    if (isGait(want) && isGait(machine.pose)) machine.set(want);
    const gait = isGait(machine.pose) ? machine.pose : null;
    // a pose that plays once keeps its pace while the next one already waits
    if (machine.pose === want) machine.rate = this.askedRate;
    else if (!machine.busy) machine.rate = 1;
    if (gait && this.speed >= 0) machine.rate *= gaitRate(gait, this.speed);
    const before = machine.turn;
    const switches = machine.switches;
    posed.step(step);
    // in a block of ice or on its back a body only slides
    const slides = this.iced || machine.pose === 'lie' || machine.pose === 'getup';
    const speed = slides ? 0 : Math.max(0, this.speed);
    this.foot = -1;
    if (gait && switches === machine.switches && speed > DUST_SPEED && this.onFloor) {
      const down = footDown(gait, before, machine.turn);
      if (down !== 0) this.foot = down < 0 ? 0 : 1;
    }
    motion.step(step, speed, this.ghost ? 0 : this.z, machine.pose === 'fall');
    this.spirit = this.ghost ? Math.min(1, this.spirit + step / GHOST_IN_S) : Math.max(0, this.spirit - step / GHOST_OUT_S);
  }

  private get onFloor(): boolean {
    return !this.ghost && this.z <= 0 && this.z > -5;
  }

  /** Writes this frame's instance data, the blob and the tag (the kit calls it once per frame). */
  write(): void {
    if (this.disposed) return;
    const { crowd, motion, ghost } = this;
    const at = this.row * JOINTS.length * MATRIX_STRIDE;
    this.posed.write(crowd.poses, at);
    const { fit, hips } = crowd.baked.bodies[this.model];
    _at.set(this.x / UNITS, this.z / UNITS, this.y / UNITS);
    const risen = (this.time - this.ghostAt) / RISE_S;
    if (ghost && risen < 1) this.rise(risen);
    this.drawn.copy(_at);
    const wx = _at.x;
    const wz = _at.z;
    // out of the body it comes smaller and grows; back in it, it sinks to the floor
    const spirit = 1 - (1 - this.spirit) * (1 - this.spirit);
    const hover = spirit * (0.3 + 0.14 * Math.sin(this.time * 3 + this.phase * 6.28));
    const wy = _at.y + hover;
    const size = ghost ? 0.6 + 0.4 * spirit : 1;
    const dip = motion.dip + this.squash;
    const wide = size * (1 + dip / 2);
    const tall = size * (1 - dip);
    _ground.set(motion.lean, motion.yaw, motion.roll + spirit * 0.08 * Math.sin(this.time * 2.2 + this.phase * 6.28));
    _q.setFromEuler(_ground);
    _p.set(wx, wy, wz);
    _inAir.set(this.lean + motion.tumbleLean, this.spin, this.roll + motion.tumbleRoll);
    if (_inAir.x !== 0 || _inAir.y !== 0 || _inAir.z !== 0) {
      // about the hips
      _p.add(_v.set(0, hips * tall, 0).applyQuaternion(_q));
      _q.multiply(_air.setFromEuler(_inAir));
      _p.sub(_v.set(0, hips * tall, 0).applyQuaternion(_q));
    }
    _p.add(_v.set(0, fit.lift * tall, 0).applyQuaternion(_q));
    const seen = this.alpha > 0.02;
    _s.set(wide, tall, wide).multiplyScalar(seen ? fit.scale : 0);
    _m.compose(_p, _q, _s);
    const solid = ghost ? this.alpha * spirit : this.alpha;
    this.writeSlot(this.body, solid, this.acc >= 0 ? 1 : 0);
    this.writeSlot(this.hat, solid, this.model + 8 * (this.acc & 1));
    if (this.foot >= 0) this.stepAt(at);
    if (motion.landed > 0 && !ghost) crowd.onFootfall?.('land', this.x, this.y, Math.min(1, motion.landed / HARD_LANDING));
    if (!seen) return;
    const falling = this.z < -20;
    if (!falling) this.writeBlobs(wx, wz);
    if (!falling || ghost) crowd.tags.push(this.tag, wx, wy + crowd.tagY, wz, ghost ? TAG_GHOST : this.away ? TAG_AWAY : TAG_LIVING, ghost ? spirit : 1);
    this.writeIce(wx, Math.min(0, this.z / UNITS), wz, falling);
  }

  /** A new ghost leaves the body where it was last seen, deep in the pit or not, and glides to where it is told to be. */
  private rise(k: number): void {
    const { left } = this;
    left.y = Math.max(left.y, _at.y - RISE_MOST);
    _at.lerp(left, smoothstep(1 - k));
  }

  /** The shadow and the rings round the feet. In a jump the shadow stays on the floor, smaller and fainter. */
  private writeBlobs(wx: number, wz: number): void {
    const { blobs } = this.crowd;
    const { color, team } = this;
    const floor = this.ghost ? 0 : Math.min(0, this.z / UNITS);
    if (!this.ghost) {
      const h = Math.max(0, this.z / UNITS);
      if (team) blobs.push(wx, floor + 0.018, wz, 0.86, 0, team.r, team.g, team.b, 0.95);
      blobs.push(wx, floor + 0.02, wz, 0.62, Math.max(0.15, 1 - 0.6 * h), color.r, color.g, color.b, 0.95, Math.max(0.4, 1 - 0.35 * h));
    }
    if (this.own) {
      // a white ring with a dark edge, outside the colour ring: two blobs in the same call, no shadow of their own
      blobs.push(wx, floor + 0.025, wz, 1.06, 0, 0.012, 0.01, 0.03, 0.9);
      blobs.push(wx, floor + 0.027, wz, 0.98, 0, _white.r, _white.g, _white.b, 1);
      // and faintly through whoever stands in front: in a crowd the player still sees where he is
      blobs.push(wx, floor + 0.027, wz, 0.98, OVER, _white.r, _white.g, _white.b, 0.5);
    }
  }

  /** Tells where the foot came down. */
  private stepAt(at: number): void {
    const { baked, poses, onFootfall } = this.crowd;
    if (!onFootfall) return;
    for (let axis = 0; axis < 3; axis++) _v.setComponent(axis, jointAt(baked.rig, poses, at, FOOT[this.foot], axis as 0 | 1 | 2));
    _v.applyMatrix4(_m);
    onFootfall('step', _v.x * UNITS, _v.z * UNITS, Math.min(1, this.speed / 260));
  }

  /** The block of ice (growing, standing, breaking) and the chips of one that broke: none on a ghost or in a fall. */
  private writeIce(wx: number, floorY: number, wz: number, falling: boolean): void {
    const t = this.time - this.iceAt;
    const { ice } = this.crowd;
    const { yaw } = this.motion;
    if (this.iced) {
      if (this.ghost || falling) return;
      ice.block(wx, floorY, wz, yaw, t < FORM_S ? formScale(t / FORM_S) : 1);
      return;
    }
    if (t > ICE_CHIP_S || this.ghost || falling) return;
    if (t < BREAK_S) ice.block(wx, floorY, wz, yaw, breakScale(t / BREAK_S));
    ice.chips(wx, floorY, wz, t, this.seed);
  }

  private writeSlot(slot: Slot, solid: number, w: number): void {
    const b = slot.batch;
    if (!b) return;
    const i = slot.index;
    _m.toArray(b.matrices, i * 16);
    b.anim[i * 2] = this.row;
    b.anim[i * 2 + 1] = solid;
    b.tint[i * 4] = this.color.r;
    b.tint[i * 4 + 1] = this.color.g;
    b.tint[i * 4 + 2] = this.color.b;
    b.tint[i * 4 + 3] = w;
  }

  private attach(): void {
    this.crowd.bodyBatch(this.ghost, this.model).add(this.body);
    if (this.acc >= 0) this.crowd.accBatch(this.ghost, this.acc).add(this.hat);
  }

  private detach(): void {
    this.body.batch?.remove(this.body);
    this.hat.batch?.remove(this.hat);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.detach();
    this.crowd.tags.remove(this.tag);
    this.crowd.giveRow(this.row);
    const list = this.crowd.players;
    const i = list.indexOf(this);
    if (i >= 0) {
      list[i] = list[list.length - 1];
      list.pop();
    }
  }
}
