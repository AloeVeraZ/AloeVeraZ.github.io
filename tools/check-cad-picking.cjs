// Run against a local checkout served over HTTP, with Playwright installed.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');

async function check() {
    const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    try {
        const page = await browser.newPage({reducedMotion:'reduce'});
        // Locate real part and background pixels independently of screen size and model framing.
        await page.route('**/inspection.js*',async route=>{
            const response=await route.fetch();
            const probe=`window.testTour={cards,get phase(){return lastPhase;}};window.orbitCenterError=()=>{
                const bounds=new T.Box3();
                for(const batch of batches.values()) for(const piece of batch.pieces)
                    if(!piece.wiring && !piece.tourOnly) bounds.union(piece.box);
                return orbit.target.distanceTo(bounds.getCenter(new T.Vector3()));
            };window.drivePose=()=>[...simulation.body.elements,...camera.matrixWorld.elements,camera.zoom];window.pickTargets=()=>{
                const r=canvas.getBoundingClientRect();
                let hit,blank;
                for(let y=r.height*.3;y<r.height*.8;y+=9) for(let x=15;x<r.width-15;x+=9) {
                    const pt={clientX:r.left+x,clientY:r.top+y};
                    if(document.elementFromPoint(pt.clientX,pt.clientY)!==canvas) continue;
                    const part=pick(pt)?.piece.part;
                    if(!part) blank??=[pt.clientX,pt.clientY];
                    else if(part===pick({...pt,clientX:pt.clientX+4})?.piece.part) hit??=[pt.clientX,pt.clientY];
                    if(hit && blank) return {hit,blank};
                }
            };`;
            const body=(await response.text()).replace('new ResizeObserver(resize).observe(stage);',match=>match+probe);
            await route.fulfill({response,body});
        });
        // Mount the inspection viewer directly. Normal links now open the room,
        // whose field interaction is covered separately in check-cad-field.
        await page.addInitScript(() => document.addEventListener('readystatechange', () => {
            document.documentElement.dataset.inRoom = '';
        }, {once: true}));
        await page.goto(new URL('/cad/?model=kiwi-pod&inRoom',process.argv[2]).href);
        await page.waitForFunction(()=>window.pickTargets!==undefined);
        assert.ok(await page.evaluate(()=>window.orbitCenterError()<1e-8),'home orbit must center on the assembled CAD');
        const {hit,blank}=await page.evaluate(()=>window.pickTargets());
        const selected=()=>page.locator('#component').inputValue();
        await page.mouse.click(...hit);
        assert.equal(await selected(),'');
        await page.mouse.dblclick(...hit);
        const part=await selected();
        assert.notEqual(part,'');
        await page.mouse.move(...blank);
        await page.mouse.down();
        await page.mouse.move(blank[0]+25,blank[1]+12,{steps:4});
        await page.mouse.up();
        assert.equal(await selected(),part);
        await page.mouse.wheel(0,90);
        assert.equal(await selected(),part);
        const targets=await page.evaluate(()=>window.pickTargets());
        await page.mouse.click(...targets.blank);
        // A single click waits out the double click interval before clearing.
        await page.waitForFunction(() => document.querySelector('#component').value === '', null, {timeout: 2000});
        await page.locator('#reset').click();
        const home=await page.evaluate(()=>window.drivePose());
        await page.locator('#run-drive').click();
        await page.evaluate(()=>window.testTour.cards.seek(.34));
        await page.waitForFunction(()=>window.testTour.phase && window.testTour.cards.progress() > .3);
        const stopped=await page.evaluate(()=>{
            document.querySelector('#run-drive').click();
            return {phase:document.querySelector('#phase').textContent,pose:window.drivePose()};
        });
        assert.equal(stopped.phase,'');
        assert.deepEqual(stopped.pose,home,'Stop restores the home pose immediately');
    } finally {
        await browser.close();
    }
}
check().catch(error=>{ console.error(error); process.exitCode=1; });
