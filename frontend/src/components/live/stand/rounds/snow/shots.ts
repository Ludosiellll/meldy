/**
 * The camera of the yard. The projector's picture is fitted between the board and the bottom of the screen, whatever
 * its shape: the boss's head under the board, the front row of the class at the bottom, the whole width of the yard.
 * The phone's follows its own character. Plain numbers, tested as numbers.
 */
import type { CameraPlace } from '../../../../../lib/live/three';
import { MOUND, TRACK_Y, TRACK_Z } from '../../../../../lib/live/three/worlds/yardPlan';
import type { Band } from '../types';
import { mix } from './ease';

/** What a picture has to hold, map units: something high up far away, something at the bottom near by. */
interface Frame {
  /** Degrees over the ground. */
  tilt: number;
  /** Where the line of sight meets the ground. */
  aim: { x: number; y: number };
  top: { y: number; z: number };
  bottom: { y: number; z: number };
  /** Half of what is seen across at `bottom`. */
  half: number;
}

/** How wide a picture is taken, from how near at most, and which share of the room left over goes under it. */
interface Lens {
  fov: number;
  least: number;
  low: number;
}

const SCREEN: Lens = { fov: 38, least: 0, low: 0.4 };
/** The boss's head with its horns or bells, and room for a hop. */
const HEAD_Z = MOUND.z + 365;
/** The whole yard. */
const WIDE: Frame = { tilt: 27, aim: { x: 800, y: 280 }, top: { y: MOUND.y, z: HEAD_Z }, bottom: { y: 872, z: 0 }, half: 800 };
/** Close to the boss at the blow: the train whole, the back rows of the class under it. */
const CLOSE: Frame = { tilt: 24, aim: { x: 800, y: 120 }, top: { y: MOUND.y, z: HEAD_Z + 20 }, bottom: { y: 850, z: 0 }, half: 700 };
/** Before the wall, at the height of a pupil's eyes, turned to where the train comes from; the boss is in the middle. */
const RAILS = { eye: { x: 560, y: 458, z: 125 }, turn: 25, top: { x: MOUND.x, y: MOUND.y, z: HEAD_Z - 55 }, bottom: { x: 745, y: TRACK_Y + 30, z: 0 } };

const RAD = Math.PI / 180;

/** The place a picture is taken from so that all of it is in the band. */
function fit(f: Frame, band: Band, { fov, least, low }: Lens = SCREEN): CameraPlace {
  const [cos, sin] = [Math.cos(f.tilt * RAD), Math.sin(f.tilt * RAD)];
  const half = Math.tan((fov / 2) * RAD);
  // how far along the view and how high in it a point is, from where the line of sight meets the ground
  const deep = (p: { y: number; z: number }) => -cos * (p.y - f.aim.y) - sin * p.z;
  const high = (p: { y: number; z: number }) => -sin * (p.y - f.aim.y) + cos * p.z;
  /** Share of the picture's height from its top, the camera `d` away. */
  const share = (p: { y: number; z: number }, d: number) => 0.5 - high(p) / (2 * half * (d + deep(p)));
  const room = band.bottom - band.top;
  let near = 300 - Math.min(deep(f.bottom), 0);
  let far = 9000;
  for (let i = 0; i < 40; i++) {
    const d = (near + far) / 2;
    if (share(f.bottom, d) - share(f.top, d) > room) near = d;
    else far = d;
  }
  // a narrow screen is held by its width
  const d = Math.max(far, least, f.half / (half * band.aspect) - deep(f.bottom));
  const spare = room - (share(f.bottom, d) - share(f.top, d));
  return {
    eye: { x: f.aim.x, y: f.aim.y + cos * d, z: sin * d },
    target: { x: f.aim.x, y: f.aim.y, z: 0 },
    fov,
    shift: { x: 0, y: band.bottom - spare * low - share(f.bottom, d) },
  };
}

/** The same from a place that is given: what changes with the band is how wide the lens is. The view is level. */
function stand({ eye, turn, top, bottom }: typeof RAILS, band: Band): CameraPlace {
  const [cos, sin] = [Math.cos(turn * RAD), Math.sin(turn * RAD)];
  const steep = (p: At) => (p.z - eye.z) / ((p.x - eye.x) * sin - (p.y - eye.y) * cos);
  const half = (steep(top) - steep(bottom)) / (2 * (band.bottom - band.top));
  return {
    eye,
    target: { x: eye.x + 500 * sin, y: eye.y - 500 * cos, z: eye.z },
    fov: (2 * Math.atan(half)) / RAD,
    shift: { x: 0, y: band.top - 0.5 + steep(top) / (2 * half) },
  };
}

type At = CameraPlace['eye'];
const between = (a: At, b: At, k: number): At => ({ x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), z: mix(a.z, b.z, k) });

/** From one picture to another. */
export function blend(a: CameraPlace, b: CameraPlace, k: number): CameraPlace {
  if (k <= 0) return a;
  if (k >= 1) return b;
  return {
    eye: between(a.eye, b.eye, k),
    target: between(a.target, b.target, k),
    fov: mix(a.fov, b.fov, k),
    shift: { x: mix(a.shift.x, b.shift.x, k), y: mix(a.shift.y, b.shift.y, k) },
  };
}

/** The three pictures of the projector for a screen; counted again only when its shape changes. */
export class Shots {
  private key = '';
  wide!: CameraPlace;
  close!: CameraPlace;
  rails!: CameraPlace;

  constructor(band: Band) {
    this.fit(band);
  }

  fit(band: Band): this {
    const key = `${band.top} ${band.bottom} ${band.aspect}`;
    if (key !== this.key) {
      this.key = key;
      this.wide = fit(WIDE, band);
      // the push goes on under the bottom of the band: the class is there, and only the buttons lie over it
      this.close = fit(CLOSE, { ...band, bottom: Math.max(band.bottom, 0.95) });
      this.rails = stand(RAILS, { ...band, bottom: 0.97 });
    }
    return this;
  }
}

/**
 * The phone's: its own character from behind over the controls, the train under the question card. A tall screen has
 * room over the train: there the boss is seen winding up.
 */
const PHONE: Lens & { tilt: number } = { tilt: 24, fov: 44, least: 1120, low: 0.1 };
/** The view leans to the middle of the yard, but never so far that the character leaves the middle of the screen. */
const LEAN = { eye: 24, target: 56 };

/**
 * Behind the phone's own character, looking over its head at the train. `boss`, 0…1: the camera goes round it and back
 * until he stands over its head, so that the blow is seen together with whoever threw.
 */
export function follow(me: { x: number; y: number }, band: Band, boss: number): CameraPlace {
  const [over, ahead] = [MOUND.x - me.x, me.y - MOUND.y];
  // counted as if the character stood at 0, 0 and looked along -y, then turned about it
  const place = fit(
    {
      tilt: PHONE.tilt,
      aim: { x: 0, y: -250 },
      top: { y: mix(TRACK_Y - me.y, -Math.hypot(over, ahead), boss), z: mix(TRACK_Z + 140, HEAD_Z - 30, boss) },
      bottom: { y: 14, z: 0 },
      half: 0,
    },
    band, PHONE,
  );
  const turn = Math.atan2(over, ahead) * boss;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const lean = (share: number, most: number) => Math.max(-most, Math.min(most, over * share)) * (1 - boss);
  const about = (p: At, aside: number) => ({ x: me.x + p.x * cos - p.y * sin + aside, y: me.y + p.x * sin + p.y * cos, z: p.z });
  return { ...place, eye: about(place.eye, lean(0.06, LEAN.eye)), target: about(place.target, lean(0.2, LEAN.target)) };
}
