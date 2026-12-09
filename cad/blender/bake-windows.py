"""Render the night city's lit windows (cad/nyc-window.js, BUILDING) as an atlas of 32 small rooms.

Each tile is one window seen square on from outside, at night, its room lit from within: the upper
two rows flats behind double-hung sashes (ceiling lights or a table lamp, 2700-4000 K, blinds or
curtains part drawn, furniture, now and then a TV's blue), the lower two offices behind a curtain
wall (rows of panel lights, partitions, desks). Each window is rendered on its own with a perspective camera a little off
square, in Cycles with denoising, Standard view so the shader gets the light as it is, and laid into
a 2048 x 1024 atlas (8 x 4 tiles of 256 px), saved as JPEG in cad/textures/.

    Blender -b --factory-startup -P cad/blender/bake-windows.py -- <out dir> [--samples N]
"""
import bpy, sys, os, random, math
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
OUT = args[0]
SAMPLES = int(args[args.index('--samples') + 1]) if '--samples' in args else 96
COLS, ROWS, PX = 8, 4, 256
rng = random.Random(1907)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.samples = SAMPLES; sc.cycles.use_denoising = True
prefs = bpy.context.preferences.addons['cycles'].preferences; prefs.compute_device_type = 'METAL'; prefs.get_devices()
for d in prefs.devices: d.use = True
sc.cycles.device = 'GPU'
sc.view_settings.view_transform = 'Standard'; sc.view_settings.exposure = 0
sc.render.resolution_x, sc.render.resolution_y = COLS * PX, ROWS * PX
w = bpy.data.worlds.new('night'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0, 0, 0, 1)

def mat(name, colour, rough=.8, emit=None, strength=0., kelvin=None, translucent=0.):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*colour, 1); b.inputs['Roughness'].default_value = rough
    if translucent: b.inputs['Transmission Weight'].default_value = 0; b.inputs['Subsurface Weight'].default_value = translucent; b.inputs['Subsurface Radius'].default_value = (.3, .25, .2)
    if emit or kelvin:
        if kelvin:
            bb = nt.nodes.new('ShaderNodeBlackbody'); bb.inputs['Temperature'].default_value = kelvin
            nt.links.new(bb.outputs[0], b.inputs['Emission Color'])
        else: b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = strength
    return m
def box(at, size, material):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at); o = bpy.context.object; o.scale = size
    o.data.materials.append(material); return o

FRAME = mat('frame', (.05, .05, .055), .6)
SILL = mat('stone', (.12, .11, .1), .8)
GLASS_TINT = mat('mullion', (.02, .022, .025), .3)
for r in range(ROWS):
    for c in range(COLS):
        office = r >= 2
        ox, oy = c * 1.0, (ROWS - 1 - r) * 1.0          # tile centre in x / z (z up), window plane at y = 0
        cx, cz = ox + .5, oy + .5
        # The room: 0.92 wide, 0.92 tall, 1.4 deep behind the pane (a 3 m room a tile).
        hue = rng.random()
        wall = mat(f'wall{r}{c}', [(.55, .5, .42), (.5, .48, .45), (.45, .42, .38), (.55, .45, .35), (.4, .42, .44)][rng.randrange(5)], .9)
        if office: wall = mat(f'ow{r}{c}', (.42, .43, .44), .85)
        x0, x1, z0, z1, D = cx - .46, cx + .46, cz - .46, cz + .46, 1.4
        box((cx, D + .02, cz), (.94, .02, .94), wall)                 # back
        box((x0 - .01, D / 2, cz), (.02, D, .94), wall); box((x1 + .01, D / 2, cz), (.02, D, .94), wall)
        box((cx, D / 2, z0 - .01), (.94, D, .02), mat(f'floor{r}{c}', (.25, .17, .1) if not office else (.18, .18, .2), .7))
        box((cx, D / 2, z1 + .01), (.94, D, .02), mat(f'ceil{r}{c}', (.7, .7, .68), .9))
        kelvin = rng.uniform(2700, 4000) if not office else rng.uniform(3500, 4300)
        tv = not office and rng.random() < .16
        if office:
            for k in range(3):                                             # rows of panel lights going back
                box((cx, .25 + k * .4, z1 - .005), (.6, .12, .01), mat(f'p{r}{c}{k}', (1, 1, 1), kelvin=kelvin, strength=14.))
            for k in range(rng.randrange(1, 4)):                           # partitions and desks
                px = rng.uniform(x0 + .1, x1 - .1)
                box((px, rng.uniform(.4, 1.1), z0 + .14), (rng.uniform(.2, .4), .03, .28), mat(f'part{r}{c}{k}', (.35, .37, .4), .8))
                box((px, rng.uniform(.3, 1.), z0 + .2), (.3, .2, .02), mat(f'desk{r}{c}{k}', (.5, .48, .45), .6))
                if rng.random() < .6: box((px, .5, z0 + .28), (.12, .01, .08), mat(f'mon{r}{c}{k}', (1, 1, 1), emit=(.75, .85, 1.), strength=3.))
            if rng.random() < .5:
                box((cx, .05, z1 - rng.uniform(.1, .45) / 2), (.92, .01, rng.uniform(.1, .45)), mat(f'shade{r}{c}', (.8, .78, .74), .9, emit=(.8, .76, .7), strength=.5))
        elif rng.random() < .7 and not tv:
            bpy.ops.mesh.primitive_cylinder_add(radius=.12, depth=.02, location=(cx + rng.uniform(-.2, .2), rng.uniform(.4, .9), z1 - .01))
            bpy.context.object.data.materials.append(mat(f'l{r}{c}', (1, 1, 1), kelvin=kelvin, strength=rng.uniform(9, 16)))
        else:                                                              # a table lamp low at one side
            lx = cx + rng.choice([-.3, .3])
            bpy.ops.mesh.primitive_uv_sphere_add(radius=.035, location=(lx, rng.uniform(.5, 1.), z0 + .3))
            bpy.context.object.data.materials.append(mat(f'l{r}{c}', (1, 1, 1), kelvin=kelvin - 300, strength=rng.uniform(25, 45) if not tv else 8))
        if tv:
            box((cx + rng.uniform(-.2, .2), D - .05, z0 + .32), (.34, .02, .2), mat(f'tv{r}{c}', (1, 1, 1), emit=(.3, .5, 1.), strength=6.))
        if not office:                                                     # furniture: a sofa or shelves, a plant
            box((cx + rng.uniform(-.25, .25), rng.uniform(.6, 1.2), z0 + .1), (rng.uniform(.3, .5), .25, .2), mat(f'f{r}{c}', [(.3, .22, .18), (.2, .22, .3), (.45, .4, .35)][rng.randrange(3)], .9))
            if rng.random() < .5: box((x1 - .12, D - .1, cz - .1), (.2, .15, .7), mat(f's{r}{c}', (.3, .2, .12), .8))
            # Blinds or curtains, drawn part way.
            if rng.random() < .5:
                drop = rng.uniform(.1, .8)
                slat = mat(f'bl{r}{c}', (.85, .83, .78), .7, translucent=.4)
                n = int(drop / .035)
                for k in range(n):
                    s = box((cx, .06, z1 - .02 - k * .035), (.9, .004, .03), slat); s.rotation_euler.x = rng.uniform(.6, 1.)
            else:
                tone = [(.85, .8, .7), (.7, .55, .45), (.6, .62, .7)][rng.randrange(3)]
                # Lit from the room behind, the cloth glows with the light through it.
                cloth = mat(f'cu{r}{c}', tone, .9, emit=tuple(v * .9 for v in tone), strength=rng.uniform(.12, .3))
                for side in (-1, 1):
                    width = rng.uniform(.12, .35)
                    bpy.ops.mesh.primitive_grid_add(x_subdivisions=40, y_subdivisions=2, size=1, location=(cx + side * (.46 - width / 2), .08, cz))
                    p = bpy.context.object; p.rotation_euler.x = math.pi / 2; p.scale = (width, .94, 1)
                    p.data.materials.append(cloth)
                    for v in p.data.vertices: v.co.z = .025 * math.sin(v.co.x * 2 * math.pi * 7)
        # The window itself from outside: a dark frame round the opening, a sill, and its bars.
        t = .04 if not office else .015
        for (ax, az, sx, sz) in [(cx, z1 + .02 - t / 2 + .02, 1, t), (cx, z0 - .02 + t / 2 - .02, 1, t), (x0 - .02 + t / 2 - .02, cz, t, 1), (x1 + .02 - t / 2 + .02, cz, t, 1)]:
            box((ax, -.01, az), (sx, .03, sz), FRAME)
        if office:
            box((cx, -.012, cz), (.012, .02, .94), GLASS_TINT)
        else:
            box((cx, -.012, cz + rng.uniform(-.05, .05)), (.94, .03, .035), FRAME)       # the meeting rail
            box((cx, -.03, z0 - .02), (1., .06, .03), SILL)

# Each window rendered on its own from a little below or above and to one side, as from across a
# street, so its room's ceiling or floor shows; then laid into the atlas.
import numpy as np
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
DIST = 3.
cam.data.lens = 36 * DIST / 1.0; cam.data.sensor_fit = 'HORIZONTAL'
sc.render.resolution_x = sc.render.resolution_y = PX
tmp = os.path.join(OUT, '_tile.png'); sc.render.filepath = tmp
atlas = np.zeros((ROWS * PX, COLS * PX, 4), np.float32)
for r in range(ROWS):
    for c in range(COLS):
        cx, cz = c + .5, (ROWS - 1 - r) + .5
        dx, dz = rng.uniform(-.5, .5), rng.uniform(-.9, .4)
        cam.location = (cx + dx, -DIST, cz + dz)
        cam.rotation_euler = (Vector((cx, 0, cz)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(tmp); px = np.array(img.pixels[:], np.float32).reshape(PX, PX, 4); bpy.data.images.remove(img)
        atlas[(ROWS - 1 - r) * PX:(ROWS - r) * PX, c * PX:(c + 1) * PX] = px
os.remove(tmp)
out = bpy.data.images.new('night-windows', COLS * PX, ROWS * PX)
out.pixels.foreach_set(atlas.ravel())
out.filepath_raw = os.path.join(OUT, 'night-windows.jpg'); out.file_format = 'JPEG'
sc.render.image_settings.quality = 90; out.save()
print('BAKED windows')
