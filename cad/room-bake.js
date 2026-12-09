import * as T from 'three';

// The room's shell (walls, floor, trim, the window's joinery, the sheers, the door, shelves, frames, the
// radiator) carries the light that bounces round the room, baked in Cycles from the room itself
// (cad/blender/dump-room.js, then cad/blender/bake-room.py): textures/room-light.jpg, a lightmap of the
// indirect light alone, the lamps' own light and shadows staying live. Each baked mesh is found again by
// its key (`bakeKey`: vertex count and world box to the millimetre); a mesh whose key no longer matches
// (the room changed since the bake) stays as it is, unlit by the bake.
export const bakeKey = mesh => {
    const count = mesh.geometry?.attributes.position?.count;
    if (!count) return '';
    const box = new T.Box3().setFromObject(mesh);
    return [count, ...[...box.min.toArray(), ...box.max.toArray()].map(v => Math.round(v * 1000))].join(',');
};

// How bright the baked bounce shows, on top of what the bake stored (`scale` in room-light.json).
const STRENGTH = 1;

export function roomBake(scene) {
    const ready = Promise.all([fetch('textures/room-light.json').then(r => r.ok ? r.json() : Promise.reject(r.status)),
        fetch('textures/room-light.bin').then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status)),
        new T.TextureLoader().loadAsync('textures/room-light.jpg')]);
    ready.then(([info, bin, light]) => {
        light.colorSpace = T.SRGBColorSpace; light.channel = 1;
        // No mipmaps: a smaller one would mix each island with its neighbour's margin, and the light is smooth anyway.
        light.generateMipmaps = false; light.minFilter = T.LinearFilter;
        // One lit copy of each material, shared by every baked mesh that wore it. The copy follows its original as
        // it draws (maps that land late, colours set by the time of day); only the lightmap is its own.
        const lit = new Map(), seen = new Map(), intensity = Math.PI * info.scale * STRENGTH;
        const follow = (copy, from) => {
            copy.copy(from); copy.lightMap = light; copy.lightMapIntensity = intensity;
            if (seen.get(copy) !== from.version) { seen.set(copy, from.version); copy.needsUpdate = true; }
        };
        const litCopy = m => {
            if (!lit.has(m)) { const copy = m.clone(); follow(copy, m); lit.set(m, copy); }
            return lit.get(m);
        };
        const done = new Set();
        const pass = () => scene.traverse(o => {
            const ms = Array.isArray(o.material) ? o.material : [o.material];
            if (!o.isMesh || done.has(o) || !ms.every(m => m?.isMeshStandardMaterial)) return;
            const at = info.meshes[bakeKey(o)];
            if (!at) return;
            done.add(o);
            // The bake's UVs are one to a face corner: the geometry unshared to take them.
            const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
            if (g.attributes.position.count !== at[1] / 2) return;
            g.setAttribute('uv1', new T.BufferAttribute(new Float32Array(bin, at[0], at[1]), 2));
            o.geometry = g;
            const from = o.material, before = o.onBeforeRender;
            o.material = Array.isArray(from) ? from.map(litCopy) : litCopy(from);
            o.onBeforeRender = function (...args) {
                for (const m of Array.isArray(from) ? from : [from]) follow(lit.get(m), m);
                return before.apply(this, args);
            };
        });
        // Some of the room comes in late (the radiator, the frames, well after 8 s): looked over again every 2 s
        // until every baked mesh is found, or for two minutes.
        const all = Object.keys(info.meshes).length, start = performance.now();
        pass();
        const again = setInterval(() => { pass(); if (done.size >= all || performance.now() - start > 12e4) clearInterval(again); }, 2e3);
    }).catch(() => {});   // no bake: the room as it was
}
