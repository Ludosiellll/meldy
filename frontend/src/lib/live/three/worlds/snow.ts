/**
 * The place of «Снежки»: a yard behind a snow wall, rails with a train whose wagons carry the options' letters, and
 * the boss on a mound behind it, in falling snow. It draws what it is told; where the train is at a moment is
 * lib/live/move/train.ts, what happens in a round is components/live/stand/rounds/snow.
 */
import { rng } from '../arenaPlan';
import { UNITS } from '../internal/crowd';
import { toon } from '../internal/materials';
import { Place, type WorldTools } from '../internal/place';
import { TUB } from '../props.gen';
import type { CameraSpec, PropBatch, PropSpot, World } from '../types';
import { Letters, LETTERS } from './letters';
import { Rings } from './rings';
import { Snowfall } from './snowfall';
import { yardGround } from './yardGround';
import { MOUND, TRACK_Y, TRACK_Z, WALL_Y } from './yardPlan';

/** The boss's snowballs and the class's; a heap for everyone in the room, three about the boss, six where his balls came down. */
const BALLS = 72;
const HEAPS = 73;
const RINGS = 6;
const RAILS = 22;
const W = 1600;
/** The front of a wagon's side, where its letter hangs. */
const LETTER_Y = TRACK_Y + 76;
const LETTER_Z = TRACK_Z + 80;
/** The snow in a wagon, above the rails: at the tub's floor when there is hardly any, at its rim when full. */
const LOAD_Z = [TRACK_Z + TUB.floor * UNITS, TRACK_Z + TUB.full * UNITS] as const;
/** The engine's chimney from its middle, map units: it goes nose to the left. */
const CHIMNEY = { x: -76, z: 188 };
const LANTERNS = [{ x: 20, y: 430, turn: 0.3 }, { x: 1580, y: 430, turn: -0.3 }];
const FLAKES = 420;
const SPACING = (n: number) => Math.min(300, 1200 / n);
/** Half a snowball: its model stands on its lowest point. */
const BALL_R = 15;

export class SnowWorld extends Place implements World {
  readonly id = 'snow';
  readonly light = 'dusk';
  readonly stage = MOUND;
  /** The boss, the train, the wall and the class in one picture. */
  readonly camera: CameraSpec = { eye: { x: 800, y: 2060, z: 905 }, target: { x: 800, y: 280, z: 0 }, fov: 38, shift: { y: 0.1 } };
  private readonly letters = new Letters(1.7);
  private readonly rings = new Rings(RINGS, '#ff4d4d');
  private readonly snowfall = new Snowfall(FLAKES, { middle: [16, 9, 1], size: [64, 22, 44] });
  private readonly long: PropBatch;
  private readonly short: PropBatch;
  private readonly loadLong: PropBatch;
  private readonly loadShort: PropBatch;
  private readonly loco: PropBatch;
  private readonly balls: PropBatch;
  private readonly heaps: PropBatch;
  private readonly man: PropBatch;
  private readonly burst: WorldTools['burst'];
  private n = 0;
  private colours: readonly string[] = [];
  private readonly xs = new Float32Array(LETTERS);
  private readonly tilts = new Float32Array(LETTERS);
  private readonly rocks = new Float32Array(LETTERS);
  private readonly loads = new Float32Array(LETTERS);
  private readonly swells = new Float32Array(LETTERS);
  private readonly presses = new Float32Array(LETTERS);
  private readonly letterScale = new Float32Array(LETTERS).fill(1);
  private readonly letterLift = new Float32Array(LETTERS);
  private engineX = 0;
  private engineRock = 0;
  /** The one place handed to the batches each frame. */
  private readonly at: PropSpot = { x: 0, y: 0 };

  constructor(tools: WorldTools) {
    super('snow', tools.shared);
    this.burst = tools.burst;
    const props = (...args: Parameters<WorldTools['props']['create']>) => this.own(tools.props.create(args[0], args[1], args[2], this.group));
    this.add(yardGround({ width: W, wallY: WALL_Y, trackY: TRACK_Y, mound: MOUND, lamps: LANTERNS }), toon('#ffffff', tools.ramp, { vertexColors: true }), 'ground');
    this.group.add(this.own(this.letters).mesh, this.own(this.rings).mesh, this.own(this.snowfall).mesh);
    this.long = props('wagon', 4, { outline: true, shadow: 2 });
    this.short = props('wagon-short', LETTERS, { outline: true, shadow: 1.7 });
    this.loadLong = props('load', 4);
    this.loadShort = props('load-short', LETTERS);
    this.loco = props('loco', 1, { outline: true, shadow: 2.2 });
    const still = (id: Parameters<WorldTools['props']['create']>[0], spots: PropSpot[], shadow = 0, outline = true) => {
      const batch = props(id, spots.length, { outline, shadow });
      spots.forEach((s, i) => batch.set(i, s));
      batch.commit();
    };
    still('rails', Array.from({ length: RAILS }, (_, i) => ({ x: W / 2 + (i - (RAILS - 1) / 2) * 145, y: TRACK_Y, z: TRACK_Z - 7 })), 0, false);
    still('wall', Array.from({ length: 7 }, (_, i) => ({ x: W / 2 + (i - 3) * 203, y: WALL_Y })), 1.6);
    still('snowman', [{ x: 60, y: 330, turn: 0.5 }, { x: 1540, y: 330, turn: -0.5 }], 1);
    still('lantern', LANTERNS, 0.6);
    still('bank', [{ x: -170, y: 640, turn: 0.9 }, { x: 1770, y: 640, turn: -0.9 }], 0, false);
    const random = rng(11);
    const fir = (i: number) => ({ x: W / 2 + (i - 6.5) * 210 + random() * 90, y: -560 - random() * 330, turn: random() * 6.28, scale: 0.85 + random() * 0.4 });
    still('fir-a', Array.from({ length: 7 }, (_, i) => fir(i * 2)), 1.4);
    still('fir-b', Array.from({ length: 7 }, (_, i) => fir(i * 2 + 1)), 1.4);
    // after the still things: when the shadows run out, those in the air go without
    this.balls = props('snowball', BALLS, { outline: true, shadow: 0.4 });
    this.heaps = props('heap', HEAPS, { outline: true, shadow: 1.2 });
    this.man = props('snowman-hat', 1, { outline: true, shadow: 2 });
    for (let i = 0; i < BALLS; i++) this.balls.set(i, null);
    for (let i = 0; i < HEAPS; i++) this.heaps.set(i, null);
    this.man.set(0, null);
  }

  /** Once a round: as many wagons as options, all empty; nothing in the air, nobody under the snow. */
  lay(n: number, letters: readonly string[], colours: readonly string[]): void {
    this.n = Math.min(LETTERS, n);
    this.colours = colours;
    this.letters.lay(letters.slice(0, this.n), colours);
    for (let i = 0; i < LETTERS; i++) {
      this.xs[i] = W / 2 + (i - (this.n - 1) / 2) * SPACING(this.n);
      this.tilts[i] = this.rocks[i] = this.loads[i] = this.swells[i] = this.presses[i] = this.letterLift[i] = 0;
      this.letterScale[i] = 1;
    }
    this.engine(this.xs[0] - SPACING(this.n || 1));
    for (let i = 0; i < BALLS; i++) this.balls.set(i, null);
    for (let i = 0; i < HEAPS; i++) this.heaps.set(i, null);
    for (let i = 0; i < RINGS; i++) this.rings.set(i, 0, 0, -1);
    this.snowman(0);
  }

  /** The middles of the wagons, map units; how far each is tipped towards the class and rocks along the rails, radians. */
  train(xs: ArrayLike<number>, tilts?: ArrayLike<number>, rocks?: ArrayLike<number>): void {
    for (let i = 0; i < this.n; i++) {
      this.xs[i] = xs[i];
      this.tilts[i] = tilts?.[i] ?? 0;
      this.rocks[i] = rocks?.[i] ?? 0;
    }
  }

  /** The engine's middle, and how it rocks. */
  engine(x: number, rock = 0): void {
    this.engineX = x;
    this.engineRock = rock;
  }

  /** A puff of steam out of its chimney. */
  steam(pieces: number): void {
    this.burst('dust', { x: this.engineX + CHIMNEY.x, y: TRACK_Y, z: CHIMNEY.z }, pieces, { speed: 40, up: 150, size: 1.9, tint: '#e9eefc' });
  }

  /** The snow in a wagon: 0 empty, 1 full. `swell`: that share bigger (it is about to fire). */
  load(i: number, k01: number, swell = 0): void {
    this.loads[i] = k01;
    this.swells[i] = swell;
  }

  /** A wagon pressed down on its wheels: 0.2 a fifth lower. */
  press(i: number, squash: number): void {
    this.presses[i] = squash;
  }

  wagonLetter(i: number, scale: number, lift: number): void {
    this.letterScale[i] = scale;
    this.letterLift[i] = lift;
  }

  /** A snowball, `z` the height of its middle; scale 0: none. */
  ball(slot: number, x: number, y: number, z: number, scale: number): void {
    this.put(this.balls, slot, x, y, z - BALL_R * scale, scale);
  }

  /** The place a big ball comes down: a ring that fills up from 0 to 1; below 0: none. */
  ring(slot: number, x: number, y: number, fill01: number): void {
    this.rings.set(slot, x, y, fill01);
  }

  /** A heap of snow at a place, `scale` 0: none; `squash` as a prop's, `z` its foot, `turn` its own. */
  heap(slot: number, x: number, y: number, scale: number, squash = 0, z = 0, turn = 0): void {
    this.put(this.heaps, slot, x, y, z, scale, squash, turn);
  }

  /** The snowman in the boss's place, 0: none; `roll`: it sways. */
  snowman(scale: number, roll = 0, squash = 0): void {
    this.put(this.man, 0, MOUND.x, MOUND.y, MOUND.z, scale, squash, 0, roll);
  }

  private put(batch: PropBatch, i: number, x: number, y: number, z: number, scale: number, squash = 0, turn = 0, roll = 0): void {
    if (scale <= 0) {
      batch.set(i, null);
      return;
    }
    const { at } = this;
    at.x = x;
    at.y = y;
    at.z = z;
    at.scale = scale;
    at.squash = squash;
    at.turn = turn;
    at.tilt = 0;
    at.roll = roll;
    at.tint = undefined;
    batch.set(i, at);
  }

  update(_dt: number, now: number): void {
    const { at, n } = this;
    const short = n > 4;
    const wagons = short ? this.short : this.long;
    const snow = short ? this.loadShort : this.loadLong;
    at.turn = 0;
    for (let i = 0; i < n; i++) {
      at.x = this.xs[i];
      at.y = TRACK_Y;
      at.scale = 1;
      at.squash = this.presses[i];
      at.tilt = this.tilts[i];
      at.roll = this.rocks[i];
      at.z = TRACK_Z;
      at.tint = this.colours[i % this.colours.length];
      wagons.set(i, at);
      // what is in it and on it goes with it as it tips: about the rail tops
      const low = 1 - this.presses[i];
      const swing = (y: number, z: number) => {
        at.y = TRACK_Y + (y - TRACK_Y) * Math.cos(this.tilts[i]) + (z - TRACK_Z) * low * Math.sin(this.tilts[i]);
        at.z = TRACK_Z + (z - TRACK_Z) * low * Math.cos(this.tilts[i]) - (y - TRACK_Y) * Math.sin(this.tilts[i]);
      };
      swing(TRACK_Y, LOAD_Z[0] + (LOAD_Z[1] - LOAD_Z[0]) * this.loads[i]);
      at.tint = undefined;
      // the tub narrows towards its floor; snow about to fly heaps up over the rim
      at.scale = TUB.taper + (1 - TUB.taper) * this.loads[i];
      at.squash = -2 * this.swells[i];
      snow.set(i, this.loads[i] > 0 ? at : null);
      swing(LETTER_Y, LETTER_Z + this.letterLift[i]);
      this.letters.set(i, this.xs[i], at.y, at.z ?? 0, this.letterScale[i], -this.tilts[i]);
    }
    this.long.commit(short ? 0 : n);
    this.short.commit(short ? n : 0);
    this.loadLong.commit(short ? 0 : n);
    this.loadShort.commit(short ? n : 0);
    this.put(this.loco, 0, this.engineX, TRACK_Y, TRACK_Z, n ? 1 : 0, 0, 0, this.engineRock);
    this.loco.commit();
    this.balls.commit();
    this.heaps.commit();
    this.man.commit();
    this.rings.end();
    this.snowfall.update(now);
  }
}
