import * as T from 'three';
import { Ink } from './ink.js';
import { human } from './human.js';

const { sin, cos, abs, max, min, PI, floor } = Math;
const { smoothstep:S } = T.MathUtils;
const { positions, normals, rest, count, tones } = human;
const font = ["'.:-",';:i!,','\\/|!i()','x=+cft','nsuoah', 'YZAVX8', 'W#MK@'];
const coat = [0x7664b3,0xa58ee4,0xb796f9,0xd7bafa,0xe8d5ff,0xf4e9ff,0xfff6e9];
const denim = [0x4e538a,0x847bb8,0x808be8,0x94bdf4,0x9fdaec,0xcaf7ef,0xe1fdff];
const skin = [0x674e92,0xa77cbe,0xe099ac,0xffbca9,0xffd3b6,0xffecd3,0xfffae6];

// A coarse sort in the camera plane gives precedence to the closest letter
// where two would print over each other.
export function figure() {
    const ink = new Ink(count);
    const mv = new T.Matrix4(), q = new T.Vector3(), n = new T.Vector3();
    const local = new T.Vector3();
    let slots = new Int32Array(), distance = new Float32Array();
    const touched = new Uint32Array(count);
    const depth = new Float32Array(count), flying = new Float32Array(count);
    const xyz = new Float32Array(3*count), screen = new Float32Array(2*count);
    const random = Float32Array.from({length:count},(_,i)=>(Math.imul(i+137,2654435761)>>>0)/4294967296);
    let visible = 0;
    let silhouette = new Float32Array();
    // Dim background letters in a narrow margin around each occupied
    // character cell. The mask follows bent limbs and the outstretched hand.
    const stencil=[];
    for(let y=-4;y<=4;y++)for(let x=-5;x<=5;x++){
        const weight=1-S(x*x*.49+y*y,.64,12);
        if(weight>0)stencil.push([x,y,weight]);
    }
    function clearBehind(camera,h,layers) {
        if(!visible)return;
        const w=Math.ceil(h*camera.aspect*1.43), stride=w+12;
        if(silhouette.length<(h+12)*stride)silhouette=new Float32Array((h+12)*stride);
        silhouette.fill(0);
        const px=.715*h, py=.5*h;
        for(let j=0;j<visible;j++){
            const col=floor(px*(screen[j*2]+camera.aspect)),row=floor(py*(screen[j*2+1]+1));
            const cell=(6+row)*stride+6+col;
            for(const [dx,dy,opacity] of stencil){
                const p=cell+dy*stride+dx;
                silhouette[p]=max(silhouette[p],opacity);
            }
        }
        for(const layer of layers) {
            if(!layer.visible)continue;
            const a=layer.positionData,b=layer.tintData;
            layer.updateMatrixWorld();
            const v=mv.multiplyMatrices(camera.matrixWorldInverse,layer.matrixWorld).elements;
            for(let i=0;i<layer.count;i++){
                const x=a[i*3],y=a[i*3+1],z=a[i*3+2];
                const d=-(v[2]*x+v[6]*y+v[10]*z+v[14]);
                if(d<.005)continue;
                const f=camera.projectionMatrix.elements[5]/d;
                const col=floor(px*(camera.aspect+(v[0]*x+v[4]*y+v[8]*z+v[12])*f));
                const row=floor(py*(1+(v[1]*x+v[5]*y+v[9]*z+v[13])*f));
                if(col<0||col>=w||row<0||row>=h)continue;
                const cell=(6+row)*stride+6+col;
                let cover=silhouette[cell];
                // A piece passing the lens can be several cells wide. Its
                // centre may clear a fingertip while its edge still overlaps.
                const half=.48*layer.letterData[i*3+1]*py*f;
                if(half>.75){
                    const dx=min(5,Math.round(half*1.43)),dy=min(5,Math.round(half))*stride;
                    cover=max(cover,silhouette[cell-dx],silhouette[cell+dx],
                        silhouette[cell-dy],silhouette[cell+dy],
                        silhouette[cell-dy-dx],silhouette[cell-dy+dx],
                        silhouette[cell+dy-dx],silhouette[cell+dy+dx]);
                }
                b[i*4+3]*=1-.98*cover;
            }
        }
    }
    function contains(x,y) {
        for(let i=0;i<visible;i++) {
            const dx=screen[i*2]-x, dy=screen[i*2+1]-y;
            if(dx*dx+dy*dy<.006)return true;
        }
        return false;
    }

    function update(camera,t,form,loss,hit,flash,h,leftEye,rightEye,rim) {
        ink.clear(); visible=0;
        if(form<=0 || loss>=1) return ink.finish();
        ink.updateMatrixWorld();
        mv.multiplyMatrices(camera.matrixWorldInverse,ink.matrixWorld);
        const m=mv.elements;
        // Type density depends on the framing. Large capitals for wide shots,
        // fine italics for the face. The anchor itself never snaps to the bin.
        const lens=camera.projectionMatrix.elements[5];
        const aspect=camera.aspect;
        const cols=Math.ceil(h*aspect*1.43)+2;
        if(slots.length<cols*(h+2)) slots=new Int32Array(cols*(h+2));
        slots.fill(-1);
        const source=human.eye;
        const lensPos=camera.position;
        const abovePool=rim>0 && lensPos.y>0;

        let used=0;
        for(let i=0;i<count;i++) {
            if(i>=21000 && t<11.65)continue;
            const k=i*3, r=random[i], y=rest[k+1];
            const branch=i%17, phase=branch*2.39996;
            const elapsed=.777*(1-y/1.8)+.058*r+.026*sin(phase);
            const face=y>1.536;
            const order=face ? .04+.021*r+.041*min(1,abs(y-1.661)*8+abs(rest[k])*.92) : elapsed;
            const arrived=S(form-order,-.061,face?.039:.108), gone=S(loss+elapsed,.86,.99);
            const drift=max(1-arrived, gone);
            if(drift>.991 || (drift>.01 && r>.32 && i%7))continue;
            q.fromArray(positions,k);
            if(arrived<1) {
                const side=rest[k]<0?-1:1;
                const arc=phase+drift*4.36+t*.96;
                const spread=sin(PI*drift)*(.017+.26*(1-y/1.86))*(.53+r);
                q.lerp(side<0?source:human.eye2,drift);
                q.x+=side*spread*(.94+.63*cos(arc));
                q.z+=sin(arc)*spread;
                q.y+=cos(arc+phase)*spread*.44;
            } else if(gone>0) {
                const arc=phase+drift*5.7+t*.72;
                const spiral=sin(PI*drift)*(.24+.38*r);
                q.lerp(source,drift);
                q.x+=cos(arc)*spiral;
                q.z+=sin(arc)*spiral;
                q.y+=sin(arc+phase)*spiral*.33;
            }
            if(hit>0) {
                const push=hit*hit*r*r;
                q.x+=push*.4*cos(phase);
                q.y+=push*.29*sin(phase);
                q.z+=push*.19;
            }
            // While the lens is above the pool, the near bank hides the
            // legs until the opening widens underneath the rising camera.
            if(abovePool) {
                local.copy(q).applyMatrix4(ink.matrixWorld);
                if(local.y<0) {
                    const w=-local.y/(lensPos.y-local.y);
                    const u=local.x+(lensPos.x-local.x)*w;
                    const v=local.z+(lensPos.z-local.z)*w;
                    if(u*u+v*v>rim*rim)continue;
                }
            }
            q.toArray(xyz,k);
            q.applyMatrix4(mv);
            if(q.z>-.02) continue;
            const x=q.x*lens/-q.z, v=q.y*lens/-q.z;
            if(abs(x)>aspect || abs(v)>1) continue;
            const col=floor((x+aspect)*h*.715);
            const row=floor((v+1)*h*.5);
            const cell=row*cols+col, old=slots[cell];
            if(old>=0 && depth[old] < -q.z)continue;
            if(old<0)touched[used++]=cell;
            slots[cell]=i;
            depth[i]=-q.z; flying[i]=drift;
        }

        // At high magnification each face sample can span several letters.
        // Give vacant cells to the nearest sample within 3 mm of skin. Keep
        // the eye sockets open and let the gaps widen as the figure unravels.
        const anchors=used;
        if(camera.zoom>1 && hit<.05) {
            if(distance.length<slots.length)distance=new Float32Array(slots.length);
            distance.fill(Infinity);
            for(let j=0;j<anchors;j++)distance[touched[j]]=0;
            for(let j=0;j<anchors && used<count;j++){
                const cell=touched[j], i=slots[cell], k=i*3;
                if(rest[k+1]<1.54 || rest[k+2]<.019 || flying[i]>.01)continue;
                const radius=min(10,.003*h*.5*lens/depth[i]);
                if(radius<.7)continue;
                const cx=cell%cols, cy=floor(cell/cols);
                const rx=floor(1.43*radius), ry=floor(radius);
                for(let y=max(0,cy-ry);y<=min(h,cy+ry);y++){
                    for(let x=max(0,cx-rx);x<=min(cols-2,cx+rx) && used<count;x++){
                        const target=y*cols+x;
                        const d=((x-cx)**2/2.045+(y-cy)**2)/(radius*radius);
                        if(d>=1 || distance[target]<=d)continue;
                        if(slots[target]<0)touched[used++]=target;
                        slots[target]=i;
                        distance[target]=d;
                    }
                }
            }
        }
        const daylight=S(t,3.66,4.47)*(1-S(t,11.92,12.62));
        for(let j=0;j<used;j++){
            const i=slots[touched[j]], k=i*3;
            const extra=j>=anchors;
            const r=random[extra?(i+touched[j])%count:i];
            const y=rest[k+1], x=rest[k], z=rest[k+2], drift=flying[i];
            const face=y>1.54 && z>.019;
            const hair=face && (y>1.725 || abs(x)>.072) && tones[i]<.39;
            const hand=i>=21000 || y<1 && y>.59 && abs(x)>.21;
            const skinTone=face && !hair || hand;
            n.fromArray(normals,k);
            const front=n.x*m[2]+n.y*m[6]+n.z*m[10];
            const light=.55*n.y-.42*n.x+.32*n.z+.19*front;
            const edge=1-S(abs(front),.06,.55);
            const chest=y>.81 && y<1.54;
            let value=skinTone ? .84*tones[i]+.32*light-.1 :
                .24+.36*light+.42*tones[i]+.08*sin(y*72+x*11);
            // Type follows the seams and the grain of a jacket, the hairline
            // and the curve of the jaw. The same initials unravel in flight.
            const seam=chest && z>.075 && abs(x)<.011;
            const sole=y<.045;
            const detail=face && abs(x)<.066 && abs(y-1.636)<.085;
            // Reserve space for the two eyes in the portrait.
            const socket=detail && (abs(x)-.0305)**2*.35+(y-1.661)**2<.000088;
            const eyeMask=socket ? (x<0?leftEye:rightEye) : 0;
            if(detail && tones[i]<.22) value*=.3;
            const fringe=edge*(detail ? .03 : .35);
            value+=fringe+(r-.5)*.09+flash*.09+daylight*.126;
            if(seam||sole) value=max(value,.84);
            const band=min(6,max(0,floor(value*6.9)));
            let alphabet=font[band];
            let rgb=(skinTone ? skin : chest ? coat : denim)[band];
            if(hair) alphabet="|/!il";
            if(seam) alphabet="|!i";
            if(sole) alphabet="=_";
            if(drift>.015 || hit*r>.56) {
                alphabet=";:/}vix+y*@"; rgb=i%3 ? 0xa2f6e9 : 0xffbbac;
            }
            const char=alphabet[floor(r*alphabet.length)];
            const incline=(n.x*m[0]+n.y*m[4]+n.z*m[8]);
            const angle=-.42*incline+.1*sin(t*4+y*7)+drift*5+hit*sin(i)*1.5;
            const fade=extra ? .78*(1-S(distance[touched[j]],.22,1)) : 1;
            const alpha=min(1,max(.25,.43+value))*(1-S(drift,.69,.995))*(1-eyeMask)*fade;
            const em=depth[i]/lens*(2/h)*(.886+.13*r+.31*drift);
            local.fromArray(xyz,k);
            const cell=touched[j], c=cell%cols, row=floor(cell/cols);
            q.copy(local).applyMatrix4(mv);
            const dx=((c+.5)/(h*.715)-aspect+q.x*lens/q.z)*depth[i]/lens;
            const dy=((row+.5)/(h*.5)-1+q.y*lens/q.z)*depth[i]/lens;
            // A little structure within a line keeps adjacent glyphs legible.
            const spacing=extra ? .98 : (chest ? .61 : .72)*(1-drift)*(1-hit);
            local.x+=spacing*(m[0]*dx+m[1]*dy);
            local.y+=spacing*(m[4]*dx+m[5]*dy);
            local.z+=spacing*(m[8]*dx+m[9]*dy);
            ink.add(local.x,local.y,local.z,char,em,rgb,alpha,angle);
            local.applyMatrix4(mv);
            screen[visible*2]=lens*local.x/-local.z;
            screen[visible*2+1]=lens*local.y/-local.z;
            visible++;
        }
        ink.finish();
    }
    return {root:ink,update,contains,clearBehind};
}
