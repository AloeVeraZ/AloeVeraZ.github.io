// Run with Node 24+: node tools/check-cad-wires.mjs [model ...]
// Every cable (a mesh carrying userData.wire, from cad/wires.js) must clear:
//   the model's parts and the bought parts at rest (raycast along the centreline and four lines
//   offset by its radius; the last 6 mm at each end meet their terminal and are skipped);
//   every other cable;
//   everything that moves: each pose of the guided tour, each steering pod through a full turn
//   and each wheel through a full spin.
// Connector housings and tie mounts in the Wiring group must sit outside the model's solids too.
// Bought solids (userData.bought, from cad/bought-parts.js) must not be cut by the model either.
import {readFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';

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
const SKIP=6, f=v=>v.toArray().map(x=>(x*1000).toFixed(0)).join(',');
const {cadViewer}=await json('../portfolio-data.json');
const only=process.argv.slice(2);
let failures=0;
const fail=(...words)=>{ failures++; console.log('  ✗',...words); };
const rc=new T.Raycaster();
function firstHit(from,to,meshes) {
    const dir=to.clone().sub(from), len=dir.length();
    if (len<1e-9) return null;
    rc.set(from,dir.normalize()); rc.far=len;
    return rc.intersectObjects(meshes,false)[0];
}
const nameOf=o=>{ while (o && !o.userData.label && !o.name) o=o.parent; return o?.userData.label || o?.name; };

for (const quality of ['assembly','light']) for (const entry of cadViewer.models.filter(e=>!e.imported || e.drive)) {
    const {id,imported}=entry;
    if (only.length && !only.includes(id)) continue;
    const dir='models/2026-12-04/'+(id==='kiwi-pod' ? 'kiwi-v2' : id)+'/';
    const gltf=await glb(imported ? dir+quality+'.glb' : 'models/'+(quality==='light' ? 'software/' : '')+id+'.glb');
    const plate=id==='kiwi-v2' ? await glb('models/2026-12-04/kiwi-plate/assembly.glb') :
        id==='kiwi-v1' && quality==='light' ? await glb('models/2026-12-04/kiwi-v1-deck.glb') : null;
    const {root,parts,batches}=readAssembly(gltf,entry,plate);
    const joints=imported && entry.drive ? (await json(dir+'joints.json')).slice(0,id==='kiwi-pod' ? 1 : undefined) : [];
    const simulation=!imported ? createSimulation(id,batches,root.box,new T.Scene()) :
        entry.drive ? createImportedSimulation(id,joints,batches,root.box,new T.Scene(),parts) : null;
    gltf.scene.updateMatrixWorld(true);

    const wires=[], solids=[], model=[], housings=[], poses=new Set();
    const sinks=m=>m.material.metalness>.5 || m.geometry.type==='RingGeometry' || m.geometry.type==='TorusGeometry' ||
        (m.geometry.type==='BoxGeometry' && m.geometry.parameters.depth>.0135 && m.geometry.parameters.width<.0025); // a Dupont socket
    gltf.scene.traverse(node=>{
        if (!node.isMesh) return;
        let owner=node; while (owner && !owner.userData.label) owner=owner.parent;
        // Kiwi V2's tracking pods also come in the vendor's extension and retraction poses, which the
        // viewer leaves out; cables keep clear of them (the arms' full swing), a pod's own plug can't.
        for (let o=node; o; o=o.parent) if (/^3110-0001-0002_.*FULL_(EXTENSION|RETRACTION)/.test(o.name)) poses.add(node);
        if (node.userData.wire) wires.push(node);
        else if (owner?.userData.label==='Wiring') { if (!sinks(node)) housings.push(node); }
        else { model.push(node); if (owner?.userData.bought) solids.push(node); }
    });
    console.log(`${id} (${quality}): ${wires.length} cables, ${housings.length} housings, ${solids.length} bought solids`);
    if (!wires.length && !solids.length) continue;
    const printed=model.filter(m=>!solids.includes(m));

    // Kiwi V2's power switch: seated in the round pocket above the Control Hub (body the pocket's
    // diameter, within 0.1 mm; flange on the face), the battery's red lead on its lower tab, its
    // upper tab through a red wire to the hub's XT30 positive, the battery's black to the negative.
    if (id==='kiwi-v2') {
        const body=solids.find(m=>m.userData.switchBody);
        if (!body) fail('Kiwi V2 has no power switch seated in the pocket above the Control Hub');
        else {
            const {radius}=body.userData.switchBody, origin=body.getWorldPosition(new T.Vector3());
            const out=new T.Vector3(0,1,0).transformDirection(body.matrixWorld), u=new T.Vector3(1,0,0).transformDirection(body.matrixWorld), s=out.clone().cross(u);
            const ring=(r,a)=>{
                rc.set(origin.clone().addScaledVector(out,.06).addScaledVector(u,r*Math.cos(a)/1000).addScaledVector(s,r*Math.sin(a)/1000),out.clone().negate());
                rc.far=.2;
                return rc.intersectObjects(printed,false)[0];
            };
            // the pocket's wall radius where the ring is whole (the keyway opens on the +x side), by bisection
            // (the light model's decimated wall has a lopsided blob there, not a round pocket: its fit is judged on the full model)
            const walls=[], faces=[];
            for (let a=Math.PI/2;quality==='assembly' && a<=Math.PI*1.5+1e-6;a+=Math.PI/18) {
                let lo=5, hi=14;
                for (let k=0;k<30;k++) { const mid=(lo+hi)/2; if (ring(mid,a)) hi=mid; else lo=mid; }
                walls.push(hi);
                const face=ring(radius+1.2,a);
                if (face) faces.push(face.point.clone().sub(origin).dot(out)*1000);
            }
            const pocket=walls.sort((p,q)=>p-q)[walls.length>>1] ?? radius, gap=Math.max(0,...faces.map(Math.abs));
            if (quality==='assembly') console.log(`  switch body Ø${(2*radius).toFixed(2)} mm in a Ø${(2*pocket).toFixed(2)} mm pocket; flange off the face by ${gap.toFixed(3)} mm`);
            if (Math.abs(radius-pocket)>.1) fail('the switch body (radius',radius,'mm) is not within 0.1 mm of the pocket wall (radius',pocket.toFixed(2),'mm)');
            if (quality==='assembly' && (!faces.length || gap>.05)) fail('the switch flange is not flat on the pocket face (off by',gap.toFixed(3),'mm)');
            // wires: red from the battery to the lower tab; the upper tab's red to the hub's positive; black to its negative
            const leads=[]; gltf.scene.traverse(n=>{ if (n.userData.switchLead!==undefined) leads[n.userData.switchLead]=n.getWorldPosition(new T.Vector3()).multiplyScalar(1000); });
            const ends=wires.map(m=>{ const c=m.geometry.parameters.path; return {color:m.material.color.getHex(),p:[c.getPointAt(0),c.getPointAt(1)].map(p=>p.applyMatrix4(m.matrixWorld).multiplyScalar(1000))}; });
            const passes=[]; gltf.scene.traverse(n=>{ for (const pair of n.userData.passes||[]) passes.push(pair.map(p=>new T.Vector3(...p))); });
            const RED=0xb3261e, BLACK=0x333438, BATTERY=new T.Vector3(58,60.5,34), POSITIVE=new T.Vector3(63,46,0), NEGATIVE=new T.Vector3(63,51,0); // the pins of the XT30 seated in the hub (kiwi-v2.js SEAT)
            // follow `color` conductors from `from` until one ends within 5 mm of `to` (a wire's end sits inside its crimp, up to 4 mm in)
            const reaches=(color,from,to)=>{
                const seen=new Set(), queue=[from];
                while (queue.length) {
                    const at=queue.pop();
                    if (at.distanceTo(to)<5) return true;
                    // through the fuse holder and the mated XT30s the circuit goes on (the wiring lists where)
                    for (const [p,q] of passes) for (const [a,b] of [[p,q],[q,p]]) if (a.distanceTo(at)<5) queue.push(b);
                    ends.forEach((e,i)=>{ if (e.color!==color || seen.has(i)) return;
                        const k=e.p.findIndex(p=>p.distanceTo(at)<5); if (k<0) return; seen.add(i); queue.push(e.p[1-k]); });
                }
                return false;
            };
            if (!leads[0] || !leads[1]) fail('the power switch has no marked terminals');
            else {
                if (!reaches(RED,BATTERY,leads[0])) fail('the battery\'s red lead does not reach the switch\'s first terminal');
                if (!reaches(RED,leads[1],POSITIVE)) fail('the switch\'s second terminal does not reach the hub\'s battery positive');
                if (!reaches(BLACK,BATTERY,NEGATIVE)) fail('the battery\'s black lead does not reach the hub\'s battery negative');
                if (reaches(RED,BATTERY,POSITIVE)) fail('the battery\'s red still reaches the hub without going through the switch');
            }
        }
    }

    // Centreline samples, every millimetre.
    const lines=wires.map(w=>{
        const curve=w.geometry.parameters.path, n=Math.max(2,Math.ceil(curve.getLength()*1000));
        return {r:w.userData.wire.radius,supports:(w.userData.wire.supports||[]).map(({at,taut})=>({at:new T.Vector3(...at).multiplyScalar(.001).applyMatrix4(w.matrixWorld),taut})),points:curve.getSpacedPoints(n).map(p=>p.clone().applyMatrix4(w.matrixWorld))};
    });
    // No cable may hang lower than the wheels' own bottoms: its lowest point (centreline less its
    // radius) stays FLOOR_MARGIN mm above the lowest tread or roller, so none drags near the floor.
    const FLOOR_MARGIN=15;
    const treadY=Math.min(...model.filter(m=>{ for (let o=m; o; o=o.parent) if (/^(Tread|RollerTire)/.test(o.name)) return true; })
        .map(m=>new T.Box3().setFromObject(m).min.y*1000));
    if (lines.length && Number.isFinite(treadY)) {
        const low=Math.min(...lines.map(({r,points})=>Math.min(...points.map(p=>p.y*1000))-r));
        console.log(`  lowest wire ${low.toFixed(1)} mm, lowest wheel ${treadY.toFixed(1)} mm`);
        if (low<treadY+FLOOR_MARGIN) fail('a cable reaches',low.toFixed(1),'mm; the wheels bottom at',treadY.toFixed(1),'and cables must stay',FLOOR_MARGIN,'mm above');
    }
    // Bend radius: the turn between consecutive 1 mm steps along each cable gives its radius there
    // (1 mm / turn); no cable bends tighter than MIN_BEND times its own radius. The last SKIP mm at
    // each end enter their connector and are left out.
    const MIN_BEND=2.5; let tightest=Infinity;
    for (const {r,points} of lines) {
        let worst=Infinity, at;
        for (let i=SKIP;i<points.length-2-SKIP;i++) {
            const a=points[i+1].clone().sub(points[i]), b=points[i+2].clone().sub(points[i+1]);
            const turn=a.angleTo(b), radius=turn>1e-6 ? (a.length()+b.length())*500/turn/1 : Infinity; // mm
            if (radius/r<worst) { worst=radius/r; at=points[i+1]; }
        }
        tightest=Math.min(tightest,worst*r);
        if (worst<MIN_BEND) fail('cable from',f(points[0]),'bends to',(worst*r).toFixed(1),'mm radius at',f(at),'(under',MIN_BEND,'x its',r,'mm radius)');
    }
    console.log('  tightest bend radius',Number.isFinite(tightest) ? tightest.toFixed(1) : '-','mm');
    // Gravity: a free span of more than FREE mm between two supports (terminal, tie, clip) must hang
    // below the straight line between them, or lie on a part, else it floats. A mostly vertical span
    // may hang straight. "Lies on a part" is a part within the cable's radius + 2 mm under a point
    // in the middle half of the span.
    const FREE=60, SAG=.015, REST=2;
    for (const {r,points,supports} of lines) for (let k=0;k<supports.length-1;k++) {
        const a=supports[k].at, b=supports[k+1].at, span=a.distanceTo(b)*1000;
        if (span<=FREE || Math.hypot(a.x-b.x,a.z-b.z)*1000<.3*span) continue;
        const near=p=>{ let best=0; points.forEach((q,i)=>{ if (q.distanceTo(p)<points[best].distanceTo(p)) best=i; }); return best; };
        const ia=near(a), ib=near(b), lo=Math.min(ia,ib), hi=Math.max(ia,ib), mid=points[(lo+hi)>>1];
        if (mid.y*1000<=(a.y+b.y)*500-SAG*span) continue;
        let rests=false;
        for (let i=lo+Math.floor((hi-lo)/4);i<=hi-Math.floor((hi-lo)/4) && !rests;i+=2)
            rests=!!firstHit(points[i],points[i].clone().add(new T.Vector3(0,-(r+REST)/1000,0)),model);
        if (!rests) fail('cable from',f(points[0]),'floats: its',span.toFixed(0),'mm span from',f(a),'to',f(b),'sags',((a.y+b.y)*500-mid.y*1000).toFixed(1),'mm and touches nothing');
    }
    if (process.env.QUICK) continue;
    // A pod's own cable rides with it near its plug: within the pod's travel between poses (14 mm)
    // of an end on a pod, it is checked against the pose the viewer shows.
    const poseBoxes=[...poses].map(m=>new T.Box3().setFromObject(m)), shown=model.filter(m=>!poses.has(m));
    const onPod=p=>poseBoxes.some(b=>b.distanceToPoint(p)<.002), TRAVEL=14;
    for (const {r,points} of lines) {
        const hits=new Set(), rides=[onPod(points[0]),onPod(points.at(-1))];
        for (let i=SKIP;i<points.length-1-SKIP;i++) {
            const against=rides[0] && i<TRAVEL || rides[1] && i>points.length-1-TRAVEL ? shown : model;
            const a=points[i], b=points[i+1], along=b.clone().sub(a).normalize();
            const u=new T.Vector3(0,1,0).cross(along); if (u.lengthSq()<1e-6) u.set(1,0,0); u.normalize();
            const v=along.clone().cross(u);
            for (const [p,q] of [[0,0],[1,0],[-1,0],[0,1],[0,-1]]) {
                const o=u.clone().multiplyScalar(p*r/1000).addScaledVector(v,q*r/1000);
                const hit=firstHit(a.clone().add(o),b.clone().add(o),against);
                if (hit) hits.add(nameOf(hit.object)+' @'+f(hit.point));
            }
        }
        if (hits.size) fail('cable from',f(points[0]),'runs into',[...hits].slice(0,3).join(' | '));
    }
    for (let i=0;i<lines.length;i++) for (let j=i+1;j<lines.length;j++) {
        const A=lines[i], B=lines[j];
        let worst=Infinity, at;
        for (let a=SKIP;a<A.points.length-SKIP;a++) for (let b=SKIP;b<B.points.length-SKIP;b++) {
            const d=A.points[a].distanceTo(B.points[b])*1000-A.r-B.r;
            if (d<worst) { worst=d; at=A.points[a]; }
        }
        if (worst<0) fail('cables from',f(A.points[0]),'and',f(B.points[0]),'touch at',f(at),'by',(-worst).toFixed(1),'mm');
    }
    // A box mesh, shrunk by `shrink` (m), crossed by a 5 x 5 grid of lines along each axis.
    function boxHit(m,shrink,against) {
        m.geometry.computeBoundingBox();
        const b=m.geometry.boundingBox.clone().expandByScalar(-shrink), size=b.getSize(new T.Vector3());
        if (b.isEmpty()) return null;
        let hit;
        for (let ax=0;ax<3 && !hit;ax++) for (let i=0;i<5 && !hit;i++) for (let j=0;j<5 && !hit;j++) {
            const u=(ax+1)%3, v=(ax+2)%3, o=b.min.clone();
            o.setComponent(u,b.min.getComponent(u)+size.getComponent(u)*i/4);
            o.setComponent(v,b.min.getComponent(v)+size.getComponent(v)*j/4);
            const e=o.clone(); e.setComponent(ax,b.max.getComponent(ax));
            hit=firstHit(o.applyMatrix4(m.matrixWorld),e.applyMatrix4(m.matrixWorld),against);
        }
        return hit;
    }
    for (const m of solids) {
        if (m.geometry.type==='PlaneGeometry') continue;
        if (quality==='light' && /^(Power switch|REV 12V)/.test(nameOf(m))) continue; // the light model's decimated holder
        // A cylinder's box corners lie outside it: shrink the box to the cylinder's inscribed square.
        if (m.userData.checkBoxes) { // a part with rounded corners: its inner boxes stand for it
            for (const [x0,y0,z0,x1,y1,z1] of m.userData.checkBoxes) {
                const inner=new T.Mesh(new T.BoxGeometry((x1-x0)/1000,(y1-y0)/1000,(z1-z0)/1000));
                inner.matrixWorld.copy(m.matrixWorld).multiply(new T.Matrix4().makeTranslation((x0+x1)/2000,(y0+y1)/2000,(z0+z1)/2000));
                const hit=boxHit(inner,.0002,printed);
                if (hit) fail(nameOf(m),'is cut by',hit.object.name,'@',f(hit.point));
            }
            continue;
        }
        const hit=boxHit(m,m.geometry.type==='CylinderGeometry' ? Math.max(.0002,.32*m.geometry.parameters.radiusTop) : .0002,printed);
        if (hit) fail(nameOf(m),'is cut by',hit.object.name,'@',f(hit.point));
    }
    // Connector housings and tie mounts (the Wiring group's solid blocks and sleeves) must sit
    // outside every solid of the model, bought parts included: a plug may meet its port's opening
    // face (the box is shrunk by 0.3 mm, as a cable's ends are let off), never go into it, except
    // the part it plugs into (its connectorOwner): there it is seated in a port the CAD models solid. Pieces
    // made to go into something are left out: tinned metal (ferrule barrels, ring lugs, USB shells)
    // and Dupont sockets, which slide down over their header pins; so are zip-tie bands (a ring's box
    // is not the ring) and, as obstacles, header pins modelled as their own thin pieces, which go
    // into a plug as they do in life.
    const sized=new T.Box3(), size=new T.Vector3();
    const pinless=model.filter(m=>{ const [,b]=sized.setFromObject(m).getSize(size).toArray().sort((p,q)=>p-q); return b>.001 && !poses.has(m); });
    const within=(m,name)=>{ for (let o=m; o; o=o.parent) if (o.name===name || o.userData.label===name) return true; return false; };
    for (const m of housings) {
        let owner=null; for (let o=m; o && !owner; o=o.parent) owner=o.userData.connectorOwner;
        const hit=boxHit(m,.0003,owner ? pinless.filter(p=>!within(p,owner)) : pinless);
        if (hit) fail(m.geometry.boundingBox.getSize(new T.Vector3()).toArray().map(x=>+(x*1000).toFixed(1)).join(' x '),'mm housing at',
            f(m.getWorldPosition(new T.Vector3())),'goes into',nameOf(hit.object),'@',f(hit.point));
    }

    if (!simulation) continue;
    // Moving pieces and the turning joints each one hangs from (mount joints only translate, for the explode).
    const moving=[];
    for (const batch of batches.values()) for (const piece of batch.pieces) {
        if (!piece.joint?.axis) continue;
        const chain=[]; for (let j=piece.joint; j; j=j.parent) if (j.axis) chain.unshift(j);
        moving.push({piece,inverse:new T.Matrix4(),pivot:chain.find(j=>Math.abs(j.axis.y)>.9) || chain.at(-1)});
    }
    const samples=lines.flatMap(({r,points})=>points.slice(3,-3).map(p=>({p,r:r/1000})));
    const clash=new Set();
    // The guided tour, every quarter second.
    const local=new T.Vector3();
    for (let t=0;t<=simulation.duration;t+=.25) {
        simulation.sample(t);
        for (const m of moving) m.inverse.copy(m.piece.joint.matrix).invert();
        for (const {piece:{box,part},inverse} of moving) for (const {p,r} of samples) {
            local.copy(p).applyMatrix4(inverse);
            if (local.x>box.min.x-r && local.x<box.max.x+r && local.y>box.min.y-r && local.y<box.max.y+r && local.z>box.min.z-r && local.z<box.max.z+r)
                clash.add(part.name+' at '+t.toFixed(2)+' s @'+f(p));
        }
    }
    // Swept bodies: a pod's parts turned a full circle about its steering axis, a wheel's about its axle;
    // a hinge that only swings part of a turn in the tour (the mecanum pods) is covered by the tour's samples.
    for (const {piece,pivot} of moving) {
        if ((pivot.reach||0)<Math.PI) continue;
        const axis=pivot.axis.clone().normalize(), along=c=>c.clone().sub(pivot.origin).dot(axis);
        const radial=c=>c.clone().sub(pivot.origin).addScaledVector(axis,-along(c)).length();
        const b=piece.box, corners=[0,1,2,3,4,5,6,7].map(k=>new T.Vector3(k&1?b.max.x:b.min.x,k&2?b.max.y:b.min.y,k&4?b.max.z:b.min.z));
        const reach=Math.max(...corners.map(radial)), lo=Math.min(...corners.map(along)), hi=Math.max(...corners.map(along));
        for (const {p,r} of samples) {
            const s=along(p);
            if (s>lo-r && s<hi+r && radial(p)<reach+r) clash.add(piece.part.name+' turning @'+f(p));
        }
    }
    simulation.reset();
    if (clash.size) fail(clash.size,'cable points inside moving parts, e.g.',[...clash].slice(0,4).join(' | '));
}
console.log(failures ? failures+' problems' : 'cable checks passed');
process.exitCode=failures ? 1 : 0;
