/** «Полоса препятствий»: a race over a course to the gates of the answers (docs/live/MODE_TRACK.md). */
import type { RoundPlay } from '../types';
import { flat } from './flat';
import { TrackScene } from './scene';

export const track: RoundPlay = { scene: (ctx) => new TrackScene(ctx), flat };
