import type { BossKind, RoundPick } from '../../lib/live/types';
import battleClock from './scenes/battle-clock.webp';
import battleSkeleton from './scenes/battle-skeleton.webp';
import chaseClock from './scenes/chase-clock.webp';
import chaseSkeleton from './scenes/chase-skeleton.webp';
import challengeClock from './scenes/challenge-clock.webp';
import duel from './scenes/duel.webp';
import snowClock from './scenes/snow-clock.webp';
import snowSkeleton from './scenes/snow-skeleton.webp';
import standClock from './scenes/stand-clock.webp';
import standSkeleton from './scenes/stand-skeleton.webp';
import trackClock from './scenes/track-clock.webp';
import trackSkeleton from './scenes/track-skeleton.webp';

export type SceneGame = 'battle' | Exclude<RoundPick, 'mix'>;

/**
 * A close look at each game with either boss, for a small card: frames of the real 3D game drawn without the board and the
 * pupils' names, cut to 528 × 330 round the boss and the class. (The whole projector, for a large card: frames.ts.)
 */
export const SCENES: Record<SceneGame, Record<BossKind, string>> = {
  battle: { clock: battleClock, skeleton: battleSkeleton },
  stand: { clock: standClock, skeleton: standSkeleton },
  chase: { clock: chaseClock, skeleton: chaseSkeleton },
  track: { clock: trackClock, skeleton: trackSkeleton },
  snow: { clock: snowClock, skeleton: snowSkeleton },
};

const ALL: readonly SceneGame[] = ['stand', 'chase', 'track', 'snow'];

/** The picture of the game in the setup's card; «По очереди» (mix) shows the four mini-games together. */
export default function GameScene({ game, boss }: { game: SceneGame | 'mix'; boss: BossKind }) {
  const shown = game === 'mix' ? ALL : [game];
  return (
    <div className="lvs-scene" data-scene={game} aria-hidden="true">
      {shown.map((g) => (
        <img key={g} src={SCENES[g][boss]} alt="" width={528} height={330} decoding="async" />
      ))}
    </div>
  );
}

/** The same for a run by a link and for a duel, which a pupil plays on a phone: a moment of each, drawn by the kit (game-kit.mjs setups). */
export function LinkGameScene({ game }: { game: 'challenge' | 'duel' }) {
  return (
    <div className="lvs-scene" data-scene={game} aria-hidden="true">
      <img src={game === 'duel' ? duel : challengeClock} alt="" width={528} height={330} decoding="async" />
    </div>
  );
}
