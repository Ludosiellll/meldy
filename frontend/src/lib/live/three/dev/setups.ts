/**
 * Dev only: the pictures of the challenge by a link and of the duel on their setup pages (components/games/scenes/), one
 * moment of each on the battle's floor. scripts/game-kit.mjs setups drives it (?scene=setups).
 */
import type { MoveMap } from '../arenaPlan';
import type { KitImpl } from '../internal/game3d';
import type { CrowdPlayer } from '../internal/crowd';
import type { PlayerLook } from '../look';
import type { Pose } from '../pose';
import { STAGE_BOSS_HEIGHT } from '../constants';
import type { CameraSpec } from '../types';

declare global {
  interface Window {
    __setup?: (name: SetupName, quality: number) => string;
  }
}

export type SetupName = 'challenge-clock' | 'duel';

const SIZE = { w: 528, h: 330 };
const SCALE = 2;
const STEP = 1 / 60;
/** The battle's floor: no zones on it. */
const MAP: MoveMap = { w: 1600, h: 900, solids: [], zones: [], spawns: [[800, 520]] };
const FLOOR = { x: 20, y: 160, tile: 60, cols: 26, rows: 12 };
const STAGE: [number, number, number] = [800, 520, 80];

export async function setups(kit: KitImpl, canvas: HTMLCanvasElement, stage: HTMLElement): Promise<void> {
  canvas.width = SIZE.w * SCALE;
  canvas.height = SIZE.h * SCALE;
  stage.style.width = `${canvas.width}px`;
  stage.style.height = `${canvas.height}px`;
  const view = kit.mount(canvas, { preserveDrawingBuffer: true, quality: 0, maxPixelRatio: 1 });
  view.resize();
  kit.shared.kitOutline.value = 0.0085;
  const out = document.createElement('canvas');
  out.width = SIZE.w;
  out.height = SIZE.h;
  const g = out.getContext('2d') as CanvasRenderingContext2D;
  g.imageSmoothingQuality = 'high';

  const hero = (look: PlayerLook, x: number, y: number, facing: number, clip: Pose): CrowdPlayer => {
    const p = kit.createPlayer(look, '') as CrowdPlayer;
    p.setPosition(x, y, 0);
    p.setFacing(facing, true);
    p.setPose(clip);
    return p;
  };
  const at = (p: CrowdPlayer, t: number) => {
    (p as unknown as { posed: { machine: { t: number } } }).posed.machine.t = t;
  };
  const shoot = (camera: CameraSpec, quality: number) => {
    view.setCamera(camera);
    kit.update(0);
    (view as unknown as { renderOnce(): void }).renderOnce();
    g.drawImage(canvas, 0, 0, SIZE.w, SIZE.h);
    return out.toDataURL('image/webp', quality);
  };

  window.__setup = (name, quality) => {
    const people: CrowdPlayer[] = [];
    const settle = (s: number) => {
      for (let t = 0; t < s; t += STEP) kit.update(STEP);
    };
    if (name === 'challenge-clock') {
      const arena = kit.createArena(MAP, { floor: FLOOR, stage: STAGE });
      const boss = kit.createBoss('clock', { height: STAGE_BOSS_HEIGHT.clock });
      boss.setPosition(800, 520);
      boss.setFacing(-0.25);
      const me = hero({ body: 'bean', colour: 'teal', hat: 'none' }, 655, 655, 0.6, 'cheer');
      people.push(me);
      settle(1);
      boss.setPhase('roar');
      settle(0.3);
      at(me, 0.6);
      const url = shoot({ eye: { x: 735, y: 1160, z: 430 }, target: { x: 748, y: 570, z: 122 }, fov: 30 }, quality);
      people.forEach((p) => p.dispose());
      boss.dispose();
      arena.dispose();
      return url;
    }
    const arena = kit.createArena(MAP, { floor: FLOOR, stage: [800, -4000, 80] });
    const a = hero({ body: 'bean', colour: 'teal', hat: 'none' }, 738, 560, 0.95, 'cheer');
    const b = hero({ body: 'round', colour: 'orange', hat: 'cap' }, 858, 560, -0.7, 'idle');
    b.setIce(true, true);
    people.push(a, b);
    settle(1);
    at(a, 0.6);
    at(b, 0);
    const url = shoot({ eye: { x: 800, y: 950, z: 270 }, target: { x: 800, y: 560, z: 62 }, fov: 25 }, quality);
    people.forEach((p) => p.dispose());
    arena.dispose();
    return url;
  };
  window.__ready = true;
}
