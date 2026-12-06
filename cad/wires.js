import * as T from 'three';
import terminalMeshes from './terminal-meshes.js';

// Cables and the connectors on their ends, for the bought electronics on every robot. Points are
// viewer millimetres (Y up). A run is given by its supports (terminals, clips, zip ties, edges it
// rests on); between two supports a cable sags under its own weight unless the span is held taut.
const mm = v => v/1000;
const surfaces = new Map();
const surface = (color,roughness=.55,metalness=0) => {
    const key=color+':'+roughness+':'+metalness;
    if (!surfaces.has(key)) surfaces.set(key,new T.MeshStandardMaterial({color,roughness,metalness}));
    return surfaces.get(key);
};
// Bend radius of a cable's centreline, in cable radii (real wire: 4 to 5 times its diameter or more).
const BEND=4;
export const TIN=0xc7c7c2, RED=0xb3261e, BLACK=0x333438;
// Rainbow ribbon order, the way jumpers are peeled off a 40-way Dupont ribbon.
export const RIBBON=[0x6b3a1f,0xb3261e,0xd9741c,0xe0c21a,0x2f8f3a,0x2a5bb8,0x7a3fa8,0x8a8a8a,0xeeeeee,0x111111];
// Hobby servo leads: ground, power, signal.
export const SERVO=[0x5a3a22,0xb3261e,0xe07a1c];
// Axon servo leads are a black flat four-wire cable (ground, power, signal and the position
// feedback, an analog voltage): the first three in one 3-pin JR housing, the fourth alone in a
// second 3-pin housing.
export const AXON=[0x303135,0x414247,0x303135,0x414247];

const v3 = p => p.isVector3 ? p.clone() : new T.Vector3(...p);
// A support is a point or {at,taut}; arrays have their own .at method, so test for the array first.
const point = s => Array.isArray(s) || s.isVector3 ? s : s.at;
// The supports, with the span's sag added: a parabola through three points per span (a cable hangs
// under its own weight, it does not dip to a point). sag is the dip as a share of the span; a
// support given as {at:[x,y,z],taut:true} holds the span after it straight.
const FREE=60, MIN_SAG=.03; // mm, share of the span
function sagPath(supports,sag) {
    const out=[];
    supports.forEach((s,i)=>{
        const at=v3(point(s));
        out.push(at);
        const next=supports[i+1];
        if (!next || s.taut) return;
        const to=v3(point(next)), span=at.distanceTo(to);
        // gravity: a long free span always hangs a little, whatever sag the route asked for
        const dip=span>FREE ? Math.max(sag||0,MIN_SAG) : sag;
        if (!dip) return;
        const level=Math.hypot(to.x-at.x,to.z-at.z)/Math.max(span,1e-6);
        // Only a run that crosses mostly sideways hangs; a riser just bows a little.
        for (const u of [.25,.5,.75]) out.push(at.clone().lerp(to,u).add(new T.Vector3(0,-dip*span*(.25+.75*level)*4*u*(1-u),0)));
    });
    return out;
}
// Rounds every corner of a polyline (mm) with a circular arc of radius R, or the largest that fits
// when the neighbouring points are close: a wire has a minimum bend radius, it never kinks.
function fillet(points,R) {
    if (!R || points.length<3) return points;
    const n=points.length, dirs=[], lens=[];
    for (let i=1;i<n;i++) {
        const d=points[i].clone().sub(points[i-1]), l=d.length();
        lens.push(l); dirs.push(d.divideScalar(Math.max(l,1e-9)));
    }
    // The tangent length each corner wants (R tan(turn/2)), cut back where two corners share a short
    // piece, so a wire with close points takes the roundest bend that fits instead of a kink.
    const turn=[0], want=[0];
    for (let i=1;i<n-1;i++) {
        const a=dirs[i-1].angleTo(dirs[i]);
        turn.push(a<1e-3 || a>Math.PI-1e-2 ? 0 : a);
        want.push(turn[i] ? R*Math.tan(turn[i]/2) : 0);
    }
    want.push(0);
    const take=want.map((t,i)=>i && i<n-1 ? Math.min(t,
        t && (want[i-1]+t>lens[i-1]*.98 ? t*lens[i-1]*.98/(want[i-1]+t) : t),
        t && (want[i+1]+t>lens[i]*.98 ? t*lens[i]*.98/(want[i+1]+t) : t)) : 0);
    const out=[points[0]];
    for (let i=1;i<n-1;i++) {
        const P=points[i], t=take[i];
        if (!turn[i] || t<1e-6) { out.push(P); continue; }
        const d1=dirs[i-1], d2=dirs[i], r=t/Math.tan(turn[i]/2);
        const S=P.clone().addScaledVector(d1,-t), E=P.clone().addScaledVector(d2,t);
        const C=P.clone().addScaledVector(d2.clone().sub(d1).normalize(),r/Math.cos(turn[i]/2));
        const u=S.clone().sub(C), w=E.clone().sub(C), steps=Math.max(2,Math.ceil(turn[i]/.05));
        out.push(S);
        for (let k=1;k<steps;k++) {
            const q=k/steps;
            out.push(C.clone().addScaledVector(u,Math.sin((1-q)*turn[i])/Math.sin(turn[i])).addScaledVector(w,Math.sin(q*turn[i])/Math.sin(turn[i])));
        }
        out.push(E);
    }
    out.push(points[n-1]);
    return out;
}
// Evenly spaced points (about h mm apart) along a polyline, its ends kept.
function resample(points,h) {
    const out=[points[0]];
    let carry=0;
    for (let i=1;i<points.length;i++) {
        const a=points[i-1], b=points[i], l=a.distanceTo(b);
        let d=h-carry;
        for (;d<l-1e-9;d+=h) out.push(a.clone().lerp(b,d/l));
        carry=l-(d-h);
    }
    if (out.at(-1).distanceTo(points.at(-1))<h/2) out.pop();
    out.push(points.at(-1));
    return out;
}
// Where a bend is tighter than Rmin (mm) the wire is eased: those points move toward the middle of
// their neighbours until none is, which is how a wire settles. The first and last `pin` points
// (the straight way into a connector) stay.
function relax(points,Rmin,pin) {
    let pts=points;
    for (let pass=0;pass<600;pass++) {
        let moved=false;
        const next=pts.map(p=>p.clone());
        for (let i=pin;i<pts.length-pin;i++) {
            const a=pts[i].clone().sub(pts[i-1]), b=pts[i+1].clone().sub(pts[i]);
            if (a.angleTo(b)*Rmin>(a.length()+b.length())/2) {
                next[i].copy(pts[i-1]).add(pts[i+1]).multiplyScalar(.5).lerp(pts[i],.4);
                moved=true;
            }
        }
        pts=next;
        if (!moved) break;
    }
    return pts;
}
// A polyline as a curve, parametrised by length: its tangent is that of the piece under it, so a
// run is exactly straight (no spline overshoot).
class Polyline extends T.Curve {
    constructor(points) {
        super();
        this.points=points.filter((p,i)=>!i || p.distanceTo(points[i-1])>1e-9);
        this.along=[0]; this.points.forEach((p,i)=>i && this.along.push(this.along[i-1]+p.distanceTo(this.points[i-1])));
        this.arcLengthDivisions=this.points.length*2;
    }
    getLength() { return this.along.at(-1); }
    piece(t) {
        const d=T.MathUtils.clamp(t,0,1)*this.getLength();
        let lo=1, hi=this.points.length-1;
        while (lo<hi) { const m=(lo+hi)>>1; if (this.along[m]<d) lo=m+1; else hi=m; }
        return [lo,(d-this.along[lo-1])/Math.max(this.along[lo]-this.along[lo-1],1e-12)];
    }
    getPoint(t,target=new T.Vector3()) {
        const [i,f]=this.piece(t);
        return target.lerpVectors(this.points[i-1],this.points[i],f);
    }
    getTangent(t,target=new T.Vector3()) {
        const [i]=this.piece(t);
        return target.subVectors(this.points[i],this.points[i-1]).normalize();
    }
}
// bend is the smallest bend radius (mm) of the centreline: corners are rounded, then any bend still
// tighter (close points, an S-bend) is eased.
export function path(supports,sag=.05,bend=0) {
    let points=fillet(sagPath(supports,sag),bend);
    if (bend) {
        const h=Math.max(.5,Math.min(1,bend/5));
        points=relax(resample(points,h),bend*1.15,Math.ceil(3/h)+1);
    }
    return new Polyline(points.map(p=>p.multiplyScalar(.001)));
}

// Normals carried along the curve without twisting (Frenet frames flip on straight runs).
function frames(curve,steps,start) {
    const out=[];
    let normal, previous;
    const turn=new T.Quaternion();
    for (let i=0;i<=steps;i++) {
        const tangent=curve.getTangentAt(i/steps).normalize();
        if (!normal) {
            normal=start.clone().sub(tangent.clone().multiplyScalar(start.dot(tangent)));
            if (normal.lengthSq()<1e-6) normal=new T.Vector3(1,0,0).sub(tangent.clone().multiplyScalar(tangent.x));
        } else {
            // turn the normal by the same rotation that takes the last tangent to this one
            normal.applyQuaternion(turn.setFromUnitVectors(previous,tangent));
            normal.sub(tangent.clone().multiplyScalar(normal.dot(tangent)));
        }
        previous=tangent;
        normal.normalize();
        out.push({point:curve.getPointAt(i/steps),normal,side:tangent.clone().cross(normal)});
    }
    return out;
}

function tube(parent,curve,radius,color,supports) {
    const segments=Math.max(12,Math.ceil(curve.getLength()*1000/1.5));
    const mesh=new T.Mesh(new T.TubeGeometry(curve,segments,mm(radius),10),surface(color,.5));
    mesh.userData.wire={radius,supports:supports?.map(s=>({at:[...point(s)],taut:!!s.taut}))};
    parent.add(mesh);
    return mesh;
}

// One insulated conductor or a jacketed cable.
// slack: the share of extra length it hangs with when simulated (wire-physics.js); unset, it is pulled snug.
export function cable(parent,supports,{radius=1.2,color=BLACK,sag=.05,slack}={}) {
    const mesh=tube(parent,path(supports,sag,radius*BEND),radius,color,supports);
    if (slack!==undefined) mesh.userData.wire.slack=slack;
    return mesh;
}

// Conductors bonded side by side (zip-cord power pairs, servo leads, ribbon), lying flat with
// their broad face toward `face` at the first support. twist is turns per 100 mm.
export function bonded(parent,supports,colors,{radius=.7,sag=.05,face=[0,1,0],twist=0,pitch,startPitch}={}) {
    const centre=path(supports,sag,radius*(BEND+1.05*(colors.length-1))), steps=Math.max(16,Math.ceil(centre.getLength()*1000/1.5));
    const f=frames(centre,steps,v3(face)), length=centre.getLength()*1000;
    return colors.map((color,i)=>{
        // twisted conductors are given a hair more room so the turns don't read as one merged tube
        const spacing=pitch ?? radius*(twist ? 2.25 : 2.02);
        const points=f.map(({point,normal,side},k)=>{
            const distance=length*k/steps;
            const offset=(i-(colors.length-1)/2)*(startPitch===undefined ? spacing : T.MathUtils.lerp(startPitch,spacing,T.MathUtils.smoothstep(distance,0,8)));
            const turn=twist*2*Math.PI*distance/100;
            const dir=side.clone().multiplyScalar(Math.cos(turn)).addScaledVector(normal,Math.sin(turn));
            return point.clone().addScaledVector(dir,mm(offset));
        });
        const mesh=tube(parent,new T.CatmullRomCurve3(points,false,'centripetal'),radius,color,supports);
        // Where this conductor starts and ends (mm), for the tails that split off to terminals.
        mesh.userData.ends=[points[0],points.at(-1)].map(p=>p.clone().multiplyScalar(1000).toArray());
        return mesh;
    });
}

// Puts a connector built along +z (its cable leaving toward -z) at `at`, facing `dir`, with
// its local +y toward `up`.
function orient(object,at,dir,up=[0,1,0]) {
    const z=v3(dir).normalize();
    let y=v3(up).sub(z.clone().multiplyScalar(v3(up).dot(z)));
    if (y.lengthSq()<1e-6) y=new T.Vector3(1,0,0);
    y.normalize();
    object.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(y.clone().cross(z),y,z));
    object.position.copy(v3(at).multiplyScalar(.001));
    return object;
}
function block(w,h,d,color,z,roughness,metalness) {
    const mesh=new T.Mesh(new T.BoxGeometry(mm(w),mm(h),mm(d)),surface(color,roughness,metalness));
    mesh.position.z=mm(z);
    return mesh;
}
function rod(r,length,color,z,roughness=.4,metalness=0) {
    const mesh=new T.Mesh(new T.CylinderGeometry(mm(r),mm(r),mm(length),16).rotateX(Math.PI/2),surface(color,roughness,metalness));
    mesh.position.z=mm(z);
    return mesh;
}
function part(parent,at,dir,up,...meshes) {
    const g=new T.Group();
    g.add(...meshes);
    parent.add(orient(g,at,dir,up));
    return g;
}

// Blender-authored shells, open crimp cavities and stamped contacts share geometry across ports.
const terminalCache=new Map();
const terminalColors={nylon:0xece8da,black:0x22252b,rubber:0x18191d,yellow:0xe9b329,tin:0xbabfc2,brass:0xc69a47};
export function terminal(parent,at,dir,up,name) {
    if(!terminalCache.has(name)) {
        const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer;
        terminalCache.set(name,terminalMeshes[name].map(([finish,coords,indices])=>{
            const geometry=new T.BufferGeometry();
            geometry.setAttribute('position',new T.Float32BufferAttribute(Float32Array.from(new Int16Array(decode(coords)),n=>n/1e6),3));
            geometry.setIndex(new T.BufferAttribute(new Uint16Array(decode(indices)),1));
            geometry.computeVertexNormals();
            const metal=finish==='tin' || finish==='brass';
            const mat=new T.MeshStandardMaterial({color:terminalColors[finish],metalness:metal ? .78 : 0,roughness:metal ? .3 : .5,flatShading:true});
            return {geometry,mat};
        }));
    }
    return part(parent,at,dir,up,...terminalCache.get(name).map(({geometry,mat})=>new T.Mesh(geometry,mat)));
}

// Bootlace ferrule as it goes into a screw terminal: the tinned barrel ends at `at`.
export function ferrule(parent,at,dir,color=RED) {
    return part(parent,at,dir,[0,1,0],rod(.9,8,TIN,-4,.3,.8),rod(2,6,color,-11,.6));
}
// Insulated ring terminal under a stud's nut: the ring centred on the stud at `at`, lying flat
// against `normal`, its barrel leaving along `dir` and ending 20 mm out.
export function ring(parent,at,dir,normal,color=RED) {
    const lug=new T.Mesh(new T.RingGeometry(mm(3.3),mm(6),24).rotateX(-Math.PI/2),
        new T.MeshStandardMaterial({color:TIN,roughness:.3,metalness:.85,side:T.DoubleSide}));
    return part(parent,at,dir,normal,lug,block(5,.8,6,TIN,8,.3,.85),rod(2.6,10,color,15,.55));
}
// 3.5 mm gold bullet pair in black sleeves, as on goBILDA motor leads; `at` is the joint, and a
// band of the wire's colour marks each side.
export function bullet(parent,at,dir,color=RED) {
    return part(parent,at,dir,[0,1,0],rod(2.6,16,0x141414,-8,.6),rod(2.6,16,0x141414,9,.6),rod(2.7,2,color,-15,.6),rod(2.7,2,color,16,.6),rod(1.9,2,0xd9b24a,.5,.3,.9));
}
// Unmated female power terminal, with the brass socket visible inside its insulating sleeve.
export function bulletSocket(parent,at,dir) {
    const sleeve=rod(2.8,15,0x26272a,7.5,.7);
    const contact=new T.Mesh(new T.RingGeometry(.00125,.00205,24),surface(0xcfa952,.34,.65));
    contact.position.z=.0151;
    return part(parent,at,dir,[0,1,0],sleeve,contact);
}
// Single Dupont housing (2.54 mm pitch) pushed down over a header pin whose top is `at`.
export function dupont(parent,at,color=0x0c0c0c) {
    return part(parent,v3(at).add(new T.Vector3(0,5,0)),[0,1,0],[0,0,1],block(2.45,2.45,14,color,0));
}
// The ribbon exits through a strain relief in the underside of the servo.
export function servoLead(parent,supports,colors,options,owner) {
    const at=supports[0];
    const across=Math.abs(supports[1][0]-at[0])>Math.abs(supports[1][2]-at[2]) ? [0,0,1] : [1,0,0];
    const back=part(parent,at,[0,-1,0],across,block(3.4,colors.length*1.15+1,2.6,0x383839,1.3));
    back.userData.connectorOwner=owner;
    const start=v3(at); start.y-=2.25;
    const below=start.clone(); below.y-=3;
    const turn=v3(supports[1]); turn.y=below.y;
    const run=[start,below];
    if(supports[1][1]>at[1]) run.push(turn);
    return bonded(parent,[...run,...supports.slice(1)],colors,{...options,pitch:options.radius*2.35,face:[across[2],0,-across[0]]});
}

// Hobby servo JR plug, three ways at 2.54 mm; `at` is the mating face.
export function jr(parent,at,dir,up=[0,1,0]) {
    return terminal(parent,at,dir,up,'Servo JR');
}
// The two plugs on an Axon lead (a bonded run in AXON colours): the three conductors run on 10 mm
// to the JR housing, the fourth curves out to its own housing beside it, on the side it lies.
// Returns each housing's mating face (mm), the way they face and the way across to the second.
export function axonPlugs(parent,lead) {
    const ends=lead.map(m=>v3(m.userData.ends[1])), dir=lead[1].geometry.parameters.path.getTangentAt(1).normalize();
    const across=ends[3].clone().sub(ends[1]).normalize(), main=ends[1];
    const feedback=main.clone().addScaledVector(across,8.5);
    ends.slice(0,3).forEach((e,i)=>tube(parent,new T.LineCurve3(e.clone().multiplyScalar(.001),e.clone().addScaledVector(dir,10).multiplyScalar(.001)),lead[i].userData.wire.radius,lead[i].material.color.getHex()));
    tube(parent,path([ends[3],ends[3].clone().addScaledVector(dir,4).addScaledVector(across,1.5),feedback.clone().addScaledVector(dir,8),feedback.clone().addScaledVector(dir,10)],0),lead[3].userData.wire.radius,lead[3].material.color.getHex());
    const plug=main.clone().addScaledVector(dir,24), single=feedback.clone().addScaledVector(dir,24);
    jr(parent,plug.toArray(),dir.toArray());
    jr(parent,single.toArray(),dir.toArray());
    return {plug,single,dir,across};
}
// PH sensor cable, XH motor encoder adapter, or VH motor power plug.
export function jst(parent,at,dir,up=[0,1,0],{pitch=2}={}) {
    return terminal(parent,at,dir,up,pitch===2 ? 'JST PH' : pitch===2.5 ? 'JST XH' : 'JST VH');
}
// USB plugs: the shell enters the port at `at`; the cable leaves 6 mm past the boot.
export function usbA(parent,at,dir,up=[0,1,0]) {
    return part(parent,at,dir,up,block(12,4.5,12,TIN,6,.3,.85),block(16,8,26,0x151515,-13,.6),rod(2,6,0x151515,-29));
}
// USB-C as the room's leads: a plain squared matte housing, a narrower neck, then the cable.
export function usbC(parent,at,dir,up=[0,1,0]) {
    return part(parent,at,dir,up,block(8.3,2.5,6.5,TIN,3.2,.3,.85),block(12,6.4,15,0x151515,-7.5,.62),block(7,5.2,5,0x151515,-17.5,.62),rod(1.8,4,0x151515,-22));
}
// Zip tie round a bundle of the given radius, its head on the `up` side. Where it is fastened is
// settled afterwards (wiring/index.js): it is strapped to the part beside it, or taken off.
export function zipTie(parent,at,dir,radius,up=[0,1,0]) {
    const band=new T.Mesh(new T.TorusGeometry(mm(radius+.5),mm(.55),6,24),surface(0x101010,.7));
    const head=block(4,3,4.5,0x101010,0,.7);
    head.position.y=mm(radius+1.6);
    const g=part(parent,at,dir,up,band,head);
    g.userData.tie={at:v3(at).toArray(),dir:v3(dir).toArray(),across:radius,high:radius};
    return g;
}
// A zip tie pulled snug round a run (half-sizes `across` and `high` in mm, round its centre `at`,
// heading `dir`) and round the chassis member (or through its hole) `gap` mm out on its `up` side,
// so the run is held to the frame. With no gap it only gathers the run.
export function strap(parent,at,dir,up,across,high,gap) {
    const g=new T.Group(), t=.5, band=2.5, black=surface(0x101010,.7);
    const mounted=gap>high+t+.01, top=mounted ? gap-t : high; // the far side of the loop: on the frame, or round the run
    // The band: a flat strap t thick and `band` wide, its inside on the bundle, round it on the run's side
    // and pulled tight over the frame's edge on the other.
    const round=Math.min(across,high), edge=mounted ? .6 : round;
    const loop=(path,x,y0,y1,r0,r1)=>{
        path.moveTo(-x+r0,y0); path.lineTo(x-r0,y0); path.absarc(x-r0,y0+r0,r0,-Math.PI/2,0);
        path.lineTo(x,y1-r1); path.absarc(x-r1,y1-r1,r1,0,Math.PI/2);
        path.lineTo(-x+r1,y1); path.absarc(-x+r1,y1-r1,r1,Math.PI/2,Math.PI);
        path.lineTo(-x,y0+r0); path.absarc(-x+r0,y0+r0,r0,Math.PI,Math.PI*1.5);
        return path;
    };
    const shape=loop(new T.Shape(),mm(across+t),mm(-high-t),mm(top+t),mm(round+t),mm(edge+t));
    shape.holes.push(loop(new T.Path(),mm(across),mm(-high),mm(top),mm(round),mm(edge)));
    const strip=new T.Mesh(new T.ExtrudeGeometry(shape,{depth:mm(band),bevelEnabled:false,curveSegments:10}).translate(0,0,-mm(band)/2),black);
    const head=new T.Mesh(new T.BoxGeometry(mm(Math.min(3.5,2*across+2*t)),mm(2),mm(4.5)),black);
    head.position.y=mm(-high-t-1); // the locking head, on the bundle's far side from the frame
    g.add(strip,head);
    const z=v3(dir).normalize(), y=v3(up).addScaledVector(z,-v3(up).dot(z)).normalize();
    g.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(y.clone().cross(z),y,z));
    g.position.copy(v3(at).multiplyScalar(.001));
    g.userData.tie={at:v3(at).toArray(),dir:v3(dir).toArray(),up:v3(up).toArray(),across,high,gap,mounted};
    parent.add(g);
    return g;
}
