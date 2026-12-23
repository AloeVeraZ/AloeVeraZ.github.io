import {MathUtils,Vector3} from 'three';
import {Ink} from './ink.js';

const {smoothstep:S,lerp:mix}=MathUtils;
const {sin,cos,PI,abs,floor}=Math, tau=2*PI;

// A continuous palette for light passing along a line of type. The sampling
// frequency controls whether an entire strand or just one petal changes hue.
const dyes=[0x8afcff,0x468eff,0x994aff,0xfa45fa,0xff5089,0xff9d44,0xffed96,0x6affbc];
const spectrum=Array.from({length:512},(_,i)=>{
    const k=i>>6,a=dyes[k],b=dyes[(k+1)%dyes.length];
    const channel=shift=>Math.round(mix((a>>shift)&255,(b>>shift)&255,(i%64)/64))<<shift;
    return channel(0)|channel(8)|channel(16);
});
export const dye=u=>spectrum[floor(u*512)&511];

const scratch=new Vector3();
export function valley(){
    const root=new Ink(28300);
    root.renderOrder=-5;
    const {max,min}=Math;
    let seed=26173;
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);

    // A horseshoe of cliffs around the walk. Each river has a bearing,
    // lip height, half-width of the flow and width of the basalt shelf.
    const falls=[
        [-.476,.318,.048,.205],[.503,.224,.036,.146],
        [.987,.27,.024,.157],[1.54,.326,.054,.224],
        [2.207,.254,.039,.17],[2.615,.196,.023,.13]
    ];
    const cliff=13.6;
    const peaks=[
        [-.94,.31,.24],[-.56,.47,.26],[-.286,.405,.235],[.13,.32,.217],
        [.412,.45,.31],[.663,.36,.21],[.89,.395,.19],[1.26,.345,.33],
        [1.607,.463,.265],[1.828,.377,.19],[2.068,.42,.255],
        [2.37,.309,.178],[2.667,.44,.37],[3.02,.358,.24]
    ];
    function profile(a,j) {
        const crag=.022*sin(a*27+j)+.013*cos(a*56-j*7)+.007*sin(a*121)+.004*sin(a*257+j);
        if(j===0){
            let top=.146+.023*cos(a*11);
            for(const [b,tip,w] of peaks){
                const slope=(a-b)/w;
                top=max(top,tip-abs(slope)*(slope<0?.3:.21));
            }
            return top+crag;
        }
        if(j===1) {
            const high=abs(sin(a*6.36+.19))*.084+abs(sin(a*12.49+.35))*.045;
            return .24-high+crag*.79+.071*sin(a*9.6);
        }
        let h=.062+.041*sin(9*a);
        for(const [b,level,width,shelf] of falls){
            const e=abs(a-b);
            const lip=S(e,width,width*1.68)*.032;
            h=max(h,(level+lip+.007*sin(a*67)*S(e,width,shelf))*(1-S(e,shelf*.49,shelf)));
        }
        return h+crag*.21;
    }

    // Snow picks out the sunward facets. Sloping courses of smaller marks
    // trace the faults below. Only the visible azimuths are printed each frame.
    const layers=[34,22,cliff].map((radius,j)=>{
        const cols=[];
        for(let i=0;i<890;i++){
            const a=-1.38+i*.00565;
            const h=profile(a,j);
            const r=radius*(j===2?1:1+.062*sin(a*9+j)+.05*sin(a*5-j*2));
            const slope=(profile(a+.006,j)-profile(a-.006,j))/.012;
            const n=max(1,Math.ceil((h-[.118,.062,.004][j])/.0109));
            const marks=[];
            for(let k=0;k<n;k++){
                const f=k/n, u=a+.031*f*sin(13*a+f*3+j);
                const line=sin(93*u+3.6*f+1.56*cos(51*u-f*2.6));
                const grain=random();
                const facet=sin(28*u+j+f*2.8)+.52*line;
                const snow=j===0 && f<(.08+grain*.2+facet*.17)*S(h,.219,.41);
                const edge=k===0 || (j===0 && k===1);
                const seam=abs(line)>.81;
                const glyphs=snow?'MWX0v#+':edge?'^/YvA*':j===2?'|il!:;':seam?'/(vY)':'.,~+:;';
                const color=snow?(line>.35?0xffc1e1:0xc0bcff):edge?
                    [0xc598ec,0xa784eb,0x887acf][j]:
                    facet>.29?[0x9763ba,0x7762b4,0x6451a0][j]:
                    [0x5552a1,0x47407d,0x37325e][j];
                const glow=edge?.86:snow?.78:.39+.39*grain+.18*line;
                const alpha=glow*(1-f**2)*(.74+.21*grain);
                if(alpha<.074)continue;
                const y=r*(h-.0109*k+.002*(grain-.5));
                const rr=r*(1-.09*f*(j===2?.47:1));
                marks.push({x:rr*sin(u),y,z:-rr*cos(u),color,alpha,
                    glyph:glyphs[floor(grain*glyphs.length)],turn:j===2?line*.08:min(.7,max(-.7,slope*.19))});
            }
            cols.push({x:r*sin(a),z:-r*cos(a),a,marks});
        }
        return cols;
    });
    const spray=Array.from({length:172},()=>[random(),random(),random(),random()]);

    function update(t,travel,opacity,camera){
        root.clear();
        if(opacity<=0)return root.finish();
        const view=camera.matrixWorldInverse, m=view.elements;
        const sx=camera.projectionMatrix.elements[0], sy=camera.projectionMatrix.elements[5];
        const lens=sy*.5*camera.userData.rows;
        // Give the distant valley a wider horizontal field on phones. The
        // moons move as whole discs, so their rings retain their curvature.
        const fit=.47+.53*S(camera.aspect,.53,1.12);
        let disc=null;
        function mark(x,y,z,c,size,color,alpha,angle=0){
            const d=-(m[2]*x+m[6]*y+m[10]*z+m[14]);
            if(d<=.1)return;
            const across=m[0]*x+m[4]*y+m[8]*z+m[12];
            const shift=(disc??across)*(1-fit);
            const u=(across-shift)/d;
            const v=(m[1]*x+m[5]*y+m[9]*z+m[13])/d;
            if(abs(u*sx)>1.025||abs(v*sy)>1.035)return;
            const space=.14+.86*S(abs(u)*(1.8-.8*fit)+.21*abs(v),.032,.24);
            root.add(x-shift*m[0],y-shift*m[4],z-shift*m[8],c,size*d/lens,color,opacity*alpha*space,angle);
        }

        // Two blooming moons with inclined, counter-rotating rings.
        for(const [a,H,R] of [[-.367,12.73,4.7],[1.27,12.92,5.44]]){
            const u=sin(a),w=cos(a),r=38;
            const height=H+.8*sin(t*.91+a);
            const size=R*(.96+.085*sin(t*2.53));
            scratch.set(r*u,height,-r*w-travel).applyMatrix4(view);
            if(abs(scratch.x)*fit>-scratch.z/sx+size*2.5)continue;
            disc=scratch.x;
            for(let j=0;j<21;j++){
                const v=(j+1)/21,n=24+8*j;
                for(let i=0;i<n;i++){
                    const phase=i*tau/n+t*.19+v*.85;
                    const thread=cos(phase*11+sin(phase*3+.64*t)*2.3+v*3.2);
                    const radius=(.17+.83*v)*size*(1+.23*thread*v+.08*sin(phase*6+t)*v);
                    const dx=cos(phase)*radius;
                    const y=height+sin(phase)*radius;
                    const crest=.63+.32*sin(v*17-t*1.79+thread*.85);
                    mark(r*u+w*dx,y,-r*w+u*dx-travel,'i|oAX#-:+'[(i+j*3)%9],.95,
                        dye(.61+.32*v+.078*sin(phase*7+t)+t*.034),(.94-.54*v)*crest,phase-PI*.5);
                }
            }
            for(let j=0;j<3;j++)for(let i=0;i<238;i++){
                const p=i*tau/238+t*.21;
                const x=size*(1.39+.16*j)*cos(p),z=size*sin(p);
                const y=height+.31*x+.19*z+.18*sin(p*4+t);
                mark((r+z)*u+w*x,y,-(r+z)*w+u*x-travel,
                    i%79===0?'*':'-',.97,j===0?0xffbbb2:0xb897fb,(.46+.24*sin(p*4+t))*(1-.26*j),.3);
            }
        }

        disc=null;
        for(const layer of layers)for(const col of layer){
            scratch.set(col.x,2,col.z-travel).applyMatrix4(view);
            if(abs(scratch.x)*fit>(-scratch.z+4)/sx+2.7)continue;
            const gleam=.93+.13*sin(col.a*19+t*1.47);
            for(const p of col.marks)mark(p.x,p.y,p.z-travel,p.glyph,1.05,p.color,p.alpha*gleam,p.turn);
        }

        // Sheets split around the rocks, then accelerate in plumes of type.
        // The bottom fans out into splashes and suspended flecks of spray.
        for(const [a,h,width] of falls) {
            const u=sin(a),w=cos(a);
            const top=cliff*h, half=cliff*width;
            scratch.set(cliff*u,top*.57,-cliff*w-travel).applyMatrix4(view);
            if(abs(scratch.x)*fit>(-scratch.z+3.2)/sx+2.8)continue;
            const point=(x,y,forward,c,size,color,alpha,angle=0)=>{
                const r=cliff-forward;
                mark(r*u+w*x,y,-r*w+u*x-travel,c,size,color,alpha,angle);
            };
            const strands=Math.ceil(half*24);
            for(let j=-strands;j<=strands;j++){
                const f=j/strands, stream=.46+.36*cos(f*8+a*5)+.23*sin(19*f+t*.88);
                const base=half*f;
                for(let i=0;i<47;i++){
                    const age=(i/47+t*(.73+width*1.22)+a*7+j*.313+13)%1;
                    const drop=age*(.45+.55*age);
                    const split=S(drop,.32,.62)*sin(a*3.52);
                    const x=base*(.94+.41*drop)+.095*sin(f*12+age*9+t)*drop+.27*split;
                    const y=top-(top-.41)*drop+.035*cos(f*11+t);
                    const reach=.15+age*(.63+.14*cos(j*3.6))+.19*sin(PI*age)+.54*abs(split);
                    const shimmer=.75+.23*cos(i*.41+age*27+f*19);
                    const alpha=(.22+.72*stream)*shimmer*(1-S(drop,.93,1));
                    const color=age<.095||stream>.78?0xc8f9ff:stream>.44?0x80cbec:0x8c86ff;
                    point(x,y,reach,'i!:|;lYv.'[(i+strands+j)%9],1.02,color,alpha,.1*f);
                }
            }
            for(const [s,b,c,e] of spray){
                const f=(b+t*(.75+c*.35))%1;
                const x=(s-.5)*half*(2.55+f*2.36)+.27*sin(a*3.52);
                const y=.43+e*.19+(.19+.69*c)*sin(f*PI);
                const alpha=sin(PI*f)*(.96-.38*c);
                point(x,y,1.42+.72*f,c<.13?'*':s>.58?':':'.',1.08,c<.34?0xccffff:0x91a8fb,alpha);
                point(x*1.44,.45+c*.21,1.67+e*1.2,'~',.92,0x7eafff,alpha*.71);
            }
        }
        root.finish();
    }
    return {root,update,summits:layers[0]};
}

// Filaments unspool from the two outer corners. Their crests trace the
// temples, collarbones and sleeves, then wind together around each calf.
export function unfurl() {
    const root=new Ink(6800);
    root.renderOrder=-1;
    const motifs="icf+!;xvYo*.:-~";
    function update(t,left,right,camera,form){
        root.clear();
        const open=S(t,2.84,3.28),close=S(t,4.73,5.32);
        if(open===0||close===1)return root.finish();
        const lens=camera.projectionMatrix.elements[5]*camera.userData.rows*.5;
        const view=camera.matrixWorldInverse.elements;
        for(const side of [-1,1]){
            const eye=side===-1?left:right;
            for(let j=0;j<17;j++){
                const phase=j*2.39996;
                const arm=j%3===0;
                const path=arm?.47:1;
                const tip=Math.min(path,form*1.06+.076+.052*sin(phase));
                const tail=Math.max(0,form*1.23-.146+.037*cos(phase));
                if(tail>=tip)continue;
                for(let i=0;i<162;i++){
                    const v=i/161;
                    const f=mix(tail,tip,v);
                    const cheek=S(f,0,.052), shoulder=S(f,.063,.161);
                    const hip=S(f,.18,.44);
                    const guide=.061*cheek+shoulder*(.165-(arm?-.095:.141)*hip);
                    const arc=phase+f*13.52-t*4.1;
                    const width=(.024+.078*shoulder+.19*v*v)*cheek;
                    const bend=sin(v*PI)*(.46+.42*cos(arc+v*6.));
                    const curl=width*(.32+v**2+.22*bend);
                    const x=eye.x+side*(guide+curl*cos(arc)+.032*bend*cheek);
                    const y=eye.y-f*1.65+.036*sin(arc*2)*cheek+.05*cheek*(1-shoulder);
                    const z=eye.z-.075*cheek+sin(arc)*curl;
                    const depth=-(view[2]*x+view[6]*y+view[10]*z+view[14]);
                    if(depth<.05)continue;
                    const alpha=open*(1-close)*(.34+.69*bend)*sin(v*PI)*S(tip-tail,.04,.15);
                    const color=j%4===0 ? 0xffe8c2 : dye(.78+.73*v+.15*sin(phase)+f*.42+side*.08);
                    root.add(x,y,z,motifs[(i*7+j)%motifs.length],depth/lens*.91,color,
                        alpha,.41*cos(arc)+.62*sin(v*5.2+phase));
                }
            }
        }
        root.finish();
    }
    return {root,update};
}
