"""Build the room's Luxo Jr. desk lamp (cad/models/desk-props/luxo-jr.glb) from Aloe's STEP.

    python tools/step-to-glb.py "Luxo Jr..step" luxo-mid.glb --deflection 0.12 --angle 0.35   (OCP)
    Blender -b --factory-startup -P cad/blender/luxo-jr.py -- luxo-mid.glb luxo-built.glb preview.png
    gltf-transform optimize luxo-built.glb cad/models/desk-props/luxo-jr.glb --compress meshopt \
        --simplify false --instance false --join false --palette false --flatten false   (keeps the `head` node)

Stands the STEP (Z-up) upright on its foot, gives its parts their finishes by the STEP's own colours
(satin grey paint, steel springs, pins and rivets, darker steel screws, a bakelite socket, a cool white
shade inside, a warm emissive bulb), welds and decimates the heavy parts (not the shade: that tore
holes in its inside), names the `bulb` and `shade` for the room, exports a GLB and renders a look.
"""
import bpy, sys, math, mathutils
args = sys.argv[sys.argv.index('--')+1:]
src, out, preview = args[0], args[1], args[2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
for o in bpy.data.objects:
    if o.parent is None: o.rotation_mode = 'XYZ'
root = bpy.data.objects.new('luxo', None); bpy.context.scene.collection.objects.link(root)
for o in bpy.data.objects:
    if o.parent is None and o is not root: o.parent = root
root.rotation_euler = (-math.pi / 2, 0, 0)  # the STEP is Z-up in glTF's frame: stand it up
bpy.context.view_layer.update()
lo = mathutils.Vector((1e9,) * 3); hi = -lo
for o in meshes:
    for c in o.bound_box:
        w = o.matrix_world @ mathutils.Vector(c)
        lo = mathutils.Vector(map(min, lo, w)); hi = mathutils.Vector(map(max, hi, w))
root.location = (0, 0, -lo.z)
bpy.context.view_layer.update()
print('SIZE mm', [round(v * 1000) for v in hi - lo])

def mat(name, color, rough, metal=0., emit=None, strength=0., coat=0.):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if coat: b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = .35
    if emit: b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = strength
    return m
paint = mat('satin-grey-paint', (.25, .26, .27), .42)
steel = mat('steel', (.72, .72, .74), .28, 1.)
screw = mat('screw-steel', (.45, .46, .48), .35, 1.)
inner = mat('shade-inside', (.86, .89, .93), .55)
bulb = mat('bulb', (1., .86, .62), .2, emit=(1., .74, .45), strength=6.)
black = mat('bakelite', (.03, .03, .035), .45)
ceramic = mat('ceramic', (.82, .8, .75), .5)
brass = mat('brass', (.8, .6, .25), .3, 1.)
swap = {'mat_0': paint, 'mat_4': steel, 'mat_2': screw, 'mat_3': black, 'mat_5': ceramic, 'mat_6': bulb, 'mat_7': brass}
for o in meshes:
    o.data = o.data.copy()
    for i, slot in enumerate(o.material_slots):
        name = slot.material.name.split('.')[0] if slot.material else ''
        new = swap.get(name, paint)
        # the shade is painted outside; its mat_4 faces are the inside
        if o.name == 'Part 15' and name == 'mat_4': new = inner
        o.data.materials[i] = new
    if o.name == 'Part 15': o.name = 'shade'
    if o.name.startswith('Part 2.001'): o.name = 'bulb'

# Its pose. Both arms are parallelograms hinged about x: Part 2 and Part 8 on the base's pins A, B carry the
# elbow (pins C, D, E), which only moves along; Part 4.001 and Part 3.001 on D, E carry the head's bracket
# (pins F, G), which also only moves along; the head turns on the M5 screws (H). The STEP's arms are short
# (90 mm): to hold its head where the room's old lamp held its own (its knuckle REACH out toward what it lit
# and up, at the room's scale .704), both arms' bars are lengthened in their middles, the pin ends kept,
# to one length, and turned about their pins to meet there: the lower SPREAD more upright than the line from
# the elbow to the bracket, the upper as much less. The springs are stretched between their hooks to follow,
# and the head put under an empty `head` at H whose +y is the shade's axis, so the room nods it about x to
# face what it lights (NOD is only its rest here).
import numpy as np
from mathutils import Matrix, Vector
REACH, SPREAD, NOD = Vector((0, .27 / .704, .45 / .704)), math.radians(20), math.radians(-60)
bpy.context.view_layer.update()
by = {o.name: o for o in meshes}
def centre(*names):
    ws = [by[n].matrix_world @ Vector(c) for n in names for c in by[n].bound_box]
    return sum(ws, Vector()) / len(ws)
def turn(angle, about):
    return Matrix.Translation(about) @ Matrix.Rotation(angle, 4, 'X') @ Matrix.Translation(-about)
def angle(v): return math.atan2(v.z, v.y)
A, B, C, D, E, F = (centre(n) for n in ('Part 10', 'Part 12', 'Part 10.001', 'Part 11', 'Part 14', 'Part 10.003'))
H = centre('PZ Pan head screw M5x0.80 x 6', 'PZ Pan head screw M5x0.80 x 6.001')
span = REACH - A - (D - C) - (H - F); span.x = 0
LENGTH = span.length / (2 * math.cos(SPREAD))
LOWER, UPPER = angle(span) + SPREAD - angle(C - A), angle(span) - SPREAD - angle(F - D)
def lengthen(names, at, end):
    # Moves each bar's vertices past three quarters of the way from `at` to `end` on by the extra length.
    u = (end - at).normalized(); by_ = u * (LENGTH - (end - at).length)
    for n, pivot in names:
        o = by[n]; mw = np.array(o.matrix_world); inv = np.linalg.inv(mw)
        v = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', v); v = v.reshape(-1, 3)
        w = v @ mw[:3, :3].T + mw[:3, 3]
        w[(w - np.array(pivot)) @ np.array(u) > .75 * (end - at).length] += np.array(by_)
        o.data.vertices.foreach_set('co', (w @ inv[:3, :3].T + inv[:3, 3]).ravel()); o.data.update()
    return by_
stretch1 = lengthen([('Part 2', A), ('Part 8', B)], A, C)
stretch2 = lengthen([('Part 4.001', D), ('Part 3.001', E)], D, F)
print('ARMS', round(LENGTH * 1000), 'mm, lower', round(math.degrees(LOWER)), 'upper', round(math.degrees(UPPER)))
elbow = Matrix.Translation(turn(LOWER, A) @ (C + stretch1) - C)
bracket = elbow @ Matrix.Translation(turn(UPPER, D) @ (F + stretch2) - F)
moves = {'Part 2': turn(LOWER, A), 'Part 8': turn(LOWER, B), 'Part 4.001': elbow @ turn(UPPER, D), 'Part 3.001': elbow @ turn(UPPER, E)}
moves |= {n: elbow for n in ('Part 10.001', 'Part 11', 'Part 6.001', 'Part 6.002', 'Part 14')}
moves |= {n: bracket for n in ('Part 7.001', 'Part 7.002', 'Part 10.003', 'Part 10.002')}
still = {'Part 1.013', 'Part 5', 'Part 10', 'Part 12', 'Part 13', 'Part 13.001', 'Part 13.002'}
springs = {o for o in meshes if o.parent and o.parent.name.split(' <')[0] in ('3 Turns', '8 Turns')}
# Each spring: its hook on the moving link (the one nearer that link's line) goes with the link, the other
# with the frame it hangs from; the coil is stretched along the line between them.
def off_line(p, a, b):
    u = (b - a).yz.normalized(); w = (p - a).yz
    return abs(u.x * w.y - u.y * w.x)
for group in {o.parent for o in springs}:
    parts = [o for o in springs if o.parent == group]
    hooks = [o for o in parts if o.name.startswith('Part 3.')]
    assert len(hooks) == 2, group.name
    lower = group.name.startswith('3 Turns')
    a, b, hang, link = (B, D, Matrix(), turn(LOWER, B)) if lower else (D, F, elbow, elbow @ turn(UPPER, D))
    p, q = sorted((centre(h.name) for h in hooks), key=lambda c: off_line(c, a, b), reverse=True)
    p2, q2 = hang @ p, link @ q
    u, v = q - p, q2 - p2
    m = Matrix.Translation(p2) @ Matrix.Rotation(math.atan2(v.z, v.y), 4, 'X') @ Matrix.Diagonal((1, v.length / u.length, 1, 1)) \
        @ Matrix.Rotation(-math.atan2(u.z, u.y), 4, 'X') @ Matrix.Translation(-p)
    for o in parts: o.data.transform(o.matrix_world.inverted() @ m @ o.matrix_world)
    print('SPRING', group.name, 'stretched', round(v.length / u.length, 2))
head = bpy.data.objects.new('head', None); bpy.context.scene.collection.objects.link(head)
axis = centre('bulb') - centre('Part 1')                 # from the ceramic socket to the bulb
head.matrix_world = bracket @ turn(NOD, H) @ Matrix.Translation(H) @ Matrix.Rotation(math.atan2(axis.z, axis.y), 4, 'X')
bpy.context.view_layer.update()
for o in meshes:
    if o in springs or o.name in still: continue
    mw = moves.get(o.name, bracket @ turn(NOD, H)) @ o.matrix_world
    if o.name not in moves: o.parent = head
    o.matrix_world = mw
print('POSED', len(moves), 'links and pins,', sum(o.parent == head for o in meshes), 'head parts')
total = 0
for o in meshes:
    n = len(o.data.polygons)
    o.modifiers.new('weld', 'WELD').merge_threshold = 1e-6
    target = min(6000, max(250, n * .18)) if n > 900 else n
    if o.name == 'bulb': target = 1200
    if o.name == 'shade': target = n  # decimating it tore holes in its inside
    if target < n:
        d = o.modifiers.new('decimate', 'DECIMATE'); d.ratio = target / n
    total += target
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.shade_auto_smooth(angle=math.radians(35))
print('TARGET tris ~', round(total))
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_yup=True, export_extras=False)

# A look in Cycles: the lamp lit, on a dark floor.
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'GPU'; sc.cycles.samples = 64
prefs = bpy.context.preferences.addons['cycles'].preferences; prefs.compute_device_type = 'METAL'; prefs.get_devices()
for d in prefs.devices: d.use = True
sc.view_settings.view_transform = 'AgX'
sc.render.resolution_x, sc.render.resolution_y = 1200, 1000
bpy.ops.mesh.primitive_plane_add(size=3); fl = bpy.context.object; fl.data.materials.append(mat('floor', (.12, .07, .04), .5))
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs['Color'].default_value = (.03, .03, .035, 1)
for loc, e in [((.6, -.5, .7), 6), ((-.5, -.3, .5), 2), ((0, .6, .6), 4)]:
    bpy.ops.object.light_add(type='AREA', location=loc); l = bpy.context.object; l.data.energy = e; l.data.size = .5
    l.rotation_euler = (mathutils.Vector((0, 0, .2)) - mathutils.Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.lens = 50; cam.location = (1.6, .5, .6)
cam.rotation_euler = (mathutils.Vector((0, .3, .4)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
sc.render.filepath = preview; bpy.ops.render.render(write_still=True)
