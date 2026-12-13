// With the checkout served over HTTP and Playwright available, run:
// node tools/check-cad-orbit.cjs http://localhost:8000
const assert = require('node:assert/strict');
const {chromium} = require('playwright');

async function check() {
    const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    try {
        const page = await browser.newPage({reducedMotion:'reduce'});
        // Observe the actual orbit without adding a test API to the viewer.
        await page.route('**/inspection.js*', async route => {
            const response = await route.fetch();
            const probe = `window.testTour = {orbit, get phase() {return lastPhase;}, seek(q) { scrolled(q, q); }};`;
            const body = (await response.text()).replace('new ResizeObserver(resize).observe(stage);', match=>match+probe);
            await route.fulfill({response, body});
        });
        // Mount the inspection viewer directly. Normal links now open the room,
        // whose field interaction is covered separately in check-cad-field.
        await page.addInitScript(() => document.addEventListener('readystatechange', () => {
            document.documentElement.dataset.inRoom = '';
        }, {once: true}));
        await page.goto(new URL('/cad/?model=kiwi-v2&inRoom',process.argv[2]).href);
        await page.waitForFunction(()=>!document.querySelector('#tools').disabled);
        const angle = () => page.evaluate(()=>{
            const {orbit} = window.testTour;
            const v=orbit.object.position.clone().sub(orbit.target);
            return Math.atan2(v.x,v.z);
        });
        const phase = () => page.evaluate(()=>testTour.phase);
        // Rotate and zoom an idle CAD assembly, then turn the screen. The
        // viewer must preserve the pose and project a square as a square.
        const initial = await page.evaluate(() => {
            const {orbit} = testTour, camera = orbit.object;
            const initial = {position: camera.position.toArray(), zoom: camera.zoom, top: camera.top};
            camera.position.sub(orbit.target).applyAxisAngle(camera.up,.35).add(orbit.target);
            camera.zoom = 1.4;
            camera.updateProjectionMatrix();
            orbit.update();
            return initial;
        });
        const rotated = await angle(), originalSize = page.viewportSize();
        for (const size of [{width:360, height:880}, {width:1760, height:520}, originalSize]) {
            await page.setViewportSize(size);
            await page.waitForFunction(() => {
                const {object:camera, domElement:canvas} = testTour.orbit;
                const p = camera.projectionMatrix.elements;
                const ratio = p[0] * canvas.clientWidth / (p[5] * canvas.clientHeight);
                return Math.abs(ratio - 1) < .0001;
            });
            assert.ok(Math.abs(await angle()-rotated)<.001,'resizing preserves the inspection angle');
            assert.equal(await page.evaluate(()=>testTour.orbit.object.zoom),1.4);
        }
        assert.ok(await page.evaluate(({position,zoom,top}) => {
            const {orbit} = testTour, camera = orbit.object;
            camera.position.fromArray(position);
            camera.zoom = zoom;
            camera.updateProjectionMatrix();
            orbit.update();
            return Math.abs(camera.top/top-1)<.001;
        }, initial), 'the original framing is recovered');
        const epoch = Date.now();
        await page.clock.install({time:new Date(epoch)});
        await page.clock.pauseAt(new Date(epoch+1000));
        await page.emulateMedia({reducedMotion:'no-preference'});
        const home=await angle();
        await page.locator('#run-drive').click();
        await page.clock.runFor(200);
        const guided = await angle(), first = await phase();
        const {x,y,width,height} = await page.locator('canvas').boundingBox();
        await page.mouse.move(x+width*.4,y+height*.5);
        await page.mouse.down();
        await page.mouse.move(x+width*.55,y+height*.5);
        const held = await angle();
        assert.ok(Math.abs(held-guided)>.1,'drag rotates during playback');
        // Playback is driven by the scroll position. Move through the steering
        // closeup while holding the view, then advance to the wide chassis shot.
        await page.evaluate(()=>testTour.seek(.18));
        await page.clock.runFor(1000);
        assert.notEqual(await phase(),first,'the next motion plays while dragging');
        assert.ok(Math.abs(await angle()-held)<.001,'cue cannot steal an active drag');
        await page.mouse.up();
        await page.clock.runFor(600);
        assert.ok(Math.abs(await angle()-held)<.001,'release holds until the next cue');
        await page.evaluate(()=>testTour.seek(.35));
        await page.clock.runFor(400);
        const mid = await angle();
        assert.ok(Math.abs(mid-guided)>.02 && Math.abs(mid-held)>.002,'camera eases between views');
        await page.clock.runFor(750);
        assert.ok(Math.abs(await angle()-home)<.01,'camera returns to the overview after the opening swing');
    } finally {
        await browser.close();
    }
}
check().catch(error=>{ console.error(error); process.exitCode=1; });
