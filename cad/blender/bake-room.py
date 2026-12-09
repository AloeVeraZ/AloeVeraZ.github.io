# The light that bounces round the TrainUI room, baked in Cycles for three.js (cad/room-bake.js).
# The room is the site's own (cad/blender/dump-room.js, its meshes cut down to what the bake needs: `role`
# target, the shell the lightmap is for, or occluder, what only blocks and bounces light), lit by the
# room's own lights. Baked: diffuse light, indirect only (the lamps' direct light and shadows stay live
# in three.js), into one atlas over lightmap UVs made here.
#
#   blender -b --factory-startup -P bake-room.py -- [--test] [--samples N] [--size PX] [--room DIR] [--out DIR]
# Reads DIR/room.json and room.bin (default: room/ beside this script). Writes into --out (default out/):
#   room-light.jpg (the atlas, sRGB, scaled by `scale`), room-light-lite.jpg (half), room-light.json
#   ({scale, size, meshes: {key: [byte offset, float count]}}), room-light.bin (each target's lightmap
#   UVs, one (u, v) per face corner in three.js's index order), room-light.exr (the raw bake) and
#   view.png (Cycles' own picture of the first view under the same lights, to compare against).
# --test: a 256 px atlas at 16 samples and a small, quick view.png. --dry: no bake and no render, only the
# import, the UVs and room-light.json/.bin (with a grey stand-in atlas), to check a job before sending it.
# Every run prints `atlas: N% covered, D cm a texel` once the UVs are packed.
import bpy, json, math, os, sys
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
opt = lambda name, default: argv[argv.index(name) + 1] if name in argv else default
TEST, DRY = '--test' in argv, '--dry' in argv
SAMPLES, SIZE = int(opt('--samples', 16 if TEST else 1024)), int(opt('--size', 256 if TEST else 2048))
ROOM = os.path.abspath(opt('--room', os.path.join(HERE, 'room')))
OUT = os.path.abspath(opt('--out', os.path.join(HERE, 'out'))); os.makedirs(OUT, exist_ok=True)
# Watts in Cycles for a candela in three.js: one rule for every light, so they keep their balance (three's
# own falloff is not inverse-square: the runtime scales the whole bake once to match the room as it looks).
WATTS = 4 * math.pi

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
for kind in (('METAL',) if sys.platform == 'darwin' else ('OPTIX', 'CUDA')):
    try: prefs.compute_device_type = kind
    except TypeError: continue
    prefs.get_devices()
    for d in prefs.devices: d.use = d.type == kind
    if any(d.use for d in prefs.devices): break
print('DEVICES', prefs.compute_device_type, [d.name for d in prefs.devices if d.use])
scene.cycles.device = 'GPU'
scene.cycles.samples = SAMPLES
scene.cycles.max_bounces, scene.cycles.diffuse_bounces = 8, 6
scene.cycles.use_denoising = True
# Light glancing off something glossy onto a wall (a caustic) is found only by chance: it speckled the walls.
scene.cycles.caustics_reflective = scene.cycles.caustics_refractive = False

# Three (x, y, z) is Blender (x, -z, y).
Z_UP = lambda a: np.asarray(a, np.float32).reshape(-1, 3)[:, [0, 2, 1]] * np.float32([1, -1, 1])
head = json.load(open(os.path.join(ROOM, 'room.json')))
blob = np.fromfile(os.path.join(ROOM, 'room.bin'), dtype=np.uint8)
arr = lambda ref, dt: None if ref is None else np.frombuffer(blob, dtype=dt, count=ref[1], offset=ref[0])


# ---------------------------------------------------------------- materials, as three draws them (its colours are linear)
images = {}
def image(i):
    if i not in images:
        img = bpy.data.images.load(os.path.join(ROOM, f'tex{i}.png'), check_existing=True); img.pack(); images[i] = img
    return images[i]


# The Mix node has a Factor, A, B and Result for each kind of data: the colour ones are the enabled ones.
sock = lambda sockets, name: next(x for x in sockets if x.name == name and x.enabled)


def material(i):
    m = head['mats'][i]
    mat = bpy.data.materials.new(m.get('name') or f"{m['type']} {i}")
    mat['side'] = m.get('side') or 0   # three's: 0 front, 1 back, 2 both
    mat.use_nodes = True
    nt = mat.node_tree; n, l = nt.nodes, nt.links
    for x in list(n): n.remove(x)
    out = n.new('ShaderNodeOutputMaterial'); bsdf = n.new('ShaderNodeBsdfPrincipled')
    colour = list(m.get('color') or [.8, .8, .8])
    base = bsdf.inputs['Base Color']; base.default_value = (*colour, 1)
    t = m.get('map')
    if t is not None:
        info = head['texs'][t]
        uv = n.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'
        tx = n.new('ShaderNodeTexImage'); tx.image = image(t); tx.extension = 'REPEAT' if info.get('wrap') else 'EXTEND'
        mp = n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (*info.get('repeat', [1, 1]), 1); mp.inputs['Location'].default_value = (*info.get('offset', [0, 0]), 0)
        if not info.get('flipY', True):
            flip = n.new('ShaderNodeVectorMath'); flip.operation = 'MULTIPLY_ADD'; flip.inputs[1].default_value = (1, -1, 1); flip.inputs[2].default_value = (0, 1, 0)
            l.new(uv.outputs[0], flip.inputs[0]); l.new(flip.outputs[0], mp.inputs['Vector'])
        else: l.new(uv.outputs[0], mp.inputs['Vector'])
        l.new(mp.outputs[0], tx.inputs['Vector'])
        mul = n.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; sock(mul.inputs, 'Factor').default_value = 1
        l.new(tx.outputs['Color'], sock(mul.inputs, 'A')); sock(mul.inputs, 'B').default_value = (*colour, 1); l.new(sock(mul.outputs, 'Result'), base)
    if m.get('vertexColors'):
        vc = n.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'
        mul2 = n.new('ShaderNodeMix'); mul2.data_type = 'RGBA'; mul2.blend_type = 'MULTIPLY'; sock(mul2.inputs, 'Factor').default_value = 1
        if base.is_linked: l.new(base.links[0].from_socket, sock(mul2.inputs, 'A'))
        else: sock(mul2.inputs, 'A').default_value = (*colour, 1)
        l.new(vc.outputs['Color'], sock(mul2.inputs, 'B')); l.new(sock(mul2.outputs, 'Result'), base)
    bsdf.inputs['Roughness'].default_value = m.get('roughness') if m.get('roughness') is not None else .5
    bsdf.inputs['Metallic'].default_value = m.get('metalness') or 0
    emit, k = m.get('emissive') or [0, 0, 0], m.get('emissiveIntensity') or 0
    # Glow seen, not cast: in three.js an emissive surface lights nothing, the room's lights do that.
    glow = 1 if m['type'] == 'MeshBasicMaterial' else k if max(emit) > 0 else 0
    if glow:
        bsdf.inputs['Emission Color'].default_value = (*(colour if m['type'] == 'MeshBasicMaterial' else emit), 1)
        seen = n.new('ShaderNodeMath'); seen.operation = 'MULTIPLY'; seen.inputs[1].default_value = glow
        l.new(n.new('ShaderNodeLightPath').outputs['Is Camera Ray'], seen.inputs[0]); l.new(seen.outputs[0], bsdf.inputs['Emission Strength'])
    shader = bsdf.outputs[0]
    opacity = m.get('opacity') if m.get('opacity') is not None else 1
    if m.get('transparent') and opacity < 1:
        mix = n.new('ShaderNodeMixShader'); mix.inputs[0].default_value = opacity
        l.new(n.new('ShaderNodeBsdfTransparent').outputs[0], mix.inputs[1]); l.new(shader, mix.inputs[2]); shader = mix.outputs[0]
    l.new(shader, out.inputs['Surface'])
    return mat


mats = {}
def mat_of(i):
    if i not in mats: mats[i] = material(i)
    return mats[i]


# ---------------------------------------------------------------- the meshes: one polygon a triangle, in three's index order
targets, others = [], []
for k, mesh in enumerate(head['meshes']):
    P, idx = Z_UP(arr(mesh['P'], np.float32)), arr(mesh['idx'], np.uint32)
    tris = idx[:len(idx) // 3 * 3].reshape(-1, 3)
    if not len(tris): continue
    # Three's corners one for one, on welded vertices: three splits its geometry at every crease and seam (each
    # face of a box, each board of the window), which left every triangle an island of its own in the atlas. A
    # triangle that welding would collapse keeps vertices of its own; per-corner data comes from three's indices.
    _, first, weld = np.unique(np.round(P / 1e-5).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    corner, V = weld.ravel()[tris], P[first]
    flat = (corner[:, 0] == corner[:, 1]) | (corner[:, 1] == corner[:, 2]) | (corner[:, 2] == corner[:, 0])
    corner[flat] = len(V) + np.arange(3 * flat.sum()).reshape(-1, 3); V = np.concatenate([V, P[tris[flat]].reshape(-1, 3)])
    slot = np.zeros(len(tris), np.int32)
    for s, gr in enumerate(mesh['groups']): slot[gr['start'] // 3:(gr['start'] + gr['count']) // 3] = s
    me = bpy.data.meshes.new(f"{mesh['role']} {k}")
    me.vertices.add(len(V)); me.vertices.foreach_set('co', V.ravel())
    me.loops.add(tris.size); me.loops.foreach_set('vertex_index', corner.astype(np.int32).ravel())
    me.polygons.add(len(tris)); me.polygons.foreach_set('loop_start', np.arange(0, tris.size, 3, dtype=np.int32))
    me.polygons.foreach_set('material_index', slot)
    me.update()   # no validate: it would drop degenerate triangles, and the corners must stay three's, one for one
    if mesh.get('uv') is not None:
        uv = arr(mesh['uv'], np.float32).reshape(-1, 2)
        me.uv_layers.new(name='UVMap').data.foreach_set('uv', uv[tris.ravel()].ravel())
    if mesh.get('col') is not None:
        c = arr(mesh['col'], np.float32).reshape(-1, 3)[tris.ravel()]
        a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER'); a.data.foreach_set('color', np.c_[c, np.ones(len(c))].astype(np.float32).ravel())
    if mesh.get('N') is not None:
        try: me.normals_split_custom_set(Z_UP(arr(mesh['N'], np.float32))[tris.ravel()].tolist())
        except Exception: pass
    for gr in mesh['groups']: me.materials.append(mat_of(gr['mat']))
    ob = bpy.data.objects.new(me.name, me); scene.collection.objects.link(ob)
    ob['key'], ob['corners'] = mesh['key'], int(tris.size)
    (targets if mesh['role'] == 'target' else others).append(ob)
print(f'room: {len(targets)} targets, {len(others)} occluders')

# ---------------------------------------------------------------- the lights, as the room has them
for i, L in enumerate(head['lights']):
    if L['type'] == 'HemisphereLight' or not L['intensity'] or (L.get('distance') or 0) >= 6: continue   # the fill and the sky stand in for bounce: the bake is the bounce
    spot = L['type'] == 'SpotLight'
    data = bpy.data.lights.new(f"{L['type']} {i}", 'SPOT' if spot else 'POINT')
    data.energy = L['intensity'] * WATTS; data.color = L['color'][:3]; data.shadow_soft_size = .03
    if spot: data.spot_size = 2 * L['angle']; data.spot_blend = L.get('penumbra') or 0
    ob = bpy.data.objects.new(data.name, data); scene.collection.objects.link(ob)
    ob.location = Vector(Z_UP(L['at'])[0])
    if spot and L.get('aim'): ob.rotation_euler = (Vector(Z_UP(L['aim'])[0]) - ob.location).to_track_quat('-Z', 'Y').to_euler()
world = bpy.data.worlds.new('dark'); scene.world = world; world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0

# ---------------------------------------------------------------- lightmap UVs, packed over all the targets
for ob in targets:
    layer = ob.data.uv_layers.new(name='Light'); ob.data.uv_layers.active = layer
bpy.ops.object.select_all(action='DESELECT')
for ob in targets: ob.select_set(True)
bpy.context.view_layer.objects.active = targets[0]
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0, area_weight=0, scale_to_bounds=False)
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.average_islands_scale()
# Every face keeps its share: shrinking the ones facing away from the room's middle took frame rims, shelf
# tops and the desk's underside, all in sight, down to one flat colour each.
# Three texels round each island, six between two, however many there are ('FRACTION': the default margin grows
# with the island count, and the room's thousands of small ones left 94% of the atlas margin).
bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=3 / SIZE)
bpy.ops.object.mode_set(mode='OBJECT')
# Edit mode drops a face it can't build: three's corners would no longer line up (room-bake.js skips such a mesh).
lost = [ob.name for ob in targets if len(ob.data.loops) != ob['corners']]
if lost: print('STOP: corners changed in', lost, flush=True); sys.exit(1)
area = cover = 0.
for ob in targets:
    uv = np.zeros(len(ob.data.loops) * 2, np.float32); ob.data.uv_layers['Light'].data.foreach_get('uv', uv)
    e = uv.reshape(-1, 3, 2); e = e[:, 1:] - e[:, :1]
    cover += float(np.abs(e[:, 0, 0] * e[:, 1, 1] - e[:, 0, 1] * e[:, 1, 0]).sum()) / 2
    area += sum(p.area for p in ob.data.polygons)
print(f'atlas: {100 * cover:.0f}% covered, {100 * math.sqrt(area / cover) / SIZE:.2f} cm a texel', flush=True)

# ---------------------------------------------------------------- the bake
atlas = bpy.data.images.new('room-light', SIZE, SIZE, float_buffer=True, alpha=False)
for ob in targets:
    for mat in ob.data.materials:
        if mat.node_tree.nodes.get('bake'): continue
        node = mat.node_tree.nodes.new('ShaderNodeTexImage'); node.name = 'bake'; node.image = atlas
        mat.node_tree.nodes.active = node
if DRY: atlas.pixels.foreach_set(np.full(SIZE * SIZE * 4, .5, np.float32))
# Each object's margin is drawn over whatever lies within it, another object's island too: half the gap.
else: bpy.ops.object.bake(type='DIFFUSE', pass_filter={'INDIRECT'}, margin=3, use_clear=True)
atlas.filepath_raw = os.path.join(OUT, 'room-light.exr'); atlas.file_format = 'OPEN_EXR'; atlas.save()


def soften(px):
    """What noise is left (Cycles doesn't denoise a bake), smoothed by a binomial blur two texels each way: it
    stays inside an island and its three-texel margin, never reaching the next island's."""
    k = np.float32([1, 4, 6, 4, 1]) / 16
    for axis in (0, 1):
        p = np.pad(px, [(2, 2) if a == axis else (0, 0) for a in range(px.ndim)], mode='edge')
        px = sum(w * np.take(p, np.arange(i, i + px.shape[axis]), axis=axis) for i, w in enumerate(k))
    return px.astype(np.float32)

# The atlas for the web: scaled so the brightest of it (bar a few texels) is white, sRGB-encoded so its
# dark corners keep their steps; three.js takes it back to linear and times it by `scale` (room-bake.js).
px = np.array(atlas.pixels[:], np.float32).reshape(SIZE, SIZE, 4)[..., :3]
if not DRY: px = soften(px)
lit = px.max(2)
scale = float(np.percentile(lit[lit > 1e-6], 99.8)) if (lit > 1e-6).any() else 1.
enc = np.clip(px / scale, 0, 1)
enc = np.where(enc <= .0031308, enc * 12.92, 1.055 * enc ** (1 / 2.4) - .055).astype(np.float32)
web = bpy.data.images.new('room-light-web', SIZE, SIZE, alpha=False)
web.pixels.foreach_set(np.concatenate([enc, np.ones((SIZE, SIZE, 1), np.float32)], 2).ravel())
web.file_format = 'JPEG'
web.save(filepath=os.path.join(OUT, 'room-light.jpg'), quality=88)
web.scale(SIZE // 2, SIZE // 2); web.save(filepath=os.path.join(OUT, 'room-light-lite.jpg'), quality=86)

# Each target's lightmap UVs, a face corner each, in the order three.js has the corners.
parts, meshes, offset = [], {}, 0
for ob in targets:
    uv = np.zeros(len(ob.data.loops) * 2, np.float32); ob.data.uv_layers['Light'].data.foreach_get('uv', uv)
    meshes[ob['key']] = [offset, len(uv)]; parts.append(uv.tobytes()); offset += uv.nbytes
open(os.path.join(OUT, 'room-light.bin'), 'wb').write(b''.join(parts))
json.dump({'scale': scale, 'size': SIZE, 'meshes': meshes}, open(os.path.join(OUT, 'room-light.json'), 'w'))
print(f'wrote room-light: {SIZE} px, scale {scale:.4g}, {len(meshes)} meshes')

if DRY: sys.exit(0)

# ---------------------------------------------------------------- Cycles' own view of the room, to compare
# The room's first view (trainui-room.js `overview`) at 1440 x 672, every light at work, no stand-in fill.
W, H = (720, 336) if TEST else (1440, 672)
fov, aspect = math.radians(50), W / H
reach = math.tan(fov / 2); away = max(1.16 / (reach * aspect), .66 / reach)
target = np.float32([.07, .61, .35]); d = np.float32([-.26, .32, 1]); eye = target + d / np.linalg.norm(d) * away
target[1] *= .75; eye[1] *= .75
cam = bpy.data.cameras.new('first view'); cam.sensor_fit = 'VERTICAL'; cam.angle_y = fov; cam.clip_start = .02
co = bpy.data.objects.new('first view', cam); scene.collection.objects.link(co); scene.camera = co
co.location = Vector(Z_UP(eye)[0]); co.rotation_euler = (Vector(Z_UP(target)[0]) - co.location).to_track_quat('-Z', 'Y').to_euler()
scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = W, H, 100
scene.cycles.samples = 64 if TEST else 512
scene.view_settings.view_transform = 'AgX'

def save_blend(name):
    """The scene as it stands, its images packed in, for the time-lapse (timelapse-scene.py)."""
    try: bpy.ops.file.pack_all()
    except RuntimeError as e: print('pack_all:', e)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, name + '.blend'), copy=True, compress=True)
    print('wrote', name + '.blend', flush=True)

save_blend('room-light')
scene.render.filepath = os.path.join(OUT, 'view.png'); scene.render.image_settings.file_format = 'PNG'
bpy.ops.render.render(write_still=True)
print('wrote view.png')
