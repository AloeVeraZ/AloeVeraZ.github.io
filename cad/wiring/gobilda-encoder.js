import * as T from 'three';
import {attacher,printed} from '../bought-parts.js';
const v=(...a)=>new T.Vector3(...a);

// 5000-0002-0001 assembly.STEP: the encoder pin housing is 12.30 × 6.30 mm,
// with two pairs of pins at 2.54 mm pitch. Seat the harness in the cap opening.
export function encoderPort(w,plan,slot,plugged=true) {
    const radial=v(Math.cos(plan.notch*Math.PI/180),0,Math.sin(plan.notch*Math.PI/180));
    const center=v(plan.cap[0],-72.6,plan.cap[1]).addScaledVector(radial,13);
    const group=new T.Group();
    group.userData.connectorOwner='5000-0002-0001_encoder_cap_(1)'+(plan.cap[0]>1?'_1':plan.cap[0]<-1?'_2':'');
    group.position.copy(center).multiplyScalar(.001);
    group.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(slot,v(0,1,0),slot.clone().cross(v(0,1,0))));
    const shell=(width,height,depth,y,color,x=0,z=0)=>{
        const m=new T.Mesh(new T.BoxGeometry(width/1000,height/1000,depth/1000),new T.MeshStandardMaterial({color,emissive:color,emissiveIntensity:.10}));
        m.position.set(x/1000,y/1000,z/1000);group.add(m);
    };
    // The opening is cut into the imported end cap. Its shroud and contacts sit behind the lip.
    for(const sign of [-1,1]) {
        shell(.8,2.1,6.3,1.1,0x292a2b,sign*5.75);
        shell(10.7,2.1,.7,1.1,0x292a2b,0,sign*2.8);
    }
    shell(10.7,.5,4.9,1.85,0x202124);
    // The receptacle sits in the stepped cutout; its narrow stem reaches the back wall.
    shell(3,7.2,2.4,5.7,0x292a2b);
    for(let i=0;i<4;i++) shell(.64,1.5,.64,.85,0xbcb7a5,(i-1.5)*2.54);
    const shoulderFace=-1.15; // exposed cable-entry face relative to the socket mouth, in mm
    if(plugged) {
        // The nose encloses the pin tips; the wider shoulder stops against the shroud.
        shell(10.4,1.8,4.8,.8,0xe7e2cf);
        const shoulderTop=.05;
        shell(11.3,shoulderTop-shoulderFace,5.5,(shoulderTop+shoulderFace)/2,0xe7e2cf);
    }
    w.add(group);
    return n=>center.clone().addScaledVector(slot,(n-1.5)*2.54).setY(center.y+shoulderFace+.2);
}


// The power pair emerges beside the JST housing in the same rear cap cutout.
export function powerExit(cap,angle,offset) {
    const a=angle*Math.PI/180, radial=v(Math.cos(a),0,Math.sin(a)), side=v(-radial.z,0,radial.x);
    const mouth=v(cap[0],-70.4,cap[1]).addScaledVector(radial,13).addScaledVector(side,offset);
    return [mouth,mouth.clone().setY(-75.4),mouth.clone().addScaledVector(radial,6).setY(-78)];
}

// Molded legend, viewed from below the motor, reading alongside the socket.
export function markMotorCaps(scene) {
    const attach=attacher(scene);
    for(const [suffix,angle] of [['',134],['_1',45],['_2',225]]) {
        const cap=scene.getObjectByName('5000-0002-0001_encoder_cap_(1)'+suffix);
        if(!cap) continue;
        const label=printed(15,22,ctx=>{
            ctx.font='bold 2.35px sans-serif';
            ['1 M−','2 M+','3 VCC','4 GND','5 Ch.A','6 Ch.B'].forEach((text,i)=>{
                const y=2.9+3.35*i;
                ctx.fillStyle='#161718';ctx.fillText(text,1.32,y+.14);
                ctx.fillStyle='#767779';ctx.fillText(text,1.2,y);
            });
        });
        if(!label) continue;
        const box=new T.Box3().setFromObject(cap,true);
        box.getCenter(label.position); label.position.y=box.min.y-.00012;
        const a=angle*Math.PI/180, x=v(-Math.cos(a),0,-Math.sin(a)), down=v(0,-1,0);
        label.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x,down,x.clone().cross(down)));
        label.position.addScaledVector(x,.0025);
        label.material.emissiveMap=label.material.map;
        label.material.emissive.setHex(0xffffff); label.material.emissiveIntensity=.4;
        attach(cap.name,'Motor end cap markings',label);
    }
}
