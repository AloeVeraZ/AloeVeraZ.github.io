import {MathUtils} from 'three';
import {Ink} from './ink.js';

const {sin,cos,max,min,abs,sqrt,PI}=Math;
const {smoothstep:S}=MathUtils;
const tau=2*PI;
const speed=5.4;
const ramp=[0x7662cd,0x908ffc,0xbbabff,0xe3c4ff,0xfcdafd,0xf9f7ff];
const glyphs=':~i!vo,;x+cy%';
const marks='*+oc+^:!i';

// The front travels at the surface speed between the feet, then crosses
// increasingly large distances through the valley as perspective compresses.
const range=Float32Array.from({length:4096},(_,i)=>{
    const d=i/64;
    return d<1.55 ? d : 1.55+1.12*Math.log1p((d-1.55)/1.12);
});

export function water(){
    const root=new Ink(25000);
    root.renderOrder=-1.5;
    let seed=652;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const drops=Array.from({length:820},(_,i)=>{
        const phi=tau*(i+random()*.67)/820;
        const crown=.51+.27*sin(11*phi)+.16*cos(19*phi)+.14*sin(31*phi);
        return {a:phi,delay:random()*.064,lean:random()-.5,r:.11+.14*random(),
            vertical:2.23+2.12*crown+random()*1.72,spread:2.18+random()*2.21,
            shade:random(),tip:random()};
    });
    // One broad rise and a longer release. Precompute the profile at
    // each step so no part of a tree oscillates after the crest has passed.
    const profiles=Array.from({length:10},()=>new Float32Array(640));
    function disturb(camera,layers,waves,swell=1){
        if(!waves.length||!swell)return;
        const m=camera.matrixWorldInverse.elements;
        const count=min(profiles.length,waves.length);
        const across=1.38/max(.58,camera.aspect);
        for(let j=0;j<count;j++){
            const {age,power,launch}=waves[j],profile=profiles[j];
            const lift=power ? 1+.49*(power-1) : .55;
            const gain=swell*lift*S(age,0,.13)*(1-S(age,1.39,1.75));
            // The takeoff pushes air to the skyline before the landing.
            const radius=age*speed;
            for(let k=0;k<profile.length;k++){
                const r=k/64;
                const offset=radius-r*(launch?1-.38*S(r,0,4):1);
                const width=(offset<0?.82:1.22)+.31*S(r,1,5);
                const v=max(0,1-(offset/width)**2);
                // Let the foot rings read clearly, but lose energy on the
                // way to the skyline. The jump and impacts keep their force.
                const carry=power===1 ? .84-.42*S(r,.75,3.6) : 1;
                profile[k]=gain*v*v*carry;
            }
        }
        for(const layer of layers){
            if(!layer.visible)continue;
            const a=layer.positionData,b=layer.letterData,c=layer.tintData;
            for(let i=0;i<layer.count;i++){
                const k=i*3,x=a[k],y=a[k+1],z=a[k+2];
                const d=max(.1,-(m[2]*x+m[6]*y+m[10]*z+m[14]));
                // The distant crest rolls up the rock face and fans out to
                // either side. Even peaks at the same depth bend in sequence.
                const u=(m[0]*x+m[4]*y+m[8]*z+m[12])/d*across;
                const lag=S(d,4,12)*(min(1.14,2.74*u*u)+min(.6,max(0,y)*.04));
                let crest=0;
                for(let j=0;j<count;j++){
                    const dx=x-waves[j].x,dz=z-waves[j].z;
                    const dist=sqrt(dx*dx+dz*dz+y*y*.45);
                    if(dist>=64)continue;
                    const r=range[Math.floor(64*dist)];
                    const index=Math.floor(64*(r+lag*S(r,1.5,3.8)));
                    const strength=profiles[j][index]*S(r,.12,.82);
                    crest=max(crest,strength);
                }
                if(crest<.001)continue;
                const h=min(1.37,crest)*(.061+.018*S(d,3.2,9))*d;
                const r=sqrt(.35+x*x+z*z);
                a[k]+=x/r*h*.28;
                a[k+1]+=h;
                a[k+2]+=z/r*h*.28;
                b[k+2]+=.31*crest*u;
                const n=4*i, gleam=min(.64,crest*crest*.46);
                c[n]+=(.91-c[n])*gleam;
                c[n+1]+=(.77-c[n+1])*gleam;
                c[n+2]+=(1-c[n+2])*gleam;
                c[n+3]*=1+.14*crest;
            }
        }
    }

    // Fold the valley in from its centre. The banks go first, followed
    // by the outer slopes. Each column of the old skyline runs down a
    // curved path which ends inside the shaft with the falling figure.
    function collapse(age,camera,sample,layers){
        const view=camera.matrixWorldInverse.elements;
        const [ground,air]=layers;
        for(const layer of layers){
            const distant=layer!==ground && layer!==air;
            const source=distant?sample:camera;
            const m=source.matrixWorldInverse.elements;
            const lens=source.projectionMatrix.elements[5]/camera.projectionMatrix.elements[5];
            const a=layer.positionData,b=layer.letterData,c=layer.tintData;
            for(let i=0;i<layer.count;i++){
                const k=3*i,n=4*i;
                const x=a[k],y=a[k+1],z=a[k+2];
                if(layer===air && y<=0)continue;
                const r=sqrt(x*x+z*z+.0001);
                const side=(.27*x+.963*z)/r;
                const high=S(r,3,10);
                // Separate neighboring ridges into streams. Low points
                // start sliding before their summits, stretching the falls.
                const angle=Math.atan2(z,x);
                const channel=.55*sin(7*angle+.18*r)+.32*sin(13*angle-.2*r)+.13*sin(29*angle);
                const flake=sin(11.3*b[k]+17.9*angle+2.31*r);
                const delay=.016+.133*side*side+.037*high+.065*S(y,0,7);
                const slide=age-delay-.074*channel*S(age,0,.42);
                const progress=slide/(.509+.146*(1-high))+.051*flake*S(slide,.16,.57);
                const pull=S(progress,0,1);
                const fall=max(0,progress-.48);
                // Logarithmic contraction sends the farthest letters the
                // longest distance. Keep their printed size in perspective.
                const rim=1.61+.1*side+.27*channel+.17*flake;
                const scale=Math.pow(min(1,rim/r),pull);
                const twist=.37*pull+1.61*fall*fall+.12*pull*channel;
                const ca=cos(twist),sa=sin(twist);
                const px=scale*(x*ca-z*sa),pz=scale*(z*ca+x*sa);
                const py=y*scale*(1-.86*pull)-pull*(.27+.28*high)-5.84*fall*fall;
                const from=-(m[2]*x+m[6]*y+m[10]*z+m[14]);
                const depth=-(view[2]*px+view[6]*py+view[10]*pz+view[14]);
                if(depth<.14||from<.1||progress>1.71){c[n+3]=0;continue}
                a[k]=px;a[k+1]=py;a[k+2]=pz;
                b[k+1]*=lens*depth/from;
                b[k+2]+=twist+.93*side*pull;
                c[n+3]*=(1-S(progress,.96,1.59))*(1-(distant?.55:.77)*pull);
            }
        }
    }

    function update(camera,t,hole,waves){
        root.clear();
        if(t<4.65||t>11.82)return root.finish();
        const m=camera.matrixWorldInverse.elements;
        const sy=camera.projectionMatrix.elements[5],sx=sy/camera.aspect;
        const lens=sy*camera.userData.rows*.5;
        function write(x,y,z,letter,color,alpha,angle,size=1){
            if(alpha<.025)return;
            const d=-(m[2]*x+m[6]*y+m[10]*z+m[14]);
            if(d<.23||abs(m[0]*x+m[4]*y+m[8]*z+m[12])*sx>d*1.04||
                abs(m[1]*x+m[5]*y+m[9]*z+m[13])*sy>d*1.04)return;
            root.add(x,y,z,letter,size*d/lens,color,alpha,angle);
        }
        // The last filaments forming the figure break into curling ribbons.
        // Their tips outrun the luminous front, then trail away under gravity.
        const birth=(t-4.69)/.68;
        if(birth>0&&birth<1){
            const front=.13+3.55*birth*(2-birth);
            const opacity=S(birth,0,.11)*(1-S(birth,.32,1));
            for(let i=0;i<102;i++){
                const {a,lean,tip,shade}=drops[(i*47)%drops.length];
                const radius=front*(.84+.27*tip+.09*sin(a*9));
                const rise=birth*(.64*shade-1.28*birth);
                for(let j=0;j<44;j++){
                    const v=j/44;
                    const phi=a+.119*v+.16*lean*birth+.024*sin(v*5+a*11);
                    const r=radius*(1-v*v*(.18+.56*shade));
                    const x=r*cos(phi),y=.94+r*sin(phi)+rise;
                    const z=-.21+r*(.33*lean+.21*cos(3*phi));
                    if(y<.02)continue;
                    const tint=j<6?ramp[4+i%2]:ramp[(i+Math.floor(v*3))%4];
                    write(x,y,z,glyphs[(j*i+i+j)%glyphs.length],tint,
                        opacity*(.49+.48*shade)*(1-v*.89),phi+v*2,1.08);
                }
            }
        }
        // The first arrival and the two-foot landing leave an expanding
        // shell of lifted spray. It carries on past the edges of the pool.
        for(const w of waves){
            if(w.age>.96 || w.age<0 || !w.power)continue;
            const age=w.age, power=w.power;
            const gain=S(age,0,.07)*(1-S(age,.42,.96))*(1-S(hole,.49,.86));
            const burst=power>1.5;
            if(!burst&&power<1.2)continue;
            for(let j=0;j<drops.length;j++){
                const {a,shade,tip,vertical}=drops[j],r=age*speed+.18*shade;
                const x=w.x+r*cos(a),z=w.z+r*sin(a);
                const y=.041+(.092+.12*tip)*power*sin(PI*age);
                const h=burst ? y+tip**4*sin(age*PI)*vertical*.47 : y;
                write(x,h,z,marks[j%marks.length],ramp[j%5],gain*(.28+.54*shade),a+age*4);
            }
        }
        // Two crowns leave the shoes, collide, then throw droplets out on
        // individual ballistic arcs. The trailing sheet drains into the void.
        const age=t-10.17;
        if(age>0){
            for(let i=0;i<drops.length;i++){
                const drop=drops[i],u=age-drop.delay;
                if(u<=0)continue;
                const {a,lean,r,vertical,spread,shade,tip}=drop;
                const px=i%2?.195:-.195;
                const angle=a+lean*u;
                const vx=cos(angle),vz=sin(angle);
                const flight=u*vertical-4.905*u*u;
                const radial=r+spread*u;
                const strength=(1-S(u,.42,1.18))*S(flight,-.13,.035);
                if(strength<=0)continue;
                const x=px+vx*radial,z=vz*radial;
                const tint=ramp[2+i%4];
                const y=flight+.02;
                write(x,y,z,marks[i%marks.length],tint,strength*(.52+.48*tip),a-u*3,1.14);
                // Spray separates at the crest. A few streaks remain intact
                // longer than their neighbours and bend back toward the rim.
                const sheet=1-S(u,.09+.23*shade,.46+.29*tip);
                const n=2+Math.floor(17*sheet);
                for(let j=1;j<=n;j++){
                    const f=j/n;
                    const q=(1-f*sheet);
                    const dist=radial-f*(.065+sheet*.63*spread*u);
                    const h=y*q+f*u*(9.81*u-vertical)*.078;
                    const alpha=strength*(.62+.34*tip)*(1-f*.72);
                    write(px+vx*dist,h,vz*dist,glyphs[(j+7*i)%glyphs.length],
                        ramp[(i+j)%4],alpha,a*.65+u,.89);
                }
            }
            const rim=hole*2.75;
            const glow=S(age,0,.16)*(1-S(age,.89,1.56));
            for(let i=0;i<460;i++){
                const a=i*tau/460;
                const {tip,shade}=drops[i];
                const swell=.024*sin(a*16+t*8)+.047*sin(a*7-t*3);
                const fall=(age*2+shade)%1;
                for(let j=0;j<12;j++){
                    const v=j/12;
                    const radius=rim+swell+.09*v-.24*fall*v*v;
                    const h=.029+swell-(.035+fall*fall*tip*1.69)*v;
                    const phi=a+.118*v;
                    write(cos(phi)*radius,h,sin(phi)*radius,glyphs[(i+j)%glyphs.length],
                        ramp[5-Math.floor(v*6)],glow*(1-v*.79)*(.58+.39*tip),phi*.3);
                }
            }
        }
        root.finish();
    }
    return {root,update,disturb,collapse};
}
