/**
 * The phone's screen of a movement round without a server and without a picture: when the result is told, what the one
 * line says, and the snow round's two thumbs. The room's client is a stand-in the test moves by hand.
 */
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { F_CAUGHT, F_FROZEN, F_GHOST, STAND_ARENA, mapFromJson, type Pose, type StandState } from '../../../../lib/live/move';
import { HELLO, flagsIn, revealed, state } from '../fakeKit';
import type { StandSession, StandView } from './session';
import { StandPlay } from './StandPlay';

const yard = { ...STAND_ARENA, zones: [] };

function phone(start: StandState) {
  const calls = { stick: [] as Array<[number, number]>, press: [] as number[], felt: [] as string[] };
  let mine: Pose | null = { x: 800, y: 450, flags: flagsIn(-1) };
  let holding = false;
  let clock = 15_000;
  let map = mapFromJson(STAND_ARENA);
  let world = 'arena';
  const client = {
    get map() { return map; },
    get world() { return world; },
    roster: new Map(),
    frameInto: (out: Map<number, Pose>) => (out.clear(), clock),
    me: () => mine && { id: 1, ...mine },
    holding: () => holding,
    serverNow: () => clock,
  };
  const session = { client, stick: (x: number, y: number) => calls.stick.push([x, y]), press: (mask: number) => calls.press.push(mask) } as unknown as StandSession;
  const view = (st: StandState, me: object = {}): StandView =>
    ({ status: 'open', code: null, lost: false, ready: true, you: 1, hello: HELLO, state: st, me: { ghost: false, pts: 0, streak: 0, best: 0, right: 0, place: 4, of: 24, last: null, ...me } }) as unknown as StandView;
  const look = { body: 'drop', colour: 'blue', hat: 'cap' } as never;
  const ui = (st: StandState, told: boolean, me?: object) => (
    <StandPlay session={session} view={view(st, me)} fallbackPhase="lobby" look={look} name="Аня" pin="482913" players={24} canEdit={false} onEdit={() => {}} haptic={(k) => calls.felt.push(k)} told={told} />
  );
  const r = render(ui(start, true));
  return {
    ...calls,
    say: (st: StandState, told = true, me?: object) => r.rerender(ui(st, told, me)),
    at(p: Pose | null) {
      mine = p;
    },
    hold: (on: boolean) => (holding = on),
    clock: (t: number) => (clock = t),
    toYard() {
      map = mapFromJson(yard as never);
      world = 'snow';
    },
    /** The first touch of the round is made. */
    touch() {
      const field = document.querySelector('.sp-field')!;
      pointer(field, 'pointerdown', 9, 60, 300);
      pointer(field, 'pointerup', 9, 60, 300);
    },
    frame: (ms = 40) => act(() => void vi.advanceTimersByTime(ms)),
    line: () => document.querySelector('.sp-status[aria-live]')!.textContent,
  };
}

function pointer(el: Element, type: string, id: number, x = 0, y = 0) {
  act(() => void el.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }), { pointerId: id, pointerType: 'touch' })));
}

beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the result', () => {
  const lost = { last: { qi: 0, ok: false, late: false, void: false, pts: 0, choice: 0, chosen: '1', ms: 4000, fell: true, ghost: true }, ghost: true };

  it('waits for the picture: the question with 0 on the clock, «Время вышло», no vibration, then all of it at once', () => {
    const p = phone(state());
    p.at({ x: 200, y: 300, flags: flagsIn(0) });
    p.frame();
    expect(p.line()).toBe('Вы на А');
    p.felt.length = 0;
    p.clock(20_050);
    p.at({ x: 200, y: 300, flags: flagsIn(0, F_GHOST) });
    p.say(revealed({}, [1]), false, lost);
    p.frame();
    expect(screen.queryByRole('heading', { name: 'Мимо' })).toBeNull();
    expect(p.line()).toBe('Время вышло');
    expect(screen.getByRole('timer').textContent).toBe('0');
    expect(p.felt).toEqual([]);
    p.say(revealed({}, [1]), true, lost);
    expect(screen.getByRole('heading', { name: 'Мимо' })).toBeInTheDocument();
    expect(p.felt).toEqual(['error']);
    p.frame();
    expect(p.line()).toBe('Вы призрак. Можно бегать');
  });
});

describe('the line under the player’s eyes', () => {
  it('is one, is read aloud, and says where the answer is, who caught him, and that the time is over', () => {
    const p = phone(state({ chase: true }));
    p.frame();
    expect(document.querySelectorAll('[aria-live]')).toHaveLength(1);
    // how it is played, until the first touch; then where to
    expect(p.line()).toBe('Ведите пальцем, чтобы бежать');
    p.touch();
    p.frame();
    expect(p.line()).toBe('Бегите к ответу');
    p.at({ x: 1200, y: 300, flags: flagsIn(1) });
    p.frame();
    expect(p.line()).toBe('Вы на Б');
    expect(p.felt).toEqual(['select']);
    p.at({ x: 1000, y: 450, flags: flagsIn(-1, F_CAUGHT | F_FROZEN) });
    p.frame();
    expect(p.line()).toBe('Дедлайн поймал вас. Бегите обратно');
    expect(p.felt).toEqual(['select', 'hit']);
    // on his feet again, still safe from a second catch: he runs, the line says where to
    p.at({ x: 1000, y: 450, flags: flagsIn(-1, F_CAUGHT) });
    p.frame();
    expect(p.line()).toBe('Бегите к ответу');
    p.hold(true);
    p.frame();
    expect(p.line()).toBe('Время вышло');
    expect(p.felt).toEqual(['select', 'hit']);
  });

  it('the answer stays on the card from zero to the blow, though the room has moved the one who erred', () => {
    const p = phone(state());
    p.touch();
    p.at({ x: 1200, y: 300, flags: flagsIn(1) });
    p.frame();
    const here = () => [...document.querySelectorAll<HTMLElement>('[data-here]')].map((row) => row.dataset.here);
    const before = here();
    expect(before).toContain('true');
    p.hold(true);
    p.at({ x: 1000, y: 450, flags: flagsIn(-1) });
    p.frame();
    expect(here()).toEqual(before);
    p.hold(false);
    p.frame();
    expect(here()).not.toContain('true');
  });

  it('a zone the question has no option for is no answer', () => {
    const p = phone(state({ q: { text: '?', options: ['да', 'нет'] } }));
    const g = mapFromJson(STAND_ARENA).zones[3].rect!;
    p.touch();
    p.at({ x: g.x + g.w / 2, y: g.y + g.h / 2, flags: flagsIn(3) });
    p.frame();
    expect(p.line()).toBe('Бегите к ответу');
  });
});

describe('the snow round', () => {
  const snow = (over: Partial<StandState> = {}) => state({ kind: 'snow', ...over });

  it('is played with two thumbs at once: the stick runs, the button throws at the wagon opposite', () => {
    const p = phone(snow());
    p.toYard();
    p.say(snow());
    p.frame();
    expect(p.line()).toBe('Встаньте напротив вагона и бросьте снежок');
    const throwIt = screen.getByRole('button', { name: /^Бросить в вагон [А-Г]$/ });
    const field = document.querySelector('.sp-field')!;
    pointer(field, 'pointerdown', 1, 100, 300);
    pointer(field, 'pointermove', 1, 200, 300);
    expect(p.stick[p.stick.length - 1][0]).toBeGreaterThan(0.5);
    const before = p.stick.length;
    pointer(throwIt, 'pointerdown', 2, 330, 420);
    expect(p.press).toHaveLength(1);
    expect('АБВГ'[p.press[0] - 1]).toBe(throwIt.getAttribute('aria-label')!.slice(-1));
    expect(p.felt).toEqual(['select']);
    p.frame();
    expect(p.line()).toBe('Бросьте снежок в вагон');
    // the second finger is not the stick's
    expect(p.stick).toHaveLength(before);
    pointer(throwIt, 'pointerup', 2, 330, 420);
    pointer(field, 'pointermove', 1, 100, 150);
    expect(p.stick[p.stick.length - 1][1]).toBeLessThan(-0.5);
  });

  it('the answer is the wagon that was hit, wherever the player stands; the small map stays away', () => {
    const p = phone(snow());
    p.toYard();
    p.at({ x: 300, y: 1200, flags: flagsIn(2) });
    p.say(snow());
    p.frame();
    expect(p.line()).toBe('Ваш ответ В');
    expect(p.felt).toEqual([]);
    p.at({ x: 300, y: 1200, flags: flagsIn(-1, F_CAUGHT | F_FROZEN) });
    p.frame();
    expect(p.line()).toBe('Вас засыпало. Бросьте ещё раз');
    expect(p.felt).toEqual(['hit']);
    expect(document.querySelector('.sp-play')!.getAttribute('data-world')).toBe('snow');
  });

  it('between two questions the class is still there: no invitation to run where nothing is seen', () => {
    const p = phone(snow());
    p.toYard();
    p.at({ x: 300, y: 1200, flags: flagsIn(2) });
    p.say(state({ phase: 'leaderboard' }));
    p.frame();
    expect(p.line()).toBe('Ждём следующий вопрос');
    expect(document.querySelector('.sp-play')!.getAttribute('data-world')).toBe('snow');
  });

  it('there is no button in the other rounds', () => {
    phone(state()).frame();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
