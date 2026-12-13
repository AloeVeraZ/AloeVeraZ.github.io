// TrainUI XL's STEP packs the three printed plates and their outer trim into
// COMPOUND. Split its triangle indices once, sharing the original vertex buffers.
import * as T from 'three';
import {solidGeometries} from './drivetrain.js';

function plates(board, body) {
    const source = body.geometry;
    const local = board.matrixWorld.clone().invert().multiply(body.matrixWorld);
    const points = Array.from({length: source.attributes.position.count}, (_, i) =>
        new T.Vector3().fromBufferAttribute(source.attributes.position, i).applyMatrix4(local).multiplyScalar(1000));
    const groups = [[], [], []], ab = new T.Vector3(), ac = new T.Vector3();
    for (const shell of solidGeometries(source)) {
        const indices = shell.index.array;
        // The trim wraps all three layers. It comes off with the faceplate.
        const trim = indices.some(i => points[i].z > 22.5);
        for (let i = 0; i < indices.length; i += 3) {
            const j = indices[i], k = indices[i + 1], l = indices[i + 2];
            const a = points[j], b = points[k], c = points[l];
            const low = Math.min(a.z, b.z, c.z), high = Math.max(a.z, b.z, c.z);
            // Two coincident faces at each joint. The forward normal belongs
            // to the piece behind the joint. Pi standoffs extend behind it.
            const forward = ab.subVectors(b, a).cross(ac.subVectors(c, a)).z > 0;
            const behind = z => high < z + .02 && (low < z - .02 || forward);
            const standoff = low > -4.7 && a.x > -68 && a.x < -37 && a.y < 70;
            const layer = trim || !behind(7.71) ? 2 : standoff || !behind(-.64) ? 1 : 0;
            groups[layer].push(j, k, l);
        }
    }
    return groups.map((indices, i) => {
        const g = new T.BufferGeometry();
        for (const [name, data] of Object.entries(source.attributes)) g.setAttribute(name, data);
        g.setIndex(indices);
        const part = body.clone(false);
        part.geometry = g;
        part.name = ['XL wall plate', 'XL middle plate', 'XL faceplate'][i];
        // Lift the shadow detail on the black prints while looking edge-on.
        part.material = body.material.clone();
        part.material.onBeforeCompile = body.material.onBeforeCompile;
        part.material.customProgramCacheKey = body.material.customProgramCacheKey;
        part.material.color.lerp(new T.Color(0x575468), .15);
        part.material.emissive.setHex(0x10101a);
        return part;
    });
}

export function trainCase(board) {
    const body = board.getObjectByName('COMPOUND');
    const [wall, middle, face] = plates(board, body);
    const moving = [];
    function carry(node, plate) {
        // The case, Pi and display each have different local axes.
        const outside = new T.Vector3(0, 0, 1).applyMatrix3(
            new T.Matrix3().setFromMatrix4((node.parent || body.parent).matrixWorld).invert());
        moving.push({node, home: node.position.clone(), outside, plate});
    }
    carry(middle, 1); carry(face, 2);
    board.traverse(node => {
        if (/^(RapberryPiZero|m2-x-|M2x6mm)/.test(node.name)) carry(node, 1);
        if (/^(display_|m3-insert-)/.test(node.name)) carry(node, 2);
    });
    let open = false;
    return (depth, front) => {
        if (open !== (front > 0)) {
            open = !open;
            body.visible = !open;
            if (open) body.parent.add(wall, middle, face);
            else body.parent.remove(wall, middle, face);
        }
        for (const {node, home, outside, plate} of moving)
            node.position.copy(home).addScaledVector(outside, plate === 1 ? depth : front);
    };
}
