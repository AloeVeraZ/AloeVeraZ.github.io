"""Bake the room's shag rug (cad/trainui-room.js, furnishRoom) from real hair in Cycles.

The rug as the room had it painted (terracotta, a cream border and line, seven bands), now as a deep
pile: yarn grown as hair from a 1.5 x 0.82 m backing, coloured from the design at its root, leaning
every way, clumped and curled, with cream tassels at the two ends. Rendered straight down over
1.6 x 0.9 m (the fringe and the fuzz past the edge) as emission passes, then made into maps:
colour, alpha (the pile's own ragged edge), ambient occlusion, and a normal map from the pile's
height. JPEGs in cad/textures/rug-*.jpg, colour and alpha 2048 x 1152, AO and normal
1024 x 576, each with a -lite.jpg twin at half size; written by Blender itself.

    blender -b --factory-startup -P bake-rug.py -- [--out DIR] [--test] [--preview PNG]
Writes into --out (default out/ beside this script): the maps, rug.blend (the rug with its preview floor,
camera and lamp, images packed, for timelapse-scene.py) and preview.png. --test: a sixth of the yarn,
512 px maps, a small, quick preview.
"""
import bpy, sys, os, math, random
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
opt = lambda name, default: args[args.index(name) + 1] if name in args else default
TEST = '--test' in args
# The output folder: --out, or (as before) a bare first argument, or out beside this script.
OUT = os.path.abspath(opt('--out', args[0] if args and not args[0].startswith('--') else os.path.join(HERE, 'out')))
os.makedirs(OUT, exist_ok=True)
PREVIEW = os.path.abspath(opt('--preview', os.path.join(OUT, 'preview.png')))
stage = lambda name: print('STAGE', name, 'ok', flush=True)
RW, RD, VW, VD, PX = 1.5, .82, 1.6, .9, 512 if TEST else 2048
PY = round(PX * VD / VW)
TMP = os.path.join(OUT, '_rug')
os.makedirs(TMP, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.use_denoising = False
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

# ---------------------------------------------------------------- the design, as the canvas drew it
def hexc(h): return [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
DW, DH = 1024, 576
yy, xx = np.mgrid[0:DH, 0:DW]
cx, cy = (xx + .5) * 512 / DW, (yy + .5) * 288 / DH          # in the old canvas's 512 x 288
design = np.empty((DH, DW, 3)); design[:] = hexc('#9c4a32')
def stroke(x, y, w_, h_, lw):
    outer = (cx > x - lw / 2) & (cx < x + w_ + lw / 2) & (cy > y - lw / 2) & (cy < y + h_ + lw / 2)
    inner = (cx > x + lw / 2) & (cx < x + w_ - lw / 2) & (cy > y + lw / 2) & (cy < y + h_ - lw / 2)
    design[outer & ~inner] = hexc('#ecdcc0')
stroke(18, 18, 476, 252, 10); stroke(36, 36, 440, 216, 3)
for i in range(7):
    band = (cx > 70 + i * 56) & (cx < 94 + i * 56) & (cy > 60) & (cy < 228)
    design[band] = hexc('#c8834e' if i % 2 else '#6e2f22')
img = bpy.data.images.new('design', DW, DH, alpha=True)
# Linear values with no colour conversion on the image, so the shader gets exactly the design's colours.
img.colorspace_settings.name = 'Non-Color'
linear = np.where(design <= .04045, design / 12.92, ((design + .055) / 1.055) ** 2.4)
img.pixels.foreach_set(np.dstack([linear[::-1], np.ones((DH, DW))]).astype(np.float32).ravel())
img.pack()   # into the saved .blend with the rest: it has no file of its own

# ---------------------------------------------------------------- material: one for pile, backing, tassels
m = bpy.data.materials.new('yarn'); m.use_nodes = True
nt = m.node_tree; N = nt.nodes; L = nt.links
for n in list(N):
    if n.type != 'OUTPUT_MATERIAL': N.remove(n)
out = N['Material Output']
def node(kind, **kw):
    n = N.new(kind)
    for k, v in kw.items():
        if k in n.inputs: n.inputs[k].default_value = v
        else: setattr(n, k, v)
    return n
uv = node('ShaderNodeTexCoord').outputs['UV']
tex = node('ShaderNodeTexImage', image=img, interpolation='Closest'); L.new(uv, tex.inputs['Vector'])
hair = node('ShaderNodeHairInfo')
tassel = node('ShaderNodeAttribute', attribute_type='OBJECT', attribute_name='tassel').outputs['Fac']
base = node('ShaderNodeMix', data_type='RGBA', blend_type='MIX'); L.new(tassel, base.inputs['Factor'])
L.new(tex.outputs['Color'], base.inputs['A']); base.inputs['B'].default_value = (*[c ** 2.2 for c in hexc('#e4d2b4')], 1)
# Each strand a little lighter or darker, darker toward its root, as yarn is.
vary = node('ShaderNodeMapRange', **{'To Min': .88, 'To Max': 1.12}); L.new(hair.outputs['Random'], vary.inputs['Value'])
root = node('ShaderNodeMapRange', **{'To Min': .8, 'To Max': 1.}); L.new(hair.outputs['Intercept'], root.inputs['Value'])
shade = node('ShaderNodeMath', operation='MULTIPLY'); L.new(vary.outputs[0], shade.inputs[0]); L.new(root.outputs[0], shade.inputs[1])
# The tassels are not hair: none of that for them.
whole = node('ShaderNodeMath', operation='MAXIMUM'); L.new(shade.outputs[0], whole.inputs[0]); L.new(tassel, whole.inputs[1])
col = node('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY', Factor=1.); L.new(base.outputs[2], col.inputs['A'])
sc_ = node('ShaderNodeCombineColor'); [L.new(whole.outputs[0], sc_.inputs[i]) for i in range(3)]; L.new(sc_.outputs[0], col.inputs['B'])
colour = col.outputs[2]
pos = node('ShaderNodeNewGeometry').outputs['Position']
z = node('ShaderNodeSeparateXYZ'); L.new(pos, z.inputs[0])
hz = node('ShaderNodeMath', operation='DIVIDE'); L.new(z.outputs['Z'], hz.inputs[0]); hz.inputs[1].default_value = .04
hc = node('ShaderNodeCombineColor'); [L.new(hz.outputs[0], hc.inputs[i]) for i in range(3)]
ao = node('ShaderNodeAmbientOcclusion', samples=16, Distance=.012); ao.inputs['Color'].default_value = (1, 1, 1, 1)
emit = node('ShaderNodeEmission', Strength=1.)
bsdf = node('ShaderNodeBsdfPrincipled', Roughness=.9, **{'Sheen Weight': .6}); L.new(colour, bsdf.inputs['Base Color'])
def show(what):
    for l in list(out.inputs['Surface'].links): L.remove(l)
    for l in list(emit.inputs['Color'].links): L.remove(l)
    if what == 'preview': L.new(bsdf.outputs[0], out.inputs['Surface']); return
    L.new({'color': colour, 'height': hc.outputs[0], 'ao': ao.outputs['Color']}[what], emit.inputs['Color'])
    L.new(emit.outputs[0], out.inputs['Surface'])

# ---------------------------------------------------------------- the pile
bpy.ops.mesh.primitive_plane_add(size=1)
rug = bpy.context.object; rug.scale = (RW, RD, 1); bpy.ops.object.transform_apply(scale=True)
bpy.ops.object.modifier_add(type='SUBSURF'); rug.modifiers[0].subdivision_type = 'SIMPLE'; rug.modifiers[0].levels = rug.modifiers[0].render_levels = 4
bpy.ops.object.modifier_apply(modifier=rug.modifiers[0].name)
rug.data.materials.append(m); rug['tassel'] = 0.
ps = rug.modifiers.new('pile', 'PARTICLE_SYSTEM').particle_system; s = ps.settings
s.type = 'HAIR'; s.count = 6000 if TEST else 36000; s.hair_length = .028; s.hair_step = 6; s.render_step = 6; s.display_step = 2
s.use_advanced_hair = True; s.normal_factor = .0045; s.factor_random = .0045   # with advanced hair the velocities set the length
s.child_type = 'INTERPOLATED'; s.child_percent = 1; s.rendered_child_count = 6 if TEST else 14; s.length_random = .3; s.child_radius = .004
s.clump_factor = .55; s.clump_shape = .2
s.kink = 'CURL'; s.kink_amplitude = .0025; s.kink_frequency = 5.; s.kink_flat = 0
s.roughness_1 = .0015; s.roughness_endpoint = .004; s.roughness_2 = .002; s.roughness_2_size = 1.
s.root_radius = 1.; s.tip_radius = .35; s.radius_scale = .0011; s.material = 1
ps.seed = 7

# ---------------------------------------------------------------- tassels at both ends
rng = random.Random(3)
for end in (-1, 1):
    zz = -RD / 2 + .01
    while zz < RD / 2 - .005:
        cu = bpy.data.curves.new('t', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = .0012; cu.bevel_resolution = 1
        sp = cu.splines.new('POLY'); sp.points.add(3)
        x0, ln, sway = end * RW / 2, rng.uniform(.035, .048), rng.uniform(-.006, .006)
        for i in range(4):
            t = i / 3
            sp.points[i].co = (x0 + end * ln * t, zz + sway * t * t + rng.uniform(-.001, .001), .0012 + .002 * (1 - t), 1)
        o = bpy.data.objects.new('tassel', cu); o.data.materials.append(m); o['tassel'] = 1.; sc.collection.objects.link(o)
        zz += rng.uniform(.006, .009)

# ---------------------------------------------------------------- render the passes
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam)
cam.data.type = 'ORTHO'; cam.data.ortho_scale = VW; cam.location = (0, 0, 1)
# The preview's floor, camera and lamp. The floor is kept out of the bakes (it would fill in the pile's alpha).
bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 0, -.001)); floor = bpy.context.object; floor.name = 'floor'
fl = bpy.data.materials.new('floor'); fl.use_nodes = True; fl.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.12, .06, .03, 1)
floor.data.materials.append(fl)
view = bpy.data.objects.new('view', bpy.data.cameras.new('view')); sc.collection.objects.link(view)
view.data.lens = 40; view.location = (.55, -.75, .32); view.rotation_euler = (math.radians(70), 0, math.radians(32))
lamp = bpy.data.objects.new('lamp', bpy.data.lights.new('lamp', 'AREA')); sc.collection.objects.link(lamp)
lamp.data.energy = 60; lamp.data.size = .8; lamp.data.color = (1, .85, .7); lamp.location = (-.4, .3, 1.2)
def previewing():
    sc.camera = view; floor.hide_render = False; show('preview'); sc.render.film_transparent = False
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (.03, .03, .04, 1)
    sc.view_settings.view_transform = 'AgX'; sc.cycles.samples = 24 if TEST else 96; sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = (640, 360) if TEST else (1600, 900)
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_depth = '8'; sc.render.image_settings.color_mode = 'RGB'
previewing()
try: bpy.ops.file.pack_all()
except RuntimeError as err: print('pack_all:', err)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'rug.blend'), copy=True, compress=True)
stage('saved rug.blend')
sc.camera = cam; floor.hide_render = True; sc.cycles.use_denoising = False
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0, 0, 0, 1)
sc.render.resolution_x, sc.render.resolution_y = PX, PY
sc.render.film_transparent = True; sc.view_settings.look = 'None'; sc.view_settings.exposure = 0
def render(what, samples, ext):
    show(what); sc.cycles.samples = samples
    sc.view_settings.view_transform = 'Standard' if what == 'color' else 'Raw'
    st = sc.render.image_settings
    st.file_format = 'PNG' if ext == 'png' else 'OPEN_EXR'; st.color_mode = 'RGBA'
    # An 8-bit PNG reloads as bytes, its sRGB values as they are; a 16-bit one reloads as floats turned linear,
    # which written out as they were made the colour map twice as dark in its gamma.
    st.color_depth = '32' if ext == 'exr' else '8'
    sc.render.filepath = os.path.join(TMP, f'{what}.{ext}'); bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(sc.render.filepath)
    a = np.array(im.pixels[:], np.float32).reshape(PY, PX, 4)[::-1]; bpy.data.images.remove(im)
    return a
C = render('color', 8 if TEST else 32, 'png'); H = render('height', 4 if TEST else 8, 'exr'); A = render('ao', 8 if TEST else 24, 'exr')
stage('passes')

alpha = C[..., 3]
rgb = C[..., :3].copy()
rgb[alpha < .02] = hexc('#9c4a32')                               # what the edge's soft pixels blend toward
height = np.where(H[..., 3] > .02, H[..., 0] * .04, 0.)
# Soften the height a little before taking its slopes, so the normals are the pile, not the pixels.
k = np.array([1, 4, 6, 4, 1], np.float32); k /= k.sum()
for axis in (0, 1): height = np.apply_along_axis(lambda r: np.convolve(r, k, 'same'), axis, height)
mpp = VW / PX
gy, gx = np.gradient(height, mpp)
strength = .35
n = np.dstack([-gx * strength, gy * strength, np.ones_like(height)])
n /= np.linalg.norm(n, axis=2, keepdims=True)
occl = np.where(A[..., 3] > .02, A[..., 0], 1.)
# Straight down, a deep pile occludes itself everywhere; keep only the difference from its usual depth.
occl = np.clip(occl / np.percentile(occl[alpha > .5], 90), 0, 1) ** .6

def jpeg(name, arr, quality, grey=False):
    # Written by Blender itself (the render PC has no outside encoder), the values as they are: a byte image
    # marked Non-Color takes no colour conversion. Then its half-size -lite twin.
    if grey: arr = np.repeat(arr[..., None], 3, axis=2)
    h, w_ = arr.shape[:2]
    im = bpy.data.images.new(name, w_, h); im.colorspace_settings.name = 'Non-Color'
    im.pixels.foreach_set(np.dstack([np.clip(arr, 0, 1)[::-1], np.ones((h, w_))]).astype(np.float32).ravel())
    path = os.path.join(OUT, name + '.jpg'); im.file_format = 'JPEG'
    im.save(filepath=path, quality=quality)
    im.scale(w_ // 2, h // 2); im.save(filepath=path.replace('.jpg', '-lite.jpg'), quality=quality)
    bpy.data.images.remove(im)
jpeg('rug-color', rgb, 82)
jpeg('rug-alpha', alpha, 85, grey=True)
half = lambda a: a.reshape(PY // 2, 2, PX // 2, 2, *a.shape[2:]).mean(axis=(1, 3))   # AO and normal at 1024: the pile's detail, not its strands
jpeg('rug-ao', half(occl), 80, grey=True)
nh = half(n); nh /= np.linalg.norm(nh, axis=2, keepdims=True)
jpeg('rug-normal', nh * .5 + .5, 80)
stage('maps')

previewing()
sc.render.filepath = PREVIEW; bpy.ops.render.render(write_still=True)
stage('preview')
for f in os.listdir(TMP): os.remove(os.path.join(TMP, f))
os.rmdir(TMP)
print('BAKED rug')
