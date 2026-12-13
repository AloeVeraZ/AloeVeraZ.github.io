// Repack the drivetrain from the unscaled, Z-up OpenCascade tessellation of
// "full robot Diffty swerve.step". Keep the assembly hierarchy and local axes.
const {NodeIO, Logger} = require('@gltf-transform/core');
const {dedup, prune, weld, simplifyPrimitive} = require('@gltf-transform/functions');
const {EXTMeshoptCompression} = require('@gltf-transform/extensions');
const {MeshoptEncoder, MeshoptSimplifier} = require('meshoptimizer');
const path = require('node:path');
const assert = require('node:assert/strict');

async function trimRails(doc) {
    const T = await import('../cad/vendor/three.module.min.js');
    const meshes = doc.getRoot().listMeshes();
    const inner = meshes.find(m => m.getName() === 'Part 3 (1)').listPrimitives()[0].getAttribute('POSITION');
    const top = inner.getMax([])[2];
    const rails = meshes.filter(m => m.getName() === 'Part 2 (3)');
    assert.ok(rails.length);
    for (const mesh of rails) {
        const prim = mesh.listPrimitives()[0], pos = prim.getAttribute('POSITION');
        const [left, front, bottom] = pos.getMin([]), [right, back] = pos.getMax([]);
        assert.equal(bottom, inner.getMin([])[2]);
        // Cut at the height of the inner rail. Recover each bore directly from
        // the original front face, excluding all tower mounting holes above it.
        const outline = new T.Shape();
        outline.moveTo(left, bottom);
        outline.lineTo(right, bottom);
        outline.lineTo(right, top);
        outline.lineTo(left, top);
        outline.closePath();
        const points = new Map();
        for (let i = 0; i < pos.getCount(); i++) {
            const [x,y,z] = pos.getElement(i, []);
            if (y === front && x > left && x < right && z > bottom && z < top)
                points.set(x+','+z, new T.Vector2(x,z));
        }
        while (points.size) {
            const [key, point] = points.entries().next().value, loop = [point];
            points.delete(key);
            for (const a of loop) for (const [k,b] of points) {
                if (a.distanceTo(b) < .0011) { loop.push(b); points.delete(k); }
            }
            assert.equal(loop.length, 30);
            const centre = loop.reduce((c,p) => c.add(p), new T.Vector2()).divideScalar(loop.length);
            loop.sort((a,b) => Math.atan2(b.y-centre.y,b.x-centre.x)-Math.atan2(a.y-centre.y,a.x-centre.x));
            outline.holes.push(new T.Path(loop));
        }
        assert.equal(outline.holes.length, 16);
        const rail = new T.ExtrudeGeometry(outline, {depth: back-front, bevelEnabled:false})
            .rotateX(Math.PI/2).translate(0,back,0);
        prim.setIndices(null);
        for (const name of ['position','normal']) prim.setAttribute(name.toUpperCase(),
            doc.createAccessor().setType('VEC3').setBuffer(pos.getBuffer()).setArray(rail.attributes[name].array));
    }
}

async function build() {
    const src = process.argv[2], out = process.argv[3] || 'cad/models/2026-12-04/diffy-swerve';
    if (!src) throw Error('Usage: node tools/build-diffy.cjs <source.glb> [output directory]');
    await Promise.all([MeshoptEncoder.ready,MeshoptSimplifier.ready]);
    const io = new NodeIO().registerExtensions([EXTMeshoptCompression]).registerDependencies({'meshopt.encoder':MeshoptEncoder});
    const doc = await io.read(src), root = doc.getRoot(), top = root.listScenes()[0].listChildren()[0];
    doc.setLogger(new Logger(Logger.Verbosity.WARN));
    for (const c of top.listChildren()) if (!/^9384 diffy swerve/.test(c.getName())) top.removeChild(c);
    assert.equal(top.listChildren().length, 1);
    await doc.transform(prune(),dedup());
    await trimRails(doc);
    await doc.transform(weld(), prune(),dedup());
    // Lossless compression leaves fasteners, plate edges and all local axes
    // intact. Only simplify dense curved parts, bounding their surface error.
    doc.createExtension(EXTMeshoptCompression).setRequired(true)
        .setEncoderOptions({method:EXTMeshoptCompression.EncoderMethod.FILTER});
    for (const light of [false,true]) {
        for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
            if (/^Part [1-4]\b/.test(mesh.getName()) || prim.getIndices().getCount()/3 < (light ? 1000 : 2400)) continue;
            simplifyPrimitive(prim, {
                simplifier: MeshoptSimplifier, ratio: light ? .4 : .42,
                error: light ? .002 : .00055, lockBorder: false
            });
        }
        await doc.transform(prune(),dedup());
        const filename = light ? 'light.glb' : 'assembly.glb';
        await io.write(path.join(out,filename), doc);
        console.log(filename,root.listMeshes().flatMap(m=>m.listPrimitives()).reduce((s,p)=>s+p.getIndices().getCount()/3,0),'unique triangles');
    }
}
build().catch(err=>{ console.error(err); process.exitCode=1; });
