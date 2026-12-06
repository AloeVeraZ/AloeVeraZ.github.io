// A CAD view cube in the corner of the stage, after Onshape's: a labelled cube
// that turns with the camera, whose faces, edges and corners each take the view
// to look straight at them, a triad of the CAD's X, Y and Z, four arrows that
// tumble the view 15 degrees, and a home button. Drawn in CSS 3D over the
// canvas, so its words stay sharp and it costs no second WebGL context.
//
// The scene is Y-up (inspection.js turns the Z-up CAD onto the floor): CAD
// Top is +Y, Front is +Z, Right is +X, and CAD Y runs to the back (-Z).

// [label word, outward normal, face's right, face's down, CSS placement]
const FACES = [
    ['viewFront', [0,0,1], [1,0,0], [0,-1,0], ''],
    ['viewBack', [0,0,-1], [-1,0,0], [0,-1,0], 'rotateY(180deg)'],
    ['viewRight', [1,0,0], [0,0,-1], [0,-1,0], 'rotateY(90deg)'],
    ['viewLeft', [-1,0,0], [0,0,1], [0,-1,0], 'rotateY(-90deg)'],
    ['viewTop', [0,1,0], [1,0,0], [0,0,1], 'rotateX(90deg)'],
    ['viewBottom', [0,-1,0], [1,0,0], [0,0,-1], 'rotateX(-90deg)']
];
// CAD axis, its direction in the scene, colour.
const AXES = [['X',[1,0,0],'#ff6b6b'], ['Y',[0,0,-1],'#5fd38d'], ['Z',[0,1,0],'#6ea8ff']];
const ARROWS = [['turnUp',0,-1,'M12 7l6 8H6z'], ['turnDown',0,1,'M12 17l6-8H6z'], ['turnLeft',-1,0,'M7 12l8-6v12z'], ['turnRight',1,0,'M17 12l-8-6v12z']];
const HOME = 'M4 11.5 12 5l8 6.5M6.5 9.8V19h4.2v-5h2.6v5h4.2V9.8';

export function createViewCube(stage, words, { view, turn, home, drag, release }) {
    const root = document.createElement('div');
    root.className = 'view-cube';
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', words.viewCube);
    const cube = document.createElement('div');
    cube.className = 'cube';
    const cells = new Map();
    for (const [word, n, u, d, place] of FACES) {
        const face = document.createElement('div');
        face.className = 'cube-face';
        face.style.transform = `${place} translateZ(var(--cube-half))`;
        for (const j of [-1,0,1]) for (const i of [-1,0,1]) {
            const key = n.map((v,a) => v + i*u[a] + j*d[a]);
            const id = key.join(',');
            const cell = document.createElement('div');
            cell.className = 'cube-cell';
            cell.dataset.key = id;
            if (!i && !j) {
                // The face's middle is also its keyboard way in.
                cell.textContent = words[word];
                cell.tabIndex = 0;
                cell.setAttribute('role', 'button');
                cell.addEventListener('keydown', event => {
                    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); view(key); }
                });
            }
            cell.addEventListener('click', () => { if (!dragged) view(key); });
            if (!cells.has(id)) cells.set(id, []);
            cells.get(id).push(cell);
            face.append(cell);
        }
        cube.append(face);
    }
    // An edge or a corner lies on two or three faces: light every piece of it.
    const light = (id, on) => cells.get(id)?.forEach(cell => cell.classList.toggle('is-hot', on));
    cube.addEventListener('pointerover', event => light(event.target.dataset?.key, true));
    cube.addEventListener('pointerout', event => light(event.target.dataset?.key, false));
    const scene = document.createElement('div');
    scene.className = 'cube-scene';
    scene.append(cube);
    const svg = (path, cls) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="${cls}" d="${path}"/></svg>`;
    const button = (word, cls, path, fill, action) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = cls;
        b.setAttribute('aria-label', words[word]);
        b.title = words[word];
        b.innerHTML = svg(path, fill ? 'fill' : 'stroke');
        b.addEventListener('click', action);
        return b;
    };
    root.append(scene, ...ARROWS.map(([word, x, y, path]) => button(word, 'cube-arrow cube-arrow-' + word.slice(4).toLowerCase(), path, true, () => turn(x, y))),
        button('viewHome', 'cube-home', HOME, false, home));
    // The axes run along the cube's own edges from its left, front, bottom
    // corner (the CAD's lowest X, Y and Z), drawn under the cube as Onshape does.
    const triad = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    triad.setAttribute('class', 'cube-triad');
    triad.setAttribute('aria-hidden', 'true');
    triad.innerHTML = AXES.map(([name, , colour]) => `<g style="--axis:${colour}"><line/><text>${name}</text></g>`).join('');
    root.prepend(triad);
    stage.append(root);
    // Press and drag on the cube turns the model with it; a press that does
    // not move is still a click on a face, edge or corner.
    let dragged = false;
    scene.addEventListener('pointerdown', event => {
        if (!event.isPrimary || event.button) return;
        let x = event.clientX, y = event.clientY, moved = false;
        dragged = false;
        event.preventDefault();
        const move = event => {
            if (!moved && Math.hypot(event.clientX-x, event.clientY-y) < 4) return;
            moved = dragged = true;
            root.classList.add('is-dragging');
            drag(event.clientX-x, event.clientY-y);
            x = event.clientX; y = event.clientY;
        };
        const end = () => {
            removeEventListener('pointermove', move);
            removeEventListener('pointerup', end);
            removeEventListener('pointercancel', end);
            root.classList.remove('is-dragging');
            if (moved) release();
        };
        addEventListener('pointermove', move);
        addEventListener('pointerup', end);
        addEventListener('pointercancel', end);
    });
    const lines = [...triad.querySelectorAll('g')];
    let last = '';

    // CSS has y down and the same z toward the viewer, so the camera's
    // world-to-view turn is flipped about y on both sides.
    function sync(camera) {
        const e = camera.matrixWorldInverse.elements;
        const m = [];
        for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
            m.push(c === 3 || r === 3 ? +(c === r) : e[c*4+r] * (r === 1 ? -1 : 1) * (c === 1 ? -1 : 1));
        }
        const transform = `matrix3d(${m.map(v => v.toFixed(5)).join(',')})`;
        if (transform === last) return;
        last = transform;
        cube.style.transform = transform;
        const w = root.clientWidth, h = scene.clientWidth/2;
        triad.setAttribute('viewBox', `${-w/2} ${-w/2} ${w} ${w}`);
        const at = (x, y, z) => [e[0]*x + e[4]*y + e[8]*z, -(e[1]*x + e[5]*y + e[9]*z)];
        const [ox, oy] = at(-h, -h, h);
        AXES.forEach(([, [x,y,z]], index) => {
            const [dx, dy] = at(x, y, z);
            const [line, label] = lines[index].children;
            line.setAttribute('x1', ox.toFixed(2)); line.setAttribute('y1', oy.toFixed(2));
            line.setAttribute('x2', (ox+dx*h*2.45).toFixed(2)); line.setAttribute('y2', (oy+dy*h*2.45).toFixed(2));
            label.setAttribute('x', (ox+dx*h*2.75).toFixed(2)); label.setAttribute('y', (oy+dy*h*2.75).toFixed(2));
        });
    }
    return { sync };
}
