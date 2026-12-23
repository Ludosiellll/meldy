/**
 * The projector's scene against a kit without WebGL and a room played by hand: who is drawn and how, the battle's class
 * round the boss and its ice, what the board hears, another world's round. The rounds' own pictures: rounds/.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { F_CAUGHT, F_GHOST, F_ICE, STAND_ARENA, mapFromJson, type GameMap, type Pose, type RosterEntry, type StandHello, type StandState, type Welcome } from '../../../lib/live/move';
import type { CameraPlace, CameraSpec } from '../../../lib/live/three';
import { HELLO, fakeArena, fakeBoss, fakePlayer, flagsIn, revealed, state } from './fakeKit';
import type { SceneHooks, StandRoom } from './room';
import { ROUNDS } from './rounds/registry';
import type { ActorView, RoundScene } from './rounds/types';
import { StandScene, type StandHud } from './scene';
import { STAND_WORLD } from './world';

const loaded = vi.hoisted(() => ({ kit: null as unknown }));
vi.mock('../../../lib/live/three', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/live/three')>()),
  loadKit: () => Promise.resolve(loaded.kit),
}));

/** Where the fake view stands for the whole arena. */
const WHOLE: CameraPlace = { eye: { x: 800, y: 1900, z: 1500 }, target: { x: 800, y: 520, z: 0 }, fov: 38, shift: { x: 0, y: 0 } };
const NAMES = ['Аня', 'Боря', 'Вера'];
const roster: RosterEntry[] = NAMES.map((name, i) => [i + 1, 0, `p${i + 1}`, name, null]);
const welcome = (over: object = {}) => ({ t: 'welcome', map: STAND_ARENA, roster, ...over }) as unknown as Welcome;

function world() {
  const clock = { now: 100, room: 12_000 };
  const players = new Map<string, ReturnType<typeof fakePlayer>>();
  const { boss, log: bossLog } = fakeBoss();
  const { arena, log: arenaLog } = fakeArena();
  const cameras: CameraSpec[] = [];
  const worlds: string[] = [];
  let onFrame: (dt: number, now: number) => void = () => {};
  const kit = {
    now: () => clock.now,
    createPlayer(_look: unknown, name: string) {
      const p = fakePlayer();
      players.set(name, p);
      return p.player;
    },
    createBoss: () => boss,
    createArena: () => arena,
    loadBoss: () => Promise.resolve(),
    setWorld: (id: string) => void worlds.push(id),
    setTension() {},
    burst() {},
    mount: () => ({
      start: (f: typeof onFrame) => void (onFrame = f),
      stop: () => void (onFrame = () => {}),
      setCamera: (spec: CameraSpec) => void cameras.push(spec),
      framing: () => WHOLE,
      warmUp: () => Promise.resolve(),
      shake() {},
    }),
    dispose() {},
  };
  loaded.kit = kit;

  const poses = new Map<number, Pose>();
  const hooks = new Set<SceneHooks>();
  const client = {
    welcome: null as Welcome | null,
    map: null as GameMap | null,
    roster: new Map<number, RosterEntry>(),
    stand: { hello: null as StandHello | null, state: null as StandState | null },
    serverNow: () => clock.room,
    frameInto(out: Map<number, Pose>) {
      out.clear();
      poses.forEach((p, id) => out.set(id, p));
      return clock.room;
    },
  };
  const room = {
    client,
    sceneHooks: hooks,
    get world() {
      return client.welcome?.world ?? 'arena';
    },
  } as unknown as StandRoom;
  const heard: string[] = [];
  const hud: StandHud = {
    timer: (f) => void heard.push(`timer ${f.sec}`),
    blow: (qi) => void heard.push(`blow ${qi}`),
    tally: (c, alive, ghosts, iced) => void heard.push(`tally ${c.join()} ${alive} ${ghosts} ${iced}`),
    cue: (cue, kind) => void heard.push(`${kind} ${cue}`),
    plain: (on) => void heard.push(`plain ${on}`),
  };
  let prev: StandState | null = null;
  return {
    clock, players, bossLog, arenaLog, cameras, worlds, poses, client, hooks, heard,
    scene: (options = {}) => new StandScene(document.createElement('canvas'), room, hud, 'clock', { margins: { top: 0.2, bottom: 0.1 }, ...options }),
    join(w = welcome()) {
      client.welcome = w;
      client.map = mapFromJson(w.map);
      client.roster = new Map(w.roster.map((e) => [e[0], e]));
      hooks.forEach((h) => h.onWelcome?.(w));
      client.stand.hello = HELLO;
      hooks.forEach((h) => h.onHello?.(HELLO));
    },
    say(st: StandState) {
      client.stand.state = st;
      hooks.forEach((h) => h.onState?.(st, prev));
      prev = st;
    },
    /** One frame `dt` seconds later. */
    frame(dt = 1 / 60) {
      clock.room += dt * 1000;
      onFrame(dt, clock.now);
      clock.now += dt;
    },
    log: (name: string) => players.get(name)!.log,
  };
}

const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

beforeEach(() => vi.restoreAllMocks());

describe('the projector’s characters', () => {
  it('draws a character once the room places it: standing, then running and turned, ghosts see-through', async () => {
    const w = world();
    const scene = w.scene();
    w.join();
    w.say(state());
    await scene.start();
    w.frame();
    expect(w.players.size).toBe(0);
    w.poses.set(1, { x: 300, y: 500, flags: flagsIn(-1) });
    w.poses.set(2, { x: 400, y: 300, flags: flagsIn(0, F_GHOST) });
    w.frame();
    expect([...w.players.keys()]).toEqual(['Аня', 'Боря']);
    expect(w.log('Аня').slice(-1)).toEqual(['pose idle']);
    expect(w.log('Боря')).toContain('ghost true');
    for (let x = 304; x < 400; x += 4) {
      w.poses.set(1, { x, y: 500, flags: flagsIn(-1) });
      w.frame();
    }
    expect(w.log('Аня').slice(-1)).toEqual(['pose run']);
    expect(w.log('Аня')).toContain(`facing ${Math.PI / 2}`);
    expect(w.heard).toContain('tally 1,0,0,0 1 1 0');
  });

  it('those on one spot are drawn apart, in the zone they are counted in', async () => {
    const w = world();
    const scene = w.scene();
    w.join();
    w.say(state());
    await scene.start();
    // on the lower edge of А: the only way to part is along it or into it
    for (const id of [1, 2, 3]) w.poses.set(id, { x: 300, y: 458, flags: flagsIn(0) });
    for (let i = 0; i < 60; i++) w.frame();
    const at = NAMES.map((n) => w.log(n).filter((l) => l.startsWith('at ')).pop()!.split(' ').slice(1, 3).map(Number));
    for (const [x, y] of at) {
      expect(y).toBeLessThan(460);
      expect(Math.hypot(x - 300, y - 458)).toBeLessThan(70.1);
    }
    expect(Math.hypot(at[0][0] - at[1][0], at[0][1] - at[1][1])).toBeGreaterThan(15);
    expect(w.log('Аня')).toContain('pose idle');
    // they step aside, then stand
    expect(w.log('Аня').filter((l) => l.startsWith('pose ')).pop()).toBe('pose idle');
  });

  it('a kicked player is gone, a new one has a line in the roster first', async () => {
    const w = world();
    const scene = w.scene();
    w.join();
    await scene.start();
    w.poses.set(1, { x: 300, y: 500, flags: flagsIn(-1) });
    w.frame();
    w.hooks.forEach((h) => h.onRoster?.(null, 1));
    w.client.roster.delete(1);
    expect(w.log('Аня').slice(-1)).toEqual(['disposed']);
    w.frame();
    expect(w.players.size).toBe(1);
  });

  it('a round is told who is drawn, where they stand, and when one was caught', async () => {
    let seen: ActorView | undefined;
    const scene = { enter() {}, change() {}, frame() {}, actor: (a: ActorView) => ((seen = a), false), event: vi.fn(), camera: () => null, blowAt: () => null, settled: () => true, bossBlow: () => true, leave() {}, dispose() {} } as unknown as RoundScene;
    vi.spyOn(ROUNDS.chase, 'load').mockResolvedValue({ scene: () => scene, flat: null });
    const w = world();
    const s = w.scene();
    w.join();
    await s.start();
    w.say(state({ chase: true }));
    w.poses.set(3, { x: 1200, y: 300, flags: flagsIn(1) });
    w.frame();
    expect(seen).toMatchObject({ id: 3, zone: 1, hitAt: -1 });
    w.poses.set(3, { x: 1200, y: 300, flags: flagsIn(1, F_CAUGHT) });
    w.frame();
    expect(seen!.hitAt).toBeCloseTo(w.clock.now);
    const caught = { t: 'ev', k: 'caught', id: 3 } as const;
    w.hooks.forEach((h) => h.onEvent?.(caught));
    expect(scene.event).toHaveBeenCalledWith(caught);
    // a round that draws the boss itself keeps him: the battle's blow leaves his body alone
    w.bossLog.length = 0;
    expect(s.bossBlow(true)).toBe(true);
    expect(w.bossLog).toEqual([]);
  });
});

describe('the result and the blow', () => {
  /** A round with 1 on the right zone Б and 2 on А, one second before zero. */
  async function round(options = {}) {
    const w = world();
    const s = w.scene(options);
    w.join();
    await s.start();
    w.say(state());
    w.poses.set(1, { x: 1200, y: 300, flags: flagsIn(1) });
    w.poses.set(2, { x: 200, y: 300, flags: flagsIn(0) });
    w.clock.room = 19_900;
    w.frame();
    return w;
  }

  it('the blow is told once, in the first frame drawn at or after it; the pills keep still until then', async () => {
    const w = await round();
    // zero passes in this frame: the clock boss jumps as it begins, and lands 0.85 s later
    const jump = w.clock.now;
    w.frame(0.1);
    w.heard.length = 0;
    // the result: the room has the fallen as a ghost at once
    w.say(revealed());
    w.poses.set(2, { x: 200, y: 300, flags: flagsIn(0, F_GHOST) });
    while (!w.heard.includes('blow 0') && w.clock.now < jump + 3) w.frame();
    expect(w.clock.now - jump).toBeGreaterThanOrEqual(0.85);
    expect(w.clock.now - jump).toBeLessThan(0.85 + 1 / 60);
    expect(w.heard).toEqual(['stand blow', 'blow 0', 'tally 1,1,0,0 1 1 0']);
    for (let i = 0; i < 60; i++) w.frame();
    expect(w.heard.filter((h) => h.startsWith('blow'))).toHaveLength(1);
  });

  it('a projector joining the reveal, and a round without its picture, have no blow to wait for', async () => {
    const late = world();
    const s = late.scene();
    late.join();
    late.clock.room = 22_000;
    late.say(revealed());
    await s.start();
    late.frame();
    expect(late.heard).toContain('blow 0');

    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(ROUNDS.track, 'load').mockRejectedValue(new Error('404'));
    const plain = world();
    const p = plain.scene();
    plain.join();
    await p.start();
    plain.clock.room = 20_100;
    plain.say({ ...state(), kind: 'track' });
    await settle();
    plain.say({ ...revealed(), kind: 'track' });
    plain.frame();
    expect(plain.heard).toContain('plain true');
    expect(plain.heard).toContain('blow 0');
  });
});

describe('a battle', () => {
  const rows = [...NAMES, 'Гоша'].map((name, i) => ({ pid: `p${i + 1}`, name, look: null }));

  it('stands the class round the boss without the room, phones or not', async () => {
    const w = world();
    const scene = w.scene({ mixed: true, world: STAND_WORLD });
    scene.setFormation(true);
    scene.setRoster(rows);
    await scene.start();
    w.frame();
    expect([...w.players.keys()]).toEqual([...NAMES, 'Гоша']);
    // the phones come, all but one: the characters stay the same ones
    w.join();
    w.frame();
    for (const { name } of rows) expect(w.log(name), name).not.toContain('disposed');
    scene.setIced(new Set(['p2']));
    expect(w.log('Боря')).toContain('ice true false');
    scene.strike('p3');
    expect(w.log('Вера').slice(-1)).toEqual(['pose jump']);
  });

  it('leaves the ring for a round, drawn from the room; the ice breaks at the blow, not before', async () => {
    const w = world();
    const scene = w.scene({ mixed: true, world: STAND_WORLD });
    scene.setFormation(true);
    scene.setRoster(rows);
    await scene.start();
    w.join();
    w.frame();
    w.say(state({ round: 'stand' }));
    expect(w.arenaLog[w.arenaLog.length - 1]).toBe('closed А,Б,В,Г,Д,Е');
    scene.setFormation(false);
    expect(w.arenaLog[w.arenaLog.length - 1]).toBe('closed Д,Е');
    expect(w.log('Гоша')).toContain('disposed');
    w.poses.set(1, { x: 1200, y: 300, flags: flagsIn(1, F_ICE) });
    w.frame();
    // frozen since the button questions: shown as it is
    expect(w.log('Аня')).toContain('ice true true');
    w.frame(0.5);
    w.clock.room = 20_000;
    w.frame();
    expect(w.heard).toContain('stand zero');
    w.say(revealed({}, []));
    w.poses.set(1, { x: 1200, y: 300, flags: flagsIn(1) });
    w.frame(0.5);
    expect(w.log('Аня')).not.toContain('ice false false');
    w.frame(0.7);
    expect(w.log('Аня')).toContain('ice false false');
    expect(w.heard).toContain('stand thaw');
  });

  it('stopped between its rounds, it draws nothing until it is on again', async () => {
    const w = world();
    const scene = w.scene({ mixed: true });
    scene.pause();
    w.join();
    w.say(state());
    await scene.start();
    w.frame();
    expect(w.heard).toEqual([]);
    scene.resume();
    w.frame();
    expect(w.heard).toContain('timer 8');
  });
});

describe('another world’s round', () => {
  const shot: CameraSpec = { fov: 38 };
  const track = (): RoundScene => ({ enter() {}, change() {}, frame() {}, actor: () => false, event() {}, camera: () => shot, blowAt: () => null, settled: () => true, bossBlow: () => false, leave() {}, dispose() {} });
  const course = { map: { ...STAND_ARENA, zones: [] }, world: 'track' };
  const race = state({ phase: 'countdown', qi: 1, kind: 'track' });

  it('comes with the room’s map, has its own camera, and gives the arena back', async () => {
    vi.spyOn(ROUNDS.track, 'load').mockResolvedValue({ scene: track, flat: null });
    const w = world();
    const scene = w.scene();
    w.join();
    await scene.start();
    w.say(state());
    w.frame();
    const whole = w.cameras[w.cameras.length - 1];
    expect(whole).toMatchObject(WHOLE);
    w.poses.set(1, { x: 1200, y: 300, flags: flagsIn(1) });
    w.frame();
    w.heard.length = 0;
    // the room's new map takes everyone's place away until its next snapshot
    w.poses.clear();
    w.hooks.forEach((h) => h.onWorld?.('track'));
    w.say(race);
    await settle();
    w.frame();
    expect(w.worlds).toEqual(['track']);
    expect(w.cameras[w.cameras.length - 1]).toBe(shot);
    expect(w.log('Аня').slice(-1)).toEqual(['unseen']);
    expect(w.heard.filter((l) => l.startsWith('tally'))).toEqual([]);
    w.poses.set(1, { x: 600, y: 1760, flags: flagsIn(-1) });
    w.frame();
    // it stands on the line, it did not run there
    expect(w.log('Аня').slice(-2)).toEqual(['at 600 1760 0', 'pose idle']);
    w.hooks.forEach((h) => h.onWorld?.('arena'));
    w.say(state({ phase: 'leaderboard', qi: 1, q: null }));
    w.frame();
    expect(w.worlds).toEqual(['track', 'arena']);
    expect(w.cameras[w.cameras.length - 1]).toEqual(whole);
  });

  it('a page opened in the middle of a race still has the arena for afterwards', async () => {
    vi.spyOn(ROUNDS.track, 'load').mockResolvedValue({ scene: track, flat: null });
    const w = world();
    const scene = w.scene();
    w.join(welcome(course));
    w.say(race);
    await scene.start();
    await settle();
    w.frame();
    expect(w.worlds).toEqual(['track']);
    expect(w.cameras[w.cameras.length - 1]).toBe(shot);
  });
});
