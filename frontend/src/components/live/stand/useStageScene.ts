/**
 * The 3D picture under a projector's screen, for the full game (StandScreen), the battle (BattleHost) and the battle's
 * flat screen (MixedHost): the canvas and its scene for the life of the room, what the scene writes into the board
 * without a render (the timer, the counts, the pills), and its moments as sounds.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type RefObject } from 'react';
import type { Pose, StandState } from '../../../lib/live/move';
import type { BossKind, RosterRow } from '../../../lib/live/types';
import { nb } from '../host/copy';
import { STAGE_H } from '../host/layout';
import type { HostSound } from '../host/sound';
import { CuePlayer } from './cues';
import { tally, timerFace, type TimerFace } from './plan';
import type { StandRoom } from './room';
import { StandScene, type SceneOptions, type StandHud } from './scene';
import { useBlow } from './useBlow';

export interface StageSceneProps {
  room: StandRoom | null;
  bossKind: BossKind;
  sound: HostSound;
  /** The room's last state and the database's roster. */
  rs: StandState | null;
  roster: readonly RosterRow[];
  /** A battle: ice, its own sounds, no 3-2-1 (the battle's screen counts itself). */
  battle: boolean;
  /** Fixed for the life of the screen. */
  margins: SceneOptions['margins'];
  world?: SceneOptions['world'];
  /** Runs once for each scene, before it starts. */
  prepare?: (scene: StandScene) => void;
}

export interface StageScene {
  canvasRef: RefObject<HTMLCanvasElement>;
  sceneRef: RefObject<StandScene | null>;
  /** The board's elements the scene writes into; whichever the screen has. */
  timerRef: RefObject<HTMLDivElement>;
  countRefs: MutableRefObject<Array<HTMLElement | null>>;
  aliveRef: RefObject<HTMLElement>;
  ghostsRef: RefObject<HTMLElement>;
  ghostPillRef: RefObject<HTMLElement>;
  frozenRef: RefObject<HTMLElement>;
  frozenPillRef: RefObject<HTMLElement>;
  /** How many rows the answers under the board take (RoundBoard writes it): the round leaves room for the second. */
  belowRef: MutableRefObject<number>;
  /** The kit is loaded and draws. */
  ready: boolean;
  /** The 3D did not start (no WebGL). */
  failed: boolean;
  /** This round has no picture: the board plays alone. */
  plain: boolean;
  /** The round's result may be shown: its blow is drawn, or nothing will be (useBlow.ts). */
  told: boolean;
}

/** Knobs for a slow machine (a recording on a CPU-only browser): ?q=0…5 pins the quality, ?aa=0, ?px=0.6, ?pdb=1. */
function viewKnobs(): SceneOptions['view'] {
  const p = new URLSearchParams(window.location.search);
  const q = p.get('q');
  const px = Number(p.get('px'));
  return {
    quality: q !== null && /^[0-5]$/.test(q) ? Number(q) : 'auto',
    antialias: p.get('aa') !== '0',
    maxPixelRatio: px > 0.2 && px <= 2 ? px : undefined,
    preserveDrawingBuffer: p.get('pdb') === '1',
  };
}

/** The clear strip between the answers and the picture, a share of the stage's height, and the most the picture gives way. */
const CLEAR = 0.012;
const MOST = 0.16;

/** ?bench: the scene for the scripts (scripts/stand-local.mjs, mixed-local.mjs). */
function expose(scene: StandScene): void {
  if (!new URLSearchParams(window.location.search).has('bench')) return;
  Object.assign(window, {
    __stand: scene,
    __standBench: (frames: number) => scene.bench(frames),
    __standStep: (dt: number) => scene.step(dt),
    __standManual: (on: boolean) => scene.manual(on),
  });
}

function flag(el: HTMLElement, name: 'hot' | 'ready', on: boolean): void {
  if (on) el.dataset[name] = '';
  else delete el.dataset[name];
}

function writeTimer(el: HTMLElement | null, face: TimerFace): void {
  if (!el) return;
  flag(el, 'hot', face.hot);
  flag(el, 'ready', face.ready);
  const digits = el.querySelector('b');
  if (digits) digits.textContent = face.sec === null ? '' : String(face.sec);
  el.style.setProperty('--left', String(face.left));
}

/** A number and, with it, its pill (hidden at none). */
function writePill(value: HTMLElement | null, pill: HTMLElement | null, n: number): void {
  if (value) value.textContent = nb(n);
  if (pill) pill.hidden = n === 0;
}

export function useStageScene({ room, bossKind, sound, rs, roster, battle, margins, world, prepare }: StageSceneProps): StageScene {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<StandScene | null>(null);
  const timerRef = useRef<HTMLDivElement>(null);
  const countRefs = useRef<Array<HTMLElement | null>>([]);
  const aliveRef = useRef<HTMLElement>(null);
  const ghostsRef = useRef<HTMLElement>(null);
  const ghostPillRef = useRef<HTMLElement>(null);
  const frozenRef = useRef<HTMLElement>(null);
  const frozenPillRef = useRef<HTMLElement>(null);
  const belowRef = useRef(0);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [plain, setPlain] = useState(false);
  const serverNow = useCallback(() => room?.client.serverNow() ?? null, [room]);
  const { told, blow } = useBlow(rs, ready && !failed && !plain, serverNow);
  // what the scene's callbacks read of the last render
  const latest = useRef({ rs, prepare });
  latest.current = { rs, prepare };

  const hud = useMemo<StandHud>(() => {
    const cues = new CuePlayer(sound);
    let was: TimerFace = { sec: null, ready: false, hot: false, left: 0 };
    return {
      timer(face) {
        // the 3-2-1 on its seconds, and the open when it ends
        if (!battle && face.ready && face.sec !== null && face.sec !== was.sec) sound.count(face.sec);
        else if (!battle && was.ready && !face.ready && face.sec !== null && face.sec > 0) sound.count(0);
        was = face;
        writeTimer(timerRef.current, face);
      },
      tally(counts, alive, ghosts, iced) {
        // once the result is told the board has the round's own counts
        if (latest.current.rs?.phase !== 'reveal') {
          counts.forEach((c, i) => {
            const el = countRefs.current[i];
            if (el) el.textContent = nb(c);
          });
        }
        writePill(aliveRef.current, null, alive);
        writePill(ghostsRef.current, ghostPillRef.current, ghosts);
        writePill(frozenRef.current, frozenPillRef.current, iced);
      },
      cue(cue, kind, n) {
        cues.play(cue, n, { kind, battle, boss: bossKind, right: latest.current.rs?.res?.stood ?? 0 });
      },
      blow,
      plain: setPlain,
    };
  }, [sound, battle, bossKind, blow]);

  const view = useMemo(viewKnobs, []);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!room || !canvas) return undefined;
    const scene = new StandScene(canvas, room, hud, bossKind, { margins, view, mixed: battle, world, second: () => Math.min(MOST, Math.max(0, belowRef.current / STAGE_H + CLEAR - margins.top)) });
    sceneRef.current = scene;
    latest.current.prepare?.(scene);
    scene.start().then(
      () => setReady(true),
      (e: unknown) => {
        console.error('live: the projector 3D did not start', e);
        setFailed(true);
      },
    );
    expose(scene);
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, [room, hud, bossKind, battle, margins, view, world]);

  // no 3D on this computer: the board still needs its clock and its counts, which the scene writes otherwise
  useEffect(() => {
    if (!failed || !room) return undefined;
    const poses = new Map<number, Pose>();
    const sums = { counts: [] as number[], alive: 0, ghosts: 0, iced: 0 };
    const tell = () => {
      const { client } = room;
      const { state, hello } = client.stand;
      hud.timer(timerFace(state, client.serverNow(), hello?.alarm_ms ?? 3000));
      client.frameInto(poses);
      tally(Array.from(poses.values(), (p) => p.flags), state?.q?.options.length ?? 0, sums);
      hud.tally(sums.counts, sums.alive, sums.ghosts, sums.iced);
    };
    tell();
    const timer = setInterval(tell, 200);
    return () => clearInterval(timer);
  }, [failed, room, hud]);

  // a hero changed in the lobby reaches the projector through the database's roster (the room keeps the first look)
  const looks = useMemo(() => new Map<string, unknown>(roster.map((r) => [r.player_id, r.look])), [roster]);
  useEffect(() => {
    sceneRef.current?.setLooks(looks);
  }, [looks, room, ready]);

  return { canvasRef, sceneRef, timerRef, countRefs, aliveRef, ghostsRef, ghostPillRef, frozenRef, frozenPillRef, belowRef, ready, failed, plain, told };
}
