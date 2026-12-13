// A301 laptop, 1280 px wide. The simulated driver station docks below the
// motor dashboard, following https://wpilib.org/blog/the-2027-first-driver-station
// The graph samples the garage simulation. No network or robot connection.
const font = '"Helvetica Neue", Helvetica, Arial, sans-serif';
const mono = 'Menlo, Consolas, monospace';
const icons = [
    'M2 5l3 3 5-6m3 3h10M2 16l3 3 5-6m3 3h10',
    'M4 5H20Q23 5 24 19Q24 22 19 18L16 15H8L5 18Q0 22 1 17Q2 5 4 5M5 10h6m-3-3v6m8-3h1m2 2h1',
    'M2 5h20M2 12h20M2 19h20M8 2v6m9 1v6M6 16v6',
    'M4 1h15v22H4zM8 7h7M8 12h7M8 17h4',
    'M2 2v20h21M5 15l5-7 5 5 8-9',
    'M1 4h2m4 0h16M1 12h2m4 0h16M1 20h2m4 0h16',
    'M1 3h22v15H1zM8 22h8m-4-4v4',
    'M12 2L1 22h22zM12 9v6m0 3v1'
].map(path => new Path2D(path));

export function firstStation(g, {text, panel, motorBars, fieldMap, positionError}) {
    const samples = [];
    const label = (str, x, y, size = 16, color = '#eee', align = 'left') =>
        text(str, x, y, size + 'px ' + font, color, align);
    const tile = (x, y, w, h, fill = '#2a2a2a', r = 8) => panel(x, y, w, h, fill, fill, r);
    function dock(mode, pad, volts, amps, time) {
        const w = g.canvas.width;
        g.fillStyle = '#191919'; g.fillRect(0, 0, w, 230);
        g.fillStyle = '#393e41'; g.fillRect(0, 0, w, 29);
        for (const [i, color] of ['#fd5f57', '#ffbd2e', '#666'].entries()) {
            g.beginPath(); g.arc(15 + i * 20, 14, 6, 0, 7); g.fillStyle = color; g.fill();
        }
        text('FIRST Driver Station', w / 2, 20, 'bold 16px ' + font, '#c9ccce', 'center');
        for (const [i, icon] of icons.entries()) {
            g.save();
            g.translate(i < 4 ? 0 : w - 42, 30 + i % 4 * 50);
            g.fillStyle = i % 4 ? '#535353' : '#b30000'; g.fillRect(0, 0, 42, 49);
            g.translate(9, 13); g.strokeStyle = '#fafafa'; g.lineWidth = 2.4;
            g.lineCap = g.lineJoin = 'round'; g.stroke(icon); g.restore();
        }
        const modes = [['Autonomous', 'None', '#6fff61'], ['Teleoperated', mode, '#3ffaff'], ['Utility', 'None', '#ffec40']];
        modes.forEach(([name, value, tint], i) => {
            const y = 51 + i * 63;
            label(name + ' OpMode', 51, y);
            panel(51, y + 7, 244, 32, '#0d0d0d', '#828282', 3);
            label(value, 61, y + 29, 16, tint);
            g.beginPath(); g.moveTo(269, y + 20); g.lineTo(276, y + 26); g.lineTo(283, y + 20);
            g.strokeStyle = '#ccc'; g.lineWidth = 1.5; g.stroke();
        });
        tile(308, 37, 208, 97);
        ['Systemcore', 'Motioncore', pad ? 'Gamepad' : 'Keys / touch'].forEach((name, i) => {
            const y = 59 + 31 * i;
            label(name, 320, y);
            tile(435, y - 12, 69, 10, '#118e18', 5);
        });
        tile(308, 144, 208, 76);
        label('Teleoperated', 412, 173, 18, '#eee', 'center');
        text((time / 1000).toFixed(1) + ' s', 412, 204, 'bold 20px ' + mono, '#fff', 'center');
        tile(527, 37, 147, 97);
        text(volts.toFixed(2) + ' V', 600, 67, 'bold 22px ' + mono, '#83ec82', 'center');
        tile(539, 78, 123, 6, '#0b0b0b', 3);
        tile(539, 78, 123 * Math.min(1, Math.max(.05, (volts - 15) / 5.1)), 6, '#31ce3b', 3);
        label(amps.toFixed(1) + ' A', 600, 115, 18, '#eee', 'center');
        ['Tele', 'Auto', 'Util', 'Match'].forEach((name, i) => {
            const x = 685 + (i % 2) * 75, y = 37 + (i >> 1) * 50;
            tile(x, y, 72, 46, i ? '#505050' : '#aa0909', 5);
            label(name, x + 36, y + 29, 16, '#fff', 'center');
        });
        tile(527, 144, 142, 76, '#087922');
        tile(678, 144, 154, 76, '#505050');
        label('Enabled', 598, 189, 20, '#fff', 'center');
        label('Disable', 755, 189, 20, '#eee', 'center');

        // A rolling 12 seconds of pack voltage and current, timestamped so
        // changes of direction and different refresh rates do not stretch time.
        if (!samples.length || time - samples.at(-1).time >= 90) samples.push({time, volts, amps});
        while (samples.length && samples[0].time < time - 12000) samples.shift();
        tile(844, 37, 385, 183);
        label('Battery', 888, 57, 15, '#ffff20'); label('Current', 970, 57, 15, '#eb9836');
        label('12 s', 1206, 57, 14, '#bbb', 'right');
        for (let i = 0; i <= 4; i++) {
            const y = 71 + i * 33;
            g.fillStyle = '#484848'; g.fillRect(884, y, 319, 1);
            label(String(21 - i), 877, y + 5, 13, '#ccc', 'right');
            label(String(20 - 5 * i), 1210, y + 5, 13, '#ccc');
        }
        for (const key of ['amps', 'volts']) {
            g.beginPath();
            for (const s of samples) {
                const level = key === 'volts' ? (s.volts - 17) / 4 : s.amps / 20;
                g.lineTo(1203 - (time - s.time) * 319 / 12000, 203 - Math.max(0, Math.min(1, level)) * 132);
            }
            g.lineWidth = 2; g.strokeStyle = key === 'volts' ? '#ffff20' : '#eb9836'; g.stroke();
        }
    }

    return {
        reset() { samples.length = 0; },
        draw({mode, pad, volts, amps, elapsed, pose, count, speed}) {
            const w = g.canvas.width, h = g.canvas.height - 230;
            g.fillStyle = '#111214'; g.fillRect(0, 0, w, h);
            text('A301   /   ' + mode, 24, 39, 'bold 26px ' + font, '#eee');
            label('Systemcore   •   Motioncore', w - 26, 38, 19, '#b9bdc5', 'right');
            panel(16, 58, 600, h - 72);
            label('MOTOR OUTPUTS', 36, 93, 19, '#eee');
            label(count + ' motors', 596, 93, 18, '#ababab', 'right');
            motorBars(290, 172, 48, true);
            const y = 172 + count * 48;
            if (count === 4) {
                g.fillStyle = '#393a3c'; g.fillRect(36, y, 560, 1);
                label('DRIVE SPEED', 36, y + 44, 17, '#b9bdc5');
                text(speed.toFixed(2) + ' m/s', 596, y + 50, 'bold 30px ' + mono, '#fff', 'right');
                label('BATTERY', 36, y + 111, 17, '#b9bdc5');
                text(volts.toFixed(2) + ' V', 596, y + 117, 'bold 30px ' + mono, '#8fe0b0', 'right');
            }
            const heading = (Math.round(pose.h * 1800 / Math.PI) % 3600 + 3600) % 3600 / 10;
            text('X ' + (pose.x * 39.37).toFixed(1) + ' in    Y ' + (-pose.z * 39.37).toFixed(1) + ' in    θ ' + heading.toFixed(1) + '°',
                316, h - 36, 'bold 20px ' + mono, '#eee', 'center');
            panel(632, 58, w - 648, h - 72);
            label('ODOMETRY', 654, 93, 19, '#eee');
            label('Drive encoders', w - 36, 93, 17, '#b9bdc5', 'right');
            const side = h - 182;
            fieldMap(948 - side / 2, 112, side, '#6fd69a', '#c9ccd2', '#202227', '#404248');
            positionError(948, h - 31, true);
            g.save(); g.translate(0, h); dock(mode, pad, volts, amps, elapsed); g.restore();
        }
    };
}
