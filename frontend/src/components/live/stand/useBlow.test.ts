/** When the round's result may be shown: with the blow, and at the latest without it. */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { StandState } from '../../../lib/live/move';
import { revealed, state } from './fakeKit';
import { TELL_AT_LATEST_MS, useBlow } from './useBlow';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** The hook as a screen has it; the room's clock stands `now` ms in (the result of question 0 is of 20 s). */
function screen(now = 20_200, drawn = true) {
  const view = renderHook(({ rs, drawn: on }: { rs: StandState | null; drawn: boolean }) => useBlow(rs, on, () => now), { initialProps: { rs: state() as StandState | null, drawn } });
  let on = drawn;
  let rs: StandState | null = state();
  return {
    told: () => view.result.current.told,
    say: (next: StandState | null) => view.rerender({ rs: (rs = next), drawn: on }),
    draw: (next: boolean) => view.rerender({ rs, drawn: (on = next) }),
    blow: (qi: number) => act(() => view.result.current.blow(qi)),
    wait: (ms: number) => act(() => void vi.advanceTimersByTime(ms)),
  };
}

it('the result waits for the blow of its own question', () => {
  const s = screen();
  expect(s.told()).toBe(true);
  s.say(revealed());
  expect(s.told()).toBe(false);
  s.blow(3);
  expect(s.told()).toBe(false);
  s.blow(0);
  expect(s.told()).toBe(true);
});

it('is told without the blow 1200 ms after it came, not sooner', () => {
  const s = screen();
  s.say(revealed());
  s.wait(TELL_AT_LATEST_MS - 1);
  expect(s.told()).toBe(false);
  // the room says the same result again: the wait goes on, it does not start anew
  s.say(revealed({ players: 4 }));
  s.wait(1);
  expect(s.told()).toBe(true);
});

it('is told at once when it is old, when the round did not count and when there is no picture', () => {
  const old = screen(21_001);
  old.say(revealed());
  expect(old.told()).toBe(true);
  const none = screen();
  const st = revealed();
  none.say({ ...st, res: { ...st.res!, void: true } });
  expect(none.told()).toBe(true);
  const flat = screen(20_200, false);
  flat.say(revealed());
  expect(flat.told()).toBe(true);
});

it('what was told is not taken back when the picture comes on', () => {
  const s = screen(20_200, false);
  s.say(revealed());
  s.draw(true);
  expect(s.told()).toBe(true);
});

it('the next question waits for its own blow', () => {
  const s = screen(20_200);
  s.say(revealed());
  s.blow(0);
  s.say(state({ phase: 'leaderboard', q: null }));
  expect(s.told()).toBe(true);
  const st = revealed({ qi: 1 });
  s.say({ ...st, res: { ...st.res!, qi: 1 } });
  expect(s.told()).toBe(false);
  s.wait(TELL_AT_LATEST_MS);
  expect(s.told()).toBe(true);
});

it('a phone may wait longer: for the player’s own tile', () => {
  const { result } = renderHook(() => useBlow(revealed(), true, () => 20_200, 2000));
  act(() => void vi.advanceTimersByTime(1999));
  expect(result.current.told).toBe(false);
  act(() => void vi.advanceTimersByTime(1));
  expect(result.current.told).toBe(true);
});
