import * as T from 'three';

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

export function addPreviewGears(batches,pinion,spur,input,output) {
    const a=input.origin,b=output.origin;
    const module=2*Math.hypot(a.x-b.x,a.z-b.z)/(14+20);
    const facing=Math.atan2(a.z-b.z,b.x-a.x);
    for (const [source,j,teeth,phase,bore,width,hub] of [
        [pinion,input,14,facing,.0016,.00475,.0042],
        [spur,output,20,facing+Math.PI+Math.PI/20,.004,.006,.0075]
    ]) {
        const y=source.box.min.y,top=source.box.max.y;
        const ring=gearRing(teeth,module,bore,width);
        // Preserve the source mounting height and hub envelope.
        const sleeve=new T.Shape(),hole=new T.Path();
        sleeve.absarc(0,0,hub,0,Math.PI*2);
        hole.absarc(0,0,bore,0,Math.PI*2,true);sleeve.holes.push(hole);
        const boss=new T.ExtrudeGeometry(sleeve,{depth:top-y-width,bevelEnabled:false,curveSegments:28}).rotateX(-Math.PI/2);
        for (const [geometry,height] of [[ring,y],[boss,y+width]]) {
            geometry.computeBoundingBox();
            const matrix=new T.Matrix4().makeRotationY(phase).setPosition(j.origin.x,height,j.origin.z);
            const piece={part:source,joint:j,matrix,box:geometry.boundingBox.clone().applyMatrix4(matrix),tourOnly:true};
            const material=new T.MeshStandardMaterial({color:new T.Color(.88,.9,.93),metalness:1,roughness:.2}); // shiny aluminium, as every gear is (finish.js `gear`)
            batches.set(geometry.uuid,{geometry,material,pieces:[piece]});
        }
    }
}
