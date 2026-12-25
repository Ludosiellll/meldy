/**
 * Only what is near the window is drawn: a test of 960 questions has 240 on a page, and its words would be ten thousand
 * boxes. A question far away is one empty box as high as it was when it was last seen, or as high as its words suggest,
 * so the length of the page and the place in it stay true.
 */
import type { Place, SheetQuestion } from '../../../types/sheet';
import type { DocBlock } from '../../../types/testDoc';
import { scrollerOf } from './view';

/** Kept while the constructor is open: a look at «Оформление» comes back to the same height of everything. */
const HEIGHTS = new WeakMap<Place, Map<string, number>>();
export function heightsOf(place: Place): Map<string, number> {
  const kept = HEIGHTS.get(place) ?? new Map<string, number>();
  HEIGHTS.set(place, kept);
  return kept;
}

const LINE = 25;
const rows = (text: string, wide: number) => text.split('\n').reduce((sum, row) => sum + Math.max(1, Math.ceil(row.length / wide)), 0);
/** A guess by the words, a few pixels off at most: the real height is kept as soon as the block has been seen. */
export function guessHeight(block: DocBlock, question: SheetQuestion | undefined, phone: boolean): number {
  const wide = phone ? 34 : 76;
  if (!question) {
    switch (block.type) {
      case 'heading': return 64;
      case 'text': return 36 + rows(block.text, wide) * 26;
      case 'note': return 64 + rows(block.text, wide) * 26;
      case 'image': return block.path ? 300 : 150;
      default: return 90;
    }
  }
  const { draft, kind } = question;
  const lines = draft.options.length;
  const answer = kind === 'single' || kind === 'multiple' ? 6 + lines * 42 : kind === 'truefalse' ? 56 : kind === 'order' ? 4 + lines * 40 : kind === 'match' ? 4 + (lines + (draft.extras?.length ? 1 : 0)) * 38 : kind === 'cloze' ? 0 : 32;
  const pictures = draft.stemPictures.length * 200 + draft.options.filter((option) => option.pictures.length).length * 100;
  return 28 + rows(draft.stem, wide - 8) * LINE + answer + pictures + (draft.explanation ? 10 + rows(draft.explanation, wide) * 23 : 0) + (phone ? 24 : 0);
}

/** How far beyond the window a question is already drawn: a flick of the wheel does not outrun it. */
const AHEAD = 900;
/** The blocks to draw before the first look at the window, from the scroll it will have. */
export function firstSeen(heights: ReadonlyArray<readonly [id: string, height: number]>, scroll: number, view = window.innerHeight): Set<string> {
  const seen = new Set<string>();
  let top = 0;
  for (const [id, height] of heights) {
    if (top + height > scroll - AHEAD && top < scroll + view + AHEAD) seen.add(id);
    top += height;
  }
  return seen;
}

type Hear = (near: boolean, height: number) => void;
export interface Watch {
  /** Without it (an old browser, a test) everything is drawn. */
  works: boolean;
  on: (node: HTMLElement, hear: Hear) => () => void;
}
/** One observer for all the blocks of the sheet. */
export function createWatch(): Watch {
  const works = typeof IntersectionObserver !== 'undefined';
  const hears = new Map<Element, Hear>();
  let observer: IntersectionObserver | null = null;
  return {
    works,
    on: (node, hear) => {
      if (!works) return () => undefined;
      observer ??= new IntersectionObserver((entries) => {
        for (const entry of entries) hears.get(entry.target)?.(entry.isIntersecting, entry.boundingClientRect.height);
      }, { root: scrollerOf(node), rootMargin: `${AHEAD}px 0px` });
      hears.set(node, hear);
      observer.observe(node);
      return () => { hears.delete(node); observer?.unobserve(node); };
    },
  };
}

/** Where the browser itself keeps what is read in its place when something above it grows, nothing is to be done. */
const KEEPS_PLACE = typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('overflow-anchor', 'auto');
/** A block above the window was drawn and turned out higher or lower than its box: the page goes along with it. */
export function keepPlace(node: HTMLElement, was: number): void {
  if (KEEPS_PLACE) return;
  const { bottom, height } = node.getBoundingClientRect();
  const box = scrollerOf(node);
  if (bottom < (box?.getBoundingClientRect().top ?? 0) && height !== was) (box ?? window).scrollBy(0, height - was);
}
