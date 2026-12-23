/**
 * The five KayKit bodies turned into data the crowd shader can draw: a geometry in bind space with two bones a vertex, a
 * second one for the outline, and the texture with the clothes marked for the player's colour.
 */
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MODELS, type ModelId } from '../look';
import { bakeRig, jointIndex } from './bake';
import { Breath } from './breathe';
import { legacyBody } from './legacyBodies';
import type { Rig } from './rig';

/** Head top of every body after scaling, metres (1 m = 50 map units): the same height for all, so hats line up. */
export const BODY_HEIGHT = 2.2;

/** Texture cells of the clothes in each body's atlas, glTF uv (v down), as on the style board. */
const CLOTHES_CELLS: Record<ModelId, ReadonlyArray<readonly [number, number, number, number]>> = {
  knight: [[0, 0.25, 0.125, 0.5], [0.375, 0, 0.5, 0.25]],
  mage: [[0, 0.25, 0.375, 0.5]],
  barbarian: [[0, 0.25, 0.25, 0.5]],
  rogue: [[0, 0.25, 0.25, 0.5]],
  hooded: [[0, 0.25, 0.25, 0.5]],
};

/** How a body stands in the game, worked out from its full model. */
export interface BodyFit {
  /** Scale from the model's units to metres. */
  scale: number;
  /** Lift (metres, after scaling) that puts the feet on the floor. */
  lift: number;
  /** Where an accessory sits in bind space: x, y, z and its scale. */
  place: readonly [number, number, number, number];
}

export interface BodyData {
  model: ModelId;
  /** position, normal, uv and `kitBones`: joint a, joint b, weight of a (0…255), 1 on the body's own hat. */
  geometry: THREE.BufferGeometry;
  /** The outline's hull (position, normal, kitBones); the geometry itself where the file has none. */
  outline: THREE.BufferGeometry;
  texture: THREE.Texture;
  fit: BodyFit;
  /** Height of the hips over the feet, metres: what a body turns about in the air. */
  hips: number;
}

export interface BakedBodies {
  bodies: BodyData[];
  rig: Rig;
}

/** The clothes cells repainted: each pixel's brightness against its cell's mean (×1/1.5) in red, alpha 0 marks it. */
function clothesTexture(image: CanvasImageSource, cells: ReadonlyArray<readonly number[]>): THREE.Texture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('no 2d canvas');
  g.drawImage(image, 0, 0, size, size);
  const img = g.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 3; i < d.length; i += 4) d[i] = 255;
  for (const [u0, v0, u1, v1] of cells) {
    const x0 = Math.round(u0 * size);
    const y0 = Math.round(v0 * size);
    const x1 = Math.round(u1 * size);
    const y1 = Math.round(v1 * size);
    let sum = 0;
    let n = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * size + x) * 4;
        sum += 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
        n++;
      }
    }
    const mean = Math.max(1, sum / Math.max(1, n));
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * size + x) * 4;
        const l = (0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]) / mean;
        const k = Math.min(1.35, Math.max(0.55, 0.25 + 0.75 * l));
        const v = Math.round((k / 1.5) * 255);
        d[i] = v;
        d[i + 1] = v;
        d[i + 2] = v;
        d[i + 3] = 0;
      }
    }
  }
  const t = new THREE.DataTexture(img.data, size, size, THREE.RGBAFormat);
  t.flipY = false;
  t.colorSpace = THREE.NoColorSpace;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

/** A geometry of the file with its bones under the shader's name. */
function drawable(mesh: THREE.Mesh): THREE.BufferGeometry {
  const geometry = mesh.geometry;
  geometry.setAttribute('kitBones', geometry.attributes._bones);
  geometry.deleteAttribute('_bones');
  return geometry;
}

/**
 * Builds the crowd's data from the loaded body files (in MODELS order) and the shared clips. In slices: a weak laptop
 * needs a fifth of a second for all of it, and the page must not stand still that long.
 */
export async function buildBodies(files: GLTF[], clips: GLTF, fits?: Readonly<Record<ModelId, BodyFit>>): Promise<BakedBodies> {
  const breath = new Breath();
  const rig = await bakeRig(clips, breath);
  const hips = rig.pivot[jointIndex('hips') * 3 + 1];
  const textures = new Map<string, THREE.Texture>();
  const bodies: BodyData[] = [];
  for (const [i, file] of files.entries()) {
    const model = MODELS[i];
    const body = file.scene.getObjectByName('body') as THREE.Mesh | undefined;
    const outline = file.scene.getObjectByName('outline') as THREE.Mesh | undefined;
    const old = body && fits ? null : legacyBody(file.scene);
    const geometry = old ? old.geometry : drawable(body as THREE.Mesh);
    const fit = old ? old.fit : (fits as Readonly<Record<ModelId, BodyFit>>)[model];
    await breath.take();
    const { map, uri } = pictureOf(file);
    // two bodies wear one picture
    let texture = textures.get(uri);
    if (!texture) {
      texture = clothesTexture(map.image as CanvasImageSource, CLOTHES_CELLS[model]);
      textures.set(uri, texture);
    }
    map.dispose();
    bodies.push({ model, geometry, outline: old || !outline ? geometry : drawable(outline), texture, fit, hips: hips * fit.scale + fit.lift });
    await breath.take();
  }
  return { bodies, rig };
}

/** The body's picture and the file's name for it. */
function pictureOf(file: GLTF): { map: THREE.Texture; uri: string } {
  let map: THREE.Texture | null = null;
  file.scene.traverse((o) => {
    const material = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!map && material?.map?.image) map = material.map;
  });
  if (!map) throw new Error('a body without its texture');
  const images = (file.parser.json as { images?: { uri?: string }[] }).images;
  return { map, uri: images?.[0]?.uri ?? file.scene.uuid };
}
