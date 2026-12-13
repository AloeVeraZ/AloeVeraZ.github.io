// With python3 tools/serve.py 8862 running and Playwright installed:
// node tools/check-project-swipes.cjs http://localhost:8862
const assert = require('node:assert/strict');
const { setTimeout: wait } = require('node:timers/promises');
const { chromium, devices } = require('playwright');

async function checkTrackpad(browser) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    await page.goto(new URL('/#personal-projects', process.argv[2]).href);
    const track = page.locator('#personal-projects .circular-project-carousel');
    await track.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.mouse.move(720, 480);
    await wait(350);
    const card = track.locator('.is-carousel-active:not(.carousel-clone)');
    const count = await track.locator('.project-card:not(.carousel-clone)').count();
    let index = 0;
    async function expectSteps(steps) {
        index = (index + steps + count) % count;
        await page.waitForFunction(expected => {
            const row = document.querySelector('#personal-projects .circular-project-carousel');
            const active = row.querySelector('.is-carousel-active:not(.carousel-clone)');
            return active && Number(active.dataset.carouselIndex) === expected
                && Math.abs(active.offsetLeft + (active.offsetWidth - row.clientWidth) / 2 - row.scrollLeft) < 1;
        }, index, { timeout: 2000 });
        console.log('Trackpad', steps, 'steps landed on', index);
    }
    const bounds = await card.boundingBox();
    for (const edge of [-1, 1]) {
        await page.mouse.move(720 + edge * (bounds.width / 2 - 4), 480 + edge * (bounds.height / 2 - 4), { steps: 16 });
        await wait(260);
        const tilt = await card.evaluate(el => {
            const style = getComputedStyle(el);
            const rect = el.getBoundingClientRect();
            const box = el.parentElement.getBoundingClientRect();
            return { x: parseFloat(style.getPropertyValue('--card-tilt-x')),
                y: parseFloat(style.getPropertyValue('--card-tilt-y')),
                fits: rect.top >= box.top && rect.bottom <= box.bottom };
        });
        assert.ok(tilt.x * edge > 3 && tilt.y * edge < -4 && tilt.fits, JSON.stringify(tilt));
    }
    const pitch = await track.evaluate(el => el.children[1].offsetLeft - el.children[0].offsetLeft);
    // A nudge only pulls partway. It cannot trigger an entire card.
    const start = await track.evaluate(el => el.scrollLeft);
    await page.mouse.wheel(65, 0);
    await wait(115);
    const travel = await track.evaluate(el => el.scrollLeft) - start;
    assert.ok(travel > 0 && travel < 66, 'Nudge moved ' + travel + 'px');
    await expectSteps(0);

    // Equal and opposite input during a glide should cancel the displacement.
    for (const delta of [pitch, -pitch, pitch, -pitch, pitch]) {
        await page.mouse.wheel(delta, 0);
        await wait(30);
    }
    await expectSteps(1);
    // Cross the seam without a pause, using many small deltas.
    for (let n = 0; n < 12; n++) {
        await page.mouse.wheel(-pitch / 4, 0);
        await wait(15);
    }
    await expectSteps(-3);
    // The same distance as one event must reach the same card. A burst
    // longer than a complete ring must also settle on an original.
    await page.mouse.wheel(3 * pitch, 0);
    await expectSteps(3);
    await track.evaluate((el, dx) => {
        for (let i = 0; i < 12; i++) {
            el.dispatchEvent(new WheelEvent('wheel', { deltaX: dx, cancelable: true }));
        }
    }, pitch);
    await expectSteps(12);

    // Decaying trackpad momentum should finish on one exact stop. Later
    // packets from the same tail must not pull the card away again.
    await track.evaluate(async (row, pitch) => {
        for (const deltaX of [pitch * .7, 48, 24, 12, 9, 7, 5, 4, 3, 2, 1]) {
            row.dispatchEvent(new WheelEvent('wheel', { deltaX, cancelable: true }));
            await new Promise(resolve => setTimeout(resolve, 32));
        }
    }, pitch);
    await wait(240);
    const offset = await card.evaluate(el => el.offsetLeft +
        (el.offsetWidth - el.parentElement.clientWidth) / 2 - el.parentElement.scrollLeft);
    assert.ok(Math.abs(offset) < 1, 'Card was still drifting after release');
    await expectSteps(1);
    await page.setViewportSize({ width: 940, height: 850 });
    for (const selector of ['.about-highlights', '.skills-categories', '.featured-grid']) {
        const row = page.locator(selector);
        await row.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await wait(250);
        await page.mouse.move(470, 425);
        await page.keyboard.down('Shift');
        await page.mouse.wheel(0, 100);
        await page.keyboard.up('Shift');
        await wait(450);
        assert.ok(await row.evaluate(el => Math.abs(el.scrollLeft + el.clientWidth - el.scrollWidth) < 1));
        await row.evaluate(el => el.previousElementSibling.querySelector('.carousel-prev').focus({ preventScroll: true }));
        await page.keyboard.press('ArrowLeft');
        await wait(450);
        assert.ok(await row.evaluate(el => Math.abs(el.scrollLeft - (el.scrollWidth - el.clientWidth) / 2) < 1));
        console.log(selector, 'wheel and keyboard stops passed');
    }
    await page.close();
}

async function check() {
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
    try {
        await checkTrackpad(browser);
        const page = await browser.newPage({ ...devices['iPhone 13'] });
        const cdp = await page.context().newCDPSession(page);
        await page.goto(process.argv[2], { waitUntil: 'domcontentloaded' });
        const toggle = page.locator('#personal-projects .collection-toggle');
        const track = page.locator('#personal-projects .circular-project-carousel');
        const center = locator => locator.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await center(toggle);
        await page.evaluate(() => document.fonts.ready);
        await toggle.tap();
        await track.waitFor();
        await center(track);
        const count = await track.locator('.project-card:not(.carousel-clone)').count();
        const { y, height } = await track.boundingBox();
        const touch = (type, x) => cdp.send('Input.dispatchTouchEvent', {
            type, touchPoints: x == null ? [] : [{ x, y: y + height / 2 }]
        });
        let index = 0;
        async function expectCard(steps, label) {
            index = (index + steps + count) % count;
            await page.waitForFunction(expected => {
                const track = document.querySelector('#personal-projects .circular-project-carousel');
                const card = track.querySelector('.is-carousel-active:not(.carousel-clone)');
                return card && Number(card.dataset.carouselIndex) === expected
                    && Math.abs(card.offsetLeft + (card.offsetWidth - track.clientWidth) / 2 - track.scrollLeft) < 2;
            }, index, { timeout: 2000 });
            assert.equal(await page.locator('#project-modal.active').count(), 0, label);
            console.log(label, 'landed on', index);
        }
        async function flicks(directions, distance) {
            let steps = 0;
            for (const direction of directions) {
                const sign = direction === 'L' ? 1 : -1;
                steps += sign;
                const start = page.viewportSize().width / 2 + sign * distance / 2;
                await touch('touchStart', start);
                for (let n = 1; n <= 5; n++) {
                    await wait(10);
                    await touch('touchMove', start - sign * distance * n / 5);
                }
                await touch('touchEnd');
                await wait(45);
            }
            await expectCard(steps, directions + ' at ' + distance + 'px');
        }
        for (const rate of [1, 4]) {
            await cdp.send('Emulation.setCPUThrottlingRate', { rate });
            console.log('CPU slowdown', rate);
            await flicks('LLLL', 100);
            await flicks('RRRR', 100);
            await flicks('RRR', 248);
            await flicks('LLL', 248);
            await flicks('LRLR', 100);
        }
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await flicks('LR', 100);
        const card = track.locator('.is-carousel-active:not(.carousel-clone)');
        const title = await card.locator('h3').textContent();
        await card.tap();
        await page.waitForSelector('#project-modal.active');
        assert.equal(await page.locator('#modal-title').textContent(), title);
        await page.locator('#modal-close').tap();
        await page.waitForSelector('#project-modal.active', { state: 'detached' });
        await center(track);
        const before = await page.evaluate(() => scrollY);
        for (let n = 0; n <= 6; n++) {
            await cdp.send('Input.dispatchTouchEvent', {
                type: n ? 'touchMove' : 'touchStart',
                touchPoints: [{ x: 190, y: 400 - n * 25 }]
            });
            await wait(20);
        }
        await touch('touchEnd');
        await page.waitForFunction(y => scrollY > y + 30, before, { timeout: 2000 });
        await expectCard(0, 'Vertical scroll');
    } finally {
        await browser.close();
    }
}

check().catch(error => { console.error(error); process.exitCode = 1; });
