/** The new mini-games' switches go on in one order (move/worlds.ts): nothing promises a game the class would not get. */
import { expect, it } from 'vitest';
import { NEW_GAMES_READY } from '../../components/games/copyGames';
import { WORLDS } from './move/worlds';
import { ROUND_KIND_PICK } from './types';

it('the setup offers a choice only of games the page can draw', () => {
  expect(!ROUND_KIND_PICK || WORLDS > 0).toBe(true);
});

it('the page «Игры» and the landing tell of the new games only when they can be chosen', () => {
  expect(!NEW_GAMES_READY || (ROUND_KIND_PICK && WORLDS > 0)).toBe(true);
});
