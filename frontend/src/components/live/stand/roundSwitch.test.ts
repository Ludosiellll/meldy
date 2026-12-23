/** Which round is on: by the room's state, its world and the files that are here. The rounds are recorders. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StandState } from '../../../lib/live/move';
import { fakeCtx, revealed, state } from './fakeKit';
import { RoundSwitch } from './roundSwitch';
import { ROUNDS } from './rounds/registry';
import type { RoundId, RoundPlay, RoundScene } from './rounds/types';

const log: string[] = [];
let settled = true;
/** Rejects for a kind whose files are missing. */
const files: Partial<Record<RoundId, Promise<RoundPlay>>> = {};

function recorder(id: RoundId, ready?: Promise<unknown>): RoundPlay {
  const scene = (): RoundScene => ({
    ready,
    enter: (st, late) => void log.push(`${id} enter ${st.phase}${late ? ' late' : ''}`),
    change: (what) => void log.push(`${id} ${what}`),
    frame: () => void log.push(`${id} frame`),
    actor: () => false,
    event() {},
    camera: () => null,
    blowAt: () => null,
    settled: () => settled,
    bossBlow: () => false,
    leave: () => void log.push(`${id} leave`),
    dispose: () => void log.push(`${id} disposed`),
  });
  return { scene, flat: null };
}

const kinds: RoundId[] = ['stand', 'chase', 'track', 'snow'];
beforeEach(() => {
  log.length = 0;
  settled = true;
  for (const id of kinds) {
    files[id] = Promise.resolve(recorder(id));
    vi.spyOn(ROUNDS[id], 'load').mockImplementation(() => files[id]!);
  }
});
afterEach(() => vi.restoreAllMocks());

function make() {
  const { ctx, frame } = fakeCtx();
  let here = true;
  const rounds = new RoundSwitch({ ctx: () => (here ? ctx : null), show: (w) => void log.push(`show ${w}`), plain: (on) => void log.push(`plain ${on}`) });
  let prev: StandState | null = null;
  return {
    rounds,
    say(st: StandState) {
      rounds.state(st, prev, 20_100);
      prev = st;
    },
    lend: (on: boolean) => (here = on),
    draw: (at: number) => rounds.frame(frame(at, prev)),
    /** What happened since the last look, the arena shown again and again left out. */
    heard: () => log.splice(0).filter((l) => l !== 'show arena'),
  };
}

const countdown = state({ phase: 'countdown' });

describe('the round on the screen', () => {
  it('enters with the state that names it, then hears each change', async () => {
    const w = make();
    await w.rounds.load(['stand', 'chase']);
    w.say(countdown);
    w.say(state());
    w.say(revealed());
    w.say(revealed({ floor: 'up' }));
    expect(w.heard()).toEqual(['stand enter countdown', 'stand open', 'stand reveal', 'stand back']);
    expect(w.rounds.playing.id).toBe('stand');
  });

  it('one kind hands over to the next; between the questions the last one stays', async () => {
    const w = make();
    await w.rounds.load(['stand', 'chase']);
    w.say(countdown);
    w.say(state({ phase: 'leaderboard', q: null }));
    w.say(state({ phase: 'countdown', qi: 1, chase: true }));
    w.say(state({ phase: 'leaderboard', qi: 1, q: null, chase: false }));
    expect(w.heard()).toEqual(['stand enter countdown', 'stand still', 'stand leave', 'chase enter countdown', 'chase still']);
  });

  it('a round found in its middle enters late; the files that come later do not lose it', async () => {
    const w = make();
    w.say(state());
    expect(w.heard()).toEqual([]);
    await w.rounds.load(['stand']);
    await Promise.resolve();
    expect(w.heard()).toEqual(['stand enter open late']);
  });

  it('waits for the kit and the arena', async () => {
    const w = make();
    await w.rounds.load(['stand']);
    w.lend(false);
    w.say(countdown);
    expect(w.heard()).toEqual([]);
    w.lend(true);
    w.rounds.refresh();
    expect(w.heard()).toEqual(['stand enter countdown']);
  });

  it('another world’s round waits for its map, whichever comes first', async () => {
    for (const mapFirst of [true, false]) {
      const w = make();
      await w.rounds.load(kinds);
      w.say(countdown);
      w.heard();
      const next = state({ phase: 'countdown', qi: 1, kind: 'track' });
      if (mapFirst) {
        w.rounds.setWorld('track');
        w.say(next);
      } else {
        w.say(next);
        w.rounds.setWorld('track');
      }
      expect(w.heard()).toEqual(['stand leave', 'show track', 'track enter countdown']);
      // the arena's map is back with the five best
      w.rounds.setWorld('arena');
      w.say(state({ phase: 'leaderboard', qi: 1, q: null }));
      expect(w.heard()[0]).toBe('track leave');
    }
  });

  it('a battle between its rounds: none is on, whatever map the room holds', async () => {
    const w = make();
    await w.rounds.load(kinds);
    w.rounds.setWorld('snow');
    w.say(state({ phase: 'countdown', kind: 'snow' }));
    expect(w.heard()).toEqual(['show snow', 'snow enter countdown']);
    w.rounds.setAway(true);
    expect(log).toContain('show arena');
    expect(w.heard()).toEqual(['snow leave']);
    expect(w.rounds.active).toBeNull();
    w.rounds.setAway(false);
    expect(w.heard()).toEqual(['show snow', 'snow enter countdown']);
  });
});

describe('a round without its files', () => {
  it('plays on the board alone, and the picture is back with the next kind', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    files.track = Promise.reject(new Error('404'));
    const w = make();
    await w.rounds.load(kinds);
    w.rounds.setWorld('track');
    w.say(state({ phase: 'countdown', kind: 'track' }));
    expect(w.heard()).toEqual(['plain true']);
    expect(w.rounds.playing.id).toBe('track');
    w.rounds.setWorld('arena');
    w.say(state({ phase: 'countdown', qi: 1 }));
    expect(w.heard()).toEqual(['plain false', 'stand enter countdown']);
    expect(error).toHaveBeenCalledOnce();
  });
});

describe('a kind lost once', () => {
  it('is asked for again by its next question, and drawn', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const w = make();
    const load = vi.spyOn(ROUNDS.stand, 'load').mockRejectedValueOnce(new TypeError('Failed to fetch dynamically imported module'));
    await w.rounds.load(['stand']);
    w.say(revealed({ qi: 0 }));
    w.heard();
    w.say(state({ qi: 1, phase: 'countdown' }));
    await vi.waitFor(() => expect(log).toContain('stand enter countdown'));
    expect(load).toHaveBeenCalledTimes(2);
    expect(w.heard()).toContain('plain false');
  });

  it('a screen with a flat view shows it until the round’s files are here', async () => {
    const { ctx } = fakeCtx();
    const plain: boolean[] = [];
    const rounds = new RoundSwitch({ ctx: () => ctx, show() {}, plain: (on) => void plain.push(on), plainMeanwhile: true });
    rounds.state(countdown, null, 20_100);
    expect(plain).toEqual([true]);
    await vi.waitFor(() => expect(plain).toEqual([true, false]));
    expect(rounds.active).not.toBeNull();
  });
});

describe('a round whose world is still being built', () => {
  /** A promise settled by hand. */
  const pending = () => {
    let done = () => {};
    let fail = () => {};
    const ready = new Promise<void>((ok, no) => {
      done = ok;
      fail = () => no(new Error('no memory'));
    });
    return { ready, done, fail };
  };

  it('enters when it is there, not before', async () => {
    const world = pending();
    files.snow = Promise.resolve(recorder('snow', world.ready));
    const w = make();
    await w.rounds.load(kinds);
    w.rounds.setWorld('snow');
    w.say(state({ phase: 'countdown', kind: 'snow' }));
    expect(w.heard()).toEqual([]);
    world.done();
    await w.rounds.prepare(['snow']);
    expect(w.heard()).toEqual(['show snow', 'snow enter countdown']);
  });

  it('plays on the board alone when the world cannot be built', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const world = pending();
    files.snow = Promise.resolve(recorder('snow', world.ready));
    const w = make();
    await w.rounds.load(kinds);
    w.rounds.setWorld('snow');
    w.say(state({ phase: 'countdown', kind: 'snow' }));
    world.fail();
    await w.rounds.prepare(['snow']);
    expect(w.heard()).toEqual(['snow disposed', 'plain true']);
    expect(error).toHaveBeenCalledOnce();
  });
});

describe('the return of everyone (`back`)', () => {
  it('waits for a frame that has shown what the blow did, and comes before the next one', async () => {
    const w = make();
    await w.rounds.load(['stand']);
    w.say(countdown);
    w.say(state());
    w.say(revealed());
    w.heard();
    settled = false;
    w.say(revealed({ floor: 'up' }));
    w.draw(20.5);
    expect(w.heard()).toEqual(['stand frame']);
    settled = true;
    w.draw(21);
    w.draw(21.5);
    expect(w.heard()).toEqual(['stand back', 'stand frame', 'stand frame']);
  });

  it('is forgotten when the teacher has gone on', async () => {
    const w = make();
    await w.rounds.load(['stand']);
    w.say(countdown);
    w.say(state());
    w.say(revealed());
    settled = false;
    w.say(revealed({ floor: 'up' }));
    w.say(state({ phase: 'leaderboard', q: null }));
    settled = true;
    w.heard();
    w.draw(21);
    expect(w.heard()).toEqual(['stand frame']);
  });
});

describe('in the lobby', () => {
  it('prepares the game’s kinds and says whether a world was built', async () => {
    const w = make();
    await expect(w.rounds.prepare(['stand', 'chase'])).resolves.toBe(false);
    await expect(w.rounds.prepare(['stand', 'track'])).resolves.toBe(true);
    await expect(w.rounds.prepare(['stand', 'track'])).resolves.toBe(false);
  });

  it('a new arena takes new scenes', async () => {
    const w = make();
    await w.rounds.load(['stand']);
    w.say(countdown);
    w.rounds.reset();
    w.rounds.refresh();
    expect(w.heard()).toEqual(['stand enter countdown', 'stand leave', 'stand disposed', 'stand enter countdown']);
  });
});
