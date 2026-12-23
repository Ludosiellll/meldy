/** «Снежки»: the class loads the wagon of its answer with snowballs (docs/live/MODE_SNOW.md). */
import type { RoundPlay } from '../types';
import { FlatSnow } from './flat';
import { SnowScene } from './scene';

export const snow: RoundPlay = { scene: (ctx) => new SnowScene(ctx), flat: new FlatSnow() };
