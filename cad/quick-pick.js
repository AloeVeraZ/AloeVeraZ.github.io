import * as T from 'three';

// A pick tests a model's own meshes once the ray is through its box (trainui-room.js `reachOf`,
// floor-robots.js `hit`). The first time a model is such a candidate its drawn geometries each get a
// BVH (three-mesh-bvh, indirect: the index is left as it is and no copy made), one per idle moment, so
// later rays test a few triangles, not all of them. Until then the plain raycast answers, only slower.
let bvh = null;
// The room draws every frame, so an idle moment may never come: each build waits at most half a second.
const walked = new WeakMap(), queued = new WeakSet(), idle = go => window.requestIdleCallback ? requestIdleCallback(go, {timeout: 500}) : setTimeout(go, 1);
export function quick(object) {
    // Walked again at most every 2 s: a robot's own parts swap in for its merged copy after it is first seen.
    if (!object || performance.now() - (walked.get(object) ?? -1e9) < 2000) return;
    walked.set(object, performance.now());
    // A geometry rewritten in place (a cable's bend, the printer's ribbon, the odometry flexure) bumps its position's
    // version: its tree, built on the old shape, is dropped and the plain raycast answers for it from then on.
    bvh ??= import('./vendor/three-mesh-bvh.module.min.js').then(m => {
        T.Mesh.prototype.raycast = function (ray, hits) {
            const g = this.geometry;
            if (g.boundsTree && g.boundsTree.version !== g.attributes.position.version) g.boundsTree = null;
            return m.acceleratedRaycast.call(this, ray, hits);
        };
        return m;
    });
    bvh.then(({MeshBVH}) => {
        const walk = node => {
            if (!node.visible || node.userData.extra || node.userData.shell) return;
            const g = node.isMesh && node.geometry;
            // Small parts are quick to test as they are; leaves of 32 keep the tree a few bytes a triangle.
            if (g?.attributes.position && !queued.has(g) && (g.index ?? g.attributes.position).count > 768) queued.add(g), idle(() => { try { if (!g.boundsTree) (g.boundsTree = new MeshBVH(g, {indirect: true, targetLeafSize: 32})).version = g.attributes.position.version; } catch {} });
            node.children.forEach(walk);
        };
        walk(object);
    }).catch(() => {}); // no BVH: the plain raycast still picks
}
