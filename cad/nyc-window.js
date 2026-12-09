import * as T from 'three';
import { mergeGeometries } from './vendor/utils/BufferGeometryUtils.js';
import { WEATHER_AT } from './trainui-screen.js';

// The view from the room's window: from high up in Midtown, north over Central Park to Harlem and
// the Bronx, under the sky as it is now. The sun and moon stand where they stand over the city, the
// light follows them, and the weather is Open-Meteo's current reading for the place TrainUI's
// board reads (trainui-screen.js), refreshed as often.
const LAT = WEATHER_AT.lat, LON = WEATHER_AT.lon;
const WEATHER = `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&current=weather_code,cloud_cover,precipitation,is_day,wind_speed_10m&timezone=America%2FNew_York`;
const DRAW_MS = 4000, FETCH_MS = 10 * 60e3, RAD = Math.PI / 180;
// The sky and weather can be held for a preview from the console: `nycSky.at` (ms), `nycSky.weather`
// ({kind, cloud, precip, wind}) and `nycSky.clock` (ms, the falling rain's time), then `nycSky.redraw()`.
const nycSky = globalThis.nycSky ??= {draws: new Set(), redraw() { this.draws.forEach(d => d()); }};
const NEW_YORK = new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', hour: 'numeric', month: 'numeric', hourCycle: 'h23'});

// The sun's altitude and azimuth in degrees (azimuth from south, west positive), a low-precision
// almanac good to a fraction of a degree.
function sunAt(ms) {
    const d = ms / 864e5 - 10957.5, g = (357.529 + .98560028 * d) * RAD;
    const l = (280.459 + .98564736 * d + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * RAD, e = (23.439 - 3.6e-7 * d) * RAD;
    const dec = Math.asin(Math.sin(e) * Math.sin(l)), ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
    const ha = ((18.697374558 + 24.06570982441908 * d) * 15 + LON) * RAD - ra, phi = LAT * RAD;
    const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha));
    const az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));
    return {alt: alt / RAD, az: az / RAD};
}

const seeded = s => () => (s = s * 16807 % 2147483647) / 2147483647;
const rgb = c => [c >> 16 & 255, c >> 8 & 255, c & 255];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const css = (c, a = 1) => `rgba(${c.map(Math.round)},${a})`;
const grey = c => { const l = c[0] * .3 + c[1] * .59 + c[2] * .11; return [l * .97, l, l * 1.04]; };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// The sky by the sun's altitude: zenith, middle, horizon, the light it sends in and how strong.
const SKY = [
    [-18, 0x0b0c14, 0x1f1c2a, 0x3e3642, 0x9a7058, .45],
    [-9, 0x0b1230, 0x26295a, 0x6a3f62, 0x7a6aa8, .7],
    [-3, 0x1e2a58, 0x7a4474, 0xe47c58, 0xff7e58, 1.6],
    [3, 0x35508e, 0xb87a7c, 0xffb46e, 0xff9a5c, 2.2],
    [12, 0x4576bd, 0x8ab0dc, 0xdbe6ee, 0xffe2c0, 2.4],
    [40, 0x3a72c4, 0x7cb0e8, 0xcfe3f4, 0xfff2e4, 2.6]].map(([alt, ...rest]) => [alt, ...rest.slice(0, 4).map(rgb), rest[4]]);
function skyAt(alt) {
    let i = 0; while (i < SKY.length - 2 && alt > SKY[i + 1][0]) i++;
    const [a, b] = [SKY[i], SKY[i + 1]], t = smooth(a[0], b[0], alt);
    const [top, mid, low, light] = [1, 2, 3, 4].map(k => mix(a[k], b[k], t));
    return {top, mid, low, light, power: a[5] + (b[5] - a[5]) * t};
}

// WMO weather codes to what the view shows.
const kindOf = code => code >= 95 ? 'rain' : code >= 85 || code >= 71 && code <= 77 ? 'snow' : code >= 51 ? 'rain' : code >= 45 ? 'fog' : code >= 2 ? 'cloud' : 'clear';

const LEAVES = {winter: [[92, 80, 70], [112, 96, 84], [74, 66, 60]], spring: [[120, 160, 82], [150, 182, 100], [88, 130, 70]],
    summer: [[52, 96, 52], [72, 118, 60], [38, 74, 44]], autumn: [[176, 98, 42], [204, 152, 62], [140, 62, 40], [96, 104, 52]]};
const season = month => month >= 12 || month <= 3 ? 'winter' : month <= 5 ? 'spring' : month <= 9 ? 'summer' : 'autumn';

// Falling rain or snow, a tile scrolled down a transparent pane over the view.
function streaks(snow) {
    const c = Object.assign(document.createElement('canvas'), {width: 128, height: 256}), k = c.getContext('2d'), rand = seeded(snow ? 71 : 37);
    for (let i = 0; i < (snow ? 110 : 80); i++) {
        const x = rand() * 128, y = rand() * 256;
        for (const dy of [0, -256]) {
            if (snow) { k.fillStyle = `rgba(255,255,255,${.5 + rand() * .5})`; k.beginPath(); k.arc(x, y + dy, .8 + rand() * 1.6, 0, Math.PI * 2); k.fill(); }
            else { k.strokeStyle = `rgba(200,215,235,${.25 + rand() * .35})`; k.lineWidth = 1; k.beginPath(); k.moveTo(x, y + dy); k.lineTo(x - 3, y + dy + 18 + rand() * 16); k.stroke(); }
        }
    }
    const map = new T.CanvasTexture(c); map.wrapS = map.wrapT = T.RepeatWrapping; map.repeat.set(2, snow ? 2 : 3);
    return map;
}

// The city out of the window is a real one, in metres, as cad/blender/nyc-window.py builds it for
// the render: the room 120 m up in Midtown, the window looking north (−z) over Midtown's roofs and
// water tanks, Billionaires' Row, Central Park, the Upper West and East Sides, Harlem, the Bronx and
// the George Washington Bridge. It is its own scene, drawn with the room's camera but its own depth
// range into a picture the window's pane shows, and drawn again only when the view or the sky
// changes, so a still view costs nothing. Three (x, y, z) is Blender (x, −z, y).
const GROUND = -120, PARK_X = [-400, 400], PARK_N = [720, 4720], HUDSON = [-3000, -1900], EAST = [1900, 2500];
function plan() {
    const rand = seeded(7), uni = (a, b) => a + (b - a) * rand();
    const boxes = [], tanks = [], beacons = [];   // boxes: [x0, n0, x1, n1, top, bid, lit, kind], n north of the wall
    const zone = (x, n) => {
        const r = rand();
        if (x < HUDSON[0]) return 7600 < n && n < 9200 && rand() < .25 ? 90 + 60 * r : 8 + 18 * r;   // Fort Lee and the Palisades
        if (x > EAST[1]) return rand() > .04 ? 10 + 20 * r : 60 + 40 * r;                              // Queens
        if (n < PARK_N[0]) {                                                                        // Midtown, our block lower than the window
            const h = 35 + 70 * r ** 1.5 + 40 * (n / PARK_N[0]);
            if (n < 200) return Math.min(h, 85);
            return Math.abs(x) > 180 && rand() < .05 ? 150 + 60 * rand() : h;
        }
        if (n < PARK_N[1]) {                                                                        // the Upper West and East Sides
            const edge = PARK_X[0] - 250 < x && x < PARK_X[1] + 250;
            return rand() < (edge ? .12 : .06) ? 110 + 90 * rand() : edge ? 55 + 45 * r : 25 + 50 * r;
        }
        if (n < 7400) return rand() > .08 ? 16 + 30 * r : 55 + 30 * rand();                            // Harlem
        return rand() > .05 ? 12 + 26 * r : 50 + 45 * rand();                                         // the Bronx and the Heights
    };
    const open = (x, n) => PARK_X[0] - 20 < x && x < PARK_X[1] + 20 && PARK_N[0] - 20 < n && n < PARK_N[1] + 20
        || HUDSON[0] < x && x < HUDSON[1] || EAST[0] < x && x < EAST[1] || 7300 < n && n < 7420 && x > -300;
    const building = (x0, n0, x1, n1, h, kind) => {
        const bid = rand();
        kind ??= h > 120 && rand() < .55 ? 1 : rand() < .08 ? 2 : 0;
        const lit = kind === 1 ? uni(.15, .5) : uni(.1, .4);
        boxes.push([x0, n0, x1, n1, h, bid, lit, kind]);
        if (h > 110 && kind === 0 && rand() < .7) {   // tall pre-war towers step back as they rise
            const inset = Math.min(x1 - x0, n1 - n0) * .15, top = h * uni(1.08, 1.18);
            boxes.push([x0 + inset, n0 + inset, x1 - inset, n1 - inset, top, bid, lit, kind]);
            return top;
        }
        return h;
    };
    for (let sy = -80; sy <= 12500; sy += 80) {                       // a cross street every 80 m
        const scale = 1 + Math.max(0, sy - 1500) / 1200;               // far lots merge: they read as one (sooner than the render's)
        const half = Math.min(.95 * sy + 500, 6500);                   // as wide as the window shows
        for (let ax = Math.floor(-half / 250) * 250 - 250; ax < half; ax += 250) {   // an avenue every 250 m
            const [bx0, bx1, by0, by1] = [ax + 15, ax + 235, sy + 9, sy + 71];
            for (const row of [0, 1]) {
                const [ry0, ry1] = row ? [(by0 + by1) / 2, by1] : [by0, (by0 + by1) / 2];
                for (let x = bx0; x < bx1 - 8;) {
                    const w = Math.min(uni(14, 42) * scale, bx1 - x), cx = x + w / 2, cy = (ry0 + ry1) / 2;
                    if (cy > 12 && !open(cx, cy) && Math.abs(cx) < half) {
                        const h = zone(cx, cy), d = (ry1 - ry0) * uni(.8, 1), [n0, n1] = row ? [ry1 - d, ry1] : [ry0, ry0 + d];
                        const top = building(x + .5, n0, x + w - .5, n1, h);
                        if (cy < 1200 && h < 150 && rand() < .3) tanks.push([cx + uni(-w / 4, w / 4), cy, h]);
                        if (top > 140) beacons.push([cx, cy, top + 1]);
                    }
                    x += w;
                }
            }
        }
    }
    // Billionaires' Row on 57th Street: slender glass supertalls rising past the window.
    for (const [x, n, w, h] of [[-95, 560, 22, 330], [-330, 600, 30, 435], [240, 575, 26, 300], [520, 610, 34, 280]]) {
        building(x - w / 2, n - w / 2, x + w / 2, n + w / 2, h, 1);
        beacons.push([x, n, h + 2]);
    }
    // The George Washington Bridge far up the Hudson: towers and deck (kind 3, bare steel), its cables strung with lights.
    const GW = 9600, T1 = -2750, T2 = -2150, DECK = 65, necklace = [];
    for (const tx of [T1, T2]) {
        for (const dy of [-14, 14]) boxes.push([tx - 6, GW + dy - 3, tx + 6, GW + dy + 3, 184, 0, 0, 3]);
        boxes.push([tx - 5, GW - 14, tx + 5, GW + 14, 184, 0, 0, 3]);
    }
    boxes.push([HUDSON[0] - 300, GW - 18, HUDSON[1] + 250, GW + 18, DECK, 0, 0, 3]);
    for (const dy of [-14, 14]) for (const [xa, xb, span] of [[T1 - 500, T1, 'up'], [T1, T2, 'main'], [T2, T2 + 450, 'down']]) for (let s = 0; s <= 40; s++) {
        const t = s / 40, z = span === 'main' ? 184 - 115 * (1 - (2 * t - 1) ** 2) : DECK + (184 - DECK) * (span === 'up' ? t : 1 - t);
        necklace.push([xa + (xb - xa) * t, GW + dy, z]);
    }
    return {boxes, tanks, beacons, necklace};
}

// What every surface out there shares: the light on it from the sky and sun, and the haze it sinks
// into with distance (Blender's aerial perspective, 1 − e^(−d / far), toward the colour of the air).
const SHADE = `
    uniform vec3 amb, sunDir, sunCol, hazeCol;
    uniform float hazeFar, day, lights, glow;
    varying vec3 vPos, vN;
    float hash(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
    vec3 lit(vec3 base, vec3 n) { return base * (amb + sunCol * max(dot(n, sunDir), 0.)); }
    vec3 hazed(vec3 c) { return mix(c, hazeCol, 1. - exp(-distance(vPos, cameraPosition) / hazeFar)); }
    float band(float f, float a, float b) { return step(a, f) * step(f, b); }`;
const VERT = `
    attribute vec3 aInfo;
    varying vec3 vPos, vN, vInfo;
    void main() {
        mat4 m = modelMatrix;
        #ifdef USE_INSTANCING
            m = m * instanceMatrix;
        #endif
        vec4 w = m * vec4(position, 1.);
        vPos = w.xyz; vN = normal; vInfo = aInfo;
        gl_Position = projectionMatrix * viewMatrix * w;
    }`;
// The buildings, after build_city in nyc-window.py: punched windows in masonry or glazed curtain
// walls, a storey 3.2-3.9 m and a bay by the building, 10-50% of them lit, warm 2500-4500 K, a few
// TVs blue, street light washing up the lowest floors. A window too small to see is its average, so
// the far city glows instead of sparkling. Near enough to see into, a lit window shows one of 32 rooms
// rendered in Cycles (cad/blender/bake-windows.py, cad/textures/night-windows.jpg): flats behind the
// masonry, offices behind the glass, each window its own.
const BUILDING = SHADE + `
    uniform vec3 skyLow;
    uniform sampler2D rooms;
    uniform float roomsReady;
    varying vec3 vInfo;
    void main() {
        float bid = vInfo.x, lit_ = vInfo.y, glass = step(.5, vInfo.z) * step(vInfo.z, 1.5), steel = step(2.5, vInfo.z);
        vec3 n = normalize(vN);
        float roof = step(.5, n.y), u = abs(n.x) > .5 ? vPos.z : vPos.x;
        vec2 c = vec2(u / (bid * 1.8 + 2.2), (vPos.y + 1000.) / (fract(bid * 7.31) * .7 + 3.2)), i = floor(c), f = fract(c);
        float far = smoothstep(.3, .8, max(fwidth(c.x), fwidth(c.y)));
        float shape = mix(band(f.x, .2, .8) * band(f.y, .3, .86), band(f.x, .03, .97) * band(f.y, .08, .97), glass);
        float win = mix(shape, mix(.34, .84, glass), far) * (1. - roof) * (1. - steel);
        // A curtain wall's offices light in runs along a floor, not window by window.
        vec3 p = vec3(floor(i.x / mix(1., 6., glass)), i.y, floor(bid * 937.));
        float r = hash(p), r2 = hash(p + 17.1), r3 = hash(p + 41.7), share = lit_ * lights;
        float on = mix(step(r, share), share, far);
        vec3 lamp = mix(vec3(1., .5, .2), vec3(1., .8, .58), clamp(r2 * r2 + glass * .37, 0., 1.));
        vec3 emit = lamp * mix(r3 * r3 * 2.2 + .35, 1.1, far) + vec3(.25, .45, 1.6) * step(.96, r3) * (1. - far);
        // The room behind it, picked per window: the window's part of its cell (as shape has it) laid over the tile.
        vec2 lo = mix(vec2(.2, .3), vec2(.03, .08), glass), size = mix(vec2(.6, .56), vec2(.94, .89), glass);
        vec2 wuv = clamp((f - lo) / size, .015, .985), dc = vec2(8., 4.) * size;
        float tile = floor(hash(vec3(i, bid * 3.1)) * 16.), row = floor(tile / 8.) + 2. * glass;
        vec2 tuv = vec2((mod(tile, 8.) + wuv.x) / 8., (3. - row + wuv.y) / 4.);
        vec3 room = textureGrad(rooms, tuv, dFdx(c) / dc, dFdy(c) / dc).rgb * (r3 * 1.2 + .6) * 2.2;
        emit = mix(emit, room, roomsReady * (1. - far));
        emit = emit * on * win * glow + vec3(1., .45, .18) * .15 * exp(-(vPos.y + 120.) / 14.) * (1. - roof) * (1. - steel) * glow;
        float tone = fract(bid * 13.7) * .1 + .03;
        vec3 wall = mix(vec3(tone * 1.05, tone, tone * .95), vec3(.08, .08, .085), steel) * mix(1., 3.5, day);
        vec3 pane = vec3(.006, .008, .012) + skyLow * day * mix(.15, .5, glass);
        gl_FragColor = vec4(hazed(lit(mix(wall, pane, win), n) + emit), 1.);
    }`;
// The ground: the street grid lit (avenues every 250 m, streets every 80 m, traffic on the avenues),
// Central Park with its lamps, the Reservoir and the rivers.
const GROUND_FRAG = SHADE + `
    uniform vec3 park;
    float lane(float c, float step_, float half_) { return step(abs(fract(c / step_) - .5), half_ / step_); }
    void main() {
        float x = vPos.x, n = -vPos.z, far = smoothstep(.2, .6, fwidth(n / 80.));
        float ave = mix(lane(x + 125., 250., 13.), .104, far), st = mix(lane(n + 40., 80., 8.), .2, far), road = max(ave, st);
        float cars = ave * mix(step(.62, hash(vec3(floor(x / 6.), floor(n / 40.), 3.))), .3, far);
        vec3 base = vec3(.02, .02, .022) * mix(1., 4., day);
        vec3 emit = (vec3(1., .55, .25) * road * .3 + vec3(1.4, .2, .12) * cars * 1.2) * glow;
        if (PARK_X0 < x && x < PARK_X1 && PARK_N0 < n && n < PARK_N1) {
            float lamp = mix(step(.992, hash(vec3(floor(vPos.xz / 25.), 1.))), .008, far);
            base = park * (.7 + .6 * hash(vec3(floor(vPos.xz / 12.), 2.)));
            emit = vec3(1., .7, .38) * lamp * 6. * glow;
        }
        if (length((vec2(x, n) - vec2(-20., 2950.)) / vec2(360., 430.)) < 1. || HUDSON0 < x && x < HUDSON1
            || EAST0 < x && x < EAST1 && n < 7300. || x > -300. && 7300. < n && n < 7420.) { base = vec3(.002, .003, .004); emit = hazeCol * .4; }
        gl_FragColor = vec4(hazed(lit(base, vec3(0., 1., 0.)) + emit), 1.);
    }`.replace(/PARK_X0/g, `${PARK_X[0]}.`).replace(/PARK_X1/g, `${PARK_X[1]}.`).replace(/PARK_N0/g, `${PARK_N[0]}.`).replace(/PARK_N1/g, `${PARK_N[1]}.`)
    .replace(/HUDSON0/g, `${HUDSON[0]}.`).replace(/HUDSON1/g, `${HUDSON[1]}.`).replace(/EAST0/g, `${EAST[0]}.`).replace(/EAST1/g, `${EAST[1]}.`);
const TANK_FRAG = SHADE + `void main() { gl_FragColor = vec4(hazed(lit(vec3(.05, .035, .025) * mix(1., 3., day), normalize(vN))), 1.); }`;
// The sky round it all: the live sky drawn on a canvas (stars, sun, moon, clouds, weather), looked
// up by direction, 140° of azimuth to a third of the canvas and SKY_TOP° of altitude up its height,
// with the city's warm glow on the haze at the horizon.
// The same city baked in Cycles as it looks from inside the room (cad/blender/bake-city.py): a panorama of
// every way the window can be looked through, by night (textures/city-night.jpg) and by day (city-day.jpg),
// and where its buildings stand against the sky (city-mask.jpg), equirectangular over `az` (degrees east of
// north) and `alt`, seen from `eye` (the room's metres). Once all three are in (`ready`) the pane shows them
// instead of the live city, looked up by direction carried out to `reach` metres so a camera off the bake's
// eye sees the bulk of the city where it should; if any is missing the live city stays.
const CITY = {az: [-68, 64], alt: [-50, 34], eye: [0, .88, 1.1], reach: 600};
const SKY_TOP = 58;
const SKY_DOME = {
    vertexShader: 'varying vec3 dir; void main() { dir = position; gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + position, 1.); }',
    fragmentShader: `
        uniform sampler2D sky; uniform vec3 horizonGlow;
        varying vec3 dir;
        void main() {
            vec3 d = normalize(dir);
            float alt = degrees(asin(d.y)), az = degrees(atan(d.x, -d.z));
            vec3 c = texture2D(sky, vec2((1.5 + az / 140.) / 3., clamp(alt / ${SKY_TOP}., .002, .998))).rgb;
            gl_FragColor = vec4(c + horizonGlow * exp(-max(alt, 0.) / 5.), 0.);   // alpha 0: sky (the pane's sky life goes only here)
        }`};

// The pane in the window shows that picture where it falls on the screen, with rain or snow on two
// sheets, one close and one out over the street, moving across it as the eye moves.
// Under the weather, the sky is never still (`skyLife`, by the clock, in degrees of azimuth and altitude):
// at night stars twinkle, a meteor streaks across every so often, a satellite creeps over, and planes go
// by on their red and green lights and white strobe; by day the planes are specks drawing contrails and
// flocks of birds cross, flapping. The weather lies over it all: cloud, fog, rain and snow take it out
// (`life`), and the falling rain or snow is drawn over it.
const PANE = `
    uniform sampler2D city, fall, sky, night, day, mask;
    uniform vec4 vp;
    uniform vec3 horizonGlow, fogCol;
    uniform vec2 size, centre, fallShift[2];
    uniform float fallAlpha, fallScale, time, dayness, life, ready, lights, dull, fogged, hazeFar;
    varying vec3 at;
    float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
    float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0., 1.)); }
    float spot(float d, float r) { return smoothstep(r, 0., d); }
    // The patch of sky the window shows from the desk (azimuth, altitude): everything crosses it.
    const vec2 VIEW = vec2(-11., 5.);
    vec3 skyLife(vec2 p, float px) {
        vec3 c = vec3(0.);
        float night = (1. - dayness) * life, day = dayness * life;
        if (night > .01) {
            // Twinkling: a star in some cells of a 0.7° grid, each at its own pace.
            vec2 cell = floor(p / .7), s = vec2(h2(cell + 3.1), h2(cell + 7.7));
            float r = h2(cell);
            if (r > .8) c += vec3(.85, .9, 1.) * night * spot(length(p / .7 - cell - s) * .7 / px, 1.3) * (.5 + .5 * sin(time * (1.2 + r * 4.) + r * 60.)) * (r - .8) * 3.;
            // Meteors: in two staggered rhythms, most turns one streaks down across part of the sky in under a second.
            for (int i = 0; i < 2; i++) {
                float P = 9. + float(i) * 5.3, T = time + float(i) * 3.7, k = floor(T / P), e = (T - k * P) / .8;
                if (e < 1. && h1(k + float(i) * 17.) > .3) {
                    vec2 from = vec2(VIEW.x - 7. + 14. * h1(k * 1.3 + float(i)), 7. + 4. * h1(k * 2.7)), way = normalize(vec2(h1(k * 3.1) > .5 ? 1. : -1., -.3 - .5 * h1(k * 5.3)));
                    vec2 head = from + way * e * 7., tail = head - way * (1. + 3. * e);
                    float along = clamp(dot(p - tail, way) / distance(head, tail), 0., 1.);
                    c += vec3(1., .95, .85) * night * spot(seg(p, head, tail) / px, 2.6) * along * along * (1. - e) * 2.5;
                }
            }
            // A satellite, steady and faint, over most turns of 45 s.
            float k = floor(time / 45.);
            if (h1(k * 9.1) > .35) c += vec3(.9) * night * .7 * spot(length(p - mix(vec2(VIEW.x - 10., 3. + 7. * h1(k * 4.4)), vec2(VIEW.x + 10., 3. + 7. * h1(k * 6.6)), fract(time / 45.))) / px, 2.4);
        }
        // Two planes, always on their way somewhere, each turn on its own line and height.
        for (int i = 0; i < 2; i++) {
            float P = 42. + float(i) * 19., T = time + float(i) * 13., k = floor(T / P), e = fract(T / P), side = h1(k * 2.1 + float(i)) > .5 ? 1. : -1.;
            vec2 a = vec2(VIEW.x - 11. * side, 2. + 8. * h1(k * 7.3 + float(i))), b = vec2(VIEW.x + 11. * side, a.y + (h1(k * 1.9) - .5) * 2.), s = mix(a, b, e), way = normalize(b - a), wing = vec2(-way.y, way.x) * .2;
            c += night * (vec3(1.6, .2, .12) * spot(length(p - s - wing) / px, 3.2) + vec3(.25, 1.6, .45) * spot(length(p - s + wing) / px, 3.2)
                + vec3(2.4) * step(fract(time * .85 + float(i) * .37), .06) * spot(length(p - s) / px, 4.5));
            float behind = clamp(dot(s - p, way) / 5., 0., 1.);
            c += day * vec3(.55) * spot(seg(p, s - way * .3, s - way * 5.) / px, 2.5 + behind * 3.) * (1. - behind);   // the contrail, spreading and fading
            c -= day * .5 * spot(length(p - s) / px, 3.);
        }
        // A flock of birds over most turns of 28 s, flapping out of step.
        if (day > .01) {
            float k = floor(time / 28.), e = fract(time / 28.), side = h1(k * 8.8) > .5 ? 1. : -1.;
            if (h1(k * 3.3) > .25) {
                vec2 lead = vec2(VIEW.x + mix(-10., 10., e) * side, 2. + 6. * h1(k * 5.5) + sin(time * .5) * .6);
                for (int j = 0; j < 8; j++) {
                    float f = float(j), row = floor((f + 1.) / 2.), up = mod(f, 2.) * 2. - 1.;
                    vec2 b = lead + vec2(-side * row * .55, up * row * .32 + h1(f + k) * .2);
                    float flap = sin(time * 8. + f * 1.9) * .1, w = .22;
                    float d = min(seg(p, b, b + vec2(-w, w * .4 + flap)), seg(p, b, b + vec2(w, w * .4 + flap)));
                    c -= day * .6 * spot(d / px, 2.2);
                }
            }
        }
        return c;
    }
    vec2 onPlane(vec3 dir, float d) {
        vec2 p = at.xy + dir.xy * (d / -dir.z) - centre;
        return p / (size * (2. + d) / 2.) * vec2(1. / 3., 1.) + .5;
    }
    void main() {
        vec3 dir = normalize(at - cameraPosition);
        if (dir.z > -.01) dir.z = -.01;
        vec2 p = vec2(degrees(atan(dir.x, -dir.z)), degrees(asin(dir.y)));
        // The live city's picture, or once the plates are in, the sky alone (the plates go over it below).
        vec4 seen = ready > .5 ? vec4(texture2D(sky, vec2((1.5 + p.x / 140.) / 3., clamp(p.y / ${SKY_TOP}., .002, .998))).rgb + horizonGlow * exp(-max(p.y, 0.) / 5.), 0.)
            : texture2D(city, (gl_FragCoord.xy - vp.xy) / vp.zw);
        vec3 c = seen.rgb;
        if (seen.a < 1. && life > .01 && p.y > 0.) c = max(c + skyLife(p, max(length(fwidth(p)), 1e-4) ) * (1. - seen.a), 0.);
        vec4 a = vec4(0.), b = vec4(0.);
        if (fallAlpha > 0.) {
            a = texture2D(fall, onPlane(dir, 3.) * vec2(3., 1.) * fallScale * 1.6 + fallShift[0]);
            b = texture2D(fall, onPlane(dir, .25) * vec2(3., 1.) * fallScale + fallShift[1]);
        }
        if (ready < .5) { c = mix(c, a.rgb, a.a * fallAlpha * .6); c = mix(c, b.rgb, b.a * fallAlpha); }
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        if (ready > .5) {
            // The plates, already as Cycles' camera saw them (so after the tone mapping), over the sky.
            vec3 o = cameraPosition - vec3(${CITY.eye.join(', ')});
            float k = dot(o, dir);
            vec3 d = normalize(o + dir * (sqrt(k * k - dot(o, o) + ${CITY.reach}. * ${CITY.reach}.) - k));
            vec2 uv = (vec2(degrees(atan(d.x, -d.z)), degrees(asin(d.y))) - vec2(${CITY.az[0]}., ${CITY.alt[0]}.)) / vec2(${CITY.az[1] - CITY.az[0]}., ${CITY.alt[1] - CITY.alt[0]}.);
            float m = texture2D(mask, uv).r * step(uv.y, 1.);
            vec3 town = mix(texture2D(night, uv).rgb * (.55 + .45 * lights), texture2D(day, uv).rgb * (1. - dull * .35), dayness);
            // Fog and falling weather swallow the far city: how far by how low it lies (the street 121 m down).
            float far = min(121. / max(sin(radians(-p.y)), .04), 3000.);
            town = mix(town, fogCol, fogged * (1. - exp(-far / hazeFar)));
            gl_FragColor.rgb = mix(gl_FragColor.rgb, town, m);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, a.rgb, a.a * fallAlpha * .6); gl_FragColor.rgb = mix(gl_FragColor.rgb, b.rgb, b.a * fallAlpha);
        }
        #include <colorspace_fragment>
    }`;

// The window: W is the opening in the room's back wall (centre x, y, width, height); its pane stands
// W.out behind the wall's face, at the outer face of the wall and its brick.
export function nycWindow(scene, add, W) {
    const CW = 600, CH = Math.round(SKY_TOP / 140 * CW);   // the sky's canvas, as many pixels to a degree each way
    const canvas = Object.assign(document.createElement('canvas'), {width: CW * 3, height: CH}), k = canvas.getContext('2d');
    const skyMap = new T.CanvasTexture(canvas); skyMap.colorSpace = T.SRGBColorSpace; skyMap.wrapS = T.RepeatWrapping;
    const rain = streaks(false), snow = streaks(true);

    // The city's scene, its materials sharing the light and the air.
    const city = new T.Scene(), linear = () => new T.Color(), shared = {amb: {value: linear()}, sunDir: {value: new T.Vector3(0, 1, 0)}, sunCol: {value: linear()},
        hazeCol: {value: linear()}, hazeFar: {value: 5500}, day: {value: 0}, lights: {value: .65}, glow: {value: 1}};
    const material = (fragmentShader, more = {}) => new T.ShaderMaterial({uniforms: {...shared, ...more}, vertexShader: VERT, fragmentShader});
    const {boxes, tanks, beacons, necklace} = plan();
    const unit = new T.BoxGeometry(1, 1, 1).translate(0, .5, 0);
    unit.setIndex(Array.from(unit.index.array).filter((_, i) => i < 18 || i >= 24));   // no floor: nobody sees under a building
    const roomsReady = {value: 0}, rooms = new T.TextureLoader().load('textures/night-windows.jpg', () => { roomsReady.value = 1; version++; });
    rooms.colorSpace = T.SRGBColorSpace; rooms.anisotropy = 4;
    const blocks = new T.InstancedMesh(unit, material(BUILDING, {skyLow: {value: linear()}, rooms: {value: rooms}, roomsReady}), boxes.length);
    const info = new Float32Array(boxes.length * 3), m = new T.Matrix4();
    boxes.forEach(([x0, n0, x1, n1, top, bid, lit, kind], i) => {
        blocks.setMatrixAt(i, m.makeScale(x1 - x0, top, n1 - n0).setPosition((x0 + x1) / 2, GROUND, -(n0 + n1) / 2));
        info.set([bid, lit, kind], i * 3);
    });
    unit.setAttribute('aInfo', new T.InstancedBufferAttribute(info, 3));
    const flat = new T.PlaneGeometry(24000, 18000).rotateX(-Math.PI / 2).translate(0, GROUND, -7000);
    flat.setAttribute('aInfo', new T.Float32BufferAttribute(new Float32Array(flat.attributes.position.count * 3), 3));
    const ground = new T.Mesh(flat, material(GROUND_FRAG, {park: {value: linear()}}));
    // Water tanks on the nearer roofs: a barrel, a conical lid and four legs.
    const parts = [new T.CylinderGeometry(1, 1, 4.5, 12).translate(0, 5.25, 0), new T.ConeGeometry(1.05, 1.6, 12).translate(0, 8.3, 0),
        ...[0, 1, 2, 3].map(a => new T.CylinderGeometry(.06, .06, 3, 5).translate(Math.cos(a * Math.PI / 2) * .7, 1.5, Math.sin(a * Math.PI / 2) * .7))];
    const tankShape = mergeGeometries(parts.map(g => g.toNonIndexed()));
    tankShape.setAttribute('aInfo', new T.Float32BufferAttribute(new Float32Array(tankShape.attributes.position.count * 3), 3));
    const towers = new T.InstancedMesh(tankShape, material(TANK_FRAG), tanks.length), rnd = seeded(11);
    tanks.forEach(([x, n, h], i) => { const r = 2.2 + rnd(); towers.setMatrixAt(i, m.makeScale(r, 1, r).setPosition(x, GROUND + h, -n)); });
    // Red aviation beacons on the tall ones and the bridge's necklace: points a few pixels wide however far.
    const points = (list, colour, size) => new T.Points(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(list.flatMap(([x, n, h]) => [x, GROUND + h, -n]), 3)),
        new T.PointsMaterial({color: colour, size, sizeAttenuation: false}));
    const dome = new T.Mesh(new T.SphereGeometry(15000, 48, 24), new T.ShaderMaterial({...SKY_DOME, side: T.BackSide, depthWrite: false,
        uniforms: {sky: {value: skyMap}, horizonGlow: {value: linear()}}}));
    dome.renderOrder = -1;
    const red = points(beacons, new T.Color(3, .25, .15), 2.4), lace = points(necklace, new T.Color(2.2, 1.9, 1.5), 1.6);
    city.add(dome, ground, blocks, towers, red, lace);
    // The baked plates: all three in, the live city stops being drawn; any missing, it stays.
    let loaded = 0;
    const ready = {value: 0}, plate = name => {
        const map = new T.TextureLoader().load(`textures/${name}.jpg`, () => { ready.value = +(++loaded === 3); });
        map.colorSpace = name === 'city-mask' ? T.NoColorSpace : T.SRGBColorSpace; map.anisotropy = 4;
        // Mirrored past their edges: a view close in at the glass looks further down and round than the plates
        // reach (as far as 60 degrees each way), and there sees more city, not their edge pixels smeared.
        // Above their top is sky (the mask's `step` in the pane), never mirrored buildings.
        map.wrapS = map.wrapT = T.MirroredRepeatWrapping;
        return map;
    };
    const cityNight = plate('city-night'), cityDay = plate('city-day'), cityMask = plate('city-mask');
    cityMask.format = T.RedFormat;   // one byte a pixel: only its coverage is read
    for (const o of city.children) o.frustumCulled = false;   // the instanced boxes span the whole city: one bounds test would only cost

    const shader = new T.ShaderMaterial({
        uniforms: {city: {value: null}, vp: {value: new T.Vector4()}, sky: {value: skyMap}, horizonGlow: {value: new T.Color()}, night: {value: cityNight}, day: {value: cityDay}, mask: {value: cityMask}, ready,
            lights: {value: 1}, dull: {value: 0}, fogged: {value: 0}, hazeFar: {value: 5500}, fogCol: {value: new T.Color()}, fall: {value: rain}, size: {value: new T.Vector2(W.width, W.height)}, centre: {value: new T.Vector2(W.x, W.y)},
            fallShift: {value: [new T.Vector2(), new T.Vector2()]}, fallAlpha: {value: 0}, fallScale: {value: 1}, time: {value: 0}, dayness: {value: 0}, life: {value: 1}},
        vertexShader: 'varying vec3 at; void main() { vec4 w = modelMatrix * vec4(position, 1.); at = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: PANE});
    // At the wall's outer face, the opening's own size: any line of sight through the reveal ends on it.
    const pane = add(new T.PlaneGeometry(W.width + .002, W.height + .002), shader, W.x, W.y, -W.out);
    pane.castShadow = pane.receiveShadow = false;
    const glow = new T.PointLight(0xff9a5c, 2.2, 3, 1.4);
    glow.position.set(W.x, W.y - .05, .35); scene.add(glow);

    // Each renderer (the viewer's, the camera prop's lens) keeps its own picture of the city, drawn
    // over only the opening's rectangle, and only when the view, the screen or the sky has changed.
    const views = new WeakMap(), eye = new T.PerspectiveCamera(), port = new T.Vector4(), corner = new T.Vector3();
    eye.matrixAutoUpdate = eye.matrixWorldAutoUpdate = false;
    let version = 0;
    function drawCity(renderer, camera) {
        renderer.getCurrentViewport(port);
        let view = views.get(renderer);
        if (!view) views.set(renderer, view = {rt: new T.WebGLRenderTarget(1, 1, {type: T.HalfFloatType}), key: ''});
        if (view.rt.width !== port.z || view.rt.height !== port.w) view.rt.setSize(port.z, port.w);
        shader.uniforms.city.value = view.rt.texture; shader.uniforms.vp.value.copy(port);
        const key = [...camera.matrixWorld.elements, ...camera.projectionMatrix.elements, port.z, port.w, version].join();
        if (key === view.key) return;
        view.key = key;
        // The opening and the pane's edges on the screen.
        let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity], behind = false;
        for (const z of [0, -W.out]) for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
            corner.set(W.x + sx * W.width / 2, W.y + sy * W.height / 2, z).applyMatrix4(camera.matrixWorldInverse);
            if (corner.z > -1e-3) behind = true;
            corner.applyMatrix4(camera.projectionMatrix);
            x0 = Math.min(x0, corner.x); x1 = Math.max(x1, corner.x); y0 = Math.min(y0, corner.y); y1 = Math.max(y1, corner.y);
        }
        if (behind) [x0, y0, x1, y1] = [-1, -1, 1, 1];   // round behind the eye: draw it all
        const px = (v, size) => Math.round((Math.min(1, Math.max(-1, v)) + 1) / 2 * size);
        const [a, b, c, d] = [px(x0, port.z), px(y0, port.w), px(x1, port.z), px(y1, port.w)];
        if (c <= a || d <= b) return;
        view.rt.scissor.set(Math.max(0, a - 2), Math.max(0, b - 2), c - a + 4, d - b + 4); view.rt.scissorTest = true;
        eye.copy(camera); eye.near = 1; eye.far = 2e4; eye.updateProjectionMatrix();
        eye.matrixWorld.copy(camera.matrixWorld); eye.matrixWorldInverse.copy(camera.matrixWorldInverse);
        const target = renderer.getRenderTarget(), xr = renderer.xr.enabled, shadows = renderer.shadowMap.autoUpdate, count = renderer.info.autoReset;
        renderer.xr.enabled = false; renderer.shadowMap.autoUpdate = false; renderer.info.autoReset = false;
        renderer.setRenderTarget(view.rt); renderer.render(city, eye);
        renderer.setRenderTarget(target); renderer.xr.enabled = xr; renderer.shadowMap.autoUpdate = shadows; renderer.info.autoReset = count;
    }

    let reading = {kind: 'clear', cloud: 20, precip: 0, wind: 8};
    function fetchWeather() {
        fetch(WEATHER, {credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000)})
            .then(r => r.ok ? r.json() : Promise.reject(r.status))
            .then(({current: c}) => { reading = {kind: kindOf(c.weather_code), cloud: c.cloud_cover ?? 20, precip: c.precipitation ?? 0, wind: c.wind_speed_10m ?? 8}; draw(); })
            .catch(() => {}); // keep the last reading, or the clear default
    }

    const rand = seeded(1859), HY = CH;
    const stars = Array.from({length: 900}, () => [(rand() * 3 - 1) * CW, rand() * HY * .8, rand()]);
    const clouds = Array.from({length: 60}, () => ({x: (rand() * 3 - 1) * CW, y: HY * (.25 + rand() * .7), w: 50 + rand() * 120, puffs: Array.from({length: 6}, () => [rand() - .5, rand() - .5, .4 + rand() * .6])}));
    const toLinear = (c, out) => out.setRGB(...c.map(v => v / 255), T.SRGBColorSpace);

    function draw() {
        const ms = nycSky.at ?? Date.now(), weather = nycSky.weather ?? reading;
        k.setTransform(1, 0, 0, 1, CW, 0); k.clearRect(-CW, 0, 3 * CW, CH);
        const when = Object.fromEntries(NEW_YORK.formatToParts(ms).map(p => [p.type, +p.value]));
        const sun = sunAt(ms), sky = skyAt(sun.alt), day = smooth(-10, 6, sun.alt), {kind, cloud} = weather;
        // How grey the weather turns everything: a little haze when clear, flat grey in rain or snow.
        const dull = kind === 'clear' ? cloud / 500 : kind === 'cloud' ? cloud / 160 : .85;
        const dim = c => mix(c, mix(grey(c), [0, 0, 0], .15), dull);
        const top = dim(sky.top), mid = dim(sky.mid), low = dim(sky.low);
        const amb = dim(mix([26, 30, 50], mix(sky.light, [255, 255, 255], .35), day));

        const g = k.createLinearGradient(0, 0, 0, HY);
        g.addColorStop(0, css(top)); g.addColorStop(.55, css(mid)); g.addColorStop(1, css(low));
        k.fillStyle = g; k.fillRect(-CW, 0, 3 * CW, CH);
        const night = (1 - day) * (1 - dull);
        for (const [x, y, b] of stars) if (night > .05) { k.fillStyle = `rgba(230,235,255,${night * (.2 + b * .5)})`; k.fillRect(x, y, b > .93 ? 2 : 1, b > .93 ? 2 : 1); }

        // The window faces north: west to the left, east to the right, so the sun itself shows only
        // low in summer; at sunrise and sunset its glow lights the side of the sky it is on.
        const place = ({alt, az}) => [CW * (.5 + ((az + 360) % 360 - 180) / 140), HY * (1 - alt / SKY_TOP)];
        const [sx] = place(sun), edge = Math.min(CW * 1.1, Math.max(-CW * .1, sx)), dawn = smooth(-12, -2, sun.alt) * (1 - smooth(4, 16, sun.alt)) * (1 - dull * .8);
        if (dawn > .01) {
            const side = k.createRadialGradient(edge, HY, 0, edge, HY, CW * .9);
            side.addColorStop(0, css(sky.light, .7 * dawn)); side.addColorStop(1, css(sky.light, 0));
            k.fillStyle = side; k.fillRect(-CW, 0, 3 * CW, HY);
        }
        if (sun.alt > -3) {
            const [x, y] = place(sun), warm = mix([255, 150, 80], [255, 250, 235], smooth(0, 20, sun.alt)), a = 1 - dull * .92;
            const halo = k.createRadialGradient(x, y, 4, x, y, 70);
            halo.addColorStop(0, css(warm, .8 * a)); halo.addColorStop(1, css(warm, 0));
            k.fillStyle = halo; k.fillRect(x - 70, y - 70, 140, 140);
            k.fillStyle = css(warm, a); k.beginPath(); k.arc(x, y, 6, 0, Math.PI * 2); k.fill();
        }
        // shortcut: the moon is placed as the sun was a phase's worth of a day earlier, ignoring its own declination; use a lunar ephemeris if it must be exact.
        const phase = ((ms - 947182440000) / 864e5 / 29.530588 % 1 + 1) % 1, moon = sunAt(ms - phase * 864e5);
        if (moon.alt > -2 && day < .8 && phase > .03 && phase < .97) {
            const [x, y] = place(moon), r = 5, a = (1 - day) * (1 - dull * .85);
            k.save(); k.beginPath(); k.arc(x, y, r, 0, Math.PI * 2); k.clip();
            k.fillStyle = `rgba(236,234,222,${a})`; k.fillRect(x - r, y - r, 2 * r, 2 * r);
            k.fillStyle = css(mix(top, mid, y / HY)); k.beginPath(); k.arc(x + (phase < .5 ? -4 * r * phase : 4 * r * (1 - phase)), y, r, 0, Math.PI * 2); k.fill();
            k.restore();
        }

        // Clouds, as many as the cover, drifting with the wind; lit warm near sunrise and sunset, and
        // from below by the city at night.
        const glowTint = smooth(-6, 0, sun.alt) * (1 - smooth(4, 14, sun.alt));
        const puff = mix(mix(mix([72, 64, 78], [246, 246, 250], day), sky.low, glowTint * .55), mix([110, 114, 122], [40, 42, 50], 1 - day), dull * .8);
        const drift = ms / 1000 * (weather.wind + 2) * .004;
        for (const c of clouds.slice(0, Math.round(cloud / 100 * clouds.length))) {
            const x = ((c.x + CW + drift) % (3 * CW) + 3 * CW) % (3 * CW) - CW; // round the sky, which wraps
            for (const wrap of [0, 3 * CW]) for (const [dx, dy, s] of c.puffs) {
                k.fillStyle = css(puff, .25 + .3 * s); k.beginPath();
                k.ellipse(x - wrap + dx * c.w, c.y + dy * 10, c.w * .35 * s * (1 + cloud / 50), c.w * .09 * s, 0, 0, Math.PI * 2); k.fill(); // spread into a deck when overcast
            }
        }
        // Weather thickens toward the horizon.
        const fogged = kind === 'fog' ? .78 : kind === 'snow' ? .5 : kind === 'rain' ? .35 : dull * .2;
        const fogColour = mix(low, amb, .3), haze = k.createLinearGradient(0, 0, 0, HY);
        haze.addColorStop(0, css(fogColour, fogged * .5)); haze.addColorStop(1, css(fogColour, fogged));
        k.fillStyle = haze; k.fillRect(-CW, 0, 3 * CW, CH);
        skyMap.needsUpdate = true;

        // The city's light and air. At dusk its windows come on, fewer late at night; fog swallows the far city first.
        const u = shared;
        u.lights.value = (1 - smooth(-6, 4, sun.alt)) * (when.hour >= 1 && when.hour < 5 ? .45 : 1) + .03;
        u.day.value = day; u.glow.value = 1 - day * .85;
        toLinear(amb, u.amb.value).multiplyScalar(.6);
        const alt = sun.alt * RAD, az = sun.az * RAD;
        u.sunDir.value.set(-Math.sin(az) * Math.cos(alt), Math.sin(alt), Math.cos(az) * Math.cos(alt));
        toLinear(sky.light, u.sunCol.value).multiplyScalar(sky.power * .5 * smooth(-2, 5, sun.alt) * (1 - dull * .8));
        // The city's own glow on the haze at night, orange-grey as the render has it.
        const cityGlow = new T.Color(.07, .05, .045).multiplyScalar((1 - day) * (1 - fogged * .5));
        dome.material.uniforms.horizonGlow.value.copy(cityGlow);
        toLinear(fogged > .3 ? fogColour : low, u.hazeCol.value).lerp(cityGlow, .5 * (1 - day));
        u.hazeFar.value = 5500 * (1 - fogged * .92) * (1 - dull * .3);
        toLinear(low, blocks.material.uniforms.skyLow.value);
        const leaves = LEAVES[season(when.month)];
        toLinear(kind === 'snow' ? [200, 204, 212] : mix(leaves[0], [0, 0, 0], .4), ground.material.uniforms.park.value).multiplyScalar(.15 + .85 * day);
        version++;

        // The light through the window, its colour and strength from the sky and the weather.
        glow.color.setRGB(...dim(sky.light).map(v => v / 255), T.SRGBColorSpace);
        glow.intensity = sky.power * (1 - dull * .45);
        const s = shader.uniforms;
        s.fall.value = kind === 'snow' ? snow : rain; s.fallScale.value = kind === 'snow' ? 1 : 1.4;
        s.fallAlpha.value = kind === 'snow' ? .85 : kind === 'rain' ? .35 + Math.min(weather.precip, 4) * .12 : 0;
        // The sky's life shows through as much as the weather leaves of the sky.
        s.dayness.value = day; s.life.value = (1 - fogged) * (1 - dull * .5);
        // The plates' share: windows fewer late at night, fog and weather over the far city, the city's glow on the haze.
        s.lights.value = when.hour >= 1 && when.hour < 5 ? .45 : 1;
        s.dull.value = dull; s.fogged.value = fogged; s.hazeFar.value = u.hazeFar.value;
        toLinear(fogColour, s.fogCol.value); s.horizonGlow.value.copy(cityGlow);
    }

    let drawnAt = -Infinity, fetchedAt = -Infinity;
    function tick(renderer, _, camera) {
        const t = nycSky.clock ?? performance.now(), u = shader.uniforms;
        if (t - fetchedAt > FETCH_MS) { fetchedAt = t; fetchWeather(); }
        if (t - drawnAt > DRAW_MS) { drawnAt = t; draw(); }
        // The near sheet falls faster across the window than the far one, as it would.
        const snowing = u.fall.value === snow, s = t / 1000;
        u.time.value = s % 3600;
        u.fallShift.value[0].set(snowing ? Math.sin(s / 1.9) * .04 : 0, s * (snowing ? .05 : .9) % 1);
        u.fallShift.value[1].set(snowing ? Math.sin(s / 1.4) * .03 : 0, s * (snowing ? .14 : 1.9) % 1);
        if (renderer && !ready.value) drawCity(renderer, camera);
    }
    nycSky.draws.add(draw);
    nycSky.pane = shader.uniforms;   // the sky life's clock, day and weather, to read from the console
    nycSky.city = {boxes: boxes.length, tanks: tanks.length, beacons: beacons.length};
    // Kept up by the renderer itself, in whichever viewer draws the room, and only while it does.
    pane.onBeforeRender = tick; pane.frustumCulled = false; // off screen too, so the light in the room keeps time
    tick();
}
