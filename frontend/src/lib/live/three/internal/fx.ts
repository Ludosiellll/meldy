/**
 * Dust, snow, chips and paper for every world. A burst writes its pieces once, with the second they were born; the
 * vertex shader flies them from there. So a burst costs a few floats, a piece in the air costs JavaScript nothing, and
 * when the last one is gone nothing is drawn. Two draw calls at most: the puffs (dust and snow, flat and facing the
 * camera) and the bits (chips and paper, thin boxes that tumble).
 *
 * No glow and nothing see-through on purpose: a puff is a small opaque cloud with an edge and a shaded side, like the
 * characters, and it leaves by shrinking.
 */
import * as THREE from 'three';
import { rng } from '../arenaPlan';
import type { BurstKind } from '../types';
import type { SharedUniforms } from './materials';

/** Pieces each batch holds; the oldest go first. A blow (36), landings and 40 runners' steps leave room to spare. */
const PUFFS = 256;
const BITS = 320;
/** Paper without a colour of its own: the game's zone colours, a white piece between them. */
const PAPER = ['#ff6f61', '#ffffff', '#4d8dff', '#ffc531', '#ffffff', '#36c47c', '#b07cff'];

interface Kind {
  batch: 'puffs' | 'bits';
  colour: string;
  /** Metres a second. */
  speed: number;
  up: number;
  /** Radius of a puff, half the length of a bit, metres. */
  size: number;
  /** Seconds. */
  life: number;
  /** How much the air holds it: it flies speed ÷ drag metres in all. */
  drag: number;
  /** Fall, m/s². */
  fall: number;
  /** Thickness and width of a bit against its length; a puff does not use them. */
  thin: number;
  wide: number;
}

const KINDS: Record<BurstKind, Kind> = {
  dust: { batch: 'puffs', colour: '#f7efe2', speed: 2.4, up: 0.9, size: 0.26, life: 0.55, drag: 4.5, fall: 0, thin: 0, wide: 0 },
  snow: { batch: 'puffs', colour: '#ffffff', speed: 3.2, up: 3.4, size: 0.2, life: 0.75, drag: 1.4, fall: 9, thin: 0, wide: 0 },
  chips: { batch: 'bits', colour: '#e6d9c1', speed: 4.2, up: 5, size: 0.17, life: 0.95, drag: 0.5, fall: 14, thin: 0.45, wide: 0.75 },
  paper: { batch: 'bits', colour: '#ffffff', speed: 2.6, up: 7.5, size: 0.13, life: 3, drag: 2.2, fall: 3.6, thin: 0.06, wide: 0.6 },
};

/** The pieces' flight, the same in both shaders: thrown, held back by the air, falling. */
const FLIGHT = /* glsl */ `
attribute vec4 fxFrom;  // metres, and the second it was born
attribute vec4 fxVel;   // metres a second, and its life in seconds
attribute vec4 fxLook;  // colour (linear) and size
attribute vec4 fxHow;   // drag, fall, two random numbers 0…1
uniform float kitTime;
float fxAge() { return (kitTime - fxFrom.w) / fxVel.w; }
vec3 fxAt(float k) {
  float t = k * fxVel.w;
  float held = (1.0 - exp(-fxHow.x * t)) / fxHow.x;
  vec3 p = fxFrom.xyz + fxVel.xyz * held;
  // the fall is held back too: paper comes down at a steady pace, a chip does not notice the air
  p.y -= fxHow.y * (t - held) / fxHow.x;
  return p;
}
`;

const PUFF_VERT = /* glsl */ `
${FLIGHT}
varying vec2 vAt;
varying vec3 vColour;
varying float vTurn;
#include <common>
#include <fog_pars_vertex>
void main() {
  float k = fxAge();
  if (k < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  // it swells at once and leaves by shrinking
  float size = fxLook.w * (0.45 + 0.55 * min(1.0, k * 5.0)) * (1.0 - k * k * k);
  vec4 mvPosition = viewMatrix * vec4(fxAt(k), 1.0);
  mvPosition.xy += position.xy * size;
  // towards the camera by its own size, so the floor does not cut its lower half
  mvPosition.xyz *= 1.0 + size / mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
  vAt = position.xy;
  vColour = fxLook.rgb;
  vTurn = fxHow.w * 6.2831853 + k * 1.2;
  #include <fog_vertex>
}
`;

const PUFF_FRAG = /* glsl */ `
uniform vec3 kitDay;
varying vec2 vAt;
varying vec3 vColour;
varying float vTurn;
#include <common>
#include <fog_pars_fragment>
void main() {
  // three round lobes, turned: a small cloud rather than a disc
  float c = cos(vTurn), s = sin(vTurn);
  vec2 q = vec2(c * vAt.x - s * vAt.y, s * vAt.x + c * vAt.y);
  float d = min(length(q - vec2(0.0, 0.28)) - 0.66, min(length(q - vec2(-0.36, -0.22)) - 0.56, length(q - vec2(0.36, -0.2)) - 0.5));
  float px = max(fwidth(d), 1e-4);
  float a = clamp(0.5 - d / px, 0.0, 1.0);
  if (a < 0.01) discard;
  // drawn like the characters: a dark edge all round, a soft shade below. White dust on a white floor is seen by them
  float edge = smoothstep(-0.12 - px, -0.12 + px, d);
  float shade = smoothstep(0.1, -0.75, vAt.y);
  vec3 rgb = vColour * mix(vec3(1.0), vec3(0.62, 0.58, 0.74), max(shade * 0.75, edge));
  rgb *= mix(vec3(1.0), vec3(0.42, 0.4, 0.55), edge);
  gl_FragColor = vec4(rgb * kitDay, a);
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

const BIT_VERT = /* glsl */ `
${FLIGHT}
attribute vec2 fxShape;  // thickness, width
varying vec3 vColour;
varying float vLit;
#include <common>
#include <fog_pars_vertex>
void main() {
  float k = fxAge();
  if (k < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float t = k * fxVel.w;
  float a = fxHow.z * 6.2831853 + t * (5.0 + 5.0 * fxHow.w);
  float b = fxHow.w * 6.2831853 + t * (3.0 + 4.0 * fxHow.z);
  float ca = cos(a), sa = sin(a), cb = cos(b), sb = sin(b);
  mat3 turn = mat3(cb, 0.0, -sb, sa * sb, ca, sa * cb, ca * sb, -sa, ca * cb);
  float size = fxLook.w * (1.0 - smoothstep(0.8, 1.0, k));
  vec3 p = fxAt(k) + turn * (position * vec3(1.0, fxShape.x, fxShape.y) * size);
  // paper swings from side to side as it comes down
  p.x += (1.0 - min(1.0, fxShape.x * 8.0)) * 0.35 * k * sin(t * 4.0 + fxHow.z * 6.2831853);
  vec4 mvPosition = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  vColour = fxLook.rgb;
  vLit = 0.68 + 0.32 * max(0.0, dot(turn * normal, normalize(vec3(-0.35, 0.85, 0.4))));
  #include <fog_vertex>
}
`;

const BIT_FRAG = /* glsl */ `
uniform vec3 kitDay;
varying vec3 vColour;
varying float vLit;
#include <common>
#include <fog_pars_fragment>
void main() {
  gl_FragColor = vec4(vColour * kitDay * vLit, 1.0);
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

/** Floats of one piece: where from and when, velocity and life, colour and size, how it flies, its shape. */
const STRIDE = 18;
const FIELDS = [['fxFrom', 4, 0], ['fxVel', 4, 4], ['fxLook', 4, 8], ['fxHow', 4, 12], ['fxShape', 2, 16]] as const;

class Pieces {
  readonly mesh: THREE.Mesh;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly data: Float32Array;
  private readonly buffer: THREE.InstancedInterleavedBuffer;
  /** The one range this batch uploads: reused, so marking it allocates nothing. */
  private readonly range = { start: 0, count: 0 };
  /** The next slot to write, and how many have been written since the batch was last empty. */
  private next = 0;
  private used = 0;
  /** Slots written since the last draw (several updates may pass before one: a hidden tab, a recording). */
  private lo = Infinity;
  private hi = 0;
  /** The kit second the last piece is gone. */
  private until = 0;

  constructor(
    base: THREE.BufferGeometry,
    material: THREE.Material,
    private readonly capacity: number,
    name: string,
  ) {
    this.geometry.index = base.index;
    this.geometry.setAttribute('position', base.attributes.position);
    this.geometry.setAttribute('normal', base.attributes.normal);
    this.data = new Float32Array(capacity * STRIDE);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    for (const [key, size, at] of FIELDS) this.geometry.setAttribute(key, new THREE.InterleavedBufferAttribute(this.buffer, size, at));
    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.name = name;
    this.mesh.onAfterRender = () => this.uploaded();
  }

  private uploaded(): void {
    this.lo = Infinity;
    this.hi = 0;
  }

  add(now: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, c: THREE.Color, size: number, kind: Kind, a: number, b: number): void {
    const i = this.next;
    this.next = (i + 1) % this.capacity;
    this.used = Math.max(this.used, i + 1);
    this.lo = Math.min(this.lo, i);
    this.hi = Math.max(this.hi, i + 1);
    const d = this.data;
    const k = i * STRIDE;
    d[k] = x;
    d[k + 1] = y;
    d[k + 2] = z;
    d[k + 3] = now;
    d[k + 4] = vx;
    d[k + 5] = vy;
    d[k + 6] = vz;
    d[k + 7] = life;
    d[k + 8] = c.r;
    d[k + 9] = c.g;
    d[k + 10] = c.b;
    d[k + 11] = size;
    d[k + 12] = kind.drag;
    d[k + 13] = kind.fall;
    d[k + 14] = a;
    d[k + 15] = b;
    d[k + 16] = kind.thin;
    d[k + 17] = kind.wide;
    this.until = Math.max(this.until, now + life);
  }

  /** Once a frame: what is alive is drawn; an empty batch starts again from its first slot. */
  update(now: number): void {
    const alive = now < this.until;
    this.mesh.visible = alive;
    if (!alive) {
      this.next = this.used = 0;
      this.uploaded();
      return;
    }
    this.geometry.instanceCount = this.used;
    if (this.hi <= this.lo) return;
    this.range.start = this.lo * STRIDE;
    this.range.count = (this.hi - this.lo) * STRIDE;
    this.buffer.updateRanges.length = 0;
    this.buffer.updateRanges.push(this.range);
    this.buffer.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

const _c = new THREE.Color();

export class Fx {
  readonly group = new THREE.Group();
  /** False (a slow machine's lower levels): no dust. Snow, chips and paper are the game's moments and stay. */
  dust = true;
  private readonly puffs: Pieces;
  private readonly bits: Pieces;
  private readonly random = rng(20261223);

  constructor(private readonly shared: SharedUniforms, day: { value: THREE.Color }) {
    this.group.name = 'fx';
    const make = (vertexShader: string, fragmentShader: string, transparent: boolean) =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), kitTime: shared.kitTime, kitDay: day },
        // only for the soft edge of a puff: one pixel of it is see-through
        transparent,
        depthWrite: !transparent,
        fog: true,
      });
    this.puffs = new Pieces(new THREE.PlaneGeometry(2, 2), make(PUFF_VERT, PUFF_FRAG, true), PUFFS, 'puffs');
    this.bits = new Pieces(new THREE.BoxGeometry(2, 2, 2), make(BIT_VERT, BIT_FRAG, false), BITS, 'bits');
    // over the shadows and the labels on the floor, under the ghosts
    this.puffs.mesh.renderOrder = 3;
    this.group.add(this.puffs.mesh, this.bits.mesh);
  }

  /**
   * `n` pieces from a point in metres. `ring`: they start on a circle of this radius and fly away from its middle;
   * otherwise from the point itself, all round. `speed` and `up` in metres a second.
   */
  burst(kind: BurstKind, x: number, y: number, z: number, n: number, o: { speed?: number; up?: number; tint?: string; ring?: number; size?: number } = {}): void {
    if (kind === 'dust' && !this.dust) return;
    const how = KINDS[kind];
    const batch = this[how.batch];
    const r = this.random;
    const now = this.shared.kitTime.value;
    const speed = o.speed ?? how.speed;
    const up = o.up ?? how.up;
    const ring = o.ring ?? 0;
    const start = r() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      // evenly round the circle, each a little off its place
      const a = start + ((i + r() * 0.7) / n) * Math.PI * 2;
      // from one point they fill the cloud, from a circle they stay a front
      const v = speed * (ring > 0 ? 0.55 + 0.6 * r() : 0.2 + 0.95 * r());
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      if (kind === 'paper') _c.set(o.tint ? (i % 2 ? '#ffffff' : o.tint) : PAPER[i % PAPER.length]);
      else _c.set(o.tint ?? how.colour);
      // two sizes, a third of the pieces the big one
      const size = how.size * (o.size ?? 1) * (i % 3 === 0 ? 1 : 0.68);
      batch.add(now, x + cos * ring, y, z + sin * ring, cos * v, up * (0.6 + 0.6 * r()), sin * v, how.life * (0.75 + 0.4 * r()), _c, size, how, r(), r());
    }
  }

  /** Once a frame, after everything that may burst. */
  end(): void {
    this.puffs.update(this.shared.kitTime.value);
    this.bits.update(this.shared.kitTime.value);
  }

  /** One piece of each batch far under the floor, for compiling the shaders before a round. */
  showForWarmUp(on: boolean): void {
    if (on) {
      this.burst('snow', 0, -60, 0, 1);
      this.burst('chips', 0, -60, 0, 1);
    }
    this.end();
  }

  dispose(): void {
    this.puffs.dispose();
    this.bits.dispose();
    this.group.removeFromParent();
  }
}
