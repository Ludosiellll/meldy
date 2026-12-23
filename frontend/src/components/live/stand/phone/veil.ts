/**
 * Whoever stands between the phone's camera and the own hero is thinned out: in a full zone the player must see his own
 * hero, not a neighbour's hat. The camera of every round looks from +y down the map, so «in front» is the same in all.
 */

/** A body with its hat covers this far to each side of its middle, and this far behind it, map units. */
const WIDE = 52;
const DEEP = 95;
/** As solid as one right in front of the hero is left. */
const LEAST = 0.2;
/** Comes and goes this fast, 1/s: a third of a second. */
const EASE = 9;

/** How solid (0…1) a character `dx`, `dy` from the own hero is drawn: 1 beside and behind it. */
export function veil(dx: number, dy: number): number {
  if (dy <= 0 || dy >= DEEP || Math.abs(dx) >= WIDE) return 1;
  // full in the middle of the area, none at its edges: walking through it is smooth
  const covers = Math.min(1, 3 * (1 - Math.abs(dx) / WIDE)) * Math.min(1, 3 * (1 - dy / DEEP)) * Math.min(1, dy / 8);
  return 1 - (1 - LEAST) * covers;
}

/** One frame of the way from `solid` to `want`. */
export function veilStep(solid: number, want: number, dt: number): number {
  const next = solid + (want - solid) * (1 - Math.exp(-EASE * Math.max(0, dt)));
  return Math.abs(next - want) < 0.01 ? want : next;
}
