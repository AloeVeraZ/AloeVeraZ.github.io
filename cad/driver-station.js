// The laptop on the driver's table by the field in the garage (garage.js `ARENA`): while a chassis is
// driven, it shows that robot's own front end, live. A301 uses the FIRST dock, a REV Control Hub
// shows Torque's Driver Station (assets/torque-driver-station.webp), and a robot on Aloe's own Raspberry
// Pi electronics shows MotionModule's dashboard. Only OmniBot has a camera. All read the same simulated
// telemetry: each drive motor's encoder, the battery sagging under load, and odometry, the
// pose the robot thinks it has drawn on a little field beside where it really is, drifting apart as it
// drives (Pinpoint pods barely, wheel encoders more, slipping).
import * as T from 'three';
import {firstStation} from './first-station.js';
import {omniMotorOrder, OMNI_POLARITY} from './pi-dashboards.js';

// Which front end and sensors each chassis has, from its project: the Kiwi V2 a Control Hub with a
// Pinpoint; the A301 robots Systemcore and Motioncore on an 18 V pack; the Kiwi V1 and OmniBot a Pi 4
// with Aloe's own drivers and code, MotionModule's dashboard; the simple swerve's Control Hub.
export const STATIONS = {
    'kiwi-v2': {style: 'torque', host: 'Control Hub', odometry: 'pinpoint', volts: 12.9, drive: 3, steer: 3, opMode: 'Kiwi Field Centric'},
    'swechanum': {style: 'first', host: 'Systemcore', odometry: 'wheels', volts: 20.1, drive: 8, steer: 0, opMode: 'Swechanum TeleOp'},
    'mecanum': {style: 'first', host: 'Systemcore', odometry: 'wheels', volts: 20.1, drive: 4, steer: 0, opMode: 'Mecanum TeleOp'},
    'diffy-swerve': {style: 'torque', host: 'Control Hub', odometry: 'wheels', volts: 12.9, drive: 4, steer: 0, opMode: 'Diffy Swerve TeleOp'},
    'kiwi-v1': {style: 'motionmodule', host: 'kiwi.local', odometry: 'wheels', volts: 12.6, drive: 3, steer: 3},
    'omnibot': {style: 'motionmodule', host: 'omnibot.local', odometry: 'wheels', volts: 12.4, drive: 3, steer: 0}
};
// The layer the camera feed's plane is on: drawn by the view, never by the robot's own camera.
export const FEED_LAYER = 3;
// How far each kind of odometry is off: its scale, its heading's scale, and noise per metre driven.
const DRIFT = {pinpoint: {scale: .003, turn: .002, noise: .002}, wheels: {scale: .028, turn: .014, noise: .012}};
const TICKS = 537.7, TOP = 1.1, TRAIL = 700, FIELD_DRAW = 84 * .0254;
const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif', MONO = 'Menlo, Consolas, monospace';

// Sample the same continuous angles that animate the hardware. Differencing
// the chassis position would miss steering in place and reversed wheel axes.
function motorBanks(id, sim) {
    const motor = (angle, limit, label = '') => ({angle, limit, label});
    const stations = sim?.stations || [], modules = sim?.modules || [];
    if (id === 'omnibot' && stations.length) {
        return [omniMotorOrder(stations).map((index, i) => {
            const m = stations[index];
            return motor(() => m.spin * OMNI_POLARITY[i], TOP / m.radius);
        })];
    }
    if (stations.length) {
        // The Kiwi spur mesh reverses the input. Positive means driving that
        // wheel forward, including the motion from its rotating carrier.
        return [stations.map(m => motor(() => -(m.angle + m.spin / m.tourDriveRatio),
            TOP / (m.radius * Math.abs(m.tourDriveRatio))))];
    }
    if (id === 'diffy-swerve') {
        // Opposing motor rotations drive each pod. Common rotation steers it.
        return [modules.flatMap((m, i) => [1, -1].map(sign => motor(
            () => (m.angle + sign * m.ringRatio * m.spin) * m.motorPerRing,
            TOP / m.radius * m.ringRatio * m.motorPerRing,
            'Pod ' + (i + 1))))];
    }
    const base = modules.filter(m => m.hinge).map(m => motor(() => m.spin, TOP / m.radius));
    if (id !== 'swechanum') return [base];
    const pods = modules.filter(m => m.steer).flatMap(m => [
        motor(() => m.input.angle, TOP / m.radius * 3.1, 'Drive'),
        motor(() => m.steer.angle, 12, 'Steer')
    ]);
    return [base, pods];
}

// `display` is the laptop's ({canvas, map, mesh}: desk-laptop.js); `id` the robot's. Returns:
// `reset()` (the robot set down where its run started), `update(object, dt, time, hasPad, panAngle)`
// (the robot's holder in the field's frame, controller connection and camera angle), and `feed`
// ({target, camera}: only allocated for an installed webcam).
export function driverStation(display, id, sim, hasCamera) {
    const kind = STATIONS[id] || STATIONS.mecanum, drift = DRIFT[kind.odometry];
    const {canvas, map, mesh} = display, g = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
    const [base, pods] = motorBanks(id, sim), all = pods ? base.concat(pods) : base;
    let motors, truth, est, trailTrue, trailEst, steer, volts, amps, speed, start, drawnAt = -1, seed = 1;
    const noise = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647 * 2 - 1; };
    const reset = () => {
        first?.reset();
        truth = null; est = {x: 0, z: 0, h: 0}; trailTrue = []; trailEst = [];
        motors = base;
        steer = Array(kind.steer).fill(0);
        for (const m of all) {
            m.previous = m.angle();
            m.rate = m.ticks = 0;
        }
        volts = kind.volts; amps = 0; speed = 0; start = performance.now(); drawnAt = -1; seed = 1;
    };
    const CAM = [40, 140, 560, 315];
    const feed = hasCamera ? cameraFeed() : null;
    const direction = feed && new T.Vector3();
    function cameraFeed() {
        const target = new T.WebGLRenderTarget(512, 288);
        target.texture.colorSpace = T.SRGBColorSpace;
        const geometry = mesh.geometry; geometry.computeBoundingBox();
        const b = geometry.boundingBox, sw = b.max.x - b.min.x, sh = b.max.y - b.min.y;
        const [x, y, w, h] = CAM;
        const plane = new T.Mesh(new T.PlaneGeometry(w / W * sw, h / H * sh), new T.MeshBasicMaterial({map: target.texture, toneMapped: false}));
        plane.position.set(b.min.x + (x + w / 2) / W * sw, b.max.y - (y + h / 2) / H * sh, b.max.z + .0003);
        plane.layers.set(FEED_LAYER);
        mesh.add(plane);
        return {target, plane, camera: new T.PerspectiveCamera(72, w / h, .03, 30)};
    }

    function update(object, dt, time, hasPad, panAngle = 0) {
        const now = {x: object.position.x, z: object.position.z, h: object.rotation.y};
        if (!truth) { truth = now; est = {...now}; }
        const dx = now.x - truth.x, dz = now.z - truth.z;
        let dh = now.h - truth.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        const moved = Math.hypot(dx, dz);
        // The estimate: the same step, turned by how far its heading is off and scaled a little wrong, with noise.
        est.h += dh * (1 + drift.turn) + noise() * drift.noise * .4 * moved;
        const off = est.h - now.h, c = Math.cos(off), s = Math.sin(off), k = 1 + drift.scale;
        est.x += (dx * c + dz * s) * k + noise() * drift.noise * moved;
        est.z += (-dx * s + dz * c) * k + noise() * drift.noise * moved;
        // The convertible has independent encoders on either side. Switch
        // readouts at the same half turn as its physics swaps ground contact.
        const active = pods && sim.body.elements[5] < 0 ? pods : base;
        let changed = active !== motors;
        motors = active;
        for (const m of all) {
            const angle = m.angle(), delta = angle - m.previous;
            m.previous = angle;
            const rate = dt > 0 ? T.MathUtils.clamp(delta / (m.limit * dt), -1, 1) : 0;
            const next = Math.abs(rate) < .005 ? 0 : rate;
            if (Math.sign(next) !== Math.sign(m.rate)) changed = true;
            m.rate = next;
            m.ticks += delta * TICKS / (2 * Math.PI);
        }
        // The Kiwi servos report their own angles even during a turn in place.
        for (let i = 0; i < kind.steer; i++) steer[i] = degrees(sim?.stations?.[i]?.angle ?? 0);
        if (dt > 0) speed = T.MathUtils.lerp(speed, Math.hypot(moved, Math.abs(dh) * .2) / dt, Math.min(1, dt * 6));
        const load = Math.min(1, speed / TOP), minutes = (performance.now() - start) / 60000;
        amps = T.MathUtils.lerp(amps, .9 + motors.length * 2.4 * load, Math.min(1, dt * 4));
        volts = kind.volts - .05 * minutes - amps * .028 + noise() * .004;
        truth = now;
        if (moved > .004 || !trailTrue.length) {
            trailTrue.push([now.x, now.z]); trailEst.push([est.x, est.z]);
            if (trailTrue.length > TRAIL) { trailTrue.shift(); trailEst.shift(); }
        }
        if (!changed && drawnAt >= 0 && time - drawnAt < 100) return;
        drawnAt = time;
        const angle = Math.round(T.MathUtils.radToDeg(panAngle));
        const pan = angle ? `${Math.abs(angle)}° ${angle > 0 ? 'left' : 'right'}` : 'Center';
        if (first) first.draw({
            mode: (motors === pods ? 'Swerve' : 'Mecanum') + ' TeleOp',
            pad: hasPad, volts, amps, elapsed: performance.now() - start, pose: est, count: motors.length, speed
        });
        else if (kind.style === 'torque') torque(hasPad);
        else motionmodule(hasPad, pan);
        map.needsUpdate = true;
    }

    const panel = (x, y, w, h, fill = '#17181b', stroke = '#2a2c31', r = 14) => { g.fillStyle = fill; g.strokeStyle = stroke; g.lineWidth = 2; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); g.stroke(); };
    const text = (s, x, y, font, color, align = 'left') => { g.font = font; g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y); };
    const fixed = (v, d = 2) => (v < 0 ? '−' : '') + Math.abs(v).toFixed(d);
    function positionError(x, y, dark) {
        if (!truth) return;
        const mm = Math.hypot(est.x - truth.x, est.z - truth.z) * 1000;
        const high = mm > 60;
        const label = high ? 'High error' : dark ? 'Error' : 'Off by';
        const color = dark ? (high ? '#e6a25a' : '#8fe0b0') : (high ? '#914f13' : '#2a6f4a');
        text(`${label} ${mm.toFixed(0)} mm`, x, y, `bold ${dark ? 18 : 17}px ${MONO}`, color, dark ? 'center' : 'left');
    }
    const degrees = h => ((Math.round(h * 1800 / Math.PI) % 3600 + 3600) % 3600) / 10;

    // The field from above in a square, as the driver at the table sees it (away from the table up): tiles,
    // the real path dashed, the odometry's solid, the robot where it is (outline) and where it thinks it is
    // (filled, its heading a line).
    function fieldMap(x, y, size, ink, real, tiles, edge) {
        g.fillStyle = tiles; g.fillRect(x, y, size, size);
        g.strokeStyle = edge; g.lineWidth = 1;
        for (let k = 1; k < 3.5; k++) { const at = k / 3.5 * size; g.beginPath(); g.moveTo(x + at, y); g.lineTo(x + at, y + size); g.moveTo(x, y + at); g.lineTo(x + size, y + at); g.stroke(); }
        g.lineWidth = 3; g.strokeRect(x, y, size, size);
        const px = (fx, fz) => [x + (.5 - fx / FIELD_DRAW) * size, y + (.5 - fz / FIELD_DRAW) * size];
        const path = (trail, colour, width, dash = []) => {
            g.strokeStyle = colour; g.lineWidth = width; g.setLineDash(dash); g.beginPath();
            trail.forEach(([a, b], i) => { const [u, v] = px(a, b); i ? g.lineTo(u, v) : g.moveTo(u, v); });
            g.stroke(); g.setLineDash([]);
        };
        path(trailTrue, real, 2, [6, 6]); path(trailEst, ink, 3);
        const robot = (p, fill) => {
            const [u, v] = px(p.x, p.z), r = size * .045;
            g.save(); g.translate(u, v); g.rotate(-p.h);
            g.beginPath(); g.roundRect(-r, -r, r * 2, r * 2, 4);
            if (fill) { g.fillStyle = ink; g.globalAlpha = .85; g.fill(); g.globalAlpha = 1; } else { g.strokeStyle = real; g.lineWidth = 2; g.stroke(); }
            g.strokeStyle = fill ? '#0b0c0e' : real; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -r * 1.5); g.stroke();
            g.restore();
        };
        if (truth && feed) {
            // The camera pans independently of the chassis heading. Show its
            // actual direction even when the robot is standing still.
            feed.camera.getWorldDirection(direction);
            const [u, v] = px(truth.x, truth.z), aim = Math.atan2(-direction.z, -direction.x);
            const half = Math.atan(feed.camera.aspect * Math.tan(T.MathUtils.degToRad(feed.camera.fov / 2)));
            g.save();
            g.beginPath(); g.rect(x, y, size, size); g.clip();
            g.beginPath(); g.moveTo(u, v); g.arc(u, v, size * .22, aim - half, aim + half); g.closePath();
            g.fillStyle = ink; g.globalAlpha = .2; g.fill();
            g.restore();
        }
        if (truth) { robot(truth, false); robot(est, true); }
    }

    // The neutral line never moves. Motor encoders can keep accumulating
    // turns for the entire drive without pinning the speed bars at an end.
    function motorBars(zero, first, pitch, dark) {
        const blue = '#2479dc', purple = '#774bc9';
        const legend = first - (dark ? 40 : 32), label = dark ? 36 : 650;
        text('← Reverse', zero - 16, legend, `bold 17px ${FONT}`, dark ? '#c6a6ff' : purple, 'right');
        text('Forward →', zero + 16, legend, `bold 17px ${FONT}`, dark ? '#82bcff' : blue);
        text('Total ticks', dark ? 596 : W - 48, legend, `bold 17px ${FONT}`, dark ? '#9fb3d9' : '#4a5266', 'right');
        motors.forEach((m, i) => {
            const y = Math.round(first + i * pitch), color = m.rate > 0 ? blue : purple;
            text(`M${i + 1}`, label, y + 7, `bold ${dark ? 22 : 19}px ${FONT}`, dark ? '#e8e9ec' : m.rate ? color : '#4a5266');
            if (m.label) text(m.label, label + 40, y + 6, `16px ${FONT}`, '#b8bfce');
            g.fillStyle = dark ? '#2e333d' : '#eceef2'; g.fillRect(zero - 162, y - 10, 324, 20);
            g.fillStyle = color; g.fillRect(zero, y - 10, Math.round(162 * m.rate), 20);
            g.fillStyle = '#929ab0'; g.fillRect(zero - 1, y - 13, 2, 26);
            text(Math.round(m.ticks).toString(), dark ? 596 : W - 48, y + 7,
                `${dark ? 21 : 17}px ${MONO}`, dark ? '#e8e9ec' : '#2b3142', 'right');
        });
    }

    function torque(hasPad) {
        g.fillStyle = '#0d0e10'; g.fillRect(0, 0, W, H);
        // The header: the app's name, connected, the network and the gamepad.
        panel(16, 14, W - 32, 74);
        text('DRIVER STATION', 76, 61, `bold 25px ${FONT}`, '#e8e9ec');
        g.fillStyle = '#c9ccd2'; g.beginPath(); g.roundRect(34, 38, 28, 24, 6); g.fill();
        g.fillStyle = '#0d0e10'; g.fillRect(41, 46, 4, 4); g.fillRect(51, 46, 4, 4);
        panel(300, 32, 210, 38, '#13261c', '#2f6b47', 19);
        g.fillStyle = '#6fd69a'; g.beginPath(); g.arc(322, 51, 5, 0, 7); g.fill();
        text('Robot Connected', 336, 58, `20px ${FONT}`, '#8fe0b0');
        text(`${kind.host} · Ping: 2ms`, W - 290, 58, `18px ${FONT}`, '#a3a7ae', 'right');
        for (let k = 0; k < 4; k++) { g.fillStyle = '#6fd69a'; g.fillRect(W - 262 + k * 9, 66 - k * 8 - 8, 6, k * 8 + 8); }
        text(hasPad ? 'Gamepad' : 'Keys · touch', W - 160, 70, `16px ${FONT}`, hasPad ? '#8fe0b0' : '#a3a7ae', 'center');
        g.fillStyle = hasPad ? '#6fd69a' : '#a3a7ae'; g.beginPath(); g.roundRect(W - 178, 30, 36, 21, 8); g.fill();
        g.fillStyle = '#17181b'; g.fillRect(W - 171, 39, 10, 3); g.fillRect(W - 167, 35, 3, 11); g.fillRect(W - 154, 38, 5, 5);
        text('•••', W - 60, 62, `bold 26px ${FONT}`, '#e8e9ec', 'center');
        // The op mode running, and the battery.
        panel(16, 102, 600, 70, '#1a1e26', '#33405a');
        text('AUTO', 40, 132, `bold 14px ${FONT}`, '#7d8594'); text('TELEOP', 592, 132, `bold 14px ${FONT}`, '#7d8594', 'right');
        text(kind.opMode, 316, 148, `bold 26px ${FONT}`, '#f1f2f4', 'center');
        panel(632, 102, W - 648, 70);
        g.strokeStyle = '#6fd69a'; g.lineWidth = 2.5; g.strokeRect(660, 124, 46, 26); g.fillStyle = '#6fd69a'; g.fillRect(706, 131, 5, 12);
        g.fillRect(663, 127, 40 * T.MathUtils.clamp((volts - kind.volts * .8) / (kind.volts * .2), .1, 1), 20);
        text(`${volts.toFixed(2)} V`, 730, 148, `bold 30px ${MONO}`, '#8fe0b0');
        text(`${amps.toFixed(1)} A`, W - 40, 148, `20px ${MONO}`, '#a3a7ae', 'right');
        panel(632, 186, W - 648, H - 202);
        text('ODOMETRY', 656, 216, `bold 15px ${FONT}`, '#9fb3d9');
        text(kind.odometry === 'pinpoint' ? 'goBILDA Pinpoint' : 'Drive encoders', W - 40, 216, `15px ${FONT}`, '#a3a7ae', 'right');
        const size = Math.min(W - 696, H - 290), center = 632 + (W - 648) / 2;
        fieldMap(center - size / 2, 232, size, '#6fd69a', '#c9ccd2', '#202227', '#34363c');
        positionError(center, H - 30, true);
        const top = 298 + motors.length * 48;
        panel(16, 186, 600, top - 202);
        text('MOTORS', 36, 220, `bold 17px ${FONT}`, '#9fb3d9');
        text('Running', 596, 220, `bold 17px ${FONT}`, '#8fe0b0', 'right');
        motorBars(290, 298, 48, true);
        panel(16, top, 600, H - top - 16);
        text('TELEMETRY', 36, top + 33, `bold 16px ${FONT}`, '#9fb3d9');
        text(`Loop ${(9 + Math.abs(noise()) * 3).toFixed(1)} ms`, 596, top + 33, `17px ${MONO}`, '#a3a7ae', 'right');
        const lines = [
            ['Pose x', `${fixed(est.x * 39.37, 1)} in`], ['Pose y', `${fixed(-est.z * 39.37, 1)} in`], ['Heading', `${degrees(est.h).toFixed(1)}°`],
            ...steer.map((a, i) => [`Servo ${i + 1} absolute`, `${a.toFixed(1)}°`])
        ];
        lines.forEach(([key, value], i) => {
            const h = (H - top - 68) / lines.length, y = top + 52 + i * h;
            g.fillStyle = '#2a2c31'; g.fillRect(36, y, 560, 2);
            text(key, 36, y + h / 2 + 8, `24px ${FONT}`, '#c9ccd2');
            text(value, 596, y + h / 2 + 8, `bold 27px ${MONO}`, '#e8e9ec', 'right');
        });
    }

    function motionmodule(hasPad, pan) {
        g.fillStyle = '#f3f4f7'; g.fillRect(0, 0, W, H);
        g.fillStyle = '#1d2333'; g.fillRect(0, 0, W, 86);
        text('MotionModule', 40, 54, `bold 30px ${FONT}`, '#ffffff');
        text(kind.host, 270, 54, `20px ${MONO}`, '#a9b3cc');
        const chip = (x, label) => { g.fillStyle = '#2a6f4a'; g.beginPath(); g.roundRect(x, 26, 150, 36, 18); g.fill(); text(label, x + 75, 51, `bold 16px ${FONT}`, '#e9f7ef', 'center'); };
        chip(W - 520, 'Wi-Fi · 5 GHz'); chip(W - 360, 'Drive ENABLED');
        text(`CPU ${(51 + noise() * .6 + Math.min(6, speed * 6)).toFixed(0)}°C`, W - 40, 51, `bold 18px ${FONT}`, '#ffffff', 'right');
        const card = (x, y, w, h, title) => { g.fillStyle = '#ffffff'; g.strokeStyle = '#dfe2e8'; g.lineWidth = 2; g.beginPath(); g.roundRect(x, y, w, h, 12); g.fill(); g.stroke(); text(title, x + 18, y + 30, `bold 16px ${FONT}`, '#4a5266'); };
        if (feed) {
            card(CAM[0] - 16, CAM[1] - 44, CAM[2] + 32, CAM[3] + 60, 'Camera · USB webcam');
            text(pan, CAM[0] + CAM[2], CAM[1] - 14, `bold 17px ${MONO}`, '#2a6f4a', 'right');
            g.fillStyle = '#0b0d12'; g.fillRect(...CAM);
        }
        const mx = 632, my = 100;
        const left = feed ? 24 : mx, ly = feed ? CAM[1] + CAM[3] + 32 : 492, width = feed ? CAM[2] + 32 : W - mx - 24;
        card(left, ly, width, H - ly - 16, 'Driver');
        const log = [
            ['Controller', `Keyboard · touch${hasPad ? ' · gamepad' : ''}`], ['Drive', 'Field centric · deadzone 15%'],
            ['Watchdog', `${(2 + Math.abs(noise()) * 6).toFixed(0)} ms since last command`], ['Speed', `${speed.toFixed(2)} m/s`],
            ['Uptime', `${((performance.now() - start) / 1000).toFixed(0)} s`]
        ];
        log.forEach(([key, value], i) => {
            const y = ly + 81 + i * 53;
            g.fillStyle = '#eceef2'; g.fillRect(left + 18, y - 32, width - 36, 2);
            text(key, left + 18, y, `19px ${FONT}`, '#586278');
            text(value, left + width - 18, y, `bold 19px ${MONO}`, '#2b3142', 'right');
        });
        card(mx, my, W - mx - 24, 210, 'Motors');
        motorBars(mx + 222, my + 62, 148 / 3, false);
        // The battery, and the Kiwi's steering servos or the IMU's heading.
        const sy = my + 226, half = (W - mx - 40) / 2;
        card(mx, sy, half, 150, 'Battery');
        text(`${volts.toFixed(2)} V`, mx + 18, sy + 86, `bold 34px ${MONO}`, volts > kind.volts * .92 ? '#2a6f4a' : '#b06a1f');
        text(`${amps.toFixed(1)} A draw`, mx + 18, sy + 120, `16px ${FONT}`, '#6b7387');
        const ix = mx + half + 16;
        card(ix, sy, half, 150, kind.steer ? 'Steering servos' : 'IMU · MPU6500');
        if (kind.steer) steer.forEach((a, i) => {
            text(`S${i + 1}`, ix + 18, sy + 64 + i * 28, `18px ${FONT}`, '#586278');
            text(`${a.toFixed(1)}°`, ix + half - 18, sy + 64 + i * 28, `bold 19px ${MONO}`, '#2b3142', 'right');
        });
        else {
            const cx = ix + half / 2, cy = sy + 92, r = 42;
            g.strokeStyle = '#cfd4dc'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke();
            g.strokeStyle = '#6a4fb8'; g.lineWidth = 4; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx - Math.sin(est.h) * r, cy - Math.cos(est.h) * r); g.stroke();
            text(`${Math.round(degrees(est.h)) % 360}°`, cx + r + 14, cy + 6, `bold 16px ${MONO}`, '#2b3142');
        }
        // On the Kiwi the odometry plot gets the whole left column.
        if (!feed) {
            const size = 548;
            card(24, my, 592, H - my - 16, 'Odometry · wheel encoders');
            fieldMap(46, my + 50, size, '#2f7fd8', '#7b8294', '#e7e9ee', '#c3c8d1');
            text(`x ${fixed(est.x)} m    y ${fixed(-est.z)} m    θ ${degrees(est.h).toFixed(1)}°`, 46, H - 74, `bold 21px ${MONO}`, '#2b3142');
            positionError(46, H - 38, false);
            return;
        }
        const oy = sy + 166, size = Math.max(80, Math.min(H - oy - 64, 260));
        card(mx, oy, W - mx - 24, H - oy - 16, 'Odometry · wheel encoders');
        fieldMap(mx + 18, oy + 44, size, '#2f7fd8', '#7b8294', '#e7e9ee', '#c3c8d1');
        const tx = mx + size + 42;
        text(`x ${fixed(est.x, 2)} m`, tx, oy + 84, `bold 18px ${MONO}`, '#2b3142');
        text(`y ${fixed(-est.z, 2)} m`, tx, oy + 112, `bold 18px ${MONO}`, '#2b3142');
        text(`θ ${degrees(est.h).toFixed(1)}°`, tx, oy + 140, `bold 18px ${MONO}`, '#2b3142');
        positionError(tx, oy + 178, false);
    }

    // Off the laptop again: its webcam's plane and picture let go, the screen dark.
    const dispose = () => {
        if (feed) {
            const {plane, target, camera} = feed;
            plane.removeFromParent(); plane.geometry.dispose(); plane.material.dispose(); target.dispose(); camera.removeFromParent();
        }
        g.fillStyle = '#000'; g.fillRect(0, 0, W, H); map.needsUpdate = true;
    };
    const first = kind.style === 'first' ? firstStation(g, {text, panel, motorBars, fieldMap, positionError}) : null;
    reset();
    return {reset, update, feed, kind, dispose};
}
