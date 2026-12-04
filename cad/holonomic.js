import * as T from 'three';

import {floorGrid} from './floor-grid.js';
import {joint,rotate,colorDrivetrain,fitKiwiTransmission,fitOmniRollers,prepareRollerMotion,sampleRollers} from './transmissions.js';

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
        if (model==='kiwi-v2') piece.alternative=path.find(p=>/^3110-0001-0002 .*FULL (EXTENSION|RETRACTION)/i.test(p.name));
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
        if (m.steer) fitKiwiTransmission(m,batches,parts,model==='kiwi-v2');
        else fitOmniRollers(m,batches);
    }
    if (stations.length) colorDrivetrain(batches);
    const cell=.05;
    const grid=floorGrid(cell,span*.79);
    const floorY=stations.length ? Math.min(...stations.map(m=>m.origin.y-m.radius)) : bounds.min.y;
    grid.position.y=floorY-.0001; grid.visible=false;
    scene.add(grid);
    let explosion=0;
    function manual(value,tour=false) {
        explosion=value;
        for (const m of mounts) m.matrix.makeTranslation(m.delta.x*value,m.delta.y*value,m.delta.z*value);
        for (const m of stations) {
            if (m.steer) rotate(m.steer,m.angle);
            rotate(m.axle,m.spin);
            m.transmission(tour);
        }
    }

    // Wheel-centre velocity = chassis translation + yaw velocity cross radius.
    // Fixed omni axles take its rolling projection. Each Kiwi pod aligns first
    // and then rolls; the chassis is stationary through each steering transition.
    const distance=span*.65, yaw=Math.PI*.64;
    const moves=[{key:'forward',dx:0,dz:distance,angle:0},
        {key:'sideways',dx:distance,dz:0,angle:0},{key:'turn',dx:0,dz:0,angle:yaw}];
    for (const m of stations) {
        let previous=0;
        m.moves=moves.map(({dx,dz,angle})=>{
            const v=new T.Vector3(dx+angle*(m.origin.z-pivot.z),0,dz-angle*(m.origin.x-pivot.x));
            let heading=previous, travel=v.dot(m.roll);
            if (m.steer) {
                const desired=Math.atan2(v.x,v.z)-Math.atan2(m.roll.x,m.roll.z);
                let delta=arc(desired-previous), sign=1;
                if (Math.abs(delta)>Math.PI/2) { delta=arc(delta+Math.PI); sign=-1; }
                heading=previous+delta; travel=sign*v.length();
            }
            const step={from:previous,to:heading,spin:travel/m.radius,lateral:v.dot(m.axle.axis)};
            previous=heading;
            return step;
        });
        if (m.rollers) prepareRollerMotion(m);
    }
    const phaseLength=4, half=phaseLength*moves.length, travelTime=2*half;
    const detailStation=model==='kiwi-v2' ? stations[0] : null;
    const duration=travelTime+(detailStation ? 10 : 0);
    if (detailStation) {
        shot.box=new T.Box3();
        for (const parts of [detailStation.driveParts,detailStation.steeringParts]) {
            for (const part of parts) shot.box.union(part.box);
        }
    }
    function sample(t) {
        shot.parts=null;
        shot.detail=0;
        if (detailStation && t>travelTime) {
            const s=t-travelTime;
            body.identity();grid.position.x=grid.position.z=0;grid.visible=true;
            shot.detail=ease(s/1.1)*ease((10-s)/1.1);
            const powering=s<4.7 || s>=8.45;
            if (shot.detail>.45) shot.parts=powering ? detailStation.driveParts : detailStation.steeringParts;
            const motorTurns=ease((s-.7)/4)-ease((s-8.1)/1.6);
            const steering=ease((s-4.7)/1.8)-ease((s-6.8)/1.65);
            for (const m of stations) {
                m.angle=m===detailStation ? steering*Math.PI*.48 : 0;
                m.spin=m===detailStation ? -motorTurns*4*Math.PI*(14/20)*(18/52) : 0;
            }
            manual(0,true);
            return powering ? 'kiwiPower' : 'kiwiSteering';
        }
        const reverse=t>half, elapsed=reverse ? travelTime-t : t;
        const progress=moves.map((_,i)=>clamp(elapsed/phaseLength-i,0,1));
        const align=stations[0]?.steer ? .27 : 0;
        const drive=progress.map(p=>ease((p-align)/(1-align)));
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
                m.angle+=(s.to-s.from)*(align ? ease(progress[i]/align) : 0);
                m.spin+=s.spin*drive[i];
            });
            if (m.rollers) sampleRollers(m,drive);
        }
        manual(0,true);
        const index=Math.min(moves.length-1,Math.floor(elapsed/phaseLength));
        return reverse ? 'returnHome' : progress[index]<align ? 'alignPods' : moves[index].key;
    }
    function reset() {
        shot.detail=0;shot.parts=null;
        for (const m of stations) { m.angle=m.spin=0; for (const r of m.rollers || []) r.angle=0; }
        body.identity(); grid.visible=false; grid.position.x=grid.position.z=0; manual(0);
    }
    reset();
    return {body,shot,duration,floorY,manual,sample,reset,podParts:stations.map(m=>m.inspectParts).filter(Boolean),
        stopAt:t=>t<half ? 0 : t>travelTime ? duration : travelTime,get explosion(){return explosion;}};
}
