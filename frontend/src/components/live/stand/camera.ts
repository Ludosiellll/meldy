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
/** The eye (x, y, z), the point it looks at (x, y, z), the lens's shift (x, y). */
const AXES = 8;

export class ProjectorCam {
  /** The still view, by axes; none yet: `fitted.top` is NaN. */
  private readonly still = new Float64Array(AXES);
  private readonly fitted: Band = { top: NaN, bottom: NaN, aspect: NaN };
  /** How far the camera is from the still view, and how fast it moves. */
  private readonly off = new Float64Array(AXES);
  private readonly speed = new Float64Array(AXES);
  private readonly goal = new Float64Array(AXES);
  private readonly shot: CameraPlace = { eye: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 }, fov: 38, shift: { x: 0, y: 0 } };

  /**
   * The still view for this screen: asked for again only when its free part changes (another window, a question with a
   * second row of answers). The camera then goes there with its next move.
   */
  fit(view: Pick<View, 'framing'>, map: MoveMap, band: Band): void {
    const { fitted: f, still, off } = this;
    if (f.top === band.top && f.bottom === band.bottom && f.aspect === band.aspect) return;
    const first = Number.isNaN(f.top);
    Object.assign(f, band);
    const { eye, target, shift, fov } = view.framing(arenaSpec(map, band));
    [eye.x, eye.y, eye.z, target.x, target.y, target.z, shift.x, shift.y].forEach((v, i) => {
      if (!first) off[i] += still[i] - v;
      still[i] = v;
    });
    this.shot.fov = fov;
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
    const x = to ? to.x : still[3];
    const y = to ? to.y : still[4];
    for (let i = 0; i < 6; i++) goal[i] = ((i % 3 === 0 ? x : i % 3 === 1 ? y : 0) - still[i]) * k;
    const w = SETTLED / seconds;
    const step = Math.max(0, dt);
    const fade = Math.exp(-w * step);
    for (let i = 0; i < AXES; i++) {
      const e = off[i] - goal[i];
      const c = speed[i] + w * e;
      off[i] = goal[i] + (e + c * step) * fade;
      speed[i] = (speed[i] - w * c * step) * fade;
    }
    shot.eye.x = still[0] + off[0];
    shot.eye.y = still[1] + off[1];
    shot.eye.z = still[2] + off[2];
    shot.target.x = still[3] + off[3];
    shot.target.y = still[4] + off[4];
    shot.target.z = still[5] + off[5];
    shot.shift.x = still[6] + off[6];
    shot.shift.y = still[7] + off[7];
    return shot;
  }
}
