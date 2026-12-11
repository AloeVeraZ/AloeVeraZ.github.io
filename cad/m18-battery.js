import * as T from 'three';
import {rounded,attacher} from './bought-parts.js';
import {nylonIn} from './finish.js';

// The A301 chassis' battery (mecanum and swechanum share the panel and the box): a Milwaukee M18 on a
// dock adapter, on the pocketed electronics panel's upright, in the space the CAD keeps for it (the grey battery_placeholder_v12 box, which this hides).
// Parts are drawn in a Y-up frame (mm): the upright's battery face looks -x, up is +y, +z runs along
// the wall. The glb is Z-up, so that frame turned +90° about x lands in it: (x, y, z) -> (x, -z, y).
const mm=v=>v/1000;
const mat=(color,o={})=>new T.MeshStandardMaterial({color,roughness:.55,...o});
const BLACK=mat(0x151515,{roughness:.7}), SHELL=mat(0x1d1d1d,{roughness:.5}), RED=mat(0xc8201a,{roughness:.45});
const ALU=mat(0x9a9da3,{metalness:.85,roughness:.4}), GREY=mat(0x6a6d72,{roughness:.5});
const YELLOW=mat(0xe3b51c,{roughness:.5}), WHITE=mat(0xe6e6e6);

const at=(parent,mesh,x,y,z)=>{ mesh.position.set(mm(x),mm(y),mm(z)); parent.add(mesh); return mesh; };
const box=(w,h,d,m)=>new T.Mesh(new T.BoxGeometry(mm(w),mm(h),mm(d)),m);
// A polygon in the x-y plane pushed d deep, centred on z = 0.
const prism=(points,d,m)=>{
    const s=new T.Shape(points.map(([x,y])=>new T.Vector2(mm(x),mm(y))));
    return new T.Mesh(new T.ExtrudeGeometry(s,{depth:mm(d),bevelEnabled:false}).translate(0,0,-mm(d/2)),m);
};
const tube=(points,r,m)=>new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p.map(mm)))),8,mm(r),10),m);
// Local x, y, z axes along the given world directions (right-handed).
const axes=(o,x,y,z)=>{ o.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(...[x,y,z].map(v=>new T.Vector3(...v)))); return o; };

// Milwaukee M18 REDLITHIUM CP2.0 (48-11-1820): 4.66 × 3.12 × 2.15 in = 118.4 × 79.2 × 54.6 mm,
// 0.95 lb, per Milwaukee's product data. The split between cell pod, rail tower and shoulder is
// estimated from product photos. Local axes: base on y = 0, length along x (gauge end at +x),
// width along z, rail tower up (+y).
export const M18_CP2={length:118.4,width:79.2,height:54.6};
function m18Battery() {
    const g=new T.Group(), {length:L,width:W,height:H}=M18_CP2, l=L/2;
    at(g,rounded(L,22,W,7,SHELL),0,0,0);                         // the cell pod
    at(g,rounded(L-2,3,W,7,BLACK),0,22,0);                        // the seam band round it
    at(g,rounded(L-4,8,W-4,6,SHELL),0,25,0);                      // upper housing
    // Shoulder at the gauge end, its face sloping back from the bottom.
    at(g,prism([[l-38,33],[l-2,33],[l-2,36],[l-10,H-4],[l-38,H-4]],W-12,SHELL),0,0,0);
    for (let i=0;i<4;i++) at(g,box(.8,2.4,6,GREY),l-4.5-i*1.6,38+i*2,-12+i*6.5).rotation.z=.75; // gauge segments
    at(g,box(.8,5,5,GREY),l-9,44,18).rotation.z=.75;                                           // gauge button
    // Red release tabs, one each side of the shoulder.
    for (const k of [-1,1]) at(g,prism([[l-34,30],[l-12,30],[l-18,H-6],[l-34,H-6]],5,RED),0,0,k*(W/2-8.5));
    // Rail tower: neck, the rail lips over it, contact slots in its top.
    at(g,rounded(78,H-4-33,44,3,SHELL),-l+41,33,0);
    at(g,rounded(78,4,54,2,SHELL),-l+41,H-4,0);
    for (const z of [-12,-4,4,12]) at(g,box(18,.6,2.2,mat(0x050505)),-l+68,H+.05,z);
    return g;
}

// The M18 dock adapter on the upright, estimated from the photos (no published drawing found):
// 92 tall × 80 wide × 30 out from the wall, a red rail receiver on its outer face that takes the
// battery's tower, a red release at its top end, a rocker switch (KCD3-style, 21 × 15 mm bezel)
// on its front face, and the XT30 hanging under its bottom below the switch.
// Local axes: back on the wall at x = 0, outer face toward -x, up y from y = 0, front face +z.
export const ADAPTER={height:92,width:80,depth:30,seat:10}; // seat: how far the battery's tower runs in
function adapter() {
    const g=new T.Group(), {height:h,width:w,depth:d}=ADAPTER;
    // The dock in black SLS nylon, against the purple panel it stands on (Aloe).
    const body=rounded(h,d,w,4,nylonIn()); body.rotation.z=Math.PI/2; at(g,body,0,h/2,0);      // thickness along -x
    const receiver=rounded(h-10,4,58,3,RED); receiver.rotation.z=Math.PI/2; at(g,receiver,-d,h/2-5,0);
    at(g,box(4,14,50,RED),-d-2,h-6,0);                                                      // release at the top end
    // Rocker on the front face: bezel, the rocker tilted to O, the I and O marks raised on it.
    at(g,box(15,21,2,BLACK),-d/2,30,w/2+1);
    at(g,box(11,17,3,mat(0x0a0a0a,{roughness:.35})),-d/2,30,w/2+2.6).rotation.x=.12;
    at(g,box(1.4,4,.4,WHITE),-d/2,34.5,w/2+4.3);
    at(g,new T.Mesh(new T.TorusGeometry(mm(1.8),mm(.45),8,24),WHITE),-d/2,25.5,w/2+3.9);
    // XT30 (16 × 10 × 5.2 mm) hanging under the adapter below the switch, on a short red/black stub.
    for (const [dx,m] of [[-1.3,RED],[1.3,BLACK]]) g.add(tube([[-d/2+dx,.5,w/2-8],[-d/2+dx,-3.5,w/2-8]],1,m));
    at(g,box(10,16,5.2,YELLOW),-d/2,-11,w/2-8);
    // Where the battery lead leaves the XT30 heading down: wiring/a301.js starts its run here.
    at(g,new T.Object3D(),-d/2,-19,w/2-8).userData.m18Lead=true;
    return g;
}

// Hides the grey placeholder box and seats adapter and battery in its space, read from the CAD:
// the box stands 75 mm out from the upright's face (x max), 94 along it, 127 tall. Its node stays,
// so anything measuring it (the battery lead in wiring/a301.js) still finds it the same size.
export function fitM18Battery(scene) {
    const box=scene.getObjectByName('battery_placeholder_v12');
    if (!box) return;
    scene.updateMatrixWorld(true);
    // Measured in the glb's own Z-up frame, whatever the viewer has turned the scene to.
    const toCad=scene.matrixWorld.clone().invert();
    const b=new T.Box3().setFromObject(box).applyMatrix4(toCad), mmv=v=>v*1000;
    // The viewer batches every mesh, shown or not, so the box's mesh becomes a plain node that keeps
    // its geometry: nothing draws it, and Box3.setFromObject still measures it.
    const meshes=[]; box.traverse(o=>{ if (o.isMesh) meshes.push(o); });
    for (const mesh of meshes) {
        const ghost=new T.Object3D();
        ghost.name=mesh.name; ghost.geometry=mesh.geometry; ghost.matrix.copy(mesh.matrix); ghost.matrix.decompose(ghost.position,ghost.quaternion,ghost.scale);
        mesh.parent.add(ghost); mesh.removeFromParent();
    }
    const wall=mmv(b.max.x), out=mmv(b.max.x-b.min.x), up=mmv((b.min.z+b.max.z)/2), along=-mmv((b.min.y+b.max.y)/2);
    const g=new T.Group();
    at(g,adapter(),wall,up-ADAPTER.height/2,along);
    // The battery's tower runs into the adapter, so the pair stands as far out as the box.
    const base=wall-out;
    console.assert(Math.abs(wall-ADAPTER.depth+ADAPTER.seat-M18_CP2.height-base)<1.5,'adapter + battery should fill the placeholder');
    at(g,axes(m18Battery(),[0,1,0],[1,0,0],[0,0,-1]),base,up,along);
    g.rotation.x=Math.PI/2; g.updateMatrix();
    g.applyMatrix4(scene.matrixWorld);
    attacher(scene)(box.parent.name,'Milwaukee M18 battery on its adapter',g);
}
