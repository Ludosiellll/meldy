/**
 * Strips of a character's movement for the dev preview: consecutive frames of one short act, side by side. How a run
 * starts or a landing reads is judged from such a strip, not from one good frame.
 *
 *   ?scene=motion&act=start,stop,turn    one row an act (all of ACTS without `act`)
 *     &near                              close up; without it as large as on a projector 1920 wide
 *     &look=2                            another character (0…4)
 */
import type { KitImpl } from '../internal/game3d';
import type { PlayerLook } from '../look';
import type { Pose } from '../pose';
import type { Player, View } from '../types';

const Q = new URLSearchParams(location.search);

const LOOKS: PlayerLook[] = [
  { body: 'round', colour: 'orange', hat: 'cap' },
  { body: 'square', colour: 'green', hat: 'none' },
  { body: 'drop', colour: 'blue', hat: 'flower' },
  { body: 'bean', colour: 'pink', hat: 'beanie' },
  { body: 'cloud', colour: 'yellow', hat: 'crown' },
];

/** What an act does with the character `t` seconds in. */
type Act = (p: Actor, t: number, dt: number) => void;

/** A character moved as the game moves it: the room gives a speed at once, the screens round it off in a tenth of a second. */
class Actor {
  x = 90;
  y = 520;
  z = 0;
  vx = 0;
  vy = 0;
  constructor(readonly player: Player) {}

  go(vx: number, vy: number, dt: number, pose: Pose = 'run'): void {
    const k = 1 - Math.exp(-dt / 0.05);
    this.vx += (vx - this.vx) * k;
    this.vy += (vy - this.vy) * k;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    const speed = Math.hypot(this.vx, this.vy);
    if (speed > 25) this.player.setFacing(Math.atan2(this.vx, this.vy));
    this.player.setSpeed(speed);
    this.player.setPose(speed > 25 ? pose : 'idle');
  }
}

/** A leap: up and down in `s` seconds, `h` units high. */
function leap(t: number, s: number, h: number): number {
  const k = t / s;
  return k > 0 && k < 1 ? 4 * h * k * (1 - k) : 0;
}

const ACTS: Record<string, { from: number; every: number; act: Act }> = {
  start: { from: 0.4, every: 1 / 25, act: (a, t, dt) => a.go(t > 0.45 ? 260 : 0, 0, dt) },
  run: { from: 0.8, every: 1 / 25, act: (a, _t, dt) => a.go(260, 0, dt) },
  slow: { from: 0.8, every: 1 / 25, act: (a, _t, dt) => a.go(100, 0, dt) },
  stop: { from: 0.95, every: 1 / 25, act: (a, t, dt) => a.go(t < 1 ? 260 : 0, 0, dt) },
  turn: { from: 0.95, every: 1 / 25, act: (a, t, dt) => a.go(t < 1 ? 260 : -260, 0, dt) },
  bend: { from: 0.95, every: 1 / 25, act: (a, t, dt) => a.go(260 * Math.cos(Math.max(0, t - 1) * 3), 260 * Math.sin(Math.max(0, t - 1) * 3), dt) },
  leap: {
    from: 0.35,
    every: 1 / 20,
    act: (a, t, dt) => {
      a.go(260, 0, dt);
      a.z = leap(t - 0.4, 0.62, 75);
      if (a.z > 0) a.player.setPose('jump');
    },
  },
  hop: {
    from: 0.35,
    every: 1 / 25,
    act: (a, t, dt) => {
      a.go(0, 0, dt);
      a.z = leap(t - 0.4, 0.42, 40);
      if (a.z > 0) a.player.setPose('jump');
      else if (t > 0.8 && t < 0.9) a.player.setPose('land');
    },
  },
  fall: {
    from: 0.4,
    every: 1 / 25,
    act: (a, t) => {
      const u = Math.max(0, t - 0.45);
      a.z = -490 * u * u;
      a.player.setPose(u > 0 ? 'fall' : 'idle');
    },
  },
  ghost: {
    from: 0.55,
    every: 1 / 25,
    act: (a, t) => {
      const u = Math.max(0, t - 0.1);
      a.player.setGhost(t >= 0.6);
      a.player.setPose(t < 0.6 ? 'fall' : 'idle');
      a.z = t < 0.6 ? -490 * u * u : 0;
    },
  },
  throw: {
    from: 0.55,
    every: 1 / 25,
    act: (a, t, dt) => {
      a.go(200, 0, dt);
      a.player.playUpper(t > 0.6 && t < 1.8 ? 'throw' : null);
    },
  },
  cut: {
    from: 0.45,
    every: 1 / 30,
    act: (a, t) => {
      const turns: [number, Pose][] = [[0.5, 'run'], [0.57, 'cheer'], [0.65, 'run'], [0.7, 'idle'], [0.78, 'hit'], [0.95, 'jump']];
      let pose: Pose = 'idle';
      for (const [at, next] of turns) if (t >= at) pose = next;
      a.player.setPose(pose);
    },
  },
  somersault: {
    from: 0.4,
    every: 1 / 25,
    act: (a, t, dt) => {
      const u = Math.min(1, Math.max(0, (t - 0.45) / 0.7));
      a.go(260, 0, dt);
      a.z = leap(t - 0.45, 0.7, 90);
      if (u > 0 && u < 1) a.player.setPose('jump');
      a.player.setBody({ lean: u * Math.PI * 2 });
    },
  },
  getup: { from: 0.5, every: 1 / 8, act: (a, t) => a.player.setPose(t < 0.5 ? 'lie' : t < 0.6 ? 'getup' : 'idle') },
  taunt: { from: 0.5, every: 1 / 12, act: (a) => a.player.setPose('taunt') },
  ready: { from: 0.5, every: 1 / 12, act: (a) => a.player.setPose('ready') },
  nod: { from: 0.45, every: 1 / 20, act: (a, t) => a.player.setPose(t > 0.5 && t < 0.6 ? 'nod' : 'idle') },
};

export const ACT_NAMES = Object.keys(ACTS);
const COLS = 14;

/**
 * Draws the asked acts into one picture, a row each, and answers it as a PNG. The camera follows the ground under the
 * character, so a jump, a dip and a lean show against the tiles.
 */
export function drawStrip(kit: KitImpl, view: View, canvas: HTMLCanvasElement): string {
  const near = Q.has('near');
  const names = (Q.get('act') ?? ACT_NAMES.join(',')).split(',').filter((n) => n in ACTS);
  const cell = near ? { w: 250, h: 330 } : { w: 120, h: 170 };
  const sheet = document.createElement('canvas');
  sheet.width = cell.w * COLS;
  sheet.height = cell.h * names.length;
  const g = sheet.getContext('2d') as CanvasRenderingContext2D;
  const look = LOOKS[Number(Q.get('look') ?? 0)];
  const once = view as unknown as { renderOnce(): void };
  names.forEach((name, row) => {
    const { from, every, act } = ACTS[name];
    const actor = new Actor(kit.createPlayer(look, near ? '' : 'Дима'));
    let t = 0;
    for (let i = 0; i < COLS; i++) {
      const until = from + i * every;
      while (t < until - 1e-9) {
        const dt = Math.min(1 / 60, until - t);
        t += dt;
        act(actor, t, dt);
        actor.player.setPosition(actor.x, actor.y, actor.z);
        kit.update(dt);
      }
      // the arena's own view (27 degrees down), from as far as makes a metre as large as on the projector
      const far = near ? 570 : 1320;
      view.setCamera({ eye: { x: actor.x, y: actor.y + far * 0.891, z: far * 0.454 + 65 }, target: { x: actor.x, y: actor.y, z: 65 }, fov: 38 });
      once.renderOnce();
      g.drawImage(canvas, (canvas.width - cell.w) / 2, (canvas.height - cell.h) / 2, cell.w, cell.h, i * cell.w, row * cell.h, cell.w, cell.h);
    }
    actor.player.dispose();
    g.font = '600 13px sans-serif';
    g.fillStyle = '#1d1b2e';
    g.fillText(name, 6, row * cell.h + 16);
  });
  return sheet.toDataURL('image/png');
}
