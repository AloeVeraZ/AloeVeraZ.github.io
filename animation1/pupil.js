import {MathUtils} from 'three';
import {Ink,rankedGlyphs} from './ink.js';

const {sin,cos,sqrt,atan2,min,max,floor,abs,exp}=Math;
const {smoothstep:S,lerp:mix}=MathUtils;
const ramp=rankedGlyphs();
const white=0xfffcff, violet=0xaa85ff;
const bell=x=>exp(-x*x);
const unit=x=>max(0,min(1,x));
const rgb=(r,g,b)=>(r<<16)|(g<<8)|(b|0);
const hash=(i,j)=>((Math.imul(i,1597334677)^Math.imul(j,3812015801))>>>0)/4294967296;

// The same graduation as the portfolio eye in ego.js, from blue-violet
// at the lower left through lavender to pink over the upper lid.
const tint=[];
for(let y=0;y<=128;y++)for(let x=0;x<=192;x++){
    const u=x/192,v=y/128;
    const warm=S(u,.25,.95)*S(v,.2,.9);
    const cool=(1-S(u,.1,.7))*(1-S(v,0,.7));
    tint.push(rgb(206+49*warm-90*cool,190-70*warm-20*cool,255-14*warm));
}

export function pupil(side=-1){
    const ink=new Ink(side<0?41000:7400);
    ink.renderOrder=4;
    function update(t,blink,gazeX,gazeY,stress,breakout,opacity,span,paired){
        ink.clear();
        if(opacity<.01||span<.27)return ink.finish();
        const portrait=paired*(1-S(span,19,38));
        const em=1/min(side<0?89:39,max(1,span));
        const light=opacity*(1-.12*portrait);
        // A distant eye shares the face's character cells. Leave the pupil
        // unprinted and set the corner highlights on either side of it.
        if(span<3.9){
            const strength=(1-S(span,2.3,3.9))*light;
            ink.add(0,0,0,blink>.54?'-':"'",em,white,strength*.79);
            if(span>1.06)for(const sign of [-1,1]){
                ink.add(sign*em*.71,0,0,sign===side?'~':'-',em,0xe7c7de,strength*.94);
                if(span>2.02)ink.add(sign*em*1.4,0,0,'.',em,0xce9cbe,strength);
            }
            if(span<=2.3)return ink.finish();
        }
        const alpha=light*S(span,2.3,3.9);
        const cx=gazeX*.34+sin(t*2.27)*.027-portrait*side*.027;
        const cy=gazeY*.14+.016*cos(t*2.63)+portrait*.021;
        const iris=.355+.047*portrait;
        const pupil=.35+.028*sin(t*1.88)+.019*cos(t*3.41)-.119*stress+.067*portrait;
        const irisWave=(t*.31+4.61)%1;
        const step=em*.62;
        const wide=1+.22*(1-breakout);
        const tall=.49+.23*(1-breakout);
        const cols=floor(wide/step),rows=floor(tall/em);
        const aura=(1-breakout)*(1-portrait);
        const upper=mix(.404,.286,portrait)+.043*stress;
        const lower=mix(.342,.184,portrait);
        const fine=S(span,9,24);
        for(let i=-cols;i<=cols;i++){
            const x=i*step, u=side*x;
            const taper=max(0,1-x*x)**1.08;
            const tilt=portrait*(.044*u-.022*sin(3*u))+.014*cy;
            const close=tilt-.116*blink*taper;
            const top=close+(1-blink)*taper*(upper+.065*u*portrait);
            const bottom=close-(1-blink)*taper*(lower-.026*u*portrait);
            const crease=(upper+.09)*taper**.8+tilt;
            const fold=-(lower+.068)*taper**.8+tilt;
            const dx=(x-cx)/iris;
            const glint=x-.28*cx;
            const key=floor(96+78*x);
            const outside=1-S(abs(x),.94,wide+.01);
            const sweep=bell((x-.71*sin(t*.86))/.048)*aura;
            for(let j=-rows;j<=rows;j++){
                const y=j*em;
                const dist=min(top-y,y-bottom);
                const rim=abs(dist);
                const jitter=hash(i+273,j-461);
                let color=tint[key+193*floor(64+86*y)],tone=0;
                if(dist>=0&&taper>0){
                    const dy=(y-cy)/iris;
                    const k=sqrt(dx*dx+dy*dy);
                    const z=sqrt(max(0,1-(x*x+y*y)/.78));
                    const sun=unit(.26*x+.34*y+.9*z);
                    if(k<1){
                        if(k>=pupil){
                            const a=atan2(dy,dx);
                            const fibre=.5+.5*sin(a*34+sin(a*9+t*.3)*1.6+t*.25);
                            const fineRay=.5+.5*sin(a*71-t*.7);
                            tone=.2+.62*fibre*S(k,pupil-.06,.7)*(1-S(k,.78,1));
                            tone+=.24*bell((k-.48)/.07)+.12*fineRay*(1-S(k,.6,1));
                            tone+=.38*bell((k-irisWave*1.25)/.055)+.21*bell((k-((irisWave+.5)%1)*1.25)/.038);
                            tone*=(1-.93*S(k,.9,1))*(.42+.72*sun);
                            const cold=S(k,.42,.7);
                            const blue=.21*(1+sin(a*3+t*.8))*S(k,.5,.92);
                            color=rgb(255-66*cold-48*blue,128+61*k*(1-cold)+20*blue,214+41*cold);
                        }
                    }else{
                        // Long runs of equal-weight letters model the round
                        // white. Thin branching veins depart from the corners.
                        tone=.083+.67*sun**1.5;
                        const flow=sin(x*24+t*.33)+.37*sin(x*68+y*31);
                        const vein=sin(y*47+flow*1.36+sin(17*y+11*x));
                        if(abs(vein)<.094&&k>1.31&&fine>.5){
                            tone+=.16*(.67+.33*sin(3*t+x*4));
                            color=0xf789da;
                        }
                        if(portrait>.5)color=0xecd0dc;
                    }
                    tone*=.25+.75*S(top-y,0,.096);
                    tone*=.67+.33*S(y-bottom,0,.035);
                    // Two quiet reflected highlights travel much less than
                    // the pupil. No line is drawn around the dark centre.
                    const gy=y-cy*.28;
                    const glint1=(glint-.3*iris)**2+(gy-.34*iris)**2;
                    const glint2=(glint+.24*iris)**2+(gy+.3*iris)**2;
                    if(glint1<max(.031,em*.68)**2 || glint2<.00016){
                        tone=1;color=white;
                    }
                }else if(aura>0||portrait>.01){
                    const skin=bell(rim/.117)*.19+.064;
                    const grain=sin(15*x+sin(8*y+t*.75)*3+sin(25*y+t*.47));
                    const flow=.5+.29*grain+.18*cos(23*y+5*x-t*.31)+.12*sin(37*x+18*y);
                    tone=(skin+.245*S(flow,.4,.9))*aura;
                    tone+=taper*(.52*bell((y-crease)/(.009+.54*em))+
                        .27*bell((y-fold)/(.007+.45*em)))*(aura+.39*portrait);
                    tone*=outside*(1-S(abs(y),tall-.18,tall));
                    if(flow>.65)color=violet;
                }
                if(rim<.81*em&&taper>.005){
                    const ridge=top-y<y-bottom?.91:.62;
                    tone=max(tone,ridge*(1-.49*portrait)*unit(1.4-rim/em));
                    if(portrait>.5)color=0xe8bbcb;
                }
                if(tone<.045)continue;
                // At each letter's own pace, shift by one density step.
                // Motion remains in the shading instead of spinning the type.
                const tick=floor(t*(3+5*jitter)+jitter*17);
                const shift=hash(i+tick*17,j-tick*7)<.15+.22*sweep?(jitter>.5?1:-1):0;
                const index=floor(tone*(ramp.length-1)+jitter)+shift;
                const char=ramp[max(1,min(ramp.length-1,index))];
                const strength=alpha*(.54+.69*unit(tone))*S(tone,.047,.205);
                ink.add(x,y,0,char,em*.97,color,strength);
            }
        }
        ink.finish();
    }
    return {root:ink,update};
}
