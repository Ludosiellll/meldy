/** «Снежки»: not drawn yet, so its rounds play on the board alone (registry.ts: a kind whose load rejects). */
import type { RoundPlay } from '../types';

export function load(): Promise<RoundPlay> {
  return Promise.reject(new Error('live: the snow round has no picture'));
}
