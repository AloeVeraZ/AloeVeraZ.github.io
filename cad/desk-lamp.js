import * as T from 'three';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/meshopt_decoder.module.js';

const {clamp, degToRad} = T.MathUtils;
const up = new T.Vector3(0, 1, 0);
const v = (x, y, z) => new T.Vector3(x, y, z);

function part(parent, name, geometry, finish) {
    const mesh = new T.Mesh(geometry, finish);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
}

// Powder coat has a very fine stipple, most visible where the window catches
// the curving shade. Map it in metres so it follows the metal when it pivots.
function coat(lamp, reflection) {
    const data = new Uint8Array(128 * 128);
    let seed = 381;
    for (let i = 0; i < data.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        data[i] = seed >>> 24;
    }
    const grain = new T.DataTexture(data, 128, 128, T.RedFormat);
    grain.wrapS = grain.wrapT = T.RepeatWrapping;
    grain.generateMipmaps = true;
    grain.minFilter = T.LinearMipmapLinearFilter;
    grain.magFilter = T.LinearFilter;
    grain.needsUpdate = true;
    const enamel = new T.MeshPhysicalMaterial({color: 0x8295b2, metalness: .38, roughness: .37,
        clearcoat: .24, clearcoatRoughness: .24, envMap: reflection, envMapIntensity: .83,
        bumpMap: grain, bumpScale: .000045});
    lamp.traverse(o => {
        if (o.material?.name !== 'satin-grey-paint' || (/^Part_1[0-4]/.test(o.name) && o.name !== 'Part_1013')) return;
        const p = v(), a = o.geometry.attributes.position, uv = new T.BufferAttribute(new Float32Array(a.count * 2), 2);
        for (let i = 0; i < a.count; i++) {
            p.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld);
            uv.setXY(i, (p.x + p.y * .48) / .052, (p.z - p.y * .81) / .052);
        }
        o.geometry.setAttribute('uv', uv);
        o.material = enamel;
    });
}

// Light reflected *inside* the bell is independent of the desk shadow map.
// The globe and reflector share a rigid head, so bake this on the CAD vertices once.
function lightReflector(shell, bulb) {
    const p = v(), n = v(), {position, normal} = shell.geometry.attributes;
    const colors = new T.BufferAttribute(new Float32Array(position.count * 3), 3);
    for (let i = 0; i < position.count; i++) {
        p.fromBufferAttribute(position, i).applyMatrix4(shell.matrixWorld).sub(bulb);
        n.fromBufferAttribute(normal, i).transformDirection(shell.matrixWorld);
        const diffuse = .47 + Math.max(0, -n.dot(p)) * .004 / Math.max(.03, p.length()) ** 3;
        colors.setXYZ(i, diffuse, diffuse * .84, diffuse * .6);
    }
    shell.geometry.setAttribute('color', colors);
    shell.material = new T.MeshBasicMaterial({vertexColors: true, side: T.DoubleSide});
}

// The bar ends and pin centres come from the STEP, as posed by blender/luxo-jr.py.
// The bars were lengthened for the desk. Wind the matching extension springs between
// the new cross pins with an eye at each end. Each bank shares a single coil mesh.
function springs(frame, pin, movingBar, mount, steel, turns) {
    const pins = new T.CylinderGeometry(.0021, .0021, .052, 20).rotateZ(Math.PI / 2);
    const anchor = part(movingBar, 'Spring pin', pins, steel);
    anchor.position.copy(mount);
    const fixed = part(frame, 'Spring pin', pins, steel);
    fixed.position.copy(pin);
    const length = .088, r = .004, hook = .007, path = [];
    for (let i = 0; i <= turns * 12; i++) {
        const a = i * Math.PI / 6;
        path.push(v(r * Math.sin(a), hook + (length - 2 * hook) * i / (turns * 12), r * Math.cos(a)));
    }
    for (let i = 0; i <= 12; i++) {
        const a = i * Math.PI / 14;
        path.unshift(v(0, -r * Math.sin(a), r * Math.cos(a)));
        path.push(v(0, length + r * Math.sin(a), r * Math.cos(a)));
    }
    const wire = new T.TubeGeometry(new T.CatmullRomCurve3(path), turns * 14 + 36, 0.00083, 6);
    const pair = Array.from({length: 2}, () => part(frame, 'Tension spring', wire, steel));
    const offset = v();
    return () => {
        offset.copy(mount).applyQuaternion(movingBar.quaternion).add(movingBar.position).sub(pin);
        const stretch = offset.length() / length;
        offset.normalize();
        pair.forEach((coil, i) => {
            coil.position.copy(pin);
            coil.position.x = i ? .022 : -.022;
            coil.scale.y = stretch;
            coil.quaternion.setFromUnitVectors(up, offset);
        });
    };
}

// Work in metres in the lamp's plane. Positive reach is local -Z. Each pair
// of parallel bars carries its end plate without rotating it. The shade nods
// separately on the two M5 screws and keeps its angle when the arm moves.
function articulate(lamp, light, base, aim, reflection) {
    const fixture = new T.Group();
    fixture.name = 'Desk lamp';
    lamp.scale.setScalar(.176 / .25);
    lamp.updateMatrixWorld(true);
    const get = name => lamp.getObjectByName(name);
    const center = name => new T.Box3().setFromObject(get(name), true).getCenter(v()).setX(0);
    const A = center('Part_10'), B = center('Part_12'), C = center('Part_10001');
    const D = center('Part_11'), E = center('Part_14'), F = center('Part_10003');
    const head = get('head'), H = head.getWorldPosition(v()).setX(0);
    const lower = C.clone().sub(A), upper = F.clone().sub(D);
    const height = lower.length(), width = upper.length();
    const origin = H.clone().sub(lower).sub(upper);
    coat(lamp, reflection);
    const steel = new T.MeshStandardMaterial({color: 0xc4c8cd, metalness: .9, roughness: .25, envMap: reflection});
    lamp.traverse(node => {
        if (!node.isMesh) return;
        const m = node.material;
        if (m.name === 'satin-grey-paint') node.material = steel;
        else if (m.metalness > 0) m.envMap = reflection;
        if (m.name === 'shade-inside') lightReflector(node, head.localToWorld(v(0, .075, -.05)));
        node.castShadow = node.receiveShadow = m.name !== 'bulb';
    });
    const group = (parent, at, ...names) => {
        const p = new T.Group();
        parent.add(p);
        p.position.copy(at);
        for (const id of names) p.attach(get(id));
        return p;
    };
    const low = [
        group(fixture, A, 'Part_2'),
        group(fixture, B, 'Part_8')
    ];
    const elbow = group(fixture, v(), 'Part_10001', 'Part_11', 'Part_6001', 'Part_6002', 'Part_14');
    const high = [
        group(elbow, D, 'Part_4001'),
        group(elbow, E, 'Part_3001')
    ];
    const wrist = group(fixture, v(), 'Part_7001', 'Part_7002', 'Part_10002', 'Part_10003', 'head');
    group(fixture, v(), 'Part_1013', 'Part_5', 'Part_10', 'Part_12', 'Part_13', 'Part_13001', 'Part_13002');
    // The rolled lip catches a thin reflection around the entire shade.
    const rim = part(head, 'Rolled edge', new T.TorusGeometry(.099, .0016, 8, 96), steel);
    rim.position.set(0, .075, -.1);
    const pad = part(fixture, 'Rubber foot', new T.CylinderGeometry(.0874, .087, .0024, 96),
        new T.MeshStandardMaterial({color: 0x17181d, roughness: .9}));
    pad.position.y = .0012;
    const pullBase = springs(fixture, B, low[0], lower.clone().multiplyScalar(.4), steel, 23);
    const pullElbow = springs(elbow, E, high[0], upper.clone().multiplyScalar(.43), steel, 26);
    fixture.position.copy(base);
    fixture.rotation.y = Math.atan2(aim.x - base.x, aim.z - base.z) + Math.PI;

    const rest = new T.Vector2(.247, .371);
    const delta = new T.Vector2(Math.hypot(aim.x - base.x, aim.z - base.z), aim.y - base.y).sub(rest);
    // The shade's axis is 52.8 mm above the hinge. The filament is 35 mm down
    // that axis. Using the hinge as the light origin would send the beam high.
    head.rotation.set(Math.atan2(delta.y, delta.x) - Math.asin(.0528 / delta.length()), 0, 0);
    const lowerAngle = Math.atan2(lower.y, -lower.z), upperAngle = Math.atan2(upper.y, -upper.z);
    const position = rest.clone(), target = rest.clone(), speed = new T.Vector2();
    const shift = v();
    const pose = () => {
        const x = position.x + origin.z, y = position.y - origin.y;
        const distance = Math.min(height + width - .002, Math.hypot(x, y));
        const split = Math.acos(clamp((distance ** 2 + height ** 2 - width ** 2) / (2 * distance * height), -1, 1));
        const angle = Math.atan2(y, x);
        const lo = clamp(angle + split, degToRad(59), degToRad(111));
        const hi = clamp(angle - Math.asin(height * Math.sin(split) / width), degToRad(-12), degToRad(49));
        for (const bar of low) bar.rotation.x = lo - lowerAngle;
        for (const bar of high) bar.rotation.x = hi - upperAngle;
        elbow.position.copy(lower).applyQuaternion(low[0].quaternion).sub(lower);
        wrist.position.copy(upper).applyQuaternion(high[0].quaternion).sub(upper).add(elbow.position);
        pullBase();
        pullElbow();
        fixture.updateMatrixWorld(true);
        light.position.copy(head.localToWorld(shift.set(0, .075, -.05)));
        light.target.position.copy(head.localToWorld(shift.set(0, .075, -.8)));
    };
    pose();

    // Project the drag onto the hinge plane. Keep the shade above the tallest
    // project on the mat and stop the links short of a straight line.
    const plane = new T.Plane().setFromNormalAndCoplanarPoint(v(1, 0, 0).applyQuaternion(fixture.quaternion), base);
    const local = ray => {
        if (!ray.ray.intersectPlane(plane, shift)) return null;
        fixture.worldToLocal(shift);
        return new T.Vector2(-shift.z, shift.y);
    };
    const over = ray => ray.intersectObject(head, true).length > 0;
    const grab = ray => {
        if (!over(ray)) return null;
        const offset = local(ray);
        if (!offset) return null;
        offset.sub(position);
        return ray => {
            const p = local(ray);
            if (!p) return;
            target.copy(p).sub(offset).clampScalar(.15, .47);
            target.x = Math.min(.385, target.x);
            target.y = Math.max(.315, target.y);
        };
    };
    const update = (dt, still) => {
        if (position.equals(target) && !speed.lengthSq()) return false;
        // Exact critically damped response of the counterbalanced arm.
        const w = 32, fall = Math.exp(-w * dt);
        for (const axis of ['x', 'y']) {
            const offset = position[axis] - target[axis], impulse = speed[axis] + w * offset;
            position[axis] = target[axis] + (offset + impulse * dt) * fall;
            speed[axis] = (speed[axis] - impulse * w * dt) * fall;
        }
        if (still || position.distanceToSquared(target) < 1e-8 && speed.lengthSq() < 1e-5) {
            position.copy(target);
            speed.set(0, 0);
        }
        pose();
        return true;
    };
    return {fixture, over, grab, update};
}

export function deskLamp(scene, base, aim, reflection, lite) {
    // The 69 mm clear radius and distance from the centre of the globe to
    // the lip set the cone. The edge fades across the width of the globe.
    const light = new T.SpotLight(0xffe4c9, 3.35, 2.7, Math.atan2(.069, .035), .48, 2);
    light.position.copy(base).add(v(.3, .36, .03));
    light.target.position.copy(aim);
    light.castShadow = true;
    light.shadow.mapSize.setScalar(lite ? 1024 : 2048);
    light.shadow.bias = -.00015;
    light.shadow.normalBias = .0007;
    // Start just past the rolled rim. The soft cone already models its cutoff.
    light.shadow.camera.near = .038;
    light.shadow.camera.far = light.distance;
    scene.add(light, light.target);
    const control = {};
    control.ready = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
        .loadAsync('models/desk-props/luxo-jr.glb')
        .then(({scene: lamp}) => {
            Object.assign(control, articulate(lamp, light, base, aim, reflection));
            scene.add(control.fixture);
        }).catch(error => console.warn('No desk lamp', error));
    return control;
}
