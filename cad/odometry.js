import * as T from 'three';
import {joint,rotate} from './transmissions.js';

const up=new T.Vector3(0,1,0);
const center=part=>part.box.getCenter(new T.Vector3());

// The double torsion spring has a fixed center loop and two moving outer legs.
// Twist each winding progressively between its anchors, using the actual CAD wire.
function fitSpring(batch,piece,hinge,direction) {
    const source=batch.geometry, geometry=source.clone(), point=new T.Vector3();
    const normalMatrix=new T.Matrix3().getNormalMatrix(piece.matrix);
    const weights=[];
    for (const name of ['position','normal']) {
        const src=source.attributes[name], attr=new T.Float32BufferAttribute(new Float32Array(src.count*3),3);
        for (let i=0;i<src.count;i++) {
            point.fromBufferAttribute(src,i);
            if (name==='position') {
                point.applyMatrix4(piece.matrix);
                const axial=point.clone().sub(hinge.origin).dot(hinge.axis);
                weights.push(T.MathUtils.clamp((Math.abs(axial)-.002)/.0098,0,1));
            } else point.applyNormalMatrix(normalMatrix);
            attr.setXYZ(i,point.x,point.y,point.z);
        }
        geometry.setAttribute(name,attr);
    }
    // The cloned source bounds use quantized GLB coordinates. Positions below are in metres.
    geometry.boundingBox=null;
    const positions=geometry.attributes.position.array.slice(), normals=geometry.attributes.normal.array.slice();
    const position=geometry.attributes.position, normal=geometry.attributes.normal;
    piece.matrix.identity();
    let previous;
    return {geometry,update(angle) {
        if (angle===previous) return;
        previous=angle;
        for (let i=0;i<weights.length;i++) {
            const c=Math.cos(weights[i]*angle)-1, s=Math.sin(weights[i]*angle), j=3*i;
            const u=(positions[j]-hinge.origin.x)*direction.x+(positions[j+2]-hinge.origin.z)*direction.z;
            const v=positions[j+1]-hinge.origin.y, du=u*c+v*s;
            position.setXYZ(i,positions[j]+du*direction.x,positions[j+1]+v*c-u*s,positions[j+2]+du*direction.z);
            const nu=normals[j]*direction.x+normals[j+2]*direction.z, nv=normals[j+1], dn=nu*c+nv*s;
            normal.setXYZ(i,normals[j]+dn*direction.x,normals[j+1]+nv*c-nu*s,normals[j+2]+dn*direction.z);
        }
        position.needsUpdate=normal.needsUpdate=true;
        geometry.computeBoundingSphere();
    }};
}

export function fitOdometry(parts,batches,floorY,scene,pivot,distance) {
    const stations=parts.filter(p=>p.name.startsWith('3110-0001-0002 (0°)')).map(group=>{
        const child=re=>group.children.find(p=>re.test(p.name));
        const wheel=child(/^3624-4008-0032/), origin=center(wheel), radius=origin.y-wheel.box.min.y;
        const pins=group.children.filter(p=>p.name.includes('long pin')).sort((a,b)=>b.box.max.y-a.box.max.y);
        const arms=group.children.filter(p=>p.name.includes('control arm')).sort((a,b)=>b.box.max.y-a.box.max.y);
        const fixed=center(pins[0]), free=center(child(/short pin/));
        const dir=free.sub(fixed).setY(0);
        // Pin heads project different distances along their common axle.
        if (Math.abs(dir.x)>Math.abs(dir.z)) dir.z=0; else dir.x=0;
        const length=dir.length(), axis=up.clone().cross(dir.normalize());
        const hinges=pins.map(p=>joint(center(p),axis));
        const carrier={matrix:new T.Matrix4()}, axle=joint(origin,axis,carrier), focus=new Set();
        let base,spring;
        for (const batch of [...batches.values()]) for (const piece of [...batch.pieces]) {
            let c=piece.part;
            while (c && c.parent!==group) c=c.parent;
            if (!c) continue;
            base=piece.joint;
            const name=c.name;
            if (c===wheel || /V1\.0 (wheel adap|magnet)/.test(name) ||
                (name.startsWith('1601-0412') && piece.part.name.startsWith('IR'))) {
                piece.joint=axle;
                if (c===wheel && piece.part.name==='RollerTire') {
                    piece.tone=piece.part.parent.name==='Roller' ? 0xfcda8e : 0x528b94;
                }
            } else if (pins.includes(c) || arms.includes(c)) {
                piece.joint=hinges[Math.max(pins.indexOf(c),arms.indexOf(c))];
                piece.tone=0x859bab;
            } else if (name.includes(' spring ')) {
                const origin=center(pins[0]);
                origin.addScaledVector(axis,center(c).sub(origin).dot(axis));
                spring=fitSpring(batch,piece,{origin,axis},dir);
                piece.tone=0xf2ae44;
                batch.pieces.splice(batch.pieces.indexOf(piece),1);
                batches.set(spring.geometry.uuid,{geometry:spring.geometry,material:batch.material,pieces:[piece]});
            } else if (!(name.includes(' Mount ') || /^1601-0408-0003 v1(?: \([1-3]\))?$/.test(name))) {
                piece.joint=carrier;
            }
            // Show the back half of the wheel carrier and the fixed pivot bearings in section.
            if (piece.joint===axle || hinges.includes(piece.joint) || / spring |short pin| main body |^1601-0408/.test(name)) {
                focus.add(piece.part);
            }
        }
        hinges.forEach(h=>h.parent=base);
        return {group,origin,radius,length,dir,base,hinges,carrier,axle,spring,focus};
    });
    const forward=stations.find(m=>m.dir.z!==0), focusBox=forward.group.box.clone();
    focusBox.min.y=Math.min(focusBox.min.y,floorY);
    const stripHalf=distance*.19, rise=.0035;
    const height=z=>Math.abs(z)<stripHalf ? rise*(1+Math.cos(Math.PI*z/stripHalf))/2 : 0;
    const floorDrop=forward.origin.y-forward.radius-floorY;
    const restShift=Math.sqrt(forward.length**2-floorDrop**2)-forward.length;
    const stripZ=forward.origin.z+forward.dir.z*restShift+distance/2;
    // A narrow, rounded floor strip under only the forward tracker shows the spring travel.
    const shape=new T.Shape();
    shape.moveTo(-stripHalf,-.00025);
    for (let i=0;i<=48;i++) {
        const z=stripHalf*(i/24-1);
        shape.lineTo(z,height(z));
    }
    shape.lineTo(stripHalf,-.00025);
    const strip=new T.Mesh(new T.ExtrudeGeometry(shape,{depth:.023,bevelEnabled:false}),
        new T.MeshStandardMaterial({color:0x7e8995,roughness:.85}));
    strip.rotation.y=-Math.PI/2;
    strip.position.set(forward.origin.x+.0115,floorY,stripZ);
    strip.visible=false;
    scene.add(strip);

    const worldBox=new T.Box3();
    return {focus:forward.focus,direction:new T.Vector3(.9,.24,-1).normalize(),
        frame:body=>worldBox.copy(focusBox).applyMatrix4(body),
        pose(dx,dz,yaw,tour) {
            strip.visible=tour && dz>0;
            for (const m of stations) {
                const ground=m===forward && dx===0 ? height(m.origin.z+m.dir.z*restShift+dz-stripZ) : 0;
                const drop=m.origin.y-m.radius-floorY-ground;
                const angle=Math.asin(drop/m.length), shift=m.length*(Math.cos(angle)-1);
                for (const hinge of m.hinges) rotate(hinge,angle);
                m.spring.update(angle);
                m.carrier.matrix.makeTranslation(m.dir.x*shift,-drop,m.dir.z*shift).premultiply(m.base.matrix);
                const at=m.origin, turn=(at.z-pivot.z)*m.dir.x-(at.x-pivot.x)*m.dir.z;
                const onFloor=m.origin.y-m.radius-floorY;
                const restingShift=Math.sqrt(m.length*m.length-onFloor*onFloor)-m.length;
                const travel=dx*m.dir.x+dz*m.dir.z+yaw*turn+shift-restingShift;
                rotate(m.axle,travel/m.radius);
            }
        }};
}
