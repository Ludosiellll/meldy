/**
 * Name tags: every name drawn once into one canvas atlas, all tags drawn in one call as screen-sized quads (the same
 * size on screen wherever the player stands, readable on a projector). No DOM per frame. The atlas holds the name and
 * the dot in the clothes' colour; the pill behind them is drawn by the shader, so it changes colour without a new upload:
 * dark, a team's colour, or a ghost's own dark one that keeps the name readable on the light floor.
 *
 * In a crowd tags would cover each other: each frame a tag that would overlap one already placed is left out (no tag
 * is ever cut by another). Tags shown in the last frame are placed first, so a name does not blink as people pass;
 * then the living before ghosts, nearer before farther.
 */
import * as THREE from 'three';
import { FONT } from './materials';
import { uploadFirst } from './upload';
import { declutter, type DeclutterBuffers } from '../declutter';

const ATLAS_W = 1024;
const ATLAS_H = 1408;
const CELL_W = 340;
const CELL_H = 64;
const COLS = Math.floor(ATLAS_W / CELL_W);
const ROWS = Math.floor(ATLAS_H / CELL_H);
/** Tags the atlas holds (one per player). */
export const TAG_CAPACITY = COLS * ROWS;
/** Height of a tag on a 1080-pixel-high screen. */
const TAG_PX = 34;

const VERT = /* glsl */ `
attribute vec3 tagPos;
attribute vec4 tagCell;
attribute vec2 tagSize;
attribute vec4 tagPill;
attribute float tagAlpha;
uniform vec2 tagPx;
varying vec2 vUv;
varying vec2 vAt;
varying vec2 vSize;
varying vec4 vPill;
varying float vAlpha;
void main() {
  vec4 clip = projectionMatrix * viewMatrix * vec4(tagPos, 1.0);
  vec2 px = vec2(position.x * tagSize.x, (position.y + 0.5) * tagSize.y);
  clip.xy += px * tagPx * clip.w;
  gl_Position = clip;
  vUv = vec2(mix(tagCell.x, tagCell.z, uv.x), mix(tagCell.w, tagCell.y, uv.y));
  vAt = vec2(uv.x, 1.0 - uv.y) * tagSize;
  vSize = tagSize;
  vPill = tagPill;
  vAlpha = tagAlpha;
}
`;

/** Everything here is in the screen's own colours, as a canvas would put it together. */
const FRAG = /* glsl */ `
uniform sampler2D tagAtlas;
varying vec2 vUv;
varying vec2 vAt;
varying vec2 vSize;
varying vec4 vPill;
varying float vAlpha;
void main() {
  const float R = ${((CELL_H - 10) / 2).toFixed(1)};
  vec2 q = abs(vAt - vec2(vSize.x * 0.5, 4.0 + R)) - vec2(vSize.x * 0.5 - 2.0 - R, 0.0);
  float edge = length(max(q, 0.0)) - R;
  float pill = vPill.a * clamp(0.5 - edge / max(fwidth(vAt.y), 1e-3), 0.0, 1.0);
  vec4 c = texture2D(tagAtlas, vUv); // premultiplied
  float a = c.a + pill * (1.0 - c.a);
  if (a < 0.01) discard;
  gl_FragColor = vec4((c.rgb + vPill.rgb * pill * (1.0 - c.a)) / a, a * vAlpha);
}
`;

/** Whose tag it is: ghosts and phones that went away give way to the others in a crowd. */
export const TAG_LIVING = 0;
export const TAG_GHOST = 1;
export const TAG_AWAY = 2;
export type TagState = typeof TAG_LIVING | typeof TAG_GHOST | typeof TAG_AWAY;

type Pill = readonly [number, number, number, number];
const DARK_PILL: Pill = [17 / 255, 19 / 255, 38 / 255, 0.84];
/** White on it, over any floor: at least 7:1 (tags.test.ts). */
export const GHOST_PILL: Pill = [29 / 255, 27 / 255, 46 / 255, 0.92];
const AWAY_ALPHA = 0.6;

const _colour = new THREE.Color();
const _rgb = { r: 0, g: 0, b: 0 };

export class Tags {
  readonly mesh: THREE.Mesh;
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;
  private readonly geometry: THREE.InstancedBufferGeometry;
  private readonly pos: Float32Array;
  private readonly cell: Float32Array;
  private readonly size: Float32Array;
  private readonly pill: Float32Array;
  private readonly alpha: Float32Array;
  private readonly attrs: THREE.InstancedBufferAttribute[];
  private readonly free: number[] = [];
  /** Width of the pill per cell, px, and its colour. */
  private readonly widths = new Float32Array(TAG_CAPACITY);
  private readonly pills = new Float32Array(TAG_CAPACITY * 4);
  private readonly uniforms: { tagAtlas: { value: THREE.Texture }; tagPx: { value: THREE.Vector2 } };
  // per-frame lists, allocated once
  private readonly fCell = new Int32Array(TAG_CAPACITY);
  private readonly fX = new Float32Array(TAG_CAPACITY);
  private readonly fY = new Float32Array(TAG_CAPACITY);
  private readonly fZ = new Float32Array(TAG_CAPACITY);
  private readonly fState = new Uint8Array(TAG_CAPACITY);
  private readonly fAlpha = new Float32Array(TAG_CAPACITY);
  private readonly fDepth = new Float32Array(TAG_CAPACITY);
  private readonly order = new Int32Array(TAG_CAPACITY);
  // decluttering: screen boxes, the order they are placed in, who is left out, who was shown in the last frame
  private readonly boxes: DeclutterBuffers = {
    x0: new Float32Array(TAG_CAPACITY),
    x1: new Float32Array(TAG_CAPACITY),
    y0: new Float32Array(TAG_CAPACITY),
    y1: new Float32Array(TAG_CAPACITY),
    rank: new Float32Array(TAG_CAPACITY),
    order: new Int32Array(TAG_CAPACITY),
    placed: new Int32Array(TAG_CAPACITY),
    hidden: new Uint8Array(TAG_CAPACITY),
  };
  private readonly hidden = this.boxes.hidden;
  private readonly shownLast = new Uint8Array(TAG_CAPACITY);
  private readonly pv = new THREE.Matrix4();
  private vw = 1;
  private vh = 1;
  private n = 0;
  private dirty = false;
  scale = 1;
  /** A tag's height in CSS pixels whatever the screen's; null: it grows with the screen. */
  tall: number | null = null;
  /** False hides every tag (thumbnails). */
  enabled = true;
  /** Leave out tags that would overlap others (default). False draws every tag, nearer on top. */
  declutter = true;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = ATLAS_W;
    this.canvas.height = ATLAS_H;
    const g = this.canvas.getContext('2d');
    if (!g) throw new Error('no 2d canvas');
    this.g = g;
    for (let i = TAG_CAPACITY - 1; i >= 0; i--) this.free.push(i);
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.premultiplyAlpha = true;
    this.texture.flipY = false;
    this.texture.generateMipmaps = false;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geometry = new THREE.InstancedBufferGeometry();
    this.geometry.index = quad.index;
    this.geometry.setAttribute('position', quad.attributes.position);
    this.geometry.setAttribute('uv', quad.attributes.uv);
    this.pos = new Float32Array(TAG_CAPACITY * 3);
    this.cell = new Float32Array(TAG_CAPACITY * 4);
    this.size = new Float32Array(TAG_CAPACITY * 2);
    this.pill = new Float32Array(TAG_CAPACITY * 4);
    this.alpha = new Float32Array(TAG_CAPACITY);
    this.attrs = [
      new THREE.InstancedBufferAttribute(this.pos, 3),
      new THREE.InstancedBufferAttribute(this.cell, 4),
      new THREE.InstancedBufferAttribute(this.size, 2),
      new THREE.InstancedBufferAttribute(this.pill, 4),
      new THREE.InstancedBufferAttribute(this.alpha, 1),
    ];
    ['tagPos', 'tagCell', 'tagSize', 'tagPill', 'tagAlpha'].forEach((name, i) => {
      this.attrs[i].setUsage(THREE.DynamicDrawUsage);
      this.geometry.setAttribute(name, this.attrs[i]);
    });
    this.geometry.instanceCount = 0;
    this.uniforms = { tagAtlas: { value: this.texture }, tagPx: { value: new THREE.Vector2(1, 1) } };
    const material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: this.uniforms,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
    this.mesh.name = 'name tags';
  }

  /** Draws a tag into a free cell; -1 when the atlas is full (the player then has no tag). */
  add(name: string, colourHex: string): number {
    const id = this.free.pop();
    if (id === undefined) return -1;
    const g = this.g;
    const x0 = (id % COLS) * CELL_W;
    const y0 = Math.floor(id / COLS) * CELL_H;
    g.clearRect(x0, y0, CELL_W, CELL_H);
    const text = name.trim() || '…';
    let font = 32;
    g.font = `700 ${font}px ${FONT}`;
    const room = CELL_W - 64;
    let w = g.measureText(text).width;
    if (w > room) {
      font = Math.max(18, Math.floor((font * room) / w));
      g.font = `700 ${font}px ${FONT}`;
      w = Math.min(room, g.measureText(text).width);
    }
    g.beginPath();
    g.arc(x0 + 26, y0 + CELL_H / 2 - 1, 10, 0, Math.PI * 2);
    g.fillStyle = colourHex;
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(255, 255, 255, 0.95)';
    g.stroke();
    g.fillStyle = '#ffffff';
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillText(text, x0 + 44, y0 + CELL_H / 2, room);
    this.widths[id] = Math.ceil(w + 58);
    this.setPill(id, null);
    this.dirty = true;
    return id;
  }

  /** The tag's own colour (a team's); null: the dark pill. */
  setPill(id: number, hex: string | null): void {
    if (id < 0) return;
    if (hex) {
      _colour.set(hex).getRGB(_rgb, THREE.SRGBColorSpace);
      this.pills.set([_rgb.r, _rgb.g, _rgb.b, 1], id * 4);
    } else {
      this.pills.set(DARK_PILL, id * 4);
    }
  }

  remove(id: number): void {
    if (id < 0) return;
    this.free.push(id);
  }

  setViewport(width: number, height: number): void {
    this.vw = width;
    this.vh = height;
    const k = this.pxPerCell();
    this.uniforms.tagPx.value.set((2 / width) * k, (2 / height) * k);
  }

  /** CSS pixels per pixel of a cell: a tag is TAG_PX tall on a 1080-high screen and grows with it, or `tall`. */
  private pxPerCell(): number {
    return (this.tall ?? (this.vh / 1080) * this.scale * TAG_PX) / CELL_H;
  }

  begin(): void {
    this.n = 0;
  }

  push(id: number, x: number, y: number, z: number, state: TagState, alpha = 1): void {
    if (id < 0 || this.n >= TAG_CAPACITY) return;
    const i = this.n++;
    this.fCell[i] = id;
    this.fX[i] = x;
    this.fY[i] = y;
    this.fZ[i] = z;
    this.fState[i] = state;
    this.fAlpha[i] = alpha;
  }

  /** Sorts far to near (near tags drawn last, on top) and fills the instance buffers. */
  end(camera: THREE.Camera): void {
    const e = camera.matrixWorldInverse.elements;
    const n = this.n;
    for (let i = 0; i < n; i++) {
      this.fDepth[i] = e[2] * this.fX[i] + e[6] * this.fY[i] + e[10] * this.fZ[i] + e[14];
      // insertion sort by view-space z (more negative = farther)
      let j = i;
      while (j > 0 && this.fDepth[this.order[j - 1]] > this.fDepth[i]) {
        this.order[j] = this.order[j - 1];
        j--;
      }
      this.order[j] = i;
    }
    if (this.declutter) this.leaveOut(camera);
    else this.hidden.fill(0, 0, n);
    let m = 0;
    for (let o = 0; o < n; o++) {
      const i = this.order[o];
      if (this.hidden[i]) continue;
      const k = m++;
      const id = this.fCell[i];
      this.pos[k * 3] = this.fX[i];
      this.pos[k * 3 + 1] = this.fY[i];
      this.pos[k * 3 + 2] = this.fZ[i];
      const x0 = (id % COLS) * CELL_W;
      const y0 = Math.floor(id / COLS) * CELL_H;
      const w = this.widths[id];
      this.cell[k * 4] = x0 / ATLAS_W;
      this.cell[k * 4 + 1] = y0 / ATLAS_H;
      this.cell[k * 4 + 2] = (x0 + w) / ATLAS_W;
      this.cell[k * 4 + 3] = (y0 + CELL_H) / ATLAS_H;
      this.size[k * 2] = w;
      this.size[k * 2 + 1] = CELL_H;
      const state = this.fState[i];
      for (let c = 0; c < 4; c++) this.pill[k * 4 + c] = state === TAG_GHOST ? GHOST_PILL[c] : this.pills[id * 4 + c];
      this.alpha[k] = this.fAlpha[i] * (state === TAG_AWAY ? AWAY_ALPHA : 1);
    }
    this.geometry.instanceCount = m;
    this.mesh.visible = m > 0 && this.enabled;
    for (let i = 0; i < this.attrs.length; i++) uploadFirst(this.attrs[i], m);
    if (this.dirty) {
      this.texture.needsUpdate = true;
      this.dirty = false;
    }
  }

  /**
   * Marks in `hidden` the tags that would overlap a tag placed before them: shown last frame first, the living before
   * ghosts, nearer before farther. Screen boxes in pixels, a little smaller than the pill (touching is fine).
   */
  private leaveOut(camera: THREE.Camera): void {
    const n = this.n;
    const e = this.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
    const kpx = this.pxPerCell();
    const h = (CELL_H - 14) * kpx;
    const lift = 7 * kpx;
    const b = this.boxes;
    for (let i = 0; i < n; i++) {
      const x = this.fX[i];
      const y = this.fY[i];
      const z = this.fZ[i];
      const cw = e[3] * x + e[7] * y + e[11] * z + e[15];
      b.hidden[i] = 0;
      if (cw <= 1e-6) {
        b.hidden[i] = 1;
        b.rank[i] = Infinity;
        continue;
      }
      const sx = (((e[0] * x + e[4] * y + e[8] * z + e[12]) / cw + 1) / 2) * this.vw;
      const sy = ((1 - (e[1] * x + e[5] * y + e[9] * z + e[13]) / cw) / 2) * this.vh;
      const half = ((this.widths[this.fCell[i]] - 6) * kpx) / 2;
      b.x0[i] = sx - half;
      b.x1[i] = sx + half;
      b.y1[i] = sy - lift;
      b.y0[i] = sy - lift - h;
      // smaller is placed first: shown last frame, alive, near (view depth is negative, nearer is bigger)
      b.rank[i] = (this.shownLast[this.fCell[i]] ? 0 : 2e6) + (this.fState[i] !== TAG_LIVING ? 1e6 : 0) - this.fDepth[i];
    }
    declutter(n, b);
    for (let i = 0; i < n; i++) this.shownLast[this.fCell[i]] = this.hidden[i] ? 0 : 1;
  }

  dispose(): void {
    this.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.texture.dispose();
  }
}
