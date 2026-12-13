// Star.step exports the front, center and battery cover in one COMPOUND.
// The mating faces share vertices. Separate by the two joint planes in
// Star's local coordinates, keeping the original holes, edges and normals.
import * as T from 'three';
import {mm, poseLead, usbLead} from './showcase.js';
import {rounded} from './bought-parts.js';

const ease = T.MathUtils.smootherstep;
function covers(body, star) {
    const src = body.geometry, indices = [[], [], []];
    const toStar = star.matrixWorld.clone().invert().multiply(body.matrixWorld);
    const pos = src.attributes.position;
    const points = Array.from({length: pos.count}, (_, i) =>
        new T.Vector3().fromBufferAttribute(pos,i).applyMatrix4(toStar).multiplyScalar(1000));
    const a = new T.Vector3(), b = new T.Vector3();
    for (let i = 0; i < src.index.count; i += 3) {
        const [j, k, l] = src.index.array.subarray(i, i + 3);
        const p = points[j], q = points[k], r = points[l];
        const low = Math.min(p.z,q.z,r.z), high = Math.max(p.z,q.z,r.z);
        // At each interface, the forward-facing triangles belong to
        // the part behind it. The opposite face belongs to the next part.
        const front = a.subVectors(q,p).cross(b.subVectors(r,p)).z > 0;
        const behind = z => high < z + .015 && (low < z - .015 || front);
        const layer = behind(-.85) ? 0 : behind(2.725) ? 1 : 2;
        indices[layer].push(j,k,l);
    }
    // Draw just the silhouette of each printed piece. Reuse the CAD buffers
    // and expand the back faces a couple of pixels in view space.
    const rim = new T.MeshBasicMaterial({color:0xcdbeff,side:T.BackSide,transparent:true,depthWrite:false,toneMapped:false});
    rim.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
            vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.);
            mvPosition.xyz += normalize(normalMatrix * normal) * (-mvPosition.z * .0024);
            gl_Position = projectionMatrix * mvPosition;`);
    };
    return indices.map((ids, i) => {
        const g = new T.BufferGeometry();
        for (const [name, attr] of Object.entries(src.attributes)) g.setAttribute(name,attr);
        g.setIndex(ids);
        const part = new T.Mesh(g,body.material);
        part.name = ['Battery cover','Center plate','Front shell'][i];
        part.position.copy(body.position); part.quaternion.copy(body.quaternion); part.scale.copy(body.scale);
        const outline = new T.Mesh(g,rim);
        outline.name = 'Printed edges';
        outline.userData.shell = true;
        outline.raycast = () => {};
        part.add(outline);
        return part;
    });
}

// Centers of the nine counterbores on the back face, in mm.
const holes = [[0.1,52.6],[12.7,43.5],[24.7,33.6],[20.8,18.7],[15.9,3.8],
    [-15.9,4.0],[-20.8,18.7],[-24.7,33.6],[-12.6,43.5]];
// A coarse, continuous helical thread narrowing to a point. The shank
// and the two flanks of each tooth share a single indexed surface.
const pitch = 1.05;
function tappingThread() {
    const vertices = [], indices = [], sides = 16;
    const profile = [[0,.56],[.3,.56],[.54,1],[.8,.56]];
    for (let i=0; i<=16*sides; ++i) {
        const angle = 2*Math.PI*i/sides;
        for (const [rise,radius] of profile) {
            const z = Math.max(.75,Math.min(16.25,-.45+pitch*(i/sides+rise)));
            const r = radius*Math.min(1,(16.25-z)/2.7);
            vertices.push(r*Math.cos(angle), r*Math.sin(angle), z);
        }
    }
    // The last flank of one turn joins the root of the next.
    const n = profile.length, turn = n*sides;
    for (let i=0; i<16*turn; i+=n) for (let j=0; j<n; ++j) {
        const a = i+j, b = j===n-1 ? i+turn : a+1;
        if (b+n<vertices.length/3) indices.push(a,a+n,b, b,a+n,b+n);
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    geometry.setIndex(indices); geometry.computeVertexNormals();
    return geometry;
}
function fasteners() {
    const steel = new T.MeshStandardMaterial({color:0xd2d6df,metalness:.55,roughness:.34});
    const head = new T.Shape();
    head.absarc(0,0,1.68,0,2*Math.PI);
    const socket = new T.Path();
    const a=.24, b=1.05;
    socket.moveTo(-a,-b);
    for (const [x,y] of [[a,-b],[a,-a],[b,-a],[b,a],[a,a],[a,b],[-a,b],[-a,a],[-b,a],[-b,-a],[-a,-a]]) socket.lineTo(x,y);
    socket.closePath();
    head.holes.push(socket);
    const heads = new T.InstancedMesh(new T.ExtrudeGeometry(head,{depth:.86,bevelThickness:.23,bevelSize:.13,bevelSegments:3}),steel,holes.length);
    const threads = new T.InstancedMesh(tappingThread(),steel,holes.length);
    heads.name = 'Cross recess heads';
    threads.name = 'Self-tapping threads';
    const group = new T.Group(), matrix = new T.Matrix4(), size = new T.Vector3();
    group.add(heads,threads);
    heads.frustumCulled = threads.frustumCulled = false;
    group.scale.setScalar(mm(1));
    return {group, seat(p, rearZ) {
        // First start all screws through the cover. As the plates meet,
        // the tips reach the middle and then the front shell's pilot holes.
        const start = ease(p,.663,.681), enter = ease(p,.68,.724);
        const advance = 8.6*enter + 3.4*ease(p,.735,.756);
        const scale = .999*start+.001;
        holes.forEach(([x,y],i) => {
            // Tighten opposite sides in turn, drawing down the last 4 mm.
            const stagger = (i*2 % holes.length)*.0019;
            const depth = advance + 4*ease(p,.788+stagger,.808+stagger);
            const z = -9.9+rearZ-16+depth-10*(1-start)-6*(1-enter);
            matrix.makeRotationZ(2*Math.PI*depth/pitch+i*.71);
            if (scale<1) matrix.scale(size.setScalar(scale));
            matrix.setPosition(x,y,z);
            heads.setMatrixAt(i,matrix); threads.setMatrixAt(i,matrix);
        });
        heads.instanceMatrix.needsUpdate = threads.instanceMatrix.needsUpdate = true;
    }};
}

// The CAD envelope is 20 × 37.5 × 8.15 mm, with a 2 mm tab at the taped
// end. Keep Batt's own tilted coordinate system and the board socket's axes.
function batteryPack(star, battery, port) {
    const finish = (color,metalness,roughness) => new T.MeshStandardMaterial({color,metalness,roughness});
    const foil = finish(0xc1d2e7,.36,.34), fold = finish(0x9baec6,.31,.42);
    // Cool bounced light on the silver pouch, inside the black housing.
    foil.emissive.setHex(0x374055);
    fold.emissive.setHex(0x25334b);
    const tape = finish(0xffb02a,.11,.34), seam = finish(0xb8630c,.14,.37);
    const ivory = finish(0xf7f2dd,0,.58);
    ivory.emissive.setHex(0x484337);
    const part = (parent, name, surface, x,y,z, w,h,d,r) => {
        // The seams are thinner than the bevel on a rounded part.
        const mesh = r ? rounded(w,h,d,r,surface)
            : new T.Mesh(new T.BoxGeometry(mm(w),mm(h),mm(d)).translate(0,mm(h/2),0),surface);
        mesh.name=name;
        mesh.position.set(mm(x),mm(y),mm(z));
        parent.add(mesh);
        return mesh;
    };
    const pouch = rounded(19.72,7.98,34.4,1.05,foil);
    battery.geometry = pouch.geometry.translate(0,mm(.085),mm(-1.18));
    battery.material = foil;
    for (const s of [-1,1]) part(battery,'Folded pouch edge',fold,s*9.78,1.3,-1.4,.43,5.3,32);
    part(battery,'Insulating tape',tape,0,0,16.58,20,8.15,4.34,.54);
    part(battery,'Tape overlap',seam,0,.04,14.64,20.04,8.07,.38);
    part(battery,'Lead tab',tape,-10.47,.06,17.63,3.1,8.03,2.24,.28);
    part(battery,'Tab seal',seam,-11.96,2.72,17.63,.25,2.71,2.15);

    // The 1.25 mm socket opens along its local +Y. Its two contacts are
    // centered at X=.625 and 1.875. The plug stays seated as the board moves.
    const plug = part(port,'Battery plug',ivory,1.25,-.22,.12,2.94,3.36,2.08,.1);
    part(plug,'Latch',ivory,0,2.11,1.06,.78,1.12,.46);
    plug.visible=battery.visible=false;
    const toStar = (parent,x,y,z) => star.worldToLocal(parent.localToWorld(new T.Vector3(mm(x),mm(y),mm(z)))).multiplyScalar(1000);
    const socket = toStar(plug,0,3.06,.06), lip = toStar(battery,-11.93,4.075,17.63);
    const harness = new T.Group();
    harness.name = 'Battery leads';
    harness.scale.setScalar(mm(1));
    const segments = 48, sides = 8, radius = .42;
    const wires = [0xe52418,0x202127].map((color,i) => {
        const insulation=finish(color,0,.42);
        const tube=new T.TubeGeometry(new T.LineCurve3(socket,lip),segments,radius,sides);
        const wire=new T.Mesh(tube,insulation);
        wire.name=i ? 'Black lead' : 'Red lead';
        wire.frustumCulled=false;
        harness.add(wire);
        return tube.attributes;
    });
    const vec=()=>new T.Vector3();
    const path=new T.CatmullRomCurve3(Array.from({length:11},vec));
    const samples=Array.from({length:segments+1},vec), tangent=vec(), across=vec(), up=vec(), normal=vec(), point=vec();
    // The two wires share one bend. Carry the cross-section from the socket
    // through the middle plate's existing slot to the lip on the battery.
    function flex(frontGap,rearGap) {
        const f=.44*frontGap, r=.44*rearGap, p=path.points;
        p[0].copy(socket); p[0].z+=f;
        p[1].copy(p[0]); p[1].x+=1.15;
        p[2].set(-8.86,24.47,2.05+.92*f);
        p[10].copy(lip); p[10].z-=r;
        p[9].copy(p[10]); p[9].x-=1.39; p[9].y+=.51;
        // As the covers close in two stages, fold the extra length beside
        // the pouch. Match the length of the fully extended route in mm.
        let low=0, high=1.25;
        for (let j=0;j<10;j++) {
            const slack=(low+high)*.5;
            p[3].set(-9.46,22.7+1.4*slack,1.26+.60*f);
            p[4].set(-12.28+1.98*slack,21.8+6.82*slack,.36);
            p[5].set(-14.66+3.31*slack,19.8+13.5*slack,-2.42-.41*r);
            p[6].set(-16.1+1.7*slack,17.35+14.77*slack,-3.87-.76*r);
            p[7].set(-16.5+.5*slack,15.33+8.8*slack,-4.1-.94*r);
            p[8].set(-15.42,13.20+2.9*slack,-3.65-r);
            let length=0;
            for(let i=1;i<p.length;i++) length+=p[i-1].distanceTo(p[i]);
            if(length<45.5) low=slack;
            else high=slack;
        }
        for(let i=0;i<=segments;i++) path.getPoint(i/segments,samples[i]);
        across.set(0,1,0);
        for(let i=0;i<=segments;i++) {
            tangent.subVectors(samples[Math.min(segments,i+1)],samples[Math.max(0,i-1)]).normalize();
            across.addScaledVector(tangent,-tangent.dot(across)).normalize();
            up.crossVectors(tangent,across);
            for (let j=0;j<=sides;j++) {
                const angle=j*Math.PI*2/sides, k=i*(sides+1)+j;
                normal.copy(across).multiplyScalar(-Math.cos(angle)).addScaledVector(up,Math.sin(angle));
                for (let w=0;w<2;w++) {
                    point.copy(samples[i]).addScaledVector(across,w ? -.625 : .625).addScaledVector(normal,radius);
                    wires[w].position.setXYZ(k,point.x,point.y,point.z);
                    wires[w].normal.setXYZ(k,normal.x,normal.y,normal.z);
                }
            }
        }
        for(const wire of wires) wire.position.needsUpdate=wire.normal.needsUpdate=true;
    }
    let previousFront,previousRear;
    return {visible(show) {
        battery.visible=plug.visible=show;
        if (show) star.add(harness);
        else harness.removeFromParent();
    }, pose(z,front,rear) {
        harness.position.z=mm(z);
        if (previousFront===front && previousRear===rear) return;
        previousFront=front; previousRear=rear;
        flex(front,rear);
    }};
}

export function starAssembly(star, screen) {
    const body = star.getObjectByName('COMPOUND'), board = star.getObjectByName('ESP32-S3-Touch-LCD-1_28');
    const battery = star.getObjectByName('Batt');
    if (!body || !board || !battery || !screen) return;
    const [rear,mid,front] = covers(body,star);
    const port = board.getObjectByName('HP1_25MMX2PIN-SMT');
    const pack = port && batteryPack(star,battery,port);
    const rings = [16.9,20.5,19.7].map((radius,i) => {
        const seal = new T.Mesh(new T.TorusGeometry(mm(radius),mm(.82),10,88),
            new T.MeshStandardMaterial({color:[0x5de7dc,0xb59aff,0xffb861][i],roughness:.54}));
        seal.position.set(mm(.07),mm(25.58),0);
        return seal;
    });
    const screws = fasteners();
    screws.group.name = 'Case fasteners';
    rings.forEach((ring,i) => { ring.name = ['Screen seal','Front seal','Battery seal'][i]; });
    const lead = usbLead([.1,4.1,3.25]);
    lead.name = 'Charging lead';
    // A short flexible tail runs out of the free part of the frame.
    const path = new T.CatmullRomCurve3([[.1,-20.9,3.25],[.1,-35,3.25],[7,-70,9],[42,-160,3]].map(p => new T.Vector3(...p.map(mm))));
    lead.userData.cable.geometry.dispose();
    lead.userData.cable.geometry = new T.TubeGeometry(path,24,mm(1.75),10,false);
    const swing = star.userData.carabiner?.swing;
    const carried = [board,screen,battery,swing].filter(Boolean);
    const rest = carried.map(n => n.position.z);
    const edges = [rear,mid,front].map(n=>n.getObjectByName('Printed edges'));
    let opened = false, last = -1;
    return p => {
        if (p===last) return;
        last=p;
        const charging = p>.25 && p<.415;
        if (charging) {
            if (!lead.parent) star.add(lead);
            const out = 1-ease(p,.25,.32)+ease(p,.366,.415);
            poseLead(lead,55*out);
            lead.userData.cable.position.y = -mm(55*out);
        } else lead.removeFromParent();
        const show = p>.418 && p<.83;
        if (show!==opened) {
            opened=show;
            body.visible=!show;
            pack?.visible(show);
            if (show) {
                body.parent.add(rear,mid,front);
                star.add(...rings);
            } else {
                for (const o of [front,mid,rear,...rings]) o.removeFromParent();
                carried.forEach((n,i)=>n.position.z=rest[i]);
            }
        }
        // Retain the seated fasteners when the visitor turns the completed
        // model over by hand. Remove them on rewind or return to the desk.
        if (p>.663) {
            if (!screws.group.parent) star.add(screws.group);
            if (!show) screws.seat(1,0);
        } else screws.group.removeFromParent();
        if (!show) return;
        // Close in two strokes. The back meets the middle first, then
        // both slide forward together. Keep a little clearance for the TPU
        // until the screw heads seat, and recenter the completed case.
        const spread = ease(p,.418,.51), pressed = ease(p,.798,.824);
        const packing = 1.2*(1-pressed);
        const rearGap = spread*(32*(1-ease(p,.722,.756)) + packing);
        const frontGap = spread*(32*(1-ease(p,.756,.794)) + packing);
        const frontZ = spread*33.2*(1-ease(p,.787,.829));
        const midZ = frontZ-frontGap, rearZ = midZ-rearGap;
        rear.position.z = body.position.z+mm(rearZ);
        mid.position.z = body.position.z+mm(midZ);
        front.position.z = body.position.z+mm(frontZ);
        // The hinge passes through the rear cover. Move its pivot with that
        // hole while the room's pendulum still handles the free rotation.
        if (swing) swing.position.z = rest[3]+mm(rearZ);
        board.position.z = rest[0]+mm(midZ+.44*frontGap);
        screen.position.z = rest[1]+mm(midZ+.44*frontGap);
        battery.position.z = rest[2]+mm(midZ-.44*rearGap);
        pack?.pose(midZ,frontGap,rearGap);
        const opacity = spread*(.68-.46*ease(p,.515,.57))*(1-ease(p,.72,.79));
        edges[0].material.opacity = opacity;
        for (const edge of edges) edge.visible = opacity>.01;
        const z = [9.4+midZ+.72*frontGap,2.725+midZ+.21*frontGap,-.85+midZ-.21*rearGap];
        rings.forEach((ring,i)=>{
            const u = ease(p,.515+i*.042,.57+i*.042);
            ring.visible = u>0;
            ring.position.z = mm(z[i]);
            ring.scale.set(u,u,u*(1-pressed*.62));
        });
        if (screws.group.parent) screws.seat(p,rearZ);
    };
}
