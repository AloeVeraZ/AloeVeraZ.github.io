// The project's own card from the 2D site (picture, category, title, period, summary, tags and links, as
// `createProjectCard` in portfolio.js draws it) standing down the right of the view while a robot's run
// plays and after. Each phase of the run marks the words of the card it shows (`cadViewer.debriefs`: a
// model, a phase and a quote from its card) and scrolls them into sight; once the run is over the card
// goes back to its top and stays (`project`). The card is glass over the view, the scene going on under it,
// but the model is never under it: the viewers frame it in the part the card leaves free (`free`, `offset`).
const site = fetch(new URL('../portfolio-data.json', import.meta.url)).then(r => r.json()).catch(() => null);
const at = url => /^(https?:|\/|data:|#)/.test(url) ? url : '../' + url;
const make = (tag, className, text) => Object.assign(document.createElement(tag), {className, ...(text !== undefined && {textContent: text})});

export function debriefs(stage, words, onLayout = () => {}) {
    const card = make('aside', 'debrief');
    card.hidden = true;
    stage.append(card);
    let cardFor = null, marked = null;
    // A run is scrubbed by scrolling, as a 3D product page plays its animation down the page: the wheel or
    // a finger anywhere over the view moves it on and back, the bar beside the card shows how far (drag it
    // to go anywhere in the run), and the card's words scroll along with it. The top replays it, the
    // bottom ends it. `scrub` is {screens: how many view heights of scrolling the whole run takes, want, onWant}.
    const bar = make('div', 'run-bar'), thumb = make('div', 'run-thumb');
    bar.append(thumb); bar.hidden = true; stage.append(bar);
    let scrub = null;
    const want = p => { if (!scrub) return; scrub.want = Math.min(1, Math.max(0, p)); scrub.onWant(scrub.want); };
    stage.addEventListener('wheel', event => {
        if (!scrub || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
        event.preventDefault(); event.stopPropagation();
        const px = event.deltaY * (event.deltaMode === 1 ? 40 : event.deltaMode === 2 ? stage.clientHeight : 1);
        want(scrub.want + px / (stage.clientHeight * scrub.screens));
    }, {capture: true, passive: false});
    let touchY = null;
    stage.addEventListener('touchstart', event => { touchY = event.touches[0]?.clientY ?? null; }, {capture: true, passive: true});
    stage.addEventListener('touchmove', event => {
        const y = event.touches[0]?.clientY;
        if (!scrub || touchY === null || y === undefined || event.target.closest?.('.run-bar')) return;
        event.preventDefault(); want(scrub.want + (touchY - y) / (stage.clientHeight * scrub.screens)); touchY = y;
    }, {capture: true, passive: false});
    // The bar's thumb dragged, or the bar pressed anywhere: the run goes there.
    let barHeld = false;
    const toBar = event => { const r = bar.getBoundingClientRect(), t = thumb.offsetHeight; want((event.clientY - r.top - t / 2) / Math.max(1, r.height - t)); };
    bar.addEventListener('pointerdown', event => { event.stopPropagation(); barHeld = true; try { bar.setPointerCapture(event.pointerId); } catch {} toBar(event); });
    bar.addEventListener('pointermove', event => { if (barHeld) toBar(event); });
    // (Let go, the keys go back to the view: Escape and the arrows are its.)
    for (const type of ['pointerup', 'pointercancel']) bar.addEventListener(type, () => { barHeld = false; stage.querySelector('canvas')?.focus({preventScroll: true}); });
    // Down the right of the view, or along the bottom of a narrow one (`data-card`, viewer.css); `strip`
    // is how much of the view it takes that way, margins and all. A change re-frames the view (`onLayout`).
    let strip = 0;
    const layout = () => {
        const was = strip;
        if (card.hidden) { delete stage.dataset.card; strip = 0; }
        else {
            stage.dataset.card = stage.clientWidth < stage.clientHeight * 1.1 ? 'bottom' : 'right'; // by its shape, the same at any browser zoom
            strip = stage.dataset.card === 'right' ? stage.clientWidth - card.offsetLeft : stage.clientHeight - card.offsetTop + 12;
        }
        stage.style.setProperty('--strip', strip + 'px');
        if (Math.abs(strip - was) > .5) onLayout();
    };
    new ResizeObserver(layout).observe(stage);
    const find = (model, phase) => (words.debriefs || []).find(d => d.model === model && d.phase === phase);
    const projectOf = model => words.models.find(m => m.id === model)?.project;
    // The card, drawn once for a project and kept while its runs play.
    // (`id` a project's id, or a card's own {id, title, cardSummary}: a model with no project yet.)
    const draw = async id => {
        const key = id?.id ?? id;
        if (cardFor === key) return true;
        const p = typeof id === 'object' ? id : (await site)?.projects.find(p => p.id === id);
        if (!p) return false;
        cardFor = key; marked = null;
        const picture = make('div', 'project-image-wrapper');
        if (p.image) picture.append(Object.assign(make('img', 'project-image'), {src: at(p.image), alt: p.imageAlt || p.title, decoding: 'async'}));
        if (p.category) picture.append(make('span', 'project-category-badge', p.category));
        const heading = make('div', 'project-heading');
        heading.append(make('h3', 'project-title', p.title));
        if (p.period) heading.append(make('div', 'project-period', p.period));
        const tags = make('div', 'project-tags'); tags.append(...(p.tags || []).map(t => make('span', 'tag', t)));
        const links = make('div', 'project-action-links');
        links.append(...(p.links || []).filter(l => l?.url && l.type !== 'viewer').map(l =>
            Object.assign(make('a', 'link-btn', l.label), {href: at(l.url), target: '_blank', rel: 'noopener'})));
        const info = make('div', 'project-info');
        info.append(heading, make('p', 'project-summary', p.cardSummary || p.summary || ''), tags, links);
        card.replaceChildren(...(p.image || p.category ? [picture] : []), info, make('p', 'debrief-hint'));
        card.querySelector('.debrief-hint').hidden = true;
        card.hidden = false; layout();
        return true;
    };
    // Marks a quote in the card (the first piece of its text holding it) and brings it into sight.
    const mark = quote => {
        if (marked === quote) return;
        card.querySelectorAll('mark').forEach(m => { const parent = m.parentNode; m.replaceWith(m.textContent); parent.normalize(); });
        marked = quote;
        const holder = quote && [...card.querySelectorAll('.project-title, .project-period, .project-summary, .tag, .link-btn')].find(e => e.textContent.includes(quote));
        if (!holder) return;
        const text = holder.textContent, i = text.indexOf(quote);
        holder.replaceChildren(text.slice(0, i), make('mark', '', quote), text.slice(i + quote.length));
        const m = holder.querySelector('mark'), r = m.getBoundingClientRect(), c = card.getBoundingClientRect();
        // (While a run is scrubbed the card's words go with the bar instead.)
        if (!scrub) card.scrollTo({top: card.scrollTop + r.top - c.top - card.clientHeight / 3, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
    };
    const hide = () => { cardFor = marked = null; card.hidden = true; card.replaceChildren(); layout(); };
    return {
        async show(model, phase, hint = '') {
            const id = projectOf(model);
            if (!id || !await draw(id)) return;
            const line = card.querySelector('.debrief-hint');
            line.textContent = hint; line.hidden = !hint;
            mark(find(model, phase)?.quote || null);
        },
        // The run over: the card back at its top, nothing marked, a line under it (how to drive it, say).
        async project(id, hint = '') {
            if (!await draw(id)) return hide();
            mark(null);
            const line = card.querySelector('.debrief-hint');
            line.textContent = hint; line.hidden = !hint;
            if (!scrub) card.scrollTo({top: 0, behavior: 'smooth'});
        },
        // A model with no project on the site yet: its own name and brief as the card.
        async model(id) {
            const m = words.models.find(m => m.id === id);
            if (!m || !await draw({id: 'model:' + id, title: m.label, cardSummary: m.brief})) return hide();
            mark(null);
        },
        hide,
        // A run of `seconds` scrubbed by scrolling from `at` (0 to 1): `onWant` hears where it is scrolled to,
        // and the viewer, easing its run after it, says each frame how far it has got (`shown`).
        scrub(seconds, onWant, at = 0) {
            scrub = {screens: Math.max(3, seconds / 3), want: at, onWant};
            bar.hidden = false; card.toggleAttribute('data-scrub', true); stage.toggleAttribute('data-scrub', true);
            this.shown(at);
        },
        unscrub() { scrub = null; bar.hidden = true; card.removeAttribute('data-scrub'); stage.removeAttribute('data-scrub'); },
        scrubbing: () => !!scrub,
        // Moved by hand or by the viewer (a run resumed where it was left): the bar and card go there too.
        scrollTo(p) { if (scrub) { scrub.want = p; this.shown(p); } },
        shown(p) {
            if (!scrub) return;
            p = Math.min(1, Math.max(0, p));
            thumb.style.transform = `translateY(${p * Math.max(0, bar.clientHeight - thumb.offsetHeight)}px)`;
            card.scrollTop = p * Math.max(0, card.scrollHeight - card.clientHeight);
        },
        // The part of a width × height view the card leaves free, to frame the model in.
        free(width, height) {
            const right = stage.dataset.card === 'right';
            return {width: Math.max(1, width - (right ? strip : 0)), height: Math.max(1, height - (right ? 0 : strip))};
        },
        // The whole view drawn, the framing (made for the free part) kept in the free part: as if the
        // camera's view ran on under the card.
        offset(camera, width, height) {
            const f = this.free(width, height);
            if (f.width === width && f.height === height) camera.clearViewOffset();
            else camera.setViewOffset(f.width, f.height, 0, 0, width, height);
        }
    };
}
