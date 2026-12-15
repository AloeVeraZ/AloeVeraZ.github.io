// The garage behind the door right of the desk (trainui-room.js): every robot rendered for the site that
// is not on the desk or under it, each at its true size. In view, and nothing else: a red Husky tool chest
// in the corner against the left wall with the ZeroG printer on it, right beside it a black steel shelf
// with oak shelves and warm light strips, the robots on it, and right of the shelf the door back to the
// room, the room's own door (door.js). Round them brick walls and a pebble epoxy floor. A click takes
// a robot straight to the field. The printer stays on its chest.
import * as T from 'three';
import { realistic } from './finish.js';
import { merged, standRobot, settle, ftcField, FIELD } from './floor-robots.js';
import { deskLaptop } from './desk-laptop.js';
import { door } from './door.js';
import { dressHydra } from './hydra-print.js';
import { mergeGeometries } from './vendor/utils/BufferGeometryUtils.js';

// What stands where: file ($ the revision), CAD z-up, the project the sidebar names while it is looked
// at (a viewer's model id or a project's id), the viewer a second click opens, and where (x, z, turn)
// on its level (`on`: the chest, or a shelf by number from the bottom; x from the shelf's middle, z a
// share of half its depth forward).
// The A301 mac chassis is the Swechanum under the desk, so it is not here again.
export const GARAGE = [
    {id: 'zerog-hydra', file: 'models/$/zerog-hydra/assembly.glb', light: 'models/$/zerog-hydra/light.glb', about: 'scrappy', on: 'chest', at: [-.04, 0, 0]},
    // The chassis, as the robots under the desk are (floor-robots.js `FLOOR`): each its simulation (`sim`),
    // driven on the FTC field (`field`).
    {id: 'mecanum', file: 'models/mecanum.glb', zUp: true, sim: 'drive', field: true, viewer: true, about: 'mecanum', on: 0, at: [-.667, 0, 0]},
    {id: 'diffy-swerve', file: 'models/$/diffy-swerve/assembly.glb?v=9384-1', zUp: true, sim: 'diffy', field: true, about: 'simple-swerve-drive', on: 0, at: [0, 0, 0]},
    {id: 'kiwi-v1', file: 'models/$/kiwi-v1/assembly.glb', sim: 'joints', field: true, viewer: true, about: 'kiwi-v1', on: 0, at: [.667, 0, 0]}
];
// The garage's size (x from and to, depth, height), the tool chest (its middle x and z: in the back left
// corner), the shelf (middle x, its front-to-back middle z, width, depth, its shelves' tops: right beside
// the chest) and the door back (in the back wall right of the shelf: its middle x, width, height).
// Right behind the view on going in, the FTC field the chassis drive on, and between it and the view
// the driver's table: turned round where it stands, the view looks over the table at the whole field.
// Placed from where the overview's eye stands (`ARENA`, z ahead of it: the table's middle, the field's
// middle; the table's top height); the eye goes further back the narrower the screen (to about 7.4 m),
// so the side walls and floor run on far enough for the field and the wall past it (about 11 m).
// Its right wall starts at the door back's moulding (the door's middle 1.1 m, half its 0.82 m and the moulding's 0.105 m).
const ROOM = {x0: -2.3, x1: 1.615, deep: 12.8, high: 2.9};
// (The table's height puts the laptop's lid top level with the near field wall's top, as seen from the seat.)
export const ARENA = {table: .62, field: 2.75, top: .81};
const CHEST = {x: -2.3 + .36, z: .25, top: .98};
const SHELF = {x: -2.3 + .72 + .06 + 1.0, z: .3, width: 2.0, depth: .52, levels: [.12, .82, 1.44, 2.02]};
// The tops of the shelf's uprights.
const SHELF_TOP = SHELF.levels.at(-1) + .3;
const DOOR = {x: SHELF.x + SHELF.width / 2 + .62, width: .82, height: 2.04};

const canvas = (w, h) => Object.assign(document.createElement('canvas'), {width: w, height: h});
let seed = 9384;
const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;

// Old red brick in running bond: 16 courses of 75 mm and five 240 mm bricks a course on a 1.2 m tile, each
// brick its own shade (a few burnt dark, a few pale), speckled, in pale grey mortar; and the same courses
// as a bump map, the mortar sunk.
function bricks() {
    const S = 1024, C = S / 16, B = S / 5, M = 7;
    const colour = canvas(S, S), bump = canvas(S, S), c = colour.getContext('2d'), b = bump.getContext('2d');
    c.fillStyle = '#b8b0a4'; c.fillRect(0, 0, S, S);
    b.fillStyle = '#000'; b.fillRect(0, 0, S, S);
    for (let i = 0; i < 40000; i++) { c.fillStyle = `rgba(${rand() < .5 ? '90,85,78' : '230,225,215'},.25)`; c.fillRect(rand() * S, rand() * S, 2, 2); }
    for (let row = 0; row < 16; row++) for (let k = -1; k < 5; k++) {
        const x = k * B + (row % 2) * B / 2 + M / 2, y = row * C + M / 2, w = B - M, h = C - M;
        const burnt = rand() < .12, pale = !burnt && rand() < .1, t = rand();
        const [r, g, bl] = burnt ? [70 + t * 25, 34 + t * 12, 28 + t * 10] : pale ? [168 + t * 20, 104 + t * 16, 82 + t * 12] : [128 + t * 38, 58 + t * 22, 42 + t * 16];
        const grad = c.createLinearGradient(x, y, x + w, y + h);
        grad.addColorStop(0, `rgb(${r + 10},${g + 6},${bl + 4})`); grad.addColorStop(1, `rgb(${r - 12},${g - 8},${bl - 6})`);
        c.fillStyle = grad; c.beginPath(); c.roundRect(x, y, w, h, 3); c.fill();
        for (let s = 0; s < 220; s++) { c.fillStyle = `rgba(${rand() < .5 ? '40,18,12' : '220,170,140'},${.08 + rand() * .14})`; c.fillRect(x + rand() * w, y + rand() * h, 1 + rand() * 2, 1 + rand() * 2); }
        const face = Math.round(200 + rand() * 55);
        b.fillStyle = `rgb(${face},${face},${face})`; b.beginPath(); b.roundRect(x, y, w, h, 4); b.fill();
        for (let s = 0; s < 60; s++) { b.fillStyle = `rgba(0,0,0,${rand() * .35})`; b.fillRect(x + rand() * w, y + rand() * h, 2, 2); }
    }
    return {colour, bump};
}
// A brick wall's material, the courses on a 1.2 m tile from (u0, v0) m along and up.
function brickWall(brick, env, width, height, u0 = 0, v0 = 0) {
    const map = new T.CanvasTexture(brick.colour), bumpMap = new T.CanvasTexture(brick.bump);
    map.colorSpace = T.SRGBColorSpace;
    for (const t of [map, bumpMap]) { t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; t.repeat.set(width / 1.2, height / 1.2); t.offset.set(u0 / 1.2, v0 / 1.2); }
    return new T.MeshStandardMaterial({map, bumpMap, bumpScale: 2.2, roughness: .92, envMap: env, envMapIntensity: .2});
}

// A pebble epoxy floor: small rounded river stones packed tight, beige, tan, grey, slate and white,
// set in a clear coat. One 0.8 m tile, the stones wrapped round its edges so it repeats without a seam.
const FLOOR_TILE = .8;
function pebbles() {
    const S = 1024, k = canvas(S, S), g = k.getContext('2d');
    g.fillStyle = '#55555a'; g.fillRect(0, 0, S, S);
    const stones = [[190, 186, 178], [210, 206, 198], [160, 154, 144], [146, 146, 148], [118, 118, 122], [92, 92, 98], [68, 68, 72], [228, 226, 222], [176, 160, 138], [132, 122, 110]];
    // About 6 mm a stone at 0.8 m a tile: 1.28 px a mm.
    for (let i = 0; i < 26000; i++) {
        const x = rand() * S, y = rand() * S, r = 2.4 + rand() * 3.6, e = .6 + rand() * .4, turn = rand() * Math.PI;
        const [cr, cg, cb] = stones[Math.floor(rand() * stones.length)], v = .85 + rand() * .3;
        const c = `rgb(${cr * v | 0},${cg * v | 0},${cb * v | 0})`;
        for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
            const px = x + dx, py = y + dy;
            if (px < -8 || px > S + 8 || py < -8 || py > S + 8) continue;
            g.fillStyle = 'rgba(30,28,26,.55)'; g.beginPath(); g.ellipse(px + .6, py + .8, r + .7, r * e + .7, turn, 0, 2 * Math.PI); g.fill();
            g.fillStyle = c; g.beginPath(); g.ellipse(px, py, r, r * e, turn, 0, 2 * Math.PI); g.fill();
            g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.ellipse(px - r * .25, py - r * .3, r * .45, r * e * .35, turn, 0, 2 * Math.PI); g.fill();
        }
    }
    const map = new T.CanvasTexture(k); map.colorSpace = T.SRGBColorSpace; map.wrapS = map.wrapT = T.RepeatWrapping; map.anisotropy = 8;
    return map;
}

// The garage's reflection: warm brick round, the lamps' glow overhead, the floor dark.
function reflection() {
    const S = 128, face = paint => { const c = canvas(S, S), k = c.getContext('2d'); paint(k); return c; };
    const brick = k => { const g = k.createLinearGradient(0, 0, 0, S); g.addColorStop(0, '#2a1a14'); g.addColorStop(.5, '#6a3a2a'); g.addColorStop(1, '#1c1512'); k.fillStyle = g; k.fillRect(0, 0, S, S); };
    const up = face(k => { k.fillStyle = '#181514'; k.fillRect(0, 0, S, S); for (const x of [.3, .7]) { const g = k.createRadialGradient(S * x, S / 2, 0, S * x, S / 2, S * .25); g.addColorStop(0, '#ffe2b8'); g.addColorStop(1, 'rgba(0,0,0,0)'); k.fillStyle = g; k.fillRect(0, 0, S, S); } });
    const down = face(k => { k.fillStyle = '#3a3836'; k.fillRect(0, 0, S, S); });
    const cube = new T.CubeTexture([face(brick), face(brick), up, down, face(brick), face(brick)]);
    cube.colorSpace = T.SRGBColorSpace; cube.needsUpdate = true;
    return cube;
}

// What the garage's robots reflect: its brick gone dim, the shelf and ceiling lights as bright strips
// (as the desk's robots reflect softboxes, trainui-room.js `robotReflection`), so blasted aluminium
// reads silver, as in the mecanum's photo, not the dark brown-grey of the garage's own `reflection`.
function robotReflection() {
    const S = 128, face = (...strips) => { const c = canvas(S, S), k = c.getContext('2d'); k.fillStyle = '#1e1511'; k.fillRect(0, 0, S, S);
        for (const [x, y, w, h, tone] of strips) { k.fillStyle = tone; k.fillRect(x * S, y * S, w * S, h * S); } return c; };
    const cube = new T.CubeTexture([face([.38, .05, .16, .8, '#fff4e4']), face([.45, .1, .12, .75, '#e8dccb']),
        face([.15, .15, .7, .7, '#ffffff']), face([0, 0, 1, 1, '#2a2826']), face([.05, .55, .9, .12, '#c8bfb4']), face([.3, .12, .4, .45, '#6a5248'])]);
    cube.colorSpace = T.SRGBColorSpace; cube.needsUpdate = true;
    return cube;
}

// The garage's scene and, once its robots are in, what a click picks: {id, about, viewer, box, object};
// the doorway back's box, and `view(camera)`, the whole garage's view.
export async function garage(loader, revision, lite = false) {
    const scene = new T.Scene();
    scene.background = new T.Color(0x070707);
    const env = reflection();
    let robotEnv;
    const add = (geometry, material, x, y, z, parent = scene) => {
        const mesh = new T.Mesh(geometry, material); mesh.position.set(x, y, z);
        mesh.castShadow = mesh.receiveShadow = true; parent.add(mesh); return mesh;
    };
    const {x0, x1, deep, high} = ROOM, THICK = .12;
    // The walls: brick, the left wall whole, the back wall in three pieces round the door back, its
    // courses running on across the opening.
    // (Built taller than the ceiling the lamps hang from, so the brick fills the top of a tall view.)
    const brick = bricks(), cut = new T.MeshStandardMaterial({color: 0x26201c, roughness: .9}), tall = high + 1.6;
    add(new T.BoxGeometry(THICK, tall, deep), [brickWall(brick, env, deep, tall), cut, cut, cut, cut, cut], x0 - THICK / 2, tall / 2, deep / 2).castShadow = false;
    // The right wall as the left, so however wide the view, past the back wall's end is brick, not dark.
    add(new T.BoxGeometry(THICK, tall, deep), [cut, brickWall(brick, env, deep, tall), cut, cut, cut, cut], x1 + THICK / 2, tall / 2, deep / 2).castShadow = false;
    // The wall past the field (`arena`), behind the overview's eye with the field, however far back it stands.
    const far = add(new T.BoxGeometry(x1 - x0 + THICK * 2, tall, THICK), [cut, cut, cut, cut, cut, brickWall(brick, env, x1 - x0 + THICK * 2, tall)], (x0 + x1) / 2, tall / 2, ARENA.field + 1.07 + .55 + THICK / 2);
    far.castShadow = false;
    const {x: dx, width: dw, height: dh} = DOOR, d0 = dx - dw / 2, d1 = dx + dw / 2;
    for (const [a, b, y0, y1] of [[x0 - THICK, d0, 0, tall], [d1, x1, 0, tall], [d0, d1, dh, tall]]) {
        const piece = add(new T.BoxGeometry(b - a, y1 - y0, THICK), [cut, cut, cut, cut, brickWall(brick, env, b - a, y1 - y0, a - x0 + THICK, y0), cut], (a + b) / 2, (y0 + y1) / 2, -THICK / 2);
        piece.castShadow = false;
    }
    // A portrait view looks above the lintel and the top of the brickwork.
    const ceiling = new T.MeshStandardMaterial({color: 0x716b64, roughness: .88, emissive: 0x292523});
    add(new T.BoxGeometry(x1 - x0, THICK, deep), ceiling, (x0 + x1) / 2, tall + THICK / 2, deep / 2).castShadow = false;
    // A slim black steel plinth along the foot of the walls, stopping at the door's moulding.
    const steel = new T.MeshStandardMaterial({color: 0x1a1a1c, roughness: .45, metalness: .7, envMap: env});
    const beam = new T.BoxGeometry(x1 - x0, .15, .075);
    for (let z = .8; z < deep; z += 1.45)
        add(beam, steel, (x0 + x1) / 2, tall - .075, z).castShadow = false;
    for (const [a, b] of [[x0, d0 - .12], [d1 + .12, x1]]) if (b > a) add(new T.BoxGeometry(b - a, .08, .012), steel, (a + b) / 2, .04, .006).castShadow = false;
    for (const x of [x0 + .006, x1 - .006]) add(new T.BoxGeometry(.012, .08, deep), steel, x, .04, deep / 2).castShadow = false;

    // The floor: pebble epoxy under a glossy clear coat that catches the lamps.
    const floorMap = pebbles(); floorMap.repeat.set((x1 - x0 + THICK) / FLOOR_TILE, (deep + THICK) / FLOOR_TILE);
    const floor = add(new T.BoxGeometry(x1 - x0 + THICK, .1, deep + THICK), new T.MeshPhysicalMaterial({map: floorMap, roughness: .5, clearcoat: 1, clearcoatRoughness: .12, envMap: env, envMapIntensity: .6}), (x0 + x1 - THICK) / 2, -.05, (deep - THICK) / 2);
    floor.castShadow = false;

    // The door back to the room, the same door as the room's, shut until it is clicked.
    const back = door({width: dw, height: dh, thick: THICK, lamp: 7});
    back.group.position.set(dx, 0, 0); scene.add(back.group); back.group.updateMatrixWorld(true);
    const exit = {box: back.box(), casing: back.casing, open: back.open, middle: back.middle.add(back.group.position)};
    // The top of the door's moulding: the top edge of the overview (`overview`).
    const lintel = back.casing.reduce((box, part) => box.expandByObject(part), new T.Box3()).max.y;

    // The shelf, one piece: three bays of black powder-coated steel uprights, steel beams front and back
    // between them under each level, oak boards laid in each bay between the uprights, cross bracing behind,
    // and a warm LED strip under each board's front lighting what stands below it. Nothing passes through
    // anything, and each finish is one mesh.
    const {x: sx, z: sz, width: sw, depth: sd, levels} = SHELF, posts = [-sw / 2, -sw / 6, sw / 6, sw / 2], P = .04;
    const oak = canvas(1024, 64), o = oak.getContext('2d');
    o.fillStyle = '#a57a4c'; o.fillRect(0, 0, 1024, 64);
    for (let i = 0; i < 70; i++) { o.strokeStyle = `rgba(${rand() < .5 ? '90,55,28' : '200,160,110'},${.15 + rand() * .2})`; o.lineWidth = 1 + rand() * 2; o.beginPath(); const y = rand() * 64; for (let x = 0; x <= 1024; x += 32) o.lineTo(x, y + Math.sin(x * .01 + i) * 3); o.stroke(); }
    const oakMap = new T.CanvasTexture(oak); oakMap.colorSpace = T.SRGBColorSpace; oakMap.anisotropy = 8;
    const wood = new T.MeshStandardMaterial({map: oakMap, roughness: .55, envMap: env, envMapIntensity: .3});
    const led = new T.MeshBasicMaterial({color: 0xffd9a0, toneMapped: false});
    const top = SHELF_TOP, parts = {steel: [], wood: [], led: []};
    const piece = (kind, w, h, d, x, y, z, turn = 0) => parts[kind].push(new T.BoxGeometry(w, h, d).rotateZ(turn).translate(sx + x, y, z));
    const front = sz + sd / 2 - P / 2, rear = sz - sd / 2 + P / 2;
    for (const px of posts) for (const pz of [rear, front]) piece('steel', P, top, P, px, top / 2, pz);
    levels.forEach((y, i) => {
        for (let k = 0; k < 3; k++) {
            const a = posts[k] + P / 2, b = posts[k + 1] - P / 2, mid = (a + b) / 2;
            piece('wood', b - a, .03, sd, mid, y - .015, sz);
            for (const pz of [rear, front]) piece('steel', b - a, .06, P * .75, mid, y - .06, pz);
            if (i > 0) piece('led', b - a - .04, .006, .012, mid, y - .033, front - P / 2 - .012);
        }
        if (i === 0) return;
        for (const fx of [-.33, .33]) { const p = new T.PointLight(0xffc988, .5, 1.1, 1.8); p.position.set(sx + fx * sw, y - .12, sz + .1); scene.add(p); }
    });
    // The bracing: a flat bar corner to corner across the back of each bay, behind the uprights.
    for (let k = 0; k < 3; k++) {
        const w = posts[k + 1] - posts[k], h = top - .2, len = Math.hypot(w, h), mid = (posts[k] + posts[k + 1]) / 2;
        for (const side of [1, -1]) piece('steel', .012, len, .006, mid, top / 2, sz - sd / 2 - .004, side * Math.atan2(w, h));
    }
    for (const [kind, material] of [['steel', steel], ['wood', wood], ['led', led]]) {
        const mesh = add(mergeGeometries(parts[kind]), material, 0, 0, 0);
        if (kind === 'led') mesh.castShadow = false;
    }

    // The red Husky rolling tool chest in the corner, left of the shelf: its drawers, their brushed handles, its casters.
    const red = new T.MeshStandardMaterial({color: 0x9e1c1c, roughness: .35, metalness: .4, envMap: env});
    const chrome = new T.MeshStandardMaterial({color: 0xd8d8d8, roughness: .2, metalness: 1, envMap: env});
    const chest = new T.Group(); chest.position.set(CHEST.x, 0, CHEST.z); scene.add(chest);
    add(new T.BoxGeometry(.68, .86, .46), red, 0, .53, 0, chest);
    add(new T.BoxGeometry(.7, .02, .48), new T.MeshStandardMaterial({color: 0x161616, roughness: .8}), 0, .97, 0, chest);
    [.14, .14, .1, .1, .08, .08].reduce((y, h) => {
        add(new T.BoxGeometry(.64, h - .012, .004), red, 0, y - h / 2, .232, chest);
        add(new T.BoxGeometry(.5, .012, .016), chrome, 0, y - .025, .245, chest);
        return y - h;
    }, .95);
    for (const cx of [-.3, .3]) for (const cz of [-.18, .18]) add(new T.CylinderGeometry(.04, .04, .03, 16).rotateZ(Math.PI / 2), steel, cx, .05, cz, chest);

    // Light: a dim fill, two lamps in the ceiling down on the chest and the shelf (the first casting the
    // shadows), and a warm wash grazing down the brick.
    scene.add(new T.HemisphereLight(0xffe8d0, 0x1a1410, .25));
    [[CHEST.x + .2, 1.1], [SHELF.x, 1.3]].forEach(([x, z], i) => {
        const spot = new T.SpotLight(0xffd8a8, 26, 4.5, .85, .55, 1.6);
        spot.position.set(x, high - .1, z); spot.target.position.set(x, .6, .2);
        if (i === 0) { spot.castShadow = true; spot.shadow.mapSize.set(2048, 2048); spot.shadow.bias = -.0004; spot.shadow.camera.near = .2; spot.shadow.camera.far = 3.6; }
        scene.add(spot, spot.target);
    });
    for (const x of [-1.6, -.5, .6, 1.3]) {
        const wash = new T.SpotLight(0xffc890, 9, 3.4, .5, .9, 1.4);
        wash.position.set(x, high - .05, .5); wash.target.position.set(x, .6, 0);
        scene.add(wash, wash.target);
    }
    const fill = new T.PointLight(0xfff0e0, 1.2, 7, 1.2); fill.position.set(-.9, 2.2, 3.2); scene.add(fill);

    // The field, and the driver's table in front of it with a laptop on it facing the driver (its screen the
    // driver station's, drawn from the room: trainui-room.js `station`). Always there, behind the view.
    const arena = new T.Group(), field = ftcField();
    field.userData.fill = {light: fill, home: fill.position.clone()};
    // The tiles laid on the floor, not in it.
    field.position.set(0, .017, ARENA.field); arena.add(field, far);
    const table = new T.Group(); table.position.set(0, 0, ARENA.table); arena.add(table);
    const board = new T.MeshStandardMaterial({color: 0x2a2a2c, emissive: 0x18171b, roughness: .6}), legs = steel;
    add(new T.BoxGeometry(1.2, .03, .6), board, 0, ARENA.top - .015, 0, table);
    for (const lx of [-.56, .56]) for (const lz of [-.26, .26]) add(new T.CylinderGeometry(.014, .014, ARENA.top - .03, 12), legs, lx, (ARENA.top - .03) / 2, lz, table);
    // Center the dashboard just below the near wall in the driving view.
    const laptop = deskLaptop(table, new T.Vector3(0, ARENA.top, -.06), Math.PI, {slides: false});
    scene.add(arena);
    // The field's lamps, always lit (a light switched on and off recompiles every material), aimed down on it alone.
    const lamps = [-.7, .7].map(x => {
        const lamp = new T.SpotLight(0xfff4e6, 30, 5.5, .62, .5, 1.4);
        lamp.position.set(x, high - .05, ARENA.field - .3); lamp.target.position.set(x * .4, 0, ARENA.field);
        scene.add(lamp, lamp.target);
        return lamp;
    });

    // The robots, each finished as its real metals and plastics and merged into a few draws, stood on
    // the floor or a shelf at their true size.
    const loaded = await Promise.all(GARAGE.map(entry => {
        const file = lite && entry.light ? entry.light : entry.file;
        return loader.loadAsync(file.replace('$', revision)).catch(error => { console.warn('Not in the garage:', entry.id, error); return null; });
    }));
    const items = [];
    for (const [i, entry] of GARAGE.entries()) {
        if (!loaded[i]) continue;
        const [x, z, turn] = entry.at;
        // A chassis stood as the floor's robots are, ready for its simulation and the field.
        if (entry.sim) {
            const item = await standRobot(entry, loaded[i], null, robotEnv ??= robotReflection()), holder = item.object;
            holder.position.set(sx + x, levels[entry.on] + .001, sz + z * sd / 2); holder.rotation.y = turn;
            holder.traverse(node => { if (node.isMesh) node.castShadow = true; });
            scene.add(holder); holder.updateMatrixWorld(true);
            items.push(Object.assign(item, {viewer: entry.viewer ? entry.id : undefined, box: new T.Box3().setFromObject(holder)}));
            continue;
        }
        const model = loaded[i].scene;
        realistic(model, {envMap: env});
        model.rotation.x = entry.zUp ? -Math.PI / 2 : 0;
        model.updateMatrixWorld(true);
        // The printer's toolhead, X axis and bed taken out to move, its dryer and print beside it (hydra-print.js).
        const print = entry.id === 'zerog-hydra' ? await dressHydra(model) : null;
        const shown = await merged(model);
        shown.traverse(node => { if (node.isMesh) node.castShadow = true; });
        const holder = new T.Group(), tip = new T.Group();
        tip.add(shown); holder.add(tip); holder.updateMatrixWorld(true);
        const box = new T.Box3().setFromObject(holder);
        tip.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
        if (entry.on === 'chest') holder.position.set(CHEST.x + x, CHEST.top, CHEST.z + z);
        else holder.position.set(sx + x, levels[entry.on] + .001, sz + z * sd / 2);
        holder.rotation.y = turn;
        // Added once the printer is centred, so the dryer stands beside it, not under its middle.
        if (print) { tip.add(print.rig); print.rig.traverse(node => { if (node.isMesh && !node.material.transparent) node.castShadow = true; }); }
        scene.add(holder); holder.updateMatrixWorld(true);
        items.push({id: entry.id, about: entry.about, viewer: entry.viewer, print, object: holder, box: new T.Box3().setFromObject(holder)});
    }
    // Each chassis swapped into its simulation's own parts as the garage builds, out of sight, as the
    // desk's floor robots are (floor-robots.js): never first seen as the merged copy, then dropping.
    for (const item of items) if (item.floor) await settle(item, revision);
    // Where the driver's eye stands: behind the table, over the laptop.
    // The field and table put right behind where a view stands (`eye`), the field's lamps over it, kept
    // between the side walls; and the whole garage's view, with them behind it.
    const place = eye => {
        const x = T.MathUtils.clamp(eye.x, x0 + 1.2, x1 - 1.2);
        // The wall past the field kept across the whole room, wherever the field stands in it.
        far.position.x = (x0 + x1) / 2 - x;
        arena.position.set(x, 0, eye.z); arena.updateMatrixWorld(true);
        lamps.forEach((lamp, i) => {
            lamp.position.set(x + (i ? .7 : -.7), high - .05, eye.z + ARENA.field - .3);
            lamp.target.position.set(x, 0, eye.z + ARENA.field); lamp.target.updateMatrixWorld();
        });
    };
    const view = camera => { const v = overview(camera, lintel); place(v.eye); return v; };
    // The chest's front left corner at its top, the left edge of the view while the printer prints (trainui-room.js `printView`).
    return {scene, items, door: exit, view, place, arena, field, laptop, chestCorner: new T.Vector3(CHEST.x - .35, CHEST.top, CHEST.z + .24)};
}

// Fit both dimensions of the workbench wall, including the printer and the
// door. A narrower viewport moves the eye back, never above the ceiling.
function overview(camera, top) {
    const left = ROOM.x0, right = DOOR.x + DOOR.width / 2 + .14;
    const high = Math.max(top, SHELF_TOP);
    const front = SHELF.z + SHELF.depth / 2;
    const reach = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    const away = 1.045 * Math.max(high, (right - left) / camera.aspect) / (2 * reach);
    const middle = new T.Vector3((left + right) / 2, high / 2, front);
    return {middle, eye: middle.clone().add(new T.Vector3(0, 0, away))};
}
