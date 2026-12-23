/**
 * Room between characters that stand on top of each other. The room lets players share a spot (pushing them apart there
 * changed answers), so a zone everybody runs to ends as a heap. The screens draw the standing ones a little aside: at
 * most 22 units, never over the edge of the zone, pen or yard they are counted in. Drawing only: answers, catches and
 * the camera keep the room's positions.
 *
 * Pure, no three.js. Each frame, for every character on the screen:
 *
 *   sep.begin();
 *   for (const a of actors) sep.add(a.id, a.x, a.y, zoneIndex, a.speed < RUN_SPEED ? 'stands' : 'moves');
 *   sep.solve(dt, zones);
 *   for (const a of actors) player.setPosition(a.x + sep.dx(a.id), a.y + sep.dy(a.id), z);
 */

/** x, y, width, height: a map zone's own `rect`. */
export type Rect = readonly [number, number, number, number];

/** Closer than this, standing characters are moved apart: a body's width; and the most anyone is moved. */
export const NEAR = 40;
export const PUSH = 22;
/** The same for the ones in a zone while the class looks at who stands there: a face and a name for each. */
export const ROOMY = { near: 74, push: 70 } as const;
/** Kept free inside the edge of a zone. */
export const EDGE = 6;
/** A push has come, or gone, in this long (nine tenths of it). */
const W = 4 / 0.32;
const ROUNDS = 20;
/** Characters it holds (the kit draws up to 64). */
const CAPACITY = 64;

export const ABSENT = 0;
export const STANDS = 1;
export const FIXED = 2;

export interface Standing {
  /** Where the room has them. */
  x: Float64Array;
  y: Float64Array;
  /** Index of the zone each is counted in; -1: in none. */
  zone: Int16Array;
  /** STANDS: may be moved. FIXED: the others make room for it (the phone's own hero). ABSENT: in nobody's way. */
  role: Uint8Array;
  /** Out: how far each is drawn aside. */
  dx: Float64Array;
  dy: Float64Array;
}

/**
 * How far to draw each of `n` characters aside. The same crowd always gives the same answer: nothing is remembered.
 * One in a zone stays in it, EDGE inside (or as near the edge as it already stands); one in no zone never gets into one.
 * `roomy`: whoever is in a zone gets ROOMY of space.
 */
export function separate(n: number, s: Standing, zones: readonly Rect[], roomy = false): void {
  const { x, y, zone, role, dx, dy } = s;
  const most = roomy ? ROOMY.near : NEAR;
  dx.fill(0, 0, n);
  dy.fill(0, 0, n);
  for (let round = 0; round < ROUNDS; round++) {
    let moved = false;
    for (let i = 0; i < n; i++) {
      if (role[i] === ABSENT) continue;
      for (let j = i + 1; j < n; j++) {
        if (role[j] === ABSENT || (role[i] === FIXED && role[j] === FIXED)) continue;
        let ex = x[j] + dx[j] - x[i] - dx[i];
        let ey = y[j] + dy[j] - y[i] - dy[i];
        if (ex >= most || ex <= -most || ey >= most || ey <= -most) continue;
        let d = Math.hypot(ex, ey);
        const near = zone[i] >= 0 && zone[j] >= 0 ? most : NEAR;
        if (d >= near) continue;
        let gap = near - d;
        if (d < 0.5) {
          // on the very same spot: each pair parts its own way (the golden angle)
          const a = (i * 7 + j) * 2.39996;
          ex = Math.cos(a);
          ey = Math.sin(a);
          d = 1;
          gap = near;
        }
        const both = role[i] === STANDS && role[j] === STANDS ? 0.5 : 1;
        const push = (gap * both) / d;
        if (role[i] === STANDS) {
          dx[i] -= ex * push;
          dy[i] -= ey * push;
        }
        if (role[j] === STANDS) {
          dx[j] += ex * push;
          dy[j] += ey * push;
        }
        moved = true;
      }
    }
    if (!moved) break;
    for (let i = 0; i < n; i++) if (role[i] === STANDS) keep(i, s, zones, EDGE, roomy);
  }
}

/** Holds one character's push within the most allowed and on its side of every edge. */
function keep(i: number, s: Standing, zones: readonly Rect[], edge: number, roomy: boolean): void {
  const { x, y, dx, dy } = s;
  const most = roomy && s.zone[i] >= 0 ? ROOMY.push : PUSH;
  const far = Math.hypot(dx[i], dy[i]);
  if (far > most) {
    dx[i] *= most / far;
    dy[i] *= most / far;
  }
  const own = s.zone[i] >= 0 ? zones[s.zone[i]] : undefined;
  if (own) {
    dx[i] = within(x[i], dx[i], own[0], own[2], edge);
    dy[i] = within(y[i], dy[i], own[1], own[3], edge);
    return;
  }
  // twice: a push cut short by one zone may end in another
  for (let k = zones.length * 2 - 1; k >= 0; k--) {
    const r = zones[k % zones.length];
    const px = x[i] + dx[i];
    const py = y[i] + dy[i];
    if (px <= r[0] - edge || px >= r[0] + r[2] + edge || py <= r[1] - edge || py >= r[1] + r[3] + edge) continue;
    // on the side where it stands, up to the zone's edge and no further
    if (x[i] <= r[0]) dx[i] = Math.min(dx[i], Math.max(0, r[0] - edge - x[i]));
    else if (x[i] >= r[0] + r[2]) dx[i] = Math.max(dx[i], Math.min(0, r[0] + r[2] + edge - x[i]));
    else if (y[i] <= r[1]) dy[i] = Math.min(dy[i], Math.max(0, r[1] - edge - y[i]));
    else dy[i] = Math.max(dy[i], Math.min(0, r[1] + r[3] + edge - y[i]));
  }
}

/** The push along one axis that keeps `at + d` inside the zone; one who stands on the very edge is not pulled in. */
function within(at: number, d: number, from: number, size: number, edge: number): number {
  const lo = Math.min(at, from + edge);
  const hi = Math.max(at, from + size - edge);
  return Math.min(hi, Math.max(lo, at + d)) - at;
}

/** The pushes of a screen's characters over time: they come and go on a spring, so nobody jumps aside. */
export class Separation {
  private readonly s: Standing = {
    x: new Float64Array(CAPACITY),
    y: new Float64Array(CAPACITY),
    zone: new Int16Array(CAPACITY),
    role: new Uint8Array(CAPACITY),
    dx: new Float64Array(CAPACITY),
    dy: new Float64Array(CAPACITY),
  };
  private readonly slots = new Map<number, number>();
  private readonly owner = new Int32Array(CAPACITY).fill(-1);
  private readonly seen = new Uint8Array(CAPACITY);
  // the drawn push and its speed
  private readonly ox = new Float64Array(CAPACITY);
  private readonly oy = new Float64Array(CAPACITY);
  private readonly vx = new Float64Array(CAPACITY);
  private readonly vy = new Float64Array(CAPACITY);
  /** Slots in use lie below this. */
  private n = 0;

  begin(): void {
    this.seen.fill(0, 0, this.n);
  }

  /** `zone`: index of the zone the room counts it in, -1 none. `held`: stands and is never drawn aside. */
  add(id: number, x: number, y: number, zone: number, how: 'stands' | 'moves' | 'held'): void {
    let i = this.slots.get(id);
    if (i === undefined) {
      i = this.owner.indexOf(-1);
      if (i < 0) return;
      this.slots.set(id, i);
      this.owner[i] = id;
      this.ox[i] = this.oy[i] = this.vx[i] = this.vy[i] = 0;
      this.n = Math.max(this.n, i + 1);
    }
    this.seen[i] = 1;
    this.s.x[i] = x;
    this.s.y[i] = y;
    this.s.zone[i] = zone;
    this.s.role[i] = how === 'stands' ? STANDS : how === 'held' ? FIXED : ABSENT;
  }

  solve(dt: number, zones: readonly Rect[], roomy = false): void {
    const { s, ox, oy, vx, vy } = this;
    for (let i = 0; i < this.n; i++) {
      if (this.seen[i] || this.owner[i] < 0) continue;
      this.slots.delete(this.owner[i]);
      this.owner[i] = -1;
      s.role[i] = ABSENT;
    }
    separate(this.n, s, zones, roomy);
    const fade = Math.exp(-W * Math.max(0, dt));
    for (let i = 0; i < this.n; i++) {
      if (this.owner[i] < 0) continue;
      const ex = ox[i] - s.dx[i];
      const ey = oy[i] - s.dy[i];
      const kx = vx[i] + W * ex;
      const ky = vy[i] + W * ey;
      s.dx[i] += (ex + kx * dt) * fade;
      s.dy[i] += (ey + ky * dt) * fade;
      vx[i] = (vx[i] - W * kx * dt) * fade;
      vy[i] = (vy[i] - W * ky * dt) * fade;
      // the push may still be going back while the character already runs: its edge holds all the same
      keep(i, s, zones, s.role[i] === STANDS ? EDGE : 1, true);
      ox[i] = s.dx[i];
      oy[i] = s.dy[i];
    }
  }

  /** How far this character is drawn aside, units (0 for one not added). */
  dx(id: number): number {
    const i = this.slots.get(id);
    return i === undefined ? 0 : this.ox[i];
  }

  dy(id: number): number {
    const i = this.slots.get(id);
    return i === undefined ? 0 : this.oy[i];
  }

  /** How fast it goes aside now, units a second: its feet walk with it. */
  pace(id: number): number {
    const i = this.slots.get(id);
    return i === undefined ? 0 : Math.hypot(this.vx[i], this.vy[i]);
  }
}
