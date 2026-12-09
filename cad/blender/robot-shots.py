# Product shots of the robots as the site finishes them (cad/finish.js), rendered in Cycles on the GPU:
# each robot on a warm oiled-oak floor, a large soft key from the front left, a fill and a rim, the
# aluminium bead-blasted, the prints in matte PLA with their layer lines and a satin sheen, the acrylic
# clear, the rubber matte.
#
# The robots come from the room itself, dumped as it draws them (every bought part, ratchet plate,
# belt and label in its place): dump-room.js's format, one <id>.json/<id>.bin pair a robot, its
# instanced parts expanded, all in one folder. Then, one robot a run:
#   /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P cad/blender/robot-shots.py -- \
#       --dumps <that folder> --robot omnibot [--samples 256] [--size 1920x1280]
# It writes cad/blender/renders/round2/<robot>-hero.png and <robot>-back.png.
import bpy, json, math, os, sys
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
arg = lambda k, d: argv[argv.index(k) + 1] if k in argv else d
DUMPS = arg('--dumps', None)
ROBOT = arg('--robot', 'omnibot')
SAMPLES = int(arg('--samples', 256))
W, H = map(int, arg('--size', '1920x1280').split('x'))
OUT = os.path.join(HERE, 'renders/round2')
os.makedirs(OUT, exist_ok=True)
# Each robot's two views: azimuth round it and elevation, in degrees (the second the other side, lower).
ANGLES = {'hero': (38, 24), 'back': (218, 16)}

def node(nt, kind, **props):
    n = nt.nodes.new(kind)
    for k, v in props.items():
        key = k.replace('_', ' ')
        if key in n.inputs: n.inputs[key].default_value = v
        else: setattr(n, k, v)
    return n

def principled(name, colour, metal, rough, **extra):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*colour[:3], 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    for k, v in extra.items(): b.inputs[k.replace('_', ' ')].default_value = v
    m.diffuse_color = (*colour[:3], 1)
    return m, nt, b

def blasted(nt, b, lo=.3, hi=.44):
    # Bead blast: a fine pebble in the bump, a mottle a few millimetres across in the sheen.
    tc = node(nt, 'ShaderNodeTexCoord')
    fine = node(nt, 'ShaderNodeTexNoise', Scale=9000., Detail=2.)
    coarse = node(nt, 'ShaderNodeTexNoise', Scale=220.)
    bump = node(nt, 'ShaderNodeBump', Strength=.15, Distance=.00004)
    rng = node(nt, 'ShaderNodeMapRange'); rng.inputs['To Min'].default_value = lo; rng.inputs['To Max'].default_value = hi
    for n in (fine, coarse): nt.links.new(tc.outputs['Object'], n.inputs['Vector'])
    nt.links.new(fine.outputs['Fac'], bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    nt.links.new(coarse.outputs['Fac'], rng.inputs['Value']); nt.links.new(rng.outputs['Result'], b.inputs['Roughness'])

def brushed(nt, b):
    # Mill-finish sheet: long streaks one way.
    tc = node(nt, 'ShaderNodeTexCoord'); mp = node(nt, 'ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (4000, 40, 40)
    noise = node(nt, 'ShaderNodeTexNoise', Scale=1., Detail=4.)
    rng = node(nt, 'ShaderNodeMapRange'); rng.inputs['To Min'].default_value = .22; rng.inputs['To Max'].default_value = .36
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'], noise.inputs['Vector'])
    nt.links.new(noise.outputs['Fac'], rng.inputs['Value']); nt.links.new(rng.outputs['Result'], b.inputs['Roughness'])

def layer_lines(nt, b, pitch=.0002):
    # 0.2 mm layers up the print (world z, as it stood on the bed), faint in the bump.
    tc = node(nt, 'ShaderNodeTexCoord'); sep = node(nt, 'ShaderNodeSeparateXYZ')
    mul = node(nt, 'ShaderNodeMath', operation='MULTIPLY'); mul.inputs[1].default_value = 2 * math.pi / pitch
    sin = node(nt, 'ShaderNodeMath', operation='SINE')
    bump = node(nt, 'ShaderNodeBump', Strength=.22, Distance=.00003)
    nt.links.new(tc.outputs['Object'], sep.inputs['Vector']); nt.links.new(sep.outputs['Z'], mul.inputs[0])
    nt.links.new(mul.outputs[0], sin.inputs[0]); nt.links.new(sin.outputs[0], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])

def site_material(m, images):
    """A Cycles material for one of the site's, by its finish (cad/finish.js), else by its own numbers."""
    f = m.get('finish')
    c = tuple(max(0., x) for x in (m.get('color') or (.8, .8, .8))[:3])   # three's colours are linear already
    name = f"{f or m['type']} {m['id']}"
    if m.get('map') is not None:   # labels and screens: the picture itself
        mat, nt, b = principled(name, (1, 1, 1), 0, m.get('roughness') or .5)
        t = node(nt, 'ShaderNodeTexImage', image=images[m['map']])
        nt.links.new(t.outputs['Color'], b.inputs['Base Color']); nt.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
        if (m.get('emissiveIntensity') or 0) > 0 and max(m.get('emissive') or [0]) > 0:
            nt.links.new(t.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1.5
        return mat
    if (m.get('emissiveIntensity') or 0) > .3 and max(m.get('emissive') or [0]) > .2:
        return principled(name, c, 0, .2, Emission_Color=(*m['emissive'][:3], 1), Emission_Strength=2.5 * m['emissiveIntensity'])[0]
    if f in ('acrylic', 'clear') or (m.get('transparent') and (m.get('opacity') or 1) < .9):
        return principled(name, tuple(.35 + .65 * x for x in c), 0, .03, Transmission_Weight=1., IOR=1.49, Coat_Weight=.4)[0]
    if f == 'aluminium':
        mat, nt, b = principled(name, (.74, .76, .8), 1, .36); blasted(nt, b); return mat
    if f == 'sheet':
        mat, nt, b = principled(name, (.68, .7, .73), 1, .3, Anisotropic=.6); brushed(nt, b); return mat
    if f == 'steel':
        mat, nt, b = principled(name, (.6, .61, .63), 1, .24); blasted(nt, b, .2, .3); return mat
    if f in ('blackOxide', 'blackAnodized'):
        return principled(name, (.022, .022, .025), .85, .42)[0]
    if f == 'anodized':
        mat, nt, b = principled(name, c, .7, .34); blasted(nt, b, .3, .4); return mat
    if f == 'satinBlack':
        return principled(name, (.018, .018, .02), .2, .4, Coat_Weight=.25, Coat_Roughness=.3)[0]
    if f == 'servo':
        return principled(name, (.012, .012, .013), 0, .38)[0]
    if f in ('rubber', 'tpu'):
        return principled(name, c, 0, .82 if f == 'rubber' else .7)[0]
    if f == 'printed':
        # Matte PLA with a soft satin sheen and its layer lines.
        mat, nt, b = principled(name, c, 0, max(.5, m.get('roughness') or .55), Sheen_Weight=.25, Sheen_Roughness=.4, Coat_Weight=.08, Coat_Roughness=.45)
        layer_lines(nt, b); return mat
    if f == 'plastic':
        return principled(name, c, 0, m.get('roughness') or .45, Coat_Weight=.05)[0]
    # Anything else (motor cans, boards, bought parts the site builds): its own numbers.
    metal, rough = m.get('metalness') or 0, m.get('roughness') if m.get('roughness') is not None else .5
    mat, nt, b = principled(name, c, metal, rough)
    if metal > .5: blasted(nt, b, max(.05, rough - .06), rough + .06)
    return mat

def import_robot(name):
    head = json.load(open(os.path.join(DUMPS, name + '.json')))
    blob = np.memmap(os.path.join(DUMPS, name + '.bin'), dtype=np.uint8, mode='r')
    arr = lambda ref, dt: None if ref is None else np.frombuffer(blob, dtype=dt, count=ref[1], offset=ref[0])
    images = []
    for i, t in enumerate(head['texs']):
        path = os.path.join(DUMPS, f'{name}-tex{i}.png')
        if not os.path.exists(path): open(path, 'wb').write(blob[t['png'][0]:t['png'][0] + t['png'][1]].tobytes())
        images.append(bpy.data.images.load(path, check_existing=True))
    mats = [site_material(m, images) for m in head['mats']]
    obs = []
    for i, mesh in enumerate(head['meshes']):
        # three is y up, Blender z up.
        P = arr(mesh['P'], np.float32).reshape(-1, 3)[:, [0, 2, 1]] * (1, -1, 1)
        idx = arr(mesh['idx'], np.uint32)
        tris, slots = [], []
        for s, gr in enumerate(mesh['groups']):
            t = idx[gr['start']:gr['start'] + gr['count']]; t = t[:len(t) // 3 * 3].reshape(-1, 3)
            tris.append(t); slots.append(np.full(len(t), s, np.int32))
        tris = np.concatenate(tris) if tris else np.zeros((0, 3), np.uint32)
        if not len(tris): continue
        me = bpy.data.meshes.new(mesh.get('name') or f'{name} {i}')
        me.vertices.add(len(P)); me.vertices.foreach_set('co', P.astype(np.float32).ravel())
        me.loops.add(tris.size); me.loops.foreach_set('vertex_index', tris.astype(np.int32).ravel())
        me.polygons.add(len(tris)); me.polygons.foreach_set('loop_start', np.arange(0, tris.size, 3, dtype=np.int32))
        me.polygons.foreach_set('material_index', np.concatenate(slots))
        me.update(); me.validate(clean_customdata=False)
        if mesh.get('uv') is not None:
            uv = arr(mesh['uv'], np.float32).reshape(-1, 2)
            if len(uv) == len(P): me.uv_layers.new(name='UVMap').data.foreach_set('uv', uv[tris.ravel()].ravel())
        if mesh.get('N') is not None:
            N = arr(mesh['N'], np.float32).reshape(-1, 3)[:, [0, 2, 1]] * (1, -1, 1)
            try: me.normals_split_custom_set_from_vertices(N.tolist())
            except Exception: me.shade_smooth()
        for gr in mesh['groups']: me.materials.append(mats[gr['mat']])
        ob = bpy.data.objects.new(me.name, me); bpy.context.scene.collection.objects.link(ob); obs.append(ob)
    return obs

def floor_material():
    # Oiled oak, planks 1.2 m by 14 cm: grain from stretched noise and rings, each plank its own shade.
    m = bpy.data.materials.new('Oak floor'); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    tc = node(nt, 'ShaderNodeTexCoord')
    brick = node(nt, 'ShaderNodeTexBrick', Scale=1., Mortar_Size=.0008, Bias=0., Brick_Width=1.2, Row_Height=.14, offset=.37)
    brick.inputs['Color1'].default_value = (1, 1, 1, 1); brick.inputs['Color2'].default_value = (.55, .55, .55, 1)
    brick.inputs['Mortar'].default_value = (0, 0, 0, 1)
    mp = node(nt, 'ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1.5, 40, 1)
    grain = node(nt, 'ShaderNodeTexNoise', Scale=6., Detail=8., Distortion=1.5)
    wave = node(nt, 'ShaderNodeTexWave', Scale=3., Distortion=6., Detail=3., wave_type='RINGS')
    mix = node(nt, 'ShaderNodeMix', data_type='FLOAT'); mix.inputs['Factor'].default_value = .45
    ramp = node(nt, 'ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (.06, .026, .01, 1); ramp.color_ramp.elements[1].color = (.24, .115, .045, 1)
    shade = node(nt, 'ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); shade.inputs['Factor'].default_value = .55
    nt.links.new(tc.outputs['Object'], brick.inputs['Vector']); nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    nt.links.new(mp.outputs['Vector'], grain.inputs['Vector']); nt.links.new(mp.outputs['Vector'], wave.inputs['Vector'])
    nt.links.new(grain.outputs['Fac'], mix.inputs['A']); nt.links.new(wave.outputs['Fac'], mix.inputs['B'])
    nt.links.new(mix.outputs['Result'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], shade.inputs['A']); nt.links.new(brick.outputs['Color'], shade.inputs['B'])
    nt.links.new(shade.outputs['Result'], b.inputs['Base Color'])
    # The seams between planks a hair down, the oil a soft sheen.
    bump = node(nt, 'ShaderNodeBump', Strength=.4, Distance=.0005)
    nt.links.new(brick.outputs['Fac'], bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    b.inputs['Roughness'].default_value = .5; b.inputs['Coat Weight'].default_value = .45; b.inputs['Coat Roughness'].default_value = .25
    return m

def blackbody(k):
    # A blackbody's colour, normalised (Tanner Helland's fit), linear.
    t = k / 100
    r = 255 if t <= 66 else 329.7 * (t - 60) ** -.1332
    g = 99.47 * math.log(t) - 161.12 if t <= 66 else 288.12 * (t - 60) ** -.0755
    bl = 255 if t >= 66 else (0 if t <= 19 else 138.52 * math.log(t - 10) - 305.04)
    return tuple((min(255, max(0, x)) / 255) ** 2.2 for x in (r, g, bl))

def area(name, at, look, size, watts, kelvin):
    li = bpy.data.lights.new(name, 'AREA'); li.shape = 'RECTANGLE'; li.size, li.size_y = size
    li.energy = watts; li.color = blackbody(kelvin)
    ob = bpy.data.objects.new(name, li); bpy.context.scene.collection.objects.link(ob)
    ob.location = at; ob.rotation_euler = (Vector(look) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()

def setup(span):
    sc = bpy.context.scene
    floor = bpy.data.meshes.new('floor'); S = 40 * span
    floor.from_pydata([(-S, -S, 0), (S, -S, 0), (S, S, 0), (-S, S, 0)], [], [(0, 1, 2, 3)])
    fo = bpy.data.objects.new('floor', floor); sc.collection.objects.link(fo); floor.materials.append(floor_material())
    # A warm dim room round it: the world a deep amber, so the floor runs off into soft dark.
    w = bpy.data.worlds.new('room'); sc.world = w; w.use_nodes = True
    bg = w.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (.035, .022, .014, 1)
    d = 3 * span
    area('key', (-1.4 * d, -1.2 * d, 1.5 * d), (0, 0, .2 * span), (1.6 * span, 1.2 * span), 520 * span ** 2, 4300)
    area('fill', (1.6 * d, -.6 * d, .8 * d), (0, 0, .2 * span), (2 * span, 2 * span), 120 * span ** 2, 5200)
    area('rim', (.4 * d, 1.6 * d, 1.3 * d), (0, 0, .3 * span), (1.2 * span, .5 * span), 520 * span ** 2, 3600)
    area('top', (0, 0, 2.2 * d), (0, 0, 0), (1.5 * span, 1.5 * span), 90 * span ** 2, 5000)
    sc.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'METAL'; prefs.get_devices()
    for dev in prefs.devices: dev.use = dev.type == 'METAL'
    sc.cycles.device = 'GPU'; sc.cycles.samples = SAMPLES; sc.cycles.adaptive_threshold = .008
    sc.cycles.use_denoising = True; sc.cycles.max_bounces = 10; sc.cycles.transmission_bounces = 10
    sc.render.resolution_x, sc.render.resolution_y = W, H
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
    sc.render.image_settings.file_format = 'PNG'

def shoot(robot, obs):
    sc = bpy.context.scene
    lo, hi = np.full(3, 1e9), np.full(3, -1e9)
    for ob in obs:
        a = np.empty(len(ob.data.vertices) * 3, np.float32); ob.data.vertices.foreach_get('co', a); a = a.reshape(-1, 3)
        lo, hi = np.minimum(lo, a.min(0)), np.maximum(hi, a.max(0))
    lo, hi = Vector(lo), Vector(hi)
    shift = Vector((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z))
    for ob in obs: ob.location += shift
    size = hi - lo; span = max(size)
    setup(span)
    centre = Vector((0, 0, size.z * .42))
    cam = bpy.data.cameras.new('cam'); cam.lens = 70; cam.clip_start = span / 200; cam.clip_end = span * 200
    co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co); sc.camera = co
    radius = size.length / 2
    fov = 2 * math.atan(36 / 2 / cam.lens) * H / W   # the sensor fits the width; the height is what limits
    for view, (az, el) in ANGLES.items():
        a, e = math.radians(az), math.radians(el)
        dist = radius / math.sin(fov / 2) * .78
        co.location = centre + Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * dist
        co.rotation_euler = (centre - co.location).to_track_quat('-Z', 'Y').to_euler()
        cam.dof.use_dof = True; cam.dof.focus_distance = dist; cam.dof.aperture_fstop = 11
        sc.render.filepath = os.path.join(OUT, f'{robot}-{view}.png')
        bpy.ops.render.render(write_still=True)
        print('wrote', sc.render.filepath, flush=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
shoot(ROBOT, import_robot(ROBOT))
