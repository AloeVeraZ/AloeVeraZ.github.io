// Exercise the same collision and explosion path used by the live viewer.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';
const cad=new URL('../cad/',import.meta.url);
registerHooks({resolve(s,c,next){return next(s==='three'?new URL('vendor/three.module.min.js',cad).href:s,c);}});
const T=await import('three');
const {assemblyMotion}=await import('../cad/assembly-motion.js');
const {placeColliders,repelCable}=await import('../cad/cable-contact.js');
const {readAssembly,bindMotorWiring,poseMotorWiring}=await import('../cad/inspection.js');
const {createSimulation}=await import('../cad/drivetrain.js');
const {createImportedSimulation}=await import('../cad/holonomic.js');
const {GLTFLoader}=await import('../cad/vendor/loaders/GLTFLoader.js');
const {MeshoptDecoder}=await import('../cad/vendor/meshopt_decoder.module.js');
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const load=async path=>{const b=await readFile(new URL(path,cad));return loader.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');};
const v=(...n)=>new T.Vector3(...n), mat=()=>new T.Matrix4();
const wall=new T.BoxGeometry(.03,.04,.001);wall.computeBoundingBox();
const collider={geometry:wall,piece:{box:wall.boundingBox,matrix:mat()},box:new T.Box3(),matrix:mat(),prior:mat(),inverse:mat()};
placeColliders([collider],(p,m)=>m.identity());
const line=[v(-.01,0,.01),v(0,0,-.003),v(.01,0,.01)];
repelCable(line,[line[0],v(0,0,.01),line[2]],.002,[collider]);
assert.ok(line[1].z>=.00249,'cable must stay on the incident side of the thin plate');
const entries=JSON.parse(await readFile(new URL('../portfolio-data.json',cad))).cadViewer.models.filter(e=>!e.imported || e.drive);
for(const quality of ['light','assembly']) for(const entry of entries) {
 const id=entry.id, dir='models/2026-12-04/'+(id==='kiwi-pod'?'kiwi-v2':id)+'/';
 const gltf=await load(id==='swerve'?'models/2026-12-04/a301-swerve/assembly.glb':
    entry.imported?dir+quality+'.glb':'models/'+(quality==='light'?'software/':'')+id+'.glb');
 const plate=id==='kiwi-v1' && quality==='light'?await load('models/2026-12-04/kiwi-v1-deck.glb'):id==='kiwi-v2'?await load('models/2026-12-04/kiwi-plate/assembly.glb'):null;
 const {root,parts,batches,followers}=readAssembly(gltf,entry,plate), scene=new T.Scene();
 const joints=entry.imported?JSON.parse(await readFile(new URL(dir+'joints.json',cad))):[];
 if(id==='kiwi-pod') joints.splice(1);
 const sim=entry.imported?createImportedSimulation(id,joints,batches,root.box,scene,parts):createSimulation(id,batches,root.box,scene);
 // Some wheels retain their original CAD finish, including OmniBot's white
 // rollers. Check for a visible rolling surface on the floor, attached to
 // the correct moving joint, instead of inferring contact from a paint color.
 const contact = {swerve: /^COMPOUND$/, omnibot: /^Roller$/, 'kiwi-pod': /^Tread/}[id];
 const touches = [...batches.values()].filter(b=>b.material.visible && b.material.opacity>0)
    .flatMap(b=>b.pieces.filter(p=>p.spinModule && !p.hidden && p.box.min.y <= root.box.min.y+.003 &&
        (contact ? contact.test(p.part.name) : b.material.color.getHex()===0x303841)));
 assert.ok(touches.length,id+' needs visible tread at floor level');
 const encoderEnds=[];
 if(id.startsWith('kiwi-') || id==='omnibot') {
    const pieces=[...batches.values()].flatMap(b=>b.pieces);
    const ports=pieces.filter(p=>/DDJ-STDLOW2-B-CNC|2000-0025-0003/.test(p.connectorOwner?.name));
    assert.equal(ports.length,id==='omnibot'||id==='kiwi-pod'?1:3,id+' servo outlets');
    for(const port of ports) {
      const starts=[...batches.values()].filter(b=>b.pieces.some(p=>p.cableRadius &&
        port.box.containsPoint(b.geometry.parameters.path.getPoint(0).applyMatrix4(p.matrix))));
      assert.equal(starts.length,id==='omnibot'?3:4,id+' servo conductors must emerge from the case outlet');
    }
 }
 if(id.startsWith('kiwi-')) {
    const pieces=[...batches.values()].flatMap(b=>b.pieces);
    const cables=[...batches.values()].filter(b=>b.pieces.some(p=>p.cableRadius));
    const caps=parts.filter(p=>p.name.startsWith('5000-0002-0001 encoder cap ('));
    assert.equal(caps.length,id==='kiwi-pod'?1:3);
    for(const cap of caps) {
        const plug=pieces.filter(p=>p.connectorOwner===cap);
        const pins=cables.filter(b=>b.pieces.some(p=>p.cableRadius && plug.some(s=>
            s.box.containsPoint(b.geometry.parameters.path.getPoint(0).applyMatrix4(p.matrix)))));
        assert.equal(pins.length,4,id+' must seat four encoder wires in each motor plug');
        const mouth=v();
        for(const b of pins) mouth.add(b.geometry.parameters.path.getPoint(0).applyMatrix4(b.pieces[0].matrix));
        mouth.divideScalar(4);
        assert.ok(mouth.y>=cap.box.min.y+.003,'encoder wire entries must sit at least 3 mm inside the rear cap lip');
        const power=cables.filter(b=>{
            const p=b.pieces[0], start=b.geometry.parameters.path.getPoint(0).applyMatrix4(p.matrix);
            return p.cableRadius>=.00085 && start.distanceTo(mouth)<.0145 &&
                b.geometry.parameters.path.getTangent(0).transformDirection(p.matrix).y<-.9;
        });
        assert.deepEqual(power.map(b=>b.material.color.getHex()).sort(),[0xb3261e,0x333438].sort(),
            id+' needs both power wires in the rear cutout beside the encoder');
        for(const b of pins) {
            const cable=b.pieces[0], start=b.geometry.parameters.path.getPoint(0).applyMatrix4(cable.matrix);
            encoderEnds.push({cable,geometry:b.geometry,start,housing:plug.find(p=>p.box.containsPoint(start))});
        }
    }
    assert.equal(parts.some(p=>p.name==='REV-31-1595'),id==='kiwi-v2',id+' controller presence');
 }
 bindMotorWiring(followers,batches);
 const motion=assemblyMotion(id,batches,followers,root.box);
 function checkCableLengths() {
   for(const {geometry,pieces} of batches.values()) {
     if(!pieces.some(p=>p.cableRadius)) continue;
     const {radialSegments:r,tubularSegments:n,path}=geometry.parameters;
     const position=geometry.attributes.position,center=v(),previous=v();
     let length=0;
     for(let i=0;i<=n;i++) {
       const ring=i*(r+1);
       center.fromBufferAttribute(position,ring).lerp(v().fromBufferAttribute(position,ring+r/2),.5);
       if(i) length+=center.distanceTo(previous);
       previous.copy(center);
     }
     assert.ok(length<=path.getLength()*1.01+.0005,id+' stretched a cable beyond its available length');
   }
 }
 for(const fraction of [0,.5,1,0]) {
   sim.manual(fraction);poseMotorWiring(followers);motion.update(fraction);
   for(const {cable,geometry,start,housing} of encoderEnds) {
      const position=geometry.attributes.position;
      const actual=v().fromBufferAttribute(position,0).lerp(v().fromBufferAttribute(position,geometry.parameters.radialSegments/2),.5)
          .applyMatrix4(cable.matrix).applyMatrix4(motion.transform(cable,mat()));
      assert.ok(actual.distanceTo(start.clone().applyMatrix4(motion.transform(housing,mat())))<.00001,id+' encoder pulled out');
   }
   if(fraction) checkCableLengths();
   const transforms=new Map();
   for(const batch of batches.values()) for(const p of batch.pieces) {
     const matrix=motion.transform(p,mat());assert.ok(matrix.elements.every(Number.isFinite));
     if(fraction && p.assembly && !p.wiring) {
       if(id==='mecanum' || id==='swechanum') {
         let carrier=p.joint;
         while(carrier && !carrier.extraction) carrier=carrier.parent;
         const expected=carrier ? carrier.extraction.clone().multiplyScalar(fraction) : v();
         assert.ok(v().setFromMatrixPosition(matrix).distanceTo(expected)<1e-8,id+' chassis stays seated and carriers extract along their axes');
       }
       if(transforms.has(p.assembly)) assert.ok(matrix.equals(transforms.get(p.assembly)));
       transforms.set(p.assembly,matrix);
     }
   }
   if(fraction) {
     const parked=new Set();
     for(const {pieces} of batches.values()) for(const p of pieces) {
       if(p.wiring && p.connectorOwner) assert.ok(motion.transform(p,mat()).equals(mat()),id+' seated plug moved');
       if(!p.wiring && p.assembly && motion.transform(p,mat()).equals(mat())) parked.add(p.assembly);
     }
     assert.ok(parked.size>0 && [...transforms.values()].some(m=>!m.equals(mat())),id+' must separate mechanical assemblies around the harness');
   }
   if(fraction) assert.ok(transforms.size>1,id+' needs distinct exploded assemblies');
 }
 for(const t of [1.5,5.7,sim.duration*.7]) {
    sim.sample(t);poseMotorWiring(followers);motion.update(sim.explosion);
    checkCableLengths();
    for(const {geometry,pieces} of batches.values()) if(pieces.some(p=>p.worldCable))
        assert.ok(geometry.attributes.position.array.every(Number.isFinite),id+' has invalid cable coordinates');
 }
 console.log(id+' '+quality+' passed motion and explosion checks');
}
