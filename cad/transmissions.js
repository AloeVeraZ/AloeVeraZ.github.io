import * as T from 'three';
import {timingBelt} from './timing-belts.js';
import {addPreviewGears} from './spur-preview.js';
import {GEAR} from './finish.js';

const up=new T.Vector3(0,1,0);
const center=part=>part.box.getCenter(new T.Vector3());

export function joint(origin,axis,parent) {
    return {origin,axis,parent,matrix:new T.Matrix4()};
}
const offset=new T.Vector3();
export function rotate(j,angle) {
    j.reach=Math.max(j.reach||0,Math.abs(angle)); // how far it has turned, for tools/check-cad-wires.mjs
    offset.copy(j.origin).applyAxisAngle(j.axis,angle).negate().add(j.origin);
    j.matrix.makeRotationAxis(j.axis,angle).setPosition(offset);
    if (j.parent) j.matrix.premultiply(j.parent.matrix);
}

// `asBuilt`: a module seen as it is on the desk (the A301 and the coax module) keeps its own colours.
export function colorDrivetrain(batches, asBuilt = false) {
    if (asBuilt) return;
    const grouped=new Map(), colors=new Map();
    for (const batch of batches.values()) for (const piece of batch.pieces) {
        let material=batch.material;
        const name=piece.part.name;
        if (/^(Tread(?: |$)|RollerTire$)/i.test(name)) piece.tone=0x303841;
        if (/^(Wheel(?: \(\d+\))?|RollerCore)$/i.test(name)) piece.tone=0x9daabc;
        if (piece.tone && !GEAR.test(name)) {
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

export function fitKiwiTransmission(m,batches,parts,preview) {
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
    const pinion=named(/KPL32-32-10/),spur=named(/^2303-4008-0024$/);
    const sourceRatio=-(10/24)*(18/52);
    m.tourDriveRatio=preview ? -(14/20)*(18/52) : sourceRatio;
    m.driveParts=new Set([belt,driveMotor]);
    m.steeringParts=new Set();
    for (const {piece,names} of m.members) {
        const name=piece.part.name;
        const pod=names.some(n=>/^v4 Pod/i.test(n));
        // (Drawn below as a toothed GT2 in its place.)
        if (/^Drive belt/.test(name)) { piece.tone=0x20bcb7; piece.hidden=true; }
        if (/^(3764N102|5000-0002-0001 motor shaft|Configurable Shaft)|KPL32-32-10/.test(name)) {
            piece.joint=pod?spindle:input; piece.tone=0x63c8c1;
            piece.spinModule=m;piece.dragJoint=piece.joint;piece.driveRatio=sourceRatio;
        } else if (names.some(n=>/^3417-4008-0016 assembly/.test(n)) || /^1922-0025-0036|^1611-0514-4008/.test(name)) {
            piece.joint=servo;piece.steerModule=m;piece.dragJoint=servo;piece.tone=0xd18b4c;
        } else if (names.some(n=>/^(2303-4008-0024|2106-4008-0320) assembly/.test(n)) || name.startsWith('AXON-ROBOTICS_18T') ||
            // the button heads in both ends of the bevel shaft turn with it, and leave the steering close-up with it
            (/2802-0004-0006/.test(name) && center(piece.part).sub(transfer.origin).setY(0).length()<.002)) {
            piece.joint=transfer;piece.spinModule=m;piece.dragJoint=transfer;piece.driveRatio=18/52;piece.tone=0x98d8ce;
        } else if (name.startsWith('Pod Rotation Pulley')) piece.tone=0xe29c57;
        else if (piece.spinModule) piece.tone=/Tread|^Wheel$/.test(name)?0x776798:0xa89dcc;
        else if (/^(TSARA4-15|2812 Series)/.test(name) && pod) {
            const radial=center(piece.part).sub(m.origin);
            radial.addScaledVector(m.axle.axis,-radial.dot(m.axle.axis));
            if (radial.length()<.0125) piece.joint=m.axle;
        }
        if (piece.spinModule || name.startsWith('5000-0002-0001 body')) m.driveParts.add(piece.part);
        // Everything that turns with the pod (its bolts, bearings and e-clips too) stays in the steering close-up,
        // and so do the gears and the spindle down its middle; of the drive only its belt and pulleys go.
        if (piece.joint===servo || piece.joint===m.axle || piece.joint===m.steer || piece.joint===transfer ||
            (piece.joint===spindle && !name.startsWith('3764N102')) || names.some(n=>/^axon </i.test(n)) ||
            name.startsWith('Pod Rotation Pulley') || name.startsWith('Wheel Holder')) {
            m.steeringParts.add(piece.part);
        }
        if (preview && (piece.part===pinion || piece.part===spur)) piece.inspectionOnly=true;
    }
    if (preview) addPreviewGears(batches,pinion,spur,spindle,transfer);
    // A single witness stripe on each flange makes the pulley rotation legible
    // even when the camera cannot resolve individual teeth.
    const stripe=new T.BoxGeometry(.0035,.00035,.0012);
    stripe.computeBoundingBox();
    const stripes={geometry:stripe,material:new T.MeshStandardMaterial({color:0xf1eed4}),pieces:[]};
    batches.set(stripe.uuid,stripes);
    for (const {piece} of m.members) {
        const name=piece.part.name;
        const drive=name.startsWith('3764N102'), carrier=name.startsWith('Pod Rotation Pulley');
        if (!drive && !carrier && !name.startsWith('3417-4008-0016 body')) continue;
        const j=drive ? piece.joint : carrier ? m.steer : servo;
        const radius=drive ? .0045 : .009;
        const matrix=new T.Matrix4().makeTranslation(j.origin.x+radius,piece.part.box.max.y+.0002,j.origin.z);
        stripes.pieces.push({...piece,joint:j,shell:false,matrix,box:stripe.boundingBox.clone().applyMatrix4(matrix)});
    }
    const servoCenter=center(steeringMotor), driveCenter=center(driveMotor), top=center(belt).y;
    const axis=m.steer.origin;
    const start=driveCenter.clone().setY(top), end=axis.clone().setY(top);
    // Display STEP has a smooth upper band. Measure its outer radius along the
    // transverse direction (all three motor-center lines are cardinal in CAD).
    const size=belt.box.getSize(new T.Vector3());
    const upper=timingBelt({start,end,radius:Math.min(size.x,size.z)/2,width:size.y,part:belt,
        pitchRadius:.002*14/(2*Math.PI),mount:m.mount,batches,
        // (Half a pitch along, the teeth sit in the GT2 pulleys' grooves rather than on their tips.)
        synthesize:true,color:0x161618,thickness:.00063,tooth:{pitch:.002,height:.00075,base:.00114,offset:-.001}});
    const part={name:'HTD5 steering belt',parent:belt.parent,children:[],box:new T.Box3()};
    belt.parent.children.push(part); parts.push(part);
    m.steeringParts.add(part);
    if (preview) {
        const pulley=joint=>m.members.find(({piece})=>piece.part.name.startsWith('3764N102') && piece.joint===joint).piece.part;
        m.inspectParts=[
            ['Drive motor shaft',driveMotor],['Drive motor pulley',pulley(input)],['GT2 drive belt',belt],
            ['Driven pulley',pulley(spindle)],['Spindle',named(/^Configurable Shaft/)],['10T input pinion',pinion],
            ['24T spur gear',spur],['18T bevel pinion',bevel],['52T wheel bevel gear',named(/^AXON-ROBOTICS_52T/)],
            ['HTD5 servo pulley',steeringMotor.parent],['HTD5 steering belt',part],['Pod steering pulley',named(/^Pod Rotation Pulley/)],
            ['3.175 mm spindle bearing',m.members.find(({piece})=>piece.part.parent.name==='3.175 mm spindle bearing').piece.part.parent],
            ['Pod steering bearing',named(/^Pod steering bearing$/)]
        ];
    }
    const steeringPitch=.005*16/(2*Math.PI);
    // The servo pulley's model is smooth where the belt runs: it gets its 16 HTD5 grooves cut in.
    const [servoBatch,servoPiece]=[...batches.values()].flatMap(b=>b.pieces.map(p=>[b,p])).find(([,p])=>p.part===steeringMotor);
    const lower=timingBelt({start:servoCenter,end:axis.clone().setY(servoCenter.y),radius:steeringPitch+.0011,pitchRadius:steeringPitch,
        width:.006,part,mount:m.mount,batches,synthesize:true,tooth:{pitch:.005,height:.00206,base:.00305},
        grooved:{piece:servoPiece,joint:servo,color:servoBatch.material.color}});
    m.transmission=(tour)=>{
        // Positive carrier motion advances the spindle reference. Spur mesh
        // reverses the sign; the bevel pair changes from vertical to axle axis.
        const output=m.spin*52/18, motor=m.angle+m.spin/(tour ? m.tourDriveRatio : sourceRatio);
        rotate(input,motor);rotate(spindle,motor);rotate(transfer,output);rotate(servo,m.angle);
        upper(motor);lower(m.angle);
    };
}

export function fitOmniRollers(m,batches) {
    m.rollers=[];
    for (const {piece} of m.members) {
        const dims=piece.box.getSize(new T.Vector3());
        const roller=piece.part.name==='Roller' || (piece.part.name==='COMPOUND' && Math.max(dims.x,dims.y,dims.z)<.065);
        if (!roller) continue; // the printed wheel and hub keep their printed finish (finish.js), the hardware its steel
        const origin=center(piece);
        let r=m.rollers.find(item=>item.origin.distanceTo(origin)<.002);
        if (!r) {
            const radial=origin.clone().sub(m.origin);
            radial.addScaledVector(m.axle.axis,-radial.dot(m.axle.axis)).normalize();
            r=joint(origin,m.axle.axis.clone().cross(radial).normalize(),m.axle);
            r.radial=radial; r.angle=0; m.rollers.push(r);
        }
        piece.joint=r;
    }
    // (The rollers' own printed dimples show them turning; no index marks on them.)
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

// Position along a 0..1 movement whose speed rises and falls on smooth ramps (30% each end) with a
// steady middle: no speed or acceleration step at either end, and a lower peak speed than a plain
// smoothstep or quintic ease of the same length.
export function glide(t,edge=.3) {
    t=T.MathUtils.clamp(t,0,1);
    const rise=u=>edge*(u*u*u-u*u*u*u/2), area=1-edge;
    return (t<edge ? rise(t/edge) : t>1-edge ? area-rise((1-t)/edge) : edge/2+t-edge)/area;
}

// The differential swerve pod (goBILDA): each 5203 motor turns a bevel, a vertical gear on it turns
// one of the two ring gears by its outside teeth, and the bevel pinion on the wheel's axle meshes
// both rings' faces. Rings turning together steer the pod; turning against each other they spin
// the wheel. So a pose (steering angle, wheel angle) gives every gear's angle:
//   top ring = steer + k * wheel, bottom ring = steer - k * wheel, k = pinion / ring mesh radius.
// shortcut: radii (mm) measured off the CAD's teeth, not tooth counts; count them if the pod is redesigned.
const DIFF = {ringOuter: 43.3, ringMesh: 38.2, pinion: 15.55, topDriver: 13.5, bottomDriver: 11.8};
// `within`: one pod's part, where a robot carries several (the Simple Swerve's two); the gears and the
// wheel are kept as `gears` and `wheel` (pieces), and the steering axis as `axis`, the axle's as `axleAxis`.
export function fitDifferentialPod(batches,within=null) {
    const inside=piece=>{for (let p=piece.part;p;p=p.parent) if (p===within) return true; return false;};
    const pieces=[...batches.values()].flatMap(b=>b.pieces).filter(piece=>!within || inside(piece));
    const under=(piece,re)=>{for (let p=piece.part;p;p=p.parent) if (re.test(p.name)) return true; return false;};
    const of=re=>pieces.filter(p=>under(p,re));
    const boxOf=list=>list.reduce((b,p)=>b.union(p.box),new T.Box3());
    const thinAxis=box=>{const s=box.getSize(new T.Vector3()).toArray(), i=s.indexOf(Math.min(...s)); return new T.Vector3().setComponent(i,1);};
    const top=of(/^Involute Bevel 2 v18/), bottom=of(/^Involute Bevel 2 v40/), pinion=of(/^Involute Bevel 1/);
    const module=of(/^stupid 2\.5 Module/), axleParts=of(/Colson Wheel|^Shaft \(3\)|^Involute Bevel 1|^Hex Collar|^Wheel Spacer/);
    const topDriver=of(/^Gearbox Spur 2|^Gear \(2\)/), bottomDriver=of(/^Motor Bevel 2/), bevels=of(/^Motor Bevel 1/);
    if (![top,bottom,pinion,topDriver,bottomDriver,bevels].every(list=>list.length)) return null;
    const ringBox=boxOf(top), axis=thinAxis(ringBox), centre=ringBox.getCenter(new T.Vector3());
    const wheelCentre=boxOf(of(/Colson Wheel/)).getCenter(new T.Vector3());
    const out=boxOf(pinion).getCenter(new T.Vector3()).sub(wheelCentre);
    const axleAxis=out.addScaledVector(axis,-out.dot(axis)).normalize();
    const m={angle:0,spin:0};
    m.steer=joint(centre,axis,null);
    m.axle=joint(wheelCentre,axleAxis,m.steer);
    const spinner=(list,re)=>{const c=boxOf(list).getCenter(new T.Vector3());return joint(c,re||axis.clone(),null);};
    const ringTop=joint(centre,axis,null), ringBottom=joint(centre,axis,null);
    const driveTop=spinner(topDriver), driveBottom=spinner(bottomDriver);
    // Each motor's bevel goes with the vertical gear standing nearest its side.
    const x=list=>boxOf(list).getCenter(new T.Vector3());
    const bevelParts=[...new Set(bevels.map(p=>p.part.parent))];
    const groups=bevelParts.map(part=>bevels.filter(p=>p.part.parent===part));
    const dist=(list,gear)=>x(list).distanceTo(x(gear));
    const bottomBevel=groups.reduce((a,b)=>dist(a,bottomDriver)<dist(b,bottomDriver)?a:b), topBevel=groups.find(g=>g!==bottomBevel) || [];
    const motorTop=spinner(topBevel,thinAxis(boxOf(topBevel))), motorBottom=spinner(bottomBevel,thinAxis(boxOf(bottomBevel)));
    const k=DIFF.pinion/DIFF.ringMesh;
    const set=(list,j,extra={})=>{for (const p of list) Object.assign(p,{joint:j},extra);};
    set(module,m.steer,{steerModule:m});
    set(top,ringTop,{steerModule:m}); set(bottom,ringBottom,{steerModule:m});
    set(axleParts,m.axle,{spinModule:m,steerModule:undefined});
    set(topDriver,driveTop); set(bottomDriver,driveBottom);
    set(topBevel,motorTop); set(bottomBevel,motorBottom);
    m.transmission=()=>{
        const a=m.angle+k*m.spin, b=m.angle-k*m.spin;
        rotate(m.steer,m.angle); rotate(m.axle,m.spin);
        rotate(ringTop,a); rotate(ringBottom,b);
        const top=-a*DIFF.ringOuter/DIFF.topDriver, low=-b*DIFF.ringOuter/DIFF.bottomDriver;
        rotate(driveTop,top); rotate(driveBottom,low);
        rotate(motorTop,top); rotate(motorBottom,low);
    };
    m.transmission();
    Object.assign(m,{axis,axleAxis,centre,wheelCentre,radius:boxOf(of(/Colson Wheel/)).getSize(new T.Vector3()).y/2,
        gears:[...top,...bottom,...pinion,...topDriver,...bottomDriver,...bevels],wheel:of(/Colson Wheel/),axleParts,ringRatio:k});
    return m;
}
