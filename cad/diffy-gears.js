import * as T from 'three';
import {printedIn} from './finish.js';
import {fitDiffyHardware} from './diffy-hardware.js';
import {dressDiffyMotors} from './diffy-motors.js';
import {dressDiffyWheels} from './diffy-wheels.js';

// The drivetrain is packed separately from the tower. Its STEP teeth, shaft
// bores and bearing seats now survive packing, so keep the original solids.
export function tidyDiffy(model, envMap = null) {
    const metal = (color, metalness, roughness) => {
        const material = new T.MeshStandardMaterial({color, envMap, metalness, roughness});
        material.userData.finish = 'aluminum';
        return material;
    };
    const aluminum = metal(0xc6cbd1, .72, .36);
    const anodized = metal(0x32343a, .56, .39);
    const steel = metal(0xa3a8ad, .84, .27);
    const clear = new T.MeshStandardMaterial({
        color:0xc6e5ee, envMap, roughness:.14, transparent:true, opacity:.19,
        side:T.DoubleSide, depthWrite:false
    });
    // More pronounced reflections along cut edges and the inside of the bores.
    clear.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
            float grazing = 1.0 - abs(dot(normalize(vViewPosition),normal));
            diffuseColor.a += 0.65 * pow(clamp(grazing,0.,1.), 3.);
            #include <opaque_fragment>`);
    };
    const print = color => printedIn(new T.Color(color), new T.Vector3(0,0,1));
    const bracket = print(0xeee7d8), bearingBlock = print(0x272830);
    const ring = print(0x9c2931), gear = print(0x314581);
    model.updateMatrixWorld(true);
    model.traverse(node => {
        if (!node.isMesh) return;
        const name = node.userData.name || node.parent.userData.name || '';
        if (name === 'Part 1 (2)') {
            node.material = new T.Box3().setFromObject(node).min.z > 0 ? clear : aluminum;
        } else if (/^Part 2 \(3\)|^am-3547|^Frame \(2\)/.test(name)) node.material = aluminum;
        else if (/^Part 3 \(1\)|^Part 4$|^Top Plate/.test(name) || /^Side Pannels/.test(node.parent.userData.name)) node.material = clear;
        else if (/^Bottom Plate/.test(name)) node.material = anodized;
        else if (/^Downie Bracket/.test(name)) node.material = bracket;
        else if (/^Bearing Block|^Wheel Spacer/.test(name)) node.material = bearingBlock;
        else if (/^Shaft \(3\)|^PH Countersunk|^3x7x3 bearing|^M3 Washer|Hex Bearing/.test(name)) node.material = steel;
        else if (/^Involute Bevel 2/.test(name)) node.material = ring;
        else if (/^Involute Bevel 1|^Motor Bevel|^Gear \(2\)|^Spacer \(4\)\(Mirror\)|^Spacer\(Mirror\)/.test(name)) node.material = gear;
    });
    dressDiffyWheels(model,envMap);
    dressDiffyMotors(model,envMap);
    fitDiffyHardware(model,envMap);
}
