// With Playwright installed and the checkout served over HTTP:
// node tools/check-cad-field.cjs http://localhost:8000
const assert = require('node:assert/strict');
const {chromium} = require('playwright');

async function check() {
    const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH, args: ['--enable-unsafe-swiftshader']});
    try {
        const page = await browser.newPage({viewport: {width: 1050, height: 680}, reducedMotion: process.env.CAD_MOTION ? 'no-preference' : 'reduce'});
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (/GL_INVALID_OPERATION|GL_INVALID_VALUE/.test(message.text())) errors.push(message.text()); });
        // Exercise real geometry, picking, camera and card layout without rasterizing millions
        // of triangles in software. Keep this probe out of the production viewer.
        await page.route('**/trainui-room.js*', async route => {
            const response = await route.fetch();
            const probe = `window.roomTest = {
                get trip() { return trip; }, get atRest() { return eye.distanceTo(goal) < .005 && eyeSpeed.lengthSq() < .001; },
                get run() { return field; }, get busy() { return turning || passing || fading || !!sink; },
                get items() { return inGarage ? theGarage.items : floor; },
                get toy() { return inGarage ? theGarage.duck : ball; },
                get inGarage() { return inGarage; }, get atDesk() { return spot === whole && !inGarage; },
                get atGarageWall() { return inGarage && spot === garageView; },
                get screen() { return theGarage.laptop.userData.display.mesh; },
                get dashboard() { return theGarage.laptop.userData.display.canvas; },
                get webcam() { return station?.feed?.camera; }, get zoomed() { return !!spot.station; }, get feedAngle() { return station.angle; },
                get xlOpen() { return caseTravel; },
                toGarage, garageView, camera, cards, canvas, words, desk
            };`;
            const body = (await response.text())
                .replace('gl.localClippingEnabled = true;', `
                    gl.compileAsync = async () => {};
                    gl.initTexture = gl.copyFramebufferToTexture = () => {};
                    gl.render = (scene, eye) => { scene.updateMatrixWorld(); eye.updateMatrixWorld(); };
                `)
                .replace('const requestedRobot =', probe + 'const requestedRobot =');
            await route.fulfill({response, body});
        });
        await page.goto(new URL('/cad/?model=trainui-xl&at=desk', process.argv[2]).href);
        await page.waitForFunction(() => window.roomTest !== undefined, null, {timeout:60000});
        // A cached, unversioned device module used to stall both pickups on the live site.
        const versions = await page.evaluate(() => {
            const files = performance.getEntriesByType('resource').map(r=>new URL(r.name));
            return ['trainui-room', 'desk-toys', 'camera-ui', 'glowlings-face', 'star-assembly', 'drive-sticks', 'driver-station', 'first-station', 'pi-dashboards', 'finish', 'kiwi-bearings', 'spur-preview'].map(name=>
                files.find(url=>url.pathname.endsWith('/'+name+'.js'))?.searchParams.get('v'));
        });
        assert.ok(versions.every(v=>v && v===versions[0]), 'Desk and device code must load together');
        // Pick the toys through the same canvas as the camera and printer. Observe
        // real audio sources without playing the test through the speaker.
        await page.evaluate(() => {
            roomTest.sounds = [];
            AudioBufferSourceNode.prototype.start = function(when, offset = 0, duration = this.buffer.duration) {
                roomTest.sounds.push({source: this, offset, duration});
            };
        });
        const squeeze = async count => {
            await page.waitForFunction(() => roomTest.atRest && !roomTest.busy);
            const point = await page.evaluate(() => {
                const {toy, camera, canvas} = roomTest;
                const center = toy.box.getCenter(toy.object.position.clone()).project(camera);
                const r = canvas.getBoundingClientRect();
                return [r.left + (1 + center.x) * r.width / 2, r.top + (1 - center.y) * r.height / 2];
            });
            await page.mouse.click(...point);
            // The first quack may still be decoding when the pointer comes up.
            await page.waitForFunction(n => roomTest.sounds.length >= n, count, {timeout: 5000});
            assert.equal(await page.evaluate(() => roomTest.sounds.length), count, 'One sound per click');
            assert.ok(await page.evaluate(() => !roomTest.trip && !roomTest.run &&
                (roomTest.inGarage ? roomTest.atGarageWall : roomTest.atDesk) && !roomTest.items.some(i => i.print?.busy)),
                'A toy click must leave the camera and printer alone');
        };
        await squeeze(1);
        assert.ok(await page.evaluate(() => {
            const {buffer} = roomTest.sounds[0].source;
            return Math.abs(buffer.duration - .26) < .001 && buffer.getChannelData(0).some(x => Math.abs(x) > .01);
        }), 'The ball keeps its short squeak');
        // Read the actual cue intervals, including holds while the text catches up.
        const cue = async (phase, at=1) => {
            await page.evaluate(([phase,at])=>{
                const {trip,cards,words} = roomTest;
                const {quote} = words.debriefs.find(d=>d.model===(trip?.id || 'trainui-xl') && d.phase===phase);
                const stops=cards.places(), start=stops.at.get(quote);
                cards.seek(start+(stops.settle.get(quote)-start)*.95*at);
                const mark=document.querySelector('mark'), box=mark?.getBoundingClientRect();
                if (mark?.textContent!==quote || box.bottom<0 || box.top>innerHeight) throw Error('Missed '+phase);
            },[phase,at]);
            await page.waitForFunction(()=>!roomTest.trip || Math.abs(roomTest.trip.p-roomTest.trip.sp)<.0001);
        };
        await page.evaluate(()=>window.cadVisit('trainui-xl'));
        await page.waitForFunction(()=>roomTest.cards.places() && roomTest.atRest);
        for (const phase of ['frame','arrivals','frame','interface']) {
            // Check closure just after the alerts line reaches the reading position.
            await cue(phase,phase==='frame' ? 1 : .05);
            await page.waitForFunction(open=>roomTest.xlOpen===Number(open) && roomTest.atRest, phase==='frame');
            assert.ok(await page.evaluate(open=>{
                const {board, display, caseBox}=roomTest.desk;
                const body=board.getObjectByName('COMPOUND');
                const wall=board.getObjectByName('XL wall plate');
                const z=display.getWorldPosition(display.position.clone()).z;
                return open ? !body.visible && wall.matrixWorld.equals(body.matrixWorld) && z>caseBox.max.z+.2
                            : body.visible && !wall && z<caseBox.max.z;
            },phase==='frame'));
        }
        await page.evaluate(()=>window.cadBack());
        await page.waitForFunction(()=>!roomTest.cards.scrubbing());
        console.log('TrainUI XL stationary mount, closure and rewind passed');
        await page.evaluate(()=>window.cadVisit('glowlings'));
        await page.waitForFunction(()=>roomTest.trip?.held && roomTest.cards.places());
        await page.waitForFunction(()=>{
            const {screen,carabiner}=roomTest.trip;
            const canvas=screen?.material.map.image;
            return !!carabiner && canvas?.getContext('2d').getImageData(0,0,canvas.width,canvas.height)
                .data.some((v,i)=>i%4!==3 && v>130);
        });
        await cue('charge');
        assert.ok(await page.evaluate(()=>roomTest.trip.charging && !!roomTest.trip.holder.getObjectByName('Charging lead')));
        // Check the actual tube ends, including while the board and battery
        // are at different points in their return to the middle plate.
        const checkBattery = async () => assert.ok(await page.evaluate(()=>{
            const h=roomTest.trip.holder;
            const plug=h.getObjectByName('Battery plug'), tab=h.getObjectByName('Lead tab');
            if (plug?.parent.name!=='HP1_25MMX2PIN-SMT' || tab?.parent.name!=='Batt') return false;
            const wires=['Red lead','Black lead'].map(name=>h.getObjectByName(name));
            const ends=(wire,to,last)=>{
                const {attributes,parameters}=wire.geometry, n=parameters.radialSegments;
                const end=wire.position.clone().setScalar(0);
                const start=last ? attributes.position.count-n-1 : 0;
                for (let i=0;i<n;i++) end.add(wire.position.clone().fromBufferAttribute(attributes.position,start+i));
                return to.worldToLocal(wire.localToWorld(end.divideScalar(n)));
            };
            plug.geometry.computeBoundingBox();
            tab.geometry.computeBoundingBox();
            const pins=wires.map(w=>ends(w,plug,false));
            const midpoint=ends(wires[0],tab,true).lerp(ends(wires[1],tab,true),.5);
            return pins.every(pin=>plug.geometry.boundingBox.containsPoint(pin)) &&
                Math.abs(pins[1].x-pins[0].x)>.0012 && tab.geometry.boundingBox.containsPoint(midpoint);
        }), 'Both battery wires must stay connected between the tab and two-pin plug');
        await cue('shell');
        await checkBattery();
        assert.ok(await page.evaluate(()=>{
            const h=roomTest.trip.holder;
            return h.getObjectByName('Front shell').position.z-h.getObjectByName('Battery cover').position.z>.06 &&
                ['Front shell','Center plate','Battery cover'].every(n=>h.getObjectByName(n).getObjectByName('Printed edges').visible) &&
                Math.abs(h.userData.carabiner.swing.position.z+.0064 - h.getObjectByName('Battery cover').position.z + h.getObjectByName('COMPOUND').position.z)<1e-6 &&
                !h.getObjectByName('Screen seal').visible && !h.getObjectByName('Case fasteners');
        }));
        await cue('seal');
        assert.ok(await page.evaluate(()=>['Screen seal','Front seal','Battery seal'].every(n=>roomTest.trip.holder.getObjectByName(n).visible)));
        await cue('screws',.46);
        await checkBattery();
        assert.ok(await page.evaluate(()=>{
            const h=roomTest.trip.holder,z=n=>h.getObjectByName(n).position.z;
            return Math.abs(z('Center plate')-z('Battery cover')-.0012)<.0001 && z('Front shell')-z('Center plate')>.03;
        }));
        await cue('screws');
        assert.equal(await page.evaluate(()=>roomTest.trip.holder.getObjectByName('Case fasteners').children[0].count),9);
        await cue('finish');
        assert.ok(await page.evaluate(()=>roomTest.trip.holder.getObjectByName('COMPOUND').visible && roomTest.trip.facing.clone().applyQuaternion(roomTest.trip.holder.quaternion).dot(roomTest.trip.toward)>.99));
        await page.evaluate(()=>window.cadBack());
        await page.waitForFunction(()=>!roomTest.trip);
        await page.evaluate(()=>window.cadVisit('digital-camera'));
        await page.waitForFunction(()=>roomTest.trip?.demo && roomTest.cards.places());
        await cue('controls',0);
        await page.waitForFunction(()=>roomTest.trip.firmwareOn===roomTest.trip.demo && roomTest.trip.demo.page==='main');
        for (const [i,dir] of [[0,1],[0,-1],[-1,0],[1,0],[0,0]].entries()) {
            await cue('controls',(i+.5)/5);
            const state=await page.evaluate(()=>{
                const {controls,holder,facing,toward}=roomTest.trip;
                return [controls.tipTo.toArray(),controls.demo.push,facing.clone().applyQuaternion(holder.quaternion).dot(toward)];
            });
            assert.deepEqual(state[0],dir);
            assert.equal(state[1],i===4?1:0);
            assert.ok(state[2]>.99);
        }
        for (const [step,name] of [[.7,'camera'],[1.7,'main'],[3.7,'picture'],[4.7,'grid'],[6.7,'picture'],[7.7,'main'],[.7,'camera']]) {
            await cue('gallery',step/8);
            assert.equal(await page.evaluate(()=>roomTest.trip.demo.page),name);
        }
        await cue('estimate');
        await page.evaluate(()=>roomTest.cards.seek(1));
        await page.waitForFunction(()=>roomTest.trip.sp===1 && roomTest.trip.firmwareOn===roomTest.trip.ui && roomTest.trip.inHand>.99);
        // Work the physical switch without clicking the body first.
        const clickCap=async()=>{
            const {x,y}=await page.locator('.camera-pad').boundingBox();
            await page.mouse.click(x,y);
        };
        await clickCap();
        await page.waitForFunction(()=>roomTest.trip.ui.page==='camera');
        await clickCap();
        await page.waitForFunction(()=>roomTest.trip.holder.userData.card.photos.length===1);
        const direction=key=>page.getByRole('button',{name:'Joystick '+key}).click();
        await direction('up'); await direction('right'); await clickCap();
        await page.waitForFunction(()=>roomTest.trip.ui.page==='picture');
        await direction('down');
        assert.equal(await page.evaluate(()=>roomTest.trip.ui.page),'grid');
        await direction('up'); await direction('up');
        await page.mouse.move(120,285); await page.mouse.down();
        await page.mouse.move(975,290); await page.mouse.up();
        assert.ok(await page.evaluate(()=>Math.abs(roomTest.trip.aim.x)<=.42));
        await cue('estimate',.5);
        assert.equal(await page.evaluate(()=>roomTest.trip.use),false);
        await page.evaluate(()=>window.cadBack());
        await page.waitForFunction(()=>!roomTest.trip);
        console.log('Star assembly and camera controls passed');
        await page.evaluate(() => window.cadVisit('kiwi-pod'));
        await page.waitForFunction(() => roomTest.trip?.shownAt);
        const pod = page.frameLocator('iframe[title="kiwi-pod"]');
        await pod.locator('.debrief[data-scrub]').waitFor();
        await pod.locator('canvas').first().press('End');
        await pod.getByRole('button', {name: 'View Kiwi V2'}).click();
        await page.waitForFunction(() => roomTest.run?.ready && !roomTest.run.arriving && !roomTest.busy);
        assert.equal(await page.evaluate(() => roomTest.run.item.id), 'kiwi-v2');
        await page.evaluate(() => roomTest.cards.seek(.38));
        await page.waitForFunction(() => Math.abs(roomTest.cards.progress() - .38) < .001);
        await page.locator('#exit').click();
        await page.waitForFunction(() => !roomTest.run);
        console.log('Coaxial to Kiwi V2 and X passed');
        for (const id of ['kiwi-v2', 'swechanum', 'omnibot', 'diffy-swerve', 'mecanum', 'kiwi-v1']) {
            if (id === 'diffy-swerve') {
                await page.waitForFunction(() => roomTest.atDesk && !roomTest.busy && roomTest.atRest && !document.querySelector('.stage[data-card]'));
                await page.evaluate(() => roomTest.toGarage());
                await page.waitForFunction(() => roomTest.inGarage && !roomTest.busy && roomTest.atRest &&
                    roomTest.camera.position.distanceTo(roomTest.garageView.eye) < .005);
                await squeeze(2);
                await squeeze(3);
                assert.ok(await page.evaluate(async () => {
                    const [, first, second] = roomTest.sounds;
                    const wav = await fetch('./audio/duck-quack.wav');
                    const clip = await first.source.context.decodeAudioData(await wav.arrayBuffer());
                    return clip.numberOfChannels === 2 && Math.abs(clip.duration - .49) < .01 &&
                        [first, second].every(({source, offset, duration}) => {
                            const b = source.buffer;
                            return source.playbackRate.value === 1 && source.detune.value === 0 && !source.loop &&
                                offset === 0 && duration === b.duration && b.numberOfChannels === 2 &&
                                b.length === clip.length && [0, 1].every(ch => {
                                    const expected = clip.getChannelData(ch);
                                    return b.getChannelData(ch).every((sample, i) => sample === expected[i]);
                                });
                        });
                }), 'Both clicks play the full recorded quack at its original pitch');
            }
            await page.waitForFunction(() => !roomTest.busy && !document.querySelector('.stage[data-card]'));
            await page.waitForFunction(() => roomTest.atRest);
            const {x, y} = await page.evaluate(id => {
                const {items, camera, canvas} = roomTest, item = items.find(m => m.id === id);
                const center = item.box.getCenter(item.object.position.clone()).project(camera);
                const rect = canvas.getBoundingClientRect();
                return {x: rect.left + (1 + center.x) * rect.width / 2, y: rect.top + (1 - center.y) * rect.height / 2};
            }, id);
            await page.mouse.click(x, y);
            await page.waitForFunction(() => roomTest.run?.ready && !roomTest.run.arriving && !roomTest.busy);
            assert.equal(await page.evaluate(() => roomTest.run.item.id), id);

            if (id === 'kiwi-v2') await page.waitForFunction(() => Math.abs(roomTest.cards.progress() - .38) < .001);
            if (id === 'kiwi-v1') await page.waitForFunction(() => Math.abs(roomTest.cards.progress() - .27) < .001);
            // Above the first cue the model is interactive. Start off the robot
            // so a wheel cannot take this particular drag.
            await page.evaluate(() => roomTest.cards.seek(0));
            await page.waitForFunction(() => roomTest.canvas.dataset.robotView === 'free' && !roomTest.cards.progress());
            const pose = () => page.evaluate(() => {
                const {camera, run} = roomTest, target = run.orbit.target;
                return {angle: run.orbit.getAzimuthalAngle(), target: target.toArray(), distance: camera.position.distanceTo(target)};
            });
            const before = await pose();
            await page.mouse.move(84, 126);
            await page.mouse.down();
            await page.mouse.move(167, 150, {steps: 4});
            await page.mouse.up();
            assert.ok(Math.abs((await pose()).angle - before.angle) > .1, id + ' orbit');
            await page.keyboard.down('Shift');
            await page.mouse.down();
            await page.mouse.move(144, 129, {steps: 3});
            await page.mouse.up();
            await page.keyboard.up('Shift');
            assert.notDeepEqual((await pose()).target, before.target, id + ' pan');
            await page.mouse.wheel(0, -240);
            await page.waitForFunction(d => roomTest.camera.position.distanceTo(roomTest.run.orbit.target) < d * .96, before.distance);
            assert.equal(await page.evaluate(() => roomTest.cards.progress()), 0);
            await page.mouse.dblclick(84, 126);
            await page.waitForFunction(() => roomTest.canvas.dataset.robotView === 'free');
            assert.ok(Math.abs((await pose()).angle - before.angle) < .001, id + ' double click reset');
            await page.mouse.move(940, 380);
            await page.mouse.wheel(0, 180);
            await page.waitForFunction(() => roomTest.cards.progress() > .005);
            // Check the start of each cue in both directions, just inside its interval.
            const count = await page.evaluate(async id => {
                const {cards, words, camera} = roomTest, places = cards.places();
                const cues = words.debriefs.filter(d => d.model === id);
                const study = words.caseStudies.find(s => s.model === id);
                if (document.querySelector('.debrief .project-title').textContent !== study?.title)
                    throw Error(id + ' loaded the wrong project card');
                const tour = roomTest.run.tour;
                const bar = document.querySelector('.run-bar'), r = bar.getBoundingClientRect();
                const thumb = bar.firstChild.offsetHeight;
                for (const {phase, quote} of [...cues, ...cues.slice().reverse()]) {
                    const start = places.at.get(quote), end = places.end.get(quote);
                    const settled = places.settle.get(quote);
                    if (!(start < settled && settled <= end)) throw Error(id + ' has no interval for ' + phase);
                    const during = tour.read((start + settled) / 2, places);
                    if (during.quote !== quote || tour(during.ms, camera, true)?.phase !== phase)
                        throw Error(id + ' shows the wrong motion for ' + phase);
                    if (id === 'diffy-swerve') {
                        const {sim,drawn} = roomTest.run.item.floor.state;
                        const {hidden,parts} = sim.shot;
                        const visible = drawn.flatMap(d => d.pieces).filter(p => !hidden?.has(p.part));
                        const at = f => tour(tour.read(start + (settled-start)*f, places).ms, camera, true);
                        if (['forward', 'sideways', 'home'].includes(phase)) {
                            at(.28);
                            const origin = sim.body.elements.slice(12,15), spin = sim.modules.map(m => m.spin);
                            at(.77);
                            const x = sim.body.elements[12] - origin[0], z = sim.body.elements[14] - origin[2];
                            if (phase === 'forward' && (x < .1 || z < .1 || Math.abs(x - z) > .001))
                                throw Error('Opening move must follow the diagonal of the two wheels');
                            sim.modules.forEach((m,i) => {
                                const travel = (m.spin - spin[i]) * m.radius;
                                const yaw = Math.atan2(m.roll.x, m.roll.z) + m.angle;
                                if (Math.hypot(x - travel*Math.sin(yaw), z - travel*Math.cos(yaw)) > .0001)
                                    throw Error('Pod ' + i + ' must roll along the chassis travel in ' + phase);
                            });
                        }
                        if (['axle','gearsDrive','gearsSteer'].includes(phase)) {
                            const shafts = visible.filter(p => /^Shaft \(3\)/.test(p.part.name));
                            const wheel = visible.find(p => /Colson Wheel/.test(p.part.name));
                            if (!wheel || !shafts.length || shafts.some(p => p.joint !== wheel.joint || (parts && !parts.has(p))))
                                throw Error('Show the wheel and its solid axle together');
                            if (phase !== 'axle' && drawn.some(d => d.ghost.count || d.context.count))
                                throw Error('No overlapping chassis ghosts in the gear view');
                            if (phase === 'gearsDrive') {
                                at(.2);
                                const spin = sim.modules.map(m => m.spin);
                                at(.7);
                                if (sim.modules.some((m,i) => Math.abs(m.spin - spin[i]) < 2))
                                    throw Error('Both wheels must turn during the drive demonstration');
                            }
                        }
                        if (phase === 'gearbox') {
                            const shafts = visible.filter(p => p.part.name === 'Gearbox output shaft');
                            const pinion = visible.find(p => /^Motor Bevel 1/.test(p.part.name));
                            const hub = visible.find(p => /^REV-41-2080-P02/.test(p.part.name));
                            if (shafts.length !== 1 || !pinion?.joint || hub?.joint !== pinion.joint ||
                                shafts[0].joint !== pinion.joint || !shafts[0].box.containsPoint(pinion.joint.origin))
                                throw Error('Isolate one REV hub, its output shaft and the connected blue pinion');
                            const before = pinion.joint.matrix.clone();
                            at(.78);
                            if (pinion.joint.matrix.equals(before)) throw Error('Output shaft must rotate');
                        }
                        if (phase === 'sideways' && (hidden || parts || sim.shot.detail))
                            throw Error('Restore the complete robot before it strafes');
                    }
                    if (id === 'kiwi-v2' && phase === 'kiwiPower') {
                        // Include the ghost passes: even a translucent second gear clips through the hub.
                        const {drawn} = roomTest.run.item.floor.state;
                        const gears = drawn.filter(d => /KPL32-32-10|^2303-4008-0024$/.test(d.pieces[0].part.name));
                        const count = d => d.mesh.count + d.ghost.count + d.context.count + d.clear.count;
                        const study = gears.filter(d => d.pieces[0].tourOnly);
                        const originals = gears.filter(d => d.pieces[0].inspectionOnly);
                        if (originals.some(count) || study.reduce((n,d) => n + count(d), 0) !== 6)
                            throw Error('Kiwi V2 must show only one gear pair per pod during the tour');
                        for (const {material,pieces} of study) {
                            const source = originals.find(d => d.pieces.some(p => p.part === pieces[0].part));
                            if (source?.material !== material || material.userData.finish !== 'gear')
                                throw Error('The animated Kiwi gears must retain the CAD aluminum finish');
                        }
                    }
                    if (phase === 'kiwiEncoders') {
                        const shot = roomTest.run.item.floor.state.sim.shot;
                        const sample = t => tour(tour.read(start + (settled - start) * t, places).ms, camera, true);
                        const close = sample(.35);
                        if (shot.detail < .9 || !shot.parts?.size ||
                            ![...shot.parts].some(p => /^axon </i.test(p.parent?.name)) ||
                            ![...shot.parts].every(p => /^axon </i.test(p.parent?.name) || /^1922-0025-0036/.test(p.name)))
                            throw Error(id + ' encoder must isolate the servo');
                        const wide = sample(.88);
                        if (shot.parts || shot.detail > .01 || wide.eye.distanceTo(wide.middle) <= 2 * close.eye.distanceTo(close.middle))
                            throw Error(id + ' must zoom back out after showing the servo');
                    }
                    if (id === 'swechanum') {
                        const {sim} = roomTest.run.item.floor.state;
                        const at = t => tour(tour.read(start + (settled - start) * t, places).ms, camera, true);
                        if (phase === 'podTest') {
                            const pods = sim.modules.filter(m => m.steer);
                            at(.25);
                            const angle = pods[0].angle, spin = pods[0].spin;
                            at(.6);
                            if (pods.length !== 4 || sim.shot.hidden || sim.body.elements[5] < .99 ||
                                pods.some(m => Math.abs(m.angle - angle) < .1 || Math.abs(m.spin - spin) < .1 ||
                                    m.angle !== pods[0].angle || m.spin !== pods[0].spin))
                                throw Error('All four pods must steer and spin together before the flip');
                        }
                        if (phase === 'drive') {
                            at(.25);
                            const z = sim.body.elements[14];
                            at(.75);
                            if (sim.body.elements[5] > -.99 || Math.abs(sim.body.elements[14] - z) < .05)
                                throw Error('The chassis must drive on the swerve side after the flip');
                        }
                    }
                    const underside = {omnibot: 'omniPrinted', 'kiwi-v1': 'kiwiIntro', 'kiwi-v2': 'forward',
                        'diffy-swerve': 'rest', swechanum: 'assemble', mecanum: 'assemble'};
                    if (phase === underside[id]) {
                        const {item} = roomTest.run, body = item.floor.state.sim.body;
                        if (id === 'kiwi-v2') {
                            const {stations} = item.floor.state.sim;
                            const pose = t => {
                                const view = tour(tour.read(start + (settled - start) * t, places).ms, camera, true);
                                return {eye: view.eye.clone(), body: body.clone(), joints: stations.map(m => [m.angle, m.spin])};
                            };
                            const a = pose(.34), b = pose(.5);
                            if (a.eye.distanceTo(b.eye) > .001 || !a.body.equals(b.body) || a.joints.length !== 3 ||
                                a.joints.some(([turn, spin], i) => Math.abs(turn - b.joints[i][0]) < .1 || Math.abs(spin - b.joints[i][1]) < .1))
                                throw Error('Kiwi V2 must turn the wheels while keeping the belly pan and view steady');
                        }
                        const under = tour(tour.read(start + (settled - start) * .66, places).ms, camera, true);
                        if (body.elements[13] < .2 || under.eye.y < .03 || under.eye.y >= under.middle.y)
                            throw Error(id + ' camera missed the raised chassis');
                        const out = tour(tour.read(settled - .00001, places).ms, camera, true);
                        if (Math.abs(body.elements[13]) > .001 || out.eye.y < out.middle.y)
                            throw Error(id + ' must land before the next cue');
                    }
                    if (settled < end && tour.read(settled, places).ms !== tour.read((settled + end) / 2, places).ms)
                        throw Error(id + ' moves after the sentence leaves the reading area for ' + phase);
                    const clientY = r.top + thumb / 2 + (r.height - thumb) * (start + .00001);
                    bar.dispatchEvent(new PointerEvent('pointerdown', {clientY}));
                    bar.dispatchEvent(new PointerEvent('pointerup', {clientY}));
                    for (let n = 0; n < 150 && cards.progress() !== roomTest.run.want; n++)
                        await new Promise(requestAnimationFrame);
                    const mark = document.querySelector('mark'), card = document.querySelector('.debrief').getBoundingClientRect();
                    const panel = document.querySelector('.debrief'), remaining = panel.scrollHeight - panel.clientHeight - panel.scrollTop;
                    if (mark?.textContent !== quote || Math.abs(Math.min(2 * remaining, mark.getBoundingClientRect().top + mark.getBoundingClientRect().bottom - card.top - card.bottom)) > 4)
                        throw Error(id + ' missed ' + phase);
                    if (!camera.matrixWorld.elements.every(Number.isFinite)) throw Error(id + ' invalid camera at ' + phase);
                }
                return cues.length;
            }, id);
            assert.ok(count > 0);
            // Stop just short of the end. The controls should already be on screen
            // and the first press should start driving, even during the pan.
            await page.evaluate(() => roomTest.cards.seek(.99));
            await page.waitForFunction(() => Math.abs(roomTest.cards.progress() - .99) < .0002);
            assert.equal(await page.locator('.drive-stick:visible').count(), 2);
            const hasCamera = id === 'omnibot', zoomable = id !== 'kiwi-v2';
            assert.equal(await page.locator('.drive-pan').count(), hasCamera ? 2 : 0);
            assert.equal(await page.evaluate(() => !!roomTest.webcam), hasCamera);
            if (!hasCamera) assert.doesNotMatch(await page.locator('.drive-controls').innerText(), /camera|pan left|pan right/i);
            if (!zoomable) {
                assert.doesNotMatch(await page.locator('.drive-controls').innerText(), /laptop/i);
                assert.deepEqual(await page.locator('.related-link').allTextContents(), ['Kiwi V1']);
            }
            if (id !== 'omnibot') {
                await page.mouse.wheel(0, 100000);
                await page.waitForFunction(() => roomTest.run.done);
            }
            const button = await page.getByRole('button', {name: 'Forward', exact: true}).boundingBox();
            await page.mouse.move(button.x + button.width / 2, button.y + button.height / 2);
            await page.mouse.down();
            await page.waitForFunction(() => roomTest.run.done && roomTest.run.item.object.position.z > roomTest.run.home.z + .005);
            // Read both sides of the neutral line on the actual laptop texture.
            // Signs reflect each motor's mounting and gearing, not just stick direction.
            const signs = {omnibot: [0,1,1], 'kiwi-v1': [1,1,-1], 'kiwi-v2': [1,1,-1],
                'diffy-swerve': [-1,1,1,-1], mecanum: [1,1,1,1], swechanum: [1,1,1,1]}[id];
            const expectBars = signs => page.waitForFunction(({id, signs}) => {
                const g = roomTest.dashboard.getContext('2d');
                const pi = id === 'omnibot' || id === 'kiwi-v1';
                const systemcore = id === 'mecanum' || id === 'swechanum';
                const x = pi ? 854 : 290;
                return signs.every((sign, i) => {
                    const y = Math.round(pi ? 162 + i * 148 / 3 : (systemcore ? 172 : 298) + i * 48);
                    const [lr, lg, lb] = g.getImageData(x-8, y, 1, 1).data;
                    const [rr, rg, rb] = g.getImageData(x+8, y, 1, 1).data;
                    const reverse = lb > lg + 60 && lr > lg, forward = rb > rr + 60 && rg > rr;
                    return (sign < 0) === reverse && (sign > 0) === forward;
                });
            }, {id, signs}, {timeout: 5000});
            // The front Kiwi pod starts nearly perpendicular. A fraction of a
            // degree of joystick deflection can make the other turn shorter.
            if (id.startsWith('kiwi-')) {
                await page.waitForFunction(() => Math.abs(roomTest.run.item.floor.state.sim.stations[0].spin) > 1);
                signs[0] = await page.evaluate(() => Math.sign(roomTest.run.item.floor.state.sim.stations[0].spin));
            }
            await expectBars(signs);
            await page.mouse.up();
            const checkKey = async (key, outputs) => {
                await page.keyboard.down(key);
                await expectBars(outputs);
                await page.keyboard.up(key);
                await expectBars(outputs.map(() => 0));
            };
            await checkKey('s', signs.map(v => -v));
            await checkKey('w', signs);
            if (id === 'omnibot') {
                await checkKey('a', [-1,1,-1]);
                await checkKey('d', [1,-1,1]);
            }
            if (id === 'swechanum') {
                const flip = page.getByRole('button', {name: 'Flip robot'});
                await flip.click();
                await page.waitForFunction(() => roomTest.run.item.floor.state.driven.fold === 1);
                // Once the pods align, the steering motors rest and four
                // independent drive motors turn. Reverse them without flipping.
                const drive = [-1,0,1,0,1,0,-1,0];
                await checkKey('w', drive);
                await checkKey('s', drive.map(v => -v));
                await flip.click();
                await page.waitForFunction(() => roomTest.run.item.floor.state.driven.fold === 0);
            }
            await page.keyboard.down('q');
            await page.waitForFunction(() => roomTest.run.item.object.rotation.y > .005);
            await page.keyboard.up('q');
            await page.waitForFunction(() => roomTest.atRest);
            assert.ok(await page.evaluate(() => {
                const {camera, screen, canvas, run} = roomTest;
                const card = document.querySelector('.debrief');
                const visible = p => p.x > -1 && (p.x + 1) * canvas.clientWidth / 2 < card.offsetLeft && Math.abs(p.y) < 1;
                const center = run.item.object.position.clone();
                screen.geometry.computeBoundingBox();
                const laptop = screen.geometry.boundingBox;
                return document.querySelector('.stage').dataset.card === 'right' &&
                    card.scrollHeight - card.clientHeight - card.scrollTop < 1 &&
                    visible(run.item.object.getWorldPosition(center).project(camera)) &&
                    [laptop.min, laptop.max].every(p => visible(screen.localToWorld(p.clone()).project(camera)));
            }), id + ' driving view must fit laptop and robot beside the card');
            if (!zoomable) {
                const [x, y] = await page.evaluate(() => {
                    const {screen, camera, canvas, run} = roomTest;
                    const p = screen.geometry.boundingBox.getCenter(run.item.object.position.clone());
                    screen.localToWorld(p).project(camera);
                    const rect = canvas.getBoundingClientRect();
                    return [rect.left + (1+p.x)*rect.width/2, rect.top + (1-p.y)*rect.height/2];
                });
                await page.mouse.click(x, y);
                assert.equal(await page.evaluate(() => roomTest.zoomed), false, 'Kiwi V2 has no laptop zoom');
            } else {
                await page.getByRole('button', {name: 'Zoom in on laptop'}).click();
                await page.waitForFunction(() => roomTest.zoomed && roomTest.atRest);
            }
            if (hasCamera) {
                const lens = () => page.evaluate(() => {
                    const {run, webcam} = roomTest;
                    return webcam.getWorldDirection(run.item.object.position.clone()).toArray();
                });
                const before = await lens();
                const left = await page.getByRole('button', {name: 'Pan left'}).boundingBox();
                await page.mouse.move(left.x + left.width / 2, left.y + left.height / 2);
                await page.mouse.down();
                await page.waitForFunction(() => roomTest.feedAngle > .12);
                await page.mouse.up();
                assert.notDeepEqual(await lens(), before);
                await page.keyboard.down('l');
                await page.waitForFunction(() => roomTest.run.item.floor.state.panAngle < 0);
                await page.keyboard.up('l');
            }
            if (zoomable) await page.getByRole('button', {name: 'Show field'}).click();
            // Plug in a pad after the story loads, move both sticks together and
            // unplug without returning to neutral. The caps should spring back.
            await page.evaluate(() => {
                window.pad = {connected: true, axes: [.53, -.62, .52, 0], buttons: []};
                Object.defineProperty(navigator, 'getGamepads', {configurable: true, value: () => [null, window.pad]});
            });
            await page.waitForFunction(() => document.querySelectorAll('.drive-stick.active').length === 2 &&
                roomTest.run.item.floor.state.driven.w < 0 && roomTest.run.item.floor.state.driven.vx < 0);
            if (!hasCamera) {
                await page.evaluate(() => { pad.buttons[4] = {pressed: true}; });
                await page.keyboard.down('j');
                await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
                await page.keyboard.up('j');
                assert.equal(await page.evaluate(() => roomTest.run.item.floor.state.panAngle), 0);
            } else {
                await page.evaluate(() => { pad.buttons[4] = {pressed: true}; });
                await page.waitForFunction(() => roomTest.run.item.floor.state.panAngle > .08);
                await page.evaluate(() => { pad.buttons[4].pressed = false; pad.buttons[5] = {pressed: true}; });
                await page.waitForFunction(() => roomTest.run.item.floor.state.panAngle < -.08);
            }
            if (id === 'swechanum') {
                await page.evaluate(() => { pad.buttons[0] = {pressed: true}; });
                await page.waitForFunction(() => roomTest.run.item.floor.state.driven.to === 1);
            }
            await page.evaluate(() => { window.pad = null; });
            await page.waitForFunction(() => !document.querySelector('.drive-stick.active, .drive-pan.active') && !roomTest.run.activeInput);
            await page.evaluate(() => { delete navigator.getGamepads; });
            if (id === 'kiwi-v2') {
                await page.getByRole('button', {name: 'Kiwi V1', exact: true}).click();
                await page.waitForFunction(() => roomTest.run?.item.id === 'kiwi-v1' && roomTest.run.ready && !roomTest.run.arriving && !roomTest.busy);
                assert.equal(await page.locator('.project-title').textContent(), 'Kiwi Swerve V1');
                assert.equal(await page.locator('.drive-pan').count(), 0);
                assert.ok(await page.evaluate(() => !roomTest.webcam && roomTest.cards.progress() === 0));
                await page.evaluate(() => roomTest.cards.seek(.27));
                await page.waitForFunction(() => Math.abs(roomTest.cards.progress() - .27) < .001);
                await page.locator('#exit').click();
                await page.waitForFunction(() => !roomTest.run && !roomTest.busy && roomTest.atDesk && roomTest.atRest);
                await page.evaluate(() => window.cadVisit('kiwi-v2'));
                await page.waitForFunction(() => roomTest.run?.done && !roomTest.run.arriving && !roomTest.busy);
                assert.equal(await page.evaluate(() => !!roomTest.webcam), false);
                console.log('Kiwi V2 servo, camera free driving and Kiwi V1 switch passed');
            }
            await page.mouse.wheel(0, -100000);
            await page.waitForFunction(() => !roomTest.run.done && !roomTest.run.item.floor.state.driven);
            assert.equal(await page.evaluate(() => roomTest.run.item.floor.state.panAngle), 0);
            if (id === 'omnibot') assert.equal(await page.evaluate(() => roomTest.run.item.floor.state.turret.angle), 0);
            await page.locator('canvas').first().focus();
            await page.keyboard.press('Escape');
            await page.waitForFunction(() => !roomTest.run);
            console.log(id, count, 'highlights, inspection, driving, laptop, gamepad and rewind passed');
        }
        await page.waitForFunction(() => roomTest.inGarage && !roomTest.busy && roomTest.atRest);
        await page.locator('#exit').click();
        if (process.env.CAD_MOTION) {
            assert.ok(await page.evaluate(() => roomTest.busy && window.cadBack()), 'Repeated X during doorway should stay in 3D');
        }
        await page.waitForFunction(() => roomTest.atDesk && !roomTest.busy && roomTest.atRest);
        console.log('Garage X returned through the door to the desk');
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
    }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
