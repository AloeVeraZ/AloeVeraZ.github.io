// A 14-inch MacBook Pro in space black on the desk, as in the LinkedIn banner (output/linkedin-cad/build_banner.py),
// playing a slideshow: the awards, certificates and research first, then the classes, each slide from
// portfolio-data.json (its picture, title, dates and card summary), after its collection's own title slide.
import { portfolioData } from './portfolio-data.js';
import * as T from 'three';
import { mergeGeometries } from './vendor/utils/BufferGeometryUtils.js';

const W = .3126, DP = .2212, BASE = .0105, FEET = .0015;   // footprint and base thickness, in metres
const LH = .215, LT = .004, DW = .3016, DH = .196;          // lid, and the display's area in it
const SLIDE_MS = 7000, FADE_MS = 700;
const PX = [1280, Math.round(1280 * DH / DW)];
const SHOWN = ['awards-research', 'classes'];               // the collections, in this order

// A rounded slab lying flat, from y 0 up to h.
const rounded = (w, d, r) => {
    const shape = new T.Shape();
    shape.moveTo(-w / 2 + r, -d / 2);
    for (const [x, y, a] of [[w / 2 - r, -d / 2 + r, -Math.PI / 2], [w / 2 - r, d / 2 - r, 0], [-w / 2 + r, d / 2 - r, Math.PI / 2], [-w / 2 + r, -d / 2 + r, Math.PI]])
        shape.absarc(x, y, r, a, a + Math.PI / 2);
    return shape;
};
const slab = (w, d, h, r) => {
    const bevel = Math.min(.0013, h / 4);
    const shape = rounded(w - 2 * bevel, d - 2 * bevel, r - bevel);
    return new T.ExtrudeGeometry(shape, {depth: h - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 8})
        .translate(0, 0, bevel).rotateX(-Math.PI / 2);
};

// Rounded glass and key tops. ShapeGeometry's UVs are in metres, so normalize
// them before moving the panel. The same display still receives all touch hits.
const panel = (w, h, radius, segments = 4) => {
    const g = new T.ShapeGeometry(rounded(w, h, radius), segments);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, .5 + uv.getX(i) / w, .5 + uv.getY(i) / h);
    return g;
};
const flat = (w, d, r, x, y, z) => panel(w, d, r).rotateX(-Math.PI / 2).translate(x, y, z);
const batch = parts => mergeGeometries(parts.map(g => g.index ? g.toNonIndexed() : g));

// Words wrapped to a width, at most `lines` of them, the last cut with an ellipsis.
function wrap(g, text, width, lines) {
    const out = [];
    let line = '';
    for (const word of String(text || '').split(/\s+/).filter(Boolean)) {
        const next = line ? line + ' ' + word : word;
        if (g.measureText(next).width > width && line) { out.push(line); line = word; } else line = next;
    }
    if (line) out.push(line);
    if (out.length > lines) { out.length = Math.max(lines, 0); if (lines > 0) out[lines - 1] = out[lines - 1].replace(/\s*\S*$/, '') + '…'; }
    return out;
}

const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';
function drawSlide(g, slide, n, total) {
    const [w, h] = PX;
    g.textBaseline = 'top'; g.textAlign = 'left';
    if (slide.section) {
        g.fillStyle = '#1f1d2b'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#7c5cff'; g.fillRect(90, h / 2 - 60, 120, 8);
        g.fillStyle = '#ffffff'; g.font = `bold 68px ${FONT}`;
        const title = wrap(g, slide.title, w - 180, 2);
        title.forEach((line, i) => g.fillText(line, 90, h / 2 - 30 + i * 80));
        g.fillStyle = '#c9c4e0'; g.font = `30px ${FONT}`;
        wrap(g, slide.summary, w - 180, 3).forEach((line, i) => g.fillText(line, 90, h / 2 - 30 + title.length * 80 + 30 + i * 42));
    } else {
        g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#7c5cff'; g.fillRect(0, 0, w, 10);
        const left = 70, textW = slide.image ? 560 : w - 140;
        g.fillStyle = '#1f1d2b'; g.font = `bold 48px ${FONT}`;
        const title = wrap(g, slide.title, textW, 3);
        title.forEach((line, i) => g.fillText(line, left, 70 + i * 58));
        let y = 70 + title.length * 58 + 14;
        g.fillStyle = '#7c5cff'; g.font = `600 26px ${FONT}`; g.fillText(slide.period || '', left, y);
        y += 58;
        g.fillStyle = '#3d3a4b'; g.font = `27px ${FONT}`;
        wrap(g, slide.summary, textW, Math.floor((h - 90 - y) / 40)).forEach((line, i) => g.fillText(line, left, y + i * 40));
        if (slide.image) {
            // The picture whole in the right half, on a soft grey card.
            const bx = 680, by = 70, bw = w - bx - 60, bh = h - by - 90;
            g.fillStyle = '#f0eff4'; g.fillRect(bx, by, bw, bh);
            const s = Math.min(bw / slide.image.width, bh / slide.image.height), iw = slide.image.width * s, ih = slide.image.height * s;
            g.drawImage(slide.image, bx + (bw - iw) / 2, by + (bh - ih) / 2, iw, ih);
        }
    }
    g.fillStyle = '#9a97a8'; g.font = `22px ${FONT}`; g.textAlign = 'right';
    g.fillText(`${n + 1} / ${total}`, w - 40, h - 46); g.textAlign = 'left';
}

// `at` is the middle of its footprint on the desk; it faces +z turned by `yaw`. With `slides: false` it
// plays no show: its screen is left to whoever holds it (`userData.display`: the canvas, its texture, the mesh).
export function deskLaptop(scene, at, yaw = 0, {slides: show = true} = {}) {
    const laptop = new T.Group();
    laptop.position.copy(at); laptop.rotation.y = yaw;
    const alu = new T.MeshStandardMaterial({color: 0x494a50, metalness: .57, roughness: .53});
    const well = new T.MeshStandardMaterial({color: 0x050506, roughness: .7});
    const pad = new T.MeshStandardMaterial({color: 0x3e4046, metalness: .32, roughness: .62});
    const glass = new T.MeshStandardMaterial({color: 0x030304, roughness: .15, metalness: .2});
    const add = (geometry, material, parent = laptop) => { const m = new T.Mesh(geometry, material); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };

    // The base on its feet, the keyboard in its well, the trackpad.
    add(slab(W, DP, BASE, .012).translate(0, FEET, 0), alu);
    const dark = [];
    for (const fx of [-1, 1]) for (const fz of [-1, 1]) dark.push(new T.CylinderGeometry(.007, .006, FEET, 16).translate(fx * (W / 2 - .03), FEET / 2, fz * (DP / 2 - .025)));
    // The keyboard as on the MacBook Pro: a full-height function row (Escape, F1-F12 and Touch ID), the
    // US layout below it and the arrows as an inverted T, every key 18.6 mm apart, black keys with
    // their legends in white, a speaker grille either side and the trackpad in front.
    const top = FEET + BASE, U = .0186, GAP = .0028, back = -DP / 2 + .0125, left = -7.25 * U;
    const ROWS = [
        [[1.5, 'esc'], ...Array.from({length: 12}, (_, i) => [1, 'F' + (i + 1)]), [1, 'touch']],
        [[1, '~`'], ...'!1 @2 #3 $4 %5 ^6 &7 *8 (9 )0 _- +='.split(' ').map(k => [1, k]), [1.5, 'delete']],
        [[1.5, 'tab'], ...'QWERTYUIOP'.split('').map(k => [1, k]), [1, '{['], [1, '}]'], [1, '|\\']],
        [[1.75, 'caps lock'], ...'ASDFGHJKL'.split('').map(k => [1, k]), [1, ':;'], [1, '"\''], [1.75, 'return']],
        [[2.25, 'shift'], ...'ZXCVBNM'.split('').map(k => [1, k]), [1, '<,'], [1, '>.'], [1, '?/'], [2.25, 'shift ']],
        [[1, 'fn'], [1, 'control'], [1, 'option'], [1.25, 'command'], [5, ''], [1.25, 'command '], [1, 'option '], [3, 'arrows']]];
    const keys = [];
    ROWS.forEach((row, r) => {
        let x = left;
        const z = back + r * U;
        for (const [kw, legend] of row) {
            // The arrows as an inverted T, each half a key tall: up over down, left and right beside down.
            if (legend === 'arrows') {
                for (const [dx, dz, l] of [[.5, .75, '◀'], [1.5, .25, '▲'], [1.5, .75, '▼'], [2.5, .75, '▶']])
                    keys.push({x: x + dx * U, z: z + dz * U, w: U - GAP, d: U / 2 - GAP / 2, legend: l});
            } else keys.push({x: x + kw * U / 2, z: z + U / 2, w: kw * U - GAP, d: U - GAP, legend});
            x += kw * U;
        }
    });
    const kbW = 14.5 * U, kbD = 6 * U;
    dark.push(flat(kbW + .003, kbD + .003, .004, 0, top + .0001, back + kbD / 2),
        new T.CylinderGeometry(.003, .003, .268, 12).rotateZ(Math.PI / 2).translate(0, top, -DP / 2 + .004),
        flat(.137, .083, .005, 0, top + .0001, .173 - DP / 2),
        panel(.077, .0036, .0017).translate(0, top - .0028, DP / 2 + .00005));
    // Connector recesses on both sides of the unibody. The keyboard well, hinge,
    // rubber feet, ports and trackpad seam share a single draw call.
    for (const [side, z, width, height] of [[-1,-.085,.013,.003],[-1,-.066,.009,.003],[-1,-.051,.009,.003],
        [-1,-.025,.004,.004],[1,-.082,.015,.0045],[1,-.06,.009,.003],[1,-.028,.026,.002]])
        dark.push(panel(width, height, height * .48).rotateY(side * Math.PI / 2).translate(side * (W / 2 + .00004), top - .005, z));
    add(batch(dark), well);
    // The legends drawn on one picture of the whole keyboard, laid on the keys from above.
    const PXK = 2400, legends = Object.assign(document.createElement('canvas'), {width: PXK, height: Math.round(PXK * kbD / kbW)});
    const lg = legends.getContext('2d'), px = PXK / kbW;
    lg.fillStyle = '#0d0d0f'; lg.fillRect(0, 0, legends.width, legends.height);
    lg.fillStyle = '#e9e9ec'; lg.textBaseline = 'middle';
    const spotOf = k => [(k.x - left) * px, (k.z - back) * px, k.w * px, k.d * px];
    for (const k of keys) {
        const [cx, cz, w, d] = spotOf(k), l = k.legend.trim();
        if (!l) continue;
        if (l === 'touch') {   // Touch ID: a plain key in a thin ring
            lg.strokeStyle = '#66676b'; lg.lineWidth = 3; lg.beginPath(); lg.arc(cx, cz, d * .36, 0, Math.PI * 2); lg.stroke(); continue;
        }
        if (l.length === 1 || /^F\d+$/.test(l) || '◀▶▲▼'.includes(l)) {
            lg.textAlign = 'center'; lg.font = `${l.length === 1 && !'◀▶▲▼'.includes(l) ? 52 : 30}px ${FONT}`;
            const fn = /^F\d+$/.test(l);
            lg.fillText(l, cx, cz + (fn ? d * .26 : 0));
            if (fn) {
                lg.font = '39px system-ui';
                lg.fillText(['☼','☀','▥','⌕','♩','☾','◀◀','▶Ⅱ','▶▶','◁','◁)','◁))'][Number(l.slice(1)) - 1], cx, cz - d * .13);
            }
        } else if (l.length === 2) {   // a symbol over its digit or punctuation
            lg.textAlign = 'center'; lg.font = `36px ${FONT}`;
            lg.fillText(l[0], cx, cz - d * .2); lg.fillText(l[1], cx, cz + d * .2);
        } else {   // a word, small, in the corner it has on the real keys
            lg.font = `26px ${FONT}`;
            const right = ['delete', 'return', 'shift', 'command', 'option'].includes(l) && k.x > 0;
            lg.textAlign = right ? 'right' : 'left';
            const x = right ? cx + w / 2 - 14 : cx - w / 2 + 14;
            lg.fillText(l, x, cz + d * .28, w - 22);
            const symbol = {command: '⌘', option: '⌥', control: '⌃', fn: '◎'}[l];
            if (symbol) { lg.font = '42px system-ui'; lg.fillText(symbol, x, cz - d * .17); }
        }
    }
    const legendMap = new T.CanvasTexture(legends); legendMap.colorSpace = T.SRGBColorSpace; legendMap.anisotropy = 8;
    // Low-profile rounded caps, with the lip painted in the shared legend texture.
    const capGeometry = batch(keys.map(k => panel(k.w, k.d, .002, 1).rotateX(-Math.PI / 2).translate(k.x, top + .00085, k.z)));
    const pos = capGeometry.attributes.position, uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) { uv[i * 2] = (pos.getX(i) - left) / kbW; uv[i * 2 + 1] = 1 - (pos.getZ(i) - back) / kbD; }
    capGeometry.setAttribute('uv', new T.BufferAttribute(uv, 2));
    const caps = add(capGeometry, new T.MeshStandardMaterial({map: legendMap, roughness: .55}));
    caps.castShadow = false;
    // The speaker grilles: rows of fine holes either side of the keyboard.
    const holes = Object.assign(document.createElement('canvas'), {width: 64, height: 512}), hg = holes.getContext('2d');
    hg.fillStyle = '#494a50'; hg.fillRect(0, 0, 64, 512); hg.fillStyle = '#050506';
    for (let y = 4; y < 512; y += 8) for (let x = 4 + (y / 8 % 2) * 4; x < 64; x += 8) { hg.beginPath(); hg.arc(x, y, 1.6, 0, Math.PI * 2); hg.fill(); }
    const grille = new T.MeshStandardMaterial({map: new T.CanvasTexture(holes), metalness: .57, roughness: .53});
    grille.map.colorSpace = T.SRGBColorSpace; grille.map.anisotropy = 8;
    add(batch([-1, 1].map(side => flat(.014, kbD, .001, side * (kbW / 2 + .0105), top + .0001, back + kbD / 2))), grille).castShadow = false;
    add(flat(.1355, .0815, .0044, 0, top + .0002, .173 - DP / 2), pad).castShadow = false;

    // The lid, hinged at the back edge and leaning back 15° past upright, the display on its face.
    const hinge = new T.Group();
    hinge.position.set(0, top, -DP / 2 + .004); hinge.rotation.x = -T.MathUtils.degToRad(15);
    laptop.add(hinge);
    add(slab(W, LH, LT, .011).rotateX(Math.PI / 2).translate(0, LH / 2 + .001, -LT), alu, hinge);   // stood up behind its face at z 0
    add(panel(W - .0024, LH - .0024, .010).translate(0, LH / 2 + .001, .0002), glass, hinge).castShadow = false;
    const canvas = Object.assign(document.createElement('canvas'), {width: PX[0], height: PX[1]}), g = canvas.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, ...PX);
    const map = new T.CanvasTexture(canvas); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 8;
    const screen = new T.Mesh(panel(DW, DH, .006).translate(0, LH + .001 - .006 - DH / 2, .0004), new T.MeshBasicMaterial({map, toneMapped: false}));
    screen.frustumCulled = false;
    hinge.add(screen);
    // A flush camera cutout in the touch glass, with the lens just behind it.
    const pill = new T.Shape(), pw = .03, ph = .0074, pr = ph / 2;
    pill.absarc(-pw / 2 + pr, 0, pr, Math.PI / 2, Math.PI * 3 / 2); pill.absarc(pw / 2 - pr, 0, pr, -Math.PI / 2, Math.PI / 2);
    const island = new T.Mesh(new T.ShapeGeometry(pill, 12).translate(0, LH + .001 - .006 - .0062, .0006), new T.MeshBasicMaterial({color: 0x000000}));
    hinge.add(island);
    // Its camera, a dark lens toward its right end.
    hinge.add(new T.Mesh(new T.CircleGeometry(.0013, 20).translate(pw / 2 - pr - .0004, LH + .001 - .006 - .0062, .0007), new T.MeshBasicMaterial({color: 0x24304b})));
    // A little of the screen's light on the keys in front of it.
    if (show) { const spill = new T.PointLight(0xdcd8ff, .055, .5, 2); spill.position.set(0, .08, .06); hinge.add(spill); }
    scene.add(laptop);
    if (!show) {
        // Screen spill on the driver station without another garage light.
        alu.emissive.setHex(0x34343b);
        pad.emissive.setHex(0x28282e);
        caps.material.emissiveMap = legendMap;
        caps.material.emissive.setHex(0x989ba7);
        laptop.userData.display = {canvas, map, mesh: screen};
        return laptop;
    }

    // The slides once the data is in; a picture is drawn into its slide when it loads.
    const slides = [], cache = [];
    let current = 0, previous = 0, since = 0, held = false, drawn = -1;
    portfolioData().then(data => {
        since = performance.now();   // from the first slide, the awards' title
        for (const id of SHOWN) {
            const c = data.collections.find(x => x.id === id);
            if (!c) continue;
            slides.push({section: true, title: c.title, summary: c.summary});
            data.projects.filter(p => c.categories.includes(p.category) || p.additionalCategories?.some(a => c.categories.includes(a)))
                .sort((a, b) => a.collectionOrder - b.collectionOrder)
                .forEach(p => {
                    const slide = {title: p.title, period: p.period, summary: p.cardSummary || p.summary};
                    slides.push(slide);
                    if (!p.image) return;
                    const img = new Image();
                    img.onload = () => { slide.image = img; cache[slides.indexOf(slide)] = null; drawn = -1; };
                    img.src = '../' + p.image;
                });
        }
    }).catch(() => {});
    const card = i => {
        if (!cache[i]) {
            const c = Object.assign(document.createElement('canvas'), {width: PX[0], height: PX[1]});
            drawSlide(c.getContext('2d'), slides[i], i, slides.length); cache[i] = c;
        }
        return cache[i];
    };
    const go = k => { previous = current; current = (k + slides.length) % slides.length; since = performance.now(); };
    // Kept up by the renderer: the slide moves on every few seconds (not while it is held, looked at
    // close), the next fading in over the last.
    screen.onBeforeRender = () => {
        if (!slides.length) return;
        if (!held && performance.now() - since > SLIDE_MS) go(current + 1);
        const fade = Math.min(1, (performance.now() - since) / FADE_MS), at = current + fade;
        if (at === drawn) return;
        g.globalAlpha = 1; g.drawImage(card(previous), 0, 0);
        g.globalAlpha = fade; g.drawImage(card(current), 0, 0); g.globalAlpha = 1;
        map.needsUpdate = true; drawn = at;
    };
    // Worked from the room (trainui-room.js): a step back or on through the slides, the show held on the
    // one showing while it is looked at, and the screen, to frame it.
    laptop.userData.slides = {
        step: by => { if (slides.length) go(current + by); },
        hold: on => { if (on !== held) { held = on; if (!on) since = performance.now() - FADE_MS; } },
        screen
    };
    return laptop;
}
