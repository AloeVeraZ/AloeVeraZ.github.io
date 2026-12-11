# The room's plain surfaces made real, baked in Cycles to the maps the room draws them with
# (cad/trainui-room.js): base colour (sRGB), roughness and a tangent-space normal map each, with a -lite twin
# at half size for phones. Most are tiles the room repeats: their patterns are drawn on a torus in 4D noise,
# so each meets itself at its edges. One run makes one piece of the room, into that piece's own folder.
#
#   walls    plaster   matte paint rolled over plaster: its stipple, the roller's laps, faint trowel waves (1 m tile)
#   window   paint     the joinery's old gloss paint: orange peel, brush strokes along the wood (0.4 m tile)
#            sill      the inside sill (stool), 0.86 x 0.13 m, whole (2048 x 320): its paint whole, rubbed matte and a
#                      little grey behind its front edge (v = 0 at the front edge)
#            glass     a pane, whole: a few soft wipe arcs and a hand's prints low by the lifts, as roughness only
#                      (the room scatters the lamps' highlights with it; clear glass elsewhere, so the city stays crisp)
#   drapes   voile     the sheers' weave: thin and thick yarns (slubs) as a see-through mask, and its relief (0.1 m)
#            brushed   the rod and rings: aged bronze, brushed along the rod, darker where hands don't reach (0.1 m)
#   books    cloth     bookcloth's linen weave (0.1 m tile), grey: the room tints it per book
#            spine     a cloth spine, whole: rubbed pale at its head, tail and joints, two blind-stamped bands, grey
#            pages     page edges: the leaves' fine lines and the block's slight unevenness (0.05 m tile)
#            cover-mech, cover-comms   the two textbooks' printed covers (inputs/cover-*.png, drawn ahead of
#                      time) on laminated board: its sheen, scuffs, and the corners and edges rubbed white
#
#   blender -b --factory-startup -P bake-surfaces.py -- --piece walls|window|drapes|books [--test] [--out DIR]
# The piece's folder is found beside this script's: ../Desk room/<piece>/ (inputs/ read from there, out/
# written there, unless --out). Writes <surface>-{color,roughness,normal}.jpg (voile also voile-alpha.jpg;
# glass only glass-roughness.jpg), each with a -lite.jpg twin; preview.png (each on a swatch under a raking light)
# and <piece>.blend (the preview's scene, for timelapse-scene.py). --test: maps at a quarter size, a quick preview.
import bpy, math, os, random, sys
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
opt = lambda name, default: argv[argv.index(name) + 1] if name in argv else default
PIECES = {'walls': ['plaster'], 'window': ['paint', 'sill', 'glass'], 'drapes': ['voile', 'brushed'],
          'books': ['cloth', 'spine', 'pages', 'cover-mech', 'cover-comms']}
PIECE = opt('--piece', '')
if PIECE not in PIECES: sys.exit('--piece must be one of ' + ', '.join(PIECES))
FOLDER = os.path.join(HERE, '..', 'Desk room', PIECE)
OUT = os.path.abspath(opt('--out', os.path.join(FOLDER, 'out'))); os.makedirs(OUT, exist_ok=True)
INPUTS = os.path.abspath(os.path.join(FOLDER, 'inputs'))
TEST = '--test' in argv
SHRINK = 4 if TEST else 1
stage = lambda name: print('STAGE', name, 'ok', flush=True)

# ---- The look, all in one place (colours linear: the room's own colours, so its look stays) ----------
PLASTER = dict(px=(1024, 1024), colour=(.863, .855, .814), mottle=.035, stipple=250, laps=5, waves=3, rough=(.86, .95), bump=.25)
PAINT = dict(px=(1024, 1024), colour=(.879, .815, .716), peel=200, strokes=(2, 90), rough=(.22, .38), bump=.3)
SILL = dict(px=(2048, 320), size=(.86, .13), wood=(.33, .2, .1), primer=(.62, .62, .6), grime=(.32, .27, .2),
            chips=0, length=(.004, .014), cracks=0, seed=5)   # chips and cracks placed by hand's luck (`seed`), in metres
# The sill is whole: its chips (to grey primer and brown wood), cracks and grimy back corners read as dirt in the
# room, and Aloe had them taken off. `chips` and `cracks` above bring them back (24 and 2 they were).
GLASS = dict(px=(1024, 1024), clear=.06, smudged=.45, arcs=((.25, .95, .38), (.8, .7, .3), (.55, 1.25, .62)),
             pane=(.524, .43), lifts=(.176, .824), prints=(4, 3), seed=3)   # pane in metres; lifts' u; prints at each
VOILE = dict(px=(512, 512), colour=(.716, .578, .445), open=.5, slubs=(3, 160), bump=.5)
BRUSHED = dict(px=(512, 512), colour=(.30, .20, .11), patina=(.10, .085, .06), rough=(.28, .5), lines=(3, 120))
CLOTH = dict(px=(512, 512), colour=(.5, .5, .5), weave=64, rough=(.7, .85), bump=.4)
SPINE = dict(px=(256, 1024), colour=(.5, .5, .5), weave=(16, 64), rub=(.62, .6, .56), bands=(.1, .14, .86, .9))
PAGES = dict(px=(512, 512), colour=(.80, .75, .64), leaves=80, rough=(.8, .9), bump=.6)
COVER = dict(px=(512, 640), rub=(.8, .79, .76), edge=.009, rough=(.28, .5))   # edge: of the cover's height, about 2 mm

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


class Nodes:
    """A material's node tree on a unit plane, and helpers to wire it."""
    def __init__(self, ob, name):
        self.m = bpy.data.materials.new(name); self.m.use_nodes = True; ob.data.materials.append(self.m)
        self.N, self.L = self.m.node_tree.nodes, self.m.node_tree.links
        for x in list(self.N):
            if x.type != 'OUTPUT_MATERIAL': self.N.remove(x)
        self.out = self.N['Material Output']
        uv = self.node('ShaderNodeUVMap'); sep = self.node('ShaderNodeSeparateXYZ'); self.L.new(uv.outputs['UV'], sep.inputs[0])
        self.u, self.v = sep.outputs['X'], sep.outputs['Y']
        self.maps, self.alpha = ('color', 'roughness', 'normal'), None

    def node(self, kind, **kw):
        x = self.N.new(kind)
        for k, v in kw.items():
            if k in x.inputs: x.inputs[k].default_value = v
            else: setattr(x, k, v)
        return x

    def feed(self, socket, v):
        if isinstance(v, (int, float)): socket.default_value = v
        elif isinstance(v, tuple): socket.default_value = (*v, 1) if len(v) == 3 and len(socket.default_value) == 4 else v
        else: self.L.new(v, socket)

    def math(self, op, a, b=None, clamp=False):
        x = self.node('ShaderNodeMath', operation=op); x.use_clamp = clamp
        self.feed(x.inputs[0], a)
        if b is not None: self.feed(x.inputs[1], b)
        return x.outputs[0]

    def mix(self, a, b, fac, blend='MIX'):
        # The Mix node has a Factor, A, B and Result for each kind of data: the colour ones are the enabled ones.
        x = self.node('ShaderNodeMix', data_type='RGBA', blend_type=blend)
        pick = lambda sockets, name: next(s for s in sockets if s.name == name and s.enabled)
        self.feed(pick(x.inputs, 'Factor'), fac); self.feed(pick(x.inputs, 'A'), a); self.feed(pick(x.inputs, 'B'), b)
        return pick(x.outputs, 'Result')

    def ramp(self, value, lo, hi):   # value from lo to hi carried to 0-1, clamped (lo > hi runs it the other way)
        x = self.node('ShaderNodeMapRange'); self.feed(x.inputs['Value'], value)
        x.inputs['From Min'].default_value, x.inputs['From Max'].default_value = lo, hi
        return x.outputs['Result']

    def between(self, value, lo, hi):   # value (0-1) carried to lo-hi
        return self.math('ADD', lo, self.math('MULTIPLY', value, hi - lo))

    def tile(self, across, down, detail=2., roughness=.5, seed=0.):
        """Noise that repeats once across the tile: about `across` features along u, `down` along v."""
        tau = 2 * math.pi
        a, b = self.math('MULTIPLY', self.u, tau), self.math('MULTIPLY', self.v, tau)
        ru, rv = across / tau, down / tau
        xyz = self.node('ShaderNodeCombineXYZ')
        self.L.new(self.math('ADD', self.math('MULTIPLY', self.math('COSINE', a), ru), seed * 17.3), xyz.inputs['X'])
        self.L.new(self.math('MULTIPLY', self.math('SINE', a), ru), xyz.inputs['Y'])
        self.L.new(self.math('MULTIPLY', self.math('COSINE', b), rv), xyz.inputs['Z'])
        w = self.math('ADD', self.math('MULTIPLY', self.math('SINE', b), rv), seed * 5.1)
        x = self.node('ShaderNodeTexNoise', noise_dimensions='4D', Scale=1., Detail=detail, Roughness=roughness)
        self.L.new(xyz.outputs[0], x.inputs['Vector']); self.L.new(w, x.inputs['W'])
        return x.outputs['Fac']

    def edge(self, aspect=1.):   # distance to the nearest edge, in units of the plane's height (u scaled by aspect)
        du = self.math('MULTIPLY', self.math('MINIMUM', self.u, self.math('SUBTRACT', 1, self.u)), aspect)
        return self.math('MINIMUM', du, self.math('MINIMUM', self.v, self.math('SUBTRACT', 1, self.v)))

    def image(self, path):
        img = bpy.data.images.load(path); img.colorspace_settings.name = 'sRGB'
        x = self.node('ShaderNodeTexImage'); x.image = img; x.interpolation = 'Cubic'; x.extension = 'EXTEND'
        return x.outputs['Color']

    def grey(self, value):
        x = self.node('ShaderNodeCombineColor')
        for i in range(3): self.feed(x.inputs[i], value)
        return x.outputs[0]

    def finish(self, colour, rough, height, strength, distance=.002, alpha=None):
        bump = self.node('ShaderNodeBump', Strength=strength, Distance=distance); self.L.new(height, bump.inputs['Height'])
        self.bsdf = self.node('ShaderNodeBsdfPrincipled')
        self.feed(self.bsdf.inputs['Base Color'], colour); self.feed(self.bsdf.inputs['Roughness'], rough); self.L.new(bump.outputs[0], self.bsdf.inputs['Normal'])
        self.rough, self.alpha = rough, alpha


def darker(colour, k): return tuple(c * k for c in colour)


def plaster(n, k):
    stipple = n.tile(k['stipple'], k['stipple'], 3., .55, 1)   # the roller's nap
    laps = n.tile(k['laps'], .8, 2., .4, 11)                    # its laps: soft bands down the wall (v up the wall)
    waves = n.tile(k['waves'], k['waves'] * .7, 2., .5, 2)      # the plaster under it, trowelled not quite flat
    mottle = n.tile(6, 6, 3., .55, 3)
    colour = n.mix(k['colour'], darker(k['colour'], 1 - k['mottle']), n.ramp(n.math('ADD', mottle, n.math('MULTIPLY', laps, .4)), .45, .95))
    rough = n.between(n.ramp(stipple, .35, .65), *k['rough'])
    n.finish(colour, rough, n.math('ADD', n.math('MULTIPLY', stipple, .6), n.math('ADD', n.math('MULTIPLY', waves, .4), n.math('MULTIPLY', laps, .15))), k['bump'])


def paint_body(n, k, size=(.4, .4)):
    # PAINT's counts are per 0.4 m tile: a plane of another size keeps the same features per metre.
    su, sv = size[0] / .4, size[1] / .4
    peel = n.tile(k['peel'] * su, k['peel'] * sv, 2., .5, 4)
    strokes = n.tile(k['strokes'][0] * su, k['strokes'][1] * sv, 3., .6, 5)   # long along u: the brush drawn along the wood
    colour = n.mix(k['colour'], darker(k['colour'], .96), n.ramp(strokes, .4, .6))
    rough = n.between(n.ramp(n.math('ADD', peel, n.math('MULTIPLY', strokes, .5)), .5, 1.), *k['rough'])
    return colour, rough, n.math('ADD', n.math('MULTIPLY', peel, .5), n.math('MULTIPLY', strokes, .7))


def paint(n, k):
    colour, rough, height = paint_body(n, k)
    n.finish(colour, rough, height, k['bump'], .001)


def sill_marks(k):
    """The sill's chips (u, v, length, width, turn, to the wood?) and hairline cracks (u0, u1, v), in its 0-1 UV.
    Most chips within 3 cm of the front edge, in the middle third and at the two front corners, whole paint
    between; a few elsewhere. Lengths 4-14 mm, mostly the bigger, so about 1.5 % of the sill is worn through."""
    rng, (SX, SY) = random.Random(k['seed']), k['size']
    chips = []
    for i in range(k['chips']):
        where = rng.random()
        if where < .55: u = rng.uniform(.35, .65)                             # the middle third
        elif where < .9: u = rng.choice((1, -1)) * rng.uniform(0, .05) / SX % 1    # a front corner (5 cm)
        else: u = rng.uniform(.08, .92)
        v = abs(rng.gauss(0, .011)) if rng.random() < .85 else rng.uniform(.03, .08)
        L = k['length'][0] + (k['length'][1] - k['length'][0]) * rng.random() ** .5
        chips.append((u, min(v, .1) / SY, L, L * rng.uniform(.5, .85), rng.uniform(-.5, .5), i % 6 == 0))
    cracks = []
    for i in range(k['cracks']):
        u0 = rng.uniform(.3, .55) if i % 2 == 0 else rng.uniform(.04, .1); length = rng.uniform(.05, .12) / SX
        cracks.append((u0, u0 + length, rng.uniform(.015, .05) / SY))
    return chips, cracks


def sill(n, k):
    colour, rough, height = paint_body(n, PAINT, k['size'])
    # A pre-war sill, its paint rubbed behind the front edge. With chips (SILL's `chips`, now none): a scatter, most along the front edge in its middle third
    # (where hands and pots rub) and at its two front corners; most only to the primer, greyer and flat, a few
    # to the wood, each with a faint grimy rim; a hairline crack or two along the grain; and the paint behind
    # the front edge rubbed matte and a little grey. v = 0 at the front edge.
    SX, SY = k['size']
    near = lambda metres: n.ramp(n.v, metres / SY, 0)                           # 1 at the front edge, 0 that far in
    middle = n.ramp(n.math('ABSOLUTE', n.math('SUBTRACT', n.u, .5)), .2, .1)     # the middle third, softly
    corners = n.ramp(n.math('MULTIPLY', n.math('MINIMUM', n.u, n.math('SUBTRACT', 1, n.u)), SX), .07, .015)
    ragged = n.math('SUBTRACT', n.tile(220, 34, 3., .7, 12), .5)               # each chip's broken outline, ~4 mm
    chips, cracks = sill_marks(k)
    chip, wood, rim = 0., 0., 0.
    for u, v, L, W, turn, deep in chips:
        du, dv = n.math('MULTIPLY', n.math('SUBTRACT', n.u, u), SX), n.math('MULTIPLY', n.math('SUBTRACT', n.v, v), SY)
        c, s = math.cos(turn), math.sin(turn)
        a = n.math('ADD', n.math('MULTIPLY', du, c * 2 / L), n.math('MULTIPLY', dv, s * 2 / L))
        b = n.math('SUBTRACT', n.math('MULTIPLY', dv, c * 2 / W), n.math('MULTIPLY', du, s * 2 / W))
        d = n.math('ADD', n.math('SQRT', n.math('ADD', n.math('MULTIPLY', a, a), n.math('MULTIPLY', b, b))), n.math('MULTIPLY', ragged, .9))
        chip = n.math('MAXIMUM', chip, n.ramp(d, 1., .92))
        rim = n.math('MAXIMUM', rim, n.ramp(d, 1.3, 1.))
        if deep: wood = n.math('MAXIMUM', wood, n.ramp(d, .62, .55))
    crack = 0.
    for u0, u1, v in cracks:   # a hair-thin line wandering along the grain, broken here and there
        along = n.math('MULTIPLY', n.ramp(n.u, u0, u0 + .01), n.ramp(n.u, u1, u1 - .01))
        wander = n.math('ADD', v, n.math('MULTIPLY', n.math('SINE', n.math('MULTIPLY', n.u, 70.)), .002 / SY))
        off = n.math('MULTIPLY', n.math('ABSOLUTE', n.math('SUBTRACT', n.v, wander)), SY)
        crack = n.math('MAXIMUM', crack, n.math('MULTIPLY', n.math('MULTIPLY', n.ramp(off, .0005, .0001), along), n.ramp(ragged, -.15, 0.)))
    rub = n.math('MULTIPLY', n.math('MAXIMUM', middle, n.math('MULTIPLY', corners, .6)), near(.045))
    colour = n.mix(colour, darker(PAINT['colour'], .9), n.math('MULTIPLY', rub, .5))   # rubbed: greyed a little
    colour = n.mix(colour, k['grime'], n.math('MULTIPLY', n.math('SUBTRACT', rim, chip, clamp=True), .18))
    colour = n.mix(colour, k['primer'], chip)
    colour = n.mix(colour, k['wood'], wood)
    colour = n.mix(colour, k['grime'], n.math('MULTIPLY', crack, .7))
    rough = n.math('MINIMUM', n.math('ADD', rough, n.math('ADD', n.math('MULTIPLY', rub, .35), n.math('MULTIPLY', n.math('MAXIMUM', chip, crack), .45))), .9)
    height = n.math('SUBTRACT', height, n.math('ADD', n.math('ADD', n.math('MULTIPLY', chip, .6), n.math('MULTIPLY', wood, .6)), n.math('MULTIPLY', crack, .5)))
    n.finish(colour, rough, height, .4, .001)


def glass_prints(k):
    """A hand's prints (u, v, half-width, half-height, turn, strength) round each lift, in metres from the pane's
    bottom left: ovals, uneven, a few to each hand, smeared upward by the push (glass() draws the smear)."""
    rng, (SX, SY) = random.Random(k['seed']), k['pane']
    prints = []
    for lift, count in zip(k['lifts'], k['prints']):
        for i in range(count):
            prints.append((lift * SX + rng.gauss(0, .022), rng.uniform(.012, .07), rng.uniform(.005, .007),
                           rng.uniform(.008, .011), rng.uniform(-.45, .45), rng.uniform(.4, 1.)))
    return prints


def glass(n, k):
    # One pane, whole (the room lays it once over each sash's glass): a few soft wipe arcs and a hand's prints low
    # down by each lift, as roughness the room scatters the lamps' highlights with. Clear glass is the base;
    # the city behind is never covered.
    def dist(cx, cy):
        du, dv = n.math('SUBTRACT', n.u, cx), n.math('SUBTRACT', n.v, cy)
        return n.math('SQRT', n.math('ADD', n.math('MULTIPLY', du, du), n.math('MULTIPLY', dv, dv)))
    def oval(x, y, rx, ry, turn):   # in pane metres: 1 on the oval's outline, 0 at its middle
        du = n.math('SUBTRACT', n.math('MULTIPLY', n.u, k['pane'][0]), x)
        dv = n.math('SUBTRACT', n.math('MULTIPLY', n.v, k['pane'][1]), y)
        c, s = math.cos(turn), math.sin(turn)
        a = n.math('ADD', n.math('MULTIPLY', du, c / rx), n.math('MULTIPLY', dv, s / rx))
        b = n.math('SUBTRACT', n.math('MULTIPLY', dv, c / ry), n.math('MULTIPLY', du, s / ry))
        return n.math('SQRT', n.math('ADD', n.math('MULTIPLY', a, a), n.math('MULTIPLY', b, b)))
    fine = n.tile(160, 160, 2., .5, 15)
    patchy = n.ramp(n.tile(6, 6, 2., .5, 14), .4, .65)
    mask = 0.
    for cx, cy, r in k['arcs']:   # a cloth's wipe: part of a ring, broken up
        arc = n.math('MULTIPLY', n.ramp(n.math('ABSOLUTE', n.math('SUBTRACT', dist(cx, cy), r)), .03, .005), patchy)
        mask = n.math('MAXIMUM', mask, n.math('MULTIPLY', arc, .55))
    ridges = n.math('ADD', .45, n.math('MULTIPLY', fine, .55))
    for x, y, rx, ry, turn, strength in glass_prints(k):   # a fingertip's oval, its ridges in the fine noise,
        tip = n.ramp(oval(x, y, rx, ry, turn), 1., .45)    # and above it the smear the push left, fainter
        smear = n.ramp(oval(x - math.sin(turn) * ry * .7, y + math.cos(turn) * ry * .7, rx * .9, ry * 1.5, turn), 1., .2)
        mask = n.math('MAXIMUM', mask, n.math('MULTIPLY', n.math('MAXIMUM', tip, n.math('MULTIPLY', smear, .45)), n.math('MULTIPLY', ridges, strength)))
    n.finish((0, 0, 0), n.math('ADD', k['clear'], n.math('MULTIPLY', mask, k['smudged'] - k['clear']), clamp=True), fine, 0.)
    n.maps = ('roughness',)


def voile(n, k):
    weft = n.tile(*k['slubs'], 2., .6, 6)                    # yarns across: slubs as long streaks along u
    warp = n.tile(k['slubs'][1], k['slubs'][0], 2., .6, 7)   # and down
    thick = n.math('ADD', n.ramp(weft, .45, .75), n.ramp(warp, .5, .8))
    alpha = n.math('ADD', k['open'], n.math('MULTIPLY', thick, .25), clamp=True)
    n.finish(k['colour'], .85, thick, k['bump'], .001, alpha=alpha)


def brushed(n, k):
    lines = n.tile(*k['lines'], 1., .5, 16)     # brushed along u, the rod's length
    patina = n.ramp(n.tile(4, 4, 3., .6, 17), .5, .75)
    colour = n.mix(k['colour'], k['patina'], n.math('MULTIPLY', patina, .7))
    colour = n.mix(colour, darker(k['colour'], 1.15), n.ramp(lines, .55, .7))
    rough = n.between(n.math('ADD', n.math('MULTIPLY', lines, .5), n.math('MULTIPLY', patina, .5)), *k['rough'])
    n.finish(colour, rough, lines, .15, .0005)


def cloth(n, k):
    a = n.math('SINE', n.math('MULTIPLY', n.u, 2 * math.pi * k['weave']))
    b = n.math('SINE', n.math('MULTIPLY', n.v, 2 * math.pi * k['weave']))
    weave = n.math('MULTIPLY', n.math('ADD', a, 1), n.math('ADD', b, 1))
    fuzz = n.tile(40, 40, 4., .6, 8)
    colour = n.mix(k['colour'], darker(k['colour'], .85), n.ramp(fuzz, .35, .7))
    n.finish(colour, n.between(n.ramp(fuzz, .3, .7), *k['rough']), n.math('ADD', n.math('MULTIPLY', weave, .25), n.math('MULTIPLY', fuzz, .3)), k['bump'], .0005)


def spine(n, k):
    a = n.math('SINE', n.math('MULTIPLY', n.u, 2 * math.pi * k['weave'][0]))
    b = n.math('SINE', n.math('MULTIPLY', n.v, 2 * math.pi * k['weave'][1]))
    weave = n.math('MULTIPLY', n.math('ADD', a, 1), n.math('ADD', b, 1))
    fuzz = n.tile(10, 40, 4., .6, 18)
    ends = n.ramp(n.math('MINIMUM', n.v, n.math('SUBTRACT', 1, n.v)), .04, 0)                    # head and tail
    joints = n.ramp(n.math('MINIMUM', n.u, n.math('SUBTRACT', 1, n.u)), .12, 0)                  # where it bends open
    rub = n.math('MULTIPLY', n.math('MAXIMUM', ends, n.math('MULTIPLY', joints, .6)), n.ramp(fuzz, .3, .6), clamp=True)
    b0, b1, b2, b3 = k['bands']
    inside = lambda lo, hi: n.math('MULTIPLY', n.math('GREATER_THAN', n.v, lo), n.math('LESS_THAN', n.v, hi))
    band = n.math('MAXIMUM', inside(b0, b0 + .008), n.math('MAXIMUM', inside(b1 - .008, b1), n.math('MAXIMUM', inside(b2, b2 + .008), inside(b3 - .008, b3))))
    colour = n.mix(k['colour'], darker(k['colour'], .85), n.ramp(fuzz, .35, .7))
    colour = n.mix(colour, darker(k['colour'], .7), band)
    colour = n.mix(colour, k['rub'], n.math('MULTIPLY', rub, .6))
    rough = n.math('ADD', n.between(n.ramp(fuzz, .3, .7), .7, .85), n.math('MULTIPLY', rub, .1))
    height = n.math('SUBTRACT', n.math('ADD', n.math('MULTIPLY', weave, .25), n.math('MULTIPLY', fuzz, .3)), n.math('MULTIPLY', band, .5))
    n.finish(colour, rough, height, .4, .0005)


def pages(n, k):
    leaves = n.tile(2, k['leaves'], 1., .5, 9)           # each leaf a fine line along u
    lift = n.tile(3, 12, 2., .5, 10)
    colour = n.mix(k['colour'], darker(k['colour'], .82), n.ramp(leaves, .55, .75))
    n.finish(colour, n.between(leaves, *k['rough']), n.math('ADD', n.math('MULTIPLY', leaves, .7), n.math('MULTIPLY', lift, .3)), k['bump'], .0005)


def cover(which):
    def build(n, k):
        aspect = k['px'][0] / k['px'][1]
        art = n.image(os.path.join(INPUTS, which + '.png'))
        grain = n.tile(60, 75, 3., .6, 19)
        scuff = n.ramp(n.tile(14, 3, 3., .7, 20), .62, .8)   # scuffs across the board, from being slid off a shelf
        # Rubbed white: the cloth worn through to its pale fibres in a thin rim (k['edge'], about 2 mm), patchy
        # along the edges, strongest and a little wider at the four corners and at the spine side's head and
        # tail (u = 0), soft-edged; raised fuzz, never a dark trough.
        su, sv = n.math('MULTIPLY', n.math('MINIMUM', n.u, n.math('SUBTRACT', 1, n.u)), aspect), n.math('MINIMUM', n.v, n.math('SUBTRACT', 1, n.v))
        rim = n.ramp(n.edge(aspect), k['edge'], k['edge'] * .2)
        patchy = n.ramp(n.tile(16, 20, 2., .5, 21), .4, .65)                                       # worn in places, whole between
        corner = n.ramp(n.math('MAXIMUM', su, sv), k['edge'] * 3, k['edge'] * .5)                  # both edges near: a corner
        ends = n.math('MULTIPLY', n.ramp(n.math('MULTIPLY', n.u, aspect), k['edge'] * 1.6, 0), n.ramp(sv, .07, .01))   # spine side, head and tail
        fibres = n.ramp(n.tile(140, 175, 4., .7, 22), .3, .7)
        rub = n.math('MULTIPLY', n.math('MAXIMUM', n.math('MULTIPLY', rim, patchy), n.math('MAXIMUM', corner, ends)), n.between(fibres, .55, 1.), clamp=True)
        colour = n.mix(art, darker((1, 1, 1), .97), n.ramp(grain, .4, .7), 'MULTIPLY')
        colour = n.mix(colour, k['rub'], n.math('ADD', n.math('MULTIPLY', rub, .85), n.math('MULTIPLY', scuff, .08), clamp=True))
        rough = n.math('ADD', n.between(n.ramp(grain, .4, .7), *k['rough']), n.math('ADD', n.math('MULTIPLY', scuff, .15), n.math('MULTIPLY', rub, .35)))
        n.finish(colour, n.math('MINIMUM', rough, .9), n.math('ADD', n.math('MULTIPLY', grain, .3), n.math('MULTIPLY', n.math('MULTIPLY', rub, fibres), .12)), .3, .0005)
    return build


SURFACES = {'plaster': (plaster, PLASTER), 'paint': (paint, PAINT), 'sill': (sill, SILL), 'glass': (glass, GLASS),
            'voile': (voile, VOILE), 'brushed': (brushed, BRUSHED), 'cloth': (cloth, CLOTH), 'spine': (spine, SPINE),
            'pages': (pages, PAGES), 'cover-mech': (cover('cover-mech'), COVER), 'cover-comms': (cover('cover-comms'), COVER)}


def bake(ob, n, name, px, kind, socket, colorspace):
    W, H = px[0] // SHRINK, px[1] // SHRINK
    img = bpy.data.images.new(name, W, H, float_buffer=False); img.colorspace_settings.name = colorspace
    tex = n.N.new('ShaderNodeTexImage'); tex.image = img; n.N.active = tex; tex.select = True
    n.L.new(socket, n.out.inputs['Surface'])
    sc.render.bake.use_pass_direct = sc.render.bake.use_pass_indirect = False; sc.render.bake.use_pass_color = True
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type=kind, margin=0)   # the plane fills the map: no edge to bleed past
    path = os.path.join(OUT, name + '.jpg')
    img.save(filepath=path, quality=90)
    img.scale(W // 2, H // 2); img.save(filepath=path.replace('.jpg', '-lite.jpg'), quality=88)
    bpy.data.images.remove(img); n.N.remove(tex)
    print('wrote', name, W, 'x', H, flush=True)
    full = bpy.data.images.load(path); full.colorspace_settings.name = colorspace
    return full


maps = {}
for name in PIECES[PIECE]:
    build, k = SURFACES[name]
    bpy.ops.mesh.primitive_plane_add(size=1); ob = bpy.context.object; ob.name = name
    n = Nodes(ob, name); build(n, k)
    emit = n.node('ShaderNodeEmission'); n.L.new(n.grey(n.rough), emit.inputs['Color'])
    got = {}
    if 'color' in n.maps: got['color'] = bake(ob, n, name + '-color', k['px'], 'DIFFUSE', n.bsdf.outputs[0], 'sRGB')
    if 'roughness' in n.maps: got['roughness'] = bake(ob, n, name + '-roughness', k['px'], 'EMIT', emit.outputs[0], 'Non-Color')
    if 'normal' in n.maps: got['normal'] = bake(ob, n, name + '-normal', k['px'], 'NORMAL', n.bsdf.outputs[0], 'Non-Color')
    if n.alpha is not None:
        n.L.new(n.grey(n.alpha), emit.inputs['Color'])
        got['alpha'] = bake(ob, n, name + '-alpha', k['px'], 'EMIT', emit.outputs[0], 'Non-Color')
    maps[name] = got
    bpy.data.objects.remove(ob)
    stage(name)


# ---------------------------------------------------------------- the preview: a swatch of each, as the room repeats it
REPEAT = {'plaster': .5, 'paint': 1.2, 'glass': 1, 'voile': 5, 'brushed': 5, 'cloth': 5, 'pages': 10}   # the rest are whole


def swatch(name, at, size):
    px = SURFACES[name][1]['px']
    bpy.ops.mesh.primitive_plane_add(size=1, location=at, rotation=(math.pi / 2, 0, 0))
    ob = bpy.context.object; ob.name = name + ' swatch'
    ob.scale = (size, size * px[1] / px[0], 1) if px[0] >= px[1] else (size * px[0] / px[1], size, 1)
    for loop in ob.data.uv_layers.active.data: loop.uv = loop.uv * REPEAT.get(name, 1)
    mt = bpy.data.materials.new(name + ' swatch'); mt.use_nodes = True; nt = mt.node_tree
    b = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED')
    t = {key: nt.nodes.new('ShaderNodeTexImage') for key in maps[name]}
    for key, node in t.items(): node.image = maps[name][key]
    if name == 'glass':   # the smudges as the room draws them: dark glass, its highlight scattered where smudged
        b.inputs['Base Color'].default_value = (0, 0, 0, 1); nt.links.new(t['roughness'].outputs['Color'], b.inputs['Roughness'])
    else:
        nt.links.new(t['color'].outputs['Color'], b.inputs['Base Color']); nt.links.new(t['roughness'].outputs['Color'], b.inputs['Roughness'])
        nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(t['normal'].outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    if name == 'brushed': b.inputs['Metallic'].default_value = 1
    if 'alpha' in t: nt.links.new(t['alpha'].outputs['Color'], b.inputs['Alpha'])
    ob.data.materials.append(mt)


names = PIECES[PIECE]
for i, name in enumerate(names):
    swatch(name, ((i - (len(names) - 1) / 2) * .55, 0, .25), .5)
bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 1, 0), rotation=(math.pi / 2, 0, 0)); bpy.context.object.name = 'Backdrop'
key = bpy.data.lights.new('Key', 'AREA'); key.energy = 120; key.size = 1.2; key.color = (1, .92, .82)
ko = bpy.data.objects.new('Key', key); sc.collection.objects.link(ko); ko.location = (-1.6, -1.4, 1.4)
ko.rotation_euler = (Vector((0, 0, .25)) - ko.location).to_track_quat('-Z', 'Y').to_euler()   # raking, so the relief shows
world = bpy.data.worlds.new('Room'); sc.world = world; world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Strength'].default_value = .3
cam = bpy.data.objects.new('Camera', bpy.data.cameras.new('Camera')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.lens = 50; cam.location = (0, -max(2.2, .62 * len(names) + 1.2), .3)
cam.rotation_euler = (Vector((0, 0, .25)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = (700, 300, 100) if TEST else (1800, 760, 100)
sc.cycles.samples = 64 if TEST else 384; sc.cycles.use_denoising = True
sc.view_settings.view_transform = 'AgX'
try: bpy.ops.file.pack_all()
except RuntimeError as err: print('pack_all:', err)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, PIECE + '.blend'), copy=True, compress=True)
stage('saved ' + PIECE + '.blend')
sc.render.filepath = os.path.join(OUT, 'preview.png'); sc.render.image_settings.file_format = 'PNG'
bpy.ops.render.render(write_still=True)
stage('preview')
