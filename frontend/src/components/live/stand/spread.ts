/**
 * Room between characters that stand on one spot (lib/live/three/separate.ts), for every kind of round: a zone everybody
 * runs to would end as a heap. Drawing only, and nobody is ever drawn in another zone than the one he is counted in.
 * Whoever stands is moved a little aside; whoever runs, flies or falls is where the room has him.
 */
import { Separation, type Rect } from '../../../lib/live/three';
import type { GameMap } from '../../../lib/live/move';
import { PROJECTOR_WALK, THROWN, type Walk } from './actors';
import type { ActorDraw } from './rounds/types';

/** The part of a map its solid edges leave free: where a round without zones is played (the yard). */
function openGround({ w, h, rects }: Pick<GameMap, 'w' | 'h' | 'rects'>): Rect {
  let [x0, y0, x1, y1] = [0, 0, w, h];
  for (const r of rects) {
    const right = r.x + r.w;
    const low = r.y + r.h;
    if (r.x <= 0 && right >= w) {
      if (r.y <= 0) y0 = Math.max(y0, low);
      else if (low >= h) y1 = Math.min(y1, r.y);
    } else if (r.x <= 0 && low >= h) x0 = Math.max(x0, right);
    else if (right >= w && low >= h) x1 = Math.min(x1, r.x);
  }
  return [x0, y0, x1 - x0, y1 - y0];
}

/** A character as the spread needs it. */
export interface Stander extends Walk {
  id: number;
  zone: number;
  hitAt: number;
}

export class Spread {
  private readonly sep = new Separation();
  private zones: readonly Rect[] = [];
  /** The map has answers on its floor: a character belongs to its own one. */
  private zoned = false;

  /** The room's map of this round. */
  setMap(map: Pick<GameMap, 'w' | 'h' | 'rects' | 'zones'>): void {
    const zones = map.zones.flatMap(({ rect }): Rect[] => (rect ? [[rect.x, rect.y, rect.w, rect.h]] : []));
    this.zoned = zones.length > 0;
    this.zones = this.zoned ? zones : [openGround(map)];
  }

  begin(): void {
    this.sep.begin();
  }

  /** A character as this frame draws it. `held`: it stands and the others make room for it (the phone's own). */
  add(a: Stander, out: Readonly<ActorDraw>, at: number, held = false): void {
    const still = a.speed < PROJECTOR_WALK.run && !a.running && !out.hidden && !(a.hitAt >= 0 && at - a.hitAt < THROWN.over);
    this.sep.add(a.id, out.x, out.y, this.zoned ? a.zone : 0, !still ? 'moves' : held ? 'held' : 'stands');
  }

  /** Works the pushes out and lets them come and go. */
  solve(dt: number): void {
    this.sep.solve(dt, this.zones);
  }

  dx(id: number): number {
    return this.sep.dx(id);
  }

  dy(id: number): number {
    return this.sep.dy(id);
  }
}
