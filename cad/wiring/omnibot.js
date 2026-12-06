import * as T from 'three';
import {attacher} from '../bought-parts.js';
import {cable,bonded,servoLead,ring,terminal,dupont,jr,usbA,zipTie,RED,BLACK,SERVO} from '../wires.js';

import routes from './omnibot-routes.js';
// All coordinates are millimetres in the assembled viewer frame.
const v=(...a)=>new T.Vector3(...a);
const U=v(.83,0,-.56).normalize(), N=v(.56,0,.83).normalize();
// Pi 4 header, measured on the CAD: pin 1 at px 7.92, odd pins on the inner row (py 50.2); pin tops at y 24.9.
const pin=p=>onPi(7.92+Math.floor((p-1)/2)*2.54,p%2 ? 50.2 : 52.7,24.9);


// Wago 221-415: clear body, five orange levers; `at` is the middle of its base, entries face -z.
function wago(at) {
    const g=new T.Group();
    const clear=0xd9dcd6, plastic={roughness:.25,transparent:true,opacity:.42};
    // Open-front chambers expose the ferrules under the levers.
    g.add(box(31.4,1.2,18.6,clear,[0,.6,0],plastic),box(31.4,1.8,18.6,clear,[0,7.5,0],plastic),
        box(31.4,5.4,.9,clear,[0,3.9,8.85],plastic),box(30,1.1,8,0xa48d5d,[0,2.4,2],{metalness:.65}));
    for (const x of [-15.25,-9.3,-3.1,3.1,9.3,15.25]) g.add(box(.8,6.2,18.6,clear,[x,3.8,0],plastic));
    for (const x of [-12.4,-6.2,0,6.2,12.4]) {
        g.add(box(4.6,1.6,13,0xe87722,[x,9.2,2]),box(3.8,.8,10,0xadad9d,[x,4.9,-3],{metalness:.7}));
        const sleeve=new T.Mesh(new T.CylinderGeometry(.0009,.0009,.007,12).rotateX(Math.PI/2),
            new T.MeshStandardMaterial({color:0xb9b7a9,metalness:.7,roughness:.4}));
        sleeve.position.set(x/1000,.0035,-.00585);g.add(sleeve);
    }
    g.position.set(...at.map(x=>x/1000));
    return g;
}

const box=(w,h,d,color,[x,y,z],o={})=>{
    const m=new T.Mesh(new T.BoxGeometry(w/1000,h/1000,d/1000),new T.MeshStandardMaterial({color,roughness:.6,...o}));
    m.position.set(x/1000,y/1000,z/1000);
    return m;
};
// A point on the Pi given in the board's own mm (px from the SD card end, py from the edge away
// from the header) at height y.
const onPi=(px,py,y)=>v(63,y,-11).addScaledVector(U,32.5-px).addScaledVector(N,py-52.5);
const HAT_TOP=29.6, STACK_TOP=39.6;
// Servo channel k's three pins run across the HAT's lower edge: PWM at py 3.5, V+ 6, GND 8.5.
const channel=k=>10+k*2.54+Math.floor(k/4)*2.5;

// Adafruit 16-channel PWM/servo HAT (65 × 56.5 mm) on a stacking header, so the Pi's pins stay
// reachable above it; notched at the display connector for the touchscreen's flat cable.
function servoHat() {
    const g=new T.Group(), green=0x1f5f3a, board=1.6, y=HAT_TOP-board/2;
    // In the HAT group, x runs along px, z along -py.
    const at=(px,py,h)=>[px,h,-py];
    g.add(box(53,board,56.5,green,at(38.5,28.25,y)),box(12,board,17,green,at(6,8.5,y)),box(12,board,19.5,green,at(6,46.75,y)));
    // the stacking header's socket round the tops of the Pi's pins (walls only, clear of the parts below)
    for (const r of [-2.6,2.6]) g.add(box(50.8,3.5,.7,0x111111,at(32.07,51.45+r,HAT_TOP-board-1.75)));
    for (const e of [-25.6,25.6]) g.add(box(.7,3.5,3.7,0x111111,at(32.07+e,51.45,HAT_TOP-board-1.75)));
    for (let k=0;k<20;k++) for (const r of [-1.25,1.25])
        g.add(box(.64,STACK_TOP-HAT_TOP,.64,0xd9b24a,at(7.92+k*2.54,51.45+r,(STACK_TOP+HAT_TOP)/2),{metalness:.8,roughness:.3}));
    for (let k=0;k<16;k++) {
        g.add(box(2.5,2.5,7.6,0x111111,at(channel(k),6,HAT_TOP+1.25)));
        for (const py of [3.5,6,8.5]) g.add(box(.64,6,.64,0xd9b24a,at(channel(k),py,HAT_TOP+5.5),{metalness:.8,roughness:.3}));
    }
    g.add(box(10,3,10,0x222222,at(36,30,HAT_TOP+1.5)));                                // PCA9685
    g.add(box(10,10,7.6,0x2f8f3a,at(16,40,HAT_TOP+5)));                                 // V+ terminal block
    const o=onPi(0,0,0);
    g.position.copy(o.multiplyScalar(.001));
    g.rotation.y=Math.atan2(U.z,-U.x);  // x along -U (px), z along -N (-py)
    return g;
}

// The robot software uses two independent PWM inputs for each brushed H-bridge.
// The original CAD omits its drivers and regulator, so their mounting layout is reconstructed.
const drives=[
    {name:'Front',turn:0,board:[-48,-45],pins:[40,38]},
    {name:'Left rear',turn:120,board:[-59,38],pins:[15,35]},
    {name:'Right rear',turn:-120,board:[5,58],pins:[12,16]}
];
function stationFrame(turn) {
    // Rotate about the original axle and then translate onto the measured rear hub.
    const x=turn===0 ? 0 : turn>0 ? -197.32 : 197.32, z=turn===0 ? -228.33 : 113.92;
    return new T.Matrix4().makeTranslation(x/1000,0,z/1000)
        .multiply(new T.Matrix4().makeRotationY(T.MathUtils.degToRad(turn)))
        .multiply(new T.Matrix4().makeTranslation(0,0,.22833));
}
function gearmotors(scene) {
    const source=scene.getObjectByName('ZGA37RG_Motor_v2_(1)');
    if (!source) throw Error('OmniBot gearmotor is missing');
    for (const d of drives.slice(1)) {
        const copy=source.clone(true);
        copy.name='ZGA37RG '+d.name;
        copy.userData.label=copy.name;
        copy.matrix.copy(source.parent.matrixWorld).invert().multiply(stationFrame(d.turn)).multiply(source.matrixWorld);
        copy.matrix.decompose(copy.position,copy.quaternion,copy.scale);
        source.parent.add(copy);
    }
}
const screwBlock=(g,x,y,z,ways)=>{
    const width=ways*3.5;
    const green=0x458458;
    g.add(box(width,1.15,5,green,[x,y+.575,z]),box(width,2.35,5,green,[x,y+4.625,z]),
        box(width,2.3,.6,green,[x,y+2.3,z+2.2]));
    for(let i=0;i<=ways;i++) g.add(box(.56,2.3,5,green,[x+(i-ways/2)*3.5,y+2.3,z]));
    for(let i=0;i<ways;i++){
        const cx=x+(i-(ways-1)/2)*3.5;
        g.add(box(2.2,.45,3.3,0xb59e62,[cx,y+1.35,z-.6],{metalness:.65}));
        const screw=new T.Mesh(new T.CylinderGeometry(.00115,.00115,.00025,12),new T.MeshStandardMaterial({color:0xb2b3ae,metalness:.75,roughness:.4}));
        screw.position.set(cx/1000,(y+5.9)/1000,z/1000);g.add(screw);
        g.add(box(1.5,.12,.24,0x454745,[cx,y+6.05,z]));
    }
};
function board(x,z,regulator=false,recessedFoot=false) {
    const g=new T.Group(), y=15.6;
    g.add(box(24,1.6,27,0x235a62,[x,y-.8,z]));
    for(const dx of [-9.6,9.6]) for(const dz of [-10.8,10.8]) {
        const floor=recessedFoot && dx>0 && dz<0 ? 5 : 10;
        g.add(box(3.6,14-floor,3.6,0xc5bd95,[x+dx,(14+floor)/2,z+dz],{metalness:.6}));
    }
    screwBlock(g,x,y,z-10.8,4);
    g.add(box(6.5,2.2,5,0x26292a,[x-2,y+1.1,z]),box(4,2,2.6,0xc4a878,[x+6,y+1,z-1]));
    if(regulator){
        g.add(box(8,4,8,0x393c40,[x+1,y+2,z+6]));
    }else{
        for(const dx of [-1.27,1.27]){
            g.add(box(2.54,2.4,2.54,0x272727,[x+dx,y+1.2,z+10]));
            g.add(box(.64,7,.64,0xb8944d,[x+dx,y+3.5,z+10],{metalness:.7}));
        }
    }
    return g;
}
const screw=(x,z,i)=>[x+(i-1.5)*3.5,17.8,z-13.3];
const motorPoint=(d,p)=>v(...p).multiplyScalar(.001).applyMatrix4(stationFrame(d.turn)).multiplyScalar(1000).toArray();
function solderTab(w,d,x){
    // The 2 mm hole is drilled across the tang at z=-141.08. Pass a stripped end
    // through it and fold it onto the tang. The jacket stops ahead of the solder.
    const sign=Math.sign(x), at=(dx,z)=>v(...motorPoint(d,[x+dx*sign,22.5,z])).multiplyScalar(.001);
    const tin=new T.MeshStandardMaterial({color:0xb8b9b4,roughness:.34,metalness:.83});
    const tip=new T.CatmullRomCurve3([at(1.55,-137.9),at(1.55,-140.5),at(.9,-141.08),at(-1,-141.08),at(-1.2,-140.2)]);
    w.add(new T.Mesh(new T.TubeGeometry(tip,14,.00053,8),tin));
    const joint=new T.Mesh(new T.SphereGeometry(.00122,12,8),tin);
    joint.position.copy(at(1,-141.08)); joint.scale.set(.7,.9,1.25);
    joint.rotation.y=T.MathUtils.degToRad(d.turn);w.add(joint);
}
export default function omnibot(scene) {
    const w=new T.Group(), attach=attacher(scene);
    gearmotors(scene);
    function run(id,start,end,color,radius=.85) {
        const supports=[...start,...routes[id],...end];
        const wire=cable(w,supports,{color,radius,sag:0});
        wire.name=id;
    }

    // The pack lies label-up. Its mated XT30 clears the lid horizontally.
    const along=v(100.6,0,63.2).normalize(), across=v(0,1,0).cross(along);
    const mouth=v(-26.4,124.3,-71.6).addScaledVector(across,18.25).addScaledVector(along,-70.2);
    terminal(w,mouth.toArray(),across.clone().negate().toArray(),along.clone().negate().toArray(),'XT30');
    const exit=(offset,distance)=>mouth.clone().addScaledVector(across,distance).setY(mouth.y+offset).toArray();
    cable(w,[exit(-2.5,8),exit(-2.5,13),[-60,112,-140],[-47,106,-144],[-35,106,-149],[-27,110,-151.4]],{radius:1.1,color:RED,sag:0});
    ring(w,[-11,111.2,-163],v(-27,0,-151.4).sub(v(-11,0,-163)).normalize().toArray(),[0,1,0],RED);
    cable(w,[exit(2.5,8),exit(2.5,13),[-61,118,-136],[-51,108,-125],[-39,104.5,-116],
        [-26,104.5,-110],[-18,104.2,-106.2],[-13.8,99,-106.8],[-13.8,86,-106.8],
        [-14,40,-108.5],[-14,18,-110],[-14,14.5,-104],[-14,13.5,-98.3]],{radius:1.1,color:BLACK,sag:0});
    // the load lug turned to +z, the shortest way out past the breaker body (z -127), its barrel
    // bent up a little over the base's top (y 109.2)
    const load=v(42,111.2,-137), out=v(0,.15,1).normalize();
    ring(w,load.toArray(),out.toArray(),[0,1,0],RED);
    const barrel=load.clone().addScaledVector(out,20);
    run('Breaker to 12V bus',[barrel.toArray(),[44,112,-111],[54,110,-99],[59,103,-88],[59,86,-88]],
        [[25,13.5,-100],[25,13.5,-93.3]],RED,1.1);
    attach('electronics','12V return bus',wago([-14,10,-89]));
    attach('electronics','Switched 12V bus',wago([25,10,-84]));

    // Camera: out of the body's back, down the turret's bore (r 32 from y 80 up) and across
    // over the Pi to its upper USB 2.0 port.
    const port=v(-8,27.5,-15.5);
    const tail=port.clone().addScaledVector(U,-32);
    cable(w,[[104,163,60.5],[98,159,57],[93,150,53.5],[92,135,53],[92,100,53],{at:[91,82,52],taut:false},
        [78,64,40],[45,52,26],[10,46,16],[-24,42,14],[-40,36,13],tail.clone().addScaledVector(U,-9).setY(28).toArray(),tail.toArray()],{radius:2,color:0x151515,sag:.02});
    usbA(w,port.clone().addScaledVector(U,-.5).toArray(),U.toArray()); // the port's frame stands 0.3 mm proud at its lower edge
    for (const at of [[92,120,53],[92,90,53]]) zipTie(w,at,[0,-1,0],2,[1,0,0]);

    // Touchscreen: its flat cable leaves the panel's underside at the +x edge, drops through the
    // open space under it and crosses over the Pi to the DSI connector.
    bonded(w,[[-27.7,92.8,16],[-27.7,86,16],[-26,72,13],[-10,60,2],[25,50,-18],[56,41,-40],[72,31,-48.5],[73,23,-48.5]],
        Array(15).fill(0xd8c79a),{radius:.35,sag:.02,face:[.866,0,-.5]});

    // Servo HAT on the Pi; the servo's lead from the case's bottom end round and down to a JR plug
    // on channel 0.
    attach('electronics','Servo HAT',servoHat());
    const ch0=onPi(channel(0),6,HAT_TOP+2.5);
    servoLead(w,[[80,75.9,-14],[80,72,-18],[72,74,-28],[66,83,-30],[61,86.5,-28.5],[59,83,-31],[58,76,-40],[57,64,-52],
        ch0.clone().setY(54).toArray(),ch0.clone().setY(HAT_TOP+2.5+14).toArray()],SERVO,{radius:.55,sag:0},'2000-0025-0003_v1(Mirror)');
    jr(w,ch0.toArray(),[0,-1,0],U.toArray());

    // Each controller shares the battery return with the Pi through the regulator.
    const bus=(i,positive)=>[(positive?25:-14)+[-6.2,6.2,-12.4,12.4][i],13.5,positive?-93.3:-98.3];
    function boardWire(id,from,to,color,r=.85){
        run(id,[from,[from[0],from[1],from[2]-5]],[[to[0],to[1],to[2]-5],to],color,r);
    }
    drives.forEach((d,i)=>{
        const [x,z]=d.board;
        attach('electronics',d.name+' motor driver',board(x,z,false,i===1));
        for(const [k,color] of [RED,BLACK].entries()){
            boardWire(d.name+' driver '+(k?'ground':'12V'),bus(i,!k),screw(x,z,k),color);
            const tabX=k?-10.75:10.75;
            solderTab(w,d,tabX);
            const tab=p=>motorPoint(d,[tabX+Math.sign(tabX)*1.55,22.5,p]);
            const dest=screw(x,z,2+k);
            run(d.name+' motor '+(k?'negative':'positive'),[tab(-137.9),tab(-132.5)],
                [[dest[0],dest[1],dest[2]-5],dest],color);
            const header=[x+(k-.5)*2.54,22.6,z+10], gpio=pin(d.pins[k]).setY(STACK_TOP).toArray();
            dupont(w,header);dupont(w,gpio);
            const lifted=(p,h)=>[p[0],p[1]+h,p[2]];
            run(d.name+' PWM '+(k+1),[lifted(header,12),lifted(header,16)], [lifted(gpio,16),lifted(gpio,12)],k?0xd9741c:0x2a5bb8,.55);
        }
    });
    const regulator=[-78,-14];
    attach('electronics','5V buck regulator',board(...regulator,true));
    // The HAT's stacking header powers the Pi. Its servo V+ is supplied separately by the
    // same regulated rail. Both pairs terminate at the regulator output screw block.
    for(const [k,color] of [RED,BLACK].entries()){
        boardWire('Regulator '+(k?'ground':'12V'),bus(3,!k),screw(...regulator,k),color);
        const outlet=screw(...regulator,2+k);
        const pi=pin(k?6:4).setY(STACK_TOP).toArray();
        dupont(w,pi);
        run('Pi '+(k?'ground':'5V'),[[outlet[0]-.65,outlet[1],outlet[2]],[outlet[0]-(k ? .55 : 1),outlet[1]-(k ? .45 : 0),outlet[2]-5]],
            [[pi[0],pi[1]+16,pi[2]],[pi[0],pi[1]+12,pi[2]]],color,.62);
        const hat=onPi(k?18.5:13.5,36.2,HAT_TOP+4).toArray();
        run('Servo rail '+(k?'ground':'5V'),[[outlet[0]+.65,outlet[1],outlet[2]],[outlet[0]+1,outlet[1],outlet[2]-5]],
            [onPi(k?18.5:13.5,32,HAT_TOP+4).toArray(),hat],color,.62);
    }
    const aux=v(-45.5,61,-39.5).addScaledVector(v(-.532,0,.847),5);
    const lower=port.clone().setY(18.7);
    usbA(w,lower.clone().addScaledVector(U,-.5).toArray(),U.toArray());
    run('Panel USB extension',[aux.toArray(),aux.clone().setY(55).toArray()],
        [lower.clone().addScaledVector(U,-40).toArray(),lower.clone().addScaledVector(U,-32).toArray()],BLACK,1.65);
    attach('battery_side','Wiring',w);
}
