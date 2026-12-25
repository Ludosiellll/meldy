/**
 * Dev only: the pictures of the heroes and the bosses for the screens that draw no 3D scene (lib/live/three/poses.ts), drawn from
 * the kit. scripts/game-kit.mjs poses drives it (?scene=poses).
 *
 * One camera for every pose of a hero and one for a boss, so a change of picture never moves the feet. Drawn at three
 * times the size and brought down: the edges stay clean at 30 px.
 */
import type { KitImpl } from '../internal/game3d';
import type { CrowdPlayer } from '../internal/crowd';
import { BODY_OPTIONS, MODELS, type KitHatId } from '../look';
import type { Pose } from '../pose';
import type { Boss, BossBody, BossKind, BossPhase, View } from '../types';
import { BOSS_PX, HERO_PX, type BossPose, type HeroPose } from '../poses';

declare global {
  interface Window {
    __pose?: (model: string, hat: string, pose: HeroPose, quality: number) => string;
    __icePose?: (quality: number) => string;
    __bossPose?: (kind: BossKind, pose: BossPose, quality: number) => Promise<string>;
  }
}

const SCALE = 3;
/** The outline in the finished picture, px: as heavy against the body as on the projector. */
const LINE_PX = 1.4;

/** What the body does in each picture: a clip at a moment, the arms' own clip over it, a lean. */
const HERO: Record<HeroPose, { clip: Pose; at: number; arms?: Pose; body?: { lean?: number; roll?: number } }> = {
  idle: { clip: 'idle', at: 0 },
  happy: { clip: 'cheer', at: 0.6 },
  hurt: { clip: 'hit', at: 0.42, body: { lean: -0.15, roll: 0.22 } },
  leap: { clip: 'fall', at: 0.5, arms: 'cheer' },
};
const ARMS_AT = 0.6;

/** A boss's phase of the kit at a moment; the last three are the fall, frame by frame. */
const BOSS: Record<BossKind, Record<BossPose, { phase: BossPhase; at: number; x?: number; roll?: number; up?: number; near?: number }>> = {
  clock: {
    calm: { phase: 'idle', at: 0 },
    angry: { phase: 'roar', at: 0.3 },
    furious: { phase: 'warn', at: 0.16 },
    hurt: { phase: 'stunned', at: 0.2 },
    roar: { phase: 'point', at: 0.62 },
    tip: { phase: 'stunned', at: 0.2, roll: -0.7, x: -45, up: 8 },
    down: { phase: 'stunned', at: 0.2, roll: -1.42, x: -112, up: 64 },
  },
  skeleton: {
    calm: { phase: 'idle', at: 0 },
    angry: { phase: 'roar', at: 1.9 },
    furious: { phase: 'stomp', at: 0.74, x: -34 },
    hurt: { phase: 'stunned', at: 0.13 },
    roar: { phase: 'roar', at: 0.5, near: 0.9, up: -20 },
    tip: { phase: 'stunned', at: 0.2, x: 30 },
    down: { phase: 'stunned', at: 0.6, x: 55, near: 1.2 },
  },
};

const STEP = 1 / 60;

export async function poses(kit: KitImpl, canvas: HTMLCanvasElement, stage: HTMLElement): Promise<void> {
  const setSize = (px: number) => {
    canvas.width = canvas.height = px * SCALE;
    stage.style.width = stage.style.height = `${px * SCALE}px`;
  };
  setSize(HERO_PX);
  const view: View = kit.mount(canvas, { transparent: true, preserveDrawingBuffer: true, quality: 0, maxPixelRatio: 1 });
  kit.blobs.enabled = false;
  kit.tags.enabled = false;
  const render = () => (view as unknown as { renderOnce(): void }).renderOnce();
  const sized = (px: number) => {
    setSize(px);
    view.resize();
    kit.shared.kitOutline.value = (2 * LINE_PX) / px;
  };
  const out = document.createElement('canvas');
  const g = out.getContext('2d') as CanvasRenderingContext2D;
  const sheet = (px: number, halves: number) => {
    out.width = px * halves;
    out.height = px;
    g.imageSmoothingQuality = 'high';
  };
  const heroCamera = () => view.setCamera({ eye: { x: 0, y: 300, z: 112 }, target: { x: 0, y: 0, z: 66 }, fov: 30 });

  const hero = (model: string, hat: string): CrowdPlayer => {
    const body = BODY_OPTIONS[MODELS.indexOf(model as (typeof MODELS)[number])].id;
    const p = kit.createPlayer({ body, colour: 'blue', hat: hat as KitHatId }, '') as CrowdPlayer;
    p.overrideTint('#ffffff');
    p.setPosition(0, 0, 0);
    p.setFacing(0.32, true);
    return p;
  };

  window.__pose = (model, hat, pose, quality) => {
    const { clip, at, arms, body } = HERO[pose];
    sized(HERO_PX);
    heroCamera();
    const p = hero(model, hat);
    p.setPose(clip);
    if (arms) p.playUpper(arms);
    if (body) p.setBody(body);
    // past the fades between the poses, then to the very moment (a loop starts at a random one)
    for (let t = 0; t < 0.4; t += STEP) p.update(STEP);
    const { machine, upper } = (p as unknown as { posed: { machine: { t: number }; upper: { t: number } } }).posed;
    machine.t = at;
    upper.t = ARMS_AT;
    kit.update(0);
    sheet(HERO_PX, 2);
    kit.shared.kitMask.value = 0;
    render();
    g.drawImage(canvas, 0, 0, HERO_PX, HERO_PX);
    kit.shared.kitMask.value = 1;
    render();
    g.drawImage(canvas, HERO_PX, 0, HERO_PX, HERO_PX);
    kit.shared.kitMask.value = 0;
    p.dispose();
    return out.toDataURL('image/webp', quality);
  };

  let boss: (Boss & BossBody) | null = null;

  /**
   * The block of ice alone (the kit's own), to lie over any hero: a little clearer than on the arena, with a blue edge,
   * or a small one is lost on the pale blue sheet of a wrong answer.
   */
  window.__icePose = (quality) => {
    sized(HERO_PX);
    heroCamera();
    boss?.dispose();
    boss = null;
    const p = hero('knight', 'none');
    p.setIce(true, true);
    p.setBody({ alpha: 0.03 });
    kit.update(0);
    kit.crowd.group.visible = false;
    render();
    kit.crowd.group.visible = true;
    sheet(HERO_PX, 1);
    // the shape of the block, solid; grown by the edge's width; the block itself cut out of it
    const solid = document.createElement('canvas');
    solid.width = solid.height = HERO_PX;
    const s = solid.getContext('2d') as CanvasRenderingContext2D;
    for (let i = 0; i < 6; i++) s.drawImage(canvas, 0, 0, HERO_PX, HERO_PX);
    s.globalCompositeOperation = 'source-in';
    s.fillStyle = '#3e86c6';
    s.fillRect(0, 0, HERO_PX, HERO_PX);
    for (let a = 0; a < 16; a++) g.drawImage(solid, 2.4 * Math.cos((a * Math.PI) / 8), 2.4 * Math.sin((a * Math.PI) / 8));
    g.globalCompositeOperation = 'destination-out';
    g.drawImage(solid, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 0.82;
    g.drawImage(canvas, 0, 0, HERO_PX, HERO_PX);
    g.globalAlpha = 1;
    p.dispose();
    return out.toDataURL('image/webp', quality);
  };

  window.__bossPose = async (kind, pose, quality) => {
    boss?.dispose();
    if (kind === 'skeleton') await kit.loadBoss('skeleton');
    const { phase, at, x = 0, roll = 0, up: lift = 0, near = 1 } = BOSS[kind][pose];
    sized(BOSS_PX);
    // the skeleton is the smaller one in its frame: nearer, so that both fill the same box
    const [far, up] = kind === 'clock' ? [700, 138] : [615, 122];
    view.setCamera({ eye: { x: 0, y: far / near, z: up / near + 45 }, target: { x: 0, y: 0, z: up / near - lift }, fov: 30 });
    boss = kit.createBoss(kind, { height: 5.4 });
    boss.setPosition(x, 0);
    boss.setFacing(kind === 'skeleton' ? 0.35 : -0.3);
    kit.bosses[0].impl.setEffects(false);
    for (let t = 0; t < 1; t += STEP) kit.update(STEP);
    boss.setPhase(phase);
    if (roll) boss.setBody({ roll });
    for (let t = 0; t < at; t += STEP) kit.update(STEP);
    render();
    sheet(BOSS_PX, 1);
    g.drawImage(canvas, 0, 0, BOSS_PX, BOSS_PX);
    return out.toDataURL('image/webp', quality);
  };
  window.__ready = true;
}
