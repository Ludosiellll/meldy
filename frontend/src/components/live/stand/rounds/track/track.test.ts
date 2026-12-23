/** «Полоса препятствий»: the things of the room's course where the room has them, and the blow. */
import { describe, expect, it } from 'vitest';
import { F_GHOST, track, type StandState } from '../../../../../lib/live/move';
import { fakeCtx, flagsIn, revealed, state } from '../../fakeKit';
import { TrackScene } from './scene';

const race = (over: Partial<StandState> = {}) => state({ kind: 'track', seed: 7, ...over });

async function make() {
  const w = fakeCtx();
  const scene = new TrackScene(w.ctx);
  await scene.ready;
  return { ...w, scene, told: w.worlds.get('track')! };
}

describe('the track', () => {
  it('is laid once a question for its answers, on the room’s own course', async () => {
    const w = await make();
    w.scene.enter(race({ phase: 'countdown' }));
    const c = track.course(10, 4);
    const [laid] = w.told.get('lay') as [{ map: { h: number; zones: { id: string }[] }; bars: number[][] }];
    expect(laid.map.h).toBe(c.h);
    expect(laid.map.zones.map((z) => z.id)).toEqual(['А', 'Б', 'В', 'Г']);
    expect(laid.bars).toHaveLength(c.bars.length);
    w.told.delete('lay');
    w.scene.change('open', race());
    expect(w.told.has('lay')).toBe(false);
  });

  it('turns the bars and rolls the balls by the room’s clock; the bars rise three seconds before zero', async () => {
    const w = await make();
    const c = track.course(10, 4);
    w.scene.enter(race());
    w.scene.frame(w.frame(14, race()));
    expect(w.told.get('bar 0')).toEqual([0, track.barAngle(c.bars[0], 4000), 0]);
    const ball = track.ballPlan(c, 7)[0];
    expect(w.told.get('ball 0')!.slice(1, 4)).toEqual([ball.x, track.ballY(c, ball, 4000), 0]);
    expect(w.told.get('rope')).toEqual([1]);
    w.scene.frame(w.frame(17.5, race()));
    expect(w.told.get('bar 0')).toEqual([0, track.barAngle(c.bars[0], 7000), 1]);
  });

  it('the blow turns up the floors of the wrong pens; whoever missed stands in its pen until then', async () => {
    const w = await make();
    w.scene.enter(race());
    const a = w.place(2, 160, 400, flagsIn(0, F_GHOST));
    const at = (t: number, st: StandState) => {
      w.scene.frame(w.frame(t, st));
      // the room has taken it out of the pen already
      const out = { ...w.draw(), x: 160, y: 700, ghost: true };
      w.scene.actor(a, { x: 160, y: 700, flags: a.flags }, w.frame(t, st), out);
      return [out.y, out.ghost];
    };
    w.clock.now = 20.1;
    const res = revealed({ kind: 'track', seed: 7 });
    w.scene.change('reveal', res);
    expect(w.scene.blowAt()).toBeCloseTo(20.75);
    expect(at(20.5, res)).toEqual([400, false]);
    expect(w.told.get('plate 0')).toEqual([0, 0, 1]);
    expect(w.scene.settled()).toBe(false);
    expect(at(21.2, res)).toEqual([700, true]);
    expect(w.told.get('plate 0')![1]).toBeGreaterThan(1);
    expect(w.told.get('plate 1')).toEqual([1, 0, 0]);
    expect(w.scene.settled()).toBe(true);
    expect(w.cues).toEqual(['warn', 'zero', 'blow', 'cheer']);
  });
});
