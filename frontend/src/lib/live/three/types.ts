/**
 * The public shapes of the 3D kit (docs/live/KIT_3D.md). Types only: importing them costs nothing at run time.
 * Units are the server's map units (docs/live/MOVE.md: 1600 × 900, +y down the map) and seconds.
 */
import type { ArenaShape, MoveMap } from './arenaPlan';
import type { PlayerLook } from './look';
import type { Pose } from './pose';
import type { SnowWorld } from './worlds/snow';
import type { TrackWorld } from './worlds/track';

export type BossKind = 'skeleton' | 'clock';
export type BossPhase = 'idle' | 'warn' | 'stomp' | 'point' | 'roar' | 'stunned' | 'chase';

export interface Player extends Motion {
  readonly look: PlayerLook;
  readonly name: string;
  /** The pose being shown (a `once` pose returns to the last looping one by itself). */
  readonly pose: Pose;
  /**
   * idle, run, cheer, fall, wave loop; jump and hit play once and return to the last looping pose asked for
   * (asking for run every frame during a hit does not cut it short); lie plays once and stays down. Asking for the
   * pose already shown changes nothing. `rate`: how fast its clip plays (a slow run has its own pace already: setSpeed).
   */
  setPose(pose: Pose, rate?: number): void;
  /** A see-through blue ghost that floats; its name tag fades. */
  setGhost(on: boolean): void;
  /**
   * The player's phone is away (the room's F_AWAY): the name tag fades as a ghost's does. The body is drawn as usual: a
   * see-through body for one player would need a sorted transparent pass of its own.
   */
  setAway(on: boolean): void;
  /**
   * The battle's freeze (a mixed game's movement round, docs/live/MODE_MIXED.md): a block of ice grows round the
   * character; off, it breaks into chips. `instant` shows it as it is now (a state seen late), with no growing or
   * breaking. Hidden while the character is a ghost or falls.
   */
  setIce(on: boolean, instant?: boolean): void;
  /**
   * The phone's own character: a white ring with a dark edge round its feet, bigger than everyone's colour ring, shown
   * on any tile and while it is a ghost, so the player finds themselves at a glance.
   */
  setOwn(on: boolean): void;
  /**
   * The player's team (docs/live/CONTRACT.md §13): a ring of its colour round the feet, outside the colour ring, and the
   * name tag drawn in it. null: no team.
   */
  setTeam(hex: string | null): void;
  /** Map angle: 0 faces +y (down the map, towards the viewer), π/2 faces +x. Turns smoothly unless `instant`. */
  setFacing(rad: number, instant?: boolean): void;
  /** Map units; `z` is the height over the floor (negative while falling: see Arena.floorAt). */
  setPosition(x: number, y: number, z?: number): void;
  /** Advances the pose and the turn. The kit does it each frame for you; calling it yourself first is also fine. */
  update(dt: number): void;
  dispose(): void;
}

export interface Boss {
  readonly kind: BossKind;
  readonly phase: BossPhase;
  /** Seconds from setPhase('stomp') to the blow on the floor: start the collapse at kit.now() + this. */
  readonly stompImpactS: number;
  /**
   * idle; warn (rings, glows, threatens); stomp (jumps and hits the floor once, then idle by itself); point (thrusts
   * a fist out at the class once: a round starts; then idle by itself); roar;
   * stunned (the skeleton falls apart and gets up again when the phase changes; the clock reels); chase (runs).
   */
  setPhase(phase: BossPhase): void;
  /**
   * How it runs in a chase: 0 the sprint, 1 the stomp with its fists up, 2 the leaps (the skeleton: the same run,
   * faster or slower). Hunters of one chase get different ones.
   */
  setGait(gait: number): void;
  /**
   * A blow in a chase, played once over the run (a different blow each time); it runs on by itself. `landed`: it has
   * just caught someone, so the blow comes down at once; without it the boss winds up first (a lunge at someone near).
   */
  strike(landed?: boolean): void;
  /** A blow is being dealt. */
  readonly striking: boolean;
  /**
   * Map units. Default: the stage of the world being played (Arena.stage, World.stage). `z` is the height over the
   * floor (a leap, the top of a wall); left out, it stands on what is under it: the arena's stage or the floor.
   */
  setPosition(x: number, y: number, z?: number): void;
  setFacing(rad: number): void;
  update(dt: number): void;
  dispose(): void;
}

/** What a boss does besides its phases. */
export interface BossBody {
  /**
   * Its whole body about the point between its feet, kept until changed. `scale` 0 is out of sight: a copy grows out of
   * a puff. `tilt` leans it forward (negative: it falls on its back), `roll` to its right, radians.
   */
  setBody(b: { scale?: number; tilt?: number; roll?: number }): void;
}

export interface Arena {
  readonly map: MoveMap;
  /** Where the boss stands, map units (the shape's stage; without one y < 0: beyond the far edge); z: the stage's top. */
  readonly stage: { x: number; y: number; z?: number };
  /** The answer shown next to each zone's letter, by zone id (A → «А»); missing ids show the letter only. */
  setZoneLabels(labels: Partial<Record<string, string>>): void;
  /** Zones that take no answer now (a question with fewer options): their tiles go plain and their sign hides. */
  setClosedZones(ids: readonly string[]): void;
  /**
   * Drops every tile outside the zone `correctZoneId` (or the zones, for a question of several right answers), in a
   * ripple from under the stage starting at `tStart` (seconds of kit.now(); default now). The shock ring and the
   * camera's jolt come at `tStart`.
   */
  collapse(correctZoneId: string | readonly string[], tStart?: number): void;
  /** Brings the fallen tiles back up (a quick ripple). */
  restore(): void;
  /** The start of a round: the edges of every open zone light up from the middle outwards, from kit second `at` (default now). */
  lightEdges(at?: number): void;
  /**
   * The last seconds: the rows of tiles tremble one after another between two kit seconds, harder towards the end. The
   * whole floor alike: nothing tells one zone from another. A collapse or a restore ends it.
   */
  tremble(from: number, until: number): void;
  /** The zones' tiles this much brighter (0.12: 12 %), reached in 0.3 s; 0 lets go. */
  brighten(zoneIds: readonly string[], by: number): void;
  /**
   * Height of the floor at a map point, map units: 0 intact, negative while its tile falls. At kit second `at`
   * (default: now, the last update); a slow frame asks for the time it is drawn at.
   */
  floorAt(x: number, y: number, at?: number): number;
  /** kit.now() second the tile under the point starts to drop; Infinity if it stays. */
  fallsAt(x: number, y: number): number;
  update(dt: number): void;
  dispose(): void;
}

/** How an arena is drawn (the projector's look by default; a phone wants smaller signs). */
export interface ArenaLook {
  /** Size of the zones' signs (upright and on the floor) against the projector's, 0.3…1 (default 1). */
  signScale?: number;
}

export interface ViewOptions {
  /** Cap on the pixel ratio (default 1.5). */
  maxPixelRatio?: number;
  /** 'auto' (default) or a pinned level 0…5 (0 best). */
  quality?: 'auto' | number;
  /** A clear background (the thumbnails). */
  transparent?: boolean;
  antialias?: boolean;
  /** Name tag size: 1 = 34 px tall on a 1080-high screen. */
  tagScale?: number;
  /** Instead of `tagScale`: that many CSS pixels tall on any screen (a phone, upright or on its side). */
  tagPx?: number;
  /** Leave out name tags that would overlap others in a crowd (default true): no tag is ever cut by another. */
  tagDeclutter?: boolean;
  /** How high over the feet the name tags sit, metres (default 2.95; a close phone camera wants them lower). */
  tagHeight?: number;
  /** Keep the picture after drawing (screenshots only: it costs speed). */
  preserveDrawingBuffer?: boolean;
  /** Draw at most this many frames a second (0, the default: every animation frame). See View.setMaxFps. */
  maxFps?: number;
}

export interface CameraSpec {
  /** Frames the whole arena of this map in the 3/4 view; margins keep a share of the screen free (0…0.5). */
  arena?: MoveMap;
  margins?: { top?: number; bottom?: number; left?: number; right?: number };
  /** With `arena`: how steeply the camera looks down, degrees over the floor (default 27; 90 is straight down). */
  tilt?: number;
  /** Map units; z is the height. */
  eye?: { x: number; y: number; z: number };
  target?: { x: number; y: number; z: number };
  fov?: number;
  /**
   * With eye and target: moves the picture on the screen without turning the camera (a lens shift), in shares of the
   * view's width (x, to the right) and height (y, down). The phone puts the arena between its cards this way.
   */
  shift?: { x?: number; y?: number };
}

/** Where a camera stands, in full: what View.framing answers and setCamera takes as it is. */
export type CameraPlace = Required<Pick<CameraSpec, 'eye' | 'target' | 'fov'>> & { shift: { x: number; y: number } };

export interface FrameStats {
  frames: number;
  fps: number;
  /** Time between frames (what the eye sees), ms. */
  frameMs: { mean: number; p95: number };
  /** JavaScript time of a frame: your callback, the kit's update, handing the draw calls to the GPU. */
  cpuMs: { mean: number; p95: number };
  drawCalls: number;
  triangles: number;
  /** Quality level now (0 best). */
  quality: number;
  pixelRatio: number;
  width: number;
  height: number;
  players: number;
}

export interface View {
  readonly canvas: HTMLCanvasElement;
  /**
   * Runs the frame loop; `onFrame(dt, now)` runs first in each frame: `dt` the real seconds since the last frame
   * (however slow), `now` the kit's clock before this frame's update (it is drawn at `now + dt`). Pauses by itself
   * while the tab is hidden; a frame after the pause counts from the resume.
   */
  start(onFrame?: (dt: number, now: number) => void): void;
  stop(): void;
  setCamera(spec: CameraSpec): void;
  /**
   * Where the camera would stand for this spec at the canvas's size now, without moving it: a camera that moves (a
   * push towards a zone) starts from the arena's still fit and comes back to it.
   */
  framing(spec: CameraSpec): CameraPlace;
  /** A short jolt of the camera. collapse() does it at the impact already. */
  shake(strength?: number): void;
  /** Compiles every shader and uploads every texture: call before the round so the first frames do not stall. */
  warmUp(): Promise<void>;
  /** 'auto' (default): drops outlines, then effects, then resolution when frames run late. */
  setQuality(level: 'auto' | number): void;
  /**
   * Draws at most `fps` frames a second (0: every animation frame); frames in between are skipped whole (your
   * onFrame too). A weak phone's last resort: 30 steady frames rather than 40 uneven ones.
   */
  setMaxFps(fps: number): void;
  stats(): FrameStats;
  resize(): void;
  dispose(): void;
}

export interface BossOptions {
  /** Height in metres (50 map units each). Default: skeleton 6, clock 6.6. */
  height?: number;
}

export interface LoadOptions {
  /** Load the skeleton boss's model too (the clock needs no file). */
  boss?: BossKind;
}

/** A model of a world's props (props.gen.ts); its size and origin are the file's: standing on the floor, middle at x, y. */
export type PropId =
  | 'arch' | 'arch-wide' | 'swiper' | 'ball' | 'railing' | 'flag' | 'tree-round' | 'tree-tall' | 'tree-pine' | 'rock' | 'bush'
  | 'loco' | 'wagon' | 'wagon-short' | 'load' | 'load-short' | 'rails' | 'wall' | 'snowball' | 'snowman' | 'snowman-hat' | 'lantern' | 'fir-a' | 'fir-b' | 'heap' | 'bank';

/** Where one prop of a batch stands: map units, radians. */
export interface PropSpot {
  x: number;
  y: number;
  /** Height of its foot over the floor. */
  z?: number;
  /** Map angle, as Player.setFacing: 0 faces +y. */
  turn?: number;
  /** Leans its top forward (the way it faces). */
  tilt?: number;
  roll?: number;
  scale?: number;
  /** 0.2: a fifth lower and a tenth wider. */
  squash?: number;
  /** Colours the part of the model that takes a colour (an arch's hoop, a wagon's box); the rest keeps its own. */
  tint?: string;
}

/** Many copies of one prop: one instanced draw (and one more for an outline). */
export interface PropBatch {
  readonly capacity: number;
  /** null: not drawn. Kept until it is set again. */
  set(i: number, at: PropSpot | null): void;
  /** Draws the first `count` spots from the next frame on (default: all). Call after a frame's `set`s. */
  commit(count?: number): void;
  dispose(): void;
}

export type WorldId = 'arena' | 'track' | 'snow';
export type LightLook = 'day' | 'arena' | 'dusk';

/** A place a round is played in. The arena is one too; the track and the yard live in worlds/. */
export interface World {
  readonly id: WorldId;
  /** Where the boss stands, map units; z: the height there (the top of the far wall). */
  readonly stage: { x: number; y: number; z?: number };
  /** The light and the sky it is seen in (setWorld switches them). */
  readonly light: LightLook;
  /** The camera from setWorld until the round sets its own. */
  readonly camera: CameraSpec;
  /** Hidden and not updated when off; its programs are compiled by view.warmUp() all the same. */
  setActive(on: boolean): void;
  update(dt: number, now: number): void;
  dispose(): void;
}

export type BurstKind = 'dust' | 'snow' | 'chips' | 'paper';

export interface BurstOptions {
  /** How fast the pieces fly out, map units a second. */
  speed?: number;
  /** How fast they start upwards, map units a second. */
  up?: number;
  /** Paper: this colour and white in turn. The others: their colour instead of the kind's own. */
  tint?: string;
  /** They start on a circle this wide (map units, a radius) and fly away from its middle. */
  ring?: number;
  /** Size of a piece against the kind's own (default 1). */
  size?: number;
}

/** What the rounds of every kind move besides the characters (docs/live/KIT_3D.md §9). */
export interface MotionKit {
  /** The files of a world's props; false: not loaded, the round plays without them. */
  loadProps(set: 'track' | 'snow'): Promise<boolean>;
  /** Copies of a prop. A prop whose files did not load draws nothing. `shadow`: the radius of its soft shadow, metres. */
  createProps(id: PropId, capacity: number, options?: { outline?: boolean; shadow?: number }): PropBatch;
  /**
   * Builds a world, hidden until setWorld: in the lobby, before view.warmUp(), which compiles it. Loads its props
   * first (without them it has its ground, plates and letters). The second call returns the first one's world.
   */
  createWorld(id: 'track'): Promise<TrackWorld>;
  createWorld(id: 'snow'): Promise<SnowWorld>;
  /** The world the camera, the boss and the light belong to now. The others are hidden. */
  setWorld(id: WorldId): void;
  setLight(look: LightLook, seconds?: number): void;
  /** The last seconds of a round, 0…1: the sky's light goes down by a quarter and the light from behind grows. */
  setTension(k: number): void;
  /** `n` pieces from a map point. Costs nothing once they are gone. */
  burst(kind: BurstKind, at: { x: number; y: number; z?: number }, n: number, options?: BurstOptions): void;
}

/** What a character does besides its pose (crowd.ts). */
export interface Motion {
  /** Map units a second, as drawn: the run's pace, the lean and the dust follow from it. */
  setSpeed(unitsPerS: number): void;
  /**
   * The body's own turns and shape, until the next call (what is left out goes back to 0, `alpha` to 1). Radians about
   * the hips: `lean` forwards, `roll` to its right, `spin` about its long axis. `squash`: that share lower and half of it
   * wider. `alpha`: how solid it is, a ghost by blending, a body as if through a fine mesh; at 0 it is not drawn at all.
   */
  setBody(b: { spin?: number; lean?: number; roll?: number; squash?: number; alpha?: number }): void;
  /**
   * Plays `pose` with the arms and chest over whatever the legs do; null lets go. May be asked every frame: a pose that
   * plays once starts again only after null.
   */
  playUpper(pose: Pose | null, rate?: number): void;
}

export interface Kit extends MotionKit {
  createPlayer(look: PlayerLook, name: string): Player;
  /** The skeleton needs loadKit({ boss: 'skeleton' }) or kit.loadBoss('skeleton') first. */
  createBoss(kind: BossKind, options?: BossOptions): Boss & BossBody;
  loadBoss(kind: BossKind): Promise<void>;
  /**
   * The server's map; `shape` (mode A: the hello's floor and stage) lays the tiles on its grid and the stage in it;
   * `look`: a phone wants smaller signs.
   */
  createArena(map: MoveMap, shape?: ArenaShape, look?: ArenaLook): Arena;
  /** Draws the kit's scene on a canvas. One view per kit. */
  mount(canvas: HTMLCanvasElement, options?: ViewOptions): View;
  /** Seconds since the kit was made, advanced by update (the view's loop does it with the real time between frames). */
  now(): number;
  /** Advances everything by dt seconds, however many; the view's loop calls it. */
  update(dt: number): void;
  /** Frees every GPU resource and the view. */
  dispose(): void;
}
