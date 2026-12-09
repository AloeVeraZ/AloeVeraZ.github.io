# The desk's walnut top and the green self-healing cutting mat on it, baked in Cycles to the maps the room
# draws them with (cad/trainui-room.js): base colour (sRGB), roughness and a tangent-space normal map each,
# with a -lite twin at half size for phones.
#
# The walnut (after bake-walnut.py): a glued-up panel of three boards, fine growth rings arching where the cut
# nears the heart, open pores streaked along the grain, under an oiled finish worn pale and dull along its
# edges (most at the front, where arms rest), with fine scratches, a mug's ring or two and a few dents.
# The mat: the green of the room's mat, its fine matte pebble, the printed grid with ruler numerals along its
# edges (inputs/mat-print.png), cut lines left by knives, two flux stains with their dried rims and a few
# small burns (inputs/mat-marks.png: red cuts, green flux, blue burns), its middle a little faded with use.
# The marks are drawn ahead of time (inputs/desk-marks.png: red scratches, green rings, blue dents), so the
# look can be judged and changed without Blender.
#
#   blender -b --factory-startup -P bake-desk-mat.py -- [--test] [--out DIR]
# Writes into --out (default out/): desk-walnut-{color,roughness,normal}.jpg (2048 x 640),
# mat-{color,roughness,normal}.jpg (2048 x 772), each with a -lite.jpg twin, preview.png (the two under
# a desk lamp's light) and desk-mat.blend (the preview's scene, for timelapse-scene.py).
# Also shelf-walnut-{color,roughness,normal}.jpg (1024 x 320, with -lite twins): the same walnut without the
# desk's wear and marks, for the floating shelves, into --shelf-out (default ../shelf/out, the shelf's folder).
# --test: the maps at a quarter size and a small, quick preview.
import bpy, math, os, sys
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
opt = lambda name, default: argv[argv.index(name) + 1] if name in argv else default
TEST = '--test' in argv
OUT = os.path.abspath(opt('--out', os.path.join(HERE, 'out'))); os.makedirs(OUT, exist_ok=True)
INPUTS = os.path.join(HERE, 'inputs')
SHELF_OUT = os.path.abspath(opt('--shelf-out', os.path.join(HERE, '..', 'shelf', 'out'))); os.makedirs(SHELF_OUT, exist_ok=True)
SHRINK = 4 if TEST else 1
stage = lambda name: print('STAGE', name, 'ok', flush=True)

# ---- The look, all in one place --------------------------------------------------------------------
DESK = (1.76, .56)                 # metres, as the room lays its maps over the top
DESK_PX = (2048, 640)
SHELF_PX = (1024, 320)            # the shelf's plain walnut: the same 1.76 x 0.56 m, at half the detail
WEAR_EDGE, WEAR_FRONT = .018, .07  # how far in from every edge the finish is worn, and from the front edge
WEAR_LIGHT = 1.7                   # how much paler the worn wood is
SCRATCH_LIGHT, RING_DARK = 1.35, .72
OIL_ROUGH = .44                    # the oiled finish: satin, not lacquer-glossy
MAT = (1.22, .46)
MAT_PX = (2048, 772)
MAT_GREEN = (.0152, .0931, .0423)  # the room's mat, #21563a, linear
INK = (.42, .60, .48)              # the printed grid, pale green-white
CUT_PALE, FLUX, FLUX_RIM, BURN = (.10, .24, .14), (.17, .075, .014), (.07, .03, .008), (.02, .012, .006)
FLUX_SHOW = .7                     # how much the rosin's amber covers the green

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.samples = 16
prefs = bpy.context.preferences.addons['cycles'].preferences
for kind in (('METAL',) if sys.platform == 'darwin' else ('OPTIX', 'CUDA')):
    try: prefs.compute_device_type = kind
    except TypeError: continue
    prefs.get_devices()
    for d in prefs.devices: d.use = d.type == kind
    if any(d.use for d in prefs.devices): break
print('DEVICES', prefs.compute_device_type, [d.name for d in prefs.devices if d.use], flush=True)
sc.cycles.device = 'GPU'


def plane(name, size):
    bpy.ops.mesh.primitive_plane_add(size=1)
    ob = bpy.context.object; ob.name = name; ob.scale = (size[0], size[1], 1)
    bpy.ops.object.transform_apply(scale=True)
    return ob


class Nodes:
    """A material's node tree, and small helpers to wire it."""
    def __init__(self, ob, name):
        self.m = bpy.data.materials.new(name); self.m.use_nodes = True; ob.data.materials.append(self.m)
        self.N, self.L = self.m.node_tree.nodes, self.m.node_tree.links
        for n in list(self.N):
            if n.type != 'OUTPUT_MATERIAL': self.N.remove(n)
        self.out = self.N['Material Output']

    def node(self, kind, **kw):
        n = self.N.new(kind)
        for k, v in kw.items():
            if k in n.inputs: n.inputs[k].default_value = v
            else: setattr(n, k, v)
        return n

    def feed(self, socket, v):
        if isinstance(v, (int, float)): socket.default_value = v
        elif isinstance(v, tuple): socket.default_value = (*v, 1) if len(v) == 3 and len(socket.default_value) == 4 else v
        else: self.L.new(v, socket)

    def math(self, op, a, b=None, clamp=False):
        n = self.node('ShaderNodeMath', operation=op); n.use_clamp = clamp
        self.feed(n.inputs[0], a)
        if b is not None: self.feed(n.inputs[1], b)
        return n.outputs[0]

    def mix(self, a, b, fac, blend='MIX'):
        # The Mix node has a Factor, A, B and Result for each kind of data: the colour ones are the enabled ones.
        n = self.node('ShaderNodeMix', data_type='RGBA', blend_type=blend)
        pick = lambda sockets, name: next(x for x in sockets if x.name == name and x.enabled)
        self.feed(pick(n.inputs, 'Factor'), fac); self.feed(pick(n.inputs, 'A'), a); self.feed(pick(n.inputs, 'B'), b)
        return pick(n.outputs, 'Result')

    def scale(self, colour, k):
        """A colour times k (k may be above 1, which a colour socket would not hold)."""
        n = self.node('ShaderNodeVectorMath', operation='SCALE'); self.feed(n.inputs[0], colour); self.feed(n.inputs['Scale'], k)
        return n.outputs['Vector']

    def ramp(self, value, lo, hi):
        n = self.node('ShaderNodeMapRange'); self.feed(n.inputs['Value'], value)
        n.inputs['From Min'].default_value, n.inputs['From Max'].default_value = lo, hi
        return n.outputs['Result']

    def image(self, filename):
        img = bpy.data.images.load(os.path.join(INPUTS, filename)); img.colorspace_settings.name = 'Non-Color'
        tex = self.node('ShaderNodeTexImage'); tex.image = img; tex.interpolation = 'Cubic'
        sep = self.node('ShaderNodeSeparateColor'); self.L.new(tex.outputs['Color'], sep.inputs[0])
        return sep.outputs

    def grey(self, value):
        n = self.node('ShaderNodeCombineColor')
        for i in range(3): self.feed(n.inputs[i], value)
        return n.outputs[0]


# ---------------------------------------------------------------- the walnut top
top = plane('Walnut top', DESK)
w = Nodes(top, 'Walnut')
co = w.node('ShaderNodeTexCoord').outputs['Object']
xyz = w.node('ShaderNodeSeparateXYZ'); w.L.new(co, xyz.inputs[0])
X, Y = xyz.outputs['X'], xyz.outputs['Y']
# Three boards across the depth, each with its own seed and a slightly different shade.
board = w.math('FLOOR', w.math('MULTIPLY', w.math('ADD', Y, DESK[1] / 2), 3 / DESK[1]))
seed = w.node('ShaderNodeTexWhiteNoise', noise_dimensions='1D'); w.L.new(board, seed.inputs['W'])
s = seed.outputs['Value']
shift = w.node('ShaderNodeCombineXYZ'); w.L.new(w.math('MULTIPLY', s, 37.), shift.inputs['X']); w.L.new(w.math('MULTIPLY', s, 5.), shift.inputs['Z'])
p = w.node('ShaderNodeVectorMath', operation='ADD'); w.L.new(co, p.inputs[0]); w.L.new(shift.outputs[0], p.inputs[1])
# Growth rings: a flat cut a little off the log's heart, so long fine lines swelling into arches.
cut = w.node('ShaderNodeCombineXYZ'); w.L.new(X, cut.inputs['X']); w.L.new(w.math('ADD', Y, w.math('MULTIPLY', s, .4)), cut.inputs['Y'])
drift = w.node('ShaderNodeTexNoise', Scale=.7, Detail=1.); w.L.new(p.outputs[0], drift.inputs['Vector'])
w.L.new(w.math('ADD', w.math('ADD', .035, w.math('MULTIPLY', s, .05)), w.math('MULTIPLY', w.math('SUBTRACT', drift.outputs['Fac'], .5), .09)), cut.inputs['Z'])
wobble = w.node('ShaderNodeTexNoise', Scale=1.4, Detail=2.); w.L.new(co, wobble.inputs['Vector'])
logp = w.node('ShaderNodeVectorMath', operation='ADD'); w.L.new(cut.outputs[0], logp.inputs[0])
wob = w.node('ShaderNodeVectorMath', operation='SCALE'); wob.inputs['Scale'].default_value = .006
w.L.new(wobble.outputs['Color'], wob.inputs[0]); w.L.new(wob.outputs[0], logp.inputs[1])
rings = w.node('ShaderNodeTexWave', wave_type='RINGS', rings_direction='X', wave_profile='SAW', Scale=70., Distortion=1.2, Detail=2.)
w.L.new(logp.outputs[0], rings.inputs['Vector'])
# Open pores, drawn out along the grain, and the figure's broad light and dark.
pmap = w.node('ShaderNodeMapping'); pmap.inputs['Scale'].default_value = (6, 260, 6); w.L.new(p.outputs[0], pmap.inputs[0])
pores = w.node('ShaderNodeTexNoise', Scale=6., Detail=2., Roughness=.6); w.L.new(pmap.outputs[0], pores.inputs['Vector'])
pore = w.ramp(pores.outputs['Fac'], .56, .68)
figure = w.node('ShaderNodeTexNoise', Scale=2.2, Detail=3.); w.L.new(p.outputs[0], figure.inputs['Vector'])
ramp = w.node('ShaderNodeValToRGB'); w.L.new(rings.outputs['Fac'], ramp.inputs['Fac'])
e = ramp.color_ramp.elements
e[0].position, e[0].color = .0, (.052, .028, .016, 1)
e[1].position, e[1].color = 1., (.016, .008, .005, 1)
mid = e.new(.78); mid.color = (.068, .036, .02, 1)
tint = w.grey(w.math('ADD', w.math('MULTIPLY', s, .22), w.math('ADD', .86, w.math('MULTIPLY', figure.outputs['Fac'], .25))))
wood = w.mix(w.mix(ramp.outputs['Color'], tint, 1, 'MULTIPLY'), (.35, .3, .28), pore, 'MULTIPLY')
# Wear: the oil worn off within WEAR_EDGE of every edge, and much further in along the front, broken up.
edge = w.math('MINIMUM', w.math('SUBTRACT', DESK[0] / 2, w.math('ABSOLUTE', X)), w.math('SUBTRACT', DESK[1] / 2, w.math('ABSOLUTE', Y)))
patch = w.node('ShaderNodeTexNoise', Scale=18., Detail=4., Roughness=.65); w.L.new(co, patch.inputs['Vector'])
breakup = w.ramp(patch.outputs['Fac'], .38, .62)
front = w.math('MULTIPLY', w.ramp(w.math('ADD', Y, DESK[1] / 2), WEAR_FRONT, 0), .55)
wear = w.math('MULTIPLY', w.math('MAXIMUM', w.ramp(edge, WEAR_EDGE, 0), front), breakup, clamp=True)
scr, ring, dent = w.image('desk-marks.png')[:3]
wood = w.mix(wood, w.scale(wood, WEAR_LIGHT), wear)
wood = w.mix(wood, w.scale(wood, SCRATCH_LIGHT), scr)
wood = w.mix(wood, w.scale(wood, RING_DARK), ring)
wood = w.mix(wood, w.scale(wood, .8), dent)
rough = w.math('ADD', w.math('ADD', OIL_ROUGH, w.math('MULTIPLY', pore, .25)),
               w.math('ADD', w.math('MULTIPLY', wear, .22), w.math('ADD', w.math('MULTIPLY', scr, .2), w.math('MULTIPLY', ring, .12))))
rough = w.math('MINIMUM', rough, .95)
height = w.math('SUBTRACT', w.math('MULTIPLY', rings.outputs['Fac'], .25), w.math('ADD', pore, w.math('ADD', w.math('MULTIPLY', scr, .8), w.math('MULTIPLY', dent, 1.5))))
bump = w.node('ShaderNodeBump', Strength=.35, Distance=.0004); w.L.new(height, bump.inputs['Height'])
w.bsdf = w.node('ShaderNodeBsdfPrincipled'); w.L.new(wood, w.bsdf.inputs['Base Color']); w.L.new(rough, w.bsdf.inputs['Roughness']); w.L.new(bump.outputs[0], w.bsdf.inputs['Normal'])
w.rough = rough
stage('walnut material')

# ---------------------------------------------------------------- the cutting mat
mat = plane('Cutting mat', MAT); mat.location.z = 1   # out of the walnut's way while baking
m = Nodes(mat, 'Cutting mat')
mco = m.node('ShaderNodeTexCoord').outputs['Object']
ink = m.image('mat-print.png')[0]
cuts, flux, burn = m.image('mat-marks.png')[:3]
mottle = m.node('ShaderNodeTexNoise', Scale=4., Detail=3.); m.L.new(mco, mottle.inputs['Vector'])
fine = m.node('ShaderNodeTexNoise', Scale=900., Detail=2., Roughness=.5); m.L.new(mco, fine.inputs['Vector'])
used = m.node('ShaderNodeTexNoise', Scale=2.5, Detail=3.); m.L.new(mco, used.inputs['Vector'])
fade = m.math('MULTIPLY', m.ramp(used.outputs['Fac'], .45, .75), .6)
green = m.mix(MAT_GREEN, m.grey(m.math('ADD', .92, m.math('MULTIPLY', mottle.outputs['Fac'], .16))), 1, 'MULTIPLY')
green = m.mix(green, m.scale(green, 1.12), fade)
ink_on = m.math('MULTIPLY', ink, m.math('SUBTRACT', .85, m.math('MULTIPLY', fade, .3)))
colour = m.mix(green, INK, ink_on)
colour = m.mix(colour, CUT_PALE, m.math('MULTIPLY', cuts, .55))
flux_on = m.math('MULTIPLY', flux, 2.2, clamp=True)
colour = m.mix(colour, FLUX, m.math('MULTIPLY', flux_on, FLUX_SHOW))
colour = m.mix(colour, FLUX_RIM, m.math('MULTIPLY', m.math('SUBTRACT', flux, .3), 3., clamp=True))
colour = m.mix(colour, BURN, burn)
mrough = m.math('ADD', m.math('ADD', .84, m.math('MULTIPLY', fine.outputs['Fac'], .06)),
                m.math('ADD', m.math('MULTIPLY', cuts, .08), m.math('MULTIPLY', ink, -.06)))
# Dried rosin is glossy, but not a mirror: its cores about .5, so the amber shows with a glint, not as white paint.
mrough = m.math('SUBTRACT', mrough, m.math('ADD', m.math('MULTIPLY', flux_on, .35), m.math('MULTIPLY', burn, .1)))
mrough = m.math('MAXIMUM', mrough, .2)
mheight = m.math('ADD', m.math('MULTIPLY', fine.outputs['Fac'], .15), m.math('SUBTRACT', m.math('MULTIPLY', flux_on, .2), m.math('ADD', cuts, m.math('MULTIPLY', burn, .5))))
mbump = m.node('ShaderNodeBump', Strength=.4, Distance=.0003); m.L.new(mheight, mbump.inputs['Height'])
m.bsdf = m.node('ShaderNodeBsdfPrincipled'); m.L.new(colour, m.bsdf.inputs['Base Color']); m.L.new(mrough, m.bsdf.inputs['Roughness']); m.L.new(mbump.outputs[0], m.bsdf.inputs['Normal'])
m.rough = mrough
stage('mat material')


# ---------------------------------------------------------------- the bakes
def bake(ob, nodes, name, size, kind, socket, colorspace, out=OUT):
    W, H = size[0] // SHRINK, size[1] // SHRINK
    img = bpy.data.images.new(name, W, H, float_buffer=False); img.colorspace_settings.name = colorspace
    tex = nodes.N.new('ShaderNodeTexImage'); tex.image = img; nodes.N.active = tex; tex.select = True
    nodes.L.new(socket, nodes.out.inputs['Surface'])
    sc.render.bake.use_pass_direct = sc.render.bake.use_pass_indirect = False; sc.render.bake.use_pass_color = True
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type=kind, margin=4)
    path = os.path.join(out, name + '.jpg')
    img.save(filepath=path, quality=90)
    img.scale(W // 2, H // 2); img.save(filepath=path.replace('.jpg', '-lite.jpg'), quality=88)
    bpy.data.images.remove(img); nodes.N.remove(tex)
    print('wrote', name, W, 'x', H, flush=True)
    full = bpy.data.images.load(path); full.colorspace_settings.name = colorspace   # the full map, for the preview
    return full


maps = {}
for ob, nodes, stem, size in ((top, w, 'desk-walnut', DESK_PX), (mat, m, 'mat', MAT_PX)):
    emit = nodes.node('ShaderNodeEmission'); nodes.L.new(nodes.grey(nodes.rough), emit.inputs['Color'])
    maps[stem] = {'color': bake(ob, nodes, stem + '-color', size, 'DIFFUSE', nodes.bsdf.outputs[0], 'sRGB'),
                  'roughness': bake(ob, nodes, stem + '-roughness', size, 'EMIT', emit.outputs[0], 'Non-Color'),
                  'normal': bake(ob, nodes, stem + '-normal', size, 'NORMAL', nodes.bsdf.outputs[0], 'Non-Color')}
    nodes.L.new(nodes.bsdf.outputs[0], nodes.out.inputs['Surface'])
stage('bakes')

# The shelf: the same walnut plain, without the desk's wear, scratches, ring and dents, into the shelf's own
# folder (renders/Desk room/shelf/out). Smaller: the room takes two 0.5 m boards' faces from it.
for mark in (wear, scr, ring, dent):
    for link in list(mark.links):
        to = link.to_socket; w.L.remove(link); to.default_value = 0
emit = w.node('ShaderNodeEmission'); w.L.new(w.grey(w.rough), emit.inputs['Color'])
for name, kind, socket, space in (('color', 'DIFFUSE', w.bsdf.outputs[0], 'sRGB'), ('roughness', 'EMIT', emit.outputs[0], 'Non-Color'), ('normal', 'NORMAL', w.bsdf.outputs[0], 'Non-Color')):
    bake(top, w, 'shelf-walnut-' + name, SHELF_PX, kind, socket, space, SHELF_OUT)
stage('shelf bakes')

# ---------------------------------------------------------------- the preview: the maps as the room uses them
for ob in (top, mat): bpy.data.objects.remove(ob)


def mapped(name, stem, clearcoat=0.):
    mt = bpy.data.materials.new(name); mt.use_nodes = True; nt = mt.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    c = nt.nodes.new('ShaderNodeTexImage'); c.image = maps[stem]['color']; nt.links.new(c.outputs['Color'], b.inputs['Base Color'])
    r = nt.nodes.new('ShaderNodeTexImage'); r.image = maps[stem]['roughness']; nt.links.new(r.outputs['Color'], b.inputs['Roughness'])
    n = nt.nodes.new('ShaderNodeTexImage'); n.image = maps[stem]['normal']
    nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(n.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    b.inputs['Coat Weight'].default_value = clearcoat; b.inputs['Coat Roughness'].default_value = .35
    return mt


def slab(name, size, at, material):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at)
    ob = bpy.context.object; ob.name = name; ob.scale = size; bpy.ops.object.transform_apply(scale=True)
    # Its top's UVs laid flat over the whole top, as the room lays them.
    ob.data.uv_layers.active.data.foreach_set('uv', [c for loop in ob.data.loops for c in (
        (ob.data.vertices[loop.vertex_index].co.x / size[0] + .5), (ob.data.vertices[loop.vertex_index].co.y / size[1] + .5))])
    ob.data.materials.append(material)
    return ob


slab('Desk top', (DESK[0], DESK[1], .04), (0, 0, -.02), mapped('Walnut', 'desk-walnut', .1))
slab('Cutting mat', (MAT[0], MAT[1], .003), (-.04, .03, .0015), mapped('Cutting mat', 'mat'))
world = bpy.data.worlds.new('Room'); sc.world = world; world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (.03, .022, .016, 1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = .6
# The desk lamp, up at the back left and leaning over the mat, and the window's cool light behind.
lamp = bpy.data.lights.new('Desk lamp', 'SPOT'); lamp.energy = 90; lamp.spot_size = math.radians(80); lamp.spot_blend = .6
lamp.color = (1, .82, .6); lamp.shadow_soft_size = .03
lo = bpy.data.objects.new('Desk lamp', lamp); sc.collection.objects.link(lo); lo.location = (-.55, .15, .45)
lo.rotation_euler = (Vector((-.1, -.02, 0)) - lo.location).to_track_quat('-Z', 'Y').to_euler()
win = bpy.data.lights.new('Window', 'AREA'); win.energy = 25; win.size = .8; win.color = (.75, .82, 1)
wo = bpy.data.objects.new('Window', win); sc.collection.objects.link(wo); wo.location = (-.2, .9, .7)
wo.rotation_euler = (Vector((0, 0, 0)) - wo.location).to_track_quat('-Z', 'Y').to_euler()
cam = bpy.data.objects.new('Camera', bpy.data.cameras.new('Camera')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.lens = 40; cam.location = (.45, -.75, .32)
cam.rotation_euler = (Vector((-.12, .05, 0)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = (700, 350, 100) if TEST else (1600, 800, 100)
sc.cycles.samples = 64 if TEST else 512; sc.cycles.use_denoising = True
sc.view_settings.view_transform = 'AgX'
try: bpy.ops.file.pack_all()
except RuntimeError as err: print('pack_all:', err)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'desk-mat.blend'), copy=True, compress=True)
stage('saved desk-mat.blend')
sc.render.filepath = os.path.join(OUT, 'preview.png'); sc.render.image_settings.file_format = 'PNG'
bpy.ops.render.render(write_still=True)
stage('preview')
