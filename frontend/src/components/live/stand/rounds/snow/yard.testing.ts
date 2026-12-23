/** The fake context of the rounds' tests with what «Снежки» uses besides: bursts, the light, the shake. */
import { flagsIn, fakeCtx, state } from '../../fakeKit';
import type { Pose, StandState } from '../../../../../lib/live/move';
import type { RoundCtx } from '../types';
import { SnowScene } from './scene';

export const fight = (over: Partial<StandState> = {}): StandState => state({ kind: 'snow', ...over });

/** A scene that has just seen the question laid, in the middle of its opening. */
export async function yard(over: Partial<RoundCtx> = {}, st = fight()) {
  const w = fakeCtx(over);
  const bursts: string[] = [];
  Object.assign(w.ctx.kit, { burst: (kind: string) => void bursts.push(kind), setTension() {} });
  Object.assign(w.ctx.view, { shake() {} });
  /** The snowman in the boss's place: his size, 0: none. */
  const man = { size: 0 };
  const { createWorld } = w.ctx.kit;
  Object.assign(w.ctx.kit, {
    createWorld: async (id: 'snow') =>
      new Proxy(await createWorld(id), { get: (o, name) => (name === 'snowman' ? (size: number) => void (man.size = size) : Reflect.get(o, name)) }),
  });
  const scene = new SnowScene(w.ctx);
  await scene.ready;
  scene.enter(st, false);
  const told = w.worlds.get('snow')!;
  const poses = new Map<number, Pose>();
  /** A character of the class with its answer, as the room has it. */
  const stand = (id: number, x: number, y: number, option: number, more = 0) => {
    const flags = flagsIn(option, more);
    poses.set(id, { x, y, flags });
    const known = w.actors.get(id);
    if (known) Object.assign(known, { x, y, flags });
    else w.place(id, x, y, flags);
  };
  /** Frames at 30 a second from one kit second to another. */
  const run = (from: number, to: number, now = st, each?: (at: number) => void) => {
    for (let i = 0; from + i / 30 < to; i++) {
      scene.frame(w.frame(from + i / 30, now, poses, 1 / 30));
      each?.(from + i / 30);
    }
  };
  return { ...w, scene, told, man, poses, bursts, stand, run };
}
