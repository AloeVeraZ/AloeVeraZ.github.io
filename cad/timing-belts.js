import * as T from 'three';

const up=new T.Vector3(0,1,0);


// An open belt on two equal pulleys: two common tangents and two half circles.
// Distance is measured along the pitch line, so the teeth never stretch.
// With `tooth` ({pitch, height, base, offset}) its teeth stand on its inside and run with it; `offset`
// slides them along the belt to seat in the pulleys' grooves. `grooved` ({piece, joint, material}) cuts
// those grooves into a start pulley whose model has none at the belt, turning on `joint`.
export function timingBelt({start,end,radius,pitchRadius=radius,width,part,mount,batches,synthesize,tooth,grooved,showSlip=false,thickness=.00165,color=0xf39c48}) {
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
    function batch(geometry,color,material=new T.MeshStandardMaterial({color,side:T.DoubleSide})) {
        geometry.computeBoundingBox();
        const result={geometry,material,pieces:[]};batches.set(geometry.uuid,result);return result;
    }
    // Only the isolated pod needs a tracking mark and a flexible wrap.
    let flex, marker, lift=0, kick=0;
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
        if (showSlip) {
            const ink=batch(new T.BoxGeometry(.0026,width+.00035,thickness+.00025),0xffaf38);
            marker={part,joint:mount,box:new T.Box3(),matrix:new T.Matrix4(),cue:'kiwiBelt'};
            ink.pieces.push(marker);
            const positionAttr=geometry.attributes.position;
            const offsets=[];
            distances.forEach((distance,i)=>{
                frame(distance);
                const weight = T.MathUtils.smoothstep(position.clone().sub(start).dot(forward),0,straight);
                for (let j=0;j<4;j++) offsets[4*i+j]={normal:normal.clone().multiplyScalar(weight),weight};
            });
            flex = amount => {
                for (let i=0;i<offsets.length;i++) {
                    const {normal:v,weight}=offsets[i], shift=weight*kick;
                    positionAttr.setXYZ(i,vertices[3*i]+amount*v.x+shift*side.x,vertices[3*i+1],vertices[3*i+2]+amount*v.z+shift*side.z);
                }
                positionAttr.needsUpdate=true;
                ink.material.color.set(amount>.00025 ? 0xff4b35 : 0xffaf38);
            };
        }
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
    // The pulley's toothed rim at the belt: its tips meet the belt's inside, a groove the belt's tooth
    // shape for each pitch, the first where the belt's first tooth sits at rest.
    if (tooth && grooved) {
        const tip=radius-thickness, count=Math.round(2*Math.PI*pitchRadius/tooth.pitch), w=tooth.base/2*1.06, outline=[];
        for (let k=0;k<count*24;k++) {
            const a=2*Math.PI*k/(count*24), u=tip*(T.MathUtils.euclideanModulo(a+Math.PI/count,2*Math.PI/count)-Math.PI/count);
            const r=Math.abs(u)<w ? tip-tooth.height*1.04*Math.sqrt(1-(u/w)**2) : tip;
            outline.push(new T.Vector2(r*Math.cos(a),r*Math.sin(a)));
        }
        const shape=new T.Shape(outline), hole=new T.Path();
        hole.absarc(0,0,tip-tooth.height-.0008,0,2*Math.PI,true); shape.holes.push(hole);
        const geometry=new T.ExtrudeGeometry(shape,{depth:width*.96,bevelEnabled:false,curveSegments:48}).translate(0,0,-width*.48).rotateX(Math.PI/2);
        // In the pulley's own finish, not just its colour (a plain material left the grooves matte plastic).
        const rim=batch(geometry,null,grooved.material);
        const first=side.clone().applyAxisAngle(up,(tooth.offset||0)/pitchRadius);
        const matrix=new T.Matrix4().makeRotationAxis(up,Math.atan2(-first.z,first.x)).setPosition(start);
        rim.pieces.push({...grooved.piece,joint:grooved.joint,shell:false,matrix,box:geometry.boundingBox.clone().applyMatrix4(matrix)});
    }
    // A belt whose loop is not a whole number of pitches spaces its teeth a little apart; it runs one of
    // those spaces per groove, so its teeth stay in the grooves however far it turns.
    const lead=tooth ? length/teeth.pieces.length*Math.round(2*Math.PI*pitchRadius/tooth.pitch)/(2*Math.PI) : pitchRadius;
    const fromMotor = new T.Vector3();
    function contact(s) {
        frame(s);
        if (lift || kick) {
            const weight=T.MathUtils.smoothstep(fromMotor.subVectors(position,start).dot(forward),0,straight);
            position.addScaledVector(normal,lift*weight).addScaledVector(side,kick*weight);
        }
    }
    return (angle,slipping=0,impulse=0)=>{
        const phase=lead*angle;
        if (marker) {
            const rise = .00105*slipping;
            if (rise!==lift || kick!==impulse) { kick=impulse; flex(lift=rise); }
            contact(phase);
            marker.matrix.makeBasis(tangent,up,normal).setPosition(position.addScaledVector(normal,-thickness/2));
            marker.box.copy(part.box);
        }
        teeth?.pieces.forEach((piece,i,all)=>{
            contact(length*i/all.length+phase+(tooth.offset||0));
            piece.matrix.makeBasis(tangent,up,normal).setPosition(position.addScaledVector(normal,-thickness));
            piece.box.copy(teeth.geometry.boundingBox).applyMatrix4(piece.matrix);
        });
    };
}
