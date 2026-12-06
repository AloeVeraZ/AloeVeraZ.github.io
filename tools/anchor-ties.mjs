// Run with Node 24+: node tools/anchor-ties.mjs [model ...]
// Works out where every zip tie on the wired robots is fastened and writes cad/wiring/tie-anchors.js.
// A tie is pulled round the nearest fixed part beside its run as well (within REACH
// of its band); failing that it slides up to SLIDE along its run to the nearest place that has one;
// failing that it is taken off. Parts that move or come off (wheels, pods, servos, the battery,
// the Pi's ports) are not fastened to, except a motor lead's ties to its own motor.
import {readFile,writeFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';
const cad=new URL('../cad/',import.meta.url);
registerHooks({resolve(s,c,next){return next(s==='three' ? new URL('vendor/three.module.min.js',cad).href : s,c);}});
const T=await import('three');
const {GLTFLoader}=await import('../cad/vendor/loaders/GLTFLoader.js');
const {MeshoptDecoder}=await import('../cad/vendor/meshopt_decoder.module.js');
const {readAssembly}=await import('../cad/inspection.js');
const {tieKey}=await import('../cad/wiring/index.js');
const anchors=(await import('../cad/wiring/tie-anchors.js')).default;
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const json=async p=>JSON.parse(await readFile(new URL(p,cad)));
const glb=async p=>{const d=await readFile(new URL(p,cad));return loader.parseAsync(d.buffer.slice(d.byteOffset,d.byteOffset+d.byteLength),'');};
const REACH=6, SLIDE=30, CLEAR=15, PAD=12, FLAT=.4, SHY=.3, SPACE=30, ADDED_REACH=10; // mm
const MOVES=/wheel|roller|DDJ|axon|M18|Milwaukee|battery|gear|pulley|belt|bearing|hex_socket|screw|bolt|nut|odometry|encoder|Module|Moduel|A301|5000-0002|RPi|Raspberry|520[234]|motor|servo|tire|hub_|pod/i;
const MOTOR=/520[234]|motor/i;
const chain=o=>{ const a=[]; for (;o;o=o.parent) if (o.userData.label || o.name) a.push(o.userData.label || o.name); return a.join(' < '); };
const {cadViewer}=await json('../portfolio-data.json');
const ids=process.argv.slice(2).length ? process.argv.slice(2) : ['kiwi-v1','kiwi-v2','omnibot','mecanum','swechanum','swerve'];
const rc=new T.Raycaster(), v=()=>new T.Vector3();
for (const id of ids) {
    const entry=cadViewer.models.find(e=>e.id===id), dir='models/2026-12-04/'+id+'/';
    const gltf=await glb(entry.imported ? dir+'assembly.glb' : 'models/'+id+'.glb');
    const plate=id==='kiwi-v2' ? await glb('models/2026-12-04/kiwi-plate/assembly.glb') : null;
    readAssembly(gltf,entry,plate,{rawTies:true});
    gltf.scene.updateMatrixWorld(true); plate?.scene.updateMatrixWorld(true);
    const ties=[], wires=[], model=[];
    for (const root of [gltf.scene,plate?.scene].filter(Boolean)) root.traverse(n=>{
        if (n.userData.tie && (!n.userData.tie.up || n.userData.tie.gap===0)) ties.push(n); // plain ties and free bundle straps; a robot's own fastened straps stay
        if (!n.isMesh) return;
        if (n.userData.wire) { wires.push(n); return; }
        const name=chain(n);
        if (/Wiring/.test(name)) return;
        n.material=n.material.clone(); n.material.side=T.DoubleSide;
        model.push({mesh:n,name,box:new T.Box3().setFromObject(n)});
    });
    // The nearest allowed surface round a point, across the run (up to REACH past the band).
    function surface(c,d,R,motorLead,{reach:extend=REACH,seat:need=6}={}) {
        const reach=(R+extend)/1000, near=model.filter(m=>m.box.distanceToPoint(c)<reach && (!MOVES.test(m.name) || (motorLead && MOTOR.test(m.name))));
        if (!near.length) return null;
        const a=v().crossVectors(d,Math.abs(d.y)<.9 ? new T.Vector3(0,1,0) : new T.Vector3(1,0,0)).normalize(), b=v().crossVectors(d,a);
        let best=null;
        for (let k=0;k<32;k++) {
            const ray=a.clone().multiplyScalar(Math.cos(k*Math.PI/16)).addScaledVector(b,Math.sin(k*Math.PI/16));
            rc.set(c,ray); rc.far=reach;
            const hit=rc.intersectObjects(near.map(m=>m.mesh),false)[0];
            if (!hit) continue;
            // square to the face it found, toward it: the band lies flat on it
            const up=hit.face.normal.clone().transformDirection(hit.object.matrixWorld).negate();
            if (up.dot(ray)<0) up.negate();
            const gap=v().subVectors(hit.point,c).dot(up);
            if (gap>0 && (!best || gap<best.gap+SHY/1000) && seated(c,d,up,gap,near,need)) best={up,gap:gap-SHY/1000,name:chain(hit.object)};
        }
        return best;
    }
    // Where the band meets the frame it sits flat: from its centre and corners the surface is met within FLAT of
    // the same distance (holes aside) and nothing is nearer, so the pad neither sinks into a lip nor hangs off an edge.
    function seated(c,d,up,gap,near,need=6) {
        d=d.clone().addScaledVector(up,-d.dot(up)).normalize();
        const side=v().crossVectors(up,d).normalize();
        let seat=0;
        for (const x of [-1,0,1]) for (const z of [-1,0,1]) {
            const o=c.clone().addScaledVector(side,x*PAD/2000).addScaledVector(d,z*PAD/2000);
            rc.set(o,up); rc.far=gap+FLAT/1000;
            const hit=rc.intersectObjects(near.map(m=>m.mesh),false)[0];
            if (hit && hit.distance<gap-FLAT/1000) return false; // something stands up into it
            if (hit) seat++;
        }
        return seat>=need; // a hole or two under it is fine (on goBILDA the pattern is everywhere), an edge is not
    }
    const table={}, kept=[], slid=[], off=[];
    for (const tie of ties) {
        const info=tie.userData.tie, R=Math.max(info.across,info.high), parent=tie.parent, rot=new T.Matrix3().setFromMatrix4(parent.matrixWorld);
        const c=tie.getWorldPosition(v()), d=new T.Vector3(...info.dir).applyMatrix3(rot).normalize(), motorLead=!!tie.userData.followMotor;
        let found=surface(c,d,R,motorLead), at=c, heading=d, moved=0;
        if (!found) {
            // slide along the run it is round
            let run=null, bestD=(R+1.5)/1000;
            for (const w of wires) { const curve=w.geometry.parameters.path, q=w.worldToLocal(c.clone()); for (let i=0;i<=300;i++) { const e=curve.getPointAt(i/300).distanceTo(q); if (e<bestD) { bestD=e; run={w,curve,t:i/300}; } } }
            if (run) {
                const length=run.curve.getLength()*1000, m=run.w.matrixWorld, r=new T.Matrix3().setFromMatrix4(m);
                for (let s=3;s<=SLIDE && !found;s+=3) for (const sign of [1,-1]) {
                    const t=run.t+sign*s/length;
                    if (t*length<CLEAR || (1-t)*length<CLEAR) continue;
                    const p=run.curve.getPointAt(t).applyMatrix4(m), h=run.curve.getTangentAt(t).applyMatrix3(r).normalize(), f=surface(p,h,R,motorLead);
                    if (f) { found=f; at=p; heading=h; moved=s*sign; break; }
                }
            }
        }
        const key=tieKey(info);
        if (!found) { table[key]=null; off.push(key); continue; }
        const inv=parent.matrixWorld.clone().invert(), irot=new T.Matrix3().setFromMatrix4(inv);
        const r2=x=>+x.toFixed(2);
        table[key]=[parent.worldToLocal(at.clone()).multiplyScalar(1000).toArray().map(r2),heading.clone().addScaledVector(found.up,-heading.dot(found.up)).applyMatrix3(irot).normalize().toArray().map(r2),
            found.up.clone().applyMatrix3(irot).normalize().toArray().map(r2),r2(found.gap*1000)];
        (moved ? slid : kept).push(key+' -> '+found.name.split(' < ').slice(0,3).join(' < ')+(moved ? ' (slid '+moved+' mm)' : ''));
    }
    // More ties along the runs that want them (motor power, encoder and servo leads: every cable laid
    // snug, not the ones left hanging loose): every SPACE along each, wherever the frame is beside it
    // and no tie is near already. They go at the run's own point; the cinch gathers what runs with it.
    const placed=[];
    for (const root of [gltf.scene,plate?.scene].filter(Boolean)) root.traverse(n=>{ if (n.userData.tie && !ties.includes(n)) placed.push(n.getWorldPosition(v())); }); // the robot's own fastened straps
    for (const tie of ties) { const a=table[tieKey(tie.userData.tie)]; if (a) placed.push(tie.parent.localToWorld(new T.Vector3(...a[0]).multiplyScalar(.001))); }
    const extra=[], why={near:0,nothing:0};
    for (const w of wires) {
        if (w.userData.wire.slack!==undefined) continue;
        const curve=w.geometry.parameters.path, length=curve.getLength()*1000;
        if (length<4*CLEAR) continue;
        for (let s=CLEAR;s<=length-CLEAR;s+=5) {
            const p=curve.getPointAt(s/length).applyMatrix4(w.matrixWorld);
            if (placed.some(q=>q && q.distanceTo(p)<SPACE/1000)) { why.near++; continue; }
            const h=curve.getTangentAt(s/length).transformDirection(w.matrixWorld), f=surface(p,h,3,false,{reach:ADDED_REACH,seat:3});
            if (!f) { why.nothing++; continue; }
            placed.push(p);
            const r2=x=>+x.toFixed(2);
            extra.push([p.clone().multiplyScalar(1000).toArray().map(r2),h.clone().addScaledVector(f.up,-h.dot(f.up)).normalize().toArray().map(r2),f.up.toArray().map(r2),r2(f.gap*1000)]);
        }
    }
    table.extra=extra;
    anchors[id]=table;
    console.log(`== ${id}: ${ties.length} ties: ${kept.length} fastened where they were, ${slid.length} slid to a part, ${off.length} taken off; ${extra.length} added along the runs`,JSON.stringify(why));
}
const body=Object.entries(anchors).map(([id,t])=>'    '+JSON.stringify(id)+':{\n'+Object.entries(t).map(([k,a])=>'        '+JSON.stringify(k)+':'+(k==='extra' ? '[\n'+a.map(e=>'            '+JSON.stringify(e)).join(',\n')+'\n        ]' : JSON.stringify(a))).join(',\n')+'\n    }').join(',\n');
await writeFile(new URL('wiring/tie-anchors.js',cad),"// Written by tools/anchor-ties.mjs: for each robot, each zip tie (keyed by where its wiring put it,\n// mm) -> [at, dir, up, gap] of the strap that replaces it, or null where it is taken off; `extra`: ties\n// added along the runs, [at, dir, up, gap] in the robot's own frame (mm).\nexport default {\n"+body+"\n};\n");
