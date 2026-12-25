/**
 * The projector's 3D picture (docs/live/MODE_STAND.md §8, §9; the kit: docs/live/KIT_3D.md): the shell every movement
 * round and the battle are drawn in. It keeps what is the same in all of them: the kit and its view, the arena and
 * «Дедлайн», a KayKit character per player (crowd.ts), how they walk (actors.ts), the battle's ice, the timer and the
 * live counts, the battle's class round the boss (ring.ts). What a round adds — the falling floor, the hunters, a
 * course — is its RoundScene (rounds/), put on by RoundSwitch.
 *
 * The render loop is the kit's requestAnimationFrame. Each frame it reads the room's interpolated positions straight
 * from the MoveClient and writes them into the scene: no React state per frame. The screen hears only what changes
 * (the timer's second, the zone counts, alive and ghosts) through `StandHud`, and passes each room `state` in
 * (about seven a question).
 *
 * The kit's clock is real time, however slow the frames (a projector without a GPU draws 1–2 a second): what a frame
 * shows is compared with the second it is drawn at, `at`.
 */
import { Breath, STAGE_BOSS_HEIGHT, ZONE_COLOURS, loadKit, type Arena, type Boss, type BossBody, type BossKind, type Kit, type MoveMap, type View } from '../../../lib/live/three';
import { F_AWAY, F_GHOST, F_ICE, KIND_PLAYER, STAND_LETTERS, type MapJson, type Pose, type StandHello, type StandState, type WorldId } from '../../../lib/live/move';
import { PROJECTOR_WALK, walkDrawn, walkTo } from './actors';
import { benchFrames, drawFrame, type Bench } from './bench';
import { arenaSpec } from './camera';
import { Crowd, type Actor, type BattleRow, type Shown } from './crowd';
import type { SceneCue } from './cues';
import { tally, timerFace, type TimerFace } from './plan';
import { Ring } from './ring';
import type { StandRoom } from './room';
import { RoundSwitch } from './roundSwitch';
import { kindsOf } from './rounds/registry';
import type { Band, RoundCtx, RoundFrame, RoundId } from './rounds/types';
import { isRoomy, Spread } from './spread';
import { STAND_WORLD, type StandWorld } from './world';

/** What the screen shows outside the 3D picture, told only on change. */
export interface StandHud {
  timer(face: TimerFace): void;
  /** Players per zone, alive, ghosts and (a mixed game) frozen in the battle. */
  tally(counts: readonly number[], alive: number, ghosts: number, iced: number): void;
  /** The blow of question `qi` is in the frame drawn now: the board may tell the result (useBlow.ts). */
  blow(qi: number): void;
  /** A moment to be heard; `kind`: the round it belongs to; `n`: which one of several. */
  cue(cue: SceneCue, kind: RoundId, n: number): void;
  /** This round has no picture (its files did not load): the board plays alone. */
  plain(on: boolean): void;
}

export interface SceneOptions {
  /** Share of the screen kept free at the top (the board) and at the bottom (the buttons). */
  margins: { top: number; bottom: number };
  /** The kit's view: quality ('auto' by default), antialiasing, the pixel ratio's cap (a slow machine's recording). */
  view?: { quality?: 'auto' | number; antialias?: boolean; maxPixelRatio?: number; preserveDrawingBuffer?: boolean };
  /**
   * A battle with movement rounds (docs/live/MODE_MIXED.md): the battle's freeze is drawn as ice (F_ICE), it breaks on
   * the right zone at the round's blow and forms on the fallen when they are back; the round's end cheers nobody.
   */
  mixed?: boolean;
  /**
   * The arena to draw until the room's welcome and hello come (a battle's class round the boss needs no room). Without
   * it nothing is drawn before the room speaks.
   */
  world?: StandWorld;
  /** The share of the screen's height the board and its answers take now below `margins.top`. */
  second?: () => number;
}

/** Ice breaks this long after the blow that thaws it, seconds. */
const THAW_AFTER_BLOW_S = 0.25;
/** Ice changed while the picture was away is shown as it is for this long after its return, seconds. */
const RETURN_S = 0.3;

/** The room's map as the kit takes it (answer zones are rectangles in mode A). */
function kitMap(map: MapJson): MoveMap {
  return {
    w: map.w,
    h: map.h,
    solids: map.solids,
    zones: (map.zones ?? []).flatMap((z) => ('rect' in z ? [{ id: z.id, rect: z.rect }] : [])),
    spawns: map.spawns,
    npc_spawns: map.npc_spawns,
  };
}

/** The body of one the round does not show. */
const HIDDEN = { alpha: 0 };
/** One who makes room faster than this takes steps, map units a second. */
const STEPS = 60;

const lessMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export class StandScene {
  private kit: Kit | null = null;
  private view: View | null = null;
  private arena: Arena | null = null;
  private boss: (Boss & BossBody) | null = null;
  private zoneIds: string[] = [];
  private worldKey = '';
  private world: WorldId = 'arena';
  /** The room changed its map and has not said yet where everyone stands: the counts keep. */
  private cut = false;
  private hello: StandHello | null = null;
  private state: StandState | null = null;
  private disposed = false;
  /** The first picture's shaders are being compiled or are: whatever is built from now on is compiled apart. */
  private started = false;
  private warming: Promise<void> = Promise.resolve();
  private readonly breath = new Breath();
  /** The loop is stopped (a mixed game between its movement rounds); kit second of the last return to the picture. */
  private paused = false;
  private backAt = -Infinity;
  private readonly crowd = new Crowd(() => this.kit);
  private readonly ring = new Ring(this.crowd);
  private readonly rounds = new RoundSwitch({ ctx: () => this.roundCtx(), show: (w) => this.show(w), plain: (on) => this.hud.plain(on) });
  private ctx: RoundCtx | null = null;
  /** Kit seconds less the room's, from the last frame: a room ms on the kit's clock. */
  private roomToKit: number | null = null;
  // reused every frame
  private readonly poses = new Map<number, Pose>();
  private readonly frameInfo: RoundFrame = { dt: 0, now: 0, at: 0, t: null, state: null, poses: this.poses };
  /** Who is drawn in this frame, and how far aside the crowded ones. */
  private readonly shown: Shown[] = [];
  private readonly spread = new Spread();
  private readonly flags: number[] = [];
  private readonly band: Band = { top: 0, bottom: 1, aspect: 16 / 9 };
  private readonly sizes: ResizeObserver | null;
  /** The camera is the round's own; false: the whole arena in view. */
  private ownCamera = false;
  // what the screen was told last
  private lastFace: TimerFace = { sec: null, ready: false, hot: false, left: 0 };
  private readonly sums = { counts: [0, 0, 0, 0], alive: 0, ghosts: 0, iced: 0 };
  private told = '';
  /** The question whose blow the screen has heard of. */
  private blownQi = -1;
  private readonly hooks: Parameters<StandRoom['sceneHooks']['add']>[0];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly room: StandRoom,
    private readonly hud: StandHud,
    private readonly bossKind: BossKind,
    private readonly options: SceneOptions,
  ) {
    this.hooks = {
      onWelcome: () => {
        this.mapped();
        this.rounds.setWorld(room.world);
        this.rebuild();
      },
      onHello: (h) => {
        this.hello = h;
        this.rebuild();
      },
      onRoster: (e, id) => (e ? this.crowd.add(e) : this.crowd.remove(id)),
      onState: (s, prev) => this.onState(s, prev),
      onWorld: (world) => {
        this.cut = true;
        this.crowd.lift();
        this.mapped();
        this.rounds.setWorld(world);
      },
      onEvent: (e) => this.rounds.active?.event(e),
    };
    room.sceneHooks.add(this.hooks);
    const { stand } = room.client;
    this.hello = stand.hello;
    this.mapped();
    this.rounds.setWorld(room.world);
    if (stand.state) this.onState(stand.state, null);
    this.sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(() => this.measure()) : null;
    this.sizes?.observe(canvas);
  }

  /**
   * Loads the kit and starts drawing. Resolves when the first frame can be drawn; rejects when the kit failed. Every
   * shader is compiled before that frame, the rounds' worlds with them when the room has said which it will play.
   */
  async start(): Promise<void> {
    // the run round's files come with the kit: a game that is on is drawn from the first frame
    const [kit] = await Promise.all([loadKit({ boss: this.bossKind }), this.rounds.load(['stand', 'chase'])]);
    if (this.disposed) {
      kit.dispose();
      return;
    }
    this.kit = kit;
    this.view = kit.mount(this.canvas, this.options.view ?? {});
    this.measure();
    await this.breath.take();
    await this.build();
    this.started = true;
    await this.warmUp();
    if (!this.disposed && !this.paused) this.run();
  }

  private run(): void {
    this.view?.start((dt, now) => this.frame(dt, now));
  }

  /** Stops drawing (a mixed game's arena while the battle's screens show): no frames, no GPU work. */
  pause(): void {
    if (this.paused) return;
    this.paused = true;
    this.view?.stop();
  }

  /** Draws again; ice changed meanwhile is shown as it is, without growing or breaking. */
  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    if (!this.kit) return;
    this.backAt = this.kit.now();
    this.run();
  }

  dispose(): void {
    this.disposed = true;
    this.room.sceneHooks.delete(this.hooks);
    this.sizes?.disconnect();
    this.rounds.dispose();
    this.kit?.dispose();
    this.kit = null;
    this.view = null;
    this.ctx = null;
    this.crowd.clear();
  }

  // ── a battle ──

  /** A camera jolt (a hit on the boss in a reveal). */
  shake(strength: number): void {
    this.view?.shake(strength);
  }

  /** The boss's look for a moment of the battle; warn: the last seconds. */
  bossPhase(phase: 'warn' | 'roar' | 'stunned' | 'idle'): void {
    this.boss?.setPhase(phase);
  }

  /** The class's blow lands on the boss: it reels, or falls. True when the round draws the boss itself from here on. */
  bossBlow(defeated: boolean): boolean {
    if (this.rounds.active?.bossBlow(defeated)) return true;
    this.boss?.setPhase(defeated ? 'stunned' : 'roar');
    return false;
  }

  /**
   * On: the class stands round the boss (from `setRoster`), the floor is whole and plain; off: the room's positions
   * draw everyone (a movement round). Whoever stands elsewhere runs to its place.
   */
  setFormation(on: boolean): void {
    if (on === this.ring.on) return;
    const now = this.kit?.now() ?? 0;
    this.backAt = now;
    this.rounds.setAway(on);
    if (on) {
      this.ring.form(now);
      this.plainFloor();
    } else this.ring.break();
  }

  /** No zone takes an answer while the class stands round the boss. */
  private plainFloor(): void {
    this.arena?.setZoneLabels({});
    this.arena?.setClosedZones(this.zoneIds);
  }

  /** The database's players in joining order: their places round the boss, and who is drawn without a phone. */
  setRoster(rows: readonly BattleRow[]): void {
    this.ring.setRoster(rows);
    this.layout();
  }

  private layout(): void {
    if (this.arena) this.ring.layout(this.arena, this.hello?.floor ?? this.options.world?.floor ?? null);
  }

  /** The teams (CONTRACT §13): player id → its team's colour; each character wears it (a ring, its name tag). */
  setTeams(colours: ReadonlyMap<string, string>): void {
    this.crowd.setTeams(colours);
  }

  /** The database's looks by live_players.id: a hero changed in the lobby gets its new model. */
  setLooks(looks: ReadonlyMap<string, unknown>): void {
    this.crowd.setLooks(looks);
  }

  /** The battle's ice while the class stands round the boss; `instant`: as it is, without growing or breaking. */
  setIced(pids: ReadonlySet<string>, instant = false): void {
    this.ring.setIced(pids, instant);
  }

  /** An answer came in: the player's character hops. */
  hop(pid: string): void {
    this.ring.hop(pid);
  }

  /** A hit: the character leaps at the boss and back (it lands formation.LEAP_OUT_S after this call). */
  strike(pid: string): void {
    if (this.kit) this.ring.strike(pid, this.kit.now());
  }

  /** These players cheer (`'all'`: everyone) for `seconds` (Infinity: until `calm`). */
  cheer(pids: readonly string[] | 'all', seconds = 3): void {
    this.crowd.cheer(pids === 'all' ? null : pids, this.kit?.now() ?? 0, seconds);
  }

  calm(): void {
    this.crowd.calm();
  }

  // ── for the scripts (bench.ts) ──

  /** The frame statistics of the view (`?fps`, the perf harness). */
  stats() {
    return this.view?.stats() ?? null;
  }

  bench(frames: number): Bench | null {
    if (!this.kit || !this.view) return null;
    this.view.stop();
    const result = benchFrames(this.kit, this.view, (dt, now) => this.frame(dt, now), frames);
    this.run();
    return result;
  }

  /** `true` stops the loop: each `step(dt)` then draws exactly one frame dt seconds later. */
  manual(on: boolean): void {
    if (on) this.view?.stop();
    else this.run();
  }

  step(dt: number): void {
    if (this.kit && this.view) drawFrame(this.kit, this.view, (d, now) => this.frame(d, now), dt);
  }

  // ── the world ──

  /** The room's map of now: where its answers are. */
  private mapped(): void {
    const { map } = this.room.client;
    if (map) this.spread.setMap(map);
  }

  private rebuild(): void {
    this.build().catch((e: unknown) => console.error('live: the projector’s arena was not built', e));
  }

  /**
   * The arena and the boss, once the kit, the welcome and the hello are all here, then the worlds of the rounds this
   * game will play. Each is a block of work: the browser has its turn between them.
   */
  private async build(): Promise<void> {
    const { kit, hello: h } = this;
    const { client } = this.room;
    const w = client.welcome;
    // a welcome in the middle of a race has the course's map: the arena, which the lobby and the battle need, is known
    const world = w && h ? { map: (w.world ?? 'arena') === 'arena' ? w.map : STAND_WORLD.map, floor: h.floor, stage: h.stage } : this.options.world;
    if (!kit || !world) return;
    const key = JSON.stringify([world.map, world.floor, world.stage]);
    const anew = key !== this.worldKey;
    if (anew) {
      this.worldKey = key;
      this.rounds.reset();
      this.ctx = null;
      this.arena?.dispose();
      this.boss?.dispose();
      this.boss = null;
      this.arena = kit.createArena(kitMap(world.map), { floor: world.floor, stage: world.stage });
      this.zoneIds = (this.arena.map.zones ?? []).map((z) => z.id);
      this.frameArena();
      this.layout();
      if (this.ring.on) this.plainFloor();
      await this.breath.take();
      // the page went, or another map came
      if (this.disposed || key !== this.worldKey) return;
      this.boss = kit.createBoss(this.bossKind, { height: STAGE_BOSS_HEIGHT[this.bossKind] });
      await this.breath.take();
    }
    if (client.welcome) this.crowd.keep([...client.roster.values()]);
    this.rounds.refresh();
    const worlds = h !== null && (await this.rounds.prepare(kindsOf(h)));
    if (this.started && (anew || worlds)) await this.warmUp();
  }

  /** Compiles what is built by now, one call after another. */
  private warmUp(): Promise<void> {
    this.warming = this.warming.then(() => this.view?.warmUp());
    return this.warming;
  }

  private roundCtx(): RoundCtx | null {
    const { kit, view, arena, boss } = this;
    if (this.ctx || !kit || !view || !arena || !boss || !this.hello) return this.ctx;
    const hello = () => this.hello!;
    this.ctx = {
      side: 'projector',
      kit,
      view,
      arena,
      boss,
      bossKind: this.bossKind,
      mixed: this.options.mixed === true,
      calm: lessMotion(),
      get hello() {
        return hello();
      },
      actors: this.crowd.views,
      you: null,
      serverNow: () => this.room.client.serverNow(),
      kitAt: (ms) => this.kitAt(ms),
      second: () => this.options.second?.() ?? 0,
      letters: STAND_LETTERS,
      colours: ZONE_COLOURS,
      cue: (name, n = 0) => this.cue(name, n),
    };
    return this.ctx;
  }

  private kitAt(roomMs: number): number {
    if (this.roomToKit !== null) return roomMs / 1000 + this.roomToKit;
    const now = this.room.client.serverNow();
    return (this.kit?.now() ?? 0) + (now === null ? 0 : (roomMs - now) / 1000);
  }

  private show(world: WorldId): void {
    if (world === this.world) return;
    this.world = world;
    this.kit?.setWorld(world);
    this.backAt = this.kit?.now() ?? -Infinity;
    if (world === 'arena') this.frameArena();
  }

  /** The projector's camera: the whole arena between the board and the buttons. */
  private frameArena(): void {
    this.ownCamera = false;
    this.measure();
    if (this.view && this.arena) this.view.setCamera(arenaSpec(this.arena.map, this.band));
  }

  private measure(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    this.band.top = this.options.margins.top;
    this.band.bottom = 1 - this.options.margins.bottom;
    if (w > 0 && h > 0) this.band.aspect = w / h;
  }

  // ── the game's moments ──

  private onState(st: StandState, prev: StandState | null): void {
    this.state = st;
    this.rounds.state(st, prev, this.room.client.serverNow());
    if (st.phase !== 'podium' || !st.top || !this.kit) return;
    // the three best of a full game cheer for good
    const now = this.kit.now();
    st.top.slice(0, 3).forEach((t, i) => {
      const a = t.id !== null ? this.crowd.get(t.id) : undefined;
      if (a) Object.assign(a, { cheerFrom: now + 0.2 * i, cheerUntil: Infinity });
    });
  }

  private cue(name: SceneCue, n = 0): void {
    this.hud.cue(name, this.rounds.playing.id, n);
  }

  // ── each frame ──

  private frame(dt: number, now: number): void {
    // the kit's update runs after this: what is set here is drawn at kit second `at` (a whole second later at 1 fps)
    const at = now + Math.max(0, dt);
    if (this.ring.on) {
      this.ring.frame(dt, now, at);
      return;
    }
    const { client } = this.room;
    const t = client.frameInto(this.poses);
    this.roomToKit = t === null ? null : at - t / 1000;
    const f = this.frameInfo;
    Object.assign(f, { dt, now, at, t, state: this.state });
    this.rounds.frame(f);
    const waits = this.waitsForBlow(at);
    this.tellTimer(t);
    this.flags.length = 0;
    this.shown.length = 0;
    this.spread.begin();
    let froze = false;
    let thawed = false;
    for (const [id, pose] of this.poses) {
      if ((pose.flags & 3) !== KIND_PLAYER) continue;
      this.flags.push(pose.flags);
      const known = this.crowd.get(id) ?? this.introduce(id);
      const a = known && this.crowd.show(known, pose.x, pose.y);
      if (!a) continue;
      const ice = this.move(a, pose, f);
      if (ice === 'formed') froze = true;
      else if (ice === 'broke') thawed = true;
      this.spread.add(a, a.draw, at);
      this.shown.push(a);
    }
    this.spread.solve(dt, isRoomy(this.state, t));
    for (const a of this.shown) this.put(a);
    // the room has the fallen as ghosts with the result, the picture not before the blow
    if (this.poses.size > 0) this.cut = false;
    if (!waits && !this.cut) this.tellTally();
    // one sound each, however many
    if (froze) this.cue('freeze');
    if (thawed) this.cue('thaw');
    const shot = this.rounds.active?.camera(f, this.band);
    if (shot) {
      this.view?.setCamera(shot);
      this.ownCamera = true;
    } else if (this.ownCamera) this.frameArena();
  }

  /** The room placed a character before its roster line was heard. */
  private introduce(id: number): Actor | undefined {
    const e = this.room.client.roster.get(id);
    if (e) this.crowd.add(e);
    return this.crowd.get(id);
  }

  /** One character's place and pose: walking as the room moves it, then as the round has it. Says when ice formed or broke. */
  private move(a: Shown, pose: Pose, f: RoundFrame): 'formed' | 'broke' | null {
    const out = a.draw;
    const isNew = !a.placed;
    this.crowd.flags(a, pose.flags, f.at);
    walkTo(a, pose.x, pose.y, f.dt, PROJECTOR_WALK, out);
    out.ghost = (pose.flags & F_GHOST) !== 0;
    if (out.pose === 'idle' && f.at >= a.cheerFrom && f.at < a.cheerUntil) out.pose = 'cheer';
    this.rounds.active?.actor(a, pose, f, out);
    walkDrawn(a, out, out.x !== pose.x || out.y !== pose.y);
    return this.options.mixed ? this.ice(a, isNew || f.now - this.backAt < RETURN_S, f.at) : null;
  }

  /** The same character on the screen, a little aside where others stand on its spot. */
  private put(a: Shown): void {
    const p = a.player;
    const out = a.draw;
    p.setGhost(out.ghost);
    p.setAway((a.flags & F_AWAY) !== 0);
    if (out.facing !== null) p.setFacing(out.facing);
    p.setPosition(out.x + this.spread.dx(a.id), out.y + this.spread.dy(a.id), out.z);
    const pace = this.spread.pace(a.id);
    p.setSpeed(Math.max(a.speed, pace));
    p.setBody(out.hidden ? HIDDEN : out);
    if (out.upper !== a.upper) {
      a.upper = out.upper;
      p.playUpper(out.upper);
    }
    // in ice a character slides, it does not run
    p.setPose(a.iced && out.pose === 'run' ? 'idle' : !a.iced && out.pose === 'idle' && pace > STEPS ? 'run' : out.pose, out.rate);
  }

  /**
   * A mixed game's ice (F_ICE: frozen in the battle). It forms only on a character in sight (the fallen get theirs
   * when they are back with the floor) and breaks on the right zone at the blow, not before it. `instant`: changed
   * while the arena was away (the button questions), shown as it is.
   */
  private ice(a: Shown, instant: boolean, at: number): 'formed' | 'broke' | null {
    const want = (a.flags & F_ICE) !== 0;
    if (want === a.iced) return null;
    if (!instant && want && (a.draw.ghost || !a.draw.ice)) return null;
    if (!instant && !want && at < (this.rounds.active?.blowAt() ?? -Infinity) + THAW_AFTER_BLOW_S) return null;
    a.iced = want;
    a.player.setIce(want, instant);
    if (instant) return null;
    return want ? 'formed' : 'broke';
  }

  /** Whether the result is here and its blow is not drawn yet; tells the screen when it is. */
  private waitsForBlow(at: number): boolean {
    const st = this.state;
    if (st?.phase !== 'reveal' || !st.res || this.blownQi === st.res.qi) return false;
    if (at < (this.rounds.active?.blowAt() ?? -Infinity)) return true;
    this.blownQi = st.res.qi;
    this.hud.blow(st.res.qi);
    return false;
  }

  private tellTimer(t: number | null): void {
    const { state: st, lastFace: last } = this;
    const face = timerFace(st, t, this.hello?.alarm_ms ?? 3000);
    if (face.sec === last.sec && face.ready === last.ready && face.hot === last.hot) return;
    if (st?.phase === 'open' && !face.ready && face.sec !== null && face.sec !== last.sec && face.sec > 0 && face.sec <= 5) {
      this.cue(face.sec === 1 ? 'tickLast' : 'tick');
    }
    this.lastFace = face;
    this.hud.timer(face);
  }

  private tellTally(): void {
    const options = this.state?.q?.options.length ?? Infinity;
    const s = this.sums;
    tally(this.flags, Math.min(options, this.zoneIds.length), s);
    const told = `${s.counts.join()} ${s.alive} ${s.ghosts} ${s.iced}`;
    if (told === this.told) return;
    this.told = told;
    this.hud.tally(s.counts.slice(), s.alive, s.ghosts, s.iced);
  }
}
