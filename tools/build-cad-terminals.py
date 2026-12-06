"""Run with Blender in background mode. Dimensions are in mm, +Z faces the port."""
import base64
import json
import struct
import sys
from pathlib import Path

import bpy

ROOT = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
library = {}
materials = {}
for name, color, metal in [('nylon', (.91,.87,.73), 0), ('black', (.029,.034,.043), 0),
                           ('yellow', (.95,.56,.025), 0), ('rubber', (.019,.023,.027), 0),
                           ('tin', (.57,.61,.62), .86), ('brass', (.77,.47,.12), .82)]:
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    bs = mat.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value = (*color, 1)
    bs.inputs['Metallic'].default_value = metal
    bs.inputs['Roughness'].default_value = .32 if metal else .48
    materials[name] = mat

def prism(label, outline, bottom, top, material):
    n = len(outline)
    vertices = [(x,y,z) for z in (bottom,top) for x,y in outline]
    faces = [tuple(reversed(range(n))),tuple(range(n,2*n))]
    faces += [(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)]
    mesh = bpy.data.meshes.new(label)
    mesh.from_pydata(vertices, [], faces)
    obj = bpy.data.objects.new(label, mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(materials[material])
    return obj

def block(label,x,y,w,h,bottom,top,mat):
    a,b=w/2,h/2
    return prism(label,[(x-a,y-b),(x+a,y-b),(x+a,y+b),(x-a,y+b)],bottom,top,mat)

def apply(obj, mod):
    bpy.context.view_layer.objects.active=obj
    bpy.ops.object.modifier_apply(modifier=mod.name)

def cut(obj,tool):
    mod=obj.modifiers.new('Open cavity','BOOLEAN')
    mod.operation='DIFFERENCE'
    mod.object=tool
    apply(obj,mod)
    bpy.data.objects.remove(tool,do_unlink=True)

def bevel(obj,width):
    mod=obj.modifiers.new('Moulded edges','BEVEL')
    mod.width=width
    mod.segments=2
    apply(obj,mod)

def sleeve(x,y,r,bottom,top,mat):
    import math
    def tube(radius,z0,z1):
        return prism('Crimp barrel',[(x+radius*math.cos(i*math.tau/16),y+radius*math.sin(i*math.tau/16)) for i in range(16)],z0,z1,mat)
    obj=tube(r,bottom,top)
    cut(obj,tube(r*.74,bottom-.1,top+.1))
    return obj

def mould(name,ways,pitch,width,height,depth,material,rows=1):
    a,b=width/2,height/2
    chamfer=.9 if name in ('XT30','MicroFit') else .38
    outline=[(-a,-b),(a-chamfer,-b),(a,-b+chamfer),(a,b),(-a+chamfer,b),(-a,b-chamfer)]
    if name=='XT30':
        outline=[(-a,-b),(a-1.4,-b),(a,-b+1.4),(a,b-1.4),(a-1.4,b),(-a,b)]
    body=prism(name+' shell',outline,-depth,0,material)
    objs=[body]
    for row in range(rows):
        y=(row-(rows-1)/2)*pitch
        for pin in range(ways):
            x=(pin-(ways-1)/2)*pitch
            w=pitch*(.83 if name=='XT30' else .76)
            h=min(height/(rows+.25),w*1.32)
            cut(body,block('Terminal bore',x,y,w,h,-depth-.2,.2,material))
            if name!='XT30':
                cut(body,block('Inspection window',x,b,w*.72,height,-depth*.64,-depth*.45,material))
            objs.append(sleeve(x,y,min(w,h)*.42,-depth+.65,-1.0,'brass' if name=='XT30' else 'tin'))
    bevel(body,.11)
    if name.startswith('JST') or name in ('MicroFit','Power2'):
        # Elevated spring tongue with an open undercut, finger pad and locking tooth.
        latchWidth=min(width*.57,8)
        for label,y,w,h,z0,z1 in [('Latch root',b,latchWidth,.9,-depth+.55,-depth+1.6),
                ('Spring tongue',b+.52,latchWidth,.48,-depth+.8,-1.15),
                ('Locking tooth',b+.82,latchWidth*.86,.65,-2.5,-1.4)]:
            m=block(label,0,y,w,h,z0,z1,material);bevel(m,.12);objs.append(m)
        for side in (-1,1):
            m=block('Polarizing guide',side*(a-.12),-.3,.6,.7,-depth+.5,-1,material)
            bevel(m,.10);objs.append(m)
    if name in ('MicroFit','Power2'):
        if name=='MicroFit':
            for x,y in [(-pitch/2,pitch/2),(pitch/2,-pitch/2)]:
                objs.append(block('Key shoulder',x,y+.8,1.95,.4,-1.5,-.25,material))
        for z in (-depth+2,-depth+3):
            objs.append(block('Release grip',0,b+.84,width*.45,.28,z,z+.32,material))
    if name=='MicroFit':
        objs.append(sleeve(0,0,3.05,-depth-4,-depth+.1,'rubber'))
    if name=='XT30':
        for z in (-depth+.75,-depth+2.0):
            for side in (-1,1):
                objs.append(block('Grip rib',0,side*(b+.1),width-2,.32,z,z+.56,material))
    return objs

def pack(fmt,data):
    return base64.b64encode(struct.pack('<'+fmt*len(data),*data)).decode()

for spec in [('JST PH',4,2,9.8,4.5,6.85,'nylon'),('JST VH',2,3.96,8.9,5.8,8.1,'nylon'),
             ('JST XH',4,2.5,12.4,5.75,7,'nylon'),('Servo JR',3,2.54,7.6,3.6,14,'black'),
             ('XT30',2,5,10,5.2,8,'yellow'),('MicroFit',2,3,9.6,7.4,11.5,'black',2),
             ('Power2',2,5,11,8,17,'black')]:
    objs=mould(*spec)
    by_material={}
    collection=bpy.data.collections.new(spec[0])
    bpy.context.scene.collection.children.link(collection)
    for o in objs:
        o.users_collection[0].objects.unlink(o);collection.objects.link(o)
        mesh=o.data;mesh.calc_loop_triangles()
        key=mesh.materials[0].name
        vertices,indices=by_material.setdefault(key,([],[]))
        base=len(vertices)//3
        vertices.extend(round(c*1000) for v in mesh.vertices for c in v.co)
        indices.extend(base+i for tri in mesh.loop_triangles for i in tri.vertices)
    library[spec[0]]=[[mat,pack('h',v),pack('H',i)] for mat,(v,i) in by_material.items()]
    # Keep the editable fittings side by side in the native file.
    for o in objs:o.location.x+=18*(len(library)-1)
target=ROOT/'cad'/'terminal-meshes.js'
target.write_text('// Blender meshes from tools/build-cad-terminals.py. Coordinates in micrometres.\nexport default '+json.dumps(library,separators=(',',':'))+';\n')
if '--' in sys.argv:
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(sys.argv[sys.argv.index('--')+1]).resolve()))
