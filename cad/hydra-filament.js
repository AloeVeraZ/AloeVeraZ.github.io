import * as T from 'three';
import { dryer, REEL_RADIUS } from './sunlu.js';

// A single continuous length of silk PLA. Distances in the texture are
// measured in prints, with zero at the nozzle and positive toward the reel.
const PALETTE = [0xd62c57, 0xf05b23, 0xffbd22, 0x38bc87, 0x0997bd, 0x4955cd, 0x9d3cbd, 0xe13c92]
    .map(hex => new T.Color(hex));
const PERIOD = 2.6, PER_PRINT = 1.42, INSIDE = .326 / PER_PRINT;
const STRAND = .00175 / 2;

function colourAt(distance, out) {
    const t = T.MathUtils.euclideanModulo(distance, PERIOD) * PALETTE.length / PERIOD;
    const i = Math.floor(t);
    return out.copy(PALETTE[i]).lerp(PALETTE[(i + 1) % PALETTE.length], T.MathUtils.smoothstep(t - i, 0, 1));
}

// Update only the texture offset while feeding. The print uses a separate
// offset so its deposited layers retain their original colour through ejection.
function palette() {
    const canvas = Object.assign(document.createElement('canvas'), {width: 1024, height: 2});
    const ctx = canvas.getContext('2d'), c = new T.Color();
    for (let i = 0; i < canvas.width; i++) {
        ctx.fillStyle = '#' + colourAt(PERIOD * (i + .5) / canvas.width, c).getHexString();
        ctx.fillRect(i, 0, 1, 2);
    }
    const map = new T.CanvasTexture(canvas);
    map.wrapS = T.RepeatWrapping;
    map.colorSpace = T.SRGBColorSpace;
    map.repeat.x = 1 / PERIOD;
    return map;
}

export function silkFeed(rig, envMap) {
    const feed = palette(), printed = feed.clone(), coil = feed.clone(), colour = new T.Color();
    const winding = new T.MeshStandardMaterial({name: 'Silk winding', map: coil, color: 0xc4c4c4,
        metalness: .22, roughness: .32, envMap});
    const filament = new T.MeshStandardMaterial({name: 'Silk filament', map: feed, metalness: .24, roughness: .26,
        emissive: 0xffffff, emissiveMap: feed, emissiveIntensity: .14, envMap});
    const ptfe = new T.MeshStandardMaterial({name: 'Clear PTFE', color: 0xf2f5ff, envMap, roughness: .24,
        transparent: true, opacity: .21, depthWrite: false});
    const box = dryer(winding), spool = box.userData.spool, outlet = box.userData.out;
    box.position.set(.267, 0, .02); box.rotation.y = -.315;
    rig.add(box); box.updateMatrix();

    // Tangent from the front of the winding to a point just below the guide.
    // The last few millimetres turn vertically through the eyelet.
    const bend = outlet.clone().add(new T.Vector3(0, -.017, 0));
    const dy = bend.y - spool.position.y, r = REEL_RADIUS - STRAND;
    const angle = Math.atan2(bend.z, dy) + Math.acos(r / Math.hypot(dy, bend.z));
    const release = new T.Vector3(0, Math.cos(angle), Math.sin(angle)).multiplyScalar(r).add(spool.position);
    const throat = outlet.clone().add(new T.Vector3(0, -.01, 0));
    const tail = new T.CurvePath();
    tail.add(new T.CubicBezierCurve3(release, release.clone().lerp(bend, .8), bend, throat));
    tail.add(new T.LineCurve3(throat, outlet));
    const exit = outlet.clone().applyMatrix4(box.matrix);
    const inlet = new T.Vector3(.06, .55, -.2);
    const path = new T.CatmullRomCurve3([exit, exit.clone().add(new T.Vector3(0, .027, 0)),
        new T.Vector3(.266, .38, -.119), new T.Vector3(.19, .48, -.226),
        new T.Vector3(.085, .55, -.239), inlet]);
    const sleeve = new T.Mesh(new T.TubeGeometry(path, 80, .002, 12), ptfe);
    rig.add(sleeve);
    // The outside and inside use the same arc-length coordinate at their join.
    let distance = INSIDE;
    let pickup;
    for (const [curve, parent, steps, name] of [[path, rig, 80, 'Feed to printer'], [tail, box, 26, 'Reel to eyelet']]) {
        const geometry = new T.TubeGeometry(curve, steps, STRAND, 10), uv = geometry.attributes.uv;
        const span = curve.getLength() / PER_PRINT;
        for (let i = 0; i < uv.count; i++) uv.setX(i, distance + (1 - uv.getX(i)) * span);
        const strand = new T.Mesh(geometry, filament);
        strand.name = name; parent.add(strand);
        if (curve === tail) pickup = strand;
        distance += span;
    }
    // Only the free strand traverses the reel. Ease it into the straight
    // section below the fixed eyelet, keeping the tube round as it tilts.
    const strand = pickup.geometry.attributes, rest = strand.position.array.slice();
    const slope = new Float32Array(strand.uv.count), weight = new Float32Array(slope.length);
    const freeLength = tail.getLength() - .01;
    for (let i = 0; i < weight.length; i++) {
        const t = T.MathUtils.clamp((distance - strand.uv.getX(i)) * PER_PRINT / freeLength, 0, 1);
        weight[i] = 1 - T.MathUtils.smoothstep(t, 0, 1);
        slope[i] = 6 * t * (t - 1) / freeLength;
    }
    pickup.frustumCulled = false;
    const traverse = x => {
        for (let i = 0; i < weight.length; i++) {
            const k = x * slope[i];
            strand.position.setX(i, rest[3 * i] * Math.sqrt(1 + k * k) + x * weight[i]);
        }
        strand.position.needsUpdate = true;
        pickup.geometry.computeVertexNormals();
    };
    // Neighbouring windings carry a subtle spread of the upcoming dye.
    // Slide the palette with the pickup so the colours meet at every turn.
    const {position, uv} = spool.userData.coil.geometry.attributes;
    const spread = 4;
    for (let i = 0; i < uv.count; i++) uv.setX(i, distance + position.getX(i) * .001 * spread);
    return {
        box, inlet, winding, ptfe, filament, printed, radius: STRAND,
        // The head hose is parameterised in the opposite direction.
        headSpan: INSIDE,
        advance(fed) {
            // Time-lapse one winding traverse per print, clear of both flanges.
            const x = .018 * Math.sin(fed * 2 * Math.PI);
            traverse(x);
            feed.offset.x = (fed % PERIOD) / PERIOD;
            coil.offset.x = feed.offset.x - x * spread / PERIOD;
            spool.rotation.x = -fed * PER_PRINT / r;
        },
        startPrint(fed) { printed.offset.x = (fed % PERIOD) / PERIOD; },
        icon(fed) { return '#' + colourAt(fed, colour).getHexString(); }
    };
}
