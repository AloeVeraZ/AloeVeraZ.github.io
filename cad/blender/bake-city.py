# The city through the room's window, baked: nyc-window.py's Manhattan rendered in Cycles from inside
# the room as a panorama of every direction the window can show from where the room's cameras stand,
# for nyc-window.js to look up by direction in place of drawing the city live. The sky is left out
# (alpha), so the live sky (sun, moon, stars, weather) stays behind the buildings.
#
# Needs only nyc-window.py beside it (it builds the city). GPU: Metal on a Mac, OptiX (else CUDA) elsewhere.
#   blender -b --factory-startup -P bake-city.py -- [--test] [--only night|day] [--samples N] [--out DIR]
# Writes into DIR (default: out/ beside this script) city-night.jpg, city-day.jpg and city-mask.jpg (the
# buildings' coverage), their -lite twins (LITE_W wide), and the raw RGBA renders city-plate-night.png and
# city-plate-day.png. Copy the jpgs to cad/textures/.
# --test renders small and quick instead: a green marker at AZ_TEST, its found place printed as a MARKER
# line (it must match), and previews test-night.png and test-day.png.
#
# The plate: AZ (degrees, + to the east of north, as nyc-window.js's atan(d.x, -d.z)) across its width,
# ALT (degrees above the horizon) up its height, equirectangular, seen from EYE. Keep these in step
# with CITY in nyc-window.js (changed there only when the new plates are copied in).
import bpy, math, os, sys
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
opt = lambda name, default: argv[argv.index(name) + 1] if name in argv else default
# OUT_DIR and BAKE_SAMPLES: nyc-window.py, run below in these same globals, has an OUT and a SAMPLES of its own.
TEST, ONLY, BAKE_SAMPLES = '--test' in argv, opt('--only', None), int(opt('--samples', 256))
OUT_DIR = os.path.abspath(opt('--out', os.path.join(HERE, 'out'))); os.makedirs(OUT_DIR, exist_ok=True)

# Build the scene as nyc-window.py does, without its renders (it still saves nyc-window.blend beside it).
sys.argv = [sys.argv[0], '--', '--no-render']
exec(compile(open(os.path.join(HERE, 'nyc-window.py')).read(), 'nyc-window.py', 'exec'))
scene = bpy.context.scene
prefs = bpy.context.preferences.addons['cycles'].preferences
if not any(d.use for d in prefs.devices) and sys.platform != 'darwin':   # no OptiX: try CUDA
    prefs.compute_device_type = 'CUDA'; prefs.get_devices()
    for d in prefs.devices: d.use = d.type == 'CUDA'
print('DEVICES', prefs.compute_device_type, [d.name for d in prefs.devices if d.use])
# Set after nyc-window.py, whose own ALT (the floor's height) it would otherwise overwrite.
# Every way a view in the room can see out: as far round as a view from the desk's left end, as far down as
# one close in at the glass looking down (the opening's depth limits the rest). About 34 px a degree.
AZ, ALT, SIZE = (-68., 64.), (-50., 34.), (4486, 2856)
LITE_W = 1566   # a phone's plates: it sees the window small, so all three stay near 24 MB
# The room's (three.js) eye, between the first view and TrainUI's close views, turned Blender: (x, -z, y),
# and raised to nyc-window.py's window, which stands .459 m higher than the room's.
EYE_ROOM = (0., .88, 1.1)
EYE = Vector((EYE_ROOM[0], -EYE_ROOM[2], EYE_ROOM[1] + .459))
AZ_TEST = (-50., 28.)

# Only the city: the room, its window, curtains and lamps are the site's own, in front of the plate.
for ob in scene.objects:
    if ob.type == 'LIGHT': ob.hide_render = True
    elif ob.type in ('MESH', 'CURVE'):
        far = max(abs(c) for corner in ob.bound_box for c in (ob.matrix_world @ Vector(corner)))
        ob.hide_render = far < 20

cam = bpy.data.cameras.new('plate'); cam.type = 'PANO'; cam.clip_start = 1; cam.clip_end = 25000
cam.panorama_type = 'EQUIRECTANGULAR'
cam.longitude_min, cam.longitude_max = math.radians(AZ[0]), math.radians(AZ[1])
cam.latitude_min, cam.latitude_max = math.radians(ALT[0]), math.radians(ALT[1])
ob = bpy.data.objects.new('plate', cam); scene.collection.objects.link(ob)
ob.location = EYE; ob.rotation_euler = (math.pi / 2, 0, 0)   # looking north, level
scene.camera = ob
scene.render.film_transparent = True
scene.render.resolution_x, scene.render.resolution_y = (SIZE[0] // 10, SIZE[1] // 10) if TEST else SIZE
scene.render.resolution_percentage = 100
scene.cycles.samples = 16 if TEST else BAKE_SAMPLES
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.color_depth = '8'

if TEST:
    a, e = math.radians(AZ_TEST[0]), math.radians(AZ_TEST[1])
    mark = bpy.data.materials.new('marker'); mark.use_nodes = True
    em = mark.node_tree.nodes.new('ShaderNodeEmission'); em.inputs['Color'].default_value = (0, 1, 0, 1); em.inputs['Strength'].default_value = 1.5
    mark.node_tree.links.new(em.outputs[0], mark.node_tree.nodes['Material Output'].inputs[0])
    sphere('marker', EYE + 600 * Vector((math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e))), 8, mark)


def daylight():
    """Day: a pale sky and the sun from the south-south-west behind the window, no lights on."""
    world = scene.world; g = Nodes(world.node_tree)
    d = g.v('NORMALIZE', g.node('ShaderNodeTexCoord').outputs['Generated'])
    ramp = g.node('ShaderNodeValToRGB', [g.xyz(d)[2]])
    els = ramp.color_ramp.elements
    els[0].position, els[0].color = 0, (.62, .66, .72, 1)
    els[1].position, els[1].color = .6, (.22, .34, .6, 1)
    g.done(g.node('ShaderNodeBackground', {'Color': ramp.outputs['Color'], 'Strength': 1.2}))
    sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 3.2; sun.angle = math.radians(1.5); sun.color = (1, .96, .9)
    s = bpy.data.objects.new('sun', sun); scene.collection.objects.link(s)
    way = Vector((math.cos(math.radians(38)) * math.sin(math.radians(25)), math.cos(math.radians(38)) * math.cos(math.radians(25)), -math.sin(math.radians(38))))
    s.rotation_euler = way.to_track_quat('-Z', 'Y').to_euler()
    for mat in bpy.data.materials:
        if not mat.node_tree: continue
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        for n in list(nodes):
            if n.bl_idname == 'ShaderNodeBsdfPrincipled':
                n.inputs['Emission Strength'].default_value = 0
                for l in list(links):
                    if l.to_socket == n.inputs['Emission Strength']: links.remove(l)
                # The night's walls are dark: by day they are stone and brick in the sun.
                k = {'city': 3.2, 'streets': 5., 'park': 9., 'water tank': 3.}.get(mat.name)
                base = n.inputs['Base Color']
                if k and base.is_linked:
                    src = base.links[0].from_socket
                    sc = nodes.new('ShaderNodeVectorMath'); sc.operation = 'SCALE'; sc.inputs['Scale'].default_value = k
                    links.new(src, sc.inputs[0]); links.new(sc.outputs['Vector'], base)
                elif k: base.default_value = tuple(min(1, c * k) for c in base.default_value[:3]) + (1,)
            elif n.bl_idname == 'ShaderNodeEmission':
                c = tuple(n.inputs['Color'].default_value)[:3]
                if max(abs(x - y) for x, y in zip(c, (.5, .36, .27))) < 1e-3:   # the haze, now the day's air
                    n.inputs['Color'].default_value = (.6, .65, .74, 1); n.inputs['Strength'].default_value = 1.05
                else: n.inputs['Strength'].default_value = 0
    scene.view_settings.exposure = 0
    if hasattr(scene.view_settings, 'use_white_balance'): scene.view_settings.use_white_balance = False


def render(path):
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path); w, h = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4); bpy.data.images.remove(img)
    return px


def bleed(rgb, alpha, steps=24):
    """Building colour spread into the sky round them, so filtering and JPEG leave no dark rim on the live sky."""
    rgb, have = rgb * (alpha[..., None] > .5), (alpha > .5).astype(np.float32)
    for _ in range(steps):
        s, n = np.zeros_like(rgb), np.zeros_like(have)
        for ax, by in ((0, 1), (0, -1), (1, 1), (1, -1)):
            s += np.roll(rgb * have[..., None], by, ax); n += np.roll(have, by, ax)
        fill = (have == 0) & (n > 0)
        rgb[fill] = s[fill] / n[fill][:, None]; have[fill] = 1
    rgb[have == 0] = rgb[have > 0].mean(0)
    return rgb


def write(name, px):
    """A plate as JPEG and its -lite twin, LITE_W wide (the values as they are: sRGB bytes, no view transform)."""
    h, w = px.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=False)
    img.pixels.foreach_set(np.concatenate([px[..., :3], np.ones((h, w, 1), np.float32)], 2).ravel())
    img.file_format = 'JPEG'
    out = os.path.join(OUT_DIR, name + '.jpg')
    img.save(filepath=out, quality=84)
    img.scale(LITE_W, round(h * LITE_W / w)); img.save(filepath=out.replace('.jpg', '-lite.jpg'), quality=82)
    bpy.data.images.remove(img)
    print('wrote', out)


def save_blend(name):
    """The scene as it stands, its images packed in, for the time-lapse (timelapse-scene.py)."""
    try: bpy.ops.file.pack_all()
    except RuntimeError as e: print('pack_all:', e)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT_DIR, name + '.blend'), copy=True, compress=True)
    print('wrote', name + '.blend', flush=True)

save_blend('city')
if TEST:
    px = render(os.path.join(OUT_DIR, 'test-marker.png'))
    green = np.argwhere((px[..., 1] > px[..., 0] + .25) & (px[..., 1] > px[..., 2] + .25) & (px[..., 3] > .5))
    h, w = px.shape[:2]
    if len(green):
        r, c = green.mean(0)
        # Blender's rows run bottom-up.
        print(f'MARKER at az {AZ[0] + (c + .5) / w * (AZ[1] - AZ[0]):.1f}, alt {ALT[0] + (r + .5) / h * (ALT[1] - ALT[0]):.1f} (placed at {AZ_TEST})')
    else: print('MARKER not found')
    bpy.data.objects['marker'].hide_render = True
    scene.render.resolution_x, scene.render.resolution_y = SIZE[0] // 4, SIZE[1] // 4
    scene.cycles.samples = 64
    render(os.path.join(OUT_DIR, 'test-night.png'))
    daylight()
    render(os.path.join(OUT_DIR, 'test-day.png'))
else:
    night = None
    if ONLY in (None, 'night'):
        night = render(os.path.join(OUT_DIR, 'city-plate-night.png'))
        write('city-night', bleed(night[..., :3], night[..., 3]))
        write('city-mask', np.repeat(night[..., 3:4], 3, 2))
    if ONLY in (None, 'day'):
        daylight()
        day = render(os.path.join(OUT_DIR, 'city-plate-day.png'))
        write('city-day', bleed(day[..., :3], day[..., 3]))
