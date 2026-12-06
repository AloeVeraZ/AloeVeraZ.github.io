// Each robot's cabling, added to its glTF scene after the bought parts (cad/bought-parts.js).
// Cables come from cad/wires.js; tools/check-cad-wires.mjs checks them against the model and its motion.
import * as T from 'three';
import kiwiV1 from './kiwi-v1.js';
import kiwiV2 from './kiwi-v2.js';
import omnibot from './omnibot.js';
import {mecanum,swechanum,swerve} from './a301.js';
import {strap} from '../wires.js';
import anchors from './tie-anchors.js';

const robots={'kiwi-v1':kiwiV1,'kiwi-v2':kiwiV2,'kiwi-pod':kiwiV2,omnibot,mecanum,swechanum,swerve};
export function wireRobot(id,scene,{rawTies=false}={}) {
    robots[id]?.(scene);
    if (rawTies) return; // as the robot's own wiring put them, for tools/anchor-ties.mjs
    fastenTies(scene,anchors[id] || {});
    cinchTies(scene);
}

// Where a tie sat as its robot's wiring placed it, to the 0.1 mm: the key tools/anchor-ties.mjs files it under.
export const tieKey=tie=>tie.at.map(x=>x.toFixed(1)).join(',');
// Every zip tie is pulled round the fixed part beside its run as well (tie-anchors.js, worked out by
// tools/anchor-ties.mjs), slid along the run to one, or taken off where its run is nowhere near
// anything to fasten it to.
function fastenTies(scene,table) {
    const ties=[];
    scene.traverse(n=>{ if (n.userData.tie && (!n.userData.tie.up || n.userData.tie.gap===0)) ties.push(n); });
    for (const tie of ties) {
        const anchor=table[tieKey(tie.userData.tie)];
        if (anchor===undefined) continue; // not looked at yet: tools/anchor-ties.mjs lists it
        const parent=tie.parent;
        parent.remove(tie);
        if (!anchor) continue;
        const {across,high}=tie.userData.tie, [at,dir,up,gap]=anchor;
        const g=strap(parent,at,dir,up,across,high,gap);
        for (const key of ['followMotor','cableStation']) if (key in tie.userData) g.userData[key]=tie.userData[key];
    }
    // and the ties added along the runs, each in the wiring group of the cable it is on
    if (!table.extra?.length) return;
    const wires=[]; scene.traverse(n=>{ if (n.userData.wire) wires.push(n); });
    scene.updateMatrixWorld(true);
    for (const [at,dir,up,gap] of table.extra) {
        const p=new T.Vector3(...at).multiplyScalar(.001);
        let parent=null, best=Infinity;
        for (const w of wires) { const q=w.worldToLocal(p.clone()), samples=w.geometry.parameters.path.getSpacedPoints(60); for (const s of samples) { const d=s.distanceToSquared(q); if (d<best) {best=d;parent=w.parent;} } }
        if (!parent) continue;
        const turn=new T.Matrix3().setFromMatrix4(parent.matrixWorld.clone().invert());
        strap(parent,parent.worldToLocal(p).multiplyScalar(1000).toArray(),new T.Vector3(...dir).applyMatrix3(turn).toArray(),new T.Vector3(...up).applyMatrix3(turn).toArray(),3,3,gap);
    }
}

// A tie pulled tight: the wires through it are squeezed together into a round bundle, pressed against
// the frame it is fastened to, and the band is drawn snug round them. Each wire is then held there as it settles
// (wire-physics.js holds its `tie` supports; assembly-motion.js draws it in to its `cinch` point), so
// leads and encoder wires gather into a bundle at every tie and hang together between.
function cinchTies(scene) {
    const ties=[], wires=[];
    scene.traverse(n=>{ if (n.userData.tie?.up) ties.push(n); if (n.userData.wire) wires.push(n); });
    if (!ties.length) return;
    scene.updateMatrixWorld(true);
    const curves=wires.map(w=>({w,curve:w.geometry.parameters.path,samples:w.geometry.parameters.path.getSpacedPoints(Math.max(40,Math.ceil(w.geometry.parameters.path.getLength()*1000/1.5)))}));
    const C=new T.Vector3(), x=new T.Vector3(), y=new T.Vector3(), z=new T.Vector3(), q=new T.Vector3();
    for (const tie of ties) {
        const info=tie.userData.tie, parent=tie.parent;
        tie.matrixWorld.extractBasis(x,y,z); x.normalize(); y.normalize(); z.normalize();
        tie.getWorldPosition(C);
        const reach=(Math.max(info.across,info.high)+3)/1000, through=[];
        for (const {w,curve,samples} of curves) {
            q.copy(C); w.worldToLocal(q);
            let k=-1, d=reach*reach+(w.userData.wire.radius/1000)**2;
            samples.forEach((p,i)=>{ const e=p.distanceToSquared(q); if (e<d) {d=e;k=i;} });
            if (k<0) continue;
            const p=w.localToWorld(samples[k].clone()), heading=curve.getTangentAt(k/(samples.length-1)).transformDirection(w.matrixWorld);
            if (Math.abs(heading.dot(z))<.5) continue; // passing across it, not through it
            const along=p.clone().sub(C).dot(z)/heading.dot(z);
            p.addScaledVector(heading,-along); // where it crosses the band's plane
            through.push({w,r:w.userData.wire.radius,u:p.clone().sub(C).dot(x)*1000,v:p.clone().sub(C).dot(y)*1000});
        }
        if (!through.length) continue;
        // squeezed: drawn in toward their middle until they lie touching, a round bundle, the way a tie
        // pulled tight leaves them; then, where the tie goes round the frame, pressed up against it
        const mu=through.reduce((s,t)=>s+t.u,0)/through.length, mv=through.reduce((s,t)=>s+t.v,0)/through.length;
        through.forEach((t,k)=>{ if (Math.hypot(t.u-mu,t.v-mv)<1e-3) { t.u+=.01*Math.cos(k*2.4); t.v+=.01*Math.sin(k*2.4); } });
        for (let pass=0;pass<240;pass++) {
            for (const t of through) { t.u+=(mu-t.u)*.08; t.v+=(mv-t.v)*.08; }
            for (let a=0;a<through.length;a++) for (let b=a+1;b<through.length;b++) {
                const A=through[a], B=through[b], du=B.u-A.u, dv=B.v-A.v, d=Math.hypot(du,dv), push=(A.r+B.r-d)/2;
                if (push>0 && d>1e-9) { A.u-=du/d*push; A.v-=dv/d*push; B.u+=du/d*push; B.v+=dv/d*push; }
            }
        }
        if (info.mounted) { const top=Math.max(...through.map(t=>t.v+t.r)), lift=info.gap-.5-top; for (const t of through) t.v+=lift; }
        const u0=Math.min(...through.map(t=>t.u-t.r)), u1=Math.max(...through.map(t=>t.u+t.r));
        const v0=Math.min(...through.map(t=>t.v-t.r)), v1=Math.max(...through.map(t=>t.v+t.r));
        const cu=(u0+u1)/2, cv=(v0+v1)/2;
        const centre=C.clone().addScaledVector(x,cu/1000).addScaledVector(y,cv/1000);
        parent.remove(tie);
        const local=parent.worldToLocal(centre.clone()).multiplyScalar(1000).toArray();
        const g=strap(parent,local,info.dir,info.up,(u1-u0)/2,(v1-v0)/2,0); // round the bundle, which lies on the frame
        g.userData.tie.cinched=true;
        for (const key of ['followMotor','cableStation']) if (key in tie.userData) g.userData[key]=tie.userData[key];
        // each wire held where the tie squeezed it
        for (const t of through) {
            const at=C.clone().addScaledVector(x,t.u/1000).addScaledVector(y,t.v/1000), wire=t.w.userData.wire;
            const point=t.w.worldToLocal(at).multiplyScalar(1000).toArray();
            (wire.cinch ||= []).push(point);
            if (!wire.supports) continue;
            const curve=t.w.geometry.parameters.path, nearest=p=>{ const v=new T.Vector3(...p).multiplyScalar(.001); let k=0, d=Infinity; for (let i=0;i<=200;i++) { const e=curve.getPointAt(i/200).distanceToSquared(v); if (e<d) {d=e;k=i/200;} } return k; };
            const here=nearest(point), index=wire.supports.findIndex(s=>nearest(s.at)>here);
            if (index>0) wire.supports.splice(index,0,{at:point,taut:false,tie:true});
        }

    }
}
