/** A kit for the scene's tests: no WebGL, every call that matters is written down. */
import { ZONE_COLOURS, type Arena, type Boss, type BossBody, type BossPhase, type Kit, type MoveMap, type Player, type View, type WorldId } from '../../../lib/live/three';
import { KIND_PLAYER, STAND_ARENA, STAND_LETTERS, ZONE_SHIFT, type Pose, type StandHello, type StandState } from '../../../lib/live/move';
import { newDraw, newWalk, seedOf } from './actors';
import type { ActorView, RoundCtx, RoundFrame } from './rounds/types';

export const HELLO: StandHello = {
  t: 'stand', k: 'hello', v: 1, boss: 'clock', q_count: 4, time_s: 10, speed: true,
  stage: [800, 520, 80], floor: { x: 20, y: 160, tile: 60, cols: 26, rows: 12 },
  letters: [...STAND_LETTERS], alarm_ms: 3000, fall_ms: 900, floor_ms: 3400,
};

/** A state of question 0, open from 10 s to 20 s of the room's clock. */
export const state = (over: Partial<StandState> = {}): StandState => ({
  t: 'stand', k: 'state', phase: 'open', qi: 0, q_count: 4, players: 3, q: { text: 'Кто?', options: ['a', 'b', 'c', 'd'] },
  opens: 10_000, closes: 20_000, floor: 'up', res: null, top: null, acc: null, ...over,
});

/** The result of question 0, right answer Б, just after zero. */
export const revealed = (over: Partial<StandState> = {}, fell: number[] = [2], back: number[] = fell): StandState =>
  state({
    phase: 'reveal', floor: 'down',
    res: { qi: 0, key: 1, counts: [1, 1, 0, 0], stood: 1, of: 2, fastest: null, fell, back, at: 20_000, back_at: 23_400 },
    ...over,
  });

export const flagsIn = (zone: number, more = 0): number => KIND_PLAYER | ((zone + 1) << ZONE_SHIFT) | more;

export function fakeBoss() {
  const log: string[] = [];
  let phase: BossPhase = 'idle';
  const boss: Boss & BossBody = {
    kind: 'clock',
    stompImpactS: 0.85,
    get phase() {
      return phase;
    },
    striking: false,
    setPhase(next) {
      phase = next;
      log.push(next);
    },
    setGait() {},
    strike: (landed) => void log.push(landed ? 'blow' : 'lunge'),
    setPosition: (x, y, z) => void log.push(`at ${x} ${y} ${z}`),
    setFacing() {},
    setBody: (b) => void log.push(`body ${JSON.stringify(b)}`),
    update() {},
    dispose: () => void log.push('disposed'),
  };
  return { boss, log };
}

/** The arena: a tile drops half a second after the collapse unless its zone stays. */
export function fakeArena(map: MoveMap = STAND_ARENA as unknown as MoveMap) {
  const log: string[] = [];
  let dropAt = Infinity;
  let kept: readonly string[] = [];
  const stays = (x: number, y: number) =>
    (map.zones ?? []).some(({ id, rect: [zx, zy, w, h] }) => kept.includes(id) && x >= zx && x <= zx + w && y >= zy && y <= zy + h);
  const fallsAt = (x: number, y: number) => (stays(x, y) ? Infinity : dropAt + 0.5);
  const arena: Arena = {
    map,
    stage: { x: 800, y: 520, z: 25 },
    setZoneLabels: (labels) => void log.push(`labels ${Object.values(labels).join()}`),
    setClosedZones: (ids) => void log.push(`closed ${ids.join()}`),
    collapse(ids, at = 0) {
      kept = typeof ids === 'string' ? [ids] : ids;
      dropAt = at;
      log.push(`collapse ${kept.join()}`);
    },
    restore() {
      dropAt = Infinity;
      log.push('restore');
    },
    lightEdges: () => void log.push('edges'),
    tremble: (from, until) => void log.push(`tremble ${from} ${until}`),
    brighten: (ids, by) => void log.push(`brighten ${ids.join()} ${by}`),
    floorAt: (x, y, at = 0) => (at < fallsAt(x, y) ? 0 : -100),
    fallsAt,
    update() {},
    dispose() {},
  };
  return { arena, log, dropAt: () => dropAt };
}

export function fakePlayer(): { player: Player; log: string[] } {
  const log: string[] = [];
  const say = (name: string) => (...args: unknown[]) => void log.push([name, ...args].join(' '));
  const player = {
    look: null, name: '', pose: 'idle',
    setPose: (pose: string, rate = 1) => void log.push(rate === 1 ? `pose ${pose}` : `pose ${pose} x${rate}`),
    setSpeed() {}, setBody: (b: { alpha?: number }) => void (b.alpha === 0 && log.push('unseen')), playUpper: say('upper'), setGhost: say('ghost'), setAway: say('away'), setIce: say('ice'), setOwn: say('own'), setTeam: say('team'),
    setFacing: say('facing'), setPosition: say('at'), update() {}, dispose: say('disposed'),
  } as unknown as Player;
  return { player, log };
}

/** The track or the yard: what it was told last, by the setter and its first argument when that is a slot (`bar 0`). */
export function fakeWorld(id: WorldId, stage = { x: 800, y: 120, z: 200 }) {
  const told = new Map<string, unknown[]>();
  const own: Record<string, unknown> = { id, stage, camera: { fov: 38 } };
  const world = new Proxy(own, {
    get: (_o, name: string) =>
      // a promise that resolves with it asks whether it is one itself
      name === 'then' ? undefined : (own[name] ?? ((...args: unknown[]) => void told.set(typeof args[0] === 'number' && args.length > 1 ? `${name} ${args[0]}` : name, args))),
  });
  return { world, told };
}

/** A round's context with a clock moved by hand, and the frames for it. */
export function fakeCtx(over: Partial<RoundCtx> = {}) {
  const clock = { now: 0 };
  const cues: string[] = [];
  const actors = new Map<number, ActorView>();
  const { boss, log: bossLog } = fakeBoss();
  const { arena, log: arenaLog, dropAt } = fakeArena();
  const made: ReturnType<typeof fakeBoss>[] = [];
  const worlds = new Map<WorldId, Map<string, unknown[]>>();
  const kitLog: string[] = [];
  const kit = {
    now: () => clock.now,
    setTension: (k: number) => void kitLog.push(`tension ${k.toFixed(2)}`),
    burst: (kind: string, _at: unknown, n: number) => void kitLog.push(`${kind} ${n}`),
    createBoss: () => {
      const b = fakeBoss();
      made.push(b);
      return b.boss;
    },
    loadBoss: () => Promise.resolve(),
    createWorld(id: WorldId) {
      const { world, told } = fakeWorld(id);
      worlds.set(id, told);
      return Promise.resolve(world);
    },
  } as unknown as Kit;
  const view = {
    shake: (k: number) => void kitLog.push(`shake ${k}`),
    framing: () => ({ eye: { x: 800, y: 1900, z: 1500 }, target: { x: 800, y: 520, z: 0 }, fov: 38, shift: { x: 0, y: 0 } }),
  };
  const ctx: RoundCtx = {
    side: 'projector', kit, view: view as unknown as View, arena, boss, bossKind: 'clock', mixed: false, calm: false, hello: HELLO, actors, you: null,
    serverNow: () => clock.now * 1000, kitAt: (ms) => ms / 1000, letters: STAND_LETTERS, colours: ZONE_COLOURS, second: () => 0,
    cue: (name) => void cues.push(name),
    ...over,
  };
  /** A character drawn at x, y. */
  const place = (id: number, x: number, y: number, flags: number) => {
    const a = { ...newWalk(x, y), id, flags, zone: (flags >> ZONE_SHIFT) - 1, hitAt: -1, seed: seedOf(id), ...fakePlayer() };
    actors.set(id, a);
    return a;
  };
  const frame = (at: number, st: StandState | null, poses: Map<number, Pose> = new Map(), dt = 1 / 60): RoundFrame => {
    clock.now = at;
    return { dt, now: at - dt, at, t: at * 1000, state: st, poses };
  };
  return { ctx, clock, cues, kitLog, bossLog, arenaLog, dropAt, made, worlds, actors, place, frame, draw: newDraw };
}
