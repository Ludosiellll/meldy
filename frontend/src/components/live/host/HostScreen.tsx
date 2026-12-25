/**
 * The teacher's screen of a running game (/live/:id): lobby → arena with the question → reveal → «Больше всех урона» →
 * … → podium. One stage scaled to the window; Space, → or a clicker's PageDown moves on, F toggles full screen.
 *
 * Rendering: the server's state comes every second in the lobby and during a question (useHostGame keeps unchanged
 * parts as the same objects), the screen renders what changed. The reveal is the director's: it moves the effects
 * directly and touches the stage store per hit; when it ends, the store takes the server's state as it is then.
 * A reload, or a state the screen did not see coming, is drawn still, as it is.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { isStandRound, mixedOf, untilStandRound, type ColourId, type HostState, type LiveApi, type RosterRow } from '../../../lib/live/types';
import { TelegramPost, type Chat } from './TelegramPost';
import { BossView, CrowdCount, FxDefs, HpBar, UnderBar, byJoin } from './Arena';
import { BANNER, MIXED, MODE, NEXT } from './copy';
import { Crowd, type CrowdView, type Place } from './Crowd';
import { Director, strikeOf, type BannerSpec, type Cue } from './director';
import { logState, readLog, readSeats, saveSeats, testHref, type HostInfo } from './hostSession';
import { NO_SEATS, arenaSlots, lobbySlots, podiumSlots, podiumTopSlots, seats as seatsFor, type LobbyLayout, type Seats, type Slot } from './layout';
import { Lobby } from './Lobby';
import { QuestionPanel, TopFive, type Closing } from './Panel';
import { ClosedScreen, Podium, gameOutcome, podiumTop, rankRoster, type PodiumRow } from './Podium';
import { EndConfirm, KickConfirm, PlayersSheet, ReviewSheet } from './Sheets';
import { hostSound } from './sound';
import { Stage, useStageFit } from './Stage';
import { StageStore } from './stageStore';
import { TopBar } from './TopBar';
import type { HostGame } from './useHostGame';
import { useLivePictures } from '../../../lib/live/pictures';
import './host.css';

/** The store at rest: what the server's state says, without motion. */
export function syncRest(store: StageStore, s: HostState): void {
  const keep = new Set(s.roster.map((r) => r.player_id));
  store.retain(keep);
  // The monster fell, or the game is over: everyone celebrates, the ice is gone.
  const end = s.state === 'podium' || s.state === 'ended' || (s.state === 'reveal' && s.boss.defeated);
  for (const r of s.roster) {
    const frozen = !end && r.frozen;
    store.setChar(r.player_id, { frozen, face: end ? 'happy' : frozen ? 'frozen' : 'idle' });
  }
  if (s.boss.hp_max > 0) store.setHp(s.boss.hp, s.boss.hp_max);
  store.setBoss({ phase: s.boss.phase, hurt: false, fallen: s.boss.defeated });
  // the question's three who hit hardest stay named under the bar for the rest of the reveal
  store.setStrike(s.state === 'reveal' ? strikeOf(s) : null);
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return reduced;
}

const BATTLE_STATES = new Set(['countdown', 'open', 'reveal', 'leaderboard']);

/** Everyone answered before the time: «Все ответили» for a beat, then the key. */
export const ALL_IN_BEAT_MS = 700;
const NO_ROWS: RosterRow[] = [];

/**
 * Players who can answer the question: those who joined before it opened (CONTRACT §2 — a later joiner sits it out
 * and is not waited for). The panel's «N из M» and «Все ответили» count these, not everyone in the room.
 */
export function answerable(roster: readonly RosterRow[], opensAt: string | null | undefined): number {
  const open = opensAt ? Date.parse(opensAt) : NaN;
  if (!Number.isFinite(open)) return roster.length;
  return roster.filter((r) => {
    const at = Date.parse(r.joined_at);
    return !Number.isFinite(at) || at <= open;
  }).length;
}

const at = (s: Slot, i: number, hidden = false, name = true): Place => ({ x: s.x, y: s.y, size: s.size, hidden, name, nameW: s.nameW, i });

/**
 * Where each drawn character stands in this view. Characters the view has no room for keep their arena place, hidden,
 * so that they come in from where they will stand. `rows` are the seated players (joining order), `seats` their arena
 * seats.
 */
export function crowdPlaces(view: CrowdView, rows: RosterRow[], seats: Seats, arena: Slot[], lobby: LobbyLayout, top: PodiumRow[], width: number): { places: Map<string, Place>; more: number } {
  const places = new Map<string, Place>();
  const seatOf = (r: RosterRow) => seats.of.get(r.player_id) ?? 0;
  const arenaAt = (r: RosterRow) => arena[seatOf(r)] ?? arena[arena.length - 1];
  const hide = (r: RosterRow) => {
    const slot = arenaAt(r);
    if (slot) places.set(r.player_id, at(slot, seatOf(r), true));
  };
  if (view === 'lobby') {
    rows.forEach((r, i) => (lobby.slots[i] ? places.set(r.player_id, at(lobby.slots[i], i)) : hide(r)));
    return { places, more: lobby.more };
  }
  if (view === 'battle') {
    // into the arena the last seats leave first: they stood lowest in the lobby, where the question's panel comes in
    rows.forEach((r) => {
      const slot = arenaAt(r);
      if (slot) places.set(r.player_id, at(slot, Math.max(0, seats.count - 1 - seatOf(r))));
    });
    return { places, more: 0 };
  }
  const spots = podiumTopSlots(width);
  const seated = new Set(rows.map((r) => r.player_id));
  const onTop = new Set(top.map((r) => r.player_id));
  top.forEach((r, i) => {
    if (seated.has(r.player_id)) places.set(r.player_id, at(spots[i], i, false, false));
  });
  const rest = rankRoster(rows).filter((r) => !onTop.has(r.player_id));
  const sides = podiumSlots(rest.length, width);
  rest.forEach((r, i) => (sides[i] ? places.set(r.player_id, at(sides[i], i + 3)) : hide(r)));
  return { places, more: Math.max(0, rest.length - sides.length) };
}

interface BannerState extends BannerSpec {
  id: number;
  still: boolean;
}

function Banner({ banner }: { banner: BannerState }) {
  const kind = banner.still ? ' lvh-banner--still' : banner.stay ? ' lvh-banner--stay' : '';
  return (
    <div className={`lvh-banner${kind}`} style={{ ['--ms' as string]: `${banner.ms}ms` }} role="status">
      {banner.title}
      {banner.sub ? <small>{banner.sub}</small> : null}
    </div>
  );
}

/** A battle with movement rounds (docs/live/MODE_MIXED.md §8): its 3D arena under the stage, and its board. */
export interface MixedView {
  /** The arena's layer (the canvas), under the stage for the whole game. */
  backdrop: ReactNode;
  /** While a movement round is on screen: the arena's board, in place of the battle's stage (else null). */
  board: ReactNode | null;
  /** A kick reaches the room too (the database's live_kick is the other half). */
  onKick?: (playerId: string) => void;
}

export interface HostScreenProps {
  gameId: string;
  api: LiveApi;
  game: HostGame;
  state: HostState;
  info: HostInfo | null;
  joinUrl: string;
  onAgain: (() => void) | null;
  mixed?: MixedView | null;
}

/** A movement round's question on the database's word (its countdown, open or reveal): the arena plays it. */
export function inStandRound(s: Pick<HostState, 'state' | 'question'>): boolean {
  return isStandRound(s) && (s.state === 'countdown' || s.state === 'open' || s.state === 'reveal');
}

export function HostScreen({ gameId, api, game, state: s, info, joinUrl, onAgain, mixed = null }: HostScreenProps) {
  const fit = useStageFit();
  const width = fit.width;
  const reduced = useReducedMotion();
  const store = useMemo(() => new StageStore(), []);
  const fxRef = useRef<HTMLDivElement>(null);
  const defsRef = useRef<HTMLDivElement>(null);
  const [banner, setBanner] = useState<BannerState | null>(null);
  const [sheet, setSheet] = useState<'players' | 'review' | 'end' | null>(null);
  const [kickRow, setKickRow] = useState<RosterRow | null>(null);
  const [acting, setActing] = useState(false);
  const [full, setFull] = useState(false);
  const [log, setLog] = useState(() => readLog(gameId));
  // The chat the game was posted to (the lobby tells the class where its «Играть» is).
  const [tgChat, setTgChat] = useState<string | null>(null);
  const onPosted = useCallback((chat: Chat) => setTgChat(chat.title ?? ''), []);
  // The beat between the answers and the key (D3): «Время вышло» at the timer's 0 until the reveal arrives (the server's
  // 1.5 s grace), or «Все ответили» for a moment when the reveal came early.
  const [beat, setBeatState] = useState<Closing>(null);
  const beatRef = useRef<Closing>(null);
  const beatTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const setBeat = useCallback(
    (b: Closing) => {
      beatRef.current = b;
      setBeatState(b);
      store.setBoss({ tense: b !== null });
    },
    [store],
  );
  const clearBeatTimer = () => {
    if (beatTimer.current) clearTimeout(beatTimer.current);
    beatTimer.current = null;
  };
  // Opened in the lobby: the monster drops in at the first question. Opened later (a reload): it is simply there.
  const [firstState] = useState(s.state);

  const joined = useMemo(() => byJoin(s.roster), [s.roster]);
  // Seats in the arena: by joining order in the lobby; from the first question on, everyone keeps theirs — a player who
  // leaves leaves an empty seat, nobody else moves — and a reload finds them where they sat (this tab's storage).
  const inLobby = s.state === 'lobby';
  const [storedSeats] = useState(() => readSeats(gameId));
  const seatsRef = useRef<Seats>(storedSeats ?? NO_SEATS);
  const seats = useMemo(() => {
    const next = seatsFor(
      joined.map((r) => r.player_id),
      inLobby ? null : seatsRef.current,
    );
    seatsRef.current = next;
    return next;
  }, [joined, inLobby]);
  useEffect(() => {
    if (!inLobby) saveSeats(gameId, seats);
  }, [gameId, seats, inLobby]);
  const visible = useMemo(() => joined.filter((r) => seats.of.has(r.player_id)), [joined, seats]);
  const slots = useMemo(() => arenaSlots(seats.count, width), [seats.count, width]);
  const slotMap = useMemo(() => new Map(visible.map((r) => [r.player_id, slots[seats.of.get(r.player_id) ?? 0]])), [visible, slots, seats]);
  const colours = useMemo(() => new Map<string, ColourId>(s.roster.map((r) => [r.player_id, r.look.colour])), [s.roster]);
  const view: CrowdView = s.state === 'lobby' ? 'lobby' : s.state === 'podium' || s.state === 'ended' ? 'podium' : 'battle';
  const lobby = useMemo(() => lobbySlots(joined.length, width), [joined.length, width]);
  const top = useMemo(() => (view === 'podium' ? podiumTop(s) : []), [view, s]);
  const topKey = top.map((r) => r.player_id).join(',');
  const crowd = useMemo(
    () => crowdPlaces(view, visible, seats, slots, lobby, top, width),
    [view, visible, seats, slots, lobby, topKey, width], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const env = useRef({ slotMap, colours, width });
  env.current = { slotMap, colours, width };

  // Sound (D4): made on the device; it starts at the first gesture on this screen (or «Открыть комнату» before it).
  const sound = useMemo(() => hostSound(), []);
  const muted = useSyncExternalStore(sound.subscribe, sound.isMuted, sound.isMuted);
  const soundSwitch = useMemo(() => ({ muted, onToggle: () => sound.setMuted(!sound.isMuted()) }), [muted, sound]);
  useEffect(() => {
    const unlock = () => sound.unlock();
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    return () => {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
      sound.music(null);
      sound.roll(false);
    };
  }, [sound]);
  const fanfared = useRef(false);
  const onCue = useCallback(
    (cue: Cue, n?: number) => {
      if (cue === 'land') sound.land(n ?? 0);
      else if (cue === 'impact') sound.hit();
      else if (cue === 'freeze') sound.freeze(n ?? 1);
      else if (cue === 'heal') sound.heal();
      else if (cue === 'phase') sound.growl();
      else if (cue === 'defeat') {
        // the monster falls: the crash of its fall, the fanfare, the class cheering
        fanfared.current = true;
        sound.boom();
        sound.fanfare();
      }
    },
    [sound],
  );
  const bannerId = useRef(0);
  const showBanner = useCallback((b: BannerSpec, still = false) => {
    bannerId.current += 1;
    setBanner({ ...b, id: bannerId.current, still });
  }, []);
  const director = useMemo(
    () =>
      new Director({
        store,
        fx: () => fxRef.current,
        defs: () => defsRef.current,
        slotOf: (id) => env.current.slotMap.get(id) ?? null,
        colourOf: (id) => env.current.colours.get(id) ?? 'blue',
        width: () => env.current.width,
        banner: (b) => showBanner(b),
        cue: onCue,
      }),
    [store, showBanner, onCue],
  );
  useEffect(() => () => director.cancel(), [director]);

  useEffect(() => {
    if (!banner || banner.still || banner.stay) return undefined;
    const t = setTimeout(() => setBanner((b) => (b && b.id === banner.id ? null : b)), banner.ms + 60);
    return () => clearTimeout(t);
  }, [banner]);

  const latest = useRef(s);
  latest.current = s;
  const prevRef = useRef<HostState | null>(null);
  useLayoutEffect(() => {
    const prev = prevRef.current;
    prevRef.current = s;
    setLog((l) => logState(gameId, l, s));
    const moved = !prev || prev.state !== s.state || prev.qi !== s.qi;
    if (inStandRound(s)) {
      // a movement round: the arena plays it (the stomp, the hits, the ice); the battle's stage only keeps the numbers
      director.cancel();
      clearBeatTimer();
      if (beatRef.current !== null) setBeat(null);
      if (moved) setBanner(null);
      syncRest(store, s);
      // the arena's reveal plays the boss's fall with its fanfare: the podium does not play it again
      if (s.state === 'reveal' && s.boss.defeated) fanfared.current = true;
      return;
    }
    const closing = s.state === 'reveal' && !!s.result && !!prev && prev.qi === s.qi && (prev.state === 'open' || prev.state === 'countdown');
    if (closing) {
      setBanner(null);
      clearBeatTimer();
      if (!reduced) {
        const play = () => {
          beatTimer.current = null;
          setBeat(null);
          sound.reveal();
          director.reveal(latest.current.state === 'reveal' && latest.current.qi === s.qi ? latest.current : s, () => syncRest(store, latest.current));
        };
        // Everyone answered before the time ran out: «Все ответили», the monster braces itself, then the key.
        // (and only when every player who could answer did — the room's count may hold a later joiner)
        const answers = s.result!.counts.reduce((a, b) => a + b, 0);
        const early = beatRef.current === null && Date.now() < closesAtRef.current - 400 && answers >= answerable(s.roster, s.question?.opens_at);
        if (early) {
          setBeat('all');
          sound.slam();
          beatTimer.current = setTimeout(play, ALL_IN_BEAT_MS);
        } else play();
        return;
      }
      setBeat(null);
      sound.reveal();
      director.cancel();
      syncRest(store, s);
      const r = s.result!;
      if (s.boss.defeated) showBanner({ ...BANNER.defeated, ms: 0 }, true);
      else if (r.phase_changed === 1 || r.phase_changed === 2) showBanner({ ...(r.phase_changed === 1 ? BANNER.phase1 : BANNER.phase2), ms: 0 }, true);
      else if (r.healed > 0) showBanner({ ...BANNER.heal(r.healed), ms: 0 }, true);
      return;
    }
    if (moved) {
      director.cancel();
      clearBeatTimer();
      if (beatRef.current !== null) setBeat(null);
      setBanner(null);
    } else if (director.running || beatTimer.current) return; // a poll during the reveal: the director ends on the latest state
    syncRest(store, s);
    // Opened on a reveal that killed the monster (a reload): its banner, still.
    if (moved && s.state === 'reveal' && s.boss.defeated) showBanner({ ...BANNER.defeated, ms: 0 }, true);
    if (!moved && prev && s.state === 'open' && prev.answered_ids !== s.answered_ids && !reduced) {
      const before = new Set(prev.answered_ids);
      director.hops(s.answered_ids.filter((id) => !before.has(id) && env.current.slotMap.has(id)));
    }
  }, [s, gameId, director, store, reduced, showBanner, setBeat, sound]);
  useEffect(() => () => clearBeatTimer(), []);

  const toggleFull = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
    else void document.documentElement.requestFullscreen?.().catch(() => {});
  }, []);
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);

  const { next } = game;
  const blocked = sheet !== null || kickRow !== null;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (blocked || e.altKey || e.ctrlKey || e.metaKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.key === ' ' || e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        next();
      } else if (e.key === 'f' || e.key === 'F' || e.key === 'а' || e.key === 'А') {
        e.preventDefault();
        toggleFull();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [blocked, next, toggleFull]);

  const closeSheet = useCallback(() => setSheet(null), []);
  const pickKick = useCallback((row: RosterRow) => {
    setSheet(null);
    setKickRow(row);
  }, []);
  const rosterRef = useRef(s.roster);
  rosterRef.current = s.roster;
  const pickId = useCallback(
    (id: string) => {
      const row = rosterRef.current.find((r) => r.player_id === id);
      if (row) pickKick(row);
    },
    [pickKick],
  );
  const drawn = useMemo(() => new Set(visible.map((r) => r.player_id)), [visible]);
  const doKick = useCallback(async () => {
    if (!kickRow) return;
    setActing(true);
    mixed?.onKick?.(kickRow.player_id);
    await game.kick(kickRow.player_id);
    setActing(false);
    setKickRow(null);
  }, [game, kickRow, mixed]);
  const doEnd = useCallback(async () => {
    setActing(true);
    await game.end();
    setActing(false);
    setSheet(null);
  }, [game]);

  const inBattle = BATTLE_STATES.has(s.state);
  // Ended before any question closed: «Игра закрыта», no podium, no crowd.
  const closed = s.state === 'ended' && gameOutcome(s) === 'closed';
  const atEnd = (s.state === 'podium' || s.state === 'ended') && !closed;
  const enter = firstState === 'lobby';
  const lastQuestion = s.boss.defeated || s.qi >= s.q_count - 1;
  const nextSpec =
    s.state === 'reveal'
      ? { label: lastQuestion ? NEXT.revealLast : NEXT.reveal, disabled: game.busy, onClick: next }
      : s.state === 'leaderboard'
        ? { label: NEXT.leaderboard, disabled: game.busy, onClick: next }
        : null;

  const q = s.question;
  const pics = useLivePictures(q?.pictures, game.picture);
  const { offset } = game;
  // This device's time of the question's open and close, fixed per question (a later clock estimate does not jolt it).
  const [opensAt, closesAt] = useMemo(() => {
    if (!q) return [0, 0];
    const o = offset();
    return [Date.parse(q.opens_at) - o, Date.parse(q.closes_at) - o];
  }, [q?.opens_at, q?.closes_at, offset]); // eslint-disable-line react-hooks/exhaustive-deps
  const closesAtRef = useRef(closesAt);
  closesAtRef.current = closesAt;
  // The timer's 0 during the answers: «Время вышло» until the reveal comes. (A movement round has the arena's own.)
  const open = s.state === 'open' && !isStandRound(s);
  useEffect(() => {
    if (!open || !closesAt) return undefined;
    const t = setTimeout(() => {
      if (beatRef.current === null) {
        setBeat('time');
        sound.slam();
      }
    }, Math.max(0, closesAt - Date.now()));
    // the last five seconds tick, and the music hurries
    const ticks = [5, 4, 3, 2, 1]
      .map((k) => ({ k, ms: closesAt - k * 1000 - Date.now() }))
      .filter((x) => x.ms >= 0)
      .map((x) =>
        setTimeout(() => {
          sound.tick(x.k === 1);
          if (x.k === 5) sound.hurry(true);
        }, x.ms),
      );
    return () => {
      clearTimeout(t);
      ticks.forEach(clearTimeout);
    };
  }, [open, closesAt, setBeat, sound]);
  // The 3-2-1 before the answers: a beat on each number, a hit when they open.
  const countdown = s.state === 'countdown';
  useEffect(() => {
    if (!countdown || !opensAt) return undefined;
    const beats = [3, 2, 1, 0]
      .map((k) => ({ k, ms: opensAt - k * 1000 - Date.now() }))
      .filter((x) => x.ms >= -150)
      .map((x) => setTimeout(() => sound.count(x.k), Math.max(0, x.ms)));
    return () => beats.forEach(clearTimeout);
  }, [countdown, opensAt, sound]);
  // The music: the lobby's groove, the question's loop while the answers are open (it stops at «Время вышло»), the
  // top five's bounce; the podium's party after the fanfare; the end fades out.
  const track = inLobby ? 'lobby' : open && beat === null ? 'question' : s.state === 'leaderboard' ? 'board' : null;
  const atPodium = s.state === 'podium';
  useEffect(() => {
    if (!atPodium) sound.music(track, s.state === 'ended' ? 1.5 : 0.6);
  }, [track, atPodium, s.state, sound]);
  // the drum roll of the beat; a pop for each newcomer
  useEffect(() => sound.roll(beat !== null), [beat, sound]);
  const joinedCount = useRef(joined.length);
  useEffect(() => {
    if (inLobby && joined.length > joinedCount.current) sound.join();
    joinedCount.current = joined.length;
  }, [inLobby, joined.length, sound]);
  // the end: a fanfare when the monster fell (unless its fall just had one), a low sting when it won
  const ending = s.state === 'podium' ? gameOutcome(s) : null;
  useEffect(() => {
    if (!ending) return undefined;
    sound.music(null, 0.3);
    const fanfareNow = ending === 'won' && !fanfared.current;
    if (fanfareNow) sound.fanfare();
    if (ending === 'lost') sound.sting();
    fanfared.current = true;
    if (ending !== 'won') return undefined;
    const party = setTimeout(() => sound.music('podium'), fanfareNow ? 3300 : 600);
    return () => clearTimeout(party);
  }, [ending, sound]);

  // A battle with movement rounds: the arena's board in place of the battle's while a movement round is on screen, and
  // in the bar, before the next question, when the next movement round comes.
  const arena = mixed?.board ?? null;
  const plan = mixed ? mixedOf(s) : null;
  const soon = plan && !arena && (s.state === 'reveal' || s.state === 'leaderboard') && !s.boss.defeated && s.qi < s.q_count - 1 ? untilStandRound(plan, s.qi + 1) : null;

  return (
    <Stage fit={fit} label={MODE.name} backdrop={mixed?.backdrop} arena={!!arena}>
      <TopBar
        note={soon === null ? null : MIXED.soon(soon)}
        title={info?.title ?? null}
        question={inBattle && s.qi >= 0 ? { i: s.qi + 1, n: s.q_count } : null}
        final={atEnd}
        pin={inBattle ? s.pin : null}
        players={inBattle ? s.players : null}
        offline={game.offline}
        full={full}
        next={nextSpec}
        onPlayers={s.state === 'ended' ? null : () => setSheet('players')}
        onFull={toggleFull}
        onEnd={s.state === 'ended' ? null : () => setSheet('end')}
        sound={closed ? null : soundSwitch}
      />
      {arena}
      {!arena && s.state === 'lobby' ? (
        <Lobby
          state={s}
          players={joined.length}
          more={crowd.more}
          morePoint={lobby.morePoint}
          moreW={lobby.moreW}
          joinUrl={joinUrl}
          width={width}
          busy={game.busy}
          onStart={next}
          tgChat={tgChat}
          telegram={info?.containerId ? <TelegramPost api={api} gameId={gameId} containerId={info.containerId} fake={api.kind === 'fake'} onPosted={onPosted} /> : null}
        />
      ) : null}
      {inBattle ? (
        // hidden, not unmounted, while the arena shows: the bar, the boss and the class come back as they were
        <div className="lvh-battle">
          <HpBar store={store} width={width} enter={enter} />
          <UnderBar store={store} width={width} />
          <BossView store={store} width={width} enter={enter} kind={s.settings.boss ?? s.boss.kind ?? 'clock'} />
          <CrowdCount hidden={joined.length - visible.length} width={width} />
          {s.state === 'leaderboard' ? (
            <TopFive rows={s.top ?? []} width={width} />
          ) : q && !isStandRound(s) ? (
            <QuestionPanel
              key={q.qi}
              late={enter && q.qi === 0}
              question={q}
              result={s.state === 'reveal' && beat !== 'all' ? s.result : null}
              closing={beat}
              players={answerable(s.roster, q.opens_at)}
              answered={s.answered}
              opensAt={opensAt}
              closesAt={closesAt}
              pictures={pics}
              countdown={s.state === 'countdown'}
            />
          ) : null}
          <div className="lvh-fx" ref={fxRef} aria-hidden="true" />
        </div>
      ) : null}
      {atEnd ? (
        <Podium
          state={s}
          top={top}
          drawn={drawn}
          more={crowd.more + Math.max(0, joined.length - visible.length)}
          width={width}
          busy={game.busy}
          onReview={() => setSheet('review')}
          onAgain={onAgain}
          onFinish={next}
          testHref={testHref(info)}
        />
      ) : null}
      {closed ? <ClosedScreen testHref={testHref(info)} onAgain={onAgain} /> : null}
      <Crowd view={view} rows={closed ? NO_ROWS : visible} places={crowd.places} store={store} onPick={pickId} first={top[0]?.player_id ?? null} />
      <FxDefs defsRef={defsRef} />
      {banner ? <Banner key={banner.id} banner={banner} /> : null}
      {sheet === 'players' ? <PlayersSheet roster={s.roster} onKick={pickKick} onClose={closeSheet} /> : null}
      {sheet === 'review' ? <ReviewSheet log={log} roster={s.roster} asked={s.qi + 1} onClose={closeSheet} /> : null}
      {sheet === 'end' ? <EndConfirm onYes={() => void doEnd()} onNo={closeSheet} busy={acting} /> : null}
      {kickRow ? <KickConfirm row={kickRow} onYes={() => void doKick()} onNo={() => setKickRow(null)} busy={acting} /> : null}
    </Stage>
  );
}
