// Node 24+. Exercise the same CAD, pointer projection and arm solver as the room.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';

const cad = new URL('../cad/', import.meta.url);
registerHooks({resolve(s, c, next) {
    return next(s === 'three' ? new URL('vendor/three.module.min.js', cad).href : s, c);
}});
const T = await import('three');
const {deskLamp} = await import(new URL('desk-lamp.js', cad));
const source = 'models/desk-props/luxo-jr.glb';
const data = await readFile(new URL(source, cad));
T.DefaultLoadingManager.setURLModifier(path => {
    assert.equal(path, source);
    return 'data:model/gltf-binary;base64,' + data.toString('base64');
});
globalThis.ProgressEvent ??= class {};

const scene = new T.Scene(), camera = new T.PerspectiveCamera(50, 1.6, .01, 5);
const base = new T.Vector3(-.792, .4875, .27), aim = new T.Vector3(-.14, .4905, .35);
const lamp = deskLamp(scene, base, aim, null, false);
await lamp.ready;
assert(lamp.fixture, 'lamp CAD loaded');
const head = lamp.fixture.getObjectByName('head'), light = scene.children.find(o => o.isSpotLight);
const axis = () => light.target.position.clone().sub(light.position).normalize();
const mat = new T.Plane(new T.Vector3(0, 1, 0), -aim.y);
const onDesk = () => new T.Ray(light.position, axis()).intersectPlane(mat, new T.Vector3());
assert(onDesk().distanceTo(aim) < 1e-6, 'beam starts centred on the work area');

camera.position.set(0, .69, 2);
camera.lookAt(0, .69, .27);
camera.updateMatrixWorld();
const ray = new T.Raycaster();
const box = name => new T.Box3().setFromObject(lamp.fixture.getObjectByName(name), true);
const center = name => box(name).getCenter(new T.Vector3());
const foot = box('Part_1013');
const links = [['Part_10', 'Part_10001'], ['Part_12', 'Part_11'], ['Part_11', 'Part_10003'], ['Part_14', 'Part_10002']];
const spans = () => links.map(([a, b]) => center(a).distanceTo(center(b)));
const before = spans();
let travel = 0;
for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) {
    const start = center('bulb').project(camera);
    ray.setFromCamera(start, camera);
    const drag = lamp.grab(ray);
    assert(drag, 'shade can still be grabbed');
    ray.setFromCamera(start.add(new T.Vector3(.4 * x, .3 * y, 0)), camera);
    drag(ray);
    let frames = 0;
    while (lamp.update(1 / 60, false)) assert(frames++ < 60, 'arm settles within one second');
    assert(foot.equals(box('Part_1013')), 'foot stays put');
    assert(box(head.name).min.y > .69, 'shade clears the stand');
    const hit = onDesk();
    travel = Math.max(travel, hit.distanceTo(aim));
    assert(hit.x >= -.65 && hit.x <= .57 && hit.z >= .12 && hit.z <= .58, 'beam lands on the mat');
    assert(axis().dot(new T.Vector3(0, 0, -1).transformDirection(head.matrixWorld)) > 1 - 1e-12, 'beam follows shade');
    spans().forEach((distance, k) => assert(Math.abs(distance - before[k]) < .0001, 'links stay rigid'));
}
assert(travel > .1, 'light travels across the desk');
console.log('Desk lamp passed 25 drag positions.');
