import * as T from 'three';
import {cableColliders,placeColliders,repelCable} from './cable-contact.js';
import {createWireDynamics} from './wire-dynamics.js';
import {loadJolt,createWirePhysics} from './wire-physics.js';

const v=()=>new T.Vector3();
function assembly(part,model) {
    const path=[];
    while(part?.name) {path.unshift(part);part=part.parent;}
    if(model==='kiwi-pod') return path[2] || path[1] || path[0];
    if(model==='swerve') return path.find(p=>/^(Motor to wheel|Pod Rotation|Motor to 2 gear|Wheel Shaft|Bevel shaft)/i.test(p.name)) || path[1] || path[0];
    if(/^(Mechanum|Swerve)$/i.test(path[1]?.name)) return path[2] || path[1];
    return path[1] || path[0];
}

// physics: settle the cables once in Jolt as it loads (onReady is told when they have), then hold them.
export function assemblyMotion(model,batches,followers,bounds,{physics:usePhysics=false,onReady}={}) {
    const solids=cableColliders(batches), groups=new Map(), cables=[], connectors=[], identity=new T.Matrix4();
    const middle=bounds.getCenter(v()), span=bounds.getSize(v()).length();
    const chassis=model==='swechanum' || model==='mecanum';
    // Swechanum's leads stay where they are routed, unsimulated, as its pods lift out from among them:
    // bent after the pods they only clumped and cut through the rails.
    const held=model==='swechanum';
    if(held) { usePhysics=false; for(const f of followers) if(f.flex) f.held=true; }
    const frame={};
    for(const {piece} of solids) {
        let group=assembly(piece.part,model);
        // Keep the wheel, fork, bearings and shaft together on the steering carrier.
        if(model==='swerve') for(let j=piece.joint;j;j=j.parent)
            if(j===(piece.steerModule || piece.spinModule)?.steer) group=j;
        const station=piece.spinModule || piece.steerModule;
        // (The differential pod comes apart as before: its gears' joints only turn them.)
        if(station && !chassis && !['swerve','gobilda-swerve','diffy-swerve'].includes(model)) {
            // A wired motor can stay on its mount while its complete wheel or steering carrier lifts off.
            const carrier=station.steer || station.wheel || station.axle;
            for(let j=piece.joint;j;j=j.parent) if(j===carrier) group=carrier;
        }
        if(chassis) {
            group=frame;
            for(let j=piece.joint;j;j=j.parent) if(j.extraction) {group=j;break;}
        }
        if(!groups.has(group)) groups.set(group,{box:new T.Box3(),offset:v()});
        piece.assembly=groups.get(group);piece.assembly.box.union(piece.box);
    }
    for(const [key,group] of groups) {
        if(chassis) {
            if(key.extraction) group.offset.copy(key.extraction);
            continue;
        }
        group.box.getCenter(group.offset).sub(middle);
        if(group.offset.length()<span*.025) group.offset.set(0,1,0);
        group.offset.normalize().multiplyScalar(span*.22);
    }
    function nearest(point) {
        let best, distance=Infinity;
        for(const {piece} of solids) {
            const d=piece.box.distanceToPoint(point);
            if(d<distance) {best=piece;distance=d;}
        }
        return best;
    }
    const byPiece=new Map(followers.map(f=>[f.piece,f]));
    const local=v();
    for(const {pieces,geometry} of batches.values()) for(const piece of pieces) {
        if(!piece.wiring) continue;
        const params=geometry.parameters, part=nearest(piece.box.getCenter(local));
        piece.assembly=part?.assembly;
        if(!piece.cableRadius || !params?.path) {
            connectors.push(piece);
            continue;
        }
        const rest=params.path.getSpacedPoints(params.tubularSegments).map(p=>p.applyMatrix4(piece.matrix));
        cables.push({piece,geometry,rest,first:nearest(rest[0]),last:nearest(rest.at(-1)),motor:byPiece.get(piece),
            original:geometry.attributes.position.array.slice(),points:rest.map(p=>p.clone()),previous:rest.map(p=>p.clone()),
            lengths:rest.slice(1).map((p,i)=>p.distanceTo(rest[i])),inverse:piece.matrix.clone().invert()});
    }
    const wires=createWireDynamics(cables,bounds,solids);
    // Jolt drops every wire once, as the model loads: each hangs where its weight and its fixings put it,
    // and that is its shape from then on (c.base). The wires don't move on their own after that; they go
    // only where what they're plugged into goes, so nothing is simulated while the drive runs. Until
    // Jolt is in (or where WebAssembly is missing) they keep their routed shape.
    const ready=usePhysics && cables.length ? loadJolt().then(J=>{
        for(const c of cables) kin(c);
        const physics=createWirePhysics(J,cables,solids);
        physics.settle(kin);
        physics.dispose();
        // a wire the solver lost (nowhere near where it is held) keeps the shape it is held in; one with a
        // weight riding on it (the Kiwi's fuse holder) swings much further as it hangs, and keeps that
        for(const c of cables) if(c.points.some((p,i)=>!(p.distanceToSquared(c.kin[i])<(c.loads ? .15 : .05)**2))) c.points.forEach((p,i)=>p.copy(c.kin[i]));
        // kept in the route's own frame (the sag, and the pull into its ties, on top of it), since what it
        // is fixed to poses it from there
        for(const c of cables) { const carried=physicsPose(c,c.rest.map(p=>p.clone())); c.base=c.points.map((p,i)=>p.clone().sub(carried[i]).add(c.rest[i])); poseInto(c,c.points,0); draw(c); }
        onReady?.();
    }).catch(error=>{ console.warn('Cable physics unavailable:',error); }) : Promise.resolve();
    // Socket and plug housings share their hardware transform. Pin nearby cable ends to it too.
    for(const piece of connectors) if(piece.connectorOwner) {
        const parent=solids.find(({piece:p})=>{
            for(let part=p.part;part;part=part.parent) if(part===piece.connectorOwner) return true;
            return false;
        })?.piece;
        if(!parent) continue;
        piece.assembly=parent.assembly;piece.joint=parent.joint;
        for(const cable of cables) {
            if(piece.box.distanceToPoint(cable.rest[0])<.0004) cable.first=parent;
            if(piece.box.distanceToPoint(cable.rest.at(-1))<.0004) cable.last=parent;
        }
    }
    for(const piece of connectors) {
        if(piece.connectorOwner || piece.tie) continue; // a tie is fastened to the frame: the wires go where it holds them, not it where they hang
        const follower=byPiece.get(piece);
        if(follower && follower.station===undefined) {
            const lead=cables.find(c=>c.motor?.motor===follower.motor);
            if(lead) piece.assembly=lead.first.assembly;
            continue;
        }
        const anchor=piece.connectorCenter || piece.box.getCenter(local);
        let best=.014**2;
        for(const cable of cables) for(let i=0;i<cable.rest.length;i++) {
            const d=cable.rest[i].distanceToSquared(anchor);
            if(d<best) {best=d;piece.harness={cable,i};}
        }
    }
    // Whatever rides on a cable (an inline fuse holder) weighs it there, along its own length; anything
    // else on one (a plug, a bullet joint, a tie) holds it there, so the wire stays in it as the rest hangs.
    for(const piece of connectors) if(piece.harness) {
        const {cable,i}=piece.harness, loads=piece.rides ? (cable.loads ||= new Map()) : (cable.pins ||= new Map());
        if(!loads.has(i)) loads.set(i,new T.Box3());
        loads.get(i).union(piece.box);
    }
    // Attach detached belts, rollers, and hardware classified by the drive solver to their station.
    const modules=new Map();
    for(const {piece} of solids) {
        const station=piece.spinModule || piece.steerModule || piece.pivotModule;
        if(station && /^(New Moduel v1|Omni wheel better)/i.test(assembly(piece.part,model)?.name))
            modules.set(station,piece.assembly);
    }
    for(const {piece} of solids) {
        const station=piece.spinModule || piece.steerModule || piece.pivotModule;
        if(modules.has(station) && /^(Roller|Drive belt)/i.test(assembly(piece.part,model)?.name)) piece.assembly=modules.get(station);
    }
    // Explode the free mechanical assemblies around the still-connected harness.
    for(const cable of cables) {
        cable.first.assembly.offset.set(0,0,0);
        cable.last.assembly.offset.set(0,0,0);
    }
    for(const piece of connectors) if(piece.connectorOwner) piece.assembly.offset.set(0,0,0);
    // Test each straight extraction once. Keep a mechanical assembly seated if its path
    // would drag a connected lead through it.
    let clearanceChecked=false;
    function checkExtraction() {
        for(const s of solids) {
            const delta=s.piece.assembly.offset;
            if(!delta.lengthSq()) continue;
            s.matrix.makeTranslation(delta);
            s.inverse.copy(s.matrix).invert();
            s.prior.identity();
            s.swept=s.piece.box.clone().translate(delta).union(s.piece.box);
            for(const c of cables) {
                if(!s.swept.intersectsBox(c.piece.box)) continue;
                const trial=c.rest.map(p=>p.clone());
                repelCable(trial,c.rest,c.piece.cableRadius,[s]);
                if(trial.some((p,i)=>p.distanceToSquared(c.rest[i])>1e-12)) {
                    delta.set(0,0,0);
                    break;
                }
            }
            s.inverse.identity();
        }
        clearanceChecked=true;
    }
    let fraction=0,lastFraction=0;
    function transform(piece,out) {
        if(piece.harness) {
            const {cable,i}=piece.harness, n=cable.rest.length-1, a=Math.max(0,i-1), b=Math.min(n,i+1);
            direction.subVectors(cable.rest[b],cable.rest[a]).normalize();
            tangent.subVectors(cable.points[b],cable.points[a]).normalize();
            turn.setFromUnitVectors(direction,tangent);
            return out.makeRotationFromQuaternion(turn).setPosition(point.copy(cable.rest[i]).applyQuaternion(turn).negate().add(cable.points[i]));
        }
        if(fraction && piece.assembly) return out.makeTranslation(local.copy(piece.assembly.offset).multiplyScalar(fraction));
        return out.copy(piece.joint?.matrix || identity);
    }
    const direction=v(), tangent=v(), turn=new T.Quaternion(), point=v(), centre=v();
    // Where a cable's nodes are carried by what they're fixed to: its ends' parts, or its motor's lead
    // pose (bent from the route, so the droop it settled with is carried along on top).
    const sag=v();
    function poseInto(c,out,value) {
        const {rest}=c, base=c.base || rest, n=rest.length-1;
        for(let i=0;i<=n;i++) {
            if(value) out[i].copy(base[i]);
            else if(held) out[i].copy(base[i]);
            else if(c.motor?.posed) out[i].copy(c.motor.posed[i]).add(sag.subVectors(base[i],rest[i]));
            else {
                const first=c.first.joint?.matrix || identity, last=c.last.joint?.matrix || identity;
                out[i].copy(base[i]).applyMatrix4(first).lerp(point.copy(base[i]).applyMatrix4(last),T.MathUtils.smoothstep(i/n,0,1));
            }
        }
        return out;
    }
    // As Jolt drops them, a motor's lead is held by the motor at its plug's boot (BOOT of it, rigid) and
    // is fixed to the chassis beyond: Jolt bends it in between, so the lead pose above is not used.
    const BOOT=.006;
    function physicsPose(c,out) {
        if(!c.motor) return poseInto(c,out,0);
        const m=c.motor.joint?.matrix || identity;
        let along=0;
        // through the first node at BOOT, which wire-physics.js pins as the boot's end
        for(let i=0;i<out.length;i++) { const before=along; if(i) along+=c.lengths[i-1]; out[i].copy(c.rest[i]); if(before<BOOT) out[i].applyMatrix4(m); }
        return out;
    }
    // Where a tie squeezes a cable into its bundle (wiring/index.js), the cable is drawn in to that
    // point, easing over CINCH either side, before it settles.
    const CINCH=.025;
    function cinch(c,out) {
        if(!c.piece.wireCinch) return out;
        const along=[0]; c.lengths.forEach(l=>along.push(along.at(-1)+l));
        const pulls=[];
        for(const at of c.piece.wireCinch) {
            const p=new T.Vector3(...at).multiplyScalar(.001).applyMatrix4(c.piece.matrix);
            let i=0, d=Infinity;
            c.rest.forEach((q,k)=>{ const e=q.distanceToSquared(p); if(e<d) {d=e;i=k;} });
            if(d>.02**2) continue;
            const by=p.clone().sub(out[i]), same=pulls.find(q=>q.i===i);
            if(same) same.by.add(by).multiplyScalar(.5); else pulls.push({i,by}); // two ties on one node meet halfway
        }
        // each tie's pull is whole at its own node; between two ties nearer than twice CINCH it blends
        // from one to the other, elsewhere it fades out over CINCH
        pulls.sort((a,b)=>a.i-b.i);
        const ease=x=>T.MathUtils.smootherstep(x,0,1);
        along.forEach((l,k)=>{
            const b=pulls.findIndex(p=>p.i>=k), A=pulls[b<0 ? pulls.length-1 : b-1], B=b<0 ? null : pulls[b];
            if(A && B && along[B.i]-along[A.i]<2*CINCH && along[B.i]>along[A.i]) out[k].add(A.by.clone().lerp(B.by,ease((l-along[A.i])/(along[B.i]-along[A.i]))));
            else {
                if(A) out[k].addScaledVector(A.by,ease(1-(l-along[A.i])/CINCH));
                if(B) out[k].addScaledVector(B.by,ease(1-(along[B.i]-l)/CINCH));
            }
        });
        return out;
    }
    const kin=c=>c.kin ||= cinch(c,physicsPose(c,c.rest.map(p=>p.clone())));
    function update(value,live) {
        fraction=value;
        if(value && !clearanceChecked) checkExtraction();
        placeColliders(solids,transform);
        const moving=solids.some(s=>!s.matrix.equals(s.previousMatrix || identity));
        // the wires don't swing: they are posed by what they're fixed to, nothing more
        const swinging=wires.begin(null);
        if(!moving && value===lastFraction && !swinging) return;
        for(const s of solids) (s.previousMatrix ||= new T.Matrix4()).copy(s.matrix);
        const assembled=!value && solids.every(s=>s.matrix.equals(identity));
        const restatic=moving || value!==lastFraction;
        for(const c of cables) {
            const {piece,points,previous}=c, n=points.length-1;
            if(restatic) poseInto(c,points,value);
            let posed=true; // false when only the swing changed
            if(wires.live && (restatic || !c.stat)) posed=wires.keep(c);
            else if(wires.live) posed=false;
            // a cable whose swing has not changed enough to show costs nothing
            if(!wires.step(c) && !restatic) continue;
            wires.offset(c,restatic);
            const envelope=new T.Box3().setFromPoints(points).union(new T.Box3().setFromPoints(previous)).expandByScalar(piece.cableRadius);
            const nearby=solids.filter(s=>s.swept.intersectsBox(envelope));
            if(!(value && c.motor) && points.every((p,i)=>p.distanceToSquared(previous[i])<1e-16) &&
                !nearby.some(s=>!s.prior.equals(s.inverse))) continue;
            // Only a part that moved or a lead that was re-posed can reach a wire; a swing alone is held clear by wire-dynamics.js's gaps.
            const contact=(posed || nearby.some(s=>!s.prior.equals(s.inverse))) && !value && !lastFraction, flex=contact && !assembled;
            if(flex || (contact && c.swung)) repelCable(points,previous,piece.cableRadius,nearby);
            // Redistribute a contact displacement along the lead with both terminals pinned.
            for(let pass=0;flex && pass<3;pass++) {
                for(let i=0;i<=n;i++) previous[i].copy(points[i]);
                for(let k=0;k<n;k++) {
                    const i=pass%2?n-1-k:k;
                    direction.subVectors(points[i+1],points[i]);
                    const len=direction.length();
                    if(len<1e-9) continue;
                    direction.multiplyScalar((len-c.lengths[i])/len*(i===0 || i+1===n ? 1 : .5));
                    if(i) points[i].add(direction);
                    if(i+1<n) points[i+1].sub(direction);
                }
                // The relaxation happens within this pose, after the obstacle has moved.
                repelCable(points,previous,piece.cableRadius,nearby,true);
            }
            draw(c);
        }
        lastFraction=value;
    }
    // Bends the cable's tube through its nodes.
    function draw(c) {
        const {piece,rest,points,previous,geometry}=c, n=points.length-1;
        const positions=geometry.attributes.position, normals=geometry.attributes.normal, radial=geometry.parameters.radialSegments+1;
        for(let i=0;i<=n;i++) {
            const a=Math.max(0,i-1), b=Math.min(n,i+1);
            direction.subVectors(rest[b],rest[a]).normalize(); tangent.subVectors(points[b],points[a]).normalize();
            turn.setFromUnitVectors(direction,tangent);
            centre.copy(points[i]).applyMatrix4(c.inverse);
            for(let j=0;j<radial;j++) {
                const k=i*radial+j;
                point.fromArray(c.original,k*3).applyMatrix4(piece.matrix).sub(rest[i])
                    .applyQuaternion(turn).add(points[i]).applyMatrix4(c.inverse);
                positions.setXYZ(k,point.x,point.y,point.z);
                // a tube's normal runs from its axis out, as TubeGeometry makes it
                point.sub(centre).normalize(); normals.setXYZ(k,point.x,point.y,point.z);
            }
            previous[i].copy(points[i]);
        }
        positions.needsUpdate=normals.needsUpdate=true;geometry.computeBoundingSphere();
        piece.worldCable=true;
    }
    return {update,wires,ready,transform(piece,out){return piece.worldCable ? out.identity() : transform(piece,out);}};
}
