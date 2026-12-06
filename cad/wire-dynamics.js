import * as T from 'three';
import {surfaceGaps} from './cable-contact.js';

// Loose wires swing and settle when the chassis moves. Each free span of a cable (the stretch between
// two supports) is one damped spring: the offset of its midpoint, shaped as half a sine wave so the
// supports stay put. It is pushed by what the chassis really does in its own frame: the inertia of the
// body's acceleration, the centripetal and Euler terms of its turning, the change of gravity as it
// tips, and the acceleration of the span's own supports (a steering pod). Nothing is random.
const GAIN=25;                // the model drives about 5x slower than a real robot, so its accelerations are scaled by 5^2
const ZETA=.35, G=9.81, MODAL=4/Math.PI, STEP=1/120, MAX_DT=1/20, SMOOTH=.04;
const MOVED=1e-4, MIN_SPAN=.009, CAP_SHARE=.12, CAP_MAX=.006, FLOOR=.015, REST=2e-5;
const v=()=>new T.Vector3();
const down=new T.Vector3(0,-G,0);

// Which nodes of a cable are the ends of its free spans: its supports, found along the centreline.
function spansOf(cable,supports) {
    const {rest}=cable, n=rest.length-1, at=[0], taut=new Set();
    const along=[0]; cable.lengths.forEach(l=>along.push(along.at(-1)+l));
    const p=v();
    for (const s of supports||[]) {
        p.set(...s.at).multiplyScalar(.001).applyMatrix4(cable.piece.matrix);
        let best=-1, d=Infinity;
        for (let i=at.at(-1)+1;i<n;i++) { const e=rest[i].distanceToSquared(p); if (e<d) {d=e;best=i;} }
        if (best<0 || d>.012**2) continue;
        if (s.taut) taut.add(at.at(-1));
        at.push(best);
    }
    at.push(n);
    const spans=[];
    for (let k=1;k<at.length;k++) {
        const a=at[k-1], b=at[k], length=along[b]-along[a];
        if (b-a<4 || length<MIN_SPAN || taut.has(a)) continue;
        const shape=new Float32Array(b-a+1);
        for (let i=a;i<=b;i++) shape[i-a]=Math.sin(Math.PI*(along[i]-along[a])/length);
        const hz=T.MathUtils.clamp(.4/length,3,6), w=2*Math.PI*hz;
        spans.push({a,b,shape,w,cap:Math.min(CAP_SHARE*length,CAP_MAX),mid:Math.round((a+b)/2),amp:v(),vel:v(),s1:v(),s2:v(),sv:v(),drive:v(),base:v(),shown:v()});
    }
    return spans;
}

export function createWireDynamics(cables,bounds,solids) {
    for (const c of cables) c.spans=spansOf(c,c.piece.wireSupports);
    const floor=bounds.min.y+FLOOR;
    // Body kinematics, from the pose the simulation gives each frame.
    const pos=v(), vel=v(), accel=v(), accelF=v(), omega=v(), omegaPrev=v(), alpha=v(), alphaF=v();
    const q=new T.Quaternion(), qPrev=new T.Quaternion(), dq=new T.Quaternion(), qInv=new T.Quaternion();
    const posPrev=v(), velPrev=v(), gravity=v(), a=v(), t1=v(), t2=v(), r=v();
    let time=null, history=0, live=false, dt=0, dtPrev=0;
    const reset=()=>{
        time=null; history=0; accelF.set(0,0,0); alphaF.set(0,0,0);
        for (const c of cables) for (const s of c.spans) { s.amp.set(0,0,0); s.vel.set(0,0,0); s.hist=0; }
    };
    function begin(frame) {
        const was=live;
        if (!frame) {
            const had=was && cables.some(c=>c.spans.some(s=>s.amp.lengthSq()>0));
            live=false; if (was) reset();
            return had;
        }
        const now=frame.time;
        if (!was) for (const c of cables) { c.stat=null; c.limited=false; } // the poses are posed afresh when playback starts
        if (time!==null && (now<time || now-time>.25)) reset();
        dtPrev=dt; dt=time===null ? 0 : Math.min(now-time,MAX_DT);
        const e=frame.body.elements;
        q.setFromRotationMatrix(frame.body); pos.set(e[12],e[13],e[14]);
        if (dt>0 && history>=1) {
            vel.subVectors(pos,posPrev).divideScalar(dt);
            dq.multiplyQuaternions(qInv.copy(qPrev).invert(),q);
            const angle=2*Math.atan2(Math.hypot(dq.x,dq.y,dq.z),Math.abs(dq.w))*(dq.w<0 ? -1 : 1);
            omega.set(dq.x,dq.y,dq.z).normalize().multiplyScalar(angle/dt);
            if (!Number.isFinite(omega.x+omega.y+omega.z)) omega.set(0,0,0);
            if (history>=2) {
                const h=(dt+dtPrev)/2, k=1-Math.exp(-dt/SMOOTH);
                accel.subVectors(vel,velPrev).divideScalar(h); accelF.lerp(accel,k);
                alpha.subVectors(omega,omegaPrev).divideScalar(h); alphaF.lerp(alpha,k);
            }
            velPrev.copy(vel); omegaPrev.copy(omega);
        }
        posPrev.copy(pos); qPrev.copy(q); time=now; history++; live=true;
        // gravity and the world acceleration in the body's own axes
        qInv.copy(q).invert();
        gravity.copy(down).applyQuaternion(qInv).sub(down);
        a.copy(accelF).applyQuaternion(qInv);
        return true;
    }
    // The static pose of a cable, kept while playing so a swing can be put on and taken off again. True if it moved.
    function keep(c) {
        const fresh=!c.stat;
        c.stat ||= c.points.map(p=>p.clone());
        let moved=fresh;
        c.points.forEach((p,i)=>{ if (!moved && p.distanceToSquared(c.stat[i])>1e-16) moved=true; c.stat[i].copy(p); });
        for (const s of c.spans) s.base.copy(c.points[s.mid]);
        if (c.limited) return moved;
        // where the parts are around each free node, once per run: the swing is held off them below
        c.limited=true;
        for (const s of c.spans) {
            const nodes=[], at=[];
            for (let i=s.a+1;i<s.b;i++) { nodes.push(c.points[i]); at.push(i); }
            const gaps=surfaceGaps(nodes,s.cap+c.piece.cableRadius+.001,solids);
            s.limits=gaps.flatMap((g,k)=>g && g.n.lengthSq()>0 ? [{shape:s.shape[at[k]-s.a],n:g.n,gap:Math.max(0,g.d-c.piece.cableRadius-.001)}] : []);
            // A node's one nearest-surface normal misses a second face in a corner, so a span never swings further than its tightest gap in any direction.
            for (const {shape,gap} of s.limits) if (shape>1e-6) s.cap=Math.min(s.cap,gap/shape);
        }
        return true;
    }
    // Moves every span of a cable one frame on. True when what is drawn has to change.
    function step(c) {
        if (!live) return c.swung;
        let draw=false;
        for (const s of c.spans) {
            // the span's own supports moving in the body frame (a steering pod), smoothed like the body
            if (dt>0 && s.hist>=1) {
                t1.subVectors(s.base,s.s1).divideScalar(dt);
                if (s.hist>=2) { t2.subVectors(t1,s.s2).divideScalar((dt+dtPrev)/2); s.sv.lerp(t2,1-Math.exp(-dt/SMOOTH)); }
                s.s2.copy(t1);
            } else s.sv.set(0,0,0);
            s.s1.copy(s.base); s.hist=(s.hist||0)+1;
            t1.crossVectors(omega,s.base); t2.crossVectors(omega,t1);
            s.drive.copy(a).add(t2).add(s.sv).add(t1.crossVectors(alphaF,s.base)).multiplyScalar(-GAIN).add(gravity);
            // semi-implicit steps, short enough to stay stable at any frame rate
            const steps=Math.max(1,Math.ceil(dt/STEP)), h=dt/steps, w=s.w;
            for (let k=0;k<steps;k++) {
                s.vel.addScaledVector(s.drive,MODAL*h).addScaledVector(s.vel,-2*ZETA*w*h).addScaledVector(s.amp,-w*w*h);
                s.amp.addScaledVector(s.vel,h);
            }
            const m=s.amp.length();
            if (m>3*s.cap) { s.amp.multiplyScalar(3*s.cap/m); s.vel.multiplyScalar(.5); }
            if (m<REST && s.vel.lengthSq()<(REST*s.w)**2) { s.amp.set(0,0,0); s.vel.set(0,0,0); }
            shown(s,t1);
            if (t1.distanceToSquared(s.shown)>MOVED*MOVED || (!t1.lengthSq() && s.shown.lengthSq())) draw=true;
        }
        return draw;
    }
    // A span's offset as drawn: saturating smoothly at its clamp, never a hard stop.
    function shown(s,out) {
        const m=s.amp.length();
        if (m<1e-9) return out.set(0,0,0);
        out.copy(s.amp).multiplyScalar(s.cap*Math.tanh(m/s.cap)/m);
        // never toward a part by more than the gap left
        let keep=1;
        for (const {shape,n,gap} of s.limits||[]) {
            const toward=-out.dot(n)*shape;
            if (toward>gap) keep=Math.min(keep,gap/toward);
        }
        return out.multiplyScalar(keep);
    }
    // Puts the swing on the cable's points (its static pose, restored first when it is not freshly posed).
    function offset(c,fresh) {
        if (!fresh && c.stat) c.points.forEach((p,i)=>p.copy(c.stat[i]));
        let swung=false;
        for (const s of c.spans) {
            shown(s,s.shown);
            if (!s.shown.lengthSq()) continue;
            swung=true;
            for (let i=s.a+1;i<s.b;i++) {
                const p=c.points[i], y=p.y;
                p.addScaledVector(s.shown,s.shape[i-s.a]);
                if (p.y<y && p.y<floor) p.y=Math.min(y,floor);
            }
        }
        c.swung=swung;
    }
    // Gravity as a cable feels it in the chassis's frame: tipped with the chassis, less `gain` times its
    // acceleration (wire-physics.js takes less: a real wire is heavy and limp, swung, not flung).
    function inertia(out,gain=GAIN) {
        out.copy(down);
        return live ? out.add(gravity).addScaledVector(a,-gain) : out;
    }
    return {begin,keep,step,offset,reset,inertia,cables,get live() { return live; }};
}
