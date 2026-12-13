// TrainUI Mini's 2.13" e-paper, 250 × 122, drawn as its firmware draws it (TrainUIMiniMain.cpp
// renderDashboard, EpaperDisplay.cpp's 5 × 7 font), from the live data TrainUI XL already fetches.
export const MINI_SCREEN = {width: 250, height: 122};
const PAPER = '#d9d8cf', INK = '#1d1d1f';
const SPACE = [0, 0, 0, 0, 0], UNKNOWN = [0x02, 0x01, 0x51, 0x09, 0x06];
const GLYPHS = [
    [0x3E, 0x51, 0x49, 0x45, 0x3E], [0x00, 0x42, 0x7F, 0x40, 0x00], [0x42, 0x61, 0x51, 0x49, 0x46], [0x21, 0x41, 0x45, 0x4B, 0x31],
    [0x18, 0x14, 0x12, 0x7F, 0x10], [0x27, 0x45, 0x45, 0x45, 0x39], [0x3C, 0x4A, 0x49, 0x49, 0x30], [0x01, 0x71, 0x09, 0x05, 0x03],
    [0x36, 0x49, 0x49, 0x49, 0x36], [0x06, 0x49, 0x49, 0x29, 0x1E], [0x7E, 0x11, 0x11, 0x11, 0x7E], [0x7F, 0x49, 0x49, 0x49, 0x36],
    [0x3E, 0x41, 0x41, 0x41, 0x22], [0x7F, 0x41, 0x41, 0x22, 0x1C], [0x7F, 0x49, 0x49, 0x49, 0x41], [0x7F, 0x09, 0x09, 0x09, 0x01],
    [0x3E, 0x41, 0x49, 0x49, 0x7A], [0x7F, 0x08, 0x08, 0x08, 0x7F], [0x00, 0x41, 0x7F, 0x41, 0x00], [0x20, 0x40, 0x41, 0x3F, 0x01],
    [0x7F, 0x08, 0x14, 0x22, 0x41], [0x7F, 0x40, 0x40, 0x40, 0x40], [0x7F, 0x02, 0x0C, 0x02, 0x7F], [0x7F, 0x04, 0x08, 0x10, 0x7F],
    [0x3E, 0x41, 0x41, 0x41, 0x3E], [0x7F, 0x09, 0x09, 0x09, 0x06], [0x3E, 0x41, 0x51, 0x21, 0x5E], [0x7F, 0x09, 0x19, 0x29, 0x46],
    [0x46, 0x49, 0x49, 0x49, 0x31], [0x01, 0x01, 0x7F, 0x01, 0x01], [0x3F, 0x40, 0x40, 0x40, 0x3F], [0x1F, 0x20, 0x40, 0x20, 0x1F],
    [0x3F, 0x40, 0x38, 0x40, 0x3F], [0x63, 0x14, 0x08, 0x14, 0x63], [0x07, 0x08, 0x70, 0x08, 0x07], [0x61, 0x51, 0x49, 0x45, 0x43]];
const MARKS = {' ': SPACE, '-': [8, 8, 8, 8, 8], '.': [0, 0x60, 0x60, 0, 0], ':': [0, 0x36, 0x36, 0, 0], '/': [0x20, 0x10, 0x08, 0x04, 0x02],
    '!': [0, 0, 0x5F, 0, 0], '+': [8, 8, 0x3E, 8, 8], '%': [0x63, 0x13, 0x08, 0x64, 0x63]};
const glyph = ch => /[0-9]/.test(ch) ? GLYPHS[+ch] : /[A-Z]/.test(ch) ? GLYPHS[10 + ch.charCodeAt(0) - 65] : MARKS[ch] || UNKNOWN;
const width = (s, k = 1) => s.length * 6 * k;
// cleanDisplay: upper case, printable, single spaces, cut to length.
const clean = (s, most) => String(s).toUpperCase().replace(/[^ -~]/g, ' ').replace(/ +/g, ' ').slice(0, most);
const minutes = m => m === undefined || m < 0 ? '--' : m === 0 ? 'DUE' : String(m);
const clock = () => new Date().toLocaleTimeString('en-US', {hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York'}).toUpperCase();

export function createMiniScreen(canvas, state) {
    canvas.width = 250; canvas.height = 122;
    const g = canvas.getContext('2d');
    const rect = (x, y, w, h, black = true) => { g.fillStyle = black ? INK : PAPER; g.fillRect(x, y, w, h); };
    const text = (x, y, s, k = 1, black = true) => {
        for (const ch of s) { glyph(ch).forEach((col, c) => { for (let r = 0; r < 7; r++) if (col & 1 << r) rect(x + c * k, y + r * k, k, k, black); }); x += 6 * k; }
    };
    const frame = (x, y, w, h) => { rect(x, y, w, 1); rect(x, y + h - 1, w, 1); rect(x, y, 1, h); rect(x + w - 1, y, 1, h); };
    function card(x, label, values = []) {
        frame(x, 27, 119, 55);
        text(x + 5, 31, clean(label, 17)); rect(x + 4, 41, 111, 1);
        const first = minutes(values[0]), k = first === 'DUE' ? 2 : 3;
        text(x + 6, 47, first, k);
        if (first !== 'DUE') text(x + 6 + width(first, k) + 3, 58, 'MIN');
        text(x + 72, 47, 'NEXT'); text(x + 72, 61, `${minutes(values[1])} / ${minutes(values[2])}`);
    }
    function draw() {
        rect(0, 0, 250, 122, false);
        // The route badge: a black disc, its letter white.
        g.fillStyle = INK; g.beginPath(); g.arc(14.5, 12.5, 10.5, 0, Math.PI * 2); g.fill();
        const badge = state.lead?.B06N || 'F';
        text(14 - width(badge, 2) / 2 + 1, 12 - 7, badge, 2, false);
        const live = state.arrivalError ? 'OFFLINE' : 'ONLINE', now = clock();
        text(30, 3, clean('Roosevelt Island', 27)); text(246 - width(live), 3, live);
        text(30, 14, clean(`Manhattan / ${badge} train`, 24)); text(246 - width(now), 14, now);
        rect(4, 24, 243, 1);
        card(4, 'Queens', state.north || []); card(127, 'Downtown', state.south || []);
        frame(4, 86, 242, 35);
        text(9, 90, state.messages?.length ? 'SERVICE ALERT' : 'GOOD SERVICE');
        const temp = state.weather ? `TEMP ${parseInt(state.weather[0])}F` : 'TEMP --';
        text(241 - width(temp), 90, temp);
        text(9, 101, clean(state.messages?.[0] || `${badge} train is operating normally`, 38));
        text(9, 112, clean(`Updated ${now} / ${live}`, 30)); text(241 - width('ALOE'), 112, 'ALOE');
    }
    // E-paper redraws only when what it shows changes, and in full as the panel does: the old picture
    // inverted, black, white, black, white, the new one inverted, then the new one with a faint
    // ghost of the old left in it. 160 ms a step, as the full-refresh waveform's frames show.
    const STEP_MS = 160, old = Object.assign(document.createElement('canvas'), {width: 250, height: 122}), o = old.getContext('2d');
    const invert = () => { g.globalCompositeOperation = 'difference'; g.fillStyle = '#fff'; g.fillRect(0, 0, 250, 122); g.globalCompositeOperation = 'source-over'; };
    const steps = [() => { g.drawImage(old, 0, 0); invert(); }, () => rect(0, 0, 250, 122), () => rect(0, 0, 250, 122, false),
        () => rect(0, 0, 250, 122), () => rect(0, 0, 250, 122, false), () => { draw(); invert(); },
        () => { draw(); g.globalAlpha = .07; g.drawImage(old, 0, 0); g.globalAlpha = 1; }];
    let shown = '', flash = -1, step = -1;
    return {
        refresh() { if (flash < 0) shown = null; },
        update(time) {
            const key = JSON.stringify([state.north, state.south, state.messages?.[0], state.weather?.[0], state.arrivalError, clock()]);
            if (key !== shown) { shown = key; o.drawImage(canvas, 0, 0); flash = time; step = -1; }
            if (flash < 0) return false;
            const at = Math.min(steps.length - 1, Math.floor((time - flash) / STEP_MS));
            if (at === step) return false;
            step = at; steps[at]();
            if (at === steps.length - 1) flash = -1;
            return true;
        },
    };
}
