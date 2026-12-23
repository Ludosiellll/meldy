import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../api/social', () => ({ getProfile: vi.fn(async () => null), markOnboardingTourSeen: vi.fn(async () => undefined) }));

import { createCanvasStore } from './canvasStore';
import { STUDIO } from './copyStudio';
import Tour from './Tour';
import { apart, buttonSpot, columnWidth, pageSpot, seen, type Box } from './tourPlace';

/** The boxes of the studio with its first question, as a browser lays them out on a notebook of 1366 × 768. */
const box = (left: number, top: number, right: number, bottom: number): Box => ({ left, top, right, bottom });
const NOTEBOOK = { width: 1366, height: 768 };
const PAGE = box(258, 231, 976, 750);
const QUESTION = box(287, 246, 947, 642);
const PREVIEW = box(940, 77, 1097, 119);
const WORDS = { width: 320, height: 208 };

describe('where the card stands', () => {
  it('at the page’s top right while nothing is made there, at its lower end beside a block at the top', () => {
    expect(pageSpot(PAGE, WORDS, null, NOTEBOOK)).toEqual({ left: 636, top: 251 });
    expect(pageSpot(PAGE, WORDS, box(287, 246, 947, 330), NOTEBOOK)).toEqual({ left: 636, top: 522 });
  });

  it('nowhere on the page when the question takes it, and never past its lower end', () => {
    expect(pageSpot(PAGE, WORDS, QUESTION, NOTEBOOK)).toBeNull();
    expect(pageSpot(PAGE, { width: 400, height: 540 }, null, NOTEBOOK)).toBeNull();
    // A large screen has room under the question.
    expect(pageSpot(box(394, 232, 1394, 1062), WORDS, box(546, 310, 1242, 708), { width: 1920, height: 1080 })).toEqual({ left: 1054, top: 834 });
  });

  it('then over the column of blocks, as wide as leaves the question clear', () => {
    expect(columnWidth(QUESTION)).toBe(257);
    expect(columnWidth(box(500, 0, 900, 10))).toBe(320);
    // A phone has no such column.
    expect(columnWidth(box(14, 331, 376, 678))).toBeNull();
  });

  it('under a button, past the question it would lie on; the arrow stays under the button', () => {
    const spot = buttonSpot(PREVIEW, WORDS, QUESTION, NOTEBOOK);
    expect(spot).toMatchObject({ left: 961, top: 131 });
    expect(spot.left + WORDS.width - spot.arrow).toBeCloseTo(1018.5);
    expect(buttonSpot(PREVIEW, WORDS, null, NOTEBOOK).left).toBe(777);
  });

  it('a block scrolled away is not in the way', () => {
    expect(seen(box(287, -400, 947, 100), PAGE)).toBeNull();
    expect(seen(box(287, -400, 947, 300), PAGE)).toEqual(box(287, 231, 947, 300));
    expect(apart(box(16, 500, 270, 750), QUESTION)).toBe(true);
  });
});

describe('the tour beside the first question', () => {
  let question: Box | null = null;
  let page = PAGE;
  let preview = PREVIEW;
  const screenOf = (view: { width: number; height: number }) => {
    vi.stubGlobal('innerWidth', view.width);
    vi.stubGlobal('innerHeight', view.height);
  };
  beforeEach(() => {
    question = null;
    page = PAGE;
    preview = PREVIEW;
    screenOf(NOTEBOOK);
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
      run(0);
      return 0;
    });
    document.body.insertAdjacentHTML('beforeend', '<main><div data-tour="canvas"><div class="st-doc"><div class="st-block"></div></div></div><button data-tour="preview"></button></main>');
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const node = this as HTMLElement;
      const own = (): Box => {
        if (node.matches('[data-tour="canvas"]')) return page;
        if (node.matches('[data-tour="preview"]')) return preview;
        if (node.matches('[data-tour="palette-phone"]')) return box(10, 788, 100, 834);
        if (node.matches('.st-block')) return question ?? box(0, 0, 0, 0);
        if (!node.matches('.st-tour')) return box(0, 0, 0, 0);
        const width = parseFloat(node.style.width) || (node.querySelector('.st-tour-clip') ? 400 : 320);
        const height = node.querySelector('.st-tour-clip') ? 474 : 208;
        const left = parseFloat(node.style.left) || 0;
        const top = node.style.bottom ? window.innerHeight - parseFloat(node.style.bottom) - height : parseFloat(node.style.top) || 0;
        return box(left, top, left + width, top + height);
      };
      const { left, top, right, bottom } = own();
      return { left, top, right, bottom, x: left, y: top, width: right - left, height: bottom - top, toJSON: () => null };
    });
  });
  afterEach(() => {
    cleanup();
    document.querySelector('main')?.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  const card = () => screen.getByRole('dialog', { name: STUDIO.tourLabel });
  const choose = (at: Box | null) => {
    question = at;
    document.querySelector('.st-block')?.toggleAttribute('data-selected', at !== null);
  };

  it('tells where a question is written, and never lies on it', () => {
    choose(QUESTION);
    render(<Tour userId="user-1" store={createCanvasStore()} onDone={() => undefined} />);
    // A question is not typed on the page: its words and answers are in the settings, on the right.
    expect(card()).toHaveTextContent('Вопрос и ответы пишите справа, в настройках.');
    expect(card()).not.toHaveTextContent('Нажмите на текст');
    expect(card()).toBeVisible();
    for (let step = 0; step < 3; step += 1) {
      expect(apart(card().getBoundingClientRect(), QUESTION), `step ${step + 1}`).toBe(true);
      if (step < 2) fireEvent.click(screen.getByRole('button', { name: STUDIO.tourNext }));
    }
  });

  it('gives way when a question is chosen under it', () => {
    const store = createCanvasStore();
    render(<Tour userId="user-1" store={store} onDone={() => undefined} />);
    expect(card().querySelector('.st-tour-clip')).not.toBeNull();
    expect(apart(card().getBoundingClientRect(), QUESTION)).toBe(false);
    choose(QUESTION);
    act(() => store.set({ selected: 'b-1' }));
    expect(apart(card().getBoundingClientRect(), QUESTION)).toBe(true);
    expect(card()).toBeVisible();
  });

  it('a phone has no room beside a question: the card waits until the question is let go', () => {
    screenOf({ width: 390, height: 844 });
    page = box(0, 287, 390, 854);
    preview = box(342, 112, 378, 152);
    document.querySelector('main')?.insertAdjacentHTML('beforeend', '<button data-tour="palette-phone"></button>');
    const store = createCanvasStore({ selected: 'b-1' });
    choose(box(14, 331, 376, 678));
    render(<Tour userId="user-1" phone store={store} onDone={() => undefined} />);
    expect(document.querySelector('.st-tour')).not.toBeVisible();
    choose(null);
    act(() => store.set({ selected: null }));
    expect(card()).toBeVisible();
    expect(card()).toHaveTextContent(STUDIO.tourPhoneFirst.text);
    // Above the phone's bar, where «Блоки» is.
    expect(card().getBoundingClientRect().bottom).toBeLessThan(788);
  });
});
