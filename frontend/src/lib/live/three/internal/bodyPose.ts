/**
 * What one body shows this frame: its clip over the pose that was on screen at the last switch, and over that a second
 * clip for the joints from the spine up. Fading from the drawn pose, not from the old clip, is what lets a switch be cut
 * short by another one without a jump.
 */
import { PoseMachine, UpperPose } from '../pose';
import { MAX_JOINTS, mixPose, newPose, POSE_STRIDE, readPose, writeMatrices, type Rig } from './rig';

/** The two layers put together, for the player being written. */
const _shown = new Float32Array(MAX_JOINTS * POSE_STRIDE);

export class BodyPose {
  readonly machine: PoseMachine;
  readonly upper: UpperPose;
  private readonly body: Float32Array;
  private readonly bodyFrom: Float32Array;
  private readonly arms: Float32Array;
  private readonly armsFrom: Float32Array;
  private switches = -1;
  private starts = 0;
  /** The second layer was on screen in the last frame. */
  private armed = false;

  constructor(
    private readonly rig: Rig,
    phase: number,
  ) {
    this.machine = new PoseMachine(rig.clips, phase);
    this.upper = new UpperPose(rig.clips);
    this.body = newPose(rig);
    this.bodyFrom = newPose(rig);
    this.arms = newPose(rig);
    this.armsFrom = newPose(rig);
  }

  step(dt: number): void {
    this.machine.step(dt);
    this.upper.step(dt);
  }

  /** The joints' matrices of this moment, at `out[at…]`. */
  write(out: Float32Array, at: number): void {
    const { rig, machine, upper, body, bodyFrom, arms, armsFrom } = this;
    if (upper.starts !== this.starts) {
      this.starts = upper.starts;
      armsFrom.set(this.armed ? arms : body);
    }
    // a body never drawn before has nothing to fade from
    const first = this.switches < 0;
    if (machine.switches !== this.switches) {
      this.switches = machine.switches;
      bodyFrom.set(body);
    }
    readPose(rig, machine.frame, body);
    const w = machine.weight;
    if (first) bodyFrom.set(body);
    else if (w < 1) mixPose(bodyFrom, body, w, body);
    const hold = upper.weight;
    this.armed = hold > 0;
    if (!this.armed) {
      writeMatrices(rig, body, out, at);
      return;
    }
    readPose(rig, upper.frame, arms);
    if (upper.taken < 1) mixPose(armsFrom, arms, upper.taken, arms);
    mixPose(body, arms, hold, _shown, rig.upper);
    writeMatrices(rig, _shown, out, at);
  }
}
