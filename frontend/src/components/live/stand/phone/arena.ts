/**
 * The phone's picture behind a question (docs/live/KIT_3D.md, MODE_STAND.md §8): the 3D scene with the worlds of every
 * round this game can come to, loaded and warmed up while the player waits (the lobby) and drawn lighter on a weak
 * phone (scene3d.ts, quality.ts), or the flat view. Shared by «Встань на ответ» (StandGame) and a battle's movement
 * rounds (MixedPhone): the canvases stay mounted for the whole game, so the models are loaded once and a reconnect or
 * another world never asks for a second WebGL context.
 *
 * The flat view plays while the 3D is not in: on a phone without WebGL 2 for good, else while it loads or between
 * tries after a failure (arenaLoader.ts). The 3D comes in once it is ready, between questions. Why the 3D is not
 * drawing is on the 3D canvas (`data-view3d`, `data-why`) and in the console (`live: phone 3D …`).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { readStore } from '../../player/platform';
import type { StandState } from '../../../../lib/live/move/protocol';
import { kindsOf } from '../rounds/registry';
import { useBlow } from '../useBlow';
import { ArenaLoader, type Arena3dTrace } from './arenaLoader';
import { PhoneScene, type PhoneHud } from './scene3d';
import { SpriteView, type Backdrop } from './sprites';
import type { StandSession, StandView } from './session';

/**
 * A device can pin the arena's view (QA on a real phone, a recording): localStorage `meldy.live.view` = `3d` (the best
 * 3D level, never lowered), `light` (the cheapest 3D level: lower resolution, 30 frames a second) or `2d` (the flat
 * view of a phone without WebGL). Unset: 3D, lowered step by step while frames run late; flat only without WebGL.
 */
export const VIEW_KEY = 'meldy.live.view';

/** What draws the arena, for a live check: the 3D (`on`), or the flat view and why (arenaLoader.ts). */
export type Arena3dView = 'on' | Arena3dTrace['state'];

export interface PhoneArena {
  /** The 3D canvas: its ref and its React key (a new element for a try after one that held a scene). */
  canvasRef: (canvas: HTMLCanvasElement | null) => void;
  canvasKey: number;
  spritesRef: React.RefObject<HTMLCanvasElement>;
  scene: PhoneScene | null;
  sprites: SpriteView | null;
  /** The flat view plays (no 3D on this phone, the 3D is not in yet, or this round's picture did not load). */
  flat: boolean;
  /** What draws the arena now: the 3D scene or the flat view (null until one is ready). */
  backdrop: Backdrop | null;
  /** The result may be told: the picture has shown it reach the own character, or nothing is played for it. */
  told: boolean;
  /** `on` while the 3D draws; else loading, retry (between tries), ready (comes in between questions) or off. */
  view3d: Arena3dView;
  /** Why the 3D is not drawing: no WebGL 2, the device's pin, the last failed try. Null when nothing went wrong. */
  why: string | null;
}

const PINNED_FLAT = 'the device pinned the flat view (meldy.live.view = 2d)';
/** The result is told this long after it came, whatever the picture does: the last tile falls 1.7 s after zero. */
const TOLD_AT_LATEST_MS = 2000;

export interface PhoneArenaOptions {
  /** The round to play: the room's state, or the database's until the room speaks. */
  state: StandState | null;
  /**
   * The arena is on the screen now (a question's countdown, time or reveal). The 3D that gets ready then comes in after
   * the question: the player who started on the flat view keeps it until the question ends.
   */
  showing: boolean;
  /** The own hero as it looks now: the room keeps the look it was joined with. */
  look: unknown;
  /** A battle's movement rounds. */
  mixed?: boolean;
  /** The clock of the state's times; the room's by default. */
  clock?: () => number | null;
}

export function usePhoneArena(session: StandSession, v: StandView, { state, showing, look, mixed = false, clock }: PhoneArenaOptions): PhoneArena {
  const [pinned] = useState(() => readStore('local', VIEW_KEY));
  const [webgl2] = useState(() => typeof WebGL2RenderingContext !== 'undefined');
  const off = pinned === '2d' ? PINNED_FLAT : !webgl2 ? 'no WebGL 2' : null;
  // What the 3D is built for: the boss and the rounds of this game. Never the welcome's map: a reconnect brings a new
  // welcome, and in the middle of a race it has the course's.
  const { hello } = v;
  const game = hello && v.ready ? [hello.boss, ...kindsOf(hello)].join() : null;
  const helloRef = useRef(hello);
  helloRef.current = hello;
  const roomClock = useCallback(() => session.client.serverNow(), [session]);
  const now = clock ?? roomClock;

  const canvasEl = useRef<HTMLCanvasElement | null>(null);
  const loaderRef = useRef<ArenaLoader<PhoneScene> | null>(null);
  const [canvasKey, setCanvasKey] = useState(0);
  const canvasRef = useCallback((canvas: HTMLCanvasElement | null) => {
    canvasEl.current = canvas;
    if (canvas) loaderRef.current?.canvasChanged();
  }, []);
  /** Warmed up, waiting for a moment between questions. */
  const [ready, setReady] = useState<PhoneScene | null>(null);
  /** Drawing the arena. */
  const [scene, setScene] = useState<PhoneScene | null>(null);
  const [plain, setPlain] = useState(false);
  const [trace, setTrace] = useState<Arena3dTrace>({ state: 'loading', tries: 0, why: null });
  const flat = !scene || plain;
  const [sprites, setSprites] = useState<SpriteView | null>(null);
  const backdrop = flat ? sprites : scene;
  const { told, blow } = useBlow(state, showing && backdrop !== null, now, TOLD_AT_LATEST_MS);

  useEffect(() => {
    if (!game || off) return undefined;
    const hud: PhoneHud = { blow, plain: setPlain };
    const loader = new ArenaLoader<PhoneScene>({
      load: () => PhoneScene.load(session, helloRef.current!.boss, { pin: pinned === '3d' || pinned === 'light' ? pinned : 'auto', mixed, hud }),
      canvas: () => canvasEl.current,
      renewCanvas: () => setCanvasKey((k) => k + 1),
      prepare: (sc) => sc.build(),
      onReady: setReady,
      onTrace: setTrace,
    });
    loaderRef.current = loader;
    loader.start();
    return () => {
      loader.stop();
      if (loaderRef.current === loader) loaderRef.current = null;
      setReady(null);
      setScene(null);
      setPlain(false);
    };
  }, [session, game, pinned, off, mixed, blow]);

  // the 3D comes in between questions (in the lobby at once)
  useEffect(() => {
    if (!ready || showing || scene === ready) return;
    setScene(ready);
    console.info('live: phone 3D on');
  }, [ready, showing, scene]);

  // no 3D on this phone at all: said once, when the arena is first needed
  const said = useRef(false);
  useEffect(() => {
    if (!off || !game || said.current) return;
    said.current = true;
    console.warn(`live: phone 3D off (${off}): the flat view plays`);
  }, [off, game]);

  // The flat view: while the 3D is not drawing.
  const spritesRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = spritesRef.current;
    if (!flat || !game || !canvas) return undefined;
    const view = new SpriteView(canvas, session, { blow });
    setSprites(view);
    return () => {
      view.dispose();
      setSprites(null);
    };
  }, [flat, game, session, blow]);

  // Both hear the room, also the one that does not draw: the 3D says there when it can play again.
  useEffect(() => {
    if (state) scene?.setState(state, now());
  }, [scene, state, now]);
  useEffect(() => {
    if (state) sprites?.setState(state, now());
  }, [sprites, state, now]);
  useEffect(() => scene?.wear(look), [scene, look]);

  const view3d: Arena3dView = off ? 'off' : scene ? 'on' : trace.state;
  const why = off ?? (scene ? null : trace.why);
  return { canvasRef, canvasKey, spritesRef, scene, sprites, flat, backdrop, told, view3d, why };
}
