/** Which side of the picture a place of the world is past: the phone points to the answers it does not show. Pure. */
import type { CameraSpec } from '../../../../lib/live/three';

/** An answer counts as seen while its middle is this far inside, a share of the picture's half width. */
const SEEN = 0.94;

/**
 * -1: past the left edge, 1: past the right one, 0: in the picture. `aspect`: the width of the part of the screen that
 * is free over the screen's height; the camera's aim is in the middle of that part. `more`: how much farther the picture
 * goes to the right of that part, in halves of its width (a phone on its side: only a pill and the button lie over it).
 */
export function offside(p: { x: number; y: number; z: number }, { eye, target, fov }: CameraSpec, aspect: number, more = 0): -1 | 0 | 1 {
  if (!eye || !target || !fov) return 0;
  const [fx, fy, fz] = [target.x - eye.x, target.y - eye.y, target.z - eye.z];
  const flat = Math.hypot(fx, fy);
  const far = Math.hypot(flat, fz);
  if (flat === 0) return 0;
  const [dx, dy, dz] = [p.x - eye.x, p.y - eye.y, p.z - eye.z];
  const across = (dy * fx - dx * fy) / flat;
  const depth = Math.max(1, (dx * fx + dy * fy + dz * fz) / far);
  const x = across / (depth * Math.tan((fov * Math.PI) / 360) * aspect);
  return x < -SEEN ? -1 : x > SEEN + more ? 1 : 0;
}
