// Run with Node 24+ from any directory. Resolve the viewer's import map locally.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';
import {checkBearings} from './check-cad-bearings.mjs';
import {checkOdometry} from './check-cad-odometry.mjs';

const cad = new URL('../cad/',import.meta.url);
registerHooks({resolve(specifier,context,next) {
    return next(specifier==='three' ? new URL('vendor/three.module.min.js',cad).href : specifier,context);
}});
const T=await import('three');
const {GLTFLoader}=await import('../cad/vendor/loaders/GLTFLoader.js');
const {MeshoptDecoder}=await import('../cad/vendor/meshopt_decoder.module.js');
const {readAssembly}=await import('../cad/inspection.js');
const {createSimulation}=await import('../cad/drivetrain.js');
const {createImportedSimulation}=await import('../cad/holonomic.js');
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const json=async path=>JSON.parse(await readFile(new URL(path,cad)));
async function glb(path) {
    const data=await readFile(new URL(path,cad));
    return loader.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
}
const {cadViewer}=await json('../portfolio-data.json');
const driveKeys={swerve:'swervePower',swechanum:'swervePower',mecanum:'mecanumPower',
    omnibot:'omniPower','kiwi-v1':'kiwiV1Power','kiwi-v2':'kiwiPower','kiwi-pod':'kiwiPower'};

function checkPower({id,drive},simulation,batches) {
    // The pod on its own has an 8 s steering turn before its close-ups; the robots travel for 24 s.
    const travel=id==='kiwi-pod' ? 8 : 24, t=drive ? travel+1.05 : 1.26;
    assert.equal(simulation.sample(t),driveKeys[id],id);
    const visible=()=>[...batches.values()].flatMap(b=>b.pieces).filter(p=>
        !p.inspectionOnly && (simulation.shot.parts.has(p) || simulation.shot.parts.has(p.part)));
    const focus=visible();
    const wheel=focus.find(p=>p.spinModule && p.joint===(p.spinModule.wheel || p.spinModule.axle));
    assert.ok(wheel && Math.abs(wheel.spinModule.spin)>.01,id+' must turn the highlighted wheel');
    const driveInput=focus.find(p=>id==='omnibot' ? p.part.parent.name.startsWith('ZGA37RG') :
        /^(5000-0002-0001 body|REV-41-2714)/.test(p.part.name));
    assert.ok(driveInput,id+' must include its motor');
    if (id.startsWith('kiwi')) {
        const shaft=focus.find(p=>p.part.name.startsWith('5000-0002-0001 motor shaft'));
        const e=shaft.joint.matrix.elements, angle=Math.atan2(e[8],e[0]);
        const ratio=(id==='kiwi-v1' ? 10/24 : 14/20)*(18/52);
        assert.ok(Math.abs(wheel.spinModule.spin+angle*ratio)<1e-6,'Kiwi motor-to-wheel ratio');
    }
    if (wheel.spinModule.steer) {
        assert.equal(simulation.sample(drive ? travel+6.25 : 9.8),drive ? 'kiwiSteering' : 'swerveSteering');
        assert.ok(Math.abs(wheel.spinModule.angle)>.1 && Math.abs(wheel.spinModule.spin)<1e-6);
        assert.ok(!visible().includes(driveInput),'The drive motor is outside the steering path');
        assert.ok(visible().some(p=>/^(DDJ-STDLOW2|REV-41-2714)/.test(p.part.name)),'Steering motor missing');
    }
    simulation.reset();
    assert.ok(!simulation.shot.parts && !simulation.shot.detail,'Reset must clear the tour focus');
}

for (const quality of ['assembly','light']) {
    const models={};
    for (const entry of cadViewer.models.filter(e=>!e.imported || e.drive)) {
        const {id,imported}=entry,dir='models/2026-12-04/'+(id==='kiwi-pod' ? 'kiwi-v2' : id)+'/';
        const gltf=await glb(imported ? dir+quality+'.glb' : 'models/'+(quality==='light' ? 'software/' : '')+id+'.glb');
        const plate=id==='kiwi-v2' ? await glb('models/2026-12-04/kiwi-plate/assembly.glb') :
            id==='kiwi-v1' && quality==='light' ? await glb('models/2026-12-04/kiwi-v1-deck.glb') : null;
        const assembly=readAssembly(gltf,entry,plate), {root,parts,batches}=assembly, scene=new T.Scene();
        const simulation=imported ? createImportedSimulation(id,(await json(dir+'joints.json')).slice(0,id==='kiwi-pod' ? 1 : 3),batches,root.box,scene,parts) :
            createSimulation(id,batches,root.box,scene);
        checkPower(entry,simulation,batches);
        if (id.startsWith('kiwi')) models[id]={...assembly,gltf,scene,simulation};
    }
    checkBearings(models['kiwi-v1'],models['kiwi-v2']);
    checkOdometry(models['kiwi-v2']);
    console.log(quality+' CAD checks passed');
}
