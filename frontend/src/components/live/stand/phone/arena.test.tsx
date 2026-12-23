/**
 * The phone's arena (arena.ts) with the 3D scene and the flat view stubbed: a reconnect and another world keep the 3D
 * (it used to be built anew on the same canvas, whose context the old scene had lost, and the phone went flat for the
 * rest of the game), a failed first load plays the flat view and then the 3D, a 3D ready during a question comes in after it,
 * and a phone without WebGL 2 plays the flat view and says why.
 */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STAND_ARENA, type StandState } from '../../../../lib/live/move/protocol';
import { revealed, state } from '../fakeKit';
import { RETRY_MS } from './arenaLoader';
import { usePhoneArena, VIEW_KEY, type PhoneArena } from './arena';
import type { StandSession, StandView } from './session';

const stub = vi.hoisted(() => {
  class Scene {
    canvas: HTMLCanvasElement | null = null;
    disposed = false;
    built = 0;
    heard: string[] = [];
    mountError: string | null = null;
    mount(canvas: HTMLCanvasElement) {
      this.canvas = canvas;
      return true;
    }
    async build() {
      this.built += 1;
    }
    setState(st: { phase: string }) {
      this.heard.push(st.phase);
    }
    wear() {}
    async warmUp() {}
    dispose() {
      this.disposed = true;
    }
    stats() {
      return null;
    }
  }
  /** What the screen gave the scene to speak to it. */
  type Hud = { blow(qi: number): void; plain(on: boolean): void };
  return { Scene, loads: [] as Array<() => Promise<Scene>>, made: [] as Scene[], calls: 0, hud: null as Hud | null };
});

vi.mock('./scene3d', () => ({
  PhoneScene: {
    load: (_room: unknown, _boss: string, o: { hud: typeof stub.hud }) => {
      stub.hud = o.hud;
      const next = stub.loads[Math.min(stub.calls, stub.loads.length - 1)];
      stub.calls += 1;
      return next();
    },
  },
}));
vi.mock('./sprites', () => ({
  SpriteView: class {
    disposed = false;
    setState() {}
    dispose() {
      this.disposed = true;
    }
  },
}));

const scene = () => {
  const s = new stub.Scene();
  stub.made.push(s);
  return Promise.resolve(s);
};

const hello = { t: 'stand', k: 'hello', v: 1, boss: 'skeleton', q_count: 6, time_s: 20, speed: true, stage: [800, 520, 80], floor: { x: 20, y: 160, tile: 60, cols: 26, rows: 12 }, letters: ['А', 'Б', 'В', 'Г'], alarm_ms: 3000, fall_ms: 900, floor_ms: 4000 };

function room() {
  return { client: { welcome: { map: STAND_ARENA }, serverNow: () => 20_100 } } as unknown as StandSession;
}
const view = (over: object = {}): StandView => ({ status: 'open', code: null, lost: false, ready: true, you: 7, hello: { ...hello, ...over }, state: null, me: null }) as unknown as StandView;

let arena: PhoneArena;
function Screen({ session, v, showing, st = null }: { session: StandSession; v: StandView; showing: boolean; st?: StandState | null }) {
  arena = usePhoneArena(session, v, { state: st, showing, look: null });
  return (
    <>
      <canvas key={arena.canvasKey} ref={arena.canvasRef} data-testid="arena3d" data-view3d={arena.view3d} data-why={arena.why ?? undefined} />
      <canvas ref={arena.spritesRef} />
    </>
  );
}

const settle = (ms = 0) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

beforeEach(() => {
  vi.useFakeTimers();
  stub.loads = [scene];
  stub.made = [];
  stub.calls = 0;
  localStorage.removeItem(VIEW_KEY);
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('usePhoneArena with WebGL 2', () => {
  beforeEach(() => {
    vi.stubGlobal('WebGL2RenderingContext', class {});
  });

  it('keeps the 3D through a reconnect, in the middle of a race too: nothing is loaded or built again', async () => {
    const session = room();
    const r = render(<Screen session={session} v={view()} showing={false} />);
    await settle();
    expect(arena.view3d).toBe('on');
    const first = arena.scene;
    expect(first).toBe(stub.made[0]);

    // the socket dropped and came back: a new welcome with the course's map, a new hello and a new view
    (session.client as unknown as { welcome: unknown }).welcome = { world: 'track', map: { ...STAND_ARENA, h: 3000 } };
    r.rerender(<Screen session={session} v={view()} showing={false} />);
    await settle(10_000);
    expect(stub.calls).toBe(1);
    expect(arena.scene).toBe(first);
    expect(stub.made[0].disposed).toBe(false);
    expect(stub.made[0].built).toBe(1);
    expect(arena.flat).toBe(false);
    expect(r.getByTestId('arena3d').getAttribute('data-view3d')).toBe('on');
  });

  it('a room with other rounds gets a new 3D on a new canvas element (never on the one the old scene lost)', async () => {
    const session = room();
    const r = render(<Screen session={session} v={view()} showing={false} />);
    await settle();
    const old = stub.made[0];
    const held = old.canvas;
    r.rerender(<Screen session={session} v={view({ kinds: ['stand', 'track'] })} showing={false} />);
    await settle(10);
    expect(old.disposed).toBe(true);
    expect(stub.calls).toBe(2);
    const fresh = stub.made[1];
    expect(fresh.canvas).not.toBeNull();
    expect(fresh.canvas).not.toBe(held);
    expect(fresh.canvas).toBe(r.getByTestId('arena3d'));
    expect(arena.scene).toBe(fresh);
  });

  it('a failed first load: the flat view with the reason, then the 3D after the next try', async () => {
    stub.loads = [() => Promise.reject(new TypeError('Failed to fetch')), scene];
    const r = render(<Screen session={room()} v={view()} showing={false} />);
    await settle();
    expect(arena.flat).toBe(true);
    expect(arena.sprites).not.toBeNull();
    expect(arena.backdrop).toBe(arena.sprites);
    const el = r.getByTestId('arena3d');
    expect(el.getAttribute('data-view3d')).toBe('retry');
    expect(el.getAttribute('data-why')).toBe('load: TypeError: Failed to fetch');
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('live: phone 3D try 1 failed (load: TypeError: Failed to fetch)'));

    await settle(RETRY_MS[0]);
    expect(arena.view3d).toBe('on');
    expect(arena.flat).toBe(false);
    expect(arena.sprites).toBeNull();
    expect(arena.backdrop).toBe(stub.made[0]);
    expect(r.getByTestId('arena3d').hasAttribute('data-why')).toBe(false);
  });

  it('a 3D ready during a question comes in after it: the flat view to the end of the question', async () => {
    let arrive!: () => void;
    stub.loads = [() => new Promise((ok) => (arrive = () => void scene().then(ok)))];
    const session = room();
    const r = render(<Screen session={session} v={view()} showing />);
    await settle(30_000);
    expect(arena.view3d).toBe('loading');
    expect(arena.flat).toBe(true);
    expect(arena.backdrop).toBe(arena.sprites);

    arrive();
    await settle();
    expect(arena.view3d).toBe('ready');
    expect(arena.scene).toBeNull();
    expect(arena.backdrop).toBe(arena.sprites);

    r.rerender(<Screen session={session} v={view()} showing={false} />);
    await settle();
    expect(arena.view3d).toBe('on');
    expect(arena.scene).toBe(stub.made[0]);
    expect(arena.flat).toBe(false);
    expect(console.info).toHaveBeenCalledWith('live: phone 3D on');
  });

  it('the result waits for the picture: told when it says so, or at the latest two seconds after it came', async () => {
    const session = room();
    const r = render(<Screen session={session} v={view()} showing={false} />);
    await settle();
    r.rerender(<Screen session={session} v={view()} showing st={state()} />);
    expect(arena.told).toBe(true);
    r.rerender(<Screen session={session} v={view()} showing st={revealed()} />);
    await settle(1500);
    expect(arena.told).toBe(false);
    expect(stub.made[0].heard).toEqual(['open', 'reveal']);
    act(() => stub.hud!.blow(0));
    expect(arena.told).toBe(true);

    r.rerender(<Screen session={session} v={view()} showing st={state({ qi: 1 })} />);
    const res = { ...revealed().res!, qi: 1 };
    r.rerender(<Screen session={session} v={view()} showing st={revealed({ qi: 1, res })} />);
    await settle(1990);
    expect(arena.told).toBe(false);
    await settle(20);
    expect(arena.told).toBe(true);
  });

  it('a round without its picture is played flat, the 3D is back with the next one', async () => {
    const session = room();
    render(<Screen session={session} v={view()} showing={false} st={state()} />);
    await settle();
    expect(arena.backdrop).toBe(stub.made[0]);
    act(() => stub.hud!.plain(true));
    expect(arena.flat).toBe(true);
    expect(arena.backdrop).toBe(arena.sprites);
    act(() => stub.hud!.plain(false));
    expect(arena.backdrop).toBe(stub.made[0]);
    expect(stub.made[0].disposed).toBe(false);
  });

  it('a device that pinned the flat view plays it and says so', async () => {
    localStorage.setItem(VIEW_KEY, '2d');
    const r = render(<Screen session={room()} v={view()} showing={false} />);
    await settle(10_000);
    expect(stub.calls).toBe(0);
    expect(arena.flat).toBe(true);
    expect(r.getByTestId('arena3d').getAttribute('data-view3d')).toBe('off');
    expect(r.getByTestId('arena3d').getAttribute('data-why')).toBe('the device pinned the flat view (meldy.live.view = 2d)');
  });
});

describe('usePhoneArena without WebGL 2', () => {
  it('plays the flat view for good, loads no 3D, and says why', async () => {
    vi.stubGlobal('WebGL2RenderingContext', undefined);
    const r = render(<Screen session={room()} v={view()} showing={false} />);
    await settle(60_000);
    expect(stub.calls).toBe(0);
    expect(arena.flat).toBe(true);
    expect(arena.sprites).not.toBeNull();
    expect(r.getByTestId('arena3d').getAttribute('data-view3d')).toBe('off');
    expect(r.getByTestId('arena3d').getAttribute('data-why')).toBe('no WebGL 2');
    expect(console.warn).toHaveBeenCalledWith('live: phone 3D off (no WebGL 2): the flat view plays');
  });
});
