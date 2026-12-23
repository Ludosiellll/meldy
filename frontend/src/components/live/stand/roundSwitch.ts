/**
 * Which round is on the screen, for the projector's scene and the phone's alike. It loads a kind's files, makes its
 * scene once, and hands the picture over when the kind or its world changes: the old round leaves, the world is
 * shown, the new one enters. Between the rounds of a battle no round is on: the class stands round the boss.
 *
 * A round enters when all of these agree: the room's `state` names it, its files are here, its world is built, and the
 * room's map is that world's (the map comes with a `map` event before or after the state). A kind whose files do not
 * load is played on the board alone (`plain`); its next question asks for them again.
 */
import type { StandState, WorldId } from '../../../lib/live/move';
import { changeOf, isPlayed } from './plan';
import { ROUNDS, roundOf } from './rounds/registry';
import type { RoundCtx, RoundFrame, RoundId, RoundKind, RoundPlay, RoundScene } from './rounds/types';

export interface RoundHost {
  /** What a round draws with; null until the kit, the arena and the room's hello are here. */
  ctx(): RoundCtx | null;
  /** This world is on the screen from now on. */
  show(world: WorldId): void;
  /** The round cannot be drawn: the board plays without the picture; false: the picture is back. */
  plain(on: boolean): void;
  /** Play on the board also while a round's files or world are on their way (the phone: its flat view shows the round). */
  plainMeanwhile?: boolean;
}

export class RoundSwitch {
  private readonly plays = new Map<RoundId, RoundPlay | null>();
  private readonly loading = new Map<RoundId, Promise<void>>();
  private readonly scenes = new Map<RoundId, RoundScene>();
  /** The scenes still building their worlds. */
  private readonly building = new Map<RoundId, Promise<void>>();
  private kind: RoundKind | null = null;
  private round: RoundScene | null = null;
  private world: WorldId = 'arena';
  private away = false;
  private isPlain = false;
  private st: StandState | null = null;
  /** The room let everyone go before a frame showed what the blow did: played after that frame. */
  private back: { st: StandState; prev: StandState | null } | null = null;

  constructor(private readonly host: RoundHost) {}

  /** The round on the screen. */
  get active(): RoundScene | null {
    return this.round;
  }

  /** The kind the room plays now, drawn or not: the words and the sounds go by it. */
  get playing(): RoundKind {
    return this.kind ?? roundOf(this.st);
  }

  /** Fetches the kinds' files; a kind whose files do not come is remembered as plain. Never rejects. */
  async load(ids: readonly RoundId[]): Promise<void> {
    await Promise.all(ids.map((id) => {
      let p = this.loading.get(id);
      if (!p) {
        p = ROUNDS[id].load().then(
          (play) => void this.plays.set(id, play),
          (e: unknown) => this.lose(id, e),
        );
        this.loading.set(id, p);
      }
      return p;
    }));
  }

  private lose(id: RoundId, why: unknown): void {
    console.error(`live: the ${id} round plays without its picture`, why);
    this.plays.set(id, null);
    this.loading.delete(id);
  }

  /**
   * In the lobby: these kinds' files, scenes and models, all hidden. True when a world was built whose programs the
   * screen should compile now, before its round.
   */
  async prepare(ids: readonly RoundId[]): Promise<boolean> {
    await this.load(ids);
    const made = ids.filter((id) => !this.scenes.has(id) && this.scene(id));
    this.refresh();
    await Promise.all(made.map((id) => this.building.get(id)));
    return made.some((id) => ROUNDS[id].world !== 'arena');
  }

  private scene(id: RoundId): RoundScene | null {
    let s = this.scenes.get(id) ?? null;
    const play = this.plays.get(id);
    const ctx = this.host.ctx();
    if (!s && play && ctx) {
      s = play.scene(ctx);
      this.scenes.set(id, s);
      if (s.ready) this.building.set(id, this.built(id, s, s.ready));
    }
    return s;
  }

  /** The scene's world is built: its round may be waiting for it. */
  private async built(id: RoundId, scene: RoundScene, ready: Promise<unknown>): Promise<void> {
    const failed = await ready.then(
      () => null,
      (e: unknown) => ({ why: e }),
    );
    // disposed meanwhile: a new arena has its own scenes
    if (this.scenes.get(id) !== scene) return;
    this.building.delete(id);
    if (failed) {
      this.lose(id, failed.why);
      this.scenes.delete(id);
      scene.dispose();
    }
    this.pick();
  }

  /** The arena and the boss are made anew: the rounds' scenes too. */
  reset(): void {
    this.leave();
    this.drop();
  }

  private drop(): void {
    for (const s of this.scenes.values()) s.dispose();
    this.scenes.clear();
    this.building.clear();
  }

  /** What a round draws with may be here now. */
  refresh(): void {
    this.pick();
  }

  /** The world of the room's map (its welcome, a `map` event). */
  setWorld(world: WorldId): void {
    this.world = world;
    this.pick();
  }

  /** A battle between its movement rounds: no round is on, the class stands in the arena. */
  setAway(away: boolean): void {
    this.away = away;
    this.pick();
  }

  /** A new state of the room; `now`: its clock. */
  state(st: StandState, prev: StandState | null, now: number | null): void {
    const before = prev ?? this.st;
    const what = changeOf(before, st, now);
    this.st = st;
    if (what !== 'still' || st.phase !== 'reveal') this.back = null;
    const { id } = roundOf(st);
    if (what === 'question' && this.plays.get(id) === null) void this.load([id]).then(() => this.pick());
    // a round that enters draws the state itself
    if (this.pick() || !this.round) return;
    const at = this.host.ctx()?.kit.now() ?? 0;
    if (what === 'back' && st.phase === 'reveal' && !this.round.settled(at)) this.back = { st, prev: before };
    else this.round.change(what, st, before);
  }

  /** Before the characters of a frame. */
  frame(f: RoundFrame): void {
    if (this.back && this.round?.settled(f.at)) {
      const { st, prev } = this.back;
      this.back = null;
      this.round.change('back', st, prev);
    }
    this.round?.frame(f);
  }

  private leave(): void {
    this.round?.leave();
    this.round = null;
    this.kind = null;
    this.back = null;
  }

  /** The kind that belongs on the screen; null: none. */
  private wanted(): RoundKind | null {
    if (this.away || !this.st) return null;
    if (isPlayed(this.st)) return roundOf(this.st);
    // between the questions of a full game the last round's picture stays, while the room keeps its world
    if (this.kind?.world === this.world) return this.kind;
    return this.world === 'arena' ? ROUNDS.stand : null;
  }

  /** Puts the wanted round on. True when it entered now. */
  private pick(): boolean {
    const want = this.wanted();
    if (want && this.round && want === this.kind) return false;
    if (this.round) this.leave();
    const play = want && this.plays.get(want.id);
    const scene = want && play && want.world === this.world ? this.scene(want.id) : null;
    const waits = !!want && (play === undefined || (scene !== null && this.building.has(want.id)));
    this.setPlain(!!want && (play === null || (waits && !!this.host.plainMeanwhile)));
    if (!want) {
      this.host.show('arena');
      return false;
    }
    if (play === undefined) {
      // not asked for in the lobby (a room that did not say): the round enters when its files are here
      void this.load([want.id]).then(() => this.pick());
      return false;
    }
    if (want.world !== this.world || !this.st) return false;
    if (!scene || waits) return false;
    this.host.show(want.world);
    this.kind = want;
    this.round = scene;
    scene.enter(this.st, this.st.phase === 'open' || this.st.phase === 'reveal');
    return true;
  }

  private setPlain(on: boolean): void {
    if (on === this.isPlain) return;
    this.isPlain = on;
    this.host.plain(on);
  }

  dispose(): void {
    this.drop();
    this.round = null;
    this.kind = null;
    this.st = null;
  }
}
