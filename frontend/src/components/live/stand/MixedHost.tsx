/**
 * The projector of a battle with movement rounds (docs/live/MODE_MIXED.md §8): the battle's own screen (HostScreen) for
 * the lobby, the button questions, the five best and the podium; during each movement round the 3D arena of «Встань на
 * ответ» on the same stage, with the battle's HP bar over it.
 *
 * - The room's socket is opened in the lobby and kept for the whole game; after every live_next, live_kick and live_end
 *   the screen sends `sync` (useHostGame's onMoved through `syncRef`), a kick goes to the room too.
 * - The 3D kit is loaded once, in the lobby, and warmed up; between movement rounds its loop is stopped (no frames, no
 *   GPU work) and its canvas waits under the stage's light veil. A movement round fades the veil out over a picture
 *   already drawn: no empty canvas, no models loaded again.
 * - The arena is on while `arenaOn` says so: the room's state when it knows the question (it hears the teacher's
 *   click first), else the database's `question.stand`.
 * - The board: the question and its options with live counts from the snapshot flags (`answered` stays 0 in a
 *   movement round), the timer from the room's times, how many play and how many are frozen. Its reveal: the stomp and
 *   the falls (the scene), then the hits on the boss one by one with the HP after each, one thud, the heal, the phase or
 *   the fall, «Попали N из M» and the fastest; ice breaks on the right zone at the blow and forms on the fallen when the
 *   floor brings them back. A round the room never wrote says «Мини-игра не засчитана», with no stomp.
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type RefObject } from 'react';
import { resKeys, type StandResult, type StandState } from '../../../lib/live/move';
import type { ShownPictures } from '../../../lib/live/pictures';
import { rightKeys, type BossKind, type HostState } from '../../../lib/live/types';
import { BANNER, BATTLE, MIXED, nb } from '../host/copy';
import { HostScreen, type HostScreenProps } from '../host/HostScreen';
import { readHostToken } from '../host/hostSession';
import { STAGE_H } from '../host/layout';
import { hostSound, type HostSound } from '../host/sound';
import { useStageWidth } from '../host/Stage';
import { BigPicture, StemFigure } from './figure';
import { FpsReadout, fpsWanted } from './FpsReadout';
import { ROUND_HITS_SPREAD_MS, arenaOn, hpBefore, revealPlan, strongest } from './mixed';
import { STALE_MS } from './plan';
import { useStandRoom } from './room';
import { countOf, Counted, RightAnswer, RoundHint, RoundOptions } from './RoundBoard';
import { roundOf } from './rounds/registry';
import type { StandScene } from './scene';
import { useStageScene } from './useStageScene';
import { BATTLE_3D, STAND } from './copy';
import '../host/host.css';
import './stand.css';

/** Stage units: the board starts under the HP bar; the 3D floor is framed from ARENA_TOP to the bottom. */
const BOARD_TOP = 132;
const ARENA_TOP = 300;
/** The free part of the screen around the battle's boards (BattleHost too). */
export const BATTLE_MARGINS = { top: ARENA_TOP / STAGE_H, bottom: 0.012 };

export interface MixedHostProps extends Omit<HostScreenProps, 'mixed'> {
  /** The room's sync after each of the teacher's moves goes through this (set by the page). */
  syncRef?: { current: (() => void) | null };
}

export interface Chip {
  key: string;
  name: string;
  dmg: number;
}

export interface RevealView {
  qi: number;
  /** The boss's HP as the reveal shows it now (null: the database's). */
  hp: number | null;
  max: number | null;
  /** The hits so far (the last five), then the three who hit hardest. */
  chips: Chip[];
  strike: boolean;
  banner: { id: number; title: string; sub: string; stay: boolean } | null;
}

export const NO_REVEAL: RevealView = { qi: -1, hp: null, max: null, chips: [], strike: false, banner: null };

/**
 * A movement round's reveal on the projector, from its blow (`told`, useBlow.ts): plays once per round, fresh (the
 * room's result just came) or as it is (seen late: a reload, a reconnect).
 */
export function useMixedReveal(rs: StandState | null, told: boolean, scene: RefObject<StandScene | null>, sound: HostSound, nameOf: (id: number) => string, serverNow: () => number | null): RevealView {
  const [view, setView] = useState<RevealView>(NO_REVEAL);
  const came = useRef({ qi: -1, late: false });
  const played = useRef(-1);
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const banners = useRef(0);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const res = rs && rs.round === 'stand' && rs.phase === 'reveal' ? rs.res : null;
  // the result is here, its blow may not be: the bar stays at the HP the round began with (the database has the new one)
  useEffect(() => {
    if (!res || came.current.qi === res.qi) return;
    const now = serverNow();
    came.current = { qi: res.qi, late: res.void === true || (now !== null && now - res.at > STALE_MS) };
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setView({ qi: res.qi, hp: hpBefore(res) ?? res.hp ?? null, max: res.hp_max ?? null, chips: [], strike: false, banner: null });
  }, [res, serverNow]);
  const { hitsAfterMs } = roundOf(rs);
  useEffect(() => {
    if (!res || !told || played.current === res.qi) return;
    played.current = res.qi;
    const at = (ms: number, fn: () => void) => timers.current.push(setTimeout(fn, ms));
    const plan = revealPlan(res, { after: hitsAfterMs, spread: ROUND_HITS_SPREAD_MS });
    const max = res.hp_max ?? null;
    const top = (r: StandResult) => strongest(r).map((h) => ({ key: `top-${h.id}`, name: nameOf(h.id), dmg: h.dmg }));
    const banner = (b: { title: string; sub: string }, stay = false) => ({ id: ++banners.current, ...b, stay });
    const news = (): RevealView['banner'] => {
      if (res.defeated) return banner(BANNER.defeated, true);
      if (res.phase_changed === 1) return banner(BANNER.phase1);
      if (res.phase_changed === 2) return banner(BANNER.phase2);
      if ((res.healed ?? 0) > 0) return banner(BANNER.heal(res.healed ?? 0));
      return null;
    };
    if (came.current.late) {
      // nothing to play (a round that did not count), or seen late: drawn as it is
      setView({ qi: res.qi, hp: res.hp ?? null, max, chips: res.void ? [] : top(res), strike: !res.void, banner: res.void ? banner(MIXED.void, true) : null });
      return;
    }
    plan.hits.forEach((h, i) =>
      at(h.at, () => {
        setView((v) => ({ ...v, hp: h.hp, chips: [...v.chips, { key: `${h.id}-${i}`, name: nameOf(h.id), dmg: h.dmg }].slice(-5) }));
        sound.land(i);
        scene.current?.shake(0.12);
      }),
    );
    if (plan.blow !== null) {
      at(plan.blow, () => {
        sound.hit();
        scene.current?.shake(0.55);
        const drawn = scene.current?.bossBlow(res.defeated === true);
        if (!res.defeated && !drawn) at(1100, () => scene.current?.bossPhase('idle'));
      });
    }
    if (plan.news !== null) {
      at(plan.news, () => {
        setView((v) => ({ ...v, hp: res.hp ?? v.hp, banner: news() }));
        if (res.defeated) sound.fanfare();
        else if (res.phase_changed === 1 || res.phase_changed === 2) sound.growl();
        else if ((res.healed ?? 0) > 0) sound.heal();
      });
    }
    at(plan.end, () => setView((v) => ({ ...v, hp: res.hp ?? v.hp, chips: top(res), strike: true })));
  }, [res, told, hitsAfterMs, nameOf, scene, sound]);
  return view;
}

/** The battle's HP bar (the same look as HostScreen's), its numbers from the reveal or the database. */
export const ArenaHp = memo(function ArenaHp({ hp, max, width }: { hp: number; max: number; width: number }) {
  const k = max > 0 ? Math.max(0, Math.min(1, hp / max)) : 1;
  const w = 560;
  return (
    <div className="lvh-hp lvmx-hp" style={{ left: width / 2 - w / 2, top: 90, width: w, height: 30 }}>
      <b className="lvh-hp-name">{BATTLE.boss}</b>
      <span className="lvh-hp-num">{BATTLE.hp(hp, max)}</span>
      <div className="lvh-hp-bar" role="meter" aria-label={BATTLE.boss} aria-valuemin={0} aria-valuemax={max} aria-valuenow={hp} aria-valuetext={BATTLE.hp(hp, max)}>
        <i className="lvh-hp-lag" style={{ transform: `scaleX(${k})` }} />
        <i className="lvh-hp-cur" style={{ transform: `scaleX(${k})` }} />
      </div>
    </div>
  );
});

interface BoardProps {
  s: HostState;
  rs: StandState | null;
  /** The room's result may be shown (useBlow.ts); until then the board keeps the question. */
  told: boolean;
  /** The database question's pictures (BattleHost): shown while that question is the round's. */
  pics?: ShownPictures;
  reveal: RevealView;
  nameOf: (id: number) => string;
  timerRef: RefObject<HTMLDivElement>;
  countRefs: RefObject<Array<HTMLElement | null>>;
  frozenRef: RefObject<HTMLElement>;
  frozenPillRef: RefObject<HTMLElement>;
  belowRef?: MutableRefObject<number>;
  loading: boolean;
  failed: boolean;
  lost: boolean;
}

/** The movement round over the arena, in the stage's units (HostScreen's stage, its bar above). */
export function MixedBoard({ s, rs, told, pics, reveal, nameOf, timerRef, countRefs, frozenRef, frozenPillRef, belowRef, loading, failed, lost }: BoardProps) {
  const width = useStageWidth();
  const [big, setBig] = useState(false);
  // the room's picture of this question when it has one, else the database's
  const own = rs && rs.round === 'stand' && rs.qi >= s.qi ? rs : null;
  const real = own?.phase ?? s.state;
  // the round's result waits for its blow: until then the question stands, with 0 on the clock
  const phase = own?.phase === 'reveal' && !told ? 'open' : real;
  const qi = own ? own.qi : s.qi;
  const q = own?.q ?? (s.question ? { text: s.question.text, options: s.question.options } : null);
  const res = phase === 'reveal' ? (own?.res ?? null) : null;
  const right = res ? resKeys(res) : phase === 'reveal' && s.result && s.result.qi === qi ? rightKeys(s.result) : [];
  const keys = right.length > 0 ? right : null;
  // several right zones: the database's question says how many (the room's q too)
  const multi = own?.q?.multi ?? (s.question && s.question.qi === qi ? s.question.multi : undefined);
  // a number played as ranges (20261102090200_live_ranges.sql): the hint, and the true value at the reveal
  const ranges = !!(own?.q?.ranges ?? (s.question && s.question.qi === qi ? s.question.ranges : false));
  const dbNum = phase === 'reveal' && s.result && s.result.qi === qi && s.result.ranges ? { forms: s.result.forms ?? [], tolerance: s.result.tolerance ?? null, unit: s.result.unit ?? null } : null;
  const num = res?.num ?? dbNum;
  const shown = reveal.qi === qi && reveal.hp !== null;
  // the database may have the round's result a moment before the room says it: the bar does not run ahead
  const standing = useRef(s.boss.hp);
  if (!own || own.phase === 'reveal' || s.state !== 'reveal') standing.current = s.boss.hp;
  const hp = shown ? reveal.hp! : standing.current;
  const max = shown && reveal.max ? reveal.max : s.boss.hp_max;
  const hits = phase === 'reveal' && reveal.qi === qi && (reveal.chips.length > 0 || reveal.strike);
  const counts = res?.counts ?? (phase === 'reveal' && s.result && s.result.qi === qi ? s.result.counts : null);
  const { id: kind, words } = roundOf(own);
  const fastest = !s.calm && res?.fastest && res.fastest.id !== null ? { name: nameOf(res.fastest.id), dmg: res.fastest.pts } : null;
  const stood = res ? { n: countOf(kind, res), of: res.of } : phase === 'reveal' && s.result && s.result.qi === qi ? { n: s.result.right, of: s.players } : null;
  const banner = reveal.qi === qi ? reveal.banner : null;
  useEffect(() => setBig(false), [qi, phase]);
  // the pictures are the database question's: only while it is this round's
  const ownPics = pics && s.question && s.qi === qi ? pics : null;
  const stem = ownPics?.stem;
  return (
    <div className="lvmx" data-phase={real} data-blown={phase === 'reveal' ? '' : undefined}>
      {max > 0 ? <ArenaHp hp={hp} max={max} width={width} /> : null}
      <div className="lvst-head lvmx-head" style={{ width: Math.min(1100, width - 700), top: BOARD_TOP, ['--lvmv-w' as string]: `${width - 500}px` }}>
        <section className="lvst-board lvbt-board" aria-live="polite" data-pic={q && stem !== undefined ? '' : undefined}>
          {q && stem !== undefined ? <StemFigure stem={stem} big={big} onToggle={() => setBig((v) => !v)} /> : null}
          {q && keys ? (
            <RightAnswer key={`r${qi}`} text={q.text} options={q.options} keys={keys} num={num} />
          ) : q ? (
            <div className="lvst-q lvbt-q" key={`q${qi}`}>
              <span className="lvst-hint">{BATTLE_3D.mini(words.board)}</span>
              <RoundHint ranges={ranges} multi={multi} />
              {s.calm ? <span className="lvbt-calm">{BATTLE_3D.calm}</span> : null}
              <h1 className="lvst-q-text" data-long={q.text.length > 70 ? '' : undefined}>
                {q.text}
              </h1>
            </div>
          ) : null}
        </section>
        {hits ? (
          <ol className="lvmx-hits" data-under={banner ? '' : undefined} key={`h${qi}-${reveal.strike ? 'top' : 'run'}`} aria-label={reveal.strike ? MIXED.strikeLabel : undefined}>
            {reveal.chips.map((c) => (
              <li key={c.key}>
                <span className="lvmx-hit-name">{c.name}</span>
                <b>−{nb(c.dmg)}</b>
              </li>
            ))}
          </ol>
        ) : q ? (
          <RoundOptions key={`o${qi}`} options={q.options} keys={keys} counts={counts} pics={ownPics?.options} countRefs={countRefs} belowRef={belowRef} />
        ) : null}
      </div>

      {phase === 'reveal' && stood ? (
        <div className="lvst-result lvmx-result" key={`res${qi}`}>
          <Counted words={words} n={stood.n} of={stood.of} />
          {fastest && fastest.name ? <div className="lvst-fastest">{MIXED.fastest(fastest.name, fastest.dmg)}</div> : null}
        </div>
      ) : null}

      <div className="lvst-side lvmx-side">
        {phase === 'countdown' || phase === 'open' ? (
          <div className="lvst-timer" ref={timerRef} role="timer">
            <b />
          </div>
        ) : null}
        <div className="lvst-pills">
          <span className="lvst-pill">
            <i className="lvst-dot" />
            {MIXED.playing} <b>{nb(s.players)}</b>
          </span>
          <span className="lvst-pill" ref={frozenPillRef} hidden>
            <i className="lvst-dot lvst-dot--ice" />
            {MIXED.frozen} <b ref={frozenRef}>0</b>
          </span>
        </div>
      </div>

      {q && (big || phase === 'countdown') && typeof stem === 'string' ? <BigPicture src={stem} onClose={() => setBig(false)} /> : null}
      {banner ? (
        <div key={banner.id} className={`lvh-banner${banner.stay ? ' lvh-banner--stay' : ''}`} role="status">
          {banner.title}
          {banner.sub ? <small>{banner.sub}</small> : null}
        </div>
      ) : null}
      {failed ? <div className="lvst-fail">{STAND.noWebgl}</div> : loading ? <div className="lvmx-note">{MIXED.loading}</div> : lost ? <div className="lvmx-note lvmx-note--warn">{MIXED.lost}</div> : null}
    </div>
  );
}

export default function MixedHost({ syncRef, ...props }: MixedHostProps) {
  const { gameId, game, state: s } = props;
  const token = useMemo(() => readHostToken(gameId), [gameId]);
  const { room, view } = useStandRoom(gameId, token);
  useEffect(() => {
    if (!syncRef) return undefined;
    syncRef.current = () => room?.sync();
    return () => {
      syncRef.current = null;
    };
  }, [room, syncRef]);
  const rs = view?.state ?? null;
  const on = arenaOn(s, rs);
  const bossKind: BossKind = s.settings.boss ?? s.boss.kind ?? 'clock';

  // The room saw the phase change before this screen's poll: read the database's state now (the «Дальше» needs it).
  const { refresh } = game;
  useEffect(() => {
    if (rs && rs.round === 'stand' && rs.qi === s.qi && rs.phase !== s.state && (rs.phase === 'reveal' || rs.phase === 'open')) refresh();
  }, [rs?.phase, rs?.qi, s.state, refresh]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── the 3D arena: loaded in the lobby, drawn only during movement rounds ──
  const sound = useMemo(() => hostSound(), []);
  const { canvasRef, sceneRef, timerRef, countRefs, frozenRef, frozenPillRef, belowRef, ready, failed, plain, told } = useStageScene({ room, bossKind, sound, rs, roster: s.roster, battle: true, margins: BATTLE_MARGINS, prepare: (scene) => { if (!on) scene.pause(); } });
  useEffect(() => {
    if (on) sceneRef.current?.resume();
    else sceneRef.current?.pause();
  }, [on, ready, sceneRef]);

  const nameOf = useCallback((id: number) => room?.client.roster.get(id)?.[3] ?? '', [room]);
  const serverNow = useCallback(() => room?.client.serverNow() ?? null, [room]);
  const reveal = useMixedReveal(rs, told, sceneRef, sound, nameOf, serverNow);
  const lost = !!view && view.status !== 'open' && view.status !== 'closed' && !!view.welcome;
  const showFps = useMemo(() => fpsWanted(), []);

  const backdrop = (
    <div className="lvmx-backdrop" data-on={on ? '' : undefined} aria-hidden="true">
      <canvas ref={canvasRef} className="lvst-canvas" data-plain={plain ? '' : undefined} />
      {showFps && on ? <FpsReadout quality={() => sceneRef.current?.stats()?.quality ?? null} /> : null}
    </div>
  );
  const board = on ? (
    <MixedBoard
      s={s}
      rs={rs}
      told={told}
      reveal={reveal}
      nameOf={nameOf}
      timerRef={timerRef}
      countRefs={countRefs}
      frozenRef={frozenRef}
      frozenPillRef={frozenPillRef}
      belowRef={belowRef}
      loading={!ready && !failed}
      failed={failed}
      lost={lost || (!view?.welcome && ready)}
    />
  ) : null;
  const onKick = useCallback((pid: string) => room?.kick(pid), [room]);
  return <HostScreen {...props} mixed={{ backdrop, board, onKick }} />;
}
