import {Ink} from './ink.js';
import {dye} from './dream.js';
import {MathUtils} from 'three';

const {sin,cos,PI,exp}=Math;
const {smoothstep:S,euclideanModulo:wrap}=MathUtils;
const tau=2*PI;
const letters=':i!,*.~)=+xo#';
const ivory=0xffedd6, pink=0xff8baf, blue=0x8776d2, green=0x99eedc;
const pick=(run,i)=>run[i%run.length];

// A knot of long calligraphic strands holds the eye shut. As it tears,
// successive marks on a strand leave the knot a beat later than their neighbour.
export function currents() {
    const air=new Ink(23000);
    air.renderOrder=-3;
    const knot=new Ink(5200);
    knot.renderOrder=1;
    let seed=187;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const seeds=Array.from({length:1700},()=>[rand(),rand(),rand(),rand()]);
    function unbind(clock,stress,breakout,opacity) {
        knot.clear();
        if(opacity<=0) return knot.finish();
        for(let j=0;j<21;j++) {
            const base=j*2.39996;
            const channel=j%3;
            for(let i=0;i<177;i++) {
                const p=i/176;
                const theta=(p-.5)*4.8+base+clock*(.06+.02*channel);
                const s=sin(theta),c=cos(theta);
                const pulse=sin(p*13+clock*1.87+base);
                const twist=stress*.09*sin(p*27+clock*8+j)+.13*pulse;
                const free=S(breakout+.16*p+.055*sin(base),.18,.99);
                const r=(1.24+j*.041+twist)*(1+free*(2.8+1.1*c));
                let x=r*c,y=r*s*(.566+.12*cos(base))+.17*sin(x*2+clock*.63+j*.36);
                x+=free*.43*sin(i*461+j*271);y+=free*.53*cos(i*173+j*57);
                const a=.36*opacity*sin(p*PI)*(.52+.46*pulse)*(.54+stress*.6)*(1-free);
                const char=channel===2?pick('~..::;,.',i):pick('vxoc~+.-',i);
                knot.add(x,y,-.1+.08*s,char,.024+.007*channel,
                    stress>.7 && j%4===0?ivory:channel===0?pink:blue,a,theta+PI/2+free*i);
            }
        }
        // Keep the leading edges of the break legible as they race to the lens.
        if(breakout>0 && breakout<1)for(let i=0;i<760;i++) {
            const [a,b,c,d]=seeds[i];
            const t=S(breakout,.27*b,.68+.32*c);
            const theta=a*tau+.48*t;
            const r=.38+.44*b+t*(1.2+d*1.6);
            knot.add(cos(theta)*r,sin(theta)*r*.69,t*d*1.7,pick(letters,i),
                .019+.014*t*c,i%2?0xc890ff:ivory,sin(PI*t)*.58,theta+t*5);
        }
        knot.finish();
    }

    // Below the water the veins of the iris continue down the shaft.
    // They rush up past the lens as the camera overtakes the diver.
    function drift(t,travel,hole,altitude,opacity,camera){
        air.clear();
        if(opacity<=0) return air.finish();
        const m=camera.matrixWorldInverse.elements;
        const sy=camera.projectionMatrix.elements[5],sx=sy/camera.aspect;
        const lens=sy*.5*camera.userData.rows;
        function mark(x,y,z,c,k,color,alpha,angle){
            const d=-(m[2]*x+m[6]*y+m[10]*z+m[14]);
            if(d<.2||alpha<.02)return;
            const u=(m[0]*x+m[4]*y+m[8]*z+m[12])*sx/d;
            const v=(m[1]*x+m[5]*y+m[9]*z+m[13])*sy/d;
            if(Math.abs(u)>1.04||Math.abs(v)>1.04)return;
            // Keep the inner fall dim enough to read the reach in silhouette.
            const gap=S(u*u*camera.aspect**2+v*v,.01,.63);
            const shade=1-S(t,10.4,11.07)*(1-gap)*.56;
            air.add(x,y,z,c,d/lens*k,color,opacity*shade*alpha*S(d,.2,.56),angle);
        }
        const fade=1-S(t,10.95,11.79);
        if(fade>0){
            for(let i=0;i<seeds.length;i++) {
                const [a,b,c,d]=seeds[i];
                const z=c*17-13+travel*.51;
                const x=16*a-8+.25*sin(t*.7+9*c);
                const y=.13+wrap(b*6+t*(.035+.06*c)+hole*d,6);
                const light=(.58+.41*sin(t*2+23*b))*fade;
                mark(x,y,z,pick(".,'+:*",i),.66+.29*d,i%5?blue:ivory,
                    light*(1-S(y,3,6)),.35*sin(t+c));
            }
        }
        if(hole>0){
            const descend=S(t,10.23,11.01);
            const distance=Math.max(0,-altitude);
            const open=2.75*hole;
            // Material below the surface stays at a fixed world height.
            // Repeat vertical sections well outside the field of view.
            const entry=S(t,11.02,12.13);
            for(let j=0;j<104;j++){
                const v=wrap(j*.25-distance+12,26)+distance-12;
                if(v<=0)continue;
                const dy=v-distance;
                const tone=S(v,0,.43)*(1-S(Math.abs(dy),6,11))*descend;
                if(tone<.02)continue;
                const cliff=exp(-v*.38);
                const r=open*(.83+.17*cliff+.09*sin(v*.85+t*1.05));
                const curl=.42*v+.52*t;
                for(let i=0;i<216;i++){
                    const a=i*tau/216;
                    const main=sin(6*a+curl)+.41*sin(13*a+v*1.46);
                    const fine=cos(23*a+.78*v+1.45*t);
                    const rim=sin(v*3.9+main*1.21-1.05*t);
                    const k=.39+.24*main+.33*rim+.19*fine;
                    if(k<.12)continue;
                    const radius=r*(1+.13*main+.051*rim+.014*fine);
                    const color=dye(.22*sin(3*a+v*.29)+.047*v+.09*main+.13*t+.21);
                    const y=-v+.12*main+.05*fine;
                    mark(cos(a)*radius,y,sin(a)*radius,pick(':;x*YH!+o~',i+3*j),
                        .88+.16*rim,color,k*tone*(.94-.24*entry),a+main);
                }
            }
            // Loose strands between the wall and the falling body make
            // the speed of the dive readable even when facing straight up.
            for(let i=0;i<500;i++){
                const [a,b,c,d]=seeds[i];
                const theta=a*tau+.24*t;
                const r=.57+b*1.29;
                const dy=wrap(12*c+distance*(.76+.22*d),12)-6;
                const y=dy-distance;
                const color=i%6===0 ? ivory : dye(.92+.43*a+.08*t);
                const alpha=entry*(1-S(Math.abs(dy),3.36,6))*(.42+.52*b);
                for(let j=0;j<13;j++){
                    const p=theta+.012*j;
                    mark(cos(p)*r,y+j*(.028+.06*d),sin(p)*r,pick('YH!tfillic;:.',j),
                        .99,color,alpha*(1-j*.078),theta*.16);
                }
            }
        }
        air.finish();
    }
    return {air,knot,unbind,drift};
}

// Taps grow small, irregular circles of loose punctuation at the depth of
// the lens, even over the empty part of the sky or during a camera move.
export function surface() {
    const ink=new Ink(1400);
    ink.renderOrder=9;
    function update(camera,events) {
        ink.clear();
        const scale=1/camera.projectionMatrix.elements[5];
        for(const {u,v,age,figure} of events) {
            const x=(u*2-1)*camera.aspect, y=v*2-1;
            const power=exp(-2.57*age);
            for(let i=0;i<225;i++){
                const theta=i*2.39996+age;
                const p=sin(i*784.1);
                const d=age*(1.45+.31*p*p)+.023;
                const r=d*(i%3===0?.5+.44*cos(i*279):1);
                const color=figure?(i%3?pink:ivory):(i%3?green:blue);
                ink.add((x+r*cos(theta))*scale,(y+r*sin(theta))*scale,-1,
                    pick(letters,i),scale*(1.1+.97*p*p)/camera.userData.rows,color,power,theta+age*tau);
            }
        }
        ink.finish();
    }
    return {root:ink,update};
}
