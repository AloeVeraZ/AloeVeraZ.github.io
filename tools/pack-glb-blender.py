# Blender -b -P pack.py -- SRC OUTDIR FULL_TRIS LIGHT_TRIS [recolor] [--thin RULES]
# Writes assembly.glb (<= FULL_TRIS) and light.glb (<= LIGHT_TRIS), keeping node names.
# --thin '[["screw|bearing", .1], ...]' thins only the parts whose names match, to that ratio, in
# assembly.glb, and leaves everything else as tessellated: collapsing the whole assembly to a budget
# tore holes in flat CAD faces. FULL_TRIS is then ignored.
import bpy, sys, json, re
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]
thin=None
if '--thin' in a: i=a.index('--thin'); thin=json.loads(a[i+1]); a=a[:i]+a[i+2:]
src,out,full,light=a[0],a[1],int(a[2]),int(a[3]); recolor=len(a)>4
def load():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    return [o for o in bpy.context.scene.objects if o.type=='MESH']
def tris(ms): return sum(sum(len(p.vertices)-2 for p in m.data.polygons) for m in {o.data:o for o in ms}.values() for _ in [0])
def decimate(ms,target):
    datas={o.data:o for o in ms}
    total=sum(sum(len(p.vertices)-2 for p in d.polygons) for d in datas)
    if total<=target: return total
    small=sum(sum(len(p.vertices)-2 for p in d.polygons) for d in datas if len(d.polygons)<400)
    r=max(.02,(target-small)/max(1,total-small))
    for d,o in datas.items():
        if len(d.polygons)<400: continue
        bpy.context.view_layer.objects.active=o
        m=o.modifiers.new('d','DECIMATE'); m.ratio=r; m.use_collapse_triangulate=True
    return r
def thin_parts(ms,rules):
    for o in ms:
        names,n=[],o
        while n: names.append(n.name); n=n.parent
        names=' '.join(names).lower()
        r=next((r for pattern,r in rules if re.search(pattern,names)),None)
        if r is None or len(o.data.polygons)<200: continue
        m=o.modifiers.new('d','DECIMATE'); m.ratio=r; m.use_collapse_triangulate=True
    return 'rules'
def black():
    # Flat light-grey STEP colours read as black PLA, as printed.
    for m in bpy.data.materials:
        b=m.node_tree and m.node_tree.nodes.get('Principled BSDF')
        if not b: continue
        c=b.inputs['Base Color'].default_value
        if abs(c[0]-c[1])<.03 and abs(c[1]-c[2])<.03 and c[0]>.35: b.inputs['Base Color'].default_value=(.07,.07,.075,1); b.inputs['Roughness'].default_value=.5
for name,target in (('assembly',full),('light',light)):
    ms=load()
    if recolor: black()
    r=thin_parts(ms,thin) if thin and name=='assembly' else decimate(ms,target)
    bpy.ops.export_scene.gltf(filepath=f'{out}/{name}.glb',export_format='GLB',export_apply=True,export_yup=True,export_extras=False)
    print('PACKED',name,'ratio',r)
cs=[o.matrix_world@Vector(c) for o in bpy.context.scene.objects if o.type=='MESH' for c in o.bound_box]
size=[round((max(c[i] for c in cs)-min(c[i] for c in cs))*1000) for i in (0,2,1)]
print('ENVELOPE',size)
