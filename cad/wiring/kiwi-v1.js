import * as T from 'three';
import {ENCODER_ROUTES} from './kiwi-v1-encoder-routes.js';
import {encoderPort,markMotorCaps,powerExit} from './gobilda-encoder.js';
import {attacher} from '../bought-parts.js';
import {terminal as plugHousing,cable,bonded,servoLead,ferrule,ring,bullet,dupont,usbC,zipTie,axonPlugs,RED,BLACK,RIBBON,SERVO,AXON} from '../wires.js';

// Kiwi V1 runs on a Raspberry Pi 4 and two L298N boards inside its box. Power comes from the
// goBILDA battery's XT30 through the 20 A breaker; the motor and servo leads come up from under
// the deck through the cut-out in the box floor (x -22..22, z 0..24); power drops in through the
// round hole in the box top (centre 110, -15). Inside, the box's inner wall runs at z 35 for
// x -40..112, and each kind of run keeps its own height: power 12 mm, motor leads 18 to 24,
// servo leads 30, Dupont ribbons 34 to 42.
// Connectors follow the parts: 3.5 mm bullets on the goBILDA motor leads, a JR plug on each Axon
// servo lead, bootlace ferrules in the L298N screw terminals, ring terminals on the breaker's M6
// studs, single Dupont housings on the Pi's header. Wire colours not published for a part follow
// the usual convention (red +, black -, servo brown/red/orange).
const v=(...a)=>new T.Vector3(...a);
const at=(mesh,t)=>mesh.geometry.parameters.path.getPointAt(t).multiplyScalar(1000);
const heading=(mesh,t)=>mesh.geometry.parameters.path.getTangentAt(t);

// Where each terminal takes its wire: the ferrule's tip in the socket and the way it goes in.
const D1={v12:[-94,-16,-23],gnd:[-89,-16,-23],v5:[-84,-16,-23],into:[0,0,-1]};
const D2={v12:[-69,-16,23],gnd:[-74,-16,23],v5:[-79,-16,23],into:[0,0,1]};
const OUT={d1Left:[[-99,-16,-31],[-99,-16,-36],[1,0,0]],d1Right:[[-63,-16,-31],[-63,-16,-36],[-1,0,0]],
    d2Left:[[-99,-16,31],[-99,-16,36],[1,0,0]]};
// Pi 4 header: odd pins on the inner row (z -55.2), pin 1 at x -24.7, pin tops at y -8.
const pin=n=>[-24.7+2.54*Math.floor((n-1)/2),-8,n%2 ? -55.2 : -57.8];
// Where a ferrule's cable starts: 14 mm back out of the socket.
const back=(tip,into)=>tip.map((x,i)=>x-into[i]*14);

function terminal(w,tip,into,color) { ferrule(w,tip,into,color); return back(tip,into); }
// Tails from a bonded run's conductor ends straight on to their terminals.
function tails(w,run,targets,radius) {
    run.forEach((mesh,i)=>cable(w,[mesh.userData.ends[1],targets[i]],{radius,color:mesh.material.color.getHex(),sag:0}));
}
// A run with square bends, given a point 1.5 mm either side of each so the spline can't swing wide.
function square(points) {
    return points.flatMap((p,i)=>{
        if (!i || i===points.length-1) return [p];
        const q=v(...p), a=v(...points[i-1]).sub(q), b=v(...points[i+1]).sub(q);
        return [q.clone().addScaledVector(a.normalize(),Math.min(1.5,a.length()/3)).toArray(),p,q.clone().addScaledVector(b.normalize(),Math.min(1.5,b.length()/3)).toArray()];
    });
}
function ties(w,run,times,radius) {
    for (const t of times) {
        const c=run.reduce((s,m)=>s.add(at(m,t)),v(0,0,0)).divideScalar(run.length);
        // head underneath, off the deck the runs hang under
        zipTie(w,c.toArray(),heading(run[0],t).toArray(),radius,[0,-1,0]);
    }
}

// The four encoder wires of a motor run side by side; wherever they lie within 5 mm of each other
// (about every 45 mm, clear of both ends) a zip tie gathers them, sized to the bunch.
function bundleTies(w,group) {
    const curve=m=>m.geometry.parameters.path, [lead,...rest]=group, length=curve(lead).getLength()*1000;
    const near=(m,p)=>{ let best=Infinity, q; for (let i=0;i<=400;i++) { const c=curve(m).getPoint(i/400).multiplyScalar(1000), d=c.distanceTo(p); if (d<best) { best=d; q=c; } } return q; };
    let last=-Infinity;
    for (let mm=25;mm<length-25;mm+=3) {
        if (mm-last<45) continue;
        const t=mm/length, p=curve(lead).getPointAt(t).multiplyScalar(1000), heads=curve(lead).getTangentAt(t);
        const points=[p,...rest.map(m=>near(m,p))], c=points.reduce((s,q)=>s.add(q),v(0,0,0)).divideScalar(4);
        const spread=Math.max(...points.map(q=>q.distanceTo(c)))+.5;
        if (spread>3.2 || Math.abs(heads.y)>.7) continue;
        zipTie(w,c.toArray(),heads.toArray(),spread,[0,-1,0]);
        last=mm;
    }
}

export default function kiwiV1(scene) {
    markMotorCaps(scene);
    const attach=attacher(scene), w=new T.Group();

    // Battery: the XT30 mating plug under the battery's own (out past the box's front edge, z 71).
    plugHousing(w,[-97,64.2,77.4],[0,1,0],[0,0,1],'XT30');
    // + to the breaker's line stud, an outer loop up over the lid's edge beside the battery.
    cable(w,[[-99.5,57.7,77.4],[-99.5,50,80],[-99,53,91],[-84,67,95],[-70.5,67,84],[-69.5,66,66],[-69.5,63.4,40],[-69.5,63.4,0],[-63,70,-40],[-52,90,-52],[-46.5,98.5,-54]],{radius:1.2,color:RED,sag:.03});
    ring(w,[-26.5,98.5,-54.1],[-1,0,0],[0,0,1],RED);
    // - straight across the lid in front of the screen to the round hole.
    cable(w,[[-94.5,57.7,77.4],[-95,50,81],[-86,54,86],[-74,62.4,82],[-62,63.4,60],[-56,63.4,47],[60,63.4,47],[98,63.4,44],[105,63.4,22],[106,63.4,-4],[106,57,-11],[106,30,-13],[104,14,-14]],{radius:1.2,color:BLACK,sag:.02});
    // Breaker load stud to the same hole.
    ring(w,[26.5,72.5,-54.1],[1,0,0],[0,0,1],RED);
    cable(w,[[46.5,72.5,-54],[58,67,-48],[80,63.4,-34],[100,64.5,-27],[108,62,-20],[110,50,-18],[110,30,-18],[110,14,-18]],{radius:1.2,color:RED,sag:.02});
    // Inside, the pair runs together at 12 mm to driver 1's terminal, tied every 50 mm or so.
    const power=bonded(w,[[107,12,-16],[60,12,-13],[0,12,-12],[-70,12,-11],[-86,10,-8]],[RED,BLACK],{radius:1.2,sag:.01,face:[0,1,0]});
    ties(w,power,[.12,.3,.5,.7,.88],2.4);
    cable(w,[[110,14,-18],[109,13,-17],power[0].userData.ends[0]],{radius:1.2,color:RED,sag:0});
    cable(w,[[104,14,-14],[105,13,-15],power[1].userData.ends[0]],{radius:1.2,color:BLACK,sag:0});
    // The pair splits a little before the terminal, red round the +z side, black the other way.
    const [pr,pb]=power.map(m=>m.userData.ends[1]), tr=terminal(w,D1.v12,D1.into,RED), tb=terminal(w,D1.gnd,D1.into,BLACK);
    cable(w,[pr,[-92,8,-4],[tr[0],-2,tr[2]],tr],{radius:1.2,color:RED,sag:0});
    cable(w,[pb,[-87,6,-12],[tb[0],-2,tb[2]],tb],{radius:1.2,color:BLACK,sag:0});
    // Driver 1's 12 V and ground carried on to driver 2, red over black across the gap between the boards.
    cable(w,[back(D1.v12,D1.into).map((x,i)=>x+[-1.5,1.5,0][i]),[-92,-12,-2],[-82,-11,3],[-72,-12,5],back(terminal(w,D2.v12,D2.into,RED),[0,0,0]).map((x,i)=>x+[-1.5,1.5,0][i])],{radius:1.2,color:RED,sag:.02});
    cable(w,[back(D1.gnd,D1.into).map((x,i)=>x+[1.5,-1.5,0][i]),[-84,-17,0],[-76,-17,6],back(terminal(w,D2.gnd,D2.into,BLACK),[0,0,0]).map((x,i)=>x+[0,-1.5,0][i])],{radius:1.2,color:BLACK,sag:0});
    // Converter input: its own 20 AWG leads, carried on from their tips (x 52, red z -2, black z 8) to driver 2's terminal.
    const feed=bonded(w,[[46,-8,3],[42,-3,2.5],[30,12,2.5],[-50,12,3],[-70,9,6]],[RED,BLACK],{radius:.8,sag:.01,face:[0,0,1]});
    [[52,-13,-2],[52,-13,8]].forEach((tip,i)=>cable(w,[tip,[49,-11.5,(tip[2]+3)/2],feed[i].userData.ends[0]],{radius:.8,color:feed[i].material.color.getHex(),sag:0}));
    tails(w,feed,[back(D2.v12,D2.into).map((x,i)=>x+[1.5,0,0][i]),back(D2.gnd,D2.into).map((x,i)=>x+[-1.5,0,0][i])],.8);

    // Converter USB: one to the panel socket's cable, one to the Pi's USB-C.
    cable(w,[[118,1,12],[118,8,17],[108,16,28],[95,22,33],[88,24.5,36]],{radius:1.8,color:0x101010,sag:.01});
    usbC(w,[-21.5,-15,-3],[0,0,-1]);
    cable(w,[[118,1,-6],[117,6,-6],[90,6,-4],[30,4,26],[0,2,30],[-24,-6,28],[-21.5,-14,21],{at:[-21.5,-15,18],taut:true},[-21.5,-15,15]],{radius:1.8,color:0x101010,sag:.02});

    // Motors: each goBILDA lead comes down out of the notch in its encoder cap's step ring (caps at
    // (0, 79.4), (70.7, -100.2), (-70.7, -100.1), bottom y -77, notch roof -63), runs beside its
    // servo's lead under the deck to the cut-out, joined by staggered 3.5 mm bullets to an
    // 18 AWG extension that ends in ferrules at an L298N output.
    const motors=[
        {supports:[[-20,-76,98],[-25,-68,99],[-27,-58,98],[-27.5,-50,93],[-27,-48,86],[-26,-48,70],[-24,-47,50],[-14,-45,30],[-4,-43,22],[0,-36,18],{at:[0,-25,18],taut:true},[0,10,18],[-12,24,22],[-45,24,28],[-60,24,34],[-104,22,34],[-110,6,33.5],[-112,-12,33.5]],out:OUT.d2Left},
        {supports:[[89.5,-76,-81],[89,-68,-72],[86,-54,-64],[66,-48,-54],[36,-44,-42],[14,-43,-6],[8,-38,8],{at:[8,-25,12],taut:true},[8,16,12],[5,20,6],[-10,20,-5],[-30,20,-24],[-46,18,-33.5],[-49,2,-33.5],[-51,-12,-33.5]],out:OUT.d1Right},
        {supports:[[-89.5,-76,-120],[-90,-66,-128],[-84,-56,-129.5],[-66,-55,-129.5],[-50,-53,-126],[-40,-49,-112],[-34,-46,-80],[-24,-44,-40],[-12,-43,-6],[-8,-38,8],{at:[-8,-25,12],taut:true},[-8,14,13],[-20,19,11],[-40,18,5],[-60,18,-10],[-96,18,-24],[-104,16,-33.5],[-112,6,-33.5],[-112,-12,-33.5]],out:OUT.d1Left,joint:[.36,.41]}, // its bullets past the first ties, clear of the pod at .16
    ];
    // Three quadrature inputs on spare Pi GPIOs; a crimp splice distributes pin 17's 3.3 V.
    const encoderPins=[[18,22,30],[19,21,34],[23,24,39]];
    const colors=[0xeeeeee,0x2a5bb8,BLACK,RED];
    const supply=pin(17), splice=v(supply[0],16,supply[2]+6);
    dupont(w,supply).userData.connectorOwner='Raspberry_Pi_4_Model_B';
    cable(w,[splice,[supply[0],15,supply[2]],[supply[0],3.7,supply[2]]],{radius:.65,color:RED,sag:0});
    const sleeve=new T.Mesh(new T.BoxGeometry(.005,.004,.005),new T.MeshStandardMaterial({color:0x383838}));
    sleeve.userData.connectorOwner='Raspberry_Pi_4_Model_B';
    sleeve.position.copy(splice).multiplyScalar(.001);w.add(sleeve);
    const caps=[[0,79.4,134],[70.7,-100.2,45],[-70.7,-100.1,225]];
    caps.forEach(([x,z,angle],k)=>{
        const a=angle*Math.PI/180, contact=encoderPort(w,{cap:[x,z],notch:angle},v(-Math.sin(a),0,Math.cos(a)));
        const group=colors.map((color,i)=>{
            const start=contact(i), p=i<3?pin(encoderPins[k][i]):null;
            if(p) dupont(w,p).userData.connectorOwner='Raspberry_Pi_4_Model_B';
            const end=p?v(p[0],3.7,p[2]):splice.clone().add(v((k-1)*1.2,0,0));
            // Stagger the first bends so each conductor clears the adjacent pins.
            // Held to y -80.8 to -83.8, a layer for each conductor under the 18 AWG power lead (y -78), 17 mm or more above the wheels' treads.
            const route=ENCODER_ROUTES[k*4+i].map(([x,y,z],j)=>[x,Math.max(-80.8-(3-i)*1,y-(3-i)*2.4*Math.max(0,1-j/6)),z]);
            return cable(w,square([start.toArray(),...route,end.toArray()]),{radius:.48,color,sag:0});
        });
        bundleTies(w,group);
    });
    for (const [k,{supports,out,joint:[r,b]=[.16,.22]}] of motors.entries()) {
        const [x,z,angle]=caps[k];
        const lead=bonded(w,[...powerExit([x,z],angle,11),...supports],[RED,BLACK],{radius:.9,sag:.03,pitch:2.15,face:[Math.cos(angle*Math.PI/180),0,Math.sin(angle*Math.PI/180)]});
        bullet(w,at(lead[0],r).toArray(),heading(lead[0],r).toArray(),RED);
        bullet(w,at(lead[1],b).toArray(),heading(lead[1],b).toArray(),BLACK);
        ties(w,lead,[.11,.3,.45,.62],1.9);
        tails(w,lead,[terminal(w,out[0],out[2],RED),terminal(w,out[1],out[2],BLACK)],.9);
    }

    // Axon servos: the lead leaves the end of each case nearest its motor's notch, low down (front
    // body ends at x -21; rear bodies x ±92..111, ends at z -79.5 right and -121 left), runs under
    // the deck beside the motor lead and through the cut-out up to a
    // JR plug high in the box, then a JR extension split onto the Pi header: signal on GPIO 18, 12
    // and 13, ground on pins 6, 14, 20, power on pins 2 and 4 and, for the third, driver 2's 5 V.
    // Above the header every run keeps a height of its own: ribbons 31, 34.5, 38, servo wires 40.5 to 51.3, each servo's lead at the middle of its three.
    const servos=[
        {supports:[[-17,-61.4,110.5],[-25,-55,110.5],[-31,-52,108],[-33,-48,98],[-32,-48,80],[-30,-47,60],[-26,-46,40],[-18,-44,24],[-14,-40,16],{at:[-14,-25,16],taut:true},[-14,10,16],[-14,32,16],[-14,41.8,12],[-14,41.8,10]],pins:[6,2,12]},
        {supports:[[101.75,-61.4,-83],[101.75,-55,-74],[97,-51,-68],[92,-48,-62],[72,-44,-54],[42,-41,-42],[20,-42,-6],[14,-38,6],{at:[14,-25,8],taut:true},[14,10,8],[13,32,6],[10,42,4],[7,45.9,-1],[6,45.9,-4]],pins:[14,4,32]},
        {supports:[[-101.75,-61.4,-117],[-101.75,-55,-124.5],[-98,-51,-128],[-86,-47,-129],[-60,-46,-128],[-48,-46,-116],[-40,-45,-80],[-30,-44,-40],[-18,-42,-4],[-16,-38,4],{at:[-16,-25,6],taut:true},[-20,10,6],[-26,38,2],[-30,47,0],[-33,48,-2],[-33,48,-4]],pins:[20,null,33]},
    ];
    servos.forEach(({supports,pins},k)=>{
        const lead=servoLead(w,supports,AXON,{radius:.5,sag:.03},'DDJ-STDLOW2-B-CNC'+(k?'_'+k:''));
        const {single,dir,across}=axonPlugs(w,lead);
        ties(w,lead,[.15,.3,.5],1.6);
        // The feedback wire to the ADS1115's A0, A1 or A2 (its header runs VDD, GND, SCL, SDA, ADDR,
        // ALRT, A0..A3 along the board's edge), low in the box at 26.3 to 29.3 mm, under the ribbons.
        const ads=[-109.5,-17,-26.4+2.54*(6+k)], hf=26.3+1.5*k, s0=single.clone().addScaledVector(dir,1), s1=s0.clone().addScaledVector(dir,5);
        dupont(w,ads,0xe6e6e6);
        cable(w,square([s0.toArray(),s1.toArray(),[s1.x,hf,s1.z],[-100,hf,ads[2]],[ads[0],hf,ads[2]],[ads[0],-5,ads[2]]]),{radius:.5,color:0xe6e6e6,sag:0});
        lead.slice(0,3).forEach((mesh,i)=>{
            const from=at(mesh,1).addScaledVector(dir,25).toArray(), h=40.5+4.1*k+1.3*i;
            const out=[from[0]+dir.x*6,h,from[2]+dir.z*6];
            if (pins[i]) {
                const p=pin(pins[i]), top=[p[0],p[1]+12,p[2]];
                dupont(w,p,i===1 ? 0xb3261e : 0x0c0c0c);
                // Across at its height to the pin's column, along it, then straight down.
                cable(w,square([from,out,[p[0],h,out[2]],[p[0],h,p[2]],top]),{radius:.5,color:SERVO[i],sag:0});
            } else {
                const tip=terminal(w,D2.v5,D2.into,RED);
                cable(w,square([from,out,[tip[0],h,out[2]],[tip[0],h,tip[2]-6],tip]),{radius:.5,color:SERVO[i],sag:0});
            }
        });
    });

    // Dupont ribbons: driver inputs and the ADS1115 (VDD, SDA, SCL, GND) to the Pi header, each
    // wire peeling off the ribbon straight down onto its pin at both ends.
    const ribbon=(from,pins,colors,height)=>{
        from.forEach(p=>dupont(w,p));
        pins.forEach(n=>dupont(w,pin(n)));
        const a=from.map(p=>[p[0],p[1]+12,p[2]]), b=pins.map(n=>{ const p=pin(n); return [p[0],p[1]+12,p[2]]; });
        const centre=list=>list.reduce((s,p)=>s.add(v(...p)),v(0,0,0)).divideScalar(list.length);
        const s=centre(a), e=centre(b);
        const run=bonded(w,[[s.x,height,s.z],s.clone().lerp(e,1/3).setY(height),s.clone().lerp(e,2/3).setY(height),[e.x,height,e.z+5]],colors,{radius:.65,sag:.015,face:[0,1,0]});
        run.forEach((mesh,i)=>{
            const [p,q]=mesh.userData.ends;
            cable(w,[a[i],{at:[a[i][0],height-6,a[i][2]],taut:false},p],{radius:.65,color:colors[i],sag:0});
            cable(w,[q,[b[i][0],height-6,b[i][2]],b[i]],{radius:.65,color:colors[i],sag:0});
        });
    };
    ribbon([-77,-74.5,-72,-69.5].map(x=>[x,-8,-20.5]),[11,13,16,15],RIBBON.slice(0,4),31);
    ribbon([-92.5,-90,-87.5,-85].map(x=>[x,-8,20.5]),[29,31,36,37],RIBBON.slice(4,8),38);
    ribbon([-26.4,-23.9,-21.3,-18.8].map(z=>[-109.5,-17,z]),[1,3,5,9],[RED,0xeeeeee,0x8a8a8a,BLACK],34.5);

    attach('Base','Wiring',w);
}
