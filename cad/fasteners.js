import * as T from 'three';
import { mergeGeometries } from './vendor/utils/BufferGeometryUtils.js';

// The CAD exports draw their screws and nuts in a few dozen facets: close in on a pod's axle screws
// backing out and they read as rough polygons. Each fastener is drawn again here, finely, in its own
// mesh's frame and at its own size as measured from that mesh: a socket or button head (64 sides, its
// hex socket cut in), a threaded shank, or a hex nut round its bore. Its part keeps its name, box and
// joints; only what is drawn changes (a lock nut's nylon ring adds a batch). Recognised by the part
// numbers and names the CADs use.
const SOCKET = /^2800-|socket head|SHCS|91290A/i, BUTTON = /^2802-|button head|cup head|ISO 7380/i, NUT = /^2812-|locknut|lock nut/i;
const SIDES = 64;

// A lock nut's nylon ring: white nylon, one material for every nut.
const NYLON = new T.MeshStandardMaterial({color: 0xeeebe3, roughness: .55, metalness: 0});
NYLON.userData = {finish: 'plastic'};

export function refineFasteners(batches) {
    const done = new Map(), rings = new Map();
    for (const batch of batches.values()) {
        const name = batch.pieces[0]?.part.name || '';
        const kind = NUT.test(name) ? 'nut' : SOCKET.test(name) ? 'socket' : BUTTON.test(name) ? 'button' : null;
        if (!kind || batch.pieces.some(p => p.shell || p.wiring)) continue;
        if (!done.has(batch.geometry)) done.set(batch.geometry, refine(batch.geometry, kind));
        const fine = done.get(batch.geometry);
        if (!fine) continue;
        batch.geometry = fine;
        // Its nylon ring rides on the same parts, a copy of each piece, all of a size in one batch.
        const insert = fine.userData.insert;
        if (insert) (rings.get(insert) ?? rings.set(insert, {geometry: insert, material: NYLON, pieces: []}).get(insert)).pieces.push(...batch.pieces.map(p => ({...p})));
    }
    for (const ring of rings.values()) batches.set(ring.geometry.uuid, ring);
}

// The mesh measured in its own frame: its axis is the one of its three extents that differs from the
// other two (a head or a hex is as wide one way as the other), the head at the end that reaches out
// furthest from that axis. Null for anything that doesn't measure up as a fastener.
function refine(geometry, kind) {
    const position = geometry.attributes.position, box = new T.Box3().setFromBufferAttribute(position);
    const size = box.getSize(new T.Vector3()).toArray(), middle = box.getCenter(new T.Vector3());
    const odd = ([a, b]) => Math.abs(size[a] - size[b]) / Math.max(size[a], size[b]);
    const [i, j, k] = [[0, 1, 2], [0, 2, 1], [1, 2, 0]].sort((a, b) => odd(a) - odd(b))[0], length = size[k], v = new T.Vector3();
    if (!(length > 0) || odd([i, j]) > .2) return null;
    // Out from the axis at each end, and the corner furthest out (a nut's hex lines up on it).
    let low = 0, high = 0, far = 0, corner = 0;
    const reach = [];
    for (let n = 0; n < position.count; n++) {
        v.fromBufferAttribute(position, n);
        const a = v.getComponent(i) - middle.getComponent(i), b = v.getComponent(j) - middle.getComponent(j), r = Math.hypot(a, b), t = (v.getComponent(k) - box.min.getComponent(k)) / length;
        reach.push([r, t]);
        if (t < .15) low = Math.max(low, r);
        if (t > .85) high = Math.max(high, r);
        if (r > far) { far = r; corner = Math.atan2(b, a); }
    }
    const up = high >= low, head = Math.max(low, high), tip = Math.min(low, high);
    // Y along the axis toward the head (a nut either way), X along the mesh's first cross axis.
    const axis = new T.Vector3().setComponent(k, up ? 1 : -1), across = new T.Vector3().setComponent(i, 1);
    const frame = new T.Matrix4().makeBasis(across, axis, across.clone().cross(axis));
    let fine, start;
    if (kind === 'nut') {
        // Its bore the thread's size, the bolt's own: about 0.58 of the hex across its flats (M4 in 7 mm).
        // Its hex is the end that reaches out (Y), its collar the other: turned end for end, hex at 0.
        fine = nut(far, .58 * far * Math.sqrt(3) / 2, length);
        const turn = new T.Matrix4().makeRotationY(-corner).multiply(new T.Matrix4().makeRotationX(Math.PI));
        for (const g of [fine, fine.userData.insert]) g.applyMatrix4(turn);
        start = middle.clone().addScaledVector(axis, length / 2);
    } else {
        if (head < tip * 1.2) return null;
        // The head as tall as its widest part reaches along the axis from its end.
        const split = (head + tip) / 2;
        let tall = 0;
        for (const [r, t] of reach) if (r > split) tall = Math.max(tall, up ? 1 - t : t);
        tall = Math.min(length * .9, Math.max(tall * length, head * (kind === 'socket' ? .9 : .5)));
        fine = screw(kind, head, tip, tall, length - tall);
        // Its frame starts under its head.
        start = middle.clone().setComponent(k, up ? box.max.getComponent(k) : box.min.getComponent(k)).addScaledVector(axis, -tall);
    }
    for (const g of [fine, fine.userData.insert]) if (g) g.applyMatrix4(frame).translate(start.x, start.y, start.z);
    return fine;
}

// A screw standing up its Y axis, the underside of its head at 0: its head `tall` high and `head` out,
// its shank `shank` long and `tip` out, threaded at the M-series pitch (0.175 of its size), chamfered
// at the end; its hex socket cut down into the head.
export function screw(kind, head, tip, tall, shank) {
    const pitch = tip * 2 * .175, root = tip - .6 * pitch, edge = head * .08, p = [];
    p.push([0, -shank], [root, -shank], [tip, -shank + pitch * .6]);
    for (let y = -shank + pitch; y < -pitch * .6; y += pitch) p.push([root, y], [tip, y + pitch / 2]);
    p.push([tip, -tip * .1], [tip * 1.1, 0], [head - edge * .5, 0], [head, edge * .5]);
    let top;
    if (kind === 'socket') {
        p.push([head, tall - edge], [head - edge, tall]);
        top = head - edge;
    } else {
        // A low dome from a short skirt to a flat round the socket.
        top = head * .55;
        for (let s = 1; s <= 16; s++) { const a = s / 16 * Math.PI / 2; p.push([top + (head - top) * Math.cos(a), tall * (.15 + .85 * Math.sin(a))]); }
    }
    const lathe = new T.LatheGeometry(p.map(([r, y]) => new T.Vector2(r, y)), SIDES).toNonIndexed();
    lathe.deleteAttribute('uv');
    const flats = (kind === 'socket' ? .43 : .33) * head * 2, depth = tall * (kind === 'socket' ? .55 : .5);
    return mergeGeometries([lathe, recess(top, flats, depth, tall)]);
}

// The flat top of a head, `top` out, at `y`, with a hex socket `flats` across and `depth` deep cut into it.
function recess(top, flats, depth, y) {
    const corner = flats / Math.sqrt(3), hex = [...Array(6)].map((_, n) => new T.Vector2(corner * Math.cos(n * Math.PI / 3), corner * Math.sin(n * Math.PI / 3)));
    const face = new T.Shape().absarc(0, 0, top, 0, Math.PI * 2, false);
    face.holes.push(new T.Path(hex.slice().reverse()));
    const lid = new T.ShapeGeometry(face, SIDES / 4).rotateX(-Math.PI / 2).translate(0, y, 0).toNonIndexed();
    const floor = new T.ShapeGeometry(new T.Shape(hex), 1).rotateX(-Math.PI / 2).translate(0, y - depth, 0).toNonIndexed();
    // The socket's six walls, wound to face in.
    const walls = [];
    for (let n = 0; n < 6; n++) {
        const a = hex[n], b = hex[(n + 1) % 6];
        walls.push(a.x, y, -a.y, b.x, y, -b.y, b.x, y - depth, -b.y, a.x, y, -a.y, b.x, y - depth, -b.y, a.x, y - depth, -a.y);
    }
    const sides = new T.BufferGeometry();
    sides.setAttribute('position', new T.Float32BufferAttribute(walls, 3));
    sides.computeVertexNormals();
    for (const g of [lid, floor]) g.deleteAttribute('uv');
    return mergeGeometries([lid, floor, sides]);
}

// A nylon-insert lock nut on its Y axis from 0 to `tall`, as they are made: a hex `corner` out to its
// corners, chamfered at 30 degrees top and bottom so each face ends in the arc a real nut's does, under a
// round collar crimped over the nylon ring, the threaded `bore` through it. The steel is returned, the
// nylon ring that shows inside the crimp as its `userData.insert` (drawn in a batch of its own).
const AROUND = 36;
function nut(corner, bore, tall) {
    const flat = corner * Math.sqrt(3) / 2, face = flat * .92, hexTall = tall * .68, slope = Math.tan(Math.PI / 6);
    const chamfer = (corner - face) * slope;
    // Out to the hex at angle `a` (its corners at multiples of 60 degrees), cut back by the chamfer cones.
    const hex = a => flat / Math.cos(((a % (Math.PI / 3)) + Math.PI / 3) % (Math.PI / 3) - Math.PI / 6);
    const cut = y => a => Math.min(hex(a), face + Math.min(y, hexTall - y) / slope);
    const round = r => () => r;
    const collar = flat * .84, lip = bore + (collar - bore) * .6, seat = tall * .94;
    // Round the section, from the crimp's inner edge out over the collar, down the hex and in under it
    // to the bore, and up the bore to where the nylon sits.
    const steel = [[round(lip), seat], [round(lip), tall], [round(collar * .86), tall], [round(collar * .97), tall * .96], [round(collar), tall * .86],
        [round(collar), hexTall], [cut(hexTall), hexTall], [cut(hexTall - chamfer), hexTall - chamfer], [cut(chamfer), chamfer], [cut(0), 0],
        [round(bore), 0], [round(bore), seat]];
    const geometry = mergeGeometries(steel.slice(1).map((to, n) => band(steel[n], to)));
    geometry.userData.insert = band([round(bore), seat], [round(lip), seat]);
    return geometry;
}
// The surface swept round the Y axis between two rings of the section, each `[radius at angle, y]`.
function band([r0, y0], [r1, y1]) {
    const p = [], index = [];
    for (let n = 0; n <= AROUND; n++) {
        const a = n / AROUND * Math.PI * 2;
        p.push(r0(a) * Math.cos(a), y0, -r0(a) * Math.sin(a), r1(a) * Math.cos(a), y1, -r1(a) * Math.sin(a));
        if (n < AROUND) index.push(2 * n, 2 * n + 1, 2 * n + 3, 2 * n, 2 * n + 3, 2 * n + 2);
    }
    // Smooth round its turn, sharp where one band meets the next.
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return g.toNonIndexed();
}
