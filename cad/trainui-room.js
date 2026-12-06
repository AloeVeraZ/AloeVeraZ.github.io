import * as T from 'three';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/meshopt_decoder.module.js';
import { braided } from './braid.js';
import { usbLead, poseLead, screenTexture, mm, pei, nylon, DESK_TOP, MAT, ON_DESK, LENS_ONLY } from './showcase.js';
import { createTrainScreen, TRAIN_SCREEN } from './trainui-screen.js';
import { createMiniScreen } from './trainui-mini-screen.js';
import { nycWindow } from './nyc-window.js';
import { mergeGeometries } from './vendor/utils/BufferGeometryUtils.js';
import { realistic } from './finish.js';
import { seatKiwiBearings } from './kiwi-bearings.js';
import { solidGeometries } from './drivetrain.js';

// One wall of the workroom, a long desk along three quarters of it with the projects on it: TrainUI
// XL hung above the right end, the Mini, Star on its stand, the camera and both MotionModules on
// the desk, every one that takes power on a lead to the surge protector at the back.
const CLOSE = .3, MINI_CLOSE = .14, TURN = Math.PI / 4;
// The part of the wall in view 2 m wide, the board's wall at z = 0; the desk 1.5 m of it, 0.6 m
// deep, a real desk for projects at their real sizes.
const WALL = 2, DESK = {width: 1.5, depth: .6};
// The window's opening in the back wall: x from and to, y from and to.
const OPENING = [-.63, .03, 1.1, 2.1];
// The bamboo in the corner past the desk's right end, and how far round it the view keeps clear of its
// pot and leaves (metres, and how high they reach).
const PLANT = {x: .87, z: .28, clear: .32, top: 1.3};
const BOARD_X = .5, BOARD_Y = 1.22;
// The USB-C inlet in the XL case's underside, in the model's millimetres: 5 mm up in its pocket.
const INLET = [31.3, 5, -7.9];
// Every lead a black braided USB-C, its plugs plain matte black (usbLead in showcase.js).
const CABLE = 0x1b1b1f;
// TrainUI Mini on a little wall shelf right of the board: its case 72 × 40 × 18 mm.
const MINI = [.072, .04, .018], SHELF = {x: .8, y: 1.3, width: .36, depth: .1}, MINI_X = .67;
// The surge protector lying along the back of the desk, its USB-C ports in a row on top.
const STRIP = {x: -.04, z: .075, length: .4, width: .06, height: .04};
// Its plug in the wall outlet below the window.
const OUTLET = {x: -.2, y: .86};
// Each lead's port on the strip, left to right, and its lane along the back of the desk. A lead
// further from the strip runs nearer the wall, so none crosses another on the way.
const PORTS = {'digital-camera': 0, glowlings: 1, mini: 4, 'trainui-xl': 5};
const LANES = {'digital-camera': 1, glowlings: 0, mini: 1, 'trainui-xl': 0};
const R = mm(1.9), LANE_Y = DESK_TOP + .0025;
export const portAt = id => new T.Vector3(.04 + PORTS[id] * .02, DESK_TOP + STRIP.height, STRIP.z);
// The desk stands 2 cm off the wall; the leads hang in that gap, each at its own depth.
const DESK_BACK = .02, laneZ = id => .006 + LANES[id] * .007;

// The whole desk from in front of it, fitted to the view: where the outer view stands and looks.
export function overview(camera) {
    const target = new T.Vector3(.02, 1.05, .25), reach = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    const away = Math.max(.86 / (reach * camera.aspect), .5 / reach);
    // The desk's projects as from the chair in front of it: a little above them, looking on.
    return {target, eye: target.clone().add(new T.Vector3(.08, .26, 1).normalize().multiplyScalar(away))};
}

// A lead's route from a device on to its port: `points` from the boot down to the desk at the
// device (or down the wall behind it); then back over the desk's back edge, hanging in a slack loop
// in the gap behind the desk, back up over the edge and over the strip's back down into the port.
export function cablePath(id, points) {
    const port = portAt(id), tail = port.clone().setY(port.y + mm(24.5)), gap = laneZ(id), edge = DESK_BACK + .003;
    const sag = DESK_TOP - .13 - LANES[id] * .06, wall = points.at(-1).z < DESK_BACK + .005;
    // A lead down the wall goes on straight down; one on the desk runs back and over the edge.
    const path = wall ? points.slice(0, -1) : [...points];
    let x = path.at(-1).x;
    // A lead from in front of the strip goes round its left end, not over it.
    const left = STRIP.x - STRIP.length / 2 - .06 - .012 - LANES[id] * .012;
    if (!wall && x > left && x < STRIP.x + STRIP.length / 2 + .01) { path.push(new T.Vector3(left, LANE_Y, STRIP.z + STRIP.width / 2 + .025)); x = left; }
    if (!wall) path.push(new T.Vector3(x, LANE_Y, edge + .015), new T.Vector3(x, DESK_TOP + .0022, edge), new T.Vector3(x, DESK_TOP - .012, gap));
    const side = Math.sign(port.x - x) || 1, span = Math.max(.03, Math.abs(port.x - x));
    return relax([...path, new T.Vector3(x, sag + .05, gap), new T.Vector3(x + side * span * .2, sag + .008, gap), new T.Vector3(x + side * span * .5, sag, gap),
        new T.Vector3(port.x - side * span * .2, sag + .008, gap), new T.Vector3(port.x, sag + .05, gap), new T.Vector3(port.x, DESK_TOP - .012, gap),
        new T.Vector3(port.x, DESK_TOP + .0022, edge), new T.Vector3(port.x, LANE_Y + .006, edge + .01),
        new T.Vector3(port.x, port.y + .03, STRIP.z - .022), new T.Vector3(port.x, tail.y + .012, STRIP.z), tail]);
}
// A real cable's own stiffness: the route sampled every 4 mm and eased a few times, so it bends in
// wide curves rather than at the route's corners; its ends kept straight out of the plugs, and
// wherever it comes down on the desk or the mat it lies on it, touching, not in it or over it.
export function relax(points, radius = R) {
    const curve = new T.CatmullRomCurve3(points, false, 'centripetal'), n = Math.max(8, Math.ceil(curve.getLength() / .004));
    const p = curve.getSpacedPoints(n), keep = 5, floor = q => {
        if (q.z < DESK_BACK || q.z > DESK.depth || Math.abs(q.x) > DESK.width / 2) return -Infinity;
        return DESK_TOP + (q.x > -.65 && q.x < .57 && q.z > .12 && q.z < .58 ? MAT : 0) + radius;
    };
    for (let pass = 0; pass < 10; pass++) {
        const next = p.map(q => q.clone());
        for (let i = keep; i < p.length - keep; i++) next[i].copy(p[i]).multiplyScalar(.5).addScaledVector(p[i - 1], .25).addScaledVector(p[i + 1], .25);
        for (let i = keep; i < p.length - keep; i++) { const f = floor(next[i]); if (next[i].y < f + .0015) next[i].y = f; p[i].copy(next[i]); }
    }
    return p;
}
// A USB-C lead's cable, braided; `braid` false for a plain moulded cord (the strip's mains lead).
const tube = (points, radius = R, colour = CABLE, braid = true) => {
    const curve = new T.CatmullRomCurve3(points, false, 'centripetal');
    const material = braid ? braided(colour, curve.getLength(), radius)
        : new T.MeshPhysicalMaterial({color: colour, roughness: .55, sheen: .4, sheenRoughness: .6, sheenColor: 0x555560});
    const mesh = new T.Mesh(new T.TubeGeometry(curve, Math.ceil(curve.getLength() * 600), radius, 10, false), material);
    mesh.castShadow = true;
    return mesh;
};
// A lead's plug pushed home in a port at `at` (world), going in along `into`; where its boot ends.
function plugIn(scene, at, into, colour = CABLE) {
    const lead = usbLead([0, 0, 0], colour);
    poseLead(lead, 0);
    lead.userData.cable.visible = false;
    lead.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), into.clone().normalize());
    lead.position.copy(at);
    lead.traverse(node => { node.castShadow = !!node.isMesh; });
    scene.add(lead);
    lead.updateMatrixWorld(true);
    return lead.localToWorld(new T.Vector3(0, mm(-24.5), 0));
}

// The window as the Blender render builds it (cad/blender/nyc-window.py, the source of its sizes):
// a 300 mm masonry wall with the opening through it, brick and a limestone sill outside; a painted
// frame in the wall's inner half, its stops and parting beads making two tracks; two sashes on
// them, the lower of two lights and the upper of four; a brass lock and lifts; casing with a
// raised backband, the stool and the apron; and sheer voile on rings from a bronze rod. Its
// numbers are the script's: x across, d the depth out from the wall's face, z up, so three's
// (x, y, z) is (x, z, -d). The pieces are merged by material, a few draws in all.
function windowJoinery(scene) {
    const [X0, X1, Z0, Z1] = OPENING, WX = (X0 + X1) / 2, WZ = (Z0 + Z1) / 2, OUT = .3, MEET = WZ + .01;
    const parts = new Map();
    const put = (material, geometry) => { if (!parts.has(material)) parts.set(material, []); parts.get(material).push(geometry.toNonIndexed()); };
    const box = (material, x0, x1, d0, d1, z0, z1) => put(material, new T.BoxGeometry(x1 - x0, z1 - z0, d1 - d0).translate((x0 + x1) / 2, (z0 + z1) / 2, -(d0 + d1) / 2));
    const paint = new T.MeshStandardMaterial({color: 0xf1e9dc, roughness: .32});
    const brick = new T.MeshStandardMaterial({color: 0x56291e, roughness: .85});
    const stone = new T.MeshStandardMaterial({color: 0xb8b0a0, roughness: .8});
    // No environment map in the room: brass is kept only part metal, so it still has a colour.
    const brass = new T.MeshStandardMaterial({color: 0xf2b45e, roughness: .3, metalness: .2});
    const bronze = new T.MeshStandardMaterial({color: 0x2a2420, roughness: .4, metalness: .5});
    // The glass adds only what it reflects, the lamps' highlights, over the city behind it.
    const glass = new T.MeshStandardMaterial({color: 0x000000, roughness: .06, transparent: true, blending: T.AdditiveBlending, depthWrite: false});

    // Outside: the brick face and the reveal's sides, the limestone sill; inside the frame, plaster.
    box(brick, X0 - 2, X0, OUT, OUT + .02, Z0 - 2, Z1 + 2); box(brick, X1, X1 + 2, OUT, OUT + .02, Z0 - 2, Z1 + 2);
    box(brick, X0, X1, OUT, OUT + .02, Z1, Z1 + 2); box(brick, X0, X1, OUT, OUT + .02, Z0 - 2, Z0 - .06);
    box(brick, X0 - .01, X0, .16, OUT + .02, Z0 - .06, Z1); box(brick, X1, X1 + .01, .16, OUT + .02, Z0 - .06, Z1);
    box(new T.MeshStandardMaterial({color: 0xefeee9, roughness: .9}), X0, X1, .16, OUT + .02, Z1, Z1 + .01);   // the head is plastered
    box(paint, X0 - .01, X0, .08, .16, Z0 - .03, Z1 + .01); box(paint, X1, X1 + .01, .08, .16, Z0 - .03, Z1 + .01);
    box(stone, X0 - .06, X1 + .06, .2, OUT + .07, Z0 - .06, Z0 - .005);
    // Jambs and head, with the stops that make the two tracks.
    box(paint, X0, X0 + .02, 0, .16, Z0, Z1); box(paint, X1 - .02, X1, 0, .16, Z0, Z1); box(paint, X0, X1, 0, .16, Z1 - .02, Z1);
    for (const [x0, x1] of [[X0 + .02, X0 + .032], [X1 - .032, X1 - .02]]) for (const [d0, d1] of [[.018, .034], [.074, .084], [.124, .145]]) box(paint, x0, x1, d0, d1, Z0, Z1 - .02);
    box(paint, X0 + .02, X1 - .02, .018, .034, Z1 - .032, Z1 - .02);
    // The frame's sill, sloping out under the sashes and over the stone.
    const slope = Math.atan2(.017, .166);
    put(paint, new T.BoxGeometry(X1 - X0 - .04, .032, .168).rotateX(-slope).translate(WX, Z0 - .012, -.117));
    // Interior casing: flat boards with a raised backband, the stool and the apron under it.
    const C = .07;
    for (const [xa, xb, ea, eb] of [[X0 - C, X0, X0 - C, X0 - C + .015], [X1, X1 + C, X1 + C - .015, X1 + C]]) {
        box(paint, xa, xb, -.016, 0, Z0, Z1 + C); box(paint, ea, eb, -.026, 0, Z0, Z1 + C + .018);
    }
    box(paint, X0 - C, X1 + C, -.016, 0, Z1, Z1 + C); box(paint, X0 - C, X1 + C, -.028, 0, Z1 + C, Z1 + C + .018);
    box(paint, X0 - C - .03, X1 + C + .03, -.095, .034, Z0 - .026, Z0); box(paint, X0 - C, X1 + C, -.018, 0, Z0 - .12, Z0 - .026);
    // A sash: stiles, rails, muntins and its glass; rows are the horizontal muntins' heights.
    const sash = (d0, d1, za, zb, top, bottom, rows) => {
        const xa = X0 + .032, xb = X1 - .032, mid = (xa + xb) / 2;
        box(paint, xa, xa + .048, d0, d1, za, zb); box(paint, xb - .048, xb, d0, d1, za, zb);
        box(paint, xa, xb, d0, d1, zb - top, zb); box(paint, xa, xb, d0, d1, za, za + bottom);
        box(paint, mid - .011, mid + .011, d0 + .006, d1 - .006, za + bottom - .005, zb - top + .005);
        for (const z of rows) box(paint, xa + .04, xb - .04, d0 + .006, d1 - .006, z - .008, z + .008);
        const w = xb - xa - .072, h = zb - top - za - bottom + .024;
        put(glass, new T.PlaneGeometry(w, h).translate(mid, za + bottom - .012 + h / 2, -(d0 + d1) / 2));
    };
    sash(.036, .072, Z0 + .012, MEET + .022, .04, .075, []);                // inner track, 2 lights
    sash(.086, .122, MEET - .022, Z1 - .02, .05, .04, [WZ + (Z1 - Z0) / 4]);  // outer track, 4 lights
    // A brass sash lock on the meeting rails, and two lifts on the lower sash.
    box(brass, WX - .035, WX + .005, .04, .07, MEET + .022, MEET + .03);
    put(brass, new T.CylinderGeometry(.016, .016, .008, 24).translate(WX - .01, MEET + .034, -.062));
    put(brass, new T.CylinderGeometry(.003, .003, .042, 8).rotateZ(Math.PI / 2).translate(WX + .009, MEET + .036, -.06));
    box(brass, WX + .008, WX + .04, .088, .1, MEET + .02, MEET + .03);
    for (const x of [WX - .17, WX + .17]) { box(brass, x - .018, x + .018, .028, .036, Z0 + .06, Z0 + .075); box(brass, x - .018, x + .018, .02, .036, Z0 + .055, Z0 + .062); }

    // The curtain rod, its brackets, finials and rings.
    const ROD_Z = Z1 + .1, ROD_D = -.12;
    put(bronze, new T.CylinderGeometry(.008, .008, X1 - X0 + .4, 16).rotateZ(Math.PI / 2).translate(WX, ROD_Z, -ROD_D));
    for (const x of [X0 - .21, X1 + .21]) put(bronze, new T.SphereGeometry(.018, 16, 10).translate(x, ROD_Z, -ROD_D));
    for (const x of [X0 - .15, X1 + .15]) box(bronze, x - .006, x + .006, ROD_D, 0, ROD_Z - .006, ROD_Z + .006);
    for (const xc of [X0 - .08, X1 + .08]) for (let k = 0; k < 9; k++) put(bronze, new T.TorusGeometry(.011, .0018, 6, 16).rotateY(Math.PI / 2).translate(xc - .08 + k * .02, ROD_Z, -ROD_D));

    for (const [material, list] of parts) {
        const mesh = new T.Mesh(mergeGeometries(list), material);
        mesh.receiveShadow = true; mesh.castShadow = material === paint;
        scene.add(mesh);
    }

    // The sheers: gathered voile panels, their folds wandering and opening toward the hem, about
    // a little see-through.
    const sheer = new T.MeshStandardMaterial({color: 0xd6bfa8, roughness: .9, transparent: true, opacity: .8, side: T.DoubleSide, depthWrite: false});
    let seed = 1859; const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (const [xc, side] of [[X0 - .08, -1], [X1 + .08, 1]]) {
        const NU = 90, NV = 120, top = ROD_Z - .012, bottom = Z0 - .09, phase = [0, 1, 2, 3].map(() => rand() * 6.28);
        const cloth = new T.PlaneGeometry(1, 1, NU, NV), at = cloth.attributes.position;
        for (let j = 0, v = 0; j <= NV; j++) {
            const t = j / NV, z = top + (bottom - top) * t, width = .17 + .05 * t ** 1.5, amp = .011 + .012 * t;
            const drift = .5 * Math.sin(t * 2.2 + phase[0]) + .3 * Math.sin(t * 5.1 + phase[1]);
            for (let i = 0; i <= NU; i++, v++) {
                const u = i / NU, fold = Math.sin(u * 2 * Math.PI * 7 + drift) + .35 * Math.sin(u * 2 * Math.PI * 13 + phase[2] + t * 3);
                let d = ROD_D + .004 + amp * fold + .006 * Math.sin(u * 3.1 + phase[3]) - .004 * t;
                if (t < .03) d += .006 * Math.sin(u * 2 * Math.PI * 14);   // ruffled where the rings gather it
                at.setXYZ(v, xc + (u - .5) * width + side * .015 * t * t, z, -d);
            }
        }
        cloth.computeVertexNormals();
        const panel = new T.Mesh(cloth, sheer);
        panel.receiveShadow = true;
        scene.add(panel);
    }
}

// What the room is still loading (its photos, posters, book covers, shelf props): `warm` waits for it,
// so none of it lands while the view is gliding in.
const settling = [];
const texture = (src, onLoad) => settling.push(new T.TextureLoader().loadAsync(src).then(onLoad).catch(() => {}));
export function room(scene) {
    const add = (geometry, material, x, y, z, ry = 0) => {
        const mesh = new T.Mesh(geometry, material);
        mesh.position.set(x, y, z); mesh.rotation.y = ry;
        mesh.receiveShadow = mesh.castShadow = true;
        scene.add(mesh); return mesh;
    };
    // The room as a cutaway, a box cut open to the front: the back wall, the left and right walls,
    // the floor, each a thick slab whose cut edges show cream, as in a diorama. The walls are
    // smooth plaster painted a plain, faintly warm matte white, as in a modern empty apartment.
    const wall = new T.MeshStandardMaterial({color: 0xefeee9, roughness: .9});
    const cut = new T.MeshStandardMaterial({color: 0xe9dcc8, roughness: .8});
    // The skirting boards are warm medium oak.
    const skirting = new T.MeshStandardMaterial({color: 0x9a6b3f, roughness: .6});
    const HIGH = 2.4, THICK = .08, LEFT = -WALL / 2, FLOOR = 1.6;
    const slab = (w, h, d, x, y, z) => add(new T.BoxGeometry(w, h, d), [cut, cut, cut, cut, cut, cut], x, y, z);
    // The back wall is the same plain white plaster as the side walls, in four pieces round the
    // window's opening (OPENING: x, y from and to).
    const [X0, X1, Y0, Y1] = OPENING;
    for (const [x0, x1, y0, y1] of [[LEFT - THICK, X0, 0, HIGH], [X1, -LEFT, 0, HIGH], [X0, X1, 0, Y0], [X0, X1, Y1, HIGH]]) {
        const back = slab(x1 - x0, y1 - y0, THICK, (x0 + x1) / 2, (y0 + y1) / 2, -THICK / 2);
        back.material = [cut, cut, cut, cut, wall, cut]; back.castShadow = false;
    }
    const side = slab(THICK, HIGH, FLOOR + THICK, LEFT - THICK / 2, HIGH / 2, FLOOR / 2 - THICK / 2);
    side.material = [wall, cut, cut, cut, cut, cut]; side.castShadow = false;
    // The right wall matches the left, so turned either way the room is a square room.
    const right = slab(THICK, HIGH, FLOOR + THICK, -LEFT + THICK / 2, HIGH / 2, FLOOR / 2 - THICK / 2);
    right.material = [cut, wall, cut, cut, cut, cut]; right.castShadow = false;
    // The front wall and the ceiling, on a layer only the digital camera's lens draws: the view
    // stays open to the front, but a photo taken in the room never sees out of it.
    const plaster = wall, ceiling = new T.MeshStandardMaterial({color: 0xe9e2d6, roughness: .9});
    for (const [w, h, d, x, y, z] of [[WALL + THICK * 2, HIGH, THICK, 0, HIGH / 2, FLOOR + THICK / 2],
        [WALL + THICK * 2, THICK, FLOOR + THICK * 2, 0, HIGH + THICK / 2, FLOOR / 2]]) {
        const closed = add(new T.BoxGeometry(w, h, d), h === THICK ? ceiling : plaster, x, y, z);
        closed.castShadow = false; closed.layers.set(LENS_ONLY);
    }
    // The floor: oak laid in herringbone, a slab under it cut cream along its front and right.
    // Drawn turned 45°, so the pattern's two repeats fall on the canvas's axes and it tiles.
    const boards = Object.assign(document.createElement('canvas'), {width: 512, height: 512});
    const f = boards.getContext('2d'), PW = 32 / Math.SQRT2, PL = 4 * PW;
    f.fillStyle = '#3a2214'; f.fillRect(0, 0, 512, 512);
    f.rotate(-Math.PI / 4);
    for (let n = -40; n < 40; n++) for (let s = -8; s < 8; s++) for (const upright of [0, 1]) {
        const x = n * PW + s * PL, y = n * PW - s * PL + upright * PW, tone = 96 + (((n % 16 + 16) * 7 + (s % 4 + 4) * 5 + upright * 3) % 8) * 6;
        const [w, h] = upright ? [PW, PL] : [PL, PW];
        f.fillStyle = `rgb(${tone + 34},${tone - 4},${tone - 40})`; f.fillRect(x + .8, y + .8, w - 1.6, h - 1.6);
        f.fillStyle = 'rgba(60,30,15,.12)';
        for (let line = 1; line < 4; line++) upright ? f.fillRect(x + line * PW / 4, y + 1, .7, h - 2) : f.fillRect(x + 1, y + line * PW / 4, w - 2, .7);
    }
    const oak = new T.CanvasTexture(boards); oak.colorSpace = T.SRGBColorSpace; oak.anisotropy = 8; oak.wrapS = oak.wrapT = T.RepeatWrapping; oak.repeat.set(1.32, 1.06);
    const floor = slab(WALL + THICK, THICK, FLOOR + THICK, -THICK / 2, -THICK / 2, FLOOR / 2 - THICK / 2);
    floor.material = [cut, cut, new T.MeshStandardMaterial({map: oak, roughness: .55}), cut, cut, cut]; floor.castShadow = false;
    // Tall oak skirting along both walls, a cap on it, and crown moulding stepped out under the
    // ceiling line, painted white like the walls.
    for (const [high, y, deep] of [[.13, .065, .014], [.012, .136, .022], [.05, HIGH - .025, .05], [.03, HIGH - .065, .032], [.014, HIGH - .087, .018]]) {
        const trim = y < 1 ? skirting : wall;
        add(new T.BoxGeometry(WALL, high, deep), trim, 0, y, deep / 2).castShadow = false;
        add(new T.BoxGeometry(deep, high, FLOOR), trim, LEFT + deep / 2, y, FLOOR / 2).castShadow = false;
        add(new T.BoxGeometry(deep, high, FLOOR), trim, -LEFT - deep / 2, y, FLOOR / 2).castShadow = false;
    }

    // The desk: a dark walnut top on two end panels and a back panel.
    const grain = Object.assign(document.createElement('canvas'), {width: 1024, height: 256});
    const g = grain.getContext('2d');
    g.fillStyle = '#3b2519'; g.fillRect(0, 0, 1024, 256);
    for (let i = 0; i < 160; i++) {
        g.strokeStyle = `rgba(${i % 3 ? '20,10,5' : '90,55,35'},${.12 + (i * 37 % 10) / 50})`; g.lineWidth = 1 + i % 3;
        g.beginPath(); const y = (i * 53) % 256;
        for (let x = 0; x <= 1024; x += 32) g.lineTo(x, y + Math.sin(x * .006 + i) * 6 + Math.sin(x * .021 + i * 3) * 2);
        g.stroke();
    }
    const woodMap = new T.CanvasTexture(grain); woodMap.colorSpace = T.SRGBColorSpace; woodMap.anisotropy = 8;
    const wood = new T.MeshStandardMaterial({map: woodMap, roughness: .42});
    add(new T.BoxGeometry(DESK.width, .04, DESK.depth - DESK_BACK), wood, 0, DESK_TOP - .02, (DESK.depth + DESK_BACK) / 2);
    for (const x of [-DESK.width / 2 + .02, DESK.width / 2 - .02]) add(new T.BoxGeometry(.04, DESK_TOP - .04, DESK.depth - .04), wood, x, (DESK_TOP - .04) / 2, DESK.depth / 2);
    add(new T.BoxGeometry(DESK.width - .08, .4, .02), wood, 0, DESK_TOP - .25, .04);
    // A green cutting mat under the small projects, its grid in fine lines.
    const grid = Object.assign(document.createElement('canvas'), {width: 512, height: 256});
    const m = grid.getContext('2d');
    m.fillStyle = '#21563a'; m.fillRect(0, 0, 512, 256);
    for (let i = 0; i <= 64; i++) {
        m.strokeStyle = i % 8 ? 'rgba(200,230,210,.18)' : 'rgba(220,240,225,.4)'; m.lineWidth = i % 8 ? 1 : 1.5;
        m.beginPath(); m.moveTo(i * 8, 0); m.lineTo(i * 8, 256); m.stroke();
        if (i <= 32) { m.beginPath(); m.moveTo(0, i * 8); m.lineTo(512, i * 8); m.stroke(); }
    }
    const matMap = new T.CanvasTexture(grid); matMap.colorSpace = T.SRGBColorSpace; matMap.anisotropy = 8;
    add(new T.BoxGeometry(1.22, MAT, .46), new T.MeshStandardMaterial({map: matMap, roughness: .85}), -.04, DESK_TOP + MAT / 2, .35);

    // A tall pre-war window in the middle of the wall, double-hung, looking out over Central Park
    // under the park's sky as it is now (nyc-window.js), with sheer curtains on rings.
    windowJoinery(scene);
    nycWindow(scene, add, {x: (X0 + X1) / 2, y: (Y0 + Y1) / 2, width: X1 - X0, height: Y1 - Y0, out: .321});

    // The desk lamp at the right end, its foot against the desk's edge, leaning over and shining
    // down on all the projects (deskLamp).
    deskLamp(scene, new T.Vector3(.655, DESK_TOP, .17), new T.Vector3(-.02, DESK_TOP, .36));
    // A soft warm fill so the walls and the desk's far end never fall to black, low enough that the
    // lamps' own falloff shows, as in the Blender render (cad/blender/renders/nyc-window-room.png).
    // Its colours are paler than the render's lights, which it balanced to 4300 K as a camera would.
    const fill = new T.PointLight(0xffe6d6, 1.5, 7, 1.2);
    fill.position.set(.3, 2.2, 1.8);
    scene.add(fill, new T.HemisphereLight(0xfff0e6, 0x2e1c12, .15));
    furnishRoom(scene, add);

    // Photos and certificates of the projects pinned up beside the window, a little askew.
    // All on the wall right of the curtains, clear of the board and its shelf.
    const SPOTS = [[.4, 2.02], [.54, 2.05], [.68, 2.01], [.82, 2.04], [.93, 2.02], [.41, 1.83], [.55, 1.86], [.69, 1.82], [.83, 1.85], [.93, 1.81],
        [.4, 1.64], [.54, 1.62], [.68, 1.65], [.82, 1.62], [.93, 1.64]];
    const pin = new T.MeshStandardMaterial({color: 0xb0413e, roughness: .4});
    settling.push(fetch('../portfolio-data.json').then(r => r.json()).then(data => {
        const images = data.projects.map(p => p.image).filter(Boolean).slice(0, SPOTS.length);
        images.forEach((src, i) => texture('../' + src, map => {
            map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4;
            const aspect = map.image.width / map.image.height, h = aspect > 1 ? .1 / aspect : .11, w = h * aspect;
            const print = new T.Group(), [x, y] = SPOTS[i];
            const card = new T.Mesh(new T.PlaneGeometry(w + .012, h + .012), new T.MeshStandardMaterial({color: 0xe8e6e0, roughness: .9}));
            const photo = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({map, roughness: .7}));
            photo.position.z = .0005;
            const head = new T.Mesh(new T.SphereGeometry(.005, 12, 8), pin); head.position.set(0, h / 2 - .002, .004);
            print.add(card, photo, head);
            print.position.set(x, y, .002); print.rotation.z = ((i * 7919) % 9 - 4) * .012;
            print.traverse(node => { node.receiveShadow = !!node.isMesh; });
            scene.add(print);
        }));
    }).catch(() => {}));
    return () => {};
}

// The room round the desk, for its warmth: a rug, a floor lamp in the corner, floating shelves of
// books and candles and a trailing plant on the left wall, framed project posters, a tall plant.
function furnishRoom(scene, add) {
    const LEFT = -WALL / 2, mat = (color, more = {}) => new T.MeshStandardMaterial({color, roughness: .8, ...more});
    // The rug: terracotta, a cream border and bands, fringed at its ends.
    const weave = Object.assign(document.createElement('canvas'), {width: 512, height: 288});
    const r = weave.getContext('2d');
    r.fillStyle = '#9c4a32'; r.fillRect(0, 0, 512, 288);
    r.strokeStyle = '#ecdcc0'; r.lineWidth = 10; r.strokeRect(18, 18, 476, 252);
    r.lineWidth = 3; r.strokeRect(36, 36, 440, 216);
    for (let i = 0; i < 7; i++) { r.fillStyle = i % 2 ? '#c8834e' : '#6e2f22'; r.fillRect(70 + i * 56, 60, 24, 168); }
    for (let i = 0; i < 4000; i++) { r.fillStyle = `rgba(${i % 2 ? '255,230,200' : '40,10,5'},.06)`; r.fillRect((i * 7919) % 512, (i * 104729) % 288, 2, 1); }
    const rugMap = new T.CanvasTexture(weave); rugMap.colorSpace = T.SRGBColorSpace; rugMap.anisotropy = 8;
    const rug = add(new T.BoxGeometry(1.5, .006, .82), [mat(0x9c4a32), mat(0x9c4a32), new T.MeshStandardMaterial({map: rugMap, roughness: 1}), mat(0x9c4a32), mat(0x9c4a32), mat(0x9c4a32)], -.05, .003, 1.05);
    rug.castShadow = false;
    for (const end of [-1, 1]) add(new T.BoxGeometry(.015, .002, .8, 1, 1, 1), mat(0xecdcc0), -.05 + end * .76, .001, 1.05).castShadow = false;

    // The floor lamp in the front left corner: a black stand, a linen drum shade lit from inside.
    const black = mat(0x1c1a18, {roughness: .4, metalness: .3}), lampAt = new T.Vector3(LEFT + .2, 0, .95);
    add(new T.CylinderGeometry(.13, .14, .025, 40), black, lampAt.x, .0125, lampAt.z);
    add(new T.CylinderGeometry(.009, .009, 1.5, 12), black, lampAt.x, .76, lampAt.z);
    const linen = new T.MeshStandardMaterial({color: 0xf3e2c4, roughness: .9, side: T.DoubleSide, emissive: 0xffc88a, emissiveIntensity: .9});
    add(new T.CylinderGeometry(.14, .16, .26, 48, 1, true), linen, lampAt.x, 1.55, lampAt.z).castShadow = false;
    const corner = new T.PointLight(0xffd0a8, 1, 3.2, 1.3);
    corner.position.set(lampAt.x, 1.5, lampAt.z); scene.add(corner);

    // Two floating shelves on the left wall.
    const walnut = mat(0x4a2e1e, {roughness: .5}), along = 1.4;
    for (const y of [1.2, 1.5]) add(new T.BoxGeometry(.16, .025, .5), walnut, LEFT + .08, y - .0125, along);
    // Lower: three cream candles, lit, and a stack of books lying flat.
    const wax = mat(0xf4ead8, {roughness: .6}), flame = new T.MeshBasicMaterial({color: 0xffc46a});
    for (const [z, h] of [[1.23, .09], [1.29, .06], [1.34, .12]]) {
        add(new T.CylinderGeometry(.022, .022, h, 24), wax, LEFT + .08, 1.2 + h / 2, z);
        const tip = add(new T.ConeGeometry(.006, .02, 10), flame, LEFT + .08, 1.2 + h + .012, z); tip.castShadow = false;
    }
    const candles = new T.PointLight(0xffa452, .8, 1.4, 1.6);
    candles.position.set(LEFT + .2, 1.33, 1.29); scene.add(candles);
    let y = 1.2;
    for (const [h, w, colour] of [[.03, .2, 0x2f4a5f], [.025, .18, 0xb08d57], [.02, .16, 0x6b3a3a]]) { add(new T.BoxGeometry(.13, h, w), mat(colour), LEFT + .08, y + h / 2, 1.52); y += h; }
    // Upper: books standing, and a little pot of trailing ivy hanging over the edge.
    let z = 1.18;
    for (const [w, h, colour] of [[.025, .2, 0x3e5b45], [.02, .17, 0xc9b28a], [.03, .22, 0x7a3b2e], [.018, .16, 0x2f3b5f], [.024, .19, 0xd9cbb0]]) {
        add(new T.BoxGeometry(.13, h, w), mat(colour), LEFT + .08, 1.5 + h / 2, z + w / 2); z += w + .002;
    }
    add(new T.CylinderGeometry(.045, .035, .08, 28), mat(0xd9cfc0, {roughness: .7}), LEFT + .08, 1.54, 1.55);
    const ivy = mat(0x4f7a44, {roughness: .6});
    for (let i = 0; i < 40; i++) {
        const strand = i % 4, drop = (i / 4 | 0) * .03, a = strand * 1.6;
        const leaf = add(new T.SphereGeometry(.012, 8, 6), ivy, LEFT + .12 + Math.cos(a) * .03 + (strand % 2) * .02, 1.58 - drop, 1.55 + Math.sin(a) * .04 + Math.sin(drop * 9) * .01);
        leaf.scale.set(1, .5, 1.2); leaf.rotation.set(i, i * 2, 0);
    }

    // An old cast-iron radiator on the left wall, painted cream: a row of columns on two feet, its
    // pipe down into the floor.
    const iron = mat(0xe4d9c6, {roughness: .45, metalness: .35});
    for (let i = 0; i < 16; i++) add(new T.BoxGeometry(.085, .56, .022), iron, LEFT + .07, .38, .2 + i * .03);
    for (const y of [.11, .65]) add(new T.CylinderGeometry(.016, .016, .48, 14), iron, LEFT + .07, y, .425).rotation.x = Math.PI / 2;
    for (const z of [.22, .63]) add(new T.BoxGeometry(.07, .1, .03), iron, LEFT + .07, .05, z);
    add(new T.CylinderGeometry(.011, .011, .12, 12), mat(0x8a7a66, {roughness: .4, metalness: .6}), LEFT + .07, .06, .12);

    // Framed posters of the projects on the left wall, over the desk.
    settling.push(fetch('../portfolio-data.json').then(response => response.json()).then(data => {
        const images = data.projects.map(p => p.image).filter(Boolean);
        [[images[2], .3, 1.62, .34], [images[5], .62, 1.55, .24], [images[8], .62, 1.83, .2]].forEach(([src, at, high, size]) => src && texture('../' + src, map => {
            map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4;
            const aspect = map.image.width / map.image.height, w = aspect > 1 ? size : size * aspect, h = w / aspect;
            const poster = new T.Group();
            poster.add(new T.Mesh(new T.BoxGeometry(w + .05, h + .05, .02), mat(0x2a1d14, {roughness: .5})));
            const matte = new T.Mesh(new T.PlaneGeometry(w + .03, h + .03), mat(0xf3ece0)); matte.position.z = .0101;
            const print = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({map, roughness: .6})); print.position.z = .0102;
            poster.add(matte, print);
            poster.position.set(LEFT + .01, high, at); poster.rotation.y = Math.PI / 2;
            poster.traverse(node => { node.castShadow = node.receiveShadow = !!node.isMesh; });
            scene.add(poster);
        }));
    }).catch(() => {}));

    // Lucky bamboo in the corner beside the desk's right end, in a cream glazed ceramic pot: dark
    // soil in it with tufts of grass round the stalks, six thick bright green stalks of different
    // heights with flat cut tops and darker rings at the nodes, and thin shoots from under the tops
    // ending in fans of broad pointed leaves.
    const bambooAt = new T.Vector3(PLANT.x, 0, PLANT.z);
    add(new T.CylinderGeometry(.11, .085, .3, 40), mat(0xe8dfd0, {roughness: .25, metalness: .05}), bambooAt.x, .15, bambooAt.z);
    add(new T.CylinderGeometry(.1, .1, .01, 32), mat(0x2e2018, {roughness: 1}), bambooAt.x, .29, bambooAt.z);
    const grass = mat(0x5f8a3a, {roughness: .7, side: T.DoubleSide});
    for (let i = 0; i < 40; i++) {
        const a = i * 2.4, r = .03 + (i * 37 % 7) * .0095, tall = .03 + (i * 13 % 5) * .008;
        const blade = add(new T.ConeGeometry(.004, tall, 3), grass, bambooAt.x + Math.cos(a) * r, .295 + tall / 2, bambooAt.z + Math.sin(a) * r);
        blade.rotation.set(Math.sin(a * 3) * .35, a, Math.cos(a * 5) * .35); blade.castShadow = false;
    }
    const cane = mat(0x86b843, {roughness: .45}), joint = mat(0x6e9a34, {roughness: .5}), cut = mat(0xc8cf78, {roughness: .6});
    const twig = mat(0x6fa83a, {roughness: .5}), leafMats = [0x4f9a2a, 0x67b03a].map(c => mat(c, {roughness: .45, side: T.DoubleSide}));
    // A lance-shaped leaf along +z from a pointed base to a pointed tip, folded up a little at the
    // midrib, arching up then drooping at the tip; three sizes shared by every leaf.
    const lance = (L, W) => {
        const pos = [], idx = [];
        for (let s = 0; s <= 8; s++) {
            const t = s / 8, w = W / 2 * Math.sin(Math.PI * t ** .7), y = L * (.35 * t - .55 * t * t);
            pos.push(-w, y + w * .25, t * L, 0, y, t * L, w, y + w * .25, t * L);
        }
        for (let s = 0; s < 24; s += 3) idx.push(s, s + 3, s + 1, s + 1, s + 3, s + 4, s + 1, s + 4, s + 2, s + 2, s + 4, s + 5);
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
        return g;
    };
    const leaves = [[.11, .022], [.135, .026], [.16, .03]].map(([L, W]) => lance(L, W)), twigShape = new T.CylinderGeometry(.0025, .0025, 1, 6).translate(0, .5, 0);
    [.6, .44, .31, .53, .25, .38].forEach((tall, i) => {
        const a = i * 2.4, r = .02 + (i % 3) * .016, x = bambooAt.x + Math.cos(a) * r, z = bambooAt.z + Math.sin(a) * r;
        const radius = .009 + (i % 4) * .001, lean = (i % 2 ? 1 : -1) * .03;
        const stalk = new T.Group(); stalk.position.set(x, .29, z); stalk.rotation.set(Math.sin(a) * lean, 0, -Math.cos(a) * lean); scene.add(stalk);
        const part = (geometry, material, y, to = stalk) => { const m = new T.Mesh(geometry, material); m.position.y = y; m.castShadow = m.receiveShadow = true; to.add(m); return m; };
        part(new T.CylinderGeometry(radius, radius, tall, 12), cane, tall / 2);
        part(new T.CylinderGeometry(radius * .97, radius * .97, .002, 12), cut, tall + .001);
        const ring = new T.CylinderGeometry(radius * 1.12, radius * 1.12, .005, 12);
        for (let y = .06 + (i % 3) * .01; y < tall - .02; y += .065 + (i % 3) * .01) part(ring, joint, y);
        // Side shoots from just under the cut top (and a lower node on the taller stalks), each a
        // thin twig angling up and out with a fan of leaves at its end.
        for (const [k, y] of (tall > .45 ? [tall - .025, tall * .55] : [tall - .025]).entries()) for (let j = 0; j < 1 + (i + k) % 2; j++) {
            const shoot = new T.Group(); shoot.position.y = y; shoot.rotation.set(.45 + ((i + j) % 3) * .12, a + k * 2.1 + j * 2.9, 0, 'YXZ'); stalk.add(shoot);
            const long = .06 + ((i * 3 + k * 5 + j * 7) % 4) * .03;
            part(twigShape, twig, 0, shoot).scale.y = long;
            for (let m = 0, n = 3 + (i + k + j) % 4; m < n; m++) {
                const leaf = part(leaves[(i + j + m) % 3], leafMats[m % 2], long, shoot);
                leaf.rotation.set(-.5 - ((i + m) % 3) * .18, m * Math.PI * 2 / n + i, 0, 'YXZ'); // fanned round the twig, then lifted
            }
        }
    });
}

// A rounded rectangle w × h, corner r, extruded `depth` with its edges softened.
const rounded = (w, h, r, depth, bevel = .001) => {
    const shape = new T.Shape();
    shape.moveTo(-w / 2 + r, -h / 2);
    for (const [x, y, a] of [[w / 2 - r, -h / 2 + r, -Math.PI / 2], [w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, Math.PI / 2], [-w / 2 + r, -h / 2 + r, Math.PI]])
        shape.absarc(x, y, r, a, a + Math.PI / 2);
    return new T.ExtrudeGeometry(shape, {depth: depth - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 10}).translate(0, 0, bevel);
};
// A US socket's face, looking along its +z: the longer neutral slot left, the hot slot right, the
// round-topped ground hole under them.
function socketFace(group, x, y, z, white, dark, turn = null) {
    const face = new T.Group();
    face.add(new T.Mesh(rounded(.034, .028, .006, .002), white));
    for (const [dx, h] of [[-.0064, .0078], [.0064, .0064]]) { const slot = new T.Mesh(new T.BoxGeometry(.0016, h, .002), dark); slot.position.set(dx, .003, .0016); face.add(slot); }
    const ground = new T.Mesh(new T.CylinderGeometry(.0024, .0024, .002, 16, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2), dark);
    ground.position.set(0, -.0068, .0016); face.add(ground);
    const bottom = new T.Mesh(new T.BoxGeometry(.0048, .0016, .002), dark); bottom.position.set(0, -.0076, .0016); face.add(bottom);
    face.position.set(x, y, z); if (turn) face.rotation.copy(turn);
    group.add(face);
}
// The wall outlet: a white duplex receptacle under a white plate held by two screws, the surge
// protector's plug in its lower socket; where its cord leaves the plug.
function outlet(scene) {
    const white = new T.MeshStandardMaterial({color: 0xf2f0ea, roughness: .35});
    const dark = new T.MeshStandardMaterial({color: 0x161618, roughness: .7});
    const steel = new T.MeshStandardMaterial({color: 0xcfd0d2, roughness: .3, metalness: .8});
    const group = new T.Group();
    group.add(new T.Mesh(rounded(.07, .115, .006, .006, .0015), white));
    for (const y of [.024, -.024]) socketFace(group, 0, y, .006, white, dark);
    // The screws: top and bottom of the plate, slotted, flush.
    for (const y of [.047, -.047]) {
        const head = new T.Mesh(new T.CylinderGeometry(.0035, .0035, .0012, 20).rotateX(Math.PI / 2), steel); head.position.set(0, y, .0064);
        const slot = new T.Mesh(new T.BoxGeometry(.0055, .0007, .0006), dark); slot.position.set(0, y, .0071); slot.rotation.z = y > 0 ? .4 : -.2;
        group.add(head, slot);
    }
    // The plug, white with ribbed grips, in the lower socket.
    const plug = new T.Mesh(rounded(.03, .03, .008, .022, .003), white); plug.position.set(0, -.024, .008); group.add(plug);
    group.position.set(OUTLET.x, OUTLET.y, 0);
    group.traverse(node => { node.castShadow = node.receiveShadow = !!node.isMesh; });
    scene.add(group);
    return new T.Vector3(OUTLET.x, OUTLET.y - .024, .02);
}

// The surge protector, white, as most are: a long rounded bar with six sockets in a row, a rounded
// head at its left end with the red rocker switch lit, a row of USB-C ports at its right, every
// desk project's lead plugged in along the top, and its thick white cord off to the wall.
function strip(scene) {
    const white = new T.MeshStandardMaterial({color: 0xf2f0ea, roughness: .38});
    const dark = new T.MeshStandardMaterial({color: 0x111114, roughness: .6});
    const group = new T.Group(), {length, width, height} = STRIP;
    // Lying on its back: the rounded outline is its top view, extruded up.
    const bar = new T.Mesh(rounded(length, width, .012, height, .004).rotateX(-Math.PI / 2), white);
    bar.position.z = 0; group.add(bar);
    const head = new T.Mesh(rounded(.07, width + .012, .03, height + .008, .006).rotateX(-Math.PI / 2), white);
    head.position.x = -length / 2 - .025; group.add(head);
    const rocker = new T.Mesh(rounded(.022, .016, .004, .006, .0015).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({color: 0xe0262a, emissive: 0xff2a1a, emissiveIntensity: .6, roughness: .3}));
    rocker.position.set(-length / 2 - .03, height + .006, 0); rocker.rotation.x = .12; group.add(rocker);
    const up = new T.Euler(-Math.PI / 2, 0, Math.PI / 2);
    for (let i = 0; i < 6; i++) socketFace(group, -length / 2 + .028 + i * .036, height - .0005, 0, white, dark, up);
    for (let i = 0; i < 6; i++) {
        const port = new T.Mesh(new T.BoxGeometry(.0089, .001, .0032), dark);
        port.position.set(.04 + i * .02 - STRIP.x, height, 0); group.add(port);
    }
    group.position.set(STRIP.x, DESK_TOP, STRIP.z);
    group.traverse(node => { node.castShadow = node.receiveShadow = !!node.isMesh; });
    scene.add(group);
    // Its thick cord out of the head's back and up the wall to the plug, clear above the leads.
    const cordFrom = outlet(scene), end = new T.Vector3(STRIP.x - length / 2 - .025, DESK_TOP + height / 2, STRIP.z - width / 2 - .004);
    scene.add(tube([end, end.clone().add(new T.Vector3(0, .006, -.008)), new T.Vector3(end.x + .01, DESK_TOP + .07, .03), new T.Vector3(cordFrom.x, cordFrom.y - .07, .036),
        cordFrom.clone().setY(cordFrom.y - .025), cordFrom.clone().setY(cordFrom.y - .012)], mm(3.2), 0xf2f0ea, false));
    // Every lead's far plug, pushed down into its port.
    for (const id in PORTS) plugIn(scene, portAt(id), new T.Vector3(0, -1, 0), ['glowlings', 'digital-camera'].includes(id) ? 0x1b1b1f : CABLE);
}

// The Mini's shelf: a walnut plank on two black brackets, the Mini at its left end (its lead goes
// off that end), then the machined aluminium pawn, two textbooks lying flat with the
// machined bottle opener on them, and three blue printed planters of succulents on a white tray.
function shelf(scene, loader) {
    const add = (geometry, material, x, y, z, parent = scene) => {
        const mesh = new T.Mesh(geometry, material);
        mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true; parent.add(mesh); return mesh;
    };
    const top = SHELF.y, middle = SHELF.depth / 2;
    const wood = new T.MeshStandardMaterial({color: 0x3b2519, roughness: .45});
    add(new T.BoxGeometry(SHELF.width, .018, SHELF.depth), wood, SHELF.x, top - .009, middle);
    const iron = new T.MeshStandardMaterial({color: 0x1c1c1f, roughness: .5});
    for (const dx of [-.12, .12]) add(new T.BoxGeometry(.012, .06, .07), iron, SHELF.x + dx, top - .048, .035);

    // Two textbooks lying flat, their spines to the room: An Introduction to Mechanical Engineering
    // under Modern Communications Systems, each with its cover on top (assets/books/; until a cover's
    // picture is there, the board shows its colour) and a cream page block a little inside the boards.
    const pages = new T.MeshStandardMaterial({color: 0xe6dcc6, roughness: .95});
    const book = (x, y, z, [w, d, h], turn, colour, picture) => {
        const group = new T.Group(), board = .0022, plain = new T.MeshStandardMaterial({color: colour, roughness: .55});
        const front = new T.MeshStandardMaterial({color: colour, roughness: .45});
        texture(picture, map => { map.colorSpace = T.SRGBColorSpace; map.anisotropy = 8; front.map = map; front.color.set(0xffffff); front.needsUpdate = true; });
        add(new T.BoxGeometry(w, h - 2 * board, d - .006), pages, .002, h / 2, 0, group);
        add(new T.BoxGeometry(w, board, d), plain, 0, board / 2, 0, group);
        // The cover's picture on the top board's upper face: its left edge at the spine (-x), its top at -z.
        add(new T.BoxGeometry(w, board, d), [plain, plain, front, plain, plain, plain], 0, h - board / 2, 0, group);
        const spine = add(new T.CylinderGeometry(h / 2, h / 2, d, 24, 1, false, Math.PI, Math.PI), plain, -w / 2, h / 2, 0, group);
        spine.rotation.x = Math.PI / 2; spine.scale.set(.35, 1, 1);
        group.position.set(x, y, z); group.rotation.y = turn; scene.add(group);
        return y + h;
    };
    // Turned a quarter, so the spine (down the cover's height) runs along the shelf and faces the room.
    const stack = book(.82, top, middle, [.088, .11, .024], Math.PI / 2 + .04, 0x22327a, '../assets/books/intro-mechanical-engineering.jpg');
    const onTop = book(.822, stack, middle - .002, [.07, .098, .017], Math.PI / 2 - .06, 0x3a3060, '../assets/books/modern-communications-systems.jpg');

    // The planters: printed in blue with fine ribs twisting up them, on a white tray.
    const tray = new T.MeshStandardMaterial({color: 0xf4f4f2, roughness: .4});
    const trayX = .925;
    add(new T.BoxGeometry(.1, .006, .042), tray, trayX, top + .003, middle);
    const blue = new T.MeshStandardMaterial({color: 0x34508f, roughness: .55}), soil = new T.MeshStandardMaterial({color: 0x3a2a20, roughness: 1});
    const green = new T.MeshStandardMaterial({color: 0x5f8a5a, roughness: .6}), sage = new T.MeshStandardMaterial({color: 0x8aa27a, roughness: .6});
    const planter = (x, radius, tall) => {
        const geometry = new T.CylinderGeometry(1, 1, 1, 120, 16, true), at = geometry.attributes.position;
        for (let i = 0; i < at.count; i++) {
            const y = at.getY(i) + .5, angle = Math.atan2(at.getZ(i), at.getX(i));
            // Rounded under, widest a third up, a little in at the lip; the ribs twist as they climb.
            const r = radius * (.78 + .3 * Math.sin(Math.min(1, y * 1.5) * Math.PI / 2) - .06 * y) * (1 + .035 * Math.cos(angle * 36 + y * 5));
            at.setXYZ(i, Math.cos(angle) * r, y * tall, Math.sin(angle) * r);
        }
        geometry.computeVertexNormals();
        const pot = add(geometry, blue, x, top + .006, middle);
        pot.material = blue.clone(); pot.material.side = T.DoubleSide;
        add(new T.CircleGeometry(radius * .78, 32).rotateX(-Math.PI / 2), blue, x, top + .0062, middle);
        add(new T.CircleGeometry(radius * .9, 32).rotateX(-Math.PI / 2), soil, x, top + .006 + tall - .006, middle);
        return top + .006 + tall - .006;
    };
    // Left: a cluster of fat round leaves.
    let ground = planter(trayX - .032, .015, .034);
    for (let i = 0; i < 9; i++) {
        const a = i * 2.4, out = .004 + (i % 3) * .003;
        add(new T.SphereGeometry(.0045, 10, 8), sage, trayX - .032 + Math.cos(a) * out, ground + .003 + (i % 2) * .002, middle + Math.sin(a) * out);
    }
    // Middle: a spiky aloe standing up out of it.
    ground = planter(trayX, .016, .038);
    for (let i = 0; i < 12; i++) {
        const a = i * 2.4, lean = .25 + (i % 4) * .12, long = .03 - (i % 4) * .004;
        const blade = add(new T.ConeGeometry(.0028, long, 6), green, trayX + Math.cos(a) * .003, ground + long / 2, middle + Math.sin(a) * .003);
        blade.rotation.set(Math.sin(a) * lean, 0, -Math.cos(a) * lean); blade.scale.set(1, 1, .5);
    }
    // Right: a tiny rosette among pebbles.
    ground = planter(trayX + .032, .014, .03);
    for (let i = 0; i < 7; i++) add(new T.SphereGeometry(.0025, 8, 6), new T.MeshStandardMaterial({color: 0xcfc7b8, roughness: .8}), trayX + .032 + Math.cos(i * 2.4) * .008, ground + .001, middle + Math.sin(i * 2.4) * .008);
    for (let i = 0; i < 8; i++) {
        const a = i * .785, blade = add(new T.SphereGeometry(.004, 10, 8), new T.MeshStandardMaterial({color: 0x8b6f8c, roughness: .6}), trayX + .032 + Math.cos(a) * .003, ground + .004, middle + Math.sin(a) * .003);
        blade.scale.set(.6, 1.4, .5); blade.rotation.set(Math.sin(a) * .7, 0, -Math.cos(a) * .7);
    }

    // The pawn and the bottle opener, machined from aluminium (their Blender models, in metres). Bare
    // metal is what it reflects, and the room has no environment map, so they carry their own: the
    // room painted small round them (`roomReflection`).
    // Both are polished to a mirror: no tool marks left, the room sharp in them.
    const polished = new T.MeshStandardMaterial({color: 0xe4e7ea, metalness: 1, roughness: .035, envMap: roomReflection(), envMapIntensity: 1.25});
    const place = (file, x, y, z, turn) => settling.push(loader.loadAsync(`models/desk-props/${file}.glb`).then(({scene: model}) => {
        model.traverse(node => {
            if (!node.isMesh) return;
            // The pawn spun smooth from its profile; the opener (the LinkedIn banner's, its edges bevelled
            // and normals set in Blender) as it is.
            if (file === 'pawn') node.geometry = smoothTurned(node.geometry);
            node.material = polished; node.castShadow = node.receiveShadow = true;
        });
        model.rotation.y = turn; model.updateMatrixWorld(true);
        const box = new T.Box3().setFromObject(model);
        model.position.set(x - (box.min.x + box.max.x) / 2, y - box.min.y, z - (box.min.z + box.max.z) / 2);
        scene.add(model);
    }).catch(() => {}));
    place('pawn', MINI_X + .056, top, middle, 0);
    place('bottle-opener-linkedin', .822, onTop, middle, .43);
}

// A turned part's mesh made smooth: its profile read back from its own corners (the widest radius
// at each height round its axis, y), drawn as a curve and spun into a lathe of 128 sides, so the
// head is round and the flare sweeps instead of showing facets.
function smoothTurned(geometry) {
    geometry.computeBoundingBox();
    const box = geometry.boundingBox, cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2, at = geometry.attributes.position;
    const rings = new Map();
    for (let i = 0; i < at.count; i++) {
        const y = Math.round(at.getY(i) * 1e4) / 1e4, r = Math.hypot(at.getX(i) - cx, at.getZ(i) - cz);
        rings.set(y, Math.max(rings.get(y) ?? 0, r));
    }
    const profile = [...rings].sort((a, b) => a[0] - b[0]).map(([y, r]) => new T.Vector2(r, y));
    // Closed at both ends on the axis, the base flat.
    profile.unshift(new T.Vector2(0, profile[0].y)); profile.push(new T.Vector2(0, profile.at(-1).y));
    const curve = new T.SplineCurve(profile), points = curve.getSpacedPoints(400);
    points[0].x = points.at(-1).x = 0;
    return new T.LatheGeometry(points, 128).translate(cx, 0, cz);
}

// The room as polished metal on the desk sees it, painted on a small cube: warm plaster walls, the
// lamp-lit ceiling, the dark oak floor, the window behind with the city's lights in it and the floor
// lamp's glow. Plain canvases, so any renderer (the viewer's, the camera prop's lens) can use it.
function roomReflection() {
    const S = 256;
    const face = paint => { const c = Object.assign(document.createElement('canvas'), {width: S, height: S}), k = c.getContext('2d'); paint(k); return c; };
    const wall = (k, tone = '#9c8a7e') => { const g = k.createLinearGradient(0, 0, 0, S); g.addColorStop(0, '#6e625a'); g.addColorStop(.6, tone); g.addColorStop(.85, '#4a3a2e'); g.addColorStop(1, '#2a1a10'); k.fillStyle = g; k.fillRect(0, 0, S, S); };
    const glow = (k, x, y, r, colour) => { const g = k.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, colour); g.addColorStop(1, 'rgba(255,220,180,0)'); k.fillStyle = g; k.fillRect(0, 0, S, S); };
    const back = face(k => {   // the wall with the window
        wall(k);
        k.fillStyle = '#e8ddd0'; k.fillRect(S * .3, S * .12, S * .4, S * .5);
        k.fillStyle = '#100e16'; k.fillRect(S * .33, S * .15, S * .34, S * .44);
        for (let i = 0; i < 60; i++) { k.fillStyle = i % 3 ? '#ffc070' : '#fff0d8'; k.fillRect(S * .33 + (i * 37 % 43) / 43 * S * .33, S * .35 + (i * 53 % 29) / 29 * S * .23, 1.5, 1.5); }
        k.fillStyle = '#cdbfae'; k.fillRect(S * .3, S * .36, S * .4, 3); k.fillRect(S * .49, S * .15, 3, S * .44);
    });
    const left = face(k => { wall(k, '#b09a88'); glow(k, S * .7, S * .35, S * .35, 'rgba(255,236,210,1)'); });   // the floor lamp's drum
    const right = face(k => { wall(k, '#8a7a70'); glow(k, S * .3, S * .45, S * .15, 'rgba(255,245,230,.9)'); });  // the desk lamp
    const front = face(k => wall(k, '#7a6a60'));
    const up = face(k => { k.fillStyle = '#7d7068'; k.fillRect(0, 0, S, S); glow(k, S * .5, S * .5, S * .45, 'rgba(255,230,205,.8)'); });
    const down = face(k => { k.fillStyle = '#2c1a10'; k.fillRect(0, 0, S, S); k.fillStyle = '#22302a'; k.fillRect(S * .2, S * .3, S * .6, S * .4); });   // the oak and the green mat
    const cube = new T.CubeTexture([right, left, up, down, front, back]);   // +x, -x, +y, -y, +z (the room), -z (the window)
    cube.colorSpace = T.SRGBColorSpace; cube.needsUpdate = true;
    return cube;
}

// A balanced-arm desk lamp in white enamel, standing at `base` and shining down on `aim`: a heavy
// stepped round foot and a swivel collar; two arms, each a pair of flat bars pinned at both ends,
// with a chrome tension spring between the bars; a knuckle at the head and a vented conical shade
// rolled at its rim, a frosted bulb inside it. Built side-on (forward along z, up y, across x),
// then turned to face what it lights. Returns its spot light.
function deskLamp(scene, base, aim) {
    const lamp = new T.Group();
    const enamel = new T.MeshPhysicalMaterial({color: 0xf2f1ed, roughness: .2, clearcoat: 1, clearcoatRoughness: .06});
    const chrome = new T.MeshStandardMaterial({color: 0xe9e9ec, metalness: 1, roughness: .12});
    const dark = new T.MeshStandardMaterial({color: 0x2a2a2c, roughness: .6});
    const inner = new T.MeshStandardMaterial({color: 0xfbf6ec, roughness: .55, emissive: 0xffe9c8, emissiveIntensity: .35, side: T.BackSide});
    // The enamel and the springs reflect the room.
    enamel.envMap = chrome.envMap = roomReflection();
    const part = (geometry, material, at, turn) => {
        const mesh = new T.Mesh(geometry, material);
        mesh.position.copy(at); if (turn) mesh.quaternion.copy(turn);
        mesh.castShadow = mesh.receiveShadow = true; lamp.add(mesh); return mesh;
    };
    const along = (a, b) => new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    const across = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), Math.PI / 2);
    const P = (forward, up, side = 0) => new T.Vector3(side, up, forward);
    // The foot: cast and enamelled, stepped up to the collar.
    const foot = [[0, 0], [.084, 0], [.088, .003], [.088, .011], [.083, .016], [.056, .02], [.046, .027], [.02, .031], [0, .031]];
    part(new T.LatheGeometry(foot.map(([r, y]) => new T.Vector2(r, y)), 72), enamel, P(0, 0));
    part(new T.CylinderGeometry(.013, .017, .05, 40), enamel, P(0, .055));
    part(new T.CylinderGeometry(.019, .019, .006, 40), chrome, P(0, .081));
    const pins = [P(0, .1), P(.1, .31), P(.27, .45)], gap = .013;
    // A pin across both bars of an arm: a knuckle with a chrome cap at each end.
    const pin = at => {
        part(new T.CylinderGeometry(.01, .01, gap * 2 + .014, 24), enamel, at, across);
        for (const side of [-1, 1]) part(new T.CylinderGeometry(.0055, .0055, .003, 20), chrome, at.clone().setX(side * (gap + .0075)), across);
    };
    const arm = (a, b) => {
        for (const side of [-1, 1]) {
            const A = a.clone().setX(side * gap), B = b.clone().setX(side * gap);
            part(new T.BoxGeometry(.006, A.distanceTo(B) + .02, .02), enamel, A.clone().lerp(B, .5), along(A, B));
        }
        // The spring rides below the arm on two hooks, stretched over the middle of it.
        const d = b.clone().sub(a), off = new T.Vector3(0, -d.z, d.y).normalize().multiplyScalar(-.017);
        const s = a.clone().lerp(b, .2).add(off), e = a.clone().lerp(b, .74).add(off), length = s.distanceTo(e), turns = Math.round(length / .0021);
        const coil = Array.from({length: turns * 14 + 1}, (_, i) => { const t = i / (turns * 14), a = t * turns * Math.PI * 2; return new T.Vector3(Math.cos(a) * .0052, t * length, Math.sin(a) * .0052); });
        part(new T.TubeGeometry(new T.CatmullRomCurve3(coil), turns * 14, .00075, 6), chrome, s, along(s, e));
        for (const [end, k] of [[s, .2], [e, .74]]) {
            const on = a.clone().lerp(b, k);
            part(new T.CylinderGeometry(.0008, .0008, end.distanceTo(on), 8), chrome, end.clone().lerp(on, .5), along(end, on));
        }
    };
    pins.forEach(pin); arm(pins[0], pins[1]); arm(pins[1], pins[2]);
    lamp.position.copy(base); lamp.rotation.y = Math.atan2(aim.x - base.x, aim.z - base.z);
    scene.add(lamp); lamp.updateMatrixWorld(true);
    // The head, pointing from its knuckle at what it lights.
    const head = pins[2], down = lamp.worldToLocal(aim.clone()).sub(head).normalize(), turn = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, -1, 0), down);
    const neck = head.clone().addScaledVector(down, .018);
    part(new T.CylinderGeometry(.007, .007, .03, 20), enamel, head.clone().addScaledVector(down, .008), turn);
    const shade = [[.001, 0], [.026, 0], [.033, -.008], [.037, -.022], [.04, -.04], [.047, -.06], [.058, -.08], [.071, -.098], [.083, -.114], [.091, -.127], [.094, -.133], [.0925, -.137]];
    part(new T.LatheGeometry(shade.map(([r, y]) => new T.Vector2(r, y)), 72), enamel, neck, turn);
    part(new T.LatheGeometry(shade.slice(0, -2).map(([r, y]) => new T.Vector2(r * .975, y - .001)), 72), inner, neck, turn).castShadow = false;
    // The vents round the cap, dark slots through it.
    for (let i = 0; i < 12; i++) {
        const a = i / 12 * Math.PI * 2, slot = part(new T.BoxGeometry(.003, .009, .002), dark, new T.Vector3(), null);
        slot.position.set(Math.cos(a) * .0335, -.014, Math.sin(a) * .0335).applyQuaternion(turn).add(neck);
        slot.quaternion.copy(turn).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), -a));
    }
    const bulb = part(new T.SphereGeometry(.027, 32, 20), new T.MeshBasicMaterial({color: 0xfff5e2}), neck.clone().addScaledVector(down, .07));
    bulb.castShadow = false;
    lamp.updateMatrixWorld(true);
    const light = new T.SpotLight(0xffe4c8, 7, 3.2, .72, .6, 1.4);
    light.position.copy(lamp.localToWorld(neck.clone().addScaledVector(down, .1)));
    light.target.position.copy(aim);
    light.castShadow = true; light.shadow.mapSize.set(1024, 1024); light.shadow.bias = -.0004;
    scene.add(light, light.target);
    return light;
}
// A project from another viewer, standing on the desk where its own viewer puts it.
function stand(model, id) {
    const {spot, from, hang} = ON_DESK[id];
    model.rotation.y = Math.atan2(from[0], from[2]) - .3;
    model.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(model);
    model.position.set(spot[0] - (box.min.x + box.max.x) / 2, spot[1] - box.min.y + (hang ? .07 : 0), spot[2] - (box.min.z + box.max.z) / 2);
    model.traverse(node => { if (node.isMesh) node.castShadow = node.receiveShadow = true; });
    model.updateMatrixWorld(true);
}
// A MotionModule lying on the mat at x, turned `turn` from square, its Pi's end toward the wall.
function lay(model, x, z, turn) {
    model.rotation.set(-Math.PI / 2, -Math.PI / 2 + turn, 0, 'YXZ');
    model.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(model);
    model.position.set(x - (box.min.x + box.max.x) / 2, DESK_TOP + MAT - box.min.y, z - (box.min.z + box.max.z) / 2);
    model.traverse(node => { if (node.isMesh) node.castShadow = node.receiveShadow = true; });
    model.updateMatrixWorld(true);
}
// The MotionModule's case as printed: black PLA standing on its base, its layers showing, and the
// lettering cut 0.4 mm into its top (at 29.1 mm under the face at 29.5) filled in blue, printed
// in a second colour as the real one is.
const LETTERING = 0x2f6fe0;
function printedCase(model) {
    const mesh = named(model, /^COMPOUND$/);
    if (!mesh) return;
    const geometry = mesh.geometry.clone(), at = geometry.attributes.position;
    const index = geometry.index ? geometry.index.array : Array.from({length: at.count}, (_, i) => i);
    const letters = [], rest = [];
    for (let t = 0; t < index.length; t += 3) {
        const z = [0, 1, 2].map(k => at.getZ(index[t + k])), low = Math.min(...z), high = Math.max(...z);
        (low > .02905 && low < .02945 && high < .02955 ? letters : rest).push(index[t], index[t + 1], index[t + 2]);
    }
    geometry.setIndex([...rest, ...letters]);
    geometry.clearGroups(); geometry.addGroup(0, rest.length, 0); geometry.addGroup(rest.length, letters.length, 1);
    const base = new T.Vector3(0, 0, -1);
    mesh.geometry = geometry;
    mesh.material = [pei({color: new T.Color(0x141416)}, base, {roughness: .6}), pei({color: new T.Color(LETTERING)}, base, {roughness: .5})];
}
const named = (root, pattern) => { let found = null; root.traverse(node => { if (!found && node.isMesh && pattern.test(node.name || node.parent?.name)) found = node; }); return found; };

// Everything on and over the desk, live. `except` is the project its own viewer builds itself; the
// projects of `detail` load in full, the rest in their light versions.
export async function furnish(scene, revision, {except = null, detail = []} = {}) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const load = id => loader.loadAsync(`models/${revision}/${id}/${detail.includes(id) ? 'assembly' : 'light'}.glb`).then(g => g.scene);
    const others = ['digital-camera', 'glowlings', 'motion-module', 'motion-module-mini'].filter(id => id !== except);
    const [board, ...loaded] = await Promise.all([load('trainui-xl'), ...others.map(load)]);
    const props = Object.fromEntries(others.map((id, i) => [id, loaded[i]]));
    // The three swerve modules, loading while the rest is built: their files, and whether they stand z-up.
    const swerves = Promise.all(SWERVES.map(([id, file, zUp]) => loader.loadAsync(file.replace('$', revision))
        .then(g => ({id, model: g.scene, zUp, parser: g.parser}), () => null)));
    strip(scene);

    board.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(board);
    // Its back flat on the wall, its bottom edge at BOARD_Y.
    board.position.set(BOARD_X, BOARD_Y - box.min.y, -box.min.z);
    board.traverse(node => { if (node.isMesh) node.castShadow = node.receiveShadow = true; });
    scene.add(board);
    board.updateMatrixWorld(true);
    // The case was printed face down on a textured sheet: its front, the way the room looks at it.
    board.traverse(node => {
        if (!node.isMesh || !/^COMPOUND/.test(node.name || node.parent?.name)) return;
        const front = new T.Vector3(0, 0, 1).applyMatrix3(new T.Matrix3().setFromMatrix4(node.matrixWorld).invert()).normalize();
        node.material = pei(node.material, front);
    });
    const display = named(board, /^display_screen/);
    const surface = Object.assign(document.createElement('canvas'), {width: TRAIN_SCREEN.width, height: TRAIN_SCREEN.height});
    const train = createTrainScreen(surface);
    const texture = screenTexture(display, surface);
    const glow = new T.PointLight(0x7f9cff, .04, .9, 2);
    glow.position.set(BOARD_X, BOARD_Y + .17, .12);
    scene.add(glow);
    // What is clicked to pick the board: its case and screen, not its lead.
    const caseBox = new T.Box3().setFromObject(display);
    board.traverse(node => { if (node.isMesh && /^COMPOUND/.test(node.name || node.parent?.name)) caseBox.union(new T.Box3().setFromObject(node)); });

    // Its lead: pushed home in the inlet, then straight down the wall to the desk.
    const inlet = board.localToWorld(new T.Vector3(mm(INLET[0]), mm(INLET[1]), mm(INLET[2])));
    const top = plugIn(scene, inlet, new T.Vector3(0, 1, 0));
    const wallZ = laneZ('trainui-xl');
    scene.add(tube(cablePath('trainui-xl', [top, top.clone().add(new T.Vector3(0, -.03, 0)), new T.Vector3(top.x, top.y - .12, wallZ),
        new T.Vector3(top.x, DESK_TOP + .05, wallZ), new T.Vector3(top.x - .004, LANE_Y + .004, wallZ)])));

    // TrainUI Mini standing on the desk, its e-paper showing the same trains, its lead from the port
    // on top back over to the wall and down.
    const mini = new T.Group();
    const [mw, mh, md] = MINI, outline = new T.Shape(), r = .004;
    outline.moveTo(-mw / 2 + r, -mh / 2);
    for (const [x, y, a] of [[mw / 2 - r, -mh / 2 + r, -Math.PI / 2], [mw / 2 - r, mh / 2 - r, 0], [-mw / 2 + r, mh / 2 - r, Math.PI / 2], [-mw / 2 + r, -mh / 2 + r, Math.PI]])
        outline.absarc(x, y, r, a, a + Math.PI / 2);
    const shell = new T.ExtrudeGeometry(outline, {depth: md - .002, bevelEnabled: true, bevelThickness: .001, bevelSize: .001, bevelSegments: 3, curveSegments: 6});
    shell.translate(0, 0, -md / 2 + .001);
    const caseMesh = new T.Mesh(shell, pei({color: new T.Color(0x18181b)}, new T.Vector3(0, 0, 1)));
    mini.add(caseMesh);
    const bezel = new T.Mesh(new T.BoxGeometry(.058, .03, .001), new T.MeshStandardMaterial({color: 0xe8e8e4, roughness: .6}));
    bezel.position.set(-.001, -.001, md / 2 + .0002);
    const paper = Object.assign(document.createElement('canvas'), {width: 250, height: 122});
    const miniScreen = createMiniScreen(paper, train.state);
    const ink = new T.CanvasTexture(paper);
    ink.colorSpace = T.SRGBColorSpace; ink.magFilter = T.NearestFilter; ink.anisotropy = 8;
    const epaper = new T.Mesh(new T.PlaneGeometry(.0515, .0251), new T.MeshStandardMaterial({map: ink, emissiveMap: ink, emissive: 0xffffff, emissiveIntensity: .35, roughness: .85}));
    epaper.position.set(-.001, -.001, md / 2 + .0008);
    mini.add(bezel, epaper);
    mini.position.set(MINI_X, SHELF.y + mh / 2 + .001, SHELF.depth / 2 + .005);
    mini.traverse(node => { node.castShadow = node.receiveShadow = !!node.isMesh; });
    scene.add(mini);
    shelf(scene, loader);
    mini.updateMatrixWorld(true);
    // Its lead from the port on top over to the shelf's left end, then down the wall to the desk.
    const miniTop = plugIn(scene, mini.localToWorld(new T.Vector3(0, mh / 2 + .001, 0)), new T.Vector3(0, -1, 0));
    const miniLane = laneZ('mini'), down = SHELF.x - SHELF.width / 2 - .012;
    scene.add(tube(cablePath('mini', [miniTop, miniTop.clone().add(new T.Vector3(0, .02, 0)), new T.Vector3(down + .015, miniTop.y + .025, .025),
        new T.Vector3(down, SHELF.y, miniLane), new T.Vector3(down, SHELF.y - .2, miniLane), new T.Vector3(down, DESK_TOP + .03, miniLane), new T.Vector3(down, LANE_Y + .003, miniLane)])));

    // The camera and Star where their own viewers put them; Star on its printed stand, its face live
    // and its lead plugged in.
    const ticks = [];
    // Star's body and the camera's case both in the same black nylon.
    for (const prop of [props.glowlings, props['digital-camera']]) prop?.traverse(node => { if (node.isMesh && (node.material.name === 'Case black PLA' || /^full.case$/.test(node.name))) node.material = nylon(); });
    if (props['digital-camera']) { stand(props['digital-camera'], 'digital-camera'); scene.add(props['digital-camera']); cameraLead(scene, props['digital-camera']); }
    if (props.glowlings) {
        const star = props.glowlings;
        // Its carabiner turned about its bend (x 0, y 60.5, z -6.4 mm, as in Star's own viewer) to
        // point straight up, before it is stood, so it hangs from the hook as it does there.
        star.updateMatrixWorld(true);
        const swing = new T.Group(), links = [], loop = new T.Box3();
        swing.position.set(0, mm(60.5), mm(-6.4)); star.add(swing); swing.updateMatrixWorld(true);
        star.traverse(node => { if (node.isMesh && /^Carabiner/i.test(node.name)) links.push(node); });
        for (const node of links) loop.expandByObject(node);
        const rest = star.worldToLocal(loop.getCenter(new T.Vector3())).sub(swing.position).normalize();
        for (const node of links) swing.attach(node);
        if (links.length) swing.quaternion.setFromUnitVectors(rest, new T.Vector3(0, 1, 0));
        stand(star, 'glowlings'); scene.add(star); star.updateMatrixWorld(true);
        const body = new T.Box3().setFromObject(star), turned = star.rotation.y, top = new T.Box3();
        for (const node of links) top.expandByObject(node);
        // The hook straight over the bend, where the carabiner's far end rests (3 mm inside its tip).
        const bend = swing.getWorldPosition(new T.Vector3());
        const holder = new T.Group(), tall = (links.length ? top.max.y - mm(3) : body.max.y) + .004 - ON_DESK.glowlings.spot[1];
        const hook = links.length ? new T.Vector3(bend.x, ON_DESK.glowlings.spot[1], bend.z) : new T.Vector3((body.min.x + body.max.x) / 2, ON_DESK.glowlings.spot[1], (body.min.z + body.max.z) / 2);
        const size = body.getSize(new T.Vector3());
        holder.add(starStand(tall, Math.max(size.x, size.z) / 2 + .01));
        holder.position.copy(hook); holder.rotation.y = turned; scene.add(holder);
        const face = named(star, /^TFT.screen/i);
        if (face) import('./glowlings-face.js').then(m => {
            const canvas = Object.assign(document.createElement('canvas'), {width: 240, height: 240});
            const eyes = m.createStarFace(canvas), map = screenTexture(face, canvas);
            ticks.push(time => { eyes.update(time); map.needsUpdate = true; });
        });
        const tail = plugIn(scene, star.localToWorld(new T.Vector3(mm(.1), mm(4.1), mm(3.25))), new T.Vector3(0, 1, 0).applyQuaternion(star.quaternion), 0x1b1b1f);
        scene.add(tube(cablePath('glowlings', starDrop(tail, holder)), mm(1.75), 0x1b1b1f));
    }
    // Both MotionModules on the mat, turned 45° each way with their Pis' ends toward the wall, a
    // brushed gearmotor on each motor driver and two servos on the servo board.
    const modules = {'motion-module': [.32, .22, Math.PI / 8], 'motion-module-mini': [.42, .46, -Math.PI / 8]};
    for (const [id, [x, z, turn]] of Object.entries(modules)) {
        const model = props[id];
        if (!model) continue;
        printedCase(model);
        model.userData.size = new T.Box3().setFromObject(model).getSize(new T.Vector3());
        lay(model, x, z, turn); scene.add(model);
        wireModule(model, loader, MOTORS[id], id === 'motion-module' ? ['2004-0025-0001', '2000-0025-0003'] : ['2004-0025-0002'], id === 'motion-module' ? 0 : -53.3);
    }

    // The swerve modules in a row in the middle of the mat, each lying on its side with its wheel
    // turned face-on to the viewer, finished as their real metals and plastics (finish.js),
    // reflecting the room. Their motor leads and zip ties are left off: the desk shows the modules.
    const reflection = roomReflection();
    for (const item of await swerves) {
        if (!item) continue;
        const {id, model, zUp, parser} = item;
        const named = (node, re) => { for (let n = node; n && n !== model; n = n.parent) if (re.test(n.name)) return true; return false; };
        await dressSwerve(model, id, reflection);
        realistic(model, {envMap: reflection});
        if (SIMULATED.includes(id)) await simulatedParts(model, id, parser, revision).catch(error => console.warn('Desk pod stays still', error));
        const [, , , [x, z, turn]] = SWERVES.find(s => s[0] === id);
        model.rotation.set(zUp ? -Math.PI / 2 : 0, 0, 0);
        const tip = new T.Group(), holder = new T.Group(); tip.add(model); holder.add(tip);
        holder.updateMatrixWorld(true);
        // shortcut: anything over a metre across was exported in millimetres.
        if (new T.Box3().setFromObject(holder).getSize(new T.Vector3()).length() > 1) { model.scale.setScalar(.001); holder.updateMatrixWorld(true); }
        // The wheel (its tread, or goBILDA's Colson) is thinnest along its axle; that axle is turned
        // to face the viewer and the steering axis laid along the desk.
        const WHEEL = /colson[ _]wheel|^tread|^wheel([ _]\(|$)/i, SHAFT = /^wheel[ _]shaft/i;
        const wheel = new T.Box3();
        model.traverse(node => { if (node.isMesh && named(node, WHEEL)) wheel.expandByObject(node); });
        // With no wheel by name (the A301's is a vendor part), its shaft: longest along the axle.
        const shaft = new T.Box3();
        if (wheel.isEmpty()) model.traverse(node => { if (node.isMesh && named(node, SHAFT)) shaft.expandByObject(node); });
        if (!wheel.isEmpty() || !shaft.isEmpty()) {
            const size = (wheel.isEmpty() ? shaft : wheel).getSize(new T.Vector3()).toArray();
            const thin = size.indexOf(wheel.isEmpty() ? Math.max(...size) : Math.min(...size));
            const axle = new T.Vector3().setComponent(thin, 1), up = new T.Vector3(0, 1, 0);
            if (thin === 1) up.set(1, 0, 0); // a wheel lying flat already: lay it over the other way
            const from = new T.Matrix4().makeBasis(up, axle, up.clone().cross(axle));
            const to = new T.Matrix4().makeBasis(new T.Vector3(1, 0, 0), new T.Vector3(0, 0, 1), new T.Vector3(0, -1, 0));
            const facing = new T.Quaternion().setFromRotationMatrix(to.multiply(from.invert()));
            // Round its axle, whichever quarter turn sits it lowest: lying on its side. Even turns keep
            // the steering axis flat, so they win near-ties (the A301 is as wide as it is tall).
            const tall = k => { tip.quaternion.setFromAxisAngle(new T.Vector3(0, 0, 1), k * Math.PI / 2).multiply(facing); holder.updateMatrixWorld(true); return new T.Box3().setFromObject(holder).getSize(new T.Vector3()).y * (k % 2 ? 1.1 : 1); };
            const low = [0, 1, 2, 3].reduce((best, k) => tall(k) < tall(best) - 1e-4 ? k : best);
            tall(low);
            // And the wheel's side toward the viewer, not behind the rest of it.
            const at = new T.Box3(), parts = wheel.isEmpty() ? SHAFT : WHEEL;
            model.traverse(node => { if (node.isMesh && named(node, parts)) at.expandByObject(node); });
            if (at.getCenter(new T.Vector3()).z < new T.Box3().setFromObject(holder).getCenter(new T.Vector3()).z) tip.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI));
        }
        holder.rotation.y = turn; holder.updateMatrixWorld(true);
        const box = new T.Box3().setFromObject(holder);
        holder.position.set(x - (box.min.x + box.max.x) / 2, DESK_TOP + MAT - box.min.y, z - (box.min.z + box.max.z) / 2);
        scene.add(holder); props[id] = holder;
        holder.traverse(node => { if (node.isMesh) { node.receiveShadow = true; node.castShadow = !node.userData.clear; } });
    }
    // The last pod moved to stand as far from the middle one as the middle one does from the first.
    const row = SWERVES.map(([id]) => props[id]).filter(Boolean);
    if (row.length === 3) {
        const [a, b, c] = row.map(h => new T.Box3().setFromObject(h));
        row[2].position.x += (b.min.x - a.max.x) - (c.min.x - b.max.x);
        row[2].updateMatrixWorld(true);
    }

    let drawn = 0;
    const update = time => {
        if (time - drawn > 250) { drawn = time; train.update(time); texture.needsUpdate = true; }
        // The e-paper is asked every frame: a full refresh flashes faster than the board redraws.
        if (miniScreen.update(time)) ink.needsUpdate = true;
        for (const tick of ticks) tick(time);
    };
    // What a click in the whole desk's view picks, and which viewer it opens.
    // TrainUI is the XL and the Mini together: a pointer on either outlines both.
    const trainui = [board, mini];
    // `about` is what the sidebar names while it is looked at: the Minis are their own.
    const pick = [{id: 'trainui-xl', box: caseBox, object: trainui}, {id: 'trainui-xl', about: 'trainui-mini', box: new T.Box3().setFromObject(caseMesh), object: trainui}];
    for (const [id, model] of Object.entries(props)) pick.push({id: id === 'motion-module-mini' ? 'motion-module' : id, about: id === 'motion-module' ? 'motionmodule' : id, box: ownBox(model), object: model});
    return {board, box, mini, trainui, display, epaper, caseMesh, caseBox, props, pick, update};
}
// The swerve modules on the desk: viewer id, file ($ the revision), z-up, and where (x, z, turn).
// Every project on the desk is first looked at where it lies, and opened on a second click; the
// swerve pods, which have no room of their own, are picked up there and then (`openHere`).
export const visitFirst = () => true;
const isPod = id => SWERVES.some(s => s[0] === id);
// A mesh holding a pod's two flat plates (and whatever else came in its body) split into its
// solids: the plate nearer the wheel keeps its own colour, finished as aluminium; the one farther
// from it (wheel, in the mesh's own frame) is clear acrylic.
function splitPlates(mesh, wheel, envMap) {
    if (!mesh.geometry.index) return;
    const shells = solidGeometries(mesh.geometry).map(geometry => {
        const box = new T.Box3(), v = new T.Vector3(), p = geometry.attributes.position;
        for (const i of geometry.index.array) box.expandByPoint(v.fromBufferAttribute(p, i));
        // (Quantised exports keep their sizes in the mesh's scale.)
        const size = box.getSize(new T.Vector3()).multiply(mesh.scale), sides = size.toArray().sort((a, b) => a - b);
        return {geometry, size, plate: sides[0] < .008 && sides[1] > .03, far: box.getCenter(new T.Vector3()).distanceTo(wheel)};
    });
    const flat = shells.filter(shell => shell.plate).sort((a, b) => a.far - b.far);
    if (flat.length < 2) return;
    const top = flat.at(-1);
    const clear = new T.MeshPhysicalMaterial({color: 0xe8eef1, roughness: .05, metalness: 0, clearcoat: 1, transparent: true, opacity: .22, depthWrite: false, envMap, side: T.DoubleSide});
    const parent = mesh.parent;
    for (const shell of shells) {
        const part = new T.Mesh(shell.geometry, shell === top ? clear : mesh.material);
        part.name = shell === top ? 'Acrylic top plate' : mesh.name;
        part.userData.clear = shell === top;
        part.position.copy(mesh.position); part.quaternion.copy(mesh.quaternion); part.scale.copy(mesh.scale);
        parent.add(part);
    }
    parent.remove(mesh);
}
// The differential pod as built. Its blue parts are printed (layer lines, finish.js); its bottom
// plate is aluminium, its top clear acrylic, its side plates tinted acrylic, its V-groove bearings
// steel, its Colson AndyMark's grey hub and black tread. Each of its
// eight V-wheel stacks (four round the turntable, four at the plate corners) gets the M3 bolt the
// file leaves out, through both plates, the corner ones with a socket head on top and a nut below.
// A pod's goBILDA 5203s are the motors lying by the Motion Module Mini, with the same finishes; the
// differential pod also gets its acrylic, printed parts and M3 hardware. The desk and the pod's own
// viewer (inspection.js) both dress it so.
// The coax pod out of the Kiwi V2's export: its front pod and drive belt, its steering bearing
// seated. Done once (`trimmed`), whoever asks first, the desk or the viewer (readAssembly).
export function trimKiwiPod(model) {
    if (model.userData.trimmed) return;
    seatKiwiBearings(model);
    model.updateMatrixWorld(true);
    const assembly = model.children[0];
    for (const child of [...assembly.children]) {
        const front = new T.Box3().setFromObject(child).getCenter(new T.Vector3()).z > .05;
        if (!(front && /^(New Moduel v1|Drive belt)/.test(child.name.replace(/_/g, ' ')))) assembly.remove(child);
    }
    model.userData.trimmed = true;
}
// A swerve module dressed as it is on the desk, the same for the desk and for its viewer's
// simulation (inspection.js): its loose leads and zip ties off, its plates split into the aluminium
// one under the wheel and the clear acrylic one, and its hardware and finishes (`dressPod`).
export async function dressSwerve(model, id, reflection = null) {
    const named = (node, re) => { for (let n = node; n && n !== model; n = n.parent) if (re.test(n.name)) return true; return false; };
    if (id === 'kiwi-pod') trimKiwiPod(model);
    const loose = [];
    // (The loader writes the parts' spaces as underscores.)
    model.traverse(node => { if (/^(zip[ _]tie|motor[ _]lead)/i.test(node.name)) loose.push(node); });
    loose.forEach(node => node.removeFromParent());
    // The geared A301's file leaves its plates and wheel unnamed (COMPOUND_1 is both plates,
    // COMPOUND_2 the tyre); the coax pod's plates are its COMPOUND. Of the two 1/4" plates the
    // bottom one, carrying the pod's bearing, is aluminium; the top is clear acrylic.
    if (id === 'swerve') model.traverse(node => { if (node.name === 'COMPOUND_2') node.name = 'Tire'; });
    const plates = [];
    model.traverse(node => { if (node.isMesh && (id === 'swerve' ? node.name === 'COMPOUND_1' : id === 'kiwi-pod' && named(node, /^COMPOUND$/))) plates.push(node); });
    let tyre = null;
    model.updateMatrixWorld(true);
    model.traverse(node => { if (!tyre && node.isMesh && named(node, /^(Tire|Tread)/)) tyre = new T.Box3().setFromObject(node).getCenter(new T.Vector3()); });
    if (tyre) for (const mesh of plates) splitPlates(mesh, mesh.worldToLocal(tyre.clone()), reflection);
    await dressPod(model, id, reflection);
}
export async function dressPod(model, id, reflection = null) {
    if (id === 'gobilda-swerve') await buttonHead();
    const named = (node, re) => { for (let n = node; n && n !== model; n = n.parent) if (re.test(n.name)) return true; return false; };
    const motorMade = new Map();
    model.traverse(node => {
        if (!node.isMesh || !named(node, /5203-|5000-000|5103[ _-]/i)) return;
        let part = node;
        while (part && part !== model && !MOTOR_FINISH.some(([pattern]) => pattern.test(part.name))) part = part.parent;
        const finish = part && part !== model && MOTOR_FINISH.find(([pattern]) => pattern.test(part.name))?.[1];
        if (!finish) return;
        if (!motorMade.has(finish)) motorMade.set(finish, Object.assign(finish.clone(), {envMap: finish.metalness > .5 ? reflection : null, userData: {finish: 'motor'}}));
        node.material = motorMade.get(finish);
    });
    if (id === 'gobilda-swerve') finishDiffPod(model, reflection);
}
function finishDiffPod(model, envMap) {
    model.updateMatrixWorld(true);
    const box = node => new T.Box3().setFromObject(node);
    const meshes = []; model.traverse(node => { if (node.isMesh) meshes.push(node); });
    const under = (node, re) => { for (let n = node; n && n !== model; n = n.parent) if (re.test(n.name)) return true; return false; };
    const clear = new T.MeshPhysicalMaterial({color: 0xe8eef1, roughness: .05, metalness: 0, clearcoat: 1, transparent: true, opacity: .22, depthWrite: false, envMap, side: T.DoubleSide});
    const tinted = new T.MeshPhysicalMaterial({color: 0x9aa3ab, roughness: .05, metalness: 0, clearcoat: 1, transparent: true, opacity: .38, depthWrite: false, envMap, side: T.DoubleSide});
    const steel = new T.MeshStandardMaterial({color: 0xb9bdc3, roughness: .3, metalness: 1, envMap});
    steel.userData.finish = 'steel';
    let top = null, bottom = null;
    for (const mesh of meshes) {
        if (under(mesh, /^Top_Plate/)) { mesh.material = clear; mesh.userData.clear = true; top = box(mesh); continue; }
        if (under(mesh, /^Bottom_Plate/)) { mesh.material = Object.assign(mesh.material.clone(), {color: new T.Color(.8, .8, .8)}); bottom = box(mesh); continue; }
        if (under(mesh, /^Pulley_v2/)) { mesh.material = steel; continue; }
        if (under(mesh, /^(SOLID005|Autism_Copy)$/)) { mesh.material = tinted; mesh.userData.clear = true; continue; }
        if (mesh.material.color.getHexString() === '303b96') mesh.name += '_printed';
    }
    if (!top || !bottom) return;
    // The stacks' axes, from their V-wheels (top and bottom ones share x and y).
    const axes = [];
    for (const mesh of meshes) if (under(mesh, /^Pulley_v2/)) {
        const c = box(mesh).getCenter(new T.Vector3());
        if (!axes.some(a => Math.hypot(a.x - c.x, a.y - c.y) < .003)) axes.push(c);
    }
    // Every V-groove stack: an M3 screw, its shank through the bearings and both plates, and a nut.
    // The turntable's four are countersunk flat heads, flush in the plate's countersinks, with the CAD's
    // locknuts on top; they are carried by the turntable (its module), so they steer with it. (They
    // stand in for the CAD's own short flat heads.)
    for (const mesh of meshes) if (under(mesh, /^M3_Flat_Head/)) mesh.removeFromParent();
    const UP = new T.Vector3(0, 0, 1), DOWN = new T.Vector3(0, 0, -1);
    let turntable = null; model.traverse(node => { if (!turntable && /^stupid_2/.test(node.name)) turntable = node; });
    for (const {x, y} of axes) {
        const locknut = meshes.some(m => under(m, /^M3_33mm_Locknut/) && Math.hypot(box(m).getCenter(new T.Vector3()).x - x, box(m).getCenter(new T.Vector3()).y - y) < .003);
        const foot = new T.Vector3(x, y, bottom.min.z), length = top.max.z - bottom.min.z + (locknut ? .0045 : .003);
        // The turntable's four: head below, the CAD's locknut on top. The corner four: head on top, nut below.
        if (locknut) { const screw = m3(model, steel, foot, DOWN, length, true); turntable?.attach(screw); }
        else { m3(model, steel, new T.Vector3(x, y, top.max.z), UP, length); model.add(m3Nut(steel, foot, DOWN)); }
    }
    // The row of holes through the printed frame beside the motors: a bolt up from below, a nut on top.
    for (const mesh of meshes) {
        if (!under(mesh, /^SOLID001/)) continue;
        const frame = box(mesh), centre = frame.getCenter(new T.Vector3());
        for (const {at} of holesIn(mesh, new T.Vector3(centre.x, centre.y, -10))) {
            if (axes.some(a => Math.hypot(a.x - at.x, a.y - at.y) < .004)) continue;
            m3(model, steel, new T.Vector3(at.x, at.y, frame.min.z), DOWN, frame.max.z - frame.min.z + .003);
            model.add(m3Nut(steel, new T.Vector3(at.x, at.y, frame.max.z), UP));
        }
    }
    // The acrylic is screwed to the printed frame through its own holes: an M3 x 10 button head in
    // each hole of the top and side plates that no V-groove stack passes through.
    for (const mesh of meshes) {
        if (!(under(mesh, /^Top_Plate/) || under(mesh, /^(SOLID005|Autism_Copy)$/))) continue;
        for (const {at, out} of holesIn(mesh, box(model).getCenter(new T.Vector3())))
            if (!axes.some(a => Math.hypot(a.x - at.x, a.y - at.y) < .004 && out.z !== 0)) m3(model, steel, at, out, .01);
    }
}
// An M3 button-head screw (ISO 7380: 5.7 mm head, 1.65 mm tall, domed) whose head sits on a face at
// `at` facing `out`, its shank running `length` back in.
// The button head itself, from the vendor's STEP of an M3 x 4 hex socket button head (ISO 7380):
// only its head, turned so it stands up +Y from its bearing face (the shank is drawn to length).
let BUTTON_HEAD = null, headLoad = null;
function buttonHead() {
    headLoad ||= new GLTFLoader().loadAsync('models/desk-props/m3-button-head.glb').then(gltf => {
        let mesh = null; gltf.scene.traverse(node => { if (!mesh && node.isMesh) mesh = node; });
        const g = mesh.geometry.clone().rotateX(-Math.PI / 2), p = g.attributes.position, keep = [];
        const index = g.index.array;
        for (let i = 0; i < index.length; i += 3) if ([0, 1, 2].every(k => p.getY(index[i + k]) > -1e-6)) keep.push(index[i], index[i + 1], index[i + 2]);
        g.setIndex(keep);
        BUTTON_HEAD = g;
    }, () => {}); // shortcut: unloaded, the lathe head below stands in
    return headLoad;
}
// `flat`: an ISO 10642 countersunk flat head instead (6 mm across, its 90° cone 1.7 mm deep), its
// top flush with the face, its socket sunk 1.2 mm into it.
function m3(parent, material, at, out, length, flat = false) {
    const head = new T.LatheGeometry((flat ? [[0, -.0017], [.0015, -.0017], [.003, 0], [.0013, 0], [.0013, -.0012], [0, -.0012]]
        : [[0, 0], [.00285, 0], [.00285, .0003], [.0026, .0009], [.0019, .00145], [.001, .00163], [0, .00165]]).map(([r, h]) => new T.Vector2(r, h)), 24);
    const shank = new T.CylinderGeometry(.0015, .0015, length, 12).translate(0, -length / 2, 0);
    // (Labelled, so the pod's viewer lists them as parts.)
    const screw = new T.Group(); screw.name = screw.userData.label = flat ? 'M3 flat head screw' : 'M3 button head screw';
    screw.add(new T.Mesh(!flat && BUTTON_HEAD || head, material), new T.Mesh(shank, material));
    screw.position.copy(at); screw.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), out.clone().normalize());
    parent.add(screw);
    return screw;
}
// An M3 hex nut (5.5 mm across flats, 2.4 mm thick) sitting on a face at `at`, facing `out`.
function m3Nut(material, at, out) {
    const nut = new T.Mesh(new T.CylinderGeometry(.0055 / Math.sqrt(3), .0055 / Math.sqrt(3), .0024, 6).translate(0, .0012, 0), material);
    nut.name = nut.userData.label = 'M3 nut'; nut.position.copy(at); nut.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), out.clone().normalize());
    return nut;
}
// The M3 clearance holes in a plate: the small round loops in its outer face (the face away from
// `inside`), each as its centre on that face and the face's outward direction.
function holesIn(mesh, inside) {
    const p = mesh.geometry.attributes.position, index = mesh.geometry.index?.array;
    if (!index) return [];
    const world = []; for (let i = 0; i < p.count; i++) world.push(new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld));
    const bounds = new T.Box3().setFromPoints(world), size = bounds.getSize(new T.Vector3());
    const k = size.x < size.y ? (size.x < size.z ? 0 : 2) : (size.y < size.z ? 1 : 2);
    const lo = bounds.min.getComponent(k), hi = bounds.max.getComponent(k);
    const outer = Math.abs(hi - inside.getComponent(k)) > Math.abs(lo - inside.getComponent(k)) ? hi : lo;
    const out = new T.Vector3().setComponent(k, outer === hi ? 1 : -1);
    // Weld the face's corners, then its boundary edges (used by one triangle only) make its loops.
    const ids = new Map(), points = [], id = i => { const key = world[i].toArray().map(v => Math.round(v * 2e5)).join(); if (!ids.has(key)) { ids.set(key, points.length); points.push(world[i]); } return ids.get(key); };
    const edges = new Map();
    for (let t = 0; t < index.length; t += 3) {
        const tri = [index[t], index[t + 1], index[t + 2]];
        if (tri.some(i => Math.abs(world[i].getComponent(k) - outer) > 5e-5)) continue;
        const [a, b, c] = tri.map(id);
        for (const [u, v] of [[a, b], [b, c], [c, a]]) { const key = u < v ? u + ',' + v : v + ',' + u; edges.set(key, (edges.get(key) || 0) + 1); }
    }
    const parents = points.map((_, i) => i), root = i => { while (parents[i] !== i) i = parents[i] = parents[parents[i]]; return i; };
    const used = new Set();
    for (const [key, count] of edges) if (count === 1) { const [u, v] = key.split(',').map(Number); parents[root(u)] = root(v); used.add(u); used.add(v); }
    const loops = new Map();
    for (const i of used) { const r = root(i); if (!loops.has(r)) loops.set(r, []); loops.get(r).push(points[i]); }
    const holes = [];
    for (const loop of loops.values()) {
        const at = loop.reduce((sum, q) => sum.add(q), new T.Vector3()).divideScalar(loop.length);
        const radii = loop.map(q => q.distanceTo(at));
        if (loop.length >= 6 && Math.min(...radii) > .0012 && Math.max(...radii) < .0021) holes.push({at, out});
    }
    return holes;
}
const SWERVES = [['swerve', 'models/$/a301-swerve/assembly.glb', false, [-.27, .37, Math.PI / 4]],
    ['kiwi-pod', 'models/$/kiwi-v2/assembly.glb', false, [-.11, .37, .15]],
    ['gobilda-swerve', 'models/$/gobilda-swerve/assembly.glb', true, [.06, .37, .15]]];
// A MotionModule's motors and servos, in its own millimetres (its top up its z, the case's floor
// at z -8.3), from the vendors' own CAD: goBILDA 5203-2402-0003 Yellow Jacket motors, the Axon
// MINI MK2 servos (2004-0025-0001, -0002) and the goBILDA 2000-0025-0003 servo, lying about the
// mat. Each motor driver is a dual H-bridge board (blue M1 and M2 screw terminals, a black Vin)
// whose terminals face out of a 32 by 8 mm slot in the case's side (x 56-88 and 112-144, z 5-13)
// under its label; a motor's red and black leads go straight into its M1 terminal. The servo
// board's header (ground, power, signal at x 156.8, 159.3, 161.9 on the full one) takes the
// servos' plugs: channel 0's is in the case's own CAD, channel 1's a copy of it.
const DRIVERS = [[56, -1], [56, 1], [112, -1], [112, 1]]; // slot's low x, side (-1 the front wall at y -54.2, +1 the back at 46.3)
// Where each driver's motor lies on the desk, scattered on the mat: its middle's x and z and the
// way its shaft points (degrees round from +x toward the viewer), the full module's then the Mini's.
// Two to a driver, on its M1 and M2.
const MOTORS = {
    // World x, z and heading of each. The full module, at the back, keeps one motor on each of two
    // drivers, behind and beside it; the Mini's four lie fanned out round it at the desk's right end.
    'motion-module': [[], [[.2, .19, 175]], [], [[.47, .16, 5]]],
    'motion-module-mini': [[[.29, .53, 185], [.3, .43, 170]], [[.54, .36, 80], [.55, .52, 100]]]};
// The 5203's parts by name: yellow can (its jacket and the can under it, yellow all round), black
// encoder cap, aluminium gearbox, steel shafts.
const metal = (color, roughness, metalness = 1) => new T.MeshStandardMaterial({color, roughness, metalness});
const MOTOR_FINISH = [
    [/motor.shield|body/, metal(0xf2b316, .42, .15)], [/encoder.pins/, metal(0xd6aa4c, .3)], [/screw/i, metal(0x1d1d20, .38, .8)],
    [/encoder/, new T.MeshStandardMaterial({color: 0x151517, roughness: .55})], [/shaft|Snap.Ring/i, metal(0xb9bdc3, .22)],
    [/Gearbox.(Base|Face|Barrel)/, metal(0xc9ccd1, .3, .9)]];
// Each servo's file, the bottom of its case and the height of its lead's grommet in its own frame.
const SERVOS = {'2004-0025-0001': [-20.2, -16], '2004-0025-0002': [-25.9, -21.5], '2000-0025-0003': [-27.2, -21.5]};
// A screw cut down to the head that shows: its thread is buried in the gearbox but was most of
// the motor's triangles. The head is the wider end of its longest axis; it keeps that end's quarter
// (in the file's own quantised units, so as a share of the screw's length).
const trimmed = new WeakSet();
function headOnly(geometry) {
    if (trimmed.has(geometry) || !geometry.index) return;
    trimmed.add(geometry);
    geometry.computeBoundingBox();
    const {min, max} = geometry.boundingBox, size = max.clone().sub(min), axis = size.x > size.y ? (size.x > size.z ? 'x' : 'z') : (size.y > size.z ? 'y' : 'z');
    const at = geometry.attributes.position, middle = min.clone().add(max).multiplyScalar(.5), index = geometry.index.array;
    const spread = end => { let r = 0; for (let i = 0; i < at.count; i++) if (Math.abs(at[`get${axis.toUpperCase()}`](i) - end) < size[axis] * .1) r = Math.max(r, Math.hypot(...['x', 'y', 'z'].filter(a => a !== axis).map(a => at[`get${a.toUpperCase()}`](i) - middle[a]))); return r; };
    const head = spread(min[axis]) > spread(max[axis]) ? min[axis] : max[axis], keep = [];
    for (let t = 0; t < index.length; t += 3) {
        if ([0, 1, 2].every(k => Math.abs(at[`get${axis.toUpperCase()}`](index[t + k]) - head) < size[axis] * .27)) keep.push(index[t], index[t + 1], index[t + 2]);
    }
    geometry.setIndex(keep);
}
const vendor = {};
function vendorPart(loader, file) {
    vendor[file] ??= loader.loadAsync(`models/desk-props/${file}.glb`).then(({scene}) => scene);
    return vendor[file].then(scene => scene.clone());
}
function wireModule(model, loader, motors, servos, shift) {
    const u = v => v / 1000;
    const wire = (points, colour, radius = .55) => {
        const curve = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p.map(u))), false, 'centripetal');
        const mesh = new T.Mesh(new T.TubeGeometry(curve, 64, u(radius), 8, false), new T.MeshStandardMaterial({color: colour, roughness: .5}));
        mesh.castShadow = true; mesh.userData.extra = true; model.add(mesh);
    };
    const box = (w, d, h, x, y, z, material) => {
        const mesh = new T.Mesh(new T.BoxGeometry(u(w), u(d), u(h)), material);
        mesh.position.set(u(x), u(y), u(z)); mesh.castShadow = mesh.receiveShadow = true; mesh.userData.extra = true; model.add(mesh); return mesh;
    };
    // A point of something lying at (x, y) turned by `turn`, from its own (a, b, h).
    const on = (x, y, turn, a, b, h) => [x + a * Math.cos(turn) - b * Math.sin(turn), y + a * Math.sin(turn) + b * Math.cos(turn), h];
    const FLOOR = -8.3, shade = (node, colour) => { node.castShadow = node.receiveShadow = true; node.material = colour; };
    const black = new T.MeshStandardMaterial({color: 0x161618, roughness: .4, metalness: .5}), silver = new T.MeshStandardMaterial({color: 0xc4c8ce, roughness: .3, metalness: .85});
    const board = new T.MeshStandardMaterial({color: 0x121214, roughness: .5}), blue = new T.MeshStandardMaterial({color: 0x1f5fd0, roughness: .45}), dark = new T.MeshStandardMaterial({color: 0x050506});
    const terminal = new T.MeshStandardMaterial({color: 0x1b1b1d, roughness: .45});
    motors.forEach((pair, driver) => {
        const [low, side] = DRIVERS[driver], wall = side < 0 ? -54.2 : 46.3, inner = wall - side * 2.2, middle = low + 16;
        // The board behind the slot, its three terminals in a row along the wall: Vin, M2, M1 read
        // from outside, so the front's run up x and the back's down it.
        box(34, 30, 1.6, middle, inner - side * 15, 3.2, board);
        const at = name => middle + (side < 0 ? 1 : -1) * {Vin: -11, M2: 0, M1: 11}[name];
        for (const name of ['Vin', 'M2', 'M1']) {
            const x = at(name), y = inner - side * 3.9;
            box(10, 7.6, 8, x, y, 8, name === 'Vin' ? terminal : blue);
            for (const dx of [-2.5, 2.5]) {
                box(3, .4, 3, x + dx, inner + side * .05, 7, dark);
                const screw = new T.Mesh(new T.CylinderGeometry(u(1.4), u(1.4), u(.6), 16), silver);
                screw.rotation.x = Math.PI / 2; screw.position.set(u(x + dx), u(y - side * 1.2), u(12.2)); screw.userData.extra = true; model.add(screw);
            }
        }
        // Its two motors lying on the mat out from its slot, each axis level 18.7 mm up, each end
        // cap's leads (out of the middle of the cap, 65.6 mm behind the motor's middle) to M1 or M2.
        pair.forEach(([wx, wz, degrees], channel) => {
        const spot = model.worldToLocal(new T.Vector3(wx, DESK_TOP, wz)).multiplyScalar(1000), a = T.MathUtils.degToRad(degrees);
        const way = new T.Vector3(Math.cos(a), 0, Math.sin(a)).transformDirection(model.matrixWorld.clone().invert());
        const mx = spot.x, my = spot.y, axis = FLOOR + 18.7, spin = Math.atan2(way.y, way.x) - Math.PI / 2;
        vendorPart(loader, '5203-2402-0003').then(motor => {
            // goBILDA's own parts, each in what it is made of; the bearings inside are left out.
            motor.traverse(node => {
                if (!node.isMesh) return;
                let named = node;
                while (named && !MOTOR_FINISH.some(([pattern]) => pattern.test(named.name)) && !/Bearing/.test(named.name)) named = named.parent;
                const finish = named && MOTOR_FINISH.find(([pattern]) => pattern.test(named.name));
                if (finish) shade(node, finish[1]); else node.visible = false;
                if (/screw/i.test(named?.name)) headOnly(node.geometry);
            });
            // Its file runs along its own y from the end cap (-14.8) to the shaft (116.4), the axis
            // at x -37.2, z -11.1: centred on a pivot turned on the mat.
            const pivot = new T.Group();
            motor.position.set(u(37.2), u(-50.8), u(11.1));
            pivot.add(motor); pivot.position.set(u(mx), u(my), u(axis)); pivot.rotation.z = spin; pivot.userData.extra = true; model.add(pivot);
        });
        // Out of the slot, down to the mat, round the motor's side nearer the case (so not under
        // it) to behind its end cap, and in.
        const x = at(['M1', 'M2'][channel]), near =[1, -1].map(k => on(mx, my, spin, k * 30, -30, 0)).sort((p, q) => Math.hypot(p[0] - x, p[1] - wall) - Math.hypot(q[0] - x, q[1] - wall))[0];
        const k = Math.sign((near[0] - mx) * Math.cos(spin) + (near[1] - my) * Math.sin(spin));
        for (const [dx, colour, lead] of [[2.5, 0xc0392b, 2.2], [-2.5, 0x1b1b1d, -2.2]]) {
            const o = dx * .5 * k, out = [x + dx * 1.6, wall + side * 15, FLOOR + 1.1];
            const beside = on(mx, my, spin, k * 26 + o, -30, FLOOR + 1.1), behind = on(mx, my, spin, k * 14 + o, -80, FLOOR + 1.1);
            wire([[x + dx, inner - side * .8, 7], [x + dx, wall + side * 3, 7], [x + dx * 1.4, wall + side * 9, FLOOR + 4], out,
                [(out[0] + beside[0]) / 2 + 6 * k, (out[1] + beside[1]) / 2 + 6, FLOOR + 1.1], beside, behind,
                on(mx, my, spin, lead + o * .3, -74, axis - 8), on(mx, my, spin, lead, -67, axis)], colour, .7);
        }
        });
    });
    // The servos lying beyond the board's end, each lead out of its plug on the header, over the end
    // of the case and down to the grommet in the servo's side.
    const header = [156.8 + shift, 159.3 + shift, 161.9 + shift], end = 196 + shift;
    const plugged = [];
    model.traverse(node => { if (/^Futaba/.test(node.name) && !plugged.length) plugged.push(node); });
    servos.forEach((file, channel) => {
        const y = 5.6 - channel * 2.54, [sx, sy, turn] = [[end + 40, 30, .5], [end + 44, -36, -.8]][channel], [bottom, grommet] = SERVOS[file];
        if (channel && plugged[0]) {
            const plug = plugged[0].clone(), into = model.worldToLocal(plugged[0].getWorldPosition(new T.Vector3())).add(new T.Vector3(0, u(-2.54), 0));
            plugged[0].parent.add(plug); plug.position.copy(plug.parent.worldToLocal(model.localToWorld(into)));
        }
        vendorPart(loader, file).then(servo => {
            servo.traverse(node => { if (node.isMesh) shade(node, /f7fbff|d9d9d9|f6f6f3/.test(node.material.color.getHexString()) ? silver : black); });
            servo.position.set(u(sx), u(sy), u(FLOOR - bottom)); servo.rotation.z = turn; servo.userData.extra = true; model.add(servo);
        });
        // Black ground, red power, white signal, as Axon's leads are.
        for (const [i, colour] of [[0, 0x1b1b1d], [1, 0xc0392b], [2, 0xe8e6e0]]) {
            const x = header[i], h = FLOOR + grommet - bottom, o = (i - 1) * 1.1;
            wire([[x, y, 32.5], [x, y, 37], [end - 6, y + o, 36], [end + 4, (y + sy) / 2 + o, FLOOR + 6], on(sx, sy, turn, -36, o, FLOOR + 1.4), on(sx, sy, turn, -29, o, h), on(sx, sy, turn, -25, o, h)], colour, .45);
        }
    });
}

// Star's lead runs inside its printed stand: from the boot back into the post's front, down the
// post and out through the back of the foot (hidden all the way in the plastic), then along the
// mat and off it on to the desk.
// Star's stand, printed in purple PLA: a one-hook jewellery stand, a base plate, a round post either
// side `half` out from its middle, a bar across the top `tall` up and a brass hook in its middle that
// Star hangs from. Shared by the desk and Star's own viewer (showcase.js).
// Star's stand's cable clip, in the stand's own metres: its middle up off the desk, back from the bar, and its sizes.
export const CLIP = {y: .0118, z: -.052, inner: .0022, outer: .0031, long: .006};
export function starStand(tall, half) {
    const stand = new T.Group(), plastic = pei({color: new T.Color(0x4d4166)}, new T.Vector3(0, -1, 0), {roughness: .6, layer: .00028, rough: 1}), wide = 2 * half + .016;
    const parts = [[new T.BoxGeometry(wide, .008, .085), 0, .004, -.02], [new T.BoxGeometry(wide, .01, .014), 0, tall + .005, 0]];
    for (const x of [-half, half]) parts.push([new T.CylinderGeometry(.0045, .0045, tall, 24), x, .008 + tall / 2 - .004, 0]);
    for (const [geometry, x, y, z] of parts) {
        const part = new T.Mesh(geometry, plastic);
        part.position.set(x, y, z); part.castShadow = part.receiveShadow = true; stand.add(part);
    }
    // Stringing: hair-thin wisps the nozzle drew between the two posts as it travelled, sagging a little,
    // and a blob at each post's seam where the layers started and stopped.
    // Broken wisps off the posts' inner sides, curling down, not lines across.
    for (const [t, side, reach, off] of [[.24, -1, .011, .001], [.43, 1, .016, -.0012], [.61, -1, .007, .0008], [.8, 1, .012, -.0005]]) {
        const y = .008 + (tall - .012) * t, x = side * (half - .004);
        const string = new T.CatmullRomCurve3([new T.Vector3(x, y, off), new T.Vector3(x - side * reach * .5, y - .001, off * 1.5), new T.Vector3(x - side * reach, y - .0035, off * 2)]);
        stand.add(new T.Mesh(new T.TubeGeometry(string, 16, .00004, 4, false), plastic));
    }
    // A cable clip printed on the back of the base: a C open at the top that Star's lead snaps down into.
    const clip = new T.Shape(), gap = .6;
    clip.absarc(0, 0, CLIP.outer, Math.PI / 2 + gap, Math.PI * 2.5 - gap, false);
    clip.absarc(0, 0, CLIP.inner, Math.PI * 2.5 - gap, Math.PI / 2 + gap, true);
    const c = new T.Mesh(new T.ExtrudeGeometry(clip, {depth: CLIP.long, bevelEnabled: false, curveSegments: 20}), plastic);
    c.position.set(0, CLIP.y, CLIP.z - CLIP.long / 2);
    const foot = new T.Mesh(new T.BoxGeometry(.006, CLIP.y - CLIP.outer + .0012 - .008, CLIP.long), plastic);
    foot.position.set(0, (CLIP.y - CLIP.outer + .0012 + .008) / 2, CLIP.z);
    c.castShadow = foot.castShadow = true; stand.add(c, foot);
    const seams = [];
    for (const x of [-half, half]) for (let y = .01; y < tall; y += .0016 + (Math.sin(y * 9e3) + 1) * .0008) seams.push(new T.Matrix4().compose(new T.Vector3(x - .0043, y, .001), new T.Quaternion(), new T.Vector3(1, .6, 1)));
    const seam = new T.InstancedMesh(new T.SphereGeometry(.00028, 6, 4), plastic, seams.length);
    seams.forEach((m, i) => seam.setMatrixAt(i, m)); stand.add(seam);
    // A brass J-hook down from the bar, across the carabiner's plane so it passes through its loop:
    // the carabiner's top bend rests in its saddle (its inside 4 mm under the bar), and Star hangs
    // straight down from it. Shank behind, saddle under, the tip curling back up in front.
    const brass = metal(0xc9a24a, .3), wire = .0009, R = .003, yc = tall - .004 - wire + R;
    const arc = Array.from({length: 9}, (_, i) => { const a = Math.PI * i / 8; return new T.Vector3(0, yc - R * Math.sin(a), -R * Math.cos(a)); });
    const path = new T.CatmullRomCurve3([new T.Vector3(0, tall + .002, -R), new T.Vector3(0, yc + .002, -R), ...arc,
        new T.Vector3(0, yc + .0006, R * 1.12), new T.Vector3(0, yc + .0012, R * 1.6)], false, 'centripetal');
    const hook = new T.Mesh(new T.TubeGeometry(path, 48, wire, 10, false), brass), tip = new T.Mesh(new T.SphereGeometry(wire, 10, 8), brass);
    tip.position.copy(path.getPoint(1)); hook.castShadow = tip.castShadow = true;
    stand.add(hook, tip);
    return stand;
}
export function starDrop(tail, stand) {
    stand.updateMatrixWorld(true);
    const at = (y, z) => stand.localToWorld(new T.Vector3(0, y, z)), lie = mm(1.8);
    // Never lower than the clip until it is in it: Star hung low, the cable dipped into the base.
    const into = Math.max(CLIP.y + .012, tail.y - .012 - stand.position.y), out = at(lie, -.072);
    // Down the back of the stand, snapped into the clip on its base, and over the base's back edge.
    return [tail, tail.clone().add(new T.Vector3(0, -.006, 0)), at(into, -.024), at(Math.max(CLIP.y + .006, into - .012), -.036), at(CLIP.y + .002, -.043),
        at(CLIP.y, CLIP.z + .004), at(CLIP.y, CLIP.z - .004), at(.006, -.066), out, new T.Vector3(out.x, LANE_Y + .0005, out.z - .02)];
}

// The camera's USB-C socket, in its own millimetres: in the middle of its left end (as its screen
// faces you), under its board. Its lead comes in level from the left.
const CAMERA_PORT = [-38.2, 33, 15];
// A socket in the case's end, and the lead seated in it: the plug's own +y into the socket (the
// camera's +x), its wide side standing upright (along the camera's y). The ways its cable runs off are
// kept, in the room's frame, from where the camera stands.
export function seatCameraLead(lead, camera) {
    const socket = new T.Mesh(new T.BoxGeometry(mm(.4), mm(9.1), mm(3.3)), new T.MeshStandardMaterial({color: 0x050506, roughness: .6}));
    socket.position.set(mm(CAMERA_PORT[0] - .1), mm(CAMERA_PORT[1]), mm(CAMERA_PORT[2])); camera.add(socket);
    camera.add(lead);
    lead.position.set(...CAMERA_PORT.map(mm));
    lead.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3(0, 1, 0), new T.Vector3(1, 0, 0), new T.Vector3(0, 0, -1)));
    lead.traverse(node => { node.castShadow = !!node.isMesh; });
    camera.updateMatrixWorld(true);
    lead.userData.left = new T.Vector3(-1, 0, 0).transformDirection(camera.matrixWorld).setY(0).normalize();
    lead.userData.back = new T.Vector3(0, 0, -1).transformDirection(camera.matrixWorld).setY(0).normalize();
}
// From the boot's end (`tail`, in the room) to the surge protector: drooping off the camera's left
// end down to the desk, back along it toward the wall, and in in front of the strip.
export function cameraCable(tail, {left, back}) {
    const flat = DESK_TOP + MAT + mm(1.8), drop = tail.clone().addScaledVector(left, .022).setY(flat), turn = drop.clone().addScaledVector(left, .012).addScaledVector(back, .03);
    return cablePath('digital-camera', [tail, tail.clone().addScaledVector(left, .008).setY(tail.y - .004), drop, turn,
        // Back past the camera's left end, along the mat's left edge, to the desk's back edge.
        new T.Vector3(-.635, flat, Math.min(turn.z - .03, .3)), new T.Vector3(-.635, LANE_Y + .001, .12)]);
}
// On the desk in the other viewers: the camera's lead plugged into its socket, its cable to the strip.
export function cameraLead(scene, camera) {
    const lead = usbLead([0, 0, 0], 0x1b1b1f);
    poseLead(lead, 0); lead.userData.cable.visible = false;
    seatCameraLead(lead, camera); scene.attach(lead); lead.updateMatrixWorld(true);
    const tail = lead.localToWorld(lead.userData.plug.position.clone().add(new T.Vector3(0, mm(-24), 0)));
    scene.add(tube(cameraCable(tail, lead.userData), mm(1.75), 0x1b1b1f));
}

// Where a click lands among the desk's projects: the nearest box the ray goes through.
// A project under the pointer is outlined: each of its meshes gets a back-faced shell pushed out
// along its normals a fixed few pixels on the screen, built the first time and kept.
const shells = new Map(), shellMaterial = new T.MeshBasicMaterial({color: 0xc9b8ff, side: T.BackSide, toneMapped: false});
shellMaterial.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
        vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
        mvPosition.xyz += normalize(normalMatrix * normal) * -mvPosition.z * .0035;
        gl_Position = projectionMatrix * mvPosition;`);
};
let outlined = null;
export function outline(object) {
    object ??= null;
    if (object === outlined) return;
    for (const shell of shells.get(outlined) || []) shell.visible = false;
    outlined = object;
    if (!object) return;
    if (!shells.has(object)) {
        const meshes = [];
        // Only the project itself: not what is plugged into it (userData.extra), nor its shells.
        const walk = node => {
            if (node.userData.extra || node.userData.shell) return;
            if (node.isMesh && !node.isInstancedMesh && node.geometry.attributes.normal) meshes.push(node);
            node.children.forEach(walk);
        };
        [object].flat().forEach(walk);
        const made = meshes.map(node => {
            const shell = new T.Mesh(node.geometry, shellMaterial);
            shell.userData.shell = true; shell.raycast = () => {}; node.add(shell); return shell;
        });
        shells.set(object, made);
    }
    for (const shell of shells.get(object)) shell.visible = true;
}
// The box round a project itself, for the pointer: not the motors and servos plugged into it.
function ownBox(object) {
    const box = new T.Box3();
    object.updateMatrixWorld(true);
    const walk = node => { if (node.userData.extra || node.userData.shell) return; if (node.isMesh) box.expandByObject(node, true); node.children.forEach(walk); };
    walk(object);
    return box;
}
export function picked(ray, pick) {
    let best = null, nearest = Infinity;
    const at = new T.Vector3();
    for (const item of pick) if (ray.ray.intersectBox(item.box, at)) { const d = at.distanceTo(ray.ray.origin); if (d < nearest) { nearest = d; best = item; } }
    return best;
}
// What the first frames would do all at once, done before the view starts to move, while the
// last viewer's still is up: the shaders compiled (in parallel where the browser can), every texture
// uploaded and the shadows drawn, in one frame no one sees. Otherwise the glide in stuttered.
export async function warm(gl, scene, camera) {
    // The pictures and props still loading come in first (but no more than 3 s is waited for them).
    const cap = new Promise(done => setTimeout(done, 3000));
    while (settling.length) await Promise.race([Promise.all(settling.splice(0)), cap]);
    await gl.compileAsync(scene, camera);
    scene.traverse(node => {
        for (const material of [node.material ?? []].flat()) for (const key in material) if (material[key]?.isTexture) gl.initTexture(material[key]);
    });
    gl.shadowMap.needsUpdate = true;
    gl.render(scene, camera);
}
// The desk's view fades in from the stage as it first draws, rather than cutting in.
export function fadeIn(canvas) {
    canvas.style.opacity = '0';
    canvas.style.transition = 'opacity .45s ease';
    return () => { if (canvas.style.opacity === '0') requestAnimationFrame(() => { canvas.style.opacity = '1'; }); };
}
// Leaving for another project on the desk: the view flies in toward it first...
// A swerve pod looked at already is lifted off the desk toward the view (`carry`) and held there,
// the view standing back far enough to take it whole.
export function flight(item, camera, lift = false) {
    const target = item.box.getCenter(new T.Vector3()), size = item.box.getSize(new T.Vector3()).length();
    const eye = camera.position.clone().sub(target).setLength(Math.max(.2, size * 1.8)).add(target);
    const trip = {id: item.id, about: item.about || item.id, target, eye, start: performance.now()};
    if (lift && isPod(item.id) && item.object?.isObject3D) {
        const holder = item.object, from = holder.position.clone();
        const rise = camera.position.clone().sub(target).multiplyScalar(.35).add(new T.Vector3(0, size * .5, 0));
        eye.sub(target).setLength(Math.max(.25, size * 2)).add(target).add(rise); target.add(rise);
        trip.holder = holder;
        // Steered or its wheel turned by hand, it comes back straight as it rises (`unwind`), not at once.
        const rig = holder.userData.rig;
        trip.turned = [rig?.steer, rig?.wheel].filter(Boolean).map(part => [part.pivot, part.pivot.quaternion.clone()]);
        trip.carry = t => { holder.position.copy(from).addScaledVector(rise, t * t * (3 - 2 * t)); holder.updateMatrixWorld(true); };
        // The coax and A301 modules run their viewer's simulation (`simulate`): the view holds still
        // while the module flies up into the simulation's opening pose in front of it.
        if (SIMULATED.includes(item.id)) {
            trip.sim = true; trip.rest = {p: from, q: holder.quaternion.clone()};
            trip.eye = camera.position.clone(); trip.target = new T.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).add(camera.position);
        }
    }
    return trip;
}
const SIMULATED = ['swerve', 'kiwi-pod'];
const STRAIGHT = new T.Quaternion();
function unwind(trip, k) {
    if (trip.unwound) return;
    for (const [pivot, from] of trip.turned || []) pivot.quaternion.slerpQuaternions(from, STRAIGHT, k * k * (3 - 2 * k));
    trip.unwound = k >= 1;
}
// Each frame of a trip: a pod being lifted rises, and once up its own viewer opens over the room
// (`openHere`) rather than the page leaving for it; closed, it is set back down. Says 'land' when
// the page should go on to the trip's viewer after all, 'end' when the trip is over, 'idle' while
// the viewer is up and the room behind it needs no frames.
export function carryOn(trip, canvas, camera, still = false) {
    const now = performance.now(), t = still ? 1 : Math.min(1, (now - trip.start) / FLIGHT_MS);
    if (!trip.carry) return t >= 1 ? 'land' : null;
    if (trip.sim) return simulate(trip, canvas, camera, still);
    if (trip.back) {
        const left = Math.max(0, still ? 0 : 1 - (now - trip.back) / FLIGHT_MS);
        trip.carry(left);
        turnHeld(trip, trip.turn * left * left * (3 - 2 * left));
        if (trip.rig?.steer) trip.rig.steer.pivot.quaternion.setFromAxisAngle(trip.rig.steer.axis, trip.steer * left);
        return left <= 0 ? 'end' : null;
    }
    trip.carry(t); unwind(trip, t);
    if (t >= 1) openHere(trip, canvas, camera);
    if (trip.held) turnHeld(trip, trip.turn);
    // Held, it steers to and fro through most of a turn each way while its wheel runs.
    const {steer, wheel} = trip.rig || {};
    if (wheel) { const dt = Math.min(.05, (now - (trip.ran || now)) / 1000); trip.ran = now; wheel.pivot.rotateOnAxis(wheel.axle, dt * 9); }
    if (steer && trip.held) { trip.steer = Math.sin((now - trip.heldAt) / 1000 * .9) * 1.3; steer.pivot.quaternion.setFromAxisAngle(steer.axis, trip.steer); }
    return null;
}
// A module with a simulation (`SIMULATED`) is drawn on the desk by that simulation's own parts, read
// as its viewer reads them (inspection.js `readAssembly`) and moved by its joints, so a turn of its
// wheel turns its whole drive as the viewer's does: bevels, shafts, spur, belts. The model's own
// meshes stay, unseen, for its boxes and picking. Its viewer's leads (`wireRobot`) are left off.
async function simulatedParts(model, id, parser, revision) {
    const [{readAssembly}, {createSimulation}, {createImportedSimulation}, joints] = await Promise.all([
        import('./inspection.js'), import('./drivetrain.js'), import('./holonomic.js'),
        id === 'kiwi-pod' ? fetch(`models/${revision}/kiwi-v2/joints.json`).then(r => r.json()) : null]);
    const own = new Set();
    model.traverse(node => own.add(node));
    const {root, parts, batches} = readAssembly({scene: model, parser}, {id, imported: id === 'kiwi-pod'});
    // The model's frame as it was read (turned upright about x), which the parts are placed in.
    const read = model.matrix.clone();
    const added = [];
    model.traverse(node => { if (!own.has(node)) added.push(node); });
    added.forEach(node => node.removeFromParent());
    // (As the viewer: the coax pod's simulation takes the Kiwi V2's first pod.)
    const sim = joints ? createImportedSimulation(id, joints.slice(0, 1), batches, root.box, new T.Scene(), parts) : createSimulation(id, batches, root.box, new T.Scene());
    const rig = new T.Group();
    rig.matrixAutoUpdate = false; rig.matrix.copy(read).invert();
    model.add(rig);
    const meshes = [];
    for (const batch of batches.values()) for (const piece of batch.pieces) {
        if (piece.hidden || piece.tourOnly || (piece.node && !own.has(piece.node))) continue;
        const mesh = new T.Mesh(batch.geometry, batch.material);
        mesh.matrixAutoUpdate = false; mesh.userData.piece = piece; mesh.userData.clear = piece.node?.userData.clear;
        if (piece.node) piece.node.visible = false;
        rig.add(mesh); meshes.push(mesh);
    }
    const all = meshes.map(mesh => mesh.userData.piece), module = all.find(p => p.spinModule)?.spinModule;
    const pose = () => {
        sim.manual(0);
        for (const mesh of meshes) {
            const piece = mesh.userData.piece;
            mesh.matrix.multiplyMatrices(piece.joint?.matrix || mesh.matrix.identity(), piece.matrix).premultiply(sim.body);
        }
        rig.updateMatrixWorld(true);
    };
    const rest = () => { module.spin = module.angle = 0; pose(); };
    pose();
    model.userData.sim = {sim, rig, module, pose, rest};
}
const simOf = holder => holder.children[0]?.children[0]?.userData.sim;
// While a swerve module is looked at (`peekId`), it is worked by hand where it lies. A drag turns
// the part grabbed about its own pivot, following the pointer round it as the viewer's drag does:
// the wheel or anything in its drive spins the drive, anything else steers the module. A click (a
// press that moves under 6 px) opens it (`open`): its simulation or, with none, held up in the view.
// Presses in its box are the module's, never the view's.
export function handleModule(canvas, camera, pick, peekId, open) {
    const ray = new T.Raycaster(), at = new T.Vector2();
    let press = null;
    const peeked = event => {
        const id = peekId(), item = isPod(id) && pick()?.find(p => p.id === id && p.object?.isObject3D);
        if (!item) return null;
        const r = canvas.getBoundingClientRect();
        ray.setFromCamera(at.set((event.clientX - r.left) / r.width * 2 - 1, -((event.clientY - r.top) / r.height * 2 - 1)), camera);
        return ray.ray.intersectsBox(item.box) ? item : null;
    };
    // How a drag of `piece`, grabbed at `point`, turns it: the viewer's gain (inspection.js), an
    // angle per pixel along the way the grabbed point moves on the screen as the part turns.
    const grab = (sim, piece, point) => {
        const m = piece.spinModule || piece.steerModule || sim.module, spin = !!piece.spinModule;
        const joint = piece.dragJoint || (spin ? (m.axle || m.wheel) : m.steer);
        const parent = joint.parent?.matrix || sim.sim.body, world = sim.rig.matrixWorld;
        const origin = joint.origin.clone().applyMatrix4(parent).applyMatrix4(world);
        const axis = joint.axis.clone().transformDirection(parent).transformDirection(world);
        const tangent = axis.cross(point.clone().sub(origin));
        const a = point.clone().project(camera), b = point.clone().add(tangent).project(camera);
        const gain = new T.Vector2((b.x - a.x) * canvas.clientWidth / 2, (a.y - b.y) * canvas.clientHeight / 2);
        if (gain.length() < 16) gain.set(60, 0);
        gain.multiplyScalar((spin ? piece.driveRatio ?? 1 : 1) / gain.lengthSq());
        const from = spin ? m.spin : m.angle;
        return (dx, dy) => { m[spin ? 'spin' : 'angle'] = from + dx * gain.x + dy * gain.y; sim.pose(); };
    };
    // A module with no simulation (the differential, for now) turns its wheel or its steering.
    const turnRig = (item, hit) => {
        const rig = rigPod(item.object, item.id);
        let wheel = false;
        for (let n = hit?.object; n; n = n.parent) if (n === rig.wheel?.pivot) wheel = true;
        const part = wheel ? rig.wheel : rig.steer;
        let x = 0, y = 0;
        return (dx, dy) => {
            if (part?.axle) part.pivot.rotateOnAxis(part.axle, (dx - x - dy + y) * .02);
            else part?.pivot.rotateOnAxis(part.axis, (dx - x) * .012);
            x = dx; y = dy;
        };
    };
    canvas.addEventListener('pointerdown', event => {
        if (event.button !== 0 || !event.isPrimary) return;
        const item = peeked(event);
        if (!item) return;
        event.stopImmediatePropagation();
        press = {id: event.pointerId, x: event.clientX, y: event.clientY, item, hits: ray.intersectObject(item.object, true)};
        try { canvas.setPointerCapture(event.pointerId); } catch {} canvas.focus();
    }, true);
    canvas.addEventListener('pointermove', event => {
        if (!press) { if (peeked(event)) { event.stopImmediatePropagation(); canvas.style.cursor = 'grab'; outline(null); } return; }
        if (event.pointerId !== press.id) return;
        event.stopImmediatePropagation();
        const dx = event.clientX - press.x, dy = event.clientY - press.y;
        if (!press.turn) {
            if (Math.hypot(dx, dy) < 6) return;
            const sim = simOf(press.item.object), hit = sim ? press.hits.find(h => h.object.userData.piece) : press.hits[0];
            press.turn = sim ? hit ? grab(sim, hit.object.userData.piece, hit.point) : grab(sim, {}, press.item.box.getCenter(new T.Vector3())) : turnRig(press.item, hit);
        }
        canvas.style.cursor = 'grabbing';
        press.turn(dx, dy);
    }, true);
    const end = event => {
        if (!press || event.pointerId !== press.id) return;
        event.stopImmediatePropagation();
        const {item, turn} = press;
        press = null; canvas.style.cursor = 'grab';
        if (turn || event.type !== 'pointerup') return;
        // It sets off straight, as its simulation starts.
        const sim = simOf(item.object);
        if (sim) sim.rest();
        else for (const part of Object.values(rigPod(item.object, item.id))) part?.pivot.quaternion.identity();
        open(item);
    };
    canvas.addEventListener('pointerup', end, true);
    canvas.addEventListener('pointercancel', end, true);
}
// A module with a simulation of its own (the old viewer's, inspection.js, on the desk's models)
// is handed over to it. Its viewer opens over the room, unseen (`overlay`), and says where its
// camera starts (`cadPose`); the module flies from the mat to stand before this view exactly as it
// stands in that first frame, the viewer shows over it and its simulation starts. Closed, the module
// is seen again where the viewer left it and flies back to the mat. Should the viewer fail, the
// module is held here instead (`openHere`), never left for another page.
const HANDOFF_MS = 1100;
function simulate(trip, canvas, camera, still) {
    const now = performance.now(), holder = trip.holder;
    if (!trip.frame) overlay(trip, canvas);
    if (trip.failed) { trip.sim = false; trip.start = now; return null; }
    const ease = k => k * k * (3 - 2 * k);
    if (trip.back) {
        const k = still ? 1 : Math.min(1, (now - trip.back) / HANDOFF_MS);
        holder.position.lerpVectors(trip.goal.p, trip.rest.p, ease(k)); holder.quaternion.slerpQuaternions(trip.goal.q, trip.rest.q, ease(k));
        holder.updateMatrixWorld(true);
        return k >= 1 ? 'end' : null;
    }
    if (!trip.pose) return null;
    if (!trip.goal) { trip.goal = poseBefore(holder, camera, trip.pose); trip.from = {p: holder.position.clone(), q: holder.quaternion.clone()}; trip.goalAt = now; }
    const k = still ? 1 : Math.min(1, (now - trip.goalAt) / HANDOFF_MS);
    holder.position.lerpVectors(trip.from.p, trip.goal.p, ease(k)); holder.quaternion.slerpQuaternions(trip.from.q, trip.goal.q, ease(k));
    unwind(trip, k);
    holder.updateMatrixWorld(true);
    if (k >= 1 && !trip.shownAt) {
        trip.shownAt = now;
        trip.frame.style.opacity = '1'; trip.frame.style.pointerEvents = 'auto'; canvas.style.filter = 'brightness(.42) blur(3px)'; holder.visible = false;
        trip.frame.contentWindow.postMessage({cad: 'start'}, location.origin); trip.frame.focus();
    }
    // Once the viewer is up the room behind it needs no frames.
    return trip.shownAt && now - trip.shownAt > 600 ? 'idle' : null;
}
// Where the module's holder stands so that, seen from this camera, the module is turned and placed
// as the viewer's orthographic camera first shows it (`pose`: its camera's turn, the point it looks
// at and the height it takes in, in the viewer's world, which is the model's own frame turned by
// `rotX` about x): at the middle of the view, as far off as makes that height fill it.
function poseBefore(holder, camera, pose) {
    const tip = holder.children[0], model = tip.children[0];
    const turned = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), pose.rotX);
    const seen = camera.quaternion.clone().multiply(new T.Quaternion().fromArray(pose.quat).invert()).multiply(turned);
    const q = seen.multiply(tip.quaternion.clone().multiply(model.quaternion).invert());
    const away = pose.height / (2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2)));
    const middle = new T.Vector3(0, 0, -away).applyQuaternion(camera.quaternion).add(camera.position);
    const local = new T.Vector3().fromArray(pose.center).applyQuaternion(turned.clone().invert())
        .applyMatrix4(new T.Matrix4().multiplyMatrices(tip.matrix, model.matrix)).applyQuaternion(q);
    return {p: middle.sub(local), q};
}
// The module's viewer (index.html in its room mode, `inRoom`), laid unseen over this page's own view,
// its 3D view clear so the room shows behind, dimmed. Its X sets the module back down.
function overlay(trip, canvas) {
    const stage = document.getElementById('stage') || document.body;
    const url = new URL(location.href), from = url.searchParams.get('model');
    url.searchParams.set('model', trip.id); url.searchParams.delete('part'); url.searchParams.delete('at');
    if (from) url.searchParams.set('from', from);
    url.searchParams.set('inRoom', '');
    const frame = trip.frame = document.createElement('iframe');
    frame.title = trip.id; frame.src = url;
    frame.style.cssText = 'position:fixed;z-index:20;border:0;background:transparent;opacity:0;pointer-events:none;transition:opacity .4s ease';
    const main = document.querySelector('main') || document.body;
    const place = () => { const r = main.getBoundingClientRect(); Object.assign(frame.style, {left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px'}); };
    place(); addEventListener('resize', place);
    document.body.append(frame);
    canvas.style.transition = 'filter .5s ease';
    const heard = event => {
        if (event.source !== frame.contentWindow) return;
        const said = event.data?.cad;
        if (said === 'ready') trip.pose = event.data.pose;
        else if (said === 'close' || said === 'failed') {
            removeEventListener('message', heard); removeEventListener('resize', place);
            frame.style.opacity = '0'; frame.style.pointerEvents = 'none'; canvas.style.filter = ''; trip.holder.visible = true;
            setTimeout(() => frame.remove(), 450);
            if (said === 'failed' || !trip.goal) trip.failed = true; else trip.back = performance.now();
            canvas.focus();
        }
    };
    addEventListener('message', heard);
}
// A held pod turned by so much about the upright through its own middle, not its holder's origin.
function turnHeld(trip, by) {
    const holder = trip.holder;
    holder.rotation.y = trip.turn0 + by;
    holder.position.add(trip.offset.clone().sub(trip.offset.clone().applyAxisAngle(UPRIGHT, by)));
    holder.updateMatrixWorld(true);
}
const UPRIGHT = new T.Vector3(0, 1, 0);
// What of a pod moves when it is held: its steering module turning about the steering axis, and inside
// it the wheel turning about its axle (the wheel's thinnest way), each gathered on a pivot of its own.
// Parts are found by name, any level up (the loader writes the parts' spaces as underscores):
// the wheel is the A301's tyre, the Kiwi pod's wheel and tread, goBILDA's Colson. The steering axis
// runs through the part named by `axis`, normal to it: the A301's 36T pod pulley, the Kiwi pod's
// rotation pulley, the differential's upper ring gear. The A301's screws carried by its wheel holders
// are found by where they stand (`hardware`), the CAD keeping them apart from the holders.
const WHEEL_PART = /^(tire|tread|wheel(?![ _]?(holder|shaft|spacer))|v4[ _]wheel)|colson[ _]wheel/i;
const POD_PARTS = {
    swerve: {steer: /^(pulley[ _]tech|wheel[ _]holder|motor[ _]to[ _]wheel|tire$)/i, axis: /^pod[ _]pulley/i, hardware: true},
    'kiwi-pod': {steer: /^(v4[ _]pod|pod[ _]rotation[ _]pulley)/i, axis: /^pod[ _]rotation[ _]pulley/i},
    'gobilda-swerve': {steer: /^stupid[ _]2\.?5[ _]module|colson[ _]wheel|^shaft[ _]\(3\)|^involute[ _]bevel[ _]1|^hex[ _]collar|^wheel[ _]spacer/i, axis: /^involute[ _]bevel[ _]2[ _]v18/i}
};
function rigPod(holder, id) {
    if (holder.userData.rig) return holder.userData.rig;
    holder.updateMatrixWorld(true);
    const inverse = holder.matrixWorld.clone().invert(), local = new T.Matrix4();
    const boxOf = parts => parts.reduce((box, mesh) => {
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        return box.union(mesh.geometry.boundingBox.clone().applyMatrix4(local.multiplyMatrices(inverse, mesh.matrixWorld)));
    }, new T.Box3());
    const under = re => { const out = []; holder.traverse(node => { if (node.isMesh) for (let n = node; n && n !== holder; n = n.parent) if (re.test(n.name)) { out.push(node); break; } }); return out; };
    const thinWay = box => { const size = box.getSize(new T.Vector3()).toArray(); return new T.Vector3().setComponent(size.indexOf(Math.min(...size)), 1); };
    // A pivot at a point of the holder's space, its parts moved onto it where they stand.
    const pivotAt = (point, parts, parent) => {
        const pivot = new T.Group(); parent.add(pivot);
        pivot.position.copy(parent.worldToLocal(holder.localToWorld(point.clone()))); pivot.updateMatrixWorld(true);
        for (const mesh of parts) pivot.attach(mesh);
        return pivot;
    };
    const rig = {}, want = POD_PARTS[id], wheels = under(WHEEL_PART), wheelBox = boxOf(wheels);
    const ring = want ? under(want.axis) : [];
    if (ring.length) {
        const parts = new Set([...under(want.steer), ...wheels]);
        if (want.hardware) {
            const reach = boxOf([...parts]);
            for (const mesh of under(/^hardware$/i)) if (reach.containsPoint(boxOf([mesh]).getCenter(new T.Vector3()))) parts.add(mesh);
        }
        const ringBox = boxOf(ring);
        rig.steer = {pivot: pivotAt(ringBox.getCenter(new T.Vector3()), [...parts], holder), axis: thinWay(ringBox)};
    }
    if (wheels.length) rig.wheel = {pivot: pivotAt(wheelBox.getCenter(new T.Vector3()), wheels, rig.steer?.pivot || holder), axle: thinWay(wheelBox)};
    return holder.userData.rig = rig;
}
// Lifted, a pod is held there in the desk's own view, as the camera and Star are picked up: a drag
// turns it, it steers and its wheel runs, and a click off it, Escape or the X sets it back down. While it is held
// the viewer under it hears none of the presses.
function openHere(trip, canvas, camera) {
    if (trip.held) return;
    const holder = trip.holder, ray = new T.Raycaster(), at = new T.Vector2();
    trip.held = true; trip.turn0 = holder.rotation.y; trip.turn = 0; trip.steer = 0; trip.heldAt = performance.now(); trip.rig = simOf(holder) ? {} : rigPod(holder, trip.id);
    trip.offset = new T.Box3().setFromObject(holder).getCenter(new T.Vector3()).sub(holder.position);
    const over = event => {
        const r = canvas.getBoundingClientRect();
        ray.setFromCamera(at.set((event.clientX - r.left) / r.width * 2 - 1, -((event.clientY - r.top) / r.height * 2 - 1)), camera);
        return ray.intersectObject(holder, true).length > 0;
    };
    let down = null;
    const before = window.cadBack;
    const on = {
        pointerdown: event => { down = {x: event.clientX, y: event.clientY, far: 0}; try { canvas.setPointerCapture(event.pointerId); } catch {} canvas.focus(); },
        pointermove: event => {
            canvas.style.cursor = down ? 'grabbing' : over(event) ? 'grab' : '';
            if (!down) return;
            const dx = event.clientX - down.x;
            trip.turn += dx * .01;
            down.far += Math.abs(dx); down.x = event.clientX;
        },
        pointerup: event => { const click = down && down.far < 6 && Math.abs(event.clientY - down.y) < 6; down = null; if (click && !over(event)) put(); },
        keydown: event => { if (event.key === 'Escape') { event.preventDefault(); put(); } else return; }
    };
    const stop = event => { if (!trip.back) { event.stopImmediatePropagation(); on[event.type](event); } };
    for (const type in on) canvas.addEventListener(type, stop, true);
    function put() {
        if (trip.back) return;
        for (const type in on) canvas.removeEventListener(type, stop, true);
        window.cadBack = before; canvas.style.cursor = '';
        trip.back = performance.now();
    }
    window.cadBack = () => { put(); return true; };
}
export const FLIGHT_MS = 650;
// ...then the page goes on with its last frame kept, and the next viewer starts from where it was.
export function land(trip, gl, scene, camera, looking) {
    gl.render(scene, camera);
    try {
        sessionStorage.setItem('desk-handoff', JSON.stringify({id: trip.id, image: gl.domElement.toDataURL('image/jpeg', .9),
            eye: camera.position.toArray(), target: looking.toArray()}));
    } catch {} // storage full or blocked: the next viewer simply comes in from the whole desk
    open(trip.id);
}
// Off to another project's own viewer.
// Its X comes back to the whole desk of this viewer (`from`).
export function open(id) {
    const url = new URL(location.href), from = url.searchParams.get('model');
    url.searchParams.set('model', id); url.searchParams.delete('part'); url.searchParams.delete('at');
    if (from) url.searchParams.set('from', from);
    location.href = url;
}

// TrainUI's viewer and the MotionModules': the desk, the view closing in from the whole of it on the
// project's own pieces. A click on one looks at it alone, a click off it at the pieces together, then
// at the whole desk, where a click on any project opens its own viewer.
export async function room3d(entry, revision, words, handoff, peekAt = null) {
    const stage = document.getElementById('stage');
    const gl = new T.WebGLRenderer({antialias: true});
    gl.setPixelRatio(Math.min(devicePixelRatio, 2));
    gl.toneMapping = T.ACESFilmicToneMapping;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = T.PCFSoftShadowMap;
    // Nothing casting a shadow moves: the shadows are drawn now and then.
    gl.shadowMap.autoUpdate = false;
    const canvas = gl.domElement;
    canvas.tabIndex = 0;
    const shown = fadeIn(canvas);
    stage.append(canvas);

    const scene = new T.Scene();
    scene.background = new T.Color(0x0b0b0d);
    room(scene);
    const ids = [entry.id, ...entry.companions];
    const desk = await furnish(scene, revision, {detail: ids});
    const camera = new T.PerspectiveCamera(50, 1, .02, 30);

    // The pieces this viewer is about, each looked at alone, and together.
    const sized = (box, pitch, margin = 1.35) => ({middle: box.getCenter(new T.Vector3()), size: box.getSize(new T.Vector3()), pitch, margin});
    let pieces, pair;
    if (entry.id === 'trainui-xl') {
        pieces = [{spot: {middle: new T.Box3().setFromObject(desk.display).getCenter(new T.Vector3()), close: CLOSE, pitch: 0}, box: desk.caseBox, object: desk.trainui},
            {spot: {middle: desk.epaper.getWorldPosition(new T.Vector3()), close: MINI_CLOSE, pitch: .1, about: 'trainui-mini'}, box: new T.Box3().setFromObject(desk.caseMesh), object: desk.trainui}];
        pair = sized(desk.caseBox.clone().union(pieces[1].box), .05);
        document.getElementById('dimensions').textContent = desk.box.getSize(new T.Vector3()).toArray().map(n => Math.round(n * 1000)).join(' × ') + ' mm';
    } else {
        pieces = ids.map(id => { const box = ownBox(desk.props[id]); return {spot: {...sized(box, .55, 1.6), about: id === 'motion-module' ? 'motionmodule' : id}, box, object: desk.props[id]}; });
        pair = sized(pieces.reduce((all, p) => all.union(p.box), new T.Box3()), .5, 1.25);
        document.getElementById('dimensions').textContent = desk.props[entry.id].userData.size.toArray().map(n => Math.round(n * 1000)).join(' × ') + ' mm';
    }
    const whole = {middle: new T.Vector3(), eye: new T.Vector3()};
    const middle = new T.Vector3(), eye = new T.Vector3();
    let yaw = 0, yawTarget = 0;
    function resize() {
        const {width, height} = stage.getBoundingClientRect();
        gl.setSize(width, height, false);
        camera.aspect = width / Math.max(1, height);
        // A tall phone widens its view so the board still fits across it.
        camera.fov = camera.aspect < .62 ? T.MathUtils.radToDeg(2 * Math.atan(Math.tan(T.MathUtils.degToRad(25)) * .62 / camera.aspect)) : 50;
        camera.updateProjectionMatrix();
        // Far enough back that each fits, with a margin, whatever the shape of the view.
        const reach = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
        for (const s of [pair, ...pieces.map(p => p.spot)]) if (s.size)
            s.close = s.margin * Math.max(s.size.y / 2 / reach, Math.max(s.size.x, s.size.z) / 2 / (reach * camera.aspect)) + s.size.z / 2;
        const {target, eye: from} = overview(camera);
        whole.middle.copy(target); whole.eye.copy(from);
    }
    resize();
    new ResizeObserver(resize).observe(stage);
    // It opens on the whole desk, or where the last viewer left off, and closes in on the pieces together.
    middle.copy(whole.middle); eye.copy(whole.eye);
    if (handoff) { middle.fromArray(handoff.target); eye.fromArray(handoff.eye); }
    let trip = null;
    // Sent to the desk (`at=desk`) it stays on the whole of it; otherwise (from its card, or from the
    // desk) it closes in on the pieces together where they stand, and a click looks at one alone.
    let spot = !handoff && new URL(location.href).searchParams.get('at') === 'desk' ? whole : pair;
    // Opened for a swerve, it closes in on that pod where it lies, as a first click on it would.
    const peeked = peekAt && spot !== whole && desk.pick.find(p => p.id === peekAt);
    if (peeked) { camera.position.copy(whole.eye); const f = flight(peeked, camera); spot = {middle: f.target, eye: f.eye, peek: peekAt, about: f.about}; }
    // The X: from a piece back to the whole desk; anywhere else it leaves for the site.
    window.cadBack = () => { if (spot === whole || spot === pair || spot.peek) return false; spot = whole; yawTarget = 0; return true; };
    // Turned round the boards, the view goes no further than the bamboo: it never passes into its leaves.
    const turnedTo = (yaw, s) => new T.Vector3(Math.sin(yaw) * Math.cos(s.pitch), Math.sin(s.pitch), Math.cos(yaw) * Math.cos(s.pitch)).multiplyScalar(s.close).add(s.middle);
    const clearOfPlant = p => p.y > PLANT.top || Math.hypot(p.x - PLANT.x, p.z - PLANT.z) > PLANT.clear;
    const turn = by => {
        if (spot !== pair) return;
        const want = T.MathUtils.clamp(yawTarget + by, -TURN, TURN);
        if (Math.abs(want) < Math.abs(yawTarget) || clearOfPlant(turnedTo(want, spot))) yawTarget = want;
    };
    let drag = null, downAt = null;
    canvas.addEventListener('pointerdown', event => { drag = event.clientX; downAt = [event.clientX, event.clientY]; try { canvas.setPointerCapture(event.pointerId); } catch {} canvas.focus(); }); // capture throws for a pointer already gone
    const ray = new T.Raycaster(), at = new T.Vector2();
    const aimAt = event => {
        const r = canvas.getBoundingClientRect();
        ray.setFromCamera(at.set((event.clientX - r.left) / r.width * 2 - 1, -((event.clientY - r.top) / r.height * 2 - 1)), camera);
    };
    const own = () => picked(ray, pieces.map((p, i) => ({box: p.box, object: p.object, i})));
    canvas.addEventListener('pointermove', event => {
        if (drag !== null) { turn((drag - event.clientX) * .004); drag = event.clientX; return; }
        aimAt(event);
        const over = own() || ((spot === whole || spot.peek) && picked(ray, desk.pick));
        canvas.style.cursor = over ? 'pointer' : '';
        // On the whole desk only, what the pointer is over is outlined as well; zoomed in, nothing is.
        outline(spot === whole ? over?.object : null);
    });
    canvas.addEventListener('pointerleave', () => outline(null));
    handleModule(canvas, camera, () => desk.pick, () => trip ? null : spot.peek, item => { if (!trip) trip = flight(item, camera, true); });
    const back = () => { spot = spot === pair || spot.peek ? whole : pair; yawTarget = 0; };
    canvas.addEventListener('pointerup', event => {
        drag = null;
        if (!downAt || Math.hypot(event.clientX - downAt[0], event.clientY - downAt[1]) > 6) return;
        aimAt(event);
        const mine = own();
        // From the whole desk a first click closes in on the pieces together, a second on one alone.
        if (mine) { spot = spot === whole || spot.peek ? pair : pieces[mine.i].spot; yawTarget = 0; outline(null); return; }
        const other = (spot === whole || spot.peek) && picked(ray, desk.pick);
        if (other) {
            if (trip) return;
            if (visitFirst(other.id) && spot.about !== (other.about || other.id)) { const f = flight(other, camera); spot = {middle: f.target, eye: f.eye, peek: other.id, about: f.about}; outline(null); }
            else trip = flight(other, camera, true);
            return;
        }
        // A click off everything goes all the way out to the whole desk.
        if (spot !== whole) { spot = whole; yawTarget = 0; }
    });
    canvas.addEventListener('keydown', event => {
        // On the whole desk an Escape is left for the page to close the viewer.
        if (event.key === 'Escape') { if (spot !== whole) { event.preventDefault(); back(); } return; }
        const by = {ArrowLeft: -.1, a: -.1, ArrowRight: .1, d: .1}[event.key];
        if (by === undefined) return;
        event.preventDefault(); turn(by);
    });

    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const goal = new T.Vector3();
    camera.position.copy(eye); camera.lookAt(middle);
    await warm(gl, scene, camera);
    let last = 0, shadowsAt = -1, told;
    function frame(time) {
        requestAnimationFrame(frame);
        // Thirty frames a second at rest; while the view moves, every frame up to sixty, so it glides.
        const moving = trip || drag !== null || Math.abs(yawTarget - yaw) > 1e-4 || eye.distanceToSquared(goal) > 1e-8;
        if (document.hidden || time - last < (moving ? 15 : 30)) return;
        // The easing goes by the clock, as tuned at thirty frames, whatever the rate; a frame held up
        // (a first one compiling) moves it no further than one at thirty would, so nothing jumps.
        const dt = Math.min(1 / 30, (time - last) / 1000), step = f => still ? 1 : 1 - (1 - f) ** (dt * 30);
        last = time;
        yaw += (yawTarget - yaw) * step(.12);
        const k = step(trip ? .12 : .07);
        middle.lerp(trip ? trip.target : spot.middle, k);
        if (trip) goal.copy(trip.eye);
        else if (spot.eye) goal.copy(spot.eye);
        else goal.set(Math.sin(yaw) * Math.cos(spot.pitch), Math.sin(spot.pitch), Math.cos(yaw) * Math.cos(spot.pitch)).multiplyScalar(spot.close).add(spot.middle);
        eye.lerp(goal, k);
        camera.position.copy(eye);
        camera.lookAt(middle);
        desk.update(time);
        // The sidebar follows the view: the desk's own project, the one looked at, or the desk alone.
        const about = spot === whole ? null : spot.about ?? entry.id;
        if (about !== told) { told = about; window.cadProject?.(about); }
        if (Math.floor(time / 2000) !== shadowsAt) { shadowsAt = Math.floor(time / 2000); gl.shadowMap.needsUpdate = true; }
        const next = trip && carryOn(trip, canvas, camera, still);
        if (next === 'land') { land(trip, gl, scene, camera, middle); trip = null; return; }
        if (next === 'end') trip = null;
        if (next === 'idle') return;
        gl.render(scene, camera);
        shown();
    }
    requestAnimationFrame(frame);
}
