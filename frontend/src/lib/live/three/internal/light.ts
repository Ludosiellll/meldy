/**
 * The light of the scene and the sky behind it: one look a world (setLight), softly from one to the next, the darker
 * light of a round's last seconds (setTension) and the short dip at the boss's blow. All of a look is one row of
 * numbers, so a change of light is one blend of two rows.
 *
 * The skies are dark at the top on purpose: the question board's white text lies there (6.7:1 by day, 11.6:1 at dusk).
 */
import * as THREE from 'three';
import type { LightLook } from '../types';
import { canvasTexture } from './materials';

interface Look {
  /** Top, middle (at `middle` of the height) and bottom of the sky. */
  sky: [string, string, string];
  hemi: [string, string, number];
  sun: [string, number, [number, number, number]];
  /** From behind: the edge that lifts a character off the background. */
  rim: [string, number];
  fog: [string, number, number];
  /** What the light does to things with no material of three's: dust, snow, paper. */
  day: string;
}

const LOOKS: Record<LightLook, Look> = {
  // the fog of the arena follows its camera (arenaFog): these are only what it has before the first one
  arena: { sky: ['#2b2457', '#171a3a', '#0c0d22'], hemi: ['#ffffff', '#5a4a7a', 1.25], sun: ['#fff1dc', 2.2, [-12, 30, 16]], rim: ['#9cc4ff', 0.9], fog: ['#14163a', 46, 78], day: '#ffffff' },
  day: { sky: ['#2f56b8', '#5a8be0', '#a9d3f7'], hemi: ['#ffffff', '#6f9a63', 1.35], sun: ['#fff1dc', 2.3, [-12, 30, 16]], rim: ['#9cc4ff', 0.9], fog: ['#a9d3f7', 70, 120], day: '#ffffff' },
  // the far snow sinks into the dark of the sky: no hard horizon, and the board's text stays on dark
  dusk: { sky: ['#26346f', '#3f55a3', '#e8a98f'], hemi: ['#dfe8ff', '#7f8fc2', 1.15], sun: ['#ffd9b0', 1.6, [-26, 15, 14]], rim: ['#9cc4ff', 1.1], fog: ['#2f4080', 58, 98], day: '#dde4f7' },
};
const SKY_MIDDLE = 0.55;
/** The dip at the blow: how long and how deep. */
const DIP_S = 0.12;
const DIP = 0.45;
/** The last seconds: the sky's light 1.25 → 0.95, the light from behind a third stronger. */
const TENSE_HEMI = 0.24;
const TENSE_RIM = 0.3;

/** Where each part of a look sits in its row: eight colours, then the numbers. */
const COLOURS = ['top', 'middle', 'bottom', 'hemi', 'ground', 'sun', 'rim', 'fog', 'day'] as const;
type Colour = (typeof COLOURS)[number];
const NUMBERS = ['hemi', 'sun', 'rim', 'near', 'far', 'sunX', 'sunY', 'sunZ'] as const;
type Num = (typeof NUMBERS)[number];
const ROW = COLOURS.length * 3 + NUMBERS.length;
const colourAt = (c: Colour) => COLOURS.indexOf(c) * 3;
const numberAt = (n: Num) => COLOURS.length * 3 + NUMBERS.indexOf(n);

const _c = new THREE.Color();

function rowOf(look: Look): Float64Array {
  const row = new Float64Array(ROW);
  const colours: Record<Colour, string> = {
    top: look.sky[0], middle: look.sky[1], bottom: look.sky[2], hemi: look.hemi[0], ground: look.hemi[1], sun: look.sun[0], rim: look.rim[0], fog: look.fog[0], day: look.day,
  };
  for (const c of COLOURS) _c.set(colours[c]).toArray(row, colourAt(c));
  const [x, y, z] = look.sun[2];
  const numbers: Record<Num, number> = { hemi: look.hemi[2], sun: look.sun[1], rim: look.rim[1], near: look.fog[1], far: look.fog[2], sunX: x, sunY: y, sunZ: z };
  for (const n of NUMBERS) row[numberAt(n)] = numbers[n];
  return row;
}

export class Light {
  /** The colour dust, snow and paper are multiplied by (Fx). */
  readonly day = { value: new THREE.Color('#ffffff') };
  private readonly hemi = new THREE.HemisphereLight();
  private readonly sun = new THREE.DirectionalLight();
  private readonly rim = new THREE.DirectionalLight();
  /** The boss's alarm on the floor before it. Always there, dark where it has no place: a light more or less in the scene
   *  makes every material compile again. */
  private readonly red = new THREE.PointLight('#ff2a3a', 0, 30, 1.6);
  private readonly fog = new THREE.Fog('#14163a', 46, 78);
  private readonly sky: THREE.CanvasTexture;
  private readonly rows: Record<LightLook, Float64Array> = { arena: rowOf(LOOKS.arena), day: rowOf(LOOKS.day), dusk: rowOf(LOOKS.dusk) };
  private readonly from = new Float64Array(ROW);
  private readonly now = new Float64Array(ROW);
  private look: LightLook = 'arena';
  /** Seconds since the look changed, and how long the change takes. */
  private t = 0;
  private over = 0;
  private tension = 0;
  private dipped = Infinity;

  constructor(
    private readonly scene: THREE.Scene,
    /** Told where the sun stands as it changes: the soft shadows lie away from it. */
    private readonly onSun: (x: number, z: number) => void = () => undefined,
  ) {
    this.rim.position.set(6, 12, -25);
    this.sky = canvasTexture(4, 256, () => undefined);
    scene.add(this.hemi, this.sun, this.rim, this.red);
    scene.background = this.sky;
    scene.fog = this.fog;
    this.apply(1);
  }

  /** No sky and no fog (the pictures with a clear background). */
  clear(): void {
    this.scene.background = null;
    this.scene.fog = null;
  }

  set(look: LightLook, seconds = 0): void {
    if (look === this.look && this.t >= this.over) return;
    this.from.set(this.now);
    this.look = look;
    this.t = 0;
    this.over = Math.max(0, seconds);
    this.apply(this.over > 0 ? 0 : 1);
  }

  /** The arena's fog starts behind its floor, however far its camera stands. */
  arenaFog(near: number, far: number): void {
    this.rows.arena[numberAt('near')] = near;
    this.rows.arena[numberAt('far')] = far;
    if (this.look === 'arena' && this.t >= this.over) this.apply(1);
  }

  setTension(k: number): void {
    this.tension = Math.min(1, Math.max(0, k));
  }

  /** The light drops for a moment: the boss's blow. */
  dip(): void {
    this.dipped = 0;
  }

  /** Where the boss's alarm glows (null: nowhere) and how hot, 0…1. */
  alarm(at: THREE.Vector3 | null, k: number): void {
    if (at) this.red.position.copy(at);
    this.red.intensity = at ? 10 + 30 * k : 0;
  }

  update(dt: number): void {
    if (this.t < this.over) {
      this.t += dt;
      const k = Math.min(1, this.t / this.over);
      this.apply(k * k * (3 - 2 * k));
    }
    this.dipped += dt;
    const dip = this.dipped < DIP_S ? 1 - DIP * (1 - this.dipped / DIP_S) : 1;
    this.hemi.intensity = this.now[numberAt('hemi')] * (1 - TENSE_HEMI * this.tension) * dip;
    this.sun.intensity = this.now[numberAt('sun')] * dip;
    this.rim.intensity = this.now[numberAt('rim')] * (1 + TENSE_RIM * this.tension);
  }

  private apply(k: number): void {
    const { from, now } = this;
    const to = this.rows[this.look];
    for (let i = 0; i < ROW; i++) now[i] = from[i] + (to[i] - from[i]) * k;
    const colour = (c: Colour, out: THREE.Color) => out.fromArray(now, colourAt(c));
    colour('hemi', this.hemi.color);
    colour('ground', this.hemi.groundColor);
    colour('sun', this.sun.color);
    colour('rim', this.rim.color);
    colour('fog', this.fog.color);
    colour('day', this.day.value);
    this.hemi.intensity = now[numberAt('hemi')];
    this.sun.intensity = now[numberAt('sun')];
    this.rim.intensity = now[numberAt('rim')];
    this.sun.position.set(now[numberAt('sunX')], now[numberAt('sunY')], now[numberAt('sunZ')]);
    this.onSun(this.sun.position.x, this.sun.position.z);
    this.fog.near = now[numberAt('near')];
    this.fog.far = now[numberAt('far')];
    const canvas = this.sky.image as HTMLCanvasElement;
    const g = canvas.getContext('2d');
    if (!g) return;
    const gradient = g.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, colour('top', _c).getStyle());
    gradient.addColorStop(SKY_MIDDLE, colour('middle', _c).getStyle());
    gradient.addColorStop(1, colour('bottom', _c).getStyle());
    g.fillStyle = gradient;
    g.fillRect(0, 0, canvas.width, canvas.height);
    this.sky.needsUpdate = true;
  }

  dispose(): void {
    this.sky.dispose();
  }
}
