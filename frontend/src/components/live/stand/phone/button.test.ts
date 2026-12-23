import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { train } from '../../../../lib/live/move';
import { RoundButton, type ButtonFrame } from './button';
import { FloatingStick } from './stick';
import { LETTERS } from './words';

const frame = (over: Partial<ButtonFrame> = {}): ButtonFrame => ({ x: 800, options: 4, t: 2000, length: 15_000, held: false, ...over });

/** jsdom has no PointerEvent: a mouse event with a pointer's id. */
function pointer(type: string, id: number, x = 0, y = 0) {
  return Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }), { pointerId: id, pointerType: 'touch' });
}

let field: HTMLDivElement;
let el: HTMLButtonElement;
let letter: HTMLElement;
let button: RoundButton;
let detach: () => void;
const thrown = vi.fn();

beforeEach(() => {
  thrown.mockClear();
  field = document.createElement('div');
  el = document.createElement('button');
  letter = document.createElement('b');
  el.append(letter);
  field.append(el);
  document.body.append(field);
  button = new RoundButton(thrown);
  detach = button.attach(el, letter);
});
afterEach(() => {
  detach();
  field.remove();
});

describe('RoundButton', () => {
  it('has the letter and the name of the wagon opposite, and throws there', () => {
    for (const [x, t] of [[300, 0], [800, 1200], [1290, 5300]] as const) {
      button.paint(frame({ x, t }));
      const option = train.aim(x, 4, t);
      expect(letter.textContent).toBe(LETTERS[option]);
      expect(el.getAttribute('aria-label')).toBe(`Бросить в вагон ${LETTERS[option]}`);
    }
    button.paint(frame({ x: 300, t: 6000 }));
    el.dispatchEvent(pointer('pointerdown', 1));
    expect(thrown.mock.calls).toEqual([[train.aim(300, 4, 6000)]]);
  });

  it('one press, one throw; the next after the wait, which the ring shows', () => {
    button.paint(frame());
    el.dispatchEvent(pointer('pointerdown', 1));
    el.dispatchEvent(pointer('pointerup', 1));
    button.paint(frame({ t: 2500 }));
    expect(el.dataset.cooling).toBe('true');
    el.dispatchEvent(pointer('pointerdown', 1));
    expect(thrown).toHaveBeenCalledTimes(1);
    el.dispatchEvent(pointer('pointerup', 1));
    button.paint(frame({ t: 2000 + train.COOL_MS }));
    expect(el.dataset.cooling).toBe('');
    el.dispatchEvent(pointer('pointerdown', 1));
    expect(thrown).toHaveBeenCalledTimes(2);
  });

  it('is pale and throws nothing in the countdown, after zero, under the snow and before the room’s clock is known', () => {
    for (const over of [{ t: -500 }, { t: 15_000 }, { held: true }, { t: null }, { x: null }]) {
      button.paint(frame(over));
      expect(el.dataset.state).toBe('pale');
      expect(el.getAttribute('aria-disabled')).toBe('true');
      el.dispatchEvent(pointer('pointerdown', 1));
      el.dispatchEvent(pointer('pointerup', 1));
    }
    expect(thrown).not.toHaveBeenCalled();
    button.paint(frame());
    expect(el.dataset.state).toBe('ready');
  });

  it('asks for another throw when the snow lets go, until it is thrown', () => {
    button.paint(frame({ held: true }));
    expect(el.dataset.again ?? '').toBe('');
    button.paint(frame({ t: 3300 }));
    expect(el.dataset.again).toBe('true');
    el.dispatchEvent(pointer('pointerdown', 1));
    expect(el.dataset.again).toBe('');
  });

  it('a new round has no wait left from the one before', () => {
    button.paint(frame({ t: 14_800 }));
    el.dispatchEvent(pointer('pointerdown', 1));
    el.dispatchEvent(pointer('pointerup', 1));
    button.paint(frame({ t: 0 }));
    el.dispatchEvent(pointer('pointerdown', 1));
    expect(thrown).toHaveBeenCalledTimes(2);
  });

  it('Space throws; not a held key, not from another button; a screen reader’s press throws too', () => {
    button.paint(frame());
    const space = (init: KeyboardEventInit = {}) => new KeyboardEvent('keydown', { code: 'Space', bubbles: true, cancelable: true, ...init });
    const other = document.createElement('button');
    field.append(other);
    other.dispatchEvent(space());
    window.dispatchEvent(space({ repeat: true }));
    window.dispatchEvent(space({ ctrlKey: true }));
    expect(thrown).not.toHaveBeenCalled();
    const e = space();
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(thrown).toHaveBeenCalledTimes(1);
    button.paint(frame({ t: 4000 }));
    el.click();
    expect(thrown).toHaveBeenCalledTimes(2);
  });

  it('two thumbs at once: the button keeps its finger from the stick, the stick goes on running', () => {
    const moves: Array<[number, number]> = [];
    const stick = new FloatingStick({ onMove: (x, y) => moves.push([x, y]) });
    const off = stick.attach(field, document.createElement('div'), document.createElement('div'));
    field.getBoundingClientRect = () => ({ left: 0, top: 0, width: 390, height: 500 }) as DOMRect;
    button.paint(frame());
    field.dispatchEvent(pointer('pointerdown', 1, 90, 400));
    field.dispatchEvent(pointer('pointermove', 1, 200, 400));
    el.dispatchEvent(pointer('pointerdown', 2, 340, 440));
    expect(thrown).toHaveBeenCalledTimes(1);
    el.dispatchEvent(pointer('pointerup', 2, 340, 440));
    field.dispatchEvent(pointer('pointermove', 1, 90, 200));
    expect(moves[moves.length - 1][1]).toBeLessThan(-0.7);
    // and the other way round: a finger on the button alone moves nobody
    field.dispatchEvent(pointer('pointerup', 1));
    moves.length = 0;
    button.paint(frame({ t: 5000 }));
    el.dispatchEvent(pointer('pointerdown', 3, 340, 440));
    expect(moves).toEqual([]);
    expect(thrown).toHaveBeenCalledTimes(2);
    off();
  });
});
