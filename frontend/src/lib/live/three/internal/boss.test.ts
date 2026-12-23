/** The clock boss as geometry: a hunter beside the first one costs a frame less than half of what the big one does. */
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STAGE_BOSS_HEIGHT } from '../constants';
import { BossImpl } from './boss';
import { sharedUniforms } from './materials';

/** What one clock of this height hands to the GPU, its outline included. */
function triangles(height: number): number {
  const boss = new BossImpl('clock', new THREE.Texture(), sharedUniforms(0), null, height, () => 0);
  let n = 0;
  boss.group.traverse((o) => {
    if (o instanceof THREE.Mesh) n += (o.geometry.index as THREE.BufferAttribute).count / 3;
  });
  boss.dispose();
  return n;
}

describe('the clock boss', () => {
  // the dial is painted on a canvas, which the test page does not have
  beforeEach(() => void vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null));
  afterEach(() => void vi.restoreAllMocks());

  it('is drawn with fewer faces as a copy than on its stage', () => {
    const big = triangles(STAGE_BOSS_HEIGHT.clock);
    const copy = triangles(STAGE_BOSS_HEIGHT.clock * 0.62);
    expect(big).toBeLessThan(18_000);
    expect(copy).toBeLessThan(big / 2);
  });
});
