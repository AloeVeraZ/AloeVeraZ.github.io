// The one door design, in the room's back wall to the garage (trainui-room.js) and in the garage's back
// wall to the room (garage.js): a walnut door of stiles and rails round four raised and bevelled panels,
// a long brass plate and lever at the height a hand finds it, in a white painted moulding (a flat casing
// with its back band and inner bead, a head with a cornice over it, plinth blocks at its feet). It is hung
// on its right edge and opens away into nothing but white. Built with its opening's foot in the middle at
// the origin and the wall's face at z = 0; `open(k)` swings it, 0 shut to 1 open; `casing` is what is
// outlined under the pointer, `box()` what a click picks once the door is placed.
import * as T from 'three';

// Walnut: a warm brown with long dark grain, and the same wood turned for the rails.
let walnut = null;
function wood() {
    if (walnut) return walnut;
    const c = Object.assign(document.createElement('canvas'), {width: 256, height: 1024}), g = c.getContext('2d');
    let seed = 2207; const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    g.fillStyle = '#6e4226'; g.fillRect(0, 0, 256, 1024);
    for (let i = 0; i < 90; i++) {
        g.strokeStyle = `rgba(${rand() < .6 ? '38,20,10' : '150,98,60'},${.12 + rand() * .22})`; g.lineWidth = .6 + rand() * 2.4;
        const x = rand() * 256; g.beginPath();
        for (let y = 0; y <= 1024; y += 16) g.lineTo(x + Math.sin(y * .006 + i) * 6 + Math.sin(y * .021 + i * 3) * 2, y);
        g.stroke();
    }
    const along = new T.CanvasTexture(c); along.colorSpace = T.SRGBColorSpace; along.anisotropy = 8;
    const across = along.clone(); across.center.set(.5, .5); across.rotation = Math.PI / 2;
    walnut = {along: new T.MeshStandardMaterial({map: along, roughness: .42}), across: new T.MeshStandardMaterial({map: across, roughness: .42})};
    return walnut;
}

export function door({width, height, thick, lamp = 3.2, glow = 14}) {
    const group = new T.Group(), s = height / 2.04;
    const add = (geometry, material, x, y, z, parent = group, shadow = true) => {
        const mesh = new T.Mesh(geometry, material); mesh.position.set(x, y, z);
        mesh.castShadow = shadow; mesh.receiveShadow = true; parent.add(mesh); return mesh;
    };
    const paint = new T.MeshStandardMaterial({color: 0xf4f2ec, roughness: .45});
    const w = width, h = height, half = w / 2;
    // The moulding: each leg a flat casing, a back band on its outer edge and a bead along the opening,
    // standing on a plinth block; over them the head, its back band, and a cornice over all.
    const casing = [], C = .075 * s, B = .018 * s, P = C + B + .012 * s;
    const part = (...a) => { const m = add(...a, group, false); casing.push(m); return m; };
    for (const side of [-1, 1]) {
        part(new T.BoxGeometry(C, h + C, .016), paint, side * (half + C / 2), (h + C) / 2, .008);
        part(new T.BoxGeometry(B, h + C + B, .028), paint, side * (half + C + B / 2), (h + C + B) / 2, .014);
        part(new T.CylinderGeometry(.006, .006, h, 10), paint, side * (half + .006), h / 2, .016);
        part(new T.BoxGeometry(P, .16 * s, .032), paint, side * (half + P / 2 - .004), .08 * s, .016);
    }
    part(new T.BoxGeometry(w + 2 * C, C, .016), paint, 0, h + C / 2, .008);
    part(new T.BoxGeometry(w + 2 * (C + B), B, .028), paint, 0, h + C + B / 2, .014);
    part(new T.BoxGeometry(w + 2 * (C + B) + .04 * s, .022 * s, .046), paint, 0, h + C + B + .011 * s, .023);
    part(new T.BoxGeometry(w + 2 * (C + B) + .02 * s, .012 * s, .036), paint, 0, h + C + B + .028 * s, .018);
    // The jambs lining the wall's thickness, and a stop bead the door shuts against.
    for (const [jw, jh, x, y] of [[.012, h, -half + .006, h / 2], [.012, h, half - .006, h / 2], [w, .012, 0, h - .006]])
        add(new T.BoxGeometry(jw, jh, thick), paint, x, y, -thick / 2, group, false);
    for (const [jw, jh, x, y] of [[.014, h, -half + .019, h / 2], [.014, h, half - .019, h / 2], [w - .052, .014, 0, h - .019]])
        add(new T.BoxGeometry(jw, jh, .014), paint, x, y, -.058, group, false);
    // Beyond it white, all of it: a white room the light comes from, and its light through as it opens.
    const white = new T.Mesh(new T.BoxGeometry(w + .6, h + .6, 1.2), new T.MeshBasicMaterial({color: 0xffffff, toneMapped: false, side: T.BackSide}));
    white.position.set(0, h / 2, -thick - .6); group.add(white);
    const shine = new T.SpotLight(0xfff8ee, 0, 4.5, 1.0, .8, 1.2);
    shine.position.set(0, h * .62, -thick - .1); shine.target.position.set(-.4, 0, 1.4);
    group.add(shine, shine.target);

    // The leaf on its hinge at the opening's right edge, its face just behind the casing.
    const hinge = new T.Group(); hinge.position.set(half - .004, 0, -.03); group.add(hinge);
    const leaf = new T.Group(); hinge.add(leaf);
    const {along, across} = wood();
    const lw = w - .008, lh = h - .006, D = .04, L = x => -lw + x;
    const stile = lw * .16, mid = lw * .1, top = lh * .075, lock = lh * .1, foot = lh * .14, lockY = lh * .46;
    for (const x of [stile / 2, lw - stile / 2]) add(new T.BoxGeometry(stile, lh, D), along, L(x), lh / 2 + .003, 0, leaf);
    for (const [y, rh] of [[lh - top / 2, top], [lockY, lock], [foot / 2, foot]]) add(new T.BoxGeometry(lw - 2 * stile, rh, D), across, L(lw / 2), y + .003, 0, leaf);
    // The panels: two columns either side of a muntin, tall over the lock rail and short under it, each a
    // field raised and bevelled toward the frame, a fine bead round it.
    const pw = (lw - 2 * stile - mid) / 2;
    for (const [y0, y1] of [[lockY + lock / 2, lh - top], [foot, lockY - lock / 2]]) {
        add(new T.BoxGeometry(mid, y1 - y0, D), along, L(lw / 2), (y0 + y1) / 2 + .003, 0, leaf);
        for (const cx of [stile + pw / 2, lw - stile - pw / 2]) {
            const ph = y1 - y0, x = L(cx), y = (y0 + y1) / 2 + .003;
            add(new T.BoxGeometry(pw, ph, .018), along, x, y, 0, leaf);
            const field = new T.CylinderGeometry(Math.SQRT1_2 * .82, Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4).rotateX(Math.PI / 2);
            field.scale(pw - .012, ph - .012, .012); field.computeVertexNormals();
            add(field, along, x, y, .015, leaf);
            for (const [bw, bh, bx, by] of [[pw, .006, 0, ph / 2 - .003], [pw, .006, 0, -ph / 2 + .003], [.006, ph, pw / 2 - .003, 0], [.006, ph, -pw / 2 + .003, 0]])
                add(new T.BoxGeometry(bw, bh, .006), across, x + bx, y + by, D / 2, leaf, false);
        }
    }
    // The handle at a hand's height on the lock stile, away from the hinge: a long brass plate, a lever on
    // its rose turned toward the hinge, a keyhole under it.
    const brass = new T.MeshStandardMaterial({color: 0xc29a55, roughness: .28, metalness: 1});
    const dark = new T.MeshStandardMaterial({color: 0x161210, roughness: .6});
    const hx = L(stile / 2 + .004), hy = h * .47;
    add(new T.BoxGeometry(.04 * s + .004, .22 * s, .005), brass, hx, hy - .03 * s, D / 2 + .0025, leaf, false);
    add(new T.CylinderGeometry(.016, .018, .012, 24).rotateX(Math.PI / 2), brass, hx, hy, D / 2 + .011, leaf, false);
    add(new T.CylinderGeometry(.008, .008, .04, 12).rotateX(Math.PI / 2), brass, hx, hy, D / 2 + .03, leaf, false);
    const lever = add(new T.CylinderGeometry(.008, .008, .12 * s, 16).rotateZ(Math.PI / 2), brass, hx + .06 * s, hy, D / 2 + .05, leaf, false);
    add(new T.SphereGeometry(.0095, 16, 10), brass, .06 * s, 0, 0, lever, false);
    add(new T.CylinderGeometry(.006, .006, .004, 12).rotateX(Math.PI / 2), dark, hx, hy - .11 * s, D / 2 + .006, leaf, false);
    add(new T.BoxGeometry(.004, .012, .004), dark, hx, hy - .118 * s, D / 2 + .006, leaf, false);

    // A downlight over it, its light falling down the panels so they read.
    if (lamp) {
        const down = new T.SpotLight(0xffd6a0, lamp, 2.6 / s, .7, .7, 1.4);
        down.position.set(0, h + .2, .35); down.target.position.set(0, h * .4, 0);
        group.add(down, down.target);
    }
    const open = k => {
        const e = k * k * (3 - 2 * k);
        hinge.rotation.y = -e * T.MathUtils.degToRad(105);
        shine.intensity = e * glow;
    };
    const box = () => { const b = new T.Box3(); for (const m of casing) b.expandByObject(m); return b.expandByObject(leaf); };
    return {group, casing, leaf, open, box, middle: new T.Vector3(0, h * .55, 0)};
}
