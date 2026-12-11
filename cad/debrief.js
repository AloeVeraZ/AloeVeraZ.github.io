// The project's words from the 2D site, as its sheet has them (`openModal` in portfolio.js; `drawSheet` below), standing down the right of the view while a robot's run
// plays and after. Each phase of the run marks the words of the card it shows (`cadViewer.debriefs`: a
// model, a phase and a quote from its card) and scrolls them into sight; once the run is over the card
// goes back to its top and stays (`project`). The card is glass over the view, the scene going on under it,
// but the model is never under it: the viewers frame it in the part the card leaves free (`free`, `offset`).
const site = fetch(new URL('../portfolio-data.json', import.meta.url)).then(r => r.json()).catch(() => null);
const at = url => /^(https?:|\/|data:|#)/.test(url) ? url : '../' + url;
const make = (tag, className, text) => Object.assign(document.createElement(tag), {className, ...(text !== undefined && {textContent: text})});
// A name in one word of two ("MotionModule") may break between them: in a narrow box it stacks rather than spill out.
export function debriefs(stage, words, onLayout = () => {}, only = null) {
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
    // Read as it goes (Aloe): the words scroll at the pace of the scrolling and the run goes with them, never
    // stopped or jumped, however fast. Where words a phase marks (the viewer's `stops`: {quote, from}) come up to
    // the reading line the run is at that phase's start (`from`, 0 to 1), and evenly between; phases marked in
    // another order than they play are left out, so the run only goes on as the words do. With none it plays
    // between the case study's summary and its first key iteration. `onWant` hears where the words are and the run.
    let planned = null, stops = null;
    const want = p => { if (!scrub) return; scrub.want = Math.min(1, Math.max(0, p)); scrub.onWant(scrub.want, runAt(scrub.want)); };
    const runAt = p => {
        const list = stops ?? measure();
        if (!list.length) return p;
        let a = {at: 0, run: 0};
        for (const b of [...list, {at: 1, run: 1}]) {
            if (p <= b.at) return a.run + (b.run - a.run) * (p - a.at) / Math.max(1e-6, b.at - a.at);
            a = b;
        }
        return 1;
    };
    // The longest run of points rising both in the words and in the run.
    const rising = list => {
        const best = list.map(() => 1), prev = list.map(() => -1);
        list.forEach((b, i) => { for (let j = 0; j < i; j++) if (list[j].at < b.at && list[j].run < b.run && best[j] + 1 > best[i]) { best[i] = best[j] + 1; prev[i] = j; } });
        const chain = [];
        for (let i = best.indexOf(Math.max(...best)); i >= 0; i = prev[i]) chain.unshift(list[i]);
        return chain;
    };
    // Where the words lie now (0 to 1 of the card's scroll) against where the run is.
    const measure = () => {
        const max = card.scrollHeight - card.clientHeight, line = card.clientHeight / 3, box = card.getBoundingClientRect();
        if (!scrub || !planned || card.hidden || max <= 0) return [];
        const y = r => Math.min(1, Math.max(0, (r.top - box.top + card.scrollTop - line) / max));
        // (Searched inside marks too: the words marked now are split off into one. An anchor at the run's very start
        // only holds the run still above it, so it is left out.)
        const all = [], walk = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) all.push(walk.currentNode);
        const found = rising(planned.filter(s => s.from > .01).map(s => {
            const node = all.find(n => n.data.includes(s.quote));
            if (!node) return null;
            const range = document.createRange(), i = node.data.indexOf(s.quote);
            range.setStart(node, i); range.setEnd(node, i + s.quote.length);
            // (Words in sight from the start come a little way in, so the run doesn't jump at the first stroke.)
            return {at: Math.max(.03, y(range.getBoundingClientRect())), run: s.from};
        }).filter(Boolean).sort((a, b) => a.at - b.at || a.run - b.run));
        const study = card.querySelector('.sheet-heading + .project-summary'), first = card.querySelector('.case-version');
        if (!found.length && study) found.push({at: y(study.getBoundingClientRect()), run: 0});
        // (The run done by the first key iteration, unless its words go on past it.)
        const end = first && y(first.getBoundingClientRect());
        if (end && found.length && end > found.at(-1).at) found.push({at: end, run: 1});
        return stops = found;
    };
    stage.addEventListener('wheel', event => {
        if (!scrub || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
        event.preventDefault(); event.stopPropagation();
        const px = event.deltaY * (event.deltaMode === 1 ? 40 : event.deltaMode === 2 ? stage.clientHeight : 1);
        // A light, slow stroke on a trackpad (a few pixels an event) goes further than its pixels, so it doesn't
        // feel stiff; a flick's or a wheel's big steps (tens of pixels) stay nearly as they are.
        want(scrub.want + px * (1 + 2.5 / (1 + Math.abs(px) / 6)) / (stage.clientHeight * scrub.screens));
    }, {capture: true, passive: false});
    let touchY = null;
    stage.addEventListener('touchstart', event => { touchY = event.touches[0]?.clientY ?? null; }, {capture: true, passive: true});
    stage.addEventListener('touchmove', event => {
        const y = event.touches[0]?.clientY;
        if (!scrub || touchY === null || y === undefined || event.target.closest?.('.run-bar')) return;
        event.preventDefault();
        want(scrub.want + (touchY - y) / (stage.clientHeight * scrub.screens)); touchY = y;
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
        stops = null;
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
    // (`only`: every card here is that project's, a model opened from its sheet that the room files under another.)
    const projectOf = model => only || words.models.find(m => m.id === model)?.project;
    // The card, drawn once for a project and kept while its runs play.
    // (`id` a project's id, or a card's own {id, title, cardSummary}: a model with no project yet.)
    const draw = async id => {
        const key = id?.id ?? id;
        if (cardFor === key) return true;
        known = (await site)?.projects || known;
        const p = typeof id === 'object' ? id : known.find(p => p.id === id);
        if (!p) return false;
        cardFor = key; marked = null;
        // A model with no project yet (`model`): its own name and brief.
        if (typeof id === 'object') {
            const info = make('div', 'project-info'), heading = make('div', 'project-heading');
            heading.append(make('h3', 'project-title', p.title));
            info.append(heading, make('p', 'project-summary', p.cardSummary || ''));
            return place(info);
        }
        return drawSheet(p);
    };
    // Each project it is related to (`related`) that the room can go to (`cadOpenProject`) gets a button by its
    // links, named for that project, that takes the view there.
    let known = [];
    const tagsAndLinks = p => {
        const tags = make('div', 'project-tags'); tags.append(...(p.tags || []).map(t => make('span', 'tag', t)));
        const links = make('div', 'project-action-links');
        links.append(...(p.links || []).filter(l => l?.url && l.type !== 'viewer').map(l =>
            Object.assign(make('a', 'link-btn', l.label), {href: at(l.url), target: '_blank', rel: 'noopener'})));
        const related = make('div', 'related-links');
        for (const other of (p.related || []).map(id => known.find(q => q.id === id)).filter(Boolean)) {
            const go = Object.assign(make('button', 'link-btn related-link', other.title), {type: 'button'});
            // The room flies to it, from its own page or from a model's frame inside it; one it can't fly to, or not just
            // now (a piece lifted, the field), opens its 2D sheet over the room (`portfolioOpenSheet`, portfolio.js).
            go.addEventListener('click', () => {
                const reach = name => [window, window.parent, window.top].map(w => { try { return w[name] && w; } catch { return null; } }).find(Boolean);
                const room = reach('cadOpenProject'), page = reach('portfolioOpenSheet');
                if (!(room?.cadOpenProject(other.id, true) && room.cadOpenProject(other.id))) page?.portfolioOpenSheet(other.id);
            });
            related.append(go);
        }
        // With a version to go to, its button stands in a column of its own to the right of the tags and links,
        // as tall as both (viewer.css `.project-foot`).
        const foot = make('div', 'project-foot');
        foot.append(tags, links);
        if (related.children.length) foot.append(related), foot.classList.add('has-related');
        return [foot];
    };
    // The tags and links take only as wide as their widest row (the tag or button that reaches furthest right), so
    // the version's column starts one tag gap past it and takes the rest (viewer.css `--foot-left`). Measured in
    // proportion to the row, so a card still sliding in or scaled measures the same.
    const fitFoot = () => requestAnimationFrame(() => {
        const foot = card.querySelector('.project-foot.has-related');
        if (!foot) return;
        foot.style.removeProperty('--foot-left');
        const box = foot.getBoundingClientRect();
        const ends = [...foot.querySelectorAll(':scope > .project-tags > *, :scope > .project-action-links > *')].map(e => e.getBoundingClientRect().right);
        if (!box.width || !ends.length) return;
        foot.style.setProperty('--foot-left', `${Math.ceil((Math.max(...ends) - box.left) / box.width * foot.clientWidth)}px`);
        // Whole words only (Aloe): the version's name shrinks until its longest word fits its column.
        for (const b of foot.querySelectorAll('.related-link')) {
            b.style.removeProperty('font-size');
            for (let px = parseFloat(getComputedStyle(b).fontSize); b.scrollWidth > b.clientWidth && px > 10;) b.style.fontSize = `${--px}px`;
        }
    });
    addEventListener('resize', fitFoot);
    const place = (...parts) => {
        card.replaceChildren(...parts, make('p', 'debrief-hint'));
        card.querySelector('.debrief-hint').hidden = true;
        stay(); card.hidden = false; layout(); fitFoot(); stops = null;
        return true;
    };
    // The project's words as its 2D sheet has them (portfolio.js `openModal`), in the same order and by the same
    // rules, so the two read alike word for word: the room's card leaves out only the sheet's pictures, captions,
    // videos and its link to the room itself. Its headings are the data's (`cadViewer.sheet...`, `case...`).
    const drawSheet = p => {
        const info = make('div', 'project-info'), heading = make('div', 'project-heading');
        heading.append(make('h3', 'project-title', p.title));
        if (p.category) heading.append(make('div', 'project-category', p.category));
        if (p.quickLink?.url) heading.append(Object.assign(make('a', 'link-btn', p.quickLink.label || words.sheetQuickLink), {href: at(p.quickLink.url), target: '_blank', rel: 'noopener'}));
        if (p.period) heading.append(make('div', 'project-period', p.period));
        info.append(heading);
        if (p.programSummary) info.append(make('p', 'project-summary', p.programSummary));
        if (p.summary) info.append(make('p', 'project-summary', p.summary));
        const part = (label, ...body) => {
            body = body.filter(Boolean);
            if (!body.length) return;
            const section = make('section', 'case-part');
            if (label) section.append(make('h4', '', label));
            section.append(...body);
            info.append(section);
        };
        const text = t => t && make('p', '', t);
        const course = p.category === 'Coursework', c = p.caseStudy?.title ? p.caseStudy : null;
        // The overview: its three parts, or where it is empty the first three sections, which the details then skip.
        const o = p.overview || {}, sections = p.sections || [];
        const headings = o.headings?.length === 3 ? o.headings : course ? words.sheetOverviewHeadingsCourse : words.sheetOverviewHeadings;
        const hasOverview = Boolean(o.problem || o.method || o.result);
        const items = (hasOverview ? [[headings[0], o.problem], [headings[1], o.method], [headings[2], o.result]] : sections.slice(0, 3).map(s => [s.heading, s.body])).filter(([, body]) => body);
        const details = hasOverview ? sections : sections.slice(3);
        if (items.length) {
            info.append(make('h3', 'sheet-heading', course ? words.sheetOverviewCourse : words.sheetOverview));
            for (const [h, body] of items) part(h, text(body));
        }
        if (c) {
            info.append(make('h3', 'sheet-heading', c.title));
            if (c.summary) info.append(make('p', 'project-summary', c.summary));
            const version = v => {
                const block = make('div', 'case-version');
                block.dataset.version = v.version;
                // (A project with one version has no name for it.)
                if (v.version) block.append(make('h5', '', v.version));
                for (const [field, label] of [['built', 'caseBuilt'], ['fixed', 'caseFixed'], ['problems', 'caseProblems'], ['risks', 'caseRisks']]) {
                    if (!v[field]) continue;
                    // (A label left empty in the data, as "What it was" is under the version's own name, is left out.)
                    const line = make('p', '');
                    if (words[label]) line.append(make('strong', '', words[label]), ' ');
                    line.append(v[field]);
                    block.append(line);
                }
                return block;
            };
            part(words.caseConstraints, text(c.constraints));
            // A work project (an internship's) was given its problem, and was a part of a team's work: headed so.
            const work = p.category === 'Internship / Work Projects';
            part(work ? words.caseBrief : words.caseProblem, text(c.problem));
            part(work ? words.caseTeamRole : words.caseRole, text(c.role));
            part(words.caseIterations, ...c.iterations.map(version));
            part(words.caseNext, text(c.nextSteps));
            part(words.caseResults, text(c.results));
            part(words.caseLessons, text(c.lessons));
        } else if (course) {
            // Coursework shows only the sections that have pictures, under no heading, then where to see more.
            for (const s of sections.filter(s => s.figures?.length)) part(s.heading, text(s.body));
            part(words.sheetMoreHeading, text(words.sheetMoreBody));
        } else if (details.length) {
            if (items.length) info.append(make('h3', 'sheet-heading', p.detailsHeading || words.sheetDetails));
            for (const s of details) part(s.heading, text(s.body));
        }
        info.append(...tagsAndLinks(p));
        return place(info);
    };
    // Marks a quote in the card (the first run of text holding it, past any label in its line) and brings it into sight.
    // The first run of the card's words holding `quote`.
    const textWith = quote => quote && [...card.querySelectorAll('.project-title, .project-period, .project-summary, .case-part p, .tag, .link-btn')].flatMap(e => [...e.childNodes]).find(n => n.nodeType === Node.TEXT_NODE && n.data.includes(quote));
    const mark = quote => {
        if (marked === quote) return;
        card.querySelectorAll('mark').forEach(m => { const parent = m.parentNode; m.replaceWith(m.textContent); parent.normalize(); });
        marked = quote;
        const run = textWith(quote);
        if (!run) return;
        const m = make('mark', '', quote), at = run.splitText(run.data.indexOf(quote));
        at.splitText(quote.length); at.replaceWith(m);
        const r = m.getBoundingClientRect(), c = card.getBoundingClientRect();
        // (While a run is scrubbed the card's words go with the bar instead.)
        if (!scrub) card.scrollTo({top: card.scrollTop + r.top - c.top - card.clientHeight / 3, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
    };
    // Put away, the card goes back out the way it came (viewer.css `is-leaving`) before it is gone.
    let leaving = 0;
    const hide = () => {
        cardFor = marked = null;
        if (card.hidden || leaving) return;
        card.classList.add('is-leaving');
        leaving = setTimeout(() => { leaving = 0; card.classList.remove('is-leaving'); card.hidden = true; card.replaceChildren(); layout(); }, 250);
    };
    const stay = () => { if (leaving) { clearTimeout(leaving); leaving = 0; card.classList.remove('is-leaving'); } };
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
        // The room's own under the project's words, drawn after `project`: buttons in the version column that the
        // data has no project for (`versions`, {label, go}: the other MotionModule) and something of its own below
        // everything else (`below`: a MotionModule's bench, module-sandbox.js). Called again, the last ones go.
        extras({versions = [], below = null} = {}) {
            card.querySelectorAll('.is-extra').forEach(e => e.remove());
            const foot = card.querySelector('.project-foot');
            if (foot && versions.length) {
                const column = foot.querySelector('.related-links') || foot.appendChild(make('div', 'related-links'));
                for (const v of versions) {
                    const go = Object.assign(make('button', 'link-btn related-link is-extra', v.label), {type: 'button'});
                    go.addEventListener('click', v.go);
                    column.append(go);
                }
            }
            foot?.classList.toggle('has-related', !!foot.querySelector('.related-links')?.children.length);
            if (below) { below.classList.add('is-extra'); card.append(below); }
            fitFoot(); stops = null;
        },
        // Something of the viewer's own in the card's place (a MotionModule's bench, module-sandbox.js), under `key`.
        panel(key, node) {
            if (cardFor === key) return;
            cardFor = key; marked = null;
            stay(); card.replaceChildren(node); card.hidden = false; card.scrollTop = 0; layout();
        },
        // A run of `seconds` scrubbed by scrolling from `at` (0 to 1): `onWant` hears where it is scrolled to,
        // and the viewer, easing its run after it, says each frame how far it has got (`shown`).
        scrub(seconds, onWant, at = 0) {
            // (A case study takes at least as many screens as it is long, to be read as it goes by.)
            const long = card.querySelector('.case-study') ? card.scrollHeight / Math.max(1, card.clientHeight) : 0;
            stops = null;
            scrub = {screens: Math.max(3, seconds / 3, long), want: at, onWant, seconds};
            bar.hidden = false; card.toggleAttribute('data-scrub', true); stage.toggleAttribute('data-scrub', true);
            this.shown(at);
        },
        // The key iteration across the card's middle as it is scrolled (its `version`), or null between them.
        reading() {
            const box = card.getBoundingClientRect(), middle = box.top + box.height / 2;
            const block = [...card.querySelectorAll('.case-version')].find(b => { const r = b.getBoundingClientRect(); return r.top <= middle && r.bottom >= middle; });
            return block ? block.dataset.version : null;
        },
        // The words each phase of a run marks and where in the run (0 to 1) that phase starts ({quote, from}).
        stops(list) { planned = list; stops = null; },
        unscrub() { planned = stops = null; scrub = null; bar.hidden = true; card.removeAttribute('data-scrub'); stage.removeAttribute('data-scrub'); },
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
