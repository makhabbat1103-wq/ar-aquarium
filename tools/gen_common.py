"""Shared helpers for AR Aquarium 2.0 asset generation.

Minimal glTF 2.0 binary (GLB) writer, mesh utilities and smooth noise.
All geometry and textures produced with these helpers are original,
procedurally generated work of the project (no third-party assets).
"""
import io
import json
import struct
import math
import numpy as np
from PIL import Image

# ---------------------------------------------------------------- noise
class WaveNoise:
    """Smooth pseudo-noise: sum of random plane waves (cheap, tileable-ish)."""
    def __init__(self, seed=0, octaves=4, waves=6, base_freq=1.0):
        rng = np.random.default_rng(seed)
        self.layers = []
        amp, freq = 1.0, base_freq
        for _ in range(octaves):
            dirs = rng.normal(size=(waves, 3))
            dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)
            phases = rng.uniform(0, 2 * np.pi, waves)
            self.layers.append((dirs * freq, phases, amp / math.sqrt(waves)))
            amp *= 0.5
            freq *= 2.03
        self.norm = sum(l[2] * math.sqrt(waves) for l in self.layers)

    def __call__(self, p):
        p = np.asarray(p, dtype=np.float64)
        out = np.zeros(p.shape[:-1])
        for dirs, phases, amp in self.layers:
            out += amp * np.sin(p @ dirs.T + phases).sum(-1)
        return out / self.norm


def tile_noise2d(size, seed=0, cells=(4, 8, 16, 32), weights=None):
    """Tileable 2D value noise (bilinear-smooth), range ~[0,1]."""
    rng = np.random.default_rng(seed)
    out = np.zeros((size, size))
    weights = weights or [1 / (i + 1) for i in range(len(cells))]
    for c, w in zip(cells, weights):
        g = rng.random((c, c))
        y, x = np.mgrid[0:size, 0:size] / size * c
        x0 = np.floor(x).astype(int); y0 = np.floor(y).astype(int)
        fx = x - x0; fy = y - y0
        fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy)
        x1 = (x0 + 1) % c; y1 = (y0 + 1) % c
        x0 %= c; y0 %= c
        v = (g[y0, x0] * (1 - fx) * (1 - fy) + g[y0, x1] * fx * (1 - fy)
             + g[y1, x0] * (1 - fx) * fy + g[y1, x1] * fx * fy)
        out += w * v
    out -= out.min(); out /= out.max()
    return out


def catmull(points, n):
    """Catmull-Rom resample of control points [(t, v1, v2, ...)] at n samples over t."""
    pts = np.array(points, dtype=float)
    ts = np.linspace(pts[0, 0], pts[-1, 0], n)
    out = np.zeros((n, pts.shape[1] - 1))
    for i in range(1, pts.shape[1]):
        # monotone-ish: use numpy interp on a densified catmull curve
        P = np.vstack([pts[0], pts, pts[-1]])
        dense_t, dense_v = [], []
        for k in range(1, len(P) - 2):
            p0, p1, p2, p3 = P[k - 1], P[k], P[k + 1], P[k + 2]
            for s in np.linspace(0, 1, 24, endpoint=False):
                s2, s3 = s * s, s * s * s
                def cr(a, b, c, d):
                    return 0.5 * ((2 * b) + (-a + c) * s + (2 * a - 5 * b + 4 * c - d) * s2 + (-a + 3 * b - 3 * c + d) * s3)
                dense_t.append(cr(p0[0], p1[0], p2[0], p3[0]))
                dense_v.append(cr(p0[i], p1[i], p2[i], p3[i]))
        dense_t.append(pts[-1, 0]); dense_v.append(pts[-1, i])
        order = np.argsort(dense_t)
        out[:, i - 1] = np.interp(ts, np.array(dense_t)[order], np.array(dense_v)[order])
    return ts, out


# ---------------------------------------------------------------- mesh
class Mesh:
    def __init__(self, pos=None, idx=None, uv=None, col=None, nrm=None):
        self.pos = np.zeros((0, 3)) if pos is None else np.asarray(pos, float)
        self.idx = np.zeros((0, 3), int) if idx is None else np.asarray(idx, int)
        self.uv = uv if uv is None else np.asarray(uv, float)
        self.col = col if col is None else np.asarray(col, float)
        self.nrm = nrm if nrm is None else np.asarray(nrm, float)

    def copy(self):
        return Mesh(self.pos.copy(), self.idx.copy(),
                    None if self.uv is None else self.uv.copy(),
                    None if self.col is None else self.col.copy(),
                    None if self.nrm is None else self.nrm.copy())

    def merge(self, other):
        n = len(self.pos)
        def cat(a, b, w, default):
            if a is None and b is None:
                return None
            a = np.full((len(self.pos), w), default) if a is None else a
            b = np.full((len(other.pos), w), default) if b is None else b
            return np.vstack([a, b])
        uv = cat(self.uv, other.uv, 2, 0.0)
        col = cat(self.col, other.col, 3, 1.0)
        nrm = None
        if self.nrm is not None and other.nrm is not None:
            nrm = np.vstack([self.nrm, other.nrm])
        self.pos = np.vstack([self.pos, other.pos])
        self.idx = np.vstack([self.idx, other.idx + n])
        self.uv, self.col, self.nrm = uv, col, nrm
        return self

    def transform(self, M):
        M = np.asarray(M, float)
        p = np.c_[self.pos, np.ones(len(self.pos))] @ M.T
        self.pos = p[:, :3]
        if self.nrm is not None:
            N = np.linalg.inv(M[:3, :3]).T
            n = self.nrm @ N.T
            self.nrm = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        return self

    def compute_normals(self):
        p, f = self.pos, self.idx
        fn = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
        n = np.zeros_like(p)
        for k in range(3):
            np.add.at(n, f[:, k], fn)
        l = np.linalg.norm(n, axis=1, keepdims=True)
        l[l < 1e-12] = 1
        self.nrm = n / l
        return self


def grid_indices(rows, cols, wrap=False, flip=False):
    """Quad grid indices for rows x cols vertices (row-major)."""
    idx = []
    cmax = cols if wrap else cols - 1
    for r in range(rows - 1):
        for c in range(cmax):
            a = r * cols + c
            b = r * cols + (c + 1) % cols
            d = (r + 1) * cols + c
            e = (r + 1) * cols + (c + 1) % cols
            if flip:
                idx += [(a, b, d), (b, e, d)]
            else:
                idx += [(a, d, b), (b, d, e)]
    return np.array(idx, int)


def translate(x, y, z):
    M = np.eye(4); M[:3, 3] = [x, y, z]; return M

def scale(sx, sy=None, sz=None):
    sy = sx if sy is None else sy; sz = sx if sz is None else sz
    return np.diag([sx, sy, sz, 1.0])

def rot_x(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[1, 0, 0, 0], [0, c, -s, 0], [0, s, c, 0], [0, 0, 0, 1]])

def rot_y(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s, 0], [0, 1, 0, 0], [-s, 0, c, 0], [0, 0, 0, 1]])

def rot_z(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0, 0], [s, c, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]])

def align_y_to(v):
    """Rotation matrix taking +Y onto direction v."""
    v = np.asarray(v, float); v = v / np.linalg.norm(v)
    y = np.array([0, 1.0, 0])
    c = float(np.dot(y, v))
    if c > 0.99999:
        return np.eye(4)
    if c < -0.99999:
        return rot_x(math.pi)
    axis = np.cross(y, v); s = np.linalg.norm(axis); axis /= s
    K = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
    R = np.eye(3) + K * s + K @ K * (1 - c)
    M = np.eye(4); M[:3, :3] = R
    return M


def uv_sphere(r=1.0, seg=16, rings=10):
    th = np.linspace(0, math.pi, rings + 1)
    ph = np.linspace(0, 2 * math.pi, seg + 1)
    T, P = np.meshgrid(th, ph, indexing='ij')
    pos = np.stack([np.sin(T) * np.cos(P), np.cos(T), np.sin(T) * np.sin(P)], -1).reshape(-1, 3)
    uv = np.stack([P / (2 * math.pi), T / math.pi], -1).reshape(-1, 2)
    m = Mesh(pos * r, grid_indices(rings + 1, seg + 1, flip=True), uv)
    m.nrm = pos.copy()
    return m


def icosphere(subdiv=2):
    t = (1 + 5 ** 0.5) / 2
    v = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t),
         (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6),
         (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    verts = [np.array(p, float) / np.linalg.norm(p) for p in v]
    faces = f
    for _ in range(subdiv):
        cache = {}
        nf = []
        def mid(a, b):
            key = (min(a, b), max(a, b))
            if key not in cache:
                m = verts[a] + verts[b]
                verts.append(m / np.linalg.norm(m))
                cache[key] = len(verts) - 1
            return cache[key]
        for a, b, c in faces:
            ab, bc, ca = mid(a, b), mid(b, c), mid(c, a)
            nf += [(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)]
        faces = nf
    m = Mesh(np.array(verts), np.array(faces))
    return m


def tube(path, radii, seg=8, cap_end=True, cap_start=False, uv_v_scale=1.0, color_fn=None):
    """Swept tube along polyline path (N x 3) with per-point radius."""
    path = np.asarray(path, float)
    radii = np.broadcast_to(np.asarray(radii, float), (len(path),))
    n = len(path)
    tang = np.gradient(path, axis=0)
    tang /= np.maximum(np.linalg.norm(tang, axis=1, keepdims=True), 1e-9)
    # parallel transport frame
    ref = np.array([0, 0, 1.0]) if abs(tang[0][2]) < 0.9 else np.array([1.0, 0, 0])
    nrm = np.cross(tang[0], ref); nrm /= np.linalg.norm(nrm)
    frames = []
    for i in range(n):
        if i > 0:
            b = np.cross(tang[i - 1], tang[i])
            if np.linalg.norm(b) > 1e-6:
                b /= np.linalg.norm(b)
                ang = math.acos(max(-1, min(1, float(np.dot(tang[i - 1], tang[i])))))
                K = np.array([[0, -b[2], b[1]], [b[2], 0, -b[0]], [-b[1], b[0], 0]])
                R = np.eye(3) + math.sin(ang) * K + (1 - math.cos(ang)) * K @ K
                nrm = R @ nrm
        binrm = np.cross(tang[i], nrm)
        frames.append((nrm.copy(), binrm))
    ang = np.linspace(0, 2 * math.pi, seg + 1)
    pos, nor, uv = [], [], []
    length = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    for i in range(n):
        N, B = frames[i]
        for a in ang:
            d = math.cos(a) * N + math.sin(a) * B
            pos.append(path[i] + d * radii[i]); nor.append(d)
            uv.append((a / (2 * math.pi), length[i] * uv_v_scale))
    pos = np.array(pos); nor = np.array(nor); uv = np.array(uv)
    idx = grid_indices(n, seg + 1, flip=False)
    m = Mesh(pos, idx, uv); m.nrm = nor
    if cap_end:
        c = len(m.pos)
        m.pos = np.vstack([m.pos, path[-1] + tang[-1] * radii[-1] * 0.9])
        m.nrm = np.vstack([m.nrm, tang[-1]])
        m.uv = np.vstack([m.uv, [0.5, length[-1] * uv_v_scale]])
        base = (n - 1) * (seg + 1)
        cap = [(base + k, base + k + 1, c) for k in range(seg)]
        m.idx = np.vstack([m.idx, np.array(cap)])
    if cap_start:
        c = len(m.pos)
        m.pos = np.vstack([m.pos, path[0] - tang[0] * radii[0] * 0.5])
        m.nrm = np.vstack([m.nrm, -tang[0]])
        m.uv = np.vstack([m.uv, [0.5, 0]])
        cap = [(k + 1, k, c) for k in range(seg)]
        m.idx = np.vstack([m.idx, np.array(cap)])
    if color_fn is not None:
        t = np.repeat(length / max(length[-1], 1e-9), seg + 1)
        cols = np.array([color_fn(x) for x in t])
        extra = len(m.pos) - len(cols)
        if extra:
            cols = np.vstack([cols, np.repeat(cols[-1:], extra, 0)])
        m.col = cols
    return m


def fix_winding(mesh, center=None):
    """Flip triangles whose normal points towards center (for closed blobs)."""
    p, f = mesh.pos, mesh.idx
    c = p.mean(0) if center is None else np.asarray(center)
    fn = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
    fc = p[f].mean(1)
    bad = (fn * (fc - c)).sum(1) < 0
    f[bad] = f[bad][:, [0, 2, 1]]
    return mesh


# ---------------------------------------------------------------- images
def png_bytes(arr, mode=None):
    arr = np.clip(arr, 0, 255).astype(np.uint8)
    img = Image.fromarray(arr, mode)
    buf = io.BytesIO()
    img.save(buf, 'PNG', optimize=True)
    return buf.getvalue()


def jpg_bytes(arr, q=88):
    arr = np.clip(arr, 0, 255).astype(np.uint8)
    img = Image.fromarray(arr[..., :3])
    buf = io.BytesIO(); img.save(buf, 'JPEG', quality=q, optimize=True)
    return buf.getvalue()


def hexc(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], float)


# ---------------------------------------------------------------- GLB
class GLB:
    def __init__(self, generator='AR Aquarium 2.0 procedural generator'):
        self.bin = bytearray()
        self.j = {'asset': {'version': '2.0', 'generator': generator, 'copyright': 'AR Aquarium 2.0 project, original procedural asset'},
                  'buffers': [], 'bufferViews': [], 'accessors': [], 'meshes': [], 'materials': [],
                  'nodes': [], 'scenes': [{'nodes': []}], 'scene': 0}

    def _view(self, data, target=None):
        while len(self.bin) % 4:
            self.bin.append(0)
        off = len(self.bin)
        self.bin += data
        bv = {'buffer': 0, 'byteOffset': off, 'byteLength': len(data)}
        if target:
            bv['target'] = target
        self.j['bufferViews'].append(bv)
        return len(self.j['bufferViews']) - 1

    def _acc(self, arr, typ, comp, target, minmax=False, normalized=False):
        arr = np.ascontiguousarray(arr)
        bv = self._view(arr.tobytes(), target)
        acc = {'bufferView': bv, 'componentType': comp, 'count': int(arr.shape[0]), 'type': typ}
        if normalized:
            acc['normalized'] = True
        if minmax:
            acc['min'] = arr.min(0).astype(float).tolist(); acc['max'] = arr.max(0).astype(float).tolist()
        self.j['accessors'].append(acc)
        return len(self.j['accessors']) - 1

    def image(self, png, mime='image/png'):
        bv = self._view(png)
        self.j.setdefault('images', []).append({'bufferView': bv, 'mimeType': mime})
        self.j.setdefault('samplers', [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}])
        self.j.setdefault('textures', []).append({'sampler': 0, 'source': len(self.j['images']) - 1})
        return len(self.j['textures']) - 1

    def material(self, name, color=(1, 1, 1, 1), tex=None, metallic=0.0, rough=0.7, alpha=None, cutoff=0.5,
                 double=False, emissive=None, extras=None):
        m = {'name': name, 'pbrMetallicRoughness': {'baseColorFactor': list(map(float, color)),
                                                    'metallicFactor': float(metallic), 'roughnessFactor': float(rough)}}
        if tex is not None:
            m['pbrMetallicRoughness']['baseColorTexture'] = {'index': tex}
        if alpha:
            m['alphaMode'] = alpha
            if alpha == 'MASK':
                m['alphaCutoff'] = cutoff
        if double:
            m['doubleSided'] = True
        if emissive is not None:
            m['emissiveFactor'] = list(map(float, emissive))
        if extras:
            m['extras'] = extras
        self.j['materials'].append(m)
        return len(self.j['materials']) - 1

    def mesh(self, name, prims):
        out = []
        for mesh, mat in prims:
            if mesh.nrm is None:
                mesh.compute_normals()
            attrs = {'POSITION': self._acc(mesh.pos.astype(np.float32), 'VEC3', 5126, 34962, True),
                     'NORMAL': self._acc(mesh.nrm.astype(np.float32), 'VEC3', 5126, 34962)}
            if mesh.uv is not None:
                attrs['TEXCOORD_0'] = self._acc(mesh.uv.astype(np.float32), 'VEC2', 5126, 34962)
            if mesh.col is not None:
                attrs['COLOR_0'] = self._acc(np.clip(mesh.col, 0, 1).astype(np.float32), 'VEC3', 5126, 34962)
            idx = mesh.idx.reshape(-1)
            if len(mesh.pos) < 65535:
                ia = self._acc(idx.astype(np.uint16), 'SCALAR', 5123, 34963)
            else:
                ia = self._acc(idx.astype(np.uint32), 'SCALAR', 5125, 34963)
            out.append({'attributes': attrs, 'indices': ia, 'material': mat})
        self.j['meshes'].append({'name': name, 'primitives': out})
        return len(self.j['meshes']) - 1

    def node(self, name, mesh=None, children=None, t=None, r=None, s=None, extras=None, root=False):
        n = {'name': name}
        if mesh is not None: n['mesh'] = mesh
        if children: n['children'] = children
        if t is not None: n['translation'] = list(map(float, t))
        if r is not None: n['rotation'] = list(map(float, r))
        if s is not None: n['scale'] = list(map(float, s))
        if extras: n['extras'] = extras
        self.j['nodes'].append(n)
        i = len(self.j['nodes']) - 1
        if root:
            self.j['scenes'][0]['nodes'].append(i)
        return i

    def save(self, path):
        while len(self.bin) % 4:
            self.bin.append(0)
        self.j['buffers'] = [{'byteLength': len(self.bin)}]
        js = json.dumps(self.j, separators=(',', ':')).encode()
        while len(js) % 4:
            js += b' '
        total = 12 + 8 + len(js) + 8 + len(self.bin)
        with open(path, 'wb') as fh:
            fh.write(struct.pack('<4sII', b'glTF', 2, total))
            fh.write(struct.pack('<I4s', len(js), b'JSON')); fh.write(js)
            fh.write(struct.pack('<I4s', len(self.bin), b'BIN\x00')); fh.write(self.bin)
        return total
