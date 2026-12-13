import * as T from 'three';
import { mergeGeometries } from './vendor/utils/BufferGeometryUtils.js';

// CAD seats are 45 × 55 × 6 mm on Kiwi, 50 × 65 × 7 mm on the A301.
// Turn the cross section one band at a time for sharp bevels and smooth
// cylindrical walls. Both faces are exposed when the chassis flips.
const profiles = new Map();
function bearing(kiwi) {
    if (profiles.has(kiwi)) return profiles.get(kiwi);
    const [bore, rim, h] = kiwi ? [22.5, 27.5, 6] : [25, 32.5, 7];
    const w = (rim - bore) * .22, bevel = w * .16;
    const turn = section => {
        const p = section.map(([r,y]) => new T.Vector2(r/1000,y/1000));
        const geometry = mergeGeometries(p.slice(1).map((to,i) => new T.LatheGeometry([p[i],to],96)));
        geometry.normalizeNormals();
        return geometry;
    };
    const race = (a,b) => turn([
        [a,h-bevel],[a,bevel],[a+bevel,0],[b-bevel,0],[b,bevel],
        [b,h-bevel],[b-bevel,h],[a+bevel,h],[a,h-bevel]
    ]);
    const a=bore+w, b=rim-w;
    // Rubber dust seals sit just below the races, with a narrow lip at each
    // edge. Only the exposed faces are needed between the two steel walls.
    const bottom=[[a,.43],[a+.10,.26],[a+.26,.26],[a+.35,.34],
        [b-.35,.34],[b-.26,.26],[b-.10,.26],[b,.43]];
    const top=bottom.map(([r,y])=>[r,h-y]).reverse();
    const shape={outer:race(b,rim), inner:race(bore,a), seal:mergeGeometries([turn(bottom),turn(top)])};
    profiles.set(kiwi,shape);
    return shape;
}

function seatSpindle(seat) {
    const pair = seat.parent.children.filter(n => n.userData.name?.includes('535036'));
    const height = n => n.getWorldPosition(new T.Vector3()).y;
    const [upper,lower] = pair.sort((a,b) => height(b)-height(a));
    lower.userData.label = '3.175 mm spindle bearing';
    // Both occurrences have the V1 seat transforms. Only the lower race
    // meshes carry a second Hardware transform inside their occurrence.
    for (const race of lower.children) {
        const reference = upper.children.find(n => n.userData.name===race.userData.name);
        race.position.copy(reference.position);
        race.quaternion.copy(reference.quaternion);
    }
}

export function seatSteeringBearings(scene,id,envMap=null) {
    const kiwi = id==='kiwi-v1' || id==='kiwi-v2' || id==='kiwi-pod';
    if ((!kiwi && id!=='swerve' && id!=='swechanum') || scene.userData.steeringBearings) return;
    const seats = [];
    scene.traverse(node => {
        // Floor robots have already been dressed with the room reflection.
        envMap ??= node.material?.envMap;
        const name = node.userData.name;
        if (kiwi ? name?.startsWith('New bearing placeholder') : name?.startsWith('Bearing Placehodler v2')) seats.push(node);
    });
    if (!seats.length) return;
    scene.userData.steeringBearings = true;
    // Keep the race visible from underneath, where the steel reflects the
    // darkest part of the room. The narrower bevels still catch the lights.
    const steel = new T.MeshStandardMaterial({color:0xdce2eb,roughness:.30,metalness:.68,envMap,
        emissive:0x656d78,emissiveIntensity:.55});
    const rubber = new T.MeshStandardMaterial({color:0x313540,roughness:.57,envMap});
    steel.userData.finish='steel';
    rubber.userData.finish='rubber';
    const shape = bearing(kiwi);
    for (const seat of seats) {
        if (kiwi && id!=='kiwi-v1') seatSpindle(seat);
        // V2 has only the occurrence, V1 and the full A301 have a low poly
        // annulus under it. On the standalone A301 the seat itself is a mesh.
        seat.clear();
        seat.userData.label = 'Pod steering bearing';
        for (const [race,geometry] of Object.entries(shape)) {
            const material = race==='seal' ? rubber : steel;
            const node = seat.isMesh && race==='outer' ? seat : new T.Mesh(geometry,material);
            node.userData.bearingRace = race;
            if (node===seat) {
                node.geometry=geometry;
                node.material=material;
                // The local A301 axis is Z. Children share this orientation.
                node.rotateX(Math.PI/2);
            } else {
                if (!kiwi && !seat.isMesh) node.rotation.x=seat.userData.name.includes('Mirror') ? -Math.PI/2 : Math.PI/2;
                seat.add(node);
            }
        }
    }
}
