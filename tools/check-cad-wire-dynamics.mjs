// Run with Node 24+: plays the first seconds of each driving robot's simulation through the viewer's
// wire motion and checks that the wires never swing on their own: they hold their settled shape and
// go only where what they're fixed to takes them (the swing cost too much on every frame).
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';
const cad=new URL('../cad/',import.meta.url);
registerHooks({resolve(s,c,next){return next(s==='three' ? new URL('vendor/three.module.min.js',cad).href : s,c);}});
const T=await import('three');
const {GLTFLoader}=await import('../cad/vendor/loaders/GLTFLoader.js');
const {MeshoptDecoder}=await import('../cad/vendor/meshopt_decoder.module.js');
const {readAssembly,bindMotorWiring,poseMotorWiring}=await import('../cad/inspection.js');
const {assemblyMotion}=await import('../cad/assembly-motion.js');
const {createImportedSimulation}=await import('../cad/holonomic.js');
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const json=async p=>JSON.parse(await readFile(new URL(p,cad)));
const glb=async p=>{const d=await readFile(new URL(p,cad));return loader.parseAsync(d.buffer.slice(d.byteOffset,d.byteOffset+d.byteLength),'');};
// With no ID set, run each wired robot that drives on its own in a child process (one model per process keeps memory down).
if (!process.env.ID) {
    const {execFileSync}=await import('node:child_process'), {fileURLToPath}=await import('node:url');
    for (const m of ['omnibot','kiwi-v1','kiwi-v2']) execFileSync(process.execPath,[fileURLToPath(import.meta.url)],{env:{...process.env,ID:m},stdio:'inherit'});
    process.exit(0);
}
const id=process.env.ID, dir='models/2026-12-04/'+id+'/';
const entry=(await json('../portfolio-data.json')).cadViewer.models.find(e=>e.id===id);
const SETTLE=1.5; // seconds the chassis is held still after its hardest jolt

async function load() {
    const {root,parts,batches,followers}=readAssembly(await glb(dir+'light.glb'),entry,null), scene=new T.Scene();
    const sim=createImportedSimulation(id,await json(dir+'joints.json'),batches,root.box,scene,parts);
    bindMotorWiring(followers,batches);
    const motion=assemblyMotion(id,batches,followers,root.box);
    // as the viewer plays it: faster than wall time by `pace`
    const pace=sim.duration/T.MathUtils.clamp(sim.duration,15,19.5);
    return {sim,batches,followers,motion,pace,spans:motion.wires.cables.flatMap(c=>c.spans.map(s=>({c,s})))};
}
// The largest distance any wire node is drawn from its static pose (metres).
const swing=({motion})=>Math.max(0,...motion.wires.cables.filter(c=>c.swung && c.stat).map(c=>Math.max(...c.points.map((p,i)=>p.distanceTo(c.stat[i])))));
function play(m,fps,until,{hold=false}={}) {
    const {sim,followers,motion,pace,spans}=m, dt=1/fps;
    let peak=0, peakAt=0, t=0;
    const frame=(time,sample)=>{
        sim.sample(sample); poseMotorWiring(followers);
        motion.update(0,{body:sim.body,time});
        for (const {s} of spans) assert.ok(s.shown.length()<=s.cap*(1+1e-6),'a span left its clamp');
        const d=swing(m);
        if (d>peak) {peak=d; peakAt=time;}
        return d;
    };
    for (;t<until;t+=dt) frame(t,Math.min(t*pace,sim.duration));
    let atRest=null;
    if (hold) for (const end=t+SETTLE;t<end;t+=dt) atRest=frame(t,Math.min(until*pace,sim.duration));
    return {peak,peakAt,atRest};
}
const m=await load();
assert.ok(m.spans.length>20,id+' needs free wire spans');
const run=play(m,30,12);
assert.ok(run.peak<1e-6,'a wire swung '+(run.peak*1000).toFixed(2)+' mm while the chassis drove');
assert.ok(m.motion.wires.cables.every(c=>!c.swung),'no wire may swing');
console.log(id+' wires hold still through 12 s of driving');
