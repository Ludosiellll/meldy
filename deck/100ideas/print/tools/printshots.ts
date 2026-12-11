// Stills of the game's 3D characters for print. Not part of the app: copy this file to
// frontend/src/lib/live/three/dev/printshots.ts and print-shots.html to frontend/scripts/, run shoot.mjs, then delete both.
import { KitImpl } from '../internal/game3d';
import type { Boss, BossKind, BossPhase, Player } from '../types';
import type { PlayerLook } from '../look';

const Q = new URLSearchParams(location.search);
const size = Number(Q.get('size') ?? 2000);
const W = Number(Q.get('w') ?? size);
const H = Number(Q.get('h') ?? size);
const canvas = document.getElementById('c') as HTMLCanvasElement;
const stage = document.getElementById('stage') as HTMLElement;
canvas.width = W;
canvas.height = H;
stage.style.width = `${W}px`;
stage.style.height = `${H}px`;

type Actor =
  | { type: 'boss'; boss: BossKind; phase?: BossPhase; x?: number; y?: number; facing?: number; height?: number; gait?: number; strike?: boolean }
  | { type: 'player'; look: PlayerLook; pose?: string; x?: number; y?: number; facing?: number };
interface Spec {
  actors: Actor[];
  /** The game's own floor under the actors: mode A's map with the zone signs. */
  arena?: { labels?: Record<string, string> };
  frames?: number;
  cam: { eye: { x: number; y: number; z: number }; target: { x: number; y: number; z: number }; fov: number };
}

(async () => {
  try {
    const kit = (await KitImpl.load({ boss: 'skeleton' })) as KitImpl;
    // ?opaque keeps the game's own background (a scene with the arena); without it the picture is cut out
    const view = kit.mount(canvas, { transparent: !Q.has('opaque'), preserveDrawingBuffer: true, quality: 0, maxPixelRatio: 1 });
    let floor = false;
    kit.blobs.enabled = false;
    kit.tags.enabled = false;
    let live: (Boss | Player)[] = [];
    (window as any).__shot = async (spec: Spec) => {
      for (const a of live) a.dispose();
      live = [];
      if (spec.arena && !floor) {
        floor = true;
        const map = {
          w: 1600,
          h: 900,
          zones: [
            { id: 'A', rect: [100, 100, 600, 300] },
            { id: 'B', rect: [900, 100, 600, 300] },
            { id: 'C', rect: [100, 500, 600, 300] },
            { id: 'D', rect: [900, 500, 600, 300] },
          ],
          solids: [],
          spawns: [[800, 450]],
        } as never;
        kit.createArena(map).setZoneLabels(spec.arena.labels ?? {});
        kit.blobs.enabled = true;
      }
      for (const a of spec.actors) {
        if (a.type === 'boss') {
          // disposing a skeleton frees its model, so it is loaded again each time
          if (a.boss === 'skeleton') await kit.loadBoss('skeleton');
          const b = kit.createBoss(a.boss, a.height ? { height: a.height } : undefined);
          b.setPosition(a.x ?? 0, a.y ?? 0);
          b.setFacing(a.facing ?? 0);
          if (a.phase) b.setPhase(a.phase);
          if (a.gait !== undefined) b.setGait(a.gait);
          if (a.strike) b.strike(true);
          live.push(b);
        } else {
          const p = kit.createPlayer(a.look, '');
          p.setPosition(a.x ?? 0, a.y ?? 0, 0);
          p.setFacing(a.facing ?? 0, true);
          if (a.pose) p.setPose(a.pose as never);
          live.push(p);
        }
      }
      view.setCamera(spec.cam);
      const n = spec.frames ?? 40;
      for (let i = 0; i < n; i++) kit.update(1 / 60);
      (view as unknown as { renderOnce(): void }).renderOnce();
      return canvas.toDataURL('image/png');
    };
    (window as any).__ready = true;
  } catch (e) {
    console.error(e);
    (window as any).__error = String((e as Error)?.stack ?? e);
  }
})();
