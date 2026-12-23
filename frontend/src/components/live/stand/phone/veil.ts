/**
 * Whoever stands between the phone's camera and the own hero is thinned out: in a full zone the player must see his own
 * hero, not a neighbour's hat. The camera of every round looks from +y down the map, so «in front» is the same in all.
 */

interface Point {
  x: number;
  y: number;
  z: number;
}

/** A body with its hat covers this far to each side of its middle, map units; how tall it is. */
const WIDE = 52;
const TALL = 122;
/** No more of the crowd than this far in front of the hero, whatever the camera. */
const FAR = 240;
/** As solid as one right in front of the hero is left. */
const LEAST = 0.2;
/** Comes and goes this fast, 1/s: a third of a second. */
const EASE = 9;

/** How far behind it a body hides the floor from this camera, map units: the lower the camera looks, the further. */
export function hides(eye: Readonly<Point>, target: Readonly<Point>): number {
  const down = Math.max(1, eye.z - target.z);
  return Math.min(FAR, (TALL * Math.hypot(eye.x - target.x, eye.y - target.y)) / down);
}

/** How solid (0…1) a character `dx`, `dy` from the own hero is drawn: 1 beside and behind it. `deep`: hides(). */
export function veil(dx: number, dy: number, deep: number): number {
  if (dy <= 0 || dy >= deep || Math.abs(dx) >= WIDE) return 1;
  // full where it hides half of the hero, none where it hides only the feet; no jump: walking through is smooth
  const hidden = Math.min(1, Math.max(0, 3 * (1 - dy / deep) - 0.4));
  const covers = Math.min(1, 3 * (1 - Math.abs(dx) / WIDE)) * hidden * Math.min(1, dy / 8);
  return 1 - (1 - LEAST) * covers;
}

/** One frame of the way from `solid` to `want`. */
export function veilStep(solid: number, want: number, dt: number): number {
  const next = solid + (want - solid) * (1 - Math.exp(-EASE * Math.max(0, dt)));
  return Math.abs(next - want) < 0.01 ? want : next;
}
