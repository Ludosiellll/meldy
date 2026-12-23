import { describe, expect, it } from 'vitest';
import { F_CAUGHT, F_FROZEN, F_GHOST, track, type StandState } from '../../../../../lib/live/move';
import { flagsIn, revealed, state } from '../../fakeKit';
import { FlatTrack } from './flat';

/** A canvas that writes down the calls it gets, and the colour each fill was made in. */
function paper() {
  const calls: [string, ...unknown[]][] = [];
  const c = new Proxy({} as Record<string, unknown>, {
    get: (o, name: string) => o[name] ?? ((...args: unknown[]) => void calls.push([name, ...args])),
  }) as unknown as CanvasRenderingContext2D;
  return { c, of: (name: string) => calls.filter(([n]) => n === name) };
}

const race = (over: Partial<StandState> = {}) => state({ kind: 'track', seed: 7, ...over });
const course = track.course(10, 4);
const draw = (flat: FlatTrack, part: 'under' | 'over', t: number, st = race()) => {
  const p = paper();
  flat[part](p.c, st, t);
  return p;
};

const letters = (flat: FlatTrack, t: number, st = race()) => draw(flat, 'over', t, st).of('fillText');

describe('the track without 3D', () => {
  it('has a pen with its letter for each answer', () => {
    expect(letters(new FlatTrack(), 12_000).map(([, text]) => text)).toEqual(['А', 'Б', 'В', 'Г']);
  });

  it('keeps every letter on the screen and in order when the gates are far', () => {
    const flat = new FlatTrack();
    draw(flat, 'under', 12_000);
    const { x, w } = flat.view(race(), { x: 1100, y: 1500 });
    const at = letters(flat, 12_000).map(([, , left]) => left as number);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    for (const left of at) expect(Math.abs(left - x)).toBeLessThan(w / 2 - 35);
  });

  it('turns the bars as the own step meets them and stops them three seconds before zero', () => {
    const flat = new FlatTrack();
    const turned = (t: number) => draw(flat, 'under', t).of('rotate')[0][1];
    expect(turned(13_000)).toBeCloseTo(track.barAngle(course.bars[0], 3090));
    expect(turned(18_000)).toBeCloseTo(track.barAngle(course.bars[0], 7000));
  });

  it('draws a ball where the room has it, over whoever is above it', () => {
    const flat = new FlatTrack();
    const [ball] = track.ballPlan(course, 7);
    const t = 10_000 + ball.leftMs + track.FLY_MS + 600;
    const y = track.ballY(course, ball, t - 10_000 + 90)!;
    const has = (part: 'under' | 'over') => draw(flat, part, t).of('translate').some(([, x, at]) => x === ball.x && Math.abs((at as number) - y) < 10);
    flat.view(race(), { x: 600, y: y - 300 });
    expect([has('under'), has('over')]).toEqual([false, true]);
    draw(flat, 'under', t + 100);
    for (let k = 0; k < 40; k++) {
      draw(flat, 'under', t + 100 + 100 * k);
      flat.view(race(), { x: 600, y: y + 300 });
    }
    expect([has('under'), has('over')]).toEqual([true, false]);
  });

  it('gives nothing away before the blow, then crosses out every wrong pen', () => {
    const flat = new FlatTrack();
    const st = revealed({ kind: 'track', seed: 7 });
    const strokes = (t: number) => draw(flat, 'under', t, st).of('stroke').length;
    const before = strokes(20_700);
    const same = draw(flat, 'under', 20_700, race({ phase: 'reveal', floor: 'down' })).of('stroke').length;
    expect(before).toBe(same);
    expect(letters(flat, 21_300, st).map(([, text]) => text)).toEqual(['Б']);
  });

  it('a hit turns the character over once and lets it lie, then it is as the room has it', () => {
    const flat = new FlatTrack();
    const hit = { x: 500, y: 900, flags: flagsIn(-1, F_CAUGHT | F_FROZEN) };
    expect(flat.actor(1, { ...hit, flags: flagsIn(-1) }, race(), 13_000)).toBeNull();
    flat.actor(1, hit, race(), 13_100);
    const turning = { ...flat.actor(1, hit, race(), 13_325)! };
    expect(turning.turn).toBeGreaterThan(2);
    expect(turning.z).toBeGreaterThan(25);
    expect(flat.actor(1, hit, race(), 13_650)!.turn).toBeCloseTo(Math.PI / 2);
    expect(flat.actor(1, { ...hit, flags: flagsIn(-1, F_CAUGHT) }, race(), 13_900)).toBeNull();
  });

  it('does not tell by the view who has fallen before the blow', () => {
    const flat = new FlatTrack();
    const st = revealed({ kind: 'track', seed: 7 });
    const before = flat.view(race(), { x: 450, y: 400 }).y;
    draw(flat, 'under', 19_900);
    const at = (from: number, to: number) => {
      let y = 0;
      for (let t = from; t <= to; t += 50) {
        y = flat.view(st, { x: 420, y: 1010 }).y;
        draw(flat, 'under', t, st);
      }
      return y;
    };
    expect(at(20_450, 20_750)).toBe(before);
    expect(at(20_800, 23_500)).toBeCloseTo(before + 610, 0);
  });

  it('throws the fallen from their pen at the blow, not from where the room has put them', () => {
    const flat = new FlatTrack();
    const st = revealed({ kind: 'track', seed: 7 });
    const id = st.res!.fell[0];
    flat.actor(id, { x: 150, y: 400, flags: flagsIn(0) }, race(), 19_900);
    const put = { x: 420, y: 1010, flags: flagsIn(-1, F_GHOST) };
    expect(flat.actor(id, put, st, 20_500)).toMatchObject({ x: 150, y: 400, ghost: false });
    const air = { ...flat.actor(id, put, st, 21_400)! };
    expect(air.z).toBeGreaterThan(100);
    expect(air.y).toBeGreaterThan(400);
    expect(flat.actor(id, put, st, 22_500)).toMatchObject({ x: 420, y: 1010, z: 0, ghost: false });
    expect(flat.actor(id, put, st, 23_400)).toBeNull();
  });
});
