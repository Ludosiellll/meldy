/**
 * The place of «Снежки»: a yard behind a snow wall, rails with a train whose wagons carry the options' letters, and
 * the boss on a hill behind it. It draws what it is told; where the train is at a moment is lib/live/move/train.ts.
 */
import * as THREE from 'three';
import { rng } from '../arenaPlan';
import { UNITS } from '../internal/crowd';
import { toon } from '../internal/materials';
import { merged, painted, Place, type WorldTools } from '../internal/place';
import { TUB } from '../props.gen';
import type { CameraSpec, PropBatch, PropSpot, World } from '../types';
import { Letters, LETTERS } from './letters';
import { Rings } from './rings';

const BALLS = 72;
const HEAPS = 64;
const RINGS = 6;
const RAILS = 22;
const W = 1600;
/** The rails, their tops, and the hill the boss stands on, map units. */
const TRACK_Y = -160;
const TRACK_Z = 22;
const HILL = { x: 800, y: -440, z: 75 };
/** The front of a wagon's side, where its letter hangs, and the letter's height. */
const LETTER_Y = TRACK_Y + 76;
const LETTER_Z = TRACK_Z + 74;
/** The snow in a wagon, above the rails: at the tub's floor when there is hardly any, at its rim when full. */
const LOAD_Z = [TRACK_Z + TUB.floor * UNITS, TRACK_Z + TUB.full * UNITS] as const;
const SPACING = (n: number) => Math.min(300, 1200 / n);

export class SnowWorld extends Place implements World {
  readonly id = 'snow';
  readonly light = 'dusk';
  readonly stage = HILL;
  /** The boss, the train, the wall and the class in one picture. */
  readonly camera: CameraSpec = { eye: { x: 800, y: 2090, z: 960 }, target: { x: 800, y: 260, z: 20 }, fov: 38 };
  private readonly letters = new Letters(1.35);
  private readonly rings = new Rings(RINGS, '#ff4d4d');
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
  private readonly letterScale = new Float32Array(LETTERS).fill(1);
  private readonly letterLift = new Float32Array(LETTERS);
  private burstDone = false;
  /** The one place handed to the batches each frame. */
  private readonly at: PropSpot = { x: 0, y: 0 };

  constructor(tools: WorldTools) {
    super('snow', tools.shared);
    this.burst = tools.burst;
    const props = (...args: Parameters<WorldTools['props']['create']>) => this.own(tools.props.create(args[0], args[1], args[2], this.group));
    this.add(groundGeometry(), toon('#ffffff', tools.ramp, { vertexColors: true }), 'ground');
    this.group.add(this.own(this.letters).mesh, this.own(this.rings).mesh);
    this.long = props('wagon', 4, { outline: true, shadow: 2 });
    this.short = props('wagon-short', LETTERS, { outline: true, shadow: 1.7 });
    this.loadLong = props('load', 4);
    this.loadShort = props('load-short', LETTERS);
    this.loco = props('loco', 1, { outline: true, shadow: 2.2 });
    this.balls = props('snowball', BALLS, { outline: true, shadow: 0.4 });
    this.heaps = props('heap', HEAPS, { outline: true, shadow: 1.2 });
    this.man = props('snowman-hat', 1, { outline: true, shadow: 2 });
    for (let i = 0; i < BALLS; i++) this.balls.set(i, null);
    for (let i = 0; i < HEAPS; i++) this.heaps.set(i, null);
    this.man.set(0, null);

    const still = (id: Parameters<WorldTools['props']['create']>[0], spots: PropSpot[], shadow = 0, outline = true) => {
      const batch = props(id, spots.length, { outline, shadow });
      spots.forEach((s, i) => batch.set(i, s));
      batch.commit();
    };
    still('rails', Array.from({ length: RAILS }, (_, i) => ({ x: W / 2 + (i - (RAILS - 1) / 2) * 145, y: TRACK_Y, z: TRACK_Z - 7 })), 0, false);
    still('wall', Array.from({ length: 7 }, (_, i) => ({ x: W / 2 + (i - 3) * 203, y: 485 })), 1.6);
    still('snowman', [{ x: 60, y: 330, turn: 0.5 }, { x: 1540, y: 330, turn: -0.5 }], 1);
    still('lantern', [{ x: 20, y: 430, turn: 0.3 }, { x: 1580, y: 430, turn: -0.3 }], 0.6);
    still('bank', [{ x: -170, y: 640, turn: 0.9 }, { x: 1770, y: 640, turn: -0.9 }], 0, false);
    const random = rng(11);
    const fir = (i: number) => ({ x: W / 2 + (i - 6.5) * 210 + random() * 90, y: -560 - random() * 330, turn: random() * 6.28, scale: 0.85 + random() * 0.4 });
    still('fir-a', Array.from({ length: 7 }, (_, i) => fir(i * 2)), 1.4);
    still('fir-b', Array.from({ length: 7 }, (_, i) => fir(i * 2 + 1)), 1.4);
  }

  /** Once a round: as many wagons as options. */
  lay(n: number, letters: readonly string[], colours: readonly string[]): void {
    this.n = Math.min(LETTERS, n);
    this.colours = colours;
    this.letters.lay(letters.slice(0, this.n), colours);
    for (let i = 0; i < LETTERS; i++) {
      this.xs[i] = W / 2 + (i - (this.n - 1) / 2) * SPACING(this.n);
      this.tilts[i] = this.rocks[i] = this.loads[i] = this.letterLift[i] = 0;
      this.letterScale[i] = 1;
    }
    for (let i = 0; i < BALLS; i++) this.balls.set(i, null);
    for (let i = 0; i < HEAPS; i++) this.heaps.set(i, null);
    for (let i = 0; i < RINGS; i++) this.rings.set(i, 0, 0, -1);
    this.snowman(0, 0);
  }

  /** The middles of the wagons, map units; how far each is tipped towards the class and rocks along the rails, radians. */
  train(xs: ArrayLike<number>, tilts?: ArrayLike<number>, rocks?: ArrayLike<number>): void {
    for (let i = 0; i < this.n; i++) {
      this.xs[i] = xs[i];
      this.tilts[i] = tilts?.[i] ?? 0;
      this.rocks[i] = rocks?.[i] ?? 0;
    }
  }

  /** The snow in a wagon: 0 empty, 1 full. */
  load(i: number, k01: number): void {
    this.loads[i] = k01;
  }

  wagonLetter(i: number, scale: number, lift: number): void {
    this.letterScale[i] = scale;
    this.letterLift[i] = lift;
  }

  /** A snowball, `z` the height of its middle; scale 0: none. */
  ball(slot: number, x: number, y: number, z: number, scale: number): void {
    this.put(this.balls, slot, x, y, z, scale);
  }

  /** The place a big ball comes down: a ring that fills up from 0 to 1; below 0: none. */
  ring(slot: number, x: number, y: number, fill01: number): void {
    this.rings.set(slot, x, y, fill01);
  }

  /** A heap over a buried pupil: grows from 0 to 1, a little wide while it is low. */
  heap(slot: number, x: number, y: number, k01: number): void {
    this.put(this.heaps, slot, x, y, 0, k01, (1 - k01) * 0.4);
  }

  /** The boss turned into a snowman (k01 over 1: it swells), and the snowman flying apart. */
  snowman(k01: number, burst01: number): void {
    if (burst01 > 0 && !this.burstDone) this.burst('snow', { x: HILL.x, y: HILL.y, z: HILL.z + 110 }, 40, { speed: 420, up: 380, size: 2.2 });
    this.burstDone = burst01 > 0;
    this.put(this.man, 0, HILL.x, HILL.y, HILL.z, burst01 > 0 ? 0 : k01);
  }

  private put(batch: PropBatch, i: number, x: number, y: number, z: number, scale: number, squash = 0): void {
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
    at.tilt = at.roll = 0;
    at.tint = undefined;
    batch.set(i, at);
  }

  update(): void {
    const { at, n } = this;
    const short = n > 4;
    const wagons = short ? this.short : this.long;
    const snow = short ? this.loadShort : this.loadLong;
    for (let i = 0; i < n; i++) {
      at.x = this.xs[i];
      at.y = TRACK_Y;
      at.scale = 1;
      at.squash = 0;
      at.tilt = this.tilts[i];
      at.roll = this.rocks[i];
      at.z = TRACK_Z;
      at.tint = this.colours[i % this.colours.length];
      wagons.set(i, at);
      // what is in it and on it goes with it as it tips: about the rail tops
      const swing = (y: number, z: number) => {
        at.y = TRACK_Y + (y - TRACK_Y) * Math.cos(this.tilts[i]) + (z - TRACK_Z) * Math.sin(this.tilts[i]);
        at.z = TRACK_Z + (z - TRACK_Z) * Math.cos(this.tilts[i]) - (y - TRACK_Y) * Math.sin(this.tilts[i]);
      };
      swing(TRACK_Y, LOAD_Z[0] + (LOAD_Z[1] - LOAD_Z[0]) * this.loads[i]);
      at.tint = undefined;
      // the tub narrows towards its floor
      at.scale = TUB.taper + (1 - TUB.taper) * this.loads[i];
      snow.set(i, this.loads[i] > 0 ? at : null);
      swing(LETTER_Y, LETTER_Z + this.letterLift[i]);
      this.letters.set(i, this.xs[i], at.y, at.z ?? 0, this.letterScale[i], -this.tilts[i]);
    }
    this.long.commit(short ? 0 : n);
    this.short.commit(short ? n : 0);
    this.loadLong.commit(short ? 0 : n);
    this.loadShort.commit(short ? n : 0);
    this.put(this.loco, 0, this.xs[0] - SPACING(n || 1), TRACK_Y, TRACK_Z, n ? 1 : 0);
    this.loco.commit();
    this.balls.commit();
    this.heaps.commit();
    this.man.commit();
    this.rings.end();
  }
}

/** The still ground in one mesh: snow, the bed of the rails and the boss's hill. */
function groundGeometry(): THREE.BufferGeometry {
  const mid = W / 2 / UNITS;
  const hill = new THREE.SphereGeometry(1, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(8.5, HILL.z / UNITS + 0.05, 3.6);
  return merged([
    painted(new THREE.PlaneGeometry(220, 120).rotateX(-Math.PI / 2).translate(mid, 0, 6), '#a9bbdf'),
    painted(new THREE.BoxGeometry(76, 0.3, 4.6).translate(mid, 0.15, TRACK_Y / UNITS), '#8fa3d0'),
    painted(hill.translate(HILL.x / UNITS, 0, HILL.y / UNITS), '#c5d2ee'),
  ]);
}
