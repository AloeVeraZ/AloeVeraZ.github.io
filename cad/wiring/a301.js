import * as T from 'three';
import {attacher,rounded} from '../bought-parts.js';
import {cable,bonded,terminal,zipTie,RED,BLACK} from '../wires.js';

// Cabling for the A301 robots, from FIRST's "Introducing the FIRST A301" (CAN and power on one
// 4-pin Molex Micro-Fit+), "Control System Update - FIRST Tech Challenge Edition" (each A301 to its
// own Motioncore Device port; Motioncore powered from the battery, then Systemcore powered and
// linked through the 4-pin Micro-Fit+ bridge) and wpilibsuite/SystemcoreTesting (Systemcore's
// Pwr/Bridge port to Motioncore's Bridge port). The CAD carried two Systemcores and no Motioncore,
// so the second board is taken out and a Motioncore modelled in its place.
// Not published, so taken from the photo or by convention: Motioncore's size (scaled against the
// Systemcore: 140 x 70 x 22 mm), its Device ports taking plugs from above, the A301 lead a 5 mm
// round jacketed cable, the battery lead red/black 14 AWG on a 2-pin plug.
const LEAD=2.5, POWER=1.6, JACKET=0x141414, CENTRE=4;
const v=(...a)=>new T.Vector3(...a);
const mmBox=node=>{ const b=new T.Box3().setFromObject(node); b.min.multiplyScalar(1000); b.max.multiplyScalar(1000); return b; };
function nodes(scene,test) {
    const out=[];
    scene.traverse(n=>{ if (test.test(n.name) && !test.test(n.parent?.name || '')) out.push(n); });
    return out;
}
const material=(color,roughness=.6,metalness=0)=>new T.MeshStandardMaterial({color,roughness,metalness});
function box(parent,[x0,y0,z0],[x1,y1,z1],color,roughness,metalness) {
    const m=new T.Mesh(new T.BoxGeometry((x1-x0)/1000,(y1-y0)/1000,(z1-z0)/1000),material(color,roughness,metalness));
    m.position.set((x0+x1)/2000,(y0+y1)/2000,(z0+z1)/2000);
    parent.add(m);
    return m;
}
// A plug housing with its latch and cable boot (Micro-Fit+ 2x2 by default); `at` is the mating
// face, `dir` the way it pushes in. Returns where its cable leaves the boot.
function plug(parent,at,dir,up=[0,1,0],{h=7.4,l=11.5,family='MicroFit'}={}) {
    const g=terminal(parent,at,dir,up,family);
    if(family==='MicroFit') g.scale.set(1,h/7.4,(l+4)/15.5);
    return v(...at).addScaledVector(v(...dir).normalize(),-(l+4)).toArray();
}
// Zip ties every `step` mm along a run, clear of its ends.
function ties(w,mesh,radius,step=50,clear=18) {
    const curve=mesh.geometry.parameters.path, length=curve.getLength()*1000;
    const n=Math.floor((length-2*clear)/step);
    for (let i=0;i<=n;i++) {
        const t=(clear+(length-2*clear)*(n ? i/n : .5))/length;
        zipTie(w,curve.getPointAt(t).multiplyScalar(1000).toArray(),curve.getTangentAt(t).toArray(),radius);
        if (mesh.userData.followMotor) {
            w.children.at(-1).userData.followMotor=mesh.userData.followMotor;
            w.children.at(-1).userData.cableStation=t;
        }
    }
}

// Each A301's own Micro-Fit+ socket, in its back end face beside the green status LED, measured
// on the full CAD (the light export drops those meshes): x and y of the socket's centre.
// shortcut: fixed to these three exports, re-measure if a robot's motors move.
const SOCKETS=[[153.5,9.5],[-145.5,9.5],
    [130.5,93.5],[102.5,128],[101.5,93.5],[129.5,128],[-93.5,93.5],[-121.5,128],[-122.5,93.5],[-94.5,128],
    [14.5,56],[-13.5,21.5]];
// The plug pushed into a motor's socket, and the point where its lead leaves the plug.
function motorPlug(w,motor,back) {
    const b=mmBox(motor), c=b.getCenter(v());
    const [x,y]=SOCKETS.find(([x,y])=>x>b.min.x && x<b.max.x && y>b.min.y && y<b.max.y);
    // The socket is in whichever end faces the robot's middle (the module's back, on the lone pod).
    const face=back ?? (Math.abs(b.min.z)<Math.abs(b.max.z) ? b.min.z : b.max.z), dir=Math.sign(face-c.z);
    const rear=plug(w,[x,y,face],[0,0,-dir],[1,0,0]);
    w.children.at(-1).userData.followMotor=motor;
    w.children.at(-1).userData.connectorOwner=motor.name;
    return {c,dir,rear};
}

// Motioncore, in the second Systemcore's place on the deck: 20 Device ports along the long edges
// (D0-D9 nearest the cross member with the USB-C at their left, D10-D19 opposite with the CONF
// button), encoder ports 0-2 on the left end, BATTERY and BRIDGE on the right end.
const MC={x0:-66,x1:74,z0:-96,z1:-26,top:22,rowA:-31,rowB:-91,battery:-46,bridge:-89};
const port=i=>CENTRE+(i%10-4.5)*11;
function motioncore(scene) {
    const g=new T.Group();
    const housing=rounded(MC.x1-MC.x0,MC.top,MC.z1-MC.z0,3,material(0x34373c,.5,.1));
    housing.position.set(CENTRE/1000,0,(MC.z0+MC.z1)/2000);
    g.add(housing);
    for (const row of [MC.rowA,MC.rowB]) {
        box(g,[port(0)-6,MC.top,row-5.2],[port(9)+6,MC.top+2,row+5.2],0x202226);
        for (let i=0;i<10;i++) {
            const x=port(i);
            box(g,[x-4.2,MC.top+2,row-4.2],[x+4.2,MC.top+4,row+4.2],0x393b3d);
            for (const dx of [-1.8,1.8]) for (const dz of [-1.8,1.8])
                box(g,[x+dx-1.2,MC.top+4,row+dz-1.2],[x+dx+1.2,MC.top+4.2,row+dz+1.2],0x090a0b);
        }
    }
    box(g,[MC.x0+4,MC.top,MC.rowA-2],[MC.x0+13,MC.top+3.3,MC.rowA+2],0xb8b8b8,.3,.8);
    box(g,[MC.x0+5,MC.top+3.3,MC.rowA-1.1],[MC.x0+12,MC.top+3.5,MC.rowA+1.1],0x101113);
    const button=new T.Mesh(new T.CylinderGeometry(.003,.003,.002,20),material(0x1a1a1a));
    button.position.set((MC.x0+8)/1000,(MC.top+1)/1000,MC.rowB/1000); g.add(button);
    for (const [z,color] of [[-55,0x2fd04a],[-62,0xffa75b]]) box(g,[MC.x1-35,MC.top,z-1],[MC.x1-31,MC.top+.6,z+1],color,.3);
    for (const z of [-45,-53,-61]) {
        box(g,[MC.x0+4,MC.top,z-3.5],[MC.x0+14,MC.top+3,z+3.5],0x101113);
        for (const dx of [6,8,10,12]) box(g,[MC.x0+dx,MC.top+3,z-1],[MC.x0+dx+.7,MC.top+3.3,z+1],0xc6a944,.3,.7);
    }
    box(g,[MC.x1-13,MC.top,MC.battery-5.5],[MC.x1-1,MC.top+4,MC.battery+5.5],0x0d0d0d,.7);
    box(g,[MC.x1-13,MC.top,MC.bridge-5],[MC.x1-1,MC.top+4,MC.bridge+5],0x0d0d0d,.7);
    for (const x of [MC.x0+4,MC.x1-4]) for (const z of [MC.z0+4,MC.z1-4]) {
        const hole=new T.Mesh(new T.CylinderGeometry(.0025,.0025,.0005,20),material(0x101113));
        hole.position.set(x/1000,(MC.top+.25)/1000,z/1000); g.add(hole);
    }
    if (globalThis.document) {
        const canvas=document.createElement('canvas'); canvas.width=1400; canvas.height=700;
        const ctx=canvas.getContext('2d'); ctx.fillStyle='#e2e2e2'; ctx.textAlign='center';
        ctx.font='40px sans-serif'; ctx.fillText('LIMELIGHT',710,305); ctx.fillText('MOTIONCORE',710,355);
        ctx.font='bold 19px sans-serif'; ctx.fillText('POWERED BY RASPBERRY PI',710,385);
        ctx.font='bold 42px sans-serif'; ctx.fillText('FIRST',410,350);
        ctx.font='18px sans-serif';
        for (let i=0;i<10;i++) { const x=(port(i)-MC.x0)*10; ctx.fillText('D'+i,x,595); ctx.fillText('D'+(i+10),x,135); }
        ctx.fillText('USB',85,595); ctx.fillText('ENCODER',100,305); ctx.fillText('CONF',85,135);
        ctx.fillText('PWR',1120,415); ctx.fillText('MODE',1120,345);
        ctx.fillText('BATTERY',1325,595); ctx.fillText('BRIDGE',1325,205);
        const texture=new T.CanvasTexture(canvas); texture.colorSpace=T.SRGBColorSpace;
        const label=new T.Mesh(new T.PlaneGeometry(.14,.07).rotateX(-Math.PI/2),new T.MeshStandardMaterial({map:texture,transparent:true,roughness:.6,depthWrite:false}));
        label.position.set((MC.x0+MC.x1)/2000,(MC.top+.0006)/1000,(MC.z0+MC.z1)/2000); g.add(label);
    }
    // The CAD's second Systemcore goes; Motioncore sits on the deck where it was.
    nodes(scene,/^Full_Detailf3d__v1_1$/).forEach(n=>n.removeFromParent());
    return g;
}

// Battery into Motioncore's BATTERY port only: out of the XT30 under the M18 adapter (m18-battery.js),
// back under the adapter and battery, over the cross member down the middle and across Motioncore's
// top between its two rows of plugs.
function battery(w,scene) {
    let lead;
    scene.traverse(n=>{ if (n.userData.m18Lead) lead=n; });
    if (!lead) return;
    const [x,y,z]=lead.getWorldPosition(v()).multiplyScalar(1000).toArray();
    const rear=plug(w,[MC.x1-7,MC.top+4,MC.battery],[0,-1,0],[0,0,1],{family:'Power2',l:13});
    const pair=bonded(w,[[x,y,z],[x,12,z-14],[x-2,12,95],[12,18,66],[CENTRE,44,49],[CENTRE,62,20],[CENTRE,62,-20],
        [CENTRE+4,46,-40],[30,32,-58],[50,33,-56],[58,35,-47],[62,42,-46],[MC.x1-7,48,MC.battery],rear],[RED,BLACK],{radius:POWER,sag:.02,face:[1,0,0]});
    ties(w,pair[0],POWER*2,50,25);
}

// The 4-pin bridge cable from Motioncore's BRIDGE to Systemcore's Pwr/Bridge header (the
// vertical Micro-Fit beside the power Weidmüller), over the Systemcore's back edge. The header sits in
// a well in the lid (9 x 13 mm inside its rim, measured): the plug goes in long side along z, its
// latch to +x.
function bridge(w,scene) {
    const header=nodes(scene,/^430450406$/)[0];
    if (!header) return;
    const h=mmBox(header), c=h.getCenter(v()), x=c.x-.8;
    // seated on the highest surface under its footprint (the light exports simplify the header and well)
    const ray=new T.Raycaster(); scene.updateMatrixWorld(true);
    let seat=h.max.y;
    for(let dz=-5;dz<=5;dz+=1) for(let dx=-3.5;dx<=5;dx+=1) {
        ray.set(v(x+dx,h.max.y+20,c.z+dz).multiplyScalar(.001),v(0,-1,0));
        const surface=ray.intersectObject(scene,true)[0];
        if(surface) seat=Math.max(seat,surface.point.y*1000);
    }
    const from=plug(w,[MC.x1-7,MC.top+4,MC.bridge],[0,-1,0],[0,0,1]), to=plug(w,[x,seat,c.z],[0,-1,0],[1,0,0],{h:7});
    const lead=cable(w,[from,[MC.x1-5,46,-94],[MC.x1+7,39,-96],[MC.x1+16,28,-98],[MC.x1+18,22,-104],[60,36,-140],[-10,38,-158],[c.x,52,c.z],to],{radius:LEAD,color:JACKET,sag:.02});
    ties(w,lead,LEAD,50);
}

// Right-side coordinates mirrored across the robot's middle for the left side.
const mirror=side=>x=>CENTRE+side*(x-CENTRE);
// From a lane in the strip outboard of Motioncore, a lead drops at its own turn (zi), runs inboard
// at 46 mm (under swechanum's side channel) and comes down onto its Device port. Ports are counted
// from the right; the left side takes the mirror ones.
function toPort(w,side,points,[lx,ly],zi,i,motor) {
    const R=mirror(side), px=port(side>0 ? i : (i<10 ? 9-i : 29-i)), row=i<10 ? MC.rowA : MC.rowB;
    const to=plug(w,[px,MC.top+4,row],[0,-1,0],[0,0,1]);
    const lead=cable(w,[...points,[R(lx),ly,zi+10],[R(lx-5),48,zi],[px+side*8,46,zi],[px,46,(zi+row)/2],to],{radius:LEAD,color:JACKET,sag:.02});
    lead.userData.followMotor=motor;
    ties(w,lead,LEAD,50,14);
}

// Mecanum pods: each A301's lead leaves its socket on the end facing the hinge, climbs over the
// inner rail and goes to its own Device port: the front motors over the cross member to D9 and D0,
// the back ones across Motioncore's top to D19 and D10. On swechanum the upper pods' side channel
// is in the way, so both drop into the strip beside Motioncore and pass under it.
function podMotors(w,scene,channel) {
    for (const motor of nodes(scene,/^ALPHA_FIRST_A301_\(REV-41-2714\)_v1/)) {
        const {c,dir,rear}=motorPlug(w,motor), side=Math.sign(c.x-CENTRE), end=-dir, R=mirror(side), front=end>0;
        const start=[rear,[rear[0]-side*3,24,end*40],[R(128),58,end*32],[R(110),62,end*30]];
        if (channel) {
            if (front) toPort(w,side,[...start,[R(86),70,14],[R(86),70,-8]],[86,70],-28,9,motor);
            else toPort(w,side,[...start,[R(108),64,-38],[R(97),62,-52],[R(97),52,-72]],[97,50],-86,19,motor);
            continue;
        }
        const px=port(side>0 ? 9 : 0), row=front ? MC.rowA : MC.rowB;
        const to=plug(w,[px,MC.top+4,row],[0,-1,0],[0,0,1]);
        const route=front ? [[R(86),68,16],[R(86),68,-8],[R(86),68,-22],[px,62,-28],[px,52,row]]
            : [[R(98),60,-34],[R(66),58,-60],[px,54,row]];
        const lead=cable(w,[...start,...route,to],{radius:LEAD,color:JACKET,sag:.03});
        lead.userData.followMotor=motor;
        ties(w,lead,LEAD,50);
    }
}

// Swechanum's upper swerve pods: each A301's socket faces the gap between a side's two pods. The
// leads come down into lanes in the strip beside Motioncore (each lower lane turning off before
// the one above it) and go to D8, D7, D6 and D18 on the right, the mirror ports on the left.
function swervePods(w,scene) {
    const pods=nodes(scene,/^A301_Ratchet_Swerve/).map(p=>({p,b:mmBox(p)}));
    for (const {p,b} of pods) {
        const side=Math.sign(b.getCenter(v()).x-CENTRE), near=Math.sign(b.getCenter(v()).z)<0, R=mirror(side);
        const [steer,drive]=nodes(p,/^ALPHA_FIRST_A301_\(REV-41-2714\)f3d/).sort((m,n)=>mmBox(m).min.y-mmBox(n).min.y);
        const s=motorPlug(w,steer).rear, d=motorPlug(w,drive).rear;
        if (near) {
            toPort(w,side,[s,[s[0]-side*3,s[1]-3,s[2]+5],[R(100),80,-46]],[86,76],-52,7,steer);
            toPort(w,side,[d,[R(100),100,d[2]-2]],[98,76],-40,8,drive);
        } else {
            toPort(w,side,[s,[R(96),90,30],[R(86),88,8]],[86,88],-74,18,steer);
            toPort(w,side,[d,[R(110),104,d[2]],[R(92),88,d[2]-6]],[92,88],-64,6,drive);
        }
    }
}

function chassis(scene,group,pods) {
    const attach=attacher(scene), w=new T.Group();
    const mc=motioncore(scene);
    battery(w,scene);
    bridge(w,scene);
    podMotors(w,scene,pods);
    if (pods) swervePods(w,scene);
    attach(group,'Motioncore',mc);
    attach(group,'Wiring',w);
}
export const mecanum=scene=>chassis(scene,'electronics',false);
export const swechanum=scene=>chassis(scene,'Electronics',true);

// The swerve module on its own has no Motioncore to go to: each A301's lead starts in its socket
// and is tied off along the module, ending in the plug that would go into a Device port.
export function swerve(scene) {
    const attach=attacher(scene);
    for (const motor of nodes(scene,/^ALPHA_FIRST_A301_\(REV-41-2714\)/)) {
        const w=new T.Group(), {rear}=motorPlug(w,motor,mmBox(motor).min.z), [x,y,z]=rear;
        const lead=cable(w,[rear,[x,y,z-10],[x-4,y+2,z-22],plug(w,[x-4,y+2,z-44],[0,0,-1])],{radius:LEAD,color:JACKET,sag:.02});
        ties(w,lead,LEAD,40,12);
        attach(motor.name,'Wiring',w);
    }
}
