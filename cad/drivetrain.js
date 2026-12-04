import * as T from 'three';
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
        const wheelBody = /^(Tread|Wheel)$/.test(name) ||
            (/^COMPOUND/i.test(name) && Math.abs(h)<.005 && extent.y>.035);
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
            else if (planarDistance(c,pinion)<.006) joint = bevel;
            else if (planarDistance(c,motor)<.006) joint = input;
            else joint = spur;
        } else if (ancestor(p.part,/^core parts/i)) {
            joint = steer;
        } else if (ancestor(p.part,/^Hardware(?:\b|\()/i) && !/Hardware and drives/.test(name)) {
            if (r<.025 && h<.046) {
                joint = Math.abs(h)<.014 && Math.abs(c.z-shaft.z)<.012 ? wheel : steer;
            } else if (r<.022 && h>.06 && h<.077) joint = spur;
        }
        p.joint = joint || mount;
        if (joint===wheel || wheelBody) p.spinModule = module;
        if (joint===steer || ancestor(p.part,/^Pod Rotation/i)) p.steerModule = module;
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

// Each cue has an absolute position in the tour. Slow frames can skip ahead
// without accumulating errors in gear ratios, wheel travel or the final pose.
export function createSimulation(model, batches, bounds, scene) {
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
    const service = pod ? modules[0] : arms.reduce((a,b) =>
        a.shaft.dot(cameraSide) > b.shaft.dot(cameraSide) ? a : b);
    const body = new T.Matrix4(), shift = new T.Vector3();
    const cell = pod ? .025 : .1;
    // The standalone camera stays on the pod. Integrate its rolling direction
    // once so the ground moves the correct distance even when playback seeks.
    const steerSweep=rad(95), podTravel=pod ? 10*Math.PI*modules[0].radius : 0;
    const steeringPath=[new T.Vector2()];
    if (pod) {
        const steps=160;
        for (let i=0;i<steps;i++) {
            const heading=steerSweep*Math.sin(Math.PI*(i+.5)/steps);
            const step=new T.Vector2(-Math.cos(heading),Math.sin(heading)).multiplyScalar(podTravel/steps);
            steeringPath.push(step.add(steeringPath[i]));
        }
    }
    const grid = floorGrid(cell,Math.max(...size(bounds).toArray())*(pod ? 1.5 : 1.15));
    grid.position.y = bounds.min.y - .0001;
    scene.add(grid);

    const cues = [];
    let duration = 0;
    function cue(key, seconds) {
        cues.push({key, start:duration, duration:seconds});
        duration += seconds;
    }
    if (full) cue('orient',1.6);
    cue(pod ? 'spin' : 'drive',3.2);
    cue(pod ? 'steer' : 'strafe',3.4);
    if (full) cue('park',1.6);
    if (arms.length) { cue('openArm',1.8); cue('closeArm',1.6); }
    if (pod) {
        cue('unscrew',1.8);
        cue('withdrawScrews',1.1);
        cue('dropWheel',1.6);
        cue('explode',1.2);
        cue('seatWheel',1.6);
        cue('insertScrews',1.1);
        cue('tighten',1.8);
    } else {
        cue('slideOut',2.3);
        cue('slideIn',2.2);
        cue('explode',2.7);
        cue('assemble',2.0);
    }

    const cueStart = Object.fromEntries(cues.map(c=>[c.key,c.start]));
    const shot = {detail:0, wheel:0, overview:0, box:new T.Box3()};
    const shaftPosition = new T.Vector3(), movingCenter = new T.Vector3();
    const hub = new T.Box3();
    let explosion = 0;
    const ramp = T.MathUtils.smoothstep;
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
        explosion=fraction;
        for (const m of modules) explodedService(m,fraction,m.hinge ? m.angle/rad(65) : 0);
        body.makeTranslation(0,pod ? .065*ramp(fraction,0,.5) : 0,0);
    }
    function sample(time) {
        const phase = cues.find(c => time < c.start+c.duration) || cues[cues.length-1];
        const progress = {};
        for (const c of cues) {
            const t = T.MathUtils.clamp((time-c.start)/c.duration,0,1);
            // Brief dwell at the end of a mechanical movement.
            const u = Math.min(1,t*1.16);
            progress[c.key] = u*u*(3-2*u);
        }
        const drive = progress.drive || 0, strafe = progress.strafe || 0;
        const steer = progress.steer || 0;
        const sideways = ramp(strafe,.25,1);
        const sidewalk = full ? sideways : Math.sin(sideways*Math.PI)**2;
        // Complete whole wheel turns before service begins. Ten swerve wheel
        // turns also index the 3.1:1 bevel train back to its starting phase.
        const driven = full ? modules.find(m=>m.steer) : modules[0];
        const circumference = 2*Math.PI*driven.radius;
        const forward = circumference*(full ? 5 : 2)*drive;
        const lateral = circumference*(full ? 5 : 1)*sidewalk;
        const fold = full ? progress.orient-progress.park : 0;
        const flipAngle = Math.PI*fold;
        body.makeRotationX(flipAngle);
        shift.copy(middle).applyMatrix4(body).negate().add(middle);
        // Keep the changing vertical envelope above the floor as the full
        // chassis rolls over onto its driven wheels.
        shift.y += (bounds.max.z-middle.z)*Math.abs(Math.sin(flipAngle))
            + (bounds.max.y-middle.y)*(Math.abs(Math.cos(flipAngle))-1);
        body.setPosition(shift);
        grid.visible = true;
        grid.position.x = -(lateral % cell);
        grid.position.z = -(forward % cell);
        if (pod) {
            const index=steer*(steeringPath.length-1), lo=Math.floor(index);
            const from=lo/(steeringPath.length-1), travel=(steer-from)*podTravel;
            const heading=steerSweep*Math.sin(Math.PI*(from+steer)/2);
            const x=steeringPath[lo].x-podTravel*progress.spin-travel*Math.cos(heading);
            const z=steeringPath[lo].y+travel*Math.sin(heading);
            grid.position.x=-x%cell;
            grid.position.z=-z%cell;
        }

        const access = (progress.openArm || 0)-(progress.closeArm || 0);
        const travel = (progress.slideOut || 0)-(progress.slideIn || 0);
        // Playback and the inspection slider visit exactly the same poses.
        explosion = pod ? .25*(progress.unscrew-progress.tighten) +
            .25*(progress.withdrawScrews-progress.insertScrews) +
            .5*(progress.dropWheel-progress.seatWheel) : progress.explode-progress.assemble;
        if (pod) body.elements[13] += .065*ramp(explosion,0,.5);
        for (const m of modules) {
            if (m.hinge) {
                if (!full) {
                    m.spin = 2*Math.PI*(2*drive+m.hand*sidewalk);
                    for (const roller of m.rollers) {
                        const path=roller.travelProfile, i=sidewalk*(path.length-1);
                        roller.angle=T.MathUtils.lerp(path[Math.floor(i)],path[Math.ceil(i)],i%1);
                    }
                }
            } else {
                m.angle = pod ? steerSweep*Math.sin(Math.PI*steer) :
                    Math.PI/2*progress.orient*(1-T.MathUtils.smoothstep(strafe,0,.25));
                m.spin = pod ? Math.PI*10*(progress.spin + steer) : Math.PI*10*(drive+sidewalk);
            }
            if (explosion>0) explodedService(m,explosion);
            else if (m===service) servicePose(m,ramp(travel,.28,1),ramp(travel,0,.28),access,0);
            else servicePose(m,0,0,0,0);
        }
        // Move from the hinge to the hub, keeping both the installed and
        // withdrawn positions inside the close-up. Return to the full envelope
        // as all four corners separate in the exploded view.
        const firstDetail = pod ? cueStart.unscrew : cueStart.openArm;
        const extraction = pod ? cueStart.unscrew : cueStart.slideOut;
        shot.detail = ramp(time,firstDetail-.55,firstDetail+.55) *
            (pod ? 1-ramp(time,cueStart.tighten+.7,duration) : 1-ramp(time,cueStart.explode-.2,cueStart.explode+1.15));
        shot.wheel = pod ? 1 : ramp(time,extraction-.45,extraction+.55);
        shot.overview = pod ? 0 : ramp(time,cueStart.explode-.25,cueStart.explode+1) *
            (1-ramp(time,cueStart.assemble+.35,duration));
        shaftPosition.copy(service.shaft).applyMatrix4(service.hinge?.matrix || service.steer.matrix);
        movingCenter.copy(service.shaft).applyMatrix4(pod ? service.drop.matrix : service.wheel.matrix);
        hub.set(shaftPosition,shaftPosition).expandByPoint(movingCenter).expandByScalar(service.radius*1.25);
        shot.box.copy(hub);
        if (!pod) {
            shot.box.expandByPoint(service.hinge.origin);
            shot.box.min.lerp(hub.min,shot.wheel);
            shot.box.max.lerp(hub.max,shot.wheel);
        }
        shot.box.applyMatrix4(body);
        return phase.key;
    }
    // Finish only the operation in progress. Previously seated assemblies
    // stay seated when the visitor stops a later operation.
    function stopAt(time) {
        const i = cues.findIndex(c=>time<c.start+c.duration);
        if (i<0) return duration;
        const c=cues[i];
        if (pod && time>=cueStart.unscrew) return time<cueStart.explode ? cueStart.unscrew : duration;
        if (['openArm','slideOut','explode','orient'].includes(c.key)) return c.start;
        if (['closeArm','slideIn','assemble','park'].includes(c.key)) return c.start+c.duration;
        // Advance through the remaining drive maneuver to its indexed stop.
        return (cues.find(c=>c.key==='openArm' || c.key==='unscrew') || cues[0]).start;
    }
    function reset() {
        for (const m of modules) {
            m.spin = m.angle = 0;
            for (const j of m.joints) j.angle = j.slide = 0;
        }
        sample(0);
        grid.visible = false;
    }
    reset();
    return {body, shot, duration, sample, reset, stopAt, manual, get explosion() { return explosion; }};
}
