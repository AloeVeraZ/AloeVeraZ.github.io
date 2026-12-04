/* The eye, in full: High FX's other backdrop.

   Two quick presses on the effects slider's High stop go between it and the stars (the
   slider code in portfolio.js). It is the same dithered eye as Medium's
   (iris.js), with all that High can spend on it. It arrives by building itself over five
   seconds from the bones out, as a machine would draw it, then has light pour into its iris
   (portfolio.js draws that) and starts out at the viewer as it wakes; it leaves by dying.

   It is a ball, and it moves by turning. The iris lies on the ball and narrows as it comes
   round to the edge, the veins go round with it, its light and the window it reflects stay
   where they are, and the lids go a little way with it. It looks about for itself, and
   blinks. Pressed twice on the eye, it turns to follow the
   cursor for ten seconds and then goes back to looking about.

   It is two passes on the graphics card. The first draws the eye one dither cell at a
   time on a very small picture: moving fibres, waves going out from the pupil, veins
   that light up, sparks going round it, an aura that flows. The second lays that on the
   screen in characters that never hold still, its colours pulled apart, light bleeding from it and
   shafts coming off the pupil, and tears it now and then. Not fetched until someone asks,
   and leaving it hands everything back. The glass in front is the page's own and frosts
   and bends this as it does the stars. */
(function () {
    'use strict';

    const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
    const smooth = (low, high, value) => {
        const t = clamp((value - low) / (high - low), 0, 1);
        return t * t * (3 - 2 * t);
    };
    const FOLLOW_MS = 10000;
    const DOUBLE_PRESS_MS = 450;
    const SETTLE_MS = 900;
    // How long it takes to build itself out of the dark, and how long, once it is whole,
    // light pours into its iris before it starts out at the viewer and wakes.
    const BIRTH_S = 5;
    const GATHER_MS = 600;
    // How long it goes wild for once it wakes.
    const FRENZY_S = .5;
    // How far the ball can turn, in radians: a long way to the sides, less up and down.
    const MOST_YAW = .72, MOST_PITCH = .3;
    const turnFor = (offset, most) => clamp(Math.asin(clamp(offset, -1, 1)), -most, most);
    // Asleep until the page is pressed (portfolio.js calls rouse): the lids shut and the whole
    // of it dim. Roused, the lids come up heavily, with a flutter, on a plain ball with nothing
    // in it; the skin draws back off it and it is just a circle; and from that it builds itself
    // as it always has, and wakes.
    const ROUSE_MS = 2000;
    const lift = age => age < 150 ? 0 : age < 420 ? .3 * smooth(150, 420, age) : age < 540 ? .3 - .18 * smooth(420, 540, age) : .12 + .88 * smooth(540, 980, age);

    const QUAD = `#version 300 es
        void main() {
            vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
            gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
        }`;

    const EYE = `#version 300 es
        precision highp float;
        uniform vec2 uGrid, uEye, uLookAt, uLid;
        uniform vec3 uSize;
        uniform mat3 uTurn;
        uniform float uBall, uCap, uIris, uTime, uOpen, uPupil, uShock, uTall, uFollow, uBirth, uBlank, uSkin, uSleep;
        out vec4 outColor;
        const float TAU = 6.2831853;
        const vec3 LIGHT = vec3(0.26, -0.34, 0.9);
        float hash(vec2 p) {
            p = fract(p * vec2(123.34, 456.21));
            p += dot(p, p + 45.32);
            return fract(p.x * p.y);
        }
        float noise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
        }
        float fbm(vec2 p) {
            float a = 0.5, s = 0.0;
            for (int i = 0; i < 4; i++) {
                s += a * noise(p);
                p = p * 2.03 + 17.1;
                a *= 0.5;
            }
            return s;
        }
        void main() {
            vec2 cell = vec2(floor(gl_FragCoord.x), uGrid.y - 1.0 - floor(gl_FragCoord.y));
            // Fast asleep, none of it: the beam where it lies is drawn over it (LETTERS).
            if (uSleep > 0.999) {
                outColor = vec4(0.0);
                return;
            }
            vec2 r = cell / uGrid;
            float x = cell.x, y = cell.y;
            // The lids go a little way with the ball, as lids do.
            float u = clamp((x - uEye.x - uLid.x) / uSize.x, -1.0, 1.0);
            float edge = pow(1.0 - u * u, 1.08);
            float middle = uEye.y + uLid.y;
            float born = uBirth;
            // Being born, over five seconds, from the bones out, like a drawing of the body taken
            // apart in layers, done by a machine: first a wire skeleton of it, a globe drawn line
            // by line with its measurements marked; then its pieces come in from where they were
            // laid out round it, catching the light along their cut edges as they move, and lock
            // together; veins grow over the white from its rim; the iris winds in; the skin
            // closes over it from the edges into lids; and the seams close and it is one thing.
            float wireIn = smoothstep(0.0, 0.2, born), wireOut = 1.0 - smoothstep(0.78, 0.96, born);
            float sealed = smoothstep(0.86, 0.99, born);
            float veinsIn = smoothstep(0.4, 0.68, born);
            float irisIn = smoothstep(0.55, 0.84, born);
            // Asleep and as it first opens the skin is already there (uSkin), and what opens is
            // a plain ball with nothing in it yet (uBlank); both are gone before it builds.
            float skinIn = max(smoothstep(0.66, 0.92, born), uSkin);
            float spin = (1.0 - smoothstep(0.1, 0.9, born)) * 3.0;
            // Until the skin closes over it there are no lids: the whole of it shows.
            float opening = mix(2.6, edge, skinIn);
            float top = middle - uOpen * uSize.y * opening, foot = middle + uOpen * uSize.z * opening;
            float lidTop = middle - uOpen * uSize.y * edge, lidFoot = middle + uOpen * uSize.z * edge;
            float dim = mix(0.24 + 0.76 * smoothstep(0.14, 0.68, r.x), 0.46, uTall) * (0.3 + 0.7 * smoothstep(0.05, 0.17, r.y));
            float warm = smoothstep(0.25, 0.95, r.x) * smoothstep(0.8, 0.1, r.y);
            float cool = smoothstep(0.7, 0.1, r.x) * smoothstep(0.3, 1.0, r.y);
            vec3 tint = vec3(206.0 + warm * 49.0 - cool * 90.0, 190.0 - warm * 70.0 - cool * 20.0, 255.0 - warm * 14.0) / 255.0;
            vec3 color = tint;
            const vec3 WIRE = vec3(0.5, 0.95, 1.0);
            float tone;
            vec2 toEye = cell - uEye;
            // Laid out in pieces: ten wedges round its middle, each set out from it along its own
            // line and brought in at its own time.
            float wedgeAt = (atan(toEye.y, toEye.x) / TAU + 0.5) * 10.0;
            float wedge = floor(wedgeAt);
            float due = 0.18 + 0.3 * hash(vec2(wedge, 7.0));
            float apart = (1.0 - smoothstep(due, due + 0.16, born)) * (1.0 - uBlank);
            float mid = (wedge + 0.5) / 10.0 * TAU - TAU * 0.5;
            vec2 outward = vec2(cos(mid), sin(mid));
            vec2 placed = toEye - outward * apart * uBall * 0.5;
            bool gap = apart > 0.0 && dot(placed, outward) < 0.0;
            float seamAt = min(fract(wedgeAt), 1.0 - fract(wedgeAt)) * TAU / 10.0 * length(toEye);
            float seam = (1.0 - sealed) * smoothstep(1.6, 0.4, seamAt) * (1.0 - uBlank);
            float moving = apart * (1.0 - apart) * 4.0;
            toEye = placed;
            float ringAt = length(toEye) / (uIris * 0.1), angle = atan(toEye.y, toEye.x);
            vec2 fromBall = toEye / uBall;
            float rr = length(fromBall);
            if (y > top && y < foot) {
                // The ball. Where this cell lands on it is n, and p is the part of the ball
                // that has turned to face it, so everything painted by p goes round with it.
                vec2 flat2 = toEye / uBall;
                float reach = dot(flat2, flat2);
                if (gap) tone = 0.0;
                else if (reach < 1.0) {
                    vec3 n = vec3(flat2, sqrt(1.0 - reach));
                    vec3 p = uTurn * n;
                    p.xy = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * p.xy;
                    float away = acos(clamp(p.z, -1.0, 1.0));
                    float k = away / uCap;
                    angle = atan(p.y, p.x);
                    ringAt = k * 10.0;
                    float light = max(0.0, dot(n, LIGHT));
                    // The white, round under its light, with veins in it that flare and fade.
                    tone = 0.05 + 0.6 * pow(light, 1.5);
                    float rn = fbm(p.xy / (1.0 + max(p.z, -0.6)) * 13.0);
                    // Growing in from the rim, a bright tip on each as it goes.
                    float reachOf = mix(2.6, 0.75, veinsIn);
                    float vein = pow(1.0 - abs(rn * 2.0 - 1.0), 18.0) * smoothstep(0.75, 1.9, k) * smoothstep(reachOf - 0.12, reachOf, k) * step(0.001, veinsIn);
                    float tip = pow(1.0 - abs(rn * 2.0 - 1.0), 14.0) * exp(-pow((k - reachOf) / 0.07, 2.0)) * veinsIn * (1.0 - veinsIn) * 4.0;
                    float flare = 0.4 + 0.6 * pow(0.5 + 0.5 * sin(uTime * 1.3 + rn * 22.0), 3.0);
                    if (vein * flare > 0.12) {
                        tone = max(tone, vein * flare * 1.4);
                        color = mix(color, vec3(1.0, 0.36, 0.72), 0.85);
                    }
                    if (tip > 0.2) {
                        tone = max(tone, tip);
                        color = mix(color, vec3(1.0, 0.85, 0.95), 0.8);
                    }
                    // Faint lines round it, like a globe's, that wrap as it turns.
                    float lat = smoothstep(0.92, 1.0, abs(fract(away * 5.2 - uTime * 0.03) - 0.5) * 2.0);
                    float lon = smoothstep(0.95, 1.0, abs(fract(angle / TAU * 16.0) - 0.5) * 2.0);
                    if (k > 1.04) tone += (0.1 * lat + 0.07 * lon) * (0.3 + light);
                    if (k < 1.0) {
                        float pupil = 0.36 + uPupil + (1.0 - irisIn) * 0.45;
                        float irisKey = (1.0 - k) * 0.85 + fract(angle / TAU + 0.5) * 0.15;
                        float irisHere = smoothstep(irisKey - 0.06, irisKey, irisIn * 1.1) * step(0.001, irisIn);
                        float fibre = 0.5 + 0.5 * sin(angle * 34.0 + sin(angle * 9.0 + uTime * 0.3) * 1.6 + uTime * 0.25);
                        float fine = 0.5 + 0.5 * sin(angle * 71.0 - uTime * 0.7);
                        tone = 0.2 + 0.62 * fibre * smoothstep(pupil - 0.06, 0.7, k) * smoothstep(1.0, 0.78, k);
                        tone += 0.24 * exp(-pow((k - 0.48) / 0.07, 2.0)) + 0.12 * fine * smoothstep(1.0, 0.6, k);
                        // Waves going out from the pupil.
                        tone += 0.55 * exp(-pow((k - fract(uTime * 0.17) * 1.25) / 0.045, 2.0));
                        tone += 0.3 * exp(-pow((k - fract(uTime * 0.17 + 0.5) * 1.25) / 0.03, 2.0));
                        tone *= smoothstep(1.0, 0.9, k) * 0.9 + 0.1;
                        color = mix(vec3(1.0, 0.5 + k * 0.24, 0.84), vec3(0.74, 0.5, 1.0), smoothstep(0.42, 0.7, k));
                        color = mix(color, vec3(0.55, 0.58, 1.0), 0.42 * (0.5 + 0.5 * sin(angle * 3.0 + uTime * 0.8)) * smoothstep(0.5, 0.92, k));
                        // Pressed twice, it flushes a deeper violet, never another colour.
                        color = mix(color, vec3(0.78, 0.36, 1.0), uFollow * 0.6);
                        tone += uFollow * 0.1;
                        if (k < pupil) tone = 0.0;
                        else tone = max(tone, 0.14 * smoothstep(pupil * 1.3, pupil, k));
                        tone *= 0.42 + 0.72 * light;
                        tone = mix(0.05 + 0.6 * pow(light, 1.5), tone, irisHere);
                        color = mix(tint, color, irisHere);
                    }
                    // Light caught round the edge of the ball, where it turns away.
                    float rim = pow(1.0 - n.z, 2.6);
                    tone += rim * 0.6;
                    color = mix(color, vec3(0.62, 0.42, 1.0), min(1.0, rim * 1.4));
                    // The window it reflects stays with the room, and only slides a little
                    // as the bulge of the eye comes round under it.
                    vec2 glint = (toEye - (uLookAt - uEye) * 0.28) / uIris;
                    if (born > 0.9 && (length(glint - vec2(0.3, -0.34)) < 0.09 || length(glint + vec2(0.24, -0.3)) < 0.035)) {
                        tone = 1.0;
                        color = vec3(1.0);
                    }
                    // Before the skin, the flesh of it: darker, redder, scanned in lines.
                    float bare = (1.0 - skinIn) * (1.0 - uBlank);
                    tone *= 1.0 - 0.45 * bare * (0.5 + 0.5 * step(0.5, fract(y * 0.5)));
                    color = mix(color, vec3(0.86, 0.34, 0.5), 0.5 * bare * (1.0 - irisIn));
                    // The wire skeleton, drawn in line by line, globe lines and the marks of its
                    // measure: the iris and the pupil ringed, a cross through its middle.
                    float lines = 16.0 * wireIn;
                    float wireLon = step(fract(angle / TAU + 0.5) * 16.0, lines) * smoothstep(0.9, 1.0, abs(fract(angle / TAU * 16.0) - 0.5) * 2.0);
                    float wireLat = step(away / 3.1416 * 9.0, lines) * smoothstep(0.88, 1.0, abs(fract(away * 2.9) - 0.5) * 2.0);
                    float marks = 0.0;
                    if (abs(length(toEye) - uIris) < 0.7 || abs(length(toEye) - uIris * (0.36 + uPupil)) < 0.6) marks = step(0.5, fract(atan(toEye.y, toEye.x) * 12.0));
                    if ((abs(toEye.x) < 0.6 || abs(toEye.y) < 0.6) && length(toEye) < uBall) marks = max(marks, step(0.45, fract(length(toEye) * 0.25)));
                    float wire = max(max(wireLon, wireLat) * wireIn, marks * wireIn * 0.8) * wireOut;
                    // The plain ball it opens on is held down: all white, it filled the screen with light.
                    tone = max(tone * mix(0.15 + 0.85 * smoothstep(0.12, 0.5, born), 0.42, uBlank), wire * 0.95);
                    color = mix(color, WIRE, wire * 0.85);
                    // A piece on its way in shows its cut edges lit, and the seams stay open
                    // till the end.
                    float cut = moving * (smoothstep(1.4, 0.3, seamAt) + smoothstep(0.9, 1.0, rr));
                    tone = max(tone * (1.0 - seam * 0.85), cut * 0.9);
                    color = mix(color, WIRE, min(1.0, cut));
                    // And as it closes, a ring of light runs in over it and it is one.
                    float fuse = exp(-pow((rr - (1.15 - sealed * 1.3)) / 0.07, 2.0)) * sealed * (1.0 - sealed) * 4.0;
                    tone += fuse * 0.85;
                    color = mix(color, vec3(0.9, 0.97, 1.0), min(1.0, fuse));
                } else tone = 0.025;
                // The shadows the lids throw on it.
                float under = (y - top) / (uGrid.y * 0.07);
                if (under < 1.0) tone *= 0.15 + 0.85 * under;
                float above = (foot - y) / (uGrid.y * 0.03);
                if (above < 1.0) tone *= 0.5 + 0.5 * above;
            } else {
                // The skin round it, lit by an aura that flows.
                float crease = middle - (uSize.y + uGrid.y * 0.085) * pow(edge, 0.8);
                float fold = middle + (uSize.z + uGrid.y * 0.07) * pow(edge, 0.8);
                tone = 0.05 + 0.2 * exp(-pow((y - top) / (uGrid.y * 0.16), 2.0)) + 0.16 * exp(-pow((y - foot) / (uGrid.y * 0.1), 2.0));
                // Asleep it is all but black: only the shut lids' line, the crease and the fold.
                tone *= 1.0 - uSleep;
                tone += 0.46 * exp(-pow((y - crease) / (uGrid.y * 0.009 + 0.9), 2.0)) * min(1.0, edge * 2.6);
                tone += 0.24 * exp(-pow((y - fold) / (uGrid.y * 0.007 + 0.8), 2.0)) * min(1.0, edge * 2.6);
                float flow = fbm(cell * 0.016 + vec2(uTime * 0.05, -uTime * 0.035) + fbm(cell * 0.01 - uTime * 0.03) * 2.4);
                tone += 0.34 * smoothstep(0.42, 0.78, flow) * (1.0 - uSleep);
                color = mix(color, vec3(0.5, 0.42, 1.0), smoothstep(0.42, 0.72, flow) * 0.6);
                float toLid = min(abs(y - top), abs(y - foot));
                if (edge > 0.02 && toLid < 1.3) tone = abs(y - top) < 1.3 ? 0.92 : 0.6;
                // The skin comes in from the edges of the screen.
                float fromEdge = max(abs(r.x - 0.5) * 2.0, abs(r.y - 0.5) * 2.0);
                tone *= smoothstep(1.0 - skinIn * 1.15, 1.0 - skinIn * 1.15 + 0.12, fromEdge) * skinIn;
            }
            // Before the skin, where the lids will be, drawn in wire.
            if (wireOut > 0.0 && edge > 0.02 && (abs(y - lidTop) < 0.7 || abs(y - lidFoot) < 0.7) && step(0.5, fract(x * 0.2)) > 0.0) {
                tone = max(tone, 0.7 * wireIn * wireOut * (1.0 - skinIn * 0.6));
                color = mix(color, WIRE, 0.85);
            }
            // Sparks going round it, ring by ring: on the ball they ride it as it turns.
            float ring = floor(ringAt);
            if (ring > 10.0 && born > 0.7) {
                float way = mod(ring, 2.0) * 2.0 - 1.0;
                float count = 16.0 + ring * 2.0;
                float at = floor((angle / TAU + 0.5 + uTime * way * (0.012 + 0.03 * hash(vec2(ring, 3.0)))) * count);
                float life = hash(vec2(ring, at));
                if (life > 0.9 && fract(ringAt) < 0.34) {
                    tone = max(tone, 0.55 + 0.45 * sin(uTime * 3.0 + life * 40.0));
                    color = mix(color, vec3(1.0), 0.6);
                }
            }
            // A press sends a ring out from it across everything.
            if (uShock >= 0.0) {
                float wave = exp(-pow((length(cell - uLookAt) / uGrid.x - uShock * 1.5) / 0.018, 2.0)) * (1.0 - uShock);
                tone += wave * 1.3;
                color = mix(color, vec3(1.0, 0.78, 0.96), min(1.0, wave * 2.0));
            }
            // How bright each cell is, whole, for the screen to choose its character by
            // (alpha), and its light as the dither used to give it on average, for the bloom
            // and the shafts (colour).
            float level = clamp(tone * (0.35 + 0.65 * dim), 0.0, 1.0);
            // Asleep, nothing of it shows: the beam where it lies is drawn over it (LETTERS).
            float faint = 1.0 - uSleep;
            outColor = vec4(color * (0.38 + 0.62 * dim) * faint * level, level * faint);
        }`;

    // The eye, in characters: the only thing on the screen that shows it. The screen is cut
    // into character cells; each reads the brightest of the eye under it and is drawn in the
    // character that inks its cell about as much, in the eye's own colours, its colours
    // pulled apart and torn now and then. They never hold still: every cell ticks at its own
    // pace and now and then steps to the character either side, a band of them scrambles as
    // it sweeps across now and then, and while the eye builds itself, is struck or tears,
    // they roll through any character at all. Drawn on a picture of its own, for the light
    // to come off (SCREEN).
    const LETTERS = `#version 300 es
        precision highp float;
        uniform sampler2D uScene, uGlyphs;
        uniform vec2 uRes;
        uniform vec3 uGlyph;
        uniform float uTime, uGlitch, uScramble;
        out vec4 outColor;
        float hash(vec2 p) {
            p = fract(p * vec2(123.34, 456.21));
            p += dot(p, p + 45.32);
            return fract(p.x * p.y);
        }
        // One character of the strip (portfolio.js, portfolioGlyphs), at a pixel of its cell.
        float glyph(float index, vec2 inCell) {
            inCell = clamp(inCell, vec2(0.5), uGlyph.xy - 0.5);
            return textureLod(uGlyphs, vec2((index * uGlyph.x + inCell.x) / (uGlyph.x * uGlyph.z), inCell.y / uGlyph.y), 0.0).a;
        }
        vec4 eyeAt(vec2 onPage) {
            return textureLod(uScene, vec2(onPage.x, uRes.y - onPage.y) / uRes, 0.0);
        }
        // Asleep, where the eye lies: a beam of light that stops short of the screen's edges,
        // the dark closing in round it, its middle pulsing and glints running along it now and
        // then, singly or a few together, each its own way and speed; the whole of it breathing.
        // In characters far smaller than the eye's, packed close (uRestGlyphs), so many of them
        // make up one sharp line. Measured in the eye's cells: uEye where it lies, uRest how
        // many cells make a hundredth of the screen's longer side and how far the beam reaches
        // each way; uPx how many pixels make a cell, uSleepNow how far asleep it is.
        uniform vec2 uRest, uEye;
        uniform vec3 uPointer, uStrain;
        uniform float uPx, uSleepNow;
        uniform sampler2D uRestGlyphs;
        uniform vec3 uRestGlyph;
        float restScramble;
        // How much happens: High strains harder, with more light and more going on round it.
        const float TREMBLE = 0.9, BULGE = 7.5, RAYS = 0.22, RAYS_AT_REST = 0.1, RAY_LENGTH = 14.0, COUNTER = 0.35, SLAM = 1.8;
        const int GLINTS = 6;
        const bool SPARKS = true;
        // How it lies, cell by cell: how bright (alpha) and in what colour.
        vec4 rest(vec2 cell, float time) {
            restScramble = 0.0;
            vec2 d = cell - uEye;
            float v = uRest.x;
            // Trying to get out (uStrain, from strainAt in the script): x how hard it strains,
            // y where along it, z the flash as it is slammed shut. Medium and High do the same,
            // High harder and with more going on (the constants at the head of this shader).
            // It trembles, harder the harder it strains.
            float strain = uStrain.x;
            d.y -= strain * (0.5 + 0.5 * sin(time * 53.0)) * sin(time * 37.0 + d.x * 0.4) * TREMBLE;
            if (abs(d.y) > 22.0) return vec4(0.0);
            // Its length breathing in and out.
            float reach = uRest.y * (0.92 + 0.12 * sin(time * 0.55) + 0.05 * sin(time * 1.37 + 1.0));
            float u = d.x / reach;
            if (abs(u) >= 1.0) return vec4(0.0);
            float taper = pow(1.0 - u * u, 0.9);
            // Waves running along it, and every few seconds a pulse out from the middle both ways.
            float wave = 0.5 + 0.5 * sin(u * 11.0 - time * 2.4) * sin(u * 4.3 + time * 0.9);
            // At High a second set of waves runs the other way through the first.
            wave = mix(wave, 0.5 + 0.5 * sin(u * 17.0 + time * 3.1), COUNTER);
            float pulseAt = fract(time / 3.4) * 1.3;
            float pulse = exp(-pow((abs(u) - pulseAt) / 0.045, 2.0)) * (1.0 - pulseAt / 1.3);
            // Where a pointer is near, it opens a little toward it and sends ripples out from it.
            float near = uPointer.z * exp(-abs(uPointer.y - uEye.y) / (30.0 * v));
            float toward = near * exp(-pow((cell.x - uPointer.x) / (reach * 0.16), 2.0));
            float rippleAt = fract(time * 0.9);
            float ripple = near * exp(-pow((abs(cell.x - uPointer.x) - rippleAt * reach * 0.4) / (1.5 * v), 2.0)) * (1.0 - rippleAt);
            float heart = 0.0, glint = 0.0;
            {
                // The middle, pulsing.
                float p = fract(time / 3.6);
                float beat = p < 0.16 ? mix(0.12, 0.9, smoothstep(0.0, 0.16, p))
                    : p < 0.3 ? mix(0.9, 0.34, smoothstep(0.16, 0.3, p))
                    : p < 0.42 ? mix(0.34, 0.66, smoothstep(0.3, 0.42, p))
                    : p < 0.7 ? mix(0.66, 0.2, smoothstep(0.42, 0.7, p))
                    : mix(0.2, 0.12, smoothstep(0.7, 1.0, p));
                heart = beat * exp(-pow(u / 0.12, 2.0));
                // Glints running along it, singly or a few together, each its own way and speed.
                float along = reach * 0.82;
                for (int i = 0; i < GLINTS; i++) {
                    float slot = float(i);
                    float every = 1.7 + 0.9 * slot;
                    float at = time / every + hash(vec2(slot, 1.7));
                    float n = floor(at);
                    float h1 = hash(vec2(n, slot * 7.0 + 1.0)), h2 = hash(vec2(n, slot * 7.0 + 2.0)), h3 = hash(vec2(n, slot * 7.0 + 3.0));
                    float h4 = hash(vec2(n, slot * 7.0 + 4.0)), h5 = hash(vec2(n, slot * 7.0 + 5.0));
                    if (h1 < 0.3) continue;
                    float lasts = min(0.95, (0.8 + 1.5 * h2) / every);
                    float t = fract(at) / lasts;
                    if (t >= 1.0) continue;
                    float from = (h4 * 2.0 - 1.0) * along * 0.55;
                    float to = clamp(from + (h3 < 0.5 ? -1.0 : 1.0) * along * (0.45 + 0.7 * h5), -along, along);
                    float eased = 1.0 - pow(1.0 - t, 2.2);
                    float shine = (0.45 + 0.5 * h2) * (t < 0.3 ? t / 0.3 : t < 0.65 ? mix(1.0, 0.8, (t - 0.3) / 0.35) : 0.8 * (1.0 - t) / 0.35);
                    glint += shine * exp(-pow((d.x - mix(from, to, eased)) / (4.5 * v * (0.5 + h5) * mix(0.4, 1.0, eased)), 2.0));
                }
            }
            // How far open it is here, in cells either side of its middle: a hair, swelling
            // where the waves, the pulse, the pointer and the light in it push it open.
            // Trying to get out: the whole of it strains a little wider, and around one place
            // it bulges open, as far as it can before it is forced shut.
            float at = (u - uStrain.y) * reach;
            float bulge = strain * strain * exp(-pow((u - uStrain.y) / 0.22, 2.0)) * BULGE;
            float open = (0.55 + 0.45 * wave + 1.4 * pulse + 2.4 * toward + 1.3 * ripple + 1.6 * heart + 1.1 * glint + 1.4 * strain * TREMBLE + 2.0 * uStrain.z) * taper + bulge * taper;
            float across = abs(d.y) / max(open, 0.05);
            vec3 tint = mix(vec3(0.74, 0.55, 1.0), vec3(1.0, 0.62, 0.92), 0.5 + 0.5 * sin(u * 3.0 + time * 0.45));
            tint = mix(tint, vec3(0.6, 0.62, 1.0), (0.5 + 0.5 * sin(-u * 2.1 + time * 0.31 + 2.0)) * 0.6);
            // Light forcing its way out of it while it strains: rays straight up and down.
            float column = floor(cell.x / 2.0);
            float rayAt = hash(vec2(column, floor(time * 6.0)));
            float ray = 0.0;
            // At High a few always flicker out of it, even at rest.
            float pressing = max(strain, RAYS_AT_REST);
            if (pressing > 0.08 && rayAt > 1.0 - pressing * RAYS && abs(u) < 0.85) {
                float reachOut = (3.0 + RAY_LENGTH * hash(vec2(column, 3.1))) * pressing;
                float past = abs(d.y) - open;
                if (past > 0.0 && past < reachOut) ray = (1.0 - past / reachOut) * pressing;
            }
            if (ray > 0.0 && across >= 1.0) {
                restScramble = 0.7;
                return vec4(vec3(1.0, 0.94, 1.0), ray);
            }
            // At High, sparks of it drifting up and down off it.
            if (SPARKS && across >= 1.0 && abs(u) < 0.9) {
                float lane = floor(cell.x / 1.5);
                float which = hash(vec2(lane, 9.7));
                if (which > 0.72) {
                    float rise = fract(time * (0.25 + 0.5 * hash(vec2(lane, 2.3))) + which * 7.0);
                    float height = open + rise * (6.0 + 8.0 * which);
                    if (abs(abs(d.y) - height) < 0.7 && (d.y < 0.0) == (which > 0.86)) {
                        restScramble = 0.5;
                        return vec4(mix(vec3(1.0), tint, rise), (1.0 - rise) * 0.55 * taper);
                    }
                }
            }
            // Round it, the faint haze the old line had, as a dust of the lightest characters.
            if (across >= 1.0) return vec4(mix(tint, vec3(0.42, 0.25, 0.9), 0.5), 0.07 * taper * exp(-(abs(d.y) - open) / (1.5 + 1.5 * v)));
            float core = 1.0 - across * across;
            float bright = core * (0.8 + 0.3 * wave + 0.8 * pulse + 0.6 * toward + 0.8 * ripple + heart + glint + 1.2 * strain + SLAM * uStrain.z) * (0.35 + 0.65 * taper);
            // Violet at its edges, drifting through lilac, pink and blue-violet along it, and
            // white peering out where it is open and brightest.
            vec3 color = mix(tint, vec3(1.0), smoothstep(0.2, 0.75, core * taper * (0.7 + 0.3 * wave) + pulse + 0.5 * toward + glint + 0.5 * heart));
            // Its characters scramble where a wave front or a ripple passes.
            // Where it bulges open, a glimpse of what is inside: the iris, pink to violet, round
            // a pupil that is dark.
            if (bulge > 1.2) {
                float inside = length(vec2(at, d.y * 1.6)) / bulge;
                if (inside < 0.38) bright *= 0.05 + inside;
                else if (inside < 0.95) {
                    color = mix(vec3(1.0, 0.5, 0.86), vec3(0.62, 0.42, 1.0), smoothstep(0.38, 0.95, inside));
                    bright = max(bright, 0.55 + 0.4 * sin(atan(d.y, at) * 17.0 + time * 4.0));
                }
            }
            restScramble = clamp(1.5 * pulse + ripple + 0.4 * toward + 0.6 * glint + 0.55 * strain + uStrain.z, 0.0, 0.95);
            return vec4(color, clamp(bright, 0.0, 1.0));
        }
        vec3 sleepingLine() {
            if (uSleepNow <= 0.001) return vec3(0.0);
            vec2 g = uRestGlyph.xy;
            vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
            vec2 ci = floor(px / g);
            vec2 inCell = clamp(px - ci * g, vec2(0.5), g - 0.5);
            vec4 r = rest((ci + 0.5) * g / uPx, uTime);
            vec4 topR = rest((ci + vec2(0.5, 0.17)) * g / uPx, uTime);
            if (topR.a > r.a) r = topR;
            vec4 botR = rest((ci + vec2(0.5, 0.83)) * g / uPx, uTime);
            if (botR.a > r.a) r = botR;
            float lit = r.a * uSleepNow;
            // The faintest of it is dust: only some cells, coming and going.
            if (lit < 0.12 && hash(ci + floor(uTime * 3.0 + hash(ci) * 9.0) * 0.37) > lit * 5.0) lit = 0.0;
            if (lit <= 0.03) return vec3(0.0);
            float steps = uRestGlyph.z - 1.0;
            float pace = hash(ci + 0.37);
            float tick = floor(uTime * (3.0 + 7.0 * pace) + pace * 17.0);
            // Every cell the line reaches has a character in it, so they pack into one.
            float index = floor(lit * steps + 0.5);
            if (hash(ci * 1.31 + tick) < 0.15) index += hash(ci + tick * 2.7) < 0.5 ? -1.0 : 1.0;
            if (hash(ci * 2.9 + tick * 1.9) < restScramble) index = 1.0 + floor(hash(ci * 4.1 + tick) * steps);
            index = clamp(index, 1.0, steps);
            float ink = textureLod(uRestGlyphs, vec2((index * g.x + inCell.x) / (g.x * uRestGlyph.z), inCell.y / g.y), 0.0).a;
            return r.rgb * ink * (0.9 + 0.6 * lit);
        }
        void main() {
            vec3 line = sleepingLine();
            // Fast asleep there is nothing of the eye to read.
            if (uSleepNow >= 0.999) {
                outColor = vec4(line, 1.0);
                return;
            }
            vec2 uv = gl_FragCoord.xy / uRes;
            float beat = floor(uTime * 24.0);
            float band = floor(uv.y * 44.0);
            float tear = (hash(vec2(band, beat)) - 0.5) * uGlitch * step(0.7, hash(vec2(band * 3.1, beat))) * 0.14;
            vec2 px = vec2(gl_FragCoord.x + tear * uRes.x, uRes.y - gl_FragCoord.y);
            vec2 ci = floor(px / uGlyph.xy);
            vec2 inCell = px - ci * uGlyph.xy;
            vec2 corner = ci * uGlyph.xy;
            // Six looks across the cell, so a thin line through it is not missed.
            float lit = 0.0, weight = 0.0;
            vec3 hue = vec3(0.0);
            for (int i = 0; i < 6; i++) {
                vec4 t = eyeAt(corner + uGlyph.xy * vec2(float(i % 2) * 0.5 + 0.25, float(i / 2) / 3.0 + 1.0 / 6.0));
                lit = max(lit, t.a);
                hue += t.rgb;
                weight += t.a;
            }
            if (lit <= 0.035) {
                outColor = vec4(line, 1.0);
                return;
            }
            hue /= max(weight, 0.001);
            float steps = uGlyph.z - 1.0;
            float pace = hash(ci + 0.37);
            float tick = floor(uTime * (2.5 + 7.5 * pace) + pace * 17.0);
            float index = floor(lit * steps + hash(ci * 0.71 + 3.3));
            if (hash(ci * 1.31 + tick) < 0.17) index += hash(ci + tick * 2.7) < 0.5 ? -1.0 : 1.0;
            float across = ci.x * uGlyph.x / uRes.x;
            float sweep = exp(-pow((across - fract(uTime * 0.06) * 1.6 + 0.3) / 0.035, 2.0)) * 0.55;
            if (hash(ci * 2.9 + tick * 1.9) < uScramble + sweep) index = 1.0 + floor(hash(ci * 4.1 + tick) * steps);
            index = clamp(index, 1.0, steps);
            // Whole characters, never pulled apart into their colours: on strokes this fine the
            // red and blue slid off and left them green. They stay the eye's own violets.
            outColor = vec4(hue * glyph(index, inCell) * (0.95 + 0.65 * lit) + line, 1.0);
        }`;

    // The screen: the characters, and every bit of light there is coming off them -- light
    // bleeding out of the bright ones and shafts off those round the pupil -- on the dark,
    // with the page's lattice before the eye is born, fine lines and a darker edge.
    const SCREEN = `#version 300 es
        precision highp float;
        uniform sampler2D uLetters;
        uniform vec2 uRes, uPupilAt;
        uniform float uTime, uTall, uFollow, uBirth, uLattice, uSleep, uBlank, uShift;
        out vec4 outColor;
        float hash(vec2 p) {
            p = fract(p * vec2(123.34, 456.21));
            p += dot(p, p + 45.32);
            return fract(p.x * p.y);
        }
        void main() {
            vec2 uv = gl_FragCoord.xy / uRes;
            vec3 crisp = texelFetch(uLetters, ivec2(gl_FragCoord.xy), 0).rgb;
            vec3 base = vec3(0.016, 0.008, 0.035);
            // Light bleeding out of the bright characters: close round each one, so the dark
            // between them stays dark and the light is plainly theirs, and only a little
            // further out. Nothing under them would give the eye's shape away.
            vec3 near = textureLod(uLetters, uv, max(0.0, uShift - 2.2)).rgb;
            vec3 bloom = (near * 0.9 + textureLod(uLetters, uv, uShift - 1.0).rgb * 0.45 + textureLod(uLetters, uv, uShift + 1.5).rgb * 0.18) * (1.0 + (1.0 - uBirth) * 0.5) * (1.0 - 0.65 * uBlank);
            // Shafts coming off the characters round the pupil.
            vec3 shafts = vec3(0.0);
            vec2 toPupil = (uPupilAt - uv) / 9.0;
            vec2 walk = uv + toPupil * hash(gl_FragCoord.xy + uTime);
            float fall = 1.0;
            for (int i = 0; i < 9; i++) {
                shafts += textureLod(uLetters, walk, uShift + 3.0).rgb * fall;
                walk += toPupil;
                fall *= 0.9;
            }
            shafts *= 0.06 * (0.8 + 0.5 * uFollow);
            float quiet = mix(0.38 + 0.62 * smoothstep(0.1, 0.66, uv.x), 0.6, uTall);
            vec3 color = base + crisp + (bloom * 0.62 + shafts) * quiet;
            // The page's own lattice, which is all there is to begin with, gone once it is born.
            vec2 onPage = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
            vec2 major = mod(onPage, uLattice), minor = mod(onPage, uLattice * 0.25);
            float lattice = (major.x < 1.0 || major.y < 1.0) ? 0.09 : (minor.x < 1.0 || minor.y < 1.0) ? 0.03 : 0.0;
            color += vec3(0.57, 0.78, 1.0) * lattice * (1.0 - smoothstep(0.25, 0.85, uBirth)) * (1.0 - uSleep);
            color *= 0.955 + 0.045 * sin(gl_FragCoord.y * 2.2);
            vec2 edge = uv - 0.5;
            color *= 1.0 - dot(edge, edge) * 0.72;
            outColor = vec4(color, 1.0);
        }`;

    // Asleep it tries to get out (rest() in LETTERS): every few seconds it strains, trembling
    // harder and harder, bulges open round one place far enough to glimpse its iris, light
    // forcing out of it, and is slammed shut again with a flash and a jolt.
    let strainFrom = 0, strainRise = 1.4, strainSpot = 0, nextStrain = 2, slamJolted = true;
    const STRAIN_HOLD = .35, STRAIN_SLAM = .12, SLAM_FADE = .45;
    const strainAt = t => {
        if (!asleep || (reducedMotion && reducedMotion.matches)) return [0, 0, 0];
        if (t >= nextStrain) {
            strainFrom = t;
            strainRise = 1.1 + Math.random() * .9;
            strainSpot = (Math.random() * 2 - 1) * .45;
            // Now and then straight back at it; otherwise a breath first.
            nextStrain = t + strainRise + STRAIN_HOLD + STRAIN_SLAM + (Math.random() < .3 ? .5 : 1.8 + Math.random() * 2.6);
            slamJolted = false;
        }
        const k = t - strainFrom, shut = strainRise + STRAIN_HOLD;
        if (k < strainRise) return [(k / strainRise) ** 2, strainSpot, 0];
        if (k < shut) return [1, strainSpot, 0];
        if (!slamJolted) {
            slamJolted = true;
            canvas.animate?.([
                { transform: 'translate(0, 0)' },
                { transform: 'translate(-.5vmin, .35vmin)', offset: .2 },
                { transform: 'translate(.4vmin, -.25vmin)', offset: .45 },
                { transform: 'translate(-.15vmin, .1vmin)', offset: .7 },
                { transform: 'translate(0, 0)' }
            ], { duration: 260, easing: 'steps(5, end)' });
        }
        if (k < shut + STRAIN_SLAM) return [1 - (k - shut) / STRAIN_SLAM, strainSpot, 1];
        return [0, strainSpot, Math.max(0, 1 - (k - shut - STRAIN_SLAM) / SLAM_FADE)];
    };
    let pointerAt = -1e9, restVmax = 1, restBeam = 1, restTexture = null, restGlyphs = null, cssWidth = 1;
    const builtWidthOf = () => cssWidth;
    let glyphTexture = null, glyphs = null, lettersProgram = null, lettersUniforms = null, lettersTexture = null, lettersTarget = null, lightShift = 0;
    // High's eye is worked out on twice as many cells each way as Low's, and its characters
    // are half the size, so it is the finest of the three.
    const DETAIL = 2;
    let canvas = null, gl = null, scene = null, target = null, eyeProgram = null, screenProgram = null, eyeUniforms = null, screenUniforms = null, vao = null;
    let shown = false, frame = 0, lastFrame = 0, clock = 0, underProject = false, resizeTimer = 0;
    let reducedMotion = null;
    let cols = 0, rows = 0, cell = 4, cx = 0, cy = 0, A = 0, upper = 0, lower = 0, irisR = 0, ball = 1, tall = 0, builtWidth = 0, builtHeight = 0;
    // A pointer is remembered, but followed only during the ten-second double-press response.
    let yaw = 0, pitch = 0, wantYaw = 0, wantPitch = 0, mostYaw = MOST_YAW, pointerX = 0, pointerY = 0, pointerSeen = false;
    let open = 1, blinkAt = -1, nextBlink = 3, secondBlink = false, nextLook = 1, shockAt = -9, glitchUntil = -1, nextGlitch = 6;
    let followUntil = 0, followAmount = 0, lastPress = -1e9, pupil = 0;
    let shownAt = 0, wakeAt = -1, wakeDarts = 0, wakeX = 0, wakeY = 0, birthStart = -Infinity, born = 1, woke = true, lattice = 48;
    let gatherAt = -1, dieAt = -1, dieMs = 1, frenzyUntil = -1;
    let yawVelocity = 0, pitchVelocity = 0;
    let asleep = false, rouseAt = -1, blank = 0, skin = 0, sleep = 0;
    // Dozing off (doze()): the waking played backwards, the lids coming down over a plain
    // ball and the beam coming back where it lies; `dozed` is told when it is shut.
    const DOZE_MS = 1600;
    let dozeAt = -1, dozed = null;
    const turn = new Float32Array(9);

    const shaderFailure = message => new DOMException(message, gl.isContextLost() ? 'InvalidStateError' : 'NotSupportedError');
    const compile = (type, source) => {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw shaderFailure(gl.getShaderInfoLog(shader));
        return shader;
    };
    const link = (fragment, names) => {
        const program = gl.createProgram();
        gl.attachShader(program, compile(gl.VERTEX_SHADER, QUAD));
        gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw shaderFailure(gl.getProgramInfoLog(program));
        const uniforms = {};
        for (const name of names) uniforms[name] = gl.getUniformLocation(program, name);
        return { program, uniforms };
    };
    const setUp = () => {
        canvas = document.createElement('canvas');
        canvas.className = 'ego-scene';
        canvas.setAttribute('aria-hidden', 'true');
        gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false })
            || canvas.getContext('webgl2');
        if (!gl) throw new Error('no WebGL 2');
        const info = gl.getExtension('WEBGL_debug_renderer_info');
        const renderer = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
        if (/swiftshader|llvmpipe|software|basic render/i.test(renderer)) throw new Error('software WebGL 2');
        canvas.addEventListener('webglcontextlost', event => event.preventDefault());
        const eye = link(EYE, ['uGrid', 'uEye', 'uLookAt', 'uLid', 'uSize', 'uTurn', 'uBall', 'uCap', 'uIris', 'uTime', 'uOpen', 'uPupil', 'uShock', 'uTall', 'uFollow', 'uBirth', 'uBlank', 'uSkin', 'uSleep']);
        const letters = link(LETTERS, ['uScene', 'uGlyphs', 'uGlyph', 'uRes', 'uTime', 'uGlitch', 'uScramble', 'uRest', 'uEye', 'uPointer', 'uStrain', 'uPx', 'uSleepNow', 'uRestGlyphs', 'uRestGlyph']);
        const screen = link(SCREEN, ['uLetters', 'uRes', 'uPupilAt', 'uTime', 'uTall', 'uFollow', 'uBirth', 'uLattice', 'uSleep', 'uBlank', 'uShift']);
        eyeProgram = eye.program;
        eyeUniforms = eye.uniforms;
        lettersProgram = letters.program;
        lettersUniforms = letters.uniforms;
        screenProgram = screen.program;
        screenUniforms = screen.uniforms;
        vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        scene = gl.createTexture();
        target = gl.createFramebuffer();
        glyphTexture = gl.createTexture();
        restTexture = gl.createTexture();
        lettersTexture = gl.createTexture();
        lettersTarget = gl.createFramebuffer();
    };
    const size = () => {
        const width = Math.max(320, document.documentElement.clientWidth), height = Math.max(320, window.innerHeight);
        builtWidth = document.documentElement.clientWidth;
        builtHeight = window.innerHeight;
        // From wide to tall with no jump on the way, and the same few cells at any size or shape.
        tall = smooth(.9, 1.4, height / width);
        const shaped = (wide, narrow) => wide + (narrow - wide) * tall;
        const coarse = Math.max(3, Math.sqrt(width * height / 100000));
        cell = coarse / DETAIL;
        cols = Math.ceil(width / cell);
        rows = Math.ceil(height / cell);
        cx = cols * shaped(.56, .5);
        cy = rows * shaped(.5, .44);
        // On a very wide monitor it stops short of being a slit.
        A = Math.min(cols * shaped(.62, .86), rows * 1.55);
        upper = rows * shaped(.44, .3);
        lower = rows * shaped(.38, .25);
        irisR = Math.min(rows * shaped(.36, .2), A * .52);
        // A little smaller than the opening is wide, so its round edge shows in the corners.
        ball = Math.max(A * .8, upper * 1.25, irisR * 2.1);
        // On a narrow screen it turns no further than keeps the iris in sight.
        mostYaw = Math.min(MOST_YAW, Math.asin(clamp((Math.min(cx, cols - cx) - irisR * .35) / ball, 0, 1)));
        // Its characters want the screen's own pixels, up to twice over; eased, one.
        const ratio = Math.min(window.devicePixelRatio || 1, document.documentElement.dataset.effectsPace ? 1 : 2);
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        // The page's lattice is three rem across.
        lattice = parseFloat(getComputedStyle(document.documentElement).fontSize) * 3 * (canvas.width / width);
        gl.bindTexture(gl.TEXTURE_2D, scene);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, scene, 0);
        // The characters, on the screen's pixels, with every size down to one for the light.
        gl.bindTexture(gl.TEXTURE_2D, lettersTexture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, canvas.width, canvas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, lettersTarget);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, lettersTexture, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        // The light spreads as far on the screen as it did from Low's size of cell.
        lightShift = Math.log2(coarse * canvas.width / width);
        // The sleeping beam's measures (EYE, rest()): a hundredth of the longer side, and how
        // far it reaches each way, short of the screen's edges.
        restVmax = Math.max(width, height) / 100 / cell;
        restBeam = Math.min(30 * restVmax, .38 * width / cell);
        cssWidth = width;
        // Its characters: tiny, as small as still reads as a character, and packed close.
        restGlyphs = window.portfolioGlyphs(3.5 * canvas.width / width, .55);
        gl.bindTexture(gl.TEXTURE_2D, restTexture);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, restGlyphs.atlas);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        // Its characters: three of its cells tall, half Low's, and never too small to read.
        glyphs = window.portfolioGlyphs(Math.max(7, cell * 3) * (canvas.width / width));
        gl.bindTexture(gl.TEXTURE_2D, glyphTexture);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, glyphs.atlas);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    };

    const following = () => performance.now() < followUntil;
    const update = dt => {
        const t = clock;
        const fixed = following();
        // Said on it while it follows, for the smoke test.
        if (fixed && canvas.dataset.following === undefined) canvas.dataset.following = '';
        else if (!fixed && canvas.dataset.following !== undefined) delete canvas.dataset.following;
        followAmount += ((fixed ? 1 : 0) - followAmount) * Math.min(1, dt * 4);
        // Only a double press starts tracking and flushes the iris.
        if (fixed && pointerSeen) {
            // Turned until the pupil is on the cursor, as far as a ball can turn.
            wantYaw = turnFor((pointerX / cell - cx) / ball, mostYaw);
            wantPitch = turnFor((pointerY / cell - cy) / ball, MOST_PITCH);
        } else if (t > nextLook && wakeDarts > 0) {
            // Just woken: straight for whoever woke it, then a quick look round.
            const first = wakeDarts === 4;
            const side = wakeDarts % 2 ? .8 : -1;
            wantYaw = first ? turnFor((wakeX / cell - cx) / ball, mostYaw) : side * mostYaw;
            wantPitch = first ? turnFor((wakeY / cell - cy) / ball, MOST_PITCH) : (Math.random() * 2 - 1) * MOST_PITCH;
            wakeDarts -= 1;
            nextLook = t + (t < frenzyUntil ? .09 + Math.random() * .08 : .34);
        } else if (t > nextLook) {
            const glance = restingEyeGaze(wantYaw, wantPitch, mostYaw, MOST_PITCH);
            wantYaw = glance.yaw;
            wantPitch = glance.pitch;
            nextLook = t + glance.delay / 1000;
        }
        // Critically damped turns ease into each glance and carry momentum
        // through a new target without snapping or depending on frame rate.
        const rate = t < frenzyUntil ? 28 : fixed ? 15 : wakeDarts > 0 || t - wakeAt < 1.4 ? 22 : 12;
        const decay = Math.exp(-rate * dt);
        const yawOffset = yaw - wantYaw, pitchOffset = pitch - wantPitch;
        const yawStep = (yawVelocity + rate * yawOffset) * dt;
        const pitchStep = (pitchVelocity + rate * pitchOffset) * dt;
        yaw = wantYaw + (yawOffset + yawStep) * decay;
        pitch = wantPitch + (pitchOffset + pitchStep) * decay;
        yawVelocity = (yawVelocity - rate * yawStep) * decay;
        pitchVelocity = (pitchVelocity - rate * pitchStep) * decay;
        const wantPupil = .03 * Math.sin(t * .4) + (fixed ? -.1 : 0);
        pupil += (wantPupil - pupil) * Math.min(1, dt * 2.4);
        if (blinkAt < 0 && t > nextBlink) {
            blinkAt = t;
            secondBlink = Math.random() < .22;
            nextBlink = t + 2.4 + Math.random() * 5;
        }
        // Built on the clock on the wall, so a slow machine does not watch it in slow motion,
        // and woken the moment it is whole.
        born = Math.min(1, Math.max(0, (performance.now() - birthStart) / (BIRTH_S * 1000)));
        // Roused: the lids come up on a plain ball, the skin draws back off it, and as the
        // build starts the plain ball goes dark and comes apart into its pieces.
        if (rouseAt >= 0) {
            const age = performance.now() - rouseAt;
            open = age < ROUSE_MS ? lift(age) : 1;
            skin = 1 - smooth(1050, 1750, age);
            blank = 1 - smooth(0, 450, age - ROUSE_MS);
            sleep = 1 - smooth(0, 900, age);
            if (blank <= 0) rouseAt = -1;
        }
        if (dozeAt >= 0) {
            const k = clamp((performance.now() - dozeAt) / DOZE_MS, 0, 1);
            wantYaw *= .9;
            wantPitch *= .9;
            blinkAt = -1;
            nextBlink = nextLook = Infinity;
            if (k >= 1) {
                // Shut again, as the page first has it, until the next rouse().
                dozeAt = -1;
                asleep = true;
                canvas.dataset.asleep = '';
                delete canvas.dataset.awake;
                born = 0;
                birthStart = Infinity;
                woke = false;
                gatherAt = -1;
                wakeAt = shockAt = Infinity;
                wakeX = cx * cell;
                wakeY = cy * cell;
                const done = dozed;
                dozed = null;
                done?.();
            }
            open = 1 - smooth(0, .5, k);
            skin = smooth(.25, .6, k);
            blank = smooth(.3, .7, k);
            sleep = smooth(.4, 1, k);
        }
        if (!woke && born >= 1 && dieAt < 0) {
            // Whole: light pours into the iris a moment (portfolio.js draws it), then it starts
            // out at the viewer and wakes.
            if (gatherAt < 0) {
                gatherAt = performance.now();
                document.dispatchEvent(new CustomEvent('portfolio:eye-gather', { detail: { ...irisAt(), ms: GATHER_MS } }));
            } else if (performance.now() - gatherAt >= GATHER_MS) {
                woke = true;
                wakeAt = shockAt = t;
                glitchUntil = t + .4;
                nextLook = t;
                nextBlink = t + 2.5;
                pupil = -.18;
                // And goes wild a moment: darting everywhere, its pupil throbbing, tearing, rings
                // going out from it, before it settles to looking about.
                frenzyUntil = t + FRENZY_S;
                wakeDarts = 6;
                pop();
                // Said on it, for the smoke test.
                canvas.dataset.awake = '';
            }
        }
        if (blinkAt >= 0) {
            // Held open, not thrown wide, while a second blink waits its turn.
            const age = Math.max(0, t - blinkAt);
            if (age < .11) open = 1 - .96 * (age / .11);
            else if (age < .15) open = .04;
            else if (age < .34) open = .04 + .96 * ((age - .15) / .19);
            else {
                open = 1;
                blinkAt = secondBlink ? t + .09 : -1;
                secondBlink = false;
            }
        }
        if (t > nextGlitch) {
            glitchUntil = t + .07 + Math.random() * .16;
            nextGlitch = t + 4 + Math.random() * 7;
        }
        if (t < frenzyUntil) {
            pupil = -.2 + .24 * Math.sin(t * 34);
            if (Math.random() < .5) glitchUntil = t + .05;
            if (t - shockAt > .55) shockAt = t;
        }
        // Dying, on the way out: the pupil blows, it rolls up and away, it tears, and the
        // lids come down on it.
        if (dieAt >= 0) {
            const k = clamp((performance.now() - dieAt) / dieMs, 0, 1);
            pupil = .55 * smooth(0, .5, k);
            wantYaw *= .9;
            wantPitch = -MOST_PITCH;
            open = 1 - smooth(.35, .85, k);
            blinkAt = -1;
            nextBlink = nextLook = Infinity;
            if (Math.random() < .35) glitchUntil = t + .05;
        }
    };
    // Where its iris is on the screen, for what portfolio.js draws round it: at the pupil,
    // where it is looking. Measured by the page, not by `cell`: under 320px the cells are
    // drawn smaller than that.
    const irisAt = () => {
        const across = document.documentElement.clientWidth / cols, down = window.innerHeight / rows;
        return { x: (cx + ball * Math.sin(yaw) * Math.cos(pitch)) * across, y: (cy + ball * Math.sin(pitch)) * down, r: irisR * across };
    };
    // It starts out at the viewer as it wakes.
    const pop = () => {
        if (!canvas || reducedMotion?.matches) return;
        const at = irisAt();
        canvas.style.transformOrigin = `${Math.round(at.x)}px ${Math.round(at.y)}px`;
        canvas.animate([
            { transform: 'scale(1)', filter: 'brightness(1)' },
            { transform: 'scale(1.12)', filter: 'brightness(2.4)', offset: .2 },
            { transform: 'scale(.985)', filter: 'brightness(1.1)', offset: .55 },
            { transform: 'scale(1)', filter: 'brightness(1)' }
        ], { duration: 700, easing: 'cubic-bezier(.2, .9, .3, 1)' });
    };
    const draw = () => {
        const t = clock;
        gl.bindVertexArray(vao);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        gl.viewport(0, 0, cols, rows);
        gl.useProgram(eyeProgram);
        const e = eyeUniforms;
        gl.uniform2f(e.uGrid, cols, rows);
        gl.uniform2f(e.uEye, cx, cy);
        const yawS = Math.sin(yaw), yawC = Math.cos(yaw), pitchS = Math.sin(pitch), pitchC = Math.cos(pitch);
        const lookX = ball * yawS * pitchC, lookY = ball * pitchS;
        turn[0] = yawC;
        turn[1] = -yawS * pitchS;
        turn[2] = yawS * pitchC;
        turn[3] = 0;
        turn[4] = pitchC;
        turn[5] = pitchS;
        turn[6] = -yawS;
        turn[7] = -yawC * pitchS;
        turn[8] = yawC * pitchC;
        gl.uniformMatrix3fv(e.uTurn, false, turn);
        gl.uniform2f(e.uLookAt, cx + lookX, cy + lookY);
        gl.uniform2f(e.uLid, lookX * .05, lookY * .2);
        gl.uniform1f(e.uBall, ball);
        gl.uniform1f(e.uCap, Math.asin(irisR / ball));
        gl.uniform3f(e.uSize, A, upper, lower);
        gl.uniform1f(e.uIris, irisR);
        gl.uniform1f(e.uTime, t);
        gl.uniform1f(e.uOpen, open);
        gl.uniform1f(e.uPupil, pupil);
        gl.uniform1f(e.uTall, tall);
        gl.uniform1f(e.uFollow, followAmount);
        const shock = t - shockAt, shocking = shock >= 0 && shock < 1;
        gl.uniform1f(e.uShock, shocking ? shock : -1);
        gl.uniform1f(e.uBirth, born);
        gl.uniform1f(e.uBlank, blank);
        gl.uniform1f(e.uSkin, skin);
        gl.uniform1f(e.uSleep, sleep);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        // The characters, from the eye.
        gl.bindFramebuffer(gl.FRAMEBUFFER, lettersTarget);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.useProgram(lettersProgram);
        const l = lettersUniforms;
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, scene);
        gl.uniform1i(l.uScene, 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, glyphTexture);
        gl.uniform1i(l.uGlyphs, 1);
        gl.uniform3f(l.uGlyph, glyphs.width, glyphs.height, glyphs.count);
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, restTexture);
        gl.uniform1i(l.uRestGlyphs, 3);
        gl.uniform3f(l.uRestGlyph, restGlyphs.width, restGlyphs.height, restGlyphs.count);
        gl.uniform2f(l.uRest, restVmax, restBeam);
        // Where the pointer is, in cells, and how lately it moved.
        gl.uniform3f(l.uPointer, pointerX / cell, pointerY / cell, pointerSeen ? Math.exp(-(performance.now() - pointerAt) / 2500) : 0);
        gl.uniform2f(l.uEye, cx, cy);
        gl.uniform1f(l.uPx, cell * canvas.width / builtWidthOf());
        gl.uniform1f(l.uSleepNow, sleep);
        gl.uniform2f(l.uRes, canvas.width, canvas.height);
        gl.uniform1f(l.uTime, t);
        const [straining, where, slammed] = strainAt(t);
        gl.uniform3f(l.uStrain, straining * sleep, where, slammed * sleep);
        let glitch = t < glitchUntil && t >= wakeAt ? 1 : shocking ? Math.max(0, 1 - shock * 3) : born > 0 && born < 1 && Math.random() < .12 ? .5 : 0;
        // As it slams shut the screen tears, and it tears a little at the height of a strain.
        glitch = Math.max(glitch, slammed * .9 * sleep, straining > .85 && Math.random() < .25 ? .35 * sleep : 0);
        gl.uniform1f(l.uGlitch, glitch);
        // Its characters roll wildest as it is built, struck or torn, and while the plain
        // ball it opened on is still there.
        gl.uniform1f(l.uScramble, Math.max(born < 1 ? .1 + .45 * (1 - born) : 0, glitch * .6, blank * .3));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        // And the screen: them, and the light off them.
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, lettersTexture);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.useProgram(screenProgram);
        const s = screenUniforms;
        gl.uniform1i(s.uLetters, 2);
        gl.uniform2f(s.uRes, canvas.width, canvas.height);
        gl.uniform2f(s.uPupilAt, (cx + lookX) / cols, 1 - (cy + lookY) / rows);
        gl.uniform1f(s.uTime, t);
        gl.uniform1f(s.uShift, lightShift);
        gl.uniform1f(s.uBirth, born);
        gl.uniform1f(s.uLattice, lattice);
        gl.uniform1f(s.uSleep, sleep);
        gl.uniform1f(s.uBlank, blank);
        gl.uniform1f(s.uTall, tall);
        gl.uniform1f(s.uFollow, followAmount);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const stopLoop = () => {
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
    };
    const tick = now => {
        frame = requestAnimationFrame(tick);
        // Under the switch that brings it there is nothing of it to see yet.
        if (!asleep && rouseAt < 0 && performance.now() < birthStart) return;
        const interval = Math.max(window.portfolioSceneFrameInterval(now), document.documentElement.dataset.effectsPace ? 33.3 : 16.6);
        if (now - lastFrame < interval - 3) return;
        const dt = lastFrame ? Math.min(.05, (now - lastFrame) / 1000) : 1 / 60;
        lastFrame = now;
        clock += dt;
        update(dt);
        draw();
    };
    const startLoop = () => {
        if (frame || !shown || document.hidden || underProject) return;
        lastFrame = 0;
        if (reducedMotion && reducedMotion.matches) {
            update(1 / 60);
            draw();
            return;
        }
        frame = requestAnimationFrame(tick);
    };
    const onVisibility = () => {
        if (document.hidden) stopLoop();
        else startLoop();
    };
    const onModalOpen = () => {
        underProject = true;
        stopLoop();
    };
    const onModalClose = () => {
        if (!underProject) return;
        underProject = false;
        startLoop();
    };
    const onPointerMove = event => {
        pointerX = event.clientX;
        pointerY = event.clientY;
        pointerSeen = true;
        pointerAt = performance.now();
    };
    // Double presses on the visible eye answer; page controls keep their own behavior.
    const ANSWERS = 'a, button, input, select, textarea, label, .project-card, .about-highlight, .skill-group, .navbar, .modal-overlay, .collection-toggle';
    const onPointerDown = event => {
        pointerX = event.clientX;
        pointerY = event.clientY;
        pointerSeen = true;
        const x = event.clientX / cell - cx, y = event.clientY / cell - cy;
        const onEye = (x / A) ** 2 + (y / (y < 0 ? upper : lower)) ** 2 <= 1;
        if (event.button || event.target.closest?.(ANSWERS) || !onEye || underProject || born < 1) {
            lastPress = -1e9;
            return;
        }
        const now = performance.now();
        // A hand still spamming the slider as the eye arrives, where a press lands on nothing
        // in particular, is not asking for anything.
        if (now - shownAt < SETTLE_MS || clock < wakeAt) return;
        if (now - lastPress < DOUBLE_PRESS_MS) {
            followUntil = now + FOLLOW_MS;
            shockAt = clock;
            lastPress = -1e9;
        } else lastPress = now;
    };
    const onResize = () => {
        clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(() => {
            if (!shown) return;
            // A phone's address bar coming and going is not a new screen.
            if (document.documentElement.clientWidth === builtWidth && Math.abs(window.innerHeight - builtHeight) < builtHeight * .16) return;
            size();
            draw();
        }, 200);
    };

    window.portfolioEgo = {
        prepare() {
            try {
                if (!gl || gl.isContextLost()) setUp();
                return Promise.resolve();
            } catch (error) {
                if (gl && error.name === 'NotSupportedError') gl.getExtension('WEBGL_lose_context')?.loseContext();
                gl = null;
                canvas = null;
                return Promise.reject(error);
            }
        },
        // `after`: how long it is hidden under the switch that brings it (portfolio.js), so it
        // is building itself where it can be seen.
        // `settled`: brought in from another level's eye, it is simply there, awake, where that
        // one was.
        // `sleeping`: as the page first has it, shut and dim until rouse().
        show({ after = 0, settled = false, sleeping = false } = {}) {
            if (!gl) return;
            reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
            followUntil = 0;
            lastPress = -1e9;
            delete canvas.dataset.following;
            shownAt = performance.now();
            gatherAt = dieAt = frenzyUntil = -1;
            // Straight ahead, as the other two eyes start: not wherever it was looking, or
            // dying, the last time it was out.
            yaw = pitch = wantYaw = wantPitch = followAmount = pupil = 0;
            // Remember the cursor for a later double press; waking never starts tracking.
            if (window.portfolioPointer) {
                ({ x: pointerX, y: pointerY } = window.portfolioPointer);
                pointerSeen = true;
            }
            // Brought in while a project is open (the frame monitor stepping the level), it
            // waits behind it like everything else.
            underProject = !!document.querySelector('.modal-overlay.active');
            canvas.getAnimations?.().forEach(animation => animation.cancel());
            delete canvas.dataset.awake;
            const anchor = document.querySelector('.background-grid');
            if (anchor) anchor.after(canvas);
            else document.body.prepend(canvas);
            yawVelocity = pitchVelocity = 0;
            shown = true;
            size();
            // It builds itself out of the dark, over a few seconds (see the shaders), and the
            // moment it is whole it wakes with a jolt through everything, the pupil pins,
            // and it looks ahead and then looks round.
            open = 1;
            birthStart = -Infinity;
            born = 1;
            asleep = sleeping && !reducedMotion.matches;
            rouseAt = dozeAt = -1;
            dozed = null;
            blank = skin = sleep = 0;
            if (asleep) canvas.dataset.asleep = '';
            else delete canvas.dataset.asleep;
            if (asleep || (!reducedMotion.matches && !settled)) {
                wakeX = cx * cell;
                wakeY = cy * cell;
                birthStart = asleep ? Infinity : performance.now() + after;
                born = 0;
                if (asleep) {
                    open = 0;
                    blank = skin = sleep = 1;
                }
                // Nothing of its waking is due until it is whole.
                wakeAt = shockAt = nextLook = nextBlink = Infinity;
                woke = false;
            } else {
                // There already: awake, looking about, a press answered at once.
                woke = true;
                wakeDarts = 0;
                wakeAt = shockAt = clock - 10;
                nextLook = clock;
                nextBlink = clock + 2;
                shownAt -= SETTLE_MS;
                canvas.dataset.awake = '';
            }
            update(1 / 60);
            draw();
            document.addEventListener('visibilitychange', onVisibility);
            document.addEventListener('portfolio:modal-open', onModalOpen);
            document.addEventListener('portfolio:modal-close', onModalClose);
            window.addEventListener('pointermove', onPointerMove, { passive: true });
            window.addEventListener('pointerdown', onPointerDown, { passive: true });
            window.addEventListener('resize', onResize, { passive: true });
            startLoop();
        },
        irisAt: () => irisAt(),
        // The page was pressed while it slept: it opens, plain, and builds itself, and wakes.
        rouse() {
            if (!shown || !asleep) return;
            asleep = false;
            delete canvas.dataset.asleep;
            rouseAt = performance.now();
            birthStart = rouseAt + ROUSE_MS;
        },
        // Left alone a while (portfolio.js): the lids come down and it is asleep again, the
        // beam where it lies. False when it is busy (building, waking, dying, gone).
        doze(done) {
            if (!shown || asleep || dozeAt >= 0 || reducedMotion?.matches) return false;
            if (dieAt >= 0 || rouseAt >= 0 || !woke || clock < frenzyUntil) return false;
            followUntil = 0;
            wakeDarts = 0;
            dozeAt = performance.now();
            dozed = done;
            return true;
        },
        // On the way out (portfolio.js): it dies over `ms`, and is put away after. Asleep, it
        // is shut already and simply goes.
        die(ms) {
            if (!shown || reducedMotion?.matches || asleep) return;
            dozeAt = -1;
            dozed = null;
            dieAt = performance.now();
            dieMs = ms;
        },
        release() {
            shown = false;
            dieAt = -1;
            asleep = false;
            rouseAt = dozeAt = -1;
            dozed = null;
            stopLoop();
            clearTimeout(resizeTimer);
            underProject = false;
            followUntil = 0;
            document.removeEventListener('visibilitychange', onVisibility);
            document.removeEventListener('portfolio:modal-open', onModalOpen);
            document.removeEventListener('portfolio:modal-close', onModalClose);
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerdown', onPointerDown);
            window.removeEventListener('resize', onResize);
            // Off the page and down to nothing, so its picture's memory goes back, but what was
            // compiled for it is kept, so a switch back is at once.
            if (canvas) {
                canvas.width = canvas.height = 1;
                // The characters' picture is as big as the canvas was; size() makes it again.
                if (gl && lettersTexture) {
                    gl.bindTexture(gl.TEXTURE_2D, lettersTexture);
                    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
                }
                canvas.remove();
            }
        }
    };
})();
