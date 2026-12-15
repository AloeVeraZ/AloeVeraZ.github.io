import * as T from 'three';
import {encoderPort,markMotorCaps,powerExit} from './gobilda-encoder.js';
import {attacher,printed,kiwiSwitchLead} from '../bought-parts.js';
import {cable,bonded,servoLead,bullet,bulletSocket,jst,jr,zipTie,strap,axonPlugs,terminal,path,RED,BLACK,AXON} from '../wires.js';

// Kiwi V2 carries a REV Control Hub (REV-31-1595) standing in its battery holder, ports facing the
// rear, with a REV slim battery (REV-31-1302) behind it; the modules are wired to it (see HUB below).
// The standalone view ends at the front module’s own plugs. Per module:
//   the goBILDA 5203 motor (5000-0002-0001): separate red and black 18 AWG leads ending in 3.5 mm
//   bullets, and the encoder's four round wires (white, blue, black, red) in a white 4-way JST XH,
//   the power pair exits the cap directly; the encoder harness mates to the recessed header;
//   the Axon servo: its flat four-wire lead from the low end of the case nearest that notch, the
//   signal three in a JR plug and the fourth in a housing beside it.
// The motor leads drop out of the notch, pass under the cap and rise to the deck's underside
// (bottom y -38.4), running at y -44 on adhesive tie mounts, out of the steering pods' sweep and
// the odometry arms' swing; the servo lead runs beside them.
const ENCODER=[0xeeeeee,0x2a5bb8,BLACK,RED];
const LOWEST=-79, ENCODER_DROP=-79.5; // y of the deepest runs: the treads are 20 mm lower still
const v=(...a)=>new T.Vector3(...a);
// Wires side by side across the run (mm from its centreline along `side`): power, then encoder.
const LANES=[{offset:-4,color:RED,radius:1},{offset:-1.5,color:BLACK,radius:1},
    ...ENCODER.map((color,i)=>({offset:.6+i*1.25,color,radius:.5,encoder:true}))];

// Each module by its name suffix: front (none), right rear (_1), left rear (_2). `motor` is the
// bundle's centreline from inside the notch (at `notch` degrees round `cap`), `side` the way
// across it, `servo` the servo lead's, from the case's low end face.
// Notches: front toward (-8.7, 88.4) from the cap's centre (0, 79.4); right (79.6, -91.3) from
// (70.7, -100.2); left (-79.4, -108.7) from (-70.7, -100.1). The odometry arms swing under the
// deck beside the rear modules (right: round the x axis at y -37 and -47, z -34, for x 85..118;
// left: round the z axis at x -87, for z -34..-1), so the rear servo leads turn in before them.
const FRONT={
    servoCase:'DDJ-STDLOW2-B-CNC', cap:[0,79.4], notch:134,
    motor:[[-10.1,-62,89.8],[-10.1,-71,89.8],[-10.1,-76,89.8],[-10.1,-81,89.8],[-9.5,-84,80],[-8,-83,56],[-6,-62,46],[-5,-46,36],[-5,-44,20],[-5,-44,-6]],
    side:[1,0,0],
    ties:[[-5,-44,28],[-5,-44,0]],
    servo:[[-17,-61.4,110.5],[-26,-57,110.5],[-34,-54,104],[-38,-48,92],[-38,-44,62],[-30,-44,38],[-20,-44,20],[-18,-44,4]],
    servoTies:[[-38,-44,70],[-28,-44,34]],
};
const RIGHT={
    servoCase:'DDJ-STDLOW2-B-CNC_1', cap:[70.7,-100.2], notch:45,
    motor:[[81,-62,-90],[81,-71,-90],[81,-76,-90],[81,-81,-90],[77,-84,-82],[70,-74,-67],[60,-50,-56],[52,-44,-48],[30,-44,-26]],
    side:[.71,0,.71],
    ties:[[50,-44,-46],[37,-44,-33]],
    servo:[[101.75,-61.4,-83],[101.75,-58,-73.5],[100,-60,-69],[94,-62,-67],[85,-62,-66],[76,-55,-59],[66,-46,-50],[58,-44,-42],[44,-44,-28],[40,-44,-24]],
    servoTies:[[62,-44,-46],[48,-44,-32]],
};
const LEFT={
    servoCase:'DDJ-STDLOW2-B-CNC_2', cap:[-70.7,-100.1], notch:225,
    motor:[[-81,-62,-110.4],[-81,-71,-110.4],[-81,-76,-110.4],[-81,-81,-110.4],[-76,-84,-100],[-66,-84,-84],[-60,-62,-66],[-54,-46,-56],[-40,-44,-38],[-30,-44,-24]],
    side:[-.86,0,.51],
    ties:[[-50,-44,-51],[-38,-44,-35]],
    servo:[[-101.75,-61.4,-117],[-101.75,-57,-125],[-98,-58,-128.5],[-90,-58,-129],[-62,-58,-128],[-50,-54,-118],[-42,-48,-98],[-38,-44,-76],[-30,-44,-54],[-25,-44,-44]],
    servoTies:[[-75,-58,-128.5],[-34,-44,-65]],
};
const MODULES={'':FRONT,'_1':RIGHT,'_2':LEFT};

// A tie round the bundle and up round the deck above it.
function mount(w,at,dir,radius) {
    strap(w,at,dir,[0,1,0],radius,radius,-38.4-at[1]); // up round the deck (its underside y -38.4)
}
// Heading of a run at the support nearest `at`.
function heading(points,at) {
    let k=0, best=Infinity;
    points.forEach((p,i)=>{ const d=v(...p).distanceTo(v(...at)); if (d<best) { best=d; k=i; } });
    return v(...points[Math.min(points.length-1,k+1)]).sub(v(...points[Math.max(0,k-1)])).normalize().toArray();
}

// Where a run (a curve in metres) passes nearest [x, z] below height `below` (mm), and its heading there.
function near(curve,[x,z],below=Infinity) {
    let best=0, d=Infinity;
    for (let i=0;i<=600;i++) {
        const p=curve.getPointAt(i/600), e=Math.hypot(p.x*1000-x,p.z*1000-z);
        if (e<d && p.y*1000<below) { d=e; best=i/600; }
    }
    return [curve.getPointAt(best).multiplyScalar(1000).toArray(),curve.getTangentAt(best).toArray()];
}
// A tie under the deck (its underside at y -38.4) round the run nearest [x, z].
function underDeck(w,curve,xz,across,high) {
    const [at,dir]=near(curve,xz,-39);
    strap(w,at,[dir[0],0,dir[2]],[0,1,0],across,high,-38.4-at[1]);
}

// The Control Hub's ports, measured on the CAD part (its ports face -z; plugs push in along +z).
// Motor ports (JST VH) and encoder ports (JST PH 4) are in pairs up its +x edge, the six servo
// headers and two 5 V headers along its bottom edge, the PH sensor ports up its -x edge (bottom
// up: analog 2-3, analog 0-1, four digital, four I2C, then the 3-pin RS485/UART), the two XT30s
// at the top of the +x edge. Which port is 0 and which pin is ground are guesses from REV's
// usual layout; the CAD part has no lettering.
// How far each plug goes into its port past where it first meets it, as in REV's photos: the VH
// and XT30 all the way to the hub's face, a PH and the servo plug down over their pins.
const SEAT={vh:8,ph:4,servo:3,xt30:7};
const HUB={
    motor:[-6.5,7.5,21.5],        // VH port k: centre y (x 63, pins along y at x 64.5, face z 5)
    encoder:[-13,1,15],           // PH port k: centre y (x 58, pins along x at 55..61, face z 5)
    servo:[-12,-2,8],             // servo header k: centre x (y -24, pins along x, top face z 3)
    analog:{'0-1':-10,'2-3':-15}, // PH ports at x -56
    i2c:18,                       // I2C 0, PH at x -56
    xt30:[63,48.5],                // the +x one of the two; its shell stands out to z 0.4
};
// Each module's run to the hub: `keep` points of its motor run, then under the deck (y -47) to a
// riser in the deck's rear pocket, up through it, across the deck to the hub's +x edge and up to
// its motor and encoder ports. The three runs cross the deck at their own heights (`floor`) and
// rise at their own depths (`drop`), lowest port nearest the hub, so none crosses another. The
// bullets sit at `joint`, on a straight. In the assembled robot each encoder's four wires
// run directly through that straight to the Control Hub.
// Their servo leads run just under the deck (y -42.5), above the motor runs, and rise through the
// pocket to their servo header; the Axon's fourth wire leaves there for the analog port.
const ROUTES={
    '':{port:1, servo:0, analog:0, keep:7, floor:-24, drop:-10, run:[
        [-5,-47,36],[-5,-47,14],[-5,-47,-10],[-6,-47,-21],[-5,-47,-28],[-4,-45,-30],[-2,-40,-30],[-2,-29,-30],
        [0,-24.5,-30],[4,-24,-30],[52,-24,-30]], joint:1, ease:5, ties:{motor:[],servo:[[-29,31],[-25,-2]]},
        servoKeep:6, servoRun:[[-27,-42.5,24],[-25,-42.5,0],[-23,-42,-12],[-19,-41.5,-17.5],[-15,-40.5,-18],[-12.5,-37,-18],[-12,-31,-18]]},
    '_1':{port:0, servo:2, analog:2, keep:7, floor:-29.5, drop:-6, run:[
        [56,-49,-44],[50,-47,-34],[42,-47,-30],[16,-47,-30],[12,-45,-30],[8,-40,-30],[8,-34,-30],[9,-31,-30],[12,-29.5,-30],
        [32,-29.5,-30],[52,-29.5,-30]], joint:9, ease:3, ties:{motor:[[46,-32]],servo:[[53,-33],[43,-22.5]]},
        servoKeep:7, servoRun:[[58,-42.5,-40],[48,-42.5,-26],[38,-42.5,-19],[20,-42.5,-18],[11,-41.5,-18],[8.5,-38,-18],[8,-31,-18]]},
    '_2':{port:2, servo:1, analog:1, keep:8, floor:-17.5, drop:-14, run:[
        [-50,-47,-44],[-44,-47,-34],[-38,-47,-30.5],[-36,-45,-30],[-34,-40,-30],[-34,-22,-30],[-32,-18,-30],[-28,-17.5,-30],
        [15,-17.5,-30],[52,-17.5,-30]], joint:8, ties:{motor:[[-47,-39]],servo:[[-36,-70]]},
        servoKeep:8, servoRun:[[-32,-42.5,-56],[-26,-42.5,-36],[-22,-42.5,-25],[-16,-42.5,-22],[-6,-41.5,-22],[-2.5,-38,-22],[-2,-31,-22]]},
};
// Where each Axon's fourth wire runs along under the servo plugs (height, depth) and the analog
// column it climbs (x, depth), by servo header.
const FEEDBACK=[{y:-30.4,z:-6,col:[-53,-6]},{y:-29,z:-8.5,col:[-55,-8.5]},{y:-27.6,z:-11,col:[-53,-3.5]}];

function hubModule(w,plan,route) {
    const k=route.port, centre=[...plan.motor.slice(0,route.keep),...route.run,
        [57,route.floor,-28],[59.4,route.floor,-23],[59.4,route.floor,route.drop-4],[59.4,route.floor+3,route.drop],[59.4,route.floor+7,route.drop]]
        .map((p,i)=>v(p[0],Math.max(plan===LEFT && i===5 ? -84 : LOWEST,p[1]),p[2])); // except where the left lane passes under the pod's body (y -77)
    const a=plan.notch*Math.PI/180, slot=v(-Math.sin(a),0,Math.cos(a)), side=v(...plan.side);
    // Sides: in the slot along it, then square to the run, carried through risers, never flipping.
    const sides=[];
    centre.forEach((p,i)=>{
        const d=centre[Math.min(centre.length-1,i+1)].clone().sub(centre[Math.max(0,i-1)]);
        let s=Math.hypot(d.x,d.z)>.5*d.length() ? v(-d.z,0,d.x).normalize() : (sides[i-1] ?? side).clone();
        if (i===3 && s.dot(side)<0) s.negate();
        else if (i>3 && s.dot(sides[i-1])<0) s.negate();
        sides.push(s);
    });
    if (slot.dot(sides[3])<0) slot.negate();
    sides[0]=sides[1]=slot; sides[2]=slot.clone().add(sides[3]).normalize();
    if (sides.at(-1).x>-.9) throw new Error('kiwi-v2 hub run '+k+' arrives mirrored');
    const J=route.keep+route.joint, dir=centre[J+1].clone().sub(centre[J-1]).normalize();
    // past the slot the lanes spread a fifth wider, room for the bends on the way to the hub
    const at=(i,off)=>centre[i].clone().addScaledVector(sides[i],i<3 ? off : off*1.2).addScaledVector(slot,i<3 ? .6 : 0);
    const along=(s,off)=>centre[J].clone().addScaledVector(dir,s).addScaledVector(sides[J],off);
    const y=HUB.motor[k], ye=HUB.encoder[k];
    const pin=encoderPort(w,plan,slot);
    LANES.forEach(({offset,color,radius,encoder},n)=>{
        // The loose pod fans out to a JST XH. Installed, the encoder lanes keep
        // their normal pitch beside the two power bullets (red -9, black -3).
        const off=encoder ? (w.userData.deckless ? 8+(n-3.5)*2.5 : offset*1.2) : color===RED ? -9 : -3;
        const gap=encoder ? 7 : [16,17], ease=route.ease ?? 8;
        const [g0,g1]=encoder ? [gap,gap] : gap;
        // a bullet's wires go straight in along its axis (IN mm before its face) and end SEATED inside its sleeve
        const IN=encoder ? 0 : 5, SEATED=encoder ? 0 : 3;
        const A=[...centre.slice(0,J).map((p,i)=>at(i,offset)),along(-g0-IN-ease,offset*1.2),...(IN ? [along(-g0-IN,off)] : []),along(-g0+SEATED+(w.userData.deckless && encoder ? 1 : 0),off)];
        if(encoder) {
            const start=pin(n-2);
            A.splice(0,4,start,start.clone().setY(ENCODER_DROP));
        }
        else {
            const orientation=slot.dot(v(-Math.sin(a),0,Math.cos(a)));
            const exit=powerExit(plan.cap,plan.notch,orientation*(color===RED ? 9.8 : 12.3));
            const drop=exit[1].clone().setY(color===RED ? -81.7 : -83.7) // under the encoder wires' drop;
            const sweep=A[4].clone().setY(drop.y);
            A.splice(0,5,exit[0],exit[1],drop,sweep);
        }
        if (!encoder || w.userData.deckless) cable(w,A.map(p=>p.toArray()),{radius,color,sag:0});
        if(w.userData.deckless) {
            if(!encoder) bulletSocket(w,along(-g0,off).toArray(),dir.toArray()); // the wire's end 3 mm inside it
            return;
        }
        const end=at(centre.length-1,offset);
        const tail=encoder ? [end.clone().setY(ye),v(61-(n-2)*2,ye,-.4+SEAT.ph)] :
            [end.clone().setY(color===RED ? y+2 : y-2),v(63,color===RED ? y+1.98 : y-1.98,-10.6+SEAT.vh),v(63,color===RED ? y+1.98 : y-1.98,-7.7+SEAT.vh)];
        const B=[along(g1-SEATED,off),...(IN ? [along(g1+IN,off)] : []),along(g1+IN+ease,offset*1.2),...centre.slice(J+1).map((p,i)=>at(J+1+i,offset)),...tail];
        cable(w,(encoder ? [...A,...B] : B).map(p=>p.toArray()),{radius,color,sag:0});
        if (!encoder) bullet(w,along(0,off).toArray(),dir.toArray(),color);
    });
    // Below the cap the six lanes are gathered in a flat bunch by two plain ties.
    for (const i of [4,5]) {
        const a=centre[i], b=centre[i+1];
        if (a.distanceTo(b)>=14) strap(w,a.clone().lerp(b,.5).addScaledVector(sides[i],.5).toArray(),b.clone().sub(a).toArray(),[0,1,0],5.4,1.3,0);
    }
    if(w.userData.deckless) {
        const up=dir.clone().cross(sides[J]);
        jst(w,along(0,8).toArray(),dir.toArray(),up.toArray(),{ways:4,pitch:2.5});
        axonPlugs(w,servoLead(w,plan.servo.slice(0,route.servoKeep),AXON,{radius:.55,sag:.02},plan.servoCase));
        return;
    }
    // the VH header's pins stand 4.8 mm proud of the face (to z 0.2): the plug goes down over them to the hub
    jst(w,[63,y,-.5+SEAT.vh],[0,0,1],[1,0,0],{ways:2,pitch:3.96}).userData.connectorOwner='REV-31-1595';
    jst(w,[58,ye,5+SEAT.ph],[0,0,1],[0,1,0],{ways:4,pitch:2}).userData.connectorOwner='REV-31-1595';

    // Servo: its lead in under the deck and up to the header; three wires into the JR plug, the
    // fourth along under the plugs to the analog port.
    const lead=servoLead(w,[...plan.servo.slice(0,route.servoKeep),...route.servoRun],AXON,{radius:.55,sag:.02},plan.servoCase);
    const ends=lead.map(m=>v(...m.userData.ends[1])), xs=HUB.servo[route.servo], zc=route.servoRun.at(-1)[2];
    [0,1,2].sort((p,q)=>ends[p].x-ends[q].x).forEach((n,i)=>{
        const x=xs+(i-1)*2.54;
        cable(w,[ends[n],v(x,-27,zc),v(x,-24.5,zc+2.5),v(x,-24,zc+6),v(x,-24,-11+SEAT.servo)].map(p=>p.toArray()),{radius:.55,color:AXON[n],sag:0});
    });
    jr(w,[xs,-24,2.5+SEAT.servo],[0,0,1],[0,1,0]).userData.connectorOwner='REV-31-1595'; // down over the servo header's pins (its shroud's face at z 2.7)
    const f=FEEDBACK[route.servo], e=ends[3], [cx,cz]=f.col, ya=HUB.analog[route.analog<2 ? '0-1' : '2-3'];
    cable(w,[e,v(e.x,f.y,zc+4),v(e.x,f.y,f.z),v(-46,f.y,f.z),v(-50,f.y,cz),v(cx,f.y+1,cz),v(cx,ya,cz),v(cx,ya,-1+SEAT.ph)].map(p=>p.toArray()),{radius:.55,color:AXON[3],sag:0});
    // ties: the kept ones that still sit under the deck, then the new stretches (`route.ties`, by x, z)
    for (const t of plan.servoTies) if (t[1]>-46 && plan.servo.findIndex(p=>v(...p).distanceTo(v(...t))<20)<route.servoKeep-1) mount(w,t,heading(plan.servo,t),2.5);
    const motorPath=path(centre.map(p=>p.toArray()),0), servoPath=path([...plan.servo.slice(0,route.servoKeep),...route.servoRun],.02);
    for (const t of route.ties.motor) underDeck(w,motorPath,t,6.4,1.2);
    for (const t of route.ties.servo) underDeck(w,servoPath,t,.75,2.4);
}

// goBILDA odometry pods (3110-0001-0002): the PH 4-pin on each pod's board opens upward (measured on
// the CAD: left pod's at x -117.8..-107.8, z -37.3..-32.4; right's at x 81.6..86.5, z -12.6..-2.6,
// both topped at y -57.9). Each pod's cable rises out of its plug, steps clear of the pod (the arms
// swing it in x and y on the left, in y and z on the right, never across that), climbs through the
// deck's slot beside the pod, lies on the deck on its own adhesive mounts and climbs the Pinpoint's
// side to its port. `side` is the way across the cable at the plug (the pins' row).
// Pinpoint socket order viewed from the connector edge, in assembled millimetres.
const PINPOINT={X:-2.5,Y:2.5,I2C:7.5};
const PODS=[
    {plug:[-112.8,-57.9,-34.85], up:[0,0,-1], side:[1,0,0], run:[
        [-112.8,-55,-34.85],[-112.8,-53,-34.85],[-112.8,-51,-36.5],[-112.8,-49,-39],[-112.8,-36,-39],[-112.8,-31.5,-40],
        [-112.8,-30,-43],[-110,-30,-48],[-96,-30,-58],[-62,-30,-69],[-46,-30,-70],[-38,-30,-75],[-33,-29.5,-80],[-27,-25,-81],
        [-22.5,-12,-81],[-18,-8,-79],[-7,-6,-75],[1,-4,-76],[PINPOINT.Y,-7,-81],[PINPOINT.Y,-13,-81]],
        ties:[[-106,-51,-32.1],[-78,-66,-32.1],[-40,-75,-32.1]]},
    // Over the bracket block beside the right slot and the nut at z -36.4 (top y -25.46), as the deck
    // between it and the hub carries the motor runs' turn up to the hub
    {plug:[84.05,-57.9,-7.65], up:[-1,0,0], side:[0,0,1], run:[
        [84.05,-55,-7.65],[84.05,-52,-7.65],[82.5,-49.5,-7.65],[79.6,-46,-7.65],[79.6,-36,-7.65],[79.2,-31.2,-7.65],
        [77,-30,-7.65],[75,-30,-10],[74,-30,-16],[73.5,-29.5,-22],[70.5,-26,-27],[69,-24,-32],[69,-24,-40],[69,-25.5,-53],[69,-28,-57],
        [67,-30,-62],[60,-30,-69],[34,-30,-74],[29,-29,-80],[25,-24,-81],[22,-12,-81],[18,-5,-86],[7,-2,-89],[-1,-3,-87],[PINPOINT.X,-7,-81],[PINPOINT.X,-13,-81]],
        ties:[[74,-18,-32.1],[69,-53.5,-28],[42,-72.5,-32.1]]},
];
// A flat cable of separate round conductors side by side, `pitch` apart across each point's side:
// square to the run and level, carried through risers, never flipping. Returns its centreline.
function ribbon(w,points,first,colors,radius=.4,pitch=1.1) {
    const ps=points.map(p=>v(...p)), sides=[];
    ps.forEach((p,i)=>{
        const d=ps[Math.min(ps.length-1,i+1)].clone().sub(ps[Math.max(0,i-1)]), last=sides[i-1] ?? v(...first);
        const s=Math.hypot(d.x,d.z)>.5*d.length() ? v(-d.z,0,d.x).normalize() : last.clone();
        sides.push(s.dot(last)<0 ? s.negate() : s);
    });
    const last=ps.length-1;
    sides[last].set(0,0,Math.sign(sides[last].z) || 1);
    colors.forEach((color,n)=>cable(w,ps.map((p,i)=>{
        const spacing=i===0 || i===last ? 2 : pitch;
        return p.clone().addScaledVector(sides[i],(n-(colors.length-1)/2)*spacing).toArray();
    }),{radius,color,sag:0}));
    return path(points,0);
}

// The battery's inline fuse holder on the red lead: a black body 30 x 15 x 10 mm along the lead, a hinged
// cap on top (a ridged grip, the hinge barrel at one end) and a small tether loop at the other.
function fuseHolder(w,at) {
    const g=new T.Group(), black=new T.MeshStandardMaterial({color:0x121213,roughness:.6}), grey=new T.MeshStandardMaterial({color:0x1d1e20,roughness:.5});
    const box=(sx,sy,sz,x,y,z,m=black)=>{ const b=new T.Mesh(new T.BoxGeometry(sx/1000,sy/1000,sz/1000),m); b.position.set(x/1000,y/1000,z/1000); g.add(b); return b; };
    box(30,6.4,15,0,-1.8,0);                       // the base, the lead through its middle (y 0)
    box(26,3.6,13,0,3.2,0,grey);                   // the hinged cap, closed
    for (const x of [-6,-2,2,6]) box(1,.5,9,x,5.2,0,black); // grip ribs
    const barrel=new T.Mesh(new T.CylinderGeometry(.0011,.0011,.014,12).rotateX(Math.PI/2),grey); barrel.position.set(-.0133,.0033,0); g.add(barrel); // the hinge
    for (const x of [-15,15]) { const boot=new T.Mesh(new T.CylinderGeometry(.0029,.0029,.0044,16).rotateZ(Math.PI/2),black); boot.position.set(x/1000,0,0); g.add(boot); }
    const loop=new T.Mesh(new T.TorusGeometry(.0026,.0006,8,16),black); loop.position.set(.0165,.0016,.0052); g.add(loop); // the tether
    g.position.set(...at.map(n=>n/1000));
    g.userData.rides=true; // it hangs on the lead, and goes where the lead hangs
    w.add(g);
    return g;
}

function hub(w,scene) {
    // analog ports 0-1 and 2-3, the I2C port for the Pinpoint, the battery's XT30
    for (const y of Object.values(HUB.analog)) jst(w,[-56,y,5+SEAT.ph],[0,0,1],[0,1,0],{pitch:2}).userData.connectorOwner='REV-31-1595';
    jst(w,[-56,HUB.i2c,5+SEAT.ph],[0,0,1],[0,1,0],{pitch:2}).userData.connectorOwner='REV-31-1595';
    // X and Y receive the two tracking pods. Only the right-hand I²C socket runs to the hub.
    const legend=printed(15,3.6,ctx=>{
        ctx.font='bold 2.1px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
        Object.keys(PINPOINT).forEach((name,i)=>{
            ctx.fillStyle='#f3b628';ctx.fillRect(i*5+.2,0,4.6,3.6);
            ctx.fillStyle='#171717';ctx.fillText(name==='I2C'?'I²C':name,i*5+2.5,1.8);
        });
    });
    if(legend) {
        const ray=new T.Raycaster(v(.0025,.06,-.097),v(0,-1,0));
        const face=ray.intersectObject(scene,true).find(hit=>{
            for(let p=hit.object;p;p=p.parent) if(p.name.includes('3110-0002-0002')) return true;
            return false;
        });
        if(face) {
            legend.position.copy(face.point);legend.position.y+=.00004;
            let owner=face.object;
            while(!owner.name.includes('3110-0002-0002')) owner=owner.parent;
            legend.userData.connectorOwner=owner.name;
            w.add(legend);
        }
    }
    for (const x of Object.values(PINPOINT)) jst(w,[x,-16,-81],[0,-1,0],[1,0,0],{pitch:2});
    const i2c=bonded(w,[[PINPOINT.I2C,-12,-81],[PINPOINT.I2C,-7,-81],[8,-3,-75],[-10,0,-68],[-30,0,-62],[-48,0,-40],[-56,4,-24],[-56,12,-16],[-56,18,-11]],
        [BLACK,RED,0x2a5bb8,0xeeeeee],{radius:.4,sag:0,face:[1,0,0],startPitch:2});
    i2c.forEach((lead,i)=>{
        const x=-56+(i-1.5)*2;
        cable(w,[lead.userData.ends[1],[x,18,-4],[x,18,-1+SEAT.ph]],{radius:.4,sag:0,color:lead.material.color.getHex()});
    });
    for (const pod of PODS) {
        const centre=ribbon(w,pod.run,pod.side,[BLACK,RED,0x2a5bb8,0xeeeeee]);
        jst(w,pod.plug,[0,-1,0],pod.up,{ways:4,pitch:2});
        // ties on adhesive mounts, by [x, z, the surface's height]
        for (const [x,z,floor] of pod.ties) { const [at,dir]=near(centre,[x,z]); strap(w,at,[dir[0],0,dir[2]],[0,-1,0],1.9,.45,at[1]-floor); }
    }
    // Battery, fuse and power switch, as REV draws the slim battery (REV-31-1302): its red and black
    // leave the +x end of the pack as two separate wires, and the inline fuse holder is on the red
    // alone, riding on it and weighing it down. The red runs on through the holder, up and over the holder wall to the lower tab of the
    // switch's pocket; the black turns off before the holder, clear of it, and goes straight to the
    // hub's XT30. Out of the switch's upper tab a second red goes round the hub's +x edge to its own pin.
    const [t0,t1]=[kiwiSwitchLead(0),kiwiSwitchLead(1)], DROOP=.09, POWER=.04; // the battery's and hub's power leads hang loose; the rest is dressed snug
    cable(w,[[58,60.5,35.5],[74,60.5,36],[94,60.5,35],[104,60.5,33.5],[112,60.5,33],[134,60.5,33],[141,61,36],[138,66,44],[120,72,52],[100,78,58],[80,82,62],[60,83.1,64],[t0[0],t0[1],t0[2]+6],[t0[0],t0[1],t0[2]-3]],{radius:1,color:RED,sag:DROOP,slack:POWER});
    fuseHolder(w,[123,60.5,33]);
    cable(w,[[58,60.5,32.5],[72,60.5,31.5],[86,60,28],[93,59.5,22],[90,59.5,17],[86,59.5,10],[89,57.5,4],[92,54,-4],[88,51.5,-10],[80,51,-13],[70,51,-14],[65,51,-12],[63,51,-10],[63,51,-7+SEAT.xt30]],
        {radius:1,color:BLACK,sag:DROOP,slack:POWER});
    cable(w,[[t1[0],t1[1],t1[2]-3],[t1[0],t1[1],t1[2]+6],[54,95,70],[72,94,68],[84,90,58],[88,80,44],[87,70,30],[84,62,20],[82,57.5,10],[85,54.5,4],[88,50,-4],[84,47,-10],[78,46,-13],[70,46,-14],[65,46,-12],[63,46,-10],[63,46,-7+SEAT.xt30]],
        {radius:1,color:RED,sag:.03,slack:POWER});
    // the battery's half only, on the front of the hub's XT30 shell (z 0.4); the hub's half is its own
    terminal(w,[...HUB.xt30,.3+SEAT.xt30],[0,0,1],[1,0,0],'XT30').userData.connectorOwner='REV-31-1595';
}

export default function kiwiV2(scene) {
    markMotorCaps(scene);
    const names=new Set(); scene.traverse(n=>names.add(n.name));
    const w=new T.Group();
    w.userData.deckless=!names.has('LS_Low_Profile_Encoder_Cap_(side_power_cable)_(1)_1');
    // Only the modules in this scene (kiwi-pod keeps the front one).
    for (const [suffix,plan] of Object.entries(MODULES))
        if (names.has('LS_Low_Profile_Encoder_Cap_(side_power_cable)_(1)'+suffix))
            hubModule(w,plan,ROUTES[suffix]);
    if (!w.userData.deckless) hub(w,scene);
    attacher(scene)('Kiwi_Swerve_Odometry','Wiring',w);
}
