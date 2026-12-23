/**
 * The places a movement round can be played in, and whether this page shows more than the arena (docs/live/MOVE.md §9).
 * The page says it in the socket's hello; the room never sends a class to a place its screens cannot draw.
 */
import type { MoveKind } from './protocol';

export type WorldId = 'arena' | 'track' | 'snow';

/**
 * The release’s word: 0 — the arena only, 1 — the track and the snow too. The order of the switches: this one, then the
 * migration 20261223090000, then ROUND_KIND_PICK (lib/live/types.ts), then NEW_GAMES_READY (the page «Игры» and the landing).
 */
export const WORLDS = 1;

let version: number = WORLDS;

/** Tests and local games play the new places before the release: call it before the client connects. */
export function setWorlds(v: number): void {
  version = v;
}

/** What this page's sockets say in their hello. */
export function worlds(): number {
  return version;
}

const WORLD_OF: Record<MoveKind, WorldId> = { stand: 'arena', chase: 'arena', track: 'track', snow: 'snow' };

/** The place a kind is played in. */
export function worldOf(kind: MoveKind): WorldId {
  return WORLD_OF[kind];
}
