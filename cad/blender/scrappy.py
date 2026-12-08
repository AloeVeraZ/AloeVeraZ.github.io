# Scrappy, Aloe's ZeroG Hydra as it is built now (the garage's printer, garage.js and hydra-print.js):
# printed parts white, metal black but for the rails, screws and pulleys, the gold textured PEI sheet,
# the white Y-shaped part-cooling duct in front of the toolhead fed by the CPAP hose, and the bed as it
# rides now: the four bowl Z carriages (the CAD's own) levelled, each with its brass T8 nut in the bowl
# and a steel ball joint on its arm (a cup, a ball on a stud into the bed), the bed cut to land on the
# four joints. The old X/Y limit-switch brackets are gone. light.glb takes the printed parts' meshes
# from assembly.glb, so the prints are not torn by the light file's decimation. The hoses, the loom and
# the PTFE move with the head, so the site draws them (hydra-print.js), not this file.
#
# Re-run from the repository root (works in place, and again on its own output):
#   /Applications/Blender.app/Contents/MacOS/Blender -b -P cad/blender/scrappy.py
# Options after "--": the GLBs to finish (default: the zerog-hydra assembly.glb, then light.glb).
# Nothing is decimated; export flags are tools/pack-glb-blender.py's, so node names are kept.
# Blender is z up; three's (x, y, z) is Blender (x, -z, y), metres, the printer's front -y here.
import bpy, bmesh, math, os, sys
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
FILES = argv or [os.path.join(ROOT, 'cad/models/2026-12-04/zerog-hydra', f) for f in ('assembly.glb', 'light.glb')]
B = lambda x, y, z: Vector((x, -z, y))   # three's model frame to Blender's


def colour(m, rgb, metal=None, rough=None):
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1)
    if metal is not None: b.inputs['Metallic'].default_value = metal
    if rough is not None: b.inputs['Roughness'].default_value = rough
    return m


# The Z carriages (Blender frame): each lead screw's axis and the hole at its arm's tip where the ball
# joint stands, and its MGN9 block. ARM is the height every arm's top is levelled to, under the bed's
# underside (BED) by the joint: a 12 mm cup, the ball and its stud.
CARRIAGES = {'COMPOUND.003': ((.1276, .1545), (.0802, .0965), 'MGN Carriage (1)'),
             'COMPOUND.004': ((-.1279, .1545), (-.081, .097), 'MGN Carriage (2)'),
             'COMPOUND.005': ((-.1279, -.1013), (-.083, -.0794), 'MGN Carriage (2)(Mirror)'),
             'Z_Carriage_Left(Mirror)': ((.1276, -.1013), (.0774, -.0784), 'MGN Carriage (1)(Mirror)')}
ARM, BED = .248, .269
# The bed cut to the joints, its edges just past them: x0, x1, y0, y1 (front -y).
BEDS = {'bed_plate': (-.088, .088, -.086, .104), 'bed_sheet': (-.086, .086, -.084, .102), 'bed_sheet_tab': (-.02, .02, -.098, -.0835)}


def world(o): return [o.matrix_world @ v.co for v in o.data.vertices]


def lift(o, d, above=None):
    # Up by d: the whole object, or only its vertices above a height (a carriage cast in one with its foot).
    if above is None: o.matrix_world = Matrix.Translation((0, 0, d)) @ o.matrix_world; return
    step = o.matrix_world.inverted().to_3x3() @ Vector((0, 0, d))
    for v in o.data.vertices:
        if (o.matrix_world @ v.co).z > above: v.co += step


def solid(bm, kind, r, h, at, segments=24):
    m = Matrix.Translation(at)
    if kind == 'ball': bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=r, matrix=m)
    else: bmesh.ops.create_cone(bm, cap_ends=True, segments=segments, radius1=r, radius2=r, depth=h, matrix=m @ Matrix.Translation((0, 0, h / 2)))


def part(name, parent, material, build):
    bm = bmesh.new(); build(bm)
    mesh = bpy.data.meshes.new(name); bm.to_mesh(mesh); bm.free()
    for poly in mesh.polygons: poly.use_smooth = abs(poly.normal.z) < .9   # round sides smooth, flat caps
    mesh.materials.append(material)
    o = bpy.data.objects.new(name, mesh); bpy.context.scene.collection.objects.link(o)
    o.parent = parent; o.matrix_parent_inverse = parent.matrix_world.inverted()


def box(bm, lo, hi):
    c = [(a + b) / 2 for a, b in zip(lo, hi)]
    bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Translation(c) @ Matrix.Diagonal((*(b - a for a, b in zip(lo, hi)), 1)))


def cyl(bm, r, h, at, axis='z', segments=16):
    turn = {'z': Matrix(), 'x': Matrix.Rotation(math.pi / 2, 4, 'Y'), 'y': Matrix.Rotation(-math.pi / 2, 4, 'X')}[axis]
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segments, radius1=r, radius2=r, depth=h, matrix=Matrix.Translation(at) @ turn @ Matrix.Translation((0, 0, h / 2)))


def flat(name, parent, material, bm):
    # A mesh of its own, world placed under parent, flat shaded (boxes and small round parts).
    mesh = bpy.data.meshes.new(name); bm.to_mesh(mesh); bm.free(); mesh.materials.append(material)
    o = bpy.data.objects.new(name, mesh); bpy.context.scene.collection.objects.link(o)
    o.parent = parent; o.matrix_parent_inverse = parent.matrix_world.inverted()
    return o


# The front doors' hinges: the CAD's two at the top (white now, as printed), and the same again near the
# foot of each front corner. Each hinge's door leaf (in from the pivot, hydra-print.js HINGE.x) and its
# VHB tape go into one mesh per door, 'Scrappy right hinge leaves' / '... tape', which dressHydra turns
# with the door; the part on the extrusion stays.
PIVOT, DROP = .1571, -.375


def hinges(objs, mats, white):
    for o in objs:
        if o.name.startswith('door_hinge'): o.data.materials[0] = white
    if objs.get('Scrappy right hinge leaves'): return   # already split, on a second run
    root = objs['bed_plate'].parent
    for side, empty in (('right', 'door hinge'), ('left', 'door hinge.001')):
        parts = [c for c in objs[empty].children if c.type == 'MESH']
        hinge = next(c for c in parts if c.name.startswith('door_hinge')); tape = next(c for c in parts if c.name.startswith('VHB'))
        leaves, sticky = bmesh.new(), bmesh.new()
        for dz in (0, DROP):
            for src, bm, keep in ((hinge, leaves, True), (tape, sticky, False)):
                t = bmesh.new(); t.from_mesh(src.data); t.transform(Matrix.Translation((0, 0, dz)) @ src.matrix_world)
                if keep: bmesh.ops.delete(t, geom=[f for f in t.faces if abs(f.calc_center_median().x) >= PIVOT], context='FACES')
                m = bpy.data.meshes.new('tmp'); t.to_mesh(m); t.free(); bm.from_mesh(m); bpy.data.meshes.remove(m)
        flat(f'Scrappy {side} hinge leaves', root, white, leaves)
        flat(f'Scrappy {side} hinge tape', root, tape.data.materials[0], sticky)
        objs.remove(tape)
        t = bmesh.new(); t.from_mesh(hinge.data); w = hinge.matrix_world
        bmesh.ops.delete(t, geom=[f for f in t.faces if abs((w @ f.calc_center_median()).x) < PIVOT], context='FACES')
        t.to_mesh(hinge.data); t.free()
        for c in [c for c in objs[empty].children if c.type == 'MESH']:   # the bottom hinge: what stays, copied down
            d = objs.new('Scrappy bottom ' + c.name, c.data.copy()); bpy.context.scene.collection.objects.link(d)
            d.parent = c.parent; d.matrix_world = Matrix.Translation((0, 0, DROP)) @ c.matrix_world


# The X/Y steppers as Aloe's are: closed-loop NEMA17s, grey bodies with black end caps, each with its
# driver on its back (up here, the shafts point down): a black 42 mm housing with chamfered corners and a
# counterbored screw in each, a blue OLED module set in its face (seven pins along its top, the dark
# glass under them), red JST sockets in its left side and bottom edge, a red pin header out of its top
# edge and two white buttons with a slot between them on its right. The screen's top is to the back, so
# it reads from the front.
def steppers(objs, mats):
    def mat(name, rgb, metal, rough):
        m = mats.get(name) or mats.new(name); m.use_nodes = True; return colour(m, rgb, metal, rough)
    body, cap = mat('stepper_body', (.42, .43, .45), .7, .4), mat('stepper_cap', (.02, .02, .022), .6, .45)
    kinds = {'driver_black': ((.012, .012, .013), 0, .55), 'driver_hole': ((.002, .002, .002), 0, .8), 'driver_screw': ((.5, .5, .52), 1, .35),
             'oled_board': ((.01, .09, .42), 0, .45), 'oled_glass': ((.004, .005, .008), 0, .08), 'driver_pin': ((.75, .6, .3), 1, .3),
             'jst_red': ((.55, .03, .02), 0, .5), 'driver_button': ((.85, .85, .83), 0, .5)}
    bms = {k: bmesh.new() for k in kinds}
    for o in [o for o in objs if o.name.startswith('Scrappy driver')]: objs.remove(o)
    for name in ('Nema17', 'Nema17(Mirror)'):
        meshes = [c for c in objs[name].children_recursive if c.type == 'MESH']
        for c in meshes:
            for i, m in enumerate(c.data.materials):
                if m and m.name == 'mat_7': c.data.materials[i] = cap
                elif m and m.name == 'mat_10': c.data.materials[i] = body
        ps = [p for c in meshes for p in world(c)]
        cx, cy = (min(p.x for p in ps) + max(p.x for p in ps)) / 2, (min(p.y for p in ps) + max(p.y for p in ps)) / 2
        z0, H, R = max(p.z for p in ps), .013, .021
        at = lambda x, y, z: (cx + x, cy + y, z0 + z)
        # The housing: a 42 mm square, its corners chamfered 4 mm, 13 mm deep.
        bm, c = bms['driver_black'], R - .004
        ring = [bm.verts.new(at(x, y, 0)) for x, y in ((c, -R), (R, -c), (R, c), (c, R), (-c, R), (-R, c), (-R, -c), (-c, -R))]
        face = bm.faces.new(ring)
        top = bmesh.ops.extrude_face_region(bm, geom=[face])['geom']
        bmesh.ops.translate(bm, verts=[v for v in top if isinstance(v, bmesh.types.BMVert)], vec=(0, 0, H))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        for sx in (-1, 1):
            for sy in (-1, 1):   # the counterbores, a cap screw down each
                cyl(bms['driver_hole'], .0032, .0002, at(sx * .0155, sy * .0155, H))
                cyl(bms['driver_screw'], .0024, .0002, at(sx * .0155, sy * .0155, H + .0001), segments=12)
        box(bms['oled_board'], at(-.0135, -.0115, H), at(.0135, .0125, H + .0004))   # the OLED module, set in
        box(bms['oled_glass'], at(-.012, -.0095, H + .0004), at(.012, .0045, H + .001))   # 24 x 14 mm
        for k in range(7):   # GND VCC D0 D1 RES DC CS along its top
            cyl(bms['driver_pin'], .0005, .0015, at((k - 3) * .00254, .0092, H + .0004), segments=6)
        box(bms['jst_red'], at(-R - .0015, -.005, .0035), at(-R + .002, .005, .0095))   # 4 pin, left side
        box(bms['driver_hole'], at(-R - .0016, -.004, .0045), at(-R - .001, .004, .0085))
        box(bms['jst_red'], at(-.008, -R - .0015, .0035), at(.008, -R + .002, .0095))   # 6 pin, bottom edge
        box(bms['driver_hole'], at(-.007, -R - .0016, .0045), at(.007, -R - .001, .0085))
        box(bms['jst_red'], at(-.006, R - .001, .004), at(.006, R + .0015, .0065))      # the pin header, top edge
        for k in range(5): cyl(bms['driver_pin'], .0003, .003, at((k - 2) * .00254, R + .0015, .00525), 'y', 6)
        for sy in (-1, 1): cyl(bms['driver_button'], .0016, .0012, at(R, sy * .0045, .0065), 'x', 12)   # buttons, right side
        box(bms['driver_hole'], at(R - .0001, -.0007, .004), at(R + .0002, .0007, .009))   # the slot between them
    root = objs['bed_plate'].parent
    for k, (rgb, metal, rough) in kinds.items(): flat('Scrappy driver ' + k, root, mat(k, rgb, metal, rough), bms[k])
    print('DRIVERS', sum(len(o.data.polygons) for o in objs if o.name.startswith('Scrappy driver')), 'faces')


def detail(path):
    # The printed parts' meshes in the full export, by name, with their places, kept once it is cleared.
    bpy.ops.import_scene.gltf(filepath=path)
    keep = {o.name: (o.data.copy(), o.matrix_world.copy()) for o in bpy.data.objects
            if o.type == 'MESH' and not o.name.startswith(('Scrappy', 'door_hinge')) and any(m and m.name == 'printed_white' for m in o.data.materials)}
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    for m in bpy.data.materials: m.name = 'detail ' + m.name
    return keep


def finish(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    full = path.replace('light.glb', 'assembly.glb')
    keep = detail(full) if full != path and os.path.exists(full) else {}
    bpy.ops.import_scene.gltf(filepath=path)
    mats, objs = bpy.data.materials, bpy.data.objects
    for name, (data, mw) in keep.items():
        o = objs.get(name)
        if not o or o.type != 'MESH': continue
        data.transform(o.matrix_world.inverted() @ mw)
        for i, m in enumerate(data.materials): data.materials[i] = mats.get(m.name.removeprefix('detail ')) or m
        o.data = data
    # The prints: ivory white PLA, as in the photos. finish.js reads a material named printed_* as a print.
    white = mats.get('printed_white') or mats['printed_teal']
    white.name = 'printed_white'
    colour(white, (.86, .85, .80), 0, .7)
    colour(mats['bed_textured_pei'], (.48, .305, .12), .6, .45)   # gold textured PEI
    colour(mats['mat_9'], (.02, .02, .022), .6, .45)              # the X/Y steppers' bodies
    colour(mats['mat_32'], (.015, .015, .016), 0, .5)             # the 25 mm fan's black frame
    for name in ('mat_12', 'mat_13'): colour(mats[name], (.025, .025, .027), .6, .45)  # the Z steppers
    # Where the CAD put the print colour on metal: the X extrusion black, the idler, spacers and lead
    # screws steel.
    for o in objs:
        if o.type != 'MESH': continue
        for slot in o.material_slots:
            if slot.material != white: continue
            if o.name == 'X Rail 2020': slot.material = mats['extrusion_black_anodized']
            elif o.name.startswith(('GT2 20T Idler', 'M5 1mm Spacer', 'NEMA17 Leadscrew')): slot.material = mats['mat_1']
            elif o.name in ('Lid', 'Main Shell'): slot.material = mats['bed_aluminium']   # the PSU's case
    hinges(objs, mats, white)
    steppers(objs, mats)
    # The duct, part of the toolhead so it moves with it: an inlet stem up the middle for the CPAP hose,
    # two arms round the 25 mm fan, their tips turned in under the heater block at the nozzle.
    if objs.get('Scrappy duct'): objs.remove(objs['Scrappy duct'])
    cx, zf = -.0785, .068   # the nozzle's x, the duct's front plane (the fan's face is at .06)
    curve = bpy.data.curves.new('Scrappy duct', 'CURVE')
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution, curve.resolution_u, curve.use_fill_caps = '3D', 1, 3, 10, True

    def run(points):
        s = curve.splines.new('BEZIER'); s.bezier_points.add(len(points) - 1)
        for p, (x, y, z, r) in zip(s.bezier_points, points):
            p.co = B(x, y, z); p.radius = r; p.handle_left_type = p.handle_right_type = 'AUTO'
    run([(cx, .503, zf, .0085), (cx, .52, zf, .0095), (cx, .536, zf, .0095)])
    for s in (-1, 1):
        run([(cx + s * .003, .513, zf, .0055), (cx + s * .013, .502, zf, .0055), (cx + s * .021, .484, zf, .0055),
             (cx + s * .022, .462, zf - .001, .005), (cx + s * .019, .447, zf - .006, .0047), (cx + s * .015, .440, .054, .0043),
             (cx + s * .0125, .4375, .047, .004)])
    temp = objs.new('duct curve', curve); bpy.context.scene.collection.objects.link(temp)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(temp.evaluated_get(depsgraph)); mesh.name = 'Scrappy duct'
    objs.remove(temp); bpy.data.curves.remove(curve)
    for poly in mesh.polygons: poly.use_smooth = True
    mesh.materials.append(white)
    duct = objs.new('Scrappy duct', mesh); bpy.context.scene.collection.objects.link(duct)
    head = objs['Sherpa toolhead']
    duct.parent = head; duct.matrix_parent_inverse = head.matrix_world.inverted()
    print('DUCT', path, 'tris', sum(len(p.vertices) - 2 for p in mesh.polygons))
    # The old X and Y limit switches' brackets (the hanging plate with two pins, the small L): gone.
    if objs.get('COMPOUND.002'): objs.remove(objs['COMPOUND.002'])
    # The Z carriages levelled, their arms all at ARM, each MGN9 block 30 mm under its arm's top.
    root, floors = objs['bed_plate'].parent, {}
    for name, ((sx, sy), _, block) in CARRIAGES.items():
        o, whole = objs[name], name.startswith('Z_Carriage')
        top = max(p.z for p in world(o) if p.z > .15 and math.hypot(p.x - sx, p.y - sy) > .035)
        lift(o, ARM - top, None if whole else .15)
        floors[name] = max(p.z for p in world(o) if p.z > .15 and .007 < math.hypot(p.x - sx, p.y - sy) < .012)
        meshes = [c for c in objs[block].children_recursive if c.type == 'MESH']
        lift(objs[block], ARM - .03 - max(p.z for c in meshes for p in world(c)))
    for name, (x0, x1, y0, y1) in BEDS.items():
        o = objs[name]; ps = world(o); inv = o.matrix_world.inverted()
        lo = [min(p[k] for p in ps) for k in (0, 1)]; hi = [max(p[k] for p in ps) for k in (0, 1)]
        for v, p in zip(o.data.vertices, ps):
            v.co = inv @ Vector((x0 + (p.x - lo[0]) / (hi[0] - lo[0]) * (x1 - x0), y0 + (p.y - lo[1]) / (hi[1] - lo[1]) * (y1 - y0), p.z))
    # The joints and nuts, riding with the bed: in one group dressHydra takes into the bed.
    if objs.get('Scrappy Z joints'):
        for c in objs['Scrappy Z joints'].children: objs.remove(c)
        objs.remove(objs['Scrappy Z joints'])
    group = objs.new('Scrappy Z joints', None); bpy.context.scene.collection.objects.link(group)
    group.parent = root; group.matrix_parent_inverse = root.matrix_world.inverted(); bpy.context.view_layer.update()
    steel = mats.get('steel_joint') or colour(mats.new('steel_joint'), (.62, .62, .64), 1, .3)
    brass = mats.get('brass_nut') or colour(mats.new('brass_nut'), (.78, .56, .25), 1, .35)
    for m in (steel, brass): m.use_nodes = True
    colour(steel, (.62, .62, .64), 1, .3); colour(brass, (.78, .56, .25), 1, .35)

    def joints(bm):
        for (_, (bx, by), _) in CARRIAGES.values():
            solid(bm, 'cyl', .0075, .012, (bx, by, ARM))                  # the cup on the arm
            solid(bm, 'ball', .0045, 0, (bx, by, ARM + .0135))            # its ball
            solid(bm, 'cyl', .0025, BED - ARM - .0135, (bx, by, ARM + .0135), 12)   # the stud up into the bed

    def nuts(bm):
        for name, ((sx, sy), _, _) in CARRIAGES.items():
            solid(bm, 'cyl', .011, .0035, (sx, sy, floors[name]), 32)     # the T8 nut's flange on the bowl's floor
            solid(bm, 'cyl', .0065, .004, (sx, sy, floors[name] + .0035), 24)

    def screws(bm):
        for name, ((sx, sy), _, _) in CARRIAGES.items():
            for k in range(4):
                a = k * math.pi / 2 + math.pi / 4
                solid(bm, 'cyl', .0024, .0025, (sx + .008 * math.cos(a), sy + .008 * math.sin(a), floors[name] + .0035), 12)
    part('Scrappy ball joints', group, steel, joints)
    part('Scrappy T8 flanges', group, brass, nuts)
    part('Scrappy nut screws', group, mats['mat_10'], screws)
    print('FLOORS', {k: round(v, 4) for k, v in floors.items()})
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_apply=True, export_yup=True, export_extras=False)


for path in FILES: finish(path)
