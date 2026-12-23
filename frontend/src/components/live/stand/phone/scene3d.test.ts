/**
 * The phone's 3D shell against a kit without WebGL and a room played by hand: the own hero and the others, another
 * world's round with a tiny kind of the test's own, a reconnect in the middle of it, when the result may be told.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { F_CAUGHT, F_FROZEN, F_GHOST, STAND_ARENA, mapFromJson, type Pose, type RosterEntry, type RoundEvent, type StandState, type Welcome, type WorldId } from '../../../../lib/live/move';
import { STAGE_BOSS_HEIGHT, type CameraSpec } from '../../../../lib/live/three';
import { HELLO, fakeArena, fakeBoss, fakePlayer, flagsIn, revealed, state } from '../fakeKit';
import { ROUNDS } from '../rounds/registry';
import type { RoundCtx, RoundScene } from '../rounds/types';
import { PhoneScene } from './scene3d';
import type { StandSession } from './session';

const loaded = vi.hoisted(() => ({ kit: null as unknown }));
vi.mock('../../../../lib/live/three', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../lib/live/three')>()),
  loadKit: () => Promise.resolve(loaded.kit),
}));

const YOU = 1;
const roster: RosterEntry[] = [[1, 0, 'p1', 'Аня', null], [2, 0, 'p2', '', null], [3, 0, 'p3', '', null]];
const course = { ...STAND_ARENA, w: 1200, h: 2400, zones: [] };
const shot: CameraSpec = { fov: 38 };

/** A kind of the test's own on the course: it writes down what the shell asks of it. */
function tinyKind(log: string[]) {
  let ctx: RoundCtx | null = null;
  const scene: RoundScene = {
    enter: (st, late) => void log.push(`enter ${st.phase}${late ? ' late' : ''}`),
    change: (what) => void log.push(what),
    frame() {},
    actor(a, _pose, _f, out) {
      if (a.id !== ctx?.you) return false;
      out.z = 40;
      return true;
    },
    event: (e) => void log.push(`event ${e.k}`),
    press: (option) => void log.push(`press ${option}`),
    camera: () => shot,
    blowAt: () => null,
    settled: () => true,
    bossBlow: () => false,
    leave: () => void log.push('leave'),
    dispose: () => void log.push('disposed'),
  };
  vi.spyOn(ROUNDS.track, 'load').mockResolvedValue({
    scene(c) {
      ctx = c;
      log.push(`made for the ${c.side}`);
      return scene;
    },
    flat: null,
  });
}

async function phone(over: { welcome?: object; kinds?: StandState['kind'][] } = {}) {
  const clock = { now: 100, room: 12_000 };
  const made: Array<ReturnType<typeof fakePlayer> & { name: string }> = [];
  const { boss } = fakeBoss();
  const { arena, log: arenaLog } = fakeArena();
  const cameras: CameraSpec[] = [];
  const worlds: string[] = [];
  const contexts: HTMLCanvasElement[] = [];
  const bosses: Array<{ height?: number } | undefined> = [];
  let arenas = 0;
  loaded.kit = {
    now: () => clock.now,
    createPlayer(_look: unknown, name: string) {
      const p = { ...fakePlayer(), name };
      made.push(p);
      return p.player;
    },
    createBoss: (_kind: string, o?: { height?: number }) => {
      bosses.push(o);
      return boss;
    },
    createArena: () => {
      arenas += 1;
      return arena;
    },
    loadBoss: () => Promise.resolve(),
    setWorld: (id: string) => void worlds.push(id),
    burst() {},
    setTension() {},
    mount: (canvas: HTMLCanvasElement) => {
      contexts.push(canvas);
      return { start() {}, stop() {}, setCamera: (spec: CameraSpec) => void cameras.push(spec), warmUp: () => Promise.resolve(), setQuality() {}, setMaxFps() {}, shake() {} };
    },
    dispose() {},
  };
  const poses = new Map<number, Pose>();
  const hooks: StandSession['sceneHooks'] = new Set();
  const welcome = (w: object = {}) => ({ t: 'welcome', you: YOU, pid: 'p1', map: STAND_ARENA, roster, ...w }) as unknown as Welcome;
  const client = {
    welcome: welcome(over.welcome),
    roster: new Map(roster.map((e) => [e[0], e])),
    stand: { hello: { ...HELLO, kinds: over.kinds } },
    get world(): WorldId {
      return client.welcome.world ?? 'arena';
    },
    serverNow: () => clock.room,
  };
  const heard: string[] = [];
  const hud = { blow: (qi: number) => void heard.push(`blow ${qi}`), plain: (on: boolean) => void heard.push(`plain ${on}`) };
  const scene = await PhoneScene.load({ client, sceneHooks: hooks } as unknown as StandSession, 'clock', { pin: 'auto', mixed: false, hud });
  const canvas = document.createElement('canvas');
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, right: 390, bottom: 844, width: 390, height: 844 }) as DOMRect;
  expect(scene.mount(canvas)).toBe(true);
  await scene.build();
  await scene.warmUp();
  await new Promise((r) => setTimeout(r));
  let map = mapFromJson(client.welcome.map);
  return {
    clock, scene, poses, made, cameras, worlds, contexts, bosses, arenaLog, heard, client, hooks,
    arenas: () => arenas,
    say: (st: StandState) => scene.setState(st, clock.room),
    event: (e: RoundEvent) => hooks.forEach((h) => h.onEvent?.(e)),
    /** The room's map changes in the middle of the connection. */
    moveTo(world: WorldId) {
      client.welcome = welcome({ world, map: world === 'arena' ? STAND_ARENA : course });
      map = mapFromJson(client.welcome.map);
      poses.clear();
      hooks.forEach((h) => h.onWorld?.(world));
    },
    reconnect() {
      client.welcome = { ...client.welcome, resumed: true } as Welcome;
      hooks.forEach((h) => h.onWelcome?.(client.welcome));
    },
    frame(dt = 1 / 60) {
      clock.room += dt * 1000;
      const mine = poses.get(YOU);
      scene.frame(dt, { t: clock.room, map, me: mine ? { id: YOU, ...mine } : null, poses, roster: client.roster });
      clock.now += dt;
    },
    you: () => made.find((p) => p.name === 'Вы')!.log,
  };
}

const at = (x: number, y: number, flags = flagsIn(-1)): Pose => ({ x, y, flags });
const last = (log: string[], word: string) => [...log].reverse().find((l) => l.startsWith(word));

beforeEach(() => vi.restoreAllMocks());

describe('who is on the phone', () => {
  it('the own hero wears «Вы» and the ring, the others no name; the boss is smaller than on the projector', async () => {
    const p = await phone();
    p.say(state());
    p.poses.set(1, at(800, 700)).set(2, at(400, 700));
    p.frame();
    expect(p.made.map((m) => m.name)).toEqual(['Вы', '']);
    expect(p.you()).toContain('own true');
    expect(p.made[1].log.join()).not.toContain('own');
    expect(p.bosses[0]!.height).toBeCloseTo(STAGE_BOSS_HEIGHT.clock * 0.8);
  });

  it('runs from the first step, and is never drawn aside of where it is: the others make room', async () => {
    const p = await phone();
    p.say(state());
    p.poses.set(1, at(800, 700)).set(2, at(804, 702));
    p.frame();
    p.poses.set(1, at(804, 700)).set(2, at(808, 702));
    p.frame();
    expect(last(p.you(), 'pose')).toBe('pose run');
    for (let i = 0; i < 40; i++) p.frame();
    expect(last(p.you(), 'pose')).toBe('pose idle');
    expect(last(p.you(), 'at')).toBe('at 804 700 0');
    const [, x, y] = last(p.made[1].log, 'at')!.split(' ').map(Number);
    expect(Math.hypot(x - 808, y - 702)).toBeGreaterThan(5);
  });

  it('one lying where it was thrown is not pushed about', async () => {
    const p = await phone();
    p.say(state());
    p.poses.set(1, at(800, 700)).set(2, at(804, 702, flagsIn(-1, F_CAUGHT | F_FROZEN)));
    for (let i = 0; i < 120; i++) p.frame();
    expect(last(p.made[1].log, 'at')).toBe('at 804 702 0');
  });

  it('whoever left is gone, whoever came back is where they stand', async () => {
    const p = await phone();
    p.say(state());
    p.poses.set(1, at(800, 700)).set(2, at(400, 700));
    p.frame();
    p.hooks.forEach((h) => h.onRoster?.(null, 2));
    p.poses.delete(2);
    p.frame();
    expect(p.made[1].log.slice(-1)).toEqual(['disposed']);
    p.reconnect();
    p.poses.set(1, at(200, 300));
    p.frame();
    expect(p.you().slice(-2)).toEqual(['at 200 300 0', 'pose idle']);
    expect(p.made).toHaveLength(2);
  });

  it('says a catch of another as late as the other is drawn, the own one at once', async () => {
    const log: string[] = [];
    tinyKind(log);
    const p = await phone({ kinds: ['track'], welcome: { world: 'track', map: course } });
    p.say(state({ kind: 'track' }));
    p.poses.set(1, at(600, 2000));
    p.frame();
    log.length = 0;
    p.event({ t: 'ev', k: 'caught', id: 2 } as RoundEvent);
    p.frame(0.1);
    expect(log).toEqual([]);
    p.frame(0.1);
    expect(log).toEqual(['event caught']);
    p.event({ t: 'ev', k: 'caught', id: YOU } as RoundEvent);
    expect(log).toEqual(['event caught', 'event caught']);
  });
});

describe('another world’s round', () => {
  it('is built in the lobby, comes with the room’s map, moves the camera and the hero, hears the button, and leaves', async () => {
    const log: string[] = [];
    tinyKind(log);
    const p = await phone({ kinds: ['stand', 'track'] });
    expect(log).toEqual(['made for the phone']);
    p.say(state({ phase: 'countdown' }));
    p.poses.set(1, at(800, 700));
    p.frame();
    expect(p.cameras[p.cameras.length - 1]).not.toBe(shot);

    p.moveTo('track');
    p.say(state({ phase: 'countdown', qi: 1, kind: 'track' }));
    p.poses.set(1, at(600, 2000));
    p.frame();
    expect(p.worlds).toEqual(['track']);
    expect(log.slice(1)).toEqual(['enter countdown']);
    expect(p.cameras[p.cameras.length - 1]).toBe(shot);
    // on the line at once, and as the round draws it
    expect(last(p.you(), 'at')).toBe('at 600 2000 40');
    // on a phone on its side the round's own shot stands beside the card
    p.scene.setBand(10, 380, 195, 312);
    const aside = () => p.cameras[p.cameras.length - 1].shift?.x ?? 0;
    p.frame();
    expect(aside()).toBeGreaterThan(0);
    expect(aside()).toBeLessThan(0.05);
    for (let i = 0; i < 120; i++) p.frame();
    expect(aside()).toBeCloseTo(0.15, 3);
    p.scene.setBand(200, 674);
    p.scene.press(2);
    expect(log.slice(-1)).toEqual(['press 2']);

    p.moveTo('arena');
    p.say(state({ phase: 'countdown', qi: 2, kind: 'stand' }));
    p.poses.set(1, at(800, 700));
    p.frame();
    expect(p.worlds).toEqual(['track', 'arena']);
    expect(log.slice(-1)).toEqual(['leave']);
    expect(p.cameras[p.cameras.length - 1]).not.toBe(shot);
    expect(p.contexts).toHaveLength(1);
    expect(p.arenas()).toBe(1);
  });

  it('a page opened, or connected again, in the middle of a race: one context, one arena, the race goes on', async () => {
    const log: string[] = [];
    tinyKind(log);
    const p = await phone({ kinds: ['stand', 'track'], welcome: { world: 'track', map: course } });
    p.say(state({ kind: 'track', qi: 1 }));
    p.poses.set(1, at(600, 2000));
    p.frame();
    p.reconnect();
    p.frame();
    expect(log).toEqual(['made for the phone', 'enter open late']);
    expect(p.worlds).toEqual(['track']);
    p.moveTo('arena');
    p.say(state({ phase: 'countdown', qi: 2, kind: 'stand' }));
    p.poses.set(1, at(800, 700));
    p.frame();
    expect(p.worlds).toEqual(['track', 'arena']);
    expect(p.contexts).toHaveLength(1);
    expect(p.arenas()).toBe(1);
  });

  it('a round whose files do not come asks for the flat view', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(ROUNDS.track, 'load').mockRejectedValue(new Error('404'));
    const p = await phone({ kinds: ['stand', 'track'] });
    p.say(state());
    expect(p.heard).toEqual([]);
    p.moveTo('track');
    p.say(state({ kind: 'track', qi: 1 }));
    expect(p.heard).toEqual(['plain true']);
    p.moveTo('arena');
    p.say(state({ phase: 'countdown', qi: 2 }));
    expect(p.heard).toEqual(['plain true', 'plain false']);
  });
});

describe('when the result may be told', () => {
  /** Seconds from zero to the frame it was told in, the own hero standing at x, y. */
  async function toldAfter(x: number, y: number, fell: number[]) {
    const p = await phone();
    p.say(state());
    p.poses.set(1, at(x, y, flagsIn(0)));
    p.clock.room = 20_000 - 1000 / 60;
    p.frame();
    const zero = p.clock.now;
    p.say(revealed({}, fell));
    while (p.heard.length === 0 && p.clock.now < zero + 3) p.frame();
    const after = p.clock.now - zero;
    for (let i = 0; i < 30; i++) p.frame();
    expect(p.heard).toEqual(['blow 0']);
    return after;
  }

  it('right: in the frame of the blow; wrong: when the own tile goes; once', async () => {
    // the clock boss lands 0.85 s after zero; the fake arena's tiles go half a second later
    const right = await toldAfter(1200, 300, []);
    expect(right).toBeGreaterThan(0.8);
    expect(right).toBeLessThan(0.9);
    const wrong = await toldAfter(200, 300, [1]);
    expect(wrong - right).toBeGreaterThan(0.45);
    expect(wrong - right).toBeLessThan(0.55);
  });

  it('a result seen late, at once', async () => {
    const p = await phone();
    p.clock.room = 22_000;
    p.say(revealed());
    p.poses.set(1, at(200, 300, flagsIn(-1, F_GHOST)));
    p.frame();
    expect(p.heard).toEqual(['blow 0']);
  });
});
