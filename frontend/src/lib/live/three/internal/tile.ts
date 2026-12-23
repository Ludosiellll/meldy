/**
 * One tile of the arena's floor: 20 triangles (it was 300, a rounded box with a bottom nobody sees). The bevel's
 * normals turn from up to sideways, so it is shaded as the round edge it stands for. Round the tile, at the foot of
 * the bevel, lies a plate a shade darker, as wide as the tile's place in the grid: it closes the gap to the next tile
 * (the pit shone through as broken black lines) and falls with the tile.
 */
import * as THREE from 'three';

/** How much of its place in the grid a tile covers, and its bevel against the shorter side. */
export const TILE_COVER = 0.95;
const BEVEL = 0.07;
/** A tile is this much narrower at its foot, against its depth. The projector's camera stands exactly over a joint: with
 *  upright walls it saw the two there edge-on, and slivers that thin got a wrong depth and showed through the stage. */
const UNDERCUT = 0.03;
/** The plate's colour against the tile's own: a soft shade between two tiles, not a line drawn round each. */
const PLATE = new THREE.Color(0.74, 0.64, 0.66);

type V3 = readonly [number, number, number];

/** The tile's middle is the origin, its top at `depth / 2`; `sx`, `sz` is its place in the grid, metres. */
export function tileGeometry(sx: number, sz: number, depth: number): THREE.BufferGeometry {
  const bevel = Math.min(sx, sz) * BEVEL;
  const x = (sx * TILE_COVER) / 2;
  const z = (sz * TILE_COVER) / 2;
  const top = depth / 2;
  const edge = top - bevel;
  const foot = depth * UNDERCUT;
  const position: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  /** Four corners, anticlockwise from outside; the first two share the normal `n0`, the last two `n1`. */
  const quad = (corners: readonly V3[], n0: V3, n1: V3, shade: THREE.Color | null) => {
    const at = position.length / 3;
    corners.forEach((c, i) => {
      position.push(...c);
      normal.push(...(i < 2 ? n0 : n1));
      color.push(...(shade ? [shade.r, shade.g, shade.b] : [1, 1, 1]));
    });
    index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  };
  const up: V3 = [0, 1, 0];
  const flat = (hx: number, hz: number, y: number): V3[] => [[-hx, y, hz], [hx, y, hz], [hx, y, -hz], [-hx, y, -hz]];
  quad(flat(x - bevel, z - bevel, top), up, up, null);
  // the four sides, each a bevel and a wall under it; `cx`, `cz` turn the front side's corners round the tile
  for (const [nx, nz] of [[0, 1], [1, 0], [0, -1], [-1, 0]] as const) {
    const out: V3 = [nx, 0, nz];
    const corner = (side: number, inset: number, y: number): V3 => [nx * (x - inset) + nz * side * (x - inset), y, nz * (z - inset) - nx * side * (z - inset)];
    quad([corner(-1, 0, edge), corner(1, 0, edge), corner(1, bevel, top), corner(-1, bevel, top)], out, up, null);
    quad([corner(-1, foot, -top), corner(1, foot, -top), corner(1, 0, edge), corner(-1, 0, edge)], out, out, null);
  }
  quad(flat(sx / 2, sz / 2, edge), up, up, PLATE);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.setIndex(index);
  return geometry;
}
