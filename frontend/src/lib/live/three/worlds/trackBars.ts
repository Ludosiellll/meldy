/**
 * The turning bars of the track: a drum with two padded arms, each of four pieces that slide into one another. A bar
 * that no longer strikes pulls its arms in, so nothing of it stands before the gates (a bar that rises hides them from
 * the class). Drawn in three calls for all of them, and two outlines.
 */
import * as THREE from 'three';
import { UNITS } from '../internal/crowd';
import { hullMaterial, toon } from '../internal/materials';
import { merged, painted, type WorldTools } from '../internal/place';

const BARS = 5;
const ARMS = 2;
const PIECES = 4;
const COPIES = BARS * ARMS * PIECES;
/** The end of an arm from the axis: the room's BAR_R (course.ts), metres. */
const REACH = 3.72;
const HUB = 0.42;
const LONG = (REACH - HUB) / PIECES;
/** How thick a piece is at the drum, and how much thinner each next one: they slide into each other. */
const THICK = 0.43;
const THINNER = 0.022;
/** Middle of the arms over the track: the hips of a character. */
const HEIGHT = 0.84;
/** What is left of an arm pulled in, metres from the axis. */
const STUB = 0.62;
const TINTS = ['#ff4d5e', '#ffb71f', '#3d86ff', '#ffb71f', '#ff4d5e'];
const PAPER = '#ffffff';
/** The lamp on the drum: it strikes, the way is free. */
const STOP = '#ff3b4e';
const GO = '#3fe08a';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _stop = new THREE.Color(STOP);
const _go = new THREE.Color(GO);

export class Bars {
  private readonly pieces: THREE.InstancedMesh;
  private readonly drums: THREE.InstancedMesh;
  private readonly lamps: THREE.InstancedMesh;
  private readonly hulls: THREE.InstancedMesh[] = [];
  private readonly hull: THREE.Material;
  private posts: ReadonlyArray<readonly number[]> = [];
  /** Which bars have their arms out: when none has, there are none to draw. */
  private readonly out: boolean[] = [];

  constructor(tools: WorldTools, group: THREE.Group) {
    this.hull = hullMaterial(tools.shared);
    const make = (geometry: THREE.BufferGeometry, count: number, name: string, vertexColors: boolean, outline: boolean) => {
      const mesh = new THREE.InstancedMesh(geometry, toon('#ffffff', tools.ramp, { vertexColors }), count);
      mesh.name = name;
      mesh.frustumCulled = false;
      mesh.count = 0;
      group.add(mesh);
      if (outline) {
        const hull = new THREE.InstancedMesh(geometry, this.hull, count);
        hull.instanceMatrix = mesh.instanceMatrix;
        hull.frustumCulled = false;
        hull.count = 0;
        hull.name = `${name} outline`;
        mesh.add(hull);
        this.hulls.push(hull);
      }
      return mesh;
    };
    this.pieces = make(pieceGeometry(), COPIES, 'bar pieces', false, true);
    this.pieces.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.drums = make(drumGeometry(), BARS, 'bar drums', true, true);
    this.lamps = make(new THREE.SphereGeometry(0.27, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2), BARS, 'bar lamps', false, false);
  }

  /** The posts of the round's bars, `[x, y]` in map units. */
  lay(posts: ReadonlyArray<readonly number[]>): void {
    this.posts = posts.slice(0, BARS);
    this.out.length = 0;
    const n = this.posts.length;
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < ARMS * PIECES; k++) this.pieces.setColorAt(i * ARMS * PIECES + k, _c.set(k % PIECES % 2 ? PAPER : TINTS[i]));
      this.lamps.setColorAt(i, _stop);
      this.set(i, 0, 0, 0, 0);
    }
    this.drums.count = this.lamps.count = this.hulls[1].count = n;
    for (const m of [this.pieces, this.lamps]) if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }

  /**
   * `angle`: the map angle of the first arm, as the room counts it; `in01`: how far the arms are pulled in; `bend`: how
   * far their ends are behind, radians; `jolt`: how much the drum is pressed down, a share of its height.
   */
  set(i: number, angle: number, in01: number, bend: number, jolt: number): void {
    const post = this.posts[i];
    if (!post) return;
    this.out[i] = in01 < 1;
    const x = post[0] / UNITS;
    const z = post[1] / UNITS;
    const end = STUB + (REACH - STUB) * (1 - in01);
    const long = (end - HUB) / PIECES;
    for (let arm = 0; arm < ARMS; arm++) {
      for (let k = 0; k < PIECES; k++) {
        const out = (k + 1) / PIECES;
        const a = angle + arm * Math.PI - bend * out * out;
        // pulled in, a piece keeps its length and hides in the one before it: only its end moves
        const middle = Math.max(HUB * 0.4, HUB + long * (k + 1) - LONG / 2);
        const thick = THICK - THINNER * k;
        _p.set(x + Math.cos(a) * middle, HEIGHT * (1 - jolt), z + Math.sin(a) * middle);
        _m.compose(_p, _q.setFromEuler(_e.set(0, -a, 0)), _s.set(1, thick, thick));
        this.pieces.setMatrixAt((i * ARMS + arm) * PIECES + k, _m);
      }
    }
    _m.compose(_p.set(x, 0, z), _q.identity(), _s.set(1 + jolt / 2, 1 - jolt, 1 + jolt / 2));
    this.drums.setMatrixAt(i, _m);
    _m.compose(_p.set(x, 1.3 * (1 - jolt), z), _q, _s.setScalar(1));
    this.lamps.setMatrixAt(i, _m);
    this.lamps.setColorAt(i, _c.lerpColors(_stop, _go, in01 > 0.5 ? 1 : 0));
    if (this.lamps.instanceColor) this.lamps.instanceColor.needsUpdate = true;
  }

  commit(): void {
    this.pieces.count = this.hulls[0].count = this.out.some(Boolean) ? this.posts.length * ARMS * PIECES : 0;
    for (const m of [this.pieces, this.drums, this.lamps]) m.instanceMatrix.needsUpdate = true;
  }

  setOutlines(on: boolean): void {
    for (const h of this.hulls) h.visible = on;
  }

  dispose(): void {
    for (const m of [this.pieces, this.drums, this.lamps]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
      m.dispose();
    }
    this.hull.dispose();
  }
}

/** A piece of padding along x, `LONG` from end to end with its seams drawn in, radius 1. */
function pieceGeometry(): THREE.BufferGeometry {
  const half = LONG / 2;
  const seam = 0.12;
  const sides = 12;
  const profile = [[0, -half], [0.8, -half], [1, -half + seam], [1, half - seam], [0.8, half], [0, half]].map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(profile, sides);
  // of the squares round both poles half is a triangle without a surface: left out
  const index = g.index!.array;
  const at = g.attributes.position;
  const p = [0, 1, 2].map(() => new THREE.Vector3());
  const kept: number[] = [];
  for (let k = 0; k < index.length; k += 3) {
    p.forEach((v, i) => v.fromBufferAttribute(at, index[k + i]));
    if (p[1].sub(p[0]).cross(p[2].sub(p[0])).lengthSq() > 1e-12) kept.push(index[k], index[k + 1], index[k + 2]);
  }
  g.setIndex(kept);
  return g.rotateZ(-Math.PI / 2);
}

/** The drum the arms turn on. It stands still: the room's post is solid. */
function drumGeometry(): THREE.BufferGeometry {
  const tube = (r0: number, r1: number, y0: number, y1: number, colour: string, sides = 14) =>
    painted(new THREE.CylinderGeometry(r1, r0, y1 - y0, sides).translate(0, (y0 + y1) / 2, 0), colour);
  return merged([
    tube(0.74, 0.62, 0, 0.16, '#2f3480'),
    tube(0.52, 0.52, 0.16, 0.36, PAPER),
    tube(0.54, 0.54, 0.36, 1.18, '#3b3f8f'),
    tube(0.56, 0.44, 1.18, 1.32, PAPER),
  ]);
}
