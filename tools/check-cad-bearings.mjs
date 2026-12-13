import assert from 'node:assert/strict';
import {DoubleSide,Mesh,MeshBasicMaterial,Raycaster,Vector3} from '../cad/vendor/three.core.min.js';

export function checkBearings(v1,v2) {
    for (const model of [v1,v2]) {
        const upper=[...model.batches.values()].flatMap(b=>b.pieces).filter(p=>
            p.part.name==='COMPOUND' && p.part.parent.name==='New Moduel v1');
        assert.equal(upper.length,3);
        for (const {box} of upper) {
            assert.ok(Math.abs(box.max.y-box.min.y-.003175)<.0001);
            assert.ok(Math.abs((box.max.y+box.min.y)/2+.00059)<.0001);
        }
        const decks=[];
        for (const batch of model.batches.values()) for (const piece of batch.pieces) {
            const {box}=piece;
            if (box.max.x-box.min.x<.42 || box.max.z-box.min.z<.3 || box.max.y-box.min.y>.007) continue;
            const deck=new Mesh(batch.geometry,new MeshBasicMaterial({side:DoubleSide}));
            deck.matrixWorld.copy(piece.matrix);
            decks.push(deck);
        }
        assert.equal(decks.length,1,'The three pods share one chassis deck');
        const ray=new Raycaster(), axis=new Vector3(), direction=new Vector3();
        model.gltf.scene.traverse(node=>{
            if (!node.userData.name?.startsWith('New bearing placeholder')) return;
            node.getWorldPosition(axis).y+=.003;
            for (let i=0;i<32;i++) {
                const angle=i*Math.PI/16;
                ray.set(axis,direction.set(Math.cos(angle),0,Math.sin(angle)));
                const radius=ray.intersectObject(decks[0])[0]?.distance;
                assert.ok(Math.abs(radius-.0275)<.0005,'Deck must provide the 55 mm bearing bore');
            }
        });
    }
    const find = (node,test) => {
        const matches=[];
        node.traverse(child => { if (test(child.userData)) matches.push(child); });
        return matches;
    };
    const pods = model => find(model.gltf.scene,data => data.name?.startsWith('v4 Pod <'));
    const original=pods(v1), revised=pods(v2);
    assert.equal(original.length,3);
    assert.equal(revised.length,3);
    const samePose = (a,b) => assert.ok(a.matrixWorld.elements.every((value,i) =>
        Math.abs(value-b.matrixWorld.elements[i])<1e-6),'Bearing must use its V1 seat and orientation');
    for (const [i,pod] of revised.entries()) {
        const [ring]=find(pod,d => d.label==='Pod steering bearing');
        samePose(ring,find(original[i],d => d.name?.startsWith('New bearing placeholder'))[0]);
        assert.equal(ring.children.length,3);
        for (const race of ['Inner Race (4)','Outer Race (4)']) {
            const byHeight=(a,b)=>a.matrixWorld.elements[13]-b.matrixWorld.elements[13];
            const races=node=>find(node,d=>d.name===race).sort(byHeight);
            const reference=races(original[i]), actual=races(pod);
            assert.equal(actual.length,2);
            actual.forEach((part,j)=>samePose(part,reference[j]));
        }
    }
}

// Both CAD resolutions use the same turned races. Check the transition from
// seat to seal to bore at both faces, including mirrored A301 occurrences.
export function checkSteeringBearings(id,batches,simulation) {
    const kiwi=id.startsWith('kiwi-');
    if (!kiwi && id!=='swerve' && id!=='swechanum') return;
    const count=id==='kiwi-pod' || id==='swerve' ? 1 : kiwi ? 3 : 4;
    const groups=new Map();
    const modules=new Set();
    const [bore,rim,height,centerY]=kiwi ? [.0225,.0275,.006,-.035075] : [.025,.0325,.007,id==='swerve' ? -.001 : .1507];
    for (const {pieces,geometry,material} of batches.values()) for (const p of pieces) {
        const race=p.node?.userData.bearingRace;
        if (!race) continue;
        assert.equal(p.part.name,'Pod steering bearing');
        assert.equal(material.userData.finish,race==='seal' ? 'rubber' : 'steel');
        assert.equal(p.joint,race==='inner' ? p.steerModule.steer : p.steerModule.mount);
        modules.add(p.steerModule);
        if (!groups.has(p.part)) groups.set(p.part,[]);
        const mesh=new Mesh(geometry,material);
        mesh.matrixWorld.copy(p.matrix);
        groups.get(p.part).push(mesh);
    }
    assert.equal(groups.size,count,id+' steering bearings');
    const pods=kiwi ? simulation.stations : simulation.modules.filter(m=>m.steer);
    assert.ok(modules.size===count && pods.every(m=>modules.has(m)),'One bearing per pod');
    const ray=new Raycaster();
    for (const [part,rings] of groups) {
        assert.equal(rings.length,3,'One inner race, one outer race, one seal');
        const c=part.box.getCenter(new Vector3());
        assert.ok(Math.abs(c.y-centerY)<1e-6,id+' bearing height');
        const radii=rings.flatMap(mesh=>{
            const p=mesh.geometry.attributes.position;
            return Array.from({length:p.count},(_,i)=>Math.hypot(p.getX(i),p.getZ(i)));
        });
        assert.ok(Math.abs(Math.min(...radii)-bore)<1e-6 && Math.abs(Math.max(...radii)-rim)<1e-6,id+' exact bore and OD');
        const w=rim-bore;
        for (const side of [-1,1]) {
            const from=r=>{
                ray.set(new Vector3(c.x+r,c.y+side*height,c.z),new Vector3(0,-side,0));
                return ray.intersectObjects(rings,false)[0];
            };
            assert.equal(from(bore-.00001),undefined,'Clear bearing bore');
            assert.equal(from(rim+.00001),undefined,'Clear deck');
            for (const r of [bore+w*.10,rim-w*.10]) {
                const hit=from(r);
                assert.ok(Math.abs(hit.distance-height/2)<1e-6 && hit.object.material.userData.finish==='steel','Exposed steel races');
            }
            const seal=from(bore+w*.5);
            assert.ok(seal.distance>height/2+.0002 && seal.object.material.userData.finish==='rubber','Recessed dark seal');
        }
    }
}
