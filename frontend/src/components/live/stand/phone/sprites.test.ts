/** The flat view on a canvas that writes down what is drawn: the hunters, the fall at the blow, another world's map. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { F_GHOST, KIND_NPC, STAND_ARENA, mapFromJson, type Pose, type StandState } from '../../../../lib/live/move';
import { ZONE_COLOURS } from '../../../../lib/live/three/constants';
import { bossPictureUrl } from '../../../../lib/live/three/thumbs';
import { HELLO, flagsIn, revealed, state } from '../fakeKit';
import { ROUNDS } from '../rounds/registry';
import type { FlatRound } from '../rounds/types';
import type { StandSession } from './session';
import { SpriteView, type FrameInput } from './sprites';

interface Drawn {
  images: Array<{ src: string; x: number; y: number }>;
  /** Fills of rectangles, by colour. */
  rects: string[];
  circles: string[];
  /** The middles of the shadows and of the own character's ring. */
  ovals: Array<{ x: number; y: number }>;
  texts: string[];
}
const canvases = new Map<HTMLCanvasElement, Drawn>();
const drawnOn = (c: HTMLCanvasElement): Drawn => {
  let d = canvases.get(c);
  if (!d) canvases.set(c, (d = { images: [], rects: [], circles: [], ovals: [], texts: [] }));
  return d;
};

function context(this: HTMLCanvasElement) {
  const d = drawnOn(this);
  const g: Record<string, unknown> = {
    fillStyle: '',
    measureText: () => ({ width: 40 }),
    drawImage: (img: HTMLImageElement | HTMLCanvasElement, x: number, y: number) => void d.images.push({ src: img instanceof HTMLImageElement ? img.src : 'canvas', x, y }),
    fillRect: () => void d.rects.push(String(g.fillStyle)),
    ellipse: (x: number, y: number) => void d.ovals.push({ x, y }),
    fill: () => void d.circles.push(String(g.fillStyle)),
    fillText: (t: string) => void d.texts.push(t),
  };
  return new Proxy(g, { get: (o, k: string) => o[k] ?? (() => undefined), set: (o, k: string, v) => ((o[k] = v), true) });
}

let canvas: HTMLCanvasElement;
let world: string;
const blows: number[] = [];
let view: SpriteView;

beforeEach(() => {
  canvases.clear();
  blows.length = 0;
  world = 'arena';
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(context as never);
  vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
  vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(200);
  canvas = document.createElement('canvas');
  Object.defineProperties(canvas, { clientWidth: { value: 390 }, clientHeight: { value: 844 } });
  const room = { client: { stand: { hello: { ...HELLO, boss: 'skeleton' } }, serverNow: () => 12_000, get world() { return world; } }, sceneHooks: new Set() };
  view = new SpriteView(canvas, room as unknown as StandSession, { blow: (qi) => blows.push(qi) });
});
afterEach(() => {
  view.dispose();
  vi.restoreAllMocks();
});

const input = (t: number, poses: Array<[number, Pose]>, map: object = STAND_ARENA): FrameInput => {
  const mine = poses.find(([id]) => id === 1)![1];
  return { t, map: mapFromJson(map as never), me: { id: 1, ...mine }, poses: new Map(poses), roster: new Map() };
};
/** One frame, and what it drew. */
const draw = (i: FrameInput): Drawn => {
  const d = drawnOn(canvas);
  Object.assign(d, { images: [], rects: [], circles: [], texts: [] });
  view.frame(1 / 60, i);
  return d;
};
/** The floor's own canvas, painted by the last frame that changed it. */
const floor = () => [...canvases].find(([c]) => c !== canvas)![1];
const me: [number, Pose] = [1, { x: 800, y: 700, flags: flagsIn(-1) }];

describe('the arena from above', () => {
  it('draws «Дедлайн» and his copies where they hunt', () => {
    view.setState(state({ chase: true }), 12_000);
    const d = draw(input(12_000, [me, [90, { x: 700, y: 650, flags: KIND_NPC }], [91, { x: 900, y: 650, flags: KIND_NPC }]]));
    const hunters = d.images.filter((i) => i.src.endsWith(bossPictureUrl('skeleton')));
    expect(hunters).toHaveLength(2);
    expect(hunters[1].x - hunters[0].x).toBeCloseTo((200 * 390) / 620);
  });

  it('the floor and the fallen go at the blow, not at zero; the result is told then', () => {
    view.setState(state(), 19_000);
    draw(input(19_000, [me]));
    const live = floor().rects.filter((c) => ZONE_COLOURS.includes(c as never)).length;
    expect(live).toBe(4);
    view.setState(revealed({}, [1]), 20_050);
    const fallen: [number, Pose] = [1, { ...me[1], flags: flagsIn(-1, F_GHOST) }];
    draw(input(20_100, [fallen]));
    expect(blows).toEqual([]);
    const before = floor().rects.length;
    floor().rects.length = 0;
    expect(before).toBeGreaterThan(100);
    draw(input(20_900, [fallen]));
    expect(blows).toEqual([0]);
    // only the right zone Б is left
    expect(floor().rects).toEqual([ZONE_COLOURS[1]]);
    draw(input(21_000, [fallen]));
    expect(blows).toEqual([0]);
  });

  it('a result seen late is told in the first frame', () => {
    view.setState(revealed(), 23_000);
    draw(input(23_000, [me]));
    expect(blows).toEqual([0]);
  });
});

describe('another world from above', () => {
  const course = { ...STAND_ARENA, w: 1200, h: 2400, solids: [{ rect: [0, 0, 1200, 60] }], zones: [{ id: 'А', rect: [26, 60, 572, 300] }, { id: 'Б', rect: [606, 60, 572, 300] }] };
  const race: StandState = state({ kind: 'track', q: { text: '?', options: ['да', 'нет'] } });

  it('shows the room’s map when the round has no flat picture of its own', async () => {
    vi.spyOn(ROUNDS.track, 'load').mockResolvedValue({ scene: () => ({}) as never, flat: null });
    world = 'track';
    view.setState(race, 12_000);
    await Promise.resolve();
    draw(input(12_000, [[1, { x: 600, y: 2000, flags: flagsIn(-1) }]], course));
    expect(floor().rects.filter((c) => ZONE_COLOURS.includes(c as never))).toEqual(ZONE_COLOURS.slice(0, 2));
    expect(floor().texts).toEqual(['А', 'да', 'Б', 'нет']);
  });

  it('makes nobody a ghost before the question is over: at zero that would tell who was wrong', () => {
    world = 'snow';
    const lost: [number, Pose] = [1, { ...me[1], flags: flagsIn(-1, F_GHOST) }];
    const shadows = (st: StandState, t: number) => {
      view.setState(st, t);
      return draw(input(t, [lost])).circles.filter((c) => c === 'rgba(17, 19, 38, 0.22)').length;
    };
    expect(shadows(revealed({ kind: 'snow' }, [1]), 20_050)).toBe(1);
    expect(shadows(revealed({ kind: 'snow' }, [1]), 21_500)).toBe(1);
    expect(shadows(revealed({ kind: 'snow', floor: 'up' }, [1]), 24_200)).toBe(0);
  });

  it('or the round’s own, under and over the characters', async () => {
    const calls: string[] = [];
    const flat: FlatRound = { view: () => ({ x: 600, y: 1000, w: 1200 }), under: () => void calls.push('under'), over: () => void calls.push('over'), event() {} };
    vi.spyOn(ROUNDS.track, 'load').mockResolvedValue({ scene: () => ({}) as never, flat });
    world = 'track';
    view.setState(race, 12_000);
    await Promise.resolve();
    await Promise.resolve();
    const d = draw(input(12_000, [[1, { x: 600, y: 2000, flags: flagsIn(-1) }], [90, { x: 600, y: 1000, flags: KIND_NPC }]], course));
    expect(calls).toEqual(['under', 'over']);
    // the middle of its view is the middle of the screen
    expect(d.images[0].x + (190 * 390) / 1200 / 2).toBeCloseTo(195);
  });

  it('puts a character where the round has it on its way through the air, its ring and name with it', async () => {
    const flat: FlatRound = {
      view: () => ({ x: 600, y: 1000, w: 1200 }), under() {}, over() {}, event() {},
      actor: (id) => (id === 1 ? { x: 300, y: 1000, z: 80, turn: 1, ghost: false } : null),
    };
    vi.spyOn(ROUNDS.track, 'load').mockResolvedValue({ scene: () => ({}) as never, flat });
    world = 'track';
    view.setState(race, 12_000);
    await Promise.resolve();
    await Promise.resolve();
    const d = draw(input(12_000, [[1, { x: 600, y: 2000, flags: flagsIn(-1) }], [2, { x: 900, y: 1000, flags: flagsIn(-1) }]], course));
    // the ring's far half, the other's shadow, the own one, the ring's near half; the screen is 1200 units wide
    expect(d.ovals.map((o) => Math.round((o.x * 1200) / 390)).sort((a, b) => a - b)).toEqual([300, 300, 300, 900]);
  });
});
