/** «Полоса препятствий»: the things of the room's course where the room has them, and the blow. */
import { describe, expect, it } from 'vitest';
import { F_FROZEN, F_GHOST, track, type StandState } from '../../../../../lib/live/move';
import { fakeCtx, flagsIn, revealed, state } from '../../fakeKit';
import type { RoundCtx } from '../types';
import { TrackScene } from './scene';

const race = (over: Partial<StandState> = {}) => state({ kind: 'track', seed: 7, ...over });
const BAND = { top: 0.23, bottom: 0.9, aspect: 16 / 9 };
/** The projector draws its characters this far in the past, ms. */
const LAG = 100;

async function make(over: Partial<RoundCtx> = {}) {
  const bursts: string[] = [];
  const w = fakeCtx({ view: { shake() {} } as unknown as RoundCtx['view'], ...over });
  Object.assign(w.ctx.kit, { burst: (kind: string) => void bursts.push(kind) });
  const scene = new TrackScene(w.ctx);
  await scene.ready;
  return { ...w, scene, bursts, told: w.worlds.get('track')! };
}

describe('the track', () => {
  it('is laid once a question for its answers, on the room’s own course', async () => {
    const w = await make();
    w.scene.enter(race({ phase: 'countdown' }), false);
    const c = track.course(10, 4);
    const [laid] = w.told.get('lay') as [{ map: { h: number; zones: { id: string }[] }; bars: number[][]; land: number }];
    expect(laid.map.h).toBe(c.h);
    expect(laid.map.zones.map((z) => z.id)).toEqual(['А', 'Б', 'В', 'Г']);
    expect(laid.bars).toHaveLength(c.bars.length);
    expect(laid.land).toBe(track.GATE_Y + c.land);
    w.told.delete('lay');
    w.scene.change('open', race());
    expect(w.told.has('lay')).toBe(false);
  });

  it('a bar and a ball are drawn within 10 units of where the room has them for the characters on the screen', async () => {
    const w = await make();
    const c = track.course(10, 4);
    const [ball] = track.ballPlan(c, 7);
    w.scene.enter(race(), false);
    for (let at = 10.05; at < 16.9; at += 0.05) {
      w.told.delete('ball 0');
      w.scene.frame(w.frame(at, race()));
      const t = at * 1000 - 10_000 - LAG;
      const [, angle, fold] = w.told.get('bar 0') as number[];
      expect(Math.abs(angle - track.barAngle(c.bars[0], t)) * track.BAR_R).toBeLessThan(10);
      expect(fold).toBe(0);
      const y = track.ballY(c, ball, t);
      if (y === null) continue;
      const [, x, drawn] = w.told.get('ball 0') as number[];
      expect(Math.hypot(x - ball.x, drawn - y)).toBeLessThan(10);
    }
    expect(w.told.get('rope')).toEqual([2]);
  });

  it('the bars stop three seconds before zero and draw their arms in', async () => {
    const w = await make();
    const c = track.course(10, 4);
    w.scene.enter(race(), false);
    w.scene.frame(w.frame(17.5, race()));
    expect((w.told.get('bar 0') as number[]).slice(0, 3)).toEqual([0, track.barAngle(c.bars[0], 7000), 1]);
  });

  it('the boss comes down as the balls leave the wall, and as the floors go', async () => {
    const w = await make();
    const c = track.course(10, 4);
    const leaves = [...new Set(track.ballPlan(c, 7).map((b) => b.leftMs))].map((ms) => 10 + ms / 1000);
    w.scene.enter(race({ phase: 'countdown' }), false);
    const stomps: number[] = [];
    for (let at = 9; at < 20.8; at += 1 / 60) {
      const before = w.bossLog.length;
      w.scene.frame(w.frame(at, race()));
      if (w.bossLog.slice(before).includes('stomp')) stomps.push(at + w.ctx.boss.stompImpactS);
    }
    expect(stomps).toHaveLength(leaves.length + 1);
    [...leaves, 20.75].forEach((at, i) => expect(Math.abs(stomps[i] - at)).toBeLessThan(0.03));
  });

  it('someone hit goes over in the air where the room pushes it, and the bar that hit it stops for a blink', async () => {
    const w = await make();
    const c = track.course(10, 4);
    w.scene.enter(race(), false);
    const [bar] = c.bars;
    const a = track.barAngle(bar, 4000 - LAG);
    const x = bar.x + 100 * Math.cos(a);
    const y = bar.y + 100 * Math.sin(a);
    const actor = { ...w.place(4, x, y, flagsIn(-1, F_FROZEN)), hitAt: 14 };
    const out = w.draw();
    w.scene.frame(w.frame(14, race()));
    w.scene.actor(actor, { x, y, flags: actor.flags }, w.frame(14, race()), out);
    expect(w.cues).toContain('hit');
    w.scene.frame(w.frame(14.05, race()));
    expect((w.told.get('bar 0') as number[])[1]).toBeCloseTo(a, 5);
    w.scene.frame(w.frame(14.4, race()));
    expect((w.told.get('bar 0') as number[])[1]).toBeCloseTo(track.barAngle(bar, 4400 - LAG), 5);
    const mid = { ...w.draw(), x: x + 60, y };
    expect(w.scene.actor(actor, { x: x + 60, y, flags: actor.flags }, w.frame(14.2, race()), mid)).toBe(true);
    expect(mid.z).toBeGreaterThan(40);
    expect(mid.facing).toBeCloseTo(Math.PI / 2, 1);
  });
});

describe('the blow', () => {
  const film = async (over: Partial<RoundCtx> = {}, res = revealed({ kind: 'track', seed: 7 })) => {
    const w = await make(over);
    w.scene.enter(race(), false);
    const a = Object.assign(w.place(2, 160, 400, flagsIn(0, F_GHOST)), { seed: 0 });
    const at = (t: number) => {
      w.scene.frame(w.frame(t, res));
      // the room has taken it out of the pen already
      const out = { ...w.draw(), x: 160, y: 1000, ghost: true };
      w.scene.actor(a, { x: 160, y: 1000, flags: a.flags }, w.frame(t, res), out);
      return out;
    };
    w.clock.now = 20.1;
    w.scene.change('reveal', res);
    return { ...w, at };
  };

  it('throws up the wrong floors with whoever stands on them', async () => {
    const w = await film();
    expect(w.scene.blowAt()).toBeCloseTo(20.75);
    expect(w.at(20.4)).toMatchObject({ y: 400, z: 0, ghost: false });
    expect(w.scene.settled()).toBe(false);
    const flying = w.at(21.3);
    expect(flying.z).toBeGreaterThan(200);
    expect(flying.ghost).toBe(false);
    expect((w.told.get('plate 0') as number[])[1]).toBeGreaterThan(1);
    expect(w.told.get('plate 1')).toEqual([1, 0, 0]);
    expect(w.told.get('cross 1')).toEqual([1, 0]);
    expect(w.scene.settled()).toBe(true);
    expect(w.at(22.3)).toMatchObject({ y: 1000, z: 0, pose: 'lie' });
    // a ghost from two seconds after the blow on
    expect(w.at(23.4)).toMatchObject({ y: 1000, ghost: true });
    expect(w.cues).toEqual(['zero', 'blow', 'cheer', 'land', 'stun', 'rise']);
    expect(w.bursts).toContain('paper');
  });

  it('no floor says which is right until a quarter of a second before the blow', async () => {
    const w = await film();
    const told = (i: number) => ['plate', 'cross', 'letter', 'glow'].map((name) => JSON.stringify((w.told.get(`${name} ${i}`) ?? []).slice(1)));
    for (let t = 20; t < 20.49; t += 1 / 60) {
      w.told.delete('glow 1');
      w.at(t);
      const right = told(1).slice(0, 3);
      for (const i of [0, 2, 3]) expect(told(i).slice(0, 3)).toEqual(right);
      expect((w.told.get('glow 1') ?? [1, 0])[1]).toBe(0);
    }
    w.at(20.6);
    expect(w.told.get('plate 1')).toEqual([1, 0, 0]);
    expect((w.told.get('plate 0') as number[])[2]).toBeGreaterThan(0.5);
  });

  it('the gate the own character stands behind stays down until the blow, though the room has taken it away', async () => {
    const w = await film({ you: 2 });
    const down = () => (w.told.get('gate 0') as number[])[1];
    w.scene.frame({ ...w.frame(19.5, race()), dt: 1 });
    expect(down()).toBe(1);
    w.place(2, 160, 1000, flagsIn(-1, F_GHOST));
    w.at(20.7);
    expect(down()).toBe(1);
    w.scene.frame({ ...w.frame(21, revealed({ kind: 'track', seed: 7 })), dt: 1 });
    expect(down()).toBe(0);
  });

  it('a battle: whoever fell gets up, and its ice waits for that', async () => {
    const w = await film({ mixed: true });
    w.at(20.8);
    expect(w.at(21.5)).toMatchObject({ pose: 'lie', ice: false });
    expect(w.at(22.5)).toMatchObject({ pose: 'getup', ice: false });
    expect(w.cues).not.toContain('rise');
  });

  it('nobody erred: the boss goes over the wall, and is back when the class is let go', async () => {
    const all = revealed({ kind: 'track', seed: 7, res: { ...revealed().res!, stood: 2, of: 2, fell: [], back: [] } });
    const w = await film({}, all);
    w.at(20.8);
    w.at(22.6);
    expect(w.bossLog).toContain('stunned');
    w.at(24.6);
    expect(w.bossLog.slice(-2)[0]).toContain('"scale":0');
    w.scene.change('back', { ...all, floor: 'up' });
    w.at(25.6);
    expect(w.bossLog.slice(-2)[0]).toBe('body {"scale":1,"tilt":0,"roll":0}');
  });

  it('a result seen late has no film: the wrong floors are up, the camera is there', async () => {
    const w = await make();
    const late = revealed({ kind: 'track', seed: 7 });
    w.scene.enter(late, true);
    w.scene.frame(w.frame(22.5, late));
    expect((w.told.get('plate 0') as number[])[1]).toBeGreaterThan(1);
    expect(w.scene.blowAt()).toBeNull();
    expect(w.scene.camera(w.frame(22.5, late), BAND)).not.toBeNull();
    expect(w.cues).toEqual([]);
  });
});
