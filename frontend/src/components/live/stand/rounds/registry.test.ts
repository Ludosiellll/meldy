import { describe, expect, it } from 'vitest';
import { STAND_LETTERS } from '../../../../lib/live/move';
import { ROUNDS, kindsOf, nameOfGame, roundOf } from './registry';

describe('the kind of a round', () => {
  it('is the room’s own word; a room from before the kinds says only whether «Дедлайн» hunts', () => {
    expect(roundOf({ kind: 'snow' }).id).toBe('snow');
    expect(roundOf({ kind: 'track', chase: true }).id).toBe('track');
    expect(roundOf({ chase: true }).id).toBe('chase');
    expect(roundOf({ chase: false }).id).toBe('stand');
    expect(roundOf(null).id).toBe('stand');
  });

  it('the kinds a game says, or today’s', () => {
    expect(kindsOf({})).toEqual(['stand', 'chase']);
    expect(kindsOf({ kinds: ['stand', 'track'] })).toEqual(['stand', 'track']);
  });

  it('every kind is under its own id, with words for every place they are said', () => {
    for (const [id, kind] of Object.entries(ROUNDS)) {
      expect(kind.id).toBe(id);
      const { name, board, first, keys, missed, nobody } = kind.words;
      for (const text of [name, board, first, keys, missed, nobody]) expect(text.length, id).toBeGreaterThan(5);
      expect(kind.words.here(null, STAND_LETTERS)).not.toContain('?');
      expect(kind.words.here(1, STAND_LETTERS)).toMatch(/ Б$/);
    }
  });

  it('counts the right ones in the round’s own verb', () => {
    const line = (id: keyof typeof ROUNDS) => Object.values(ROUNDS[id].words.counted(14, 24)).join('');
    expect(line('stand')).toBe('Устояли 14 из 24');
    expect(line('snow')).toBe('Верно 14 из 24');
  });

  it('a full game has the name of its one kind, or of the set', () => {
    expect(nameOfGame({ kinds: ['snow'] })).toBe('Снежки');
    expect(nameOfGame({ kinds: ['stand', 'track', 'snow', 'chase'] })).toBe('Мини-игры');
    expect(nameOfGame({ kinds: ['stand', 'chase'] })).toBe('Встань на ответ');
    expect(nameOfGame(null)).toBe('Встань на ответ');
  });
});

it('every kind’s files are here', async () => {
  for (const kind of Object.values(ROUNDS)) await expect(kind.load(), kind.id).resolves.toHaveProperty('scene');
});
