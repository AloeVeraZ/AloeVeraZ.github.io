import {MathUtils,Vector3,Euler,Matrix4} from 'three';
import {Ink} from './ink.js';

const {sin,cos,sqrt,min,max,abs,floor,PI}=Math;
const {smoothstep:S}=MathUtils;
const stone=[0x976bc9,0x7666bc,0x948be0,0xb5a0fb,0xdbbafa];
const bark=[0xcb94ca,0xb2a1ee,0xf7cab4,0x9383d1];
const water=[0x77bae8,0x94e5ff,0xb6baff,0xe1edff];

// Keep the colours and actual runs of type from the valley. Each piece
// has a local axis of rotation and a sequence of smaller fractures.
// All release times are fixed so seeking or replaying gives the same fall.
export function fragments(woods,hills){
    const root=new Ink(18000);
    root.renderOrder=-.5;
    let seed=37917;
    const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const signed=()=>2*rnd()-1;
    const pick=a=>a[floor(a.length*rnd())];
    function mark(group,x,y,z,char,color,alpha,angle=0,size=1){
        const seam=sin(12*x+4*y+5*z)+.52*cos(22*y-8*z);
        const grain=rnd();
        const split=.43+.19*y+.068*seam+.09*signed()-.25*grain**8;
        group.push({x,y,z,char,color,alpha,angle,size,split,
            vx:1.25*x+.41*seam+.52*signed(),vy:1.37*y+.79*grain+.46*signed(),
            vz:.95*signed(),spin:signed()*9,seed:grain});
    }

    // A fault cuts underneath the snow line. Several layers of the
    // exposed rock define an irregular wedge under the original peak.
    function summit(a,span){
        const piece=[];
        const columns=hills.summits.filter(column=>abs(column.a-a)<span);
        const high=max(...columns.map(column=>column.marks[0].y));
        const width=span*68;
        for(const column of columns){
            const u=(column.a-a)/span,x=u*.5;
            const lip=-.07+.032*sin(12*u)+.04*u;
            const bottom=lip-(1-abs(u)**1.38)*(.24+.04*sin(u*24)+.06*cos(u*7));
            const cut=.055*sin(u*6)+.026*cos(u*17);
            let count=0;
            for(const stoneMark of column.marks){
                const {y,glyph,turn,color,alpha}=stoneMark;
                const v=.42+.58*(y-high)/width-.086*abs(u);
                if(v<lip)continue;
                const z=(column.marks[0].y-y)*.23/width+cut;
                mark(piece,x,v,z,glyph,color,alpha*(count<3?1.41:1.12),turn);
                count++;
            }
            if(!count)continue;
            for(let y=lip;y>=bottom;y-=.032){
                const f=(lip-y)/(lip-bottom+.001);
                const z=.14+cut-.24*f+.026*signed();
                const c=y===lip?pick('vY=+#'):pick('i!/:;~');
                mark(piece,x+.015*f,y,z,c,pick(stone),(.51+.44*rnd())*(1-.63*f),u*.48);
            }
        }
        // A broken stream still spills from one side of the ledge.
        for(let line=0;line<6;line++){
            const x=-.139+line*.011;
            const length=.21+rnd()*.31;
            for(let v=0;v<length;v+=.026){
                mark(piece,x-.025*v+.015*signed()*v,.007-v,.16+.21*v,
                    pick('!i|:.'),pick(water),(.69+.31*rnd())*(1-v/length),.07);
            }
        }
        return piece;
    }

    function tree(index){
        const piece=[];
        const {marks}=woods.trunks[index];
        const base=marks[0].p;
        const height=max(...marks.map(m=>m.p.y))-base.y;
        const centre=marks.reduce((sum,m)=>sum.add(m.p),new Vector3()).divideScalar(marks.length);
        for(const {p,end,glyph,leaf,alpha,color} of marks){
            const x=(p.x-centre.x)/height,y=(p.y-base.y)/height-.41,z=(p.z-centre.z)/height;
            const dx=end.x-p.x,dy=end.y-p.y;
            const angle=Math.atan2(-dx,dy);
            mark(piece,x,y,z,glyph,leaf?color:pick(bark),min(1,alpha*1.5),angle,leaf?.9:1.09);
        }
        // The trunk leaves the bank with torn roots and a little soil.
        for(let j=0;j<19;j++){
            const phi=j*2.39996, reach=.074+.13*rnd(),length=.09+.19*rnd();
            for(let i=0;i<12;i++){
                const u=i/12,r=reach*sqrt(u);
                const x=(base.x-centre.x)/height+r*cos(phi+u);
                const z=(base.z-centre.z)/height+r*sin(phi+u);
                mark(piece,x,-.41-length*u*u,z,pick(u<.45?'#vXY':'!i~:'),pick(bark),.84-.55*u,cos(phi+u));
            }
        }
        return piece;
    }

    const ridge=summit(1.607,.186),snow=summit(.412,.212),peak=summit(2.667,.235);
    const oak=tree(3),ash=tree(0),elm=tree(8);
    // Entry, duration, horizontal and vertical bearing, extent, tilt,
    // spin and descent rate. Passes alternate sides of the diver.
    const passes=[
        [ridge,10.61,1.39,-.55,.21,.91,.23,-1.51,1.18],
        [oak,10.74,1.45,.58,-.07,.76,-.26,1.28,1.33],
        [ash,11.31,1.54,-.62,-.14,.74,.34,1.49,1.28],
        [peak,11.53,1.52,.57,.38,.78,-.34,-1.37,1.42],
        [snow,12.06,1.51,-.6,.48,.81,.31,-1.26,1.24],
        [elm,12.43,1.51,.68,.04,.91,-.42,1.39,1.19],
        [ridge,12.81,1.18,-.64,.51,.64,-.38,1.72,1.48]
    ];
    // Fist-sized sections of the same branches and stone pass closer
    // than the big masses. Keep their neighbours until the last instant.
    const chips=Array.from({length:47},(_,i)=>{
        const shape=pick([oak,ash,elm,ridge,peak,snow]);
        const core=pick(shape);
        const bits=shape.filter(q=>(q.x-core.x)**2+(q.y-core.y)**2+(q.z-core.z)**2<.0075)
            .slice(0,32);
        const end=11.24+.06*(i+.74*rnd());
        const dir=i*2.39996+.34*signed();
        return {core,bits,end,dir,life:.61+.44*rnd(),spin:signed()*4,
            near:.29+.21*rnd(),size:.62+.58*rnd()};
    });
    const tumble=new Matrix4(),angles=new Euler(),point=new Vector3();
    function update(t,camera){
        root.clear();
        if(t<10.61||t>=13.86)return root.finish();
        const aspect=camera.aspect,portrait=1-S(aspect,.49,1.16);
        const tan=camera.zoom/camera.projectionMatrix.elements[5];
        const unit=2/camera.userData.rows;
        const close=S(t,12.92,13.72);
        for(const [shape,start,span,bearing,level,size,roll,spin,drop] of passes){
            const p=(t-start)/span;
            if(p<=0||p>=1)continue;
            const phase=p-.37;
            const strength=S(p,0,.19)*(1-S(p,.72,.99))*(1-S(t,13.47,13.84));
            const extent=size*(1-.32*portrait);
            // Centre each pass in the falling camera's moving frame.
            // Separation in depth gives real parallax as the lens overtakes it.
            const depth=1.37-.79*p-.71*p*p*p-.24*close;
            const cx=bearing*aspect*(1+.22*portrait+.11*sin(p*PI));
            const cy=level-phase*(drop+.48*phase)+portrait*Math.sign(level)*.22;
            const tilt=roll+spin*phase;
            angles.set(.14+.52*phase,.28*sin(spin*2)+phase*spin*.96,tilt,'ZXY');
            tumble.makeRotationFromEuler(angles);
            for(const q of shape){
                const loose=max(0,p-q.split);
                const drift=2.6*loose*loose;
                point.set(q.x+q.vx*drift,q.y+q.vy*drift,q.z+q.vz*drift).applyMatrix4(tumble);
                const d=depth-point.z*extent*.44;
                if(d<.065)continue;
                const x=cx+extent*point.x;
                const y=cy+extent*point.y+drift*.68;
                const u=x/d/aspect,v=y/d;
                if(abs(u)>1.12||abs(v)>1.12)continue;
                const clearance=S(u*u+v*v,.04+.14*close,.26+.19*close);
                const alpha=q.alpha*strength*clearance*(1-S(loose,.23,.53));
                if(alpha<.02)continue;
                const scale=min(4.2,.96/d**.76*(1+loose*(1+q.seed)));
                point.set(x*tan,y*tan,-d).applyMatrix4(camera.matrixWorld);
                root.add(point.x,point.y,point.z,q.char,d*tan*unit*q.size*scale,
                    q.color,alpha,q.angle+tilt+q.spin*loose);
            }
        }
        for(const {core,bits,end,dir,life,spin,near,size} of chips){
            const p=1+(t-end)/life;
            if(p<=0||p>=1)continue;
            const glow=S(p,0,.34)*(1-S(t,13.58,13.82));
            const angle=dir+.32*spin*(p-.55);
            const cx=near*cos(angle)*aspect,cy=near*sin(angle)+.28*(.62-p);
            const ahead=1.34-.81*p-.52*p*p;
            const tilt=dir+spin*p;
            angles.set(p*spin,.45*dir,tilt,'ZXY');
            tumble.makeRotationFromEuler(angles);
            for(const q of bits){
                const scatter=max(0,p-.19-.26*q.seed)**2;
                point.set(q.x-core.x+.53*q.vx*scatter,
                    q.y-core.y+.48*q.vy*scatter,q.z-core.z+.55*q.vz*scatter)
                    .applyMatrix4(tumble);
                const d=ahead-.46*point.z;
                if(d<.09)continue;
                const x=cx+point.x*size,y=cy+point.y*size;
                const u=x/d/aspect,v=y/d;
                if(abs(u)>1.19||abs(v)>1.19)continue;
                const alpha=glow*S(u*u+v*v,.098+.18*close,.49+.1*close)*
                    (.46+.53*q.alpha)*(1-S(p,.87,1));
                if(alpha<.022)continue;
                const scale=min(5.1,(.79+q.seed*.55)/d**.91);
                point.set(x*tan,y*tan,-d).applyMatrix4(camera.matrixWorld);
                root.add(point.x,point.y,point.z,q.char,d*tan*unit*scale,
                    q.color,alpha,tilt+q.spin*scatter);
            }
        }
        root.finish();
    }
    return {root,update};
}
