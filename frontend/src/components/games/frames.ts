/**
 * The real frame of each game on «Игры»: 800 × 450 webp taken from a recorded game, under 100 KB. NEW_GAMES_READY goes on
 * only with all five (copyGames.test.tsx).
 */
import run from '../home3/game/run.webp';
import battle from './frames/battle.webp';
import chase from './frames/chase.webp';
import snow from './frames/snow.webp';
import track from './frames/track.webp';
import type { GameId } from './copyGames';

export const GAME_FRAMES: Partial<Record<GameId, string>> = { battle, stand: run, chase, track, snow };
