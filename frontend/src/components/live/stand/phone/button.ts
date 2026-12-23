/**
 * The round button of «Снежки»: the letter and the colour of the wagon a snowball would land in now, a press throws.
 * The letter is `train.aim`, the room's own formula, asked again at the press: what was under the thumb is the answer
 * that is sent. Pure DOM, no React, like the stick (stick.ts):
 *
 * - it has a pointer of its own and keeps it from the field below, so one thumb runs while the other throws;
 * - `paint()` is called from the screen's animation frame and writes only what changed; the ring of the wait between two
 *   throws is a CSS animation;
 * - Space on a keyboard; Enter, or a screen reader's double tap, on the focused button.
 */
import { train } from '../../../../lib/live/move';
import { typingIn } from './stick';
import { LETTERS, ZONE_COLOURS } from './words';

/** What the button reads in a frame. */
export interface ButtonFrame {
  /** The own character's place across the yard; null before it has one. */
  x: number | null;
  options: number;
  /** Ms after the round opened: below 0 in the countdown; null: the room's clock is not known. */
  t: number | null;
  /** How long the round is open, ms. */
  length: number;
  /** The room holds the character: it is under the snow. */
  held: boolean;
}

export class RoundButton {
  private el: HTMLButtonElement | null = null;
  private letter: Element | null = null;
  private pointer: number | null = null;
  private last: ButtonFrame = { x: null, options: 0, t: null, length: 0, held: false };
  /** Ms after the opening of the last throw. */
  private threw = -Infinity;
  private option = -1;
  private state = '';
  private cooling = false;
  private held = false;

  constructor(private readonly onThrow: (option: number) => void) {}

  /** `letter`: the element inside the button that shows the wagon's letter. */
  attach(el: HTMLButtonElement, letter: Element, keys: Pick<Window, 'addEventListener' | 'removeEventListener'> = window): () => void {
    this.el = el;
    this.letter = letter;
    this.option = -1;
    this.state = '';
    this.cooling = this.held = false;
    el.addEventListener('pointerdown', this.down);
    for (const up of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(up, this.up);
    el.addEventListener('click', this.click);
    keys.addEventListener('keydown', this.key as EventListener);
    return () => {
      el.removeEventListener('pointerdown', this.down);
      for (const up of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.removeEventListener(up, this.up);
      el.removeEventListener('click', this.click);
      keys.removeEventListener('keydown', this.key as EventListener);
      this.el = this.letter = null;
    };
  }

  /** The button as it is in this frame. */
  paint(f: ButtonFrame): void {
    const { el } = this;
    this.last = f;
    if (!el) return;
    const t = f.t ?? -1;
    // the next round's clock starts again
    if (t < this.threw) this.threw = -Infinity;
    const option = this.aim();
    if (option !== this.option) {
      this.option = option;
      el.style.setProperty('--zone', ZONE_COLOURS[option]);
      if (this.letter) this.letter.textContent = LETTERS[option];
      el.setAttribute('aria-label', `Бросить в вагон ${LETTERS[option]}`);
    }
    const cooling = t < this.threw + train.COOL_MS;
    if (cooling !== this.cooling) {
      this.cooling = cooling;
      el.dataset.cooling = cooling ? 'true' : '';
    }
    const state = this.open() ? 'ready' : 'pale';
    if (state !== this.state) {
      this.state = state;
      el.dataset.state = state;
      el.setAttribute('aria-disabled', String(state === 'pale'));
    }
    if (f.held !== this.held) {
      this.held = f.held;
      // out of the snow, the answer went with it: the button asks for another throw
      el.dataset.again = f.held ? '' : 'true';
    }
  }

  private aim(): number {
    const { x, options, t } = this.last;
    return options > 0 ? train.aim(x ?? 0, options, Math.max(0, t ?? 0)) : 0;
  }

  /** The round is on and nothing holds the character. */
  private open(): boolean {
    const { x, t, length, held } = this.last;
    return x !== null && t !== null && t >= 0 && t < length && !held;
  }

  private throwNow(): void {
    const { t } = this.last;
    if (!this.open() || t === null || t < this.threw + train.COOL_MS) return;
    this.threw = t;
    if (this.el) this.el.dataset.again = '';
    this.onThrow(this.aim());
  }

  private readonly down = (e: PointerEvent) => {
    // the field below would take this finger for its stick
    e.stopPropagation();
    if (this.pointer !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    this.pointer = e.pointerId;
    if (this.el) this.el.dataset.down = 'true';
    this.throwNow();
  };

  private readonly up = (e: PointerEvent) => {
    if (e.pointerId !== this.pointer) return;
    this.pointer = null;
    if (this.el) this.el.dataset.down = '';
  };

  /** A press without a pointer: the keyboard's Enter, a screen reader. */
  private readonly click = (e: MouseEvent) => {
    if (e.detail === 0) this.throwNow();
  };

  private readonly key = (e: KeyboardEvent) => {
    if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.altKey || e.metaKey || typingIn(e.target)) return;
    // another button has the focus: Space is its own
    if (e.target instanceof HTMLButtonElement && e.target !== this.el) return;
    // the focused button would click on the key's way up: a second throw
    e.preventDefault();
    this.throwNow();
  };
}
