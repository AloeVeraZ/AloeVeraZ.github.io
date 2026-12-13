import * as T from 'three';

// The two rubber toys are modelled in millimetres, with their resting surface at y = 0.
function part(parent, geometry, material, x = 0, y = 0, z = 0) {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
}

function paint(draw) {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    draw(c.getContext('2d'));
    const map = new T.CanvasTexture(c);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
}

function ball() {
    const toy = new T.Group();
    toy.name = 'Star ball';
    // Project the same printed star onto each cap. The band wraps continuously
    // around the equator without a seam across either star.
    const map = paint(ctx => {
        ctx.fillStyle = '#128fcf'; ctx.fillRect(0, 0, 512, 512);
        ctx.translate(256, 256);
        ctx.fillStyle = '#ffda2d'; ctx.beginPath(); ctx.arc(0, 0, 237, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
            const angle = i * Math.PI / 5, r = i % 2 ? 67 : 166;
            ctx.lineTo(r * Math.sin(angle), -r * Math.cos(angle));
        }
        ctx.fillStyle = '#cb1527'; ctx.fill();
    });
    const shell = new T.SphereGeometry(31, 48, 36);
    const {normal, uv} = shell.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, .5 + normal.getX(i) / 2, .5 + normal.getY(i) / 2);
    const rubber = new T.MeshStandardMaterial({map, roughness: .36});
    part(toy, shell, rubber, 0, 31).rotation.set(.18, .55, -.38);
    return toy;
}

// BIGTREETECH's little yellow duck, with a raised tail, cupped bill and painted lashes.
function duck() {
    const toy = new T.Group();
    toy.name = 'BIGTREETECH duck';
    const yellow = new T.MeshStandardMaterial({color: 0xe8a600, roughness: .54});
    const body = new T.LatheGeometry([
        [0, 0], [20, 0], [24, .8], [27, 3], [29, 7], [30, 12], [29.5, 17],
        [27, 22], [24, 25], [19, 27], [13, 28], [0, 28]
    ].map(([r, h]) => new T.Vector2(r, h)), 48);
    const v = new T.Vector3();
    const shape = (geometry, change) => {
        const p = geometry.attributes.position;
        for (let i = 0; i < p.count; i++) {
            v.fromBufferAttribute(p, i);
            p.setXYZ(i, ...change(v.x, v.y, v.z));
        }
        geometry.computeVertexNormals();
        return geometry;
    };
    part(toy, shape(body, (x, y, z) => {
        const lift = T.MathUtils.smoothstep(-z, 13, 28) * T.MathUtils.smoothstep(y, 2, 23);
        return [x * (1 - lift * .2), y + 16 * lift, z * 1.11 - 5 * lift];
    }), yellow);
    // Share the normals of the first and last meridian after lifting the tail.
    const normals = body.attributes.normal, rows = body.parameters.points.length;
    for (let i = 0, j = normals.count - rows; i < rows; i++, j++) {
        v.fromBufferAttribute(normals, i).add(new T.Vector3().fromBufferAttribute(normals, j)).normalize();
        normals.setXYZ(i, v.x, v.y, v.z); normals.setXYZ(j, v.x, v.y, v.z);
    }
    for (const side of [-1, 1]) {
        const wing = shape(new T.SphereGeometry(1, 28, 18), (x, y, z) =>
            [x * 6 - z * z * 7, y * (8 + z * 2) - z * 5 + z * z * 3, z * 19]);
        part(toy, wing, yellow, 25 * side, 17, -6).scale.x = side;
    }

    const head = new T.Group();
    head.position.set(1.4, 39, 11);
    head.rotation.set(-.14, -.09, -.21);
    toy.add(head);
    // +Z on SphereGeometry is u = 1/4. Paint directly on the sphere so the
    // eyes stay flush with the rubber, even looking at the duck from the side.
    const face = paint(ctx => {
        ctx.fillStyle = '#e8a600'; ctx.fillRect(0, 0, 512, 512);
        ctx.translate(128, 228); ctx.scale(1, 2);
        ctx.fillStyle = ctx.strokeStyle = '#271c17';
        ctx.lineWidth = 2.3; ctx.lineCap = 'round';
        for (const side of [-1, 1]) {
            ctx.save(); ctx.scale(side, 1);
            ctx.beginPath(); ctx.ellipse(48, 0, 10.8, 10, 0, 0, 2 * Math.PI); ctx.fill();
            for (const y of [0, 5]) {
                ctx.beginPath(); ctx.moveTo(51, -3 - y); ctx.quadraticCurveTo(62, -5 - y, 63 - y, -13 - y); ctx.stroke();
            }
            ctx.restore();
        }
    });
    part(head, new T.SphereGeometry(20, 48, 32), new T.MeshStandardMaterial({map: face, roughness: .49})).scale.set(1.04, 1, .99);
    // The bill curls up at both corners. Turn the lip back on itself to make
    // a single hollow shell with a deeper red on its inner surface.
    const bill = new T.LatheGeometry([
        [9, 13], [10, 16], [10.6, 19], [11, 22], [10.6, 23.7], [9.7, 24.7],
        [8.5, 25], [7.3, 24.6], [6, 23.5], [4, 22], [0, 21.5]
    ].map(([r, h]) => new T.Vector2(r, h)), 36, Math.PI).rotateX(Math.PI / 2);
    const tint = paint(ctx => {
        const g = ctx.createLinearGradient(0, 0, 0, 512);
        g.addColorStop(0, '#9f0e02'); g.addColorStop(.38, '#ff3500'); g.addColorStop(1, '#df2a00');
        ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 512);
    });
    part(head, shape(bill, (x, y, z) => [x, y * .63 + .016 * x * x, z - .025 * x * x]),
        new T.MeshStandardMaterial({map: tint, roughness: .34}), 0, -4);
    return toy;
}

// Duck Quack by Gaming Sound FX, https://www.youtube.com/watch?v=aqCxlxclyzo
// Keep the original pitch and tail. Fetch with the printer so the first tap
// only needs to unlock Web Audio and decode the short recording.
let audio, duckBytes, duckClip, ballClip;
function preloadDuck() {
    duckBytes ??= fetch(new URL('./audio/duck-quack.wav', import.meta.url))
        .then(response => {
            if (!response.ok) throw new Error(`Quack audio: HTTP ${response.status}`);
            return response.arrayBuffer();
        })
        .catch(error => {
            duckBytes = null;
            console.warn(error);
            return null;
        });
    return duckBytes;
}

function squeak() {
    const rate = audio.sampleRate;
    const buffer = audio.createBuffer(1, Math.ceil(rate * .26), rate);
    const data = buffer.getChannelData(0);
    let phase = 0;
    for (let i = 0; i < data.length; i++) {
        const t = i / data.length, noise = Math.random() * 2 - 1;
        const pitch = 1080 + 700 * Math.sin(Math.PI * t) + 160 * Math.sin(13 * t) + 60 * noise;
        phase += pitch / rate;
        const envelope = Math.min(1, i / (.011 * rate)) * (1 - t ** 2) ** 2;
        const f = phase * 2 * Math.PI;
        data[i] = envelope * (.155 * Math.sin(f) + .034 * Math.sin(2 * f) + .007 * noise);
    }
    return buffer;
}

async function play(quack) {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    audio ??= new Audio();
    if (audio.state === 'suspended') await audio.resume();
    const source = audio.createBufferSource();
    if (quack) {
        const bytes = await preloadDuck();
        if (!bytes) return;
        duckClip ??= audio.decodeAudioData(bytes);
        source.buffer = await duckClip;
    } else {
        ballClip ??= squeak();
        source.buffer = ballClip;
        source.playbackRate.value = .96 + .08 * Math.random();
    }
    source.connect(audio.destination);
    source.start();
}

function mount(scene, toy, position, yaw, quack) {
    const object = new T.Group();
    object.add(toy);
    object.scale.setScalar(.001);
    object.position.copy(position);
    object.rotation.y = yaw;
    scene.add(object);
    const box = new T.Box3().setFromObject(object, true);
    // Contact shadow at the base. The main light also casts the toy's shadow.
    const shade = paint(ctx => {
        const ink = ctx.createRadialGradient(256, 256, 0, 256, 256, 256);
        ink.addColorStop(0, '#000000a0'); ink.addColorStop(1, '#00000000');
        ctx.fillStyle = ink; ctx.fillRect(0, 0, 512, 512);
    });
    const r = quack ? .09 : .055;
    const patch = new T.Mesh(new T.PlaneGeometry(r, r), new T.MeshBasicMaterial({map: shade, transparent: true, depthWrite: false}));
    patch.rotation.x = -Math.PI / 2;
    patch.position.copy(position); patch.position.y += .00025;
    scene.add(patch);
    let start = null;
    return {
        object, box,
        press(still) {
            if (!still) start = performance.now();
            play(quack).catch(error => console.warn('Toy sound unavailable', error));
        },
        update(now) {
            if (start === null) return;
            const t = Math.max(0, now - start) / 1000;
            if (t >= .46) { toy.scale.setScalar(1); start = null; return; }
            const squash = .35 * Math.sin(33 * t) * Math.exp(-10 * t);
            const across = 1 / Math.sqrt(1 - squash);
            toy.scale.set(across, 1 - squash, across);
        }
    };
}

export function deskBall(scene, top) {
    // Just behind the camera, on the mat and clear of its cable on the left.
    return mount(scene, ball(), new T.Vector3(-.538, top, .327), 0, false);
}

export function printerDuck(scene, printer) {
    preloadDuck();
    // The centre of the frame is the origin of the printer's holder. Stay
    // clear of the dryer and sit on the actual top face of the enclosure.
    const roof = printer.object.getWorldPosition(new T.Vector3());
    roof.y = printer.box.max.y;
    roof.x += .074; roof.z += .091;
    const toy = mount(scene, duck(), roof, .46, true);
    printer.box.union(toy.box);
    return toy;
}
