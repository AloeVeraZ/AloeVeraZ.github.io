// This file's own version (its ?v=), for the file it fetches later.
const PORTFOLIO_SCRIPT_QUERY = document.currentScript?.src ? new URL(document.currentScript.src).search : '';

// Most idle glances stay near the last point of interest, with occasional
// wider looks and a return toward the viewer. The eyes share this rhythm.
function restingEyeGaze(yaw, pitch, maxYaw, maxPitch) {
    const glance = Math.random();
    const limit = (value, range) => Math.max(-range, Math.min(range, value));
    return {
        yaw: glance < .2 ? (Math.random() - .5) * maxYaw * .2
            : glance < .8 ? limit(yaw + (Math.random() - .5) * maxYaw * .65, maxYaw * .85)
                : (Math.random() * 2 - 1) * maxYaw * .85,
        pitch: glance < .2 ? (Math.random() - .5) * maxPitch * .2
            : glance < .8 ? limit(pitch + (Math.random() - .5) * maxPitch * .5, maxPitch * .7)
                : (Math.random() * 2 - 1) * maxPitch * .7,
        delay: 650 + Math.random() ** 2 * 1900
    };
}

function setupResponsiveEnvironment() {
    const root = document.documentElement;
    const media = {
        coarsePointer: window.matchMedia('(pointer: coarse)'),
        finePointer: window.matchMedia('(pointer: fine)'),
        hover: window.matchMedia('(hover: hover)'),
        portrait: window.matchMedia('(orientation: portrait)'),
        folded: window.matchMedia('(device-posture: folded)'),
        continuous: window.matchMedia('(device-posture: continuous)'),
        horizontalSegments: window.matchMedia('(horizontal-viewport-segments: 2)'),
        verticalSegments: window.matchMedia('(vertical-viewport-segments: 2)')
    };

    // Only an open project reads the window's height, so it goes on the project's
    // overlay. On the root, every change of it -- a phone's toolbars sliding away,
    // the page's own first call -- had the browser restyle the whole page.
    const modal = document.getElementById('project-modal');
    const update = () => {
        const input = media.coarsePointer.matches && !media.hover.matches
            ? 'touch'
            : media.finePointer.matches && media.hover.matches
                ? 'precise'
                : 'mixed';
        const posture = media.folded.matches
            ? 'folded'
            : media.continuous.matches
                ? 'continuous'
                : 'unknown';
        const segments = media.horizontalSegments.matches
            ? 'horizontal-2'
            : media.verticalSegments.matches
                ? 'vertical-2'
                : 'single';

        // Written before anything below reads the page's size: a read has the
        // browser work out the page's style, and a change to the root after it
        // has it do so again. (The tier and the orientation are read by nothing
        // in the stylesheets, so they change nothing whenever they are written.)
        root.dataset.primaryInput = input;
        root.dataset.orientation = media.portrait.matches ? 'portrait' : 'landscape';
        root.dataset.devicePosture = posture;
        root.dataset.viewportSegments = segments;
        // CSS pixels already account for OS scale, browser zoom, and display
        // density. Classify the space the page actually owns instead of trying
        // to infer physical resolution from screen or browser-frame dimensions.
        const width = root.clientWidth || window.innerWidth;
        // The visible height follows a phone's toolbars sliding; times the zoom, so that a
        // pinch into an open project does not shrink the project with it.
        const visualHeight = window.visualViewport ? window.visualViewport.height * window.visualViewport.scale : window.innerHeight;
        root.dataset.viewportTier = width < 360
            ? 'micro'
            : width < 640
                ? 'compact'
                : width < 1008
                    ? 'medium'
                    : width < 1600
                        ? 'large'
                        : width < 2560
                            ? 'wide'
                            : 'ultrawide';
        modal?.style.setProperty('--visual-viewport-height', `${Math.max(Math.round(visualHeight), 1)}px`);
    };

    Object.values(media).forEach(query => query.addEventListener?.('change', update));
    window.addEventListener('resize', update, { passive: true });
    window.addEventListener('orientationchange', update, { passive: true });
    window.visualViewport?.addEventListener('resize', update, { passive: true });
    update();
}

document.addEventListener('DOMContentLoaded', () => {
    setupResponsiveEnvironment();

    let backgroundGrid, cursor;
    const pageScrollProgress = document.querySelector('body > .page-scroll-progress');
    const cursorDot = document.querySelector('.cursor-dot');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const EFFECT_LEVELS = ['none', 'medium', 'high'];
    const levelStorageKey = 'portfolio-effects-level';
    const lagStorageKey = 'portfolio-effects-lag';
    const storeEffects = (area, key, value) => {
        try {
            if (value) window[area].setItem(key, value);
            else window[area].removeItem(key);
        } catch (error) {
            // Storage can be blocked (private windows, strict settings). The
            // level still applies; it is only forgotten sooner.
        }
    };
    const root = document.documentElement;
    const rendererCeilingKey = 'portfolio-effects-renderer-ceiling';
    try {
        if (sessionStorage.getItem(rendererCeilingKey) === 'medium') root.dataset.rendererCeiling = 'medium';
    } catch { /* The current page can still remember a shader failure. */ }
    // "Explore Projects" flashes (portfolio.css) until it is pressed or Projects is reached.
    const explored = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        root.dataset.explored = '';
        explored.disconnect();
    });
    explored.observe(document.getElementById('projects'));
    document.addEventListener('click', event => {
        if (event.target.closest?.('#hero-actions a[href="#projects"]')) root.dataset.explored = '';
    });
    const supportedLevel = level => level === 'high' && root.dataset.rendererCeiling === 'medium' ? 'medium' : level;
    let effectsMode = EFFECT_LEVELS.includes(root.dataset.effects) ? root.dataset.effects : 'high';
    let manualCeiling = EFFECT_LEVELS.includes(root.dataset.effectsCeiling) ? root.dataset.effectsCeiling : null;
    let effectsReason = ['manual', 'lag', 'default'].includes(root.dataset.effectsReason)
        ? root.dataset.effectsReason : 'default';
    const graphicsHint = document.getElementById('graphics-hint');
    const graphicsHintKey = 'portfolio-graphics-hint-shown';
    let graphicsHintShown = false;
    let slowInputWindows = 0;
    let lastInputAt = -Infinity;
    graphicsHint.querySelector('button').addEventListener('click', () => { graphicsHint.hidden = true; });
    try {
        graphicsHintShown = sessionStorage.getItem(graphicsHintKey) === '1';
    } catch (error) { /* Storage can be unavailable. */ }
    const PERFORMANCE_WINDOW_MS = 1000;
    const PERFORMANCE_WARMUP_MS = 3000;
    const PERFORMANCE_RESUME_DELAY_MS = 1200;
    const PERFORMANCE_WATCH_AFTER_INPUT_MS = 1500;
    let performanceMonitorFrame = 0;
    let performanceMonitorLastFrame = 0;
    let performanceWindowSampled = 0;
    let performanceSamplingResumesAt = 0;
    const performanceMonitorFrameTimes = [];
    let slowWindows = 0, smoothWindows = 0, probeWindows = 0;
    let performanceTimer = 0, performanceTimerDue = 0, restUntil = 0, projectOpen = false;
    // Only delay the expensive level that failed; Medium may still be a good fit after High.
    const retryAfter = { medium: 0, high: 0 };
    const retryDelay = { medium: 20000, high: 20000 };
    let trialTier = '', trialStarted = 0;

    const resetPerformanceWindow = timestamp => {
        performanceWindowSampled = 0;
        performanceMonitorLastFrame = timestamp;
        performanceMonitorFrameTimes.length = 0;
    };
    const deferPerformanceSampling = (delay, timestamp = performance.now()) => {
        slowInputWindows = slowWindows = smoothWindows = probeWindows = 0;
        performanceSamplingResumesAt = Math.max(performanceSamplingResumesAt, timestamp + delay);
        resetPerformanceWindow(0);
    };
    const resetPerformanceTuning = () => {
        retryAfter.medium = retryAfter.high = restUntil = 0;
        retryDelay.medium = retryDelay.high = 20000;
        trialTier = '';
        deferPerformanceSampling(PERFORMANCE_RESUME_DELAY_MS);
    };
    // The hidden admin panel (admin.js) can hold a level: the frame monitor leaves it alone.
    let adminLock = false;
    const canTune = () => root.dataset.effectsRenderer === 'hardware' && manualCeiling !== 'none' && !adminLock;
    const monitoringHint = () => !graphicsHintShown && root.dataset.effectsRenderer === 'software';
    const inputActive = now => now - lastInputAt < PERFORMANCE_WATCH_AFTER_INPUT_MS;
    const canSample = now => !document.hidden && document.hasFocus() && !projectOpen
        && (canTune() || (monitoringHint() && inputActive(now)));
    const sleepUntil = due => {
        if (performanceTimer && performanceTimerDue <= due) return;
        clearTimeout(performanceTimer);
        performanceTimerDue = due;
        performanceTimer = window.setTimeout(() => {
            performanceTimer = 0;
            startPerformanceMonitor();
        }, Math.max(0, due - performance.now()));
    };
    const startPerformanceMonitor = () => {
        const now = performance.now();
        if (performanceMonitorFrame || !canSample(now)) return;
        // No need to run rAF on the plain page while it is ineligible to retry Medium.
        const due = Math.max(performanceSamplingResumesAt, restUntil, canTune() && effectsMode === 'none' ? retryAfter.medium : 0);
        if (now < due) { sleepUntil(due); return; }
        clearTimeout(performanceTimer);
        performanceTimer = 0;
        performanceMonitorFrame = requestAnimationFrame(monitorPerformance);
    };
    const suspendPerformanceMonitor = () => {
        cancelAnimationFrame(performanceMonitorFrame);
        clearTimeout(performanceTimer);
        performanceMonitorFrame = performanceTimer = 0;
        deferPerformanceSampling(PERFORMANCE_RESUME_DELAY_MS);
    };
    const monitorPerformance = () => {
        performanceMonitorFrame = 0;
        const now = performance.now();
        if (!canSample(now)) { suspendPerformanceMonitor(); return; }
        // Don't score loading or an eye's first frame.
        if (canTune() && effectsMode !== 'none' && EYES[effectsMode] !== showingSky) {
            deferPerformanceSampling(PERFORMANCE_RESUME_DELAY_MS, now);
        }
        if (now < performanceSamplingResumesAt) { startPerformanceMonitor(); return; }
        const delta = now - performanceMonitorLastFrame;
        if (performanceMonitorLastFrame) {
            performanceMonitorFrameTimes.push(delta);
            performanceWindowSampled += delta;
        }
        performanceMonitorLastFrame = now;
        if (performanceWindowSampled < PERFORMANCE_WINDOW_MS) { startPerformanceMonitor(); return; }
        const samples = performanceMonitorFrameTimes.sort((a, b) => a - b);
        const median = samples[Math.floor(samples.length / 2)];
        const slow = median > 30 || (samples.length >= 4 && samples.filter(ms => ms > 45).length / samples.length >= .2);
        const smooth = median <= 21 && samples[Math.floor(samples.length * .95)] <= 28;
        resetPerformanceWindow(now);
        slowInputWindows = monitoringHint() && inputActive(now) && slow ? slowInputWindows + 1 : 0;
        if (slowInputWindows >= 3 && !document.querySelector('.navbar[data-nav-open]')) {
            graphicsHintShown = true;
            storeEffects('sessionStorage', graphicsHintKey, '1');
            graphicsHint.hidden = false;
            document.getElementById('graphics-hint-announcement').textContent = graphicsHint.querySelector('p').textContent;
        }
        if (canTune()) {
            slowWindows = slow ? slowWindows + 1 : 0;
            smoothWindows = smooth ? smoothWindows + 1 : 0;
            const at = EFFECT_LEVELS.indexOf(effectsMode);
            const higher = EFFECT_LEVELS[at + 1];
            if (slowWindows >= 3 && at > 0) {
                const lower = EFFECT_LEVELS[at - 1];
                if (trialTier === effectsMode && now - trialStarted < 90000) {
                    retryDelay[effectsMode] = Math.min(300000, retryDelay[effectsMode] * 2);
                } else retryDelay[effectsMode] = 20000;
                retryAfter[effectsMode] = now + retryDelay[effectsMode];
                trialTier = '';
                applyEffectsMode(lower, false, 'lag');
                return;
            }
            if (smoothWindows >= 5 && at < EFFECT_LEVELS.indexOf(supportedLevel(manualCeiling || 'high'))
                && now >= retryAfter[higher] && !inputActive(now)) {
                // This is a trial on the actual next renderer. The same three bad windows will
                // undo it and double the waiting time before that particular tier is tried again.
                trialTier = higher;
                trialStarted = now;
                applyEffectsMode(higher, false, 'recovery');
                return;
            }
        }
        if (++probeWindows >= 6) {
            deferPerformanceSampling(0, now);
            restUntil = now + 2000;
            if (canTune()) sleepUntil(inputActive(now) ? restUntil : now + 20000);
        } else startPerformanceMonitor();
    };
    let scrollPaintUntil = 0, cardPaintUntil = 0;
    window.portfolioSceneFrameInterval = now => {
        if (now < cardPaintUntil) return Infinity;
        if (now < scrollPaintUntil) return 1000 / 30;
        return 0;
    };
    const watchPerformanceAfterInput = event => {
        lastInputAt = performance.now();
        if (effectsMode !== 'none') {
            if (event.type === 'wheel' || event.type === 'touchmove' || (event.type === 'scroll' && event.target === document)) {
                scrollPaintUntil = lastInputAt + 140;
            } else if ((event.type === 'pointerdown' || (event.type === 'keydown' && (event.key === 'Enter' || event.key === ' ')))
                && event.target.closest?.('.project-card')) {
                cardPaintUntil = lastInputAt + 200;
            }
        }
        startPerformanceMonitor();
    };
    ['pointermove', 'pointerdown', 'wheel', 'touchmove', 'keydown'].forEach(type => {
        window.addEventListener(type, watchPerformanceAfterInput, { passive: true });
    });
    window.addEventListener('scroll', watchPerformanceAfterInput, { passive: true, capture: true });
    window.addEventListener('blur', suspendPerformanceMonitor);
    document.addEventListener('visibilitychange', () => { if (document.hidden) suspendPerformanceMonitor(); });
    document.addEventListener('portfolio:modal-open', () => { projectOpen = true; suspendPerformanceMonitor(); });
    document.addEventListener('portfolio:modal-close', () => {
        projectOpen = false;
        deferPerformanceSampling(PERFORMANCE_RESUME_DELAY_MS);
        startPerformanceMonitor();
    });

    // ---- The eyes --------------------------------------------------------
    // Medium's eye (iris.js) and High's (ego.js), each fetched the first time its level wants it.
    const SKIES = {
        iris: { level: 'medium', script: 'portfolioIris', file: 'iris.js' },
        ego: { level: 'high', script: 'portfolioEgo', file: 'ego.js' }
    };
    const EYES = { medium: 'iris', high: 'ego' };
    // Start with the eye shut until a page press wakes it; reduced-motion visits start still.
    // Changing levels does not wake a sleeping eye.
    let eyeAsleep = !reducedMotion.matches;
    let showingSky = '';
    let shownSkyRenderer = null;
    // Bumped by every change of mind, so a sky still getting ready when the
    // visitor moves on is not shown over whatever they moved on to.
    let skyRequest = 0;
    const skyLoads = {};
    const loadSky = name => {
        if (skyLoads[name]) return skyLoads[name];
        const fetched = (element, attach) => new Promise((resolve, reject) => {
            element.onload = resolve;
            // Gone again, so a later try fetches it afresh rather than finding a sheet that
            // never arrived and taking it for loaded.
            element.onerror = error => {
                element.remove();
                reject(error);
            };
            attach(element);
        });
        const { script, file } = SKIES[name];
        const sheet = document.getElementById(`${name}-styles`) ? Promise.resolve() : fetched(Object.assign(document.createElement('link'), {
            id: `${name}-styles`, rel: 'stylesheet', href: `${name}.css${PORTFOLIO_SCRIPT_QUERY}`
        }), element => document.head.appendChild(element));
        const code = window[script] ? Promise.resolve() : fetched(Object.assign(document.createElement('script'), {
            src: `${file}${PORTFOLIO_SCRIPT_QUERY}`
        }), element => document.head.appendChild(element));
        const load = Promise.all([sheet, code]).then(() => window[script]);
        load.catch(() => { delete skyLoads[name]; });
        skyLoads[name] = load;
        return load;
    };
    // One canvas over the backdrop and under the page, put up only while a switch draws on
    // it. Each piece of drawing is given how far through it is, 0 to 1, and drawn at 1 on
    // its last frame, so the next piece takes over with nothing showing between them.
    // Like the eyes, all of it shows in characters: the pieces draw on a picture one pixel to
    // a character cell, and each cell is then drawn as the character that inks it about as
    // much as it is bright, in its colour (portfolioGlyphs), the same size as this level's
    // eye's; a few of them flicker to the one either side every frame. What is drawn black
    // stays black behind them, so a switch can still black the screen out.
    const fx = (() => {
        let canvas = null, context = null, frame = 0, w = 0, h = 0, ratio = 1;
        let source = null, pen = null, tint = null, tintPen = null, shade = null, shadePen = null, tintImage = null, shadeImage = null;
        let glyphs = null, cols = 0, rows = 0;
        const jobs = new Set();
        const open = () => {
            canvas = document.createElement('canvas');
            canvas.className = 'switch-fx';
            canvas.setAttribute('aria-hidden', 'true');
            w = document.documentElement.clientWidth;
            h = window.innerHeight;
            ratio = 1;
            canvas.width = w;
            canvas.height = h;
            context = canvas.getContext('2d');
            const coarse = Math.max(3, Math.sqrt(w * h / 100000));
            const tall = effectsMode === 'high' ? Math.max(10, coarse * 2.2) : effectsMode === 'medium' ? Math.max(11, coarse * 2.6) : Math.max(12, coarse * 3.2);
            glyphs = window.portfolioGlyphs(tall * ratio);
            cols = Math.ceil(canvas.width / glyphs.width);
            rows = Math.ceil(canvas.height / glyphs.height);
            const small = () => {
                const made = document.createElement('canvas');
                made.width = cols;
                made.height = rows;
                return made;
            };
            source = small();
            pen = source.getContext('2d', { willReadFrequently: true });
            tint = small();
            tintPen = tint.getContext('2d');
            shade = small();
            shadePen = shade.getContext('2d');
            tintImage = tintPen.createImageData(cols, rows);
            shadeImage = shadePen.createImageData(cols, rows);
            pageScrollProgress.before(canvas);
        };
        const tick = now => {
            frame = 0;
            pen.setTransform(cols / w, 0, 0, rows / h, 0, 0);
            pen.globalCompositeOperation = 'source-over';
            pen.clearRect(0, 0, w, h);
            for (const job of jobs) {
                const t = (now - job.start) / job.duration;
                if (t < 0) continue;
                pen.save();
                job.draw(pen, Math.min(1, t), w, h);
                pen.restore();
                if (t >= 1) {
                    jobs.delete(job);
                    job.done();
                }
            }
            // Into characters.
            const data = pen.getImageData(0, 0, cols, rows).data, colour = tintImage.data, dark = shadeImage.data;
            const gw = glyphs.width, gh = glyphs.height, steps = glyphs.count - 1;
            context.globalCompositeOperation = 'source-over';
            context.globalAlpha = 1;
            context.clearRect(0, 0, canvas.width, canvas.height);
            for (let i = 0, o = 0; i < cols * rows; i++, o += 4) {
                const a = data[o + 3];
                dark[o + 3] = a;
                if (a < 6) continue;
                const r = data[o], g = data[o + 1], b = data[o + 2], most = Math.max(r, g, b, 1);
                const lit = Math.min(1, Math.pow(most / 255 * a / 255 * 1.6, .8));
                colour[o] = r * 255 / most;
                colour[o + 1] = g * 255 / most;
                colour[o + 2] = b * 255 / most;
                colour[o + 3] = 255;
                if (lit < .04) continue;
                let index = Math.floor(lit * steps + Math.random() * .9);
                if (Math.random() < .12) index += Math.random() < .5 ? -1 : 1;
                index = Math.max(1, Math.min(steps, index));
                context.globalAlpha = Math.min(1, .55 + .6 * lit);
                context.drawImage(glyphs.image, index * gw, 0, gw, gh, (i % cols) * gw, ((i / cols) | 0) * gh, gw, gh);
            }
            context.globalAlpha = 1;
            context.imageSmoothingEnabled = false;
            tintPen.putImageData(tintImage, 0, 0);
            shadePen.putImageData(shadeImage, 0, 0);
            context.globalCompositeOperation = 'source-atop';
            context.drawImage(tint, 0, 0, cols * gw, rows * gh);
            context.globalCompositeOperation = 'destination-over';
            context.drawImage(shade, 0, 0, cols * gw, rows * gh);
            context.globalCompositeOperation = 'source-over';
            if (jobs.size) frame = requestAnimationFrame(tick);
            else {
                canvas.remove();
                canvas = null;
            }
        };
        return {
            play(duration, draw) {
                if (root.hasAttribute('data-no-fx')) return Promise.resolve();
                if (!canvas) open();
                return new Promise(resolve => {
                    jobs.add({ start: performance.now(), duration, draw, done: resolve });
                    if (!frame) frame = requestAnimationFrame(tick);
                });
            },
            stop() {
                cancelAnimationFrame(frame);
                frame = 0;
                for (const job of jobs) job.done();
                jobs.clear();
                canvas?.remove();
                canvas = null;
            },
            size: () => [w || document.documentElement.clientWidth, h || window.innerHeight]
        };
    })();
    const easeOut = t => 1 - (1 - t) ** 3;
    // As an eye comes alive (the eyes send portfolio:eye-gather when they are whole): its own
    // dots, thousands of them loose across the screen, are drawn in to its pupil, each on a
    // path of its own that tightens and quickens as it nears, so they make a whirlpool of dust
    // and never arms or any figure; coloured as its iris is -- pale pink at the middle, violet
    // out through it, lavender beyond, some cold blue-violet -- and the last of them a flash in the
    // pupil as the eye wakes.
    const DOTS = [[158, 107, 255], [255, 92, 184], [140, 140, 255], [206, 190, 255], [120, 70, 220]];
    const mixed = (from, to, k) => from + (to - from) * k;
    // The iris's colours, by how far out from the pupil in irises.
    const irisColour = k => {
        if (k < .6) {
            const s = k / .6;
            return [255, mixed(205, 128, s), mixed(240, 214, s)];
        }
        if (k < 1.3) {
            const s = (k - .6) / .7;
            return [mixed(255, 189, s), 128, mixed(214, 255, s)];
        }
        const s = Math.min(1, (k - 1.3) / 2);
        return [mixed(189, 206, s), mixed(128, 190, s), 255];
    };
    // The cold ones blue-violet: nothing of the eye's goes green or cyan.
    const CYAN = [140, 140, 255];
    const pourIntoIris = ({ x: irisX, y: irisY, r: irisR, ms }) => {
        // A switch's own work is not the machine struggling: the frame monitor looks away.
        deferPerformanceSampling(ms + 800);
        const [w, h] = fx.size();
        const cell = Math.max(6, Math.round(Math.sqrt(w * h / 18000)));
        const cols = Math.ceil(w / cell), rows = Math.ceil(h / cell);
        const grid = document.createElement('canvas');
        grid.width = cols;
        grid.height = rows;
        const dots = grid.getContext('2d');
        const image = dots.createImageData(cols, rows), data = image.data;
        const cx = irisX / cell, cy = irisY / cell, iris = irisR / cell;
        const reach = Math.hypot(Math.max(cx, cols - cx), Math.max(cy, rows - cy));
        // Every dot: how far out it starts (spread evenly over the screen's area), at what
        // angle, when it reaches the pupil, how hard it winds, and whether it is a cold one.
        const count = Math.min(1800, Math.round(cols * rows * .16));
        const from = new Float32Array(count), angle = new Float32Array(count), arrive = new Float32Array(count);
        const wind = new Float32Array(count), cold = new Uint8Array(count);
        for (let i = 0; i < count; i++) {
            from[i] = iris * .3 + Math.sqrt(Math.random()) * reach;
            angle[i] = Math.random() * Math.PI * 2;
            arrive[i] = .45 + Math.random() * .4;
            wind[i] = 1.3 + Math.random() * .9;
            cold[i] = Math.random() < .14 ? 1 : 0;
        }
        const put = (x, y, colour, alpha) => {
            const px = Math.round(x), py = Math.round(y);
            if (px < 0 || py < 0 || px >= cols || py >= rows) return;
            const o = (py * cols + px) * 4;
            if (data[o + 3] >= alpha) return;
            data[o] = colour[0];
            data[o + 1] = colour[1];
            data[o + 2] = colour[2];
            data[o + 3] = alpha;
        };
        return fx.play(ms, (context, t) => {
            const swell = Math.min(1, t / .1);
            data.fill(0);
            for (let i = 0; i < count; i++) {
                // Each dot and a tail curving behind it, along its own way in, so the whole
                // reads as a whirlpool turning.
                for (let tail = 0; tail < 3; tail++) {
                    const s = Math.min(1, Math.max(0, t - tail * .035) / arrive[i]);
                    if (s >= 1) break;
                    const r = Math.max(.4, from[i] * (1 - s) ** 1.7);
                    const a = angle[i] + t * 2.4 + wind[i] * Math.log(from[i] / r);
                    const colour = cold[i] ? CYAN : irisColour(r / iris);
                    put(cx + Math.cos(a) * r, cy + Math.sin(a) * r, colour, Math.round(235 * swell * (1 - tail * .28)));
                }
            }
            dots.putImageData(image, 0, 0);
            context.globalCompositeOperation = 'source-over';
            context.drawImage(grid, 0, 0, cols * cell, rows * cell);
            if (t > .7) {
                const k = (t - .7) / .3;
                context.globalCompositeOperation = 'lighter';
                const flash = context.createRadialGradient(irisX, irisY, 0, irisX, irisY, irisR * (.3 + k));
                flash.addColorStop(0, `rgba(255,240,250,${(k * .95).toFixed(3)})`);
                flash.addColorStop(1, 'rgba(189,128,255,0)');
                context.fillStyle = flash;
                context.fillRect(irisX - irisR * 1.4, irisY - irisR * 1.4, irisR * 2.8, irisR * 2.8);
            }
        });
    };

    // A sideways trackpad swipe never leaves the page: Safari ignores overscroll-behavior for its
    // back gesture, so an unclaimed sideways wheel is cancelled. A row that can still scroll that way keeps it.
    window.addEventListener('wheel', event => {
        if (event.defaultPrevented || event.ctrlKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
        for (let node = event.target instanceof Element ? event.target : null; node; node = node.parentElement) {
            const room = event.deltaX < 0 ? node.scrollLeft > 0 : node.scrollLeft + node.clientWidth < node.scrollWidth - 1;
            if (room && /(auto|scroll)/.test(getComputedStyle(node).overflowX)) return;
        }
        event.preventDefault();
    }, { passive: false });

    // Where the cursor last was, so an eye a switch brings in looks at it straight away
    // rather than waiting for it to move (ego.js, iris.js).
    window.addEventListener('pointermove', event => {
        window.portfolioPointer = { x: event.clientX, y: event.clientY, mouse: event.pointerType === 'mouse' };
    }, { passive: true });
    document.addEventListener('portfolio:eye-gather', ({ detail }) => {
        if (!root.hasAttribute('data-no-fx') && !reducedMotion.matches && !document.hidden) pourIntoIris(detail);
    });
    const putSkyAway = () => {
        if (!showingSky) return;
        delete root.dataset[showingSky];
        delete root.dataset.eyeAsleep;
        shownSkyRenderer?.release();
        shownSkyRenderer = null;
        showingSky = '';
    };
    const syncSkies = async () => {
        if (root.hasAttribute('data-no-fx')) return;
        const want = EYES[effectsMode];
        const from = showingSky;
        const request = ++skyRequest;
        backgroundGrid.dataset.look = effectsMode;
        if (!want) {
            putSkyAway();
            return;
        }
        if (want === from) return;
        deferPerformanceSampling(PERFORMANCE_RESUME_DELAY_MS);
        let sky;
        try {
            sky = await loadSky(want);
        } catch {
            // Its files would not load: the level below, or nothing.
            if (request !== skyRequest) return;
            if (want === EYES.high) limitToMedium();
            else useNoEffects();
            return;
        }
        if (request !== skyRequest) return;
        try {
            await sky.prepare();
            // Moved on while it got ready: another level, or more presses. Not put away if it
            // is up after all, from an earlier press, for whatever comes next to take down.
            if (root.hasAttribute('data-no-fx') || EYES[effectsMode] !== want) {
                if (shownSkyRenderer !== sky) sky.release();
                return;
            }
            if (request !== skyRequest) return;
            putSkyAway();
            showingSky = want;
            shownSkyRenderer = sky;
            root.dataset[want] = '';
            // From one level's eye to another's it is simply there, where that one was:
            // asleep still, if nobody has pressed the page yet.
            const sleeping = eyeAsleep && want === EYES[effectsMode];
            if (sleeping) root.dataset.eyeAsleep = '';
            sky.show({ settled: Object.values(EYES).includes(from), sleeping, level: effectsMode });
            // Brought in awake (another level's eye), it still shuts when left alone.
            if (!sleeping && want === EYES[effectsMode]) scheduleEyeDoze();
            deferPerformanceSampling(PERFORMANCE_RESUME_DELAY_MS);
        } catch (error) {
            if (request !== skyRequest) return;
            if (want === EYES.high && error.name === 'NotSupportedError') limitToMedium();
            else useNoEffects();
        }
    };
    /* The eye the page starts with is asleep. One press on the page, anywhere that is not a
       control or a card, sends a ripple out from where it landed and rouses it: the lids come
       up on a plain ball, the skin draws back to leave just a circle, and from that it builds
       itself and wakes as an eye a switch brings in does (the eyes' own rouse()). Low's ripple
       is one ring, a small element scaled up; Medium's and High's are rings drawn on the
       switch canvas, High's more of them with a flash where the press was. */
    const ROUSE_IGNORES = 'a, button, input, select, textarea, label, summary, [role="button"], .project-card, .about-highlight, .skill-group, .navbar, .modal-overlay, .collection-toggle';
    const ripple = (x, y) => {
        const high = effectsMode === 'high';
        const [w, h] = fx.size();
        const reach = Math.hypot(Math.max(x, w - x), Math.max(y, h - y)) * 1.05;
        const rings = high ? 6 : 3, gap = .1;
        fx.play(high ? 1900 : 1500, (context, t) => {
            context.globalCompositeOperation = 'lighter';
            if (high && t < .45) {
                const k = t / .45, glow = context.createRadialGradient(x, y, 0, x, y, reach * (.08 + .3 * k));
                glow.addColorStop(0, `rgba(255,236,250,${((1 - k) * .8).toFixed(3)})`);
                glow.addColorStop(.4, `rgba(176,130,255,${((1 - k) * .3).toFixed(3)})`);
                glow.addColorStop(1, 'rgba(120,70,220,0)');
                context.fillStyle = glow;
                context.fillRect(0, 0, w, h);
            }
            for (let i = 0; i < rings; i++) {
                const k = (t - i * gap) / (1 - (rings - 1) * gap);
                if (k <= 0 || k >= 1) continue;
                const [r, g, b] = DOTS[i % DOTS.length === 0 ? 3 : i % DOTS.length];
                context.strokeStyle = `rgba(${r},${g},${b},${((1 - k) ** 1.4 * (.7 - i * .08)).toFixed(3)})`;
                context.lineWidth = 1 + (high ? 9 : 6) * (1 - k) / (1 + i * .5);
                context.beginPath();
                context.arc(x, y, reach * easeOut(k), 0, Math.PI * 2);
                context.stroke();
            }
            context.globalCompositeOperation = 'source-over';
        });
    };
    const rouseEye = (x, y) => {
        const eye = EYES[effectsMode];
        // Not up yet (still being fetched), or this machine cannot show it: it stays as it is.
        if (!eyeAsleep || showingSky !== eye) return;
        eyeAsleep = false;
        delete root.dataset.eyeAsleep;
        // Its own build is not the machine struggling.
        deferPerformanceSampling(9000);
        ripple(x, y);
        shownSkyRenderer?.rouse?.();
        scheduleEyeDoze();
    };
    /* Left alone, a woken eye shuts again: twenty seconds after the last press on the page
       its lids come down (the eyes' doze()) and it is asleep, as the page first had it, until
       the next press. Any press puts it off; a busy eye (still building, a project open, the
       tab away) is tried again a little later. */
    const EYE_DOZE_MS = 20000, EYE_DOZE_RETRY_MS = 3000;
    let eyeDozeTimer = 0;
    function scheduleEyeDoze(wait = EYE_DOZE_MS) {
        clearTimeout(eyeDozeTimer);
        eyeDozeTimer = 0;
        if (eyeAsleep || reducedMotion.matches) return;
        eyeDozeTimer = window.setTimeout(dozeEye, wait);
    }
    function dozeEye() {
        eyeDozeTimer = 0;
        const eye = EYES[effectsMode];
        if (eyeAsleep || !eye || showingSky !== eye) return;
        const renderer = shownSkyRenderer;
        const busy = document.hidden || document.querySelector('.modal-overlay.active');
        if (busy || !renderer?.doze?.(() => {
            if (shownSkyRenderer !== renderer || showingSky !== eye) return;
            eyeAsleep = true;
            root.dataset.eyeAsleep = '';
        })) {
            scheduleEyeDoze(EYE_DOZE_RETRY_MS);
            return;
        }
    }
    window.addEventListener('pointerdown', () => {
        if (eyeDozeTimer) scheduleEyeDoze();
    }, { passive: true });
    document.addEventListener('click', event => {
        if (event.button || event.target.closest?.(ROUSE_IGNORES)) return;
        if (eyeAsleep) rouseEye(event.clientX, event.clientY);
    });
    const applyEffectsMode = (mode, remember = false, reason = 'manual') => {
        if (root.dataset.effectsRenderer !== 'hardware' && reason !== 'compatibility') return;
        mode = supportedLevel(mode);
        const modeChanged = effectsMode !== mode;
        effectsMode = mode;
        effectsReason = reason;
        root.dataset.effects = mode;
        root.dataset.effectsReason = reason;
        root.toggleAttribute('data-no-fx', mode === 'none');
        if (modeChanged) document.dispatchEvent(new Event('portfolio:effects-changed'));
        if (remember) {
            manualCeiling = mode;
            root.dataset.effectsCeiling = mode;
            storeEffects('sessionStorage', levelStorageKey, mode);
        }
        if (reason !== 'compatibility') {
            const belowCeiling = EFFECT_LEVELS.indexOf(mode) < EFFECT_LEVELS.indexOf(supportedLevel(manualCeiling || 'high'));
            storeEffects('sessionStorage', lagStorageKey, belowCeiling ? mode : '');
        }
        deferPerformanceSampling(PERFORMANCE_RESUME_DELAY_MS);
        if (mode === 'none') {
            stopBackdrops();
        } else {
            mountBackdrops();
            cursor.setEnabled(mode === 'high');
            if (mode !== 'high') document.querySelectorAll('.cursor-spark, .cursor-ripple').forEach(effect => effect.remove());
            syncSkies();
        }
        startPerformanceMonitor();
    };

    const returnToAutomatic = () => {
        if (root.dataset.effectsRenderer !== 'hardware') return;
        adminLock = false;
        manualCeiling = null;
        delete root.dataset.effectsCeiling;
        storeEffects('sessionStorage', levelStorageKey, '');
        resetPerformanceTuning();
        applyEffectsMode(effectsMode === 'none' ? 'medium' : effectsMode, false, 'default');
    };

    /* The hidden admin panel: type "aloe" anywhere outside a text field, or tap the footer five
       times quickly, and admin.js is fetched and opens over the page. It
       works the page through this, and only this. */
    window.portfolioAdmin = {
        state: () => ({
            level: effectsMode,
            reason: effectsReason,
            renderer: root.dataset.effectsRenderer || 'pending',
            rendererCeiling: root.dataset.rendererCeiling || 'high',
            ceiling: manualCeiling || 'automatic',
            eye: effectsMode === 'none' ? 'hidden' : eyeAsleep ? 'asleep' : 'awake',
            locked: adminLock,
            reducedMotion: reducedMotion.matches
        }),
        levels: () => EFFECT_LEVELS.filter(level => level === supportedLevel(level)),
        // Held there until unlocked or put back on automatic.
        setLevel(level) {
            if (root.dataset.effectsRenderer !== 'hardware' || !EFFECT_LEVELS.includes(level) || level !== supportedLevel(level)) return false;
            adminLock = true;
            resetPerformanceTuning();
            applyEffectsMode(level, false, 'manual');
            return true;
        },
        wakeEye() {
            if (!eyeAsleep) return false;
            rouseEye(window.innerWidth / 2, window.innerHeight / 2);
            return true;
        },
        sleepEye() {
            if (eyeAsleep) return false;
            dozeEye();
            return true;
        },
        setLocked(on) {
            adminLock = !!on;
            resetPerformanceTuning();
            startPerformanceMonitor();
        },
        automatic: returnToAutomatic,
        resetSession() {
            try { sessionStorage.clear(); } catch { /* Nothing stored to forget. */ }
            location.reload();
        }
    };
    let adminLoad = null;
    const openAdmin = () => {
        if (window.portfolioAdminPanel) { window.portfolioAdminPanel.toggle(); return; }
        if (adminLoad) return;
        adminLoad = document.createElement('script');
        adminLoad.src = `admin.js${PORTFOLIO_SCRIPT_QUERY}`;
        adminLoad.onload = () => window.portfolioAdminPanel?.toggle();
        adminLoad.onerror = () => { adminLoad.remove(); adminLoad = null; };
        document.body.append(adminLoad);
    };
    const ADMIN_WORD = 'aloe';
    let adminTyped = '';
    window.addEventListener('keydown', event => {
        if (event.ctrlKey || event.metaKey || event.altKey || event.key.length !== 1) return;
        if (event.target.closest?.('input, textarea, select, [contenteditable]')) return;
        adminTyped = (adminTyped + event.key.toLowerCase()).slice(-ADMIN_WORD.length);
        if (adminTyped === ADMIN_WORD) {
            adminTyped = '';
            openAdmin();
        }
    });
    let adminTaps = [];
    // Anywhere on the footer but its links, which go somewhere on the first tap.
    document.querySelector('footer')?.addEventListener('click', event => {
        if (event.target.closest?.('a, button')) return;
        adminTaps = [...adminTaps.filter(at => event.timeStamp - at < 2500), event.timeStamp];
        if (adminTaps.length >= 5) {
            adminTaps = [];
            openAdmin();
        }
    });

    document.addEventListener('visibilitychange', () => {
        deferPerformanceSampling(PERFORMANCE_RESUME_DELAY_MS);
        if (!document.hidden) startPerformanceMonitor();
    });
    // Returning to the window resumes rAF mid-stall; start a clean measurement
    // window so the catch-up frames are not mistaken for jank.
    window.addEventListener('focus', () => {
        deferPerformanceSampling(PERFORMANCE_RESUME_DELAY_MS);
        startPerformanceMonitor();
    });
    // Resizing re-lays out every canvas in the scene; that cost belongs to the
    // resize, not to the machine running it.
    window.addEventListener('resize', () => {
        deferPerformanceSampling(PERFORMANCE_RESUME_DELAY_MS);
    }, { passive: true });

    function mountBackdrops() {
        if (backgroundGrid?.isConnected) return;
        const template = document.getElementById('background-effects');
        template.after(template.content);
        if (backgroundGrid) return;
        backgroundGrid = document.querySelector('.background-grid');
        cursor = setupCursorEffects(cursorDot, reducedMotion);
    }

    function stopBackdrops() {
        ++skyRequest;
        putSkyAway();
        fx.stop();
        cursor?.setEnabled(false);
        const template = document.getElementById('background-effects');
        for (const layer of document.querySelectorAll('body > .background-grid')) {
            template.content.appendChild(layer);
        }
        document.querySelectorAll('.cursor-spark, .cursor-ripple, .press-ripple, .switch-fx').forEach(layer => layer.remove());
    }
    // While the 3D site is up (`setupSite3d`) the 2D page draws nothing: its backdrops are taken down as
    // at None and put back, at the level it is at, when the 3D site closes.
    document.addEventListener('portfolio:site-3d', event => {
        if (event.detail) { stopBackdrops(); return; }
        if (effectsMode === 'none') return;
        mountBackdrops();
        cursor.setEnabled(effectsMode === 'high');
        syncSkies();
    });

    function limitToMedium() {
        if (root.dataset.effectsRenderer !== 'hardware' || root.dataset.rendererCeiling === 'medium') return;
        root.dataset.rendererCeiling = 'medium';
        storeEffects('sessionStorage', rendererCeilingKey, 'medium');
        if (effectsMode === 'high') {
            applyEffectsMode('medium', false, 'renderer');
        }
    }
    document.addEventListener('portfolio:high-shader-failed', limitToMedium);
    function useNoEffects() {
        if (root.dataset.effectsRenderer === 'software') return;
        root.dataset.effectsRenderer = 'software';
        applyEffectsMode('none', false, 'compatibility');
    }
    const lostBackdrop = event => {
        if (event.target.matches?.('.iris-eye, .ego-scene, .switch-fx')) useNoEffects();
    };
    document.addEventListener('webglcontextlost', lostBackdrop, true);
    document.addEventListener('contextlost', lostBackdrop, true);
    const answerAboutGraphics = (renderer, software) => {
        if (root.dataset.effectsRenderer === 'software') return;
        if (software || /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer)) {
            useNoEffects();
            return;
        }
        // Every tier also uses Canvas 2D for its character art.
        try {
            if (!document.createElement('canvas').getContext('2d')) return useNoEffects();
        } catch {
            return useNoEffects();
        }
        root.dataset.effectsRenderer = 'hardware';
        applyEffectsMode(effectsMode, false, effectsReason);
        deferPerformanceSampling(PERFORMANCE_WARMUP_MS);
    };
    const askAboutGraphicsHere = () => {
        let renderer = '';
        let software = false;
        try {
            const gl = document.createElement('canvas').getContext('webgl2');
            if (gl) {
                const info = gl.getExtension('WEBGL_debug_renderer_info');
                renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
                gl.getExtension('WEBGL_lose_context')?.loseContext();
            } else software = true;
        } catch (error) {
            software = true;
        }
        answerAboutGraphics(renderer, software);
    };
    // Probe off the UI thread when possible. Some browsers only give WebGL to the page.
    const askAboutGraphics = () => {
        // A testing hook: a worker is out of reach of what the perf tools lay over the page.
        if (window.__graphicsForce) {
            answerAboutGraphics(window.__graphicsForce, false);
            return;
        }
        if (!('OffscreenCanvas' in window) || !('Worker' in window)) {
            askAboutGraphicsHere();
            return;
        }
        let worker = null, source = '', asked = false, deadline;
        const finish = answer => {
            if (asked) return;
            asked = true;
            clearTimeout(deadline);
            worker?.terminate();
            if (source) URL.revokeObjectURL(source);
            if (answer) answerAboutGraphics(answer, false);
            else askAboutGraphicsHere();
        };
        try {
            source = URL.createObjectURL(new Blob([`
                let renderer = '';
                try {
                    const gl = new OffscreenCanvas(1, 1).getContext('webgl2');
                    if (gl) {
                        const info = gl.getExtension('WEBGL_debug_renderer_info');
                        renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || 'unnamed');
                        gl.getExtension('WEBGL_lose_context')?.loseContext();
                    }
                } catch (error) {
                    renderer = '';
                }
                postMessage(renderer);`], { type: 'text/javascript' }));
            worker = new Worker(source);
            worker.onmessage = ({ data }) => finish(data);
            worker.onerror = () => finish('');
            deadline = setTimeout(() => finish(''), 2000);
        } catch (error) {
            finish('');
        }
    };
    // Load the portfolio immediately. Only start its backdrops after the graphics check.
    askAboutGraphics();

    let pointerFrame = 0;
    let latestPointerEvent;
    const queueHighEffectsMovement = event => {
        if (effectsMode !== 'high' || root.dataset.effectsRenderer !== 'hardware') return;
        latestPointerEvent = event;
        if (pointerFrame) return;
        pointerFrame = requestAnimationFrame(() => {
            // The cursor dot.
            cursor.move(latestPointerEvent);
            pointerFrame = 0;
        });
    };
    window.addEventListener('pointermove', queueHighEffectsMovement, { passive: true });
    const pageScrollFill = pageScrollProgress.querySelector('.page-scroll-fill');
    let scrollFrame = 0;
    // How far the page can scroll, measured when it changes size rather than
    // on every scrolled frame: reading it made the browser lay the page out
    // again, mid-scroll, whenever anything had changed since the last frame.
    let maxScroll = 1;
    const measureMaxScroll = () => {
        maxScroll = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
    };
    measureMaxScroll();
    new ResizeObserver(measureMaxScroll).observe(document.body);
    const updateScrollMotion = () => {
        const progress = Math.min(Math.max(window.scrollY / maxScroll, 0), 1);
        pageScrollFill.style.transform = `scaleY(${progress})`;
        document.body.classList.toggle('has-scrolled', window.scrollY > 18);
        scrollFrame = 0;
    };
    window.addEventListener('scroll', () => {
        if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScrollMotion);
    }, { passive: true });
    window.addEventListener('resize', () => { measureMaxScroll(); updateScrollMotion(); }, { passive: true });
    updateScrollMotion();
    setupPressFeedback();
    setupCardTilt();
    document.getElementById('current-year').textContent = new Date().getFullYear();
    setupMobileNav();
    setupImageRecovery();
    setupLinkPeek();
    setupSectionLinks();
    setupSkillLinks();
    // `no-cache` revalidates rather than trusting the cached copy: a stale data
    // file naming images that have since been renamed is the one way a correct
    // deploy can still render a grid full of broken pictures.
    // While it is on its way the sections below About stay waiting for it
    // past index.html's four seconds, up to ten: on a slow connection they
    // would otherwise show up empty and be pushed down when it lands.
    window.portfolioDataPending = true;
    // The faces nothing is drawn in until the data has rendered. Left to
    // the cards to ask for, they are still arriving when the cards are measured
    // (setupProjectCardFit), so every visit measured the cards all over again.
    // They are on their way here before the data is, and on a return visit in
    // by the time it lands. The page draws in all three, so this costs no bytes.
    ['800 1em "Hubot Sans"', '500 1em "Martian Mono"', '400 1em "Font Awesome 6 Free"', '400 1em "Font Awesome 6 Brands"']
        .forEach(face => document.fonts?.load(face).catch(() => {}));
    fetch('portfolio-data.json', { cache: 'no-cache' })
        .then(response => { if (!response.ok) throw new Error('Failed to load portfolio data'); return response.json(); })
        .then(data => {
            // Everything a visitor reads comes from here, in the set format
            // portfolio-template.json shows, and every level and every hidden
            // look shows the one page it builds. The project sheet's close,
            // Escape and backdrop are wired first: it is markup already in the
            // page, and a render that throws part-way must not leave a project
            // open that nothing can close.
            setupModal();
            siteProjects = data.projects || [];
            caseWords = data.cadViewer || {};
            pageWords = data.page || {};
            renderContent(data);
            setupSite3d(data.view3d, data.projects);
            renderProfile(data.profile);
            renderFooterLinks(data.page?.footerLinks);
            renderAbout(data.about);
            renderSkills(data.skills);
            renderFeaturedProjects(data.projects);
            renderProjectCollections(data.collections, data.projects);
            // The sections that waited for the data appear in this frame,
            // already at their full size (see .awaiting-data, index.html).
            window.portfolioDataPending = false;
            document.documentElement.classList.remove('awaiting-data');
            revealLinkedSection();
            restoreProject();
            updateScrollMotion();
        })
        .catch(error => {
            console.error('Error loading portfolio data:', error);
            showDataLoadFailure();
            window.portfolioDataPending = false;
            document.documentElement.classList.remove('awaiting-data');
        });
});

// Arriving by a link to a section, such as the 404 page's "Browse projects" or
// a shared #contact: the browser went looking for it before the data had
// filled the page above it, and a collection did not exist at all yet. Go
// there now, opening a collection on the way. Every section is drawn for the
// jump, so it is measured against their real heights rather than
// content-visibility's 800px guess (portfolio.css); they keep those heights
// once they go back to being skipped off screen. The address keeps no #section:
// one that came in is dropped once the page is there (setupSectionLinks).
function revealLinkedSection(id = location.hash.slice(1), arriving = true) {
    let target = null;
    try { target = document.getElementById(decodeURIComponent(id)); } catch (error) { return false; }
    if (!target || !target.closest('main')) return false;
    if (arriving && location.hash && !/^#3d/i.test(location.hash)) history.replaceState(history.state, '', location.pathname + location.search);
    const toggle = target.matches('.project-collection') ? target.querySelector('.collection-toggle') : null;
    if (toggle?.getAttribute('aria-expanded') === 'false') toggle.click();
    const sections = [...document.querySelectorAll('main .section')];
    sections.forEach(section => { section.style.contentVisibility = 'visible'; });
    // Correct an incoming deep link immediately; let an in-page click follow the CSS motion preference.
    target.scrollIntoView({ block: 'start', behavior: arriving && '#' + id === portfolioEntryHash ? 'instant' : arriving || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
        sections.forEach(section => section.style.removeProperty('content-visibility'));
    }));
    return true;
}

// A link to a part of the page (the bar's About, Skills, Projects, Contact, the
// hero's Explore Projects, the name back to the top) goes there without writing
// a # into the address. #3d is a route of its own (setupSite3d) and keeps its hash.
function setupSectionLinks() {
    document.addEventListener('click', event => {
        const link = event.target.closest?.('a[href^="#"]');
        if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const id = link.getAttribute('href').slice(1);
        if (/^3d/i.test(id)) return;
        if (!id) {
            event.preventDefault();
            window.scrollTo({ top: 0 });
        } else if (link.classList.contains('skip-link')) {
            return;
        } else if (revealLinkedSection(id, false)) {
            event.preventDefault();
        }
    });
}

// A skill, or a row on an About card, leads to the project that shows it best: its folder opens, the
// page scrolls to the card and turns the ring to it. A row leaves the card for the visitor to open;
// a skill opens it and flashes the words that show the skill (its `mention`).
function setupSkillLinks() {
    const show = group => {
        const card = document.querySelector(`.project-collection .project-card[data-project-id="${CSS.escape(group.dataset.showProject)}"]:not(.carousel-clone)`);
        const folder = card?.closest('.project-collection');
        if (!folder || !revealLinkedSection(folder.id, false)) return;
        // The folder opens over a few frames; wait for it before turning the ring.
        window.setTimeout(() => {
            const ring = card.closest('.project-carousel');
            ring?._showCard?.(Number(card.dataset.carouselIndex));
            // Scroll the ring itself, not the card: the card's own scrollIntoView would also slide the ring sideways.
            (ring || card).scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
            const project = group.dataset.mention && siteProjects.find(item => item.id === group.dataset.showProject);
            if (!project) return;
            // Once the card has come to rest at the front of its ring, so the sheet grows out of it and closes
            // back onto it: opened mid-turn, the ring stops short on another card.
            const from = performance.now();
            let was = '', stillSince = from;
            const arrive = now => {
                const { left, top } = card.getBoundingClientRect(), at = `${Math.round(left)},${Math.round(top)}`;
                if (at !== was) { was = at; stillSince = now; }
                const arrived = now - stillSince > 150 && isOnScreen(card) && (!ring || card.classList.contains('is-carousel-active'));
                if (!arrived && now - from < 4000) { requestAnimationFrame(arrive); return; }
                // Scrolled away meanwhile: the visitor has moved on.
                if (!isOnScreen(card)) return;
                Promise.race([openModal(project, card, group.dataset.mention), new Promise(done => setTimeout(done, 1500))])
                    .then(() => window.setTimeout(flashMention, 400, project.id, group.dataset.mention));
            };
            requestAnimationFrame(arrive);
        }, 350);
    };
    const container = document.getElementById('skills-container');
    [container, document.getElementById('about-highlights')].forEach(area => area?.addEventListener('click', event => {
        const group = event.target.closest('[data-show-project]');
        if (group) show(group);
    }));
}

// The words in the open sheet that show a skill, brought to the middle, flashed and left lit.
// The next project to open writes the sheet afresh, mark and all.
function flashMention(id, mention) {
    const modal = document.getElementById('project-modal');
    if (!modal.classList.contains('active') || modal.dataset.project !== id) return;
    const texts = document.createTreeWalker(modal.querySelector('.modal-scroll'), NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
        const at = texts.currentNode.data.indexOf(mention);
        if (at < 0 || texts.currentNode.parentElement.closest('.modal-header, [hidden]')) continue;
        const words = document.createRange();
        words.setStart(texts.currentNode, at);
        words.setEnd(texts.currentNode, at + mention.length);
        const mark = document.createElement('mark');
        mark.className = 'skill-mention';
        words.surroundContents(mark);
        mark.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        return;
    }
}

// If the project data cannot be fetched the page would otherwise sit there with
// four empty sections and no explanation. Say what happened and give a way out.
function showDataLoadFailure() {
    const container = document.getElementById('featured-projects-container');
    if (!container || container.children.length) return;
    container.innerHTML = '<div class="media-placeholder data-error" role="alert">'
        + '<i class="fa-solid fa-gear" aria-hidden="true"></i>'
        + '<span>The project list did not load</span>'
        + '<small>Reload the page, or see every build on '
        + '<a href="https://github.com/AloeVeraZ" target="_blank" rel="noopener">GitHub</a>.</small>'
        + '</div>';
}

// A picture that will not load is swapped for the same placeholder an imageless
// project uses, rather than left as a broken-image icon. `error` does not bubble,
// so this listens in the capture phase -- one listener covers the cards, the
// modal and anything rendered later.
function setupImageRecovery() {
    const showPlaceholder = image => {
        const inCard = image.classList.contains('project-image');
        const placeholder = document.createElement('div');
        placeholder.className = inCard
            ? 'media-placeholder card-media-placeholder'
            : 'media-placeholder';
        placeholder.innerHTML = '<i class="fa-solid fa-image" aria-hidden="true"></i>'
            + `<span>${escapeAttribute(image.alt || 'Image unavailable')}</span>`;
        image.replaceWith(placeholder);
    };

    document.addEventListener('error', event => {
        const image = event.target;
        if (!(image instanceof HTMLImageElement) || image.dataset.recovered) return;
        // A card's hover animation, fetched on the first hover, did not come (offline,
        // say): the card keeps its picture, which leaving it puts back.
        if (image.dataset.motionSrc && image.getAttribute('src') === image.dataset.motionSrc) return;
        image.dataset.recovered = 'placeholder';
        showPlaceholder(image);
    }, true);
}

// Below 900px the nav links collapse behind a toggle. Without this they were
// simply hidden, leaving a phone with no way to reach a section.
// Hovering a profile link (the hero's row, Contact & Links) shows a small box to
// the right of the pointer: a look at where it goes over the link's icon, word
// and address. The look is assets/previews/<type>.webp, a picture of the page
// taken logged out (none for a page with no picture there); an email gets a
// drawn compose window to the address; the résumé, its PDF. With no picture to
// show, the box is just the icon and the handle (`is-bare`). Only where there is
// a pointer to hover with.
function setupLinkPeek() {
    if (!window.matchMedia('(hover: hover)').matches) return;
    const box = document.createElement('div');
    box.className = 'link-peek';
    box.setAttribute('aria-hidden', 'true');
    box.hidden = true;
    document.body.appendChild(box);
    let current = null;
    const place = event => {
        const gap = 16;
        const { offsetWidth: w, offsetHeight: h } = box;
        const clampX = x => Math.max(8, Math.min(x, innerWidth - w - 8));
        const clampY = y => Math.max(8, Math.min(y, innerHeight - h - 8));
        let x, y;
        // Beside the pointer where it fits on either side; in a narrow window, above or below it instead, on screen.
        if (event.clientX + gap + w <= innerWidth - 8) { x = event.clientX + gap; y = clampY(event.clientY - 20); }
        else if (event.clientX - gap - w >= 8) { x = event.clientX - gap - w; y = clampY(event.clientY - 20); }
        else {
            x = clampX(event.clientX - w / 2);
            y = event.clientY + gap + h <= innerHeight - 8 ? event.clientY + gap : clampY(event.clientY - gap - h);
        }
        box.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    };
    const hide = () => { current = null; box.hidden = true; };
    document.addEventListener('pointermove', event => {
        const link = event.pointerType === 'mouse' && event.target.closest?.('a[data-peek]');
        if (!link) { if (current) hide(); return; }
        if (link !== current) {
            current = link;
            box.classList.remove('is-bare'); // (left by a link with no picture, it let the next one's picture spill to full size)
            const icon = link.querySelector('i')?.className || '';
            const type = link.dataset.peekType;
            const look = type === 'email'
                ? `<div class="link-peek-mail"><span class="link-peek-mail-bar"><i></i><i></i><i></i></span><span class="link-peek-mail-to"><i class="fa-solid fa-envelope"></i>${escapeAttribute(link.dataset.peek)}</span><span class="link-peek-mail-line"></span><span class="link-peek-mail-body"><i></i><i></i><i></i></span><span class="link-peek-mail-send"><i class="fa-solid fa-paper-plane"></i></span></div>`
                : type === 'resume'
                ? `<iframe class="link-peek-look" src="${escapeAttribute(link.href)}#toolbar=0&navpanes=0&view=FitH" tabindex="-1" title=""></iframe>`
                : `<img class="link-peek-look" src="assets/previews/${escapeAttribute(type)}.webp" alt="" data-recovered="bare" onerror="this.parentNode.classList.add('is-bare'); this.remove()">`;
            box.innerHTML = `${look}<div class="link-peek-name"><i class="${escapeAttribute(icon)}" aria-hidden="true"></i><span><strong>${escapeAttribute(link.textContent.trim())}</strong><small>${escapeAttribute(link.dataset.peek)}</small><b class="link-peek-handle">${escapeAttribute(link.dataset.peek.split('/').pop())}</b></span></div>`;
            box.hidden = false;
        }
        place(event);
    }, { passive: true });
    document.addEventListener('pointerleave', hide);
    window.addEventListener('scroll', hide, { passive: true });
    document.addEventListener('pointerdown', hide);
}

function setupMobileNav() {
    const navbar = document.querySelector('.navbar');
    const toggle = document.getElementById('nav-toggle');
    const links = document.getElementById('nav-links');
    if (!navbar || !toggle || !links) return;

    const setOpen = open => {
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
        if (open) navbar.setAttribute('data-nav-open', '');
        else navbar.removeAttribute('data-nav-open');
    };

    toggle.addEventListener('click', () => {
        setOpen(toggle.getAttribute('aria-expanded') !== 'true');
    });
    // Jumping to a section should close the panel behind you.
    links.addEventListener('click', event => {
        if (event.target.closest('a')) setOpen(false);
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
            setOpen(false);
            toggle.focus();
        }
    });
    // Widening past the breakpoint leaves the desktop row visible anyway, so
    // drop the open state rather than keep a stale aria-expanded="true".
    // (Guarded like every other media listener here: Safari before 14 has no
    // addEventListener on a media query, and a throw would stop the page building.)
    window.matchMedia('(max-width: 900px)').addEventListener?.('change', event => {
        if (!event.matches) setOpen(false);
    });
}

// Measure once on entry. Reading the tilted rectangle for each pointer move
// would feed the rotation back into itself, particularly along the edges.
function setupCardTilt() {
    const enabled = matchMedia('(any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference)');
    const selector = '.project-card, .about-highlight, .skill-group';
    let card, bounds, frame, x, y;
    const clear = () => {
        if (!card) return;
        cancelAnimationFrame(frame);
        frame = 0;
        card.style.removeProperty('--card-tilt-x');
        card.style.removeProperty('--card-tilt-y');
        card = null;
    };
    const paint = () => {
        frame = 0;
        bounds ??= card.getBoundingClientRect();
        const relative = (value, start, size) => Math.max(-1, Math.min(1, 2 * (value - start) / size - 1));
        // Bring the edge under the pointer forward. The center stays put.
        card.style.setProperty('--card-tilt-x', (4 * relative(y, bounds.top, bounds.height)).toFixed(2) + 'deg');
        card.style.setProperty('--card-tilt-y', (-5 * relative(x, bounds.left, bounds.width)).toFixed(2) + 'deg');
    };
    document.addEventListener('pointermove', event => {
        if (!enabled.matches || event.pointerType !== 'mouse' || event.buttons) return clear();
        const next = event.target.closest(selector);
        if (next !== card) {
            clear();
            card = next;
            bounds = null;
        }
        if (!card) return;
        x = event.clientX;
        y = event.clientY;
        if (!frame) frame = requestAnimationFrame(paint);
    }, { passive: true });
    document.addEventListener('pointerout', event => {
        if (card && !card.contains(event.relatedTarget)) clear();
    });
    // Include scrolls inside the archive, where cards move under a still mouse.
    document.addEventListener('scroll', clear, { capture: true, passive: true });
    document.addEventListener('pointercancel', clear);
    document.addEventListener('portfolio:modal-open', clear);
    window.addEventListener('blur', clear);
    window.addEventListener('resize', clear);
    enabled.addEventListener?.('change', clear);
}

// Press feedback is independent of pointer tilt and also works on touchscreens.
const PRESSABLE_SELECTOR = '.project-card, .about-highlight-link, .btn, .link-btn, .carousel-arrow, .carousel-indicator, .icon-control, .social-links a, .collection-toggle, .modal-quick-link, .nav-links a, .logo, .view-3d-link, .footer-links a';
function setupPressFeedback() {
    const pressed = new Set();
    const releasePress = () => {
        pressed.forEach(surface => surface.classList.remove('is-pressed'));
        pressed.clear();
    };
    document.addEventListener('pointerdown', event => {
        if (event.button > 0) return;
        const surface = event.target instanceof Element ? event.target.closest(PRESSABLE_SELECTOR) : null;
        if (!surface || surface.matches('[aria-disabled="true"], :disabled')) return;
        surface.classList.add('is-pressed');
        pressed.add(surface);
    }, { passive: true });
    window.addEventListener('pointerup', releasePress, { passive: true });
    window.addEventListener('pointercancel', releasePress, { passive: true });
    window.addEventListener('blur', releasePress);
    window.addEventListener('scroll', releasePress, { passive: true });
}

function setupCursorEffects(cursorDot, reducedMotion) {
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
    let enabled = true;
    let previousX = window.innerWidth / 2;
    let previousY = window.innerHeight / 2;
    let lastTarget = null;
    let lastSparkAt = 0;

    const syncPointerMode = () => {
        document.documentElement.classList.toggle('enhanced-pointer', enabled && finePointer.matches);
        if (!enabled || !finePointer.matches) {
            cursorDot.classList.remove('is-visible', 'is-interactive', 'is-pressed');
        }
    };
    syncPointerMode();

    const syncInteractive = target => {
        if (target === lastTarget) return;
        lastTarget = target;
        const interactive = target instanceof Element && target.closest('a, button, .project-card');
        cursorDot.classList.toggle('is-interactive', Boolean(interactive));
    };

    // Scrolling the page under a still cursor changes what the dot is over
    // without a single pointermove. The browser still announces the element it
    // has arrived on with a pointerover, which is all the dot needs.
    window.addEventListener('pointerover', event => {
        if (!enabled || !finePointer.matches || event.pointerType !== 'mouse') return;
        syncInteractive(event.target);
    }, { passive: true });

    const move = event => {
        if (!enabled || !finePointer.matches || event.pointerType !== 'mouse') {
            if (event.pointerType && event.pointerType !== 'mouse') {
                cursorDot.classList.remove('is-visible', 'is-interactive', 'is-pressed');
            }
            return;
        }
        const movementX = event.clientX - previousX;
        const movementY = event.clientY - previousY;
        const movementSpeed = Math.hypot(movementX, movementY);
        previousX = event.clientX;
        previousY = event.clientY;
        cursorDot.style.transform = `translate3d(${previousX}px, ${previousY}px, 0) translate(-50%, -50%)`;
        cursorDot.classList.add('is-visible');
        syncInteractive(event.target);

        const now = performance.now();
        if (!reducedMotion.matches && movementSpeed > 10 && now - lastSparkAt > 80) {
            const reverseAngle = Math.atan2(movementY, movementX) + Math.PI;
            const sparkAngle = reverseAngle + (Math.random() - .5) * .9;
            const sparkDistance = 12 + Math.random() * 14;
            const spark = document.createElement('span');
            spark.className = 'cursor-spark';
            spark.style.left = `${previousX}px`;
            spark.style.top = `${previousY}px`;
            spark.style.setProperty('--spark-x', `${Math.cos(sparkAngle) * sparkDistance}px`);
            spark.style.setProperty('--spark-y', `${Math.sin(sparkAngle) * sparkDistance}px`);
            spark.style.setProperty('--spark-size', `${1.5 + Math.random()}px`);
            spark.setAttribute('aria-hidden', 'true');
            document.body.appendChild(spark);
            spark.addEventListener('animationend', () => spark.remove(), { once: true });
            lastSparkAt = now;
        }
    };

    window.addEventListener('pointerdown', event => {
        if (!enabled || event.button !== 0) return;
        const useMouseDot = finePointer.matches && event.pointerType === 'mouse';
        cursorDot.classList.toggle('is-pressed', useMouseDot);
        if (!useMouseDot) cursorDot.classList.remove('is-visible', 'is-interactive');
        if (reducedMotion.matches) return;
        const ripple = document.createElement('span');
        ripple.className = 'cursor-ripple';
        ripple.style.left = `${event.clientX}px`;
        ripple.style.top = `${event.clientY}px`;
        ripple.setAttribute('aria-hidden', 'true');
        document.body.appendChild(ripple);
        ripple.addEventListener('animationend', () => ripple.remove(), { once: true });
    });
    window.addEventListener('pointerup', () => cursorDot.classList.remove('is-pressed'));
    window.addEventListener('blur', () => cursorDot.classList.remove('is-visible', 'is-pressed'));
    document.documentElement.addEventListener('pointerleave', () => cursorDot.classList.remove('is-visible', 'is-pressed'));
    const setEnabled = nextEnabled => {
        enabled = nextEnabled;
        syncPointerMode();
    };
    finePointer.addEventListener?.('change', syncPointerMode);
    return { move, setEnabled };
}

// How wide a project card image actually renders: full bleed on a phone, and a
// single grid column on anything larger. Kept next to the card markup because
// it has to match the --carousel-card-max-width the grid resolves to.
const CARD_IMAGE_SIZES = '(max-width: 639px) calc(100vw - 2rem), (max-width: 1007px) calc((100vw - 3.5rem) / 2), (max-width: 1599px) 440px, (max-width: 2559px) 560px, 640px';

// Every word from portfolio-data.json that goes into markup goes through this,
// in text and in attributes alike: a "<Servo.h>" in a write-up would otherwise
// vanish as a tag, and a quote in a label break out of its attribute.
function escapeAttribute(value) {
    return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

// Markup for one project video. Videos live only inside the project modal, so
// nothing is requested from YouTube until someone opens a project that has one.
//
// The privacy-enhanced host is used regardless: it behaves identically for the
// viewer but keeps YouTube from writing tracking storage before playback.
function buildVideoEmbed(src, title, options = {}) {
    const hardened = youtubeEmbedUrl(src);
    if (!hardened) return '';
    return `<iframe src="${escapeAttribute(hardened)}" title="${escapeAttribute(title || 'Project video')}"`
        + (options.lazy ? ' loading="lazy"' : '')
        + ' allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>';
}

// A video's address as the player needs it, from any form YouTube hands out. An
// embed keeps its own settings and only moves to the privacy-enhanced host; a
// watch page, a youtu.be share link or a Short -- each of which refuses to be
// framed, and youtu.be skips the privacy-enhanced host as well -- becomes the
// embed of the same video, starting where the link said. Anything else is left
// as it was.
function youtubeEmbedUrl(src) {
    const raw = String(src || '').trim();
    let url;
    try { url = new URL(raw); } catch (error) { return raw; }
    const host = url.hostname.replace(/^(?:www|m)\./, '');
    if (host !== 'youtube.com' && host !== 'youtube-nocookie.com' && host !== 'youtu.be') return raw;
    const [kind, value] = url.pathname.split('/').filter(Boolean);
    if (kind === 'embed') return `https://www.youtube-nocookie.com${url.pathname}${url.search}`;
    const id = host === 'youtu.be' ? kind : kind === 'watch' ? url.searchParams.get('v') : kind === 'shorts' || kind === 'live' ? value : '';
    if (!id) return raw;
    // t=75, t=75s or t=1m15s.
    const time = url.searchParams.get('t') || url.searchParams.get('start') || '';
    const part = unit => Number(time.match(new RegExp(`(\\d+)${unit}`))?.[1] || 0);
    const seconds = /^\d+$/.test(time) ? Number(time) : part('h') * 3600 + part('m') * 60 + part('s');
    return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}${seconds ? `?start=${seconds}` : ''}`;
}

// Every YouTube player runs a Google anti-abuse script that asks WebGPU for
// the graphics adapter, only to read its name. On Windows, Chrome answers by
// building a Direct3D 12 device from scratch, which holds the thread that
// draws every frame for ~400 ms, and once the player's page closes it throws
// that device away again: every project opened with a video froze the screen.
// While the page itself holds an adapter the device stays built, and the
// players are answered at once, so only the first video of a visit pays. It
// is asked for as that first player loads, so the one freeze comes when it
// would have anyway.
let graphicsAdapter = null;
function holdGraphicsAdapter() {
    if (graphicsAdapter || !navigator.gpu || document.documentElement.dataset.effects !== 'high') return;
    graphicsAdapter = navigator.gpu.requestAdapter({ powerPreference: 'low-power' }).catch(() => null);
}

// Alt text for a project's lead image. `imageAlt` and `motionImageAlt` in the
// data describe what is actually in the frame; the title is only a fallback for
// a project whose description has not been written yet, and it is a poor one --
// it repeats the heading sitting right next to the image.
function describeImage(project, variant = 'still') {
    const described = variant === 'motion'
        ? project.motionImageAlt || project.imageAlt
        : project.imageAlt;
    return described || project.title;
}

// Every link in portfolio-data.json is written the same way: what kind of
// link it is, the words on it and where it goes ({ type, label, url }). The
// kind picks the icon, so a new link needs no markup. A link with no url is
// left off the page, except the résumé, which says it is coming.
const LINK_ICONS = {
    github: 'fa-brands fa-github', linkedin: 'fa-brands fa-linkedin', instagram: 'fa-brands fa-instagram', cad: 'fa-solid fa-cube',
    video: 'fa-solid fa-play', resume: 'fa-solid fa-file-arrow-down', email: 'fa-solid fa-envelope',
    link: 'fa-solid fa-arrow-up-right-from-square', projects: 'fa-solid fa-cubes',
    contact: 'fa-solid fa-paper-plane', section: 'fa-solid fa-arrow-down'
};
const LINK_WORDS = { github: 'Code', cad: 'CAD', video: 'Video', link: 'View', resume: 'Resume', email: 'Email Me' };
const linkIcon = link => LINK_ICONS[link?.type] || LINK_ICONS.link;
const linkLabel = link => link?.label || LINK_WORDS[link?.type] || 'View';
// An email link opens Gmail's compose window on a computer, where a mailto:
// so often lands in a mail program nobody set up, and the phone's own mail
// app on a phone.
function linkHref(link) {
    const url = String(link?.url || '').trim();
    if (link?.type !== 'email' || !url.startsWith('mailto:')) return url;
    const prefersNativeEmailApp = navigator.userAgentData?.mobile === true
        || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    return prefersNativeEmailApp ? url : `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(url.slice(7))}`;
}

// The page's own words: each element marked data-content in index.html shows
// the field it names, such as "sections.about.title". index.html keeps a copy
// for the first paint (tools/check-data.py --fix keeps it the same). An empty
// field hides its element, so a section intro can be added or taken away from
// the data alone. A Font Awesome icon in front of the words stays.
function renderContent(data) {
    document.querySelectorAll('[data-content]').forEach(element => {
        const value = element.dataset.content.split('.').reduce((at, key) => at?.[key], data);
        if (typeof value !== 'string') return;
        const icons = [...element.querySelectorAll(':scope > i')];
        if (icons.length) element.replaceChildren(...icons, ` ${value}`);
        else element.textContent = value;
        element.hidden = !value;
    });
}

// The footer's links, plain words, as the data lists them; one with no url is left off.
function renderFooterLinks(links = []) {
    const nav = document.getElementById('footer-links');
    const shown = links.filter(link => String(link.url || '').trim());
    if (!nav || !shown.length) return;
    nav.innerHTML = shown.map(link => {
        const away = /^https?:/i.test(link.url) ? ' target="_blank" rel="noopener"' : '';
        return `<a href="${escapeAttribute(link.url)}"${away}>${escapeAttribute(link.label)}</a>`;
    }).join('');
}

function renderProfile(profile) {
    // The hero's buttons are changed where they stand rather than drawn
    // again: they are on screen from the first paint, with the glass and the
    // press already on them.
    const actionRow = document.getElementById('hero-actions');
    const actions = (profile.actions || []).filter(action => action.url);
    const buttons = [...actionRow.querySelectorAll('.hero-action')];
    actions.forEach((action, index) => {
        let button = buttons[index];
        if (!button) {
            button = document.createElement('a');
            button.className = 'btn hero-action';
            actionRow.appendChild(button);
        }
        const icon = button.querySelector('i') || document.createElement('i');
        icon.className = linkIcon(action);
        icon.setAttribute('aria-hidden', 'true');
        button.href = action.url;
        button.replaceChildren(icon, ` ${linkLabel(action)}`);
    });
    buttons.slice(actions.length).forEach(button => button.remove());

    const links = profile.links || [];
    const resume = links.find(link => link.type === 'resume');
    const others = links.filter(link => link.type !== 'resume' && String(link.url || '').trim());
    const renderProfileLink = (link, className = '') => {
        const url = linkHref(link);
        const address = link.type === 'email' ? String(link.url).trim().replace(/^mailto:/, '') : '';
        const named = address ? `Email ${address}` : linkLabel(link);
        const externalAttributes = url.startsWith('mailto:') ? '' : ' target="_blank" rel="noopener"';
        const classAttribute = className ? ` class="${className}"` : '';
        // With its word showing, the link is named by the word, and the box by the
        // pointer (setupLinkPeek) shows where it goes instead of a title tooltip.
        const nameAttribute = className ? '' : ` aria-label="${escapeAttribute(named)}"`;
        const peek = address || String(link.url).trim().replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
        const hint = className ? ` data-peek="${escapeAttribute(peek)}" data-peek-type="${escapeAttribute(link.type)}"` : ` title="${escapeAttribute(named)}"`;
        return `<a href="${escapeAttribute(url)}"${externalAttributes}${classAttribute}${hint}${nameAttribute}><i class="${linkIcon(link)}" aria-hidden="true"></i>${className ? ` ${escapeAttribute(linkLabel(link))}` : ''}</a>`;
    };
    const resumeUrl = String(resume?.url || '').trim();
    const resumeButton = !resume ? ''
        : resumeUrl
        ? `<a href="${escapeAttribute(resumeUrl)}" target="_blank" rel="noopener" class="btn secondary-btn" data-peek="${escapeAttribute(resumeUrl.split('/').pop())}" data-peek-type="resume"><i class="${linkIcon(resume)}" aria-hidden="true"></i> ${escapeAttribute(linkLabel(resume))}</a>`
        : `<span class="btn secondary-btn resume-unavailable" aria-disabled="true" title="Add a résumé PDF to activate this button"><i class="${linkIcon(resume)}" aria-hidden="true"></i> ${escapeAttribute(linkLabel(resume))}</span>`;
    const resumeIcon = !resume ? ''
        : resumeUrl
        ? `<a href="${escapeAttribute(resumeUrl)}" target="_blank" rel="noopener" class="btn hero-link" data-peek="${escapeAttribute(resumeUrl.split('/').pop())}" data-peek-type="resume"><i class="${linkIcon(resume)}" aria-hidden="true"></i> ${escapeAttribute(linkLabel(resume))}</a>`
        // Reads as a live control beside the other icons rather than a dead one,
        // because the résumé is coming. It still carries aria-disabled and still
        // goes nowhere, so nothing is promised to a screen reader that the page
        // cannot deliver -- give the résumé link a url in portfolio-data.json and
        // it becomes a real link with no other change.
        : `<span class="btn hero-link" aria-disabled="true" title="Résumé coming soon"><i class="${linkIcon(resume)}" aria-hidden="true"></i> ${escapeAttribute(linkLabel(resume))}</span>`;
    // One row in the hero: the first action, then the profile links in the
    // order the data lists them, then any other actions.
    actionRow.querySelectorAll('.hero-link').forEach(link => link.remove());
    const firstAction = actionRow.querySelector('.hero-action');
    const heroLinks = links
        .map(link => link === resume ? resumeIcon : others.includes(link) ? renderProfileLink(link, 'btn hero-link') : '')
        .join('');
    if (firstAction) firstAction.insertAdjacentHTML('afterend', heroLinks);
    else actionRow.insertAdjacentHTML('afterbegin', heroLinks);

    // The profile links are one row of small equal buttons, in the order the
    // data lists them. Email was briefly promoted to a louder primary
    // button above this row; that read as a competing control rather than as
    // the close of the section, so it sits back here in the same weight.
    document.getElementById('contact-links-container').innerHTML = links
        .map(link => link === resume ? resumeButton : others.includes(link) ? renderProfileLink(link, 'btn secondary-btn') : '')
        .join('');
}

// The About cards: label, title, summary, then any roles, a smaller line under
// them and a link. A link to a folder of the archive opens the folder on the
// way there. The link is stretched over its card (portfolio.css), so a role with
// a project can be a button of its own on top of it (setupSkillLinks).
function renderAbout(cards = []) {
    const highlights = document.getElementById('about-highlights');
    if (!highlights) return;
    highlights.innerHTML = cards.map(card => {
        const roles = (card.roles || []).map(role => `<div class="about-highlight-role"><h4>${role.project ? `<button type="button" data-show-project="${escapeAttribute(role.project)}">${escapeAttribute(role.title)}</button>` : escapeAttribute(role.title)}</h4><p>${escapeAttribute([role.position, role.period].filter(Boolean).join(', '))}</p></div>`).join('');
        const link = card.link?.url ? card.link : null;
        const content = `<span class="about-highlight-label">${escapeAttribute(card.label)}</span>${card.title ? `<h3>${escapeAttribute(card.title)}</h3>` : ''}<p>${escapeAttribute(card.summary)}</p>${roles}${card.subline ? `<p class="about-highlight-subline">${escapeAttribute(card.subline)}</p>` : ''}${link ? `<a class="about-highlight-cta" href="${escapeAttribute(link.url)}"${link.url.startsWith('#') ? ` data-collection-target="${escapeAttribute(link.url.slice(1))}"` : ' target="_blank" rel="noopener"'}>${escapeAttribute(link.label || `View ${card.label}`)}${link.url.startsWith('#') ? '' : ` <i class="${linkIcon(link)}" aria-hidden="true"></i>`}</a>` : ''}`;
        return `<article class="about-highlight${link ? ' about-highlight-link' : ''}">${content}</article>`;
    }).join('');
    highlights.querySelectorAll('[data-collection-target]').forEach(link => {
        link.addEventListener('click', event => {
            const target = document.getElementById(link.dataset.collectionTarget);
            if (!target) return;
            event.preventDefault();
            const toggle = target.querySelector(':scope > .collection-toggle');
            if (toggle && toggle.getAttribute('aria-expanded') !== 'true') toggle.click();
            window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
                target.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }));
        });
    });
    setupResponsiveCardSlider(highlights, {
        cardSelector: '.about-highlight',
        controlLabel: 'Browse education and experience',
        regionLabel: 'Education and experience highlights'
    });
}

function renderSkills(groups = []) {
    const container = document.getElementById('skills-container');
    container.innerHTML = groups.map(group => `<div class="skill-group"><h3 class="skill-group-title">${escapeAttribute(group.title)}</h3><div class="skill-tags">${group.items.map(skill => skill.project ? `<button type="button" class="tag" data-show-project="${escapeAttribute(skill.project)}" data-mention="${escapeAttribute(skill.mention)}">${escapeAttribute(skill.title)}</button>` : `<span class="tag">${escapeAttribute(skill.title)}</span>`).join('')}</div></div>`).join('');
    setupResponsiveCardSlider(container, {
        cardSelector: '.skill-group',
        controlLabel: 'Browse skill categories',
        regionLabel: 'Skill categories'
    });
}

// The one arrow every carousel control draws: a round-capped chevron stroked in
// the button's own colour, so hover and disabled restyle it along with the
// rest of the button. An inline path rather than an icon-font glyph keeps the
// stroke's rounded ends, and does not depend on which glyphs the Font Awesome
// subset ships.
const CAROUSEL_CHEVRON_LEFT = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M15.5 5 8.5 12l7 7"/></svg>';
const CAROUSEL_CHEVRON_RIGHT = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8.5 5l7 7-7 7"/></svg>';

function centeredCardOffset(track, card) {
    return card.offsetLeft + (card.offsetWidth - track.clientWidth) / 2;
}

// At two cards per view, the first and last centers lie beyond the track's
// scroll limits. Compare where each card can actually come to rest.
function nearestCardIndex(track, cards, left = track.scrollLeft) {
    const end = track.scrollWidth - track.clientWidth;
    let nearest = 0;
    let bestDistance = Infinity;
    cards.forEach((card, index) => {
        const stop = Math.max(0, Math.min(centeredCardOffset(track, card), end));
        const distance = Math.abs(stop - left);
        if (distance < bestDistance) {
            nearest = index;
            bestDistance = distance;
        }
    });
    return nearest;
}

// About and Skills follow the same responsive contract as Featured Projects:
// one complete three-card row when it fits, two cards per view at medium
// widths, and one per view on a compact phone. The class is removed entirely
// on a roomy viewport, which restores the original grid and removes horizontal
// scrolling instead of leaving an invisible carousel around the cards.
function setupResponsiveCardSlider(container, options) {
    const cards = [...container.querySelectorAll(options.cardSelector)];
    if (cards.length < 2 || container.dataset.responsiveSliderReady === 'true') return;
    container.dataset.responsiveSliderReady = 'true';

    const controls = document.createElement('div');
    controls.className = 'carousel-controls responsive-card-slider-controls';
    controls.innerHTML = `<span>${options.controlLabel}</span><div><button class="carousel-arrow carousel-prev" type="button" aria-label="Previous ${options.regionLabel}">${CAROUSEL_CHEVRON_LEFT}</button><button class="carousel-arrow carousel-next" type="button" aria-label="Next ${options.regionLabel}">${CAROUSEL_CHEVRON_RIGHT}</button></div>`;
    container.before(controls);

    container.addEventListener('dragstart', event => {
        if (container.classList.contains('is-responsive-card-slider')) event.preventDefault();
    });
    setupResponsiveRow(container, controls, cards, options);
}

// The About, Skills and Featured sliders move on by themselves -- but only for
// someone browsing with a mouse. On a touch screen a row that slides away from
// under a thumb is a nuisance, and a reduced-motion preference turns it off
// outright. Pointing at a slider (its cards, its arrows or its dots) holds it
// still, as does keyboard focus inside it, and one that has just been moved by
// hand waits longer before carrying on. It rests while it is off screen or the
// tab is hidden, and after the last page it comes back round to the first.
// The archive rings under My Projects keep their own autoplay in setupCarousel;
// nothing here touches them.
const SLIDER_AUTOPLAY_INTERVAL = 5500;
const SLIDER_AUTOPLAY_AFTER_INTERACTION = 9000;

function setupSliderAutoplay({ areas, track, isActive, advance }) {
    const mouse = window.matchMedia('(hover: hover) and (pointer: fine)');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const hovered = new Set(areas.filter(area => area.matches(':hover')));
    let focused = areas.some(area => area.contains(document.activeElement));
    let visible = false;
    let resumeAt = 0;
    let timer = 0;

    const canRun = () => mouse.matches
        && !reducedMotion.matches
        && isActive()
        && visible
        && hovered.size === 0
        && !focused
        && !document.hidden;

    const tick = () => {
        timer = 0;
        if (!canRun()) return;
        // A project open over the page is waited out, not scrolled behind.
        if (!document.getElementById('project-modal')?.classList.contains('active')) advance();
        start();
    };
    const start = () => {
        timer = window.setTimeout(tick, Math.max(SLIDER_AUTOPLAY_INTERVAL, resumeAt - Date.now()));
    };
    // Bring the timer in line with the current state, without cutting short a
    // countdown that is already running.
    const sync = () => {
        if (!canRun()) {
            window.clearTimeout(timer);
            timer = 0;
        } else if (!timer) {
            start();
        }
    };
    // A fresh countdown: once the pointer has left, or a hand has moved it.
    const restart = () => {
        window.clearTimeout(timer);
        timer = 0;
        sync();
    };

    areas.forEach(area => {
        area.addEventListener('pointerenter', event => {
            if (event.pointerType !== 'mouse') return;
            hovered.add(area);
            sync();
        });
        area.addEventListener('pointerleave', () => {
            hovered.delete(area);
            restart();
        });
        area.addEventListener('focusin', () => {
            focused = true;
            sync();
        });
        area.addEventListener('focusout', event => {
            if (areas.some(other => other.contains(event.relatedTarget))) return;
            focused = false;
            restart();
        });
        ['pointerdown', 'wheel', 'keydown'].forEach(type => area.addEventListener(type, () => {
            resumeAt = Date.now() + SLIDER_AUTOPLAY_AFTER_INTERACTION;
            restart();
        }, { passive: true }));
    });
    new IntersectionObserver(entries => {
        visible = entries[entries.length - 1].intersectionRatio >= .15;
        sync();
    }, { threshold: [0, .15] }).observe(track);
    document.addEventListener('visibilitychange', sync);
    mouse.addEventListener?.('change', sync);
    reducedMotion.addEventListener?.('change', sync);
    return { sync };
}

function renderFeaturedProjects(projects) {
    const container = document.getElementById('featured-projects-container');
    container.innerHTML = '';
    projects
        .filter(project => project.featured)
        .sort((first, second) => (first.featuredOrder ?? Number.MAX_SAFE_INTEGER) - (second.featuredOrder ?? Number.MAX_SAFE_INTEGER))
        .slice(0, 3)
        .forEach(project => container.appendChild(createProjectCard(project)));
    setupFeaturedCarousel(container);
}

function setupFeaturedCarousel(container) {
    const cards = [...container.querySelectorAll('.project-card')];
    if (cards.length < 2) return;
    container.classList.add('featured-project-carousel');
    const controls = document.createElement('div');
    controls.className = 'carousel-controls featured-carousel-controls';
    controls.innerHTML = `<span>Browse featured projects</span><div><button class="carousel-arrow carousel-prev" aria-label="Previous featured project">${CAROUSEL_CHEVRON_LEFT}</button><button class="carousel-arrow carousel-next" aria-label="Next featured project">${CAROUSEL_CHEVRON_RIGHT}</button></div>`;
    container.before(controls);
    setupResponsiveRow(container, controls, cards);
}

// All three rows use one input handler when they switch from grids to sliders.
function setupResponsiveRow(container, controls, cards, options = {}) {
    const featured = !options.cardSelector;
    const sliderClass = featured ? 'is-responsive-carousel' : 'is-responsive-card-slider';
    const enabled = () => container.classList.contains(sliderClass);
    const initialize = setupCarousel(container, controls, {
        autoplay: false,
        finite: true,
        initialIndex: Math.floor((cards.length - 1) / 2),
        indicators: true,
        enabled,
        cardSelector: options.cardSelector,
        regionLabel: options.regionLabel
    });
    // The featured set is either one complete three-card row or a slider. At
    // medium widths the slider shows two cards; compact screens show one. A
    // folded or segmented viewport also uses the slider even when its combined
    // width exceeds the normal breakpoint, because each half is still narrow.
    const carouselConstraints = [
        window.matchMedia('(max-width: 1080px)'),
        window.matchMedia('(device-posture: folded)'),
        window.matchMedia('(horizontal-viewport-segments: 2)')
    ];
    // Autoplay steps through the dots rather than reaching into setupCarousel,
    // which the archive rings share: a dot already animates to its card, and
    // back round to the first, without the nudge an arrow press plays.
    const indicators = container.nextElementSibling?.classList.contains('carousel-indicators')
        ? container.nextElementSibling
        : null;
    const autoplay = setupSliderAutoplay({
        areas: [controls, container, indicators].filter(Boolean),
        track: container,
        isActive: enabled,
        advance: () => {
            const dots = [...(indicators?.children || [])];
            if (!dots.length) return;
            const active = dots.findIndex(dot => dot.classList.contains('is-active'));
            dots[(active + 1) % dots.length].click();
        }
    });
    // Two cards fit side by side at two-up, so a slider of two is one only where
    // a phone shows a card at a time; otherwise its arrows would move nothing.
    const oneUp = window.matchMedia('(max-width: 639px)');
    const updateLayout = () => {
        const useCarousel = carouselConstraints.some(constraint => constraint.matches)
            && (cards.length > 2 || oneUp.matches);
        container.classList.toggle(sliderClass, useCarousel);
        if (featured) {
            container.classList.toggle('project-carousel', useCarousel);
        } else {
            container.parentElement?.classList.toggle('has-responsive-card-slider', useCarousel);
            indicators.classList.toggle('is-active', useCarousel);
            if (useCarousel) {
                container.setAttribute('role', 'region');
                container.setAttribute('aria-roledescription', 'carousel');
                container.setAttribute('aria-label', options.regionLabel);
            } else {
                container.removeAttribute('role');
                container.removeAttribute('aria-roledescription');
                container.removeAttribute('aria-label');
            }
        }
        controls.classList.toggle('is-active', useCarousel);
        initialize();
        autoplay.sync();
    };
    carouselConstraints.forEach(constraint => constraint.addEventListener?.('change', updateLayout));
    if (cards.length === 2) oneUp.addEventListener?.('change', updateLayout);
    const layoutObserver = new ResizeObserver(() => window.requestAnimationFrame(updateLayout));
    layoutObserver.observe(container);
    // Settle the first layout synchronously. Deferring it to rAF meant a page
    // opened in a background tab -- where rAF never fires until it is focused --
    // sat on the wrong tier until the visitor looked at it.
    updateLayout();
}

function buildProjectCardSummary(project) {
    const summary = project.cardSummary
        || project.summary
        || project.overview?.result
        || project.sections?.[0]?.body
        || 'Open the project to see the design and build details.';
    return String(summary).trim();
}

// A card in a collection nobody has opened yet holds its picture's address
// aside (data-src, data-srcset) until the collection is opened. Lazy loading
// alone did not hold it back: every card picture in every collection was
// fetched within a moment of the page loading -- twenty-five pictures, a
// megabyte and a half or more of a first visit -- for cards that sat in
// closed rows, and the card's picture box keeps its height either way.
function showDeferredPictures(root) {
    root.querySelectorAll('img[data-src]').forEach(image => {
        // All at once, as they always arrived: a ring turns its cards in from
        // places the browser never sees coming, and a lazy picture there
        // would be seen loading as it came round.
        image.loading = 'eager';
        // srcset first, so the browser picks one file rather than two.
        if (image.dataset.srcset) image.srcset = image.dataset.srcset;
        image.src = image.dataset.src;
        image.removeAttribute('data-src');
        image.removeAttribute('data-srcset');
    });
}

function createProjectCard(project, options = {}) {
    const card = document.createElement('article');
    card.className = 'project-card';
    card.dataset.projectId = project.id;
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    card.setAttribute('aria-label', `View ${project.title} details`);
    const text = escapeAttribute;
    const isCertificate = project.imagePresentation === 'certificate';
    // See showDeferredPictures.
    const sourceAttribute = options.deferImage ? 'data-src' : 'src';
    // A card draws into roughly 440 CSS px, so most screens want the 900px
    // variant rather than the full-size file the modal uses.
    const cardSrcset = project.imageSrcset
        ? ` ${options.deferImage ? 'data-srcset' : 'srcset'}="${text(project.imageSrcset)}" sizes="${CARD_IMAGE_SIZES}"`
        : '';
    const cardMedia = project.image
        ? `<img ${sourceAttribute}="${text(project.image)}"${cardSrcset} alt="${text(describeImage(project))}" class="project-image${isCertificate ? ' is-certificate-thumbnail' : ''}" loading="lazy" decoding="async"${project.motionImage ? ` data-motion-src="${text(project.motionImage)}" data-motion-alt="${text(describeImage(project, 'motion'))}" data-still-alt="${text(describeImage(project))}" data-still-srcset="${text(project.imageSrcset)}"` : ''}>`
        : `<div class="media-placeholder card-media-placeholder"><i class="fa-solid fa-film" aria-hidden="true"></i><span>Preview coming soon</span></div>`;
    const projectPeriod = project.period
        ? `<div class="project-period"><i class="fa-regular fa-calendar" aria-hidden="true"></i>${text(project.period)}</div>`
        : '';
    const cardDescription = buildProjectCardSummary(project);
    card.innerHTML = `<div class="project-image-wrapper">${cardMedia}<span class="project-category-badge">${text(project.category)}</span></div><div class="project-info"><div class="project-heading"><h3 class="project-title">${text(project.title)}</h3>${projectPeriod}</div><div class="project-copy"><p class="project-summary">${text(cardDescription)}</p></div><div class="project-tags">${(project.tags || []).map(tag => `<span class="tag">${text(tag)}</span>`).join('')}</div><div class="project-action-links">${buildLinkButtons(project.links, project.title)}</div></div>`;
    const motionImage = card.querySelector('[data-motion-src]');
    const showMotion = () => {
        if (motionImage.classList.contains('is-motion-active')) return;
        // srcset outranks src, so it has to go before the animation can show.
        motionImage.removeAttribute('data-src');
        motionImage.removeAttribute('data-srcset');
        motionImage.removeAttribute('srcset');
        motionImage.removeAttribute('sizes');
        motionImage.src = motionImage.dataset.motionSrc;
        // The picture changes, so the description has to change with it.
        motionImage.alt = motionImage.dataset.motionAlt || motionImage.alt;
        motionImage.classList.add('is-motion-active');
    };
    const showStill = () => {
        if (!motionImage.classList.contains('is-motion-active')) return;
        motionImage.src = project.image;
        if (motionImage.dataset.stillSrcset) {
            motionImage.setAttribute('srcset', motionImage.dataset.stillSrcset);
            motionImage.setAttribute('sizes', CARD_IMAGE_SIZES);
        }
        motionImage.alt = motionImage.dataset.stillAlt || motionImage.alt;
        motionImage.classList.remove('is-motion-active');
    };
    if (motionImage) {
        // A card plays its animation as its cover whenever it is near
        // the screen, and goes back to the still once it is scrolled well away,
        // so the animation only costs frames while someone could see it.
        motionImage.classList.add('is-motion-autoplay');
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
        let near = false;
        const sync = () => (near && !reducedMotion.matches ? showMotion() : showStill());
        new IntersectionObserver(entries => {
            near = entries[entries.length - 1].isIntersecting;
            sync();
        }, { rootMargin: '200px 0px' }).observe(card);
        reducedMotion.addEventListener?.('change', sync);
    }
    card._openProject = opener => openModal(project, opener);
    card.addEventListener('click', event => { if (!event.target.closest('a')) card._openProject(card); });
    card.addEventListener('keydown', event => {
        if (event.target !== card || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault();
        card._openProject(card);
    });
    return card;
}

function renderProjectCollections(collections, projects) {
    const container = document.getElementById('project-collections');
    container.innerHTML = '';
    collections.forEach((collection, index) => {
        const group = document.createElement('section');
        group.className = 'project-collection';
        group.id = collection.id || collection.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
        const collectionProjects = projects
            .filter(project => collection.categories.includes(project.category)
                || project.additionalCategories?.some(category => collection.categories.includes(category)))
            .sort((first, second) => (first.collectionOrder ?? Number.MAX_SAFE_INTEGER) - (second.collectionOrder ?? Number.MAX_SAFE_INTEGER));
        // A row's standing invitation: how much is behind it, and that it
        // opens. The count is the reason to follow the instruction, so the two
        // are one phrase rather than a label with a separate nudge beside it.
        // The verb turns over with the row, so the words never contradict the
        // arrow next to them or the state the button reports to a reader.
        //
        // Not every collection holds projects: the archive also carries awards
        // and classes, and a row that called those projects would be naming
        // its own contents wrongly. A collection says what it holds with
        // `itemNoun`, and gives `itemNounPlural` as well where the plural is
        // not just an -s away -- "classes", not "classs".
        const nounSingular = collection.itemNoun || 'project';
        const nounPlural = collection.itemNounPlural || `${nounSingular}s`;
        const countLabel = `${collectionProjects.length} ${collectionProjects.length === 1 ? nounSingular : nounPlural}`;
        const cueWords = (pageWords.folderCue || '{count}').replace('{count}', countLabel);
        const cueMarkup = collectionProjects.length
            ? `<span class="collection-cue"><span class="words">${escapeAttribute(cueWords)}</span></span>`
            : '';
        group.innerHTML = `<button class="collection-toggle" aria-expanded="false"><span class="collection-index"><span class="words">${String(index + 1).padStart(2, '0')}</span></span><span class="collection-copy"><strong><span class="words">${escapeAttribute(collection.title)}</span></strong>${collection.summary ? `<small><span class="words">${escapeAttribute(collection.summary)}</span></small>` : ''}${cueMarkup}</span><i class="fa-solid fa-arrow-down" aria-hidden="true"></i></button><div class="collection-content" hidden></div>`;
        const content = group.querySelector('.collection-content');
        const gallery = document.createElement('div');
        const useCarousel = collection.carousel !== false && collectionProjects.length > 3;
        gallery.className = useCarousel ? 'project-carousel circular-project-carousel' : 'project-grid compact-project-grid';
        collectionProjects.forEach(project => gallery.appendChild(createProjectCard(project, { deferImage: true })));
        content.appendChild(gallery);
        let initializeCarousel = () => {};
        if (useCarousel) {
            const controls = document.createElement('div');
            controls.className = 'carousel-controls';
            controls.innerHTML = `<div><button class="carousel-arrow carousel-prev" aria-label="Previous project">${CAROUSEL_CHEVRON_LEFT}</button><button class="carousel-arrow carousel-next" aria-label="Next project">${CAROUSEL_CHEVRON_RIGHT}</button></div>`;
            content.prepend(controls);
            initializeCarousel = setupCarousel(gallery, controls, { autoplay: true, ring: true });
        }
        const toggle = group.querySelector('.collection-toggle');
        const cue = group.querySelector('.collection-cue');
        toggle.addEventListener('click', () => {
            const opening = toggle.getAttribute('aria-expanded') !== 'true';
            toggle.setAttribute('aria-expanded', String(opening));
            if (cue) cue.textContent = `${opening ? 'Hide' : 'View'} ${countLabel}`;
            content.hidden = !opening;
            if (opening) showDeferredPictures(content);
            // Said once the page has changed height: the card fit measures the
            // cards then if none was on show to measure before
            // (setupProjectCardFit).
            const announceGrowth = () => document.dispatchEvent(new Event('portfolio:content-shifted'));
            // A carousel sets its own height when it initialises, so on the way
            // open the document is not finished growing until that has run.
            if (opening) {
                window.requestAnimationFrame(() => {
                    initializeCarousel();
                    announceGrowth();
                });
            } else announceGrowth();
        });
        container.appendChild(group);
    });
    // Every card is on the page now, featured and archive alike.
    setupProjectCardFit();
}

// Cards grow to hold the longest front description -- up to their tier
// height, or past it where there is room -- but never past the room the
// window has under the bar (see "Project cards fit the window" in
// portfolio.css): a short window gets a card that fits it, and a description
// that still runs long fades out at the card's foot. How much room a
// description needs depends on how the text wraps at the width a card gets
// right now, so it is measured rather than guessed -- every card laid out once
// off screen, tall enough that its picture sits at full size, and the tallest
// need wins.
const CARD_IMAGE_SHARE = .36; // keep in step with --card-image-height

function setupProjectCardFit() {
    let timer = 0;
    const schedule = () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(measure, 150);
    };
    const measure = () => {
        const cards = [...document.querySelectorAll('.project-card:not(.carousel-clone)')];
        const sample = cards.find(card => card.offsetWidth > 0);
        // No card on show yet (no featured projects, every folder shut): measured
        // when a folder opens instead.
        if (!sample) {
            document.addEventListener('portfolio:content-shifted', schedule, { once: true });
            return;
        }
        const probe = document.createElement('div');
        probe.setAttribute('aria-hidden', 'true');
        probe.style.cssText = `position:absolute;left:-10000px;top:0;width:${sample.offsetWidth}px;visibility:hidden;pointer-events:none;`;
        const seen = new Set();
        cards.forEach(card => {
            const key = card.querySelector('.project-title')?.textContent;
            if (!key || seen.has(key)) return;
            seen.add(key);
            const clone = card.cloneNode(true);
            // Only the writing's size matters here; the pictures need not load again.
            clone.querySelectorAll('img').forEach(image => {
                image.removeAttribute('srcset');
                image.removeAttribute('src');
            });
            // The clone's own card height, not the page's: the picture is a
            // share of whichever is in force, and at 2000px that share is past
            // the tier cap, so the picture reads back at its full size.
            clone.style.setProperty('--card-height', '2000px');
            probe.appendChild(clone);
        });
        document.body.appendChild(probe);
        let need = 0;
        probe.querySelectorAll('.project-card').forEach(clone => {
            const info = clone.querySelector('.project-info');
            const copy = clone.querySelector('.project-copy');
            const summary = clone.querySelector('.project-summary');
            if (!info || !copy || !summary) return;
            // The text column with its description given exactly the room it
            // takes. scrollHeight rather than offsetHeight: the leading trim
            // hangs the last line box -- descenders included -- below the
            // paragraph's own box, and that has to fit too.
            const text = info.clientHeight - copy.clientHeight + summary.scrollHeight + 1;
            const pictureCap = clone.querySelector('.project-image-wrapper')?.offsetHeight || 0;
            const byShare = text / (1 - CARD_IMAGE_SHARE);
            need = Math.max(need, byShare * CARD_IMAGE_SHARE <= pictureCap ? byShare : pictureCap + text);
        });
        probe.remove();
        // A few pixels of slack for the sub-pixel rounding between the column
        // measured here and the one the card really gets. On the section that
        // holds the cards: on the root, it restyled and laid out the whole page
        // again for what only a project card reads.
        if (need) document.getElementById('projects').style.setProperty('--card-content-height', `${Math.ceil(need) + 6}px`);
    };
    measure();
    // Again once the type has arrived, if it had not when that was measured
    // (laying the cards out above is what asks for any face not loaded yet).
    // With it already loaded, as on any visit but the first, the same cards were
    // measured a second time to the same answer: a tenth of a second on a slow
    // laptop, all in one task.
    if (document.fonts?.status === 'loading') document.fonts.ready.then(schedule);
    // Again when the writing could wrap differently: a new width, or a window
    // crossing a height at which the stylesheet sets the cards' type smaller. A
    // phone's toolbar sliding in and out is neither, and every card was laid out
    // again for it.
    const shortWindows = ['(max-height: 820px)', '(max-height: 420px)'].map(query => window.matchMedia(query));
    const shape = () => `${window.innerWidth}:${shortWindows.map(query => query.matches).join()}`;
    let measuredShape = shape();
    window.addEventListener('resize', () => {
        if (shape() === measuredShape) return;
        measuredShape = shape();
        schedule();
    }, { passive: true });
}

function setupCarousel(carousel, controls, options = {}) {
    const settings = options;
    const cardSelector = settings.cardSelector || '.project-card';
    const originalCards = [...carousel.querySelectorAll(cardSelector)];
    if (originalCards.length < 2) return () => {};
    const visibleRingRadius = settings.ring && originalCards.length === 4 ? 1.05 : 2.05;
    const cloneCount = settings.finite ? 0 : Math.min(settings.ring ? 3 : 2, originalCards.length);
    const isEnabled = () => typeof settings.enabled !== 'function' || settings.enabled();
    originalCards.forEach((card, index) => { card.dataset.carouselIndex = String(index); });
    const beforeClones = document.createDocumentFragment();
    const prepareClone = card => {
        const clone = card.cloneNode(true);
        clone.classList.add('carousel-clone');
        // A clone taken while the original is under the cursor would carry that
        // moment with it for good: the clone never receives the pointerup that
        // ends a press, and it is pointer-events: none, so nothing would ever
        // clear it.
        clone.classList.remove('is-pressed');
        clone.setAttribute('aria-hidden', 'true');
        clone.removeAttribute('tabindex');
        clone.querySelectorAll('img').forEach(image => {
            image.loading = 'eager';
            image.decoding = 'async';
        });
        clone.querySelectorAll('a, button, [tabindex]').forEach(item => item.setAttribute('tabindex', '-1'));
        return clone;
    };
    if (cloneCount > 0) {
        originalCards.slice(-cloneCount).forEach(card => {
            beforeClones.appendChild(prepareClone(card));
        });
        carousel.prepend(beforeClones);
        originalCards.slice(0, cloneCount).forEach(card => {
            carousel.appendChild(prepareClone(card));
        });
    }
    let currentIndex = 0;
    let currentPhysicalIndex = cloneCount;
    let autoplayTimer;
    let scrollAnimation;
    let snapTimer;
    let resizeFrame;
    let initialized = false;
    let isAnimating = false;
    let carouselVisible = true;
    let carouselHovered = false;
    let carouselFocused = false;
    let manualPauseUntil = 0;
    let interactionActive = false;
    let glide = null;
    const cancelTurn = () => {
        window.cancelAnimationFrame(scrollAnimation);
        glide = null;
    };
    let dragPointerId = null;
    let dragStartX = 0;
    let dragStartY = 0;
    let dragStartScrollLeft = 0;
    let dragCycle = null;
    let interruptedTurn = false;
    let swipeTurn = false;
    let centerAfterModal = false;
    let dragLastX = 0;
    let dragLastAt = 0;
    let dragSpeed = 0;
    let dragDirection = null;
    let suppressSwipeClick = false;
    let suppressSnapUntil = 0;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const autoplayEnabled = () => settings.autoplay && !reducedMotion.matches;
    const indicators = settings.indicators ? document.createElement('div') : null;
    const cards = [...carousel.querySelectorAll(cardSelector)];
    const previous = controls.querySelector('.carousel-prev');
    const next = controls.querySelector('.carousel-next');

    if (indicators) {
        indicators.className = 'carousel-indicators';
        if (settings.regionLabel) indicators.classList.add('responsive-card-slider-indicators');
        indicators.setAttribute('aria-label', 'Choose ' + (settings.regionLabel || 'a featured project'));
        originalCards.forEach((_, index) => {
            const dot = document.createElement('button');
            dot.type = 'button';
            dot.className = 'carousel-indicator';
            dot.setAttribute('aria-label', `Show ${settings.regionLabel || 'featured project'} ${index + 1}`);
            indicators.appendChild(dot);
        });
        carousel.after(indicators);
    }

    const getMetrics = () => {
        const card = originalCards[0];
        if (!card) return null;
        const gap = Number.parseFloat(getComputedStyle(carousel).gap) || 0;
        const cardWidth = card.offsetWidth;
        const distance = cardWidth + gap;
        return { cardWidth, gap, distance, lastIndex: originalCards.length - 1 };
    };

    const getTargetForPhysicalIndex = physicalIndex => {
        const card = cards[Math.max(0, Math.min(physicalIndex, cards.length - 1))];
        if (!card) return 0;
        const left = centeredCardOffset(carousel, card);
        return settings.finite ? Math.max(0, Math.min(left, carousel.scrollWidth - carousel.clientWidth)) : left;
    };

    const getNearestPhysicalIndex = () => nearestCardIndex(carousel, cards);

    const setInternalScrollPosition = left => {
        suppressSnapUntil = performance.now() + 180;
        carousel.scrollLeft = left;
    };

    const updateIndicators = () => {
        if (indicators) {
            [...indicators.children].forEach((indicator, index) => {
                const active = index === currentIndex;
                indicator.classList.toggle('is-active', active);
                if (active) indicator.setAttribute('aria-current', 'true');
                else indicator.removeAttribute('aria-current');
            });
        }
        if (settings.finite) {
            // Disabling the arrow that has the keyboard's focus would drop the
            // focus to the page; the other arrow takes it.
            const focused = document.activeElement;
            previous.disabled = currentIndex <= 0;
            next.disabled = currentIndex >= originalCards.length - 1;
            if (focused === previous && previous.disabled && !next.disabled) next.focus();
            else if (focused === next && next.disabled && !previous.disabled) previous.focus();
        }
    };

    // How much of a card is left as it goes round the edge of the ring.
    const ringFade = position => {
        const fadeStart = Math.max(0, visibleRingRadius - .05);
        const fadeEnd = visibleRingRadius + .75;
        const fadeProgress = Math.min(Math.max((Math.abs(position) - fadeStart) / (fadeEnd - fadeStart), 0), 1);
        return 1 - (fadeProgress * fadeProgress * (3 - 2 * fadeProgress));
    };
    // The cards too far round for anything of them to show (updateCardDepth).
    const RING_PARKED_FADE = .0125;
    const ringParked = new WeakSet();
    const clearCardDepth = () => {
        cards.forEach(card => {
            ringParked.delete(card);
            [
                '--carousel-ring-x',
                '--carousel-ring-y',
                '--carousel-ring-z',
                '--carousel-ring-rotate',
                '--carousel-ring-scale',
                '--carousel-ring-opacity'
            ].forEach(property => card.style.removeProperty(property));
            card.style.removeProperty('z-index');
            card.style.removeProperty('pointer-events');
            card.classList.remove('is-carousel-active');
        });
    };

    // How far in a card sits, and how close it stands to the next, by how many
    // places round the ring it is.
    const scaleAt = value => value <= 1
        ? 1 - value * .08
        : Math.max(.38, .92 - (value - 1) * .28);
    const spacingScaleAt = value => {
        if (value <= 1) return 1 - value * .08;
        if (value <= 2) return .92 - (value - 1) * .56;
        return Math.max(0, .36 - (value - 2) * .36);
    };
    const updateCardDepth = () => {
        if (settings.cardSelector) return;
        if (!isEnabled()) {
            clearCardDepth();
            return;
        }
        const metrics = getMetrics();
        if (!metrics) return;
        const carouselCenter = carousel.scrollLeft + carousel.clientWidth / 2;
        // In Low a ring lies flat and nothing reads where it would place a card
        // (portfolio.css): every write below would only have the browser work
        // the card's style out afresh, for nothing, and on a slow machine that
        // was most of what a turn cost. All that shows is which card is in front.
        if (settings.ring && document.documentElement.dataset.effects === 'none') {
            // Every place read first, then every class written: read and written by
            // turns, a change of the card in front had the browser work the style
            // out again part-way through.
            const depths = cards.map(card => Math.abs(card.offsetLeft + card.offsetWidth / 2 - carouselCenter) / metrics.distance);
            cards.forEach((card, index) => card.classList.toggle('is-carousel-active', depths[index] < .18));
            return;
        }
        const cardStates = cards.map(card => {
            const cardCenter = card.offsetLeft + card.offsetWidth / 2;
            const rawPosition = (cardCenter - carouselCenter) / metrics.distance;
            const position = settings.ring ? rawPosition : Math.max(-2.25, Math.min(2.25, rawPosition));
            return { card, position };
        });
        cardStates.forEach(state => {
            const { card, position } = state;
            const depth = Math.min(Math.abs(position), 1.65);
            // A card round the back of the ring stays where it is until it
            // comes round. A ring of sixteen wrote its cards' places on all
            // twenty-two of them, clones included, on every frame of a turn,
            // and each write has the browser work out that card's style afresh,
            // for a place at no opacity at all. Once its opacity is written as
            // none, nothing else about it can show. Not in High, measured:
            // there the page gives up what it saves here, and more, on the
            // graphics process (cycle 32).
            if (settings.ring && document.documentElement.dataset.effects !== 'high'
                && ringFade(position) <= RING_PARKED_FADE) {
                if (ringParked.has(card)) return;
                ringParked.add(card);
            } else ringParked.delete(card);
            if (settings.ring) {
                const rawAbsolutePosition = Math.abs(position);
                const absolutePosition = Math.min(rawAbsolutePosition, 3);
                const direction = Math.sign(position);
                const ringScale = scaleAt(absolutePosition);
                const wholeSteps = Math.floor(absolutePosition);
                let targetMagnitude = 0;
                for (let step = 0; step < wholeSteps; step += 1) {
                    targetMagnitude += metrics.cardWidth * (spacingScaleAt(step) + spacingScaleAt(step + 1)) / 2 + metrics.gap;
                }
                const remainingStep = absolutePosition - wholeSteps;
                if (remainingStep > 0 && wholeSteps < 3) {
                    // Integrate just the part of the gap already travelled so
                    // lateral speed stays continuous as a card passes a stop.
                    targetMagnitude += remainingStep * (
                        metrics.cardWidth * (spacingScaleAt(wholeSteps) + spacingScaleAt(absolutePosition)) / 2 + metrics.gap
                    );
                }
                const targetX = direction * targetMagnitude;
                const naturalX = position * metrics.distance;
                const rotationMagnitude = absolutePosition <= 1
                    ? absolutePosition * 11
                    : 11 + (absolutePosition - 1) * 22;
                const circleRotation = direction * rotationMagnitude;
                const ringDepth = absolutePosition <= 1
                    ? absolutePosition * 88
                    : 88 + (absolutePosition - 1) * 132;
                const visibleOpacity = absolutePosition <= 1
                    ? .98 - absolutePosition * .16
                    : Math.max(.4, .82 - (absolutePosition - 1) * .22);
                const circleOpacity = ringParked.has(card) ? 0 : visibleOpacity * ringFade(position);
                card.style.setProperty('--carousel-ring-x', `${(targetX - naturalX).toFixed(2)}px`);
                card.style.setProperty('--carousel-ring-y', `${Math.min(absolutePosition * 18, 46).toFixed(2)}px`);
                card.style.setProperty('--carousel-ring-z', `${(-ringDepth).toFixed(2)}px`);
                card.style.setProperty('--carousel-ring-rotate', `${circleRotation.toFixed(2)}deg`);
                card.style.setProperty('--carousel-ring-scale', ringScale.toFixed(3));
                card.style.setProperty('--carousel-ring-opacity', circleOpacity.toFixed(3));
                card.style.zIndex = String(Math.round(90 - absolutePosition * 30));
                // Anything the visitor can actually see on the ring answers the
                // pointer: the two outermost cards lean and light up like the
                // three in front of them, and a click on one walks the ring
                // round to it. Only the cards fading out past the edge are shut
                // off, so a card that is barely a ghost cannot take a click
                // meant for the one in front of it.
                card.style.pointerEvents = circleOpacity > .2 ? 'auto' : 'none';
            } else {
                card.style.zIndex = String(10 - Math.round(depth * 3));
                card.style.pointerEvents = Math.abs(position) < 1.25 ? 'auto' : 'none';
            }
            card.classList.toggle('is-carousel-active', depth < .18);
        });
    };

    const initialize = () => {
        if (!isEnabled()) {
            cancelTurn();
            // The same as a slider that has never been one: nothing to scroll back.
            if (initialized) setInternalScrollPosition(0);
            initialized = false;
            isAnimating = false;
            currentIndex = 0;
            currentPhysicalIndex = cloneCount;
            clearCardDepth();
            updateIndicators();
            return;
        }
        const metrics = getMetrics();
        if (!metrics || metrics.distance <= 0) return;
        cancelTurn();
        if (!initialized) currentIndex = settings.initialIndex ?? 0;
        currentPhysicalIndex = cloneCount + currentIndex;
        setInternalScrollPosition(getTargetForPhysicalIndex(currentPhysicalIndex));
        initialized = true;
        isAnimating = false;
        updateCardDepth();
        updateIndicators();
    };

    const setCardIndex = physicalIndex => {
        currentPhysicalIndex = physicalIndex;
        currentIndex = settings.finite
            ? Math.max(0, Math.min(physicalIndex, originalCards.length - 1))
            : ((physicalIndex - cloneCount) % originalCards.length + originalCards.length) % originalCards.length;
        updateIndicators();
    };
    const syncIndexToNearestCard = () => setCardIndex(getNearestPhysicalIndex());

    const stopAndCenterCurrentMotion = () => {
        cancelTurn();
        if (isAnimating) {
            isAnimating = false;
            syncIndexToNearestCard();
        }
        if (!getMetrics()) return;
        currentPhysicalIndex = cloneCount + currentIndex;
        setInternalScrollPosition(getTargetForPhysicalIndex(currentPhysicalIndex));
        updateCardDepth();
        updateIndicators();
    };

    // The index can be several steps ahead during rapid swipes. Let the
    // destination run past the clones and wrap only the displayed position,
    // just as we do when dragging a card across the end of the ring.
    const measureCycle = () => {
        if (!cloneCount) return null;
        const first = getTargetForPhysicalIndex(cloneCount);
        const pitch = getTargetForPhysicalIndex(cloneCount + 1) - first;
        const width = getTargetForPhysicalIndex(cloneCount + originalCards.length) - first;
        return width > 0 ? { start: first - pitch / 2, width } : null;
    };
    const cycleTurns = (left, cycle) => Math.floor((left - cycle.start) / cycle.width);

    const snapToNearestCard = () => {
        if (getMetrics()) settleOnCard(getNearestPhysicalIndex());
    };

    const settleOnCard = (physicalIndex, releaseSpeed = null) => {
        cancelTurn();
        setCardIndex(physicalIndex);
        swipeTurn = releaseSpeed !== null;
        const cycle = measureCycle();
        const originalIndex = cloneCount + currentIndex;
        const turns = (physicalIndex - originalIndex) / originalCards.length;
        const target = getTargetForPhysicalIndex(originalIndex) + turns * (cycle?.width || 0);
        const start = carousel.scrollLeft;
        const change = target - start;
        const finishTurn = () => {
            isAnimating = false;
            currentPhysicalIndex = originalIndex;
            setInternalScrollPosition(getTargetForPhysicalIndex(originalIndex));
        };
        // Nowhere to go -- a press or an upward drag that ended where it began:
        // the cards are placed once, not on every frame of a turn that goes
        // nowhere.
        if (Math.abs(change) < 1) {
            finishTurn();
            updateCardDepth();
            return;
        }
        // Continue with the release velocity and land with zero velocity.
        // Bound the initial slope so the card cannot overshoot or bounce.
        const baseDuration = swipeTurn ? Math.min(380, 195 + Math.abs(change) * .34) : 310;
        const slope = Math.max(0, Math.min(3, (releaseSpeed || 0) * baseDuration / change));
        let animationProgress = reducedMotion.matches ? 1 : 0;
        let lastFrameAt = performance.now();
        isAnimating = true;
        const frame = now => {
            if (reducedMotion.matches) animationProgress = 1;
            else {
                const frameTime = Math.min(Math.max(now - lastFrameAt, 0), 64);
                animationProgress = Math.min(animationProgress + (frameTime / baseDuration), 1);
                lastFrameAt = now;
            }
            const progress = animationProgress;
            const eased = progress * progress * (3 - 2 * progress)
                + slope * progress * (1 - progress) ** 2;
            if (progress < 1) {
                let left = start + change * eased;
                if (cycle) {
                    const crossed = cycleTurns(left, cycle);
                    left -= crossed * cycle.width;
                    currentPhysicalIndex = physicalIndex - crossed * originalCards.length;
                }
                carousel.scrollLeft = left;
                scrollAnimation = window.requestAnimationFrame(frame);
            } else {
                finishTurn();
            }
            updateCardDepth();
        };
        scrollAnimation = window.requestAnimationFrame(frame);
    };
    const move = (step, button) => {
        if (!isEnabled()) return;
        if (!initialized) initialize();
        if (button) {
            controls.querySelectorAll('.carousel-arrow').forEach(arrow => arrow.classList.remove('is-nudging'));
            void button.offsetWidth;
            button.classList.add('is-nudging');
        }
        const metrics = getMetrics();
        if (!metrics || metrics.lastIndex <= 0) return;
        if (glide) syncIndexToNearestCard();
        const destination = settings.finite
            ? Math.max(0, Math.min(currentIndex + step, metrics.lastIndex))
            : currentPhysicalIndex + step;
        // An outward swipe at either end must let the previous move finish.
        if (settings.finite && destination === currentIndex) return;
        settleOnCard(destination);
    };
    const scheduleAutoplay = () => {
        window.clearTimeout(autoplayTimer);
        const modalOpen = document.getElementById('project-modal')?.classList.contains('active');
        if (!isEnabled() || !autoplayEnabled() || !carouselVisible || interactionActive || carouselHovered || carouselFocused || document.hidden || modalOpen) return;
        const waitForInteraction = Math.max(manualPauseUntil - Date.now(), 0);
        autoplayTimer = window.setTimeout(() => {
            const projectOpen = document.getElementById('project-modal')?.classList.contains('active');
            if (!interactionActive && !carouselHovered && !carouselFocused && !document.hidden && !projectOpen && !carousel.closest('[hidden]') && Date.now() >= manualPauseUntil) move(1);
            scheduleAutoplay();
        }, Math.max(5500, waitForInteraction));
    };
    const cancelAutoplay = () => {
        window.clearTimeout(autoplayTimer);
    };
    const pauseAfterInteraction = (delay = 9000) => {
        manualPauseUntil = Date.now() + delay;
        cancelAutoplay();
        scheduleAutoplay();
    };
    previous.addEventListener('pointerdown', () => {
        pauseAfterInteraction();
    });
    next.addEventListener('pointerdown', () => {
        pauseAfterInteraction();
    });
    previous.addEventListener('click', () => {
        move(-1, previous);
        pauseAfterInteraction();
    });
    next.addEventListener('click', () => {
        move(1, next);
        pauseAfterInteraction();
    });
    // showProject turns the ring to a card from outside it.
    carousel._showCard = index => {
        if (!isEnabled()) return;
        // A slow first opening gets here before the ring is set up, which would then send it back to the first card.
        if (!initialized) initialize();
        settleOnCard(cloneCount + index);
        pauseAfterInteraction();
    };
    indicators?.querySelectorAll('.carousel-indicator').forEach((indicator, targetIndex) => {
        indicator.addEventListener('click', () => {
            if (!isEnabled()) return;
            settleOnCard(cloneCount + targetIndex);
            pauseAfterInteraction();
        });
    });
    carousel.addEventListener('pointerdown', event => {
        if (!isEnabled()) return;
        if (!event.isPrimary) {
            if (event.pointerType === 'touch' && interactionActive) finishDrag({type:'pointercancel'});
            return;
        }
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        interactionActive = true;
        dragPointerId = event.pointerId;
        cancelAutoplay();
        // A new press is a new gesture even if the last swipe produced no click.
        suppressSwipeClick = false;
        interruptedTurn = isAnimating;
        // Stop where it stands. Re-centring here slid the card out from under
        // the cursor between press and release, so the click landed on the
        // track instead of on a card and the first press appeared to do
        // nothing -- worst on the outermost cards, which are the narrowest.
        cancelTurn();
        if (isAnimating) {
            isAnimating = false;
            // Keep a committed swipe's destination even before the halfway
            // point. The drag itself still starts exactly where we stopped.
            if (!swipeTurn) syncIndexToNearestCard();
        }
        dragStartX = event.clientX;
        dragStartY = event.clientY;
        dragLastX = event.clientX;
        dragLastAt = event.timeStamp;
        dragSpeed = 0;
        dragStartScrollLeft = carousel.scrollLeft;
        dragCycle = null;
        dragDirection = null;
    }, { passive: true });
    carousel.addEventListener('pointermove', event => {
        if (!interactionActive || event.pointerId !== dragPointerId) return;
        const horizontalDistance = event.clientX - dragStartX;
        const verticalDistance = event.clientY - dragStartY;
        dragSpeed = (dragLastX - event.clientX) / Math.max(1, event.timeStamp - dragLastAt);
        dragLastAt = event.timeStamp;
        dragLastX = event.clientX;
        if (!dragDirection && Math.hypot(horizontalDistance, verticalDistance) > 8) {
            dragDirection = Math.abs(horizontalDistance) > Math.abs(verticalDistance) * 1.12
                ? 'horizontal'
                : 'vertical';
            // A pointer released between the press and this decision no longer
            // exists to capture, and the throw would take the rest of the drag
            // handler with it.
            if (dragDirection === 'horizontal') {
                dragCycle = measureCycle();
                try { carousel.setPointerCapture?.(event.pointerId); } catch { /* gone already */ }
                // Only now: a press, or the start of a scroll up the page, is no drag.
                carousel.classList.add('is-dragging');
            }
        }
        if (dragDirection === 'horizontal') {
            event.preventDefault();
            suppressSwipeClick = true;
            manualPauseUntil = Date.now() + 9000;
            let left = dragStartScrollLeft - horizontalDistance;
            if (dragCycle) {
                // Keep the grabbed card under the finger while crossing the seam.
                // Move the drag anchor and pending index by the same whole turn.
                const turns = cycleTurns(left, dragCycle);
                const shift = turns * dragCycle.width;
                left -= shift;
                dragStartScrollLeft -= shift;
                currentPhysicalIndex -= turns * originalCards.length;
            }
            carousel.scrollTo({ left, behavior: 'auto' });
            updateCardDepth();
        }
    }, { passive: false });
    // A phone reads a finger's first few pixels before any pointermove has
    // decided the direction, and if it takes the gesture for itself it cancels
    // the pointer: the card jolted and snapped back. So a touch that is going
    // more sideways than up or down is held back from the browser from its
    // first move, and the swipe stays the track's; mostly vertical is still
    // the page scrolling.
    let touchStartX = 0;
    let touchStartY = 0;
    carousel.addEventListener('touchstart', event => {
        const touch = event.touches[0];
        if (!touch || event.touches.length > 1) return;
        touchStartX = touch.clientX;
        touchStartY = touch.clientY;
    }, { passive: true });
    const guardTouchSwipe = event => {
        if (!interactionActive || event.touches.length > 1 || !event.cancelable) return;
        if (dragDirection === 'vertical') return;
        const touch = event.touches[0];
        const dx = Math.abs(touch.clientX - touchStartX);
        const dy = Math.abs(touch.clientY - touchStartY);
        if (dragDirection === 'horizontal' || dx > dy) event.preventDefault();
    };
    const finishDrag = event => {
        if (!interactionActive || (event.pointerId !== undefined && event.pointerId !== dragPointerId)) return;
        const horizontalDistance = (event.type === 'pointerup' ? event.clientX : dragLastX) - dragStartX;
        interactionActive = false;
        carousel.classList.remove('is-dragging');
        if (dragPointerId !== null && carousel.hasPointerCapture?.(dragPointerId)) {
            carousel.releasePointerCapture(dragPointerId);
        }
        dragPointerId = null;
        if (!dragDirection && !interruptedTurn) {
            pauseAfterInteraction();
            return;
        }
        const metrics = getMetrics();
        if (metrics && dragDirection === 'horizontal' && event.type === 'pointerup') {
            const speed = event.timeStamp - dragLastAt < 70 ? dragSpeed : 0;
            // A flick carries to the next stop. A slow drag or a held card
            // settles where it was actually released.
            const flick = Math.abs(speed) >= .32 && Math.abs(horizontalDistance) >= 36
                && Math.abs(horizontalDistance) < metrics.distance;
            let landing = flick ? currentPhysicalIndex + Math.sign(speed) : getNearestPhysicalIndex();
            if (settings.finite) landing = Math.max(0, Math.min(landing, metrics.lastIndex));
            settleOnCard(landing, speed);
        } else snapToNearestCard();
        dragDirection = null;
        pauseAfterInteraction();
    };
    carousel.addEventListener('pointerup', finishDrag, { passive: true });
    carousel.addEventListener('pointercancel', finishDrag, { passive: true });
    // Vertical gestures never capture the pointer. Their release can land
    // outside the track; without these fallbacks the ring stays dragging and
    // autoplay and scroll snapping remain disabled until another click.
    window.addEventListener('pointerup', finishDrag, { passive: true });
    window.addEventListener('pointercancel', finishDrag, { passive: true });
    // Only the track's own capture ending ends the drag. A phone ties each
    // finger to the card it lands on, and taking the finger over for the
    // swipe makes that card lose it -- an event that bubbles up here, and
    // used to end every touch swipe a few pixels in, snapping the card back.
    carousel.addEventListener('lostpointercapture', event => {
        if (event.target === carousel) finishDrag(event);
    });
    window.addEventListener('blur', () => finishDrag({}));
    const finishGlide = () => {
        const { goal, x, cycle } = glide;
        const turns = cycle ? cycleTurns(goal, cycle) : 0;
        const wrapped = goal - turns * (cycle?.width || 0);
        const index = nearestCardIndex(carousel, cards, wrapped);
        settleOnCard(index + turns * originalCards.length, (goal - x) * Math.LN2 / 100);
    };
    const glideFrame = now => {
        const g = glide;
        const elapsed = Math.max(0, Math.min(48, now - g.frameAt));
        g.frameAt = now;
        // Halve the distance every 100ms while the fingers are moving.
        g.x += (g.goal - g.x) * (reducedMotion.matches ? 1 : 1 - 2 ** (-elapsed / 100));
        if (g.cycle) {
            const shift = cycleTurns(g.x, g.cycle) * g.cycle.width;
            g.x -= shift;
            g.goal -= shift;
        }
        carousel.scrollLeft = g.x;
        updateCardDepth();
        if (now - g.inputAt >= 90) finishGlide();
        else scrollAnimation = window.requestAnimationFrame(glideFrame);
    };
    // Wheel events have no finger-up signal. Recognize a small, steadily
    // decreasing momentum tail and let the snap finish through it. A new
    // push or reversal takes over immediately, even during that snap.
    let tail = null;
    const onWheel = event => {
        if (!isEnabled() || event.ctrlKey || event.metaKey) return;
        const sideways = Math.abs(event.deltaX) > Math.abs(event.deltaY);
        const amount = sideways ? event.deltaX : event.shiftKey ? event.deltaY : 0;
        if (!amount) return;
        if (event.cancelable) event.preventDefault();
        if (interactionActive) return;
        const now = performance.now();
        if (event.deltaMode !== 0 || event.shiftKey) {
            tail = null;
            pauseAfterInteraction();
            move(Math.sign(amount));
            return;
        }
        if (tail && now - tail.at < 85 && now - tail.start < 400
            && amount * tail.delta > 0 && Math.abs(amount) <= Math.abs(tail.delta)) {
            tail.at = now;
            tail.delta = amount;
            return;
        }
        tail = null;
        if (!glide) {
            cancelTurn();
            window.clearTimeout(snapTimer);
            const x = carousel.scrollLeft;
            glide = {
                x, goal: x, frameAt: now, cycle: measureCycle(), last: 0, falling: 0,
                limit: carousel.scrollWidth - carousel.clientWidth
            };
            isAnimating = true;
            swipeTurn = false;
            pauseAfterInteraction();
            scrollAnimation = window.requestAnimationFrame(glideFrame);
        }
        glide.goal += amount;
        if (!glide.cycle) glide.goal = Math.max(0, Math.min(glide.limit, glide.goal));
        glide.inputAt = now;
        glide.falling = amount * glide.last > 0 && Math.abs(amount) < Math.abs(glide.last)
            ? glide.falling + 1 : 0;
        glide.last = amount;
        if (glide.falling >= 3 && Math.abs(amount) <= 12) {
            tail = { start: now, at: now, delta: amount };
            finishGlide();
        }
    };
    carousel.addEventListener('wheel', onWheel, { passive: false });
    const syncScrollInput = () => {
        carousel.removeEventListener('touchmove', guardTouchSwipe);
        if (document.documentElement.dataset.effects !== 'none') {
            carousel.addEventListener('touchmove', guardTouchSwipe, { passive: false });
        }
    };
    syncScrollInput();
    document.addEventListener('portfolio:effects-changed', syncScrollInput);
    carousel.addEventListener('scroll', () => {
        window.clearTimeout(snapTimer);
        if (isAnimating || interactionActive || performance.now() < suppressSnapUntil) return;
        snapTimer = window.setTimeout(() => {
            if (!isAnimating && !interactionActive) snapToNearestCard();
        }, 140);
    }, { passive: true });
    carousel.addEventListener('click', event => {
        if (!isEnabled()) return;
        if (suppressSwipeClick && event.detail !== 0) {
            suppressSwipeClick = false;
            event.preventDefault();
            event.stopPropagation();
            return;
        }
        if (event.target.closest('a')) return;
        const selectedCard = event.target.closest('.project-card');
        if (!selectedCard || !carousel.contains(selectedCard)) return;
        const logicalIndex = Number(selectedCard.dataset.carouselIndex);
        const original = originalCards[logicalIndex];
        // Center the software ring when it is visible again. Opening the project needs no layout reads.
        if (document.documentElement.dataset.effects === 'none') {
            event.stopPropagation();
            centerAfterModal = isAnimating || interruptedTurn || currentPhysicalIndex !== cloneCount + logicalIndex;
            currentIndex = logicalIndex;
            original._openProject(original);
            return;
        }
        const clickMetrics = getMetrics();
        const selectedPosition = clickMetrics?.distance
            ? (selectedCard.offsetLeft + selectedCard.offsetWidth / 2 - carousel.scrollLeft - carousel.clientWidth / 2) / clickMetrics.distance
            : 0;
        // The card in front opens where it stands, through its own click
        // listener -- unless it is a clone, which has none: cloneNode copies
        // markup, not handlers, and the ring can come to rest on one.
        if (Math.abs(selectedPosition) < .55) {
            if (!selectedCard.classList.contains('carousel-clone')) return;
            centerAfterModal = true;
            currentIndex = logicalIndex;
            event.preventDefault();
            event.stopPropagation();
            original._openProject(original);
            return;
        }
        // Any other card is brought round first, by however many places it is
        // out, so the project you opened is the one you are looking at.
        event.preventDefault();
        event.stopPropagation();
        stopAndCenterCurrentMotion();
        move(Math.round(selectedPosition) || Math.sign(selectedPosition));
        carousel.dataset.keepAnimatingThroughModal = 'true';
        original._openProject(original);
        delete carousel.dataset.keepAnimatingThroughModal;
        pauseAfterInteraction();
    }, true);
    if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
        carousel.addEventListener('pointerenter', () => {
            carouselHovered = true;
            cancelAutoplay();
        }, { passive: true });
        carousel.addEventListener('pointerleave', () => {
            carouselHovered = false;
            pauseAfterInteraction(2500);
        }, { passive: true });
    }
    let movingFocus = false;
    const onArrow = event => {
        if (!isEnabled() || event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey
            || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        event.preventDefault();
        pauseAfterInteraction();
        move(event.key === 'ArrowLeft' ? -1 : 1);
        // Keep Enter on the selected card without letting focus scroll it a second time.
        if (event.target.closest(cardSelector)) {
            movingFocus = true;
            originalCards[currentIndex].focus({ preventScroll: true });
            movingFocus = false;
        } else if (indicators?.contains(event.target)) {
            indicators.children[currentIndex].focus({ preventScroll: true });
        }
    };
    for (const area of [carousel, controls, indicators]) area?.addEventListener('keydown', onArrow);
    carousel.addEventListener('focusin', event => {
        carouselFocused = true;
        cancelAutoplay();
        // A card reached with the keyboard is brought round to the front, as a
        // press on it would be. Left to the browser's own scroll it was shown
        // half a ring off, turned away and unseen. (A click focuses the card
        // too, but the press itself turns the ring then.)
        const card = event.target.closest?.(cardSelector);
        let keyboard = false;
        try { keyboard = !!card?.matches(':focus-visible'); } catch (error) { /* Safari before 15.4 */ }
        if (movingFocus || !card || !keyboard || !isEnabled() || !initialized) return;
        const metrics = getMetrics();
        const position = metrics?.distance
            ? (card.offsetLeft + card.offsetWidth / 2 - carousel.scrollLeft - carousel.clientWidth / 2) / metrics.distance
            : 0;
        if (Math.abs(position) < .5) return;
        settleOnCard(cards.indexOf(card));
    });
    carousel.addEventListener('focusout', event => {
        if (carousel.contains(event.relatedTarget)) return;
        carouselFocused = false;
        pauseAfterInteraction(2500);
    });
    window.addEventListener('resize', () => {
        window.cancelAnimationFrame(resizeFrame);
        resizeFrame = window.requestAnimationFrame(() => {
            if (!carousel.closest('[hidden]')) initialize();
        });
    }, { passive: true });
    const visibilityObserver = new IntersectionObserver(entries => {
        carouselVisible = entries[0]?.isIntersecting ?? true;
        if (carouselVisible) scheduleAutoplay();
        else cancelAutoplay();
    }, { threshold: .15 });
    visibilityObserver.observe(carousel);
    // Up from Low, an open ring has places to take that were not being written.
    if (settings.ring) {
        new MutationObserver(() => {
            if (initialized && !carousel.closest('[hidden]')) updateCardDepth();
        }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-effects'] });
    }
    document.addEventListener('portfolio:modal-open', () => {
        cancelAutoplay();
        window.clearTimeout(snapTimer);
        if (!isAnimating || carousel.dataset.keepAnimatingThroughModal === 'true') return;
        if (document.documentElement.dataset.effects === 'none') {
            cancelTurn();
            isAnimating = false;
            centerAfterModal = true;
        } else stopAndCenterCurrentMotion();
    });
    document.addEventListener('portfolio:modal-close', () => {
        if (centerAfterModal) {
            centerAfterModal = false;
            if (isEnabled() && !carousel.closest('[hidden]')) initialize();
        }
        pauseAfterInteraction(2500);
    });
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) cancelAutoplay();
        else pauseAfterInteraction(1200);
    });
    // Reduced motion asked for in the middle of a visit stops the turning; let go,
    // it starts again.
    reducedMotion.addEventListener?.('change', scheduleAutoplay);
    scheduleAutoplay();
    return initialize;
}

// A project's links, in the order the data lists them (see LINK_ICONS).
function buildLinkButtons(links = [], title = '') {
    return links
        .filter(link => link?.url && link.type !== 'viewer')
        .map(link => {
            const repo = link.type === 'github' && link.label === 'GitHub';
            const label = escapeAttribute(linkLabel(link));
            const attrs = repo ? ` aria-label="${escapeAttribute(title + ' on GitHub')}"` : '';
            return `<a href="${escapeAttribute(linkHref(link))}" target="_blank" rel="noopener" class="link-btn${repo ? ' repo-link' : ''}"${attrs}><i class="${linkIcon(link)}" aria-hidden="true"></i>${repo ? '' : ' ' + label}</a>`;
        })
        .join('');
}

// The data's project list and the 3D card's words, which the sheet's case
// study shares (cadViewer.case...). Set when the data lands.
let siteProjects = [];
let caseWords = {};
// The page's own furniture words (data.page): the folder cue, the footer.
let pageWords = {};
// The project whose sheet's View 3D CAD opened the room, reopened when the room is left.
let sheetBeforeRoom = null;

// A button per project this one is related to (`related`), named for it, in
// its own column beside the sheet's links, that opens that project's sheet (setupModal).
// Not on the cards: a card carries no links (portfolio.css).
function buildRelatedButtons(project) {
    return (project.related || [])
        .map(id => siteProjects.find(other => other.id === id))
        .filter(Boolean)
        .map(other => `<button type="button" class="link-btn related-link" data-project="${escapeAttribute(other.id)}">${escapeAttribute(other.title)}</button>`)
        .join('');
}

// ---------------------------------------------------------------- pictures in the words
// A sheet's pictures stand in its words: each, its caption under it, floated
// right at the start of the paragraph it belongs with, the words running
// round both (DESIGN.md, Pictures in a project page). One picture to a
// paragraph, and the next only once the words have run past the last, so
// they spread down the sheet instead of stacking into a column beside blank
// space. The words are laid out first and each picture set in where the page
// measures room for it (placePictures); those with no room anywhere stand
// together in a row after the last words.
const PICTURE_SLACK = 48; // px a picture may run past the words beside it
const PICTURE_SLACK_HELD = 192; // the same where the section holds it, and it can't run into the next
const PICTURE_SHRINK = .65; // the smallest a picture is made, of its usual width, to end with its section

// Which paragraph a picture with no place of its own belongs with: the one
// sharing the most words with its caption, or the first.
function closestPart(caption, parts) {
    const words = text => new Set((text || '').toLowerCase().match(/[a-z0-9]{4,}/g) || []);
    const wanted = words(caption);
    let best = 0, bestScore = 1;
    parts.forEach((part, index) => {
        const score = [...words(part.words)].filter(word => wanted.has(word)).length;
        if (score > bestScore) { best = index; bestScore = score; }
    });
    return best;
}

function pictureHTML(picture, className = 'article-cad-figure') {
    const size = picture.width && picture.height ? ` width="${Number(picture.width)}" height="${Number(picture.height)}"` : '';
    // Its shape, for a row of them to stand at one height (portfolio.css, .case-figure-row).
    const shape = size ? ` style="--ratio:${(picture.width / picture.height).toFixed(3)}"` : '';
    return `<figure class="${className}"${shape}><img src="${escapeAttribute(picture.src)}" alt="${escapeAttribute(picture.alt || picture.caption)}"${size} loading="lazy" decoding="async"><figcaption>${escapeAttribute(picture.caption)}</figcaption></figure>`;
}

// parts: [{ render(slotHTML), words }] in reading order; each part that can
// take a picture puts the slot where it would start. Pictures: [{ src,
// caption, alt, width, height, home }], home a part's index.
function setPicturesInWords(parts, pictures) {
    return { pictures, html: parts.map((part, index) => part.render(`<span class="picture-slot" data-part="${index}"></span>`)).join('') };
}

let picturesPlacing = 0;
async function placePictures(container, pictures) {
    const run = ++picturesPlacing;
    // A picture's size, where the data does not give it, from the file.
    await Promise.all(pictures.filter(picture => !(picture.width && picture.height)).map(picture => {
        const image = new Image();
        // Its size is all this needs: decode() also waits for the page to be painted, so a tab opened behind another got no pictures.
        return new Promise(done => {
            image.onload = () => { picture.width = image.naturalWidth; picture.height = image.naturalHeight; done(); };
            image.onerror = done;
            image.src = picture.src;
        });
    }));
    if (run !== picturesPlacing || !container.isConnected) return;
    const make = (picture, className) => {
        const holder = document.createElement('div');
        holder.innerHTML = pictureHTML(picture, className);
        return holder.firstElementChild;
    };
    container.querySelectorAll('.article-cad-figure, .case-figure-row').forEach(placed => placed.remove());
    // Opened from its card the sheet is still growing, and every measure here comes back that much smaller.
    const scale = container.getBoundingClientRect().width / container.offsetWidth || 1;
    // On three columns a section holds its picture (`flow-root`), so past its words there is only its own foot.
    const columns = matchMedia('(min-width: 900px)').matches;
    const wordsEnd = () => Math.max(0, ...[...container.querySelectorAll('p')].map(words => words.getBoundingClientRect().bottom));
    const hostOf = slot => slot?.closest('.case-version, .modal-detail-section');
    // The foot of the words in the section a slot opens: its heading's section, or the paragraph right after it.
    const sectionEnd = slot => {
        const host = hostOf(slot);
        const words = host ? [...host.querySelectorAll('p')] : [slot.nextElementSibling].filter(next => next?.matches('p'));
        return words.length ? Math.max(...words.map(line => line.getBoundingClientRect().bottom)) : wordsEnd();
    };
    const waiting = pictures.map((picture, order) => ({ ...picture, order })).sort((a, b) => a.home - b.home || a.order - b.order);
    const stranded = [];
    let reach = -Infinity; // the bottom of the last picture set in
    for (const slot of container.querySelectorAll('.picture-slot')) {
        const slack = scale * (columns && !slot.closest('.case-version') ? PICTURE_SLACK_HELD : PICTURE_SLACK);
        const index = Number(slot.dataset.part);
        // On three columns nearly every section has room, so one left over from an earlier section would push out this one's own.
        while (columns && waiting[0]?.home < index && hostOf(container.querySelector(`.picture-slot[data-part="${waiting[0].home}"]`)) !== hostOf(slot)) stranded.push(waiting.shift());
        while (waiting[0] && waiting[0].home <= index) {
            if (reach > slot.getBoundingClientRect().top + slack) break;
            const picture = waiting.shift();
            const figure = make(picture);
            slot.before(figure);
            if (getComputedStyle(figure).float === 'none') break; // a phone: one before each paragraph
            // It ends with its own section's words, never in the next one's: a little
            // smaller if that is what it takes, and to the row at the end if not.
            let bottom = figure.getBoundingClientRect().bottom;
            // A transformed or width-constrained sheet can return the same
            // visual width on each pass. Step the requested layout width down
            // independently so the loop always terminates.
            let width = figure.offsetWidth;
            const full = width;
            const minimum = width * PICTURE_SHRINK;
            while (bottom > sectionEnd(slot) + slack && width > minimum + 1) {
                width = Math.max(minimum, width * .9);
                figure.style.width = `${width.toFixed(1)}px`;
                // Smaller, it keeps the column's left edge, and the words their measure.
                if (columns) figure.style.marginRight = `${(full - width).toFixed(1)}px`;
                bottom = figure.getBoundingClientRect().bottom;
            }
            if (bottom > sectionEnd(slot) + slack) {
                figure.remove();
                stranded.push(picture);
                continue;
            }
            reach = bottom;
            break;
        }
    }
    // Pictures with no room left stand together, captioned, after the last words.
    stranded.push(...waiting);
    if (!stranded.length) return;
    const row = document.createElement('div');
    row.className = 'case-figure-row';
    stranded.sort((a, b) => a.home - b.home || a.order - b.order).forEach(picture => row.append(make(picture, 'case-figure')));
    container.insertBefore(row, container.querySelector('.sheet-more'));
}

// Set again when the sheet's width changes (a turned phone, a resized window).
let sheetPictures = [];
let sheetWidth = 0;
let sheetResize = 0;
function watchSheetWidth(container) {
    if (container.dataset.watched) return;
    container.dataset.watched = '1';
    new ResizeObserver(([entry]) => {
        const width = Math.round(entry.contentRect.width);
        if (!width || width === sheetWidth) return;
        sheetWidth = width;
        clearTimeout(sheetResize);
        sheetResize = setTimeout(() => placePictures(container, sheetPictures), 150);
    }).observe(container);
}

// A sheet's sections (`sections`), each its heading and paragraph, with its
// own pictures (`figures`) and the project's media pictures set in them.
function buildSectionsInWords(sections, mediaPictures, shown) {
    const parts = sections.map(section => ({
        words: `${section.heading} ${section.body}`,
        render: picture => `<section class="modal-detail-section"><h4>${escapeAttribute(section.heading)}</h4>${picture}<p>${escapeAttribute(section.body)}</p></section>`
    }));
    const pictures = sections.flatMap((section, home) => (section.figures || []).filter(figure => !shown.has(figure.src)).map(figure => ({
        src: figure.src, caption: figure.caption, alt: figure.alt, width: figure.width, height: figure.height, home
    })));
    mediaPictures.filter(picture => !shown.has(picture.src)).forEach(picture => pictures.push({ ...picture, home: closestPart(picture.caption, parts) }));
    return setPicturesInWords(parts, pictures);
}

// A project's case study (`caseStudy`) in the order the 3D card tells it:
// constraints, the problem (a work project's brief), the role (its part),
// each iteration, next steps, results, lessons. A part left empty is left
// out. An iteration's pictures (`figures`) start at its first line; the
// others, and the media pictures, go where their captions fit best.
function buildCaseStudy(project, mediaPictures) {
    const c = project.caseStudy;
    const work = project.category === 'Internship / Work Projects';
    const caption = new Map((c.captions || []).filter(figure => figure?.src).map(figure => [figure.src, figure.caption]));
    // The lead picture is already at the top of the sheet.
    const shown = new Set([project.image, project.motionImage].filter(Boolean));
    const parts = [];
    const homes = new Map();
    const part = (label, body) => body && parts.push({ words: body,
        render: picture => `<section class="modal-detail-section case-part"><h4>${escapeAttribute(label)}</h4>${picture}<p>${escapeAttribute(body)}</p></section>` });
    part(caseWords.caseSummary, c.summary);
    part(caseWords.caseConstraints, c.constraints);
    part(work ? caseWords.caseBrief : caseWords.caseProblem, c.problem);
    part(work ? caseWords.caseTeamRole : caseWords.caseRole, c.role);
    const iterations = (c.iterations || []).filter(v => ['built', 'fixed', 'problems', 'risks'].some(field => v[field]));
    if (iterations.length) parts.push({ words: '', render: () => `<section class="modal-detail-section case-part"><h4>${escapeAttribute(caseWords.caseIterations)}</h4>` });
    iterations.forEach(v => {
        const lines = [['built', 'caseBuilt'], ['fixed', 'caseFixed'], ['problems', 'caseProblems'], ['risks', 'caseRisks']].filter(([field]) => v[field]);
        (v.figures || []).forEach(src => homes.set(src, parts.length));
        lines.forEach(([field, label], index) => parts.push({
            words: v[field],
            render: picture => `${index === 0 ? `<article class="case-version">${v.version ? `<h5>${escapeAttribute(v.version)}</h5>` : ''}` : ''}<div class="case-line">${picture}${caseWords[label] ? `<span class="case-line-label">${escapeAttribute(caseWords[label])}</span>` : ''}${v[field].split('\n').map(line => `<p>${escapeAttribute(line)}</p>`).join('')}</div>${index === lines.length - 1 ? '</article>' : ''}`
        }));
    });
    if (iterations.length) parts.push({ words: '', render: () => '</section>' });
    part(caseWords.caseResults, c.results);
    part(caseWords.caseNext, c.nextSteps);
    part(caseWords.caseLessons, c.lessons);
    const pictures = [...caption.keys()].filter(src => !shown.has(src)).map(src => ({
        src, caption: caption.get(src), home: homes.has(src) ? homes.get(src) : closestPart(caption.get(src), parts)
    }));
    mediaPictures.filter(picture => !caption.has(picture.src) && !shown.has(picture.src))
        .forEach(picture => pictures.push({ ...picture, home: closestPart(picture.caption, parts) }));
    return setPicturesInWords(parts, pictures);
}

function restoreProject() {
    if (roomIsUp()) return;
    const forwarded = new URLSearchParams(location.search).get('project');
    const path = (forwarded ? '/' + forwarded : location.pathname).toLowerCase();
    const project = siteProjects.find(item => projectPaths.get(item.id) === path);
    if (project) {
        if (location.pathname !== path) history.replaceState(history.state, '', path);
        openModal(project);
    } else {
        document.getElementById('modal-close').click();
    }
}

// `mention`: words a skill leads to (setupSkillLinks). A class shows only its sections with pictures, and the one holding these.
function openModal(project, opener = document.activeElement, mention = '') {
    const path = projectPaths.get(project.id);
    if (path && !roomIsUp() && location.pathname !== path) {
        history.pushState(null, '', path);
    }
    const modal = document.getElementById('project-modal');
    modal.dataset.project = project.id;
    const modalCard = modal.querySelector('.modal-scroll');
    modal.scrollTop = 0;
    if (modalCard) modalCard.scrollTop = 0;
    const isCoursework = project.category === 'Coursework';
    document.getElementById('modal-title').textContent = project.title;
    document.getElementById('modal-category').textContent = project.category;
    const quickLink = document.getElementById('modal-quick-link');
    if (quickLink) {
        const quickLinkUrl = project.links?.some(l => l.url === project.quickLink?.url) ? null : project.quickLink?.url;
        quickLink.hidden = !quickLinkUrl;
        // The label goes in beside the icon; setting textContent wiped it.
        const quickLinkIcon = quickLink.querySelector('i');
        if (quickLinkIcon && project.quickLink?.type) quickLinkIcon.className = linkIcon(project.quickLink);
        quickLink.replaceChildren(...quickLink.querySelectorAll('i'), project.quickLink?.label || caseWords.sheetQuickLink || '');
        if (quickLinkUrl) quickLink.href = quickLinkUrl;
        else quickLink.removeAttribute('href');
    }
    const cadLink = document.getElementById('modal-cad-link');
    const viewer = project.links?.find(link => link.type === 'viewer' && link.url);
    if (cadLink) {
        // Not where the 3D can't run (`site3dFit`, and no hardware graphics: portfolio.css).
        cadLink.hidden = !viewer || site3dFit.fit() === 'none';
        if (viewer) {
            cadLink.href = site3dAt(viewer.url);
            cadLink.querySelector('span').textContent = viewer.label;
        } else {
            cadLink.removeAttribute('href');
        }
    }
    const modalPeriod = document.getElementById('modal-period');
    if (modalPeriod) {
        modalPeriod.hidden = !project.period;
        modalPeriod.querySelector('span').textContent = project.period || '';
    }
    const modalProgramSummary = document.getElementById('modal-program-summary');
    if (modalProgramSummary) {
        modalProgramSummary.hidden = !project.programSummary;
        modalProgramSummary.textContent = project.programSummary || '';
    }
    const modalSummary = document.getElementById('modal-summary');
    modalSummary.textContent = project.summary || '';
    modalSummary.hidden = !project.summary;
    const overview = document.getElementById('modal-overview');
    const overviewGrid = document.getElementById('modal-overview-grid');
    const deepDiveHeading = document.getElementById('modal-deep-dive-heading');
    const overviewTitle = document.getElementById('modal-overview-title');
    overviewTitle.textContent = (isCoursework ? caseWords.sheetOverviewCourse : caseWords.sheetOverview) || '';
    const defaultOverviewHeadings = (isCoursework ? caseWords.sheetOverviewHeadingsCourse : caseWords.sheetOverviewHeadings) || [];
    const overviewHeadings = Array.isArray(project.overview?.headings)
        && project.overview.headings.length === 3
        ? project.overview.headings
        : defaultOverviewHeadings;
    // A project whose overview is left empty shows its first three sections
    // in its place, and "How I Built It" goes on from the fourth rather than
    // telling them twice. An overview part left empty is left out.
    const hasOverview = Boolean(project.overview?.problem || project.overview?.method || project.overview?.result);
    const sections = project.sections || [];
    const overviewItems = (hasOverview
        ? [
            [overviewHeadings[0], project.overview.problem],
            [overviewHeadings[1], project.overview.method],
            [overviewHeadings[2], project.overview.result]
        ]
        : sections
            .slice(0, 3)
            .map(section => [section.heading, section.body]))
        .filter(([, body]) => body);
    const detailSections = hasOverview ? sections : sections.slice(3);
    overviewGrid.innerHTML = overviewItems
        .map(([heading, body], index) => `<article class="modal-overview-item"><h4>${escapeAttribute(heading)}</h4><p>${escapeAttribute(body)}</p></article>`)
        .join('');
    overview.hidden = overviewItems.length === 0;
    const featureVideo = document.getElementById('modal-feature-video');
    const featureVideoPlayer = document.getElementById('modal-feature-video-player');
    if (featureVideo && featureVideoPlayer) {
        featureVideo.hidden = !project.featureVideo?.src;
        featureVideoPlayer.innerHTML = project.featureVideo?.src
            ? buildVideoEmbed(project.featureVideo.src, project.featureVideo.label || `${project.title} video`, { lazy: true })
            : '';
    }
    const caseStudy = project.caseStudy?.title ? project.caseStudy : null;
    document.getElementById('modal-deep-dive-title').textContent = caseWords.sheetDetails || '';
    const details = document.getElementById('modal-details');
    const illustratedSections=isCoursework ? sections.filter(section => section.figures?.length || (mention && section.body.includes(mention))) : detailSections;
    details.classList.toggle('is-case-study', Boolean(caseStudy));
    // The media pictures (not the videos) go in the words with the rest, set
    // in once the sheet is open and can be measured (placePictures).
    const mediaPictures = (project.media || []).filter(item => item?.src && item.type !== 'video')
        .map(item => ({ src: item.src, caption: item.label, alt: item.alt || item.label }));
    const words = caseStudy
        ? buildCaseStudy(project, mediaPictures)
        // The lead picture is already at the top of the sheet.
        : buildSectionsInWords(illustratedSections, isCoursework ? [] : mediaPictures, new Set([project.image, project.motionImage].filter(Boolean)));
    details.innerHTML = words.html;
    if (isCoursework && !caseStudy && caseWords.sheetMoreBody) details.insertAdjacentHTML('beforeend', `<section class="modal-detail-section sheet-more"><h4>${escapeAttribute(caseWords.sheetMoreHeading || '')}</h4><p>${escapeAttribute(caseWords.sheetMoreBody)}</p></section>`);
    deepDiveHeading.hidden = !details.childElementCount;
    document.getElementById('modal-technologies').hidden = !project.tags?.length;
    document.getElementById('modal-tags').innerHTML = (project.tags || []).map(tag => `<span class="tag">${escapeAttribute(tag)}</span>`).join('');
    document.getElementById('modal-links').innerHTML = buildLinkButtons(project.links, project.title);
    // A version to go to stands in its own column beside the tags and links (portfolio.css `.project-foot`).
    const related = buildRelatedButtons(project);
    document.getElementById('modal-related').innerHTML = related;
    document.getElementById('modal-foot').classList.toggle('has-related', Boolean(related));
    const image = document.getElementById('modal-image');
    const leadMedia = project.motionImage || project.image;
    const modalSrcset = project.imageSrcset && !project.motionImage
        ? ` srcset="${escapeAttribute(project.imageSrcset)}" sizes="(min-width: 2560px) 1060px, min(100vw, 900px)"`
        : '';
    image.classList.toggle('has-motion-media', Boolean(project.motionImage));
    image.classList.toggle('is-certificate', project.imagePresentation === 'certificate');
    image.innerHTML = leadMedia
        ? `<img src="${escapeAttribute(leadMedia)}"${modalSrcset} alt="${escapeAttribute(describeImage(project, project.motionImage ? 'motion' : 'still'))}"${project.leadWidth && project.leadHeight ? ` width="${Number(project.leadWidth)}" height="${Number(project.leadHeight)}"` : ''} decoding="async"${project.motionImage ? ' class="is-motion-media"' : ''}>`
        : `<div class="media-placeholder"><i class="fa-solid fa-film" aria-hidden="true"></i><span>Pictures coming soon</span><small>I have not added pictures for this project yet.</small></div>`;
    const leadPicture = image.querySelector('img');
    // Its shape sets its column (portfolio.css, .modal-lead): not the last project's while it loads, nor from a picture since replaced.
    const shapeLead = () => leadPicture.isConnected && image.parentElement.style.setProperty('--ratio', (leadPicture.naturalWidth / leadPicture.naturalHeight).toFixed(3));
    // Known from the data before it loads (`leadWidth`), the words beside it never move.
    if (project.leadWidth && project.leadHeight) image.parentElement.style.setProperty('--ratio', (project.leadWidth / project.leadHeight).toFixed(3));
    else image.parentElement.style.removeProperty('--ratio');
    if (leadPicture?.complete && leadPicture.naturalWidth) shapeLead();
    else leadPicture?.addEventListener('load', shapeLead);
    const media = document.getElementById('modal-media');
    // A media slot with nothing in it yet is left off the page; its pictures
    // are in the words above (coursework keeps its own), its videos here.
    media.innerHTML = (project.media || []).filter(item => item?.src && (item.type === 'video' || isCoursework)).map(item => item.type === 'video'
        ? `<figure class="modal-media-item modal-video">${buildVideoEmbed(item.src, item.label, { lazy: true })}<figcaption>${escapeAttribute(item.label)}</figcaption></figure>`
        : `<figure class="modal-media-item${item.type === 'gif' ? ' is-motion-media' : ''}${item.fit === 'contain' ? ' media-contain' : ''}"><img src="${escapeAttribute(item.src)}" alt="${escapeAttribute(item.alt || item.label)}" loading="lazy" decoding="async"><figcaption>${escapeAttribute(item.label)}</figcaption></figure>`
    ).join('');
    // A full-page PDF render stays readable on phones without a browser PDF viewer.
    const certificate = project.imagePresentation === 'certificate'
        && project.links?.find(link => /^assets\/[\w-]+\.pdf$/.test(link.url));
    if (certificate) {
        const url = escapeAttribute(certificate.url);
        const alt = escapeAttribute(project.title + ' — ' + certificate.label);
        media.insertAdjacentHTML('beforeend', `<a class="certificate-preview" href="${url}" target="_blank" rel="noopener"><img src="${url.slice(0, -4)}-certificate.png" alt="${alt}" width="930" height="630" decoding="async"></a>`);
    }
    // Only a player that loaded while the project is still open: offline the
    // frame loads the browser's error page, where no player will ever ask.
    modal.querySelectorAll('iframe').forEach(video => video.addEventListener('load', () => {
        if (modal.classList.contains('active') && navigator.onLine !== false) holdGraphicsAdapter();
    }, { once: true }));
    // The keyboard goes into the project with the eye: the page behind is
    // shut off while it is open, and whatever opened it (usually the card)
    // gets the focus back when it closes (setupModal).
    if (!modal.classList.contains('active')) modal._returnFocusTo = opener;
    // The card pressed, or for a key the card that has the focus: a ring's
    // clone opens its original, which may be off screen.
    if (!modal.classList.contains('active')) {
        modal._origin = [modal._pressedCard, opener?.closest?.('.project-card')].find(isOnScreen) || null;
        modal._pressedCard = null;
        aimSheetAt(modal, modal._origin);
    }
    setPageBehindModalInert(true);
    modal.inert = false;
    modal.classList.add('active'); modal.setAttribute('aria-hidden', 'false');
    sheetPictures = words.pictures;
    sheetWidth = details.clientWidth;
    watchSheetWidth(details);
    const placed = placePictures(details, words.pictures);
    // Opened from inside the room's frames, the focus is still in there: take it back to this window first.
    if (document.activeElement instanceof HTMLIFrameElement) window.focus();
    document.getElementById('modal-close')?.focus({ preventScroll: true });
    // Over the room, the room has already rested the page (setupSite3d).
    if (!roomIsUp()) document.dispatchEvent(new CustomEvent('portfolio:modal-open'));
    // Settles once the pictures are in the words, and the words stand where they will stay.
    return placed;
}

function isOnScreen(element) {
    const rect = element?.isConnected && element.getBoundingClientRect();
    return Boolean(rect?.width) && rect.bottom > 0 && rect.right > 0 && rect.top < window.innerHeight && rect.left < window.innerWidth;
}

// Origin awareness: where the project sheet comes from and goes back to, as
// how far its centre stands from the card's and how much smaller it is there
// (portfolio.css, .modal-overlay > .modal-card). With no card on screen it
// only fades. The style is read once after
// writing, so a transition starts from here and not from the last card.
function aimSheetAt(modal, card) {
    const sheet = modal.querySelector('.modal-card');
    // Opening: placed at the card at once. Opened again while it is still
    // going back, it turns round from where it is (interruptible).
    const closed = !modal.classList.contains('active');
    if (closed && sheet.getAnimations().length) return;
    if (closed) sheet.style.transition = 'none';
    const rect = isOnScreen(card) ? card.getBoundingClientRect() : null;
    const set = (name, value) => sheet.style.setProperty(name, value);
    if (rect) {
        set('--sheet-from-x', `${(rect.left + rect.width / 2 - sheet.offsetLeft - sheet.offsetWidth / 2).toFixed(1)}px`);
        set('--sheet-from-y', `${(rect.top + rect.height / 2 - sheet.offsetTop - sheet.offsetHeight / 2).toFixed(1)}px`);
        set('--sheet-from-scale', Math.min(Math.max(rect.width / sheet.offsetWidth, .1), 1).toFixed(3));
    } else ['--sheet-from-x', '--sheet-from-y', '--sheet-from-scale'].forEach(name => sheet.style.removeProperty(name));
    void getComputedStyle(sheet).transform;
    sheet.style.removeProperty('transition');
}

// Everything under the project modal, the hero included (it sits outside
// <main>). index.html starts the modal itself inert, so its invisible close
// button and links are out of the tab order until a project opens.
// How much 3D this browser can hold, for the hero's link, #3d and a project's View 3D CAD alike: 'full',
// 'lite' (the light room, `lite` in cad/trainui-room.js) or 'none'. Every browser on an iPhone or iPad is
// Safari underneath (Chrome there, Instagram's, Facebook's), and an Android app's in-app browser is a WebView:
// none lets a tab keep what the whole room holds (over a gigabyte), so phones and in-app browsers get the light
// room. A tab killed while a 3D view was open (as iOS does, then reloads it, again and again) left `site3dOpen`
// set: the next load steps it down for good, full to light, light to none, and does not open the 3D again.
const site3dFit = (() => {
    const ua = navigator.userAgent;
    const apple = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const inApp = /Instagram|FBAN|FBAV|FB_IAB|musical_ly|TikTok|Snapchat|LinkedInApp|Line\/|; wv\)/i.test(ua);
    const small = navigator.userAgentData?.mobile === true || /Android|Mobile/i.test(ua) || navigator.deviceMemory <= 4;
    const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
    const write = (key, value) => { try { if (value) localStorage.setItem(key, value); else localStorage.removeItem(key); } catch {} };
    // A tab holds this lock while it has a 3D view open, and the browser lets it go when the tab dies.
    const LOCK = 'site3d-open', marked = read('site3dOpen');
    // (`site3dFell2`: marks left before the light room stopped loading the garage on top of itself are not kept.)
    let fell = read('site3dFell2'), died = false;
    const fit = () => fell === 'lite' ? 'none' : (apple || inApp || small || fell === 'full' || window.__site3dForce === 'lite') ? 'lite' : 'full';
    // Marked open and no tab holding the lock: the tab it was open in died with it (a crash). Held, it is open in another
    // tab now (a second one, a View 3D CAD opened in a new one), and no crash. Without Web Locks, a crash as before.
    const settled = (marked && navigator.locks ? navigator.locks.query().then(({held}) => held.some(lock => lock.name === LOCK), () => false) : Promise.resolve(false)).then(elsewhere => {
        if (marked && !elsewhere) { died = true; fell = marked === 'lite' || fell === 'lite' ? 'lite' : 'full'; write('site3dFell2', fell); write('site3dOpen', null); }
        if (fit() === 'none') document.documentElement.dataset.no3d = '';
    });
    // How many 3D views are open (the site's and a project's can be at once), and which room they are.
    let open = null, count = 0, letGo = null, asking = false;
    const hold = () => {
        if (asking || letGo || !navigator.locks) return;
        asking = true;
        navigator.locks.request(LOCK, {mode: 'shared'}, () => { asking = false; return count ? new Promise(done => { letGo = done; }) : null; }).catch(() => { asking = false; });
    };
    // Left on purpose (a link, the tab closed) is no crash; back from the back/forward cache it is open again. A tab with
    // none open leaves another tab's mark alone.
    addEventListener('pagehide', () => { if (count) write('site3dOpen', null); });
    addEventListener('pageshow', event => { if (event.persisted && count) write('site3dOpen', open); });
    // Another tab letting go of its 3D clears the mark this tab's open one still needs: set again.
    addEventListener('storage', event => { if (event.key === 'site3dOpen' && !event.newValue && count) write('site3dOpen', open); });
    return {
        get crashed() { return died; }, settled, fit,
        opened: () => { count++; hold(); write('site3dOpen', open = fit()); },
        closed: () => { count = Math.max(0, count - 1); if (!count) { write('site3dOpen', null); letGo?.(); letGo = null; } },
        src: url => fit() === 'lite' ? `${url}${url.includes('?') ? '&' : '?'}lite` : url
    };
})();
// A link into the 3D viewer (a project's `viewer` link) as the site in 3D at its project (`#3d/<id>`, setupSite3d):
// the project it names (`model`), or its robot in TrainUI's room (`floor`).
const site3dAt = href => { const asked = new URL(href, location.href).searchParams; return `#3d/${asked.get('floor') || asked.get('model')}`; };

// The site in 3D (#3d): TrainUI's room, the garage and the field, in a frame of its own over the
// page. Nothing of it loads until it is asked for, and the frame goes, WebGL context and all, when it
// is left. Offered only where it can run: hardware graphics (no software renderer, no lost context) and a
// browser that can hold it (`site3dFit`); elsewhere the button is gone (portfolio.css) and #3d stays on the 2D page.
function setupSite3d(words, projects) {
    const root = document.documentElement, stage = document.getElementById('site-3d');
    const closeButton = document.getElementById('site-3d-close');
    closeButton.setAttribute('aria-label', words.close);
    // Hardware graphics (WebGL 2, not a software renderer, `answerAboutGraphics`) and a browser that can hold it (`site3dFit`).
    const able = () => root.dataset.effectsRenderer === 'hardware' && site3dFit.fit() !== 'none';
    const behind = () => document.querySelectorAll('body > :not(#site-3d, script)');
    let frame = null, returnTo = null, cameIn = false, crew = null;
    const leave = () => {
        if (!frame) return;
        crew?.stop(); crew = null;
        frame.remove();
        frame = null;
        site3dFit.closed();
        stage.hidden = true;
        stage.classList.remove('is-ready');
        behind().forEach(element => { element.inert = false; });
        delete root.dataset.site3d;
        document.dispatchEvent(new CustomEvent('portfolio:site-3d', { detail: false }));
        document.dispatchEvent(new CustomEvent('portfolio:modal-close'));
        (returnTo?.isConnected ? returnTo : document.getElementById('view-3d-link'))?.focus({ preventScroll: true });
    };
    const plain = () => history.replaceState(history.state, '', location.pathname + location.search);
    // Back to where #3d was come from when it was a step in this tab, so the Back button stays true.
    const exit = () => { if (cameIn) history.back(); else { plain(); leave(); } };
    // The room handles X and Escape first, including the door back from the garage.
    // Come from a sheet and still where the visit left them (cadVisiting), one close
    // goes straight back to the sheet; wandered off, the room steps back as usual.
    const back = () => {
        try {
            const room = frame?.contentWindow;
            if (!(sheetBeforeRoom && room?.cadVisiting?.()) && room?.cadBack?.()) return;
        } catch {}
        exit();
    };
    const enter = visit => {
        if (frame) return;
        returnTo = document.activeElement;
        // The loading bar fills over as long as the room took last time here (20 s before it is known).
        const began = performance.now();
        let last = 0; try { last = Number(localStorage.getItem('site3dLoadMs')); } catch {}
        stage.style.setProperty('--load', `${last || 20000}ms`);
        // Past 20 s a line under it says it is slow, a new one every 10 s after (`view3d.slow`), the last kept.
        const slow = stage.querySelector('.site-3d-slow'), lines = words.slow || [];
        slow.textContent = '';
        let line = 0;
        const later = () => { if (frame !== shown || stage.classList.contains('is-ready') || !lines.length) return; slow.textContent = lines[Math.min(line++, lines.length - 1)]; if (line < lines.length) setTimeout(later, 10000); };
        setTimeout(later, 20000);
        stage.hidden = false;
        behind().forEach(element => { element.inert = true; });
        // As a project sheet does: the backdrop rests and the frame monitor stops counting.
        document.dispatchEvent(new CustomEvent('portfolio:modal-open'));
        const shown = frame = Object.assign(document.createElement('iframe'), {
            className: 'cad-frame', title: words.open, src: site3dFit.src('cad/?model=trainui-xl&at=desk&preload=all' + PORTFOLIO_SCRIPT_QUERY.replace('?', '&')), allow: 'fullscreen; gamepad'
        });
        site3dFit.opened();
        // The 2D page's backdrops down at once, not once the room is up: on a phone both together ran it out of memory.
        document.dispatchEvent(new CustomEvent('portfolio:site-3d', { detail: true }));
        shown.addEventListener('load', () => shown.contentWindow?.addEventListener('keydown', event => {
            if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); back(); }
        }));
        stage.append(shown);
        closeButton.focus({ preventScroll: true });
        // The loading screen: a crew of cursors builds a low-resolution picture of the room (crew.js), and clicks
        // the real one open once it is up. Its words are the page's (`view3d.loading`); its dots are its own.
        // Its picture is the room as it first stands (`overview` and `pulledBack` in cad/trainui-room.js), small then
        // sharp. Wider than about 4:3 the room keeps one camera and only shows more at the sides, so the wide still
        // (cad/?model=trainui-xl&at=desk&preload=all at 1680×700 @2x, `#exit` hidden) is cropped to any of them; on a
        // phone the camera stands back far and only widens its lens, so the tall one (the same at 360×900 @3x) is.
        // Made with `cwebp -q 70` (sharp at full size; the small 640 and 270 wide): make them again when the room changes.
        const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
        const still = innerWidth < innerHeight ? 'cad/stills/room-loading-tall' : 'cad/stills/room-loading';
        import(`./crew.js${PORTFOLIO_SCRIPT_QUERY}`).then(({ crewLoading }) => {
            if (frame === shown && !stage.classList.contains('is-ready')) crew = crewLoading(stage, { words: words.loading, pictures: [`${still}.webp`, `${still}-hd.webp`], reduced });
        }).catch(error => console.warn('No loading crew', error));
        (async () => {
            // shortcut: a viewer that fails never sets cadRoomReady, so its message shows after a minute; read its status if that wait matters.
            const until = performance.now() + 60000;
            while (shown.isConnected && !shown.contentWindow?.cadRoomReady && performance.now() < until) await new Promise(done => setTimeout(done, 100));
            await shown.contentWindow?.cadRoomReady;
            if (!shown.isConnected) return;
            try { localStorage.setItem('site3dLoadMs', String(Math.round(performance.now() - began))); } catch {}
            // The room opens out in a circle from the larger cursor's click, cut through the crew's canvas over it:
            // the room is put under the canvas, all there, as the click lands.
            // Ready in a background tab (the room went on loading there): no one to watch the click, so the room is
            // simply up when the visitor comes back.
            const mine = crew;
            if (mine && !reduced && !document.hidden) {
                await mine.finish(() => Object.assign(shown.style, { transition: 'none', opacity: '1' }));
                if (!shown.isConnected) return;
            }
            stage.classList.add('is-ready');
            shown.style.removeProperty('opacity'); shown.style.removeProperty('transition');
            mine?.stop(); if (crew === mine) crew = null;
            // Shown, the view glides in a little from where it waited (`cadSettleIn` in cad/trainui-room.js): ready.
            try { shown.contentWindow?.cadSettleIn?.(); } catch {}
            // Come from a project's sheet: on to its project (`cadVisit` in cad/trainui-room.js).
            if (visit) try { shown.contentWindow?.cadVisit?.(visit); } catch {}
            // Up, the room is the whole page: the 2D site under it is hidden and draws nothing.
            root.dataset.site3d = '';
            document.dispatchEvent(new CustomEvent('portfolio:site-3d', { detail: true }));
        })();
    };
    const route = async () => {
        // #3d/<id> (a project's View 3D CAD, `site3dAt`; in this tab or a new one): the site in 3D, gone on to that
        // project once the room is up, the address put back to plain #3d and a project sheet it was in closed (setupModal).
        const visit = /^#3d\/([\w-]+)$/i.exec(location.hash)?.[1];
        if (visit) { history.replaceState(history.state, '', '#3d'); document.dispatchEvent(new CustomEvent('portfolio:visit-3d')); }
        if (location.hash.toLowerCase() !== '#3d') return leave();
        // A first visit straight to #3d waits to know whether the 3D died here (`site3dFit`) and the page's graphics
        // (`answerAboutGraphics`).
        await site3dFit.settled;
        for (let tries = 0; !root.dataset.effectsRenderer && tries < 40; tries++) await new Promise(done => setTimeout(done, 100));
        if (location.hash.toLowerCase() !== '#3d') return;
        // Come back to after the 3D killed the tab: the 2D page, not the 3D again.
        if (site3dFit.crashed && !cameIn) return plain();
        if (able()) enter(visit); else plain();
    };
    window.addEventListener('hashchange', () => { cameIn = /^#3d(\/[\w-]+)?$/i.test(location.hash); route(); });
    // Any other link on the page into the 3D viewer (cad/index.html?model=…) goes by way of the site in 3D too.
    const viewer = ['cad/', 'cad/index.html'].map(path => new URL(path, location.href).pathname);
    document.addEventListener('click', event => {
        const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
        if (!link || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !able()) return;
        const url = new URL(link.href);
        if (url.origin !== location.origin || !viewer.includes(url.pathname)) return;
        event.preventDefault();
        location.hash = site3dAt(url.href);
    });
    closeButton.addEventListener('click', back);
    // Dropped to None while in it (the admin panel, a lost context): back to the 2D site.
    document.addEventListener('portfolio:effects-changed', () => { if (frame && !able()) exit(); });
    route();
}

// The site in 3D is up: a sheet the room opens (debrief.js, portfolioOpenSheet) stands over it.
const roomIsUp = () => document.getElementById('site-3d')?.hidden === false;
function setPageBehindModalInert(inert) {
    // Over the room, closing the sheet hands the keys back to the room, not to the 2D page under it.
    const room = roomIsUp() && document.getElementById('site-3d');
    document.querySelectorAll('body > :not(#project-modal, script)')
        .forEach(element => { element.inert = inert || (room && element !== room); });
}

function setupModal() {
    const modal = document.getElementById('project-modal');
    const modalCard = modal.querySelector('.modal-scroll');
    const sheet = modal.querySelector('.modal-card');
    const progress = sheet.querySelector('.modal-progress');
    const fill = progress.querySelector('.page-scroll-fill');
    const syncProgress = () => {
        const range = modalCard.scrollHeight - modalCard.clientHeight;
        progress.hidden = range <= 0;
        const fraction = range > 0 ? Math.min(1, Math.max(0, modalCard.scrollTop / range)) : 0;
        fill.style.transform = `scaleY(${fraction})`;
    };
    modalCard.addEventListener('scroll', syncProgress, { passive: true });
    // The viewport can stay the same size while images or related projects change the content.
    const sizes = new ResizeObserver(syncProgress);
    sizes.observe(modalCard);
    for (const section of modalCard.children) sizes.observe(section);

    // A related project's button opens that project's sheet in place of this one.
    document.addEventListener('click', event => {
        const button = event.target instanceof Element && event.target.closest('.related-link[data-project]');
        const project = button && siteProjects.find(other => other.id === button.dataset.project);
        if (!project) return;
        event.stopPropagation();
        openModal(project, button);
    });
    // The room (a same-origin frame, setupSite3d) opens a project's sheet beside it by id: `parent.portfolioOpenSheet(id)`.
    window.portfolioOpenSheet = id => {
        const project = siteProjects.find(other => other.id === id);
        if (project) openModal(project);
        return !!project;
    };
    window.addEventListener('popstate', restoreProject);
    const close = () => {
        if (!modal.classList.contains('active')) return;
        if (!roomIsUp() && location.pathname === projectPaths.get(modal.dataset.project)) {
            history.replaceState(null, '', '/');
        }
        // Over the site in 3D, it just goes and the room is as it was, the focus back in it.
        // Taking a player off the page ends it, sound and all. (Sending it to
        // about:blank first fired its load while the project was still open,
        // which could wake the graphics adapter for a player that never ran.)
        modal.querySelectorAll('iframe').forEach(video => video.remove());
        const returnFocusTo = modal._returnFocusTo;
        modal._returnFocusTo = null;
        // Back into the card it came from, if that card is still on screen.
        aimSheetAt(modal, isOnScreen(modal._origin) ? modal._origin : null);
        setPageBehindModalInert(false);
        // Over the room, back into the room itself, whatever had the focus when it opened.
        const roomFrame = roomIsUp() && document.querySelector('#site-3d .cad-frame');
        if (roomFrame) { roomFrame.focus({ preventScroll: true }); try { roomFrame.contentWindow?.focus(); } catch {} }
        else if (returnFocusTo?.isConnected && returnFocusTo !== document.body) returnFocusTo.focus({ preventScroll: true });
        modal.inert = true;
        modal.classList.remove('active');
        modal.setAttribute('aria-hidden', 'true');
        modal.scrollTop = 0;
        if (modalCard) modalCard.scrollTop = 0;
        if (!roomIsUp()) document.dispatchEvent(new CustomEvent('portfolio:modal-close'));
    };
    document.getElementById('modal-close').addEventListener('click', close);
    document.addEventListener('pointerdown', event => {
        modal._pressedCard = event.target instanceof Element ? event.target.closest('.project-card') : null;
    }, { capture: true, passive: true });
    // Rubber banding: at the top of the sheet a finger pulling down stretches
    // it, giving less the further it goes; let go past a short pull and it
    // closes, short of that it springs back.
    let pullFrom = null;
    let pull = 0;
    modalCard.addEventListener('touchstart', event => {
        pull = 0;
        pullFrom = event.touches.length === 1 && modalCard.scrollTop <= 0 ? event.touches[0].clientY : null;
    }, { passive: true });
    modalCard.addEventListener('touchmove', event => {
        if (pullFrom === null) return;
        const reach = event.touches[0].clientY - pullFrom;
        if (reach <= 0 && !pull) { pullFrom = null; return; }
        event.preventDefault();
        pull = Math.max(reach, 0);
        sheet.style.transition = 'none';
        sheet.style.translate = `0 ${(120 * Math.log1p(pull / 120)).toFixed(1)}px`;
    }, { passive: false });
    const letGo = () => {
        if (pullFrom === null) return;
        pullFrom = null;
        sheet.style.removeProperty('transition');
        sheet.style.removeProperty('translate');
        if (pull > 110) close();
        pull = 0;
    };
    modalCard.addEventListener('touchend', letGo);
    modalCard.addEventListener('touchcancel', letGo);
    // View 3D CAD (`#3d/<id>`) goes by way of the site in 3D (setupSite3d), the sheet closing first: the room's X
    // steps back to its first view, then leaves onto the card that opened the sheet.
    // A sheet's View 3D CAD takes the visitor into the room: the sheet goes, and comes back
    // when the room is left, as the place they went in from.
    document.addEventListener('portfolio:visit-3d', () => {
        if (!modal.classList.contains('active')) return;
        sheetBeforeRoom = modal.dataset.project || null;
        close();
    });
    document.addEventListener('portfolio:site-3d', event => {
        if (event.detail || !sheetBeforeRoom) return;
        const id = sheetBeforeRoom;
        sheetBeforeRoom = null;
        // After the room has finished leaving (setupSite3d's own close and focus run first).
        setTimeout(() => window.portfolioOpenSheet?.(id), 0);
    });
    // A drag that starts in the sheet and ends on the backdrop is not a click
    // outside. This also avoids closing while selecting project text.
    let startedOnBackdrop = false;
    modal.addEventListener('pointerdown', event => { startedOnBackdrop = event.target === modal; });
    modal.addEventListener('pointercancel', () => { startedOnBackdrop = false; });
    modal.addEventListener('click', event => {
        if (event.target === modal && startedOnBackdrop) close();
        startedOnBackdrop = false;
    });
    document.addEventListener('keydown', event => {
        if (!modal.classList.contains('active')) return;
        if (event.key === 'Escape') { event.preventDefault(); close(); return; }
        if (event.key !== 'Tab') return;
        const controls = [...modal.querySelectorAll('button, a[href], iframe, [tabindex="0"]')]
            .filter(element => !element.disabled && !element.closest('[hidden], [inert]') && element.getClientRects().length);
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
            event.preventDefault(); last?.focus();
        } else if (!event.shiftKey && (document.activeElement === last || !modal.contains(document.activeElement))) {
            event.preventDefault(); first?.focus({ preventScroll: true });
        }
    });
}

/* The characters every level's eye is drawn in (iris.js, ego.js): a strip of them,
   white on clear, each in a cell `height` device pixels tall and three fifths of that wide,
   from the empty one to the fullest. They are ranked by how much of their cell they ink,
   in whatever monospace this machine has, and a few are kept at even steps of it, so a
   brightness picks its character by a plain multiply. Plain Latin only, no lettering from
   any other script (CLAUDE.md). Made once for each size asked for. */
window.portfolioGlyphs = (() => {
    const CANDIDATES = ' .`\',:;-~^_!i|l/\\()[]{}?+=<>1tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$';
    const STEPS = 24;
    const made = new Map();
    // `wide`: how wide a cell is for its height; under the usual three fifths the characters
    // stand packed close, as the sleeping eye's line has them.
    return (height, wide = .6) => {
        height = Math.max(6, Math.round(height));
        const key = `${height}:${wide}`;
        if (made.has(key)) return made.get(key);
        const width = Math.max(3, Math.round(height * wide));
        const font = `500 ${Math.round(height * .86)}px ui-monospace, "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", "Liberation Mono", monospace`;
        const scratch = document.createElement('canvas');
        scratch.width = width;
        scratch.height = height;
        const pen = scratch.getContext('2d', { willReadFrequently: true });
        const put = (context, character, x) => {
            context.font = font;
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            context.fillStyle = '#fff';
            context.fillText(character, x + width / 2, height * .54);
        };
        const ink = [...CANDIDATES].map(character => {
            pen.clearRect(0, 0, width, height);
            put(pen, character, 0);
            const data = pen.getImageData(0, 0, width, height).data;
            let sum = 0;
            for (let i = 3; i < data.length; i += 4) sum += data[i];
            return { character, ink: sum };
        }).sort((a, b) => a.ink - b.ink);
        const most = ink[ink.length - 1].ink || 1;
        // At even steps of ink, nearest first, none twice.
        const kept = [ink[0]];
        for (let step = 1; step < STEPS; step++) {
            const want = most * step / (STEPS - 1);
            let best = null;
            for (const glyph of ink) {
                if (kept.includes(glyph) || glyph.ink <= kept[kept.length - 1].ink) continue;
                if (!best || Math.abs(glyph.ink - want) < Math.abs(best.ink - want)) best = glyph;
            }
            if (best) kept.push(best);
        }
        const atlas = document.createElement('canvas');
        atlas.width = width * kept.length;
        atlas.height = height;
        const strip = atlas.getContext('2d', { willReadFrequently: height < 10 });
        kept.forEach((glyph, k) => put(strip, glyph.character, k * width));
        // Small fonts (such as the sleeping line's tiny packed characters at 1x DPR) anti-alias
        // to faint alpha; boost each non-empty glyph cell so its strokes reach full opacity.
        if (height < 10 && strip) {
            const img = strip.getImageData(0, 0, atlas.width, height);
            const px = img.data;
            for (let k = 1; k < kept.length; k++) {
                const x0 = k * width;
                let peak = 0;
                for (let y = 0; y < height; y++) {
                    for (let x = x0; x < x0 + width; x++) {
                        const a = px[(y * atlas.width + x) * 4 + 3];
                        if (a > peak) peak = a;
                    }
                }
                if (peak > 0 && peak < 255) {
                    const gain = 255 / peak;
                    for (let y = 0; y < height; y++) {
                        for (let x = x0; x < x0 + width; x++) {
                            const o = (y * atlas.width + x) * 4 + 3;
                            px[o] = Math.min(255, Math.round(px[o] * gain));
                        }
                    }
                }
            }
            strip.putImageData(img, 0, 0);
        }
        const glyphs = { atlas, image: atlas, count: kept.length, width, height, characters: kept.map(glyph => glyph.character).join('') };
        // For drawing it thousands of times a frame on a 2D canvas (the switches),
        // `image` becomes a bitmap the graphics card holds once it is ready: drawn from the
        // canvas itself, every character went up to the card afresh, and a screen full of
        // them held a frame for a second.
        window.createImageBitmap?.(atlas).then(bitmap => { glyphs.image = bitmap; }).catch(() => {});
        made.set(key, glyphs);
        return glyphs;
    };
})();
