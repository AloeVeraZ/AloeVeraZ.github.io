import * as T from 'three';
import { mergeGeometries, mergeVertices } from './vendor/utils/BufferGeometryUtils.js';

// The Simple Swerve as Aloe wants it seen: the chassis alone (its claw, upper frame, hub, motors and
// loose parts taken off, all of which hid it), and each differential pod's gears, exported as a few
// hundred coarse facets that read as lumps, built again as clean gears in the same places: the two
// rings (bevel teeth on their facing sides, spur teeth round their rims), the pinion between them and
// the spur driving the top ring. Tooth counts keep the ratios its simulation turns them by
// (transmissions.js DIFF: ring 64 / spur 20, ring face 32 / pinion 13).
const KEEP = /^9384_diffy_swerve/;
const RING = /^Involute_Bevel_2/, PINION = /^Involute_Bevel_1/, SPUR = /^Gear_\(2\)_\(1\)$/, BOTTOM_DRIVER = /^Motor_Bevel_2/;

export function tidyDiffy(model) {
    let top = null;
    model.traverse(n => { if (!top && n.children.some(c => KEEP.test(c.name))) top = n; });
    if (top) for (const child of [...top.children]) if (!KEEP.test(child.name)) child.removeFromParent();
    model.updateMatrixWorld(true);
    const meshes = [];
    model.traverse(n => { if (n.isMesh) meshes.push(n); });
    const world = n => new T.Box3().setFromObject(n).getCenter(new T.Vector3());
    // A pod's parts: the meshes under the same outermost "swerve pod" assembly.
    const podOf = n => { let pod = null; for (let p = n; p; p = p.parent) if (/^swerve_pod_rev/.test(p.name)) pod = p; return pod; };
    const pods = new Map();
    for (const m of meshes) {
        const pod = podOf(m); if (!pod) continue;
        if (!pods.has(pod)) pods.set(pod, {rings: [], pinion: null, spur: null, driver: null});
        const p = pods.get(pod);
        if (RING.test(m.name)) p.rings.push(m);
        else if (PINION.test(m.name)) p.pinion = m;
        else if (SPUR.test(m.name)) p.spur = m;
        else if (BOTTOM_DRIVER.test(m.name) || BOTTOM_DRIVER.test(m.parent?.name || '')) p.driver ||= m;
    }
    for (const {rings, pinion, spur, driver} of pods.values()) {
        if (rings.length !== 2 || !pinion) continue;
        const middle = world(rings[0]).add(world(rings[1])).multiplyScalar(.5);
        const pinionAt = world(pinion), spurAt = spur && world(spur), driverAt = driver && world(driver);
        // The ring nearer the spur meets it; the other the motor's gear.
        const upper = spurAt ? [...rings].sort((a, b) => world(a).distanceTo(spurAt) - world(b).distanceTo(spurAt))[0] : rings[0];
        const upperAt = world(upper);
        for (const ring of rings) remake(ring, ringGear(ring, pinionAt, ring === upper ? spurAt : driverAt));
        remake(pinion, pinionGear(pinion, middle));
        if (spur) remake(spur, spurGear(spur, upperAt));
    }
}

function remake(mesh, geometry) {
    if (!geometry) return;
    const solid = mergeVertices(geometry, 1e-7);
    solid.computeBoundingBox(); solid.computeBoundingSphere();
    mesh.geometry = solid;
}
// Unindexed, positions only: the pieces a gear is merged from.
const plain = g => { const n = g.index ? g.toNonIndexed() : g; for (const name of Object.keys(n.attributes)) if (name !== 'position') n.deleteAttribute(name); return n; };
const join = parts => { const g = mergeGeometries(parts.map(plain)); g.computeVertexNormals(); return g; };
// A point's place in a mesh's own frame.
const toLocal = (mesh, p) => mesh.worldToLocal(p.clone());
const measure = mesh => {
    const at = mesh.geometry.attributes.position, list = [];
    for (let i = 0; i < at.count; i++) list.push(new T.Vector3().fromBufferAttribute(at, i));
    return list;
};

// A spur outline: `teeth` teeth between root and tip, a gap centred on `gap` (radians), flanks bowed a
// little as an involute's are.
function outline(teeth, root, tip, gap = 0) {
    const pitch = 2 * Math.PI / teeth, pts = [];
    const polar = (r, a) => pts.push(new T.Vector2(Math.cos(a) * r, Math.sin(a) * r));
    for (let i = 0; i < teeth; i++) {
        const c = gap + (i + .5) * pitch;
        polar(root, c - .5 * pitch); polar(root, c - .36 * pitch);
        polar(root + (tip - root) * .35, c - .3 * pitch); polar(root + (tip - root) * .72, c - .22 * pitch);
        polar(tip, c - .14 * pitch); polar(tip, c); polar(tip, c + .14 * pitch);
        polar(root + (tip - root) * .72, c + .22 * pitch); polar(root + (tip - root) * .35, c + .3 * pitch);
        polar(root, c + .36 * pitch);
    }
    return new T.Shape(pts);
}
const hole = r => new T.Path().absarc(0, 0, r, 0, Math.PI * 2, true);
const extrude = (shape, depth) => new T.ExtrudeGeometry(shape, {depth: Math.max(1e-4, depth), curveSegments: 32, bevelEnabled: true, bevelThickness: .00025, bevelSize: .00025, bevelSegments: 1});
// A plain round section along z from z0 to z1.
const tube = (r, z0, z1) => extrude(new T.Shape().absarc(0, 0, r, 0, Math.PI * 2, false), z1 - z0 - .0005).translate(0, 0, z0 + .00025);

// A ring: its axis local z (its thin way), the bore, spur teeth round the rim and bevel teeth across the
// face toward the pinion, a gap of each set facing what meshes with it.
function ringGear(mesh, pinionWorld, driverWorld) {
    const pts = measure(mesh), box = new T.Box3().setFromPoints(pts), c = box.getCenter(new T.Vector3());
    const radius = p => Math.hypot(p.x - c.x, p.y - c.y);
    const outer = Math.max(...pts.map(radius)), bore = Math.min(...pts.map(radius)), thick = box.max.z - box.min.z;
    const pin = toLocal(mesh, pinionWorld), face = Math.sign(pin.z - c.z) || 1;
    const faceAt = Math.atan2(pin.y - c.y, pin.x - c.x);
    const drv = driverWorld ? toLocal(mesh, driverWorld) : null, rimAt = drv ? Math.atan2(drv.y - c.y, drv.x - c.x) : 0;
    const toothHigh = thick * .36, base = thick - toothHigh, root = outer - .0028;
    const rim = outline(64, root, outer, rimAt); rim.holes.push(hole(bore));
    const parts = [extrude(rim, base - .0005).translate(0, 0, .00025)];
    // The bevel teeth: 32 ridges from the bore's lip to inside the rim's roots, wider outward, tapered up.
    const teeth = 32, pitch = 2 * Math.PI / teeth, r0 = bore + .0012, r1 = root - .0012;
    for (let i = 0; i < teeth; i++) {
        const a = faceAt + (i + .5) * pitch, corner = (r, da, h) => new T.Vector3(Math.cos(a + da * pitch) * r, Math.sin(a + da * pitch) * r, base + h);
        parts.push(hexahedron([corner(r0, -.3, -.0002), corner(r1, -.3, -.0002), corner(r1, .3, -.0002), corner(r0, .3, -.0002),
            corner(r0, -.12, toothHigh), corner(r1, -.12, toothHigh), corner(r1, .12, toothHigh), corner(r0, .12, toothHigh)]));
    }
    const geometry = join(parts);
    // Built facing +z from z = 0; mirrored to face a pinion below it, and set on the ring's place.
    if (face < 0) { geometry.scale(1, 1, -1); flipWinding(geometry); geometry.translate(0, 0, thick); }
    geometry.translate(c.x, c.y, box.min.z);
    geometry.computeVertexNormals();
    return geometry;
}

// The pinion: a toothed cone whose apex is the rings' middle on the steering axis, over the stretch the
// old one's teeth covered, and its hub past them as a plain round section; built along +z and set on
// its axis.
function pinionGear(mesh, middleWorld) {
    const pts = measure(mesh), apex = toLocal(mesh, middleWorld);
    const centre = new T.Box3().setFromPoints(pts).getCenter(new T.Vector3());
    const axis = centre.clone().sub(apex).normalize();
    const along = p => p.clone().sub(apex).dot(axis), off = p => p.clone().sub(apex).addScaledVector(axis, -along(p)).length();
    const s = pts.map(along), r = pts.map(off), tipR = Math.max(...r);
    const toothed = s.filter((_, i) => r[i] > tipR * .8), teethFrom = Math.min(...toothed), teethTo = Math.max(...toothed);
    const far = Math.max(...s), near = Math.min(...s), scale = d => d / teethTo, steps = 7;
    const profile = outline(13, tipR - .0024, tipR, Math.PI / 13).getPoints();
    const loops = [];
    for (let k = 0; k <= steps; k++) {
        const d = teethFrom + (teethTo - teethFrom) * k / steps;
        loops.push(profile.map(p => new T.Vector3(p.x * scale(d), p.y * scale(d), d)));
    }
    const parts = [skin(loops), cap(loops[0], true), cap(loops[steps], false)];
    const past = r.filter((_, i) => s[i] > teethTo + .0005);
    if (far > teethTo + .001) parts.push(tube(Math.max(.002, Math.min(tipR * .6, ...past.length ? [Math.max(...past)] : [tipR * .5])), teethTo, far));
    if (near < teethFrom - .001) parts.push(tube(Math.max(.002, tipR * scale(teethFrom) * .55), near, teethFrom));
    const geometry = join(parts);
    geometry.applyMatrix4(new T.Matrix4().makeBasis(...frame(axis)).setPosition(apex));
    geometry.computeVertexNormals();
    return geometry;
}

// The spur on the top motor's shaft: teeth where the old one was widest, its hub and shaft round.
function spurGear(mesh, ringWorld) {
    const pts = measure(mesh), box = new T.Box3().setFromPoints(pts), c = box.getCenter(new T.Vector3());
    const r = pts.map(p => Math.hypot(p.x - c.x, p.y - c.y)), tipR = Math.max(...r);
    const ring = toLocal(mesh, ringWorld), toward = Math.atan2(ring.y - c.y, ring.x - c.x);
    // 1 mm slices along the axis: those reaching past 85% of the tip are the teeth.
    const runs = [];
    for (let z = box.min.z; z < box.max.z - 1e-5; z += .001) {
        const z1 = Math.min(box.max.z, z + .001), inside = r.filter((_, i) => pts[i].z >= z - 1e-5 && pts[i].z <= z1 + 1e-5);
        const reach = inside.length ? Math.max(...inside) : 0, kind = reach > tipR * .85 ? 'teeth' : 'round', last = runs[runs.length - 1];
        if (last && last.kind === kind) { last.z1 = z1; last.r = Math.max(last.r, reach); } else runs.push({z0: z, z1, r: reach, kind});
    }
    const parts = runs.map(run => run.kind === 'teeth'
        ? extrude(outline(20, tipR - .0024, tipR, toward + Math.PI / 20), run.z1 - run.z0 - .0005).translate(0, 0, run.z0 + .00025)
        : tube(Math.max(.002, run.r), run.z0, run.z1));
    const geometry = join(parts);
    geometry.translate(c.x, c.y, 0);
    geometry.computeVertexNormals();
    return geometry;
}

// Axes x, y, z for a frame whose z is `axis`.
function frame(axis) {
    const z = axis.clone().normalize(), x = new T.Vector3(1, 0, 0);
    if (Math.abs(x.dot(z)) > .9) x.set(0, 1, 0);
    x.addScaledVector(z, -x.dot(z)).normalize();
    return [x, new T.Vector3().crossVectors(z, x), z];
}
// Eight corners (bottom four, then top four, each counter-clockwise from above) as a closed solid.
function hexahedron(p) {
    const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]], at = [];
    for (const [a, b, c, d] of quads) for (const i of [a, b, c, a, c, d]) at.push(...p[i].toArray());
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(at, 3));
    return g;
}
// The side between successive loops of the same number of points.
function skin(loops) {
    const at = [];
    for (let k = 0; k < loops.length - 1; k++) {
        const a = loops[k], b = loops[k + 1];
        for (let i = 0; i < a.length; i++) {
            const j = (i + 1) % a.length;
            for (const p of [a[i], a[j], b[j], a[i], b[j], b[i]]) at.push(p.x, p.y, p.z);
        }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(at, 3));
    return g;
}
// A loop closed flat (it lies at one z), facing -z (`back`) or +z.
function cap(loop, back) {
    const g = plain(new T.ShapeGeometry(new T.Shape(loop.map(p => new T.Vector2(p.x, p.y)))).translate(0, 0, loop[0].z));
    if (back) flipWinding(g);
    return g;
}
function flipWinding(g) {
    if (g.index) { const a = g.index.array; for (let i = 0; i < a.length; i += 3) [a[i + 1], a[i + 2]] = [a[i + 2], a[i + 1]]; g.index.needsUpdate = true; return; }
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i += 3) {
        const x = p.getX(i + 1), y = p.getY(i + 1), z = p.getZ(i + 1);
        p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)); p.setXYZ(i + 2, x, y, z);
    }
    p.needsUpdate = true;
}
