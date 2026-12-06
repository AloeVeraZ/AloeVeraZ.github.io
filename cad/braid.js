import * as T from 'three';

// A braided nylon USB-C sleeve: two sets of flat strands wound opposite ways round the cable, over
// and under each other, each strand a few fine fibres side by side. One small tile, drawn once, that
// repeats along every lead and SIX times round it, for a TubeGeometry (uv x along, y round).
const AROUND = 6;
let tile = null;
function draw() {
    const size = 64, canvas = Object.assign(document.createElement('canvas'), {width: size, height: size});
    const g = canvas.getContext('2d'), shade = g.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const u = (x + .5) / size, v = (y + .5) / size, p = (u + v) * 2, q = (u - v + 1) * 2;
        const fa = p % 1, fb = q % 1, onA = (Math.floor(p) + Math.floor(q)) % 2 === 0;
        const f = onA ? fa : fb, along = onA ? fb : fa;
        // Raised in the middle of the strand, sunk where it dives under the other set; fibres across it.
        const h = Math.sin(Math.PI * f) * (.55 + .45 * Math.sin(Math.PI * along)) * (.82 + .18 * Math.sin(f * Math.PI * 8));
        const i = (y * size + x) * 4, c = Math.round(255 * Math.min(1, h));
        shade.data.set([c, c, c, 255], i);
    }
    g.putImageData(shade, 0, 0);
    tile = canvas;
}
// Its material for a lead `length` metres long and `radius` metres thick.
export function braided(colour, length, radius) {
    if (!tile) draw();
    const texture = new T.CanvasTexture(tile);
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.anisotropy = 8;
    // The raised fibres show lighter than the dark yarn sunk between them.
    const colourMap = texture.clone(); colourMap.colorSpace = T.SRGBColorSpace;
    const material = new T.MeshPhysicalMaterial({color: colour, map: colourMap, bumpMap: texture, bumpScale: 2.5, roughness: .78,
        sheen: .5, sheenRoughness: .5, sheenColor: 0x6a6a70});
    material.userData.braid = radius;
    return fitBraid(material, length);
}
// The weave kept the same size on a lead whose length changed (a lead re-routed as it moves).
export function fitBraid(material, length) {
    const pitch = 2 * Math.PI * material.userData.braid / AROUND, along = Math.max(1, Math.round(length / pitch));
    material.map.repeat.set(along, AROUND); material.bumpMap.repeat.set(along, AROUND);
    return material;
}
