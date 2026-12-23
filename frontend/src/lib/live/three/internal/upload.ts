import type * as THREE from 'three';

/** One range per attribute, for good: marking it each frame allocates nothing. */
const ranges = new WeakMap<THREE.BufferAttribute, { start: number; count: number }>();

/** Uploads only the first `items` elements of a per-instance attribute this frame (not the whole buffer). */
export function uploadFirst(attr: THREE.BufferAttribute, items: number): void {
  if (items <= 0) return;
  let range = ranges.get(attr);
  if (!range) {
    range = { start: 0, count: 0 };
    ranges.set(attr, range);
    attr.updateRanges = [range];
    // three empties the list after each upload; filling it again would make a new one every frame
    attr.clearUpdateRanges = keepRanges;
  }
  range.count = Math.min(attr.array.length, items * attr.itemSize);
  attr.needsUpdate = true;
}

function keepRanges(): void {}
