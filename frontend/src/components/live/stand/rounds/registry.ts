/**
 * The kinds of movement round, by id. A `Record`: a kind left out is a type error, not a round drawn as another one.
 * Data and lazy imports only, so the setup page and the phone's card can read it without the 3D.
 */
import type { StandHello, StandState } from '../../../../lib/live/move';
import type { WorldId } from './kit';
import type { RoundId, RoundKind } from './types';
import { WORDS } from './words';

export const ROUNDS: Record<RoundId, RoundKind> = {
  stand: {
    id: 'stand',
    world: 'arena',
    words: WORDS.stand,
    control: 'stick',
    hitsAfterMs: 500,
    load: () => import('./run').then((m) => m.stand),
  },
  chase: {
    id: 'chase',
    world: 'arena',
    words: WORDS.chase,
    control: 'stick',
    hitsAfterMs: 500,
    load: () => import('./run').then((m) => m.chase),
  },
  track: {
    id: 'track',
    world: 'track',
    words: WORDS.track,
    control: 'stick',
    hitsAfterMs: 1200,
    load: () => import('./track').then((m) => m.load()),
  },
  snow: {
    id: 'snow',
    world: 'snow',
    words: WORDS.snow,
    control: 'throw',
    hitsAfterMs: 550,
    load: () => import('./snow').then((m) => m.load()),
  },
};

const isRound = (id: unknown): id is RoundId => typeof id === 'string' && Object.prototype.hasOwnProperty.call(ROUNDS, id);

/** The kind of the round the room plays: its own word, else (a room from before the kinds) the chase's flag. */
export function roundOf(state: (Pick<StandState, 'chase'> & { kind?: string }) | null | undefined): RoundKind {
  if (isRound(state?.kind)) return ROUNDS[state.kind];
  return state?.chase ? ROUNDS.chase : ROUNDS.stand;
}

/** The kinds this game will play (the room's hello): what a screen loads in the lobby. */
export function kindsOf(hello: StandHello & { kinds?: readonly string[] }): RoundId[] {
  const kinds = (hello.kinds ?? []).filter(isRound);
  return kinds.length > 0 ? kinds : ['stand', 'chase'];
}

/** The world of the map in a welcome or a `map` event. */
export function worldOf(m: { map: unknown; world?: string }): WorldId {
  return m.world === 'track' || m.world === 'snow' ? m.world : 'arena';
}
