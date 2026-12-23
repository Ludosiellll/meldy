/** A world's model file that does not come: a few tries, then the promise fails; the next question asks again. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KitImpl } from './game3d';
import { Props } from './props';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** The kit without a screen: only what createWorld touches. */
function kitWith(answer: (n: number) => Promise<GLTF>) {
  let asked = 0;
  const scene = new THREE.Scene();
  const shared = { kitTime: { value: 0 }, kitRes: { value: new THREE.Vector2(1, 1) }, kitOutline: { value: 2 } } as never;
  const props = new Props(new THREE.Texture(), shared, () => answer(++asked), scene);
  const kit = Object.create(KitImpl.prototype) as KitImpl;
  Object.assign(kit, { props, worlds: new Map(), built: [], scene, ramp: new THREE.Texture(), shared, dead: false });
  return { kit, asked: () => asked };
}
const file = () => Promise.resolve({ scene: new THREE.Group() } as unknown as GLTF);
const lost = () => Promise.reject(new TypeError('Failed to fetch'));

async function outcome(kit: KitImpl, id: 'track' | 'snow'): Promise<string> {
  let said = 'waits';
  void kit.createWorld(id as 'track').then(() => (said = 'built'), () => (said = 'failed'));
  await vi.advanceTimersByTimeAsync(16_000);
  return said;
}

for (const id of ['track', 'snow'] as const) {
  it(`${id}: one lost answer is asked for again at once`, async () => {
    const { kit, asked } = kitWith((n) => (n === 1 ? lost() : file()));
    expect(await outcome(kit, id)).toBe('built');
    expect(asked()).toBe(2);
  });

  it(`${id}: no file means no world; asked for later, it is built`, async () => {
    let up = false;
    const { kit } = kitWith(() => (up ? file() : lost()));
    expect(await outcome(kit, id)).toBe('failed');
    up = true;
    expect(await outcome(kit, id)).toBe('built');
  });
}

it('a file that hangs is given up after 15 seconds', async () => {
  const { kit } = kitWith(() => new Promise(() => {}));
  expect(await outcome(kit, 'track')).toBe('failed');
});
