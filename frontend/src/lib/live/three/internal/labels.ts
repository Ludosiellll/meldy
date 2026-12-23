/**
 * The zones' labels: a white plate with the letter in its colour and the answer. One picture holds all of them, one
 * draw call shows them: upright on the signs behind the far zones, flat on the floor of the near ones.
 *
 * A flat plate is cut along the tiles it lies on, and each piece hangs on its tile: it trembles, tumbles and comes
 * back with it, so the floor breaks the label instead of cutting through a plate in the air.
 */
import * as THREE from 'three';
import { FONT, roundRect } from './materials';

const WIDTH = 1024;
const HEIGHT = 140;
/** Empty rows between two labels in the picture, so a small one far away does not pick up its neighbour. */
const GAP = 20;
/** Over the tile's top, metres. */
const LIFT = 0.03;

export interface LabelSpot {
  letter: string;
  colour: string;
  /** The label's middle, metres, and its size. */
  at: THREE.Vector3;
  width: number;
  height: number;
  flat: boolean;
}

/** The part of a flat label that lies on one tile. */
interface Piece {
  label: number;
  /** Index of its tile; −1: it does not move (an upright label). */
  tile: number;
  /** Where it lies against its tile (or in the world), with its size as the scale. */
  local: THREE.Matrix4;
}

/** The grid the floor's tiles lie on, metres; `cut` finds the cells a label covers. */
export interface LabelGrid {
  x0: number;
  z0: number;
  sx: number;
  sz: number;
  cols: number;
  rows: number;
}

/**
 * The cells of the grid under a rectangle (x0, z0, x1, z1 in metres) and the part of it in each: `col`, `row`, the
 * part's middle and size, and its place in the rectangle (`u`, `v`: 0…1 from its left and its far edge).
 */
export function cut(grid: LabelGrid, x0: number, z0: number, x1: number, z1: number): { col: number; row: number; x: number; z: number; w: number; h: number; u: number; v: number; du: number; dv: number }[] {
  const out = [];
  const first = (v: number, from: number, size: number) => Math.max(0, Math.floor((v - from) / size + 1e-6));
  const last = (v: number, from: number, size: number, n: number) => Math.min(n - 1, Math.ceil((v - from) / size - 1e-6) - 1);
  for (let row = first(z0, grid.z0, grid.sz); row <= last(z1, grid.z0, grid.sz, grid.rows); row++) {
    for (let col = first(x0, grid.x0, grid.sx); col <= last(x1, grid.x0, grid.sx, grid.cols); col++) {
      const l = Math.max(x0, grid.x0 + col * grid.sx);
      const r = Math.min(x1, grid.x0 + (col + 1) * grid.sx);
      const f = Math.max(z0, grid.z0 + row * grid.sz);
      const n = Math.min(z1, grid.z0 + (row + 1) * grid.sz);
      out.push({ col, row, x: (l + r) / 2, z: (f + n) / 2, w: r - l, h: n - f, u: (l - x0) / (x1 - x0), v: (f - z0) / (z1 - z0), du: (r - l) / (x1 - x0), dv: (n - f) / (z1 - z0) });
    }
  }
  return out;
}

const _m = new THREE.Matrix4();
const _tile = new THREE.Matrix4();
const _none = new THREE.Matrix4().makeScale(0, 0, 0);
const _flat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));

export class Labels {
  readonly mesh: THREE.InstancedMesh;
  private readonly texture: THREE.CanvasTexture;
  private readonly geometry: THREE.PlaneGeometry;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly pieces: Piece[] = [];
  private readonly texts: string[];
  private readonly shown: boolean[];

  /** `top`: the tiles' top over their middle, metres. */
  constructor(
    private readonly spots: readonly LabelSpot[],
    grid: LabelGrid,
    top: number,
    lean: number,
  ) {
    this.texts = spots.map(() => '');
    this.shown = spots.map(() => true);
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = Math.max(1, spots.length) * (HEIGHT + GAP);
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    const uv: number[] = [];
    const size = new THREE.Vector3();
    const place = new THREE.Vector3();
    spots.forEach((s, label) => {
      const v0 = 1 - (label * (HEIGHT + GAP) + HEIGHT) / canvas.height;
      const dv = HEIGHT / canvas.height;
      if (!s.flat) {
        const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(lean, 0, 0));
        this.pieces.push({ label, tile: -1, local: new THREE.Matrix4().compose(s.at, turn, size.set(s.width, s.height, 1)) });
        uv.push(0, v0, 1, dv);
        return;
      }
      for (const c of cut(grid, s.at.x - s.width / 2, s.at.z - s.height / 2, s.at.x + s.width / 2, s.at.z + s.height / 2)) {
        place.set(c.x - (grid.x0 + (c.col + 0.5) * grid.sx), top + LIFT, c.z - (grid.z0 + (c.row + 0.5) * grid.sz));
        this.pieces.push({ label, tile: c.row * grid.cols + c.col, local: new THREE.Matrix4().compose(place, _flat, size.set(c.w, c.h, 1)) });
        // the picture's top is the label's far edge
        uv.push(c.u, v0 + dv * (1 - c.v - c.dv), c.du, dv * c.dv);
      }
    });
    this.geometry = new THREE.PlaneGeometry(1, 1);
    this.geometry.setAttribute('kitPart', new THREE.InstancedBufferAttribute(new Float32Array(uv), 4));
    this.material = new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthWrite: false });
    this.material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 kitPart;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = kitPart.xy + uv * kitPart.zw;');
    };
    this.material.customProgramCacheKey = () => 'meldy-label';
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, Math.max(1, this.pieces.length));
    this.mesh.count = this.pieces.length;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    // before the characters' soft shadows and rings, which lie on it as on the floor
    this.mesh.renderOrder = 0.5;
    this.mesh.name = 'labels';
    const white = new THREE.Color('#ffffff');
    this.pieces.forEach((_p, i) => this.mesh.setColorAt(i, white));
    spots.forEach((_s, i) => this.draw(i));
  }

  setText(label: number, text: string): void {
    if (this.texts[label] === text) return;
    this.texts[label] = text;
    this.draw(label);
  }

  show(label: number, on: boolean): void {
    this.shown[label] = on;
  }

  /** The pieces where their tiles are now: `tiles` holds a matrix and a tint (how far into the dark) for each tile. */
  follow(tiles: THREE.InstancedMesh, dark: Float32Array, pit: THREE.Color): void {
    const colours = this.mesh.instanceColor?.array as Float32Array;
    this.pieces.forEach((p, i) => {
      if (!this.shown[p.label]) _m.copy(_none);
      else if (p.tile < 0) _m.copy(p.local);
      else _m.multiplyMatrices(_tile.fromArray(tiles.instanceMatrix.array, p.tile * 16), p.local);
      this.mesh.setMatrixAt(i, _m);
      const k = p.tile < 0 ? 0 : dark[p.tile];
      colours[i * 3] = 1 + (pit.r - 1) * k;
      colours[i * 3 + 1] = 1 + (pit.g - 1) * k;
      colours[i * 3 + 2] = 1 + (pit.b - 1) * k;
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  private draw(label: number): void {
    const { letter, colour } = this.spots[label];
    const g = (this.texture.image as HTMLCanvasElement).getContext('2d');
    if (!g) return;
    g.save();
    g.translate(0, label * (HEIGHT + GAP));
    g.clearRect(0, 0, WIDTH, HEIGHT);
    const text = this.texts[label].trim();
    let right = 140;
    let font = 70;
    if (text) {
      g.font = `800 ${font}px ${FONT}`;
      const tw = g.measureText(text).width;
      if (tw > WIDTH - 200) {
        font = Math.max(36, Math.floor((font * (WIDTH - 200)) / tw));
        g.font = `800 ${font}px ${FONT}`;
      }
      right = Math.min(WIDTH - 4, 156 + Math.min(WIDTH - 200, g.measureText(text).width) + 40);
    }
    const x0 = text ? 4 : 0;
    roundRect(g, x0, 4, right - x0, HEIGHT - 8, 34);
    g.fillStyle = 'rgba(255, 255, 255, 0.94)';
    g.fill();
    roundRect(g, x0 + 18, 18, 104, 104, 24);
    g.fillStyle = colour;
    g.fill();
    g.fillStyle = '#ffffff';
    g.font = `800 76px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(letter, x0 + 70, 74);
    if (text) {
      g.fillStyle = '#1d1b2e';
      g.textAlign = 'left';
      g.font = `800 ${font}px ${FONT}`;
      g.fillText(text, 156, 74, WIDTH - 200);
    }
    g.restore();
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.dispose();
    this.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
}
