/** The game's own clips, read from disk for the tests: the numbers that matter are those of the real files. */
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ANIMS_FILE } from '../assets.gen';
import { bakeRig } from './bake';
import { Breath } from './breathe';
import type { Rig } from './rig';

interface NodeFs {
  readFileSync(path: string, encoding: 'utf8' | 'base64'): string;
}
// A specifier TypeScript does not resolve: the project has no Node types, and the tests only run in Node.
const NODE_FS: string = 'node:fs';
const HERE = decodeURIComponent(import.meta.url.replace(/^file:\/\//, ''));
const GAME = `${HERE.slice(0, HERE.lastIndexOf('/src/'))}/public/game/`;

export async function clipsFile(): Promise<GLTF> {
  const { readFileSync } = (await import(/* @vite-ignore */ NODE_FS)) as NodeFs;
  const json = JSON.parse(readFileSync(GAME + ANIMS_FILE, 'utf8')) as { buffers: { uri: string }[] };
  for (const b of json.buffers) b.uri = `data:application/octet-stream;base64,${readFileSync(GAME + b.uri, 'base64')}`;
  return new Promise((done, fail) => new GLTFLoader().parse(JSON.stringify(json), '', done, fail));
}

export async function gameRig(): Promise<Rig> {
  return bakeRig(await clipsFile(), new Breath());
}
