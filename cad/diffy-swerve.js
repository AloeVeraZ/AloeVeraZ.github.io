// The Simple Swerve Drive on the field (floor-robots.js `tour`): two differential swerve pods, each two
// motors turning two ring gears that both mesh the bevel on the wheel's axle (transmissions.js
// `fitDifferentialPod`). Its run shows what the rings do: turning against each other they spin the wheel
// and the robot drives; turning together they steer the pod. It drives forward, the view closes in on a
// pod's gears (the rest gone clear) while they first drive the wheel and then steer the pod round, drives
// sideways on the turned pods, and steers toward where it began and drives home, its pods square again.
// The same shape as holonomic.js's simulations: `sample(t)` poses it and gives the phase, `body` where it
// has driven, `shot` what the view looks at.
import * as T from 'three';
import {fitDifferentialPod} from './transmissions.js';

const up = new T.Vector3(0, 1, 0), ease = t => T.MathUtils.smoothstep(t, 0, 1);
const heading = v => Math.atan2(v.x, v.z), arc = a => Math.atan2(Math.sin(a), Math.cos(a));

export function createDiffySimulation(batches, bounds, parts) {
    const pod = /^swerve[ _]pod[ _]rev/i;
    const roots = parts.filter(p => pod.test(p.name) && !pod.test(p.parent?.name || ''));
    const pods = roots.map(root => fitDifferentialPod(batches, root)).filter(Boolean);
    if (!pods.length) throw new Error('No differential pods found');
    const body = new T.Matrix4(), shot = {detail: 0, wheel: 0, overview: 0, box: bounds.clone(), direction: null, parts: null};
    const size = bounds.getSize(new T.Vector3()), middle = bounds.getCenter(new T.Vector3());
    const distance = Math.max(size.x, size.z) * .9;
    // Each pod's way of rolling with its steering at 0 (a positive spin rolls it along axle × up).
    for (const m of pods) m.roll = m.axleAxis.clone().cross(up).setY(0).normalize();
    // The pod looked at close: the one nearest the viewer's side (+x, +z), its gears and wheel in focus.
    const shown = pods.reduce((a, b) => a.centre.x + a.centre.z > b.centre.x + b.centre.z ? a : b);
    const focus = new Set([...shown.gears, ...shown.wheel]);
    const gearBox = [...focus].reduce((box, piece) => box.union(piece.box), new T.Box3());
    const outward = shown.centre.clone().sub(middle).setY(0).normalize().multiplyScalar(1.2).add(new T.Vector3(.35, .75, .55)).normalize();

    // The steering that rolls a pod along `direction`, and which way its wheel must spin for it: of the
    // two headings that do, the one nearer square.
    const aim = (m, direction) => {
        let angle = arc(heading(direction) - heading(m.roll)), sign = 1;
        if (Math.abs(angle) > Math.PI / 2) { angle = arc(angle - Math.PI); sign = -1; }
        return {angle, sign};
    };
    const FORWARD = new T.Vector3(0, 0, 1), SIDE = new T.Vector3(1, 0, 0), HOME = new T.Vector3(-1, 0, -1).normalize();
    const forward = pods.map(m => aim(m, FORWARD)), sideways = pods.map(m => aim(m, SIDE)), home = pods.map(m => aim(m, HOME));
    // The run, in seconds: [from, to, what].
    const STEPS = [
        [0, 1, 'rest'], [1, 4.5, 'forward'],
        [4.5, 6.2, 'closeIn'], [6.2, 9.2, 'gearsDrive'], [9.2, 12.2, 'gearsSteer'], [12.2, 13.9, 'closeOut'],
        [13.9, 17.4, 'sideways'], [17.4, 19, 'aimHome'], [19, 23, 'home'], [23, 24.6, 'square']];
    const duration = STEPS[STEPS.length - 1][1], diagonal = Math.hypot(distance, distance);
    function sample(t) {
        const [from, to, what] = STEPS.find(([, end]) => t < end) || STEPS[STEPS.length - 1];
        const e = ease(T.MathUtils.clamp((t - from) / (to - from), 0, 1));
        // Each pod's steering and its wheel's turn through the run, each step's on top of the last's.
        pods.forEach((m, i) => {
            const roll = d => d / m.radius;
            let angle = 0, spin = roll(distance * (what === 'forward' ? e : t >= 4.5 ? 1 : 0)) * forward[i].sign;
            // At the pod looked at, the wheel turned a full time round by its rings, then the pod steered
            // round to sideways and back while its wheel holds still.
            if (m === shown) spin += Math.PI * 2 * (what === 'gearsDrive' ? e : t >= 9.2 ? 1 : 0);
            if (what === 'gearsSteer') angle = sideways[i].angle * Math.sin(e * Math.PI);
            if (what === 'closeOut') angle = sideways[i].angle * e;
            if (what === 'sideways') angle = sideways[i].angle;
            spin += roll(distance * (what === 'sideways' ? e : t >= 17.4 ? 1 : 0)) * sideways[i].sign;
            if (what === 'aimHome') angle = T.MathUtils.lerp(sideways[i].angle, home[i].angle, e);
            if (what === 'home') angle = home[i].angle;
            spin += roll(diagonal * (what === 'home' ? e : t >= 23 ? 1 : 0)) * home[i].sign;
            if (what === 'square') angle = home[i].angle * (1 - e);
            m.angle = angle; m.spin = spin;
            m.transmission();
        });
        // Where it has driven to.
        const x = what === 'sideways' ? distance * e : ['aimHome'].includes(what) ? distance : what === 'home' ? distance * (1 - e) : 0;
        const z = what === 'forward' ? distance * e : t >= 4.5 && t < 19 ? distance : what === 'home' ? distance * (1 - e) : 0;
        body.makeTranslation(x, 0, z);
        // The view in on the pod's gears while they work it, the rest of the robot clear.
        shot.detail = what === 'closeIn' ? e : what === 'closeOut' ? 1 - e : what === 'gearsDrive' || what === 'gearsSteer' ? 1 : 0;
        shot.box.copy(gearBox).applyMatrix4(body);
        shot.direction = outward;
        shot.parts = shot.detail > .45 ? focus : null;
        return what;
    }
    function manual() { for (const m of pods) m.transmission(); }
    function reset() { body.identity(); shot.detail = 0; shot.parts = null; for (const m of pods) { m.angle = m.spin = 0; m.transmission(); } }
    reset();
    return {body, shot, duration, pace: 1, sample, manual, reset, modules: pods, motion: {dx: 0, dz: 0, angle: 0}};
}

// The differential swerve module on its own (the desk's, holonomic.js): its run takes each way the
// rings can turn in turn, the view in on its gears and wheel and the rest gone clear. Turning against
// each other they spin the wheel while the pod holds; together they steer the pod while the wheel
// holds; one alone, the other held, does both at once. It is never opened into its parts.
// `tour(t)` poses `m` and `shot` and gives the phase and how far the module is opened.
export function diffyPodTour(m, shot) {
    const ramp = T.MathUtils.smootherstep;
    // The gears and everything on the wheel's axle (shaft, pinion, collars, spacers) stay solid.
    const focus = new Set([...m.gears, ...m.axleParts]);
    const box = [...focus].reduce((b, piece) => b.union(piece.box), new T.Box3());
    const view = m.axleAxis.clone().add(up.clone().multiplyScalar(.75)).add(m.axis.clone().cross(m.axleAxis).multiplyScalar(.55)).normalize();
    const STEPS = [[0, 5, 'diffDrive'], [5, 9.5, 'diffSteer'], [9.5, 14, 'diffBoth'], [14, 15.4, 'diffBack']];
    // (The view swings round the pod as the run goes, so scrolled through it the pod is seen from all round.)
    const turned = new T.Vector3(), SWING = 1.6;
    function tour(t) {
        const [from, to, what] = STEPS.find(([, end]) => t < end) || STEPS[STEPS.length - 1];
        const u = T.MathUtils.clamp((t - from) / (to - from), 0, 1), e = ease(u);
        // Two whole turns of the wheel, held through the rest of the run.
        let spin = Math.PI * 4 * (what === 'diffDrive' ? ease(T.MathUtils.clamp((t - 1) / 3.5, 0, 1)) : 1), angle = 0;
        if (what === 'diffSteer') angle = Math.PI / 2 * Math.sin(Math.PI * e);
        // The lower ring held still (angle = ratio × spin): steering and wheel turn together.
        if (what === 'diffBoth') { angle = Math.PI / 2 * Math.sin(Math.PI * e); spin += angle / m.ringRatio; }
        m.angle = angle; m.spin = spin;
        m.transmission();
        // In on the gears, and back out to the whole pod at the end.
        shot.detail = ramp(t, 0, 1.3) * (1 - ramp(t, 13.8, 15.4));
        shot.wheel = 1; shot.overview = 0;
        shot.underside = shot.detail;
        shot.direction = turned.copy(view).applyAxisAngle(m.axis, SWING * (t / STEPS[STEPS.length - 1][1] - .5)).normalize();
        shot.box = box;
        shot.parts = shot.detail > .45 ? focus : null;
        return {phase: what === 'diffBack' ? 'diffBoth' : what, open: 0};
    }
    tour.duration = STEPS[STEPS.length - 1][1];
    return tour;
}
