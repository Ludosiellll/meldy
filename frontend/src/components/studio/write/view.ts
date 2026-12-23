/** Where things are in the window: the sheet scrolls in its own frame, or with the window when the page lets it. */

export interface ScrollBox {
  top: number;
  bottom: number;
  by: (y: number) => void;
}

/** What the sheet scrolls in; null: the window. */
export function scrollerOf(node: Element): HTMLElement | null {
  const box = node.closest<HTMLElement>('[data-scroller]');
  return box && getComputedStyle(box).overflowY !== 'visible' ? box : null;
}

/** The part of the window the sheet is seen in now. A phone's keyboard covers its lower half and does not resize it. */
export function scrollBox(node: Element): ScrollBox {
  const seen = window.visualViewport ? window.visualViewport.offsetTop + window.visualViewport.height : window.innerHeight;
  const box = scrollerOf(node);
  if (!box) return { top: 0, bottom: seen, by: (y) => window.scrollBy(0, y) };
  const { top, bottom } = box.getBoundingClientRect();
  return { top, bottom: Math.min(bottom, seen), by: (y) => { box.scrollTop += y; } };
}

/** `foot`: the settings of a long question stay at the bottom of the window and lie over its lines. */
const ROOM = { above: 12, below: 24, foot: 84, phoneBelow: 130 };
/** A line into view, no further than it has to go. On a phone the next one stays in reach: the keyboard leaves half of the screen. */
export function bringLine(line: Element, phone: boolean): void {
  const box = scrollBox(line);
  const { top, bottom } = line.getBoundingClientRect();
  const from = box.top + ROOM.above;
  const to = box.bottom - (phone ? ROOM.phoneBelow : ROOM.foot);
  if (top < from) box.by(top - from);
  else if (bottom > to) box.by(Math.min(bottom - to, top - from));
}
/** A question into view as a whole; where there is no room for all of it, from its number, or by the line that is written. */
export function bringIn(block: Element, line: Element | null, phone: boolean): void {
  const box = scrollBox(block);
  const { top, bottom, height } = block.getBoundingClientRect();
  const from = box.top + ROOM.above;
  const to = box.bottom - ROOM.below;
  if (height <= to - from) {
    if (top < from) box.by(top - from);
    else if (bottom > to) box.by(bottom - to);
  } else if (line && line !== linesOf(block)[0]) bringLine(line, phone);
  else box.by(top - from);
}

export const blockNode = (root: ParentNode | null, id: string): HTMLElement | null => root?.querySelector<HTMLElement>(`[data-id="${id}"]`) ?? null;
/** The lines of a question one writes in, from the top; the points are a setting, not a line. */
export const linesOf = (node: ParentNode): HTMLTextAreaElement[] => [...node.querySelectorAll<HTMLTextAreaElement>('textarea[data-f]')];

/** The place in a printed text that was pressed, so that the caret stands there. Null: nothing to say. */
export function caretUnder(x: number, y: number): number | null {
  const doc = document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offset: number } | null; caretRangeFromPoint?: (x: number, y: number) => Range | null };
  return doc.caretPositionFromPoint?.(x, y)?.offset ?? doc.caretRangeFromPoint?.(x, y)?.startOffset ?? null;
}

const FONT = ['font', 'letterSpacing', 'padding', 'border', 'textAlign'] as const;
/** Where chosen words of a field stand inside it. A field does not tell, so the same words are laid out beside it once. */
export function placeOfWords(field: HTMLTextAreaElement, from: number, to: number): { left: number; top: number; bottom: number } {
  const copy = document.createElement('div');
  const style = getComputedStyle(field);
  for (const name of FONT) copy.style[name] = style[name];
  Object.assign(copy.style, { position: 'absolute', top: '0', visibility: 'hidden', boxSizing: 'border-box', width: `${field.offsetWidth}px`, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' });
  const words = Object.assign(document.createElement('span'), { textContent: field.value.slice(from, to) });
  copy.append(field.value.slice(0, from), words, field.value.slice(to));
  document.body.append(copy);
  const place = { left: words.offsetLeft, top: words.offsetTop, bottom: words.offsetTop + words.offsetHeight };
  copy.remove();
  return place;
}
