// Run with Node 24+: samples every model's autoplay at 60 fps of wall time (as the viewer plays it,
// faster by `pace`) and fails on speeds, accelerations or steps that would jar the eye.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';
const cad=new URL('../cad/',import.meta.url);
registerHooks({resolve(s,c,next){return next(s==='three' ? new URL('vendor/three.module.min.js',cad).href : s,c);}});
const T=await import('three');
const {GLTFLoader}=await import('../cad/vendor/loaders/GLTFLoader.js');
const {MeshoptDecoder}=await import('../cad/vendor/meshopt_decoder.module.js');
const {readAssembly}=await import('../cad/inspection.js');
const {createSimulation}=await import('../cad/drivetrain.js');
const {createImportedSimulation}=await import('../cad/holonomic.js');
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const json=async p=>JSON.parse(await readFile(new URL(p,cad)));
const glb=async p=>{const d=await readFile(new URL(p,cad));return loader.parseAsync(d.buffer.slice(d.byteOffset,d.byteOffset+d.byteLength),'');};
const {cadViewer}=await json('../portfolio-data.json');
// Limits per second of wall time, in chassis spans (span = bounding-box diagonal); angles in radians.
const LIMIT={speed:.3,accel:1.0,yawRate:1.0,yawAccel:3.5,steerRate:3.2,wheelRate:27,wheelAccel:80,focusStep:.02};
// Rolling the whole chassis over (swechanum) and lifting the pod for service (swerve) are the two moves that raise it.
const ALLOW={swechanum:{speed:.45,accel:2.1},swerve:{accel:1.6}};
const dt=1/60, report=process.argv.includes('--report');

for (const entry of cadViewer.models.filter(e=>!e.imported || e.drive)) {
    const {id,imported}=entry, dir='models/2026-12-04/'+(id==='kiwi-pod' ? 'kiwi-v2' : id)+'/';
    const gltf=await glb(id==='swerve' ? 'models/2026-12-04/a301-swerve/assembly.glb' :
        imported ? dir+'light.glb' : 'models/software/'+id+'.glb');
    const plate=id==='kiwi-v2' ? await glb('models/2026-12-04/kiwi-plate/assembly.glb') :
        id==='kiwi-v1' ? await glb('models/2026-12-04/kiwi-v1-deck.glb') : null;
    const {root,parts,batches}=readAssembly(gltf,entry,plate), scene=new T.Scene();
    const sim=imported ? createImportedSimulation(id,(await json(dir+'joints.json')).slice(0,id==='kiwi-pod' ? 1 : 3),batches,root.box,scene,parts) :
        createSimulation(id,batches,root.box,scene);
    const span=root.box.getSize(new T.Vector3()).length(), origin=root.box.getCenter(new T.Vector3());
    // Match inspection.js, including the individual tours' playback rates.
    const pace=sim.pace ?? sim.duration/T.MathUtils.clamp(sim.duration,15,19.5), wall=sim.duration/pace;
    const grid=scene.children.find(o=>o.type==='GridHelper');
    const spinners=[...new Set([...batches.values()].flatMap(b=>b.pieces.map(p=>p.spinModule)).filter(Boolean))];
    const rows=[];
    for (let w=0;w<wall+dt-1e-9;w+=dt) {
        sim.sample(Math.min(sim.duration,w*pace));
        const at=origin.clone().applyMatrix4(sim.body), e=sim.body.elements;
        const focus=sim.shot.box.getCenter(new T.Vector3()), size=sim.shot.box.getSize(new T.Vector3());
        rows.push({at,yaw:Math.atan2(e[8],e[0]),focus,size:size.length(),detail:sim.shot.detail,
            grid:grid?grid.position.clone():new T.Vector3(),spin:spinners.map(m=>m.spin),angle:spinners.map(m=>m.angle||0)});
    }
    const col=f=>rows.map(f), pos=rows.map(r=>r.at);
    const unwrap=a=>a.map((v,i)=>i?v-2*Math.PI*Math.round((v-a[i-1])/(2*Math.PI)):v);
    const speed=pos.map((p,i)=>i?p.distanceTo(pos[i-1])/dt/span:0);
    const accel=speed.map((v,i)=>i?(v-speed[i-1])/dt:0);
    const yaw=unwrap(col(r=>r.yaw)), yawRate=yaw.map((v,i)=>i?(v-yaw[i-1])/dt:0);
    const yawAccel=yawRate.map((v,i)=>i?(v-yawRate[i-1])/dt:0);
    const wheelRate=rows.map((r,i)=>i?Math.max(0,...r.spin.map((s,k)=>Math.abs(s-rows[i-1].spin[k])/dt)):0);
    const steerRate=rows.map((r,i)=>i?Math.max(0,...r.angle.map((a,k)=>Math.abs(Math.atan2(Math.sin(a-rows[i-1].angle[k]),Math.cos(a-rows[i-1].angle[k])))/dt)):0);
    const wheelAccel=wheelRate.map((v,i)=>i?(v-wheelRate[i-1])/dt:0);
    // Camera target: the focused box centre, changing with `detail` blends; a step is a jump per frame.
    const focusStep=rows.map((r,i)=>i?(r.detail>.45&&rows[i-1].detail>.45?r.focus.distanceTo(rows[i-1].focus)/span:0):0);
    if (process.argv.includes('--series')) for (let i=0;i<rows.length;i+=+(process.env.STRIDE||6)) console.log((i*dt*pace).toFixed(2),(focusStep[i]*60).toFixed(2),speed[i].toFixed(3),accel[i].toFixed(2),yawRate[i].toFixed(2),wheelRate[i].toFixed(1),rows[i].detail.toFixed(2));
    const m={speed:Math.max(...speed),accel:Math.max(...accel.map(Math.abs)),steerRate:Math.max(...steerRate),
        yawRate:Math.max(...yawRate.map(Math.abs)),yawAccel:Math.max(...yawAccel.map(Math.abs)),
        wheelRate:Math.max(...wheelRate),wheelAccel:Math.max(...wheelAccel.map(Math.abs)),focusStep:Math.max(...focusStep)};
    if (report) console.log('  at sim s: speed',(speed.indexOf(m.speed)*dt*pace).toFixed(1),'accel',(accel.map(Math.abs).indexOf(m.accel)*dt*pace).toFixed(1),'wheel',(wheelRate.indexOf(m.wheelRate)*dt*pace).toFixed(1),'wheelAccel',(wheelAccel.map(Math.abs).indexOf(m.wheelAccel)*dt*pace).toFixed(1));
    console.log(id.padEnd(10),'wall',wall.toFixed(1)+'s pace',pace.toFixed(2),Object.entries(m).map(([k,v])=>k+' '+v.toFixed(3)).join('  '));
    if (!report) for (const k of Object.keys(LIMIT)) assert.ok(m[k]<=(ALLOW[id]?.[k] ?? LIMIT[k]),`${id}: ${k} ${m[k].toFixed(3)} exceeds ${ALLOW[id]?.[k] ?? LIMIT[k]}`);
    const end=rows.at(-1); assert.ok(end.at.distanceTo(origin)<1e-6*span+1e-9 && Math.abs(end.yaw)<1e-6,`${id}: run must end in its start pose`);
}
console.log('CAD smoothness checks passed');
