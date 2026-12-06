import * as T from 'three';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/meshopt_decoder.module.js';
import { RoomEnvironment } from './vendor/environments/RoomEnvironment.js';
import { look } from './floor-grid.js';
import { braided, fitBraid } from './braid.js';

// A product advert rather than an engineering study (after the LunaBuzz soda page): the piece
// floats large over a glow, tilts toward the pointer, and small parts of it drift round it and
// shy away from the pointer. Cards switch it (whole, a companion, opened) with a spin, the glow
// changing colour behind and the parts flying in and out again. Left alone it moves on to the
// next card by itself.
const IDLE_MS = 7000;
// Glow behind each kind of card: inner, middle, outer. Dark and purple, as the rest of the page.
const GLOWS = {
    purple: {whole: ['#3b2468', '#160f26', '#060509'], companion: ['#4c2258', '#1c0c22', '#070509']},
    space: {whole: ['#2c3340', '#11151b', '#050607'], companion: ['#352f40', '#14111a', '#060507']},
    plain: {whole: ['#1c1c1c', '#0e0e0e', '#0b0b0b'], companion: ['#1c1c1c', '#0e0e0e', '#0b0b0b']}
}[document.documentElement.dataset.look || 'purple'] || {};
// Where the drifting parts sit, as a fraction of the view (x, y), how far in front (+) or
// behind (-) the piece, and how big against it. Spread round it like the berries round the can.
const SPOTS = [[-.62, .42, .5, .34], [-.32, -.62, .7, .2], [.6, .38, .45, .38], [.08, .76, -.5, .22],
    [-.8, -.3, -.3, .22], [.8, -.22, .2, .28], [-.25, .68, -.8, .14], [.36, -.72, -.6, .14], [.74, .76, -.7, .14]];

// Products with a working screen: the firmware's own picture ported to a canvas, no parts drifting
// round them. Star charges from a USB-C cable that a click plugs in and pulls out; a click on the
// camera brings its back round to work its menus.
// Where the desk projects stand on the green mat on the desk in TrainUI's room (3 mm thick), shared with the room's own viewer.
export const DESK_TOP = .75, MAT = .003;
// The layer of what only the digital camera's lens sees: the room's walls left off the cutaway.
export const LENS_ONLY = 1;
export const ON_DESK = {
    glowlings: {spot: [-.44, DESK_TOP + MAT, .36], from: [.1, .3, .48], hang: true},
    'digital-camera': {spot: [-.57, DESK_TOP + MAT, .42], from: [.16, .27, .44], held: [-.57, 1.3, 0], lead: true, fit: [.135, .075]}
};
const DEVICES = {
    // Star's USB-C socket opens at the bottom of its board, 4 mm up inside the case.
    // Held, Star comes close and turns freely in the hand; the camera comes square to work its controls.
    // Its carabiner hangs through the loop on top, its bend there at x 0, y 60.5, z -6.4 mm.
    // In the room, each stands somewhere of its own (`spot`, metres, on a table top) and is looked at
    // from `from` off it; held, the view lifts to `held` if it has one.
    glowlings: {screen: /^TFT.screen/i, port: [.1, 4.1, 3.25], hold: 'free', body: /^COMPOUND$/, swing: [0, 60.5, -6.4],
        place: ON_DESK.glowlings,
        load: () => import('./glowlings-face.js').then(m => ({width: 240, height: 240, create: m.createStarFace}))},
    'digital-camera': {screen: /^lcd_screen$/i, hold: 'upright', body: /^joystick/,
        place: ON_DESK['digital-camera'],
        load: () => import('./camera-ui.js').then(m => ({...m.CAMERA_SCREEN, create: m.createCameraUI}))}
};
// The camera's five-way joystick: its stick pivots in the collar at x 18.8, y 33.2, z 21.9 mm.
// Dragged a way it tips that way and sends that direction; let go without moving it pushes it in.
const JOYSTICK = [18.8, 33.2, 21.9], FLICK_PX = 14, TIP = .32, PUSH_MM = .7;
// Held over to one side it repeats, as a held arrow key does: after a pause, then steadily.
const REPEAT_AFTER_MS = 400, REPEAT_EVERY_MS = 120;
// The camera's case as printed: a solid dark silver, its 0.2 mm layers showing as fine ridges up it.
function printed(material) {
    const plastic = new T.MeshStandardMaterial({color: 0x2c2e33, metalness: .35, roughness: .6, side: material.side});
    plastic.name = material.name;
    plastic.onBeforeCompile = shader => {
        // The case's own z is up the printed part (its node is turned a quarter round).
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vLayer;\nvarying vec3 vUp;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLayer = position.z;\nvUp = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));');
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLayer;\nvarying vec3 vUp;')
            .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
                float layer = vLayer / 0.0002;
                // Faded out where a layer is under a pixel, so the ridges never shimmer.
                float ridge = sin(layer * 6.2831853) * clamp(1.0 - fwidth(layer) * 1.6, 0.0, 1.0);
                normal = normalize(normal + vUp * ridge * 0.45);
                diffuseColor.rgb *= 0.93 + 0.07 * ridge;`);
    };
    return plastic;
}
// A printed part's finish: the face that lay on the textured PEI sheet fine-grained and glinting,
// every other face ridged with its layers, which stack away from that face. Without a bed (a part
// printed standing, as the TPU case is) every face shows its layers, stacking along front.
// `specular` below 1 dims what the faces reflect of the lamps (MeshPhysicalMaterial's specularIntensity).
// `layer` is the layer height in metres; `rough` above 0 prints it as a cheap printer does: each
// layer a little off in width and shade, so the lines read from further off.
export function pei(material, front, {bed = true, roughness = .72, sand = false, specular = 1, layer = .0002, rough = 0} = {}) {
    const options = {color: material.color ?? 0x161618, roughness, metalness: .1, side: material.side ?? T.FrontSide};
    const plastic = specular < 1 ? new T.MeshPhysicalMaterial({...options, specularIntensity: specular}) : new T.MeshStandardMaterial(options);
    plastic.name = material.name;
    plastic.customProgramCacheKey = () => `pei-${bed}-${sand}-${layer}-${rough}`;
    plastic.onBeforeCompile = shader => {
        shader.uniforms.uFront = {value: front};
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uFront;\nvarying vec3 vLocal;\nvarying vec3 vFront;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position;\nvFront = normalize(normalMatrix * uFront);');
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
                uniform vec3 uFront;
                varying vec3 vLocal;
                varying vec3 vFront;
                vec3 grain(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }`)
            .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
                float bed = ${bed ? 'smoothstep(.8, .95, dot(normal, vFront))' : '0.'};
                // Grains a quarter millimetre across, faded where they are smaller than a pixel.
                vec3 cell = floor(vLocal / .00025), speck = grain(cell);
                float sharp = clamp(1. - length(fwidth(vLocal)) / .00025 * 3., 0., 1.);
                float layer = dot(vLocal, uFront) / ${layer.toFixed(6)};
                float ridge = sin(layer * 6.2831853) * clamp(1. - fwidth(layer) * 1.6, 0., 1.);${rough ? `
                // Each layer squeezed out a little wider or narrower and a shade off the next.
                float sway = grain(vec3(floor(layer), 3., 7.)).x - .5, seen = clamp(1. - fwidth(layer) * .8, 0., 1.);
                ridge = ridge * (1. + ${rough.toFixed(3)}) + sway * ${(rough * 1.5).toFixed(3)} * seen;
                diffuseColor.rgb *= 1. + sway * ${(rough * .22).toFixed(3)} * seen;` : ''}
                // Filled with glass fibre the plastic is matte and sandy on every face, its layers fainter.
                float sandy = ${sand ? '.6' : '0.'}, grit = max(bed, sandy);
                normal = normalize(normal + (speck - .5) * .25 * grit * sharp + vFront * ridge * .4 * (1. - bed) * (1. - sandy * .6));
                diffuseColor.rgb *= mix(.94 + .06 * ridge, 1. + (speck.x - .5) * .14 * sharp, grit);${sand ? `
                // Glass-fibre nylon from further off: coarser grit and a faint mottle that stay when the
                // quarter-millimetre grains are under a pixel; on the PEI face a finer, brighter pebble.
                float px = length(fwidth(vLocal));
                vec3 g2 = grain(floor(vLocal / .0008) + 3.), g3 = grain(floor(vLocal / .0024) + 11.);
                float s2 = clamp(1. - px / .0008 * 2., 0., 1.), s3 = clamp(1. - px / .0024 * 2., 0., 1.);
                normal = normalize(normal + (g2 - .5) * .14 * s2 * (1. - bed * .5));
                diffuseColor.rgb *= 1. + ((g2.y - .5) * s2 * .1 + (g3.z - .5) * s3 * .07) * (1. - bed * .4) + bed * .05;` : ''}`)
            .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
                // A few grains catch the light, as the glitter in the filament does.
                roughnessFactor = mix(roughnessFactor, .18, step(.93, grain(floor(vLocal / .00025) + 7.).y) * clamp(1. - length(fwidth(vLocal)) / .00025 * 3., 0., 1.) * ${bed ? 'smoothstep(.8, .95, dot(normalize(vNormal), vFront))' : '0.'});${sand && bed ? `
                // The PEI face is a satin pebble against the matte sides, its glints large enough to see.
                float onBed = smoothstep(.8, .95, dot(normalize(vNormal), vFront));
                roughnessFactor = mix(roughnessFactor, .55, onBed);
                roughnessFactor = mix(roughnessFactor, .2, step(.9, grain(floor(vLocal / .0008) + 5.).x) * onBed * clamp(1. - length(fwidth(vLocal)) / .0008 * 2., 0., 1.));` : ''}`);
    };
    return plastic;
}
// The carabiner is a damped pendulum about its bend: it falls the way the world's down is, which
// is the way the USB-C cable points when Star hangs, and swings on when Star is turned. It never
// passes into Star: every way it could point is tried once against Star's solid body, and it only
// ever swings through the ways that are clear.
const SWING_K = 38, SWING_DAMP = 4.5, SWING_WAYS = 2000, BODY_CELL = .5, CLEARANCE_CELLS = 2, SAMPLE_MM = 1;
// Star's body as a stack of columns: from above (along z), each half-millimetre cell it covers and
// the depth it spans there. Star is a thick flat star, so this holds its shape closely.
function bodyColumns(meshes, root) {
    const toRoot = new T.Matrix4(), points = [], box = new T.Box3();
    root.updateMatrixWorld(true);
    const unroot = root.matrixWorld.clone().invert();
    for (const mesh of meshes) {
        toRoot.multiplyMatrices(unroot, mesh.matrixWorld);
        const at = mesh.geometry.attributes.position, index = mesh.geometry.index;
        const corner = i => new T.Vector3().fromBufferAttribute(at, i).applyMatrix4(toRoot).multiplyScalar(1000);
        const count = index ? index.count : at.count;
        for (let i = 0; i < count; i += 3) {
            const tri = [0, 1, 2].map(k => corner(index ? index.getX(i + k) : i + k));
            points.push(tri); tri.forEach(p => box.expandByPoint(p));
        }
    }
    const x0 = box.min.x, y0 = box.min.y, nx = Math.ceil((box.max.x - x0) / BODY_CELL) + 1, ny = Math.ceil((box.max.y - y0) / BODY_CELL) + 1;
    const low = new Float32Array(nx * ny).fill(Infinity), high = new Float32Array(nx * ny).fill(-Infinity);
    for (const [a, b, c] of points) {
        const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
        const zMin = Math.min(a.z, b.z, c.z), zMax = Math.max(a.z, b.z, c.z);
        const i0 = Math.floor((Math.min(a.x, b.x, c.x) - x0) / BODY_CELL), i1 = Math.ceil((Math.max(a.x, b.x, c.x) - x0) / BODY_CELL);
        const j0 = Math.floor((Math.min(a.y, b.y, c.y) - y0) / BODY_CELL), j1 = Math.ceil((Math.max(a.y, b.y, c.y) - y0) / BODY_CELL);
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
            const px = x0 + i * BODY_CELL, py = y0 + j * BODY_CELL;
            // In the triangle as seen from above (either winding), or a sliver seen edge-on.
            const w0 = (b.x - px) * (c.y - py) - (c.x - px) * (b.y - py), w1 = (c.x - px) * (a.y - py) - (a.x - px) * (c.y - py), w2 = (a.x - px) * (b.y - py) - (b.x - px) * (a.y - py);
            if (Math.abs(area) > 1e-9 && !((w0 >= 0 && w1 >= 0 && w2 >= 0) || (w0 <= 0 && w1 <= 0 && w2 <= 0))) continue;
            const k = i * ny + j;
            low[k] = Math.min(low[k], zMin); high[k] = Math.max(high[k], zMax);
        }
    }
    // A point is inside if its column, or one beside it (a little clearance), spans its depth.
    return p => {
        const i = Math.round((p.x - x0) / BODY_CELL), j = Math.round((p.y - y0) / BODY_CELL);
        for (let di = -CLEARANCE_CELLS; di <= CLEARANCE_CELLS; di++) for (let dj = -CLEARANCE_CELLS; dj <= CLEARANCE_CELLS; dj++) {
            const ii = i + di, jj = j + dj;
            if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
            const k = ii * ny + jj;
            if (p.z >= low[k] - BODY_CELL && p.z <= high[k] + BODY_CELL) return true;
        }
        return false;
    };
}
// Ways spread evenly over a sphere.
function sphereWays(count) {
    return Array.from({length: count}, (_, i) => {
        const y = 1 - 2 * (i + .5) / count, r = Math.sqrt(1 - y * y), a = i * Math.PI * (3 - Math.sqrt(5));
        return new T.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    });
}
// The way, of one and those beside it, nearest a wanted one.
function nearestOf(ways, near, from, want) {
    let best = from, most = ways[from].dot(want);
    for (const n of near[from]) { const d = ways[n].dot(want); if (d > most) { most = d; best = n; } }
    return best;
}
// What the camera's lens sees: the room it stands in, from where it is and turned as it is, the
// camera itself left out. Drawn on its own little renderer so the shot can be read back.
function lens(world, body) {
    const eye = new T.PerspectiveCamera(58, 240 / 135, .01, 30);
    eye.layers.enable(LENS_ONLY);
    const gl = new T.WebGLRenderer({antialias: true, preserveDrawingBuffer: true});
    gl.setPixelRatio(1); gl.setSize(240, 135, false);
    gl.toneMapping = T.ACESFilmicToneMapping;
    return (c, w, h) => {
        body.getWorldPosition(eye.position); body.getWorldQuaternion(eye.quaternion);
        body.visible = false; gl.render(world, eye); body.visible = true;
        c.drawImage(gl.domElement, 0, 0, w, h); return true;
    };
}
// A mesh's separate shells (pieces sharing no corner), found by welding its corners, as
// triangle lists; the camera's one case mesh holds its TPU case and ABS body together.
function shells(geometry) {
    const at = geometry.attributes.position, index = geometry.index ? geometry.index.array : Array.from({length: at.count}, (_, i) => i);
    const weld = new Map(), id = new Int32Array(at.count);
    for (let i = 0; i < at.count; i++) {
        const key = `${at.getX(i).toFixed(6)},${at.getY(i).toFixed(6)},${at.getZ(i).toFixed(6)}`;
        if (!weld.has(key)) weld.set(key, weld.size);
        id[i] = weld.get(key);
    }
    const parent = Int32Array.from({length: weld.size}, (_, i) => i);
    const find = x => { while (parent[x] !== x) x = parent[x] = parent[parent[x]]; return x; };
    for (let t = 0; t < index.length; t += 3) { const a = find(id[index[t]]); parent[find(id[index[t + 1]])] = a; parent[find(id[index[t + 2]])] = a; }
    const pieces = new Map();
    for (let t = 0; t < index.length; t += 3) {
        const r = find(id[index[t]]);
        if (!pieces.has(r)) pieces.set(r, {tris: [], box: new T.Box3()});
        const piece = pieces.get(r);
        piece.tris.push(index[t], index[t + 1], index[t + 2]);
        for (let k = 0; k < 3; k++) piece.box.expandByPoint(new T.Vector3().fromBufferAttribute(at, index[t + k]));
    }
    return [...pieces.values()];
}
const LED_PURPLE = new T.Color(0x7a1cff), BLACK = new T.Color(0);
const KEYS = {ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'press', ' ': 'press'};
export const mm = n => n / 1000;
// Star's body, printed in glass-fibre nylon: jet black, matte and sandy all over. Matte and not
// metallic, with no satin PEI pebble on its face and no studio reflections (`deepBlack`), so close up
// it stays the deep black it is from across the room: the satin face and a shinier finish caught the
// lamps and greyed it. Its reflection of the room's orange lamps is turned well down too: spread over
// the matte face it turned the whole body brown.
export const nylon = () => Object.assign(pei({color: new T.Color(0x040508)}, new T.Vector3(0, 0, 1), {bed: false, roughness: .88, sand: true, specular: .2}), {metalness: 0, userData: {deepBlack: true}});

// A USB-C lead as they are made: a steel shell with the plastic tongue inside its mouth, a plain
// squared housing in matte black with its front edge softly chamfered, a narrower neck stepping down
// to a short taper, and the braided cable (braid.js) hanging under its own weight. No lettering on
// it. Built in the model's own millimetres, the plug standing in the port mouth at `mouth` and
// pointing down out of it.
export function usbLead(mouth, colour = 0x1b1b1f) {
    const stadium = (width, depth) => {
        const r = depth / 2, shape = new T.Shape();
        shape.absarc(width / 2 - r, 0, r, -Math.PI / 2, Math.PI / 2);
        shape.absarc(-width / 2 + r, 0, r, Math.PI / 2, Math.PI * 1.5);
        return shape;
    };
    const rounded = (width, depth, r) => {
        const x = width / 2 - r, y = depth / 2 - r, shape = new T.Shape();
        shape.absarc(x, y, r, 0, Math.PI / 2); shape.absarc(-x, y, r, Math.PI / 2, Math.PI);
        shape.absarc(-x, -y, r, Math.PI, Math.PI * 1.5); shape.absarc(x, -y, r, Math.PI * 1.5, Math.PI * 2);
        return shape;
    };
    const along = (shape, length, bevel) => new T.ExtrudeGeometry(shape, {depth: length, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 5, curveSegments: 16}).rotateX(Math.PI / 2);
    const steel = new T.MeshPhysicalMaterial({color: 0xd4d6dc, metalness: 1, roughness: .22, clearcoat: .3});
    // Soft-touch moulding: matte, a faint sheen at the edges.
    const housing = new T.MeshPhysicalMaterial({color: colour, roughness: .62, sheen: .25, sheenRoughness: .7, sheenColor: 0x45454c});
    const tongue = new T.MeshStandardMaterial({color: 0x0c0c0e, roughness: .5});
    const plug = new T.Group();
    // Shell 8.3 × 2.5 mm standing 7 mm out of the housing, 6.5 of it inside the socket; the tongue
    // 6.7 × 0.7 mm sitting just back from its mouth.
    const shell = new T.Mesh(along(stadium(8.3, 2.5), 7, 0), steel); shell.position.y = 7;
    const inner = new T.Mesh(along(stadium(7.6, 1.8), .2, 0), tongue); inner.position.y = 7.02;
    const blade = new T.Mesh(new T.BoxGeometry(6.7, .2, .7), steel); blade.position.y = 6.6;
    // The housing: 12 × 6.4 mm and 16 long, squared with rounded corners, its edges chamfered off.
    const body = new T.Mesh(along(rounded(11, 5.4, 1.4), 15.5, .5), housing); body.position.y = -.5;
    // The neck: 5.8 × 4.8 mm and 6 long, only a little wider than the cable, then a 1.6 mm taper onto it.
    const neck = new T.Mesh(along(rounded(5, 4, 1.9), 5.6, .4), housing); neck.position.y = -16.9;
    const taper = new T.Mesh(new T.CylinderGeometry(1.75, 2.3, 1.6, 24), housing); taper.position.y = -23.7;
    plug.add(shell, inner, blade, body, neck, taper);
    plug.scale.setScalar(mm(1));
    const cable = new T.Mesh(new T.BufferGeometry(), braided(colour, .42, mm(1.75)));
    const lead = new T.Group();
    lead.add(plug, cable);
    lead.userData = {plug, cable, mouth, pickable: [shell, body, neck, taper, cable]};
    return lead;
}
// The plug `out` millimetres down out of the socket (0 is pushed home).
export function poseLead(lead, out) {
    const {plug, mouth} = lead.userData;
    plug.position.set(mm(mouth[0]), mm(mouth[1] - .5 - out), mm(mouth[2]));
}
// The cable from the boot runs dead straight on along the plug, out of the picture.
export function hangLead(lead) {
    const {plug, cable} = lead.userData;
    const tail = plug.position.clone().add(new T.Vector3(0, mm(-24), 0)); // the boot's end
    cable.geometry.dispose();
    cable.geometry = new T.TubeGeometry(new T.LineCurve3(tail, tail.clone().add(new T.Vector3(0, mm(-420), 0))), 1, mm(1.75), 14, false);
    fitBraid(cable.material, mm(420));
}

function renderer() {
    const canvas = document.createElement('canvas');
    let context = canvas.getContext('webgl2', {alpha: true, antialias: true, failIfMajorPerformanceCaveat: true});
    const info = context?.getExtension('WEBGL_debug_renderer_info');
    const driver = context?.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : context.RENDERER);
    const software = !context || /swiftshader|llvmpipe|softpipe|software|basic render|lavapipe|swrast/i.test(driver);
    if (!context) context = canvas.getContext('webgl2', {alpha: true, antialias: false});
    if (!context) throw new Error('WebGL 2 unavailable');
    return {gl: new T.WebGLRenderer({canvas, context, alpha: true}), software};
}

// Draws a live canvas onto a flat screen mesh: UVs laid flat across the screen as it faces the
// viewer (+z out of it, x right, y up), so the picture never depends on the CAD export's own UVs.
export function screenTexture(mesh, canvas) {
    mesh.updateWorldMatrix(true, false);
    const geometry = mesh.geometry.clone(), at = geometry.attributes.position, p = new T.Vector3();
    const points = Array.from({length: at.count}, (_, i) => p.fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld).clone());
    const box = new T.Box3().setFromPoints(points), size = box.getSize(new T.Vector3());
    geometry.setAttribute('uv', new T.Float32BufferAttribute(points.flatMap(q => [(q.x - box.min.x) / size.x, (q.y - box.min.y) / size.y]), 2));
    const texture = new T.CanvasTexture(canvas);
    texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = 4;
    mesh.geometry = geometry;
    mesh.material = new T.MeshBasicMaterial({map: texture, toneMapped: false});
    return texture;
}

const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const backOut = (t, s) => 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2;

// Each model scaled to a bounding sphere of radius 1 round its own middle.
function prepare(model) {
    model.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(model), sphere = box.getBoundingSphere(new T.Sphere());
    const holder = new T.Group();
    model.position.sub(sphere.center);
    holder.scale.setScalar(1 / sphere.radius);
    holder.add(model);
    holder.updateMatrixWorld(true);
    const size = box.getSize(new T.Vector3()).toArray().map(n => Math.round(n * 1000)).join(' × ') + ' mm';
    const screens = [], small = [];
    model.traverse(node => {
        if (!node.isMesh) return;
        const material = node.material;
        if (material.map && /screen|tft|display|lcd/i.test(node.name + ' ' + material.name + ' ' + (node.parent?.name || ''))) {
            material.emissive = new T.Color(0xffffff); material.emissiveMap = material.map;
            material.emissiveIntensity = 1.1; material.toneMapped = false;
            screens.push(material);
        }
        if (/glitter_pla/i.test(material.name)) node.material = printed(material);
        if (/^Case black PLA$/.test(material.name)) node.material = nylon();
        const extent = new T.Box3().setFromObject(node).getSize(new T.Vector3()), diagonal = extent.length();
        // Chunky ones only: a thin plate seen edge-on drifts as a sliver.
        const sides = extent.toArray().sort((x, y) => x - y);
        if (diagonal > .06 && diagonal < .8 && sides[0] > sides[2] * .2) small.push({node, diagonal});
    });
    return {holder, screens, small, size, radius: sphere.radius};
}

// Small parts of a model to drift round it: one of each kind, the larger of the small ones first.
function drifters(model, count) {
    const seen = new Set(), chosen = [];
    for (const {node} of model.small.sort((a, b) => b.diagonal - a.diagonal)) {
        const kind = node.name.replace(/[\d._ ()-]+$/, '') + node.geometry.attributes.position.count;
        if (seen.has(kind)) continue;
        seen.add(kind); chosen.push(node);
        if (chosen.length === count) break;
    }
    // A model of few parts drifts small copies of the whole of itself.
    while (chosen.length < Math.min(count, 4)) chosen.push(model.holder);
    return chosen.map(node => {
        node.updateWorldMatrix(true, false);
        const copy = node.clone();
        copy.visible = true;
        node.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale);
        const box = new T.Box3().setFromObject(copy);
        copy.position.sub(box.getCenter(new T.Vector3()));
        const inner = new T.Group(), wrap = new T.Group();
        inner.add(copy); wrap.add(inner);
        wrap.userData.diagonal = box.getSize(new T.Vector3()).length();
        return wrap;
    });
}

export async function showcase(entry, revision, words, handoff) {
    const stage = document.getElementById('stage');
    const {gl, software} = renderer();
    gl.setPixelRatio(Math.min(devicePixelRatio, software ? 1 : 2));
    gl.toneMapping = T.ACESFilmicToneMapping;
    gl.toneMappingExposure = 1.3;
    const canvas = gl.domElement;
    canvas.tabIndex = 0;

    const glow = document.createElement('div');
    glow.className = 'product-glow';
    // A device with a working screen lives in TrainUI's room, on a table; the rest float as adverts.
    const device = DEVICES[entry.id], place = device?.place;
    stage.append(...place ? [] : [glow], canvas);
    // In the room the view fades in as it first draws (`fadeIn` in trainui-room.js).
    let reveal = () => {};
    if (place) { canvas.style.opacity = '0'; canvas.style.transition = 'opacity .45s ease'; reveal = () => { if (canvas.style.opacity === '0') canvas.style.opacity = '1'; }; }
    let trip = null;

    const scene = new T.Scene();
    const env = new T.PMREMGenerator(gl).fromScene(new RoomEnvironment(), .04).texture;
    let roomTick = null, furniture = null, desk = null, photos = null;
    if (place) {
        // The room's own lamps light it. The studio reflections go on the device's own materials
        // only: the lens's second renderer cannot read this one's environment map.
        scene.background = new T.Color(0x0b0b0d);
        // Shadows are drawn again only when something casting one moves (`shadowsAt` in the frame).
        gl.shadowMap.enabled = !software; gl.shadowMap.type = T.PCFSoftShadowMap; gl.shadowMap.autoUpdate = false;
        gl.toneMappingExposure = 1;
    } else {
        scene.environment = env; scene.environmentIntensity = .9;
        const key = new T.DirectionalLight(0xffffff, 2.6), rim = new T.DirectionalLight(look.rim, 6), fill = new T.DirectionalLight(look.rim, 1.2);
        key.position.set(-2, 3, 3); rim.position.set(3, 1.5, -3); fill.position.set(-3, -1, -1);
        scene.add(key, rim, fill, new T.HemisphereLight(0xd8dce6, 0x050507, .6));
    }

    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const file = software ? 'light.glb' : 'assembly.glb';
    const ids = [entry.id, ...entry.companions];
    const furnished = place && import('./trainui-room.js').then(async m => { desk = m; roomTick = m.room(scene); furniture = await m.furnish(scene, revision, {except: entry.id}); });
    const [loaded, firmware] = await Promise.all([Promise.all(ids.map(id => loader.loadAsync(`models/${revision}/${id}/${file}`))), device?.load(), furnished]);
    const models = loaded.map(({scene}) => prepare(scene));
    let screen = null, screenMesh = null, texture = null, lead = null, plugged = 0, plugTarget = 0, focus = 0, focusTarget = 0;
    const card = {photos: [], next: 0}; // the camera's SD card: kept while it is off
    let screenFace = null;
    const facing = new T.Plane(), seen = new T.Vector3();
    let carabiner = null;
    const pull = new T.Vector3(), aim = new T.Vector3(), unturn = new T.Matrix3();
    let stick = null, power = null, powerHome = null, powered = true, pressedAt = -1e9, surface = null;
    const tip = new T.Vector2(), tipTarget = new T.Vector2();
    let pushed = 0, pushUntil = 0, flickUntil = 0, joy = null, aiming = null, led = null, aimYaw = 0, aimPitch = 0;
    // Held, the camera's body turns this far to aim it.
    const AIM_YAW = .6, AIM_PITCH = .4;
    const hero = new T.Group();
    let view;
    const focusAt = new T.Vector3(), focusSize = new T.Vector3();
    if (device) {
        loaded[0].scene.traverse(node => { if (node.isMesh && !screenMesh && device.screen.test(node.name || node.parent?.name)) screenMesh = node; });
        surface = Object.assign(document.createElement('canvas'), {width: firmware.width, height: firmware.height});
        // Held up, the camera sees a real room through its lens, turned as its body is turned.
        // Held up, the camera sees the room it is in through its lens, from where it is.
        view = device.hold === 'upright' ? lens(scene, hero) : undefined;
        screen = firmware.create(surface, {view, card});
        texture = screenTexture(screenMesh, surface);
        // The screen's face in the model's own frame, for the cursor to be looked at across it.
        const face = new T.Box3().setFromObject(screenMesh);
        screenFace = new T.Box3(loaded[0].scene.worldToLocal(face.min.clone()), loaded[0].scene.worldToLocal(face.max.clone()));
        // The camera's card holds pictures of the projects on the site, all decoded before the view
        // glides in (`photos` is waited for below): decoded during it, each held up a frame.
        if (screen.addPhoto) photos = fetch('../portfolio-data.json').then(r => r.json()).then(data =>
            // As bitmaps, decoded off the main thread for good: a plain image was decoded again when drawn.
            Promise.all(data.projects.filter(item => item.image).slice(0, 24).map(project =>
                fetch('../' + project.image).then(r => r.blob()).then(blob => createImageBitmap(blob)).then(bitmap => screen.addPhoto(bitmap)).catch(() => {})
            ))).catch(() => {});
        // Held, the view closes on the screen and what is round it: the camera's controls, Star's body.
        const close = new T.Box3().setFromObject(screenMesh);
        loaded[0].scene.traverse(node => { if (node.isMesh && device.body.test(node.name || node.parent?.name)) close.expandByObject(node); });
        close.getCenter(focusAt); close.getSize(focusSize);
        if (device.port) { lead = usbLead(device.port); loaded[0].scene.add(lead); poseLead(lead, 22); hangLead(lead); }
        if (device.swing) {
            const root = loaded[0].scene, parts = [];
            const bodyMeshes = [];
            root.traverse(node => { if (node.isMesh && /^Carabiner/i.test(node.name)) parts.push(node); if (node.isMesh && device.body.test(node.name)) bodyMeshes.push(node); });
            const group = new T.Group();
            group.position.set(...device.swing.map(mm));
            root.add(group); group.updateMatrixWorld(true);
            const middle = new T.Box3();
            for (const node of parts) { middle.expandByObject(node); group.attach(node); }
            const rest = root.worldToLocal(middle.getCenter(new T.Vector3())).sub(group.position).normalize();
            // Points over the carabiner, in millimetres from its bend; those in the loop itself (within
            // 6 mm of the bend) are where it is meant to pass through Star, so they are not tried.
            const pivot = group.position.clone().multiplyScalar(1000), samples = [];
            group.updateMatrixWorld(true);
            const ungroup = group.matrixWorld.clone().invert();
            // Every triangle is filled with points a millimetre apart, so its long straight bars are
            // tried along their length, not only at their ends; one point is kept per millimetre cube.
            const kept = new Set(), a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), q = new T.Vector3();
            for (const node of parts) {
                const at = node.geometry.attributes.position, index = node.geometry.index, count = index ? index.count : at.count;
                const toGroup = new T.Matrix4().multiplyMatrices(ungroup, node.matrixWorld);
                const corner = (v, i) => v.fromBufferAttribute(at, index ? index.getX(i) : i).applyMatrix4(toGroup).multiplyScalar(1000);
                for (let i = 0; i < count; i += 3) {
                    corner(a, i); corner(b, i + 1); corner(c, i + 2);
                    const n = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / SAMPLE_MM));
                    for (let u = 0; u <= n; u++) for (let v = 0; u + v <= n; v++) {
                        q.copy(a).multiplyScalar(1 - (u + v) / n).addScaledVector(b, u / n).addScaledVector(c, v / n);
                        const key = `${Math.round(q.x / SAMPLE_MM)},${Math.round(q.y / SAMPLE_MM)},${Math.round(q.z / SAMPLE_MM)}`;
                        if (q.length() > 6 && !kept.has(key)) { kept.add(key); samples.push(q.clone()); }
                    }
                }
            }
            // Solid too: the USB-C plug and its cable, straight down from the port, plugged in or out.
            const solid = bodyColumns(bodyMeshes, root), port = device.port;
            const inside = q => solid(q) || (Math.abs(q.x - port[0]) < 7 && Math.abs(q.z - port[2]) < 5 && q.y < port[1] + 7);
            const turn = new T.Quaternion(), p = new T.Vector3();
            const ways = sphereWays(SWING_WAYS), apart = Math.cos(2.2 * Math.sqrt(4 * Math.PI / SWING_WAYS));
            const clear = ways.map(way => {
                turn.setFromUnitVectors(rest, way);
                return !samples.some(q => inside(p.copy(q).applyQuaternion(turn).add(pivot)));
            });
            const near = ways.map((way, i) => ways.flatMap((other, j) => j !== i && way.dot(other) > apart ? [j] : []));
            let at0 = 0;
            ways.forEach((way, i) => { if (clear[i] && way.dot(rest) > ways[at0].dot(rest)) at0 = i; });
            // How far its far end reaches from the bend, in millimetres: where a hook takes it.
            const reach = samples.reduce((most, q) => Math.max(most, q.length()), 0);
            carabiner = {group, rest, ways, clear, near, reach, at: at0, home: at0, up: at0, hung: false, dir: ways[at0].clone(), vel: new T.Vector3()};
        }
        if (device.hold === 'upright') {
            const root = loaded[0].scene, moving = [];
            root.traverse(node => { if (node.isMesh && /^joystick_(cap|stick)/.test(node.name)) moving.push(node); if (node.isMesh && /^button_right_stem/.test(node.name)) power = node; });
            stick = new T.Group();
            stick.position.set(mm(JOYSTICK[0]), mm(JOYSTICK[1]), mm(JOYSTICK[2]));
            root.add(stick); stick.updateMatrixWorld(true);
            for (const node of moving) stick.attach(node);
            powerHome = power.position.clone();
            // The case: an ABS body printed screen-face down on a textured PEI sheet, in a TPU case
            // printed standing, its layers showing all round. The outermost shell is the TPU.
            root.updateMatrixWorld(true);
            root.traverse(node => {
                if (!node.isMesh || !/^full.case$/.test(node.name)) return;
                const local = v => v.applyMatrix3(new T.Matrix3().setFromMatrix4(node.matrixWorld).invert()).normalize();
                const pieces = shells(node.geometry);
                const size = p => p.box.getSize(new T.Vector3()).toArray().reduce((a, b) => a * b);
                const tpu = pieces.reduce((a, b) => size(b) > size(a) ? b : a), abs = pieces.filter(p => p !== tpu).flatMap(p => p.tris);
                node.geometry = node.geometry.clone();
                node.geometry.setIndex([...abs, ...tpu.tris]);
                node.geometry.clearGroups();
                node.geometry.addGroup(0, abs.length, 0); node.geometry.addGroup(abs.length, tpu.tris.length, 1);
                node.material = [pei({color: new T.Color(0x1b1b1e)}, local(new T.Vector3(0, 0, 1))),
                    pei({color: new T.Color(0x0f0f11)}, local(new T.Vector3(0, 1, 0)), {bed: false, roughness: .5})];
            });
            // The status LED shines through the small window beside the power button.
            root.traverse(node => { if (node.isMesh && /^button_left_cap/.test(node.name)) { led = node; led.material = led.material.clone(); led.material.toneMapped = false; led.userData.off = led.material.color.clone(); } });
        }
    }
    scene.add(hero);
    for (const model of models) hero.add(model.holder);

    // In the room: at its real size, standing on its table (Star hung by its carabiner from a printed
    // stand), turned a little off the view. Held, it comes up in front of the view.
    let restPos = null, restQ = null;
    const spotAt = place && new T.Vector3(...place.spot), viewFrom = place && new T.Vector3(...place.from);
    let mount = null;
    // Star's down off its stand to the desk, the camera's off its left end; then back over the
    // desk's edge and up into the surge protector. In the room's frame.
    const leadPath = () => {
        hero.updateMatrixWorld(true);
        const tail = lead.localToWorld(lead.userData.plug.position.clone().add(new T.Vector3(0, mm(-24), 0)));
        return mount ? desk.cablePath('glowlings', desk.starDrop(tail, mount)) : desk.cameraCable(tail, lead.userData);
    };
    const setCable = path => {
        const {cable} = lead.userData;
        const route = new T.CatmullRomCurve3(path.map(p => lead.worldToLocal(p.clone())), false, 'centripetal');
        cable.geometry.dispose();
        cable.geometry = new T.TubeGeometry(route, 600, mm(1.75), 10, false);
        fitBraid(cable.material, route.getLength());
    };
    const routeLead = () => setCable(leadPath());
    // Pulled out in the room, the plug drops on to what is under it and lies on its flat side, and
    // the cable falls slack and straightens out behind it; pushed home, it is lifted the same way back.
    let fallen = 0, falling = null;
    const fallFrom = () => {
        const {plug} = lead.userData;
        lead.updateMatrixWorld(true);
        const from = lead.localToWorld(plug.position.clone()), into = new T.Vector3(0, 1, 0).applyQuaternion(lead.getWorldQuaternion(new T.Quaternion()));
        // It lands pointing the way it came out; Star's, straight down out of it, toward the front.
        const way = into.clone().setY(0);
        if (way.lengthSq() < .1) way.set(0, 0, 1).applyQuaternion(mount.quaternion); else way.normalize();
        // The camera's falls clear of its end (out of the socket), not back under the camera.
        const up = new T.Vector3(0, 1, 0), at = from.clone().addScaledVector(way, mount ? .012 : -.014).setY((mount ? mount.position.y + .008 : DESK_TOP + MAT) + mm(3.2));
        const lie = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3().crossVectors(way, up), way, up));
        const hung = leadPath(), beyond = hung.findIndex(p => Math.hypot(p.x - from.x, p.z - from.z) > .07);
        const tail = at.clone().addScaledVector(way, -mm(24)), flat = tail.clone().addScaledVector(way, -.035);
        const sample = points => new T.CatmullRomCurve3(points, false, 'centripetal').getSpacedPoints(240);
        // Star's lead stays snapped in its stand's clip: the plug lies on the base, its cable straight back into the clip.
        const clipped = mount && hung.findIndex(p => mount.worldToLocal(p.clone()).z < desk.CLIP.z + desk.CLIP.long / 2);
        return {from, at, lie, hung: sample(hung), lying: sample(mount ? [tail, ...hung.slice(Math.max(1, clipped))] : desk.relax([tail, flat, ...hung.slice(Math.max(1, beyond))]))};
    };
    const poseFall = f => {
        const {plug} = lead.userData;
        if (f <= 0) { plug.quaternion.identity(); poseLead(lead, 22); falling = null; routeLead(); return; }
        falling ??= fallFrom();
        const {from, at, lie, hung, lying} = falling, inv = lead.getWorldQuaternion(new T.Quaternion()).invert();
        // Falling: across at an even pace, down faster and faster, turning flat as it lands.
        const where = from.clone().lerp(at, f).setY(from.y + (at.y - from.y) * f * f);
        const turn = new T.Quaternion().slerp(lie.clone().premultiply(inv), Math.min(1, f * 1.4));
        plug.position.copy(lead.worldToLocal(where.clone())); plug.quaternion.copy(turn);
        const tail = where.addScaledVector(new T.Vector3(0, 1, 0).applyQuaternion(turn.clone().premultiply(lead.getWorldQuaternion(new T.Quaternion()))), -mm(24));
        const s = ease(f), first = hung[0].clone().lerp(lying[0], s), shift = tail.sub(first);
        setCable(hung.map((p, i) => p.clone().lerp(lying[i], s).addScaledVector(shift, Math.max(0, 1 - i / 40))));
    };
    if (place) {
        hero.scale.setScalar(models[0].radius);
        const turned = Math.atan2(place.from[0], place.from[2]) - .3;
        restQ = new T.Quaternion().setFromEuler(new T.Euler(0, turned, 0));
        hero.quaternion.copy(restQ);
        const root = loaded[0].scene;
        hero.updateMatrixWorld(true);
        // Hung, its carabiner points straight up to the hook from the start.
        if (place.hang && carabiner) {
            const unroot = new T.Matrix3().setFromMatrix4(root.matrixWorld).invert();
            const best = want => carabiner.ways.reduce((most, way, i) => carabiner.clear[i] && way.dot(want) > carabiner.ways[most].dot(want) ? i : most, carabiner.at);
            const up = new T.Vector3(0, 1, 0).applyMatrix3(unroot).normalize();
            // In the hand it hangs down behind Star, clear of it.
            carabiner.home = best(new T.Vector3(-Math.sin(turned) * .6, -1, -Math.cos(turned) * .6).applyMatrix3(unroot).normalize());
            carabiner.at = best(up);
            carabiner.dir.copy(carabiner.ways[carabiner.at]);
            carabiner.up = carabiner.at; carabiner.hung = true;
            carabiner.group.quaternion.setFromUnitVectors(carabiner.rest, carabiner.dir);
        }
        lead?.removeFromParent();
        hero.updateMatrixWorld(true);
        const box = new T.Box3().setFromObject(hero);
        if (lead) root.add(lead);
        restPos = spotAt.clone().sub(box.getCenter(new T.Vector3()));
        restPos.y = spotAt.y - box.min.y + (place.hang ? .07 : 0);
        hero.position.copy(restPos);
        hero.traverse(node => {
            if (!node.isMesh) return;
            node.castShadow = node.receiveShadow = true;
            for (const material of [node.material].flat()) if (material.isMeshStandardMaterial && !material.userData.deepBlack) material.envMap = env;
        });
        if (place.hang && carabiner) {
            // Star's printed stand (`starStand` in trainui-room.js), its hook where the carabiner hangs.
            hero.updateMatrixWorld(true);
            const bend = carabiner.group.getWorldPosition(new T.Vector3());
            const hook = bend.addScaledVector(carabiner.dir.clone().transformDirection(root.matrixWorld), mm(carabiner.reach - 3));
            const size = box.getSize(new T.Vector3()), stand = desk.starStand(hook.y + .004 - spotAt.y, Math.max(size.x, size.z) / 2 + .01);
            stand.position.set(hook.x, spotAt.y, hook.z); stand.rotation.y = turned;
            scene.add(stand); mount = stand;
        }
        // The lead belongs to the stand: picked up, Star leaves it behind on the desk.
        if (lead && mount) { plugged = plugTarget = 1; poseLead(lead, 0); screen?.setCharging?.(true); routeLead(); scene.attach(lead); }
        // The camera's lead, plugged into the socket in its left end; looked at close on its table, a
        // click on the plug pulls it out or pushes it home.
        if (place.lead) {
            hero.updateMatrixWorld(true);
            lead = usbLead([0, 0, 0]); desk.seatCameraLead(lead, root);
            plugged = plugTarget = 1; poseLead(lead, 0); routeLead(); scene.attach(lead);
        }
    }

    // The cards: the piece whole, any companion, and the first piece opened.
    const cards = [{model: 0, kind: 'whole', label: words.productWhole},
        ...models.slice(1).map((m, i) => ({model: i + 1, kind: 'companion', label: words.productCompanion}))];
    const floats = models.map(model => entry.id in DEVICES ? [] : drifters(model, software ? 4 : SPOTS.length));
    const swarm = new T.Group();
    scene.add(swarm);

    const camera = place ? new T.PerspectiveCamera(50, 1, .01, 30) : new T.PerspectiveCamera(30, 1, .05, 40);
    camera.position.set(0, 0, 5.4);
    let baseZoom = 1;
    function resize() {
        const {width, height} = stage.getBoundingClientRect();
        gl.setSize(width, height, false);
        camera.aspect = width / Math.max(1, height);
        // In the room a tall phone widens its view, as the room's own viewer does.
        if (place) camera.fov = camera.aspect < .62 ? T.MathUtils.radToDeg(2 * Math.atan(Math.tan(T.MathUtils.degToRad(25)) * .62 / camera.aspect)) : 50;
        // Keep the whole of it in view on a tall phone as on a wide monitor.
        baseZoom = camera.zoom = place ? 1 : Math.min(1, camera.aspect / .95);
        camera.updateProjectionMatrix();
    }

    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const calm = still || document.documentElement.dataset.look === 'plain';
    let shown = -1, flock = [];

    function scatter(model) {
        swarm.clear();
        flock = floats[model].map((wrap, i) => {
            const [x, y, z, s] = SPOTS[i % SPOTS.length];
            wrap.scale.setScalar(s * 2 / wrap.userData.diagonal);
            wrap.rotation.set(Math.random() * 6, Math.random() * 6, 0);
            swarm.add(wrap);
            return {wrap, x, y, z, base: new T.Vector2(), push: new T.Vector2(),
                spin: .2 + Math.random() * .3, phase: Math.random() * 9, period: 5 + i % 5};
        });
    }
    function show(index) {
        const card = cards[index];
        models.forEach((model, i) => { model.holder.visible = i === card.model; });
        if (shown < 0 || cards[shown].model !== card.model) scatter(card.model);
        else flock.forEach(item => item.base.set((Math.random() - .5) * .3, (Math.random() - .5) * .3));
        shown = index;
        document.getElementById('dimensions').textContent = models[card.model].size;
        const [inner, middle, outer] = GLOWS[card.kind] || GLOWS.whole;
        glow.style.setProperty('--inner', inner); glow.style.setProperty('--middle', middle); glow.style.setProperty('--outer', outer);
        buttons.forEach((button, i) => button.setAttribute('aria-pressed', i === index));
    }

    // Where a point of the view (x, y from -1 to 1) lies at a depth z.
    function inView(target, x, y, z) {
        const half = Math.tan(T.MathUtils.degToRad(camera.fov / 2)) * (camera.position.z - z) / camera.zoom;
        return target.set(x * half * camera.aspect, y * half, z);
    }

    const pointer = new T.Vector2(), smooth = new T.Vector2(), rest = new T.Vector2();
    // A device turns freely in the hand: each drag turns it about the view's own axes, whichever way.
    const held = new T.Quaternion().setFromEuler(new T.Euler(.2, -.55, .06)), turnBy = new T.Quaternion(), upright = new T.Quaternion();
    const SIDEWAYS = new T.Vector3(0, 1, 0), DOWNWARDS = new T.Vector3(1, 0, 0);
    // Star turns only so far from its resting pose, and three seconds after the last touch eases back.
    const REST_TURN = new T.Euler(.2, -.55, .06), YAW_MAX = T.MathUtils.degToRad(70), PITCH_MAX = T.MathUtils.degToRad(20), SETTLE_MS = 3000;
    let yaw = 0, pitch = 0;
    const turnStar = (dx, dy) => {
        yaw = T.MathUtils.clamp(yaw + dx, -YAW_MAX, YAW_MAX); pitch = T.MathUtils.clamp(pitch + dy, -PITCH_MAX, PITCH_MAX);
    };
    // Down on its table, the view turns about it, 45° either way and no more.
    let orbit = 0, orbitTarget = 0;
    // Stepped back to the whole desk (1), where a click on another project opens its own viewer.
    let outward = 0, outwardTarget = 0;
    // Looking at a project on the desk that is opened on a second click (`peek`), and how far in (`peekAmt`).
    let peek = null, peekAt = null, peekAmt = 0;
    const orbitBy = by => { orbitTarget = T.MathUtils.clamp(orbitTarget + by, -Math.PI / 4, Math.PI / 4); lastInput = performance.now(); };
    let near = false, spin = 0, spinSpeed = 0, dragY = 0, dragging = null, lastInput = performance.now(), switching = null;
    // What of the piece lies under a point of the page.
    const ray = new T.Raycaster(), at = new T.Vector2();
    function hit(event) {
        const r = canvas.getBoundingClientRect();
        ray.setFromCamera(at.set((event.clientX - r.left) / r.width * 2 - 1, -((event.clientY - r.top) / r.height * 2 - 1)), camera);
        return ray.intersectObjects([models[cards[shown].model].holder, ...(lead?.parent === scene ? [lead] : [])], true)[0];
    }
    // A finger on Star's screen is followed by its eyes, as on the keychain.
    let touching = false, downAt = null;
    const touch = found => found?.object === screenMesh && found.uv && screen.touch?.(found.uv.x * firmware.width, (1 - found.uv.y) * firmware.height);
    stage.addEventListener('pointermove', event => {
        const r = stage.getBoundingClientRect();
        pointer.set((event.clientX - r.left) / r.width * 2 - 1, -((event.clientY - r.top) / r.height * 2 - 1));
        near = true;
        if (touching) { touch(hit(event)); lastInput = performance.now(); }
        // Star's eyes follow the cursor across the screen's plane, wherever it is on the page.
        if (!touching && screen?.look && screenFace) {
            const root = loaded[0].scene, rect = canvas.getBoundingClientRect();
            ray.setFromCamera(at.set((event.clientX - rect.left) / rect.width * 2 - 1, -((event.clientY - rect.top) / rect.height * 2 - 1)), camera);
            root.updateWorldMatrix(true, false);
            facing.setFromNormalAndCoplanarPoint(new T.Vector3(0, 0, 1).transformDirection(root.matrixWorld), root.localToWorld(screenFace.max.clone()));
            if (ray.ray.intersectPlane(facing, seen)) {
                root.worldToLocal(seen);
                screen.look((seen.x - screenFace.min.x) / (screenFace.max.x - screenFace.min.x) * firmware.width,
                    (1 - (seen.y - screenFace.min.y) / (screenFace.max.y - screenFace.min.y)) * firmware.height);
            }
        }
        if (touching) return;
        if (joy) {
            // The stick follows the finger a way, and sends that way once it has gone far enough.
            const dx = event.clientX - joy.x, dy = joy.y - event.clientY, far = Math.hypot(dx, dy);
            // Back near the middle it rests, ready to be tipped again.
            if (far < FLICK_PX / 2) { tipTarget.set(0, 0); joy.fired = false; joy.way = null; }
            else if (far > FLICK_PX) {
                // Swung round to another way while still held, it goes that way instead.
                const way = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'up' : 'down');
                if (joy.fired && way === joy.way) return;
                tipTarget.set(way === 'right' ? 1 : way === 'left' ? -1 : 0, way === 'up' ? 1 : way === 'down' ? -1 : 0);
                if (powered) screen.press(way);
                joy.fired = true; joy.way = way; joy.at = joy.last = performance.now();
            }
        }
        else if (aiming) {
            // Dragging the held camera turns its body, and what its lens sees with it.
            aimYaw = T.MathUtils.clamp(aimYaw + (event.clientX - aiming[0]) * .006, -AIM_YAW, AIM_YAW);
            aimPitch = T.MathUtils.clamp(aimPitch + (event.clientY - aiming[1]) * .006, -AIM_PITCH, AIM_PITCH);
            aiming = [event.clientX, event.clientY]; lastInput = performance.now();
        }
        else if (dragging !== null) {
            if (place && !focusTarget) { if (!outwardTarget) orbitBy((dragging - event.clientX) * .004); }
            else if (device?.hold === 'free') { turnStar((event.clientX - dragging) * .01, (event.clientY - dragY) * .01); dragY = event.clientY; }
            else if (device) {
                held.premultiply(turnBy.setFromAxisAngle(SIDEWAYS, (event.clientX - dragging) * .01));
                held.premultiply(turnBy.setFromAxisAngle(DOWNWARDS, (event.clientY - dragY) * .01));
                dragY = event.clientY;
            }
            else { spinSpeed = (event.clientX - dragging) * .01; spin += spinSpeed; }
            dragging = event.clientX; lastInput = performance.now();
        }
    });
    // Over the device on its table, the pointer shows it can be picked up.
    canvas.addEventListener('pointermove', event => {
        if (!place || dragging !== null) return;
        const own = !focusTarget && hit(event), other = !own && !focusTarget && outwardTarget && furniture && desk.picked(ray, furniture.pick);
        canvas.style.cursor = own || other ? 'pointer' : '';
        // On the whole desk only, what the pointer is over is outlined as well; zoomed in, nothing is.
        desk?.outline(outwardTarget && !peek ? (own ?models[cards[shown].model].holder : other?.object) : null);
    });
    canvas.addEventListener('pointerleave', () => desk?.outline(null));
    stage.addEventListener('pointerleave', () => { near = false; screen?.look?.(null); });
    canvas.addEventListener('pointerdown', event => {
        lastInput = performance.now(); downAt = [event.clientX, event.clientY];
        try { canvas.setPointerCapture(event.pointerId); } catch {} // a pointer already gone throws
        const found = device && hit(event);
        if (device?.port && found?.object === screenMesh) { touching = true; touch(found); }
        else if (focusTarget && found && /^joystick/.test(found.object.name)) joy = {x: event.clientX, y: event.clientY, fired: false};
        else if (focusTarget && device.hold === 'upright') aiming = [event.clientX, event.clientY];
        else { dragging = event.clientX; dragY = event.clientY; }
    });
    canvas.addEventListener('pointerup', event => {
        dragging = null;
        if (touching) { touching = false; screen.release?.(); }
        if (joy) {
            if (!joy.fired) { pushUntil = performance.now() + 160; if (powered) screen.press('press'); }
            joy = null; tipTarget.set(0, 0); return;
        }
        aiming = null;
        if (!device || !downAt || Math.hypot(event.clientX - downAt[0], event.clientY - downAt[1]) > 5) return;
        const found = hit(event);
        // On the whole desk: a click on this project closes back in on it, on another opens its viewer.
        // A project with no room of its own (the swerves) is first looked at where it lies, and opened on a second click.
        if (place && outwardTarget) {
            const other = !found && furniture && desk.picked(ray, furniture.pick);
            if (found) { outwardTarget = 0; peek = null; desk.outline(null); }
            else if (other && !trip) { if (desk.visitFirst(other.id) && peek?.id !== other.id) { peek = peekAt = desk.flight(other, camera); desk.outline(null); } else trip = desk.flight(other, camera, true); }
            else peek = null;
            return;
        }
        // A click on the lead pushes it home or pulls it out.
        if (lead && !focusTarget && found && lead.userData.pickable.includes(found.object)) { plugTarget = 1 - plugTarget; return; }
        // A click on the camera turns its back round. Held, the black button switches it off and
        // on again, and a click anywhere else but the controls puts it back down.
        // Picked up off its stand, Star comes off the stand's lead.
        if (!focusTarget) { if (found) { focusTarget = 1; if (lead?.parent === scene) plugTarget = 0; } else if (place) outwardTarget = 1; }
        // Star held stays held until a click off it.
        // A click off it puts it down and goes all the way out to the whole desk.
        else if (device.hold === 'free') { if (!found) { focusTarget = 0; if (place) outwardTarget = 1; } }
        else {
            if (found && /^button_right/.test(found.object.name)) {
                pressedAt = performance.now();
                powered = !powered;
                // Switched on it boots afresh, as the firmware does from cold, with the same card in it.
                if (powered) screen = firmware.create(surface, {view, card});
                else { const c = surface.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, surface.width, surface.height); texture.needsUpdate = true; }
            }
            else { focusTarget = 0; if (place) outwardTarget = 1; }
        }
    });
    canvas.addEventListener('keydown', event => {
        if (focusTarget && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); focusTarget = 0; return; }
        if (place && !outwardTarget && event.key === 'Escape') { event.preventDefault(); outwardTarget = 1; return; }
        if (focusTarget && device.hold === 'upright') {
            if (KEYS[event.key]) {
                event.preventDefault();
                const way = KEYS[event.key];
                if (way === 'press') pushUntil = performance.now() + 160;
                else { tipTarget.set(way === 'right' ? 1 : way === 'left' ? -1 : 0, way === 'up' ? 1 : way === 'down' ? -1 : 0); flickUntil = performance.now() + 160; }
                if (powered) screen.press(way);
            }
            return;
        }
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        if (place && !focusTarget) { event.preventDefault(); orbitBy(event.key === 'ArrowLeft' ? -.1 : .1); return; }
        if (device?.hold === 'free') turnStar(event.key === 'ArrowLeft' ? -.2 : .2, 0);
        else if (device) held.premultiply(turnBy.setFromAxisAngle(SIDEWAYS, event.key === 'ArrowLeft' ? -.2 : .2));
        else spinSpeed = event.key === 'ArrowLeft' ? -.12 : .12;
        lastInput = performance.now();
    });
    // Scrolling over the held camera steps through its menus and photos, a notch a step.
    let wheelAt = 0;
    canvas.addEventListener('wheel', event => {
        if (!focusTarget || device.hold !== 'upright') return;
        event.preventDefault();
        if (performance.now() - wheelAt < 140 || Math.abs(event.deltaY) < 4) return;
        wheelAt = performance.now();
        if (powered) screen.press(event.deltaY > 0 ? 'right' : 'left');
    }, {passive: false});

    // The card strip, each card a picture of what it shows, drawn by this same renderer.
    const strip = document.createElement('div');
    strip.className = 'product-cards';
    const buttons = cards.map((card, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'product-card';
        button.innerHTML = '<img alt=""><span></span>';
        button.querySelector('span').textContent = card.label;
        button.addEventListener('click', () => { lastInput = performance.now(); change(index); });
        strip.append(button);
        return button;
    });
    strip.hidden = cards.length < 2;
    stage.append(strip);

    // Pictures for the cards, taken once before the first frame shows.
    if (cards.length > 1) cards.forEach((card, index) => {
        gl.setSize(240, 240, false);
        camera.aspect = 1; camera.zoom = 1; camera.updateProjectionMatrix();
        models.forEach((model, i) => { model.holder.visible = i === card.model; });
        hero.rotation.set(.35, -.6, 0);
        gl.render(scene, camera);
        buttons[index].querySelector('img').src = canvas.toDataURL();
    });
    resize();
    new ResizeObserver(resize).observe(stage);
    show(0);

    function change(index) {
        if (switching || index === shown) return;
        if (still) { show(index); return; }
        switching = {index, start: performance.now(), swapped: false};
    }

    const spot = new T.Vector3(), away = new T.Vector2();
    // The view comes in from the whole desk, as the room's own viewer does.
    const ARRIVE_MS = 2200, viewAt = new T.Vector3(), lookAt = new T.Vector3(), heldAt = new T.Vector3();
    let last = 0, arrived = 0, shadowsAt = -1;
    if (place) {
        // Sent to the desk (`at=desk`) it opens on the whole of it; otherwise (from its card, or from
        // the desk) it closes in on the project where it stands on the desk, and a click picks it up.
        if (new URL(location.href).searchParams.get('at') === 'desk') outward = outwardTarget = 1;
        // The X: from its environment back to the whole desk; anywhere else it leaves for the site.
        window.cadBack = () => { if (!focusTarget) return false; focusTarget = 0; outwardTarget = 1; lastInput = performance.now(); return true; };
    }
    let told;
    function frame(time) {
        requestAnimationFrame(frame);
        // In the room: thirty frames a second at rest; while the view moves, every frame up to sixty.
        const moving = trip || switching || dragging !== null || aiming || arrived < ARRIVE_MS
            || Math.abs(focusTarget - focus) > 1e-3 || Math.abs(orbitTarget - orbit) > 1e-4 || Math.abs(outwardTarget - outward) > 1e-3 || Math.abs(+!!peek - peekAmt) > 1e-3;
        if (document.hidden || time - last < (software ? 40 : place && !moving ? 30 : 15)) return;
        const dt = Math.min(.1, (time - last) / 1000); last = time;
        // The view's easing goes by the clock, as tuned (thirty frames in the room, sixty out of it).
        const step = f => still ? 1 : 1 - (1 - f) ** (dt * (place ? 30 : 60));
        const seconds = time / 1000;
        if (!near) pointer.multiplyScalar(.97);
        // A device moves only when it is dragged, not after the pointer going by.
        smooth.lerp(device ? rest : pointer, calm ? .03 : .06);

        // Left alone, it moves on to the next card now and again.
        if (!calm && !switching && time - lastInput > IDLE_MS) { lastInput = time; change((shown + 1) % cards.length); }

        // A switch spins it up and blurs it, changes it at the fastest, then settles it with a
        // little overshoot; the drifting parts fly into it and back out somewhere new.
        let whirl = 0, blur = 0, gather = 0;
        if (switching) {
            const t = (time - switching.start) / 1000;
            if (t < .6) { const k = (t / .6) ** 2; whirl = k * Math.PI * 2; blur = k * 14; gather = ease(t / .5); }
            else {
                if (!switching.swapped) { switching.swapped = true; show(switching.index); }
                const k = Math.min(1, (t - .6) / 1.5);
                whirl = Math.PI * 2 * (1 + backOut(k, .7)); blur = 14 * (1 - ease(k * 2.5));
                gather = t < .9 ? 1 : 1 - backOut(Math.min(1, (t - .9) / .9), 1.5);
                if (k >= 1) { switching = null; whirl = 0; }
            }
        }
        canvas.style.filter = blur > .2 ? `blur(${blur.toFixed(1)}px)` : '';

        if (dragging === null) { spinSpeed *= .94; spin += spinSpeed; }
        const sway = calm || device ? 0 : Math.sin(seconds * .35) * .35;
        // Held, the camera comes round square to the viewer with its screen filling the middle.
        focus += (focusTarget - focus) * step(.08);
        const loose = 1 - ease(focus);
        if (place) {
            // The view: in from the room's doorway side, then on the table, turned about it; held, it
            // lifts to what the device is held up to.
            // No more than a frame's worth at a time: a first frame held up loading still starts the way in.
            arrived += Math.min(dt, 1 / 30) * 1000;
            const k = still ? 1 : Math.min(1, arrived / ARRIVE_MS), arrive = k * k * k * (k * (k * 6 - 15) + 10), e = 1 - loose;
            orbit += (orbitTarget - orbit) * step(.12);
            // In from the whole desk, or back out to it.
            outward += (outwardTarget - outward) * step(.07);
            // It starts where the last viewer left off, if it came from one, else on the whole desk.
            const over = desk.overview(camera), from = handoff ? {eye: new T.Vector3(...handoff.eye), target: new T.Vector3(...handoff.target)} : over;
            // Some are looked at so close they fill the view (`fit`, metres across and up).
            viewAt.copy(viewFrom);
            if (place.fit) { const half = Math.tan(T.MathUtils.degToRad(camera.fov / 2)); viewAt.setLength(Math.max(place.fit[0] / 2 / (half * camera.aspect), place.fit[1] / 2 / half) + .03); }
            camera.position.lerpVectors(viewAt.applyAxisAngle(SIDEWAYS, orbit).add(spotAt), over.eye, outward).lerp(from.eye, 1 - arrive);
            lookAt.copy(spotAt); lookAt.y += place.fit ? place.fit[1] / 2 - .01 : .05; lookAt.lerp(over.target, outward).lerp(from.target, 1 - arrive);
            peekAmt += (+!!peek - peekAmt) * step(.07);
            if (peekAt) { camera.position.lerp(peekAt.eye, ease(peekAmt)); lookAt.lerp(peekAt.target, ease(peekAmt)); if (!peek && peekAmt < 1e-3) peekAt = null; }
            // Off to another project: the view flies in toward it, then that project's viewer carries on.
            if (trip) {
                const t = ease(Math.min(1, (performance.now() - trip.start) / desk.FLIGHT_MS));
                camera.position.lerp(trip.eye, t); lookAt.lerp(trip.target, t);
            }
            if (place.held) lookAt.lerp(heldAt.set(...place.held), e);
            camera.lookAt(lookAt);
            // In the hand: square to the view, turned by the drag, its screen and controls filling it.
            if (device.hold === 'upright') { if (!focusTarget) { aimYaw *= .9; aimPitch *= .9; } upright.setFromEuler(new T.Euler(aimPitch, aimYaw, 0)); }
            else {
                if (dragging === null && time - lastInput > SETTLE_MS) { const s = still ? 1 : 1 - Math.exp(-dt * 3); yaw -= yaw * s; pitch -= pitch * s; }
                upright.setFromEuler(new T.Euler(pitch, yaw, 0));
            }
            const inHand = upright.premultiply(camera.quaternion), scale = models[0].radius;
            const half = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
            // Picked up, Star fills the view, the camera its screen and controls.
            const [wide, tall] = device.hold === 'free' ? [2.2, 2.2] : [1.1, 1.5];
            const away = Math.max(focusSize.x * scale * wide / (2 * half * camera.aspect), focusSize.y * scale * tall / (2 * half)) + focusSize.z * scale / 2;
            heldAt.set(0, 0, -away).applyQuaternion(camera.quaternion).add(camera.position).sub(focusAt.clone().multiplyScalar(scale).applyQuaternion(inHand));
            hero.quaternion.slerpQuaternions(restQ, inHand, e);
            hero.position.lerpVectors(restPos, heldAt, e);
            hero.position.y += Math.sin(Math.PI * e) * .04;
        }
        else if (device?.hold === 'upright') {
            if (!focusTarget) { aimYaw *= .9; aimPitch *= .9; }
            upright.setFromEuler(new T.Euler(aimPitch, aimYaw, 0));
            hero.quaternion.copy(held).slerp(upright, 1 - loose);
        }
        else if (device) {
            if (dragging === null && time - lastInput > SETTLE_MS) { const k = still ? 1 : 1 - Math.exp(-dt * 3); yaw -= yaw * k; pitch -= pitch * k; }
            hero.quaternion.setFromEuler(new T.Euler(REST_TURN.x + pitch, REST_TURN.y + yaw, REST_TURN.z));
        }
        else hero.rotation.set(.2 - smooth.y * .35, -.55 + sway + smooth.x * .7 + spin + whirl, .06 + smooth.x * .05);
        if (!place) {
            hero.position.set(0, calm ? 0 : Math.sin(seconds * 1.05) * .06, 0).lerp(focusAt.clone().applyQuaternion(hero.quaternion).negate(), 1 - loose);
            // The held view fits the screen and joystick with a margin, on a tall phone as on a monitor.
            const half = Math.tan(T.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
            const fit = focusSize.x ? Math.min(2 * half * camera.aspect / (focusSize.x * 1.1), 2 * half / (focusSize.y * 1.5)) : baseZoom;
            const zoom = T.MathUtils.lerp(baseZoom, fit, 1 - loose);
            if (Math.abs(camera.zoom - zoom) > 1e-4) { camera.zoom = zoom; camera.updateProjectionMatrix(); }
        }

        for (const screen of models[cards[shown].model].screens) screen.emissiveIntensity = 1 + .2 * Math.sin(seconds * 2.1);
        if (screen && powered) { screen.update(time); texture.needsUpdate = true; }
        if (led) {
            // Lit, the window shows the LED's own violet and nothing else: lit white on top of it, or
            // tone-mapped, it reads pink.
            const on = powered && screen.ledOn?.();
            led.material.color.copy(on ? BLACK : led.userData.off);
            led.material.emissive.copy(on ? LED_PURPLE : BLACK);
            led.material.emissiveIntensity = on ? 1 : 0;
        }
        if (stick) {
            if (joy?.way && powered && time - joy.at > REPEAT_AFTER_MS && time - joy.last > REPEAT_EVERY_MS) { joy.last = time; screen.press(joy.way); }
            if (!joy && flickUntil && time > flickUntil) { flickUntil = 0; tipTarget.set(0, 0); }
            tip.lerp(tipTarget, .35);
            pushed += ((time < pushUntil ? 1 : 0) - pushed) * .4;
            stick.rotation.set(-tip.y * TIP, tip.x * TIP, 0);
            stick.position.z = mm(JOYSTICK[2] - PUSH_MM * pushed);
            power.position.copy(powerHome);
            // Its node is turned a quarter round, so in toward the case is up its own y.
            power.position.y += mm(.6) * Math.max(0, 1 - (time - pressedAt) / 180);
        }
        if (carabiner) {
            const root = loaded[0].scene;
            root.updateWorldMatrix(true, false);
            unturn.setFromMatrix4(root.matrixWorld).invert();
            const {dir, vel, ways, clear, near} = carabiner;
            // Up to its hook on the stand, else down.
            const hung = place?.hang && !focusTarget;
            aim.set(0, hung ? 1 : -1, 0).applyMatrix3(unturn).normalize();
            // Lifted off the hook or hung back on it, it goes from one way of resting to the other
            // with the move: there is no swing over Star between them that stays clear of it.
            if (place?.hang && carabiner.hung !== hung) {
                carabiner.hung = hung; carabiner.at = hung ? carabiner.up : carabiner.home;
                dir.copy(ways[carabiner.at]); vel.set(0, 0, 0);
            }
            // Spring toward the way down, damped, kept tangent to its swing.
            vel.addScaledVector(aim.sub(dir), SWING_K * dt).multiplyScalar(Math.max(0, 1 - SWING_DAMP * dt));
            vel.addScaledVector(dir, -vel.dot(dir));
            // No further in a frame than the ways beside its own reach.
            if (vel.length() * dt > .06) vel.setLength(.06 / dt);
            // It only ever moves into a clear way beside the one it is in: against Star it slides along
            // it, or, with nowhere clear to go, stops dead, so it neither passes in nor chatters there.
            for (let tries = 0; tries < 2; tries++) {
                const next = nearestOf(ways, near, carabiner.at, pull.copy(dir).addScaledVector(vel, dt).normalize());
                if (clear[next]) { dir.copy(pull); carabiner.at = next; break; }
                aim.copy(ways[next]).sub(dir); aim.addScaledVector(dir, -aim.dot(dir)).normalize();
                vel.addScaledVector(aim, -Math.max(0, vel.dot(aim)));
                if (tries) vel.set(0, 0, 0);
            }
            carabiner.group.quaternion.setFromUnitVectors(carabiner.rest, dir);
        }
        // The lead slides home or out; Star sees the charge the moment it is seated, as the
        // board does, and its loss the moment it starts out.
        if (lead && place && (plugTarget ? fallen > 0 : fallen < 1)) {
            // Pulled out, it drops from the socket at once: no slide out first.
            if (!plugTarget && plugged) { plugged = 0; screen.setCharging?.(false); }
            fallen = still ? 1 - plugTarget : T.MathUtils.clamp(fallen + (plugTarget ? -dt / .5 : dt / .4), 0, 1);
            poseFall(fallen);
        }
        else if (lead && Math.abs(plugTarget - plugged) > .0005) {
            const was = plugged;
            plugged = still ? plugTarget : plugged + (plugTarget - plugged) * .09;
            if (Math.abs(plugTarget - plugged) < .0005) plugged = plugTarget;
            poseLead(lead, 22 * (1 - ease(plugged))); if (place) routeLead(); else hangLead(lead);
            if (plugTarget === 1 && plugged === 1) screen.setCharging?.(true);
            if (plugTarget === 0 && was === 1) screen.setCharging?.(false);
        }

        // Drifting parts float, turn, shy from the pointer and shift a little with it for depth.
        for (const item of flock) {
            const phase = (seconds + item.phase) * Math.PI * 2 / item.period;
            const x = item.x + item.base.x, y = item.y + item.base.y + (calm ? 0 : Math.sin(phase) * .03);
            away.set(x - pointer.x, y - pointer.y);
            const distance = away.length(), force = near && distance < .45 ? (.45 - distance) / .45 : 0;
            item.push.lerp(away.normalize().multiplyScalar(force * .25), .1);
            const shift = item.z * .12, keep = 1 - gather;
            item.wrap.position.copy(inView(spot, (x + item.push.x + smooth.x * shift) * keep, (y + item.push.y + smooth.y * shift) * keep, item.z * keep));
            item.wrap.children[0].scale.setScalar(Math.max(.001, keep));
            if (!calm) { item.wrap.rotation.y += dt * item.spin * (1 + force * 5); item.wrap.rotation.x += dt * item.spin * .4; }
        }

        roomTick?.(); furniture?.update(time);
        // The shadows move with the device in the hand or on its way, the plug and carabiner, and
        // the clock's hands once a second.
        if (place && (focusTarget || Math.abs(focus - focusTarget) > .001 || Math.abs(plugTarget - plugged) > .0005 || (fallen > 0 && fallen < 1)
            || carabiner?.vel.lengthSq() > 1e-6 || Math.floor(time / 1000) !== shadowsAt)) { shadowsAt = Math.floor(time / 1000); gl.shadowMap.needsUpdate = true; }
        const next = trip && desk.carryOn(trip, gl.domElement, camera);
        if (next === 'land') { desk.land(trip, gl, scene, camera, lookAt); trip = null; return; }
        if (next === 'end') trip = null;
        if (next === 'idle') return;
        // The sidebar follows the view: this project, the one looked at, or the desk alone.
        const about = !place || !outwardTarget ? entry.id : peek?.id ?? null;
        if (about !== told) { told = about; window.cadProject?.(about); }
        gl.render(scene, camera);
        reveal();
    }
    // In the room, everything the first frames would do is done first (`warm` in trainui-room.js).
    if (place) { await Promise.race([photos, new Promise(done => setTimeout(done, 3000))]); await desk.warm(gl, scene, camera); }
    requestAnimationFrame(frame);
}
