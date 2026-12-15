import * as T from 'three';

// Break the sharp edge of an extruded sheet, including its drilled holes. The
// CAD already has a separate vertex on either side of the hard normal split.
// Inset the face, shorten the wall and bridge the two with those same vertices.
// This keeps every bore in the moving part, without an overlay or extra draws.
function cutEdges(geometry, width) {
    const {position, normal} = geometry.attributes;
    if (!geometry.index || !normal) return geometry;
    const bounds = new T.Box3().setFromBufferAttribute(position);
    const size = bounds.getSize(new T.Vector3()).toArray();
    const axis = size.indexOf(Math.min(...size)), mid = bounds.getCenter(new T.Vector3()).getComponent(axis);
    const half = size[axis] / 2;
    const v = new T.Vector3(), n = new T.Vector3(), points = new Map(), wall = new Map();
    const xyz = new T.BufferAttribute(new Float32Array(3 * position.count), 3);
    for (let i = 0; i < position.count; ++i) {
        v.fromBufferAttribute(position, i);
        xyz.setXYZ(i, v.x, v.y, v.z);
        const z = v.getComponent(axis) - mid;
        if (half - Math.abs(z) > width * .25) continue;
        const key = v.x + ',' + v.y + ',' + v.z;
        if (!points.has(key)) points.set(key, {slope: new T.Vector3(), sign: Math.sign(z)});
        const p = points.get(key);
        n.fromBufferAttribute(normal, i);
        const slope = Math.abs(n.getComponent(axis));
        if (slope > .99) p.face = i;
        else if (slope < .05) {
            p.slope.add(n.setComponent(axis, 0));
            wall.set(i, p);
        }
    }
    const index = geometry.index.array, triangles = [];
    for (let i = 0; i < index.length; i += 3) {
        for (let j = 0; j < 3; ++j) {
            const a = index[i+j], b = index[i+(j+1)%3], u = wall.get(a), w = wall.get(b);
            if (u?.face === undefined || w?.face === undefined || u.sign !== w.sign) continue;
            triangles.push(b, a, u.face, b, u.face, w.face);
            u.edges = (u.edges || 0) + 1;
            w.edges = (w.edges || 0) + 1;
        }
    }
    // Reduced exports can weld a corner. Leave an incomplete contour alone.
    if (!triangles.length) return geometry;
    for (const p of points.values()) {
        if (!p.edges) continue;
        if (p.edges !== 2) return geometry;
        v.fromBufferAttribute(position, p.face).addScaledVector(p.slope.normalize(), -width);
        xyz.setXYZ(p.face, v.x, v.y, v.z);
    }
    for (const [i, p] of wall) if (p.edges) {
        xyz.array[i*3+axis] -= width * p.sign;
    }
    const result = new T.BufferGeometry();
    for (const [name, attribute] of Object.entries(geometry.attributes)) result.setAttribute(name, attribute);
    result.setAttribute('position', xyz);
    return result.setIndex([...index, ...triangles]);
}

// All five drives go through the same detailed assembly, both on the shelf
// and in inspection. Work on batches after the shared STEP solids split.
export function finishDrivetrain(batches, id) {
    const chassis = id === 'mecanum' || id === 'swechanum';
    const differential = id === 'diffy-swerve' || id === 'gobilda-swerve';
    if (!chassis && !differential && id !== 'swerve') return;
    const edges = new Map();
    const steel = [...batches.values()].find(b => b.material.userData.finish === 'steel')?.material;
    for (const batch of batches.values()) {
        const {geometry, material, pieces} = batch, first = pieces[0];
        if (!first || first.wiring) continue;
        const name = first.part.name, finish = material.name;
        if (chassis && material.userData.finish === 'anodized' && /^3625-/.test(first.part.parent?.parent?.name)) {
            material.metalness = .7;
            material.roughness = .34;
        }
        if (chassis && /^ROLLER\b/i.test(first.part.parent?.name)) {
            // Roller assemblies include a rigid core and steel pins and shims.
            if (/^(?:Pin|Shim|2824-)\b/.test(name) && steel) batch.material = steel;
            if (/^RollerTire/.test(name)) material.roughness = .82;
            if (/^RollerCore/.test(name)) {
                batch.material = material.clone();
                batch.material.roughness = .48;
                batch.material.userData.finish = 'plastic';
            }
        }
        if (differential && material.transparent) {
            // Muted smoked sheet on the desk, clear unpigmented sheet on the chassis.
            material.roughness = id === 'gobilda-swerve' ? .064 : .04;
            if (id === 'gobilda-swerve') {
                const top = name.startsWith('Top Plate');
                material.color.setHex(top ? 0x747e88 : 0x434a55);
                material.opacity = top ? .34 : .55;
            }
        }
        if (id === 'swerve' && first.node?.userData.clear) {
            material.color.setHex(0xc3d0d8);
            material.roughness = .04;
            material.opacity = .23;
        }
        // Only break the flat, exposed plates. The countersunk pod sides,
        // long metal rails and thick A301 bases have their own relief cuts.
        const plate = differential ? /^(?:Top|Bottom) Plate/.test(name) || (material.transparent && /^Part /.test(name))
            : first.node?.userData.clear || (finish === '3003 sheet' && first.box.getSize(new T.Vector3()).y < .004);
        if (!plate || material.map) continue;
        if (!edges.has(geometry)) edges.set(geometry, cutEdges(geometry, .00013 / first.matrix.getMaxScaleOnAxis()));
        batch.geometry = edges.get(geometry);
    }
}
