# The room's window at night, rebuilt for Cycles: the double-hung sash window behind the desk in
# the TrainUI room (trainui-room.js, nyc-window.js) with real glass, sheers and a 3D Manhattan
# outside, looking north from Midtown over Central Park to Harlem, the Bronx and the GW Bridge.
#
# Re-render (GPU, Metal), from the repository root:
#   /Applications/Blender.app/Contents/MacOS/Blender -b -P cad/blender/nyc-window.py -- --samples 384
# Options after "--": --samples N, --scale PERCENT (of 1920x1080), --cams front,oblique,sill,
#   --exposure EV, --white KELVIN, --no-render (only rebuild and save the .blend),
#   --room DIR (import the site's whole room from a dump-room.js dump and add the wide 'room' camera:
#   --cams room,front,oblique,sill). Writes cad/blender/nyc-window.blend,
#   cad/blender/renders/nyc-window-<cam>.png and, at full size, cad/stills/blender/nyc-window-<cam>.webp.
# Coordinates are the room's three.js ones turned Z-up: three (x, y, z) is Blender (x, -z, y),
# in metres. The back wall's inside face is y = 0, the room at y < 0, the city at y > 0.
import bpy, bmesh, math, json, os, random, sys
import numpy as np
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
opt = lambda name, default: argv[argv.index(name) + 1] if name in argv else default
SAMPLES, SCALE = int(opt('--samples', 384)), int(opt('--scale', 100))
CAMS = opt('--cams', 'front,oblique,sill').split(',')
ROOM = opt('--room', None)  # a dump of the site's room (dump-room.js): import it round the window

# The window as the room places it (trainui-room.js): centre, width and height of the opening.
WX, WZ, WW, WH = -.3, 1.6, .66, 1.0
X0, X1, Z0, Z1 = WX - WW / 2, WX + WW / 2, WZ - WH / 2, WZ + WH / 2
THICK = .30          # a pre-war masonry wall; the frame sits in its inner half
ALT = 120.0          # the room's floor above the street (about the 35th floor)
GROUND = -ALT

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
srgb = lambda h: tuple(((c / 255 + .055) / 1.055) ** 2.4 if c / 255 > .04045 else c / 255 / 12.92 for c in ((h >> 16) & 255, (h >> 8) & 255, h & 255))


# ---------------------------------------------------------------- node helpers
class Nodes:
    def __init__(self, tree):
        self.t = tree; self.n = tree.nodes; self.l = tree.links
        for node in list(self.n):
            if node.bl_idname not in ('ShaderNodeOutputMaterial', 'ShaderNodeOutputWorld'): self.n.remove(node)
        self.out = next(iter(self.n), None) or self.n.new('ShaderNodeOutputWorld' if isinstance(tree.id_data, bpy.types.World) else 'ShaderNodeOutputMaterial')

    def put(self, sock, v):
        if isinstance(v, bpy.types.NodeSocket): self.l.new(v, sock)
        elif isinstance(v, bpy.types.Node): self.l.new(v.outputs[0], sock)
        elif v is not None: sock.default_value = v

    def node(self, kind, inputs=(), **props):
        node = self.n.new(kind)
        for k, v in props.items(): setattr(node, k, v)
        for k, v in (inputs.items() if isinstance(inputs, dict) else enumerate(inputs)): self.put(node.inputs[k], v)
        return node

    def m(self, op, a, b=None, c=None):
        return self.node('ShaderNodeMath', [a, b, c], operation=op).outputs[0]

    def v(self, op, a, b=None, s=None):
        node = self.node('ShaderNodeVectorMath', operation=op)
        self.put(node.inputs[0], a); self.put(node.inputs[1], b)
        if s is not None: self.put(node.inputs[2] if op in ('MULTIPLY_ADD', 'FACEFORWARD', 'WRAP') else node.inputs['Scale'], s)
        return node.outputs['Value' if op in ('DOT_PRODUCT', 'LENGTH', 'DISTANCE') else 'Vector']

    def xyz(self, vec):
        return self.node('ShaderNodeSeparateXYZ', [vec]).outputs

    def vec(self, x, y, z):
        return self.node('ShaderNodeCombineXYZ', [x, y, z]).outputs[0]

    def mix(self, a, b, t):  # a + (b - a) t for floats
        return self.m('MULTIPLY_ADD', self.m('SUBTRACT', b, a), t, a)

    def attr(self, name):
        return self.node('ShaderNodeAttribute', attribute_name=name, attribute_type='GEOMETRY').outputs['Fac']

    def bsdf(self, **inputs):
        return self.node('ShaderNodeBsdfPrincipled', {k.replace('_', ' '): v for k, v in inputs.items()})

    def done(self, shader):
        self.put(self.out.inputs['Surface'], shader)


def material(name, build):
    mat = bpy.data.materials.new(name)
    if hasattr(mat, 'use_nodes'): mat.use_nodes = True
    g = Nodes(mat.node_tree)
    g.done(build(g))
    return mat


def haze(g, shader, far=5500., colour=(.5, .36, .27), strength=.022):
    """Aerial perspective: the far city fades into the warm grey of the light over it."""
    d = g.node('ShaderNodeCameraData').outputs['View Distance']
    t = g.m('SUBTRACT', 1, g.m('EXPONENT', g.m('DIVIDE', d, -far)))
    glow = g.node('ShaderNodeEmission', {'Color': (*colour, 1), 'Strength': strength})
    return g.node('ShaderNodeMixShader', [t, shader, glow])


def bump(g, scale, strength, distance=.001, detail=4.):
    n = g.node('ShaderNodeTexNoise', {'Scale': scale, 'Detail': detail})
    return g.node('ShaderNodeBump', {'Strength': strength, 'Distance': distance, 'Height': n.outputs['Fac']}).outputs['Normal']


# ---------------------------------------------------------------- materials
PLASTER = material('plaster', lambda g: g.bsdf(Base_Color=(*srgb(0xefeee9), 1), Roughness=.88, Normal=bump(g, 900, .08)))
PAINT = material('frame paint', lambda g: g.bsdf(Base_Color=(*srgb(0xf1e9dc), 1), Roughness=.32, Coat_Weight=.15,
                                                 Normal=bump(g, 300, .04, .0005)))
BRASS = material('brass', lambda g: g.bsdf(Base_Color=(.86, .62, .32, 1), Metallic=1, Roughness=.28))
BRONZE = material('rod', lambda g: g.bsdf(Base_Color=(*srgb(0x2a2420), 1), Metallic=.8, Roughness=.4))
SKIRT = material('skirting', lambda g: g.bsdf(Base_Color=(*srgb(0x9a6b3f), 1), Roughness=.55))
FLOOR = material('oak floor', lambda g: g.bsdf(Base_Color=(*srgb(0x8a5a32), 1), Roughness=.45, Normal=bump(g, 40, .05)))
WHITE = material('lamp white', lambda g: g.bsdf(Base_Color=(*srgb(0xe9e8e4), 1), Roughness=.35, Metallic=.1))


def build_glass(g):
    # Old drawn glass: faintly wavy, a little dust, IOR 1.52.
    wave = g.node('ShaderNodeTexNoise', {'Scale': 9, 'Detail': 1})
    normal = g.node('ShaderNodeBump', {'Strength': .025, 'Distance': .002, 'Height': wave.outputs['Fac']}).outputs['Normal']
    dust = g.node('ShaderNodeTexNoise', {'Scale': 60, 'Detail': 8})
    rough = g.node('ShaderNodeMapRange', {'Value': dust.outputs['Fac'], 'From Min': .45, 'From Max': .75, 'To Min': 0, 'To Max': .06})
    return g.bsdf(Base_Color=(1, 1, 1, 1), Roughness=rough.outputs[0], IOR=1.52, Transmission_Weight=1, Normal=normal)
GLASS = material('window glass', build_glass)


def build_sheer(g):
    # A sheer voile: thin-walled, light through it, a fine weave in its density.
    weave = g.node('ShaderNodeTexWave', {'Scale': 900, 'Distortion': 1.5}, wave_type='BANDS')
    see = g.mix(.62, .5, weave.outputs['Fac'])
    cloth = g.bsdf(Base_Color=(*srgb(0xf6e6d2), 1), Roughness=.9, Thin_Wall=True, Transmission_Weight=.55,
                   Sheen_Weight=.6, Sheen_Tint=(1, .95, .9, 1))
    return g.node('ShaderNodeMixShader', [see, cloth, g.node('ShaderNodeBsdfTransparent')])
SHEER = material('sheer', build_sheer)


def build_walnut(g):
    co = g.node('ShaderNodeTexCoord').outputs['Object']
    s = g.node('ShaderNodeMapping', {'Vector': co, 'Scale': (1, 18, 1)})
    rings = g.node('ShaderNodeTexWave', {'Vector': s, 'Scale': 3, 'Distortion': 9, 'Detail': 4}, wave_type='BANDS', bands_direction='Y')
    ramp = g.node('ShaderNodeValToRGB', [rings.outputs['Fac']])
    ramp.color_ramp.elements[0].color = (*srgb(0x24150d), 1); ramp.color_ramp.elements[1].color = (*srgb(0x5a3a26), 1)
    return g.bsdf(Base_Color=ramp, Roughness=.38, Coat_Weight=.4, Coat_Roughness=.15)
WALNUT = material('walnut', build_walnut)


def build_mat(g):
    p = g.node('ShaderNodeTexCoord').outputs['Object']
    x, y, _ = g.xyz(p)
    line = lambda c, step, w: g.m('LESS_THAN', g.m('PINGPONG', g.m('DIVIDE', c, step), .5), w)
    grid = g.m('MAXIMUM', g.m('MAXIMUM', line(x, .01, .04), line(y, .01, .04)), g.m('MAXIMUM', line(x, .08, .015), line(y, .08, .015)))
    col = g.v('ADD', srgb(0x21563a), g.v('SCALE', (.5, .6, .5), s=g.m('MULTIPLY', grid, .5)))
    return g.bsdf(Base_Color=col, Roughness=.8)
CUTMAT = material('cutting mat', build_mat)


def build_brick(g):
    co = g.node('ShaderNodeTexCoord').outputs['Object']
    b = g.node('ShaderNodeTexBrick', {'Vector': co, 'Color1': (*srgb(0x5e2e22), 1), 'Color2': (*srgb(0x4a2419), 1), 'Mortar': (*srgb(0x8a8478), 1),
                                       'Scale': 1, 'Mortar Size': .01, 'Brick Width': .215, 'Row Height': .075})
    return g.bsdf(Base_Color=b.outputs['Color'], Roughness=.85, Normal=g.node('ShaderNodeBump', {'Strength': .3, 'Height': b.outputs['Fac']}).outputs['Normal'])
BRICK = material('brick', build_brick)
LIMESTONE = material('limestone', lambda g: g.bsdf(Base_Color=(*srgb(0xb8b0a0), 1), Roughness=.8, Normal=bump(g, 120, .2)))


def build_shade(g):  # the floor lamp's linen drum, lit from inside
    return g.bsdf(Base_Color=(*srgb(0xf3e2c4), 1), Roughness=.9, Thin_Wall=True, Transmission_Weight=.6,
                  Emission_Color=(*srgb(0xffc88a), 1), Emission_Strength=.12)
LINEN = material('lamp linen', build_shade)
BULB = material('bulb', lambda g: g.node('ShaderNodeEmission', {'Color': (*srgb(0xfff3dd), 1), 'Strength': 25}))


def build_city(g):
    geo = g.node('ShaderNodeNewGeometry')
    P, N = geo.outputs['Position'], geo.outputs['True Normal']
    px, py, pz = g.xyz(P)
    nx, ny, nz = g.xyz(N)
    bid, lit, kind = g.attr('bid'), g.attr('lit'), g.attr('kind')  # kind: 0 masonry, 1 curtain wall, 2 office grid
    side = g.m('GREATER_THAN', g.m('ABSOLUTE', nx), .5)
    roof = g.m('GREATER_THAN', nz, .5)
    u = g.mix(px, py, side)
    bay = g.m('MULTIPLY_ADD', bid, 1.8, 2.2)
    storey = g.m('MULTIPLY_ADD', g.m('FRACT', g.m('MULTIPLY', bid, 7.31)), .7, 3.2)
    cu, cv = g.m('DIVIDE', u, bay), g.m('DIVIDE', g.m('ADD', pz, 1000), storey)
    iu, iv = g.m('FLOOR', cu), g.m('FLOOR', cv)
    fu, fv = g.m('FRACT', cu), g.m('FRACT', cv)
    box = lambda f, a, b: g.m('MULTIPLY', g.m('GREATER_THAN', f, a), g.m('LESS_THAN', f, b))
    punched = g.m('MULTIPLY', box(fu, .2, .8), box(fv, .3, .86))
    glazed = g.m('MULTIPLY', box(fu, .03, .97), box(fv, .08, .97))
    is_glass = g.m('GREATER_THAN', kind, .5)
    win = g.m('MULTIPLY', g.mix(punched, glazed, is_glass), g.m('SUBTRACT', 1, roof))
    # A curtain wall's offices light in runs along a floor, not window by window.
    run = g.m('FLOOR', g.m('DIVIDE', iu, g.mix(1, 6, is_glass)))
    noise = g.node('ShaderNodeTexWhiteNoise', [g.vec(run, iv, g.m('MULTIPLY', bid, 937))], noise_dimensions='3D')
    r, (r2, r3, _) = noise.outputs['Value'], g.xyz(noise.outputs['Color'])
    on = g.m('MULTIPLY', g.m('LESS_THAN', r, lit), win)
    kelvin = g.m('ADD', g.m('MULTIPLY_ADD', g.m('POWER', r2, 2), 2000, 2500), g.m('MULTIPLY', is_glass, 700))
    light = g.node('ShaderNodeBlackbody', [kelvin]).outputs['Color']
    # Shades drawn in some: dimmer and warmer; a few TVs glow blue.
    strength = g.m('MULTIPLY', on, g.m('MULTIPLY_ADD', g.m('POWER', r3, 2), 2.2, .35))
    # An office floor is not one flat band: each window of a run its own brightness (desks, blinds, a dark
    # meeting room), the ceiling lights brighter at the top of the glass, and the whole floor dimmer than a flat.
    pane = g.node('ShaderNodeTexWhiteNoise', [g.vec(iu, iv, g.m('MULTIPLY', bid, 311))], noise_dimensions='3D').outputs['Value']
    office = g.m('MULTIPLY', g.m('MULTIPLY_ADD', pane, .7, .3), g.m('MULTIPLY_ADD', fv, .5, .35))
    strength = g.m('MULTIPLY', strength, g.mix(1, office, is_glass))
    tv = g.m('MULTIPLY', on, g.m('GREATER_THAN', r3, .96))
    emit = g.v('ADD', g.v('SCALE', light, s=strength), g.v('SCALE', (.25, .45, 1.6), s=tv))
    # Street light washing up the lowest floors.
    up = g.m('MULTIPLY', g.m('EXPONENT', g.m('DIVIDE', g.m('SUBTRACT', pz, GROUND), -14)), g.m('SUBTRACT', 1, roof))
    emit = g.v('ADD', emit, g.v('SCALE', (1., .55, .25), s=g.m('MULTIPLY', up, .35)))
    tone = g.m('MULTIPLY_ADD', g.m('FRACT', g.m('MULTIPLY', bid, 13.7)), .1, .03)
    wall = g.vec(g.m('MULTIPLY', tone, 1.05), tone, g.m('MULTIPLY', tone, .95))
    col = g.v('ADD', g.v('SCALE', wall, s=g.m('SUBTRACT', 1, win)), g.v('SCALE', (.006, .008, .012), s=win))
    shader = g.bsdf(Base_Color=col, Roughness=g.mix(.85, .06, win), Specular_IOR_Level=g.mix(.3, .8, win), Emission_Color=emit, Emission_Strength=1)
    return haze(g, shader)
CITY = material('city', build_city)


def build_street(g):
    # Asphalt with the Manhattan grid lit: avenues every 250 m, streets every 80 m, traffic on them.
    P = g.node('ShaderNodeNewGeometry').outputs['Position']
    px, py, _ = g.xyz(P)
    lane = lambda c, step, half: g.m('LESS_THAN', g.m('ABSOLUTE', g.m('SUBTRACT', g.m('FRACT', g.m('DIVIDE', c, step)), .5)), half / step)
    ave, st = lane(g.m('ADD', px, 125), 250, 13), lane(g.m('ADD', py, 40), 80, 8)
    road = g.m('MAXIMUM', ave, st)
    # Cars in lanes 3.5 m wide along the avenues, each lane its own string of them. The avenues are one-way,
    # every other one each way: tail lights deep red on those running away, white headlights on the rest.
    avenue = g.m('FLOOR', g.m('DIVIDE', g.m('ADD', px, 125), 250))
    lane_id = g.m('FLOOR', g.m('DIVIDE', px, 3.5))
    # Seen from 35 floors up a car is a point of light: short, in the middle of its lane, on dark asphalt.
    cars = g.node('ShaderNodeTexNoise', {'Vector': g.vec(g.m('MULTIPLY', lane_id, 7.3), g.m('MULTIPLY', py, .3), 0), 'Scale': 1, 'Detail': 0})
    in_lane = g.m('LESS_THAN', g.m('ABSOLUTE', g.m('SUBTRACT', g.m('FRACT', g.m('DIVIDE', px, 3.5)), .5)), .18)
    traffic = g.m('MULTIPLY', g.m('MULTIPLY', ave, in_lane), g.m('GREATER_THAN', cars.outputs['Fac'], .68))
    away = g.m('GREATER_THAN', g.m('FRACT', g.m('DIVIDE', avenue, 2)), .25)
    tail = g.v('SCALE', (1., .02, .01), s=g.m('MULTIPLY', traffic, g.m('MULTIPLY', away, 1.6)))
    head = g.v('SCALE', (1., .86, .7), s=g.m('MULTIPLY', traffic, g.m('MULTIPLY', g.m('SUBTRACT', 1, away), .8)))
    glow = g.v('ADD', g.v('SCALE', (1, .55, .25), s=g.m('MULTIPLY', road, .12)), g.v('ADD', tail, head))
    return haze(g, g.bsdf(Base_Color=(.02, .02, .022, 1), Roughness=.7, Emission_Color=glow, Emission_Strength=1))
STREET = material('streets', build_street)


def build_park(g):
    # Central Park at night: dark crowns, lamps along the paths, the transverse roads across.
    P = g.node('ShaderNodeNewGeometry').outputs['Position']
    px, py, _ = g.xyz(P)
    crowns = g.node('ShaderNodeTexNoise', {'Scale': .08, 'Detail': 6, 'Roughness': .6, 'Vector': P})
    dark = g.vec(g.m('MULTIPLY', crowns.outputs['Fac'], .012), g.m('MULTIPLY', crowns.outputs['Fac'], .018), .006)
    paths = g.node('ShaderNodeTexNoise', {'Scale': .004, 'Detail': 2, 'Vector': P})
    on_path = g.m('LESS_THAN', g.m('ABSOLUTE', g.m('SUBTRACT', paths.outputs['Fac'], .5)), .03)
    vor = g.node('ShaderNodeTexVoronoi', {'Scale': .05, 'Vector': P})
    lamp = g.m('MULTIPLY', g.m('LESS_THAN', vor.outputs['Distance'], .1), on_path)
    trans = g.m('LESS_THAN', g.m('ABSOLUTE', g.m('SUBTRACT', g.m('FRACT', g.m('DIVIDE', g.m('SUBTRACT', py, 1180), 1040)), .5)), .006)
    glow = g.v('ADD', g.v('SCALE', (1, .7, .38), s=g.m('MULTIPLY', lamp, 6)), g.v('SCALE', (1, .6, .3), s=g.m('MULTIPLY', trans, 1.2)))
    normal = g.node('ShaderNodeBump', {'Strength': .4, 'Height': crowns.outputs['Fac']}).outputs['Normal']
    return haze(g, g.bsdf(Base_Color=dark, Roughness=.95, Emission_Color=glow, Emission_Strength=1, Normal=normal))
PARK = material('park', build_park)


def build_water(g):
    pos = g.node('ShaderNodeNewGeometry').outputs['Position']
    waves = g.node('ShaderNodeTexNoise', {'Scale': .6, 'Detail': 3, 'Vector': g.v('MULTIPLY', pos, (1, .25, 1))})
    normal = g.node('ShaderNodeBump', {'Strength': .25, 'Height': waves.outputs['Fac']}).outputs['Normal']
    return haze(g, g.bsdf(Base_Color=(.002, .003, .004, 1), Roughness=.04, Normal=normal))
WATER = material('water', build_water)
TANK = material('water tank', lambda g: haze(g, g.bsdf(Base_Color=(.05, .035, .025, 1), Roughness=.9)))
RED = material('beacon', lambda g: g.node('ShaderNodeEmission', {'Color': (1, .05, .02, 1), 'Strength': 60}))
NECKLACE = material('bridge lights', lambda g: g.node('ShaderNodeEmission', {'Color': (1, .9, .75, 1), 'Strength': 40}))
STEEL = material('bridge steel', lambda g: haze(g, g.bsdf(Base_Color=(.08, .08, .085, 1), Roughness=.6, Emission_Color=(.5, .5, .55, 1), Emission_Strength=.04)))


# ---------------------------------------------------------------- geometry helpers
def mesh_object(name, verts, faces, mat, smooth=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate()
    if smooth: me.shade_smooth()
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    if mat: me.materials.append(mat)
    return ob


def box(name, x0, x1, y0, y1, z0, z1, mat, bevel=0.):
    v = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    ob = mesh_object(name, v, f, mat)
    if bevel:
        m = ob.modifiers.new('bevel', 'BEVEL'); m.width = bevel; m.segments = 3; m.limit_method = 'ANGLE'; m.harden_normals = True
        ob.data.shade_smooth()
    return ob


def cylinder(name, a, b, r, mat, seg=32):
    a, b = Vector(a), Vector(b)
    bpy.ops.mesh.primitive_cylinder_add(vertices=seg, radius=r, depth=(b - a).length, location=(a + b) / 2)
    ob = bpy.context.object; ob.name = name
    ob.rotation_mode = 'QUATERNION'; ob.rotation_quaternion = Vector((0, 0, 1)).rotation_difference((b - a).normalized())
    ob.data.materials.append(mat); ob.data.shade_smooth()
    return ob


def sphere(name, at, r, mat):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=at, segments=24, ring_count=12)
    ob = bpy.context.object; ob.name = name; ob.data.materials.append(mat); ob.data.shade_smooth()
    return ob


# ---------------------------------------------------------------- the room
WALL_X = (-1.0, 1.0)
HIGH, DEPTH = 2.4, -2.6
# The back wall in four pieces round the opening; the reveal is plastered back to the frame.
box('wall left', WALL_X[0] - .1, X0, 0, THICK, 0, HIGH, PLASTER)
box('wall right', X1, WALL_X[1] + .1, 0, THICK, 0, HIGH, PLASTER)
box('wall below', X0, X1, 0, THICK, 0, Z0, PLASTER)
box('wall above', X0, X1, 0, THICK, Z1, HIGH, PLASTER)
box('wall side l', WALL_X[0] - .1, WALL_X[0], DEPTH, 0, 0, HIGH, PLASTER)
box('wall side r', WALL_X[1], WALL_X[1] + .1, DEPTH, 0, 0, HIGH, PLASTER)
box('wall front', WALL_X[0] - .1, WALL_X[1] + .1, DEPTH - .1, DEPTH, 0, HIGH, PLASTER)
box('ceiling', WALL_X[0] - .1, WALL_X[1] + .1, DEPTH - .1, 0, HIGH, HIGH + .1, PLASTER)
box('floor', WALL_X[0] - .1, WALL_X[1] + .1, DEPTH - .1, -1.6 if ROOM else 0, -.05, 0, FLOOR)
if not ROOM: box('skirting', WALL_X[0], WALL_X[1], -.014, 0, 0, .13, SKIRT, .002)
for i, (h, z, d) in enumerate([] if ROOM else [(.05, HIGH - .025, .05), (.03, HIGH - .065, .032), (.014, HIGH - .087, .018)]):
    box(f'crown {i}', WALL_X[0], WALL_X[1], -d, 0, z - h / 2, z + h / 2, PLASTER, .002)

# Outside: the brick face of the building, the brick reveal and a limestone sill.
OUT = THICK
box('facade l', X0 - 2, X0, OUT, OUT + .02, Z0 - 2, Z1 + 2, BRICK)
box('facade r', X1, X1 + 2, OUT, OUT + .02, Z0 - 2, Z1 + 2, BRICK)
box('facade top', X0, X1, OUT, OUT + .02, Z1, Z1 + 2, BRICK)
box('facade below', X0, X1, OUT, OUT + .02, Z0 - 2, Z0 - .06, BRICK)
box('reveal l', X0, X0 + .002, .16, OUT + .02, Z0, Z1, BRICK)
box('reveal r', X1 - .002, X1, .16, OUT + .02, Z0, Z1, BRICK)
box('stone sill', X0 - .06, X1 + .06, .2, OUT + .07, Z0 - .06, Z0 - .005, LIMESTONE, .004)

# ---------------------------------------------------------------- the window
B = .003  # paint softens every edge
# Jambs and head inside the opening, with the stops that make the two tracks.
box('jamb l', X0, X0 + .02, 0, .16, Z0, Z1, PAINT, B)
box('jamb r', X1 - .02, X1, 0, .16, Z0, Z1, PAINT, B)
box('head jamb', X0, X1, 0, .16, Z1 - .02, Z1, PAINT, B)
for x0, x1 in [(X0 + .02, X0 + .032), (X1 - .032, X1 - .02)]:
    box('stop', x0, x1, .018, .034, Z0, Z1 - .02, PAINT, .002)
    box('parting bead', x0, x1, .074, .084, Z0, Z1 - .02, PAINT, .002)
    box('blind stop', x0, x1, .124, .145, Z0, Z1 - .02, PAINT, .002)
box('head stop', X0 + .02, X1 - .02, .018, .034, Z1 - .032, Z1 - .02, PAINT, .002)
# The frame's sill slopes out under the sashes and over the stone.
v = [(X0 + .02, .034, Z0 + .012), (X1 - .02, .034, Z0 + .012), (X1 - .02, .2, Z0 - .005), (X0 + .02, .2, Z0 - .005),
     (X0 + .02, .034, Z0 - .02), (X1 - .02, .034, Z0 - .02), (X1 - .02, .2, Z0 - .03), (X0 + .02, .2, Z0 - .03)]
mesh_object('frame sill', v, [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (2, 6, 7, 3), (0, 3, 7, 4), (1, 5, 6, 2)], PAINT)

# Interior casing: flat boards with a raised backband, the stool and the apron under it.
CW_ = .07
for name, xa, xb, edge in [('casing l', X0 - CW_, X0, (X0 - CW_, X0 - CW_ + .015)), ('casing r', X1, X1 + CW_, (X1 + CW_ - .015, X1 + CW_))]:
    box(name, xa, xb, -.016, 0, Z0, Z1 + CW_, PAINT, B)
    box(name + ' band', *edge, -.026, 0, Z0, Z1 + CW_ + .018, PAINT, B)
box('head casing', X0 - CW_, X1 + CW_, -.016, 0, Z1, Z1 + CW_, PAINT, B)
box('head band', X0 - CW_, X1 + CW_, -.028, 0, Z1 + CW_, Z1 + CW_ + .018, PAINT, B)
box('stool', X0 - CW_ - .03, X1 + CW_ + .03, -.095, .034, Z0 - .026, Z0, PAINT, .004)
box('apron', X0 - CW_, X1 + CW_, -.018, 0, Z0 - .12, Z0 - .026, PAINT, B)


def sash(name, y0, y1, za, zb, top, bottom, rows):
    """A sash: stiles, rails, muntins and one pane of glass; rows are the horizontal muntins' heights."""
    xa, xb = X0 + .032, X1 - .032
    box(name + ' stile l', xa, xa + .048, y0, y1, za, zb, PAINT, .002)
    box(name + ' stile r', xb - .048, xb, y0, y1, za, zb, PAINT, .002)
    box(name + ' top rail', xa, xb, y0, y1, zb - top, zb, PAINT, .002)
    box(name + ' bottom rail', xa, xb, y0, y1, za, za + bottom, PAINT, .002)
    mid = (xa + xb) / 2
    box(name + ' muntin', mid - .011, mid + .011, y0 + .006, y1 - .006, za + bottom - .005, zb - top + .005, PAINT, .002)
    for z in rows: box(name + ' muntin h', xa + .04, xb - .04, y0 + .006, y1 - .006, z - .008, z + .008, PAINT, .002)
    yc = (y0 + y1) / 2
    box(name + ' glass', xa + .036, xb - .036, yc - .002, yc + .002, za + bottom - .012, zb - top + .012, GLASS)


MEET = WZ + .01
sash('lower sash', .036, .072, Z0 + .012, MEET + .022, .04, .075, [])                    # inner track, 2 lights
sash('upper sash', .086, .122, MEET - .022, Z1 - .02, .05, .04, [WZ + WH / 4])            # outer track, 4 lights
# A brass sash lock on the meeting rails and two lifts on the lower sash.
box('lock base', WX - .035, WX + .005, .04, .07, MEET + .022, MEET + .03, BRASS, .002)
cylinder('lock cam', (WX - .01, .062, MEET + .03), (WX - .01, .062, MEET + .038), .016, BRASS)
cylinder('lock lever', (WX - .012, .062, MEET + .036), (WX + .03, .058, MEET + .036), .003, BRASS, 12)
box('keeper', WX + .008, WX + .04, .088, .1, MEET + .02, MEET + .03, BRASS, .002)
for x in (WX - .17, WX + .17):
    box('lift', x - .018, x + .018, .028, .036, Z0 + .06, Z0 + .075, BRASS, .002)
    box('lift hook', x - .018, x + .018, .02, .036, Z0 + .055, Z0 + .062, BRASS, .002)

# ---------------------------------------------------------------- curtains
ROD_Z, ROD_Y = Z1 + .1, -.12
cylinder('curtain rod', (X0 - .2, ROD_Y, ROD_Z), (X1 + .2, ROD_Y, ROD_Z), .008, BRONZE)
for x in (X0 - .21, X1 + .21): sphere('finial', (x, ROD_Y, ROD_Z), .018, BRONZE)
for x in (X0 - .15, X1 + .15):
    box('bracket', x - .006, x + .006, ROD_Y, 0, ROD_Z - .006, ROD_Z + .006, BRONZE, .002)
rng = random.Random(1859)


def sheer(name, xc, side):
    """A gathered voile panel hanging from the rod, its folds wandering and opening toward the hem."""
    nu, nv, top, bottom = 90, 120, ROD_Z - .012, Z0 - .09
    verts, faces = [], []
    phase = [rng.uniform(0, 6.28) for _ in range(4)]
    for j in range(nv + 1):
        t = j / nv; z = top + (bottom - top) * t
        width = .17 + .05 * t ** 1.5
        amp = .011 + .012 * t
        drift = .5 * math.sin(t * 2.2 + phase[0]) + .3 * math.sin(t * 5.1 + phase[1])
        for i in range(nu + 1):
            u = i / nu
            x = xc + (u - .5) * width + side * .015 * t * t
            fold = math.sin(u * 2 * math.pi * 7 + drift) + .35 * math.sin(u * 2 * math.pi * 13 + phase[2] + t * 3)
            y = ROD_Y + .004 + amp * fold + .006 * math.sin(u * 3.1 + phase[3]) - .004 * t
            if t < .03: y += .006 * math.sin(u * 2 * math.pi * 14)  # ruffled where the rings gather it
            verts.append((x, y, z))
    for j in range(nv):
        for i in range(nu):
            a = j * (nu + 1) + i
            faces.append((a, a + 1, a + nu + 2, a + nu + 1))
    ob = mesh_object(name, verts, faces, SHEER, smooth=True)
    ob.modifiers.new('weight', 'SOLIDIFY').thickness = .0006
    return ob


sheer('sheer left', X0 - .08, -1)
sheer('sheer right', X1 + .08, 1)
for x in (X0 - .08, X1 + .08):
    for k in range(9): cylinder('ring', (x - .08 + k * .02, ROD_Y - .01, ROD_Z), (x - .08 + k * .02, ROD_Y + .01, ROD_Z), .011, BRONZE, 16)

# ---------------------------------------------------------------- desk, lamp, photos
DT = .75
base, elbow, head, aim = Vector((.66, -.22, DT)), Vector((.7, -.08, 1.15)), Vector((.5, -.3, 1.14)), Vector((.05, -.32, DT))
down = (aim - head).normalized()

def own_furniture():
    """The desk, its lamp, the pinned photos and the floor lamp, when the site's own room is not imported."""
    global SPOTS, CARD, PIN
    DT = .75
    box('desk top', -.75, .75, -.6, 0, DT - .04, DT, WALNUT, .004)
    box('desk end l', -.75, -.71, -.58, -.02, 0, DT - .04, WALNUT, .003)
    box('desk end r', .71, .75, -.58, -.02, 0, DT - .04, WALNUT, .003)
    box('desk back', -.71, .71, -.05, -.03, DT - .45, DT - .04, WALNUT, .002)
    box('cutting mat', -.65, .57, -.58, -.12, DT, DT + .003, CUTMAT, .001)
    cylinder('lamp base', base, base + Vector((0, 0, .022)), .075, WHITE, 48)
    cylinder('lamp arm', base + Vector((0, 0, .022)), elbow, .011, WHITE, 16)
    cylinder('lamp arm 2', elbow, head, .011, WHITE, 16)
    sphere('lamp elbow', elbow, .022, WHITE)
    bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=.1, radius2=.035, depth=.13, end_fill_type='NOTHING', location=head + down * .06)
    shade = bpy.context.object; shade.name = 'lamp shade'
    shade.rotation_mode = 'QUATERNION'; shade.rotation_quaternion = Vector((0, 0, -1)).rotation_difference(down)
    shade.data.materials.append(WHITE); shade.modifiers.new('wall', 'SOLIDIFY').thickness = .002; shade.data.shade_smooth()
    sphere('lamp bulb', head + down * .1, .03, BULB)

    SPOTS = [(-.93, 1.82), (-.8, 1.86), (-.92, 1.6), (-.78, 1.63), (-.91, 1.38), (-.77, 1.4), (.13, 1.84), (.28, 1.88), (.14, 1.62), (.29, 1.6),
             (.46, 1.78), (.6, 1.86), (.75, 1.8), (.9, 1.85), (.74, 1.58), (.9, 1.6)]
    try:
        images = [p['image'] for p in json.load(open(os.path.join(ROOT, 'portfolio-data.json')))['projects'] if p.get('image')][:len(SPOTS)]
    except (OSError, ValueError, KeyError):
        images = []
    CARD = material('card', lambda g: g.bsdf(Base_Color=(*srgb(0xe8e6e0), 1), Roughness=.9))
    PIN = material('pin', lambda g: g.bsdf(Base_Color=(*srgb(0xb0413e), 1), Roughness=.35, Coat_Weight=.5))
    for i, src in enumerate(images):
        path = os.path.join(ROOT, src)
        if not os.path.exists(path): continue
        x, z = SPOTS[i]
        if X0 - CW_ - .1 < x < X1 + CW_ + .1: continue  # none over the casing
        img = bpy.data.images.load(path, check_existing=True)
        w0, h0 = img.size
        aspect = w0 / h0 if h0 else 1
        h = .1 / aspect if aspect > 1 else .11
        w = h * aspect
        photo = material(f'photo {i}', lambda g, img=img: g.bsdf(Base_Color=g.node('ShaderNodeTexImage', image=img).outputs['Color'], Roughness=.55, Coat_Weight=.3))
        tilt = ((i * 7919) % 9 - 4) * .012
        for nm, (ww, hh, dy, mat) in {'card': (w + .012, h + .012, -.0008, CARD), 'photo': (w, h, -.0014, photo)}.items():
            verts = [(-ww / 2, 0, -hh / 2), (ww / 2, 0, -hh / 2), (ww / 2, 0, hh / 2), (-ww / 2, 0, hh / 2)]
            ob = mesh_object(f'{nm} {i}', verts, [(0, 1, 2, 3)], mat)
            ob.location = (x, dy, z); ob.rotation_euler = (0, tilt, 0)
            if nm == 'photo':
                uv = ob.data.uv_layers.new()
                for k, co in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]): uv.data[k].uv = co
        sphere(f'pin {i}', (x - math.sin(tilt) * (h / 2 - .004), -.005, z + h / 2 - .004), .005, PIN)

    cylinder('floor lamp pole', (-.8, -.95, 0), (-.8, -.95, 1.42), .009, BRONZE, 12)
    bpy.ops.mesh.primitive_cone_add(vertices=64, radius1=.16, radius2=.14, depth=.26, end_fill_type='NOTHING', location=(-.8, -.95, 1.55))
    drum = bpy.context.object; drum.name = 'floor lamp shade'
    drum.data.materials.append(LINEN); drum.modifiers.new('wall', 'SOLIDIFY').thickness = .002
    # shortcut: the drum is kept out of the glass's reflection, where it hid the city as a bright disc; let it reflect if a truer photo is wanted.
    drum.visible_glossy = False



# ---------------------------------------------------------------- lights (the room's own colours)
def light(name, kind, at, energy, colour, size=.1, aim=None, spot=None):
    data = bpy.data.lights.new(name, kind)
    data.energy = energy; data.color = srgb(colour)
    if kind == 'AREA': data.size = size
    else: data.shadow_soft_size = size
    if spot: data.spot_size, data.spot_blend = spot
    ob = bpy.data.objects.new(name, data); ob.location = at; scene.collection.objects.link(ob)
    if aim is not None: ob.rotation_euler = (Vector(aim) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
    return ob


light('desk lamp', 'SPOT', head + down * .1, 45, 0xffd6a0, .03, aim, (math.radians(75), .6))
light('ceiling fill', 'AREA', (.3, -1.8, HIGH - .02), 25, 0xffd8b0, 1.2, (.3, -1.8, 0))
light('corner lamp', 'POINT', (-.8, -.95, 1.55), 18, 0xffb870, .02)  # bulb-sized, so the glass shows a point, not a disc
light('window glow', 'AREA', (WX, -.3, WZ - .05), 6, 0xff9a5c, .3, (WX, -1.3, WZ - .3))  # faces the room, so the glass sees only its unlit back
if not ROOM: own_furniture()

# ---------------------------------------------------------------- the city
rng = random.Random(7)
PARK_X, PARK_Y = (-400., 400.), (720., 4720.)
HUDSON, EAST = (-3000., -1900.), (1900., 2500.)


def zone_height(x, y):
    """Building height by where it stands: Midtown, the park's edges, uptown, Harlem, the Bronx, New Jersey."""
    r = rng.random()
    if x < HUDSON[0]:                                                   # Fort Lee and the Palisades
        return 90 + 60 * r if 7600 < y < 9200 and rng.random() < .25 else 8 + 18 * r
    if x > EAST[1]:                                                     # Queens
        return 10 + 20 * r if rng.random() > .04 else 60 + 40 * r
    if y < PARK_Y[0]:                                                   # Midtown
        # Our block and the next few stand lower than the window, their roofs spread out below it.
        h = 35 + 70 * r ** 1.5 + 40 * (y / PARK_Y[0])
        if y < 200: return min(h, 85)
        return 150 + 60 * rng.random() if abs(x) > 180 and rng.random() < .05 else h
    if y < PARK_Y[1]:                                                   # the Upper West and East Sides
        edge = PARK_X[0] - 250 < x < PARK_X[1] + 250
        h = (55 + 45 * r) if edge else (25 + 50 * r)
        if rng.random() < (.12 if edge else .06): h = 110 + 90 * rng.random()
        return h
    if y < 7400:                                                        # Harlem
        return 16 + 30 * r if rng.random() > .08 else 55 + 30 * rng.random()
    return 12 + 26 * r if rng.random() > .05 else 50 + 45 * rng.random()  # the Bronx and the Heights


def is_open(x, y):
    if PARK_X[0] - 20 < x < PARK_X[1] + 20 and PARK_Y[0] - 20 < y < PARK_Y[1] + 20: return True
    if HUDSON[0] < x < HUDSON[1] or EAST[0] < x < EAST[1]: return True
    return 7300 < y < 7420 and x > -300                                 # the Harlem River


boxes, tanks, beacons = [], [], []   # boxes: (x0, y0, x1, y1, top, bid, lit, kind)


def building(x0, y0, x1, y1, h, kind=None):
    bid = rng.random()
    kind = kind if kind is not None else (1 if (h > 120 and rng.random() < .55) else (2 if rng.random() < .08 else 0))
    lit = rng.uniform(.15, .5) if kind == 1 else rng.uniform(.1, .4)
    boxes.append((x0, y0, x1, y1, GROUND + h, bid, lit, kind))
    top = h
    if h > 110 and kind == 0 and rng.random() < .7:  # tall pre-war towers step back as they rise
        inset = min(x1 - x0, y1 - y0) * .15
        top = h * rng.uniform(1.08, 1.18)
        boxes.append((x0 + inset, y0 + inset, x1 - inset, y1 - inset, GROUND + top, bid, lit, kind))
    return top


for j in range(-1, 160):
    sy = j * 80.                                                        # a cross street every 80 m
    if sy > 12500: break
    scale = 1 + max(0, sy - 4500) / 2500                                # far lots merge: they read as one
    half = min(.95 * sy + 500, 6500)
    for k in range(int(-half // 250) - 1, int(half // 250) + 1):
        ax = k * 250.                                                   # an avenue every 250 m
        bx0, bx1, by0, by1 = ax + 15, ax + 235, sy + 9, sy + 71
        for row in (0, 1):
            ry0, ry1 = (by0, (by0 + by1) / 2) if row == 0 else ((by0 + by1) / 2, by1)
            x = bx0
            while x < bx1 - 8:
                w = min(rng.uniform(14, 42) * scale, bx1 - x)
                cx, cy = x + w / 2, (ry0 + ry1) / 2
                if cy > 12 and not is_open(cx, cy) and abs(cx) < half:
                    h = zone_height(cx, cy)
                    d = (ry1 - ry0) * rng.uniform(.8, 1)
                    yy0, yy1 = (ry0, ry0 + d) if row == 0 else (ry1 - d, ry1)
                    top = building(x + .5, yy0, x + w - .5, yy1, h)
                    if cy < 1200 and h < 150 and rng.random() < .3: tanks.append((cx + rng.uniform(-w / 4, w / 4), cy, GROUND + h))
                    if top > 140: beacons.append((cx, cy, GROUND + top + 1))
                x += w
# Billionaires' Row on 57th Street: slender glass supertalls rising past the window.
for x, y, w, h in [(-95, 560, 22, 330), (-330, 600, 30, 435), (240, 575, 26, 300), (520, 610, 34, 280)]:
    building(x - w / 2, y - w / 2, x + w / 2, y + w / 2, h, kind=1)
    beacons.append((x, y, GROUND + h + 2))

n = len(boxes)
arr = np.array(boxes, dtype=np.float64)
x0, y0, x1, y1, z1 = arr[:, 0], arr[:, 1], arr[:, 2], arr[:, 3], arr[:, 4]
z0 = np.full(n, GROUND)
corners = np.stack([np.stack([xa, ya, za], 1) for xa, ya, za in
                    [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]], 1)
verts = corners.reshape(-1, 3)
quad = np.array([(4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])  # roof and four faces, outward
faces = (quad[None] + 8 * np.arange(n)[:, None, None]).reshape(-1, 4)
me = bpy.data.meshes.new('city')
me.vertices.add(len(verts)); me.vertices.foreach_set('co', verts.astype(np.float32).ravel())
me.loops.add(faces.size); me.loops.foreach_set('vertex_index', faces.astype(np.int32).ravel())
me.polygons.add(len(faces)); me.polygons.foreach_set('loop_start', np.arange(0, faces.size, 4, dtype=np.int32))
me.update(); me.validate()
for name, col in (('bid', 5), ('lit', 6), ('kind', 7)):
    a = me.attributes.new(name, 'FLOAT', 'FACE'); a.data.foreach_set('value', np.repeat(arr[:, col], 5).astype(np.float32))
city = bpy.data.objects.new('city', me); scene.collection.objects.link(city); me.materials.append(CITY)
print(f'city: {n} boxes, {len(tanks)} water tanks, {len(beacons)} beacons')

# Water towers on the nearer roofs, red beacons on the tall ones.
bm = bmesh.new()
for x, y, z in tanks:
    r = rng.uniform(2.2, 3.2)
    bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=r, radius2=r, depth=4.5, matrix=Matrix.Translation((x, y, z + 5.25)))
    bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=r * 1.05, radius2=.2, depth=1.6, matrix=Matrix.Translation((x, y, z + 8.3)))
    for a in range(4):
        c, s = math.cos(a * math.pi / 2) * r * .7, math.sin(a * math.pi / 2) * r * .7
        bmesh.ops.create_cone(bm, cap_ends=False, segments=6, radius1=.15, radius2=.15, depth=3, matrix=Matrix.Translation((x + c, y + s, z + 1.5)))
mesh = bpy.data.meshes.new('water tanks'); bm.to_mesh(mesh); bm.free()
ob = bpy.data.objects.new('water tanks', mesh); scene.collection.objects.link(ob); mesh.materials.append(TANK)
bm = bmesh.new()
for x, y, z in beacons: bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.4, matrix=Matrix.Translation((x, y, z)))
mesh = bpy.data.meshes.new('beacons'); bm.to_mesh(mesh); bm.free()
ob = bpy.data.objects.new('beacons', mesh); scene.collection.objects.link(ob); mesh.materials.append(RED)

# The ground, its streets lit; the park over it, the Reservoir and the rivers.
box('streets', -12000, 12000, 0, 16000, GROUND - 1, GROUND, STREET)
box('park', PARK_X[0], PARK_X[1], PARK_Y[0], PARK_Y[1], GROUND, GROUND + .5, PARK)
bpy.ops.mesh.primitive_circle_add(vertices=96, radius=1, fill_type='NGON', location=(-20, 2950, GROUND + .6))
res = bpy.context.object; res.name = 'reservoir'; res.scale = (360, 430, 1); res.data.materials.append(WATER)
for name, (xa, xb), (ya, yb) in [('hudson', HUDSON, (-2000, 16000)), ('east river', EAST, (-2000, 7300)), ('harlem river', (-300, 6000), (7300, 7420))]:
    box(name, xa, xb, ya, yb, GROUND, GROUND + .3, WATER)
# The George Washington Bridge far up the Hudson, its cables strung with lights.
GW_Y, T1, T2, DECK = 9600., -2750., -2150., GROUND + 65
for tx in (T1, T2):
    for dy in (-14, 14): box('gw tower', tx - 6, tx + 6, GW_Y + dy - 3, GW_Y + dy + 3, GROUND, GROUND + 184, STEEL)
    box('gw tower beam', tx - 5, tx + 5, GW_Y - 14, GW_Y + 14, GROUND + 176, GROUND + 184, STEEL)
box('gw deck', HUDSON[0] - 300, HUDSON[1] + 250, GW_Y - 18, GW_Y + 18, DECK - 6, DECK, STEEL)
bm = bmesh.new()
for dy in (-14, 14):
    for xa, xb, span in [(T1 - 500, T1, 'up'), (T1, T2, 'main'), (T2, T2 + 450, 'down')]:
        for s in range(41):
            t = s / 40; x = xa + (xb - xa) * t
            if span == 'main': z = GROUND + 184 - 115 * (1 - (2 * t - 1) ** 2)
            else: z = DECK + (GROUND + 184 - DECK) * (t if span == 'up' else 1 - t)
            bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.6, matrix=Matrix.Translation((x, GW_Y + dy, z)))
mesh = bpy.data.meshes.new('gw necklace'); bm.to_mesh(mesh); bm.free()
ob = bpy.data.objects.new('gw necklace', mesh); scene.collection.objects.link(ob); mesh.materials.append(NECKLACE)

# ---------------------------------------------------------------- the night sky over Manhattan
world = bpy.data.worlds.new('night')
if hasattr(world, 'use_nodes'): world.use_nodes = True
scene.world = world
g = Nodes(world.node_tree)
d = g.v('NORMALIZE', g.node('ShaderNodeTexCoord').outputs['Generated'])
dz = g.xyz(d)[2]
ramp = g.node('ShaderNodeValToRGB', [dz])
els = ramp.color_ramp.elements
els[0].position, els[0].color = 0, (.15, .085, .06, 1)
els[1].position, els[1].color = .55, (.003, .0035, .006, 1)
for pos, col in [(.05, (.07, .045, .04, 1)), (.18, (.018, .015, .022, 1))]:
    els.new(pos).color = col
# A low ceiling of cloud catching the city's orange from below.
lift = g.m('MAXIMUM', dz, .03)
proj = g.vec(g.m('DIVIDE', g.xyz(d)[0], lift), g.m('DIVIDE', g.xyz(d)[1], lift), 0)
cloud = g.node('ShaderNodeTexNoise', {'Vector': proj, 'Scale': 1.3, 'Detail': 8, 'Roughness': .62})
dens = g.node('ShaderNodeMapRange', {'Value': cloud.outputs['Fac'], 'From Min': .4, 'From Max': .72}).outputs[0]
fade = g.node('ShaderNodeMapRange', {'Value': dz, 'From Min': .04, 'From Max': .16}).outputs[0]  # thinning out before the horizon, no hard line
lit_cloud = g.v('SCALE', (.1, .06, .05), s=g.m('MULTIPLY', dens, fade))
sky = g.v('ADD', ramp.outputs['Color'], lit_cloud)
g.done(g.node('ShaderNodeBackground', {'Color': g.vec(*g.xyz(sky)), 'Strength': 1}))

# ---------------------------------------------------------------- the site's room, imported
def import_room(folder):
    """Rebuild the meshes the viewer drew (dump-room.js) in Blender, three's Y-up turned Z-up. The
    site's back wall, side walls and window are left out: this script builds those with real depth."""
    head_ = json.load(open(os.path.join(folder, 'room.json')))
    blob = np.memmap(os.path.join(folder, 'room.bin'), dtype=np.uint8, mode='r')
    arr = lambda ref, dt: None if ref is None else np.frombuffer(blob, dtype=dt, count=ref[1], offset=ref[0])
    images = []
    for i, t in enumerate(head_['texs']):
        path = os.path.join(folder, f'tex{i}.png')
        if not os.path.exists(path): open(path, 'wb').write(blob[t['png'][0]:t['png'][0] + t['png'][1]].tobytes())
        img = bpy.data.images.load(path, check_existing=True); img.pack()
        images.append((img, t))

    def tex(g, k, colour=True):
        img, t = images[k]
        if not colour: img.colorspace_settings.name = 'Non-Color'
        uv = g.node('ShaderNodeUVMap', uv_map='UVMap').outputs[0]
        if not t['flipY']: uv = g.v('MULTIPLY_ADD', uv, (1, -1, 1), (0, 1, 0))
        uv = g.v('MULTIPLY_ADD', uv, (*t['repeat'], 1), (*t['offset'], 0))
        return g.node('ShaderNodeTexImage', {'Vector': uv}, image=img, extension='REPEAT' if t['wrap'] else 'EXTEND').outputs['Color']

    def build(m):
        def b(g):
            col = (*m['color'], 1) if m.get('color') else (.8, .8, .8, 1)
            if m.get('map') is not None: col = g.v('MULTIPLY', tex(g, m['map']), col[:3])
            if m.get('vertexColors'): col = g.v('MULTIPLY', col, g.node('ShaderNodeVertexColor', layer_name='Col').outputs['Color'])
            emit, k = m.get('emissive') or [0, 0, 0], m.get('emissiveIntensity') or 0
            emit_col = (*emit, 1)
            if m.get('emissiveMap') is not None: emit_col = g.v('MULTIPLY', tex(g, m['emissiveMap']), tuple(emit))
            basic = m['type'] == 'MeshBasicMaterial'
            shader = g.bsdf(Base_Color=col, Roughness=m.get('roughness', .5) if m.get('roughness') is not None else .5, Metallic=m.get('metalness') or 0,
                            Emission_Color=col if basic else emit_col, Emission_Strength=3 if basic else k,
                            Transmission_Weight=m.get('transmission') or 0, IOR=m.get('ior') or 1.5, Coat_Weight=m.get('clearcoat') or 0)
            if m.get('transparent') and m.get('opacity', 1) < 1:
                shader = g.node('ShaderNodeMixShader', [m['opacity'], g.node('ShaderNodeBsdfTransparent'), shader])
            return shader
        return b
    for m in head_['mats']:  # three leaves unset fields out of the JSON
        for k in ('name', 'color', 'emissive', 'emissiveMap', 'map', 'transmission', 'ior', 'clearcoat', 'vertexColors'): m.setdefault(k, None)
    mats = [material(m['name'] or f"site {m['type']} {m['id']}", build(m)) for m in head_['mats']]

    kept = 0
    for i, mesh in enumerate(head_['meshes']):
        (ax, ay, az), (bx, by, bz) = mesh['box']
        size = sorted([bx - ax, by - ay, bz - az])
        if size[1] > 1.4 and not (by < .05 and az < .2 and bz > 1.4): continue   # walls (the floor, flat at y 0 and deep, stays)
        if az > -.02 and bz < .22 and ax > X0 - .55 and bx < X1 + .25 and ay > .85: continue  # the old window, sill, sheers and pins round it
        P = arr(mesh['P'], np.float32).reshape(-1, 3)[:, [0, 2, 1]] * (1, -1, 1)
        idx = arr(mesh['idx'], np.uint32)
        tris, mat_of = [], []
        for slot, gr in enumerate(mesh['groups']):
            t = idx[gr['start']:gr['start'] + gr['count']]
            t = t[:len(t) // 3 * 3].reshape(-1, 3)
            tris.append(t); mat_of.append(np.full(len(t), slot, np.int32))
        tris = np.concatenate(tris) if tris else np.zeros((0, 3), np.uint32)
        if not len(tris): continue
        me = bpy.data.meshes.new(mesh.get('name') or f'site {i}')
        me.vertices.add(len(P)); me.vertices.foreach_set('co', P.astype(np.float32).ravel())
        me.loops.add(tris.size); me.loops.foreach_set('vertex_index', tris.astype(np.int32).ravel())
        me.polygons.add(len(tris)); me.polygons.foreach_set('loop_start', np.arange(0, tris.size, 3, dtype=np.int32))
        me.polygons.foreach_set('material_index', np.concatenate(mat_of))
        me.update(); me.validate(clean_customdata=False)
        if mesh.get('uv') is not None:
            uv = arr(mesh.get('uv'), np.float32).reshape(-1, 2)
            me.uv_layers.new(name='UVMap').data.foreach_set('uv', uv[tris.ravel()].ravel())
        if mesh.get('col') is not None:
            c = arr(mesh.get('col'), np.float32).reshape(-1, 3)
            a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.c_[c, np.ones(len(c))].astype(np.float32).ravel())
        if mesh.get('N') is not None and len(me.loops) == tris.size:
            N = arr(mesh.get('N'), np.float32).reshape(-1, 3)[:, [0, 2, 1]] * (1, -1, 1)
            try: me.normals_split_custom_set_from_vertices(N.tolist())
            except Exception: me.shade_smooth()
        for gr in mesh['groups']: me.materials.append(mats[gr['mat']])
        ob = bpy.data.objects.new(me.name, me); scene.collection.objects.link(ob)
        # The floor lamp's lit drum stays out of the window glass, as in the window renders.
        if any((head_['mats'][gr['mat']].get('emissiveIntensity') or 0) > .5 and (head_['mats'][gr['mat']].get('emissive') or [0])[0] > .5 for gr in mesh['groups']):
            ob.visible_glossy = False
        kept += 1
    print(f'room: {kept} of {len(head_["meshes"])} meshes imported')


if ROOM:
    import_room(ROOM)
    light('candles', 'POINT', (-1 + .2, -1.29, 1.33), 2.5, 0xffa452, .03)

# ---------------------------------------------------------------- cameras and render
CAMERAS = {
    'front': ((-.26, -1.85, 1.64), (-.3, 0, 1.52), 33),
    'oblique': ((-.02, -.5, 1.5), (-.75, .45, 1.46), 24),
    'sill': ((-.12, -.5, 1.27), (-.36, .2, 1.32), 30),
    'room': ((.05, -2.5, 1.5), (-.05, 0, 1.12), 20),
}
for name, (at, look, lens) in CAMERAS.items():
    cam = bpy.data.cameras.new(name); cam.lens = lens; cam.clip_start = .02; cam.clip_end = 25000
    cam.dof.use_dof = name == 'sill'; cam.dof.aperture_fstop = 2.8
    cam.dof.focus_distance = (Vector(look) - Vector(at)).length * .9
    ob = bpy.data.objects.new(name, cam); scene.collection.objects.link(ob)
    ob.location = at; ob.rotation_euler = (Vector(look) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()

scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
GPU = 'METAL' if sys.platform == 'darwin' else 'OPTIX'   # a Mac, or an NVIDIA card elsewhere
prefs.compute_device_type = GPU; prefs.get_devices()
for dev in prefs.devices: dev.use = dev.type == GPU
scene.cycles.device = 'GPU'
scene.cycles.samples = SAMPLES
scene.cycles.adaptive_threshold = .01
scene.cycles.use_denoising = True
scene.cycles.denoiser = 'OPENIMAGEDENOISE'
if hasattr(scene.cycles, 'denoising_use_gpu'): scene.cycles.denoising_use_gpu = True
scene.cycles.max_bounces, scene.cycles.transmission_bounces, scene.cycles.transparent_max_bounces = 12, 12, 16
scene.cycles.caustics_reflective = scene.cycles.caustics_refractive = False
scene.cycles.blur_glossy = 1.0
scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = 1920, 1080, SCALE
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.view_settings.exposure = float(opt('--exposure', -.9))
scene.render.image_settings.file_format = 'PNG'
# The camera balanced for the room's tungsten-warm lamps, as a phone would, so white paint reads white.
if hasattr(scene.view_settings, 'use_white_balance'):
    scene.view_settings.use_white_balance = True
    scene.view_settings.white_balance_temperature = float(opt('--white', 4300))

# A soft bloom round the city lights and lamps, as a lens gives them.
try:
    tree = bpy.data.node_groups.new('bloom', 'CompositorNodeTree')
    tree.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    rl, glare, out = tree.nodes.new('CompositorNodeRLayers'), tree.nodes.new('CompositorNodeGlare'), tree.nodes.new('NodeGroupOutput')
    for k, v in {'Type': 'Fog Glow', 'Quality': 'High', 'Threshold': 1.0, 'Strength': .35, 'Size': .5}.items():
        if k in glare.inputs:
            try: glare.inputs[k].default_value = v
            except Exception as e: print('glare', k, e)
    tree.links.new(rl.outputs['Image'], glare.inputs['Image']); tree.links.new(glare.outputs['Image'], out.inputs[0])
    scene.compositing_node_group = tree
    scene.render.use_compositing = True
except Exception as e:  # the render stands without it
    print('no bloom:', e)

os.makedirs(os.path.join(HERE, 'renders'), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'nyc-window.blend'), relative_remap=True)
if '--no-render' not in argv:
    stills = os.path.join(ROOT, 'cad', 'stills', 'blender')
    for name in CAMS:
        scene.camera = bpy.data.objects[name]
        png = os.path.join(HERE, 'renders', f'nyc-window-{name}.png')
        scene.render.filepath = png
        bpy.ops.render.render(write_still=True)
        if SCALE >= 100:
            settings = scene.render.image_settings
            settings.file_format, settings.quality = 'WEBP', 85
            bpy.data.images['Render Result'].save_render(os.path.join(stills, f'nyc-window-{name}.webp'), scene=scene)
            settings.file_format = 'PNG'
        print('rendered', png)
