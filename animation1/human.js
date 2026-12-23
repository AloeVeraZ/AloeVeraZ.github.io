import * as T from 'three';

// Surface samples and walk adapted from Grab3D's CC0 "man-rigged" asset.
// https://grab3d.com/dl/man-rigged/man-rigged.glb
// The first 15,000 points cover the body, followed by 6,000 extra face
// and hair samples and 3,100 extra samples for the reaching hand.
async function readSamples() {
    const response=await fetch(new URL('./human.bin',import.meta.url));
    if(!response.ok) throw new Error('Could not load the figure');
    return response.arrayBuffer();
}
// WebKit can cancel an in-flight preload when reloading this path. A short
// delay lets an outgoing document unload and retries a transient interruption.
const data=await readSamples().catch(async error=>{
    if(!(error instanceof TypeError)) throw error;
    await new Promise(resolve=>setTimeout(resolve,180));
    return readSamples();
});
const [count,bones,frames]=new Uint32Array(data,0,3);
const keys=new Float32Array(data,12,frames*bones*7);
const offset=12+keys.byteLength;
const xyz=new Int16Array(data,offset,count*3);
const normal=new Int8Array(data,offset+6*count,count*3);
const tones=Float32Array.from(new Uint8Array(data,offset+9*count,count),v=>v/255);
const indices=new Uint8Array(data,offset+10*count,count*3);
const weights=new Uint8Array(data,offset+13*count,count*2);
const positions=new Float32Array(count*3),normals=new Float32Array(count*3);
const eye=new T.Vector3(),eye2=new T.Vector3(),head=new T.Vector3(),hand=new T.Vector3();

// Hip, legs, spine, arms, neck, head, then five chains of three phalanges.
const parents=[-1,0,1,2,3,0,5,6,7,0,9,10,11,12,13,14,11,16,17,18,11,20,
    15,22,23,15,25,26,15,28,29,15,31,32,15,34,35];
const joints=parents.map(parent=>({
    parent,world:new T.Matrix4(),inverse:new T.Matrix4(),skin:new T.Matrix4(),
    bind:new T.Quaternion()
}));
const {smoothstep:S}=T.MathUtils;
const shaft=new T.Vector3(0,1,0);
const unit=new T.Vector3(1,1,1),rotation=new T.Quaternion(),euler=new T.Euler();
function frame(){
    return {p:new T.Vector3(),q:new T.Quaternion()};
}
const base=frame(),next=frame(),mix=frame();
function read(out,i,key){
    const k=7*(key*bones+i);
    out.p.fromArray(keys,k);
    out.q.fromArray(keys,k+3);
}
function blend(out,b,amount){
    out.p.lerp(b.p,amount);
    out.q.slerp(b.q,amount);
}
function jointAt(i,bind=false){
    const joint=joints[i];
    joint.world.compose(base.p,base.q,unit);
    if(joint.parent!==-1)joint.world.premultiply(joints[joint.parent].world);
    if(bind)joint.inverse.copy(joint.world).invert();
    joint.skin.multiplyMatrices(joint.world,joint.inverse);
}
for(let i=0;i<bones;i++){
    read(base,i,0);
    jointAt(i,true);
    joints[i].bind.setFromRotationMatrix(joints[i].world).normalize();
}

// Joint axes vary across the imported rig. Express a swing in the upright
// figure's coordinates, then take it into this bone's parent frame.
const inverse=new T.Quaternion();
function swing(i,x,y=0,z=0){
    const bind=joints[parents[i]].bind;
    rotation.setFromEuler(euler.set(x,y,z,'ZXY'));
    rotation.multiply(bind).premultiply(inverse.copy(bind).invert());
    base.q.premultiply(rotation);
}

// Lower the pelvis into the last planted step. Solve each knee on the
// original two bone lengths, leaving the ankle, sole and toes undisturbed.
const hip=new T.Vector3(),knee=new T.Vector3(),ankle=new T.Vector3(),drop=new T.Vector3();
const axis=new T.Vector3(),pole=new T.Vector3(),bend=new T.Vector3(),bone=new T.Vector3();
const correction=new T.Matrix4();
function shift(i){
    const joint=joints[i];
    joint.world.premultiply(correction);
    joint.skin.multiplyMatrices(joint.world,joint.inverse);
}
function crouch(amount){
    drop.set(0,-.226*amount,-.102*amount);
    for(const i of [1,5]){
        hip.setFromMatrixPosition(joints[i].world);
        knee.setFromMatrixPosition(joints[i+1].world);
        ankle.setFromMatrixPosition(joints[i+2].world);
        const a=knee.distanceTo(hip),b=knee.distanceTo(ankle);
        // Preserve the bend plane of each moving leg through the blend.
        axis.subVectors(ankle,hip).normalize();
        pole.subVectors(knee,hip);
        pole.addScaledVector(axis,-axis.dot(pole)).normalize();
        axis.subVectors(ankle,hip).sub(drop);
        const length=axis.length(),along=(a*a-b*b+length*length)/(2*length);
        axis.normalize();
        pole.addScaledVector(axis,-axis.dot(pole)).normalize();
        bend.copy(hip).add(drop).addScaledVector(axis,along)
            .addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
        rotation.setFromUnitVectors(bone.subVectors(knee,hip).normalize(),
            axis.subVectors(bend,hip).sub(drop).normalize());
        correction.makeRotationFromQuaternion(rotation)
            .setPosition(bone.copy(hip).applyQuaternion(rotation).negate().add(hip).add(drop));
        shift(i);
        rotation.setFromUnitVectors(bone.subVectors(ankle,knee).normalize(),
            axis.subVectors(ankle,bend).normalize());
        correction.makeRotationFromQuaternion(rotation)
            .setPosition(bone.copy(ankle).applyQuaternion(rotation).negate().add(ankle));
        shift(i+1);
    }
    correction.makeTranslation(drop.x,drop.y,drop.z);
    shift(0);
    for(let i=9;i<bones;i++)shift(i);
}

function deform(plant){
    for(let i=0,k=0;i<count;i++,k+=3){
        const x=xyz[k]/16384,y=xyz[k+1]/16384,z=xyz[k+2]/16384;
        const a=normal[k],b=normal[k+1],c=normal[k+2];
        let px=0,py=0,pz=0,nx=0,ny=0,nz=0;
        const w=weights[2*i],u=weights[2*i+1];
        for(let j=0;j<3;j++){
            const weight=j===0?w:j===1?u:255-w-u;
            if(!weight)continue;
            const m=joints[indices[k+j]].skin.elements;
            px+=weight*(m[0]*x+m[4]*y+m[8]*z+m[12]);
            py+=weight*(m[1]*x+m[5]*y+m[9]*z+m[13]);
            pz+=weight*(m[2]*x+m[6]*y+m[10]*z+m[14]);
            nx+=weight*(m[0]*a+m[4]*b+m[8]*c);
            ny+=weight*(m[1]*a+m[5]*b+m[9]*c);
            nz+=weight*(m[2]*a+m[6]*b+m[10]*c);
        }
        // Some tread samples also carry shin weights. Keep the flat soles
        // at their rest anchors during impact, fading upward into the cuff.
        if(plant && y<.10){
            const grip=plant*(1-S(y,.035,.10));
            px+=grip*(255*x-px);
            py+=grip*(255*y-py);
            pz+=grip*(255*z-pz);
        }
        positions[k]=px/255;positions[k+1]=py/255;positions[k+2]=pz/255;
        const length=Math.sqrt(nx*nx+ny*ny+nz*nz)||1;
        normals[k]=nx/length;normals[k+1]=ny/length;normals[k+2]=nz/length;
    }
    hand.set(.49532,.92232,-.03471).applyMatrix4(joints[15].skin);
    const skull=joints[21].skin;
    eye.set(-.0305,1.661,.0635).applyMatrix4(skull);
    eye2.set(.0305,1.661,.0635).applyMatrix4(skull);
    head.set(0,1.64,.065).applyMatrix4(skull);
}

// Key 0 is the bind pose, 1 is relaxed, and 4–28 cover one complete 1.2 s stride.
// Key 29 brings the shoulder forward, extends the arm and opens the hand.
function pose(seconds,walkSeconds=0,walking=0,falling=0,hit=0,reach=0){
    const t=seconds;
    const f=T.MathUtils.euclideanModulo(walkSeconds/1.2-.04,1)*25;
    const k=Math.floor(f),a=f-k;
    const load=S(t,8.84,9.18);
    const gather=load*(1-S(t,9.18,9.42));
    // Keep upward velocity through toe-off, when the film takes over the
    // flight path. The shoulders start to uncoil before the legs extend.
    const squat=load*(1-T.MathUtils.clamp((t-9.18)/.24,0,1)**3);
    // A brief flex as the shoes pass through the water, without planting.
    const air=S(t,9.42,9.77)*(1-S(t,9.80,10.16));
    const landing=1-T.MathUtils.clamp((t-10.17)/.15,0,1);
    const absorb=.27*(1-landing**2.5)*(1-S(t,10.32,10.61));
    const push=S(t,9.06,9.46);
    const leadArm=S(t,9.18,9.46)*(1-S(t,9.47,9.77));
    const backswing=S(t,8.84,9.11)*(1-push);
    const brace=S(t,9.45,9.96)*(1-S(t,10.25,10.68));
    const dive=S(t,10.25,10.92);
    const release=falling*S(t,10.32,10.51);
    const drive=push*(1-S(t,9.57,10.19))+dive;
    const tuck=S(t,10.33,10.67)*(1-S(t,10.69,11.49));
    // Let one knee trail the other after the tuck. Open the far arm
    // first so the head leads and both arms have distinct silhouettes.
    const open=S(t,10.75,11.51)*(1-S(t,11.82,12.67));
    const trail=S(t,10.66,11.41)*(1-S(t,11.93,12.89));
    const idle=(1-walking)*(1-falling),breath=Math.sin(t*2.38)*idle;
    for(let i=0;i<bones;i++){
        read(base,i,1);
        if(walking>0){
            read(next,i,4+k);read(mix,i,4+(k+1)%25);
            blend(next,mix,a);
            blend(base,next,walking);
        }
        if(t>8.84 && i<22){
            const side=i<5 || (i>=12 && i<=15) ? 1 : -1;
            const sway=Math.sin(3.7*t+side);
            if(i===1||i===5)swing(i,-(.54+.37*side)*air-(1.02+.24*side)*tuck+
                release*(.07+.105*sway)+.29*trail*side,0,side*(.067*release+.06*air));
            if(i===2||i===6)swing(i,(.92+.11*side)*air+(1.44+.14*side)*tuck+
                release*(.18+.08*sway)+(side<0 ? .52 : .035)*trail);
            if(i===3||i===7)swing(i,.29*air+.52*S(t,10.36,10.68));
            if(i===9)swing(i,.53*gather+.08*drive+.44*absorb+.22*tuck-.17*falling,.105*air);
            // One arm leads the jump. The other opens for balance. Both
            // swing down to catch the landing before the head-first dive.
            if(i===12||i===16)swing(i,0,0,side*(.29*drive+.14*tuck+.12*brace));
            if(i===13||i===17){
                const lift=.94*backswing-.53*gather-1.82*drive-.19*side*leadArm-
                    .35*brace-.38*absorb+.65*tuck-.51*falling;
                const spread=.15*backswing+.47*brace+.67*tuck-.19*falling;
                if(side>0)swing(i,lift-.39*air+.43*open,0,spread+.33*open-.41*air);
                else swing(i,lift+.72*air+1.96*open,0,-spread-.57*open);
            }
            if(i===14||i===18)swing(i,-.28*drive-.31*brace-.34*tuck+.085*falling*sway);
            if(i===20)swing(i,-.24*gather-.13*drive-.13*absorb);
            if(i===21)swing(i,-.16*gather-.12*drive+.18*brace+.16*tuck-.13*falling);
        }
        if(reach>0 && i>=9){
            read(next,i,29);
            // Open the fingers ahead of the wrist. A little tremor and curl
            // carry through the held pose even when the arm is fully extended.
            const finger=i>=22;
            const lead=finger ? .88 : i===15 ? .42 : 0;
            blend(base,next,reach+lead*reach*(1-reach));
            if(i===12)swing(i,-.19*reach,0,.16*reach);
            if(i===13)swing(i,-.65*reach);
            if(i===20)swing(i,-.27*reach);
            if(i===21)swing(i,-.33*reach);
            if(i===13)base.q.multiply(rotation.setFromEuler(euler.set(
                .022*reach*Math.sin(5*t),0,.025*reach*Math.sin(6.1*t))));
            if(i===15)base.q.multiply(rotation.setFromEuler(euler.set(
                .082*reach*Math.sin(t*5.8),.069*reach*Math.sin(4.9*t),0)));
            if(finger){
                const curl=.045*reach*(1+Math.sin(6.3*t+i*.19));
                base.q.multiply(rotation.setFromEuler(euler.set(-curl,0,0)));
            }
        }
        // Small relative rotations leave the feet planted and transmit
        // the recoil up through the chest, shoulders and skull.
        if(i===9)base.q.multiply(rotation.setFromEuler(euler.set(.015*breath-.24*hit,.026*idle*Math.sin(t*1.45)+.14*hit,0)));
        if(i===11)base.q.multiply(rotation.setFromEuler(euler.set(-.025*breath,0,-.105*hit)));
        if(i===13||i===17){
            const s=i===13?1:-1;
            base.q.multiply(rotation.setFromEuler(euler.set(.032*idle*Math.sin(t*2.1)*s+.29*hit,0,-s*.42*hit)));
        }
        if(i===21)base.q.multiply(rotation.setFromEuler(euler.set(.026*Math.sin(t*1.9)-.23*hit,.108*Math.sin(t*1.24)+.19*hit,.03*Math.sin(t*1.73))));
        if(reach>0){
            // Share the palm turn across the arm to avoid pinching the sleeve.
            // Counterrotate each child around its parent's axis so the elbow,
            // wrist and fingers still follow their original paths.
            if(i===13)base.q.multiply(rotation.setFromAxisAngle(shaft,.46*reach));
            if(i===14){
                base.q.premultiply(rotation.setFromAxisAngle(shaft,-.46*reach));
                base.q.multiply(rotation.setFromAxisAngle(shaft,-.14*reach));
            }
            if(i===15)base.q.premultiply(rotation.setFromAxisAngle(shaft,.14*reach));
            // Ease the trailing arm back and down from the shoulder.
            if(i===17)base.q.multiply(rotation.setFromEuler(euler.set(-.28*reach,0,-.42*reach)));
        }
        jointAt(i);
    }
    if(squat+absorb>0)crouch(squat+.92*absorb);
    deform(t>=10.17 ? 1-S(t,10.32,10.49) : 0);
}
pose(0);
export const human={count,positions,normals,tones,rest:positions.slice(),eye,eye2,head,hand,pose};
