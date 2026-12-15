// Run against a local HTTP server with Playwright installed.
// node tools/check-cad-cards.cjs http://localhost:8862
const assert = require('node:assert/strict');
const {chromium} = require('playwright');

async function check() {
    const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH});
    try {
        const page = await browser.newPage({reducedMotion: 'reduce'});
        // Load the real fonts and styles. No WebGL is needed for the card itself.
        await page.route('**/viewer.js*', route => route.fulfill({body: '', contentType: 'application/javascript'}));
        for (const [width, height] of [[320, 700], [390, 844], [1200, 800], [1470, 727], [1920, 1080]]) {
            await page.setViewportSize({width, height});
            await page.goto(new URL('/cad/', process.argv[2]).href);
            const result = await page.evaluate(async () => {
                const {debriefs} = await import('./debrief.js');
                const {cadViewer: words, projects} = await (await fetch('../portfolio-data.json')).json();
                const stage = document.getElementById('stage');
                const cards = debriefs(stage, words), card = stage.querySelector('.debrief');
                const issues = [];
                const checkFooter = id => {
                    const study = words.caseStudies.find(s => s.model === id);
                    const key = study?.project || words.models.find(m => m.id === id)?.project || id;
                    const project = projects.find(p => p.id === key);
                    const foot = card.querySelector('.project-foot');
                    if (id === 'kiwi-v2') {
                        const related = foot.querySelectorAll('.related-link');
                        if (related.length !== 1 || related[0].textContent !== 'Kiwi V1')
                            issues.push('Kiwi V2 should link only to Kiwi V1');
                    }
                    if (card.scrollWidth > card.clientWidth + 1) issues.push(id + ' card scrolls sideways');
                    const last = foot?.previousElementSibling;
                    if (last?.matches('.case-part') && (getComputedStyle(foot).borderTop !== getComputedStyle(last).borderTop ||
                        getComputedStyle(foot).paddingTop !== getComputedStyle(last).paddingTop || foot.offsetWidth !== last.offsetWidth))
                        issues.push(id + ' missing section divider before the tags');
                    if (id !== 'scrappy' && /[-\u2010-\u2015]/.test(card.textContent))
                        issues.push(id + ' contains a hyphen or dash');
                    if (study) {
                        const tags = [...foot.querySelectorAll('.tag')].map(t => t.textContent);
                        const expectedTags = study.tags?.length ? study.tags : project.tags;
                        if (tags.join('|') !== expectedTags.join('|')) issues.push(id + ' incorrect model tags');
                        const sections = [...card.querySelectorAll('.case-part h4')].map(h => h.textContent);
                        const order = [...words.sheetOverviewHeadings, words.caseConstraints, words.caseIterations,
                            words.caseResults, words.caseNext, words.caseLessons];
                        if (card.querySelector('.project-title').textContent !== study.title ||
                            !order.every((label,i) => sections.includes(label) && (!i || sections.indexOf(label) > sections.indexOf(order[i-1]))))
                            issues.push(id + ' missing model title or out of order sections');
                    }
                    const repo = foot?.querySelector('.repo-link');
                    if (!repo || foot.querySelectorAll('.repo-link').length !== 1)
                        return issues.push(id + ' needs one repository icon');
                    const full = project.links.find(l => l.label === 'Code & Full Project');
                    const github = project.links.find(l => l.label === 'GitHub');
                    if (repo.href !== (full || github).url || !repo.querySelector('.fa-github') || !repo.getAttribute('aria-label'))
                        issues.push(id + ' wrong GitHub destination or missing label');
                    const tags = foot.querySelector('.project-tags').getBoundingClientRect();
                    const icon = repo.getBoundingClientRect();
                    if (tags.bottom > icon.top || Math.abs(tags.left + tags.width / 2 - icon.left - icon.width / 2) > 1)
                        issues.push(id + ' GitHub icon should be centered under the tags');
                    const other = [...foot.querySelectorAll('a:not(.repo-link)')];
                    const expected = project.links.filter(l => l.url && l.type !== 'viewer' && l !== full && l !== github);
                    if (other.length !== expected.length || other.some((a,i) => a.href !== expected[i].url || a.getBoundingClientRect().top < icon.bottom))
                        issues.push(id + ' missing or misplaced project resource');
                    if (id === 'swerve' && other[0].offsetTop !== other[1].offsetTop)
                        issues.push('A301 CAD and Video should share one row');
                    if ([...foot.querySelectorAll('.link-btn')].some(a => a.scrollWidth > a.clientWidth + 1))
                        issues.push(id + ' clipped link text');
                };
                const checkPhoto = async id => {
                    const image = card.querySelector('.project-image');
                    if (!image?.alt) return issues.push(id + ' missing project photograph or alt text');
                    const top = () => card.querySelector('.project-heading').getBoundingClientRect().top;
                    const initial = top();
                    await image.decode();
                    const kiwi = {'kiwi-v1': 'kiwi-swerve-prototype', 'kiwi-v2': 'kiwi-swerve-v2'}[id];
                    if (kiwi && ![image.src, image.currentSrc].every(src => src.includes('/assets/' + kiwi)))
                        issues.push(id + ' has the wrong generation in the header or full photo');
                    const r = image.getBoundingClientRect();
                    if (!image.naturalWidth || !r.width || !r.height || r.bottom >= top() || Math.abs(top()-initial) > 1)
                        issues.push(id + ' photograph moved the text or obscured the heading');
                    // The whole photograph, in its own proportions, at the card's width where the card is beside the view.
                    if (Math.abs(r.width / r.height - image.naturalWidth / image.naturalHeight) > .02) issues.push(id + ' photograph is cropped or stretched');
                    if (stage.dataset.card === 'right' && Math.abs(r.width - image.parentElement.parentElement.clientWidth + 2 * r.left - 2 * image.parentElement.parentElement.getBoundingClientRect().left) > 1.5) issues.push(id + ' photograph does not fill the width');
                    const before = card.scrollTop;
                    image.click();
                    const dialog = document.querySelector('dialog.project-original[open]');
                    if (!dialog) return issues.push(id + ' missing full photograph');
                    const full = dialog.querySelector('img');
                    await full.decode();
                    if (full.src !== image.src || full.clientWidth > innerWidth || full.clientHeight > innerHeight)
                        issues.push(id + ' full photograph does not fit');
                    dialog.querySelector('button').click();
                    if (dialog.open || Math.abs(card.scrollTop - before) > 1)
                        issues.push(id + ' lost reading position after closing photograph');
                };
                for (const id of new Set(words.debriefs.map(d => d.model))) {
                    cards.unscrub();
                    await cards.project(id);
                    await document.fonts.ready;
                    await checkPhoto(id);
                    checkFooter(id);
                    const cues = words.debriefs.filter(d => d.model === id);
                    cards.stops(cues);
                    cards.scrub(12, () => {}, 0, true);
                    const {at, end} = cards.places();
                    if (parseFloat(getComputedStyle(card).paddingTop)) issues.push(id + ' has blank space above its photograph');
                    let previous = null;
                    for (const {quote, phase} of cues) {
                        const start = at.get(quote), stop = end.get(quote);
                        if (!(stop > start && (previous === null || start === previous))) issues.push(id + ' missing interval for ' + phase);
                        previous = stop;
                        cards.shown(cards.wordsAt(start));
                        cards.highlight(quote);
                        const heading = phase === 'diffDesign';
                        if (heading && card.querySelector('mark')) issues.push('Designing the pod should be unmarked');
                        // Measure the heading text, excluding its divider and top padding.
                        const range = document.createRange();
                        if (heading) range.selectNodeContents(card.querySelector('.details-heading'));
                        const mark = (heading ? range : card.querySelector('mark'))?.getBoundingClientRect(), box = card.getBoundingClientRect();
                        if (!mark || mark.top >= box.bottom || mark.bottom <= box.top)
                            issues.push(id + ' offscreen highlight for ' + phase);
                        else {
                            // At the footer a phrase can sit below center, and at the top above it,
                            // only by the distance that would have required empty padding.
                            const remaining = card.scrollHeight - card.clientHeight - card.scrollTop;
                            const offset = mark.top + mark.height / 2 - box.top - box.height / 2;
                            const error = offset > 0 ? Math.min(remaining, offset) : Math.min(card.scrollTop, -offset);
                            if (error > 1.5) issues.push(id + ' ' + phase + ' is off center by ' + error.toFixed(1));
                        }
                    }
                    cards.shown(1);
                    const bottom = card.getBoundingClientRect().bottom - card.querySelector('.project-info').getBoundingClientRect().bottom;
                    if (bottom > 2) issues.push(id + ' excess space after footer ' + bottom);
                    if (card.scrollWidth > card.clientWidth + 1) issues.push(id + ' overflows horizontally');
                }
                cards.unscrub();
                await cards.project('coaxial-swerve-drive');
                await checkPhoto('coaxial-swerve-drive');
                checkFooter('coaxial-swerve-drive');
                await cards.model('scrappy');
                await checkPhoto('scrappy');
                checkFooter('scrappy');
                return {count: words.debriefs.length, issues};
            });
            assert.deepEqual(result.issues, []);
            console.log(width, 'px, project photos, footers and', result.count, 'scroll cues passed');
        }
    } finally {
        await browser.close();
    }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
