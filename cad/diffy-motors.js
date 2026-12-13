import * as T from 'three';

// The black and orange wrap on the HD Hex cans in assets/simple-swerve.webp.
// Two repeats put a label on each side of the motor, with the seam in the black.
function motorWrap(envMap) {
    const params = {color: 0x222223, roughness: .5, envMap};
    if (typeof document !== 'undefined') {
        const canvas = document.createElement('canvas');
        canvas.width = 1024;
        canvas.height = 208;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#f4541b';
        ctx.fillRect(0, 0, 1024, 208);
        ctx.fillStyle = '#17171a';
        ctx.fillRect(0, 23, 1024, 162);
        ctx.textAlign = 'center';
        for (let i = 0; i < 2; i++) {
            ctx.fillStyle = '#f7f6ef';
            ctx.beginPath();
            ctx.moveTo(255, 0);
            ctx.lineTo(531, 0);
            ctx.lineTo(451, 208);
            ctx.lineTo(175, 208);
            ctx.fill();
            ctx.font = 'italic 900 79px Arial, sans-serif';
            ctx.fillText('REV', 100, 121);
            ctx.font = 'bold 18px Arial, sans-serif';
            ctx.fillText('R O B O T I C S', 97, 148);
            ctx.fillStyle = '#17171a';
            ctx.font = '900 60px Arial, sans-serif';
            ctx.fillText('HD HEX', 370, 84, 208);
            ctx.fillText('MOTOR', 347, 143, 209);
            ctx.font = 'bold 22px Arial, sans-serif';
            ctx.fillText('REV-41-1301', 329, 174);
            ctx.translate(512, 0);
        }
        const map = new T.CanvasTexture(canvas);
        map.colorSpace = T.SRGBColorSpace;
        map.anisotropy = 4;
        params.map = map;
        params.color = 0xffffff;
    }
    const wrap = new T.Mesh(
        new T.CylinderGeometry(.01875, .01875, .024, 80, 1, true, -Math.PI * 1.38).rotateZ(-Math.PI / 2),
        new T.MeshStandardMaterial(params)
    );
    wrap.name = 'HD Hex Motor label';
    wrap.material.userData.finish = 'label';
    return wrap;
}

// The STEP assembly uses 40 mm screws in a 21 mm stack. Keep the socket and
// shoulder intact, shortening only the threaded section behind the head.
function seatedScrew(geometry) {
    const g = geometry.clone();
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
        const z = p.getZ(i);
        if (z > -.040) p.setZ(i, -.040 + (z + .040) * (21 / 40));
    }
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
}

export function dressDiffyMotors(model, envMap = null) {
    function finish(name, color, metalness, roughness) {
        const m = new T.MeshStandardMaterial({color, metalness, roughness, envMap});
        m.userData.finish = name;
        return m;
    }
    const metal = finish('steel', 0xbabdc0, .9, .28);
    const can = finish('zinc', 0xbec1c1, .76, .43);
    const shell = finish('nylon', 0x242529, .08, .43);
    const oxide = finish('blackOxide', 0x38393e, .75, .36);
    const brass = finish('brass', 0xd09a4a, .88, .31);
    const plug = finish('nylon', 0xedeae0, .01, .49);
    const wrap = motorWrap(envMap);
    const assemblies = [];
    model.traverse(n => {
        if (/^REV-41-(1600|2080)(?:_|$)/.test(n.name)) assemblies.push(n);
    });
    let screw;
    for (const assembly of assemblies) {
        let body;
        const buttons = [];
        assembly.traverse(n => {
            if (!n.isMesh) return;
            const name = n.name;
            if (/^Motor_dummy/.test(name)) {
                body = n;
                n.material = can;
            } else if (/^(HD_Hex|magnet|REV-41-(1604-|1607|2080-P01)|REV-40-1618)/.test(name)) {
                n.material = shell;
            } else if (/^HEAT-SET-INSERT/.test(name)) {
                n.material = brass;
            } else if (/^JST/.test(name)) {
                n.material = plug;
            } else if (/^(M3|socket_head|90190|91294|SNAP-RING)/.test(name)) {
                n.material = oxide;
            } else n.material = metal;

            if (/^M3X40/.test(name)) {
                screw ||= seatedScrew(n.geometry);
                n.geometry = screw;
            } else if (/^M3x8_Button/.test(name)) buttons.push(n);
        });
        // One adapter screw was left 20 mm behind its mate, inside the motor.
        // Both local screw axes point along the motor toward the gearbox.
        if (buttons.length === 2) {
            const [a, b] = buttons;
            const offset = b.getWorldPosition(new T.Vector3()).sub(a.getWorldPosition(new T.Vector3()))
                .dot(a.getWorldDirection(new T.Vector3()));
            (offset > 0 ? a : b).translateZ(Math.abs(offset));
        }
        if (body) {
            const label = wrap.clone();
            label.position.x = .035;
            body.add(label);
        }
    }
}
