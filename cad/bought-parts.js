import * as T from 'three';
import {terminal} from './wires.js';
import {C920} from './c920-mesh.js';

// The Omnibot and Kiwi V1 STEPs leave out the bought parts the real robots carry. These are
// placed where the photos show them, measured from the parts they sit on (mm, viewer axes:
// Y up), and each one clears the printed parts around it.
const mm = v => v/1000;
const material = (color,options={}) => new T.MeshStandardMaterial({color,...options});

// The C920 from its packed mesh, in metres; each finish one mesh.
function c920() {
    const bytes=b64 => Uint8Array.from(atob(b64),c=>c.charCodeAt(0)).buffer;
    const finishes={
        shell: material(0x2e2f33,{roughness:.3,metalness:.1}),   // the C920's glossy dark-grey plastic, not the print's black
        trim: material(0x8c8f95,{roughness:.3,metalness:.8}),
        lens: material(0x9a9a9a,{roughness:.2,metalness:.5}),
        glass: material(0x050608,{roughness:.05,metalness:.2,transparent:true,opacity:.7,depthWrite:false}),
        logo: material(0xb4b4b4,{roughness:.4}),
    };
    const group=new T.Group();
    for (const [name,part] of Object.entries(C920)) {
        const geometry=new T.BufferGeometry();
        geometry.setAttribute('position',new T.BufferAttribute(Float32Array.from(new Int16Array(bytes(part.position)),v=>v/1e5),3));
        geometry.setAttribute('normal',new T.BufferAttribute(Float32Array.from(new Int8Array(bytes(part.normal)),v=>v/127),3));
        geometry.setIndex(new T.BufferAttribute(new Uint16Array(bytes(part.index)),1));
        group.add(new T.Mesh(geometry,finishes[name]));
    }
    return group;
}
function box(w,h,d,color,options={}) {
    return new T.Mesh(new T.BoxGeometry(mm(w),mm(h),mm(d)),material(color,options));
}

// A w × d block with rounded corners and softened edges, standing h tall from y = 0.
export function rounded(w,h,d,r,surface) {
    const bevel=Math.min(.8,h/4), x=w/2-bevel, z=d/2-bevel, c=Math.min(r,x,z);
    const shape=new T.Shape();
    shape.moveTo(-x+c,-z);
    shape.lineTo(x-c,-z); shape.quadraticCurveTo(x,-z,x,-z+c);
    shape.lineTo(x,z-c); shape.quadraticCurveTo(x,z,x-c,z);
    shape.lineTo(-x+c,z); shape.quadraticCurveTo(-x,z,-x,z-c);
    shape.lineTo(-x,-z+c); shape.quadraticCurveTo(-x,-z,-x+c,-z);
    const geometry=new T.ExtrudeGeometry(shape,{depth:h-2*bevel,bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelSegments:2,curveSegments:6})
        .rotateX(-Math.PI/2).translate(0,bevel,0).scale(.001,.001,.001);
    return new T.Mesh(geometry,surface);
}

function place(parent,mesh,x,y,z) {
    mesh.position.set(mm(x),mm(y),mm(z));
    parent.add(mesh);
    return mesh;
}

// Printed words on a face (a plane facing +y), drawn only where a browser can draw them:
// the CAD checks run in Node.
export function printed(width,height,paint) {
    if (!globalThis.document) return null;
    const canvas=document.createElement('canvas');
    canvas.width=Math.round(width*16); canvas.height=Math.round(height*16);
    const ctx=canvas.getContext('2d');
    ctx.scale(16,16);
    paint(ctx);
    const texture=new T.CanvasTexture(canvas);
    texture.colorSpace=T.SRGBColorSpace;
    texture.anisotropy=4;
    return new T.Mesh(new T.PlaneGeometry(mm(width),mm(height)).rotateX(-Math.PI/2),
        new T.MeshStandardMaterial({map:texture,transparent:true,roughness:.6,polygonOffset:true,polygonOffsetFactor:-2}));
}

// The 20 A waterproof surface-mount breaker on both robots, which is also their power switch.
// Base 50 × 67 × 6 mm; housing 46 × 44 mm; M6 studs under tethered rubber caps on one
// diagonal and the two mounting screws on the other; the lever trips out the red RESET tab.
// Local axes: base on y = 0, long side along z.
function breaker20A() {
    const g=new T.Group();
    const black=material(0x1d1d1f,{roughness:.78}), housing=material(0x262628,{roughness:.6});   // matte nylon
    const red=material(0xc9231b,{roughness:.42}), steel=material(0xd0d0d0,{metalness:.85,roughness:.28});
    const rubber=material(0x0c0c0c,{roughness:.92});
    place(g,rounded(50,6,67,3.5,black),0,0,0);
    place(g,rounded(46,22,44,3,housing),0,6,0);
    place(g,rounded(42,1.6,40,3,black),0,28,0);
    const dome=new T.SphereGeometry(mm(2.1),16,8,0,Math.PI*2,0,Math.PI/2);
    for (const [x,z] of [[-17.5,-16.5],[17.5,-16.5],[-17.5,16.5],[17.5,16.5]]) place(g,new T.Mesh(dome,steel),x,29.6,z);
    // The lever runs across the face; its red flag shows it is on.
    place(g,box(32,.4,2.2,0x050505),2,29.7,-1);
    place(g,rounded(36,5,9,4.4,black),1,29.6,-1);
    place(g,rounded(7,2.4,4.6,2,red),13,34.6,-1);
    // RESET: the red trip tab out from under the lever's left end, leaning over the housing's edge.
    const reset=place(g,rounded(6,3,16,1.6,red),-18.5,28.6,9);
    reset.rotation.set(-.12,.42,.18);
    // Studs: washer, hex nut, then the rubber cap on its tether.
    const washer=new T.CylinderGeometry(mm(6),mm(6),mm(1),24), nut=new T.CylinderGeometry(mm(5.5),mm(5.5),mm(4),6);
    const cap=new T.CylinderGeometry(mm(6.2),mm(6.6),mm(10),24), capTop=new T.SphereGeometry(mm(6.2),24,10,0,Math.PI*2,0,Math.PI/2);
    for (const [x,z,s] of [[13,-26.5,1],[-13,26.5,-1]]) {
        place(g,new T.Mesh(washer,steel),x,6.5,z);
        place(g,new T.Mesh(nut,steel),x,9,z);
        place(g,new T.Mesh(cap,rubber),x,16,z);
        place(g,new T.Mesh(capTop,rubber),x,21,z).scale.y=.55;
        const path=new T.CatmullRomCurve3([[x-s*5.5,14,z+s*2],[x-s*12,20,z+s*6],[s*-23.5,22,z+s*12]].map(p=>new T.Vector3(...p.map(mm))));
        g.add(new T.Mesh(new T.TubeGeometry(path,16,mm(.9),6),rubber));
    }
    // Mounting screws in the other two corners, 26 × 57.6 mm apart (the plate's holes).
    const head=new T.CylinderGeometry(mm(4),mm(3.2),mm(1.2),24);
    for (const [x,z] of [[-13,-28.8],[13,28.8]]) {
        place(g,new T.Mesh(head,steel),x,6.6,z);
        place(g,box(5.5,.3,.9,0x5a5a5a),x,7.3,z).rotation.y=Math.PI/4;
        place(g,box(5.5,.3,.9,0x5a5a5a),x,7.3,z).rotation.y=-Math.PI/4;
    }
    const words=printed(40,38,ctx=>{
        ctx.fillStyle='#f2f2f2'; ctx.textAlign='center';
        ctx.font='700 5.6px Inter, Arial, sans-serif'; ctx.fillText('WATERPROOF',20,8.5);
        ctx.textAlign='right'; ctx.font='700 5px Inter, Arial, sans-serif'; ctx.fillText('20A',37,29);
        ctx.font='600 3.4px Inter, Arial, sans-serif'; ctx.fillText('Ignition Protected',37,34);
    });
    if (words) place(g,words,0,29.65,0);
    return g;
}

// goBILDA 12 V 3000 mAh NiMH (3100-0012-0020): ten sub-C cells, 122.4 × 44.5 × 42.2 mm,
// five long and two high in black shrink wrap, with its fused lead and XT30 out of one end.
// Local axes: bottom on y = 0, length along x, label on the +z side, lead at +x.
function goBildaBattery() {
    const g=new T.Group();
    const wrap=material(0x1e2024,{roughness:.2,metalness:.1});   // glossy shrink wrap, shinier than the print
    const L=122.4/2, H=44.5, b=.8;
    // The profile is drawn inside the 0.8 mm edge bevel, so the outside lands on the real size.
    const profile=new T.Shape(), l=L-b, r=11.1-b;
    profile.moveTo(-l+r,b); profile.lineTo(l-r,b); profile.absarc(l-r,b+r,r,-Math.PI/2,0);
    profile.lineTo(l,H-b-r); profile.absarc(l-r,H-b-r,r,0,Math.PI/2);
    profile.lineTo(-l+r,H-b); profile.absarc(-l+r,H-b-r,r,Math.PI/2,Math.PI);
    profile.lineTo(-l,b+r); profile.absarc(-l+r,b+r,r,Math.PI,Math.PI*1.5);
    const body=new T.ExtrudeGeometry(profile,{depth:42.2-2,bevelEnabled:true,bevelThickness:1,bevelSize:b,bevelSegments:3,curveSegments:16})
        .translate(0,0,-20.1).scale(.001,.001,.001);
    g.add(new T.Mesh(body,wrap));
    // The wrap sinks between neighbouring cells along the top.
    for (const x of [-33.3,-11.1,11.1,33.3]) place(g,box(.7,.2,40,0x070707),x,H+.05,0);
    const label=printed(96,30,ctx=>{
        ctx.fillStyle='#efeee8'; ctx.fillRect(0,0,96,30);
        ctx.fillStyle='#111'; ctx.font='800 9px Inter, Arial, sans-serif'; ctx.fillText('go',5,12); ctx.fillStyle='#cea323'; ctx.fillText('BILDA',17,12); ctx.fillStyle='#222';
        ctx.font='600 4.6px Inter, Arial, sans-serif'; ctx.fillText('12V  3000mAh  NiMH',5,20);
        ctx.font='500 3.4px Inter, Arial, sans-serif'; ctx.fillText('3100-0012-0020  ·  20A fuse  ·  XT30',5,26);
    });
    if (label) {
        label.geometry.rotateX(Math.PI/2);
        place(g,label,0,H/2,21.25);
    }
    // The positive conductor passes through the inline holder. The return skirts its cover.
    function lead(points,color) {
        const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p.map(mm))));
        g.add(new T.Mesh(new T.TubeGeometry(path,16,mm(1.1),10),material(color,{roughness:.55})));
    }
    const x=L+9, z=-2, red=0xb3261e;
    lead([[L-2,H-9,z],[L+3,H-9,z],[x,H-11,z],[x,33,z]],red);
    lead([[x,17,z],[x,15,z],[x,12.5,z]],red);
    lead([[L-2,H-9,2],[L+5,H-10,4],[x,31,5.4],[x,22,5.6],[x,16,4],[x,12.5,2]],0x303136);
    const fuse=new T.Group(), rubber=material(0x28292b,{roughness:.78});
    fuse.userData.label='Inline fuse holder';
    fuse.userData.bought=true;
    place(g,fuse,x,0,z);
    place(fuse,rounded(7.2,12,6.4,1,rubber),0,19,0);
    // Raised cover, parting line and grip ribs on the accessible face.
    const cap=new T.Group(); cap.userData.label='Removable fuse cap';cap.userData.bought=true;
    fuse.add(cap);
    place(cap,rounded(8,12.4,2.4,1,material(0x393a3c)),0,18.8,-3);
    place(cap,rounded(3.6,3.8,1.5,.7,rubber),0,29.3,-4.1);
    for(let y=21;y<30;y+=1.65) place(cap,box(6.5,.52,.75,0x222326),0,y,-4.3);
    for(const y of [18,32]) {
        const boot=new T.Mesh(new T.CylinderGeometry(mm(2.15),mm(2.15),mm(2.7),16),rubber);
        place(fuse,boot,0,y,0);
    }
    terminal(g,[L+9,H-40.5,0],[0,-1,0],[1,0,0],'XT30');
    return g;
}

// Panel-mount USB-A socket from the converter kit: a two-hole flange, the port block that
// passes up through the panel, the body and cable below, and the hinged dust cap lying open.
// Local axes: flange top on y = 0, port facing +y, long side along x, cap opening toward -z.
function usbSocket(panel=7.5,cap=true) {
    const g=new T.Group();
    const black=material(0x161616,{roughness:.55});
    // Flange 24 × 13 mm, in the pocket under Kiwi V1’s lid (x 75.2..100.2, out to the wall's recess at z 38).
    place(g,rounded(24,2.5,13,2.5,black),0,-2.5,0);
    for (const x of [-10,10]) place(g,new T.Mesh(new T.CylinderGeometry(mm(1.2),mm(1.2),mm(2.6),16),material(0x050505)),x,-1.25,0);
    place(g,rounded(17,panel,10,1.5,black),0,0,0);
    place(g,box(13.4,.6,6,0x9a9a9a,{metalness:.85,roughness:.3}),0,panel-.29,0);
    place(g,box(12,.7,4.5,0x050505),0,panel-.3,0);
    place(g,box(10,.75,1.6,0xf0f0f0,{roughness:.5}),0,panel-.3,.9);
    place(g,rounded(20,12,12,2,black),0,-14.5,0);
    const cable=new T.CatmullRomCurve3([[0,-14.5,0],[0,-22,0],[0,-28,5]].map(p=>new T.Vector3(...p.map(mm))));
    g.add(new T.Mesh(new T.TubeGeometry(cable,10,mm(1.8),10),black));
    // Dust cap: thrown back on its hinge, flat on the panel beside the port.
    if (cap) {
        place(g,rounded(18,1.4,9,1.5,material(0x1c1c1c,{roughness:.8})),0,panel,-10.5);
        place(g,box(4,.8,3,0x1c1c1c),0,panel+.45,-5.6);
    }
    return g;
}

// YIPIN HEXHA 12/24 V to 5 V 3 A buck converter: a black potted block with eared mounting
// plate, red and black input leads at one end and the two USB cables at the other.
// Local axes: ears on y = 0, length along x, inputs at -x, USB cables at +x.
function dcConverter() {
    const g=new T.Group();
    const black=material(0x141414,{roughness:.5});
    const ears=new T.Shape(), slot=x=>{ const h=new T.Path(); h.absarc(x,0,1.75,0,Math.PI*2); ears.holes.push(h); };
    ears.moveTo(-31,-7); ears.lineTo(31,-7); ears.lineTo(31,7); ears.lineTo(-31,7); ears.lineTo(-31,-7);
    slot(-27); slot(27);
    g.add(new T.Mesh(new T.ExtrudeGeometry(ears,{depth:2.5,bevelEnabled:false}).rotateX(-Math.PI/2).scale(.001,.001,.001),black));
    place(g,rounded(46,14,27,2,black),0,2.5,0);
    const label=printed(40,21,ctx=>{
        ctx.fillStyle='#f2f2f2'; ctx.fillRect(0,0,40,21);
        ctx.fillStyle='#111'; ctx.font='700 3.6px Inter, Arial, sans-serif'; ctx.fillText('DC-DC CONVERTER',2,5.5);
        ctx.font='500 2.6px Inter, Arial, sans-serif';
        ctx.fillText('Input: 12V/24V',2,10.5); ctx.fillText('Output: 5V 3A',2,14.5); ctx.fillText('2-USB',2,18.5);
    });
    if (label) place(g,label,0,16.55,0);
    const lead=(z0,color,x0,x1,r)=>{
        const path=new T.CatmullRomCurve3([[x0,9,z0],[x1,9,z0*1.4],[x1+Math.sign(x1)*6,4,z0*1.6]].map(p=>new T.Vector3(...p.map(mm))));
        g.add(new T.Mesh(new T.TubeGeometry(path,10,mm(r),8),material(color,{roughness:.5})));
    };
    lead(-3,0xb3261e,-22,-32,1); lead(3,0x111111,-22,-32,1);
    for (const z of [-6,6]) {
        const path=new T.CatmullRomCurve3([[22,9,z],[26,11,z*1.3],[28,18,z*1.5]].map(p=>new T.Vector3(...p.map(mm))));
        g.add(new T.Mesh(new T.TubeGeometry(path,10,mm(1.8),8),black));
    }
    return g;
}

// ISO 4762 socket head cap screw, optionally with its hex nut. Local axes: head underside on y = 0, head up,
// shank down to y = -length. The shank and head are drawn 0.05 mm under nominal so they clear the
// tessellated bores (the checks fail any bought solid the model cuts).
function capScrew(d,length,headD,headH,nut,fit={}) {
    const g=new T.Group(), steel=material(0x9a9da3,{metalness:.55,roughness:.34});
    const cyl=(r,h,y,mat,seg=24)=>place(g,new T.Mesh(new T.CylinderGeometry(mm(r),mm(r),mm(h),seg),mat),0,y,0);
    const rh=Math.min(headD/2-.05,fit.head??9), rs=Math.min(d/2-.05,fit.shank??9);
    cyl(rh,headH,headH/2,steel);
    cyl(Math.min(d*.43,rh*.6),.12,headH+.04,material(0x0c0c0c,{roughness:.8}),6);   // hex socket
    cyl(rs,length,-length/2,steel,16);
    if (nut) cyl(nut.r??d*.97,nut.h,-nut.top-nut.h/2,material(0xa9abae,{metalness:.8,roughness:.4}),6);
    return g;
}

// Children are placed in viewer coordinates, whatever their parent's transform.
export function attacher(scene) {
    scene.updateMatrixWorld(true);
    return (parentName,label,object) => {
        let parent;
        scene.traverse(node => { if (!parent && node.name===parentName) parent=node; });
        if (!parent) return;
        const group=new T.Group();
        group.matrixAutoUpdate=false;
        group.matrix.copy(parent.matrixWorld).invert();
        object.userData.label=label;
        object.userData.bought=true;
        group.add(object);
        parent.add(group);
    };
}
// Puts a part at (x, y, z) mm with its local x, y and z axes along the given world directions.
export function pose(object,[x,y,z],xAxis,yAxis,zAxis) {
    object.position.set(mm(x),mm(y),mm(z));
    object.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(...[xAxis,yAxis,zAxis].map(v=>new T.Vector3(...v))));
    return object;
}

export const OMNIBOT_BOLTS={
    // Ø10 counterbore over a Ø5 blind bore (floor 96 and 84 mm): the three tips and the six panel junctions.
    corner:[[0,-208,'battery_side'],[-180.1,104,'screen_side'],[180.1,104,'bearing_side'],[-102.2,-70.6,'battery_side'],[102.2,-70.6,'battery_side'],
        [-112.3,-53.2,'screen_side'],[112.3,-53.2,'bearing_side'],[-10.15,123.55,'screen_side'],[10.1,123.6,'bearing_side']],
    // Ø6.5 counterbore (floor 97.5) over a Ø3.7 bore through the screen panel and its plate (underside 86).
    screen:[[-49,-21.3,'screen_side'],[-147.3,35.5,'screen_side'],[-5.8,53.1,'screen_side'],[-104.3,109.9,'screen_side']],
    // Ø6 counterbore (floor 131.4) over a Ø3.3 bore through the turret gear (underside 85).
    turret:[[92,17.1,'bearing_side'],[56,53.1,'bearing_side'],[128,53.1,'bearing_side'],[92,89.1,'bearing_side']],
};
// The eight Ø3.1 holes in the electronics plate under the lid (mm, viewer axes) and the panel each stands over: Ø6 bosses, top 16 mm
// (13 at the two by the turret), over bores that open into a Ø6 recess from 8 mm down to the panel's floor at 5 mm (3.7 at the turret).
export const OMNIBOT_LID_HOLES=[[-63.55,-64.87,'battery_side'],[-21.04,-41.87,'battery_side'],[-63.53,-41.85,'battery_side'],[70.3,39.26,'bearing_side'],
    [60.06,57.03,'bearing_side'],[21.97,43.81,'bearing_side'],[-20.49,43.81,'screen_side'],[21.96,66.81,'bearing_side']];
// The bottom plate is bolted up into each panel's floor from below, two bolts a panel: at r 50 a Ø7.7 counterbore
// (from the underside at -5 up to about -2.25) over a Ø5 bore through plate and floor into a pocket over the floor
// (top 5), an M4 button head and its nut; at r 35 a Ø5.4 counterbore over a Ø3.2 bore up through a boss (top 10), an M3 and its nut.
export const OMNIBOT_PLATE_BOLTS={
    m4:[[0,-50,'battery_side'],[43.3,25,'bearing_side'],[-43.3,25,'screen_side']],
    m3:[[0,-35,'battery_side'],[30.31,17.5,'bearing_side'],[-30.31,17.5,'screen_side']]};
// The turret's drive pinion (top 130.4) sits on the servo's horn (top 120.4): four Ø3.1 holes straight through it onto
// the horn, and a Ø7.3 well over the horn's centre screw.
export const OMNIBOT_PINION={screws:[[53.51,.3],[56.07,-9.31],[63.03,2.83],[65.66,-6.73]],centre:[59.58,-3.21]};
// The Ø6 lid hole (lid 103 down to 90 mm) where the single red lead ran; the lead uses the large opening, so the hole is filled.
export const OMNIBOT_RED_LEAD_HOLE=[27.5,-118.7];
// The three wheels (cad/models/2026-12-04/omnibot/joints.json, in mm), each with the panel its motor wall belongs to.
export const OMNIBOT_WHEELS=[
    {part:'Omni_wheel_better',panel:'battery_side',origin:[0,22.5,-228.33],axis:[0,0,1]},
    {part:'Omni_wheel_better_1',panel:'bearing_side',origin:[197.32,22.5,113.92],axis:[-.866025,0,-.5]},
    {part:'Omni_wheel_better_2',panel:'screen_side',origin:[-197.32,22.5,113.92],axis:[.866025,0,-.5]}];
const bought=o=>{ for (; o; o=o.parent) if (o.userData.bought) return true; return false; };
// The fits below cast thousands of short rays (8–30 mm) at the printed body. three.js tests every
// triangle of a mesh for each ray; this gives each big mesh a grid of its triangles for the length of
// the fit, so a ray tests only those in the cells its span crosses. Same triangles, same hits.
function gridRays(scene) {
    const swapped=[], inverse=new T.Matrix4(), local=new T.Ray(), end=new T.Vector3(), hit=new T.Vector3();
    const a=new T.Vector3(), b=new T.Vector3(), c=new T.Vector3();
    scene.traverse(mesh => {
        const g=mesh.isMesh && mesh.geometry, at=g?.attributes.position, index=g?.index;
        const count=g ? (index ? index.count : at.count) : 0;
        if (count<1500) return;
        g.computeBoundingBox();
        const box=g.boundingBox, size=box.getSize(new T.Vector3()), cell=Math.max(size.x,size.y,size.z)/64 || 1;
        const n=[0,1,2].map(k => Math.max(1,Math.ceil(size.getComponent(k)/cell)));
        const vertex=i => index ? index.getX(i) : i, cells=new Map();
        const slot=(v,k) => Math.min(n[k]-1,Math.max(0,Math.floor((v-box.min.getComponent(k))/cell)));
        for (let t=0;t<count;t+=3) {
            a.fromBufferAttribute(at,vertex(t)); b.fromBufferAttribute(at,vertex(t+1)); c.fromBufferAttribute(at,vertex(t+2));
            const lo=[0,1,2].map(k=>slot(Math.min(a.getComponent(k),b.getComponent(k),c.getComponent(k)),k));
            const hi=[0,1,2].map(k=>slot(Math.max(a.getComponent(k),b.getComponent(k),c.getComponent(k)),k));
            for (let i=lo[0];i<=hi[0];i++) for (let j=lo[1];j<=hi[1];j++) for (let k=lo[2];k<=hi[2];k++) {
                const key=i+n[0]*(j+n[1]*k);
                (cells.get(key) ?? cells.set(key,[]).get(key)).push(t);
            }
        }
        const seen=new Uint32Array(count/3|0); let stamp=0;
        const original=mesh.raycast;
        mesh.raycast=function(raycaster,intersects) {
            if (!isFinite(raycaster.far)) return original.call(this,raycaster,intersects);
            inverse.copy(this.matrixWorld).invert();
            local.copy(raycaster.ray).applyMatrix4(inverse);
            end.copy(raycaster.ray.origin).addScaledVector(raycaster.ray.direction,raycaster.far).applyMatrix4(inverse);
            const lo=[0,1,2].map(k=>slot(Math.min(local.origin.getComponent(k),end.getComponent(k)),k));
            const hi=[0,1,2].map(k=>slot(Math.max(local.origin.getComponent(k),end.getComponent(k)),k));
            const material=Array.isArray(this.material) ? this.material[0] : this.material, side=material.side;
            stamp++;
            for (let i=lo[0];i<=hi[0];i++) for (let j=lo[1];j<=hi[1];j++) for (let k=lo[2];k<=hi[2];k++) {
                for (const t of cells.get(i+n[0]*(j+n[1]*k)) || []) {
                    if (seen[t/3]===stamp) continue;
                    seen[t/3]=stamp;
                    a.fromBufferAttribute(at,vertex(t)); b.fromBufferAttribute(at,vertex(t+1)); c.fromBufferAttribute(at,vertex(t+2));
                    const point=side===T.BackSide ? local.intersectTriangle(c,b,a,true,hit) : local.intersectTriangle(a,b,c,side===T.FrontSide,hit);
                    if (!point) continue;
                    const world=point.clone().applyMatrix4(this.matrixWorld), distance=raycaster.ray.origin.distanceTo(world);
                    if (distance<raycaster.near || distance>raycaster.far) continue;
                    intersects.push({distance,point:world,object:this});
                }
            }
        };
        swapped.push([mesh,original]);
    });
    return () => { for (const [mesh,original] of swapped) mesh.raycast=original; };
}
export function fitOmnibotParts(scene) {
    scene.updateMatrixWorld(true);
    const restoreRays=gridRays(scene);
    try { fitOmnibot(scene); } finally { restoreRays(); }
}
function fitOmnibot(scene) {
    const attach=attacher(scene);
    // The battery pocket runs at 32° (along 100.6, 63.2 in x, z).
    const along=new T.Vector3(100.6,0,63.2).normalize(), across=new T.Vector3(0,1,0).cross(along);

    // Battery: over the 118 × 44 mm pocket, resting on the 103 mm top at both ends, lead toward the open end.
    const batteryBase=new T.Vector3(-26.4,124.3,-71.6).addScaledVector(across,22.25);
    attach('battery_side','goBILDA 12V battery',pose(goBildaBattery(),batteryBase.toArray(),
        along.clone().negate().toArray(),across.clone().negate().toArray(),[0,1,0]));

    // Breaker: flat on the battery side's top behind the battery, long side across the robot.
    attach('battery_side','20A circuit breaker',pose(breaker20A(),[15.5,103.2,-150],[0,0,-1],[0,1,0],[1,0,0]));

    // Touchscreen: a lit panel on the screen board (top face 93 mm), seen through the window.
    const screen=box(118,.4,84,0x0d1418,{emissive:0x5fb3d4,emissiveIntensity:.85,roughness:.2});
    screen.position.set(mm(-76.2),mm(93.4),mm(44));
    screen.rotation.y=Math.atan2(65,112.6);
    attach('screen_placement','Touchscreen',screen);

    // Camera: a Logitech C920 (its own model, cad/c920-mesh.js) standing on the turret gear (hub top 135.5 mm out to
    // r 27, centre 92, 53) on its clip's foot, looking out from the robot. The foot runs 35 mm under the body's centre
    // and 3 to 66 mm behind its front; the foot's middle sits over the hub.
    const centre=new T.Vector3(mm(92),0,mm(53)), out=new T.Vector3(.866,0,.5);
    const camera=c920();
    camera.position.copy(centre).addScaledVector(out,mm(34)).setY(mm(135.5+35.3+.7));
    camera.rotation.y=Math.atan2(out.x,out.z)+Math.PI;   // its front (-z) along out
    attach('bearing_side','USB camera',camera);

    // Bolts in the top body's holes, sized from the holes as raycast from the STEP body (mm, viewer axes; see
    // OMNIBOT_BOLTS). Each head sits on its counterbore floor and each shank down the bore, under the clearance measured
    // there (the light mesh decimates the bores), with a nut under the panel where the bore runs through. The Ø6 lid hole
    // at (-6.7, -168.5) lies under the breaker's base, so it stays open; the body itself is untouched.
    // shortcut: the light mesh (software rendering) decimates the bores to a quarter of the triangles, too coarse to seat a
    // shank in, so it keeps its holes open; telling the two apart by triangle count, upgrade when the loader says which it read.
    let triangles=0;
    const count=o => { if (o.userData.bought) return; if (o.isMesh) triangles+=(o.geometry.index?.count ?? o.geometry.attributes.position.count)/3; o.children.forEach(count); };
    count(scene.getObjectByName('battery_side'));
    const panels=[]; scene.traverse(o => { if (!o.isMesh) return;
        for (let n=o; n; n=n.parent) if (/^(battery_side|screen_side|screen_placement|bearing_side)$/.test(n.name)) { panels.push(o); return; } });
    const ray=new T.Raycaster();
    const room=(x,y,z,far,list=panels)=>{ let least=far; for (let a=0;a<16;a++) {
        ray.set(new T.Vector3(mm(x),mm(y),mm(z)),new T.Vector3(Math.cos(a*Math.PI/8),0,Math.sin(a*Math.PI/8))); ray.far=mm(far);
        const hit=ray.intersectObjects(list,false)[0]; if (hit) least=Math.min(least,hit.distance*1000); }
        return least; };
    if (triangles>2000) for (const [seat,d,len,head,nut,list] of [
        [96,4,10,[7,4],null,OMNIBOT_BOLTS.corner],
        [97.5,3,14,[5.3,3],{top:11.5,h:2.4},OMNIBOT_BOLTS.screen],
        [131.39,3,50,[5.3,3],{top:46.39,h:2.4},OMNIBOT_BOLTS.turret]])
        list.forEach(([x,z,part],i)=>{
            const fit={head:room(x,seat+1,z,8)-.1,shank:Math.min(...[1.5,len/2,len-1.5].map(down=>room(x,seat-down,z,8)))-.1};
            // The head rests on the highest point of the counterbore floor under it (flat on the STEP body, uneven on the light mesh).
            let rest=seat, ring=(Math.min(d/2,fit.shank)+Math.min(head[0]/2,fit.head))/2;
            for (let k=0;k<8;k++) {
                ray.set(new T.Vector3(mm(x+ring*Math.cos(k*Math.PI/4)),mm(seat+1.5),mm(z+ring*Math.sin(k*Math.PI/4))),new T.Vector3(0,-1,0)); ray.far=mm(4);
                const hit=ray.intersectObjects(panels,false)[0]; if (hit) rest=Math.max(rest,hit.point.y*1000);
            }
            attach(part,'M'+d+' x '+len+' bolt '+(i+1),pose(capScrew(d,len,...head,nut,fit),[x,rest,z],[1,0,0],[0,1,0],[0,0,1]));
        });

    // The plate's eight holes (OMNIBOT_LID_HOLES). Nothing in the model lies over them (the Pi's footprint holds none), so each takes
    // the longest standard M2.5 screw (6 to 12) that stops a millimetre short of the floor, head on the boss, shank down the bore under the
    // clearance measured there; no nut, the bore is blind.
    const plate=[]; scene.traverse(o => { if (!o.isMesh || bought(o)) return;
        for (let n=o; n; n=n.parent) if (n.name==='COMPOUND_1') { plate.push(o); return; } });
    plate.push(...panels);
    if (triangles>2000) OMNIBOT_LID_HOLES.forEach(([x,z,part],i)=>{
        let rest=-1e9;
        for (let k=0;k<8;k++) { ray.set(new T.Vector3(mm(x+2.2*Math.cos(k*Math.PI/4)),mm(22),mm(z+2.2*Math.sin(k*Math.PI/4))),new T.Vector3(0,-1,0)); ray.far=mm(12);
            const hit=ray.intersectObjects(plate,false)[0]; if (hit) rest=Math.max(rest,hit.point.y*1000); }
        const fit={head:room(x,rest+1,z,8,plate)-.1,shank:Math.min(...[2,5,8].map(down=>room(x,rest-down,z,8,plate)))-.1};
        ray.set(new T.Vector3(mm(x),mm(22),mm(z)),new T.Vector3(0,-1,0)); ray.far=mm(30);
        const floor=22-ray.intersectObjects(plate,false)[0].distance*1000, len=[12,10,8,6].find(l=>rest-l>=floor+1) ?? 6;
        attach(part,'M2.5 x '+len+' plate screw '+(i+1),pose(capScrew(2.5,len,4.5,2.5,null,fit),[x,rest,z],[1,0,0],[0,1,0],[0,0,1]));
    });

    // The first surface a ring of eight vertical rays meets (mm): the lowest going up, the highest going down.
    const ringHit=(x,y,z,r,dir,far,list)=>{ let best=null;
        for (let k=0;k<8;k++) { ray.set(new T.Vector3(mm(x+r*Math.cos(k*Math.PI/4)),mm(y),mm(z+r*Math.sin(k*Math.PI/4))),new T.Vector3(0,dir,0)); ray.far=mm(far);
            const hit=ray.intersectObjects(list,false)[0]; if (hit) best=best===null ? hit.point.y*1000 : (dir>0 ? Math.min : Math.max)(best,hit.point.y*1000); }
        return best; };
    // Plate bolts (OMNIBOT_PLATE_BOLTS), head up in the counterbore from below, the nut on the floor or boss over it.
    if (triangles>2000) for (const [list,d,len,head,ring,above] of [[OMNIBOT_PLATE_BOLTS.m4,4,12,[7.6,2.2],3.2,9],[OMNIBOT_PLATE_BOLTS.m3,3,16,[5.5,2.2],2.4,12]]) {
        const group={};
        for (const [x,z,part] of list) {
            const seat=ringHit(x,-10,z,ring,1,8,plate), floor=ringHit(x,above,z,ring,-1,6,plate);
            if (seat===null || floor===null) continue;
            const fit={head:room(x,seat-1,z,8,plate)-.1,shank:Math.min(...[seat+1,floor-1].map(y=>room(x,y,z,8,plate)))-.1};
            const bolt=pose(capScrew(d,len,...head,{top:floor-seat,h:d===4 ? 3.2 : 2.4,r:Math.min(d*.97,room(x,floor+1.5,z,8,plate)-.1)},fit),[x,seat,z],[1,0,0],[0,-1,0],[0,0,-1]);
            (group[part] ??= new T.Group()).add(bolt);
        }
        for (const [part,bolts] of Object.entries(group)) attach(part,'Plate bolts M'+d+' x '+len,bolts);
    }
    // The servo pinion's four M3 x 12 screws into the horn, and the horn's own M3 x 6 in the well over the spline.
    const servo=[]; scene.getObjectByName('servo_w_horn')?.traverse(o => { if (o.isMesh) servo.push(o); });
    if (triangles>2000 && servo.length) {
        const screws=new T.Group(), list=[...panels,...servo];
        for (const [x,z] of OMNIBOT_PINION.screws) {
            const top=ringHit(x,134,z,2.15,-1,6,panels);
            if (top===null) continue;
            const fit={head:room(x,top+1,z,8)-.1,shank:Math.min(...[1.5,5,9].map(down=>room(x,top-down,z,8)))-.1};
            screws.add(pose(capScrew(3,12,5.5,3,null,fit),[x,top,z],[1,0,0],[0,1,0],[0,0,1]));
        }
        if (screws.children.length) attach('bearing_side','Servo gear screws M3 x 12',screws);
        const [x,z]=OMNIBOT_PINION.centre, top=ringHit(x,129,z,2.2,-1,12,list);
        if (top!==null) attach('bearing_side','Servo horn screw M3 x 6',pose(capScrew(3,6,5.5,3,null,
            {head:room(x,top+1.5,z,8,list)-.1,shank:Math.min(...[1,3,5].map(down=>room(x,top-down,z,8,list)))-.1}),[x,top,z],[1,0,0],[0,1,0],[0,0,1]));
    }

    // Wheels and motor mounts (full mesh only, for the same reason as the bolts above). Each wheel has, in its own frame
    // (u across, v up, a along the axle toward the motor): Ø5.3 roller bores on two rings of seven (a -7.2 and -21.5, 89.4 and
    // 89.05 mm out), a Ø5.3 hole through each roller with a 2.25 mm gap to the pocket wall and a Ø6.4 blind hole 5 mm into the wall at
    // either end; four Ø2.9 hub holes at r 8 (Ø5.3 counterbore, floor a -11, through the hub flange to a 0); four Ø3.4 holes at r 30
    // (Ø6 counterbore floor a -21, a Ø6 nut recess floor a -4 from the inner face). Each motor wall has six Ø6 counterbores (floor a 19.23)
    // over Ø2.5 tapped holes down to a 34.5, at r 15.5 and 30 degrees + 60k.
    const motors=[]; scene.traverse(o => { if (!o.isMesh || bought(o)) return;
        for (let n=o; n; n=n.parent) if (/^ZGA37RG/.test(n.name)) { motors.push(o); return; } });
    const clear=(p,a,far,list)=>{ const u=new T.Vector3(1,0,0); if (Math.abs(a.x)>.9) u.set(0,1,0); u.cross(a).normalize();
        const w=a.clone().cross(u); let least=far;
        for (let k=0;k<16;k++) { ray.set(p.clone().multiplyScalar(.001),u.clone().multiplyScalar(Math.cos(k*Math.PI/8)).addScaledVector(w,Math.sin(k*Math.PI/8))); ray.far=mm(far);
            const hit=ray.intersectObjects(list,false)[0]; if (hit) least=Math.min(least,hit.distance*1000); }
        return least; };
    // The counterbore floor under a head, the highest point on a ring between shank and head (null where there is none).
    const floorUnder=(p,out,ringR,list)=>{ const u=new T.Vector3(1,0,0); if (Math.abs(out.x)>.9) u.set(0,1,0); u.cross(out).normalize();
        const w=out.clone().cross(u); let best=null;
        for (let k=0;k<8;k++) { const o=p.clone().addScaledVector(out,1.5).addScaledVector(u,ringR*Math.cos(k*Math.PI/4)).addScaledVector(w,ringR*Math.sin(k*Math.PI/4));
            ray.set(o.multiplyScalar(.001),out.clone().negate()); ray.far=mm(5);
            const hit=ray.intersectObjects(list,false)[0]; if (hit && (best===null || hit.distance*1000<best)) best=hit.distance*1000; }
        return best===null ? null : p.clone().addScaledVector(out,1.5-best); };
    if (triangles>2000) for (const w of OMNIBOT_WHEELS) {
        const a=new T.Vector3(...w.axis).normalize(), u=new T.Vector3(0,1,0).cross(a).normalize(), v=a.clone().cross(u);
        const at=(x,y,z)=>new T.Vector3(...w.origin).addScaledVector(u,x).addScaledVector(v,y).addScaledVector(a,z);
        const out=a.clone().negate(), wheel=[];
        for (const name of [w.part,w.part.replace('Omni_wheel_better','hub')]) scene.getObjectByName(name)?.traverse(o => { if (o.isMesh && !bought(o)) wheel.push(o); });
        // Hub screws and wheel bolts: head on the counterbore floor, nut where the bore runs through.
        for (const [label,d,len,head,nut,r,floor] of [
            ['Hub screws M2.5 x 14',2.5,14,[4.5,2.5],{top:11,h:2},8,-11],
            ['Wheel bolts M3 x 20',3,20,[5.5,3],{top:17,h:2.4},30,-21]]) {
            const group=new T.Group();
            for (let k=0;k<4;k++) {
                const c=at(r*Math.cos(k*Math.PI/2),r*Math.sin(k*Math.PI/2),floor);
                const rest=floorUnder(c,out,(d/2+head[0]/2)/2,wheel);
                if (!rest) continue;
                const fit={head:clear(rest.clone().addScaledVector(out,1),a,8,wheel)-.1,
                    shank:Math.min(...[1.5,len/2,len-1.5].map(down=>clear(rest.clone().addScaledVector(out,-down),a,8,wheel)))-.1,
                    };
                const room=clear(rest.clone().addScaledVector(out,-(nut.top+nut.h/2)),a,8,wheel)-.1;
                group.add(pose(capScrew(d,len,...head,{...nut,r:Math.min(d*.97,room)},fit),rest.toArray(),u.toArray(),out.toArray(),new T.Vector3().crossVectors(u,out).toArray()));
            }
            if (group.children.length) attach(w.part,label,group);
        }
        // Roller axles: a Ø5 pin through every roller, its ends in the pocket walls' blind holes, a shim in each gap. Along a roller's
        // axis (from its centre, mm): the pocket faces, the blind-hole floors and the roller's own ends at +-12.85 differ between the
        // inner ring (A, 30 mm pocket) and the outer ring (B, 27.8 mm pocket, its holes stepped): a B pin spans the pocket and rests on the faces.
        const axles=new T.Group(), steel=material(0xa4a7ad,{metalness:.55,roughness:.3}), washer=material(0xc2b48c,{metalness:.5,roughness:.4});
        const rod=(lo,hi,r)=>({length:hi-lo,mid:(lo+hi)/2,geometry:new T.CylinderGeometry(mm(r),mm(r),mm(hi-lo),r>3?24:16)});
        for (const [first,R,z,pin,shims] of [[90,89.4,-7.2,[-19.95,19.75],[[-14.9,-13],[13,14.7]]],
            [90-180/7-.714,89.05,-21.5,[-13.6,13.8],[[-13.6,-12.95],[12.95,13.8]]]]) {
            const parts=[rod(...pin,2.45),...shims.map(s=>rod(...s,4))];
            for (let k=0;k<7;k++) {
                const t=(first+k*360/7)*Math.PI/180, tangent=u.clone().multiplyScalar(-Math.sin(t)).addScaledVector(v,Math.cos(t));
                const group=pose(new T.Group(),at(R*Math.cos(t),R*Math.sin(t),z).toArray(),a.toArray(),tangent.toArray(),new T.Vector3().crossVectors(a,tangent).toArray());
                parts.forEach(({geometry,mid},i) => place(group,new T.Mesh(geometry,i ? washer : steel),0,mid,0));
                axles.add(group);
            }
        }
        attach(w.part,'Roller axle pins M5 x 40',axles);
        // Motor mount: six M3 x 14 screws on the wall's counterbores, down the tapped holes into the gearbox face.
        const screws=new T.Group(), list=[...panels,...motors];
        for (let k=0;k<6;k++) {
            const t=(30+60*k)*Math.PI/180, c=at(15.5*Math.cos(t),15.5*Math.sin(t),19.23);
            const rest=floorUnder(c,out,(1.25+2.75)/2,list);
            if (!rest) continue;
            const fit={head:clear(rest.clone().addScaledVector(out,1),a,8,list)-.1,
                shank:Math.min(...[1.5,7,12.5].map(down=>clear(rest.clone().addScaledVector(out,-down),a,8,list)))-.1};
            screws.add(pose(capScrew(3,14,5.5,3,null,fit),rest.toArray(),u.toArray(),out.toArray(),new T.Vector3().crossVectors(u,out).toArray()));
        }
        if (screws.children.length) attach(w.panel,'Motor mount screws M3 x 14',screws);
    }

    // Fill the red lead's hole flush, in the lid's own material, as part of the body (not a bought part).
    const [hx,hz]=OMNIBOT_RED_LEAD_HOLE;
    ray.set(new T.Vector3(mm(hx+4.5),mm(110),mm(hz)),new T.Vector3(0,-1,0)); ray.far=mm(20);
    const lidFace=ray.intersectObjects(panels,false)[0];
    if (lidFace) {
        const plug=new T.Mesh(new T.CylinderGeometry(mm(3.1),mm(3.1),mm(13),32),lidFace.object.material);
        plug.position.set(mm(hx),mm(96.5),mm(hz));
        attach('battery_side','Lid',plug);
        plug.userData.bought=false;
    }

    // USB socket: under the 15 × 6 mm slot (the slot is 13 mm deep, so its cap can't fold open on top; left off) beside the battery pocket (panel underside 90 mm), along the pocket.
    const z=new T.Vector3().crossVectors(along,new T.Vector3(0,1,0));
    attach('battery_side','USB socket',pose(usbSocket(1,false),[-45.5,89,-39.5],along.toArray(),[0,1,0],z.toArray()));
}

export function fitKiwiV1Parts(scene) {
    const attach=attacher(scene);
    // Battery: lying along the box's left rim (top 60 mm), label out to the left, lead toward the front.
    attach('Base','goBILDA 12V battery',pose(goBildaBattery(),[-97,60.2,7.2],[0,0,1],[0,1,0],[-1,0,0]));

    // Touchscreen: set into the window over the Pi (its lips run x -62..62.5, z -53..25), top flush with the 60 mm rim.
    const screen=box(122,4,76,0x0d1418,{emissive:0x5fb3d4,emissiveIntensity:.7,roughness:.15});
    screen.position.set(mm(.25),mm(58-.2),mm(-14));
    attach('Base','Touchscreen',screen);

    // Breaker: on the upright plate's +z face (z -61.5; the box wall is behind the other face), long side across,
    // its screws in the plate's two holes at (-28.8, 72.5) and (28.8, 98.5).
    attach('Swith_base_v1','20A circuit breaker',pose(breaker20A(),[0,85.5,-61.45],[0,1,0],[0,0,1],[1,0,0]));

    // USB socket: up through the box top's slot (x 76..100, z 26..36), flange under the 7.5 mm lid, port flush with 60 mm.
    attach('Base','USB socket',pose(usbSocket(7.5),[88,52.5,31],[1,0,0],[0,1,0],[0,0,1]));

    // Converter: ears on the Usbholder plate (top -17.5 mm), USB cables toward the socket side.
    attach('Usbholder','DC-DC converter 5V 3A',pose(dcConverter(),[90.5,-17.5,3],[1,0,0],[0,1,0],[0,0,1]));

}

// Kiwi V2's power switch: a KCD1-5-style round rocker (SPST, two 4.8 mm quick-connect tabs) snapped
// into the round pocket in the battery holder's rear wall above the Control Hub. Measured on the
// CAD: Ø18.6 mm through the 3.16 mm wall (centre x 43.03, y 88.11 mm, face z 18.64, back z 21.80),
// with a keyway opening toward +x. The body is the pocket's diameter, the flange lies on the face.
// Local axes: flange's back (the panel face) on y = 0, rocker toward +y, tabs toward -y, x across,
// the two tabs apart along z. Placed with y along world -z (out of the rear) and z along world +y.
export const KIWI_V2_SWITCH={at:[43.03,88.11,18.64],wall:3.16,radius:9.3,flange:11.5,rim:1.8,depth:20,
    tab:8.5,pitch:10,crimpFrom:21.2,crimpLength:17.5};
// Where each terminal's lead leaves its crimp (world mm, heading +z): 0 the lower tab (battery in), 1 the upper (out).
export const kiwiSwitchLead=i=>{
    const {at,pitch,crimpFrom,crimpLength}=KIWI_V2_SWITCH;
    return [at[0],at[1]+(i?pitch/2:-pitch/2),at[2]+crimpFrom+crimpLength];
};
function powerSwitch() {
    const {radius:R,flange:F,rim,depth,tab,pitch,crimpFrom,crimpLength}=KIWI_V2_SWITCH;
    const g=new T.Group();
    const black=material(0x141414,{roughness:.82,side:T.DoubleSide}), key=material(0x0d0d0d,{roughness:.5,side:T.DoubleSide});
    const tin=material(0xc7c7c2,{metalness:.85,roughness:.3});
    const lathe=(points,mat)=>new T.Mesh(new T.LatheGeometry(points.map(([r,y])=>new T.Vector2(mm(r),mm(y))),64),mat);
    // The body is a plain cylinder the pocket's size, a turned cap closes its base, and the flange
    // with its bezel is turned with the edges eased, its back flat on y = 0.
    const cylinder=new T.Mesh(new T.CylinderGeometry(mm(R),mm(R),mm(depth-.5),64).translate(0,-mm((depth-.5)/2),0),black);
    cylinder.userData.switchBody={radius:R,depth,flange:F};
    g.add(cylinder,lathe([[0,-depth],[R-.5,-depth],[R,-depth+.5],[0,-depth+.5]],black),
        lathe([[0,0],[F-.5,0],[F,.5],[F,rim-.5],[F-.5,rim],[R-.6,rim],[R-1,rim+.4],[R-1.4,rim+.4],[R-1.4,rim-1.7],[0,rim-1.7]],black));
    // Two snap latches on opposite sides, riding the pocket wall and catching behind the panel.
    const profile=new T.Shape(); const lip=KIWI_V2_SWITCH.wall+.3;
    [[R-.6,-9.5],[R,-9.5],[R+.8,-lip-1.2],[R+.8,-lip],[R-.6,-lip]].forEach(([x,y],i)=>i ? profile.lineTo(mm(x),mm(y)) : profile.moveTo(mm(x),mm(y)));
    const latch=new T.ExtrudeGeometry(profile,{depth:mm(5.5),bevelEnabled:false}).translate(0,0,-mm(2.75));
    g.add(new T.Mesh(latch,black),new T.Mesh(latch.clone().rotateY(Math.PI),black));
    // The terminal block on the base, then each tab, its insulated female crimp and the lead's start.
    for (const k of [-1,1]) {
        const z=k*pitch/2;
        place(g,rounded(7.4,2,3.2,.8,black),0,-depth-2,z);
        place(g,box(4.8,tab+3,.5,0x000000),0,-depth-tab/2+1.5,z).material=tin;
        const crimp=new T.Group();
        const clear=material(0xdfe6ea,{transparent:true,opacity:.42,roughness:.25,side:T.DoubleSide,depthWrite:false});
        place(crimp,rounded(6.8,crimpLength-6,2.8,1.1,clear),0,0,0);          // the receptacle's insulating sleeve
        place(crimp,box(5.4,tab+1,1.3,0x000000),0,(tab+1)/2+.8,0).material=tin; // its tinned socket inside
        place(crimp,new T.Mesh(new T.CylinderGeometry(mm(1.9),mm(1.9),mm(6),20),clear),0,crimpLength-3,0);
        place(crimp,new T.Mesh(new T.CylinderGeometry(mm(1.35),mm(1.35),mm(6.4),16),tin),0,crimpLength-3.2,0); // the barrel gripping the wire
        crimp.rotation.x=Math.PI; // run toward -y
        crimp.position.set(0,-mm(crimpFrom),mm(z));
        g.add(crimp);
        const mark=new T.Object3D(); // where the lead leaves this crimp (the checks find the terminals by it)
        mark.position.set(0,-mm(crimpFrom+crimpLength),mm(z)); mark.userData.switchLead=k>0 ? 1 : 0;
        g.add(mark);
    }
    // The rocker: a domed round cap tilted down toward its I side, proud of the bezel, marked O and I.
    const rocker=new T.Group();
    rocker.position.y=mm(rim+.3); rocker.rotation.x=.14;
    rocker.add(lathe([[0,-.8],[7.5,-.8],[7.7,0],[7.7,2.2],[7.2,2.9],[6.6,3.2],[0,3.2]],key));
    const marks=printed(14,14,ctx=>{
        ctx.fillStyle='#ececec'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.font='700 4.6px Inter, Arial, sans-serif';
        ctx.fillText('I',7,3.6);
        ctx.lineWidth=.7; ctx.strokeStyle='#ececec'; ctx.beginPath(); ctx.arc(7,10.4,1.7,0,Math.PI*2); ctx.stroke();
    });
    if (marks) { marks.rotation.y=Math.PI; marks.position.y=mm(3.25); rocker.add(marks); }
    g.add(rocker);
    return g;
}

// REV 12V Slim Robot Battery (REV-31-1302): 113.5 × 90.5 × 23 mm per REV's spec sheet. Ten sub-C style
// cells, five side by side across the length and two end to end across the width, in glossy black
// shrink wrap that sinks between the cells; a black label with REV ROBOTICS on the top face; the leads
// leave the +x end through a rubber boot near the corner (the wiring builds the leads, fuse and XT30).
// Local axes: bottom on y = 0, length along x, width along z, label up (+y), boot on the +x end.
function slimBattery() {
    const g=new T.Group();
    const L=113.5, H=23, W=90.5, b=1.4, pitch=L/5, wrap=material(0x2c323c,{roughness:.14,metalness:.15});   // glossy blue-grey wrap, so it reads in the holder's top windows (the hub and the wall cover its faces)
    // The short ends are half-rounds the pack's own thickness; between them the wrap sinks between the cells.
    const r=H/2-b, cx=L/2-b-r, outline=[];
    for (let i=0;i<=60;i++) { const x=-cx+2*cx*i/60, f=Math.pow(Math.abs(((x+L/2)%pitch)-pitch/2)/(pitch/2),2.5); outline.push([x,H-b-1.7*f]); }
    for (let i=1;i<24;i++) { const a=Math.PI/2-Math.PI*i/24; outline.push([cx+r*Math.cos(a),H/2+r*Math.sin(a)]); }
    for (let i=60;i>=0;i--) { const x=-cx+2*cx*i/60, f=Math.pow(Math.abs(((x+L/2)%pitch)-pitch/2)/(pitch/2),2.5); outline.push([x,b+1.7*f]); }
    for (let i=1;i<24;i++) { const a=-Math.PI/2-Math.PI*i/24; outline.push([-cx+r*Math.cos(a),H/2+r*Math.sin(a)]); }
    const shape=new T.Shape();
    outline.forEach(([x,y],i)=>i ? shape.lineTo(x,y) : shape.moveTo(x,y));
    const body=new T.ExtrudeGeometry(shape,{depth:W-2*b,bevelEnabled:true,bevelThickness:b,bevelSize:b,bevelSegments:3,curveSegments:8})
        .translate(0,0,-(W-2*b)/2).scale(.001,.001,.001);
    const pack=new T.Mesh(body,wrap);
    // The checks cut a part by its bounding box; the rounded ends leave its corners empty, so the pack lists the boxes inside it (mm).
    pack.userData.checkBoxes=[[-45.2,1.2,-43.2,45.2,H-2.6,43.2],[-54.5,7,-43.2,-45.2,16,43.2],[45.2,7,-43.2,54.5,16,43.2]];
    g.add(pack);
    const label=printed(66,24,ctx=>{
        ctx.fillStyle='#ecebe6'; ctx.fillRect(0,0,66,24);              // the white spec label
        ctx.fillStyle='#d3222a'; ctx.fillRect(5,5,5,14);               // the red logo bar
        ctx.fillStyle='#141414'; ctx.textBaseline='middle';
        ctx.font='800 6.6px Inter, Arial, sans-serif'; ctx.fillText('REV ROBOTICS',13,9.5);
        ctx.font='600 3.2px Inter, Arial, sans-serif'; ctx.fillText('12V SLIM BATTERY  NiMH 3000mAh',13,17);
        ctx.fillText('REV-31-1302',13,21.2);
    });
    if (label) {
        place(g,label,0,H+.04,0);
        // The wrap is printed on both faces: the one out of the Kiwi V2's holder shows through its cutout.
        place(g,label.clone(),0,-.04,0).rotation.x=Math.PI;
    }
    const boot=new T.Mesh(new T.CylinderGeometry(mm(3.4),mm(3.4),mm(9),20).rotateZ(Math.PI/2),material(0x0e0e0f,{roughness:.85}));
    boot.scale.z=.7;
    place(g,boot,L/2+2.5,11.8,-41.05);
    return g;
}

export function fitKiwiV2Parts(scene) {
    const {at}=KIWI_V2_SWITCH, attach=attacher(scene);
    // The slim battery replaces the CAD's own pack (same place in the holder, lead stub and all).
    scene.traverse(n=>{ if (n.name==='REV-31-1302') n.clear(); });
    attach('Battery_Holder','REV 12V slim battery (REV-31-1302)',pose(slimBattery(),[-.35,19.45,22.2],[1,0,0],[0,0,1],[0,-1,0]));
    attach('Battery_Holder','Power switch (KCD1-5 rocker)',pose(powerSwitch(),at,[1,0,0],[0,0,-1],[0,1,0]));
}
