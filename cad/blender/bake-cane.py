"""Bake the pin board's woven cane (cad/trainui-room.js `pinBoard`) to tiling colour, roughness and normal maps.

The classic open cane webbing of chairs and pin boards (seven-step caning): flat strands in pairs up and
across, single strands along both diagonals, octagonal holes, the board's dark backing behind them; each
strand its own width and tone (pale straw to honey), the odd darker node, its glossy skin satin. Worked out
as a height field in numpy (76.8 mm a tile, 1024 px, six holes each way) and saved as JPEG for cad/textures/,
each with a -lite.jpg twin at half size. Then a preview: a panel of the cane under a raking lamp, in Cycles.

    blender -b --factory-startup -P bake-cane.py -- [--out DIR] [--test] [--preview PNG]
Writes into --out (default out/ beside this script): cane-{color,roughness,normal}.jpg and their -lite twins,
pin-board.blend (the preview's scene, images packed, for timelapse-scene.py) and preview.png. --test: a small,
quick preview (the maps are the same).
"""
import bpy, sys, os, math
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
opt = lambda name, default: args[args.index(name) + 1] if name in args else default
TEST = '--test' in args
# The output folder: --out, or (as before) a bare first argument, or out beside this script.
OUT = os.path.abspath(opt('--out', args[0] if args and not args[0].startswith('--') else os.path.join(HERE, 'out')))
os.makedirs(OUT, exist_ok=True)
PREVIEW = os.path.abspath(opt('--preview', os.path.join(OUT, 'preview.png')))
stage = lambda name: print('STAGE', name, 'ok', flush=True)
# The classic open cane webbing of chairs and pin boards ("seven-step"): flat strands in pairs up and across,
# single strands along both diagonals through their crossings, leaving octagonal holes, the board's dark
# backing behind them. Each strand its own width (+-10%) and tone (pale straw to honey), the odd darker node,
# fibres along it, its glossy outer skin satin (the lamp leaves a sheen on it) and its edges duller.
# 76.8 mm a tile at 1024 px (about 13 px a mm), six holes each way, so the pattern's repeat doesn't show.
N, CELLS, TILE_MM = 1024, 6, 76.8             # CELLS even: the pairs' over-and-under alternates across the tile
P = TILE_MM / CELLS                            # half-inch open mesh: pairs 12.8 mm apart, a hole about 6.5 mm across in every cell
rng = np.random.default_rng(7)
mm = (np.arange(N) + .5) / N * TILE_MM
X, Y = np.meshgrid(mm, mm)                     # in mm; x across, y up the tile
# The pairs cross every P; the diagonals cross each other on the pairs halfway between those crossings, so every
# cell is left an octagon, its corners cut by them. As in seven-step caning, the first diagonals go over the
# across pairs and under the up ones, the second the other way. Everything repeats exactly across the tile; a
# diagonal strand runs TILE_MM / sqrt 2 before repeating.
DIAG = TILE_MM / np.sqrt(2)


def family(lines, phase, along, count, base, wide, pair, apart, over=None):
    """One family of parallel strands: `lines` counts them (one each `apart` mm), `phase` its over-and-under
    (one a crossing), `along` mm along them. Per pixel: height (mm, -1 off it), which strand, mm from its
    middle, 0-1 from its middle to its edge."""
    k = np.round(lines); index = (k % count).astype(int)
    d = (lines - k) * apart
    width = 1 + .1 * rng.uniform(-1, 1, (count, 2))               # each strand its own width, each of a pair too
    # Over one crossing, under the next: the height rises and dips smoothly, but which lies on top is settled
    # once for each crossing (its nearest), so the one beneath goes cleanly under the other's edge.
    if over is not None: lift, layer = over * .31, np.sign(over) * .5   # a diagonal: `over` +1 over, -1 under (always past the pair)
    else: lift, layer = np.cos(np.pi * (phase + index)) * .22, np.where((np.round(phase) + index) % 2 == 0, .22, -.22)
    level, best, which, off, edge = (np.full(lines.shape, v) for v in (-9., -1., -1, 0., 1.))
    for side, centre in ((0, -pair / 2), (1, pair / 2)) if pair else ((0, 0.),):
        t = np.abs(d - centre) / (wide / 2 * width[index, side])
        lv = np.where(t < 1, base + layer, -9.)
        h = base + lift + .45 * np.sqrt(np.clip(1 - t ** 6, 0, 1))   # flat-topped, eased edges
        take = lv > level
        level, best, which, off, edge = (np.where(take, a, b) for a, b in ((lv, level), (h, best), (index * 2 + side, which), (d - centre, off), (t, edge)))
    return level, best, which, off, edge, along


fams = [   # up (pairs), across (pairs), and both diagonals through their crossings: octagonal holes between
    family(X / P, Y / P, Y, CELLS, .00, 3.0, 3.3, P),           # strands 3 mm, a pair's 0.3 mm apart
    family(Y / P, X / P + 1, X, CELLS, .05, 3.0, 3.3, P),   # over where the up pairs go under
    family((X + Y) / P - .5, None, (X - Y) / np.sqrt(2), CELLS, .15, 3.0, 0, P / np.sqrt(2), np.cos(2 * np.pi * Y / P)),    # over across, under up
    family((X - Y) / P - .5, None, (X + Y) / np.sqrt(2), CELLS, .15, 3.0, 0, P / np.sqrt(2), -np.cos(2 * np.pi * Y / P)),   # under across, over up
]
pick = lambda n: np.choose(np.clip(top, 0, 3), [f[n] for f in fams])
level, top = np.full(X.shape, -9.), np.full(X.shape, -1)
for f, fam in enumerate(fams):
    take = fam[0] > level; level = np.where(take, fam[0], level); top = np.where(take, f, top)
on = level > -9
height = pick(1)
strand = np.where(on, top * 100 + pick(2), -1)
off, edge, along = pick(3), pick(4), pick(5)
wrap = np.where(top < 2, TILE_MM, DIAG)              # how far each strand runs before the tile repeats it

# Each strand its tone, pale straw to honey, and now and then a darker node (cane's growth joint) across it.
tone, node, seed = np.zeros(X.shape), np.zeros(X.shape), np.zeros(X.shape)
for i in np.unique(strand[on]):
    m = strand == i
    tone[m], seed[m] = rng.uniform(0, 1) ** 1.2, rng.uniform(0, 6.28)
    if rng.uniform() < .4:
        w = wrap[m]; dist = np.abs((along[m] - rng.uniform(0, 1) * w + w / 2) % w - w / 2)
        node[m] = np.clip(1 - dist / 1.1, 0, 1) ** .7                   # a band about 2 mm wide
# Fibres down each strand: fine lines across it, wavering a little along it (whole waves a repeat).
waver = np.sin(2 * np.pi * np.round(wrap / 9) * along / wrap + seed)
fibre = (np.sin(off * 9.3 + seed + waver * .8) * .5 + .5) * (np.sin(off * 27.7 + seed * 3.1) * .5 + .5)
straw, honey = np.array([.64, .5, .27]), np.array([.46, .29, .1])
dip = .78 + .22 * np.clip((level + .22) / .68, 0, 1)   # a strand going under the others is in their shade
colour = (straw + (honey - straw) * tone[..., None]) * (dip * (1 - .12 * fibre) * (1 - .35 * edge ** 4) * (1 - .45 * node))[..., None]
# The backing behind the holes: dark, shadowed close to the strands, a little lighter in the middle.
wrapped = lambda a: (a + TILE_MM / 2) % TILE_MM - TILE_MM / 2
blur = np.exp(-(wrapped(X - mm[0]) ** 2 + wrapped(Y - mm[0]) ** 2) / (2 * 1.6 ** 2)); blur /= blur.sum()
shadow = np.fft.ifft2(np.fft.fft2(on.astype(float)) * np.fft.fft2(blur)).real
colour = np.where(on[..., None], colour, np.array([.05, .03, .016]) * (1 - .6 * np.clip(shadow, 0, 1))[..., None])
# Roughness: the glossy skin satin, duller toward the edges, down the fibres and at the nodes; the backing matte.
rough = np.where(on, .3 + .25 * edge ** 3 + .12 * fibre + .15 * node, .9)
# Normal from the height (mm, over pixels of TILE_MM / N mm), gentled so the eased edges don't ring.
h = np.where(on, height + .45 + .02 * fibre - .06 * node, 0.)
hs = h * N / TILE_MM   # slopes taken across the tile's edges too (it repeats), so its seams stay smooth
gy, gx = (np.roll(hs, -1, 0) - np.roll(hs, 1, 0)) / 2, (np.roll(hs, -1, 1) - np.roll(hs, 1, 1)) / 2
nrm = np.dstack([-gx * .5, -gy * .5, np.ones_like(gx)]); nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)

# ---------------------------------------------------------------- written out
def save(name, rgb, colorspace):
    img = bpy.data.images.new(name, N, N); img.colorspace_settings.name = colorspace
    px = np.dstack([np.clip(rgb, 0, 1), np.ones((N, N))]).astype(np.float32)
    img.pixels.foreach_set(px.ravel())
    img.filepath_raw = os.path.join(OUT, name + '.jpg'); img.file_format = 'JPEG'
    bpy.context.scene.render.image_settings.quality = 90; img.save()
    img.scale(N // 2, N // 2); img.save(filepath=img.filepath_raw.replace('.jpg', '-lite.jpg'), quality=90)   # the phone's twin
    bpy.data.images.remove(img)
save('cane-color', colour, 'Linear Rec.709')   # linear in, written out as sRGB
save('cane-normal', nrm * .5 + .5, 'Non-Color')
save('cane-roughness', np.repeat(rough[..., None], 3, axis=2), 'Non-Color')
stage('maps')

# ---------------------------------------------------------------- the preview: a panel of cane under a raking lamp
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
for kind in (('METAL',) if sys.platform == 'darwin' else ('OPTIX', 'CUDA')):
    try: prefs.compute_device_type = kind
    except TypeError: continue
    prefs.get_devices()
    for d in prefs.devices: d.use = d.type == kind
    if any(d.use for d in prefs.devices): break
print('DEVICES', prefs.compute_device_type, [d.name for d in prefs.devices if d.use], flush=True)
sc.cycles.device = 'GPU'
for o in list(sc.objects): bpy.data.objects.remove(o)   # the factory scene's cube, camera and light
PANEL = (.48, .36)                                       # the 76.8 mm tile repeated as the room lays it
bpy.ops.mesh.primitive_plane_add(size=1); panel = bpy.context.object; panel.name = 'cane'; panel.scale = (*PANEL, 1)
for loop in panel.data.uv_layers.active.data: loop.uv = (loop.uv[0] * PANEL[0] / (TILE_MM / 1000), loop.uv[1] * PANEL[1] / (TILE_MM / 1000))
mt = bpy.data.materials.new('cane'); mt.use_nodes = True; nt = mt.node_tree
b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
r_img = bpy.data.images.load(os.path.join(OUT, 'cane-roughness.jpg')); r_img.colorspace_settings.name = 'Non-Color'
r_ = nt.nodes.new('ShaderNodeTexImage'); r_.image = r_img; nt.links.new(r_.outputs['Color'], b.inputs['Roughness'])
c = nt.nodes.new('ShaderNodeTexImage'); c.image = bpy.data.images.load(os.path.join(OUT, 'cane-color.jpg'))
nm_img = bpy.data.images.load(os.path.join(OUT, 'cane-normal.jpg')); nm_img.colorspace_settings.name = 'Non-Color'
n_ = nt.nodes.new('ShaderNodeTexImage'); n_.image = nm_img
nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(n_.outputs['Color'], nm.inputs['Color'])
nt.links.new(c.outputs['Color'], b.inputs['Base Color']); nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
panel.data.materials.append(mt)
bpy.ops.mesh.primitive_plane_add(size=6, location=(0, 0, -.015)); wall = bpy.context.object; wall.name = 'wall'
wm = bpy.data.materials.new('wall'); wm.use_nodes = True; wm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.6, .58, .55, 1)
wall.data.materials.append(wm)
lamp = bpy.data.objects.new('lamp', bpy.data.lights.new('lamp', 'AREA')); sc.collection.objects.link(lamp)
lamp.data.energy = 40; lamp.data.size = .4; lamp.data.color = (1, .88, .74); lamp.location = (-.55, .25, .35)
lamp.rotation_euler = (Vector((0, 0, 0)) - lamp.location).to_track_quat('-Z', 'Y').to_euler()   # raking, so the weave shows
world = bpy.data.worlds.new('room'); sc.world = world; world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Strength'].default_value = .15
view = bpy.data.objects.new('view', bpy.data.cameras.new('view')); sc.collection.objects.link(view); sc.camera = view
view.data.lens = 50; view.location = (.22, -.5, .42)
view.rotation_euler = (Vector((0, 0, 0)) - view.location).to_track_quat('-Z', 'Y').to_euler()
sc.render.resolution_x, sc.render.resolution_y = (640, 360) if TEST else (1600, 900)
sc.cycles.samples = 32 if TEST else 256; sc.cycles.use_denoising = True
sc.view_settings.view_transform = 'AgX'
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGB'
try: bpy.ops.file.pack_all()
except RuntimeError as err: print('pack_all:', err)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'pin-board.blend'), copy=True, compress=True)
stage('saved pin-board.blend')
sc.render.filepath = PREVIEW; bpy.ops.render.render(write_still=True)
stage('preview')
print('BAKED cane', sorted(os.listdir(OUT)))
