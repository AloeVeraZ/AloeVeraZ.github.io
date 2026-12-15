import * as T from 'three';
import {GLTFLoader} from './vendor/loaders/GLTFLoader.js';
import {MeshoptDecoder} from './vendor/meshopt_decoder.module.js';
import {screw} from './fasteners.js';

// The detail file contains one set of solids in the original pod STEP frame
// and three goBILDA 1121 sections centred on their own bounds. Decode once.
// Bake the quantization into float positions before reflecting an occurrence.
let library;
async function loadParts() {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const {scene} = await loader.loadAsync(new URL('./models/a301-detail.glb', import.meta.url).href);
    return a301Parts(scene);
}

export function a301Parts(scene) {
    const parts = new Map(), point = new T.Vector3();
    scene.updateMatrixWorld(true);
    scene.traverse(node => {
        if (!node.isMesh) return;
        const src = node.geometry, g = new T.BufferGeometry();
        const a = src.attributes.position, positions = new Float32Array(a.count * 3);
        for (let i = 0; i < a.count; i++)
            point.fromBufferAttribute(a, i).applyMatrix4(node.matrixWorld).toArray(positions, i * 3);
        g.setAttribute('position', new T.BufferAttribute(positions, 3));
        g.setAttribute('normal', src.attributes.normal);
        g.setIndex(src.index);
        parts.set(node.parent.name, g);
    });
    return parts;
}

// InstancedMesh needs a right handed transform. Reflect the left hand solids
// just once, including triangle winding, then use ordinary rigid transforms.
const mirrors = new WeakMap();
function flipped(source) {
    if (!mirrors.has(source)) {
        const g = source.clone().scale(-1, 1, 1);
        const ix = g.index.array;
        for (let i = 0; i < ix.length; i += 3) {
            const a = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = a;
        }
        mirrors.set(source, g);
    }
    return mirrors.get(source);
}

// Model space in mm. Derivatives fade the fine finishes when they become
// smaller than a pixel, so the rails and wheel faces stay still on orbit.
const grain = `
  float grainHash(float n) {
    vec3 p = fract(vec3(n) * vec3(.1031,.1030,.0973));
    p += dot(p, p.yzx + 33.33);
    return fract((p.x+p.y)*p.z) - .5;
  }
  float brushed(float x) {
    float u = fract(x);
    return mix(grainHash(floor(x)),grainHash(floor(x)+1.),smoothstep(.0,1.,u))
           * (1. - smoothstep(.35,1.7,fwidth(x)));
  }`;
function finish(name, props, surface, shade='', assembled=false) {
  const m = new T.MeshStandardMaterial(props);
  m.name = name;
  m.customProgramCacheKey = () => name;
  m.onBeforeCompile = s => {
    s.vertexShader = 'varying vec3 mm;\n' + s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      #if defined(USE_INSTANCING) && ${assembled ? 1 : 0}
        mm = (instanceMatrix * vec4(position, 1.)).xyz * 1000.;
      #else
        mm = position * 1000.;
      #endif`);
    s.fragmentShader = 'varying vec3 mm;\n' + grain + '\n' + s.fragmentShader
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n'+surface)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n'+shade);
  };
  return m;
}
// The 3003 swatch has a cool grey mill finish, with a fine diffuse grain
// rather than the long directional scratches visible on the 6061 sample.
function aluminum(name, color, roughness, assembled=false) {
    const material = finish(name, {color, metalness:.76, roughness, envMapIntensity:.62}, `
        vec3 q = mm * vec3(1.,.94,1.13);
        float speckle = brushed(dot(q,vec3(8.4,5.3,-7.1))) * brushed(dot(q,vec3(-6.2,8.1,5.9)));
        float mottling = brushed(q.x*.87+q.y*.53) * brushed(q.z*1.29+q.y*.8);
        float fleck = speckle*2. + mottling*.75 + .16*brushed(dot(q,vec3(.66,.4,.72))*3.9);
        diffuseColor.rgb *= 1. + .115*fleck;
        roughnessFactor += .093*fleck;`, `
        normal=normalize(normal+vec3(.013,.012,.01)*fleck);`, assembled);
    material.userData.finish = name === '3003 sheet' ? 'sheet' : 'aluminium';
    return material;
}
function printed(name, color, axis, flexible=false) {
  // Resin has fine, nearly smooth sidewalls. Leave its broad flat faces clean.
  return finish(name,{color,metalness:0,roughness:flexible ? .58 : .43,envMapIntensity:.68},`
    float depth = ${name==='Hub resin' ? 'dot(mm,vec3(.0,.94,.342))' : 'mm.'+axis} / ${flexible?'.195':'.065'};
    float widthPx = fwidth(depth);
    float band = smoothstep(.0001,.009,widthPx)*(1. - smoothstep(.14,.71,widthPx));
    float layer = cos(6.2831853*depth)*band;
    diffuseColor.rgb *= 1. + layer*${flexible?'.055':'.032'};
    roughnessFactor += layer*${flexible?'.036':'.019'};`,`
    vec2 tilt = vec2(dFdx(depth),dFdy(depth)) / max(.00001,widthPx);
    normal = normalize(normal + vec3(tilt,0.) * (sin(6.2831853*depth)*band*${flexible?'.05':'.016'}));`);
}
const center = p => p.box.getCenter(new T.Vector3());

function palette(envMap, chassis) {
    const sheet = aluminum('3003 sheet', 0xacb1be, .46);
    const stock = aluminum('3003 channel', 0xb8bdc8, .43);
    const cap = aluminum('3003 fittings', 0xb6bac4, .425, true);
    const pan = aluminum('3003 pan', 0xacb1be, .46, true);
    const gear = aluminum('Cut gear', 0xbfc4ca, .29);
    const steel = new T.MeshStandardMaterial({color:0xb1b7c1, roughness:.245, metalness:.91});
    const black = new T.MeshStandardMaterial({color:0x353942, roughness:.33, metalness:.65});
    const resin = printed('Black resin',0x2b2e32,'z'), fork = printed('Natural resin',0xa07c59,'z');
    const red = printed('Red spacer',0xc43527,'z'), washer = printed('Blue spacer',0x303b96,'y');
    const materials = {
        pan, stock, cap, steel, pinion:gear, bevel:gear, transfer:gear, input:gear, driven:gear,
        engraving:black, ratchet:black, hub:steel, collar:steel, base:sheet, cover:sheet,
        carrier:resin, shim:resin, red3:red, red5:red, red32:red, red44:red,
        washerGear:washer, washerOuter:washer, forkGear:fork, forkOuter:fork,
        // The standalone test pod has a blue tire. The reversible chassis
        // has a pale tread outside the bright green printed hub.
        pulley:printed('Pulley',0x99825e,'z'), tread:printed('Sky TPU',chassis ? 0xc4c6ca : 0x69bce6,'y',true),
        rim:printed('Hub resin',chassis ? 0x07db1d : 0x303236,'y')
    };
    gear.userData.finish = 'gear';
    for (const m of Object.values(materials)) {
        if (envMap) m.envMap = envMap;
        m.userData.finish ??= m.metalness ? 'steel' : 'printed';
    }
    return materials;
}
function owner(p) {
    for (let a=p.part; a; a=a.parent) if (a.name.startsWith('A301 Ratchet Swerve')) return a;
}

// In CAD coordinates the steering bearing is centred at Z = -1 mm.
// The two ends of the chassis face opposite ways and the left pair is mirrored.
function podFrame(part, bearing, chassis) {
    const c = center(bearing), up = chassis ? -1 : 1;
    const forward = chassis ? -Math.sign(c.z) : 1;
    const mirrored = part.name.includes('(Mirror)');
    const frame = new T.Matrix4().makeRotationX(-up*Math.PI/2)
        .scale(new T.Vector3(forward,forward,1)).setPosition(c.x,c.y+up*.001,c.z);
    const toLocal = frame.clone().invert();
    if (mirrored) toLocal.premultiply(new T.Matrix4().makeScale(-1,1,1));
    return {frame, toLocal, mirrored};
}

// The four M4 heads turn past two stationary M3 heads. Use the machined
// seating planes, not the centres of the old (taller) socket head meshes.
// 6.25 mm between the faces leaves 2.40 mm free throughout a revolution.
const gearButton = screw('button', .0038, .002, .0022, .010).rotateX(Math.PI/2);
const motorButton = screw('button', .00285, .0015, .00165, .010).rotateX(-Math.PI/2);
function button(name, c) {
    if (/^2800-0004-0010/.test(name) && Math.hypot(c.x,c.y)<.022) {
        const x = Math.round(c.x/.008)*.008, y = Math.round(c.y/.008)*.008;
        return {geometry:gearButton, at:new T.Vector3(x,y,.0386), role:'gear'};
    }
    if (/^2800-0003-0010/.test(name) && Math.abs(c.y)<.004 && c.z>.04)
        return {geometry:motorButton, at:new T.Vector3(Math.sign(c.x)*.016,0,.04485), role:'motor'};
}

// Some STEP occurrences share one COMPOUND or "Always needed" node. Match
// each individual shell so its original axle, explosion and pick target survive.
function solidName(p, local) {
    const n = p.part.name, span = p.box.getSize(new T.Vector3());
    if (n.startsWith('COMPOUND')) {
        if (span.z>.14) return p.node.userData.clear || (local.z>.02 && span.y<.01) ? 'cover' : 'base';
        return span.y>.053 ? 'tread' : 'rim';
    }
    if (n.startsWith('Always needed')) {
        if (span.y>.025) return 'carrier';
        if (local.z<-.03) return local.y>0 ? 'washerOuter' : 'washerGear';
        if (local.z<0) return 'shim';
        if (local.z>.04) return 'red44';
        if (local.z>.02) return 'red32';
        return local.z>.0045 ? 'red5' : 'red3';
    }
    if (n.startsWith('2312-0414-0064')) return local.y>.025 ? 'input' : 'driven';
    if (n.startsWith('Bevel Gear21')) return span.z<.001 ? 'engraving' : 'bevel';
    if (n.startsWith('Bevel Gear11')) return 'pinion';
    if (n.startsWith('2303-4008-0020')) return 'transfer';
    if (n.startsWith('9731N32_Clamping')) return 'collar';
    if (n.startsWith('am-5271')) return 'ratchet';
    if (n.startsWith('REV-21-4484')) return 'hub';
    if (n.startsWith('Pod Pulley')) return 'pulley';
    if (n.startsWith('Wheel Holder')) return local.y<0 ? 'forkGear' : 'forkOuter';
}

// A section's web contains most of its vertices. Use it to locate the
// closed side before swapping in the accurately drilled 1121 profile.
function channel(p, geometry) {
    const cross = p.box.max.x-p.box.min.x>.1;
    const a = p.node.geometry.attributes.position, v = new T.Vector3(), c = center(p);
    let mean = 0;
    for (let i=0; i<a.count; i++) {
        v.fromBufferAttribute(a,i).applyMatrix4(p.matrix).sub(c);
        mean += cross ? v.z : v.x;
    }
    p.matrix.makeRotationX(Math.PI/2);
    if (cross) p.matrix.premultiply(new T.Matrix4().makeRotationY(-Math.PI/2));
    p.matrix.setPosition(c);
    return mean>0 ? flipped(geometry) : geometry;
}

// Seat the socket heads on the inside of the 2.5 mm flange and keep the
// thread tips in their original positions under the pan.
function seatBolt(p, geometry, seat) {
    const g = geometry.clone().applyMatrix4(p.matrix);
    const pos = g.attributes.position, c = center(p);
    let base=Infinity, tip=Infinity;
    for (let i=0; i<pos.count; i++) {
        const y = pos.getY(i);
        if (Math.hypot(pos.getX(i)-c.x,pos.getZ(i)-c.z)>.0025) base=Math.min(base,y);
        tip=Math.min(tip,y);
    }
    const lift=seat-base;
    if (!(lift>.0015 && lift<.0035)) return geometry;
    for (let i=0; i<pos.count; i++) {
        const y=pos.getY(i);
        pos.setY(i,y+lift*Math.min(1,(y-tip)/(base-tip)));
    }
    p.matrix.identity();
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
}

export async function detailA301(batches,id,parts) {
    if (!parts) {
        library ??= loadParts();
        try { parts=await library; }
        catch (error) {
            // Keep the original moving solids and the lower fasteners offline.
            console.warn('A301 detail mesh unavailable',error);
            library=null;
        }
    }
    const frames = new Map(), supports = [], grouped = new Map();
    let envMap;
    for (const batch of batches.values()) {
        envMap ??= batch.material.envMap;
        for (const p of batch.pieces) {
            if (p.node?.userData.bearingRace==='outer') {
                const part=owner(p);
                if (part) frames.set(part,podFrame(part,p,id==='swechanum'));
            }
            if (p.part.name.startsWith('1121-0014')) {
                const c=center(p);
                if (Math.abs(c.x)>.15 && Math.abs(c.y-.07835)<.0002) supports.push(c);
            }
        }
    }
    const materials=palette(envMap,id==='swechanum');
    for (const batch of batches.values()) for (const p of batch.pieces) {
        let {geometry,material}=batch;
        const pod=frames.get(owner(p)), n=p.part.name;
        if (/^(11|12|13|15)\d\d-/.test(n)) material=materials.cap;
        if (n==='CNC plates') material=materials.pan;
        if (n.startsWith('1121-') && parts) {
            geometry=channel(p,parts.get(n.slice(0,14)));
            material=materials.stock;
        } else if (pod) {
            const local=center(p).applyMatrix4(pod.toLocal);
            const bolt=button(n,local), solid=solidName(p,local);
            if (bolt) {
                if (pod.mirrored) bolt.at.x*=-1;
                p.matrix.copy(pod.frame).setPosition(bolt.at.applyMatrix4(pod.frame));
                geometry=bolt.geometry;
                material=materials.steel;
                p.buttonHead=bolt.role;
            } else if (solid) {
                if (!p.node.userData.clear) material=materials[solid];
                if (parts) {
                    geometry=parts.get(solid);
                    if (pod.mirrored) geometry=flipped(geometry);
                    p.matrix.copy(pod.frame);
                }
            }
        } else if (/^2800-0004-00(10|60)/.test(n) && Math.abs(p.box.max.y-.05835)<.0004) {
            const support=supports.find(v=>Math.abs(v.x-center(p).x)<.003);
            if (support) geometry=seatBolt(p,geometry,support.y-.024+.0025);
        }
        if (geometry!==batch.geometry) {
            if (!geometry.boundingBox) geometry.computeBoundingBox();
            p.box.copy(geometry.boundingBox).applyMatrix4(p.matrix);
        }
        const key=geometry.uuid+material.uuid;
        if (!grouped.has(key)) grouped.set(key,{geometry,material,pieces:[]});
        grouped.get(key).pieces.push(p);
    }
    batches.clear();
    for (const [key,batch] of grouped) batches.set(key,batch);
}
