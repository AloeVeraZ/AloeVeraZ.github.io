// Run with Node 24+ from any directory. Resolve the viewer's import map locally.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';
import {checkBearings,checkSteeringBearings} from './check-cad-bearings.mjs';
import {checkOdometry} from './check-cad-odometry.mjs';

const cad = new URL('../cad/',import.meta.url);
registerHooks({resolve(specifier,context,next) {
    return next(specifier==='three' ? new URL('vendor/three.module.min.js',cad).href : specifier,context);
}});
const T=await import('three');
const {GLTFLoader}=await import('../cad/vendor/loaders/GLTFLoader.js');
const {MeshoptDecoder}=await import('../cad/vendor/meshopt_decoder.module.js');
const {realistic}=await import('../cad/finish.js');
const {readAssembly}=await import('../cad/inspection.js');
const {createSimulation}=await import('../cad/drivetrain.js');
const {createImportedSimulation}=await import('../cad/holonomic.js');
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const json=async path=>JSON.parse(await readFile(new URL(path,cad)));
async function glb(path) {
    const data=await readFile(new URL(path,cad));
    return loader.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
}
const {a301Parts,detailA301}=await import('../cad/a301.js');
const a301=a301Parts((await glb('models/a301-detail.glb')).scene);
const {cadViewer}=await json('../portfolio-data.json');
const driveKeys={swerve:'swervePower',swechanum:'swervePower',mecanum:'mecanumPower',
    omnibot:'omniPower','kiwi-v1':'kiwiV1Power','kiwi-v2':'kiwiPower','kiwi-pod':'kiwiPower','gobilda-swerve':'diffDrive'};

function checkPower({id},simulation,batches) {
    // Test poses within the actual cues, including the earlier steering close-up
    // on the Kiwi chassis. Previous cues may have left the wheel at any angle.
    const sample=(key,u)=>{
        const beat=simulation.beats?.find(b=>b.key===key);
        const t=beat ? beat.start+u*beat.duration : T.MathUtils.lerp(simulation.cueStart[key],simulation.cueEnd[key],u);
        assert.equal(simulation.sample(t),key,id+' '+key);
    };
    const pieces=[...batches.values()].flatMap(b=>b.pieces);
    const visible=()=>pieces.filter(p=>!p.inspectionOnly && (simulation.shot.parts.has(p) || simulation.shot.parts.has(p.part)));
    const near=(a,b,label)=>assert.ok(Math.abs(a-b)<1e-6,id+' '+label);
    if (simulation.beats) {
        assert.deepEqual(simulation.beats.map(b=>b.key),cadViewer.debriefs.filter(d=>d.model===id).map(d=>d.phase));
        for (const beat of simulation.beats) {
            sample(beat.key,.5);
            assert.ok(!simulation.shot.box.isEmpty() && Number.isFinite(simulation.shot.direction.length()));
        }
    }
    if (id==='swerve' || id==='swechanum') {
        const pods=simulation.modules.filter(m=>m.kind==='swerve');
        assert.equal(pods.length,id==='swerve' ? 1 : 4);
        const material=new Map();
        for (const b of batches.values()) for (const p of b.pieces) material.set(p,b.material.name);
        for (const pod of pods) {
            const own=pieces.filter(p=>p.swervePod===pod.part);
            const gear=own.filter(p=>p.buttonHead==='gear'), motor=own.filter(p=>p.buttonHead==='motor');
            assert.equal(gear.length,4);
            assert.equal(motor.length,2);
            assert.ok(gear.every(p=>p.joint===pod.spur) && motor.every(p=>p.joint===pod.mount));
            // The spur rotates only about Y. Separation along Y guarantees clearance at every angle.
            const up=Math.sign(pod.steer.origin.y-pod.shaft.y);
            const reach=(row,d)=>Math.max(...row.map(p=>d>0 ? p.box.max.y : -p.box.min.y));
            near(-reach(motor,-up)-reach(gear,up),.0024,'button head gap');
            for (const finish of ['Sky TPU','Hub resin']) {
                const match=own.filter(p=>material.get(p)===finish);
                assert.equal(match.length,1,finish);
                assert.equal(match[0].joint,pod.wheel);
            }
        }
    }
    if (id==='swerve') {
        sample('machined',.6);
        assert.ok(!simulation.shot.parts && pieces.filter(p=>p.cncPlate).length>=2,'Both CNC plates in context');
    }
    if (id==='swechanum') {
        const {shot,body,modules}=simulation;
        const pods=modules.filter(m=>m.steer), base=modules.filter(m=>m.hinge);
        sample('forward',.4);
        const lower=pieces.filter(p=>!shot.hidden.has(p.part));
        assert.ok(lower.length>0 && lower.every(p=>{
            for (let part=p.part;part;part=part.parent) if (/^Mech?anum$/i.test(part.name)) return true;
            return false;
        }),'Only the mecanum chassis belongs in the plywood prototype');
        assert.ok([...batches.values()].some(b=>b.plywood && lower.includes(b.pieces[0])));
        sample('mecanumMotors',.5);
        const motors=visible().filter(p=>p.part.name.startsWith('REV-41-2714'));
        assert.equal(new Set(motors.map(p=>p.pivotModule)).size,4,'Show one installed motor per corner');
        assert.ok(motors.every(p=>base.includes(p.pivotModule) && !shot.hidden.has(p.part)));
        sample('podTest',.25);
        assert.ok(!shot.parts && !shot.hidden && pods.length===4);
        const {spin,angle}=pods[0];
        sample('podTest',.6);
        for (const pod of pods) {
            assert.ok(pod.angle>angle+.1 && Math.abs(pod.spin-spin)>.1);
            near(pod.steer.angle,pods[0].angle,'synchronized steering');
            near(pod.wheel.angle,pods[0].spin,'synchronized wheel spin');
        }
        near(body.elements[5],1,'test the pods above the chassis');
        sample('orient',.99);
        near(body.elements[5],-1,'flip onto the pods before driving');
        sample('drive',.45);
        assert.ok(pods.every(m=>m.spin>0 && Math.abs(m.angle-Math.PI/2)<1e-6));
        sample('forward',.4);
        simulation.manual(0);
        assert.ok(!shot.hidden && !shot.phase,'manual inspection restores the complete assembly');
    }
    if (id==='gobilda-swerve') {
        sample('diffIntro',.5);
        assert.equal(visible().filter(p=>/^5000-0001-0001 motor shield/.test(p.part.name)).length,2);
        assert.ok(visible().some(p=>/^Involute Bevel 2/.test(p.part.name)));
        sample('diffDesign',.5);
        assert.ok(!simulation.shot.parts,'Restore the full module for the design section');
    }
    const key=driveKeys[id];
    sample(key,.36);
    const focus=visible();
    const wheel=focus.find(p=>p.spinModule && (p.joint===p.spinModule.wheel || p.joint===p.spinModule.axle));
    assert.ok(wheel,id+' must highlight the wheel');
    const m=wheel.spinModule, start=m.spin, heading=m.angle;
    sample(key,.44);
    assert.ok(Math.abs(m.spin-start)>.01,id+' must turn the highlighted wheel');
    near(m.angle,heading,'steering held during drive');
    const differential=id==='gobilda-swerve';
    const driveInput=focus.find(p=>id==='omnibot' ? p.part.parent.name.startsWith('ZGA37RG') :
        differential ? /^Motor Bevel 1/.test(p.part.parent.name) : /^(5000-0002-0001 body|REV-41-2714)/.test(p.part.name));
    assert.ok(driveInput,id+' must include its motor or input bevel');
    if (id.startsWith('kiwi')) {
        const pods=simulation.stations.length;
        const materialOf=new Map();
        for (const batch of batches.values()) for (const p of batch.pieces) materialOf.set(p,batch.material);
        const prints=pieces.filter(p=>materialOf.get(p).userData.kiwiFilament);
        const caps=prints.filter(p=>/Low Profile Encoder Cap/.test(p.part.name));
        assert.equal(caps.length,pods,id+' motor end caps');
        assert.ok(caps.every(p=>materialOf.get(p).color.getHex()===0x191919),id+' black motor end caps');
        for (const [name,count] of [[/^Wheel Holder/,2],[/^Core /,1],[/^Pod Rotation Pulley/,1],[/^Wheel$/,1],[/^Tread/,1]]) {
            assert.equal(prints.filter(p=>name.test(p.part.name)).length,pods*count,id+' printed '+name);
        }
        assert.ok(!pieces.some(p=>p.part.name==='Wheel (2)'),id+' must have only the revised wheel hub');
        const gears=pieces.filter(p=>/KPL32-32-10|^2303-4008-0024$/.test(p.part.name));
        const study=gears.filter(p=>p.tourOnly);
        assert.equal(study.length,id==='kiwi-v1' ? 0 : pods*2);
        for (const gear of study) {
            const source=gears.find(p=>p.inspectionOnly && p.part===gear.part);
            assert.ok(source && materialOf.get(gear)===materialOf.get(source),'Keep the machined aluminum material');
            assert.equal(materialOf.get(gear).userData.finish,'gear');
            assert.ok(Math.abs(gear.box.max.y-source.box.max.y)<.00005,'Retain the CAD gear hub height');
        }
        const shaft=focus.find(p=>p.part.name.startsWith('5000-0002-0001 motor shaft'));
        const e=shaft.joint.matrix.elements, angle=Math.atan2(e[8],e[0]);
        const ratio=(id==='kiwi-v1' ? 10/24 : 14/20)*(18/52);
        near(T.MathUtils.euclideanModulo(angle-m.angle+m.spin/ratio+Math.PI,2*Math.PI),Math.PI,'Kiwi motor-to-wheel ratio');
    }
    if (m.bevel) {
        near(m.input.angle+m.angle,3.1*m.spin*m.driveSign,'3.1:1 bevel reduction');
        near(m.spur.angle,-m.input.angle,'opposite spur directions');
    }
    if (m.steer) {
        const steer=differential ? 'diffSteer' : id.startsWith('kiwi') ? 'kiwiSteering' : 'swerveSteering';
        sample(steer,.26);
        const held=m.spin, before=m.angle;
        sample(steer,.48);
        assert.ok(Math.abs(m.angle-before)>.1,id+' must steer the pod');
        near(m.spin,held,'wheel held during steering');
        if (differential) {
            sample('diffBoth',.35);
            const bottom=m.angle-m.ringRatio*m.spin;
            sample('diffBoth',.75);
            near(m.angle-m.ringRatio*m.spin,bottom,'lower ring held in combined mode');
        } else {
            assert.ok(!visible().includes(driveInput),'The drive motor is outside the steering path');
            assert.ok(visible().some(p=>/^(DDJ-STDLOW2|REV-41-2714)/.test(p.part.name)),'Steering motor missing');
        }
    }
    if (id==='kiwi-pod') {
        // Motor and belt run through the skip while the output kicks back.
        sample('kiwiBelt',.39);
        const held=m.spin, slip=m.slip, kick=m.kick;
        sample('kiwiBelt',.42);
        assert.ok(m.spin<held && m.kick*kick<0,'The output must recoil and shake');
        assert.ok((m.spin-held)/m.tourDriveRatio+m.slip-slip<0,'The input must keep turning');
        sample('kiwiBearing',.40);
        const heading=m.angle;
        sample('kiwiBearing',.75);
        assert.ok(!simulation.shot.parts && m.angle>heading,'Show the assembled pod steering');
        sample('kiwiBelt',.39);
        near(m.slip,slip,'Rewinding must recover the same tooth');
        near(m.kick,kick,'Rewinding must recover the same kick');
    }
    simulation.reset();
    assert.ok(!simulation.shot.parts && !simulation.shot.detail,'Reset must clear the tour focus');
}

for (const quality of ['assembly','light']) {
    const models={};
    for (const entry of cadViewer.models.filter(e=>!e.imported || e.drive || e.id==='gobilda-swerve')) {
        const {id,imported}=entry,dir='models/2026-12-04/'+({'kiwi-pod':'kiwi-v2',swerve:'a301-swerve'}[id] || id)+'/';
        // Both the room and inspection viewer use the intact pod in software mode.
        // The old light export splits a single tire into several disconnected shells.
        const gltf=await glb(id==='swerve' ? dir+'assembly.glb' :
            imported ? dir+quality+'.glb' : 'models/'+(quality==='light' ? 'software/' : '')+id+'.glb');
        const plate=id==='kiwi-v2' ? await glb('models/2026-12-04/kiwi-plate/assembly.glb') :
            id==='kiwi-v1' && quality==='light' ? await glb('models/2026-12-04/kiwi-v1-deck.glb') : null;
        if (id.startsWith('kiwi-') || id==='omnibot') realistic(gltf.scene,{software:quality==='light'});
        const assembly=readAssembly(gltf,entry,plate), {root,parts,batches}=assembly, scene=new T.Scene();
        if (id==='swerve' || id==='swechanum') await detailA301(batches,id,a301);
        const simulation=imported ? createImportedSimulation(id,entry.drive ? (await json(dir+'joints.json')).slice(0,id==='kiwi-pod' ? 1 : 3) : [],batches,root.box,scene,parts) :
            createSimulation(id,batches,root.box,scene);
        if (id==='omnibot') {
            assert.deepEqual(simulation.stations.map(m=>m.rollers.length),[14,14,14]);
            const rollers=new Set(simulation.stations.flatMap(m=>m.rollers));
            const tpu=[...batches.values()].filter(b=>b.material.userData.finish==='tpu' && b.material.userData.layerHeight);
            assert.deepEqual(new Set(tpu.flatMap(b=>b.pieces.map(p=>p.joint))),rollers,'Each printed TPU roller spins on its own axle');
        }
        checkPower(entry,simulation,batches);
        checkSteeringBearings(id,batches,simulation);
        if (id.startsWith('kiwi')) models[id]={...assembly,gltf,scene,simulation};
    }
    checkBearings(models['kiwi-v1'],models['kiwi-v2']);
    checkOdometry(models['kiwi-v2']);
    console.log(quality+' CAD checks passed');
}
