/**
 * The kinds of movement round, by id. A `Record`: a kind left out is a type error, not a round drawn as another one.
 * Data and lazy imports only, so the setup page and the phone's card can read it without the 3D.
 */
import { roundKind, worldOf, type StandHello, type StandState } from '../../../../lib/live/move';
import { ROUND_CARD } from '../../host/copy';
import type { RoundId, RoundKind } from './types';
import { WORDS } from './words';

export const ROUNDS: Record<RoundId, RoundKind> = {
  stand: {
    id: 'stand',
    world: worldOf('stand'),
    words: WORDS.stand,
    control: 'stick',
    hitsAfterMs: 500,
    load: () => import('./run').then((m) => m.stand),
  },
  chase: {
    id: 'chase',
    world: worldOf('chase'),
    words: WORDS.chase,
    control: 'stick',
    hitsAfterMs: 500,
    load: () => import('./run').then((m) => m.chase),
  },
  track: {
    id: 'track',
    world: worldOf('track'),
    words: WORDS.track,
    control: 'stick',
    hitsAfterMs: 1200,
    load: () => import('./track').then((m) => m.track),
  },
  snow: {
    id: 'snow',
    world: worldOf('snow'),
    words: WORDS.snow,
    control: 'throw',
    hitsAfterMs: 550,
    load: () => import('./snow').then((m) => m.snow),
  },
};

/** The kind of the round the room plays; before its first state «Встань на ответ». */
export const roundOf = (state: Pick<StandState, 'kind' | 'chase'> | null | undefined): RoundKind => ROUNDS[state ? roundKind(state) : 'stand'];

/** What a full game is called on the projector: its one game, or «Мини-игры» when several go in turn. */
export function nameOfGame(hello: Pick<StandHello, 'kinds'> | null): string {
  const kinds = hello ? kindsOf(hello) : [];
  if (kinds.length === 1) return WORDS[kinds[0]].name;
  return kinds.includes('track') || kinds.includes('snow') ? ROUND_CARD.mix.name : WORDS.stand.name;
}

/** The kinds this game will play (the room's hello): what a screen loads in the lobby. */
export const kindsOf = (hello: Pick<StandHello, 'kinds'>): readonly RoundId[] => hello.kinds ?? ['stand', 'chase'];
