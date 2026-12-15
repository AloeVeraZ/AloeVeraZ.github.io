import * as T from 'three';

// The two rubber toys are modelled in millimetres, with their resting surface at y = 0.
function part(parent, geometry, material, x = 0, y = 0, z = 0) {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
}

function paint(draw, size = 512) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    ctx.scale(size / 512, size / 512);
    draw(ctx);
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

// The printer's little vinyl duck. Turn a smooth profile, then deform the
// whole surface. The shared seam normal keeps highlights continuous.
function mould(profile, slices, rings, shape) {
    const curve = new T.SplineCurve(profile.map(p => new T.Vector2(...p)));
    const g = new T.LatheGeometry(curve.getPoints(rings), slices);
    const {position, normal} = g.attributes;
    const tint = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
        const [x, y, z, light = 1] = shape(position.getX(i), position.getY(i), position.getZ(i));
        position.setXYZ(i, x, y, z);
        tint.fill(light, i * 3, i * 3 + 3);
    }
    g.setAttribute('color', new T.BufferAttribute(tint, 3));
    g.computeVertexNormals();
    const v = new T.Vector3(), other = new T.Vector3();
    for (let i = 0, j = slices * (rings + 1); i <= rings; i++, j++) {
        v.fromBufferAttribute(normal, i).add(other.fromBufferAttribute(normal, j)).normalize();
        normal.setXYZ(i, v.x, v.y, v.z); normal.setXYZ(j, v.x, v.y, v.z);
    }
    return g;
}

function duck(envMap) {
    const toy = new T.Group(), head = new T.Group();
    toy.name = 'Rubber duck';
    // Fine, repeatable stipple in the cast vinyl. The printed eyes and bill
    // have a smoother finish than the body.
    const grain = paint(ctx => {
        const pixels = ctx.createImageData(512, 512);
        let seed = 27;
        for (let i = 0; i < pixels.data.length; i += 4) {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            pixels.data.fill(seed >>> 24, i, i + 3);
            pixels.data[i + 3] = 255;
        }
        ctx.putImageData(pixels, 0, 0);
    });
    grain.colorSpace = T.NoColorSpace;
    grain.wrapS = grain.wrapT = T.RepeatWrapping;
    grain.repeat.set(2, 1);
    const vinyl = {envMap, envMapIntensity: .62, vertexColors: true, roughness: .46,
        bumpMap: grain, bumpScale: .000026, specularIntensity: .39};
    const yellow = new T.MeshPhysicalMaterial({...vinyl, name: 'Duck vinyl', color: 0xb47a03});
    const smooth = T.MathUtils.smoothstep;
    const body = mould([[0, 0], [12, 0], [19, .05], [21, .55], [22, .6], [24, 1.3], [27, 4], [29, 8],
        [29.7, 13], [29, 18], [27, 22], [23, 25.5], [18, 27.7], [10, 29], [0, 29]], 64, 36, (x, y, z) => {
        const tail = smooth(-z, 13, 29) * smooth(y, 1, 24);
        const neck = smooth(y, 20, 29) * smooth(z, -14, 5);
        return [x * (1 - .22 * tail), Math.max(0, y) + 16 * tail, z * 1.12 - 6 * tail,
            (.59 + .41 * smooth(y, 0, 8)) * (1 - .62 * neck)];
    });
    part(toy, body, yellow);
    // Wings follow the curve of the flank, with three raised feather tips.
    const wing = mould([[0, -18], [3.2, -15], [6, -8], [8.6, 1], [8.5, 8], [6.1, 14], [0, 17]],
        32, 24, (x, z, y) => {
            const fold = .5 + .5 * Math.cos(1.33 * y);
            const ridge = fold * smooth(-z, -6, 12) * smooth(x, 0, 4);
            return [26.1 - .015 * (z - 6) ** 2 + .61 * x + .9 * ridge,
                16.7 - z * .21 + .012 * z * z - y, z - 6, .58 + .42 * smooth(x, 1, 7)];
        });
    for (const side of [-1, 1]) part(toy, wing, yellow).scale.x = side;

    head.position.set(1.4, 39, 11);
    head.rotation.set(-.14, -.09, -.21);
    toy.add(head);
    // Ink is mapped to the curved face. A little extra fullness below the
    // eyes gives the cheeks a distinct highlight below each eyelash.
    const face = paint(ctx => {
        ctx.fillStyle = '#b47a03'; ctx.fillRect(0, 0, 512, 512);
        ctx.translate(128, 237); ctx.scale(1, 2);
        for (const side of [-1, 1]) {
            ctx.save(); ctx.scale(side, 1);
            ctx.fillStyle = ctx.strokeStyle = '#150f10';
            ctx.lineWidth = 2.2; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.ellipse(51, 0, 11.8, 11.6, 0, 0, Math.PI * 2); ctx.fill();
            for (const y of [0, 5]) {
                ctx.beginPath(); ctx.moveTo(55, -3 - y); ctx.quadraticCurveTo(65, -5 - y, 67 - y, -13 - y); ctx.stroke();
            }
            ctx.fillStyle = '#fff8e8';
            ctx.beginPath(); ctx.arc(51 - side * 3.7, -4.3, 2.9, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
        }
    }, 1536);
    const globe = new T.SphereGeometry(20, 64, 40);
    const {position: pos, normal} = globe.attributes, tint = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i), cheek = Math.exp(-(((y + 5) / 6) ** 2));
        const width = 1.022 + .055 * cheek, x = pos.getX(i) / width;
        normal.setXYZ(i, x, y + x * pos.getX(i) * .055 * cheek * (y + 5) / 18, pos.getZ(i));
        pos.setX(i, pos.getX(i) * width);
        tint.fill(.57 + .43 * smooth(y, -16, -6), i * 3, i * 3 + 3);
    }
    globe.setAttribute('color', new T.BufferAttribute(tint, 3));
    globe.normalizeNormals();
    part(head, globe, new T.MeshPhysicalMaterial({...vinyl, name: 'Duck face', map: face, roughness: .43}));

    // A continuous rolled lip, pinched into a smile between the two halves.
    const bill = mould([[0, -9.1], [6, -8.8], [9.6, -8.1], [10.6, -7.3], [10.4, -6.7], [9.6, -6.3],
        [9.6, -6.09], [11, -5.7], [11.55, -4.72], [11, -3.6], [9, -2.65], [5, -1.6], [0, -1.2]],
        48, 36, (x, y, z) => [x, y + .021 * x * x, 18 + z * .81, .09 + .91 * smooth(Math.abs(y + 6.2), .09, .85)]);
    part(head, bill, new T.MeshPhysicalMaterial({name: 'Duck bill', color: 0xe73a04, vertexColors: true,
        envMap, roughness: .36, specularIntensity: .55}));
    const nostril = new T.MeshStandardMaterial({name: 'Duck nostril', color: 0x822006, roughness: .56});
    for (const side of [-1, 1]) {
        const dot = part(head, new T.SphereGeometry(1, 12, 8), nostril, side * 3.3, -1.42, 21.7);
        dot.scale.set(.59, .16, .94); dot.rotation.set(.2, side * -.28, 0);
    }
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
    let envMap = null;
    printer.object.traverse(node => { envMap ??= node.material?.envMap ?? null; });
    const toy = mount(scene, duck(envMap), roof, .46, true);
    printer.box.union(toy.box);
    return toy;
}
