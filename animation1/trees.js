import {Vector3} from 'three';
import {Ink} from './ink.js';

const {sin,cos,PI,abs,min,max,sqrt,atan2}=Math;
const tau=2*PI;
const v=(x,y,z)=>new Vector3(x,y,z);
function fade(a,b,x) {
    const t=min(1,max(0,(x-a)/(b-a)));
    return t*t*(3-2*t);
}

export function trees() {
    const ink=new Ink(15000);
    ink.renderOrder=-2.5;
    let seed=78132;
    const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const noise=()=>rnd()*2-1;
    const pick=chars=>chars[Math.floor(rnd()*chars.length)];
    const trunks=[],petals=[];
    const wood=[0x796486,0x614e74,0x524677,0x363c69,0x404274];
    const flowers=[0x85f5df,0x62ccc6,0x588fc6,0x7865b7,0xb68bec,0xfaa2c9,0xff8d83,0xffbf81];

    function tree(x,z,h,bow,rake,spray) {
        const marks=[];
        const phase=tau*rnd();
        const scale=.84+h*.061;
        const shade=.64+.29*rnd();
        trunks.push({marks,z,phase});
        function put(p,d,glyph,size,color,alpha,twist=0,leaf=false,parent=null) {
            // Keep the original branch skeleton. Each fan tip also knows
            // which vein to trace when the lens comes close enough.
            const end=parent || (leaf?p:p.clone().add(d));
            marks.push({p,end,glyph,size,color,alpha,twist,leaf,
                flex:(p.y/h)**1.67,phase:p.y*.92+p.x*.57+p.z*.41,
                tipFlex:(end.y/h)**1.67,tipPhase:end.y*.92+end.x*.57+end.z*.41});
        }

        // Each letter follows the tangent of its branch, including the
        // small return curl where the new wood starts growing into the wind.
        function stroke(curve,length,order) {
            const steps=Math.ceil(length/(scale*(order===0?.086:.072)));
            for(let j=0;j<steps;j++) {
                const u=j/steps,p=curve(u),d=curve(u+1/steps).sub(p);
                const width=scale*(.132-.014*order)*(1+.13*noise());
                const letter=pick(order===0?'|l|I(|)|i':'i|!|:()');
                put(p,d,letter,width,pick(wood),shade*(1-order*.15),noise()*.1);
                if(!order) {
                    const r=.064*scale*(1-u)**.81;
                    const edge=p.clone().add(v(-r,.023,r*.45));
                    put(edge,d,pick('!|()l:'),width*.85,0xbf889f,shade*(1-u)*.74);
                    if(u<.62)put(p.clone().add(v(r,.04,-r)),d,pick('||:i;'),width*.95,0x465c89,.56);
                }
            }
        }

        // A fan divides at each tier. A notch in its lip separates the
        // lobes, and the final fork opens into a tiny flowering spray.
        function fan(start,azimuth,lean,r,colorIndex) {
            const width=.86+rnd()*.62;
            const yaw=azimuth+.6*noise();
            const size=.093*scale*(.88+rnd()*.41);
            const petalsTint=flowers[colorIndex];
            let inner=[start];
            for(let tier=0;tier<3;tier++) {
                const outer=[];
                const n=3<<tier;
                for(let i=0;i<n;i++) {
                    const u=(i+.5)/n*2-1;
                    const a=lean+u*width;
                    const d=v(sin(a)*cos(yaw),cos(a),sin(a)*sin(yaw));
                    const dist=r*(tier+1)/3*(1-.22*max(0,1-abs(u)*4)+noise()*.091);
                    const p=start.clone().addScaledVector(d,dist);
                    const tint=flowers[(colorIndex+6+tier+(abs(u)>.72?1:0))%8];
                    put(p,d,pick(tier===2?'v*+.:o':"i'Y!"),size*1.12,tint,
                        (.41+.26*tier)*(.62+.37*rnd()),noise()*.4,true,inner[tier?i>>1:0]);
                    outer.push(p);
                }
                inner=outer;
            }
            if(rnd()<.32)petals.push({start,phase:rnd(),color:petalsTint,dx:noise()});
        }

        const a=noise()*.35, b=noise()*.36;
        const stem=u=>v(x+bow*u*u+a*sin(u*tau)*u,
            .19+h*u,z+rake*u+b*sin(PI*u*1.6));
        stroke(stem,h+.43*abs(bow),0);
        const forks=4+Math.floor(h*.8);
        const tone=Math.floor(rnd()*8);
        for(let j=0;j<forks;j++) {
            const u=.17+.77*(j+rnd()*.72)/forks;
            const base=stem(u), az=j*2.39+phase+.4*noise();
            const span=h*(.19+.17*rnd())*(1.16-.52*u);
            const dir=v(cos(az),0,sin(az));
            const wind=v(bow*.47,0,rake*.23);
            const curve=t=>base.clone().addScaledVector(dir,span*(.91*t+.13*sin(t*PI)))
                .addScaledVector(wind,t*t*u)
                .add(v(.14*sin(t*PI),span*(.48*t+.19*t*t+.07*sin(t*tau)),0));
            stroke(curve,span*1.31,1);
            for(const side of [-1,1]) {
                const f=.28+.32*rnd(), fork=curve(f),angle=az+side*(.52+.8*rnd());
                const sideDir=v(cos(angle),0,sin(angle));
                const reach=span*(.32+.37*rnd());
                const split=t=>fork.clone().addScaledVector(sideDir,reach*t)
                    .add(v(0,reach*t*(1.06-.36*t),0));
                stroke(split,reach*1.22,2);
                if(rnd()<.73)fan(split(1),angle,.84,reach*.47+.084,(tone+j)%8);
            }
            if(rnd()<.88)fan(curve(1),az,.74,span*.25+.106,(tone+j+1)%8);
        }
        fan(stem(1),phase,.21,.35*scale,tone);

        // A handful of low arching limbs carry larger, five-lobed flowers.
        // Their stems face across the path. The petals fold back in depth.
        if(spray) {
            const origin=stem(spray);
            const length=min(1.42,h*.24), yaw=atan2(x,3-z);
            const bough=t=>origin.clone().add(v(-Math.sign(x)*length*t,
                length*(.31*t+.24*sin(t*PI)),.31*t*sin(phase)));
            stroke(bough,length*1.35,1);
            for(let b=0;b<3;b++) {
                const p=bough(1-b*.25), r=length*(.33-b*.079);
                const tilt=yaw+b*.5-.29;
                const facing=v(cos(tilt),.18*noise(),sin(tilt));
                const center=(x<0?5:0)+b;
                put(p,v(0,1,0),'*',r*.72,0xffdeba,.92,0,true);
                for(let j=0;j<5;j++) {
                    const a=phase+j*tau/5;
                    const reach=r*(.71+.35*rnd());
                    let inner=[p];
                    for(let ring=1;ring<=3;ring++) {
                        const color=flowers[(center+3-ring)%8];
                        const outer=[];
                        for(let i=0;i<ring;i++) {
                            const q=a+.88*((i+.5)/ring-.5);
                            const d=facing.clone().multiplyScalar(cos(q)).add(v(0,sin(q),0));
                            const tip=p.clone().addScaledVector(d,reach*ring/3);
                            tip.z+=.17*r*cos(5*q);
                            put(tip,d,pick(ring===3?'*.v+':'!Yo'),r*.38,color,.91,noise()*.2,
                                true,inner[Math.floor(i*(ring-1)/ring)]);
                            outer.push(tip);
                        }
                        inner=outer;
                    }
                }
                petals.push({start:p,phase:rnd(),color:flowers[center],dx:noise()});
            }
        }
    }

    // Irregular openings leave room for the hills beyond both banks. In
    // the side view the far bank carries on behind the passing foreground.
    for(const a of [
        [-2.55,-.88,4.1,1.44,-.62,.27],[2.86,-1.6,3.46,-1.55,.41,.38],
        [-2.23,3.67,4.75,1.29,.3],[2.93,4.72,4.98,-1.61,-.88,.22],
        [-3.52,5.62,2.48,.51,-.52],[2.2,6.88,2.72,-.74,-.52],
        [-4.8,-4.2,5.47,1.81,-.97],[-4.21,-4.83,2.73,.57,.36],
        [4.87,-5.73,5.32,-2.38,.75],[5.78,-4.51,2.81,.88,-.55],
        [6.95,1.75,4.16,1.37,-2.33,.4],[5.35,3.21,3.27,.56,-1.11],
        [4.27,7.12,4.6,-.2,-1.25],[4.72,7.94,2.31,.83,-.71],
        [10.21,-2.82,6.12,-.62,1.7],[9.83,6.13,5.2,-1.52,-1.65],
        [-5.65,-9.8,6.52,-1.55,.47],[-3.85,-9.19,3.61,.74,-.39],
        [4.51,-10.2,6.8,-1.39,-.39],[2.93,-11.31,2.46,-.48,-.53],
        [-3.46,9.4,5.45,.59,.52,.32],[3.19,10.8,3.64,-1.21,.55,.26],
        [-4.77,12.89,4.41,1.95,-.28],[4.63,11.75,5.54,-1.24,-.64],
        [5.55,12.6,3.36,-1.08,-.18],[-2.63,14.48,3.46,.71,-.52,.46],
    ])tree(...a);

    function update(t,travel,opacity,camera) {
        ink.clear();
        if(opacity<=.003){ink.finish();return}
        const m=camera.matrixWorldInverse.elements;
        const sx=camera.projectionMatrix.elements[0],sy=camera.projectionMatrix.elements[5];
        const rows=camera.userData.rows||92;
        const lens=.5*sy*rows;
        // On large monitors preserve the size of the type and space the
        // tiny secondary veins a little farther apart.
        const detail=min(1,100/rows)*min(1,1.86/camera.aspect);
        const wave=t*tau/8;

        // The type is drawn without a depth buffer. Project a soft capsule
        // around the figure so even a close branch leaves its profile clear.
        const focusY=.94;
        const distance=max(.01,-m[14]-focusY*m[6]);
        const cx=(m[12]+focusY*m[4])/distance;
        const cy=(m[13]+focusY*m[5])/distance;
        const radius=min(.165,.36/distance);
        let depth,u,v;
        function visible(x,y,z) {
            depth=-(m[2]*x+m[6]*y+m[10]*z+m[14]);
            if(depth<.55)return 0;
            u=(m[0]*x+m[4]*y+m[8]*z+m[12])/depth;
            v=(m[1]*x+m[5]*y+m[9]*z+m[13])/depth;
            const margin=1.025+.18/depth;
            if(abs(u*sx)>margin||abs(v*sy)>margin)return 0;
            const dx=u-cx,dy=max(0,abs(v-cy)-.73/distance);
            const clear=fade(radius*.67,radius*1.66,sqrt(dx*dx+dy*dy));
            return opacity*clear*fade(.55,1.54,depth)*(1-fade(5.5,18,depth)*.96);
        }
        for(const trunk of trunks) {
            const wind=sin(wave*2+trunk.phase)*.26+sin(wave+trunk.z*.64)*.74;
            for(const k of trunk.marks) {
                const {p,end}=k;
                const sway=(.36*wind+.11*sin(wave*3+k.phase))*k.flex;
                const tremor=k.leaf?sin(wave*7+k.phase*3):0;
                const x=p.x+sway,z=p.z-travel+sway*.46,y=p.y-sway*.24+.034*tremor;
                const alpha=visible(x,y,z);
                if(alpha<.01)continue;
                const tip=(.36*wind+.11*sin(wave*3+k.tipPhase))*k.tipFlex;
                const dx=end.x+tip-x,dz=end.z-travel+tip*.46-z;
                const dy=end.y-tip*.24-y+(k.leaf?.034*sin(wave*7+k.tipPhase*3):0);
                const dd=-(m[2]*dx+m[6]*dy+m[10]*dz);
                const du=m[0]*dx+m[4]*dy+m[8]*dz-u*dd;
                const dv=m[1]*dx+m[5]*dy+m[9]*dz-v*dd;
                const em=depth/lens;
                const length=sqrt(du*du+dv*dv)/em;
                const angle=p===end?0:k.leaf?atan2(du,-dv):atan2(-du,dv);
                const tone=alpha*k.alpha*(1+.19*tremor);
                const scale=min(1.13,max(.8,k.size/em));
                ink.add(x,y,z,k.glyph,em*scale,k.color,tone,angle+k.twist+.22*tremor);

                // Insert the midpoint, then quarter points, etc. Existing
                // letters stay rooted as the next level comes into view.
                const span=length*(k.leaf?detail*detail:.55+.45*detail);
                for(let n=1;n<=16 && span>n*.89;n*=2) {
                    const a=fade(.89,1.42,span/n)*tone;
                    for(let j=0;j<n;j++) {
                        const f=(j+.5)/n,s=(depth+f*dd)/lens;
                        const px=x+f*dx,py=y+f*dy,pz=z+f*dz;
                        ink.add(px,py,pz,k.leaf?'i':j%3===2?'!':'|',s*1.03,
                            k.color,a*(k.leaf?.74:1),angle);
                        if(k.leaf && n===1 && span>2) {
                            const shine=fade(2,4.5,span)*a*.8;
                            const across=.75*s/(length*em);
                            for(const side of [-1,1]) {
                                const q=side*across;
                                ink.add(px+q*(dv*m[0]-du*m[1]),py+q*(dv*m[4]-du*m[5]),
                                    pz+q*(dv*m[8]-du*m[9]),')',s*.95,k.color,shine,angle+side*.73);
                            }
                        }
                    }
                }
            }
        }
        for(const petal of petals) {
            const f=(t/8+petal.phase)%1, p=petal.start;
            const x=p.x+f*petal.dx*1.92+.21*sin(t*2+p.y);
            const y=p.y*(1-f),z=p.z-travel+f*(1.31+.64*petal.dx);
            const alpha=visible(x,y,z)*sin(f*PI);
            ink.add(x,y,z,',',depth/lens*1.1,petal.color,alpha,t*2+p.x);
        }
        ink.finish();
    }

    return {root:ink,update,trunks};
}
