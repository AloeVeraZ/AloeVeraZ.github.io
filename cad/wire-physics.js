import * as T from 'three';
import {surfaceGaps} from './cable-contact.js';

// Wires as real cables, simulated by Jolt Physics (cad/vendor/jolt, WebAssembly). Each free span of
// a cable is a Cosserat rod soft body (stretch-shear and bend-twist constraints): it keeps its
// length, resists bending and twisting, hangs under gravity, and lies on, slides along and collides
// with the parts near it and with the other cables. A cable is held where a real one would be: at
// its terminals, where its route touches or wraps a part (a clip, a tie, a pocket, an edge it is
// bent round) and where the route asks for it taut. The route's points in mid-air along a straight
// run hold nothing, so between the holds it hangs. Held points follow whatever they are fixed to;
// the chassis's own accelerations reach the cables as a change of gravity in the chassis's frame.
//
// Jolt's contact tolerances are tuned for bodies a metre across, and these cables are a millimetre
// thick, so the world is simulated at 100x (1 unit = 1 cm), gravity with it.
const S=100, STEP=1/60, MAX_STEPS=3, SETTLE=4;
const SPACING=.012, PAD=.0015;  // m between rod vertices; m their collision radius exceeds the wire's
const FREE_SPAN=.015;        // m: a shorter stretch between holds is held straight by them
const SLACK=.02;             // the extra length a free span hangs with: wires are dressed snug, not stretched (a cable's own wireSlack overrides)
const HOLD_GAP=.003, HOLD_TURN=25*Math.PI/180; // a route point this near a part is clipped to it; a snug wire is tied where its route turns this much
const TIE_EVERY=.08;         // m: a snug wire's longest untied run
const UNDER_GAP=.008;        // a route point this far under a part is fastened to it (taped or tied up)
const BOOT=.006, LEAD_FREE=.8; // m of a cable rigid in its terminal; the share of a motor lead that swings
const EMBEDDED=.9;           // a route node nearer a part than this share of the radius is held
// A wire is copper in rubber: heavy and limp. Its bend compliance is high enough that it lies where its
// weight and fixings put it and doesn't spring back; its rest shape is straight, not the route's curve.
const BEND=25, ITERATIONS=60, MAX_ITERATIONS=60, DAMPING=4, FRICTION=.35, REACH=.008, DROP=.04;
const LOAD_INV=.1, RIGID=1e-4; // a vertex under a load weighs ten times a bare one; the cable through it barely bends
const TAPER=.03;             // m over which a wire eases from held straight (in a terminal, through a load) to limp
const CELL=.02;              // m: the grid the cables are kept apart on
const PIN_MOVED=1e-7, REST_SPEED=.015; // m: a pin this close stays put; m/s: below this a span sleeps
const v=()=>new T.Vector3();

let loading;
export const loadJolt=()=>loading ||= import('./vendor/jolt/jolt-physics.wasm-compat.js').then(m=>m.default());

// The nodes of a cable that hold it: its ends, and its route's points that touch a part or are
// marked taut. A snug wire (the default) is also tied where its route turns and along a long run, so
// it keeps to its route, tensioned; a loose one (its own wireSlack) holds nothing in the air and hangs.
function holds(c,solids) {
    const n=c.rest.length-1, at=[], p=v();
    for (const s of c.piece.wireSupports || []) {
        p.set(...s.at).multiplyScalar(.001).applyMatrix4(c.piece.matrix);
        let best=-1, d=Infinity;
        for (let i=(at.at(-1)?.i ?? 0)+1;i<n;i++) { const e=c.rest[i].distanceToSquared(p); if (e<d) {d=e;best=i;} }
        if (best>0 && d<.012**2) at.push({i:best,p:p.clone(),taut:!!s.taut,tie:!!s.tie});
    }
    const held=[0], along=[0];
    c.lengths.forEach(l=>along.push(along.at(-1)+l));
    // A motor's lead is held by its plug's boot and by its run beyond the swing; between, it swings free.
    const swing=c.motor ? Math.round(n*LEAD_FREE) : 0;
    if (c.motor) held.push(along.findIndex(l=>l>=BOOT));
    const gaps=surfaceGaps(at.map(s=>s.p),UNDER_GAP+c.piece.cableRadius,solids), snug=c.piece.wireSlack===undefined;
    at.forEach((s,k)=>{
        const g=gaps[k], touching=g && (g.d<HOLD_GAP+c.piece.cableRadius || g.n.y<-.5);
        const before=k ? at[k-1].p : c.rest[0], after=at[k+1]?.p ?? c.rest[n];
        const turn=s.p.clone().sub(before).angleTo(after.clone().sub(s.p))>HOLD_TURN;
        const tie=at[k+1] && along[at[k+1].i]-along[held.at(-1)]>TIE_EVERY;
        // a zip tie holds wherever it is, a motor's free lead included
        if (s.i>held.at(-1) && (s.tie || (s.i>=swing && (s.taut || at[k-1]?.taut || touching || (snug && (turn || tie)))))) held.push(s.i);
    });
    // Each end sits in its terminal for BOOT, and wherever the route threads a part closer than the
    // wire's own radius (a slot, a grommet, a crimp) it is held there: pushed out, it would stretch.
    held.push(along.findIndex(l=>l>=BOOT),along.findLastIndex(l=>l<=along[n]-BOOT),n);
    surfaceGaps(c.rest,c.piece.cableRadius*EMBEDDED,solids).forEach((g,i)=>{ if (g) held.push(i); });
    // and all along whatever it is plugged into or joined in (assembly-motion.js's pins)
    for (const [i,box] of c.pins || []) { const half=box.getSize(p).length()/2; along.forEach((l,j)=>{ if (Math.abs(l-along[i])<=half) held.push(j); }); }
    return [...new Set(held)].filter(i=>i>=0).sort((a,b)=>a-b);
}

// Where a node is laid out for the rods: as it is held (drawn into its ties), so the lengths fit between
// its holds and wires a tie squeezes together count as lying together; not where a part it rides has
// carried it off (that is the pins' business, not the rod's).
const laid=(c,i)=>c.kin && c.kin[i].distanceToSquared(c.rest[i])<.03**2 ? c.kin[i] : c.rest[i];

export function createWirePhysics(J,cables,solids) {
    const NON_MOVING=0, WIRE=1;
    const settings=new J.JoltSettings();
    const pairs=new J.ObjectLayerPairFilterTable(2);
    pairs.EnableCollision(NON_MOVING,WIRE); pairs.EnableCollision(WIRE,WIRE);
    const layers=new J.BroadPhaseLayerInterfaceTable(2,2);
    layers.MapObjectToBroadPhaseLayer(NON_MOVING,new J.BroadPhaseLayer(0));
    layers.MapObjectToBroadPhaseLayer(WIRE,new J.BroadPhaseLayer(1));
    settings.mObjectLayerPairFilter=pairs; settings.mBroadPhaseLayerInterface=layers;
    settings.mObjectVsBroadPhaseLayerFilter=new J.ObjectVsBroadPhaseLayerFilterTable(layers,2,pairs,2);
    const jolt=new J.JoltInterface(settings); J.destroy(settings);
    const system=jolt.GetPhysicsSystem(), bodies=system.GetBodyInterface();
    const jv=new J.Vec3(0,-9.81*S,0), jr=new J.RVec3(0,0,0), jq=new J.Quat(0,0,0,1);
    system.SetGravity(jv);

    // The free spans: where each cable is held, and the stretches between long enough to hang.
    const spans=[];
    for (const c of cables) {
        const held=holds(c,solids), along=[0];
        c.lengths.forEach(l=>along.push(along.at(-1)+l));
        for (let h=0;h+1<held.length;h++) {
            const a=held[h], b=held[h+1];
            if (along[b]-along[a]<FREE_SPAN) continue;
            const picked=[a], gap=Math.min(SPACING,(along[b]-along[a])/3); // a short span still gets two free vertices
            for (let i=a+1;i<b;i++) if (along[i]-along[picked.at(-1)]>=gap && along[b]-along[i]>=gap/2) picked.push(i);
            picked.push(b);
            // a load gets a vertex at its middle and at each end, all weighted
            const loads=[...(c.loads || [])].map(([i,box])=>({i,half:box.getSize(v()).length()/2}))
                .filter(l=>l.i>a && l.i<b);
            for (const l of loads) for (const at of [along[l.i]-l.half,along[l.i],along[l.i]+l.half]) {
                const i=along.findIndex(x=>x>=at);
                if (i>a && i<b) picked.push(i);
            }
            const nodes=[...new Set(picked)].sort((x,y)=>x-y);
            const heavy=nodes.map(i=>loads.some(l=>Math.abs(along[i]-along[l.i])<=l.half+1e-6));
            // A wire leaves a terminal fixed to the chassis, and a load, along its own line and bends away in
            // an arc: how far each vertex is from such a place sets how stiff it is (see TAPER).
            const boots=[];
            if (!c.first.joint && a===along.findIndex(l=>l>=BOOT)) boots.push(along[a]);
            if (!c.last.joint && b===along.findLastIndex(l=>l<=along.at(-1)-BOOT)) boots.push(along[b]);
            const firm=nodes.map(i=>Math.min(...boots.map(x=>Math.abs(along[i]-x)),
                ...loads.map(l=>Math.max(0,Math.abs(along[i]-along[l.i])-l.half)),Infinity));
            const fixedEnds=[boots.includes(along[a]),boots.includes(along[b])];
            const box=new T.Box3().setFromPoints(c.rest.slice(a,b+1)).expandByScalar(REACH+c.piece.cableRadius);
            box.min.y-=DROP; // it hangs, so whatever is below it can be reached
            spans.push({c,nodes,heavy,firm,fixedEnds,box,reach:box.clone()});
        }
    }

    // The parts a span can reach, as triangle meshes in the chassis frame; a part on a joint is kinematic.
    const parts=[], p=v();
    for (const s of solids) {
        if (!spans.some(span=>span.reach.intersectsBox(s.piece.box))) continue;
        const pos=s.geometry.attributes.position, index=s.geometry.index;
        const vertices=new J.VertexList(), triangles=new J.IndexedTriangleList(), f=new J.Float3(0,0,0), tri=new J.IndexedTriangle();
        for (let i=0;i<pos.count;i++) {
            p.fromBufferAttribute(pos,i).applyMatrix4(s.piece.matrix).multiplyScalar(S);
            f.x=p.x; f.y=p.y; f.z=p.z; vertices.push_back(f);
        }
        const count=index ? index.count : pos.count;
        for (let i=0;i<count;i+=3) {
            for (let k=0;k<3;k++) tri.set_mIdx(k,index ? index.getX(i+k) : i+k);
            triangles.push_back(tri);
        }
        const materials=new J.PhysicsMaterialList(), shapeSettings=new J.MeshShapeSettings(vertices,triangles,materials);
        shapeSettings.Sanitize();
        const result=shapeSettings.Create();
        J.destroy(vertices); J.destroy(triangles); J.destroy(f); J.destroy(tri);
        if (result.HasError()) continue; // nothing with any area left after sanitising
        const moving=!!s.piece.joint;
        const create=new J.BodyCreationSettings(result.Get(),jr,jq,moving ? J.EMotionType_Kinematic : J.EMotionType_Static,NON_MOVING);
        create.mFriction=FRICTION;
        const body=bodies.CreateBody(create); J.destroy(create);
        bodies.AddBody(body.GetID(),J.EActivation_DontActivate);
        parts.push({solid:s,id:body.GetID(),moving,matrix:new T.Matrix4(),box:new T.Box3()});
    }

    // The floor under the drive wheels: no wire hangs below them.
    const ground=new T.Box3();
    for (const s of solids) if (!/odometry|encoder/i.test(s.piece.part.name)) ground.union(s.piece.box);
    if (!ground.isEmpty()) {
        const half=new J.Vec3(1e3,10,1e3), shape=new J.BoxShape(half,0);
        jr.Set(0,ground.min.y*S-10,0);
        const create=new J.BodyCreationSettings(shape,jr,jq,J.EMotionType_Static,NON_MOVING);
        create.mFriction=FRICTION;
        bodies.AddBody(bodies.CreateBody(create).GetID(),J.EActivation_DontActivate);
        J.destroy(create); J.destroy(half); jr.Set(0,0,0);
    }

    // Each span a rod: a vertex every SPACING along it, its two ends pinned.
    const vertex=new J.SoftBodySharedSettingsVertex(), f3=new J.Float3(0,0,0);
    for (const span of spans) {
        const {c,nodes,heavy,firm,fixedEnds}=span, last=nodes.length-1, shared=new J.SoftBodySharedSettings();
        nodes.forEach((i,k)=>{
            const at=laid(c,i);
            f3.x=at.x*S; f3.y=at.y*S; f3.z=at.z*S;
            vertex.mPosition=f3; vertex.mInvMass=k===0 || k===last ? 0 : heavy[k] ? LOAD_INV : 1;
            shared.mVertices.push_back(vertex);
        });
        for (let k=0;k<last;k++) shared.mRodStretchShearConstraints.push_back(new J.SoftBodySharedSettingsRodStretchShear(k,k+1,0));
        for (let k=0;k+1<last;k++) shared.mRodBendTwistConstraints.push_back(new J.SoftBodySharedSettingsRodBendTwist(k,k+1,
            firm[k+1]<TAPER ? RIGID*(BEND/RIGID)**(firm[k+1]/TAPER) : BEND));
        shared.CalculateRodProperties();
        const straight=new J.Quat(0,0,0,1);
        for (let k=0;k+1<last;k++) shared.mRodBendTwistConstraints.at(k).mOmega0=straight;
        J.destroy(straight);
        const reach=[0];
        for (let k=0;k<last;k++) {
            const rod=shared.mRodStretchShearConstraints.at(k);
            rod.mLength=rod.mLength*(1+(c.piece.wireSlack ?? SLACK));
            // the rod in a fixed terminal keeps the terminal's direction
            if ((k===0 && fixedEnds[0]) || (k===last-1 && fixedEnds[1])) rod.mInvMass=0;
            reach.push(reach[k]+rod.mLength);
        }
        // A long chain the solver can't keep its length in a few iterations: no vertex is ever further
        // from either held end than the cable between them (long range attachments).
        for (let k=1;k<last;k++) {
            shared.mLRAConstraints.push_back(new J.SoftBodySharedSettingsLRA(0,k,reach[k]));
            shared.mLRAConstraints.push_back(new J.SoftBodySharedSettingsLRA(last,k,reach[last]-reach[k]));
        }
        shared.Optimize();
        const create=new J.SoftBodyCreationSettings(shared,jr,jq,WIRE);
        create.mVertexRadius=(c.piece.cableRadius+PAD)*S; // padded so the curve drawn between vertices clears what they touch // a chain needs iterations to carry its length end to end: about one for every vertex and a third
        create.mNumIterations=Math.min(MAX_ITERATIONS,Math.max(ITERATIONS,Math.ceil(nodes.length*.75)));
        create.mLinearDamping=DAMPING; create.mFriction=FRICTION; create.mUpdatePosition=false; create.mAllowSleeping=false; // spans are put to sleep here, when truly still
        const body=bodies.CreateSoftBody(create); J.destroy(create);
        bodies.AddBody(body.GetID(),J.EActivation_Activate);
        span.id=body.GetID();
        span.motion=J.castObject(body.GetMotionProperties(),J.SoftBodyMotionProperties);
        // Optimize may reorder the vertices: find each node's again by where it was put
        span.order=nodes.map(i=>{
            let best=0, d=Infinity;
            for (let k=0;k<=last;k++) {
                const q=span.motion.GetVertex(k).mPosition, l=laid(c,i), e=(q.GetX()-l.x*S)**2+(q.GetY()-l.y*S)**2+(q.GetZ()-l.z*S)**2;
                if (e<d) {d=e;best=k;}
            }
            return best;
        });
        span.at=nodes.map(()=>v()); span.pins=[nodes[0],nodes[last]].map(i=>c.rest[i].clone()); span.awake=true;
    }
    J.destroy(vertex); J.destroy(f3);
    const free=new Map(cables.map(c=>[c,[]]));
    for (const span of spans) free.get(span.c).push(span);

    // Draws a span's nodes through its rod's vertices (m, chassis frame), Catmull-Rom between them.
    const a=v(), b=v(), d0=v(), d1=v();
    function read(span) {
        span.order.forEach((k,j)=>{ const q=span.motion.GetVertex(k).mPosition; span.at[j].set(q.GetX()/S,q.GetY()/S,q.GetZ()/S); });
        shape(span);
    }
    // Draws a span through its vertices as they are in span.at.
    function shape(span) {
        const {c,nodes,at}=span, last=nodes.length-1;
        for (let j=0;j<last;j++) {
            const i0=nodes[j], i1=nodes[j+1];
            a.copy(at[j]); b.copy(at[j+1]);
            d0.subVectors(at[j+1],at[Math.max(0,j-1)]).multiplyScalar(.5);
            d1.subVectors(at[Math.min(last,j+2)],at[j]).multiplyScalar(.5);
            for (let i=i0;i<i1;i++) {
                const t=(i-i0)/(i1-i0), t2=t*t, t3=t2*t;
                c.points[i].copy(a).multiplyScalar(2*t3-3*t2+1).addScaledVector(d0,t3-2*t2+t)
                    .addScaledVector(b,-2*t3+3*t2).addScaledVector(d1,t3-t2);
            }
        }
        c.points[nodes[last]].copy(at[last]);
        span.box.setFromPoints(at).expandByScalar(REACH+c.piece.cableRadius);
        // the curve between two vertices can cut a corner they wrap: lift what it cuts back onto the surface
        const r=c.piece.cableRadius, near=span.near ||= parts.filter(p=>p.solid.piece.box.intersectsBox(span.reach)).map(p=>p.solid);
        const inner=c.points.slice(nodes[0]+1,nodes[last]);
        surfaceGaps(inner,r,near).forEach((g,k)=>{ if (g) inner[k].addScaledVector(g.n.normalize(),r-g.d); });
    }
    function pin(span,k,to,dt) {
        const vtx=span.motion.GetVertex(span.order[k ? span.nodes.length-1 : 0]), from=span.pins[k];
        vtx.mPosition.Set(to.x*S,to.y*S,to.z*S);
        if (dt>0) vtx.mVelocity.Set((to.x-from.x)*S/dt,(to.y-from.y)*S/dt,(to.z-from.z)*S/dt);
        else vtx.mVelocity.Set(0,0,0);
        from.copy(to);
    }

    // Cables against each other. Jolt keeps soft bodies off solids but not off one another, so after it
    // steps, each rod's segments are pushed clear of the other rods and of every cable's held stretches
    // (the route where it is fastened) by their two radii. A pair already that close on the route (a
    // bundle laid together) is left as it was drawn.
    const simulated=new Map(cables.map(c=>[c,new Uint8Array(c.rest.length)]));
    for (const span of spans) for (let i=span.nodes[0]+1;i<span.nodes.at(-1);i++) simulated.get(span.c)[i]=1;
    const cell=(x,y,z)=>`${Math.floor(x/CELL)},${Math.floor(y/CELL)},${Math.floor(z/CELL)}`;
    // the held stretches' nodes by grid cell, near enough a span to matter; a cable posed again is re-filed
    const fixed=new Map(), filed=new Map(), near=new T.Box3();
    for (const span of spans) near.union(span.reach);
    function file(c) {
        for (const k of filed.get(c) || []) { const list=fixed.get(k); list.splice(list.findIndex(e=>e.c===c),1); }
        const keys=[], own=simulated.get(c);
        c.points.forEach((p,i)=>{
            if (own[i] || !near.containsPoint(p)) return;
            const k=cell(p.x,p.y,p.z);
            if (!fixed.has(k)) fixed.set(k,[]);
            fixed.get(k).push({c,i}); keys.push(k);
        });
        filed.set(c,keys);
    }
    let filedAll=false;
    const pa=v(), pb=v(), qa=v(), qb=v(), ca=v(), cb=v(), n=v(), e1=v(), e2=v(), rr=v();
    // closest points of segments p0p1 and q0q1 (Ericson 5.1.9): returns [s,t]
    function closest(p0,p1,q0,q1) {
        e1.subVectors(p1,p0); e2.subVectors(q1,q0); rr.subVectors(p0,q0);
        const a=e1.dot(e1), e=e2.dot(e2), f=e2.dot(rr);
        let s=0, t=0;
        if (a<1e-14 && e<1e-14) return [0,0];
        if (a<1e-14) t=T.MathUtils.clamp(f/e,0,1);
        else {
            const c=e1.dot(rr);
            if (e<1e-14) s=T.MathUtils.clamp(-c/a,0,1);
            else {
                const b=e1.dot(e2), den=a*e-b*b;
                s=den>1e-14 ? T.MathUtils.clamp((b*f-c*e)/den,0,1) : 0;
                t=(b*s+f)/e;
                if (t<0) { t=0; s=T.MathUtils.clamp(-c/a,0,1); }
                else if (t>1) { t=1; s=T.MathUtils.clamp((b-c)/a,0,1); }
            }
        }
        return [s,t];
    }
    function collide(posed) {
        if (!filedAll) { cables.forEach(file); filedAll=true; }
        else if (posed) for (const c of posed) file(c);
        // every rod segment of the spans, where it is now and on the route
        const segs=[], grid=new Map();
        for (const span of spans) {
            const {c,nodes,heavy,order,motion}=span, last=nodes.length-1, r=c.piece.cableRadius;
            const at=order.map(k=>{ const q=motion.GetVertex(k).mPosition; return v().set(q.GetX()/S,q.GetY()/S,q.GetZ()/S); });
            span.now=at;
            for (let j=0;j<last;j++) {
                const seg={id:segs.length,span,j,r,a:at[j],b:at[j+1],ra:laid(c,nodes[j]),rb:laid(c,nodes[j+1]),
                    ia:j===0 ? 0 : heavy[j] ? LOAD_INV : 1, ib:j+1===last ? 0 : heavy[j+1] ? LOAD_INV : 1};
                segs.push(seg);
                const lo=v().copy(seg.a).min(seg.b).subScalar(r), hi=v().copy(seg.a).max(seg.b).addScalar(r);
                for (let x=Math.floor(lo.x/CELL);x<=Math.floor(hi.x/CELL);x++)
                    for (let y=Math.floor(lo.y/CELL);y<=Math.floor(hi.y/CELL);y++)
                        for (let z=Math.floor(lo.z/CELL);z<=Math.floor(hi.z/CELL);z++) {
                            const k=`${x},${y},${z}`;
                            if (!grid.has(k)) grid.set(k,[]);
                            grid.get(k).push(seg);
                        }
            }
        }
        const touched=new Set(), seen=new Set();
        const push=(seg,s,amount,dir)=>{
            if (seg.ia) seg.a.addScaledVector(dir,amount*(1-s)*seg.ia);
            if (seg.ib) seg.b.addScaledVector(dir,amount*s*seg.ib);
            if (seg.ia || seg.ib) touched.add(seg.span);
        };
        for (const [k,list] of grid) {
            // rod against rod
            for (let x=0;x<list.length;x++) for (let y=x+1;y<list.length;y++) {
                const A=list[x], B=list[y];
                if (A.span===B.span && Math.abs(A.j-B.j)<2) continue; // neighbours on one rod share a vertex
                if (!A.span.awake && !B.span.awake) continue;
                const id=A.span===B.span ? null : A.id<B.id ? A.id*65536+B.id : B.id*65536+A.id;
                if (id) { if (seen.has(id)) continue; seen.add(id); }
                const reach=A.r+B.r, [s,t]=closest(A.a,A.b,B.a,B.b);
                ca.lerpVectors(A.a,A.b,s); cb.lerpVectors(B.a,B.b,t);
                const d=ca.distanceTo(cb);
                if (d>=reach) continue;
                // as laid on the route: already together, so leave them
                const [rs,rt]=closest(A.ra,A.rb,B.ra,B.rb);
                if (pa.lerpVectors(A.ra,A.rb,rs).distanceTo(pb.lerpVectors(B.ra,B.rb,rt))<reach) continue;
                const w=(1-s)**2*A.ia+s**2*A.ib+(1-t)**2*B.ia+t**2*B.ib;
                if (!w) continue;
                if (d>1e-9) n.subVectors(ca,cb).divideScalar(d); else n.set(0,1,0);
                const lambda=(reach-d)/w;
                push(A,s,lambda,n); push(B,t,-lambda,n);
            }
            // rod against the held stretches round it
            for (const {c,i} of fixed.get(k) || []) {
                const p=c.points[i], r=c.piece.cableRadius;
                for (const A of list) {
                    if (!A.span.awake && !posed?.has(c)) continue;
                    if (A.span.c===c && Math.abs(i-A.span.nodes[A.j])<3) continue;
                    const reach=A.r+r;
                    e1.subVectors(A.b,A.a);
                    const s=T.MathUtils.clamp(e1.lengthSq()>1e-14 ? qa.subVectors(p,A.a).dot(e1)/e1.lengthSq() : 0,0,1);
                    ca.lerpVectors(A.a,A.b,s);
                    const d=ca.distanceTo(p);
                    if (d>=reach) continue;
                    if (pa.lerpVectors(A.ra,A.rb,s).distanceTo(laid(c,i))<reach) continue;
                    const w=(1-s)**2*A.ia+s**2*A.ib;
                    if (!w) continue;
                    if (d>1e-9) n.subVectors(ca,p).divideScalar(d); else n.set(0,1,0);
                    push(A,s,(reach-d)/w,n);
                }
            }
        }
        // write the pushed vertices back, and stop them moving on into what they hit
        for (const span of touched) {
            span.order.forEach((k,j)=>{
                const vtx=span.motion.GetVertex(k), q=span.now[j], p=vtx.mPosition;
                const dx=q.x*S-p.GetX(), dy=q.y*S-p.GetY(), dz=q.z*S-p.GetZ(), len=Math.hypot(dx,dy,dz);
                if (len<1e-9) return;
                p.Set(q.x*S,q.y*S,q.z*S);
                const u=vtx.mVelocity, along=(u.GetX()*dx+u.GetY()*dy+u.GetZ()*dz)/len;
                if (along<0) u.Set(u.GetX()-along*dx/len,u.GetY()-along*dy/len,u.GetZ()-along*dz/len);
            });
            if (!span.awake) { bodies.ActivateBody(span.id); span.awake=true; }
        }
    }

    const position=v(), rotation=new T.Quaternion(), scale=v(), lastGravity=v(0,-9.81,0);
    let time=null, carry=0;
    // Steps the world to `now` (s). `kin(c)` is the pose of a cable's nodes as its fixings carry them,
    // `g` the gravity the chassis feels (m/s², its own frame). The held stretches follow `kin`; the rest
    // is simulated. Returns the cables whose nodes changed.
    function step(now,kin,g,posed) {
        const dt=time===null ? STEP : Math.min(Math.max(now-time,0),MAX_STEPS*STEP);
        time=now;
        const changed=new Set(), moved=[];
        // a cable re-posed by its fixings: its held stretches are where they put them
        for (const c of posed) {
            const k=kin(c);
            for (let i=0;i<k.length;i++) c.points[i].copy(k[i]);
            changed.add(c);
        }
        for (const part of parts) {
            if (!part.moving || part.matrix.equals(part.solid.matrix)) continue;
            part.matrix.copy(part.solid.matrix);
            part.matrix.decompose(position,rotation,scale);
            jr.Set(position.x*S,position.y*S,position.z*S); jq.Set(rotation.x,rotation.y,rotation.z,rotation.w);
            bodies.MoveKinematic(part.id,jr,jq,Math.max(dt,STEP));
            moved.push(part.box.copy(part.solid.box));
        }
        const tipped=g.distanceToSquared(lastGravity)>1e-4;
        if (tipped) { lastGravity.copy(g); jv.Set(g.x*S,g.y*S,g.z*S); system.SetGravity(jv); }
        for (const span of spans) {
            let wake=tipped || moved.some(box=>box.intersectsBox(span.box));
            if (posed.has(span.c)) {
                const k=kin(span.c), first=k[span.nodes[0]], last=k[span.nodes.at(-1)];
                if (first.distanceToSquared(span.pins[0])>PIN_MOVED**2) { pin(span,0,first,dt); wake=true; }
                if (last.distanceToSquared(span.pins[1])>PIN_MOVED**2) { pin(span,1,last,dt); wake=true; }
            }
            if (wake && !span.awake) { bodies.ActivateBody(span.id); span.awake=true; }
        }
        carry+=dt;
        let stepped=false;
        while (carry>=STEP-1e-9) { jolt.Step(STEP,1); carry-=STEP; stepped=true; }
        if (stepped) collide(posed);
        for (const span of spans) {
            if (!span.awake && !posed.has(span.c)) continue;
            read(span);
            changed.add(span.c);
            // a span at rest sleeps, and costs nothing, until a pin, a part or gravity moves it
            if (span.awake && (!bodies.IsActive(span.id) ||
                span.order.every(k=>span.motion.GetVertex(k).mVelocity.LengthSq()<(REST_SPEED*S)**2))) {
                bodies.DeactivateBody(span.id); span.awake=false;
            }
        }
        return changed;
    }
    // Every span back on its cable's pose, still (after an exploded view), and let it fall again.
    function reset(kin) {
        time=null; carry=0;
        for (const c of cables) { const k=kin(c); for (let i=0;i<k.length;i++) c.points[i].copy(k[i]); }
        for (const span of spans) {
            const k=kin(span.c);
            span.nodes.forEach((i,j)=>{
                const vtx=span.motion.GetVertex(span.order[j]);
                vtx.mPosition.Set(k[i].x*S,k[i].y*S,k[i].z*S); vtx.mVelocity.Set(0,0,0);
            });
            span.pins[0].copy(k[span.nodes[0]]); span.pins[1].copy(k[span.nodes.at(-1)]);
            bodies.ActivateBody(span.id); span.awake=true;
        }
    }
    // Lets every span fall into place before it is first drawn.
    function settle(kin) {
        reset(kin);
        // until every span is still, or SETTLE seconds of falling
        for (let t=0;t<SETTLE && spans.some(s=>s.awake);t+=STEP) {
            jolt.Step(STEP,1);
            collide();
            for (const span of spans) if (span.awake && t>.25 &&
                span.order.every(k=>span.motion.GetVertex(k).mVelocity.LengthSq()<(REST_SPEED*S/15)**2)) {
                bodies.DeactivateBody(span.id); span.awake=false;
            }
        }
        for (const span of spans) read(span);
    }
    return {step,reset,settle,spans,parts,dispose() { J.destroy(jolt); },get awake() { return spans.some(s=>s.awake); }};
}
