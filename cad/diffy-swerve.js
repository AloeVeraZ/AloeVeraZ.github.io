// The Simple Swerve Drive on the field (floor-robots.js `tour`): two differential swerve pods, each two
// motors turning two ring gears that both mesh the bevel on the wheel's axle (transmissions.js
// `fitDifferentialPod`). Its run shows what the rings do: turning against each other they spin the wheel
// and the robot drives; turning together they steer the pod. It rolls along the initial diagonal, the view closes in on a
// pod's gears (the rest gone clear) while they first drive the wheel and then steer the pod round, drives
// sideways on the turned pods, and steers toward where it began and drives home, its pods square again.
// The same shape as holonomic.js's simulations: `sample(t)` poses it and gives the phase, `body` where it
// has driven, `shot` what the view looks at.
import * as T from 'three';
import {fitDifferentialPod,podStudy,joint,rotate} from './transmissions.js';
import {omniRadius, pinRadius} from './diffy-wheels.js';

const up = new T.Vector3(0, 1, 0), ease = t => T.MathUtils.smoothstep(t, 0, 1);
const heading = v => Math.atan2(v.x, v.z), arc = a => Math.atan2(Math.sin(a), Math.cos(a));

// A roller carries the load for one eighth of a revolution. At angle q
// from the floor its contact radius is R cos(q) - pinRadius. Integrate the
// reciprocal through the contact patch so a skipped frame (or a long scrub
// through the tour) gives the same rotation as many short drive steps.
const patch = Math.PI / 8, tau = Math.PI * 2;
const factor = 2 / Math.sqrt(omniRadius ** 2 - pinRadius ** 2);
const ratio = Math.sqrt((omniRadius + pinRadius) / (omniRadius - pinRadius));
const sweep = q => factor * Math.atan(ratio * Math.tan(q / 2));
const lap = 2 * sweep(patch);
function contact(q) {
    const turns = Math.floor((q + Math.PI) / tau);
    return turns * lap + sweep(T.MathUtils.clamp(q - turns * tau, -patch, patch));
}

function fitOmnis(batches, parts) {
    const pieces = [...batches.values()].flatMap(b => b.pieces);
    const axis = new T.Vector3(0, 0, 1);
    return parts.filter(p => p.name.startsWith('2in Omni 14mm Hex')).map(wheel => {
        const origin = wheel.box.getCenter(new T.Vector3());
        const axle = joint(origin, axis), rollers = [];
        for (const p of pieces) {
            if (p.part === wheel) p.joint = axle;
            if (p.part.parent !== wheel || p.part.name !== 'Omni roller') continue;
            const pin = new T.Vector3().setFromMatrixPosition(p.matrix);
            const radial = pin.clone().sub(origin).setZ(0).normalize();
            p.joint = joint(pin, axis.clone().cross(radial), axle);
            rollers.push({joint: p.joint, phase: Math.atan2(radial.x, -radial.y), angle: 0});
        }
        return {origin, axle, rollers, spin: 0};
    });
}

function zeroOmni(wheel) {
    wheel.spin = 0;
    for (const r of wheel.rollers) r.angle = 0;
}
function rollOmni(wheel, dx, dz) {
    const turn = -dx / omniRadius;
    if (dz) for (const r of wheel.rollers) {
        const q = r.phase + wheel.spin;
        if (Math.abs(turn) > 1e-8) {
            r.angle += dz * (contact(q + turn) - contact(q)) / turn;
        } else if (Math.abs(arc(q)) <= patch) {
            r.angle += dz / (omniRadius * Math.cos(q) - pinRadius);
        }
    }
    wheel.spin += turn;
}
function poseOmni(wheel) {
    rotate(wheel.axle, wheel.spin);
    for (const r of wheel.rollers) rotate(r.joint, r.angle);
}

export function createDiffySimulation(batches, bounds, parts) {
    const pod = /^swerve[ _]pod[ _]rev/i;
    const roots = parts.filter(p => pod.test(p.name) && !pod.test(p.parent?.name || ''));
    const pods = roots.map(root => fitDifferentialPod(batches, root)).filter(Boolean);
    if (pods.length !== 2) throw new Error('The differential chassis needs two pods');
    const omnis = fitOmnis(batches, parts);
    const body = new T.Matrix4(), shot = {detail: 0, wheel: 0, overview: 0, box: bounds.clone(), direction: new T.Vector3(), parts: null};
    const size = bounds.getSize(new T.Vector3()), middle = bounds.getCenter(new T.Vector3());
    const distance = Math.max(size.x, size.z) * .9;
    // Each pod's way of rolling with its steering at 0 (a positive spin rolls it along axle × up).
    for (const m of pods) m.roll = m.axleAxis.clone().cross(up).setY(0).normalize();
    const shown = pods.reduce((a, b) => a.centre.x + a.centre.z > b.centre.x + b.centre.z ? a : b);
    const boxOf = pieces => pieces.reduce((box, p) => box.union(p.box), new T.Box3());
    const hideOthers = pieces => {
        const visible = new Set(pieces.map(p => p.part));
        return new Set(parts.filter(p => !visible.has(p)));
    };

    // The wheel axle, spacers and bevel must remain solid in the gear study.
    // A ghost of the near frame rail used to draw across the white tread.
    const isOutput = p => p.part.name === 'Gearbox output shaft';
    const gearTrain = [...shown.gears.filter(p => !isOutput(p)), ...shown.axleParts];
    const podBox = boxOf(gearTrain), hideFrame = hideOthers(gearTrain);
    const axleBox = boxOf(shown.axleParts), hideRings = hideOthers(shown.axleParts);
    const axle = new Set(shown.axleParts.filter(p => !shown.wheel.includes(p)));

    // The REV cases live outside the pod subassemblies. Match their output
    // hubs to the four shafts by position, so the hex bores turn with them.
    const shafts = pods.flatMap(m => m.gears.filter(isOutput));
    const gearboxOf = part => {
        for (let p = part; p; p = p.parent) if (/^REV-41-2080 v1\b/.test(p.name)) return p;
    };
    const gearboxParts = [...batches.values()].flatMap(b => b.pieces).filter(p => gearboxOf(p.part));
    const centre = new T.Vector3();
    for (const p of gearboxParts) {
        if (!/^REV-41-2080-P02\b/.test(p.part.name)) continue;
        p.box.getCenter(centre);
        const shaft = shafts.find(s => s.box.containsPoint(centre));
        if (shaft) p.joint = shaft.joint;
    }
    const output = shown.gears.filter(isOutput).sort((a,b) => b.box.max.x - a.box.max.x)[0];
    const hub = gearboxParts.find(p => p.joint && p.joint === output?.joint);
    if (!hub) throw new Error('Missing shaft between the REV output and the input bevel');
    const unit = gearboxOf(hub.part);
    const shaftAndGear = new Set(shown.gears.filter(p => p.joint === output.joint));
    const input = [...gearboxParts.filter(p => gearboxOf(p.part) === unit), ...shaftAndGear];
    const inputBox = boxOf(input), hideOtherInputs = hideOthers(input);
    // Leave the shell and through bore for context. The threaded inserts
    // would otherwise draw through both sides of the transparent casting.
    const cutaway = hideOthers(input.filter(p => shaftAndGear.has(p) || /^REV-41-2080-P0[12]\b/.test(p.part.name)));
    const across = new T.Vector3(1, .38, .45).normalize();
    const alongCase = new T.Vector3(1, .28, .36).normalize();

    // Start in the direction the CAD wheels already face. Mirrored axles need
    // opposite signed turns for both contact patches to travel the same way.
    const diagonal = shown.roll.clone().multiplyScalar(distance);
    const side = new T.Vector3(0, 0, distance);
    const home = diagonal.clone().add(side).negate();
    const leg = (m, vector) => {
        let angle = arc(heading(vector) - heading(m.roll));
        let spin = vector.length() / m.radius;
        if (Math.abs(angle) > Math.PI / 2) { angle = arc(angle - Math.PI); spin = -spin; }
        return {angle, spin};
    };
    const paths = pods.map(m => [leg(m, diagonal), leg(m, side), leg(m, home)]);
    // Look across the first leg so the diagonal is visible against the tiles.
    shot.travelView = new T.Vector3(.07, 1.15, 1).normalize();
    shot.travelOffset = new T.Vector3();
    const position = new T.Vector3();
    const STEPS = [
        [0, 1, 'rest'], [1, 4.5, 'forward'], [4.5, 6.2, 'closeIn'],
        [6.2, 8.2, 'axle'], [8.2, 11.2, 'gearsDrive'], [11.2, 14.2, 'gearsSteer'],
        [14.2, 16.7, 'gearbox'], [16.7, 18.4, 'closeOut'], [18.4, 21.9, 'sideways'],
        [21.9, 23.5, 'aimHome'], [23.5, 27.5, 'home'], [27.5, 29.1, 'square']];
    const duration = STEPS.at(-1)[1];
    const intervals = Object.fromEntries(STEPS.map(([start, end, key]) => [key, [start, end]]));
    function sample(t) {
        const [from, to, what] = STEPS.find(([, end]) => t < end) || STEPS.at(-1);
        const progress = (t - from) / (to - from);
        const e = ease(progress);
        // Sample all turns from the timeline so reversing the scrollbar takes
        // each shaft and wheel back to the exact position it started from.
        const ramp = (name, start = 0, end = 1) => {
            const [a, b] = intervals[name];
            return T.MathUtils.smoothstep((t - a) / (b - a), start, end);
        };
        const first = ramp('forward', .16), strafe = ramp('sideways'), back = ramp('home');
        const axleTurn = ramp('axle', .2) * Math.PI;
        const wheelTurn = ramp('gearsDrive') * 2 * Math.PI;
        const shaftTurn = ramp('gearbox', .36) * 2 * Math.PI;
        pods.forEach((m, i) => {
            const [a, b, c] = paths[i];
            let angle = a.angle;
            if (what === 'gearsSteer') angle += Math.sin(e * Math.PI) * Math.PI / 2;
            if (what === 'closeOut') angle = T.MathUtils.lerp(a.angle, b.angle, e);
            if (what === 'sideways') angle = b.angle;
            if (what === 'aimHome') angle = T.MathUtils.lerp(b.angle, c.angle, e);
            if (what === 'home') angle = c.angle;
            if (what === 'square') angle = c.angle * (1 - e);
            m.angle = angle;
            const demo = axleTurn + wheelTurn + shaftTurn / (m.ringRatio * m.motorPerRing);
            m.spin = a.spin * first + b.spin * strafe + c.spin * back + Math.sign(a.spin) * demo;
            m.transmission();
        });
        position.copy(diagonal).multiplyScalar(first).addScaledVector(side, strafe).addScaledVector(home, back);
        body.makeTranslation(position.x, 0, position.z);
        for (const wheel of omnis) {
            zeroOmni(wheel);
            rollOmni(wheel, diagonal.x * first, diagonal.z * first);
            rollOmni(wheel, side.x * strafe, side.z * strafe);
            rollOmni(wheel, home.x * back, home.z * back);
            poseOmni(wheel);
        }

        const leaving = what === 'closeOut';
        const gearbox = what === 'gearbox', throughWheel = what === 'axle';
        shot.travel = ramp('forward', 0, .16) * (1 - ramp('closeIn'));
        shot.travelOffset.copy(diagonal).multiplyScalar((.5 - first) * .56 * shot.travel);
        shot.detail = ramp('closeIn') - ramp('closeOut');
        const axleBlend = throughWheel ? T.MathUtils.smoothstep(progress, 0, .25) * (1 - T.MathUtils.smoothstep(progress, .8, 1)) : 0;
        const inputBlend = gearbox ? T.MathUtils.smoothstep(progress, 0, .38) : leaving ? 1 : 0;
        shot.box.copy(podBox);
        shot.box.min.lerp(axleBox.min, axleBlend).lerp(inputBox.min, inputBlend);
        shot.box.max.lerp(axleBox.max, axleBlend).lerp(inputBox.max, inputBlend);
        shot.box.applyMatrix4(body);
        shot.direction.copy(across).lerp(alongCase, inputBlend).normalize();
        shot.hidden = shot.parts = null;
        shot.shellOpacity = null;
        if ((gearbox && inputBlend > .28) || (leaving && e < .06)) {
            const fade = leaving ? 1 - T.MathUtils.smoothstep(e, 0, .06) : T.MathUtils.smoothstep(progress, .28, .48);
            shot.hidden = fade > .6 ? cutaway : hideOtherInputs;
            shot.parts = shaftAndGear;
            shot.shellOpacity = 1 - .82 * fade;
        } else if (axleBlend > .25) {
            shot.hidden = hideRings;
            shot.parts = axle;
            shot.shellOpacity = 1 - .64 * axleBlend;
        } else if (!leaving && shot.detail > .52) {
            shot.hidden = hideFrame;
        }
        return what;
    }
    function manual() { for (const m of pods) m.transmission(); }
    // The two rings on each pod share steering and drive. Aim for the local ground velocity,
    // reversing the wheel when that's the shorter turn. Only its rolling component spins the axle.
    function drive(vx, vz, w, dt) {
        for (const wheel of omnis) {
            const x = vx + w * (wheel.origin.z - middle.z);
            const z = vz - w * (wheel.origin.x - middle.x);
            rollOmni(wheel, x * dt, z * dt);
            poseOmni(wheel);
        }
        for (const m of pods) {
            const x = vx + w * (m.centre.z - middle.z), z = vz - w * (m.centre.x - middle.x);
            if (Math.hypot(x, z) < 1e-4) continue;
            const target = Math.atan2(x, z) - heading(m.roll);
            let turn = arc(target - m.angle);
            if (Math.abs(turn) > Math.PI / 2) turn = arc(turn + Math.PI);
            m.angle += T.MathUtils.clamp(turn, -10 * dt, 10 * dt);
            const along = heading(m.roll) + m.angle;
            m.spin += (x * Math.sin(along) + z * Math.cos(along)) * dt / m.radius;
            m.transmission();
        }
    }
    function reset() {
        body.identity();
        shot.travel = shot.detail = 0;
        shot.travelOffset.set(0, 0, 0);
        shot.parts = shot.hidden = shot.shellOpacity = null;
        for (const wheel of omnis) { zeroOmni(wheel); poseOmni(wheel); }
        for (const m of pods) { m.angle = m.spin = 0; m.transmission(); }
    }
    reset();
    return {body, shot, duration, pace: 1, sample, manual, drive, reset, modules: pods, omnis, motion: {dx: 0, dz: 0, angle: 0}};
}

// On the desk, start with both motors visible. Hold the camera near the
// axle for the two inputs, then look down into the small spur stacks.
export function diffyPodTour(m,shot) {
    const focus=new Set([...m.gears,...m.axleParts]);
    const driveTrain=new Set([...focus,...m.motors]);
    const boxOf=list=>list.reduce((b,p)=>b.union(p.box),new T.Box3());
    const stack=new Set(m.gears.filter(p=>p.box.max.z<m.centre.z));
    // Hold the same sightline across both inputs. Only the gear-stack passage
    // looks down from above, then the camera returns to the original close-up.
    const whole = [1.25,.82,1.4], close = [1,.72,.75], above = [1,1.28,.75];
    const turn=2*Math.PI;
    return podStudy(m,shot,boxOf(m.pieces),[
        {key:'diffIntro',duration:6,travel:430,view:close,parts:driveTrain,roll:turn,sweep:Math.PI*.5},
        {key:'diffDesign',duration:3,travel:185,view:whole},
        {key:'diffDrive',duration:5,view:close,parts:focus,roll:turn},
        {key:'diffSteer',duration:5,view:close,parts:focus,steer:turn},
        {key:'diffGears',duration:5,view:above,parts:stack,roll:turn*.5},
        // With the bottom ring held, the upper ring drives and steers together.
        {key:'diffBoth',duration:6,view:close,parts:focus,steer:Math.PI,roll:Math.PI/m.ringRatio},
        {key:'diffPod',duration:6,view:whole,steer:Math.PI,roll:turn}
    ]);
}
