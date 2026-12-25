/**
 * What frontend/scripts/game_assets.py and game_props.py wrote: every file a manifest leads to is there, under a name
 * nginx caches for a year, and the models are what the kit counts on and as light as agreed.
 */
import { describe, expect, it } from 'vitest';
import { HATS } from '../rules';
import { ANIMS_FILE, BODY_FILES, BODY_FIT, JOINTS, SKELETON_FILE, UPPER } from './crew.gen';
import { BODY_OPTIONS } from './look';
import { BOSS_POSES, bossPoseUrl, HERO_HATS, HERO_POSES, heroPoseUrl, iceUrl } from './poses';
import { PROP_FILES, PROPS, type PropInfo } from './props.gen';

/** Node's own fs in the test runner (the app's types know no Node). */
interface NodeFs {
  readFileSync(path: string, encoding: 'utf8'): string;
  statSync(path: string): { size: number };
}
const NODE_FS: string = 'node:fs';
const fs = (await import(/* @vite-ignore */ NODE_FS)) as NodeFs;
const HERE = decodeURIComponent(import.meta.url.replace(/^file:\/\//, ''));
const DIR = `${HERE.slice(0, HERE.lastIndexOf('/src/'))}/public/game/`;

interface Gltf {
  nodes: { name: string; mesh?: number }[];
  meshes?: { name: string; primitives: { attributes: Record<string, number>; indices: number }[] }[];
  accessors: { count: number }[];
  animations?: { name: string }[];
  buffers: { uri: string; byteLength: number }[];
  images?: { uri: string }[];
}
const read = (file: string) => JSON.parse(fs.readFileSync(DIR + file, 'utf8')) as Gltf;
const files = (file: string, g: Gltf) => [file, ...g.buffers.map((b) => b.uri), ...(g.images ?? []).map((i) => i.uri)];
const triangles = (g: Gltf, mesh: string) =>
  g.meshes!.find((m) => m.name === mesh)!.primitives.reduce((n, p) => n + g.accessors[p.indices].count / 3, 0);

describe('the files of the movement games', () => {
  it('are all there, small enough for the Space, under names nginx caches', () => {
    for (const file of [...Object.values(BODY_FILES), ANIMS_FILE, SKELETON_FILE, ...Object.values(PROP_FILES)]) {
      const g = read(file);
      for (const b of g.buffers) expect(fs.statSync(DIR + b.uri).size, b.uri).toBe(b.byteLength);
      for (const name of files(file, g)) {
        expect(name).toMatch(/^[a-z_-]+-[0-9a-f]{10}\.(gltf|bin|png)$/);
        expect(fs.statSync(DIR + name).size, name).toBeLessThanOrEqual(96 * 1024);
      }
    }
  });

  it('have a light picture of every hero and boss in every pose, under names nginx caches', () => {
    expect(HERO_HATS).toEqual(HATS);
    const urls = [
      ...BODY_OPTIONS.flatMap((b) => HERO_HATS.flatMap((h) => HERO_POSES.map((p) => heroPoseUrl(b.id, h, p)))),
      ...(['clock', 'skeleton'] as const).flatMap((k) => BOSS_POSES.map((p) => bossPoseUrl(k, p))),
      iceUrl(),
    ];
    for (const url of urls) {
      expect(url).toMatch(/^\/game\/thumbs\/[0-9a-f]{10}\/[a-z_-]+\.webp$/);
      expect(fs.statSync(DIR + url.slice('/game/'.length)).size, url).toBeLessThanOrEqual(14 * 1024);
    }
  });

  it('hold every body with its outline, light enough for forty players', () => {
    for (const [id, file] of Object.entries(BODY_FILES)) {
      const g = read(file);
      expect(g.nodes.map((n) => n.name)).toEqual(['body', 'outline']);
      expect(triangles(g, 'body'), id).toBeLessThanOrEqual(2010);
      expect(triangles(g, 'outline'), id).toBeLessThanOrEqual(1620);
      expect(BODY_FIT).toHaveProperty(id);
    }
    expect(read(BODY_FILES.rogue).images).toEqual(read(BODY_FILES.hooded).images);
  });

  it('hold the clips and the bones by the names the kit asks for', () => {
    const anims = read(ANIMS_FILE);
    expect(anims.animations!.map((a) => a.name).sort()).toEqual([
      'Cheer', 'Death_A', 'Hit_A', 'Hit_B', 'Idle', 'Interact', 'Jump_Full_Short', 'Jump_Idle', 'Jump_Land', 'Lie_StandUp',
      'Running_A', 'Running_B', 'Running_C', 'Taunt', 'Throw', 'Unarmed_Idle',
    ]);
    for (const file of [ANIMS_FILE, SKELETON_FILE]) {
      const names = read(file).nodes.map((n) => n.name);
      for (const joint of JOINTS) expect(names, file).toContain(joint);
    }
    expect(JOINTS.slice(...UPPER)).toEqual(JOINTS.filter((j) => /^(spine|chest|upperarm|lowerarm|wrist|hand|head)/.test(j)));
  });

  it('hold every prop under its own name, within the weight of its world', () => {
    for (const [set, limit] of [['track', 220], ['snow', 250]] as const) {
      const g = read(PROP_FILES[set]);
      const rows = Object.entries<PropInfo>(PROPS).filter(([, p]) => p.set === set);
      expect(g.nodes.map((n) => n.name)).toEqual(rows.map(([id]) => id));
      for (const [id, info] of rows) {
        expect(triangles(g, id), id).toBe(info.tris);
        const { attributes } = g.meshes!.find((m) => m.name === id)!.primitives[0];
        expect(Object.keys(attributes).sort()).toEqual(['NORMAL', 'POSITION', 'TEXCOORD_0', '_SMOOTH', '_TINT']);
      }
      expect(files(PROP_FILES[set], g).reduce((n, name) => n + fs.statSync(DIR + name).size, 0)).toBeLessThanOrEqual(limit * 1024);
    }
  });
});
