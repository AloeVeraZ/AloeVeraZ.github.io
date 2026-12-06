import * as T from 'three';

import {fitOdometry} from './odometry.js';
import {floorGrid} from './floor-grid.js';
import {joint,rotate,colorDrivetrain,fitKiwiTransmission,fitDifferentialPod,fitOmniRollers,prepareRollerMotion,sampleRollers,glide} from './transmissions.js';

const up = new T.Vector3(0,1,0);
const center = part => part.box.getCenter(new T.Vector3());
const clamp = T.MathUtils.clamp;
const ease = t => T.MathUtils.smoothstep(t,0,1);
const arc = angle => Math.atan2(Math.sin(angle),Math.cos(angle));

function ancestors(part) {
    const path = [];
    while (part?.name) { path.unshift(part); part=part.parent; }
    return path;
}

function makeStations(rows) {
    return rows.map(row => {
        const origin = new T.Vector3(...row.origin), axis = new T.Vector3(...row.axis).normalize();
        const mount = {matrix:new T.Matrix4()};
        const steer = row.steer && joint(new T.Vector3(...row.steer),up,mount);
        return {origin, radius:row.radius, mount, steer, members:[], angle:0, spin:0,
            axle:joint(origin,axis,steer || mount), roll:axis.clone().cross(up)};
    });
}

export function createImportedSimulation(model, rows, batches, bounds, scene, parts) {
    const stations = makeStations(rows);
    const middle = bounds.getCenter(new T.Vector3());
    const span = bounds.getSize(new T.Vector3()).length();
    const pivot = stations.length ? stations.reduce((v,m)=>v.add(m.origin),new T.Vector3()).divideScalar(stations.length) : middle;
    const body = new T.Matrix4(), offsets = new Map();
    const mounts = [];
    const shot = {detail:0,wheel:0,overview:0,box:bounds};
    function mount(group) {
        if (!offsets.has(group)) {
            const delta = center(group).sub(middle);
            if (delta.length()<span*.04) delta.copy(up);
            const entry = {matrix:new T.Matrix4(),delta:delta.normalize().multiplyScalar(span*.18)};
            offsets.set(group,entry); mounts.push(entry);
        }
        return offsets.get(group);
    }
    for (const station of stations) {
        station.mount.delta=station.origin.clone().sub(pivot).setY(0).normalize().multiplyScalar(span*.20);
        mounts.push(station.mount);
    }
    for (const batch of batches.values()) for (const piece of batch.pieces) {
        const path=ancestors(piece.part), names=path.map(p=>p.name);
        const group=path[1] || path[0];
        if (!group) continue;
        const pos=piece.box.getCenter(new T.Vector3());
        const module=path.find(p=>/^(Omni wheel better|New Moduel v1)/i.test(p.name));
        const stationPos=module ? center(module) : pos;
        const station=stations.reduce((best,m)=>!best || m.origin.distanceToSquared(stationPos)<best.origin.distanceToSquared(stationPos) ? m : best,null);
        if (station && (module || /^(Roller|Drive belt)/i.test(group.name))) {
            station.members.push({piece,names});
            piece.joint=station.mount;
            if (model==='omnibot') {
                piece.joint=station.axle; piece.spinModule=station;
            } else if (names.some(s=>/^v4 Pod/i.test(s))) {
                piece.joint=station.steer; piece.steerModule=station;
                const wheel = names.some(s=>/^v4 Wheel/i.test(s)) ||
                    /^(?:Tread|AXON-ROBOTICS_52T_BEVEL|2106 Series Stainless Steel REX Shaft|1611-0514-0008)/i.test(piece.part.name);
                if (wheel) { piece.joint=station.axle; piece.spinModule=station; }
            }
        } else if (group !== path[0]) piece.joint=mount(group);
    }
    for (const m of stations) {
        if (m.steer) fitKiwiTransmission(m,batches,parts,model!=='kiwi-v1');
        else fitOmniRollers(m,batches);
    }
    // The differential pod has no drive to run: a drag on its wheel or round its steering works its gears.
    const differential=model==='gobilda-swerve' ? fitDifferentialPod(batches) : null;
    const cell=.05;
    const grid=floorGrid(cell,span*.79);
    const floorY=stations.length ? Math.min(...stations.map(m=>m.origin.y-m.radius)) : bounds.min.y;
    // Short, slow moves: at the viewer's pace a longer one crossed the screen too fast to follow.
    const distance=span*.22, yaw=Math.PI*.3;
    const odometry=model==='kiwi-v2' && fitOdometry(parts,batches,floorY,scene,pivot,distance);
    if (stations.length) colorDrivetrain(batches,model==='kiwi-pod');
    grid.position.y=floorY-.0001; grid.visible=false;
    scene.add(grid);
    let explosion=0;
    // Where the chassis has driven to, for the onboard screens to read.
    const motion={dx:0,dz:0,angle:0};
    function manual(value,tour=false,dx=0,dz=0,angle=0) {
        explosion=value;
        Object.assign(motion,{dx,dz,angle});
        for (const m of mounts) m.matrix.makeTranslation(m.delta.x*value,m.delta.y*value,m.delta.z*value);
        for (const m of stations) {
            if (m.steer) rotate(m.steer,m.angle);
            rotate(m.axle,m.spin);
            m.transmission(tour);
        }
        differential?.transmission();
        if (odometry) odometry.pose(dx,dz,angle,tour);
    }

    // Wheel-centre velocity = chassis translation + yaw velocity cross radius.
    // Fixed omni axles take its rolling projection. Each Kiwi pod aligns first
    // and then rolls; the chassis is stationary through each steering transition.
    const moves=[{key:'forward',dx:0,dz:distance,angle:0},
        {key:'sideways',dx:distance,dz:0,angle:0},{key:'turn',dx:0,dz:0,angle:yaw}];
    for (const m of stations) {
        let previous=0;
        m.moves=moves.map(({dx,dz,angle})=>{
            const v=new T.Vector3(dx+angle*(m.origin.z-pivot.z),0,dz-angle*(m.origin.x-pivot.x));
            let heading=previous, travel=v.dot(m.roll);
            if (m.steer) {
                const desired=Math.atan2(v.x,v.z)-Math.atan2(m.roll.x,m.roll.z);
                // Of the two headings that roll this way, take the one that keeps the bevel (on +axis)
                // facing out from the chassis on every pod; when neither does, the shorter turn.
                const out=Math.atan2(m.origin.x-pivot.x,m.origin.z-pivot.z)-Math.atan2(m.axle.axis.x,m.axle.axis.z);
                const facing=Math.cos(desired-out);
                const flip=Math.abs(facing)<.2 ? Math.abs(arc(desired-previous))>Math.PI/2 : facing<0;
                const sign=flip ? -1 : 1, delta=arc(desired+(flip ? Math.PI : 0)-previous);
                heading=previous+delta; travel=sign*v.length();
            }
            const step={from:previous,to:heading,spin:travel/m.radius,lateral:v.dot(m.axle.axis)};
            previous=heading;
            return step;
        });
        if (m.rollers) prepareRollerMotion(m);
    }
    // A pod on its own doesn't travel: it steers through a full turn on the spot while the wheel runs.
    const podOnly=model==='kiwi-pod';
    const phaseLength=4, half=podOnly ? 4 : phaseLength*moves.length, travelTime=2*half;
    let detailStation=stations[0];
    if (model==='omnibot') {
        // The STEP includes one named gearmotor. Use the wheel on its output axis.
        const motor=parts.find(p=>/^ZGA37RG Motor/.test(p.name));
        const location=center(motor);
        detailStation=stations.reduce((a,b)=>a.origin.distanceToSquared(location)<b.origin.distanceToSquared(location) ? a : b);
        detailStation.driveParts=new Set([...motor.children,...detailStation.members.map(({piece})=>piece.part)]);
    }
    const detailTime=detailStation?.steer ? 10 : 5.6;
    // Top speeds through a move: glide's steepest slope, over the part of a phase spent driving.
    const steepest=1/(.7*(stations[0]?.steer ? .62 : 1)*phaseLength);
    const peak={speed:distance*steepest,yaw:yaw*steepest,
        spin:steepest*Math.max(1e-6,...stations.flatMap(m=>m.moves.map(s=>Math.abs(s.spin))))};
    const powerKey={omnibot:'omniPower','kiwi-v1':'kiwiV1Power','kiwi-v2':'kiwiPower','kiwi-pod':'kiwiPower'}[model];
    const duration=travelTime+(detailStation ? detailTime : 0);
    const powerBox=new T.Box3();
    if (detailStation) {
        for (const part of detailStation.driveParts) powerBox.union(part.box);
        for (const part of detailStation.steeringParts || []) powerBox.union(part.box);
    }
    function sample(t) {
        shot.parts=null; shot.steeringPod=null;
        shot.detail=0;
        if (detailStation && t>travelTime) {
            const s=t-travelTime;
            shot.box=powerBox; shot.direction=null;
            body.identity();grid.position.x=grid.position.z=0;grid.visible=true;
            shot.detail=ease(s/1.7)*ease((detailTime-s)/1.7);
            const powering=!detailStation.steer || s<5;
            if (shot.detail>.45) {
                shot.parts=powering ? detailStation.driveParts : detailStation.steeringParts;
                if (!powering) shot.steeringPod=ancestors(detailStation.members[0].piece.part).find(p=>/^New Moduel v1/.test(p.name));
            }
            const motor=ease((s-.6)/2)-ease((s-2.85)/1.7);
            const steering=ease((s-5)/1.8)-ease((s-7.1)/1.8);
            for (const m of stations) {
                m.angle=m===detailStation ? steering*Math.PI*.48 : 0;
                m.spin=m===detailStation ? motor*4*Math.PI*(m.tourDriveRatio ?? 1) : 0;
                for (const r of m.rollers || []) r.angle=0;
            }
            manual(0,true);
            return powering ? powerKey : 'kiwiSteering';
        }
        if (podOnly) {
            body.identity();grid.position.x=grid.position.z=0;grid.visible=true;
            const turn=ease(t/travelTime);
            for (const m of stations) { m.angle=turn*Math.PI*2; m.spin=(1-Math.cos(turn*Math.PI*2))*Math.PI*2.5; }
            manual(0,true);
            return 'steer';
        }
        const reverse=t>half, elapsed=reverse ? travelTime-t : t;
        const progress=moves.map((_,i)=>clamp(elapsed/phaseLength-i,0,1));
        const align=stations[0]?.steer ? .38 : 0;
        const drive=progress.map(p=>glide((p-align)/(1-align)));
        const dx=distance*drive[1], dz=distance*drive[0], angle=yaw*drive[2];
        body.makeRotationY(angle);
        const translation=pivot.clone().applyMatrix4(body).negate().add(pivot);
        translation.x+=dx; translation.z+=dz;
        body.setPosition(translation);
        grid.position.x=Math.round((pivot.x+dx)/cell)*cell;
        grid.position.z=Math.round((pivot.z+dz)/cell)*cell;
        grid.visible=true;
        for (const m of stations) {
            m.angle=m.spin=0;
            m.moves.forEach((s,i)=>{
                m.angle+=(s.to-s.from)*(align ? glide(progress[i]/align) : 0);
                m.spin+=s.spin*drive[i];
            });
            if (m.rollers) sampleRollers(m,drive);
        }
        manual(0,true,dx,dz,angle);
        if (odometry && t>1 && t<phaseLength) {
            shot.detail=ease((t-1)/1.1)*ease((phaseLength-t)/1.1);
            shot.direction=odometry.direction;
            shot.box=odometry.frame(body);
            if (shot.detail>.45) shot.parts=odometry.focus;
            return 'kiwiOdometry';
        }
        const index=Math.min(moves.length-1,Math.floor(elapsed/phaseLength));
        return reverse ? 'returnHome' : progress[index]<align ? 'alignPods' : moves[index].key;
    }
    function reset() {
        shot.detail=0;shot.parts=null;shot.steeringPod=null;
        for (const m of stations) { m.angle=m.spin=0; for (const r of m.rollers || []) r.angle=0; }
        if (differential) differential.angle=differential.spin=0;
        body.identity(); grid.visible=false; grid.position.x=grid.position.z=0; manual(0);
    }
    reset();
    return {body,shot,duration,floorY,manual,sample,reset,stations,pivot,motion,peak,podParts:stations.map(m=>m.inspectParts).filter(Boolean),
        get explosion(){return explosion;}};
}
