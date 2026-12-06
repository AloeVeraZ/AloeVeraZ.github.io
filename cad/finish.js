import * as T from 'three';
import { pei } from './showcase.js';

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
    plastic: m => ({ color: m.color.clone(), metalness: 0, roughness: .48 })
};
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
const luma = c => .2126 * c.r + .7152 * c.g + .0722 * c.b;
const hsl = {};

function finishOf(names, material) {
    const own = names.slice(0, 3).join(' '), all = names.join(' ');
    const { s, l } = material.color.getHSL(hsl, T.SRGBColorSpace);
    // A pulley's name says belt; it is metal (steel, as built), unless it is a printed one.
    if (/pulley|(^| )3417-/.test(own) && !PRINTED.test(all)) return 'steel';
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
    root.traverse(node => {
        const source = node.material;
        if (!node.isMesh || !source?.isMeshStandardMaterial || source.userData.finish || source.map || source.emissiveMap || source.transparent) return;
        const names = [];
        for (let n = node; n; n = n.parent) if (n.name) names.push(n.name.toLowerCase().replace(/_/g, ' '));
        const finish = finishOf(names, source), key = source.uuid + finish;
        if (!made.has(key)) {
            // A printed part is taken to have lain on the bed on a face along its CAD z axis.
            const material = finish === 'printed'
                ? instancedPei(pei(source, new T.Vector3(0, 0, 1), { roughness: .62 }))
                : Object.assign(source.clone(), FINISHES[finish](source));
            if (envMap && material.metalness > .5) material.envMap = envMap;
            material.userData = { ...source.userData, finish };
            made.set(key, material);
        }
        node.material = made.get(key);
        if (!smoothed.has(node.geometry)) smoothNormals(node.geometry), smoothed.add(node.geometry);
    });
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
