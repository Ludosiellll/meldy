import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Blobs } from './blobs';
import type { SharedUniforms } from './materials';
import { Props } from './props';

/** A loaded file in small: two props of a unit cube, one material and one picture between them. */
function file(...names: string[]): { scene: THREE.Group; map: THREE.Texture } {
  const map = new THREE.Texture();
  const material = new THREE.MeshStandardMaterial({ map });
  const scene = new THREE.Group();
  for (const name of names) {
    const g = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    g.setAttribute('_smooth', g.attributes.normal.clone());
    g.setAttribute('_tint', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1));
    const mesh = new THREE.Mesh(g, material);
    mesh.name = name;
    scene.add(mesh);
  }
  return { scene, map };
}

const shared = { kitTime: { value: 0 }, kitRes: { value: new THREE.Vector2(1, 1) }, kitOutline: { value: 2 } } as unknown as SharedUniforms;

function make(...names: string[]) {
  const scene = new THREE.Scene();
  const f = file(...names);
  const props = new Props(new THREE.Texture(), shared, () => Promise.resolve({ scene: f.scene } as unknown as GLTF), scene);
  props.add(f.scene);
  return { scene, props, map: f.map };
}

/** The mesh of the last batch put into the scene. */
const last = (scene: THREE.Scene) => scene.children[scene.children.length - 1] as THREE.InstancedMesh;

function matrix(mesh: THREE.InstancedMesh, i: number): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  mesh.getMatrixAt(i, m);
  return m;
}

describe('a batch of props', () => {
  it('stands a prop on its map point: 50 units a metre, turned like the players, y goes to z', () => {
    const { scene, props } = make('ball');
    const b = props.create('ball', 4);
    b.set(0, { x: 100, y: 250, z: 50, scale: 2, turn: Math.PI / 2 });
    const front = new THREE.Vector3(0, 0, 1).applyMatrix4(matrix(last(scene), 0));
    expect(front.toArray()).toEqual([4, 1, 5].map((v) => expect.closeTo(v, 5)));
    b.set(0, null);
    expect(matrix(last(scene), 0).determinant()).toBe(0);
    // out of its places: ignored
    expect(() => b.set(9, { x: 0, y: 0 })).not.toThrow();
  });

  it('squashes towards the ground: the foot stays, the top comes down, however the prop is turned', () => {
    const { scene, props } = make('ball');
    const b = props.create('ball', 1);
    b.set(0, { x: 0, y: 0, z: 0, squash: 0.2 });
    expect(new THREE.Vector3(0, 1, 0).applyMatrix4(matrix(last(scene), 0)).y).toBeCloseTo(0.8);
    expect(new THREE.Vector3(0.5, 0, 0).applyMatrix4(matrix(last(scene), 0)).toArray()).toEqual([0.55, 0, 0].map((v) => expect.closeTo(v, 5)));
    // a quarter turn forward about a middle 1 m up: what was its side is squashed now
    b.set(0, { x: 0, y: 0, z: 50, tilt: Math.PI / 2, squash: 0.2 });
    expect(new THREE.Vector3(0, 0, -0.5).applyMatrix4(matrix(last(scene), 0)).y).toBeCloseTo(1 + 0.5 * 0.8);
  });

  it('takes the colour of its place, and gives the model’s own back to a place without one', () => {
    const { scene, props } = make('wagon');
    const b = props.create('wagon', 2);
    const colour = (i: number) => {
      const c = new THREE.Color();
      last(scene).getColorAt(i, c);
      return `#${c.getHexString()}`;
    };
    const own = colour(0);
    b.set(0, { x: 0, y: 0, tint: '#4d8dff' });
    expect(colour(0)).toBe('#4d8dff');
    expect(colour(1)).toBe(own);
    b.set(0, { x: 0, y: 0 });
    expect(colour(0)).toBe(own);
  });

  it('draws as many as it is told, its outline with it', () => {
    const { scene, props } = make('ball');
    const b = props.create('ball', 8, { outline: true });
    b.commit(3);
    const mesh = last(scene);
    expect([mesh.count, (mesh.children[0] as THREE.InstancedMesh).count]).toEqual([3, 3]);
    b.commit(99);
    expect(mesh.count).toBe(8);
    props.setOutlines(false);
    expect(mesh.children[0].visible).toBe(false);
  });

  it('casts a shadow for each it draws: under it, smaller and fainter the higher it is; none for the hidden', () => {
    const { props } = make('ball');
    const b = props.create('ball', 4, { shadow: 1 });
    b.set(0, { x: 50, y: 100 });
    b.set(1, { x: 50, y: 100, z: 150 });
    b.commit(3);
    const push = vi.fn();
    props.pushShadows({ push } as unknown as Blobs);
    expect(push).toHaveBeenCalledTimes(2);
    const [low, high] = push.mock.calls;
    expect([low[0], low[2], low[3], low[4]]).toEqual([1, 2, 1, 1]);
    expect(high[3]).toBeLessThan(low[3]);
    expect(high[4]).toBeLessThan(low[4]);
  });

  it('frees a prop’s buffers with its last batch and the picture with the last prop of the file', () => {
    const { scene, props, map } = make('ball', 'flag');
    let geometries = 0;
    let textures = 0;
    const watch = (o: THREE.Object3D) => (o as THREE.InstancedMesh).geometry.addEventListener('dispose', () => geometries++);
    map.addEventListener('dispose', () => textures++);
    const a = props.create('ball', 2, { outline: true });
    watch(last(scene));
    watch(last(scene).children[0]);
    const b = props.create('ball', 2);
    const c = props.create('flag', 2);
    watch(last(scene));
    a.dispose();
    a.dispose();
    expect([geometries, textures]).toEqual([0, 0]);
    b.dispose();
    expect([geometries, textures]).toEqual([2, 0]);
    c.dispose();
    expect([geometries, textures]).toEqual([3, 1]);
    expect(scene.children).toHaveLength(0);
    // and the prop can be made again
    props.create('ball', 1);
    expect(scene.children).toHaveLength(1);
  });

  it('lets a round go on without a file that did not come, and asks for it again the next time', async () => {
    const f = file('ball');
    const fetchFile = vi.fn<() => Promise<GLTF>>().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue({ scene: f.scene } as unknown as GLTF);
    const scene = new THREE.Scene();
    const props = new Props(new THREE.Texture(), shared, fetchFile, scene);
    expect(await props.load('track')).toBe(false);
    const none = props.create('ball', 3);
    none.set(0, { x: 0, y: 0 });
    none.commit();
    none.dispose();
    expect(scene.children).toHaveLength(0);
    expect(await props.load('track')).toBe(true);
    await props.load('track');
    expect(fetchFile).toHaveBeenCalledTimes(2);
    props.create('ball', 3);
    expect(scene.children).toHaveLength(1);
  });
});
