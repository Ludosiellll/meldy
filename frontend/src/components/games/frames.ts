/**
 * The real frame of each game on «Игры»: 800 × 450 webp taken from a recorded game, under 100 KB. The battle and the
 * chase are drawn until theirs are recorded; NEW_GAMES_READY goes on only with all five (copyGames.test.tsx).
 */
import run from '../home3/game/run.webp';
import type { GameId } from './copyGames';

export const GAME_FRAMES: Partial<Record<GameId, string>> = { stand: run };
