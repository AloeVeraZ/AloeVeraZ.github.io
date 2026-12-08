import * as T from 'three';
import { pei } from './showcase.js';
import { mergeGeometries } from './vendor/utils/BufferGeometryUtils.js';
import { solidGeometries } from './drivetrain.js';

// The CAD exports carry one flat colour per body and nothing of what it is made of, so every part
// read as the same half-metal plastic. Each part's finish is read from its name (and the names of
// the assemblies it sits in) and, failing that, from its colour: bare and anodized aluminium,
// zinc-plated and black-oxide steel hardware, rubber treads and belts, printed plastic with its
// layers, moulded plastic for boards and connectors.
const HARDWARE = /screw|bolt|(^|[^a-z])nut|locknut|washer|e-?clip|shaft|axle|(^|[^a-z])pin([^a-z]|$)|standoff|bearing|race|spring|magnet|rivet|\d{5}a\d{3}/;
const RUBBER = /tread|tire|tyre|roller|belt|o-?ring|grommet|rubber/;
const PRINTED = /3d.?print|printed|3dp|pod.?(rotation.?)?pulley|wheel.?holder|(^| )core( |$)|(^|[^a-z])(pla|petg|tpu|asa|abs)([^a-z]|$)|nylon/;
const ELECTRONIC = /pcb|board|sticker|jst|usb|(^|[^a-z])led([^a-z]|$)|button|battery|connector|header|terminal|xt[36]0|switch|label|lcd|screen|display/;
// goBILDA's part numbers say what a part is: 28xx screws and nuts (zinc-plated), 16xx bearings and
// 21xx shafts (steel), 11xx-15xx, 13xx and 23xx structure and hubs (bare aluminium). REV, AndyMark
// and Axon parts keep their makers' colours.
const GOBILDA_STEEL = /(^| )(28|16|21)\d\d-\d{4}/;
const GOBILDA_ALUMINIUM = /(^| )(1[0-5]|23)\d\d-\d{4}/;
const VENDOR = /(^| )(rev-\d|am-\d|axon)/;
// Every gear is silver: a colour on one is a highlight, never its finish.
export const GEAR = /gear(?!box)|bevel|pinion|sprocket|kpl32|2303-4008-0024/i;
const MACHINED = /frame|plate|bracket|channel|tube|rail|chassis|cnc|gusset|extrusion|mount|motor|gearbox|housing/;

// What each finish is, in linear colour where it replaces the CAD's own.
const FINISHES = {
    // Bead-blasted, clear-anodized 6061: bright and soft, no mirror in it.
    aluminium: m => ({ color: new T.Color(.78, .79, .8), metalness: 1, roughness: .42 }),
    // Dyed anodizing keeps the CAD's colour: the dye sits in the oxide over the metal, so part of it reads as paint.
    anodized: m => ({ color: m.color.clone(), metalness: .6, roughness: .36 }),
    blackAnodized: () => ({ color: new T.Color(.018, .018, .021), metalness: .85, roughness: .4 }),
    steel: () => ({ color: new T.Color(.6, .61, .63), metalness: 1, roughness: .3 }),
    blackOxide: () => ({ color: new T.Color(.025, .025, .027), metalness: .8, roughness: .45 }),
    rubber: m => ({ color: luma(m.color) > .3 ? new T.Color(.012, .012, .013) : m.color.clone(), metalness: 0, roughness: .86 }),
    tpu: m => ({ color: m.color.clone(), metalness: 0, roughness: .7 }),
    plastic: m => ({ color: m.color.clone(), metalness: 0, roughness: .48 }),
    // Clean matte print, no layer lines or grain: Scrappy's white PLA, which the pei finish made look rough.
    matte: m => ({ color: m.color.clone(), metalness: 0, roughness: .72 }),
    // A textured PEI sheet's powder coat: matte, since any shine on its flat top mirrored the room's lamps as bands.
    powder: m => ({ color: m.color.clone(), metalness: .05, roughness: .9 })
};
const NAMED = new Map([['printed_white', 'matte'], ['bed_textured_pei', 'powder'], ['brass_nut', 'anodized'], ['steel_joint', 'steel'],
    ['stepper_body', 'anodized'], ['stepper_cap', 'blackAnodized'], ...['driver_black', 'driver_hole', 'oled_board', 'oled_glass', 'jst_red', 'driver_button'].map(n => [n, 'plastic']),
    ['driver_screw', 'steel'], ['driver_pin', 'anodized']]);
// The exports store normals in 8 bits, so curved metal shows bands of flat steps. Each vertex
// takes the normal worked out again from its faces at full precision, unless that strays far from
// the exported one, where the export welded across a sharp edge and its own normal is kept.
const KEEP_EDGE = Math.cos(12 * Math.PI / 180);
function smoothNormals(geometry) {
    const stored = geometry.attributes.normal;
    if (!geometry.index || !stored || stored.array instanceof Float32Array) return;
    geometry.deleteAttribute('normal');
    geometry.computeVertexNormals();
    const normal = geometry.attributes.normal, a = new T.Vector3(), b = new T.Vector3();
    for (let i = 0; i < normal.count; i++) {
        a.fromBufferAttribute(stored, i).normalize();
        if (b.fromBufferAttribute(normal, i).dot(a) < KEEP_EDGE) normal.setXYZ(i, a.x, a.y, a.z);
    }
}
// pei() turns its print direction by the mesh's own matrix only; a batched part's turn is in its
// instance matrix as well.
function instancedPei(material) {
    const compile = material.onBeforeCompile, key = material.customProgramCacheKey();
    material.onBeforeCompile = (shader, renderer) => {
        compile(shader, renderer);
        shader.vertexShader = shader.vertexShader.replace('vFront = normalize(normalMatrix * uFront);',
            '#ifdef USE_INSTANCING\nvFront = normalize(normalMatrix * mat3(instanceMatrix) * uFront);\n#else\nvFront = normalize(normalMatrix * uFront);\n#endif');
    };
    material.customProgramCacheKey = () => 'finish-' + key;
    return Object.assign(material, { metalness: 0 });
}
// OmniBot is printed all through but its STEP is flat grey (and "bearing side" reads as hardware):
// its three panels, the electronics plate, the screen mount, the wheels with their hubs and the
// rollers are printed: the body and wheels in one black filament, as built (assets/omnibot-assembled.webp),
// and the TPU rollers white, so they never read as the chassis. The bearing placeholder,
// motors, servo and the Pi are not printed.
const OMNIBOT_PRINTED = /(battery|screen|bearing) side|screen placement|compound( \d+)? electronics|omni wheel better|roller( \d+)? omni bot/;
const BLACK = new T.Color(0x2b2b2e);   // a plain black filament, not the deepest
const OMNIBOT_FILAMENT = {body: BLACK, wheel: BLACK, roller: new T.Color(0xe8e7e3)};
const omnibotPrint = own => !OMNIBOT_PRINTED.test(own) || /placeholder/.test(own) ? null
    : /roller( \d+)? omni bot/.test(own) ? 'roller' : /omni wheel better/.test(own) ? 'wheel' : 'body';
// Where two of OmniBot's body prints meet, a fine dark line along the joint, as two bolted-together
// prints show (`seams`): the edges of one that lie along edges of another, each drawn as a 0.6 mm
// square rod half sunk in the surface, a child of the print it belongs to so it moves with it.
const SEAM_TOLERANCE = .0003, SEAM_WIDTH = .0006;
function seams(prints) {
    const edges = prints.map(node => {
        const g = new T.EdgesGeometry(node.geometry, 30), at = g.attributes.position, out = [];
        for (let i = 0; i < at.count; i += 2) out.push([new T.Vector3().fromBufferAttribute(at, i).applyMatrix4(node.matrixWorld), new T.Vector3().fromBufferAttribute(at, i + 1).applyMatrix4(node.matrixWorld)]);
        g.dispose();
        return out;
    });
    // The edges of every print but the one asked about, in 5 mm cells along their length.
    const CELL = .005, cells = new Map(), cellOf = p => `${Math.floor(p.x / CELL)},${Math.floor(p.y / CELL)},${Math.floor(p.z / CELL)}`;
    edges.forEach((list, owner) => list.forEach(([a, b]) => {
        const steps = Math.ceil(a.distanceTo(b) / (CELL / 2)) + 1;
        for (let k = 0; k <= steps; k++) { const c = cellOf(a.clone().lerp(b, k / steps)); (cells.get(c) ?? cells.set(c, []).get(c)).push([a, b, owner]); }
    }));
    const line = new T.Line3(), near = new T.Vector3(), lies = (p, owner) => {
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
            const c = `${Math.floor(p.x / CELL) + dx},${Math.floor(p.y / CELL) + dy},${Math.floor(p.z / CELL) + dz}`;
            for (const [a, b, other] of cells.get(c) ?? []) if (other > owner && line.set(a, b).closestPointToPoint(p, true, near).distanceTo(p) < SEAM_TOLERANCE) return true;
        }
        return false;
    };
    const dark = new T.MeshStandardMaterial({color: 0x030304, roughness: .9});
    prints.forEach((node, owner) => {
        const rods = [];
        for (const [a, b] of edges[owner]) {
            const length = a.distanceTo(b);
            if (length < .002 || !lies(a, owner) || !lies(b, owner) || !lies(a.clone().lerp(b, .5), owner)) continue;
            const rod = new T.BoxGeometry(SEAM_WIDTH, length, SEAM_WIDTH);
            rod.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
            rods.push(rod.translate(...a.clone().lerp(b, .5).toArray()));
        }
        if (!rods.length) return;
        const geometry = mergeGeometries(rods).applyMatrix4(node.matrixWorld.clone().invert());
        const mesh = new T.Mesh(geometry, dark);
        mesh.userData.finish = 'seam'; mesh.castShadow = false; mesh.receiveShadow = true;
        node.add(mesh);
    });
}
// Kiwi V1's chassis is one unnamed COMPOUND under the robot: its light 1/4" top plate is smoked
// acrylic, the dark belly pan under it aluminium. The COMPOUND under Base is the electronics box,
// printed upright in white PLA with its layers showing.
const KIWI_V1 = /^kiwi swerve v1/;
function kiwiV1Part(all, material) {
    // The loader numbers repeated names (COMPOUND_2) and calls unnamed nodes _1, _2.
    const names = all.filter(n => !/^ ?\d*$/.test(n)).map(n => n.replace(/ \d+$/, ''));
    // The Kiwi V2's odometry battery holder (its SOLID), printed in black.
    const solid = names.indexOf('solid');
    if (solid >= 0 && solid < 2 && names[solid + 1] === 'battery holder' && names.includes('kiwi swerve odometry')) return 'mount';
    const at = names.indexOf('compound');
    if (at < 0) return null;
    if (KIWI_V1.test(names[at + 1] ?? '')) return luma(material.color) > .5 ? 'acrylic' : 'pan';
    return names[at + 1] === 'base' && KIWI_V1.test(names[at + 2] ?? '') ? 'box' : null;
}
const SMOKED = color => new T.MeshPhysicalMaterial({color, roughness: .05, metalness: 0, clearcoat: 1, clearcoatRoughness: .04,
    transparent: true, opacity: .55, depthWrite: false, side: T.DoubleSide});
const luma = c =>.2126 * c.r + .7152 * c.g + .0722 * c.b;
const hsl = {};

function finishOf(names, material) {
    const own = names.slice(0, 3).join(' '), all = names.join(' ');
    const { s, l } = material.color.getHSL(hsl, T.SRGBColorSpace);
    // A pulley's name says belt; it is metal (steel, as built), unless it is a printed one.
    if (/pulley|(^| )3417-/.test(own) && !PRINTED.test(all)) return 'steel';
    if (omnibotPrint(own)) return 'printed';
    // Scrappy's export names its finishes (cad/blender/scrappy.py): by colour white prints read as aluminium.
    if (NAMED.has(material.name)) return NAMED.get(material.name);
    if (GEAR.test(own)) return 'aluminium';
    if (RUBBER.test(own)) return /belt|roller|tire|tyre/.test(own) || l < .45 ? 'rubber' : 'tpu';
    // A Colson's hub is grey moulded plastic, its tread black rubber.
    if (/colson/.test(own)) return l < .3 ? 'rubber' : 'plastic';
    if (GOBILDA_STEEL.test(own)) return l < .3 ? 'blackOxide' : 'steel';
    if (GOBILDA_ALUMINIUM.test(own)) return 'aluminium';
    if (HARDWARE.test(own)) return l < .3 ? 'blackOxide' : 'steel';
    if (VENDOR.test(all) && s > .25) return 'plastic';
    if (ELECTRONIC.test(own)) return 'plastic';
    if (PRINTED.test(all)) return 'printed';
    if (s > .25 && l > .08 && l < .92) return MACHINED.test(own) ? 'anodized' : 'printed';
    if (l > .55) return 'aluminium';
    if (l > .3) return 'steel';
    return MACHINED.test(own) ? 'blackAnodized' : 'plastic';
}

// Gives every glTF part under root the finish it would have in real life. Materials with a
// picture or a glow of their own, or already given a finish, are left as they are. In a scene
// without an environment map, envMap is what the metals reflect.
export function realistic(root, { envMap = null } = {}) {
    const made = new Map(), smoothed = new Set();
    root.updateMatrixWorld(true);
    // OmniBot's rollers: most stand loose under the robot, the rest are shells inside each wheel's
    // mesh, split off here into meshes of their own.
    const wheels = [];
    root.traverse(n => { if (/^Omni[_ ]wheel[_ ]better/.test(n.name)) wheels.push(n); });
    for (const wheel of wheels) {
        const meshes = []; wheel.traverse(n => { if (n.isMesh && /^COMPOUND/.test(n.parent?.name ?? '')) meshes.push(n); });
        for (const mesh of meshes) {
            // The shells share the mesh's whole vertex buffer, so each is measured by its own triangles.
            const shells = solidGeometries(mesh.geometry), at = mesh.geometry.attributes.position, scale = new T.Vector3().setFromMatrixScale(mesh.matrixWorld);
            const size = g => { const box = new T.Box3(), p = new T.Vector3(); for (const i of g.index.array) box.expandByPoint(p.fromBufferAttribute(at, i)); return box.getSize(p).multiply(scale); };
            const small = shells.filter(g => Math.max(...size(g).toArray()) < .065);
            if (!small.length || small.length === shells.length) continue;
            const rest = mesh.geometry.clone();
            rest.setIndex(shells.filter(g => !small.includes(g)).flatMap(g => Array.from(g.index.array)));
            mesh.geometry = rest;
            for (const g of small) {
                const roller = new T.Mesh(g, mesh.material);
                roller.position.copy(mesh.position); roller.quaternion.copy(mesh.quaternion); roller.scale.copy(mesh.scale);
                roller.userData.roller = true; mesh.parent.add(roller);
            }
        }
    }
    root.updateMatrixWorld(true);
    const bodyPrints = [];
    root.traverse(node => {
        const source = node.material;
        if (!node.isMesh || !source?.isMeshStandardMaterial || source.userData.finish || source.map || source.emissiveMap || source.transparent) return;
        const names = [];
        for (let n = node; n; n = n.parent) if (n.name) names.push(n.name.toLowerCase().replace(/_/g, ' '));
        const kiwi = kiwiV1Part(names, source);
        if (kiwi) {
            const key = source.uuid + kiwi;
            if (!made.has(key)) {
                const material = kiwi === 'acrylic' ? SMOKED(0xe2620f)
                    : kiwi === 'pan' ? Object.assign(source.clone(), FINISHES.aluminium(source), {roughness: .34})
                    : instancedPei(pei({color: kiwi === 'mount' ? new T.Color(.035, .035, .038) : new T.Color(.86, .86, .84), side: source.side}, new T.Vector3(0, 1, 0),
                        {roughness: .6, layer: +(.0003 / node.matrixWorld.getMaxScaleOnAxis()).toPrecision(4), depth: .5}));
                if (envMap) material.envMap = envMap;
                material.userData = {...source.userData, finish: kiwi === 'pan' ? 'aluminium' : kiwi === 'acrylic' ? 'acrylic' : 'printed'};
                made.set(key, material);
            }
            node.material = made.get(key);
            if (kiwi === 'acrylic') node.userData.clear = true;
            if (!smoothed.has(node.geometry)) smoothNormals(node.geometry), smoothed.add(node.geometry);
            return;
        }
        const finish = finishOf(names, source);
        let filament = finish === 'printed' && omnibotPrint(names.slice(0, 3).join(' '));
        if (node.userData.roller) filament = 'roller';
        // A printed part is taken to have lain on the bed on a face along its CAD z axis; an OmniBot
        // wheel or hub on its face, its axle (its mesh's thinnest way) up, and its body parts upside
        // down, their tops on the PEI sheet. OmniBot's layers are 0.4 mm, their ridges shallow, so
        // they read as a fine even texture up every side, as on a good print, not as stripes. The
        // export stores positions quantized and scales them back in the node, so lengths are divided
        // by its scale.
        let front = new T.Vector3(0, 0, 1), layer = .0002;
        if (filament) {
            if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
            const size = node.geometry.boundingBox.getSize(new T.Vector3()).toArray(), thin = size.indexOf(Math.min(...size)), scale = node.matrixWorld.getMaxScaleOnAxis();
            front = filament !== 'body' ? new T.Vector3().setComponent(thin, 1)
                : new T.Vector3(0, 0, 1).transformDirection(new T.Matrix4().copy(root.matrixWorld).invert().multiply(node.matrixWorld).invert()).normalize();
            layer = +(.0004 / scale).toPrecision(4);
            if (filament === 'body') bodyPrints.push(node);
        }
        const key = source.uuid + finish + filament + front.toArray() + layer;
        if (!made.has(key)) {
            const material = finish === 'printed'
                ? instancedPei(pei(filament ? {color: OMNIBOT_FILAMENT[filament], side: source.side} : source, front,
                    filament ? { roughness: .68, layer, depth: .28, satin: true } : { roughness: .62 }))
                : Object.assign(source.clone(), FINISHES[finish](source));
            if (envMap && material.metalness > .5) material.envMap = envMap;
            material.userData = { ...source.userData, finish };
            made.set(key, material);
        }
        node.material = made.get(key);
        if (!smoothed.has(node.geometry)) smoothNormals(node.geometry), smoothed.add(node.geometry);
    });
    if (bodyPrints.length > 1) seams(bodyPrints);
    return root;
}

// A photo studio for the metals to reflect: near black all round, a big softbox overhead, a strong
// strip to the left and a weaker one to the right, a low wall of light in front and a dim floor.
// Bare metal is the room it stands in, and an even room left it flat grey.
export function studio(renderer) {
    const scene = new T.Scene(), light = (w, h, power, x, y, z) => {
        const panel = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(power, power, power * .98), side: T.DoubleSide }));
        panel.position.set(x, y, z); panel.lookAt(0, 0, 0); scene.add(panel);
    };
    scene.add(new T.Mesh(new T.SphereGeometry(20, 32, 16), new T.MeshBasicMaterial({ color: new T.Color(.035, .035, .04), side: T.BackSide })));
    light(10, 10, 4.5, 0, 8, 0);
    light(2.2, 10, 7, -8, 2, 2);
    light(2.2, 10, 2.4, 8, 2.5, -1.5);
    light(12, 1.6, 1.6, 0, 1, 8);
    light(30, 30, .05, 0, -6, 0);
    const generator = new T.PMREMGenerator(renderer), texture = generator.fromScene(scene, .02).texture;
    generator.dispose();
    scene.traverse(node => { node.geometry?.dispose(); node.material?.dispose(); });
    return texture;
}
