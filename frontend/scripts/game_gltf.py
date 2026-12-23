"""glTF in and out for the packers game_assets.py and game_props.py.

Reads a .glb or a .gltf with its .bin files as data only, hands the arrays over as numpy, and writes .gltf + .bin files
whose names carry a hash of their content. Why .gltf + several .bin and not one .glb: the Space refuses a pushed binary
file over 100 KB (backend/tests/test_space_binaries.py), so every .bin stays under 96 KB.
"""

import base64
import hashlib
import json
import struct
import subprocess
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / 'public' / 'game'
KIT = HERE.parent / 'src' / 'lib' / 'live' / 'three'
BIN_LIMIT = 96 * 1024

BYTE, UBYTE, USHORT, SHORT, UINT, FLOAT = 5120, 5121, 5123, 5122, 5125, 5126
DTYPE = {BYTE: '<i1', UBYTE: '<u1', SHORT: '<i2', USHORT: '<u2', UINT: '<u4', FLOAT: '<f4'}
TOP = {BYTE: 127, UBYTE: 255, SHORT: 32767, USHORT: 65535}
WIDTH = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
KIND = {1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4', 16: 'MAT4'}
VERTICES, INDICES = 34962, 34963
# Lengths are rounded to 1/8192 of a unit (0.12 mm): not visible, and the zero bits it leaves compress.
GRID = 8192


class Source:
    """One downloaded model: its JSON and its binary buffers."""

    def __init__(self, path):
        self.path = Path(path)
        data = self.path.read_bytes()
        if data[:4] == b'glTF':
            n, kind = struct.unpack('<II', data[12:20])
            if kind != 0x4E4F534A:
                raise SystemExit(f'{path}: the first chunk is not JSON')
            self.json = json.loads(data[20:20 + n])
            size, kind = struct.unpack('<II', data[20 + n:28 + n])
            if kind != 0x004E4942:
                raise SystemExit(f'{path}: the second chunk is not BIN')
            self.buffers = [data[28 + n:28 + n + size]]
        else:
            self.json = json.loads(data)
            self.buffers = [self.beside(b['uri']).read_bytes() for b in self.json['buffers']]

    def beside(self, uri):
        """A file the model names; only one that lies in the model's own folder."""
        path = (self.path.parent / uri).resolve()
        if self.path.parent.resolve() not in path.parents:
            raise SystemExit(f'{self.path}: names a file outside its folder')
        return path

    def view(self, i):
        v = self.json['bufferViews'][i]
        at = v.get('byteOffset', 0)
        return self.buffers[v['buffer']][at:at + v['byteLength']]

    def accessor(self, i):
        """The values as an array (count, width), normalized integers turned into floats."""
        a = self.json['accessors'][i]
        dtype = np.dtype(DTYPE[a['componentType']])
        n = WIDTH[a['type']]
        v = self.json['bufferViews'][a['bufferView']]
        out = np.ndarray((a['count'], n), dtype, self.buffers[v['buffer']], v.get('byteOffset', 0) + a.get('byteOffset', 0),
                         (v.get('byteStride') or n * dtype.itemsize, dtype.itemsize))
        if a.get('normalized'):
            return np.maximum(out / TOP[a['componentType']], -1.0)
        return out.astype(np.float64) if a['componentType'] == FLOAT else out.astype(np.int64)

    def image(self, i):
        """The PNG's bytes."""
        im = self.json['images'][i]
        data = self.view(im['bufferView']) if 'bufferView' in im else self.beside(im['uri']).read_bytes()
        if data[:8] != b'\x89PNG\r\n\x1a\n':
            raise SystemExit(f'{self.path}: an image that is not a PNG')
        return data

    def worlds(self):
        """The rest pose: every node's matrix in the scene."""
        nodes = self.json['nodes']
        out = {}

        def walk(i, parent):
            out[i] = parent @ node_matrix(nodes[i])
            for c in nodes[i].get('children', []):
                walk(c, out[i])

        for root in self.json['scenes'][self.json.get('scene', 0)]['nodes']:
            walk(root, np.eye(4))
        return out

    def parents(self):
        return {c: i for i, n in enumerate(self.json['nodes']) for c in n.get('children', [])}


def node_matrix(node):
    if 'matrix' in node:
        return np.array(node['matrix'], float).reshape(4, 4).T
    x, y, z, w = node.get('rotation', (0, 0, 0, 1))
    turn = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    m = np.eye(4)
    m[:3, :3] = turn * np.array(node.get('scale', (1, 1, 1)), float)
    m[:3, 3] = node.get('translation', (0, 0, 0))
    return m


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-12)


class Mesh:
    """Vertex columns of equal length (pos, nrm, uv and whatever the packer adds) and triangles over them."""

    def __init__(self, index, **columns):
        self.index = np.asarray(index).reshape(-1, 3)
        self.columns = {k: np.asarray(v) for k, v in columns.items()}

    def __getattr__(self, name):
        try:
            return self.__dict__['columns'][name]
        except KeyError:
            raise AttributeError(name) from None

    def moved(self, m):
        """The mesh through a matrix (normals through its inverse transpose)."""
        c = dict(self.columns)
        c['pos'] = self.pos @ m[:3, :3].T + m[:3, 3]
        c['nrm'] = unit(self.nrm @ np.linalg.inv(m[:3, :3]))
        flip = np.linalg.det(m[:3, :3]) < 0
        return Mesh(self.index[:, ::-1] if flip else self.index, **c)

    def welded(self, *keys):
        """The vertices with equal `keys` made one (the first of them), triangles that fall together dropped."""
        rows = np.concatenate([np.round(np.asarray(self.columns[k], float).reshape(len(self.pos), -1) * GRID) for k in keys], axis=1)
        _, first, inverse = np.unique(rows, axis=0, return_index=True, return_inverse=True)
        order = np.argsort(first)  # keep the file's order of vertices
        place = np.empty_like(order)
        place[order] = np.arange(len(order))
        index = place[inverse.reshape(-1)][self.index]
        whole = (index[:, 0] != index[:, 1]) & (index[:, 1] != index[:, 2]) & (index[:, 2] != index[:, 0])
        return Mesh(index[whole], **{k: v[first[order]] for k, v in self.columns.items()})

    def smooth_normals(self, *keys):
        """For every vertex the normal averaged, by corner angle, over the vertices with equal `keys` (its place)."""
        rows = np.concatenate([np.round(np.asarray(self.columns[k], float).reshape(len(self.pos), -1) * GRID) for k in keys], axis=1)
        _, group = np.unique(rows, axis=0, return_inverse=True)
        group = group.reshape(-1)
        total = np.zeros((group.max() + 1, 3))
        p = self.pos[self.index]
        face = unit(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))
        for k in range(3):
            a = unit(p[:, (k + 1) % 3] - p[:, k])
            b = unit(p[:, (k + 2) % 3] - p[:, k])
            angle = np.arccos(np.clip((a * b).sum(1), -1, 1))
            np.add.at(total, group[self.index[:, k]], face * angle[:, None])
        # a leaf's two faces cancel out: such a vertex keeps its own normal
        flat = np.linalg.norm(total, axis=1) < 1e-3
        return np.where(flat[group][:, None], self.nrm, unit(total)[group])

    @staticmethod
    def joined(meshes):
        base, index = 0, []
        for m in meshes:
            index.append(m.index + base)
            base += len(m.pos)
        return Mesh(np.concatenate(index), **{k: np.concatenate([m.columns[k] for m in meshes]) for k in meshes[0].columns})


def simplify(mesh, parts, attributes=(), error=0.03):
    """Fewer triangles, by game-simplify.mjs (meshoptimizer). `parts` = [(triangle numbers, share to keep)], each
    simplified by itself; `attributes` = [(column, weight)] that must not drift. `error`: how far the surface may move, as
    a share of the model's largest side; at that limit a part keeps more than was asked. Share 1 only puts the triangles
    in an order kind to the vertex cache. Returns the mesh with the vertices that are still used."""
    if attributes:
        table = np.concatenate([np.asarray(a, float).reshape(len(mesh.pos), -1) for a, _ in attributes], axis=1)
        weights = [w for a, w in attributes for _ in range(np.asarray(a).reshape(len(mesh.pos), -1).shape[1])]
    else:
        table, weights = np.zeros((len(mesh.pos), 1)), [0.0]
    job = {'positions': b64(mesh.pos, '<f4'), 'attributes': b64(table, '<f4'), 'weights': weights, 'error': error,
           'parts': [{'index': b64(mesh.index[t], '<u4'), 'keep': keep} for t, keep in parts]}
    run = subprocess.run(['node', str(HERE / 'game-simplify.mjs')], input=json.dumps(job), capture_output=True, text=True, check=False)
    if run.returncode:
        raise SystemExit(run.stderr)
    out = json.loads(run.stdout)
    index = np.frombuffer(base64.b64decode(out['index']), '<u4').reshape(-1, 3).astype(np.int64)
    order = np.frombuffer(base64.b64decode(out['vertices']), '<u4').astype(np.int64)
    return Mesh(index, **{k: v[order] for k, v in mesh.columns.items()})


def b64(array, dtype):
    return base64.b64encode(np.asarray(array).astype(dtype).tobytes()).decode()


class Writer:
    """New accessors and buffer views, packed into buffers of at most BIN_LIMIT bytes. Equal data is written once."""

    def __init__(self):
        self.accessors, self.views, self.bufs, self.known = [], [], [bytearray()], {}

    def _view(self, payload, stride, target):
        if len(payload) > BIN_LIMIT:
            raise SystemExit('one accessor is over the buffer limit')
        buf = self.bufs[-1]
        buf.extend(b'\0' * (-len(buf) % 4))
        if len(buf) + len(payload) > BIN_LIMIT:
            self.bufs.append(bytearray())
            buf = self.bufs[-1]
        view = {'buffer': len(self.bufs) - 1, 'byteOffset': len(buf), 'byteLength': len(payload)}
        if stride:
            view['byteStride'] = stride
        if target:
            view['target'] = target
        buf += payload
        self.views.append(view)
        return len(self.views) - 1

    def add(self, values, ctype, normalized=False, target=None, minmax=False):
        """One accessor. Vertex data is padded to 4 bytes a vertex, as glTF asks."""
        values = np.asarray(values)
        values = values.reshape(len(values), -1)
        if normalized:
            values = np.round(np.clip(values, -1, 1) * TOP[ctype])
        data = values.astype(DTYPE[ctype])
        n = data.shape[1]
        stride = None
        payload = data.tobytes()
        if target == VERTICES and n * data.itemsize % 4:
            stride = (n * data.itemsize + 3) // 4 * 4
            padded = np.zeros((len(data), stride), 'u1')
            padded[:, :n * data.itemsize] = np.frombuffer(payload, 'u1').reshape(len(data), -1)
            payload = padded.tobytes()
        key = (hashlib.sha256(payload).digest(), ctype, n, normalized, target)
        if key in self.known:
            return self.known[key]
        acc = {'bufferView': self._view(payload, stride, target), 'componentType': ctype, 'count': len(data), 'type': KIND[n]}
        if normalized:
            acc['normalized'] = True
        if minmax:
            acc['min'] = [float(x) for x in data.min(0)]
            acc['max'] = [float(x) for x in data.max(0)]
        self.accessors.append(acc)
        self.known[key] = len(self.accessors) - 1
        return self.known[key]

    def position(self, pos):
        return self.add(np.round(pos * GRID) / GRID, FLOAT, target=VERTICES, minmax=True)

    def normal(self, nrm):
        return self.add(nrm, BYTE, True, target=VERTICES)

    def uv(self, uv):
        return self.add(uv, USHORT, True, target=VERTICES)

    def triangles(self, index):
        if index.max() > 65535:
            raise SystemExit('a mesh with more than 65,536 vertices')
        return self.add(index.reshape(-1, 1), USHORT, target=INDICES)


def hashed(stem, data, ext):
    return f'{stem}-{hashlib.sha256(data).hexdigest()[:10]}.{ext}'


def finish(stem, copyright_, doc, writer):
    """The document with its buffers: (name of the .gltf, {file name: bytes})."""
    files, buffers = {}, []
    for buf in writer.bufs:
        buf.extend(b'\0' * (-len(buf) % 4))
        name = hashed(stem, buf, 'bin')
        files[name] = bytes(buf)
        buffers.append({'byteLength': len(buf), 'uri': name})
    head = {'asset': {'version': '2.0', 'generator': 'meldy game_gltf.py', 'copyright': copyright_}, 'scene': 0}
    if doc.get('meshes'):
        head['extensionsUsed'] = head['extensionsRequired'] = ['KHR_mesh_quantization']
    out = {**head, **{k: v for k, v in doc.items() if v}, 'accessors': writer.accessors, 'bufferViews': writer.views, 'buffers': buffers}
    text = json.dumps(out, separators=(',', ':')).encode()
    name = hashed(stem, text, 'gltf')
    files[name] = text
    return name, files


def write_out(files, stale):
    """Writes the files; what a former run left under the same names' pattern and this one did not make is removed."""
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.iterdir():
        if old.is_file() and stale.match(old.name) and old.name not in files:
            old.unlink()
    for name, data in sorted(files.items()):
        (OUT / name).write_bytes(data)
        print(f'{name:44s} {len(data) / 1024:7.1f} KB')
    print(f'total {sum(map(len, files.values())) / 1024:.1f} KB in {len(files)} files')
