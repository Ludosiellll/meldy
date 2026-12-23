/**
 * The skeleton of the characters as numbers: the baked clips, and what turns a pose into the matrices the shader reads.
 * Pure (no three.js), no allocation per frame.
 *
 * Only the joints that move a vertex are kept (20 of the rig's 41). A joint's pose is a turn about its own pivot and,
 * for the few that also travel (hips, upper arms and legs), a shift of that pivot, both relative to the joint it hangs
 * from and to the bind pose. Kept that way the lengths of the limbs are not in the data at all: two poses blend by
 * their turns, an arm swings between them instead of shrinking, and an arm of one clip fits the hips of another.
 */
import type { BakedClip, Pose } from '../pose';

/** Floats of a joint in a pose: the turn (a quaternion) and the pivot's shift. */
export const POSE_STRIDE = 7;
/** Floats of a joint in the pose texture: the top three rows of its matrix. */
export const MATRIX_STRIDE = 12;
/** A shift smaller than this (model units, a character is about 2 high) is noise of the export. */
const STILL = 1e-4;
const Q = 32767;

export interface Rig {
  names: readonly string[];
  /** The joint each one hangs from (always earlier in the list), -1 for the first. */
  parent: Int8Array;
  /** Where each joint turns in the bind pose: x, y, z. */
  pivot: Float32Array;
  /** 1 for the joints from the spine up. */
  upper: Uint8Array;
  /** Baked turns: rows × joints × 4, as 16-bit fractions. */
  turns: Int16Array;
  /** Baked shifts of the joints that have one: rows × shifted × 3. */
  shifts: Float32Array;
  /** The joints with a shift. */
  shifted: Int8Array;
  clips: Record<Pose, BakedClip>;
}

export function rigBytes(rig: Rig): number {
  return rig.turns.byteLength + rig.shifts.byteLength;
}

export function newPose(rig: Rig): Float32Array {
  const out = new Float32Array(rig.names.length * POSE_STRIDE);
  for (let j = 0; j < rig.names.length; j++) out[j * POSE_STRIDE + 3] = 1;
  return out;
}

/** The pose at a baked frame (row + fraction), its two rows blended. */
export function readPose(rig: Rig, frame: number, out: Float32Array): void {
  const J = rig.names.length;
  const { turns, shifts, shifted } = rig;
  const row = Math.floor(frame);
  const k = (frame - row) / Q;
  const h = (1 - (frame - row)) / Q;
  let a = row * J * 4;
  let b = a + J * 4;
  // neighbouring rows of a clip are baked with their quaternions on the same side, so they add up as they are
  for (let o = 0; o < J * POSE_STRIDE; o += POSE_STRIDE, a += 4, b += 4) {
    const x = turns[a] * h + turns[b] * k;
    const y = turns[a + 1] * h + turns[b + 1] * k;
    const z = turns[a + 2] * h + turns[b + 2] * k;
    const w = turns[a + 3] * h + turns[b + 3] * k;
    const n = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
    out[o] = x * n;
    out[o + 1] = y * n;
    out[o + 2] = z * n;
    out[o + 3] = w * n;
    out[o + 4] = 0;
    out[o + 5] = 0;
    out[o + 6] = 0;
  }
  const S = shifted.length;
  const u = frame - row;
  let c = row * S * 3;
  let d = c + S * 3;
  for (let s = 0; s < S; s++, c += 3, d += 3) {
    const o = shifted[s] * POSE_STRIDE + 4;
    out[o] = shifts[c] * (1 - u) + shifts[d] * u;
    out[o + 1] = shifts[c + 1] * (1 - u) + shifts[d + 1] * u;
    out[o + 2] = shifts[c + 2] * (1 - u) + shifts[d + 2] * u;
  }
}

/** `out` = `a` at weight 0, `b` at 1; `mask` leaves every joint it does not name at `a`. `out` may be `a` or `b`. */
export function mixPose(a: Float32Array, b: Float32Array, w: number, out: Float32Array, mask: Uint8Array | null = null): void {
  for (let o = 0, j = 0; o < a.length; o += POSE_STRIDE, j++) {
    const k = mask && !mask[j] ? 0 : w;
    const h = 1 - k;
    const dot = a[o] * b[o] + a[o + 1] * b[o + 1] + a[o + 2] * b[o + 2] + a[o + 3] * b[o + 3];
    // the short way round
    const s = dot < 0 ? -k : k;
    const x = a[o] * h + b[o] * s;
    const y = a[o + 1] * h + b[o + 1] * s;
    const z = a[o + 2] * h + b[o + 2] * s;
    const v = a[o + 3] * h + b[o + 3] * s;
    const n = 1 / Math.sqrt(x * x + y * y + z * z + v * v);
    out[o] = x * n;
    out[o + 1] = y * n;
    out[o + 2] = z * n;
    out[o + 3] = v * n;
    out[o + 4] = a[o + 4] * h + b[o + 4] * k;
    out[o + 5] = a[o + 5] * h + b[o + 5] * k;
    out[o + 6] = a[o + 6] * h + b[o + 6] * k;
  }
}

/** Joints a rig may have here: the walk down the skeleton keeps its turns in a fixed scratch. */
export const MAX_JOINTS = 32;
const _turn = new Float64Array(MAX_JOINTS * 4);

/** Walks the skeleton and writes each joint's matrix (bind space to the pose, three rows of four) at `out[at…]`. */
export function writeMatrices(rig: Rig, pose: Float32Array, out: Float32Array, at: number): void {
  const { parent, pivot } = rig;
  const J = rig.names.length;
  for (let j = 0; j < J; j++) {
    const o = j * POSE_STRIDE;
    const m = at + j * MATRIX_STRIDE;
    const cx = pivot[j * 3];
    const cy = pivot[j * 3 + 1];
    const cz = pivot[j * 3 + 2];
    let x = pose[o];
    let y = pose[o + 1];
    let z = pose[o + 2];
    let w = pose[o + 3];
    // where the pivot is now
    let px = cx + pose[o + 4];
    let py = cy + pose[o + 5];
    let pz = cz + pose[o + 6];
    const p = parent[j];
    if (p >= 0) {
      const q = at + p * MATRIX_STRIDE;
      const vx = px;
      const vy = py;
      const vz = pz;
      px = out[q] * vx + out[q + 1] * vy + out[q + 2] * vz + out[q + 3];
      py = out[q + 4] * vx + out[q + 5] * vy + out[q + 6] * vz + out[q + 7];
      pz = out[q + 8] * vx + out[q + 9] * vy + out[q + 10] * vz + out[q + 11];
      const ax = _turn[p * 4];
      const ay = _turn[p * 4 + 1];
      const az = _turn[p * 4 + 2];
      const aw = _turn[p * 4 + 3];
      const nx = aw * x + ax * w + ay * z - az * y;
      const ny = aw * y - ax * z + ay * w + az * x;
      const nz = aw * z + ax * y - ay * x + az * w;
      w = aw * w - ax * x - ay * y - az * z;
      x = nx;
      y = ny;
      z = nz;
    }
    _turn[j * 4] = x;
    _turn[j * 4 + 1] = y;
    _turn[j * 4 + 2] = z;
    _turn[j * 4 + 3] = w;
    const m00 = 1 - 2 * (y * y + z * z);
    const m01 = 2 * (x * y - z * w);
    const m02 = 2 * (x * z + y * w);
    const m10 = 2 * (x * y + z * w);
    const m11 = 1 - 2 * (x * x + z * z);
    const m12 = 2 * (y * z - x * w);
    const m20 = 2 * (x * z - y * w);
    const m21 = 2 * (y * z + x * w);
    const m22 = 1 - 2 * (x * x + y * y);
    out[m] = m00;
    out[m + 1] = m01;
    out[m + 2] = m02;
    out[m + 3] = px - (m00 * cx + m01 * cy + m02 * cz);
    out[m + 4] = m10;
    out[m + 5] = m11;
    out[m + 6] = m12;
    out[m + 7] = py - (m10 * cx + m11 * cy + m12 * cz);
    out[m + 8] = m20;
    out[m + 9] = m21;
    out[m + 10] = m22;
    out[m + 11] = pz - (m20 * cx + m21 * cy + m22 * cz);
  }
}

/** Where a joint's pivot is in written matrices, along one axis (0 x, 1 y, 2 z), model units. */
export function jointAt(rig: Rig, matrices: Float32Array, at: number, joint: number, axis: 0 | 1 | 2): number {
  const m = at + joint * MATRIX_STRIDE + axis * 4;
  const c = joint * 3;
  return matrices[m] * rig.pivot[c] + matrices[m + 1] * rig.pivot[c + 1] + matrices[m + 2] * rig.pivot[c + 2] + matrices[m + 3];
}

/**
 * Collects the baked frames: `row` takes the joints' matrices of one frame (bind space to the pose, as the skin uses
 * them), and `finish` keeps the turns and the shifts that are not still.
 */
export class RigBake {
  private readonly turns: Int16Array;
  private readonly all: Float32Array;
  private readonly inverse = new Float64Array(12);

  constructor(
    private readonly names: readonly string[],
    private readonly parent: Int8Array,
    private readonly pivot: Float32Array,
    private readonly rows: number,
  ) {
    if (names.length > MAX_JOINTS) throw new Error(`a rig of ${names.length} joints`);
    this.turns = new Int16Array(rows * names.length * 4);
    this.all = new Float32Array(rows * names.length * 3);
  }

  /** `matrices`: J × 12, rows of the affine matrices. `first`: the first frame of a clip. */
  row(row: number, matrices: Float64Array, first: boolean): void {
    const J = this.names.length;
    const { parent, pivot, turns, all, inverse: inv } = this;
    for (let j = 0; j < J; j++) {
      const m = j * 12;
      const p = parent[j];
      if (p >= 0) {
        // the parent's inverse: its turn is a rotation, so the transpose
        const q = p * 12;
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) inv[r * 4 + c] = matrices[q + c * 4 + r];
        for (let r = 0; r < 3; r++) {
          inv[r * 4 + 3] = -(inv[r * 4] * matrices[q + 3] + inv[r * 4 + 1] * matrices[q + 7] + inv[r * 4 + 2] * matrices[q + 11]);
        }
      } else {
        inv.fill(0);
        inv[0] = inv[5] = inv[10] = 1;
      }
      const L = _local;
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 4; c++) {
          L[r * 4 + c] = inv[r * 4] * matrices[m + c] + inv[r * 4 + 1] * matrices[m + 4 + c] + inv[r * 4 + 2] * matrices[m + 8 + c] + (c === 3 ? inv[r * 4 + 3] : 0);
        }
      }
      toQuaternion(L, _q);
      const o = (row * J + j) * 4;
      if (!first) {
        const b = o - J * 4;
        if (_q[0] * turns[b] + _q[1] * turns[b + 1] + _q[2] * turns[b + 2] + _q[3] * turns[b + 3] < 0) for (let i = 0; i < 4; i++) _q[i] = -_q[i];
      }
      for (let i = 0; i < 4; i++) turns[o + i] = Math.round(_q[i] * Q);
      for (let r = 0; r < 3; r++) {
        const c = j * 3;
        all[(row * J + j) * 3 + r] = L[r * 4] * pivot[c] + L[r * 4 + 1] * pivot[c + 1] + L[r * 4 + 2] * pivot[c + 2] + L[r * 4 + 3] - pivot[c + r];
      }
    }
  }

  finish(clips: Record<Pose, BakedClip>): Rig {
    const J = this.names.length;
    const shifted: number[] = [];
    for (let j = 0; j < J; j++) {
      let most = 0;
      for (let r = 0; r < this.rows; r++) for (let i = 0; i < 3; i++) most = Math.max(most, Math.abs(this.all[(r * J + j) * 3 + i]));
      if (most > STILL) shifted.push(j);
    }
    const shifts = new Float32Array(this.rows * shifted.length * 3);
    for (let r = 0; r < this.rows; r++) {
      shifted.forEach((j, s) => {
        const o = (r * J + j) * 3;
        shifts.set(this.all.subarray(o, o + 3), (r * shifted.length + s) * 3);
      });
    }
    const spine = this.names.indexOf('spine');
    const upper = new Uint8Array(J);
    for (let j = 0; j < J; j++) upper[j] = j === spine || (this.parent[j] >= 0 && upper[this.parent[j]]) ? 1 : 0;
    return { names: this.names, parent: this.parent, pivot: this.pivot, upper, turns: this.turns, shifts, shifted: Int8Array.from(shifted), clips };
  }
}

const _local = new Float64Array(12);
const _q = new Float64Array(4);

/** The turn of a rotation matrix (three rows of four). */
function toQuaternion(m: Float64Array, q: Float64Array): void {
  const a = m[0];
  const b = m[5];
  const c = m[10];
  const trace = a + b + c;
  if (trace > 0) {
    const s = 2 * Math.sqrt(trace + 1);
    q[0] = (m[9] - m[6]) / s;
    q[1] = (m[2] - m[8]) / s;
    q[2] = (m[4] - m[1]) / s;
    q[3] = s / 4;
  } else if (a > b && a > c) {
    const s = 2 * Math.sqrt(1 + a - b - c);
    q[0] = s / 4;
    q[1] = (m[1] + m[4]) / s;
    q[2] = (m[2] + m[8]) / s;
    q[3] = (m[9] - m[6]) / s;
  } else if (b > c) {
    const s = 2 * Math.sqrt(1 + b - a - c);
    q[0] = (m[1] + m[4]) / s;
    q[1] = s / 4;
    q[2] = (m[6] + m[9]) / s;
    q[3] = (m[2] - m[8]) / s;
  } else {
    const s = 2 * Math.sqrt(1 + c - a - b);
    q[0] = (m[2] + m[8]) / s;
    q[1] = (m[6] + m[9]) / s;
    q[2] = s / 4;
    q[3] = (m[4] - m[1]) / s;
  }
  const n = 1 / Math.hypot(q[0], q[1], q[2], q[3]);
  for (let i = 0; i < 4; i++) q[i] *= n;
}
