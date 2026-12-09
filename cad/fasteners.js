import * as T from 'three';
import { mergeGeometries } from './vendor/utils/BufferGeometryUtils.js';

// The CAD exports draw their screws and nuts in a few dozen facets: close in on a pod's axle screws
// backing out and they read as rough polygons. Each fastener is drawn again here, finely, in its own
// mesh's frame and at its own size as measured from that mesh: a socket or button head (64 sides, its
// hex socket cut in), a threaded shank, or a hex nut round its bore. Its part keeps its name, box and
// joints; only what is drawn changes. Recognised by the part numbers and names the CADs use.
const SOCKET = /^2800-|socket head|SHCS|91290A/i, BUTTON = /^2802-|button head|cup head|ISO 7380/i, NUT = /^2812-|locknut|lock nut/i;
const SIDES = 64;

export function refineFasteners(batches) {
    const done = new Map();
    for (const batch of batches.values()) {
        const name = batch.pieces[0]?.part.name || '';
        const kind = NUT.test(name) ? 'nut' : SOCKET.test(name) ? 'socket' : BUTTON.test(name) ? 'button' : null;
        if (!kind || batch.pieces.some(p => p.shell || p.wiring)) continue;
        if (!done.has(batch.geometry)) done.set(batch.geometry, refine(batch.geometry, kind));
        const fine = done.get(batch.geometry);
        if (fine) batch.geometry = fine;
    }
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
        // Its bore the thread's size: about 0.42 of the hex across its flats.
        fine = nut(far, .42 * far * Math.sqrt(3) / 2, length);
        fine.applyMatrix4(new T.Matrix4().makeRotationY(-corner));
        start = middle.clone().addScaledVector(axis, -length / 2);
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
    fine.applyMatrix4(frame);
    fine.translate(start.x, start.y, start.z);
    return fine;
}

// A screw standing up its Y axis, the underside of its head at 0: its head `tall` high and `head` out,
// its shank `shank` long and `tip` out, threaded at the M-series pitch (0.175 of its size), chamfered
// at the end; its hex socket cut down into the head.
function screw(kind, head, tip, tall, shank) {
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

// A hex nut on its Y axis from 0 to `tall`, `corner` out to its corners, a `bore` hole through, its
// faces chamfered.
function nut(corner, bore, tall) {
    const shape = new T.Shape();
    for (let n = 0; n <= 6; n++) shape[n ? 'lineTo' : 'moveTo'](corner * Math.cos(n * Math.PI / 3), corner * Math.sin(n * Math.PI / 3));
    shape.holes.push(new T.Path().absarc(0, 0, bore, 0, Math.PI * 2, true));
    const bevel = Math.min(corner * .08, tall / 4);
    const g = new T.ExtrudeGeometry(shape, {depth: tall - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * .6, bevelSegments: 2, curveSegments: SIDES / 2});
    g.translate(0, 0, bevel).rotateX(-Math.PI / 2).deleteAttribute('uv');
    return g;   // ExtrudeGeometry is already non-indexed
}
