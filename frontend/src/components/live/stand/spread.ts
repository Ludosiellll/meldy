/**
 * Room between characters that stand on one spot (lib/live/three/separate.ts), for every kind of round: a zone everybody
 * runs to would end as a heap. Drawing only, and nobody is ever drawn in another zone than the one he is counted in.
 * Whoever stands is moved a little aside; whoever runs, flies or falls is where the room has him.
 */
import { Separation, type Rect } from '../../../lib/live/three';
import { roundKind, type GameMap, type StandState } from '../../../lib/live/move';
import { PROJECTOR_WALK, THROWN, type Walk } from './actors';
import type { ActorDraw } from './rounds/types';

/**
 * Whether this moment gives the crowd its wide spread (ROOMY). Where nobody is aimed at from outside, always; where the
 * boss catches or throws at people, only from zero on: until then they are drawn where he strikes.
 */
export function isRoomy(st: StandState | null, t: number | null): boolean {
  if (!st) return false;
  const kind = roundKind(st);
  return kind === 'stand' || kind === 'track' || (st.closes !== null && t !== null && t >= st.closes);
}

/** The ground a map's crowd belongs to: its answers' zones, or the open yard as one. */
export function groundOf(map: Pick<GameMap, 'w' | 'h' | 'rects' | 'zones'>): { zoned: boolean; zones: readonly Rect[] } {
  const zones = map.zones.flatMap(({ rect }): Rect[] => (rect ? [[rect.x, rect.y, rect.w, rect.h]] : []));
  return zones.length > 0 ? { zoned: true, zones } : { zoned: false, zones: [openGround(map)] };
}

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
    Object.assign(this, groundOf(map));
  }

  begin(): void {
    this.sep.begin();
  }

  /** A character as this frame draws it. */
  add(a: Stander, out: Readonly<ActorDraw>, at: number): void {
    const still = a.speed < PROJECTOR_WALK.run && !a.running && !out.hidden && !(a.hitAt >= 0 && at - a.hitAt < THROWN.over);
    this.sep.add(a.id, out.x, out.y, this.zoned ? a.zone : 0, !still ? 'moves' : out.rooted ? 'held' : 'stands');
  }

  /** Works the pushes out and lets them come and go. */
  solve(dt: number, roomy = false): void {
    this.sep.solve(dt, this.zones, roomy);
  }

  dx(id: number): number {
    return this.sep.dx(id);
  }

  dy(id: number): number {
    return this.sep.dy(id);
  }

  pace(id: number): number {
    return this.sep.pace(id);
  }
}
