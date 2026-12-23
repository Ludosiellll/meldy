/**
 * Who is under the snow: a heap drops on them and squashes, only the head sticks out; they shiver, and the heap flies
 * apart as they get out. The same for a boss's ball in the round and for the snow of a tipped wagon after the blow.
 */
import type { SnowWorld } from '../../../../../lib/live/three';
import type { ActorDraw, RoundCtx } from '../types';
import { settle, share, soft } from './ease';

const DROP_S = 0.24;
/** They work their way out in the last moments under it, and how long the heap takes to fall apart. */
const STRUGGLE_S = 0.4;
const APART_S = 0.14;
/** Out of it with a hop; a ghost floats up out of the ground instead. */
const HOP_S = 0.34;
const HOP_Z = 34;
const FLOAT_S = 0.6;
const FLOAT_FROM = 95;
/** The heap stands a little before the body, so the face is seen over it. */
const BEFORE = 9;

interface Heap {
  slot: number;
  x: number;
  y: number;
  size: number;
  turn: number;
  /** Kit seconds: when it came down, and when it falls apart (Infinity: not known yet). */
  from: number;
  until: number;
  /** The room says when: it struggles from here. */
  expect: number;
  broke: boolean;
  /** Looks at the viewer, or stays as it stood. */
  faces: boolean;
}

export class Heaps {
  private readonly all = new Map<number, Heap>();
  private readonly free: number[] = [];

  constructor(
    private readonly ctx: RoundCtx,
    private readonly world: () => SnowWorld | null,
    /** The world's heaps below this one are for the class. */
    places: number,
  ) {
    for (let i = places - 1; i >= 0; i--) this.free.push(i);
  }

  /** Under the snow at kit second `at`, or about to be. */
  holds(id: number, at: number): boolean {
    const h = this.all.get(id);
    return h !== undefined && at < h.until;
  }

  /** Snow comes down on a character at kit second `at`; `expect`: when it should be out again. */
  bury(id: number, x: number, y: number, seed: number, at: number, expect: number, faces: boolean): void {
    if (this.all.has(id)) this.drop(id);
    const slot = this.free.pop();
    if (slot === undefined) return;
    this.all.set(id, { slot, x, y, size: 1.02 + 0.16 * seed, turn: seed * 6.28, from: at, until: Infinity, expect, broke: false, faces });
  }

  /** It is let go at kit second `at`. */
  release(id: number, at: number): void {
    const h = this.all.get(id);
    if (h && h.until === Infinity) h.until = at;
  }

  private drop(id: number): void {
    const h = this.all.get(id);
    if (!h) return;
    this.world()?.heap(h.slot, 0, 0, 0);
    this.free.push(h.slot);
    this.all.delete(id);
  }

  clear(): void {
    for (const id of [...this.all.keys()]) this.drop(id);
  }

  frame(at: number): void {
    const { kit, calm } = this.ctx;
    const world = this.world();
    for (const [id, h] of this.all) {
      if (at < h.from) continue;
      const out = at - h.until;
      if (out >= 0 && !h.broke) {
        h.broke = true;
        // it falls in lumps to both sides
        kit.burst('snow', { x: h.x, y: h.y + BEFORE, z: 30 }, 8, { speed: 190, up: 240, size: 1.4 });
        kit.burst('snow', { x: h.x, y: h.y + BEFORE, z: 24 }, 4, { speed: 230, up: 190, size: 2.8 });
      }
      if (out >= FLOAT_S) {
        this.drop(id);
        continue;
      }
      if (out >= APART_S) {
        world?.heap(h.slot, 0, 0, 0);
        continue;
      }
      const k = share((at - h.from) / (calm ? 0.35 : DROP_S));
      const struggle = calm ? 0 : share((at - h.expect) / STRUGGLE_S + 1);
      const shake = struggle * Math.sin(at * 46) * 0.05;
      const size = h.size * (calm ? k : settle(k, 2)) * (1 + shake) * (out > 0 ? 1 + 0.5 * (out / APART_S) : 1);
      // it lands wide and flat, and goes the same way
      const squash = (calm ? 0 : 0.45 * (1 - k)) + (out > 0 ? 0.8 * (out / APART_S) : 0);
      world?.heap(h.slot, h.x, h.y + BEFORE, size, squash, 0, h.turn);
    }
  }

  /** A character under its heap, or on its way out. */
  draw(id: number, at: number, out: ActorDraw): boolean {
    const h = this.all.get(id);
    if (!h || at < h.from) return false;
    out.rooted = true;
    const free = at - h.until;
    if (free >= 0) {
      const k = share(free / HOP_S);
      if (out.ghost) {
        out.z = -FLOAT_FROM * (1 - soft(free / FLOAT_S));
        out.alpha = share(free / FLOAT_S);
      } else if (!this.ctx.calm) out.z = HOP_Z * 4 * k * (1 - k);
      return true;
    }
    out.pose = 'idle';
    out.upper = null;
    out.ice = false;
    if (h.faces) out.facing = (h.turn - Math.PI) * 0.12;
    if (this.ctx.calm) return true;
    // the blow of the snow presses it down, then it shivers in the cold
    out.squash = 0.3 * (1 - share((at - h.from) / 0.22));
    out.roll = Math.sin(at * 34 + h.turn) * (0.025 + 0.06 * share((at - h.expect) / STRUGGLE_S + 1));
    return true;
  }
}
