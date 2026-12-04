import * as T from 'three';
import {timingBelt} from './timing-belts.js';

const up=new T.Vector3(0,1,0);
const center=part=>part.box.getCenter(new T.Vector3());

export function joint(origin,axis,parent) {
    return {origin,axis,parent,matrix:new T.Matrix4()};
}
const offset=new T.Vector3();
export function rotate(j,angle) {
    offset.copy(j.origin).applyAxisAngle(j.axis,angle).negate().add(j.origin);
    j.matrix.makeRotationAxis(j.axis,angle).setPosition(offset);
    if (j.parent) j.matrix.premultiply(j.parent.matrix);
}

export function colorDrivetrain(batches) {
    const grouped=new Map(), colors=new Map();
    for (const batch of batches.values()) for (const piece of batch.pieces) {
        let material=batch.material;
        if (piece.tone) {
            if (!colors.has(piece.tone)) colors.set(piece.tone,new T.MeshStandardMaterial({color:piece.tone,side:T.DoubleSide}));
            material=colors.get(piece.tone);
        }
        const key=batch.geometry.uuid+material.uuid;
        if (!grouped.has(key)) grouped.set(key,{geometry:batch.geometry,material,pieces:[]});
        grouped.get(key).pieces.push(piece);
    }
    batches.clear();
    for (const [key,batch] of grouped) batches.set(key,batch);
}

export function fitKiwiTransmission(m,batches,parts) {
    const named=pattern=>m.members.find(({piece})=>pattern.test(piece.part.name))?.piece.part;
    const driveMotor=named(/^5000-0002-0001 motor shaft/);
    const steeringMotor=named(/^3417-4008-0016 body/);
    const bevel=named(/^AXON-ROBOTICS_18T_BEVEL/);
    const belt=named(/^Drive belt/);
    if (!(driveMotor && steeringMotor && bevel && belt)) throw Error('Incomplete Kiwi drive station');
    const input=joint(center(driveMotor),up,m.mount);
    const spindle=joint(m.steer.origin,up,m.mount);
    const servo=joint(center(steeringMotor),up,m.mount);
    const transfer=joint(center(bevel),up,m.steer);
    for (const {piece,names} of m.members) {
        const name=piece.part.name;
        const pod=names.some(n=>/^v4 Pod/i.test(n));
        if (/^Drive belt/.test(name)) piece.tone=0x20bcb7;
        if (/^(3764N102|5000-0002-0001 motor shaft|Configurable Shaft)|KPL32-32-10/.test(name)) {
            piece.joint=pod?spindle:input; piece.tone=0x63c8c1;
            piece.spinModule=m;piece.dragJoint=piece.joint;piece.driveRatio=-(18/52)*(10/24);
        } else if (names.some(n=>/^3417-4008-0016 assembly/.test(n)) || /^1922-0025-0036|^1611-0514-4008/.test(name)) {
            piece.joint=servo;piece.steerModule=m;piece.dragJoint=servo;piece.tone=0xd18b4c;
        } else if (names.some(n=>/^(2303-4008-0024|2106-4008-0320) assembly/.test(n)) || name.startsWith('AXON-ROBOTICS_18T')) {
            piece.joint=transfer;piece.spinModule=m;piece.dragJoint=transfer;piece.driveRatio=18/52;piece.tone=0x98d8ce;
        } else if (name.startsWith('Pod Rotation Pulley')) piece.tone=0xe29c57;
        else if (piece.spinModule) piece.tone=/Tread|^Wheel$/.test(name)?0x776798:0xa89dcc;
        else if (/^(TSARA4-15|2812 Series)/.test(name) && pod) {
            const radial=center(piece.part).sub(m.origin);
            radial.addScaledVector(m.axle.axis,-radial.dot(m.axle.axis));
            if (radial.length()<.0125) piece.joint=m.axle;
        }
    }
    const servoCenter=center(steeringMotor), driveCenter=center(driveMotor), top=center(belt).y;
    const axis=m.steer.origin;
    const start=driveCenter.clone().setY(top), end=axis.clone().setY(top);
    // Display STEP has a smooth upper band. Measure its outer radius along the
    // transverse direction (all three motor-center lines are cardinal in CAD).
    const size=belt.box.getSize(new T.Vector3());
    const upper=timingBelt({start,end,radius:Math.min(size.x,size.z)/2,width:size.y,part:belt,
        pitchRadius:.002*14/(2*Math.PI),mount:m.mount,batches});
    const part={name:'HTD5 steering belt',parent:belt.parent,children:[],box:new T.Box3()};
    belt.parent.children.push(part); parts.push(part);
    const lower=timingBelt({start:servoCenter,end:axis.clone().setY(servoCenter.y),radius:.005*16/(2*Math.PI),
        width:.006,part,mount:m.mount,batches,synthesize:true,steering:true});
    m.transmission=()=>{
        // 52:18 bevel pair and 24:10 external spur pair, in the pod frame.
        const output=m.spin*52/18, motor=m.angle-output*24/10;
        rotate(input,motor);rotate(spindle,motor);rotate(transfer,output);rotate(servo,m.angle);
        upper(motor);lower(m.angle);
    };
}

export function fitOmniRollers(m,batches) {
    m.rollers=[];
    for (const {piece} of m.members) {
        const dims=piece.box.getSize(new T.Vector3());
        const roller=piece.part.name==='Roller' || (piece.part.name==='COMPOUND' && Math.max(dims.x,dims.y,dims.z)<.065);
        if (!roller) {piece.tone=0xa191bc;continue;}
        const origin=center(piece);
        let r=m.rollers.find(item=>item.origin.distanceTo(origin)<.002);
        if (!r) {
            const radial=origin.clone().sub(m.origin);
            radial.addScaledVector(m.axle.axis,-radial.dot(m.axle.axis)).normalize();
            r=joint(origin,m.axle.axis.clone().cross(radial).normalize(),m.axle);
            r.radial=radial; r.angle=0; m.rollers.push(r);
        }
        piece.joint=r;piece.tone=0x428e93;
    }
    // Small surface index marks make passive rotation readable on a symmetric roller.
    const geometry=new T.BoxGeometry(.011,.0014,.0023),material=new T.MeshStandardMaterial({color:0xdbf7ed});
    geometry.computeBoundingBox();
    const marks={geometry,material,pieces:[]};batches.set(geometry.uuid,marks);
    for (const r of m.rollers) {
        const piece=m.members.find(({piece})=>piece.joint===r).piece;
        const basis=new T.Matrix4().makeBasis(r.axis,r.radial,r.axis.clone().cross(r.radial))
            .setPosition(r.origin.clone().addScaledVector(r.radial,.0184));
        marks.pieces.push({part:piece.part,joint:r,spinModule:m,matrix:basis,box:geometry.boundingBox.clone().applyMatrix4(basis)});
    }
    m.transmission=()=>{for (const r of m.rollers) rotate(r,r.angle);};
}

// Integrate lateral travel only for rollers passing through the contact patch.
// A position lookup makes backwards playback and tab catch-up deterministic.
export function prepareRollerMotion(m) {
    let startSpin=0;
    for (const move of m.moves) {
        for (const r of m.rollers) {
            const samples=[0], normal=new T.Vector3();
            for (let i=0;i<96;i++) {
                normal.copy(r.radial).applyAxisAngle(m.axle.axis,startSpin+move.spin*(i+.5)/96);
                const contact=T.MathUtils.smoothstep(-normal.y,.87,.985);
                samples.push(samples[i]+contact*move.lateral/(96*.0189));
            }
            (r.profiles ||= []).push(samples);
        }
        startSpin+=move.spin;
    }
}

export function sampleRollers(m,progress) {
    for (const r of m.rollers) {
        r.angle=0;
        r.profiles.forEach((profile,i)=>{
            const index=progress[i]*(profile.length-1),low=Math.floor(index);
            r.angle+=T.MathUtils.lerp(profile[low],profile[Math.ceil(index)],index-low);
        });
    }
}
