// Collide the cable in each rigid body's rest coordinates, where its triangles never change.
import * as T from 'three';
const cell=.012, v=()=>new T.Vector3();
const low=v(),high=v(),trial=v(),closest=v(),normal=v(),hit=v(),ray=new T.Ray();
const key=(x,y,z)=>x*1048576+y*1024+z;
function cells(a,b,visit) {
    for(let x=Math.floor(a.x/cell);x<=Math.floor(b.x/cell);x++)
        for(let y=Math.floor(a.y/cell);y<=Math.floor(b.y/cell);y++)
            for(let z=Math.floor(a.z/cell);z<=Math.floor(b.z/cell);z++) visit(key(x,y,z));
}
function gridFor({geometry,piece}) {
    const bins=new Map(), pos=geometry.attributes.position, idx=geometry.index;
    const vertex=i=>v().fromBufferAttribute(pos,idx?idx.getX(i):i).applyMatrix4(piece.matrix);
    for(let i=0;i<(idx?.count??pos.count);i+=3) {
        const tri=new T.Triangle(vertex(i),vertex(i+1),vertex(i+2));
        if(tri.getArea()<1e-16) continue;
        low.copy(tri.a).min(tri.b).min(tri.c); high.copy(tri.a).max(tri.b).max(tri.c);
        cells(low,high,k=>{if(!bins.has(k)) bins.set(k,[]); bins.get(k).push(tri);});
    }
    return bins;
}
export function cableColliders(batches) {
    const solids=[];
    for(const {geometry,pieces} of batches.values()) for(const piece of pieces)
        if(!piece.wiring && !piece.tourOnly && geometry.attributes.position)
            solids.push({piece,geometry,box:new T.Box3(),matrix:new T.Matrix4(),inverse:new T.Matrix4(),prior:new T.Matrix4()});
    return solids;
}
export function placeColliders(solids,matrixFor) {
    for(const s of solids) {
        const old=s.box.clone();
        s.prior.copy(s.inverse);
        matrixFor(s.piece,s.matrix);
        s.inverse.copy(s.matrix).invert();
        s.box.copy(s.piece.box).applyMatrix4(s.matrix);
        (s.swept ||= new T.Box3()).copy(s.box).union(old);
    }
}
// Sweep from the last accepted position before resolving radius contact. This also catches a
// thin plate passing completely through the cable between two rendered poses.
export function repelCable(points,previous,radius,solids,samePose=false) {
    const bounds=new T.Box3().setFromPoints(points).union(new T.Box3().setFromPoints(previous)).expandByScalar(radius), from=v(), to=v(), delta=v();
    for(const s of solids) {
        if(!s.swept.intersectsBox(bounds)) continue;
        for(let i=1;i<points.length-1;i++) {
            // A large rotation sweeps a distant wire point through a spurious chord in
            // local coordinates. Only test points that can physically reach this body.
            low.copy(points[i]).min(previous[i]).addScalar(-radius);
            high.copy(points[i]).max(previous[i]).addScalar(radius);
            if(!s.swept.intersectsBox({min:low,max:high})) continue;
            to.copy(points[i]).applyMatrix4(s.inverse); from.copy(previous[i]).applyMatrix4(samePose?s.inverse:s.prior);
            if(to.distanceToSquared(from)<1e-14) continue;
            low.copy(from).min(to).addScalar(-radius); high.copy(from).max(to).addScalar(radius);
            if(!s.piece.box.intersectsBox({min:low,max:high})) continue;
            if(!s.bins) s.bins=gridFor(s);
            low.copy(from).min(to).addScalar(-radius); high.copy(from).max(to).addScalar(radius);
            const candidates=new Set();
            cells(low,high,k=>{for(const tri of s.bins.get(k)||[]) candidates.add(tri);});
            delta.subVectors(to,from); let distance=delta.length();
            ray.set(from,delta.normalize());
            for(const tri of candidates) {
                if(!ray.intersectTriangle(tri.a,tri.b,tri.c,false,hit)) continue;
                const d=hit.distanceTo(from);
                if(d>distance) continue;
                distance=d; tri.getNormal(normal);
                if(normal.dot(delta)>0) normal.negate();
                to.copy(hit).addScaledVector(normal,radius);
            }
            for(const tri of candidates) {
                tri.closestPointToPoint(to,closest); trial.subVectors(to,closest);
                const d=trial.length();
                if(!(d<radius && d>1e-10)) continue;
                to.addScaledVector(trial,(radius-d)/d);
            }
            points[i].copy(to).applyMatrix4(s.matrix);
        }
    }
}
// How far a node may move toward any solid before touching it: the nearest surface within `reach` of
// each node, as its distance and the direction away from it (world axes). Used once per span, so a swing
// can be held clear of the parts without testing every frame.
export function surfaceGaps(nodes,reach,solids) {
    const gaps=nodes.map(()=>null), p=v(), box=new T.Box3();
    for(const s of solids) {
        nodes.forEach((node,k)=>{
            p.copy(node).applyMatrix4(s.inverse);
            box.set(low.copy(p).addScalar(-reach),high.copy(p).addScalar(reach));
            if(!s.piece.box.intersectsBox(box)) return;
            if(!s.bins) s.bins=gridFor(s);
            const candidates=new Set();
            cells(box.min,box.max,key=>{for(const tri of s.bins.get(key)||[]) candidates.add(tri);});
            for(const tri of candidates) {
                tri.closestPointToPoint(p,closest);
                const d=closest.distanceTo(p);
                if(d>=reach || (gaps[k] && d>=gaps[k].d)) continue;
                gaps[k]={d,n:trial.subVectors(p,closest).transformDirection(s.matrix).clone()};
            }
        });
    }
    return gaps;
}
