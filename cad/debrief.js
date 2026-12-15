import { portfolioData } from './portfolio-data.js';
// The project's words from the 2D site, as its sheet has them (`openModal` in portfolio.js; `drawSheet` below), standing down the right of the view while a robot's run
// plays and after. Each phase of the run marks the words of the card it shows (`cadViewer.debriefs`: a
// model, a phase and a quote from its card) and scrolls them into sight. At the foot the reader can
// inspect the model or scroll back through the guide. The card is glass over the view, the scene going on under it,
// but the model is never under it: the viewers frame it in the part the card leaves free (`free`, `offset`).
const site = portfolioData().catch(() => null);
const at = url => /^(https?:|\/|data:|#)/.test(url) ? url : '../' + url;
const make = (tag, className, text) => Object.assign(document.createElement(tag), {className, ...(text !== undefined && {textContent: text})});

// Where the main gallery has a clearer close-up, use its photo and its own alt text. A `cutout`
// is the same photo with its background taken out, to stand on the card itself.
const photoCrops = {
    glowlings: {detail: 'assets/glowlings-star-neutral.webp', cutout: 'assets/glowlings-star-neutral-cutout.webp'},
    'trainui-mini': {cutout: 'assets/train-ui-mini-desk-cutout.webp'},
    'kiwi-v2': {
        image: 'assets/kiwi-swerve-v2.webp',
        imageSrcset: 'assets/kiwi-swerve-v2-900.webp 900w, assets/kiwi-swerve-v2.webp 1448w',
        imageAlt: 'Kiwi Swerve V2 on a wooden floor with its pocketed aluminum belly pan, drive belts and upright battery holder.'
    },
    'internship-project-02': {detail: 'assets/a301-swerve-module-gearing.webp'}
};
function buildPhoto(project) {
    const crop = photoCrops[project.model] || photoCrops[project.id] || {};
    const {detail, cutout} = crop;
    const photoSource = crop.image ? crop : project;
    const closeup = detail && project.media?.find(m => m.src === detail);
    const src = cutout || closeup?.src || photoSource.image;
    if (!src) return null;
    const button = make('button', 'project-image-wrapper');
    button.type = 'button';
    button.setAttribute('aria-label', 'View full photo of ' + project.title);
    button.setAttribute('aria-haspopup', 'dialog');
    const photo = make('img', 'project-image');
    photo.alt = closeup?.alt || photoSource.imageAlt || project.title;
    photo.decoding = 'async';
    photo.draggable = false;
    if (!cutout && !closeup && photoSource.imageSrcset) {
        photo.sizes = '(max-width: 700px) 95vw, 416px';
        photo.srcset = photoSource.imageSrcset.split(',').map(part => at(part.trim())).join(', ');
    }
    photo.src = at(src);
    button.append(photo);
    button.addEventListener('click', () => {
        const dialog = make('dialog', 'project-original');
        dialog.setAttribute('aria-label', project.title);
        const full = Object.assign(make('img', ''), {src: photo.src, alt: photo.alt});
        const close = make('button', '', '×');
        close.type = 'button';
        close.setAttribute('aria-label', 'Close photo');
        dialog.append(full, close);
        dialog.addEventListener('click', () => dialog.close());
        // Escape belongs to the photograph until the dialog closes.
        dialog.addEventListener('keydown', event => event.stopPropagation());
        dialog.addEventListener('close', () => dialog.remove(), {once:true});
        document.body.append(dialog);
        dialog.showModal();
    });
    return button;
}
// A name in one word of two ("MotionModule") may break between them: in a narrow box it stacks rather than spill out.
export function debriefs(stage, words, onLayout = () => {}, only = null) {
    const card = make('aside', 'debrief');
    card.hidden = true;
    stage.append(card);
    let cardFor = null, marked = null, arriving = true;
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
    // from the case study's summary to the card's end. `onWant` hears where the words are and the run.
    // A run told in beats (`even`: the desk and field tours) goes the other way round: the scroll moves the run evenly and
    // the words go with it, slowed down where a beat's words are too few for it to be seen (`MIN_BEAT`): `knots`
    // ([run, words], 0 to 1) are where each beat starts and stops, and `placed` tells the viewer (`places`).
    let planned = null, stops = null, placed = null, knots = null;
    // Give even two phrases on one line distinct travel. A paragraph may stay put while
    // the highlight advances, including when the last paragraph already fits on screen.
    const MIN_BEAT = 290;
    const along = (q, from, to) => {
        let a = knots[0];
        for (const b of knots) { if (q <= b[from]) return a[to] + (b[to] - a[to]) * (q - a[from]) / Math.max(1e-6, b[from] - a[from]); a = b; }
        return 1;
    };
    const want = q => {
        if (!scrub) return;
        scrub.want = Math.min(1, Math.max(0, q));
        if (scrub.even && (stops ?? measure()) && knots) scrub.onWant(along(scrub.want, 0, 1), scrub.want);
        else scrub.onWant(scrub.want, runAt(scrub.want));
    };
    // How far a stroke of `px` moves it: an even run takes longer than its words by as much as they were slowed.
    const stroke = px => {
        if (scrub.even && !stops) measure();
        // Measured runs already include the travel for every animation. Multiplying
        // that by the running time again made short cards take eight screens to rewind.
        return px / (scrub.even && knots ? scrub.distance : Math.max(1, stage.clientHeight) * scrub.screens);
    };
    const runAt = p => {
        const list = stops ?? measure();
        if (scrub.even || !list.length) return p;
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
        knots = null;
        if (!scrub || !planned?.length || card.hidden || (max <= 0 && !scrub.even)) return (placed = null, []);
        // (The reading line slides from a third of the way down to the bottom as the card is scrolled, so the last
        // lines, which can't be scrolled up to a third, come to it too.)
        const y = r => Math.min(1, Math.max(0, (r.top - box.top + card.scrollTop - line) / (card.scrollHeight - line)));
        // (Searched inside marks too: the words marked now are split off into one. An anchor at the run's very start
        // only holds the run still above it, so it is left out.)
        const all = [], walk = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) all.push(walk.currentNode);
        // The run stands still till the card's first heading (The Main Parts) comes to its top (Aloe: nothing
        // should play as a card opens); words read before then are left out.
        const first = card.querySelector('.sheet-heading');
        const start = first && max > 0 ? Math.min(1, Math.max(0, (first.getBoundingClientRect().top - box.top + card.scrollTop) / max)) : 0;
        const rangeOf = quote => {
            const node = all.find(n => n.data.includes(quote));
            if (!node) return null;
            const range = document.createRange(), i = node.data.indexOf(quote);
            range.setStart(node, i); range.setEnd(node, i + quote.length);
            return range;
        };
        if (scrub.even) {
            // The middle of each highlighted phrase passes the middle of the reading
            // panel. On phones the panel is below the model. At the bottom the
            // words stop at the footer. Any remaining cues keep their own time.
            const middle = box.top + box.height / 2, scroll = card.scrollTop;
            const centers = planned.map(({quote}) => {
                const r = rangeOf(quote)?.getBoundingClientRect();
                return r ? r.top + r.height / 2 - middle + scroll : null;
            });
            const visible = centers.filter(c => c !== null);
            if (!visible.length) { placed = null; return stops = []; }
            const travel = Math.max(1, card.scrollHeight - card.clientHeight);
            // The next center ends the current animation. If two phrases share a
            // line, give each its own short movement while that line stays centered.
            let next = travel;
            const starts = centers.map(() => 0);
            for (let i = centers.length - 1; i >= 0; --i) {
                if (centers[i] !== null) next = Math.min(next, Math.max(0, centers[i]));
                starts[i] = next;
            }
            const at = new Map(), end = new Map(), settle = new Map();
            // Nothing plays for the first 48px of a stroke, also on a card whose first phrase is at or
            // above the middle as it opens: that phrase then starts where it lies, as the last ones do
            // at the footer. (The card used to be padded to bring it down: a blank block over the photo.)
            const lead = Math.max(starts[0], 48);
            const points = [[0, 0], [lead, starts[0]]];
            let distance = lead;
            planned.forEach(({quote}, i) => {
                const to = starts[i + 1] ?? travel, gap = to - starts[i];
                at.set(quote, distance);
                if (centers[i] !== null) {
                    // A close interaction finishes before its sentence leaves
                    // the panel. Hold that pose through any intervening text.
                    const action = planned[i].travel;
                    const visibleGap = action ? Math.min(gap, card.clientHeight * .32) : gap;
                    distance += Math.max(visibleGap, action ?? (gap < 12 ? MIN_BEAT * .7 : MIN_BEAT));
                    settle.set(quote, distance);
                    if (visibleGap < gap) {
                        points.push([distance, starts[i]+visibleGap]);
                        distance += gap-visibleGap;
                    }
                }
                end.set(quote, distance);
                points.push([distance, to]);
            });
            for (const map of [at, end, settle]) for (const [key, value] of map) map.set(key, value / distance);
            knots = points.map(([run, text]) => [run / distance, text / travel]);
            scrub.distance = Math.max(1, distance);
            placed = {at, end, settle};
            return stops = [{at: 0, run: 0}];
        }
        const found = rising(planned.map(s => {
            const range = rangeOf(s.quote);
            if (!range) return null;
            // (Words in sight from the start come a little way in, so the run doesn't jump at the first stroke.)
            const where = Math.max(.03, y(range.getBoundingClientRect()));
            return s.from > .01 && where > start ? {at: where, run: s.from} : null;
        }).filter(Boolean).sort((a, b) => a.at - b.at || a.run - b.run));
        placed = null;
        const study = card.querySelector('.sheet-heading + .project-summary');
        if (!found.length && study) found.push({at: y(study.getBoundingClientRect()), run: 0});
        else if (start > 0) found.unshift({at: start, run: 0});
        return stops = found;
    };
    const moveBy = px => {
        // On reversal discard any eased travel still queued in the old direction.
        const here = scrub.shown ?? scrub.want;
        const start = (scrub.want - here) * px < 0 ? here : scrub.want;
        want(start + stroke(px));
    };
    stage.addEventListener('wheel', event => {
        if (!scrub || event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
        // Wheel up on the robot at the top to zoom. At the original
        // distance, scrolling continues the story in either direction.
        const view = event.target.dataset?.robotView;
        if (view === 'near' || (view === 'free' && event.deltaY < 0 && scrub.shown === 0)) return;
        event.preventDefault(); event.stopPropagation();
        const px = event.deltaY * (event.deltaMode === 1 ? 40 : event.deltaMode === 2 ? stage.clientHeight : 1);
        // A light, slow stroke on a trackpad (a few pixels an event) goes further than its pixels, so it doesn't
        // feel stiff; a flick's or a wheel's big steps (tens of pixels) stay nearly as they are.
        moveBy(px * (1 + .65 / (1 + Math.abs(px) / 6)));
    }, {capture: true, passive: false});
    // Page keys and Home/End also work while the pointer is over the model.
    addEventListener('keydown', event => {
        if (!scrub || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey ||
            event.target.closest?.('input, textarea, select, [contenteditable]')) return;
        if (event.key === 'Home' || event.key === 'End') want(event.key === 'Home' ? 0 : 1);
        else if (event.key === 'PageDown' || event.key === 'PageUp')
            moveBy(Math.min(260, card.clientHeight * .65) * (event.key === 'PageDown' ? 1 : -1));
        else return;
        event.preventDefault();
    });
    let touchY = null;
    stage.addEventListener('touchstart', event => { touchY = event.touches[0]?.clientY ?? null; }, {capture: true, passive: true});
    stage.addEventListener('touchmove', event => {
        const y = event.touches[0]?.clientY;
        if (!scrub || stage.hasAttribute('data-control-held') || event.target.dataset?.robotView || event.touches.length !== 1 || touchY === null || y === undefined || event.target.closest?.('.run-bar, .drive-stick, .drive-controls button')) return;
        event.preventDefault();
        moveBy(touchY - y); touchY = y;
    }, {capture: true, passive: false});
    // The bar's thumb dragged, or the bar pressed anywhere: the run goes there.
    let barHeld = false;
    const toBar = event => {
        const r = bar.getBoundingClientRect(), t = thumb.offsetHeight, p = (event.clientY - r.top - t / 2) / Math.max(1, r.height - t);
        // Keep every beat reachable, even when several have the same text position.
        want(p);
    };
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
    const remeasure = () => { layout(); if (scrub) want(scrub.want); };
    new ResizeObserver(remeasure).observe(stage);
    // A photo takes its height as it loads, moving every word under it (load doesn't bubble: capture).
    card.addEventListener('load', remeasure, true);
    const find = (model, phase) => (words.debriefs || []).find(d => d.model === model && d.phase === phase);
    // (`only`: every card here is that project's, a model opened from its sheet that the room files under another.)
    const projectOf = model => only || words.models.find(m => m.id === model)?.project || model;
    // Two models can share a project, its photos and links while telling different
    // stories. Keep the field cards and their scroll positions distinct by model.
    const studies = new Map(words.caseStudies?.map(study => [study.model, study]));
    const draw = async id => {
        const study = studies.get(id);
        const key = id?.id ?? study?.model ?? projectOf(id);
        if (cardFor === key) return arriving;
        known = (await site)?.projects || known;
        const p = typeof id === 'object' ? id : known.find(p => p.id === (study?.project || key));
        if (!p) return false;
        cardFor = key; marked = null;
        // The printer keeps its short card while sharing the main site's build photo.
        if (typeof id === 'object') {
            const info = make('div', 'project-info'), heading = make('div', 'project-heading');
            const project = known.find(q => q.id === p.project);
            const photo = project && buildPhoto(project);
            if (photo) info.append(photo);
            heading.append(make('h3', 'project-title', p.title));
            info.append(heading, make('p', 'project-summary', project?.summary || p.cardSummary || ''));
            if (project) info.append(tagsAndLinks(project));
            return place(info);
        }
        return drawSheet(study ? {...p, ...study, tags: study.tags?.length ? study.tags : p.tags, programSummary: ''} : p);
    };
    // Each project it is related to (`related`) that the room can go to (`cadOpenProject`) gets a button by its
    // links, named for that project, that takes the view there.
    let known = [];
    const tagsAndLinks = p => {
        const tags = make('div', 'project-tags'); tags.append(...(p.tags || []).map(t => make('span', 'tag', t)));
        const repo = make('div', 'project-action-links repo-row');
        const links = make('div', 'project-action-links');
        const resources = (p.links || []).filter(l => l.url && l.type !== 'viewer');
        // A301's GitHub link opens a CAD subfolder. Use the full source branch
        // for the icon when available, leaving the separate CAD download below.
        const github = resources.find(l => l.type === 'github' && l.label === 'GitHub');
        const source = resources.find(l => l.label === 'Code & Full Project') || github;
        const link = l => Object.assign(make('a', 'link-btn'), {href: at(l.url), target: '_blank', rel: 'noopener'});
        if (source) {
            const a = link(source);
            a.classList.add('repo-link');
            a.setAttribute('aria-label', p.title + ' on GitHub');
            const icon = make('i', 'fa-brands fa-github');
            icon.setAttribute('aria-hidden', 'true');
            a.append(icon);
            repo.append(a);
        }
        for (const l of resources) {
            if (l === github || l === source) continue;
            const a = link(l);
            a.textContent = l.label;
            links.append(a);
        }
        const related = make('div', 'related-links');
        const coaxial = p.id === 'coaxial-swerve-pod' || p.id === 'coaxial-swerve-drive';
        // The two Kiwis share one portfolio project but have separate field tours.
        const kiwiV2 = p.model === 'kiwi-v2';
        if (coaxial || kiwiV2) {
            const go = Object.assign(make('button', 'link-btn related-link', kiwiV2 ? 'Kiwi V1' : 'View Kiwi V2'), {type: 'button'});
            go.addEventListener('click', () => {
                const room = kiwiV2 ? window : window.parent;
                if (!room.cadOpenProject?.(kiwiV2 ? 'kiwi-v1' : 'kiwi-swerve-drivetrain'))
                    location.assign('./?model=trainui-xl&floor=' + (kiwiV2 ? 'kiwi-v1' : 'kiwi-v2'));
            });
            related.append(go);
        }
        const projects = kiwiV2 ? [] : p.related || [];
        for (const other of projects.filter(id => !coaxial || id !== 'kiwi-swerve-drivetrain').map(id => known.find(q => q.id === id)).filter(Boolean)) {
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
        const foot = make('div', 'project-foot');
        const stack = make('div', 'project-resources');
        stack.append(tags, repo, links);
        foot.append(stack);
        if (related.children.length) foot.append(related), foot.classList.add('has-related');
        return foot;
    };
    // A card shows once its photo's shape is known, so no word under the photo moves as it loads. A slow
    // photo is not waited for past a moment (its `load`, above, measures the card again).
    const place = (...parts) => arriving = (async () => {
        const mine = cardFor, photo = parts[0].querySelector?.('.project-image');
        if (photo && !photo.naturalWidth) await Promise.race([photo.decode().catch(() => {}), new Promise(done => setTimeout(done, 700))]);
        if (cardFor !== mine) return true; // another card, or none, took its place meanwhile
        card.replaceChildren(...parts);
        // A new project starts at its photo, even if the previous one was at the footer.
        stay(); card.hidden = false; card.scrollTop = 0; layout(); stops = null;
        return true;
    })();
    // The project's words as its 2D sheet has them (portfolio.js `openModal`), in the same order and by the same
    // rules. A single photograph above the title takes the place of the full media gallery.
    const drawSheet = p => {
        const info = make('div', 'project-info'), heading = make('div', 'project-heading');
        const source = p.id === 'coaxial-swerve-pod' && !p.image ? known.find(q => q.id === 'coaxial-swerve-drive') : p;
        const photo = source && buildPhoto(source);
        if (photo) info.append(photo);
        heading.append(make('h3', 'project-title', p.title));
        if (p.category) heading.append(make('div', 'project-category', p.category));
        if (p.quickLink?.url && !p.links?.some(l => l.url === p.quickLink.url)) heading.append(Object.assign(make('a', 'link-btn', p.quickLink.label || words.sheetQuickLink), {href: at(p.quickLink.url), target: '_blank', rel: 'noopener'}));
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
            info.append(make('h3', 'sheet-heading details-heading', c.title));
            part('How it works', text(c.summary));
            const version = v => {
                const block = make('div', 'case-version');
                block.dataset.version = v.version;
                // (A project with one version has no name for it.)
                if (v.version) block.append(make('h5', '', v.version));
                for (const [field, label] of [['built', 'caseBuilt'], ['fixed', 'caseFixed'], ['problems', 'caseProblems'], ['risks', 'caseRisks']]) {
                    if (!v[field]) continue;
                    // (A label left empty in the data, as "What it was" is under the version's own name, is left out.)
                    // (A line break in the data starts another paragraph.)
                    const [first, ...more] = v[field].split('\n'), line = make('p', '');
                    if (words[label]) line.append(make('strong', '', words[label]), ' ');
                    line.append(first);
                    block.append(line, ...more.map(t => make('p', '', t)));
                }
                return block;
            };
            part(words.caseConstraints, text(c.constraints));
            // A work project (an internship's) was given its problem, and was a part of a team's work: headed so.
            const work = p.category === 'Internship / Work Projects';
            part(work ? words.caseBrief : words.caseProblem, text(c.problem));
            part(work ? words.caseTeamRole : words.caseRole, text(c.role));
            part(words.caseIterations, ...c.iterations.map(version));
            part(words.caseResults, text(c.results));
            part(words.caseNext, text(c.nextSteps));
            part(words.caseLessons, text(c.lessons));
        } else if (course) {
            // Coursework shows only the sections that have pictures, under no heading, then where to see more.
            for (const s of sections.filter(s => s.figures?.length)) part(s.heading, text(s.body));
            part(words.sheetMoreHeading, text(words.sheetMoreBody));
        } else if (details.length) {
            if (items.length) info.append(make('h3', 'sheet-heading details-heading', p.detailsHeading || words.sheetDetails));
            for (const s of details) part(s.heading, text(s.body));
        }
        info.append(tagsAndLinks(p));
        return place(info);
    };
    // Marks a quote in the card (the first run of text holding it, past any label in its line) and brings it into sight.
    // Section headings can time a camera move (diffDesign) without a text highlight.
    const textWith = quote => quote && [...card.querySelectorAll('.project-title, .project-period, .project-summary, .case-part p, .tag, .link-btn')].flatMap(e => [...e.childNodes]).find(n => n.nodeType === Node.TEXT_NODE && n.data.includes(quote));
    const mark = quote => {
        if (marked === quote) return;
        card.querySelectorAll('mark').forEach(m => { const parent = m.parentNode; m.replaceWith(m.textContent); parent.normalize(); });
        marked = quote;
        const run = textWith(quote);
        if (!run) return;
        const m = make('mark', '', quote), at = run.splitText(run.data.indexOf(quote));
        at.splitText(quote.length); at.replaceWith(m);
        if (scrub) return;
        const r = m.getBoundingClientRect(), c = card.getBoundingClientRect();
        // (While a run is scrubbed the card's words go with the bar instead.)
        card.scrollTo({top: card.scrollTop + r.top - c.top - card.clientHeight / 3, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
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
        async show(model, phase) {
            if (!await draw(model)) return;
            mark(find(model, phase)?.quote || null);
        },
        // The plain project card, before any cue has been reached.
        async project(id) {
            if (!await draw(id)) return hide();
            mark(null);
            if (!scrub) card.scrollTo({top: 0, behavior: 'smooth'});
        },
        // A compact model card with no scroll tour.
        async model(id) {
            const m = words.models.find(m => m.id === id);
            if (!m || !await draw({id: 'model:' + id, project: m.project, title: m.label, cardSummary: m.brief})) return hide();
            mark(null);
        },
        hide,
        highlight: mark,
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
            stops = null;
        },
        // Something of the viewer's own in the card's place (a MotionModule's bench, module-sandbox.js), under `key`.
        panel(key, node) {
            if (cardFor === key) return;
            cardFor = key; marked = null;
            stay(); card.replaceChildren(node); card.hidden = false; card.scrollTop = 0; layout();
        },
        // A run of `seconds` scrubbed by scrolling from `at` (0 to 1): `onWant` hears where it is scrolled to,
        // and the viewer, easing its run after it, says each frame how far it has got (`shown`).
        scrub(seconds, onWant, at = 0, even = false) {
            // (A case study takes at least as many screens as it is long, to be read as it goes by.)
            // On a phone the card is only part of the screen. One finger stroke
            // should still move at most that many pixels of text.
            const long = !card.hidden ? card.scrollHeight / Math.max(1, stage.clientHeight) : 0;
            stops = knots = placed = null;
            scrub = {screens: Math.max(3, Math.min(8, seconds / 3), long), want: at, onWant, seconds, even};
            bar.hidden = false; card.toggleAttribute('data-scrub', true); stage.toggleAttribute('data-scrub', true);
            this.shown(at);
        },
        // The room's short demonstrations have one target pose per quote. Approach it
        // during that quote, then hold it until the next one, in either scroll direction.
        guide(model, targets, pose, travel = {}) {
            const cues = (words.debriefs || []).filter(d => d.model === model && d.phase in targets);
            this.stops(cues.map(c => ({...c, travel: travel[c.phase]})));
            this.scrub(12, (p, q) => {
                this.shown(p, q);
                const points = this.places();
                let value = 0, active = null;
                if (points) for (const cue of cues) {
                    const start = points.at.get(cue.quote), end = points.end.get(cue.quote);
                    if (q < start) break;
                    if (q < end) {
                        active = cue;
                        const timed = travel[cue.phase];
                        const t = Math.min(1, (q - start) / ((points.settle.get(cue.quote) - start) * (timed ? .95 : .75)));
                        // A timed sequence has its own easing between substeps.
                        value += (targets[cue.phase] - value) * (timed ? t : t * t * (3 - 2 * t));
                        break;
                    }
                    value = targets[cue.phase];
                }
                mark(active?.quote || null);
                pose(value, active?.phase);
            }, 0, true);
        },
        // The key iteration across the card's middle as it is scrolled (its `version`), or null between them.
        reading() {
            const box = card.getBoundingClientRect(), middle = box.top + box.height / 2;
            const block = [...card.querySelectorAll('.case-version')].find(b => { const r = b.getBoundingClientRect(); return r.top <= middle && r.bottom >= middle; });
            return block ? block.dataset.version : null;
        },
        // The words each phase of a run marks and where in the run (0 to 1) that phase starts ({quote, from}).
        stops(list) { planned = list; stops = null; },
        // Convert progress to text position without advancing the simulation.
        wordsAt(q) {
            if (!stops) measure();
            return scrub?.even && knots ? along(q, 0, 1) : q;
        },
        places() { if (!stops) measure(); return placed; },
        unscrub() { planned = stops = placed = knots = null; scrub = null; bar.hidden = true; card.removeAttribute('data-scrub'); stage.removeAttribute('data-scrub'); },
        scrubbing: () => !!scrub,
        progress: () => scrub?.shown ?? 0,
        seek: want,
        // Moved by hand or by the viewer (a run resumed where it was left): the bar and card go there too.
        scrollTo(p) { if (scrub) { scrub.want = p; this.shown(p); } },
        shown(p, progress = p) {
            if (!scrub) return;
            scrub.shown = progress;
            p = Math.min(1, Math.max(0, p));
            thumb.style.transform = `translateY(${progress * Math.max(0, bar.clientHeight - thumb.offsetHeight)}px)`;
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
