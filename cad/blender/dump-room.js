// Dumps the room the CAD viewer draws, for nyc-window.py --room. Not part of the site.
// 1. Serve the site (python3 -m http.server 8862) and run a receiver that writes POSTed bodies to a
//    folder, answering CORS for http://localhost:8862, on 127.0.0.1:8899.
// 2. Open http://localhost:8862/cad/index.html?model=trainui-xl, wait for the room, keep the tab in
//    view (a hidden tab draws no frames), and paste this into the console.
// 3. Blender -b -P cad/blender/nyc-window.py -- --room <that folder> --cams room,front,oblique,sill
// It writes room.json (meshes in world space, materials, texture refs) and room.bin (the arrays and
// the textures as PNG). three.js's renderer keeps render() on each instance, so the scene is caught
// as it updates its matrices.
const T = await import('three');
const update = T.Object3D.prototype.updateMatrixWorld;
const caught = new Set();
T.Object3D.prototype.updateMatrixWorld = function (force) { if (this.isScene) caught.add(this); return update.call(this, force); };
await new Promise(r => setTimeout(r, 2000));
T.Object3D.prototype.updateMatrixWorld = update;
const scene = [...caught][0]; scene.updateMatrixWorld(true);

const parts = [], meshes = [], mats = new Map(), texs = new Map();
let offset = 0;
const push = a => { const b = a.buffer.slice(a.byteOffset, a.byteOffset + a.byteLength); const at = offset; parts.push(b); offset += b.byteLength; return [at, a.length]; };
const texId = t => {
    if (!t || !t.image) return null;
    if (texs.has(t.uuid)) return texs.get(t.uuid).id;
    const img = t.image, w = img.width || img.videoWidth, h = img.height || img.videoHeight;
    if (!w || !h) return null;
    const c = Object.assign(document.createElement('canvas'), {width: w, height: h});
    try { c.getContext('2d').drawImage(img, 0, 0); } catch { return null; }
    const id = texs.size;
    texs.set(t.uuid, {id, canvas: c, repeat: [t.repeat.x, t.repeat.y], offset: [t.offset.x, t.offset.y], wrap: t.wrapS === T.RepeatWrapping, flipY: t.flipY});
    return id;
};
const matId = m => {
    if (mats.has(m.uuid)) return mats.get(m.uuid).id;
    const d = {id: mats.size, type: m.type, name: m.name, color: m.color?.toArray(), roughness: m.roughness, metalness: m.metalness,
        emissive: m.emissive?.toArray(), emissiveIntensity: m.emissiveIntensity, opacity: m.opacity, transparent: m.transparent,
        transmission: m.transmission, ior: m.ior, clearcoat: m.clearcoat, side: m.side, vertexColors: m.vertexColors,
        map: texId(m.map), emissiveMap: texId(m.emissiveMap)};
    mats.set(m.uuid, d); return d.id;
};
const nm = new T.Matrix3(), v = new T.Vector3();
scene.traverse(o => {
    if (!o.isMesh || !o.visible) return;
    let hidden = false; o.traverseAncestors(a => { if (!a.visible) hidden = true; }); if (hidden) return;
    const g = o.geometry, pos = g.attributes.position;
    if (!pos || o.material.type === 'ShaderMaterial') return; // the old window's view
    const n = pos.count, P = new Float32Array(n * 3), N = g.attributes.normal ? new Float32Array(n * 3) : null;
    nm.getNormalMatrix(o.matrixWorld);
    for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); P.set([v.x, v.y, v.z], i * 3);
        if (N) { v.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(nm).normalize(); N.set([v.x, v.y, v.z], i * 3); }
    }
    const idx = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({length: n}, (_, i) => i);
    const uv = g.attributes.uv ? Float32Array.from({length: n * 2}, (_, i) => g.attributes.uv.getComponent(i >> 1, i & 1)) : null;
    const col = g.attributes.color ? Float32Array.from({length: n * 3}, (_, i) => g.attributes.color.getComponent((i / 3) | 0, i % 3)) : null;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    const groups = Array.isArray(o.material) && g.groups.length ? g.groups : [{start: 0, count: idx.length, materialIndex: 0}];
    const box = new T.Box3().setFromObject(o);
    meshes.push({name: o.name || o.parent?.name || '', P: push(P), N: N && push(N), uv: uv && push(uv), col: col && push(col), idx: push(idx),
        groups: groups.map(gr => ({start: gr.start, count: Math.min(gr.count, idx.length - gr.start), mat: matId(ms[gr.materialIndex] ?? ms[0])})),
        box: [box.min.toArray(), box.max.toArray()]});
});
const texList = [...texs.values()];
for (const t of texList) {
    const buf = await (await new Promise(r => t.canvas.toBlob(r, 'image/png'))).arrayBuffer();
    t.png = [offset, buf.byteLength]; parts.push(buf); offset += buf.byteLength; delete t.canvas;
}
await fetch('http://127.0.0.1:8899/room.json', {method: 'POST', body: JSON.stringify({meshes, mats: [...mats.values()], texs: texList})});
await fetch('http://127.0.0.1:8899/room.bin', {method: 'POST', body: new Blob(parts)});
console.log(`room dumped: ${meshes.length} meshes, ${mats.size} materials, ${texList.length} textures`);
