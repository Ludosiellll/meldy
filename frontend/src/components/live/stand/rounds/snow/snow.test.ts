/** «Снежки»: the train where the room has it, the boss's volleys, and the blow. */
import { describe, expect, it } from 'vitest';
import { train, type StandState } from '../../../../../lib/live/move';
import { fakeCtx, flagsIn, revealed, state } from '../../fakeKit';
import { SnowScene } from './scene';

const fight = (over: Partial<StandState> = {}) => state({ kind: 'snow', ...over });

async function make() {
  const w = fakeCtx();
  const scene = new SnowScene(w.ctx);
  await scene.ready;
  scene.enter(fight());
  return { ...w, scene, told: w.worlds.get('snow')! };
}

describe('the snow yard', () => {
  it('drives the train by the room’s clock and fills the wagon most of the class threw at', async () => {
    const w = await make();
    expect(w.told.has('lay 4')).toBe(true);
    w.place(1, 300, 700, flagsIn(2));
    w.place(2, 500, 700, flagsIn(2));
    w.place(3, 700, 700, flagsIn(-1));
    for (let i = 0; i < 120; i++) w.scene.frame(w.frame(12 + i / 60, fight()));
    const [xs] = w.told.get('train') as [number[]];
    expect(xs[3]).toBeCloseTo(train.wagonX(3, 4, 2000 + (119 * 1000) / 60));
    expect(w.told.get('load 2')![1]).toBeGreaterThan(0.9);
    expect(w.told.get('load 0')![1]).toBe(0);
    // everyone changed their mind
    for (const id of [1, 2]) w.place(id, 300, 700, flagsIn(0));
    for (let i = 0; i < 120; i++) w.scene.frame(w.frame(14 + i / 60, fight()));
    expect(w.told.get('load 2')![1]).toBe(0);
  });

  it('a volley is in the air until it lands, over its rings', async () => {
    const w = await make();
    w.scene.event({ t: 'ev', k: 'lob', at: 12_000, land: 13_400, s: [[300, 650], [900, 700]] });
    w.scene.frame(w.frame(12.7, fight()));
    expect(w.told.get('ring 1')!.slice(1)).toEqual([900, 700, 0.5]);
    expect(w.told.get('ball 1')![4]).toBeGreaterThan(0);
    w.scene.frame(w.frame(13.4, fight()));
    expect(w.told.get('ring 1')![3]).toBe(-1);
    expect(w.told.get('ball 1')![4]).toBe(0);
    expect(w.cues).toEqual(['lob']);
  });

  it('the train stands from zero on, and the blow tips the wrong wagons', async () => {
    const w = await make();
    w.clock.now = 20.1;
    const res = revealed({ kind: 'snow' });
    w.scene.change('reveal', res);
    w.scene.frame(w.frame(20.5, res));
    const [stood, before] = w.told.get('train') as [number[], number[]];
    expect([...stood][0]).toBeCloseTo(train.wagonX(0, 4, 10_000));
    expect([...before]).toEqual([0, 0, 0, 0]);
    w.scene.frame(w.frame(21.2, res));
    expect([...(w.told.get('train') as [number[], number[]])[1]]).toEqual([0.49, 0, 0.49, 0.49]);
    expect(w.scene.settled()).toBe(true);
  });
});
