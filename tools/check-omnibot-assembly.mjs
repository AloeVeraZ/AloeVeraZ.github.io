// Regression check for a missing motor, a lead landing on the bearing instead of a tang,
// or the breaker load wire passing through a screw hole. Run with Node 24+.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';
const cad=new URL('../cad/',import.meta.url);
// No page here: showcase.js (the printed plastic) reads the page's look and the bought parts draw their labels on canvases.
const context=new Proxy({},{get:(o,k)=>k in o?o[k]:k==='measureText'?()=>({width:0}):()=>context,set:(o,k,v)=>(o[k]=v,true)});
globalThis.document??={documentElement:{dataset:{}},createElement:()=>({width:0,height:0,style:{},getContext:()=>context})};
registerHooks({resolve(s,c,next){return next(s==='three'?new URL('vendor/three.module.min.js',cad).href:s,c);}});
const T=await import('three');
const {GLTFLoader}=await import('../cad/vendor/loaders/GLTFLoader.js');
const {MeshoptDecoder}=await import('../cad/vendor/meshopt_decoder.module.js');
const {readAssembly}=await import('../cad/inspection.js');
const {OMNIBOT_BOLTS,OMNIBOT_WHEELS,OMNIBOT_LID_HOLES,OMNIBOT_PLATE_BOLTS,OMNIBOT_PINION}=await import('../cad/bought-parts.js');
const {createImportedSimulation}=await import('../cad/holonomic.js');
const model='models/2026-12-04/omnibot/';
const json=async path=>JSON.parse(await readFile(new URL(path,cad)));
const entry=(await json('../portfolio-data.json')).cadViewer.models.find(o=>o.id==='omnibot');
const wheels=await json(model+'joints.json');
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const v=(...a)=>new T.Vector3(...a);
const bought=o=>{for(;o;o=o.parent)if(o.userData.bought)return true;return false;};

for(const quality of ['assembly','light']){
    const data=await readFile(new URL(model+quality+'.glb',cad));
    const gltf=await loader.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
    const assembly=readAssembly(gltf,entry);
    const scene=gltf.scene, ray=new T.Raycaster();
    for(const [name,node,station] of [
        ['Front','ZGA37RG_Motor_v2_(1)',0],
        ['Left rear','ZGA37RG Left rear',2],
        ['Right rear','ZGA37RG Right rear',1]
    ]){
        const motor=scene.getObjectByName(node);
        assert.ok(motor,node);
        const origin=v(...wheels[station].origin), axis=v(...wheels[station].axis).normalize();
        const across=v(0,1,0).cross(axis);
        const mesh=[];
        motor.traverse(o=>{if(o.isMesh)mesh.push(o);});
        // The output shaft enters the hub 4.5 mm behind the wheel datum.
        ray.set(origin,axis);ray.far=.012;
        const hit=ray.intersectObjects(mesh,false)[0];
        assert.ok(hit && Math.abs(hit.distance-.0045)<.0002,name+' shaft seating');
        for(const [polarity,sign] of [['positive',1],['negative',-1]]){
            const wire=scene.getObjectByName(name+' motor '+polarity);
            assert.ok(wire,name+' '+polarity);
            const p=wire.geometry.parameters.path.getPoint(0).applyMatrix4(wire.matrixWorld).sub(origin);
            // Front and both rear jackets end at the outside of their soldered tabs.
            assert.ok(Math.abs(p.dot(across)-sign*.01230)<.00012,name+' terminal side');
            assert.ok(Math.abs(p.dot(axis)-.09043)<.00012,name+' terminal depth');
            assert.ok(Math.abs(p.y)<.0001,name+' terminal height');
        }
        // The shaft is the only thing within 3 mm of the wheel axis at the hub: rays 1.2 mm to either side
        // still land on it at the same depth, rays 3.6 mm out miss it (so it is coaxial, not merely present).
        for(const dir of [across,v(0,1,0)])for(const side of [1,-1]){
            ray.set(origin.clone().addScaledVector(dir,side*.0012),axis);ray.far=.012;
            const near=ray.intersectObjects(mesh,false)[0];
            assert.ok(near && Math.abs(near.distance-.0045)<.0003,name+' shaft off the hub axis '+quality+' '+side+' '+near?.distance);
            ray.set(origin.clone().addScaledVector(dir,side*.0036),axis);
            const far=ray.intersectObjects(mesh,false)[0];
            assert.ok(!far || Math.abs(far.distance-.0045)>.0003,name+' shaft wider than the hub bore');
        }
        for(const net of ['driver 12V','driver ground','PWM 1','PWM 2'])assert.ok(scene.getObjectByName(name+' '+net));
    }
    const feed=scene.getObjectByName('Breaker to 12V bus');
    const cross=feed.geometry.parameters.path.getSpacedPoints(800)
        .map(p=>p.applyMatrix4(feed.matrixWorld)).find(p=>p.y<=.103);
    assert.ok(cross && Math.hypot(cross.x-.059,cross.z+.088)<.004,'breaker uses the large opening');
    for(const name of ['Panel USB extension','Pi 5V','Pi ground','Servo rail 5V','Servo rail ground',
        'Regulator 12V','Regulator ground'])assert.ok(scene.getObjectByName(name),name);
    // Every cable stays above the lowest point of the wheels.
    scene.updateMatrixWorld(true);
    let wheelBottom=Infinity, wireBottom=Infinity;
    scene.traverse(o=>{if(/^Omni[_ ]wheel[_ ]better/.test(o.name))wheelBottom=Math.min(wheelBottom,new T.Box3().setFromObject(o).min.y);});
    scene.getObjectByName('Breaker to 12V bus').parent.traverse(o=>{if(o.isMesh)wireBottom=Math.min(wireBottom,new T.Box3().setFromObject(o).min.y);});
    assert.ok(Number.isFinite(wheelBottom) && wireBottom>wheelBottom+.005,'wires stay above the wheel bottoms '+wireBottom+' '+wheelBottom);
    // The body is the STEP's: its top-lid openings are exactly the original ones (nine Ø5 bolt holes, four screen and four turret
    // holes, one Ø6 lid hole, two slots and the large opening). The single red lead's own hole must not exist; it uses the large opening.
    const lid=[];scene.getObjectByName('battery_side').traverse(o=>{if(o.isMesh && !bought(o))lid.push(o);});
    const pts=[],step=1.5,W=Math.round(222/step)+1,H=Math.round(212/step)+1,open=new Uint8Array(W*H);
    for(let j=0;j<H;j++)for(let i=0;i<W;i++){
        ray.set(v((-111+i*step)/1000,.3,(-212+j*step)/1000),v(0,-1,0));ray.far=2;
        const h=ray.intersectObjects(lid,false)[0];open[j*W+i]=h && h.point.y<.1025 && h.point.y>0?1:0;
    }
    const seen=new Uint8Array(W*H), holes=[];
    for(let k=0;k<W*H;k++){
        if(!open[k]||seen[k])continue;
        const stack=[k],cells=[];seen[k]=1;
        while(stack.length){const q=stack.pop();cells.push(q);const i=q%W,j=(q/W)|0;
            for(const[a,b]of[[1,0],[-1,0],[0,1],[0,-1]]){const n=(j+b)*W+i+a;if(i+a>=0&&i+a<W&&j+b>=0&&j+b<H&&open[n]&&!seen[n]){seen[n]=1;stack.push(n);}}}
        if(cells.length<3||cells.length>2500)continue;                                // the pocket and the outside are not holes
        holes.push([cells.reduce((s,q)=>s+q%W,0)/cells.length*step-111,cells.reduce((s,q)=>s+((q/W)|0),0)/cells.length*step-212]);
    }
    assert.ok(!holes.some(h=>Math.hypot(h[0]-27.5,h[1]+118.7)<2.5),'the red lead hole at 27.5,-118.7 is still open');
    const original=[[0,-207.9],[-102.2,-70.6],[102.1,-70.6],[-6.7,-168.5],[-7.8,-103.3],[-44.9,-39.8],[57.9,-86.6]];
    for(const [x,z] of original)assert.ok(holes.some(h=>Math.hypot(h[0]-x,h[1]-z)<2.5),'original opening missing at '+x+','+z);
    assert.equal(holes.length,original.length,'the lid has an opening the original body lacks: '+JSON.stringify(holes.map(h=>h.map(Math.round))));
    // One bolt in every bolt hole, its head on the counterbore floor, its shank on the bore axis.
    for(const [group,label,seat,ring] of [['corner','M4 x 10',.096,.0033],['screen','M3 x 14',.0975,.0024],['turret','M3 x 50',.13139,.0022]])
        OMNIBOT_BOLTS[group].forEach(([x,z,part],i)=>{
            if(quality!=='assembly')return;                                            // the light mesh decimates the bores: no bolts there
            let bolt;scene.traverse(o=>{if(o.userData.label===label+' bolt '+(i+1))bolt=o;});
            assert.ok(bolt,label+' bolt '+(i+1));
            const p=bolt.getWorldPosition(v(0,0,0));
            assert.ok(Math.hypot(p.x*1000-x,p.z*1000-z)<.01 && Math.abs(p.y-seat)<.0001,label+' bolt '+(i+1)+' seat');
            const mine=[];bolt.traverse(o=>{if(o.isMesh)mine.push(o);});
            const owner=bolt.parent.parent, body=[];assert.equal(owner.name,part,label+' bolt '+(i+1)+' parent');owner.traverse(o=>{if(o.isMesh&&!bought(o))body.push(o);});
            ray.set(v(x/1000+ring,seat+.01,z/1000),v(0,-1,0));ray.far=.02;
            const floor=ray.intersectObjects(body,false)[0];
            assert.ok(floor && Math.abs(floor.point.y-seat)<.0003,label+' bolt '+(i+1)+' counterbore floor');
        });
    // The eight Ø3 holes in the plate under the lid: each open down to its blind floor, with an M2.5 screw on the boss, shank on the bore axis, tip clear of the floor.
    if(quality==='assembly'){
        const plate=[];scene.traverse(o=>{if(o.isMesh&&!bought(o)&&!/^(Wiring|Omni_wheel|Roller)/.test(o.name)&&!o.userData.wire)plate.push(o);});
        const down=(x,z,y)=>{ray.set(v(x/1000,y/1000,z/1000),v(0,-1,0));ray.far=.05;const h=ray.intersectObjects(plate,false)[0];return h?y-h.distance*1000:null;};
        assert.equal(OMNIBOT_LID_HOLES.length,8,'eight plate holes');
        OMNIBOT_LID_HOLES.forEach(([x,z,part],i)=>{
            let screw;scene.traverse(o=>{if(/^M2\.5 x \d+ plate screw /.test(o.userData.label)&&o.userData.label.endsWith(' '+(i+1))&&o.userData.bought)screw=o;});
            assert.ok(screw,'plate screw '+(i+1));
            const name=screw.userData.label, length=+name.split(' ')[2];
            assert.equal(screw.parent.parent.name,part,name+' parent');
            const p=screw.getWorldPosition(v(0,0,0)), floor=down(x,z,40);
            assert.ok(Math.hypot(p.x*1000-x,p.z*1000-z)<.01,name+' on the bore axis');
            assert.ok(floor!==null && floor<6,name+' hole is open down to its floor, not '+floor);
            // The head underside rests on the boss top (the highest first hit on a ring between shank and head).
            let top=-1e9;for(let k=0;k<8;k++)top=Math.max(top,down(x+2.2*Math.cos(k*Math.PI/4),z+2.2*Math.sin(k*Math.PI/4),40));
            assert.ok(Math.abs(p.y*1000-top)<.05,name+' head rests on the boss: '+p.y*1000+' vs '+top);
            assert.ok(p.y*1000-length>=floor+.99,name+' tip clears the floor');
            assert.equal(length,[12,10,8,6].find(l=>top-l>=floor+1)??6,name+' is the longest screw that clears');
            // The shank sits in the bore with clearance all round, at three depths.
            for(const depth of [1,Math.min(5,length-1),length-1])for(let k=0;k<16;k++){
                const a=k*Math.PI/8;ray.set(v(x/1000,p.y-depth/1000,z/1000),v(Math.cos(a),0,Math.sin(a)));ray.far=.003;
                const h=ray.intersectObjects(plate,false)[0];
                assert.ok(!h||h.distance*1000>1.25,name+' shank clear of the bore wall at depth '+depth);
            }
        });
    }
    if(quality==='assembly'){
        // The bottom plate's six bolts up into the panels, each with its nut, and the servo pinion's four screws and the horn's centre one.
        const groups=[];scene.traverse(o=>{if(o.userData.bought&&/^(Plate bolts|Servo gear screws|Servo horn screw)/.test(o.userData.label))groups.push(o);});
        const at=label=>groups.filter(g=>g.userData.label===label).flatMap(g=>g.children[0]?.isGroup?g.children:[g]).map(b=>[b,b.getWorldPosition(v()).multiplyScalar(1000)]);
        const nuts=b=>{let n=0;b.traverse(o=>{if(o.isMesh&&o.geometry.parameters.radialSegments===6&&o.geometry.parameters.height>.0015)n++;});return n;};
        for(const [label,list] of [['Plate bolts M4 x 12',OMNIBOT_PLATE_BOLTS.m4],['Plate bolts M3 x 16',OMNIBOT_PLATE_BOLTS.m3]]){
            const bolts=at(label);assert.equal(bolts.length,3,label);
            for(const [x,z] of list){const b=bolts.find(([,p])=>Math.hypot(p.x-x,p.z-z)<.01);assert.ok(b&&Math.abs(b[1].y+2)<.5&&nuts(b[0])===1,label+' at '+x+','+z);}
        }
        const gear=at('Servo gear screws M3 x 12');assert.equal(gear.length,4,'servo gear screws');
        for(const [x,z] of OMNIBOT_PINION.screws)assert.ok(gear.some(([,p])=>Math.hypot(p.x-x,p.z-z)<.01&&Math.abs(p.y-130.4)<.1),'servo gear screw at '+x+','+z);
        const horn=at('Servo horn screw M3 x 6');assert.ok(horn.length===1&&Math.abs(horn[0][1].y-120.4)<.1,'servo horn screw');
        // Wheel and motor hardware: every hole found in the mesh (not listed here) has its fastener, seated on its floor.
        const unit=o=>o.clone().normalize(), up=v(0,1,0);
        const printedMeshes=name=>{const list=[];scene.getObjectByName(name).traverse(o=>{if(o.isMesh&&!bought(o))list.push(o);});return list;};
        const labelled=(parent,label)=>{let found;scene.getObjectByName(parent).traverse(o=>{if(o.userData.label===label&&o.userData.bought)found=o;});assert.ok(found,parent+' '+label);return found;};
        const panelMeshes=['battery_side','screen_side','bearing_side'].flatMap(printedMeshes), motorMeshes=[];
        scene.traverse(o=>{if(o.isMesh&&!bought(o)){for(let n=o;n;n=n.parent)if(/^ZGA37RG/.test(n.name)){motorMeshes.push(o);return;}}});
        // Angles (degrees, in the wheel frame) where a ray along the axle finds a through hole on a ring, merged into one centre per hole.
        const holesOnRing=(origin,axis,u,w,r,from,to,list,deep)=>{
            const hits=[];
            for(let deg=0;deg<360;deg+=.5){
                const t=deg*Math.PI/180, p=origin.clone().addScaledVector(u,r*Math.cos(t)/1000).addScaledVector(w,r*Math.sin(t)/1000).addScaledVector(axis,from/1000);
                ray.set(p,axis);ray.far=(to-from)/1000;
                const h=ray.intersectObjects(list,false)[0];
                if(deep?(!h||h.distance*1000>deep-from):!h)hits.push(deg);
            }
            const groups=[];for(const d of hits){const g=groups.at(-1);if(g && d-g.at(-1)<=1)g.push(d);else groups.push([d]);}
            if(groups.length>1 && groups[0][0]===0 && groups.at(-1).at(-1)>=359)groups[0].unshift(...groups.pop().map(d=>d-360));
            return groups.map(g=>(g[0]+g.at(-1))/2);
        };
        const angleOf=(point,origin,u,w)=>{const d=point.clone().sub(origin);return (Math.atan2(d.dot(w),d.dot(u))*180/Math.PI+360)%360;};
        const sameAngle=(a,b)=>Math.abs(((a-b+540)%360)-180)<2;
        const sim=createImportedSimulation('omnibot',wheels,assembly.batches,assembly.root.box,new T.Scene(),assembly.parts);
        const hardware=[...assembly.batches.values()].flatMap(b=>b.pieces);
        for(const w of OMNIBOT_WHEELS){
            const index=OMNIBOT_WHEELS.indexOf(w), origin=v(...wheels[index].origin), axis=unit(v(...wheels[index].axis)), out=axis.clone().negate();
            const u=unit(up.clone().cross(axis)), wv=axis.clone().cross(u), wheel=printedMeshes(w.part).concat(printedMeshes(w.part.replace('Omni_wheel_better','hub')));
            // Hub holes (r 8) and wheel bolts (r 30): one fastener on each through hole, seated on its counterbore floor, a nut behind.
            for(const [label,r,floor,count] of [['Hub screws M2.5 x 14',8,-11,4],['Wheel bolts M3 x 20',30,-21,4]]){
                const group=labelled(w.part,label), found=holesOnRing(origin,axis,u,wv,r,-40,12,wheel);
                assert.equal(found.length,count,w.part+' '+label+': holes in the mesh '+found);
                assert.equal(group.children.length,count,w.part+' '+label+' count');
                for(const angle of found){
                    const screw=group.children.find(c=>sameAngle(angleOf(c.getWorldPosition(v()),origin,u,wv),angle));
                    assert.ok(screw,w.part+' '+label+' on the hole at '+angle);
                    const p=screw.getWorldPosition(v()).sub(origin);
                    assert.ok(Math.abs(p.dot(axis)*1000-floor)<.3 && Math.abs(Math.hypot(p.dot(u),p.dot(wv))*1000-r)<.1,w.part+' '+label+' seat '+p.dot(axis)*1000);
                    ray.set(screw.getWorldPosition(v()).addScaledVector(out,.0015).addScaledVector(u,.0021*Math.cos(angle*Math.PI/180)).addScaledVector(wv,.0021*Math.sin(angle*Math.PI/180)),axis);ray.far=.004;
                    const seat=ray.intersectObjects(wheel,false)[0];
                    assert.ok(seat && Math.abs(seat.distance*1000-1.5)<.3,w.part+' '+label+' rests on the counterbore floor');
                    let nut=0;screw.traverse(o=>{if(o.isMesh && o.geometry.parameters.radialSegments===6 && o.geometry.parameters.height>.0015)nut++;});
                    assert.equal(nut,1,w.part+' '+label+' needs its nut');
                }
            }
            // Roller axles: one pin on each of the two rings of seven rollers, on the roller's own centre (eleven rollers are nodes of their own).
            const pins=labelled(w.part,'Roller axle pins M5 x 40');
            assert.equal(pins.children.length,14,w.part+' roller pins');
            scene.updateMatrixWorld(true);
            const centres=[];scene.traverse(o=>{if(/^Roller(_\d+)?$/.test(o.name)){const c=new T.Box3().setFromObject(o).getCenter(v());if(c.clone().sub(origin).length()<.12)centres.push(c);}});
            assert.equal(centres.length,11,w.part+' rollers found');
            for(const c of centres)assert.ok(pins.children.some(p=>p.getWorldPosition(v()).distanceTo(c)<.0008),w.part+' roller without a pin at '+c.toArray());
            // Motor mount: six screws on the six holes the wall and gearbox face have around the output boss.
            const mount=labelled(w.panel,'Motor mount screws M3 x 14');
            assert.equal(mount.children.length,6,w.panel+' mount screws');
            const found=holesOnRing(origin,axis,u,wv,15.5,10,60,panelMeshes.concat(motorMeshes),30);
            assert.equal(found.length,6,w.panel+' mount holes in the mesh '+found);
            for(const angle of found){
                const screw=mount.children.find(c=>sameAngle(angleOf(c.getWorldPosition(v()),origin,u,wv),angle));
                assert.ok(screw,w.panel+' mount hole at '+angle+' has no screw');
                ray.set(screw.getWorldPosition(v()).addScaledVector(out,.0015).addScaledVector(u,.00275*Math.cos(angle*Math.PI/180)).addScaledVector(wv,.00275*Math.sin(angle*Math.PI/180)),axis);ray.far=.004;
                const seat=ray.intersectObjects(panelMeshes,false)[0];
                assert.ok(seat && Math.abs(seat.distance*1000-1.5)<.3,w.panel+' mount screw rests on the counterbore floor');
            }
        }
        // The wheel hardware turns with its wheel (the roller pins stay with the wheel, not the passive rollers) and keeps its steel; the motor screws stay with the body.
        let bound=0;
        for(const piece of hardware){
            const name=piece.part.name;
            if(!/^(Hub screws|Wheel bolts|Roller axle pins|Motor mount screws)/.test(name))continue;
            bound++;
            assert.ok(!piece.tone,name+' must keep its steel colour');
            const wheelPart=/^Motor/.test(name)?null:true, axle=piece.joint?.axis;
            if(!wheelPart){assert.ok(!axle,name+' stays with the body');continue;}
            assert.ok(axle && piece.spinModule,name+' turns with its wheel');
            const centre=piece.box.getCenter(v()),index=wheels.reduce((best,k,i)=>v(...k.origin).distanceTo(centre)<v(...wheels[best].origin).distanceTo(centre)?i:best,0);
            assert.ok(Math.abs(axle.dot(v(...wheels[index].axis).normalize()))>.999 && piece.joint.origin.distanceTo(v(...wheels[index].origin))<1e-4,name+' joint is its wheel\'s axle');
        }
        assert.equal(bound,276,'wheel and motor hardware pieces bound');
    }
    console.log(quality+': three shaft seats, six tab contacts, driver and accessory feeds, coaxial shafts, 17 bolts, wheel hubs, wheel bolts, 42 roller axles and 18 motor screws, 8 plate screws, 6 bottom plate bolts with nuts, 5 servo gear and horn screws (full mesh), the original lid openings and wires above the wheels verified');
}
