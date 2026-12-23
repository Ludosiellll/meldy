/** The preview's scenes of the worlds and their props (preview.ts: ?scene=props, track, snow): made-up rounds. */
import * as THREE from 'three';
import type { KitImpl } from '../internal/game3d';
import { toon } from '../internal/materials';
import { ZONE_COLOURS } from '../constants';
import { PROPS } from '../props.gen';
import type { BurstKind, Player, PropId, View } from '../types';
import type { TrackCourse } from '../worlds/track';

const LETTERS = ['А', 'Б', 'В', 'Г', 'Д', 'Е'];
/** A frame of a scene: moves things to where they are at `now`. */
export type Script = (dt: number, now: number) => void;

/** Every prop in rows with its outline, and the four bursts in turn at the front. */
export async function propsSheet(kit: KitImpl, view: View): Promise<Script> {
  await Promise.all([kit.loadProps('track'), kit.loadProps('snow')]);
  kit.setLight('day');
  const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 64).rotateX(-Math.PI / 2), toon('#8fb7a0', kit.ramp));
  floor.position.set(20, -0.01, 10);
  kit.scene.add(floor);
  const ids = Object.keys(PROPS) as PropId[];
  const spots = ids.map((id, i) => ({ id, x: 150 + (i % 7) * 330, y: 100 + Math.floor(i / 7) * 330 }));
  const batches = spots.map(({ id }) => kit.createProps(id, 1, { outline: true, shadow: PROPS[id].size[0] / 2 }));
  view.setCamera({ eye: { x: 1140, y: 2650, z: 1500 }, target: { x: 1140, y: 640, z: 0 }, fov: 34 });
  const kinds: BurstKind[] = ['dust', 'snow', 'chips', 'paper'];
  let next = 0.5;
  let k = 0;
  return (_dt, now) => {
    spots.forEach((s, i) => {
      batches[i].set(0, { x: s.x, y: s.y, z: s.id === 'ball' ? 78 : s.id === 'snowball' ? 15 : 0, turn: now * 0.6, tint: i % 2 ? undefined : ZONE_COLOURS[i % 6] });
      batches[i].commit();
    });
    if (now < next) return;
    kinds.forEach((kind, i) => kit.burst(kind, { x: 480 + i * 440, y: 1480, z: 10 }, kind === 'paper' ? 60 : 14, { tint: kind === 'paper' && k % 2 ? ZONE_COLOURS[0] : undefined }));
    k++;
    next += 1.5;
  };
}

/** A class standing about in a world. */
function crowd(kit: KitImpl, count: number, at: (i: number) => { x: number; y: number }): Player[] {
  const looks = ['square', 'drop', 'round', 'bean', 'cloud'] as const;
  const colours = ['blue', 'yellow', 'pink', 'green', 'orange', 'violet', 'teal'] as const;
  const hats = ['none', 'party', 'phones', 'crown', 'grad', 'flower'] as const;
  return Array.from({ length: count }, (_, i) => {
    const p = kit.createPlayer({ body: looks[i % 5], colour: colours[i % 7], hat: hats[i % 6] }, '');
    const { x, y } = at(i);
    p.setPosition(x, y, 0);
    p.setFacing(Math.PI, true);
    return p;
  });
}

/** The course of `n` gates as the room sends it (15 s). */
function course(n: number): TrackCourse {
  const bay = 1160 / n;
  return {
    map: { w: 1200, h: 1900, zones: LETTERS.slice(0, n).map((id, i) => ({ id, rect: [20 + bay * i + 6, 240, bay - 12, 380] })) },
    bars: [[200, 930], [600, 930], [1000, 930]],
  };
}

export async function trackScene(kit: KitImpl, view: View, n: number, count: number): Promise<Script> {
  const world = await kit.createWorld('track');
  world.lay(course(n), LETTERS, ZONE_COLOURS);
  kit.setWorld('track');
  const boss = kit.createBoss('clock', { height: 4.6 });
  boss.setPhase('warn');
  const players = crowd(kit, count, (i) => ({ x: 90 + (i % 12) * 92, y: 700 + Math.floor(i / 12) * 130 }));
  players.forEach((p) => p.setPose('run'));
  view.setCamera({ eye: { x: 600, y: 2150, z: 940 }, target: { x: 600, y: 620, z: 60 }, fov: 38 });
  let blown = false;
  return (_dt, now) => {
    const fold = Math.min(1, Math.max(0, (now - 3) / 0.3));
    for (let i = 0; i < 3; i++) world.bar(i, now * (i % 2 ? -1.1 : 1.1) + i, fold);
    for (let i = 0; i < 4; i++) world.ball(i, 150 + i * 300, 820 + ((now * 180 + i * 230) % 1000), 0, (now * 180) / 78, 0);
    world.rope(Math.min(1, now / 0.18));
    // the blow at 4 s: every pen but the second one springs up
    const at = now - 4;
    for (let i = 0; i < n; i++) {
      const wrong = i !== 1;
      world.plate(i, wrong && at > 0 ? 1.05 * Math.min(1, at / 0.14) : 0, at < 0 && at > -0.75 ? 1 : 0);
      world.letter(i, !wrong && at > 0 && at < 0.3 ? 1 + 0.3 * Math.sin((Math.PI * at) / 0.3) : 1);
    }
    if (at >= 0 && !blown) {
      blown = true;
      kit.burst('paper', { x: 460, y: 420, z: 60 }, 150, { tint: ZONE_COLOURS[1], up: 480, speed: 220 });
      kit.burst('dust', { x: 160, y: 600, z: 10 }, 10);
    }
  };
}

export async function snowScene(kit: KitImpl, view: View, n: number, count: number): Promise<Script> {
  const world = await kit.createWorld('snow');
  world.lay(n, LETTERS, ZONE_COLOURS);
  kit.setWorld('snow');
  const boss = kit.createBoss('clock', { height: 4.6 });
  const players = crowd(kit, count, (i) => ({ x: 90 + (i % 12) * 128, y: 590 + Math.floor(i / 12) * 110 }));
  void players;
  view.setCamera({ ...world.camera });
  const gap = Math.min(300, 1200 / n);
  return (_dt, now) => {
    const at = now - 4;
    const xs = Array.from({ length: n }, (_, i) => 800 + (n > 3 ? 75 : 150) * Math.sin((2 * Math.PI * Math.min(now, 4)) / 7) + (i - (n - 1) / 2) * gap);
    const tilts = xs.map((_, i) => (i !== 1 && at > 0 ? 0.49 * Math.min(1, at / 0.25) : 0));
    world.train(xs, tilts, xs.map((_, i) => 0.05 * Math.sin(now * 9 + i)));
    for (let i = 0; i < n; i++) world.load(i, Math.min(1, (now / 4) * (0.4 + i * 0.25)));
    for (let i = 0; i < 12; i++) {
      const u = (now * 1.1 + i / 12) % 1;
      world.ball(i, 120 + i * 120, 560 - u * 720, 60 + 175 * 4 * u * (1 - u), 1);
    }
    world.ring(0, 500, 660, (now / 1.4) % 1);
    world.ring(1, 1100, 720, (now / 1.4 + 0.5) % 1);
    for (let i = 0; i < 5; i++) world.heap(i, 220 + i * 260, 780, Math.min(1, Math.max(0, (now - 1 - i * 0.2) / 0.3)));
    boss.setBody({ scale: at > 1.1 ? 0 : 1 });
    world.snowman(at > 1.1 ? Math.min(1, (at - 1.1) / 0.3) : 0, at > 2.7 ? at - 2.7 : 0);
  };
}
