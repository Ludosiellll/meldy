import { describe, expect, it } from 'vitest';
import type { PropBatch, PropSpot } from '../types';
import { Loose } from './loose';

function drawn() {
  const at: number[] = [];
  let count = -1;
  const batch: PropBatch = {
    capacity: 5,
    set: (i, spot: PropSpot | null) => void (at[i] = spot?.x ?? NaN),
    commit: (n = 5) => void (count = n),
    dispose() {},
  };
  return { batch, now: () => at.slice(0, count) };
}

describe('copies that come and go', () => {
  it('draws the ones that are there and nothing else', () => {
    const { batch, now } = drawn();
    const loose = new Loose(batch);
    loose.commit();
    expect(now()).toEqual([]);
    loose.set(1, 10, 0, 0, 1);
    loose.set(4, 40, 0, 0, 0.2);
    loose.commit();
    expect(now()).toEqual([10, 40]);
    loose.set(1, 10, 0, 0, 0);
    loose.commit();
    expect(now()).toEqual([40]);
    loose.clear();
    loose.commit();
    expect(now()).toEqual([]);
  });

  it('leaves a place it does not have alone', () => {
    const { batch, now } = drawn();
    const loose = new Loose(batch);
    loose.set(5, 1, 1, 1, 1);
    loose.commit();
    expect(now()).toEqual([]);
  });
});
