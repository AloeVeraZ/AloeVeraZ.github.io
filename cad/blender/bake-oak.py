"""Bake the room's herringbone oak floor (cad/trainui-room.js) to tiling texture maps.

Real boards, 7 x 28 cm, laid in herringbone on the same lattice as the canvas floor it replaces
(turned 45 degrees, 16 x 4 repeats to the tile), so the room keeps its texture repeat. Each board is
a bevelled block with its own grain: growth rings arching where the cut nears the heart, open pores
drawn out along the grain, its own shade, all seeded per board so the tile wraps. Rendered straight
down, orthographic, in Cycles as emission: base colour, roughness, and the shading normal (bevels and
pores) as a tangent-space normal map; JPEGs in cad/textures/floor-oak-*.jpg
(colour and normal 2048 px, roughness 1024), each with a -lite.jpg twin at half size.

    blender -b --factory-startup -P bake-oak.py -- [--out DIR] [--test] [--preview PNG]
Writes into --out (default out/ beside this script): the maps, floor.blend (the scene with its preview camera
and lamp, images packed, for timelapse-scene.py) and preview.png. --test: 512 px maps, a small, quick preview.
"""
import bpy, sys, os, math, random

HERE = os.path.dirname(os.path.abspath(__file__))
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
opt = lambda name, default: args[args.index(name) + 1] if name in args else default
TEST = '--test' in args
# The output folder: --out, or (as before) a bare first argument, or out beside this script.
OUT = os.path.abspath(opt('--out', args[0] if args and not args[0].startswith('--') else os.path.join(HERE, 'out')))
os.makedirs(OUT, exist_ok=True)
PREVIEW = os.path.abspath(opt('--preview', os.path.join(OUT, 'preview.png')))
stage = lambda name: print('STAGE', name, 'ok', flush=True)
PX, TILE = 512 if TEST else 2048, 1.58                      # the tile's metres as the room lays it (1.32 repeats over 2.08 m)
k = TILE / 512                             # the canvas's 512-pixel tile in metres
PW = 32 / math.sqrt(2) * k; PL = 4 * PW; GAP = .0012
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.samples = 8 if TEST else 24; sc.cycles.use_denoising = False
prefs = bpy.context.preferences.addons['cycles'].preferences
for kind in (('METAL',) if sys.platform == 'darwin' else ('OPTIX', 'CUDA')):
    try: prefs.compute_device_type = kind
    except TypeError: continue
    prefs.get_devices()
    for d in prefs.devices: d.use = d.type == kind
    if any(d.use for d in prefs.devices): break
print('DEVICES', prefs.compute_device_type, [d.name for d in prefs.devices if d.use], flush=True)
sc.cycles.device = 'GPU'
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs['Color'].default_value = (0, 0, 0, 1)

# ------------------------------------------------------------------ the oak
m = bpy.data.materials.new('oak'); m.use_nodes = True
nt = m.node_tree; N = nt.nodes; L = nt.links
for n in list(N):
    if n.type != 'OUTPUT_MATERIAL': N.remove(n)
out = N['Material Output']
def node(kind, **kw):
    n = N.new(kind)
    for key, v in kw.items():
        if key in n.inputs: n.inputs[key].default_value = v
        else: setattr(n, key, v)
    return n
def op(o, a, b=None):
    n = node('ShaderNodeMath', operation=o)
    for i, v in enumerate((a, b)):
        if v is None: continue
        if isinstance(v, (int, float)): n.inputs[i].default_value = v
        else: L.new(v, n.inputs[i])
    return n.outputs[0]
co = node('ShaderNodeTexCoord').outputs['Object']           # each board's own: x along its length
xyz = node('ShaderNodeSeparateXYZ'); L.new(co, xyz.inputs[0])
seed = node('ShaderNodeAttribute', attribute_type='OBJECT', attribute_name='seed').outputs['Fac']
shift = node('ShaderNodeCombineXYZ'); L.new(op('MULTIPLY', seed, 41.), shift.inputs['X']); L.new(op('MULTIPLY', seed, 7.), shift.inputs['Z'])
p = node('ShaderNodeVectorMath', operation='ADD'); L.new(co, p.inputs[0]); L.new(shift.outputs[0], p.inputs[1])
# Growth rings: a flat cut off the log's heart, the log along the board; the cut's height wanders so
# the rings swell into arches here and there.
cut = node('ShaderNodeCombineXYZ'); L.new(op('ADD', xyz.outputs['X'], op('MULTIPLY', seed, 3.)), cut.inputs['X'])
L.new(op('ADD', xyz.outputs['Y'], op('MULTIPLY', op('SUBTRACT', seed, .5), .2)), cut.inputs['Y'])
drift = node('ShaderNodeTexNoise', Scale=2.5, Detail=1.); L.new(p.outputs[0], drift.inputs['Vector'])
L.new(op('ADD', op('ADD', .03, op('MULTIPLY', seed, .06)), op('MULTIPLY', op('SUBTRACT', drift.outputs['Fac'], .5), .06)), cut.inputs['Z'])
wob = node('ShaderNodeTexNoise', Scale=9., Detail=2.); L.new(co, wob.inputs['Vector'])
wv = node('ShaderNodeVectorMath', operation='SCALE'); wv.inputs['Scale'].default_value = .0025; L.new(wob.outputs['Color'], wv.inputs[0])
logp = node('ShaderNodeVectorMath', operation='ADD'); L.new(cut.outputs[0], logp.inputs[0]); L.new(wv.outputs[0], logp.inputs[1])
rings = node('ShaderNodeTexWave', wave_type='RINGS', rings_direction='X', wave_profile='SAW', Scale=60., Distortion=1.5, Detail=2.)
L.new(logp.outputs[0], rings.inputs['Vector'])
# Oak's open pores, coarse in the early wood: dark streaks drawn out along the grain.
pm = node('ShaderNodeMapping'); pm.inputs['Scale'].default_value = (4, 160, 4); L.new(p.outputs[0], pm.inputs[0])
pores = node('ShaderNodeTexNoise', Scale=7., Detail=2., Roughness=.6); L.new(pm.outputs[0], pores.inputs['Vector'])
early = op('SUBTRACT', 1., rings.outputs['Fac'])
poreMask = node('ShaderNodeMapRange', **{'From Min': .55, 'From Max': .66}); L.new(pores.outputs['Fac'], poreMask.inputs['Value'])
poreAmt = op('MULTIPLY', poreMask.outputs[0], op('ADD', .35, op('MULTIPLY', early, .65)))
# Ray fleck: short pale flakes across the grain, faint.
fm = node('ShaderNodeMapping'); fm.inputs['Scale'].default_value = (60, 6, 6); L.new(p.outputs[0], fm.inputs[0])
fleck = node('ShaderNodeTexVoronoi', Scale=4.); L.new(fm.outputs[0], fleck.inputs['Vector'])
fleckMask = node('ShaderNodeMapRange', **{'From Min': .08, 'From Max': .0}); L.new(fleck.outputs['Distance'], fleckMask.inputs['Value'])
figure = node('ShaderNodeTexNoise', Scale=6., Detail=3.); L.new(p.outputs[0], figure.inputs['Vector'])

ramp = node('ShaderNodeValToRGB'); L.new(rings.outputs['Fac'], ramp.inputs['Fac'])
e = ramp.color_ramp.elements
e[0].position, e[0].color = 0., (.30, .16, .075, 1)       # early wood, pale
e[1].position, e[1].color = 1., (.15, .072, .032, 1)      # late wood, the dark line
e.new(.7).color = (.25, .13, .06, 1)
tint = op('ADD', op('MULTIPLY', seed, .46), op('ADD', .97, op('MULTIPLY', op('SUBTRACT', figure.outputs['Fac'], .5), .25)))   # the room's old floor's tone
tc = node('ShaderNodeCombineColor'); L.new(tint, tc.inputs[0]); L.new(op('MULTIPLY', tint, .97), tc.inputs[1]); L.new(op('MULTIPLY', tint, .93), tc.inputs[2])
c1 = node('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY', Factor=1.); L.new(ramp.outputs['Color'], c1.inputs['A']); L.new(tc.outputs[0], c1.inputs['B'])
c2 = node('ShaderNodeMix', data_type='RGBA', blend_type='MIX'); L.new(op('MULTIPLY', fleckMask.outputs[0], .35), c2.inputs['Factor'])
L.new(c1.outputs[2], c2.inputs['A']); c2.inputs['B'].default_value = (.36, .22, .12, 1)
c3 = node('ShaderNodeMix', data_type='RGBA', blend_type='MIX'); L.new(op('MULTIPLY', poreAmt, .8), c3.inputs['Factor'])
L.new(c2.outputs[2], c3.inputs['A']); c3.inputs['B'].default_value = (.05, .025, .012, 1)
colour = c3.outputs[2]
rough = op('ADD', op('ADD', .34, op('MULTIPLY', poreAmt, .3)), op('MULTIPLY', seed, .08))
# Shading normal: the block's rounded edges, the pores sunk a hair.
bevel = node('ShaderNodeBevel', samples=8, Radius=.0025)
bump = node('ShaderNodeBump', Strength=.35, Distance=.0004); L.new(op('SUBTRACT', 1., poreAmt), bump.inputs['Height']); L.new(bevel.outputs[0], bump.inputs['Normal'])
enc = node('ShaderNodeVectorMath', operation='MULTIPLY_ADD'); L.new(bump.outputs[0], enc.inputs[0])
enc.inputs[1].default_value = (.5, .5, .5); enc.inputs[2].default_value = (.5, .5, .5)
emit = node('ShaderNodeEmission', Strength=1.)
bsdf = node('ShaderNodeBsdfPrincipled'); L.new(colour, bsdf.inputs['Base Color']); L.new(rough, bsdf.inputs['Roughness']); L.new(bump.outputs[0], bsdf.inputs['Normal'])
rc = node('ShaderNodeCombineColor'); [L.new(rough, rc.inputs[i]) for i in range(3)]
def show(what):
    for l in list(out.inputs['Surface'].links): L.remove(l)
    for l in list(emit.inputs['Color'].links): L.remove(l)
    if what == 'preview': L.new(bsdf.outputs[0], out.inputs['Surface']); return
    L.new({'color': colour, 'roughness': rc.outputs[0], 'normal': enc.outputs[0]}[what], emit.inputs['Color'])
    L.new(emit.outputs[0], out.inputs['Surface'])

# The gaps: the subfloor seen between boards.
gm = bpy.data.materials.new('gap'); gm.use_nodes = True; gn = gm.node_tree.nodes
gb = gn['Principled BSDF']; gb.inputs['Base Color'].default_value = (.03, .016, .008, 1); gb.inputs['Roughness'].default_value = .9
ge = gn.new('ShaderNodeEmission'); gout = gn['Material Output']
def show_gap(what):
    for l in list(gout.inputs['Surface'].links): gm.node_tree.links.remove(l)
    if what == 'preview': gm.node_tree.links.new(gb.outputs[0], gout.inputs['Surface']); return
    ge.inputs['Color'].default_value = {'color': (.03, .016, .008, 1), 'roughness': (.9, .9, .9, 1), 'normal': (.5, .5, 1, 1)}[what]
    gm.node_tree.links.new(ge.outputs[0], gout.inputs['Surface'])

# ------------------------------------------------------------------ the boards
def block(name, lx, ly, h=.012):
    me = bpy.data.meshes.new(name)
    v = [(sx * lx / 2, sy * ly / 2, z) for z in (-h, 0) for sy in (-1, 1) for sx in (-1, 1)]
    me.from_pydata(v, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
    me.materials.append(m); return me
board = block('board', PL - GAP, PW - GAP)
lay = bpy.data.objects.new('lay', None); sc.collection.objects.link(lay); lay.rotation_euler.z = -math.pi / 4
rng = random.Random(41); seeds = {}
for n in range(-60, 60):
    for s in range(-14, 14):
        for upright in (0, 1):
            # The canvas's own layout (trainui-room.js before this bake), in metres; y up here, so mirrored.
            x, y = n * PW + s * PL, n * PW - s * PL + upright * PW
            w_, h_ = (PW, PL) if upright else (PL, PW)
            cx, cy = x + w_ / 2, y + h_ / 2
            # Where it falls on the picture, to keep only the boards near the tile.
            c, sn = math.cos(-math.pi / 4), math.sin(-math.pi / 4)
            px, py = cx * c - cy * sn, cx * sn + cy * c
            if abs(px - TILE / 2) > TILE * .62 or abs(py + TILE / 2) > TILE * .62: continue
            key = (n % 16, s % 4, upright)                  # the lattice repeats 16 x 4 times to the tile
            if key not in seeds: seeds[key] = rng.random()
            o = bpy.data.objects.new(f'b{n}_{s}_{upright}', board); sc.collection.objects.link(o)
            o.parent = lay; o.location = (cx, cy, 0); o.rotation_euler.z = math.pi / 2 if upright else 0
            o['seed'] = seeds[key]
bpy.ops.mesh.primitive_plane_add(size=TILE * 3, location=(TILE / 2, -TILE / 2, -.004))
bpy.context.object.data.materials.append(gm)

def lite(path, quality):   # the half-size twin a phone loads (path-lite.jpg)
    im = bpy.data.images.load(path); im.scale(max(1, im.size[0] // 2), max(1, im.size[1] // 2))
    im.save(filepath=path.replace('.jpg', '-lite.jpg'), quality=quality); bpy.data.images.remove(im)


cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam)
cam.data.type = 'ORTHO'; cam.data.ortho_scale = TILE; cam.location = (TILE / 2, -TILE / 2, 2)
# The preview's own camera and lamp, beside the baking camera: the bakes are emission, so the lamp is no matter to them.
view = bpy.data.objects.new('view', bpy.data.cameras.new('view')); sc.collection.objects.link(view)
view.data.lens = 35; view.location = (TILE / 2, -TILE * 1.25, .55); view.rotation_euler = (math.radians(68), 0, 0)
lamp = bpy.data.objects.new('lamp', bpy.data.lights.new('lamp', 'AREA')); sc.collection.objects.link(lamp)
lamp.data.energy = 120; lamp.data.size = .6; lamp.data.color = (1, .85, .7); lamp.location = (TILE * .2, TILE * .1, 1.6)
def previewing():
    sc.camera = view; show('preview'); show_gap('preview')
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (.02, .022, .03, 1)
    sc.view_settings.view_transform = 'AgX'; sc.cycles.samples = 32 if TEST else 128; sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = (640, 360) if TEST else (1600, 900)
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGB'
previewing()
try: bpy.ops.file.pack_all()
except RuntimeError as err: print('pack_all:', err)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'floor.blend'), copy=True, compress=True)
stage('saved floor.blend')

sc.camera = cam; w.node_tree.nodes['Background'].inputs['Color'].default_value = (0, 0, 0, 1)
sc.cycles.samples = 8 if TEST else 24; sc.cycles.use_denoising = False
sc.render.image_settings.file_format = 'JPEG'
sc.view_settings.exposure = 0; sc.view_settings.look = 'None'
for what in ('color', 'roughness', 'normal'):
    show(what); show_gap(what)
    sc.view_settings.view_transform = 'Standard' if what == 'color' else 'Raw'
    # Roughness changes slowly: half size. JPEG quality kept down for the page's weight.
    sc.render.resolution_x = sc.render.resolution_y = PX // 2 if what == 'roughness' else PX
    quality = {'color': 80, 'roughness': 75, 'normal': 85}[what]
    sc.render.image_settings.quality = quality
    sc.render.image_settings.color_mode = 'BW' if what == 'roughness' else 'RGB'
    sc.render.filepath = os.path.join(OUT, f'floor-oak-{what}.jpg')
    bpy.ops.render.render(write_still=True)
    lite(sc.render.filepath, quality)
    stage(what)
previewing()
sc.render.filepath = PREVIEW; bpy.ops.render.render(write_still=True)
stage('preview')
print('BAKED oak')
