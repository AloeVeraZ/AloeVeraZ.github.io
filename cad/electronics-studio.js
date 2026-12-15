import * as T from 'three';
import {mergeGeometries} from './vendor/utils/BufferGeometryUtils.js';
import {pei} from './showcase.js';

// Linear colours from the Cycles materials. The room has no global environment, so
// plated parts use the same local reflection as the robots beside them. These
// STEP exports use double-sided faces, including the inside of the glass trim.
const finish = (rgb, roughness, metalness = 0, envMap = null) =>
    new T.MeshStandardMaterial({color: new T.Color(...rgb), roughness, metalness, envMap, side: T.DoubleSide});

export function finishTrainXL(board, reflection) {
    const brass = finish([.60, .30, .082], .33, .88, reflection);
    const nickel = finish([.55, .63, .72], .26, .85, reflection);
    const oxide = finish([.038, .04, .045], .32, .74, reflection);
    const mask = finish([.009, .147, .071], .46);
    const chip = finish([.017, .017, .019], .59);
    const ceramic = finish([.16, .106, .058], .55);
    const rim = finish([.003, .003, .004], .15);
    // Keep some of the board colour visible in the wall's shadow during the layer tour.
    mask.emissive.setHex(0x073b27);
    board.traverse(node => {
        if (!node.isMesh) return;
        const name = node.name || node.parent.name;
        if (/^COMPOUND/.test(name)) {
            // Face down on PEI. trainCase splits this same material across the three plates.
            const front = new T.Vector3(0, 0, 1).transformDirection(node.matrixWorld.clone().invert());
            const shell = pei(node.material, front, {roughness: .53, satin: true});
            shell.color.setRGB(.017, .016, .021);
            shell.metalness = 0;
            node.material = shell;
        } else if (/^display_screen/.test(name)) return; // live departure board
        else if (/^display_panel/.test(name)) node.material = rim;
        else if (/^m3-insert/.test(name)) node.material = brass;
        else if (/pizero_PCB/i.test(name)) node.material = mask;
        else if (/hdmi|micro.usb|micro.sd|crystal|^m2-x-/i.test(name)) node.material = nickel;
        else if (/^(M2x6|CHC)/.test(name)) node.material = oxide;
        else if (/capacitor/i.test(name)) node.material = ceramic;
        else node.material = chip;
    });
}

// The driver PCB, terminals and screws are already part of the wired bench. Build
// only the parts above the PCB, in mm relative to its centre (top surface +0.8).
// A single extrusion leaves continuous highlights along all five fin edges.
function heatsink() {
    const profile = new T.Shape();
    profile.moveTo(-6.4, .9);
    profile.lineTo(-6.4, 4.3);
    for (let i = -2; i <= 2; i++) {
        const y = i * 2.86;
        profile.lineTo(y - .42, 4.3);
        profile.lineTo(y - .42, 10.7);
        profile.lineTo(y + .42, 10.7);
        profile.lineTo(y + .42, 4.3);
    }
    profile.lineTo(6.4, 4.3);
    profile.lineTo(6.4, .9);
    profile.closePath();
    return new T.ExtrudeGeometry(profile, {depth: 29.8, bevelSize: .1, bevelThickness: .1, bevelSegments: 2})
        .rotateX(Math.PI / 2).rotateZ(Math.PI / 2).translate(-14.9, .45, 0);
}

function driverParts(reflection) {
    const group = new T.Group();
    group.name = 'Dual bridge cooling and header';
    group.userData.extra = true;
    const dark = [new T.BoxGeometry(17.9, 2.54, 2.9).translate(0, 11, 2.25)];
    const metal = [heatsink()];
    for (const x of [-12, 12]) {
        const can = (r, h, z) => new T.CylinderGeometry(r, r, h, 24).rotateX(Math.PI / 2).translate(x, 11, z);
        dark.push(can(3.6, 9.4, 5.5));
        metal.push(can(3.38, .24, 10.32));
    }
    const pins = [];
    for (let i = -3; i <= 3; i++) pins.push(new T.BoxGeometry(.65, .65, 5.9).translate(i * 2.54, 11, 6.65));
    const add = (parts, material) => {
        const geometry = mergeGeometries(parts.map(g => g.index ? g.toNonIndexed() : g));
        material.side = T.FrontSide;
        const mesh = new T.Mesh(geometry.scale(.001, .001, .001), material);
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
    };
    add(metal, finish([.65, .681, .715], .32, .92, reflection));
    add(dark, finish([.013, .014, .019], .46));
    add(pins, finish([.85, .458, .098], .28, .9, reflection));
    return group;
}

export function finishModule(model, reflection) {
    // Both exports use the same CAD material slots. In particular mat_16 covers the
    // USB shields, the fan heatsink and the processor, which have different finishes.
    const nickel = finish([.54, .59, .64], .26, .87, reflection);
    const anodized = finish([.031, .032, .041], .36, .77, reflection);
    const gold = finish([.85, .458, .098], .28, .9, reflection);
    const plastic = finish([.013, .014, .019], .46);
    const chip = finish([.021, .023, .028], .53);
    const rotor = finish([.041, .042, .044], .39);
    const blue = finish([.008, .058, .33], .38);
    const materials = {
        mat_1: gold, mat_3: nickel, mat_4: blue, mat_5: blue, mat_6: chip, mat_7: plastic,
        mat_8: gold, mat_9: finish([.66, .009, .003], .42), mat_10: finish([.93, .54, .012], .42),
        mat_11: plastic, mat_14: nickel, mat_15: finish([.021, .233, .105], .41), mat_16: nickel,
        mat_17: anodized, mat_18: chip, mat_19: nickel, mat_20: plastic, mat_21: anodized,
        mat_22: gold, mat_23: chip, mat_24: blue, mat_25: nickel, mat_26: plastic
    };
    model.traverse(node => {
        if (!node.isMesh || node.userData.extra) return;
        if (node.name === 'COMPOUND') {
            // Preserve the individual inlay groups and the case's cutaway callback.
            const [body, lettering, power] = node.material;
            body.color.setRGB(.082, .081, .093);
            body.roughness = .57;
            body.metalness = 0;
            lettering.color.setRGB(.069, .238, .80);
            power.color.setRGB(.76, .056, .022);
            for (const inlay of [lettering, power]) {
                inlay.emissive.copy(inlay.color);
                inlay.metalness = 0;
            }
        } else if (/RotorBlades/.test(node.name)) node.material = rotor;
        else if (/BROADCOM/.test(node.name)) node.material = chip;
        else if (/Heatsink/.test(node.parent.name) && !/screw/.test(node.name)) node.material = anodized;
        else node.material = materials[node.material.name] ?? node.material;
    });
    // Four boards in the full unit, two in the Mini. Each stays on its own PCB
    // when leads change. The two rows have their terminal openings facing out.
    const parts = driverParts(reflection);
    for (const pcb of model.children) {
        if (!pcb.userData.driverSide) continue;
        const stack = parts.clone();
        if (pcb.userData.driverSide > 0) stack.rotation.z = Math.PI;
        pcb.add(stack);
    }
}
