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
// The goBILDA diff pod's left-hand gears are mirrors its CAD calls spacers.
export const GEAR = /gear(?!box)|bevel|pinion|sprocket|kpl32|2303-\d{4}-\d{4}|^spacer ?(\(4\))?\(mirror\) \(1\)\(mirror\)/i;
const MACHINED = /frame|plate|bracket|channel|tube|rail|chassis|cnc|gusset|extrusion|mount|motor|gearbox|housing/;
// A bought part carries its maker's number: goBILDA 1120-0014-0360, REV-41-2714, am-5271, McMaster
// 91772A537 or 9731N32, Molex 1719730003. A part with none was made for the robot: printed, unless
// it is a fastener, or the sheet it was cut from (`SHEET`).
const PART_NO = /\d{4}-\d{4}-\d{4}|rev-\d\d-\d{4}|am-\d{4}|(^|[^a-z\d])\d{4,5}[a-z]\d{2,4}([^a-z\d]|$)|\d{9,10}/;
const FASTENER = /(flat|pan|round|button|socket) head|shcs|bhcs|fhcs|set ?screw|locknut/;
// The belly pans and electronics plates cut from aluminium sheet, mill finish: Aloe's chassis plate
// in its photos (assets/mecanum-chassis-prototype.webp) is brushed and a shade darker than the channel.
const SHEET = /cnc plates|cut pa?l?a?tes|belly|(^| )pan( |$)/;
// Grey in the CAD and printed all the same, in the lavender PLA of the chassis's battery and hub mount
// (the same photo); the A301 chassis' pocketed electronics panel (the T the battery dock stands on) is that print.
const LAVENDER = new T.Color(0x8f72d8);
const LAVENDER_PRINT = /pokected elec panel|battery holder|bolt cover|collar spacer|spacer for metal collar/;
// Rods and shafts are steel, whatever assembly they sit in (a "Bevel shaft" or "Motor to 2 gear" group
// said gear, and so aluminium): goBILDA's 21xx REX shafts and 16xx bearings, the A301's splines and REV's hex.
const SHAFT = /(^| )21\d\d[- ]|(^| )16\d\d-\d{4}-\d{4}|spline|shaft|(^| )rev-21-4484|(^| )rev-41-6457/;
// AndyMark's ratchet (one-way bearing) plate on the A301's output, and the CAD's stand-in for it on the corners.
const RATCHET = /(^| )am-5271|placeholer for rev mount/;

// What each finish is, in linear colour where it replaces the CAD's own.
const FINISHES = {
    // Bead-blasted, clear-anodized 6061: bright and soft, no mirror in it (its pebble: `metalFace`).
    aluminium: m => ({ color: new T.Color(.88, .9, .93), metalness: 1, roughness: .33 }),
    // Gears and belt pulleys: machined aluminium, cut bright with no blast on it (Aloe: shiny).
    gear: () => ({ color: new T.Color(.88, .9, .93), metalness: 1, roughness: .2 }),
    // Sheet in its mill finish: cooler, darker and glossier than the blasted channel, streaked along its length.
    sheet: () => ({ color: new T.Color(.55, .58, .62), metalness: 1, roughness: .22 }),
    // Dyed anodizing keeps the CAD's colour: the dye sits in the oxide over the metal, so part of it reads as paint.
    anodized: m => ({ color: m.color.clone(), metalness: .6, roughness: .36 }),
    blackAnodized: () => ({ color: new T.Color(.018, .018, .021), metalness: .85, roughness: .4 }),
    // Zinc-plated and stainless hardware: darker and glossier than the channel round it, so each bolt reads.
    steel: () => ({ color: new T.Color(.42, .43, .45), metalness: 1, roughness: .2 }),
    blackOxide: () => ({ color: new T.Color(.025, .025, .027), metalness: .8, roughness: .45 }),
    // AndyMark's ratchet plate: black moulded/anodised, a satin sheen, not metal-bright.
    satinBlack: () => ({ color: new T.Color(.02, .02, .022), metalness: .25, roughness: .42 }),
    // A servo's moulded case: black plastic with a little gloss, apart from the charcoal print round it.
    servo: () => ({ color: new T.Color(.012, .012, .013), metalness: 0, roughness: .38 }),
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
// The metal's own face, worked out where it is drawn in the part's own frame (`scale` undoes the
// export's quantising, as for the prints' layers). Bead-blasted: a pebble a tenth of a millimetre
// across that scatters the light, faded where it is under a pixel, and a mottle a few millimetres
// across in shade and sheen that reads from any distance. Sheet: fine streaks along `along` (its
// longest way), each a little brighter or duller than the next. The software renderer keeps plain metal.
function metalFace(material, kind, scale, along) {
    // (GLSL wants a float: 1104 alone is an int, on a part drawn in 1/30000 m units.)
    const float = x => { const s = x.toPrecision(4); return /[.e]/.test(s) ? s : s + '.'; };
    const grain = float(.00012 / scale), mottle = float(.005 / scale), streak = float(.00006 / scale), run = float(.03 / scale);
    material.onBeforeCompile = shader => {
        shader.uniforms.uAlong = {value: along};
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFace;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = position;');
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
                varying vec3 vFace;
                uniform vec3 uAlong;
                vec3 grain3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
                float soft3(vec3 p) { vec3 i = floor(p), f = smoothstep(0., 1., fract(p));
                    return mix(mix(mix(grain3(i).x, grain3(i + vec3(1, 0, 0)).x, f.x), mix(grain3(i + vec3(0, 1, 0)).x, grain3(i + vec3(1, 1, 0)).x, f.x), f.y),
                               mix(mix(grain3(i + vec3(0, 0, 1)).x, grain3(i + vec3(1, 0, 1)).x, f.x), mix(grain3(i + vec3(0, 1, 1)).x, grain3(i + 1.).x, f.x), f.y), f.z); }
                float faceShade = 0.;`)
            .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
                float px = length(fwidth(vFace));${kind === 'blast' ? `
                float sharp = clamp(1. - px / ${grain} * 2., 0., 1.);
                normal = normalize(normal + (grain3(floor(vFace / ${grain})) - .5) * .42 * sharp);
                faceShade = soft3(vFace / ${mottle}) * .65 + soft3(vFace / ${mottle} * 3.7 + 9.) * .35 - .5;
                diffuseColor.rgb *= 1. + faceShade * .16;` : `
                float u = dot(vFace, uAlong); vec3 across = vFace - uAlong * u;
                float line = grain3(floor(across / ${streak}) + uAlong * floor(u / ${run})).x;
                float wide = soft3(across / (${streak} * 14.) + uAlong * (u / ${run}));
                float seen = clamp(1. - px / ${streak} * .6, 0., 1.);
                faceShade = mix(wide, line, seen * .6) - .5;
                diffuseColor.rgb *= 1. + faceShade * .22;`}`)
            .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
                roughnessFactor = clamp(roughnessFactor + faceShade * ${kind === 'blast' ? '.14' : '.2'}, .05, 1.);`);
    };
    material.customProgramCacheKey = () => `face-${kind}-${grain}`;
    return material;
}
// OmniBot is printed all through but its STEP is flat grey (and "bearing side" reads as hardware):
// its three panels, the electronics plate, the screen mount, the wheels with their hubs and the
// rollers are printed. The flexible rollers are white TPU. The satin
// body panels and recessed hubs are black. Leave the bearing
// placeholder, motors, servo and the Pi alone.
const OMNIBOT_PRINTED = /(battery|screen|bearing) side|screen placement|compound( \d+)? electronics|omni wheel better|roller( \d+)? omni bot/;
const OMNIBOT_FILAMENT = {
    body:   {color: 0x202123, roughness: .57},
    wheel:  {color: 0x111214, roughness: .69},
    roller: {color: 0xeeeeeb, roughness: .43}
};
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
    // The Kiwi V2's pocketed chassis plate: polished aluminium.
    if (names.includes('kiwi swerve odometry rounded edges')) return 'shiny';
    const at = names.indexOf('compound');
    if (at < 0) return kiwiPod(names);
    if (KIWI_V1.test(names[at + 1] ?? '')) return luma(material.color) > .5 ? 'acrylic' : 'pan';
    // Each Kiwi module's top plate (V1 and V2 alike): clear acrylic, the belt and pulleys seen through it.
    // (Its COMPOUND holds the 1/4" bottom plate too: a robot draws none (inspection.js `readAssembly`), and
    // the pod alone has it split off by `splitPlates` (trainui-room.js), aluminium in `realistic`.)
    if (names[at + 1] === 'new moduel v1') return 'clear';
    return names[at + 1] === 'base' && KIWI_V1.test(names[at + 2] ?? '') ? 'box' : null;
}
// Both Kiwis and the loose coaxial pod use these same printed parts. The V1
// export has no "3D printed parts" folder, so match each body by its own name.
const KIWI_POD = /(^| )(v4 pod|v4 wheel|taap coaxial swerve)/;
function kiwiPod(names) {
    if (!KIWI_POD.test(names.join(' '))) return null;
    // (Its own name, not the loader's "mesh 12 instance 0" under it.)
    const own = names.find(n => !/^mesh \d+/.test(n)) ?? '';
    if (/^tread/.test(own)) return 'tyre';
    // The revised wheel hub and the motor cap are drawn with their axis along local Y.
    if (own === 'wheel') return 'printY';
    if (/^ls low profile encoder cap/.test(own)) return 'encoderCap';
    if (/^(wheel holder|core|wheel \(\d+\)$|ls 3dp spacer|pod rotation pulley)/.test(own)) return 'print';
    if (/^axon-robotics \d+t bevel/.test(own)) return 'steel';
    if (/^5000-0002-0001 body/.test(own)) return 'can';
    if (/socket head|hex socket/.test(own)) return 'blackOxide';
    if (/button head|cup head/.test(own)) return 'aluminium';
    return null;
}
// One print profile for the coaxial fork, OmniBot and the desk enclosures.
// Both pitches are in metres, independent of the CAD export's quantisation.
// The fine print uses a smaller Z step, with a separate bead width on the flats.
export function filamentPrint(color, front, {scale = 1, side = T.FrontSide, fine = false, height = fine ? .00008 : .0003, tread = false, edge = false, sleeve = false, strata = false} = {}) {
    const pitch = fine ? .00032 : .00045;
    const material = instancedPei(pei({color, side}, front, {
        roughness: sleeve ? .32 : tread ? .81 : fine ? .76 : .68, depth: tread ? .26 : fine ? .17 : sleeve ? .29 : .46,
        layer: +(height / scale).toPrecision(5), pitch: +(pitch / scale).toPrecision(5),
        unit: 1 / scale, satin: true, raster: true, edge, specular: sleeve ? .92 : fine ? .28 : edge ? .5 : 1,
        bed: !edge, sand: fine, smoothFace: fine, strata
    }));
    material.userData = {finish: tread ? 'tpu' : 'printed', layerHeight: height};
    return material;
}

function omniFilament(kind, front, side, scale) {
    const {color, roughness} = OMNIBOT_FILAMENT[kind];
    const plastic = filamentPrint(color, front, {side, scale, tread: kind === 'roller', strata: true});
    plastic.roughness = roughness;
    // Keep detail in the white TPU under the lamp and lift the black sidewalls in shadow.
    plastic.envMapIntensity = kind === 'roller' ? .8 : 1.8;
    return plastic;
}

// Four disconnected shells share one indexed mesh in full case.step. The TPU
// sleeve wraps the three rigid inserts. Detect it by its span, not triangle order.
// Keep a single pick target and the original vertex buffer for all four pieces.
export function fitCameraCase(mesh, reflection) {
    const up = new T.Vector3(0, 0, 1);
    const rigid = filamentPrint(0x101011, up, {edge: true});
    const sleeve = filamentPrint(0x38373d, up, {edge: true, sleeve: true});
    rigid.name = 'Camera · rigid print';
    sleeve.name = 'Camera · TPU sleeve';
    sleeve.userData.finish = 'tpu';
    rigid.envMap = sleeve.envMap = reflection;
    rigid.envMapIntensity = .24;
    sleeve.envMapIntensity = .55;
    const geometry = mesh.geometry.clone();
    const p = geometry.attributes.position, point = new T.Vector3();
    geometry.computeBoundingBox();
    const width = geometry.boundingBox.getSize(new T.Vector3()).x;
    const indices = [];
    geometry.clearGroups();
    for (const shell of solidGeometries(geometry)) {
        const box = new T.Box3(), start = indices.length;
        for (const i of shell.index.array) {
            box.expandByPoint(point.fromBufferAttribute(p, i));
            indices.push(i);
        }
        geometry.addGroup(start, indices.length - start, box.max.x - box.min.x >= width - .00001 ? 1 : 0);
    }
    geometry.setIndex(indices);
    mesh.geometry = geometry;
    mesh.material = [rigid, sleeve];
}
function podFilament(side, scale, axis, color = 0x298798, tread = false) {
    const material = filamentPrint(color, new T.Vector3().setComponent(axis, 1), {scale, side, tread});
    material.userData.kiwiFilament = true;
    return material;
}
const POD_FINISHES = {
    print: (side, scale) => podFilament(side, scale, 2),
    printY: (side, scale) => podFilament(side, scale, 1),
    encoderCap: (side, scale) => podFilament(side, scale, 1, 0x191919),
    tyre: (side, scale) => podFilament(side, scale, 2, 0x363f46, true),
    can: () => new T.MeshStandardMaterial({color: 0xb7bcc2, roughness: .42, metalness: .9}),
    steel: () => new T.MeshStandardMaterial(FINISHES.steel()),
    aluminium: () => new T.MeshStandardMaterial(FINISHES.aluminium()),
    blackOxide: () => new T.MeshStandardMaterial(FINISHES.blackOxide())
};
// A pod's bottom plate in the mill-finish sheet of the A301's (`sheet`); the V2's chassis polished.
// (Any glossier and it mirrors the room's dark ceiling and reads navy, not metal.)
const KIWI_SHEET = {belly: {roughness: .31, color: new T.Color(.78, .81, .84)}, shiny: {roughness: .27, color: new T.Color(.95, .96, .98)}};
const SMOKED = color => new T.MeshPhysicalMaterial({color, roughness: .05, metalness: 0, clearcoat: 1, clearcoatRoughness: .04,
    transparent: true, opacity: .55, depthWrite: false, side: T.DoubleSide});
const CLEAR = () => new T.MeshPhysicalMaterial({color: 0xeef4f6, roughness: .04, metalness: 0, clearcoat: 1, clearcoatRoughness: .03,
    transparent: true, opacity: .22, depthWrite: false, side: T.DoubleSide});
const WHITE_PLA = new T.Color(0xdedbd2);
const luma = c =>.2126 * c.r + .7152 * c.g + .0722 * c.b;
const hsl = {};

function finishOf(names, material) {
    const own = names.slice(0, 3).join(' '), all = names.join(' ');
    const { s, l } = material.color.getHSL(hsl, T.SRGBColorSpace);
    // Hardware inside a gear's or pulley's group is not the gear: goBILDA's 28xx screws, 16xx bearings and
    // 21xx shafts and McMaster's 9xxxxA screws are steel, goBILDA's 13xx hubs blasted aluminium.
    const part = names.find(n => !/^mesh \d+/.test(n)) ?? '', geared = GEAR.test(own) || /pulley|(^| )3417-/.test(own);
    if (geared && /(^| )(28|16|21)\d\d-\d{4}|(^| )9\d{4}a\d{3}|thread-forming-screw/.test(part)) return l < .3 ? 'blackOxide' : 'steel';
    if (geared && /^13\d\d-\d{4}/.test(part)) return 'aluminium';
    // A pulley's name says belt; it is metal (steel, as built), unless it is a printed one.
    // Pulleys are shiny aluminium as the gears (goBILDA 3417, McMaster's GT pulleys), unless printed.
    if (/pulley|(^| )3417-/.test(own) && !PRINTED.test(all)) return 'gear';
    // The Kiwis' pod rotation pulleys too (Aloe: the pulleys are aluminium).
    if (/pod rotation pulley \(1\) v9/.test(own)) return 'aluminium';
    if (RATCHET.test(own)) return 'satinBlack';
    if (/(^| )2000-00\d\d-\d{4}/.test(own)) return 'servo';
    if (omnibotPrint(own)) return 'printed';
    // Scrappy's export names its finishes (cad/blender/scrappy.py): by colour white prints read as aluminium.
    if (NAMED.has(material.name)) return NAMED.get(material.name);
    // Named as printed and with no maker's number: printed, before its name's "gear" (a wheel holder's gear side) says aluminium.
    if ((PRINTED.test(all) || LAVENDER_PRINT.test(own)) && !PART_NO.test(own) && !HARDWARE.test(own) && !FASTENER.test(own)) return 'printed';
    if (SHEET.test(own)) return 'sheet';
    // The A301 pod's own plate (the grey body of its COMPOUND), cut from sheet like the belly pan.
    if (/compound a301 ratchet swerve/.test(own) && l > .5 && l < .75) return 'sheet';
    if (FASTENER.test(own)) return l < .3 ? 'blackOxide' : 'steel';
    if (SHAFT.test(own) && !GEAR.test(part.split('^')[0])) return l < .3 ? 'blackOxide' : 'steel';
    if (GEAR.test(own)) return 'gear';
    if (RUBBER.test(own)) return /belt|roller|tire|tyre/.test(own) || l < .45 ? 'rubber' : 'tpu';
    // A Colson's hub is grey moulded plastic, its tread black rubber.
    if (/colson/.test(own)) return l < .3 ? 'rubber' : 'plastic';
    if (GOBILDA_STEEL.test(own)) return l < .3 ? 'blackOxide' : 'steel';
    if (GOBILDA_ALUMINIUM.test(own)) return 'aluminium';
    if (HARDWARE.test(own)) return l < .3 ? 'blackOxide' : 'steel';
    if (VENDOR.test(all) && s > .25) return 'plastic';
    if (ELECTRONIC.test(own)) return 'plastic';
    if (PRINTED.test(all)) return 'printed';
    // Coloured and machined-sounding is dyed anodizing only on a bought part; one made for the robot was printed.
    if (s > .25 && l > .08 && l < .92) return MACHINED.test(own) && PART_NO.test(all) ? 'anodized' : 'printed';
    if (l > .55) return 'aluminium';
    if (l > .3) return 'steel';
    return MACHINED.test(own) ? 'blackAnodized' : 'plastic';
}

// Gives every glTF part under root the finish it would have in real life. Materials with a
// picture or a glow of their own, or already given a finish, are left as they are. In a scene
// without an environment map, envMap is what the metals reflect.
// A part printed in `color`, laid on the bed with `front` (its own frame) up, its layers 0.4 mm
// at its node's `scale`, for parts dressed after loading (the diff pod's gears, transmissions.js).
export function printedIn(color, front, scale = 1) {
    const material = instancedPei(pei({color, side: T.FrontSide}, front, {
        roughness: .67, layer: +(.00035 / scale).toPrecision(4), depth: .48,
        satin: true, raster: true, unit: 1 / scale
    }));
    material.userData = {finish: 'printed'};
    return material;
}
// The Swechanum battery dock (m18-battery.js) stays in black glass-filled nylon.
export function nylonIn(scale = 1) {
    const layer = +(.0003 / scale).toPrecision(4);
    const material = instancedPei(pei({color: 0x1f2023, side: T.FrontSide}, new T.Vector3(0, 0, 1),
        {roughness: .78, layer, depth: .25, sand: true, unit: layer / .0003}));
    material.userData = {finish: 'printed'};
    return material;
}
// The A301 corners' CAD carries a plain block where AndyMark's ratchet (one-way bearing) plate sits on
// the motor's output. Drawn as the part is: a flat diamond, round in the middle and tapering to rounded
// ends, a pair of holes in each end, and a round steel insert in the middle with the hex bore. Built in
// the block's own frame from its box (thinnest way through, longest way along), so it lands where it was.
const RATCHET_STANDIN = /^placeholer[ _]for[ _]rev[ _]mount/i;
const ratchetMade = new Map();
function ratchetPlates(root, envMap) {
    const blocks = [];
    root.traverse(node => { if (node.isMesh && RATCHET_STANDIN.test(node.parent?.name ?? '') && !node.userData.ratchet) blocks.push(node); });
    for (const node of blocks) {
        if (!ratchetMade.has(node.geometry)) {
            const g = node.geometry; if (!g.boundingBox) g.computeBoundingBox();
            const size = g.boundingBox.getSize(new T.Vector3()).toArray(), mid = g.boundingBox.getCenter(new T.Vector3());
            const order = [0, 1, 2].sort((a, b) => size[a] - size[b]), [t, w, a] = order, L = size[a], W = size[w], D = size[t];
            // The outline: the hull of a round middle (W/2) and two rounded ends.
            const re = W * .27, ends = L / 2 - re, points = [];
            for (const [cx, r] of [[0, W / 2], [ends, re], [-ends, re]]) for (let k = 0; k < 48; k++) points.push([cx + r * Math.cos(k * Math.PI / 24), r * Math.sin(k * Math.PI / 24)]);
            points.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
            const cross = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]), hull = [];
            for (const list of [points, [...points].reverse()]) { const half = []; for (const p of list) { while (half.length > 1 && cross(half.at(-2), half.at(-1), p) <= 0) half.pop(); half.push(p); } hull.push(...half.slice(0, -1)); }
            const shape = new T.Shape(hull.map(([x, y]) => new T.Vector2(x, y)));
            const hole = (x, y, r) => { const h = new T.Path(); h.absarc(x, y, r, 0, Math.PI * 2, true); shape.holes.push(h); };
            for (const sx of [-1, 1]) for (const sy of [-1, 1]) hole(sx * ends, sy * W * .13, W * .055);
            hole(0, 0, W * .27);
            const insertShape = new T.Shape(); insertShape.absarc(0, 0, W * .265, 0, Math.PI * 2, false);
            const hex = new T.Path(); for (let k = 0; k <= 6; k++) hex[k ? 'lineTo' : 'moveTo'](W * .125 * Math.cos(k * Math.PI / 3), W * .125 * Math.sin(k * Math.PI / 3)); insertShape.holes.push(hex);
            // Extruded along z, then turned so x runs the block's long way, y its width and z its thickness.
            const basis = new T.Matrix4().makeBasis(...[a, w, t].map(i => new T.Vector3().setComponent(i, 1)));
            if (basis.determinant() < 0) basis.multiply(new T.Matrix4().makeScale(1, 1, -1));
            const plate = new T.ExtrudeGeometry(shape, {depth: D, bevelEnabled: true, bevelThickness: D * .08, bevelSize: D * .08, bevelSegments: 2, curveSegments: 24})
                .translate(0, 0, -D / 2).applyMatrix4(basis).translate(mid.x, mid.y, mid.z);
            const insert = new T.ExtrudeGeometry(insertShape, {depth: D * 1.2, bevelEnabled: false, curveSegments: 32})
                .translate(0, 0, -D * .6).applyMatrix4(basis).translate(mid.x, mid.y, mid.z);
            ratchetMade.set(node.geometry, {plate, insert});
        }
        const {plate, insert} = ratchetMade.get(node.geometry);
        node.geometry = plate; node.userData.ratchet = true;
        const steel = Object.assign(new T.MeshStandardMaterial(FINISHES.steel()), {side: T.DoubleSide, envMap});
        steel.userData = {finish: 'steel'};
        const core = new T.Mesh(insert, steel);
        core.name = 'Ratchet insert'; core.userData.ratchet = true;
        node.add(core);
    }
}
export function realistic(root, { envMap = null, software = false } = {}) {
    const made = new Map(), smoothed = new Set();
    ratchetPlates(root, envMap);
    root.updateMatrixWorld(true);
    // OmniBot's rollers: most stand loose under the robot, the rest are shells inside each wheel's
    // mesh, split off here into meshes of their own.
    const wheels = [], oldHubs = [];
    root.traverse(n => {
        if (/^Omni[_ ]wheel[_ ]better/.test(n.name)) wheels.push(n);
        // In V1 the old solid sits inside the revised wheel. Keep the
        // detailed hub and its hardware, plus the original separate tread.
        if (n.userData.name === 'Wheel (2)' && n.parent?.userData.name === 'v4 Wheel <1> (2)' &&
            n.parent.parent?.children.some(c => c.userData.name === 'wheel v2')) oldHubs.push(n);
    });
    for (const hub of oldHubs) hub.removeFromParent();
    for (const wheel of wheels) {
        const meshes = []; wheel.traverse(n => { if (n.isMesh && /^COMPOUND/.test(n.parent?.name ?? '')) meshes.push(n); });
        for (const mesh of meshes) {
            // The shells share the mesh's whole vertex buffer, so each is measured by its own triangles.
            const shells = solidGeometries(mesh.geometry), at = mesh.geometry.attributes.position, scale = new T.Vector3().setFromMatrixScale(mesh.matrixWorld);
            const small = shells.filter(g => {
                const box = new T.Box3(), p = new T.Vector3();
                for (const i of g.index.array) box.expandByPoint(p.fromBufferAttribute(at, i));
                if (Math.max(...box.getSize(p).multiply(scale).toArray()) >= .065) return false;
                // Keep the roller's own centre for its print axis below.
                g.boundingBox = box;
                return true;
            });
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
        // The pod alone's top plate, split off by `splitPlates` (trainui-room.js) in smoked acrylic: clear,
        // as V1's and V2's are.
        if (node.isMesh && node.userData.clear && node.name === 'Acrylic top plate' && /^new[ _]moduel/i.test(node.parent?.parent?.name ?? '')) {
            if (!made.has('kiwi top')) made.set('kiwi top', Object.assign(CLEAR(), {envMap, userData: {finish: 'acrylic'}}));
            node.material = made.get('kiwi top');
            return;
        }
        const source = node.material;
        if (!node.isMesh || !source?.isMeshStandardMaterial || source.userData.finish || source.map || source.emissiveMap || source.transparent) return;
        const names = [];
        for (let n = node; n; n = n.parent) if (n.name) names.push(n.name.toLowerCase().replace(/_/g, ' '));
        const part = kiwiV1Part(names, source);
        // The pod alone's bottom plate (left unclear by `splitPlates`) is aluminium sheet, as the A301's is.
        const kiwi = part === 'clear' && node.userData.clear === false ? 'belly' : part;
        if (kiwi) {
            const scale = node.matrixWorld.getMaxScaleOnAxis(), layer = +(.0003 / scale).toPrecision(4);
            let along = null;
            if (KIWI_SHEET[kiwi]) {
                if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
                const size = node.geometry.boundingBox.getSize(new T.Vector3()).toArray();
                along = new T.Vector3().setComponent(size.indexOf(Math.max(...size)), 1);
            }
            const key = POD_FINISHES[kiwi] ? kiwi + layer : source.uuid + kiwi + (along ? along.toArray() + scale.toPrecision(3) : '');
            if (!made.has(key)) {
                const material = kiwi === 'acrylic' ? Object.assign(SMOKED(0xef640d), {opacity: .81, roughness: .21, clearcoatRoughness: .17}) : kiwi === 'clear' ? CLEAR()
                    : POD_FINISHES[kiwi] ? POD_FINISHES[kiwi](source.side, scale)
                    : KIWI_SHEET[kiwi] ? Object.assign(source.clone(), FINISHES.sheet(), KIWI_SHEET[kiwi])
                    : kiwi === 'pan' ? Object.assign(source.clone(), FINISHES.aluminium(source), {roughness: .34})
                    // The V1's electronics box in white PLA, a soft satin sheen over its layers (Aloe).
                    : instancedPei(pei({color: kiwi === 'mount' ? new T.Color(.035, .035, .038) : WHITE_PLA, side: source.side}, new T.Vector3(0, 1, 0),
                        kiwi === 'box' ? {roughness: .5, layer, depth: .6, satin: true}
                            : {roughness: .6, layer, depth: .5}));
                if (along && !software) metalFace(material, 'brushed', scale, along);
                if (envMap) material.envMap = envMap;
                material.userData = {...source.userData, ...material.userData, finish: kiwi === 'pan' ? 'aluminium' : KIWI_SHEET[kiwi] ? 'sheet' : kiwi === 'acrylic' || kiwi === 'clear' ? 'acrylic'
                    : {print: 'printed', printY: 'printed', encoderCap: 'printed', tyre: 'tpu'}[kiwi] ?? (POD_FINISHES[kiwi] ? kiwi : 'printed')};
                made.set(key, material);
            }
            node.material = made.get(key);
            if (kiwi === 'acrylic' || kiwi === 'clear') node.userData.clear = true;
            if (!smoothed.has(node.geometry)) smoothNormals(node.geometry), smoothed.add(node.geometry);
            return;
        }
        const finish = finishOf(names, source);
        let filament = finish === 'printed' && omnibotPrint(names.slice(0, 3).join(' '));
        if (node.userData.roller) filament = 'roller';
        // A printed part is taken to have lain on the bed on a face along its CAD z axis; an OmniBot
        // wheel or hub on its face, its axle (its mesh's thinnest way) up, and its body parts upside
        // down, their tops on the PEI sheet. All use the coaxial pod's 0.3 mm print profile. The
        // export stores positions quantized and scales them back in the node, so lengths are divided
        // by its scale.
        let front = new T.Vector3(0, 0, 1), layer = .0002, along = null;
        const scale = node.matrixWorld.getMaxScaleOnAxis();
        // Any other print's layers 0.3 mm in its own frame; a print grey in the CAD is in lavender.
        if (finish === 'printed' && !filament) {
            layer = +(.0003 / scale).toPrecision(4);
            if (source.color.getHSL(hsl, T.SRGBColorSpace).s < .12 && hsl.l > .3 && hsl.l < .85) filament = 'lavender';
        }
        if (finish === 'sheet' || finish === 'aluminium') {
            if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
            const size = node.geometry.boundingBox.getSize(new T.Vector3()).toArray();
            along = new T.Vector3().setComponent(size.indexOf(Math.max(...size)), 1);
        }
        if (filament && filament !== 'lavender') {
            if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
            if (filament === 'roller') {
                // The wheel turns about local Y. Each TPU roller is printed
                // standing on its end, with the spindle tangent to the rim.
                const radial = node.geometry.boundingBox.getCenter(new T.Vector3()).applyMatrix4(node.matrix);
                front.set(radial.z, 0, -radial.x).normalize().applyQuaternion(node.quaternion.clone().invert());
            } else if (filament === 'body') {
                front.transformDirection(new T.Matrix4().copy(node.matrixWorld).invert().multiply(root.matrixWorld));
                bodyPrints.push(node);
            } else {
                const size = node.geometry.boundingBox.getSize(new T.Vector3()).toArray();
                front = new T.Vector3().setComponent(size.indexOf(Math.min(...size)), 1);
            }
            layer = +(.0003 / scale).toPrecision(4);
        }
        const key = source.uuid + finish + filament + front.toArray() + layer + (along ? along.toArray() + scale.toPrecision(3) : '');
        if (!made.has(key)) {
            const material = filament && filament !== 'lavender'
                ? omniFilament(filament, front, source.side, scale)
                : finish === 'printed'
                ? instancedPei(pei(filament === 'lavender' ? {color: LAVENDER, side: source.side} : source, front, { roughness: .6, layer, depth: .5 }))
                : Object.assign(source.clone(), FINISHES[finish](source));
            if (along && !software) metalFace(material, finish === 'sheet' ? 'brushed' : 'blast', scale, along);
            if (envMap && (material.metalness > .5 || material.userData.layerHeight)) material.envMap = envMap;
            material.userData = { ...source.userData, ...material.userData, finish: filament === 'roller' ? 'tpu' : finish };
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
    // (Darker between the lights and the strips harder than at first: a KeyShot studio's contrast, each
    // bend in the metal a bright edge against a dark one, not one even grey.)
    scene.add(new T.Mesh(new T.SphereGeometry(20, 32, 16), new T.MeshBasicMaterial({ color: new T.Color(.018, .018, .022), side: T.BackSide })));
    light(10, 10, 4.5, 0, 8, 0);
    // Its soft spill, wide enough that a top face seen from a 3/4 view (reflecting 30-40° up) still finds light.
    light(24, 24, .9, 0, 8.1, 0);
    light(1.6, 10, 9, -8, 2, 2);
    light(1.6, 10, 3.2, 8, 2.5, -1.5);
    light(12, 1, 1.8, 0, 1, 8);
    light(30, 30, .03, 0, -6, 0);
    // A soft band all round at the horizon, as a studio's grey cyclorama: the channel's sides catch it
    // from any side they face, so they read bright silver, with the dark above and below it for edges.
    const band = new T.Mesh(new T.CylinderGeometry(15, 15, 6, 48, 1, true), new T.MeshBasicMaterial({ color: new T.Color(.32, .32, .33), side: T.BackSide }));
    band.position.y = .5; scene.add(band);
    const generator = new T.PMREMGenerator(renderer), texture = generator.fromScene(scene, .02).texture;
    generator.dispose();
    scene.traverse(node => { node.geometry?.dispose(); node.material?.dispose(); });
    return texture;
}
