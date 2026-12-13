// Node 24+. Exercise the actual corner hardware and joints in both STEP exports.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';
const cad = new URL('../cad/', import.meta.url);
registerHooks({resolve(s,c,next) { return next(s === 'three' ? new URL('vendor/three.module.min.js', cad).href : s,c); }});
const T = await import('three');
const {GLTFLoader} = await import('../cad/vendor/loaders/GLTFLoader.js');
const {MeshoptDecoder} = await import('../cad/vendor/meshopt_decoder.module.js');
const {tidyDiffy} = await import('../cad/diffy-gears.js');
const {readAssembly} = await import('../cad/inspection.js');
const {createDiffySimulation} = await import('../cad/diffy-swerve.js');
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const close = (a,b) => assert.ok(Math.abs(a-b) < 1e-7, a + ' should match ' + b);
const center = p => p.box.getCenter(new T.Vector3());
for (const file of ['assembly','light']) {
    const bytes = await readFile(new URL('models/2026-12-04/diffy-swerve/' + file + '.glb', cad));
    const gltf = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
    tidyDiffy(gltf.scene);
    const {batches,root,parts} = readAssembly(gltf, {id:'diffy-swerve', imported:true});
    const sim = createDiffySimulation(batches, root.box, parts);
    const pieces = [...batches.values()].flatMap(b => b.pieces);
    const named = name => pieces.filter(p => p.part.name === name);
    assert.equal(sim.omnis.length, 4);
    assert.equal(named('Omni roller').length, 32);
    assert.equal(named('Omni hex shaft').length, 4);
    assert.equal(named('Collar set screw').length, 8);
    for (const w of sim.omnis) {
        const fits = name => named(name).filter(p => center(p).distanceTo(w.origin) < .04);
        const [shaft] = fits('Omni hex shaft');
        close(shaft.box.max.y - shaft.box.min.y, .0055);
        assert.equal(w.rollers.length, 8);
        assert.equal(pieces.filter(p => p.joint === w.axle).length, 3);
        for (const label of ['Omni locking collar','Omni axle spacer']) {
            assert.equal(fits(label).length, 2);
            for (const p of fits(label)) {
                assert.equal(p.joint, undefined);
                assert.ok(shaft.box.min.z < p.box.min.z && shaft.box.max.z > p.box.max.z);
                if (label.endsWith('spacer')) assert.equal(p.node.material.userData.finish, 'printed');
            }
        }
        for (const r of w.rollers) {
            const radial = r.joint.origin.clone().sub(w.origin).setZ(0);
            close(radial.length(), .01795);
            close(radial.dot(r.joint.axis), 0);
        }
    }
    const angles = () => sim.omnis.flatMap(w => [w.spin, ...w.rollers.map(r => r.angle)]);
    const matches = expected => angles().forEach((a,i) => close(a,expected[i]));
    const rest = angles();
    sim.drive(.024995,0,0,1);
    for (const w of sim.omnis) {
        close(w.spin,-1);
        for (const r of w.rollers) close(r.angle,0);
    }
    sim.drive(-.024995,0,0,1);
    matches(rest);
    sim.drive(0,.007045,0,1);
    for (const w of sim.omnis) {
        close(w.spin,0);
        const moving = w.rollers.filter(r => Math.abs(r.angle) > 1e-8);
        assert.equal(moving.length,1);
        close(moving[0].angle,1);
        // This point on the bottom roller must initially move against the chassis.
        const r = moving[0], contact = r.joint.origin.clone();
        contact.y -= .007045;
        assert.ok(contact.clone().applyMatrix4(r.joint.matrix).z < contact.z);
    }
    sim.reset();
    sim.drive(0,0,1,.1);
    const mid = center(root);
    for (const w of sim.omnis) {
        assert.ok(w.spin * (w.origin.z - mid.z) < 0);
        assert.ok(w.rollers.some(r => r.angle * (w.origin.x - mid.x) < 0));
    }
    sim.reset();
    sim.drive(.44,-.32,0,1);
    const diagonal = angles();
    sim.reset();
    for (let i = 0; i < 120; i++) sim.drive(.44,-.32,0,1/120);
    matches(diagonal);
    sim.drive(-.44,.32,0,1);
    matches(rest);
    sim.sample(4.5);
    const before = angles();
    sim.sample(18.4);
    matches(before);
    sim.sample(21.9);
    const after = angles();
    for (let i = 0; i < after.length; i += 9) {
        close(after[i],before[i]);
        assert.ok(after.slice(i+1,i+9).some((a,j) => Math.abs(a - before[i+1+j]) > 1));
    }
    sim.sample(26);
    sim.sample(21.9);
    matches(after);
    sim.sample(0);
    matches(rest);
    console.log(file + ' corner hardware, rolling, strafing, yaw, reversal and scrubbing passed');
}
