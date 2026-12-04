import * as T from 'three';
import { OrbitControls } from './vendor/controls/OrbitControls.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { RoomEnvironment } from './vendor/environments/RoomEnvironment.js';
import { MeshoptDecoder } from './vendor/meshopt_decoder.module.js';
import { createSimulation, solidGeometries } from './drivetrain.js';

import { createImportedSimulation } from './holonomic.js';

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

// Preserve the named STEP hierarchy while batching repeated fasteners and other
// shared geometry. Each draw instance still maps to its original CAD component.
function readAssembly(gltf,entry,plate) {
    const root = { name: '', children: [], box: new T.Box3() };
    const parts = [], batches = new Map();
    const shellCache = new Map();
    const vertex = vec();
    // These Fusion exports share a Z-up working orientation after translation.
    // Put their original vertical axis along the viewer's Y-up floor normal.
    gltf.scene.rotation.x = entry.imported && entry.id!=='omnibot' ? 0 : -Math.PI/2;
    gltf.scene.updateMatrixWorld(true);
    function addPart(name,parent) {
        const part={name,parent,children:[],box:new T.Box3()};
        parent.children.push(part);
        parts.push(part);
        return part;
    }
    function walk(node, parent, asset) {
        const index = asset.parser.associations.get(node)?.nodes;
        const name = asset.parser.json.nodes[index]?.name;
        let part = parent;
        if (name) {
            part = addPart(asset===plate && parent===root.children[0] ? 'Pocketed chassis plate' : name.trim(),parent);
        }
        if (node.isMesh) {
            let shells = [node.geometry];
            const kiwiFrame=entry.id==='kiwi-v2' && part.name==='COMPOUND' && part.parent?.parent===root;
            const omniWheel=entry.id==='omnibot' && part.name==='COMPOUND' && part.parent?.name==='Omni wheel better';
            if (kiwiFrame || omniWheel || (!entry.imported && /^(COMPOUND|Always needed)/i.test(part.name))) {
                if (!shellCache.has(node.geometry)) shellCache.set(node.geometry,solidGeometries(node.geometry));
                shells = shellCache.get(node.geometry);
            }
            for (const geometry of shells) {
                const box = new T.Box3(), position = geometry.attributes.position;
                if (shells.length===1) box.setFromObject(node,true);
                else for (const index of geometry.index.array) {
                    box.expandByPoint(vertex.fromBufferAttribute(position,index).applyMatrix4(node.matrixWorld));
                }
                const extent=box.getSize(vec());
                // Three tall perimeter rails share a CAD compound with the
                // 6.35 mm plate and the two much smaller odometry mounts.
                if (kiwiFrame && extent.y>.035 && extent.x>.18 && extent.z>.12) continue;
                // The pocketed STEP uses the same three mounting axes and Y datum.
                if (kiwiFrame && extent.x>.4 && extent.y<.007 && extent.z>.3) continue;
                const owner=kiwiFrame ? addPart('Odometry mount · '+(extent.x>extent.z ? 'transverse' : 'longitudinal'),part.parent) : part;
                const piece = { part:owner, box, shell:shells.length>1, matrix: node.matrixWorld.clone() };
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
    return { root, parts: parts.filter(part => !part.box.isEmpty()), batches };
}

export async function inspect(model, words, entry, revision) {
    const stage = el('stage');
    const { renderer, software } = createRenderer();
    const restingPixelRatio=Math.min(devicePixelRatio, software ? 1.35 : 1.75);
    renderer.setPixelRatio(restingPixelRatio);
    renderer.localClippingEnabled = true;
    renderer.shadowMap.enabled = !software;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.toneMapping = T.ACESFilmicToneMapping;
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
    const directory = 'models/' + revision + '/' + model + '/';
    const url = entry.imported ? directory+(software ? 'light.glb' : 'assembly.glb') : modelDirectory+model+'.glb';
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const [gltf,joints,record,plate] = await Promise.all([
        loader.loadAsync(url),
        entry.drive ? fetch(directory+'joints.json').then(r=>{if (!r.ok) throw Error('Missing CAD pivots');return r.json();}) : [],
        entry.imported ? fetch(directory+'asset.json').then(r=>{if (!r.ok) throw Error('Missing CAD revision');return r.json();}) : null,
        model==='kiwi-v2' ? loader.loadAsync('models/'+revision+'/kiwi-plate/'+(software?'light.glb':'assembly.glb')) : null
    ]);
    const { root, parts, batches } = readAssembly(gltf,entry,plate);
    if (!batches.size) throw new Error('Empty CAD assembly');
    const bounds = root.box;
    const size = bounds.getSize(vec()), center = midpoint(bounds), span = Math.max(size.x, size.y, size.z);
    const scene = new T.Scene();
    if (!software) {
        const room = new RoomEnvironment();
        const generator = new T.PMREMGenerator(renderer);
        scene.environment = generator.fromScene(room, .04).texture;
        room.dispose();
        generator.dispose();
    }
    scene.environmentIntensity = .85;
    const key = new T.DirectionalLight(0xfff8eb, 1.65);
    key.position.copy(center).addScaledVector(new T.Vector3(-.85, 3.2, 1.2), span);
    key.target.position.copy(center);
    key.castShadow = !software;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -span*2, right: span*2, top: span*2, bottom: -span*2, near: span*.01, far: span*8 });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.normalBias = span * .001;
    key.shadow.radius = 3;
    const rim=new T.DirectionalLight(0xd8c6ff,software ? .73 : .52);
    rim.position.copy(center).addScaledVector(new T.Vector3(1.6,1.25,-1.8),span);
    rim.target.position.copy(center);
    scene.add(key,key.target,rim,rim.target,new T.HemisphereLight(0xfaf7ff,0x6a606e,software ? 1.12 : .48));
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
    const simulation = entry.imported ? createImportedSimulation(model,joints,batches,bounds,scene,parts) : createSimulation(model,batches,bounds,scene);
    const diffuseMaterials = new Map();
    for (const batch of batches.values()) {
        if (software) {
            const source = batch.material;
            if (!diffuseMaterials.has(source)) diffuseMaterials.set(source,new T.MeshLambertMaterial({
                color:source.color,side:source.side,vertexColors:source.vertexColors
            }));
            batch.material = diffuseMaterials.get(source);
        }
        batch.solid = new T.InstancedMesh(batch.geometry, batch.material, batch.pieces.length);
        batch.solid.castShadow = batch.solid.receiveShadow = true;
        batch.solid.frustumCulled = false;
        batch.solid.userData.pieces = [];
        batch.material.clipShadows = true;
        scene.add(batch.solid);
        batch.material.roughness = .4;
        batch.material.metalness = .55;
    }

    if (entry.drive) floor.position.y=simulation.floorY;
    const restFloor=floor.position.clone();
    const plane = new T.Plane();
    const ghostMaterial = new T.MeshBasicMaterial({color:0x70818b,transparent:true,opacity:.02,depthWrite:false});
    const materials = new Set([ghostMaterial,...Array.from(batches.values(),b=>b.material)]);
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
            const category=categoriesByName.find(([,pattern])=>pattern.test(p.name));
            if (category) {
                if (!categories.has(category[0])) categories.set(category[0],new Set());
                categories.get(category[0]).add(piece.part);
                break;
            }
            p=p.parent;
        }
    }
    function matchesSelection(part) {
        return selected instanceof Set ? selected.has(part) : under(part,selected);
    }
    const visibleBounds = new T.Box3(), displaced = new T.Box3();
    const transform = new T.Matrix4(), matrix = new T.Matrix4(), offset = vec();
    function pose() {
        visibleBounds.makeEmpty();
        const focusParts=simulation.shot.parts;
        for (const batch of batches.values()) {
            if ((selected || focusParts) && !batch.ghost) {
                batch.ghost = new T.InstancedMesh(batch.geometry,ghostMaterial,batch.pieces.length);
                batch.ghost.frustumCulled = false;
                batch.ghost.userData.pieces = [];
                scene.add(batch.ghost);
            }
            batch.solid.count = 0;
            if (batch.ghost) batch.ghost.count = 0;
            for (const piece of batch.pieces) {
                if ((piece.tourOnly && !playing) || (piece.inspectionOnly && playing)) continue;
                if (piece.alternative && !(selected && under(selected,piece.alternative))) continue;
                transform.copy(simulation.body);
                if (piece.joint) transform.multiply(piece.joint.matrix);
                matrix.multiplyMatrices(transform,piece.matrix);
                visibleBounds.union(displaced.copy(piece.box).applyMatrix4(transform));
                const ghost=(selected && !matchesSelection(piece.part)) || (focusParts && !focusParts.has(piece.part));
                const mesh = ghost ? batch.ghost : batch.solid;
                mesh.userData.pieces[mesh.count] = piece;
                mesh.setMatrixAt(mesh.count++,matrix);
            }
            for (const mesh of [batch.solid,batch.ghost]) if (mesh) {
                mesh.visible = mesh.count>0;
                mesh.instanceMatrix.needsUpdate = true;
                mesh.boundingSphere = null;
            }
        }
        if (entry.drive) {
            floor.position.copy(restFloor).applyMatrix4(simulation.body);
            floor.position.y=restFloor.y;
        }
        floor.visible = simulation.explosion === 0 && !selected;
        renderer.shadowMap.needsUpdate = true;
    }

    const camera = new T.OrthographicCamera(-1,1,1,-1,span*.001,span*100);
    const orbit = new OrbitControls(camera,canvas);
    orbit.enablePan = false;
    orbit.minZoom = .45;
    orbit.maxZoom = 6;
    orbit.maxPolarAngle = Math.PI*.96;
    const homeDirection = (model==='mecanum' ? new T.Vector3(1.2,1.35,-1.4) : new T.Vector3(1.25,.82,1.4)).normalize();
    const homeAngles = new T.Spherical().setFromVector3(homeDirection);
    const projected = new T.Box3();
    let homeHeight = span, aspect = 1;
    let queued = false, playing = false, started = null, lastPhase = '';
    let idleTimer = 0, returning = null, stopping = null, tourTime = 0;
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
                if (piece.alternative || piece.tourOnly) continue;
                if (entry.drive) cacheDriveFootprint(vertices,piece,piece.shell ? batch.geometry.index.array : null);
                view.multiplyMatrices(camera.matrixWorldInverse,piece.matrix);
                if (piece.shell) {
                    for (const i of batch.geometry.index.array) outline.expandByPoint(projectedVertex.fromBufferAttribute(vertices,i).applyMatrix4(view));
                } else for (let i=0;i<vertices.count;i++) {
                    outline.expandByPoint(projectedVertex.fromBufferAttribute(vertices,i).applyMatrix4(view));
                }
            }
        }
        silhouette=outline.getSize(vec());
        const mid=outline.getCenter(vec());
        center.addScaledVector(vec().setFromMatrixColumn(camera.matrixWorld,0),mid.x)
              .addScaledVector(vec().setFromMatrixColumn(camera.matrixWorld,1),mid.y);
    }
    function homeView() {
        camera.position.copy(center).addScaledVector(homeDirection,span*4);
        camera.zoom = 1;
        orbit.target.copy(center);
        orbit.update();
        camera.updateMatrixWorld(true);
        const extent = silhouette || projected.copy(bounds).applyMatrix4(camera.matrixWorldInverse).getSize(offset);
        homeHeight = Math.max(extent.y,extent.x/aspect)*1.16;
        setHeight(homeHeight);
    }
    function fitInspection() {
        // Preserve the product view until a service movement needs more room.
        projected.copy(visibleBounds).applyMatrix4(camera.matrixWorldInverse);
        const half = Math.max(projected.max.y,-projected.min.y,projected.max.x/aspect,-projected.min.x/aspect);
        setHeight(Math.max(homeHeight,half*2.16));
    }
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const direction = vec(), target = vec(), focus = vec(), extents = vec();
    // Look across the fork slots for wheel service and along the chassis hubs.
    const hingeView = new T.Vector3(1,1.5,Math.sign(homeDirection.z)*.85).normalize();
    const wheelView = model==='swerve' ? new T.Vector3(1,.48,-.95).normalize() :
        new T.Vector3(.88,.58,Math.sign(homeDirection.z)*1.35).normalize();
    const explodedView = new T.Vector3(.82,.9,Math.sign(homeDirection.z)*1.55).normalize();
    const transmissionView = new T.Vector3(1.65,.72,.70).normalize();
    function heightFor(box) {
        projected.copy(box).applyMatrix4(camera.matrixWorldInverse).getSize(extents);
        return Math.max(extents.y,extents.x/aspect);
    }
    const driveProjection=new T.Matrix4(), cellBox=new T.Box3();
    function frameTour() {
        if (entry.drive && !reducedMotion.matches) {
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
            const {detail,box}=simulation.shot;
            if (detail) {
                box.getCenter(focus);
                target.lerp(focus,detail);
                direction.copy(homeDirection).lerp(transmissionView,detail).normalize();
                orbit.target.copy(target);
                camera.position.copy(target).addScaledVector(direction,span*4);
                camera.lookAt(target);camera.updateMatrixWorld(true);
            }
            setHeight(detail ? T.MathUtils.lerp(wide,heightFor(box)*1.2,detail) : wide);
            return;
        }
        const {detail,wheel,overview,box} = simulation.shot;
        if (reducedMotion.matches) { fitInspection(); return; }
        visibleBounds.getCenter(target);
        box.getCenter(focus);
        target.lerp(focus,detail);
        direction.copy(hingeView).lerp(wheelView,wheel);
        direction.lerp(homeDirection,1-detail).lerp(explodedView,overview).normalize();
        orbit.target.copy(target);
        camera.position.copy(target).addScaledVector(direction,span*4);
        camera.lookAt(target);
        camera.updateMatrixWorld(true);
        const wideHeight = Math.max(homeHeight,heightFor(visibleBounds)*1.14);
        setHeight(T.MathUtils.lerp(wideHeight,heightFor(box)*1.14,detail));
    }
    function cancelReturn() {
        clearTimeout(idleTimer);
        returning = null;
    }
    function returnAfterRelease() {
        cancelReturn();
        if (playing || selected || clipped || simulation.explosion>0) return;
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
        if (t>=1) { returning=null; touched.clear(); homeView(); }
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
        list.label='Pod '+(index+1)+' · transmission';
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
        const label=peers.length>1 ? p.name+' · '+(peers.indexOf(p)+1) : p.name;
        const option=new Option(label,String(parts.indexOf(p)));
        if (p===platePart) component.insertBefore(option,component.children[1] || null);
        else component.add(option);
    });
    component.onchange = () => {
        selected = component.value.startsWith('category-') ? categories.get(component.value.slice(9)) :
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
        touched.clear();
        component.value = el('section').value = '';
        component.querySelector('[data-picked]')?.remove();
        el('cut').value = '50';
        el('explode').value = '0';
        updateCut();
    }
    function finish() {
        cancelReturn();
        playing = false;
        if (software) renderer.setPixelRatio(restingPixelRatio);
        started = stopping = null;
        tourTime = 0;
        el('run-drive').disabled = false;
        lastPhase = '';
        orbit.enabled = true;
        stage.classList.remove('playing');
        el('run-drive').textContent = words.run;
        el('phase').textContent = '';
        inspectTools.disabled = false;
        clearInspection();
        simulation.reset();
        pose();
        homeView();
        render();
    }
    let previousFrame=0, slowFrames=0;
    function render() {
        if (queued) return;
        queued = true;
        requestAnimationFrame(time => {
            queued = false;
            if (playing) {
                if (software && previousFrame) {
                    slowFrames=time-previousFrame>52 ? slowFrames+1 : 0;
                    if (slowFrames===5) renderer.setPixelRatio(Math.min(restingPixelRatio,.85));
                }
                previousFrame=time;
                let seconds=Math.max(0,(time-started)/1000);
                if (stopping) {
                    const dt=(time-stopping.time)/1000*3;
                    const distance=stopping.to-stopping.from;
                    seconds=dt>=Math.abs(distance) ? stopping.to : stopping.from+Math.sign(distance)*dt;
                }
                tourTime=seconds;
                if (seconds>=simulation.duration || (stopping && seconds===stopping.to)) finish();
                else {
                    const phase = simulation.sample(seconds);
                    if (phase!==lastPhase) {
                        el('phase').textContent = words[phase];
                        lastPhase = phase;
                    }
                    pose();
                    frameTour();
                }
            } else if (returning) updateReturn(time);
            renderer.render(scene,camera);
            if (playing || returning) render();
        });
    }
    el('run-drive').onclick = () => {
        if (playing) {
            stopping={from:tourTime,to:simulation.stopAt(tourTime),time:performance.now()};
            el('run-drive').disabled=true;
            render();
            return;
        }
        cancelReturn();
        inspectTools.disabled = true;
        clearInspection();
        simulation.reset();
        homeView();
        previousFrame=slowFrames=0;
        started=performance.now();
        playing = true;
        if (software) renderer.setPixelRatio(Math.min(1.18,restingPixelRatio));
        orbit.enabled = false;
        stage.classList.add('playing');
        el('run-drive').textContent = words.stop;
        render();
    };
    const ray = new T.Raycaster();
    function pick(event) {
        const box = canvas.getBoundingClientRect();
        ray.setFromCamera(new T.Vector2((event.clientX-box.left)/box.width*2-1,1-(event.clientY-box.top)/box.height*2),camera);
        const solids = Array.from(batches.values(),b=>b.solid).filter(mesh=>mesh.visible);
        const hit = ray.intersectObjects(solids,false).find(h=>!clipped || plane.distanceToPoint(h.point)>=0);
        if (hit) return {piece:hit.object.userData.pieces[hit.instanceId],point:hit.point};
    }
    let drag = null, tap = null;
    const touched = new Set();
    canvas.addEventListener('pointerdown',event=>{
        drag=tap=null;
        if (playing || !event.isPrimary || event.button!==0 || event.shiftKey) return;
        cancelReturn();
        const hit = pick(event);
        if (!hit) return;
        const {piece,point} = hit;
        tap={id:event.pointerId,x:event.clientX,y:event.clientY,part:piece.part};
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
        drag={id:event.pointerId,x:event.clientX,y:event.clientY,m,spin,gain:gain.multiplyScalar((piece.pivotModule ? m.outward : piece.driveRatio ?? 1)/gain.lengthSq()),from:spin?m.spin:m.angle};
    },true);
    canvas.addEventListener('pointermove',event=>{
        if (tap && Math.hypot(event.clientX-tap.x,event.clientY-tap.y)>4) tap=null;
        if (!drag || drag.id!==event.pointerId) return;
        event.stopImmediatePropagation();
        if (tap) return;
        const delta=(event.clientX-drag.x)*drag.gain.x+(event.clientY-drag.y)*drag.gain.y;
        if (drag.spin) drag.m.spin=drag.from+delta;
        else if (drag.m.hinge) drag.m.angle=T.MathUtils.clamp(drag.from+delta,0,T.MathUtils.degToRad(65));
        else drag.m.angle=drag.from+delta;
        touched.add(drag.m);
        manualPose();
    },true);
    canvas.addEventListener('pointerup',event=>{
        if (tap?.id===event.pointerId && !playing) {
            const part=tap.part;
            component.querySelector('[data-picked]')?.remove();
            if (part===selected) component.value='';
            else {
                const value=String(parts.indexOf(part));
                if (!Array.from(component.options).some(option=>option.value===value)) {
                    const option=new Option(part.name,value);
                    option.dataset.picked=''; component.add(option);
                }
                component.value=value;
            }
            component.onchange();
        }
        drag=tap=null;
    },true);
    canvas.addEventListener('pointercancel',()=>{drag=tap=null;},true);
    inspectTools.addEventListener('input',cancelReturn);
    inspectTools.addEventListener('change',cancelReturn);
    el('reset').onclick=finish;
    orbit.addEventListener('change',render);
    orbit.addEventListener('start',cancelReturn);
    orbit.addEventListener('end',returnAfterRelease);
    canvas.addEventListener('keydown',event => {
        if (playing || !event.key.startsWith('Arrow')) return;
        event.preventDefault();
        const angles = new T.Spherical().setFromVector3(camera.position.clone().sub(center));
        if (event.key==='ArrowLeft') angles.theta-=.12;
        if (event.key==='ArrowRight') angles.theta+=.12;
        if (event.key==='ArrowUp') angles.phi-=.12;
        if (event.key==='ArrowDown') angles.phi+=.12;
        angles.phi=T.MathUtils.clamp(angles.phi,.02,orbit.maxPolarAngle);
        camera.position.setFromSpherical(angles).add(center);
        orbit.update();
        returnAfterRelease();
    });
    document.addEventListener('visibilitychange',() => { if (!document.hidden && playing) render(); });
    canvas.addEventListener('webglcontextlost',() => { if (playing) finish(); });
    function resize() {
        const w = Math.max(1,stage.clientWidth), h = Math.max(1,stage.clientHeight);
        aspect = w/h;
        renderer.setSize(w,h,false);
        homeView();
        if (playing) frameTour();
        render();
    }
    const envelope = record?.envelopeMm?.map(Math.round) || gltf.scene.children[0]?.userData.assemblyEnvelopeMm || size.toArray().map(n => Math.round(n*1000));
    el('dimensions').textContent = envelope.join(' × ') + ' mm';
    inspection.hidden=false;
    pose();
    resize();
    new ResizeObserver(resize).observe(stage);
}
