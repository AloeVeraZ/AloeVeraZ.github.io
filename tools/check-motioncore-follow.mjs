import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';
const cad=new URL('../cad/',import.meta.url);
registerHooks({resolve(s,c,next){return next(s==='three' ? new URL('vendor/three.module.min.js',cad).href : s,c);}});
const T=await import('three');
const {GLTFLoader}=await import('../cad/vendor/loaders/GLTFLoader.js');
const {MeshoptDecoder}=await import('../cad/vendor/meshopt_decoder.module.js');
const {readAssembly,bindMotorWiring,poseMotorWiring}=await import('../cad/inspection.js');
const {createSimulation}=await import('../cad/drivetrain.js');
const entries=JSON.parse(await readFile(new URL('../portfolio-data.json',import.meta.url))).cadViewer.models;
for (const id of ['mecanum','swechanum']) for (const quality of ['', 'software/']) {
    const data=await readFile(new URL(`models/${quality}${id}.glb`,cad));
    const gltf=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
    const {root,batches,followers}=readAssembly(gltf,entries.find(e=>e.id===id));
    const sim=createSimulation(id,batches,root.box,new T.Scene());
    const pieces=Array.from(batches.values()).flatMap(b=>b.pieces);
    const cables=followers.filter(f=>f.flex);
    assert.ok(cables.length,`${id}: no motor leads`);
    for (const f of followers) assert.ok(pieces.some(piece=>{
        for (let p=piece.part;p;p=p.parent) if (p===f.motor) return !!piece.joint;
        return false;
    }),`${id}: motor lead has no moving joint`);
    bindMotorWiring(followers,batches);
    for (const cable of cables) {
        const start=cable.geometry.parameters.path.getPoint(0).applyMatrix4(cable.piece.matrix);
        const plug=followers.filter(f=>f.motor===cable.motor && f.piece.connectorOwner===cable.motor);
        assert.ok(plug.length && plug.every(f=>f.piece.joint===cable.joint),id+' plug and cable must share the motor transform');
        assert.ok(plug.some(({geometry,piece})=>{
            geometry.computeBoundingBox();
            const rear=geometry.boundingBox.getCenter(new T.Vector3());
            rear.z=geometry.boundingBox.min.z;
            return rear.applyMatrix4(piece.matrix).distanceTo(start)<1e-6;
        }),id+' cable must meet the back face of the plug boot');
    }
    let moved=false;
    for (let t=0;t<=sim.duration;t+=.5) {
        sim.sample(t);
        poseMotorWiring(followers);
        for (const f of cables) {
            const pos=f.geometry.attributes.position;
            const radial=f.geometry.parameters.radialSegments+1;
            const previous=new T.Vector3(), center=new T.Vector3(), opposite=new T.Vector3();
            let length=0;
            for (let i=0;i<pos.count;i+=radial) {
                center.fromBufferAttribute(pos,i).lerp(opposite.fromBufferAttribute(pos,i+(radial-1)/2),.5);
                if (i) length+=center.distanceTo(previous);
                previous.copy(center);
            }
            const separation=f.centers[0].clone().applyMatrix4(f.joint.matrix).distanceTo(f.centers.at(-1));
            const expectedLength=Math.max(separation,f.geometry.parameters.path.getLength());
            assert.ok(Math.abs(length-expectedLength)<.0006,id+' lead failed to take up slack');
            for (const i of [0,pos.count-1]) {
                const rest=new T.Vector3().fromArray(f.original,3*i).applyMatrix4(f.piece.matrix);
                const expected=rest.clone();
                if (i===0) expected.applyMatrix4(f.joint.matrix);
                moved ||= expected.distanceTo(rest)>.001;
                const actual=new T.Vector3().fromBufferAttribute(pos,i).applyMatrix4(f.piece.matrix);
                assert.ok(actual.distanceTo(expected)<1e-6, id+' disconnected lead');
            }
        }
    }
    assert.ok(moved, id+' did not exercise motor travel');
    console.log(`${id} ${quality || 'assembly'}: ${cables.length} motor leads attached`);
}
