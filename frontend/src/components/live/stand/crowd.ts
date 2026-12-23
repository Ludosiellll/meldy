/**
 * The projector's characters: one per player of the room, by entity id, and (a battle round the boss) one per player
 * of the database whose phone is not in the room. Who they are, their looks and teams, their models; how each one
 * moves is drawn by scene.ts (the room's positions) or ring.ts (the class round the boss).
 *
 * A model is made the first time a character is placed (the room sends no positions outside the rounds: nobody is
 * drawn where nobody stands), never per frame, and made again only when the look changes.
 */
import { toPlayerLook, type Kit, type Player, type PlayerLook } from '../../../lib/live/three';
import { F_CAUGHT, KIND_PLAYER, ZONE_SHIFT, type RosterEntry } from '../../../lib/live/move';
import { cheerDelay, newDraw, newWalk, seedOf, type Walk } from './actors';
import type { ActorDraw, ActorView } from './rounds/types';

/** A battle's player as the database has it (the host's roster, in joining order): the class round the boss. */
export interface BattleRow {
  pid: string;
  name: string;
  look: unknown;
}

export interface Actor extends Walk {
  id: number;
  /** live_players.id (the host's roster has it), the look to draw and it as JSON. */
  pid: string | null;
  look: PlayerLook;
  lookKey: string;
  name: string;
  /** null: not placed yet, not drawn. */
  player: Player | null;
  flags: number;
  zone: number;
  hitAt: number;
  seed: number;
  /** Kit seconds it cheers between (while the class stands round the boss, on the podium). */
  cheerFrom: number;
  cheerUntil: number;
  /** The battle's ice as drawn now. */
  iced: boolean;
  /** Kit second a battle's hit leaps at the boss (-Infinity: none). */
  leapAt: number;
  /** How this frame draws it, and what its arms do over the legs as last asked for. */
  readonly draw: ActorDraw;
  upper: ActorDraw['upper'];
  /** Drawn from the database's roster alone: its phone is not in the room. */
  puppet: boolean;
}

/** A placed character: it has its model. */
export type Shown = Actor & { player: Player };

export class Crowd {
  private readonly actors = new Map<number, Actor>();
  /** The placed ones: what a round sees. */
  private readonly placed = new Map<number, Shown>();
  /** Looks by live_players.id from the database's roster: a hero changed in the lobby (the room keeps the first). */
  private looks: ReadonlyMap<string, unknown> = new Map();
  private teams: ReadonlyMap<string, string> = new Map();
  /** The class to draw even without phones (a battle round the boss), and who is drawn so. */
  private wanted: readonly BattleRow[] = [];
  private readonly puppets = new Map<string, number>();
  private nextPuppet = -1;

  constructor(private readonly kit: () => Kit | null) {}

  /** The drawn characters as a round sees them: every one has its model. */
  get views(): ReadonlyMap<number, ActorView> {
    return this.placed;
  }

  all(): IterableIterator<Actor> {
    return this.actors.values();
  }

  get(id: number): Actor | undefined {
    return this.actors.get(id);
  }

  private make(id: number, pid: string | null, name: string, look: unknown): Actor {
    const drawn = toPlayerLook(pid && this.looks.has(pid) ? this.looks.get(pid) : look);
    return { ...newWalk(), id, pid, name, look: drawn, lookKey: JSON.stringify(drawn), player: null, flags: 0, zone: -1, hitAt: -1, seed: seedOf(id), cheerFrom: 0, cheerUntil: 0, iced: false, leapAt: -Infinity, draw: newDraw(), upper: null, puppet: id < 0 };
  }

  /** A character of the room's roster. */
  add(e: RosterEntry): void {
    if (!this.kit() || e[1] !== KIND_PLAYER || this.actors.has(e[0])) return;
    const pid = e[2];
    const a = this.make(e[0], pid, e[3] || '', e[4]);
    this.actors.set(a.id, a);
    // its phone came: the puppet drawn for it hands its model over, where it stands
    const was = pid ? this.actors.get(this.puppets.get(pid) ?? 0) : undefined;
    if (!was || !pid) return;
    if (was.lookKey === a.lookKey && was.player) {
      const { player, x, y, placed, iced, cheerFrom, cheerUntil, leapAt } = was;
      this.placed.set(a.id, Object.assign(a, { player, x, y, placed, iced, cheerFrom, cheerUntil, leapAt }));
      was.player = null;
    }
    this.forget(was);
    this.puppets.delete(pid);
  }

  remove(id: number): void {
    const a = this.actors.get(id);
    if (!a) return;
    this.forget(a);
    // a battle's player whose phone left the room is still in the game: drawn from the database's roster
    if (a.pid && this.wanted.some((r) => r.pid === a.pid)) this.reconcile();
  }

  /** The room's roster as its welcome has it: whoever is not in it is gone (the ones without a phone never were). */
  keep(roster: readonly RosterEntry[]): void {
    const ids = new Set(roster.map((e) => e[0]));
    roster.forEach((e) => this.add(e));
    for (const a of [...this.actors.values()]) if (!a.puppet && !ids.has(a.id)) this.remove(a.id);
  }

  private forget(a: Actor): void {
    this.hide(a);
    this.actors.delete(a.id);
  }

  /** The battle's class round the boss: each of `rows` is drawn, with a phone in the room or without. */
  want(rows: readonly BattleRow[]): void {
    this.wanted = rows;
    this.reconcile();
  }

  private reconcile(): void {
    const roomPids = new Set<string>();
    for (const a of this.actors.values()) if (!a.puppet && a.pid) roomPids.add(a.pid);
    const wanted = new Set(this.wanted.map((r) => r.pid));
    for (const [pid, id] of [...this.puppets]) {
      if (wanted.has(pid) && !roomPids.has(pid)) continue;
      const a = this.actors.get(id);
      if (a) this.forget(a);
      this.puppets.delete(pid);
    }
    for (const r of this.wanted) {
      if (roomPids.has(r.pid) || this.puppets.has(r.pid)) continue;
      const a = this.make(this.nextPuppet--, r.pid, r.name, r.look);
      this.puppets.set(r.pid, a.id);
      this.actors.set(a.id, a);
    }
  }

  // ── models ──

  /** The character with its model, made at x, y if it has none yet; null without the kit. */
  show(a: Actor, x: number, y: number): Shown | null {
    const was = this.placed.get(a.id);
    const kit = this.kit();
    if (was || !kit) return was ?? null;
    const player = kit.createPlayer(a.look, a.name);
    player.setPosition(x, y, 0);
    const shown = Object.assign(a, { player, x, y });
    this.paintTeam(shown);
    this.placed.set(a.id, shown);
    return shown;
  }

  /** Not drawn for now. */
  hide(a: Actor): void {
    a.player?.dispose();
    a.player = null;
    a.placed = false;
    this.placed.delete(a.id);
  }

  /** A new map: nobody is seen until the room says where they stand on it, and nobody walks there from the old place. */
  lift(): void {
    for (const a of this.placed.values()) {
      a.placed = false;
      a.player.setBody({ alpha: 0 });
    }
  }

  /**
   * The database's looks by live_players.id (HostState roster). A player who changed the hero in the lobby gets the
   * new model; everyone else keeps theirs.
   */
  setLooks(looks: ReadonlyMap<string, unknown>): void {
    this.looks = looks;
    const kit = this.kit();
    if (!kit) return;
    for (const a of this.actors.values()) {
      if (!a.pid || !looks.has(a.pid)) continue;
      const look = toPlayerLook(looks.get(a.pid));
      const key = JSON.stringify(look);
      if (key === a.lookKey) continue;
      a.look = look;
      a.lookKey = key;
      if (!a.player) continue;
      a.player.dispose();
      a.player = kit.createPlayer(look, a.name);
      a.player.setPosition(a.x, a.y, 0);
      a.upper = null;
      if (a.iced) a.player.setIce(true, true);
      this.paintTeam(a);
    }
  }

  /** The teams (CONTRACT §13): player id → its team's colour; each character wears it (a ring, its name tag). */
  setTeams(colours: ReadonlyMap<string, string>): void {
    this.teams = colours;
    for (const a of this.actors.values()) this.paintTeam(a);
  }

  private paintTeam(a: Actor): void {
    a.player?.setTeam((a.pid && this.teams.get(a.pid)) || null);
  }

  // ── what the room says of it ──

  /** The flags of this frame's position; `at`: the kit second it is drawn at. */
  flags(a: Actor, flags: number, at: number): void {
    if ((flags & F_CAUGHT) !== 0 && (a.flags & F_CAUGHT) === 0) a.hitAt = at;
    a.flags = flags;
    a.zone = (flags >> ZONE_SHIFT) - 1;
  }

  // ── cheers ──

  /** These players (null: everyone) cheer for `seconds` from kit second `now`, not all on the same beat. */
  cheer(pids: readonly string[] | null, now: number, seconds: number): void {
    const set = pids && new Set(pids);
    for (const a of this.actors.values()) {
      if (set && (!a.pid || !set.has(a.pid))) continue;
      a.cheerFrom = now + cheerDelay(a.id);
      a.cheerUntil = now + seconds;
    }
  }

  calm(): void {
    for (const a of this.actors.values()) a.cheerUntil = 0;
  }

  clear(): void {
    this.actors.clear();
    this.placed.clear();
    this.puppets.clear();
  }
}
