/** The run round against a kit that writes its calls down: the reveal's moments, the fall, the return, the hunters. */
import { describe, expect, it, vi } from 'vitest';
import { F_GHOST, KIND_NPC, type Pose } from '../../../../../lib/live/move';
import { fakeCtx, flagsIn, revealed, state } from '../../fakeKit';
import { Pack } from './pack';
import { RunScene } from './scene';

const pose = (x: number, y: number, flags: number): Pose => ({ x, y, flags });

/** Two characters: 1 on the right zone Б, 2 on А. The question is open, its alarm not yet rung. */
function round(over: Parameters<typeof fakeCtx>[0] = {}) {
  const w = fakeCtx(over);
  const scene = new RunScene(w.ctx, null);
  const stood = w.place(1, 1200, 300, flagsIn(1));
  const fell = w.place(2, 200, 300, flagsIn(0));
  scene.enter(state());
  scene.frame(w.frame(12, state()));
  w.cues.length = 0;
  /** The character as the round draws it at `at`. */
  const drawn = (a: typeof stood, at: number, st = revealed(), to = a) => {
    const out = { ...w.draw(), x: to.x, y: to.y, ghost: (a.flags & F_GHOST) !== 0 };
    scene.actor(a, pose(to.x, to.y, a.flags), w.frame(at, st), out);
    return out;
  };
  return { ...w, scene, stood, fell, drawn };
}

describe('the run round', () => {
  it('names the zones of the question and closes the rest', () => {
    const w = fakeCtx();
    new RunScene(w.ctx, null).enter(state({ q: { text: 'Кто?', options: ['да', 'нет'] } }));
    expect(w.arenaLog).toContain('labels да,нет,,,,');
    expect(w.arenaLog).toContain('closed В,Г,Д,Е');
  });

  it('the boss jumps to land on its stage as the question opens, lights the zones and points; a page that came later sees none of it', () => {
    const w = fakeCtx();
    const scene = new RunScene(w.ctx, null);
    const soon = state({ phase: 'countdown' });
    scene.enter(soon);
    w.bossLog.length = 0;
    scene.frame(w.frame(10 - 0.86, soon));
    expect(w.bossLog).toEqual([]);
    scene.frame(w.frame(10 - 0.84, soon));
    scene.frame(w.frame(9.99, soon));
    expect(w.bossLog).toEqual(['stomp']);
    expect(w.arenaLog).not.toContain('edges');
    // the state of the open question may come a moment later
    scene.frame(w.frame(10.01, soon));
    scene.frame(w.frame(10.05, state()));
    expect(w.bossLog).toEqual(['stomp', 'point']);
    expect(w.arenaLog.filter((l) => l === 'edges')).toHaveLength(1);
    expect(w.kitLog).toContain('shake 0.12');
    expect(w.cues).toEqual(['start']);
    // a jump at the start is not the blow
    expect(scene.blowAt()).toBeNull();
    expect(round().arenaLog).not.toContain('edges');
  });

  it('rings at the last seconds, jumps at zero, and blows when the boss lands', () => {
    const w = round();
    w.scene.frame(w.frame(16.9, state()));
    expect(w.cues).toEqual([]);
    w.scene.frame(w.frame(17.01, state()));
    expect(w.arenaLog).toContain('tremble 17.01 20');
    w.scene.frame(w.frame(18.5, state()));
    expect(w.cues).toEqual(['warn']);
    // the light goes down with the seconds
    expect(w.kitLog[w.kitLog.length - 1]).toBe('tension 0.50');
    expect(w.scene.blowAt()).toBeNull();
    w.scene.frame(w.frame(20.01, state()));
    expect(w.cues).toEqual(['warn', 'zero']);
    expect(w.bossLog.slice(-2)).toEqual(['warn', 'stomp']);
    const blow = w.scene.blowAt()!;
    expect(blow).toBeCloseTo(20 + 0.85, 1);
    w.scene.change('reveal', revealed());
    // the floor goes at the blow the jump had planned
    expect(w.arenaLog[w.arenaLog.length - 1]).toBe('collapse Б');
    expect(w.dropAt()).toBe(blow);
    w.scene.frame(w.frame(blow - 0.01, revealed()));
    expect(w.cues).toEqual(['warn', 'zero']);
    w.scene.frame(w.frame(blow, revealed()));
    expect(w.cues).toEqual(['warn', 'zero', 'blow']);
    expect(w.kitLog[w.kitLog.length - 1]).toBe('tension 0.00');
  });

  it('in the last seconds whoever stands is on guard, turned to the boss; one on no answer hops; before them nobody', () => {
    const w = round();
    const lost = w.place(3, 800, 800, flagsIn(-1));
    expect(w.drawn(w.stood, 16, state())).toMatchObject({ pose: 'idle', facing: null });
    for (let t = 17; t < 20; t += 1 / 60) w.scene.frame(w.frame(t, state()));
    expect(w.drawn(w.stood, 19, state())).toMatchObject({ pose: 'ready', z: 0 });
    // the boss is to the left of it and down the map
    expect(w.drawn(w.stood, 19, state()).facing).toBeCloseTo(Math.atan2(-400, 220));
    const heights = Array.from({ length: 30 }, (_, i) => w.drawn(lost, 19 + i / 30, state()).z);
    expect(Math.max(...heights)).toBeGreaterThan(8);
    expect(Math.min(...heights)).toBe(0);
    // one who runs, runs
    const out = { ...w.draw(), x: 1200, y: 300, pose: 'run' as const };
    w.scene.actor(w.stood, pose(1200, 300, flagsIn(1)), w.frame(19, state()), out);
    expect(out.pose).toBe('run');
  });

  it('whoever stood turns to the class and hops, whoever fell totters, drops after its tile and climbs out as a ghost', () => {
    const w = round();
    w.scene.frame(w.frame(20.01, state()));
    w.scene.change('reveal', revealed());
    const blow = w.scene.blowAt()!;
    for (let t = blow - 0.5; t < blow + 0.2; t += 1 / 60) w.scene.frame(w.frame(t, revealed()));
    expect(w.drawn(w.stood, blow + 0.25).pose).toBe('idle');
    const joy = Array.from({ length: 60 }, (_, i) => w.drawn(w.stood, blow + 1 + i / 30));
    expect(joy.every((o) => (o.pose === 'cheer' || o.pose === 'fall') && Math.cos(o.facing!) > 0.9)).toBe(true);
    expect(Math.max(...joy.map((o) => o.z))).toBeGreaterThan(15);
    // its tile goes half a second after the blow: until then it totters, its arms going up, then hangs, then drops
    expect(w.drawn(w.fell, blow + 0.45)).toMatchObject({ pose: 'ready', upper: 'fall', z: 0, ghost: false, ice: false });
    expect(w.drawn(w.fell, blow + 0.53)).toMatchObject({ pose: 'fall', z: 0 });
    const falling = w.drawn(w.fell, blow + 1);
    expect(falling).toMatchObject({ pose: 'fall', x: 200, y: 300 });
    expect(falling.z).toBeLessThan(-50);
    expect(w.drawn(w.fell, blow + 1.9)).toMatchObject({ pose: 'idle', ghost: true, ice: false });
    for (let t = blow; t < blow + 2; t += 1 / 60) w.scene.frame(w.frame(t, revealed()));
    expect(w.cues.filter((c) => c === 'cheer' || c === 'rise')).toEqual(['cheer', 'rise']);
    expect(w.arenaLog).toContain('brighten Б 0.12');
  });

  it('the fastest hops twice as high, once under paper', () => {
    const w = round();
    const st = revealed();
    st.res!.fastest = { id: 1, pts: 1000, ms: 1200 };
    w.scene.frame(w.frame(20.01, state()));
    w.scene.change('reveal', st);
    const blow = w.scene.blowAt()!;
    const z = Array.from({ length: 90 }, (_, i) => w.drawn(w.stood, blow + 0.5 + i / 60, st).z);
    expect(Math.max(...z)).toBeGreaterThan(38);
    expect(w.kitLog.filter((l) => l.startsWith('paper'))).toEqual(['paper 12']);
  });

  it('a second row of answers lowers the arena under it', () => {
    for (const mixed of [true, false]) {
      let second = 0;
      const w = round({ mixed, second: () => second });
      const tops: number[] = [];
      vi.spyOn(w.ctx.view, 'framing').mockImplementation((spec) => {
        tops.push(spec.margins!.top!);
        return { eye: { x: 800, y: 1900, z: 1500 }, target: { x: 800, y: 520, z: 0 }, fov: 38, shift: { x: 0, y: 0 } };
      });
      const band = { top: 0.3, bottom: 1, aspect: 1.6 };
      w.scene.camera(w.frame(16, state()), band);
      const five = state({ qi: 1, phase: 'countdown', q: { text: 'Кто?', options: ['a', 'b', 'c', 'd', 'e'] } });
      w.scene.change('question', five);
      second = 0.07;
      w.scene.camera(w.frame(26, five), band);
      expect(tops.map((t) => +t.toFixed(3))).toEqual([0.3, 0.37]);
    }
  });

  it('asked for less motion: nobody hops or spins, the camera stands still', () => {
    const w = round({ calm: true });
    w.scene.frame(w.frame(18, state()));
    expect(w.arenaLog.some((l) => l.startsWith('tremble'))).toBe(false);
    w.scene.frame(w.frame(20.01, state()));
    w.scene.change('reveal', revealed());
    const blow = w.scene.blowAt()!;
    for (let t = blow + 0.7; t < blow + 2.5; t += 0.1) expect(w.drawn(w.stood, t)).toMatchObject({ pose: 'cheer', z: 0, squash: 0 });
    const band = { top: 0.2, bottom: 0.9, aspect: 1.6 };
    const still = structuredClone(w.scene.camera(w.frame(blow + 0.5, revealed()), band));
    expect(w.scene.camera(w.frame(blow + 2, revealed()), band)).toEqual(still);
  });

  it('several right answers: every one of their zones stays, and whoever stands on any cheers', () => {
    const w = round();
    const st = revealed({}, []);
    st.res!.keys = [0, 1];
    w.scene.frame(w.frame(20.01, state()));
    w.scene.change('reveal', st);
    expect(w.arenaLog[w.arenaLog.length - 1]).toBe('collapse А,Б');
    const at = w.scene.blowAt()! + 1;
    for (const a of [w.stood, w.fell]) expect(w.drawn(a, at, st).facing).not.toBeNull();
  });

  it('a result before the boss jumped starts the jump; one that came after its blow drops the floor at once', () => {
    const early = round();
    early.clock.now = 20;
    early.scene.change('reveal', revealed());
    expect(early.cues).toEqual(['zero']);
    const late = round();
    late.scene.frame(late.frame(20.01, state()));
    late.clock.now = 25;
    late.scene.change('reveal', revealed());
    expect(late.dropAt()).toBeCloseTo(25.05);
  });

  it('the floor comes back with the fallen, each out of its ghost with a hop; one revived in a full game hops on', () => {
    for (const mixed of [false, true]) {
      const w = round({ mixed });
      w.scene.frame(w.frame(20.01, state()));
      w.scene.change('reveal', revealed());
      w.scene.frame(w.frame(23, revealed()));
      expect(w.scene.settled()).toBe(true);
      w.scene.change('back', revealed({ floor: 'up' }));
      expect(w.arenaLog[w.arenaLog.length - 1]).toBe('restore');
      expect(w.cues[w.cues.length - 1]).toBe('back');
      expect(w.kitLog).toContain('dust 6');
      const z = Array.from({ length: 90 }, (_, i) => w.drawn(w.fell, 23 + i / 60));
      expect(z.every((o) => !o.ghost && o.ice)).toBe(true);
      const landings = z.filter((o, i) => o.z === 0 && (z[i - 1]?.z ?? 0) > 0).length;
      expect(landings).toBe(mixed ? 1 : 2);
      expect(w.drawn(w.fell, 26)).toMatchObject({ pose: 'idle', z: 0 });
    }
  });

  it('one who runs off his zone while the floor is still rising does not dip with a tile that is on its way', () => {
    const w = round();
    w.scene.frame(w.frame(20.01, state()));
    w.scene.change('reveal', revealed());
    w.scene.frame(w.frame(23, revealed()));
    vi.spyOn(w.ctx.arena, 'floorAt').mockReturnValue(-60);
    expect(w.drawn(w.stood, 23).z).toBe(-60);
    w.scene.change('back', revealed({ floor: 'up' }));
    expect(w.drawn(w.stood, 25, revealed({ floor: 'up' }), { ...w.stood, y: 500 })).toMatchObject({ z: 0, pose: 'idle' });
  });

  it('frames slower than the drop: the return waits, one frame shows the floor down with everyone where they stood', () => {
    const w = round();
    w.scene.frame(w.frame(20.01, state()));
    w.scene.change('reveal', revealed());
    expect(w.scene.settled()).toBe(false);
    w.scene.frame(w.frame(20.9, revealed(), new Map(), 0.9));
    expect(w.dropAt()).toBeLessThan(20.9);
    // the room has everyone walking again: the picture still holds the moment before
    expect(w.drawn(w.stood, 20.9, revealed(), { ...w.stood, x: 1300 })).toMatchObject({ x: 1200, facing: null });
    expect(w.scene.settled()).toBe(true);
  });

  it('found in the middle of the reveal, the floor is already down and nothing is played', () => {
    const w = fakeCtx();
    const scene = new RunScene(w.ctx, null);
    w.clock.now = 22;
    scene.enter(revealed());
    scene.frame(w.frame(22.02, revealed()));
    expect(w.dropAt()).toBeLessThan(15);
    expect(scene.blowAt()).toBeNull();
    expect(w.cues).toEqual([]);
  });

  it('leaves the arena whole and the boss at rest, unless it lies defeated', () => {
    const w = round();
    w.scene.leave();
    expect(w.arenaLog[w.arenaLog.length - 1]).toBe('restore');
    expect(w.ctx.boss.phase).toBe('idle');
    w.ctx.boss.setPhase('stunned');
    w.scene.leave();
    expect(w.ctx.boss.phase).toBe('stunned');
  });
});

describe('the hunters of a chase', () => {
  const chase = () => state({ chase: true });

  function hunt() {
    const w = fakeCtx();
    const scene = new RunScene(w.ctx, new Pack(w.ctx));
    scene.enter(chase());
    w.bossLog.length = 0;
    const run = (at: number, npcs: Array<[number, number, number]>, dt?: number) =>
      scene.frame(w.frame(at, chase(), new Map(npcs.map(([id, x, y]) => [id, pose(x, y, KIND_NPC)])), dt));
    return { ...w, scene, run };
  }

  it('the boss leaps off its stage to the first hunter and runs on from there; a copy grows where each other one is', () => {
    const w = hunt();
    w.run(11, [[90, 700, 600], [91, 900, 600]]);
    expect(w.cues).toEqual(['roar']);
    // from the top of its stage, over the floor, down where the room has the hunter by then
    expect(w.bossLog).toContain('at 800 520 25');
    w.run(11.225, [[90, 690, 600], [91, 910, 600]]);
    const [, x, y, z] = w.bossLog.filter((l) => l.startsWith('at')).pop()!.split(' ').map(Number);
    expect(x).toBeCloseTo(745);
    expect(y).toBeCloseTo(560);
    expect(z).toBeGreaterThan(70);
    w.run(11.5, [[90, 680, 600], [91, 920, 600]]);
    expect(w.bossLog[w.bossLog.length - 1]).toBe('at 680 600 undefined');
    expect(w.kitLog).toContain('shake 0.12');
    w.run(11.6, [[90, 670, 600], [91, 930, 600]]);
    expect(w.cues).toEqual(['roar']);
    expect(w.made).toHaveLength(1);
    const copy = w.made[0].log;
    expect(copy[0]).toBe('body {"scale":0}');
    expect(copy).toContain('body {"scale":1}');
    expect(copy).toContain('at 930 600 undefined');
  });

  it('a catch: the hunter next to it strikes; the character flies off, turns once, slides on its back, gets up', () => {
    const w = hunt();
    w.run(11, [[90, 700, 500], [91, 1200, 500]]);
    const a = w.place(5, 1190, 510, flagsIn(1));
    w.scene.event({ t: 'ev', k: 'caught', id: 5, by: 91 });
    expect(w.made[0].log).toContain('blow');
    expect(w.bossLog).not.toContain('blow');
    expect(w.cues).not.toContain('hit');
    // the room says so with the position: it is heard in the frame it is seen
    a.hitAt = 12;
    let step = 0;
    const seen = Array.from({ length: 120 }, (_, i) => {
      const at = 12 + i / 60;
      // the room moves it 500 units to the right in half a second and stops it there
      const x = 1190 + 500 * Math.min(1, (i / 60) * 2);
      const out = { ...w.draw(), x, y: 510, facing: Math.PI / 2 };
      const moved = w.scene.actor(a, pose(x, 510, flagsIn(1)), w.frame(at, chase()), out);
      step = Math.max(step, Math.hypot(out.x - a.x, out.y - a.y));
      a.x = out.x;
      return { ...out, moved, u: i / 60 };
    });
    expect(w.cues.filter((c) => c === 'hit')).toHaveLength(1);
    expect(step).toBeLessThan(30);
    const fly = seen.filter((o) => o.u < 0.44);
    expect(Math.max(...fly.map((o) => o.z))).toBeGreaterThan(65);
    expect(fly[fly.length - 1].lean).toBeCloseTo(-2 * Math.PI, 0);
    // thrown on its back: its face to the hunter it flies from
    expect(Math.sin(fly[10].facing!)).toBeCloseTo(-1);
    expect(seen.find((o) => o.u > 0.6)).toMatchObject({ pose: 'lie', z: 0, lean: 0 });
    expect(seen.find((o) => o.u > 0.9)!.pose).toBe('getup');
    expect(seen[119]).toMatchObject({ pose: 'idle', x: 1690 });
  });

  it('called off, the copies shrink in a puff and the boss leaps home, ringing if the last seconds are on', () => {
    const w = hunt();
    w.run(18, [[90, 900, 520], [91, 1200, 500]]);
    w.run(18.5, [[90, 900, 520], [91, 1200, 500]]);
    w.run(18.55, [], 0.05);
    w.run(18.7, [], 0.15);
    expect(w.made[0].log).not.toContain('disposed');
    expect(w.made[0].log[w.made[0].log.length - 1]).toMatch(/^body \{"scale":0\.50/);
    w.run(19.1, [], 0.4);
    expect(w.made[0].log[w.made[0].log.length - 1]).toBe('disposed');
    expect(w.bossLog.slice(-2)).toEqual(['at 800 520 undefined', 'warn']);
  });

  it('leaves at once when the round goes off in the middle of the hunt', () => {
    const w = hunt();
    w.run(12, [[90, 300, 300], [91, 1200, 500]]);
    w.scene.leave();
    expect(w.made[0].log).toContain('disposed');
    expect(w.bossLog.slice(-2)).toEqual(['at 800 520 undefined', 'idle']);
  });
});
