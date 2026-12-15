import * as T from 'three';
import { OrbitControls } from './vendor/controls/OrbitControls.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/meshopt_decoder.module.js';
import { createSimulation, solidGeometries, podIsolation } from './drivetrain.js';

import { createImportedSimulation } from './holonomic.js';
import { debriefs } from './debrief.js';
import { refineFasteners } from './fasteners.js';
import { seatSteeringBearings } from './kiwi-bearings.js';
import { fitOmnibotParts, fitKiwiV1Parts, fitKiwiV2Parts } from './bought-parts.js';
import { fitM18Battery } from './m18-battery.js';
import { assemblyMotion } from './assembly-motion.js';
import { wireRobot } from './wiring/index.js';
import { fitKiwiStudio } from './kiwi-studio.js';
import { finishDrivetrain } from './drivetrain-studio.js';
import { look } from './floor-grid.js';
import { fitDashboard } from './pi-dashboards.js';
import { createViewCube } from './view-cube.js';
import { realistic, studio } from './finish.js';

const el = id => document.getElementById(id);
const vec = () => new T.Vector3();
const midpoint = box => box.getCenter(vec());

function createRenderer() {
    let canvas = document.createElement('canvas');
    let context = canvas.getContext('webgl2',{alpha:true,antialias:true,failIfMajorPerformanceCaveat:true});
    const info = context?.getExtension('WEBGL_debug_renderer_info');
    const driver = context?.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : context.RENDERER);
    const software = !context || /swiftshader|llvmpipe|softpipe|software|basic render|lavapipe|swrast/i.test(driver);
    if (software) {
        if (context) {
            context.getExtension('WEBGL_lose_context')?.loseContext();
            canvas = document.createElement('canvas');
        }
        context = canvas.getContext('webgl2',{alpha:true,antialias:false});
    }
    if (!context) throw new Error('WebGL 2 unavailable');
    return { renderer:new T.WebGLRenderer({canvas,context,alpha:true}), software };
}

// All interactive surfaces use the same moving pieces. Keep the CAD reader
// synchronous for offline tools and load the extra meshes only for A301 views.
export async function readDetailedAssembly(gltf, entry, plate) {
    const assembly = readAssembly(gltf, entry, plate);
    if (entry.id === 'swerve' || entry.id === 'swechanum') {
        const {detailA301} = await import('./a301.js');
        await detailA301(assembly.batches, entry.id);
    }
    finishDrivetrain(assembly.batches, entry.id);
    return assembly;
}

// Preserve the named STEP hierarchy while batching repeated fasteners and other
// shared geometry. Each draw instance still maps to its original CAD component.
export function readAssembly(gltf,entry,plate,wiring) {
    const root = { name: '', children: [], box: new T.Box3() };
    const parts = [], batches = new Map(), nodeParts = new Map(), followers = [];
    const shellCache = new Map();
    const vertex = vec();
    // These Fusion exports share a Z-up working orientation after translation.
    // Put their original vertical axis along the viewer's Y-up floor normal.
    // The goBILDA pod's STEP is Z-up too: its bottom plate faces -Z, so its wheel lands on the floor.
    gltf.scene.rotation.x = entry.imported && !['omnibot','gobilda-swerve','diffy-swerve'].includes(entry.id) ? 0 : -Math.PI/2;
    // (The coax pod may come trimmed and seated already, dressed as on the desk: `trimKiwiPod`.)
    seatSteeringBearings(gltf.scene, entry.id);
    if (entry.id==='kiwi-pod' && !gltf.scene.userData.trimmed) {
        gltf.scene.updateMatrixWorld(true);
        const assembly=gltf.scene.children[0];
        for (const child of [...assembly.children]) {
            const front=new T.Box3().setFromObject(child).getCenter(new T.Vector3()).z>.05;
            if (!(front && /^(New Moduel v1|Drive belt)/.test(child.name.replace(/_/g,' ')))) assembly.remove(child);
        }
    }
    if (entry.id==='omnibot') fitOmnibotParts(gltf.scene);
    if (entry.id==='kiwi-v1') fitKiwiV1Parts(gltf.scene);
    if (entry.id==='kiwi-v2') fitKiwiV2Parts(gltf.scene);
    if (entry.id==='mecanum' || entry.id==='swechanum') fitM18Battery(gltf.scene);
    wireRobot(entry.id,gltf.scene,wiring);
    fitKiwiStudio(gltf.scene, entry.id);
    gltf.scene.updateMatrixWorld(true);
    function addPart(name,parent) {
        const part={name,parent,children:[],box:new T.Box3()};
        parent.children.push(part);
        parts.push(part);
        return part;
    }
    function walk(node, parent, asset) {
        const index = asset.parser.associations.get(node)?.nodes;
        const name = node.userData.label || asset.parser.json.nodes[index]?.name;
        // The vendor's extension and retraction poses repeat the entire tracking unit.
        if (entry.id==='kiwi-v2' && /^3110-0001-0002 .*FULL (EXTENSION|RETRACTION)/.test(name)) return;
        let part = parent;
        if (name) {
            part = addPart(asset===plate && entry.id==='kiwi-v2' && parent===root.children[0] ? 'Pocketed chassis plate' : name.trim(),parent);
        }
        nodeParts.set(node,part);
        if (node.isMesh) {
            let shells = [node.geometry];
            const kiwiFrame=entry.id==='kiwi-v2' && part.name==='COMPOUND' && part.parent?.parent===root;
            const v1Frame=entry.id==='kiwi-v1' && part.name==='COMPOUND' && part.parent?.parent===root;
            const v1Deck=entry.id==='kiwi-v1' && plate && asset===gltf && part.name==='COMPOUND' && part.parent?.parent===root;
            const kiwiPodPlates=entry.id.startsWith('kiwi-') && part.name==='COMPOUND' && part.parent?.name==='New Moduel v1';
            const omniWheel=entry.id==='omnibot' && part.name==='COMPOUND' && part.parent?.name==='Omni wheel better';
            // The field robot's servo pinion and camera gear share a STEP compound with the fixed wall.
            const turret=entry.turret && part.name==='COMPOUND' && part.parent?.name==='bearing side' && node.userData.finish!=='seam';
            if (kiwiFrame || v1Frame || kiwiPodPlates || omniWheel || turret || (!entry.imported && /^(COMPOUND|Always needed)/i.test(part.name))) {
                if (!shellCache.has(node.geometry)) shellCache.set(node.geometry,solidGeometries(node.geometry));
                shells = shellCache.get(node.geometry);
            }
            // Kiwi V1's electronics box is one solid with its 7.5 mm lid (52.5-60 mm, with the screen's
            // window): the lid's triangles (all above 52 mm) are cut off as their own part, so its run can lift it off the Pi.
            const v1Box=entry.id==='kiwi-v1' && part.name==='COMPOUND' && part.parent?.name==='Base';
            if (v1Box) {
                const position=node.geometry.attributes.position, indices=node.geometry.index.array, sides=[[],[]];
                const y=i=>vertex.fromBufferAttribute(position,i).applyMatrix4(node.matrixWorld).y;
                // (Measured down from the box's top, 78 mm at the screen's stand, wherever the model stands.)
                let top=-Infinity; for (let i=0;i<position.count;i++) top=Math.max(top,y(i));
                const lid=i=>y(i)>top-.026;
                for (let i=0;i<indices.length;i+=3) sides[+(lid(indices[i]) && lid(indices[i+1]) && lid(indices[i+2]))].push(indices[i],indices[i+1],indices[i+2]);
                shells=sides.map(triangles=>{
                    const shell=new T.BufferGeometry();
                    for (const [name,value] of Object.entries(node.geometry.attributes)) shell.setAttribute(name,value);
                    shell.setIndex(triangles);
                    return shell;
                });
            }
            for (const geometry of shells) {
                const box = new T.Box3(), position = geometry.attributes.position;
                // A roller split out by realistic() still shares the wheel's
                // position buffer. Only its own indexed vertices locate its axle.
                if (shells.length===1 && !node.userData.roller) box.setFromObject(node,true);
                else for (const index of geometry.index.array) {
                    box.expandByPoint(vertex.fromBufferAttribute(position,index).applyMatrix4(node.matrixWorld));
                }
                const extent=box.getSize(vec());
                // On the robot the chassis is the lower pod mount, so keep only the 3.175 mm upper plate;
                // the pod on its own keeps its 6.35 mm bottom plate.
                if (kiwiPodPlates && entry.id!=='kiwi-pod' && Math.abs(extent.y-.00635)<.0001) continue;
                // Three tall perimeter rails (the bumper) share a CAD compound with the
                // 6.35 mm plate and, on V2, the two much smaller odometry mounts.
                if ((kiwiFrame || v1Frame) && extent.y>.035 && extent.x>.18 && extent.z>.12) continue;
                // The pocketed STEP uses the same three mounting axes and Y datum.
                if ((kiwiFrame || v1Deck) && extent.x>.4 && extent.y<.007 && extent.z>.3) continue;
                const owner=kiwiFrame ? addPart('Odometry mount · '+(extent.x>extent.z ? 'transverse' : 'longitudinal'),part.parent) :
                    v1Box && geometry===shells[1] ? addPart('Box lid',part.parent) : part;
                const piece = { part:owner, node, box, shell:shells.length>1, matrix: node.matrixWorld.clone() };
                if(node.userData.wire) { piece.cableRadius=node.userData.wire.radius/1000; piece.wireSupports=node.userData.wire.supports; piece.wireSlack=node.userData.wire.slack; piece.wireCinch=node.userData.wire.cinch; }
                for (let n=node; n; n=n.parent) if (n.userData.followMotor) {
                    followers.push({piece,geometry,motor:n.userData.followMotor,flex:!!node.userData.wire,station:n.userData.cableStation});
                    break;
                }
                for (let p=owner; p && !piece.wiring; p=p.parent) piece.wiring=p.name==='Wiring';
                if(piece.wiring) for(let n=node;n;n=n.parent) if(n.userData.connectorOwner) {
                    piece.connectorOwner=n.userData.connectorOwner;
                    break;
                }
                if(piece.wiring) for(let n=node;n;n=n.parent) { if(n.userData.rides) piece.rides=true; if(n.userData.tie) piece.tie=true; }
                if(piece.wiring && !piece.cableRadius && node.parent?.isGroup)
                    piece.connectorCenter=node.parent.getWorldPosition(vec());
                for (let ancestor = owner; ancestor; ancestor = ancestor.parent) ancestor.box.union(box);
                const key = geometry.uuid + node.material.uuid;
                if (!batches.has(key)) batches.set(key, { geometry, material:node.material, pieces: [] });
                batches.get(key).pieces.push(piece);
            }
        }
        node.children.forEach(child => walk(child, part, asset));
    }
    walk(gltf.scene, root, gltf);
    if (plate) {
        plate.scene.updateMatrixWorld(true);
        walk(plate.scene,root.children[0],plate);
    }
    for (const follower of followers) follower.motor=nodeParts.get(follower.motor);
    const partsByNode=new Map([...nodeParts].map(([node,part])=>[node.name,part]));
    for(const batch of batches.values()) for(const p of batch.pieces)
        if(p.connectorOwner) p.connectorOwner=partsByNode.get(p.connectorOwner);
    // Its screws and nuts drawn finely, not in the export's few facets (fasteners.js).
    refineFasteners(batches);
    return { root, parts: parts.filter(part => !part.box.isEmpty()), batches, followers };
}

export function bindMotorWiring(followers,batches) {
    const pieces=Array.from(batches.values()).flatMap(batch=>batch.pieces);
    for (const follower of followers) {
        const motor=pieces.find(piece=>{
            for (let p=piece.part; p; p=p.parent) if (p===follower.motor) return !!piece.joint;
            return false;
        });
        if (!motor) continue;
        follower.joint=motor.joint;
        if (!follower.flex) follower.piece.joint=follower.station===undefined ? motor.joint : {matrix:new T.Matrix4()};
        else {
            follower.original=follower.geometry.attributes.position.array.slice();
            follower.inverse=follower.piece.matrix.clone().invert();
            follower.last=new T.Matrix4();
            const {path,tubularSegments}=follower.geometry.parameters;
            follower.centers=path.getSpacedPoints(tubularSegments).map(p=>p.applyMatrix4(follower.piece.matrix));
            follower.posed=follower.centers.map(p=>p.clone());
            follower.ties=followers.filter(f=>f.motor===follower.motor && f.station!==undefined);
        }
    }
}

export function poseMotorWiring(followers) {
    for (const f of followers) if (f.flex && !f.held && f.joint && !f.last.equals(f.joint.matrix)) {
        const position=f.geometry.attributes.position, radial=f.geometry.parameters.radialSegments+1;
        const centers=f.centers, segments=centers.length-1;
        const start=centers[0].clone().applyMatrix4(f.joint.matrix);
        // Take up slack out to the first reachable support, leaving the deck run seated.
        let end=Math.ceil(segments*.35);
        const length=f.geometry.parameters.path.getLength();
        while (end<segments && start.distanceTo(centers[end])>length*end/segments*.96) end++;
        const p=vec(), chord=vec(), base=vec(), previous=vec(), motorRotation=new T.Quaternion().setFromRotationMatrix(f.joint.matrix);
        // Lifted (a swerve pod raised off its chassis) the lead goes across at the motor's height first and
        // then down to where it plugs in, over the frame's rails rather than straight through them.
        const drop=T.MathUtils.clamp((start.y-centers[0].y)/.03,0,1);
        function centerAt(i,bend) {
            const t=i/end, weight=1-T.MathUtils.smoothstep(t,0,1);
            chord.lerpVectors(start,centers[end],T.MathUtils.lerp(t,T.MathUtils.smoothstep(t,0,.6),drop));
            chord.y=T.MathUtils.lerp(start.y,centers[end].y,T.MathUtils.lerp(t,T.MathUtils.smoothstep(t,.45,1),drop));
            base.copy(centers[i]).applyMatrix4(f.joint.matrix).lerp(centers[i],1-weight);
            if (bend<=1) return base.lerp(chord,1-bend);
            base.y-=(bend-1)*length*Math.sin(Math.PI*t)**2;
            return base;
        }
        function spanLength(bend) {
            previous.copy(start);
            let sum=0;
            for (let i=1;i<=end;i++) {
                const point=centerAt(i,bend);
                sum+=previous.distanceTo(point); previous.copy(point);
            }
            return sum;
        }
        const target=length*end/segments;
        let low=0, high=spanLength(1)>=target ? 1 : 2;
        for (let k=0;k<14;k++) {
            const mid=(low+high)/2;
            if (spanLength(mid)<target) low=mid; else high=mid;
        }
        const bend=(low+high)/2, rotation=new T.Quaternion(), identity=new T.Quaternion();
        const offsetAt=(i)=>i<=end ? centerAt(i,bend) : centers[i];
        const posed=f.posed;
        for (let i=0;i<=segments;i++) posed[i].copy(offsetAt(i));
        const oldTangent=vec(), newTangent=vec(), align=new T.Quaternion();
        for (let i=0;i<=segments;i++) {
            const center=posed[i];
            rotation.copy(identity).slerp(motorRotation,1-T.MathUtils.smoothstep(i/end,0,1));
            if (i>0 && i<end) {
                oldTangent.subVectors(centers[i+1],centers[i-1]).normalize().applyQuaternion(rotation);
                newTangent.subVectors(posed[i+1],posed[i-1]).normalize();
                rotation.premultiply(align.setFromUnitVectors(oldTangent,newTangent));
            }
            for (let j=0;j<radial;j++) {
                const index=i*radial+j;
                p.fromArray(f.original,index*3).applyMatrix4(f.piece.matrix).sub(centers[i])
                    .applyQuaternion(rotation).add(center).applyMatrix4(f.inverse);
                position.setXYZ(index,p.x,p.y,p.z);
            }
        }
        for (const tie of f.ties) {
            const index=tie.station*segments, i=Math.floor(index), j=Math.min(i+1,segments);
            const center=posed[i].clone().lerp(posed[j],index-i);
            rotation.copy(identity).slerp(motorRotation,1-T.MathUtils.smoothstep(index/end,0,1));
            if (j>i) {
                oldTangent.subVectors(centers[j],centers[i]).normalize().applyQuaternion(rotation);
                newTangent.subVectors(posed[j],posed[i]).normalize();
                rotation.premultiply(align.setFromUnitVectors(oldTangent,newTangent));
            }
            p.lerpVectors(centers[i],centers[j],index-i).applyQuaternion(rotation);
            tie.piece.joint.matrix.makeRotationFromQuaternion(rotation).setPosition(center.sub(p));
        }
        position.needsUpdate=true; f.geometry.computeVertexNormals(); f.geometry.computeBoundingSphere();
        f.last.copy(f.joint.matrix);
    }
}

// Both A301 plates are rectangular. Trace their outer edges only, leaving
// the aluminium, translucent acrylic and all the bores in their own finish.
function plateEdges(geometry) {
    // Each plate indexes a subset of the same CAD vertex buffer.
    const box = new T.Box3(), point = vec();
    for (const i of geometry.index.array) box.expandByPoint(point.fromBufferAttribute(geometry.attributes.position, i));
    const span = box.getSize(vec()), center = midpoint(box);
    // Thin strips keep their width on high-DPI displays where WebGL lines
    // would be a single device pixel. One draw call per plate.
    const edges = new T.InstancedMesh(new T.BoxGeometry(),
        new T.MeshBasicMaterial({color:0xb99bff, toneMapped:false}), 12);
    const width = span.length() * .0027, scale = vec(), local = new T.Matrix4();
    let n = 0;
    for (const [along, a, b] of [['x','y','z'], ['y','z','x'], ['z','x','y']]) {
        scale.setScalar(width);
        scale[along] += span[along];
        for (const u of [box.min, box.max]) for (const v of [box.min, box.max]) {
            point.copy(center);
            point[a] = u[a];
            point[b] = v[b];
            edges.setMatrixAt(n++, local.makeScale(scale.x, scale.y, scale.z).setPosition(point));
        }
    }
    edges.matrixAutoUpdate = false;
    edges.visible = false;
    return edges;
}

export async function inspect(model, words, entry, revision) {
    const stage = el('stage');
    const { renderer, software } = createRenderer();
    // Resolve fine teeth and thin shafts at a higher sample density, bounded
    // by a pixel budget on external monitors and software renderers.
    const quality = () => Math.min(Math.max(devicePixelRatio, 1.35), software ? 1.5 : 2.25,
        Math.sqrt((software ? 2500000 : 6000000) / Math.max(1, stage.clientWidth * stage.clientHeight)));
    let restingPixelRatio = quality();
    renderer.setPixelRatio(restingPixelRatio);
    renderer.localClippingEnabled = true;
    renderer.shadowMap.enabled = !software;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    // Neutral keeps the printed parts' colours as they are; ACES washed the blue and lavender toward grey.
    renderer.toneMapping = T.NeutralToneMapping;
    const canvas = renderer.domElement;
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', el('title').textContent + '. ' + words.keyboard);
    stage.prepend(canvas);
    canvas.addEventListener('webglcontextlost', () => {
        canvas.hidden = true;
        el('poster').hidden = el('status').hidden = false;
        el('tools').disabled = true;
        el('inspection').hidden = true;
        el('status').textContent = words.failed;
    });
    const modelDirectory = software ? 'models/software/' : 'models/';
    // The pod simulation reads the Kiwi V2 export.
    const directory = 'models/' + revision + '/' + (model==='kiwi-pod' ? 'kiwi-v2' : model) + '/';
    // The lightweight A301 export leaves gaps in the drive shaft and rim.
    // Its intact assembly also needs fewer draw calls after shell splitting.
    const url = model==='swerve' ? 'models/'+revision+'/a301-swerve/assembly.glb' :
        entry.imported ? directory+(software ? 'light.glb' : 'assembly.glb') : modelDirectory+model+'.glb';
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const [gltf,joints,record,plate] = await Promise.all([
        loader.loadAsync(url),
        entry.drive ? fetch(directory+'joints.json').then(r=>{if (!r.ok) throw Error('Missing CAD pivots');return r.json();}) : [],
        entry.imported ? fetch(directory+'asset.json').then(r=>{if (!r.ok) throw Error('Missing CAD revision');return r.json();}) : null,
        model==='kiwi-v2' ? loader.loadAsync('models/'+revision+'/kiwi-plate/assembly.glb') :
            model==='kiwi-v1' && software ? loader.loadAsync('models/'+revision+'/kiwi-v1-deck.glb') : null
    ]);
    // A swerve module dressed as it lies on the desk (`dressSwerve`): its plates, hardware and finishes.
    if (['swerve','kiwi-pod','gobilda-swerve'].includes(model)) await (await import('./trainui-room.js')).dressSwerve(gltf.scene,model);
    realistic(gltf.scene, {software});
    if (plate) realistic(plate.scene, {software});
    const { root, parts, batches, followers } = await readDetailedAssembly(gltf,entry,plate);
    if (model==='kiwi-pod') joints.splice(1);
    if (!batches.size) throw new Error('Empty CAD assembly');
    const bounds = root.box;
    const scene = new T.Scene();
    const simulation = entry.imported ? createImportedSimulation(model,joints,batches,bounds,scene,parts) : createSimulation(model,batches,bounds,scene);
    const bodyBounds=new T.Box3();
    for(const {pieces} of batches.values()) for(const piece of pieces)
        if(!piece.wiring && !piece.tourOnly) bodyBounds.union(piece.box);
    const size = bounds.getSize(vec()), center = midpoint(bodyBounds), span = Math.max(size.x, size.y, size.z);
    if (!software) {
        scene.environment = studio(renderer);
    }
    scene.environmentIntensity = .85;
    const key = new T.DirectionalLight(0xfff8eb, 1.65);
    key.position.copy(center).addScaledVector(new T.Vector3(-.85, 3.2, 1.2), span);
    key.target.position.copy(center);
    key.castShadow = !software;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -span*2, right: span*2, top: span*2, bottom: -span*2, near: span*.01, far: span*8 });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.normalBias = span * .001;
    key.shadow.radius = 3;
    const rim=new T.DirectionalLight(look.rim,software ? .73 : .52);
    rim.position.copy(center).addScaledVector(new T.Vector3(1.6,1.25,-1.8),span);
    rim.target.position.copy(center);
    scene.add(key,key.target,rim,rim.target,new T.HemisphereLight(0xfaf7ff,look.ground,software ? 1.12 : .48));
    const floor = new T.Mesh(new T.PlaneGeometry(span*20, span*20), new T.ShadowMaterial({ opacity: .17, depthWrite: false }));
    floor.rotation.x = -Math.PI/2;
    floor.position.set(center.x, bounds.min.y, center.z);
    floor.receiveShadow = true;
    if (software) {
        const tile = document.createElement('canvas');
        tile.width = tile.height = 64;
        const ctx = tile.getContext('2d');
        const wash = ctx.createRadialGradient(32,32,0,32,32,32);
        wash.addColorStop(0,'rgba(3,2,5,.55)');
        wash.addColorStop(1,'rgba(3,2,5,0)');
        ctx.fillStyle=wash; ctx.fillRect(0,0,64,64);
        floor.material = new T.MeshBasicMaterial({map:new T.CanvasTexture(tile),transparent:true,depthWrite:false});
        floor.scale.set(size.x/(span*13),size.z/(span*13),1);
    }
    scene.add(floor);
    // TrainUI XL hangs on a wall that runs far past it, flush with the case's back (its screen faces +z).
    const wall = model==='trainui-xl' ? new T.Mesh(new T.PlaneGeometry(span*60,span*60),new T.MeshStandardMaterial({color:0x2a2830,roughness:.95})) : null;
    if (wall) {
        wall.position.set(center.x,center.y,bounds.min.z-.0005);
        wall.receiveShadow = true;
        floor.visible = false;
        scene.add(wall);
    }
    bindMotorWiring(followers,batches);
    // The cables settle once in Jolt as it loads and are drawn where they came to rest; from then on
    // they go only where what they're plugged into goes.
    const assemblies=assemblyMotion(model,batches,followers,bounds,{physics:true,onReady:()=>{ pose(); render(); }});
    const diffuseMaterials = new Map();
    for (const batch of batches.values()) {
        if (software) {
            const source = batch.material;
            if (!diffuseMaterials.has(source)) diffuseMaterials.set(source,new T.MeshLambertMaterial({
                color:source.color,side:source.side,flatShading:source.flatShading,vertexColors:source.vertexColors,map:source.map,transparent:source.transparent,depthWrite:source.depthWrite,
                ...(source.emissiveMap && {emissiveMap:source.emissiveMap,emissive:source.emissive,emissiveIntensity:source.emissiveIntensity})
            }));
            batch.material = diffuseMaterials.get(source);
        }
        batch.solid = new T.InstancedMesh(batch.geometry, batch.material, batch.pieces.length);
        for (const piece of batch.pieces) if (piece.cncPlate) {
            piece.edges = plateEdges(batch.geometry);
            scene.add(piece.edges);
        }
        batch.solid.castShadow = batch.solid.receiveShadow = true;
        batch.solid.frustumCulled = false;
        batch.solid.userData.pieces = [];
        batch.material.clipShadows = true;
        scene.add(batch.solid);
        if(batch.pieces[0].cableRadius) {
            batch.material.emissive.copy(batch.material.color);
            batch.material.emissiveIntensity=.20;
        }
    }

    // OmniBot's and Kiwi V1's Pi touchscreens show their driver dashboards (pi-dashboards.js).
    const dashboard=fitDashboard(model,batches,simulation,renderer.capabilities.getMaxAnisotropy());
    if (entry.drive) floor.position.y=simulation.floorY;
    const restFloor=floor.position.clone();
    const plane = new T.Plane();
    // Nothing a shot isn't about is gone: it stays a faint outline of itself (floor-robots.js `GHOST`).
    const ghostMaterial = new T.MeshBasicMaterial({color:0x70818b,transparent:true,opacity:.09,depthWrite:false});
    const chassisContext=new T.MeshBasicMaterial({color:0x70818b,transparent:true,opacity:.17,depthWrite:false});
    const podContext=new T.MeshLambertMaterial({color:0x42484e,transparent:true,opacity:model==='swechanum' ? .74 : .42,depthWrite:false});
    const materials = new Set([chassisContext,podContext,ghostMaterial,...Array.from(batches.values(),b=>b.material)]);
    for (const batch of batches.values()) if (batch.plywood) materials.add(batch.plywood);
    let selected = null, clipped = false;
    function under(part, parent) {
        for (let p=part; p; p=p.parent) if (p===parent) return true;
        return false;
    }
    const categories = new Map();
    const categoriesByName = [
        ['cnc', /^(CNC (parts|plates)|top and bottom plates|PLATE(?:$|\())/i],
        ['printed', /^(3D printed parts|bolt cover)/i],
        ['cots', /^(COTS parts|(?:[0-9]{4}-[0-9]{4}-[0-9]{4})|A301 Alpha.*motor)/i]
    ];
    if (entry.family==='A301') for (const batch of batches.values()) for (const piece of batch.pieces) {
        let p=piece.part;
        while (p) {
            let category=categoriesByName.find(([,pattern])=>pattern.test(p.name));
            // A part inside a bought assembly (a goBILDA wheel's PLATE) is COTS, whatever its own name.
            for (let q=p.parent; category && category[0]!=='cots' && q; q=q.parent) {
                if (categoriesByName[2][1].test(q.name)) category=categoriesByName[2];
            }
            if (category) {
                if (!categories.has(category[0])) categories.set(category[0],new Set());
                categories.get(category[0]).add(piece.part);
                break;
            }
            p=p.parent;
        }
    }
    // What is isolated: a part and all under it, a set of parts (a category), or one body picked by a
    // double-click (a set holding that piece alone: an export's COMPOUND carries plates, tread and wheel
    // as one part, so a part would bring them all).
    function matchesSelection(piece) {
        return selected instanceof Set ? selected.has(piece) || selected.has(piece.part) : under(piece.part,selected);
    }
    const visibleBounds = new T.Box3(), displaced = new T.Box3();
    const transform = new T.Matrix4(), matrix = new T.Matrix4(), offset = vec();
    let steeringInspection=null;
    function pose() {
        poseMotorWiring(followers);
        assemblies.update(playing && model==='swerve' ? 0 : simulation.explosion,playing && !stepping && !calm && !reducedMotion.matches ? {body:simulation.body,time:performance.now()/1000,seconds:shownPose} : null);
        visibleBounds.makeEmpty();
        const manualSteer=!playing && !simulation.explosion && steeringInspection;
        const focusParts=manualSteer?.parts || simulation.shot.parts;
        const steeringPod=manualSteer?.pod || simulation.shot.steeringPod;
        // Fade just the parts that change between the two close-ups.
        const fade=manualSteer || selected ? 1 : simulation.shot.fade ?? 1, was=simulation.shot.was;
        const fading=(batch,key,solid) => {
            if (!batch[key]) {
                batch[key]=new T.InstancedMesh(batch.geometry,Object.assign(batch.solid.material.clone(),{transparent:true,depthWrite:false}),batch.pieces.length);
                // Three starts a new instance buffer at full capacity. This
                // batch is allocated mid-loop, after the per-frame count reset.
                batch[key].count=0;
                batch[key].frustumCulled=false; batch[key].userData.pieces=[];
                scene.add(batch[key]);
            }
            const mat=batch[key].material;
            mat.opacity=T.MathUtils.lerp(ghostMaterial.opacity,batch.solid.material.opacity,solid);
            mat.color.lerpColors(ghostMaterial.color,batch.solid.material.color,solid);
            return batch[key];
        };
        for (const batch of batches.values()) {
            if (batch.plywood) batch.solid.material=simulation.shot.phase==='forward' ? batch.plywood : batch.material;
            if ((selected || focusParts || (fade < 1 && was)) && !batch.ghost) {
                batch.ghost = new T.InstancedMesh(batch.geometry,ghostMaterial,batch.pieces.length);
                batch.ghost.frustumCulled = false;
                batch.ghost.userData.pieces = [];
                scene.add(batch.ghost);
            }
            if(batch.context) batch.context.count=0;
            if(batch.clear) batch.clear.count=0;
            if(batch.fadeIn) batch.fadeIn.count=0;
            if(batch.fadeOut) batch.fadeOut.count=0;
            batch.solid.count = 0;
            if (batch.ghost) {
                batch.ghost.count=0;
                batch.ghost.material=!selected && simulation.shot.phase==='mecanumMotors' ? podContext :
                    !selected && steeringPod && model==='swechanum' ? chassisContext : ghostMaterial;
            }
            for (const piece of batch.pieces) {
                if (piece.edges) piece.edges.visible = false;
                if ((piece.cue && (!playing || piece.cue!==lastPhase)) || piece.hidden || simulation.shot.hidden?.has(piece.part) || (piece.tourOnly && !playing) || (piece.inspectionOnly && playing)) continue;
                assemblies.transform(piece,transform).premultiply(simulation.body);
                matrix.multiplyMatrices(transform,piece.matrix);
                if (piece.edges && playing && lastPhase === 'machined') {
                    piece.edges.visible = true;
                    piece.edges.matrix.copy(matrix);
                    piece.edges.matrixWorldNeedsUpdate = true;
                }
                visibleBounds.union(displaced.copy(piece.box).applyMatrix4(transform));
                const ghost=selected ? !matchesSelection(piece) : !!focusParts && !focusParts.has(piece.part) && !focusParts.has(piece);
                let mesh = ghost ? batch.ghost : batch.solid;
                if (!selected && steeringPod && model==='swechanum' && piece.swervePod && piece.swervePod!==steeringPod)
                    mesh=batch.solid;
                const isolated=!selected && steeringPod && ghost && under(piece.part,steeringPod) ? podIsolation(piece.part) : null;
                if (isolated==='solid') mesh=batch.solid;
                else if (isolated) {
                    if(!batch.clear) {
                        batch.clear=new T.InstancedMesh(batch.geometry,Object.assign(batch.solid.material.clone(),{transparent:true,opacity:.24,depthWrite:false}),batch.pieces.length);
                        batch.clear.count=0;batch.clear.frustumCulled=false;batch.clear.userData.pieces=[];
                        scene.add(batch.clear);
                    }
                    mesh=batch.clear;
                }
                else if (!selected && steeringPod && under(piece.part,steeringPod)) {
                    let plate=false;
                    // Plates and hardware that don't steer (screws, nuts, standoffs, collars, e-clips, hubs) go fully clear; the drive's motor, shafts and gears stay as context.
                    for(let part=piece.part;part;part=part.parent) if(/plates?|panel|^Hardware$|^28\d\d-|91390A|screw|bolt|\bnut\b|collar|e-clip|^2303-/i.test(part.name)) plate=true;
                    if(piece.part.name==='COMPOUND') {
                        const size=piece.box.getSize(offset);
                        plate ||= size.y<.012 && Math.max(size.x,size.z)>.045;
                    }
                    if(plate && ghost) mesh=batch.ghost;
                    else if(ghost) {
                        if(!batch.context) {
                            batch.context=new T.InstancedMesh(batch.geometry,podContext,batch.pieces.length);
                            batch.context.count=0;batch.context.frustumCulled=false;batch.context.userData.pieces=[];
                            scene.add(batch.context);
                        }
                        mesh=batch.context;
                    }
                }
                if (fade<1 && (!was || was.has(piece.part) || was.has(piece))===ghost && (mesh===batch.solid || mesh===batch.ghost)) {
                    if (!fade) mesh=ghost ? batch.solid : batch.ghost;
                    else mesh=ghost ? fading(batch,'fadeOut',1-fade) : fading(batch,'fadeIn',fade);
                }
                mesh.userData.pieces[mesh.count] = piece;
                mesh.setMatrixAt(mesh.count++,matrix);
            }
            for (const mesh of [batch.solid,batch.ghost,batch.context,batch.clear,batch.fadeIn,batch.fadeOut]) if (mesh) {
                mesh.visible = mesh.count>0;
                if (mesh.visible) mesh.instanceMatrix.needsUpdate = true;
                mesh.boundingSphere = null;
            }
        }
        if (entry.drive) {
            floor.position.copy(restFloor).applyMatrix4(simulation.body);
            floor.position.y=restFloor.y;
        }
        floor.visible = !wall && simulation.explosion === 0 && !selected;
        renderer.shadowMap.needsUpdate = true;
    }

    const camera = new T.OrthographicCamera(-1,1,1,-1,span*.001,span*100);
    const orbit = new OrbitControls(camera,canvas);
    orbit.enablePan = false;
    // Not far out: the model never shrinks below most of the view.
    orbit.minZoom = .85;
    orbit.maxZoom = 6;
    orbit.maxPolarAngle = Math.PI*.96;
    // In toward the pointer; out from where the view is, drifting back to the model's middle as it goes,
    // so zooming out always ends on the whole model.
    canvas.addEventListener('wheel',event=>{
        orbit.zoomToCursor = event.deltaY<0;
        if (event.deltaY>0) {
            const back = vec().subVectors(center,orbit.target).multiplyScalar(.25);
            orbit.target.add(back); camera.position.add(back);
        }
    },{capture:true,passive:true});
    // On the wall the camera stays in front of it and short of the floor and ceiling, turning about the TrainUI.
    const roomAngles = new T.Spherical();
    function keepInRoom() {
        roomAngles.setFromVector3(vec().subVectors(camera.position,orbit.target));
        const theta=T.MathUtils.clamp(roomAngles.theta,-1.25,1.25), phi=T.MathUtils.clamp(roomAngles.phi,.4,Math.PI-.4);
        if (theta===roomAngles.theta && phi===roomAngles.phi) return;
        // The slow turn swings back from the wall instead of pressing on it.
        if (theta!==roomAngles.theta) orbit.autoRotateSpeed=-Math.sign(roomAngles.theta)*Math.abs(orbit.autoRotateSpeed);
        roomAngles.theta=theta; roomAngles.phi=phi;
        camera.position.setFromSpherical(roomAngles).add(orbit.target);
        camera.lookAt(orbit.target);
        camera.updateMatrixWorld(true);
    }
    if (wall) Object.assign(orbit,{minAzimuthAngle:-1.25,maxAzimuthAngle:1.25,minPolarAngle:.4});
    const homeDirection = (model==='mecanum' ? new T.Vector3(1.2,1.35,-1.4) : new T.Vector3(1.25,.82,1.4)).normalize();
    const homeAngles = new T.Spherical().setFromVector3(homeDirection);
    const projected = new T.Box3();
    let homeHeight = span, aspect = 1;
    let queued = false, playing = false, started = null, lastPhase = '';
    // A card per phase of the run beside the model (debrief.js), the run scrubbed by scrolling (`want`, its
    // clock eased after it); the project's own card once it ends.
    // Lifted in the room from a project's sheet (`project`, trainui-room.js `cadVisit`): that project's card, though the room
    // files the model under another (the Kiwi pod is the Coaxial Swerve's too).
    const asked = new URLSearchParams(location.search).get('project');
    // The design write-up and the individual Kiwi pod share geometry but use
    // different phrases. Keep the cue keys so both pages drive the same joints.
    if (model==='kiwi-pod' && asked==='coaxial-swerve-drive') {
        const quotes = {
            steer:'The drive and steering had to fit in a four inch cube',
            kiwiPower:'one motor for the wheel', kiwiSteering:'one servo for steering',
            kiwiBelt:'The drive belt slipped under load',
            kiwiBearing:'the HTD5 steering belt and main bearing held up'
        };
        words = {...words, debriefs: words.debriefs.map(d => d.model===model ? {...d, quote:quotes[d.phase] ?? d.quote} : d)};
    }
    const cards = debriefs(el('stage'), words, () => resize(), asked);
    cards.project(model);
    let clock = 0, tick = 0, want = 0, wordsAt = null, wordsShown = null;
    let idleTimer = 0, returning = null, tourTime = 0;
    // snapping: a view cube move in flight; pinned: a view picked on the cube stays
    // put instead of drifting home; autoRun: the simulation starting by itself.
    let snapping = null, pinned = false, autoRun = 0, cubeHeld = false;
    // With the portfolio's effects off the model only turns slowly on its own (about two
    // minutes a turn) until it is held, a view is picked or the simulation runs.
    const calm = document.documentElement.dataset.look === 'plain';
    let held = false, turnedAt = 0, touring = false;
    const turning = () => (calm || touring) &&!reducedMotion.matches && !playing && !returning && !snapping && !pinned && !cubeHeld && !held;
    // A browser that cannot keep up with playback (frames over 90 ms) is shown its key poses instead.
    const KEY_POSE = 1.5;
    let heavyFrames = 0, stepping = false, shownPose = -1;
    function setHeight(height) {
        camera.top = height/2; camera.bottom = -camera.top;
        camera.right = camera.top*aspect; camera.left = -camera.right;
        camera.updateProjectionMatrix();
    }
    // A triangular chassis leaves two corners of its rectangular envelope
    // empty. Fit its projected CAD silhouette once, keeping the orbit center
    // and the resting view consistent across portrait and landscape.
    let silhouette = null;
    const driveCells=new Map();
    const samplePoint=vec();
    // Cache small occupied regions to track the CAD silhouette through a
    // turn. Reprojecting these regions costs much less than visiting meshes.
    function cacheDriveFootprint(vertices,piece,indices) {
        const count=indices?.length ?? vertices.count;
        const step=Math.max(1,Math.floor(count/180));
        for (let n=0;n<count;n+=step) {
            samplePoint.fromBufferAttribute(vertices,indices ? indices[n] : n).applyMatrix4(piece.matrix);
            const col=Math.floor((samplePoint.x-bounds.min.x)*12/span);
            const row=Math.floor((samplePoint.z-bounds.min.z)*12/span);
            const k=col+row*32;
            if (!driveCells.has(k)) driveCells.set(k,new T.Box3());
            driveCells.get(k).expandByPoint(samplePoint);
        }
    }
    if (entry.imported) {
        camera.position.copy(center).addScaledVector(homeDirection,span*4);
        camera.lookAt(center);
        camera.updateMatrixWorld(true);
        const projectedVertex=vec(), view=new T.Matrix4(), outline=new T.Box3();
        for (const batch of batches.values()) {
            const vertices=batch.geometry.attributes.position;
            for (const piece of batch.pieces) {
                if (piece.tourOnly) continue;
                if (entry.drive) cacheDriveFootprint(vertices,piece,piece.shell ? batch.geometry.index.array : null);
                view.multiplyMatrices(camera.matrixWorldInverse,piece.matrix);
                if (piece.shell) {
                    for (const i of batch.geometry.index.array) outline.expandByPoint(projectedVertex.fromBufferAttribute(vertices,i).applyMatrix4(view));
                } else for (let i=0;i<vertices.count;i++) {
                    outline.expandByPoint(projectedVertex.fromBufferAttribute(vertices,i).applyMatrix4(view));
                }
            }
        }
        silhouette=new T.Vector3(2*Math.max(-outline.min.x,outline.max.x),2*Math.max(-outline.min.y,outline.max.y),0);
    }
    let homeExtent = silhouette;
    function homeView() {
        camera.position.copy(center).addScaledVector(homeDirection,span*4);
        camera.zoom = 1;
        orbit.target.copy(center);
        orbit.update();
        camera.updateMatrixWorld(true);
        if(!homeExtent) {
            projected.copy(bounds).applyMatrix4(camera.matrixWorldInverse);
            homeExtent=new T.Vector3(2*Math.max(-projected.min.x,projected.max.x),2*Math.max(-projected.min.y,projected.max.y),0);
        }
        homeHeight = Math.max(homeExtent.y,homeExtent.x/aspect)*1.16;
        setHeight(homeHeight);
    }
    function fitInspection() {
        // Preserve the product view until a service movement needs more room.
        projected.copy(visibleBounds).applyMatrix4(camera.matrixWorldInverse);
        const half = Math.max(projected.max.y,-projected.min.y,projected.max.x/aspect,-projected.min.x/aspect);
        setHeight(Math.max(homeHeight,half*2.16));
    }
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const direction = vec(), target = vec(), focus = vec(), extents = vec(), UP = new T.Vector3(0,1,0);
    // Look across the fork slots for wheel service and along the chassis hubs.
    const hingeView = new T.Vector3(1,1.5,Math.sign(homeDirection.z)*.85).normalize();
    const wheelView = model==='swerve' ? new T.Vector3(1,.48,-.95).normalize() :
        new T.Vector3(.88,.58,Math.sign(homeDirection.z)*1.35).normalize();
    const explodedView = new T.Vector3(.82,.9,Math.sign(homeDirection.z)*1.55).normalize();
    const transmissionView = (model==='omnibot' ? new T.Vector3(1.6,.38,.42) : new T.Vector3(1.65,.72,.70)).normalize();
    const splineView = new T.Vector3(-.47,.32,-1.55).normalize();
    // A close-up of a part keeps room round it (the part about three quarters of the view), so the model
    // stays the thing seen, never one piece filling the screen.
    const CLOSE_UP = 1.35;
    function heightFor(box) {
        projected.copy(box).applyMatrix4(camera.matrixWorldInverse).getSize(extents);
        return Math.max(extents.y,extents.x/aspect);
    }
    const driveProjection=new T.Matrix4(), cellBox=new T.Box3();
    function frameTour() {
        const {detail,wheel,overview,box}=simulation.shot;
        const serviceView=lastPhase==='mecanumPower' ? splineView : wheelView;
        if (reducedMotion.matches) {
            // Cut to the working parts without an animated camera move.
            const close=!!simulation.shot.parts || simulation.shot.underside>0;
            if (close) box.getCenter(orbit.target);
            else orbit.target.copy(center);
            direction.copy(close ? simulation.shot.direction || (entry.drive ? transmissionView : serviceView) : homeDirection);
            camera.position.copy(orbit.target).addScaledVector(direction,span*4);
            camera.lookAt(orbit.target);
            camera.updateMatrixWorld(true);
            if (close) setHeight(heightFor(box)*1.2);
            else fitInspection();
            return;
        }
        if (simulation.beats) {
            // The pod's view and framing are sampled at the same position as its joints.
            box.getCenter(focus);
            orbit.target.lerpVectors(center,focus,detail);
            camera.position.copy(orbit.target).addScaledVector(simulation.shot.direction,span*4);
            camera.lookAt(orbit.target);
            camera.updateMatrixWorld(true);
            setHeight(T.MathUtils.lerp(homeHeight,heightFor(box)*1.12,detail));
            return;
        }
        if (entry.drive) {
            target.copy(center).applyMatrix4(simulation.body);
            orbit.target.copy(target);
            camera.position.copy(target).addScaledVector(homeDirection,span*4);
            camera.lookAt(target);camera.updateMatrixWorld(true);
            driveProjection.multiplyMatrices(camera.matrixWorldInverse,simulation.body);
            projected.makeEmpty();
            for (const cell of driveCells.values()) projected.union(cellBox.copy(cell).applyMatrix4(driveProjection));
            const half=Math.max(projected.max.y,-projected.min.y,projected.max.x/aspect,-projected.min.x/aspect);
            const blend=T.MathUtils.smoothstep(Math.min(tourTime,simulation.duration-tourTime),0,.65);
            const wide=T.MathUtils.lerp(homeHeight,half*2.24,blend);
            if (detail) {
                box.getCenter(focus);
                target.lerp(focus,detail);
                direction.copy(homeDirection).lerp(simulation.shot.direction || transmissionView,detail).normalize();
                orbit.target.copy(target);
                camera.position.copy(target).addScaledVector(direction,span*4);
                camera.lookAt(target);camera.updateMatrixWorld(true);
            }
            setHeight(detail ? T.MathUtils.lerp(wide,heightFor(box)*CLOSE_UP,detail) : wide);
            return;
        }
        visibleBounds.getCenter(target);
        box.getCenter(focus);
        target.lerp(focus,detail);
        direction.copy(hingeView).lerp(serviceView,wheel);
        if(simulation.shot.opening) direction.lerp(simulation.shot.openingView,simulation.shot.opening).normalize();
        if(simulation.shot.underside) arcTo(direction,simulation.shot.direction,simulation.shot.underside);
        arcTo(direction,homeDirection,1-detail).lerp(explodedView,overview).normalize();
        orbit.target.copy(target);
        camera.position.copy(target).addScaledVector(direction,span*4);
        camera.lookAt(target);
        camera.updateMatrixWorld(true);
        const wideHeight = Math.max(homeHeight,heightFor(visibleBounds)*1.14);
        setHeight(T.MathUtils.lerp(wideHeight,heightFor(box)*CLOSE_UP,detail));
    }
    function cancelReturn() {
        clearTimeout(idleTimer);
        returning = null;
    }
    let manualCamera = null;
    const heldTarget = vec(), heldOffset = vec(), guidedAngles = new T.Spherical();
    function takeCamera() {
        cancelReturn();
        snapping = null;
        if (!playing) return;
        // Follow this point on the moving chassis while the viewer orbits it.
        manualCamera = {anchor:orbit.target.clone().applyMatrix4(matrix.copy(simulation.body).invert()), cue:null};
    }
    function releaseCamera() {
        if (playing && manualCamera) manualCamera.cue=lastPhase;
        else returnAfterRelease();
    }
    // The framing follows moving parts whose edges change speed abruptly, so the camera's target,
    // offset and zoom are run through a critically damped spring (about a tenth of a second behind),
    // frame-rate independent, instead of being set straight from each pose.
    const smooth = {on:false, time:0, target:vec(), offset:vec(), targetV:vec(), offsetV:vec(), height:0, heightV:0};
    const SMOOTH_OMEGA = 9;
    function damp(x, v, goal, dt) {
        const e = Math.exp(-SMOOTH_OMEGA*dt), carry = (v+SMOOTH_OMEGA*(x-goal))*dt;
        return [goal+(x-goal+carry)*e, (v-SMOOTH_OMEGA*carry)*e];
    }
    function smoothTour(time) {
        const dt = (time-smooth.time)/1000, offset = vec().subVectors(camera.position,orbit.target), height = 2*camera.top;
        if (!smooth.on || dt<=0 || dt>.25) {
            smooth.on = true;
            smooth.target.copy(orbit.target); smooth.offset.copy(offset); smooth.height = height;
            smooth.targetV.set(0,0,0); smooth.offsetV.set(0,0,0); smooth.heightV = 0;
        } else {
            for (const axis of ['x','y','z']) {
                [smooth.target[axis],smooth.targetV[axis]] = damp(smooth.target[axis],smooth.targetV[axis],orbit.target[axis],dt);
                [smooth.offset[axis],smooth.offsetV[axis]] = damp(smooth.offset[axis],smooth.offsetV[axis],offset[axis],dt);
            }
            [smooth.height,smooth.heightV] = damp(smooth.height,smooth.heightV,height,dt);
        }
        smooth.time = time;
        orbit.target.copy(smooth.target);
        camera.position.copy(smooth.target).add(smooth.offset);
        camera.lookAt(smooth.target);
        camera.updateMatrixWorld(true);
        setHeight(smooth.height);
    }
    function framePlayback(time) {
        if (!manualCamera) {
            frameTour();
            if (reducedMotion.matches || simulation.beats) smooth.on = false; else smoothTour(time);
            return;
        }
        const hold=manualCamera;
        heldTarget.copy(hold.anchor).applyMatrix4(simulation.body);
        heldOffset.subVectors(camera.position,orbit.target);
        if (!hold.angles && (hold.cue===null || hold.cue===lastPhase)) {
            camera.position.copy(heldTarget).add(heldOffset);
            orbit.target.copy(heldTarget);
            camera.updateMatrixWorld(true);
            return;
        }
        if (!hold.angles) {
            hold.angles=new T.Spherical().setFromVector3(heldOffset);
            hold.height=2*camera.top/camera.zoom;
            hold.start=time;
            camera.zoom=1;
        }
        frameTour();
        const t=reducedMotion.matches ? 1 : T.MathUtils.smoothstep(time-hold.start,0,650);
        if (t===1) { manualCamera=null; return; }
        guidedAngles.setFromVector3(heldOffset.subVectors(camera.position,orbit.target));
        const turn=guidedAngles.theta-hold.angles.theta;
        guidedAngles.theta=hold.angles.theta+Math.atan2(Math.sin(turn),Math.cos(turn))*t;
        guidedAngles.phi=T.MathUtils.lerp(hold.angles.phi,guidedAngles.phi,t);
        orbit.target.lerp(heldTarget,1-t);
        camera.position.setFromSpherical(guidedAngles).add(orbit.target);
        camera.lookAt(orbit.target);
        camera.updateMatrixWorld(true);
        setHeight(T.MathUtils.lerp(hold.height,2*camera.top,t));
    }
    function returnAfterRelease() {
        cancelReturn();
        if (playing || pinned || selected || clipped || simulation.explosion>0) return;
        idleTimer = setTimeout(() => {
            const start = new T.Spherical().setFromVector3(camera.position.clone().sub(center));
            const delta = homeAngles.theta-start.theta;
            const twists = Array.from(touched,m=>({m,angle:m.angle,spin:m.spin}));
            returning = {twists,start, turn:Math.atan2(Math.sin(delta), Math.cos(delta)), zoom:camera.zoom, time:performance.now()};
            render();
        },1500);
    }
    function updateReturn(time) {
        const t = T.MathUtils.smoothstep((time-returning.time)/550,0,1);
        const {start,turn,zoom} = returning;
        for (const {m,angle,spin} of returning.twists) {
            m.angle = angle*(1-t);
            m.spin = spin*(1-t);
        }
        if (returning.twists.length) manualPose();
        camera.position.setFromSphericalCoords(span*4,T.MathUtils.lerp(start.phi,homeAngles.phi,t),start.theta+turn*t).add(center);
        camera.zoom = T.MathUtils.lerp(zoom,1,t);
        camera.updateProjectionMatrix();
        orbit.update();
        if (t>=1) { returning=null; touched.clear(); steeringInspection=null; pose(); homeView(); }
    }
    const inspection = el('inspection');
    const inspectTools = el('inspect-tools');
    const component = el('component');
    const assembly = root.children.length===1 ? root.children[0] : root;
    const groups = assembly.children.filter(p=>!p.box.isEmpty());
    const platePart=plate && groups.find(p=>p.name==='Pocketed chassis plate');
    if (!groups.length && assembly.name) groups.push(assembly);
    component.add(new Option(words.allParts,''));
    for (const [category] of categories) component.add(new Option(words[category],'category-'+category));
    const podParts=new Set();
    for (const [index,items] of (simulation.podParts || []).entries()) {
        const list=document.createElement('optgroup');
        list.label='Pod '+(index+1)+', transmission';
        for (const [label,part] of items) {
            list.append(new Option(label,String(parts.indexOf(part))));
            podParts.add(part);
        }
        component.append(list);
    }
    groups.forEach(p=>{
        if (podParts.has(p)) return;
        if (categoriesByName.some(([key,pattern])=>categories.has(key) && pattern.test(p.name) &&
            /^(CNC (plates|parts)|COTS parts|3D printed parts)$/i.test(p.name))) return;
        const peers=groups.filter(other=>other.name===p.name);
        // (Each of several alike is one part, numbered: the second bolt is "Bolt 2", not a count.)
        const label=peers.length>1 ? p.name+' '+(peers.indexOf(p)+1) : p.name;
        const option=new Option(label,String(parts.indexOf(p)));
        if (p===platePart) component.insertBefore(option,component.children[1] || null);
        else component.add(option);
    });
    component.onchange = () => {
        selected = component.value==='picked' ? new Set([picked]) : component.value.startsWith('category-') ? categories.get(component.value.slice(9)) :
            component.value ? parts[Number(component.value)] : null;
        pose(); render();
    };
    if (platePart && new URLSearchParams(location.search).get('part')==='plate') {
        selected=platePart;
        component.value=String(parts.indexOf(selected));
    }
    function updateCut() {
        const axis = el('section').value.toLowerCase();
        el('cut-control').hidden = !axis;
        if (axis) {
            plane.normal.set(0,0,0);
            plane.normal[axis] = -1;
            plane.constant = T.MathUtils.lerp(visibleBounds.min[axis],visibleBounds.max[axis],Number(el('cut').value)/100);
        }
        if (Boolean(axis)!==clipped) {
            clipped = Boolean(axis);
            for (const mat of materials) { mat.clippingPlanes = clipped ? [plane] : []; mat.needsUpdate = true; }
        }
        renderer.shadowMap.needsUpdate = true;
        render();
    }
    el('cut').oninput = el('section').onchange = updateCut;
    function manualPose() {
        simulation.manual(Number(el('explode').value)/100);
        pose();
        updateCut();
        if (simulation.explosion>0) fitInspection();
        else setHeight(homeHeight);
        render();
    }
    el('explode').oninput = manualPose;
    function clearInspection() {
        selected = null;
        touched.clear(); steeringInspection=null;
        component.value = el('section').value = '';
        component.querySelector('[data-picked]')?.remove();
        el('cut').value = '50';
        el('explode').value = '0';
        updateCut();
    }
    const gestureHint=el('gesture-hint'), inspectionHint=gestureHint.textContent;
    function finish(keepCard=false) {
        cancelReturn();
        playing = false;
        tourTime = 0;
        if (renderer.getPixelRatio()!==restingPixelRatio) renderer.setPixelRatio(restingPixelRatio);
        started = snapping = null;
        pinned = false;
        orbit.maxPolarAngle = Math.PI*.96;
        el('run-drive').disabled = false;
        lastPhase = '';
        manualCamera = null; smooth.on = false;
        gestureHint.textContent=inspectionHint;
        el('run-drive').textContent = words.run;
        el('phase').textContent = '';
        if (keepCard) {
            cards.highlight(null);
            cards.shown(1);
        } else {
            cards.unscrub();
            cards.project(model);
        }
        inspectTools.disabled = false;
        clearInspection();
        simulation.reset();
        dashboard?.update(0,false);
        pose();
        homeView();
        render();
    }
    // A tour may open with a lead (a power study) played in real time. Otherwise every run lasts
    // 15 to 20 seconds: a longer tour plays faster, a shorter one slower.
    const lead = simulation.lead || 0;
    const pace = simulation.pace ?? simulation.duration/T.MathUtils.clamp(simulation.duration,15,19.5);
    // The first three seconds of a run swing the camera round and in onto the
    // moving robot, so the motion catches the eye before the tour settles.
    const swingOffset = vec();
    function openingSwing(ms) {
        if (reducedMotion.matches || ms>3400) return;
        // Eased in as well as out: the camera used to start at full speed.
        const e = T.MathUtils.smootherstep(ms,0,3000);
        swingOffset.subVectors(camera.position,orbit.target).applyAxisAngle(UP,(1-e)*1.15);
        camera.position.copy(orbit.target).add(swingOffset);
        camera.lookAt(orbit.target);
        camera.updateMatrixWorld(true);
        camera.zoom = .74+.26*e;
        camera.updateProjectionMatrix();
    }
    // The last 1.3 seconds of a run bring the camera back to the view it began
    // from, so the end of the run is where the model already stands.
    const endAngles = new T.Spherical();
    // `v` (unit) turned toward `to` by `k` of the angle between, along the arc: a straight blend of two near-opposite
    // views swings almost all the way at once halfway.
    const arcAxis=vec();
    function arcTo(v,to,k) {
        const angle=v.angleTo(to);
        if (k<=0 || angle<1e-4) return v;
        if (k>=1) return v.copy(to);
        arcAxis.crossVectors(v,to);
        if (arcAxis.lengthSq()<1e-10) arcAxis.set(0,1,0).cross(v);
        return v.applyAxisAngle(arcAxis.normalize(),angle*k);
    }
    function easeHome(seconds) {
        const left = (simulation.duration-seconds)/pace;
        if (left>1.3) return;
        const e = T.MathUtils.smoothstep(1-left/1.3,0,1);
        endAngles.setFromVector3(swingOffset.subVectors(camera.position,orbit.target));
        const turn = homeAngles.theta-endAngles.theta;
        orbit.target.lerp(center,e);
        camera.position.setFromSphericalCoords(endAngles.radius,T.MathUtils.lerp(endAngles.phi,homeAngles.phi,e),
            endAngles.theta+Math.atan2(Math.sin(turn),Math.cos(turn))*e).add(orbit.target);
        camera.lookAt(orbit.target);
        camera.updateMatrixWorld(true);
        camera.zoom = T.MathUtils.lerp(camera.zoom,1,e);
        camera.updateProjectionMatrix();
        setHeight(T.MathUtils.lerp(2*camera.top,homeHeight,e));
    }
    const snapAngles = new T.Spherical();
    function snapTo(direction, zoom, done) {
        takeCamera();
        pinned = true;
        const from = new T.Spherical().setFromVector3(swingOffset.subVectors(camera.position,orbit.target));
        const to = new T.Spherical().setFromVector3(swingOffset.fromArray(direction)).makeSafe();
        // The cube can look from underneath, past the orbit's usual limit.
        if (to.phi>orbit.maxPolarAngle) orbit.maxPolarAngle = Math.PI;
        const turn = to.theta-from.theta;
        snapping = {from, to, turn:Math.atan2(Math.sin(turn),Math.cos(turn)), zoom:camera.zoom, toZoom:zoom ?? camera.zoom, done, time:performance.now()};
        render();
    }
    function updateSnap(time) {
        const {from, to, turn} = snapping;
        const t = reducedMotion.matches ? 1 : 1-(1-Math.min(1,(time-snapping.time)/420))**3;
        snapAngles.set(from.radius, T.MathUtils.lerp(from.phi,to.phi,t), from.theta+turn*t);
        camera.position.setFromSpherical(snapAngles).add(orbit.target);
        camera.lookAt(orbit.target);
        camera.zoom = T.MathUtils.lerp(snapping.zoom,snapping.toZoom,t);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld(true);
        if (t<1) return;
        const {done} = snapping;
        snapping = null;
        orbit.update();
        releaseCamera();
        done?.();
    }
    const step = T.MathUtils.degToRad(15);
    const cube = createViewCube(stage, words, {
        view: key => snapTo(key),
        turn: (x, y) => {
            const angles = new T.Spherical().setFromVector3(swingOffset.subVectors(camera.position,orbit.target));
            angles.theta += x*step;
            angles.phi = T.MathUtils.clamp(angles.phi+y*step,1e-6,Math.PI-1e-6);
            snapTo(swingOffset.setFromSpherical(angles).toArray());
        },
        // Dragging the cube turns the camera as a drag on the model does.
        drag: (dx, dy) => {
            if (!cubeHeld) { takeCamera(); cubeHeld = true; }
            pinned = true;
            orbit.maxPolarAngle = Math.PI;
            const angles = new T.Spherical().setFromVector3(swingOffset.subVectors(camera.position,orbit.target));
            angles.theta -= dx*.012;
            angles.phi = T.MathUtils.clamp(angles.phi-dy*.012,1e-6,Math.PI-1e-6);
            camera.position.setFromSpherical(angles).add(orbit.target);
            orbit.update();
        },
        release: () => { cubeHeld = false; releaseCamera(); },
        home: () => snapTo(homeDirection.toArray(), 1, () => {
            pinned = false;
            orbit.maxPolarAngle = Math.PI*.96;
            if (!playing) { homeView(); render(); }
        })
    });
    let previousFrame=0, slowFrames=0;
    function render() {
        if (queued) return;
        queued = true;
        requestAnimationFrame(time => {
            queued = false;
            if (playing) {
                if (previousFrame) {
                    slowFrames=time-previousFrame>1000/24 ? slowFrames+1 : 0;
                    if (slowFrames===5 && clock!==want) renderer.setPixelRatio(Math.min(restingPixelRatio * .8,1));
                }
                if (previousFrame) heavyFrames=time-previousFrame>90 ? heavyFrames+1 : 0;
                // (Not while scrubbed: a key pose every 1.5 s jumped a scrolled run along, which read as choppy.)
                if (heavyFrames>=6 && !cards.scrubbing()) stepping=true;
                previousFrame=time;
                // Eased after the scroll, by the clock as at thirty frames; near enough, there.
                const follow=reducedMotion.matches ? 1 : 1-Math.exp(-Math.min(150,Math.max(1,time-tick))*(simulation.beats ? .018 : .009));
                clock+=(want-clock)*follow; tick=time;
                if (Math.abs(want-clock)<.002) clock=want;
                const q=clock/runLength;
                if (simulation.beats) cards.shown(cards.wordsAt(q),q);
                else {
                    if (wordsAt!==null) { wordsShown??=wordsAt; wordsShown+=(wordsAt-wordsShown)*follow; if (Math.abs(wordsAt-wordsShown)<1e-4) wordsShown=wordsAt; }
                    cards.shown(wordsAt===null ? q : wordsShown);
                }
                const wall=clock;
                let seconds=wall<lead ? wall : lead+(wall-lead)*pace;
                // At the end of a pod study, return the whole assembly to the
                // inspection tools. Leave the scrollbar live for reverse playback.
                const atFoot=simulation.beats && q>=1;
                const ended=atFoot || (seconds>=simulation.duration && wordsAt===null);
                seconds=Math.min(seconds,simulation.duration-.001);
                tourTime=seconds;
                const keyTime=stepping ? Math.floor(seconds/KEY_POSE)*KEY_POSE : seconds;
                if (ended) finish(atFoot);
                else if (stepping && keyTime===shownPose) { render(); return; }
                else {
                    shownPose=keyTime;
                    seconds=keyTime;
                    const phase = simulation.beats ? sampleBeat(q) : simulation.sample(seconds);
                    dashboard?.update(seconds,true);
                    if (phase!==lastPhase) {
                        el('phase').textContent = words[phase] || '';
                        lastPhase = phase;
                        cards.show(model,phase);
                    }
                    pose();
                    framePlayback(time);
                    if (!manualCamera && !simulation.beats) openingSwing(clock*1000);
                    if (wordsAt===null) easeHome(seconds);
                    else if (simulation.beats && !manualCamera && !reducedMotion.matches) {
                        const last=passages.at(-1);
                        // Ease out over the final third of the last passage.
                        if (last.to>last.from) easeHome(simulation.duration-pace*3.9*(1-q)/(last.to-last.from));
                    }
                }
            } else if (returning) updateReturn(time);
            if (turning()) {
                orbit.autoRotate = true;
                orbit.update(turnedAt ? Math.min(.1,(time-turnedAt)/1000) : 0);
                orbit.autoRotate = false;
                turnedAt = time;
            } else turnedAt = 0;
            if (snapping) updateSnap(time);
            if (wall) keepInRoom();
            // Never leave the reader looking at a low-resolution motion frame.
            if (playing && clock===want && renderer.getPixelRatio()!==restingPixelRatio) {
                renderer.setPixelRatio(restingPixelRatio);
                slowFrames=0;
            }
            renderer.render(scene,camera);
            cube?.sync(camera);
            // A scrolled pod is static at rest. Wake on input instead of submitting
            // another full set of instance matrices and shadow maps every frame.
            const moving=playing && (!simulation.beats || clock!==want || manualCamera?.angles);
            if (moving || returning || snapping || turning()) render();
            else previousFrame=0;
        });
    }
    // Its whole run in the clock's seconds: the scroll bar's length.
    const runLength = lead+Math.max(0,simulation.duration-lead)/pace+.001; // (a hair over: rounding left it short of the end)
    // Resume drawing when a wheel, finger or scrollbar moves the reading position.
    const scrolled = (p,run=p) => {
        if (!playing) {
            if (run>=1) { cards.shown(1); return; }
            // Text can already be at its lower limit while the last cue plays.
            // Keep the measured stops and the exact bar target when rewinding.
            cancelReturn();
            snapping=null;
            camera.zoom=1;
            clearInspection();
            inspectTools.disabled=true;
            el('run-drive').textContent=words.stop;
            gestureHint.textContent=words.playbackHint;
            clock=runLength;
            playing=true;
            previousFrame=0;
        }
        if (!queued && !previousFrame) tick=performance.now();
        wordsAt=p; want=run*runLength;
        render();
    };
    // A complete motion between the measured start and end of each quote.
    // Recompute those bounds only after the card has changed size or content.
    const passages=simulation.beats?.map(beat=>({
        beat,quote:words.debriefs.find(d=>d.model===model && d.phase===beat.key)?.quote
    }));
    let layout=null;
    function sampleBeat(q) {
        const placed=cards.places();
        if (placed!==layout) {
            layout=placed;
            for (const p of passages) {
                p.from=placed?.at.get(p.quote);
                p.to=placed?.end.get(p.quote);
            }
        }
        let t=0;
        if (q>0) for (const {beat,quote,from,to} of passages) {
            if (!(to>from)) continue;
            if (q<from) break;
            if (q<to) {
                const stop=beat.travel ? placed.settle.get(quote) : to;
                return simulation.sample(beat.start+beat.duration*Math.min(.999999,(q-from)/(stop-from)));
            }
            // Stay on the completed view until the next passage comes into view.
            t=beat.start+beat.duration-1e-6;
        }
        simulation.sample(t);
        return 'podRest';
    }
    // Where in the run (0 to 1) each phase that marks words starts, against those words (debrief.js `stops`). The
    // phases' times are found once by running the simulation through, unseen.
    let phasesAt=null;
    function readingStops() {
        if (passages) return passages.filter(p=>p.quote).map(({beat,quote})=>({quote,from:beat.start/simulation.duration,travel:beat.travel}));
        if (!phasesAt) {
            phasesAt=[];
            let last=null;
            for (let t=0;t<simulation.duration;t+=.1) { const phase=simulation.sample(t); if (phase!==last) { phasesAt.push([phase,t]); last=phase; } }
            simulation.reset();
        }
        const stops=[];
        for (const [phase,t] of phasesAt) {
            const quote=(words.debriefs || []).find(d => d.model===model && d.phase===phase)?.quote;
            if (quote && !stops.some(s => s.quote===quote)) stops.push({quote,from:(t<lead ? t : lead+(t-lead)/pace)/runLength});
        }
        // (A debrief of phase "end" marks the words the run is over by.)
        const end=(words.debriefs || []).find(d => d.model===model && d.phase==='end')?.quote;
        if (end) stops.push({quote:end,from:1});
        return stops;
    }
    // Its run from the top every time its card is opened (Aloe: a card read to its end opened again at its end).
    function startRun() { el('run-drive').onclick(null,0); }
    el('run-drive').onclick = (event,from=0) => {
        clearTimeout(autoRun);
        if (playing) {
            finish();
            return;
        }
        cancelReturn();
        inspectTools.disabled = true;
        clearInspection();
        const stops=readingStops();
        simulation.reset();
        homeView();
        previousFrame=slowFrames=heavyFrames=0;
        stepping=false; shownPose=-1;
        cards.project(model); clock=from;
        // It plays as far as it is scrolled, from where it is picked up.
        want=from;
        cards.scrub(runLength,scrolled,from/runLength,!!simulation.beats);
        cards.stops(stops);
        wordsAt=wordsShown=from/runLength;
        started=tick=performance.now();
        playing = true;

        gestureHint.textContent=words.playbackHint;
        el('run-drive').textContent = words.stop;
        render();
    };
    const ray = new T.Raycaster();
    function pick(event) {
        const box = canvas.getBoundingClientRect();
        ray.setFromCamera(new T.Vector2((event.clientX-box.left)/box.width*2-1,1-(event.clientY-box.top)/box.height*2),camera);
        const solids = Array.from(batches.values(),b=>b.solid).filter(mesh=>mesh.visible);
        const hits = ray.intersectObjects(solids,false).filter(h=>!clipped || plane.distanceToPoint(h.point)>=0);
        // During a run a wheel anywhere under the pointer is the one grabbed, not the ring or frame before it.
        const pieceOf = h=>h.object.userData.pieces[h.instanceId];
        const hit = (playing && hits.find(h=>pieceOf(h)?.spinModule)) || hits[0];
        if (hit) return {piece:pieceOf(hit),point:hit.point};
    }
    let drag = null, tap = null, completedTap=null, firstPart=null, picked=null, release=0;
    const showAll = () => { component.value=''; component.querySelector('[data-picked]')?.remove(); component.onchange(); };
    const touched = new Set();
    canvas.addEventListener('pointerdown',event=>{
        drag=tap=completedTap=null;
        if (!event.isPrimary || event.button!==0 || event.shiftKey || event.ctrlKey || event.metaKey) return;
        // During a run, a module still whole (`free`, set by its simulation each frame) is worked by hand
        // on top of the run (`byHand`): its wheel turned, its pod steered. Opened, it is left to the run.
        if (playing) {
            const hit=pick(event), piece=hit?.piece, m=piece && (piece.spinModule || piece.steerModule);
            if (!m?.free) return;
            const spin=!!piece.spinModule, joint=piece.dragJoint || (spin ? (m.axle || m.wheel) : (m.hinge || m.steer));
            if (!joint || (!spin && m.hinge)) return;
            // (The joints stand in the model's own frame; the run's `body` carries it about.)
            const parent=joint.parent?.matrix || new T.Matrix4();
            const origin=joint.origin.clone().applyMatrix4(parent).applyMatrix4(simulation.body), axis=joint.axis.clone().transformDirection(parent).transformDirection(simulation.body);
            const tangent=axis.cross(hit.point.clone().sub(origin));
            const a=hit.point.clone().project(camera), b=hit.point.clone().add(tangent).project(camera);
            const gain=new T.Vector2((b.x-a.x)*canvas.clientWidth/2,(a.y-b.y)*canvas.clientHeight/2);
            if (gain.length()<16) gain.set(60,0);
            const hand=m.byHand ??= {spin:0,angle:0};
            drag={id:event.pointerId,x:event.clientX,y:event.clientY,m,spin,live:true,gain:gain.multiplyScalar((spin ? piece.driveRatio ?? 1 : 1)/gain.lengthSq()),from:spin ? hand.spin : hand.angle};
            event.stopImmediatePropagation();
            try { canvas.setPointerCapture(event.pointerId); } catch {}
            return;
        }
        cancelReturn();
        const hit = pick(event);
        tap={id:event.pointerId,x:event.clientX,y:event.clientY,part:hit?.piece.part,piece:hit?.piece};
        if (!hit) return;
        const {piece,point} = hit;
        const m = piece.spinModule || piece.steerModule || piece.pivotModule;
        if (!m || simulation.explosion>0) return;
        const spin = !!piece.spinModule;
        const joint = piece.dragJoint || (spin ? (m.axle || m.wheel) : (m.hinge || m.steer));
        const parent = joint.parent?.matrix || simulation.body;
        const origin = joint.origin.clone().applyMatrix4(parent);
        const axis = joint.axis.clone().transformDirection(parent);
        const tangent = axis.cross(point.clone().sub(origin));
        const a = point.clone().project(camera), b = point.clone().add(tangent).project(camera);
        const gain = new T.Vector2((b.x-a.x)*canvas.clientWidth/2,(a.y-b.y)*canvas.clientHeight/2);
        if (gain.length()<16) gain.set(60,0);
        steeringInspection=null;
        if(!spin && m.steer) {
            let pod=piece.part;
            while(pod && !/^(A301 Ratchet Swerve|New Moduel v1)/i.test(pod.name)) pod=pod.parent;
            if(pod) {
                const parts=m.steeringParts || new Set([...batches.values()].flatMap(b=>b.pieces)
                    .filter(p=>p.steerModule===m || p.joint===m.wheel || p.joint===m.drop));
                steeringInspection={pod,parts};
            }
        }
        drag={id:event.pointerId,x:event.clientX,y:event.clientY,m,spin,gain:gain.multiplyScalar((piece.pivotModule ? m.outward : piece.driveRatio ?? 1)/gain.lengthSq()),from:spin?m.spin:m.angle};
    },true);
    canvas.addEventListener('pointermove',event=>{
        if (tap && Math.hypot(event.clientX-tap.x,event.clientY-tap.y)>4) tap=null;
        if (!drag || drag.id!==event.pointerId) return;
        event.stopImmediatePropagation();
        if (tap) return;
        const delta=(event.clientX-drag.x)*drag.gain.x+(event.clientY-drag.y)*drag.gain.y;
        if (drag.live) {
            canvas.style.cursor='grabbing';
            if (drag.m.free) (drag.m.byHand ??= {spin:0,angle:0})[drag.spin ? 'spin' : 'angle']=drag.from+delta;
            render();
            return;
        }
        if (drag.spin) drag.m.spin=drag.from+delta;
        else if (drag.m.hinge) drag.m.angle=T.MathUtils.clamp(drag.from+delta,0,T.MathUtils.degToRad(65));
        else drag.m.angle=drag.from+delta;
        touched.add(drag.m);
        manualPose();
    },true);
    canvas.addEventListener('pointerup',event=>{
        completedTap=tap?.id===event.pointerId ? tap : null;
        drag=tap=null;
    },true);
    canvas.addEventListener('click',event=>{
        const click=completedTap;
        completedTap=null;
        if(!click || playing || event.button!==0) { firstPart=null; return; }
        const piece=click.piece;
        // A double-click isolates the one body under it; a single click (not the first of a double)
        // while one is isolated shows everything again, wherever it lands.
        clearTimeout(release);
        if(event.detail===1) {
            firstPart=piece;
            if(selected) release=setTimeout(showAll,280);
            return;
        }
        if(event.detail!==2 || !piece || piece!==firstPart) return;
        component.querySelector('[data-picked]')?.remove();
        const option=new Option(piece.part.name,'picked');
        option.dataset.picked=''; component.add(option);
        picked=piece;
        component.value='picked';
        component.onchange();
    });
    canvas.addEventListener('pointercancel',()=>{drag=tap=completedTap=firstPart=null;},true);
    // Over the desk only the X or Escape set it back down: a click off it, its run going, does nothing.
    canvas.addEventListener('wheel',()=>{tap=completedTap=firstPart=null;},{capture:true,passive:true});
    inspectTools.addEventListener('input',cancelReturn);
    inspectTools.addEventListener('change',cancelReturn);
    el('reset').onclick=finish;
    orbit.addEventListener('change',render);
    orbit.addEventListener('start',takeCamera);
    orbit.addEventListener('end',releaseCamera);
    orbit.addEventListener('start',()=>{ held=true; });
    orbit.addEventListener('end',()=>{ held=false; render(); });
    canvas.addEventListener('keydown',event => {
        if (!event.key.startsWith('Arrow')) return;
        event.preventDefault();
        takeCamera();
        const angles = new T.Spherical().setFromVector3(camera.position.clone().sub(orbit.target));
        if (event.key==='ArrowLeft') angles.theta-=.12;
        if (event.key==='ArrowRight') angles.theta+=.12;
        if (event.key==='ArrowUp') angles.phi-=.12;
        if (event.key==='ArrowDown') angles.phi+=.12;
        angles.phi=T.MathUtils.clamp(angles.phi,.02,orbit.maxPolarAngle);
        camera.position.setFromSpherical(angles).add(orbit.target);
        orbit.update();
        releaseCamera();
    });
    document.addEventListener('visibilitychange',() => { if (!document.hidden && playing) render(); });
    canvas.addEventListener('webglcontextlost',() => { if (playing) finish(); });
    let framed = false;
    function resize() {
        const w = stage.clientWidth, h = stage.clientHeight;
        if (!w || !h) return;
        // Framed in what a card beside it leaves free (debrief.js), the view going on under the card.
        const free = cards.free(w,h);
        aspect = free.width/free.height;
        cards.offset(camera,w,h);
        restingPixelRatio = quality();
        if (renderer.getPixelRatio()!==restingPixelRatio) renderer.setPixelRatio(restingPixelRatio);
        renderer.setSize(w,h,false);
        if (!framed) {
            homeView();
            framed = true;
        } else {
            // Resize the orthographic window, keeping the current camera pose,
            // zoom and any guided move in the same proportion to the assembly.
            const previousHeight = homeHeight;
            homeHeight = Math.max(homeExtent.y,homeExtent.x/aspect)*1.16;
            const factor = homeHeight / previousHeight;
            setHeight(2 * camera.top * factor);
            smooth.height *= factor;
            smooth.heightV *= factor;
            if (manualCamera?.angles) manualCamera.height *= factor;
        }
        render();
    }
    const envelope = record?.envelopeMm?.map(Math.round) || gltf.scene.children[0]?.userData.assemblyEnvelopeMm || size.toArray().map(n => Math.round(n*1000));
    el('dimensions').textContent = envelope.join(' × ') + ' mm';
    inspection.hidden=false;
    pose();
    resize();
    new ResizeObserver(resize).observe(stage);
    // Three seconds after View 3D CAD was pressed the simulation starts by
    // itself, whatever the visitor is doing with the model.
    // Over the desk (`inRoom`) it waits for the desk, which first brings the module into this
    // opening view (`cadPose`: the camera's turn, the point it looks at and the height it takes in).
    if (document.documentElement.hasAttribute('data-in-room')) {
        // The desk hands the model off at the same angle and scale as its resting view.
        window.cadPose = {quat: camera.quaternion.toArray(), center: orbit.target.toArray(), height: 2*camera.top, rotX: gltf.scene.rotation.x};
        window.cadProgress = cards.progress;
        window.cadStart = (progress=0) => {
            if (!playing && (simulation.beats || !reducedMotion.matches)) {
                startRun();
                if (progress > 0) { cards.seek(progress); clock = want; }
            }
        };
        // The differential pod has no drive, but a run of its own (diffy-swerve.js `diffyPodTour`) to start again.
        if (model==='gobilda-swerve') el('tools').hidden=false;
    } else if (!el('tools').hidden && !reducedMotion.matches && !calm) {
        autoRun = setTimeout(() => {
            if (!playing) startRun();
        }, Math.max(0,3000-performance.now()));
    }
    // An assembly with no drive to run tours itself instead: three seconds in it turns slowly,
    // comes apart into its sub-assemblies, holds, and goes back together over 16 seconds,
    // unless the visitor takes hold of it or touches a tool first.
    // (Over the desk the pod runs its simulation instead.)
    if (entry.imported && !entry.drive && !entry.single && !reducedMotion.matches && !calm && !document.documentElement.hasAttribute('data-in-room')) {
        const begin = performance.now()+3000;
        let stopped = false;
        const stop = () => { stopped=true; if (!touring) return; touring=false; el('explode').value='0'; manualPose(); };
        stage.addEventListener('pointerdown',stop,{once:true});
        inspectTools.addEventListener('input',stop,{once:true});
        let shown = -1;
        const step = time => {
            if (stopped) return;
            if (time>=begin && !touring) { touring=true; render(); }
            requestAnimationFrame(step);
            if (time<begin) return;
            const t = (time-begin)/1000;
            // One run, as the drive tours: apart, back together, and done in the starting pose.
            if (t>=16) { stop(); return; }
            const value = Math.round(100*(t<8 ? T.MathUtils.smootherstep(t,2,6) : 1-T.MathUtils.smootherstep(t,10,14)));
            if (value===shown) return;
            shown = value; el('explode').value = String(value); manualPose();
        };
        requestAnimationFrame(step);
    }
    orbit.autoRotateSpeed = .5;
    if (calm && !reducedMotion.matches) render();
}
