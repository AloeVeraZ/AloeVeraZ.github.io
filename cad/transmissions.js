import * as T from 'three';
import {timingBelt} from './timing-belts.js';
import {addPreviewGears} from './spur-preview.js';
import {GEAR,printedIn} from './finish.js';
import {mergeGeometries} from './vendor/utils/BufferGeometryUtils.js';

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
        if (piece.tone && !GEAR.test(name) && !batch.material.userData.kiwiFilament) {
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

export function fitKiwiTransmission(m,batches,parts,preview,asBuilt=false,showSlip=false) {
    const meshFor=pattern=>m.members.find(({piece})=>pattern.test(piece.part.name))?.piece;
    const named=pattern=>meshFor(pattern)?.part;
    const driveMotor=named(/^5000-0002-0001 motor shaft/);
    const steeringMotor=named(/^3417-4008-0016 body/);
    const bevel=named(/^AXON-ROBOTICS_18T_BEVEL/);
    const belt=named(/^Drive belt/);
    if (!(driveMotor && steeringMotor && bevel && belt)) throw Error('Incomplete Kiwi drive station');
    const input=joint(center(driveMotor),up,m.mount);
    const spindle=joint(m.steer.origin,up,m.mount);
    const servo=joint(center(steeringMotor),up,m.mount);
    const transfer=joint(center(bevel),up,m.steer);
    const pinion=meshFor(/KPL32-32-10/),spur=meshFor(/^2303-4008-0024$/);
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
        // The whole drive motor stays in its close-up: its can, its encoder cap and the printed cap its power leads leave by.
        if (piece.spinModule || /^(5000-0002-0001 (body|encoder cap)|\[?LS\]?[ _]Low[ _]Profile[ _]Encoder[ _]Cap)/i.test(name)) m.driveParts.add(piece.part);
        // Everything that turns with the pod (its bolts, bearings and e-clips too) stays in the steering close-up,
        // and so do the gears and the spindle down its middle; of the drive only its belt and pulleys go.
        if (piece.joint===servo || piece.joint===m.axle || piece.joint===m.steer || piece.joint===transfer ||
            (piece.joint===spindle && !name.startsWith('3764N102')) || names.some(n=>/^axon </i.test(n)) ||
            name.startsWith('Pod Rotation Pulley') || name.startsWith('Wheel Holder')) {
            m.steeringParts.add(piece.part);
        }
    }
    if (preview) addPreviewGears(batches,pinion,spur,spindle,transfer);
    // A single witness stripe on each flange makes the pulley rotation legible
    // even when the camera cannot resolve individual teeth.
    const stripe=new T.BoxGeometry(.0035,.00035,.0012);
    stripe.computeBoundingBox();
    const stripes={geometry:stripe,material:new T.MeshStandardMaterial({color:showSlip ? 0x1d1c28 : 0xf1eed4}),pieces:[]};
    // (Not on a robot seen as built: the real pulleys carry no stripe. Nor an empty batch: the viewer reads each one's first piece.)
    if (!asBuilt || showSlip) batches.set(stripe.uuid,stripes);
    if (!asBuilt || showSlip) for (const {piece} of m.members) {
        const name=piece.part.name;
        const drive=name.startsWith('3764N102'), carrier=name.startsWith('Pod Rotation Pulley');
        if (!drive && (showSlip || (!carrier && !name.startsWith('3417-4008-0016 body')))) continue;
        const j=drive ? piece.joint : carrier ? m.steer : servo;
        const radius=drive ? .0045 : .009;
        const matrix=new T.Matrix4().makeTranslation(j.origin.x+radius,piece.part.box.max.y+.0002,j.origin.z);
        stripes.pieces.push({...piece,joint:j,shell:false,matrix,cue:showSlip ? 'kiwiBelt' : null,box:stripe.boundingBox.clone().applyMatrix4(matrix)});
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
        synthesize:true,showSlip,color:0x161618,thickness:.00063,tooth:{pitch:.002,height:.00075,base:.00114,offset:-.001}});
    const part={name:'HTD5 steering belt',parent:belt.parent,children:[],box:new T.Box3()};
    belt.parent.children.push(part); parts.push(part);
    m.steeringParts.add(part);
    if (preview) {
        const pulley=joint=>m.members.find(({piece})=>piece.part.name.startsWith('3764N102') && piece.joint===joint).piece.part;
        m.inspectParts=[
            ['Drive motor shaft',driveMotor],['Drive motor pulley',pulley(input)],['GT2 drive belt',belt],
            ['Driven pulley',pulley(spindle)],['Spindle',named(/^Configurable Shaft/)],['10T input pinion',pinion.part],
            ['24T spur gear',spur.part],['18T bevel pinion',bevel],['52T wheel bevel gear',named(/^AXON-ROBOTICS_52T/)],
            ['HTD5 servo pulley',steeringMotor.parent],['HTD5 steering belt',part],['Pod steering pulley',named(/^Pod Rotation Pulley/)],
            ['3.175 mm spindle bearing',m.members.find(({piece})=>piece.part.parent.name==='3.175 mm spindle bearing').piece.part.parent],
            ['Pod steering bearing',named(/^Pod steering bearing$/)]
        ];
    }
    const steeringPitch=.005*16/(2*Math.PI);
    // The servo pulley's model is smooth where the belt runs: it gets its 16 HTD5 grooves cut in.
    const [servoBatch,servoPiece]=[...batches.values()].flatMap(b=>b.pieces.map(p=>[b,p])).find(([,p])=>p.part===steeringMotor);
    const lower=timingBelt({start:servoCenter,end:axis.clone().setY(servoCenter.y),radius:steeringPitch+.0011,pitchRadius:steeringPitch,
        // As built (in the room) the HTD5 belt is black rubber; the tour draws it orange.
        width:.006,part,mount:m.mount,batches,synthesize:true,tooth:{pitch:.005,height:.00206,base:.00305},color:asBuilt ? 0x161618 : undefined,
        grooved:{piece:servoPiece,joint:servo,material:servoBatch.material}});
    const kickAxis=end.clone().sub(start).normalize().cross(up);
    const kickOffset=new T.Vector3();
    m.transmission=(tour)=>{
        // Positive carrier motion advances the spindle reference. Spur mesh
        // reverses the sign; the bevel pair changes from vertical to axle axis.
        const output=m.spin*52/18, motor=m.angle+m.spin/(tour ? m.tourDriveRatio : sourceRatio);
        const beltAngle=motor+(tour ? m.slip || 0 : 0);
        rotate(input,beltAngle);rotate(spindle,motor);rotate(transfer,output);rotate(servo,m.angle);
        const kick=showSlip && tour ? (m.kick || 0)*.00155 : 0;
        if (kick) spindle.matrix.setPosition(kickOffset.setFromMatrixPosition(spindle.matrix).addScaledVector(kickAxis,kick));
        upper(beltAngle,showSlip && tour ? Math.abs(Math.sin((m.slip || 0)*7)) : 0,kick);
        lower(m.angle);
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

// Each passage owns a complete move. Save its starting angles once so seeking, reversing
// and changing the card's width all produce the same pose. Angles are in radians.
export function podStudy(m,shot,bounds,beats) {
    let duration=0, angle=0, spin=0;
    const home=new T.Vector3(1.25,.82,1.4).normalize();
    const direction=new T.Vector3(), box=new T.Box3();
    for (const b of beats) {
        b.start=duration; duration+=b.duration;
        b.angle0=angle; angle+=b.steer || 0;
        b.spin0=spin; spin+=b.roll || 0;
        b.direction=new T.Vector3(...b.view).normalize();
        if (!b.box && b.parts) {
            b.box=new T.Box3();
            for (const p of b.parts) b.box.union(p.box);
        }
        b.box ??= bounds;
    }
    function sample(t) {
        const i=Math.max(0,beats.findLastIndex(b=>b.start<=t));
        const b=beats[i], prev=beats[i-1];
        const u=T.MathUtils.clamp((t-b.start)/b.duration,0,1);
        const travel=glide(u,.22), blend=T.MathUtils.smootherstep(u,0,.34);
        m.slip=m.kick=0;
        m.spin=b.spin0+(b.drive ? b.drive(travel) : (b.roll || 0)*travel);
        m.angle=b.angle0+(b.steer || 0)*travel+(b.sweep || 0)*Math.sin(Math.PI*travel);
        // Pan to the mechanism, then give it a small change of perspective as it turns.
        const from=prev?.box || bounds;
        box.min.lerpVectors(from.min,b.box.min,blend);
        box.max.lerpVectors(from.max,b.box.max,blend);
        direction.lerpVectors(prev?.direction || home,b.direction,blend).normalize()
            .applyAxisAngle(up,(b.arc || 0)*Math.sin(Math.PI*travel));
        shot.box=box; shot.direction=direction;
        shot.detail=i ? 1 : blend;
        shot.parts=b.parts || null; shot.was=prev?.parts || null;
        shot.fade=shot.parts===shot.was ? 1 : blend;
        return b.key;
    }
    return Object.assign(sample,{duration,beats});
}

// The differential swerve pod (goBILDA): two mirrored trains, one per 5203 motor. The motor's bevel turns
// a vertical bevel gear (Motor Bevel 2 on the right, its mirror "Spacer (4)(Mirror)" on the left), whose
// spur turns the pinion of a second gear ("Gear (2)", its mirror "Spacer(Mirror)"), whose big spur turns
// a ring by its outside teeth: the right train the top ring, the left the bottom one. The bevel pinion on
// the wheel's axle meshes both rings' faces. Rings turning together steer the pod; turning against each
// other they spin the wheel. So a pose (steering angle, wheel angle) gives every gear's angle:
//   top ring = steer + k * wheel, bottom ring = steer - k * wheel, k = pinion / ring mesh radius.
// shortcut: radii (mm) measured off the CAD's teeth, not tooth counts; count them if the pod is redesigned.
const DIFF = {ringOuter: 43.3, ringMesh: 38.2, pinion: 15.55, second: 13.5, secondPinion: 5.9, first: 11.9};
// The pod as built: its gear train printed blue and its two ring gears red, layers showing; the
// Colson grey as the real one is; the flanged bearings and the hex shaft (which the export left a few
// points each) drawn again round and true. Batches are dressed once, whichever pod reaches them first.
const POD_BLUE = new T.Color(.03, .04, .3), POD_RED = new T.Color(.42, .012, .014);
function dressDifferentialPod(batches,under,axis,shafts) {
    const each=(re,fn)=>{ for (const b of batches.values()) if (!b.dressed && b.pieces.length && b.pieces.every(p=>under(p,re))) { b.dressed=true; fn(b); } };
    const local=(b,v)=>v.clone().transformDirection(new T.Matrix4().copy(b.pieces[0].matrix).invert()).normalize();
    const scale=b=>b.pieces[0].matrix.getMaxScaleOnAxis();
    each(/^Involute Bevel 2/,b=>{ b.material=printedIn(POD_RED,local(b,axis),scale(b)); });
    each(/^Involute Bevel 1|^Motor Bevel|^Gearbox Spur 2|^Gear \(2\)|^Spacer \(4\)\(Mirror\)|^Spacer\(Mirror\)/,b=>{ b.material=printedIn(POD_BLUE,local(b,axis),scale(b)); });
    // Each bearing stands on its gear's shaft: centred on that gear's axis, not the export's lopsided points.
    // Steel as the pod's other steel (its reflections with it); bare metal with nothing to reflect reads black.
    const steel=[...batches.values()].map(b=>b.material).find(m=>m?.userData?.finish==='steel' && m.envMap)
        || new T.MeshStandardMaterial({color:0xc9cdd2,metalness:.35,roughness:.32});
    const flat=v=>v.clone().addScaledVector(axis,-v.dot(axis));
    each(/^3x7x3 bearing flanged/,b=>{
        const at=b.pieces[0].box.getCenter(new T.Vector3());
        const on=shafts.reduce((a,c)=>flat(c.clone().sub(at)).length()<flat(a.clone().sub(at)).length() ? c : a);
        b.geometry=flangedBearing(b.geometry,on.clone().applyMatrix4(new T.Matrix4().copy(b.pieces[0].matrix).invert()));
        b.material=steel;
    });
    const shaft=[]; each(/^Shaft \(3\)/,b=>shaft.push(b));
    shaft.sort((a,b)=>b.geometry.attributes.position.count-a.geometry.attributes.position.count);
    shaft.forEach((b,i)=>{ b.geometry=i ? emptyGeometry() : hexShaft(b.geometry); b.material=new T.MeshStandardMaterial({color:0x0b0b0c,metalness:.8,roughness:.42}); });
    // The Colson: a grey rubber tread round a lighter grey hub.
    const colson=[]; each(/Colson Wheel/,b=>colson.push(b));
    const reach=b=>{ b.geometry.computeBoundingSphere(); return b.geometry.boundingSphere.radius; };
    colson.sort((a,b)=>reach(b)-reach(a));
    colson.forEach((b,i)=>{ b.material=new T.MeshStandardMaterial(i ? {color:0x6c7073,roughness:.55} : {color:0x4b4f52,roughness:.9}); });
}
const emptyGeometry=()=>{ const g=new T.BufferGeometry(); g.setAttribute('position',new T.Float32BufferAttribute([],3)); g.setAttribute('normal',new T.Float32BufferAttribute([],3)); return g; };
// The bearing (3 x 7 x 3 mm, an 8.1 x 0.8 mm flange) round its thinnest way, the flange at the end
// where the export's points reach furthest out; sized from the export's own flange.
function flangedBearing(source,axisAt) {
    source.computeBoundingBox();
    const box=source.boundingBox, size=box.getSize(new T.Vector3()).toArray(), centre=box.getCenter(new T.Vector3());
    const i=size.indexOf(Math.min(...size)), width=size[i], mm=Math.min(...size.filter((_,k)=>k!==i))/8.1;
    for (let k=0;k<3;k++) if (k!==i) centre.setComponent(k,axisAt.getComponent(k));
    const at=source.attributes.position, p=new T.Vector3();
    let low=0, high=0;
    for (let k=0;k<at.count;k++) {
        p.fromBufferAttribute(at,k).sub(centre);
        const axial=p.getComponent(i); p.setComponent(i,0);
        if (p.length()>3.8*mm) { if (axial<0) low++; else high++; }
    }
    // Each face of the profile turned on its own, so every edge stays sharp.
    const profile=[[1.5,0],[4.05,0],[4.05,.8],[3.5,.8],[3.5,width/mm],[1.5,width/mm],[1.5,0]].map(([r,y])=>new T.Vector2(r*mm,y*mm));
    const faces=profile.slice(1).map((q,k)=>new T.LatheGeometry([profile[k],q],64));
    const g=mergeGeometries(faces.map(f=>f.toNonIndexed()));
    const along=new T.Vector3().setComponent(i,low>=high ? 1 : -1);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),along));
    g.translate(...centre.clone().setComponent(i,low>=high ? box.min.getComponent(i) : box.max.getComponent(i)).toArray());
    return g;
}
// A 1/2" hex shaft the length of the export's, along its longest way, corners across its wider way.
function hexShaft(source) {
    source.computeBoundingBox();
    const box=source.boundingBox, size=box.getSize(new T.Vector3()), s=size.toArray(), centre=box.getCenter(new T.Vector3());
    const long=s.indexOf(Math.max(...s)), [j,k]=[0,1,2].filter(n=>n!==long).sort((a,b)=>s[b]-s[a]);
    const g=new T.CylinderGeometry(s[j]/2,s[j]/2,s[long],6).toNonIndexed();
    const axis=n=>new T.Vector3().setComponent(n,1);
    const basis=new T.Matrix4().makeBasis(axis(k),axis(long),axis(j));
    if (basis.determinant()<0) basis.makeBasis(axis(k).negate(),axis(long),axis(j));
    g.applyMatrix4(basis); g.translate(centre.x,centre.y,centre.z);
    g.computeVertexNormals();
    return g;
}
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
    const rightFirst=of(/^Motor Bevel 2/), rightSecond=of(/^Gearbox Spur 2|^Gear \(2\)/);
    const leftFirst=of(/^Spacer \(4\)\(Mirror\)/), leftSecond=of(/^Spacer\(Mirror\)/), bevels=of(/^Motor Bevel 1/);
    const bearings=of(/^3x7x3 bearing flanged/);
    if (![top,bottom,pinion,rightFirst,rightSecond,leftFirst,leftSecond,bevels].every(list=>list.length)) return null;
    const ringBox=boxOf(top), axis=thinAxis(ringBox), centre=ringBox.getCenter(new T.Vector3());
    const wheelCentre=boxOf(of(/Colson Wheel/)).getCenter(new T.Vector3());
    const out=boxOf(pinion).getCenter(new T.Vector3()).sub(wheelCentre);
    const axleAxis=out.addScaledVector(axis,-out.dot(axis)).normalize();
    const m={angle:0,spin:0};
    m.steer=joint(centre,axis,null);
    m.axle=joint(wheelCentre,axleAxis,m.steer);
    const spinner=(list,re)=>{const c=boxOf(list).getCenter(new T.Vector3());return joint(c,re||axis.clone(),null);};
    const ringTop=joint(centre,axis,null), ringBottom=joint(centre,axis,null);
    // Each motor's bevel goes with the vertical bevel gear standing nearest it.
    const x=list=>boxOf(list).getCenter(new T.Vector3());
    const bevelParts=[...new Set(bevels.map(p=>p.part.parent))];
    const groups=bevelParts.map(part=>bevels.filter(p=>p.part.parent===part));
    const dist=(list,gear)=>x(list).distanceTo(x(gear));
    const rightBevel=groups.reduce((a,b)=>dist(a,rightFirst)<dist(b,rightFirst)?a:b), leftBevel=groups.find(g=>g!==rightBevel) || [];
    // On the complete chassis the drive shaft and its pinion share a pivot.
    // Only the pinion is thin along the rotation axis.
    const train=(bevel,first,second)=>{
        const gear=bevel.filter(p=>p.part.name!=='Gearbox output shaft');
        return {motor:spinner(gear,thinAxis(boxOf(gear))),first:spinner(first),second:spinner(second)};
    };
    const right=train(rightBevel,rightFirst,rightSecond), left=train(leftBevel,leftFirst,leftSecond);
    const k=DIFF.pinion/DIFF.ringMesh;
    const set=(list,j,extra={})=>{for (const p of list) Object.assign(p,{joint:j},extra);};
    set(module,m.steer,{steerModule:m});
    set(top,ringTop,{steerModule:m}); set(bottom,ringBottom,{steerModule:m});
    set(axleParts,m.axle,{spinModule:m,steerModule:undefined});
    for (const [t,bevel,first,second] of [[right,rightBevel,rightFirst,rightSecond],[left,leftBevel,leftFirst,leftSecond]]) {
        set(bevel,t.motor); set(first,t.first); set(second,t.second);
    }
    // A ring's angle back through its train: each mesh turns the other way, by the ratio of the radii.
    const motorPerRing=DIFF.ringOuter/DIFF.second*DIFF.secondPinion/DIFF.first;
    const drive=(t,ring)=>{
        const second=-ring*DIFF.ringOuter/DIFF.second, first=ring*motorPerRing;
        rotate(t.second,second); rotate(t.first,first); rotate(t.motor,first);
    };
    m.transmission=()=>{
        const a=m.angle+k*m.spin, b=m.angle-k*m.spin;
        rotate(m.steer,m.angle); rotate(m.axle,m.spin);
        rotate(ringTop,a); rotate(ringBottom,b);
        drive(right,a); drive(left,b);
    };
    m.transmission();
    // Only the standalone pod needs the simplified shafts and bearings replaced.
    if (!within) dressDifferentialPod(batches,under,axis,[right.first,right.second,left.first,left.second].map(j=>j.origin));
    Object.assign(m,{axis,axleAxis,centre,wheelCentre,radius:boxOf(of(/Colson Wheel/)).getSize(new T.Vector3()).y/2,
        gears:[...top,...bottom,...pinion,...rightFirst,...rightSecond,...leftFirst,...leftSecond,...bevels,...bearings],
        motors:of(/^5203-|^5103[ -]|^5000-/),wheel:of(/Colson Wheel/),axleParts,pieces,ringRatio:k,motorPerRing});
    return m;
}
