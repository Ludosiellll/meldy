/** The run round against a kit that writes its calls down: the reveal's moments, the fall, the return, the hunters. */
import { describe, expect, it } from 'vitest';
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

  it('rings at the last seconds, jumps at zero, and blows when the boss lands', () => {
    const w = round();
    w.scene.frame(w.frame(16.9, state()));
    expect(w.cues).toEqual([]);
    w.scene.frame(w.frame(17.01, state()));
    w.scene.frame(w.frame(18, state()));
    expect(w.cues).toEqual(['warn']);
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
  });

  it('whoever stood cheers, whoever fell drops with the tile and climbs out as a ghost, one cue each', () => {
    const w = round();
    w.scene.frame(w.frame(20.01, state()));
    w.scene.change('reveal', revealed());
    const blow = w.scene.blowAt()!;
    expect(w.drawn(w.stood, blow + 0.2).pose).toBe('idle');
    expect(w.drawn(w.stood, blow + 1).pose).toBe('cheer');
    expect(w.drawn(w.stood, blow + 3.3).pose).toBe('idle');
    expect(w.drawn(w.fell, blow + 0.3)).toMatchObject({ pose: 'idle', z: 0, ghost: false, ice: false });
    const falling = w.drawn(w.fell, blow + 0.9);
    expect(falling).toMatchObject({ pose: 'fall', x: 200, y: 300 });
    expect(falling.z).toBeLessThan(-50);
    expect(w.drawn(w.fell, blow + 1.8)).toMatchObject({ pose: 'idle', ghost: true, ice: false });
    for (let t = blow; t < blow + 2; t += 1 / 60) w.scene.frame(w.frame(t, revealed()));
    expect(w.cues.filter((c) => c === 'cheer' || c === 'rise')).toEqual(['cheer', 'rise']);
  });

  it('several right answers: every one of their zones stays, and whoever stands on any cheers', () => {
    const w = round();
    const st = revealed({}, []);
    st.res!.keys = [0, 1];
    w.scene.frame(w.frame(20.01, state()));
    w.scene.change('reveal', st);
    expect(w.arenaLog[w.arenaLog.length - 1]).toBe('collapse А,Б');
    const at = w.scene.blowAt()! + 1;
    expect(w.drawn(w.stood, at, st).pose).toBe('cheer');
    expect(w.drawn(w.fell, at, st).pose).toBe('cheer');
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

  it('the floor comes back with the fallen: a full game’s cheer, a battle’s do not', () => {
    for (const mixed of [false, true]) {
      const w = round({ mixed });
      w.scene.frame(w.frame(20.01, state()));
      w.scene.change('reveal', revealed());
      w.scene.frame(w.frame(23, revealed()));
      expect(w.scene.settled()).toBe(true);
      w.scene.change('back', revealed({ floor: 'up' }));
      expect(w.arenaLog[w.arenaLog.length - 1]).toBe('restore');
      expect(w.cues[w.cues.length - 1]).toBe('back');
      expect(w.drawn(w.fell, 24)).toMatchObject({ pose: mixed ? 'idle' : 'cheer', ghost: false, ice: true });
    }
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

  it('the boss is the first hunter, a copy of it each other one; the roar once', () => {
    const w = hunt();
    w.run(11, [[90, 700, 500], [91, 900, 500]]);
    w.run(11.1, [[90, 690, 500], [91, 910, 500]]);
    expect(w.cues).toEqual(['roar']);
    expect(w.bossLog).toContain('at 690 500');
    expect(w.made).toHaveLength(1);
    expect(w.made[0].log).toContain('at 910 500');
  });

  it('a catch: the hunter next to it strikes, the character is hit', () => {
    const w = hunt();
    w.run(11, [[90, 700, 500], [91, 1200, 500]]);
    const a = w.place(5, 1190, 510, flagsIn(1));
    w.scene.event({ t: 'ev', k: 'caught', id: 5, by: 91 });
    expect(w.made[0].log).toContain('blow');
    expect(w.bossLog).not.toContain('blow');
    expect(a.log).toContain('pose hit');
    expect(w.cues).toContain('hit');
  });

  it('called off, the copies go and the boss runs home, ringing if the last seconds are on', () => {
    const w = hunt();
    w.run(18.5, [[90, 900, 520], [91, 1200, 500]]);
    w.run(18.55, [], 0.05);
    expect(w.made[0].log).toContain('disposed');
    expect(w.bossLog).toContain('at 865 520');
    w.run(19, [], 0.4);
    expect(w.bossLog.slice(-2)).toEqual(['at 800 520', 'warn']);
  });

  it('leaves at once when the round goes off in the middle of the hunt', () => {
    const w = hunt();
    w.run(12, [[90, 300, 300], [91, 1200, 500]]);
    w.scene.leave();
    expect(w.made[0].log).toContain('disposed');
    expect(w.bossLog.slice(-2)).toEqual(['at 800 520', 'idle']);
  });
});
