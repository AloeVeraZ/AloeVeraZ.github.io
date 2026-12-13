// With Playwright installed and the checkout served over HTTP:
// node tools/check-cad-resize.cjs http://localhost:8862
const assert = require('node:assert/strict');
const {chromium} = require('playwright');

// Inject this probe only into the test browser. Sample the visible CAD
// vertices, as empty corners of a box around a triangular robot can be offscreen.
function probe() {
    window.viewportTest = {
        get busy() { return turning || passing || fading || !!sink || roomDirty || eye.distanceTo(goal) > .005; },
        get robot() { return field?.orbit && field.item.id; },
        get garage() { return inGarage; },
        get heading() { return field?.orbit?.getAzimuthalAngle(); },
        toGarage,
        print: () => showPrinting(theGarage.items.find(item => item.print)),
        measure(name) {
            const {width, height} = canvas.getBoundingClientRect(), free = cards.free(width, height);
            const p = camera.projectionMatrix.elements;
            const vp = new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
            const model = node => {
                const box = new T.Box3(), map = new T.Matrix4(), local = new T.Matrix4(), v = new T.Vector3();
                node.traverseVisible(mesh => {
                    if (!mesh.isMesh || mesh.userData.extra) return;
                    const {index, attributes: {position}} = mesh.geometry;
                    const count = index?.count ?? position.count, step = Math.max(1, Math.floor(count / 1200));
                    for (let i = 0; i < (mesh.isInstancedMesh ? mesh.count : 1); i++) {
                        map.multiplyMatrices(vp, mesh.matrixWorld);
                        if (mesh.isInstancedMesh) {
                            mesh.getMatrixAt(i, local);
                            map.multiply(local);
                        }
                        for (let j = 0; j < count; j += step)
                            box.expandByPoint(v.fromBufferAttribute(position, index ? index.getX(j) : j).applyMatrix4(map));
                    }
                });
                return box;
            };
            const boxes = {};
            if (field) boxes[name] = model(field.item.floor.state.hand.rig);
            else if (name === 'trainui-xl') boxes[name] = desk.caseBox.clone().applyMatrix4(vp);
            else if (name === 'zerog-hydra' || name === 'printer') {
                boxes['zerog-hydra'] = model(theGarage.items.find(item => item.print).object);
                boxes.duck = model(theGarage.duck.object);
            } else {
                for (const item of inGarage ? theGarage.items : floor) boxes[item.id] = model(item.object);
                if (inGarage) {
                    boxes.door = theGarage.door.box.clone().applyMatrix4(vp);
                    boxes.duck = model(theGarage.duck.object);
                }
            }
            // A card leaves only part of the full canvas available. Its offset
            // projection must still give equal pixels per metre on both axes.
            const ranges = Object.entries(boxes).map(([id, {min, max}]) => [id,
                (1 + min.x) * width / 2 / free.width, (1 - max.y) * height / 2 / free.height,
                (1 + max.x) * width / 2 / free.width, (1 - min.y) * height / 2 / free.height]);
            return {ranges, ratio: p[0] * width / (p[5] * height), finite: vp.elements.every(Number.isFinite)};
        }
    };
}

async function check() {
    const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH, args: ['--enable-unsafe-swiftshader']});
    try {
        const page = await browser.newPage({reducedMotion: 'reduce'});
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.route('**/trainui-room.js*', async route => {
            const response = await route.fetch();
            // Keep all geometry, controls and layout. Avoid software rasterization.
            const body = (await response.text())
                .replace('gl.localClippingEnabled = true;', `
                    gl.compileAsync = async () => {};
                    gl.initTexture = gl.copyFramebufferToTexture = () => {};
                    gl.render = (scene, eye) => { scene.updateMatrixWorld(); eye.updateMatrixWorld(); };
                `)
                .replace('const requestedRobot =', '(' + probe.toString() + ')(); const requestedRobot =');
            await route.fulfill({response, body});
        });
        await page.goto(new URL('/cad/?model=trainui-xl&at=desk', process.argv[2]).href);
        await page.waitForFunction(() => window.viewportTest && !viewportTest.busy, null, {timeout: 90000});
        const sizes = [[2180, 580], [320, 1120], [720, 720], [805, 710]];
        const resize = async (width, height) => {
            await page.setViewportSize({width, height});
            // Let ResizeObserver reposition the card and the renderer update the camera.
            await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
            await page.waitForFunction(() => !viewportTest.busy);
        };
        const exercise = async name => {
            for (const [width, height] of sizes) {
                await resize(width, height);
                const {ranges, ratio, finite} = await page.evaluate(name => viewportTest.measure(name), name);
                const label = name + ' at ' + width + 'x' + height;
                assert.ok(finite && Math.abs(ratio - 1) < .001, label + ' projection');
                assert.ok(ranges.length, label + ' missing model');
                for (const [id, x, y, right, bottom] of ranges) {
                    if (id === 'zerog-hydra' && height > width && Math.abs((bottom + y) / 2 - .5) > .2)
                        errors.push(label + ' printer off center');
                    if (!(x >= 0 && y >= 0 && right > x && bottom > y && right <= 1 && bottom <= 1))
                        errors.push(label + ' clips ' + id + ' at ' + [x, y, right, bottom].map(v => v.toFixed(3)).join(', '));
                }
            }
            console.log(name + ' resized');
        };
        const back = async () => {
            await page.evaluate(() => window.cadBack());
            await page.waitForFunction(() => !viewportTest.busy && !document.querySelector('.stage[data-card]'));
        };
        await exercise('desk');
        await page.evaluate(() => window.cadVisit('trainui-xl'));
        await page.waitForFunction(() => !viewportTest.busy && document.querySelector('.stage[data-card]'));
        await exercise('trainui-xl');
        await back();
        for (const id of ['kiwi-v2', 'swechanum', 'omnibot', 'diffy-swerve', 'kiwi-v1', 'mecanum']) {
            if (id === 'diffy-swerve') {
                await page.evaluate(() => viewportTest.toGarage());
                await page.waitForFunction(() => viewportTest.garage && !viewportTest.busy);
                await exercise('garage');
                await page.evaluate(() => window.cadVisit('zerog-hydra'));
                await exercise('printer');
                await page.evaluate(() => viewportTest.print());
                await exercise('zerog-hydra');
                await back();
            }
            await page.evaluate(id => window.cadVisit(id), id);
            await page.waitForFunction(id => viewportTest.robot === id, id);
            await exercise(id);
            if (id === 'diffy-swerve') {
                const before = await page.evaluate(() => viewportTest.heading);
                await page.mouse.move(80, 122);
                await page.mouse.down();
                await page.mouse.move(158, 126, {steps: 4});
                await page.mouse.up();
                const turned = await page.evaluate(() => viewportTest.heading);
                assert.ok(Math.abs(turned - before) > .1, 'Manual orbit');
                await resize(390, 844);
                await page.waitForFunction(() => viewportTest.robot === 'diffy-swerve');
                assert.ok(Math.abs(turned - await page.evaluate(() => viewportTest.heading)) < .001, 'Orbit survived resize');
            }
            await back();
        }
        assert.deepEqual(errors, []);
        console.log('Desk, TrainUI XL, garage and six field robots fit through live aspect changes.');
    } finally {
        await browser.close();
    }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
