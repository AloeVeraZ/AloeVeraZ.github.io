// Scrappy, Aloe's ZeroG Hydra, on the garage's tool chest (garage.js), made to print: a second click on it while it
// is looked at prints a little tugboat in five seconds, the toolhead tearing round each layer as the bed
// steps down under it. The machine works as the real one does: the head on its MGN12 cart along the X
// rail, the X axis on its two Y carriages, driven CoreXY by two GT2 belts (one over the other) round the
// motor pulleys at the front, the idlers at the back and on the axis ends, the teeth riding the pulleys
// and the pulleys turning as they go; the bed on its four Z carriages up and down the rails and lead
// screws, the screws turning under it. Under the Sherpa Mini hangs a Mosquito-style hot end (black
// finned frame, finned heat break, two pins down to a steel heater block, hex nozzle); beside it on the
// right stands a box filament dryer, its spool of rainbow silk under a clear rounded lid, the filament
// out of its back in a clear PTFE tube, away behind the printer (Aloe didn't want it seen going in). The
// spool turns as it feeds, the filament running along the tube; now and then a new colour comes off it
// and up the print, and between prints the colour may change. Done, a click opens the two front doors
// and the print flies out to the viewer, the doors shutting behind it; held there it is turned by a drag
// and a click chucks it off. The front doors keep their own smoke; the top and the side panels are
// black. The screen runs a KlipperScreen-style menu, then the print's progress. Its prints are white and
// its metal black, its sheet gold PEI, a white duct round the head (all from cad/blender/scrappy.py);
// from the head the CPAP hose to the duct, the wiring loom and the PTFE up and back into the back panel,
// following it as it goes. Model frame: metres, y up, front +z.
import * as T from 'three';
import { merged } from './floor-robots.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { pei } from './showcase.js';

const NOZZLE = new T.Vector3(-.0785, .431, .036);   // the nozzle's tip with the head parked
const BED = {top: .276, x: 0, z: -.009};           // the sheet's top and middle, the bed at rest (cad/blender/scrappy.py)
const LEAD = .9, PRINT = 5, PARK = .9;              // seconds: homing, printing, parking
const LAYERS = 60;
// Rainbow silk PLA: the colours it runs through, each change blended over a share of a print (BLEND),
// INSIDE and TUBE the shares of a print's filament inside the printer and in the tube from the dryer.
const SILK = [0xd3203f, 0xf2691c, 0xf3bd22, 0x3cb957, 0x1f93d8, 0x6a44d6, 0xd944a8].map(c => new T.Color(c));
const BLEND = .06, INSIDE = .1, TUBE = .4;
// Seconds: the doors opening, the print flying out, the doors shutting, the print chucked.
const OPEN = .55, BRING = 1.2, CLOSE = .55, THROW = 1.3, SWING = 1.75;
const HINGE = {x: .1571, z: .1466};                 // the front doors' hinges, at their outer edges
const SHOW = new T.Vector3(0, .34, .4), SHOW_SCALE = 3;
// The Z lead screws (T8, 8 mm a turn): their axes (x, z), their foot and top.
const SCREWS = [[.1276, -.1545], [.1276, .1013], [-.1279, -.1545], [-.1279, .1013]], SCREW = {foot: .093, top: .39, lead: .008};

// The Benchy (Polymera's STEP, models/desk-props/benchy.glb, 60 x 32 x 48 mm), y up, its keel's middle
// at the origin; and the head's lap at each of its layers: the slice's outline, the farthest point of
// the cut in each of 48 directions round its middle, in order.
async function benchy() {
    const {scene} = await new GLTFLoader().loadAsync('models/desk-props/benchy.glb');
    scene.updateMatrixWorld(true);
    let mesh = null; scene.traverse(n => { if (n.isMesh) mesh ??= n; });
    const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld).rotateX(-Math.PI / 2);
    geometry.computeBoundingBox();
    const box = geometry.boundingBox;
    geometry.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
    geometry.computeBoundingBox();
    const tall = geometry.boundingBox.max.y, p = geometry.attributes.position, index = geometry.index?.array;
    const corner = (t, k) => new T.Vector3().fromBufferAttribute(p, index ? index[t * 3 + k] : t * 3 + k);
    const count = (index ? index.length : p.count) / 3, laps = [];
    for (let l = 0; l < LAYERS; l++) {
        const h = (l + .5) / LAYERS * tall, cut = [];
        for (let t = 0; t < count; t++) {
            const v = [corner(t, 0), corner(t, 1), corner(t, 2)];
            for (let k = 0; k < 3; k++) {
                const a = v[k], b = v[(k + 1) % 3];
                if ((a.y - h) * (b.y - h) < 0) { const f = (h - a.y) / (b.y - a.y); cut.push(new T.Vector2(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f)); }
            }
        }
        const middle = cut.reduce((m, q) => m.add(q), new T.Vector2()).divideScalar(Math.max(1, cut.length)), far = new Array(48).fill(null);
        for (const q of cut) {
            const d = q.clone().sub(middle), bin = Math.floor(((Math.atan2(d.y, d.x) / (2 * Math.PI)) + 1) % 1 * 48);
            if (!far[bin] || d.lengthSq() > far[bin].clone().sub(middle).lengthSq()) far[bin] = q;
        }
        const loop = far.filter(Boolean);
        laps.push(loop.length ? [...loop, loop[0]] : [middle, middle]);
    }
    geometry.setAttribute('color', new T.BufferAttribute(new Float32Array(p.count * 3), 3));
    return {geometry, tall, laps};
}
// The head's place over the bed at height h, u of the way round that layer's lap, into out.
function lapAt(laps, tall, h, u, out) {
    const loop = laps[T.MathUtils.clamp(Math.floor(h / tall * LAYERS), 0, LAYERS - 1)], i = u * (loop.length - 1), at = Math.floor(i);
    return out.copy(loop[at]).lerp(loop[Math.min(loop.length - 1, at + 1)], i - at);
}

// The hot end, its nozzle's tip at the origin.
function mosquito() {
    const group = new T.Group(), add = (geometry, material, x, y, z) => { const m = new T.Mesh(geometry, material); m.position.set(x, y, z); m.castShadow = true; group.add(m); return m; };
    const black = new T.MeshStandardMaterial({color: 0x141416, metalness: .7, roughness: .38});
    const steel = new T.MeshStandardMaterial({color: 0xb8bcc2, metalness: 1, roughness: .28});
    const dark = new T.MeshStandardMaterial({color: 0x4a4b50, metalness: .9, roughness: .35});
    const top = .051;
    add(new T.BoxGeometry(.025, .006, .009), black, 0, top - .003, 0);
    for (const s of [-1, 1]) {
        add(new T.BoxGeometry(.006, .019, .009), black, s * .0095, top - .0155, 0);
        for (let i = 0; i < 5; i++) add(new T.BoxGeometry(.0026, .0011, .009), black, s * .0135, top - .009 - i * .0026, 0);
        add(new T.CylinderGeometry(.0012, .0012, .01, 8), steel, s * .007, top - .03, 0);
    }
    add(new T.CylinderGeometry(.0011, .0011, .029, 10), dark, 0, top - .019, 0);
    for (let i = 0; i < 6; i++) add(new T.CylinderGeometry(.0042, .0042, .0006, 20), dark, 0, top - .011 - i * .0018, 0);
    add(new T.BoxGeometry(.021, .0095, .011), steel, 0, top - .0395, 0);
    add(new T.CylinderGeometry(.0035, .0035, .0035, 6), dark, 0, .005, 0);
    add(new T.CylinderGeometry(.0035, .0006, .003, 6), dark, 0, .0015, 0);
    return group;
}

// A tight dark weave, the dryer's lower body.
function weave() {
    const c = Object.assign(document.createElement('canvas'), {width: 32, height: 32}), x = c.getContext('2d');
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { x.fillStyle = (i + j) % 2 ? '#202125' : '#2c2d32'; x.fillRect(i * 4, j * 4, 4, 4); }
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(12, 16); t.colorSpace = T.SRGBColorSpace; return t;
}
// Stripes across a texture's width, each column its own grey between low and high (0-255): the wound
// filament's sheen, a belt's teeth.
function stripes(width, shade) {
    const c = Object.assign(document.createElement('canvas'), {width, height: 2}), x = c.getContext('2d');
    for (let i = 0; i < width; i++) { const g = Math.round(shade(i)); x.fillStyle = `rgb(${g},${g},${g})`; x.fillRect(i, 0, 1, 2); }
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace; return t;
}
// The dryer on the printer's right, its front to the room: x across, its bottom on the chest; the
// spool's winding in the material given.
function dryer(x0, winding) {
    const group = new T.Group(), w = .1, d = .22, body = .16, add = (geometry, material, x, y, z, parent = group) => { const m = new T.Mesh(geometry, material); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
    group.position.set(x0 + w / 2, 0, -.02);
    add(new T.BoxGeometry(w, body, d), new T.MeshStandardMaterial({map: weave(), roughness: .5, metalness: .2}), 0, body / 2, 0);
    // The lid: a clear box with a half-round top, the spool standing in it.
    const clear = new T.MeshPhysicalMaterial({color: 0xdfe6ec, roughness: .04, metalness: 0, transparent: true, opacity: .22, depthWrite: false, side: T.DoubleSide});
    const lid = add(new T.BoxGeometry(w, .065, d), clear, 0, body + .0325, 0); lid.castShadow = false;
    const dome = add(new T.CylinderGeometry(w / 2, w / 2, d, 32, 1, true, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2), clear, 0, body + .065, 0); dome.castShadow = false;
    // The front's small screen and its knob.
    add(new T.BoxGeometry(.05, .026, .002), new T.MeshStandardMaterial({color: 0x8c9784, roughness: .3, emissive: 0x262c22}), 0, .1, d / 2 + .001);
    add(new T.CylinderGeometry(.011, .012, .012, 28).rotateX(Math.PI / 2), new T.MeshStandardMaterial({color: 0x111113, roughness: .45}), 0, .045, d / 2 + .006);
    // The spool, on its side across the box: two card flanges with their windows, the hub and the
    // filament wound on.
    const card = new T.MeshStandardMaterial({color: 0xc9a77a, roughness: .85}), spool = new T.Group();
    spool.position.set(0, body + .005, 0); group.add(spool);
    const flange = new T.Shape().absarc(0, 0, .1, 0, Math.PI * 2);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; flange.holes.push(new T.Path().absarc(Math.cos(a) * .05, Math.sin(a) * .05, .012, 0, Math.PI * 2, true)); }
    for (const s of [-1, 1]) add(new T.ExtrudeGeometry(flange, {depth: .004, bevelEnabled: false, curveSegments: 24}).translate(0, 0, -.002).rotateY(Math.PI / 2), card, s * .032, 0, 0, spool);
    add(new T.CylinderGeometry(.088, .088, .06, 48).rotateZ(Math.PI / 2), winding, 0, 0, 0, spool);
    add(new T.CylinderGeometry(.03, .03, .064, 32).rotateZ(Math.PI / 2), card, 0, 0, 0, spool);
    group.userData.out = new T.Vector3(x0 + w / 2, body + .09, -.02 - d / 2);   // the tube's way out at the back
    group.userData.spool = spool;
    return group;
}

// KlipperScreen-style: the menu while idle, the print's page while it prints, its boat in the filament's colour.
function screen() {
    const canvas = Object.assign(document.createElement('canvas'), {width: 400, height: 240}), c = canvas.getContext('2d');
    const texture = new T.CanvasTexture(canvas); texture.colorSpace = T.SRGBColorSpace;
    const box = (x, y, w, h, fill, r = 8) => { c.fillStyle = fill; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
    const text = (s, x, y, size, fill = '#e8e8e8', align = 'left') => { c.font = `${size}px sans-serif`; c.fillStyle = fill; c.textAlign = align; c.fillText(s, x, y); };
    function draw(state, progress, nozzle, bed, colour) {
        c.fillStyle = '#121214'; c.fillRect(0, 0, 400, 240);
        box(6, 6, 388, 30, '#1f2023', 6);
        text(`${Math.round(nozzle)}°`, 40, 27, 16); c.fillStyle = '#e85d2a'; c.beginPath(); c.arc(22, 21, 7, 0, 7); c.fill();
        text(`${Math.round(bed)}°`, 120, 27, 16); box(94, 15, 16, 12, '#d94a4a', 3);
        if (state === 'idle') {
            const tiles = [['#3b7dd8', 'Home'], ['#d8a03b', 'Temp'], ['#4aa35d', 'Print'], ['#8a5ad8', 'Extrude'], ['#d8583b', 'Move'], ['#5a6170', 'More']];
            tiles.forEach(([colour, label], i) => { const x = 10 + (i % 3) * 128, y = 46 + Math.floor(i / 3) * 96; box(x, y, 120, 88, '#24262a'); box(x + 42, y + 14, 36, 36, colour, 9); text(label, x + 60, y + 74, 15, '#d8d8d8', 'center'); });
        } else {
            box(10, 46, 120, 120, '#1c1d20');
            c.fillStyle = colour; c.beginPath(); c.moveTo(22, 130); c.lineTo(118, 130); c.lineTo(104, 150); c.lineTo(34, 150); c.closePath(); c.fill(); c.fillRect(46, 100, 40, 30); c.fillRect(42, 96, 48, 6); c.fillRect(54, 80, 8, 16);
            text('benchy.gcode', 144, 70, 17);
            text(state === 'done' ? 'Complete' : 'Printing', 144, 98, 15, state === 'done' ? '#7fd38a' : '#b9b9b9');
            text(`${Math.round(progress * 100)}%`, 144, 140, 34);
            text(`Layer ${Math.round(progress * 60)} / 60`, 144, 162, 13, '#9a9a9a');
            box(10, 186, 380, 14, '#2a2b2f', 7); box(10, 186, Math.max(14, 380 * progress), 14, '#3b7dd8', 7);
            for (const [i, colour] of ['#3b7dd8', '#d8a03b', '#d8583b'].entries()) { box(10 + i * 128, 208, 120, 26, '#24262a', 6); box(10 + i * 128 + 50, 214, 20, 14, colour, 4); }
        }
        texture.needsUpdate = true;
    }
    return {texture, draw};
}

// A GT2 belt: open, from a clamp on the carriage round its pulleys to the other clamp. `turns` are the
// clamps and pulleys in order: x, z, radius (0 at the clamps), which side of the belt the centre is on
// going along (1 left, -1 right), and what carries it (0 the frame, 1 the X axis, 2 the head). A ribbon
// 6 mm high at height y, its teeth (2 mm apart) counted from the first clamp, so they stay put on the
// belt and ride round the pulleys as the head moves. update() returns, for each turn, how far along
// the belt it is reached.
const ARC = 8;
function belt(turns, y, material) {
    const count = 2 + (turns.length - 2) * ARC, position = new Float32Array(count * 6), normal = new Float32Array(count * 6), uv = new Float32Array(count * 4), index = [];
    for (let i = 0; i < count - 1; i++) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(position, 3)); geometry.setAttribute('normal', new T.BufferAttribute(normal, 3)); geometry.setAttribute('uv', new T.BufferAttribute(uv, 2));
    geometry.setIndex(index);
    const mesh = new T.Mesh(geometry, material); mesh.frustumCulled = false; mesh.castShadow = true;
    const n = turns.length, cx = new Float64Array(n), cz = new Float64Array(n), outX = new Float64Array(n), outZ = new Float64Array(n), inX = new Float64Array(n), inZ = new Float64Array(n);
    const px = new Float64Array(count), pz = new Float64Array(count), reach = new Float64Array(n);
    function update(dx, dz) {
        for (let i = 0; i < n; i++) { const t = turns[i]; cx[i] = t.x + (t.on === 2 ? dx : 0); cz[i] = t.z + (t.on ? dz : 0); }
        // The straight runs: each touches both its pulleys, n the normal from the belt to the centres' side.
        for (let i = 0; i < n - 1; i++) {
            const a = turns[i].s * turns[i].r || 0, b = turns[i + 1].s * turns[i + 1].r || 0, Dx = cx[i + 1] - cx[i], Dz = cz[i + 1] - cz[i], L = Math.hypot(Dx, Dz);
            const ux = Dx / L, uz = Dz / L, c = (b - a) / L, q = Math.sqrt(Math.max(0, 1 - c * c));
            let nx = ux * c - uz * q, nz = uz * c + ux * q;
            if (nz * Dx - nx * Dz < 0) { nx = ux * c + uz * q; nz = uz * c - ux * q; }
            outX[i] = cx[i] - a * nx; outZ[i] = cz[i] - a * nz; inX[i + 1] = cx[i + 1] - b * nx; inZ[i + 1] = cz[i + 1] - b * nz;
        }
        let k = 0;
        px[k] = outX[0]; pz[k++] = outZ[0];
        for (let i = 1; i < n - 1; i++) {
            const r = turns[i].r, from = Math.atan2(inZ[i] - cz[i], inX[i] - cx[i]);
            let turn = Math.atan2(outZ[i] - cz[i], outX[i] - cx[i]) - from;
            turn = Math.atan2(Math.sin(turn), Math.cos(turn));
            if (turns[i].s > 0 && turn < 0) turn += Math.PI * 2; else if (turns[i].s < 0 && turn > 0) turn -= Math.PI * 2;
            for (let j = 0; j < ARC; j++) { const a = from + turn * j / (ARC - 1); px[k] = cx[i] + r * Math.cos(a); pz[k++] = cz[i] + r * Math.sin(a); }
        }
        px[k] = inX[n - 1]; pz[k] = inZ[n - 1];
        let along = 0;
        for (let i = 0; i < count; i++) {
            if (i) along += Math.hypot(px[i] - px[i - 1], pz[i] - pz[i - 1]);
            if (i > 0 && i < count - 1 && (i - 1) % ARC === 0) reach[1 + (i - 1) / ARC] = along;
            const p = Math.max(0, i - 1), q = Math.min(count - 1, i + 1), tx = px[q] - px[p], tz = pz[q] - pz[p], tl = Math.hypot(tx, tz) || 1;
            for (let e = 0; e < 2; e++) {
                const v = i * 2 + e;
                position[v * 3] = px[i]; position[v * 3 + 1] = y + (e - .5) * .006; position[v * 3 + 2] = pz[i];
                normal[v * 3] = -tz / tl; normal[v * 3 + 1] = 0; normal[v * 3 + 2] = tx / tl;
                uv[v * 2] = along / .002; uv[v * 2 + 1] = e;
            }
        }
        reach[n - 1] = along;
        geometry.attributes.position.needsUpdate = geometry.attributes.normal.needsUpdate = geometry.attributes.uv.needsUpdate = true;
        return reach;
    }
    return {mesh, update};
}

// A hose from the head into the back panel, made again as the head moves: from its end on the head
// (`from`, the head parked) out along `out`, over at height `top`, into the panel at `to`; ribbed, where
// `pitch` is given, by its material's ring texture repeated along it. With `rib` ({pitch, radius,
// material}) a rib coils round it in geometry, as a CPAP hose's does round its clear wall: the same
// turns whatever its length, so the coil squeezes and stretches as the head comes and goes.
function hose(from, out, top, to, radius, material, pitch = 0, rib = null) {
    const a = new T.Vector3(), b = new T.Vector3(), mid = new T.Vector3();
    const path = new T.CatmullRomCurve3([a, b, mid, to.clone().add(new T.Vector3(0, 0, .035)), to]);
    const mesh = new T.Mesh(new T.BufferGeometry(), material); mesh.frustumCulled = false; mesh.castShadow = !material.transparent;
    const helix = rib && new T.Mesh(new T.BufferGeometry(), rib.material), coil = [];
    if (helix) { helix.frustumCulled = false; helix.castShadow = true; mesh.add(helix); }
    // Into geometry, in place once it has its buffers (the counts never change).
    const set = (target, fresh) => {
        const g = target.geometry;
        if (!g.attributes.position) { target.geometry = fresh; g.dispose(); return; }
        for (const k of ['position', 'normal']) { g.attributes[k].array.set(fresh.attributes[k].array); g.attributes[k].needsUpdate = true; }
        fresh.dispose();
    };
    let turns = 0, coilPath = null;
    function update(headAt) {
        a.copy(from).add(headAt); b.copy(a).add(out); mid.lerpVectors(b, to, .5).setY(top);
        path.needsUpdate = true;   // its cached arc lengths are stale once the points move
        set(mesh, new T.TubeGeometry(path, 64, radius, 12));
        if (pitch) material.map.repeat.x = path.getLength() / pitch;
        if (!helix) return;
        turns ||= Math.round(path.getLength() / rib.pitch);
        const steps = turns * 10, frames = path.computeFrenetFrames(steps, false);
        for (let k = 0; k <= steps; k++) {
            const turn = k / 10 * Math.PI * 2, p = (coil[k] ??= new T.Vector3());
            path.getPointAt(k / steps, p).addScaledVector(frames.normals[k], Math.cos(turn) * radius).addScaledVector(frames.binormals[k], Math.sin(turn) * radius);
        }
        coilPath ??= Object.assign(new T.CatmullRomCurve3(coil), {arcLengthDivisions: steps * 2});
        coilPath.needsUpdate = true;
        set(helix, new T.TubeGeometry(coilPath, steps, rib.radius, 6));
    }
    return {mesh, update};
}

export async function dressHydra(model) {
    model.updateMatrixWorld(true);
    const inverse = model.matrixWorld.clone().invert(), rig = new T.Group();
    rig.position.copy(model.position); rig.quaternion.copy(model.quaternion); rig.scale.copy(model.scale);
    let env = null; model.traverse(node => { env ??= node.material?.envMap ?? null; });
    // The head's printed parts (its duct and carriage) hang in the gantry's shade, where the same white read grey:
    // lit a little from within, as the CPAP hose is, so they read as the frame's white. (The loader writes
    // the names' spaces as underscores.)
    const glow = {emissive: new T.Color(.86, .85, .8), emissiveIntensity: .45};
    model.getObjectByName('Sherpa_toolhead')?.traverse(node => { if (node.isMesh && (node.material.name === 'printed_white' || node.material.userData?.finish === 'printed' && node.material.color.r > .5)) node.material = Object.assign(node.material.clone(), glow); });
    // A moving piece: its parts merged, in a group the animation offsets in the model's frame (turning
    // about pivot, where given).
    const piece = async (names, pivot = null) => {
        const offset = new T.Group(), shift = pivot && new T.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z);
        if (pivot) offset.position.copy(pivot);
        for (const name of names) {
            const node = typeof name === 'string' ? model.getObjectByName(name) : name;
            if (!node) { console.warn('Scrappy has no', name); continue; }
            const frame = new T.Group(); frame.matrixAutoUpdate = false;
            frame.matrix.multiplyMatrices(inverse, node.parent.matrixWorld);
            if (shift) frame.matrix.premultiply(shift);
            frame.add(await merged(node)); offset.add(frame); node.removeFromParent();
        }
        rig.add(offset); return offset;
    };
    // Three of the Z carriages are cast in one with their brackets at the foot of the screws: the
    // carriage, everything above height y, cut off into a mesh of its own beside it.
    const above = (name, y) => {
        const meshes = [], cut = [], v = new T.Vector3(), rel = new T.Matrix4();
        model.getObjectByName(name)?.traverse(node => { if (node.isMesh) meshes.push(node); });
        for (const mesh of meshes) {
            rel.multiplyMatrices(inverse, mesh.matrixWorld);
            const g = mesh.geometry, p = g.attributes.position, index = g.index ? g.index.array : Array.from({length: p.count}, (_, i) => i), up = [], down = [];
            for (let t = 0; t < index.length; t += 3) {
                let h = 0;
                for (let k = 0; k < 3; k++) h += v.fromBufferAttribute(p, index[t + k]).applyMatrix4(rel).y;
                (h / 3 > y ? up : down).push(index[t], index[t + 1], index[t + 2]);
            }
            const upper = new T.Mesh(g.clone().setIndex(up), mesh.material);
            upper.position.copy(mesh.position); upper.quaternion.copy(mesh.quaternion); upper.scale.copy(mesh.scale);
            mesh.geometry = g.clone().setIndex(down); mesh.parent.add(upper); upper.updateMatrixWorld(true);
            cut.push(upper);
        }
        return cut;
    };
    const cart = await piece(['MGN12_Cart']), head = await piece(['Sherpa_toolhead', 'SOLID008']), axis = await piece(['X_Axis']);
    const ys = await piece(['MGN9H_Carriage_Right_Y', 'MGN9H_Carriage_Right_Y(Mirror)']);
    const bed = await piece(['bed_plate', 'bed_sheet', 'bed_sheet_tab', 'MGN_Carriage_(1)', 'MGN_Carriage_(1)(Mirror)', 'MGN_Carriage_(2)', 'MGN_Carriage_(2)(Mirror)',
        'Z_Carriage_Left(Mirror)', 'Scrappy_Z_joints', ...above('COMPOUND003', .15), ...above('COMPOUND004', .15), ...above('COMPOUND005', .15)]);
    const pulleyA = await piece(['GT2_Timing_Pulley'], new T.Vector3(.1406, 0, .0966)), pulleyB = await piece(['GT2_Timing_Pulley(Mirror)'], new T.Vector3(-.1404, 0, .0966));
    // Each door with its hinges' leaves and their tape, top and bottom (cad/blender/scrappy.py).
    const doors = [await piece(['left_door', 'Scrappy_left_hinge_leaves', 'Scrappy_left_hinge_tape'], new T.Vector3(-HINGE.x, 0, HINGE.z)),
        await piece(['right_door', 'Scrappy_right_hinge_leaves', 'Scrappy_right_hinge_tape'], new T.Vector3(HINGE.x, 0, HINGE.z))];
    // The doors' backs lie on the frame's front, where the printed parts end too: set out 1.5 mm, so those
    // parts are behind the glass, not flickering through it.
    for (const door of doors) door.position.z += .0015;
    const hotend = mosquito(); hotend.position.copy(NOZZLE); head.add(hotend);
    // The lead screws: the model's own, their threads a glitter of broken triangles, cut off at the deck
    // over their motors and made again as T8 rods, a thread round each, turning as the bed rides them.
    for (const name of ['NEMA17_Leadscrew_300mm_(1)', 'NEMA17_Leadscrew_300mm_(1)(Mirror)', 'NEMA17_Leadscrew_300mm_(2)', 'NEMA17_Leadscrew_300mm_(2)(Mirror)']) for (const rod of above(name, .1)) rod.removeFromParent();
    const thread = stripes(8, i => i < 4 ? 205 : 120); thread.repeat.set(1, 1);
    const rod = new T.MeshStandardMaterial({color: 0xd9dade, map: thread, metalness: 1, roughness: .3, envMap: env});
    const rodGeometry = new T.CylinderGeometry(.004, .004, SCREW.top - SCREW.foot, 16, 1);
    // The thread climbs the rod: u round it and a turn up it every lead.
    const ruv = rodGeometry.attributes.uv;
    for (let i = 0; i < ruv.count; i++) ruv.setX(i, ruv.getY(i) * (SCREW.top - SCREW.foot) / SCREW.lead + ruv.getX(i));
    const screws = SCREWS.map(([x, z]) => { const m = new T.Mesh(rodGeometry, rod); m.position.set(x, (SCREW.foot + SCREW.top) / 2, z); m.castShadow = true; rig.add(m); return m; });
    // The belts, one over the other: each from the head's right clamp round its axis-end idler, its motor's
    // pulley at the front, the two idlers at the back and the far axis-end idler, to the head's left.
    const teeth = stripes(8, i => i < 4 ? 14 : 34);
    const rubber = new T.MeshStandardMaterial({map: teeth, roughness: .8, side: T.DoubleSide});
    const beltA = belt([{x: -.06, z: .0027, r: 0, on: 2}, {x: .1282, z: .0105, r: .0078, s: 1, on: 1}, {x: .1406, z: .0966, r: .0064, s: -1, on: 0},
        {x: .1406, z: -.163, r: .0064, s: -1, on: 0}, {x: -.1406, z: -.163, r: .0064, s: -1, on: 0}, {x: -.1412, z: -.0021, r: .0064, s: -1, on: 1}, {x: -.099, z: .0043, r: 0, on: 2}], .4727, rubber);
    const beltB = belt([{x: -.099, z: .0027, r: 0, on: 2}, {x: -.128, z: .0105, r: .0078, s: -1, on: 1}, {x: -.1404, z: .0966, r: .0064, s: 1, on: 0},
        {x: -.1406, z: -.163, r: .0064, s: 1, on: 0}, {x: .1406, z: -.163, r: .0064, s: 1, on: 0}, {x: .1411, z: -.0021, r: .0064, s: 1, on: 1}, {x: -.06, z: .0043, r: 0, on: 2}], .463, rubber);
    rig.add(beltA.mesh, beltB.mesh);
    // The top and the side panels black; the front doors keep their smoked glass.
    let black = null;
    for (const name of ['top_lid', 'left_plate', 'left_plate001']) model.getObjectByName(name)?.traverse(node => {
        if (!node.isMesh) return;
        black ??= Object.assign(node.material.clone(), {color: new T.Color(0x060607), opacity: 1, transparent: false, depthWrite: true, roughness: .35});
        node.material = black;
    });
    // The screen, a hair over its glass, tilted up to the room as the glass is.
    const display = screen();
    const panel = new T.Mesh(new T.PlaneGeometry(.104, .064), new T.MeshBasicMaterial({map: display.texture, toneMapped: false}));
    panel.rotation.x = -Math.PI / 4; panel.position.set(0, .0428 + .0012 * .707, .1675 + .0012 * .707); rig.add(panel);

    // The filament: where it is in the run (`fed`, a print's worth a unit) and the colours coming, each
    // change taking over at its place in the run.
    const pick = () => Math.floor(Math.random() * SILK.length);
    let fed = 0, last = pick();
    const base = SILK[last].clone(), ahead = [];
    const colourAt = (f, out) => {
        out.copy(base);
        for (const change of ahead) {
            if (f <= change.at) break;
            if (f < change.at + BLEND) return out.lerp(change.colour, (f - change.at) / BLEND);
            out.copy(change.colour);
        }
        return out;
    };
    const next = () => { let i = pick(); while (i === last) i = pick(); last = i; return SILK[i]; };
    const silk = map => new T.MeshStandardMaterial({color: 0xffffff, map, metalness: .55, roughness: .22, envMap: env});
    // The spool's winding, the colour coming off it, its sheen streaked round it so it is seen to turn.
    const winding = silk(stripes(64, () => 175 + Math.random() * 80)); winding.map.repeat.set(3, 1);
    const box = dryer(.176 + .014, winding); rig.add(box);
    // In the tube the filament's colour and sheen along it, from the dryer (u 0) to behind the printer.
    const LENGTH = 256, run = new Uint8Array(LENGTH * 4), feed = new T.DataTexture(run, LENGTH, 1);
    feed.colorSpace = T.SRGBColorSpace; feed.magFilter = feed.minFilter = T.LinearFilter;
    const glint = n => { const s = Math.sin(n * 12.9898) * 43758.5453; return .8 + .35 * (s - Math.floor(s)); };
    const colour = new T.Color(), shade = new T.Color();
    function flow() {
        for (let i = 0; i < LENGTH; i++) {
            const f = fed + INSIDE + (1 - i / (LENGTH - 1)) * TUBE, hex = colourAt(f, colour).getHex(), g = glint(Math.floor(f * 35));
            run[i * 4] = Math.min(255, (hex >> 16 & 255) * g); run[i * 4 + 1] = Math.min(255, (hex >> 8 & 255) * g); run[i * 4 + 2] = Math.min(255, (hex & 255) * g); run[i * 4 + 3] = 255;
        }
        feed.needsUpdate = true;
        winding.color.copy(colourAt(fed + INSIDE + TUBE, colour));
        box.userData.spool.rotation.x = -fed * 12.5;
    }
    flow();
    const ptfe = new T.MeshPhysicalMaterial({color: 0xf2f0ea, roughness: .2, transparent: true, opacity: .3, depthWrite: false});
    const out = box.userData.out, path = new T.CatmullRomCurve3([out, out.clone().add(new T.Vector3(0, .02, -.05)), new T.Vector3(.17, .45, -.25), new T.Vector3(.06, .55, -.2)]);
    const tube = new T.Mesh(new T.TubeGeometry(path, 40, .002, 8), ptfe); tube.castShadow = false;
    rig.add(new T.Mesh(new T.TubeGeometry(path, 120, .0009, 6), silk(feed)), tube);
    // From the head, as on the real one: the CPAP hose off the duct's inlet, white as the prints, its rib round it; the wiring
    // in black split loom off its back; the black PTFE out of the extruder's top, on from where the
    // dryer's tube comes in at the back. Each over the X axis and into the back panel, under the lid.
    const ribbed = (base, ridge) => { const t = stripes(8, i => i < 5 ? ridge : base); return new T.MeshStandardMaterial({map: t, bumpMap: t, roughness: .55}); };
    const white = new T.MeshStandardMaterial({color: new T.Color(.86, .85, .8), roughness: .72, ...glow});   // printed_white's matte (finish.js)
    const coil = {pitch: .0045, radius: .0017, material: white};
    const hoses = [hose(new T.Vector3(NOZZLE.x, .53, .068), new T.Vector3(0, .022, -.006), .571, new T.Vector3(-.105, .56, -.199), .0094, white, 0, coil),
        hose(new T.Vector3(-.062, .528, .004), new T.Vector3(0, .02, -.012), .561, new T.Vector3(-.03, .555, -.199), .0065, ribbed(10, 40), .003),
        hose(new T.Vector3(NOZZLE.x, .534, .038), new T.Vector3(0, .014, -.004), .552, path.points.at(-1), .002, new T.MeshStandardMaterial({color: 0x0e0e10, roughness: .25}))];
    for (const h of hoses) rig.add(h.mesh);

    // The Benchy, on the bed, cut off above the layer the nozzle is on (a clipping plane in the world,
    // kept on the part's own up), its layer lines showing, in the silk it is printed from.
    const boat = await benchy(), cutAt = new T.Plane(), up = new T.Vector3(), point = new T.Vector3();
    const plastic = pei({color: new T.Color(0xffffff), side: T.DoubleSide}, new T.Vector3(0, 1, 0), {bed: false, roughness: .26, layer: .0002, depth: .5});
    Object.assign(plastic, {vertexColors: true, metalness: .45, envMap: env});
    plastic.clippingPlanes = [cutAt];
    const part = new T.Mesh(boat.geometry, plastic);
    part.castShadow = true; part.visible = false; bed.add(part);
    // Each height of the print in the filament that came out there.
    const tint = () => {
        const p = boat.geometry.attributes.position, c = boat.geometry.attributes.color;
        for (let i = 0; i < p.count; i++) { colourAt(fed + p.getY(i) / boat.tall, colour); c.setXYZ(i, colour.r, colour.g, colour.b); }
        c.needsUpdate = true;
    };
    const home = () => { bed.add(part); part.position.set(BED.x, BED.top, BED.z); part.quaternion.identity(); part.scale.setScalar(1); };
    home();
    const shown = h => {
        part.updateMatrixWorld(true);
        up.set(0, 1, 0).transformDirection(part.matrixWorld);
        cutAt.setFromNormalAndCoplanarPoint(up.negate(), part.localToWorld(point.set(0, Math.max(h, 0), 0)));
        part.visible = h > 0;
    };

    // Parked, homed and printing, all from one clock; then, a click at a time, the print brought out to
    // be looked at, turning, and chucked off.
    const at = new T.Vector3(), park = new T.Vector3(0, 0, 0), xy = new T.Vector2(), rise = BED.top - NOZZLE.y, tall = boat.tall;
    const lap = (h, u) => lapAt(boat.laps, tall, h, u, xy);
    const yAxis = new T.Vector3(0, 1, 0), xAxis = new T.Vector3(1, 0, 0), turn = new T.Quaternion(), v = new T.Vector3(), spin = new T.Vector3();
    const from = new T.Vector3(), via = new T.Vector3(), to = new T.Vector3(), fromQ = new T.Quaternion();
    let state = 'idle', start = -1, then = -1, drawn = -1, fed0 = 0, touched = false, away = false;
    const icon = () => '#' + colourAt(fed, shade).getHexString();
    function place(headAt, bedDrop) {
        head.position.copy(headAt); cart.position.copy(headAt); axis.position.z = ys.position.z = headAt.z; bed.position.y = bedDrop;
        for (const h of hoses) h.update(headAt);
        // Belt A's motor on the right, B's on the left, each turned by the belt run to it from its clamp.
        pulleyA.rotation.y = -beltA.update(headAt.x, headAt.z)[2] / .0064;
        pulleyB.rotation.y = beltB.update(headAt.x, headAt.z)[2] / .0064;
        for (const screw of screws) screw.rotation.y = bedDrop / SCREW.lead * Math.PI * 2;
    }
    const swing = e => { doors[0].rotation.y = -SWING * e; doors[1].rotation.y = SWING * e; };
    place(park, 0); display.draw('idle', 0, 24, 23, icon());
    function printing(s) {
        const heat = Math.min(1, s / LEAD);
        if (s < LEAD) {
            const e = T.MathUtils.smootherstep(s, 0, LEAD), first = lap(0, 0);
            at.set(BED.x + first.x - NOZZLE.x, 0, BED.z + first.y - NOZZLE.z).multiplyScalar(e);
            place(at, -rise * e); shown(0);
            display.draw('printing', 0, 24 + 191 * heat, 23 + 37 * heat, icon());
        } else if (s < LEAD + PRINT) {
            // Up a layer every lap, a lap twelve times a second: the head a blur over the bed.
            const p = (s - LEAD) / PRINT, h = p * tall, q = lap(h, ((s - LEAD) * 12) % 1);
            at.set(BED.x + q.x - NOZZLE.x, 0, BED.z + q.y - NOZZLE.z);
            place(at, -rise - h); shown(h);
            fed = fed0 + p; flow();
            const step = Math.floor(p * 40);
            if (step !== drawn) { drawn = step; display.draw('printing', p, 215, 60, icon()); }
        } else {
            const e = T.MathUtils.smootherstep(s, LEAD + PRINT, LEAD + PRINT + PARK), q = lap(tall, 0);
            at.set(BED.x + q.x - NOZZLE.x, 0, BED.z + q.y - NOZZLE.z).multiplyScalar(1 - e);
            place(at, (-rise - tall) * (1 - e)); shown(tall + .001);
            if (fed !== fed0 + 1) { fed = fed0 + 1; flow(); }
            if (e >= 1) {
                state = 'done'; drawn = -1; display.draw('done', 1, 210, 60, icon());
                // The changes gone by forgotten, the colour now on the nozzle the base.
                while (ahead.length && ahead[0].at + BLEND <= fed) base.copy(ahead.shift().colour);
            }
        }
    }
    return {
        rig,
        // The dryer, not the printer: a pointer on it or over it picks nothing (trainui-room.js `garageHit`).
        dryer: box,
        // Frames are wanted while anything moves, and while the print is held out in front of the printer.
        get busy() { return state !== 'idle' && state !== 'done'; },
        get state() { return state; },
        // A click on the printer: print; open the doors and bring the print out; chuck it.
        press() {
            if (state === 'idle') {
                // Now and then a new colour comes off the spool partway up, and now and then before the next.
                fed0 = fed;
                if (Math.random() < .4) ahead.push({at: fed0 + .5 + Math.random() * .35, colour: next()});
                if (Math.random() < .45) ahead.push({at: fed0 + 1, colour: next()});
                tint(); state = 'printing'; start = -1; home(); shown(-1);
            } else if (state === 'done') { state = 'opening'; start = -1; }
            else if (state === 'showing') {
                // Off to either side or up, never back into the printer nor straight at the viewer.
                const aim = (Math.random() < .5 ? -1 : 1) * (.35 + Math.random() * 1.2), speed = 1.5 + Math.random();
                v.set(Math.sin(aim) * speed, 1 + Math.random() * 1.4, Math.cos(aim) * speed);
                spin.set(Math.random() - .5, Math.random() - .5, Math.random() - .5).normalize();
                from.copy(part.position); fromQ.copy(part.quaternion); state = 'throwing'; start = -1;
            }
        },
        start() { this.press(); },
        // The view gone from the printer: the print out of it chucked as soon as it is out.
        leave() {
            if (state === 'showing') this.press();
            else if (state === 'opening' || state === 'bringing' || state === 'closing') away = true;
        },
        // A drag on the print held out turns it in the hand; true while it is held.
        turnBy(dx, dy) {
            if (state !== 'showing') return false;
            touched = true;
            part.quaternion.premultiply(turn.setFromAxisAngle(yAxis, dx * .012)).premultiply(turn.setFromAxisAngle(xAxis, dy * .012));
            return true;
        },
        tick(now) {
            if (state === 'idle' || state === 'done') return;
            if (start < 0) start = then = now;
            const s = (now - start) / 1000, dt = Math.min(.1, (now - then) / 1000);
            then = now;
            if (state === 'printing') return printing(s);
            // Out, the print turns slowly until it is taken hold of.
            if (state === 'bringing' || state === 'closing' || state === 'showing') {
                if (!touched) part.quaternion.premultiply(turn.setFromAxisAngle(yAxis, dt * .9));
            }
            if (state === 'opening') {
                swing(T.MathUtils.smootherstep(s, 0, OPEN));
                if (s >= OPEN) {
                    rig.attach(part); from.copy(part.position); plastic.clippingPlanes = [];
                    via.set(from.x, from.y + .03, .16); to.copy(SHOW);
                    touched = false; state = 'bringing'; start = then = now;
                }
            } else if (state === 'bringing') {
                // Up off the bed and out between the open doors, grown once clear of them so it reads.
                const e = T.MathUtils.smootherstep(s, 0, BRING), o = 1 - e;
                part.position.copy(from).multiplyScalar(o * o).addScaledVector(via, 2 * o * e).addScaledVector(to, e * e);
                part.scale.setScalar(1 + (SHOW_SCALE - 1) * T.MathUtils.smoothstep(part.position.z, .17, .38));
                if (s >= BRING) { state = 'closing'; start = then = now; }
            } else if (state === 'closing') {
                swing(1 - T.MathUtils.smootherstep(s, 0, CLOSE));
                if (s >= CLOSE) { swing(0); state = 'showing'; if (away) { away = false; this.press(); } }
            } else if (state === 'throwing') {
                // Chucked: off the way it was thrown, falling, tumbling, gone.
                part.position.copy(from).addScaledVector(v, s).y -= 4.9 * s * s;
                part.quaternion.copy(fromQ).premultiply(turn.setFromAxisAngle(spin, s * 14));
                if (s >= THROW) { state = 'idle'; home(); plastic.clippingPlanes = [cutAt]; shown(-1); display.draw('idle', 0, 24, 23, icon()); }
            }
        }
    };
}
