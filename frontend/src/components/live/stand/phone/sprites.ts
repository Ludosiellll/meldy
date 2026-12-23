/**
 * The flat view for a phone without WebGL 2 (every other phone draws the 3D scene, lighter when it must: scene3d.ts):
 * the room's map from above in 2D, the camera on the own character, everyone drawn as the kit's picture in their clothes
 * colour (thumbs.ts, ~5 KB each, painted once per look), the hunters as the boss's own picture. Each zone's letter and
 * answer on a small sign at its far edge; at the blow the floor drops (all but the right zone go dark) and whoever stood
 * on it goes down with it; ghosts are see-through and floating. Same contract as the 3D scene (Backdrop): the screen's
 * loop calls `frame()`.
 *
 * It draws the arena's rounds in full. Another world's round may bring its own flat picture (RoundPlay.flat), drawn under
 * and over the characters; without one its map is drawn as it is: the ground, what is solid, the zones.
 *
 * Per frame: one copy of the floor (drawn once per question into its own canvas), one picture per character, no
 * allocation of its own.
 */
import type { Pose as Sample } from '../../../../lib/live/move/interp';
import { F_AWAY, F_CAUGHT, F_FROZEN, F_GHOST, isIced, kindOf, KIND_NPC, KIND_PLAYER, resKeys, type RosterEntry, type StandState } from '../../../../lib/live/move/protocol';
import type { GameMap } from '../../../../lib/live/move/sim';
import type { WorldId } from '../../../../lib/live/move/worlds';
import { toPlayerLook, type PlayerLook } from '../../../../lib/live/three/look';
import { bossPictureUrl, paintThumb, thumbUrl } from '../../../../lib/live/three/thumbs';
import { STALE_MS } from '../plan';
import { roundOf } from '../rounds/registry';
import type { FlatActor, FlatRound, RoundId } from '../rounds/types';
import { roundRect } from './map';
import type { StandSession } from './session';
import { LETTERS, ZONE_COLOURS } from './words';

/** Map units across a phone held upright, and across one on its side. */
const VIEW_UNITS = { upright: 620, aside: 1150 };
/** A character's picture and a hunter's, map units (the picture's square). */
const SPRITE = 150;
const HUNTER = 190;
/** The boss comes down on the floor this long after zero, as in the 3D (Boss.stompImpactS). */
const BLOW_MS = 850;
/** Whoever stood on the floor that went is gone in this time, then a ghost comes up. */
const FALL_MS = 600;
const RISE_MS = 250;

interface Ground {
  back: string;
  floor: string;
  solid: string;
}
const GROUND: Record<WorldId, Ground> = {
  arena: { back: '#14163a', floor: '#efe5d1', solid: '#2b3140' },
  track: { back: '#7fb27a', floor: '#efe0bf', solid: '#6d9f68' },
  snow: { back: '#a9bfd2', floor: '#eef4fa', solid: '#8fa9bf' },
};

export interface FrameInput {
  /** Room ms now; null before the first snapshot. */
  t: number | null;
  /** The map everyone is on. */
  map: GameMap | null;
  /** The own character where the phone has it now; null before its first place. */
  me: { id: number; x: number; y: number; flags: number } | null;
  /** Everyone, the own character with them. */
  poses: ReadonlyMap<number, Sample>;
  roster: ReadonlyMap<number, RosterEntry>;
}

/** What the screen needs from a view of the round (the 3D scene or this one). */
export interface Backdrop {
  start(onFrame: (dt: number) => void): void;
  stop(): void;
  frame(dt: number, input: FrameInput): void;
  setState(st: StandState, nowRoom: number | null): void;
  /**
   * The part of the screen the round may use, client px: from the question card's bottom edge (`top`) to the top edge of
   * the controls (`bottom`). Told on layout changes, never per frame.
   */
  setBand(top: number, bottom: number, left?: number, right?: number): void;
  /** The round's button was pressed for this option. */
  press?(option: number): void;
  /** An answer that is not in the picture of the last frame: -1 to the left of it, 1 to the right; 0: it is seen. */
  offside?(option: number): -1 | 0 | 1;
}

/** How a character of the fallen is drawn: nothing special, on its way down (0…1), or coming up as a ghost (0…1). */
interface Fallen {
  ghost: boolean;
  down: number;
  up: number;
}
const WHOLE: Fallen = { ghost: false, down: 0, up: 1 };

export class SpriteView implements Backdrop {
  private readonly g: CanvasRenderingContext2D | null;
  private floor: HTMLCanvasElement | null = null;
  private floorKey = '';
  private floorMap: GameMap | null = null;
  private state: StandState | null = null;
  /** The question whose result is here, room ms of its blow, and whether the screen has been told. */
  private resQi = -1;
  private blowAt = -Infinity;
  private told = true;
  /** The round's own flat picture, for the kind `kind`. */
  private kind: RoundId | null = null;
  private flat: FlatRound | null = null;
  private w = 0;
  private h = 0;
  private dpr = 1;
  /** Canvas px per map unit, and the map's corner on the canvas. */
  private s = 1;
  private ox = 0;
  private oy = 0;
  private cam = { x: 800, y: 520, ready: false };
  private readonly pictures = new Map<string, HTMLCanvasElement | null>();
  private readonly looks = new Map<number, string>();
  private readonly hunter = new Image();
  private raf = 0;
  private last = 0;
  private time = 0;
  private readonly order: number[] = [];
  private readonly fallen: Fallen = { ...WHOLE };
  /** Where the own character is drawn in this frame. */
  private readonly ownAt = { x: 0, y: 0, z: 0 };
  private readonly ro: ResizeObserver | null;
  /** Where the band between the cards is centred, a share of the canvas's height (setBand). */
  private middle = 0.52;
  /** And its middle and its width across, shares of the canvas's width: a phone on its side has cards beside it. */
  private across = 0.5;
  private wide = 1;
  private readonly hooks = {
    onEvent: (e: Parameters<FlatRound['event']>[0]) => {
      const t = this.room.client.serverNow();
      if (t !== null) this.flat?.event(e, t);
    },
  };

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly room: Pick<StandSession, 'client' | 'sceneHooks'>,
    private readonly hud: { blow(qi: number): void },
  ) {
    this.g = canvas.getContext('2d');
    this.hunter.decoding = 'async';
    this.hunter.src = bossPictureUrl(room.client.stand.hello?.boss ?? 'clock');
    this.ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => this.resize()) : null;
    this.ro?.observe(canvas);
    this.resize();
    room.sceneHooks.add(this.hooks);
  }

  private resize(): void {
    const w = Math.max(1, this.canvas.clientWidth);
    const h = Math.max(1, this.canvas.clientHeight);
    // The light view is for weak phones: at most 1.25 device pixels per CSS pixel, like the 3D view.
    const dpr = Math.min(1.25, window.devicePixelRatio || 1);
    if (w === this.w && h === this.h && dpr === this.dpr) return;
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
  }

  start(onFrame: (dt: number) => void): void {
    if (this.raf) return;
    this.last = performance.now();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      onFrame(dt);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  setState(st: StandState, nowRoom: number | null): void {
    this.state = st;
    const res = st.phase === 'reveal' ? st.res : null;
    if (res && this.resQi !== res.qi) {
      this.resQi = res.qi;
      this.told = false;
      const late = res.void === true || (nowRoom !== null && nowRoom - res.at > STALE_MS);
      this.blowAt = late ? -Infinity : (st.closes ?? res.at) + BLOW_MS;
    }
    const kind = roundOf(st);
    if (kind.id === this.kind) return;
    this.kind = kind.id;
    this.flat = null;
    // the arena's rounds are drawn here; without the files of another the map is drawn as it is
    if (kind.world === 'arena') return;
    kind.load().then(
      (play) => {
        if (this.kind === kind.id) this.flat = play.flat;
      },
      () => undefined,
    );
  }

  setBand(top: number, bottom: number, left = 0, right = Infinity): void {
    const r = this.canvas.getBoundingClientRect();
    if (r.height <= 0) return;
    const x0 = Math.max(0, left - r.left) / r.width;
    const x1 = Math.min(1, (right - r.left) / r.width);
    this.across = (x0 + x1) / 2;
    this.wide = x1 - x0;
    this.middle = Math.min(0.75, Math.max(0.3, ((top + bottom) / 2 - r.top) / r.height));
  }

  frame(dt: number, input: FrameInput): void {
    const { g, state: st } = this;
    const t = input.t ?? 0;
    const struck = t >= this.blowAt;
    if (struck && !this.told) {
      this.told = true;
      this.hud.blow(this.resQi);
    }
    if (!g || !input.map) return;
    this.time += dt;
    const flat = st && input.me ? this.flat : null;
    this.aim(dt, input, flat);
    const { ox, oy, s } = this;
    g.fillStyle = GROUND[this.world].back;
    g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    if (flat && st) this.onMap(g, () => flat.under(g, st, t, input.poses));
    else {
      const res = st?.phase === 'reveal' && st.floor === 'down' && struck ? st.res : null;
      this.paintFloor(input.map, st?.q?.options ?? [], res && this.world === 'arena' ? resKeys(res) : null);
      if (this.floor) g.drawImage(this.floor, ox, oy);
    }
    const me = input.me;
    const mine = me && this.fall(me.id, me.flags, t).down;
    const own = me && this.ownAt;
    if (me) {
      const at = (flat && st ? flat.actor?.(me.id, me, st, t) : null) ?? me;
      this.ownAt.x = at.x;
      this.ownAt.y = at.y;
      this.ownAt.z = 'z' in at ? at.z : 0;
    }
    if (own && mine !== null) this.ring(g, own, mine, Math.PI, 2 * Math.PI);
    // everyone, back to front (nearly sorted from frame to frame)
    const { order } = this;
    const { poses } = input;
    for (let i = order.length - 1; i >= 0; i--) if (!poses.has(order[i])) order.splice(i, 1);
    if (order.length !== poses.size) for (const id of poses.keys()) if (!order.includes(id)) order.push(id);
    order.sort((a, b) => poses.get(a)!.y - poses.get(b)!.y);
    for (const id of order) {
      const p = poses.get(id)!;
      const kind = kindOf(p.flags);
      if (kind === KIND_NPC) this.drawHunter(g, ox + p.x * s, oy + p.y * s);
      else if (kind === KIND_PLAYER) {
        const moved = flat && st ? flat.actor?.(id, p, st, t) : null;
        if (moved) this.drawMoved(g, id, moved, input.roster);
        else this.drawOne(g, id, p, this.fall(id, p.flags, t), input.roster);
      }
    }
    if (flat && st) this.onMap(g, () => flat.over(g, st, t, input.poses));
    // over everybody: a hunter or a neighbour in front of the own character does not hide where it is
    if (own && mine !== null) {
      this.ring(g, own, mine, 0, Math.PI);
      this.nameOwn(g, own, mine);
    }
  }

  offside(option: number): -1 | 0 | 1 {
    const x = this.flat?.answerX?.(option) ?? null;
    if (x === null || this.canvas.width === 0) return 0;
    const at = ((x * this.s + this.ox) / this.canvas.width - this.across) / (this.wide / 2);
    // to the right the picture goes on under the pill and the button of a phone on its side
    const edge = (1 - this.across) / (this.wide / 2);
    return at < -0.94 ? -1 : at > edge - 0.06 ? 1 : 0;
  }

  private get world(): WorldId {
    return this.room.client.world ?? 'arena';
  }

  /** Draws in map units. */
  private onMap(g: CanvasRenderingContext2D, draw: () => void): void {
    g.save();
    g.setTransform(this.s, 0, 0, this.s, this.ox, this.oy);
    draw();
    g.restore();
  }

  /** Where the map is on the canvas in this frame: the round's own view, or on the own character. */
  private aim(dt: number, { me }: FrameInput, flat: FlatRound | null): void {
    const { cam, canvas } = this;
    let units = this.w > this.h ? VIEW_UNITS.aside : VIEW_UNITS.upright;
    if (flat && me && this.state) {
      const v = flat.view(this.state, me);
      cam.x = v.x;
      cam.y = v.y;
      // the whole of its width in the free part of the screen
      units = v.w / this.wide;
      cam.ready = false;
    } else if (me) {
      const far = Math.hypot(me.x - cam.x, me.y - 60 - cam.y) > 500;
      const k = cam.ready && !far ? 1 - Math.exp(-dt * 7) : 1;
      cam.x += (me.x - cam.x) * k;
      cam.y += (me.y - 60 - cam.y) * k;
      cam.ready = true;
    }
    this.s = canvas.width / units;
    this.ox = canvas.width * this.across - cam.x * this.s;
    this.oy = canvas.height * this.middle - cam.y * this.s;
  }

  /** The room makes ghosts of the fallen with the result; the picture not before the blow, and through a fall. */
  private fall(id: number, flags: number, t: number): Fallen {
    const f = this.fallen;
    f.ghost = (flags & F_GHOST) !== 0;
    f.down = 0;
    f.up = 1;
    const res = this.state?.phase === 'reveal' && this.state.floor === 'down' ? this.state.res : null;
    if (!res?.fell.includes(id)) return f;
    if (this.world !== 'arena') {
      // what befalls them there the round draws itself: they are whole until the question is over
      f.ghost = false;
      return f;
    }
    const u = t - this.blowAt;
    if (u < FALL_MS) {
      f.ghost = false;
      f.down = Math.max(0, u / FALL_MS);
    } else {
      f.ghost = true;
      f.up = Math.min(1, (u - FALL_MS) / RISE_MS);
    }
    return f;
  }

  private drawHunter(g: CanvasRenderingContext2D, x: number, y: number): void {
    const { s, hunter } = this;
    const size = HUNTER * s;
    this.shadow(g, x, y, 1.6);
    if (hunter.complete && hunter.naturalWidth > 0) {
      const hop = Math.abs(Math.sin(this.time * 9)) * 10 * s;
      g.drawImage(hunter, x - size / 2, y - size * 0.92 - hop, size, size);
      return;
    }
    g.fillStyle = '#e5483a';
    g.beginPath();
    g.arc(x, y - 45 * s, 45 * s, 0, Math.PI * 2);
    g.fill();
  }

  private shadow(g: CanvasRenderingContext2D, x: number, y: number, k: number): void {
    g.fillStyle = 'rgba(17, 19, 38, 0.22)';
    g.beginPath();
    g.ellipse(x, y, 26 * k * this.s, 11 * k * this.s, 0, 0, Math.PI * 2);
    g.fill();
  }

  private drawOne(g: CanvasRenderingContext2D, id: number, p: Sample, f: Readonly<Fallen>, roster: ReadonlyMap<number, RosterEntry>): void {
    const { s, dpr } = this;
    const k = 1 - 0.75 * f.down * f.down;
    const size = SPRITE * s * k * (0.6 + 0.4 * f.up);
    const x = this.ox + p.x * s;
    const foot = this.oy + p.y * s;
    const y = foot - (f.ghost ? (14 + 8 * Math.sin(this.time * 3 + id)) * s : 0);
    const solid = f.ghost ? 0.5 * f.up : (p.flags & F_AWAY) !== 0 ? 0.45 : 1 - f.down * f.down;
    g.globalAlpha = solid;
    if (!f.ghost && f.down === 0) this.shadow(g, x, y, 1);
    const pic = this.pictureOf(id, roster);
    if (pic) {
      g.save();
      g.translate(x, y);
      // knocked over: on its back until the room lets it go
      if ((p.flags & F_CAUGHT) !== 0 && (p.flags & F_FROZEN) !== 0 && !f.ghost) g.rotate(-1.3);
      g.drawImage(pic, -size / 2, -size * 0.86, size, size);
      g.restore();
    } else {
      g.fillStyle = '#8b93a3';
      g.beginPath();
      g.arc(x, y - 30 * s * k, 22 * s * k, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    if (!f.ghost && f.down === 0 && isIced(p.flags)) {
      // the battle's ice (a mixed game): a pale block over the character
      const w = size * 0.5;
      const h = size * 0.78;
      g.fillStyle = 'rgba(191, 232, 255, 0.5)';
      g.strokeStyle = 'rgba(74, 166, 216, 0.9)';
      g.lineWidth = 2 * dpr;
      roundRect(g, x - w / 2, y - h, w, h, 8 * s);
      g.fill();
      g.stroke();
    }
  }

  /** A character the round itself moves: over its shadow by its height, turned about its hips. */
  private drawMoved(g: CanvasRenderingContext2D, id: number, m: FlatActor, roster: ReadonlyMap<number, RosterEntry>): void {
    const { s } = this;
    const size = SPRITE * s * (1 + m.z / 500);
    const x = this.ox + m.x * s;
    const foot = this.oy + m.y * s;
    g.globalAlpha = m.ghost ? 0.5 : 1;
    this.shadow(g, x, foot, 1 / (1 + m.z / 150));
    const pic = this.pictureOf(id, roster);
    if (pic) {
      g.save();
      g.translate(x, foot - m.z * s - size * 0.36 * Math.abs(Math.cos(m.turn)) - size * 0.12);
      g.rotate(m.turn);
      g.drawImage(pic, -size / 2, -size / 2, size, size);
      g.restore();
    }
    g.globalAlpha = 1;
  }

  /** A part of the ring round the own character's feet: its far half goes under everybody, its near half over them. */
  private ring(g: CanvasRenderingContext2D, p: { x: number; y: number }, down: number, from: number, to: number): void {
    g.globalAlpha = 1 - down;
    g.lineWidth = 3 * this.dpr;
    g.strokeStyle = '#ffffff';
    g.beginPath();
    g.ellipse(this.ox + p.x * this.s, this.oy + p.y * this.s, 34 * this.s, 16 * this.s, 0, from, to);
    g.stroke();
    g.globalAlpha = 1;
  }

  private nameOwn(g: CanvasRenderingContext2D, p: { x: number; y: number; z: number }, down: number): void {
    const { s, dpr } = this;
    const x = this.ox + p.x * s;
    const ty = this.oy + (p.y - p.z - SPRITE * 0.86) * s - 6 * dpr;
    g.globalAlpha = 1 - down;
    g.font = `700 ${Math.round(13 * dpr)}px Onest, system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'bottom';
    g.fillStyle = 'rgba(17, 19, 38, 0.85)';
    const tw = 34 * dpr;
    g.fillRect(x - tw / 2, ty - 18 * dpr, tw, 18 * dpr);
    g.fillStyle = '#ffffff';
    g.fillText('Вы', x, ty - 2 * dpr);
    g.globalAlpha = 1;
  }

  /** The look's picture, painted once in its clothes colour (null until the file has come). */
  private pictureOf(id: number, roster: ReadonlyMap<number, RosterEntry>): HTMLCanvasElement | null {
    let key = this.looks.get(id);
    if (key === undefined) {
      const look = toPlayerLook(roster.get(id)?.[4]);
      key = `${look.body}|${look.colour}|${look.hat}`;
      this.looks.set(id, key);
      if (!this.pictures.has(key)) this.load(key, look);
    }
    return this.pictures.get(key) ?? null;
  }

  private load(key: string, look: PlayerLook): void {
    this.pictures.set(key, null);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      const c = document.createElement('canvas');
      paintThumb(c, img, look.colour);
      this.pictures.set(key, c);
    };
    img.src = thumbUrl(look.body, look.hat);
  }

  /** The map with this question's answers; `keep`: the zones that stay while the rest of the arena's floor is down. */
  private paintFloor(map: GameMap, options: readonly string[], keep: readonly number[] | null): void {
    const key = `${this.s.toFixed(4)}|${keep?.join() ?? ''}|${options.join('\u0001')}`;
    if (key === this.floorKey && map === this.floorMap) return;
    this.floorKey = key;
    this.floorMap = map;
    const { s } = this;
    const f = this.floor ?? document.createElement('canvas');
    this.floor = f;
    f.width = Math.ceil(map.w * s);
    f.height = Math.ceil(map.h * s);
    const g = f.getContext('2d');
    if (!g) return;
    const look = GROUND[this.world];
    if (this.world === 'arena') {
      // the floor inside the walls (MODE_STAND §3): tiles of 60 from (20, 160)
      for (let row = 0; keep === null && row < 12; row++) {
        for (let col = 0; col < 26; col++) {
          g.fillStyle = (row + col) % 2 ? look.floor : '#e6d9c1';
          g.fillRect((20 + col * 60) * s, (160 + row * 60) * s, 60 * s + 1, 60 * s + 1);
        }
      }
    } else {
      g.fillStyle = look.floor;
      g.fillRect(0, 0, f.width, f.height);
      g.fillStyle = look.solid;
      for (const r of map.rects) g.fillRect(r.x * s, r.y * s, r.w * s, r.h * s);
    }
    map.zones.forEach((z, i) => {
      if (z.rect && (keep === null || keep.includes(i))) this.paintZone(g, i, z.rect, options);
    });
    g.fillStyle = look.solid;
    for (const c of map.circles) {
      g.beginPath();
      g.arc(c.x * s, c.y * s, c.r * s, 0, Math.PI * 2);
      g.fill();
    }
  }

  private paintZone(g: CanvasRenderingContext2D, i: number, { x, y, w, h }: { x: number; y: number; w: number; h: number }, options: readonly string[]): void {
    const { s } = this;
    const live = i < options.length || options.length === 0;
    g.fillStyle = live ? ZONE_COLOURS[i] : '#cfc5b0';
    g.globalAlpha = live ? 0.9 : 0.6;
    g.fillRect(x * s, y * s, w * s, h * s);
    g.globalAlpha = 1;
    if (!live) return;
    // a small sign at the zone's far edge, as on the projector's: the letter on the zone's colour, then the answer
    const text = options[i] ?? '';
    g.font = `700 ${Math.round(20 * s)}px Onest, system-ui, sans-serif`;
    const tw = Math.min((w - 90) * s, g.measureText(text).width);
    const sw = 44 * s + (text ? tw + 18 * s : 0);
    const sx = (x + 12) * s;
    const sy = (y + 10) * s;
    g.fillStyle = 'rgba(255, 255, 255, 0.94)';
    roundRect(g, sx, sy, sw, 36 * s, 10 * s);
    g.fill();
    g.fillStyle = ZONE_COLOURS[i];
    roundRect(g, sx + 4 * s, sy + 4 * s, 28 * s, 28 * s, 7 * s);
    g.fill();
    g.fillStyle = '#0b121c';
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    g.font = `800 ${Math.round(19 * s)}px Onest, system-ui, sans-serif`;
    g.fillText(LETTERS[i], sx + 18 * s, sy + 19 * s);
    if (text) {
      g.textAlign = 'left';
      g.font = `700 ${Math.round(20 * s)}px Onest, system-ui, sans-serif`;
      g.fillText(text, sx + 42 * s, sy + 19 * s, tw);
    }
  }

  dispose(): void {
    this.stop();
    this.room.sceneHooks.delete(this.hooks);
    this.ro?.disconnect();
    this.pictures.clear();
  }
}
