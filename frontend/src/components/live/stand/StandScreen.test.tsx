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
const scene = vi.hoisted(() => ({ hud: null as unknown, fail: false }));
const hud = () => scene.hud as StandHud;
vi.mock('./scene', () => ({
  StandScene: class {
    constructor(_canvas: unknown, _room: unknown, told: unknown) {
      scene.hud = told;
    }
    start = () => (scene.fail ? Promise.reject(new Error('no WebGL in the test')) : Promise.resolve());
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

/** The scene draws the blow of question 0. */
const blow = () => act(async () => hud().blow(0));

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
  scene.fail = false;
  vi.stubGlobal('WebSocket', FakeSocket);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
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

describe('the result waits for the blow', () => {
  /** Everything the screen shows of the round's result; `[]` while it keeps the question. */
  function shownOf(view: { container: HTMLElement }) {
    const has = ['.lvst-answer', '.lvst-options[data-revealed]', 'li[data-key]', 'li[data-dim]', '.lvst-stood', '.lvst-fastest', '[data-blown]'];
    return has.filter((sel) => view.container.querySelector(sel));
  }

  /** The question open with the class on its zones, its clock at a red 0; then the room's result. */
  async function zero() {
    const s = await start();
    await say(state());
    hud().tally([1, 1, 1, 0], 3, 0, 0);
    hud().timer({ sec: 0, ready: false, hot: true, left: 0 });
    const st = revealed({ players: 3 });
    st.res = { ...st.res!, counts: [1, 2, 0, 0], stood: 2, of: 3, fastest: { id: 1, pts: 940, ms: 2000 } };
    await say(st);
    return s;
  }

  it('until the blow: the question, its live counts, who is alive and the red 0', async () => {
    const { view, text, all } = await zero();
    await tick(1100);
    expect(shownOf(view)).toEqual([]);
    expect(text('.lvst-q-text')).toBe('Кто?');
    expect(all('.lvst-opt-count')).toEqual(['1', '1', '1', '0']);
    expect(text('.lvst-pill')).toBe('Живы 3');
    expect(text('.lvst-timer b')).toBe('0');
    expect(view.container.querySelector('.lvst-timer')?.hasAttribute('data-hot')).toBe(true);
    // the round is over for the room: the screen says so to whoever drives it
    expect(view.container.querySelector('.lvst')?.getAttribute('data-phase')).toBe('reveal');
  });

  it('with the blow, all of it in that very frame', async () => {
    const { view, text, all } = await zero();
    let same: string[] = [];
    await act(async () => {
      hud().blow(0);
      // still inside the scene's frame
      same = shownOf(view);
    });
    expect(same).toEqual(['.lvst-answer', '.lvst-options[data-revealed]', 'li[data-key]', 'li[data-dim]', '.lvst-stood', '.lvst-fastest', '[data-blown]']);
    // the round's own counts, a 0 over a live 1 too
    expect(all('.lvst-opt-count')).toEqual(['1', '2', '0', '0']);
    expect(text('.lvst-stood')).toBe('Устояли 2 из 3');
    expect(text('.lvst-fastest')).toBe('Быстрее всех Аня, +940');
    expect(view.container.querySelector('.lvst-timer')).toBeNull();
  });

  it('1200 ms after the result at the latest', async () => {
    const { view } = await zero();
    await tick(1199);
    expect(shownOf(view)).toEqual([]);
    await tick(1);
    expect(shownOf(view)).toContain('.lvst-answer');
  });

  it('a browser without WebGL has no blow: at once', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    scene.fail = true;
    const { view } = await zero();
    expect(shownOf(view)).toContain('.lvst-answer');
  });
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
    await blow();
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
    await blow();
    expect(text('.lvst-hint')).toBe('Верный ответ');
    expect(all('.lvst-answer .lvbt-key')).toEqual(['Бb']);
  });
});
