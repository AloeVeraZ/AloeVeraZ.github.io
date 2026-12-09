"""Bake the desk's walnut top to texture maps for the room (cad/trainui-room.js).

A glued-up panel of three walnut boards, 1.76 x 0.56 m, its grain along the length: fine growth
rings arching where the cut nears the heart, open pores streaked along the grain, each board its own shade. Baked in Cycles to
base colour, roughness and a tangent-space normal map, 2048 x 640, saved as JPEG in cad/textures/.

    Blender -b --factory-startup -P cad/blender/bake-walnut.py -- <out dir> [--preview <png>]
"""
import bpy, sys, os

args = sys.argv[sys.argv.index('--') + 1:]
OUT = args[0]
PREVIEW = args[args.index('--preview') + 1] if '--preview' in args else None
W, H = 2048, 640
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.samples = 16
prefs = bpy.context.preferences.addons['cycles'].preferences; prefs.compute_device_type = 'METAL'; prefs.get_devices()
for d in prefs.devices: d.use = True
sc.cycles.device = 'GPU'

bpy.ops.mesh.primitive_plane_add(size=1)
top = bpy.context.object; top.scale = (1.76, .56, 1); bpy.ops.object.transform_apply(scale=True)

m = bpy.data.materials.new('walnut'); m.use_nodes = True; top.data.materials.append(m)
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
def math(op, a, b=None, **kw):
    n = node('ShaderNodeMath', operation=op, **kw)
    (L.new(a, n.inputs[0]) if not isinstance(a, (int, float)) else n.inputs[0].__setattr__('default_value', a))
    if b is not None: (L.new(b, n.inputs[1]) if not isinstance(b, (int, float)) else n.inputs[1].__setattr__('default_value', b))
    return n.outputs[0]

co = node('ShaderNodeTexCoord').outputs['Object']
xyz = node('ShaderNodeSeparateXYZ'); L.new(co, xyz.inputs[0])
# Three boards across the depth, each with its own seed and a slightly different shade.
board = math('FLOOR', math('MULTIPLY', math('ADD', xyz.outputs['Y'], .28), 3 / .56))
seed = node('ShaderNodeTexWhiteNoise', noise_dimensions='1D'); L.new(board, seed.inputs['W'])
shift = node('ShaderNodeCombineXYZ')
L.new(math('MULTIPLY', seed.outputs['Value'], 37.), shift.inputs['X']); L.new(math('MULTIPLY', seed.outputs['Value'], 5.), shift.inputs['Z'])
p = node('ShaderNodeVectorMath', operation='ADD'); L.new(co, p.inputs[0]); L.new(shift.outputs[0], p.inputs[1])
# Growth rings: the board is a flat cut a little off the log's heart, the log along the length, so the
# rings come out as long fine lines that swell into arches where the cut runs nearer the heart.
cut = node('ShaderNodeCombineXYZ'); L.new(xyz.outputs['X'], cut.inputs['X'])
L.new(math('ADD', xyz.outputs['Y'], math('MULTIPLY', seed.outputs['Value'], .4)), cut.inputs['Y'])
drift = node('ShaderNodeTexNoise', Scale=.7, Detail=1.); L.new(p.outputs[0], drift.inputs['Vector'])
L.new(math('ADD', math('ADD', .035, math('MULTIPLY', seed.outputs['Value'], .05)), math('MULTIPLY', math('SUBTRACT', drift.outputs['Fac'], .5), .09)), cut.inputs['Z'])
wobble = node('ShaderNodeTexNoise', Scale=1.4, Detail=2.); L.new(co, wobble.inputs['Vector'])
logp = node('ShaderNodeVectorMath', operation='ADD'); L.new(cut.outputs[0], logp.inputs[0])
wob = node('ShaderNodeVectorMath', operation='SCALE'); wob.inputs['Scale'].default_value = .006
L.new(wobble.outputs['Color'], wob.inputs[0]); L.new(wob.outputs[0], logp.inputs[1])
rings = node('ShaderNodeTexWave', wave_type='RINGS', rings_direction='X', wave_profile='SAW', Scale=70., Distortion=1.2, Detail=2.)
L.new(logp.outputs[0], rings.inputs['Vector'])
# Open pores: fine dark streaks drawn out along the grain.
poreMap = node('ShaderNodeMapping'); poreMap.inputs['Scale'].default_value = (6, 260, 6); L.new(p.outputs[0], poreMap.inputs[0])
pores = node('ShaderNodeTexNoise', Scale=6., Detail=2., Roughness=.6); L.new(poreMap.outputs[0], pores.inputs['Vector'])
poreMask = node('ShaderNodeMapRange'); L.new(pores.outputs['Fac'], poreMask.inputs['Value'])
poreMask.inputs['From Min'].default_value = .56; poreMask.inputs['From Max'].default_value = .68
# Soft figure: broad light and dark patches.
figure = node('ShaderNodeTexNoise', Scale=2.2, Detail=3.); L.new(p.outputs[0], figure.inputs['Vector'])

ramp = node('ShaderNodeValToRGB'); L.new(rings.outputs['Fac'], ramp.inputs['Fac'])
e = ramp.color_ramp.elements
e[0].position, e[0].color = .0, (.052, .028, .016, 1)
e[1].position, e[1].color = 1., (.016, .008, .005, 1)
mid = e.new(.78); mid.color = (.068, .036, .02, 1)
tone = node('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); tone.inputs['Factor'].default_value = 1.
L.new(ramp.outputs['Color'], tone.inputs['A'])
board_tint = math('ADD', math('MULTIPLY', seed.outputs['Value'], .22), math('ADD', .86, math('MULTIPLY', figure.outputs['Fac'], .25)))
tint = node('ShaderNodeCombineColor'); [L.new(board_tint, tint.inputs[i]) for i in range(3)]
L.new(tint.outputs[0], tone.inputs['B'])
dark = node('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); L.new(poreMask.outputs[0], dark.inputs['Factor'])
L.new(tone.outputs[2], dark.inputs['A']); dark.inputs['B'].default_value = (.35, .3, .28, 1)
colour = dark.outputs[2]
rough = math('ADD', .34, math('MULTIPLY', poreMask.outputs[0], .3))
bump = node('ShaderNodeBump', Strength=.35, Distance=.0004)
L.new(math('SUBTRACT', math('MULTIPLY', rings.outputs['Fac'], .25), poreMask.outputs[0]), bump.inputs['Height'])

bsdf = node('ShaderNodeBsdfPrincipled'); L.new(colour, bsdf.inputs['Base Color']); L.new(rough, bsdf.inputs['Roughness']); L.new(bump.outputs[0], bsdf.inputs['Normal'])
emit = node('ShaderNodeEmission'); rgb = node('ShaderNodeCombineColor'); [L.new(rough, rgb.inputs[i]) for i in range(3)]

def bake(name, kind, socket=None, colorspace='sRGB'):
    img = bpy.data.images.new(name, W, H, float_buffer=False); img.colorspace_settings.name = colorspace
    tex = N.new('ShaderNodeTexImage'); tex.image = img; N.active = tex; tex.select = True
    L.new(socket or bsdf.outputs[0], out.inputs['Surface'])
    if kind == 'DIFFUSE':
        sc.render.bake.use_pass_direct = sc.render.bake.use_pass_indirect = False; sc.render.bake.use_pass_color = True
    bpy.ops.object.bake(type=kind, margin=4)
    img.filepath_raw = os.path.join(OUT, name + '.jpg'); img.file_format = 'JPEG'
    sc.render.image_settings.quality = 90; img.save()
    N.remove(tex); return img

top.select_set(True); bpy.context.view_layer.objects.active = top
bake('desk-walnut-color', 'DIFFUSE')
L.new(rgb.outputs[0], emit.inputs['Color'])
bake('desk-walnut-roughness', 'EMIT', emit.outputs[0], 'Non-Color')
bake('desk-walnut-normal', 'NORMAL', None, 'Non-Color')
L.new(bsdf.outputs[0], out.inputs['Surface'])
print('BAKED', [f for f in os.listdir(OUT) if f.startswith('desk-walnut')])

if PREVIEW:
    sc.cycles.samples = 64; sc.view_settings.view_transform = 'AgX'
    sc.render.resolution_x, sc.render.resolution_y = 1400, 700
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs['Strength'].default_value = .4
    bpy.ops.object.light_add(type='AREA', location=(-.3, -.6, .9)); l = bpy.context.object; l.data.energy = 60; l.data.size = .8
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.lens = 35; cam.location = (.2, -1.1, .55)
    import mathutils
    cam.rotation_euler = (mathutils.Vector((0, 0, 0)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = PREVIEW; bpy.ops.render.render(write_still=True)
