/**
 * The kit's additions the rounds are written against (docs/live/KIT_3D.md): props, worlds, light, puffs, and what a
 * character's body can do. Types only. The kit's own types take this file's place once it has them; until then every
 * addition is optional where it is called (RoundKit, RoundPlayer in types.ts).
 */
export type PropId =
  | 'arch' | 'swiper' | 'ball' | 'railing' | 'flag' | 'tree-round' | 'tree-tall' | 'tree-pine' | 'rock' | 'bush'
  | 'loco' | 'wagon' | 'rails' | 'wall' | 'snowball' | 'snowman' | 'snowman-hat' | 'lantern' | 'fir-a' | 'fir-b' | 'heap' | 'bank';
export interface PropSpot { x: number; y: number; z?: number; turn?: number; tilt?: number; roll?: number; scale?: number; squash?: number; tint?: string }
/** One instanced draw per material (and one more for an outline). */
export interface PropBatch { readonly capacity: number; set(i: number, at: PropSpot | null): void; commit(count: number): void; dispose(): void }
export type WorldId = 'arena' | 'track' | 'snow';
export interface World {
  readonly id: WorldId;
  /** Hidden and not updated when off; its programs are compiled by view.warmUp() all the same. */
  setActive(on: boolean): void;
  update(dt: number, now: number): void;
  dispose(): void;
}
export type BurstKind = 'dust' | 'snow' | 'chips' | 'paper';
/** Added to Kit. */
export interface MotionKit {
  /** The files of a world's props; false: not loaded, the round plays without them. */
  loadProps(set: 'track' | 'snow'): Promise<boolean>;
  createProps(id: PropId, capacity: number, o?: { outline?: boolean; shadow?: number }): PropBatch;
  /** The world the camera, the boss and the light belong to now (replaces arenas[0]). */
  setWorld(id: WorldId): void;
  setLight(look: 'day' | 'arena' | 'dusk', seconds?: number): void;
  burst(kind: BurstKind, at: { x: number; y: number; z?: number }, n: number, o?: { speed?: number; up?: number; tint?: string }): void;
}
/** Added to Player. */
export interface Motion {
  /** Metres a second as drawn: the run's rate, lean and dust follow from it. */
  setSpeed(unitsPerS: number): void;
  setBody(b: { spin?: number; lean?: number; roll?: number; squash?: number; alpha?: number }): void;
  /** Plays `pose` with the arms and chest over whatever the legs do; null lets go. */
  playUpper(pose: string | null, rate?: number): void;
}
