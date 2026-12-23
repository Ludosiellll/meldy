/**
 * The options' letters as plates standing in a world: over the gates of the track, on the wagons of the train. One
 * picture for all six, one draw call.
 */
import * as THREE from 'three';
import { FONT, roundRect } from '../internal/materials';
import { UNITS } from '../internal/crowd';

/** Most options a question has. */
export const LETTERS = 6;
const CELL = 256;
const COLS = 3;
const ROWS = LETTERS / COLS;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

export class Letters {
  readonly mesh: THREE.InstancedMesh;
  private readonly texture: THREE.CanvasTexture;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly geometry = new THREE.PlaneGeometry(1, 1);

  /** `size`: a plate's side, metres. */
  constructor(private readonly size: number) {
    const canvas = document.createElement('canvas');
    canvas.width = CELL * COLS;
    canvas.height = CELL * ROWS;
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    const cell = new Float32Array(LETTERS * 2);
    for (let i = 0; i < LETTERS; i++) cell.set([(i % COLS) / COLS, 1 - (Math.floor(i / COLS) + 1) / ROWS], i * 2);
    this.geometry.setAttribute('kitCell', new THREE.InstancedBufferAttribute(cell, 2));
    // a cut-out, not a see-through plate: it is sorted with the solid things and hides what is behind it
    this.material = new THREE.MeshBasicMaterial({ map: this.texture, alphaTest: 0.5, alphaToCoverage: true });
    this.material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 kitCell;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = kitCell + uv * vec2(${(1 / COLS).toFixed(6)}, ${(1 / ROWS).toFixed(6)});`);
    };
    this.material.customProgramCacheKey = () => 'meldy-letter';
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, LETTERS);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.name = 'letters';
  }

  lay(letters: readonly string[], colours: readonly string[]): void {
    this.mesh.count = Math.min(LETTERS, letters.length);
    const g = (this.texture.image as HTMLCanvasElement).getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, CELL * COLS, CELL * ROWS);
    g.font = `800 150px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    letters.slice(0, LETTERS).forEach((letter, i) => {
      const x = (i % COLS) * CELL;
      const y = Math.floor(i / COLS) * CELL;
      roundRect(g, x + 6, y + 6, CELL - 12, CELL - 12, 54);
      g.fillStyle = '#ffffff';
      g.fill();
      roundRect(g, x + 26, y + 26, CELL - 52, CELL - 52, 38);
      g.fillStyle = colours[i % colours.length];
      g.fill();
      g.fillStyle = '#ffffff';
      g.fillText(letter, x + CELL / 2, y + CELL / 2 + 10);
    });
    this.texture.needsUpdate = true;
  }

  /** The middle of a plate in map units, its scale and how far it leans back. */
  set(i: number, x: number, y: number, z: number, scale: number, lean = 0): void {
    _p.set(x / UNITS, z / UNITS, y / UNITS);
    _m.compose(_p, _q.setFromEuler(_e.set(-lean, 0, 0)), _s.setScalar(Math.max(1e-4, scale * this.size)));
    this.mesh.setMatrixAt(i, _m);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.dispose();
    this.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
}
