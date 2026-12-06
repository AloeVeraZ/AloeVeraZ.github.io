// With the checkout served over HTTP and Playwright available, run:
// node tools/check-cad-orbit.cjs http://localhost:8000
const assert = require('node:assert/strict');
const {chromium} = require('playwright');

async function check() {
    const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    try {
        const page = await browser.newPage({reducedMotion:'reduce'});
        // Observe the actual orbit without adding a test API to the viewer.
        await page.route('**/OrbitControls.js',async route => {
            const response = await route.fetch();
            const body = await response.text() + '\nconst connect = OrbitControls.prototype.connect;\n' +
                'OrbitControls.prototype.connect = function(element) { window.orbit = this; connect.call(this,element); };';
            await route.fulfill({response,body});
        });
        await page.goto(new URL('/cad/?model=kiwi-v2',process.argv[2]).href);
        await page.waitForFunction(()=>!document.querySelector('#tools').disabled);
        const angle = () => page.evaluate(()=>{
            const v=window.orbit.object.position.clone().sub(window.orbit.target);
            return Math.atan2(v.x,v.z);
        });
        const phase = () => page.locator('#phase').textContent();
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
        await page.clock.runFor(1400);
        assert.notEqual(await phase(),first,'the next motion plays while dragging');
        assert.ok(Math.abs(await angle()-held)<.001,'cue cannot steal an active drag');
        await page.mouse.up();
        await page.clock.runFor(600);
        assert.ok(Math.abs(await angle()-held)<.001,'release holds until the next cue');
        await page.clock.runFor(1880);
        const mid = await angle();
        assert.ok(Math.abs(mid-guided)>.02 && Math.abs(mid-held)>.002,'camera eases between views');
        await page.clock.runFor(750);
        assert.ok(Math.abs(await angle()-home)<.01,'camera returns to the overview after the opening swing');
    } finally {
        await browser.close();
    }
}
check().catch(error=>{ console.error(error); process.exitCode=1; });
