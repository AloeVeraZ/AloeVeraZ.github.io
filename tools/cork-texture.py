"""The pin board's cork, as cad/textures/cork-{color,roughness,normal}.jpg (and their -lite twins).

Agglomerated cork: granules a millimetre or three across pressed together, each its own shade of tan
to brown, a few nearly black, with dark crevices between them and a fine grain over each. One tile is
TILE metres square and repeats seamlessly (every distance is taken round the tile). Run from the repo:
    python3 tools/cork-texture.py
"""
import subprocess
from pathlib import Path

import numpy as np

TILE = .08          # m: the tile's side, as the board repeats it (trainui-room.js `pinBoard`)
SIZE = 1024         # px
GRAIN = .0022       # m: a granule's typical size
OUT = Path(__file__).resolve().parent.parent / 'cad' / 'textures'
rng = np.random.default_rng(7)


def smooth_noise(cells):
    """Value noise on a wrapped grid, bilinear, 0..1."""
    grid = rng.random((cells, cells))
    t = np.arange(SIZE) * cells / SIZE
    i, f = np.floor(t).astype(int), t % 1
    f = f * f * (3 - 2 * f)
    rows = grid[i % cells] * (1 - f)[:, None] + grid[(i + 1) % cells] * f[:, None]
    return rows[:, i % cells] * (1 - f)[None, :] + rows[:, (i + 1) % cells] * f[None, :]


def voronoi(cells, warp):
    """Nearest and second-nearest seed distance (in cells) and the nearest seed's id, one seed jittered in each
    cell, wrapped. `warp` bends the coordinates (in cells), so the granules come out lumpy, not polygons."""
    y, x = np.mgrid[0:SIZE, 0:SIZE] * (cells / SIZE)
    y, x = y + warp * (smooth_noise(cells // 2) - .5) + warp * .3 * (smooth_noise(cells * 2) - .5), \
        x + warp * (smooth_noise(cells // 2) - .5) + warp * .3 * (smooth_noise(cells * 2) - .5)
    seeds = rng.random((cells, cells, 2))
    cy, cx = np.floor(y).astype(int), np.floor(x).astype(int)
    f1, f2, owner = np.full(x.shape, 9.), np.full(x.shape, 9.), np.zeros(x.shape, int)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            ny, nx = cy + dy, cx + dx
            sy, sx = seeds[ny % cells, nx % cells, 0] + ny, seeds[ny % cells, nx % cells, 1] + nx
            d = np.hypot(sy - y, sx - x)
            closer = d < f1
            f2 = np.where(closer, f1, np.minimum(f2, d))
            owner = np.where(closer, (ny % cells) * cells + nx % cells, owner)
            f1 = np.where(closer, d, f1)
    return f1, f2, owner


cells = round(TILE / GRAIN)
f1, f2, owner = voronoi(cells, 1.1)
edge = f2 - f1                                    # 0 on a seam between two granules
# Granules within the granules: a finer crumb that shades each a little.
c1, c2, crumb = voronoi(cells * 3, .9)

# Each granule's shade: mostly tan to mid brown, a few much darker.
shade = rng.beta(2, 2.6, cells * cells)
shade[rng.random(cells * cells) < .025] += .9
light, brown, dark = np.array([212, 172, 124]), np.array([156, 108, 66]), np.array([132, 90, 56])
s = shade[owner][..., None]
color = np.where(s < 1, light * (1 - s) + brown * s, dark * (1 + (s - 1.45) * .5))
color = color * (.94 + .12 * rng.random(cells * cells * 9)[crumb][..., None])
grain = rng.random((SIZE, SIZE))
color = color * (1 + (grain[..., None] - .5) * .12) * (.94 + .12 * smooth_noise(5)[..., None])
# Only some seams are open (dark gaps of different widths); the rest are pressed shut and barely show.
open_seam = smooth_noise(cells) * (.5 + rng.random(cells * cells)[owner])
gap = np.clip(1 - edge / (.008 + .13 * np.clip(open_seam - .45, 0, 1)), 0, 1) ** 1.5
# Pores: small dark pits scattered over it, a fifth of a millimetre to half of one across.
pores = np.zeros((SIZE, SIZE))
for _ in range(900):
    py, px, r = rng.random() * SIZE, rng.random() * SIZE, (.1 + .18 * rng.random()) / 1000 / TILE * SIZE
    span = int(r * 2) + 2
    rows, cols = np.arange(int(py) - span, int(py) + span + 1), np.arange(int(px) - span, int(px) + span + 1)
    d = np.hypot(rows[:, None] - py, (cols[None, :] - px) * 1.4)
    window = np.ix_(rows % SIZE, cols % SIZE)
    pores[window] = np.maximum(pores[window], np.clip(1.2 - d / r, 0, 1))
hole = np.maximum(gap * .8, pores)
color = color * (1 - .5 * hole[..., None])
# Pressed together the granules' colours run a little into each other at their edges.
soft = sum(np.roll(np.roll(color, dy, 0), dx, 1) for dy in range(-2, 3) for dx in range(-2, 3)) / 25
color = color * .55 + soft * .45
image = np.clip(color, 0, 255).astype(np.uint8)
crevice = 1 - hole

# Height: each granule a little domed, the crevices sunk, a fine tooth over it; normals from it, wrapped.
height = np.sqrt(np.clip(edge / .35, 0, 1)) * (1 - .8 * hole) + (grain - .5) * .2
gy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / 2
gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / 2
strength = 2.2
n = np.dstack([-gx * strength, gy * strength, np.ones_like(height)])
n /= np.linalg.norm(n, axis=2, keepdims=True)
normal = ((n * .5 + .5) * 255).astype(np.uint8)
# Matte all over, the crevices rougher still.
rough = (np.clip(.86 + (1 - crevice) * .1 + (grain - .5) * .06, 0, 1) * 255).astype(np.uint8)


def save(name, pixels):
    ppm = OUT / f'{name}.ppm'
    rgb = pixels if pixels.ndim == 3 else np.dstack([pixels] * 3)
    ppm.write_bytes(f'P6 {SIZE} {SIZE} 255\n'.encode() + rgb.tobytes())
    jpg, lite = OUT / f'{name}.jpg', OUT / f'{name}-lite.jpg'
    subprocess.run(['sips', '-s', 'format', 'jpeg', '-s', 'formatOptions', '86', ppm, '--out', jpg], check=True, capture_output=True)
    subprocess.run(['sips', '-Z', str(SIZE // 2), '-s', 'formatOptions', '82', jpg, '--out', lite], check=True, capture_output=True)
    ppm.unlink()


assert image.shape == (SIZE, SIZE, 3) and normal.shape == (SIZE, SIZE, 3) and rough.shape == (SIZE, SIZE)
save('cork-color', image)
save('cork-roughness', rough)
save('cork-normal', normal)
print('cork maps written to', OUT)
