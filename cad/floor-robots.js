import * as T from 'three';
import { mergeGeometries } from './vendor/utils/BufferGeometryUtils.js';
import { realistic } from './finish.js';
import { quick } from './quick-pick.js';
import { podIsolation } from './drivetrain.js';
import { joint, rotate } from './transmissions.js';

// The three robots of the site's own viewers, on the floor under the desk, left to right, each at its
// true size and turned to face the room: OmniBot, the Kiwi Swerve (V2) and the A301 Swechanum, as
// those viewers render them. `about` is the project the sidebar names while it is looked at; `sim`
// its simulation ('joints': its viewer's own pivots, holonomic.js; 'drive': the A301 chassis'
// simulation, drivetrain.js); `field` it is taken on to the FTC field and driven there; `viewer` a
// click on it there opens its own viewer; `zUp` CAD standing z-up (as readAssembly takes it). Each
// faces the room with the way its simulation drives it forward (+z), so it drives that way on the field;
// `angle` turns it on the floor alone: the A301 and the Kiwi stand at 45° there, a corner (the A301's
// mecanum pod, a Kiwi wheel) out toward the viewer to be worked (the desk is made wide enough for it).
export const FLOOR = [
    {id: 'omnibot', file: 'models/$/omnibot/assembly.glb', about: 'omnibot', sim: 'joints', field: true, viewer: true, zUp: true},
    {id: 'kiwi-v2', file: 'models/$/kiwi-v2/assembly.glb', plate: 'models/$/kiwi-plate/assembly.glb', about: 'kiwi-v2', sim: 'joints', field: true, viewer: true, angle: Math.PI / 4},
    {id: 'swechanum', file: 'models/swechanum.glb', about: 'swechanum', sim: 'drive', field: true, viewer: true, zUp: true, angle: Math.PI / 4}
];
// How far in from the desk's ends the row starts (past its 4 cm sides), and how deep under the desk its middle
// stands: the turned A301 just clear of the panel across the desk's back (z .03-.05, from 0.2 m up).
// What `readAssembly` (inspection.js) reads of a GLTF parser, its node names: kept whole, each held its file's
// decoded copy for as long as the room was open (tens of megabytes a robot).
const slim = parser => ({associations: parser.associations, json: parser.json});
const END = .045, UNDER = .335;
// A pause that lets a frame through. In a background tab a timer waits a second or more and no frame is drawn,
// so it goes straight on: the room keeps loading while the visitor is in another tab.
const breath = () => document.hidden ? Promise.resolve() : new Promise(done => setTimeout(done));

// A model's meshes merged into one per material, in the model's own frame: the floor shows each robot
// in a few dozen draws instead of the thousand parts of its CAD. Its parts move only once it is looked
// at and its simulation is built (`settle`).
export async function merged(root) {
    root.updateMatrixWorld(true);
    const inverse = root.matrixWorld.clone().invert(), local = new T.Matrix4(), byMaterial = new Map(), group = new T.Group(), nodes = [];
    root.traverse(node => nodes.push(node));
    let since = performance.now();
    for (const node of nodes) {
        // A frame let through every so often: a robot's thousand parts took a third of a second.
        if (performance.now() - since > 25) { await breath(); since = performance.now(); }
        if (!node.isMesh || !node.visible) continue;
        local.multiplyMatrices(inverse, node.matrixWorld).premultiply(root.matrix);
        if (Array.isArray(node.material)) { const copy = new T.Mesh(node.geometry, node.material); copy.applyMatrix4(local); group.add(copy); continue; }
        // Plain floats: the CAD's quantized attributes neither merge nor take the matrix.
        const source = node.geometry, g = new T.BufferGeometry();
        for (const name of ['position', 'normal']) {
            const a = source.attributes[name];
            if (!a) continue;
            const out = new Float32Array(a.count * 3);
            for (let i = 0; i < a.count; i++) { out[i * 3] = a.getX(i); out[i * 3 + 1] = a.getY(i); out[i * 3 + 2] = a.getZ(i); }
            g.setAttribute(name, new T.BufferAttribute(out, 3));
        }
        g.setIndex(source.index ? Array.from(source.index.array) : Array.from({length: source.attributes.position.count}, (_, i) => i));
        if (!g.attributes.normal) g.computeVertexNormals();
        g.applyMatrix4(local);
        if (!byMaterial.has(node.material)) byMaterial.set(node.material, []);
        byMaterial.get(node.material).push(g);
    }
    for (const [material, list] of byMaterial) group.add(new T.Mesh(mergeGeometries(list), material));
    group.traverse(node => { if (node.isMesh) { node.receiveShadow = true; node.castShadow = false; } });
    return group;
}

// Every robot on the floor, loaded after the desk is up. Each stands in a holder at its footprint's
// middle (so it turns about itself), a `tip` inside turning it to face the room. Returns, once all are
// in, what a click picks: {id, about, box, object, floor}. Not yet in the scene: the room adds them.
export async function floorRobots(loader, revision, desk, reflection) {
    const load = file => loader.loadAsync(file.replace('$', revision)).catch(error => { console.warn('Not on the floor:', file, error); return null; });
    const loaded = await Promise.all(FLOOR.map(entry => Promise.all([load(entry.file), entry.plate ? load(entry.plate) : null])));
    const items = [];
    // A robot at a time, letting a frame through between them: built in one go they held the page
    // still for most of a second as the viewer opened.
    for (const [i, entry] of FLOOR.entries()) {
        await breath();
        const [gltf, plate] = loaded[i];
        if (gltf) items.push(await standRobot(entry, gltf, plate, reflection));
    }
    // Left to right along the floor under the desk, centred, the space between them even.
    const row = items;
    const span = desk.width - 2 * END, used = row.reduce((sum, item) => sum + item.floor.width, 0);
    const gap = Math.max(.03, (span - used) / Math.max(1, row.length - 1));
    let x = -(used + gap * (row.length - 1)) / 2;
    for (const item of row) {
        item.object.position.set(x + item.floor.width / 2 - item.floor.middle, 0, UNDER);
        x += item.floor.width + gap;
    }
    // Each in its own viewer's parts (its colours, wires, battery and switch, and the Kiwi without its
    // bumper, as readAssembly reads it), built before the room takes them, so the floor is never empty
    // (a frame let through between them); should that fail it stands as its CAD (`settle`).
    for (const item of items) {
        item.floor.home = {p: item.object.position.clone(), q: item.object.quaternion.clone()};
        item.object.updateMatrixWorld(true);
        await breath(); await settle(item, revision);
        item.box = new T.Box3().setFromObject(item.object);
    }
    return items;
}

// One robot as the floor and the garage (garage.js) stand it: merged into a few draws in a holder at its
// footprint's middle (so it turns about itself) on its lowest point, a `tip` inside turning it to face the
// room, ready for its simulation (`settle`) and the field. What a click picks: {id, about, object, floor}.
export async function standRobot(entry, gltf, plate, reflection) {
    const model = gltf.scene;
    // The Simple Swerve: finish the chassis and fit its hardware in the STEP coordinate frame.
    if (entry.id === 'diffy-swerve') (await import('./diffy-gears.js')).tidyDiffy(model, reflection);
    realistic(model, {envMap: reflection});
    if (plate) realistic(plate.scene, {envMap: reflection});
    model.rotation.x = entry.zUp ? -Math.PI / 2 : 0;
    model.updateMatrixWorld(true);
    // Measured on its CAD itself, stood in the tip for that: a merged copy made only to be measured and
    // shown until its parts were in held hundreds of megabytes (the Swechanum's alone 217) and seconds.
    const cad = plate ? [model, plate.scene] : [model];
    const holder = new T.Group(), tip = new T.Group();
    tip.rotation.y = entry.turn || 0; tip.add(...cad); holder.add(tip);
    // Its shown meshes only, to their vertices (`precise`): a turned robot's parts' boxes reach well past it (the Kiwi's by 14 cm).
    const bounds = precise => { const box = new T.Box3(); holder.updateMatrixWorld(true); holder.traverse(node => { if (node.isMesh && node.visible) box.expandByObject(node, precise); }); return box; };
    const box = bounds(false);
    tip.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
    holder.rotation.y = entry.angle || 0;
    const turned = bounds(true);
    // Wires and all (`settle`) a robot is a little wider than its CAD alone: 2 cm, kept clear.
    const width = turned.max.x - turned.min.x + .02, middle = (turned.min.x + turned.max.x) / 2;
    // Taken out again: its simulation reads it in its own frame (`settle`) and builds the parts it stands in.
    for (const root of cad) { tip.remove(root); root.updateMatrixWorld(true); }
    return {id: entry.id, about: entry.about, object: holder, floor: {entry, model, parser: slim(gltf.parser), plate, tip, width, middle}};
}

// A robot's simulation, built the first time it is looked at: its CAD read as its viewer reads it
// (inspection.js `readAssembly`), its parts drawn per batch, one instance each, moved by its joints.
// The merged floor copy is hidden once the parts are in. Null when it has none or it fails.
const sims = new WeakMap();
export function settle(item, revision) {
    const {entry} = item.floor;
    if (!entry.sim) return Promise.resolve(null);
    if (!sims.has(item)) sims.set(item, buildSim(item, revision).then(state => item.floor.state = state)
        .catch(error => { console.warn('Floor robot holds still', entry.id, error); item.floor.tip.add(item.floor.model, ...(item.floor.plate ? [item.floor.plate.scene] : [])); return null; }));
    return sims.get(item);
}
async function buildSim(item, revision) {
    const {entry, model, parser, plate, tip} = item.floor;
    const [{readDetailedAssembly, bindMotorWiring, poseMotorWiring}, {createSimulation}, {createImportedSimulation}, {assemblyMotion}, {fitDashboard}, joints, diffy] = await Promise.all([
        import('./inspection.js'), import('./drivetrain.js'), import('./holonomic.js'), import('./assembly-motion.js'), import('./pi-dashboards.js'),
        entry.sim === 'joints' ? fetch(`models/${revision}/${entry.id}/joints.json`).then(r => r.json()) : null,
        entry.sim === 'diffy' ? import('./diffy-swerve.js') : null]);
    // (The A301 chassis is y-up as exported, so it is read as an imported model is.)
    await breath();
    const {root, parts, batches, followers} = await readDetailedAssembly({scene: model, parser}, {
        id: entry.id, imported: !entry.zUp || entry.id === 'omnibot' || entry.id === 'diffy-swerve', turret: entry.id === 'omnibot'
    }, plate || undefined);
    // Kiwi V1's leads are left off: Aloe found its CAD's wiring a mess.
    if (entry.id === 'kiwi-v1') for (const batch of batches.values()) for (const piece of batch.pieces) if (piece.wiring) piece.hidden = true;
    // What its simulation stands beside it (the Kiwi's odometry wedge) rides with it; the viewer's floor grid doesn't.
    const props = new T.Group();
    // (The Simple Swerve's: its two differential pods driven by their rings, diffy-swerve.js.)
    const sim = diffy ? diffy.createDiffySimulation(batches, root.box, parts) : joints ? createImportedSimulation(entry.id, joints, batches, root.box, props, parts, {asBuilt: true}) : createSimulation(entry.id, batches, root.box, props, {ride: true});
    for (const grid of props.children.filter(c => c.type === 'GridHelper')) grid.removeFromParent();
    // Its Pi touchscreen shows its driver dashboard, as in its viewer, read from this simulation.
    const dashboard = fitDashboard(entry.id, batches, sim);
    const turret = entry.id === 'omnibot' ? fitTurret(batches, props) : null;
    // Its leads ride on what they plug into and settle in Jolt as it loads, hanging where they come to
    // rest (the battery's and the switch's leads among them), as in its viewer (`assemblyMotion`).
    bindMotorWiring(followers, batches);
    let state = null;
    const motion = assemblyMotion(entry.id, batches, followers, root.box, {physics: true, onReady: () => state && pose(state)});
    // The parts stand in the frame the model was read in, which is the tip's own.
    const rig = new T.Group(), drawn = [];
    for (const batch of batches.values()) {
        // (Tour-only pieces last, so at rest each drawn instance is its piece's own slot for a pick.)
        const pieces = batch.pieces.filter(piece => !piece.hidden).sort((a, b) => !!a.tourOnly - !!b.tourOnly);
        if (!pieces.length) continue;
        // The cables lit a little from within, as the viewer draws them.
        if (pieces[0].cableRadius) { batch.material.emissive.copy(batch.material.color); batch.material.emissiveIntensity = .2; }
        const mesh = new T.InstancedMesh(batch.geometry, batch.material, pieces.length);
        mesh.frustumCulled = false; mesh.receiveShadow = true;
        // As in its viewer, what a tour shot isn't about goes clear (`ghost`), and a steered pod's own
        // works stay as grey context round it (`context`; inspection.js `pose`).
        const ghost = new T.InstancedMesh(batch.geometry, GHOST, pieces.length), context = new T.InstancedMesh(batch.geometry, CONTEXT, pieces.length);
        // A pivot study's see-through parts keep their own colour (`podIsolation`).
        const clear = new T.InstancedMesh(batch.geometry, Object.assign(batch.material.clone(), {transparent: true, opacity: .24, depthWrite: false}), pieces.length);
        for (const m of [ghost, context, clear]) { m.userData.extra = true; m.frustumCulled = false; m.count = 0; m.visible = false; m.raycast = () => {}; }
        rig.add(mesh, ghost, context, clear);
        drawn.push({mesh, ghost, context, clear, pieces, material: batch.material, plywood: batch.plywood});
    }
    props.userData.extra = true;
    rig.add(props);
    state = {sim, drawn, followers, poseMotorWiring, motion, dashboard, turret, bounds: root.box, center: root.box.getCenter(new T.Vector3())};
    // Worked by hand (trainui-room.js `grabber`): its joints set from the modules' spin and angle, its screen reading them.
    state.hand = {sim, rig, pose: () => { sim.manual(0); pose(state); dashboard?.update(performance.now() / 1000, true); }};
    sim.reset?.();
    // Its tour's cues may not all be there for another chassis (the A301's has no `orient`): start square.
    for (const m of sim.modules || []) { if (!Number.isFinite(m.angle)) m.angle = 0; if (!Number.isFinite(m.spin)) m.spin = 0; }
    pose(state);
    tip.add(rig);
    // Stood on the floor by its own lowest point (a wire or wheel may reach below the CAD's).
    const holder = item.object, low = new T.Box3().setFromObject(rig).min.y - holder.getWorldPosition(new T.Vector3()).y;
    tip.position.y -= low; tip.updateMatrixWorld(true);
    item.box = new T.Box3().setFromObject(holder);
    return state;
}
// OmniBot's C920 rides on the 26 tooth gear, meshed with a 12 tooth servo pinion.
// Both axes are in the same CAD frame as the mounting screws in bought-parts.js.
function fitTurret(batches, props) {
    const hub = joint(new T.Vector3(.092, 0, .0531), UP);
    const pinion = joint(new T.Vector3(.05958, 0, -.00321), UP);
    let lens;
    for (const {pieces} of batches.values()) for (const p of pieces) {
        const {name, parent} = p.part;
        if (name === 'USB camera') { p.joint = hub; lens = p.matrix; }
        else if (p.shell && name === 'COMPOUND' && parent?.name === 'bearing side' && p.box.min.y > .08) {
            // The large gear starts at 85 mm, the small one at 120 mm.
            p.joint = p.box.min.y > .11 ? pinion : hub;
        } else if (name.startsWith('M3 x 50 bolt ')) p.joint = hub;
        else if (/^Servo (gear|horn) screw/.test(name) || (name === 'SOLID' && parent?.name === 'servo w/ horn')) p.joint = pinion;
    }
    if (!lens) return null;
    const pivot = new T.Group();
    pivot.position.copy(hub.origin);
    props.add(pivot);
    return {
        pivot, lens,
        get angle() { return pivot.rotation.y; },
        set(angle) {
            pivot.rotation.y = angle;
            rotate(hub, angle);
            rotate(pinion, -angle * 26 / 12);
        }
    };
}

// The C920 mesh origin is the front face of the lens, looking down its local -Z.
export function mountWebcam(item, camera) {
    const turret = item.floor.state?.turret;
    if (!turret) return false;
    camera.position.setFromMatrixPosition(turret.lens).sub(turret.pivot.position);
    camera.quaternion.setFromRotationMatrix(turret.lens);
    turret.pivot.add(camera);
    return true;
}

const placed = new T.Matrix4();
// What a tour shot isn't about stays as a faint outline of itself, never gone (Aloe: nothing outright hidden).
const GHOST = new T.MeshBasicMaterial({color: 0x70818b, transparent: true, opacity: .09, depthWrite: false});
const CONTEXT = new T.MeshLambertMaterial({color: 0x42484e, transparent: true, opacity: .42, depthWrite: false});
const PLATE = /plates?|panel|^Hardware$|^28\d\d-|91390A|screw|bolt|\bnut\b|collar|e-clip|^2303-/i;
const under = (part, above) => { for (; part; part = part.parent) if (part === above) return true; return false; };
function preparePose({followers, poseMotorWiring, motion}) {
    poseMotorWiring(followers);
    motion.update(0, null);
}
function pose(state) { preparePose(state); drawPose(state); }
function drawPose({sim, drawn, motion, playing, driven}, panFade = 0) {
    const preview = playing || !!driven;
    const focus = sim.shot?.parts, pod = sim.shot?.steeringPod, hidden = sim.shot?.hidden, size = new T.Vector3();
    const installed = sim.shot?.phase === 'mecanumMotors';
    for (const {mesh, ghost, context, clear, pieces, material, plywood} of drawn) {
        if (plywood) mesh.material = sim.shot.phase === 'forward' ? plywood : material;
        // With nothing in focus every piece stands solid in its own slot, as a pick by instance expects.
        if (clear.count && !panFade) clear.material.opacity = .24;
        mesh.count = ghost.count = context.count = clear.count = 0;
        for (const p of pieces) {
            // The 14:20 study replaces the CAD gears during playback and driving.
            if ((p.tourOnly && !preview) || (p.inspectionOnly && preview)) continue;
            if (hidden?.has(p.part)) continue;
            let into = mesh;
            // The same aluminum pan covers both A301 frames. Looking up through
            // it reveals the mounts and the electronics between the corners.
            if (panFade && p.part.name === 'CNC plates') {
                into = clear;
                clear.material.opacity = 1 - .91 * panFade;
            } else if (focus && !focus.has(p.part) && !focus.has(p)) {
                into = installed ? context : ghost;
                if (sim.shot.shellOpacity != null) {
                    into = clear;
                    clear.material.opacity = sim.shot.shellOpacity;
                }
                const isolated = pod && under(p.part, pod) ? podIsolation(p.part) : null;
                if (isolated) into = isolated === 'solid' ? mesh : clear;
                else if (pod && under(p.part, pod)) {
                    let plate = false;
                    for (let part = p.part; part; part = part.parent) if (PLATE.test(part.name)) plate = true;
                    if (p.part.name === 'COMPOUND') { p.box.getSize(size); plate ||= size.y < .012 && Math.max(size.x, size.z) > .045; }
                    if (!plate) into = context;
                }
            }
            into.setMatrixAt(into.count++, motion.transform(p, placed).premultiply(sim.body).multiply(p.matrix));
        }
        for (const m of [mesh, ghost, context, clear]) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; m.boundingSphere = null; }
    }
}

// Where the view stands to look at one on the floor: straight in front of it and a little above,
// low enough to see in under the desk's top, the whole robot in view whatever the shape.
export function closeUp(item, camera) {
    const middle = item.box.getCenter(new T.Vector3()), size = item.box.getSize(new T.Vector3());
    const reach = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    const away = 1.8 * Math.max(size.y / 2 / reach, Math.max(size.x, size.z) / 2 / (reach * camera.aspect)) + size.z / 2;
    return {middle, eye: new T.Vector3(0, .42, 1).normalize().multiplyScalar(Math.max(.45, away)).add(middle)};
}

// On the field it plays its own viewer's tour once, as that viewer's Run simulation plays it
// (inspection.js `render`, `frameTour`, `smoothTour`, `openingSwing`, `easeHome`): the lead at its own
// speed and the rest at the viewer's pace, the camera swinging round and in for the first three
// seconds, framing each phase's parts from the simulation's `shot` as the viewer does, run through the
// same spring, and back round to where it began over the last 1.3. The viewer's camera is orthographic:
// its height is taken as what this perspective view's height takes in at the target. `tour(item)`
// gives a step: from the time since the tour began and the view's camera, where the view stands (its
// `middle` and `eye`, in the world), or null once the tour is over. Null with no simulation.
// A close-up of a part keeps room round it (the part about three quarters of the view): the robot stays the thing seen.
const CLOSE_UP = 1.35;
const HOME = new T.Vector3(1.25, .82, 1.4).normalize(), UP = new T.Vector3(0, 1, 0);
const VIEW = {hinge: new T.Vector3(1, 1.5, .85).normalize(), wheel: new T.Vector3(.88, .58, 1.35).normalize(),
    exploded: new T.Vector3(.82, .9, 1.55).normalize(), spline: new T.Vector3(-.47, .32, -1.55).normalize(),
    transmission: new T.Vector3(1.65, .72, .7).normalize(), omnibot: new T.Vector3(1.6, .38, .42).normalize()};
// Reserve the end of one relevant sentence per robot for a view from below.
// Finish the roll, orbit or assembly first. A static introduction needs less time.
const INSPECT = {
    omnibot: {phase: 'omniPrinted', before: .32, height: 1.18},
    'kiwi-v1': {phase: 'kiwiIntro', before: .18},
    'kiwi-v2': {phase: 'forward', before: .04, pan: true, height: 1.1},
    'diffy-swerve': {phase: 'rest', before: .15},
    swechanum: {phase: 'assemble', before: .35},
    mecanum: {phase: 'assemble', before: .35}
};
export function tour(item, quotes = []) {
    const state = item.floor.state;
    if (!state) return null;
    const {sim, drawn, bounds} = state, drive = ['joints', 'diffy'].includes(item.floor.entry.sim), pieces = drawn.flatMap(d => d.pieces.filter(p => !p.tourOnly).map(p => [d.mesh.geometry, p]));
    const span = Math.max(...bounds.getSize(new T.Vector3()).toArray()), body = new T.Box3();
    for (const [, p] of pieces) if (!p.wiring) body.union(p.box);
    const omni = item.id === 'omnibot', center = body.getCenter(new T.Vector3()), transmission = omni ? VIEW.omnibot : VIEW.transmission;
    const lead = sim.lead || 0, pace = sim.pace ?? sim.duration / T.MathUtils.clamp(sim.duration, 15, 19.5);
    const eye = new T.OrthographicCamera(), box = new T.Box3(), size = new T.Vector3(), v = new T.Vector3(), m = new T.Matrix4();
    const look = (target, direction) => { eye.position.copy(target).addScaledVector(direction, span * 4); eye.lookAt(target); eye.updateMatrixWorld(true); return eye.matrixWorldInverse; };
    const heightFor = (b, aspect) => { box.copy(b).applyMatrix4(eye.matrixWorldInverse).getSize(size); return Math.max(size.y, size.x / aspect); };
    // A drive's footprint in cells and its outline from the home view, once (inspection.js `cacheDriveFootprint`).
    const cells = new Map(), outline = new T.Box3();
    look(center, HOME);
    for (const [geometry, p] of pieces) {
        const position = geometry.attributes.position, index = p.shell ? geometry.index.array : null, count = index?.length ?? position.count;
        m.multiplyMatrices(eye.matrixWorldInverse, p.matrix);
        if (drive) for (let n = 0; n < count; n += Math.max(1, Math.floor(count / 600))) outline.expandByPoint(v.fromBufferAttribute(position, index ? index[n] : n).applyMatrix4(m));
        for (let n = 0; n < count; n += Math.max(1, Math.floor(count / 180))) {
            v.fromBufferAttribute(position, index ? index[n] : n).applyMatrix4(p.matrix);
            const k = Math.floor((v.x - bounds.min.x) * 12 / span) + Math.floor((v.z - bounds.min.z) * 12 / span) * 32;
            if (!cells.has(k)) cells.set(k, new T.Box3());
            cells.get(k).expandByPoint(v);
        }
    }
    if (!drive) outline.copy(bounds).applyMatrix4(eye.matrixWorldInverse);
    const homeHeight = aspect => Math.max(2 * Math.max(-outline.min.y, outline.max.y), 2 * Math.max(-outline.min.x, outline.max.x) / aspect) * 1.16;
    const smooth = {on: false, time: 0, target: new T.Vector3(), offset: new T.Vector3(), targetV: new T.Vector3(), offsetV: new T.Vector3(), height: 0, heightV: 0};
    const damp = (x, speed, goal, dt) => { const e = Math.exp(-9 * dt), carry = (speed + 9 * (x - goal)) * dt; return [goal + (x - goal + carry) * e, (speed - 9 * carry) * e]; };
    const target = new T.Vector3(), direction = new T.Vector3(), visible = new T.Box3(), angles = new T.Spherical(), home = new T.Spherical().setFromVector3(HOME);
    // Orthographic extents alone clip the nearest corner of a wide robot.
    // Fit the sampled footprint in perspective from the actual camera heading.
    // Each cell carries its own depth so empty corners do not shrink the model.
    function fitChassis(middle, away, aspect, tangent) {
        m.multiplyMatrices(look(middle, v.copy(away).normalize()), sim.body);
        let distance = 0;
        for (const cell of cells.values()) {
            box.copy(cell).applyMatrix4(m);
            const half = Math.max(box.max.y, -box.min.y, box.max.x / aspect, -box.min.x / aspect);
            distance = Math.max(distance, span * 4 + box.max.z + half * 1.085 / tangent);
        }
        return distance;
    }
    // Sample the run once for the times of its quotes. Adjacent moves on the same words, such as
    // opening and closing a hinge, share one stretch of scrolling.
    // And how far over the floor it goes (`reach`, in its holder's frame: the corners of its body as the
    // run moves it), for the field to start it where the whole run stays inside its walls.
    const byPhase = new Map(quotes.map(q => [q.phase, q.quote])), beats = [];
    const reach = new T.Box3(), toHolder = holderFrame(item), corner = new T.Vector3();
    for (let wall = 0; ; wall += .05) {
        const seconds = wall < lead ? wall : lead + (wall - lead) * pace;
        if (seconds >= sim.duration) break;
        const quote = byPhase.get(sim.sample(seconds));
        if (quote && quote !== beats.at(-1)?.quote) beats.push({quote, start: beats.length ? wall * 1000 : 0});
        for (let k = 0; k < 8; k++) reach.expandByPoint(corner.set(k & 1 ? body.max.x : body.min.x, k & 2 ? body.max.y : body.min.y, k & 4 ? body.max.z : body.min.z).applyMatrix4(sim.body).applyMatrix4(toHolder));
        // Taken apart, its parts spread past its body: each counted where it goes.
        if (!drive && sim.explosion > 0) {
            pose(state);
            for (const [, p] of pieces) reach.union(box.copy(p.box).applyMatrix4(state.motion.transform(p, m).premultiply(sim.body)).applyMatrix4(toHolder));
        }
    }
    rest(item);
    const inspect = INSPECT[item.id], i = beats.findIndex(b => b.quote === byPhase.get(inspect?.phase));
    const start = beats[i]?.start, end = beats[i + 1]?.start;
    const parked = start !== undefined && end ? T.MathUtils.lerp(start, end - 50, inspect.before) : Infinity;
    const until = sim.cueEnd?.[inspect?.phase];
    const finish = until ? (lead + (until - lead) / pace) * 1000 : end - 50;
    // A sampled cue boundary can be up to 50 ms late. Start the wheels at
    // their actual resting angles while the chassis is still on the ground.
    const begin = inspect?.pan ? (lead + (sim.cueStart[inspect.phase] - lead) / pace) * 1000 + .01 : start;
    const below = omni ? new T.Vector3(.26, -1, .15) : new T.Vector3(0, -1, .32);
    const base = center.clone().setY(body.min.y + span * .12);
    if (omni) base.copy(sim.pivot).setY(body.min.y + .08).addScaledVector(below.clone().setY(0), .145);
    below.normalize();
    const fill = item.object.parent?.userData.fill, bounce = new T.Vector3(.15, -.37, .04);
    let phase = '', liftedAt = -Infinity;
    const step = (ms, camera, still = false) => {
        const now = performance.now(), gap = (now - smooth.wall) / 1000, aspect = camera.aspect;
        if (ms >= step.ms - 1) { rest(item); return null; }
        // A fast flick can outrun the camera. Keep the chassis parked until the
        // wheels touch down, then catch up smoothly in either direction.
        const landing = !still && state.playing && gap > 0 && gap < .5 && smooth.wall - liftedAt < 140;
        if (landing) {
            ms = T.MathUtils.lerp(T.MathUtils.clamp(ms, parked, end - 50), ms, T.MathUtils.smoothstep(smooth.wall - liftedAt, 0, 140));
        }
        let reveal = 0;
        if (ms >= start && ms < end) {
            // Most robots finish their motion before lifting. On Kiwi V2 run
            // the pods only while the camera is steady under the belly pan.
            const t = (ms - parked) / (end - 50 - parked);
            const enter = inspect.pan ? .22 : .32, leave = inspect.pan ? .82 : .72;
            reveal = T.MathUtils.smoothstep(t, 0, enter) * (1 - T.MathUtils.smoothstep(t, leave, .95));
            const progress = inspect.pan ? T.MathUtils.smoothstep(t, enter, leave) : Math.min(1, (ms - start) / (parked - start));
            ms = T.MathUtils.lerp(begin, finish - .01, progress);
        }
        const wall = Math.max(0, ms / 1000), seconds = wall < lead ? wall : lead + (wall - lead) * pace;
        phase = sim.sample(seconds) || phase;
        state.playing = ms > 0;
        preparePose(state);
        state.dashboard?.update(seconds, true);
        const {detail, wheel, overview, underside} = sim.shot, focus = sim.shot.box;
        let height;
        if (drive) {
            target.copy(center).applyMatrix4(sim.body);
            direction.copy(HOME);
            if (sim.shot.travel) {
                direction.lerp(sim.shot.travelView, sim.shot.travel).normalize();
                target.add(sim.shot.travelOffset);
            }
            m.multiplyMatrices(look(target, direction), sim.body);
            box.makeEmpty();
            const cell = new T.Box3();
            for (const c of cells.values()) box.union(cell.copy(c).applyMatrix4(m));
            const half = Math.max(box.max.y, -box.min.y, box.max.x / aspect, -box.min.x / aspect);
            const wide = T.MathUtils.lerp(homeHeight(aspect), half * 2.24, T.MathUtils.smoothstep(Math.min(seconds, sim.duration - seconds), 0, .65));
            if (detail) {
                target.lerp(focus.getCenter(v), detail);
                direction.lerp(sim.shot.direction || transmission, detail).normalize();
                look(target, direction);
            }
            height = detail ? T.MathUtils.lerp(wide, heightFor(focus, aspect) * CLOSE_UP, detail) : wide;
        } else {
            visible.makeEmpty();
            for (const [, p] of pieces) {
                if (sim.shot.hidden?.has(p.part)) continue;
                visible.union(box.copy(p.box).applyMatrix4(state.motion.transform(p, m).premultiply(sim.body)));
            }
            visible.getCenter(target).lerp(focus.getCenter(v), detail);
            direction.copy(VIEW.hinge).lerp(phase === 'mecanumPower' ? VIEW.spline : VIEW.wheel, wheel);
            if (sim.shot.opening) direction.lerp(sim.shot.openingView, sim.shot.opening).normalize();
            if (underside) direction.lerp(sim.shot.direction, underside).normalize();
            direction.lerp(HOME, 1 - detail).lerp(VIEW.exploded, overview).normalize();
            look(target, direction);
            // The nearest wheel comes toward the camera as the corners separate.
            // Allow for that perspective beyond the flat bounding box.
            const wide = heightFor(visible, aspect) * (1.14 + .2 * overview);
            height = T.MathUtils.lerp(Math.max(homeHeight(aspect), wide), heightFor(focus, aspect) * CLOSE_UP, detail);
        }
        if (reveal) {
            target.lerp(v.copy(base).applyMatrix4(sim.body), reveal);
            direction.lerp(below, reveal).normalize();
            height = T.MathUtils.lerp(height, span * Math.max(inspect.height ?? 1.25, 1.28 / aspect), reveal);
        }
        // The viewer's spring, about a tenth of a second behind, on the wall clock: scrolled (the run's own
        // clock jumping on and back), the view still pans there rather than cutting.
        const quick = (smooth.offset.y < 0 && direction.y > 0) || phase === 'kiwiEncoders';
        const dt = Math.min(.1, gap * (quick ? 2 : 1)), offset = direction.clone().multiplyScalar(span * 4);
        smooth.wall = now;
        // (Put straight there the first time, or come back to after a while away.)
        if (still || !smooth.on || !(gap > 0) || gap > .5) Object.assign(smooth, {on: true, height, heightV: 0}), smooth.target.copy(target), smooth.offset.copy(offset), smooth.targetV.set(0, 0, 0), smooth.offsetV.set(0, 0, 0);
        else {
            for (const axis of ['x', 'y', 'z']) {
                [smooth.target[axis], smooth.targetV[axis]] = damp(smooth.target[axis], smooth.targetV[axis], target[axis], dt);
                [smooth.offset[axis], smooth.offsetV[axis]] = damp(smooth.offset[axis], smooth.offsetV[axis], offset[axis], dt);
            }
            [smooth.height, smooth.heightV] = damp(smooth.height, smooth.heightV, height, dt);
        }
        smooth.time = ms;
        const middle = smooth.target.clone(), away = smooth.offset.clone();
        // The Swechanum's view goes half round as its card says its mecanum wheels roll free (`drive`), so it
        // drives toward the view, not out past the field's wall, and back round as it parks and comes home.
        // A beat that goes round the whole robot (`shot.orbit`, 0 to 1: Kiwi V1's drive forward) once round.
        let turn = 2 * (sim.shot.orbit || 0);
        if (item.id === 'swechanum' && sim.cueStart?.drive !== undefined)
            turn += T.MathUtils.smootherstep(seconds, sim.cueStart.drive, sim.cueEnd.drive) - T.MathUtils.smootherstep(seconds, sim.cueStart.park, sim.duration);
        if (turn) away.applyAxisAngle(UP, Math.PI * turn);
        let zoom = 1;
        // Swung round and in over the first three seconds...
        if (item.id !== 'diffy-swerve' && ms <= 3400) { const e = T.MathUtils.smootherstep(ms, 0, item.id === 'kiwi-v1' ? finish : 3000); away.applyAxisAngle(UP, (1 - e) * 1.15); zoom = .74 + .26 * e; }
        // ...and back round to the view it began from over the last 1.3.
        const left = (sim.duration - seconds) / pace;
        if (left <= 1.3) {
            const e = T.MathUtils.smoothstep(1 - left / 1.3, 0, 1);
            angles.setFromVector3(away);
            middle.lerp(center, e);
            const turn = home.theta - angles.theta;
            away.setFromSphericalCoords(angles.radius, T.MathUtils.lerp(angles.phi, home.phi, e), angles.theta + Math.atan2(Math.sin(turn), Math.cos(turn)) * e);
            zoom = T.MathUtils.lerp(zoom, 1, e);
        }
        const tangent = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
        const distance = smooth.height / (2 * zoom * tangent);
        const wideView = 1 - Math.max(detail, reveal, overview);
        const fit = wideView > 0 ? fitChassis(middle, away, aspect, tangent) : 0;
        away.setLength(Math.max(distance, fit * wideView));
        const world = state.hand.rig.matrixWorld, length = away.length();
        if (fill) fill.light.position.copy(fill.home);
        if (reveal || landing) {
            // Raise the robot with the actual camera arc, after damping. This keeps
            // the lens above the tiles even when the reader reverses mid lift.
            const lift = Math.max(0, span * .1 - away.y);
            if (lift > 0) liftedAt = now;
            v.setFromMatrixPosition(sim.body);
            v.y += lift;
            sim.body.setPosition(v);
            middle.y += lift;
            // Borrow the garage's fill for the unlit underside. Adding or
            // removing a light here would recompile the entire scene.
            if (fill) fill.light.position.lerp(v.copy(middle).applyMatrix4(world).add(bounce), T.MathUtils.smoothstep(lift, 0, .33));
        }
        drawPose(state, inspect?.phase === 'assemble' ? T.MathUtils.smoothstep(-away.y / length, .1, .7) : 0);
        middle.applyMatrix4(world);
        return {middle, eye: away.transformDirection(world).multiplyScalar(length).add(middle), phase};
    };
    // How long the whole run is, in the tour's own ms: the scroll bar's length (debrief.js `scrub`).
    step.ms = (lead + Math.max(0, sim.duration - lead) / pace) * 1000 + 1; // (a hair over: rounding left it short of the end)
    step.reach = reach;
    // Finish the motion while its sentence is visible. Allow a little more
    // scrolling for long moves, such as the orbit around the Kiwi chassis.
    step.beats = beats.map((b, i) => {
        const duration = (beats[i + 1]?.start ?? step.ms) - b.start;
        return {...b, from: b.start / step.ms, travel: b.start === start ? 420 : T.MathUtils.clamp(duration * .15, 290, 420)};
    });
    // Hold the final pose through any intervening prose. The next motion starts
    // when its own quote reaches the middle, in either scroll direction.
    step.read = (progress, places) => {
        if (!places || !beats.length) return {ms: progress * step.ms};
        for (const [i, beat] of beats.entries()) {
            const from = places.at.get(beat.quote), to = places.end.get(beat.quote);
            if (progress < from) return {ms: beat.start};
            if (progress < to) {
                const settled = places.settle.get(beat.quote);
                const t = Math.min(1, (progress - from) / (settled - from));
                // Starts were sampled every 50 ms. Hold on the last sample
                // of this phase so the next closeup never appears early.
                const last = beats[i + 1] ? beats[i + 1].start - 50 : step.ms - 2;
                return {quote: beat.quote, ms: T.MathUtils.lerp(beat.start, last, t)};
            }
        }
        return {ms: step.ms - 2};
    };
    return step;
}
// Back at rest where it stands: square, every wheel still.
export function rest(item) {
    const state = item.floor.state;
    if (!state) return;
    state.playing = false;
    const fill = item.object.parent?.userData.fill;
    if (fill) fill.light.position.copy(fill.home);
    state.driven = null;
    state.panAngle = 0;
    state.turret?.set(0);
    state.sim.reset?.();
    for (const m of state.sim.modules || state.sim.stations || []) m.spin = m.angle = 0;
    state.hand.pose();
    state.dashboard?.update(0, false);
}
// Driven by hand on the field once its run is over, as a driver's TeleOp drives a holonomic chassis:
// `want` is the stick, {x, z} the way to go over the field (world x and z, each -1 to 1) and `turn`
// (-1 to 1, + anticlockwise from above). The chassis' speed follows it no quicker than its motors could
// (a trapezoid profile: so many m/s² and rad/s² up to its top speed), the wheels and pods worked by its
// own simulation (`sim.drive`) from that speed, and the robot moved over the field, kept inside its walls.
// The Swechanum drives on its mecanum wheels or on its swerve pods (`flip` rolls it from one to the other,
// over 1.2 s, slowing to a stop first). Returns how far it moved, for the view to follow.
const TOP = {speed: 1.1, turn: 3.2, accel: 2.6, turnAccel: 9};
// From its simulation's frame (the rig, before `sim.body`) into its holder's: what a footprint is drawn in.
const holderFrame = item => { item.object.updateMatrixWorld(true); return item.object.matrixWorld.clone().invert().multiply(item.floor.state.hand.rig.matrixWorld); };
// Its footprint over the floor as it stands now: the convex hull, seen from above in its holder's frame,
// of its own parts' points (a Kiwi's is a triangle, the A301's a square with its pods out at the corners).
function footprint(item) {
    const {drawn, sim} = item.floor.state, m = new T.Matrix4(), frame = holderFrame(item).multiply(sim.body), v = new T.Vector3(), points = [];
    for (const {mesh, pieces} of drawn) {
        const position = mesh.geometry.attributes.position, every = Math.max(1, Math.floor(position.count / 40));
        for (const p of pieces) {
            if (p.wiring || p.tourOnly) continue;
            m.multiplyMatrices(frame, p.matrix);
            for (let n = 0; n < position.count; n += every) { v.fromBufferAttribute(position, n).applyMatrix4(m); points.push([v.x, v.z]); }
        }
    }
    return hull(points);
}
// Andrew's monotone chain: the convex hull of [x, z] points, anticlockwise.
export function hull(points) {
    points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lower = [], upper = [];
    for (const p of points) { while (lower.length > 1 && cross(lower.at(-2), lower.at(-1), p) <= 0) lower.pop(); lower.push(p); }
    for (const p of points.slice().reverse()) { while (upper.length > 1 && cross(upper.at(-2), upper.at(-1), p) <= 0) upper.pop(); upper.push(p); }
    return lower.slice(0, -1).concat(upper.slice(0, -1));
}
// A rigid chassis meeting a wall: velocity (vx, vz) and spin w (rad/s about +y) of its middle, a contact
// at r from the middle, the wall's normal n pointing back into the field. The part of the contact's
// speed into the wall bounces back at `bounce` of it, an impulse through the contact, so a corner
// striking at an angle turns the chassis as well as stopping it. Mass 1, `inertia` its moment over that.
export function wallImpulse(v, w, r, n, inertia, bounce = .3) {
    const into = (v.x + w * r.z) * n.x + (v.z - w * r.x) * n.z;
    if (into >= 0) return {v, w, hit: 0};
    const arm = r.z * n.x - r.x * n.z, j = -(1 + bounce) * into / (1 + arm * arm / inertia);
    return {v: {x: v.x + j * n.x, z: v.z + j * n.z}, w: w + arm * j / inertia, hit: -into};
}
export function drive(item, want, dt) {
    const state = item.floor.state, holder = item.object;
    if (!state?.sim.drive) return null;
    const turret = state.turret, idle = !driving(item) && !want.x && !want.z && !want.turn;
    // Right is negative yaw. Releasing the control leaves the camera where it was aimed.
    if (want.pan) {
        const next = T.MathUtils.clamp(state.panAngle - want.pan * 1.6 * dt, -Math.PI / 2, Math.PI / 2);
        state.panAngle = next;
        if (turret && next !== turret.angle) {
            turret.set(next);
            if (idle) pose(state); // A pan alone doesn't need chassis physics.
        }
    }
    if (idle) return null;
    const d = state.driven ??= {vx: 0, vz: 0, w: 0, fold: 0, to: 0};
    const rolling = d.fold !== d.to, h = holder.rotation.y, c = Math.cos(h), s = Math.sin(h);
    // The stick in the robot's own frame (world into the holder's), nothing while it rolls over.
    const ax = rolling ? 0 : want.x * c - want.z * s, az = rolling ? 0 : want.x * s + want.z * c, len = Math.hypot(ax, az);
    const k = len > 1 ? 1 / len : 1, slew = (v, goal, a) => v + T.MathUtils.clamp(goal - v, -a * dt, a * dt);
    d.vx = slew(d.vx, ax * k * TOP.speed, TOP.accel); d.vz = slew(d.vz, az * k * TOP.speed, TOP.accel);
    d.w = slew(d.w, rolling ? 0 : want.turn * TOP.turn, TOP.turnAccel);
    if (rolling && Math.hypot(d.vx, d.vz) < .02 && Math.abs(d.w) < .05) d.fold = T.MathUtils.clamp(d.fold + Math.sign(d.to - d.fold) * dt / 1.2, 0, 1);
    state.sim.drive(d.vx, d.vz, d.w, dt, T.MathUtils.smootherstep(d.fold, 0, 1));
    pose(state);
    state.dashboard?.update(performance.now() / 1000, true);
    const before = holder.position.clone();
    holder.rotation.y += d.w * dt;
    holder.position.x += (d.vx * c + d.vz * s) * dt;
    holder.position.z += (-d.vx * s + d.vz * c) * dt;
    // The walls: its own footprint (taken again once it has rolled over) against each, pushed back out by
    // as far as it went in, and the impact turned into a bounce through the corner that struck.
    if (!d.hull || d.hullFold !== d.fold && d.fold === d.to) {
        d.hull = footprint(item); d.hullFold = d.fold;
        const xs = d.hull.map(p => p[0]), zs = d.hull.map(p => p[1]), a = Math.max(...xs) - Math.min(...xs), b = Math.max(...zs) - Math.min(...zs);
        d.inertia = (a * a + b * b) / 12;
    }
    const h2 = holder.rotation.y, c2 = Math.cos(h2), s2 = Math.sin(h2), W = FIELD / 2;
    let v = {x: d.vx * c2 + d.vz * s2, z: -d.vx * s2 + d.vz * c2}, w = d.w, hit = 0;
    for (const [axis, side] of [['x', 1], ['x', -1], ['z', 1], ['z', -1]]) {
        let deepest = null, depth = 0;
        for (const [px, pz] of d.hull) {
            const r = {x: px * c2 + pz * s2, z: -px * s2 + pz * c2}, go = side * (holder.position[axis] + r[axis]) - W;
            if (go > depth) { depth = go; deepest = r; }
        }
        if (!deepest) continue;
        holder.position[axis] -= side * depth;
        const n = {x: axis === 'x' ? -side : 0, z: axis === 'z' ? -side : 0}, out = wallImpulse(v, w, deepest, n, d.inertia);
        v = out.v; w = out.w; hit = Math.max(hit, out.hit);
    }
    d.vx = v.x * c2 - v.z * s2; d.vz = v.x * s2 + v.z * c2; d.w = w;
    holder.updateMatrixWorld(true);
    item.box = new T.Box3().setFromObject(holder);
    return Object.assign(holder.position.clone().sub(before), {hit});
}
// The Swechanum rolled over to its other drivetrain; false while it is already rolling (or can't).
export function flip(item) {
    const state = item.floor.state;
    if (item.id !== 'swechanum' || !state?.sim.drive) return false;
    const d = state.driven ??= {vx: 0, vz: 0, w: 0, fold: 0, to: 0};
    if (d.fold !== d.to) return false;
    d.to = 1 - d.to;
    return true;
}
export const mode = item => item.floor.state?.driven?.to ? 'swerve' : 'mecanum';
// Whether it is still on the move (speeding, slowing or rolling over), so the view keeps every frame.
export const driving = item => { const d = item.floor.state?.driven; return !!d && (Math.abs(d.vx) + Math.abs(d.vz) + Math.abs(d.w) > 1e-4 || d.fold !== d.to); };

// The robot whose own parts the ray meets first, and how far along it: the pick by parts, not boxes,
// as a robot's box reaches out over its neighbours' when looked at from the side.
export function hit(ray, items) {
    let best = null;
    for (const item of items) {
        if (!ray.ray.intersectsBox(item.box)) continue;
        quick(item.object);
        const state = item.floor.state, h = ray.intersectObjects(state ? state.drawn.map(d => d.mesh) : [item.object], !state)[0];
        if (h && !(best?.distance < h.distance)) best = {item, distance: h.distance};
    }
    return best;
}
// The wheel, swerve pod or mecanum channel under the pointer, to be worked by hand: the piece and where it
// was hit, and the robot's hand (`state.hand`); the first one within 3 cm behind what the pointer is on.
// The A301's mecanum channels sit inside its plates, so a press on it within 7 cm of a mecanum wheel's
// axle takes that pod by its hinge, to swing it out. Null over anything else: the robot itself never
// moves on the floor.
export function wheelAt(item, ray) {
    const state = item.floor.state;
    if (!state) return null;
    let front = null;
    for (const hit of ray.intersectObjects(state.drawn.map(d => d.mesh), false)) {
        const piece = state.drawn.find(d => d.mesh === hit.object).pieces[hit.instanceId];
        if (piece.wiring) continue;
        front ??= hit;
        if (hit.distance > front.distance + .03) break;
        if (piece.spinModule || piece.steerModule?.steer || piece.pivotModule) return {piece, point: hit.point, hand: state.hand};
    }
    if (!front) return null;
    const at = state.hand.rig.worldToLocal(front.point.clone()).applyMatrix4(placed.copy(state.sim.body).invert());
    const pod = (state.sim.modules || []).find(m => m.hinge && m.shaft.distanceTo(at) < .07);
    return pod ? {piece: {pivotModule: pod}, point: front.point, hand: state.hand} : null;
}

const INCH = .0254, TILE = 24 * INCH;
// Seven feet a side inside its walls, not a real field's twelve: the robots stand at their real size
// (from their CAD) on tiles of the real two feet, three and a half to a side.
export const FIELD = 84 * INCH;
export function ftcField() {
    const scene = new T.Group();
    // Grey EVA foam tiles, each its own shade, a fine woven grain pressed into them, jigsawed together
    // along dovetail tabs at the middle and every two feet out from it.
    const S = 2048, px = S / FIELD, tilePx = TILE * px, foam = Object.assign(document.createElement('canvas'), {width: S, height: S});
    const f = foam.getContext('2d');
    let seed = 9384; const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const seams = []; for (let k = -3; k <= 3; k++) { const at = S / 2 + k * tilePx; if (at > 0 && at < S) seams.push(at); }
    const edges = [0, ...seams, S];
    for (let i = 0; i + 1 < edges.length; i++) for (let j = 0; j + 1 < edges.length; j++) {
        const tone = 64 + Math.round(rand() * 9);
        f.fillStyle = `rgb(${tone},${tone},${tone + 2})`; f.fillRect(edges[i], edges[j], edges[i + 1] - edges[i], edges[j + 1] - edges[j]);
    }
    // The grain: a faint diamond weave all over, and specks.
    f.lineWidth = 1;
    for (let k = -S; k < S; k += 5) {
        f.strokeStyle = 'rgba(0,0,0,.05)'; f.beginPath(); f.moveTo(k, 0); f.lineTo(k + S, S); f.stroke();
        f.strokeStyle = 'rgba(255,255,255,.04)'; f.beginPath(); f.moveTo(k + S, 0); f.lineTo(k, S); f.stroke();
    }
    for (let k = 0; k < 40000; k++) { f.fillStyle = `rgba(${rand() < .5 ? '0,0,0' : '255,255,255'},.05)`; f.fillRect(rand() * S, rand() * S, 2, 2); }
    // The seams: a dovetail every 2.6 inches or so, turning out to one tile and then the other.
    const pitch = tilePx / 9, deep = .9 * INCH * px;
    f.strokeStyle = 'rgba(22,22,24,.9)'; f.lineWidth = 2.5; f.lineJoin = 'round';
    for (const c of seams) for (const across of [false, true]) {
        f.beginPath();
        const to = (along, out) => across ? f.lineTo(along, c + out) : f.lineTo(c + out, along);
        across ? f.moveTo(0, c) : f.moveTo(c, 0);
        for (let y = 0, n = 0; y < S; y += pitch, n++) {
            const d = n % 2 ? deep : -deep;
            to(y + pitch * .32, 0); to(y + pitch * .2, d); to(y + pitch * .8, d); to(y + pitch * .68, 0); to(y + pitch, 0);
        }
        f.stroke();
    }
    const map = new T.CanvasTexture(foam); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 8;
    const side = new T.MeshStandardMaterial({color: 0x47474a, roughness: .95});
    const tiles = new T.Mesh(new T.BoxGeometry(FIELD, .016, FIELD), [side, side, new T.MeshStandardMaterial({map, roughness: .92}), side, side, side]);
    tiles.position.y = -.008; tiles.receiveShadow = true;
    // The perimeter: white panels a foot high, black aluminium rails along their foot and top, the panels
    // joined every two feet by small steel brackets on the outside, and the corners braced.
    // (Clear polycarbonate, as real fields' Lexan: the robot seen through it from outside.)
    const panel = new T.MeshPhysicalMaterial({color: 0xeef3f7, roughness: .04, metalness: 0, transparent: true, opacity: .16, clearcoat: 1, clearcoatRoughness: .05, depthWrite: false, side: T.DoubleSide});
    const rail = new T.MeshStandardMaterial({color: 0x17171a, roughness: .45, metalness: .6});
    const steel = new T.MeshStandardMaterial({color: 0xb8bcc2, roughness: .3, metalness: .9});
    const H = 12 * INCH, D = .25 * INCH, R = INCH, half = (FIELD + D) / 2;
    for (const [along, x, z] of [[true, 0, -half], [true, 0, half], [false, -half, 0], [false, half, 0]]) {
        const w = along ? FIELD + 2 * R : D, d = along ? D : FIELD;
        const wall = new T.Mesh(new T.BoxGeometry(w, H, d), panel);
        wall.position.set(x, H / 2, z); wall.renderOrder = 1; scene.add(wall);
        for (const [y, tall] of [[R / 2, R], [H + R / 4, R / 2]]) {
            const bar = new T.Mesh(new T.BoxGeometry(along ? w : R, tall, along ? R : d + 2 * R), rail);
            bar.position.set(x, y, z); scene.add(bar);
        }
        // Where two panels meet: a dark joint, and a bracket over it at mid height outside.
        const out = Math.sign(along ? z : x);
        for (const k of [-1, 0, 1]) {
            const at = k * TILE;
            const joint = new T.Mesh(new T.BoxGeometry(along ? .004 : D * 1.2, H, along ? D * 1.2 : .004), rail);
            joint.position.set(along ? at : x, H / 2, along ? z : at); scene.add(joint);
            const plate = new T.Mesh(new T.BoxGeometry(along ? .07 : .003, .025, along ? .003 : .07), steel);
            plate.position.set(along ? at : x + out * (D / 2 + .002), H * .45, along ? z + out * (D / 2 + .002) : at); scene.add(plate);
        }
    }
    for (const x of [-half, half]) for (const z of [-half, half]) {
        const post = new T.Mesh(new T.BoxGeometry(R * 1.2, H + R / 2, R * 1.2), steel);
        post.position.set(x, (H + R / 2) / 2, z); scene.add(post);
    }
    scene.add(tiles);
    return scene;
}
