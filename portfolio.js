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

    let backgroundGrid, stillSky, cosmos, cursor;
    const pageScrollProgress = document.querySelector('.page-scroll-progress');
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
    let backgroundIdleTimer = 0;
    let backgroundFadeTimer = 0;

    const clearBackgroundIdleTimer = () => {
        if (backgroundIdleTimer) window.clearTimeout(backgroundIdleTimer);
        if (backgroundFadeTimer) window.clearTimeout(backgroundFadeTimer);
        backgroundIdleTimer = 0;
        backgroundFadeTimer = 0;
    };

    // The backdrop used to put itself out whenever nothing was happening: 2.6s
    // after the cursor stopped, and on its own clock after a click -- lit for a
    // second, then three and a half seconds down to nothing. Pressing a
    // collection row ran that whole cycle, so opening one lit the sky up and
    // pressing again took it away, which reads as the background answering the
    // panel rather than sitting behind it. Now the sky goes dark once nobody
    // has moved for a few seconds, at every level -- the whole backdrop
    // together, so it reads as the sky going out, not a panel answering -- and
    // comes back alive the moment anyone moves (cosmos.js wakes it with a
    // flare). The eyes and the desk keep watching. It darkens too when the
    // tab goes away.
    const IDLE_DARK_MS = 5000;
    let darkensWhenIdle = false;
    const darkenBackdrop = () => {
        backgroundIdleTimer = 0;
        document.documentElement.classList.add('effects-background-idle');
        document.dispatchEvent(new Event('portfolio:backdrop-idle'));
    };
    const wakeEffectsBackground = () => {
        const root = document.documentElement;
        // Touching classList on every pointermove churns style + observers for
        // no reason; only clear the state when it is actually set.
        if (root.classList.contains('effects-background-idle')) {
            root.classList.remove('effects-background-idle');
            document.dispatchEvent(new Event('portfolio:backdrop-wake'));
        }
        clearBackgroundIdleTimer();
        if (darkensWhenIdle && !document.hidden) backgroundIdleTimer = window.setTimeout(darkenBackdrop, IDLE_DARK_MS);
    };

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
        // Don't score loading, a shader's first frame, or the animation that swaps two backgrounds.
        if (canTune() && (vaporRiftOpening
            || (effectsMode !== 'none' && wantedSky(effectsMode) !== showingSky))) {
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
                if (lower !== 'none') skyLook[lower] = skyLook[effectsMode];
                applyEffectsMode(lower, false, 'lag');
                return;
            }
            if (smoothWindows >= 5 && at < EFFECT_LEVELS.indexOf(supportedLevel(manualCeiling || 'high'))
                && now >= retryAfter[higher] && !inputActive(now)) {
                // This is a trial on the actual next renderer. The same three bad windows will
                // undo it and double the waiting time before that particular tier is tried again.
                trialTier = higher;
                trialStarted = now;
                if (effectsMode !== 'none') skyLook[higher] = skyLook[effectsMode];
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
        if (now < scrollPaintUntil) return slowWindows || effectsReason === 'lag' ? 50 : 1000 / 30;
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

    // What lies behind the glass (portfolio.css): at every level the still
    // sky, painted once; at Medium and High the living sky drawn over it
    // (cosmos.js), which is fetched the first time either wants it. A look
    // (the eye, the desk) brings its own and puts these away.
    const showOwnBackdrop = mode => {
        if (root.hasAttribute('data-no-fx')) return;
        darkensWhenIdle = true;
        stillSky.show();
        cosmos.show(mode);
        wakeEffectsBackground();
    };
    // ---- The other skies -------------------------------------------------
    // Clicking a background crack shuffles between each level's Eye and Space look.
    const SKIES = {
        iris: { level: 'medium', script: 'portfolioIris', file: 'iris.js' },
        ego: { level: 'high', script: 'portfolioEgo', file: 'ego.js' }
    };
    const EYES = { medium: 'iris', high: 'ego' };
    // Each level remembers its own look, carried across when sliding levels so switching
    // Medium/High keeps showing the active backdrop.
    const skyLook = { medium: 'eye', high: 'eye' };
    // Start with the eye shut until a page press wakes it; reduced-motion visits start still.
    // Each level remembers its own look, and changing levels does not wake a sleeping eye.
    let eyeAsleep = !reducedMotion.matches;
    const skippedSkies = new Set();
    const wantedSky = level => {
        const eye = EYES[level];
        return skyLook[level] === 'eye' && !skippedSkies.has(eye) ? eye : '';
    };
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
    const settle = animations => Promise.all(animations.map(animation => animation.finished.catch(() => {})));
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
        if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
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
        const want = wantedSky(effectsMode);
        const from = showingSky;
        const request = ++skyRequest;
        backgroundGrid.dataset.look = effectsMode;
        if (!want) {
            putSkyAway();
            showOwnBackdrop(effectsMode);
            return;
        }
        if (want === from) return;
        deferPerformanceSampling(PERFORMANCE_RESUME_DELAY_MS);
        let sky;
        try {
            sky = await loadSky(want);
        } catch {
            if (request !== skyRequest) return;
            skippedSkies.add(want);
            putSkyAway();
            showOwnBackdrop(effectsMode);
            return;
        }
        if (request !== skyRequest) return;
        try {
            await sky.prepare();
            // Moved on while it got ready: another level, or more presses. Not put away if it
            // is up after all, from an earlier press, for whatever comes next to take down.
            if (root.hasAttribute('data-no-fx') || wantedSky(effectsMode) !== want) {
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
            stillSky.hide();
            cosmos.hide();
            darkensWhenIdle = false;
            wakeEffectsBackground();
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
    /* Random world-crack in the background: a small thin hairline fracture that forms progressively
       over Eye or Space; clicking it opens the tear and shuffles between Eye and Space. */
    const VAPOR_RIFT_FIRST_MIN_MS = 3500;
    const VAPOR_RIFT_FIRST_SPREAD_MS = 3500;
    const VAPOR_RIFT_MIN_MS = 8000;
    const VAPOR_RIFT_SPREAD_MS = 7000;
    const VAPOR_RIFT_LIFE_MS = 9500;
    const VAPOR_RIFT_HIT_RADIUS = 72;
    let vaporRiftTimer = 0, vaporRiftEndTimer = 0, vaporRiftFadeTimer = 0;
    let activeVaporRift = null, vaporRiftOpening = false;

    const clearVaporRift = () => {
        clearTimeout(vaporRiftEndTimer);
        clearTimeout(vaporRiftFadeTimer);
        activeVaporRift?.light?.remove();
        vaporRiftEndTimer = vaporRiftFadeTimer = 0;
        vaporRiftOpening = false;
        delete root.dataset.vaporRiftHover;
        activeVaporRift?.element.remove();
        activeVaporRift = null;
    };
    const riftsEnabled = () => (effectsMode === 'medium' || effectsMode === 'high')
        && root.dataset.effectsRenderer === 'hardware' && !root.hasAttribute('data-no-fx');
    const canSpawnVaporRift = () => riftsEnabled() && !eyeAsleep
        && !reducedMotion.matches
        && !document.hidden
        && !vaporRiftOpening
        && !document.querySelector('.modal-overlay.active');

    const scheduleVaporRift = (soon = false) => {
        clearTimeout(vaporRiftTimer);
        vaporRiftTimer = 0;
        if (activeVaporRift && activeVaporRift.level !== effectsMode) clearVaporRift();
        if (!riftsEnabled() || eyeAsleep || reducedMotion.matches) return;
        const wait = soon
            ? VAPOR_RIFT_FIRST_MIN_MS + Math.random() * VAPOR_RIFT_FIRST_SPREAD_MS
            : VAPOR_RIFT_MIN_MS + Math.random() * VAPOR_RIFT_SPREAD_MS;
        vaporRiftTimer = window.setTimeout(() => {
            vaporRiftTimer = 0;
            spawnVaporRift();
        }, wait);
    };

    const pickVaporRiftPoint = () => {
        const w = document.documentElement.clientWidth || window.innerWidth;
        const h = window.innerHeight;
        const minX = Math.round(w * .22), maxX = Math.max(minX + 1, Math.round(w * .88));
        const minY = Math.max(108, Math.round(h * .16)), maxY = Math.max(minY + 1, Math.round(h * .84));
        const avoidText = `${ROUSE_IGNORES}, .hero-name, .hero-tagline, .hero-badge, .section-header, .bio-text`;
        let fallback = [Math.round(w * .74), Math.round(h * .48)];
        for (let attempt = 0; attempt < 16; attempt++) {
            const preferRight = attempt < 10 && w >= 900;
            const loX = preferRight ? Math.round(w * .48) : minX;
            const x = Math.round(loX + Math.random() * Math.max(1, maxX - loX));
            const y = Math.round(minY + Math.random() * (maxY - minY));
            fallback = [x, y];
            const under = document.elementFromPoint(x, y);
            if (!under || !under.closest?.(avoidText)) return fallback;
        }
        return fallback;
    };

    const mountVaporRift = () => {
        clearVaporRift();
        if (skyLook[effectsMode] === 'stars') wakeEffectsBackground();
        const [x, y] = pickVaporRiftPoint();
        const tilt = (-42 + Math.random() * 84).toFixed(1);
        const flip = Math.random() < .5 ? -1 : 1;
        const sizeScale = (.85 + Math.random() * .28).toFixed(2);
        const rift = document.getElementById('rift-template').content.firstElementChild.cloneNode(true);
        rift.style.left = `${x}px`;
        rift.style.top = `${y}px`;
        rift.style.setProperty('--crack-angle', `${tilt}deg`);
        rift.style.setProperty('--crack-flip', `${flip}`);
        rift.style.setProperty('--crack-scale', sizeScale);
        pageScrollProgress.before(rift);
        activeVaporRift = { element: rift, x, y, radius: VAPOR_RIFT_HIT_RADIUS, level: effectsMode };
        return activeVaporRift;
    };
    const spawnVaporRift = () => {
        if (!canSpawnVaporRift()) {
            scheduleVaporRift();
            return;
        }
        const { element: rift } = mountVaporRift();
        vaporRiftEndTimer = window.setTimeout(() => {
            vaporRiftEndTimer = 0;
            if (!activeVaporRift || activeVaporRift.element !== rift || vaporRiftOpening) return;
            rift.classList.add('is-fading');
            delete root.dataset.vaporRiftHover;
            vaporRiftFadeTimer = window.setTimeout(() => {
                clearVaporRift();
                scheduleVaporRift();
            }, 450);
        }, VAPOR_RIFT_LIFE_MS);
    };

    const triggerVaporEvent = async (fromSlider = false) => {
        if (!riftsEnabled() || document.hidden || vaporRiftOpening
            || document.querySelector('.modal-overlay.active')) return;
        if (!activeVaporRift && !fromSlider) return;
        const opening = activeVaporRift || mountVaporRift();
        vaporRiftOpening = true;
        clearTimeout(vaporRiftEndTimer);
        clearTimeout(vaporRiftFadeTimer);
        clearTimeout(vaporRiftTimer);
        vaporRiftEndTimer = vaporRiftFadeTimer = vaporRiftTimer = 0;
        delete root.dataset.vaporRiftHover;
        const rift = opening.element;
        if (!reducedMotion.matches) {
            rift.classList.remove('is-fading');
            rift.classList.add('is-opening');
            const light = document.createElement('div');
            light.className = 'rift-light';
            light.setAttribute('aria-hidden', 'true');
            opening.light = light;
            rift.before(light);
            light.style.setProperty('--rift-origin', `${opening.x}px ${opening.y}px`);
            await settle(light.getAnimations?.() || []);
        }
        if (activeVaporRift !== opening) return;
        rift.hidden = true;
        const nextLook = wantedSky(effectsMode) ? 'stars' : 'eye';
        skyLook.medium = skyLook.high = nextLook;
        eyeAsleep = nextLook === 'eye' && !reducedMotion.matches;
        await syncSkies();
        if (activeVaporRift !== opening) return;
        if (opening.light) {
            opening.light.classList.add('is-clearing');
            await settle(opening.light.getAnimations?.() || []);
        }
        if (activeVaporRift !== opening) return;
        clearVaporRift();
        scheduleVaporRift(true);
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
        scheduleVaporRift(true);
        scheduleEyeDoze();
    };
    /* Left alone, a woken eye shuts again: twenty seconds after the last press on the page
       its lids come down (the eyes' doze()) and it is asleep, as the page first had it, until
       the next press. Any press puts it off; a busy eye (still building, a project open, the
       tab away, a rift opening) is tried again a little later. */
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
        if (eyeAsleep || !eye || showingSky !== eye || skyLook[effectsMode] !== 'eye') return;
        const renderer = shownSkyRenderer;
        const busy = document.hidden || vaporRiftOpening || document.querySelector('.modal-overlay.active');
        if (busy || !renderer?.doze?.(() => {
            if (shownSkyRenderer !== renderer || showingSky !== eye) return;
            eyeAsleep = true;
            root.dataset.eyeAsleep = '';
        })) {
            scheduleEyeDoze(EYE_DOZE_RETRY_MS);
            return;
        }
        // No new cracks while it shuts; the press that wakes it schedules them again.
        clearVaporRift();
        clearTimeout(vaporRiftTimer);
        vaporRiftTimer = 0;
    }
    window.addEventListener('pointerdown', () => {
        if (eyeDozeTimer) scheduleEyeDoze();
    }, { passive: true });
    window.addEventListener('pointermove', event => {
        if (!activeVaporRift) {
            if (root.dataset.vaporRiftHover !== undefined) delete root.dataset.vaporRiftHover;
            return;
        }
        const overControl = !!event.target.closest?.(ROUSE_IGNORES);
        const inside = !overControl && Math.hypot(event.clientX - activeVaporRift.x, event.clientY - activeVaporRift.y) <= activeVaporRift.radius;
        if (inside) root.dataset.vaporRiftHover = '';
        else delete root.dataset.vaporRiftHover;
    }, { passive: true });
    document.addEventListener('portfolio:modal-open', () => {
        clearVaporRift();
        clearTimeout(vaporRiftTimer);
        vaporRiftTimer = 0;
    });
    document.addEventListener('portfolio:modal-close', () => {
        scheduleVaporRift();
    });
    document.addEventListener('click', event => {
        if (event.button || event.target.closest?.(ROUSE_IGNORES)) return;
        if (eyeAsleep) {
            rouseEye(event.clientX, event.clientY);
            return;
        }
        if (activeVaporRift && Math.hypot(event.clientX - activeVaporRift.x, event.clientY - activeVaporRift.y) <= activeVaporRift.radius) {
            triggerVaporEvent();
        }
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
            wakeEffectsBackground();
            syncSkies();
            if (effectsMode === mode) scheduleVaporRift(!eyeAsleep);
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
    const currentLook = () => skyLook[effectsMode === 'none' ? 'high' : effectsMode];
    window.portfolioAdmin = {
        state: () => ({
            level: effectsMode,
            reason: effectsReason,
            renderer: root.dataset.effectsRenderer || 'pending',
            rendererCeiling: root.dataset.rendererCeiling || 'high',
            ceiling: manualCeiling || 'automatic',
            look: currentLook(),
            eye: effectsMode === 'none' || currentLook() !== 'eye' ? 'hidden' : eyeAsleep ? 'asleep' : 'awake',
            locked: adminLock,
            switching: vaporRiftOpening,
            crack: !!activeVaporRift,
            reducedMotion: reducedMotion.matches
        }),
        levels: () => EFFECT_LEVELS.filter(level => level === supportedLevel(level)),
        // Held there until unlocked or put back on automatic.
        setLevel(level) {
            if (root.dataset.effectsRenderer !== 'hardware' || !EFFECT_LEVELS.includes(level) || level !== supportedLevel(level)) return false;
            adminLock = true;
            resetPerformanceTuning();
            if (level !== 'none' && effectsMode !== 'none') skyLook[level] = skyLook[effectsMode];
            applyEffectsMode(level, false, 'manual');
            return true;
        },
        // Through a crack, as every switch of look is; at None there is nothing to cross.
        setLook(look) {
            if (!['eye', 'stars'].includes(look) || look === currentLook()) return false;
            if (!riftsEnabled()) {
                skyLook.medium = skyLook.high = look;
                eyeAsleep = look === 'eye' && !reducedMotion.matches;
                return true;
            }
            triggerVaporEvent(true);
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
        crack() {
            if (!riftsEnabled() || vaporRiftOpening || activeVaporRift) return false;
            clearTimeout(vaporRiftTimer);
            vaporRiftTimer = 0;
            spawnVaporRift();
            return !!activeVaporRift;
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
        if (document.hidden) {
            clearBackgroundIdleTimer();
            clearVaporRift();
            clearTimeout(vaporRiftTimer);
            vaporRiftTimer = 0;
            document.documentElement.classList.add('effects-background-idle');
        } else {
            wakeEffectsBackground();
            scheduleVaporRift();
            startPerformanceMonitor();
        }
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
        stillSky = setupStillSky(backgroundGrid, reducedMotion, useNoEffects);
        cosmos = setupDeferredCosmos(document.querySelector('.cosmos'), stillSky, useNoEffects);
        cursor = setupCursorEffects(cursorDot, reducedMotion);
        setupPointerReactiveSurfaces(reducedMotion);
        setupSteadyLift();
    }

    function stopBackdrops() {
        ++skyRequest;
        clearTimeout(vaporRiftTimer);
        clearVaporRift();
        putSkyAway();
        fx.stop();
        cosmos?.hide();
        stillSky?.hide();
        cursor?.setEnabled(false);
        retargetPointerSurfaces();
        darkensWhenIdle = false;
        clearBackgroundIdleTimer();
        root.classList.remove('effects-background-idle');
        const template = document.getElementById('background-effects');
        for (const layer of document.querySelectorAll('body > .background-grid, body > .sky-life, body > .cosmos')) {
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
        wakeEffectsBackground();
        syncSkies();
    });

    function limitToMedium() {
        if (root.dataset.effectsRenderer !== 'hardware' || root.dataset.rendererCeiling === 'medium') return;
        root.dataset.rendererCeiling = 'medium';
        storeEffects('sessionStorage', rendererCeilingKey, 'medium');
        if (effectsMode === 'high') {
            skyLook.medium = skyLook.high;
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
        if (event.target.matches?.('.iris-eye, .ego-scene, .cosmos, .switch-fx')) useNoEffects();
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
        // A testing hook, as window.__glassForce is in glass.js: a worker is
        // out of reach of what the perf tools lay over the page.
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
    let highEffectsTouchSwipeActive = false;
    let touchSwipeReleased = false;
    const queueHighEffectsMovement = event => {
        wakeEffectsBackground();
        if (effectsMode !== 'high' || root.dataset.effectsRenderer !== 'hardware') return;
        latestPointerEvent = event;
        if (pointerFrame) return;
        pointerFrame = requestAnimationFrame(() => {
            // The cursor dot. The sky reads the pointer for itself (cosmos.js).
            cursor.move(latestPointerEvent);
            pointerFrame = 0;
        });
    };
    window.addEventListener('pointermove', queueHighEffectsMovement, { passive: true });
    // A finger wakes the backdrop as the cursor does. A swipe that has let go
    // leaves the page gliding on, and the glide is not someone there.
    window.addEventListener('touchstart', () => {
        highEffectsTouchSwipeActive = false;
        touchSwipeReleased = false;
        wakeEffectsBackground();
    }, { passive: true });
    window.addEventListener('touchmove', event => {
        if (!event.touches.length && !event.changedTouches.length) return;
        if (effectsMode === 'high') highEffectsTouchSwipeActive = true;
        wakeEffectsBackground();
    }, { passive: true });
    ['touchend', 'touchcancel'].forEach(eventName => {
        window.addEventListener(eventName, event => {
            if (event.touches.length || !highEffectsTouchSwipeActive) return;
            highEffectsTouchSwipeActive = false;
            touchSwipeReleased = true;
            wakeEffectsBackground();
        }, { passive: true });
    });
    window.addEventListener('pointerdown', wakeEffectsBackground, { passive: true });
    window.addEventListener('keydown', wakeEffectsBackground, { passive: true });
    window.addEventListener('wheel', () => {
        touchSwipeReleased = false;
        wakeEffectsBackground();
    }, { passive: true });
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
        if (!touchSwipeReleased) wakeEffectsBackground();
        if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScrollMotion);
    }, { passive: true });
    window.addEventListener('resize', () => { measureMaxScroll(); updateScrollMotion(); }, { passive: true });
    updateScrollMotion();
    const revealObserver = new IntersectionObserver(entries => {
        entries.forEach(entry => { if (entry.isIntersecting) entry.target.classList.add('in-view'); });
    }, { threshold: .12 });
    document.querySelectorAll('main .section').forEach(section => revealObserver.observe(section));
    document.getElementById('current-year').textContent = new Date().getFullYear();
    setupMobileNav();
    setupImageRecovery();
    // `no-cache` revalidates rather than trusting the cached copy: a stale data
    // file naming images that have since been renamed is the one way a correct
    // deploy can still render a grid full of broken pictures.
    // While it is on its way the sections below About stay waiting for it
    // past index.html's four seconds, up to ten: on a slow connection they
    // would otherwise show up empty and be pushed down when it lands.
    window.portfolioDataPending = true;
    // The three faces nothing is drawn in until the data has rendered. Left to
    // the cards to ask for, they are still arriving when the cards are measured
    // (setupProjectCardFit), so every visit measured the cards all over again.
    // They are on their way here before the data is, and on a return visit in
    // by the time it lands. The page draws in all three, so this costs no bytes.
    ['800 1em "Barlow Condensed"', '400 1em "Font Awesome 6 Free"', '400 1em "Font Awesome 6 Brands"']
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
            renderContent(data);
            setupSite3d(data.view3d, data.projects);
            renderProfile(data.profile);
            renderAbout(data.about);
            renderSkills(data.skills);
            renderFeaturedProjects(data.projects);
            renderProjectCollections(data.collections, data.projects);
            // The sections that waited for the data appear in this frame,
            // already at their full size (see .awaiting-data, index.html).
            window.portfolioDataPending = false;
            document.documentElement.classList.remove('awaiting-data');
            revealLinkedSection();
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
// once they go back to being skipped off screen.
function revealLinkedSection() {
    let target = null;
    try { target = document.getElementById(decodeURIComponent(window.location.hash.slice(1))); } catch (error) { return; }
    if (!target || !target.closest('main')) return;
    const toggle = target.matches('.project-collection') ? target.querySelector('.collection-toggle') : null;
    if (toggle?.getAttribute('aria-expanded') === 'false') toggle.click();
    const sections = [...document.querySelectorAll('main .section')];
    sections.forEach(section => { section.style.contentVisibility = 'visible'; });
    // Correct an incoming deep link immediately; let an in-page click follow the CSS motion preference.
    target.scrollIntoView({ block: 'start', behavior: location.hash === portfolioEntryHash ? 'instant' : 'auto' });
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
        sections.forEach(section => section.style.removeProperty('content-visibility'));
    }));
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

// ---- The still sky (every level) -------------------------------------------------
// A sky that asks almost nothing: deep space, nebulae, a band of stars and thousands
// more, drawn once into a picture off the page's thread and laid on one fixed layer
// (.background-grid::before, portfolio.css), so a scroll slides the page over it without
// drawing anything. At Low it is all there is, with four stars that brighten and fade
// very slowly and a slow shooting star now and then, every one a compositor animation.
// Medium and High draw the living sky over it (cosmos.js), which is handed the picture
// so that its black holes bend the stars actually there. One seed a visit, so it is the
// same sky every time it comes back.
//
// The drawing stands alone, with nothing from outside it but its arguments: its source
// text is what the worker below runs. Where the galaxy stands is set out here, in
// cosmos.js and in portfolio.css, and they have to agree.
// Medium's (full) has a spiral with a dark heart, far galaxies and clouds of dust;
// cosmos.js makes the heart a hole that feeds. `spot` is where this visit's galaxy stands
// (setupStillSky), anywhere across the screen, and everything bright is spread wide with
// it; without one (Low, as Aloe settled it) the glow is off to the right, the words'
// side kept quiet. With `live` false -- no
// cosmos.js on this machine -- it has the black holes and the dying
// star painted in too, which cosmos.js otherwise floats over it.
function* paintGalaxySky(context, width, height, seed, full, live, dark, spot) {
    const TAU = Math.PI * 2;
    let state = seed;
    const random = () => {
        state = (state + 0x6D2B79F5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    // Three draws averaged: a bell between -1 and 1, for anything that gathers.
    const bell = () => (random() + random() + random() - 1.5) / 1.5;
    const tall = height >= width * 1.1;
    const [gxShare, gyShare] = spot || (tall ? [.64, .28] : [.76, .5]);
    const gx = width * gxShare, gy = height * gyShare;
    const span = Math.max(width, height);
    // The page's words run down the left; what lies behind them is kept quiet.
    const quiet = x => (tall ? .6 : spot ? .8 + .2 * Math.min(1, Math.max(0, (x / width - .1) / .5)) : .36 + .64 * Math.min(1, Math.max(0, (x / width - .1) / .5)));
    // Dark: darker still and nearly without colour, as High was before the levels shared
    // it: what colour there is kept to a trace, and all of it dimmer. Every level asks for it.
    const tone = dark ? (rgb, dim = .62) => {
        const [r, g, b] = rgb.split(',').map(Number), l = r * .3 + g * .59 + b * .11;
        return [r, g, b].map(v => Math.round((l + (v - l) * .28) * dim)).join(',');
    } : rgb => rgb;
    // The deep: near black, lifting a little toward the galaxy.
    const deep = context.createRadialGradient(gx, gy, 0, gx, gy, span);
    deep.addColorStop(0, dark ? '#07070b' : '#0a0b16');
    deep.addColorStop(.38, dark ? '#030305' : '#05050c');
    deep.addColorStop(1, dark ? '#000000' : '#010103');
    context.fillStyle = deep;
    context.fillRect(0, 0, width, height);
    const puff = (x, y, radius, rgb, alpha, squash, angle) => {
        context.save();
        context.translate(x, y);
        context.rotate(angle);
        context.scale(1, squash);
        const light = context.createRadialGradient(0, 0, 0, 0, 0, radius);
        rgb = tone(rgb);
        light.addColorStop(0, `rgba(${rgb},${alpha})`);
        light.addColorStop(.4, `rgba(${rgb},${alpha * .45})`);
        light.addColorStop(1, `rgba(${rgb},0)`);
        context.fillStyle = light;
        context.fillRect(-radius, -radius, radius * 2, radius * 2);
        context.restore();
    };
    // Nebulae: each a drifting trail of soft light in two or three colours, added up.
    // Dark and cold: colour only where something is burning, and not much of it.
    const violet = '70,52,140', magenta = '110,40,96', blue = '40,64,140', teal = '30,86,104';
    const ember = '150,70,46', rose = '130,46,70';
    const glow = dark ? .5 : full ? .6 : .72;
    function* nebula(x, y, reach, palette, puffs, strength) {
        let px = x, py = y, heading = random() * TAU;
        for (let i = 0; i < puffs; i++) {
            if (i % 4 === 0) yield;
            heading += bell() * 1.1;
            px += Math.cos(heading) * reach * .07;
            py += Math.sin(heading) * reach * .07;
            const rgb = palette[Math.floor(random() * palette.length)];
            puff(px, py, reach * (.1 + random() * .28), rgb, strength * (.5 + random()) * quiet(px), .35 + random() * .65, random() * TAU);
        }
    }
    context.globalCompositeOperation = 'lighter';
    yield* nebula(gx + span * .08, gy - height * .2, span * .5, [violet, magenta, blue], 46, .05 * glow);
    yield* nebula(gx - span * .06, gy + height * .22, span * .42, [blue, teal, violet], 40, .045 * glow);
    yield* nebula(width * .12, height * .88, span * .34, [teal, blue], 26, .035 * glow);
    yield* nebula(width * (tall ? .2 : .34), height * .08, span * .3, [violet, rose], 22, .028 * glow);
    yield* nebula(width * .95, height * .92, span * .3, [ember, rose, magenta], 24, .03 * glow);
    // Dark dust drifting across the brightest of it.
    context.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 26; i++) {
        if (i % 4 === 0) yield;
        const along = random() - .5;
        puff(gx + along * span * .9 + bell() * 60, gy - along * height * .3 + bell() * height * .2,
            30 + random() * 110, '4,4,10', .12 + random() * .16, .25 + random() * .4, -.5 + bell() * .5);
    }
    // The band: long and faint, corner to corner, with a third of the stars along it.
    const bandAngle = -.5 + bell() * .1;
    const bandCos = Math.cos(bandAngle), bandSin = Math.sin(bandAngle);
    const bandX = width * .5, bandY = height * .55, bandWidth = Math.min(width, height) * .16;
    context.globalCompositeOperation = 'lighter';
    puff(bandX, bandY, span * .8, '170,186,255', .05, .14, bandAngle);
    // Stars. Most are faint, a few are bright with a halo, and the brightest catch the
    // light in long spikes.
    const colors = ['224,237,255', '190,214,255', '246,226,196', '214,206,240', '240,244,250', '255,206,160', '200,220,255', '255,186,170'];
    // The stars keep their brightness; only their colour goes.
    const colour = () => tone(colors[Math.floor(random() ** 1.7 * colors.length)], 1);
    const spike = (x, y, dx, dy, length, rgb, alpha, thick) => {
        const line = context.createLinearGradient(x - dx * length, y - dy * length, x + dx * length, y + dy * length);
        line.addColorStop(0, `rgba(${rgb},0)`);
        line.addColorStop(.5, `rgba(${rgb},${alpha})`);
        line.addColorStop(1, `rgba(${rgb},0)`);
        context.strokeStyle = line;
        context.lineWidth = thick;
        context.beginPath();
        context.moveTo(x - dx * length, y - dy * length);
        context.lineTo(x + dx * length, y + dy * length);
        context.stroke();
    };
    const star = (x, y, radius, alpha, rgb) => {
        if (radius > .9) {
            const reach = radius * 7;
            const halo = context.createRadialGradient(x, y, 0, x, y, reach);
            halo.addColorStop(0, `rgba(${rgb},${alpha * .45})`);
            halo.addColorStop(.3, `rgba(${rgb},${alpha * .12})`);
            halo.addColorStop(1, `rgba(${rgb},0)`);
            context.fillStyle = halo;
            context.fillRect(x - reach, y - reach, reach * 2, reach * 2);
        }
        context.fillStyle = `rgba(${rgb},${alpha})`;
        context.beginPath();
        context.arc(x, y, radius, 0, TAU);
        context.fill();
        if (radius > 1.55) {
            const long = radius * (9 + random() * 8);
            spike(x, y, 1, 0, long, rgb, alpha * .55, Math.max(.5, radius * .28));
            spike(x, y, 0, 1, long * .8, rgb, alpha * .55, Math.max(.5, radius * .28));
        }
    };
    const count = Math.round(width * height / 640);
    for (let i = 0; i < count; i++) {
        if (i % 64 === 0) yield;
        let x = random() * width, y = random() * height;
        if (random() < .3) {
            const along = (random() - .5) * span * 1.5, across = bell() * bandWidth;
            x = bandX + along * bandCos - across * bandSin;
            y = bandY + along * bandSin + across * bandCos;
            if (x < 0 || x > width || y < 0 || y > height) continue;
        }
        star(x, y, .28 + random() ** 4.2 * 1.9, (.2 + random() ** 1.4 * .75) * (.55 + .45 * quiet(x)), colour());
    }
    // A few clusters: a haze with a knot of faint stars in it.
    for (let c = 0; c < 3; c++) {
        const cx = width * (spot ? .04 + random() * .92 : .3 + random() * .66), cy = height * (.1 + random() * .8);
        puff(cx, cy, 70, '220,230,255', .05, 1, 0);
        const stars = 30 + Math.floor(random() * 24);
        for (let i = 0; i < stars; i++) {
            star(cx + bell() * 50, cy + bell() * 50, .26 + random() ** 3 * .7, .25 + random() * .5, colour());
        }
    }
    if (full) {
        const blot = (x, y, radius, rgb, alpha, squash = 1, angle = 0) => puff(x, y, radius, rgb, alpha, squash, angle);
        // Clouds of dust across the light, darker than the dark.
        context.globalCompositeOperation = 'source-over';
        for (let i = 0; i < 18; i++) {
            blot(width * random(), height * random(), 60 + random() * 200, '1,1,4', .22 + random() * .2, .3 + random() * .5, random() * TAU);
        }
        // Far galaxies, small and tilted, each a core and a fainter disc.
        context.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 16; i++) {
            const x = width * (.02 + random() * .96), y = height * random(), size = 5 + random() ** 2 * 24;
            const squash = .2 + random() * .6, angle = random() * TAU, warm = random() < .35;
            blot(x, y, size, warm ? '170,140,110' : '120,140,180', .07 + random() * .07, squash, angle);
            blot(x, y, size * .28, warm ? '240,210,180' : '210,220,245', .22, squash, angle);
        }
        // The spiral, where the living one stands at High: pale arms, heavy
        // dust, and at its heart not a light but a hole, with fire round it.
        const radius = (tall ? Math.min(width * 1.25, height * .64) : Math.min(width * .64, height * 1.28)) * .46;
        const unit = radius / 400;
        context.save();
        context.translate(gx, gy);
        context.rotate(-.42);
        context.scale(1, .42);
        const turnAt = u => Math.log(Math.max(u, .07) / .07) / .46;
        const at = (u, angle) => [Math.cos(angle) * u * radius, Math.sin(angle) * u * radius];
        context.globalCompositeOperation = 'lighter';
        blot(0, 0, radius * 1.1, '50,58,96', .12);
        blot(0, 0, radius * .34, '150,128,110', .12);
        for (let arm = 0; arm < 2; arm++) {
            for (let u = .07; u < 1; u += .008) {
                yield;
                const [x, y] = at(u + bell() * .03, arm * Math.PI + turnAt(u) + bell() * .1);
                blot(x, y, (10 + random() * 22) * unit, '110,124,160', .05 * (1.1 - u * .6));
            }
        }
        for (let i = 0; i < 2600; i++) {
            if (i % 128 === 0) yield;
            const arm = random() < .5 ? 0 : Math.PI, onArm = random() < .7;
            const u = onArm ? .07 + random() ** .8 * .93 : Math.abs(bell()) * .3;
            const angle = onArm ? arm + turnAt(u) + bell() * (.05 + u * .1) : random() * TAU;
            const [x, y] = at(u, angle);
            context.fillStyle = `rgba(${tone(random() < .8 ? '205,215,235' : '235,215,195', .85)},${(.25 + random() * .6).toFixed(2)})`;
            context.fillRect(x, y, unit * 1.6, unit * 1.6);
        }
        for (let i = 0; i < 26; i++) {
            const u = .25 + random() * .7;
            const [x, y] = at(u, (random() < .5 ? 0 : Math.PI) + turnAt(u) + bell() * .08);
            blot(x, y, (4 + random() * 7) * unit, '170,36,56', .45);
        }
        context.globalCompositeOperation = 'source-over';
        for (let arm = 0; arm < 2; arm++) {
            for (let u = .1; u < .92; u += .007) {
                yield;
                const [x, y] = at(u + bell() * .015, arm * Math.PI + turnAt(u) - .24 + bell() * .05);
                blot(x, y, (7 + random() * 13) * unit, '2,1,5', .22 + random() * .22);
            }
        }
        context.globalCompositeOperation = 'lighter';
        const fire = context.createRadialGradient(0, 0, radius * .03, 0, 0, radius * .1);
        fire.addColorStop(0, 'rgba(0,0,0,0)');
        fire.addColorStop(.25, 'rgba(255,186,120,.55)');
        fire.addColorStop(.55, 'rgba(220,100,50,.22)');
        fire.addColorStop(1, 'rgba(120,40,20,0)');
        context.fillStyle = fire;
        context.fillRect(-radius * .1, -radius * .1, radius * .2, radius * .2);
        context.globalCompositeOperation = 'source-over';
        context.fillStyle = '#000000';
        context.beginPath();
        context.arc(0, 0, radius * .034, 0, TAU);
        context.fill();
        context.restore();
        // What cosmos.js floats over the picture, when it is not there to.
        if (!live) {
            // Black holes: nothing at all, and a disc of gas it lights as it pulls it in.
            const holes = tall ? [[.22, .62, 22], [.8, .84, 14]] : [[.46, .82, 26], [.93, .16, 16], [.58, .2, 11]];
            for (const [hx, hy, size] of holes) {
                const x = width * hx + bell() * 20, y = height * hy + bell() * 20, r = size * (.8 + random() * .4);
                const tilt = -.3 + random() * .6;
                context.globalCompositeOperation = 'lighter';
                blot(x, y, r * 4, '120,60,30', .1);
                context.save();
                context.translate(x, y);
                context.rotate(tilt);
                context.scale(1, .28);
                const disc = context.createRadialGradient(0, 0, r * 1.15, 0, 0, r * 3.4);
                disc.addColorStop(0, 'rgba(255,214,170,.7)');
                disc.addColorStop(.3, 'rgba(240,140,70,.35)');
                disc.addColorStop(1, 'rgba(120,40,20,0)');
                context.fillStyle = disc;
                context.fillRect(-r * 3.4, -r * 3.4, r * 6.8, r * 6.8);
                context.restore();
                context.globalCompositeOperation = 'source-over';
                context.fillStyle = '#000000';
                context.beginPath();
                context.arc(x, y, r, 0, TAU);
                context.fill();
            }
            // A star dying, deep red, with the shells it threw off standing round it.
            const [sx, sy] = tall ? [width * .82, height * .07] : [width * .67, height * .09];
            context.globalCompositeOperation = 'lighter';
            blot(sx, sy, 34, '170,40,30', .22);
            blot(sx, sy, 6, '255,150,110', .9);
            for (let i = 1; i <= 3; i++) {
                context.strokeStyle = `rgba(200,60,44,${(.3 / i).toFixed(3)})`;
                context.lineWidth = 2 + i;
                context.beginPath();
                context.ellipse(sx, sy, 16 * i + bell() * 3, 15 * i + bell() * 3, random() * TAU, 0, TAU);
                context.stroke();
            }
        }
        // A galaxy seen edge on, a dark lane through the middle of it.
        const [ex, ey] = tall ? [width * .32, height * .42] : [width * .34, height * .72];
        const edgeAngle = -.2 + bell() * .3;
        blot(ex, ey, 80, '190,180,160', .2 * quiet(ex) + .05, .1, edgeAngle);
        blot(ex, ey, 14, '245,230,205', .55, .45, edgeAngle);
        context.globalCompositeOperation = 'source-over';
        blot(ex, ey, 72, '1,1,3', .7, .025, edgeAngle);
    }
    // Darker toward the edges.
    context.globalCompositeOperation = 'source-over';
    const edge = context.createRadialGradient(width / 2, height * .45, Math.min(width, height) * .35,
        width / 2, height * .45, Math.hypot(width, height) * .62);
    edge.addColorStop(0, 'rgba(2,2,6,0)');
    edge.addColorStop(1, 'rgba(0,0,2,.7)');
    context.fillStyle = edge;
    context.fillRect(0, 0, width, height);
}

// A worker, written out here so the page fetches nothing for it: it draws the picture
// on a canvas of its own, encodes it and goes away again.
const stillSkyWorkerSource = () => `
    const paint = ${paintGalaxySky};
    onmessage = async ({ data: { width, height, ratio, seed, full, live, dark, spot } }) => {
        try {
            const canvas = new OffscreenCanvas(Math.round(width * ratio), Math.round(height * ratio));
            const context = canvas.getContext('2d');
            context.setTransform(ratio, 0, 0, ratio, 0, 0);
            const sky = paint(context, width, height, seed, full, live, dark, spot);
            while (!sky.next().done) { /* The worker has the thread to itself. */ }
            postMessage(await canvas.convertToBlob({ type: 'image/png' }));
        } catch (error) {
            postMessage(null);
        }
    };`;
function setupStillSky(layer, reducedMotion, useNoEffects) {
    const seed = Math.floor(Math.random() * 4294967296);
    const idle = window.requestIdleCallback || (callback => window.setTimeout(callback, 1));
    // `adopted`: the build whose picture is on the layer. `fading`: the picture before it,
    // while it fades out. `stopBuild`: ends the build under way, when a newer one starts.
    let wanted = false, url = '', job = 0, adopted = 0, fading = '', stopBuild = null, resizeTimer = 0, releaseTimer = 0, swapTimer = 0;
    let drawnWidth = 0, drawnHeight = 0, drawnRatio = 0, drawnFull = false, drawnLive = true, drawnDark = false, drawnSpot = false;
    // Whether cosmos.js is drawing over this; until it is found it cannot, it is taken to.
    let live = true;
    const root = document.documentElement;
    // Medium's things are painted in; so are they at High where cosmos.js cannot run, so
    // that High never shows less than Medium.
    const wantFull = () => root.dataset.effects === 'medium' || (!live && root.dataset.effects === 'high');
    // Every level the same dark sky; Low only shows it dimmer (portfolio.css).
    const wantDark = () => true;
    // Where this visit's galaxy stands, as shares of the screen: anywhere across it, one visit
    // behind the words and the next off to a side, and the bright things spread wide with it.
    // cosmos.js stands High's living galaxy and Medium's feeding heart there too. Low keeps
    // its sky as Aloe settled it.
    const across = (seed >>> 3) % 997 / 997, down = (seed >>> 13) % 991 / 991;
    const skySpot = tall => (tall ? [.3 + across * .4, .2 + down * .16] : [.2 + across * .6, .34 + down * .3]);
    window.portfolioSkySpot = skySpot;
    const wantSpot = (width, height) => (root.dataset.effects === 'low' ? null : skySpot(height >= width * 1.1));

    // What moves on it, at Low (the other levels hide it): four stars that glint and a
    // shooting star. Where the glints stand is part of the visit's sky too.
    const life = document.querySelector('.sky-life');
    {
        let state = seed ^ 0x2545f491;
        const random = () => {
            state = (state + 0x6D2B79F5) | 0;
            let t = Math.imul(state ^ (state >>> 15), 1 | state);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        for (const glint of life.querySelectorAll('.sky-glint')) {
            // Most of them off to the right, clear of the page's words.
            const x = random() < .72 ? 44 + random() * 54 : 2 + random() * 42;
            const y = 4 + random() * 92;
            // A draw no longer used, kept so each visit's glints stand and turn where they did.
            random();
            glint.style.cssText = `--x:${x.toFixed(1)}%;--y:${y.toFixed(1)}%;--slow:${(16 + random() * 14).toFixed(2)}s;--delay:${(-random() * 30).toFixed(2)}s`;
        }
    }
    const syncLifeSpot = () => {
        const tall = window.innerHeight >= window.innerWidth * 1.1;
        const [sx, sy] = skySpot(tall);
        life.style.setProperty('--sky-spot-x', `${(sx * 100).toFixed(2)}%`);
        life.style.setProperty('--sky-spot-y', `${(sy * 100).toFixed(2)}%`);
    };
    syncLifeSpot();
    const shooter = life.querySelector('.sky-shooting');
    shooter.addEventListener('animationend', () => shooter.classList.remove('is-shooting'));
    const living = () => wanted && !life.hidden && !document.hidden && !reducedMotion.matches;

    // Shooting star cadence by level (High/Medium animate only when cosmos.js falls back).
    let shootTimer = 0, resting = false;
    const shoot = fromLeft => {
        shooter.style.setProperty('--from-x', `${(fromLeft ? 8 + Math.random() * 30 : 45 + Math.random() * 50).toFixed(1)}vw`);
        shooter.style.setProperty('--from-y', `${(4 + Math.random() * 40).toFixed(1)}vh`);
        shooter.style.setProperty('--angle', `${(fromLeft ? 18 + Math.random() * 22 : 140 + Math.random() * 22).toFixed(1)}deg`);
        shooter.style.setProperty('--travel', `${(18 + Math.random() * 22).toFixed(1)}vmax`);
        shooter.classList.remove('is-shooting');
        void shooter.offsetWidth;
        shooter.classList.add('is-shooting');
    };
    const scheduleShot = () => {
        clearTimeout(shootTimer);
        const level = root.dataset.effects;
        const fallbackActive = !live && (level === 'medium' || level === 'high');
        if ((level !== 'low' && !fallbackActive) || reducedMotion.matches) return;
        const wait = level === 'high' ? 4000 + Math.random() * 4000
            : level === 'medium' ? 9000 + Math.random() * 7000
                : 18000 + Math.random() * 16000;
        shootTimer = window.setTimeout(() => {
            if (living() && !resting) shoot(Math.random() < .35);
            if (wanted) scheduleShot();
        }, wait);
    };
    let resumeMotion = 0;
    const pauseForInput = () => {
        if (life.hidden || root.dataset.effectsRenderer !== 'software' || reducedMotion.matches) return;
        if (!resumeMotion) life.classList.add('is-handling-input');
        clearTimeout(resumeMotion);
        resumeMotion = setTimeout(() => {
            life.classList.remove('is-handling-input');
            resumeMotion = 0;
        }, 180);
    };
    for (const type of ['wheel', 'scroll', 'touchmove', 'pointerdown', 'keydown']) {
        window.addEventListener(type, pauseForInput, { capture: true, passive: true });
    }
    const rest = () => {
        resting = true;
        life.classList.add('is-resting');
    };
    const wake = () => {
        resting = false;
        life.classList.remove('is-resting');
    };
    document.addEventListener('portfolio:modal-open', rest);
    document.addEventListener('portfolio:modal-close', wake);

    // The picture as cosmos.js takes it: the image, and the size it was drawn for.
    const handOver = detail => {
        window.portfolioStillSky = detail;
        document.dispatchEvent(new CustomEvent('portfolio:sky-picture', { detail }));
    };
    // The finished picture, decoded and laid on the layer; it fades in once it is ready,
    // and one that takes the place of another fades over it (.background-grid::after).
    const adopt = (blob, ticket) => {
        if (!blob || ticket !== job) return;
        const next = URL.createObjectURL(blob);
        const picture = new Image();
        picture.src = next;
        picture.decode().catch(() => {}).then(() => {
            if (ticket !== job) {
                URL.revokeObjectURL(next);
                return;
            }
            const previous = url;
            url = next;
            adopted = ticket;
            if (previous) {
                clearTimeout(swapTimer);
                // One still fading out from a swap a moment ago is done with now; left to its
                // cleared timer, its picture would be held for the rest of the visit.
                if (fading) URL.revokeObjectURL(fading);
                fading = previous;
            }
            if (previous && 'sky' in layer.dataset) {
                layer.style.setProperty('--still-sky-old', `url("${previous}")`);
                delete layer.dataset.swap;
                void layer.offsetWidth;
                layer.dataset.swap = '';
            }
            layer.style.setProperty('--still-sky', `url("${next}")`);
            layer.dataset.sky = '';
            if (wanted) life.hidden = false;
            handOver({ picture, width: drawnWidth, height: drawnHeight });
            if (previous) {
                swapTimer = window.setTimeout(() => {
                    delete layer.dataset.swap;
                    layer.style.removeProperty('--still-sky-old');
                    URL.revokeObjectURL(previous);
                    fading = '';
                }, 1000);
            }
        });
    };
    // Stars can be upscaled while the foreground keeps its native resolution.
    const softwareRatio = () => Math.min(1, 1440 / Math.max(1, window.innerWidth, window.innerHeight));
    const targetRatio = () => !live || root.dataset.effectsRenderer === 'software' ? softwareRatio()
        : Math.min(window.devicePixelRatio || 1, root.dataset.effects === 'low' ? 1 : 1.5);
    // Without a worker, yield between drawing batches so scrolling and presses get a turn.
    const buildHere = (width, height, ratio, ticket) => {
        ratio = Math.min(ratio, softwareRatio());
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        const context = canvas.getContext('2d');
        if (!context) return useNoEffects();
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
        const sky = paintGalaxySky(context, width, height, seed, wantFull(), live, wantDark(), wantSpot(width, height));
        const drawSlice = () => {
            if (ticket !== job) return;
            const end = performance.now() + 4;
            do {
                if (sky.next().done) {
                    canvas.toBlob(blob => adopt(blob, ticket), 'image/png');
                    return;
                }
            } while (performance.now() < end);
            idle(drawSlice, { timeout: 120 });
        };
        idle(drawSlice, { timeout: 120 });
    };
    const build = () => {
        const width = window.innerWidth, height = window.innerHeight;
        const ratio = targetRatio();
        const ticket = ++job;
        drawnWidth = width; drawnHeight = height; drawnRatio = ratio; drawnFull = wantFull(); drawnLive = live; drawnDark = wantDark(); drawnSpot = !!wantSpot(width, height);
        // A build still painting a picture nobody will take is stopped, not left to finish:
        // on Low's dual core it would be painting against the page.
        stopBuild?.();
        stopBuild = null;
        if (!('OffscreenCanvas' in window) || !('Worker' in window)) {
            buildHere(width, height, ratio, ticket);
            return;
        }
        let worker = null, source = '';
        const finish = () => {
            worker?.terminate();
            worker = null;
            if (source) URL.revokeObjectURL(source);
            source = '';
        };
        stopBuild = finish;
        const fallBack = () => {
            finish();
            if (ticket === job) buildHere(width, height, ratio, ticket);
        };
        try {
            source = URL.createObjectURL(new Blob([stillSkyWorkerSource()], { type: 'text/javascript' }));
            worker = new Worker(source);
        } catch (error) {
            fallBack();
            return;
        }
        worker.onerror = fallBack;
        worker.onmessage = ({ data }) => {
            if (!data) {
                fallBack();
                return;
            }
            finish();
            adopt(data, ticket);
        };
        worker.postMessage({ width, height, ratio, seed, full: wantFull(), live, dark: wantDark(), spot: wantSpot(width, height) });
    };
    // Sized to cover the window, so a phone's address bar sliding away only trims an
    // edge; a new shape, a new zoom or a level that wants it sharper or fuller draws it
    // again.
    const reshaped = () => window.innerWidth !== drawnWidth
        || Math.abs(window.innerHeight / drawnHeight - 1) > .2
        || targetRatio() !== drawnRatio
        || wantFull() !== drawnFull
        || wantDark() !== drawnDark
        || !!wantSpot(window.innerWidth, window.innerHeight) !== drawnSpot
        || (drawnFull && live !== drawnLive);
    const buildIfNeeded = () => { if (wanted && reshaped()) build(); };
    window.addEventListener('resize', () => {
        syncLifeSpot();
        if (!wanted) return;
        clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(buildIfNeeded, 250);
    }, { passive: true });

    const release = () => {
        delete layer.dataset.sky;
        layer.style.removeProperty('--still-sky');
        if (url) URL.revokeObjectURL(url);
        url = '';
        drawnWidth = drawnHeight = drawnRatio = 0;
        drawnFull = false;
        handOver(null);
    };
    return {
        show() {
            clearTimeout(releaseTimer);
            syncLifeSpot();
            if (wanted) {
                // From one level to another: the picture at the resolution, and with the
                // things, that level wants, started at once so it is in by the end of the
                // change's transition (it is painted off the page's thread).
                if (reshaped()) build();
                scheduleShot();
                return;
            }
            wanted = true;
            life.hidden = false;
            scheduleShot();
            if (url && !reshaped()) layer.dataset.sky = '';
            else idle(buildIfNeeded, { timeout: 600 });
        },
        // Handed back once the layer's fade has carried it out.
        hide() {
            if (!wanted) return;
            wanted = false;
            // A build under way is dropped. What it was drawing for is no longer what the
            // layer holds, so the next show() must draw again, not take the older picture.
            if (adopted !== job) drawnWidth = 0;
            job++;
            stopBuild?.();
            stopBuild = null;
            life.hidden = true;
            clearTimeout(shootTimer);
            clearTimeout(resizeTimer);
            clearTimeout(releaseTimer);
            // Kept a while, so coming back from an eye has it at once.
            releaseTimer = window.setTimeout(release, 20000);
        },
        // cosmos.js could not run here: Medium's and High's sky animations take over on CSS.
        alone() {
            root.dataset.cosmosFallback = '';
            if (!live) {
                if (wanted) scheduleShot();
                return;
            }
            live = false;
            if (wanted) {
                scheduleShot();
                if (reshaped()) idle(buildIfNeeded, { timeout: 600 });
            }
        }
    };
}

// ---- The living sky (Medium and High FX) -----------------------------------------
// cosmos.js is fetched the first time Space opens at Medium or High. Its canvas is put up now, empty and hidden, so it has
// its place among the backdrop's layers. A rendering failure switches the page to No FX.
function setupDeferredCosmos(canvas, stillSky, useNoEffects) {
    let wanted = '', script = null, failed = false, eased = false;
    const fail = () => {
        failed = true;
        useNoEffects();
    };
    document.addEventListener('portfolio:cosmos-failed', fail);
    const arrive = () => {
        if (!wanted || failed) return;
        if (!window.portfolioCosmos) {
            stillSky.alone();
            return;
        }
        if (eased) window.portfolioCosmos.ease();
        if (!window.portfolioCosmos.show(canvas, wanted)) fail();
        else delete document.documentElement.dataset.cosmosFallback;
    };
    const load = () => {
        // Not for a visitor who went to Low before the page got round to it.
        if (script || failed || !wanted) return;
        script = document.createElement('script');
        script.src = `cosmos.js${PORTFOLIO_SCRIPT_QUERY}`;
        script.onload = arrive;
        script.onerror = () => {
            if (wanted) stillSky.alone();
            script.remove();
            script = null;
        };
        document.head.appendChild(script);
    };
    return {
        show(level) {
            wanted = level;
            if (failed) return;
            if (document.documentElement.dataset.effectsRenderer === 'software') {
                fail();
                return;
            }
            if (window.portfolioCosmos) {
                arrive();
                return;
            }
            load();
        },
        hide() {
            wanted = '';
            window.portfolioCosmos?.hide();
        },
        ease() {
            eased = true;
            window.portfolioCosmos?.ease();
        }
    };
}
// Which surfaces answer a pointer, and how far each one is allowed to move.
// The spotlight and the tilt are lifted from motion-primitives' Spotlight and
// Tilt; their rotation default is 15deg, which is far too much for a card the
// size of a project card, so this runs at 4deg at the very corner.
const CARD_SURFACE_SELECTOR = '.project-card, .about-highlight, .skill-group';
// The glass buttons answer the pointer as the cards do -- they lean toward it
// -- but lean much further: a button a few dozen pixels across has to turn a
// long way before the lean shows at all.
const GLASS_BUTTON_SELECTOR = '.hero-buttons > .btn, .social-links > a, .social-links > .resume-icon-unavailable, '
    + '.contact-links > .btn, .carousel-arrow, .icon-control';
const REACTIVE_CARD_SELECTOR = `${CARD_SURFACE_SELECTOR}, ${GLASS_BUTTON_SELECTOR}`;
const PRESSABLE_SELECTOR = '.project-card, .about-highlight-link, .btn, .link-btn, .carousel-arrow, .icon-control, .social-links a';
const CARD_TILT_DEGREES = 4;
const BUTTON_TILT_DEGREES = 12;

// Set by setupPointerReactiveSurfaces, and called by anything that moves a card
// out from under a cursor that has not itself moved -- every carousel step, and
// every scroll of the page itself. For a carousel a scroll event would have
// been the natural signal, but an element's scroll does not bubble, and a
// captured one never arrives either.
let retargetPointerSurfaces = () => {};
const PRESS_RIPPLE_MAX_SIZE = 460;

// The lift a card or a button takes under the cursor, held steady. Lifted by
// :hover alone, a card met from below rose off the cursor: its foot climbed
// past the pointer, the hover ended, the card dropped back onto it and rose
// again, over and over, which read as ghosting along its bottom edge. Here a
// card or control is raised (.is-raised, portfolio.css) when the cursor
// reaches it and stays raised for as long as the cursor is anywhere over the
// place it rests, however far it has risen. Cards and controls are tracked
// apart, so a card stays up while the cursor is on a button inside it. Mice
// only, at every effects level; a touch keeps the plain :hover lift.
const LIFT_CARD_SELECTOR = CARD_SURFACE_SELECTOR;
const LIFT_CONTROL_SELECTOR = '.btn, .link-btn, .modal-quick-link, .carousel-arrow, .icon-control, .social-links a, .resume-icon-unavailable';
// How far a raised surface's resting place reaches below where it is now
// drawn: at least its lift (6px for a card, 3px for a control).
const LIFT_REACH = 8;
// A raised surface rides its lift, and its lean, on a compositor layer of its
// own (.is-steady, portfolio.css), taken as it rises and kept until a moment
// after it has settled back. Left to itself the browser made a card a layer
// for exactly as long as it was moving and folded it back into the page the
// instant it landed, and on some screens the strip the card had just left was
// never drawn again: a copy of its lit top edge hung over it after the cursor
// had gone, one more for every pass. Folded back while it sits still, it
// leaves nothing behind. Only the surfaces under the cursor are ever raised,
// so this is a layer or two at a time, never one for each of the page's two
// hundred.
const LIFT_SETTLE_MS = 1000;
function setupSteadyLift() {
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
    let x = 0, y = 0, lastTarget = null, frame = 0;
    const track = selector => ({ selector, raised: null, rest: null });
    const tracks = [track(LIFT_CARD_SELECTOR), track(LIFT_CONTROL_SELECTOR)];
    const settling = new Map();
    const hold = element => {
        clearTimeout(settling.get(element));
        settling.delete(element);
        element.classList.add('is-steady');
    };
    const release = element => {
        clearTimeout(settling.get(element));
        settling.set(element, window.setTimeout(() => {
            settling.delete(element);
            element.classList.remove('is-steady');
        }, LIFT_SETTLE_MS));
    };
    const lower = t => {
        if (t.raised) {
            t.raised.classList.remove('is-raised');
            release(t.raised);
        }
        t.raised = t.rest = null;
    };
    const restOf = element => {
        const box = element.getBoundingClientRect();
        return { left: box.left, right: box.right, top: box.top, bottom: box.bottom + LIFT_REACH };
    };
    const over = rest => rest && x >= rest.left && x <= rest.right && y >= rest.top && y <= rest.bottom;
    const settle = (target, moved) => {
        for (const t of tracks) {
            const hit = target instanceof Element ? target.closest(t.selector) : null;
            if (hit && hit === t.raised) {
                if (moved) t.rest = restOf(hit);
                continue;
            }
            // Off the surface but still over where it rests: the cursor is in
            // the strip its lift uncovered.
            if (!hit && over(t.rest)) continue;
            lower(t);
            if (hit) {
                t.raised = hit;
                t.rest = restOf(hit);
                hold(hit);
                hit.classList.add('is-raised');
            }
        }
    };
    const leave = () => {
        lastTarget = null;
        tracks.forEach(lower);
    };
    document.addEventListener('pointermove', event => {
        if (event.pointerType !== 'mouse' || !finePointer.matches || document.documentElement.hasAttribute('data-no-fx')) return leave();
        x = event.clientX;
        y = event.clientY;
        if (event.target !== lastTarget) {
            lastTarget = event.target;
            settle(event.target, false);
        } else {
            for (const t of tracks) if (t.raised && !t.raised.contains(event.target) && !over(t.rest)) lower(t);
        }
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', leave);
    window.addEventListener('blur', leave);
    // A scroll or a carousel step moves the surfaces under a cursor that has
    // not moved: ask once a frame what is under it now.
    const relift = () => {
        if (document.documentElement.hasAttribute('data-no-fx')) return leave();
        if (frame || !tracks.some(t => t.raised) && !lastTarget) return;
        frame = window.requestAnimationFrame(() => {
            frame = 0;
            const under = document.elementFromPoint(x, y);
            lastTarget = under;
            settle(under, true);
        });
    };
    // Called on every scroll too, through retargetPointerSurfaces, which the page's
    // own scroll listener runs (setupPointerReactiveSurfaces).
    const retargetOthers = retargetPointerSurfaces;
    retargetPointerSurfaces = () => {
        retargetOthers();
        relift();
    };
}

// Pointer-reactive cards. One listener for the whole page rather than a pair
// per card: the archive can hold a hundred of them, and only one can be under
// the cursor at a time.
function setupPointerReactiveSurfaces(reducedMotion) {
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
    const highEffects = () => document.documentElement.dataset.effects !== 'none'
        && document.documentElement.dataset.effectsRenderer === 'hardware';

    let activeCard = null;
    let activeRect = null;
    let lastHitTarget = null;
    let pointerX = 0;
    let pointerY = 0;
    // Whether that position belongs to a cursor that is over the page right now.
    let pointerInside = false;
    let frame = 0;
    let retargetFrame = 0;

    const clearActiveCard = () => {
        if (!activeCard) return;
        // Dropping the class and zeroing the angles in the same frame lets the
        // card's own transform transition carry it back to flat.
        activeCard.classList.remove('is-tilting');
        // A card's light fades out where the cursor left it: it is slid into
        // place rather than drawn there (portfolio.css), and without its
        // position it would slide off to the corner as it faded. A button's
        // highlight goes back to where it rests.
        const properties = ['--card-glow', '--card-tilt-x', '--card-tilt-y', '--lean-width'];
        if (activeCard.matches(GLASS_BUTTON_SELECTOR)) properties.push('--card-glow-x', '--card-glow-y');
        properties.forEach(property => activeCard.style.removeProperty(property));
        activeCard = null;
        activeRect = null;
    };

    // Every card leans, wherever it stands -- the project cards, and the About
    // and Skills cards beside them. A card inside a carousel is already placed
    // by that carousel, so the CSS folds the same tilt, lift and press
    // properties into the placement it owns rather than replacing it -- the
    // archive rings keep turning underneath the lean.
    const canTilt = () => !reducedMotion.matches && highEffects();

    const paint = () => {
        frame = 0;
        if (!activeCard) return;
        if (!activeRect) activeRect = activeCard.getBoundingClientRect();
        const { left, top, width, height } = activeRect;
        if (!width || !height) return;
        const offsetX = pointerX - left;
        const offsetY = pointerY - top;
        activeCard.style.setProperty('--card-glow-x', `${offsetX.toFixed(1)}px`);
        activeCard.style.setProperty('--card-glow-y', `${offsetY.toFixed(1)}px`);
        activeCard.style.setProperty('--card-glow', '1');
        if (!canTilt()) return;
        // Same mapping motion-primitives uses: the pointer's position across the
        // box as -0.5..0.5, read straight into rotateX and -rotateY, so the card
        // leans toward the cursor.
        const acrossX = offsetX / width - .5;
        const acrossY = offsetY / height - .5;
        const isButton = activeCard.matches(GLASS_BUTTON_SELECTOR);
        const degrees = isButton ? BUTTON_TILT_DEGREES : CARD_TILT_DEGREES;
        // A pill leans over a depth in proportion to its own width (see
        // portfolio.css), so a wide one turns as gently as a narrow one.
        if (isButton) activeCard.style.setProperty('--lean-width', `${width.toFixed(0)}px`);
        activeCard.style.setProperty('--card-tilt-x', `${(acrossY * 2 * degrees).toFixed(2)}deg`);
        activeCard.style.setProperty('--card-tilt-y', `${(-acrossX * 2 * degrees).toFixed(2)}deg`);
        activeCard.classList.add('is-tilting');
    };

    const schedulePaint = () => {
        if (!frame) frame = window.requestAnimationFrame(paint);
    };

    document.addEventListener('pointermove', event => {
        if (event.pointerType !== 'mouse' || !finePointer.matches) {
            pointerInside = false;
            lastHitTarget = null;
            clearActiveCard();
            return;
        }
        pointerX = event.clientX;
        pointerY = event.clientY;
        pointerInside = true;
        // Low FX shows neither the light nor the lean, so nothing is worked
        // out or written for them: every write restyles the card it lands on.
        if (!highEffects()) {
            clearActiveCard();
            lastHitTarget = null;
            return;
        }
        // closest() only when the pointer actually crosses into a new element,
        // which is the same trick the cursor dot uses to stay cheap.
        if (event.target !== lastHitTarget) {
            lastHitTarget = event.target;
            const card = event.target instanceof Element
                ? event.target.closest(REACTIVE_CARD_SELECTOR)
                : null;
            if (card !== activeCard) {
                clearActiveCard();
                activeCard = card;
                if (card) activeRect = card.getBoundingClientRect();
            }
        }
        if (activeCard) schedulePaint();
    }, { passive: true });

    // A wheel carries the cursor's position as well, so a page scrolled right
    // after it loads -- before the mouse has moved at all -- still knows which
    // card the cursor is resting on.
    window.addEventListener('wheel', event => {
        if (!finePointer.matches) return;
        pointerX = event.clientX;
        pointerY = event.clientY;
        pointerInside = true;
    }, { passive: true });

    // Scrolling slides the page under a cursor that has not moved, and no
    // pointermove says so: the card that scrolled away kept its light and its
    // lean, and the one arriving under the cursor never picked them up. Each
    // scrolled frame is treated as the cursor travelling across the page
    // instead -- one hit test and one rectangle read a frame, the same price a
    // real pointermove pays.
    window.addEventListener('scroll', () => retargetPointerSurfaces(), { passive: true });
    window.addEventListener('resize', () => { activeRect = null; }, { passive: true });

    // A carousel slides its cards past a cursor that never moved, so the
    // pointermove listener hears nothing: the lean would stay on the card that
    // has walked away and the one now under the cursor would never take it. Ask
    // the document what is under the pointer instead, coalesced to one hit test
    // per frame -- which is what a real pointermove would have cost anyway.
    retargetPointerSurfaces = () => {
        activeRect = null;
        // Low leans nothing: a card still leaning from Medium, its level changed from the
        // keyboard with the cursor resting on it, is let go here.
        if (!highEffects()) {
            clearActiveCard();
            return;
        }
        if (!finePointer.matches || !pointerInside || retargetFrame) return;
        retargetFrame = window.requestAnimationFrame(() => {
            retargetFrame = 0;
            const under = document.elementFromPoint(pointerX, pointerY);
            const card = under instanceof Element ? under.closest(REACTIVE_CARD_SELECTOR) : null;
            lastHitTarget = under;
            if (card !== activeCard) {
                clearActiveCard();
                activeCard = card;
            }
            // This already runs inside a frame, so paint in it rather than one
            // frame behind whatever just moved the card.
            if (activeCard) {
                window.cancelAnimationFrame(frame);
                paint();
            }
        });
    };
    // A cursor that has left the page leaves only a stale position behind, and
    // nothing should be retargeted to that.
    const leaveCard = () => {
        pointerInside = false;
        lastHitTarget = null;
        clearActiveCard();
    };
    document.documentElement.addEventListener('pointerleave', leaveCard);
    window.addEventListener('blur', leaveCard);

    // ---------------------------------------------------------------- press
    const pressed = new Set();
    const releasePress = () => {
        pressed.forEach(surface => surface.classList.remove('is-pressed'));
        pressed.clear();
    };

    document.addEventListener('pointerdown', event => {
        if (event.button > 0) return;
        const surface = event.target instanceof Element
            ? event.target.closest(PRESSABLE_SELECTOR)
            : null;
        if (!surface || surface.matches('[aria-disabled="true"], :disabled')) return;
        surface.classList.add('is-pressed');
        pressed.add(surface);
        if (reducedMotion.matches || !highEffects()) return;

        const rect = surface.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const offsetX = event.clientX - rect.left;
        const offsetY = event.clientY - rect.top;
        // Reach the furthest corner, so the light always clears the surface it
        // was struck on -- capped, or a tall project card gets washed rather
        // than lit from the point of contact.
        const reachX = Math.max(offsetX, rect.width - offsetX);
        const reachY = Math.max(offsetY, rect.height - offsetY);
        const size = Math.min(Math.hypot(reachX, reachY) * 2, PRESS_RIPPLE_MAX_SIZE);
        surface.querySelectorAll(':scope > .press-ripple').forEach(stale => stale.remove());
        const ripple = document.createElement('span');
        ripple.className = 'press-ripple';
        ripple.style.left = `${offsetX}px`;
        ripple.style.top = `${offsetY}px`;
        ripple.style.setProperty('--ripple-size', `${size.toFixed(0)}px`);
        ripple.setAttribute('aria-hidden', 'true');
        surface.appendChild(ripple);
        ripple.addEventListener('animationend', () => ripple.remove(), { once: true });
    }, { passive: true });

    // pointercancel covers the case that matters on a phone: the browser takes
    // the gesture over to scroll the page, and the card should let go with it.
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
    github: 'fa-brands fa-github', linkedin: 'fa-brands fa-linkedin', cad: 'fa-solid fa-cube',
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
        return `<a href="${escapeAttribute(url)}"${externalAttributes}${classAttribute} title="${escapeAttribute(named)}" aria-label="${escapeAttribute(named)}"><i class="${linkIcon(link)}" aria-hidden="true"></i>${className ? ` ${escapeAttribute(linkLabel(link))}` : ''}</a>`;
    };
    const resumeUrl = String(resume?.url || '').trim();
    const resumeButton = !resume ? ''
        : resumeUrl
        ? `<a href="${escapeAttribute(resumeUrl)}" target="_blank" rel="noopener" class="btn secondary-btn"><i class="${linkIcon(resume)}" aria-hidden="true"></i> ${escapeAttribute(linkLabel(resume))}</a>`
        : `<span class="btn secondary-btn resume-unavailable" aria-disabled="true" title="Add a résumé PDF to activate this button"><i class="${linkIcon(resume)}" aria-hidden="true"></i> ${escapeAttribute(linkLabel(resume))}</span>`;
    const resumeIcon = !resume ? ''
        : resumeUrl
        ? `<a href="${escapeAttribute(resumeUrl)}" target="_blank" rel="noopener" title="${escapeAttribute(linkLabel(resume))}"><i class="${linkIcon(resume)}" aria-hidden="true"></i></a>`
        // Reads as a live control beside the other icons rather than a dead one,
        // because the résumé is coming. It still carries aria-disabled and still
        // goes nowhere, so nothing is promised to a screen reader that the page
        // cannot deliver -- give the résumé link a url in portfolio-data.json and
        // it becomes a real link with no other change.
        : `<span class="resume-icon-unavailable" aria-disabled="true" title="Résumé coming soon"><i class="${linkIcon(resume)}" aria-hidden="true"></i></span>`;
    // The hero's row of icons ends with the résumé.
    document.getElementById('hero-social').innerHTML = others.map(link => renderProfileLink(link)).join('') + resumeIcon;

    // Resume, GitHub and Email Me are one row of equal buttons, in the order
    // the data lists them, and they fill the three cells of the same page grid
    // every other region uses. Email was briefly promoted to a louder primary
    // button above this row; that read as a competing control rather than as
    // the close of the section, so it sits back here in the same weight.
    document.getElementById('contact-links-container').innerHTML = links
        .map(link => link === resume ? resumeButton : others.includes(link) ? renderProfileLink(link, 'btn secondary-btn') : '')
        .join('');
}

// The About cards: label, title, summary, then any roles, a smaller line under
// them and a link. A link to a folder of the archive opens the folder on the
// way there.
function renderAbout(cards = []) {
    const highlights = document.getElementById('about-highlights');
    if (!highlights) return;
    highlights.innerHTML = cards.map(card => {
        const roles = (card.roles || []).map(role => `<div class="about-highlight-role"><h4>${escapeAttribute(role.title)}</h4><p>${escapeAttribute([role.position, role.period].filter(Boolean).join(' • '))}</p></div>`).join('');
        const link = card.link?.url ? card.link : null;
        const content = `<span class="about-highlight-label">${escapeAttribute(card.label)}</span><h3>${escapeAttribute(card.title)}</h3><p>${escapeAttribute(card.summary)}</p>${roles}${card.subline ? `<p class="about-highlight-subline">${escapeAttribute(card.subline)}</p>` : ''}${link?.label ? `<span class="about-highlight-cta">${escapeAttribute(link.label)} <i class="${linkIcon(link)}" aria-hidden="true"></i></span>` : ''}`;
        return link
            ? `<a class="about-highlight about-highlight-link" href="${escapeAttribute(link.url)}"${link.url.startsWith('#') ? ` data-collection-target="${escapeAttribute(link.url.slice(1))}"` : ' target="_blank" rel="noopener"'} aria-label="${escapeAttribute(link.label || `View ${card.label}`)}">${content}</a>`
            : `<article class="about-highlight">${content}</article>`;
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
    container.innerHTML = groups.map(group => `<div class="skill-group"><h3 class="skill-group-title">${escapeAttribute(group.title)}</h3><div class="skill-tags">${group.items.map(skill => `<span class="tag">${escapeAttribute(skill)}</span>`).join('')}</div></div>`).join('');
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

    const indicators = document.createElement('div');
    indicators.className = 'carousel-indicators responsive-card-slider-indicators';
    indicators.setAttribute('aria-label', `Choose ${options.regionLabel}`);
    container.after(indicators);

    const previous = controls.querySelector('.carousel-prev');
    const next = controls.querySelector('.carousel-next');
    const compactViewport = window.matchMedia('(max-width: 639px)');
    const carouselConstraints = [
        window.matchMedia('(max-width: 1080px)'),
        window.matchMedia('(device-posture: folded)'),
        window.matchMedia('(horizontal-viewport-segments: 2)')
    ];
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let currentIndex = 0;
    const maxIndex = cards.length - 1;
    let scrollFrame = 0;
    let scrollTarget = null;
    let settleTimer = 0;

    const updateControls = () => {
        // Disabling the arrow that has the keyboard's focus would drop the focus
        // to the page; the other arrow takes it.
        const focused = document.activeElement;
        previous.disabled = currentIndex <= 0;
        next.disabled = currentIndex >= maxIndex;
        if (focused === previous && previous.disabled && !next.disabled) next.focus();
        else if (focused === next && next.disabled && !previous.disabled) previous.focus();
        [...indicators.children].forEach((indicator, index) => {
            const active = index === currentIndex;
            indicator.classList.toggle('is-active', active);
            if (active) indicator.setAttribute('aria-current', 'true');
            else indicator.removeAttribute('aria-current');
        });
    };

    const buildIndicators = () => {
        if (indicators.childElementCount) return;
        cards.forEach((_, index) => {
            const dot = document.createElement('button');
            dot.type = 'button';
            dot.className = 'carousel-indicator';
            dot.setAttribute('aria-label', `Show ${options.regionLabel} ${index + 1}`);
            dot.addEventListener('click', () => goTo(index));
            indicators.appendChild(dot);
        });
    };

    const goTo = (index, animate = true) => {
        currentIndex = Math.max(0, Math.min(index, maxIndex));
        // Keep the requested destination through intermediate scroll events.
        // Otherwise a second Next click starts from the first animation's
        // halfway position and silently loses a step.
        scrollTarget = currentIndex;
        window.clearTimeout(settleTimer);
        container.scrollTo({
            left: centeredCardOffset(container, cards[currentIndex]),
            behavior: animate && !reducedMotion.matches ? 'smooth' : 'auto'
        });
        updateControls();
        settleTimer = window.setTimeout(settleScroll, 180);
    };

    const settleScroll = () => {
        window.clearTimeout(settleTimer);
        scrollTarget = null;
        currentIndex = nearestCardIndex(container, cards);
        updateControls();
    };

    const updateLayout = () => {
        const visibleCards = compactViewport.matches ? 1 : 2;
        const useSlider = cards.length > visibleCards && carouselConstraints.some(constraint => constraint.matches);
        const wasSlider = container.classList.contains('is-responsive-card-slider');
        container.classList.toggle('is-responsive-card-slider', useSlider);
        container.parentElement?.classList.toggle('has-responsive-card-slider', useSlider);
        controls.classList.toggle('is-active', useSlider);
        indicators.classList.toggle('is-active', useSlider);

        if (!useSlider) {
            currentIndex = 0;
            container.removeAttribute('role');
            container.removeAttribute('aria-roledescription');
            container.removeAttribute('aria-label');
            // Only a row that was a slider has anywhere to scroll back from.
            // Setting it anyway makes the browser lay the page out there and
            // then, once for each row, in the middle of the page being built.
            if (wasSlider) container.scrollLeft = 0;
            updateControls();
            return;
        }

        if (!wasSlider) currentIndex = Math.floor(maxIndex / 2);
        container.setAttribute('role', 'region');
        container.setAttribute('aria-roledescription', 'carousel');
        container.setAttribute('aria-label', options.regionLabel);
        buildIndicators();
        goTo(currentIndex, false);
    };

    previous.addEventListener('click', () => goTo(currentIndex - 1));
    next.addEventListener('click', () => goTo(currentIndex + 1));
    container.addEventListener('scroll', () => {
        if (!container.classList.contains('is-responsive-card-slider') || scrollFrame) return;
        scrollFrame = window.requestAnimationFrame(() => {
            scrollFrame = 0;
            if (scrollTarget === null) currentIndex = nearestCardIndex(container, cards);
            updateControls();
            window.clearTimeout(settleTimer);
            settleTimer = window.setTimeout(settleScroll, 180);
            retargetPointerSurfaces();
        });
    }, { passive: true });
    container.addEventListener('scrollend', settleScroll);
    // A new manual gesture takes over from any pending button animation.
    container.addEventListener('pointerdown', settleScroll, { passive: true });
    container.addEventListener('wheel', event => {
        if (scrollTarget !== null && Math.abs(event.deltaX) > Math.abs(event.deltaY)) settleScroll();
    }, { passive: true });

    // A mouse drags the row the way it drags Featured, with the same landing
    // rules. Touch is left to the browser: its own swipe already carries
    // momentum and settles on a snap point, so it needs nothing from here.
    let drag = null;
    let suppressClick = false;
    const settleDrag = () => {
        if (!drag?.horizontal) container.classList.remove('is-dragging');
    };
    const finishDrag = event => {
        if (!drag || event.pointerId !== drag.id) return;
        const { horizontal, startX, lastX, startLeft } = drag;
        drag = null;
        if (!horizontal) return;
        const distance = cards[1].offsetLeft - cards[0].offsetLeft;
        if (!distance) {
            settleDrag();
            return;
        }
        // Half a card or more lands on whatever the drag reached; anything
        // shorter but deliberate still steps one, the way a phone swipe does;
        // a nudge settles back where it started.
        const travelled = lastX - startX;
        const startIndex = nearestCardIndex(container, cards, startLeft);
        const target = Math.abs(travelled) >= distance * .5
            ? nearestCardIndex(container, cards)
            : Math.abs(travelled) >= 36
                ? startIndex + (travelled < 0 ? 1 : -1)
                : startIndex;
        // The click that follows this release belongs to the drag, not to the
        // card it started on. It is dispatched before any timer can run.
        suppressClick = true;
        window.setTimeout(() => { suppressClick = false; }, 0);
        goTo(target);
        const end = container.scrollWidth - container.clientWidth;
        const stop = Math.max(0, Math.min(centeredCardOffset(container, cards[currentIndex]), end));
        if (Math.abs(container.scrollLeft - stop) < 1) {
            settleDrag();
        } else {
            container.addEventListener('scrollend', settleDrag, { once: true });
            window.setTimeout(settleDrag, 700);
        }
    };
    container.addEventListener('pointerdown', event => {
        if (event.pointerType !== 'mouse' || event.button !== 0
            || !container.classList.contains('is-responsive-card-slider')) return;
        drag = {
            id: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            lastX: event.clientX,
            startLeft: container.scrollLeft,
            horizontal: null
        };
    }, { passive: true });
    container.addEventListener('pointermove', event => {
        if (!drag || event.pointerId !== drag.id) return;
        // Released somewhere this element never heard about.
        if (!(event.buttons & 1)) {
            finishDrag(event);
            return;
        }
        const horizontalDistance = event.clientX - drag.startX;
        const verticalDistance = event.clientY - drag.startY;
        drag.lastX = event.clientX;
        if (drag.horizontal === null) {
            if (Math.hypot(horizontalDistance, verticalDistance) <= 8) return;
            drag.horizontal = Math.abs(horizontalDistance) > Math.abs(verticalDistance) * 1.12;
            if (!drag.horizontal) return;
            try { container.setPointerCapture(event.pointerId); } catch { /* released already */ }
            window.getSelection()?.removeAllRanges();
            container.classList.add('is-dragging');
        }
        if (drag.horizontal) container.scrollLeft = drag.startLeft - horizontalDistance;
    }, { passive: true });
    container.addEventListener('pointerup', finishDrag, { passive: true });
    container.addEventListener('pointercancel', finishDrag, { passive: true });
    window.addEventListener('pointerup', finishDrag, { passive: true });
    window.addEventListener('pointercancel', finishDrag, { passive: true });
    container.addEventListener('lostpointercapture', event => {
        if (event.target === container) finishDrag(event);
    });
    window.addEventListener('blur', () => {
        if (drag) finishDrag({ pointerId: drag.id });
    });
    container.addEventListener('click', event => {
        if (!suppressClick) return;
        event.preventDefault();
        event.stopPropagation();
    }, true);
    // About cards are links, and a link starts the browser's own drag after a
    // few pixels -- which cancels the pointer before the swipe has begun.
    container.addEventListener('dragstart', event => {
        if (container.classList.contains('is-responsive-card-slider')) event.preventDefault();
    });

    // Autoplay only runs while the row really is a slider, so every layout pass
    // that can switch it to or from the grid tells it.
    const autoplay = setupSliderAutoplay({
        areas: [controls, container, indicators],
        track: container,
        isActive: () => container.classList.contains('is-responsive-card-slider'),
        advance: () => goTo(currentIndex >= maxIndex ? 0 : currentIndex + 1)
    });
    const relayout = () => {
        updateLayout();
        autoplay.sync();
    };
    carouselConstraints.forEach(constraint => constraint.addEventListener?.('change', relayout));
    compactViewport.addEventListener?.('change', relayout);
    const layoutObserver = new ResizeObserver(() => window.requestAnimationFrame(relayout));
    layoutObserver.observe(container);
    relayout();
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
    const initialize = setupCarousel(container, controls, {
        autoplay: false,
        finite: true,
        initialIndex: Math.floor((cards.length - 1) / 2),
        indicators: true,
        enabled: () => container.classList.contains('is-responsive-carousel')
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
        isActive: () => container.classList.contains('is-responsive-carousel'),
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
        container.classList.toggle('project-carousel', useCarousel);
        container.classList.toggle('is-responsive-carousel', useCarousel);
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
    card.innerHTML = `<div class="project-image-wrapper">${cardMedia}<span class="project-category-badge">${text(project.category)}</span></div><div class="project-info"><div class="project-heading"><h3 class="project-title">${text(project.title)}</h3>${projectPeriod}</div><div class="project-copy"><p class="project-summary">${text(cardDescription)}</p></div><div class="project-tags">${(project.tags || []).map(tag => `<span class="tag">${text(tag)}</span>`).join('')}</div><div class="project-action-links">${buildLinkButtons(project.links)}</div></div>`;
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
        const cueMarkup = collectionProjects.length
            ? `<span class="collection-cue">View ${escapeAttribute(countLabel)}</span>`
            : '';
        group.innerHTML = `<button class="collection-toggle" aria-expanded="false"><span class="collection-index">${String(index + 1).padStart(2, '0')}</span><span class="collection-copy"><strong>${escapeAttribute(collection.title)}</strong><small>${escapeAttribute(collection.summary)}</small>${cueMarkup}</span><i class="fa-solid fa-arrow-down" aria-hidden="true"></i></button><div class="collection-content" hidden></div>`;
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
    const originalCards = [...carousel.querySelectorAll('.project-card')];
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
        clone.classList.remove('is-pressed', 'is-tilting');
        ['--card-glow', '--card-glow-x', '--card-glow-y', '--card-tilt-x', '--card-tilt-y']
            .forEach(property => clone.style.removeProperty(property));
        clone.querySelectorAll('.press-ripple').forEach(ripple => ripple.remove());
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
    let wheelDirection = 0;
    let wheelTravel = 0;
    let wheelStepped = false;
    let lastWheelAt = -Infinity;
    let dragPointerId = null;
    let dragStartX = 0;
    let dragStartY = 0;
    let dragStartScrollLeft = 0;
    let dragCycleStart = 0;
    let dragCycleWidth = 0;
    let interruptedTurn = false;
    let centerAfterModal = false;
    let dragLastX = 0;
    let dragDirection = null;
    let suppressSwipeClick = false;
    let suppressSnapUntil = 0;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const autoplayEnabled = () => settings.autoplay && !reducedMotion.matches;
    const indicators = settings.indicators ? document.createElement('div') : null;
    const cards = [...carousel.querySelectorAll('.project-card')];
    const previous = controls.querySelector('.carousel-prev');
    const next = controls.querySelector('.carousel-next');

    if (indicators) {
        indicators.className = 'carousel-indicators';
        indicators.setAttribute('aria-label', 'Choose a featured project');
        originalCards.forEach((_, index) => {
            const dot = document.createElement('button');
            dot.type = 'button';
            dot.className = 'carousel-indicator';
            dot.setAttribute('aria-label', `Show featured project ${index + 1}`);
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
        return centeredCardOffset(carousel, card);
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
            retargetPointerSurfaces();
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
                    targetMagnitude += remainingStep * (
                        metrics.cardWidth * (spacingScaleAt(wholeSteps) + spacingScaleAt(wholeSteps + 1)) / 2 + metrics.gap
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
                const visibleOnRing = circleOpacity > .01;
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
                // A ring holds up to sixteen cards and shows about six. The
                // rest are turned round the back at no opacity at all -- and
                // each of those was still a sheet of glass, which costs the
                // browser a copy of the page behind it, frosted and bent
                // again every frame the sky moves. Ten invisible copies per
                // ring, on every ring the reader has open. Say which ones
                // have nothing to show, and glass.js takes their glass off
                // until they come round again.
                card.toggleAttribute('data-ring-hidden', !visibleOnRing);
            } else {
                card.style.zIndex = String(10 - Math.round(depth * 3));
                card.style.pointerEvents = Math.abs(position) < 1.25 ? 'auto' : 'none';
            }
            card.classList.toggle('is-carousel-active', depth < .18);
        });
        // The cards have just moved; whatever is under the cursor now may not
        // be what was under it a frame ago.
        retargetPointerSurfaces();
    };

    const initialize = () => {
        if (!isEnabled()) {
            window.cancelAnimationFrame(scrollAnimation);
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
        window.cancelAnimationFrame(scrollAnimation);
        if (!initialized) currentIndex = settings.initialIndex ?? 0;
        currentPhysicalIndex = cloneCount + currentIndex;
        setInternalScrollPosition(getTargetForPhysicalIndex(currentPhysicalIndex));
        initialized = true;
        isAnimating = false;
        updateCardDepth();
        updateIndicators();
    };

    const syncIndexToNearestCard = () => {
        const physicalIndex = getNearestPhysicalIndex();
        currentPhysicalIndex = physicalIndex;
        currentIndex = settings.finite
            ? Math.max(0, Math.min(physicalIndex, originalCards.length - 1))
            : ((physicalIndex - cloneCount) % originalCards.length + originalCards.length) % originalCards.length;
        updateIndicators();
    };

    const stopAndCenterCurrentMotion = () => {
        window.cancelAnimationFrame(scrollAnimation);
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

    const snapToNearestCard = () => {
        const metrics = getMetrics();
        if (!metrics) return;
        const physicalIndex = getNearestPhysicalIndex();
        currentPhysicalIndex = physicalIndex;
        currentIndex = settings.finite
            ? Math.max(0, Math.min(physicalIndex, originalCards.length - 1))
            : ((physicalIndex - cloneCount) % originalCards.length + originalCards.length) % originalCards.length;
        updateIndicators();
        animateScroll(getTargetForPhysicalIndex(physicalIndex));
    };

    const animateScroll = target => {
        window.cancelAnimationFrame(scrollAnimation);
        const start = carousel.scrollLeft;
        const change = target - start;
        const finishTurn = () => {
            isAnimating = false;
            const originalIndex = cloneCount + currentIndex;
            if (cloneCount && currentPhysicalIndex !== originalIndex) {
                // A settled card owns the real click, keyboard and focus handlers.
                // The identical clone only carries the animation across the seam.
                currentPhysicalIndex = originalIndex;
                setInternalScrollPosition(getTargetForPhysicalIndex(originalIndex));
            }
        };
        // Nowhere to go -- a press or an upward drag that ended where it began:
        // the cards are placed once, not on every frame of a turn that goes
        // nowhere.
        if (Math.abs(change) < 1) {
            finishTurn();
            updateCardDepth();
            return;
        }
        const baseDuration = 310;
        let animationProgress = reducedMotion.matches ? 1 : 0;
        let lastFrameAt = performance.now();
        isAnimating = true;
        const frame = now => {
            if (!reducedMotion.matches) {
                const frameTime = Math.min(Math.max(now - lastFrameAt, 0), 64);
                animationProgress = Math.min(animationProgress + (frameTime / baseDuration), 1);
                lastFrameAt = now;
            }
            const progress = animationProgress;
            const eased = progress * progress * (3 - 2 * progress);
            carousel.scrollTo({ left: start + (change * eased), behavior: 'auto' });
            if (progress < 1) {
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
        // A card two out along the ring is two steps away, not one. Never more
        // than the clone buffer, or the rebase above would have nothing
        // identical to land on.
        const requested = Math.trunc(step) || Math.sign(step);
        const direction = cloneCount > 0
            ? Math.max(-cloneCount, Math.min(requested, cloneCount))
            : requested;
        const positionCount = originalCards.length;

        if (isAnimating) {
            window.cancelAnimationFrame(scrollAnimation);
            isAnimating = false;
        }
        // An arrow pressed faster than a step can animate lets the index run
        // away from the ring that is still catching up to it. The clone buffer
        // is the only slack the rebase below has to work with, so the lead can
        // never be allowed past it: beyond that the rebase computes a negative
        // scroll position, the browser clamps it to zero, and the ring lurches
        // several cards at once. Past the limit, the next step starts from
        // where the ring actually is.
        if (!settings.finite && cloneCount > 0
            && Math.abs(currentPhysicalIndex - getNearestPhysicalIndex()) > cloneCount) {
            syncIndexToNearestCard();
        }
        // Rebasing is driven by where the ring *is*, not by where the index has
        // got to. Shifting the scroll back by a turn is only safe once the ring
        // itself is a whole turn along; going by the index instead put the
        // scroll below zero whenever the index was running ahead, and a clamped
        // scroll is a ring that has jumped several cards at once.
        const ringPosition = settings.finite ? 0 : getNearestPhysicalIndex();
        if (!settings.finite
            && (ringPosition < cloneCount
                || ringPosition >= cloneCount + originalCards.length)) {
            // Walking into the clone buffer is rebased back onto the real cards.
            // The clone is identical, so the swap is invisible -- as long as
            // both the index and the scroll move by exactly the same thing: one
            // whole turn of the ring. Re-seating the scroll at the index's
            // canonical position instead threw away however much of the last
            // step had not finished, and with the index a card or two ahead the
            // arithmetic went negative, the browser clamped it to zero, and the
            // ring lurched. Shifting by a turn cannot leave the strip, because
            // the ring has to be a whole turn along before this runs at all.
            const turn = getTargetForPhysicalIndex(cloneCount + originalCards.length)
                - getTargetForPhysicalIndex(cloneCount);
            const direction = ringPosition < cloneCount ? 1 : -1;
            currentPhysicalIndex += direction * originalCards.length;
            setInternalScrollPosition(carousel.scrollLeft + direction * turn);
            updateCardDepth();
        }

        const nextIndex = settings.finite
            ? Math.max(0, Math.min(currentIndex + direction, metrics.lastIndex))
            : ((currentIndex + direction) % positionCount + positionCount) % positionCount;
        if (settings.finite && nextIndex === currentIndex) {
            updateIndicators();
            return;
        }

        const physicalIndex = settings.finite
            ? nextIndex
            : currentPhysicalIndex + direction;
        currentIndex = nextIndex;
        currentPhysicalIndex = physicalIndex;
        updateIndicators();
        animateScroll(getTargetForPhysicalIndex(physicalIndex));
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
    indicators?.querySelectorAll('.carousel-indicator').forEach((indicator, targetIndex) => {
        indicator.addEventListener('click', () => {
            if (!isEnabled()) return;
            stopAndCenterCurrentMotion();
            if (targetIndex === currentIndex) return;
            currentIndex = targetIndex;
            currentPhysicalIndex = cloneCount + currentIndex;
            updateIndicators();
            animateScroll(getTargetForPhysicalIndex(currentPhysicalIndex));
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
        window.cancelAnimationFrame(scrollAnimation);
        if (isAnimating) {
            isAnimating = false;
            syncIndexToNearestCard();
        }
        dragStartX = event.clientX;
        dragStartY = event.clientY;
        dragLastX = event.clientX;
        dragStartScrollLeft = carousel.scrollLeft;
        dragCycleWidth = 0;
        dragDirection = null;
    }, { passive: true });
    carousel.addEventListener('pointermove', event => {
        if (!interactionActive || event.pointerId !== dragPointerId) return;
        const horizontalDistance = event.clientX - dragStartX;
        const verticalDistance = event.clientY - dragStartY;
        dragLastX = event.clientX;
        if (!dragDirection && Math.hypot(horizontalDistance, verticalDistance) > 8) {
            dragDirection = Math.abs(horizontalDistance) > Math.abs(verticalDistance) * 1.12
                ? 'horizontal'
                : 'vertical';
            // A pointer released between the press and this decision no longer
            // exists to capture, and the throw would take the rest of the drag
            // handler with it.
            if (dragDirection === 'horizontal') {
                if (cloneCount) {
                    const first = getTargetForPhysicalIndex(cloneCount);
                    const next = getTargetForPhysicalIndex(cloneCount + 1);
                    dragCycleStart = first - (next - first) / 2;
                    dragCycleWidth = getTargetForPhysicalIndex(cloneCount + originalCards.length) - first;
                }
                try { carousel.setPointerCapture?.(event.pointerId); } catch { /* gone already */ }
                // Only now: a press, or the start of a scroll up the page, is no drag.
                carousel.classList.add('is-dragging');
            }
        }
        if (dragDirection === 'horizontal') {
            event.preventDefault();
            suppressSwipeClick = Math.abs(horizontalDistance) > 7;
            manualPauseUntil = Date.now() + 9000;
            let left = dragStartScrollLeft - horizontalDistance;
            if (dragCycleWidth > 0) {
                // Keep the grabbed card under the finger while crossing the seam.
                // Move the drag anchor and pending index by the same whole turn.
                const turns = Math.floor((left - dragCycleStart) / dragCycleWidth);
                const shift = turns * dragCycleWidth;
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
        const horizontalDistance = dragLastX - dragStartX;
        interactionActive = false;
        carousel.classList.remove('is-dragging');
        if (dragPointerId !== null && carousel.hasPointerCapture?.(dragPointerId)) {
            carousel.releasePointerCapture(dragPointerId);
        }
        dragPointerId = null;
        // A drag that actually travelled lands on whatever it was dragged to.
        // Stepping one card from where the drag *started* is what put the ring
        // on the card before the one under the cursor: drag past two and it
        // still only moved by one, backwards from where you let go.
        if (!dragDirection && !interruptedTurn) {
            pauseAfterInteraction();
            return;
        }
        const dragMetrics = getMetrics();
        const cardTravel = dragMetrics ? dragMetrics.distance : 0;
        if (dragDirection === 'horizontal'
            && cardTravel > 0
            && Math.abs(horizontalDistance) >= cardTravel * .5) {
            snapToNearestCard();
        } else if (dragDirection === 'horizontal' && event.type === 'pointerup' && Math.abs(horizontalDistance) >= 36) {
            // Too short to have reached the next card, but quick and deliberate:
            // a flick still advances one, which is how a phone expects to swipe.
            move(horizontalDistance < 0 ? 1 : -1);
        } else {
            // Short, upward, or no drag at all -- a press that stopped a turn
            // part-way included: back onto the nearest card, rather than left
            // between two with nothing ever moving it on.
            snapToNearestCard();
        }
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
    const onWheel = event => {
        if (!isEnabled()) return;
        // Cancel even the small momentum tail: letting it escape can start
        // Chrome's back/forward swipe at the edge of a track. Pinch zoom and
        // predominantly vertical scrolling remain native.
        if (event.ctrlKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
        if (document.documentElement.dataset.effects !== 'none') event.preventDefault();
        pauseAfterInteraction();
        const direction = Math.sign(event.deltaX);
        const now = performance.now();
        if (direction !== wheelDirection || now - lastWheelAt > 160) {
            wheelStepped = false;
            wheelTravel = 0;
        }
        wheelDirection = direction;
        lastWheelAt = now;
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? carousel.clientWidth : 1;
        wheelTravel += Math.abs(event.deltaX * unit);
        if (!wheelStepped && wheelTravel >= 8) {
            wheelStepped = true;
            move(direction);
        }
    };
    // Vertical scroll can start on the compositor without waiting for any carousel JS.
    const syncScrollInput = () => {
        const native = document.documentElement.dataset.effects === 'none';
        carousel.removeEventListener('touchmove', guardTouchSwipe);
        carousel.removeEventListener('wheel', onWheel);
        if (!native) carousel.addEventListener('touchmove', guardTouchSwipe, { passive: false });
        carousel.addEventListener('wheel', onWheel, { passive: native });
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
    carousel.addEventListener('focusin', event => {
        carouselFocused = true;
        cancelAutoplay();
        // A card reached with the keyboard is brought round to the front, as a
        // press on it would be. Left to the browser's own scroll it was shown
        // half a ring off, turned away and unseen. (A click focuses the card
        // too, but the press itself turns the ring then.)
        const card = event.target.closest?.('.project-card');
        let keyboard = false;
        try { keyboard = !!card?.matches(':focus-visible'); } catch (error) { /* Safari before 15.4 */ }
        if (!card || !keyboard || !isEnabled() || !initialized) return;
        const metrics = getMetrics();
        const position = metrics?.distance
            ? (card.offsetLeft + card.offsetWidth / 2 - carousel.scrollLeft - carousel.clientWidth / 2) / metrics.distance
            : 0;
        if (Math.abs(position) < .5) return;
        window.cancelAnimationFrame(scrollAnimation);
        currentPhysicalIndex = cards.indexOf(card);
        currentIndex = Number(card.dataset.carouselIndex) || 0;
        updateIndicators();
        animateScroll(getTargetForPhysicalIndex(currentPhysicalIndex));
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
            window.cancelAnimationFrame(scrollAnimation);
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
function buildLinkButtons(links = []) {
    return links
        .filter(link => link?.url && link.type !== 'viewer')
        .map(link => `<a href="${escapeAttribute(linkHref(link))}" target="_blank" rel="noopener" class="link-btn"><i class="${linkIcon(link)}" aria-hidden="true"></i> ${escapeAttribute(linkLabel(link))}</a>`)
        .join('');
}

function openModal(project, opener = document.activeElement) {
    const modal = document.getElementById('project-modal');
    const modalCard = modal.querySelector('.modal-scroll');
    modal.scrollTop = 0;
    if (modalCard) modalCard.scrollTop = 0;
    const isCoursework = project.category === 'Coursework';
    document.getElementById('modal-title').textContent = project.title;
    document.getElementById('modal-category').textContent = project.category;
    const quickLink = document.getElementById('modal-quick-link');
    if (quickLink) {
        const quickLinkUrl = project.quickLink?.url;
        quickLink.hidden = !quickLinkUrl;
        // The label goes in beside the icon; setting textContent wiped it.
        const quickLinkIcon = quickLink.querySelector('i');
        if (quickLinkIcon && project.quickLink?.type) quickLinkIcon.className = linkIcon(project.quickLink);
        quickLink.replaceChildren(...quickLink.querySelectorAll('i'), project.quickLink?.label || 'Full Project Breakdown');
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
    const overviewLabel = overview.querySelector('.modal-section-heading span');
    const overviewTitle = document.getElementById('modal-overview-title');
    overviewLabel.textContent = isCoursework ? 'Coursework' : 'Quick Overview';
    overviewTitle.textContent = isCoursework ? 'What I Did in Class' : 'The Main Parts';
    const defaultOverviewHeadings = isCoursework
        ? ['What I Needed to Learn', 'What I Worked On', 'What I Took From It']
        : ['Why I Made It', 'What I Did', 'How It Turned Out'];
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
        .map(([heading, body], index) => `<article class="modal-overview-item"><span>${String(index + 1).padStart(2, '0')}</span><h4>${escapeAttribute(heading)}</h4><p>${escapeAttribute(body)}</p></article>`)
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
    deepDiveHeading.hidden = isCoursework || !detailSections.length || overviewItems.length === 0;
    // Each project names its own details heading: not everything on the site was built.
    const deepDiveTitle = document.getElementById('modal-deep-dive-title');
    if (deepDiveTitle) {
        deepDiveTitle.dataset.fallback ??= deepDiveTitle.textContent;
        deepDiveTitle.textContent = project.detailsHeading || deepDiveTitle.dataset.fallback;
    }
    const details = document.getElementById('modal-details');
    const illustratedSections=isCoursework ? sections.filter(section=>section.figures?.length) : detailSections;
    details.innerHTML = illustratedSections.map(section => {
            const figures=(section.figures || []).map(({src,caption,alt,width,height}) =>
                `<figure class="article-cad-figure"><img src="${escapeAttribute(src)}" alt="${escapeAttribute(alt)}" width="${Number(width)}" height="${Number(height)}" loading="lazy" decoding="async"><figcaption>${escapeAttribute(caption)}</figcaption></figure>`
            ).join('');
            return `<section class="modal-detail-section"><h4>${escapeAttribute(section.heading)}</h4>${figures}<p>${escapeAttribute(section.body)}</p></section>`;
        }).join('');
    if (isCoursework) details.insertAdjacentHTML('beforeend','<section class="modal-detail-section"><h4>Want to see more?</h4><p>The class README on GitHub has more details and all of the work I saved from the class.</p></section>');
    document.getElementById('modal-tags').innerHTML = (project.tags || []).map(tag => `<span class="tag">${escapeAttribute(tag)}</span>`).join('');
    document.getElementById('modal-links').innerHTML = buildLinkButtons(project.links);
    const image = document.getElementById('modal-image');
    const leadMedia = project.motionImage || project.image;
    const modalSrcset = project.imageSrcset && !project.motionImage
        ? ` srcset="${escapeAttribute(project.imageSrcset)}" sizes="(min-width: 2560px) 1060px, min(100vw, 900px)"`
        : '';
    image.classList.toggle('has-motion-media', Boolean(project.motionImage));
    image.classList.toggle('is-certificate', project.imagePresentation === 'certificate');
    image.innerHTML = leadMedia
        ? `<img src="${escapeAttribute(leadMedia)}"${modalSrcset} alt="${escapeAttribute(describeImage(project, project.motionImage ? 'motion' : 'still'))}" decoding="async"${project.motionImage ? ' class="is-motion-media"' : ''}>`
        : `<div class="media-placeholder"><i class="fa-solid fa-film" aria-hidden="true"></i><span>Pictures coming soon</span><small>I have not added pictures for this project yet.</small></div>`;
    const media = document.getElementById('modal-media');
    // A media slot with nothing in it yet is left off the page.
    media.innerHTML = (project.media || []).filter(item => item?.src).map(item => item.type === 'video'
        ? `<figure class="modal-media-item modal-video">${buildVideoEmbed(item.src, item.label, { lazy: true })}<figcaption>${escapeAttribute(item.label)}</figcaption></figure>`
        : `<figure class="modal-media-item${item.type === 'gif' ? ' is-motion-media' : ''}${item.fit === 'contain' ? ' media-contain' : ''}"><img src="${escapeAttribute(item.src)}" alt="${escapeAttribute(item.alt || item.label)}" loading="lazy" decoding="async"><figcaption>${escapeAttribute(item.label)}</figcaption></figure>`
    ).join('');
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
        modal._origin = [modal._pressedCard, opener?.closest?.('.project-card') || opener].find(isOnScreen) || null;
        modal._pressedCard = null;
        aimSheetAt(modal, modal._origin);
    }
    setPageBehindModalInert(true);
    modal.inert = false;
    modal.classList.add('active'); modal.setAttribute('aria-hidden', 'false');
    document.getElementById('modal-close')?.focus({ preventScroll: true });
    document.dispatchEvent(new CustomEvent('portfolio:modal-open'));
}

function isOnScreen(element) {
    const rect = element?.isConnected && element.getBoundingClientRect();
    return Boolean(rect?.width) && rect.bottom > 0 && rect.right > 0 && rect.top < window.innerHeight && rect.left < window.innerWidth;
}

// Origin awareness: where the project sheet comes from and goes back to, as
// how far its centre stands from the card's and how much smaller it is there
// (portfolio.css, .modal-overlay > .modal-card). With no card on screen it
// rises a little from below, as it always did. The style is read once after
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
        set('--sheet-from-scale', Math.min(Math.max(rect.width / sheet.offsetWidth, .3), .96).toFixed(3));
        set('--sheet-tilt', '8deg');
    } else ['--sheet-from-x', '--sheet-from-y', '--sheet-from-scale', '--sheet-tilt'].forEach(name => sheet.style.removeProperty(name));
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
    let fell = read('site3dFell'), died = false;
    const fit = () => fell === 'lite' ? 'none' : (apple || inApp || small || fell === 'full' || window.__site3dForce === 'lite') ? 'lite' : 'full';
    // Marked open and no tab holding the lock: the tab it was open in died with it (a crash). Held, it is open in another
    // tab now (a second one, a View 3D CAD opened in a new one), and no crash. Without Web Locks, a crash as before.
    const settled = (marked && navigator.locks ? navigator.locks.query().then(({held}) => held.some(lock => lock.name === LOCK), () => false) : Promise.resolve(false)).then(elsewhere => {
        if (marked && !elsewhere) { died = true; fell = marked === 'lite' || fell === 'lite' ? 'lite' : 'full'; write('site3dFell', fell); write('site3dOpen', null); }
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
    // The X and Escape step the room back first (`cadBack` in cad/trainui-room.js): it leaves only from the room's or the garage's first view.
    const back = () => { try { if (frame?.contentWindow?.cadBack?.()) return; } catch {} exit(); };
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
            className: 'cad-frame', title: words.open, src: site3dFit.src('cad/?model=trainui-xl&at=desk&preload=all'), allow: 'fullscreen'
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
        import('./crew.js').then(({ crewLoading }) => {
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
            const mine = crew;
            if (mine && !reduced) {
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

function setPageBehindModalInert(inert) {
    document.querySelectorAll('body > :not(#project-modal, script)')
        .forEach(element => { element.inert = inert; });
}

function setupModal() {
    const modal = document.getElementById('project-modal');
    const modalCard = modal.querySelector('.modal-scroll');
    const sheet = modal.querySelector('.modal-card');
    const close = () => {
        if (!modal.classList.contains('active')) return;
        // Docked beside the site in 3D, it just goes (setupSite3d), the room staying up.
        // Taking a player off the page ends it, sound and all. (Sending it to
        // about:blank first fired its load while the project was still open,
        // which could wake the graphics adapter for a player that never ran.)
        modal.querySelectorAll('iframe').forEach(video => video.remove());
        const returnFocusTo = modal._returnFocusTo;
        modal._returnFocusTo = null;
        // Back into the card it came from, which takes it (peak-end).
        const landing = isOnScreen(modal._origin) ? modal._origin : null;
        aimSheetAt(modal, landing);
        if (landing && !reducedMotion.matches && document.documentElement.dataset.effects !== 'none') {
            landing.classList.remove('is-landing');
            void landing.offsetWidth;
            landing.classList.add('is-landing');
            landing.addEventListener('animationend', () => landing.classList.remove('is-landing'), { once: true });
        }
        modal.classList.add('is-familiar');
        setPageBehindModalInert(false);
        if (returnFocusTo?.isConnected && returnFocusTo !== document.body) returnFocusTo.focus({ preventScroll: true });
        modal.inert = true;
        modal.classList.remove('active');
        modal.setAttribute('aria-hidden', 'true');
        modal.scrollTop = 0;
        if (modalCard) modalCard.scrollTop = 0;
        document.dispatchEvent(new CustomEvent('portfolio:modal-close'));
    };
    document.getElementById('modal-close').addEventListener('click', close);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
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
    document.addEventListener('portfolio:visit-3d', () => { if (modal.classList.contains('active')) close(); });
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
