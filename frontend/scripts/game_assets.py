"""Trims the KayKit characters into the files the movement games ship (frontend/public/game/).

    MESHOPTIMIZER=<dir> python3 -I frontend/scripts/game_assets.py <KayKit Adventurers dir> <KayKit Skeletons dir>

The first folder holds Knight.glb, Mage.glb, Barbarian.glb, Rogue.glb and Rogue_Hooded.glb from
https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 (Characters/gltf); the second
Skeleton_Warrior.glb from https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0. Both CC0
(frontend/public/game/LICENSES.md). The downloads are read as data only; run with `python3 -I`. Needs numpy, and node
with meshoptimizer 1.3 (game-simplify.mjs says where to put it).

What it writes, every name carrying a hash of its content (the files can be cached for a year):
- one glTF per body: `body`, the six skinned parts, the cape and the body's own hat as one mesh in bind space with at
  most two bones a vertex, no weapons; `outline`, the same surface welded, for the dark hull. 40 players on a weak
  graphics chip are vertex work, so both are simplified: the face and the hat a little, the rest a lot;
- kaykit-anims: the rig and the player clips, shared by all five bodies (their clips and rest poses are the same data);
- kaykit-skeleton: the boss in one mesh with its 7 clips, and its outline;
- src/lib/live/three/crew.gen.ts: the file names, and what the kit has to know about the bodies.

Sizes are cut without changing the look: normals as bytes, texture coordinates as 16-bit (KHR_mesh_quantization),
rotations as 16-bit, a key track that never changes kept as one key, or as none when it says what the rest pose says.
"""

import re
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))  # -I leaves the script's own folder out
from game_gltf import (
    FLOAT,
    KIT,
    SHORT,
    UBYTE,
    VERTICES,
    Mesh,
    Source,
    Writer,
    finish,
    hashed,
    simplify,
    write_out,
)

BODIES = [  # (id in the kit, source file, prefix of the kept mesh nodes, share of the own hat's triangles kept)
    ('knight', 'Knight.glb', 'Knight', 0.8),  # with less, the head comes through the back of the helmet
    ('mage', 'Mage.glb', 'Mage', 0.8),
    ('barbarian', 'Barbarian.glb', 'Barbarian', 0.7),
    ('rogue', 'Rogue.glb', 'Rogue', 1),
    ('hooded', 'Rogue_Hooded.glb', 'Rogue', 1),
]
PARTS = r'^%s_(ArmLeft|ArmRight|Body|Head|Head_Hooded|LegLeft|LegRight|Cape|Hat|Helmet)$'
# The clips of the Adventurers, and two more that only the Skeletons pack has (the rig is the same).
PLAYER_CLIPS = ['Idle', 'Running_A', 'Jump_Full_Short', 'Jump_Idle', 'Cheer', 'Hit_B', 'Death_A', 'Interact',
                'Running_B', 'Jump_Land', 'Lie_StandUp', 'Unarmed_Idle', 'Throw', 'Hit_A']
PLAYER_CLIPS_OF_SKELETONS = ['Running_C', 'Taunt']
BOSS_CLIPS = ['Idle_Combat', 'Taunt', 'Taunt_Longer', '1H_Melee_Attack_Jump_Chop', 'Death_C_Skeletons',
              'Death_C_Skeletons_Resurrect', 'Running_C']
# Bones that move a vertex of a body: the columns of the pose texture. The other 21 of the rig are its root, the hands'
# slots and helpers of the animator.
JOINTS = ['hips', 'spine', 'chest', 'upperarm.l', 'lowerarm.l', 'wrist.l', 'hand.l', 'upperarm.r', 'lowerarm.r', 'wrist.r',
          'hand.r', 'head', 'upperleg.l', 'lowerleg.l', 'foot.l', 'toes.l', 'upperleg.r', 'lowerleg.r', 'foot.r', 'toes.r']
# Shares of the triangles kept: most of the hat and the head, which is what the class looks at.
KEEP_HEAD, KEEP_REST = 0.5, 0.33
# Of the light body once more, but for the hat and the cape: the hull shows as a line only. A cape is so thin that a hull
# simplified apart from it comes out through it.
KEEP_OUTLINE = 0.72
KEEP_BOSS_OUTLINE = 0.4  # the boss is drawn whole, its hull is not looked at
# Head top of every body, metres, and the head width the hats are made for (bodies.ts, accessories.ts).
BODY_HEIGHT, HAT_WIDTH, HAT_SINK = 2.2, 0.62, 0.06
CREDIT = 'KayKit by Kay Lousberg, CC0 1.0 (frontend/public/game/LICENSES.md)'
STALE = re.compile(r'^kaykit-.+-[0-9a-f]{10}\.(gltf|bin|png)$')


def parts_of(src, keep):
    """The kept meshes in bind space, each vertex with its bones and weights over the rig: [(node name, material, mesh)]."""
    g = src.json
    skin = g['skins'][0]
    inverse = src.accessor(skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
    worlds, parents = src.worlds(), src.parents()
    out = []
    for i, node in enumerate(g['nodes']):
        if 'mesh' not in node or not re.search(keep, node.get('name', '')):
            continue
        for pr in g['meshes'][node['mesh']]['primitives']:
            at = pr['attributes']
            uv = src.accessor(at['TEXCOORD_0'])
            mesh = Mesh(src.accessor(pr['indices']), pos=src.accessor(at['POSITION']), nrm=src.accessor(at['NORMAL']), uv=uv)
            if 'JOINTS_0' in at:
                joints, weights = src.accessor(at['JOINTS_0']), src.accessor(at['WEIGHTS_0']).astype(float)
            else:
                # a rigid part (cape, hat) hangs on a bone: in bind space it is where that bone puts it at rest
                p = parents[i]
                while p not in skin['joints']:
                    p = parents[p]
                j = skin['joints'].index(p)
                mesh = mesh.moved(np.linalg.inv(inverse[j]) @ np.linalg.inv(worlds[p]) @ worlds[i])
                joints, weights = np.zeros((len(mesh.pos), 4), int), np.zeros((len(mesh.pos), 4))
                joints[:, 0], weights[:, 0] = j, 1
            mesh.columns.update(joints=joints, weights=weights / weights.sum(1, keepdims=True))
            out.append((node['name'], g['materials'][pr['material']]['name'], mesh))
    return out


def one_u_a_cell(mesh):
    """The KayKit pictures are 8 × 4 cells, each a gradient from top to bottom: across a cell nothing changes. So all
    its corners can share one u, and vertices that a uv seam held apart become one."""
    cell = np.floor(mesh.uv[mesh.index].mean(1)[:, 0] * 8)
    u = np.empty(len(mesh.pos))
    u[mesh.index] = ((cell + 0.5) / 8)[:, None]
    mesh.columns['uv'] = np.stack([u, mesh.uv[:, 1]], 1)
    return mesh


def two_bones(mesh, names):
    """Bones [a, b] by their place in JOINTS and the weight of a in 255ths, the two heaviest of the vertex's four."""
    order = np.argsort(-mesh.weights, axis=1, kind='stable')[:, :2]
    w = np.take_along_axis(mesh.weights, order, 1)
    j = np.array([JOINTS.index(n) if n in JOINTS else -1 for n in names])[np.take_along_axis(mesh.joints, order, 1)]
    j[w[:, 1] == 0, 1] = j[w[:, 1] == 0, 0]
    if (j < 0).any():
        raise SystemExit('a vertex on a bone outside JOINTS')
    a = np.round(255 * w[:, 0] / w.sum(1)).astype(int)
    mesh.columns['bones'] = np.stack([j[:, 0], j[:, 1], a], 1)
    # what two bones do to a vertex, as a place between them: a triangle must not grow across a joint
    at = np.array([REST[n] for n in JOINTS])
    mesh.columns['bend'] = at[j[:, 0]] * (a / 255)[:, None] + at[j[:, 1]] * (1 - a / 255)[:, None]
    del mesh.columns['joints'], mesh.columns['weights']
    return mesh


REST = {}  # bone -> its place at rest, filled from the first body: the same for all


def body_file(body, src, prefix, keep_hat):
    g = src.json
    names = [g['nodes'][n]['name'] for n in g['skins'][0]['joints']]
    if not REST:
        worlds = src.worlds()
        REST.update({g['nodes'][n]['name']: worlds[n][:3, 3] for n in g['skins'][0]['joints']})
    parts = [(name, two_bones(one_u_a_cell(m), names)) for name, _, m in parts_of(src, PARTS % prefix)]
    is_hat = [bool(re.search(r'_(Hat|Helmet)$', name)) for name, _ in parts]
    is_head = ['_Head' in name for name, _ in parts]
    is_cape = [name.endswith('_Cape') for name, _ in parts]
    fit = fit_of(parts, is_head)
    for (_, m), hat in zip(parts, is_hat):
        m.columns['hat'] = np.full(len(m.pos), int(hat))
    joined = Mesh.joined([m for _, m in parts])
    of = np.repeat(np.arange(len(parts)), [len(m.index) for _, m in parts])
    group = np.select([np.array(is_hat)[of], np.array(is_cape)[of], np.array(is_head)[of]], [0, 1, 2], 3)
    joined.columns['group'] = np.empty(len(joined.pos), int)
    joined.columns['group'][joined.index] = group[:, None]
    full = joined.welded('pos', 'nrm', 'uv', 'bones', 'hat', 'group')
    group = full.group[full.index[:, 0]]
    light = simplify(full, [(group == k, keep) for k, keep in enumerate((keep_hat, KEEP_REST, KEEP_HEAD, KEEP_REST))],
                     [(full.nrm, 0.15), (full.uv, 3), (full.bend, 0.5)])
    # the hull comes from the light body itself: simplified apart from it, it would stick out of it
    light.columns['smooth'] = light.smooth_normals('pos', 'hat')
    hull = Mesh(light.index, pos=light.pos, nrm=light.smooth, bones=light.bones, bend=light.bend, hat=light.hat, group=light.group).welded('pos', 'hat')
    group = hull.group[hull.index[:, 0]]
    hull = simplify(hull, [(group < 2, 1), (group > 1, KEEP_OUTLINE)], [(hull.bend, 0.5)])

    w = Writer()
    image = src.image(0)
    # both rogues wear one picture: one name, one download
    picture = hashed(f'kaykit-{"rogue" if body == "hooded" else body}', image, 'png')
    meshes = [{'name': 'body', 'primitives': [{'attributes': {
        'POSITION': w.position(light.pos), 'NORMAL': w.normal(light.nrm), 'TEXCOORD_0': w.uv(light.uv),
        '_BONES': w.add(np.c_[light.bones, light.hat], UBYTE, target=VERTICES)}, 'indices': w.triangles(light.index), 'material': 0}]},
        {'name': 'outline', 'primitives': [{'attributes': {
            'POSITION': w.position(hull.pos), 'NORMAL': w.normal(hull.nrm),
            '_BONES': w.add(np.c_[hull.bones, hull.hat], UBYTE, target=VERTICES)}, 'indices': w.triangles(hull.index)}]}]
    name, files = finish(f'kaykit-{body}', CREDIT, {
        'scenes': [{'nodes': [0, 1]}], 'nodes': [{'name': 'body', 'mesh': 0}, {'name': 'outline', 'mesh': 1}], 'meshes': meshes,
        **picture_of(picture, body)}, w)
    files[picture] = image
    print(f'{body}: {len(joined.index)} triangles -> body {len(light.index)} ({len(light.pos)} vertices), outline {len(hull.index)} ({len(hull.pos)})')
    return name, files, fit


def picture_of(uri, name):
    """Material 0 with one picture beside the file."""
    return {'materials': [{'name': name, 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0}}],
            'textures': [{'source': 0, 'sampler': 0}], 'images': [{'uri': uri, 'mimeType': 'image/png'}],
            'samplers': [{'magFilter': 9729, 'minFilter': 9729, 'wrapS': 33071, 'wrapT': 33071}]}


def fit_of(parts, is_head):
    """Size, lift and the hats' place, measured on the full model: the light one must not move them."""
    head = np.concatenate([m.pos for (_, m), h in zip(parts, is_head) if h])
    low, top = min(m.pos[:, 1].min() for _, m in parts), head[:, 1].max()
    scale = BODY_HEIGHT / (top - low)
    x, _, z = REST['head']
    wide = head[:, 0].max() - head[:, 0].min()
    return {'scale': scale, 'lift': -low * scale, 'place': [x, top - HAT_SINK / scale, z, wide / HAT_WIDTH]}


def clips_of(src, names, nodes, w):
    """The named clips over `nodes` (bone name -> index in the new file)."""
    g = src.json
    out = []
    for a in g.get('animations', []):
        if a['name'] not in names:
            continue
        samplers, channels = [], []
        for ch in a['channels']:
            node, path = g['nodes'][ch['target']['node']], ch['target']['path']
            if node.get('name') not in nodes:
                continue
            s = a['samplers'][ch['sampler']]
            times, values = src.accessor(s['input']), src.accessor(s['output'])
            if np.abs(values - values[0]).max() <= 1e-6:
                rest = node.get(path, {'translation': (0, 0, 0), 'rotation': (0, 0, 0, 1), 'scale': (1, 1, 1)}[path])
                if np.abs(values[0] - rest).max() <= 1e-5:
                    continue
                times, values = times[:1], values[:1]
            samplers.append({'input': w.add(times, FLOAT, minmax=True), 'interpolation': s.get('interpolation', 'LINEAR'),
                             'output': w.add(values, SHORT, True) if path == 'rotation' else w.add(values, FLOAT)})
            channels.append({'sampler': len(samplers) - 1, 'target': {'node': nodes[node['name']], 'path': path}})
        out.append({'name': a['name'], 'samplers': samplers, 'channels': channels})
    missing = set(names) - {a['name'] for a in out}
    if missing:
        raise SystemExit(f'{src.path.name}: no clips {sorted(missing)}')
    return out


def rig_of(src, keep):
    """The rig's nodes that are or carry one of the bones `keep`: (nodes, bone name -> index, root's index)."""
    g, parents = src.json, src.parents()
    wanted = set()
    for i, n in enumerate(g['nodes']):
        if n.get('name') in keep:
            while i is not None and i not in wanted:
                wanted.add(i)
                i = parents.get(i)
    order = sorted(wanted)
    nodes = []
    for i in order:
        n = {k: v for k, v in g['nodes'][i].items() if k in ('name', 'translation', 'rotation', 'scale')}
        children = [order.index(c) for c in g['nodes'][i].get('children', []) if c in wanted]
        nodes.append({**n, 'children': children} if children else n)
    return nodes, {n['name']: i for i, n in enumerate(nodes)}, order.index(next(i for i in order if i not in parents))


def anims_file(adventurer, skeleton):
    w = Writer()
    nodes, at, root = rig_of(adventurer, JOINTS)
    clips = clips_of(adventurer, PLAYER_CLIPS, at, w) + clips_of(skeleton, PLAYER_CLIPS_OF_SKELETONS, at, w)
    return finish('kaykit-anims', CREDIT, {'scenes': [{'nodes': [root]}], 'nodes': nodes, 'animations': clips}, w)


def skeleton_file(src):
    g = src.json
    parts = parts_of(src, r'^Skeleton_Warrior_')
    bones = [g['nodes'][n]['name'] for n in g['skins'][0]['joints']]
    used = sorted({int(j) for _, _, m in parts for j in m.joints[m.weights > 0]})
    names = [bones[j] for j in used]
    for _, _, m in parts:
        one_u_a_cell(m)
        m.columns['joints'] = np.where(m.weights > 0, np.searchsorted(used, m.joints), 0)
    fit = {'minY': min(m.pos[:, 1].min() for _, _, m in parts), 'maxY': max(m.pos[:, 1].max() for _, _, m in parts),
           'chestZ': max(m.pos[:, 2].max() for name, _, m in parts if 'Body' in name)}
    w = Writer()

    def attributes(m, **more):
        return {'POSITION': w.position(m.pos), 'NORMAL': w.normal(m.nrm), **more,
                'JOINTS_0': w.add(m.joints, UBYTE, target=VERTICES), 'WEIGHTS_0': w.add(whole_weights(m.weights), UBYTE, True, target=VERTICES)}

    primitives, whole = [], []
    for k, material in enumerate(('skeleton', 'Glow')):
        m = Mesh.joined([m for _, name, m in parts if (name == 'Glow') == (material == 'Glow')])
        whole.append(m)
        m = m.welded('pos', 'nrm', 'uv', 'joints', 'weights')
        m = simplify(m, [(np.arange(len(m.index)), 1)])
        primitives.append({'attributes': attributes(m, TEXCOORD_0=w.uv(m.uv)), 'indices': w.triangles(m.index), 'material': k})
    hull = Mesh.joined(whole)
    hull.columns['nrm'] = hull.smooth_normals('pos')
    hull = hull.welded('pos')
    hull = simplify(hull, [(np.arange(len(hull.index)), KEEP_BOSS_OUTLINE)], [(hull.weights, 0.5)])
    del hull.columns['uv']
    outline = {'attributes': attributes(hull), 'indices': w.triangles(hull.index)}
    nodes, at, root = rig_of(src, names)
    inverse = src.accessor(g['skins'][0]['inverseBindMatrices'])[used]
    skin = {'joints': [at[n] for n in names], 'inverseBindMatrices': w.add(inverse, FLOAT)}
    clips = clips_of(src, BOSS_CLIPS, at, w)
    first = len(nodes)
    nodes += [{'name': 'skeleton', 'mesh': 0, 'skin': 0}, {'name': 'outline', 'mesh': 1, 'skin': 0}]
    image = src.image(0)
    picture = hashed('kaykit-skeleton', image, 'png')
    doc = {'scenes': [{'nodes': [root, first, first + 1]}], 'nodes': nodes, 'skins': [skin], 'animations': clips,
           'meshes': [{'name': 'skeleton', 'primitives': primitives}, {'name': 'outline', 'primitives': [outline]}],
           **picture_of(picture, 'skeleton')}
    doc['materials'].append({'name': 'Glow', 'pbrMetallicRoughness': {'baseColorFactor': [1, 0.02, 0.04, 1], 'metallicFactor': 0}})
    name, files = finish('kaykit-skeleton', CREDIT, doc, w)
    files[picture] = image
    print(f'skeleton: {sum(len(m.index) for m in whole)} triangles, outline {len(hull.index)} ({len(hull.pos)} vertices)')
    return name, files, fit


def whole_weights(weights):
    """Rounded to 255ths that still add up to 255."""
    q = np.round(weights * 255)
    q[np.arange(len(q)), q.argmax(1)] += 255 - q.sum(1)
    return q / 255


def number(x):
    """Six digits after the point are 0.001 mm."""
    return [number(v) for v in x] if isinstance(x, (list, tuple, np.ndarray)) else round(float(x), 6) + 0.0


def ts(value):
    if isinstance(value, dict):
        return '{ ' + ', '.join(f'{k}: {ts(v)}' for k, v in value.items()) + ' }'
    if isinstance(value, list):
        return '[' + ', '.join(ts(v) for v in value) + ']'
    return f"'{value}'" if isinstance(value, str) else f'{value:g}' if isinstance(value, int) else repr(value)


def main():
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    adventurers, skeletons = Path(sys.argv[1]), Path(sys.argv[2])
    files, names, fits = {}, {}, {}
    for body, source, prefix, keep_hat in BODIES:
        names[body], made, fits[body] = body_file(body, Source(adventurers / source), prefix, keep_hat)
        files.update(made)
    warrior = Source(skeletons / 'Skeleton_Warrior.glb')
    knight = Source(adventurers / 'Knight.glb')
    anims, made = anims_file(knight, warrior)
    files.update(made)
    skeleton, made, skeleton_fit = skeleton_file(warrior)
    files.update(made)
    write_out(files, STALE)
    slot = next(i for i, n in enumerate(knight.json['nodes']) if n.get('name') == 'handslot.r')
    fits = {b: {k: number(v) for k, v in f.items()} for b, f in fits.items()}
    (KIT / 'crew.gen.ts').write_text(f'''\
// Generated by frontend/scripts/game_assets.py: do not edit. The file names carry a hash of their content.
export const BODY_FILES = {ts(names)} as const;
export const ANIMS_FILE = '{anims}';
export const SKELETON_FILE = '{skeleton}';
/** Bones that move a vertex, in the order of the bodies' `_BONES` and of the pose texture's columns. */
export const JOINTS = {ts(JOINTS)} as const;
/** The joints of `playUpper`, spine to head: from the first number up to, not including, the second. */
export const UPPER = [{JOINTS.index('spine')}, {JOINTS.index('head') + 1}] as const;
export const HEAD_JOINT = {JOINTS.index('head')};
/** What the right hand holds is at GRIP in bind space and moves with this joint. */
export const RIGHT_HAND = {JOINTS.index('hand.r')};
export const GRIP = {ts(number(knight.worlds()[slot][:3, 3]))} as const;
/** Model units to metres, the lift that puts the feet on the floor, and the hats' place (bind space, w: their scale). */
export const BODY_FIT = {{
''' + ''.join(f'  {b}: {ts(f)},\n' for b, f in fits.items()) + f'''}} as const;
/** The skeleton boss at rest, model units: its lowest and highest point and the front of its chest. */
export const SKELETON_FIT = {ts({k: number(v) for k, v in skeleton_fit.items()})} as const;
''', encoding='utf-8')


if __name__ == '__main__':
    main()
