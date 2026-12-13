import * as T from 'three';
import {printedIn} from './finish.js';
import { mergeGeometries } from './vendor/utils/BufferGeometryUtils.js';

// Fasteners missing from the 9384 STEP. Work in its Z-up frame, in mm until
// the mesh is placed. Each repeated fitting shares a geometry in readAssembly.
const mm = .001;
const centre = box => box.getCenter(new T.Vector3());
const bounds = node => new T.Box3().setFromObject(node, true);
const name = node => node.userData.name || node.name;
const round = r => new T.Shape().absarc(0, 0, r, 0, 2 * Math.PI, false);
const hex = width => Array.from({length: 6}, (_, i) =>
    new T.Vector2(Math.cos(i * Math.PI / 3), Math.sin(i * Math.PI / 3)).multiplyScalar(width / Math.sqrt(3)));
const solid = (shape, start, height, edge = .1, curveSegments = 12) => new T.ExtrudeGeometry(shape, {
    depth: height - 2 * edge, curveSegments, bevelSegments: 1, bevelSize: edge, bevelThickness: edge
}).translate(0, 0, start + edge);
const rod = (radius, lo, hi) => new T.CylinderGeometry(radius, radius, hi - lo, 24)
    .rotateX(Math.PI / 2).translate(0, 0, (lo + hi) / 2).toNonIndexed();

// The head bears on z=0. For a through bolt, the second washer bears on
// z=-grip. The shank stops inside the head to leave a recessed hex socket.
function bolt(grip, through) {
    const [radius, head, height, socket, washer, thickness, flats, nut] =
        [1.48, 2.85, 1.95, 2, 3.45, .45, 5.5, 2.4];
    const cap = round(head - .15);
    cap.holes.push(new T.Path(hex(socket)));
    const end = -grip - (through ? thickness + nut + radius * .6 : 0);
    const pieces = [
        solid(round(washer - .1), 0, thickness),
        solid(cap, thickness, height, .15),
        rod(radius, end, thickness + height * .4)
    ];
    if (through) pieces.push(
        solid(round(washer - .1), -grip - thickness, thickness),
        solid(new T.Shape(hex(flats - .3)), -grip - thickness - nut, nut, .15)
    );
    return mergeGeometries(pieces);
}

// Turn a hollow section around the axle. The narrow pilot sits in the rail
// bore and the rounded shoulder meets the hub without touching the rollers.
function omniSpacer(length) {
    const section = [
        [3.24,-3.16], [4.18,-3.16], [4.36,-2.96], [4.36,0],
        [7.35,0], [7.68,.06], [7.95,.24], [8.14,.53], [8.2,.85],
        [8.2,length-1.1], [8.12,length-.68], [7.88,length-.32],
        [7.52,length-.08], [7.1,length], [3.48,length], [3.24,length-.24], [3.24,-3.16]
    ];
    return new T.LatheGeometry(section.map(([r,z]) => new T.Vector2(r,z)), 64).rotateX(Math.PI / 2);
}

function hexSleeve(radius, start, length, edge) {
    const ring = round(radius - edge);
    ring.holes.push(new T.Path(hex(5.56 + 2 * edge)));
    const sleeve = solid(ring, start, length, edge, 36);
    // Smooth the turned exterior while preserving the six flats in the bore.
    const {position, normal} = sleeve.attributes;
    for (let i = 0; i < position.count; i++) {
        const x = position.getX(i), y = position.getY(i), r = Math.hypot(x, y);
        if (r < radius - edge - .01) continue;
        const scale = Math.hypot(normal.getX(i), normal.getY(i)) / r;
        normal.setXYZ(i, x * scale, y * scale, normal.getZ(i));
    }
    return sleeve;
}

export function fitDiffyHardware(model, envMap = null) {
    model.updateMatrixWorld(true);
    const parts = [];
    model.traverse(n => parts.push(n));
    const find = prefix => parts.filter(n => name(n).startsWith(prefix));
    const frame = find('9384 diffy swerve')[0];
    const plates = find('Part 1 (2)').map(bounds);
    if (!frame || plates.length !== 2 || frame.userData.fastened) return;
    frame.userData.fastened = true;
    const steel = new T.MeshStandardMaterial({color: 0xc2c7cf, roughness: .29, metalness: .86, envMap});
    steel.userData.finish = 'steel';
    function fit(label, geometry, x, y, z, tilt = 0, parent = frame, material = steel, turn = 0) {
        const mesh = new T.Mesh(geometry, material);
        mesh.name = mesh.userData.label = label;
        mesh.position.set(x, y, z);
        mesh.rotation.set(tilt, 0, turn);
        mesh.scale.setScalar(mm);
        model.add(mesh);
        parent.attach(mesh);
    }
    // Each REV output has a 5 mm hex bore, 40 mm through the gearbox.
    // Run the bar through the bevel's socket, 37.36 mm from the hub centre.
    // Attach it beside the pinion so the two turn as one on the same axis.
    const output = solid(new T.Shape(hex(4.75)), -20.5, 58.5, .1);
    const hubs = find('REV-41-2080-P02').map(n => centre(bounds(n)));
    for (const pinion of find('Motor Bevel 1').filter(n => n.isMesh)) {
        const c = centre(bounds(pinion));
        const hub = hubs.find(h => h.distanceTo(c) < .034);
        if (!hub) continue;
        // Two mirrored pinions came in 0.205 mm off their output axes.
        const pivot = pinion.getWorldPosition(new T.Vector3());
        pivot.x = hub.x;
        pivot.z = hub.z;
        pinion.position.copy(pinion.parent.worldToLocal(pivot));
        const sign = Math.sign(c.y - hub.y);
        fit('Gearbox output shaft', output, hub.x, hub.y, hub.z, -sign * Math.PI / 2, pinion.parent);
    }
    // One of the forty countersunk screws is pulled 1/16" out of its
    // standoff. Match the other 39 heads' reveal on both 1/8" rails.
    const spacers = find('am-3547').map(bounds);
    for (const screw of find('PH Countersunk flat head screw M6')) {
        const p = screw.getWorldPosition(new T.Vector3());
        const spacer = spacers.find(b => b.distanceToPoint(p) < .007);
        if (!spacer) continue;
        const y = p.y > spacer.max.y ? spacer.max.y + .004448 : spacer.min.y - .004448;
        if (Math.abs(y - p.y) < .0001) continue;
        p.y = y;
        screw.position.copy(screw.parent.worldToLocal(p));
    }
    // The collars capture a fixed 5.5 mm hex shaft. A round journal
    // inside the hub lets the wheel turn independently of both spacers.
    const axle = solid(new T.Shape(hex(5.3)), -38, 76);
    const bush = hexSleeve(7.36, -13.73, 27.46, .12);
    const collar = hexSleeve(6.7, 0, 6.2, .28);
    const socket = round(1.88);
    socket.holes.push(new T.Path(hex(2.24)));
    const screw = mergeGeometries([solid(socket, 6.28, .95, .12), rod(1.22, 6.3, 6.78)]);
    const oxide = new T.MeshStandardMaterial({color: 0x303238, metalness: .64, roughness: .4, envMap});
    oxide.userData.finish = 'steel';
    const graphite = printedIn(new T.Color(0x35363b), new T.Vector3(0,0,1), mm);
    const sleeves = new Map();
    for (const wheel of find('2in Omni 14mm Hex')) {
        const hub = bounds(wheel), {x, y, z} = centre(hub);
        const rails = spacers.find(b => b.min.y < y && b.max.y > y);
        if (!rails) continue;
        fit('Omni hex shaft', axle, x, centre(rails).y, z, -Math.PI / 2);
        fit('Omni hub bushing', bush, x, y, z, Math.PI / 2, frame, oxide);
        for (const side of [-1, 1]) {
            const face = side < 0 ? 'min' : 'max';
            const inner = rails[face].y, outer = inner + side * .003175;
            const length = Math.round(side * (inner - hub[face].y) * 1e5) / 100;
            if (!sleeves.has(length)) sleeves.set(length, omniSpacer(length));
            fit('Omni axle spacer', sleeves.get(length), x, inner, z, side * Math.PI / 2, frame, graphite);
            fit('Omni locking collar', collar, x, outer, z, -side * Math.PI / 2);
            fit('Collar set screw', screw, x, outer + side * .0031, z, 0, frame, oxide);
        }
    }
    // The two main plates have the same drill pattern, mirrored about
    // their centre. The four gear axes per pod pass through both plates.
    // The smaller tapped holes stop in the frame on either side.
    const deck = plates[0].union(plates[1]), mid = centre(deck);
    // Only 7.55 mm separate the centre pilot from the nearest spur stack.
    const short = bolt(10, false), pilot = bolt(7, false), through = bolt((deck.max.z - deck.min.z) / mm, true);
    for (const side of [-1, 1]) {
        for (const [dx, dy] of [[42.822, 185.207], [26.022, 186.019], [41.943, 167.732],
            [41.943, 119.857], [41.943, 72.891], [0, 81.873]]) {
            for (const sign of dx ? [-1, 1] : [1]) {
                const x = mid.x + sign * dx * mm, y = mid.y + side * dy * mm;
                fit('M3 plate screw', dx ? short : pilot, x, y, deck.max.z);
                fit('M3 plate screw', dx ? short : pilot, x, y, deck.min.z, Math.PI);
            }
        }
        for (const [dx, dy] of [[25.864, 96.38], [9.255, 89.814]]) for (const sign of [-1, 1])
            fit('M3 gear axle and nut', through, mid.x + sign * dx * mm, mid.y + side * dy * mm, deck.min.z, Math.PI);
    }
    for (const bracket of find('Downie Bracket').filter(n => n.isMesh)) {
        const box = bounds(bracket), c = centre(box), side = Math.sign(c.y);
        const y = side > 0 ? box.max.y + .003175 : box.min.y - .003175;
        for (const dx of [-.039228, .039228]) for (const dz of [-.011757, .011757])
            fit('M3 bracket screw', short, c.x + dx, y, c.z + dz, -side * Math.PI / 2);
    }
    // The printed angles visible in the build photo join the inside rails
    // to the two side cheeks of each pod. Seat both legs on the CAD faces.
    const profile = new T.Shape([[0,0],[23,0],[23,4],[9,4],[4,9],[4,23],[0,23]]
        .map(([x,y]) => new T.Vector2(x,y)));
    const angle = solid(profile, -18, 36, .3).translate(.3,.3,0);
    const ivory = printedIn(new T.Color(0xeee7d8), new T.Vector3(0,0,1), mm);
    const legs = bolt(7.775, true);
    const cheeks = [bolt(7.35, false).rotateY(-Math.PI/2), bolt(7.35, false).rotateY(Math.PI/2)];
    for (const rail of [...find('Part 3 (1)'), ...find('Part 4')]) {
        const b = bounds(rail), c = centre(b);
        const sx = Math.sign(c.x - mid.x), sy = Math.sign(mid.y - c.y);
        const x = sx > 0 ? b.min.x : b.max.x, y = sy > 0 ? b.max.y : b.min.y;
        const z = c.z - .0015875;
        fit('Printed corner bracket', angle, x, y, z, 0, frame, ivory, Math.atan2(sy,sx) - Math.PI/4);
        for (const offset of [-.011,.011]) {
            fit('M3 rail bolt', legs, x + sx * .016, y + sy * .0046, z + offset, -sy * Math.PI/2);
            fit('M3 side screw', cheeks[sx > 0 ? 1 : 0], x + sx * .0046, y + sy * .016, z + offset);
        }
    }
    // The stationary V wheels sit in large cutouts. Their bolts bear on the
    // original washer stacks inside the openings, not on the plate surfaces.
    const stacks = find('Pulley v2').filter(n => name(n.parent).startsWith('Inner V Wheel Assembly v1')).map(n => centre(bounds(n)));
    const stackBolt = bolt(41.286, true);
    for (const p of stacks) if (p.z > mid.z)
        fit('M3 V wheel bolt and nut', stackBolt, p.x, p.y, p.z + .0025);
    // The rotating stacks already have flush heads and locknuts. Complete
    // the shafts under the same CAD parent so they follow the steering.
    const shaft = rod(1.48, 0, 43.35);
    for (const head of find('M3 Flat Head v3')) {
        const b = bounds(head), c = centre(b);
        fit('M3 screw shank', shaft, c.x, c.y, b.max.z, 0, head.parent);
    }
    model.updateMatrixWorld(true);
}
