// The 5" Raspberry Pi touchscreens on OmniBot and Kiwi V1, 800 × 480, drawn as their Pi desktops show
// them and fed by the viewer's drive simulation. OmniBot's words and layout are its own program's
// (CityTechClubProjects/OmniBot omni_robot.py draw_ui, omni_kinematics.py); Kiwi V1 had no saved
// dashboard, so its screen is drawn the same way from what its Pi reads: three 12-bit steering encoders.
import * as T from 'three';

const W = 800, H = 480, BAR = 40, UP = new T.Vector3(0, 1, 0);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const fixed = (v, width, digits, sign = false) => ((sign && v >= 0 ? '+' : '') + v.toFixed(digits)).padStart(width);

// omni_robot.py and omni_kinematics.py
export const OMNI_POLARITY = [1, 1, -1];
const MOTOR_NAMES = ['Motor 0 (Front)', 'Motor 1 (L-Rear)', 'Motor 2 (R-Rear)'];
// Both displays follow the wiring order, independent of the CAD export order.
export function omniMotorOrder(stations) {
    const order = stations.map((_, i) => i).sort((a, b) => stations[a].origin.z - stations[b].origin.z);
    if (stations[order[1]].origin.x > stations[order[2]].origin.x) order.push(order.splice(1, 1)[0]);
    return order;
}
export function shapeMotorPower(power, start = .75, maximum = 1, full = .65) {
    power = clamp(power, -1, 1);
    if (power === 0) return 0;
    const magnitude = Math.abs(power);
    return Math.sign(power) * (magnitude >= full ? maximum : start + (maximum - start) * magnitude / full);
}

// Raspberry Pi OS's top panel: menu, browser, files, terminal, the open window, then the tray and clock.
function taskbar(g, title) {
    g.fillStyle = '#f2f2f2'; g.fillRect(0, 0, W, BAR);
    g.fillStyle = '#e8a33d'; g.fillRect(0, BAR - 2, W, 2);
    g.fillStyle = '#4f9a2f'; g.beginPath(); g.ellipse(17, 10, 6, 3, -.5, 0, 7); g.ellipse(27, 10, 6, 3, .5, 0, 7); g.fill();
    g.fillStyle = '#c51a4a';
    for (const [x, y] of [[16, 17], [28, 17], [22, 21], [16, 25], [28, 25], [22, 29]]) { g.beginPath(); g.arc(x, y, 4.4, 0, 7); g.fill(); }
    g.fillStyle = '#2f7fd8'; g.beginPath(); g.arc(62, 20, 13, 0, 7); g.fill();
    g.strokeStyle = '#ffffff'; g.lineWidth = 1.5; g.beginPath(); g.ellipse(62, 20, 5, 13, 0, 0, 7);
    g.moveTo(49, 20); g.lineTo(75, 20); g.moveTo(51, 13); g.lineTo(73, 13); g.moveTo(51, 27); g.lineTo(73, 27); g.stroke();
    g.fillStyle = '#e6b422'; g.fillRect(84, 10, 12, 5); g.fillRect(84, 13, 28, 18);
    g.fillStyle = '#1b1b1b'; g.fillRect(120, 7, 26, 26);
    g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.beginPath(); g.moveTo(124, 14); g.lineTo(129, 18); g.lineTo(124, 22); g.moveTo(131, 25); g.lineTo(138, 25); g.stroke();
    g.fillStyle = '#d7dde6'; g.fillRect(156, 3, 190, 34);
    g.fillStyle = '#e0a020'; g.beginPath(); g.moveTo(166, 12); g.lineTo(182, 12); g.lineTo(174, 28); g.fill();
    g.fillStyle = '#26262a'; g.font = '16px Arial, sans-serif'; g.textBaseline = 'middle';
    g.fillText(title.length > 18 ? title.slice(0, 16) + '...' : title, 190, 20);
    g.strokeStyle = '#2f7fd8'; g.lineWidth = 2; g.beginPath();
    g.moveTo(610, 14); g.lineTo(622, 26); g.lineTo(616, 32); g.lineTo(616, 8); g.lineTo(622, 14); g.lineTo(610, 26); g.stroke();
    g.strokeStyle = '#8a8f99';
    for (const r of [5, 10, 15]) { g.beginPath(); g.arc(655, 31, r, -2.36, -.79); g.stroke(); }
    g.fillStyle = '#2f7fd8'; g.fillRect(688, 15, 6, 10); g.beginPath(); g.moveTo(694, 15); g.lineTo(702, 8); g.lineTo(702, 32); g.lineTo(694, 25); g.fill();
    g.beginPath(); g.arc(704, 20, 6, -.9, .9); g.stroke(); g.beginPath(); g.arc(704, 20, 11, -.9, .9); g.stroke();
    const now = new Date();
    g.fillStyle = '#26262a'; g.font = '17px Arial, sans-serif';
    g.fillText(String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0'), 735, 20);
    g.textBaseline = 'top';
}

function card(g, x, y, w, h) {
    g.fillStyle = '#ffffff'; g.strokeStyle = 'rgb(210,215,220)'; g.lineWidth = 2;
    g.beginPath(); g.roundRect(x, y, w, h, 16); g.fill(); g.stroke();
}

// The robot's own frame from the simulation: forward and right speeds (m/s) and yaw rate (rad/s),
// the wheels' turning rates (rad/s), all as differences between two draws in simulated seconds.
function reader(simulation, forwardSign) {
    const {stations, motion} = simulation;
    let last = null;
    return seconds => {
        const now = {t: seconds, dx: motion.dx, dz: motion.dz, angle: motion.angle, spin: stations.map(m => m.spin)};
        const before = last && seconds > last.t ? last : null;
        last = now;
        if (!before) return null;
        const dt = seconds - before.t, vx = (now.dx - before.dx) / dt, vz = (now.dz - before.dz) / dt;
        const s = Math.sin(now.angle), c = Math.cos(now.angle);
        return {forward: forwardSign * (vx * s + vz * c), right: -forwardSign * (vx * c - vz * s),
            yaw: (now.angle - before.angle) / dt, spin: now.spin.map((v, i) => (v - before.spin[i]) / dt)};
    };
}

function screen() {
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    return {canvas, g: canvas.getContext('2d')};
}

export function omnibotDashboard(simulation) {
    const {canvas, g} = screen();
    const read = reader(simulation, -1), {peak, stations, pivot} = simulation;
    // Motor 0 is the wheel at the front (least z); 1 and 2 the left (−x) and right rear ones.
    const order = omniMotorOrder(stations);
    const current = [0, 0, 0];
    let stick = [0, 0], drawnAt = 0, travel = 0, side = 0, heading = 0;

    function webcam(x, y, w, h) {
        g.fillStyle = 'rgb(20,22,26)'; g.beginPath(); g.roundRect(x, y, w, h, 8); g.fill();
        g.save(); g.clip();
        // Looking out ahead along the floor: a dark room over warm boards that run past as it drives.
        const horizon = y + h * .46, middle = x + w / 2 - side * 260, pan = ((heading * 420) % w + w) % w;
        const wall = g.createLinearGradient(0, y, 0, horizon);
        wall.addColorStop(0, '#0c0f16'); wall.addColorStop(1, '#1a2132');
        g.fillStyle = wall; g.fillRect(x, y, w, horizon - y);
        g.fillStyle = '#2b3550';
        for (const [at, top, wide] of [[.08, .32, .14], [.45, .12, .2], [.78, .26, .1]]) {
            const left = x + ((at * w + pan) % w);
            g.fillRect(left, y + top * h, wide * w, horizon - y - top * h);
        }
        const floor = g.createLinearGradient(0, horizon, 0, y + h);
        floor.addColorStop(0, '#1e140c'); floor.addColorStop(1, '#5a3b20');
        g.fillStyle = floor; g.fillRect(x, horizon, w, y + h - horizon);
        g.strokeStyle = 'rgba(15,9,4,.75)'; g.lineWidth = 1.5; g.beginPath();
        for (let k = -12; k <= 12; k++) { g.moveTo(middle, horizon); g.lineTo(middle + k * 70 - side * 900, y + h + 400); }
        const step = .18, phase = ((travel / step) % 1 + 1) % 1;
        for (let k = 0; k < 14; k++) {
            const depth = .25 + (k + 1 - phase) * step, row = horizon + h * .12 / depth;
            if (row < y + h) { g.moveTo(x, row); g.lineTo(x + w, row); }
        }
        g.stroke();
        g.restore();
    }

    function draw(enabled, rate) {
        const strafe = rate ? clamp(rate.right / peak.speed, -1, 1) : 0, forward = rate ? clamp(rate.forward / peak.speed, -1, 1) : 0;
        stick = [strafe, -forward];
        g.textBaseline = 'top';
        g.fillStyle = 'rgb(245,246,248)'; g.fillRect(0, BAR, W, H - BAR);
        g.save(); g.translate(0, BAR);
        g.fillStyle = '#ffffff'; g.beginPath(); g.arc(72, 146, 58, 0, 7); g.fill();
        g.strokeStyle = 'rgb(200,205,210)'; g.lineWidth = 3; g.stroke();
        g.fillStyle = 'rgb(220,224,229)'; g.beginPath(); g.arc(72 + stick[0] * 46, 146 + stick[1] * 46, 9, 0, 7); g.fill();
        const text = (s, x, y, font = 'bold 16px Arial, sans-serif', color = 'rgb(25,25,28)') => { g.font = font; g.fillStyle = color; g.fillText(s, x, y); };
        const small = 'bold 12px Arial, sans-serif', dim = 'rgb(70,76,85)';
        text(`Status: ${enabled ? 'ENABLED' : 'DISABLED (Press A)'} - Deadzone: 15%`, 14, 16, 'bold 19px Arial, sans-serif');
        text(`Controller Profile: ${enabled ? 'Laptop browser over OmniBot Wi-Fi' : 'No local controller - Wi-Fi ready'}`, 14, 42, small, 'rgb(90,96,105)');
        // The chassis from above, front up (the robot drives forward along -z, its right is +x), as Kiwi V1's
        // screen draws its pods: each fixed-axis wheel across its axle, its arrow the way its rim is rolling.
        const wheel = stations.map(m => rate ? rate.spin[stations.indexOf(m)] : 0);
        const cx = 196, cy = 150, scale = 200, at = m => [cx + (m.origin.x - pivot.x) * scale, cy + (m.origin.z - pivot.z) * scale];
        g.fillStyle = '#ffffff'; g.strokeStyle = 'rgb(200,205,210)'; g.lineWidth = 3; g.lineJoin = 'round';
        g.beginPath(); stations.forEach((m, i) => { const [x, y] = at(m); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); g.fill(); g.stroke();
        text('FRONT', cx - 20, cy - 80, small, dim);
        stations.forEach((m, i) => {
            const [x, y] = at(m), power = clamp(wheel[i] / peak.spin, -1, 1), dx = m.roll.x * Math.sign(power || 1), dy = m.roll.z * Math.sign(power || 1);
            g.save(); g.translate(x, y); g.rotate(Math.atan2(m.roll.z, m.roll.x));
            g.fillStyle = 'rgb(106,79,184)'; g.beginPath(); g.roundRect(-14, -5, 28, 10, 3); g.fill();
            g.restore();
            const length = 12 + 22 * Math.abs(power), live = Math.abs(power) > .02;
            g.strokeStyle = g.fillStyle = live ? 'rgb(47,127,216)' : 'rgb(150,156,165)'; g.lineWidth = 3;
            g.beginPath(); g.moveTo(x, y); g.lineTo(x + dx * length, y + dy * length); g.stroke();
            g.beginPath(); g.moveTo(x + dx * (length + 8), y + dy * (length + 8));
            g.lineTo(x + dx * length - dy * 6, y + dy * length + dx * 6); g.lineTo(x + dx * length + dy * 6, y + dy * length - dx * 6); g.fill();
            text(String(order.indexOf(i)), x + (x < cx ? -16 : x > cx ? 10 : 12), y + 8, small, dim);
        });
        // What the omni kinematics give: the body's twist, heading and position from where it started, and each wheel's rate.
        const v = rate || {forward: 0, right: 0, yaw: 0};
        let ky = 224;
        text('Omni kinematics', 14, ky, 'bold 15px Arial, sans-serif'); ky += 24;
        text(`vx ${fixed(v.forward, 5, 2, true)} m/s   vy ${fixed(-v.right, 5, 2, true)} m/s`, 14, ky, 'bold 13px Arial, sans-serif'); ky += 20;
        text(`ω ${fixed(v.yaw, 5, 2, true)} rad/s   Heading ${fixed(simulation.motion.angle * 180 / Math.PI, 6, 1, true)}°`, 14, ky, 'bold 13px Arial, sans-serif'); ky += 20;
        text(`Odometry x ${fixed(-simulation.motion.dz, 5, 2, true)} m   y ${fixed(-simulation.motion.dx, 5, 2, true)} m`, 14, ky, 'bold 13px Arial, sans-serif'); ky += 28;
        order.forEach((station, i) => {
            const m = stations[station];
            text(`${MOTOR_NAMES[i].replace(/ \(.*/, '')} ${['Front', 'L-Rear', 'R-Rear'][i].padEnd(6)} ${fixed(wheel[station], 6, 1, true)} rad/s ${fixed(wheel[station] * m.radius, 5, 2, true)} m/s`, 14, ky, small, dim);
            ky += 19;
        });
        text(`Wheels Ø${Math.round(stations[0].radius * 2000)} mm, axles 120° apart`, 14, ky + 6, small, dim);
        card(g, 280, 12, 504, 416);
        let y = 20;
        text('Omni Drivetrain Telemetry', 292, y, 'bold 19px Arial, sans-serif');
        y += 28;
        order.forEach((station, i) => {
            const power = rate ? clamp(rate.spin[station] / peak.spin, -1, 1) : 0;
            const target = enabled ? shapeMotorPower(Math.abs(power) < .02 ? 0 : power * OMNI_POLARITY[i]) : 0;
            // The firmware slews 4.0 a second toward its target, after a full-power kick from rest.
            current[i] = current[i] === 0 && target ? Math.sign(target) : current[i] + clamp(target - current[i], -.4, .4);
            if (Math.abs(current[i]) < .005) current[i] = 0;
            const state = current[i] > 0 ? 'FWD' : current[i] < 0 ? 'REV' : 'OFF';
            text(enabled ? `${MOTOR_NAMES[i]}: ${state.padEnd(5)} Target ${fixed(Math.abs(target) * 100, 5, 1)}% Current ${fixed(Math.abs(current[i]) * 100, 5, 1)}%`
                : `${MOTOR_NAMES[i]}: STOPPED (System disabled)`, 292, y);
            y += 28;
        });
        text(`Servo 0: ${fixed(0, 6, 1, true)} deg  LT ${fixed(0, 3, 0)}%  RT ${fixed(0, 3, 0)}%  X = center`, 292, y + 4, small, dim);
        y += 28;
        text('Server: http://10.42.0.1 · port 8080', 292, y, small, dim);
        y += 22;
        text('webcam 1080P webcam 1080P 202601081445001 · LIVE', 292, y, small, dim);
        webcam(292, y + 20, 480, 12 + 416 - y - 20 - 12);
        g.restore();
        taskbar(g, '3-Motor Omni Wheel Drivetrain - Generic Controller');
    }

    return {canvas, update(seconds, enabled) {
        const time = performance.now();
        if (enabled && time - drawnAt < 100) return false;
        drawnAt = time;
        const rate = enabled ? read(seconds) : (read(-1), null);
        if (rate) {
            const dt = .1;
            travel += rate.forward * dt; side = clamp(rate.right / peak.speed, -1, 1) * .15; heading -= rate.yaw * dt;
        }
        if (!enabled) current.fill(0);
        draw(enabled, rate);
        return true;
    }};
}

export function kiwiDashboard(simulation) {
    const {canvas, g} = screen();
    const read = reader(simulation, 1), {peak, stations, pivot} = simulation;
    const names = ['Module 0 (Front)', 'Module 1 (L-Rear)', 'Module 2 (R-Rear)'];
    let drawnAt = 0, battery = 12.62;
    const heading = () => simulation.motion.angle * 180 / Math.PI;

    function draw(enabled, rate, seconds) {
        g.textBaseline = 'top';
        g.fillStyle = 'rgb(245,246,248)'; g.fillRect(0, BAR, W, H - BAR);
        g.save(); g.translate(0, BAR);
        const text = (s, x, y, font = 'bold 16px Arial, sans-serif', color = 'rgb(25,25,28)') => { g.font = font; g.fillStyle = color; g.fillText(s, x, y); };
        const small = 'bold 12px Arial, sans-serif', dim = 'rgb(70,76,85)';
        const drive = stations.map((m, i) => rate && enabled ? clamp(rate.spin[i] / peak.spin, -1, 1) : 0);
        const load = drive.reduce((s, v) => s + Math.abs(v), 0) / 3;
        battery = enabled ? Math.max(11.4, battery - .0004) : battery;
        const volts = battery - .45 * load, hz = 50 + (enabled ? Math.sin(seconds * 7.3) * .3 : 0);
        text(`Status: ${enabled ? 'ENABLED' : 'DISABLED'}`, 14, 16, 'bold 19px Arial, sans-serif');
        text(`Loop ${hz.toFixed(1)} Hz · Battery ${volts.toFixed(2)} V`, 14, 42, small, 'rgb(90,96,105)');
        // The chassis seen from above, front up: each pod where it is, its arrow the way its wheel rolls.
        const cx = 180, cy = 270, scale = 640;
        const at = m => [cx - (m.origin.x - pivot.x) * scale, cy - (m.origin.z - pivot.z) * scale];
        g.fillStyle = '#ffffff'; g.strokeStyle = 'rgb(200,205,210)'; g.lineWidth = 3; g.lineJoin = 'round';
        g.beginPath();
        stations.forEach((m, i) => { const [x, y] = at(m); const ox = (x - cx) * 1.28 + cx, oy = (y - cy) * 1.28 + cy; i ? g.lineTo(ox, oy) : g.moveTo(ox, oy); });
        g.closePath(); g.fill(); g.stroke();
        text('FRONT', cx - 22, 100, small, dim);
        stations.forEach((m, i) => {
            const [x, y] = at(m), roll = m.roll.clone().applyAxisAngle(UP, m.angle).multiplyScalar(drive[i] < 0 ? -1 : 1);
            const dx = -roll.x, dy = -roll.z, length = 16 + 26 * Math.abs(drive[i]);
            g.fillStyle = 'rgb(236,239,243)'; g.strokeStyle = 'rgb(200,205,210)'; g.lineWidth = 2;
            g.beginPath(); g.arc(x, y, 34, 0, 7); g.fill(); g.stroke();
            g.strokeStyle = g.fillStyle = Math.abs(drive[i]) > .02 ? 'rgb(47,127,216)' : 'rgb(120,126,135)'; g.lineWidth = 4;
            g.beginPath(); g.moveTo(x - dx * 16, y - dy * 16); g.lineTo(x + dx * length, y + dy * length); g.stroke();
            g.beginPath(); g.moveTo(x + dx * (length + 9), y + dy * (length + 9));
            g.lineTo(x + dx * length - dy * 7, y + dy * length + dx * 7); g.lineTo(x + dx * length + dy * 7, y + dy * length - dx * 7); g.fill();
            text(String(i), x + 24, y + 22, small, dim);
        });
        card(g, 380, 12, 404, 416);
        let y = 22;
        text('Swerve Drivetrain Telemetry', 394, y, 'bold 19px Arial, sans-serif');
        y += 32;
        stations.forEach((m, i) => {
            const degrees = ((m.angle * 180 / Math.PI) % 360 + 540) % 360 - 180;
            const counts = Math.round(((m.angle / (2 * Math.PI)) % 1 + 1) % 1 * 4096) % 4096;
            const state = !enabled ? 'STOPPED' : drive[i] > .02 ? 'FWD' : drive[i] < -.02 ? 'REV' : 'OFF';
            text(`${names[i]}: ${state} ${fixed(Math.abs(drive[i]) * 100, 3, 0)}%`, 394, y);
            text(`Steer ${fixed(degrees, 6, 1, true)} deg   Encoder ${String(counts).padStart(4)} / 4096`, 394, y + 22, small, dim);
            y += 50;
        });
        y += 4;
        g.fillStyle = 'rgb(225,229,234)'; g.fillRect(394, y, 376, 2);
        y += 12;
        const v = rate && enabled ? rate : {forward: 0, right: 0, yaw: 0};
        text(`vx ${fixed(v.forward, 5, 2, true)} m/s   vy ${fixed(-v.right, 5, 2, true)} m/s   ω ${fixed(v.yaw, 5, 2, true)} rad/s`, 394, y);
        y += 28;
        text(`Heading ${fixed(heading(), 6, 1, true)} deg`, 394, y);
        y += 28;
        text(`Battery ${volts.toFixed(2)} V   Loop ${hz.toFixed(1)} Hz`, 394, y);
        y += 30;
        text('Steering encoders: 12-bit absolute, 4096 counts/rev', 394, y, small, dim);
        y += 20;
        text('Raspberry Pi 4 · Python', 394, y, small, dim);
        g.restore();
        taskbar(g, 'Kiwi Swerve Drive - Driver Station');
    }

    return {canvas, update(seconds, enabled) {
        const time = performance.now();
        if (enabled && time - drawnAt < 100) return false;
        drawnAt = time;
        draw(enabled, enabled ? read(seconds) : (read(-1), null), seconds);
        return true;
    }};
}

// OmniBot's and Kiwi V1's 5" Pi touchscreens (the `Touchscreen` batch bought-parts.js adds) show their
// driver dashboards, drawn from the drive simulation, in the viewer and on the floor under the desk alike.
// The canvas covers the panel's top face (BoxGeometry's own UVs: left at -x, top at -z) with the 800 x 480
// picture centred in a black bezel the size of the display's lit area. Returns the dashboard (its
// `update(seconds, enabled)` redraws it), or null for a robot without one.
export function fitDashboard(model, batches, simulation, anisotropy = 8) {
    const panel = ['omnibot', 'kiwi-v1'].includes(model) && [...batches.values()].find(b => b.pieces[0].part.name === 'Touchscreen');
    if (!panel) return null;
    const dashboard = (model === 'omnibot' ? omnibotDashboard : kiwiDashboard)(simulation);
    const {width, depth} = panel.geometry.parameters, lit = Math.min(width - .01, (depth - .01) * 5 / 3), scale = W / lit;
    const face = Object.assign(document.createElement('canvas'), {width: Math.round(width * scale), height: Math.round(depth * scale)});
    const g = face.getContext('2d'), texture = new T.CanvasTexture(face);
    texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = anisotropy;
    panel.material = new T.MeshBasicMaterial({map: texture, toneMapped: false});
    if (panel.solid) panel.solid.material = panel.material;
    const update = dashboard.update;
    dashboard.update = (seconds, enabled) => {
        if (!update(seconds, enabled)) return;
        g.fillStyle = '#050607'; g.fillRect(0, 0, face.width, face.height);
        g.drawImage(dashboard.canvas, (face.width - W) / 2, (face.height - H) / 2);
        texture.needsUpdate = true;
    };
    dashboard.update(0, false);
    return dashboard;
}

// Self-check of the port against omni_kinematics.py.
console.assert(shapeMotorPower(0) === 0 && Math.abs(shapeMotorPower(.325) - .875) < 1e-9 && shapeMotorPower(-.7) === -1, 'pi-dashboards: shape_motor_power port');
