/**
 * The phone during a movement round (docs/live/MODE_STAND.md §8, §9), from the lobby to the leaderboard: the question
 * and its options with the projector's letters and floor colours, the big timer, one line that says where the player's
 * answer is, a small map of the arena, the floating stick, and in a round that asks for it one round button.
 *
 * During a question (countdown, open, reveal) the round itself is drawn behind it all: the projector's game in 3D
 * (scene3d.ts, the camera on the own character; a weak phone draws it lighter), or the flat view on a phone without
 * WebGL (sprites.ts). The question card on top, the stick bottom left, the rest bottom right; the picture fills the
 * band between them (setBand). On a phone on its side the card stands beside the game. Elsewhere, or while nothing
 * draws yet, the 2D screen with the bigger map.
 *
 * What a round is called and what it says comes from the registry (rounds/words.ts), what it is played with from its
 * `control`. The own result waits until the picture has shown it reach the own character (`told`): until then the
 * question stays with 0 on its clock.
 *
 * In a battle's movement round (docs/live/MODE_MIXED.md §8, `mixed`) the same screen with the battle's words: the
 * own result as a hit, a thaw or a freeze, the battle's ice instead of ghosts, no «Вы снова в игре».
 *
 * Smoothness (owner, 21.10: no lag on the phone): React renders only when the room's phase, the question or the
 * player's numbers change (about seven times a question). Everything that moves runs in one requestAnimationFrame loop
 * through refs: the map's dots (the own one predicted, the others 150 ms behind), the stick, the button, the line, the
 * option under the character and the seconds. The loop writes a text node or a data attribute only when its value
 * changes.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Pose } from '../../../../lib/live/move/interp';
import { zoneIndexAt } from '../../../../lib/live/move/sim';
import type { ShownPicture, ShownPictures } from '../../../../lib/live/pictures';
import { shownPlace } from '../../../../lib/live/rules';
import { F_CAUGHT, F_FROZEN, ZONE_SHIFT, resKeys, type StandState } from '../../../../lib/live/move/protocol';
import { clothesHex } from '../../../../lib/live/three/look';
import type { Look } from '../../../../lib/live/types';
import { questionSize } from '../../player/options';
import type { HapticKind } from '../../player/platform';
import { numberAnswer } from '../../../../lib/live/numbers';
import { pinText } from '../../player/copy';
import { MULTI_ZONES, RANGES } from '../copy';
import type { MixedOutcome } from '../mixed';
import { roundOf } from '../rounds/registry';
import type { RoundId } from '../rounds/types';
import { RoundButton, type ButtonFrame } from './button';
import { Board, CardOptions, MIXED_TONE, OptionPic, Options, OutcomeCard } from './cards';
import { ArenaMap, mapHeight } from './map';
import type { Backdrop, FrameInput } from './sprites';
import type { StandSession, StandView } from './session';
import { FloatingStick } from './stick';
import { Thumb } from './Thumb';
import { LETTERS, ZONE_COLOURS, lastFor, outcomeOf, placeLine, playersLine, points, secondsLeft, streakLine, type Outcome } from './words';

/** The resting stick over a picture: its middle this far from the field's left and lower edges, and its half, px. */
const REST = { x: 92, y: 92, half: 56 };
/** The map is drawn this often, seconds: dots walk well enough so. At every frame only where it is what one steers by. */
const MAP_REST_S = 1 / 20;

export interface StandPlayProps {
  session: StandSession;
  view: StandView;
  /** The database's phase until the room has spoken (the lobby before the host's screen opens the room). */
  fallbackPhase: StandState['phase'];
  look: Look;
  name: string;
  pin: string;
  players: number;
  canEdit: boolean;
  onEdit: () => void;
  haptic: (kind: HapticKind) => void;
  /** The arena behind a question: the 3D scene, or the flat view on a phone without WebGL (null: the 2D screen only). */
  scene?: Backdrop | null;
  /** The result may be told (arena.ts); always so without a picture to wait for. */
  told?: boolean;
  /**
   * A battle's movement round: the player is frozen in the battle now (the ice), and the own result in the battle's
   * words once the round closed (null before).
   */
  mixed?: { frozen: boolean; outcome: MixedOutcome | null } | null;
  /** The clock of the state's times (`opens`, `closes`); the room's by default. */
  clock?: () => number | null;
  /** The question's pictures (the database question's, while it is the round's); none by default. */
  pictures?: ShownPictures | null;
}

/** Where the letters of the unseen answers stand, px from the field's edges. */
function put(el: HTMLElement | null, top: number, left: number, right: number): void {
  if (el) Object.assign(el.style, { top: `${top}px`, left: `${left}px`, right: `${right}px` });
}

const NO_PICS: ReadonlyArray<ShownPicture | undefined> = [];

export function StandPlay({ session, view, fallbackPhase, look, name, pin, players, canEdit, onEdit, haptic, scene = null, told = true, mixed = null, clock, pictures = null }: StandPlayProps) {
  const st = view.state;
  const phase = st?.phase ?? fallbackPhase;
  const kind = roundOf(st);
  const { words, world, control } = kind;
  // between two questions the class is still in the place of the last round, which only its picture can show
  const place = world !== 'arena' ? world : (session.client.world ?? 'arena');
  const played = phase === 'countdown' || phase === 'open' || phase === 'reveal';
  /** The result is on the screen; before that the question is, in the reveal's first moment too. */
  const closed = phase === 'reveal' && told;
  const asking = played && !closed;
  const use3d = !!scene && played;
  const q = st && played ? st.q : null;
  const options = q?.options ?? [];
  const stem = q ? pictures?.stem : undefined;
  const optionPics = (q && pictures?.options) || NO_PICS;
  const [zoom, setZoom] = useState(false);
  useEffect(() => setZoom(false), [st?.qi, phase]);
  const res = closed ? (st?.res ?? null) : null;
  const last = closed ? lastFor(st, view.me) : null;
  const you = view.you;
  // a ghost from the blow on, not from the room's word a second before it
  const ghostSeen = useRef(false);
  if (phase !== 'reveal' || told) ghostSeen.current = view.me?.ghost ?? false;
  const ghost = ghostSeen.current;

  // Refs the loop writes to.
  const playRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const baseRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const timerRef = useRef<HTMLSpanElement>(null);
  const clockRef = useRef<HTMLDivElement>(null);
  const rows = useRef<Array<HTMLLIElement | null>>([]);
  const sideRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const letterRef = useRef<HTMLElement>(null);
  /** The letters of the answers outside the picture: the ones to the left of it, then the same to the right. */
  const edgesRef = useRef<HTMLDivElement>(null);
  const placeRef = useRef<(() => void) | null>(null);
  /** Where the stick rests over a picture, from the field's left edge. */
  const restRef = useRef(REST.x);
  const modeRef = useRef(use3d);
  modeRef.current = use3d;

  /** The kinds whose first touch has been made: until then the line says how the round is played. */
  const learnt = useRef(new Set<RoundId>());
  const [stick] = useState(
    () =>
      new FloatingStick({
        onMove: (x, y) => session.stick(x, y),
        onPress: () => {
          if (live.current.control === 'stick') learnt.current.add(live.current.kind);
        },
      }),
  );
  const [button] = useState(
    () =>
      new RoundButton((option) => {
        session.press(option + 1);
        live.current.scene?.press?.(option);
        live.current.haptic('select');
        learnt.current.add(live.current.kind);
      }),
  );
  // A laptop (a mouse and a keyboard) is told about the keys; a phone, about the finger.
  const [keyed] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(hover: hover) and (pointer: fine)').matches);
  const [arena, setArena] = useState<ArenaMap | null>(null);

  // What the loop needs from the last render (read each frame, never a reason to restart it).
  const roomClock = useMemo(() => () => session.client.serverNow(), [session]);
  const now = {
    phase, asking, kind: kind.id, words, first: keyed ? words.keys : words.first, world, place, control, options: options.length, opens: st?.opens ?? null, closes: st?.closes ?? null, timeS: view.hello?.time_s ?? 15,
    myColour: clothesHex(look.colour), haptic, ghost, scene: use3d ? scene : null, clock: clock ?? roomClock,
  };
  const live = useRef(now);
  live.current = now;

  // The floor picture follows the question and the stomp.
  useEffect(() => {
    if (!arena) return;
    arena.setFloor({ options: options.length || 4, keep: res && st?.floor === 'down' ? resKeys(res) : null });
  }, [arena, options.length, res, st?.floor]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const box = boxRef.current;
    const field = fieldRef.current;
    const base = baseRef.current;
    const knob = knobRef.current;
    if (!canvas || !box || !field || !base || !knob) return undefined;
    const map = new ArenaMap(canvas);
    setArena(map);
    const detach = stick.attach(field, base, knob);
    // The arrows and W A S D drive the same stick (A11Y-3): the round can be played without a finger or a mouse.
    const detachKeys = stick.attachKeys(window);
    // Sizes come from the observer (after layout), never read in the loop. The map takes the box's width and as much
    // of its height as the arena's shape allows; the stick rests under it.
    let mapBottom = 0;
    let fieldH = 0;
    const place = () => {
      // 3D: the stick rests bottom left, the small map takes the right. 2D: under the map, in the middle.
      const flat = !modeRef.current;
      stick.rest(flat ? field.clientWidth / 2 : restRef.current, Math.max(70, flat ? Math.min(fieldH - 76, mapBottom + 92) : fieldH - REST.y));
    };
    placeRef.current = () => {
      fieldH = field.clientHeight;
      mapBottom = box.offsetTop + canvas.clientHeight;
      place();
    };
    const ro = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver((entries) => {
          for (const e of entries) {
            if (e.target === box) {
              const w = e.contentRect.width;
              const h = Math.round(mapHeight(w, e.contentRect.height));
              canvas.style.height = `${h}px`;
              map.resize(w, h, window.devicePixelRatio || 1);
              mapBottom = box.offsetTop + h;
            } else if (e.target === field) fieldH = e.contentRect.height;
          }
          place();
        })
      : null;
    ro?.observe(box);
    ro?.observe(field);
    return () => {
      ro?.disconnect();
      detach();
      detachKeys();
      placeRef.current = null;
    };
  }, [stick]);

  // iOS Safari zooms on a pinch even with touch-action: none; a long press opens Android's menu over the game.
  useEffect(() => {
    const root = playRef.current;
    if (!root) return undefined;
    const no = (e: Event) => e.preventDefault();
    root.addEventListener('gesturestart', no);
    root.addEventListener('contextmenu', no);
    return () => {
      root.removeEventListener('gesturestart', no);
      root.removeEventListener('contextmenu', no);
    };
  }, []);

  useEffect(() => {
    const el = buttonRef.current;
    const letter = letterRef.current;
    return el && letter ? button.attach(el, letter) : undefined;
  }, [button, control, asking]);

  // The stick's resting place moves with the screen's mode (one layout read per switch).
  useLayoutEffect(() => {
    placeRef.current?.();
  }, [use3d]);

  // The picture behind a question fills the band between the card on top and the controls below: told after each render
  // (about seven a question) and when a size changes, never per frame.
  const bandRef = useRef<{ ro: ResizeObserver | null; seen: Element | null; measure: () => void }>({ ro: null, seen: null, measure: () => undefined });
  useLayoutEffect(() => {
    const root = playRef.current;
    const field = fieldRef.current;
    const side = sideRef.current;
    const above = field?.previousElementSibling ?? null;
    const b = bandRef.current;
    if (!use3d || !scene || !root || !field || !side || !above) {
      b.measure = () => undefined;
      return;
    }
    b.measure = () => {
      const card = above.getBoundingClientRect();
      const all = root.getBoundingClientRect();
      const floor = field.getBoundingClientRect();
      // a phone on its side: the card and the controls stand beside the game, not over and under it
      const beside = card.right < (all.left + all.right) / 2;
      // …and a long question reaches down to where the stick rests: it rests beside the card then
      const rest = REST.x + (beside && card.bottom > floor.bottom - REST.y - REST.half ? card.right - floor.left : 0);
      if (rest !== restRef.current) {
        restRef.current = rest;
        placeRef.current?.();
      }
      if (beside) {
        const line = statusRef.current?.getBoundingClientRect();
        const small = (buttonRef.current ?? boxRef.current)?.getBoundingClientRect();
        const right = small && small.width > 0 ? small.left : floor.right;
        scene.setBand(line?.bottom ?? floor.top, floor.bottom, card.right, right);
        put(edgesRef.current, (line?.bottom ?? floor.top) - floor.top + 8, card.right - floor.left + 8, floor.right - right + 8);
      } else {
        put(edgesRef.current, 10, -4, -4);
        scene.setBand(card.bottom, Math.min(side.getBoundingClientRect().top, floor.bottom - REST.y - REST.half));
      }
    };
    b.measure();
    if (b.seen !== above || !b.ro) {
      b.ro?.disconnect();
      b.ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => bandRef.current.measure()) : null;
      for (const el of [root, above, side]) b.ro?.observe(el);
      b.seen = above;
    }
  });
  useEffect(() => () => bandRef.current.ro?.disconnect(), []);

  // The loop: positions, the stick, the button, the line, the seconds. Nothing here makes React render.
  useEffect(() => {
    if (!arena) return undefined;
    const { client } = session;
    const poses = new Map<number, Pose>();
    const input: FrameInput = { t: null, map: null, me: null, poses, roster: client.roster };
    const thumb: ButtonFrame = { x: null, options: 0, t: null, length: 0, held: false };
    let seen: typeof live.current | null = null;
    let zoneShown = -2;
    let keyShown = -1;
    let secShown = -1;
    let alarmOn = false;
    let caughtShown = false;
    let sinceMap = 0;
    let edgesShown = '';
    /** Points to the answers the picture does not show, while they can still be reached. */
    const point = (L: typeof live.current) => {
      const el = edgesRef.current;
      if (!el) return;
      let sides = '';
      if (L.asking && L.phase !== 'reveal') for (let i = 0; i < L.options; i++) sides += L.scene?.offside?.(i) ?? 0;
      if (sides === edgesShown) return;
      edgesShown = sides;
      for (const b of el.querySelectorAll<HTMLElement>('b')) {
        const i = Number(b.dataset.option);
        b.hidden = i >= L.options || sides === '' || (L.scene?.offside?.(i) ?? 0) !== Number(b.dataset.side);
      }
    };
    const step = (dt: number) => {
      const L = live.current;
      const { map } = client;
      input.t = client.frameInto(poses);
      input.map = map;
      input.roster = client.roster;
      const me = client.me();
      input.me = me;
      if (me) poses.set(me.id, me);
      // Where the player's answer is: the zone under the own character (its predicted place), or the room's word where
      // the floor has none (the yard: the wagon it hit).
      let zone = me && map ? zoneIndexAt(map, me.x, me.y) - 1 : -1;
      if (me && zone < 0 && L.world !== 'arena') zone = (me.flags >> ZONE_SHIFT) - 1;
      if (zone >= L.options) zone = -1;
      const holding = L.asking && (L.phase === 'reveal' || client.holding());
      // The track takes who erred out of the pen with the result, before the blow is seen: the answer stays on until then.
      if (holding && zone < 0 && zoneShown >= 0) zone = zoneShown;
      const held = !!me && (me.flags & F_FROZEN) !== 0;
      // caught by «Дедлайн», hit by a bar, under the snow: held a moment
      const caught = L.asking && !!me && (me.flags & F_CAUGHT) !== 0;
      if (caught !== caughtShown) {
        caughtShown = caught;
        if (caught) L.haptic('hit');
      }
      // One number for everything the line and the rows show: they are written only when it changes, or after a render.
      const learning = L.asking && zone < 0 && !learnt.current.has(L.kind);
      const key = (me || client.status === 'open' ? 1 : 0) + (me ? 4096 : 0) + (holding ? 2 : 0) + (held ? 4 : 0) + (caught ? 8 : 0) + (learning ? 16 : 0) + 32 * (zone + 1);
      if (key !== keyShown || L !== seen) {
        keyShown = key;
        seen = L;
        const onAnswer = L.asking && zone >= 0;
        if (onAnswer && !holding && L.control === 'stick' && zone !== zoneShown && zoneShown !== -2) L.haptic('select');
        zoneShown = zone;
        const down = caught && held && L.words.down !== '';
        const status = statusRef.current;
        if (status) {
          let text: string;
          // a new socket has no character for a moment: the line stays
          if (!me) text = client.status === 'open' ? (status.textContent ?? '') : 'Подключаемся';
          else if (holding) text = 'Время вышло';
          else if (down) text = L.words.down;
          else if (learning) text = L.first;
          else if (L.asking) text = L.words.here(zone < 0 ? null : zone, LETTERS);
          else if (L.phase === 'reveal') text = L.ghost && L.world === 'arena' ? 'Вы призрак. Можно бегать' : 'Ждём следующий вопрос';
          else text = L.place === 'arena' ? 'Можно бегать' : 'Ждём следующий вопрос';
          if (status.textContent !== text) status.textContent = text;
          status.dataset.zone = onAnswer && !down ? String(zone) : '';
        }
        for (let i = 0; i < rows.current.length; i++) {
          const row = rows.current[i];
          if (!row) continue;
          const here = L.asking && i === zone ? 'true' : '';
          if ((row.dataset.here ?? '') !== here) row.dataset.here = here;
        }
        stick.setEnabled(!holding);
        if (baseRef.current && knobRef.current) baseRef.current.dataset.held = knobRef.current.dataset.held = held ? 'true' : '';
      }
      // The big timer from the room's clock: the full time until the question opens, then down to zero.
      if (L.asking) {
        const sec = secondsLeft(L.closes, L.clock(), L.timeS);
        if (sec !== secShown) {
          if (secShown !== -1 && L.phase === 'open' && sec >= 1 && sec <= 3) L.haptic('tick');
          secShown = sec;
          if (timerRef.current) timerRef.current.textContent = String(sec);
          const alarm = L.phase === 'open' && sec <= 3 && sec > 0;
          if (alarm !== alarmOn) {
            alarmOn = alarm;
            if (clockRef.current) clockRef.current.dataset.alarm = alarm ? 'true' : '';
          }
        }
      } else if (secShown !== -1) {
        secShown = -1;
        alarmOn = false;
      }
      stick.paint();
      point(L);
      if (L.control === 'throw') {
        thumb.x = me ? me.x : null;
        thumb.options = L.options;
        thumb.t = L.asking && L.phase !== 'reveal' && input.t !== null && L.opens !== null ? input.t - L.opens : null;
        thumb.length = L.opens !== null && L.closes !== null ? L.closes - L.opens : 0;
        thumb.held = held;
        button.paint(thumb);
      }
      sinceMap += dt;
      if (L.place !== 'arena' || ((L.scene || !stick.active) && sinceMap < MAP_REST_S)) return;
      sinceMap = 0;
      arena.setMap(map);
      arena.draw(poses, me, client.roster, L.myColour);
    };
    // One loop for the whole screen: the picture's own frame when it draws, else ours.
    if (use3d && scene) {
      scene.start((dt) => {
        step(dt);
        scene.frame(dt, input);
      });
      return () => scene.stop();
    }
    let frame = 0;
    let before = performance.now();
    const tick = (at: number) => {
      frame = requestAnimationFrame(tick);
      step(Math.max(0, at - before) / 1000);
      before = at;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [arena, session, stick, button, use3d, scene]);

  // Haptics of the result, once per question.
  const felt = useRef(-1);
  useEffect(() => {
    if (!last || felt.current === last.qi) return;
    felt.current = last.qi;
    haptic(last.late ? 'select' : last.ok ? 'success' : 'error');
  }, [last, haptic]);

  // a movement round brings everyone back with the floor (a miss is not a revival): no «Вы снова в игре» there
  const back = !mixed && res && st?.floor === 'up' && you !== null && res.back.includes(you);
  const standOutcome = useMemo(() => (last ? outcomeOf(last, view.me?.streak ?? 0, words.missed) : null), [last, view.me?.streak, words.missed]);
  const mixedOutcome = closed ? (mixed?.outcome ?? null) : null;
  const outcome: Outcome | null = mixed
    ? mixedOutcome && { tone: MIXED_TONE[mixedOutcome.tone], title: mixedOutcome.title, big: mixedOutcome.big, lines: mixedOutcome.lines }
    : standOutcome;
  const me = view.me;
  const fell = !!(res && you !== null && res.fell.includes(you));

  let head: ReactNode;
  if (phase === 'lobby') {
    head = (
      <section className="sp-card sp-lobby">
        <Thumb body={look.body} colour={look.colour} hat={look.hat} size={132} className="sp-thumb--joy" title={`${name}, ваш герой`} />
        <div className="sp-lobby__text">
          <h1 className="sp-h1">Вы в игре</h1>
          <p className="sp-sub">Ждём начала.</p>
          <p className="sp-meta">
            <span>{playersLine(st?.players ?? players)}</span>
            {pin && <span>PIN {pinText(pin)}</span>}
          </p>
          {canEdit && (
            <button type="button" className="sp-link" onClick={onEdit}>
              Изменить героя
            </button>
          )}
        </div>
      </section>
    );
  } else if (phase === 'reveal' && back) {
    head = <OutcomeCard outcome={{ tone: 'ok', title: 'Вы снова в игре', big: null, lines: ['Бегите к следующему ответу.'] }} look={look} fell={false} />;
  } else if (phase === 'reveal' && outcome) {
    // a number played as ranges: the true value under the outcome (20261102090200_live_ranges.sql)
    const num = res?.num && res.num.forms.length > 0 ? RANGES.value(numberAnswer(res.num.forms, res.num.tolerance, res.num.unit)) : null;
    head = <OutcomeCard outcome={num ? { ...outcome, lines: [...outcome.lines, num] } : outcome} look={look} fell={!mixed && (fell || ghost)} ice={!!mixed?.frozen} />;
  } else if (phase === 'leaderboard' && me) {
    head = (
      <section className="sp-card sp-place">
        <div>
          <p className="sp-place__big">{me.place !== null ? placeLine(shownPlace(st?.top ? st.top.map((r) => ({ id: r.id, points: r.pts })) : null, { id: you, points: me.pts, place: me.place }), me.of) : points(me.pts)}</p>
          <p className="sp-sub">{points(me.pts)}</p>
          {me.streak >= 2 && <p className="sp-sub">{streakLine(me.streak)}</p>}
        </div>
        <Thumb body={look.body} colour={look.colour} hat={look.hat} size={84} className={ghost ? 'sp-thumb--ghost' : undefined} />
      </section>
    );
  } else if (q && st) {
    head = (
      <section className="sp-card sp-q">
        <div className="sp-q__top">
          <span className="sp-q__n">
            Вопрос {st.qi + 1} из {st.q_count}
            {asking && words.badge ? (
              <b className="sp-q__badge" data-kind={kind.id}>
                {words.badge}
              </b>
            ) : null}
            {q.ranges && asking ? (
              <b className="sp-q__multi">{RANGES.hint}</b>
            ) : q.multi && q.multi > 1 && asking ? (
              <b className="sp-q__multi">{MULTI_ZONES.hint(q.multi)}</b>
            ) : null}
          </span>
          <div className="sp-clock" ref={clockRef} role="timer" aria-label="Секунд осталось">
            <span ref={timerRef}>{view.hello?.time_s ?? 15}</span>
          </div>
        </div>
        <div className="sp-q__body" data-pic={stem !== undefined ? 'true' : undefined}>
          <p className="sp-q__text" data-size={questionSize(q.text)}>
            {q.text}
          </p>
          {stem !== undefined && (
            <button type="button" className="sp-q__pic" onClick={() => typeof stem === 'string' && setZoom(true)} aria-label="Рисунок к вопросу. Нажмите, чтобы увеличить">
              {typeof stem === 'string' ? <img src={stem} alt="" decoding="async" /> : stem === false ? <i>Рисунок не загрузился. Посмотрите на экран.</i> : null}
            </button>
          )}
        </div>
        {use3d && <CardOptions key={st.qi} options={q.options} rows={rows} pics={optionPics} />}
        {asking && (mixed?.frozen || ghost) && (
          <p className="sp-note" data-ice={mixed?.frozen ? 'true' : undefined}>
            {mixed?.frozen ? 'Вы заморожены. Ответьте верно, и лёд растает.' : 'Вы призрак. Верный ответ вернёт вас в игру.'}
          </p>
        )}
      </section>
    );
  } else {
    head = (
      <section className="sp-card sp-wait">
        <p className="sp-sub">{phase === 'reveal' ? 'Считаем ответы.' : 'Ждём ведущего.'}</p>
      </section>
    );
  }

  return (
    <div
      className="sp sp-play"
      ref={playRef}
      data-phase={phase}
      data-view={use3d ? '3d' : '2d'}
      data-world={place}
    >
      {head}
      {q && options.length > 0 && (!use3d || res) && (
        <Options
          key={st?.qi}
          options={options}
          keyIndex={res ? resKeys(res) : null}
          choice={last?.choice ?? null}
          rows={rows}
          pics={optionPics}
          value={res?.num && res.num.forms.length > 0 ? numberAnswer(res.num.forms, res.num.tolerance, res.num.unit) : null}
        />
      )}
      {zoom && typeof stem === 'string' && (
        <button type="button" className="sp-zoom" onClick={() => setZoom(false)} aria-label="Закрыть рисунок">
          <img src={stem} alt="Рисунок к вопросу" />
        </button>
      )}
      {phase === 'leaderboard' && st?.top && st.top.length > 0 && <Board top={st.top} you={you} />}
      <div className="sp-field" ref={fieldRef} data-ready={view.ready ? 'true' : undefined}>
        {use3d && place !== 'arena' ? (
          <div className="sp-edges" ref={edgesRef} aria-hidden="true">
            {[-1, 1].map((side) => (
              <div key={side}>
                {LETTERS.map((letter, i) => (
                  <b key={letter} data-side={side} data-option={i} style={{ ['--zone' as string]: ZONE_COLOURS[i] }} hidden>
                    <i>{letter}</i>
                  </b>
                ))}
              </div>
            ))}
          </div>
        ) : null}
        <div className="sp-side" ref={sideRef}>
          <p className="sp-status" ref={statusRef} aria-live="polite">
            Подключаемся
          </p>
          <div className="sp-mapbox" ref={boxRef}>
            <canvas className="sp-map" ref={canvasRef} aria-label="Карта зала: где вы стоите" role="img" />
          </div>
          {control === 'throw' && asking && (
            <button type="button" className="sp-throw" ref={buttonRef}>
              <svg viewBox="0 0 104 104" aria-hidden="true">
                <circle cx="52" cy="52" r="48" />
              </svg>
              <b ref={letterRef} aria-hidden="true" />
              <span aria-hidden="true">Бросить</span>
            </button>
          )}
        </div>
        <div className="sp-stick" ref={baseRef} data-state="rest" aria-hidden="true" />
        <div className="sp-knob" ref={knobRef} data-state="rest" aria-hidden="true" />
      </div>
    </div>
  );
}
