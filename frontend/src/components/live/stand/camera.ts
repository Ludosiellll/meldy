/**
 * The projector's camera over the arena: the still view of the whole floor between the board and the buttons, and the
 * small moves the run round makes from it: a push in as the seconds run out, a step towards the right zone. A move is a
 * share of the way to a point: that point keeps its place on the screen and everything grows round it. Pure but for the
 * view it asks for the still fit; no allocation per frame; the same at any frame rate.
 */
import type { CameraPlace, CameraSpec, MoveMap, View } from '../../../lib/live/three';
import type { Band } from './rounds/types';

/**
 * How steeply it looks down at the arena, degrees. Six answers take two rows of pills: at 44 the far zones' signs stand
 * clear of the second one, at 47 and 50 it covers the top half of their words.
 */
export const TILT = 44;

/** The whole arena in the free part of the screen. */
export function arenaSpec(map: MoveMap, band: Band): CameraSpec {
  return { arena: map, margins: { top: band.top, bottom: 1 - band.bottom, left: 0.01, right: 0.01 }, tilt: TILT };
}

/** ω·T of a critically damped spring that has done 95 % of its way at T. */
const SETTLED = 4.74;
const AXES = 6;

export class ProjectorCam {
  private still: CameraPlace | null = null;
  private readonly fitted: Band = { top: NaN, bottom: NaN, aspect: NaN };
  /** How far the eye (x, y, z) and the point it looks at (x, y, z) are from the still view, and how fast they move. */
  private readonly off = new Float64Array(AXES);
  private readonly speed = new Float64Array(AXES);
  private readonly goal = new Float64Array(AXES);
  private readonly shot: CameraPlace = { eye: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 }, fov: 38, shift: { x: 0, y: 0 } };

  /** The still view for this screen: asked for again only when the screen's shape changes. */
  fit(view: Pick<View, 'framing'>, map: MoveMap, band: Band): void {
    const f = this.fitted;
    if (this.still && f.top === band.top && f.bottom === band.bottom && f.aspect === band.aspect) return;
    Object.assign(f, band);
    this.still = view.framing(arenaSpec(map, band));
  }

  /** Back in the still view at once: a round begins. */
  reset(): void {
    this.off.fill(0);
    this.speed.fill(0);
  }

  /**
   * The camera of this frame, on its way to the share `k` of the distance to a point of the floor (null: along its own
   * axis), nearly there in `seconds`. The object is reused.
   */
  frame(dt: number, k: number, to: { x: number; y: number } | null, seconds: number): CameraPlace {
    const { still, off, speed, goal, shot } = this;
    if (!still) return shot;
    const { eye, target } = still;
    const at = to ?? target;
    goal[0] = (at.x - eye.x) * k;
    goal[1] = (at.y - eye.y) * k;
    goal[2] = (0 - eye.z) * k;
    goal[3] = (at.x - target.x) * k;
    goal[4] = (at.y - target.y) * k;
    goal[5] = (0 - target.z) * k;
    const w = SETTLED / seconds;
    const step = Math.max(0, dt);
    const fade = Math.exp(-w * step);
    for (let i = 0; i < AXES; i++) {
      const e = off[i] - goal[i];
      const c = speed[i] + w * e;
      off[i] = goal[i] + (e + c * step) * fade;
      speed[i] = (speed[i] - w * c * step) * fade;
    }
    shot.eye.x = eye.x + off[0];
    shot.eye.y = eye.y + off[1];
    shot.eye.z = eye.z + off[2];
    shot.target.x = target.x + off[3];
    shot.target.y = target.y + off[4];
    shot.target.z = target.z + off[5];
    shot.fov = still.fov;
    shot.shift = still.shift;
    return shot;
  }
}
