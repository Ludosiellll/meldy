/**
 * Copies of a prop that come and go: snowballs, heaps. A batch draws every copy up to its count, an empty place too (all
 * its triangles, at no size), so the ones that are there are moved to the front and only those are drawn.
 */
import type { PropBatch, PropSpot } from '../types';

export class Loose {
  private readonly spots: (PropSpot & { scale: number })[];

  constructor(private readonly batch: PropBatch) {
    this.spots = Array.from({ length: batch.capacity }, () => ({ x: 0, y: 0, z: 0, scale: 0, squash: 0, turn: 0, roll: 0 }));
  }

  /** `scale` 0: none there. */
  set(slot: number, x: number, y: number, z: number, scale: number, squash = 0, turn = 0, roll = 0): void {
    const at = this.spots[slot];
    if (!at) return;
    at.x = x;
    at.y = y;
    at.z = z;
    at.scale = scale;
    at.squash = squash;
    at.turn = turn;
    at.roll = roll;
  }

  clear(): void {
    for (const at of this.spots) at.scale = 0;
  }

  commit(): void {
    let n = 0;
    for (const at of this.spots) if (at.scale > 0) this.batch.set(n++, at);
    this.batch.commit(n);
  }
}
