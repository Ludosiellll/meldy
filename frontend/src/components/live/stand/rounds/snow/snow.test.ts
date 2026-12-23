/** «Снежки» as a whole: the class's throws, the boss's volleys, the snow over a pupil, and the blow. */
import { describe, expect, it } from 'vitest';
import { F_CAUGHT, F_FROZEN, F_GHOST, F_THROW, train, type StandState } from '../../../../../lib/live/move';
import { newDraw } from '../../actors';
import { revealed } from '../../fakeKit';
import { fight, yard } from './yard.testing';

const HELD = F_FROZEN | F_CAUGHT;
type Told = Map<string, unknown[]>;
const load = (told: Told, i: number) => (told.get(`load ${i}`)?.[1] ?? 0) as number;
const tilts = (told: Told) => [...(told.get('train') as [number[], number[]])[1]];
/** The slots of the balls of the class that are in the air. */
const flying = (told: Told) => [...told].filter(([k, v]) => k.startsWith('ball ') && Number(k.slice(5)) > 5 && (v[4] as number) > 0).map(([, v]) => v as number[]);
/** The heaps of the class. */
const heaps = (told: Told) => [...told].filter(([k, v]) => k.startsWith('heap ') && Number(k.slice(5)) < 64 && (v[3] as number) > 0);

describe('a throw in the snow yard', () => {
  it('goes from the hand into the wagon, and the snow stays there', async () => {
    const w = await yard();
    w.stand(1, 700, 700, -1);
    w.run(12, 12.1);
    w.stand(1, 700, 700, 1, F_THROW);
    // behind the hip first, over the head as it leaves
    const height: number[] = [];
    w.run(12.1, 12.4, fight(), () => height.push(flying(w.told)[0]?.[3] ?? 0));
    expect(height[1]).toBeLessThan(70);
    expect(height[5]).toBeGreaterThan(95);
    expect(height[8]).toBeGreaterThan(height[5]);
    expect(load(w.told, 1)).toBe(0);
    w.run(12.4, 14);
    expect(flying(w.told)).toHaveLength(0);
    expect(load(w.told, 1)).toBeGreaterThan(0.9);
    expect(w.cues).toEqual(['throw', 'land']);
  });

  it('comes down in its wagon wherever the train has gone meanwhile', async () => {
    const w = await yard({ you: 1 });
    w.stand(1, 700, 700, -1);
    for (let t = 10.2; t < 18; t += 1.13) {
      w.run(t, t + 0.05);
      const option = train.aim(700, 4, (t + 0.05) * 1000 - 10_000);
      w.scene.press(option);
      let last: number[] = [];
      w.run(t + 0.05, t + 1.05, fight(), () => (last = flying(w.told)[0] ?? last));
      const xs = (w.told.get('train') as [number[]])[0];
      expect(Math.abs(last[1] - xs[option])).toBeLessThan(75);
    }
  });

  it('the phone’s own is in the air at the press, once', async () => {
    const w = await yard({ you: 1 });
    w.stand(1, 700, 700, -1);
    w.run(12, 12.1);
    w.scene.press(2);
    w.run(12.1, 12.35);
    // the room says it too, a quarter of a second later
    w.stand(1, 700, 700, 2, F_THROW);
    w.run(12.35, 12.6);
    expect(flying(w.told)).toHaveLength(1);
    expect(w.cues).toEqual(['throw']);
  });

  it('uses the arms alone: the legs run on', async () => {
    const w = await yard();
    w.stand(1, 700, 700, -1);
    w.run(12, 12.1);
    w.stand(1, 700, 700, 1, F_THROW);
    const f = w.frame(12.1, fight(), w.poses);
    w.scene.frame(f);
    const out = { ...newDraw(), pose: 'run' as const, facing: 1 };
    w.scene.actor(w.actors.get(1)!, w.poses.get(1)!, f, out);
    expect(out.upper).toBe('throw');
    expect(out.pose).toBe('run');
    expect(out.z).toBe(0);
  });
});

describe('a volley of the boss', () => {
  const lob = { t: 'ev', k: 'lob', at: 12_000, land: 13_400, s: [[300, 650], [900, 700]] as [number, number][] } as const;

  it('shows its rings in the next frame, full when the balls are down', async () => {
    const w = await yard();
    w.run(11.9, 12);
    w.scene.event({ ...lob, s: [...lob.s] });
    w.scene.frame(w.frame(12.05, fight()));
    expect(w.told.get('ring 1')!.slice(1, 3)).toEqual([900, 700]);
    w.scene.frame(w.frame(12.7, fight()));
    expect(w.told.get('ring 1')![3]).toBeCloseTo(0.5);
    w.scene.frame(w.frame(13.39, fight()));
    expect(w.told.get('ring 1')![3]).toBeGreaterThan(0.98);
    const [, x, y] = w.told.get('ball 1') as number[];
    expect(Math.hypot(x - 900, y - 700)).toBeLessThan(20);
    w.scene.frame(w.frame(13.41, fight()));
    expect(w.told.get('ring 1')![3]).toBe(-1);
    expect(w.bossLog).toContain('lunge');
    expect(w.cues).toEqual(['lob', 'land']);
  });

  it('one that landed while the picture stood still is not thrown afterwards', async () => {
    // the kit's clock stops with the frames, the room's goes on: 9 s in a hidden tab
    let behind = 0;
    const w = await yard({ kitAt: (ms) => ms / 1000 - behind });
    w.run(11.9, 12);
    w.scene.event({ ...lob, s: [...lob.s] });
    w.run(12, 12.1);
    behind = 9;
    w.run(12.1, 12.2);
    expect(w.told.get('ring 1')![3]).toBe(-1);
    expect(w.bursts).toHaveLength(0);
  });

  it('the snow holds a pupil as long as the room does, and it throws again', async () => {
    const w = await yard();
    w.stand(1, 900, 700, 1);
    w.run(12, 13.4);
    w.stand(1, 900, 700, -1, HELD);
    w.run(13.4, 14.5);
    expect(heaps(w.told)).toHaveLength(1);
    expect(load(w.told, 1)).toBeLessThan(0.01);
    const f = w.frame(14.5, fight(), w.poses);
    const out = newDraw();
    w.scene.actor(w.actors.get(1)!, w.poses.get(1)!, f, out);
    expect(out.pose).toBe('idle');
    w.stand(1, 900, 700, -1);
    w.run(14.6, 15.4);
    expect(heaps(w.told)).toHaveLength(0);
    expect(w.cues).toEqual(['buried']);
  });
});

describe('the blow in the snow yard', () => {
  /** Two of three threw at Б, one at Г; the result comes 0.1 s after zero and the blow is at 20.75. */
  const ends = async (over: Parameters<typeof yard>[0] = {}, res: Partial<StandState> = {}, options = [1, 1, 3]) => {
    const w = await yard(over);
    options.forEach((o, i) => w.stand(i + 1, 500 + 200 * i, 700, o));
    w.run(17, 20.1);
    const fell = options.flatMap((o, i) => (o === 1 ? [] : [i + 1]));
    const st = revealed({ kind: 'snow', ...res }, fell);
    st.res = { ...st.res!, stood: 3 - fell.length, of: 3 };
    for (const id of fell) w.stand(id, 500 + 200 * (id - 1), 700, options[id - 1], F_GHOST);
    w.clock.now = 20.1;
    w.scene.change('reveal', st);
    return { ...w, st };
  };

  it('says nothing about the right answer until a third of a second before it', async () => {
    const w = await ends();
    expect(w.scene.blowAt()).toBeCloseTo(20.75);
    w.run(20.1, 20.39, w.st);
    expect(tilts(w.told)).toEqual([0, 0, 0, 0]);
    for (let i = 0; i < 4; i++) {
      expect(w.told.get(`load ${i}`)![2]).toBe(0);
      expect(w.told.get(`wagonLetter ${i}`)![1]).toBe(w.told.get('wagonLetter 0')![1]);
      expect(Math.abs(w.told.get(`press ${i}`)![1] as number)).toBeLessThan(1e-3);
    }
    // who missed is a ghost to the room already: not yet to the class
    const out = { ...newDraw(), ghost: true };
    w.scene.actor(w.actors.get(3)!, w.poses.get(3)!, w.frame(20.39, w.st, w.poses), out);
    expect(out.ghost).toBe(false);
    expect(w.scene.settled()).toBe(false);
  });

  it('tips the wrong wagons, buries who missed and makes a snowman of the boss, who breaks out again', async () => {
    const w = await ends();
    w.run(20.1, 22.4, w.st);
    expect(tilts(w.told)).toEqual([0.49, 0, 0.49, 0.49].map((t) => expect.closeTo(t, 5)));
    expect(heaps(w.told)).toHaveLength(1);
    expect(w.man.size).toBeGreaterThan(1);
    expect(w.scene.settled()).toBe(true);
    const cheering = newDraw();
    w.scene.actor(w.actors.get(1)!, w.poses.get(1)!, w.frame(22.4, w.st, w.poses), cheering);
    expect(cheering.pose).toBe('cheer');
    w.run(22.4, 24, w.st);
    expect(w.man.size).toBe(0);
    expect(w.cues).toEqual(expect.arrayContaining(['blow', 'snowman', 'cheer', 'burst']));
    w.scene.change('back', { ...w.st, floor: 'up' });
    w.run(24, 25.2, w.st);
    expect(heaps(w.told)).toHaveLength(0);
    expect(w.cues).toContain('rise');
  });

  it('nobody right: no shot at the boss, he laughs', async () => {
    const w = await ends({}, {}, [0, 2, 3]);
    w.run(20.1, 23, w.st);
    expect(w.man.size).toBe(0);
    expect(heaps(w.told)).toHaveLength(3);
    expect(w.bossLog).toContain('warn');
    expect(w.cues).not.toContain('snowman');
  });

  it('several right answers: each of their wagons fires, none of them tips', async () => {
    const w = await ends({}, {}, [1, 1, 3]);
    const both = { ...w.st, res: { ...w.st.res!, keys: [1, 3], fell: [], back: [], stood: 3 } };
    w.scene.change('late', both);
    w.run(20.2, 21.8, both);
    expect(tilts(w.told).map((t) => Math.round(t * 100))).toEqual([49, 0, 49, 0]);
    expect(heaps(w.told)).toHaveLength(0);
  });

  it('a battle that is won leaves the snowman standing', async () => {
    const w = await ends({ mixed: true });
    expect(w.scene.bossBlow(true)).toBe(true);
    w.run(20.1, 25.5, w.st);
    expect(w.man.size).toBeGreaterThan(1);
    expect(w.cues).not.toContain('burst');
  });

  it('seen late, it stands there without the film', async () => {
    const w = await yard();
    w.stand(1, 500, 700, 1);
    w.stand(2, 900, 700, 0);
    w.clock.now = 23;
    const st = revealed({ kind: 'snow' });
    w.scene.enter(st, true);
    expect(w.scene.blowAt()).toBeNull();
    w.run(23, 24, st);
    expect(w.cues).toEqual([]);
    expect(tilts(w.told)[0]).toBeCloseTo(0.49);
    expect(w.man.size).toBe(0);
  });

  it('with less motion the camera and the boss stay where they are, and all of it still happens', async () => {
    const w = await ends({ calm: true });
    const band = { top: 0.228, bottom: 0.902, aspect: 16 / 9 };
    const still = w.scene.camera(w.frame(20.1, w.st), band);
    w.run(20.1, 22.3, w.st, (at) => expect(w.scene.camera(w.frame(at, w.st), band)).toEqual(still));
    expect(w.man.size).toBeGreaterThan(1);
    expect(heaps(w.told)).toHaveLength(1);
  });

  it('gives the boss back as it found him', async () => {
    const w = await ends();
    w.run(20.1, 22.2, w.st);
    w.scene.leave();
    const [body, place] = w.bossLog.slice(-2);
    expect(body).toBe('body {"scale":1,"tilt":0,"roll":0}');
    expect(place).toMatch(/^at 800 520/);
  });
});
