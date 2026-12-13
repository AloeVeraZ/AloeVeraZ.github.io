import * as T from 'three';
import {cable, RED, BLACK} from './wires.js';
import {loadJolt, createWirePhysics} from './wire-physics.js';
import {createWireDynamics} from './wire-dynamics.js';
import {DESK_TOP} from './showcase.js';
import {deskMotor, deskServo, terminalX, DRIVERS, HEADER, SERVOS, MODULE_METALS, plugCopy, unplugCopies, besideOf} from './trainui-room.js';

// A MotionModule lifted on to its bench (trainui-room.js `SANDBOX`): it hovers as the camera and Star do, and what
// is wired to it on the desk (`userData.wired`) comes up with it and spreads out round it: goBILDA 5203 motors, a
// motor's red and black leads in its driver's M1 or M2 screw terminal, and Axon MINI MK2 servos, a servo's lead on
// the servo board's header. More can be plugged in and any unplugged; set back down, each lies on the mat where it
// came from, a new one somewhere clear on the desk, and the desk is wired again from the same list (`rewire`).
// On the bench the leads hang between: Jolt's rods (wire-physics.js), stepped every frame in a frame that moves
// with the module, under gravity as the module feels it and its own acceleration (wire-dynamics.js `inertia`), lying
// on and swinging off its case and the parts. Driven from the card (the device's own dashboard, as
// ~/Github/MotionModule draws it: a power per motor from -1 to 1, an angle per servo from 0 to 180, and the IMU
// read off the module's motion), the motors' shafts turn and the servos' horns swing.
//
// Places are in the module's own mm (its top up its z, the case's floor at z -8.3, `wireModule` there). The leads
// live on a frame `G` turned so its y is the module's z, as the wire code wants y up: (x, y, z) there is (x, z, -y).
const u = v => v / 1000, g = ([x, y, z]) => [x, z, -y];
const on = (x, y, turn, a, b, h) => [x + a * Math.cos(turn) - b * Math.sin(turn), y + a * Math.sin(turn) + b * Math.cos(turn), h];
const WALL = {'-1': -54.2, 1: 46.3};
// On the bench a motor floats out from its driver's wall, its end cap GAP from it, its axis AXIS up, its shaft
// pointing away; those on a side spread along it SPREAD apart. On the mat its axis lies 18.7 mm up.
const GAP = 40, AXIS = -24, SPREAD = 46, LYING = HEADER.floor + 18.7;
// A servo floats beyond the board's end, in a column down the module's y, its case's bottom at BASE.
// shortcut: four of the board's sixteen channels, as many as stand beside the case; more would need another row.
const SERVO_FILE = '2004-0025-0002', SERVO_MAX = 4, BASE = -26;
// The 5203-2402-0003 is the 3.7:1 Yellow Jacket, 1,620 rpm free. Its shaft is drawn turning at 3 turns a
// second at full power: at its own speed, 27 a second, it would strobe. Its speed eases in (TAU) as a motor's does;
// an Axon slews about 600° a second. A part moves between the mat and the bench in MOVE_MS.
const FREE_RPM = 1620, SHOWN_TURNS = 3, TAU = .12, SLEW = 600, MOVE_MS = 450;
const v = () => new T.Vector3();

export function bench(trip) {
    const holder = trip.holder, words = trip.words, wired = holder.userData.wired, mini = wired.id === 'motion-module-mini';
    const shift = mini ? -53.3 : 0, drivers = mini ? 2 : 4, end = HEADER.end + shift;
    const say = (key, fill = {}) => (words[key] || '').replace(/\{(\w+)\}/g, (_, k) => fill[k] ?? '');
    // The bench's parts and leads are kept beside the module, not in it (trainui-room.js `besideOf`): they move with it.
    const beside = besideOf(holder), G = new T.Group();
    G.rotation.x = Math.PI / 2; beside.add(G); beside.updateMatrixWorld();
    // Its pose on the mat (`trip.home`), for where things lie there: a spot (world x, z and the way it points) to
    // and from a place in its own mm (x, y and the way it points about its z).
    const home = new T.Matrix4().compose(trip.home.p, trip.home.q, new T.Vector3(1, 1, 1)), homeInverse = home.clone().invert();
    const fromSpot = ([wx, wz, degrees]) => {
        const p = new T.Vector3(wx, DESK_TOP, wz).applyMatrix4(homeInverse).multiplyScalar(1000), a = T.MathUtils.degToRad(degrees);
        const way = new T.Vector3(Math.cos(a), 0, Math.sin(a)).transformDirection(homeInverse);
        return {x: p.x, y: p.y, way: Math.atan2(way.y, way.x)};
    };
    const toSpot = (x, y, way) => {
        const p = new T.Vector3(u(x), u(y), 0).applyMatrix4(home), d = new T.Vector3(Math.cos(way), Math.sin(way), 0).transformDirection(home);
        return [p.x, p.z, T.MathUtils.radToDeg(Math.atan2(d.z, d.x))];
    };
    // Driver outputs in the dashboard's order (driver 1 A and B, then 2...), each A on M1 and B on M2, and where
    // each one's motor floats: the outputs on a side spread along it about their terminals' middle.
    const outputs = [];
    for (let d = 0; d < drivers; d++) for (const [output, terminal] of [['A', 'M1'], ['B', 'M2']]) outputs.push({d, output, x: terminalX(d, terminal), side: DRIVERS[d][1]});
    for (const side of [-1, 1]) {
        const row = outputs.filter(o => o.side === side).sort((a, b) => a.x - b.x), mean = row.reduce((s, o) => s + o.x, 0) / row.length;
        row.forEach((o, i) => { o.mx = mean + (i - (row.length - 1) / 2) * SPREAD; });
    }
    // Where each part stands: floating on the bench, and lying on the mat at its spot (`z` its object's height, `turn` its object's turn).
    const [servoBottom, grommet] = SERVOS[SERVO_FILE];
    const benchMotor = o => ({x: o.mx, y: WALL[o.side] + o.side * (GAP + 65.6), z: AXIS, turn: o.side > 0 ? 0 : Math.PI});
    const benchServo = channel => ({x: end + 46, y: 26 - channel * 32, z: BASE - servoBottom, turn: 0});
    // (A motor's pivot points its shaft along its y, a quarter turn round from the way it points.)
    const matMotor = spot => { const p = fromSpot(spot); return {x: p.x, y: p.y, z: LYING, turn: p.way - Math.PI / 2}; };
    const matServo = spot => { const p = fromSpot(spot); return {x: p.x, y: p.y, z: HEADER.floor - servoBottom, turn: p.way}; };
    const put = (object, pose) => { object.position.set(u(pose.x), u(pose.y), u(pose.z)); object.rotation.z = pose.turn; };
    // A part moved from where it is to `pose` (the shorter way round), and `done` once there.
    const move = (object, pose, done = () => {}) => {
        const turn = object.rotation.z + Math.atan2(Math.sin(pose.turn - object.rotation.z), Math.cos(pose.turn - object.rotation.z));
        object.userData.move = {from: object.position.clone(), to: new T.Vector3(u(pose.x), u(pose.y), u(pose.z)), turn0: object.rotation.z, turn, at: performance.now(), done};
    };

    const motors = [], servos = [], cables = [], solids = [];
    // The case, as the leads lie on and swing off it.
    let shell = null;
    holder.traverse(node => { if (!shell && node.isMesh && /^COMPOUND$/.test(node.name)) shell = node; });
    const inG = object => new T.Matrix4().copy(G.matrixWorld).invert().multiply(object.matrixWorld);
    const solid = (geometry, matrix) => {
        geometry.computeBoundingBox();
        const box = geometry.boundingBox.clone().applyMatrix4(matrix), made = {piece: {matrix, box, part: {name: ''}}, geometry, box, swept: box.clone(), matrix: new T.Matrix4(), inverse: new T.Matrix4(), prior: new T.Matrix4()};
        solids.push(made);
        return made;
    };
    if (shell) solid(shell.geometry, inG(shell));
    // A lead along `supports` (mm on G), held taut through `held` (points of it, mm on G) and hanging from there.
    const lead = (part, supports, colour, radius, held) => {
        const mesh = cable(G, supports.map(g), {radius, color: colour, sag: .08, slack: .25});
        mesh.castShadow = true;
        const {path, tubularSegments} = mesh.geometry.parameters, rest = path.getSpacedPoints(tubularSegments);
        const c = {piece: {matrix: new T.Matrix4(), wireSupports: held.map(at => ({at: g(at), taut: true})), cableRadius: u(radius), wireSlack: .25, box: new T.Box3().setFromPoints(rest), part: {name: ''}},
            geometry: mesh.geometry, rest, first: {}, last: {}, points: rest.map(p => p.clone()), lengths: rest.slice(1).map((p, i) => p.distanceTo(rest[i])),
            original: mesh.geometry.attributes.position.array.slice(), mesh};
        cables.push(c); part.cables.push(c);
    };

    // A motor plugged into output `entry.out`: up from where it lay on the mat (`entry.spot`), or in from further
    // out and below when it is new, to its place on the bench, and its leads go in.
    function plugMotor(entry) {
        const o = outputs[entry.out], s = o.side, wall = WALL[s], place = benchMotor(o);
        o.taken = true;
        const motor = {entry, o, power: 0, value: 0, angle: 0, cables: []};
        motors.push(motor);
        deskMotor().then(pivot => {
            if (closed || motor.gone) return;
            // A hub on the shaft's end, a goBILDA one-arm beam on it, to see the shaft turn.
            const hub = new T.Group(), arm = new T.Mesh(new T.BoxGeometry(u(30), u(4), u(8)), MODULE_METALS.silver), boss = new T.Mesh(new T.CylinderGeometry(u(7), u(7), u(6), 20), MODULE_METALS.silver);
            arm.position.x = u(9); hub.add(arm, boss); hub.position.y = u(66); pivot.add(hub);
            beside.add(pivot); motor.object = pivot; motor.hub = hub;
            pivot.traverse(node => { if (node.isMesh) node.castShadow = true; });
            put(pivot, place); beside.updateMatrixWorld();
            motor.solid = solid(new T.CylinderGeometry(u(19), u(19), u(131), 16), inG(pivot));
            put(pivot, entry.spot ? matMotor(entry.spot) : {...place, y: place.y + s * 70, z: place.z - 40});
            move(pivot, place, () => {
                // Out of the slot, round and down to the middle of the end cap: red into the terminal's right, black its left.
                const x = o.x, inner = wall - s * 2.2;
                for (const [dx, colour, side] of [[2.5, RED, 2.2], [-2.5, BLACK, -2.2]]) {
                    const exit = [x + dx, wall + s * 3, 7], boot = on(o.mx, place.y, place.turn, side * 1.6, -82, AXIS), cap = on(o.mx, place.y, place.turn, side, -67, AXIS);
                    const out = [x + dx * 1.3, wall + s * 9, 3];
                    lead(motor, [[x + dx, inner - s * .8, 7], exit, out, [(out[0] + boot[0]) / 2, (out[1] + boot[1]) / 2, Math.min(out[2], boot[2]) - 12], boot, cap], colour, .7, [exit]);
                }
                rebuild();
            });
        });
    }
    // The case's own CAD has a plug on channel 0; the others are copies of it, 2.54 mm on.
    let plug = null;
    holder.traverse(node => { if (!plug && /^Futaba/.test(node.name)) plug = node; });
    function plugServo(entry) {
        const channel = entry.channel, place = benchServo(channel), y = HEADER.row(channel), h = BASE + grommet - servoBottom;
        const servo = {entry, channel, target: 90, angle: 90, cables: []};
        servos.push(servo);
        if (channel && plug) servo.plug = plugCopy(holder, plug, channel);
        deskServo(undefined, entry.file).then(model => {
            if (closed || servo.gone) return;
            beside.add(model); servo.object = model;
            model.traverse(node => { if (node.isMesh) node.castShadow = true; });
            put(model, place); beside.updateMatrixWorld();
            // Its horn on its output spline: the highest small thing on its top.
            const own = model.matrixWorld.clone().invert(), box = new T.Box3(), top = new T.Box3();
            let spline = null;
            model.traverse(node => {
                if (!node.isMesh) return;
                node.geometry.computeBoundingBox();
                const b = node.geometry.boundingBox.clone().applyMatrix4(own.clone().multiply(node.matrixWorld)), size = b.getSize(v());
                box.union(b);
                if (Math.max(size.x, size.y) < .012 && (!spline || b.max.z > top.max.z)) { spline = node; top.copy(b); }
            });
            const at = spline ? top.getCenter(v()).setZ(top.max.z) : box.getCenter(v()).setZ(box.max.z);
            const horn = new T.Group(), white = new T.MeshStandardMaterial({color: 0xe8e6e0, roughness: .55});
            const arm = new T.Mesh(new T.BoxGeometry(u(22), u(5), u(2)), white), round = new T.Mesh(new T.CylinderGeometry(u(4.5), u(4.5), u(2.4), 20), white);
            arm.position.x = u(9); round.rotation.x = Math.PI / 2; horn.add(arm, round); horn.position.copy(at).add(new T.Vector3(0, 0, u(1.2)));
            model.add(horn); servo.horn = horn;
            const size = box.getSize(v()), centre = box.getCenter(v());
            servo.solid = solid(new T.BoxGeometry(size.x, size.y, size.z).translate(centre.x, centre.y, centre.z), inG(model));
            put(model, entry.spot ? matServo(entry.spot) : {...place, x: place.x + 70, z: place.z - 40});
            move(model, place, () => {
                // Black ground, red power, white signal, from the header over the end of the case and down to its grommet.
                for (const [i, colour] of [[0, 0x1b1b1d], [1, 0xc0392b], [2, 0xe8e6e0]]) {
                    const x = HEADER.pins[i] + shift, o = (i - 1) * 1.1, over = [end - 6, y + o, 36];
                    lead(servo, [[x, y, HEADER.top], [x, y, 37], over, [end + 6, (y + place.y) / 2 + o, 18], on(place.x, place.y, 0, -38, o, h - 2), on(place.x, place.y, 0, -29, o, h), on(place.x, place.y, 0, -25, o, h)], colour, .45, [[x, y, 37], over]);
                }
                rebuild();
            });
        });
    }
    // Taken out: its part, its leads and its plug gone, its output or channel free again, and off the desk's list.
    function unplug(part) {
        part.gone = true;
        const list = part.o ? motors : servos, from = part.o ? wired.motors : wired.servos;
        list.splice(list.indexOf(part), 1); from.splice(from.indexOf(part.entry), 1);
        if (part.o) part.o.taken = false;
        part.object?.removeFromParent(); part.plug?.removeFromParent();
        for (const c of part.cables) { c.mesh.removeFromParent(); cables.splice(cables.indexOf(c), 1); }
        if (part.solid) solids.splice(solids.indexOf(part.solid), 1);
        rebuild(); draw();
    }
    const addMotor = () => {
        const o = outputs.findIndex(o => !o.taken);
        if (o < 0) return;
        const entry = {out: o, spot: null};
        wired.motors.push(entry); plugMotor(entry); draw();
    };
    const addServo = () => {
        const channel = [...Array(SERVO_MAX).keys()].find(c => !servos.some(s => s.channel === c));
        if (channel === undefined) return;
        const entry = {channel, file: SERVO_FILE, spot: null};
        wired.servos.push(entry); plugServo(entry); draw();
    };

    // Somewhere clear on the desk for a part plugged in on the bench: its place on the bench laid on the mat, or
    // further out or along, the first whose footprint keeps on the desk and off everything on it (`trip.avoid`)
    // and off the module's other parts. (Failing all, the first.)
    const footprint = (spot, long, wide) => {
        const a = T.MathUtils.degToRad(spot[2]), c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
        const hx = (c * long + s * wide) / 2, hz = (s * long + c * wide) / 2;
        return {x0: spot[0] - hx, x1: spot[0] + hx, z0: spot[1] - hz, z1: spot[1] + hz};
    };
    const MOTOR_SIZE = [.131, .04], SERVO_SIZE = [.04, .022];
    const taken = () => [...wired.motors.filter(m => m.spot).map(m => footprint(m.spot, ...MOTOR_SIZE)), ...wired.servos.filter(s => s.spot).map(s => footprint(s.spot, ...SERVO_SIZE))];
    const free = f => {
        const desk = trip.deskSize;
        if (f.x0 < -desk.width / 2 + .01 || f.x1 > desk.width / 2 - .01 || f.z0 < .02 || f.z1 > desk.depth - .01) return false;
        const hits = b => b.x0 < f.x1 && b.x1 > f.x0 && b.z0 < f.z1 && b.z1 > f.z0;
        return !(trip.avoid || []).some(b => hits({x0: b.min.x, x1: b.max.x, z0: b.min.z, z1: b.max.z})) && !taken().some(hits);
    };
    const spotFor = (tries, size) => tries.find(spot => free(footprint(spot, ...size))) || tries[0];
    function layDown(part) {
        const e = part.entry;
        if (!e.spot && part.o) {
            const o = part.o, s = o.side, way = Math.atan2(s, 0);
            e.spot = spotFor([12, 40, 75, 110].flatMap(gap => [0, -46, 46].map(dx => toSpot(o.mx + dx, WALL[s] + s * (gap + 65.6), way))), MOTOR_SIZE);
        } else if (!e.spot) e.spot = spotFor([0, 35, 70, 105].flatMap(k => [0, 30, -30].map(dy => toSpot(end + 40 + k, 26 - part.channel * 32 + dy, 0))), SERVO_SIZE);
        if (part.object) { delete part.object.userData.move; move(part.object, part.o ? matMotor(e.spot) : matServo(e.spot)); }
    }

    // The leads' physics, made again whenever one is plugged in or out: the others carry on from where they hang.
    let physics = null, closed = false;
    const dynamics = createWireDynamics([], new T.Box3(v(), v()), []), kin = c => c.points, none = new Set(), felt = v();
    const rebuild = () => loadJolt().then(J => {
        if (closed) return;
        physics?.dispose(); physics = null;
        if (!cables.length) return;
        // Its own copies: a lead plugged in later in this frame waits for the next rebuild, not the old physics.
        physics = createWirePhysics(J, [...cables], [...solids]);
        physics.reset(kin);
    }).catch(error => { console.warn('The bench leads hang as routed:', error); });
    // A lead drawn through its points: each ring of its tube turned as its stretch of the lead has turned (assembly-motion.js `draw`).
    const dir = v(), tangent = v(), turn = new T.Quaternion(), point = v(), out = v();
    function drawLead(c) {
        const {rest, points, geometry} = c, n = points.length - 1, positions = geometry.attributes.position, normals = geometry.attributes.normal, radial = geometry.parameters.radialSegments + 1;
        for (let i = 0; i <= n; i++) {
            const a = Math.max(0, i - 1), b = Math.min(n, i + 1);
            dir.subVectors(rest[b], rest[a]).normalize(); tangent.subVectors(points[b], points[a]).normalize();
            turn.setFromUnitVectors(dir, tangent);
            for (let j = 0; j < radial; j++) {
                const k = i * radial + j;
                point.fromArray(c.original, k * 3).sub(rest[i]).applyQuaternion(turn);
                out.copy(point).normalize(); normals.setXYZ(k, out.x, out.y, out.z);
                point.add(points[i]); positions.setXYZ(k, point.x, point.y, point.z);
            }
        }
        positions.needsUpdate = normals.needsUpdate = true; geometry.computeBoundingSphere();
    }

    // The IMU as an MPU6500 on the module reads it: the push it feels (its acceleration, and 1 g up against
    // gravity) and its turn rate, on the module's own axes; pitch and roll from the push, heading the rate summed.
    const imu = {at: null, speed: null, q: null, accel: new T.Vector3(0, 0, 1), gyro: v(), heading: 0};
    const core = holder.worldToLocal(new T.Box3().setFromObject(holder).getCenter(v()));
    function sense(dt) {
        const at = holder.localToWorld(core.clone()), q = holder.getWorldQuaternion(new T.Quaternion());
        if (imu.at && dt > 0) {
            const speed = at.clone().sub(imu.at).divideScalar(dt);
            const push = imu.speed ? speed.clone().sub(imu.speed).divideScalar(dt).clampLength(0, 40) : v();
            imu.speed = speed;
            push.y += 9.81;
            imu.accel.lerp(push.applyQuaternion(q.clone().invert()).divideScalar(9.81), Math.min(1, dt * 12));
            const step = imu.q.clone().invert().multiply(q), angle = 2 * Math.acos(Math.min(1, Math.abs(step.w))) * Math.sign(step.w || 1);
            const rate = new T.Vector3(step.x, step.y, step.z);
            if (rate.lengthSq() > 1e-14) rate.normalize().multiplyScalar(T.MathUtils.radToDeg(angle) / dt); else rate.set(0, 0, 0);
            imu.gyro.lerp(rate, Math.min(1, dt * 12));
            imu.heading = (imu.heading + imu.gyro.z * dt + 360) % 360;
        }
        imu.at = at; imu.q = q;
    }

    // The card: the dashboard's IMU, motor and servo panels, in the site's words.
    const make = (tag, className, text) => Object.assign(document.createElement(tag), {className, ...(text !== undefined && {textContent: text})});
    const panel = make('div', 'bench');
    const head = make('div', 'bench-head');
    head.append(make('h3', 'project-title', window.cadName?.(trip.about) || ''));
    const dial = make('div', 'heading-dial'), readout = make('div', 'heading-readout'), headingValue = make('strong', '', '0°');
    readout.append(headingValue, make('small', '', say('benchHeading'))); dial.append(readout);
    const value = key => { const box = make('div', 'imu-value'), shown = make('strong', '', '—'); box.append(make('small', '', say(key)), shown); return [box, shown]; };
    const [pitchBox, pitch] = value('benchPitch'), [rollBox, roll] = value('benchRoll'), [rateBox, rate] = value('benchRate'), [accelBox, accel] = value('benchAccel'), [gyroBox, gyro] = value('benchGyro');
    const grid = make('div', 'imu-grid'); grid.append(pitchBox, rollBox, rateBox);
    const imuPart = make('section', 'bench-part bench-imu'), imuBody = make('div', 'imu-body');
    imuBody.append(dial, grid); imuPart.append(make('h4', 'caption', say('benchImu')), imuBody, accelBox, gyroBox);
    const section = (key, addKey, add) => {
        const part = make('section', 'bench-part'), top = make('div', 'bench-part-head'), button = make('button', 'link-btn', say(addKey)), list = make('div', 'motor-grid');
        button.type = 'button'; button.dataset.word = button.textContent; button.addEventListener('click', add);
        top.append(make('h4', 'caption', say(key)), button); part.append(top, list);
        return {part, list, button};
    };
    const motorPart = section('benchMotors', 'benchAddMotor', addMotor), servoPart = section('benchServos', 'benchAddServo', addServo);
    const stopAll = make('button', 'link-btn bench-stop', say('benchStop'));
    stopAll.type = 'button';
    stopAll.addEventListener('click', () => {
        for (const m of motors) { m.power = 0; if (m.input) m.input.value = 0; }
        for (const s of servos) { s.target = 90; if (s.input) s.input.value = 90; }
    });
    // Under everything, Stop all outputs and, bigger beside it, a button to the other MotionModule (`trip.other`).
    const foot = make('div', 'bench-foot');
    foot.append(stopAll);
    if (trip.other) {
        const swap = make('button', 'link-btn bench-swap', trip.other.label);
        swap.type = 'button'; swap.addEventListener('click', trip.other.go); foot.append(swap);
    }
    panel.append(head, imuPart, motorPart.part, servoPart.part, foot);
    // Escape from a slider or button sets the module down, as from the view.
    panel.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); window.cadBack?.(); } });
    const slider = (min, max, step, at, label, set) => {
        const input = Object.assign(make('input', 'bench-slider'), {type: 'range', min, max, step, value: at});
        input.setAttribute('aria-label', label);
        input.addEventListener('input', () => set(+input.value));
        return input;
    };
    // A part's card: its name, its reading and bar, its slider and its unplug button.
    const card = (part, name, slide, small) => {
        const box = make('div', 'motor-card'), top = make('div', 'motor-top'), track = make('div', 'track'), remove = make('button', 'link-btn bench-remove', say('benchRemove'));
        part.shown = make('span'); part.fill = make('i');
        // (The bar's fill is scaled, not resized: only a transform changes as it runs.)
        Object.assign(part.fill.style, {width: '100%', transformOrigin: 'left center', transform: 'scaleX(0)'}); part.input = slide; part.card = box;
        remove.type = 'button'; remove.addEventListener('click', () => unplug(part));
        top.append(make('strong', '', name), part.shown); track.append(part.fill);
        box.append(top, ...(small ? [small] : []), track, slide, remove);
        return box;
    };
    // The lists drawn again as a motor or servo is plugged in or out; their numbers kept up as they run (`show`).
    function draw() {
        motors.sort((a, b) => a.o.d * 2 + (a.o.output === 'B') - (b.o.d * 2 + (b.o.output === 'B')));
        servos.sort((a, b) => a.channel - b.channel);
        motorPart.list.replaceChildren(...(motors.length ? motors.map(m => {
            m.rpm = make('small');
            return card(m, say('benchMotor', {driver: m.o.d + 1, output: m.o.output}), slider(-1, 1, .05, m.power, say('benchPower'), x => { m.power = x; }), m.rpm);
        }) : [make('p', 'bench-empty', say('benchEmpty'))]));
        servoPart.list.replaceChildren(...(servos.length ? servos.map(s =>
            card(s, say('benchServo', {channel: s.channel}), slider(0, 180, 1, s.target, say('benchAngle'), x => { s.target = x; })))
            : [make('p', 'bench-empty', say('benchEmpty'))]));
        const full = (button, done) => { button.disabled = done; button.textContent = done ? say('benchFull') : button.dataset.word; };
        full(motorPart.button, outputs.every(o => o.taken)); full(servoPart.button, servos.length >= SERVO_MAX);
        show();
    }
    function show() {
        const a = imu.accel, deg = x => `${x >= 0 ? '' : '−'}${Math.abs(x).toFixed(1)}°`, signed = x => (x < 0 ? '−' : '') + Math.abs(x);
        headingValue.textContent = `${Math.round(imu.heading) % 360}°`;
        dial.style.setProperty('--yaw', `${imu.heading}deg`);
        pitch.textContent = deg(T.MathUtils.radToDeg(Math.atan2(-a.x, Math.hypot(a.y, a.z))));
        roll.textContent = deg(T.MathUtils.radToDeg(Math.atan2(a.y, a.z)));
        rate.textContent = deg(imu.gyro.z) + '/s';
        const three = (p, digits) => [p.x, p.y, p.z].map(x => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(digits)).join('  ');
        accel.textContent = three(a, 2); gyro.textContent = three(imu.gyro, 1);
        for (const m of motors) {
            m.card.classList.toggle('reverse', m.value < 0);
            m.shown.textContent = say('benchPercent', {value: signed(Math.round(m.value * 100))});
            m.rpm.textContent = say('benchRpm', {rpm: signed(Math.round(m.value * FREE_RPM))});
            m.fill.style.transform = `scaleX(${Math.abs(m.value)})`;
        }
        for (const s of servos) { s.shown.textContent = say('benchDegrees', {angle: Math.round(s.angle)}); s.fill.style.transform = `scaleX(${s.angle / 180})`; }
    }

    // What lay wired on the mat comes up with it: the desk's parts and leads give way to the bench's, which start
    // where those lay and spread out to their places.
    // (Hidden, not taken out: the model's hierarchy stays as it is until the desk is wired again.)
    holder.traverse(node => { if (node.userData.loose) node.visible = false; });
    unplugCopies(holder);
    for (const entry of wired.motors) plugMotor(entry);
    for (const entry of wired.servos) plugServo(entry);
    draw();

    // Each frame, the module posed for it (`showHeld`): the parts moving, the outputs run, the leads stepped, the IMU read.
    let shownAt = 0;
    return {
        panel,
        tick(now, dt) {
            for (const part of [...motors, ...servos]) {
                const m = part.object?.userData.move;
                if (!m) continue;
                const k = Math.min(1, (now - m.at) / MOVE_MS), e = 1 - (1 - k) ** 3;
                part.object.position.lerpVectors(m.from, m.to, e); part.object.rotation.z = m.turn0 + (m.turn - m.turn0) * e;
                if (k >= 1) { delete part.object.userData.move; m.done(); }
            }
            for (const m of motors) {
                m.value += (m.power - m.value) * Math.min(1, dt / TAU);
                if (Math.abs(m.value) < 1e-4) m.value = 0;
                m.angle += m.value * SHOWN_TURNS * 2 * Math.PI * dt;
                m.hub?.rotation.set(0, m.angle, 0);
            }
            for (const s of servos) {
                s.angle += T.MathUtils.clamp(s.target - s.angle, -SLEW * dt, SLEW * dt);
                s.horn?.rotation.set(0, 0, T.MathUtils.degToRad(s.angle - 90));
            }
            holder.updateMatrixWorld(true); beside.updateMatrixWorld();
            sense(dt);
            if (physics && dt > 0 && G.visible) {
                dynamics.begin({time: now / 1000, body: G.matrixWorld});
                for (const c of physics.step(now / 1000, kin, dynamics.inertia(felt, 1), none)) drawLead(c);
            }
            if (now - shownAt > 100) { shownAt = now; show(); }
        },
        // Set down: nothing more is driven from the card, the leads are let go, and each part goes back down to
        // lie on the mat where the desk will have it (`layDown`).
        stop() {
            panel.inert = true; G.visible = false;
            for (const m of motors) m.power = 0;
            for (const part of [...motors, ...servos]) layDown(part);
        },
        // Down on the mat: the bench's parts go, and the desk is wired from the list again (trainui-room.js `rewire`).
        close() {
            closed = true; physics?.dispose(); physics = null;
            for (const part of [...motors, ...servos]) { part.object?.removeFromParent(); part.plug?.removeFromParent(); }
            G.removeFromParent(); panel.remove();
        }
    };
}
