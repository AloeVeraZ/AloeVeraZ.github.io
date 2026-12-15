import * as T from 'three';
import { mergeGeometries } from './vendor/utils/BufferGeometryUtils.js';

// Build the worktop from edge-glued maple strips. Use metres for UVs across the
// top and the narrow edges so the whole pattern never squeezes into the lip.
function maple() {
    const canvas = Object.assign(document.createElement('canvas'), {width: 1024, height: 768});
    const c = canvas.getContext('2d');
    let seed = 367;
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let y = 0; y < canvas.height; y += 64) {
        c.save(); c.beginPath(); c.rect(0, y, 1024, 64); c.clip();
        const tint = Math.floor(21 * rand());
        c.fillStyle = `rgb(${198 + tint},${155 + tint},${110 + tint})`;
        c.fillRect(0, y, 1024, 64);
        const phase = rand() * 7;
        for (let i = 0; i < 128; i++) {
            const x = rand() * 1230 - 320, v = y + rand() * 80 - 8;
            c.beginPath(); c.strokeStyle = rand() < .4 ? '#82532c' : '#ffe9bd';
            c.globalAlpha = .08 + rand() * .24;
            c.lineWidth = .4 + rand() ** 3 * 3;
            for (let u = x; u < x + 360; u += 10)
                c.lineTo(u, v + 3 * Math.sin(phase + u * .016) + 1.5 * Math.sin(u * .022 + v * .08) + rand());
            c.stroke();
        }
        c.restore();
    }
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace; map.anisotropy = 8;
    return map;
}

// An inner cuboid with a thin rolled edge. Flat faces keep their normals, and
// the two bevel bands catch the ceiling strip reflections as the camera turns.
function folded(w, h, d, radius) {
    const g = new T.BoxGeometry(w, h, d, 3, 3, 3);
    const {position, normal} = g.attributes;
    const half = new T.Vector3(w, h, d).multiplyScalar(.5);
    const inset = half.clone().addScalar(-radius), p = new T.Vector3(), n = new T.Vector3();
    for (let i = 0; i < position.count; i++) {
        p.fromBufferAttribute(position, i);
        for (const axis of ['x', 'y', 'z']) {
            const edge = Math.abs(p[axis]) > half[axis] * .75;
            n[axis] = edge ? Math.sign(p[axis]) : 0;
            p[axis] = inset[axis] * Math.sign(p[axis]);
        }
        n.normalize(); p.addScaledVector(n, radius);
        position.setXYZ(i, p.x, p.y, p.z); normal.setXYZ(i, n.x, n.y, n.z);
    }
    return g;
}

// Fixed 700 x 480 mm work surface, 980 mm above the floor, as in garage.js.
// +Z faces the operator. The service side has 50 mm to the shelf upright.
export function huskyBench(env = null) {
    const group = new T.Group(), batches = new Map();
    group.name = 'Husky rolling workbench';
    const finish = (color, roughness, metalness) => new T.MeshStandardMaterial({color, roughness, metalness, envMap: env});
    const enamel = finish(0x28282b, .39, .23), drawer = finish(0x343437, .34, .27);
    const recess = finish(0x09090b, .74, .04), rubber = finish(0x151518, .63, .01);
    const pull = finish(0xe3e4e8, .25, .59), zinc = finish(0xb9bdc2, .27, .72);
    const add = (mat, g, x, y, z) => {
        if (!batches.has(mat)) batches.set(mat, []);
        batches.get(mat).push(g.translate(x, y, z));
    };
    const box = (mat, w, h, d, x, y, z, r = 0) => add(mat, r ? folded(w, h, d, r) : new T.BoxGeometry(w, h, d), x, y, z);
    const pin = (mat, radius, depth, x, y, z, axis, sides = 20) => {
        const g = new T.CylinderGeometry(radius, radius, depth, sides);
        if (axis === 'x') g.rotateZ(Math.PI / 2);
        if (axis === 'z') g.rotateX(Math.PI / 2);
        add(mat, g, x, y, z);
    };
    const tube = (mat, points, radius, closed = false) => {
        const line = new T.CatmullRomCurve3(points.map(v => new T.Vector3(...v)), closed);
        add(mat, new T.TubeGeometry(line, 40, radius, 8, closed), 0, 0, 0);
    };

    const top = folded(.7, .021, .48, .002);
    const {position, uv} = top.attributes;
    for (let i = 0; i < position.count; i++) {
        const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
        uv.setXY(i, .5 + (x + Math.sign(x) * (y - .0105)) / .75, .5 - (z + Math.sign(z) * (y - .0105)) / .525);
    }
    const wood = finish(0xffffff, .5, 0);
    wood.map = maple(); wood.bumpMap = wood.map; wood.bumpScale = .00013;
    add(wood, top, 0, .9695, 0);

    box(enamel, .692, .834, .434, 0, .542, -.018, .004);
    box(recess, .66, .747, .008, 0, .531, .202);
    for (const x of [-.334, .334]) box(enamel, .024, .834, .036, x, .542, .216, .002);
    box(enamel, .646, .06, .036, 0, .929, .216, .002);
    box(enamel, .646, .033, .036, 0, .1415, .216, .002);
    box(enamel, .646, .022, .036, 0, .752, .216, .002);
    box(enamel, .022, .584, .036, 0, .4495, .216, .002);

    // Each rail projects beyond its folded drawer face with an undercut for fingers.
    function front(x, w, base, edge) {
        const y = edge - .025;
        box(drawer, w, edge - base - .008, .022, x, (base + edge) / 2, .216, .002);
        box(recess, w - .004, .034, .004, x, y - .003, .228);
        box(zinc, w - .006, .006, .017, x, y + .009, .237);
        box(pull, w - .006, .024, .009, x, y, .246, .0025);
        box(zinc, w - .009, .003, .005, x, y - .0105, .242);
    }
    front(0, .632, .764, .898);
    const edges = [.159, .439, .539, .639, .74];
    for (const x of [-.1665, .1665]) for (let i = 1; i < edges.length; i++)
        front(x, .302, edges[i - 1], edges[i]);

    pin(recess, .012, .003, 0, .928, .235, 'z');
    pin(pull, .010, .004, 0, .928, .237, 'z');
    box(recess, .002, .011, .001, 0, .928, .239);

    // Tubular side handle, recessed outlet strip, cord cleats and three turns of cable.
    for (const z of [-.159, .159]) {
        box(enamel, .005, .048, .05, .348, .886, z, .002);
        for (const y of [.87, .902]) pin(zinc, .003, .003, .351, y, z, 'x', 6);
        box(rubber, .017, .016, .022, .354, .788, z * .6);
        box(rubber, .006, .058, .023, .365, .788, z * .6, .002);
    }
    tube(enamel, [[.349,.886,.159],[.373,.886,.159],[.379,.886,.147],[.379,.886,.11],
        [.379,.886,-.11],[.379,.886,-.147],[.373,.886,-.159],[.349,.886,-.159]], .011);
    for (let i = 0; i < 3; i++) {
        const cord = [];
        for (let j = 0; j < 16; j++) {
            const a = j * Math.PI / 8;
            cord.push([.354 + .003 * i, .788 + (.027 + .008 * i) * Math.sin(a), (.119 + .007 * i) * Math.cos(a)]);
        }
        tube(recess, cord, .0036, true);
    }
    tube(recess, [[.36,.79,.13],[.358,.755,.149],[.354,.715,.149]], .0036);
    box(rubber, .016, .303, .049, .353, .566, .149, .004);
    for (let i = 0; i < 6; i++) {
        const y = .446 + i * .044;
        pin(enamel, .018, .003, .362, y, .149, 'x');
        for (const z of [.143,.155]) box(recess, .002, .008, .002, .364, y + .004, z);
        pin(recess, .0025, .002, .364, y - .008, .149, 'x');
    }

    // Swivel plates and yokes. Angle the front wheels slightly to show the hub rims.
    for (const x of [-.285, .285]) for (const z of [-.181, .181]) {
        const yaw = Math.sign(x) * (z > 0 ? .62 : -.32);
        box(zinc, .074, .006, .068, x, .122, z);
        pin(zinc, .028, .014, x, .112, z, 'y');
        pin(pull, .024, .009, x, .102, z, 'y');
        const wheel = (mat, g, offset, y) => add(mat, g.translate(offset, 0, 0).rotateY(yaw), x, y, z);
        const hub = (mat, radius, width, offset, sides = 28) =>
            wheel(mat, new T.CylinderGeometry(radius, radius, width, sides).rotateZ(Math.PI / 2), offset, .044);
        hub(rubber, .044, .033, 0);
        hub(zinc, .032, .036, 0);
        hub(recess, .026, .038, 0);
        hub(pull, .014, .04, 0);
        for (const side of [-1,1]) {
            wheel(zinc, folded(.005, .065, .029, .002), side * .023, .072);
            hub(pull, .010, .004, side * .026);
            hub(zinc, .006, .005, side * .029, 6);
        }
        if (z > 0) wheel(enamel, new T.BoxGeometry(.032, .006, .042).rotateX(.3).translate(0, 0, .043), 0, .084);
    }

    // Keep the entire workbench to one draw per finish, including the small hardware.
    for (const [material, parts] of batches) {
        const mesh = new T.Mesh(mergeGeometries(parts), material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
    }
    return group;
}
