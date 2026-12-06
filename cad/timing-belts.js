import * as T from 'three';

const up=new T.Vector3(0,1,0);


// An open belt on two equal pulleys: two common tangents and two half circles.
// Distance is measured along the pitch line, so the index marks never stretch.
// With `tooth` ({pitch, height, base}) its teeth stand on its inside and run with it.
export function timingBelt({start,end,radius,pitchRadius=radius,width,part,mount,batches,synthesize,steering,tooth,thickness=.00165,color=0xf39c48}) {
    const forward=end.clone().sub(start).setY(0);
    const straight=forward.length();
    forward.normalize();
    const side=forward.clone().cross(up);
    const half=Math.PI*pitchRadius, length=2*straight+2*half;
    const position=new T.Vector3(),normal=new T.Vector3(),tangent=new T.Vector3();
    function frame(distance) {
        let s=T.MathUtils.euclideanModulo(distance,length);
        if (s<straight) {
            normal.copy(side); tangent.copy(forward); position.copy(start).addScaledVector(forward,s);
        } else if ((s-=straight)<half) {
            normal.copy(side).applyAxisAngle(up,s/pitchRadius);
            tangent.crossVectors(up,normal); position.copy(end);
        } else if ((s-=half)<straight) {
            normal.copy(side).negate(); tangent.copy(forward).negate(); position.copy(end).addScaledVector(forward,-s);
        } else {
            normal.copy(side).applyAxisAngle(up,Math.PI+(s-straight)/pitchRadius);
            tangent.crossVectors(up,normal); position.copy(start);
        }
        position.addScaledVector(normal,radius);
    }
    function batch(geometry,color) {
        geometry.computeBoundingBox();
        const material=new T.MeshStandardMaterial({color,side:T.DoubleSide});
        const result={geometry,material,pieces:[]};batches.set(geometry.uuid,result);return result;
    }
    if (synthesize) {
        const vertices=[], indices=[];
        const distances=[0,straight];
        for (let k=1;k<=32;k++) distances.push(straight+half*k/32);
        distances.push(2*straight+half);
        for (let k=1;k<32;k++) distances.push(2*straight+half+half*k/32);
        for (let i=0;i<distances.length;i++) {
            frame(distances[i]);
            for (const [radial,height] of [[0,-width/2],[0,width/2],[-thickness,width/2],[-thickness,-width/2]]) {
                vertices.push(position.x+normal.x*radial,position.y+height,position.z+normal.z*radial);
            }
            for (let j=0;j<4;j++) {
                const a=4*i+j,b=4*i+(j+1)%4,c=4*((i+1)%distances.length)+(j+1)%4,d=4*((i+1)%distances.length)+j;
                indices.push(a,b,d,b,c,d);
            }
        }
        const geometry=new T.BufferGeometry();
        geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
        geometry.setIndex(indices);geometry.computeVertexNormals();
        const band=batch(geometry,color);
        part.box.copy(geometry.boundingBox);
        band.pieces.push({part,joint:mount,box:part.box.clone(),matrix:new T.Matrix4()});
    }
    // A round tooth (half an ellipse across its base), as wide as the belt, its root on the belt's inside.
    let teeth=null;
    if (tooth) {
        const shape=new T.Shape(), w=tooth.base/2;
        shape.moveTo(-w,0);
        for (let k=1;k<=12;k++) shape.lineTo(-w*Math.cos(Math.PI*k/12),-tooth.height*Math.sin(Math.PI*k/12));
        const geometry=new T.ExtrudeGeometry(shape,{depth:width,bevelEnabled:false}).translate(0,0,-width/2).rotateX(Math.PI/2);
        teeth=batch(geometry,color);
        for (let i=Math.round(length/tooth.pitch);i>0;i--) teeth.pieces.push({part,joint:mount,box:new T.Box3(),matrix:new T.Matrix4()});
    }
    const marks=batch(new T.BoxGeometry(steering ? .0015 : .0011,width+.00025,.0019),steering?0x54301b:0xacfff0);
    const count=Math.max(4,Math.round(length/.017));
    for (let i=0;i<count;i++) marks.pieces.push({part,joint:mount,box:new T.Box3(),matrix:new T.Matrix4()});
    return angle=>{
        const phase=pitchRadius*angle;
        marks.pieces.forEach((piece,i)=>{
            frame(length*i/count+phase);
            piece.matrix.makeBasis(tangent,up,normal).setPosition(position);
            piece.box.copy(marks.geometry.boundingBox).applyMatrix4(piece.matrix);
        });
        teeth?.pieces.forEach((piece,i,all)=>{
            frame(length*i/all.length+phase);
            piece.matrix.makeBasis(tangent,up,normal).setPosition(position.addScaledVector(normal,-thickness));
            piece.box.copy(teeth.geometry.boundingBox).applyMatrix4(piece.matrix);
        });
    };
}
