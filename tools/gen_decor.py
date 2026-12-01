"""Procedural reef decoration + aquarium GLB generator (original work).

Every model has its origin at the bottom centre (y=0 = resting surface) and
uses metres. Vertex colours carry ambient-occlusion / tip gradients, while
the base texture is near-white detail so the runtime can tint per theme.
"""
import math, os, sys
import numpy as np
from gen_common import *

RNG = np.random.default_rng(42)
ROCK_SUBDIV = {}

# ------------------------------------------------------------- textures
def tex_coral(seed=1, S=256):
    n = tile_noise2d(S, seed, (8, 16, 32, 64))
    jj, ii = np.meshgrid(np.arange(S), np.arange(S))
    cell = 16
    gx = (jj % cell) - cell / 2; gy = (ii % cell) - cell / 2
    off = ((ii // cell) % 2) * cell / 2
    gx = ((jj + off) % cell) - cell / 2
    d = np.hypot(gx, gy) / (cell / 2)
    polyp = np.clip(1 - d, 0, 1) ** 1.5
    v = 0.78 + 0.16 * n + 0.18 * polyp - 0.12 * (d > .85)
    rgb = np.dstack([v, v, v]) * 255
    return np.clip(rgb, 0, 255)

def tex_rock(seed=2, S=512):
    n1 = tile_noise2d(S, seed, (4, 8, 16, 32, 64, 128))
    n2 = tile_noise2d(S, seed + 5, (3, 6, 12))
    n3 = tile_noise2d(S, seed + 9, (16, 32, 64))
    base = np.array([176, 164, 146.]) / 255
    dark = np.array([84, 78, 72.]) / 255
    coralline = np.array([150, 104, 132.]) / 255
    green = np.array([92, 128, 84.]) / 255
    t = n1[..., None]
    rgb = dark * (1 - t) + base * t
    pores = (n3 < 0.22)[..., None]
    rgb = np.where(pores, rgb * 0.55, rgb)
    cor = np.clip((n2 - 0.7) * 4, 0, 1)[..., None]
    rgb = rgb * (1 - cor * 0.4) + coralline * cor * 0.4
    alg = np.clip((0.25 - n2) * 5, 0, 1)[..., None] * 0.3
    rgb = rgb * (1 - alg) + green * alg
    return rgb * 255

def tex_plain(seed=3, S=128, lo=.86):
    n = tile_noise2d(S, seed, (8, 16, 32))
    v = lo + (1 - lo) * n
    return np.dstack([v, v, v]) * 255

def tex_leaf(S=256):
    jj, ii = np.meshgrid(np.arange(S), np.arange(S))
    u = jj / S; v = ii / S
    vein = np.exp(-((u - 0.5) / 0.02) ** 2) * 0.25
    side = 0.3 * np.abs(np.sin((v * 20 + np.abs(u - 0.5) * 8) * np.pi)) * np.exp(-((u - .5) / .3) ** 2) * 0.3
    n = tile_noise2d(S, 11, (8, 16, 32))
    val = 0.8 + 0.15 * n + vein - side * 0.4
    return np.dstack([val, val, val]) * 255

# ------------------------------------------------------------- shapes
def vcol_height(mesh, lo=0.55, hi=1.0, ymax=None):
    y = mesh.pos[:, 1]
    ymax = ymax or max(y.max(), 1e-6)
    t = np.clip(y / ymax, 0, 1) ** 0.7
    v = lo + (hi - lo) * t
    mesh.col = np.stack([v, v, v], -1)
    return mesh

def branching_coral(seed=3, height=0.16):
    rng = np.random.default_rng(seed)
    out = Mesh()
    def branch(p, d, length, radius, level):
        n = 7
        pts = [p]
        dd = d.copy()
        for i in range(1, n):
            dd = dd + rng.normal(0, 0.12, 3); dd[1] = abs(dd[1]) + 0.25; dd /= np.linalg.norm(dd)
            pts.append(pts[-1] + dd * length / (n - 1))
        pts = np.array(pts)
        r = np.linspace(radius, radius * 0.62, n)
        tip = level >= 3
        t = tube(pts, r, seg=7, cap_end=True, color_fn=lambda x, l=level: [0.55 + 0.12 * l + 0.25 * x * (l >= 2)] * 3)
        out.merge(t)
        if level < 3:
            k = 2 + int(rng.random() < 0.5)
            for j in range(k):
                ang = 2 * math.pi * (j / k) + rng.random()
                spread = 0.55 + 0.25 * rng.random()
                nd = d * math.cos(spread) + np.array([math.cos(ang), 0, math.sin(ang)]) * math.sin(spread)
                nd[1] = abs(nd[1]) + 0.2; nd /= np.linalg.norm(nd)
                start = pts[int(n * (0.55 + 0.4 * rng.random())) - 1]
                branch(start, nd, length * 0.72, radius * 0.7, level + 1)
    for j in range(3):
        a = j * 2.1 + rng.random()
        d = np.array([0.3 * math.cos(a), 1, 0.3 * math.sin(a)]); d /= np.linalg.norm(d)
        branch(np.array([0.015 * math.cos(a), 0, 0.015 * math.sin(a)]), d, height * 0.45, 0.011, 0)
    out.pos[:, 1] = np.maximum(out.pos[:, 1], 0)
    return out

def brain_coral(seed=4, r=0.07):
    m = icosphere(4)
    p = m.pos
    n = WaveNoise(seed, 3, 6, 2.0)
    warp = n(p * 1.0)
    pat = np.sin((p[:, 0] * 9 + warp * 10) ) * np.cos((p[:, 2] * 9 - warp * 8)) + np.sin(p[:, 1] * 11 + warp * 9)
    ridge = np.abs(np.sin(pat * 2.2))
    groove = np.clip(1 - ridge / 0.35, 0, 1)
    disp = 1 - 0.07 * groove + 0.03 * n(p * 3)
    p = p * disp[:, None]
    p[:, 1] = np.where(p[:, 1] < -0.15, -0.15 + (p[:, 1] + 0.15) * 0.1, p[:, 1])
    p = p * [r, r * 0.72, r]
    p[:, 1] -= p[:, 1].min()
    m.pos = p
    v = 0.92 - 0.42 * groove
    m.col = np.stack([v, v * 0.98, v * 0.96], -1)
    m.uv = np.stack([np.arctan2(p[:, 2], p[:, 0]) / (2 * np.pi) * 3, p[:, 1] * 12], -1)
    m.compute_normals()
    return m

def fan_coral(seed=5, height=0.24):
    rng = np.random.default_rng(seed)
    out = Mesh()
    def br(p, ang, length, radius, level):
        n = 5
        pts = [p]; a = ang
        for i in range(1, n):
            a += rng.normal(0, 0.08)
            q = pts[-1] + np.array([math.sin(a), math.cos(a), 0]) * length / (n - 1)
            q[2] = 0.025 * math.sin(q[0] * 18) + 0.03 * (q[1] / height) ** 2
            pts.append(q)
        pts = np.array(pts)
        out.merge(tube(pts, np.linspace(radius, radius * 0.75, n), seg=4, cap_end=True,
                       color_fn=lambda x, l=level: [0.6 + 0.07 * l] * 3))
        if level < 6:
            for s in (-1, 1):
                if rng.random() < 0.88:
                    br(pts[-1], a + s * (0.28 + 0.2 * rng.random()), length * (0.78 + 0.1 * rng.random()), radius * 0.78, level + 1)
    br(np.zeros(3), 0, height * 0.22, 0.008, 0)
    out.pos[:, 1] = np.maximum(out.pos[:, 1], 0)
    return out

def plate_coral(seed=6, size=0.11):
    rng = np.random.default_rng(seed)
    out = tube(np.array([[0, 0, 0], [0, .03, 0], [0, .06, 0.005]]), [0.018, 0.014, 0.012], seg=8, cap_end=False, color_fn=lambda x: [0.5] * 3)
    tiers = [(0.035, size, 0.0), (0.06, size * 0.75, 0.6), (0.08, size * 0.5, 1.4)]
    for y0, R, rot in tiers:
        nr, na = 9, 40
        rr = np.linspace(0.08, 1, nr) * R
        aa = np.linspace(0, 2 * np.pi, na, endpoint=False)
        Rg, Ag = np.meshgrid(rr, aa, indexing='ij')
        wave = 0.008 * np.sin(Ag * 5 + rot) * (Rg / R) ** 1.5 + 0.012 * (Rg / R) ** 2
        rim = R * (1 + 0.12 * np.sin(Ag * 3 + rot * 2) + 0.06 * np.sin(Ag * 7))
        Rg = Rg / R * rim
        x = Rg * np.cos(Ag); z = Rg * np.sin(Ag); y = y0 + wave
        top = np.stack([x, y, z], -1).reshape(-1, 3)
        bot = top - [0, 0.006, 0]
        idx = grid_indices(nr, na, wrap=True)
        t = Mesh(top, idx); b = Mesh(bot, idx[:, [0, 2, 1]])
        v = (0.62 + 0.38 * (Rg / R).reshape(-1)); vb = v * 0.6
        t.col = np.stack([v] * 3, -1); b.col = np.stack([vb] * 3, -1)
        t.uv = top[:, [0, 2]] * 14; b.uv = bot[:, [0, 2]] * 14
        T = translate(*(rng.normal(0, 0.01, 3) * [1, 0, 1])) @ rot_x(rng.normal(0, 0.12)) @ rot_z(rng.normal(0, 0.12))
        out.merge(t.transform(T)); out.merge(b.transform(T))
    out.compute_normals()
    return out

def soft_coral(seed=7, height=0.13):
    rng = np.random.default_rng(seed)
    trunk = np.array([[0, 0, 0], [0.005, height * 0.25, 0], [0, height * 0.45, 0.004]])
    out = tube(trunk, [0.03, 0.026, 0.03], seg=10, cap_end=True, color_fn=lambda x: [0.55 + 0.2 * x] * 3)
    for k in range(34):
        a = rng.random() * 2 * np.pi; rad = 0.026 * math.sqrt(rng.random())
        base = np.array([rad * math.cos(a), height * 0.42, rad * math.sin(a)])
        d = np.array([math.cos(a) * (0.3 + rad * 18), 1, math.sin(a) * (0.3 + rad * 18)]); d /= np.linalg.norm(d)
        L = height * (0.35 + 0.35 * rng.random())
        pts = np.array([base + d * L * s + [0, -0.3 * L * s * s * (rad * 20), 0] for s in np.linspace(0, 1, 6)])
        out.merge(tube(pts, np.linspace(0.0075, 0.0055, 6), seg=6, cap_end=True, color_fn=lambda x: [0.7 + 0.3 * x] * 3))
    return out

def tube_coral(seed=8):
    rng = np.random.default_rng(seed)
    out = Mesh()
    for k in range(13):
        a = rng.random() * 2 * np.pi; rad = 0.035 * math.sqrt(rng.random())
        h = 0.03 + 0.05 * rng.random()
        r = 0.009 + 0.004 * rng.random()
        lean = np.array([math.cos(a), 0, math.sin(a)]) * rad * 0.6
        base = np.array([rad * math.cos(a), 0, rad * math.sin(a)])
        top = base + np.array([0, h, 0]) + lean
        pts = np.array([base + (top - base) * s for s in np.linspace(0, 1, 5)])
        outer = tube(pts, np.linspace(r * 0.9, r * 1.12, 5), seg=10, cap_end=False, color_fn=lambda x: [0.6 + 0.35 * x] * 3)
        inner = tube(pts[::-1] - (top - base) * 0.0, np.linspace(r * 0.82, r * 0.62, 5), seg=10, cap_end=True, color_fn=lambda x: [0.95 - 0.6 * x] * 3)
        inner.idx = inner.idx[:, [0, 2, 1]]; inner.nrm = -inner.nrm
        # rim
        ang = np.linspace(0, 2 * np.pi, 11)
        d = (top - base) / np.linalg.norm(top - base)
        e1 = np.cross(d, [0, 0, 1]); e1 /= np.linalg.norm(e1); e2 = np.cross(d, e1)
        ring_o = np.array([top + (math.cos(t) * e1 + math.sin(t) * e2) * r * 1.12 for t in ang])
        ring_i = np.array([top + (math.cos(t) * e1 + math.sin(t) * e2) * r * 0.82 for t in ang])
        rim = Mesh(np.vstack([ring_o, ring_i]), np.array([(i, i + 1, 11 + i) for i in range(10)] + [(i + 1, 12 + i, 11 + i) for i in range(10)]))
        rim.col = np.ones((22, 3)); rim.uv = np.zeros((22, 2)); rim.compute_normals()
        if rim.nrm[:, 1].mean() * d[1] < 0:
            rim.idx = rim.idx[:, [0, 2, 1]]; rim.compute_normals()
        out.merge(outer); out.merge(inner); out.merge(rim)
    return out

def anemone(seed=9, height=0.07):
    rng = np.random.default_rng(seed)
    col = np.array([[0, 0, 0], [0, height * 0.35, 0], [0, height * 0.55, 0]])
    out = tube(col, [0.03, 0.028, 0.034], seg=14, cap_end=True, color_fn=lambda x: [0.45 + 0.2 * x] * 3)
    n = 110
    for k in range(n):
        ring = k / n
        a = k * 2.399963
        rad = 0.034 * math.sqrt((k + 4) / (n + 4))
        base = np.array([rad * math.cos(a), height * 0.55, rad * math.sin(a)])
        out_d = np.array([math.cos(a), 0, math.sin(a)])
        L = 0.045 + 0.03 * rng.random()
        pts = []
        for s in np.linspace(0, 1, 6):
            p = base + out_d * L * (0.15 + 0.85 * rad / 0.034) * s + np.array([0, L * (0.9 * s - 0.35 * s * s * rad / 0.034), 0])
            pts.append(p)
        pts = np.array(pts)
        r = np.array([.0042, .004, .0038, .0036, .0042, .0052])
        out.merge(tube(pts, r, seg=5, cap_end=True, color_fn=lambda x: [0.62 + 0.38 * x ** 2] * 3))
    return out

def sponge(seed=10):
    rng = np.random.default_rng(seed)
    out = Mesh()
    nz = WaveNoise(seed, 3, 6, 30.0)
    for k, (h, r, ox, oz) in enumerate([(0.2, .022, 0, 0), (0.15, .019, .035, .012), (0.11, .017, -.02, .03)]):
        pts = np.array([[ox + 0.01 * math.sin(s * 3 + k), s * h, oz + 0.01 * math.cos(s * 2 + k)] for s in np.linspace(0, 1, 10)])
        rad = r * (1 + 0.25 * np.linspace(0, 1, 10) ** 3)
        o = tube(pts, rad, seg=14, cap_end=False, color_fn=lambda x: [0.55 + 0.4 * x] * 3)
        bump = nz(o.pos) * 0.003
        o.pos += o.nrm * bump[:, None]
        i = tube(pts[::-1], rad[::-1] * 0.72, seg=14, cap_end=True, color_fn=lambda x: [0.9 - 0.65 * x] * 3)
        i.idx = i.idx[:, [0, 2, 1]]
        # rim
        top = pts[-1]
        ang = np.linspace(0, 2 * np.pi, 15)
        ro = np.array([top + [math.cos(t) * rad[-1], 0, math.sin(t) * rad[-1]] for t in ang])
        ri = np.array([top + [math.cos(t) * rad[-1] * .72, 0, math.sin(t) * rad[-1] * .72] for t in ang])
        rim = Mesh(np.vstack([ro, ri]), np.array([(a, 15 + a, a + 1) for a in range(14)] + [(a + 1, 15 + a, 16 + a) for a in range(14)]))
        rim.col = np.ones((30, 3)) * 0.95; rim.uv = np.zeros((30, 2))
        o.compute_normals(); i.compute_normals(); rim.compute_normals()
        if rim.nrm[:, 1].mean() < 0:
            rim.idx = rim.idx[:, [0, 2, 1]]; rim.compute_normals()
        out.merge(o); out.merge(i); out.merge(rim)
    return out

def rock(seed, sx, sy, sz, rough=0.22, taper=0.0, subdiv=4):
    subdiv = ROCK_SUBDIV.get('v', subdiv)
    m = icosphere(subdiv)
    p = m.pos.copy()
    n = WaveNoise(seed, 5, 6, 1.6)
    n2 = WaveNoise(seed + 1, 3, 6, 6.0)
    d = 1 + rough * n(p * 1.0) + 0.1 * n2(p) + 0.035 * n2(p * 2.7)
    holes = np.clip(n2(p * 1.7) - 0.45, 0, 1) * 0.5
    d -= holes
    p = p * d[:, None]
    p[:, 1] += 0.35
    p = p * [sx, sy, sz] / 1.35
    if taper:
        k = np.clip(p[:, 1] / (sy * 1.2), 0, 1)
        p[:, 0] *= 1 - taper * k; p[:, 2] *= 1 - taper * k
    below = p[:, 1] < 0
    p[below, 1] *= 0.05
    p[:, 1] -= p[:, 1].min()
    m.pos = p
    ao = np.clip(0.55 + 1.6 * (d - 1) + 0.25 * np.clip(p[:, 1] / sy, 0, 1), 0.35, 1.0)
    m.col = np.stack([ao] * 3, -1)
    m.compute_normals()
    nrm = m.nrm
    # triplanar-ish uv
    ax = np.argmax(np.abs(nrm), 1)
    uv = np.where(ax[:, None] == 0, p[:, [2, 1]], np.where(ax[:, None] == 1, p[:, [0, 2]], p[:, [0, 1]]))
    m.uv = uv * 3.0
    return m

def arch(seed=12, w=0.42, h=0.26, depth=0.11, cave=False):
    rng = np.random.default_rng(seed)
    n = 26
    s = np.linspace(0, 1, n)
    ang = np.pi * s
    path = np.stack([-np.cos(ang) * w / 2, np.sin(ang) * h, np.zeros(n)], -1)
    path[:, 2] = 0.02 * np.sin(s * 5 + seed)
    r = 0.055 + 0.03 * (np.abs(s - 0.5) * 2) ** 2
    t = tube(path, r, seg=16, cap_end=False)
    # anisotropic depth
    t.pos[:, 2] *= depth / 0.06
    nz = WaveNoise(seed, 5, 6, 9.0)
    t.compute_normals()
    disp = nz(t.pos) * 0.028 - np.clip(nz(t.pos * 2.3 + 3) - 0.4, 0, 1) * 0.03
    t.pos += t.nrm * disp[:, None]
    t.pos[:, 1] = np.maximum(t.pos[:, 1], 0)
    m = t
    # feet boulders
    for sgn in (-1, 1):
        f = rock(seed + 3 + sgn, 0.13, 0.1, depth * 2.2, 0.25)
        f.transform(translate(sgn * w / 2, 0, 0))
        m.merge(f)
    if cave:
        ROCK_SUBDIV['v'] = 3
        back = rock(seed + 9, w * 1.15, h * 1.25, 0.12, 0.25)
        back.transform(translate(0, 0, -depth * 1.4))
        m.merge(back)
        roof = rock(seed + 11, w * 0.9, 0.09, depth * 2.6, 0.3)
        roof.transform(translate(0, h * 0.95, -depth * 0.3))
        m.merge(roof)
    ROCK_SUBDIV.clear()
    m.compute_normals()
    p = m.pos
    ao = 0.5 + 0.5 * np.clip(p[:, 1] / (h * 1.2), 0, 1)
    if m.col is not None:
        m.col = np.minimum(m.col, np.stack([ao] * 3, -1)) * 0.6 + np.stack([ao] * 3, -1) * 0.4
    nrm = m.nrm; ax = np.argmax(np.abs(nrm), 1)
    m.uv = np.where(ax[:, None] == 0, p[:, [2, 1]], np.where(ax[:, None] == 1, p[:, [0, 2]], p[:, [0, 1]])) * 3.0
    return m

def pebbles(seed=13):
    rng = np.random.default_rng(seed)
    out = Mesh()
    for k in range(8):
        m = icosphere(2)
        sx, sy, sz = 0.012 + 0.012 * rng.random(), 0.006 + 0.005 * rng.random(), 0.01 + 0.01 * rng.random()
        nz = WaveNoise(seed + k, 2, 4, 2.0)
        m.pos = m.pos * (1 + 0.08 * nz(m.pos))[:, None] * [sx, sy, sz]
        m.pos[:, 1] = np.maximum(m.pos[:, 1], -sy * 0.3)
        a = rng.random() * 2 * np.pi; rr = 0.04 * math.sqrt(rng.random())
        m.transform(translate(rr * math.cos(a), sy * 0.3, rr * math.sin(a)) @ rot_y(rng.random() * 6))
        v = 0.55 + 0.45 * rng.random()
        tint = np.array([v, v * (0.92 + 0.08 * rng.random()), v * (0.85 + 0.15 * rng.random())])
        m.col = np.tile(tint, (len(m.pos), 1)); m.uv = m.pos[:, [0, 2]] * 20
        m.compute_normals()
        out.merge(m)
    out.pos[:, 1] -= out.pos[:, 1].min()
    return out

def starfish(R=0.04):
    nr, na = 10, 120
    s = np.linspace(0, 1, nr)
    a = np.linspace(0, 2 * np.pi, na, endpoint=False)
    Sg, Ag = np.meshgrid(s, a, indexing='ij')
    star = R * (0.3 + 0.7 * (0.5 + 0.5 * np.cos(5 * Ag)) ** 1.8)
    rho = Sg * star
    h = 0.012 * (1 - Sg ** 2) ** 0.7 * (0.5 + 0.5 * star / R)
    bumps = 0.0015 * np.maximum(0, np.sin(rho * 300) * np.sin(Ag * 60))
    top = np.stack([rho * np.cos(Ag), h + bumps + 0.001, rho * np.sin(Ag)], -1).reshape(-1, 3)
    bot = np.stack([rho * np.cos(Ag), np.zeros_like(h), rho * np.sin(Ag)], -1).reshape(-1, 3)
    idx = grid_indices(nr, na, wrap=True)
    t = Mesh(top, idx[:, [0, 2, 1]]); b = Mesh(bot, idx)
    v = (0.75 + 0.25 * (bumps.reshape(-1) > 0.0005)) * (1 - 0.25 * Sg.reshape(-1))
    t.col = np.stack([v] * 3, -1); b.col = np.ones((len(bot), 3)) * 0.5
    t.uv = top[:, [0, 2]] * 25; b.uv = bot[:, [0, 2]] * 25
    t.compute_normals(); b.compute_normals()
    if t.nrm[:, 1].mean() < 0:
        t.idx = t.idx[:, [0, 2, 1]]; t.compute_normals()
    if b.nrm[:, 1].mean() > 0:
        b.idx = b.idx[:, [0, 2, 1]]; b.compute_normals()
    return t.merge(b)

def scallop(R=0.03):
    nr, na = 10, 40
    s = np.linspace(0.02, 1, nr); a = np.linspace(-1.2, 1.2, na)
    Sg, Ag = np.meshgrid(s, a, indexing='ij')
    rib = 0.0012 * np.cos(Ag * 30) * Sg
    x = Sg * R * np.sin(Ag); z = Sg * R * np.cos(Ag) - R * 0.4
    y = 0.012 * np.sin(Sg * np.pi * 0.9) + rib + 0.001
    top = np.stack([x, y, z], -1).reshape(-1, 3)
    m = Mesh(top, grid_indices(nr, na)); m.compute_normals()
    if m.nrm[:, 1].mean() < 0:
        m.idx = m.idx[:, [0, 2, 1]]; m.compute_normals()
    v = 0.75 + 0.25 * (np.cos(Ag * 30) * 0.5 + 0.5).reshape(-1) - 0.15 * ((Sg * 8) % 1 < 0.15).reshape(-1)
    m.col = np.stack([v, v * 0.95, v * 0.9], -1); m.uv = top[:, [0, 2]] * 20
    # hinge ears
    return m

def conch(L=0.06):
    n = 60
    s = np.linspace(0, 1, n)
    turns = 3.0
    ang = s * turns * 2 * np.pi
    rp = 0.002 + 0.016 * s ** 1.2
    path = np.stack([np.cos(ang) * rp, 0.034 * (1 - s) ** 1.1, np.sin(ang) * rp], -1)
    r = 0.0025 + 0.0125 * s ** 1.15
    m = tube(path, r, seg=14, cap_end=False, color_fn=lambda x: [0.62 + 0.38 * x] * 3)
    m.transform(rot_z(1.2)); m.pos[:, 1] -= m.pos[:, 1].min()
    m.uv = m.uv * [1, 30]
    return m

def kelp(seed=14, height=0.34, blades=6):
    rng = np.random.default_rng(seed)
    out = Mesh()
    for k in range(blades):
        a = rng.random() * 2 * np.pi
        base = np.array([0.02 * math.cos(a), 0, 0.02 * math.sin(a)])
        H = height * (0.55 + 0.45 * rng.random())
        n = 18
        s = np.linspace(0, 1, n)
        bend = np.array([math.cos(a), 0, math.sin(a)]) * 0.06 * rng.random()
        spine = base + np.outer(s, [0, H, 0]) + np.outer(s ** 2, bend) + np.outer(np.sin(s * 6 + k) * 0.01, [math.sin(a), 0, -math.cos(a)])
        side = np.array([-math.sin(a + 1.2), 0, math.cos(a + 1.2)])
        width = 0.022 * np.sin(np.clip(s, 0.02, 1) * np.pi * 0.95) ** 0.6 + 0.003
        pts = []
        cols = 7
        for i in range(n):
            for j in range(cols):
                u = j / (cols - 1) - 0.5
                ruffle = 0.006 * math.sin(i * 1.7 + j) * abs(u) * 2
                pts.append(spine[i] + side * width[i] * u * 2 + np.cross(side, [0, 1, 0]) * ruffle)
        m = Mesh(np.array(pts), grid_indices(n, cols))
        uu = np.tile(np.linspace(0, 1, cols), n); vv = np.repeat(s, cols)
        m.uv = np.stack([uu, vv * 3], -1)
        cv = 0.5 + 0.5 * vv
        m.col = np.stack([cv] * 3, -1)
        out.merge(m)
    out.compute_normals()
    return out

def grass(seed=15, height=0.13, n=40):
    rng = np.random.default_rng(seed)
    out = Mesh()
    for k in range(n):
        a = rng.random() * 2 * np.pi; rr = 0.045 * math.sqrt(rng.random())
        base = np.array([rr * math.cos(a), 0, rr * math.sin(a)])
        H = height * (0.5 + 0.5 * rng.random())
        lean = np.array([math.cos(a), 0, math.sin(a)]) * 0.04 * rng.random()
        side = np.array([-math.sin(a), 0, math.cos(a)])
        rows = 6
        pts = []
        for i in range(rows):
            s = i / (rows - 1)
            c = base + np.array([0, H * s, 0]) + lean * s * s
            w = 0.003 * (1 - s) + 0.0006
            pts += [c - side * w, c + side * w]
        m = Mesh(np.array(pts), grid_indices(rows, 2))
        m.uv = np.array([[j, i / (rows - 1)] for i in range(rows) for j in (0, 1)])
        v = np.repeat(np.linspace(0.45, 1.0, rows), 2)
        m.col = np.stack([v] * 3, -1)
        out.merge(m)
    out.compute_normals()
    return out

# ------------------------------------------------------------- aquarium
def rounded_box(w, h, d, e=0.12, nu=32, nv=16):
    """Superellipsoid box, origin at bottom centre."""
    u = np.linspace(-np.pi, np.pi, nu); v = np.linspace(-np.pi / 2, np.pi / 2, nv)
    U, V = np.meshgrid(u, v, indexing='ij')
    def f(x, p): return np.sign(x) * np.abs(x) ** p
    x = f(np.cos(V), e) * f(np.cos(U), e); z = f(np.cos(V), e) * f(np.sin(U), e); y = f(np.sin(V), e)
    pos = np.stack([x * w / 2, (y + 1) * h / 2, z * d / 2], -1).reshape(-1, 3)
    m = Mesh(pos, grid_indices(nu, nv))
    m.compute_normals()
    c = np.array([0, h / 2, 0])
    if (m.nrm * (m.pos - c)).sum(1).mean() < 0:
        m.idx = m.idx[:, [0, 2, 1]]; m.compute_normals()
    m.uv = pos[:, [0, 1]]
    return m

def box(w, h, d, cx=0, cy=0, cz=0):
    x0, x1, y0, y1, z0, z1 = cx - w / 2, cx + w / 2, cy - h / 2, cy + h / 2, cz - d / 2, cz + d / 2
    faces = [((x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1), (1, 0, 0)),
             ((x0, y0, z1), (x0, y1, z1), (x0, y1, z0), (x0, y0, z0), (-1, 0, 0)),
             ((x0, y1, z0), (x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (0, 1, 0)),
             ((x0, y0, z1), (x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (0, -1, 0)),
             ((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), (0, 0, 1)),
             ((x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0), (0, 0, -1))]
    pos, nrm, idx, uv = [], [], [], []
    for a, b, c, dd, n in faces:
        k = len(pos)
        pos += [a, b, c, dd]; nrm += [n] * 4; uv += [(0, 0), (0, 1), (1, 1), (1, 0)]
        idx += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
    m = Mesh(np.array(pos, float), np.array(idx), np.array(uv, float)); m.nrm = np.array(nrm, float)
    # ensure outward winding
    fn = np.cross(m.pos[m.idx[:, 1]] - m.pos[m.idx[:, 0]], m.pos[m.idx[:, 2]] - m.pos[m.idx[:, 0]])
    fnn = m.nrm[m.idx[:, 0]]
    bad = (fn * fnn).sum(1) < 0
    m.idx[bad] = m.idx[bad][:, [0, 2, 1]]
    return m

def build_tank(out):
    W, H, D, T = 1.2, 0.65, 0.5, 0.01
    BASE = 0.12
    g = GLB()
    glass = g.material('Glass', (0.75, 0.92, 0.95, 0.12), rough=0.05, alpha='BLEND', double=True, extras={'role': 'glass'})
    edge = g.material('GlassEdge', (0.55, 0.85, 0.8, 0.55), rough=0.1, alpha='BLEND', extras={'role': 'glass-edge'})
    cab = g.material('Cabinet', (0.07, 0.09, 0.11, 1), rough=0.38, metallic=0.2, extras={'role': 'cabinet'})
    acc = g.material('CabinetAccent', (0.75, 0.8, 0.82, 1), rough=0.25, metallic=0.8, extras={'role': 'trim'})
    trim = g.material('Trim', (0.05, 0.06, 0.07, 1), rough=0.4, metallic=0.3, extras={'role': 'trim'})
    led = g.material('LED', (1, 1, 1, 1), rough=0.3, emissive=(0.7, 0.9, 1.0), extras={'role': 'led'})
    # glass panes (thin boxes)
    y0 = BASE
    panes = Mesh()
    for s in (-1, 1):
        panes.merge(box(W, H, T, 0, y0 + H / 2, s * (D / 2 - T / 2)))
        panes.merge(box(T, H, D - 2 * T, s * (W / 2 - T / 2), y0 + H / 2, 0))
    panes.merge(box(W, T, D, 0, y0 + T / 2, 0))
    edges = Mesh()
    for sx in (-1, 1):
        for sz in (-1, 1):
            edges.merge(box(0.012, H, 0.012, sx * (W / 2 - 0.006), y0 + H / 2, sz * (D / 2 - 0.006)))
    for yy in (y0 + 0.004, y0 + H - 0.004):
        for s in (-1, 1):
            edges.merge(box(W, 0.008, 0.012, 0, yy, s * (D / 2 - 0.006)))
            edges.merge(box(0.012, 0.008, D, s * (W / 2 - 0.006), yy, 0))
    cabinet = rounded_box(W + 0.06, BASE - 0.004, D + 0.06, 0.1)
    accent = box(W + 0.064, 0.006, D + 0.064, 0, BASE - 0.008, 0)
    plinth = box(W - 0.02, 0.012, D - 0.04, 0, 0.006, 0)
    # top rim + LED fixture
    rim = Mesh()
    for s in (-1, 1):
        rim.merge(box(W + 0.004, 0.012, 0.03, 0, y0 + H + 0.006, s * (D / 2 - 0.015)))
        rim.merge(box(0.03, 0.012, D, s * (W / 2 - 0.015), y0 + H + 0.006, 0))
    fixture = rounded_box(W * 0.9, 0.022, 0.16, 0.2, 40, 12)
    fixture.transform(translate(0, y0 + H + 0.06, 0))
    for s in (-1, 1):
        rim.merge(box(0.012, 0.05, 0.012, s * W * 0.4, y0 + H + 0.035, 0.0))
    ledm = box(W * 0.86, 0.003, 0.12, 0, y0 + H + 0.059, 0)
    nodes = [
        g.node('Cabinet', g.mesh('Cabinet', [(cabinet, cab), (plinth, trim)])),
        g.node('Accent', g.mesh('Accent', [(accent, acc)])),
        g.node('Rim', g.mesh('Rim', [(rim, trim), (fixture, trim)])),
        g.node('LEDStrip', g.mesh('LEDStrip', [(ledm, led)])),
        g.node('GlassEdges', g.mesh('GlassEdges', [(edges, edge)])),
        g.node('GlassPanes', g.mesh('GlassPanes', [(panes, glass)])),
    ]
    g.node('Aquarium', None, children=nodes, root=True,
           extras={'interior': {'width': W - 2 * T, 'height': H, 'depth': D - 2 * T, 'floorY': BASE + T}})
    return g.save(os.path.join(out, 'aquarium_panorama.glb'))

# ------------------------------------------------------------- export
DECOR = {
    # name: (folder, builder, texture kind, role extras)
    'coral_branching': ('corals', lambda: branching_coral(3), 'coral', dict(sway=0.15, fluor=1)),
    'coral_brain':     ('corals', lambda: brain_coral(4), 'coral', dict(sway=0, fluor=0.6)),
    'coral_fan':       ('corals', lambda: fan_coral(5), 'coral', dict(sway=0.5, fluor=0.4)),
    'coral_plate':     ('corals', lambda: plate_coral(6), 'coral', dict(sway=0, fluor=0.8)),
    'coral_soft':      ('corals', lambda: soft_coral(7), 'coral', dict(sway=0.8, fluor=0.5)),
    'coral_tube':      ('corals', lambda: tube_coral(8), 'coral', dict(sway=0, fluor=0.7)),
    'anemone':         ('corals', lambda: anemone(9), 'plain', dict(sway=1.4, fluor=1)),
    'sponge':          ('corals', lambda: sponge(10), 'coral', dict(sway=0, fluor=0.2)),
    'rock_boulder':    ('rocks', lambda: rock(21, 0.26, 0.18, 0.22, 0.24), 'rock', dict(sway=0, fluor=0)),
    'rock_ledge':      ('rocks', lambda: rock(22, 0.42, 0.13, 0.22, 0.2), 'rock', dict(sway=0, fluor=0)),
    'rock_pillar':     ('rocks', lambda: rock(23, 0.17, 0.44, 0.16, 0.2, taper=0.35), 'rock', dict(sway=0, fluor=0)),
    'reef_arch':       ('reefs', lambda: arch(31, 0.42, 0.24, 0.07), 'rock', dict(sway=0, fluor=0)),
    'reef_cave':       ('reefs', lambda: arch(32, 0.36, 0.17, 0.09, cave=True), 'rock', dict(sway=0, fluor=0)),
    'stones':          ('rocks', lambda: pebbles(13), 'plain', dict(sway=0, fluor=0)),
    'shell_scallop':   ('reefs', lambda: scallop(), 'plain', dict(sway=0, fluor=0)),
    'shell_conch':     ('reefs', lambda: conch(), 'plain', dict(sway=0, fluor=0)),
    'starfish':        ('reefs', lambda: starfish(), 'plain', dict(sway=0, fluor=0.2)),
    'seaweed_kelp':    ('plants', lambda: kelp(14), 'leaf', dict(sway=1.6, fluor=0)),
    'seaweed_grass':   ('plants', lambda: grass(15), 'leaf', dict(sway=1.2, fluor=0)),
}

TEXCACHE = {}
def get_tex(kind):
    if kind not in TEXCACHE:
        TEXCACHE[kind] = {'coral': lambda: jpg_bytes(tex_coral()), 'rock': lambda: jpg_bytes(tex_rock()),
                          'plain': lambda: jpg_bytes(tex_plain()), 'leaf': lambda: jpg_bytes(tex_leaf())}[kind]()
    return TEXCACHE[kind]

def export_decor(root, names=None):
    stats = {}
    for name, (folder, fn, tk, extras) in DECOR.items():
        if names and name not in names:
            continue
        m = fn()
        if m.nrm is None or len(m.nrm) != len(m.pos):
            m.compute_normals()
        if m.uv is None:
            m.uv = m.pos[:, [0, 2]] * 10
        if m.col is None:
            m.col = np.ones((len(m.pos), 3))
        g = GLB()
        tex = g.image(get_tex(tk), 'image/jpeg')
        double = name.startswith('seaweed') or name in ('shell_scallop',)
        mat = g.material('Decor_' + name, tex=tex, rough=0.8 if tk == 'rock' else 0.6, double=double,
                         extras=dict(role='decor', **extras))
        mesh = g.mesh(name, [(m, mat)])
        bb0 = m.pos.min(0); bb1 = m.pos.max(0)
        g.node(name, mesh, root=True, extras={'bbox': [bb0.tolist(), bb1.tolist()], **extras})
        d = os.path.join(root, folder); os.makedirs(d, exist_ok=True)
        size = g.save(os.path.join(d, name + '.glb'))
        stats[name] = (size, len(m.pos), len(m.idx), [round(float(x), 3) for x in (bb1 - bb0)])
        print(name, stats[name])
    return stats

if __name__ == '__main__':
    root = sys.argv[1]
    names = sys.argv[2:]
    if not names or 'aquarium' in names:
        os.makedirs(os.path.join(root, 'aquarium'), exist_ok=True)
        print('aquarium', build_tank(os.path.join(root, 'aquarium')))
    export_decor(root, [n for n in names if n != 'aquarium'] or None)
