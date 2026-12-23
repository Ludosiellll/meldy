/**
 * What a player's body is doing, frame by frame. Pure: no three.js, no allocation per frame.
 *
 * The clips are baked once at load, one row per 1/30 s (internal/rig.ts). A pose machine only keeps time: which clip is
 * playing, where in it, and how much of the pose that was on screen at the last switch is still showing. The kit copies
 * that pose when `switches` changes and fades from the copy, so cutting a fade short never makes a limb jump.
 */

export type Pose =
  | 'idle'
  | 'run'
  | 'jump'
  | 'fall'
  | 'cheer'
  | 'hit'
  | 'lie'
  | 'wave'
  | 'sprint'
  | 'jog'
  | 'land'
  | 'getup'
  | 'taunt'
  | 'ready'
  | 'throw'
  | 'nod';

export const POSES: readonly Pose[] = [
  'idle',
  'run',
  'jump',
  'fall',
  'cheer',
  'hit',
  'lie',
  'wave',
  'sprint',
  'jog',
  'land',
  'getup',
  'taunt',
  'ready',
  'throw',
  'nod',
];

/**
 * - `loop`: plays round and round;
 * - `once`: plays once, then goes back to the last looping pose asked for (a run or idle asked during a hit waits);
 * - `hold`: plays once and stays on its last frame until another pose is asked for.
 */
export type PoseEnd = 'loop' | 'once' | 'hold';

export interface PoseClip {
  /** The KayKit clip's name. */
  clip: string;
  end: PoseEnd;
  /** The clip to play when the file has none of that name (the clips packed before the new games). */
  or?: string;
  /** Seconds into the clip where a `once` pose starts: the wind-up of a throw is longer than a game can wait. */
  from?: number;
  /** A run asked meanwhile cuts this `once` pose short: feet must not slide through a landing. */
  soft?: true;
}

export const POSE_CLIPS: Readonly<Record<Pose, PoseClip>> = {
  idle: { clip: 'Idle', end: 'loop' },
  run: { clip: 'Running_A', end: 'loop' },
  jump: { clip: 'Jump_Full_Short', end: 'once' },
  fall: { clip: 'Jump_Idle', end: 'loop' },
  cheer: { clip: 'Cheer', end: 'loop' },
  hit: { clip: 'Hit_B', end: 'once' },
  lie: { clip: 'Death_A', end: 'hold' },
  wave: { clip: 'Interact', end: 'loop' },
  sprint: { clip: 'Running_C', or: 'Running_A', end: 'loop' },
  jog: { clip: 'Running_B', or: 'Running_A', end: 'loop' },
  land: { clip: 'Jump_Land', or: 'Hit_B', end: 'once', soft: true },
  getup: { clip: 'Lie_StandUp', or: 'Hit_B', end: 'once' },
  taunt: { clip: 'Taunt', or: 'Cheer', end: 'loop' },
  ready: { clip: 'Unarmed_Idle', or: 'Idle', end: 'loop' },
  throw: { clip: 'Throw', or: 'Interact', end: 'once', from: 0.42 },
  nod: { clip: 'Hit_A', or: 'Hit_B', end: 'once', soft: true },
};

/** Frames baked per second of a clip. */
export const BAKE_FPS = 30;
/**
 * How long a switch blends the old pose into the new clip, in seconds; into and out of a run it has its own pace, and
 * between lying and standing it takes longer: the head has two metres to go.
 */
export const FADE_S = 0.15;
export const FADE_INTO_RUN_S = 0.14;
export const FADE_OUT_OF_RUN_S = 0.2;
export const FADE_LYING_S = 0.3;
/** How fast a second pose for the arms and chest comes in, and how long it takes to let go. */
export const UPPER_IN_S = 0.08;
export const UPPER_OUT_S = 0.2;

/** The clips of a character on the move. They are in step with each other, so one takes over where another is. */
export type Gait = 'run' | 'jog' | 'sprint';

export function isGait(pose: Pose): pose is Gait {
  return pose === 'run' || pose === 'jog' || pose === 'sprint';
}

/** Where a clip's frames are in the baked rows. */
export interface BakedClip {
  /** Row of the clip's first frame. */
  row: number;
  /** Rows the clip has: ceil(duration × BAKE_FPS) + 1 (the last one is the clip's end, the first again for a loop). */
  rows: number;
  duration: number;
}

/** Rows a clip of this length needs. */
export function bakedRows(duration: number): number {
  return Math.max(1, Math.ceil(duration * BAKE_FPS - 1e-6)) + 1;
}

/** The baked frame (row + fraction) to show `t` seconds into a clip. Loops wrap; the rest stop on the last frame. */
export function clipFrame(clip: BakedClip, t: number, loop: boolean): number {
  const d = clip.duration;
  let local: number;
  if (loop) {
    local = d > 0 ? t - Math.floor(t / d) * d : 0;
  } else {
    local = t < 0 ? 0 : t > d ? d : t;
  }
  let f = local * BAKE_FPS;
  const last = clip.rows - 1 - 1e-3;
  if (f > last) f = last;
  return clip.row + f;
}

export function smoothstep(k: number): number {
  const u = k < 0 ? 0 : k > 1 ? 1 : k;
  return u * u * (3 - 2 * u);
}

/** `cut`: the old pose has not come to its end. */
function fadeSeconds(from: Pose, to: Pose, cut: boolean): number {
  if (from === 'lie' || to === 'getup' || (from === 'getup' && cut)) return FADE_LYING_S;
  if (isGait(to)) return isGait(from) ? FADE_OUT_OF_RUN_S : FADE_INTO_RUN_S;
  return isGait(from) ? FADE_OUT_OF_RUN_S : FADE_S;
}

/** One player's pose over time. */
export class PoseMachine {
  /** The pose being shown. */
  pose: Pose = 'idle';
  /** Seconds into the shown pose's clip. */
  t = 0;
  /** Clip seconds per real second. */
  rate = 1;
  /** The looping pose to go back to after a `once` pose. */
  base: Pose = 'idle';
  /** Counts the switches: when it changes, the pose on screen is the one to fade from. */
  switches = 0;
  /** Seconds of the fade in all, and left (0: the clip alone). */
  private fade = 0;
  private left = 0;

  constructor(
    private readonly clips: Readonly<Record<Pose, BakedClip>>,
    /** Where loops start, 0…1 of the clip: a crowd neither breathes nor runs in step. */
    private readonly phase = 0,
  ) {
    this.t = phase * clips.idle.duration;
  }

  /** True while a `once` pose has not reached its end. */
  get busy(): boolean {
    return POSE_CLIPS[this.pose].end === 'once' && this.t < this.clips[this.pose].duration;
  }

  set(next: Pose): void {
    const end = POSE_CLIPS[next].end;
    if (end === 'loop') {
      this.base = next;
      if (this.pose === next) return;
      // a fall cannot wait for a hit to end: the floor is gone
      const cuts = next === 'fall' || (isGait(next) && POSE_CLIPS[this.pose].soft === true);
      if (this.busy && !cuts) return;
    } else if (next === this.pose && (end === 'hold' || this.busy)) {
      return;
    }
    this.switchTo(next);
  }

  step(dt: number): void {
    if (!(dt > 0)) return;
    this.t += dt * this.rate;
    if (this.left > 0) this.left = Math.max(0, this.left - dt);
    if (POSE_CLIPS[this.pose].end === 'once' && this.t >= this.clips[this.pose].duration) this.switchTo(this.base);
  }

  /** The baked frame of the shown clip. */
  get frame(): number {
    return clipFrame(this.clips[this.pose], this.t, POSE_CLIPS[this.pose].end === 'loop');
  }

  /** How far the shown clip has taken over from the pose at the last switch, 0…1. */
  get weight(): number {
    return this.left > 0 ? smoothstep(1 - this.left / this.fade) : 1;
  }

  /** How far through the clip, 0…1 (a run's footfalls are counted by it). */
  get turn(): number {
    const d = this.clips[this.pose].duration;
    return d > 0 ? this.t / d - Math.floor(this.t / d) : 0;
  }

  private switchTo(next: Pose): void {
    const turn = this.turn;
    const cut = this.busy;
    const duration = this.clips[next].duration;
    // the runs share their step: the feet go on from where they are
    if (isGait(this.pose) && isGait(next)) this.t = turn * duration;
    else if (POSE_CLIPS[next].end === 'loop') this.t = this.phase * duration;
    else this.t = POSE_CLIPS[next].from ?? 0;
    this.fade = this.left = fadeSeconds(this.pose, next, cut);
    this.pose = next;
    this.switches++;
  }
}

/**
 * A second pose for the joints from the spine up, over whatever the legs do: a throw on the run. A `once` pose lets go
 * by itself at its end; asking for the same pose again every frame does not start it again until it was let go (null).
 */
export class UpperPose {
  pose: Pose | null = null;
  t = 0;
  rate = 1;
  /** Counts the starts: when it changes, the pose on screen is the one to fade from. */
  starts = 0;
  private asked: Pose | null = null;
  /** 0…1: how far the pose has come in, before the easing. */
  private k = 0;
  /** Seconds since the last start, for the fade between two upper poses. */
  private since = 0;

  constructor(private readonly clips: Readonly<Record<Pose, BakedClip>>) {}

  play(pose: Pose | null, rate = 1): void {
    if (pose === this.asked) {
      if (pose !== null) this.rate = rate;
      return;
    }
    this.asked = pose;
    if (pose === null) return;
    this.pose = pose;
    this.t = POSE_CLIPS[pose].from ?? 0;
    this.rate = rate;
    this.since = 0;
    this.starts++;
  }

  step(dt: number): void {
    if (!(dt > 0) || this.pose === null) return;
    this.t += dt * this.rate;
    this.since += dt;
    const over = POSE_CLIPS[this.pose].end === 'once' && this.t >= this.clips[this.pose].duration - UPPER_OUT_S * this.rate;
    if (this.asked === null || over) {
      this.k -= dt / UPPER_OUT_S;
      if (this.k <= 0) {
        this.k = 0;
        this.pose = null;
      }
    } else {
      this.k = Math.min(1, this.k + dt / UPPER_IN_S);
    }
  }

  get frame(): number {
    const pose = this.pose ?? 'idle';
    return clipFrame(this.clips[pose], this.t, POSE_CLIPS[pose].end === 'loop');
  }

  /** How much of the upper body it holds, 0…1. */
  get weight(): number {
    return smoothstep(this.k);
  }

  /** How far it has taken over from the upper pose it replaced, 0…1. */
  get taken(): number {
    return smoothstep(this.since / UPPER_IN_S);
  }
}
