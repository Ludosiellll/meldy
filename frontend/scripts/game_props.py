"""Packs the things that stand in the movement games' worlds: one file for the obstacle track, one for the snow yard.

    MESHOPTIMIZER=<dir> python3 -I frontend/scripts/game_props.py <dir with the packs>

The folder holds the downloads under these names (all CC0, sources and quotes in frontend/public/game/LICENSES.md):
platformer/ (KayKit Platformer Pack), minigame/ (KayKit Mini-Game Variety Pack), forest/ (KayKit Forest Nature Pack),
holiday/ (KayKit Holiday Bits), kenney/ (Kenney Holiday Kit): each the folder where that pack's glTF files lie. They are
read as data only; run with `python3 -I`. Needs numpy and pillow, and node with meshoptimizer 1.3 (game-simplify.mjs says
where to put it).

What it writes: props-track-<hash> and props-snow-<hash> (.gltf, .bin, .png) and src/lib/live/three/props.gen.ts. A world
is one material and one 256 px picture, so every kind of thing is one instanced draw call. Each thing is one mesh, in
metres, standing where its row in PROPS says, with two columns of its own beside position, normal and uv:
- `_TINT`: 1 where the colour of the answer goes. The picture is light grey to white there;
- `_SMOOTH`: the normal averaged over all vertices of a place, so that the dark hull of a hard edge has no gaps.

The packs colour a model by pointing it at cells of a picture, each a gradient from top to bottom. Only the cells in use
are taken over, each as a column 16 px wide: hence one picture for four packs.
"""

import io
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))  # -I leaves the script's own folder out
from game_gltf import (
    BYTE,
    KIT,
    UBYTE,
    VERTICES,
    Mesh,
    Source,
    Writer,
    finish,
    hashed,
    simplify,
    unit,
    write_out,
)

CREDIT = 'Models by Kay Lousberg (kaylousberg.com) and Kenney (kenney.nl), CC0 1.0 (frontend/public/game/LICENSES.md)'
STALE = re.compile(r'^props-(track|snow)-[0-9a-f]{10}\.(gltf|bin|png)$')
SIDE, COLUMN, ROWS = 256, 16, 2  # the atlas: 16 columns of 16 px in two rows of 128
TINTED = 'tint'                  # the cell of whatever takes the answer's colour
CELLS = {'platformer': (8, 4), 'forest': (8, 4), 'holiday': (8, 4), 'kenney': (16, 4)}  # cells across and down a pack's picture


def turned(m):
    """A quarter turn about y: what looks along +z looks along -x, what lies along z lies along x."""
    return m.moved(np.array([[0, 0, -1, 0], [0, 1, 0, 0], [1, 0, 0, 0], [0, 0, 0, 1]], float))


def scaled(m, x, y=None, z=None):
    return m.moved(np.diag([x, y or x, z or x, 1.0]))


def centred(m):
    """The middle of its plan at the origin."""
    low, high = m.pos.min(0), m.pos.max(0)
    return m.moved(np.array([[1, 0, 0, -(low[0] + high[0]) / 2], [0, 1, 0, 0], [0, 0, 1, -(low[2] + high[2]) / 2], [0, 0, 0, 1]]))


# The wagon's tub inside, metres above its pivot: its floor, and where a full load has its foot, 0.3 m under the rim.
TUB_FLOOR, TUB_FULL, TUB_TAPER = 1.38, 2.3, 0.78


def wagon(m, length):
    """The tender `length` metres long. Its wheels, axles and the arches over them only move apart: stretched, they would
    be oval. The tub and the frame take the whole stretch."""
    tall, deep = 2.6 / np.ptp(m.pos[:, 1]), 2.9 / np.ptp(m.pos[:, 0])
    long = length / np.ptp(m.pos[:, 2])
    pos = m.pos.copy()
    for v in pieces(m):
        z = m.pos[v, 2]
        middle = (z.min() + z.max()) / 2
        rigid = np.ptp(z) < 0.2
        pos[v, 2] = middle * long + (z - middle) * tall if rigid else z * long
    m = Mesh(m.index, **{**m.columns, 'pos': pos * [deep, tall, 1]})
    m.columns['nrm'] = unit(m.nrm / [deep, tall, long])
    return turned(m)


def load(pile, length):
    """Snow for the tub of a wagon `length` metres long: a slab that fills it from side to side, the pile on top. It fits
    at TUB_FULL; the tub narrows to TUB_TAPER of that at its floor."""
    a, b = length * 0.383, 0.98
    c = 0.22  # the corners cut off, as the tub's are rounded
    ring = np.array([(a - c, b), (a, b - c), (a, c - b), (a - c, -b), (c - a, -b), (-a, c - b), (-a, b - c), (c - a, b)])
    pos, nrm = [], []

    def flat(*corners):
        n = unit(np.cross(corners[1] - corners[0], corners[2] - corners[0])[None])[0]
        for k in range(1, len(corners) - 1):
            pos.extend((corners[0], corners[k], corners[k + 1]))
            nrm.extend((n, n, n))

    low = np.c_[ring[:, 0], np.zeros(8), ring[:, 1]]
    high = np.c_[ring[:, 0] * 0.93, np.full(8, 0.22), ring[:, 1] * 0.88]
    for k in range(8):
        flat(low[k], low[(k + 1) % 8], high[(k + 1) % 8], high[k])
    flat(*high)
    slab = Mesh(np.arange(len(pos)), pos=np.array(pos), nrm=np.array(nrm), uv=np.zeros((len(pos), 2)), cell=np.full(len(pos), pile.cell[0]))
    # the slab in the colour of the pile at half its height
    slab.columns['uv'][:, 1] = np.where(slab.pos[:, 1] > 0.1, np.median(pile.uv[:, 1]), pile.uv[:, 1].max())
    top = scaled(turned(centred(pile)), 1.72 * a, 2.4, 1.8 * b)
    top = top.moved(np.array([[1, 0, 0, 0], [0, 1, 0, 0.16], [0, 0, 1, 0], [0, 0, 0, 1]], float))
    return Mesh.joined([slab, top])


def heap(pile):
    """Snow over a pupil up to the neck, 1.2 m: five round lumps in the pile's white. The pile itself stretched to that
    height has flat tops and looks like rock."""
    lumps = []
    for x, z, wide, tall, sides in ((0, 0, 0.98, 1.2, 10), (-0.62, 0.42, 0.6, 0.62, 8), (0.62, 0.36, 0.56, 0.74, 8),
                                    (0.3, -0.62, 0.56, 0.8, 8), (-0.5, -0.5, 0.6, 0.5, 8)):
        rings = [(np.cos(e), np.sin(e)) for e in np.radians((0, 32, 62))]
        turn = np.arange(sides) / sides * 2 * np.pi + x  # no two lumps with their edges in line
        ball = np.array([(r * np.sin(t), y, r * np.cos(t)) for r, y in rings for t in turn] + [(0, 1, 0)])
        index = []
        for k in range(sides):
            n = (k + 1) % sides
            for low in (0, sides):
                index += [(low + k, low + n, low + sides + n), (low + k, low + sides + n, low + sides + k)]
            index.append((2 * sides + k, 2 * sides + n, 3 * sides))
        pos = ball * [wide, tall, wide] + [x, 0, z]
        lumps.append(Mesh(index, pos=pos, nrm=unit(ball / [wide, tall, wide])))
    m = Mesh.joined(lumps)
    foot, top = pile.uv[:, 1].max(), pile.uv[:, 1].min()
    m.columns.update(uv=np.c_[np.zeros(len(m.pos)), foot + (top - foot) * m.pos[:, 1] / 1.2], cell=np.full(len(m.pos), pile.cell[0]))
    return m


def pieces(m):
    """The numbers of the vertices of each loose piece of a mesh."""
    _, at = np.unique(np.round(m.pos, 5), axis=0, return_inverse=True)
    at = at.reshape(-1)
    of = np.arange(at.max() + 1)
    corners = at[m.index]
    while True:
        low = of[corners].min(1)
        new = of.copy()
        for k in range(3):
            np.minimum.at(new, corners[:, k], low)
        if (new == of).all():
            break
        of = new
    piece = of[at]
    return [np.flatnonzero(piece == p) for p in np.unique(piece)]


FIR = 2.6
WHEELS = ('holiday', 6, 2)  # the red cell, which only wheels have
# id: (world, pack, file, how it is placed, tinted cells, colour of the tinted part if a place names none, share of the
# triangles kept; for the train the share of its wheels too: a wheel that loses as much as a box is a pentagon)
PROPS = {
    'arch': ('track', 'platformer', 'blue/arch_blue.gltf', None, [(0, 3)], '#29a8e0', 0.45),
    'arch-wide': ('track', 'platformer', 'blue/arch_wide_blue.gltf', None, [(0, 3)], '#29a8e0', 0.45),
    'swiper': ('track', 'minigame', 'swiperDouble_teamYellow.gltf.glb', lambda m: scaled(turned(m), 1.25), ['Yellow'], '#ffc531', 0.45),
    'ball': ('track', 'platformer', 'yellow/ball_yellow.gltf', lambda m: scaled(m, 1.56), [(2, 3)], '#fdce62', 0.7),
    'railing': ('track', 'platformer', 'blue/railing_straight_padded_blue.gltf', centred, [(0, 3)], '#29a8e0', 0.55),
    'flag': ('track', 'platformer', 'red/flag_C_red.gltf', turned, [(1, 3)], '#ec5d5f', 0.5),
    'tree-round': ('track', 'forest', 'Tree_1_A_Color1.gltf', None, [], None, 0.45),
    'tree-tall': ('track', 'forest', 'Tree_2_C_Color1.gltf', None, [], None, 0.4),
    'tree-pine': ('track', 'forest', 'Tree_4_A_Color1.gltf', None, [], None, 0.5),
    'rock': ('track', 'forest', 'Rock_2_E_Color1.gltf', centred, [], None, 0.4),
    'bush': ('track', 'forest', 'Bush_1_E_Color1.gltf', centred, [], None, 0.35),
    'wagon': ('snow', 'holiday', 'train_tender_empty.gltf', lambda m: wagon(m, 5.2), [(0, 1)], '#00a75c', (0.5, 0.75)),
    'wagon-short': ('snow', 'holiday', 'train_tender_empty.gltf', lambda m: wagon(m, 3.5), [(0, 1)], '#00a75c', (0.5, 0.75)),
    'load': ('snow', 'kenney', 'snow-pile.glb', lambda m: load(m, 5.2), [], None, 1),
    'load-short': ('snow', 'kenney', 'snow-pile.glb', lambda m: load(m, 3.5), [], None, 1),
    'loco': ('snow', 'holiday', 'train_locomotive.gltf', lambda m: turned(scaled(m, 5.7)), [], None, (0.55, 0.65)),
    'rails': ('snow', 'holiday', 'tracks_straight.gltf', lambda m: turned(scaled(m, 5.82, 3, 2.9)), [], None, 1),
    'wall': ('snow', 'platformer', 'neutral/barrier_4x1x1.gltf', None, [], None, 1),
    'snowball': ('snow', 'holiday', 'snowball.gltf', lambda m: scaled(m, 2), [], None, 1),
    'snowman': ('snow', 'holiday', 'snowman_A.gltf', None, [], None, 0.5),
    'snowman-hat': ('snow', 'holiday', 'snowman_B.gltf', lambda m: scaled(m, 2), [], None, 0.45),
    'lantern': ('snow', 'holiday', 'lantern.gltf', None, [], None, 0.8),
    'fir-a': ('snow', 'kenney', 'tree-snow-a.glb', lambda m: scaled(m, FIR), [], None, 1),
    'fir-b': ('snow', 'kenney', 'tree-snow-b.glb', lambda m: scaled(m, FIR), [], None, 1),
    'heap': ('snow', 'kenney', 'snow-pile.glb', heap, [], None, 1),
    'bank': ('snow', 'kenney', 'snow-bunker.glb', lambda m: scaled(centred(m), 2.2), [], None, 1),
}


class Atlas:
    """The columns a world uses, in the order they were asked for."""

    def __init__(self):
        self.columns, self.strips = {}, []

    def column(self, key, strip):
        """`strip`: colours from top to bottom, (n, 3), 0-255."""
        if key not in self.columns:
            self.columns[key] = len(self.strips)
            n = SIDE // ROWS
            at = (np.arange(n) + 0.5) / n * len(strip) - 0.5
            self.strips.append(np.stack([np.interp(at, np.arange(len(strip)), strip[:, k]) for k in range(3)], 1))
            if len(self.strips) > SIDE // COLUMN * ROWS:
                raise SystemExit('the atlas is full')
        return self.columns[key]

    def uv(self, column, v):
        """Places in the atlas: the middle of each vertex's column, `v` 0-1 down it, half a pixel clear of its ends."""
        n = SIDE // ROWS
        row, x = column // (SIDE // COLUMN), column % (SIDE // COLUMN)
        return np.stack([(x + 0.5) * COLUMN / SIDE, (row * n + np.clip(v * n, 0.5, n - 0.5)) / SIDE], 1)

    def png(self):
        a = np.zeros((SIDE, SIDE, 3))
        n = SIDE // ROWS
        for i, strip in enumerate(self.strips):
            row, x = i // (SIDE // COLUMN), i % (SIDE // COLUMN)
            a[row * n:(row + 1) * n, x * COLUMN:(x + 1) * COLUMN] = strip[:, None]
        out = io.BytesIO()
        Image.fromarray(np.round(a).astype('u1')).save(out, 'PNG', optimize=True)
        return out.getvalue()


def picture(src, texture):
    data = src.image(src.json['textures'][texture['index']]['source'])
    return np.asarray(Image.open(io.BytesIO(data)).convert('RGB'), float)


def srgb(linear):
    c = np.asarray(linear, float)
    return 255 * np.where(c <= 0.0031308, 12.92 * c, 1.055 * np.clip(c, 0, None) ** (1 / 2.4) - 0.055)


def read(path, pack, tinted, atlas):
    """The model as one mesh; `cell` is the atlas column of every vertex, `uv` its place down that column."""
    src = Source(path)
    g, worlds, out = src.json, src.worlds(), []
    grey = np.linspace(1, 0.82, 32)[:, None] * [255, 255, 255]
    for i, node in enumerate(g['nodes']):
        for pr in g['meshes'][node['mesh']]['primitives'] if 'mesh' in node else []:
            at, material = pr['attributes'], g['materials'][pr['material']]
            look = material.get('pbrMetallicRoughness', {})
            index, pos = src.accessor(pr['indices']).reshape(-1, 3), src.accessor(at['POSITION'])
            uv, cell = np.zeros((len(pos), 2)), np.zeros(len(pos), int)
            if 'baseColorTexture' not in look:
                name = material['name']
                colour = srgb(look.get('baseColorFactor', [1, 1, 1])[:3])
                cell[:] = atlas.column(TINTED, grey) if name in tinted else atlas.column((pack, name), colour[None].repeat(2, 0))
            else:
                across, down = CELLS[pack]
                full = src.accessor(at['TEXCOORD_0'])
                image = picture(src, look['baseColorTexture'])
                # the lamp's glass shines in the source; without a light of its own it is painted as bright as it looks
                glow = picture(src, material['emissiveTexture']) if 'emissiveTexture' in material else 0
                h, w = image.shape[:2]
                cells = np.floor(full[index].mean(1) * [across, down]).astype(int)
                owner = np.full((len(pos), 2), -1)
                for k in range(3):
                    owner[index[:, k]] = cells
                if (owner[index] != cells[:, None]).any():
                    raise SystemExit(f'{path}: a vertex shared by two cells')
                for c in np.unique(cells, axis=0):
                    x, y = int((c[0] + 0.5) * w / across), int(c[1] * h / down)
                    strip = np.clip(image + glow, 0, 255)[y:y + h // down, x]
                    mine = (owner == c).all(1)
                    key = (pack, *c, bool(np.any(glow)))
                    cell[mine] = atlas.column(TINTED, grey) if tuple(c) in tinted else atlas.column(key, strip)
                    uv[mine, 1] = full[mine, 1] * down - c[1]
            out.append(Mesh(index, pos=pos, nrm=src.accessor(at['NORMAL']), uv=uv, cell=cell).moved(worlds[i]))
    return Mesh.joined(out)


def shares(m, keep, atlas):
    """The parts to simplify each by itself: all of it, or the wheels and the rest."""
    if not isinstance(keep, tuple):
        return [(np.arange(len(m.index)), keep)]
    red = atlas.columns[(*WHEELS, False)]
    wheel = np.zeros(len(m.pos), bool)
    for v in pieces(m):
        wheel[v] = (m.cell[v] == red).any()
    wheel = wheel[m.index[:, 0]]
    return [(~wheel, keep[0]), (wheel, keep[1])]


def world_file(world, packs):
    atlas, w, meshes, rows = Atlas(), Writer(), [], {}
    for name, (of, pack, file, place, tinted, tint, keep) in PROPS.items():
        if of != world:
            continue
        m = read(packs / pack / file, pack, tinted, atlas)
        before = len(m.index)
        m = place(m) if place else m
        size = np.ptp(m.pos, axis=0)
        m.columns['nrm'] = np.round(m.nrm * 127) / 127  # as the file will have it: more vertices are one
        m = m.welded('pos', 'nrm', 'uv', 'cell')
        colour = np.eye(m.cell.max() + 1)[m.cell]  # a triangle must not take a neighbour's colour
        m = simplify(m, shares(m, keep, atlas), [(m.nrm, 0.3), (m.uv[:, 1:], 0.6), (colour, 1.0)])
        smooth = m.smooth_normals('pos')
        mark = (m.cell == atlas.columns.get(TINTED, -1)).astype(float)
        meshes.append({'name': name, 'primitives': [{'attributes': {
            'POSITION': w.position(m.pos), 'NORMAL': w.normal(m.nrm), 'TEXCOORD_0': w.uv(atlas.uv(m.cell, m.uv[:, 1])),
            '_TINT': w.add(mark, UBYTE, True, target=VERTICES), '_SMOOTH': w.add(smooth, BYTE, True, target=VERTICES)},
            'indices': w.triangles(m.index), 'material': 0}]})
        rows[name] = (world, size, len(m.index), tint)
        print(f'{name}: {before} triangles -> {len(m.index)} ({len(m.pos)} vertices), {size[0]:.2f} x {size[1]:.2f} x {size[2]:.2f} m')
    image = atlas.png()
    uri = hashed(f'props-{world}', image, 'png')
    n = len(meshes)
    file, files = finish(f'props-{world}', CREDIT, {
        'scenes': [{'nodes': list(range(n))}], 'nodes': [{'name': m['name'], 'mesh': i} for i, m in enumerate(meshes)], 'meshes': meshes,
        'materials': [{'name': world, 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0}}],
        'textures': [{'source': 0, 'sampler': 0}], 'images': [{'uri': uri, 'mimeType': 'image/png'}],
        'samplers': [{'magFilter': 9729, 'minFilter': 9729, 'wrapS': 33071, 'wrapT': 33071}]}, w)
    files[uri] = image
    print(f'{world}: {len(atlas.strips)} colours, {sum(map(len, files.values())) / 1024:.1f} KB')
    return file, files, rows


def main():
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    packs, files, names, rows = Path(sys.argv[1]), {}, {}, {}
    for world in ('track', 'snow'):
        names[world], made, some = world_file(world, packs)
        files.update(made)
        rows.update(some)
    write_out(files, STALE)
    lines = ''.join(
        f"  {name if name.isalnum() else repr(name)}: {{ set: '{world}', size: [{', '.join(f'{v:g}' for v in np.round(size, 2))}], tris: {tris}"
        + (f", tint: '{tint}'" if tint else '') + ' },\n' for name, (world, size, tris, tint) in rows.items())
    (KIT / 'props.gen.ts').write_text(f'''\
// Generated by frontend/scripts/game_props.py: do not edit. The file names carry a hash of their content.
/** One file per world: a node for every prop, all in one material with one picture. */
export const PROP_FILES = {{ track: '{names["track"]}', snow: '{names["snow"]}' }} as const;
export interface PropInfo {{
  readonly set: 'track' | 'snow';
  /** Width x, height y, depth z in metres at scale 1. */
  readonly size: readonly [number, number, number];
  readonly tris: number;
  /** Colour of the tinted part when a place gives none; absent: the prop has no tinted part. */
  readonly tint?: string;
}}
export const PROPS = {{
{lines}}} as const satisfies Record<string, PropInfo>;
export type PropName = keyof typeof PROPS;
/** Where `load` goes in `wagon` (`load-short` in `wagon-short`), metres above the wagon's pivot: at `full` with scale 1,
 * at the tub's `floor` with scale `taper`, between them in proportion; an empty wagon has no load. */
export const TUB = {{ floor: {TUB_FLOOR}, full: {TUB_FULL}, taper: {TUB_TAPER} }} as const;
''', encoding='utf-8')


if __name__ == '__main__':
    main()
