import * as T from 'three';

// A socket head with its seat at the origin and its open hex facing +Y.
// The pocket is recessed so the six flats catch the light as the view moves.
function socketHead() {
    const position = [], normal = [], color = [], index = [];
    const vertex = (a, r, y, slope, shade = 1, face = a) => {
        const i = position.length / 3;
        position.push(r * Math.sin(a), y, r * Math.cos(a));
        normal.push(Math.sin(face) * Math.cos(slope), Math.sin(slope), Math.cos(face) * Math.cos(slope));
        color.push(shade, shade, shade);
        return i;
    };
    const half = Math.PI / 2, sixth = Math.PI / 3;
    const ring = (r, y, slope) => Array.from({length: 24}, (_, i) => vertex(i * sixth / 4, r, y, slope));
    const quad = (a, b, c, d) => index.push(a, b, c, a, c, d);
    const band = (lower, upper) => lower.forEach((a, i) => {
        const j = (i + 1) % lower.length;
        quad(a, lower[j], upper[j], upper[i]);
    });
    const base = ring(1, 0, 0), edge = ring(1, .9, 0), crown = ring(.9, 1, half);
    band(base, edge);
    band(edge, crown);
    const bottom = vertex(0, 0, .56, half, .035);
    for (let i = 0; i < 6; i++) {
        const a = i * sixth, b = a + sixth, inward = a + sixth / 2 + Math.PI;
        const start = vertex(a, .59, 1, half), end = vertex(b, .59, 1, half);
        for (let j = i * 4; j < i * 4 + 4; j++) index.push(crown[j], crown[(j + 1) % 24], start);
        index.push(start, crown[(i * 4 + 4) % 24], end);
        const left = vertex(a, .53, .94, 0, .45, inward), right = vertex(b, .53, .94, 0, .45, inward);
        const lowLeft = vertex(a, .53, .56, 0, .1, inward), lowRight = vertex(b, .53, .56, 0, .1, inward);
        quad(start, end, right, left);
        quad(left, right, lowRight, lowLeft);
        index.push(lowLeft, lowRight, bottom);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(position, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(normal, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(color, 3));
    return g.setIndex(index);
}

// All dimensions below are millimetres in the parked Hydra CAD frame.
// Instance separately on the rigid frame, moving gantry and lifting bed.
export function hydraHardware(rig, axis, bed, envMap) {
    const geometry = socketHead();
    const steel = new T.MeshStandardMaterial({
        color: 0xabb2bb, metalness: .76, roughness: .31, vertexColors: true, envMap
    });
    steel.name = 'Hydra socket steel';
    const fixed = [], gantry = [], lift = [];
    const up = new T.Vector3(0, 1, 0);
    const bolt = (list, x, y, z, direction, radius = 2.75, height = 3) => {
        const rotation = new T.Quaternion().setFromUnitVectors(up, direction);
        list.push(new T.Matrix4().compose(new T.Vector3(x, y, z).multiplyScalar(.001), rotation,
            new T.Vector3(radius, height, radius).multiplyScalar(.001)));
    };
    for (const side of [-1, 1]) {
        const railX = side > 0 ? 159.687 : -159.991;
        const motorX = railX - 32 * side;
        for (const front of [-1, 1]) {
            const facing = new T.Vector3(0, 0, -front);
            const railZ = front > 0 ? 120.387 : -173.613;
            const start = side === front ? 101.093 : 102.093;
            // Each MGN9 has 15 open holes on a 20 mm pitch. Four already
            // have M3x8s. Ignore the CAD's buried bores between the holes.
            for (const dy of [30, 70, 110, 150, 170, 190, 210, 230, 250, 270, 290])
                bolt(fixed, railX, start + dy, railZ, facing);

            const motorZ = front > 0 ? 101.387 : -154.613;
            for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
                // The motor's four M3s sit on a 31 mm square around the lead screw.
                bolt(fixed, motorX + dx * 15.5, 97.89, motorZ + dz * 15.5, up);
                // The carriage plates are drilled on 15 x 16 mm centres.
                // Narrow heads clear the side panels at x = +/-170 mm.
                bolt(lift, railX + dx * 7.5, (front > 0 ? 200.55 : 195.05) + dz * 8,
                    front > 0 ? 104.387 : -157.613, facing, 2.4, 2.5);
                const flangeY = front > 0 ? (side > 0 ? 223.999 : 224.009) : (side > 0 ? 218.667 : 218.5);
                const offset = 8 * Math.SQRT1_2;
                bolt(lift, (side > 0 ? 127.6 : -127.9) + dx * offset, flangeY,
                    (front > 0 ? 101.3 : -154.5) + dz * offset, up, 2.4, 2.5);
            }
            // Larger, shallow counterbores attach the bracket to both base extrusions.
            for (const d of [17.5, 32.5]) {
                const seat = d === 17.5 ? 97.89 : 98.09;
                bolt(fixed, motorX - side * d, seat, motorZ + front * 32, up, 4.55, 3);
                bolt(fixed, railX, seat, motorZ - front * (d + 1), up, 4.55, 3);
            }
        }
        // The upper brackets are staggered for the two belt levels. Their
        // counterbores enter sideways into the corner posts.
        for (const y of [469.61, 484.3])
            bolt(fixed, side > 0 ? 144.95 : -144.99, side > 0 ? y : y - 9.28, side > 0 ? 133.387 : 133.537,
                new T.Vector3(-side, 0, 0), 4.25, 5);
        for (let i = 0; i < 3; i++)
            bolt(fixed, side > 0 ? 160 : -160.14, 445.44, -146.613 + i * 20, up);
    }
    // MGN12 across X, fixed to the moving beam, clear of the sliding cart.
    const forward = new T.Vector3(0, 0, 1);
    for (let i = 0; i < 8; i++) bolt(gantry, -94.7 + 25 * i, 467.34, -6.083, forward);
    for (const [parent, matrices, name] of [[rig, fixed, 'frame'], [axis, gantry, 'gantry'], [bed, lift, 'bed']]) {
        const heads = new T.InstancedMesh(geometry, steel, matrices.length);
        heads.name = 'Hydra sockets ' + name;
        matrices.forEach((m, i) => heads.setMatrixAt(i, m));
        heads.receiveShadow = true;
        parent.add(heads);
    }
}
