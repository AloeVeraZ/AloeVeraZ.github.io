import * as T from 'three';
import { braided } from './braid.js';

// What the room shares with the rest of the CAD: where the desk projects stand, the printed finish (`pei`),
// the USB-C lead and a live screen's texture.
// Where the desk projects stand on the green mat on the desk in TrainUI's room (3 mm thick), shared with the room's own viewer.
// Its top 0.65 m up, a low desk (the room's walls come down with it: DROP in trainui-room.js).
export const DESK_TOP = .4875, MAT = .003; // a quarter lower than the .65 it stood at
// Floor, walls and ceiling visible from inside the room and through the digital camera.
export const LENS_ONLY = 1;
export const ON_DESK = {
    glowlings: {spot: [-.44, DESK_TOP + MAT, .36], from: [.1, .3, .48], hang: true},
    'digital-camera': {spot: [-.57, DESK_TOP + MAT, .42], from: [.16, .27, .44], held: [-.57, 1.3, 0], lead: true, fit: [.135, .075]}
};
// A printed part's finish: the face that lay on the textured PEI sheet fine-grained and glinting,
// every other face ridged with its layers, which stack away from that face. Without a bed (a part
// printed standing, as the TPU case is) every face shows its layers, stacking along front.
// `specular` below 1 dims what the faces reflect of the lamps (MeshPhysicalMaterial's specularIntensity).
// `layer` is the layer height in metres; `rough` above 0 prints it as a cheap printer does: each
// layer a little off in width and shade, so the lines read from further off. `depth` is how deep the
// layers' ridges read (.4 plain); `satin` gives the bed face the smooth sheen a textured PEI sheet leaves.
export function pei(material, front, {bed = true, roughness = .72, sand = false, specular = 1, layer = .0002, rough = 0, depth = .4, satin = false, unit = 1, raster = false, pitch = layer * 1.5, edge = false, smoothFace = false, strata = false} = {}) {
    // A grain's size in the part's own units (`unit` of them to the metre).
    const g = m => (m * unit).toExponential(4);
    const options = {color: material.color ?? 0x161618, roughness, metalness: .1, side: material.side ?? T.FrontSide};
    const plastic = specular < 1 ? new T.MeshPhysicalMaterial({...options, specularIntensity: specular}) : new T.MeshStandardMaterial(options);
    plastic.name = material.name;
    plastic.customProgramCacheKey = () => `pei-${bed}-${sand}-${layer}-${rough}-${depth}-${satin}-${unit}-${raster}-${pitch}-${edge}-${smoothFace}-${strata}`;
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
                ${smoothFace ? `
                // Glowlings' textured rim blends into the smooth face at the bevel.
                // Both vectors follow the part through the hand and assembly views.
                vec3 cleanNormal = normal, cleanColor = diffuseColor.rgb;
                float rimWeight = 1. - smoothstep(.12, .85, abs(dot(normal, normalize(vFront))));` : ''}
                float bed = ${bed ? 'smoothstep(.8, .95, dot(normal, vFront))' : '0.'};
                // Grains a quarter millimetre across, faded where they are smaller than a pixel.
                vec3 cell = floor(vLocal / ${g(.00025)}), speck = grain(cell);
                float sharp = clamp(1. - length(fwidth(vLocal)) / ${g(.00025)} * 3., 0., 1.);
                float layer = dot(vLocal, uFront) / ${layer.toFixed(6)};
                float ridge = sin(layer * 6.2831853) * ${raster ? '(1. - smoothstep(.30, .58, fwidth(layer)))'
                    : satin ? 'clamp(1.25 - fwidth(layer) * 1.2, 0., 1.)' : 'clamp(1. - fwidth(layer) * 1.6, 0., 1.)'};${raster ? `
                // Tool paths across the flat faces. Fade both patterns near two pixels
                // per line to avoid moiré on the spinning parts.
                float skin = smoothstep(.86, .97, abs(dot(normal, vFront)));
                float hatch = dot(vLocal, (vec3(1.) - abs(uFront)) * .707107) / ${pitch.toFixed(6)};
                diffuseColor.rgb *= 1. + .135 * skin * cos(hatch * 6.2831853) * (1. - smoothstep(.22, .55, fwidth(hatch)));` : ''}${rough ? `
                // Each layer squeezed out a little wider or narrower and a shade off the next.
                float sway = grain(vec3(floor(layer), 3., 7.)).x - .5, seen = clamp(1. - fwidth(layer) * .8, 0., 1.);
                ridge = ridge * (1. + ${rough.toFixed(3)}) + sway * ${(rough * 1.5).toFixed(3)} * seen;
                diffuseColor.rgb *= 1. + sway * ${(rough * .22).toFixed(3)} * seen;` : ''}${strata ? `
                // A slight change in extrusion over several adjacent layers
                // catches the light even when one bead is smaller than a pixel.
                float band = layer / 6., footprint = fwidth(layer);
                float flow = mix(grain(vec3(floor(band), 4., 2.)).y, grain(vec3(floor(band) + 1., 4., 2.)).y,
                                 smoothstep(.24, .76, fract(band))) - .5;
                // Blend to groups of three beads where separate ridges would alias.
                float grouped = smoothstep(.30, .58, footprint) * (1. - smoothstep(1., 1.65, footprint));
                float relief = .28 * flow * (1. - smoothstep(2., 7., footprint))
                             + .43 * sin(2.0943951 * layer + flow) * grouped;
                relief *= 1. - abs(dot(normal, vFront));
                ridge += relief;
                diffuseColor.rgb *= 1. + .38 * relief;` : ''}
                // Filled with glass fibre the plastic is matte and sandy on every face, its layers fainter.
                float sandy = ${sand ? '.6' : '0.'}, grit = max(bed, sandy);
                normal = normalize(normal + (speck - .5) * .25 * grit * sharp + vFront * ridge * ${depth.toFixed(3)} * (1. - bed) * (1. - sandy * .6));
                diffuseColor.rgb *= mix(1. - ${(depth * .15).toFixed(3)} + ${(depth * .15).toFixed(3)} * ridge, 1. + (speck.x - .5) * .14 * sharp, grit);${sand && smoothFace ? `
                // Break up the rim's stipple at two angles so the grains don't form rows.
                vec3 q = vLocal / ${g(.00027)};
                vec3 tilted = q - (2. / 3.) * vec3(q.x + q.y + q.z);
                vec3 pebble = grain(floor(tilted)) + grain(floor(q * 1.37 + 7.)) - 1.;
                float resolved = 1. - smoothstep(.48, 1.65, max(length(dFdx(q)), length(dFdy(q))));
                normal = normalize(normal + pebble * .32 * resolved);
                diffuseColor.rgb *= 1. + pebble.z * .37 * resolved;` : sand ? `
                // Glass-fibre nylon from further off: coarser grit and a faint mottle that stay when the
                // quarter-millimetre grains are under a pixel; on the PEI face a finer, brighter pebble.
                float px = length(fwidth(vLocal));
                vec3 g2 = grain(floor(vLocal / ${g(.0008)}) + 3.), g3 = grain(floor(vLocal / ${g(.0024)}) + 11.);
                float s2 = clamp(1. - px / ${g(.0008)} * 2., 0., 1.), s3 = clamp(1. - px / ${g(.0024)} * 2., 0., 1.);
                normal = normalize(normal + (g2 - .5) * .14 * s2 * (1. - bed * .5));
                diffuseColor.rgb *= 1. + ((g2.y - .5) * s2 * .1 + (g3.z - .5) * s3 * .07) * (1. - bed * .4) + bed * .05;` : ''}${smoothFace ? `
                normal = normalize(mix(cleanNormal, normal, rimWeight));
                diffuseColor.rgb = mix(cleanColor, diffuseColor.rgb, rimWeight);` : ''}`)
            .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
                // A few grains catch the light, as the glitter in the filament does.
                roughnessFactor = mix(roughnessFactor, .18, step(.93, grain(floor(vLocal / ${g(.00025)}) + 7.).y) * clamp(1. - length(fwidth(vLocal)) / ${g(.00025)} * 3., 0., 1.) * ${bed ? 'smoothstep(.8, .95, dot(normalize(vNormal), vFront))' : '0.'});${(sand || satin) && bed ? `
                // The PEI face is a satin pebble against the matte sides, its glints large enough to see.
                float onBed = smoothstep(.8, .95, dot(normalize(vNormal), vFront));
                roughnessFactor = mix(roughnessFactor, .55, onBed);
                vec3 surface = (vLocal - uFront * dot(vLocal, uFront)) / ${g(.00052)};
                vec3 spot = grain(floor(surface + .5) + 5.);
                vec3 delta = fract(surface + .5) - .5 + (spot - .5) * .38;
                float glint = (1. - smoothstep(.01, .16, dot(delta, delta))) * smoothstep(.6, 1., spot.x);
                roughnessFactor = mix(roughnessFactor, .29, glint * onBed * (1. - smoothstep(.18, .74, length(fwidth(surface)))));` : ''}`);
    };
    // A soft cool edge on the two hand-held black cases. Use their existing
    // view-space normals so the shell still reads against the unlit side of the desk.
    if (edge) {
        const compile = plastic.onBeforeCompile;
        plastic.onBeforeCompile = shader => {
            compile(shader);
            shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
                float edge = 1. - abs(dot(normal, normalize(vViewPosition)));
                ${sand && smoothFace ? `
                outgoingLight += vec3(.012) * (.055 + edge * edge + .32 * rimWeight);
                outgoingLight *= 1. + pebble.x * .52 * resolved * rimWeight;` : `
                outgoingLight += vec3(.032, .036, .049) * (.08 + edge * edge);`}
                #include <opaque_fragment>`);
        };
    }
    return plastic;
}
export const mm = n => n / 1000;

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
