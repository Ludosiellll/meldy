/**
 * Where the studio's tour stands (Tour.tsx): beside what it talks about and never over the block being made — on a
 * notebook the card lay on the very question it told the author to write (owner's review of the constructor, 23.12).
 * Pure: the boxes are measured by the card.
 */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface Size {
  width: number;
  height: number;
}

/** From the screen's edge, from the page's edge, from the block (its outline is outside its box). */
const EDGE = 16;
const INSIDE = 20;
const GAP = 14;
/** The narrowest card its words and buttons still fit in, and the card's own width (studio.css). */
const NARROWEST = 200;
const WIDEST = 320;

export function apart(card: Box, block: Box | null): boolean {
  return !block || card.right + GAP <= block.left || block.right + GAP <= card.left || card.bottom + GAP <= block.top || block.bottom + GAP <= card.top;
}

/** The part of the block that is seen on the page, or null when it is scrolled away. */
export function seen(block: Box, page: Box): Box | null {
  const part = { left: Math.max(block.left, page.left), top: Math.max(block.top, page.top), right: Math.min(block.right, page.right), bottom: Math.min(block.bottom, page.bottom) };
  return part.right > part.left && part.bottom > part.top ? part : null;
}

export const boxAt = (at: { left: number; top: number }, card: Size): Box => ({ ...at, right: at.left + card.width, bottom: at.top + card.height });

/** Inside the page, at its top right or at its bottom right; null when neither has room beside the block. */
export function pageSpot(page: Box, card: Size, block: Box | null, view: Size): { left: number; top: number } | null {
  const low = {
    left: Math.max(EDGE, Math.min(page.right - INSIDE, view.width - EDGE) - card.width),
    top: Math.max(EDGE, Math.min(page.bottom - INSIDE, view.height - EDGE) - card.height),
  };
  if (low.top < page.top) return null;
  const spots = [{ left: low.left, top: Math.min(Math.max(EDGE, page.top + INSIDE), low.top) }, low];
  return spots.find((at) => apart(boxAt(at, card), block)) ?? null;
}

/** Left of the block, over the column of blocks: how wide the card may be there, or null when it would not fit. */
export function columnWidth(block: Box): number | null {
  const width = Math.min(WIDEST, block.left - GAP - EDGE);
  return width >= NARROWEST ? width : null;
}

/**
 * Under a button of the top bar, moved to the right past the block when it would lie on it; `arrow` is how far from the
 * card's right edge its arrow stands, to point at the button still.
 */
export function buttonSpot(button: Box, card: Size, block: Box | null, view: Size): { left: number; top: number; arrow: number } {
  const top = Math.min(button.bottom + 12, view.height - card.height - EDGE);
  const furthest = view.width - card.width - EDGE;
  const middle = (button.left + button.right) / 2;
  const under = Math.max(EDGE, Math.min(button.right - card.width, furthest));
  const past = block ? block.right + GAP : under;
  const left = !apart(boxAt({ left: under, top }, card), block) && past <= Math.min(furthest, middle - INSIDE) ? past : under;
  return { left, top, arrow: Math.max(INSIDE, Math.min(card.width - INSIDE * 2, left + card.width - middle)) };
}
