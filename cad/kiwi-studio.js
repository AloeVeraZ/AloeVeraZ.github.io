import * as T from 'three';
import {screw} from './fasteners.js';
import {printed, pose} from './bought-parts.js';
import {filamentPrint} from './finish.js';
import {hubLegends} from './kiwi-legends.js';

// The V2 reveal's dimensions in mm, in the robot's unsteered, Y-up frame.
// Parent the additions to the real parts so isolation and motion follow the CAD.
const up = new T.Vector3(0,1,0), down = new T.Vector3(0,-1,0), back = new T.Vector3(0,0,-1);
function mount(parent,label) {
    const group=new T.Group();
    group.userData.label=label;
    group.matrix.copy(parent.matrixWorld).invert();
    group.matrixAutoUpdate=false;
    parent.add(group);
    return group;
}

function washer(outer,bore,height) {
    const h=height/2, r=.05;
    const profile=[[bore,-h],[outer-r,-h],[outer,-h+r],[outer,h-r],[outer-r,h],[bore,h],[bore,-h]];
    return new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x/1000,y/1000)),32);
}

function hexNut(flats,bore,height) {
    const bevel=.12, radius=(flats-2*bevel)/Math.sqrt(3), shape=new T.Shape();
    for (let i=0;i<6;i++) {
        const a=i*Math.PI/3;
        shape[i ? 'lineTo' : 'moveTo'](radius*Math.cos(a),radius*Math.sin(a));
    }
    shape.closePath();
    shape.holes.push(new T.Path().absarc(0,0,bore+bevel,0,2*Math.PI,true));
    return new T.ExtrudeGeometry(shape,{depth:height-2*bevel,bevelSize:bevel,bevelThickness:bevel,
        bevelSegments:2,curveSegments:12}).center().rotateX(-Math.PI/2).scale(.001,.001,.001);
}

function fasteners(chassis,envMap) {
    const steel=new T.MeshStandardMaterial({color:0xc8c9cb,metalness:.9,roughness:.27,envMap});
    steel.userData.finish='steel';
    function fit(group,geometry,x,y,z,axis=up) {
        const mesh=new T.Mesh(geometry,steel);
        mesh.position.set(x,y,z).multiplyScalar(.001);
        mesh.quaternion.setFromUnitVectors(up,axis);
        group.add(mesh);
    }
    // Shared geometries keep the 78 pieces instanced. Screws are located at the
    // underside of the head, washers and nuts at the middle of their thickness.
    const hub=mount(chassis,'Control Hub fasteners');
    const m3x16=screw('socket',.002747,.00149,.002977,.016), hubRing=washer(3.49,1.59,.49);
    const m3=hexNut(5.5,1.48,2.36);
    for (const x of [-64,64]) for (const y of [-24.575,63.425]) {
        fit(hub,m3x16,x,y,8.539,back);
        fit(hub,hubRing,x,y,8.784,back);
        fit(hub,m3,x,y,22.985,back);
    }

    const pinpoint=mount(chassis,'Pinpoint fasteners');
    const m4x22=screw('socket',.00345,.00196,.004,.022), thinRing=washer(3.91,2.06,.5);
    const m4=hexNut(6.85,1.96,3.175);
    for (const x of [-16,16]) for (const z of [-76.682,-108.682]) {
        fit(pinpoint,m4x22,x,-38.931,z,down);
        fit(pinpoint,thinRing,x,-38.678,z);
        fit(pinpoint,m4,x,-18.985,z);
    }

    const cradle=mount(chassis,'Battery cradle fasteners');
    const m3x14=screw('socket',.00273,.00147,.003,.014), smallRing=washer(3.31,1.59,.49);
    for (const x of [-65.15,65.15]) {
        fit(cradle,m3x14,x,-28.404,28.154);
        fit(cradle,smallRing,x,-28.652,28.154);
        fit(cradle,smallRing,x,-38.673,28.154);
        fit(cradle,m3,x,-40.101,28.154);
    }

    const brackets=mount(chassis,'Odometry bracket fasteners');
    for (const [x,z] of [[-84,13.654],[-84,-49.346],[-71.05,.404],[-71.05,-17.846],[-71.05,-36.096],
                         [69.55,-36.396],[132.55,-36.396],[82.8,-49.346],[101.05,-49.346],[119.3,-49.346]]) {
        fit(brackets,m3x14,x,-38.921,z,down);
        fit(brackets,smallRing,x,-38.673,z);
        fit(brackets,m3,x,-26.642,z);
    }
    const m4x12=screw('socket',.00345,.00196,.004,.012), thickRing=washer(3.91,2.06,.8);
    for (const [x,z] of [[-86.55,-1.846],[-86.55,-33.846],[85.05,-33.846],[117.05,-33.846]]) {
        fit(brackets,m4x12,x,-17.619,z);
        fit(brackets,thickRing,x,-18.022,z);
    }
    const button=screw('button',.002805,.00191,.001675,.008);
    for (const [x,z,dx,dz] of [[-76.046,-1.846,1,0],[-76.046,-33.846,1,0],[-86.55,8.658,0,1],[-86.55,-44.35,0,-1],
                                [85.05,-44.35,0,-1],[117.05,-44.35,0,-1],[74.546,-33.846,-1,0],[127.554,-33.846,1,0]]) {
        fit(brackets,button,x,-23.925,z,new T.Vector3(dx,0,dz));
    }
}

// The CAD exporter grouped several different materials under the same grey.
// Colour the actual spare XT30 within that group rather than layering a second
// connector over it. Its housing is 5.2 x 10.2 mm centred at (57, 48.425).
function spareXT30(mesh) {
    const p=mesh.geometry.attributes.position, v=new T.Vector3();
    const color=new T.BufferAttribute(new Float32Array(p.count*3),3);
    const yellow=new T.Color(0xfecb1b), board=new T.Color(0x28332e);
    for (let i=0;i<p.count;i++) {
        v.fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld).multiplyScalar(1000);
        const socket=Math.abs(v.x-57)<2.7 && Math.abs(v.y-48.425)<5.2;
        (socket ? yellow : board).toArray(color.array,3*i);
    }
    mesh.geometry=mesh.geometry.clone();
    mesh.geometry.setAttribute('color',color);
    mesh.material=mesh.material.clone();
    mesh.material.color.set(0xffffff);
    mesh.material.vertexColors=true;
    mesh.material.roughness=.36;
}

// Screen print in the same plane and rounded footprint as the studio label.
function hubLabel() {
    const label=printed(92.1,80.55,ctx=>{
        ctx.beginPath();
        ctx.roundRect(0,0,92.1,80.55,4.1);
        ctx.clip();
        ctx.fillStyle='#1b1c1f';
        ctx.fillRect(0,0,92.1,80.55);
        ctx.save();
        ctx.transform(1,0,-.29,1,0,0);
        ctx.fillStyle='#f66619';
        ctx.fillRect(53,0,14,81);
        ctx.fillStyle='#f7f8f8';
        ctx.fillRect(63,24,48,32);
        ctx.restore();
        ctx.font='italic 1000 16px Arial, sans-serif';
        ctx.fillText('REV',6,43,34);
        ctx.font='bold 3.2px Arial, sans-serif';
        ctx.fillText('R O B O T I C S',8,48,29);
        ctx.fillStyle='#1d1e21';
        ctx.font='900 7.4px Arial, sans-serif';
        ctx.fillText('CONTROL',57,37,32);
        ctx.font='900 14px Arial, sans-serif';
        ctx.fillText('HUB',56,50,33);
        ctx.fillStyle='#f7f8f8';
        ctx.font='bold 2.2px Arial, sans-serif';
        ctx.fillText('REV-31-1595',71,76);
    });
    return label && pose(label,[2,26.652,-10.95],[-1,0,0],[0,0,-1],[0,-1,0]);
}

function electronics(scene,envMap) {
    const graphite=0x23262a;
    function finish(mesh,color,roughness,metalness=0) {
        mesh.material=mesh.material.clone();
        mesh.material.color.set(color);
        Object.assign(mesh.material,{roughness,metalness});
    }
    scene.getObjectByName('3110-0002-0002-Product-Sticker')?.traverse(n=>{
        if (n.isMesh) finish(n,0x373a3d,.47);
    });
    const hub=scene.getObjectByName('REV-31-1595');
    if (!hub) return;
    hub.traverse(n=>{
        if (!n.isMesh) return;
        switch (n.material.color.getHex()) {
            case 0x404040: case 0x595959: case 0x454545: finish(n,graphite,.415); break;
            case 0xf7f7e5: finish(n,0xecebe5,.365); break;
            case 0xc0c0c0: finish(n,0xbabcba,.285,.85); break;
            case 0xbfbfbf: spareXT30(n); break;
            case 0xcad1ee: finish(n,0x28332e,.38); break;
            case 0x808080: finish(n,0x1f1e21,.42); break;
            case 0xdddd0d: finish(n,0xfecb1b,.316); break;
        }
    });
    const ink=mount(hub,'Control Hub lettering'), label=hubLabel();
    ink.add(hubLegends(envMap));
    if (label) ink.add(label);
}

export function fitKiwiStudio(scene,id) {
    if (id!=='kiwi-v2' || scene.userData.kiwiStudio) return;
    const chassis=scene.getObjectByName('Kiwi_Swerve_Odometry');
    if (!chassis) return;
    scene.userData.kiwiStudio=true;
    scene.updateMatrixWorld(true);
    // The odometry mounts are two shells of the chassis compound. Inspection
    // discards its bumper and substitutes the separately loaded pocketed plate.
    const frame=chassis.children.find(o=>o.userData.name==='COMPOUND' || /^COMPOUND/.test(o.name));
    let envMap=null;
    frame?.traverse(node=>{
        if (!node.isMesh) return;
        envMap=node.material.envMap;
        const front=up.clone().transformDirection(node.matrixWorld.clone().invert());
        node.material=filamentPrint(0x313134,front,{scale:node.matrixWorld.getMaxScaleOnAxis(),side:node.material.side,height:.00018});
        node.material.envMap=envMap;
    });
    fasteners(chassis,envMap);
    electronics(scene,envMap);
}
