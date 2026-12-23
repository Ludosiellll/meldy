/**
 * The full game's projector (StandScreen) with a fake room socket and the 3D scene replaced by a recorder: what the
 * board says at each phase of a round.
 */
import { act, cleanup, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HostState, LiveApi, RosterRow } from '../../../lib/live/types';
import { saveHostToken } from '../host/hostSession';
import type { HostGame } from '../host/useHostGame';
import { HELLO, revealed, state } from './fakeKit';
import { FakeSocket, say, welcomeOf } from './fakeRoom';
import type { StandHud } from './scene';
import { StandScreen } from './StandScreen';

/** What the scene tells the screen: the test plays the scene. */
const scene = vi.hoisted(() => ({ hud: null as unknown }));
const hud = () => scene.hud as StandHud;
vi.mock('./scene', () => ({
  StandScene: class {
    constructor(_canvas: unknown, _room: unknown, told: unknown) {
      scene.hud = told;
    }
    start = () => Promise.resolve();
    dispose() {}
    setLooks() {}
  },
}));

const roster = ['Аня', 'Боря', 'Вера'].map((name, i): RosterRow => ({ player_id: `p${i + 1}`, name, look: null as unknown as RosterRow['look'], dmg: 0, right: 0, streak: 0, frozen: false, joined_at: '', answered: false }));
const db = (over: Partial<HostState> = {}) =>
  ({
    rev: 1, now: '', state: 'open', mode: 'stand', qi: 0, q_count: 4, time_s: 10, speed: true, players: 3, answered: 0, question: null,
    boss: { hp: 0, hp_max: 0, phase: 0, defeated: false, kind: 'clock' }, top: null, pin: '123456', topic: 't',
    settings: { mode: 'stand', time_s: 10, speed: true, who: 'pin', chat_names: true }, skipped: 0, roster, answered_ids: [], result: null, final: null, ...over,
  }) as HostState;
const game = { status: 'ok', state: null, offline: false, busy: false, offset: () => 0, next() {}, refresh() {}, retry() {}, kick: () => Promise.resolve(true), end: () => Promise.resolve(true), picture: () => Promise.resolve('') } as unknown as HostGame;

async function tick(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function start() {
  saveHostToken('g', 'token-of-the-test-host');
  const view = render(
    <MemoryRouter>
      <StandScreen gameId="g" api={{} as LiveApi} game={game} state={db()} info={null} joinUrl="https://meldy.ru/play?pin=123456" onAgain={null} />
    </MemoryRouter>,
  );
  await act(async () => FakeSocket.last.open());
  await say(welcomeOf(roster));
  await say(HELLO);
  const text = (sel: string) => view.container.querySelector(sel)?.textContent?.replace(/\s/g, ' ') ?? null;
  const all = (sel: string) => [...view.container.querySelectorAll(sel)].map((e) => e.textContent);
  return { view, text, all };
}

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 9, 21, 9, 0, 0) });
  window.sessionStorage.clear();
  FakeSocket.all = [];
  vi.stubGlobal('WebSocket', FakeSocket);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('beside a chase: who is alive, and the ghosts once there are any; no count of the catches', async () => {
  const { view } = await start();
  await say(state({ chase: true, caught: 5 }));
  const pills = () => [...view.container.querySelectorAll<HTMLElement>('.lvst-pill')].filter((p) => !p.hidden).map((p) => p.textContent);
  expect(pills()).toEqual(['Живы 3']);
  hud().tally([1, 1, 0, 0], 2, 1, 0);
  expect(pills()).toEqual(['Живы 2', 'Призраки 1']);
});

describe('a question of several right answers', () => {
  const q = { text: 'Какие из них чётные?', options: ['2', '3', '4', '5'], multi: 2 };

  it('says so while it runs, and shows every right one with its zone', async () => {
    const { text, all } = await start();
    await say(state({ q }));
    expect(text('.lvst-hint')).toBe('Встаньте на верный ответ. Остальной пол провалится.');
    expect(text('.lvbt-multi')).toBe('Верных ответов два — встаньте на любой');
    const res = revealed({ q });
    res.res = { ...res.res!, key: 0, keys: [0, 2], counts: [1, 0, 1, 1], stood: 2, of: 3 };
    await say(res);
    expect(text('.lvst-hint')).toBe('Верные ответы');
    expect(all('.lvst-answer .lvbt-key')).toEqual(['А2', 'В4']);
    expect(all('.lvst-options li[data-key] .lvst-opt-text')).toEqual(['2', '4']);
    expect(all('.lvst-options li[data-dim] .lvst-opt-text')).toEqual(['3', '5']);
    expect(text('.lvst-stood')).toBe('Устояли 2 из 3');
  });

  it('one right answer is said as one', async () => {
    const { text, all } = await start();
    await say(state());
    expect(text('.lvbt-multi')).toBeNull();
    await say(revealed());
    expect(text('.lvst-hint')).toBe('Верный ответ');
    expect(all('.lvst-answer .lvbt-key')).toEqual(['Бb']);
  });
});
