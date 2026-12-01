"""Procedural reef fish GLB generator (original work, CC0 / project license).

Each fish: lofted body with species-specific side profile, membranous
dorsal/anal/caudal/pelvic fins (part of the Body mesh, animated by the
vertex-shader body wave at runtime), separate pectoral fin nodes FinL/FinR
(flapped at runtime), glossy eyes, and a painted side-projection texture.
Model space: head points +Z, total length ~1.0, origin at body centre.
"""
import math, sys, os
import numpy as np
from PIL import Image, ImageFilter
from gen_common import *

TEX = 512
BODY_V = 0.8125           # body/fin side view occupies v in [0, BODY_V]

def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)

def mix(a, b, m):
    m = np.asarray(m)[..., None]
    return a * (1 - m) + b * m

# ------------------------------------------------------------------ species
# profile: (t, top, bottom, width factor) with t=0 peduncle, t=1 snout
SPECIES = {
 'clownfish': dict(Lb=0.80, prof=[(0,.042,-.042,.55),(.12,.07,-.065,.6),(.35,.15,-.125,.62),(.6,.175,-.15,.62),(.8,.15,-.125,.64),(.93,.085,-.075,.62),(1,.012,-.022,.5)],
   dorsal=[dict(a=.24,b=.56,edge=[(0,-.03,.0),(.15,-.02,.085),(.55,0,.105),(.9,.01,.07),(1,.012,.0)]),
           dict(a=.55,b=.82,edge=[(0,-.0,.0),(.08,-.01,.05),(.5,-.01,.07),(.9,-.0,.06),(1,.0,0)])],
   anal=[dict(a=.16,b=.42,edge=[(0,-.03,0),(.2,-.02,.075),(.6,0,.085),(1,.01,0)])],
   pelvic=dict(t=.62,len=.09,drop=.06),
   caudal=dict(edge=[(0,-.07,-.10),(.15,-.13,-.12),(.35,-.17,-.08),(.5,-.18,0),(.65,-.17,.08),(.85,-.13,.12),(1,-.07,.10)]),
   pect=dict(t=.7,len=.12,spread=.07,round=True), eye=dict(t=.88,y=.035,r=.034), eyecol=((250,120,30),(20,20,20)), sheen=.35),
 'blue_tang': dict(Lb=.80, prof=[(0,.035,-.035,.38),(.1,.065,-.06,.36),(.35,.2,-.17,.34),(.6,.215,-.19,.34),(.82,.16,-.15,.36),(.95,.07,-.06,.4),(1,.01,-.035,.4)],
   dorsal=[dict(a=.1,b=.86,edge=[(0,-.03,0),(.08,-.02,.06),(.5,-.01,.07),(.9,.0,.06),(1,.0,0)])],
   anal=[dict(a=.08,b=.6,edge=[(0,-.03,0),(.1,-.02,.06),(.6,0,.065),(1,.0,0)])],
   pelvic=dict(t=.66,len=.07,drop=.05),
   caudal=dict(edge=[(0,-.05,-.08),(.1,-.2,-.19),(.3,-.18,-.12),(.5,-.15,0),(.7,-.18,.12),(.9,-.2,.19),(1,-.05,.08)]),
   pect=dict(t=.74,len=.13,spread=.06,round=False), eye=dict(t=.86,y=.06,r=.036), eyecol=((40,40,40),(5,5,5)), sheen=.45),
 'yellow_tang': dict(Lb=.82, prof=[(0,.035,-.035,.32),(.12,.075,-.07,.3),(.38,.22,-.2,.28),(.62,.225,-.21,.28),(.8,.16,-.16,.3),(.9,.08,-.09,.34),(1,.0,-.05,.4)],
   dorsal=[dict(a=.12,b=.82,edge=[(0,-.03,0),(.12,-.04,.1),(.45,-.02,.15),(.8,.0,.11),(1,.0,0)])],
   anal=[dict(a=.1,b=.62,edge=[(0,-.03,0),(.15,-.03,.1),(.55,-.01,.13),(1,.0,0)])],
   pelvic=dict(t=.66,len=.06,drop=.05),
   caudal=dict(edge=[(0,-.05,-.08),(.12,-.16,-.16),(.35,-.15,-.09),(.5,-.14,0),(.65,-.15,.09),(.88,-.16,.16),(1,-.05,.08)]),
   pect=dict(t=.72,len=.11,spread=.06,round=False), eye=dict(t=.83,y=.07,r=.034), eyecol=((25,25,25),(0,0,0)), sheen=.45),
 'butterflyfish': dict(Lb=.84, prof=[(0,.035,-.035,.3),(.12,.08,-.075,.28),(.38,.2,-.18,.26),(.6,.2,-.18,.26),(.76,.13,-.11,.3),(.84,.05,-.03,.4),(.9,.022,-.008,.5),(1,.012,.0,.6)],
   dorsal=[dict(a=.14,b=.74,edge=[(0,-.03,0),(.1,-.05,.1),(.4,-.03,.13),(.75,-.0,.08),(1,.0,0)])],
   anal=[dict(a=.12,b=.52,edge=[(0,-.03,0),(.15,-.04,.1),(.6,-.01,.09),(1,.0,0)])],
   pelvic=dict(t=.62,len=.07,drop=.05),
   caudal=dict(edge=[(0,-.05,-.08),(.15,-.11,-.11),(.5,-.13,0),(.85,-.11,.11),(1,-.05,.08)]),
   pect=dict(t=.66,len=.1,spread=.05,round=True), eye=dict(t=.76,y=.03,r=.028), eyecol=((20,20,20),(0,0,0)), sheen=.3),
 'emperor_angelfish': dict(Lb=.82, prof=[(0,.04,-.04,.34),(.12,.085,-.08,.32),(.38,.21,-.19,.3),(.62,.215,-.195,.3),(.82,.15,-.14,.34),(.94,.06,-.06,.4),(1,.01,-.02,.4)],
   dorsal=[dict(a=.08,b=.84,edge=[(0,-.07,.02),(.12,-.06,.11),(.35,-.02,.08),(.7,.0,.05),(1,.0,0)])],
   anal=[dict(a=.06,b=.56,edge=[(0,-.06,.02),(.15,-.05,.1),(.5,-.01,.07),(1,.0,0)])],
   pelvic=dict(t=.62,len=.09,drop=.07),
   caudal=dict(edge=[(0,-.05,-.08),(.15,-.13,-.12),(.5,-.16,0),(.85,-.13,.12),(1,-.05,.08)]),
   pect=dict(t=.7,len=.12,spread=.06,round=True), eye=dict(t=.84,y=.045,r=.032), eyecol=((60,60,70),(0,0,0)), sheen=.45),
 'royal_gramma': dict(Lb=.82, prof=[(0,.04,-.04,.5),(.15,.075,-.07,.5),(.4,.125,-.115,.5),(.65,.13,-.12,.5),(.85,.1,-.09,.52),(.95,.055,-.05,.5),(1,.01,-.02,.45)],
   dorsal=[dict(a=.14,b=.8,edge=[(0,-.03,0),(.1,-.02,.07),(.5,-.01,.07),(.85,.0,.06),(1,.0,0)])],
   anal=[dict(a=.1,b=.46,edge=[(0,-.03,0),(.2,-.02,.07),(.6,0,.07),(1,.0,0)])],
   pelvic=dict(t=.68,len=.1,drop=.07),
   caudal=dict(edge=[(0,-.05,-.07),(.12,-.17,-.12),(.35,-.14,-.06),(.5,-.13,0),(.65,-.14,.06),(.88,-.17,.12),(1,-.05,.07)]),
   pect=dict(t=.74,len=.1,spread=.05,round=True), eye=dict(t=.88,y=.03,r=.03), eyecol=((240,200,40),(10,10,10)), sheen=.4),
 'banggai_cardinal': dict(Lb=.72, prof=[(0,.04,-.04,.4),(.15,.08,-.075,.38),(.4,.17,-.16,.36),(.65,.18,-.17,.36),(.85,.13,-.12,.4),(.95,.06,-.06,.42),(1,.01,-.025,.4)],
   dorsal=[dict(a=.6,b=.76,edge=[(0,-.03,0),(.3,-.04,.18),(.55,-.02,.16),(1,.0,0)]),
           dict(a=.26,b=.52,edge=[(0,-.03,0),(.2,-.14,.22),(.4,-.08,.14),(1,.0,0)])],
   anal=[dict(a=.18,b=.46,edge=[(0,-.03,0),(.2,-.14,.21),(.45,-.06,.12),(1,.0,0)])],
   pelvic=dict(t=.64,len=.17,drop=.15),
   caudal=dict(edge=[(0,-.05,-.08),(.08,-.34,-.27),(.22,-.2,-.1),(.5,-.12,0),(.78,-.2,.1),(.92,-.34,.27),(1,-.05,.08)]),
   pect=dict(t=.72,len=.12,spread=.05,round=True), eye=dict(t=.87,y=.035,r=.04), eyecol=((210,180,60),(0,0,0)), sheen=.65),
 'green_chromis': dict(Lb=.76, prof=[(0,.035,-.035,.45),(.15,.07,-.06,.45),(.4,.14,-.12,.44),(.65,.145,-.125,.44),(.85,.1,-.09,.46),(.95,.05,-.045,.45),(1,.008,-.02,.42)],
   dorsal=[dict(a=.18,b=.8,edge=[(0,-.03,0),(.1,-.02,.06),(.5,-.01,.065),(.85,.0,.06),(1,.0,0)])],
   anal=[dict(a=.12,b=.42,edge=[(0,-.03,0),(.2,-.03,.07),(.6,-.01,.06),(1,.0,0)])],
   pelvic=dict(t=.66,len=.07,drop=.05),
   caudal=dict(edge=[(0,-.05,-.07),(.1,-.25,-.16),(.3,-.16,-.06),(.5,-.12,0),(.7,-.16,.06),(.9,-.25,.16),(1,-.05,.07)]),
   pect=dict(t=.72,len=.1,spread=.05,round=False), eye=dict(t=.87,y=.03,r=.034), eyecol=((40,60,60),(0,0,0)), sheen=.7),
 'scalare': dict(Lb=.72, prof=[(0,.04,-.04,.24),(.15,.09,-.085,.22),(.42,.2,-.19,.2),(.62,.2,-.19,.2),(.8,.13,-.12,.24),(.92,.055,-.05,.3),(1,.01,-.02,.34)],
   dorsal=[dict(a=.18,b=.78,edge=[(0,-.06,0),(.12,-.24,.4),(.22,-.2,.36),(.5,-.08,.2),(.8,-.0,.08),(1,.0,0)])],
   anal=[dict(a=.16,b=.66,edge=[(0,-.06,0),(.12,-.22,.38),(.22,-.18,.33),(.5,-.07,.18),(1,.0,0)])],
   pelvic=dict(t=.68,len=.36,drop=.34),
   caudal=dict(edge=[(0,-.05,-.09),(.04,-.26,-.21),(.15,-.17,-.12),(.5,-.15,0),(.85,-.17,.12),(.96,-.26,.21),(1,-.05,.09)]),
   pect=dict(t=.72,len=.1,spread=.04,round=True), eye=dict(t=.86,y=.04,r=.036), eyecol=((190,40,30),(0,0,0)), sheen=.55),
 'mandarinfish': dict(Lb=.78, prof=[(0,.04,-.035,.6),(.15,.075,-.06,.7),(.4,.11,-.085,.78),(.65,.12,-.09,.82),(.85,.11,-.085,.85),(.95,.07,-.06,.8),(1,.015,-.025,.6)],
   dorsal=[dict(a=.6,b=.76,edge=[(0,-.03,0),(.25,-.03,.13),(.6,-.02,.12),(1,.0,0)]),
           dict(a=.14,b=.55,edge=[(0,-.03,0),(.15,-.03,.08),(.6,-.01,.08),(1,.0,0)])],
   anal=[dict(a=.1,b=.5,edge=[(0,-.03,0),(.15,-.02,.07),(.6,0,.065),(1,.0,0)])],
   pelvic=dict(t=.74,len=.1,drop=.06),
   caudal=dict(edge=[(0,-.05,-.07),(.15,-.16,-.11),(.5,-.21,0),(.85,-.16,.11),(1,-.05,.07)]),
   pect=dict(t=.76,len=.15,spread=.09,round=True), eye=dict(t=.86,y=.06,r=.036), eyecol=((230,120,40),(0,0,0)), sheen=.4),
}

NS = 64  # body rings
SEG = 28 # ring segments

def build_profile(sp):
    ts, vals = catmull(sp['prof'], 400)
    return ts, vals

class Fish:
    def __init__(self, key):
        self.key = key
        sp = self.sp = SPECIES[key]
        self.Lb = sp['Lb']
        self.zb1 = 0.5; self.zb0 = 0.5 - self.Lb
        self.ts, v = build_profile(sp)
        self.top_v, self.bot_v, self.wf_v = v[:, 0], v[:, 1], v[:, 2]

    def prof(self, t):
        t = np.clip(t, 0, 1)
        top = np.interp(t, self.ts, self.top_v); bot = np.interp(t, self.ts, self.bot_v)
        wf = np.interp(t, self.ts, self.wf_v)
        return top, bot, wf

    def z_of(self, t):
        return self.zb0 + t * self.Lb

    def t_of(self, z):
        return (z - self.zb0) / self.Lb

    # ----- geometry
    def body(self):
        s = np.linspace(0, 1, NS)
        t = s - 0.06 * np.sin(2 * np.pi * s) / (2 * np.pi) * 3  # cluster at ends
        t = np.clip((1 - np.cos(np.pi * s)) / 2 * 0.6 + s * 0.4, 0, 1)
        top, bot, wf = self.prof(t)
        yc = (top + bot) / 2; hh = (top - bot) / 2; hw = wf * hh
        a = np.linspace(0, 2 * np.pi, SEG, endpoint=False)
        e = 2.4
        ca, sa = np.cos(a), np.sin(a)
        px = np.sign(sa) * np.abs(sa) ** (2 / e)
        py = np.sign(ca) * np.abs(ca) ** (2 / e)
        pos = []
        for i in range(NS):
            # flatter belly + slight keel at back
            x = hw[i] * px
            y = yc[i] + hh[i] * py
            z = np.full(SEG, self.z_of(t[i]))
            pos.append(np.stack([x, y, z], -1))
        pos = np.concatenate(pos)
        idx = grid_indices(NS, SEG, wrap=True)
        m = Mesh(pos, idx)
        # snout tip and peduncle cap
        tip = len(m.pos); m.pos = np.vstack([m.pos, [0, yc[-1], self.zb1 + 0.006]])
        base = (NS - 1) * SEG
        cap = [(base + k, tip, base + (k + 1) % SEG) for k in range(SEG)]
        pc = len(m.pos); m.pos = np.vstack([m.pos, [0, yc[0], self.zb0 - 0.004]])
        cap2 = [(k, (k + 1) % SEG, pc) for k in range(SEG)]
        m.idx = np.vstack([m.idx, cap, cap2])
        fix_winding(m, center=None) if False else None
        m.compute_normals()
        # make sure normals point outwards (check one)
        c = np.array([0, yc[NS // 2], self.z_of(t[NS // 2])])
        if np.dot(m.nrm[NS // 2 * SEG + SEG // 4], m.pos[NS // 2 * SEG + SEG // 4] - c) < 0:
            m.idx = m.idx[:, [0, 2, 1]]; m.compute_normals()
        return m

    def membrane(self, base, edge, nr=8, ruffle=0.004, tilt=0.0, xoff=0.0):
        """base/edge: (ns,2) arrays of (z,y). Returns double-sided-ready mesh in plane x~0."""
        ns = len(base)
        r = np.linspace(0, 1, nr)
        Z = base[:, 0][:, None] * (1 - r) + edge[:, 0][:, None] * r
        Y = base[:, 1][:, None] * (1 - r) + edge[:, 1][:, None] * r
        sidx = np.arange(ns)[:, None] / max(ns - 1, 1)
        X = ruffle * np.sin(sidx * 38) * r + xoff + np.sin(tilt) * r * np.hypot(edge[:, 0] - base[:, 0], edge[:, 1] - base[:, 1])[:, None]
        pos = np.stack([X, Y, Z], -1).reshape(-1, 3)
        m = Mesh(pos, grid_indices(ns, nr))
        m.compute_normals()
        return m

    def fin_curves(self, fin, upper=True, ns=36):
        s = np.linspace(0, 1, ns)
        tb = fin['a'] + (fin['b'] - fin['a']) * s
        top, bot, _ = self.prof(tb)
        zb = self.z_of(tb)
        yb = (top - 0.012) if upper else (bot + 0.012)
        _, ev = catmull([(e[0], e[1], e[2]) for e in fin['edge']], ns)
        dz, dh = ev[:, 0], ev[:, 1]
        ze = zb + dz
        ye = (top + dh) if upper else (bot - dh)
        return np.stack([zb, yb], -1), np.stack([ze, ye], -1)

    def caudal_curves(self, ns=40):
        top, bot, _ = self.prof(0.0)
        top2, bot2, _ = self.prof(0.04)
        yc0 = (top + bot) / 2; hp = (top2 - bot2) / 2 * 0.95
        s = np.linspace(0, 1, ns)
        base = np.stack([np.full(ns, self.zb0 + 0.025), yc0 - hp + 2 * hp * s], -1)
        _, ev = catmull(self.sp['caudal']['edge'], ns)
        edge = np.stack([self.zb0 + 0.02 + ev[:, 0], yc0 + ev[:, 1]], -1)
        return base, edge

    def pelvic_curves(self, ns=10):
        p = self.sp['pelvic']
        t = p['t']; top, bot, _ = self.prof(t)
        zb = self.z_of(np.linspace(t, t - 0.06, ns))
        b = self.prof(self.t_of(zb))[1] + 0.01
        base = np.stack([zb, b], -1)
        s = np.linspace(0, 1, ns)
        edge = np.stack([zb - p['len'] * (0.6 + 0.4 * s) * (1 - 0.5 * s), b - p['drop'] * (1 - s) ** 0.7 - 0.005], -1)
        edge[-1] = base[-1] + [-0.005, -0.004]
        return base, edge

    def build(self):
        self.body_mesh = self.body()
        self.fins = []  # (name, base, edge)
        for i, d in enumerate(self.sp['dorsal']):
            b, e = self.fin_curves(d, True)
            self.fins.append(('dorsal%d' % i, b, e, True))
        for i, d in enumerate(self.sp['anal']):
            b, e = self.fin_curves(d, False)
            self.fins.append(('anal%d' % i, b, e, False))
        b, e = self.caudal_curves()
        self.fins.append(('caudal', b, e, None))
        b, e = self.pelvic_curves()
        self.fins.append(('pelvic', b, e, False))
        # bbox for texture projection
        pts = [self.body_mesh.pos[:, [2, 1]]] + [np.vstack([f[1], f[2]]) for f in self.fins]
        allp = np.vstack(pts)
        pad = 0.01
        self.zmin, self.ymin = allp.min(0) - pad
        self.zmax, self.ymax = allp.max(0) + pad
        # finmesh
        fm = Mesh()
        for name, b, e, up in self.fins:
            if name == 'pelvic':
                for side in (-1, 1):
                    fm.merge(self.membrane(b, e, nr=6, ruffle=0.002, tilt=side * 0.35, xoff=side * 0.012))
            else:
                fm.merge(self.membrane(b, e, nr=9))
        self.fin_mesh = fm
        self.body_mesh.uv = self.side_uv(self.body_mesh.pos)
        self.fin_mesh.uv = self.side_uv(self.fin_mesh.pos)

    def side_uv(self, pos):
        u = (pos[:, 2] - self.zmin) / (self.zmax - self.zmin)
        v = (self.ymax - pos[:, 1]) / (self.ymax - self.ymin) * BODY_V
        return np.stack([u, v], -1)

    def pect_mesh(self):
        p = self.sp['pect']
        L, spread = p['len'], p['spread']
        ns, nr = 14, 7
        s = np.linspace(0, 1, ns)
        base = np.stack([np.zeros(ns), (s - 0.5) * 0.03], -1)  # (z,y) local
        if p['round']:
            ang = (s - 0.5) * 1.6
            edge = np.stack([-L * np.cos(ang) * (0.85 + 0.15 * np.cos(ang * 2)), (s - 0.5) * 0.03 + L * np.sin(ang) * 0.75], -1)
        else:
            ang = (s - 0.5) * 1.2
            ln = L * (0.55 + 0.45 * s ** 1.3)
            edge = np.stack([-ln * np.cos(ang - .2), (s - 0.5) * 0.03 + ln * np.sin(ang - .2) * .8], -1)
        m = self.membrane(base, edge, nr=nr, ruffle=0.002)
        # uv into strip region
        z = m.pos[:, 2]; y = m.pos[:, 1]
        u = 0.02 + (z + L * 1.05) / (L * 1.1) * 0.46
        v = BODY_V + 0.015 + (y + L * 0.8) / (L * 1.6) * (1 - BODY_V - 0.03)
        m.uv = np.stack([u, v], -1)
        self.pect_L = L
        return m

    def eye_mesh(self):
        e = self.sp['eye']
        m = uv_sphere(1.0, 18, 12)
        d = m.nrm
        # planar uv facing +x
        m.uv = np.stack([0.5 + d[:, 2] * 0.5, 0.5 - d[:, 1] * 0.5], -1)
        m.pos = m.pos * [e['r'] * 0.55, e['r'], e['r']]
        m.compute_normals()
        return m

    # ----- texture
    def paint(self):
        H = TEX; W = TEX
        jj, ii = np.meshgrid(np.arange(W), np.arange(H))
        u = (jj + 0.5) / W; v = (ii + 0.5) / H
        Z = self.zmin + u * (self.zmax - self.zmin)
        Y = self.ymax - v / BODY_V * (self.ymax - self.ymin)
        t = self.t_of(Z)
        top, bot, _ = self.prof(t)
        yc = (top + bot) / 2; hh = np.maximum((top - bot) / 2, 1e-4)
        rel = (Y - yc) / hh
        inbody = (t >= -0.01) & (t <= 1.0) & (Y <= top + 0.004) & (Y >= bot - 0.004)
        # fin maps via dense splat
        finid = np.full((H, W), -1); finr = np.zeros((H, W)); fins_s = np.zeros((H, W))
        names = []
        for k, (name, b, e, up) in enumerate(self.fins):
            names.append(name)
            ns = 220; nr = 90
            sb = np.linspace(0, 1, len(b)); sd = np.linspace(0, 1, ns)
            bz = np.interp(sd, sb, b[:, 0]); by = np.interp(sd, sb, b[:, 1])
            ez = np.interp(sd, sb, e[:, 0]); ey = np.interp(sd, sb, e[:, 1])
            r = np.linspace(0, 1, nr)
            ZZ = bz[:, None] * (1 - r) + ez[:, None] * r
            YY = by[:, None] * (1 - r) + ey[:, None] * r
            px = ((ZZ - self.zmin) / (self.zmax - self.zmin) * W).astype(int).clip(0, W - 1)
            py = ((self.ymax - YY) / (self.ymax - self.ymin) * BODY_V * H).astype(int).clip(0, H - 1)
            finid[py, px] = k
            finr[py, px] = np.broadcast_to(r, ZZ.shape)
            fins_s[py, px] = np.broadcast_to(sd[:, None], ZZ.shape)
        # fill tiny holes
        for _ in range(2):
            hole = finid < 0
            for dy, dx in ((0, 1), (1, 0), (0, -1), (-1, 0)):
                sh = np.roll(np.roll(finid, dy, 0), dx, 1)
                shr = np.roll(np.roll(finr, dy, 0), dx, 1); shs = np.roll(np.roll(fins_s, dy, 0), dx, 1)
                fill = hole & (sh >= 0)
                finid[fill] = sh[fill]; finr[fill] = shr[fill]; fins_s[fill] = shs[fill]
                hole = finid < 0
        ctx = dict(Z=Z, Y=Y, t=t, rel=rel, top=top, bot=bot, yc=yc, hh=hh, inbody=inbody,
                   finid=finid, finr=finr, fins=fins_s, names=names, u=u, v=v)
        rgb, alpha = PAINTERS[self.key](self, ctx)
        # common shading: countershade + scales + operculum + mouth
        shade = np.ones((H, W))
        shade *= np.where(inbody, 1.0 - 0.16 * np.clip(rel, 0, 1) ** 1.5 + 0.10 * np.clip(-rel, 0, 1), 1.0)
        scales = 0.5 + 0.5 * np.sin(Z * 260 + Y * 150) * np.sin(Z * 260 - Y * 150)
        shade *= np.where(inbody & (t < 0.82), 0.95 + 0.07 * scales, 1.0)
        e = self.sp['eye']
        gz = self.z_of(e['t'] - 0.1); gy = e['y'] - 0.01
        dd = np.hypot((Z - gz) * 1.0, (Y - gy) * 0.8)
        oper = np.exp(-((dd - 0.09) / 0.006) ** 2) * (Z < gz + 0.02) * inbody
        shade *= 1 - 0.18 * oper
        mz = self.zb1 - 0.025
        mouth = np.exp(-((Y - (self.prof(1.0)[0] + self.prof(1.0)[1]) / 2 + 0.004) / 0.004) ** 2) * (Z > mz) * inbody
        shade *= 1 - 0.45 * mouth
        # fin rays
        fin = finid >= 0
        rays = 0.5 + 0.5 * np.cos(fins_s * np.pi * 2 * 26)
        shade = np.where(fin & ~inbody, shade * (0.86 + 0.18 * rays), shade)
        alpha = np.where(fin & ~inbody, alpha * (0.78 + 0.22 * rays), alpha)
        rgb = rgb * shade[..., None]
        # pectoral strip
        self.paint_pect(rgb, alpha)
        img = np.dstack([rgb, alpha * 255]).astype(np.float32)
        # bleed colours outside used area to avoid dark seams (simple blur fill)
        return img

    def paint_pect(self, rgb, alpha):
        H = TEX
        r0 = int(BODY_V * H)
        jj, ii = np.meshgrid(np.arange(TEX), np.arange(r0, H))
        u = (jj + 0.5) / TEX; v = (ii + 0.5) / H
        L = self.pect_L
        z = (u - 0.02) / 0.46 * (L * 1.1) - L * 1.05
        y = (v - BODY_V - 0.015) / (1 - BODY_V - 0.03) * (L * 1.6) - L * 0.8
        rr = np.clip(np.hypot(z, y) / L, 0, 1.2)
        ang = np.arctan2(y, -z)
        col, a = PECT[self.key](rr, ang)
        rays = 0.5 + 0.5 * np.cos(ang * 22)
        col = col * (0.88 + 0.16 * rays)[..., None]
        rgb[r0:, :] = col
        alpha[r0:, :] = a * (0.8 + 0.2 * rays)


# ------------------------------------------------------------------ painters
def edge_band(r, start, end=1.01):
    return smooth(start - 0.02, start + 0.02, r) * (1 - smooth(end - 0.02, end + 0.02, r))

def p_clown(f, c):
    Z, Y, t, rel = c['Z'], c['Y'], c['t'], c['rel']
    orange = hexc('#ff6a0a'); light = hexc('#ff9a3c')
    rgb = mix(np.broadcast_to(orange, Z.shape + (3,)).copy(), light, np.clip(-c['rel'], 0, 1) * 0.45)
    white = hexc('#fbfbf5'); black = hexc('#141010')
    def band(tc, w, bulge, point=0):
        zc = f.z_of(tc) - bulge * (1 - rel ** 2) + point * np.maximum(0, 0.4 - np.abs(rel)) * 0.12
        d = np.abs(Z - zc)
        return d, w
    bands = [(.80, .028, .025, 0), (.46, .03, -.01, 1), (.05, .02, 0, 0)]
    for tc, w, bu, pt in bands:
        d, w = band(tc, w, bu, pt)
        bl = smooth(w + 0.016, w + 0.006, d)
        wh = smooth(w + 0.003, w - 0.003, d)
        m = c['inbody'] | (c['finid'] >= 0)
        rgb = mix(rgb, black, bl * m)
        rgb = mix(rgb, white, wh * m)
    fin = (c['finid'] >= 0) & ~c['inbody']
    rr = c['finr']
    rgb = np.where(fin[..., None], mix(rgb, black, edge_band(rr, .72)), rgb)
    rgb = np.where(fin[..., None], mix(rgb, white, edge_band(rr, .93)), rgb)
    alpha = np.where(fin, 0.95, 1.0)
    return rgb, alpha

def p_bluetang(f, c):
    Z, Y, t, rel = c['Z'], c['Y'], c['t'], c['rel']
    blue = hexc('#1d55e8'); belly = hexc('#4f8dff'); black = hexc('#0d0f26'); yellow = hexc('#ffd21a')
    rgb = mix(np.broadcast_to(blue, Z.shape + (3,)).copy(), belly, np.clip(-rel, 0, 1) * 0.6)
    # palette mark
    up = (rel > 0.18 + 0.25 * np.clip(t - 0.8, 0, 1) * 4) & (t > 0.1) & (t < 0.88)
    spot = ((t - 0.5) / 0.17) ** 2 + ((rel - 0.62) / 0.2) ** 2 < 1
    hook = (t > 0.08) & (t < 0.42) & (np.hypot((t - 0.3) / 0.22, (rel + 0.05) / 0.42) < 1) & (np.hypot((t - 0.34) / 0.15, (rel + 0.02) / 0.26) > 1)
    eye_stripe = (t > 0.78) & (t < 0.9) & (rel > 0.0)
    mark = (up & ~spot) | hook | eye_stripe
    mk = np.asarray(mark, float)
    im = Image.fromarray((mk * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.5))
    mk = np.asarray(im) / 255.0
    rgb = mix(rgb, black, mk * c['inbody'])
    # yellow peduncle wedge
    ped = (t < 0.14) & (np.abs(rel) < 0.9 - t * 4) & c['inbody']
    rgb = mix(rgb, yellow, ped.astype(float))
    fin = (c['finid'] >= 0) & ~c['inbody']
    names = c['names']
    cau = c['finid'] == names.index('caudal')
    rr = c['finr']
    finc = mix(np.broadcast_to(blue, Z.shape + (3,)), black, edge_band(rr, .78))
    rgb = np.where((fin & ~cau)[..., None], finc, rgb)
    # tail: yellow with black upper/lower margins
    s = c['fins']
    marg = (np.abs(s - 0.5) > 0.36) & (rr > 0.25)
    tc = mix(np.broadcast_to(yellow, Z.shape + (3,)), black, marg.astype(float))
    rgb = np.where(cau[..., None], tc, rgb)
    return rgb, np.where(fin, 0.95, 1.0)

def p_yellowtang(f, c):
    Z, rel, t = c['Z'], c['rel'], c['t']
    y1 = hexc('#ffd000'); y2 = hexc('#fff06a')
    rgb = mix(np.broadcast_to(y1, Z.shape + (3,)).copy(), y2, np.clip(-rel, 0, 1) * 0.5)
    spine = (np.abs(t - 0.07) < 0.03) & (np.abs(rel) < 0.12) & c['inbody']
    rgb = mix(rgb, hexc('#ffffff'), spine.astype(float))
    fin = (c['finid'] >= 0) & ~c['inbody']
    rgb = np.where(fin[..., None], mix(rgb, hexc('#ffc400'), 0.4), rgb)
    return rgb, np.where(fin, 0.9, 1.0)

def p_butterfly(f, c):
    Z, Y, t, rel = c['Z'], c['Y'], c['t'], c['rel']
    white = hexc('#f4f2ea'); orange = hexc('#f08a2a'); dark = hexc('#1b2433'); blue = hexc('#2a4a8a')
    rgb = np.broadcast_to(white, Z.shape + (3,)).copy()
    m = c['inbody'] | (c['finid'] >= 0)
    for tc, w in ((.79, .022), (.62, .03), (.42, .032), (.22, .026)):
        zc = f.z_of(tc) - 0.01 * rel
        d = np.abs(Z - zc)
        rgb = mix(rgb, dark, smooth(w + .011, w + .004, d) * m)
        rgb = mix(rgb, orange, smooth(w + .002, w - .004, d) * m)
    ped = smooth(0.05, 0.03, np.abs(t - 0.04)) * m
    rgb = mix(rgb, dark, ped * (c['finid'] != c['names'].index('caudal')))
    snout = (t > 0.85) & (rel > -0.2) & c['inbody']
    rgb = mix(rgb, orange, snout * 0.8)
    # eyespot on dorsal fin
    names = c['names']
    d0 = c['finid'] == names.index('dorsal0')
    ez = f.z_of(0.32); ey = f.prof(0.32)[0] + 0.065
    de = np.hypot(Z - ez, Y - ey)
    rgb = np.where(d0[..., None], mix(rgb, white, smooth(.03, .026, de)), rgb)
    rgb = np.where(d0[..., None], mix(rgb, dark, smooth(.024, .02, de)), rgb)
    cau = c['finid'] == names.index('caudal')
    rr = c['finr']
    rgb = np.where(cau[..., None], mix(rgb, dark, edge_band(rr, .5, .62)), rgb)
    fin = (c['finid'] >= 0) & ~c['inbody']
    rgb = np.where(fin[..., None], mix(rgb, hexc('#fff6d0'), edge_band(rr, .86) * 0.7), rgb)
    alpha = np.where(fin, np.where(cau, 0.75, 0.92), 1.0)
    return rgb, alpha

def p_emperor(f, c):
    Z, Y, t, rel = c['Z'], c['Y'], c['t'], c['rel']
    blue = hexc('#1d3fa8'); yellow = hexc('#ffd23a'); navy = hexc('#0b1638'); lblue = hexc('#79c7ff')
    rgb = np.broadcast_to(blue, Z.shape + (3,)).copy()
    k = Y * 0.92 + Z * 0.35
    stripes = 0.5 + 0.5 * np.sin(k * 2 * np.pi / 0.034)
    st = smooth(0.35, 0.55, stripes) * (t < 0.66) * c['inbody']
    rgb = mix(rgb, yellow, st)
    face = (t > 0.74) & c['inbody']
    rgb = mix(rgb, hexc('#4a78c6'), face * 0.85)
    mask = (np.abs(Z - f.z_of(0.84) + 0.02 * rel) < 0.03) & (rel > -0.3) & c['inbody']
    rgb = mix(rgb, lblue, mask.astype(float))
    mask2 = (np.abs(Z - f.z_of(0.84) + 0.02 * rel) < 0.022) & (rel > -0.25) & c['inbody']
    rgb = mix(rgb, navy, mask2.astype(float))
    gill = (t > 0.66) & (t < 0.75) & (rel < 0.65) & c['inbody']
    rgb = mix(rgb, navy, gill.astype(float))
    gill_e = (np.abs(t - 0.755) < 0.012) & (rel < 0.65) & c['inbody']
    rgb = mix(rgb, lblue, gill_e.astype(float))
    names = c['names']; rr = c['finr']
    fin = (c['finid'] >= 0) & ~c['inbody']
    cau = c['finid'] == names.index('caudal')
    an = c['finid'] == names.index('anal0')
    rgb = np.where(an[..., None], mix(np.broadcast_to(navy, Z.shape + (3,)), lblue, smooth(.4, .6, 0.5 + 0.5 * np.sin((Z + rr * 0.1) * 160))), rgb)
    rgb = np.where(cau[..., None], mix(np.broadcast_to(hexc('#ffb21a'), Z.shape + (3,)), hexc('#ffd65a'), rr), rgb)
    d0 = c['finid'] == names.index('dorsal0')
    rgb = np.where(d0[..., None], mix(rgb, hexc('#eaf4ff'), edge_band(rr, .82)), rgb)
    return rgb, np.where(fin, 0.95, 1.0)

def p_gramma(f, c):
    Z, Y, t, rel = c['Z'], c['Y'], c['t'], c['rel']
    purple = hexc('#b42ad0'); yellow = hexc('#ffcc12')
    rng = np.random.default_rng(3)
    jitter = 0.04 * np.sin(Y * 140) + 0.03 * np.sin(Y * 333 + 1)
    m = smooth(0.44, 0.56, t + jitter)
    rgb = mix(np.broadcast_to(yellow, Z.shape + (3,)).copy(), purple, m)
    eye_line = (np.abs((Y - f.sp['eye']['y']) + (Z - f.z_of(.88)) * 0.6) < 0.006) & (t > 0.8) & c['inbody']
    rgb = mix(rgb, hexc('#100818'), eye_line.astype(float))
    names = c['names']; rr = c['finr']
    d0 = c['finid'] == names.index('dorsal0')
    spot = np.hypot(Z - f.z_of(0.74), Y - (f.prof(.74)[0] + 0.03)) < 0.025
    rgb = np.where((d0 & spot)[..., None], hexc('#111111'), rgb)
    fin = (c['finid'] >= 0) & ~c['inbody']
    return rgb, np.where(fin, 0.92, 1.0)

def dots(Z, Y, cell=0.03, r=0.006, seed=0):
    gz = np.floor(Z / cell); gy = np.floor(Y / cell)
    h = np.sin(gz * 127.1 + gy * 311.7 + seed) * 43758.5453
    h = h - np.floor(h)
    h2 = np.sin(gz * 269.5 + gy * 183.3 + seed) * 43758.5453; h2 -= np.floor(h2)
    cz = (gz + 0.2 + 0.6 * h) * cell; cy = (gy + 0.2 + 0.6 * h2) * cell
    return smooth(r, r * 0.6, np.hypot(Z - cz, Y - cy))

def p_banggai(f, c):
    Z, Y, t, rel = c['Z'], c['Y'], c['t'], c['rel']
    silver = hexc('#d9dde2'); dark = hexc('#121417')
    rgb = mix(np.broadcast_to(silver, Z.shape + (3,)).copy(), hexc('#f4f6f8'), np.clip(-rel, 0, 1) * 0.5)
    rgb = mix(rgb, hexc('#b5b9a0'), np.clip(rel, 0, 1) * 0.25)
    m = c['inbody'] | (c['finid'] >= 0)
    names = c['names']
    for tc, w in ((.86, .022), (.66, .026), (.40, .05)):
        d = np.abs(Z - f.z_of(tc) + 0.03 * rel * (tc < .5))
        rgb = mix(rgb, dark, smooth(w + .004, w - .002, d) * m)
    fin = (c['finid'] >= 0) & ~c['inbody']
    rr = c['finr']
    cau = c['finid'] == names.index('caudal')
    rgb = np.where((fin & ~cau)[..., None], mix(rgb, dark, 0.75), rgb)
    rgb = np.where(cau[..., None], mix(np.broadcast_to(hexc('#5b6066'), Z.shape + (3,)), dark, smooth(.3, .5, np.abs(c['fins'] - .5)) ), rgb)
    dt = dots(Z, Y, 0.028, 0.0065, 2) * (rel < 0.95)
    rgb = mix(rgb, hexc('#ffffff'), dt * m * 0.95)
    return rgb, np.where(fin, np.where(cau, 0.8, 0.9), 1.0)

def p_chromis(f, c):
    Z, Y, t, rel = c['Z'], c['Y'], c['t'], c['rel']
    base = hexc('#56d8c4'); top = hexc('#3ba6d8'); belly = hexc('#c4f5e8')
    rgb = mix(np.broadcast_to(base, Z.shape + (3,)).copy(), top, np.clip(rel, 0, 1) * 0.7)
    rgb = mix(rgb, belly, np.clip(-rel, 0, 1) * 0.65)
    shimmer = 0.5 + 0.5 * np.sin(Z * 90 + Y * 40)
    rgb = mix(rgb, hexc('#a8fff0'), shimmer * 0.12 * c['inbody'])
    fin = (c['finid'] >= 0) & ~c['inbody']
    rgb = np.where(fin[..., None], mix(rgb, hexc('#7ee8d6'), 0.5), rgb)
    return rgb, np.where(fin, 0.75, 1.0)

def p_scalare(f, c):
    Z, Y, t, rel = c['Z'], c['Y'], c['t'], c['rel']
    silver = hexc('#dcdcd2'); dark = hexc('#16181a')
    rgb = mix(np.broadcast_to(silver, Z.shape + (3,)).copy(), hexc('#c7c08a'), np.clip(rel, 0, 1) * 0.35)
    m = c['inbody'] | (c['finid'] >= 0)
    for tc, w, slant in ((.87, .016, 0), (.62, .032, .06), (.36, .022, .08), (.08, .012, 0)):
        d = np.abs(Z - f.z_of(tc) + slant * (Y - c['yc']) * 2)
        rgb = mix(rgb, dark, smooth(w + .005, w - .002, d) * m)
    fin = (c['finid'] >= 0) & ~c['inbody']
    rr = c['finr']
    rgb = np.where(fin[..., None], mix(rgb, hexc('#9aa0a0'), 0.35), rgb)
    rgb = np.where(fin[..., None], mix(rgb, hexc('#f2f2ea'), edge_band(rr, .9)), rgb)
    return rgb, np.where(fin, 0.72, 1.0)

def p_mandarin(f, c):
    Z, Y, t, rel = c['Z'], c['Y'], c['t'], c['rel']
    blue = hexc('#1f5fd0'); green = hexc('#22a090'); orange = hexc('#ff7a1a')
    n = WaveNoise(7, 2, 5, 5.0)
    P = np.stack([Z, Y, np.zeros_like(Z)], -1)
    w = n(P)
    pat = 0.5 + 0.5 * np.sin((Z * 1.5 + Y * 2 + w * 2.4) * 28)
    base = mix(np.broadcast_to(blue, Z.shape + (3,)).copy(), green, smooth(.3, .7, 0.5 + 0.5 * np.sin(Z * 14 + w * 6)))
    rgb = mix(base, orange, smooth(.6, .66, pat))
    edge = smooth(.52, .58, pat) * (1 - smooth(.6, .66, pat))
    rgb = mix(rgb, hexc('#0a1640'), edge * 0.9)
    fin = (c['finid'] >= 0) & ~c['inbody']
    rr = c['finr']
    names = c['names']
    cau = c['finid'] == names.index('caudal')
    finpat = mix(np.broadcast_to(blue, Z.shape + (3,)), orange, smooth(.6, .7, 0.5 + 0.5 * np.sin((Z + Y) * 120 + w * 4)))
    rgb = np.where(fin[..., None], finpat, rgb)
    rgb = np.where(cau[..., None], mix(rgb, hexc('#ff5a14'), edge_band(rr, .8)), rgb)
    return rgb, np.where(fin, 0.95, 1.0)

PAINTERS = {'clownfish': p_clown, 'blue_tang': p_bluetang, 'yellow_tang': p_yellowtang, 'butterflyfish': p_butterfly,
            'emperor_angelfish': p_emperor, 'royal_gramma': p_gramma, 'banggai_cardinal': p_banggai,
            'green_chromis': p_chromis, 'scalare': p_scalare, 'mandarinfish': p_mandarin}

def pect_simple(c1, c2=None, edge=None, a=0.85, edge_at=.8):
    def f(rr, ang):
        col = np.broadcast_to(hexc(c1), rr.shape + (3,)).copy()
        if c2: col = mix(col, hexc(c2), np.clip(rr, 0, 1))
        if edge: col = mix(col, hexc(edge), edge_band(rr, edge_at, 1.3))
        return col, np.full(rr.shape, a)
    return f

PECT = {'clownfish': pect_simple('#ff7a1a', '#ff9a40', '#141010', .95, .75),
        'blue_tang': pect_simple('#2a60e8', '#ffd21a', None, .9),
        'yellow_tang': pect_simple('#ffd400', '#fff070', None, .8),
        'butterflyfish': pect_simple('#f6f2e4', None, None, .6),
        'emperor_angelfish': pect_simple('#1d3fa8', '#ffcf3a', None, .9),
        'royal_gramma': pect_simple('#c03ad8', '#e070f0', None, .8),
        'banggai_cardinal': pect_simple('#c8ccd0', None, None, .55),
        'green_chromis': pect_simple('#7fe6d4', None, None, .55),
        'scalare': pect_simple('#d8d8d0', None, None, .5),
        'mandarinfish': pect_simple('#ff7a1a', '#2a6ad8', '#1a3a90', .95, .7)}

def eye_tex(iris, ring):
    S = 128
    jj, ii = np.meshgrid(np.arange(S), np.arange(S))
    x = (jj + .5) / S * 2 - 1; y = (ii + .5) / S * 2 - 1
    r = np.hypot(x, y)
    col = np.zeros((S, S, 3)) + np.array(ring, float) * 0.6 + 40
    col = mix(col, np.array(ring, float), smooth(.98, .9, r))
    col = mix(col, np.array(iris, float), smooth(.86, .78, r))
    ang = np.arctan2(y, x)
    col *= (0.88 + 0.12 * np.sin(ang * 30))[..., None] * (r < .86)[..., None] + (r >= .86)[..., None]
    col = mix(col, np.array([4, 4, 6.]), smooth(.46, .42, r))
    hl = smooth(.12, .06, np.hypot(x + .18, y + .2))
    col = mix(col, np.array([255, 255, 255.]), hl * 0.9)
    return col


def build_fish(key, outdir):
    f = Fish(key)
    f.build()
    pect = f.pect_mesh()
    img = f.paint()
    g = GLB()
    tex = g.image(png_bytes(img))
    sheen = f.sp['sheen']
    body_mat = g.material('FishBody', tex=tex, rough=0.42 - 0.15 * sheen, metallic=0.05 + 0.15 * sheen,
                          extras={'role': 'fish-body'})
    fin_mat = g.material('FishFin', tex=tex, rough=0.5, alpha='BLEND', double=True, extras={'role': 'fish-fin'})
    etex = g.image(png_bytes(eye_tex(*f.sp['eyecol'])))
    eye_mat = g.material('FishEye', tex=etex, rough=0.08, metallic=0.1, extras={'role': 'fish-eye'})
    body = g.mesh('Body', [(f.body_mesh, body_mat), (f.fin_mesh, fin_mat)])
    pm = g.mesh('Pectoral', [(pect, fin_mat)])
    em = g.mesh('Eye', [(f.eye_mesh(), eye_mat)])
    e = f.sp['eye']; pt = f.sp['pect']
    top, bot, wf = f.prof(e['t'])
    yc = (top + bot) / 2; hh = (top - bot) / 2
    ex = wf * hh * math.sqrt(max(0.0, 1 - ((e['y'] - yc) / hh) ** 2)) * 0.92
    ez = f.z_of(e['t'])
    eyes = [g.node('EyeR', em, t=(ex, e['y'], ez)), g.node('EyeL', em, t=(-ex, e['y'], ez), s=(-1, 1, 1))]
    top, bot, wf = f.prof(pt['t'])
    yc = (top + bot) / 2; hh = (top - bot) / 2
    px = wf * hh * 0.82; py = yc - hh * 0.25; pz = f.z_of(pt['t'])
    def quat_y(a):
        return (0, math.sin(a / 2), 0, math.cos(a / 2))
    finR = g.node('FinR', pm, t=(px, py, pz), r=quat_y(0.45))
    finL = g.node('FinL', pm, t=(-px, py, pz), r=quat_y(-0.45))
    bnode = g.node('Body', body)
    root = g.node('Fish_' + key, None, children=[bnode, finR, finL] + eyes, root=True,
                  extras={'species': key, 'headAxis': '+Z', 'length': 1.0})
    path = os.path.join(outdir, key + '.glb')
    size = g.save(path)
    # also save texture preview for debugging
    return path, size, img


if __name__ == '__main__':
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    keys = sys.argv[2:] or list(SPECIES)
    for k in keys:
        p, s, img = build_fish(k, out)
        print(k, s)
        if os.environ.get('DEBUG_TEX'):
            Image.fromarray(img.astype(np.uint8)).save(os.path.join(out, 'tex_' + k + '.png'))
