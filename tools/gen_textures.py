"""Procedural textures for AR Aquarium 2.0 (original work)."""
import os, sys, math
import numpy as np
from PIL import Image, ImageFilter
from gen_common import tile_noise2d, hexc

def save(arr, path, q=86):
    arr = np.clip(arr, 0, 255).astype(np.uint8)
    img = Image.fromarray(arr)
    if path.endswith('.jpg'):
        img.convert('RGB').save(path, quality=q, optimize=True, progressive=True)
    else:
        img.save(path, optimize=True)

def voronoi_tile(S, n, seed):
    rng = np.random.default_rng(seed)
    pts = rng.random((n, 2)) * S
    jj, ii = np.meshgrid(np.arange(S), np.arange(S))
    F1 = np.full((S, S), 1e9); F2 = np.full((S, S), 1e9); ID = np.zeros((S, S), int)
    for k, (px, py) in enumerate(pts):
        dx = np.abs(jj - px); dx = np.minimum(dx, S - dx)
        dy = np.abs(ii - py); dy = np.minimum(dy, S - dy)
        d = np.hypot(dx, dy)
        closer = d < F1
        F2 = np.where(closer, F1, np.minimum(F2, d))
        ID = np.where(closer, k, ID)
        F1 = np.where(closer, d, F1)
    return F1, F2, ID

def caustics(S=256):
    F1, F2, _ = voronoi_tile(S, 34, 5)
    e = F2 - F1
    c = np.clip(1 - e / 9.0, 0, 1) ** 3.2
    F1b, F2b, _ = voronoi_tile(S, 22, 9)
    c2 = np.clip(1 - (F2b - F1b) / 12.0, 0, 1) ** 3
    v = np.clip(c * 0.85 + c2 * 0.35, 0, 1)
    img = Image.fromarray((v * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8))
    return np.asarray(img)

def sand(S, base, var, grain, seed, ripple=0.0, sparkle=0.0, dark_grains=0.1):
    n = tile_noise2d(S, seed, (4, 8, 16))
    rng = np.random.default_rng(seed)
    g = rng.random((S, S))
    g2 = np.asarray(Image.fromarray((rng.random((S, S)) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.7))) / 255.0
    jj, ii = np.meshgrid(np.arange(S), np.arange(S))
    rip = 0.5 + 0.5 * np.sin((jj / S * 2 * np.pi * 6) + n * 5) if ripple else 0
    base = hexc(base); var = hexc(var)
    t = (n * 0.6 + g2 * 0.4)[..., None]
    col = base * (1 - t) + var * t
    col = col * (1 + grain * (g[..., None] - 0.5))
    col = col * (1 - ripple * 0.12 * (np.asarray(rip)[..., None] if ripple else 0))
    dark = (g < dark_grains * 0.3)[..., None]
    col = np.where(dark, col * 0.6, col)
    if sparkle:
        sp = (g > 1 - sparkle * 0.01)[..., None]
        col = np.where(sp, np.minimum(col * 2.2 + 60, 255), col)
    return col

def pebbles(S, palette, n, seed, sand_bg='#b8a98e', scale=1.0):
    F1, F2, ID = voronoi_tile(S, n, seed)
    rng = np.random.default_rng(seed + 1)
    cols = np.array([hexc(palette[rng.integers(len(palette))]) * (0.75 + 0.4 * rng.random()) for _ in range(n)])
    edge = F2 - F1
    shape = np.clip(edge / (16 * scale), 0, 1) ** 0.6
    dome = np.clip(1 - F1 / (S / math.sqrt(n) * 0.75), 0, 1)
    col = cols[ID] * (0.55 + 0.45 * dome[..., None]) * (0.6 + 0.4 * shape[..., None])
    gap = (edge < 4.0 * scale)[..., None]
    bg = sand(S, sand_bg, '#8d7f68', 0.3, seed + 4)
    col = np.where(gap, bg * 0.55, col)
    hl = np.clip(1 - np.hypot(*np.gradient(F1)) * 0, 0, 1)
    return col

def ray_texture(W=64, H=256):
    jj, ii = np.meshgrid(np.arange(W), np.arange(H))
    x = (jj + .5) / W * 2 - 1; y = (ii + .5) / H
    a = np.clip(1 - np.abs(x) ** 1.6, 0, 1) * (1 - y) ** 1.3 * np.clip(y * 8, 0, 1)
    a = a * (0.75 + 0.25 * np.sin(x * 9 + 1.3) ** 2)
    rgb = np.ones((H, W, 3)) * 255
    return np.dstack([rgb, a * 255])

def bubble_sprite(S=64):
    jj, ii = np.meshgrid(np.arange(S), np.arange(S))
    x = (jj + .5) / S * 2 - 1; y = (ii + .5) / S * 2 - 1
    r = np.hypot(x, y)
    rim = np.clip(1 - np.abs(r - 0.82) / 0.16, 0, 1) ** 1.5
    inner = np.clip(1 - r, 0, 1) * 0.18
    hl = np.clip(1 - np.hypot(x + .32, y + .34) / 0.22, 0, 1) ** 1.2
    a = np.clip(rim * 0.85 + inner + hl, 0, 1) * (r < 0.98)
    rgb = np.ones((S, S, 3)) * 255
    return np.dstack([rgb, a * 255])

def soft_dot(S=32):
    jj, ii = np.meshgrid(np.arange(S), np.arange(S))
    r = np.hypot((jj + .5) / S * 2 - 1, (ii + .5) / S * 2 - 1)
    a = np.clip(1 - r, 0, 1) ** 2
    return np.dstack([np.ones((S, S, 3)) * 255, a * 255])

def back_panel(W=512, H=256):
    jj, ii = np.meshgrid(np.arange(W), np.arange(H))
    y = ii / H; x = jj / W
    n = tile_noise2d(W, 12, (4, 8, 16))[:H]
    top = hexc('#1b6d9a'); bot = hexc('#04121f')
    t = (y ** 0.8)[..., None]
    col = top * (1 - t) + bot * t
    col *= (0.85 + 0.25 * n[..., None])
    glow = np.exp(-((x - 0.5) / 0.4) ** 2) * np.exp(-(y / 0.5) ** 2) * 0.35
    col += glow[..., None] * 120
    return col

def main(root):
    tdir = os.path.join(root, 'textures'); gdir = os.path.join(tdir, 'ground')
    os.makedirs(gdir, exist_ok=True)
    S = 512
    save(np.dstack([caustics()] * 3), os.path.join(tdir, 'caustics.png'))
    save(ray_texture(), os.path.join(tdir, 'light_ray.png'))
    save(bubble_sprite(), os.path.join(tdir, 'bubble.png'))
    save(soft_dot(), os.path.join(tdir, 'particle.png'))
    save(back_panel(), os.path.join(tdir, 'back_panel.jpg'))
    save(sand(S, '#f1ece0', '#d9d2c1', 0.22, 21, ripple=1.0, dark_grains=0.05), os.path.join(gdir, 'white_sand.jpg'))
    save(sand(S, '#e2c48a', '#c9a465', 0.3, 22, ripple=1.0), os.path.join(gdir, 'golden_sand.jpg'))
    save(sand(S, '#2b2a2c', '#141416', 0.55, 23, ripple=0.6, sparkle=1.5, dark_grains=0.3), os.path.join(gdir, 'black_sand.jpg'))
    save(pebbles(S, ['#9d958a', '#7d7569', '#b9afa1', '#5f5a55', '#c9c0b0'], 150, 24), os.path.join(gdir, 'gravel.jpg'))
    mixed = sand(S, '#cdbb98', '#a38f70', 0.4, 25, ripple=0.4)
    peb = pebbles(S, ['#8a8076', '#d6ccbc', '#6f655a', '#efe6d8'], 60, 26)
    rng = np.random.default_rng(3); F1, F2, ID = voronoi_tile(S, 60, 26)
    keep = (rng.random(60) < 0.45)[ID] & ((F2 - F1) > 5)
    mixed = np.where(keep[..., None], peb, mixed)
    save(mixed, os.path.join(gdir, 'mixed.jpg'))
    rub = pebbles(S, ['#f4efe6', '#ece2d2', '#f8f4ee', '#e9d8c8', '#f2e2e8'], 110, 27, sand_bg='#e8e1d3', scale=0.8)
    save(rub * 1.12 + 28, os.path.join(gdir, 'coral_rubble.jpg'))
    print('textures ok')

if __name__ == '__main__':
    main(sys.argv[1])
