import assert from 'node:assert/strict';
import {Raycaster,Vector3} from '../cad/vendor/three.core.min.js';

export function checkOdometry({parts,batches,simulation,scene}) {
    const groups=parts.filter(p=>p.name.startsWith('3110-0001-0002 ('));
    assert.equal(groups.length,2,'One installed assembly per physical tracking station');
    assert.ok(groups.every(p=>p.name.includes('(0°)')));
    const pieces=[...batches.values()].flatMap(b=>b.pieces);
    const leads=[];
    for(const {pieces,geometry} of batches.values()) for(const p of pieces) if(p.cableRadius) {
        const path=geometry.parameters.path;
        leads.push([0,1].map(t=>path.getPoint(t).applyMatrix4(p.matrix)));
    }
    const near=(p,x,y,z)=>p.distanceTo(new Vector3(x,y,z).multiplyScalar(.001))<.0035;
    const i2c=leads.filter(([a])=>near(a,7.5,-12,-81));
    assert.equal(i2c.length,4,'rightmost Pinpoint I²C socket');
    for(const [,end] of i2c) {
        assert.ok(leads.some(([a,b])=>a.distanceTo(end)<1e-6 && near(b,-56,18,3)),'I²C conductor reaches the Control Hub'); // into the seated plug (kiwi-v2.js SEAT.ph)
    }
    const springs=[...batches.values()].filter(b=>b.pieces.some(p=>p.part.name.includes(' spring ')));
    assert.equal(springs.length,2);
    const springPose=()=>springs.map(batch=>batch.geometry.attributes.position.array.slice());
    const wheels=parts.filter(p=>p.name.startsWith('3624-4008-0032')).map(wheel=>{
        const piece=pieces.find(p=>p.part===wheel.children.find(c=>c.name==='Core'));
        const axle=piece.joint, origin=wheel.box.getCenter(new Vector3());
        return {axle,origin,travel:0,radius:origin.y-wheel.box.min.y,roll:axle.axis.clone().cross(new Vector3(0,1,0))};
    });
    assert.equal(wheels.length,2);
    for(const wheel of wheels) {
        const outlet=wheel.origin.x<0 ? [-112.8,-55,-34.85] : [84.05,-55,-7.65];
        const input=Math.abs(wheel.roll.z)>.9 ? -2.5 : 2.5; // Pinpoint X measures forward, Y measures strafe.
        assert.equal(leads.filter(([a,b])=>near(a,...outlet) && near(b,input,-13,-81)).length,4,'tracking axis must match the Pinpoint socket');
    }
    assert.ok(Math.abs(wheels[0].roll.dot(wheels[1].roll))<1e-5,'Perpendicular tracking axes');
    const strip=scene.children.find(c=>c.isMesh);
    strip.updateMatrixWorld(true);
    const ray=new Raycaster(new Vector3(),new Vector3(0,-1,0));
    const floor=simulation.floorY, up=new Vector3(0,1,0);
    const previous=[], legs=[], rest=springPose();
    const {cueStart,cueEnd}=simulation, moves=['kiwiOdometry','sideways','turn'];
    const sample=(key,u)=>simulation.sample(cueStart[key]+(cueEnd[key]-cueStart[key])*u);
    for (let step=0;step<=240;step++) {
        const index=Math.max(0,Math.ceil(step/80)-1);
        const phase=sample(moves[index],step/80-index);
        for (const [i,w] of wheels.entries()) {
            const local=w.axle.matrix, hub=w.origin.clone().applyMatrix4(local).applyMatrix4(simulation.body);
            const roll=w.roll.clone().transformDirection(simulation.body);
            const mark=up.clone().transformDirection(local), angle=Math.atan2(mark.dot(w.roll),mark.y);
            ray.ray.origin.copy(hub);
            const terrain=strip.visible ? ray.intersectObject(strip)[0] : null;
            const ground=Math.max(floor,terrain?.point.y ?? floor);
            assert.ok(Math.abs(hub.y-w.radius-ground)<.00005,'Tracking tread must meet the rendered floor');
            if (previous[i]) {
                const p=previous[i], delta=angle-p.angle;
                const wheelTravel=w.radius*Math.atan2(Math.sin(delta),Math.cos(delta));
                const chassisTravel=hub.clone().sub(p.hub).dot(roll.clone().add(p.roll).multiplyScalar(.5));
                w.travel+=wheelTravel;
                assert.ok(Math.abs(wheelTravel-chassisTravel)<.00005,'Wheel roll must follow signed local travel');
            }
            previous[i]={hub,roll,angle};
        }
        if (step && step%80===0) {
            legs.push(wheels.map(w=>w.travel));
            wheels.forEach(w=>{w.travel=0;});
        }
        if (step===55) {
            assert.equal(phase,'kiwiOdometry');
            assert.ok(simulation.shot.detail>.99);
            const changed=springPose().filter((positions,i)=>positions.some((n,j)=>Math.abs(n-rest[i][j])>.0003));
            assert.equal(changed.length,1,'Only the spring over the raised strip should wind up');
            assert.ok([...simulation.shot.parts].some(p=>p.name.includes(' spring ')));
        }
    }
    for (const [i,wheel] of wheels.entries()) {
        const longitudinal=Math.abs(wheel.roll.z)>.9;
        assert.ok(Math.abs(legs[longitudinal ? 0 : 1][i])>.1,'The wheel must roll along its measuring direction');
        assert.ok(Math.abs(legs[longitudinal ? 1 : 0][i])<1e-6,'Cross travel must leave this encoder stationary');
        assert.ok(Math.abs(legs[2][i])>.001,'Both offset wheels must roll through the yaw turn');
    }
    sample('kiwiOdometry',55/80);
    const forward=wheels.map(w=>w.axle.matrix.clone());
    sample('returnHome',1-55/240);
    wheels.forEach((w,i)=>assert.ok(w.axle.matrix.elements.every((v,j)=>Math.abs(v-forward[i].elements[j])<1e-9)));
    simulation.reset();
    assert.deepEqual(springPose(),rest);
    assert.equal(strip.visible,false);
}
