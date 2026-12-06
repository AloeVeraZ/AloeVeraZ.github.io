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
        assert.equal(ring.children.length,1);
        const geometry=ring.children[0].geometry, vertices=geometry.attributes.position;
        const radii=Array.from({length:vertices.count},(_,k)=>Math.hypot(vertices.getX(k),vertices.getZ(k)));
        assert.ok(Math.abs(Math.min(...radii)-.0225)<1e-6 && Math.abs(Math.max(...radii)-.0275)<1e-6);
        geometry.computeBoundingBox();
        assert.ok(Math.abs(geometry.boundingBox.min.y)<1e-6 && Math.abs(geometry.boundingBox.max.y-.006)<1e-6);
        for (const race of ['Inner Race (4)','Outer Race (4)']) {
            const byHeight=(a,b)=>a.matrixWorld.elements[13]-b.matrixWorld.elements[13];
            const races=node=>find(node,d=>d.name===race).sort(byHeight);
            const reference=races(original[i]), actual=races(pod);
            assert.equal(actual.length,2);
            actual.forEach((part,j)=>samePose(part,reference[j]));
        }
    }
}
