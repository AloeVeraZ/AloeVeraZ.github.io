import { portfolioData } from './portfolio-data.js';
import * as T from 'three';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { OrbitControls } from './vendor/controls/OrbitControls.js';
import { MeshoptDecoder } from './vendor/meshopt_decoder.module.js';
import { braided } from './braid.js';
import { usbLead, poseLead, screenTexture, mm, pei, DESK_TOP, MAT, ON_DESK, LENS_ONLY } from './showcase.js';
import { finishTrainXL, finishModule } from './electronics-studio.js';
import { createTrainScreen, TRAIN_SCREEN } from './trainui-screen.js';
import { trainCase } from './trainui-case.js';
import { createMiniScreen } from './trainui-mini-screen.js';
import { createCameraUI } from './camera-ui.js';
import { nycWindow } from './nyc-window.js';
import { starAssembly } from './star-assembly.js';
import { deskLamp } from './desk-lamp.js';
import { deskLaptop } from './desk-laptop.js';
import { deskBall, printerDuck } from './desk-toys.js';
import { driverStation, FEED_LAYER } from './driver-station.js';
import { driveSticks } from './drive-sticks.js';
import { door } from './door.js';
import { mergeGeometries } from './vendor/utils/BufferGeometryUtils.js';
import { ConvexHull } from './vendor/math/ConvexHull.js';
import { realistic, filamentPrint, fitCameraCase } from './finish.js';
import { seatSteeringBearings } from './kiwi-bearings.js';
import { solidGeometries } from './drivetrain.js';
import { quick } from './quick-pick.js';
import { roomBake } from './room-bake.js';

// One wall of the workroom, a long desk along three quarters of it with the projects on it: TrainUI
// XL hung above the right end, the Mini, Star on its stand, the camera and both MotionModules on
// the desk, every one that takes power on a lead to the surge protector at the back.
const MINI_CLOSE = .14, TURN = Math.PI / 4;
// The part of the wall in view 2 m wide, the board's wall at z = 0; the desk 1.76 m of it (as wide as
// the radiator leaves room for, so the three robots under it fit between its sides), 0.6 m deep, a
// real desk for projects at their real sizes.
const WALL = 2, DESK = {width: 1.76, depth: .6};
// The window's opening in the back wall: x from and to, y from and to.
// How far the wall and all on it (the window, the boards, the shelves) come down from where they'd stand
// over an ordinary 0.75 m desk: as far as they did over the .65 m desk, and then by a third (32%) of the
// board's height again, the whole of it moved together so nothing on it changes size.
const DROP = .1 + .32 * 1.12;
const OPENING = [-.63, .03, 1.1 - DROP, 2.1 - DROP];
// The bamboo past the desk's right end, well out in front of it (the desk reaches into the corner; nearer,
// it stood in the view of the A301 under the desk), and
// how far round it the view keeps clear of its pot and leaves (metres, and how high they reach).
const PLANT = {x: -.87, z: 1.62, clear: .32, top: 1.3};
// The door to the garage (garage.js) is in the right wall by the desk's right end, a little back past the
// desk's front so it stands in the view looking square at the desk (the desk clears the wall by 0.12 m):
// the right wall's inside at x RIGHT, the door's opening z from and to, and its height.
const RIGHT = WALL / 2, DOOR = {z0: .56, z1: 1.28, high: 1.72};
// Keep the walls and oak floor around the most distant portrait overview.
const ROOM_FRONT = 1.6, RUN = 3;
const BOARD_X = .36, BOARD_Y = 1.22 - DROP;
// The USB-C inlet in the XL case's underside, in the model's millimetres: 5 mm up in its pocket.
const INLET = [31.3, 5, -7.9];
// Every lead a black braided USB-C, its plugs plain matte black (usbLead in showcase.js).
const CABLE = 0x1b1b1f;
// TrainUI Mini on a little wall shelf right of the board: its case 72 × 40 × 18 mm.
const MINI = [.072, .04, .018], SHELF = {x: .66, y: 1.3 - DROP, width: .36, depth: .1}, MINI_X = SHELF.x - .13;
// The surge protector lying along the back of the desk, its USB-C ports in a row on top.
const STRIP = {x: -.04, z: .075, length: .4, width: .06, height: .04};
// Its plug in the wall outlet below the window.
const OUTLET = {x: -.2, y: .86 - DROP};
// Each lead's port on the strip, left to right, and its lane along the back of the desk. A lead
// further from the strip runs nearer the wall, so none crosses another on the way.
const PORTS = {'digital-camera': 0, glowlings: 1, mini: 4, 'trainui-xl': 5};
const LANES = {'digital-camera': 1, glowlings: 0, mini: 1, 'trainui-xl': 0};
const R = mm(1.9), LANE_Y = DESK_TOP + .0025;
export const portAt = id => new T.Vector3(.04 + PORTS[id] * .02, DESK_TOP + STRIP.height, STRIP.z);
// The desk stands 2 cm off the wall; the leads hang in that gap, each at its own depth.
const DESK_BACK = .02, laneZ = id => .006 + LANES[id] * .007;

// The whole desk from in front of it, fitted to the view: where the outer view stands and looks. Its
// whole length and from the floor (the robots under it, floor-robots.js) to the photos over it.
export function overview(camera) {
    // Nearly square on to the desk, close in on it: it and the robots under it filling the view's height, the photos
    // over it cut, the garage door in the right wall at the view's edge. A narrow view still takes the desk's whole
    // length (the first term), its front corners standing wider than its middle.
    // A view narrower than a 16:10 laptop's keeps the laptop's closeness and is cut at the sides; it pans
    // along the desk instead (`span`, a drag in the room).
    const target = new T.Vector3(.07, .61, .35), reach = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    const away = Math.max(1.16 / (reach * Math.max(camera.aspect, 1.6)), .66 / reach);
    // From above the desk, looking down on it: the desk's feet at the bottom of the view, the TrainUI
    // on the wall about the top and the window cut across its middle, the floor lamp out of view.
    const eye = target.clone().add(new T.Vector3(-.26, .32, 1).normalize().multiplyScalar(away));
    // The desk stands a quarter lower than it did when this was framed: the view comes down with it.
    target.y *= .75; eye.y *= .75;
    return {target, eye, span: Math.max(0, 1.16 - away * reach * camera.aspect)};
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
// Where a plugged-in lead's boot ends, in the room.
const tailOf = lead => lead.localToWorld(new T.Vector3(0, mm(-24.5), 0));
// A lead's plug pushed home in a port at `at` (world), going in along `into`; the lead.
function plugIn(scene, at, into, colour = CABLE) {
    const lead = usbLead([0, 0, 0], colour);
    poseLead(lead, 0);
    lead.userData.cable.visible = false;
    lead.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), into.clone().normalize());
    lead.position.copy(at);
    lead.traverse(node => { node.castShadow = !!node.isMesh; });
    scene.add(lead);
    lead.updateMatrixWorld(true);
    return lead;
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
    const put = (material, geometry) => {
        if (!parts.has(material)) parts.set(material, []);
        const flat = geometry.index ? geometry.toNonIndexed() : geometry;
        parts.get(material).push(material === paint ? worldUV(flat, .4, undefined, true) : flat);   // the paint's brush strokes along each piece
    };
    const box = (material, x0, x1, d0, d1, z0, z1) => put(material, new T.BoxGeometry(x1 - x0, z1 - z0, d1 - d0).translate((x0 + x1) / 2, (z0 + z1) / 2, -(d0 + d1) / 2));
    // Old gloss paint, baked in Cycles (cad/blender/bake-surfaces.py --piece window): orange peel, brush strokes, a 0.4 m tile.
    const paint = new T.MeshStandardMaterial({color: 0xf1e9dc, roughness: .32}); surface(paint, 'paint');
    const brick = new T.MeshStandardMaterial({color: 0x56291e, roughness: .85});
    const stone = new T.MeshStandardMaterial({color: 0xb8b0a0, roughness: .8});
    // No environment map in the room: brass is kept only part metal, so it still has a colour.
    const brass = new T.MeshStandardMaterial({color: 0xf2b45e, roughness: .3, metalness: .2});
    // Aged bronze, brushed along the rod, darker patina where hands don't reach (bake-surfaces.py --piece drapes).
    const bronze = new T.MeshStandardMaterial({color: 0x2a2420, roughness: .4, metalness: .5}); surface(bronze, 'brushed');
    // The glass adds only what it reflects, the lamps' highlights, over the city behind it; a few wipes and a
    // hand's prints by the lifts scatter them (bake-surfaces.py --piece window), laid once over each sash's glass.
    const glass = new T.MeshStandardMaterial({color: 0x000000, roughness: .06, transparent: true, blending: T.AdditiveBlending, depthWrite: false});
    texture('textures/glass-roughness.jpg', map => { map.anisotropy = 8; glass.roughnessMap = map; glass.roughness = 1; glass.needsUpdate = true; });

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
    // The stool, its paint worn as one piece (bake-surfaces.py --piece window, sill): its maps span it once,
    // u along it, v = 0 at the front edge and running back across the top, and down over the nose in front.
    const sill = new T.MeshStandardMaterial({color: 0xf1e9dc, roughness: .32}); surface(sill, 'sill');
    const SL = X0 - C - .03, SW = X1 - X0 + 2 * C + .06, SF = .095, SD = .129;
    const stool = new T.BoxGeometry(SW, .026, SD).translate(SL + SW / 2, Z0 - .013, SF - SD / 2), sp = stool.attributes.position, sn = stool.attributes.normal;
    for (let i = 0; i < sp.count; i++) stool.attributes.uv.setXY(i, (sp.getX(i) - SL) / SW, sn.getZ(i) > .5 ? (Z0 - sp.getY(i)) / SD : (SF - sp.getZ(i)) / SD);
    put(sill, stool); box(paint, X0 - C, X1 + C, -.018, 0, Z0 - .12, Z0 - .026);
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
    const rod = new T.CylinderGeometry(.008, .008, X1 - X0 + .4, 16), ruv = rod.attributes.uv;
    // Its map along the rod (u), a tile every 0.6 m, and round it a quarter of a tile: the brushing runs its length.
    for (let i = 0; i < ruv.count; i++) ruv.setXY(i, ruv.getY(i) * (X1 - X0 + .4) / .6, ruv.getX(i) * .25);
    put(bronze, rod.rotateZ(Math.PI / 2).translate(WX, ROD_Z, -ROD_D));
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
    // A faint warm glow of its own: light caught in the cloth, so the folds read as cloth from across the room.
    const sheer = new T.MeshPhysicalMaterial({color: 0xdcc8b2, roughness: .85, sheen: .5, sheenColor: 0xfff0dc, sheenRoughness: .7,
        emissive: 0x241c14, transparent: true, opacity: .58, side: T.DoubleSide, depthWrite: false, vertexColors: true});
    // Its weave baked in Cycles (bake-surfaces.py --piece drapes, a 0.1 m tile): slubbed yarns as colour, relief and
    // a see-through mask averaging .6, the opacity raised to match so the cloth as a whole stays .58.
    surface(sheer, 'voile', .5);
    texture('textures/voile-alpha.jpg', map => { map.wrapS = map.wrapT = T.RepeatWrapping; sheer.alphaMap = map; sheer.opacity = .58 / .6; sheer.needsUpdate = true; });
    let seed = 1859; const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (const [xc, side] of [[X0 - .08, -1], [X1 + .08, 1]]) {
        const NU = 90, NV = 120, top = ROD_Z - .012, bottom = Z0 - .09, phase = [0, 1, 2, 3].map(() => rand() * 6.28);
        const cloth = new T.PlaneGeometry(1, 1, NU, NV), at = cloth.attributes.position, shade = new Float32Array(at.count * 3);
        // Gathered, not pleated: folds of their own widths (about 6-9 cm at the rod, to 7-12 cm at the hem) and
        // depths, each blending into the next.
        const folds = [];
        for (let u = -.1; folds.length < 2 || folds.at(-1)[0] < 1.02; u += .32 + rand() * .23) folds.push([u, .45 + rand() * .85]);
        const gathered = u => {
            let k = 0; while (k < folds.length - 2 && folds[k + 1][0] <= u) k++;
            const [u0, a0] = folds[k], [u1, a1] = folds[k + 1], p = (u - u0) / (u1 - u0), s = p * p * (3 - 2 * p);
            return Math.cos(2 * Math.PI * p) * (a0 + (a1 - a0) * s);
        };
        for (let j = 0, v = 0; j <= NV; j++) {
            const t = j / NV, z = top + (bottom - top) * t, width = .17 + .05 * t ** 1.5, amp = .008 + .012 * t;
            const drift = .5 * Math.sin(t * 2.2 + phase[0]) + .3 * Math.sin(t * 5.1 + phase[1]);
            for (let i = 0; i <= NU; i++, v++) {
                // The folds wander a little sideways as they fall, and swell and slacken down the drop.
                const u = i / NU, fold = gathered(u + .03 * drift) * (1 + .25 * Math.sin(t * 4.3 + u * 7 + phase[2])) + .1 * Math.sin(u * 2 * Math.PI * 2.3 + phase[3] + t * 2.1);
                shade.fill(.9 + .1 * Math.min(1, Math.max(0, (fold + 1.3) / 2.6)), v * 3, v * 3 + 3);   // the deep troughs a little darker
                // ...and falling forward toward the hem, out over the stool (to 0.095 m) rather than through it
                let d = ROD_D + .004 + amp * fold + .006 * Math.sin(u * 3.1 + phase[3]) - .004 * t - .03 * t * t;
                if (t < .03) d += .006 * Math.sin(u * 2 * Math.PI * 14);   // ruffled where the rings gather it
                at.setXYZ(v, xc + (u - .5) * width + side * .015 * t * t, z, -d);
            }
        }
        // The weave at its own size: the cloth, gathered, is about twice the width it hangs in.
        const uv = cloth.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 * (.2 / .1), uv.getY(i) * (top - bottom) / .1);
        cloth.computeVertexNormals(); cloth.setAttribute('color', new T.BufferAttribute(shade, 3));
        const panel = new T.Mesh(cloth, sheer);
        panel.receiveShadow = true;
        scene.add(panel);
    }
}

// What the room is still loading (its photos, posters, book covers, shelf props): `warm` waits for it,
// so none of it lands while the view is gliding in.
const settling = [];
// A map asked for twice is loaded once, its texture shared (one copy on the graphics card).
const loading = new Map();
// A phone's light room (`LITE`) draws a picture at most 1024 px across: the portfolio's photos, about
// 1600 x 1200, took about 10 MB each of a phone's graphics memory at full size.
const liteSized = map => {
    const {image} = map, scale = LITE ? 1024 / Math.max(image.width, image.height) : 1;
    if (!(scale < 1)) return map;
    const canvas = Object.assign(document.createElement('canvas'), {width: Math.round(image.width * scale), height: Math.round(image.height * scale)});
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    map.image = canvas; return map;
};
const texture = (src, onLoad) => {
    if (!loading.has(src)) loading.set(src, new T.TextureLoader().loadAsync(src).then(liteSized));
    settling.push(loading.get(src).then(onLoad).catch(() => {}));
};
// A baked surface's colour, roughness and normal maps (textures/<name>-*.jpg) on a material, repeating.
const surface = (material, name, normalScale = 1, tint = 0xffffff) => {
    for (const [kind, slot] of [['color', 'map'], ['roughness', 'roughnessMap'], ['normal', 'normalMap']]) texture(`textures/${name}-${kind}.jpg`, map => {
        if (slot === 'map') { map.colorSpace = T.SRGBColorSpace; material.color.set(tint); }
        if (slot === 'roughnessMap') material.roughness = 1;
        if (slot === 'normalMap') material.normalScale.setScalar(normalScale);
        map.anisotropy = 8; map.wrapS = map.wrapT = T.RepeatWrapping;
        material[slot] = map; material.needsUpdate = true;
    });
};
// UVs from a piece's place in the room, a map's repeat every `tile` metres, so the pieces of one surface
// run on into each other. `along`: u along each face's longer side (the grain of painted wood); else u
// runs across and v up (a wall).
const worldUV = (geometry, tile, at = [0, 0, 0], along = false) => {
    geometry.computeBoundingBox(); const size = geometry.boundingBox.getSize(new T.Vector3()).toArray();
    const p = geometry.attributes.position, n = geometry.attributes.normal, uv = geometry.attributes.uv;
    for (let i = 0; i < p.count; i++) {
        const nn = [n.getX(i), n.getY(i), n.getZ(i)].map(Math.abs), k = nn.indexOf(Math.max(...nn));
        let [a, b] = k === 0 ? [2, 1] : k === 1 ? [0, 2] : [0, 1];
        if (along && size[b] > size[a]) [a, b] = [b, a];
        uv.setXY(i, (p.getComponent(i, a) + at[a]) / tile, (p.getComponent(i, b) + at[b]) / tile);
    }
    uv.needsUpdate = true; return geometry;
};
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
    // Its paint baked in Cycles (cad/blender/bake-surfaces.py --piece walls): roller stipple and laps, faint trowel waves, a 1 m tile.
    const wall = new T.MeshStandardMaterial({color: 0xefeee9, roughness: .9}); surface(wall, 'plaster');
    const cut = new T.MeshStandardMaterial({color: 0xe9dcc8, roughness: .8});
    // The skirting boards are warm medium oak.
    const skirting = new T.MeshStandardMaterial({color: 0x9a6b3f, roughness: .6});
    const HIGH = 2.4 - DROP, THICK = .08, LEFT = -WALL / 2, FLOOR = ROOM_FRONT;
    const slab = (w, h, d, x, y, z) => add(worldUV(new T.BoxGeometry(w, h, d), 1, [x, y, z]), [cut, cut, cut, cut, cut, cut], x, y, z);
    // The back wall is the same plain white plaster as the side walls, in four pieces round the
    // window's opening (OPENING: x, y from and to).
    const [X0, X1, Y0, Y1] = OPENING;
    for (const [x0, x1, y0, y1] of [[LEFT - THICK, X0, 0, HIGH], [X1, RIGHT + THICK, 0, HIGH], [X0, X1, 0, Y0], [X0, X1, Y1, HIGH]]) {
        const back = slab(x1 - x0, y1 - y0, THICK, (x0 + x1) / 2, (y0 + y1) / 2, -THICK / 2);
        back.material = [cut, cut, cut, cut, wall, cut]; back.castShadow = false;
    }
    const side = slab(THICK, HIGH, FLOOR + THICK, LEFT - THICK / 2, HIGH / 2, FLOOR / 2 - THICK / 2);
    side.material = [wall, cut, cut, cut, cut, cut]; side.castShadow = false;
    // The right wall matches the left, so turned either way the room is a square room, but for the door
    // in it by the desk's end: in three pieces round the opening.
    for (const [z0, z1, y0, y1] of [[-THICK, DOOR.z0, 0, HIGH], [DOOR.z1, FLOOR, 0, HIGH], [DOOR.z0, DOOR.z1, DOOR.high, HIGH]]) {
        const right = slab(THICK, y1 - y0, z1 - z0, RIGHT + THICK / 2, (y0 + y1) / 2, (z0 + z1) / 2);
        right.material = [cut, wall, cut, cut, cut, cut]; right.castShadow = false;
    }
    // The front wall and ceiling also surround the digital camera when it takes a picture.
    const plaster = wall, ceiling = new T.MeshStandardMaterial({color: 0xe9e2d6, roughness: .9});
    for (const [w, h, d, x, y, z] of [[RIGHT - LEFT + THICK * 2, HIGH, THICK, (LEFT + RIGHT) / 2, HIGH / 2, FLOOR + RUN + THICK / 2],
        [RIGHT - LEFT + THICK * 2, THICK, FLOOR + RUN + THICK * 2, (LEFT + RIGHT) / 2, HIGH + THICK / 2, (FLOOR + RUN) / 2]]) {
        const closed = add(worldUV(new T.BoxGeometry(w, h, d), 1, [x, y, z]), h === THICK ? ceiling : plaster, x, y, z);
        closed.castShadow = false; closed.layers.set(LENS_ONLY);
    }
    // The floor: oak laid in herringbone, 7 x 28 cm boards baked in Cycles (cad/blender/bake-oak.py:
    // colour, roughness and normal, the tile 1.58 m square), a slab under it cut cream along its front and right.
    const OAK = [1.32 * (RIGHT - LEFT + THICK) / (WALL + THICK), 1.06];
    const oak = new T.MeshStandardMaterial({color: 0x6b4630, roughness: .5}), runOak = oak.clone();
    for (const [name, slot] of [['color', 'map'], ['roughness', 'roughnessMap'], ['normal', 'normalMap']]) texture(`textures/floor-oak-${name}.jpg`, map => {
        if (slot === 'map') { map.colorSpace = T.SRGBColorSpace; oak.color.set(0xffffff); runOak.color.set(0xffffff); }
        if (slot === 'roughnessMap') oak.roughness = runOak.roughness = 1;
        map.anisotropy = 8; map.wrapS = map.wrapT = T.RepeatWrapping;
        // The floor past the open front (RUN) carries on the same boards.
        for (const [m, ry] of [[oak, OAK[1]], [runOak, OAK[1] * RUN / (FLOOR + THICK)]]) {
            const t = map.clone(); t.repeat.set(OAK[0], ry); t.needsUpdate = true; m[slot] = t; m.needsUpdate = true;
        }
    });
    const floor = slab(RIGHT - LEFT + THICK, THICK, FLOOR + THICK, (LEFT - THICK + RIGHT) / 2, -THICK / 2, FLOOR / 2 - THICK / 2);
    floor.material = [cut, cut, oak, cut, cut, cut]; floor.castShadow = false;
    // The walls, floor and skirting run on past the open front (RUN) on the lens's layer, as the front wall and ceiling are.
    const lens = mesh => { mesh.castShadow = false; mesh.layers.set(LENS_ONLY); return mesh; };
    lens(slab(THICK, HIGH, RUN, LEFT - THICK / 2, HIGH / 2, FLOOR + RUN / 2)).material = [wall, cut, cut, cut, cut, cut];
    lens(slab(THICK, HIGH, RUN, RIGHT + THICK / 2, HIGH / 2, FLOOR + RUN / 2)).material = [cut, wall, cut, cut, cut, cut];
    lens(slab(RIGHT - LEFT + THICK, THICK, RUN, (LEFT - THICK + RIGHT) / 2, -THICK / 2, FLOOR + RUN / 2)).material = [cut, cut, runOak, cut, cut, cut];
    for (const x of [LEFT + .007, RIGHT - .007]) lens(add(new T.BoxGeometry(.014, .13, RUN), skirting, x, .065, FLOOR + RUN / 2));
    // Tall oak skirting along both walls, a cap on it, and crown moulding stepped out under the
    // ceiling line, painted white like the walls.
    for (const [high, y, deep] of [[.13, .065, .014], [.012, .136, .022], [.05, HIGH - .025, .05], [.03, HIGH - .065, .032], [.014, HIGH - .087, .018]]) {
        const trim = y < 1 ? skirting : wall;
        add(new T.BoxGeometry(RIGHT - LEFT, high, deep), trim, (LEFT + RIGHT) / 2, y, deep / 2).castShadow = false;
        add(new T.BoxGeometry(deep, high, FLOOR), trim, LEFT + deep / 2, y, FLOOR / 2).castShadow = false;
        // Along the right wall, the skirting stopping at the door's casing.
        for (const [z0, z1] of y < 1 ? [[0, DOOR.z0 - .09], [DOOR.z1 + .09, FLOOR]] : [[0, FLOOR]]) add(new T.BoxGeometry(deep, high, z1 - z0), trim, RIGHT - deep / 2, y, (z0 + z1) / 2).castShadow = false;
    }

    // The desk: a dark walnut top on two end panels and a back panel. The walnut is a glued-up panel of
    // three boards, baked in Blender (cad/blender/bake-desk-mat.py: worn along its edges, scratched, dented, no stains) to colour, roughness and normal maps,
    // under a thin satin lacquer; the top's edges and corners are eased.
    const wood = new T.MeshPhysicalMaterial({color: 0x3b2519, roughness: .42, clearcoat: .3, clearcoatRoughness: .3});
    texture('textures/desk-walnut-color.jpg', map => { map.colorSpace = T.SRGBColorSpace; map.anisotropy = 8; wood.map = map; wood.color.set(0xffffff); wood.needsUpdate = true; });
    texture('textures/desk-walnut-roughness.jpg', map => { wood.roughnessMap = map; wood.roughness = 1; wood.needsUpdate = true; });
    texture('textures/desk-walnut-normal.jpg', map => { wood.normalMap = map; wood.normalScale.setScalar(.5); wood.needsUpdate = true; });
    {
        const W = DESK.width, D = DESK.depth - DESK_BACK, ease = .003, r = .008, x = W / 2, z = D / 2, outline = new T.Shape();
        outline.moveTo(-x + r, -z); outline.lineTo(x - r, -z); outline.quadraticCurveTo(x, -z, x, -z + r); outline.lineTo(x, z - r); outline.quadraticCurveTo(x, z, x - r, z);
        outline.lineTo(-x + r, z); outline.quadraticCurveTo(-x, z, -x, z - r); outline.lineTo(-x, -z + r); outline.quadraticCurveTo(-x, -z, -x + r, -z);
        const top = new T.ExtrudeGeometry(outline, {depth: .04 - 2 * ease, bevelThickness: ease, bevelSize: ease, bevelSegments: 3, curveSegments: 4}).rotateX(-Math.PI / 2).translate(0, ease, 0);
        // The maps laid flat over the whole top, the grain along the desk.
        const at = top.attributes.position, uv = top.attributes.uv;
        for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i) / W + .5, .5 - at.getZ(i) / D);
        add(top, wood, 0, DESK_TOP - .04, (DESK.depth + DESK_BACK) / 2);
    }
    for (const x of [-DESK.width / 2 + .02, DESK.width / 2 - .02]) add(new T.BoxGeometry(.04, DESK_TOP - .04, DESK.depth - .04), wood, x, (DESK_TOP - .04) / 2, DESK.depth / 2);
    // The modesty panel keeps clear of the floor (0.2 m) for the robots' backs under it.
    add(new T.BoxGeometry(DESK.width - .08, DESK_TOP - .25, .02), wood, 0, (DESK_TOP + .15) / 2, .04);
    // A green cutting mat under the small projects, baked in Cycles with the desk (cad/blender/bake-desk-mat.py):
    // its printed grid and rulers and knife cuts (no stains: Aloe found them dirty), its maps over its whole top.
    const cutting = new T.MeshStandardMaterial({color: 0x21563a, roughness: .85}); surface(cutting, 'mat');
    add(new T.BoxGeometry(1.22, MAT, .46), cutting, -.04, DESK_TOP + MAT / 2, .35);

    // A tall pre-war window in the middle of the wall, double-hung, looking out over Central Park
    // under the park's sky as it is now (nyc-window.js), with sheer curtains on rings.
    windowJoinery(scene);
    nycWindow(scene, add, {x: (X0 + X1) / 2, y: (Y0 + Y1) / 2, width: X1 - X0, height: Y1 - Y0, out: .321});

    // Swing arm at the left edge, its shade lighting the centre of the work area.
    const base = new T.Vector3(-DESK.width / 2 + .088, DESK_TOP, .27);
    const lamp = deskLamp(scene, base, new T.Vector3(-.14, DESK_TOP + MAT, .35), roomReflection(), LITE);
    settling.push(lamp.ready);
    // The mains lead slips behind the mat, into the leftmost outlet on the strip.
    const plug = new T.Mesh(rounded(.027, .026, .006, .021, .002).rotateX(-Math.PI / 2),
        new T.MeshStandardMaterial({color: 0x35343a, roughness: .52}));
    plug.position.set(STRIP.x - STRIP.length / 2 + .028, DESK_TOP + STRIP.height, STRIP.z);
    plug.castShadow = plug.receiveShadow = true;
    const y = DESK_TOP + .0026, x = plug.position.x;
    const cord = relax([base.clone().add(new T.Vector3(0, .007, -.078)), new T.Vector3(base.x, y, .16),
        new T.Vector3(base.x + .033, y, .09), new T.Vector3(-.66, y, .083), new T.Vector3(-.48, y, .103),
        new T.Vector3(-.355, y, .09), new T.Vector3(-.32, y + .015, .087), new T.Vector3(-.298, y + .067, .084),
        new T.Vector3(x - .038, y + .104, .08), new T.Vector3(x, y + .087, STRIP.z),
        new T.Vector3(x, y + .057, STRIP.z)], .0026);
    scene.add(plug, tube(cord, .0026, 0x33343a, false));
    // The laptop at the desk's right end, off the mat and clear of the Mini's motors, square to the desk.
    const laptop = deskLaptop(scene, new T.Vector3(.724, DESK_TOP, .3), 0);
    // A soft warm fill so the walls and the desk's far end never fall to black, low enough that the
    // lamps' own falloff shows, as in the Blender render (cad/blender/renders/nyc-window-room.png).
    // Its colours are paler than the render's lights, which it balanced to 4300 K as a camera would.
    const fill = new T.PointLight(0xffe6d6, 1.5, 7, 1.2);
    fill.position.set(.3, 2.2 - DROP, 1.8);
    scene.add(fill, new T.HemisphereLight(0xfff0e6, 0x2e1c12, .15));
    furnishRoom(scene, add);
    const door = garageDoor(scene, THICK);
    // The projects' photos pinned up on a cork board beside the window, the certificates framed on
    // the right wall. Each below PIC_HIGH can be looked at (`pics`).
    const pics = [];
    rightWall(scene, add, pics);

    pinBoard(scene, pics);
    // The light bouncing round the room, baked (room-bake.js): laid on the shell as it is found.
    roomBake(scene);
    return Object.assign(() => {}, {door, laptop, pics, lamp});
}

// Pictures on the walls below this height (m) can be looked at from the room: a click on one closes in on it
// square on. Those higher up (`high`) are only to be seen, until one beside them is looked at: then a click on
// any picture on the same wall steps to it.
const PIC_HIGH = 1.5;
// (`normal`: the way the wall it hangs on faces, in the room.)
function hang(pics, object, about, normal) {
    object.updateWorldMatrix(true, true);
    const box = new T.Box3().setFromObject(object), middle = box.getCenter(new T.Vector3());
    pics.push({object, about, box, middle, normal, high: middle.y > PIC_HIGH});
}
// A rounded rectangle, centred.
const roundedRect = (w, h, r, shape = new T.Shape()) => {
    shape.moveTo(-w / 2 + r, -h / 2); shape.lineTo(w / 2 - r, -h / 2); shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
    shape.lineTo(w / 2, h / 2 - r); shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); shape.lineTo(-w / 2 + r, h / 2);
    shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); shape.lineTo(-w / 2, -h / 2 + r); shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    return shape;
};
// The pin board over the Mini's shelf: a field of cork in a thin frame of pale oak, the projects' photos
// pinned to it with small plastic push pins of every colour, each photo a little askew, in loose rows.
function pinBoard(scene, pics) {
    // From x 0.3: the right sheer, hanging 0.12 m off the wall, reaches about 0.275 on it as the room's first view sees it.
    const B = {x0: .3, x1: .94, y0: 1.08, y1: 1.66}, w = B.x1 - B.x0, h = B.y1 - B.y0, rim = .011;
    const board = new T.Group(); board.position.set((B.x0 + B.x1) / 2, (B.y0 + B.y1) / 2, 0); scene.add(board);
    const oak = new T.MeshStandardMaterial({color: 0xc8996a, roughness: .5});
    const ring = roundedRect(w, h, .006); ring.holes.push(roundedRect(w - 2 * rim, h - 2 * rim, .002, new T.Path()));
    const frame = new T.Mesh(new T.ExtrudeGeometry(ring, {depth: .012, bevelEnabled: true, bevelThickness: .0015, bevelSize: .0015, bevelSegments: 2, curveSegments: 6}), oak);
    frame.position.z = .0015; frame.castShadow = frame.receiveShadow = true; board.add(frame);
    // The cork: pressed granules of tan to brown, a few dark, some gaps open between them and small pores,
    // made to an 80 mm tile (tools/cork-texture.py). Its UVs are the board's metres.
    const cork = new T.MeshStandardMaterial({color: 0xb08a5e, roughness: .9});
    const tile = map => { map.wrapS = map.wrapT = T.RepeatWrapping; map.repeat.set(1 / .08, 1 / .08); map.anisotropy = 8; return map; };
    texture('textures/cork-color.jpg', map => { map.colorSpace = T.SRGBColorSpace; cork.map = tile(map); cork.color.set(0xffffff); cork.needsUpdate = true; });
    texture('textures/cork-roughness.jpg', map => { cork.roughnessMap = tile(map); cork.roughness = 1; cork.needsUpdate = true; });
    texture('textures/cork-normal.jpg', map => { cork.normalMap = tile(map); cork.normalScale.setScalar(.6); cork.needsUpdate = true; });
    const field = new T.Mesh(new T.ShapeGeometry(roundedRect(w - 2 * rim + .002, h - 2 * rim + .002, .002), 4), cork);
    field.position.z = .008; field.receiveShadow = true; board.add(field);
    const back = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({color: 0x6b4a2c, roughness: .9}));
    back.position.z = .001; board.add(back);
    // Loose rows of photos: five, four and four, nudged off the grid, close enough that looking at one shows
    // the edges of those round it.
    const SPOTS = [];
    [[5, .165], [4, 0], [4, -.165]].forEach(([n, y], row) => { for (let k = 0; k < n; k++) SPOTS.push([(k - (n - 1) / 2) * (w - .14) / 5 + ((k * 37 + row * 11) % 7 - 3) * .004, y + ((k * 13 + row * 5) % 5 - 2) * .006]); });
    // A push pin, turned: a flat flange on the paper, a waisted grip, a wide cap; 7 mm across, 8.5 mm tall.
    const pinShape = new T.LatheGeometry([[0, 0], [.0024, 0], [.0024, .0007], [.0016, .0013], [.0015, .0035], [.0017, .0058], [.0035, .0064], [.0035, .0076], [.0029, .0084], [0, .0085]].map(([x, y]) => new T.Vector2(x, y)), 20).rotateX(Math.PI / 2);
    const PIN_COLOURS = [0xd8262e, 0x1f6fd1, 0xf2c230, 0x2a9d55, 0xf4f2ec, 0xf07c1e, 0x111214];
    const pins = PIN_COLOURS.map(color => new T.MeshPhysicalMaterial({color, roughness: .25, clearcoat: .6, clearcoatRoughness: .15}));
    const card = new T.MeshStandardMaterial({color: 0xf2efe8, roughness: .9});
    settling.push(portfolioData().then(data => {
        const shown = data.projects.filter(p => p.image && !['Coursework', 'Awards & Certificates'].includes(p.category)).slice(0, SPOTS.length);
        shown.forEach((project, i) => texture('../' + project.image, map => {
            map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4;
            const aspect = map.image.width / map.image.height, ph = aspect > 1 ? .095 / aspect : .1, pw = ph * aspect;
            const print = new T.Group(), [x, y] = SPOTS[i];
            const paper = new T.Mesh(new T.PlaneGeometry(pw + .012, ph + .016), card); paper.position.y = -.002;
            const photo = new T.Mesh(new T.PlaneGeometry(pw, ph), new T.MeshStandardMaterial({map, roughness: .7})); photo.position.z = .0005;
            print.add(paper, photo);
            // One pin near the top middle, each print's its own colour, a little off true.
            const pin = new T.Mesh(pinShape, pins[(i * 3) % pins.length]);
            pin.position.set(((i * 7) % 5 - 2) * .002, ph / 2 - .001, .0006); pin.rotation.set((i % 3 - 1) * .06, (i * 2 % 3 - 1) * .06, 0);
            pin.castShadow = true; print.add(pin);
            // Each a little further out than the one before, so where two overlap one lies plainly on the other.
            print.position.set(x, y, .009 + i * .0016); print.rotation.z = ((i * 7919) % 9 - 4) * .015;
            print.traverse(node => { if (node.isMesh) node.receiveShadow = true; });
            board.add(print);
            hang(pics, print, project.id, new T.Vector3(0, 0, 1));
        }));
    }).catch(() => {}));
}

// The right-hand wall, by the door: the certificates framed about it between the corner and the door,
// and past the door a light switch and a small round wall clock at the time of the visit.
function rightWall(scene, add, pics) {
    const face = new T.Group(); face.position.set(RIGHT, 0, 0); face.rotation.y = -Math.PI / 2; scene.add(face);
    // (On the wall: x along it toward the room's front, y up, z out from it.)
    const put = (geometry, material, x, y, z) => { const mesh = new T.Mesh(geometry, material); mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true; face.add(mesh); return mesh; };
    const white = new T.MeshStandardMaterial({color: 0xf6f4ef, roughness: .4});
    // The switch: a white rocker plate at hand height a hand's breadth from the door's corner.
    put(new T.BoxGeometry(.072, .116, .006), white, 1.46, 1.0, .003);
    put(new T.BoxGeometry(.034, .066, .008), white, 1.46, 1.0, .007).rotation.x = -.06;
    // The certificates (the Awards & Certificates projects' pictures), framed and hung about the wall
    // between the corner and the door, each its own size and a little askew. (x, y, width, tilt.)
    const black = new T.MeshStandardMaterial({color: 0x161412, roughness: .5}), matte = new T.MeshStandardMaterial({color: 0xf3efe6, roughness: .9});
    const SLOTS = [[.13, 1.62, .15, .02], [.35, 1.72, .12, -.015], [.31, 1.38, .17, -.01], [.11, 1.17, .13, .025], [.27, .96, .15, -.02]];
    settling.push(portfolioData().then(data => {
        const certificates = data.projects.filter(p => p.image && (p.category === 'Awards & Certificates' || p.additionalCategories?.includes('Awards & Certificates'))).slice(0, SLOTS.length);
        certificates.forEach((project, i) => texture('../' + project.image, map => {
            map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4;
            const [x, y, width, tilt] = SLOTS[i], aspect = map.image.width / map.image.height, w = aspect > 1 ? width : width * aspect * 1.2, h = w / aspect;
            const frame = new T.Group(); frame.position.set(x, y, 0); frame.rotation.z = tilt; face.add(frame);
            for (const [geometry, material, z] of [[new T.BoxGeometry(w + .04, h + .04, .016), black, .008], [new T.PlaneGeometry(w + .026, h + .026), matte, .0165], [new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({map, roughness: .6}), .0167]]) {
                const mesh = new T.Mesh(geometry, material); mesh.position.z = z; mesh.castShadow = mesh.receiveShadow = true; frame.add(mesh);
            }
            hang(pics, frame, project.id, new T.Vector3(-1, 0, 0));
        }));
    }).catch(() => {}));
    // The clock: a black rim, a white face with its twelve marks, its hands at the time it was hung.
    // The clock: past the door, over the switch.
    const clock = new T.Group(); clock.position.set(1.49, 1.55, 0); clock.scale.setScalar(.78); face.add(clock);
    const part = (geometry, material, x, y, z) => { const mesh = new T.Mesh(geometry, material); mesh.position.set(x, y, z); clock.add(mesh); return mesh; };
    part(new T.CylinderGeometry(.13, .13, .03, 48).rotateX(Math.PI / 2), black, 0, 0, .015).castShadow = true;
    part(new T.CircleGeometry(.118, 48), white, 0, 0, .031);
    for (let k = 0; k < 12; k++) {
        const a = k * Math.PI / 6, mark = part(new T.PlaneGeometry(k % 3 ? .004 : .007, k % 3 ? .014 : .022), black, Math.sin(a) * .1, Math.cos(a) * .1, .032);
        mark.rotation.z = -a;
    }
    const now = new Date(), hours = (now.getHours() % 12 + now.getMinutes() / 60) / 12, minutes = now.getMinutes() / 60;
    for (const [turn, long, wide] of [[hours, .062, .007], [minutes, .092, .005]]) {
        const hand = part(new T.PlaneGeometry(wide, long).translate(0, long / 2 - .01, 0), black, 0, 0, .033 + wide / 1000);
        hand.rotation.z = -turn * Math.PI * 2;
    }
    part(new T.CircleGeometry(.008, 16), black, 0, 0, .035);
}

// The door to the garage in the right wall by the desk's end (door.js, the garage's own door the same),
// facing into the room, hung on its front edge to open away into the white. `box` is what a click on it
// picks; `casing`, its moulding, what is outlined; `out` the way it faces.
function garageDoor(scene, THICK) {
    const {z0, z1, high} = DOOR, made = door({width: z1 - z0, height: high, thick: THICK});
    made.group.position.set(RIGHT, 0, (z0 + z1) / 2); made.group.rotation.y = -Math.PI / 2;
    scene.add(made.group); made.group.updateMatrixWorld(true);
    return {box: made.box(), casing: made.casing, open: made.open, middle: made.group.localToWorld(made.middle.clone()), out: new T.Vector3(-1, 0, 0)};
}

// The room round the desk, for its warmth: a rug, a floor lamp in the corner, floating shelves of
// books and candles and a trailing plant on the left wall, framed project posters, a tall plant.
function furnishRoom(scene, add) {
    const LEFT = -WALL / 2, mat = (color, more = {}) => new T.MeshStandardMaterial({color, roughness: .8, ...more});
    // The rug: a terracotta shag, a cream border and bands, tasselled at its ends. Grown as hair and
    // baked in Cycles (cad/blender/bake-rug.py) over 1.6 x 0.9 m: colour, the pile's ragged edge as
    // alpha, its occlusion and a normal map from its height. The rug itself is 1.5 x 0.82 m.
    const pile = new T.MeshPhysicalMaterial({color: 0x9c4a32, roughness: .95, sheen: .6, sheenRoughness: .7, sheenColor: 0xffd8c0,
        aoMapIntensity: .7, normalScale: new T.Vector2(.7, .7), transparent: true, depthWrite: false});
    for (const [name, slot] of [['color', 'map'], ['alpha', 'alphaMap'], ['ao', 'aoMap'], ['normal', 'normalMap']]) texture(`textures/rug-${name}.jpg`, map => {
        if (slot === 'map') { map.colorSpace = T.SRGBColorSpace; pile.color.set(0xffffff); }
        map.anisotropy = 8; pile[slot] = map; pile.needsUpdate = true;
    });
    add(new T.PlaneGeometry(1.6, .9).rotateX(-Math.PI / 2), pile, -.05, .004, 1.05).castShadow = false;

    // The floor lamp in the front left corner: a black stand, a linen drum shade lit from inside. It stands
    // well forward, by the view, so the whole desk's view (`overview`) never takes it in.
    const black = mat(0x1c1a18, {roughness: .4, metalness: .3}), lampAt = new T.Vector3(LEFT + .2, 0, 1.4);
    add(new T.CylinderGeometry(.13, .14, .025, 40), black, lampAt.x, .0125, lampAt.z);
    add(new T.CylinderGeometry(.009, .009, 1.5, 12), black, lampAt.x, .76, lampAt.z);
    const linen = new T.MeshStandardMaterial({color: 0xf3e2c4, roughness: .9, side: T.DoubleSide, emissive: 0xffc88a, emissiveIntensity: .9});
    add(new T.CylinderGeometry(.14, .16, .26, 48, 1, true), linen, lampAt.x, 1.55, lampAt.z).castShadow = false;
    const corner = new T.PointLight(0xffd0a8, 1, 3.2, 1.3);
    corner.position.set(lampAt.x, 1.5, lampAt.z); scene.add(corner);

    // Two floating shelves on the left wall (`hung`: put up DROP lower).
    const hung = (geometry, material, x, y, z, ry) => add(geometry, material, x, y - DROP, z, ry);
    // The desk's walnut, plain (its own maps, baked with the desk's without its wear and marks), the grain along each board.
    const walnut = mat(0x4a2e1e, {roughness: .5}), along = 1.4;
    for (const [name, slot] of [['color', 'map'], ['roughness', 'roughnessMap'], ['normal', 'normalMap']]) texture(`textures/shelf-walnut-${name}.jpg`, map => {
        if (slot === 'map') { map.colorSpace = T.SRGBColorSpace; walnut.color.set(0xffffff); }
        if (slot === 'roughnessMap') walnut.roughness = 1;
        walnut[slot] = map; walnut.needsUpdate = true;
    });
    const board = k => {   // the desk's maps cover its 1.76 x 0.56 m top: each face takes a piece of them that size
        const g = new T.BoxGeometry(.16, .025, .5), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
        for (let i = 0; i < p.count; i++) {
            const [a, b] = Math.abs(n.getZ(i)) > .5 ? [p.getX(i), p.getY(i)] : [p.getZ(i), Math.abs(n.getY(i)) > .5 ? p.getX(i) : p.getY(i)];
            uv.setXY(i, a / 1.76 + .25 + k * .4, b / .56 + .3 + k * .2);
        }
        return g;
    };
    for (const [k, y] of [1.2, 1.5].entries()) hung(board(k), walnut, LEFT + .08, y - .0125, along);
    // Lower: three cream candles, lit, and a stack of books lying flat.
    const wax = mat(0xf4ead8, {roughness: .6}), flame = new T.MeshBasicMaterial({color: 0xffc46a});
    for (const [z, h] of [[1.23, .09], [1.29, .06], [1.34, .12]]) {
        hung(new T.CylinderGeometry(.022, .022, h, 24), wax, LEFT + .08, 1.2 + h / 2, z);
        const tip = hung(new T.ConeGeometry(.006, .02, 10), flame, LEFT + .08, 1.2 + h + .012, z); tip.castShadow = false;
    }
    const candles = new T.PointLight(0xffa452, .8, 1.4, 1.6);
    candles.position.set(LEFT + .2, 1.33 - DROP, 1.29); scene.add(candles);
    let y = 1.2;
    // Bookcloth baked grey (bake-surfaces.py --piece books), each book its own colour through it: the spine
    // whole on the face to the room, the cloth's weave on the boards, the page block's edges on the rest.
    const leafEdges = mat(0xe6dcc6, {roughness: .95}); surface(leafEdges, 'pages');
    const bound = (colour, h, w, flat) => {
        const g = new T.BoxGeometry(.13, h, w), uv = g.attributes.uv, n = g.attributes.normal;
        if (flat) for (let i = 0; i < uv.count; i++) if (n.getX(i) > .5) uv.setXY(i, uv.getY(i), uv.getX(i));   // the spine along the book
        // The maps' grey is about .456 (linear): the book's colour carried through it.
        const tint = new T.Color(colour).multiplyScalar(2.2), spine = mat(colour, {roughness: .8}), cloth = mat(colour, {roughness: .8});
        surface(spine, 'spine', 1, tint); surface(cloth, 'cloth', 1, tint);
        return [g, flat ? [spine, leafEdges, cloth, cloth, leafEdges, leafEdges] : [spine, leafEdges, leafEdges, leafEdges, cloth, cloth]];
    };
    for (const [h, w, colour] of [[.03, .2, 0x2f4a5f], [.025, .18, 0xb08d57], [.02, .16, 0x6b3a3a]]) { hung(...bound(colour, h, w, true), LEFT + .08, y + h / 2, 1.52); y += h; }
    // Upper: books standing, and a little pot of trailing ivy hanging over the edge.
    let z = 1.18;
    for (const [w, h, colour] of [[.025, .2, 0x3e5b45], [.02, .17, 0xc9b28a], [.03, .22, 0x7a3b2e], [.018, .16, 0x2f3b5f], [.024, .19, 0xd9cbb0]]) {
        hung(...bound(colour, h, w, false), LEFT + .08, 1.5 + h / 2, z + w / 2); z += w + .002;
    }
    hung(new T.CylinderGeometry(.045, .035, .08, 28), mat(0xd9cfc0, {roughness: .7}), LEFT + .08, 1.54, 1.55);
    // Ivy trailing from the pot: four stems up out of the soil, over the rim and the shelf's front edge and down,
    // leaves on short stalks along them turned out to the room at their own angles, and a crown of them in the
    // pot. Glossy dark green, both sides, a little lit from within so leaves in shade stay green, not black.
    const ivy = new T.MeshStandardMaterial({color: 0x2f5a2c, roughness: .32, side: T.DoubleSide, emissive: 0x0b1a0a});
    const vine = mat(0x4b5a30, {roughness: .7});
    // An ivy leaf, about 2.6 cm: three lobes on a 1 cm stalk, the stalk's end at the origin and the leaf up +y.
    const lobes = new T.Shape().moveTo(0, -.012);
    for (const [cx, cy, x, y] of [[.014, -.007, .012, .004], [.009, .006, .005, .006], [.004, .015, 0, .014], [-.004, .015, -.005, .006], [-.009, .006, -.012, .004], [-.014, -.007, 0, -.012]]) lobes.quadraticCurveTo(cx, cy, x, y);
    const leafShape = mergeGeometries([new T.ShapeGeometry(lobes, 3).translate(0, .022, 0), new T.BoxGeometry(.0012, .01, .0006).translate(0, .005, 0)]);
    let ivySeed = 7; const r = () => (ivySeed = ivySeed * 16807 % 2147483647) / 2147483647;
    const pot = new T.Vector3(LEFT + .08, 1.54, 1.55), world = (x, y, z) => new T.Vector3(x, y - DROP, z);
    const leafAt = (p, out, hang, size) => {   // a leaf on its stalk at p (as hung), facing along out
        const leaf = hung(leafShape, ivy, p.x, p.y, p.z);
        leaf.lookAt(world(p.x + out.x, p.y + out.y, p.z + out.z));
        leaf.rotateZ(hang ? Math.PI + (r() - .5) * 1.4 : (r() - .5) * 1.2); leaf.rotateX(-.3 - r() * .6);
        leaf.scale.setScalar(size); leaf.castShadow = false;
    };
    for (const [a, long] of [[-1, .16], [-.35, .24], [.3, .2], [.95, .12]]) {
        const sa = Math.sin(a), ca = Math.cos(a), sway = (r() - .5) * .02;
        const stem = new T.CatmullRomCurve3([
            new T.Vector3(pot.x + .03 * ca, 1.575, pot.z + .03 * sa), new T.Vector3(pot.x + .048 * ca, 1.586, pot.z + .048 * sa),
            new T.Vector3(LEFT + .15, 1.53, pot.z + .07 * sa), new T.Vector3(LEFT + .168, 1.493, pot.z + .085 * sa),
            new T.Vector3(LEFT + .18 + sway, 1.5 - long * .6, pot.z + .09 * sa + sway), new T.Vector3(LEFT + .185, 1.5 - long, pot.z + .09 * sa - sway)]);
        hung(new T.TubeGeometry(stem, 48, .0011, 5), vine, 0, 0, 0).castShadow = false;
        const n = Math.round(stem.getLength() / .022);
        for (let k = 1; k <= n; k++) {
            const u = k / n, p = stem.getPointAt(Math.min(u, .99));
            const out = new T.Vector3(1, (r() - .5) * .6, .5 * sa + (r() - .5) * .8).normalize();
            leafAt(p, out, u > .25, (.65 + .35 * r()) * (1 - .35 * u));
        }
    }
    for (let k = 0; k < 7; k++) {   // the crown, in the pot
        const b = k / 7 * 2 * Math.PI + r() * .5, p = new T.Vector3(pot.x + .022 * Math.cos(b), 1.578, pot.z + .022 * Math.sin(b));
        leafAt(p, new T.Vector3(Math.cos(b), .8 + r() * .6, Math.sin(b)).normalize(), false, .8 + .3 * r());
    }

    // An old cast-iron radiator on the left wall: Terma's Oxford 710 with its valves and feet, from "Oxford
    // cast iron radiator (larger version 710)" by termagroup on Sketchfab, CC BY 4.0
    // (cad/models/desk-props/oxford-radiator.glb: 1K WebP maps, meshopt, 34k triangles). Scaled down to the
    // old one's place, 0.47 m along the wall from z 0.2 and no taller than 0.67 m, and flattened to 8 cm deep
    // to stand in the 10 cm between the wall and the desk's side, 1 cm off each, facing into the room.
    settling.push(new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('models/desk-props/oxford-radiator.glb').then(({scene: model}) => {
        const shine = roomReflection();
        model.rotation.y = Math.PI / 2;
        model.traverse(node => {
            if (!node.isMesh) return;
            node.castShadow = node.receiveShadow = true;
            if (node.material.metalness > 0 || node.material.metalnessMap) node.material.envMap = shine;
        });
        const size = new T.Box3().setFromObject(model).getSize(new T.Vector3());
        const along = Math.min(.47 / size.z, .67 / size.y);
        model.scale.set(along, along, .08 / size.x); // turned a quarter, its own z is the depth off the wall
        const box = new T.Box3().setFromObject(model);
        model.position.set(LEFT + .01 - box.min.x, -box.min.y, .2 - box.min.z);
        scene.add(model);
    }).catch(error => console.warn('No radiator', error)));

    // Framed posters of the projects on the left wall, over the desk.
    settling.push(portfolioData().then(data => {
        const images = data.projects.map(p => p.image).filter(Boolean);
        [[images[2], .3, 1.62 - DROP, .34], [images[5], .62, 1.55 - DROP, .24], [images[8], .62, 1.83 - DROP, .2]].forEach(([src, at, high, size]) => src && texture('../' + src, map => {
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

    // Lucky bamboo beside the desk's right end, just in front of it, in a cream glazed ceramic pot: dark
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
    // under Modern Communications Systems, each with its cover on top (its picture on laminated board, sheen,
    // scuffs and rubbed white edges, from bake-surfaces.py --piece books; until it is there, the board shows
    // its colour) and a cream page block a little inside the boards.
    const pages = new T.MeshStandardMaterial({color: 0xe6dcc6, roughness: .95}); surface(pages, 'pages');
    const book = (x, y, z, [w, d, h], turn, colour, cover) => {
        const group = new T.Group(), board = .0022, plain = new T.MeshStandardMaterial({color: colour, roughness: .55});
        const spined = new T.MeshStandardMaterial({color: colour, roughness: .55}), tint = new T.Color(colour).multiplyScalar(2.2);
        surface(plain, 'cloth', 1, tint); surface(spined, 'spine', 1, tint);   // bookcloth baked grey, in the book's colour
        const front = new T.MeshStandardMaterial({color: colour, roughness: .45}); surface(front, cover);
        add(new T.BoxGeometry(w, h - 2 * board, d - .006), pages, .002, h / 2, 0, group);
        add(new T.BoxGeometry(w, board, d), plain, 0, board / 2, 0, group);
        // The cover's picture on the top board's upper face: its left edge at the spine (-x), its top at -z.
        add(new T.BoxGeometry(w, board, d), [plain, plain, front, plain, plain, plain], 0, h - board / 2, 0, group);
        const spine = add(new T.CylinderGeometry(h / 2, h / 2, d, 24, 1, false, Math.PI, Math.PI), spined, -w / 2, h / 2, 0, group);
        spine.rotation.x = Math.PI / 2; spine.scale.set(.35, 1, 1);
        group.position.set(x, y, z); group.rotation.y = turn; scene.add(group);
        return y + h;
    };
    // Turned a quarter, so the spine (down the cover's height) runs along the shelf and faces the room.
    const stack = book(SHELF.x + .02, top, middle, [.088, .11, .024], Math.PI / 2 + .04, 0x22327a, 'cover-mech');
    const onTop = book(SHELF.x + .022, stack, middle - .002, [.07, .098, .017], Math.PI / 2 - .06, 0x3a3060, 'cover-comms');

    // The planters: printed in blue with fine ribs twisting up them, on a white tray.
    const tray = new T.MeshStandardMaterial({color: 0xf4f4f2, roughness: .4});
    const trayX = SHELF.x + .125;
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
    place('bottle-opener-linkedin', SHELF.x + .022, onTop, middle, .43);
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

// What the robots under the desk reflect: the room gone dark, as it is round them, and the lamps as a
// photo studio's softboxes (one overhead, a tall strip either side, a low one behind the camera), so
// the blasted channel shows bright edges against dark ones instead of one even brown-grey.
function robotReflection() {
    const S = 128;
    const face = (...boxes) => {
        const c = Object.assign(document.createElement('canvas'), {width: S, height: S}), k = c.getContext('2d');
        k.fillStyle = '#16120f'; k.fillRect(0, 0, S, S);
        for (const [x, y, w, h, tone] of boxes) { k.fillStyle = tone; k.fillRect(x * S, y * S, w * S, h * S); }
        return c;
    };
    const cube = new T.CubeTexture([
        face([.4, .05, .14, .8, '#ffffff']),                          // +x: the desk lamp, a tall strip
        face([.45, .1, .12, .75, '#d8d0c8']),                         // -x: the floor lamp
        face([.15, .15, .7, .7, '#ffffff']),                          // +y: the softbox overhead
        face([0, 0, 1, 1, '#0c0806']),                                // -y: the dark oak
        face([.05, .55, .9, .12, '#bfb8b0']),                         // +z: the room behind the camera
        face([.3, .12, .4, .45, '#5a5668'])]);                        // -z: the window
    cube.colorSpace = T.SRGBColorSpace; cube.needsUpdate = true;
    return cube;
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
// The MotionModule's case as printed: charcoal PLA standing on its base, its layers showing, and the
// lettering cut 0.4 mm into its top (at 29.1 mm under the face at 29.5) filled in a second colour as
// on the real one: blue, but every "Vin" and the dot cut under "IMU" red.
const LETTERING = 0x4a86e8, POWER = 0xe0452b;
// "Vin" heads each driver's row of terminal labels: the near row's left end, the far row's right.
const isVin = (x, y) => { const from = y < -.033 ? .050 : y > .025 ? .085 : null; return from !== null && ((x - from) % .055 + .055) % .055 < .011; };
function printedCase(model) {
    const mesh = named(model, /^COMPOUND$/);
    if (!mesh) return;
    const geometry = mesh.geometry.clone(), at = geometry.attributes.position;
    const index = geometry.index ? geometry.index.array : Array.from({length: at.count}, (_, i) => i);
    const rest = [], blue = [], red = [];
    for (let t = 0; t < index.length; t += 3) {
        const v = [0, 1, 2].map(k => index[t + k]), z = v.map(i => at.getZ(i)), low = Math.min(...z), high = Math.max(...z);
        const x = v.reduce((s, i) => s + at.getX(i), 0) / 3, y = v.reduce((s, i) => s + at.getY(i), 0) / 3;
        const dot = low < .02945 && v.every(i => at.getZ(i) > .02 && Math.hypot(at.getX(i) - .0367, at.getY(i) + .0299) < .0017);
        // The rim's edges lie at the lettering's depth too: outside where the words are cut, or long strips.
        const long = v.some(i => v.some(j => Math.hypot(at.getX(i) - at.getX(j), at.getY(i) - at.getY(j)) > .012));
        const word = low > .02905 && low < .02945 && high < .02955 && !long && x > .025 && x < .165 && y > -.042 && y < .034;
        (dot ? red : word ? (isVin(x, y) ? red : blue) : rest).push(...v);
    }
    geometry.setIndex([...rest, ...blue, ...red]);
    geometry.clearGroups();
    geometry.addGroup(0, rest.length, 0); geometry.addGroup(rest.length, blue.length, 1); geometry.addGroup(rest.length + blue.length, red.length, 2);
    const base = new T.Vector3(0, 0, -1);
    mesh.geometry = geometry;
    // The fills glow a little of their own colour, so they still read in the room's dim light.
    const fill = color => Object.assign(pei({color: new T.Color(color)}, base, {roughness: .5}), {emissive: new T.Color(color), emissiveIntensity: .45});
    mesh.material = [pei({color: new T.Color(0x5c5c62)}, base, {roughness: .75}), fill(LETTERING), fill(POWER)];
    // The cover and side walls share a single CAD body. Look through it while
    // comparing driver counts, then restore the printed labels for the bench.
    const solid = mesh.material;
    let cutaway;
    model.userData.revealDrivers = show => {
        if (show) cutaway ??= solid.map((material, i) => Object.assign(material.clone(),
            {transparent: true, opacity: i ? 0 : .085, depthWrite: false}));
        mesh.material = show ? cutaway : solid;
    };
}
const named = (root, pattern) => { let found = null; root.traverse(node => { if (!found && node.isMesh && pattern.test(node.name || node.parent?.name)) found = node; }); return found; };

// Everything on and over the desk, live. `except` is the project its own viewer builds itself; the
// projects of `detail` load in full, the rest in their light versions.
// A screen drawn over the glass or panel it lies on: the XL's is 0.02 mm in front of its panel, the
// camera's inside its glass, the Mini's 0.1 mm off its bezel, and from across the room those fought
// in the depth buffer and flickered. Pulled forward in depth only, so nothing moves.
const onTop = material => Object.assign(material, {polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4});
// What `readAssembly` (inspection.js) reads of a GLTF parser, its node names: kept whole, each held its file's
// decoded copy for as long as the room was open (tens of megabytes a robot).
const slim = parser => ({associations: parser.associations, json: parser.json});
export async function furnish(scene, revision, {except = null, detail = []} = {}) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const load = id => loader.loadAsync(`models/${revision}/${id}/${detail.includes(id) ? 'assembly' : 'light'}.glb`).then(g => g.scene);
    const others = ['digital-camera', 'glowlings', 'motion-module', 'motion-module-mini'].filter(id => id !== except);
    const [board, ...loaded] = await Promise.all([load('trainui-xl'), ...others.map(load)]);
    const props = Object.fromEntries(others.map((id, i) => [id, loaded[i]]));
    // The three swerve modules, loading while the rest is built: their files, and whether they stand z-up.
    const swerves = Promise.all(SWERVES.map(([id, file, zUp]) => loader.loadAsync(file.replace('$', revision))
        .then(g => ({id, model: g.scene, zUp, parser: slim(g.parser)}), () => null)));
    // The robots on the floor under the desk, building while the desk is dressed (the room adds them).
    const reflection = robotReflection();
    const floor = import('./floor-robots.js').then(m => m.floorRobots(loader, revision, DESK, reflection));
    strip(scene);

    board.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(board);
    // Its back flat on the wall, its bottom edge at BOARD_Y.
    board.position.set(BOARD_X, BOARD_Y - box.min.y, -box.min.z);
    board.traverse(node => { if (node.isMesh) node.castShadow = node.receiveShadow = true; });
    scene.add(board);
    board.updateMatrixWorld(true);
    finishTrainXL(board, reflection);
    const display = named(board, /^display_screen/);
    const surface = Object.assign(document.createElement('canvas'), {width: TRAIN_SCREEN.width, height: TRAIN_SCREEN.height});
    const train = createTrainScreen(surface);
    const texture = screenTexture(display, surface);
    onTop(display.material);
    const glow = new T.PointLight(0x7f9cff, .04, .9, 2);
    glow.position.set(BOARD_X, BOARD_Y + .17, .12);
    scene.add(glow);
    // What is clicked to pick the board: its case and screen, not its lead.
    const caseBox = new T.Box3().setFromObject(display);
    board.traverse(node => { if (node.isMesh && /^COMPOUND/.test(node.name || node.parent?.name)) caseBox.union(new T.Box3().setFromObject(node)); });

    // Its lead: pushed home in the inlet, then straight down the wall to the desk.
    const inlet = board.localToWorld(new T.Vector3(mm(INLET[0]), mm(INLET[1]), mm(INLET[2])));
    const top = tailOf(plugIn(scene, inlet, new T.Vector3(0, 1, 0)));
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
    const caseMesh = new T.Mesh(shell, filamentPrint(0x25262a, new T.Vector3(0, 0, 1)));
    caseMesh.material.envMap = reflection;
    mini.add(caseMesh);
    const bezel = new T.Mesh(new T.BoxGeometry(.058, .03, .001), new T.MeshStandardMaterial({color: 0xe8e8e4, roughness: .6}));
    bezel.position.set(-.001, -.001, md / 2 + .0002);
    const paper = Object.assign(document.createElement('canvas'), {width: 250, height: 122});
    const miniScreen = createMiniScreen(paper, train.state);
    const ink = new T.CanvasTexture(paper);
    ink.colorSpace = T.SRGBColorSpace; ink.magFilter = T.NearestFilter; ink.anisotropy = 8;
    const epaper = new T.Mesh(new T.PlaneGeometry(.0515, .0251), new T.MeshStandardMaterial({map: ink, emissiveMap: ink, emissive: 0xffffff, emissiveIntensity: .35, roughness: .85}));
    epaper.position.set(-.001, -.001, md / 2 + .0008);
    onTop(epaper.material);
    mini.add(bezel, epaper);
    mini.position.set(MINI_X, SHELF.y + mh / 2 + .001, SHELF.depth / 2 + .005);
    mini.traverse(node => { node.castShadow = node.receiveShadow = !!node.isMesh; });
    scene.add(mini);
    shelf(scene, loader);
    mini.updateMatrixWorld(true);
    // Its lead from the port on top over to the shelf's left end, then down the wall to the desk.
    const miniTop = tailOf(plugIn(scene, mini.localToWorld(new T.Vector3(0, mh / 2 + .001, 0)), new T.Vector3(0, -1, 0)));
    const miniLane = laneZ('mini'), down = SHELF.x - SHELF.width / 2 - .012;
    scene.add(tube(cablePath('mini', [miniTop, miniTop.clone().add(new T.Vector3(0, .02, 0)), new T.Vector3(down + .015, miniTop.y + .025, .025),
        new T.Vector3(down, SHELF.y, miniLane), new T.Vector3(down, SHELF.y - .2, miniLane), new T.Vector3(down, DESK_TOP + .03, miniLane), new T.Vector3(down, LANE_Y + .003, miniLane)])));

    // The camera and Star where their own viewers put them; Star on its printed stand, its face live
    // and its lead plugged in.
    const ticks = [];
    // Camera Z runs up the shell. On the star it runs through the face.
    // Use the printed body only, keeping the display, lens, switches and clip independent.
    props.glowlings?.traverse(node => {
        if (!node.isMesh) return;
        if (node.material.name === 'Case black PLA') {
            node.material = filamentPrint(0x080808, new T.Vector3(0, 0, 1), {fine: true, edge: true});
            node.material.envMap = reflection;
            node.material.envMapIntensity = .28;
        }
        if (node.name === 'Carabiner')
            node.material = new T.MeshStandardMaterial({color: 0x262629, metalness: .79, roughness: .35, envMap: reflection});
    });
    props['digital-camera']?.traverse(node => {
        if (!node.isMesh) return;
        if (node.name === 'full_case') fitCameraCase(node, reflection);
        if (node.name === 'lens_glass')
            node.material = new T.MeshPhysicalMaterial({color: 0x1e243a, roughness: .085, clearcoat: 1, clearcoatRoughness: .04, envMap: reflection});
        if (node.name === 'joystick_housing')
            node.material = new T.MeshStandardMaterial({color: 0xe7ce9d, roughness: .32, metalness: .76, envMap: reflection});
    });
    // The two leads a click pulls out and pushes back in when their project is looked at (`plugs`):
    // the plug slid out of its socket, the cable drawn again from it, and the device told as its own
    // firmware finds out (`react`, after how long that takes).
    const plugs = [];
    // The plug slides out or in over 0.4 s, eased, its cable drawn again each frame; a click mid-way turns it back from where it is.
    const pluggable = (id, lead, cable, made, react) => {
        const home = lead.position.clone(), out = new T.Vector3(0, -1, 0).applyQuaternion(lead.quaternion).multiplyScalar(mm(16));
        let plugged = true, told = 0, at = 0, from = 0, start = null;
        const place = () => {
            lead.position.copy(home).addScaledVector(out, at); lead.updateMatrixWorld(true);
            made.removeFromParent(); made.geometry.dispose(); made = cable(); scene.add(made);
        };
        ticks.push(time => {
            if (start === null) return;
            if (start < 0) start = time;
            const k = Math.min(1, (time - start) / PLUG_MS);
            at = from + ((plugged ? 0 : 1) - from) * k * k * (3 - 2 * k);
            place();
            if (k === 1) start = null;
        });
        // (`quiet`: pulled out as it is picked up, the device is not told; it is in hand, showing off.)
        plugs.push({id, lead, get cable() { return made; }, get plugged() { return plugged; }, toggle(quiet = false) {
            plugged = !plugged; from = at; start = -1;
            const now = ++told; if (!quiet) react(plugged, fn => now === told && fn());
        },
        // Out at once, untold (Star set back down off its lead, before it is plugged in again).
        unplug() { plugged = false; at = from = 1; start = null; ++told; place(); }});
    };
    if (props['digital-camera']) {
        const camera = props['digital-camera'];
        stand(camera, 'digital-camera'); scene.add(camera);
        const {lead, cable, made} = cameraLead(scene, camera);
        let lcd = null; camera.traverse(node => { if (node.name === 'lcd_screen') lcd = node; });
        if (lcd) {
            const canvas = Object.assign(document.createElement('canvas'), {width: 640, height: 480});
            const screen = cameraScreen(canvas), map = screenTexture(lcd, canvas); onTop(lcd.material);
            // Held and in use (`holdCamera` in room3d), its firmware's own screen (camera-ui.js, 240 × 135) is
            // shown instead, stretched over the screen as this one is.
            let firmware = null;
            const draw = canvas.getContext('2d');
            ticks.push(time => {
                if (firmware) {
                    if (firmware.update(time) === false) return;
                    draw.drawImage(firmware.canvas, 0, 0, 320, 240);
                    map.needsUpdate = true;
                }
                else if (screen.update(time)) map.needsUpdate = true;
            });
            camera.userData.lcd = lcd;
            camera.userData.firmware = ui => { firmware = ui; };
            // Its five-way joystick, its stick pivoting in its collar (at 18.8, 33.2, 21.9 mm), tipped toward
            // `tipTo` and pushed in until `pushUntil`; its black power button pressed in at `pressedAt`; the
            // board's LED lit through its window while the firmware has it on.
            const moving = [];
            let power = null, led = null;
            camera.traverse(node => {
                if (node.isMesh && /^joystick_(cap|stick)/.test(node.name)) moving.push(node);
                if (node.isMesh && /^button_right_stem/.test(node.name)) power = node;
                if (node.isMesh && /^button_left_cap/.test(node.name)) led = node;
            });
            const stick = new T.Group(), controls = {stick, tipTo: new T.Vector2(), pushUntil: 0, pressedAt: -1e9};
            stick.position.set(...JOYSTICK.map(mm)); camera.add(stick); camera.updateMatrixWorld(true);
            for (const node of moving) stick.attach(node);
            const powerHome = power?.position.clone(), tip = new T.Vector2();
            if (led) { led.material = led.material.clone(); led.material.toneMapped = false; led.userData.off = led.material.color.clone(); }
            const cap = moving.find(m => /^joystick_cap/.test(m.name));
            if (cap) cap.material = cap.material.clone();
            let pushed = 0, lit = null;
            ticks.push(() => {
                const now = performance.now();
                if (controls.flickUntil && now > controls.flickUntil) { controls.flickUntil = 0; controls.tipTo.set(0, 0); }
                const demo = controls.demo;
                tip.lerp(controls.tipTo, .45);
                pushed += ((demo?.push ?? (now < controls.pushUntil ? 1 : 0)) - pushed) * .5;
                stick.rotation.set(-tip.y * .48, tip.x * .48, 0);
                stick.position.set(mm(JOYSTICK[0]+tip.x*.85),mm(JOYSTICK[1]+tip.y*.85),mm(JOYSTICK[2]-1.2*pushed));
                if (cap?.material.emissive) cap.material.emissive.set(demo?.lit || pushed>.3 || tip.lengthSq()>.1 ? 0xffb64a : 0);
                // (The button's node is turned a quarter round: in toward the case is up its own y.)
                if (power) { power.position.copy(powerHome); power.position.y += mm(.6) * Math.max(0, 1 - (now - controls.pressedAt) / 180); }
                const on = !!(demo?.flash || firmware?.ledOn?.());
                if (led && on !== lit) {
                    lit = on;
                    led.material.color.copy(on ? new T.Color(0) : led.userData.off); led.material.emissive.set(on ? 0xb050ff : 0); led.material.emissiveIntensity = on ? 2 : 0;
                }
            });
            camera.userData.controls = controls;
            // Its firmware reads the battery: a step in it over 100 mV and it shows "--%" while it settles (3 s),
            // then its estimate, about 96% on USB and about 40% on the cell. Charging is the board's blue LED only.
            pluggable('digital-camera', lead, cable, made, (on, later) => { screen.settle(); setTimeout(() => later(() => screen.battery(on ? 96 : 40)), 3000); });
        }
    }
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
        // Its gate is bare brushed aluminium, silver against the black anodised loop.
        for (const node of links) if (/gate/i.test(node.name)) node.material = new T.MeshStandardMaterial({color: 0xd5d9de, metalness: 1, roughness: .28, envMap: roomReflection(), envMapIntensity: 1.1});
        // Held in the hand, it swings free on its bend (`swingCarabiner`); hung up it points straight up.
        if (links.length) star.userData.carabiner = {swing, rest, hung: swing.quaternion.clone()};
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
        // Picked by Star itself and its stand, not the box round them (`picked`).
        star.userData.hit = [star, holder];
        const face = named(star, /^TFT.screen/i);
        // Plugged in it charges: green eyes and bubbles. Its BatteryState sees the voltage step either way
        // in a couple of polls, about a second; unplugged, the charge plays out and its own eyes come back.
        let eyes = null;
        if (face) {
            // Prime the canvas before the first frame. An immediate pickup must
            // inherit a live touch controller even on a slow, cold page load.
            const {createStarFace} = await import('./glowlings-face.js');
            const canvas = Object.assign(document.createElement('canvas'), {width: 240, height: 240});
            eyes = createStarFace(canvas);
            // Older cached firmware used setCharging(false) and returned
            // nothing from update. Keep both pickup and screen uploads live.
            eyes.stopCharging ??= () => eyes.setCharging(false);
            eyes.setCharging(true);
            star.userData.face = eyes;
            eyes.update(performance.now());
            const map = screenTexture(face, canvas);
            onTop(face.material);
            ticks.push(time => { if (eyes.update(time) !== false) map.needsUpdate = true; });
        }
        const lead = plugIn(scene, star.localToWorld(new T.Vector3(mm(.1), mm(4.1), mm(3.25))), new T.Vector3(0, 1, 0).applyQuaternion(star.quaternion), 0x1b1b1f);
        const cable = () => tube(cablePath('glowlings', starDrop(tailOf(lead), holder)), mm(1.75), 0x1b1b1f), made = cable(); scene.add(made);
        pluggable('glowlings', lead, cable, made, (on, later) => setTimeout(() => later(() => eyes?.setCharging(on, true)), 1000));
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
        // The full module's servos lay across the Mini, so it has none out; the Mini's lies along its side by
        // the case's end, a few millimetres clear of it, its lead's end toward the header (world x, z and the
        // way its length points; at 45° it lay into the case).
        model.userData.wired = {id, motors: MOTORS[id].flatMap((pair, driver) => pair.map((spot, channel) => ({out: driver * 2 + channel, spot}))),
            servos: id === 'motion-module' ? [] : [{channel: 0, file: '2004-0025-0002', spot: [.467, .544, -67.5]}]};
        wireModule(model, loader, MOTORS[id], model.userData.wired.servos.map(s => [s.file, s.spot, s.channel]), id === 'motion-module' ? 0 : -53.3);
        finishModule(model, reflection);
    }

    // The swerve modules in a row in the middle of the mat, each lying on its side with its wheel
    // turned face-on to the viewer, finished as their real metals and plastics (finish.js),
    // reflecting the room. Their motor leads and zip ties are left off: the desk shows the modules.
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
        // Let go on the mat, it tips over on to the face its weight sits over (`settle`).
        tip.quaternion.premultiply(settle(holder));
        holder.rotation.y = turn; holder.updateMatrixWorld(true);
        // Measured on its points (`precise`): turned parts' own boxes reach below them, and the goBILDA pod stood 11 mm up.
        const box = new T.Box3().setFromObject(holder, true);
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
    // TrainUI's XL and Mini open one viewer, but each is outlined on its own, as the MotionModule's are.
    // `about` is what the sidebar names while it is looked at: TrainUI's Mini is its own; the MotionModule's two
    // builds are one project, so both are named and carded as the MotionModule (Aloe).
    const pick = [{id: 'trainui-xl', box: caseBox, object: board}, {id: 'trainui-xl', about: 'trainui-mini', box: new T.Box3().setFromObject(caseMesh), object: mini}];
    for (const [id, model] of Object.entries(props)) pick.push({id: id === 'motion-module-mini' ? 'motion-module' : id, about: id.startsWith('motion-module') ? 'motionmodule' : id, box: ownBox(model), object: model, hit: model.userData.hit});
    // The XL export groups the printed layers in one compound. Fade only the shell
    // and display, leaving the board and fasteners in place behind them.
    const front = [];
    const pcb = named(board, /pizero_PCB/i);
    const pi = pcb && new T.Box3().setFromObject(pcb).getCenter(new T.Vector3());
    board.traverse(mesh => {
        if (mesh.isMesh && /^(COMPOUND|display_panel|display_screen)/.test(mesh.name || mesh.parent?.name))
            front.push({mesh, solid: mesh.material});
    });
    function revealPi(amount) {
        for (const part of front) {
            if (!amount) { part.mesh.material = part.solid; continue; }
            const ghost = part.ghost ??= Object.assign(part.solid.clone(), {transparent: true, depthWrite: false});
            ghost.opacity = 1 - amount * (/^COMPOUND/.test(part.mesh.name) ? .94 : 1);
            part.mesh.material = ghost;
        }
    }
    return {board, box, mini, display, epaper, caseMesh, caseBox, props, pick, plugs, update, floor, revealPi, miniScreen, pi, inlet};
}
// The swerve modules on the desk: viewer id, file ($ the revision), z-up, and where (x, z, turn).
// Every project on the desk is first looked at where it lies, and opened on a second click (the camera and
// Star, `HELD`, rise to the view at the first); the
// swerve pods, which have no room of their own, are picked up there and then (`openHere`).
export const visitFirst = () => true;
const isPod = id => SWERVES.some(s => s[0] === id);
// How a thing set down on a flat floor comes to rest, as gravity tips it: it stands on its lowest points,
// and while its centre of mass (each part weighed by the volume of its box) is not over the polygon those
// points make, it rolls about that polygon's nearest edge or corner, toward the centre of mass, until another
// point comes down to the floor; stopped when the centre is over three or more of them. Quasi-static: no
// bounce or slide, the face it ends on is the one gravity takes it to. The turn (about the world's axes,
// `object` standing unturned) that takes it there.
function settle(object) {
    object.updateMatrixWorld(true);
    const points = [], com = new T.Vector3(), m = new T.Matrix4(), one = new T.Matrix4(), v = new T.Vector3(), box = new T.Box3(), size = new T.Vector3();
    let mass = 0;
    object.traverse(node => {
        if (!node.isMesh || !node.visible || node.userData.shell || !node.geometry.attributes.position) return;
        const at = node.geometry.attributes.position;
        if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
        for (let k = 0; k < (node.isInstancedMesh ? node.count : 1); k++) {
            m.copy(node.matrixWorld);
            if (node.isInstancedMesh) { node.getMatrixAt(k, one); m.multiply(one); }
            for (let i = 0; i < at.count; i++) { v.fromBufferAttribute(at, i).applyMatrix4(m); points.push(v.x, v.y, v.z); }
            box.copy(node.geometry.boundingBox).applyMatrix4(m).getSize(size);
            const w = Math.max(size.x, .001) * Math.max(size.y, .001) * Math.max(size.z, .001);
            com.addScaledVector(box.getCenter(v), w); mass += w;
        }
    });
    const turn = new T.Quaternion();
    if (!mass) return turn;
    com.divideScalar(mass);
    const n = points.length / 3, up = new T.Vector3(0, 1, 0), q = new T.Quaternion(), p = new T.Vector3(), pivot = new T.Vector3();
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    for (let step = 0; step < 40; step++) {
        let low = Infinity;
        for (let i = 1; i < points.length; i += 3) low = Math.min(low, points[i]);
        // The points on the floor (within half a millimetre), and the polygon round them.
        const feet = [];
        for (let i = 0; i < n; i++) if (points[i * 3 + 1] < low + .0005) feet.push([points[i * 3], points[i * 3 + 2]]);
        feet.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        const hull = [];
        for (const pass of [feet, [...feet].reverse()]) {
            const start = hull.length;
            for (const f of pass) { while (hull.length >= start + 2 && cross(hull.at(-2), hull.at(-1), f) <= 0) hull.pop(); hull.push(f); }
            hull.pop();
        }
        if (!hull.length) hull.push(feet[0]);
        const c = [com.x, com.z];
        if (hull.length >= 3 && hull.every((a, i) => cross(a, hull[(i + 1) % hull.length], c) >= 0)) break;
        // The nearest point of the polygon's edge to the centre, and the way from it to the centre.
        let best = hull[0], far = Infinity;
        hull.forEach((a, i) => {
            const b = hull[(i + 1) % hull.length], dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz;
            const t = l ? T.MathUtils.clamp(((c[0] - a[0]) * dx + (c[1] - a[1]) * dz) / l, 0, 1) : 0, e = [a[0] + dx * t, a[1] + dz * t];
            const d = Math.hypot(c[0] - e[0], c[1] - e[1]); if (d < far) { far = d; best = e; }
        });
        if (far < 1e-6) break; // balanced on an edge or a corner: it stays
        const way = new T.Vector3(c[0] - best[0], 0, c[1] - best[1]).normalize(), axis = up.clone().cross(way);
        pivot.set(best[0], low, best[1]);
        // Rolled toward the centre, the first point it brings down to the floor.
        let angle = Math.PI / 2;
        for (let i = 0; i < n; i++) {
            p.set(points[i * 3], points[i * 3 + 1], points[i * 3 + 2]).sub(pivot);
            const u = p.dot(way);
            if (u > 1e-5) angle = Math.min(angle, Math.atan2(Math.max(p.y, 0), u));
        }
        angle = Math.max(angle, 1e-4);
        q.setFromAxisAngle(axis, angle); turn.premultiply(q);
        for (let i = 0; i < n; i++) {
            p.set(points[i * 3], points[i * 3 + 1], points[i * 3 + 2]).sub(pivot).applyQuaternion(q).add(pivot);
            points[i * 3] = p.x; points[i * 3 + 1] = p.y; points[i * 3 + 2] = p.z;
        }
        com.sub(pivot).applyQuaternion(q).add(pivot);
    }
    return turn;
}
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
    // Smoked acrylic, grey and only half see-through: clear, the pods read as empty frames.
    const clear = new T.MeshPhysicalMaterial({color: 0x3c4249, roughness: .06, metalness: 0, clearcoat: 1, transparent: true, opacity: .62, depthWrite: false, envMap, side: T.DoubleSide, ...FLUSH});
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
// Acrylic laid flush on a part is drawn a hair toward the eye: at the same depth the two flickered as the view moved.
const FLUSH = {polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4};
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
    seatSteeringBearings(model, id, reflection);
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
        // (Not the Kiwi pod's 5000-0002-0001: as built it is a grey can, not goBILDA yellow; finish.js `kiwiPod`.)
        if (!node.isMesh || !named(node, /5203-|5103[ _-]/i)) return;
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
    // Smoked acrylic, grey and only half see-through: clear, the pods read as empty frames.
    const clear = new T.MeshPhysicalMaterial({color: 0x3c4249, roughness: .06, metalness: 0, clearcoat: 1, transparent: true, opacity: .62, depthWrite: false, envMap, side: T.DoubleSide, ...FLUSH});
    const tinted = new T.MeshPhysicalMaterial({color: 0x2c3137, roughness: .06, metalness: 0, clearcoat: 1, transparent: true, opacity: .7, depthWrite: false, envMap, side: T.DoubleSide, ...FLUSH});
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
export const DRIVERS = [[56, -1], [56, 1], [112, -1], [112, 1]]; // slot's low x, side (-1 the front wall at y -54.2, +1 the back at 46.3)
// Where each driver's motor lies on the desk, scattered on the mat: its middle's x and z and the
// way its shaft points (degrees round from +x toward the viewer), the full module's then the Mini's.
// Two to a driver, on its M1 and M2.
const MOTORS = {
    // World x, z and heading of each. The full module, at the back, keeps one motor on each of two
    // drivers, behind and beside it; the Mini's four lie fanned out round it at the desk's right end.
    // (Those that lay behind the goBILDA pod or across the other module were taken off.)
    'motion-module': [[], [], [], [[.47, .16, 5]]],
    'motion-module-mini': [[[.29, .53, 185]], [[.54, .36, 80], [.55, .52, 100]]]};
// The 5203's parts by name: yellow can (its jacket and the can under it, yellow all round), black
// encoder cap, aluminium gearbox, steel shafts.
const metal = (color, roughness, metalness = 1) => new T.MeshStandardMaterial({color, roughness, metalness});
const MOTOR_FINISH = [
    [/motor.shield|body/, metal(0xf2b316, .42, .15)], [/encoder.pins/, metal(0xd6aa4c, .3)], [/screw/i, metal(0x1d1d20, .38, .8)],
    [/encoder/, new T.MeshStandardMaterial({color: 0x151517, roughness: .55})], [/shaft|Snap.Ring/i, metal(0xb9bdc3, .22)],
    [/Gearbox.(Base|Face|Barrel)/, metal(0xc9ccd1, .3, .9)]];
// Each servo's file, the bottom of its case and the height of its lead's grommet in its own frame.
export const SERVOS = {'2004-0025-0001': [-20.2, -16], '2004-0025-0002': [-25.9, -21.5], '2000-0025-0003': [-27.2, -21.5]};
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
// Each motor driver's terminals' x along its slot (Vin, M2, M1 read from outside, so the front's run up x
// and the back's down it), and the case's floor, its servo header and its end, in the module's own mm
// (`shift` the Mini's header and end along x from the full one's).
export const terminalX = (driver, name) => { const [low, side] = DRIVERS[driver]; return low + 16 + (side < 0 ? 1 : -1) * {Vin: -11, M2: 0, M1: 11}[name]; };
export const HEADER = {floor: -8.3, pins: [156.8, 159.3, 161.9], top: 32.5, end: 196, row: ch => 5.6 - ch * 2.54};
export const MODULE_METALS = {black: new T.MeshStandardMaterial({color: 0x161618, roughness: .4, metalness: .5}), silver: new T.MeshStandardMaterial({color: 0xc4c8ce, roughness: .3, metalness: .85})};
const shade = (node, colour) => { node.castShadow = node.receiveShadow = true; node.material = colour; };
// A 5203 in goBILDA's own parts, each in what it is made of (the bearings inside left out), centred on a pivot:
// its file runs along its own y from the end cap (-14.8) to the shaft (116.4), the axis at x -37.2, z -11.1,
// so on the pivot the axis runs along y from the end cap at -65.6 mm to the shaft's end at 65.6.
export function deskMotor(loader = propLoader()) {
    return vendorPart(loader, '5203-2402-0003').then(motor => {
        motor.traverse(node => {
            if (!node.isMesh) return;
            let named = node;
            while (named && !MOTOR_FINISH.some(([pattern]) => pattern.test(named.name)) && !/Bearing/.test(named.name)) named = named.parent;
            const finish = named && MOTOR_FINISH.find(([pattern]) => pattern.test(named.name));
            if (finish) shade(node, finish[1]); else node.visible = false;
            if (/screw/i.test(named?.name)) headOnly(node.geometry);
        });
        const pivot = new T.Group();
        motor.position.set(.0372, -.0508, .0111);
        pivot.add(motor);
        return pivot;
    });
}
// A servo from its vendor's CAD, black with its metal parts silver.
export function deskServo(loader = propLoader(), file) {
    return vendorPart(loader, file).then(servo => {
        servo.traverse(node => { if (node.isMesh) shade(node, /f7fbff|d9d9d9|f6f6f3/.test(node.material.color.getHexString()) ? MODULE_METALS.silver : MODULE_METALS.black); });
        return servo;
    });
}
let partLoader = null;
const propLoader = () => partLoader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const vendor = {};
function vendorPart(loader, file) {
    vendor[file] ??= loader.loadAsync(`models/desk-props/${file}.glb`).then(({scene}) => scene);
    return vendor[file].then(scene => scene.clone());
}
// What each MotionModule has plugged in, on the desk and on its bench alike (`model.userData.wired`): its motors by
// driver output (the driver times 2, plus 1 for M2) and its servos by channel, each with where it lies on the mat
// (world x, z and the way it points, as `MOTORS`). Its bench (module-sandbox.js) changes it, and as the module is
// set back down the desk is wired again from it (`rewire`), the drivers' boards left as they are.
export function rewire(model) {
    const loose = [];
    model.traverse(node => { if (node.userData.loose) loose.push(node); });
    for (const node of loose) node.removeFromParent();
    unplugCopies(model);
    const {id, motors, servos} = model.userData.wired, per = MOTORS[id].map(() => []);
    for (const m of motors) if (m.spot) per[m.out >> 1][m.out & 1] = m.spot;
    wireModule(model, propLoader(), per, servos.filter(s => s.spot).map(s => [s.file, s.spot, s.channel]), id === 'motion-module' ? 0 : -53.3, false);
}
// What is put with a model but is not the CAD's own (the bench's parts and leads, copies of its servo plug) is kept
// out of it, its hierarchy never changed (its bounds, picking and walks as they were), in a group beside it
// (`model.userData.beside`) that takes the model's place in the world whenever matrices are worked out: in it, a
// thing's position is in the model's own frame.
export function besideOf(model) {
    let beside = model.userData.beside;
    if (beside) return beside;
    beside = model.userData.beside = new T.Group(); beside.matrixAutoUpdate = false;
    const follow = () => { model.updateWorldMatrix(true, false); beside.matrixWorld.copy(model.matrixWorld); };
    beside.updateMatrixWorld = () => { follow(); for (const child of beside.children) child.updateMatrixWorld(true); };
    beside.updateWorldMatrix = (parents, children) => { follow(); if (children) for (const child of beside.children) child.updateWorldMatrix(false, true); };
    model.parent.add(beside);
    return beside;
}
// The case's own servo plug sits on channel 0; one on another channel is a copy of it, 2.54 mm on per channel.
export function plugCopy(model, plug, channel) {
    const beside = besideOf(model);
    model.updateWorldMatrix(true, false); plug.updateWorldMatrix(true, false);
    const copy = plug.clone();
    copy.matrixAutoUpdate = false;
    copy.matrix.copy(model.matrixWorld).invert().multiply(plug.matrixWorld).premultiply(new T.Matrix4().makeTranslation(0, -.00254 * channel, 0));
    copy.userData.plugCopy = true; beside.add(copy); beside.updateMatrixWorld();
    return copy;
}
export const unplugCopies = model => { for (const copy of [...model.userData.beside?.children || []]) if (copy.userData.plugCopy) copy.removeFromParent(); };
// (`boards` false, the drivers' boards and terminals are there already.)
function wireModule(model, loader, motors, servos, shift, boards = true) {
    const u = v => v / 1000;
    const wire = (points, colour, radius = .55) => {
        const curve = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p.map(u))), false, 'centripetal');
        const mesh = new T.Mesh(new T.TubeGeometry(curve, 64, u(radius), 8, false), new T.MeshStandardMaterial({color: colour, roughness: .5}));
        mesh.castShadow = true; mesh.userData.extra = mesh.userData.loose = true; model.add(mesh);
    };
    const box = (w, d, h, x, y, z, material) => {
        const mesh = new T.Mesh(new T.BoxGeometry(u(w), u(d), u(h)), material);
        mesh.position.set(u(x), u(y), u(z)); mesh.castShadow = mesh.receiveShadow = true; mesh.userData.extra = true; model.add(mesh); return mesh;
    };
    // A point of something lying at (x, y) turned by `turn`, from its own (a, b, h).
    const on = (x, y, turn, a, b, h) => [x + a * Math.cos(turn) - b * Math.sin(turn), y + a * Math.sin(turn) + b * Math.cos(turn), h];
    const FLOOR = -8.3, {black, silver} = MODULE_METALS;
    const board = new T.MeshStandardMaterial({color: 0x121214, roughness: .5}), blue = new T.MeshStandardMaterial({color: 0x1f5fd0, roughness: .45}), dark = new T.MeshStandardMaterial({color: 0x050506});
    const terminal = new T.MeshStandardMaterial({color: 0x1b1b1d, roughness: .45});
    motors.forEach((pair, driver) => {
        const [low, side] = DRIVERS[driver], wall = side < 0 ? -54.2 : 46.3, inner = wall - side * 2.2, middle = low + 16;
        // The board behind the slot, its three terminals in a row along the wall: Vin, M2, M1 read
        // from outside, so the front's run up x and the back's down it.
        const at = name => terminalX(driver, name);
        if (boards) box(34, 30, 1.6, middle, inner - side * 15, 3.2, board).userData.driverSide = side;
        if (boards) for (const name of ['Vin', 'M2', 'M1']) {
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
        deskMotor(loader).then(pivot => {
            pivot.position.set(u(mx), u(my), u(axis)); pivot.rotation.z = spin; pivot.userData.extra = pivot.userData.loose = true; pivot.userData.out = driver * 2 + channel; model.add(pivot);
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
    servos.forEach(([file, [wx, wz, degrees], channel]) => {
        const spot = model.worldToLocal(new T.Vector3(wx, DESK_TOP, wz)).multiplyScalar(1000), a = T.MathUtils.degToRad(degrees);
        const way = new T.Vector3(Math.cos(a), 0, Math.sin(a)).transformDirection(model.matrixWorld.clone().invert());
        const y = 5.6 - channel * 2.54, [sx, sy, turn] = [spot.x, spot.y, Math.atan2(way.y, way.x)], [bottom, grommet] = SERVOS[file];
        if (channel && plugged[0]) plugCopy(model, plugged[0], channel);
        deskServo(loader, file).then(servo => {
            servo.position.set(u(sx), u(sy), u(FLOOR - bottom)); servo.rotation.z = turn; servo.userData.extra = servo.userData.loose = true; model.add(servo);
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
// The camera's screen as its firmware draws it (assets/digital-camera-viewfinder.webp): the card's use and
// the battery across the top, the live picture under corner marks and a cross, the buttons' uses along the
// bottom. The picture is a dim stand-in for the desk in front of it, its sensor noise moving.
function cameraScreen(canvas) {
    const g = canvas.getContext('2d'), W = 320, H = 240;
    g.scale(canvas.width/W,canvas.height/H);
    let percent = 96, drawn = -1e9, changed = true;
    const draw = () => {
        const sky = g.createLinearGradient(0, 0, 0, H);
        sky.addColorStop(0, '#3a3833'); sky.addColorStop(.55, '#55493a'); sky.addColorStop(.56, '#6b5440'); sky.addColorStop(1, '#3d2e22');
        g.fillStyle = sky; g.fillRect(0, 0, W, H);
        for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * .06})`; g.fillRect(Math.random() * W, Math.random() * H, 2, 2); }
        g.fillStyle = '#000'; g.fillRect(0, 0, W, 24); g.fillRect(0, H - 24, W, 24);
        g.font = '15px monospace'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineWidth = 2;
        // The card, then what is on it; the battery and its estimate at the right.
        g.beginPath(); g.moveTo(8, 6); g.lineTo(17, 6); g.lineTo(21, 10); g.lineTo(21, 19); g.lineTo(8, 19); g.closePath(); g.stroke();
        g.fillText('1.7M/31.3G', 28, 13);
        const text = percent === null ? '--%' : `~${percent}%`, tw = g.measureText(text).width, bx = W - tw - 40;
        g.strokeRect(bx, 6, 24, 13); g.fillRect(bx + 24, 10, 3, 5);
        if (percent !== null) g.fillRect(bx + 2, 8, 20 * percent / 100, 9);
        g.fillText(text, W - tw - 8, 13);
        // The frame's corners and its middle.
        const m = 30, l = 22, top = 24 + 14, bottom = H - 24 - 14;
        g.strokeStyle = 'rgba(255,255,255,.85)';
        for (const [x, y, dx, dy] of [[m, top, 1, 1], [W - m, top, -1, 1], [m, bottom, 1, -1], [W - m, bottom, -1, -1]]) { g.beginPath(); g.moveTo(x + dx * l, y); g.lineTo(x, y); g.lineTo(x, y + dy * l); g.stroke(); }
        g.beginPath(); g.moveTo(W / 2 - 9, H / 2); g.lineTo(W / 2 + 9, H / 2); g.moveTo(W / 2, H / 2 - 9); g.lineTo(W / 2, H / 2 + 9); g.stroke();
        g.fillStyle = '#fff'; g.fillText('OK Shutter', 8, H - 12);
        const home = '^ Home'; g.fillText(home, W - g.measureText(home).width - 8, H - 12);
    };
    return {
        update(time) { if (!changed && time - drawn < 400) return false; drawn = time; changed = false; draw(); return true; },
        settle() { percent = null; changed = true; },
        battery(value) { percent = value; changed = true; },
    };
}
// On the desk in the other viewers: the camera's lead plugged into its socket, its cable to the strip.
export function cameraLead(scene, camera) {
    const lead = usbLead([0, 0, 0], 0x1b1b1f);
    poseLead(lead, 0); lead.userData.cable.visible = false;
    seatCameraLead(lead, camera); scene.attach(lead); lead.updateMatrixWorld(true);
    const cable = () => tube(cameraCable(lead.localToWorld(lead.userData.plug.position.clone().add(new T.Vector3(0, mm(-24), 0))), lead.userData), mm(1.75), 0x1b1b1f);
    const made = cable(); scene.add(made);
    return {lead, cable, made};
}

// Where a click lands among the desk's projects: the nearest box the ray goes through.
// A project under the pointer is outlined round its outside only. Each separate piece of each of its
// meshes is wrapped in its convex hull, so a plate's pockets and holes are filled; the hulls mark the
// stencil wherever they cover the screen, and a back-faced copy of them pushed out along its normals a
// fixed few pixels on the screen is drawn only off that mark: a line round the whole, none inside it.
// Built the first time and kept.
const hulls = new WeakMap();
function hullOf(geometry) {
    if (hulls.has(geometry)) return hulls.get(geometry);
    const pos = geometry.attributes.position, n = pos.count, index = geometry.index;
    geometry.computeBoundingBox();
    const size = geometry.boundingBox.getSize(new T.Vector3()).length() || 1, q = size * 1e-5;
    // Corners at the same place welded, then each triangle's corners joined: the pieces.
    const key = new Map(), weld = new Int32Array(n), first = [];
    for (let i = 0; i < n; i++) {
        const k = `${Math.round(pos.getX(i) / q)},${Math.round(pos.getY(i) / q)},${Math.round(pos.getZ(i) / q)}`;
        let w = key.get(k);
        if (w === undefined) { key.set(k, w = first.length); first.push(i); }
        weld[i] = w;
    }
    const parent = Int32Array.from(first, (_, i) => i);
    const find = a => { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a; };
    const corner = index ? i => weld[index.getX(i)] : i => weld[i], count = index ? index.count : n;
    for (let t = 0; t + 2 < count; t += 3) { const a = find(corner(t)); parent[find(corner(t + 1))] = a; parent[find(corner(t + 2))] = a; }
    const pieces = new Map();
    first.forEach((i, w) => { const r = find(w); if (!pieces.has(r)) pieces.set(r, []); pieces.get(r).push(new T.Vector3().fromBufferAttribute(pos, i)); });
    const positions = [], normals = [], indices = [];
    for (const points of pieces.values()) {
        if (points.length < 4) continue;
        // (A piece of tens of thousands of corners is wrapped round a sample of them.)
        const step = Math.ceil(points.length / 20000), use = step > 1 ? points.filter((_, i) => i % step === 0) : points;
        let hull;
        try { hull = new ConvexHull().setFromPoints(use); } catch { continue; }
        const at = new Map(), base = positions.length / 3;
        const vertex = point => {
            let i = at.get(point);
            if (i === undefined) { at.set(point, i = base + at.size); positions.push(point.x, point.y, point.z); normals.push(0, 0, 0); }
            return i;
        };
        for (const face of hull.faces) {
            const ring = []; let edge = face.edge;
            do { ring.push(vertex(edge.head().point)); edge = edge.next; } while (edge !== face.edge);
            for (const i of ring) { normals[i * 3] += face.normal.x * face.area; normals[i * 3 + 1] += face.normal.y * face.area; normals[i * 3 + 2] += face.normal.z * face.area; }
            for (let k = 1; k + 1 < ring.length; k++) indices.push(ring[0], ring[k], ring[k + 1]);
        }
    }
    let made = null;
    if (indices.length) {
        made = new T.BufferGeometry();
        made.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
        made.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
        const normal = made.attributes.normal, v = new T.Vector3();
        for (let i = 0; i < normal.count; i++) { v.fromBufferAttribute(normal, i).normalize(); normal.setXYZ(i, v.x, v.y, v.z); }
        made.setIndex(indices);
    }
    hulls.set(geometry, made);
    return made;
}
const shells = new Map(), shellMaterial = new T.MeshBasicMaterial({color: 0xc9b8ff, side: T.BackSide, toneMapped: false,
    stencilWrite: true, stencilRef: 1, stencilFunc: T.NotEqualStencilFunc, stencilFail: T.KeepStencilOp, stencilZFail: T.KeepStencilOp, stencilZPass: T.KeepStencilOp});
const maskMaterial = new T.MeshBasicMaterial({colorWrite: false, depthWrite: false, depthTest: false, side: T.DoubleSide,
    stencilWrite: true, stencilRef: 1, stencilFunc: T.AlwaysStencilFunc, stencilFail: T.ReplaceStencilOp, stencilZFail: T.ReplaceStencilOp, stencilZPass: T.ReplaceStencilOp});
shellMaterial.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
        vec4 mvPosition = vec4(transformed, 1.0);
        vec3 outward = normal;
        #ifdef USE_INSTANCING
            mvPosition = instanceMatrix * mvPosition;
            outward = mat3(instanceMatrix) * outward;
        #endif
        mvPosition = modelViewMatrix * mvPosition;
        mvPosition.xyz += normalize(normalMatrix * outward) * -mvPosition.z * .0035;
        gl_Position = projectionMatrix * mvPosition;`);
};
let outlined = null;
export function outline(object) {
    object ??= null;
    if (object === outlined) return;
    for (const shell of shells.get(outlined) || []) shell.visible = false;
    outlined = object;
    if (!object) return;
    // (A robot on the floor trades the meshes it loaded with for its working ones: shells on the old are dropped.)
    const inside = shell => { for (let n = shell; n; n = n.parent) if (n === object) return true; return false; };
    if (!shells.has(object) || !Array.isArray(object) && !shells.get(object).every(inside)) {
        const meshes = [];
        // Only the project itself: not what is plugged into it (userData.extra), nor its shells.
        const walk = node => {
            if (node.userData.extra || node.userData.shell) return;
            if (node.isMesh && node.geometry.attributes.normal) meshes.push(node);
            node.children.forEach(walk);
        };
        [object].flat().forEach(walk);
        const made = meshes.flatMap(node => {
            const hull = hullOf(node.geometry);
            // A flat piece (a screen) has no hull: it marks the stencil with itself, so no line crosses it.
            const layers = hull ? [[maskMaterial, 1, hull], [shellMaterial, 2, hull]] : [[maskMaterial, 1, node.geometry]];
            return layers.map(([material, order, hull]) => {
                let shell;
                if (node.isInstancedMesh) {
                    // On the instances' own matrices, as many as are drawn.
                    shell = new T.InstancedMesh(hull, material, node.instanceMatrix.count);
                    shell.instanceMatrix = node.instanceMatrix; shell.frustumCulled = false;
                    shell.onBeforeRender = () => { shell.count = node.count; };
                } else shell = new T.Mesh(hull, material);
                shell.renderOrder = order; shell.userData.shell = true; shell.raycast = () => {}; node.add(shell); return shell;
            });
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
// How far along the ray an item is met, or Infinity: on its own meshes as drawn (`hit`, else its object's), never
// the air in its box; the box only a cheap first test, and alone only for what has no model (the garage's doorway).
// The walk skips what is hidden (a robot's merged copy once its parts are in), plugged in (`extra`) or a shell, as
// its box and outline do: the raycaster alone would test every triangle of those too. Only hits inside the item's box
// count: the TrainUI XL and the Mini are picked apart by their boxes on the one model holding both.
const meshHits = [];
function meshReach(ray, node, box) {
    if (!node.visible || node.userData.extra || node.userData.shell) return Infinity;
    let d = Infinity;
    if (node.layers.test(ray.layers)) { meshHits.length = 0; node.raycast(ray, meshHits); for (const h of meshHits) if (box.containsPoint(h.point)) d = Math.min(d, h.distance); }
    for (const child of node.children) d = Math.min(d, meshReach(ray, child, box));
    return d;
}
const reachOf = (ray, item, at = new T.Vector3()) => item.hit ? ray.intersectObjects(item.hit, true)[0]?.distance ?? Infinity
    : !ray.ray.intersectBox(item.box, at) ? Infinity
    : item.object ? (quick(item.object), meshReach(ray, item.object, item.box)) : at.distanceTo(ray.ray.origin);
export function picked(ray, pick) {
    let best = null, nearest = Infinity;
    for (const item of pick) { const d = reachOf(ray, item); if (d < nearest) { nearest = d; best = item; } }
    if (best) picked.distance = nearest;
    return best;
}
// What the first frames would do all at once, done before the view starts to move, while the
// last viewer's still is up: the shaders compiled (in parallel where the browser can), every texture
// uploaded and the shadows drawn, in one frame no one sees. Otherwise the glide in stuttered.
export async function warm(gl, scene, camera) {
    // The pictures and props still loading come in first: every project is drawn in the first frame,
    // none popping in later (no more than 20 s is waited, for a file that never comes).
    const cap = new Promise(done => setTimeout(done, 20000));
    while (settling.length) await Promise.race([Promise.all(settling.splice(0)), cap]);
    await compiled(gl, scene, camera);
    const textures = new Set();
    scene.traverse(node => {
        for (const material of [node.material ?? []].flat()) for (const key in material) if (material[key]?.isTexture) textures.add(material[key]);
    });
    // A few at a time, letting frames through: all at once they held the page up for a third of a second.
    let since = performance.now();
    for (const texture of textures) {
        gl.initTexture(texture);
        if (performance.now() - since > 25) { await pause(); since = performance.now(); }
    }
    gl.shadowMap.needsUpdate = true;
    gl.render(scene, camera);
}
// Loading goes on in a background tab, where a timer waits a second or more (a minute, after five) and no frame
// is drawn: there it neither pauses to let frames through nor polls on a timer for its shaders to be ready.
const pause = () => document.hidden ? Promise.resolve() : new Promise(done => setTimeout(done));
const compiled = (gl, ...args) => document.hidden ? Promise.resolve(gl.compile(...args)) : gl.compileAsync(...args);
// The desk's view fades in from the stage as it first draws, rather than cutting in.
export function fadeIn(canvas) {
    canvas.style.opacity = '0';
    canvas.style.transition = 'opacity .45s ease';
    return () => { if (canvas.style.opacity === '0') requestAnimationFrame(() => { canvas.style.opacity = '1'; }); };
}
// Leaving for another project on the desk: the view flies in toward it first...
// A swerve pod looked at already is lifted off the desk toward the view (`carry`) and held there,
// the view standing back far enough to take it whole.
const NEIGHBOURS = .6; // m of desk a first look takes in across
export function flight(item, camera, lift = false) {
    const target = item.box.getCenter(new T.Vector3()), size = item.box.getSize(new T.Vector3()).length();
    // A first look takes in a stretch of the desk, a part of the projects either side showing, to step on to.
    const across = !lift && camera.fov ? NEIGHBOURS / 2 / (Math.tan(T.MathUtils.degToRad(camera.fov / 2)) * camera.aspect) : 0;
    const eye = camera.position.clone().sub(target).setLength(Math.max(.2, size * 1.8, across)).add(target);
    const trip = {id: item.id, about: item.about || item.id, target, eye, start: performance.now()};
    // Off to its own viewer from looking at it already: that look stood where this one would, so
    // the view held still the whole flight and then the page changed. It pushes in instead.
    const held = isPod(item.id) || HELD.includes(item.id) || SANDBOX.includes(item.id);
    if (lift && !held) eye.sub(target).multiplyScalar(.6).add(target);
    if (lift && held && item.object?.isObject3D) {
        const holder = item.object, from = holder.position.clone();
        // (The camera and Star, small and looked at close already, come most of the way to the view.)
        const rise = camera.position.clone().sub(target).multiplyScalar(isPod(item.id) ? .35 : .6).add(new T.Vector3(0, size * .5, 0));
        // (A MotionModule stands back further: the motors and servos plugged into it on the bench spread round it.)
        eye.sub(target).setLength(Math.max(.25, size * (SANDBOX.includes(item.id) ? 2.3 : 2))).add(target).add(rise); target.add(rise);
        trip.holder = holder; trip.rise = rise;
        // Steered or its wheel turned by hand, it comes back straight as it rises (`unwind`), not at once.
        const rig = holder.userData.rig;
        trip.turned = [rig?.steer, rig?.wheel].filter(Boolean).map(part => [part.pivot, part.pivot.quaternion.clone()]);
        trip.carry = t => { holder.position.copy(from).addScaledVector(rise, t * t * (3 - 2 * t)); holder.updateMatrixWorld(true); };
        trip.home = {p: from, q: holder.quaternion.clone()};
        // The modules run their viewer's simulation (`simulate`): the view holds still
        // while the module flies up into the simulation's opening pose in front of it.
        if (SIMULATED.includes(item.id)) {
            trip.sim = true; trip.rest = {p: from, q: holder.quaternion.clone()};
            trip.eye = camera.position.clone(); trip.target = new T.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).add(camera.position);
        }
    }
    return trip;
}
const SIMULATED = ['swerve', 'kiwi-pod', 'gobilda-swerve'];
// The camera's joystick pivot in its model's frame, in mm.
const JOYSTICK = [18.8, 33.2, 21.9];
// A click brings these to the viewer and holds them there, as a pod is held, their card beside them.
const HELD = ['glowlings', 'digital-camera'];
// A second click lifts a MotionModule on to a bench of its own (module-sandbox.js): held up as these are, to have
// motors and servos plugged in and driven. (Both modules are picked as 'motion-module': `about` tells them apart.)
const SANDBOX = ['motion-module'];
// The layer a MotionModule lifted on its bench is drawn again on, over the room darkened behind it (`veil`).
const LIFTED = 5;
// On the MotionModules' card, the key iterations (by their `version` in portfolio-data.json) about only one of
// them, and which (`desk.props`): the view goes to that one while it is read. (Renamed there, it stays on both.)
const ABOUT_ONE = {'MotionModule': 'motion-module', 'MotionModule Mini': 'motion-module-mini'};
const MODULE_PARTS = {motionmodule: ABOUT_ONE, 'motion-module-mini': ABOUT_ONE};
// How long the view takes toward one of these from further off before it starts to rise.
const LOOK_MS = 500;
// How long a plug takes to slide out of its socket or in: one picked up waits that long before it rises.
const PLUG_MS = 400;
// The viewers that are this room (viewer.js opens them with room3d).
export const ROOMS = ['trainui-xl', 'motion-module'];
const STRAIGHT = new T.Quaternion();
function unwind(trip, k) {
    if (trip.unwound) return;
    for (const [pivot, from] of trip.turned || []) pivot.quaternion.slerpQuaternions(from, STRAIGHT, k * k * (3 - 2 * k));
    trip.unwound = k >= 1;
}
// Each frame of a trip: a pod being lifted rises, and once up its own viewer opens over the room
// (`openHere`) rather than the page leaving for it; closed, it is set back down. Says 'land' when
// a trip into the other room (`ROOMS`) has arrived, 'end' when the trip is over, and null otherwise,
// with the background held still while the pod viewer is active.
export function carryOn(trip, canvas, camera, still = false) {
    const now = performance.now(), t = still ? 1 : Math.min(1, Math.max(0, (now - trip.start) / FLIGHT_MS));
    trip.camera = camera;
    if (!trip.carry) return t >= 1 ? 'land' : null;
    if (trip.sim) return simulate(trip, canvas, camera, still);
    if (trip.back) {
        const left = Math.max(0, still ? 0 : 1 - (now - trip.back) / FLIGHT_MS);
        if (trip.show) {
            const e = 1 - left * left * (3 - 2 * left), dt = Math.min(.05, Math.max(0, (now - (trip.ran || now)) / 1000));
            trip.ran = now;
            for (const {holder, putPose, home, bench} of trip.mods || [trip]) {
                holder.position.lerpVectors(putPose.p, home.p, e); holder.quaternion.slerpQuaternions(putPose.q, home.q, e); holder.updateMatrixWorld(true);
                // A MotionModule's bench parts go down to where they will lie on the mat as it is set down (module-sandbox.js `stop`).
                bench?.tick(now, dt);
            }
            const c = trip.carabiner;
            if (c?.from) { c.swing.quaternion.slerpQuaternions(c.from, c.hung, e); c.swing.updateMatrixWorld(true); }
            return left <= 0 ? 'end' : null;
        }
        trip.carry(left);
        turnHeld(trip, trip.turn * left * left * (3 - 2 * left));
        if (trip.rig?.steer) trip.rig.steer.pivot.quaternion.setFromAxisAngle(trip.rig.steer.axis, trip.steer * left);
        return left <= 0 ? 'end' : null;
    }
    if (trip.show) return showHeld(trip, now, still);
    trip.carry(t); unwind(trip, t);
    if (t >= 1) openHere(trip, canvas, camera);
    if (trip.show) return null;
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
    const [{readDetailedAssembly}, {createSimulation}, {createImportedSimulation}, joints] = await Promise.all([
        import('./inspection.js'), import('./drivetrain.js'), import('./holonomic.js'),
        id === 'kiwi-pod' ? fetch(`models/${revision}/kiwi-v2/joints.json`).then(r => r.json()) : null]);
    const own = new Set();
    model.traverse(node => own.add(node));
    const {root, parts, batches} = await readDetailedAssembly({scene: model, parser}, {id, imported: id !== 'swerve'});
    // The model's frame as it was read (turned upright about x), which the parts are placed in.
    const read = model.matrix.clone();
    const added = [];
    model.traverse(node => { if (!own.has(node)) added.push(node); });
    added.forEach(node => node.removeFromParent());
    // (As the viewer: the coax pod's simulation takes the Kiwi V2's first pod; the differential's has none.)
    const sim = id !== 'swerve' ? createImportedSimulation(id, joints?.slice(0, 1) || [], batches, root.box, new T.Scene(), parts) : createSimulation(id, batches, root.box, new T.Scene());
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
// How a drag of `piece`, grabbed at `point`, turns it: the viewer's gain (inspection.js), an
// angle per pixel along the way the grabbed point moves on the screen as the part turns. `sim` is
// a module's or a floor robot's hand: {sim, rig, pose, module?}.
export function grabber(canvas, camera, sim, piece, point) {
    const m = piece.spinModule || piece.steerModule || piece.pivotModule || sim.module, spin = !!piece.spinModule;
    const joint = piece.dragJoint || (spin ? (m.axle || m.wheel) : (m.hinge || m.steer));
    const parent = joint.parent?.matrix || sim.sim.body, world = sim.rig.matrixWorld;
    const origin = joint.origin.clone().applyMatrix4(parent).applyMatrix4(world);
    const axis = joint.axis.clone().transformDirection(parent).transformDirection(world);
    const tangent = axis.cross(point.clone().sub(origin));
    const a = point.clone().project(camera), b = point.clone().add(tangent).project(camera);
    const gain = new T.Vector2((b.x - a.x) * canvas.clientWidth / 2, (a.y - b.y) * canvas.clientHeight / 2);
    if (gain.length() < 16) gain.set(60, 0);
    gain.multiplyScalar((spin ? piece.driveRatio ?? 1 : piece.pivotModule ? m.outward : 1) / gain.lengthSq());
    const from = spin ? m.spin : m.angle;
    // A mecanum channel swings out on its hinge no further than the viewer lets it: 65°.
    return (dx, dy) => {
        const to = from + dx * gain.x + dy * gain.y;
        if (spin) m.spin = to; else m.angle = m.hinge ? T.MathUtils.clamp(to, 0, T.MathUtils.degToRad(65)) : to;
        sim.pose();
    };
}
export function handleModule(canvas, camera, pick, peekId, open) {
    const ray = new T.Raycaster(), at = new T.Vector2();
    let press = null;
    const peeked = event => {
        const id = peekId(), item = isPod(id) && pick()?.find(p => p.id === id && p.object?.isObject3D);
        if (!item) return null;
        const r = canvas.getBoundingClientRect();
        ray.setFromCamera(at.set((event.clientX - r.left) / r.width * 2 - 1, -((event.clientY - r.top) / r.height * 2 - 1)), camera);
        return reachOf(ray, item) < Infinity ? item : null;
    };
    const grab = (sim, piece, point) => grabber(canvas, camera, sim, piece, point);
    // A module whose simulation failed to load turns its wheel or its steering.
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
            const sim = simOf(press.item.object), hit = sim ? press.hits.find(h => h.object.userData.piece?.spinModule) || press.hits.find(h => h.object.userData.piece) : press.hits[0];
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
        holder.updateMatrixWorld(true); keepAbove(trip);
        return k >= 1 ? 'end' : null;
    }
    if (!trip.pose) return null;
    if (!trip.goal) {
        trip.goal = poseBefore(holder, camera, trip.pose); trip.from = {p: holder.position.clone(), q: holder.quaternion.clone()}; trip.goalAt = now;
        // As low as it may go on the way: where it lies on the mat.
        trip.floor = lowest(holder);
    }
    const k = still ? 1 : Math.min(1, (now - trip.goalAt) / HANDOFF_MS);
    holder.position.lerpVectors(trip.from.p, trip.goal.p, ease(k)); holder.quaternion.slerpQuaternions(trip.from.q, trip.goal.q, ease(k));
    unwind(trip, k);
    holder.updateMatrixWorld(true); keepAbove(trip);
    if (k >= 1 && !trip.shownAt) {
        trip.shownAt = now;
        trip.frame.style.opacity = '1'; trip.frame.style.pointerEvents = 'auto'; canvas.style.filter = 'brightness(.42) blur(3px)'; holder.visible = false;
        // (Its own card names it: the room's name over the view stands aside meanwhile, `.stage[data-lifted]`.)
        canvas.closest('.stage')?.toggleAttribute('data-lifted', true);
        trip.frame.contentWindow.postMessage({cad: 'start', progress: trip.resume}, location.origin); trip.frame.focus();
    }
    // Keep the dimmed frame until the viewer closes or the room is resized.
    return null;
}
// Turning as it flies, a module would dig its corners into the mat, and its viewer's first pose can
// stand it lower than the mat: it is lifted as much as keeps its lowest point at the mat's (`floor`).
// Its box is the loose one, never higher than the parts, so it is never lifted too little.
const lowest = object => new T.Box3().setFromObject(object).min.y;
function keepAbove(trip) {
    const lift = trip.floor - lowest(trip.holder);
    if (lift > 0) { trip.holder.position.y += lift; trip.holder.updateMatrixWorld(true); }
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
    url.searchParams.delete('project'); if (trip.project) url.searchParams.set('project', trip.project);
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
            if (said === 'close') trip.saved = frame.contentWindow.cadProgress?.();
            removeEventListener('message', heard); removeEventListener('resize', place);
            frame.style.opacity = '0'; frame.style.pointerEvents = 'none'; canvas.style.filter = ''; trip.holder.visible = true; canvas.closest('.stage')?.removeAttribute('data-lifted');
            setTimeout(() => frame.remove(), 450);
            if (said === 'failed' || !trip.goal) trip.failed = true; else trip.back = performance.now();
            canvas.focus();
        }
    };
    addEventListener('message', heard);
    // The page's own X shuts it as the viewer's would (it has none of its own over the room).
    trip.close = () => trip.shownAt && !trip.back && heard({source: frame.contentWindow, data: {cad: 'close'}});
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
    'gobilda-swerve': {steer: /^stupid[ _]2\.?5[ _]module|colson[ _]wheel|^shaft[ _]\(3\)|^involute[ _]bevel[ _]1|^hex[ _]collar|^wheel[ _]spacer/i, axis: /^involute[ _]bevel[ _]2[ _]v18/i, axle: /^shaft[ _]\(3\)/i}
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
    // The way parts are longest, whatever their slant: the main axis of their points' spread (power iteration).
    const longWay = parts => {
        const points = [], v = new T.Vector3(), mean = new T.Vector3(), c = [0, 0, 0, 0, 0, 0, 0, 0, 0];
        for (const mesh of parts) {
            local.multiplyMatrices(inverse, mesh.matrixWorld);
            const pos = mesh.geometry.attributes.position;
            for (let i = 0; i < pos.count; i++) points.push(v.fromBufferAttribute(pos, i).applyMatrix4(local).toArray());
        }
        for (const p of points) mean.add(v.fromArray(p)); mean.divideScalar(points.length);
        for (const p of points) { const d = v.fromArray(p).sub(mean).toArray(); for (let i = 0; i < 9; i++) c[i] += d[i / 3 | 0] * d[i % 3]; }
        const way = new T.Vector3(1, .7, .4);
        for (let k = 0; k < 40; k++) way.set(c[0] * way.x + c[1] * way.y + c[2] * way.z, c[3] * way.x + c[4] * way.y + c[5] * way.z, c[6] * way.x + c[7] * way.y + c[8] * way.z).normalize();
        return way;
    };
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
    // A wheel standing square in the CAD turns about its box's thinnest way; one set at a slant (the
    // differential's, at 45 degrees) about the long way of its axle shaft (`axle`).
    const shaft = want?.axle ? under(want.axle) : [];
    if (wheels.length) rig.wheel = {pivot: pivotAt(wheelBox.getCenter(new T.Vector3()), wheels, rig.steer?.pivot || holder), axle: shaft.length ? longWay(shaft) : thinWay(wheelBox)};
    return holder.userData.rig = rig;
}
// Lifted, a pod is held there in the desk's own view: a drag turns it, it steers and its wheel runs.
// The camera and Star are shown off instead (`showHeld`). Only the X or Escape set either down, out to
// the first view. While it is held the viewer under it hears none of the presses.
function openHere(trip, canvas, camera) {
    if (trip.held) return;
    const holder = trip.holder, ray = new T.Raycaster(), at = new T.Vector2();
    const bench = SANDBOX.includes(trip.id);
    trip.held = true; trip.turn0 = holder.rotation.y; trip.turn = 0; trip.steer = 0; trip.heldAt = performance.now(); trip.rig = simOf(holder) || HELD.includes(trip.id) || bench ? {} : rigPod(holder, trip.id);
    trip.offset = new T.Box3().setFromObject(holder).getCenter(new T.Vector3()).sub(holder.position);
    if (HELD.includes(trip.id) || bench) showStart(trip, camera);
    if (trip.id==='digital-camera') trip.pad=joystickPad(trip,canvas);
    if (bench) startPair(trip);
    // Each MotionModule on a bench of its own; the controls on the card are the one in front's (`trip.bench`).
    if (bench) import('./module-sandbox.js').then(m => {
        if (trip.back) return;
        // (Each bench has a button to bring the other in front, as a click on it does.)
        for (const mod of trip.mods) {
            const other = trip.mods.find(o => o !== mod);
            // (On the bench each build goes by its own name, so the controls say which one they drive.)
            const own = x => x.holder.userData.wired.id === 'motion-module-mini' ? 'motion-module-mini' : 'motionmodule';
            mod.bench = m.bench({...trip, ...mod, about: own(mod), other: other && {label: window.cadName?.(own(other)) || '', go: () => trip.swap()}});
        }
        trip.bench = trip.mods[trip.front].bench;
    }).catch(error => console.warn('No bench for the MotionModule', error));
    outline(null);
    const aim = event => {
        const r = canvas.getBoundingClientRect();
        ray.setFromCamera(at.set((event.clientX - r.left) / r.width * 2 - 1, -((event.clientY - r.top) / r.height * 2 - 1)), camera);
    };
    // (The one held is `trip.holder`: the MotionModules swap which is in front.)
    const over = event => { aim(event); return ray.intersectObject(trip.holder, true).length > 0; };
    const partAt = event => { aim(event); return ray.intersectObject(trip.holder, true)[0]?.object.name || ''; };
    // Which of the two MotionModules (`trip.mods`) is under the pointer, by its case or what is plugged into it, or -1.
    const modAt = event => {
        if (!trip.mods) return -1;
        aim(event);
        return trip.mods.findIndex(m => ray.intersectObjects([m.holder, m.holder.userData.beside].filter(Boolean), true).length > 0);
    };
    // Where on Star's round screen the pointer is, in the firmware's own pixels (0 to 240), or null.
    const onScreen = event => {
        if (!trip.screen) return null;
        aim(event);
        // (Its touch panel lies over the screen: the screen counts if it is met within 3 mm of the first thing.)
        const first = ray.intersectObject(holder, true)[0], hit = ray.intersectObject(trip.screen, false)[0];
        return hit?.uv && first && hit.distance - first.distance < .003 ? [hit.uv.x * 240, (1 - hit.uv.y) * 240] : null;
    };
    // Whether a press is near the joystick as seen: within 26 px (a mouse) or 40 (a finger).
    const nearStick = event => {
        const stick = trip.controls?.stick, r = canvas.getBoundingClientRect();
        if (!stick) return false;
        const p = stick.getWorldPosition(new T.Vector3()).project(camera);
        const far = Math.hypot((p.x + 1) / 2 * r.width + r.left - event.clientX, (1 - p.y) / 2 * r.height + r.top - event.clientY);
        return far < (event.pointerType === 'mouse' ? 26 : 40);
    };
    let down = null;
    const on = {
        pointerdown: event => {
            down = {x: event.clientX, y: event.clientY, x0: event.clientX, y0: event.clientY, far: 0};
            trip.dragging = true;
            // Held up, a press on Star's screen is a finger on it (anywhere else, a drag turns it).
            const spot = trip.face && onScreen(event);
            if (spot) { down.touch = true; trip.pressing = trip.touched = true; trip.face.touch(...spot); }
            // In use, a press on the camera's joystick takes hold of it, and one on its black button presses that.
            // (A finger is wide and the stick small: a press within a fingertip of it takes the stick.)
            if (trip.ui && (trip.use || trip.controls.demo?.pad || trip.sp>.53)) {
                const part=partAt(event);
                down.power=/^button_right/.test(part);
                down.joy=/^joystick/.test(part) || !down.power && nearStick(event);
                if (down.power || down.joy) trip.use=true;
                if (down.joy) trip.controls.flickUntil=0;
            }
            if (down.joy || down.touch) canvas.parentElement.toggleAttribute('data-control-held',true);
            try { canvas.setPointerCapture(event.pointerId); } catch {} canvas.focus();
        },
        pointermove: event => {
            outline(null);
            const on = over(event);
            canvas.style.cursor = down && !down.touch && !trip.use ? 'grabbing' : on || !down && modAt(event) >= 0 ? 'pointer' : '';
            // Held up and not yet worked, the pointer on it says a click works it.
            trip.tip?.(on && !down && !trip.use && !trip.touched && (trip.ui || trip.face) ? trip.ui ? 'hoverUse' : 'hoverTouch' : null, event);
            if (trip.show) { const r = canvas.getBoundingClientRect(); trip.pointer.set((event.clientX - r.left) / r.width * 2 - 1, -((event.clientY - r.top) / r.height * 2 - 1)); }
            if (trip.face) {
                // A finger held on its screen is dragged along it.
                const spot = down?.touch && onScreen(event);
                if (spot) trip.face.touch(...spot);
            }
            if (!down) return;
            const dx = event.clientX - down.x, dy = event.clientY - down.y;
            if (down.joy) {
                // The joystick is tipped the way it is dragged (14 px or more) and sends that way once;
                // brought back near the middle it is ready again.
                const jx = event.clientX - down.x0, jy = down.y0 - event.clientY, far = Math.hypot(jx, jy);
                if (far < 7) { down.way = null; trip.controls.tipTo.set(0, 0); }
                else if (far > 14) {
                    const way = Math.abs(jx) > Math.abs(jy) ? (jx > 0 ? 'right' : 'left') : (jy > 0 ? 'up' : 'down');
                    if (way !== down.way) {
                        down.way=way; down.tipped=true;
                        trip.controls.tipTo.set(...stickDirections[way]);
                        if (trip.powered) trip.ui.press(way);
                    }
                }
                down.far += Math.abs(dx) + Math.abs(dy); down.x = event.clientX; down.y = event.clientY;
                return;
            }
            // Shown off, a drag turns it in the hand (Star's turns back once let go); in use, the camera is aimed.
            if (trip.use) {
                trip.aim.x=T.MathUtils.clamp(trip.aim.x-dx*.003,-.42,.42);
                trip.aim.y=T.MathUtils.clamp(trip.aim.y+dy*.003,-.27,.27);
            } else if (trip.ui) {
                trip.drag.x=T.MathUtils.clamp(trip.drag.x+dx*.004,-.36,.36);
                trip.drag.y=T.MathUtils.clamp(trip.drag.y+dy*.004,-.24,.24);
            }
            else if (down.touch) {}
            else if (trip.show) { trip.drag.x += dx * .01; trip.drag.y += dy * .006; }
            else trip.turn += dx * .01;
            down.far += Math.abs(dx) + Math.abs(dy); down.x = event.clientX; down.y = event.clientY;
        },
        // A click on it, held up, takes it in hand (`hand`): the camera to be used, Star to be touched.
        // In use, a click on the camera is its OK button. A click off it does nothing.
        pointercancel: () => {
            if (down?.touch) trip.face.release();
            trip.controls?.tipTo.set(0,0);
            trip.pressing=trip.dragging=false;
            canvas.parentElement.removeAttribute('data-control-held');
            down=null;
        },
        pointerup: event => {
            canvas.parentElement.removeAttribute('data-control-held');
            trip.dragging = false;
            if (down?.touch) { trip.face.release(); trip.pressing = false; }
            else if (down?.joy) {
                // Let go without tipping it, it was pushed in: the OK button.
                trip.controls.tipTo.set(0, 0);
                if (!down.tipped) cameraInput(trip,'press');
            }
            else if (down?.power && down.far < 6) { trip.controls.pressedAt = performance.now(); powerCamera(trip); }
            else if (down && down.far < 6) {
                // A click on it starts working it (the camera used, Star touched). Held, it is set down only
                // by the X or Escape: a click off it does nothing.
                // A MotionModule clicked is brought in front on its own, the other sent back; a click off both lets them go on with the card.
                if (trip.mods) { const i = modAt(event); if (i >= 0 && i !== trip.front) trip.swap(); trip.focused = i >= 0; }
                else if (over(event)) { if (trip.show && trip.ui) trip.use = true; else if (trip.face) trip.touched = true; }
            }
            down = null;
        },
        keydown: event => {
            if (event.key === 'Escape') { event.preventDefault(); window.cadBack?.(); return; }
            const key = trip.use && CAMERA_KEYS[event.key];
            if (!key) return;
            event.preventDefault();
            // The joystick on the model moves as the keys work it.
            cameraInput(trip,key);
        }
    };
    const stop = event => { if (!trip.back) { event.stopImmediatePropagation(); on[event.type](event); } };
    for (const type in on) canvas.addEventListener(type, stop, true);
    function put() {
        if (trip.back) return;
        // From however deep (in use, touched), it is set down, back to the first look.
        for (const type in on) canvas.removeEventListener(type, stop, true);
        canvas.style.cursor = '';
        trip.pad?.dispose();
        canvas.parentElement.removeAttribute('data-control-held');
        if (trip.show) showEnd(trip);
        // (Both MotionModules go down, each with what is plugged into it.)
        for (const mod of trip.mods || [trip]) {
            mod.holder.userData.revealDrivers?.(false);
            mod.bench?.stop(); mod.putPose = {p: mod.holder.position.clone(), q: mod.holder.quaternion.clone()};
            if (mod.holder.userData.beside) mod.holder.userData.beside.visible = true;
        }
        trip.back = performance.now();
    }
    // The room's X and Escape (`cadBack` in room3d) set it down through this.
    trip.put = put;
}
const CAMERA_KEYS = {ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'press', ' ': 'press'};
// The camera and Star held up are shown off as the card is scrolled (debrief.js `scrub`, `trip.p`):
// floating, never quite still, leaning toward the pointer and turning, closing in and swinging out
// through their keyframes (`SHOWS`: at p, the turn from facing the viewer, the tilt back, the roll,
// how much of the way in it comes, and its shift across and up in its own sizes). Star is touched on its
// face (`boop`) and charged, and all along its screen can be touched and its eyes follow the pointer
// over it; its eyes feel it being turned (`spin` in glowlings-face.js), and its carabiner swings free
// (`swingCarabiner`). A click takes the camera in hand (`hand`, the same values): turned to face the
// viewer and brought close, its firmware (camera-ui.js) run on its screen, seeing the room through its lens.
const TAU = Math.PI * 2;
const SHOWS = {
    glowlings: {
        cues: {touch: .14, tilt: .24, charge: .35, shell: .51, seal: .66, screws: .87, finish: 1},
        travel: {touch: 350, tilt: 310, charge: 480, shell: 400, seal: 550, screws: 950, finish: 360},
        keys: [[0, 0, 0, 0, 0, 0, 0], [.14, 0, -.06, 0, .33, 0, 0], [.24, -.5, .32, .32, .18, 0, 0],
            [.29, .14, -.35, 0, .22, 0, 0], [.35, 0, -.11, 0, .24, 0, 0],
            [.51, 1.08, -.15, -.035, .12, 0, 0], [.66, 1.18, -.08, 0, .1, 0, 0],
            [.696, 1.96, -.11, 0, .12, 0, 0], [.795, 2.04, -.11, 0, .12, 0, 0],
            [.85, Math.PI, 0, 0, .2, 0, 0],
            [.87, Math.PI, 0, 0, .2, 0, 0], [1, TAU, 0, 0, .22, 0, 0]],
        boop: [.044, .135], charge: [.316, .37], face: /^TFT.screen/i},
    'digital-camera': {
        cues: {lens: .14, display: .27, housing: .4, shutter: .53, controls: .65, gallery: .78, estimate: .9, finish: 1},
        travel: {lens: 300, display: 500, housing: 300, shutter: 390, controls: 1120, gallery: 1520, estimate: 450, finish: 350},
        keys: [[0, null, 0, 0, 0, 0, 0], [.14, -Math.PI, .1, .04, .17, 0, 0],
            [.22, 0, -.03, 0, .22, 0, 0], [.27, 0, -.03, 0, .22, 0, 0],
            [.4, 1.2, .35, .1, .1, .05, 0], [.47, 0, 0, 0, .23, 0, 0],
            [.53, 0, 0, 0, .24, 0, 0], [.65, 0, 0, 0, .24, 0, 0],
            [.78, 0, 0, 0, .27, 0, 0], [.9, 0, 0, 0, .31, 0, 0], [1, 0, 0, 0, .19, 0, 0]],
        hand: [0, -.04, 0, .32, 0, -.04], face: /^lcd_screen$/},
    // A MotionModule on its bench hangs still but for its drift, tipped back to show its top; it has no screen.
    'motion-module': {keys: [[0, null, .4, 0, 0, 0, 0], [1, null, .4, 0, 0, 0, 0]], face: /(?!)/}
};
function showStart(trip, camera) {
    const holder = trip.holder, show = SHOWS[trip.id], box = new T.Box3().setFromObject(holder);
    let screen = null; holder.traverse(node => { if (!screen && node.isMesh && show.face.test(node.name)) screen = node; });
    trip.show = show; trip.base = {p: holder.position.clone(), q: holder.quaternion.clone()};
    trip.size = box.getSize(new T.Vector3()).length();
    // Turned about the middle of its body: Star's carabiner, standing up off its top, left out.
    const swing = holder.userData.carabiner?.swing;
    swing?.removeFromParent(); trip.middle = new T.Box3().setFromObject(holder).getCenter(new T.Vector3()); if (swing) holder.add(swing);
    trip.core = holder.worldToLocal(trip.middle.clone()); trip.imuAt = trip.imuSpeed = null;
    // Its across, up and toward are the view's where it comes to rest (`trip.eye` on `trip.target`), not where the view
    // is now: lifted at the first click the view is still gliding in, and brought in along that it went off to one side.
    const view = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(trip.eye, trip.target, UPRIGHT));
    trip.view = view;
    trip.far = trip.eye.distanceTo(trip.middle);
    trip.right = new T.Vector3(1, 0, 0).applyQuaternion(view); trip.up = new T.Vector3(0, 1, 0).applyQuaternion(view);
    trip.toward = new T.Vector3(0, 0, 1).applyQuaternion(view);
    trip.p = trip.sp = trip.sv = 0; trip.pointer = new T.Vector2(); trip.lean = new T.Vector2(); trip.drag = new T.Vector2(); trip.aim = new T.Vector2(); trip.inHand = 0;
    trip.lastQ = holder.quaternion.clone();
    // The way its screen faces (the screen's thinnest way, out from the middle), in the holder's own frame,
    // and the turn about the upright that faces it to the viewer: the keyframes' turns are from there.
    trip.facing = new T.Vector3(0, 0, 1);
    if (screen) {
        screen.geometry.computeBoundingBox();
        const s = screen.geometry.boundingBox.getSize(new T.Vector3()).toArray(), n = new T.Vector3().setComponent(s.indexOf(Math.min(...s)), 1).transformDirection(screen.matrixWorld);
        if (n.dot(new T.Box3().setFromObject(screen).getCenter(new T.Vector3()).sub(trip.middle)) < 0) n.negate();
        trip.facing.copy(n).applyQuaternion(trip.base.q.clone().invert());
    }
    const n = trip.facing.clone().applyQuaternion(trip.base.q);
    trip.faceTurn = Math.atan2(n.x * trip.toward.z - n.z * trip.toward.x, n.x * trip.toward.x + n.z * trip.toward.z);
    trip.face = trip.id === 'glowlings' ? holder.userData.face : null;
    trip.screen = trip.face ? screen : null;
    if (trip.id === 'glowlings') {
        trip.assembly = holder.userData.assembly ??= starAssembly(holder,screen);
    }
    trip.controls = holder.userData.controls || {tipTo: new T.Vector2()};
    // Its screen's across and up in its own frame (its picture was laid on it square to the room, where it hung).
    if (trip.face && trip.home) {
        const hung = trip.home.q.clone().invert(), seen = trip.toward.clone().applyQuaternion(holder.quaternion.clone().invert());
        const across = new T.Vector3(1, 0, 0).applyQuaternion(hung), up = new T.Vector3(0, 1, 0).applyQuaternion(hung);
        trip.gaze = {across, up, x: seen.dot(across), y: seen.dot(up)};
    }
    trip.plug = trip.plugs?.find(p => p.id === trip.id);
    // Lifted off its lead, Star stops charging; plugged back in on the way, it charges again.
    trip.face?.stopCharging();
    // Its carabiner, let go of by the hook, starts to fall back (a nudge off straight up, where it balanced),
    // to where it lies flopped back behind Star's head (`c.back`, in Star's own frame).
    const c = trip.carabiner = holder.userData.carabiner;
    if (c) {
        c.behind = new T.Vector3(trip.facing.x, 0, trip.facing.z).normalize().negate();
        c.back = new T.Vector3(0, Math.cos(FLOP), 0).addScaledVector(c.behind, Math.sin(FLOP));
        c.tip = new T.Vector3(0, 1, 0).applyQuaternion(holder.quaternion);
        c.spin = new T.Vector3(0, 1, 0).cross(c.behind).applyQuaternion(holder.quaternion).multiplyScalar(.8); c.at = null; c.speed = new T.Vector3();
    }
    if (trip.id === 'digital-camera') {
        const view = lensOf(trip), card = holder.userData.card ??= {photos: [], next: 0};
        // Both screens must be available on the very first input after pickup.
        trip.boot = () => { trip.ui = createCameraUI(document.createElement('canvas'), {view, card, scale:2}); };
        trip.boot(); trip.powered = true;
        // A separate demo card keeps the guided example out of the visitor's photos.
        trip.demo = createCameraUI(document.createElement('canvas'), {scale:2});
    }
}
// Off, the camera's screen is dark and its buttons do nothing but the power button.
const DARK = {canvas: Object.assign(document.createElement('canvas'), {width: 240, height: 135}), update() {}};
DARK.canvas.getContext('2d').fillRect(0, 0, 240, 135);
function powerCamera(trip) {
    trip.powered = !trip.powered;
    if (trip.powered) trip.boot?.();
    trip.holder.userData.firmware?.(trip.powered ? trip.ui : DARK);
}
function showEnd(trip) {
    const holder = trip.holder;
    trip.putPose = {p: holder.position.clone(), q: holder.quaternion.clone()};
    if (trip.firmwareOn) holder.userData.firmware?.(null);
    trip.assembly?.(0);
    trip.controls.demo = null;
    trip.controls.tipTo.set(0,0);
    trip.use = trip.firmwareOn = trip.pressing = trip.touched = false;
    // Set down off its lead: it charges only once the plug is in again (`restore` where it is picked up).
    trip.face?.release();
    trip.face?.look(null); trip.face?.spin(0, 0); trip.face?.motion(null); trip.face?.stopCharging();
    if (trip.carabiner) trip.carabiner.from = trip.carabiner.swing.quaternion.clone();
}
// Where the keyframes put it at p: each value eased from the keyframe before to the one after.
function keyed(trip, p) {
    const keys = trip.show.keys;
    let i = 1; while (i < keys.length - 1 && keys[i][0] < p) i++;
    const a = keys[i - 1], b = keys[i], k = T.MathUtils.smootherstep(p, a[0], b[0]);
    const turn = key => key[1] === null ? 0 : trip.faceTurn + key[1];
    return [turn(a) + (turn(b) - turn(a)) * k, ...[2, 3, 4, 5, 6].map(j => a[j] + (b[j] - a[j]) * k)];
}
// The carabiner swings on its bend as a pendulum (about 4 cm long) under gravity and the hand's
// moves, never into Star's body: it stops on a cone 100° round from straight out of its top, and
// never comes round the front of its head (it keeps 10° behind). Its hinge is stiff enough that,
// however it is shaken or turned, it drops back to lie flopped back (`FLOP` from straight up).
const LIMIT = Math.cos(T.MathUtils.degToRad(100)), BEHIND = Math.sin(T.MathUtils.degToRad(10)), FLOP = T.MathUtils.degToRad(95), HINGE = 320;
const qWorld = new T.Quaternion(), pull = new T.Vector3(), side = new T.Vector3(), backW = new T.Vector3(), behindW = new T.Vector3();
// Holds `tip` to at least `min` along `axis` (both unit), onto the edge of that cap if it is past it.
function keep(tip, axis, min) {
    const along = tip.dot(axis);
    if (along >= min) return false;
    side.copy(tip).addScaledVector(axis, -along);
    if (side.lengthSq() < 1e-9) side.set(1, 0, 0).addScaledVector(axis, -axis.x);
    tip.copy(axis).multiplyScalar(min).addScaledVector(side.normalize(), Math.sqrt(1 - min * min));
    return true;
}
function swingCarabiner(trip, dt) {
    const c = trip.carabiner, holder = trip.holder;
    if (!c || !dt) return;
    holder.getWorldQuaternion(qWorld);
    const out = new T.Vector3(0, 1, 0).applyQuaternion(qWorld), at = c.swing.getWorldPosition(new T.Vector3());
    backW.copy(c.back).applyQuaternion(qWorld); behindW.copy(c.behind).applyQuaternion(qWorld);
    // The bend's own acceleration, felt as gravity the other way (a jerk of the hand flings it).
    const speed = c.at ? at.clone().sub(c.at).divideScalar(dt) : new T.Vector3();
    const felt = speed.clone().sub(c.speed).divideScalar(dt).clampLength(0, 40);
    c.at = at; c.speed.copy(speed);
    const g = new T.Vector3(0, -9.8, 0).sub(felt), steps = 8, h = dt / steps;
    for (let i = 0; i < steps; i++) {
        c.spin.addScaledVector(pull.crossVectors(c.tip, g), h / .04).addScaledVector(pull.crossVectors(c.tip, backW), h * HINGE).multiplyScalar(Math.exp(-2.4 * h));
        c.spin.addScaledVector(c.tip, -c.spin.dot(c.tip));
        const rate = c.spin.length();
        if (rate > 1e-6) c.tip.applyAxisAngle(side.copy(c.spin).divideScalar(rate), rate * h).normalize();
        // (Twice: putting it back inside one limit can take it a little past the other.)
        let hit = false;
        for (let j = 0; j < 2; j++) hit = keep(c.tip, out, LIMIT) | keep(c.tip, behindW, BEHIND) || hit;
        if (hit) c.spin.multiplyScalar(.35);
    }
    c.swing.quaternion.setFromUnitVectors(c.rest, c.tip.clone().applyQuaternion(qWorld.invert()));
    c.swing.updateMatrixWorld(true);
}
// Both MotionModules are held up together (`trip.mods`, the one clicked first, and `trip.mate`), each turned as the
// first lay and floating through the card's run (`trip.p`, its stops the `cadViewer.debriefs` of 'motion-module'):
// side by side, what is plugged into each round it, while the card is about the project; the one its words are about
// in front and the other back; both again through its results and lessons; and at the card's foot the one in front
// (`trip.front`) on its bench, turning slowly so its IMU reads, the other further back behind its parts. A click on
// either brings it in front on its own, to be turned by a drag, the other back (`trip.focused`, `trip.swap`).
export const PAIR_RUN = {full: .25, mini: .5, after: .7, end: .9};
// Where each floats: across and up in the held one's sizes, and toward the viewer as a share of the way to it. Right
// of the middle of the view (Aloe), the one held in front of the other (`held`: in front, behind). Wherever these
// put them, `fitPair` keeps all of both in what the card leaves free.
const PAIR_SLOTS = {
    both: {'motion-module': [-.45, 0, -.9], 'motion-module-mini': [.45, 0, -.9]},
    full: {'motion-module': [-.15, 0, -.2], 'motion-module-mini': [.75, .4, -1.8]},
    mini: {'motion-module-mini': [-.15, 0, -.2], 'motion-module': [.75, .4, -1.8]},
    held: [[-.15, -.05, -.2], [.75, .4, -1.8]]
};
// Nothing floating may reach under the card or out of the view (Aloe): both modules and all that is plugged into
// them, as the view sees them, are kept inside what the card leaves free, a margin in from its edges, by sliding
// them all across and up and, if they are too big for it, further away (`trip.fit`). Only what is out is pushed
// in; with room to spare they ease back to their places.
const SWAP_MS = 1800, FIT_MARGIN = .06, fitCorner = new T.Vector3();
function fitPair(trip, dt, still) {
    const camera = trip.camera, fit = trip.fit ??= {x: 0, y: 0, away: 0};
    if (!camera) return;
    // Each part's own box's corners on the screen, in the view's -1 to 1 (one box round everything, far and near
    // at once, comes out much wider on the screen than they are).
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const walk = node => {
        if (!node.visible) return;
        if (node.isMesh && node.geometry) {
            if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
            const b = node.geometry.boundingBox;
            for (let i = 0; i < 8; i++) {
                fitCorner.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(node.matrixWorld).project(camera);
                x0 = Math.min(x0, fitCorner.x); x1 = Math.max(x1, fitCorner.x); y0 = Math.min(y0, fitCorner.y); y1 = Math.max(y1, fitCorner.y);
            }
        }
        node.children.forEach(walk);
    };
    for (const m of trip.mods) { walk(m.holder); if (m.holder.userData.beside) walk(m.holder.userData.beside); }
    if (x0 > x1) return;
    // The part the card leaves free is the view's own frame (`cards.offset`): from the left (top) edge as far
    // across (down) as that frame's share of the canvas.
    const view = camera.view?.enabled ? camera.view : null;
    const right = -1 + 2 * (view ? view.fullWidth / view.width : 1), bottom = 1 - 2 * (view ? view.fullHeight / view.height : 1);
    const lo = -1 + FIT_MARGIN, hi = right - FIT_MARGIN, top = 1 - FIT_MARGIN, low = bottom + FIT_MARGIN;
    // A share of the screen across or up is this far in the world where they float (`trip.reach` out, and how far they are sent away).
    const far = (1 + fit.away) * trip.reach * 1.6, tan = Math.tan(T.MathUtils.degToRad(camera.fov / 2)), k = still ? 1 : Math.min(1, dt * 5);
    const across = far * tan * camera.aspect * (view ? view.width / view.fullWidth : 1) / 2, up = far * tan * (view ? view.height / view.fullHeight : 1) / 2;
    const spareX = (hi - lo) - (x1 - x0), spareY = (top - low) - (y1 - y0);
    if (spareX < 0 || spareY < 0) fit.away += Math.min(.6, -Math.min(spareX, spareY)) * k;
    else if (spareX > .3 && spareY > .3 && fit.away > 0) fit.away = Math.max(0, fit.away - .4 * dt);
    if (x1 > hi) fit.x -= (x1 - hi) * across * k; else if (x0 < lo) fit.x += (lo - x0) * across * k;
    else if (fit.x && x1 < hi - .1 && x0 > lo + .1) fit.x -= Math.sign(fit.x) * Math.min(Math.abs(fit.x), .15 * dt);
    if (y1 > top) fit.y -= (y1 - top) * up * k; else if (y0 < low) fit.y += (low - y0) * up * k;
    else if (fit.y && y1 < top - .1 && y0 > low + .1) fit.y -= Math.sign(fit.y) * Math.min(Math.abs(fit.y), .15 * dt);
}
function startPair(trip) {
    trip.mods = [{holder: trip.holder, about: trip.about, home: trip.home, avoid: trip.avoid}, trip.mate].filter(Boolean);
    trip.front = 0; trip.reach = trip.eye.distanceTo(trip.target);
    for (const mod of trip.mods) {
        // Its middle by its case and what is its own, not the parts wired to it on the mat.
        const box = new T.Box3(), walk = node => { if (node.userData.loose) return; if (node.isMesh) box.expandByObject(node, true); node.children.forEach(walk); };
        mod.holder.updateMatrixWorld(true); walk(mod.holder);
        mod.at = box.getCenter(new T.Vector3()); mod.core = mod.holder.worldToLocal(mod.at.clone()); mod.q = mod.holder.quaternion.clone();
    }
    trip.swap = () => {
        if (trip.mods.length < 2 || trip.back) return;
        const f = trip.mods[trip.front = 1 - trip.front];
        Object.assign(trip, {holder: f.holder, about: f.about, home: f.home, bench: f.bench}); trip.drag.set(0, 0);
        trip.onSwap?.();
    };
}
function posePair(trip, dt, t, still) {
    const run = trip.p, s = trip.size, k = still ? 1 : 1 - Math.exp(-dt * 3), sway = still ? 0 : T.MathUtils.smoothstep(t, 0, 1.2);
    const phase = trip.phase = run >= PAIR_RUN.end ? 'end' : run >= PAIR_RUN.after ? 'both' : run >= PAIR_RUN.mini ? 'mini' : run >= PAIR_RUN.full ? 'full' : 'both';
    const layout = phase === 'end' || trip.focused ? 'held' : phase;
    trip.lean.lerp(trip.pointer, Math.min(1, dt * 4));
    if (phase === 'end' && !trip.focused && !still) trip.spin = (trip.spin || 0) + dt * .45;
    // Whenever they change places (the scroll or a swap), they orbit the point between them like a pair of planets,
    // each spinning about itself as it goes, rather than sliding through each other (Aloe). Two bodies about their
    // middle are always opposite it, so the pair turns as one: the middle and the spread ease to the new places
    // while the spread turns round, level, the short way.
    const key = layout + trip.front, now = performance.now();
    if (trip.poseKey && trip.poseKey !== key && !still) trip.orbit = {from: now, p0: trip.mods.map(m => m.at.clone())};
    trip.poseKey = key;
    const u = trip.orbit ? Math.min(1, (now - trip.orbit.from) / SWAP_MS) : 1, e = T.MathUtils.smootherstep(u, 0, 1);
    if (u >= 1) trip.orbit = null;
    let turn = 0, c0, c1, o0, o1;
    const tos = trip.mods.map((mod, i) => {
        const front = i === trip.front, h = mod.holder, o = i * 2.1;
        const [x, y, near] = layout === 'held' ? PAIR_SLOTS.held[front ? 0 : 1] : PAIR_SLOTS[layout][h.userData.wired.id];
        const fit = trip.fit || {x: 0, y: 0, away: 0};
        return trip.target.clone().addScaledVector(trip.right, (x + sway * Math.sin(t * .43 + o) * .05) * s + fit.x)
            .addScaledVector(trip.up, (y + sway * Math.sin(t * 1.21 + o) * .04) * s + fit.y).addScaledVector(trip.toward, (near - fit.away) * trip.reach);
    });
    if (trip.orbit) {
        const [a0, b0] = trip.orbit.p0;
        c0 = a0.clone().add(b0).multiplyScalar(.5); c1 = tos[0].clone().add(tos[1]).multiplyScalar(.5);
        o0 = a0.clone().sub(c0); o1 = tos[0].clone().sub(c1);
        const h0 = o0.clone().projectOnPlane(UPRIGHT), h1 = o1.clone().projectOnPlane(UPRIGHT);
        turn = Math.atan2(h0.clone().cross(h1).dot(UPRIGHT), h0.dot(h1));
        const r = T.MathUtils.lerp(h0.length(), h1.length(), e), at = h0.lengthSq() > 1e-12 ? h0.normalize() : h1.normalize();
        trip.orbit.spread = at.applyAxisAngle(UPRIGHT, turn * e).multiplyScalar(r)
            .addScaledVector(UPRIGHT, T.MathUtils.lerp(o0.dot(UPRIGHT), o1.dot(UPRIGHT), e));
        trip.orbit.mid = c0.lerp(c1, e);
    }
    // (A full turn about itself when they cross over, none for a small shift.)
    const spin = trip.orbit && Math.abs(turn) > Math.PI / 2 ? e * Math.PI * 2 * Math.sign(turn) : 0;
    trip.mods.forEach((mod, i) => {
        const front = i === trip.front, h = mod.holder, worked = front && layout === 'held', o = i * 2.1;
        // Each drifts on a slow loop of its own; the one held leans to the pointer and turns as it is dragged (and on its own on the bench).
        const yaw = sway * Math.sin(t * .71 + o) * .12 + (worked ? trip.lean.x * .3 + trip.drag.x + (trip.spin || 0) : 0) + spin;
        const reveal = !trip.focused && trip.cue === (h.userData.wired.id === 'motion-module' ? 'full' : 'mini');
        if (mod.revealed !== reveal) { h.userData.revealDrivers?.(reveal); mod.revealed = reveal; }
        const pitch = (reveal ? .78 : .4) + sway * Math.sin(t * .93 + 1 + o) * .07 + (worked ? trip.drag.y - trip.lean.y * .2 : 0);
        qTurn.setFromAxisAngle(UPRIGHT, yaw); qTilt.setFromAxisAngle(trip.right, pitch);
        const q = qTilt.multiply(qTurn).multiply(trip.base.q);
        if (trip.orbit) mod.at.copy(trip.orbit.mid).addScaledVector(trip.orbit.spread, i ? -1 : 1);
        else mod.at.lerp(tos[i], k);
        mod.q.slerp(q, trip.orbit ? Math.max(k, .35) : k);
        // (Its middle where it floats: the turned middle worked out first, as localToWorld reads the position.)
        h.quaternion.copy(mod.q); h.position.set(0, 0, 0);
        const turned = h.localToWorld(mod.core.clone());
        h.position.subVectors(mod.at, turned); h.updateMatrixWorld(true);
        h.userData.beside?.updateMatrixWorld();
    });
    fitPair(trip, dt, still);
}
const qTurn = new T.Quaternion(), qTilt = new T.Quaternion(), qRoll = new T.Quaternion(), shift = new T.Vector3(), round = new T.Vector3(), qStep = new T.Quaternion();
// The lens faces away from the controls. Move to the LCD side before
// demonstrating the joystick and keep the screen square to the reader.
const stickDirections = {up:[0,1], down:[0,-1], left:[-1,0], right:[1,0], press:[0,0]};
function cameraDemo(trip, hand, now, still) {
    const {controls, demo, holder, sp:p, cameraPhase:phase} = trip;
    // The short overview mentions the controls before the full V2 section.
    // Once the display faces forward, show a single pass through the switch.
    const preview = !hand && phase==='display' && p>=.22 && p<=.27;
    if (!preview) trip.previewStart=null;
    const guided = !hand && (preview || p>=.46);
    const live = hand ? (trip.powered ? trip.ui : DARK) : guided ? demo : null;
    if (trip.firmwareOn !== live) {
        trip.firmwareOn = live;
        holder.userData.firmware(live);
    }
    if (!guided) {
        if (controls.demo && !controls.flickUntil && !trip.dragging) controls.tipTo.set(0,0);
        controls.demo=null;
        return;
    }
    let run=p;
    if (preview) {
        trip.previewStart ??= now;
        const t = still ? (p-.22)/.05 : Math.min(1,(now-trip.previewStart)/2500);
        run=.53+.12*t;
    }
    // The end of V1 and the start of V2 share a scroll coordinate. Switch
    // the LCD on at the highlight, including when the user stops right there.
    const v1 = phase==='shutter' && p<=.53;
    const {input,amount}=demo.guide(run,v1,phase==='estimate');
    const shutter = v1 && p>=.478;
    const action = controls.demo ??= {};
    action.pad = preview || !v1 && p>=.53 && p<.78;
    controls.tipTo.set(...(stickDirections[input] || stickDirections.press)).multiplyScalar(amount);
    action.push = shutter ? 1 : input==='press' ? amount : 0;
    action.flash = shutter || action.push>.45 && p>.65;
    action.lit = action.push>.3 || !!input && amount>.25;
}

function cameraInput(trip,key) {
    const c=trip.controls;
    const end=performance.now()+190;
    if (key==='press') c.pushUntil=end;
    else { c.tipTo.set(...stickDirections[key]); c.flickUntil=end; }
    if (trip.powered) trip.ui.press(key);
}

// The chevrons track the physical switch even while the hand tilts.
// Keep the middle uncovered for a direct click, tap or drag on the cap.
function joystickPad(trip,canvas) {
    const pad=document.createElement('div'), stage=canvas.parentElement;
    pad.className='camera-pad';
    pad.hidden=true;
    stage.append(pad);
    const buttons=[];
    for (const [key,[x,y]] of Object.entries(stickDirections)) {
        if (key==='press') continue;
        const button=document.createElement('button');
        button.type='button';
        button.setAttribute('aria-label','Joystick '+key);
        button.style.setProperty('--angle',Math.atan2(x,y)+'rad');
        button.onclick=()=>{
            trip.use=true;
            cameraInput(trip,key);
            canvas.focus({preventScroll:true});
        };
        pad.append(button);
        buttons.push([key,button]);
    }
    const pivot=new T.Vector3(), edge=new T.Vector3();
    let active=null;
    return {
        draw() {
            const {camera,holder,controls:c,use}=trip;
            pad.hidden=!(use || c.demo?.pad);
            if (pad.hidden) return;
            const width=canvas.clientWidth, height=canvas.clientHeight;
            pivot.set(mm(JOYSTICK[0]),mm(JOYSTICK[1]),mm(24));
            edge.copy(pivot).x+=mm(6.5);
            pivot.applyMatrix4(holder.matrixWorld).project(camera);
            edge.applyMatrix4(holder.matrixWorld).project(camera);
            const radius=Math.max(30,Math.abs(edge.x-pivot.x)*width/2);
            pad.style.transform=`translate3d(${(pivot.x+1)*width/2}px,${(1-pivot.y)*height/2}px,0)`;
            pad.style.setProperty('--reach',radius+'px');
            const {x,y}=c.tipTo;
            const current=(c.demo ? c.demo.push>.25 : performance.now()<c.pushUntil) ? 'press' :
                Math.abs(x)>.25 ? x>0?'right':'left' : Math.abs(y)>.25 ? y>0?'up':'down' : null;
            if (current===active) return;
            active=current;
            pad.classList.toggle('clicking',current==='press');
            for (const [key,button] of buttons) button.classList.toggle('tilted',current===key);
        },
        dispose() { pad.remove(); }
    };
}

// Center a point on the actual device at a given field of view in mm.
// On a narrow screen allow extra depth to keep the whole control in frame.
const localFocus = new T.Vector3(), deviceQ = new T.Quaternion(), deviceEuler = new T.Euler();
function frameDevice(trip,turn,tilt,roll) {
    const {holder, sp:p, camera} = trip;
    const ease = T.MathUtils.smootherstep, mix = T.MathUtils.lerp;
    let width,height,x,y,z,k;
    if (trip.id === 'digital-camera') {
        const screen = ease(p,.78,.85), estimate = ease(p,.8,.86), out = ease(p,.9,1);
        const display = ease(p,.182,.22)*(1-ease(p,.28,.39));
        k = Math.max(trip.inHand,display,ease(p,.404,.47));
        const close = Math.max(display*.8,ease(p,.4,.48)*(1-out))*(1-trip.inHand);
        width = mix(88,61-18*screen-5*estimate,close);
        height = mix(64,36-9*screen-3*estimate,close);
        x = mix(0,2.5-10.7*screen,close);
        y = mix(26.5,31.4+1.8*screen,close);
        z = 21;
    } else {
        // Frame the eyes as soon as Star leaves its stand, keeping a little
        // of its free motion until the first touch gesture fills the view.
        k = Math.max(trip.faceLift || 0, ease(p,0,.1));
        const cable = ease(p,.24,.29)*(1-ease(p,.36,.42));
        const layers = ease(p,.395,.51)*(1-ease(p,.745,.845));
        const screws = ease(p,.65,.676)*(1-ease(p,.72,.766));
        const back = ease(p,.76,.84)*(1-ease(p,.89,.96));
        const turnBack = ease(p,.895,.925)*(1-ease(p,.945,.974));
        const touch = ease(p,0,.13)*(1-ease(p,.14,.24));
        width = 93-20*touch+62*layers+20*screws+21*turnBack;
        height = 94-18*touch+25*cable+24*layers+14*back;
        x = 0; y = 31-5*touch-17*cable+5*back;
        // Leave room for the incoming screws. Follow the second push until
        // the stack is centered, then look squarely at the seated heads.
        z = -16*screws-8*turnBack + 23.5*ease(p,.756,.798)*(1-ease(p,.787,.829));
    }
    if (!k) return;
    const distance = mm(Math.max(width/camera.aspect,height))/(2*Math.tan(T.MathUtils.degToRad(camera.fov/2)));
    deviceEuler.set(tilt+trip.drag.y+trip.aim.y*trip.inHand,
        turn-trip.faceTurn+trip.drag.x+trip.aim.x*trip.inHand,roll,'ZXY');
    deviceQ.setFromEuler(deviceEuler).premultiply(trip.view);
    holder.quaternion.slerp(deviceQ,k);
    localFocus.set(mm(x),mm(y),mm(z)).applyQuaternion(deviceQ).negate()
        .add(trip.eye).addScaledVector(trip.toward,-distance);
    holder.position.lerp(localFocus,k);
}
function showHeld(trip, now, still) {
    const holder = trip.holder, dt = Math.min(.05, Math.max(0, (now - (trip.ran || now)) / 1000)), t = (now - trip.heldAt) / 1000;
    trip.ran = now;
    // A loose spring suits the paired modules. A guided control or assembly
    // must stop on its own cue, without overshooting into the next action.
    if (still) { trip.sp = trip.p; trip.sv = 0; }
    else if (!trip.mods) {
        trip.sp += (trip.p-trip.sp)*(1-Math.exp(-dt*14));
        if (Math.abs(trip.p-trip.sp)<.0001) trip.sp=trip.p;
    } else { trip.sv += (90 * (trip.p - trip.sp) - 2 * .45 * Math.sqrt(90) * trip.sv) * dt; trip.sp += trip.sv * dt; }
    if (trip.mods) { posePair(trip, dt, t, still); for (const mod of trip.mods) mod.bench?.tick(now, dt); return null; }
    let [turn, tilt, roll, near, x, y] = keyed(trip, T.MathUtils.clamp(trip.sp, 0, 1));
    // A click takes the camera in hand. A new scroll cue resumes the guide.
    if (trip.ui && trip.sp===1 && !trip.use) {
        trip.use=true;
        if (document.activeElement===document.body) trip.gl.domElement.focus({preventScroll:true});
    }
    const hand = trip.use;
    if (hand) trip.drag.set(0,0);
    trip.inHand += ((hand ? 1 : 0) - trip.inHand) * Math.min(1, dt * 5);
    if (trip.inHand > 1e-3) {
        const k = trip.inHand, H = trip.show.hand, facing = trip.faceTurn + TAU * Math.round((turn - trip.faceTurn) / TAU);
        [turn, tilt, roll, near, x, y] = [turn + (facing - turn) * k, ...[tilt, roll, near, x, y].map((v, i) => v + (H[i + 1] - v) * k)];
    }
    if (trip.demo) cameraDemo(trip, hand, now, still);
    trip.assembly?.(trip.sp);
    const alive = still ? 0 : T.MathUtils.smoothstep(t, 0, 1.2) * (1 - .7 * trip.inHand);
    trip.lean.lerp(trip.pointer, Math.min(1, dt * 4));
    if (!trip.use && !trip.dragging) trip.drag.multiplyScalar(Math.exp(-dt * 4));
    const lean = 1 - trip.inHand, s = trip.size, aimed = trip.use ? trip.inHand : 0, sway = alive;
    const yaw = turn + sway * (Math.sin(t * .71) * .16 + Math.sin(t * 1.73) * .05) + lean * trip.lean.x * .4 + trip.drag.x + trip.aim.x * aimed;
    const pitch = tilt + sway * Math.sin(t * .93 + 1) * .1 - lean * trip.lean.y * .25 + trip.drag.y + trip.aim.y * aimed;
    const spin = roll + sway * Math.sin(t * .57 + 2) * .09 + (still || hand ? 0 : T.MathUtils.clamp(trip.sv * .5, -.45, .45));
    qTurn.setFromAxisAngle(UPRIGHT, yaw); qTilt.setFromAxisAngle(trip.right, pitch); qRoll.setFromAxisAngle(trip.toward, spin);
    const turned = qRoll.multiply(qTilt).multiply(qTurn);
    holder.quaternion.copy(turned).multiply(trip.base.q);
    // Turned about its own middle, drifting on a slow uneven loop, and brought in toward the viewer.
    round.copy(trip.middle).sub(trip.base.p);
    shift.copy(round).sub(round.clone().applyQuaternion(turned))
        .addScaledVector(trip.right, (x + sway * Math.sin(t * .43) * .07) * s)
        .addScaledVector(trip.up, (y + sway * (Math.sin(t * 1.21) * .05 + Math.sin(t * .37) * .03)) * s)
        .addScaledVector(trip.toward, near * trip.far + sway * Math.sin(t * .31 + .5) * .06 * s);
    holder.position.copy(trip.base.p).add(shift);
    if (trip.face) trip.faceLift = .78 * (still ? 1 : T.MathUtils.smootherstep(t, 0, .48));
    frameDevice(trip,turn,tilt,roll);
    holder.updateMatrixWorld(true);
    swingCarabiner(trip, dt);
    const face = trip.face;
    if (face) {
        // How fast it is being turned, as its motion sensor would feel it: across the view and up it.
        if (dt > 0) {
            qStep.copy(holder.quaternion).multiply(trip.lastQ.invert());
            const w = Math.min(1, Math.abs(qStep.w)), angle = 2 * Math.acos(w) * Math.sign(qStep.w || 1), axis = new T.Vector3(qStep.x, qStep.y, qStep.z);
            if (axis.lengthSq() > 1e-12) axis.normalize().multiplyScalar(angle / dt); else axis.set(0, 0, 0);
            const g = trip.gaze;
            if (!g) face.spin(axis.dot(trip.up), axis.dot(trip.right));
            else {
                // Its IMU as the firmware reads it: on the screen's own across, up and out, the push it
                // feels (its body's acceleration, plus 9.81 up against gravity) and its turn rate.
                const at = holder.localToWorld(trip.core.clone());
                const speed = trip.imuAt ? at.clone().sub(trip.imuAt).divideScalar(dt) : new T.Vector3();
                const felt = trip.imuSpeed ? speed.clone().sub(trip.imuSpeed).divideScalar(dt).clampLength(0, 60) : new T.Vector3();
                trip.imuAt = at; trip.imuSpeed = speed; felt.y += 9.81;
                const axes = [g.across, g.up, g.across.clone().cross(g.up)].map(v => v.clone().applyQuaternion(holder.quaternion));
                face.motion(axes.map(v => felt.dot(v)), axes.map(v => axis.dot(v)));
            }
        }
        // Its eyes keep to where it was first held up from: turned away, they look back that way (the
        // way to the viewer, on its screen's own across and up, less what it was as it came up).
        const seen = trip.toward.clone().applyQuaternion(holder.quaternion.clone().invert()), gaze = trip.gaze;
        if (gaze) face.look(120 + (seen.dot(gaze.across) - gaze.x) * 130, 120 - (seen.dot(gaze.up) - gaze.y) * 130);
        // It is touched as it comes close (unless a finger is on it already) and charges on the way round.
        const [from, to] = trip.show.boop, touching = !trip.pressing && trip.sp > from && trip.sp < to;
        if (touching) {
            const u = T.MathUtils.smoothstep(trip.sp,from,to);
            face.touch(58+124*u,120+Math.sin(Math.PI*u)*26);
        } else if (trip.booped && !trip.pressing) face.release();
        trip.booped = touching;
        const charging = trip.sp > trip.show.charge[0] && trip.sp < trip.show.charge[1];
        if (charging !== !!trip.charging) {
            trip.charging = charging;
            if (charging) face.setCharging(true);
            else face.stopCharging();
        }
    }
    trip.lastQ.copy(holder.quaternion);
    trip.bench?.tick(now, dt);
    return null;
}
// What the camera's lens sees: the room from where the camera is, the way its lens faces (away from its
// screen), the camera itself left out. Drawn by the room's own renderer into a corner of its canvas
// before the room's frame is (which clears it), read off at once, at most fifteen times a second.
function lensOf(trip) {
    const eye = new T.PerspectiveCamera(58, 240 / 135, .01, 30), shot = document.createElement('canvas'), size = new T.Vector2(), ahead = new T.Vector3();
    eye.layers.enable(LENS_ONLY);
    shot.width = 240; shot.height = 135;
    let taken = -1e9;
    return (c, w, h) => {
        const {gl, scene, holder} = trip, now = performance.now();
        if (!gl) return false;
        // At rest the viewfinder sees the same room. Refresh distant animated
        // details slowly and reserve the full capture rate for actual aiming.
        if (now - taken > (trip.dragging ? 66 : 330)) {
            taken = now;
            const ratio = gl.getPixelRatio(), out = gl.domElement;
            ahead.copy(trip.facing).applyQuaternion(holder.quaternion).negate();
            new T.Box3().setFromObject(holder).getCenter(eye.position).addScaledVector(ahead, trip.size * .3);
            eye.lookAt(eye.position.clone().add(ahead));
            gl.getSize(size);
            holder.visible = false; gl.setViewport(0, 0, 240 / ratio, 135 / ratio); gl.render(scene, eye); holder.visible = true;
            shot.getContext('2d').drawImage(out, 0, out.height - 135, 240, 135, 0, 0, 240, 135);
            gl.setViewport(0, 0, size.x, size.y);
        }
        c.drawImage(shot, 0, 0, w, h);
        return true;
    };
}
// The light room, for phones and in-app browsers (`site3dFit` in portfolio.js): the whole room held at once
// took over a gigabyte, more than iOS lets a tab keep before it kills and reloads it.
const LITE = new URLSearchParams(location.search).has('lite');
// It takes the baked maps (cad/textures/) at half size, a quarter of their memory: each x.jpg there needs its
// x-lite.jpg twin (`sips -Z <half its longer side> -s formatOptions 82 x.jpg --out x-lite.jpg`).
if (LITE) T.DefaultLoadingManager.setURLModifier(url => /^textures\/[\w-]+\.jpg$/.test(url) ? url.replace(/\.jpg$/, '-lite.jpg') : url);
export const FLIGHT_MS = 650;
// TrainUI's viewer and the MotionModules': the desk, the view closing in from the whole of it on the
// project's own pieces. A click on one looks at it alone, a click off it at the pieces together, then
// at the whole desk, where a click on any project opens its own viewer.
export async function room3d(entry, revision, words, peekAt = null) {
    const stage = document.getElementById('stage');
    const gl = new T.WebGLRenderer({antialias: !LITE, stencil: true});
    gl.toneMapping = T.ACESFilmicToneMapping;
    // The garage printer's print is cut off above the layer being printed (hydra-print.js).
    gl.localClippingEnabled = true;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = T.PCFSoftShadowMap;
    // Refresh shadows while adjusting the desk lamp and periodically at rest.
    gl.shadowMap.autoUpdate = false;
    const canvas = gl.domElement;
    canvas.tabIndex = 0;
    const shown = fadeIn(canvas);
    stage.append(canvas);

    const scene = new T.Scene();
    scene.background = new T.Color(0x0b0b0d);
    const {door, laptop, pics, lamp} = room(scene), slides = laptop.userData.slides;
    // Every viewer this room serves loads its projects in full, so a trip from one to another
    // switches here (`switchTo`) without the page loading again.
    const desk = await furnish(scene, revision, {detail: LITE ? ['motion-module', 'motion-module-mini'] /* no light.glb of their own */ : words.models.filter(m => ROOMS.includes(m.id)).flatMap(m => [m.id, ...m.companions])});
    const ball = deskBall(scene, DESK_TOP + MAT);
    const camera = new T.PerspectiveCamera(50, 1, .02, 30);
    // The floor and shelf robots go directly to the field. Scrolling their card runs the mechanisms.
    // At the end the driver takes over.
    const robots = await import('./floor-robots.js');
    let floor = [], field = null, station = null, fading = false, grabbed = null;
    let jolt = 0;
    // One card per project, with the driving controls at its foot.
    const cards = (await import('./debrief.js')).debriefs(stage, words, () => resize());
    // (A Mini with no project of its own is its model's: the MotionModule Mini is MotionModule's.)
    const projectOf = item => words.models.find(m => m.id === item.about || m.id === item.about?.replace(/-mini$/, ''))?.project || item.about;
    // The two sticks, keys and physical controller share the axes shown on the card.
    const held = new Set();
    const releaseDrive = () => {
        held.clear();
        field?.sticks?.reset();
        if (field) field.padA = field.activeInput = false;
    };
    let padAvailable = !!navigator.getGamepads;
    const gamepad = () => {
        // An embedding page or browser can deny gamepad access. Keep touch and keys live.
        if (!padAvailable || !document.hasFocus()) return null;
        try { return Array.prototype.find.call(navigator.getGamepads(), p => p?.connected); }
        catch { padAvailable = false; return null; }
    };
    const stick = () => {
        const input = field.sticks.input, pad = gamepad();
        const axis = i => {
            const v = pad?.axes[i] || 0;
            return Math.sign(v) * Math.max(0, (Math.abs(v) - .15) / .85);
        };
        const pressed = i => !!pad?.buttons[i]?.pressed;
        const x = (held.has('d') - held.has('a')) || input.x || axis(0);
        const z = ((held.has('s') || held.has('arrowdown')) - (held.has('w') || held.has('arrowup'))) || input.z || axis(1);
        const turn = ((held.has('q') || held.has('arrowleft')) - (held.has('e') || held.has('arrowright'))) || input.turn || -axis(2);
        const pan = station.feed ? (held.has('l') - held.has('j')) || input.pan || (pressed(5) - pressed(4)) : 0;
        if (pressed(0) && !field.padA) flipDrive();
        field.padA = pressed(0);
        field.hasPad = !!pad;
        field.activeInput = !!(x || z || turn || pan);
        field.sticks.show({x, z, turn, pan});
        // From the driver's table, left is +X and forward is +Z. Keep this
        // frame fixed even while the camera is travelling to the laptop.
        return {x: -x, z: -z, turn, pan};
    };
    addEventListener('keydown', event => {
        if (!field?.ready || field.leaving || event.metaKey || event.ctrlKey || event.altKey || event.target.closest?.('input, textarea, [contenteditable]')) return;
        const key = event.key.toLowerCase();
        if (!['w', 'a', 's', 'd', 'q', 'e', 'j', 'l', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) return;
        if (!station.feed && (key === 'j' || key === 'l')) return;
        if (!field.done) {
            const panel = field.panel;
            if (event.repeat || panel.getBoundingClientRect().top >= panel.parentElement.getBoundingClientRect().bottom || !activateDrive(field)) return;
        }
        event.preventDefault(); held.add(key);
    });
    addEventListener('keyup', event => held.delete(event.key.toLowerCase()));
    addEventListener('blur', releaseDrive);
    document.addEventListener('visibilitychange', () => { if (document.hidden) releaseDrive(); });
    // Waited for before the view starts (below), so every project is in the first frame.
    const robotsIn = desk.floor.then(async items => {
        if (!items.length) return;
        const group = new T.Group(); group.add(...items.map(item => item.object));
        await compiled(gl, group, camera, scene);
        for (const item of items) scene.add(item.object);
        floor = items; gl.shadowMap.needsUpdate = true;
    }).catch(error => console.warn('No robots on the floor', error));
    // The garage behind the door right of the desk (garage.js): built out of sight once the room is up,
    // gone into through the door (`toGarage`), its own overview (`garageView`) kept fitted to the view.
    let garageLoad = null, theGarage = null, inGarage = false, passing = false, doorOpen = 0, doorTo = 0;
    const garageView = {middle: new T.Vector3(), eye: new T.Vector3(), about: 'garage'};
    const garageIn = () => garageLoad ??= import('./garage.js')
        .then(m => m.garage(new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), revision, LITE))
        .then(async g => {
            const printer = g.items.find(item => item.print);
            if (printer) g.duck = printerDuck(g.scene, printer);
            g.arena.visible = true; await compiled(gl, g.scene, camera);
            theGarage = g; fitGarage(g.view(camera)); return g;
        });
    // Asked for whole (`preload`, the site's #3d, which waits for the garage too): it loads alongside the desk's
    // robots rather than only once they are in. (Not the light room's: it builds the garage only at the door.)
    if (!LITE && new URLSearchParams(location.search).has('preload')) garageIn().catch(() => {});
    // A label by the pointer over the door (and the garage's doorway back), the white the view goes
    // through between the two, and the arrows beside the laptop while it is looked at.
    const tip = Object.assign(document.createElement('div'), {className: 'door-tip', hidden: true});
    const whiteOut = Object.assign(document.createElement('div'), {className: 'white-out'});
    stage.append(tip, whiteOut);
    // A label stands where the pointer came on to what it names and stays there while the pointer moves over it,
    // moved only if it would run off the view; moved off, it waits a moment (`tipOff`), so a gap between a model's
    // parts doesn't flash it.
    // (`area`: the box of the model it names; while the pointer is anywhere over that on the screen, as in a gap between
    // Star and its stand, it stays up.)
    let tipKey = null, tipHide = 0, tipArea = null;
    const showTip = (text, event, hint = '', area = null) => {
        clearTimeout(tipHide); tipHide = 0;
        tipArea = text ? area : null;
        if (!text) { tip.hidden = true; tipKey = null; return; }
        const r = stage.getBoundingClientRect();
        const x = event.clientX - r.left, y = event.clientY - r.top, key = text + '\n' + hint;
        // Up and right of the pointer, flipped left where it would run off the right of the view and
        // under the pointer where it would run off the top.
        const place = () => {
            tip.style.left = x + 'px'; tip.style.top = y + 'px';
            const w = tip.offsetWidth, h = tip.offsetHeight, left = x + 14 + w > r.width - 8, below = y - h * 1.3 < 8;
            tip.style.transform = `translate(${left ? `calc(-100% - 14px)` : '14px'}, ${below ? '22px' : '-130%'})`;
        };
        if (key !== tipKey || tip.hidden) {
            tipKey = key;
            tip.replaceChildren(text); if (hint) tip.append(Object.assign(document.createElement('small'), {textContent: hint}));
            tip.hidden = false; place();
            return;
        }
        const b = tip.getBoundingClientRect();
        if (b.left < r.left || b.right > r.right || b.top < r.top || b.bottom > r.bottom) place();
    };
    const corner = new T.Vector3();
    const overArea = event => {
        if (!tipArea) return false;
        const r = canvas.getBoundingClientRect(), x = event.clientX - r.left, y = event.clientY - r.top, {min, max} = tipArea;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let i = 0; i < 8; i++) {
            corner.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).project(camera);
            const cx = (corner.x + 1) / 2 * r.width, cy = (1 - corner.y) / 2 * r.height;
            x0 = Math.min(x0, cx); x1 = Math.max(x1, cx); y0 = Math.min(y0, cy); y1 = Math.max(y1, cy);
        }
        return x >= x0 && x <= x1 && y >= y0 && y <= y1;
    };
    const tipOff = event => { if (!tip.hidden && !tipHide && !overArea(event)) tipHide = setTimeout(() => showTip(null), 150); };
    const white = (to, ms) => { whiteOut.style.transition = `opacity ${ms}ms ease`; whiteOut.style.opacity = String(to); };
    const arrows = ['previousSlide', 'nextSlide'].map((key, i) => {
        const button = Object.assign(document.createElement('button'), {type: 'button', className: 'slide-arrow ' + (i ? 'next' : 'prev'), hidden: true});
        button.setAttribute('aria-label', words[key]);
        button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${i ? 'M9 5l7 7-7 7' : 'M15 5l-7 7 7 7'}"/></svg>`;
        button.addEventListener('click', () => slides.step(i ? 1 : -1));
        stage.append(button); return button;
    });
    const laptopBox = () => new T.Box3().setFromObject(laptop);
    const inHand = () => (field?.orbit || field?.done) && !field.leaving && !field.item.floor.state?.driven && field.item;

    // The pieces this viewer is about, each looked at alone, and together.
    const sized = (box, pitch, margin = 1.35) => ({middle: box.getCenter(new T.Vector3()), size: box.getSize(new T.Vector3()), pitch, margin});
    let pieces, pair, spot, printCard = null;
    const about = next => {
    entry = next;
    const ids = [entry.id, ...entry.companions];
    if (entry.id === 'trainui-xl') {
        pieces = [{spot: {...sized(desk.caseBox, 0, 1.17), about: 'trainui-xl'}, box: desk.caseBox, object: desk.board},
            {spot: {middle: desk.epaper.getWorldPosition(new T.Vector3()), close: MINI_CLOSE, pitch: .1, about: 'trainui-mini'}, box: new T.Box3().setFromObject(desk.caseMesh), object: desk.mini}];
        pair = sized(desk.caseBox.clone().union(pieces[1].box), .05);
        document.getElementById('dimensions').textContent = desk.box.getSize(new T.Vector3()).toArray().map(n => Math.round(n * 1000)).join(' × ') + ' mm';
    } else {
        pieces = ids.map(id => { const box = ownBox(desk.props[id]); return {spot: {...sized(box, .55, 1.6), about: id === 'motion-module' ? 'motionmodule' : id}, box, object: desk.props[id]}; });
        pair = sized(pieces.reduce((all, p) => all.union(p.box), new T.Box3()), .5, 1.25);
        document.getElementById('dimensions').textContent = desk.props[entry.id].userData.size.toArray().map(n => Math.round(n * 1000)).join(' × ') + ' mm';
    }
    };
    about(entry);
    const whole = {middle: new T.Vector3(), eye: new T.Vector3()};
    // The desk view as fitted (`overview`) and how far along the desk it is panned.
    const wholeBase = {target: new T.Vector3(), eye: new T.Vector3(), span: 0};
    let wholePan = 0, edgePush = 0;
    // It pans across exactly what the full-width view shows (`span` either way of the middle), its left end
    // that view's left edge and its right end that view's right edge, by the door; never into the bamboo's leaves.
    const panRange = () => {
        let low = -wholeBase.span;
        const high = wholeBase.span, dz = wholeBase.eye.z - PLANT.z;
        if (wholeBase.eye.y < PLANT.top) low = Math.max(low, PLANT.x + Math.sqrt(Math.max(0, (PLANT.clear + .03) ** 2 - dz * dz)) - wholeBase.eye.x);
        return [Math.min(low, high), high];
    };
    const panWhole = by => {
        const [low, high] = wholeBase.span ? panRange() : [0, 0];
        wholePan = T.MathUtils.clamp(wholePan + by, Math.min(low, 0), Math.max(high, 0));
        whole.middle.copy(wholeBase.target).x += wholePan; whole.eye.copy(wholeBase.eye).x += wholePan;
    };
    // The garage's view the same: fitted (`theGarage.view`), panned along its wall where the view is narrow.
    const garageBase = {middle: new T.Vector3(), eye: new T.Vector3(), span: 0};
    let garagePan = 0;
    const panGarage = by => {
        garagePan = T.MathUtils.clamp(garagePan + by, -garageBase.span, garageBase.span);
        garageView.middle.copy(garageBase.middle).x += garagePan; garageView.eye.copy(garageBase.eye).x += garagePan;
    };
    const fitGarage = v => { garageBase.middle.copy(v.middle); garageBase.eye.copy(v.eye); garageBase.span = v.span || 0; panGarage(0); };
    // What a sideways drag or the pointer held at an edge pans, if anything: the whole desk or the whole garage.
    const panner = () => trip || hop ? null : spot === whole && wholeBase.span ? panWhole : inGarage && !field && spot === garageView && garageBase.span ? panGarage : null;
    const middle = new T.Vector3(), eye = new T.Vector3();
    let yaw = 0, yawTarget = 0, roomDirty = true;
    let fullRatio = 1, resolution = 1, slowFrames = 0, fastFrames = 0;
    // Change only the drawing buffer. Reframing the camera would reset the tour.
    function paceRoom(elapsed, movingView) {
        if (elapsed > 250 || backdrop) { slowFrames = fastFrames = 0; return; }
        slowFrames = elapsed > 1000 / 24 ? slowFrames + 1 : 0;
        fastFrames = elapsed < 1000 / 28 ? fastFrames + 1 : 0;
        const next = !movingView ? 1 : slowFrames >= 5 ? Math.max(.6, resolution - .2)
            : fastFrames >= 90 ? Math.min(1, resolution + .2) : resolution;
        if (next === resolution) return;
        resolution = next;
        slowFrames = fastFrames = 0;
        gl.setPixelRatio(fullRatio * resolution);
        roomDirty = true;
    }
    function resize() {
        const {width, height} = stage.getBoundingClientRect();
        if (width < 1 || height < 1) return;
        roomDirty = true;
        // Use spare samples on low-DPI screens and small phones while retaining
        // the room's original upper bounds on the size of the drawing buffer.
        const budget = LITE ? 1600 * 1000 : 2880 * 1800;
        const density = LITE ? Math.min(devicePixelRatio, 2) : Math.max(devicePixelRatio, 1.15);
        fullRatio = Math.min(density, Math.sqrt(budget / Math.max(1, width * height)));
        const ratio = fullRatio * resolution;
        if (ratio !== gl.getPixelRatio()) gl.setPixelRatio(ratio);
        gl.setSize(width, height, false);
        // Framed in what a card beside it leaves free (debrief.js), the view going on under the card.
        const free = cards.free(width, height);
        if (field) {
            const orbit = field.orbit;
            if (orbit?.moved) field.savedView = {
                target: orbit.target.clone(), direction: eye.clone().sub(middle).normalize(),
                zoom: orbit.getDistance() / orbit.maxDistance
            };
            endInspection();
            field.settledAt = 0;
        }
        camera.aspect = free.width / free.height;
        // A tall phone widens its view so the board still fits across it.
        camera.fov = camera.aspect < .62 ? T.MathUtils.radToDeg(2 * Math.atan(Math.tan(T.MathUtils.degToRad(25)) * .62 / camera.aspect)) : 50;
        cards.offset(camera, width, height);
        camera.updateProjectionMatrix();
        // Far enough back that each fits, with a margin, whatever the shape of the view.
        const reach = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
        for (const s of [pair, ...pieces.map(p => p.spot)]) if (s.size)
            s.close = s.margin * Math.max(s.size.y / 2 / reach, Math.max(s.size.x, s.size.z) / 2 / (reach * camera.aspect)) + s.size.z / 2;
        const {target, eye: from, span} = overview(camera);
        Object.assign(wholeBase, {target, eye: from, span});
        panWhole(0);
        if (theGarage) { fitGarage(theGarage.view(camera)); if (field) theGarage.place(field.seat); }
        if (theGarage && spot?.peek === 'zerog-hydra') {
            const printer = theGarage.items.find(item => item.print);
            if (printer) Object.assign(spot, printCard ? printView(printer) : robots.closeUp(printer, camera));
        }
        if (field?.done && !field.leaving) {
            cards.shown(1);
            showStation(spot.station);
        }
    }
    resize();
    new ResizeObserver(resize).observe(stage);
    // It opens on the whole desk and closes in on the pieces together.
    middle.copy(whole.middle); eye.copy(whole.eye);
    const detailTarget = new T.Vector3();
    let detail = 0;
    // The XL case opens along the wall normal. Its outer trim and panel
    // travel with the faceplate, the Pi with the middle plate.
    const xlGap = .148;
    let splitXL, caseTravel = 0, caseGoal = 0, movingXL = false;
    function resetXL() {
        desk.revealPi(0);
        splitXL?.(0, 0);
        caseTravel = caseGoal = 0;
        movingXL = false;
    }
    let trip = null, hop = null, slid = null, deskCard = null, deskTurn = 0, modulesBoth = null;
    const veil = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({color: 0x000000, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, fog: false}));
    // (Drawn last, over everything; the module and its bench are drawn again on top of it, `LIFTED`.)
    veil.material.depthTest = false;
    Object.assign(veil, {renderOrder: 1000, frustumCulled: false, visible: false, far: 1}); scene.add(veil);
    const CARDED = ['glowlings', 'digital-camera', 'trainui-xl', 'trainui-mini', 'motionmodule', 'motion-module-mini'];
    // Sent to the desk (`at=desk`) it stays on the whole of it; otherwise (from its card, or from the
    // desk) it closes in on the pieces together where they stand, and a click looks at one alone.
    spot = (new URL(location.href).searchParams.get('at') === 'desk' || new URL(location.href).searchParams.has('floor')) ? whole : pair;
    // Opened for a swerve, it closes in on that pod where it lies, as a first click on it would.
    const peeked = peekAt && spot !== whole && desk.pick.find(p => p.id === peekAt);
    if (peeked) { camera.position.copy(whole.eye); const f = flight(peeked, camera); spot = {middle: f.target, eye: f.eye, peek: peekAt, about: f.about}; }
    // Off to another viewer of this room: it becomes that viewer where the view is, as the page it
    // would have loaded (`open`) would, closing in on that viewer's pieces together.
    const switchTo = id => {
        const url = new URL(location.href), from = url.searchParams.get('model');
        url.searchParams.set('model', id); for (const key of ['part', 'at', 'floor']) url.searchParams.delete(key);
        if (from) url.searchParams.set('from', from);
        history.replaceState(null, '', url);
        about(words.models.find(m => m.id === id)); resize();
        window.cadEntry?.(entry);
        spot = pair; yawTarget = 0; told = undefined;
    };
    // X and Escape return a project to its own room. From the garage overview
    // they go through the door, leaving the site exit for the desk.
    // Keep each reading position for this visit to the room. Two Kiwi chassis share
    // a write-up but their demonstrations are different, so key them by model.
    const bookmarks = new Map();
    const podKey = lift => lift.project || lift.id;
    const start = spot;
    window.cadBack = () => {
        const photo = (trip?.frame?.contentDocument || document).querySelector('dialog.project-original[open]');
        if (photo) { photo.close(); return true; }
        if (field && (fading || turning || field.arriving)) { field.exitRequested = true; return true; }
        if (fading && !field) { cancelEntry = true; return true; }
        if (sink?.down) { sink = null; spot = whole; return true; }
        if (passing || fading || sink || turning) return true;
        if (inGarage && spot === garageView && !field) {
            fromGarage();
            return true;
        }
        const home = inGarage ? garageView : whole;
        // A pinch in (`closer`) is let go first.
        if (closer !== 1 && !trip && !field) { closer = 1; return true; }
        // From the field, back to the desk or the shelf.
        if (field) { fromField(); return true; }
        if (trip) {
            if (!(trip.shownAt || trip.held) || trip.back) return true;
            // Set down, and the view goes all the way back out with it: in a project or out on the whole desk, nothing between.
            trip.close?.(); trip.put?.(); showTip(null);
            if (!inGarage) { hop = null; spot = whole; yawTarget = 0; }
            return true;
        } else if (!inGarage && (spot === whole && !hop || spot === start)) return false;
        // Leaving the garage's printer, the print held out (or on its way) is chucked (hydra-print.js).
        if (inGarage) for (const item of theGarage.items) item.print?.leave();
        hop = null; spot = home; yawTarget = 0; outline(null); return true;
    };
    // Turned round the boards, the view goes no further than the bamboo: it never passes into its leaves.
    const turnedTo = (yaw, s) => new T.Vector3(Math.sin(yaw) * Math.cos(s.pitch), Math.sin(s.pitch), Math.cos(yaw) * Math.cos(s.pitch)).multiplyScalar(s.close).add(s.middle);
    const clearOfPlant = p => p.y > PLANT.top || Math.hypot(p.x - PLANT.x, p.z - PLANT.z) > PLANT.clear;
    const turn = by => {
        // On the whole desk a sideways drag pans along it, where the view is too narrow to show all of it.
        const pan = panner();
        if (pan) {
            const reach = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
            pan(by / .004 * 2 * spot.eye.distanceTo(spot.middle) * reach * camera.aspect / Math.max(1, canvas.clientWidth));
            return;
        }
        if (spot !== pair) return;
        const want = T.MathUtils.clamp(yawTarget + by, -TURN, TURN);
        if (Math.abs(want) < Math.abs(yawTarget) || clearOfPlant(turnedTo(want, spot))) yawTarget = want;
    };
    // Before the first highlighted sentence, orbit a stationary chassis. Keep
    // the controls on a separate camera so room transitions own the real one.
    function inspectRobot() {
        const {item} = field, {bounds, hand} = item.floor.state;
        const box = bounds.clone().applyMatrix4(hand.rig.matrixWorld);
        // Ray.intersectBox returns the *exit* point only from strictly inside.
        const focus = box.clone().expandByScalar(-.001);
        const lens = camera.clone(), orbit = field.orbit = new OrbitControls(lens, canvas);
        lens.position.copy(spot.eye);
        orbit.target.copy(spot.middle);
        orbit.cursor.copy(spot.middle);
        orbit.maxDistance = orbit.getDistance();
        orbit.minDistance = orbit.maxDistance * .23;
        orbit.maxTargetRadius = box.getSize(new T.Vector3()).length() * .45;
        orbit.minPolarAngle = .04;
        orbit.maxPolarAngle = Math.PI / 2 - .055;
        orbit.rotateSpeed = .72;
        orbit.zoomSpeed = 1.45;
        orbit.update();
        orbit.saveState();
        canvas.dataset.robotView = 'free';
        const direction = new T.Vector3(), surface = new T.Vector3(), sight = new T.Ray();
        orbit.addEventListener('change', () => {
            // Keep the target in the chassis and the lens outside it, even
            // looking along a diagonal at full zoom. Never cross the floor.
            const distance = orbit.getDistance();
            direction.subVectors(lens.position, orbit.target).normalize();
            focus.clampPoint(orbit.target, orbit.target);
            lens.position.copy(orbit.target).addScaledVector(direction, distance);
            sight.set(orbit.target, direction).intersectBox(box, surface);
            spot.middle.copy(orbit.target);
            spot.eye.copy(orbit.target).addScaledVector(direction, Math.max(distance, surface.distanceTo(orbit.target) + .05));
            middle.copy(spot.middle); eye.copy(spot.eye);
            canvas.dataset.robotView = distance < orbit.maxDistance - .0001 ? 'near' : 'free';
            orbit.moved = true;
        });
        if (field.savedView) {
            const {target, direction, zoom} = field.savedView;
            field.savedView = null;
            orbit.target.copy(target);
            lens.position.copy(target).addScaledVector(direction, orbit.maxDistance * zoom);
            orbit.update();
        }
    }
    function endInspection() {
        if (!field?.orbit) return;
        field.orbit.dispose();
        field.orbit = null;
        canvas.style.removeProperty('touch-action');
        canvas.style.cursor = '';
        delete canvas.dataset.robotView;
        drag = downAt = grabbed = aimLamp = null;
    }
    // Interpolate the heading around the robot, never through it, when the
    // walkthrough takes the camera back after a manual look.
    function resumeTour(view, time) {
        if (field.orbit?.moved && !still)
            field.returnFrom = {time, target: middle.clone(), angle: new T.Spherical().setFromVector3(eye.clone().sub(middle))};
        endInspection();
        const from = field.returnFrom;
        if (!from) return;
        const k = T.MathUtils.smoothstep(time - from.time, 0, 330);
        if (k === 1) { field.returnFrom = null; return; }
        const to = new T.Spherical().setFromVector3(view.eye.sub(view.middle)), delta = to.theta - from.angle.theta;
        view.middle.lerp(from.target, 1 - k);
        view.eye.setFromSphericalCoords(T.MathUtils.lerp(from.angle.radius, to.radius, k),
            T.MathUtils.lerp(from.angle.phi, to.phi, k), from.angle.theta + Math.atan2(Math.sin(delta), Math.cos(delta)) * k).add(view.middle);
    }
    let drag = null, downAt = null, aimLamp = null;
    canvas.addEventListener('dblclick', () => {
        if (!field?.orbit) return;
        field.orbit.reset();
        robots.rest(field.item);
    });
    canvas.addEventListener('pointerdown', event => {
        edgePush = 0;
        // (A second finger is a pinch: it never moves where the drag counts from.)
        if (event.isPrimary) { drag = event.clientX; downAt = [event.clientX, event.clientY]; }
        // A press on a wheel or swerve pod of the robot in hand takes hold of it, to work it.
        const robot = event.button === 0 && event.isPrimary && !event.shiftKey && !event.ctrlKey && !event.metaKey && inHand();
        aimAt(event);
        if (event.isPrimary && !event.button && spot === whole && !trip && !passing) aimLamp = lamp.grab?.(ray);
        const wheel = robot && robots.wheelAt(robot, ray);
        grabbed = wheel && grabber(canvas, camera, wheel.hand, wheel.piece, wheel.point);
        // Let the orbit controls track both fingers for a pinch, even when
        // the first finger started on a wheel.
        if (field?.orbit) field.orbit.enableRotate = !grabbed;
        try { canvas.setPointerCapture(event.pointerId); } catch {} canvas.focus();
    }); // capture throws for a pointer already gone
    canvas.addEventListener('pointercancel', () => { drag = downAt = grabbed = aimLamp = null; edgePush = 0; });
    // A second finger, or the capture lost (the window left mid-drag), never carries the drag on from where it was.
    canvas.addEventListener('lostpointercapture', () => { drag = null; edgePush = 0; });
    canvas.addEventListener('pointerleave', () => { edgePush = 0; });
    const ray = new T.Raycaster(), at = new T.Vector2();
    const aimAt = event => {
        const r = canvas.getBoundingClientRect();
        ray.setFromCamera(at.set((event.clientX - r.left) / r.width * 2 - 1, -((event.clientY - r.top) / r.height * 2 - 1)), camera);
    };
    const own = () => picked(ray, pieces.map((p, i) => ({box: p.box, object: p.object, i})));
    // The desk's projects by their boxes, the robots on the floor by their own parts: whichever is nearer.
    // The whole desk, or closed in a first time (the pieces together, a project looked at).
    const first = () => spot === whole || spot === pair || !!spot.peek;
    // The printer looked at: its card down the right, and the view from the chest's front left corner at its
    // left edge to past the dryer, framed in what the card leaves free (`resize` has set the aspect for it).
    const printView = item => {
        const box = item.box.clone().expandByPoint(theGarage.chestCorner), middle = box.getCenter(new T.Vector3()), size = box.getSize(new T.Vector3());
        const reach = Math.tan(T.MathUtils.degToRad(camera.fov / 2)), away = Math.max(size.x / 2 / (reach * camera.aspect), size.y / 2 / reach) + size.z / 2;
        return {middle, eye: new T.Vector3(0, .3, 1).normalize().multiplyScalar(away).add(middle), peek: item.id, about: item.about};
    };
    const showPrinting = async item => { printCard = item; await cards.model(item.about); if (printCard === item && spot.peek === item.id) spot = printView(item); };
    // In the garage, what the pointer is on: the printer only on its own parts (not the dryer beside it,
    // nor the air in its box), and nothing at all while its print is out of it or on its way (`held`).
    const onPrinter = item => ray.intersectObject(item.object, true).some(h => { for (let o = h.object; o; o = o.parent) if (o === item.print.dryer) return false; return true; });
    const garageHit = () => {
        const all = [...theGarage.items, {back: true, box: theGarage.door.box}], hit = picked(ray, all);
        return hit?.print && !onPrinter(hit) ? picked(ray, all.filter(item => item !== hit)) : hit || throughFrame(theGarage.items);
    };
    const printOut = () => inGarage && theGarage.items.find(item => ['opening', 'bringing', 'closing', 'showing'].includes(item.print?.state));
    // A hidden toy only answers on its visible surface. The camera in front of the
    // ball and the printer below the duck still get their ordinary clicks.
    const toyHit = () => {
        const toy = inGarage ? theGarage.duck : ball;
        if (!toy || trip || !ray.ray.intersectsBox(toy.box) || printOut()) return null;
        return picked(ray, [toy, ...(inGarage ? theGarage.items : desk.pick)]) === toy ? toy : null;
    };
    // A project under the pointer named by it, and what a click does: look closer, or, looked at already, set it going.
    // (Its area all of what goes by that name: Star and its stand are picked apart, with air between them.)
    const areaOf = (about, box) => desk.pick.filter(p => (p.about || p.id) === about && p.box).reduce((all, p) => {
        all.union(p.box);
        for (const hit of [p.hit].flat()) if (hit?.isObject3D) all.expandByObject(hit);
        return all;
    }, box ? box.clone() : new T.Box3());
    const tipOver = (about, id, event, area, hint) => showTip(window.cadName?.(about), event, hint ?? (spot.about === about || (id && spot.peek === id) ? (pieces.some(p => p.spot === spot) ? '' : SANDBOX.includes(id) ? words.hoverBench : words.hoverRun) : words.hoverLook), areaOf(about, area));
    // Closed in a first time, another project is gone to by way of the whole desk: out quickly, in
    // not quite as quickly (`hop`, worked in frame()). A click mid-way only changes where it ends.
    // One standing beside it (on the same surface, within 0.6 m) is slid across to instead (`slid`),
    // straight to its own first look, never out.
    const beside = (a, b) => a.peek && b.peek && a.middle && b.middle && Math.abs(a.middle.y - b.middle.y) < .3 && Math.hypot(a.middle.x - b.middle.x, a.middle.z - b.middle.z) < .6;
    const go = next => {
        if (hop && !hop.in) hop.to = next;
        else if (spot === whole || still) spot = next;
        else if (beside(spot, next)) spot = slid = next;
        else { hop = {to: next}; spot = whole; }
        yawTarget = 0;
    };
    const plugUnder = () => desk.plugs.find(p => spot.about === p.id && !trip && ray.intersectObject(p.lead, true).length);
    // An open frame has empty space through its center. If no geometry was
    // hit, accept that space inside the chassis, away from adjacent robots.
    const throughFrame = items => {
        let nearest = Infinity, result = null;
        for (const item of items) {
            if (!item.floor) continue;
            const size = item.box.getSize(new T.Vector3());
            const inner = item.box.clone().expandByVector(size.multiplyScalar(-.18));
            const point = ray.ray.intersectBox(inner, new T.Vector3());
            if (!point) continue;
            const distance = point.distanceTo(ray.ray.origin);
            if (distance < nearest) { nearest = distance; result = item; }
        }
        return result;
    };
    const pickAny = () => {
        const box = picked(ray, desk.pick), robot = robots.hit(ray, floor);
        if (!box || !robot) return box || robot?.item || throughFrame(floor);
        return picked.distance < robot.distance ? box : robot.item;
    };
    canvas.addEventListener('pointermove', event => {
        // A mouse held in the outer tenth of either side pans the desk view that way, faster the nearer the edge.
        // A press let go off the page (its pointerup lost) ends the drag here, not on the next press.
        if (event.pointerType === 'mouse' && !event.buttons && drag !== null) drag = downAt = grabbed = aimLamp = null;
        // (Only with no button held, and only over the canvas: a drag carried off the page pans by the drag alone.)
        if (event.pointerType === 'mouse') {
            const r = canvas.getBoundingClientRect(), u = (event.clientX - r.left) / r.width;
            edgePush = event.buttons || u < 0 || u > 1 ? 0 : u < .1 ? -(1 - u / .1) : u > .9 ? (u - .9) / .1 : 0;
        }
        if (aimLamp) { aimAt(event); aimLamp(ray); canvas.style.cursor = 'grabbing'; showTip(null); return; }
        if (grabbed && drag !== null) { grabbed(event.clientX - downAt[0], event.clientY - downAt[1]); canvas.style.cursor = 'grabbing'; return; }
        // The garage printer's finished print, held out, turned in the hand by a drag (hydra-print.js).
        if (drag !== null && inGarage && theGarage.items.some(item => item.print?.turnBy(event.movementX, event.movementY))) { canvas.style.cursor = 'grabbing'; return; }
        if (drag !== null) { turn((drag - event.clientX) * .004); drag = event.clientX; return; }
        aimAt(event);
        tipOff(event);
        if (trip) { outline(null); showTip(null); return; }
        if (passing) { canvas.style.cursor = ''; outline(null); return; }
        if (field) { canvas.style.cursor = field.orbit ? 'grab' : ''; return; }
        if (toyHit()) { canvas.style.cursor = 'pointer'; outline(null); showTip(null); return; }
        // In the garage: a robot under the pointer outlined, the doorway back labelled.
        if (inGarage) {
            if (printOut()) { canvas.style.cursor = ''; outline(null); return; }
            const over = garageHit();
            canvas.style.cursor = over ? 'pointer' : '';
            outline(over?.back ? theGarage.door.casing : over && spot.peek !== over.id ? over.object : null);
            if (over?.back) showTip(words.garageBack, event);
            else if (over) tipOver(over.about || over.id, over.id, event, over.box, over.floor && words.hoverField);
            return;
        }
        if (spot === whole && lamp.over?.(ray)) {
            canvas.style.cursor = 'grab'; outline(null); showTip('Desk lamp', event, 'Drag the shade to move the light'); return;
        }
        const plug = plugUnder();
        if (plug) { canvas.style.cursor = 'pointer'; outline(null); showTip(plug.plugged ? words.hoverUnplug : words.hoverPlug, event); return; }
        const over = own() || (first() && pickAny());
        // The door to the garage, labelled where the pointer is; the laptop, to look at its slides.
        if (!over && first() && ray.ray.intersectsBox(door.box)) { canvas.style.cursor = 'pointer'; outline(door.casing); showTip(words.garageDoor, event); return; }
        if (!over && !spot.laptop && ray.ray.intersectsBox(laptopBox())) { canvas.style.cursor = 'pointer'; outline(first() ? laptop : null); return; }
        // A picture on the wall low enough to be looked at, outlined.
        const pic = !over && first() && picked(ray, pickable());
        if (pic) { canvas.style.cursor = 'pointer'; outline(spot.pic === pic ? null : pic.object); return; }
        canvas.style.cursor = over ? 'pointer' : '';
        if (over) { const about = over.i !== undefined ? pieces[over.i].spot.about : over.about || over.id; tipOver(about, over.id, event, over.box, over.floor && words.hoverField); }
        // On the whole desk and closed in a first time, what the pointer is over is outlined as well;
        // closed in on one alone, nothing is.
        outline(first() ? over?.object : null);
    });
    canvas.addEventListener('pointerleave', () => { outline(null); showTip(null); });
    handleModule(canvas, camera, () => desk.pick, () => trip ? null : spot.peek, item => { if (!trip) trip = flight(item, camera, true); });
    // A click on something on the desk or the floor (or its project's button on another card, `cadOpenProject`): looked
    // at first, then lifted, opened or driven.
    const openThing = other => {
        if (trip) return;
        if (other.floor) { toField(other); return; }
        const at = hop && !hop.in ? hop.to : spot, bench = SANDBOX.includes(other.id), held = HELD.includes(other.id) || bench;
        // A swerve pod, a MotionModule, the camera and Star are picked up at the first click and brought to you
        // (Aloe: "Because you're picking it up and bringing it to you"); the rest are looked at first.
        // Its first look is the one a click on it from the whole desk gives, wherever the view is now:
        // aimed from where the view stood on the way here, it came in at a slant and was put right after.
        if (!held && !isPod(other.id) && visitFirst(other.id) && at.about !== (other.about || other.id)) { const f = flight(other, {position: whole.eye, fov: camera.fov, aspect: camera.aspect}); go({middle: f.target, eye: f.eye, peek: other.id, about: f.about}); outline(null); }
        else if (hop && !hop.in && !held && !isPod(other.id)) return;
        // A pod flies up from where it lies into its viewer before the view, wherever the view stands, the room dimmed behind.
        else if (isPod(other.id)) { hop = null; trip = flight(other, camera, true); outline(null); }
        // A second click moves into TrainUI's room.
        else if (ROOMS.includes(other.id) && !bench) trip = flight(other, camera, true);
        else if (held) {
            // The camera, Star and the MotionModules rise to the view at the first click: the view goes to their first look
            // (`LOOK_MS`), and they rise toward it from there. Set down, that first look is where it stays.
            const f = flight(other, {position: whole.eye, fov: camera.fov, aspect: camera.aspect}), away = spot.about !== f.about;
            hop = null; yawTarget = 0;
            spot = {middle: f.target, eye: f.eye, peek: other.id, about: f.about};
            trip = flight(other, {position: f.eye}, true);
            if (away && !still) trip.start += LOOK_MS;
            outline(null);
            if (bench) lift(other); else hold(other);
        }
    };
    // A MotionModule lifts on to its bench (`SANDBOX`), what is wired to it on the mat coming up with it;
    // set down, what was plugged in on the bench is laid on the mat and wired (`rewire`). Nothing leaves the room.
    const lift = other => {
        const model = other.object;
        // What it plugs in there is laid on the desk clear of everything else on it: the projects on the desk, the
        // laptop, and what lies round the other module.
        const avoidFor = model => {
            const avoid = [laptopBox()];
            for (const p of desk.pick) if (p.object !== model && p.box.min.y < DESK_TOP + .1) avoid.push(p.box);
            for (const id of ['motion-module', 'motion-module-mini']) if (desk.props[id] && desk.props[id] !== model) desk.props[id].traverse(node => { if (node.userData.loose) avoid.push(new T.Box3().setFromObject(node)); });
            return avoid;
        };
        const bench = trip;
        Object.assign(trip, {words, avoid: avoidFor(model), deskSize: DESK});
        // The other MotionModule rises with it, to be held up beside it (`startPair`).
        const mate = desk.pick.find(p => SANDBOX.includes(p.id) && p.object !== model);
        if (mate) {
            const m = mate.object, home = {p: m.position.clone(), q: m.quaternion.clone()}, carry = trip.carry;
            trip.mate = {holder: m, about: mate.about || mate.id, home, avoid: avoidFor(m)};
            trip.carry = t => { carry(t); m.position.copy(home.p).addScaledVector(trip.rise, t * t * (3 - 2 * t)); m.updateMatrixWorld(true); };
        }
        trip.restore = () => { for (const mod of bench.mods || [{holder: model, bench: bench.bench}]) { mod.bench?.close(); rewire(mod.holder); } };
    };
    const hold = other => {
        Object.assign(trip, {gl, scene, plugs: desk.plugs, tip: (key, event) => showTip(key && window.cadName?.(other.about || other.id), event, key && words[key])});
        // Plugged in, its plug slides out of its socket first (as a click on the lead pulls it), and only then
        // does it rise; its lead is left on the desk, hidden while it is held and back as it is set down.
        const plug = desk.plugs.find(p => p.id === other.id), shown = [plug?.lead, plug?.cable].filter(Boolean);
        const due = !!(plug?.plugged || plug?.wait);
        if (plug?.plugged) { plug.toggle(true); trip.start += PLUG_MS; }
        const hide = setTimeout(() => { for (const o of shown) o.visible = false; }, trip.start - performance.now());
        trip.restore = () => {
            clearTimeout(hide);
            for (const o of shown) o.visible = true;
            // Set back down it sits off its lead a moment, then the plug slides in (and Star charges).
            // (`wait` stays set until it has plugged in: lifted again first, it is still due to.)
            if (!due) return;
            plug.unplug(); clearTimeout(plug.wait);
            plug.wait = setTimeout(() => { if (!plug.lead.visible) return; plug.wait = 0; if (!plug.plugged) plug.toggle(); }, 700);
        };
    };
    // A card's button for a related project (debrief.js): the view goes to that project, as a click on it would;
    // asked first (`ask`) whether the room has it at all. Nothing while something is held or the view is mid-way.
    window.cadOpenProject = (id, ask) => {
        if (id === 'kiwi-v1' && field?.item.id === 'kiwi-v2') {
            const robot = theGarage.items.find(item => item.id === id);
            if (!robot) return false;
            if (!ask) toField(robot, field);
            return true;
        }
        // A lifted pod owns an iframe. Let it land before moving the robot to
        // the field, so the desk never has two models in transit at once.
        if (id === 'kiwi-swerve-drivetrain' && trip?.id === 'kiwi-pod') {
            const kiwi = floor.find(item => item.id === 'kiwi-v2');
            if (!kiwi || !trip.shownAt) return false;
            if (!ask && !trip.back) {
                trip.nextRobot = kiwi;
                window.cadBack();
            }
            return true;
        }
        const piece = pieces.find(p => projectOf({about: p.spot.about}) === id);
        const thing = !piece && [...desk.pick, ...floor].find(o => projectOf(o) === id);
        if (ask || !(piece || thing)) return !!(piece || thing);
        if (inGarage || field || passing || fading || sink || trip) return false;
        if (thing) { openThing(thing); return true; }
        if (spot.peek) go(piece.spot); else if (hop && !hop.in) hop.to = piece.spot; else spot = piece.spot;
        yawTarget = 0; outline(null); return true;
    };
    canvas.addEventListener('pointerup', event => {
        drag = null; showTip(null);
        if (aimLamp) { aimLamp = downAt = null; canvas.style.cursor = ''; return; }
        grabbed = null;
        if (!downAt || Math.hypot(event.clientX - downAt[0], event.clientY - downAt[1]) > 6) return;
        aimAt(event);
        // Driving it, a click on the Swechanum rolls it over to its other drivetrain.
        if (field) {
            // Driving, a click on the laptop looks at its screen close, a second back over it to the field.
            const display = theGarage.laptop.userData.display.mesh;
            if (field.done && field.zoom && (spot.station || ray.intersectObject(display).length)) { showStation(!spot.station); return; }
            // (Only the X or Escape leave the field: a click off the robot does nothing.)
            if (field.done && robots.hit(ray, [field.item])) flipDrive();
            return;
        }
        if (passing || fading || sink || turning) return;
        const toy = toyHit();
        if (toy && event.button === 0) { toy.press(still); return; }
        // A shelf robot goes to the field. The printer: one click looks at it and brings its card (the frame
        // loop, `printCard`), the next prints.
        if (inGarage) {
            // The finished print held out in front of the printer: any click chucks it.
            // The print out of the printer: any click chucks it (on its way out, once it is out); nothing else answers.
            const out = printOut();
            if (out) { out.print.leave(); return; }
            const hit = garageHit();
            if (hit?.back) fromGarage();
            else if (hit?.floor) toField(hit);
            else if (hit?.print && spot.peek === hit.id) hit.print.press();
            else if (hit) { spot = {...robots.closeUp(hit, camera), peek: hit.id, about: hit.about}; outline(null); }
            else if (eye.distanceTo(goal) < .005) spot = garageView;
            return;
        }
        // The Star's or the camera's lead, its project looked at: pulled out, or pushed back in.
        const plug = plugUnder();
        if (plug) { plug.toggle(); return; }
        const mine = own();
        if (!mine && first() && ray.ray.intersectsBox(door.box) && !pickAny()) { toGarage(); return; }
        // Looked at, a click on its screen goes on to the next slide (after the last, the first again).
        if (!mine && ray.ray.intersectsBox(laptopBox()) && !(first() && pickAny())) { if (!spot.laptop) lookAtLaptop(); else if (ray.intersectObject(slides.screen).length) slides.step(1); return; }
        const pic = !mine && first() && !pickAny() && picked(ray, pickable());
        if (pic) { if (spot.pic !== pic) lookAtPicture(pic); return; }
        // From the whole desk a first click closes in on the pieces together, a second on one alone; TrainUI's
        // XL and Mini are gone to alone at once, their card beside them.
        if (mine) {
            const to = entry.id === 'trainui-xl' || (spot !== whole && !spot.peek) ? pieces[mine.i].spot : pair;
            if (spot.peek) go(to);
            else if (hop && !hop.in) hop.to = to;
            else spot = to;
            yawTarget = 0; outline(null); return;
        }
        const other = first() ? pickAny() : robots.hit(ray, floor)?.item || throughFrame(floor);
        if (other) { openThing(other); return; }
        // A click off everything steps back out to the whole desk. What is worked by hand (a swerve pod's wheel and steering, a robot
        // on the floor) is left only by the X or Escape, so a missed click does not throw it away. While the
        // view still glides what was under the pointer has moved, so a click that misses then is not one off
        // everything. (Something on its way up or down to be held is left to finish first.)
        if (spot !== whole && !trip && !isPod(spot.peek) && eye.distanceTo(goal) < .005) { spot = whole; yawTarget = 0; }
    });
    canvas.addEventListener('keydown', event => {
        // Escape steps back as the X does; from the first view it is left for the page to close the viewer.
        if (event.key === 'Escape') { if (window.cadBack()) event.preventDefault(); return; }
        if (spot.laptop) return;
        const by = {ArrowLeft: -.1, a: -.1, ArrowRight: .1, d: .1}[event.key];
        if (by === undefined) return;
        event.preventDefault(); turn(by);
    });
    // Looking at the laptop, the arrow keys and A and D go back and on through its slides, wherever the
    // page's focus is (its arrow buttons take it from the canvas), but not while typing in a field.
    addEventListener('keydown', event => {
        if (!spot.laptop || !canvas.isConnected || event.metaKey || event.ctrlKey || event.altKey || event.target.closest?.('input, textarea, [contenteditable]')) return;
        const slide = {ArrowLeft: -1, a: -1, A: -1, ArrowRight: 1, d: 1, D: 1}[event.key];
        if (slide) { event.preventDefault(); slides.step(slide); }
    });

    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const goal = new T.Vector3(), eyeSpeed = new T.Vector3(), middleSpeed = new T.Vector3(), off = new T.Vector3(), push = new T.Vector3();
    // The view glides on a critically damped spring (exact step): it sets off from rest, never
    // overshoots, and a new click mid-way carries its speed on. A lerp per frame jumped at the start.
    const glide = (at, speed, to, w, dt) => {
        if (still) { at.copy(to); speed.set(0, 0, 0); return; }
        const fade = Math.exp(-w * dt);
        off.subVectors(at, to); push.copy(off).multiplyScalar(w).add(speed).multiplyScalar(dt);
        at.copy(to).add(off.add(push).multiplyScalar(fade));
        speed.addScaledVector(push, -w).multiplyScalar(fade);
    };
    // To the field and back: the view dips out, the robot changes scenes under it, and the view comes
    // back in on the other place (they are not in one space to glide between).
    const dip = async swap => {
        fading = true;
        canvas.style.transition = 'opacity .22s ease'; canvas.style.opacity = '0';
        await new Promise(done => setTimeout(done, still ? 0 : 230));
        swap();
        middle.copy(spot.middle); eye.copy(spot.eye); goal.copy(eye); middleSpeed.set(0, 0, 0); eyeSpeed.set(0, 0, 0);
        requestAnimationFrame(() => { canvas.style.opacity = '1'; fading = false; });
    };
    // To the field and back the view sinks: down through the room's floor, and in from above down onto
    // the field; back, up out of the field and up through the room's floor to where it was. The two
    // places are not in one space, so the scene changes where the view passes through a floor, the
    // spring's speed carried across (`sink`, in `frame`).
    const DOWN = new T.Vector3(0, -3, 0), SKY = 2.2;
    let sink = null, cancelEntry = false;
    const shift = (to, by) => { middle.copy(to.middle).add(by); eye.copy(to.eye).add(by); };
    // The field stands in the garage behind the view on going in (garage.js `ARENA`), the driver's table
    // and laptop in front of it. A robot from the desk sinks to it through the room's floor; one from the
    // garage's shelf is put on it behind the view, and the view turns round to it.
    let turning = false;
    // From the shelf to the field: one quick swoop, the view turning half round as it rises to the driver's
    // table (`swoop`, worked in frame() over the spring), there in `ms`.
    let swoop = null;
    const swoopTo = async (to, ms) => {
        turning = true;
        const look = m => { const d = m.middle.clone().sub(m.eye); return {yaw: Math.atan2(d.x, d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)), far: d.length()}; };
        const from = look({middle, eye}), end = look(to);
        let turn = end.yaw - from.yaw;
        turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
        swoop = {start: performance.now(), ms, eye0: eye.clone(), eye1: to.eye.clone(), from, end, turn};
        spot = to;
        await wait(ms);
        swoop = null; turning = false;
    };
    const turnRound = async to => {
        turning = true;
        const look = middle.clone().sub(eye).setY(0).applyAxisAngle(UPRIGHT, Math.PI / 2);
        spot = {...to, middle: eye.clone().add(look), eye: eye.clone()};
        await wait(520);
        spot = to; turning = false;
    };
    async function toField(item, previous = null) {
        if (field !== previous || field?.leaving || fading || sink || turning || trip || passing) return;
        // A phone's light room (`LITE`) keeps a robot on the floor where it stands and looks at it there: the
        // garage and its field built on top of the room took an iPhone past what it allows a tab (measured
        // 0.95 GB for the room, 1.5 GB with the field), and iOS reloaded the page twice and gave up.
        if (LITE && !inGarage) {
            item.box ??= new T.Box3().setFromObject(item.object);
            go({...robots.closeUp(item, camera), peek: item.id, about: item.about});
            visiting = () => !trip && !field && (spot.peek === item.id || hop?.to?.peek === item.id);
            return;
        }
        cancelEntry = false; fading = true; outline(null); showTip(null); hop = null;
        const g = await garageIn().catch(error => { console.warn('No garage', error); return null; });
        try {
            if (!g || cancelEntry) return;
            await robots.settle(item, revision);
            if (cancelEntry || previous?.exitRequested) return;
            await compiled(gl, item.object, camera, g.scene);
            if (cancelEntry || previous?.exitRequested) return;
        } finally {
            fading = false;
        }
        const back = {parent: item.object.parent, p: item.object.position.clone(), q: item.object.quaternion.clone(), spot: inGarage ? garageView : whole, garage: inGarage};
        // Where the driver stands: from the shelf, where the view is now; from the desk, where the whole garage
        // is seen from. The field and table go right behind it.
        // Always at the same height, 1.8 m, which the driver's table is matched to (garage.js `ARENA.top`): the laptop's top level with the near field wall's.
        const seat = previous?.seat || (back.garage ? eye.clone() : garageView.eye.clone()).setY(1.8);
        const enter = () => {
            g.place(seat);
            g.arena.visible = true;
            g.field.add(item.object);
            robots.rest(item);
            if (deskCard) bookmarks.set(deskCard, cards.progress());
            if (deskCard === 'trainui-xl') resetXL();
            deskTurn = detail = 0;
            deskCard = printCard = null;
            cards.unscrub(); held.clear();
            const tour = robots.tour(item, words.debriefs.filter(d => d.model === item.id));
            field = {item, back, seat, tour, progress: 0, want: 0, done: false, arriving: !still};
            // Started where its whole run stays inside the walls: the middle of how far it goes, kept on the field.
            const reach = field.tour?.reach, home = new T.Vector3();
            if (reach && !reach.isEmpty()) {
                const middle = reach.getCenter(new T.Vector3()), room = robots.FIELD / 2 - .02;
                home.set(T.MathUtils.clamp(-middle.x, -room - reach.min.x, room - reach.max.x), 0, T.MathUtils.clamp(-middle.z, -room - reach.min.z, room - reach.max.z));
            }
            field.home = home;
            item.object.position.copy(home); item.object.rotation.set(0, 0, 0); item.object.updateMatrixWorld(true);
            item.box = new T.Box3().setFromObject(item.object);
            seatStation(item);
            spot = {...(tour?.(0, camera) || robots.closeUp(item, camera)), about: item.about, onField: true};
            runControls(field);
        };
        // Swap versions on the same field. X still returns to the room the
        // visitor came from, and both cards retain independent bookmarks.
        if (previous) {
            previous.leaving = true;
            bookmarks.set(previous.item.id, previous.progress);
            releaseDrive();
            return dip(() => {
                leaveField();
                enter();
                field.exitRequested = previous.exitRequested;
            });
        }
        if (still) return dip(enter);
        // From the shelf: the view turns round where it stands, onto the table and the field the robot is
        // now on, and only then goes in to its run.
        if (back.garage) {
            enter();
            const run = spot;
            // Half round and up to the table in half a second, half a second there, then in to the robot.
            await swoopTo({...run, ...driverView()}, 500);
            if (field?.item !== item || field.done) return;
            turning = true; await wait(500); turning = false;
            if (field?.item === item && !field.done) spot = run;
            return;
        }
        sink = {down: true, cross: -.05, then: () => { enter(); shift(spot, new T.Vector3(0, SKY, 0)); }};
        spot = {...spot, middle: middle.clone().add(DOWN), eye: eye.clone().add(DOWN)};
    }
    // Only a physical camera mount gets a live feed and pan controls.
    function seatStation(item) {
        station?.dispose();
        const {state} = item.floor;
        station = driverStation(theGarage.laptop.userData.display, item.id, state?.sim, !!state?.turret);
        if (station.feed) robots.mountWebcam(item, station.feed.camera);
    }
    // The driver's view: where the garage's view stands, turned round, over the table and laptop at the
    // whole field.
    const driverView = () => ({middle: theGarage.field.getWorldPosition(new T.Vector3()).setY(.05), eye: field.seat.clone(), seat: true});
    // The laptop's screen square on, filling most of the view.
    function screenView(screen) {
        const middle = new T.Box3().setFromObject(screen).getCenter(new T.Vector3());
        const facing = new T.Vector3(0, 0, 1).transformDirection(screen.matrixWorld), reach = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
        return {middle, eye: middle.clone().addScaledVector(facing, 1.2 * Math.max(.1 / reach, .155 / (reach * camera.aspect)))};
    }
    // Above the keyboard, the entire field fits above the laptop screen.
    // Stand further back when the card leaves a narrower view.
    function showStation(close) {
        // Account for the wider vertical FOV already applied on a tall phone.
        const horizontal = camera.aspect * Math.tan(T.MathUtils.degToRad(camera.fov / 2));
        const back = Math.max(0, 1.32 * Math.tan(T.MathUtils.degToRad(25)) / horizontal - 1);
        const origin = theGarage.arena.position;
        const view = close ? screenView(theGarage.laptop.userData.display.mesh) : {
            eye: origin.clone().add(new T.Vector3(0, 1.54 + .79 * back, .235 - 1.55 * back)),
            middle: origin.clone().add(new T.Vector3(0, .85, 1.07))
        };
        spot = {...spot, ...view, station: close};
        if (field.zoom) field.zoom.textContent = close ? words.driveField : words.driveLaptop;
    }
    // The panel is always drawn. Pressing a control as it comes into view
    // completes the scroll so the very first input can move the robot.
    function activateDrive(run) {
        if (run !== field || !run.ready || run.leaving) return false;
        if (!run.done) cards.seek(1);
        return run.done;
    }
    function drivePanel(run) {
        const panel = document.createElement('div');
        panel.className = 'drive-controls';
        panel.addEventListener('keydown', event => {
            if (event.key === 'Escape' && field === run && window.cadBack()) event.preventDefault();
        });
        const hint = document.createElement('p');
        hint.className = 'debrief-hint';
        const title = document.createElement('strong');
        title.textContent = words.driveTitle;
        hint.append(title, words.driveHint);
        panel.append(hint);
        if (station.feed) hint.append(' ', words.drivePanHint);
        if (run.item.id === 'swechanum') {
            run.mode = document.createElement('strong');
            run.mode.textContent = words.modeMecanum;
            hint.append(' ', run.mode, '. ', words.flipHint);
        }
        run.sticks = driveSticks(panel, words, () => activateDrive(run), !!station.feed);
        const actions = document.createElement('div');
        actions.className = 'drive-actions';
        const action = (label, perform) => {
            const button = Object.assign(document.createElement('button'), {type: 'button', textContent: label});
            button.addEventListener('click', () => { if (activateDrive(run)) perform(); });
            actions.append(button);
            return button;
        };
        if (run.item.id !== 'kiwi-v2') run.zoom = action(words.driveLaptop, () => showStation(!spot.station));
        if (run.mode) action(words.driveFlip, flipDrive);
        if (actions.childElementCount) panel.append(actions);
        return panel;
    }
    function flipDrive() {
        if (robots.flip(field.item)) field.mode.textContent = robots.mode(field.item) === 'swerve' ? words.modeSwerve : words.modeMecanum;
    }
    // The run ends at the driver's table. Scroll back up to replay it from the assembled pose.
    function driving(done) {
        endInspection();
        field.returnFrom = null;
        const {item, home, mode} = field;
        field.done = done; releaseDrive(); grabbed = null;
        robots.rest(item);
        item.object.position.copy(home); item.object.rotation.set(0, 0, 0); item.object.updateMatrixWorld(true);
        item.box.setFromObject(item.object);
        station.reset();
        station.fed = 0;
        if (field.zoom) field.zoom.textContent = words.driveLaptop;
        if (mode) mode.textContent = words.modeMecanum;
        if (done) {
            cards.highlight(null);
            field.progress = 1;
            cards.shown(1);
            showStation(false);
        }
    }
    async function runControls(run) {
        const {item, tour} = run;
        await cards.project(item.id);
        if (field !== run || run.leaving || !tour) return;
        run.panel = drivePanel(run);
        cards.extras({below: run.panel});
        cards.stops(tour.beats);
        cards.scrub(tour.ms / 1000, (_, progress) => {
            if (field !== run || run.leaving) return;
            if (run.done && progress < 1) driving(false);
            run.want = progress; run.settledAt = 0;
            if (progress === 1 && !run.done) driving(true);
        }, bookmarks.get(item.id) || 0, true);
        run.progress = run.want = bookmarks.get(item.id) || 0;
        cards.shown(cards.wordsAt(run.progress), run.progress);
        run.ready = true;
        if (run.progress === 1) driving(true);
    }
    function leaveField() {
        endInspection();
        const {item, back} = field;
        cards.hide(); cards.unscrub(); held.clear();
        grabbed = null; jolt = 0;
        robots.rest(item);
        station?.dispose(); station = null;
        back.parent.add(item.object); item.object.position.copy(back.p); item.object.quaternion.copy(back.q); item.object.updateMatrixWorld(true);
        item.box = new T.Box3().setFromObject(item.object);
        spot = back.spot; field = null;
    }
    async function fromField() {
        if (!field || field.leaving || fading || sink || turning) return;
        endInspection();
        if (field.ready) bookmarks.set(field.item.id, field.progress);
        releaseDrive();
        // Off the field the table and field go back right behind the garage's overview, where it stood on going in:
        // left where the driver stood, they stood between the overview and the shelf.
        const behind = () => { if (!field && inGarage) theGarage.place(garageView.eye); };
        if (still) return dip(() => { leaveField(); behind(); });
        // Back to the shelf as it came: a cut to the driver's table, a moment there, and the swoop half round
        // and down to where the robot was looked at on its shelf, the robot back on it.
        if (field.back.garage) {
            const table = driverView();
            field.leaving = true;   // the run's tour no longer steers the view
            jump(table.middle, table.eye); spot = {...spot, ...table};
            turning = true;
            await wait(300);
            leaveField();
            await swoopTo(spot, 500);
            behind();
            return;
        }
        field.leaving = true;
        sink = {down: false, cross: eye.y + SKY * .8, then: () => {
            leaveField();
            const to = spot.eye ? spot : {middle: spot.middle, eye: goal.clone()};
            shift(to, new T.Vector3(0, -to.eye.y - .4, 0));
        }};
        spot = {...spot, middle: middle.clone().sub(DOWN), eye: eye.clone().sub(DOWN)};
    }
    // The laptop looked at square on, its screen filling most of the view, the show held on its slide.
    function lookAtLaptop() {
        const screen = slides.screen, middle = new T.Box3().setFromObject(screen).getCenter(new T.Vector3());
        const facing = new T.Vector3(0, 0, 1).transformDirection(screen.matrixWorld), reach = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
        const away = 1.3 * Math.max(.1 / reach, .155 / (reach * camera.aspect));
        spot = {middle, eye: middle.clone().addScaledVector(facing, away), laptop: true, about: null};
        outline(null); yawTarget = 0;
    }
    // The pictures a click can look at: from the room those low enough; looking at one, any on its wall.
    function pickable() { return spot.pic ? pics.filter(p => p.normal.equals(spot.pic.normal)) : pics.filter(p => !p.high); }
    // A picture on the wall looked at square on, filling much of the view, with no title over it; the view held
    // back far enough that a strip of the nearest picture above, below and to each side shows round it, to be
    // clicked on to step to (each at most 2.2 times the picture's own size away, so it stays large).
    function lookAtPicture(pic) {
        const size = pic.box.getSize(new T.Vector3()), reach = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
        const across = new T.Vector3(0, 1, 0).cross(pic.normal), wide = v => Math.abs(v.dot(across));
        const half = {x: wide(size) / 2 * 1.3, y: size.y / 2 * 1.3};
        const near = {x: Infinity, y: Infinity}, other = new T.Vector3(), offset = new T.Vector3();
        for (const p of pics) {
            if (p === pic || !p.normal.equals(pic.normal)) continue;
            p.box.getSize(other); offset.subVectors(p.middle, pic.middle);
            const dx = wide(offset), dy = Math.abs(offset.y), k = dy > dx ? 'y' : 'x', edge = (k === 'y' ? dy - other.y / 2 : dx - wide(other) / 2) + .2 * (k === 'y' ? other.y : wide(other));
            near[k] = Math.min(near[k], edge);
        }
        for (const k of ['x', 'y']) if (near[k] < Infinity) half[k] = Math.max(half[k], Math.min(near[k], half[k] * 2.2));
        const away = Math.max(half.y / reach, half.x / (reach * camera.aspect));
        spot = {middle: pic.middle.clone(), eye: pic.middle.clone().addScaledVector(pic.normal, Math.max(.2, away)), peek: 'picture', pic, about: null};
        outline(null); yawTarget = 0;
    }
    const wait = ms => new Promise(done => setTimeout(done, still ? 0 : ms));
    const jump = (to, from) => { middle.copy(to); eye.copy(from); goal.copy(eye); middleSpeed.set(0, 0, 0); eyeSpeed.set(0, 0, 0); };
    // Into the garage: up to the door, it swings open on white light, the view goes through it into the
    // white, and comes out of the white through the garage's doorway back, on the whole garage.
    // A phone's light room (`LITE`) cannot hold the room and the garage at once (measured: 0.46 GB of graphics
    // memory for the room, 0.71 GB with the garage; iOS reloads the page past about 1.5 GB in all). Going in, the
    // room lets its graphics memory go behind the white (the garage is drawn as a scene of its own, so nothing of
    // the room is drawn while in it); coming back, the room is built again from the start (`fromGarage`).
    const releaseRoom = () => scene.traverse(node => {
        node.geometry?.dispose();
        for (const material of [node.material].flat()) {
            if (!material) continue;
            for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
            material.dispose();
        }
    });
    async function toGarage() {
        if (passing || field || trip) return;
        passing = true; outline(null); showTip(null);
        const at = door.middle;
        let load = LITE ? null : garageIn();
        spot = {middle: at.clone(), eye: at.clone().addScaledVector(door.out, 1.3).add(new T.Vector3(0, .12, 0)), about: null};
        await wait(800);
        doorTo = 1;
        await wait(950);
        spot = {middle: at.clone().addScaledVector(door.out, -2), eye: at.clone().addScaledVector(door.out, -.3), about: null};
        white(1, 500);
        await wait(520);
        if (LITE) { releaseRoom(); load = garageIn(); }
        const g = await load.catch(error => { console.warn('No garage', error); return null; });
        if (!g && LITE) { location.reload(); return; }
        // And its geometry and pictures, all but what the garage shares with it, for the collector to take.
        if (LITE) {
            const kept = new Set();
            g.scene.traverse(node => { kept.add(node.geometry); for (const m of [node.material].flat()) if (m) { kept.add(m); for (const v of Object.values(m)) if (v?.isTexture) kept.add(v); } });
            const none = new T.BufferGeometry();
            scene.traverse(node => {
                if (node.geometry && !kept.has(node.geometry)) node.geometry = none;
                for (const m of [node.material].flat()) if (m && !kept.has(m)) for (const v of Object.values(m)) if (v?.isTexture && !kept.has(v)) v.image = null;
            });
        }
        if (!g) { white(0, 400); doorTo = 0; spot = whole; passing = false; return; }
        inGarage = true; doorTo = doorOpen = 0; door.open(0);
        // Landed well inside, so nothing past the walls' edges (the empty black round the set) shows as the white clears.
        jump(garageView.middle, g.door.middle.clone().add(new T.Vector3(-.15, .05, .95)));
        spot = garageView; gl.shadowMap.needsUpdate = true;
        await wait(250);
        white(0, 800);
        await wait(800);
        passing = false;
    }
    // And back: to the doorway, into its white, and out through the room's door, open behind the view and
    // swinging shut, on the whole desk.
    async function fromGarage() {
        if (passing || !inGarage) return;
        passing = true; outline(null); showTip(null);
        const at = theGarage.door.middle;
        spot = {middle: at.clone(), eye: at.clone().add(new T.Vector3(-.08, .12, 1.5)), about: 'garage'};
        await wait(800);
        doorTo = 1;
        await wait(950);
        spot = {middle: at.clone().add(new T.Vector3(0, 0, -2)), eye: at.clone().add(new T.Vector3(0, 0, -.3)), about: 'garage'};
        white(1, 500);
        await wait(520);
        // The light room let itself go on the way in (`releaseRoom`): built again, at the whole desk.
        if (LITE) { const url = new URL(location.href); url.searchParams.delete('floor'); url.searchParams.set('at', 'desk'); location.replace(url); return; }
        theGarage.door.open(0);
        inGarage = false; doorOpen = 1; door.open(1); doorTo = 0;
        jump(door.middle.clone().addScaledVector(door.out, 1.6).add(new T.Vector3(0, -.2, .3)), door.middle.clone().addScaledVector(door.out, .7).add(new T.Vector3(0, .05, 0)));
        spot = whole; gl.shadowMap.needsUpdate = true;
        await wait(250);
        white(0, 800);
        await wait(800);
        passing = false;
    }
    camera.position.copy(eye); camera.lookAt(middle);
    camera.layers.enable(FEED_LAYER);
    await robotsIn;
    await warm(gl, scene, camera);
    let last = 0, shadowsAt = -1, told;
    // After pickup the viewpoint is fixed. Keep the room at full resolution
    // on the GPU and draw only the moving device on top of it.
    const HAND_LAYER = 6;
    let backdrop = null, foreground = null;
    // Copy the canvas bytes exactly once. An sRGB destination is not a legal
    // framebuffer copy on all GPUs, and these pixels are already tone mapped.
    const roomQuad = new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
        uniforms:{room:{value:null}}, depthTest:false, depthWrite:false,
        vertexShader:'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }',
        fragmentShader:'uniform sampler2D room; varying vec2 v; void main(){ gl_FragColor=texture2D(room,v); }'
    }));
    roomQuad.frustumCulled=false;
    roomQuad.renderOrder=-10000;
    roomQuad.layers.set(HAND_LAYER);
    function renderHeld(holder) {
        if (!backdrop) {
            foreground = holder;
            backdrop = new T.FramebufferTexture(canvas.width, canvas.height);
            roomQuad.material.uniforms.room.value = backdrop;
            scene.add(roomQuad);
            holder.visible = false;
            scene.traverse(o => { if (o.isLight) o.layers.enable(HAND_LAYER); });
            gl.shadowMap.needsUpdate = true;
            gl.render(scene, camera);
            gl.copyFramebufferToTexture(backdrop);
            holder.visible = true;
        }
        const mask = camera.layers.mask;
        holder.traverse(o => o.layers.enable(HAND_LAYER));
        camera.layers.set(HAND_LAYER);
        gl.render(scene, camera);
        camera.layers.mask = mask;
    }
    // The garage built out of sight a moment after the room first shows, so the door opens on it at once.
    // A phone's light room (`LITE`) builds the garage only when the door is used: held at once with the room it ran out of memory.
    if (!LITE) setTimeout(() => garageIn().catch(error => console.warn('No garage', error)), 1500);
    // The site's own 3D view (`#3d` in portfolio.js) shows the room only once everything in it is ready:
    // every robot in its working parts, the garage and the field built, and every scene's shaders,
    // shadows and pictures already on the graphics card (`warm`), so nothing stalls once it is up.
    // The garage and its field too, waited for under the site's loading bar: built behind the first view
    // they held the page up for seconds just as the room came up.
    // Under the site's loading screen (`preload`, the cursor crew in portfolio.js) the view waits a little further back
    // than it rests, and glides in to it once the page has shown the room (`cadSettleIn`): the room arriving, ready.
    let pulledBack = new URLSearchParams(location.search).has('preload') ? 1.14 : 1;
    window.cadSettleIn = () => { pulledBack = 1; };
    // Opened from a project's sheet (View 3D CAD, `visit` in portfolio.js's setupSite3d): once shown, on to that project
    // as far as its card, as clicks on it from the whole desk go (a piece on the desk, a robot under it, or through the
    // door to the garage's): a piece whose card comes only lifted (a pod, the camera, Star) lifted, a robot into its run.
    // While the view is still there, `cadVisiting` says so: the page's X then goes straight back to the sheet.
    let visiting = () => false;
    window.cadVisiting = () => { try { return !field && visiting(); } catch { return false; } };
    window.cadVisit = async id => {
        if (trip || field) return;
        // (TrainUI's own look at the XL, as a click on it gives: its card stands there.)
        const own = id === 'trainui-xl' && pieces.find(p => p.spot.about === 'trainui-xl');
        if (id === 'trainui-xl') { const to = own?.spot || pair; go(to); visiting = () => !trip && !field && (spot === to || hop?.to === to); return; }
        const piece = desk.pick.find(p => p.id === id || p.about === id);
        if (piece) {
            // The sheet it came from: the project whose View 3D CAD opens this model. Lifted, the card is that project's,
            // where the room files the model under another (the Kiwi pod, the Coaxial Swerve's View 3D CAD).
            const sheet = portfolioData().then(data => data.projects.find(p => (p.links || []).some(l => l.type === 'viewer' && new URL(l.url, location.href).searchParams.get('model') === id))?.id, () => null);
            const about = piece.about || piece.id;
            // Picked up at one click (a pod, a MotionModule, the camera, Star): picked up as that click picks it up.
            if (isPod(piece.id) || SANDBOX.includes(piece.id) || HELD.includes(piece.id)) {
                const project = await sheet;
                if (trip || field) return;
                openThing(piece);
                const lifted = trip;
                if (lifted && project && project !== projectOf({about})) lifted.project = project;
                if (lifted) visiting = () => trip === lifted;
                return;
            }
            const f = flight(piece, {position: whole.eye, fov: camera.fov, aspect: camera.aspect});
            go({middle: f.target, eye: f.eye, peek: piece.id, about: f.about});
            visiting = () => !trip && !field && (spot.peek === piece.id || hop?.to?.peek === piece.id);
            if (CARDED.includes(about)) return;
            const project = await sheet;
            // (Lifted as a second click lifts it, once the view has come to it.)
            for (let tries = 0; tries < 50 && !trip; tries++) { await new Promise(done => setTimeout(done, 100)); openThing(piece); }
            const lifted = trip;
            if (lifted && project && project !== projectOf({about}) && lifted.frame === undefined) lifted.project = project;
            if (lifted) visiting = () => trip === lifted;
            return;
        }
        await robotsIn;
        const robot = floor.find(item => item.id === id);
        const run = item => { toField(item); visiting = () => field?.item === item; };
        if (robot) { run(robot); return; }
        // (The light room goes through the door before the garage is built: it lets itself go on the way, `toGarage`.)
        if (LITE && !inGarage) { await toGarage(); if (!inGarage) return; }
        const there = (await garageIn().catch(() => null))?.items.find(item => item.id === id);
        if (!there) return;
        if (!inGarage) await toGarage();
        if (!inGarage) return;
        if (there.floor) { run(there); return; }
        spot = {...robots.closeUp(there, camera), peek: there.id, about: there.about};
        visiting = () => inGarage && !field && spot.peek === there.id;
    };
    // A pinch on the view (a trackpad's wheel turned with ctrl held, or Safari's gesture events) brings it in on what it
    // looks at, up to twice as close, drawn again at the screen's own pixels instead of the page magnified (which
    // blurred it); `frame` puts it back as it was on going anywhere else. Over a card's words the page still zooms.
    let closer = 1, closerAt = null, pinchedFrom = 1;
    // Never out past the fitted view, and in no closer than two thirds of the way.
    const pinchTo = k => { closer = Math.min(1, Math.max(.65, k)); };
    canvas.addEventListener('wheel', event => { if (!field?.orbit && event.ctrlKey && !event.defaultPrevented) { event.preventDefault(); pinchTo(closer * Math.exp(event.deltaY * .01)); } }, {passive: false});
    canvas.addEventListener('gesturestart', event => { event.preventDefault(); pinchedFrom = field?.orbit?.getDistance() ?? closer; });
    canvas.addEventListener('gesturechange', event => {
        event.preventDefault();
        const orbit = field?.orbit;
        if (!orbit) return pinchTo(pinchedFrom / event.scale);
        orbit.object.position.sub(orbit.target).setLength(pinchedFrom / event.scale).add(orbit.target);
        orbit.update();
    });
    if (new URLSearchParams(location.search).has('preload')) {
        const first = Promise.all(floor.map(item => robots.settle(item, revision))).then(() => warm(gl, scene, camera)).then(async () => {
            // Not in a phone's light room (`LITE`): there the garage is built when its door is first used.
            if (LITE) return;
            const g = await garageIn();
            g.arena.visible = true; await warm(gl, g.scene, camera);
        });
        window.cadRoomReady = first.catch(error => console.warn('Preload', error));
    }
    function frame(time) {
        requestAnimationFrame(frame);
        // The pod iframe owns the animation. The blurred room behind it costs
        // thousands of draw calls and is already in the composited canvas.
        if (trip?.shownAt && !trip.back && !roomDirty) return;
        // Thirty frames a second at rest; while the view moves, every frame up to sixty, so it glides.
        // Once a reader pauses, allow the tour camera to settle, then stop rebuilding
        // the same joint matrices, wiring and camera bounds until the next input.
        const touring = field && !field.done && (field.progress !== field.want || !field.settledAt || time - field.settledAt < 1000);
        const moving = (trip && !(trip.shownAt && !trip.back)) || sink || swoop || passing || (inGarage && theGarage.items.some(item => item.print?.busy || item.print?.state === 'showing')) || doorOpen !== doorTo || drag !== null || (field && (touring || field.activeInput || held.size || jolt > 0 || robots.driving(field.item))) || Math.abs(yawTarget - yaw) > 1e-4 || eye.distanceToSquared(goal) > 1e-8;
        if (document.hidden || time - last < (moving ? 15 : 30)) return;
        if (last && (moving || resolution < 1)) paceRoom(time - last, moving);
        else slowFrames = fastFrames = 0;
        // The easing goes by the clock, as tuned at thirty frames, whatever the rate; a frame held up
        // (a first one compiling) moves it no further than one at thirty would, so nothing jumps.
        const dt = Math.min(1 / 30, (time - last) / 1000), step = f => still ? 1 : 1 - (1 - f) ** (dt * 30);
        last = time;
        if (!inGarage && lamp.update?.(dt, still)) gl.shadowMap.needsUpdate = true;
        yaw += (yawTarget - yaw) * step(.12);
        // The door swings in 0.9 s; the laptop's show waits while it is looked at, its arrows beside it.
        if (doorOpen !== doorTo) { doorOpen = still ? doorTo : T.MathUtils.clamp(doorOpen + Math.sign(doorTo - doorOpen) * dt / .9, 0, 1); (inGarage ? theGarage.door : door).open(doorOpen); }
        slides.hold(!!spot.laptop);
        const arrowsUp = !!spot.laptop && eye.distanceToSquared(goal) < 1e-4;
        for (const arrow of arrows) if (arrow.hidden === arrowsUp) arrow.hidden = !arrowsUp;
        // Eye and middle on the one spring, so they arrive together; a trip (650ms) goes quicker.
        // A hop between projects goes out at several times the usual pace and comes in at about twice it;
        // it turns back in once nearly out, so the way out's speed carries into the turn.
        if (hop && spot === whole && eye.distanceTo(whole.eye) < .1) { spot = hop.to; hop.in = true; }
        else if (hop && (spot !== (hop.in ? hop.to : whole) || hop.in && eye.distanceToSquared(goal) < 1e-6)) hop = null;
        const w = field?.done && !field.leaving ? 9 : trip ? 7 : hop ? (hop.in ? 10.125 : 30) : spot === slid ? 7 : 4.5;
        if (sink && (sink.down ? eye.y < sink.cross : eye.y > sink.cross)) { const {then} = sink; sink = null; then(); }
        if (field?.arriving && !turning && eye.distanceToSquared(spot.eye) < 1e-4 && eyeSpeed.lengthSq() < 1e-3) field.arriving = false;
        if (field?.exitRequested && !turning && !fading && !field.leaving) fromField();
        if (field?.ready && touring && !field.arriving && !field.leaving) {
            // One scroll position sets the words, highlight and mechanical pose in both directions.
            field.progress += (field.want - field.progress) * (field.want === 1 ? 1 : step(.25));
            if (Math.abs(field.want - field.progress) < .0001) field.progress = field.want;
            const p = field.progress;
            if (p !== field.want) field.settledAt = 0;
            else field.settledAt ||= time;
            cards.shown(cards.wordsAt(p), p);
            if (p === 1) driving(true);
            else {
                const {ms, quote} = field.tour.read(p, cards.places());
                cards.highlight(quote);
                const intro = !quote && ms === 0;
                if (!intro || !field.orbit) {
                    const view = field.tour(Math.min(ms, field.tour.ms - 2), camera, still || intro);
                    if (intro) field.returnFrom = null;
                    else resumeTour(view, time);
                    Object.assign(spot, view); middle.copy(view.middle); eye.copy(view.eye); middleSpeed.set(0, 0, 0); eyeSpeed.set(0, 0, 0);
                    if (intro) { closer = 1; inspectRobot(); }
                }
            }
        }
        // Driving and the dashboard are live throughout the pan to the table.
        if (field?.done && !field.leaving && !sink && !grabbed) {
            const moved = robots.drive(field.item, stick(), dt);
            // A knock against the wall jolts the view a little, as much as it struck.
            if (moved?.hit > .1) jolt = Math.max(jolt, Math.min(.018, moved.hit * .014));
            const {panAngle} = field.item.floor.state, {feed} = station;
            station.update(field.item.object, dt, time, field.hasPad, panAngle);
            // Refresh only a changed frame, at most ten times a second. The
            // camera plane is hidden from its own view via FEED_LAYER.
            if (feed && (moved || station.angle !== panAngle)) station.dirty = true;
            if (feed && (!station.fed || (station.dirty && time - station.fed >= 100))) {
                station.fed = time; station.angle = panAngle; station.dirty = false;
                gl.setRenderTarget(feed.target); gl.render(theGarage.scene, feed.camera); gl.setRenderTarget(null);
            }
        }
        // (A trip yet to start, a plug still sliding out before its device rises, leaves the view where it is.)
        // (Being set down, the view leaves it to go back out at once.)
        const going = trip && !trip.back && performance.now() >= trip.start;
        const xl = !trip && !field && spot.about === 'trainui-xl';
        const focus = xl && detail;
        if (xl && caseTravel !== caseGoal) {
            // Limit the speed on a fast flick. The front comes out first, then
            // the Pi carrier. Both seat quickly as the arrivals line lights up.
            movingXL = true;
            caseTravel += still ? caseGoal - caseTravel : T.MathUtils.clamp(caseGoal - caseTravel, -dt * 5, dt * 2.6);
            splitXL ??= trainCase(desk.board);
            splitXL(xlGap * T.MathUtils.smoothstep(caseTravel, .3, 1), 2 * xlGap * T.MathUtils.smoothstep(caseTravel, .2, .87));
        }
        const side = xl && !focus ? T.MathUtils.smoothstep(caseTravel, 0, .7) : 0;
        const speed = xl && movingXL ? 18 : w;
        if (side) {
            detailTarget.copy(spot.middle);
            detailTarget.z += xlGap * T.MathUtils.smoothstep(caseTravel, .2, .87);
        }
        // (Up to 0.45 m a second at the very edge, from a slow drift where the tenth begins.)
        if (edgePush && drag === null) panner()?.(edgePush * Math.abs(edgePush) ** .5 * .45 * dt);
        glide(middle, middleSpeed, going ? trip.target : focus || side ? detailTarget : spot.middle, speed, dt);
        if (going) goal.copy(trip.eye);
        else if (spot.eye) goal.copy(spot.eye);
        else goal.set(Math.sin(yaw) * Math.cos(spot.pitch), Math.sin(spot.pitch), Math.cos(yaw) * Math.cos(spot.pitch)).multiplyScalar(spot.close).add(spot.middle);
        if (deskCard && !trip && deskTurn) goal.sub(spot.middle).applyAxisAngle(UPRIGHT, deskTurn).add(spot.middle);
        if (side) {
            // Look from the right and pull back enough to keep the nearest
            // screen corner inside the viewport on phones as well.
            goal.sub(spot.middle).applyAxisAngle(UPRIGHT, 1.11 * side);
            goal.setLength(goal.length() + .18 * side).add(detailTarget);
        } else if (focus) {
            goal.sub(spot.middle);
            goal.setLength(T.MathUtils.lerp(goal.length(), .175, detail)).add(detailTarget);
        }
        if (spot !== closerAt) { closerAt = spot; closer = 1; }
        // The opening move needs space behind the desk. On a phone the
        // fitted view already reaches the wall. Never scale a project closeup.
        const introScale = spot === whole ? T.MathUtils.lerp(1, pulledBack, T.MathUtils.smoothstep(camera.aspect, .64, 1.2)) : 1;
        if ((introScale !== 1 || closer !== 1) && !trip) goal.sub(spot.middle).multiplyScalar(introScale * closer).add(spot.middle);
        glide(eye, eyeSpeed, goal, speed, dt);
        if (movingXL && !caseTravel && eye.distanceToSquared(goal) < 1e-6) movingXL = false;
        if (swoop) {
            const k = T.MathUtils.smootherstep(Math.min(1, (performance.now() - swoop.start) / swoop.ms), 0, 1), {from, end} = swoop;
            const yaw = from.yaw + swoop.turn * k, pitch = T.MathUtils.lerp(from.pitch, end.pitch, k), far = T.MathUtils.lerp(from.far, end.far, k);
            eye.lerpVectors(swoop.eye0, swoop.eye1, k); goal.copy(eye); eyeSpeed.set(0, 0, 0); middleSpeed.set(0, 0, 0);
            middle.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(far).add(eye);
        }
        camera.position.copy(eye);
        if (jolt > 1e-4) { camera.position.x += (Math.random() - .5) * jolt; camera.position.y += (Math.random() - .5) * jolt; jolt *= Math.exp(-14 * dt); } else jolt = 0;
        // On the field the view keeps inside the garage's walls.
        // (Brought in toward what it looks at, along its line of sight, so it never sits flat against a wall.)
        if (field && !sink) {
            const off = camera.position.clone().sub(middle);
            let t = 1;
            for (const [axis, low, high] of [['x', -2.15, 2.15], ['z', .2, 11.4]]) {
                const at = middle[axis] + off[axis];
                if (at > high && off[axis] > 0) t = Math.min(t, (high - middle[axis]) / off[axis]);
                if (at < low && off[axis] < 0) t = Math.min(t, (low - middle[axis]) / off[axis]);
            }
            if (t < 1) camera.position.copy(middle).addScaledVector(off, Math.max(.15, t));
        }
        camera.lookAt(middle);
        // A tall viewport sees well past the rug. Draw the floor extension
        // and ceiling whenever the eye is inside the room.
        if (!inGarage && eye.z < ROOM_FRONT + RUN - .05 && Math.abs(eye.x) < RIGHT && eye.y < 2.4 - DROP)
            camera.layers.enable(LENS_ONLY);
        else camera.layers.disable(LENS_ONLY);
        // The garage's printer: its card up as soon as it is looked at (before any print, however the view
        // got there), gone once the view leaves it.
        if (inGarage) for (const item of theGarage.items) item.print?.tick(time);
        if (printCard && (!inGarage || spot.peek !== printCard.id)) { printCard = null; cards.hide(); }
        else if (!printCard && inGarage && !field) { const printer = theGarage.items.find(item => item.print && item.id === spot.peek); if (printer) showPrinting(printer); }
        // Both TrainUIs looked at on the desk, and the camera and Star held up to the view: their card down the
        // right, the model framed in what it leaves free. Scrolled (debrief.js `scrub`), a TrainUI is turned
        // round, out to each side and back. The camera keeps its screen in view.
        const heldCard = trip?.held && !trip.back && HELD.includes(trip.id) ? trip.about : null;
        // A MotionModule on its bench: its controls in the card's place (module-sandbox.js).
        const benchCard = trip?.held && !trip.back && trip.bench ? 'bench:' + trip.id : null;
        const wantCard = heldCard || benchCard || (!trip && !field && !inGarage && CARDED.includes(spot.about) && !HELD.includes(spot.about) && (spot.peek || pieces.some(p => p.spot === spot)) ? spot.about : null);
        if (wantCard !== deskCard) {
            if (deskCard) bookmarks.set(deskCard, cards.progress());
            if (deskCard === 'trainui-xl') resetXL();
            deskCard = wantCard; deskTurn = detail = 0;
            if (!wantCard) { cards.hide(); cards.unscrub(); }
            // A MotionModule on its bench: its card as it was, the bench's controls under everything on it (Aloe).
            // Scrolled, both modules float through the card's run (`posePair`); at its end the one in front is on its bench.
            else if (benchCard) {
                const held = trip, below = () => cards.extras({below: held.bench.panel});
                cards.unscrub();
                cards.project(projectOf({about: held.about})).then(() => {
                    if (deskCard !== wantCard || trip !== held) return;
                    below();
                    cards.guide('motion-module', PAIR_RUN, (run, phase) => {
                        // Begin the handoff as the new paragraph lights up.
                        held.cue = phase;
                        held.p = PAIR_RUN[phase] ?? run;
                    });
                    if (bookmarks.has(wantCard)) cards.seek(bookmarks.get(wantCard));
                    // Swapped, the other's controls take the card's foot.
                    held.onSwap = below;
                });
            }
            else {
                cards.unscrub();
                cards.project(projectOf({about: wantCard})).then(() => {
                    if (deskCard !== wantCard) return;
                    const holding = heldCard && trip;
                    if (holding) cards.guide(heldCard, SHOWS[heldCard].cues, (run, phase) => {
                        if (heldCard==='digital-camera') holding.cameraPhase=phase;
                        if (holding.use && holding.p !== run) {
                            holding.use = false;
                            holding.aim.set(0,0);
                        }
                        holding.p = run;
                    }, SHOWS[heldCard].travel);
                    else if (wantCard === 'trainui-xl') {
                        cards.guide(wantCard, {interface: .1, frame: .25, arrivals: .5, layers: .62, pi: .73, mount: .8, power: .87, finish: 1}, (run, phase) => {
                            caseGoal = phase === 'frame' ? T.MathUtils.clamp((run - .1) / .115, 0, 1) : 0;
                            deskTurn = run > .5 ? TURN * .3 * Math.sin(TAU * run) : 0;
                            const power = T.MathUtils.smoothstep(run, .8, .87);
                            detail = T.MathUtils.smoothstep(run, .62, .72) * (1 - T.MathUtils.smoothstep(run, .88, 1));
                            detailTarget.copy(desk.pi || spot.middle).lerp(desk.inlet, power).lerp(spot.middle, 1 - detail);
                            desk.revealPi(T.MathUtils.smoothstep(run, .54, .69) * (1 - power));
                        }, {frame: 430});
                    } else if (wantCard === 'trainui-mini') {
                        let refreshing = false;
                        cards.guide(wantCard, {board: .2, arrival: .5, hold: .51, case: .75, refresh: 1, finish: 1}, (run, phase) => {
                            deskTurn = TURN * Math.sin(TAU * run);
                            const refresh = phase === 'refresh' && run > .94;
                            if (!still && refresh && !refreshing) desk.miniScreen.refresh();
                            refreshing = refresh;
                        });
                    } else cards.scrub(12, p => {
                        cards.shown(p);
                        if (MODULE_PARTS[wantCard]) {
                            const key = MODULE_PARTS[wantCard][cards.reading()], base = modulesBoth;
                            if (!base || spot.about !== base.about) return;
                            const item = key && desk.pick.find(o => o.object === desk.props[key]), f = item && flight(item, {position: whole.eye});
                            const next = f ? {...base, middle: f.target, eye: f.eye} : base;
                            if (!next.middle.equals(spot.middle) || !next.eye.equals(spot.eye)) spot = next;
                        }
                    });
                    if (bookmarks.has(wantCard)) cards.seek(bookmarks.get(wantCard));
                    const item = !heldCard && spot.peek && desk.pick.find(p => (p.about || p.id) === wantCard);
                    if (!item || spot.about !== wantCard) return;
                    // The same front-on framing as a click on either board from the room.
                    const board = pieces.find(piece => piece.spot.about === wantCard && piece.object === item.object);
                    if (board) { spot = board.spot; return; }
                    const f = flight(item, {position: whole.eye, fov: camera.fov, aspect: camera.aspect});
                    spot = {...spot, middle: f.target, eye: f.eye};
                    // (The MotionModules' card opens on both of them, framed together.)
                    modulesBoth = null;
                    if (MODULE_PARTS[wantCard]) {
                        const both = new T.Box3().setFromObject(desk.props['motion-module']).union(new T.Box3().setFromObject(desk.props['motion-module-mini']));
                        const g = flight({...item, box: both}, {position: whole.eye, fov: camera.fov, aspect: camera.aspect});
                        spot = modulesBoth = {...spot, middle: g.target, eye: g.eye};
                    }
                });
            }
        }
        // The sidebar follows the view: the desk's own project, the one looked at, or the desk alone.
        const about = spot === whole || spot.about === null ? null : spot.about ?? entry.id;
        if (about !== told) { told = about; window.cadProject?.(about); }
        const inHand = heldCard && eye.distanceToSquared(goal)<1e-7 && middle.distanceToSquared(trip.target)<1e-7;
        if (backdrop && (!inHand || roomDirty || foreground!==trip.holder)) {
            foreground.traverse(o=>o.layers.disable(HAND_LAYER));
            foreground = null;
            roomQuad.removeFromParent();
            roomQuad.material.uniforms.room.value = null;
            backdrop.dispose();
            backdrop = null;
            gl.shadowMap.needsUpdate = true;
        }
        if (!inHand && Math.floor(time / 2000) !== shadowsAt) { shadowsAt = Math.floor(time / 2000); gl.shadowMap.needsUpdate = true; }
        if (trip?.sim && !trip.frame) trip.resume = bookmarks.get(podKey(trip)) || 0;
        const next = trip && carryOn(trip, canvas, camera, still);
        desk.update(time);
        ball.update(time);
        theGarage?.duck?.update(time);
        if (trip?.pad && !trip.back) {
            camera.updateMatrixWorld();
            trip.pad.draw();
        }
        // Behind a MotionModule on its bench the room goes dark, as it does behind a pod's viewer (`overlay`): a dark
        // pane over the whole view, and the module and what is plugged into it drawn again over that.
        const veiled = !!trip && SANDBOX.includes(trip.id) && !trip.back && !field && !inGarage && performance.now() >= trip.start;
        if (veiled) veil.far = camera.position.distanceTo(trip.target) + .2;
        veil.material.opacity += ((veiled ? .58 : 0) - veil.material.opacity) * (still ? 1 : Math.min(1, dt * 4));
        veil.visible = veil.material.opacity > .005 && !field && !inGarage;
        if (veil.visible) {
            const far = veil.far, high = 2 * far * Math.tan(T.MathUtils.degToRad(camera.fov / 2)) * 2;
            veil.position.set(0, 0, -far).applyQuaternion(camera.quaternion).add(camera.position);
            veil.quaternion.copy(camera.quaternion); veil.scale.set(high * camera.aspect, high, 1);
        }
        if (next === 'land') { switchTo(trip.id); trip = null; }
        if (next === 'end') {
            const {nextRobot, saved} = trip;
            if (saved !== undefined) bookmarks.set(podKey(trip), saved);
            trip.restore?.(); trip = null;
            if (nextRobot) toField(nextRobot);
        }
        const lifted = veil.visible && trip?.holder ? [trip, trip.mate].filter(Boolean).flatMap(m => [m.holder, m.holder.userData.beside]).filter(Boolean) : null;
        if (inHand) renderHeld(trip.holder);
        else gl.render(field || inGarage ? theGarage.scene : scene, camera);
        roomDirty = false;
        if (lifted) {
            if (!trip.layered) { trip.layered = true; scene.traverse(node => { if (node.isLight) node.layers.enable(LIFTED); }); }
            for (const o of lifted) o.traverse(node => node.layers.enable(LIFTED));
            const background = scene.background, auto = gl.autoClear, mask = camera.layers.mask;
            scene.background = null; gl.autoClear = false; camera.layers.set(LIFTED);
            gl.clearDepth(); gl.render(scene, camera);
            scene.background = background; gl.autoClear = auto; camera.layers.mask = mask;
        }
        shown();
    }
    requestAnimationFrame(frame);
    const requestedRobot = new URLSearchParams(location.search).get('floor');
    if (requestedRobot) window.cadVisit(requestedRobot);
}
