import {Ink} from './ink.js';
import {human} from './human.js';

const {sin,cos,abs,sqrt,min,max,PI,floor,atan2}=Math;
const tau=2*PI;
const landing=4.22*1.305;
const shore=a=>1.42+.088*sin(3*a+.67)+.069*cos(5*a+1.21)+.042*sin(9*a-1.5)+.022*sin(16*a);
function bankDistance(x,z) {
    const d2=x*x+z*z;
    if(d2>4)return sqrt(d2)-1.42;
    if(d2<1.21)return -.28;
    return sqrt(d2)-shore(atan2(z,x));
}
function fade(a,b,x) {
    const u=max(0,min(1,(x-a)/(b-a)));
    return u*u*(3-2*u);
}
function stain(a,b,t) {
    const channel=k=>((a>>k&255)*(1-t)+(b>>k&255)*t)<<k;
    return channel(16)|channel(8)|channel(0);
}

export function meadow() {
    const ink=new Ink(96000);
    ink.renderOrder=-2;
    let seed=98761;
    const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const noise=()=>rnd()*2-1;
    const pick=list=>list[floor(rnd()*list.length)];

    // All roots, eddies and stream bends share the walker's travel coordinate.
    const stream=z=>.205*sin(z*1.27)+.12*sin(z*2.44+.8);
    const width=z=>.57+.13*sin(z*2.32)+.07*sin(z*4.7);
    const pools=[[-1.47,1.14,.54],[1.32,3.4,.72],[-2.64,5.46,.55],[1.65,7.4,.48],[-.86,9.42,.52]];
    const grasses=[
        [0x4d877e,0x5cc0a8,0xb0e6b1],[0x40628d,0x59a8b4,0x87e6d9],
        [0x5d5998,0x9d82c5,0xd3b0f0],[0x455f87,0x7a8dbd,0xaac3f4]
    ];
    const flowers=[0xffca9a,0xff9fc8,0xdcc0ff,0x9be5db,0xffebbf];
    const stems=['liitfrv', 'rtiicv)', 'liijyt>', 'hijrtt}', 'tiilcv)', 'litfyrv'];
    const tufts=[];
    for(let row=-80;row<138;row++)for(let col=-76;col<76;col++) {
        const x=(col+rnd())*.134, z=(row+rnd())*.134;
        let bank=min(abs(x-stream(z))-width(z),bankDistance(x,z-landing));
        for(const [cx,cz,r] of pools) {
            const dx=x-cx,dz=z-cz;
            if(abs(dx)<r+.3 && abs(dz)<r+.3)bank=min(bank,sqrt(dx*dx+dz*dz)-r);
        }
        const flow=sin(1.35*z+.83*x)+.59*sin(x*2.58-.78*z);
        const patch=.52+.25*cos(x*1.4-z+flow)+.23*sin(3.46*z+1.38*flow);
        const presence=fade(-.08,.16,bank)*(.52+.48*patch)*(1-.69*fade(4,10,abs(x)));
        if(rnd()>presence)continue;
        const edge=1-fade(.14,.75,bank);
        const hill=fade(.1,2.8,bank)*(.32+.16*flow+.08*cos(x*3)+.61*fade(3,8,abs(x)));
        const hue=sin(.87*x+.71*z)+cos(1.24*z-.43*x+flow)+.42*noise();
        const palette=grasses[hue>.71?0:hue>-.35?1:hue<-1.15?2:3];
        const height=(.074+.095*patch+.069*rnd())*(1+.23*edge);
        const stalk=rnd()<.035+.082*edge+.068*fade(.7,.93,patch);
        const blades=[];
        const count=2+floor(rnd()*2.7);
        const start=rnd()*tau;
        for(let i=0;i<count;i++) {
            const a=start+i*2.4+.46*noise(), s=.32+.57*rnd();
            blades.push({x:cos(a)*s,z:sin(a)*s,h:height*(.56+.61*rnd()),
                bend:.27+rnd()*.86,word:pick(stems),phase:rnd()});
        }
        tufts.push({x,z,hill,blades,palette,patch,
            phase:x*.94+z*1.65+.46*flow+noise()*.12,rank:rnd(),
            flower:stalk?pick(flowers):0,petals:4+floor(rnd()*3),height:height*1.68});
    }

    // Lines on the banks, broken reflections and short combs of light in the current.
    const water=[];
    for(let z=-10;z<18;z+=.045) {
        const middle=stream(z), w=width(z);
        for(const side of [-1,1]) {
            water.push({x:middle+side*(w-.043+.027*noise()),z,edge:true,
                glyph:pick('.:~c+=-'),phase:side+.32*noise()});
        }
        if(rnd()<.79) {
            const u=.78*noise(), length=2+floor(rnd()*8);
            for(let k=0;k<length;k++) {
                const x=middle+w*u+.032*(k-length*.5);
                if(abs(x-middle)>w-.065)continue;
                water.push({x,z:z+.023*sin(k*.73+z*4),edge:false,
                    glyph:pick('~-==:~..'),phase:u*3+.31*k});
            }
        }
    }

    // Three irregular strands of type describe the sloping lip. Between
    // them, set the reflection on broken, slightly bowed lines of type.
    const pool=[];
    for(let i=0;i<468;i++) {
        const a=tau*i/468, c=cos(a),s=sin(a);
        const r=shore(a),dr=(shore(a+.005)-shore(a-.005))*100;
        for(let k=0;k<3;k++) {
            const d=r-[.009,.053,.126][k]+.006*noise();
            const opacity=k===0 ? .93 : k===1 ? .51+.26*cos(15*a) : .15+.31*sin(19*a);
            if(opacity<.055)continue;
            pool.push({x:d*c,z:d*s,tx:c*dr-r*s,tz:s*dr+r*c,
                glyph:pick(k?'~.-c:=':'~cc=ox++'),opacity,phase:a*7+.7*k});
        }
    }
    for(let i=-38;i<=38;i++)for(let j=-66;j<=66;j++) {
        const z=j*.024+.008*noise()+.013*sin(i*3.31);
        const x=i*.043+.019*sin(6*z+i*.29)+.011*cos(12*z+i*.47)+.005*noise();
        if(bankDistance(x,z)>-.082)continue;
        const phase=.55*sin(2.6*z-2.4*x)+.3*sin(4.8*z+1.3*x)+.09*noise();
        const glass=.5+.5*sin(i*4.34+4*sin(z*4.6)+.51*cos(13*z));
        const glyph=pick(glass>.78?'~+cx=~':'..:~~-=-');
        pool.push({x,z,glyph,phase,opacity:.49+.61*glass+.16*rnd(),tx:0,tz:0});
    }

    function update(t,travel,hole,ripples,camera) {
        ink.clear();
        const view=camera.matrixWorldInverse.elements, p=camera.projectionMatrix.elements;
        // The banks curl in from outside the frame during the collapse.
        const drawIn=fade(10.28,10.77,t);
        const margin=1+.55*drawIn;
        const y0=ink.position.y, fx=margin/p[0], fy=margin/p[5];
        const focal=(camera.userData.rows||88)*.5*p[5];
        const distanceScale=sqrt(max(1,camera.aspect/1.8))/(52*p[5]);
        const rim=hole*2.75, fringe=.53*(1-fade(.83,1,hole));
        const nearWalk=fade(4.26,4.9,t)*(1-fade(9.42,10.58,t));
        // Project the body axis once so a changing camera roll doesn't turn
        // the clear space at the walker's feet into a stripe across the field.
        const base=max(.1,-view[14]), head=max(.1,base-view[6]*1.72);
        const ax=view[12]/base, ay=view[13]/base;
        const bx=(view[12]+1.72*view[4])/head-ax, by=(view[13]+1.72*view[5])/head-ay;
        const axis=1/(bx*bx+by*by+.000001);
        function silhouette(u,v) {
            const a=u-ax,b=v-ay,along=max(0,min(1,(a*bx+b*by)*axis));
            const dx=a-bx*along,dy=b-by*along;
            return 1-(.5+.37*nearWalk)*(1-fade(.09,.54,base*sqrt(dx*dx+dy*dy)));
        }
        const waves=[];
        for(const w of ripples) {
            if(w.age<0 || w.age>=1.85)continue;
            const r=5.4*w.age;
            const amplitude=(w.power??1)*(1-fade(.1,1.85,w.age))*(1-fade(10.35,10.61,t));
            waves.push({x:w.x,z:w.z,r,amplitude,inner:max(0,r-.84)**2,outer:(r+.44)**2});
        }
        for(const tuft of tufts) {
            let x=tuft.x, z=tuft.z-travel;
            const d2=x*x+z*z;
            if(d2>112 || d2<.082)continue;
            const d=sqrt(d2);
            let y=tuft.hill;
            let peel=0;
            if(d<rim) {
                if(d<=rim-fringe)continue;
                peel=(rim-d)/fringe;
                // Only the freshly undermined roots break loose. The outer
                // bank stays still and the cut is clean when the rim stops.
                const lift=peel*(.52+.9*tuft.rank), dx=x/d, dz=z/d;
                x+=lift*(dx-.77*dz);
                z+=lift*(dz+.77*dx);
                y+=lift*(1.75-peel);
            }
            const X=view[0]*x+view[4]*(y+y0)+view[8]*z+view[12];
            const Y=view[1]*x+view[5]*(y+y0)+view[9]*z+view[13];
            const Z=-(view[2]*x+view[6]*(y+y0)+view[10]*z+view[14]);
            if(Z<=.23 || abs(X)>Z*fx+.55 || abs(Y)>Z*fy+.55)continue;
            const em=Z/focal, u=X/Z, v=Y/Z;
            // Thin distant overlapping patches before adding individual
            // letters. Keep the nearer blades intact as the camera moves.
            const detail=1-fade(.029,.087,max(em,Z*distanceScale));
            // The same tufts stay together as the banks compress into
            // a much smaller area. Retire whole clumps before they overlap.
            const lod=fade(tuft.rank-.12,tuft.rank+.12,(.103+1.017*detail)*(1-.51*drawIn));
            const fog=lod*(1-fade(5.05,10.58,d))*fade(.26,.85,Z)*silhouette(u,v);
            if(fog<.04)continue;
            const wind=sin(tuft.phase+1.43*t)+.36*sin(tuft.phase*2.38-2.16*t);
            let bendX=.12+.21*wind,bendZ=.115*cos(tuft.phase*.68+t*1.54),hit=0;
            for(const w of waves) {
                const dx=x-w.x,dz=z-w.z,d2=dx*dx+dz*dz;
                if(d2<w.inner || d2>w.outer)continue;
                const r=sqrt(d2);
                const power=(1-fade(.04,.42,abs(r-w.r)))*min(1.2,w.amplitude);
                hit=max(hit,power);
                bendX+=power*dx/(r+.01); bendZ+=power*dz/(r+.01);
            }
            const wash=.5+.5*sin(tuft.phase*1.32+t*1.15+.3*wind);
            const alpha=fog*(.65+.16*tuft.patch+.1*wash)*(1-peel);
            // The travelling crest already lights every letter. Keep the
            // extra change in hue gentle where dense blades overlap.
            const flare=max(.55*hit,peel), color=wash>.6?0xb3dfff:0xd8acfa;
            const palette=tuft.palette;
            const dark=flare?stain(palette[0],color,flare):palette[0];
            const leaf=flare?stain(palette[1],color,flare):palette[1];
            const tip=flare?stain(palette[2],color,flare):palette[2];
            const amount=tuft.blades.length;
            for(let b=0;b<amount+(tuft.flower?1:0);b++) {
                const stalk=b===amount, blade=tuft.blades[stalk?0:b];
                const h=stalk?tuft.height:blade.h;
                const spread=stalk ? .16 : 1;
                const dx=h*(spread*blade.x+bendX), dz=h*(spread*blade.z+bendZ);
                const bow=stalk ? .13 : blade.bend;
                // Quadratic blade. Project both coefficients into camera
                // space to measure its visible length and orient each glyph.
                const lx=.2*dx, ly=h*(1+bow), lz=.2*dz;
                const qx=dx-lx, qy=h-ly, qz=dz-lz;
                const ld=view[2]*lx+view[6]*ly+view[10]*lz;
                const qd=view[2]*qx+view[6]*qy+view[10]*qz;
                const Lx=view[0]*lx+view[4]*ly+view[8]*lz+u*ld;
                const Ly=view[1]*lx+view[5]*ly+view[9]*lz+v*ld;
                const Qx=view[0]*qx+view[4]*qy+view[8]*qz+u*qd;
                const Qy=view[1]*qx+view[5]*qy+view[9]*qz+v*qd;
                const len=sqrt((Lx+Qx)**2+(Ly+Qy)**2)+.22*sqrt(Qx*Qx+Qy*Qy);
                if(!stalk && b>0 && len<em*(1.04+.32*b))continue;
                const steps=max(2,min(18,len/(em*.63)));
                const opacity=alpha*(stalk?1:.72+.27*blade.phase)*(1+.12*flare);
                for(let j=0;j<steps;j++) {
                    const s=(j+.28)/steps;
                    const a=atan2(-Lx-2*s*Qx,Ly+2*s*Qy);
                    const size=(Z-s*(ld+s*qd))/focal;
                    const k=min(6,floor(s*7));
                    const glyph=stalk?(j%3===1?'i':'l'):blade.word[k];
                    const tint=k<2?dark:k<6?leaf:tip;
                    const drift=peel*s*.24;
                    const px=x+s*(lx+s*qx)+drift*blade.x, py=y+s*(ly+s*qy)+drift*blade.phase;
                    const pz=z+s*(lz+s*qz)+drift*blade.z;
                    ink.add(px,py,pz,glyph,size*(.79+.16*blade.phase),tint,
                        opacity*min(1,steps-j),a+peel*(3+s));
                    // Alternating pairs of leaflets along the longer stems.
                    if((stalk || blade.phase>.83) && steps>5 && s>.22 && s<.78 && j%2===0) {
                        const side=j%4?1:-1;
                        const sx=size*.57*side*cos(a),sy=size*.57*side*sin(a);
                        ink.add(px+sx*view[0]+sy*view[1],py+sx*view[4]+sy*view[5],
                            pz+sx*view[8]+sy*view[9],side>0?'v':'c',size*.84,tip,opacity,a-side*.71);
                    }
                }
                if(!stalk)continue;

                const bud=(Z-ld-qd)/focal;
                const open=fade(2.3,5.7,len/em);
                const petal=flare?stain(tuft.flower,color,flare):tuft.flower;
                ink.add(x+dx,y+h,z+dz,'*',bud,0xffe9ae,alpha,wind*.21);
                if(open<.05)continue;
                // Small heads face the viewer like pressed flowers. Their
                // petals turn on the stem, with the centres held in place.
                for(let i=0;i<tuft.petals;i++) {
                    const a=tau*i/tuft.petals+tuft.phase+.19*wind;
                    const r=bud*(.44+.21*open), sx=r*cos(a), sy=r*sin(a);
                    ink.add(x+dx+sx*view[0]+sy*view[1],y+h+sx*view[4]+sy*view[5],
                        z+dz+sx*view[8]+sy*view[9],tuft.petals===4?'o':tuft.petals===5?'c':'v',
                        bud*.93,petal,alpha*open,a-PI/2);
                }
            }
        }

        const poolZ=landing-travel;
        const waterY=y0+.012;
        const angle=(x,z)=>atan2(x*view[1]+z*view[9],x*view[0]+z*view[8]);
        function surface(x,z,glyph,rgb,alpha,a) {
            if(alpha<.026 || x*x+z*z<rim*rim)return;
            const Z=-(view[2]*x+view[6]*waterY+view[10]*z+view[14]);
            if(Z<.27)return;
            const u=(view[0]*x+view[4]*waterY+view[8]*z+view[12])/Z;
            const v=(view[1]*x+view[5]*waterY+view[9]*z+view[13])/Z;
            if(abs(u)>fx+.04 || abs(v)>fy+.04)return;
            ink.add(x,.012,z,glyph,Z/focal*.98,rgb,alpha*(.84+.16*silhouette(u,v)),a);
        }

        // A bright leading turn followed by smaller, alternating bands.
        // Displacement belongs to the scene-wide wave. Only the reflection
        // and colour of the local water change here.
        function crest(x,z) {
            let amplitude=0;
            for(const w of waves) {
                const d2=(x-w.x)**2+(z-w.z)**2;
                if(d2<w.inner || d2>w.outer)continue;
                const offset=w.r-sqrt(d2);
                const strength=fade(-.13,0,offset)*(1-fade(.024,.84,offset));
                amplitude+=strength*w.amplitude*cos(offset*27);
            }
            return min(1,max(-1,amplitude));
        }
        function wet(x,z) {
            if(bankDistance(x,z-poolZ)<0)return true;
            const p=z+travel;
            return abs(x)<1.1 && abs(x-stream(p))<width(p);
        }
        for(const g of water) {
            const z=g.z-travel;
            if(abs(z)>8 || bankDistance(g.x,z-poolZ)<0)continue;
            const flow=.5+.5*sin(g.z*6.14-t*2.6+g.phase);
            const wave=crest(g.x,z);
            const alpha=(.34+.47*flow*flow+.43*wave)*(1-fade(4,8,abs(z)));
            const tint=g.edge?0xb3dced:0x9ba7ed;
            surface(g.x,z,g.glyph,wave>0?stain(tint,0xf2ddff,wave):tint,alpha,.16*cos(g.phase+t));
        }

        const depth=-(view[6]*waterY+view[10]*poolZ+view[14]);
        if(depth>-.2 && rim<1.68+abs(poolZ) && abs(poolZ)<6.3) {
            const glancing=angle(0,1);
            const visibility=1-fade(3.6,6.3,abs(poolZ));
            for(const g of pool) {
                const x=g.x, z=g.z+poolZ;
                const wave=crest(x,z);
                if(g.tz || g.tx) {
                    const sheen=.5+.5*cos(g.phase-t*1.36);
                    const tint=stain(0xc9a3ed,0xc2f2ff,sheen);
                    surface(x,z,g.glyph,tint,visibility*g.opacity*(.74+.33*sheen+.22*wave),angle(g.tx,g.tz));
                    continue;
                }
                // Broken streaks of sky, running crosswise to the stream.
                // Their long, coherent highlights read even from ankle height.
                const band=.5+.5*cos(29*x+4.8*g.phase+1.94*t+.5*sin(4*x-1.7*t));
                const gleam=band**4;
                const hue=.5+.5*sin(5*x-2*g.z+g.phase*2+t*.73);
                const sky=stain(0x859ded,0xc98fe5,hue);
                const color=stain(sky,0xc2f4ff,min(1,gleam*.9+max(0,wave)));
                const alpha=visibility*g.opacity*(.24+.28*band+.58*gleam+.56*wave);
                surface(x,z,g.glyph,color,alpha,glancing+.08*g.phase);
            }
        }

        // Mirror the actual pose below the plane and intersect the sightline
        // with the water. A rising foot moves its reflection toward the viewer.
        const eye=camera.position, actor=camera.userData.actor;
        const elevation=eye.y-waterY;
        if(actor && elevation>.04 && t>=4.5 && t<10.75) {
            const m=actor.matrixWorld.elements, a=human.positions;
            const strength=fade(4.5,4.95,t)*(1-fade(10.2,10.75,t));
            const slant=angle(view[0],view[8]);
            for(let i=0;i<15000;i+=6) {
                const px=a[i*3],py=a[i*3+1],pz=a[i*3+2];
                const h=m[1]*px+m[5]*py+m[9]*pz+m[13]-waterY;
                if(h<0)continue;
                const s=h/(elevation+h);
                let x=(1-s)*(m[0]*px+m[4]*py+m[8]*pz+m[12])+s*eye.x;
                let z=(1-s)*(m[2]*px+m[6]*py+m[10]*pz+m[14])+s*eye.z;
                if(!wet(x,z))continue;
                const wave=crest(x,z);
                const offset=(.008+.038*s)*sin(38*x-23*z+3*t)+.069*wave;
                x+=offset*view[0];z+=offset*view[8];
                const alpha=(.52-.29*s)*strength*(.87+.27*wave);
                surface(x,z,'=~:.-'[(i/6)%5],i%18?0xb6caff:0xefbdff,alpha,slant);
            }
        }
        function ring(x,z,r,alpha,color,phase,local=true) {
            if(alpha<.035 || r<.04)return;
            const depth=max(.3,-(view[2]*x+view[6]*waterY+view[10]*z+view[14]));
            const n=min(660,max(16,Math.ceil(tau*r*focal*1.55/depth)));
            for(let i=0;i<n;i++) {
                const a=i*tau/n, c=cos(a),s=sin(a);
                const px=x+c*r,pz=z+s*r;
                if(local && !wet(px,pz))continue;
                const shine=.71+.19*sin(3*a+phase)+.1*cos(7*a-2*phase);
                surface(px,pz,i%4?'~':'=',color,alpha*shine,angle(-s,c));
            }
        }
        for(const [x,z,r] of pools) {
            const phase=(t*.26+r*5)%1;
            ring(x,z-travel,r*phase,sin(PI*phase)*.7,0x88c0c9,t*1.7+x,false);
        }
        for(const w of waves) {
            const r=w.r,alpha=min(1,w.amplitude)*(1-fade(1.6,4.8,r));
            ring(w.x,w.z,r,alpha*1.27,0xe3f2ff,r);
            ring(w.x,w.z,r-.082,alpha*.73,0xe3bdff,-r*1.6);
        }
        ink.finish();
    }
    return {root:ink,update};
}
