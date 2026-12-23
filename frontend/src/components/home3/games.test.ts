import { describe, expect, it } from 'vitest';
import { GAMES_SECTION } from './copy3';
import { NEW_GAMES_READY, landingGames } from './games';
import { LANDING_STAND, LANDING_STAND_PHONE } from '../../lib/footage';

describe('the landing’s games as data', () => {
  it('are five, in the order of the row; without the two new ones, three', () => {
    expect(NEW_GAMES_READY).toBe(true);
    expect(landingGames().map(({ name }) => name)).toEqual(['Встань на ответ', 'Убеги от Дедлайна', 'Битва с монстром', 'Полоса препятствий', 'Снежки']);
    expect(landingGames(false).map(({ id }) => id)).toEqual(['stand', 'chase', 'battle']);
  });

  it('never show a game without its two recordings, even with the switch on', () => {
    for (const game of landingGames(true)) {
      expect(game.wall.parts.length, game.id).toBeGreaterThan(0);
      expect(game.phone.parts.length, game.id).toBeGreaterThan(0);
    }
  });

  it('the heading counts them', () => {
    expect(GAMES_SECTION.title(3)).toBe('Три игры для класса');
    expect(GAMES_SECTION.title(5)).toBe('Пять игр для класса');
    expect(GAMES_SECTION.title(4)).toBe('Четыре игры для класса');
  });

  it('say a rule in one or two short sentences and what the recording shows; the field has the recording’s four colours', () => {
    for (const game of landingGames()) {
      expect(game.rule.length, game.rule).toBeLessThanOrEqual(70);
      expect(game.rule.split(/(?<=\.)\s+/).length, game.rule).toBeLessThanOrEqual(2);
      expect(game.alt).toContain(`«${game.name}»`);
      expect(game.edge).toHaveLength(4);
      for (const colour of game.edge) expect(colour).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(landingGames()[0]).toMatchObject({ wall: LANDING_STAND, phone: LANDING_STAND_PHONE });
  });
});
