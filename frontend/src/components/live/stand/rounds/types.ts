/**
 * A movement round as a plug-in of the two screens that show the class (the projector's scene.ts, the phone's
 * phone/scene3d.ts). The screen keeps the kit, the roster, the ice, the counts, the timer and everyone's walking; the
 * round draws what is its own: the boss, the floor or the course, the falls, the moment of the answer. One object per
 * kind serves both screens: `side` says which. Types only, so nothing here brings three.js along.
 *
 * The order in a frame: `change` (a new state came) → `frame` → `actor` for each character → `camera`.
 */
import type { MoveKind, Pose as EntityPose, RoundEvent, StandHello, StandState, WorldId } from '../../../../lib/live/move';
import type { Arena, Boss, BossBody, BossKind, CameraSpec, Kit, Player, Pose, View } from '../../../../lib/live/three';

export type RoundId = MoveKind;
export type Side = 'projector' | 'phone';

/** How a new `state` plays, given the one before it (plan.ts changeOf). */
export type RoundChange =
  /** A new question: everything whole, the answers named. */
  | 'question'
  /** The countdown is over. */
  | 'open'
  /** The result just came: play it. */
  | 'reveal'
  /** A result already played (a reload, a reconnect): draw it as it is, no film. */
  | 'late'
  /** The round lets everyone go: `res.back` are back. */
  | 'back'
  /** Anything else: draw as it is. */
  | 'still';

/** Data only: the hosts, the phone, the setup page and tests read it without the 3D. */
export interface RoundKind {
  id: RoundId;
  /** The world it is played in; 'arena' is the floor with the zones and the stage. */
  world: WorldId;
  words: RoundWords;
  /** The phone's second control: none ('stick') or the round button ('throw'). */
  control: 'stick' | 'throw';
  /** A battle: the first hit lands on the boss's bar this long after the blow, ms. */
  hitsAfterMs: number;
  /** Loaded on demand: the only part that may touch the kit. Rejects: the board plays without the picture. */
  load(): Promise<RoundPlay>;
}

export interface RoundPlay {
  scene(ctx: RoundCtx): RoundScene;
  /** The phone without WebGL. null: the flat view (phone/sprites.ts) already draws this round itself. */
  flat: FlatRound | null;
}

export interface RoundWords {
  /** On the setup page and the card of a full game. */
  name: string;
  /** Over the question on the projector. A battle puts «Мини-игра.» before it. */
  board: string;
  /** On the phone's question card; '' for none. */
  badge: string;
  /** The phone's first-touch hint, and the same for a keyboard. */
  first: string;
  keys: string;
  /** Under the field: where the player's answer is now; null: nothing chosen yet. */
  here(option: number | null, letters: readonly string[]): string;
  /** While the player is held; '' where the round never holds anyone. */
  down: string;
  /** The result of a player without an answer. */
  missed: string;
  counted(right: number, of: number): { before: string; n: string; after: string };
  nobody: string;
}

/** What the screen lends to a round: one object for the life of the scene. */
export interface RoundCtx {
  readonly side: Side;
  readonly kit: Kit;
  readonly view: View;
  /** The floor with the zones and the stage. It stands (hidden) while another world is on. */
  readonly arena: Arena;
  readonly boss: Boss & BossBody;
  readonly bossKind: BossKind;
  /** A battle's mini-game (docs/live/MODE_MIXED.md): everyone who fell comes back, nobody stays a ghost. */
  readonly mixed: boolean;
  /** The viewer asked for less motion (prefers-reduced-motion). */
  readonly calm: boolean;
  readonly hello: StandHello;
  /** The characters drawn now: those the room has placed. */
  readonly actors: ReadonlyMap<number, ActorView>;
  /** The phone's own character. */
  readonly you: number | null;
  serverNow(): number | null;
  /** The kit's second of a room ms. */
  kitAt(roomMs: number): number;
  /** The share of the screen's height a second row of answers takes under the projector's board; 0: they are in one. */
  second(): number;
  readonly letters: readonly string[];
  readonly colours: readonly string[];
  /** The screen plays it (a sound, a buzz): cues.ts. */
  cue(name: RoundCue, n?: number): void;
}

/** The moments of a round that are heard. */
export type RoundCue =
  // every kind: the start, the last seconds, zero, the blow, the right ones cheer, the first ghost rises, all is back
  | 'start' | 'warn' | 'zero' | 'blow' | 'cheer' | 'rise' | 'back'
  // the boss roars or reels
  | 'roar' | 'stun'
  | 'hit' | 'bounce' | 'throw' | 'land' | 'lob' | 'buried' | 'tip' | 'snowman' | 'burst' | 'train';

export interface ActorView {
  readonly id: number;
  readonly player: Player;
  /** As drawn in the last frame. */
  readonly x: number;
  readonly y: number;
  /** Map units a second, eased. */
  readonly speed: number;
  readonly flags: number;
  /** The answer it stands on, -1: none. */
  readonly zone: number;
  /** Kit second its F_CAUGHT rose (a hit), -1: none yet. */
  readonly hitAt: number;
  /** 0…1, the same for a character on every screen. */
  readonly seed: number;
}

/** How one character is drawn in one frame. The screen fills it (a walk, a run, standing) and reuses it. */
export interface ActorDraw {
  x: number;
  y: number;
  z: number;
  pose: Pose;
  /** null: it keeps looking where it looked. */
  facing: number | null;
  ghost: boolean;
  /** The battle's ice may form on it now: false while it falls or flies (it forms when the character is back). */
  ice: boolean;
  /** Radians about the hips. */
  spin: number;
  lean: number;
  roll: number;
  squash: number;
  alpha: number;
  rate: number;
  upper: Pose | null;
  hidden: boolean;
  /** It is where something else is drawn too (a heap over it): never moved aside in a crowd, the others make room. */
  rooted: boolean;
}

export interface RoundFrame {
  dt: number;
  now: number;
  /** The kit second this frame is drawn at (now + dt): compare every moment with it. */
  at: number;
  /** Room ms at `at`, null before the first pong. */
  t: number | null;
  state: StandState | null;
  poses: ReadonlyMap<number, EntityPose>;
}

export interface RoundScene {
  /**
   * Settles when the round's world and models are in the scene (hidden): the screen compiles their programs then, and
   * the round enters only after it. Rejects: the board plays without the picture.
   */
  readonly ready?: Promise<unknown>;
  /** The kind comes on with this state, which is drawn completely. `late`: in the middle of it (a reload): no film. */
  enter(st: StandState, late: boolean): void;
  /** Every later state while the kind is on. */
  change(what: RoundChange, st: StandState, prev: StandState | null): void;
  /** Before the characters: the boss, the props, the timed moments. */
  frame(f: RoundFrame): void;
  /** `out` comes in as the screen would draw the character; true: the round changed it. */
  actor(a: ActorView, pose: EntityPose, f: RoundFrame, out: ActorDraw): boolean;
  /** The room's events: a catch, a volley of snowballs. */
  event(e: RoundEvent): void;
  /** The phone's round button was pressed for this option: drawn at once, the room hears of it a moment later. */
  press?(option: number): void;
  /** null: the screen's own camera (the whole arena on the projector, behind the own character on the phone). */
  camera(f: RoundFrame, band: Band): CameraSpec | null;
  /**
   * The blow of this result, kit second: the board, the pills and the phone's card wait for the first frame drawn at or
   * after it. Known by the time `change('reveal')` returns; null in a reveal means there is nothing to wait for (seen
   * late, a round that did not count).
   */
  blowAt(): number | null;
  /** The picture after the blow has been drawn at least once: `back` waits for it (a slow projector). */
  settled(at: number): boolean;
  /** A battle: the class's blow lands on the boss. true: the round draws the boss itself from here on. */
  bossBlow(defeated: boolean): boolean;
  /** Where an answer stands in the world, map units: the phone points to those outside its picture. None: it has a map for it. */
  answerAt?(option: number): { x: number; y: number; z: number } | null;
  /** The kind goes off: what it borrowed (the boss, the arena) is left as it was found. */
  leave(): void;
  dispose(): void;
}

/** The free part of the screen between the board and the bottom: shares of the height from the top. */
export interface Band {
  top: number;
  bottom: number;
  /** The canvas's width over its height. */
  aspect: number;
}

export interface FlatRound {
  /** The part of the map on the screen: its centre and its width. */
  view(st: StandState, me: { x: number; y: number }): { x: number; y: number; w: number };
  /** Under the characters and over them, in map units. `t`: room ms; `poses`: everyone as drawn in this frame. */
  under(c: CanvasRenderingContext2D, st: StandState, t: number, poses: ReadonlyMap<number, EntityPose>): void;
  over(c: CanvasRenderingContext2D, st: StandState, t: number, poses: ReadonlyMap<number, EntityPose>): void;
  event(e: RoundEvent, t: number): void;
  /** Where a character is on its way through the air or on the ground; null, or no such part: as the room has it. */
  actor?(id: number, p: EntityPose, st: StandState, t: number): FlatActor | null;
  /** Where an answer is across the map in the last frame. None: the round keeps the letters in the picture itself. */
  answerX?(option: number): number | null;
}

/** A character of the flat view while the round moves it: map units, its turn about the hips in radians. */
export interface FlatActor {
  x: number;
  y: number;
  z: number;
  turn: number;
  ghost: boolean;
}
