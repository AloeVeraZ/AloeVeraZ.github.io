import * as T from 'three';

// The reduced STEP triangles leave long, uneven facets on the rolling surface.
// Turn the same section about the local X axle, with one smooth normal per
// vertex at the crown. The first and last rings meet the original hub.
function colsonTread(source) {
    const section = new Map(), p = source.attributes.position;
    for (let i = 0; i < p.count; i++) {
        const x = Math.round(p.getX(i) * 1e6) / 1e6;
        section.set(x, Math.hypot(p.getY(i), p.getZ(i)));
    }
    const profile = [...section].sort(([a], [b]) => a - b).map(([x, r]) => new T.Vector2(r, x));
    const tread = new T.LatheGeometry(profile, 144).rotateZ(-Math.PI / 2);
    // Two opposing witness marks are printed directly on the rubber. No
    // additional layer can flicker against it as the wheel turns.
    const points = tread.attributes.position;
    const colors = new T.BufferAttribute(new Float32Array(points.count * 3), 3);
    for (let i = 0; i < points.count; i++) {
        const ink = T.MathUtils.smoothstep(Math.abs(points.getY(i)), .001, .0025);
        const shade = .41 + .59 * ink;
        colors.setXYZ(i, shade, shade, shade);
    }
    return tread.setAttribute('color', colors);
}

// Metres, measured from the STEP roller pins and the outside of the tread.
export const omniRadius = .024995, pinRadius = .01795;

// The STEP combines both rows of rollers in one mesh. Reuse its hub and pins,
// turning the barrel profile independently about each of the eight pin axes.
function omniBarrel() {
    const end = [[.003618,.00885], [.003618,.00996], [.00368,.010025],
        [.00478,.010025], [.00492,.009984]];
    const section = end.map(([r,y]) => new T.Vector2(r,-y));
    for (let i = -10; i <= 10; i++) {
        const y = .009874 * i / 10;
        section.push(new T.Vector2(Math.sqrt(omniRadius ** 2 - y ** 2) - pinRadius, y));
    }
    for (const [r,y] of end.reverse()) section.push(new T.Vector2(r,y));
    const barrel = new T.LatheGeometry(section, 48);
    // A fine mould seam in the rubber makes lateral spin readable.
    const {position} = barrel.attributes;
    const colors = new T.BufferAttribute(new Float32Array(position.count * 3), 3);
    for (let i = 0; i < position.count; i++) {
        const shade = position.getZ(i) > 0 && Math.abs(position.getX(i)) < .0001 ? .58 : 1;
        colors.setXYZ(i, shade, shade, shade);
    }
    return barrel.setAttribute('color', colors);
}

// The STEP export shares some material IDs between wheel parts and hardware.
// Keep the original pivots and only dress primitives inside a wheel.
export function dressDiffyWheels(model, envMap = null) {
    function finish(color, roughness, kind) {
        const material = new T.MeshStandardMaterial({color, roughness, envMap, envMapIntensity: .2});
        material.userData.finish = kind;
        return material;
    }
    const hub = finish(0x1c1e22, .45, 'plastic');
    const green = finish(0x79b433, .68, 'tpu');
    const blue = finish(0x485c91, .68, 'tpu');
    const barrel = omniBarrel();
    blue.vertexColors = green.vertexColors = true;
    const colson = finish(0xa6a8a3, 1, 'rubber');
    colson.vertexColors = true;
    // Simulate light bounced from the pale field under the two overhead
    // spots. Otherwise the near side of the white tread shades to black.
    colson.emissive.setHex(0x575650);
    colson.envMapIntensity = 0;
    const core = finish(0x585a5c, .86, 'plastic');
    let tire;

    model.updateMatrixWorld(true);
    model.traverse(wheel => {
        const name = wheel.userData.name || '';
        const omni = name.startsWith('2in Omni 14mm Hex');
        if (!omni && !name.includes('Colson Wheel')) return;

        // Only the rollers or tire reach the full diameter in the local Y
        // direction. Mesh order and material numbers can change on packing.
        let tread, diameter = 0;
        for (const part of wheel.children) {
            if (!part.isMesh) continue;
            const geometry = part.geometry;
            if (!geometry.boundingBox) geometry.computeBoundingBox();
            const {min, max} = geometry.boundingBox;
            if (max.y - min.y > diameter) {
                diameter = max.y - min.y;
                tread = part;
            }
            part.material = omni ? hub : core;
        }
        if (!tread) return;
        if (omni) {
            // One corner of the physical robot used blue rollers, the rest green.
            const pivot = tread.geometry.boundingBox.getCenter(new T.Vector3());
            const center = pivot.clone().applyMatrix4(tread.matrixWorld);
            const rubber = center.x < 0 && center.y > 0 ? blue : green;
            wheel.remove(tread);
            for (let i = 0; i < 8; i++) {
                const angle = i * Math.PI / 4;
                const roller = new T.Mesh(barrel, rubber);
                roller.name = roller.userData.label = 'Omni roller';
                roller.position.set(pinRadius * Math.cos(angle), pinRadius * Math.sin(angle),
                    i % 2 ? -.00625 : .00625).add(pivot);
                roller.rotation.z = angle;
                wheel.add(roller);
            }
        } else {
            // Both exported hex bores are 9.474 degrees out of phase with
            // the axle. Turn the complete wheel to seat its flats.
            wheel.rotateX(T.MathUtils.degToRad(-9.474));
            tire ??= colsonTread(tread.geometry);
            tread.geometry = tire;
            tread.material = colson;
        }
    });
}
