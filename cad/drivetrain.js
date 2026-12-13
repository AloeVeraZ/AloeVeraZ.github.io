import * as T from 'three';
import {colorDrivetrain,glide,podStudy} from './transmissions.js';
import {floorGrid} from './floor-grid.js';

const X = new T.Vector3(1,0,0), Y = new T.Vector3(0,1,0), Z = new T.Vector3(0,0,1);
const center = box => box.getCenter(new T.Vector3());
const size = box => box.getSize(new T.Vector3());
const rad = T.MathUtils.degToRad;
const planarDistance = (a,b) => Math.hypot(a.x-b.x, a.z-b.z);
function ancestor(part, test) {
    for (; part; part = part.parent) if (test.test(part.name)) return part;
}
function find(part, test) {
    if (test.test(part.name)) return part;
    for (const child of part.children) {
        const match = find(child,test);
        if (match) return match;
    }
}

// Fusion exports some loose bodies as one multi-body mesh. Recover connected
// triangle shells so a wheel or gear can turn without carrying its CNC plates.
export function solidGeometries(geometry) {
    const position = geometry.attributes.position, index = geometry.index;
    const parents = Int32Array.from({length:position.count}, (_,i)=>i);
    function root(i) {
        while (parents[i] !== i) { parents[i] = parents[parents[i]]; i = parents[i]; }
        return i;
    }
    const seams = new Map();
    for (let i=0; i<position.count; i++) {
        const key = [position.getX(i),position.getY(i),position.getZ(i)].join(',');
        if (seams.has(key)) parents[i] = seams.get(key);
        else seams.set(key,i);
    }
    const indices = index ? index.array : parents.map((_,i)=>i);
    for (let i=0; i<indices.length; i+=3) {
        const a = root(indices[i]);
        parents[root(indices[i+1])] = a;
        parents[root(indices[i+2])] = a;
    }
    const shells = new Map();
    for (const i of indices) {
        const key = root(i);
        if (!shells.has(key)) shells.set(key,[]);
        shells.get(key).push(i);
    }
    if (shells.size === 1) return [geometry];
    return [...shells.values()].map(triangles => {
        const shell = new T.BufferGeometry();
        for (const [name, value] of Object.entries(geometry.attributes)) shell.setAttribute(name,value);
        shell.setIndex(triangles);
        return shell;
    });
}

class Joint {
    constructor(origin, axis, parent = null) {
        this.origin = origin;
        this.axis = axis;
        this.parent = parent;
        this.angle = 0;
        this.matrix = new T.Matrix4();
        this.shift = new T.Vector3();
        this.slide = 0;
    }
    update() {
        this.matrix.makeRotationAxis(this.axis,this.angle);
        this.shift.copy(this.origin).applyMatrix4(this.matrix).negate().add(this.origin);
        this.matrix.setPosition(this.shift.addScaledVector(this.axis, this.slide));
        if (this.parent) this.matrix.premultiply(this.parent.matrix);
    }
}

function swerveModule(part, pieces, chassisCenter) {
    const shaft = center(find(part,/^Wheel Shaft/i).box);
    const steering = find(part,/^Pod Rotation/i), drive = find(part,/^Motor to 2 gear/i);
    const kingpin = center(find(steering,/^REV-41-6457/i).box);
    const motor = center(find(drive,/^REV-41-6457/i).box);
    const pinion = center(find(part,/^Bevel Gear11/i).box);
    const up = Math.sign(kingpin.y-shaft.y);
    // In the complete chassis every body of this pod, including its fixed
    // plates and motors, shares the same mounting transform.
    const mount = chassisCenter ? {matrix:new T.Matrix4(),
        outward:new T.Vector3(shaft.x-chassisCenter.x,0,shaft.z-chassisCenter.z).normalize(),
        lift:size(part.box).y*.76, spread:size(part.box).z*.55} : null;
    const steer = new Joint(kingpin,Y,mount);
    const drop = new Joint(shaft,Y,steer);
    const wheel = new Joint(shaft,Z,drop);
    const input = new Joint(motor,Y,mount);
    const spur = new Joint(kingpin,Y,mount);
    const bevel = new Joint(pinion,Y,steer);
    const driveSign = Math.sign(pinion.z-shaft.z) * up;
    const module = {kind:'swerve',part,shaft,steer,wheel,input,spur,bevel,driveSign,radius:.03,
        mount,drop,axleScrews:[],joints:[steer,drop,wheel,input,spur,bevel], spin:0, angle:0};
    for (const p of pieces) {
        const c = center(p.box), extent = size(p.box), name = p.part.name;
        const h = (c.y-shaft.y)*up, r = planarDistance(c,kingpin);
        const wheelBody = /^(Tread|Wheel|Tire)$/.test(name) ||
            // The light export splits the tread and rim into small shells. All the
            // compound below the bottom plate belongs to this wheel.
            (/^COMPOUND/i.test(name) && (chassisCenter ? Math.abs(h)<.005 && extent.y>.035 : h<.031));
        let joint = null;
        const axleEnd = /^2800-0004-0005/.test(name) && Math.hypot(c.x-shaft.x,c.y-shaft.y)<.001 &&
            Math.abs(Math.abs(c.z-shaft.z)-.017)<.002;
        if (axleEnd) {
            // Opposite heads face outward. Each backs out of the keyed axle
            // through its own holder, then parks beyond the outside face.
            const screw = new Joint(c,Z.clone().multiplyScalar(Math.sign(c.z-shaft.z)),steer);
            joint = screw;
            module.axleScrews.push(screw);
            module.joints.push(screw);
        } else if (ancestor(p.part,/^Wheel Shaft/i)) {
            joint = /^2106-4008-0320/.test(name) ? drop : wheel;
        } else if (wheelBody || /^Bevel Gear21/i.test(name)) {
            joint = wheel;
            if (wheelBody) module.radius = Math.max(module.radius,extent.y/2);
        } else if (ancestor(p.part,/^Bevel shaft/i)) {
            joint = /^1611-/.test(name) ? steer : bevel;
        } else if (ancestor(p.part,/^Pod Rotation/i)) {
            if (/^REV-41-6457/i.test(name)) joint = steer;
        } else if (ancestor(p.part,/^Motor to 2 gear/i)) {
            if (!ancestor(p.part,/^\[ALPHA\]/i) && !/^(am-5271|REV-21-4484)/i.test(name)) {
                joint = planarDistance(c,motor) < r ? input : spur;
            }
        } else if (/^Always needed/i.test(name)) {
            if (Math.abs(h)<.004) joint = drop;
            else if (h<.05 && planarDistance(c,pinion)<.006) joint = bevel;
            else if (planarDistance(c,motor)<.006) joint = input;
            else joint = spur;
        } else if (ancestor(p.part,/^core parts/i)) {
            joint = steer;
        } else if (ancestor(p.part,/^Hardware(?:\b|\()/i) && !/Hardware and drives/.test(name)) {
            // .06: the pulley's upper bolt (2802-0004-0008, 55 mm up) turns with the pod as its lower twin does.
            // the button heads in both ends of the bevel shaft turn with it, and leave the steering close-up with it
            if (/^2802-/.test(name) && planarDistance(c,pinion)<.002) joint = bevel;
            else if (r<.025 && h<.06) {
                joint = Math.abs(h)<.014 && Math.abs(c.z-shaft.z)<.012 ? wheel : steer;
            } else if (r<.022 && h>.06 && h<.077) joint = spur;
        }
        // The two fixed, 80 by 160 mm plates share a COMPOUND with the
        // wheel in the export. The dressed version names the acrylic top.
        if (!chassisCenter && !joint && /^(COMPOUND|Acrylic top plate)/i.test(name) &&
            extent.z > .15 && extent.x > .075) p.cncPlate = true;
        if (p.node?.userData.bearingRace === 'inner') joint = steer;
        p.joint = joint || mount;
        p.swervePod=part;
        if (joint===wheel || wheelBody) p.spinModule = module;
        if (joint===steer || p.node?.userData.bearingRace || ancestor(p.part,/^Pod Rotation/i)) p.steerModule = module;
        if (joint===input || joint===spur || joint===bevel || ancestor(p.part,/^Motor to 2 gear/i)) {
            p.spinModule = module;
            p.dragJoint = joint===spur || joint===bevel ? joint : input;
            p.driveRatio = (joint===spur ? -1 : 1)/(3.1*driveSign);
        }
    }
    return module;
}

function mecanumModule(part, pieces, frameCenter) {
    const wheelAssembly = find(part,/^3625-/);
    const hub = center(find(part,/^3in spline/i).box);
    const shaft = center(wheelAssembly.box);
    shaft.y = hub.y;
    shaft.z = hub.z;
    const hinge = new Joint(center(find(part,/^Bolt Cover/i).box),Y);
    const axle = new Joint(shaft,X,hinge);
    const wheel = new Joint(shaft,X,axle);
    const module = {kind:'mecanum',part,shaft,hinge,wheel,spin:0,angle:0,
        outward:Math.sign((shaft.x-frameCenter.x)*(shaft.z-hinge.origin.z)),
        radius:shaft.y-wheelAssembly.box.min.y, axle,clamps:[],rollers:[],joints:[hinge,axle,wheel]};
    const rollers = new Map();
    for (const p of pieces) {
        const roller = ancestor(p.part,/^ROLLER(?:$| |\()/i);
        let joint = hinge;
        if (roller) {
            if (!rollers.has(roller)) {
                const bearings = roller.children.filter(c=>/^1600-0307/i.test(c.name));
                const a = center(bearings[0].box), b = center(bearings[1].box);
                const axis = b.clone().sub(a).normalize();
                if (axis.x<0) axis.negate();
                const roll = new Joint(a.lerp(b,.5),axis,wheel);
                rollers.set(roller,roll);
                module.rollers.push(roll);
                module.joints.push(roll);
            }
            joint = rollers.get(roller);
        } else if (ancestor(p.part,/^3625-|^3in spline|^9731N32|^locking collar|^spacer for metal collar|^1310-0016/i)) joint = wheel;
        p.joint = joint;
        if (joint===hinge) p.pivotModule = module;
        else p.spinModule = module;
    }
    const lowest = module.rollers.reduce((a,b)=>a.origin.y < b.origin.y ? a : b);
    module.hand = Math.sign(lowest.axis.z);
    // Every roller has the same OD. The roller nearest six o'clock gives
    // a radial measurement without the axial projection of a tilted roller.
    module.rollerRadius = module.radius - (shaft.y-lowest.origin.y);
    // Integrate the ground-contact segment once. Reading the same profile
    // backwards makes the rollers retrace their rotation as the chassis returns.
    const steps = 128;
    for (const roll of module.rollers) {
        const path = new Float64Array(steps+1);
        for (let i=1; i<=steps; i++) {
            const a = module.hand*2*Math.PI*(i-.5)/steps;
            const z = roll.axis.y*Math.sin(a)+roll.axis.z*Math.cos(a);
            const y = (roll.origin.y-shaft.y)*Math.cos(a)-(roll.origin.z-shaft.z)*Math.sin(a);
            path[i] = path[i-1];
            if (y < -.82*(module.radius-module.rollerRadius) && Math.abs(z)>.3)
                path[i] -= 2*Math.PI*module.radius/(steps*module.rollerRadius*z);
        }
        roll.travelProfile = path;
    }
    return module;
}

// A pod's parts in its pivot study, as isolating parts in a CAD program does: the bevel's drive shaft and
// the spur on it stay solid ('solid'), the printed pulley carrying the metal gear, its housing and the
// gears with them go see-through ('clear'); null leaves the part to the study's usual ghost or context.
export function podIsolation(part) {
    for (let p = part; p; p = p.parent) {
        if (/^Bevel[ _]shaft/i.test(p.name)) return 'solid';
        if (/^(Pulley[ _]tech|Always[ _]needed|2312-)/i.test(p.name)) return 'clear';
    }
    return null;
}

// The early plywood deck used the same mounting pattern. Give the plate
// mesh a birch veneer for this step only. Its local XY plane is the top.
function plywood(geometry) {
    const {position}=geometry.attributes, {min,max}=geometry.boundingBox;
    const uv=new T.BufferAttribute(new Float32Array(position.count*2),2);
    for (let i=0;i<position.count;i++) uv.setXY(i,
        (position.getX(i)-min.x)/(max.x-min.x), (position.getY(i)-min.y)/(max.y-min.y));
    geometry.setAttribute('uv',uv);
    const n=128, pixels=new Uint8Array(n*n*4);
    for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
        const grain=y+1.8*Math.sin(.042*x+.05*y)+.4*Math.cos(.12*x+.21*y);
        const value=Math.round(11*Math.sin(.86*grain)+6*Math.sin(3.1*grain)+5*Math.cos(.23*grain));
        const at=4*(y*n+x);
        pixels[at]=209+value; pixels[at+1]=163+value; pixels[at+2]=109+value; pixels[at+3]=255;
    }
    const map=new T.DataTexture(pixels,n,n);
    map.colorSpace=T.SRGBColorSpace;
    map.magFilter=T.LinearFilter; map.minFilter=T.LinearMipmapLinearFilter;
    map.generateMipmaps=true; map.needsUpdate=true;
    return new T.MeshLambertMaterial({map,side:T.DoubleSide});
}

// Each cue has an absolute position in the tour. Slow frames can skip ahead
// without accumulating errors in gear ratios, wheel travel or the final pose.
// `ride`: the chassis itself travels the distance its wheels roll (on the field), not the floor under it.
export function createSimulation(model, batches, bounds, scene, {ride = false} = {}) {
    const middle = center(bounds);
    const groups = new Map();
    for (const batch of batches.values()) for (const piece of batch.pieces) {
        const owner = ancestor(piece.part,/^(?:front pivot|back pivot|A301 Ratchet Swerve)/i);
        if (!owner) continue;
        if (!groups.has(owner)) groups.set(owner,[]);
        groups.get(owner).push(piece);
    }
    const modules = Array.from(groups, ([part,pieces]) => /^A301/.test(part.name)
        ? swerveModule(part,pieces,model==='swechanum' ? middle : null) : mecanumModule(part,pieces,middle));
    if(model==='swechanum' || model==='mecanum') for(const m of modules) {
        if(m.steer) m.steer.extraction=new T.Vector3(0,Math.sign(m.shaft.y-m.steer.origin.y)*m.radius*1.6,0);
        else m.wheel.extraction=new T.Vector3(Math.sign(m.shaft.x-middle.x)*m.radius*1.45,0,0);
    }
    const arms = modules.filter(m => m.hinge);
    const wheels = new Set(arms.map(m => m.wheel));
    for (const batch of batches.values()) for (const piece of batch.pieces) {
        // A mirrored front channel owns some fasteners on the rear axle.
        if (wheels.has(piece.joint)) {
            const c = center(piece.box);
            const m = arms.reduce((a,b) => a.shaft.distanceToSquared(c) < b.shaft.distanceToSquared(c) ? a : b);
            piece.spinModule = m;
            // The inboard collar, spacers and spline remain on the motor.
            // Only the outboard clamping hub, rim and rollers slide off.
            if (ancestor(piece.part,/^3in spline|^9731N32|^locking collar|^spacer for metal collar/i)) piece.joint = m.axle;
            else if (/^2800-0004-0014/i.test(piece.part.name) && ancestor(piece.part,/^1310-0016/i)) {
                const axis = Z.clone().transformDirection(piece.matrix);
                // Use the bolt head itself to resolve the extraction direction
                // on both mirrored and unmirrored CAD occurrences.
                const positions = batch.geometry.attributes.position;
                const local = new T.Box3().setFromBufferAttribute(positions);
                const mid = center(local);
                let low = 0, high = 0;
                for (let i=0; i<positions.count; i++) {
                    const r = Math.hypot(positions.getX(i)-mid.x,positions.getY(i)-mid.y);
                    const z = positions.getZ(i);
                    if (z < mid.z) low = Math.max(low,r);
                    else high = Math.max(high,r);
                }
                if (low>high) axis.negate();
                const screw = new Joint(c,axis,m.wheel);
                m.clamps.push(screw);
                m.joints.push(screw);
                piece.joint = screw;
            } else piece.joint = m.wheel;
        } else if (!piece.joint && ancestor(piece.part,/^hardware\s*\(/i)) {
            const c = center(piece.box);
            const arm = arms.find(m => (m.shaft.x-middle.x)*(c.x-middle.x)>0 && (m.shaft.z-middle.z)*(c.z-middle.z)>0);
            if (!arm) continue;
            if (ancestor(piece.part,/^remove to pivot/i)) {
                piece.joint = new Joint(c,Z.clone().multiplyScalar(Math.sign(c.z-middle.z)));
                (arm.retainers ??= []).push(piece.joint);
                arm.joints.push(piece.joint);
            }
            else if (ancestor(piece.part,/^(front|back)\s*\(/i)) piece.joint = arm.hinge;
        }
    }

    const pod = model === 'swerve', full = model === 'swechanum';
    const cameraSide = new T.Vector3(1,0,model === 'mecanum' ? -1 : 1);
    const nearer = (a,b) => a.shaft.dot(cameraSide) > b.shaft.dot(cameraSide) ? a : b;
    const service = pod ? modules[0] : arms.reduce(nearer);
    // The eight motors on the assembled chassis power the four upper swerve pods.
    const powered = full ? modules.filter(m=>m.steer).reduce(nearer) : service;
    // What a power study shows of a module: the parts its drive turns, those its steering turns, round both a box.
    function studied(powered) {
        const driveParts = new Set(), steeringParts = new Set(), powerBox = new T.Box3();
        for (const piece of groups.get(powered.part)) {
            // The wheel shaft's bearings turn with it but carry no drive: they ghost with the other pod bearings.
            if ((piece.spinModule===powered || ancestor(piece.part,/^Wheel Shaft/i) ||
                (powered.hinge && ancestor(piece.part,/^\[ALPHA\]/i))) && !/^1611-/.test(piece.part.name)) driveParts.add(piece);
            if (powered.steer && (piece.steerModule===powered || piece.joint===powered.wheel ||
                piece.joint===powered.drop)) steeringParts.add(piece);
            if (driveParts.has(piece) || steeringParts.has(piece)) powerBox.union(piece.box);
        }
        return {driveParts, steeringParts, powerBox};
    }
    const {driveParts, steeringParts, powerBox} = studied(powered);
    // The A301's pivot close-up (Aloe): what turns with the pod, the bevel shaft with its 20-tooth gear and pinion
    // included, but none of the drive's bearings (the two on the steering spline under its center gear, the bevel
    // shaft's and the wheel shaft's), nor the gear train from the drive motor.
    if (pod) for (const piece of groups.get(powered.part)) {
        if (piece.wiring) { driveParts.delete(piece); steeringParts.delete(piece); }
        else if (/^1611-/.test(piece.part.name)) steeringParts.delete(piece);
        else if (piece.joint===powered.bevel) steeringParts.add(piece);
    }
    // The Swechanum's mecanum corner too (the one nearest the view), studied after its pods.
    const corner = full ? studied(service) : null;
    // The Fusion export calls the lower chassis "Mechanum". Keep only that
    // assembly for the prototype and motor views, including its real fasteners.
    const aboveBase = new Set(), motors = new Set(), baseBox = new T.Box3();
    if (full) for (const batch of batches.values()) for (const p of batch.pieces) {
        if (!ancestor(p.part,/^Mech?anum$/i)) aboveBase.add(p.part);
        else {
            baseBox.union(p.box);
            if (ancestor(p.part,/^\[ALPHA\]/i) || (p.spinModule && p.joint===p.spinModule.axle)) motors.add(p);
        }
    }
    const above = new T.Vector3(.45,1.9,1).normalize();
    const body = new T.Matrix4(), shift = new T.Vector3();
    const cell = pod ? .025 : .1;
    const grid = floorGrid(cell,Math.max(...size(bounds).toArray())*(pod ? 1.5 : 1.15));
    grid.position.y = bounds.min.y - .0001;
    // The A301 on its own runs without a floor under it: it is seen over the desk.
    if (!pod) scene.add(grid);

    const cues = [];
    let duration = 0;
    function cue(key, seconds) {
        cues.push({key, start:duration, duration:seconds});
        duration += seconds;
    }
    const driveKey=powered.hinge ? 'mecanumPower' : 'swervePower';
    // The run follows its project's card (`cadViewer.debriefs`), each beat what a stretch of its words is about.
    // The full chassis shows each transmission briefly before driving on it.
    const PACE = full ? 1.83 : 1.22;
    let powerStart=0, powerEnd=0, cornerStart=0, cornerEnd=0;
    const study = () => {
        powerStart=duration;
        cue(driveKey,full ? 3.4 : 7.5*PACE);
        if (powered.steer) cue('swerveSteering',full ? 3.4 : 7.5*PACE);
        powerEnd=duration;
    };
    const shot = {detail:0, wheel:0, overview:0, box:new T.Box3()};
    let podTour=null;
    if (pod) {
        // Look along the wheel axle at the offset bevel, then across the spline
        // for the direct pivot. During a pivot the wheel holds its angle in the fork.
        const whole=new T.Box3();
        for (const p of groups.get(service.part)) if (!p.wiring) whole.union(p.box);
        podTour=podStudy(service,shot,whole,[
            {key:'podDriveSteer',duration:5,view:[1.4,.65,1],roll:Math.PI*2,sweep:rad(65),arc:.24},
            {key:driveKey,duration:4,view:[1,.48,.85],parts:driveParts,roll:Math.PI*2,arc:.21},
            {key:'swerveSteering',duration:4,view:[1,.25,.9],parts:steeringParts,sweep:rad(-90)},
            {key:'podWhole',duration:5,view:[1.2,.8,1],roll:Math.PI*2,sweep:rad(70),arc:-.32},
            {key:'directSteer',duration:4,view:[1,.35,1.25],parts:steeringParts,sweep:rad(95)},
            {key:'machined',duration:4,view:[1,.31,.7],arc:.13},
            {key:'v3Steer',duration:4,view:[1.25,.26,.7],parts:steeringParts,sweep:rad(-95)},
            {key:'v3Drive',duration:4,view:[1,.58,1.15],parts:driveParts,roll:Math.PI*2,arc:.38},
            {key:'podResults',duration:5,view:[1.25,.82,1.4],roll:Math.PI*2,sweep:rad(85),arc:.4}
        ]);
        for (const beat of podTour.beats) cue(beat.key,beat.duration);
    } else if (full) {
        // Compare the two layers, then follow the build from the bare mecanum
        // base through the four pod bench test, flip and drive.
        cue('intro',1.9); cue('explode',1.8); cue('assemble',1.5);
        cue('forward',2.2); study();
        cue('mecanumMotors',2.2);
        cornerStart=duration; cue('mecanumPower',3.4); cornerEnd=duration;
        cue('sideways',4.8); cue('podTest',3.4); cue('orient',4.8);
        // Reserve the same time for rolling in either direction. Strafing
        // needs an extra third of the move to set all four steering angles.
        cue('drive',4.4); cue('strafe',6.6); cue('park',4.8);
    } else {
        // The mecanum chassis: driven, its motor's drive, strafed, its layout taken apart, then a corner
        // swung out for service and its wheel slid off and on.
        cue('drive',3.4); study(); cue('strafe',4.2);
        cue('explode',2.0); cue('assemble',1.5);
        cue('openArm',3.2); cue('closeArm',1.4);
        cue('slideOut',2.0); cue('slideIn',1.9);
    }
    // On the field (`ride`) it ends by driving back on its mecanum wheels to where it started.
    if (ride) cue('homeward',2.6);

    const cueStart = Object.fromEntries(cues.map(c=>[c.key,c.start])), cueEnd = Object.fromEntries(cues.map(c=>[c.key,c.start+c.duration]));
    // As a corner's arm swings out the view turns to look down from outside into the gap it leaves
    // in the chassis (`opening`), then back as it closes.
    // The Swechanum's mecanum corner seen from outside it and above.
    const cornerView=full ? new T.Vector3(service.shaft.x-middle.x,0,service.shaft.z-middle.z).normalize().add(new T.Vector3(0,.7,0)).normalize() : null;
    const openingView=pod ? null : new T.Vector3(service.shaft.x-middle.x,0,service.shaft.z-middle.z).normalize().multiplyScalar(.8).add(new T.Vector3(0,1.5,0)).normalize();
    const shaftPosition = new T.Vector3(), movingCenter = new T.Vector3();
    const hub = new T.Box3();
    let explosion = 0;
    // Quintic ramps have no acceleration step where a movement starts or stops.
    const ramp = T.MathUtils.smootherstep;
    function servicePose(m, remove, release, access, spread, separation = 0) {
        if (m.hinge) {
            // The two screws travel along their axes before the channel can
            // swing. Manual drags and playback use the same service sequence.
            const unlock = ramp(access,0,.32);
            for (const screw of m.retainers || []) {
                screw.slide = .022*unlock;
                screw.angle = 2*Math.PI*Math.min(screw.slide,.005)/.0007;
            }
            m.hinge.angle = m.outward*rad(65)*ramp(access,.32,1);
            m.axle.angle = m.spin;
            m.wheel.slide = Math.sign(m.shaft.x-middle.x)*m.radius*1.45*remove;
            for (const j of m.clamps) {
                j.slide = .0014*release;
                j.angle = Math.PI*4*release;
            }
        } else {
            m.steer.angle = m.angle;
            m.wheel.angle = m.spin;
            m.bevel.angle = m.spin*3.1*m.driveSign;
            m.input.angle = m.bevel.angle-m.angle;
            m.spur.angle = -m.input.angle;
            if (m.mount) {
                const travel = m.mount.spread*ramp(separation,.52,1);
                m.mount.matrix.makeTranslation(m.mount.outward.x*travel,
                    m.mount.lift*ramp(separation,0,.52),m.mount.outward.z*travel);
            }
            for (const screw of m.axleScrews) {
                const threadedTravel = .005*release;
                screw.angle = 2*Math.PI*threadedTravel/.0007;
                screw.slide = threadedTravel+.014*remove;
            }
            m.drop.slide = -.065*spread;
        }
        for (const j of m.joints) j.update();
    }
    function explodedService(m, fraction, access = 0) {
        if (m.mount) servicePose(m,0,0,0,0,fraction);
        else if (m.steer) {
            servicePose(m,ramp(fraction,.25,.50),ramp(fraction,0,.25),0,ramp(fraction,.50,1));
        } else servicePose(m,ramp(fraction,.26,1),ramp(fraction,0,.26),access,0);
    }
    function manual(fraction) {
        shot.parts=null; shot.steeringPod=null; shot.hidden=null; shot.phase=null;
        explosion=fraction;
        for (const m of modules) explodedService(m,fraction,m.hinge ? m.angle/rad(65) : 0);
        body.makeTranslation(0,pod ? .065*ramp(fraction,0,.9) : 0,0);
    }
    // The convertible rolled `fold` of the way over (0 on its mecanum wheels, 1 on its swerve pods), and
    // moved (x, z) over the floor.
    function roll(fold, x = 0, z = 0) {
        const flipAngle = Math.PI*fold;
        body.makeRotationX(flipAngle);
        shift.copy(middle).applyMatrix4(body).negate().add(middle);
        // Keep the changing vertical envelope above the floor as the full
        // chassis rolls over onto its driven wheels.
        // The lowest corner changes at 90 degrees; rounding |cos| there keeps the roll from jerking.
        const c=Math.abs(Math.cos(flipAngle)), softCos=c>=.6 ? c : c*c/1.2+.3;
        shift.y += (bounds.max.z-middle.z)*Math.abs(Math.sin(flipAngle))
            + (bounds.max.y-middle.y)*(softCos-1);
        shift.x += x; shift.z += z;
        body.setPosition(shift);
    }
    // Driven by hand (the field, floor-robots.js `drive`): the chassis moving (vx, vz) m/s and turning w
    // rad/s about +y in the frame it is read in, for dt s, rolled `fold` over. Each wheel on the floor takes
    // the speed of the ground under it, as the run's own moves do (forward is +z for every wheel's spin, a
    // mecanum wheel's sideways share its `hand`, a swerve pod at 0 rolls along +x and at 90° along +z);
    // a pod steers the shorter way, at most 12 rad/s, its wheel slowed by how far it is off.
    function drive(vx, vz, w, dt, fold = 0) {
        explosion=0; shot.parts=null; shot.steeringPod=null; shot.hidden=null; shot.phase=null;
        shot.detail=shot.wheel=shot.overview=shot.underside=shot.opening=0;
        roll(fold);
        const swerving=fold>.5, ground=modules.filter(m=>swerving ? m.steer : m.hinge);
        const at=m=>m.shaft.clone().applyMatrix4(body);
        const pivot=ground.reduce((sum,m)=>sum.add(at(m)),new T.Vector3()).divideScalar(Math.max(1,ground.length));
        for (const m of ground) {
            const r=at(m).sub(pivot), gx=vx+w*r.z, gz=vz-w*r.x;
            if (m.hinge) m.spin+=(gz+m.hand*gx)/m.radius*dt;
            else {
                let speed=Math.hypot(gx,gz), turn=0;
                if (speed>1e-3) {
                    turn=Math.atan2(Math.sin(Math.atan2(gz,gx)-m.angle),Math.cos(Math.atan2(gz,gx)-m.angle));
                    if (Math.abs(turn)>Math.PI/2) { turn-=Math.sign(turn)*Math.PI; speed=-speed; }
                    m.angle+=T.MathUtils.clamp(turn,-12*dt,12*dt);
                }
                m.spin+=speed*Math.max(0,Math.cos(turn))/m.radius*dt;
            }
        }
        for (const m of modules) servicePose(m,0,0,0,0);
    }
    function sample(time) {
        if (podTour) {
            body.identity(); explosion=0;
            const phase=podTour(time);
            service.free=true;
            const hand=service.byHand, {angle,spin}=service;
            if (hand) { service.angle+=hand.angle; service.spin+=hand.spin; }
            servicePose(service,0,0,0,0);
            service.angle=angle; service.spin=spin;
            return phase;
        }
        const phase = cues.find(c => time < c.start+c.duration) || cues[cues.length-1];
        const progress = {}, eased = {};
        for (const c of cues) {
            const t = T.MathUtils.clamp((time-c.start)/c.duration,0,1);
            // Brief dwell at the end of a mechanical movement.
            const u = Math.min(1,t*1.035);
            progress[c.key] = glide(u); eased[c.key] = u;
        }
        const home = progress.homeward || 0;
        const drive = (progress.drive || 0)*(full ? 1 : 1-home), strafe = progress.strafe || 0;
        const powerStudy = time>=powerStart && time<powerEnd, cornerStudy = full && time>=cornerStart && time<cornerEnd;
        // The first third of the strafe steers the wheels back; the chassis then glides on its own ramps.
        const sideways = glide(((eased.strafe || 0)-.33)/.67);
        const sidewalk = full ? sideways : Math.sin(sideways*Math.PI)**2;
        // Complete whole wheel turns before service begins. Ten swerve wheel
        // turns also index the 3.1:1 bevel train back to its starting phase.
        const driven = full ? modules.find(m=>m.steer) : modules[0];
        const circumference = 2*Math.PI*driven.radius;
        let forward = circumference*(full ? 5 : 2)*drive;
        let lateral = circumference*(full ? 5 : 1)*sidewalk;
        // Out and back on the rollers, so wheel and roller phases end where they began.
        // Split the two forward revolutions between the plywood build and
        // the four installed motors. Total travel on the field stays the same.
        const mecanumDrive = full ? (progress.forward+progress.mecanumMotors)/2 : drive;
        const mecanumSide = full ? Math.sin(progress.sideways*Math.PI)**2 : sidewalk;
        if (full) {
            const rim = 2*Math.PI*arms[0].radius;
            forward += rim*2*mecanumDrive; lateral += rim*mecanumSide;
        }
        // The convertible's way home: back over the swerve run's ground on its mecanum wheels, diagonally.
        let homeTurns = [0,0];
        if (full && home) { homeTurns = [forward*home/(2*Math.PI*arms[0].radius), lateral*home/(2*Math.PI*arms[0].radius)]; forward *= 1-home; lateral *= 1-home; }
        roll(full ? progress.orient-progress.park : 0, ride ? lateral : 0, ride ? forward : 0);
        grid.visible = !ride;
        grid.position.x = -(lateral % cell);
        grid.position.z = -(forward % cell);

        const access = (progress.openArm || 0)-(progress.closeArm || 0);
        const travel = (progress.slideOut || 0)-(progress.slideIn || 0);
        // Playback and the inspection slider visit exactly the same poses.
        explosion = progress.explode-progress.assemble;
        for (const m of modules) {
            if (m.hinge) {
                m.spin = 2*Math.PI*(2*mecanumDrive+m.hand*mecanumSide-homeTurns[0]-m.hand*homeTurns[1]);
                for (const roller of m.rollers) {
                    const path=roller.travelProfile, i=mecanumSide*(path.length-1);
                    roller.angle=T.MathUtils.lerp(path[Math.floor(i)],path[Math.ceil(i)],i%1);
                }
            } else {
                // Before flipping, sweep all four pods to the forward heading
                // and run the wheels one revolution out and back in the air.
                m.angle = Math.PI/2*progress.podTest*(1-glide((eased.strafe || 0)/.33));
                m.spin = Math.PI*10*(drive+sidewalk) + 2*Math.PI*Math.sin(Math.PI*eased.podTest)**2;
            }
            if (powerStudy && m===powered) {
                // Show one turn and back relative to the distance already driven.
                // Whole turns may look identical, but a reset here breaks wheel continuity.
                m.spin+=2*Math.PI*Math.sin(Math.PI*eased[driveKey])**2;
                if (m.steer) m.angle=rad(70)*Math.sin(Math.PI*eased.swerveSteering)**2;
            }
            if (cornerStudy && m===service) m.spin+=2*Math.PI*Math.sin(Math.PI*eased.mecanumPower)**2;
            // Worked by hand during the run (inspection.js): its `byHand` turn and steer on top of the run's
            // own while it is whole (`free`); once it is opened they are dropped and the run's pose holds.
            m.free = !(explosion>0) && !(m===service && (travel>0 || access>0));
            if (!m.free) m.byHand = null;
            const h = m.free && m.byHand;
            if (h) { m.spin += h.spin; m.angle += m.hinge ? 0 : h.angle; }
            if (explosion>0) explodedService(m,explosion);
            else if (m===service) servicePose(m,ramp(travel,.28,1),ramp(travel,0,.28),access,0);
            else servicePose(m,0,0,0,0);
            if (h) { m.spin -= h.spin; m.angle -= m.hinge ? 0 : h.angle; }
        }
        shot.parts=null; shot.steeringPod=null;
        shot.phase=phase.key;
        shot.hidden=full && (phase.key==='forward' || (time>=cueStart.mecanumMotors && time<cueEnd.sideways)) ? aboveBase : null;
        shot.underside=0; shot.direction=null;
        shot.opening=cueStart.openArm===undefined ? 0 : ramp(time,cueStart.openArm-.2,cueStart.openArm+1.1)*(1-ramp(time,cueStart.closeArm+.1,cueStart.closeArm+1.3));
        shot.openingView=openingView;
        if (full && (phase.key==='mecanumMotors' || phase.key==='podTest')) {
            // Look down between the four corners so the rear pair stays visible.
            const base = phase.key==='mecanumMotors';
            if (base) shot.parts=motors;
            shot.box.copy(base ? baseBox : bounds).applyMatrix4(body);
            shot.direction=shot.openingView=above;
            shot.wheel=shot.overview=0;
            shot.opening=1;
            shot.detail=ramp(time,phase.start,phase.start+.85)*(1-ramp(time,phase.start+phase.duration-.85,phase.start+phase.duration));
            return phase.key;
        }
        if (powerStudy) {
            shot.detail=ramp(time,powerStart,powerStart+1.3)*(1-ramp(time,powerEnd-1.3,powerEnd));
            shot.box.copy(powerBox).applyMatrix4(body);
            shot.wheel=1; shot.overview=0;
            if (shot.detail>.45) {
                shot.parts=phase.key===driveKey ? driveParts : steeringParts;
                if (full || shot.parts===steeringParts) shot.steeringPod=powered.part;
            }
            return phase.key;
        }
        if (cornerStudy) {
            shot.detail=ramp(time,cornerStart,cornerStart+1.3)*(1-ramp(time,cornerEnd-1.3,cornerEnd));
            shot.box.copy(corner.powerBox).applyMatrix4(body);
            shot.wheel=1; shot.overview=0;
            shot.direction=cornerView;
            if (shot.detail>.45) shot.parts=corner.driveParts;
            return phase.key;
        }
        // Move from the hinge to the hub, keeping both the installed and
        // withdrawn positions inside the close-up. Return to the full envelope
        // as all four corners separate in the exploded view.
        // (The Swechanum has no service beat: its card says nothing of it.)
        const serviced = cueStart.openArm!==undefined;
        shot.detail = !serviced ? 0 : ramp(time,cueStart.openArm-1,cueStart.openArm+1)*(1-ramp(time,cueEnd.slideIn-.3,cueEnd.slideIn+1));
        shot.wheel = serviced ? ramp(time,cueStart.slideOut-.8,cueStart.slideOut+.8) : 0;
        shot.overview = ramp(time,cueStart.explode-.5,cueStart.explode+1.2) *
            (1-ramp(time,cueEnd.assemble-.4,cueEnd.assemble+.8));
        shaftPosition.copy(service.shaft).applyMatrix4(service.hinge?.matrix || service.steer.matrix);
        movingCenter.copy(service.shaft).applyMatrix4(service.wheel.matrix);
        hub.set(shaftPosition,shaftPosition).expandByPoint(movingCenter).expandByScalar(service.radius*1.25);
        shot.box.copy(hub);
        shot.box.expandByPoint(service.hinge.origin).expandByPoint(service.shaft);
        shot.box.min.lerp(hub.min,shot.wheel);
        shot.box.max.lerp(hub.max,shot.wheel);
        shot.box.applyMatrix4(body);
        return phase.key;
    }
    function reset() {
        for (const m of modules) {
            m.spin = m.angle = 0; m.byHand = null;
            for (const j of m.joints) j.angle = j.slide = 0;
        }
        sample(0);
        grid.visible = false;
    }
    reset();
    // Ridden in the room (`ride`), it is seen as built: its real finishes, not the tour's colours.
    colorDrivetrain(batches,pod || ride);
    if (full) for (const batch of batches.values()) {
        if (batch.pieces[0].part.name==='CNC plates') batch.plywood=plywood(batch.geometry);
    }
    return {body, shot, duration, lead:0, pace:PACE, beats:podTour?.beats, cueStart, cueEnd, sample, reset, manual, drive, modules, get explosion() { return explosion; }};
}
