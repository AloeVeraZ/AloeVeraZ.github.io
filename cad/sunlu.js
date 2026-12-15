import * as T from 'three';

// SUNLU dryer and reusable reel. Geometry in millimetres, groups in scene metres,
// +Z facing the room. Keep the reel a separate node so the printer can drive it.
const TAU = 2 * Math.PI;
const plastic = (color, envMap, roughness = .46) =>
    new T.MeshStandardMaterial({color, roughness, envMap, envMapIntensity: .55});

function add(parent, shape, material, x = 0, y = 0, z = 0) {
    const mesh = new T.Mesh(shape, material);
    mesh.scale.setScalar(.001);
    mesh.position.set(x / 1000, y / 1000, z / 1000);
    mesh.receiveShadow = mesh.castShadow = !material.transparent;
    parent.add(mesh);
    return mesh;
}

function texture(width, height, draw) {
    const canvas = Object.assign(document.createElement('canvas'), {width, height});
    draw(canvas.getContext('2d'));
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
}

// Surface detail on the grey moulded faces. True openings are cut in the flange below.
// Submillimetre recesses share a mipmapped colour and height map.
function reelFace() {
    return texture(1024, 1024, c => {
        c.translate(512, 512);
        c.scale(5, 5);
        c.fillStyle = '#565965';
        c.fillRect(-103, -103, 206, 206);
        c.lineWidth = .21;
        for (let r = 31; r < 41; r += .51) {
            c.strokeStyle = '#363948';
            c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke();
        }
        for (let sector = 0; sector < 3; sector++) {
            c.save();
            c.rotate(TAU * sector / 3);
            for (let r = 44; r <= 93; r += 3.15) {
                const n = Math.floor(1.18 * r / 3.15);
                for (let i = 0; i < n; i++) {
                    const a = .46 + 1.18 * i / n, x = r * Math.cos(a), y = r * Math.sin(a);
                    c.fillStyle = '#82858f';
                    c.beginPath(); c.arc(x, y + .16, .9, 0, TAU); c.fill();
                    c.fillStyle = '#262934';
                    c.beginPath(); c.arc(x, y, .84, 0, TAU); c.fill();
                }
            }
            c.rotate(-.35);
            c.fillStyle = '#252830';
            c.font = '2px sans-serif';
            for (let j = 0; j < 5; j++) {
                c.fillText((j + 1) * 200 + 'g', 43 + j * 9, -1.6);
                c.fillRect(46 + j * 9, -1.4, .18, 1.1);
            }
            c.restore();
        }
    });
}

function cheek() {
    const plate = new T.Shape().absarc(0, 0, 100, 0, TAU);
    plate.holes.push(new T.Path().absarc(0, 0, 29, 0, TAU, true));
    // Round-ended inspection windows and paired end-of-filament tie slots.
    for (let i = 0; i < 3; i++) {
        const a = TAU * i / 3;
        const xy = (x, y) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
        const cut = new T.Path();
        cut.moveTo(...xy(43, -11));
        cut.quadraticCurveTo(...xy(43, -15), ...xy(47, -16));
        cut.lineTo(...xy(78, -27));
        cut.quadraticCurveTo(...xy(84, -29), ...xy(85, -23));
        cut.quadraticCurveTo(...xy(91, 0), ...xy(85, 23));
        cut.quadraticCurveTo(...xy(84, 29), ...xy(78, 27));
        cut.lineTo(...xy(47, 16));
        cut.quadraticCurveTo(...xy(43, 15), ...xy(43, 11));
        cut.closePath();
        plate.holes.push(cut);
        for (const side of [-1, 1]) {
            const slot = new T.Path(), b = a + side * .22;
            slot.absarc(94 * Math.cos(b) - 2 * Math.sin(b), 94 * Math.sin(b) + 2 * Math.cos(b), 1.65, b, b + Math.PI);
            slot.absarc(94 * Math.cos(b) + 2 * Math.sin(b), 94 * Math.sin(b) - 2 * Math.cos(b), 1.65, b + Math.PI, b + TAU);
            slot.closePath();
            plate.holes.push(slot);
        }
    }
    const g = new T.ExtrudeGeometry(plate, {depth: 2.4, bevelThickness: .28, bevelSize: .28, bevelSegments: 2, curveSegments: 24});
    const {uv, position} = g.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, .5 + position.getX(i) / 204.8, .5 + position.getY(i) / 204.8);
    return g.translate(0, 0, -1.2).rotateY(Math.PI / 2);
}

// Turn a cross section about X. Real rounded strands catch narrow specular highlights
// across the width of the reel and through the side windows, without one draw per strand.
function revolve(profile) {
    return new T.LatheGeometry(profile.map(([r, x]) => new T.Vector2(r, x)), 80).rotateZ(-Math.PI / 2);
}

export function filamentSpool(winding = plastic(0xffbb0d, null, .31)) {
    const spool = new T.Group(), rim = plastic(0x373946, winding.envMap);
    spool.name = 'SUNLU reusable reel';
    const map = reelFace(), face = new T.MeshStandardMaterial({map, bumpMap: map, bumpScale: .0003, roughness: .47, envMap: winding.envMap});
    const plate = cheek();
    for (const side of [-1, 1]) add(spool, plate, [face, rim], 31.6 * side);
    add(spool, revolve([[29, -33], [34, -33], [34, 33], [29, 33], [29, -33]]), rim);

    const profile = [];
    for (let j = 0; j < 32; j++) {
        const r = 34 + 1.75 * j;
        profile.push([r, -29.2], [r + .44, -29.95], [r + .88, -30.1], [r + 1.31, -29.95]);
    }
    const sideFace = profile.map(([r, x]) => [r, -x]).reverse();
    for (let i = 0; i < 34; i++) {
        const x = (i - 17) * 1.75;
        profile.push([90, x], [90.63, x + .32], [90.84, x + .88], [90.63, x + 1.43]);
    }
    profile.push([90, 29.75], ...sideFace);
    add(spool, revolve(profile), winding);
    return spool;
}

function panel(width, height, radius, depth, bevel = .4, top = radius) {
    const a = width / 2 - bevel, b = height / 2 - bevel, r = radius - bevel, t = top - bevel;
    const s = new T.Shape();
    s.moveTo(-a + r, -b); s.lineTo(a - r, -b);
    s.quadraticCurveTo(a, -b, a, -b + r); s.lineTo(a, b - t);
    s.quadraticCurveTo(a, b, a - t, b); s.lineTo(-a + t, b);
    s.quadraticCurveTo(-a, b, -a, b - t); s.lineTo(-a, -b + r);
    s.quadraticCurveTo(-a, -b, -a + r, -b);
    return new T.ExtrudeGeometry(s, {depth: depth - 2 * bevel, bevelSize: bevel, bevelThickness: bevel,
        bevelSegments: 4, curveSegments: 9}).translate(0, 0, -depth / 2 + bevel);
}

function display() {
    const map = texture(320, 400, c => {
        const blue = c.createLinearGradient(0, 0, 0, 400);
        blue.addColorStop(0, '#0272bd'); blue.addColorStop(.35, '#29bbff'); blue.addColorStop(1, '#058ae5');
        c.fillStyle = blue; c.fillRect(0, 0, 320, 400);
        c.fillStyle = '#071426'; c.font = 'bold 64px sans-serif';
        c.fillText('SV', 19, 83); c.fillText('°C', 220, 83);
        for (const x of [48, 177]) {
            c.save(); c.translate(x, 151);
            for (let i = 0; i < 3; i++) {
                c.save(); c.translate(0, i * 91);
                c.fill(new Path2D('M2 0 L13 -10 H81 L92 0 L81 10 H13 Z')); c.restore();
            }
            c.fill(new Path2D('M0 3 L18 17 V75 L0 88 Z M94 94 L76 107 V166 L94 179 Z'));
            c.restore();
        }
    });
    return new T.MeshBasicMaterial({map, toneMapped: false});
}

function badge() {
    const map = texture(1024, 280, c => {
        const marks = new Path2D('M183 31H62Q26 31 26 69V98Q26 133 62 133H142Q175 133 175 171V201Q175 238 138 238H24 M228 30V200Q228 238 264 238H342Q378 238 378 200V30 M432 238V68Q432 31 468 31H546Q582 31 582 68V238 M636 30V201Q636 238 674 238H786 M833 30V200Q833 238 870 238H945Q982 238 982 200V30');
        c.lineWidth = 31;
        for (const [dy, colour] of [[6, '#87878a'], [-5, '#09090e'], [0, '#202024']]) {
            c.save(); c.translate(0, dy); c.strokeStyle = colour; c.stroke(marks); c.restore();
        }
    });
    return new T.MeshStandardMaterial({map, alphaTest: .4, roughness: .6});
}

export function dryer(winding = plastic(0xffbb0d, null, .31)) {
    const group = new T.Group(), env = winding.envMap;
    const graphite = plastic(0x343438, env), seam = plastic(0x17171b, env), button = plastic(0x242427, env, .34);
    group.name = 'SUNLU filament dryer';
    const spool = filamentSpool(winding);
    spool.position.y = .128; group.add(spool);
    group.userData.spool = spool;

    // Case, gasket and matching circular mouldings on both sides of the base.
    add(group, panel(220, 124, 20, 94, 3.5, 4), graphite, 0, 65).rotation.y = Math.PI / 2;
    add(group, panel(220, 3, 1, 94, .5), seam, 0, 126.5).rotation.y = Math.PI / 2;
    const sidePanel = new T.Shape().absarc(0, 0, 104, Math.PI, TAU);
    sidePanel.closePath();
    const moulding = new T.ExtrudeGeometry(sidePanel, {depth: 2, bevelThickness: .65, bevelSize: .65, bevelSegments: 3, curveSegments: 48});
    const logo = badge(), foot = new T.CylinderGeometry(6, 6, 3, 20);
    for (const side of [-1, 1]) {
        add(group, moulding, graphite, side * 47, 125.5).rotation.y = side * Math.PI / 2;
        add(group, new T.PlaneGeometry(114, 31), logo, side * 49.75, 85).rotation.y = side * Math.PI / 2;
        for (const z of [-78, 78]) add(group, foot, seam, side * 32, 1.5, z);
    }
    add(group, panel(65, 80, 6, 3, 1), button, 0, 52, 110);
    add(group, new T.PlaneGeometry(46, 46), display(), 0, 62, 111.6);
    for (const x of [-14, 14]) {
        add(group, new T.CylinderGeometry(8, 8, 1, 32).rotateX(Math.PI / 2), seam, x, 26, 112);
        add(group, new T.CylinderGeometry(6.7, 7.1, 1.7, 32).rotateX(Math.PI / 2), graphite, x, 26, 113);
    }

    // Smoke-tinted clear polycarbonate. Grazing views catch much more reflection
    // than face-on views, without another full-scene transmission render.
    const shell = new T.MeshPhysicalMaterial({color: 0xd5e0ec, envMap: env, envMapIntensity: 1.4, roughness: .085,
        transparent: true, depthWrite: false, opacity: .085, specularIntensity: 1, side: T.DoubleSide});
    shell.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
            float grazing = 1.0 - abs(dot(normalize(vViewPosition), normal));
            diffuseColor.a = min(.85, diffuseColor.a + .78 * pow(grazing, 4.0));
            #include <opaque_fragment>`);
    };
    const lid = add(group, panel(219, 118, 3, 93, 2.7, 31), shell, 0, 187);
    lid.rotation.y = Math.PI / 2;
    const bead = new T.TubeGeometry(new T.CatmullRomCurve3([
        [-109, 128], [-109, 197], [-106, 228], [-94, 241], [-70, 245], [0, 245],
        [70, 245], [94, 241], [106, 228], [109, 197], [109, 128]
    ].map(([z, y]) => new T.Vector3(0, y, z))), 72, .72, 6);
    const edge = new T.MeshStandardMaterial({color: 0x282630, roughness: .14, transparent: true, opacity: .72, envMap: env});
    for (const side of [-1, 1]) {
        add(group, bead, edge, side * 44);
        add(group, new T.TorusGeometry(103, .96, 8, 72, Math.PI), edge, side * 46.5, 128).rotation.y = Math.PI / 2;
    }
    add(group, new T.CylinderGeometry(3.5, 4.7, 3.6, 20).rotateX(-Math.PI / 2), seam, 0, 213, -109);
    group.userData.out = new T.Vector3(0, .213, -.111);
    return group;
}
