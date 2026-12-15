import * as T from 'three';
import { mergeGeometries } from './vendor/utils/BufferGeometryUtils.js';

// On two corners the STEP reduction tore the counterbores in the bottom
// plates. The other two still have the complete machined edges. Reflect the
// latter across the screw centres, keeping each carriage and joint in place.
function motorFoot(target, source, fromModel) {
    if (!target || !source) return;
    const split = (mesh, above) => {
        const frame = new T.Matrix4().multiplyMatrices(fromModel, mesh.matrixWorld);
        const g = mesh.geometry, index = g.index.array, v = new T.Vector3(), indices = [];
        for (let i = 0; i < index.length; i += 3) {
            // The gap between foot and arm is 80 mm. Same cut as dressHydra.
            const up = v.fromBufferAttribute(g.attributes.position, index[i]).applyMatrix4(frame).y > .15;
            if (up === above) indices.push(index[i], index[i + 1], index[i + 2]);
        }
        return g.clone().setIndex(indices);
    };
    const arm = split(target, true), foot = split(source, false);
    const local = fromModel.clone().multiply(target.matrixWorld).invert();
    const mirror = new T.Matrix4().makeScale(-1, 1, 1).setPosition(-.000304, 0, 0);
    foot.applyMatrix4(local.multiply(mirror).multiply(fromModel).multiply(source.matrixWorld));
    const idx = foot.index.array;
    for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
    target.geometry = mergeGeometries([arm, foot]);
}

// Each access hole cuts an angled face, with the higher one open at the
// top. Form its rim and bore as a continuous arc up to the screw seat.
function motorBores(mesh, modelWorld, side) {
    if (!mesh) return;
    const mirror = side < 0;
    const z = mirror ? .133537 : .133387, offset = mirror ? -.00928 : 0;
    const wall = mirror ? .129535 : .1295, seat = mirror ? .144986 : .144951;
    const surface = dz => wall + .76823 * dz;
    const low = .469613, high = .4843, top = .488643;

    // Replace the sloping face and just the triangles spanning mouth to
    // seat. The decimated inner walls otherwise cut through the new lips.
    const frame = modelWorld.clone().invert().multiply(mesh.matrixWorld);
    const g = mesh.geometry, p = g.attributes.position, v = new T.Vector3();
    const face = new Uint8Array(p.count), end = new Uint8Array(p.count);
    for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(frame);
        const x = v.x * side, y = v.y - offset, dz = v.z - z, d = x - surface(dz);
        if (Math.abs(d) < .00004) face[i] = 1;
        const r = Math.hypot(dz, y - (y < (low + high) / 2 ? low : high));
        if (r > .0045 && r < .0065) {
            if (Math.abs(d) < .0005) end[i] = 1;
            if (Math.abs(x - seat) < .00005) end[i] = 2;
        }
    }
    const old = g.index.array, keep = [];
    for (let i = 0; i < old.length; i += 3) {
        const a = old[i], b = old[i + 1], c = old[i + 2];
        if (face[a] && face[b] && face[c]) continue;
        if (end[a] && end[b] && end[c] && (end[a] | end[b] | end[c]) === 3) continue;
        keep.push(a, b, c);
    }

    // Work in (dz, y) on the face. The top edge clips the upper circle,
    // making it part of the outline. The lower circle is a closed hole.
    const position = [], index = [], segments = 48;
    const point = (dz, y) => new T.Vector2(dz, y);
    const add = (uv, x = surface(uv.x)) => position.push(side * x, uv.y + offset, z + uv.x);
    function arc(centre, r) {
        const start = Math.acos(Math.min(1, (top - centre) / r));
        return Array.from({length: segments + (start ? 1 : 0)}, (_, i) => {
            const angle = start + (Math.PI - start) * 2 * i / segments;
            return point(Math.sin(angle) * r, centre + Math.cos(angle) * r);
        });
    }
    const upper = arc(high, .0055), lower = arc(low, .0055);
    const outline = [point(-.008187, .456351), point(.007, .45635), point(.007, .46227),
        point(.01, .46527), point(.01, top), ...upper, point(-.008187, top)];
    for (const tri of T.ShapeUtils.triangulateShape(outline, [lower])) index.push(...tri);
    for (const uv of [...outline, ...lower]) add(uv);

    // Duplicate only at the bevel to keep a crisp circular highlight.
    for (const [rim, inner] of [[lower, arc(low, .00512)], [upper, arc(high, .00512)]]) {
        const depth = uv => surface(uv.x) + .0006;
        for (const bevel of [true, false]) {
            const base = position.length / 3;
            for (let i = 0; i < rim.length; i++) {
                if (bevel) add(rim[i]);
                add(inner[i], depth(inner[i]));
                if (!bevel) add(inner[i], seat);
                if (i === segments) break;
                const a = base + i * 2, b = base + ((i + 1) % rim.length) * 2;
                index.push(a, a + 1, b, b, a + 1, b + 1);
            }
        }
        // Join the two open ends of the scallop to the flat top.
        if (rim === upper) for (const i of [0, segments]) {
            const a = position.length / 3;
            add(rim[i]); add(inner[i], depth(inner[i])); add(inner[i], seat); add(rim[i], seat);
            const quad = [a, a + 1, a + 2, a, a + 2, a + 3];
            index.push(...(i ? quad : quad.reverse()));
        }
    }
    if (mirror) index.reverse();
    const bore = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(position, 3)).setIndex(index);
    bore.computeVertexNormals();
    bore.applyMatrix4(frame.invert());
    mesh.geometry = mergeGeometries([g.clone().setIndex(keep), bore]);
}

// Each front cup has a revolved fillet. Fit normals to its 27.5 mm arc
// where the simplified faces meet, leaving the flat seat and lip alone.
function smoothBowl(mesh, cx, fromModel) {
    if (!mesh) return;
    const frame = fromModel.clone().multiply(mesh.matrixWorld);
    const inverse = frame.clone().invert();
    const {position, normal} = mesh.geometry.attributes;
    const point = new T.Vector3(), n = new T.Vector3();
    for (let i = 0; i < position.count; i++) {
        point.fromBufferAttribute(position, i).applyMatrix4(frame);
        if (point.y < .221 || point.y > .248 || point.z < .079) continue;
        const x = point.x - cx, z = point.z - .101387, r = Math.hypot(x, z);
        const slope = .0089 - r, h = .248 - point.y;
        if (r < .0149 || Math.abs(Math.hypot(slope, h) - .0275) > .001) continue;
        n.fromBufferAttribute(normal, i).transformDirection(frame);
        if (n.y > .99 || (n.x * x + n.z * z) * slope / r + n.y * h < .024) continue;
        n.set(x * slope / r, h, z * slope / r).transformDirection(inverse);
        normal.setXYZ(i, n.x, n.y, n.z);
    }
}

// Turn the brass flange and boss in one piece with a through bore and
// bevelled lips. The socket heads in hydra-hardware ride the same bed.
function screwNuts(mesh) {
    if (!mesh) return;
    // The socket heads sit on an 8 mm pitch radius and need 2.4 mm clearance.
    const section = [[4, 0], [10.8, 0], [11, .2], [11, 3.25], [10.75, 3.5],
        [5.55, 3.5], [5.4, 3.65], [5.4, 7.2], [5.1, 7.5], [4.2, 7.5], [4, 7.3], [4, 0]];
    const shape = new T.LatheGeometry(section.map(([r, h]) => new T.Vector2(r * .001, h * .001)), 48);
    const feet = [[.1276, .215167, -.1545], [-.1279, .215, -.1545],
        [-.1279, .220509, .1013], [.1276, .220499, .1013]];
    mesh.geometry = mergeGeometries(feet.map(at => shape.clone().translate(...at)));
}

export function refineHydra(model) {
    const part = name => model.getObjectByName(name);
    const fromModel = model.matrixWorld.clone().invert();
    // Both front rails are steel. Only the right one keeps the circular
    // counterbores in lite, where it shares the white plastic's export tag.
    const right = part('SOLID002'), left = part('SOLID004');
    if (right && left) {
        right.material = left.material;
        if (left.geometry.index.count < right.geometry.index.count)
            left.geometry = right.geometry.clone().rotateY(Math.PI);
    }
    motorFoot(part('COMPOUND005'), part('SOLID003'), fromModel);
    motorFoot(part('COMPOUND003'), part('COMPOUND004'), fromModel);
    smoothBowl(part('COMPOUND005'), -.127991, fromModel);
    smoothBowl(part('Z_Carriage_Left(Mirror)'), .127687, fromModel);
    motorBores(part('1_X_A_Motor_Mount_(1)_(1)'), model.matrixWorld, 1);
    motorBores(part('1_X_A_Motor_Mount_(1)_(1)(Mirror)'), model.matrixWorld, -1);
    screwNuts(part('Scrappy_T8_flanges'));
    part('Scrappy_nut_screws')?.removeFromParent();
}
