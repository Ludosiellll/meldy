import { describe, expect, it } from 'vitest';
import { STAND_LETTERS, type StandHello } from '../../../../lib/live/move';
import { ROUNDS, kindsOf, roundOf, worldOf } from './registry';

describe('the kind of a round', () => {
  it('is the room’s own word; a room from before the kinds says only whether «Дедлайн» hunts', () => {
    expect(roundOf({ kind: 'snow' }).id).toBe('snow');
    expect(roundOf({ kind: 'track', chase: true }).id).toBe('track');
    expect(roundOf({ chase: true }).id).toBe('chase');
    expect(roundOf({ chase: false }).id).toBe('stand');
    expect(roundOf(null).id).toBe('stand');
  });

  it('an unknown word (a newer room) falls back to the flag, not to nothing', () => {
    expect(roundOf({ kind: 'relay', chase: true }).id).toBe('chase');
    expect(roundOf({ kind: 'toString' }).id).toBe('stand');
  });

  it('the kinds and the world a game says, or today’s', () => {
    const hello = { t: 'stand', k: 'hello' } as unknown as StandHello;
    expect(kindsOf(hello)).toEqual(['stand', 'chase']);
    expect(kindsOf({ ...hello, kinds: ['stand', 'track', 'relay'] })).toEqual(['stand', 'track']);
    expect(worldOf({ map: {} })).toBe('arena');
    expect(worldOf({ map: {}, world: 'snow' })).toBe('snow');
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
});

it('the run round’s files are here; a round not drawn yet rejects, so its board plays alone', async () => {
  await expect(ROUNDS.stand.load()).resolves.toMatchObject({ flat: null });
  await expect(ROUNDS.chase.load()).resolves.toMatchObject({ flat: null });
  await expect(ROUNDS.track.load()).rejects.toThrow('no picture');
  await expect(ROUNDS.snow.load()).rejects.toThrow('no picture');
});
