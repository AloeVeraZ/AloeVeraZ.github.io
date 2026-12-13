import * as T from 'three';
import {mergeGeometries} from './vendor/utils/BufferGeometryUtils.js';

// The V2 motion study uses a 14:20 external pair on the STEP's two shaft
// axes. Both gears share one module, calculated from measured center spacing.
function gearRing(teeth,module,bore,width) {
    const pitch=teeth*module/2, base=pitch*Math.cos(T.MathUtils.degToRad(20));
    const tip=pitch+module, root=pitch-1.25*module;
    const involute=r=>{const t=Math.sqrt(Math.max(0,(r/base)**2-1));return t-Math.atan(t);};
    const flank=r=>Math.PI/(2*teeth)+involute(pitch)-involute(r);
    const points=[];
    const point=(r,a)=>points.push(new T.Vector2(r*Math.cos(a),r*Math.sin(a)));
    for (let i=0;i<teeth;i++) {
        const a=i*2*Math.PI/teeth;
        point(root,a-Math.PI/teeth);
        point(root,a-flank(base));
        for (let j=0;j<=5;j++) {const r=T.MathUtils.lerp(base,tip,j/5);point(r,a-flank(r));}
        for (let j=5;j>=0;j--) {const r=T.MathUtils.lerp(base,tip,j/5);point(r,a+flank(r));}
        point(root,a+flank(base));
    }
    const shape=new T.Shape(points), hole=new T.Path();
    hole.absarc(0,0,bore,0,Math.PI*2,true);
    shape.holes.push(hole);
    return new T.ExtrudeGeometry(shape,{depth:width,bevelEnabled:false,curveSegments:20}).rotateX(-Math.PI/2);
}

// Only the tooth count changes. Retain the CAD hub, including the set screw
// socket, in its original pose. Trim the bore to meet the new ring at its face.
function gearHub(source,matrix,width) {
    const {attributes:{position,normal},index}=source.node.geometry;
    const local=matrix.clone().invert().multiply(source.matrix);
    const normalMatrix=new T.Matrix3().getNormalMatrix(local);
    const v=new T.Vector3(), vertices=[], normals=[], faces=[];
    for (let i=0;i<position.count;i++) {
        v.fromBufferAttribute(position,i).applyMatrix4(local);
        // The two levels of CAD detail quantize the shoulder slightly differently.
        vertices.push(v.x,v.y<=width+.00005 ? width : v.y,v.z);
        v.fromBufferAttribute(normal,i).applyNormalMatrix(normalMatrix);
        normals.push(v.x,v.y,v.z);
    }
    for (let i=0;i<index.count;i+=3) {
        const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
        if (Math.max(vertices[3*a+1],vertices[3*b+1],vertices[3*c+1])>width) faces.push(a,b,c);
    }
    return new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(vertices,3))
        .setAttribute('normal',new T.Float32BufferAttribute(normals,3)).setIndex(faces).toNonIndexed();
}

export function addPreviewGears(batches,pinion,spur,input,output) {
    const a=input.origin,b=output.origin;
    const module=2*Math.hypot(a.x-b.x,a.z-b.z)/(14+20);
    const facing=Math.atan2(a.z-b.z,b.x-a.x);
    for (const [source,j,teeth,phase,bore,width] of [
        [pinion,input,14,facing,.0016,.00476],
        [spur,output,20,facing+Math.PI+Math.PI/20,.004,.006]
    ]) {
        const matrix=new T.Matrix4().makeRotationY(phase).setPosition(j.origin.x,source.box.min.y,j.origin.z);
        const ring=gearRing(teeth,module,bore,width).deleteAttribute('uv');
        const geometry=mergeGeometries([ring,gearHub(source,matrix,width)]);
        geometry.computeBoundingBox();
        source.inspectionOnly=true;
        const piece={part:source.part,joint:j,matrix,box:geometry.boundingBox.clone().applyMatrix4(matrix),tourOnly:true};
        batches.set(geometry.uuid,{geometry,material:source.node.material,pieces:[piece]});
    }
}
