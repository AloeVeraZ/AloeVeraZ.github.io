# A time-lapse of the differential swerve module (the Simple Swerve's pod) being dressed and rendered
# in Blender, recorded as a person would work it, frame by frame from the view they work in: the parts fly in from an
# exploded view and settle, each finish goes on in turn (bead-blasted aluminium, the blue PLA with its
# layer lines, the goBILDA 5203s' yellow jackets, steel and black-oxide hardware, the Colson's rubber,
# the smoked acrylic), the studio lights go up, the view is orbited round to the shot, Cycles renders
# it on the GPU with the noise clearing, and the final frame is rendered and held. A drawn cursor moves
# the whole time, on curved, eased paths to what it works, and stops for a breath of 1-2 s between steps.
# The view is drawn as Blender's viewport would draw it at each stage (Workbench solid, EEVEE material
# preview, Cycles rendered, all on the GPU), so it runs headless: Blender's window does not draw when it
# is off the visible Space, so screenshots of it can't be relied on.
#
# Run from the repository root (about ten minutes on an M-series Mac):
#   /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P cad/blender/timelapse.py
# then join the frames:
#   ffmpeg -y -framerate 30 -i cad/blender/renders/timelapse/%05d.jpg -vf "scale=1920:-2,format=yuv420p" -c:v libx264 -crf 20 cad/blender/renders/timelapse.mp4
# Options after "--": --samples N for the final render (default 256), --short (stop after the build,
# to try the capture out), --still (only the final render, to judge the light).
import bpy, math, os, random, re, sys
from mathutils import Vector, Quaternion, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
MODEL = os.path.join(ROOT, 'cad/models/2026-12-04/gobilda-swerve/assembly.glb')
OUT = os.path.join(HERE, 'renders/timelapse')
FINAL = os.path.join(HERE, 'renders/timelapse-final.png')
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SHOT_DISTANCE = 4.2
SAMPLES = int(argv[argv.index('--samples') + 1]) if '--samples' in argv else 256
SHORT = '--short' in argv
STILL = '--still' in argv   # only the final render, to judge the light
FPS = 30
rng = random.Random(17)
os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT):
    if f.endswith('.jpg'): os.remove(os.path.join(OUT, f))

# ---- Materials: each part's finish, as the site gives it (cad/finish.js) -------------------------
def principled(name, colour, metal, rough, extra=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*colour, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if extra: extra(nt, b)
    m.diffuse_color = (*colour, 1)
    return m

def blasted(nt, b):
    # A pebble a tenth of a millimetre across for the bump, a mottle a few millimetres across in the sheen.
    tc = nt.nodes.new('ShaderNodeTexCoord')
    fine = nt.nodes.new('ShaderNodeTexNoise'); fine.inputs['Scale'].default_value = 9000; fine.inputs['Detail'].default_value = 2
    coarse = nt.nodes.new('ShaderNodeTexNoise'); coarse.inputs['Scale'].default_value = 220
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = .18; bump.inputs['Distance'].default_value = .00004
    ramp = nt.nodes.new('ShaderNodeMapRange'); ramp.inputs['To Min'].default_value = .3; ramp.inputs['To Max'].default_value = .46
    for n in (fine, coarse): nt.links.new(tc.outputs['Object'], n.inputs['Vector'])
    nt.links.new(fine.outputs['Fac'], bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    nt.links.new(coarse.outputs['Fac'], ramp.inputs['Value']); nt.links.new(ramp.outputs['Result'], b.inputs['Roughness'])

def layers(nt, b):
    # 0.3 mm layers stacked up the part's own z: a sine on its height into the bump.
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = 2 * math.pi / .0003
    sin = nt.nodes.new('ShaderNodeMath'); sin.operation = 'SINE'
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = .35; bump.inputs['Distance'].default_value = .00005
    nt.links.new(tc.outputs['Object'], sep.inputs['Vector']); nt.links.new(sep.outputs['Z'], mul.inputs[0])
    nt.links.new(mul.outputs[0], sin.inputs[0]); nt.links.new(sin.outputs[0], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])

def acrylic(nt, b):
    b.inputs['Transmission Weight'].default_value = 1
    b.inputs['IOR'].default_value = 1.49

# Linear colours. The blue is the CAD's own (#303b96), the jacket goBILDA's yellow.
FINISHES = {
    'aluminium': lambda: principled('Bead-blasted aluminium', (.74, .77, .81), 1, .38, blasted),
    'printed': lambda: principled('Blue PLA', (.03, .043, .30), 0, .55, layers),
    'ring': lambda: principled('Red PLA', (.42, .012, .014), 0, .55, layers),
    'jacket': lambda: principled('Yellow jacket', (.62, .36, 0), 0, .38),
    'black': lambda: principled('Black plastic', (.012, .012, .014), 0, .5),
    'steel': lambda: principled('Zinc-plated steel', (.62, .63, .65), 1, .28),
    'oxide': lambda: principled('Black oxide', (.025, .025, .027), .8, .42),
    'rubber': lambda: principled('Colson rubber', (.015, .015, .016), 0, .86),
    'hub': lambda: principled('Grey hub', (.32, .33, .34), 0, .45),
    # The site's (finishDiffPod, trainui-room.js): the top plate smoked and see-through, the sides darker.
    'acrylic': lambda: principled('Smoked acrylic', (.42, .45, .5), 0, .03, acrylic),
    'tinted': lambda: principled('Tinted acrylic', (.2, .22, .25), 0, .03, acrylic),
}
def srgb(hex_):
    return tuple(((hex_ >> k & 255) / 255) ** 2.2 for k in (16, 8, 0))
# The Colson as on the site (dressDifferentialPod): mid-grey matte rubber tread round a lighter moulded hub.
# It is one object with two slots (hub, tread), so it is dressed slot by slot at import, grey from the start.
COLSON = {'tread': lambda: principled('Colson tread', srgb(0x4b4f52), 0, .9), 'hub': lambda: principled('Colson hub', srgb(0x6c7073), 0, .55)}
RULES = [
    # The pod's gear train as built (dressDifferentialPod in cad/transmissions.js): ring gears red, the rest blue.
    (r'involute.bevel.2', 'ring'),
    (r'involute.bevel.1|motor.bevel|gearbox.spur|(^| )gear \(|spacer', 'printed'),
    (r'encoder.pins|shaft|snap.ring|bearing|pulley|washer|90576a|91772a|90666a|92010a|91290a|90190a|flat.head|round.head|pan.head|locknut', 'steel'),
    (r'motor.shield|5000-0002-0001.body', 'jacket'),
    (r'encoder', 'black'),
    (r'5103.gearbox', 'aluminium'),
    (r'colson', None),  # tread or hub, by its colour
    (r'top.plate', 'acrylic'),
    (r'side.pannels|autism.copy', 'tinted'),
    (r'bottom.plate', 'aluminium'),
]
def finish_of(ob):
    names = ob.name.lower() + ' ' + ob.get('chain', '')
    colour = ob.active_material.diffuse_color if ob.active_material else (.5, .5, .5, 1)
    for pattern, finish in RULES:
        if re.search(pattern, names):
            return finish or ('rubber' if sum(colour[:3]) < .3 else 'hub')
    r, g, bl = colour[:3]
    if bl > r * 1.6 and bl > .05: return 'printed'   # the CAD's blue: the prints
    return 'aluminium' if sum(colour[:3]) > 1.2 else 'oxide'

# ---- The view and the cursor drawn on it --------------------------------------------------------
W, H = 1920, 1080
import numpy as np
def sprite():
    """The pointer: white arrow, black edge, as an RGBA array (rows top down)."""
    S = 2; h, w = 34 * S, 24 * S
    ys, xs = np.mgrid[0:h, 0:w] / S
    def inside(px, py, poly):
        c = np.zeros(px.shape, bool); n = len(poly)
        for i in range(n):
            (x0, y0), (x1, y1) = poly[i], poly[(i + 1) % n]
            hit = ((y0 > py) != (y1 > py)) & (px < (x1 - x0) * (py - y0) / ((y1 - y0) or 1e-9) + x0)
            c ^= hit
        return c
    arrow = [(1.5, 1.5), (1.5, 26), (7.5, 20.5), (12, 31), (16.5, 29), (12.2, 18.8), (20, 18.8)]
    fill = inside(xs, ys, arrow)
    edge = np.zeros_like(fill)
    for dx in (-1.6, 0, 1.6):
        for dy in (-1.6, 0, 1.6): edge |= inside(xs + dx, ys + dy, arrow)
    out = np.zeros((h, w, 4), np.float32)
    out[edge] = (0, 0, 0, 1); out[fill] = (1, 1, 1, 1)
    return out[::-1]   # Blender's pixels run bottom up
ARROW_PX = sprite()
def stamp(base):
    img = base.copy()
    x, y = int(cursor['x']), int(H - cursor['y'])   # cursor in top-down screen pixels
    if cursor['ring'] > 0:   # a click: a ring opening out from the tip
        k = 1 - cursor['ring']; r = 10 + 30 * k
        yy, xx = np.ogrid[0:H, 0:W]
        ring = np.abs(np.hypot(xx - x, yy - y) - r) < 2.2
        img[ring] = img[ring] * (1 - .8 * cursor['ring']) + .8 * cursor['ring']
    h, w = ARROW_PX.shape[:2]
    y0, x0 = y - h, x
    ya, yb, xa, xb = max(y0, 0), min(y0 + h, H), max(x0, 0), min(x0 + w, W)
    if ya < yb and xa < xb:
        s = ARROW_PX[ya - y0:yb - y0, xa - x0:xb - x0]
        a = s[..., 3:4]
        img[ya:yb, xa:xb, :3] = img[ya:yb, xa:xb, :3] * (1 - a) + s[..., :3] * a
    return img
cursor = {'x': W * .55, 'y': H * .5, 'ring': 0.}
view = {'rotation': None, 'distance': 1., 'location': Vector()}
state = {'dirty': True, 'base': None}
def changed(): state['dirty'] = True

# ---- Frames ------------------------------------------------------------------------------------
frame = [0]
scene = bpy.context.scene
scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = W, H, 100
cam = bpy.data.objects.new('View', bpy.data.cameras.new('View')); scene.collection.objects.link(cam)
cam.data.lens = 50; cam.data.clip_start = .002; scene.camera = cam
SHOT = os.path.join(OUT, '_view.png')
def place_camera():
    q = view['rotation']
    cam.matrix_world = (Matrix.Translation(view['location'] + q @ Vector((0, 0, view['distance']))) @ q.to_matrix().to_4x4())
def draw_view():
    place_camera()
    scene.render.filepath = SHOT; scene.render.image_settings.file_format = 'PNG'
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(SHOT, check_existing=False)
    px = np.empty(W * H * 4, np.float32); img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    state['base'] = px.reshape(H, W, 4); state['dirty'] = False
out_image = bpy.data.images.new('frame', W, H)
def capture():
    if state['dirty'] or state['base'] is None: draw_view()
    out_image.pixels.foreach_set(stamp(state['base']).ravel())
    out_image.filepath_raw = os.path.join(OUT, f'{frame[0]:05d}.jpg'); out_image.file_format = 'JPEG'
    out_image.save()
    frame[0] += 1

def smooth(t): return t * t * (3 - 2 * t)
def move(to, seconds=None, during=None):
    """Glides the cursor to `to` on a slight curve, quick in the middle and slow at each end, as a hand
    moves a mouse; `during(t)` runs alongside (a drag). One yield per frame."""
    a, b = Vector((cursor['x'], cursor['y'])), Vector(to)
    seconds = seconds or .35 + (b - a).length / 2400
    bend = Vector((-(b - a).y, (b - a).x)) * rng.uniform(-.18, .18)
    n = max(2, int(seconds * FPS))
    for i in range(1, n + 1):
        t = smooth(i / n)
        p = a.lerp(b, t) + bend * math.sin(math.pi * t)
        cursor['x'], cursor['y'] = p.x, p.y
        cursor['ring'] = max(0., cursor['ring'] - .12)
        if during: during(i / n); changed()
        yield
def click():
    cursor['ring'] = 1.
    for _ in range(5):
        yield
        cursor['ring'] = max(0., cursor['ring'] - .2)
def breathe(lo=1., hi=2.):
    """A pause between steps: the hand still drifts a few pixels."""
    n = int(rng.uniform(lo, hi) * FPS); x, y = cursor['x'], cursor['y']; ph = rng.uniform(0, 6)
    for i in range(n):
        cursor['x'] = x + math.sin(i * .07 + ph) * 6 + math.sin(i * .19) * 2
        cursor['y'] = y + math.cos(i * .05 + ph) * 4
        cursor['ring'] = max(0., cursor['ring'] - .12)
        yield

def to_screen(point):
    """A point of the scene in screen pixels (y up), where the view shows it."""
    from bpy_extras.object_utils import world_to_camera_view
    place_camera()
    p = world_to_camera_view(scene, cam, point)
    return (p.x * W, p.y * H)

def aim(elevation, azimuth):
    """A view rotation looking down `elevation` degrees from level, from `azimuth` degrees round."""
    from mathutils import Euler
    return Euler((math.radians(90 - elevation), 0, math.radians(azimuth)), 'XYZ').to_quaternion()
def orbit(yaw=0., pitch=0., zoom=1., target=None, seconds=2., to=None):
    """Turns the view as a middle-mouse drag would, the cursor dragging across the screen with it."""
    q0, d0, c0 = view['rotation'].copy(), view['distance'], view['location'].copy()
    q1 = to or Quaternion((0, 0, 1), yaw) @ q0 @ Quaternion((1, 0, 0), pitch)
    def during(t):
        e = smooth(t)
        view['rotation'] = q0.slerp(q1, e); view['distance'] = d0 * (1 + (zoom - 1) * e)
        if target is not None: view['location'] = c0.lerp(target, e)
    x, y = cursor['x'], cursor['y']
    yield from move((min(max(x - yaw * 300, 80), W - 80), min(max(y + pitch * 240, 80), H - 80)), seconds, during)

# ---- The stages of the view: solid, material preview, rendered ----------------------------------
def solid():
    scene.render.engine = 'BLENDER_WORKBENCH'
    sh = scene.display.shading
    sh.light = 'STUDIO'; sh.color_type = 'MATERIAL'; sh.show_cavity = True; sh.cavity_type = 'WORLD'
    sh.show_object_outline = True; sh.show_specular_highlight = True
    scene.display.render_aa = '8'
    world = scene.world or bpy.data.worlds.new('World'); scene.world = world
    world.color = (.035, .035, .038)
def material_preview():
    """EEVEE under Blender's own studio HDRI, the background a plain dark grey, as its material preview."""
    scene.render.engine = 'BLENDER_EEVEE'
    try: scene.eevee.taa_render_samples = 16
    except AttributeError: pass
    world = scene.world; world.use_nodes = True; nt = world.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    env = nt.nodes.new('ShaderNodeTexEnvironment')
    env.image = bpy.data.images.load(os.path.join(bpy.utils.system_resource('DATAFILES', path='studiolights/world'), 'forest.exr'))
    bg = nt.nodes.new('ShaderNodeBackground'); bg.inputs['Strength'].default_value = 2.5
    grey = nt.nodes.new('ShaderNodeBackground'); grey.inputs['Color'].default_value = (.035, .035, .038, 1)
    path = nt.nodes.new('ShaderNodeLightPath'); mix = nt.nodes.new('ShaderNodeMixShader'); out = nt.nodes.new('ShaderNodeOutputWorld')
    nt.links.new(env.outputs['Color'], bg.inputs['Color'])
    nt.links.new(path.outputs['Is Camera Ray'], mix.inputs['Fac'])
    nt.links.new(bg.outputs[0], mix.inputs[1]); nt.links.new(grey.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs['Surface'])
def studio_world():
    nt = scene.world.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    bg = nt.nodes.new('ShaderNodeBackground'); bg.inputs['Color'].default_value = (.012, .012, .016, 1)
    nt.links.new(bg.outputs[0], nt.nodes.new('ShaderNodeOutputWorld').inputs['Surface'])
def cycles(samples, denoise):
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'METAL'; prefs.get_devices()
    for d in prefs.devices: d.use = d.type != 'CPU'
    scene.cycles.device = 'GPU'
    scene.cycles.samples = samples; scene.cycles.use_denoising = denoise; scene.cycles.use_adaptive_sampling = False
    try: scene.cycles.denoiser = 'OPENIMAGEDENOISE'
    except TypeError: pass

# ---- The work ----------------------------------------------------------------------------------
def work():
    solid()
    for o in list(scene.objects):
        if o.name in ('Cube', 'Light', 'Camera'): bpy.data.objects.remove(o)
    # File > Import: the module comes in, its parts freed of their assemblies where they stand.
    bpy.ops.import_scene.gltf(filepath=MODEL)
    parts = [o for o in scene.objects if o.type == 'MESH']
    for o in parts:
        chain, p = [], o.parent
        while p: chain.append(p.name.lower()); p = p.parent
        o['chain'] = ' '.join(chain)
        w = o.matrix_world.copy(); o.parent = None; o.matrix_world = w
        for slot in o.material_slots:   # the CAD's colours, as the solid view shows them
            m = slot.material
            if m and m.use_nodes and 'Principled BSDF' in m.node_tree.nodes:
                m.diffuse_color = m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value
    for o in [o for o in scene.objects if o.type == 'EMPTY']: bpy.data.objects.remove(o)
    colson = {k: make() for k, make in COLSON.items()}
    for o in parts:
        if 'colson' in o.name.lower() + ' ' + o['chain']:
            for slot in o.material_slots:
                slot.material = colson['hub' if sum(slot.material.diffuse_color[:3]) < .3 else 'tread']   # the CAD's grey is the tread, its black the hub
            o['dressed'] = True
    def centre_of(o): return sum((o.matrix_world @ Vector(c) for c in o.bound_box), Vector()) / 8
    # Stood as it sits on the robot: its plates level, the bottom plate (and the wheel) down.
    plate = lambda pattern: next(o for o in parts if re.search(pattern, o.name.lower() + ' ' + o['chain']))
    down = (centre_of(plate('bottom.plate')) - centre_of(plate('top.plate'))).normalized()
    middle = sum((centre_of(o) for o in parts), Vector()) / len(parts)
    turn = (Matrix.Translation(middle) @ down.rotation_difference(Vector((0, 0, -1))).to_matrix().to_4x4() @ Matrix.Translation(-middle))
    for o in parts: o.matrix_world = turn @ o.matrix_world
    centre = sum((centre_of(o) for o in parts), Vector()) / len(parts)
    size = max(max((o.matrix_world @ Vector(c) - centre).length for c in o.bound_box) for o in parts)
    # Seen from the front, a little above, then turned and closed in on as the parts arrive.
    view['rotation'] = aim(28, 20)
    view['distance'] = size * 10; view['location'] = centre + Vector((0, 0, size * .9))
    home = {o: o.matrix_world.translation.copy() for o in parts}
    away = {}
    for o in parts:   # exploded out and up from the middle
        d = centre_of(o) - centre; d.z = abs(d.z) + size * .4
        away[o] = d.normalized() * size * rng.uniform(1.1, 1.8)
        o.matrix_world.translation = home[o] + away[o]
    changed()
    yield from breathe(1, 1.5)
    yield from orbit(.45, -.1, .62, centre, 2.4)
    yield from breathe()
    # Brought in from the bottom up, a few parts at a time, the hand going to where each lot lands.
    order = sorted(parts, key=lambda o: centre_of(o).z - away[o].z)
    for i in range(0, len(order), 16):
        group = order[i:i + 16]
        yield from move(to_screen(sum((home[o] + away[o] for o in group), Vector()) / len(group)), .45)
        yield from click()
        def fly(t, group=group):
            e = smooth(t)
            for o in group: o.matrix_world.translation = home[o] + away[o] * (1 - e)
        yield from move(to_screen(sum((home[o] for o in group), Vector()) / len(group)), .55 + rng.uniform(0, .2), fly)
        if rng.random() < .35: yield from breathe(.5, 1)
    yield from breathe()
    yield from orbit(-.35, .06, .9, None, 1.8)
    yield from breathe()
    if SHORT: return
    # The finishes, one kind at a time, in material preview.
    material_preview(); changed()
    yield from breathe(1, 1.4)
    kinds = {}
    for o in parts:
        if not o.get('dressed'): kinds.setdefault(finish_of(o), []).append(o)
    for kind in ('aluminium', 'printed', 'ring', 'jacket', 'black', 'steel', 'oxide', 'hub', 'rubber', 'acrylic', 'tinted'):
        if kind not in kinds: continue
        mat = FINISHES[kind]()
        some = kinds[kind]
        yield from move(to_screen(centre_of(rng.choice(some)))); yield from click()
        yield from breathe(.4, .7)
        yield from move((W - rng.uniform(140, 260), H * rng.uniform(.3, .6)), .5); yield from click()   # the material panel, off to the right
        for o in some:
            o.data.materials.clear(); o.data.materials.append(mat)
        changed()
        yield from breathe(1, 1.8)
    # The studio: a dark floor, a big soft key overhead, strips either side, a rim behind.
    floor_z = min(min((o.matrix_world @ Vector(c)).z for c in o.bound_box) for o in parts)
    yield from move(to_screen(Vector((centre.x, centre.y - size * .8, floor_z)))); yield from click()
    bpy.ops.mesh.primitive_plane_add(size=size * 40, location=(centre.x, centre.y, floor_z))
    scene.objects['Plane'].data.materials.append(principled('Studio floor', (.02, .02, .023), 0, .3))
    studio_world(); changed()
    yield from breathe()
    for name, power, dims, at, colour in (('Key', 60, (3, 3), (-.6, -.4, 2.4), (1, .97, .93)),
                                          ('Strip left', 45, (.4, 3.5), (-2.2, -.6, .7), (.92, .95, 1)),
                                          ('Strip right', 18, (.4, 3.5), (2.2, -.4, .6), (1, .95, .9)),
                                          ('Rim', 70, (2, .4), (.4, 2.4, 1.2), (.85, .9, 1))):
        yield from move(to_screen(centre + Vector(at) * size * .35)); yield from click()
        data = bpy.data.lights.new(name, 'AREA'); data.energy = power * size * size * 6; data.color = colour
        data.shape = 'RECTANGLE'; data.size, data.size_y = dims[0] * size, dims[1] * size
        ob = bpy.data.objects.new(name, data); scene.collection.objects.link(ob)
        ob.location = centre + Vector(at) * size
        ob.rotation_euler = (centre - ob.location).to_track_quat('-Z', 'Y').to_euler()
        changed()
        yield from breathe(.6, 1.2)
    # The shot: a low three-quarter hero view, 30 degrees above the deck and well off its axes.
    yield from orbit(-.7, 0, SHOT_DISTANCE * size / view['distance'], centre + Vector((0, 0, -size * .05)), 2.4, to=aim(30, -38))
    yield from breathe()
    try:
        scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - Punchy'
    except TypeError: pass
    # Rendered, on the GPU: the noise clearing a few samples at a time, the hand idling over it.
    yield from move((W - 210, H - 40)); yield from click()
    for samples in (1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128):
        cycles(samples, False); changed()
        yield from breathe(.25, .35)
    cycles(SAMPLES, True); changed()
    yield from breathe(1.6, 2)
    # F12 and the final frame held, the cursor going over it.
    scene.render.filepath = FINAL
    place_camera(); bpy.ops.render.render(write_still=True)
    for p in ((.38, .58), (.6, .44), (.5, .5)):
        yield from move((W * p[0], H * p[1]), 1.1)
        yield from breathe(1, 1.6)

steps = work()
for _ in steps:
    if not STILL: capture()
print('frames', frame[0])
