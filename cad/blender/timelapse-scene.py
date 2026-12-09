# A time-lapse of any render job's scene being built and rendered in Blender, as a person would work it:
# the scene's parts fly in from an exploded view in Blender's solid view, the materials go on one kind at a
# time in material preview, the scene's own world and lights come up, the view orbits round to the job's
# camera, Cycles renders with the noise clearing, and the final frame is rendered and held. A drawn cursor
# moves the whole time. Each stage is drawn as Blender's viewport would draw it (Workbench, EEVEE, Cycles),
# so it runs headless. (cad/blender/timelapse.py is the same idea, written for the swerve pod alone.)
#
# Every job saves its finished scene as a .blend (its images packed) next to its outputs; this opens it:
#   blender -b --factory-startup -P timelapse-scene.py -- --blend <job.blend> --out <time-lapse/name.mp4>
#           [--samples N] [--test] [--encode-only]
# Frames go to <out without .mp4>-frames/ and are kept, so `--encode-only` can join them again without
# drawing anything. --test: a quarter-size, short run (build, one material, a few Cycles passes) to check
# it works. Paths may be relative to the folder it is run from; nothing here is tied to one machine.
import bpy, math, os, random, sys
import numpy as np
from mathutils import Vector, Quaternion, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
opt = lambda name, default=None: argv[argv.index(name) + 1] if name in argv else default
BLEND, MP4 = os.path.abspath(opt('--blend', '')), os.path.abspath(opt('--out'))
TEST, ENCODE_ONLY = '--test' in argv, '--encode-only' in argv
FRAMES = os.path.splitext(MP4)[0] + '-frames'
W, H = (480, 270) if TEST else (1920, 1080)
FPS = 30
rng = random.Random(17)
stage = lambda name: print('STAGE', name, 'ok', flush=True)


def gpu(scene):
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in (('METAL',) if sys.platform == 'darwin' else ('OPTIX', 'CUDA')):
        try: prefs.compute_device_type = kind
        except TypeError: continue
        prefs.get_devices()
        for d in prefs.devices: d.use = d.type == kind
        if any(d.use for d in prefs.devices): break
    scene.cycles.device = 'GPU'
    return prefs.compute_device_type, [d.name for d in prefs.devices if d.use]


def encode():
    """The frames joined into an H.264 mp4 by Blender's own sequencer (no ffmpeg needed on the machine)."""
    files = sorted(f for f in os.listdir(FRAMES) if f.endswith('.jpg'))
    enc = bpy.data.scenes.new('encode')
    se = enc.sequence_editor_create()
    strips = getattr(se, 'strips', None)
    if strips is None: strips = se.sequences
    strip = strips.new_image(name='frames', filepath=os.path.join(FRAMES, files[0]), channel=1, frame_start=1)
    for f in files[1:]: strip.elements.append(f)
    enc.frame_start, enc.frame_end = 1, len(files)
    enc.render.fps = FPS
    enc.render.resolution_x, enc.render.resolution_y, enc.render.resolution_percentage = W, H, 100
    enc.view_settings.view_transform = 'Standard'   # the frames are already as they should look
    s = enc.render.image_settings
    try: s.media_type = 'VIDEO'
    except (AttributeError, TypeError): pass
    s.file_format = 'FFMPEG'
    enc.render.ffmpeg.format, enc.render.ffmpeg.codec = 'MPEG4', 'H264'
    enc.render.ffmpeg.constant_rate_factor = 'HIGH'
    os.makedirs(os.path.dirname(MP4), exist_ok=True)
    enc.render.filepath = MP4
    bpy.ops.render.render(animation=True, scene=enc.name)
    # Blender may add the frame range to the name: put it where it was asked for.
    if not os.path.exists(MP4):
        base = os.path.basename(os.path.splitext(MP4)[0])
        made = [f for f in os.listdir(os.path.dirname(MP4)) if f.startswith(base) and f.endswith('.mp4')]
        if made: os.replace(os.path.join(os.path.dirname(MP4), made[0]), MP4)
    print('wrote', MP4, len(files), 'frames', flush=True)


if ENCODE_ONLY:
    encode(); sys.exit(0)

os.makedirs(FRAMES, exist_ok=True)
for f in os.listdir(FRAMES):
    if f.endswith('.jpg') or f == '_view.png': os.remove(os.path.join(FRAMES, f))

bpy.ops.wm.open_mainfile(filepath=BLEND)
scene = bpy.context.scene
print('DEVICES', *gpu(scene), flush=True)
SAMPLES = int(opt('--samples', 0)) or (16 if TEST else min(max(scene.cycles.samples, 64), 256))

# ---- What the job left: its camera, lights, world, materials ---------------------------------------
job_cam = scene.camera
parts = [o for o in scene.objects if o.type == 'MESH' and not o.hide_render and o.visible_get()]
lights = [o for o in scene.objects if o.type == 'LIGHT' and not o.hide_render]
job_world = scene.world
slots = {o: [s.material for s in o.material_slots] for o in parts}
for o in parts:   # freed of their parents where they stand, so each can be moved on its own
    w = o.matrix_world.copy(); o.parent = None; o.matrix_world = w
for m in {m for ms in slots.values() for m in ms if m}:   # the solid view's colours: each material's base colour
    if m.use_nodes:
        b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if b and not b.inputs['Base Color'].is_linked: m.diffuse_color = b.inputs['Base Color'].default_value
clay = bpy.data.materials.new('Clay'); clay.diffuse_color = (.6, .6, .62, 1)
for o in lights: o.hide_render = True
def centre_of(o): return sum((o.matrix_world @ Vector(c) for c in o.bound_box), Vector()) / 8
centres = {o: centre_of(o) for o in parts}
def extent(o):
    cs = [o.matrix_world @ Vector(c) for c in o.bound_box]
    return sorted(max(c[k] for c in cs) - min(c[k] for c in cs) for k in range(3))
# A floor or backdrop (flat, and far bigger than the rest) stays where it is: it isn't what is built, and
# measured with the rest it would frame the view on empty floor.
spans = sorted(extent(o)[2] for o in parts)
typical = spans[(len(spans) - 1) // 2] if spans else 1   # the lower middle: with two parts, the smaller
ground = {o for o in parts if len(parts) > 1 and extent(o)[2] > 4 * typical and extent(o)[0] < .05 * extent(o)[2]}
pieces = [o for o in parts if o not in ground] or parts
print('ground (left in place):', sorted(o.name for o in ground), flush=True)
lo = Vector([min((o.matrix_world @ Vector(c))[k] for o in pieces for c in o.bound_box) for k in range(3)])
hi = Vector([max((o.matrix_world @ Vector(c))[k] for o in pieces for c in o.bound_box) for k in range(3)])
middle, size = (lo + hi) / 2, max((hi - lo).length / 2, 1e-3)

# A perspective camera like the job's own (a panorama's is replaced by a plain view from where it stands).
if job_cam and job_cam.data.type == 'PERSP':
    cam = bpy.data.objects.new('View', job_cam.data.copy())
    final_rot, final_loc = job_cam.matrix_world.to_quaternion(), job_cam.matrix_world.translation.copy()
else:
    cam = bpy.data.objects.new('View', bpy.data.cameras.new('View')); cam.data.lens = 28
    cam.data.clip_start, cam.data.clip_end = size * 1e-3, size * 100
    final_loc = job_cam.matrix_world.translation.copy() if job_cam else middle + Vector((0, -size * 2.5, size * .6))
    look = middle - final_loc
    final_rot = look.to_track_quat('-Z', 'Y') if look.length > 1e-6 else Quaternion((1, 0, 0), math.pi / 2)
scene.collection.objects.link(cam); scene.camera = cam
# The view orbits round a pivot: where the job's camera looks, as far off as the scene's middle.
forward = final_rot @ Vector((0, 0, -1))
pivot = final_loc + forward * max((middle - final_loc).dot(forward), size * .3)
view = {'rotation': final_rot.copy(), 'distance': (pivot - final_loc).length, 'location': pivot}
def place_camera():
    q = view['rotation']
    cam.matrix_world = Matrix.Translation(view['location'] + q @ Vector((0, 0, view['distance']))) @ q.to_matrix().to_4x4()

# ---- The cursor drawn over the view -----------------------------------------------------------------
def sprite():
    S = max(1, W // 960); h, w = 34 * S, 24 * S
    ys, xs = np.mgrid[0:h, 0:w] / S
    def inside(px, py, poly):
        c = np.zeros(px.shape, bool); n = len(poly)
        for i in range(n):
            (x0, y0), (x1, y1) = poly[i], poly[(i + 1) % n]
            c ^= ((y0 > py) != (y1 > py)) & (px < (x1 - x0) * (py - y0) / ((y1 - y0) or 1e-9) + x0)
        return c
    arrow = [(1.5, 1.5), (1.5, 26), (7.5, 20.5), (12, 31), (16.5, 29), (12.2, 18.8), (20, 18.8)]
    fill, edge = inside(xs, ys, arrow), np.zeros((h, w), bool)
    for dx in (-1.6, 0, 1.6):
        for dy in (-1.6, 0, 1.6): edge |= inside(xs + dx, ys + dy, arrow)
    out = np.zeros((h, w, 4), np.float32); out[edge] = (0, 0, 0, 1); out[fill] = (1, 1, 1, 1)
    return out[::-1]   # Blender's pixels run bottom up
ARROW = sprite()
cursor = {'x': W * .55, 'y': H * .5, 'ring': 0.}
state = {'dirty': True, 'base': None}
def changed(): state['dirty'] = True
def stamp(base):
    img = base.copy(); x, y = int(cursor['x']), int(H - cursor['y'])
    if cursor['ring'] > 0:
        k = 1 - cursor['ring']; r = (10 + 30 * k) * W / 1920
        yy, xx = np.ogrid[0:H, 0:W]
        ring = np.abs(np.hypot(xx - x, yy - y) - r) < 2.2
        img[ring] = img[ring] * (1 - .8 * cursor['ring']) + .8 * cursor['ring']
    h, w = ARROW.shape[:2]; y0, x0 = y - h, x
    ya, yb, xa, xb = max(y0, 0), min(y0 + h, H), max(x0, 0), min(x0 + w, W)
    if ya < yb and xa < xb:
        s = ARROW[ya - y0:yb - y0, xa - x0:xb - x0]; a = s[..., 3:4]
        img[ya:yb, xa:xb, :3] = img[ya:yb, xa:xb, :3] * (1 - a) + s[..., :3] * a
    return img

scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = W, H, 100
scene.render.use_border = False
SHOT = os.path.join(FRAMES, '_view.png')
frame = [0]
out_image = bpy.data.images.new('frame', W, H)
def draw_view():
    place_camera()
    scene.render.filepath = SHOT; scene.render.image_settings.file_format = 'PNG'
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(SHOT, check_existing=False)
    px = np.empty(W * H * 4, np.float32); img.pixels.foreach_get(px); bpy.data.images.remove(img)
    state['base'] = px.reshape(H, W, 4); state['dirty'] = False
def capture():
    if state['dirty'] or state['base'] is None: draw_view()
    out_image.pixels.foreach_set(stamp(state['base']).ravel())
    out_image.filepath_raw = os.path.join(FRAMES, f'{frame[0]:05d}.jpg'); out_image.file_format = 'JPEG'
    out_image.save(); frame[0] += 1

def smooth(t): return t * t * (3 - 2 * t)
def move(to, seconds=None, during=None):
    a, b = Vector((cursor['x'], cursor['y'])), Vector(to)
    seconds = seconds or .35 + (b - a).length / (2400 * W / 1920)
    bend = Vector((-(b - a).y, (b - a).x)) * rng.uniform(-.18, .18)
    n = max(2, int(seconds * FPS))
    for i in range(1, n + 1):
        t = smooth(i / n); p = a.lerp(b, t) + bend * math.sin(math.pi * t)
        cursor['x'], cursor['y'] = p.x, p.y; cursor['ring'] = max(0., cursor['ring'] - .12)
        if during: during(i / n); changed()
        yield
def click():
    cursor['ring'] = 1.
    for _ in range(5):
        yield
        cursor['ring'] = max(0., cursor['ring'] - .2)
def breathe(lo=1., hi=2.):
    n = int(rng.uniform(lo, hi) * FPS * (.4 if TEST else 1)); x, y = cursor['x'], cursor['y']; ph = rng.uniform(0, 6)
    for i in range(n):
        cursor['x'] = x + math.sin(i * .07 + ph) * 6 * W / 1920 + math.sin(i * .19) * 2
        cursor['y'] = y + math.cos(i * .05 + ph) * 4 * W / 1920
        cursor['ring'] = max(0., cursor['ring'] - .12)
        yield
def to_screen(point):
    from bpy_extras.object_utils import world_to_camera_view
    place_camera(); p = world_to_camera_view(scene, cam, point)
    return (min(max(p.x, .05), .95) * W, min(max(p.y, .05), .95) * H)
def orbit(rotation, distance, seconds=2.):
    q0, d0 = view['rotation'].copy(), view['distance']
    def during(t):
        e = smooth(t); view['rotation'] = q0.slerp(rotation, e); view['distance'] = d0 + (distance - d0) * e
    x, y = cursor['x'], cursor['y']
    yield from move((min(max(x - W * .15, W * .05), W * .95), min(max(y + H * .1, H * .05), H * .95)), seconds, during)

# ---- The viewport's three looks ---------------------------------------------------------------------
def solid():
    scene.render.engine = 'BLENDER_WORKBENCH'
    sh = scene.display.shading
    sh.light = 'STUDIO'; sh.color_type = 'MATERIAL'; sh.show_cavity = True; sh.cavity_type = 'WORLD'
    sh.show_object_outline = True; sh.show_specular_highlight = True
    scene.display.render_aa = '8'
    scene.view_settings.view_transform = 'Standard'
preview_world = bpy.data.worlds.new('Material preview')
def material_preview():
    """EEVEE under Blender's own studio HDRI, the background a plain dark grey, as its material preview."""
    scene.render.engine = 'BLENDER_EEVEE'
    try: scene.eevee.taa_render_samples = 8 if TEST else 16
    except AttributeError: pass
    scene.world = preview_world; preview_world.use_nodes = True; nt = preview_world.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    env = nt.nodes.new('ShaderNodeTexEnvironment')
    env.image = bpy.data.images.load(os.path.join(bpy.utils.system_resource('DATAFILES', path='studiolights/world'), 'forest.exr'))
    bg = nt.nodes.new('ShaderNodeBackground'); bg.inputs['Strength'].default_value = 1.5
    grey = nt.nodes.new('ShaderNodeBackground'); grey.inputs['Color'].default_value = (.035, .035, .038, 1)
    path = nt.nodes.new('ShaderNodeLightPath'); mix = nt.nodes.new('ShaderNodeMixShader'); out = nt.nodes.new('ShaderNodeOutputWorld')
    nt.links.new(env.outputs['Color'], bg.inputs['Color']); nt.links.new(path.outputs['Is Camera Ray'], mix.inputs['Fac'])
    nt.links.new(bg.outputs[0], mix.inputs[1]); nt.links.new(grey.outputs[0], mix.inputs[2]); nt.links.new(mix.outputs[0], out.inputs['Surface'])
def cycles(samples, denoise):
    scene.render.engine = 'CYCLES'; gpu(scene)
    scene.cycles.samples = samples; scene.cycles.use_denoising = denoise; scene.cycles.use_adaptive_sampling = False

# ---- The work ---------------------------------------------------------------------------------------
def work():
    solid()
    # Seen from off to the side and further back than the job's camera, turned in as the parts arrive.
    final_distance = view['distance']
    view['rotation'] = Quaternion((0, 0, 1), math.radians(35)) @ view['rotation'] @ Quaternion((1, 0, 0), math.radians(-12))
    view['distance'] = final_distance * 1.7
    home = {o: o.matrix_world.translation.copy() for o in pieces}
    away = {}
    for o in pieces:   # exploded out and up from the middle
        d = centres[o] - middle; d.z = abs(d.z) + size * .3
        away[o] = d.normalized() * size * rng.uniform(.5, .9)
        o.matrix_world.translation = home[o] + away[o]
    changed()
    yield from breathe(1, 1.5)
    stage('exploded')
    # Brought in from the bottom up, a share at a time, the hand going to where each lot lands.
    order = sorted(pieces, key=lambda o: centres[o].z)
    per = max(1, math.ceil(len(order) / (6 if TEST else 24)))
    for i in range(0, len(order), per):
        group = order[i:i + per]
        yield from move(to_screen(sum((home[o] + away[o] for o in group), Vector()) / len(group)), .45)
        yield from click()
        def fly(t, group=group):
            e = smooth(t)
            for o in group: o.matrix_world.translation = home[o] + away[o] * (1 - e)
        yield from move(to_screen(sum((home[o] for o in group), Vector()) / len(group)), .55 + rng.uniform(0, .2), fly)
        if rng.random() < .3: yield from breathe(.4, .8)
    for o in pieces: o.matrix_world.translation = home[o]
    changed()
    yield from breathe()
    stage('built')
    # The materials, one kind at a time (the most used first), in material preview on grey clay.
    for o in parts:
        for s in o.material_slots: s.material = clay
    material_preview(); changed()
    yield from breathe(1, 1.4)
    uses = {}
    for o, ms in slots.items():
        for m in ms:
            if m: uses.setdefault(m, set()).add(o)
    kinds = sorted(uses, key=lambda m: -len(uses[m]))
    steps = 1 if TEST else 10
    batches = [[m] for m in kinds[:steps - 1]] + ([kinds[steps - 1:]] if kinds[steps - 1:] else [])
    for batch in batches:
        some = sorted({o for m in batch for o in uses[m]}, key=lambda o: o.name)
        yield from move(to_screen(centres[rng.choice(some)])); yield from click()
        yield from breathe(.3, .6)
        yield from move((W - rng.uniform(.07, .14) * W, H * rng.uniform(.3, .6)), .5); yield from click()   # the material panel
        for o in some:
            for i, m in enumerate(slots[o]):
                if m in batch: o.material_slots[i].material = m
        changed()
        yield from breathe(.8, 1.4)
    for o in parts:   # anything left over
        for i, m in enumerate(slots[o]): o.material_slots[i].material = m
    changed()
    stage('materials')
    # The job's own light: its world, then its lamps one by one (the brightest first).
    scene.world = job_world; changed()
    yield from breathe(.6, 1)
    for o in sorted(lights, key=lambda o: -o.data.energy)[:2 if TEST else 8]:
        yield from move(to_screen(o.matrix_world.translation)); yield from click()
        o.hide_render = False; changed()
        yield from breathe(.5, 1)
    for o in lights: o.hide_render = False
    changed()
    stage('lights')
    # Round to the job's own shot.
    yield from orbit(final_rot, final_distance, 2.4)
    yield from breathe()
    try: scene.view_settings.view_transform = 'AgX'
    except TypeError: pass
    # Rendered on the GPU: the noise clearing a few samples at a time.
    yield from move((W - W * .11, H - H * .04)); yield from click()
    for samples in ((1, 4, 16) if TEST else (1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128)):
        cycles(samples, False); changed()
        yield from breathe(.25, .35)
    cycles(SAMPLES, True); changed()
    yield from breathe(1.6, 2)
    stage('rendered')
    for p in ((.38, .58), (.6, .44), (.5, .5)):
        yield from move((W * p[0], H * p[1]), 1.1)
        yield from breathe(1, 1.6)

for _ in work(): capture()
print('frames', frame[0], flush=True)
encode()
stage('done')
