// node tools/build-cad-lod.mjs /path/to/gltfpack/cli.js (gltfpack 1.3).
// Start from the published assets so component grouping and joints stay intact.
import { readFile, writeFile, mkdtemp, mkdir, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { MeshoptDecoder } from '../cad/vendor/meshopt_decoder.module.js';
import { Box3, Matrix4, Quaternion, Vector3 } from '../cad/vendor/three.core.min.js';

// Keep the engineering envelope from the full mesh when drawing a lower LOD.
function sourceEnvelope(doc, binary) {
    const bounds = new Box3(), v = new Vector3();
    function visit(i,parent) {
        const node=doc.nodes[i], transform=new Matrix4();
        if (node.matrix) transform.fromArray(node.matrix);
        else transform.compose(new Vector3(...(node.translation || [0,0,0])),
            new Quaternion(...(node.rotation || [0,0,0,1])),new Vector3(...(node.scale || [1,1,1])));
        transform.premultiply(parent);
        for (const p of doc.meshes[node.mesh]?.primitives || []) {
            const a=doc.accessors[p.attributes.POSITION], view=doc.bufferViews[a.bufferView];
            if (a.componentType!==5123 || a.normalized) throw new Error('Expected quantized A301 positions');
            const data=new Uint16Array(binary.buffer,binary.byteOffset+view.byteOffset+(a.byteOffset||0),a.count*(view.byteStride||6)/2);
            for (let j=0; j<data.length; j+=(view.byteStride||6)/2)
                bounds.expandByPoint(v.fromArray(data,j).applyMatrix4(transform));
        }
        for (const child of node.children || []) visit(child,transform);
    }
    for (const i of doc.scenes[doc.scene || 0].nodes) visit(i,new Matrix4().makeRotationX(-Math.PI/2));
    return bounds.getSize(v).multiplyScalar(1000).toArray().map(Math.round);
}

const models = fileURLToPath(new URL('../cad/models/', import.meta.url));
const pack = process.argv[2];
if (!pack) throw new Error('Pass the path to the gltfpack CLI script.');
await MeshoptDecoder.ready;
const scratch = await mkdtemp(join(tmpdir(),'a301-lod-'));
try {
    await mkdir(join(models,'software'),{recursive:true});
    for (const name of ['swerve','mecanum','swechanum']) {
        const glb = await readFile(join(models,name+'.glb'));
        const jsonEnd = 20+glb.readUInt32LE(12);
        const doc = JSON.parse(glb.toString('utf8',20,jsonEnd));
        const source = glb.subarray(jsonEnd+8);
        const blocks = [];
        let offset = 0;
        for (const view of doc.bufferViews) {
            const coding = view.extensions?.EXT_meshopt_compression;
            let data;
            if (coding) {
                data = Buffer.alloc(coding.count*coding.byteStride);
                const start = coding.byteOffset || 0;
                MeshoptDecoder.decodeGltfBuffer(data,coding.count,coding.byteStride,
                    source.subarray(start,start+coding.byteLength),coding.mode,coding.filter);
                delete view.extensions.EXT_meshopt_compression;
                if (!Object.keys(view.extensions).length) delete view.extensions;
            } else {
                const start = view.byteOffset || 0;
                data = source.subarray(start,start+view.byteLength);
            }
            view.buffer=0; view.byteOffset=offset;
            const padding=Buffer.alloc((4-data.length%4)%4);
            blocks.push(data,padding);
            offset+=data.length+padding.length;
        }
        doc.buffers=[{byteLength:offset,uri:'geometry.bin'}];
        for (const field of ['extensionsUsed','extensionsRequired'])
            doc[field]=doc[field].filter(x=>x!=='EXT_meshopt_compression');
        const binary=Buffer.concat(blocks);
        const assembly=doc.nodes[doc.scenes[doc.scene||0].nodes[0]];
        assembly.extras={...assembly.extras,assemblyEnvelopeMm:sourceEnvelope(doc,binary)};
        await writeFile(join(scratch,'geometry.bin'),binary);
        const input=join(scratch,'assembly.gltf');
        await writeFile(input,JSON.stringify(doc));
        const ratio = {swerve:'0.16',mecanum:'0.045',swechanum:'0.023'}[name];
        execFileSync(process.execPath,[pack,'-i',input,'-o',join(models,'software',name+'.glb'),
            '-kn','-ke','-cc','-ce','ext','-vpf','-vp','16','-si',ratio,'-se','0.025','-sp'],{stdio:'inherit'});
    }
} finally {
    for (const name of ['assembly.gltf','geometry.bin']) await rm(join(scratch,name),{force:true});
    await rmdir(scratch);
}
