/* The hidden admin panel. Nothing here loads for a visitor: portfolio.js fetches this file only
   when someone types "aloe" outside a text field, or taps the footer's copyright line five
   times quickly. It works the page only through window.portfolioAdmin (portfolio.js), so it
   never keeps its own idea of the level, the look or the eye: it reads them back every frame.
   Its words are a developer's tool, not the portfolio's content, so they live here and not in
   portfolio-data.json. Every row folds open under the same white rounded-square arrow the
   archive rows wear. */
(() => {
    const api = window.portfolioAdmin;
    if (!api || window.portfolioAdminPanel) return;

    const style = document.createElement('style');
    style.textContent = `
.admin-backdrop {
    position: fixed; inset: 0; z-index: 2147483000;
    display: grid; place-items: center; padding: 16px;
    background: rgba(0, 0, 0, .62);
    opacity: 0; transition: opacity .18s ease;
}
.admin-backdrop.is-open { opacity: 1; }
.admin-backdrop[hidden] { display: none; }
.admin-panel {
    width: min(30rem, 100%); max-height: min(88vh, 46rem);
    display: flex; flex-direction: column; overflow: hidden;
    border: 1px solid var(--line, rgba(255,255,255,.16));
    border-radius: var(--radius-surface, 1.25rem);
    background: var(--glass-surface-dense, rgba(10, 10, 12, .97));
    color: var(--ink, #f7f4ed);
    box-shadow: 0 0 0 1px rgba(0,0,0,.6), 0 24px 70px rgba(0,0,0,.7);
    font-family: var(--font-body, Inter, system-ui, sans-serif);
    font-size: .875rem;
    transform: translate(var(--admin-x, 0px), calc(var(--admin-y, 0px) + 10px)) scale(.98);
    transition: transform .22s cubic-bezier(.2,.9,.3,1);
}
.admin-backdrop.is-open .admin-panel { transform: translate(var(--admin-x, 0px), var(--admin-y, 0px)); }
.admin-backdrop.is-dragging .admin-panel { transition: none; }
.admin-head {
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    cursor: grab; touch-action: none; user-select: none;
    padding: 18px 18px 14px 20px;
    border-bottom: 1px solid var(--line, rgba(255,255,255,.16));
}
.admin-eyebrow {
    display: block; margin-bottom: 4px;
    color: var(--blue-light, #9dccff);
    font-family: var(--font-display, "Barlow Condensed", sans-serif);
    font-size: .75rem; font-weight: 700; letter-spacing: .16em; text-transform: uppercase;
}
.admin-title {
    margin: 0;
    font-family: var(--font-display, "Barlow Condensed", sans-serif);
    font-size: 1.75rem; font-weight: 800; line-height: 1; letter-spacing: -.01em; text-transform: uppercase;
}
.admin-body { overflow-y: auto; overscroll-behavior: contain; padding: 4px 20px 20px; }
.admin-chip {
    display: inline-flex; align-items: center; justify-content: center; flex: none;
    width: 2.5rem; height: 2.5rem; padding: 0;
    border: 1px solid #ffffff; border-radius: var(--radius-control, .5rem);
    background: #ffffff; color: #0b0614;
    box-shadow: 0 0 0 4px rgba(0,0,0,.78), 0 0 18px 6px rgba(0,0,0,.55);
    cursor: pointer;
    transition: transform .3s cubic-bezier(.2,.9,.3,1), background-color .2s, border-color .2s;
}
.admin-chip:hover { background: var(--blue, #7ba8d8); border-color: var(--blue, #7ba8d8); }
.admin-chip:focus-visible, .admin-btn:focus-visible, .admin-section > summary:focus-visible {
    outline: 2px solid var(--blue, #7ba8d8); outline-offset: 4px;
}
.admin-chip svg { width: 14px; height: 14px; }
.admin-section { border-bottom: 1px solid var(--line, rgba(255,255,255,.16)); }
.admin-section > summary {
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    padding: 14px 0; list-style: none; cursor: pointer;
}
.admin-section > summary::-webkit-details-marker { display: none; }
.admin-section > summary strong {
    font-family: var(--font-display, "Barlow Condensed", sans-serif);
    font-size: 1.25rem; font-weight: 700; letter-spacing: .02em; text-transform: uppercase;
}
.admin-section > summary small { display: block; color: var(--muted, #a9a6a0); font-size: .75rem; }
.admin-section[open] > summary .admin-chip { transform: rotate(180deg); }
.admin-section-body { padding: 0 0 16px; display: grid; gap: 12px; }
.admin-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.admin-label {
    width: 100%; color: var(--muted, #a9a6a0);
    font-size: .6875rem; font-weight: 700; letter-spacing: .12em; text-transform: uppercase;
}
.admin-btn {
    min-height: 2.5rem; padding: 0 14px;
    border: 1px solid var(--line, rgba(255,255,255,.22)); border-radius: var(--radius-control, .5rem);
    background: transparent; color: var(--ink, #f7f4ed);
    font: inherit; font-weight: 600; cursor: pointer;
    transition: background-color .2s, color .2s, border-color .2s;
}
.admin-btn:hover:not(:disabled) { border-color: #ffffff; }
.admin-btn[aria-pressed="true"] { background: #ffffff; border-color: #ffffff; color: #0b0614; }
.admin-btn:disabled { opacity: .38; cursor: not-allowed; }
.admin-btn.is-danger:hover:not(:disabled) { border-color: #ff8f8f; color: #ffb3b3; }
.admin-segment { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 6px; width: 100%; }
.admin-readout { display: grid; grid-template-columns: auto 1fr; gap: 6px 16px; margin: 0; }
.admin-readout dt { color: var(--muted, #a9a6a0); }
.admin-readout dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; font-weight: 600; }
.admin-note { margin: 0; color: var(--muted, #a9a6a0); font-size: .75rem; }
.admin-hint { padding: 12px 20px; border-top: 1px solid var(--line, rgba(255,255,255,.16)); color: var(--muted, #a9a6a0); font-size: .75rem; }
@media (prefers-reduced-motion: reduce) {
    .admin-backdrop, .admin-panel, .admin-chip { transition: none; }
}`;
    document.head.append(style);

    const ARROW = '<i class="fa-solid fa-arrow-down" aria-hidden="true"></i>';
    const CROSS = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2 2l10 10M12 2L2 12" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
    const section = (title, note, body, open = false) => `
        <details class="admin-section"${open ? ' open' : ''}>
            <summary><span><strong>${title}</strong><small>${note}</small></span><span class="admin-chip" aria-hidden="true">${ARROW}</span></summary>
            <div class="admin-section-body">${body}</div>
        </details>`;

    const backdrop = document.createElement('div');
    backdrop.className = 'admin-backdrop';
    backdrop.hidden = true;
    backdrop.innerHTML = `
        <div class="admin-panel" role="dialog" aria-modal="true" aria-labelledby="admin-title" tabindex="-1">
            <div class="admin-head">
                <div><span class="admin-eyebrow">Admin // Debug</span><h2 class="admin-title" id="admin-title">Control room</h2></div>
                <button type="button" class="admin-chip" data-admin="close" aria-label="Close admin panel">${CROSS}</button>
            </div>
            <div class="admin-body">
                ${section('Effects level', 'Pick one and it holds there', `
                    <div class="admin-segment" role="group" aria-label="Effects level">
                        <button type="button" class="admin-btn" data-level="none">None</button>
                        <button type="button" class="admin-btn" data-level="medium">Medium</button>
                        <button type="button" class="admin-btn" data-level="high">High</button>
                    </div>
                    <div class="admin-row">
                        <button type="button" class="admin-btn" data-admin="lock" aria-pressed="false">Hold level</button>
                        <button type="button" class="admin-btn" data-admin="automatic">Return to automatic</button>
                    </div>
                    <p class="admin-note" data-admin-note="level"></p>`, true)}
                ${section('Look', 'Eye or Space, through a crack', `
                    <div class="admin-segment" role="group" aria-label="Look">
                        <button type="button" class="admin-btn" data-look="eye">Eye</button>
                        <button type="button" class="admin-btn" data-look="stars">Space</button>
                    </div>
                    <div class="admin-row"><button type="button" class="admin-btn" data-admin="crack">Spawn a crack</button></div>`, true)}
                ${section('Eye', 'Wake it or put it to sleep', `
                    <div class="admin-segment">
                        <button type="button" class="admin-btn" data-admin="wake">Wake</button>
                        <button type="button" class="admin-btn" data-admin="sleep">Sleep</button>
                    </div>`)}
                ${section('Readout', 'Live state of the page', `<dl class="admin-readout" data-admin="readout"></dl>`)}
                ${section('Session', 'Start over', `
                    <div class="admin-row"><button type="button" class="admin-btn is-danger" data-admin="reset">Clear session and reload</button></div>
                    <p class="admin-note">Forgets the remembered level, the lag history and the shader cap.</p>`)}
            </div>
            <div class="admin-hint">Drag the top bar to move it. Press Esc or click outside to close.</div>
        </div>`;
    document.body.append(backdrop);
    const panel = backdrop.querySelector('.admin-panel');
    const $ = selector => backdrop.querySelector(selector);
    const readout = $('[data-admin="readout"]');

    let open = false, frame = 0, lastFrame = 0, frames = [], returnFocus = null;
    const fps = () => {
        if (frames.length < 2) return '—';
        const span = frames[frames.length - 1] - frames[0];
        return span > 0 ? Math.round((frames.length - 1) * 1000 / span) : '—';
    };
    const NAMES = { none: 'None', medium: 'Medium', high: 'High', eye: 'Eye', stars: 'Space' };
    const render = () => {
        const s = api.state();
        const supported = api.levels();
        const hardware = s.renderer === 'hardware';
        backdrop.querySelectorAll('[data-level]').forEach(button => {
            const level = button.dataset.level;
            button.setAttribute('aria-pressed', String(s.level === level));
            button.disabled = !hardware || !supported.includes(level);
        });
        backdrop.querySelectorAll('[data-look]').forEach(button => {
            button.setAttribute('aria-pressed', String(s.look === button.dataset.look));
            button.disabled = s.switching;
        });
        $('[data-admin="lock"]').setAttribute('aria-pressed', String(s.locked));
        $('[data-admin="lock"]').disabled = !hardware;
        $('[data-admin="automatic"]').disabled = !hardware;
        $('[data-admin="crack"]').disabled = s.level === 'none' || s.switching || s.crack;
        $('[data-admin="wake"]').disabled = s.eye !== 'asleep';
        $('[data-admin="sleep"]').disabled = s.eye !== 'awake';
        $('[data-admin-note="level"]').textContent = !hardware
            ? 'This browser has no hardware graphics, so the page stays at None.'
            : s.locked ? 'Held: the frame monitor will not change it.' : 'Automatic: the page can step it down if it slows.';
        const rows = [
            ['Level', NAMES[s.level]],
            ['Why', s.reason],
            ['Held', s.locked ? 'yes' : 'no'],
            ['Slider maximum', s.ceiling === 'automatic' ? 'automatic' : NAMES[s.ceiling]],
            ['Renderer', s.renderer],
            ['Renderer cap', NAMES[s.rendererCeiling]],
            ['Look', NAMES[s.look]],
            ['Eye', s.eye],
            ['Switching', s.switching ? 'yes' : 'no'],
            ['Reduced motion', s.reducedMotion ? 'on' : 'off'],
            ['Frames / s', fps()]
        ];
        const html = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
        if (readout.innerHTML !== html) readout.innerHTML = html;
    };
    const tick = now => {
        frame = requestAnimationFrame(tick);
        frames.push(now);
        while (frames.length && now - frames[0] > 1000) frames.shift();
        if (now - lastFrame > 200) {
            lastFrame = now;
            render();
        }
    };

    const show = () => {
        if (open) return;
        open = true;
        returnFocus = document.activeElement;
        backdrop.hidden = false;
        render();
        requestAnimationFrame(() => backdrop.classList.add('is-open'));
        panel.focus({ preventScroll: true });
        frames = [];
        frame = requestAnimationFrame(tick);
    };
    const hide = () => {
        if (!open) return;
        open = false;
        cancelAnimationFrame(frame);
        frame = 0;
        backdrop.classList.remove('is-open');
        window.setTimeout(() => { if (!open) backdrop.hidden = true; }, 200);
        returnFocus?.focus?.({ preventScroll: true });
    };

    backdrop.addEventListener('click', event => {
        if (event.target === backdrop) { hide(); return; }
        const button = event.target.closest('button');
        if (!button || button.disabled) return;
        if (button.dataset.level) api.setLevel(button.dataset.level);
        else if (button.dataset.look) api.setLook(button.dataset.look);
        else switch (button.dataset.admin) {
            case 'close': hide(); break;
            case 'lock': api.setLocked(!api.state().locked); break;
            case 'automatic': api.automatic(); break;
            case 'crack': api.crack(); break;
            case 'wake': api.wakeEye(); break;
            case 'sleep': api.sleepEye(); break;
            case 'reset': api.resetSession(); break;
        }
        render();
    });
    // Presses inside the panel are not presses on the page: they must not wake the eye or put
    // off its sleep, nor open a crack under it.
    // (Pointer-downs still go through, so High's cursor shows its press over the panel.)
    backdrop.addEventListener('click', event => event.stopPropagation());
    backdrop.addEventListener('keydown', event => {
        if (event.key === 'Escape') { event.preventDefault(); hide(); return; }
        if (event.key !== 'Tab') return;
        const focusable = [...panel.querySelectorAll('button:not(:disabled), summary')];
        if (!focusable.length) return;
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
    // Typed keys inside the panel do not spell the secret word on the page behind.
    backdrop.addEventListener('keydown', event => { if (event.key.length === 1) event.stopPropagation(); });

    // Dragged by its top bar, anywhere on the screen, kept at least 48px of it in view; where
    // it was left is where it opens next time.
    let offsetX = 0, offsetY = 0, drag = null, dragged = false;
    const place = (x, y) => {
        const box = panel.getBoundingClientRect();
        const baseLeft = box.left - offsetX, baseTop = box.top - offsetY;
        const keep = 48;
        offsetX = Math.min(window.innerWidth - keep - baseLeft, Math.max(keep - box.width - baseLeft, x));
        offsetY = Math.min(window.innerHeight - keep - baseTop, Math.max(-baseTop, y));
        panel.style.setProperty('--admin-x', `${Math.round(offsetX)}px`);
        panel.style.setProperty('--admin-y', `${Math.round(offsetY)}px`);
    };
    const head = $('.admin-head');
    head.addEventListener('pointerdown', event => {
        if (event.button !== 0 || event.target.closest('button')) return;
        drag = { id: event.pointerId, x: event.clientX - offsetX, y: event.clientY - offsetY };
        dragged = false;
        head.setPointerCapture(event.pointerId);
        backdrop.classList.add('is-dragging');
    });
    head.addEventListener('pointermove', event => {
        if (drag?.id !== event.pointerId) return;
        dragged = true;
        place(event.clientX - drag.x, event.clientY - drag.y);
    });
    const endDrag = event => {
        if (drag?.id !== event.pointerId) return;
        drag = null;
        backdrop.classList.remove('is-dragging');
    };
    head.addEventListener('pointerup', endDrag);
    head.addEventListener('pointercancel', endDrag);
    // A drag that ends over the dimmed page is not a click outside.
    backdrop.addEventListener('click', event => {
        if (dragged && event.target === backdrop) {
            event.stopImmediatePropagation();
            dragged = false;
        }
    }, true);
    // A resized window does not strand it off screen.
    window.addEventListener('resize', () => { if (open) place(offsetX, offsetY); });

    window.portfolioAdminPanel = { toggle: () => (open ? hide() : show()), show, hide };
})();
