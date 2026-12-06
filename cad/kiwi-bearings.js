import * as T from 'three';

export function seatKiwiBearings(scene) {
    // V1's steering bearing is a 45 × 55 × 6 mm annulus. V2 retains its
    // occurrence and mating faces but exports no solid at that occurrence.
    const ring = new T.Shape(), bore = new T.Path();
    ring.absarc(0,0,.0275,0,2*Math.PI);
    bore.absarc(0,0,.0225,0,2*Math.PI,true);
    ring.holes.push(bore);
    const geometry = new T.ExtrudeGeometry(ring,{depth:.006,bevelEnabled:false,curveSegments:48}).rotateX(-Math.PI/2);
    const material = new T.MeshStandardMaterial({color:0x404040});
    const seats = [];
    scene.traverse(node => {
        if (node.userData.name?.startsWith('New bearing placeholder')) seats.push(node);
    });
    for (const seat of seats) {
        seat.userData.label = 'Pod steering bearing';
        seat.add(new T.Mesh(geometry,material));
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
}
