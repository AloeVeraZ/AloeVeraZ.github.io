// The site in 3D's loading screen (`setupSite3d` in portfolio.js), after Build Crew
// (github.com/MartinGeltl21/build-crew, MIT): while the room builds behind it, a crew of cursors builds
// a low-resolution picture of it. They click its words in first, then drag out frames across the screen,
// each frame filling with its piece of the picture, coarse first and finer on each pass down to the picture
// itself, then that again on new frames, over and over, never standing about, until the room is ready. Once it is
// ready (`finish`) a larger cursor flies to the middle and clicks: a ripple, and the room opens out from the
// click in a circle cut through the crew's canvas, to the screen's edges.
// The crew draws in a worker of its own (this same file, below) on a canvas handed to it: building the room
// holds the page's own thread for seconds at a time (9 frames in 6 s, one gap of 5.9 s), and cursors drawn
// there stood still. Where a canvas can't be handed over, the page draws them itself.

const COLOURS = ['#a78bfa', '#f472b6', '#60a5fa', '#34d399', '#fbbf24', '#f87171', '#c084fc', '#818cf8'];
// Block sizes of the picture's passes, in CSS pixels: each pass redraws every frame finer, down to the
// picture itself (0), drawn smooth at its full size.
const PASSES = [26, 12, 6, 3, 0];
const WHOLE = {x: 0, y: 0, w: 1, h: 1};
// Build Crew's arrow (M4 2.5v17.2l4.6-4.3 3.3 6.9 3.2-1.5-3.2-6.8h6.4z) as points: some workers have no Path2D.
const ARROW = [[4, 2.5], [4, 19.7], [8.6, 15.4], [11.9, 22.3], [15.1, 20.8], [11.9, 14], [18.3, 14]];
const FAMILY = '"Mona Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const ease = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
// The pictures one after another, each handed on as it comes: a small one first for the coarse passes,
// a sharp one after it for the fine.
const loadAll = (urls, use) => urls.reduce((ready, url) => ready.then(() => fetch(url)).then(response => response.blob()).then(blob => createImageBitmap(blob)).then(use), Promise.resolve()).catch(() => {});
const surface = (w, h) => typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), {width: w, height: h});

// A screen cut into frames like a page's parts: split across the longer side, again and again, unevenly.
function layout(count, aspect, random) {
    const out = [], split = (x, y, w, h, n) => {
        if (n <= 1) { out.push({x, y, w, h}); return; }
        const k = .35 + random() * .3, a = Math.max(1, Math.round(n * k));
        if (w * aspect > h) { split(x, y, w * k, h, a); split(x + w * k, y, w * (1 - k), h, n - a); }
        else { split(x, y, w, h * k, a); split(x, y + h * k, w, h * (1 - k), n - a); }
    };
    split(0, 0, 1, 1, count);
    return out.sort((p, q) => p.y - q.y || p.x - q.x);
}

// The crew itself, on any canvas: the page's own or one handed to the worker. `post` tells the page when the
// room is to show under the canvas ({reveal}) and when it is all over ({done}).
function engine(canvas, {W, H, dpr, words, family, still, raf, post}) {
    const ctx = canvas.getContext('2d'), art = surface(1, 1), artCtx = art.getContext('2d');
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    let picture = null, smalls = [], letters = [], font = '', textY = 0, textSize = 16, stopped = false;
    const count = Math.round(Math.min(46, Math.max(14, W * H / 26000)));
    let rects = layout(count, W / H, random);
    const filled = new Map();

    // The picture brought down to a pass's blocks, covering the screen as the room's own view does.
    function shrink() {
        if (!picture) return;
        smalls = PASSES.map(block => {
            if (!block) return picture;
            const small = surface(Math.max(1, Math.ceil(W / block)), Math.max(1, Math.ceil(H / block)));
            const s = Math.max(small.width / picture.width, small.height / picture.height);
            small.getContext('2d').drawImage(picture, (small.width - picture.width * s) / 2, (small.height - picture.height * s) / 2, picture.width * s, picture.height * s);
            return small;
        });
    }
    // A frame filled at its pass's blocks, or at the last from the picture itself, covering the screen.
    function fill(rect, pass) {
        const block = PASSES[pass], source = smalls[pass];
        if (!source) return;
        const x = rect.x * W, y = rect.y * H, w = rect.w * W, h = rect.h * H;
        artCtx.imageSmoothingEnabled = !block;
        if (block) { artCtx.drawImage(source, x / block, y / block, w / block, h / block, x, y, w, h); return; }
        const k = Math.max(W / source.width, H / source.height), left = (W - source.width * k) / 2, top = (H - source.height * k) / 2;
        artCtx.imageSmoothingQuality = 'high';
        artCtx.drawImage(source, (x - left) / k, (y - top) / k, w / k, h / k, x, y, w, h);
    }
    function repaint() {
        artCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        artCtx.clearRect(0, 0, W, H);
        for (const [rect, pass] of filled) fill(rect, pass);
    }
    function size(w, h, d) {
        W = w; H = h; dpr = d;
        canvas.width = art.width = Math.round(W * dpr); canvas.height = art.height = Math.round(H * dpr);
        textSize = Math.round(Math.min(26, Math.max(17, W * .02)));
        font = `600 ${textSize}px ${family}`;
        ctx.font = font;
        textY = H - Math.max(72, H * .14);
        let x = (W - ctx.measureText(words + '...').width) / 2;
        const old = letters;
        letters = [...words].map((ch, i) => { const at = {ch, x, shown: old[i]?.shown ?? 0}; x += ctx.measureText(ch).width; return at; });
        letters.end = x;
        shrink(); repaint();
        if (still) drawStill();
    }

    function cursor(x, y, colour, scale) {
        ctx.save(); ctx.translate(x - 4 * scale, y - 2.5 * scale); ctx.scale(scale, scale);
        ctx.beginPath(); ARROW.forEach(([px, py], i) => i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)); ctx.closePath();
        ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 3; ctx.shadowOffsetY = 1;
        ctx.fillStyle = colour; ctx.fill();
        ctx.shadowColor = 'transparent'; ctx.lineWidth = 1.6; ctx.lineJoin = 'round'; ctx.strokeStyle = '#fff'; ctx.stroke();
        ctx.restore();
    }
    // The words the crew clicks in first, then their three dots, rising one after another.
    function wordsAt(now, moving = true) {
        if (!letters.some(l => l.shown)) return;
        ctx.font = font; ctx.textBaseline = 'alphabetic';
        const pad = textSize * .7, left = letters[0].x - pad, right = letters.end + ctx.measureText('...').width + pad;
        ctx.fillStyle = 'rgba(8,8,12,.72)';
        ctx.beginPath();
        // The site's 8px corner, as every box on the page has (DESIGN.md).
        if (ctx.roundRect) ctx.roundRect(left, textY - textSize * 1.25, right - left, textSize * 1.85, 8); else ctx.rect(left, textY - textSize * 1.25, right - left, textSize * 1.85);
        ctx.fill();
        for (const l of letters) {
            if (!l.shown) continue;
            const k = moving ? Math.min(1, (now - l.shown) / 180) : 1;
            ctx.globalAlpha = k; ctx.fillStyle = '#f7f4ed';
            ctx.fillText(l.ch, l.x, textY + (1 - k) * 6);
        }
        ctx.globalAlpha = 1;
        if (letters.every(l => l.shown)) {
            const dot = ctx.measureText('.').width;
            for (let i = 0; i < 3; i++) {
                const t = ((now / 1200 - i * .18) % 1 + 1) % 1, lift = moving ? Math.max(0, Math.sin(t * Math.PI * 2)) : 0;
                ctx.globalAlpha = moving ? .35 + .65 * lift : 1;
                ctx.fillText('.', letters.end + i * dot, textY - lift * textSize * .25);
            }
            ctx.globalAlpha = 1;
        }
    }
    // Reduced motion: the picture at its middle pass and the words, still, until the room is up.
    function drawStill() {
        for (const rect of rects) filled.set(rect, 1);
        for (const l of letters) l.shown = 1;
        repaint();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H); ctx.drawImage(art, 0, 0, W, H); wordsAt(0, false);
    }
    size(W, H, dpr);
    if (still) return {picture(image) { picture = image; size(W, H, dpr); }, resize: size, finish() { post({done: true}); }, stop() {}};

    // The crew: a cursor each, flying in curves from task to task.
    function edge() {
        const side = Math.floor(random() * 4), t = random();
        return side === 0 ? {x: t * W, y: -30} : side === 1 ? {x: W + 30, y: t * H} : side === 2 ? {x: t * W, y: H + 30} : {x: -30, y: t * H};
    }
    const crew = Array.from({length: Math.min(8, Math.max(5, Math.round(W / 220)))}, (_, i) => {
        const p = edge();
        return {colour: COLOURS[i % COLOURS.length], x: p.x, y: p.y, scale: 1, task: null, wait: i * 90};
    });
    const queue = letters.map((_, i) => ({kind: 'letter', i}));
    let pass = -1, pace = 1, leaving = false, hurry = false, done = 0, finishing = false, opened = false;
    function selection(context, x, y, w, h, colour) {
        context.fillStyle = colour + '18';
        context.fillRect(x, y, w, h);
        context.strokeStyle = colour;
        context.lineWidth = 1.5;
        context.strokeRect(x, y, w, h);
        context.fillStyle = '#fff';
        for (const cx of [x, x + w]) for (const cy of [y, y + h]) {
            context.fillRect(cx - 3.5, cy - 3.5, 7, 7);
            context.strokeRect(cx - 3.5, cy - 3.5, 7, 7);
        }
    }
    const frames = [], ripples = [];
    let boss = null, reveal = null;
    const busy = () => crew.some(a => a.task);

    function fly(agent, to, ms, then) {
        const from = {x: agent.x, y: agent.y}, d = Math.hypot(to.x - from.x, to.y - from.y), bend = (random() - .5) * Math.min(120, d * .3);
        agent.move = {from, to, mid: {x: (from.x + to.x) / 2 + bend * ((to.y - from.y) / (d || 1)), y: (from.y + to.y) / 2 - bend * ((to.x - from.x) / (d || 1))},
            t0: null, ms: ms ?? Math.min(720, 220 + d * .55), then};
    }
    function step(agent, now, dt) {
        if (agent.wait > 0) { agent.wait -= dt * pace; return; }
        if (agent.move) {
            const m = agent.move; m.t0 ??= now;
            const t = Math.min(1, (now - m.t0) * pace / m.ms), e = ease(t), u = 1 - e;
            agent.x = u * u * m.from.x + 2 * u * e * m.mid.x + e * e * m.to.x;
            agent.y = u * u * m.from.y + 2 * u * e * m.mid.y + e * e * m.to.y;
            if (agent.task?.dragging) agent.task.grow = e;
            if (t >= 1) { agent.move = null; m.then?.(); }
            return;
        }
        if (agent.press) {
            agent.press.t0 ??= now;
            const t = (now - agent.press.t0) * pace / 150;
            agent.scale = 1 - .18 * Math.sin(Math.min(1, t) * Math.PI);
            if (t >= 1) { const then = agent.press.then; agent.press = null; agent.scale = 1; then(); }
            return;
        }
        if (agent.gone) return;
        const task = leaving ? null : queue.shift() ?? nextPass();
        // Nothing left to do with the room ready (`finish`): off the screen.
        if (!task) { agent.gone = true; fly(agent, edge(), 650); return; }
        agent.task = task;
        if (task.kind === 'letter') {
            const l = letters[task.i];
            // Looked up again as it lands: the words are measured afresh on a resize or once the font is in.
            fly(agent, {x: l.x + 2, y: textY - textSize * .35}, null, () => {
                agent.press = {then: () => { letters[task.i].shown = performance.now(); ripples.push({x: agent.x, y: agent.y, t0: performance.now(), r: 14, colour: agent.colour}); agent.task = null; }};
            });
            return;
        }
        const r = task.rect, x = r.x * W + 3, y = r.y * H + 3, w = r.w * W - 6, h = r.h * H - 6;
        fly(agent, {x, y}, null, () => {
            agent.press = {then: () => {
                task.dragging = true; task.grow = 0; frames.push({task, colour: agent.colour, x, y, w, h});
                fly(agent, {x: x + w, y: y + h}, Math.min(560, 260 + Math.hypot(w, h) * .45), () => {
                    task.dragging = false; filled.set(r, task.pass); fill(r, task.pass); task.done = performance.now(); agent.task = null; done++;
                });
            }};
        });
    }
    // The next pass's frames, queued as the last of this one's is taken so no one stands about: finer each pass
    // down to the picture itself, then that over and over on new frames. With the room ready only the first
    // pass is still wanted, the screen covered.
    function nextPass() {
        if (hurry && pass >= 0) return null;
        if (pass < PASSES.length - 1) pass++;
        else { rects = layout(count, W / H, random); filled.clear(); filled.set(WHOLE, pass); }
        for (const rect of rects) queue.push({kind: 'box', rect, pass});
        return queue.shift();
    }
    // The room is ready: the larger cursor flies in, clicks the middle, and the room opens out from it.
    function clickOpen() {
        leaving = true; queue.length = 0; pace = 1;
        boss = {colour: '#ffffff', x: W * .85, y: H + 40, scale: 1, wait: 0, gone: true};
        fly(boss, {x: W / 2, y: H / 2}, 750, () => {
            boss.press = {then: () => {
                const now = performance.now();
                for (const [k, delay] of [[1, 0], [1.6, 120], [2.3, 240]]) ripples.push({x: W / 2, y: H / 2, t0: now + delay, r: 60 * k, ms: 700, width: 2.5, colour: '#e9e2ff'});
                post({reveal: true});
                reveal = {x: W / 2, y: H / 2, ms: 1100, then: () => { opened = true; fly(boss, {x: W + 60, y: H * .7}, 600, () => { boss = null; post({done: true}); }); }};
            }};
        });
    }

    let last = performance.now();
    function draw(now) {
        if (stopped) return;
        const dt = Math.min(64, now - last); last = now;
        for (const agent of crew) step(agent, now, dt);
        if (boss) step(boss, now, dt);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, W, H);
        // Once the room is open only the cursors are left to draw.
        if (!opened) ctx.drawImage(art, 0, 0, W, H);
        for (let i = opened ? -1 : frames.length - 1; i >= 0; i--) {
            const f = frames[i], fade = f.task.done ? 1 - Math.min(1, (now - f.task.done) / 420) : 1;
            if (fade <= 0) { frames.splice(i, 1); continue; }
            const g = f.task.done ? 1 : f.task.grow, w = f.w * g, h = f.h * g;
            // Cache a completed selection once so its handles and border fade as one.
            if (!f.task.done) { selection(ctx, f.x, f.y, w, h, f.colour); continue; }
            if (!f.layer) {
                f.layer = surface(Math.ceil((w + 10) * dpr), Math.ceil((h + 10) * dpr));
                const layer = f.layer.getContext('2d');
                layer.scale(dpr, dpr);
                selection(layer, 5, 5, w, h, f.colour);
            }
            ctx.globalAlpha = fade;
            ctx.drawImage(f.layer, f.x - 5, f.y - 5, w + 10, h + 10);
            ctx.globalAlpha = 1;
        }
        if (!opened) wordsAt(now);
        // The room opening out from the click: everything drawn so far cut away inside the growing circle, a ring at its edge.
        if (reveal) {
            reveal.t0 ??= now;
            const t = Math.min(1, (now - reveal.t0) / reveal.ms), radius = ease(t) * (Math.hypot(W, H) / 2 + 4);
            ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.arc(reveal.x, reveal.y, radius, 0, Math.PI * 2); ctx.fill(); ctx.restore();
            ctx.strokeStyle = `rgba(236,228,255,${.9 * (1 - t)})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(reveal.x, reveal.y, radius, 0, Math.PI * 2); ctx.stroke();
            if (t >= 1) { const then = reveal.then; reveal = null; then(); }
        }
        for (let i = ripples.length - 1; i >= 0; i--) {
            const p = ripples[i], t = (now - p.t0) / (p.ms || 500);
            if (t < 0) continue;
            if (t >= 1) { ripples.splice(i, 1); continue; }
            ctx.strokeStyle = p.colour; ctx.globalAlpha = 1 - t; ctx.lineWidth = p.width || 2;
            ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (.3 + t), 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
        }
        for (const agent of crew) cursor(agent.x, agent.y, agent.colour, agent.scale);
        if (boss) cursor(boss.x, boss.y, boss.colour, 2 * boss.scale);
        if (finishing && done >= rects.length && !busy()) { finishing = false; clickOpen(); }
        raf(draw);
    }
    raf(draw);

    return {
        picture(image) { picture = image; shrink(); repaint(); },
        resize: size,
        // The crew hurries through its first pass if it is not through it yet and leaves, and the larger cursor clicks.
        finish() {
            pace = 3.5; hurry = true; finishing = true;
            for (let i = queue.length - 1; i >= 0; i--) if (queue[i].kind === 'box' && queue[i].pass > 0) queue.splice(i, 1);
        },
        stop() { stopped = true; }
    };
}

// The page's side: the canvas over the room's frame, the crew drawn in a worker where it can be.
export function crewLoading(stage, {words, pictures, reduced}) {
    const canvas = document.createElement('canvas');
    canvas.className = 'site-3d-crew';
    canvas.setAttribute('aria-hidden', 'true');
    stage.append(canvas);
    const dims = () => ({W: innerWidth, H: innerHeight, dpr: Math.min(devicePixelRatio || 1, 2)});
    let worker = null, local = null, onReveal = null, onDone = null, failed = false;
    const urls = pictures.map(url => new URL(url, document.baseURI).href);
    const heard = data => { if (data.reveal) onReveal?.(); if (data.done) onDone?.(); };
    if (!reduced && canvas.transferControlToOffscreen && typeof Worker !== 'undefined') {
        try {
            const offscreen = canvas.transferControlToOffscreen();
            worker = new Worker(import.meta.url, {type: 'module'});
            worker.onmessage = event => heard(event.data);
            worker.onerror = () => { failed = true; onDone?.(); };
            worker.postMessage({start: {canvas: offscreen, ...dims(), words, still: false,
                pictures: urls, font: new URL('assets/fonts/mona-sans-latin.woff2', document.baseURI).href}}, [offscreen]);
        } catch { worker = null; }
    }
    if (!worker && canvas.getContext) {
        const {W, H, dpr} = dims();
        local = engine(canvas, {W, H, dpr, words, family: FAMILY, still: reduced, raf: requestAnimationFrame.bind(window), post: heard});
        loadAll(urls, image => local?.picture(image));
    }
    const resize = () => { const {W, H, dpr} = dims(); if (worker) worker.postMessage({resize: {W, H, dpr}}); else local?.resize(W, H, dpr); };
    addEventListener('resize', resize);
    return {
        // `reveal` is called as the room is to show under the canvas; the promise settles when the crew is gone.
        // Whatever goes wrong in the crew, the room is shown within 12 s of being ready.
        finish(reveal) {
            onReveal = reveal;
            return new Promise(resolve => {
                let over = false;
                const end = () => { if (!over) { over = true; onReveal?.(); resolve(); } };
                onDone = end;
                setTimeout(end, 12000);
                if (failed) end();
                else if (worker) worker.postMessage({finish: true});
                else local?.finish();
            });
        },
        stop() { worker?.terminate(); local?.stop(); removeEventListener('resize', resize); canvas.remove(); }
    };
}

// The worker's side: this same file, run as a module worker by `crewLoading`.
if (typeof document === 'undefined' && typeof postMessage === 'function') {
    let crew = null, finishSoon = false, dims = null;
    self.onmessage = ({data}) => {
        if (data.start) {
            const {canvas, W, H, dpr, words, pictures, font} = data.start;
            dims = {W, H, dpr};
            crew = engine(canvas, {W, H, dpr, words, family: FAMILY, still: false,
                raf: typeof requestAnimationFrame === 'function' ? callback => requestAnimationFrame(callback) : callback => setTimeout(() => callback(performance.now()), 16),
                post: message => postMessage(message)});
            if (finishSoon) crew.finish();
            // The site's own font, if this worker can take one; the words measured again once it is in.
            try {
                const face = new FontFace('Mona Sans', `url(${font})`, {weight: '400 600'});
                face.load().then(() => { self.fonts?.add(face); crew.resize(dims.W, dims.H, dims.dpr); }, () => {});
            } catch {}
            loadAll(pictures, image => crew.picture(image));
        }
        if (data.resize) { dims = data.resize; crew?.resize(dims.W, dims.H, dims.dpr); }
        if (data.finish) { if (crew) crew.finish(); else finishSoon = true; }
    };
}
