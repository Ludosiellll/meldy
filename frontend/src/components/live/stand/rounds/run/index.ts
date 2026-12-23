/**
 * The run round, in both its kinds: «Встань на ответ» and «Убеги от Дедлайна» (the same floor and the same end, with
 * the boss hunting the class until two seconds before zero).
 */
import type { RoundPlay } from '../types';
import { Pack } from './pack';
import { RunScene } from './scene';

/** The phone's flat view draws the arena, the falls and the ghosts of this round itself (phone/sprites.ts). */
export const stand: RoundPlay = { scene: (ctx) => new RunScene(ctx, null), flat: null };
export const chase: RoundPlay = { scene: (ctx) => new RunScene(ctx, new Pack(ctx)), flat: null };
