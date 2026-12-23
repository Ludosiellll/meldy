/**
 * The phone's view of a round in 3D (docs/live/KIT_3D.md, MODE_STAND.md §8–§9): the projector's game on a phone. The
 * shell keeps what is the same in every round: the kit and its view, the arena and «Дедлайн», the characters (crowd.ts)
 * and how they walk (actors.ts), the battle's ice, the camera behind the own hero (camera.ts) and the moment the result
 * may be told. What a round adds — the falling floor, the hunters, the course, the train — is its RoundScene (rounds/),
 * the same one as on the projector, put on by RoundSwitch. All the worlds of this game are built in the lobby.
 *
 * The own hero wears «Вы» and a white ring, and is drawn where the phone predicts it, never aside of it: the others make
 * room (separate.ts). They are drawn PHONE_DELAY_MS behind, so what happens to them is played as much later.
 *
 * Phones are weak, so the scene draws lighter than the projector: no outlines, at most 1.25 pixels a point; its own
 * governor (quality.ts) lowers the resolution and at last the frame rate when frames run late. It never leaves 3D for
 * being slow: only a phone without WebGL plays the flat view (sprites.ts).
 *
 * Nothing here makes React render but the blow. `frame()` is called by the view's own loop (one requestAnimationFrame
 * for the whole screen): positions go straight into the kit's instance buffers.
 */
import { Breath, STAGE_BOSS_HEIGHT, ZONE_COLOURS, loadKit, type Arena, type Boss, type BossBody, type BossKind, type CameraSpec, type Kit, type MoveMap, type View } from '../../../../lib/live/three';
import { Separation } from '../../../../lib/live/three/separate';
import { offside } from '../rounds/offside';
import { groundOf, isRoomy } from '../spread';
import {
  F_AWAY, F_CAUGHT, F_FROZEN, F_GHOST, F_ICE, KIND_PLAYER, STAND_LETTERS,
  type GameMap, type Pose, type RosterEntry, type RoundEvent, type StandHello, type StandResult, type StandState, type WorldId,
} from '../../../../lib/live/move';
import { PHONE_WALK, newDraw, walkDrawn, walkTo } from '../actors';
import { Crowd, type Actor, type Shown } from '../crowd';
import { RoundSwitch } from '../roundSwitch';
import { kindsOf } from '../rounds/registry';
import type { ActorDraw, Band, RoundCtx, RoundFrame, RoundId } from '../rounds/types';
import { worldOf } from '../../../../lib/live/move';
import { STAND_WORLD } from '../world';
import { describeError } from './arenaLoader';
import { DEFAULT_TOPS, FollowCam, type Screen } from './camera';
import { LIGHT_LEVEL, PHONE_LEVELS, PHONE_PIXEL_RATIO, PhoneGovernor } from './quality';
import { PHONE_DELAY_MS, type StandSession } from './session';
import type { Backdrop, FrameInput } from './sprites';
import { hides, veil, veilStep } from './veil';

/** How the phone pins its view (StandGame: localStorage `meldy.live.view`): auto, the best level, the light level. */
export type PhonePin = 'auto' | '3d' | 'light';

/** What the screen hears from the picture. */
export interface PhoneHud {
  /** The result of question `qi` has reached the own hero in the frame drawn now: it may be told (useBlow.ts). */
  blow(qi: number): void;
  /** This round has no picture (its files did not load): the flat view plays it. */
  plain(on: boolean): void;
}

export interface PhoneSceneOptions {
  pin: PhonePin;
  /** A battle's movement rounds: the battle's freeze is drawn as ice. */
  mixed: boolean;
  hud: PhoneHud;
}

/** The signs against the projector's: they read on a phone and leave the floor to the heroes. */
const SIGN_SCALE = 0.7;
/** «Дедлайн» against the projector's: next to the own hero it must not hide it. */
const BOSS_SCALE = 0.8;
/** How fast the picture goes over to a new free part of the screen, 1/s. */
const BAND_RATE = 7;
const SIDES = ['top', 'bottom', 'left', 'right'] as const;
/** The own name's height, CSS pixels. */
const TAG_PX = 29;
/** The camera keeps leaning to the boss this long after its blow, seconds. */
const LEAN_AFTER_S = 1.8;
/** As on the projector (stand/scene.ts): ice breaks this long after the blow; changed while away, it is shown as it is. */
const THAW_AFTER_BLOW_S = 0.25;
const RETURN_S = 0.3;
/** A step of the own hero may be missing in a frame: the pace the kit runs the legs at follows its speed this fast, 1/s. */
const PACE = 12;

const lessMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const HIDDEN = { alpha: 0 };
/** One who makes room faster than this takes steps, map units a second (as on the projector). */
const STEPS = 60;
/** Caught or hit and held by the room: it lies where it landed. */
const DOWN = F_CAUGHT | F_FROZEN;

/** How a character is drawn in this frame, the pace of its legs, and how solid it is before the own hero (veil.ts). */
interface Drawn {
  readonly out: ActorDraw;
  pace: number;
  solid: number;
}

export class PhoneScene implements Backdrop {
  private view: View | null = null;
  private arena: Arena | null = null;
  private boss: (Boss & BossBody) | null = null;
  private cam: FollowCam | null = null;
  /** The camera is a round's own now. */
  private led = false;
  private readonly crowd = new Crowd(() => this.kit);
  private readonly rounds = new RoundSwitch({ ctx: () => this.roundCtx(), show: (w) => this.show(w), plain: (on) => this.o.hud.plain(on), plainMeanwhile: true });
  private ctx: RoundCtx | null = null;
  private readonly calm = lessMotion();
  private world: WorldId = 'arena';
  private state: StandState | null = null;
  /** The question whose result the screen has been told of. */
  private toldQi = -1;
  /** Kit seconds less the room's, from the last frame: a room ms on the kit's clock. */
  private roomToKit: number | null = null;
  /** Kit second the loop started, or another world came on. */
  private backAt = -Infinity;
  /** The room's events about the others, each with the kit second it is played at. */
  private readonly later: Array<{ at: number; e: RoundEvent }> = [];
  // reused every frame
  private readonly info: RoundFrame = { dt: 0, now: 0, at: 0, t: null, state: null, poses: new Map() };
  private readonly drawn = new Map<number, Drawn>();
  private readonly shown: Shown[] = [];
  private readonly sep = new Separation();
  private map: GameMap | null = null;
  private ground: ReturnType<typeof groundOf> = { zoned: true, zones: [] };
  private readonly governor: PhoneGovernor;
  private level: number;
  /** The canvas's CSS size and the band the arena may use (StandPlay's setBand); where the camera has it by now. */
  private readonly free: Screen = { width: 390, height: 844, top: 200, bottom: 170, left: 0, right: 0 };
  private readonly screen: Screen = { ...this.free };
  /** The next frame has the band at once: the picture comes on, or the screen has another size. */
  private snap = true;
  private readonly share: Band = { top: 0, bottom: 1, aspect: 390 / 844 };
  private band: { top: number; bottom: number; left: number; right: number } | null = null;
  /** A round's own shot, moved into the free part of the screen. */
  private readonly aside: CameraSpec = {};
  /** The round's shot of the last frame, null: the screen's own camera. */
  private shot: CameraSpec | null = null;
  /** How far a body hides what is behind it from the camera of the last frame (veil.ts). */
  private deep = 0;
  private canvas: HTMLCanvasElement | null = null;
  /** The kinds whose worlds are built when the picture is on. */
  private rest: RoundId[] = [];
  /** Why the last mount failed (for the arena's trace). */
  mountError: string | null = null;
  private observer: ResizeObserver | null = null;
  private readonly onVisible = () => {
    if (!document.hidden) this.governor.begin();
  };
  private readonly hooks: Parameters<StandSession['sceneHooks']['add']>[0];

  private constructor(
    private readonly kit: Kit,
    private readonly room: Pick<StandSession, 'client' | 'sceneHooks'>,
    private readonly bossKind: BossKind,
    private readonly o: PhoneSceneOptions,
  ) {
    this.level = o.pin === 'light' ? LIGHT_LEVEL : 0;
    this.governor = new PhoneGovernor(this.level, o.pin !== 'auto');
    this.hooks = {
      onWelcome: () => {
        this.rounds.setWorld(room.client.world ?? 'arena');
        this.crowd.keep([...room.client.roster.values()].map((e) => this.named(e)));
        // whoever stands elsewhere after the pause did not run there
        for (const a of this.crowd.all()) a.placed = false;
      },
      onRoster: (e, id) => {
        if (e) return;
        this.crowd.remove(id);
        this.drawn.delete(id);
      },
      onWorld: (world) => {
        this.crowd.lift();
        this.rounds.setWorld(world);
      },
      onEvent: (e) => this.hear(e),
    };
    room.sceneHooks.add(this.hooks);
  }

  /** Fetches three.js, the models and the boss (cached for a year): call it in the lobby. */
  static async load(room: Pick<StandSession, 'client' | 'sceneHooks'>, boss: BossKind, o: PhoneSceneOptions): Promise<PhoneScene> {
    return new PhoneScene(await loadKit({ boss }), room, boss, o);
  }

  /** Puts the scene on a canvas; false when this phone cannot draw it (no WebGL 2). */
  mount(canvas: HTMLCanvasElement): boolean {
    try {
      const dense = (window.devicePixelRatio || 1) >= 2;
      const lv = PHONE_LEVELS[this.level];
      this.view = this.kit.mount(canvas, { maxPixelRatio: PHONE_PIXEL_RATIO, quality: lv.kit, maxFps: lv.fps, antialias: !dense, tagPx: TAG_PX, tagHeight: 2.55 });
    } catch (e) {
      this.view = null;
      this.mountError = describeError(e);
      return false;
    }
    this.canvas = canvas;
    this.measure();
    this.observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => this.measure()) : null;
    this.observer?.observe(canvas);
    document.addEventListener('visibilitychange', this.onVisible);
    return true;
  }

  /**
   * The arena on the server's grid with the boss on its stage, and the world the class is in now. The worlds of the other
   * rounds come after the picture is on (`warmUp`). The browser has its turn between the blocks.
   */
  async build(): Promise<void> {
    const { kit, bossKind } = this;
    const { client } = this.room;
    const { hello } = client.stand;
    const w = client.welcome;
    if (!hello || !w) throw new Error('the room has not said what it plays');
    const breath = new Breath();
    // a welcome in the middle of a race has the course's map: the arena is known
    const map = (w.world ?? 'arena') === 'arena' ? w.map : STAND_WORLD.map;
    const arena = kit.createArena(map as unknown as MoveMap, { floor: hello.floor, stage: hello.stage }, { signScale: SIGN_SCALE });
    this.arena = arena;
    await breath.take();
    const height = STAGE_BOSS_HEIGHT[bossKind] * BOSS_SCALE;
    this.boss = kit.createBoss(bossKind, { height });
    const { floor: f } = hello;
    const bounds = { x0: f.x, y0: f.y, x1: f.x + f.cols * f.tile, y1: f.y + f.rows * f.tile };
    const zones = (arena.map.zones ?? []).map(({ rect: [x, y, zw, h] }) => ({ x0: x, y0: y, x1: x + zw, y1: y + h }));
    this.cam = new FollowCam(bounds, { sign: DEFAULT_TOPS.sign, boss: (height + 0.4) * 50 }, arena.stage, zones);
    this.view?.setCamera(this.cam.update(0, null, this.screen));
    await breath.take();
    this.rounds.setWorld(client.world ?? 'arena');
    const here = (id: RoundId) => worldOf(id) === 'arena' || worldOf(id) === (client.world ?? 'arena');
    await this.rounds.prepare(kindsOf(hello).filter(here));
    this.rest = kindsOf(hello).filter((id) => !here(id));
  }

  /** Compiles the shaders and uploads the textures before the first question (no stall when it starts). */
  async warmUp(): Promise<void> {
    await this.view?.warmUp();
    const { rest } = this;
    this.rest = [];
    if (rest.length > 0) void this.rounds.prepare(rest).then((built) => (built ? this.view?.warmUp() : undefined));
  }

  /** The own hero's look when the player changed it in the lobby: the room keeps the one it was joined with. */
  wear(look: unknown): void {
    const { you, pid } = this.room.client.welcome ?? {};
    if (you === undefined || !pid) return;
    this.crowd.setLooks(new Map([[pid, look]]));
    this.crowd.get(you)?.player?.setOwn(true);
  }

  start(onFrame: (dt: number) => void): void {
    this.backAt = this.kit.now();
    // the kit's clock stood still meanwhile
    this.roomToKit = null;
    this.governor.begin();
    this.view?.start((dt) => onFrame(dt));
  }

  stop(): void {
    this.view?.stop();
    this.snap = true;
    this.roomToKit = null;
    this.later.length = 0;
  }

  /**
   * The part of the screen the arena may use, client px: below the question card (`top`, its bottom edge) and above the
   * controls (`bottom`, their top edge); on a phone on its side between the card (`left`) and the controls (`right`).
   * The arena's whole depth is put in it.
   */
  setBand(top: number, bottom: number, left = 0, right = Infinity): void {
    const b = this.band;
    if (b && b.top === top && b.bottom === bottom && b.left === left && b.right === right) return;
    this.band = { top, bottom, left, right };
    this.measure();
  }

  /** The canvas's size and where the band lies on it (read on a resize or a new band, never per frame). */
  private measure(): void {
    const c = this.canvas;
    if (!c) return;
    const r = c.getBoundingClientRect();
    const s = this.free;
    const width = Math.max(1, r.width || c.clientWidth || 390);
    const height = Math.max(1, r.height || c.clientHeight || 844);
    if (width !== s.width || height !== s.height) this.snap = true;
    s.width = width;
    s.height = height;
    if (this.band) {
      s.top = Math.max(0, this.band.top - r.top);
      s.bottom = Math.max(0, r.bottom - this.band.bottom);
      s.left = Math.max(0, this.band.left - r.left);
      s.right = Math.max(0, r.right - this.band.right);
    }
    this.share.top = s.top / s.height;
    this.share.bottom = 1 - s.bottom / s.height;
    this.share.aspect = (s.width - s.left - s.right) / s.height;
  }

  /** The camera goes over to a new band (the result's card is lower than the question's): no jump of the picture. */
  private glide(dt: number): void {
    const k = this.snap || this.calm ? 1 : 1 - Math.exp(-dt * BAND_RATE);
    this.snap = false;
    const { screen: s, free } = this;
    s.width = free.width;
    s.height = free.height;
    for (const side of SIDES) s[side] += (free[side] - s[side]) * k;
  }

  // ── what a round draws with ──

  private roundCtx(): RoundCtx | null {
    const { kit, view, arena, boss } = this;
    const { client } = this.room;
    if (this.ctx || !view || !arena || !boss) return this.ctx;
    this.ctx = {
      side: 'phone',
      kit,
      view,
      arena,
      boss,
      bossKind: this.bossKind,
      mixed: this.o.mixed,
      calm: this.calm,
      get hello(): StandHello {
        return client.stand.hello!;
      },
      get you(): number | null {
        return client.welcome?.you ?? null;
      },
      actors: this.crowd.views,
      serverNow: () => client.serverNow(),
      kitAt: (ms) => this.kitAt(ms),
      second: () => 0,
      letters: STAND_LETTERS,
      colours: ZONE_COLOURS,
      // a phone in a class of thirty is silent; what it feels is the own hero's (StandPlay)
      cue: () => {},
    };
    return this.ctx;
  }

  private kitAt(roomMs: number): number {
    if (this.roomToKit !== null) return roomMs / 1000 + this.roomToKit;
    const now = this.room.client.serverNow();
    return this.kit.now() + (now === null ? 0 : (roomMs - now) / 1000);
  }

  private show(world: WorldId): void {
    if (world === this.world) return;
    this.world = world;
    this.kit.setWorld(world);
    this.backAt = this.kit.now();
  }

  // ── what the room says ──

  /** Once for every state of the room while the arena may be on the screen. */
  setState(st: StandState, nowRoom: number | null): void {
    this.state = st;
    this.rounds.state(st, null, nowRoom);
  }

  /** The round's button: the own throw is in the air before the room hears of it. */
  press(option: number): void {
    this.rounds.active?.press?.(option);
  }

  private hear(e: RoundEvent): void {
    // the others are drawn a moment late, a catch of theirs too; the own hero is not
    if (e.k === 'caught' && e.id !== this.room.client.welcome?.you) this.later.push({ at: this.kit.now() + PHONE_DELAY_MS / 1000, e });
    else this.rounds.active?.event(e);
  }

  offside(option: number): -1 | 0 | 1 {
    const at = this.shot && this.rounds.active?.answerAt?.(option);
    return at && this.shot ? offside(at, this.shot, this.share.aspect, (2 * this.free.right) / Math.max(1, this.free.width - this.free.left - this.free.right)) : 0;
  }

  // ── each frame ──

  /** One frame: the round, everyone's position, pose and ghost, the camera on the own character, the quality. */
  frame(dt: number, input: FrameInput): void {
    const now = this.kit.now();
    const at = now + Math.max(0, dt);
    this.roomToKit = input.t === null ? null : at - input.t / 1000;
    const f = Object.assign(this.info, { dt, now, at, t: input.t, state: this.state, poses: input.poses });
    while (this.later.length > 0 && this.later[0].at <= at) this.rounds.active?.event(this.later.shift()!.e);
    this.rounds.frame(f);
    this.tell(at);
    this.lay(input.map);
    this.sep.begin();
    this.shown.length = 0;
    const you = this.room.client.welcome?.you;
    for (const [id, pose] of input.poses) {
      if ((pose.flags & 3) !== KIND_PLAYER) continue;
      const a = this.place(id, pose);
      if (!a) continue;
      const { out } = this.move(a, pose, f);
      const stands = a.speed < PHONE_WALK.run && !a.running && !out.hidden && out.z <= 0 && (pose.flags & DOWN) !== DOWN;
      this.sep.add(id, out.x, out.y, this.ground.zoned ? a.zone : 0, !stands ? 'moves' : id === you || out.rooted ? 'held' : 'stands');
      this.shown.push(a);
    }
    this.sep.solve(dt, this.ground.zones, isRoomy(this.state, input.t));
    const own = you === undefined ? undefined : this.drawn.get(you)?.out;
    for (const a of this.shown) this.put(a, a.id === you ? undefined : own, dt);
    this.shoot(f);
    // the phone's ladder (quality.ts) was tuned on frames of at most 100 ms: it keeps judging them so
    this.govern(Math.min(dt, 0.1));
  }

  /** The ground of the room's map now: nobody is drawn aside into another zone, or over the yard's edge. */
  private lay(map: GameMap | null): void {
    if (map === this.map) return;
    this.map = map;
    if (map) this.ground = groundOf(map);
  }

  /** The others carry no name on a phone: the room tells a phone no one else's name (CONTRACT §5). */
  private named([id, kind, pid, , look]: RosterEntry): RosterEntry {
    return [id, kind, pid, id === this.room.client.welcome?.you ? 'Вы' : '', look];
  }

  private place(id: number, pose: Pose): Shown | null {
    let a: Actor | undefined = this.crowd.get(id);
    if (!a) {
      const e = this.room.client.roster.get(id);
      if (e) this.crowd.add(this.named(e));
      a = this.crowd.get(id);
    }
    if (!a) return null;
    const isNew = a.player === null;
    const shown = this.crowd.show(a, pose.x, pose.y);
    if (shown && isNew && id === this.room.client.welcome?.you) shown.player.setOwn(true);
    return shown;
  }

  /** One character's place and pose: walking as the room moves it, then as the round has it. */
  private move(a: Shown, pose: Pose, f: RoundFrame): Drawn {
    let d = this.drawn.get(a.id);
    if (!d) this.drawn.set(a.id, (d = { out: newDraw(), pace: 0, solid: 1 }));
    const { out } = d;
    const isNew = !a.placed;
    this.crowd.flags(a, pose.flags, f.at);
    walkTo(a, pose.x, pose.y, f.dt, PHONE_WALK, out);
    out.ghost = (pose.flags & F_GHOST) !== 0;
    d.pace += (a.speed - d.pace) * (isNew ? 1 : 1 - Math.exp(-PACE * Math.max(0, f.dt)));
    this.rounds.active?.actor(a, pose, f, out);
    walkDrawn(a, out, out.x !== pose.x || out.y !== pose.y);
    if (this.o.mixed) this.ice(a, out, isNew || f.now - this.backAt < RETURN_S, f.at);
    return d;
  }

  /** The same character on the screen, a little aside where others stand on its spot, thin where it hides the own hero. */
  private put(a: Shown, own: Readonly<ActorDraw> | undefined, dt: number): void {
    const p = a.player;
    const d = this.drawn.get(a.id)!;
    const { out, pace } = d;
    const x = out.x + this.sep.dx(a.id);
    const y = out.y + this.sep.dy(a.id);
    d.solid = veilStep(d.solid, own && !out.ghost ? veil(x - own.x, y - own.y, this.deep) : 1, dt);
    if (!out.ghost) out.alpha *= d.solid;
    p.setGhost(out.ghost);
    p.setAway((a.flags & F_AWAY) !== 0);
    if (out.facing !== null) p.setFacing(out.facing);
    p.setPosition(x, y, out.z);
    const aside = this.sep.pace(a.id);
    p.setSpeed(Math.max(pace, aside));
    p.setBody(out.hidden ? HIDDEN : out);
    if (out.upper !== a.upper) {
      a.upper = out.upper;
      p.playUpper(out.upper);
    }
    // in ice a character slides, it does not run
    p.setPose(a.iced && out.pose === 'run' ? 'idle' : !a.iced && out.pose === 'idle' && aside > STEPS ? 'run' : out.pose, out.rate);
  }

  /** The battle's ice, by the projector's rules (stand/scene.ts): it forms in sight and breaks at the blow. */
  private ice(a: Shown, out: Readonly<ActorDraw>, instant: boolean, at: number): void {
    const want = (a.flags & F_ICE) !== 0;
    if (want === a.iced) return;
    if (!instant && want && (out.ghost || !out.ice)) return;
    if (!instant && !want && at < (this.rounds.active?.blowAt() ?? -Infinity) + THAW_AFTER_BLOW_S) return;
    a.iced = want;
    a.player.setIce(want, instant);
  }

  /** The result reaches the own hero: its tile goes from under it, or the blow lands. */
  private tell(at: number): void {
    const res = this.state?.phase === 'reveal' ? this.state.res : null;
    if (!res || this.toldQi === res.qi || at < this.ownMoment(res)) return;
    this.toldQi = res.qi;
    this.o.hud.blow(res.qi);
  }

  private ownMoment(res: StandResult): number {
    const blow = this.rounds.active?.blowAt() ?? -Infinity;
    const you = this.room.client.welcome?.you;
    const me = you === undefined || !res.fell.includes(you) ? undefined : this.crowd.get(you);
    if (!me || !this.arena || this.world !== 'arena' || blow === -Infinity) return blow;
    const drops = this.arena.fallsAt(me.x, me.y);
    return Number.isFinite(drops) ? Math.max(blow, drops) : blow;
  }

  private shoot(f: RoundFrame): void {
    const { view, cam } = this;
    if (!view || !cam) return;
    this.glide(f.dt);
    const shot = this.rounds.active?.camera(f, this.share);
    this.shot = shot ?? null;
    if (shot) {
      this.led = true;
      if (shot.eye && shot.target) this.deep = hides(shot.eye, shot.target);
      const aside = (this.screen.left - this.screen.right) / this.screen.width / 2;
      view.setCamera(aside !== 0 ? Object.assign(this.aside, shot, { shift: { x: (shot.shift?.x ?? 0) + aside, y: shot.shift?.y ?? 0 } }) : shot);
      return;
    }
    if (this.led) cam.reset();
    this.led = false;
    const you = this.room.client.welcome?.you;
    const me = you === undefined ? undefined : this.crowd.get(you);
    const own = cam.update(f.dt, me?.placed ? me : null, this.screen, !this.calm && this.leans(f));
    this.deep = hides(own.eye, own.target);
    view.setCamera(own);
  }

  /** The last seconds and the blow: the camera looks towards the boss. */
  private leans({ state: st, t, at }: RoundFrame): boolean {
    if (st?.phase === 'open') return st.closes !== null && t !== null && st.closes - t <= (this.room.client.stand.hello?.alarm_ms ?? 0);
    return st?.phase === 'reveal' && at < (this.rounds.active?.blowAt() ?? -Infinity) + LEAN_AFTER_S;
  }

  /** The phone's own governor (quality.ts): down when frames run late, up after a calm stretch, never out of 3D. */
  private govern(dt: number): void {
    const view = this.view;
    if (!view || dt <= 0) return;
    if (this.governor.push(dt * 1000)) {
      this.level = this.governor.level;
      const lv = PHONE_LEVELS[this.level];
      view.setQuality(lv.kit);
      view.setMaxFps(lv.fps);
    }
  }

  /** The view's numbers, with the phone's own level (0 best … 5 the light view) as `quality`. */
  stats() {
    const s = this.view?.stats();
    return s ? { ...s, quality: this.level } : null;
  }

  dispose(): void {
    this.room.sceneHooks.delete(this.hooks);
    this.observer?.disconnect();
    this.observer = null;
    document.removeEventListener('visibilitychange', this.onVisible);
    this.rounds.dispose();
    this.kit.dispose();
    this.crowd.clear();
    this.view = null;
    this.arena = null;
    this.boss = null;
    this.ctx = null;
    this.canvas = null;
  }
}
