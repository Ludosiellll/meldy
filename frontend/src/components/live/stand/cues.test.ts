import { describe, expect, it } from 'vitest';
import type { HostSound } from '../host/sound';
import { CuePlayer, type CueContext, type SceneCue } from './cues';

/** The sounds asked for, as «name arg». */
function player() {
  const heard: string[] = [];
  let now = 0;
  const sound = new Proxy({}, { get: (_t, name: string) => (...args: unknown[]) => void heard.push([name, ...args].join(' ')) }) as HostSound;
  const cues = new CuePlayer(sound, () => now);
  return {
    hear(cue: SceneCue, c: Partial<CueContext> = {}, n = 0, ms = 1000) {
      heard.length = 0;
      now += ms;
      cues.play(cue, n, { kind: 'stand', battle: false, boss: 'clock', right: 7, ...c });
      return heard.slice();
    },
  };
}

describe('the run round’s sounds', () => {
  it('a full game: the boss’s own alarm, the jump, the drop, a cheer as big as the number of the right ones', () => {
    const p = player();
    expect(p.hear('warn')).toEqual(['hurry true', 'alarm']);
    expect(p.hear('warn', { boss: 'skeleton' })).toEqual(['hurry true', 'roar']);
    expect(p.hear('zero')).toEqual(['stomp']);
    expect(p.hear('blow')).toEqual(['collapse']);
    expect(p.hear('cheer')).toEqual(['cheer 7']);
    expect(p.hear('rise')).toEqual(['rise']);
    expect(p.hear('back')).toEqual(['restore']);
  });

  it('a battle: the drum until the jump, a thud with the blow, the ice', () => {
    const p = player();
    const c = { battle: true, boss: 'skeleton' } as const;
    expect(p.hear('warn', c)).toEqual(['hurry true', 'roll true']);
    expect(p.hear('zero', c)).toEqual(['roll false', 'stomp']);
    expect(p.hear('blow', c)).toEqual(['collapse', 'hit']);
    expect(p.hear('cheer', c)).toEqual(['cheer']);
    expect(p.hear('freeze', c)).toEqual(['freeze']);
    expect(p.hear('thaw', c)).toEqual(['shatter']);
  });

  it('a chase: the roar off the stage, every catch heard', () => {
    const p = player();
    expect(p.hear('roar', { kind: 'chase' })).toEqual(['roar']);
    expect(p.hear('hit', { kind: 'chase' })).toEqual(['slam']);
    expect(p.hear('hit', { kind: 'chase' }, 0, 1)).toEqual(['slam']);
  });
});

describe('the new rounds’ sounds', () => {
  it('zero locks the course and holds the drum until the key', () => {
    const p = player();
    expect(p.hear('zero', { kind: 'track' })).toEqual(['slam', 'roll true 900']);
    expect(p.hear('blow', { kind: 'track' })).toEqual(['collapse', 'reveal']);
    expect(p.hear('blow', { kind: 'snow' })).toEqual(['boom', 'reveal']);
  });

  it('what a whole class does at once is thinned out: 3 hits and 6 throws a second at most', () => {
    const p = player();
    const heard = (cue: SceneCue, kind: 'track' | 'snow') => Array.from({ length: 50 }, (_, i) => p.hear(cue, { kind }, i, 20)).filter((s) => s.length > 0).length;
    expect(heard('hit', 'track')).toBeLessThanOrEqual(3);
    p.hear('tick');
    expect(heard('throw', 'snow')).toBeLessThanOrEqual(7);
  });

  it('the first volley of a round is announced, a landing has its own note', () => {
    const p = player();
    expect(p.hear('lob', { kind: 'snow' }, 0)).toEqual(['growl', 'whoosh 2']);
    expect(p.hear('lob', { kind: 'snow' }, 1)).toEqual(['whoosh 2']);
    expect(p.hear('land', { kind: 'track' }, 3)).toEqual(['land 3']);
  });

  it('a moment a round does not sound is silence', () => {
    expect(player().hear('tip', { kind: 'snow' })).toEqual([]);
  });
});
