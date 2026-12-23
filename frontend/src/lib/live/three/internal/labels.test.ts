import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { cut, Labels, type LabelGrid } from './labels';

const GRID: LabelGrid = { x0: 0, z0: 0, sx: 1.2, sz: 1.2, cols: 26, rows: 12 };

// the test browser draws no pictures; the numbers are what is checked here
beforeEach(() => void vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null));

describe('a label on the floor', () => {
  it('is cut along the tiles it lies on: the parts fill it once, none reaches over a joint', () => {
    const parts = cut(GRID, 2, 10, 7.5, 10.75);
    let area = 0;
    let picture = 0;
    for (const c of parts) {
      area += c.w * c.h;
      picture += c.du * c.dv;
      expect(Math.floor((c.x - c.w / 2) / 1.2 + 1e-6)).toBe(c.col);
      expect(Math.ceil((c.x + c.w / 2) / 1.2 - 1e-6) - 1).toBe(c.col);
      expect(c.row).toBe(8);
    }
    expect(parts.map((c) => c.col)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(area).toBeCloseTo(5.5 * 0.75);
    expect(picture).toBeCloseTo(1);
  });

  it('gives no empty part where an edge lies on a joint, and nothing off the floor', () => {
    expect(cut(GRID, 1.2, 1.2, 3.6, 2.4).map((c) => [c.col, c.row])).toEqual([[1, 1], [2, 1]]);
    expect(cut(GRID, 40, 1, 42, 2)).toEqual([]);
  });

  it('moves each part with its tile and leaves the upright ones where they stand', () => {
    const spot = { letter: 'А', colour: '#ff6f61', width: 2.4, height: 1.2 };
    const labels = new Labels([{ ...spot, at: new THREE.Vector3(1.2, 0, 0.6), flat: true }, { ...spot, at: new THREE.Vector3(5, 4, -1), flat: false }], GRID, 0.4, 0);
    const tiles = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.Material(), GRID.cols * GRID.rows);
    const at = new THREE.Matrix4();
    for (let i = 0; i < tiles.count; i++) tiles.setMatrixAt(i, at.makeTranslation(((i % GRID.cols) + 0.5) * 1.2, -0.4, (Math.floor(i / GRID.cols) + 0.5) * 1.2));
    // the second tile has fallen three metres
    tiles.setMatrixAt(1, at.makeTranslation(1.8, -3.4, 0.6));
    labels.follow(tiles, new Float32Array(tiles.count), new THREE.Color('#000000'));
    const where = (i: number) => {
      labels.mesh.getMatrixAt(i, at);
      return new THREE.Vector3().setFromMatrixPosition(at).toArray();
    };
    expect(labels.mesh.count).toBe(3);
    expect(where(0)).toEqual([0.6, 0.03, 0.6].map((v) => expect.closeTo(v, 5)));
    expect(where(1)).toEqual([1.8, -2.97, 0.6].map((v) => expect.closeTo(v, 5)));
    expect(where(2)).toEqual([5, 4, -1].map((v) => expect.closeTo(v, 5)));
    labels.show(0, false);
    labels.follow(tiles, new Float32Array(tiles.count), new THREE.Color('#000000'));
    labels.mesh.getMatrixAt(0, at);
    expect(at.determinant()).toBe(0);
  });
});
