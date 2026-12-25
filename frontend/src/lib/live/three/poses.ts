/**
 * The heroes and the bosses as pictures, for every screen that draws no 3D scene: the battle's phone, the challenge by a
 * link, the duel, the flat projector (components/live/art). No three.js here: scripts/game-kit.mjs poses renders them
 * from the kit, one file a pose, so a phone loads only what it shows (5-12 KB each, docs/live/KIT_3D.md §6).
 *
 * A hero's picture is two halves, as a thumbnail's (thumbs.ts): the hero in white clothes and the mask of the clothes. A
 * boss's is one square. Every pose stands on the same spot of its square. The folder is one of game/thumbs/, which nginx
 * lets a browser keep for a year.
 */
import type { BodyId, HatId } from '../types';
import { BODY_OPTIONS } from './look';
import { POSES_DIR } from './poses.gen';
import type { BossKind } from './types';

/** Side of a hero's square and of a boss's, px. */
export const HERO_PX = 224;
export const BOSS_PX = 264;

/** Standing; fists up; knocked back; in the air, fists up. */
export const HERO_POSES = ['idle', 'happy', 'hurt', 'leap'] as const;
export type HeroPose = (typeof HERO_POSES)[number];

/** The battle's three phases, then a hit, the roar, the fall and lying down. */
export const BOSS_POSES = ['calm', 'angry', 'furious', 'hurt', 'roar', 'tip', 'down'] as const;
export type BossPose = (typeof BOSS_POSES)[number];

/** The hats drawn: the wardrobe's. The kit's own three wait for the database (rules.ts KIT_HATS_ON). */
export const HERO_HATS: readonly HatId[] = ['none', 'cap', 'beanie', 'phones', 'flower', 'antenna', 'bow', 'crown', 'grad', 'horns'];

const url = (name: string) => `${import.meta.env.BASE_URL ?? '/'}game/thumbs/${POSES_DIR}/${name}.webp`;

/** A look saved with a part that is not drawn shows the first body, or no hat. */
export function heroPoseUrl(body: BodyId, hat: HatId, pose: HeroPose): string {
  const { model } = BODY_OPTIONS.find((b) => b.id === body) ?? BODY_OPTIONS[0];
  return url(`${model}-${HERO_HATS.includes(hat) ? hat : 'none'}-${pose}`);
}

export function bossPoseUrl(kind: BossKind, pose: BossPose): string {
  return url(`boss-${kind}-${pose}`);
}

/** The block of ice that stands round a frozen hero, on the hero's square. */
export const iceUrl = () => url('ice');
