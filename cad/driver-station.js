// The laptop on the driver's table by the field in the garage (garage.js `ARENA`): while a chassis is
// driven, it shows that robot's own front end, live. A robot on a REV Control Hub (or Systemcore, taken
// as one) shows Torque's Driver Station (assets/torque-driver-station.webp); one on Aloe's own Raspberry
// Pi electronics shows MotionModule's dashboard, its camera streaming. Both read the same made-up but
// consistent telemetry: each drive motor's encoder, the battery sagging under load, and odometry, the
// pose the robot thinks it has drawn on a little field beside where it really is, drifting apart as it
// drives (Pinpoint pods barely, wheel encoders more, slipping).
import * as T from 'three';

// Which front end and sensors each chassis has, from its project: the Kiwi V2 a Control Hub with a
// Pinpoint; the A301 robots Systemcore and Motioncore on an 18 V pack; the Kiwi V1 and OmniBot a Pi 4
// with Aloe's own drivers and code, MotionModule's dashboard; the simple swerve's Control Hub.
export const STATIONS = {
    'kiwi-v2': {style: 'torque', host: 'Control Hub', odometry: 'pinpoint', volts: 12.9, drive: 3, steer: 3, opMode: 'Kiwi Field Centric'},
    'swechanum': {style: 'torque', host: 'Systemcore', odometry: 'wheels', volts: 20.1, drive: 8, steer: 0, opMode: 'Swechanum TeleOp'},
    'mecanum': {style: 'torque', host: 'Systemcore', odometry: 'wheels', volts: 20.1, drive: 4, steer: 0, opMode: 'Mecanum TeleOp'},
    'diffy-swerve': {style: 'torque', host: 'Control Hub', odometry: 'wheels', volts: 12.9, drive: 4, steer: 0, opMode: 'Diffy Swerve TeleOp'},
    // (Kiwi V1 carries no camera: no webcam tile, `cam: false`.)
    'kiwi-v1': {style: 'motionmodule', host: 'kiwi.local', odometry: 'wheels', volts: 12.6, drive: 3, steer: 3, cam: false},
    'omnibot': {style: 'motionmodule', host: 'omnibot.local', odometry: 'wheels', volts: 12.4, drive: 3, steer: 0}
};
// The layer the camera feed's plane is on: drawn by the view, never by the robot's own camera.
export const FEED_LAYER = 3;
// How far each kind of odometry is off: its scale, its heading's scale, and noise per metre driven.
const DRIFT = {pinpoint: {scale: .003, turn: .002, noise: .002}, wheels: {scale: .028, turn: .014, noise: .012}};
const TICKS = 537.7, WHEEL = .096 * Math.PI, TOP = 1.1, TRAIL = 700, FIELD_DRAW = 84 * .0254;
const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif', MONO = 'Menlo, Consolas, monospace';

// `display` is the laptop's ({canvas, map, mesh}: desk-laptop.js); `id` the robot's. Returns:
// `reset()` (the robot set down where its run started), `update(object, dt, time)` (the robot's holder,
// in the field's frame: read each frame it drives), and `feed`, where MotionModule's camera shows
// ({target, camera}: the room renders the robot's view into it, or null for Torque).
export function driverStation(display, id) {
    const kind = STATIONS[id] || STATIONS.mecanum, drift = DRIFT[kind.odometry];
    const {canvas, map, mesh} = display, g = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
    let truth, est, trailTrue, trailEst, ticks, steer, volts, amps, speed, start, drawnAt = -1, seed = 1;
    const noise = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647 * 2 - 1; };
    const reset = () => {
        truth = null; est = {x: 0, z: 0, h: 0}; trailTrue = []; trailEst = [];
        ticks = Array(kind.drive).fill(0); steer = Array(kind.steer).fill(0);
        volts = kind.volts; amps = 0; speed = 0; start = performance.now(); drawnAt = -1; seed = 1;
    };
    reset();

    // MotionModule's camera stream: a small render target shown on a plane laid over its tile.
    let feed = null;
    const CAM = [40, 140, 560, 315];
    if (kind.style === 'motionmodule' && kind.cam !== false) {
        const target = new T.WebGLRenderTarget(512, 288);
        target.texture.colorSpace = T.SRGBColorSpace;
        const geometry = mesh.geometry; geometry.computeBoundingBox();
        const b = geometry.boundingBox, sw = b.max.x - b.min.x, sh = b.max.y - b.min.y;
        const [x, y, w, h] = CAM;
        const plane = new T.Mesh(new T.PlaneGeometry(w / W * sw, h / H * sh), new T.MeshBasicMaterial({map: target.texture, toneMapped: false}));
        plane.position.set(b.min.x + (x + w / 2) / W * sw, b.max.y - (y + h / 2) / H * sh, b.max.z + .0003);
        plane.layers.set(FEED_LAYER);
        mesh.add(plane);
        feed = {target, plane, camera: new T.PerspectiveCamera(72, w / h, .03, 30)};
    }

    function update(object, dt, time) {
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
        // Each drive wheel round the middle: how far its rim rolled, from the step in the robot's own frame.
        const ch = Math.cos(now.h), sh = Math.sin(now.h), fx = dx * ch - dz * sh, fz = dx * sh + dz * ch;
        for (let i = 0; i < kind.drive; i++) {
            const a = (i + .5) / kind.drive * Math.PI * 2, roll = -fx * Math.sin(a) + fz * Math.cos(a) + dh * .16;
            ticks[i] += roll / WHEEL * TICKS * (i % 2 ? -1 : 1);
        }
        if (moved > 1e-5) for (let i = 0; i < kind.steer; i++) steer[i] = (Math.round(Math.atan2(fx, -fz) * 1800 / Math.PI) + 3600) % 3600 / 10;
        if (dt > 0) speed = T.MathUtils.lerp(speed, Math.hypot(moved, Math.abs(dh) * .2) / dt, Math.min(1, dt * 6));
        const load = Math.min(1, speed / TOP), minutes = (performance.now() - start) / 60000;
        amps = T.MathUtils.lerp(amps, .9 + kind.drive * 2.4 * load, Math.min(1, dt * 4));
        volts = kind.volts - .05 * minutes - amps * .028 + noise() * .004;
        truth = now;
        if (moved > .004 || !trailTrue.length) {
            trailTrue.push([now.x, now.z]); trailEst.push([est.x, est.z]);
            if (trailTrue.length > TRAIL) { trailTrue.shift(); trailEst.shift(); }
        }
        if (time - drawnAt < 100) return;
        drawnAt = time;
        (kind.style === 'torque' ? torque : motionmodule)();
        map.needsUpdate = true;
    }

    const panel = (x, y, w, h, fill = '#17181b', stroke = '#2a2c31', r = 14) => { g.fillStyle = fill; g.strokeStyle = stroke; g.lineWidth = 2; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); g.stroke(); };
    const text = (s, x, y, font, color, align = 'left') => { g.font = font; g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y); };
    const fixed = (v, d = 2) => (v < 0 ? '−' : '') + Math.abs(v).toFixed(d);
    const errorMm = () => Math.hypot(est.x - truth.x, est.z - truth.z) * 1000;
    const degrees = h => ((h * 180 / Math.PI) % 360 + 360) % 360;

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
            g.save(); g.translate(u, v); g.rotate(Math.PI - p.h);
            g.beginPath(); g.roundRect(-r, -r, r * 2, r * 2, 4);
            if (fill) { g.fillStyle = ink; g.globalAlpha = .85; g.fill(); g.globalAlpha = 1; } else { g.strokeStyle = real; g.lineWidth = 2; g.stroke(); }
            g.strokeStyle = fill ? '#0b0c0e' : real; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -r * 1.5); g.stroke();
            g.restore();
        };
        if (truth) { robot(truth, false); robot(est, true); }
    }

    function torque() {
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
        text('User 1', W - 160, 70, `16px ${FONT}`, '#a3a7ae', 'center');
        g.fillStyle = '#a3a7ae'; g.beginPath(); g.roundRect(W - 178, 34, 36, 18, 8); g.fill();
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
        // The field: the odometry's path against where the robot really went.
        panel(16, 186, 600, H - 202);
        text('ODOMETRY', 36, 216, `bold 15px ${FONT}`, '#9fb3d9');
        text(kind.odometry === 'pinpoint' ? 'goBILDA Pinpoint' : 'Drive encoders', 596, 216, `15px ${FONT}`, '#7d8594', 'right');
        const size = Math.min(560, H - 290);
        fieldMap(36 + (560 - size) / 2, 232, size, '#6fd69a', '#c9ccd2', '#202227', '#34363c');
        if (truth) text(`error ${errorMm().toFixed(0)} mm`, 316, H - 30, `bold 18px ${MONO}`, errorMm() > 60 ? '#e6a25a' : '#8fe0b0', 'center');
        // Telemetry, as the op mode sends it.
        panel(632, 186, W - 648, H - 202);
        text('ROBOT STATUS & TELEMETRY', 656, 216, `bold 15px ${FONT}`, '#9fb3d9');
        g.fillStyle = '#121315'; g.fillRect(656, 232, W - 696, 46); g.fillStyle = '#6fd69a'; g.fillRect(656, 232, 4, 46);
        text(`Status : Running ${kind.opMode}`, 676, 263, `20px ${FONT}`, '#8fe0b0');
        const names = kind.drive === 8 ? ['FL', 'FR', 'BL', 'BR'].flatMap(c => [`${c} drive`, `${c} steer`]) : ticks.map((t, i) => `Motor ${i}`);
        const lines = [
            ['Pose x', `${fixed(est.x * 39.37, 1)} in`], ['Pose y', `${fixed(-est.z * 39.37, 1)} in`], ['Heading', `${degrees(est.h).toFixed(1)}°`],
            ...ticks.map((t, i) => [`${names[i]} encoder`, Math.round(t).toString()]),
            ...steer.map((a, i) => [`Module ${i} absolute`, `${a.toFixed(1)}°`]),
            ['Loop time', `${(9 + Math.abs(noise()) * 3).toFixed(1)} ms`]
        ];
        const rows = Math.min(lines.length, Math.floor((H - 310) / 30));
        lines.slice(0, rows).forEach(([k, v], i) => text(`${k} : ${v}`, 656, 312 + i * 30, `19px ${FONT}`, '#e8e9ec'));
    }

    function motionmodule() {
        g.fillStyle = '#f3f4f7'; g.fillRect(0, 0, W, H);
        g.fillStyle = '#1d2333'; g.fillRect(0, 0, W, 86);
        text('MotionModule', 40, 54, `bold 30px ${FONT}`, '#ffffff');
        text(kind.host, 270, 54, `20px ${MONO}`, '#a9b3cc');
        const chip = (x, label) => { g.fillStyle = '#2a6f4a'; g.beginPath(); g.roundRect(x, 26, 150, 36, 18); g.fill(); text(label, x + 75, 51, `bold 16px ${FONT}`, '#e9f7ef', 'center'); };
        chip(W - 520, 'Wi-Fi · 5 GHz'); chip(W - 360, 'Drive ENABLED');
        text(`CPU ${(51 + noise() * .6 + Math.min(6, speed * 6)).toFixed(0)}°C`, W - 40, 51, `bold 18px ${FONT}`, '#ffffff', 'right');
        const card = (x, y, w, h, title) => { g.fillStyle = '#ffffff'; g.strokeStyle = '#dfe2e8'; g.lineWidth = 2; g.beginPath(); g.roundRect(x, y, w, h, 12); g.fill(); g.stroke(); text(title, x + 18, y + 30, `bold 16px ${FONT}`, '#4a5266'); };
        // The camera's tile; its picture is the plane over it.
        if (feed) { card(CAM[0] - 16, CAM[1] - 44, CAM[2] + 32, CAM[3] + 60, 'Camera · USB webcam'); g.fillStyle = '#0b0d12'; g.fillRect(...CAM); }
        // Under the camera (or in its place, with none), the controller and the safety checks it keeps, as the dashboard logs them.
        const ly = feed ? CAM[1] + CAM[3] + 32 : CAM[1] - 44;
        card(CAM[0] - 16, ly, CAM[2] + 32, H - ly - 16, 'Driver');
        const log = [
            `Controller  keyboard · gamepad 1`, `Drive  field centric · deadzone 15%`,
            `Watchdog  ${(2 + Math.abs(noise()) * 6).toFixed(0)} ms since last command`, `Speed  ${(speed).toFixed(2)} m/s`,
            `Uptime  ${((performance.now() - start) / 1000).toFixed(0)} s`
        ];
        log.forEach((line, i) => text(line, CAM[0] + 4, ly + 66 + i * 30, `17px ${MONO}`, '#2b3142'));
        // Motors: each one's power as a bar either side of zero, and its encoder.
        const mx = 632, my = 100;
        card(mx, my, W - mx - 24, 210, 'Motors');
        const power = Math.min(1, speed / TOP);
        ticks.forEach((t, i) => {
            const y = my + 52 + i * (148 / Math.max(3, ticks.length)), p = power * (i % 2 ? -1 : 1) * (.8 + .2 * Math.sin(i + t * .001));
            text(`M${i + 1}`, mx + 18, y + 12, `bold 15px ${FONT}`, '#4a5266');
            g.fillStyle = '#eceef2'; g.fillRect(mx + 60, y, 260, 16);
            g.fillStyle = p >= 0 ? '#2f7fd8' : '#6a4fb8'; g.fillRect(mx + 190, y, 130 * p, 16);
            text(`${Math.round(t)} ticks`, W - 48, y + 13, `15px ${MONO}`, '#2b3142', 'right');
        });
        // The battery, and the Kiwi's steering servos or the IMU's heading.
        const sy = my + 226, half = (W - mx - 40) / 2;
        card(mx, sy, half, 150, 'Battery');
        text(`${volts.toFixed(2)} V`, mx + 18, sy + 86, `bold 34px ${MONO}`, volts > kind.volts * .92 ? '#2a6f4a' : '#b06a1f');
        text(`${amps.toFixed(1)} A draw`, mx + 18, sy + 120, `16px ${FONT}`, '#6b7387');
        const ix = mx + half + 16;
        card(ix, sy, half, 150, kind.steer ? 'Steering servos' : 'IMU · MPU6500');
        if (kind.steer) steer.forEach((a, i) => text(`S${i}  ${a.toFixed(0)}°`, ix + 18, sy + 64 + i * 26, `16px ${MONO}`, '#2b3142'));
        else {
            const cx = ix + half / 2, cy = sy + 92, r = 42;
            g.strokeStyle = '#cfd4dc'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke();
            g.strokeStyle = '#6a4fb8'; g.lineWidth = 4; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx - Math.sin(est.h) * r, cy - Math.cos(est.h) * r); g.stroke();
            text(`${degrees(est.h).toFixed(0)}°`, cx + r + 14, cy + 6, `bold 16px ${MONO}`, '#2b3142');
        }
        // Odometry beside: where it thinks it is against where it is.
        const oy = sy + 166, size = Math.max(80, Math.min(H - oy - 64, 260));
        card(mx, oy, W - mx - 24, H - oy - 16, 'Odometry · wheel encoders');
        fieldMap(mx + 18, oy + 44, size, '#2f7fd8', '#7b8294', '#e7e9ee', '#c3c8d1');
        const tx = mx + size + 42;
        text(`x ${fixed(est.x, 2)} m`, tx, oy + 84, `bold 18px ${MONO}`, '#2b3142');
        text(`y ${fixed(-est.z, 2)} m`, tx, oy + 112, `bold 18px ${MONO}`, '#2b3142');
        text(`θ ${degrees(est.h).toFixed(1)}°`, tx, oy + 140, `bold 18px ${MONO}`, '#2b3142');
        if (truth) text(`off by ${errorMm().toFixed(0)} mm`, tx, oy + 178, `bold 17px ${MONO}`, errorMm() > 60 ? '#b06a1f' : '#2a6f4a');
    }

    // Off the laptop again: its webcam's plane and picture let go, the screen dark.
    const dispose = () => {
        if (feed) { feed.plane.removeFromParent(); feed.plane.geometry.dispose(); feed.plane.material.dispose(); feed.target.dispose(); feed.camera.removeFromParent(); }
        g.fillStyle = '#000'; g.fillRect(0, 0, W, H); map.needsUpdate = true;
    };
    return {reset, update, feed, kind, dispose};
}
