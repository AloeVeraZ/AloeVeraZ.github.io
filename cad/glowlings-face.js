// Glowlings "Star" keychain face: a browser port of the StarFace firmware
// (Keychains/Star/StarFace). The eye maths, springs, timings, colours and the
// per-pixel renderer follow EyeRenderer.cpp, Eyes.cpp, CreatureAnimator.cpp,
// Blinker.h, GazeController.h, IdleBehavior.h, EnvironmentBehavior.h, ShakeDetector.h,
// TouchTracker.h, InteractionPolicy.h, ChargeFlow.h, BatteryGlyphs.h and the touch and
// motion handling in StarFace.ino. The device is emulated in always-on mode with a full
// battery; its motion sensor is whatever the room feeds `motion` (or, failing that, `spin`).
//
//   const face = createStarFace(canvas240);  // 240x240 round GC9A01 screen
//   face.update(nowMs);                       // true when the display needs a texture upload
//   face.setCharging(on, slow);               // slow: a plug just went in, the eyes take ~2 s to turn green
//   face.touch(x, y); face.release();         // screen px, 0..240
//   face.look(x, y); face.look(null);         // where the viewer is, screen px: the eyes keep to it (its tilt)
//   face.motion(a, g);                        // its IMU, every frame it moves: a = [x, y, z] m/s^2 as an
//                                             //   accelerometer reads it (gravity included, +9.81 up when still),
//                                             //   g = [x, y, z] rad/s; x to the screen's right, y up it, z out of it
//   face.spin(x, y);                          // without `motion`: how fast it is turned, rad/s: across, up
//   face.perform(name);                       // play one firmware behaviour now (keys of PERFORM)

// ---- FaceConfig.h ----
const EYE_COLOR = 0xB04DFF, BATTERY_CHARGING_COLOR = 0x38ED86, CHARGE_BUBBLES = 3;
const GLOW_STRENGTH = .95, GLOW_SIZE = .075;
const EYE_WIDTH = .43, EYE_HEIGHT = .52, EYE_SPACING = .49, MIN_EYE_GAP = .045, EYE_OFFSET_Y = .03;
const PUPIL_SIZE = .72, PUPIL_LIFE = 1, MAX_PUPIL_MOVE = .85, MAX_EYE_MOVE_X = .105, MAX_EYE_MOVE_Y = .085;
const MAX_EXPRESSION_EXPANSION = 1.18, MAX_EYE_HEIGHT_EXPANSION = 1.5;
const ACTIVE_EYE_WIDTH_GROW = .04, ACTIVE_EYE_HEIGHT_GROW = .30;
const ANIMATION_SPEED = 1.2, EXPRESSION_INTENSITY = 1.1, EXPRESSION_BLEND_SPEED = 1.2;
const BLINK_CLOSE_MS = 55, BLINK_OPEN_MS = 140, BLINK_MIN_MS = 2200, BLINK_MAX_MS = 6500, DOUBLE_BLINK_CHANCE = .18;
const GAZE_SPEED = 1.35, IDLE_LIVELINESS = 1.05, SQUASH_STRETCH = 1.5, ANGER_COOLDOWN_S = 4;
const SAFE_MARGIN = .04;
const TAP_MAX_MS = 350, TAP_MAX_MOVE_PX = 22, SWIPE_MIN_PX = 35, SWIPE_MIN_SPEED = 250, SWIPE_MAX_SHORT_MS = 700;
const HOLD_ANGER_START_MS = 1200, HOLD_ANGER_FULL_MS = 4500, TOUCH_TAP_RUN_GAP_MS = 650, TOUCH_ANGER_PAUSE_MS = 3500;
const TOUCH_BATTERY_TAPS = 10;
const S = 240, CX = 119.5, CY = 119.5, RADIUS = 120, SAFE_RADIUS = RADIUS - SAFE_MARGIN * S;
const EHW = EYE_WIDTH * S * .5, EHH = EYE_HEIGHT * S * .5, EHS = EYE_SPACING * S * .5;
const EYE_CENTER_Y = CY + EYE_OFFSET_Y * S;
const FRAME_MS = 50, MAX_FRAME_DT = .12; // StarFace.ino FRAME_US: the panel runs at 20 FPS
const TAU = 6.28318531, PI = 3.14159265, FAR = 1e6;
const DIZZY_ANIM_MS = 2850, BATTERY_MORPH_MS = 280, BATTERY_SHOW_MS = 4200, RECENTER_ANIM_MS = 460, TOUCH_CENTER_GAP_MS = 420;
const SHAKE_STROKE_MS2 = 11, SHAKE_GAP_MS = 500, SHAKE_NOISE_MS2 = 3, SHAKE_FULL_MS2 = 7, SHAKE_DIZZY_STRENGTH = 2.5;
const SHAKE_DIZZY_HOLD_MS = 1000, SHAKE_DIZZY_DROPOUT_MS = 500, SHAKE_DIZZY_SWINGS = 4, BUMP_MS2 = 9, PICKUP_MS2 = 2.2;
const FREEFALL_MS = 90, UPSIDE_DOWN_MS = 500, INERTIA_GAIN = 220;
const ALWAYS_ON_REST_MS = 20000, ALWAYS_ON_REST_FRAME_MS = 100;
const RECENTER_INTERVAL_MS = 15000, RECENTER_STILL_MS = 2000, RECENTER_BLEND_MS = 1000;

// ---- AnimMath.h ----
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const clampf = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const mix = (a, b, t) => a + (b - a) * t;
const easeOut = t => { t = 1 - clamp01(t); return 1 - t * t * t; };
const easeInOut = t => { t = clamp01(t); if (t < .5) return 4 * t * t * t; const u = 2 - 2 * t; return 1 - u * u * u * .5; };
const ss = t => { t = clamp01(t); return t * t * (3 - 2 * t); };
const smoothstep = (e0, e1, x) => ss((x - e0) / (e1 - e0));
const approach = (cur, target, rate, dt) => target + (cur - target) * Math.exp(-rate * dt);
function hashNoise(i, seed) {
  let n = (Math.imul(i, 374761393) + Math.imul(seed, 668265263)) >>> 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177) >>> 0;
  n = (n ^ (n >>> 16)) >>> 0;
  return (n & 0xFFFF) * (2 / 65535) - 1;
}
function noise1(x, seed = 0) {
  const fl = Math.floor(x), i = fl | 0, f = x - fl, u = f * f * (3 - 2 * f);
  return mix(hashNoise(i, seed), hashNoise(i + 1, seed), u);
}
class Spring {
  constructor(v = 0) { this.pos = this.target = v; this.vel = 0; }
  snap(v) { this.pos = this.target = v; this.vel = 0; }
  kick(v) { this.vel += v; }
  update(dt, freq, zeta, force = 0) {
    const w = TAU * freq, k = w * w, c = 2 * zeta * w;
    const steps = Math.trunc(dt * 240) + 1, h = dt / steps;
    for (let i = 0; i < steps; ++i) { this.vel += (k * (this.target - this.pos) - c * this.vel + force) * h; this.pos += this.vel * h; }
  }
}
// The preview build's deterministic xorshift stand-in for esp_random().
function makeRandom(state) {
  const next = () => { let s = state; s = (s ^ (s << 13)) >>> 0; s = (s ^ (s >>> 17)) >>> 0; s = (s ^ (s << 5)) >>> 0; return state = s; };
  const frand = (lo, hi) => { const r = (next() >>> 8) * (1 / 16777216); return lo === undefined ? r : lo + (hi - lo) * r; };
  return { frand, randMs: (lo, hi) => lo + Math.trunc(frand() * (hi - lo)), chance: p => frand() < p };
}

// ---- EyeShape.h / Expressions.cpp ----
// x, y, width, height, tilt, bend, topLid, topSlope, topCurve, bottomLid, bottomCurve, pupil, heart, spiral, blush
const ES_X = 0, ES_Y = 1, ES_WIDTH = 2, ES_HEIGHT = 3, ES_TOP = 6, ES_PUPIL = 11;
const SHAPE_RATE = [1, 1, 1, 1, .9, .9, 1.15, 1.1, 1.1, 1.15, 1.1, 1.2, .9, 1, .7];
const NEUTRAL_SHAPE = [0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0];
const E = { NEUTRAL: 0, HAPPY: 1, SAD: 2, ANGRY: 3, FOCUSED: 4, SURPRISED: 5, SLEEPY: 6, SQUINT: 7, CURIOUS: 8,
  CONFUSED: 9, SUSPICIOUS: 10, WORRIED: 11, ANNOYED: 12, LOVE: 13, DIZZY: 14 };
const same = (a, f, z) => ({ l: a, r: a, f, z });
const PRESETS = [
  same([0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, .4], 3.2, .80),
  same([0, -.04, 1.04, .98, 0, 0, 0, 0, 0, .30, .44, 0, 0, 0, 1], 5.0, .50),
  same([-.03, .08, .98, .95, -.04, 0, .14, -.24, .02, .04, 0, 1.06, 0, 0, 0], 1.6, 1.0),
  same([.04, .04, 1.03, .95, .03, 0, .16, .30, -.03, .08, 0, .86, 0, 0, 0], 6.0, .55),
  same([.02, .02, 1.02, .95, 0, 0, .22, .08, 0, .16, -.02, .9, 0, 0, 0], 4.0, .75),
  same([0, -.05, 1.07, 1.10, 0, 0, 0, 0, 0, 0, 0, .66, 0, 0, 0], 8.0, .38),
  same([0, .06, 1.02, .96, -.02, 0, .46, -.04, .05, .05, 0, 1.0, 0, 0, 0], 1.4, 1.0),
  same([0, 0, 1.05, .97, 0, 0, .28, .05, 0, .26, -.04, .92, 0, 0, 0], 5.0, .70),
  { l: [0, .03, .97, .94, 0, 0, .24, .06, 0, .07, 0, .95, 0, 0, 0], r: [0, -.05, 1.05, 1.08, 0, 0, 0, 0, 0, 0, 0, 1.04, 0, 0, 0], f: 4.0, z: .60 },
  { l: [0, .05, .98, .93, .07, 0, .30, .10, 0, .05, 0, .92, 0, 0, 0], r: [0, -.05, 1.03, 1.06, -.05, 0, 0, -.06, 0, 0, 0, 1.0, 0, 0, 0], f: 3.5, z: .55 },
  { l: [0, .02, 1.03, .95, 0, 0, .38, .05, -.03, .14, 0, .9, 0, 0, 0], r: [0, .02, 1.03, .95, 0, 0, .30, .02, -.03, .20, 0, .9, 0, 0, 0], f: 3.0, z: .80 },
  same([0, -.02, .98, 1.02, -.04, 0, .10, -.20, 0, 0, 0, .84, 0, 0, 0], 3.0, .70),
  same([0, .03, 1.03, .96, 0, 0, .42, 0, -.04, .04, 0, 1, 0, 0, 0], 3.0, .85),
  same([0, -.04, 1.04, 1.02, 0, 0, 0, 0, 0, .08, .20, 1.05, 1, 0, 1], 4.0, .45),
  { l: [0, 0, .98, 1.0, .04, 0, .06, 0, 0, 0, 0, 1.08, 0, 1, 0], r: [0, 0, 1.02, .97, -.04, 0, .12, 0, 0, 0, 0, 1.08, 0, 1, 0], f: 4.0, z: .50 },
];
const shapeOf = (e, right) => right ? PRESETS[e].r : PRESETS[e].l;
const mixInto = (out, a, b, t) => { for (let i = 0; i < 15; ++i) out[i] = a[i] + (b[i] - a[i]) * t; return out; };

// ---- Blinker.h ----
const B_NORMAL = 0, B_FAST = 1, B_LONG = 2, B_HALF = 3, B_SLOW = 4, B_SQUEEZE = 5, B_UNEVEN = 6, SETTLE_MS = 110;
class Blinker {
  constructor(R) { this.R = R; this.b = { active: false, start: 0, closeMs: 55, holdMs: 30, openMs: 140, total: 0, lag: [0, 0], depth: [1, 1] };
    this.next = 0; this.secondAt = 0; this.amount = [0, 0]; this.pace = 1; this.heavy = 1; this.allowed = true; }
  begin(now) { this.next = now + this.R.randMs(1200, 3000); }
  blink(now, type = B_NORMAL) { this.start(now, type, -1); }
  wink(now, eye) { this.start(now, B_LONG, eye); }
  update(now) {
    const b = this.b;
    if (this.secondAt && now - this.secondAt >= 0) { this.secondAt = 0; if (this.allowed) this.start(now, B_FAST, -1); }
    else if (!b.active && now - this.next >= 0) { this.schedule(now); if (this.allowed) this.startRandom(now); }
    if (b.active) {
      const t = now - b.start;
      for (let i = 0; i < 2; ++i) this.amount[i] = this.curve(t - b.lag[i]) * b.depth[i];
      if (t >= b.total) { b.active = false; this.amount[0] = this.amount[1] = 0; }
    }
  }
  schedule(now) { const gap = BLINK_MIN_MS + (BLINK_MAX_MS - BLINK_MIN_MS) * Math.pow(this.R.frand(), 1.5); this.next = now + Math.trunc(gap * this.pace); }
  startRandom(now) {
    const R = this.R, r = R.frand();
    if (R.chance(DOUBLE_BLINK_CHANCE)) { this.start(now, B_NORMAL, -1); this.secondAt = now + this.b.total + R.randMs(30, 110); return; }
    let t = r < .62 ? B_NORMAL : r < .74 ? B_FAST : r < .82 ? B_LONG : r < .92 ? B_HALF : B_UNEVEN;
    if (this.heavy > 1.2 && R.chance(.5)) t = B_SLOW;
    this.start(now, t, -1);
  }
  start(now, type, onlyEye) {
    const R = this.R, b = this.b, c = BLINK_CLOSE_MS, o = BLINK_OPEN_MS;
    let closeMs, holdMs, openMs, depth = 1;
    switch (type) {
      case B_FAST: closeMs = c * .78; holdMs = 12; openMs = o * .62; break;
      case B_LONG: closeMs = c * 1.3; holdMs = R.randMs(160, 300); openMs = o * 1.25; break;
      case B_HALF: closeMs = c; holdMs = 10; openMs = o * .8; depth = R.frand(.45, .65); break;
      case B_SLOW: closeMs = c * 4; holdMs = R.randMs(250, 450); openMs = o * 3.5; break;
      case B_SQUEEZE: closeMs = c * 1.4; holdMs = R.randMs(70, 120); openMs = o * 1.2; break;
      default: closeMs = c * R.frand(.9, 1.25); holdMs = R.randMs(15, 45); openMs = o * R.frand(.85, 1.15);
    }
    b.active = true; b.start = now;
    b.closeMs = Math.trunc(closeMs * this.heavy); b.holdMs = Math.trunc(holdMs * this.heavy); b.openMs = Math.trunc(openMs * this.heavy);
    const lead = R.chance(.5) ? 0 : 1;
    b.lag[lead] = 0;
    b.lag[1 - lead] = type === B_UNEVEN ? R.randMs(18, 40) : R.randMs(0, 14);
    b.depth[lead] = depth;
    b.depth[1 - lead] = depth * (type === B_UNEVEN ? R.frand(.82, .93) : R.frand(.96, 1));
    if (onlyEye >= 0) { b.lag[0] = b.lag[1] = 0; b.depth[onlyEye] = 1; b.depth[1 - onlyEye] = .12; }
    b.total = b.closeMs + b.holdMs + b.openMs + SETTLE_MS + Math.max(b.lag[0], b.lag[1]);
  }
  curve(ms) {
    const b = this.b;
    if (ms <= 0) return 0;
    if (ms < b.closeMs) { const u = ms / b.closeMs; return .25 * u + .75 * u * u; }
    ms -= b.closeMs; if (ms < b.holdMs) return 1;
    ms -= b.holdMs; if (ms < b.openMs) return 1 - easeOut(ms / b.openMs);
    ms -= b.openMs; if (ms < SETTLE_MS) return -.05 * Math.sin(PI * ms / SETTLE_MS);
    return 0;
  }
}

// ---- GazeController.h ----
class Gaze {
  constructor(R) { this.R = R; const sp = () => [new Spring(), new Spring()];
    this.pupX = sp(); this.pupY = sp(); this.travX = sp(); this.travY = sp(); this.sacX = new Spring(); this.sacY = new Spring();
    this.tx = 0; this.ty = 0; this.speed = 1; this.zeta = .72; this.sacOn = true; this.tense = false; this.nextSaccadeAt = 0; }
  lookAt(x, y, speed = 1) { this.tx = clampf(x, -1, 1); this.ty = clampf(y, -1, 1); this.speed = speed; }
  update(dt, now, drowsy) {
    const R = this.R;
    if (now - this.nextSaccadeAt >= 0) {
      if (this.sacOn && R.chance(.75)) {
        const a = R.frand(0, TAU), d = R.frand(.08, .25) * (this.tense ? .7 : 1);
        this.sacX.target = Math.cos(a) * d; this.sacY.target = Math.sin(a) * d * .7;
      } else this.sacX.target = this.sacY.target = 0;
      const gap = this.tense ? R.randMs(110, 320) : R.randMs(250, 900);
      this.nextSaccadeAt = now + Math.trunc(gap * (1 + drowsy));
    }
    if (!this.sacOn) this.sacX.target = this.sacY.target = 0;
    this.sacX.update(dt, 16, .85); this.sacY.update(dt, 16, .85);
    const f = 5.6 * GAZE_SPEED * this.speed * (1 - .45 * drowsy);
    for (let i = 0; i < 2; ++i) {
      const fi = i ? f * .88 : f;
      this.pupX[i].target = this.tx; this.pupY[i].target = this.ty;
      this.pupX[i].update(dt, fi * 1.15, this.zeta); this.pupY[i].update(dt, fi * 1.15, this.zeta);
      this.travX[i].target = this.tx; this.travY[i].target = this.ty;
      this.travX[i].update(dt, fi * .5, .92); this.travY[i].update(dt, fi * .5, .92);
    }
  }
}

// ---- IdleBehavior.h ----
const QUIRKS = [E.SQUINT, E.CURIOUS, E.SUSPICIOUS, E.HAPPY, E.CONFUSED];
class Idle {
  constructor(R) { this.R = R; this.liveliness = IDLE_LIVELINESS; this.eyeContact = 0; this.gazeX = 0; this.gazeY = 0; this.fast = false;
    this.quirk = E.NEUTRAL; this.quirkAmount = 0; this.nextGazeAt = 0; this.nextQuirkAt = 0; this.quirkUntil = 0;
    this.savedX = 0; this.savedY = 0; this.glancing = false; this.bigJump = false; }
  begin(now) { this.nextGazeAt = now + this.R.randMs(400, 900); this.nextQuirkAt = now + this.R.randMs(6000, 11000); }
  update(now, drowsy) {
    const R = this.R;
    this.bigJump = false;
    if (this.quirk !== E.NEUTRAL && now - this.quirkUntil >= 0) this.quirk = E.NEUTRAL;
    if (this.liveliness > 0 && this.quirk === E.NEUTRAL && now - this.nextQuirkAt >= 0) {
      this.quirk = QUIRKS[Math.trunc(R.frand() * 5) % 5];
      this.quirkAmount = R.frand(.12, .28) * (1 - .6 * drowsy);
      this.quirkUntil = now + R.randMs(350, 950);
      this.nextQuirkAt = now + Math.trunc(R.randMs(6000, 12000) / Math.max(.3, this.liveliness));
    }
    if (now - this.nextGazeAt >= 0) this.pick(now, drowsy);
  }
  pick(now, drowsy) {
    const R = this.R;
    if (this.glancing) { this.glancing = false; this.fast = true; this.gazeX = this.savedX; this.gazeY = this.savedY; this.nextGazeAt = now + R.randMs(900, 2600); return; }
    const r = R.frand(), live = clampf(this.liveliness, 0, 2);
    let nx, ny;
    this.fast = false;
    if (r < .14 + .3 * Math.max(0, 1 - live) + .4 * this.eyeContact) nx = ny = 0;
    else if (r < .42) { const a = R.frand(0, TAU), d = R.frand(.15, .35); nx = this.gazeX * .6 + Math.cos(a) * d; ny = this.gazeY * .6 + Math.sin(a) * d; }
    else if (r < .76) { const a = R.frand(0, TAU), d = R.frand(.40, .70); nx = Math.cos(a) * d; ny = Math.sin(a) * d; }
    else {
      const a = Math.trunc(R.frand() * 8) * (TAU / 8) + R.frand(-.2, .2), d = R.frand(.7, .95);
      nx = Math.cos(a) * d; ny = Math.sin(a) * d;
      if (r >= .90) { this.savedX = this.gazeX; this.savedY = this.gazeY; this.glancing = true; this.fast = true; }
    }
    nx = clampf(nx * Math.min(live, 1.25), -.95, .95);
    ny = clampf(ny * .8 * Math.min(live, 1.25), -.8, .8);
    this.bigJump = Math.hypot(nx - this.gazeX, ny - this.gazeY) > .55;
    this.gazeX = nx; this.gazeY = ny;
    let hold;
    if (this.glancing) hold = R.randMs(220, 480);
    else {
      const p = R.frand();
      hold = p < .65 ? R.randMs(1100, 2400) : p < .92 ? R.randMs(2400, 3800) : R.randMs(3800, 5000);
      if (live > 0) hold = Math.trunc(hold / Math.max(.4, live));
    }
    this.nextGazeAt = now + Math.trunc(hold * (1 + drowsy));
  }
}

// ---- Eyes.cpp ----
const CLOSED_GAP = 3.2, CLOSE_LINE_Y = .22, CLOSE_LINE_CURVE = -.16, LID_FOLLOWS_GAZE = .09, LID_ARCH = .40;
const CURIOUS_GROW = .08, INERTIA_LIMIT_X = .075, INERTIA_LIMIT_Y = .065, IDLE_RESUME_MS = 2500;
const FIT_N = 20, FIT_C = [], FIT_S = [];
for (let k = 0; k < FIT_N; ++k) { FIT_C[k] = Math.cos(TAU * k / FIT_N); FIT_S[k] = Math.sin(TAU * k / FIT_N); }
const newFrame = right => ({ cx: 0, cy: 0, rx: 1, ry: 1, tilt: 0, bend: 0, topA: 0, topB: 0, topC: 0, botA: 0, botB: 0, botC: 0,
  lidRound: 0, pupilX: 0, pupilY: 0, pupilR: 0, pupilSX: 1, pupilSY: 1, heart: 0, spiral: 0, spiralPhase: 0, rightEye: right });
function scaleFrame(f, k) {
  f.rx *= k; f.ry *= k; f.bend *= k; f.topA *= k; f.topC /= k; f.botA *= k; f.botC /= k;
  f.lidRound *= k; f.pupilR *= k; f.pupilX *= k; f.pupilY *= k;
}
function fitToScreen(f) {
  const tc = Math.cos(f.tilt), ts = Math.sin(f.tilt), mirror = f.rightEye ? -1 : 1, bendK = f.bend / (f.rx * f.rx);
  let best = -1, fx = 0, fy = 0, reach = 0;
  for (let k = 0; k < FIT_N; ++k) {
    const lx = f.rx * FIT_C[k], ly = f.ry * FIT_S[k] + bendK * lx * lx;
    const dx = (lx * tc - ly * ts) * mirror, dy = lx * ts + ly * tc;
    const px = f.cx + dx - CX, py = f.cy + dy - CY, d = Math.sqrt(px * px + py * py);
    if (d > best) { best = d; fx = px; fy = py; reach = Math.sqrt(dx * dx + dy * dy); }
  }
  const soft = 10, knee = SAFE_RADIUS - soft;
  if (best <= knee) return;
  const excess = best - (knee + soft * Math.tanh((best - knee) / soft));
  const len = Math.sqrt(fx * fx + fy * fy);
  if (len < 1e-3) return;
  const ux = fx / len, uy = fy / len;
  let move = excess * mix(.3, .8, uy * uy), rest = excess - move;
  if (reach > 1) { const k = clampf(1 - rest / reach, .85, 1); scaleFrame(f, k); rest -= (1 - k) * reach; }
  move += Math.max(0, rest);
  f.cx -= ux * move; f.cy -= uy * move;
  let bound2 = 0;
  for (let k = 0; k < FIT_N; ++k) {
    const lx = f.rx * FIT_C[k], ly = f.ry * FIT_S[k] + f.bend * FIT_C[k] * FIT_C[k];
    const x = f.cx - CX + (lx * tc - ly * ts) * mirror, y = f.cy - CY + lx * ts + ly * tc;
    bound2 = Math.max(bound2, x * x + y * y);
  }
  if (bound2 > SAFE_RADIUS * SAFE_RADIUS) {
    const k = SAFE_RADIUS / Math.sqrt(bound2);
    f.cx = CX + (f.cx - CX) * k; f.cy = CY + (f.cy - CY) * k; scaleFrame(f, k);
  }
}

class Eyes {
  constructor(R, renderer, seed, now) {
    this.R = R; this.renderer = renderer; this.seed = seed; this.now = now; this.clock = 0; this.joy = 0; this.joyTarget = 0;
    this.frame = [newFrame(false), newFrame(true)];
    this.exprA = this.exprB = E.NEUTRAL; this.exprT = 0; this.exprIntensity = 1; this.exprSpeed = 1;
    this.shape = [0, 1].map(i => shapeOf(E.NEUTRAL, i === 1).map(v => new Spring(v)));
    this.openS = [new Spring(1), new Spring(1)];
    this.accent = [0, 1].map(() => [new Spring(1), new Spring(1), new Spring(0)]);
    this.presence = new Spring(0); this.presenceGazeGrowth = true; this.openSpeed = 1;
    this.gaze = new Gaze(R); this.blinker = new Blinker(R); this.idle = new Idle(R);
    this.lookOwned = false; this.lookAtTime = 0; this.drowsy = 0; this.blinkPace = 1;
    this.bodyX = new Spring(); this.bodyY = new Spring(); this.bodyTx = 0; this.bodyTy = 0; this.bodyF = 3; this.bodyZ = .36;
    this.jit = [[0, 0, 0, 0], [0, 0, 0, 0]]; this.jitS = [0, 1].map(() => [0, 1, 2, 3].map(() => new Spring()));
    this.dilateS = new Spring(1); this.dilateTarget = 1;
    this.biasX = 0; this.biasY = 0; this.forceX = 0; this.forceY = 0; this.spiralSpeed = 7; this.spiralPhase = 0;
    this.tmpA = new Array(15); this.tmpB = new Array(15); this.tmpS = new Array(15);
    this.blinker.begin(now); this.idle.begin(now);
    this.compose();
  }
  setExpressionMix(a, b, t, intensity = 1, speed = 1) {
    const before = this.exprA;
    this.exprA = a; this.exprB = b; this.exprT = clamp01(t); this.exprIntensity = intensity; this.exprSpeed = speed;
    if (a === before) return;
    const k = clampf(intensity, 0, 1.3) * EXPRESSION_INTENSITY;
    for (const sh of this.shape) {
      if (a === E.SURPRISED) { sh[ES_HEIGHT].kick(1.6 * k); sh[ES_WIDTH].kick(.6 * k); }
      else if (a === E.ANGRY) { sh[ES_TOP].kick(2.2 * k); sh[ES_X].kick(.5 * k); }
      else if (a === E.HAPPY || a === E.LOVE) { sh[ES_Y].kick(-.9 * k); sh[ES_HEIGHT].kick(.5 * k); }
      else if (a === E.SQUINT || a === E.FOCUSED) sh[ES_WIDTH].kick(.5 * k);
    }
  }
  lookAt(x, y, speed = 1) { this.lookOwned = true; this.lookAtTime = this.now; this.gaze.lookAt(x, y, speed); }
  setOpenness(l, r, speed) { this.openS[0].target = l; this.openS[1].target = r; this.openSpeed = speed; }
  snapOpenness(v) { this.openS[0].snap(v); this.openS[1].snap(v); }
  setShapeAccent(eye, w, h, tilt = 0) {
    const a = this.accent[eye];
    a[0].target = clampf(w, .65, 1.2); a[1].target = clampf(h, .60, 1.2); a[2].target = clampf(tilt, -.18, .18);
  }
  targetShape(eye, out) {
    const right = eye === 1;
    mixInto(out, shapeOf(this.exprA, right), shapeOf(this.exprB, right), this.exprT);
    if (this.exprA === E.NEUTRAL && this.exprB === E.NEUTRAL && this.idle.quirk !== E.NEUTRAL)
      mixInto(out, out, shapeOf(this.idle.quirk, right), this.idle.quirkAmount);
    if (this.drowsy > 0) mixInto(out, out, shapeOf(E.SLEEPY, right), .7 * this.drowsy);
    return mixInto(out, NEUTRAL_SHAPE, out, this.exprIntensity * EXPRESSION_INTENSITY);
  }
  update(dt, t) {
    this.now = t;
    dt = clampf(dt, .0005, .12);
    const sdt = dt * ANIMATION_SPEED;
    this.clock += dt;
    if (this.lookOwned && this.now - this.lookAtTime > IDLE_RESUME_MS) this.lookOwned = false;
    this.idle.update(this.now, this.drowsy);
    if (!this.lookOwned) {
      // A clear tilt takes over the gaze; idle glances shrink around it.
      const roam = .8 * (1 - .6 * Math.min(1, Math.hypot(this.biasX, this.biasY)));
      this.gaze.lookAt(clampf(this.idle.gazeX * roam + this.biasX, -1, 1), clampf(this.idle.gazeY * roam + this.biasY, -1, 1), this.idle.fast ? 1.45 : 1);
      if (this.idle.bigJump && !this.blinker.b.active && this.R.chance(.3)) this.blinker.blink(this.now);
    }
    this.blinker.heavy = 1 + .7 * this.drowsy;
    this.blinker.pace = this.blinkPace * (1 + .5 * this.drowsy);
    this.blinker.update(this.now);
    const freq = PRESETS[this.exprA].f * EXPRESSION_BLEND_SPEED * this.exprSpeed, zeta = PRESETS[this.exprA].z;
    for (let i = 0; i < 2; ++i) {
      const target = this.targetShape(i, this.tmpA), sh = this.shape[i];
      for (let k = 0; k < 15; ++k) { sh[k].target = target[k]; sh[k].update(sdt, freq * SHAPE_RATE[k], zeta); }
      this.openS[i].update(sdt, 5 * this.openSpeed, this.openSpeed > 1.5 ? .6 : 1);
      for (const a of this.accent[i]) a.update(sdt, 8, .68);
    }
    this.gaze.update(sdt, this.now, this.drowsy);
    this.bodyX.target = this.bodyTx; this.bodyY.target = this.bodyTy;
    this.bodyX.update(sdt, this.bodyF, this.bodyZ, this.forceX); this.bodyY.update(sdt, this.bodyF, this.bodyZ, this.forceY);
    this.bodyX.pos = clampf(this.bodyX.pos, -INERTIA_LIMIT_X * S, INERTIA_LIMIT_X * S);
    this.bodyY.pos = clampf(this.bodyY.pos, -INERTIA_LIMIT_Y * S, INERTIA_LIMIT_Y * S);
    for (let i = 0; i < 2; ++i) for (let c = 0; c < 4; ++c) { const j = this.jitS[i][c]; j.target = this.jit[i][c]; j.update(sdt, 16, .8); }
    this.spiralPhase = (this.spiralPhase + this.spiralSpeed * dt) % (TAU * 64);
    this.dilateS.target = this.dilateTarget; this.dilateS.update(sdt, 2, .9);
    this.presence.update(sdt, 4.5, .9);
    this.joy = approach(this.joy, this.joyTarget, 3, dt);
    this.compose();
  }
  compose() {
    const clock = this.clock, seed = this.seed, gaze = this.gaze, joy = this.joy;
    const breath = 1.1 * Math.sin(clock * TAU / 3.8) + .35 * noise1(clock * .6, seed + 3);
    for (let i = 0; i < 2; ++i) {
      const s = this.tmpS, sh = this.shape[i];
      for (let k = 0; k < 15; ++k) s[k] = sh[k].pos;
      s[9] += .025 * joy; s[10] += .08 * joy; s[1] -= .045 * joy;
      s[2] *= this.accent[i][0].pos; s[3] *= this.accent[i][1].pos; s[4] += this.accent[i][2].pos;
      const side = i === 0 ? -1 : 1, inward = -side;
      const blink = clampf(this.blinker.amount[i], -.1, 1);
      const tremor = .012 * PUPIL_LIFE * (1 - joy);
      const gx = gaze.pupX[i].pos + gaze.sacX.pos + this.jitS[i][2].pos + tremor * noise1(clock * 23, seed + 41 + i);
      const gy = gaze.pupY[i].pos + gaze.sacY.pos + this.jitS[i][3].pos + tremor * noise1(clock * 21, seed + 51 + i);
      const tx = gaze.travX[i].pos + gaze.sacX.pos * .25, ty = gaze.travY[i].pos + gaze.sacY.pos * .25;
      const looking = this.presenceGazeGrowth ? smoothstep(.08, .80, Math.sqrt(tx * tx + ty * ty)) : 0;
      const attention = clamp01(Math.max(this.presence.pos, looking));
      const look = clampf(tx * side, -1, 1);
      const grow = 1 + CURIOUS_GROW * Math.max(0, look) - .4 * CURIOUS_GROW * Math.max(0, -look);
      const vx = gaze.travX[i].vel * MAX_EYE_MOVE_X * S + this.bodyX.vel;
      const vy = gaze.travY[i].vel * MAX_EYE_MOVE_Y * S + this.bodyY.vel;
      const sqx = clampf(Math.abs(vx) * (SQUASH_STRETCH / 1600), 0, .14), sqy = clampf(Math.abs(vy) * (SQUASH_STRETCH / 1600), 0, .14);
      const open = clampf(this.openS[i].pos, 0, 1.3);
      const wide = 1 + .5 * Math.max(0, open - 1) - .25 * Math.min(0, blink);
      let rx = EHW * s[2] * grow * (1 + ACTIVE_EYE_WIDTH_GROW * attention) * (1 + sqx - .5 * sqy);
      let ry = EHH * s[3] * grow * wide * (1 + ACTIVE_EYE_HEIGHT_GROW * attention) * (1 + sqy - .5 * sqx);
      rx = Math.min(rx, EHW * MAX_EXPRESSION_EXPANSION); ry = Math.min(ry, EHH * MAX_EYE_HEIGHT_EXPANSION);
      const c = clampf(1 - (1 - Math.max(0, blink)) * Math.min(open, 1), 0, 1), ce = c * c * (3 - 2 * c);
      const f = this.frame[i];
      f.cx = CX + side * EHS + s[0] * inward * EHW + tx * MAX_EYE_MOVE_X * S + this.bodyX.pos + this.jitS[i][0].pos;
      f.cy = CY + EYE_CENTER_Y - CY + s[1] * EHH + ty * MAX_EYE_MOVE_Y * S + breath + this.bodyY.pos + this.jitS[i][1].pos;
      f.rx = rx; f.ry = ry; f.tilt = s[4]; f.bend = s[5] * EHH;
      f.lidRound = clampf(.14 * ry, 2, 8);
      const T = s[6] + LID_FOLLOWS_GAZE * Math.max(0, gy), Ts = s[7], Tc = s[8] - LID_ARCH * Math.max(0, T);
      const B = s[9], Bc = s[10] - .5 * LID_ARCH * Math.max(0, B);
      const H2 = 2 * ry, iw = 1 / rx, rest = .5 * f.lidRound;
      const oTA = -ry - rest + H2 * (T + Tc), oTB = H2 * Ts * iw, oTC = -H2 * Tc * iw * iw;
      const oBA = ry + rest - H2 * (B + Bc), oBC = H2 * Bc * iw * iw;
      const gap = .5 * CLOSED_GAP, cY = CLOSE_LINE_Y * ry, cC = CLOSE_LINE_CURVE * ry * iw * iw;
      f.lidRound = mix(f.lidRound, .5, ce);
      f.topA = mix(oTA, cY - gap, ce); f.topB = mix(oTB, 0, ce); f.topC = mix(oTC, cC, ce);
      f.botA = mix(oBA, cY + gap, ce); f.botB = 0; f.botC = mix(oBC, cC, ce);
      const pulse = 1 + .07 * s[12] * Math.max(0, Math.sin(clock * TAU * 1.5)); // a beating heart
      const life = 1 + .035 * PUPIL_LIFE * (1 - joy) * noise1(clock * .25, seed + 61);
      let pr = PUPIL_SIZE * EHW * s[2] * grow * s[11] * smoothstep(.2, .45, s[11]) * pulse * life * clampf(this.dilateS.pos, .5, 1.4);
      pr *= 1 - smoothstep(.45, .72, c);
      const roomX = Math.max(0, rx - pr * .9) * MAX_PUPIL_MOVE, roomY = Math.max(0, ry - pr * .9) * MAX_PUPIL_MOVE;
      const openTop = Math.max(-ry, f.topA), openBottom = Math.min(ry, f.botA);
      f.pupilX = clampf(gx, -1.15, 1.15) * roomX;
      f.pupilY = clampf(gy, -1.15, 1.15) * roomY + .45 * (openTop + openBottom);
      f.pupilR = pr;
      f.pupilSX = 1 - .20 * Math.min(1, gx * gx);
      f.pupilSY = (1 - .14 * Math.min(1, gy * gy)) * (1 - .25 * ce);
      f.heart = s[12]; f.spiral = s[13]; f.spiralPhase = this.spiralPhase * side + i * 1.3; // the two spirals turn opposite ways
      fitToScreen(f);
    }
    this.separateEyes();
  }
  separateEyes() {
    const [a, b] = this.frame, dx = b.cx - a.cx, dy = b.cy - a.cy, distance = Math.sqrt(dx * dx + dy * dy);
    if (distance < .01) return;
    const ux = dx / distance, uy = dy / distance;
    let totalReach = 0;
    for (let i = 0; i < 2; ++i) {
      const f = this.frame[i], direction = i ? -1 : 1, mirror = f.rightEye ? -1 : 1;
      const ct = Math.cos(f.tilt), st = Math.sin(f.tilt);
      const A = direction * (ux * mirror * ct + uy * st), Bv = direction * (-ux * mirror * st + uy * ct);
      totalReach += Math.sqrt(f.rx * f.rx * A * A + f.ry * f.ry * Bv * Bv) + Math.max(0, Bv * f.bend);
    }
    const room = Math.max(1, distance - MIN_EYE_GAP * S);
    if (totalReach > room) { const k = room / totalReach; scaleFrame(a, k); scaleFrame(b, k); }
  }
}

// ---- ChargeFlow.h ----
function cfNoise(n) {
  n >>>= 0; n = (n ^ (n >>> 16)) >>> 0; n = Math.imul(n, 0x7feb352d) >>> 0; n = (n ^ (n >>> 15)) >>> 0;
  n = Math.imul(n, 0x846ca68b) >>> 0; n = (n ^ (n >>> 16)) >>> 0;
  return (n & 0xFFFFFF) * (1 / 16777216);
}
const cfSeed = (i, right) => (i * 977 + (right ? 131071 : 0)) >>> 0;
const cfSpeed = (i, right) => .8 + .45 * cfNoise(cfSeed(i, right));
const cfOffset = (i, right) => i / CHARGE_BUBBLES + (right ? .5 / CHARGE_BUBBLES : 0);
const cfTrip = (phase, i, right) => phase * cfSpeed(i, right) + cfOffset(i, right);
const cfLaunchedBefore = (phase, stop, i, right) => stop < 0 || Math.floor(cfTrip(phase, i, right)) <= Math.floor(cfTrip(stop, i, right));
function cfFinishPhase(stop) {
  let end = stop;
  for (let side = 0; side < 2; ++side) for (let i = 0; i < CHARGE_BUBBLES; ++i)
    end = Math.max(end, (Math.floor(cfTrip(stop, i, !!side)) + 1 - cfOffset(i, !!side)) / cfSpeed(i, !!side));
  return end;
}

// ---- EyeRenderer.cpp (purple/black palette: every pixel is a shade of the eye colour) ----
const GLOW_PX = GLOW_SIZE * S, BUBBLE_MERGE_PX = 5.5, BUBBLE_GLOW_PX = GLOW_PX / 3;
const STARFALL_COUNT = 5, STARFALL_LIGHT = .85;
const glowLut = new Float32Array(65);
for (let i = 0; i <= 64; ++i) {
  const d = i * (GLOW_PX / 64), fade = 1 - clamp01(d / GLOW_PX);
  glowLut[i] = GLOW_STRENGTH * (.52 * Math.exp(-d / (GLOW_PX * .18)) + .48 * Math.exp(-d * d / (GLOW_PX * GLOW_PX * .30))) * fade * fade;
}
const glowAt = d => d >= GLOW_PX ? 0 : glowLut[Math.trunc(Math.max(0, d) * (64 / GLOW_PX))];
const cover = d => clamp01(.5 - d);
const smoothRange = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
// Heart, about one unit tall, point at y = 0 (Inigo Quilez's sdHeart).
function sdHeart(x, y) {
  x = Math.abs(x);
  if (y + x > 1) { const ax = x - .25, ay = y - .75; return Math.sqrt(ax * ax + ay * ay) - .353553391; }
  const ay = y - 1, m = .5 * Math.max(x + y, 0), bx = x - m, by = y - m;
  const d = Math.sqrt(Math.min(x * x + ay * ay, bx * bx + by * by));
  return x - y < 0 ? -d : d;
}
const SPIRAL_TURNS = 2.4, SPIRAL_HALF_WIDTH = .25; // arms of the dizzy spiral across its radius, arm half width in turns
const smax = (a, b, k, invK) => { const h = Math.max(k - Math.abs(a - b), 0) * invK; return Math.max(a, b) + h * h * k * .25; };
const shade = a => { const i = Math.trunc(a * 255 + .5); return i < 0 ? 0 : i > 255 ? 255 : i; }; // EyeRenderer::eyeShade index

class Renderer {
  constructor() {
    this.fb = new Uint8Array(S * S);   // shade index per pixel (0 = black)
    this.rgb = new Uint8Array(256 * 3); // RGB565 shades of the eye colour, as the panel shows them
    this.eyeColor = -1; this.setEyeColor(EYE_COLOR);
    this.faceCharge = 0; this.faceChargePhase = 0; this.faceChargeStop = -1;
    this.alwaysOn = false; this.modeCue = 0; this.sparkleClock = 0;
    this.batteryPercent = -1; this.batteryMorph = 0; this.batteryCharging = false; this.batteryPhase = 0; this.batteryColor = EYE_COLOR;
    this.stars = Array.from({ length: 2 * STARFALL_COUNT }, () => ({ x: 0, y: 0, r: 0, invR: 0, reach: 0, light: 0 }));
    this.bubbles = [0, 1].map(() => Array.from({ length: CHARGE_BUBBLES }, () => ({ x: 0, y: 0, radius: 0, pad: 0, merge: false })));
    this.near = [];
  }
  setEyeColor(c) {
    if (c === this.eyeColor) return;
    this.eyeColor = c;
    const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
    for (let i = 0; i < 256; ++i) {
      const a = i / 255;
      const r5 = Math.min(31, Math.trunc(r * a * (31 / 255) + .5)), g6 = Math.min(63, Math.trunc(g * a * (63 / 255) + .5)), b5 = Math.min(31, Math.trunc(b * a * (31 / 255) + .5));
      this.rgb[i * 3] = Math.trunc(r5 * 255 / 31); this.rgb[i * 3 + 1] = Math.trunc(g6 * 255 / 63); this.rgb[i * 3 + 2] = Math.trunc(b5 * 255 / 31);
    }
  }
  renderEye(e, cx0, cy0, cx1, cy1, bubble) {
    let x0 = cx0, y0 = cy0, x1 = cx1, y1 = cy1;
    if (!bubble) { // EyeRenderer::bounds
      const c = Math.cos(e.tilt), s = Math.sin(e.tilt), ry = e.ry + Math.abs(e.bend), pad = 2 + GLOW_PX;
      const ex = Math.sqrt(e.rx * e.rx * c * c + ry * ry * s * s) + pad, ey = Math.sqrt(e.rx * e.rx * s * s + ry * ry * c * c) + pad;
      x0 = Math.max(x0, Math.floor(e.cx - ex)); y0 = Math.max(y0, Math.floor(e.cy - ey));
      x1 = Math.min(x1, Math.ceil(e.cx + ex)); y1 = Math.min(y1, Math.ceil(e.cy + ey));
    }
    if (x1 < x0 || y1 < y0 || e.rx < 1 || e.ry < 1) return;
    const fb = this.fb, rx = e.rx, ry = e.ry;
    const aperture = (Math.min(e.botA, ry) - Math.max(e.topA, -ry)) / (ry * 1.3);
    const glowGain = 1 - .09 * this.faceCharge * smoothRange(.18, .72, aperture) * (.5 + .5 * Math.sin(this.faceChargePhase * TAU));
    const bubbleMerge = bubble ? Math.min(BUBBLE_MERGE_PX, 2 * bubble.radius) : 1, invBubbleMerge = 1 / bubbleMerge;
    const iax = 1 / rx, iay = 1 / ry, iax2 = iax * iax, iay2 = iay * iay;
    const band = 1.6 / Math.min(rx, ry), bandOut = (1.6 + GLOW_PX) / Math.min(rx, ry);
    const qIn = (1 - band) * (1 - band), qOut = (1 + bandOut) * (1 + bandOut);
    const cs = Math.cos(e.tilt), sn = Math.sin(e.tilt), mirror = e.rightEye ? -1 : 1, bendK = e.bend * iax2;
    const k = Math.max(.5, e.lidRound), invK = 1 / k;
    const slopeT = Math.abs(e.topB) + 2 * Math.abs(e.topC) * rx, slopeB = Math.abs(e.botB) + 2 * Math.abs(e.botC) * rx;
    const reachT = (k + 1.5 + GLOW_PX) * Math.sqrt(1 + slopeT * slopeT), reachB = (k + 1.5 + GLOW_PX) * Math.sqrt(1 + slopeB * slopeB);
    const flatTop = Math.abs(e.topC) < 1e-7, flatBottom = Math.abs(e.botC) < 1e-7;
    const topNormal = 1 / Math.sqrt(1 + e.topB * e.topB), bottomNormal = 1 / Math.sqrt(1 + e.botB * e.botB);
    const pr = e.pupilR, pupil = pr > .4;
    const isx = 1 / Math.max(.05, e.pupilSX), isy = 1 / Math.max(.05, e.pupilSY), pScale = Math.min(e.pupilSX, e.pupilSY);
    const heart = clamp01(e.heart), spiral = clamp01(e.spiral);
    const heartS = pr * 1.35, invHeart = 1 / Math.max(.01, heartS), spiralR = pr * 1.06, invSpiralR = 1 / Math.max(.01, spiralR);
    const spiralPx = spiralR / SPIRAL_TURNS, spiralShift = e.spiralPhase / TAU;
    const reach = (spiral > 0 ? spiralR : heart > 0 ? heartS : pr) * Math.max(e.pupilSX, e.pupilSY) + 2, pcx = e.cx + e.pupilX, pcy = e.cy + e.pupilY;
    // Always-on starfall: little stars fall out of the middle of each pupil.
    const awakeMark = (this.alwaysOn ? 1 : clamp01(this.modeCue)) * (1 - heart) * (1 - spiral) * smoothRange(.2, .65, aperture) *
      (1 - smoothRange(0, .45, this.batteryMorph));
    let starCount = 0;
    if (awakeMark > 0 && pupil) {
      const clock = this.sparkleClock;
      for (let i = 0; i < STARFALL_COUNT; ++i) {
        const u = clock / (1.7 + .37 * i) + i * .29 + (e.rightEye ? .5 : 0), cycle = Math.floor(u), t = u - cycle;
        let h = (Math.imul(cycle | 0, 2654435761 | 0) ^ (i * 40503 + (e.rightEye ? 977 : 0))) >>> 0;
        h = (h ^ (h >>> 15)) >>> 0; h = Math.imul(h, 2246822519 | 0) >>> 0; h = (h ^ (h >>> 13)) >>> 0;
        const angle = (h & 1023) * (TAU / 1024), ca = Math.cos(angle), sa = Math.sin(angle);
        const size = Math.min(pr * .2, 2 + 1.1 * (.5 + .5 * Math.sin(clock * 9 + i * 2.1)));
        for (let ghost = 0; ghost < 2; ++ghost) {
          const tt = t - ghost * .07;
          if (tt <= 0) continue;
          const rho = .1 + .98 * tt * Math.sqrt(tt), px = rho * ca, py = rho * sa + .28 * tt * tt;
          let light = awakeMark * STARFALL_LIGHT * smoothRange(0, .15, t) * (1 - smoothRange(.8, 1, Math.sqrt(px * px + py * py)));
          if (ghost) light *= .38;
          if (light < .01) continue;
          const st = this.stars[starCount++];
          st.x = px * pr; st.y = py * pr; st.r = ghost ? size * .65 : size;
          st.invR = 1 / Math.max(.5, st.r); st.reach = st.r + 2.2 / Math.max(.05, pScale); st.light = light;
        }
      }
    }
    const bodyIdx = shade(.84), rim0 = glowAt(0) * glowGain;
    for (let y = y0; y <= y1; ++y) {
      const sy0 = y - CY, remain = RADIUS * RADIUS - sy0 * sy0;
      if (remain < 0) continue;
      const half = Math.sqrt(remain);
      const rowX0 = Math.max(x0, Math.ceil(CX - half)), rowX1 = Math.min(x1, Math.floor(CX + half));
      const line = y * S, dy = y - e.cy, uy = y - pcy, pupilRow = pupil && Math.abs(uy) < reach;
      for (let x = rowX0; x <= rowX1; ++x) {
        const dxm = (x - e.cx) * mirror, xi = dxm * cs + dy * sn, xx = xi * xi;
        const ly = dy * cs - dxm * sn - bendK * xx;
        const q = xx * iax2 + ly * ly * iay2;
        if (q >= qOut && !bubble) continue;
        let d = q >= qOut ? FAR : q <= qIn ? -FAR : .5 * (q - 1) / Math.sqrt(xx * iax2 * iax2 + ly * ly * iay2 * iay2);
        const uT = e.topA + e.topB * xi + e.topC * xx - ly, uB = ly - (e.botA + e.botB * xi + e.botC * xx);
        if (uT > -reachT) { const s1 = e.topB + 2 * e.topC * xi; d = smax(d, uT * (flatTop ? topNormal : 1 / Math.sqrt(1 + s1 * s1)), k, invK); }
        if (uB > -reachB) { const s2 = e.botB + 2 * e.botC * xi; d = smax(d, uB * (flatBottom ? bottomNormal : 1 / Math.sqrt(1 + s2 * s2)), k, invK); }
        const eyeDistance = d;
        if (bubble) {
          const bx = x - bubble.x, by = y - bubble.y;
          d = -smax(-d, -(Math.sqrt(bx * bx + by * by) - bubble.radius), bubbleMerge, invBubbleMerge);
        }
        if (d >= .5) { // the glow; brighter wins
          const gl = (bubble ? Math.max(glowAt(eyeDistance), glowAt(d * 3)) : glowAt(d)) * glowGain;
          if (gl > .004) { const v = shade(gl); if (v > fb[line + x]) fb[line + x] = v; }
          continue;
        }
        const aEye = cover(d);
        const surface = d <= -1.6 ? .84 : .84 + .16 * smoothRange(-1.6, -.35, d);
        const surfaceIdx = d <= -1.6 ? bodyIdx : shade(surface);
        const rim = aEye < 1 ? rim0 * (1 - aEye) : 0;
        const ux = x - pcx;
        if (!pupilRow || Math.abs(ux) >= reach) { fb[line + x] = aEye >= 1 ? surfaceIdx : shade(surface * aEye + rim); continue; }
        const sx = ux * isx, sy = uy * isy;
        let dP = (Math.sqrt(sx * sx + sy * sy) - pr) * pScale;
        if (heart > 0) dP += (sdHeart(ux * invHeart, -uy * invHeart + .55) * heartS - dP) * heart;
        if (spiral > 0) {
          const len = Math.sqrt(ux * ux + uy * uy), vv = len * invSpiralR * SPIRAL_TURNS - Math.atan2(uy, ux) / TAU - spiralShift;
          let fr = vv - Math.trunc(vv); if (fr < 0) fr += 1;
          dP += (Math.max((Math.abs(fr - .5) - SPIRAL_HALF_WIDTH) * spiralPx, len - spiralR) - dP) * spiral;
        }
        const aP = cover(dP);
        if (starCount && aP >= 1) {
          let light = 0;
          for (let i = 0; i < starCount; ++i) {
            const st = this.stars[i], ax = Math.abs(sx - st.x), ay = Math.abs(sy - st.y);
            if (ax >= st.reach || ay >= st.reach) continue;
            const dStar = (ax + ay + 1.5 * ax * ay * st.invR - st.r) * .7071 * pScale;
            light = Math.max(light, st.light * (cover(dStar) + .2 * cover(dStar - 1.4)));
          }
          if (light > 0) { fb[line + x] = shade(light * aEye + rim); continue; }
        }
        if (aP <= 0 && aEye >= 1) { fb[line + x] = surfaceIdx; continue; }
        if (aP >= 1 && aEye >= 1) { fb[line + x] = 0; continue; }
        fb[line + x] = shade(surface * (1 - aP) * aEye + rim);
      }
    }
  }
  chargingBubbles(e, out) {
    if (this.faceCharge <= .001 || e.ry < 1 || e.rx < 1) return 0;
    const aperture = (Math.min(e.botA, e.ry) - Math.max(e.topA, -e.ry)) / (1.3 * e.ry);
    const amount = this.faceCharge * smoothRange(.18, .72, aperture);
    if (amount <= .001) return 0;
    const right = e.rightEye, side = right ? 1 : -1, mirror = right ? -1 : 1;
    const cs = Math.cos(e.tilt), sn = Math.sin(e.tilt), bendK = e.bend / (e.rx * e.rx);
    const portX = CX, portY = CY + RADIUS - 8, phase = this.faceChargePhase;
    let count = 0;
    for (let i = 0; i < CHARGE_BUBBLES; ++i) {
      if (!cfLaunchedBefore(phase, this.faceChargeStop, i, right)) continue;
      const seed = cfSeed(i, right), trip = phase * cfSpeed(i, right) + i / CHARGE_BUBBLES + (right ? .5 / CHARGE_BUBBLES : 0);
      const cycle = Math.floor(trip), t = trip - cycle;
      const key = (Math.imul(seed, 2654435761 | 0) + Math.imul(cycle | 0, 40503)) >>> 0;
      const size = .65 + .7 * cfNoise(key), across = cfNoise(key + 1) * 2 - 1;
      const sway = 3 + 6 * cfNoise(key + 2), swayTurns = 1.2 + 1.3 * cfNoise(key + 3), launch = 1.5 + 5 * cfNoise(key + 4);
      const endR = 2.8 + 2.6 * size;
      const xi = across * .55 * e.rx, edge = e.ry * Math.sqrt(Math.max(0, 1 - xi * xi / (e.rx * e.rx)));
      const ly = Math.min(edge, e.botA + e.botB * xi + e.botC * xi * xi);
      const lyIn = ly - .8 * endR + bendK * xi * xi, lyEdge = ly + bendK * xi * xi;
      const targetX = e.cx + (xi * cs - lyIn * sn) * mirror, targetY = e.cy + xi * sn + lyIn * cs;
      const edgeX = e.cx + (xi * cs - lyEdge * sn) * mirror, edgeY = e.cy + xi * sn + lyEdge * cs;
      const u = 1 - t, startX = portX + side * launch;
      const bendX = startX + (targetX - startX) * .35 + side * 14, bendY = targetY + 38;
      let x = u * u * startX + 2 * u * t * bendX + t * t * targetX;
      let y = u * u * portY + 2 * u * t * bendY + t * t * targetY;
      x += sway * Math.sin(TAU * (swayTurns * t + cfNoise(key + 5))) * Math.sin(PI * t);
      const radius = (1.2 + (endR - 1.2) * t * Math.sqrt(t)) * amount * smoothRange(0, .08, t) * (1 - smoothRange(.88, 1, t));
      if (radius <= .25) continue;
      x = targetX + (x - targetX) * amount; y = targetY + (y - targetY) * amount;
      const ex = x - edgeX, ey = y - edgeY, reach = radius + BUBBLE_MERGE_PX + 3, merge = ex * ex + ey * ey < reach * reach;
      const b = out[count++];
      b.x = x; b.y = y; b.radius = radius; b.merge = merge;
      b.pad = merge ? BUBBLE_MERGE_PX + BUBBLE_GLOW_PX + 2 : BUBBLE_GLOW_PX + 1.5;
    }
    return count;
  }
  renderBubble(stream, count, index) {
    const bubble = stream[index], merge = 4, invMerge = 1 / merge, near = this.near, fb = this.fb;
    near.length = 0;
    for (let i = 0; i < count; ++i) {
      const dx = stream[i].x - bubble.x, dy = stream[i].y - bubble.y, reach = stream[i].radius + bubble.radius + bubble.pad + merge;
      if (dx * dx + dy * dy < reach * reach) near.push(stream[i]);
    }
    const r = bubble.radius + bubble.pad;
    const x0 = Math.max(0, Math.floor(bubble.x - r)), x1 = Math.min(S - 1, Math.ceil(bubble.x + r));
    const y0 = Math.max(0, Math.floor(bubble.y - r)), y1 = Math.min(S - 1, Math.ceil(bubble.y + r));
    const rim = glowAt(0);
    for (let y = y0; y <= y1; ++y) {
      const sy = y - CY, remain = RADIUS * RADIUS - sy * sy;
      if (remain < 0) continue;
      const half = Math.sqrt(remain), rowX0 = Math.max(x0, Math.ceil(CX - half)), rowX1 = Math.min(x1, Math.floor(CX + half));
      for (let x = rowX0; x <= rowX1; ++x) {
        let d = FAR;
        for (const n of near) { const bx = x - n.x, by = y - n.y; d = -smax(-d, -(Math.sqrt(bx * bx + by * by) - n.radius), merge, invMerge); }
        const a = d >= .5 ? glowAt(d * 3) : (.84 + .16 * smoothRange(-1.6, -.35, d)) * cover(d) + rim * (1 - cover(d));
        if (a > .004) { const v = shade(a); if (v > fb[y * S + x]) fb[y * S + x] = v; }
      }
    }
  }
  compose(source) {
    this.fb.fill(0);
    const m = this.batteryMorph;
    let eyes = source;
    // The readout: the eyes squeeze into one bar (the firmware's swirl is 0), then the reservoir fades in over them.
    if (m > 0) eyes = source.map((src, i) => {
      const f = { ...src }, shrinkY = (f.ry * (1 - m) + 22 * m) / f.ry;
      f.cx = CX + (f.cx - CX) * (1 - m) + (i ? 30 : -30) * m; f.cy = CY + (f.cy - CY) * (1 - m);
      f.rx = f.rx * (1 - m) + 46 * m; f.ry *= shrinkY;
      f.topA *= shrinkY; f.topC *= shrinkY; f.botA *= shrinkY; f.botC *= shrinkY; f.bend *= shrinkY;
      f.pupilR *= 1 - smoothRange(.05, .7, m);
      return f;
    });
    if (smoothRange(.35, 1, m) >= 1) return;
    const counts = [this.chargingBubbles(eyes[0], this.bubbles[0]), this.chargingBubbles(eyes[1], this.bubbles[1])];
    this.renderEye(eyes[0], 0, 0, S - 1, S - 1, null);
    this.renderEye(eyes[1], 0, 0, S - 1, S - 1, null);
    for (let i = 0; i < 2; ++i) for (let j = 0; j < counts[i]; ++j) {
      const b = this.bubbles[i][j];
      if (!b.merge) continue;
      const r = b.radius + b.pad;
      this.renderEye(eyes[i], Math.max(0, Math.floor(b.x - r)), Math.max(0, Math.floor(b.y - r)),
        Math.min(S - 1, Math.ceil(b.x + r)), Math.min(S - 1, Math.ceil(b.y + r)), b);
    }
    for (let i = 0; i < 2; ++i) for (let j = 0; j < counts[i]; ++j) if (!this.bubbles[i][j].merge) this.renderBubble(this.bubbles[i], counts[i], j);
  }
  // EyeRenderer::renderBattery: a luminous reservoir above the percentage, drawn over `out` (RGB floats).
  renderBattery(out, opacity) {
    const scale = .975 + .025 * opacity, tank = scale * 1.1, cx = CX - 3 * tank, cy = CY - 27 * scale;
    const c = this.batteryCharging ? BATTERY_CHARGING_COLOR : this.batteryColor, cr = (c >> 16) & 255, cg = (c >> 8) & 255, cb = c & 255;
    const hx = 88 * tank, hy = 42 * tank, inX = hx - 3 * tank, inY = hy - 3 * tank, pct = this.batteryPercent;
    const phase = Math.min(15, Math.trunc(this.batteryPhase * 16)) / 16, level = clamp01(pct / 100);
    const base = cy + inY - 2 * inY * level, wave = this.batteryCharging && level > 0 && level < 1 ? 2.5 * tank : 0;
    const surface = new Float32Array(S);
    for (let x = 0; x < S; ++x) surface[x] = base + wave * (.72 * Math.sin(TAU * phase + (x - cx) * .037) + .28 * Math.sin(TAU * phase * 2 - (x - cx) * .071));
    const over = (x, y, r, g, b, a) => {
      if (x < 0 || x >= S || y < 0 || y >= S || a <= 0) return;
      a = clamp01(a); const i = (y * S + x) * 3;
      out[i] += (r - out[i]) * a; out[i + 1] += (g - out[i + 1]) * a; out[i + 2] += (b - out[i + 2]) * a;
    };
    const breath = this.batteryCharging ? .92 + .08 * Math.cos(TAU * phase) : 1;
    for (let y = Math.trunc(cy - hy - 5); y <= Math.trunc(cy + hy + 5); ++y) {
      const outerSpan = roundedSpan(Math.min(Math.abs(y - cy), hy), hx, hy, 25 * tank), innerSpan = roundedSpan(y - cy, inX, inY, 22 * tank);
      const bottomShade = .64 + .16 * clamp01((cy + inY - y) / (2 * inY));
      for (let x = Math.trunc(cx - hx - 5); x <= Math.trunc(cx + hx + 5); ++x) {
        if (x < 0 || x >= S || y < 0 || y >= S) continue;
        const od = Math.max(Math.abs(x - cx) - outerSpan, Math.abs(y - cy) - hy);
        const outer = cover(od), inner = cover(Math.abs(x - cx) - innerSpan) * cover(Math.abs(y - cy) - inY);
        const liquid = pct > 0 ? inner * (pct >= 100 ? 1 : cover(surface[x] - y)) : 0;
        const meniscus = liquid * clamp01(1 - Math.abs(y - surface[x]) / (2 * tank));
        let br = breath * Math.max(0, outer - inner) + .045 * inner + bottomShade * liquid + .24 * meniscus;
        if (od > 0 && od < 5) br = Math.max(br, .19 * (1 - od / 5) * (1 - od / 5));
        if (br <= .002) continue;
        if (opacity >= .999) { const i = (y * S + x) * 3, k = clamp01(br); out[i] = cr * k; out[i + 1] = cg * k; out[i + 2] = cb * k; }
        else over(x, y, cr, cg, cb, opacity * clamp01(br));
      }
    }
    // Small drops rise through the volume and disappear into the meniscus.
    if (this.batteryCharging && pct > 0) for (let i = 0; i < 3; ++i) {
      let t = phase + i / 3; t -= Math.floor(t);
      const bx = cx + (-.48 + i * .48) * inX + 3 * tank * Math.sin(TAU * (phase + i * .23));
      const by = cy + inY - 4 * tank - t * Math.max(0, 2 * inY * level - 7 * tank), r = (1.5 + .4 * i) * tank * (1 - smoothRange(.82, 1, t));
      for (let y = Math.trunc(by - r - 1); y <= Math.trunc(by + r + 1); ++y) for (let x = Math.trunc(bx - r - 1); x <= Math.trunc(bx + r + 1); ++x) {
        if (x < 0 || x >= S || y < 0 || y >= S || y < surface[x]) continue;
        over(x, y, cr, cg, cb, opacity * .55 * cover(Math.hypot(x - bx, y - by) - r) * cover(roundRect(x - cx, y - cy, inX, inY, 22 * tank)));
      }
    }
    const capX = cx + hx + 5 * tank;
    for (let y = Math.trunc(cy - 11 * tank); y <= Math.trunc(cy + 11 * tank); ++y) for (let x = Math.trunc(capX - 3 * tank); x <= Math.trunc(capX + 3 * tank); ++x)
      over(x, y, cr, cg, cb, opacity * .85 * cover(roundRect(x - capX, y - cy, 2.5 * tank, 10 * tank, 2 * tank)));
    // The percentage in the firmware's own rounded figures, below the reservoir.
    const label = pct < 0 ? '--' : String(pct), chars = label.length, textScale = 1.5 * scale, smallScale = textScale * .72;
    const left = CX - ((chars * 28 - 2) * textScale + 7 * scale + 26 * smallScale) * .5, top = CY + 28 * scale;
    const ir = cr * .28 + 255 * .72, ig = cg * .28 + 255 * .72, ib = cb * .28 + 255 * .72;
    for (let ch = 0; ch <= chars; ++ch) {
      const index = ch === chars ? 11 : label[ch] === '-' ? 10 : label.charCodeAt(ch) - 48, sc = ch === chars ? smallScale : textScale;
      const origin = ch === chars ? left + (chars * 28 - 2) * textScale + 7 * scale : left + ch * 28 * textScale, ty = top + (35 * textScale - 35 * sc);
      for (let y = Math.trunc(ty); y <= Math.ceil(ty + 39 * sc); ++y) for (let x = Math.trunc(origin); x <= Math.ceil(origin + 25 * sc); ++x)
        over(x, y, ir, ig, ib, opacity * glyphAt(index, (x - origin) / sc, (y - ty) / sc));
    }
  }
}
function roundedSpan(y, hx, hy, r) {
  const a = Math.abs(y); if (a > hy + .5) return -FAR;
  const corner = Math.max(0, a - hy + r);
  return hx - r + Math.sqrt(Math.max(0, r * r - corner * corner));
}
function roundRect(x, y, hx, hy, r) {
  const qx = Math.abs(x) - hx + r, qy = Math.abs(y) - hy + r, ox = Math.max(qx, 0), oy = Math.max(qy, 0);
  return Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0) - r;
}

// ---- BatteryGlyphs.h: rounded monoline figures on a 26 x 40 grid (0-9, '-', '%') ----
const GW = 26, GH = 40, GLYPHS = Array.from({ length: 12 }, () => new Uint8Array(GW * GH));
{
  let px = 0, py = 0, g = 0;
  const move = (x, y) => { px = x; py = y; };
  const line = (x, y) => {
    const dx = x - px, dy = y - py, inv = 1 / (dx * dx + dy * dy + .00001);
    for (let iy = Math.floor(Math.min(py, y) - 3); iy <= Math.ceil(Math.max(py, y) + 3); ++iy)
      for (let ix = Math.floor(Math.min(px, x) - 3); ix <= Math.ceil(Math.max(px, x) + 3); ++ix) {
        if (ix < 0 || ix >= GW || iy < 0 || iy >= GH) continue;
        const t = Math.min(1, Math.max(0, ((ix - px) * dx + (iy - py) * dy) * inv)), ax = ix - px - t * dx, ay = iy - py - t * dy;
        const v = Math.trunc(Math.min(1, Math.max(0, 3 - Math.sqrt(ax * ax + ay * ay))) * 255 + .5);
        if (v > GLYPHS[g][iy * GW + ix]) GLYPHS[g][iy * GW + ix] = v;
      }
    px = x; py = y;
  };
  const curve = (cx, cy, x, y) => { const x0 = px, y0 = py; for (let i = 1; i <= 10; ++i) { const t = i * .1, u = 1 - t; line(u * u * x0 + 2 * u * t * cx + t * t * x, u * u * y0 + 2 * u * t * cy + t * t * y); } };
  g = 0; move(13, 4); curve(5, 4, 5, 20); curve(5, 35, 13, 35); curve(21, 35, 21, 20); curve(21, 4, 13, 4);
  g = 1; move(7, 10); line(14, 4); line(14, 35); move(7, 35); line(21, 35);
  g = 2; move(5, 10); curve(6, 4, 13, 4); curve(21, 4, 21, 11); curve(21, 16, 13, 23); line(5, 35); line(21, 35);
  g = 3; move(5, 6); curve(21, 0, 21, 12); curve(21, 19, 12, 19); curve(22, 19, 21, 28); curve(20, 39, 5, 33);
  g = 4; move(18, 35); line(18, 4); line(4, 25); line(23, 25);
  g = 5; move(21, 4); line(6, 4); line(5, 19); curve(23, 14, 21, 28); curve(20, 39, 5, 33);
  g = 6; move(20, 5); curve(4, 0, 5, 23); curve(5, 35, 13, 35); curve(22, 35, 21, 27); curve(21, 18, 13, 18); curve(5, 18, 5, 26);
  g = 7; move(5, 4); line(22, 4); line(10, 35);
  g = 8; move(13, 19); curve(5, 18, 5, 11); curve(5, 4, 13, 4); curve(21, 4, 21, 11); curve(21, 18, 13, 19); curve(4, 20, 5, 28); curve(5, 35, 13, 35); curve(21, 35, 21, 28); curve(22, 20, 13, 19);
  g = 9; move(6, 34); curve(22, 39, 21, 16); curve(21, 4, 13, 4); curve(4, 4, 5, 12); curve(5, 21, 13, 21); curve(21, 21, 21, 13);
  g = 10; move(6, 20); line(21, 20);
  g = 11; move(5, 35); line(21, 4);
  move(8, 6); curve(4, 6, 4, 10); curve(4, 14, 8, 14); curve(12, 14, 12, 10); curve(12, 6, 8, 6);
  move(18, 25); curve(14, 25, 14, 29); curve(14, 33, 18, 33); curve(22, 33, 22, 29); curve(22, 25, 18, 25);
}
function glyphAt(index, x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  if (ix < 0 || ix >= GW - 1 || iy < 0 || iy >= GH - 1) return 0;
  const fx = x - ix, fy = y - iy, p = GLYPHS[index], o = iy * GW + ix;
  return ((p[o] * (1 - fx) + p[o + 1] * fx) * (1 - fy) + (p[o + GW] * (1 - fx) + p[o + GW + 1] * fx) * fy) / 255;
}

// ---- EnvironmentBehavior.h: context edges (moved, settled, held up, a long rest) ----
const EV_NONE = 0, EV_MOVED = 1, EV_SETTLED = 2, EV_HELD_UP = 5, EV_LONG_REST = 7;
class Environment {
  constructor() { this.seeded = false; this.wasAttending = false; this.moving = false; this.hadMovement = false; this.longRestNoted = false; this.motionSince = null; this.quietSince = null; }
  feed(motion, stillMs, attending, now) {
    let event = EV_NONE;
    const note = e => { if (event === EV_NONE) event = e; };
    if (!this.seeded) { this.seeded = true; this.wasAttending = attending; }
    if (attending && !this.wasAttending) note(EV_HELD_UP);
    this.wasAttending = attending;
    if (motion > .28) {
      this.quietSince = null; this.motionSince ??= now;
      if (!this.moving && now - this.motionSince >= 160) { this.moving = this.hadMovement = true; note(EV_MOVED); }
    } else if (motion < .08) {
      this.motionSince = null; this.quietSince ??= now;
      if (this.moving && now - this.quietSince >= 600) { this.moving = false; note(EV_SETTLED); this.hadMovement = false; }
    } else this.motionSince = this.quietSince = null;
    if (this.hadMovement && stillMs > 1000 && motion < .08) { note(EV_SETTLED); this.hadMovement = this.moving = false; }
    if (stillMs < 200) this.longRestNoted = false;
    if (stillMs >= 18000 && !this.longRestNoted && !attending) { note(EV_LONG_REST); this.longRestNoted = true; }
    return event;
  }
}

// ---- CreatureAnimator.cpp ----
const M = { IDLE: 0, HAPPY: 1, SAD: 2, ANGRY: 3, DIZZY: 4, SLEEPY: 5, SURPRISED: 6, ANXIOUS: 7, WAKE_UP: 8, BATTERY: 9,
  BOOP: 10, PETTED: 11, SWIPING: 12, FOLLOWING: 13, CONFUSED: 14, SHY: 15, SHIVER: 16, LOVED: 17, UPSIDE_DOWN: 18,
  CURIOUS: 19, YAWN: 20, LOOK_AROUND: 21, WINK: 22, PLAYFUL: 23, STRETCH: 24, PEEK: 25, GIGGLE: 26, SNEEZE: 27,
  SASSY: 28, ALWAYS_ON: 29, AUTO_SLEEP: 30, RECENTER: 31 };
const PRIORITY = [0, 3, 3, 4, 6, 1, 5, 4, 2, 4, 4, 4, 4, 4, 3, 3, 2, 4, 4, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 0, 0, 0]; // priorityOf()
const ANGRY_ANIM_MS = 1900;
const WK_SLOW = 1, WK_FAST = 2, WK_BLINK = 4, WK_SQUINT = 8;
// {t, leftOpen, rightOpen, gazeX, gazeY, flags}
const WAKE_SCRIPTS = [
  [[0, 2, 2, 0, 0, 0], [420, 30, 3, 0, 0, WK_SLOW], [820, 32, 4, 0, 0, 0], [1050, 96, 92, 0, 6, WK_SLOW], [1800, 100, 98, -45, -6, 0],
    [2200, 100, 100, 52, -6, WK_FAST], [2550, 100, 100, 0, 0, 0], [2850, 100, 100, 0, 0, WK_BLINK], [3200, 100, 100, 0, 0, 0]],
  [[0, 2, 2, 0, 0, 0], [350, 45, 2, -15, 0, WK_SLOW], [820, 60, 4, -25, 5, 0], [1150, 100, 52, 10, -8, WK_SQUINT], [1800, 100, 70, 35, -10, 0],
    [2200, 100, 100, 0, 0, WK_SLOW], [2450, 100, 100, 0, 0, WK_BLINK], [2800, 100, 100, 0, 0, 0]],
  [[0, 2, 2, 0, 0, 0], [200, 116, 116, 0, 0, WK_FAST], [470, 108, 108, -55, 0, WK_FAST], [690, 106, 106, 55, -5, WK_FAST],
    [920, 100, 100, 0, 0, 0], [1180, 100, 100, 0, 0, WK_BLINK], [1500, 100, 100, 0, 0, 0]],
  [[0, 2, 2, 0, 10, 0], [450, 42, 36, 0, 15, WK_SLOW], [1150, 22, 17, 0, 15, WK_SLOW], [1700, 70, 64, -20, 10, WK_SLOW],
    [2400, 100, 98, -35, 0, WK_SLOW], [2900, 100, 100, 25, -4, 0], [3300, 100, 100, 0, 0, WK_BLINK], [3650, 100, 100, 0, 0, 0]],
];
const WAKE_STARTLED_INDEX = 2;
// The dizzy spin starts fast and winds down (radians).
const dizzyPhase = t => { const s = Math.max(0, t - .35); return TAU * (2.1 * s - .35 * s * s); };

class Creature {
  constructor(R, eyes, seed, now) {
    Object.assign(this, { R, eyes, seed, clock: 0, current: M.IDLE, previous: M.IDLE, moodStart: now, moodUntil: now, age: 0, prevAge: -1,
      intensity: 1, queued: M.IDLE, queuedAt: 0, queuedDuration: 0, queuedParam: 0, batteryReturn: M.IDLE, batteryReturnRemaining: 0,
      batteryDisplayPercent: -1, impactX: 1, impactY: 0, angrySquintUntil: 0, nextAngrySquint: 0, nextDartAt: 0, dartX: 0, dartY: 0,
      touchAngerProtected: false, touchAngerSince: 0, wakeVariant: 0, wakeScale: 1, wakeGazeScale: 1, wakeSwap: false,
      scriptGX: 0, scriptGY: 0, scriptGazeSpeed: 1, tiltX: 0, tiltY: 0, motionLevel: 0, lastNoticeAt: -1e9, ownedGaze: false,
      heldUp: false, heldSince: 0, stillMs: 0, lookSide: 1, pointerX: 0, pointerY: 0, pointerAt: -1e9, holdSince: 0,
      pointerHeld: false, upsideDown: false, upsideSince: 0, manualGazeZero: false, holdAnnoy: 0, angerResidue: 1, grumpy: 0,
      touchX: 120, touchY: 120, swipeX: 0, swipeY: 0, shakeLevel: 0, inertiaX: 0, inertiaY: 0, boopFar: -1,
      environment: new Environment(), reactedToEnvironment: false, lastEnvironmentAt: 0,
      charging: false, slowCharge: false, faceCharge: 0, chargeWasOn: false, alwaysOn: true, chargeStopPhase: -1, chargeDrainUntil: 0,
      colorR: (EYE_COLOR >> 16) & 255, colorG: (EYE_COLOR >> 8) & 255, colorB: EYE_COLOR & 255, blLevel: 0 });
    eyes.snapOpenness(.02); // starts shut; the wake script opens it
  }
  pauseActive(now) { return this.touchAngerProtected && now - this.touchAngerSince < TOUCH_ANGER_PAUSE_MS; }
  activeAt(now) { return this.current !== M.IDLE && now - this.moodUntil < 0; }
  batteryShowing(now) { return this.current === M.BATTERY && this.activeAt(now); }
  crossed(ms) { return this.prevAge < ms && this.age >= ms; }
  finishingCharge() { return !this.charging && this.clock / 3.2 < this.chargeDrainUntil; }
  // direct = caused by the user; it may interrupt anything except a dizzy spell.
  react(m, now, ms, direct = true) {
    if (this.pauseActive(now) || this.batteryShowing(now)) return false;
    if (!direct && this.activeAt(now) && (this.current === M.ALWAYS_ON || this.current === M.AUTO_SLEEP)) return false;
    if (this.activeAt(now) && this.current === M.DIZZY) { if (m !== M.DIZZY) return false; if (this.age < 1600) return true; }
    if (!direct && this.activeAt(now) && PRIORITY[m] < PRIORITY[this.current]) return false;
    this.queued = M.IDLE; this.enterMood(m, now, ms); return true;
  }
  reactPassive(m, now, ms) { if (this.activeAt(now)) return false; this.enterMood(m, now, ms, this.R.frand(.88, 1.04)); return true; }
  sustain(m, now, ms) { if (this.current !== m || !this.activeAt(now)) return false; if (this.moodUntil - (now + ms) < 0) this.moodUntil = now + ms; return true; }
  queue(m, at, ms, param = 0) { this.queued = m; this.queuedAt = at; this.queuedDuration = ms; this.queuedParam = param; }
  huff(amount, now) {
    if (this.pauseActive(now) || this.batteryShowing(now)) return;
    amount = clamp01(amount);
    if (this.activeAt(now) && this.current === M.DIZZY) return;
    this.queued = M.IDLE;
    this.enterMood(M.ANGRY, now, 450 + Math.trunc(900 * amount), .55 + .45 * amount);
    this.angerResidue = amount;
  }
  startTouchAngerPause(now) {
    if (this.batteryShowing(now)) return;
    this.touchAngerProtected = true; this.touchAngerSince = now; this.queued = M.IDLE; this.pointerHeld = false;
    this.shakeLevel = this.inertiaX = this.inertiaY = 0;
    this.enterMood(M.ANGRY, now, TOUCH_ANGER_PAUSE_MS);
  }
  showBattery(percent, now) {
    this.touchAngerProtected = false; this.pointerHeld = false;
    this.batteryDisplayPercent = percent < 0 ? -1 : Math.min(100, Math.max(0, percent));
    const resume = this.activeAt(now) && ![M.SWIPING, M.BATTERY, M.SLEEPY, M.WAKE_UP, M.DIZZY].includes(this.current);
    this.batteryReturn = resume ? this.current : M.IDLE;
    this.batteryReturnRemaining = resume ? this.moodUntil - now : 0;
    this.queued = M.IDLE;
    this.enterMood(M.BATTERY, now, BATTERY_SHOW_MS);
  }
  startWake(now, fromShake = false, touched = false) {
    const R = this.R;
    this.touchAngerProtected = false; this.manualGazeZero = false;
    if (fromShake) { this.wakeVariant = WAKE_STARTLED_INDEX; this.wakeScale = .8; }
    else {
      const r = R.frand();
      this.wakeVariant = touched ? (r < .4 ? WAKE_STARTLED_INDEX : r < .7 ? 0 : r < .85 ? 1 : 3) : (r < .45 ? 0 : r < .65 ? 1 : r < .80 ? 2 : 3);
      this.wakeScale = R.frand(.88, 1.15);
    }
    this.wakeGazeScale = R.frand(.8, 1.2) * (R.chance(.5) ? 1 : -1);
    this.wakeSwap = R.chance(.5);
    if (this.blLevel <= .01) this.eyes.snapOpenness(.02);
    const keys = WAKE_SCRIPTS[this.wakeVariant];
    this.queued = M.IDLE;
    this.enterMood(M.WAKE_UP, now, Math.trunc(keys[keys.length - 1][0] * this.wakeScale));
    if (fromShake) this.queue(M.DIZZY, this.moodUntil, DIZZY_ANIM_MS);
  }
  setPointer(x, y, now) {
    if (this.pauseActive(now)) return;
    this.manualGazeZero = false; this.pointerX = clampf(x, -1, 1); this.pointerY = clampf(y, -1, 1); this.pointerAt = now;
  }
  setPointerHeld(held, now) {
    if (this.pauseActive(now)) { this.pointerHeld = false; return; }
    if (held && !this.pointerHeld) this.holdSince = now;
    this.pointerHeld = held;
  }
  setUpsideDown(upside, now) { if (upside && !this.upsideDown) this.upsideSince = now; this.upsideDown = upside; }
  setHeldUp(held, now) { if (held && !this.heldUp) this.heldSince = now; this.heldUp = held; }
  // Double tap: the pose it is in right now is dead ahead (the reaction already playing goes on).
  centerGaze(now) {
    if (this.current === M.BATTERY || this.pauseActive(now)) return;
    this.pointerHeld = false; this.pointerX = this.pointerY = 0; this.pointerAt = now - 1300;
    this.holdAnnoy = 0; this.manualGazeZero = true;
    if (this.current === M.FOLLOWING) this.enterMood(M.IDLE, now, 0);
    this.ownedGaze = true; this.eyes.biasX = this.eyes.biasY = 0; this.eyes.lookAt(0, 0, 1.8);
  }
  showRecenter(now) { if (this.batteryShowing(now) || this.pauseActive(now)) return false; return this.reactPassive(M.RECENTER, now, RECENTER_ANIM_MS); }
  // Gravity-free device acceleration, m/s^2 on the screen (y down): moving right throws the eyes left.
  applyInertia(ax, ay) {
    const band = v => { const a = Math.abs(v) - .7; return a <= 0 ? 0 : Math.sign(v) * Math.min(a, 20); };
    this.inertiaX = band(ax); this.inertiaY = band(ay);
  }
  // A bump or a pick-up it noticed while calm: a quick widen and blink, no mood change.
  notice(level, now) {
    if (now - this.lastNoticeAt < 1200 || this.current === M.WAKE_UP) return;
    this.lastNoticeAt = now; level = clampf(level, .2, 1);
    for (const sh of this.eyes.shape) { sh[ES_HEIGHT].kick(1.4 * level); sh[ES_PUPIL].kick(-2 * level); }
    if (this.R.chance(.35)) this.eyes.blinker.blink(this.eyes.now, B_FAST);
  }
  // A hard jolt: throw the eyes the other way.
  impact(ax, ay) {
    const mag = Math.hypot(ax, ay);
    if (mag < .01) return;
    this.impactX = ax / mag; this.impactY = ay / mag;
    const strength = clampf(mag / 15, .4, 1.6) * 220;
    this.eyes.bodyX.kick(-this.impactX * strength); this.eyes.bodyY.kick(-this.impactY * strength);
  }
  shake(level) { this.shakeLevel = Math.max(this.shakeLevel, clampf(level, 0, 1.3)); }
  enterMood(m, now, ms, strength = 1) {
    const eyes = this.eyes, R = this.R;
    this.previous = this.current; this.current = m;
    // Anger never just switches off: the lids stay a little heavy, cooling over ANGER_COOLDOWN_S.
    if (this.previous === M.ANGRY && m !== M.ANGRY) this.grumpy = Math.max(this.grumpy, this.angerResidue);
    this.moodStart = now; this.moodUntil = now + ms; this.age = 0; this.prevAge = -1;
    this.intensity = R.frand(.88, 1.08) * strength;
    const push = (x, y) => { eyes.bodyX.kick(x); eyes.bodyY.kick(y); };
    switch (m) {
      case M.BOOP: {
        const nearEye = this.touchX < CX ? 0 : 1;
        this.boopFar = 1 - nearEye;
        eyes.shape[nearEye][ES_HEIGHT].kick(-5); eyes.shape[nearEye][ES_WIDTH].kick(1.6);
        push(-clampf((this.touchX - CX) / 100, -1, 1) * 90, -clampf((this.touchY - CY) / 100, -1, 1) * 70);
        break;
      }
      case M.DIZZY:
        for (const sh of eyes.shape) { sh[ES_HEIGHT].kick(-2.2); sh[ES_WIDTH].kick(1.4); }
        push(-this.impactX * 120, -this.impactY * 120);
        this.queue(M.ANGRY, now + DIZZY_ANIM_MS - 50, ANGRY_ANIM_MS);
        break;
      case M.ANGRY: this.nextAngrySquint = now + R.randMs(700, 1300); this.angrySquintUntil = 0; this.angerResidue = 1; break;
      case M.ANXIOUS: this.nextDartAt = now; break;
      case M.CURIOUS: case M.LOOK_AROUND: case M.PEEK: case M.GIGGLE: case M.SNEEZE: case M.SASSY: this.lookSide = R.chance(.5) ? 1 : -1; break;
      case M.WINK:
        this.lookSide = R.chance(.5) ? 1 : -1;
        eyes.blinker.wink(eyes.now, this.lookSide > 0 ? 1 : 0); push(-this.lookSide * 35, -22);
        break;
      case M.PLAYFUL: this.lookSide = R.chance(.5) ? 1 : -1; push(this.lookSide * 45, -90); break;
      case M.STRETCH: for (const sh of eyes.shape) { sh[ES_HEIGHT].kick(.9); sh[ES_WIDTH].kick(-.35); } break;
      case M.SURPRISED: push(0, -45); break;
      case M.HAPPY: case M.PETTED: case M.LOVED: push(0, -70); break; // a little hop
    }
  }
  update(dt, now) {
    const eyes = this.eyes, r = eyes.renderer;
    dt = clampf(dt, .0005, .12);
    this.clock += dt;
    const phase = this.clock / 3.2;
    if (this.chargeWasOn && !this.charging) {
      this.chargeStopPhase = (this.clock - dt) / 3.2;
      this.chargeDrainUntil = this.faceCharge > .01 ? cfFinishPhase(this.chargeStopPhase) : phase;
    }
    this.chargeWasOn = this.charging;
    const visualCharge = this.charging || this.finishingCharge();
    const c = visualCharge ? BATTERY_CHARGING_COLOR : EYE_COLOR; // BatteryState::color() at 100%
    // slow: just plugged in, so the green comes in over about two seconds rather than the firmware's half second.
    const colorSpeed = this.charging ? (this.slowCharge ? 1.5 : 4) : 3;
    this.colorR = approach(this.colorR, (c >> 16) & 255, colorSpeed, dt);
    this.colorG = approach(this.colorG, (c >> 8) & 255, colorSpeed, dt);
    this.colorB = approach(this.colorB, c & 255, colorSpeed, dt);
    r.setEyeColor((Math.trunc(this.colorR + .5) << 16) | (Math.trunc(this.colorG + .5) << 8) | Math.trunc(this.colorB + .5));
    this.updateMoodTimeline(now);
    this.updateFace(dt, now);
    let morph = 0;
    if (this.current === M.BATTERY) {
      morph = easeInOut(this.age / BATTERY_MORPH_MS) * (1 - easeInOut((this.age - (BATTERY_SHOW_MS - BATTERY_MORPH_MS)) / BATTERY_MORPH_MS));
    }
    // A near-full cell reads as full: 95-100% shows 100% and a full tank.
    r.batteryPercent = this.batteryDisplayPercent >= 95 ? 100 : this.batteryDisplayPercent;
    r.batteryMorph = morph; r.batteryCharging = this.charging; r.batteryColor = EYE_COLOR;
    r.batteryPhase = this.current === M.BATTERY ? (this.age % 1400) / 1400 : 0;
    this.faceCharge = approach(this.faceCharge, visualCharge ? 1 : 0, visualCharge ? (this.slowCharge && this.charging ? 1.5 : 5) : 3, dt);
    r.faceCharge = visualCharge ? this.faceCharge * (1 - morph) : 0; r.faceChargePhase = phase; r.faceChargeStop = this.charging ? -1 : this.chargeStopPhase;
    const cue = this.current === M.ALWAYS_ON || this.current === M.AUTO_SLEEP ? 1 - smoothstep(900, 1700, this.age) : 0;
    r.alwaysOn = this.alwaysOn; r.modeCue = cue; r.sparkleClock = eyes.clock;
    this.updateGaze(now);
    this.updateBody();
    this.updateEffects(dt);
    this.blLevel = this.current === M.WAKE_UP
      ? Math.max(this.blLevel, easeOut(this.age / (this.wakeVariant === WAKE_STARTLED_INDEX ? 150 : 380)))
      : Math.min(1, this.blLevel + dt * 5);
    eyes.update(dt, now);
    this.prevAge = this.age;
  }
  updateMoodTimeline(now) {
    if (this.touchAngerProtected && !this.pauseActive(now)) this.touchAngerProtected = false;
    if (this.queued !== M.IDLE && now - this.queuedAt >= 0) {
      const m = this.queued; this.queued = M.IDLE;
      if (m === M.BATTERY) this.showBattery(this.queuedParam, now); else this.enterMood(m, now, this.queuedDuration);
    }
    // Following a finger lasts as long as the finger stays down; upside down, as long as it stays so.
    if (this.current === M.FOLLOWING && this.pointerHeld && this.moodUntil - now < 250) this.moodUntil = now + 250;
    if (this.current === M.UPSIDE_DOWN && this.upsideDown && this.moodUntil - now < 250) this.moodUntil = now + 250;
    const build = ms => smoothstep(HOLD_ANGER_START_MS, HOLD_ANGER_FULL_MS, ms);
    this.holdAnnoy = Math.max(this.pointerHeld ? build(now - this.holdSince) : 0, this.upsideDown ? build(now - this.upsideSince) : 0);
    if (this.current !== M.IDLE && now - this.moodUntil >= 0) {
      if (this.current === M.BATTERY && this.batteryReturnRemaining) {
        const remaining = this.batteryReturnRemaining; this.batteryReturnRemaining = 0; this.enterMood(this.batteryReturn, now, remaining);
      } else this.enterMood(M.IDLE, now, 0);
    }
    this.age = now - this.moodStart;
    const attending = this.heldUp && now - this.heldSince > 1200;
    const event = this.environment.feed(this.motionLevel, this.stillMs, attending, now);
    // Only real context transitions launch larger scenes, never during another reaction.
    if (event !== EV_NONE && this.current === M.IDLE && (!this.reactedToEnvironment || now - this.lastEnvironmentAt >= 4500)) {
      this.reactedToEnvironment = true; this.lastEnvironmentAt = now;
      if (event === EV_MOVED) this.reactPassive(M.CURIOUS, now, 1300);
      else if (event === EV_LONG_REST) this.reactPassive(M.LOOK_AROUND, now, 2300);
      else if (event === EV_SETTLED) this.eyes.blinker.blink(this.eyes.now, B_NORMAL);
      else if (event === EV_HELD_UP) { this.eyes.blinker.blink(this.eyes.now, B_UNEVEN); this.eyes.lookAt(0, 0, .9); }
    }
    this.eyes.idle.liveliness = IDLE_LIVELINESS * (this.stillMs > 18000 ? 1.05 : 1); this.eyes.idle.eyeContact = attending ? .65 : 0;
  }
  updateFace(dt, now) {
    const eyes = this.eyes, age = this.age, sec = age / 1000, open = [1, 1];
    this.grumpy = approach(this.grumpy, 0, 3 / ANGER_COOLDOWN_S, dt);
    let e = E.NEUTRAL, b = E.NEUTRAL, t = 0, k = this.intensity, speed = 1, openSpeed = 1, blinkOK = true, scripted = false, pace = 1;
    const accent = (i, w, h, tilt) => eyes.setShapeAccent(i, w, h, tilt);
    for (let i = 0; i < 2; ++i) accent(i, 1, 1);
    switch (this.current) {
      case M.IDLE:
        k = 1;
        if (this.grumpy > .01) { b = E.ANNOYED; t = this.grumpy; } // still sulking after anger
        else if (this.heldUp && now - this.heldSince > 1200) { b = E.HAPPY; t = .10; } // looking at you, softly
        break;
      case M.HAPPY:
        e = E.HAPPY; pace = .9; speed = 1.35;
        for (let i = 0; i < 2; ++i) accent(i, 1.04, .94 + .05 * Math.sin(sec * TAU * 2.2 + i * .5));
        break;
      case M.SAD: e = E.SAD; pace = 1.35; break;
      case M.ANGRY:
        if (age < 110) { e = E.SQUINT; k = .4; speed = 2; } else e = E.ANGRY; // anticipation
        if (this.crossed(110)) { for (const sh of eyes.shape) sh[ES_TOP].kick(2); eyes.bodyY.kick(30); } // the lids slam
        if (age >= 110 && now - this.nextAngrySquint >= 0) {
          this.angrySquintUntil = now + this.R.randMs(180, 280); this.nextAngrySquint = now + this.R.randMs(900, 1700);
        }
        if (now - this.angrySquintUntil < 0) { open[0] = .82; open[1] = .80; openSpeed = 2; }
        pace = 1.25;
        break;
      case M.DIZZY:
        if (sec < 2) {
          e = E.DIZZY;
          open[0] = .90 + .07 * Math.sin(dizzyPhase(sec) * .5); open[1] = .96 + .06 * Math.sin(dizzyPhase(sec) * .5 + 2);
        } else { e = E.ANNOYED; k = .6; } // recovering, and already a little cross
        blinkOK = false;
        break;
      case M.SURPRISED:
        if (age < 100) { e = E.SQUINT; k = .65; speed = 2.5; for (let i = 0; i < 2; ++i) accent(i, 1.13, .72); }
        else {
          e = age < 700 ? E.SURPRISED : E.CURIOUS; speed = 1.7;
          for (let i = 0; i < 2; ++i) accent(i, age < 280 ? .92 : 1, age < 280 ? 1.16 : 1);
        }
        blinkOK = age > 700;
        break;
      case M.ANXIOUS: e = E.WORRIED; open[0] = open[1] = .92 + .07 * Math.sin(TAU * 5 * sec); openSpeed = 2; pace = .45; break;
      case M.BOOP:
        blinkOK = false; speed = 2; openSpeed = 2;
        if (age < 130) { e = E.SQUINT; k = .9; for (let i = 0; i < 2; ++i) accent(i, 1.12, i === this.boopFar ? .9 : .64); }
        else if (age < 350) { e = E.SURPRISED; k = .55; open[0] = 1.08; open[1] = 1.13; }
        else { e = E.NEUTRAL; b = E.HAPPY; t = .32; }
        if (this.crossed(420)) eyes.blinker.wink(eyes.now, this.boopFar);
        break;
      case M.PETTED:
        e = E.HAPPY; k *= 1.05; pace = 1.3;
        for (let i = 0; i < 2; ++i) accent(i, 1.04, .95 + .06 * Math.sin(sec * TAU * 1.4 + i * .7));
        break;
      case M.LOVED: e = E.LOVE; break;
      case M.SWIPING:
        // The trailing eye compresses slightly as the pair is pulled.
        if (age < 260) {
          if (this.swipeX > 0) open[0] = .8; else if (this.swipeX < 0) open[1] = .8; else open[0] = open[1] = .9;
          openSpeed = 2;
        }
        blinkOK = false;
        break;
      case M.FOLLOWING: e = E.NEUTRAL; b = E.ANGRY; t = this.holdAnnoy; k = 1; break;
      case M.CONFUSED: e = E.CONFUSED; break;
      case M.WINK: e = E.NEUTRAL; b = E.HAPPY; t = .12; speed = 1.4; break;
      case M.PLAYFUL:
        e = age < 180 ? E.SQUINT : E.HAPPY; speed = 1.8;
        for (let i = 0; i < 2; ++i) accent(i, 1.06, .91 + .10 * Math.sin(sec * TAU * 2 + i * .8), .05 * Math.sin(sec * TAU * 2));
        if (this.crossed(550)) eyes.blinker.wink(eyes.now, this.lookSide > 0 ? 1 : 0);
        break;
      case M.STRETCH: {
        e = age < 1000 ? E.SURPRISED : E.NEUTRAL; k = .55; speed = age < 1000 ? .7 : 1.3;
        const reach = Math.sin(PI * clamp01(sec / 1.7));
        open[0] = open[1] = 1 + .10 * reach;
        blinkOK = age > 1100;
        if (this.crossed(1200)) eyes.blinker.blink(eyes.now, B_FAST);
        for (let i = 0; i < 2; ++i) accent(i, .96, 1 + .14 * reach);
        break;
      }
      case M.PEEK: {
        const peeking = this.lookSide > 0 ? 1 : 0;
        blinkOK = false; openSpeed = 2; speed = 1.6;
        e = age < 180 ? E.SQUINT : age < 1000 ? E.CURIOUS : E.NEUTRAL;
        open[0] = open[1] = age < 180 ? .16 : 1;
        if (age >= 180 && age < 620) { open[peeking] = 1.10; open[1 - peeking] = .10; }
        accent(peeking, .98, 1.10, .08); accent(1 - peeking, 1.08, .85, -.05);
        if (this.crossed(1100)) eyes.blinker.blink(eyes.now, B_FAST);
        break;
      }
      case M.GIGGLE: {
        blinkOK = false; speed = 1.8;
        e = age < 150 ? E.NEUTRAL : age < 1250 ? E.HAPPY : E.NEUTRAL;
        const pulse = Math.max(0, Math.sin(TAU * 3 * (sec - .15))) * (1 - smoothstep(.95, 1.3, sec));
        for (let i = 0; i < 2; ++i) accent(i, 1 + .10 * pulse, 1 - .14 * pulse, .035 * Math.sin(sec * TAU * 3 + i));
        if (this.crossed(220) || this.crossed(520) || this.crossed(820)) { eyes.bodyX.kick(this.lookSide * 22); eyes.bodyY.kick(-110); }
        if (this.crossed(1300)) eyes.blinker.blink(eyes.now, B_FAST);
        break;
      }
      case M.SNEEZE:
        blinkOK = false; speed = 2.2; openSpeed = 2;
        if (age < 260) { e = E.SQUINT; open[0] = .5; open[1] = .4; for (let i = 0; i < 2; ++i) accent(i, 1.12, .72); }
        else if (age < 460) { e = E.SURPRISED; open[0] = open[1] = 1.16; for (let i = 0; i < 2; ++i) accent(i, .89, 1.18); }
        else if (age < 650) { e = E.SQUINT; open[0] = open[1] = .15; }
        else { e = E.CONFUSED; k = .65; }
        if (this.crossed(260)) eyes.bodyY.kick(-190);
        if (this.crossed(460)) eyes.bodyY.kick(130);
        if (this.crossed(850)) eyes.blinker.blink(eyes.now, B_FAST);
        break;
      case M.SASSY: {
        blinkOK = false; speed = 1.9; openSpeed = 1.8;
        e = age < 180 ? E.CURIOUS : age < 1000 ? E.ANNOYED : E.NEUTRAL;
        const raised = this.lookSide > 0 ? 1 : 0;
        if (age >= 180 && age < 1000) { open[raised] = 1.12; open[1 - raised] = .63; accent(raised, .96, 1.09, -.10); accent(1 - raised, 1.06, .87, .09); }
        if (this.crossed(1120)) eyes.blinker.wink(eyes.now, 1 - raised);
        break;
      }
      case M.ALWAYS_ON:
        scripted = true; blinkOK = false; speed = 2; openSpeed = 2;
        if (age < 160) { e = E.SQUINT; open[0] = open[1] = .35; }
        else if (age < 600) { e = E.SURPRISED; k = .5; open[0] = open[1] = 1.12; }
        else { e = E.NEUTRAL; b = E.HAPPY; t = .20; }
        if (this.crossed(620)) eyes.blinker.wink(eyes.now, 0);
        if (this.crossed(1020)) eyes.blinker.wink(eyes.now, 1);
        break;
      case M.RECENTER:
        // A quick focusing squeeze, a little open-eyed pop, then a soft landing; the gaze stays live.
        scripted = true; blinkOK = false; speed = 2.4; openSpeed = 3;
        if (age < 100) { open[0] = open[1] = .15; for (let i = 0; i < 2; ++i) accent(i, 1.06, .86); }
        else if (age < 240) { b = E.HAPPY; t = .18; open[0] = open[1] = 1.08; for (let i = 0; i < 2; ++i) accent(i, .96, 1.08); }
        else { b = E.HAPPY; t = .18 * (1 - smoothstep(240, 460, age)); }
        break;
      case M.AUTO_SLEEP:
        scripted = true; blinkOK = false; speed = 1.5; openSpeed = 1.5;
        b = E.SLEEPY; t = age < 700 ? .35 : 0; open[0] = open[1] = age < 240 ? 1 : age < 600 ? .08 : 1;
        break;
      case M.UPSIDE_DOWN: e = E.WORRIED; b = E.ANGRY; t = this.holdAnnoy; k = 1; break; // worried, then cross, then furious
      case M.SHY: e = E.WORRIED; k *= .7; open[0] = .62; open[1] = .52; break;
      case M.SHIVER: e = E.SQUINT; k *= .8; break;
      case M.CURIOUS: e = E.CURIOUS; break;
      case M.LOOK_AROUND: b = E.CURIOUS; t = .35; break;
      case M.YAWN:
        // Lids get heavy, the eyes squeeze shut in a big yawn, then a slow blink.
        blinkOK = false;
        if (age < 450) { e = E.SLEEPY; k = .7; open[0] = open[1] = .85; openSpeed = .6; }
        else if (age < 1250) { e = E.SQUINT; k = 1; open[0] = open[1] = .3; openSpeed = .45; }
        else { e = E.SLEEPY; k = .35; openSpeed = .5; }
        if (this.crossed(450)) for (const sh of eyes.shape) sh[ES_WIDTH].kick(1.2);
        if (this.crossed(1500)) eyes.blinker.blink(eyes.now, B_SLOW);
        break;
      case M.BATTERY: scripted = true; blinkOK = false; k = 1; openSpeed = .8; break; // the renderer warps these open eyes into one bar
      case M.WAKE_UP: {
        scripted = true; blinkOK = false;
        const keys = WAKE_SCRIPTS[this.wakeVariant];
        let key = 0;
        for (let i = 0; i < keys.length; ++i) {
          const at = Math.trunc(keys[i][0] * this.wakeScale);
          if (age >= at) key = i;
          if ((keys[i][5] & WK_BLINK) && this.crossed(at)) eyes.blinker.blink(eyes.now, B_FAST);
        }
        const w = keys[key];
        let lo = w[1] / 100, ro = w[2] / 100;
        if (this.wakeSwap) [lo, ro] = [ro, lo];
        open[0] = lo; open[1] = ro;
        e = (w[5] & WK_SQUINT) ? E.CONFUSED : E.NEUTRAL; k = 1;
        this.scriptGX = w[3] / 100 * this.wakeGazeScale; this.scriptGY = w[4] / 100;
        if (w[5] & WK_SLOW) { openSpeed = .28; this.scriptGazeSpeed = .55; }
        else if (w[5] & WK_FAST) { openSpeed = 1.7; this.scriptGazeSpeed = 2; }
        else { openSpeed = .65; this.scriptGazeSpeed = 1; }
        break;
      }
    }
    // Being shaken: the eyes widen in alarm.
    if (this.shakeLevel > .01 && !scripted) {
      const a = Math.min(this.shakeLevel, 1);
      open[0] *= 1 + .14 * a; open[1] *= 1 + .14 * a;
      if (e === E.NEUTRAL && b === E.NEUTRAL) { b = E.SURPRISED; t = .6 * a; }
    }
    eyes.setExpressionMix(e, b, t, k, speed);
    const joyfulRest = this.current === M.IDLE || this.current === M.HAPPY || this.current === M.PETTED || this.current === M.CURIOUS ||
      (this.current === M.FOLLOWING && this.holdAnnoy < .05);
    eyes.joyTarget = clamp01(joyfulRest && this.grumpy < .1 && this.shakeLevel < .1 ? this.faceCharge : 0);
    eyes.setOpenness(open[0], open[1], openSpeed);
    eyes.blinker.allowed = blinkOK;
    eyes.blinkPace = pace * (this.grumpy > .3 ? 1.2 : 1);
    eyes.drowsy = 0; // always-on: StarFace.ino keeps drowsiness at zero
  }
  updateGaze(now) {
    const eyes = this.eyes, cur = this.current, age = this.age, tiltX = this.tiltX, tiltY = this.tiltY;
    eyes.biasX = this.touchAngerProtected ? 0 : tiltX; eyes.biasY = this.touchAngerProtected ? 0 : tiltY;
    const awake = !(cur === M.WAKE_UP && age < 1200), expressive = cur !== M.IDLE && cur !== M.BATTERY, expand = awake && cur !== M.BATTERY;
    eyes.presence.target = expand ? Math.max(this.motionLevel, expressive ? .75 : 0) : 0; eyes.presenceGazeGrowth = expand;
    // Interested pupils: a little wider while something is going on.
    eyes.dilateTarget = 1 + .08 * Math.min(1, Math.hypot(tiltX, tiltY) + (this.pointerHeld ? .6 : 0) + (this.heldUp ? .6 : 0));
    const usePointer = this.pointerHeld || (now - this.pointerAt < 1300 &&
      (cur === M.HAPPY || cur === M.BOOP || cur === M.PETTED || cur === M.SWIPING || cur === M.FOLLOWING || cur === M.LOVED));
    let own = usePointer, gx = this.pointerX, gy = this.pointerY, speed = 1.3;
    const side = this.lookSide;
    switch (cur) {
      case M.IDLE: if (!usePointer && Math.abs(tiltX) + Math.abs(tiltY) > .10) { own = true; gx = tiltX; gy = tiltY; speed = 1.55; } break;
      case M.SAD: own = true; gx = 0; gy = .72; speed = .35; break;
      case M.SHY: { own = true; gx = -.85; gy = .2; speed = .8; const cycle = age % 1700; if (age > 600 && cycle > 1100 && cycle < 1450) gx = -.25; break; }
      case M.ANGRY: own = true; gx = .05 * noise1(this.clock * .8, this.seed + 5); gy = -.12; speed = 1.3; break;
      case M.ANXIOUS:
        if (now - this.nextDartAt >= 0) { this.dartX = this.R.frand(-.75, .75); this.dartY = this.R.frand(-.55, -.15); this.nextDartAt = now + this.R.randMs(110, 240); }
        own = true; gx = this.dartX; gy = this.dartY; speed = 2; break;
      case M.SURPRISED: own = true; gx = age < 420 ? 0 : age < 650 ? -.45 : age < 850 ? .4 : 0; gy = -.08; speed = 2.2; break;
      case M.DIZZY: {
        own = true; gx = gy = 0; speed = 1.3;
        const t = age / 1000;
        if (t > 2) { // struggles to centre, overshooting once or twice
          if (t < 2.15) { gx = -.38; gy = .14; } else if (t < 2.38) { gx = .28; gy = -.06; } else if (t < 2.58) { gx = -.10; gy = .03; }
          speed = .8;
        }
        break;
      }
      case M.WAKE_UP: own = true; gx = this.scriptGX; gy = this.scriptGY; speed = this.scriptGazeSpeed; break;
      case M.ALWAYS_ON: case M.AUTO_SLEEP: own = true; gx = gy = 0; speed = 1.8; break;
      case M.RECENTER: own = true; gx = tiltX; gy = tiltY; speed = 1.8; break;
      case M.BATTERY: own = true; gx = gy = 0; speed = .9; break;
      case M.CONFUSED: own = true; gx = .35; gy = -.4; speed = .8; break;
      case M.CURIOUS: own = true; gx = .6 * side; gy = -.18; speed = .9; break;
      case M.WINK: own = true; gx = .18 * side; gy = -.05; speed = 1.6; break;
      case M.PLAYFUL: own = true; speed = 1.8; gx = age < 450 ? .55 * side : age < 950 ? -.45 * side : 0; gy = -.15; break;
      case M.STRETCH: own = true; gx = 0; gy = age < 1000 ? -.55 : 0; speed = 1.1; break;
      case M.PEEK: own = true; gx = age < 180 ? 0 : age < 620 ? .6 * side : age < 1000 ? -.3 * side : 0; gy = age < 180 ? .2 : -.15; speed = 1.9; break;
      case M.GIGGLE: own = true; gx = .12 * Math.sin(age * .012); gy = -.12; speed = 1.5; break;
      case M.SNEEZE: own = true; gx = 0; gy = age < 260 ? -.22 : age < 650 ? .12 : 0; speed = 2; break;
      case M.SASSY:
        own = true; speed = 2.1;
        gx = age < 300 ? .65 * side : age < 540 ? -.6 * side : age < 1000 ? .2 * side : 0;
        gy = age < 540 ? -.08 : age < 1000 ? -.68 : 0; break;
      case M.YAWN: own = true; gx = 0; gy = age < 1250 ? -.35 : 0; speed = .5; break;
      case M.LOOK_AROUND: // one side, the other, up, then back to you
        own = true; speed = 1.6;
        if (age < 650) { gx = -.85 * side; gy = -.1; } else if (age < 1350) { gx = .85 * side; gy = -.2; } else if (age < 1850) { gx = -.3 * side; gy = -.6; } else gx = gy = 0;
        break;
      case M.SWIPING: own = true; gx = this.swipeX; gy = this.swipeY; speed = 1.5; break;
    }
    // A new turn redirects spontaneous looks; touch and scripted sequences keep their own gaze.
    const motionResponsive = cur !== M.WAKE_UP && cur !== M.BATTERY && cur !== M.DIZZY && cur !== M.ALWAYS_ON && cur !== M.AUTO_SLEEP;
    if (motionResponsive && !this.touchAngerProtected && !usePointer && (Math.abs(tiltX) + Math.abs(tiltY) > .40 || this.motionLevel > .12)) {
      gx = tiltX; gy = tiltY; own = true; speed = Math.max(speed, 1.6);
    }
    if (this.manualGazeZero && cur === M.IDLE && !usePointer) { own = true; gx = tiltX; gy = tiltY; speed = Math.max(speed, 1.8); }
    if (own) eyes.lookAt(gx, gy, speed);
    else if (this.ownedGaze) eyes.lookOwned = false; // lookAround(): tilt and idle looks take over at once
    this.ownedGaze = own;
    eyes.gaze.sacOn = cur !== M.DIZZY && cur !== M.BATTERY && !(cur === M.WAKE_UP && age < 900) && !this.touchAngerProtected && cur !== M.RECENTER;
    eyes.gaze.tense = cur === M.ANGRY || cur === M.ANXIOUS;
  }
  updateBody() {
    const t = this.age / 1000, age = this.age, side = this.lookSide;
    let tx = 0, ty = 0, f = 3, z = .36;
    switch (this.current) {
      case M.IDLE: tx = .9 * Math.sin(this.clock * TAU / 5.3) + this.tiltX * this.motionLevel * 2.5; ty = .8 * Math.sin(this.clock * TAU / 4.1); f = 2.8; z = .8; break;
      case M.RECENTER: ty = age < 100 ? 2 : age < 240 ? -2 : 0; f = 7; z = .8; break;
      case M.WINK: tx = -side * 3.5 * Math.sin(PI * clamp01(t / .76)); ty = -1.8; f = 5; z = .65; break;
      case M.PLAYFUL: tx = 6.5 * Math.sin(TAU * 2 * t) * (1 - smoothstep(.85, 1.6, t)); ty = -6 * Math.max(0, Math.sin(TAU * 2 * t)); f = 6; z = .48; break;
      case M.STRETCH: ty = -4 * Math.sin(PI * clamp01(t / 1.7)); f = 3.2; z = .8; break;
      case M.PEEK: tx = side * (age < 180 ? -2 : age < 620 ? 7 : age < 1000 ? -2 : 0); ty = age < 180 ? 5 : age < 620 ? -4 : 0; f = 5.5; z = .60; break;
      case M.GIGGLE:
        tx = 3 * Math.sin(TAU * 3 * t) * (1 - smoothstep(1, 1.5, t));
        ty = -5.5 * Math.max(0, Math.sin(TAU * 3 * (t - .15))) * (1 - smoothstep(1, 1.5, t)); f = 7; z = .55; break;
      case M.SNEEZE: ty = age < 260 ? 4 : age < 460 ? -7 : age < 650 ? 4 : 0; f = 6.5; z = .58; break;
      case M.SASSY: tx = side * (age < 540 ? 4 : age < 1000 ? -3 : 0); ty = age < 1000 ? -2 : 0; f = 5; z = .68; break;
      case M.FOLLOWING: if (this.pointerHeld) { tx = this.pointerX * 2.5; ty = this.pointerY * 2; } break;
      case M.SWIPING: // pulled with the finger, then released into a springy rebound
        if (age < 260) { const u = easeOut(age / 260); tx = this.swipeX * 15 * u; ty = this.swipeY * 12 * u; }
        f = 4.5; z = .32; break;
      case M.PETTED: tx = 2.2 * Math.sin(TAU * .45 * t); ty = .8 * Math.sin(TAU * .9 * t); f = 2; z = .9; break;
      case M.HAPPY: case M.LOVED: {
        const fade = 1 - .5 * smoothstep(0, this.moodUntil - this.moodStart, age);
        ty = -3.5 * Math.max(0, Math.sin(TAU * 2.2 * t)) * fade; f = 6; z = .42; break;
      }
      case M.BOOP:
        f = 4; z = .3;
        if (this.crossed(55) && this.boopFar >= 0) { this.eyes.shape[this.boopFar][ES_HEIGHT].kick(-3); this.eyes.shape[this.boopFar][ES_WIDTH].kick(.8); }
        break;
    }
    const eyes = this.eyes;
    eyes.bodyTx = tx; eyes.bodyTy = ty; eyes.bodyF = f; eyes.bodyZ = z;
    eyes.forceX = -this.inertiaX * INERTIA_GAIN; eyes.forceY = -this.inertiaY * INERTIA_GAIN;
  }
  updateEffects(dt) {
    const eyes = this.eyes, jit = eyes.jit, t = this.age / 1000, clock = this.clock, seed = this.seed, cur = this.current;
    for (let i = 0; i < 2; ++i) jit[i][0] = jit[i][1] = jit[i][2] = jit[i][3] = 0;
    if (cur === M.GIGGLE) {
      const env = smoothstep(.12, .25, t) * (1 - smoothstep(1.05, 1.4, t));
      for (let i = 0; i < 2; ++i) jit[i][1] += 1.5 * env * Math.sin(TAU * 3 * t + i * .7);
    } else if (cur === M.SNEEZE && this.age >= 260 && this.age < 700) {
      const env = 1 - smoothstep(.46, .70, t);
      for (let i = 0; i < 2; ++i) { jit[i][0] += (i === 0 ? -1 : 1) * 3 * env; jit[i][1] += 2 * env * Math.sin(TAU * 7 * t); }
    }
    if (cur === M.DIZZY) {
      for (let i = 0; i < 2; ++i) { // wobble along the impact axis with decaying amplitude
        const ti = t - i * .03, amp = 7 * Math.exp(-Math.max(0, ti - .08) / .28) * smoothstep(0, .08, ti);
        const s1 = Math.sin(TAU * 6.5 * ti), s2 = Math.sin(TAU * 5.1 * ti + 1);
        jit[i][0] += amp * (this.impactX * s1 - this.impactY * .35 * s2);
        jit[i][1] += amp * (this.impactY * s1 + this.impactX * .35 * s2);
      }
      // Each eye circles slightly out of phase, the circles shrinking.
      const env = smoothstep(.35, .75, t) * (1 - smoothstep(1.85, 2.3, t)), u = clamp01((t - .35) / 1.95), phase = dizzyPhase(t);
      const radius = mix(10, 3, u) * env, pupilRadius = mix(.6, .25, u) * env;
      jit[0][0] += Math.cos(phase) * radius; jit[0][1] += Math.sin(phase) * radius * .8;
      jit[1][0] += Math.cos(phase + .9) * radius * .85; jit[1][1] += Math.sin(phase + .9) * radius * .68;
      jit[0][2] += Math.cos(1.6 - phase * 1.3) * pupilRadius; jit[0][3] += Math.sin(1.6 - phase * 1.3) * pupilRadius * .85;
      jit[1][2] += Math.cos(2.5 - phase * 1.3) * pupilRadius; jit[1][3] += Math.sin(2.5 - phase * 1.3) * pupilRadius * .85;
      // The spirals spin fast at first and wind down with the tumble.
      eyes.spiralSpeed = 1.6 * TAU * Math.max(.4, 2.1 - .7 * Math.max(0, t - .35)) + (t < .4 ? 9 : 0);
    } else if (cur === M.SHIVER) {
      for (let i = 0; i < 2; ++i) {
        jit[i][0] = 2.4 * Math.sin(TAU * 11 * clock + i * .6) * (.7 + .3 * noise1(clock * 3, seed + i));
        jit[i][1] = .6 * Math.sin(TAU * 13 * clock + i);
      }
    } else if (cur === M.ANXIOUS) jit[0][0] = jit[1][0] = 2.5 * Math.sin(TAU * 8.7 * clock);
    // Being shaken: both eyes rattle about (a little out of step) and the pupils jiggle, then settle.
    this.shakeLevel = approach(this.shakeLevel, 0, 3.5, dt);
    if (this.shakeLevel > .01) {
      const a = this.shakeLevel;
      for (let i = 0; i < 2; ++i) {
        jit[i][0] += a * 6 * noise1(clock * 13 + i * 3.1, seed + 61 + i); jit[i][1] += a * 4.5 * noise1(clock * 11 + i * 1.7, seed + 71 + i);
        jit[i][2] += a * .55 * noise1(clock * 9 + i, seed + 81 + i); jit[i][3] += a * .40 * noise1(clock * 8 + i, seed + 91 + i);
      }
    }
    // Held on (or upside down) for too long: it trembles with rage.
    if ((cur === M.FOLLOWING || cur === M.UPSIDE_DOWN) && this.holdAnnoy > .6) {
      const a = (this.holdAnnoy - .6) / .4;
      for (let i = 0; i < 2; ++i) {
        jit[i][0] += 1.8 * a * noise1(clock * 17 + i * 2.3, seed + 101 + i);
        jit[i][1] += 1.0 * a * noise1(clock * 15 + i * 1.1, seed + 111 + i);
      }
    }
    if (!this.touchAngerProtected && (cur === M.ANGRY || cur === M.ANXIOUS))
      for (let i = 0; i < 2; ++i) { jit[i][2] += .05 * noise1(clock * 9, seed + 11 + i); jit[i][3] += .04 * noise1(clock * 9, seed + 21 + i); }
  }
}

// ---- ShakeDetector.h (awake: a steady back-and-forth shake; turning alone never counts) ----
const SK_NONE = 0, SK_STROKE = 1, SK_STARTLE = 2, SK_DIZZY = 3;
class Shaker {
  constructor() { this.strength = 0; this.strokes = 0; this.dir = [0, 0, 0]; this.swingDir = [0, 0, 0]; this.swings = 0;
    this.last = null; this.lastStrokeAt = -1e9; this.lastBusyAt = -1e9; this.shakingSince = null; this.lastStrongAt = 0; this.lastSwingAt = -1e9; }
  feed(lin, now) {
    const dt = this.last === null ? .025 : Math.min(.1, (now - this.last) / 1000);
    this.last = now;
    const jolt = Math.hypot(lin[0], lin[1], lin[2]), dot = d => lin[0] * d[0] + lin[1] * d[1] + lin[2] * d[2];
    this.strength += (Math.max(0, jolt - SHAKE_NOISE_MS2) - this.strength) * (1 - Math.exp(-dt / .35));
    if (this.strokes && now - this.lastStrokeAt > SHAKE_GAP_MS) this.strokes = 0; // the shake paused
    let ev = SK_NONE;
    if (this.strength > 1 || jolt > SHAKE_NOISE_MS2 * 1.5) this.lastBusyAt = now;
    if (jolt > SHAKE_STROKE_MS2 && now - this.lastStrokeAt > 60 && (this.strokes === 0 || dot(this.dir) < 0)) {
      ++this.strokes; this.dir = lin.slice(); this.lastStrokeAt = now;
      ev = this.strokes === 2 ? SK_STARTLE : SK_STROKE;
    }
    if (this.strength > SHAKE_DIZZY_STRENGTH) { if (this.shakingSince === null) { this.shakingSince = now; this.swings = 0; } this.lastStrongAt = now; }
    else if (this.shakingSince !== null && now - this.lastStrongAt > SHAKE_DIZZY_DROPOUT_MS) { this.shakingSince = null; this.swings = 0; }
    if (this.shakingSince !== null && jolt > SHAKE_NOISE_MS2 + SHAKE_DIZZY_STRENGTH && now - this.lastSwingAt > 60 && (this.swings === 0 || dot(this.swingDir) < 0)) {
      ++this.swings; this.swingDir = lin.slice(); this.lastSwingAt = now;
    }
    // Swings must keep coming: a shake that stopped no longer counts.
    if (this.shakingSince !== null && this.swings && now - this.lastSwingAt > SHAKE_DIZZY_DROPOUT_MS + 100) { this.shakingSince = null; this.swings = 0; }
    if (this.shakingSince !== null && now - this.shakingSince >= SHAKE_DIZZY_HOLD_MS && this.swings >= SHAKE_DIZZY_SWINGS && now - this.lastSwingAt <= SHAKE_DIZZY_DROPOUT_MS) {
      this.shakingSince = now; this.swings = this.strokes = 0; // keep shaking: another spell after another hold
      return SK_DIZZY;
    }
    return ev;
  }
  rattle() { return this.strength > SHAKE_NOISE_MS2 * .5 ? this.strength / SHAKE_FULL_MS2 : 0; }
}

// ---- StarFace.ino handleMotion / handleSurroundings / followWorld, on the room's IMU ----
// shortcut: no knocks, flicks, rocking, steps, swing reflex or temperature: the room's hand cannot make them; port MotionGestures.h if it ever can.
class Motion {
  constructor(c) {
    Object.assign(this, { c, shaker: new Shaker(), at: null, grav: null, linX: 0, linY: 0, stillSince: null, handledAt: 0, motionLevel: 0,
      fallSince: null, fallen: false, uprightSince: null, usualSince: null, usual: null, upside: false, upsideCandidate: null,
      faceDownSince: null, faceDownReacted: false, recenterUp: null, recenterSince: 0, recenteredAt: 0, recentering: null });
  }
  // a, g: the screen's frame (x right, y up, z out); impacts and inertia go to the eyes in screen px (y down).
  feed(a, g, now, touching) {
    const c = this.c, dt = this.at === null ? .025 : Math.min(.1, (now - this.at) / 1000);
    this.at = now;
    const n = Math.hypot(a[0], a[1], a[2]), spinSum = Math.abs(g[0]) + Math.abs(g[1]) + Math.abs(g[2]);
    // A slow gravity estimate leaves the fast, gravity-free part of the motion.
    if (!this.grav) this.grav = a.slice();
    const gk = 1 - Math.exp(-dt / .25), lin = [0, 1, 2].map(i => a[i] - (this.grav[i] += (a[i] - this.grav[i]) * gk));
    this.linX += (lin[0] - this.linX) * .55; this.linY += (lin[1] - this.linY) * .55;
    c.applyInertia(this.linX, -this.linY);
    const jolt = Math.hypot(lin[0], lin[1], lin[2]);
    const rate = g.map(v => Math.abs(v) < .03 ? 0 : v), spin = Math.hypot(rate[0], rate[1], rate[2]);
    this.motionLevel += (clamp01((spin - .06) / .8) - this.motionLevel) * (1 - Math.exp(-dt / .10));
    c.motionLevel = this.motionLevel;
    const heldStill = Math.abs(n - 9.81) < .85 && spinSum < .45, stillFor = this.stillSince === null ? 0 : now - this.stillSince;
    this.stillSince = heldStill ? (this.stillSince ?? now) : null;
    c.stillMs = stillFor;
    if (jolt > PICKUP_MS2 || this.motionLevel > .25) this.handledAt = now;
    const impact = (x, y) => c.impact(x, -y);
    // Weightless (tossed or dropped): the eyes float up, startled.
    if (n < 3 && this.shaker.strength < 3) {
      this.fallSince ??= now;
      if (!this.fallen && now - this.fallSince >= FREEFALL_MS) { this.fallen = true; c.impact(0, 12); c.react(M.SURPRISED, now, 1300, false); }
    } else { this.fallSince = null; if (n > 7) this.fallen = false; }
    // Held up in front of someone: screen upright and fairly still.
    const planar = Math.hypot(a[0], a[1]), upright = planar > 7.5 && Math.abs(n - 9.81) < 1.2 && spinSum < .8;
    this.uprightSince = upright ? (this.uprightSince ?? now) : null;
    c.setHeldUp(this.uprightSince !== null && now - this.uprightSince > 600, now);
    // Shaking: a live rattle; one stroke sloshes, a push back startles, a real shake makes it dizzy (then angry).
    const ev = this.shaker.feed(lin, now);
    if (this.shaker.rattle() > 0) c.shake(this.shaker.rattle());
    if (ev === SK_DIZZY) { impact(lin[0], lin[1]); c.react(M.DIZZY, now, DIZZY_ANIM_MS, false); }
    else if (ev === SK_STARTLE) { impact(lin[0] * .6, lin[1] * .6); if (c.current !== M.DIZZY && c.current !== M.ANGRY) c.react(M.SURPRISED, now, 650, false); }
    else if (ev === SK_STROKE) impact(lin[0] * .45, lin[1] * .45);
    else if (jolt > PICKUP_MS2 && stillFor > 1200 && c.current === M.IDLE) {
      // Picked up while it was calm: it notices; after a long rest, "oh!" then a happy hello.
      c.notice(jolt / 8, now);
      if (stillFor > 20000) { c.react(M.SURPRISED, now, 520, false); c.queue(M.HAPPY, now + 540, 1200); }
      else c.react(M.PEEK, now, 1450, false);
    }
    // Face down for half a second: a sassy look.
    if (a[2] < -8.5 && Math.abs(g[0]) + Math.abs(g[1]) < 1.2) {
      this.faceDownSince ??= now;
      if (!this.faceDownReacted && now - this.faceDownSince > 500) { c.react(M.SASSY, now, 1500, false); this.faceDownReacted = true; }
    } else { this.faceDownSince = null; this.faceDownReacted = false; }
    // Upside down relative to how it is usually held: worried, cross, furious; turned back, a huff or a puzzled look.
    const dirX = planar > .1 ? a[0] / planar : 0, dirY = planar > .1 ? a[1] / planar : 0, steady = planar > 7 && spinSum < .6;
    if (!this.upside && steady) {
      if (!this.usual) { this.usualSince ??= now; if (now - this.usualSince >= 1000) this.usual = [dirX, dirY]; }
      else if (dirX * this.usual[0] + dirY * this.usual[1] > .5) {
        const u = this.usual; u[0] += (dirX - u[0]) * .002; u[1] += (dirY - u[1]) * .002; const l = Math.hypot(u[0], u[1]); u[0] /= l; u[1] /= l;
      }
    } else if (!this.usual) this.usualSince = null;
    const facing = this.usual ? dirX * this.usual[0] + dirY * this.usual[1] : 1;
    if (!this.upside) {
      const upsideNow = this.usual && planar > 6.5 && facing < -.75 && this.shaker.strength < 1.5;
      this.upsideCandidate = upsideNow ? (this.upsideCandidate ?? now) : null;
      if (this.upsideCandidate !== null && now - this.upsideCandidate >= UPSIDE_DOWN_MS) { this.upside = true; c.setUpsideDown(true, now); c.react(M.UPSIDE_DOWN, now, 600, false); }
    } else if (planar < 4 || facing > -.4) {
      this.upside = false; this.upsideCandidate = null;
      const anger = c.holdAnnoy;
      c.setUpsideDown(false, now);
      if (anger > .35) c.huff(anger, now); else c.react(M.CONFUSED, now, 700, false);
    }
    // Held steady, its left/right zero is refreshed every 15 s and the eyes acknowledge it with a quick cue.
    const quiet = !touching && n > 8.8 && n < 10.8 && this.shaker.strength < 1 && Math.hypot(g[0], g[1], g[2]) < .04;
    const unit = a.map(v => v / n);
    if (!quiet) { this.recenterUp = null; this.recentering = null; }
    else if (!this.recenterUp || unit[0] * this.recenterUp[0] + unit[1] * this.recenterUp[1] + unit[2] * this.recenterUp[2] < .99985) {
      this.recenterUp = unit; this.recenterSince = now; this.recentering = null;
    } else {
      if (this.recentering === null && now - this.recenteredAt >= RECENTER_INTERVAL_MS && now - this.recenterSince >= RECENTER_STILL_MS) this.recentering = this.recenteredAt = now;
      if (this.recentering !== null && now - this.recentering >= RECENTER_BLEND_MS) { this.recentering = null; this.recenteredAt = now; c.showRecenter(now); }
    }
  }
}

// ---- TouchTracker.h + StarFace.ino handleTouch + InteractionPolicy.h ----
class Touch {
  constructor(creature) {
    this.c = creature; this.down = false; this.hist = []; this.taps = 0; this.lastTapAt = 0; this.lastActionAt = -1e9; this.lastSwipeAt = -1e9;
    this.lastActivity = 0; this.haveTap = false; this.candidate = false; this.latched = false; this.tapAt = 0; this.pressAt = 0;
  }
  reserved() { return this.candidate || this.latched; } // the second press of tap-then-hold: no finger to follow
  pointAt(x, y, now) { this.c.touchX = x; this.c.touchY = y; this.c.setPointer((x - CX) / (S / 3), (y - CY) / (S / 3), now); }
  move(x, y, now) {
    const press = !this.down;
    this.lastActivity = now;
    if (press) {
      this.down = true; this.startX = x; this.startY = y; this.startAt = now; this.hist.length = 0;
      this.candidate = this.haveTap && now - this.tapAt <= TOUCH_CENTER_GAP_MS && Math.hypot(x - this.tapX, y - this.tapY) <= 30;
      this.latched = this.haveTap = false; this.pressAt = now; this.pressX = x; this.pressY = y;
    } else if (this.candidate && Math.hypot(x - this.pressX, y - this.pressY) > 20) this.candidate = false;
    this.lastX = x; this.lastY = y;
    if (this.hist.length === 12) this.hist.shift();
    this.hist.push({ x, y, t: now });
    if (this.c.pauseActive(now) || this.reserved()) return;
    this.pointAt(x, y, now);
    if (press) this.c.react(M.FOLLOWING, now, 600); // follows the finger for as long as it stays down
  }
  // Tap, then hold the second press: on the device it switches always-on; here it stays on, so it only shows the cue.
  poll(now) {
    if (!this.down || !this.candidate || this.latched || now - this.pressAt < 850 || this.c.batteryShowing(now)) return;
    this.candidate = false; this.latched = true;
    const c = this.c; c.queued = M.IDLE; c.pointerHeld = false; c.holdAnnoy = 0; c.enterMood(M.ALWAYS_ON, now, 1800);
  }
  lift(now) {
    if (!this.down) return;
    this.down = false; this.lastActivity = now;
    const c = this.c, h = this.hist, x = this.lastX, y = this.lastY, heldMs = now - this.startAt;
    const total = Math.hypot(x - this.startX, y - this.startY);
    let k = h.length - 1;
    while (k > 0 && now - h[k - 1].t <= 180) --k;
    const fx = x - h[k].x, fy = y - h[k].y, flick = Math.hypot(fx, fy), flickMs = now - h[k].t;
    const speed = flickMs > 5 ? flick * 1000 / flickMs : 0, tap = heldMs <= TAP_MAX_MS && total < TAP_MAX_MOVE_PX;
    const wasLatched = this.latched, paired = (this.candidate && now - this.pressAt <= TAP_MAX_MS) ||
      (this.haveTap && now - this.tapAt <= TOUCH_CENTER_GAP_MS && Math.hypot(x - this.tapX, y - this.tapY) <= 30);
    this.candidate = this.latched = false; this.haveTap = tap && !wasLatched;
    if (this.haveTap) { this.tapAt = now; this.tapX = x; this.tapY = y; }
    if (wasLatched) return;
    if (tap) return this.tap(x, y, now, paired);
    if (c.pauseActive(now)) return;
    let dx = 0, dy = 0;
    if (flick >= SWIPE_MIN_PX && speed >= SWIPE_MIN_SPEED) { dx = fx; dy = fy; }
    else if (heldMs <= SWIPE_MAX_SHORT_MS && total >= SWIPE_MIN_PX) { dx = x - this.startX; dy = y - this.startY; }
    if ((dx || dy) && c.holdAnnoy <= .35) return this.swipe(x - Math.trunc(dx), y - Math.trunc(dy), Math.trunc(dx), Math.trunc(dy), now);
    // finishHold: held on too long, a huff; a short gentle press feels nice
    if (c.holdAnnoy > .35) c.huff(c.holdAnnoy, now);
    else if (heldMs < HOLD_ANGER_START_MS) c.react(M.PETTED, now, 1100);
  }
  tap(x, y, now, doubleTapped) {
    const c = this.c;
    if (now - this.lastActionAt < 75) return;
    this.lastActionAt = now;
    this.taps = this.taps && now - this.lastTapAt <= TOUCH_TAP_RUN_GAP_MS ? Math.min(this.taps + 1, TOUCH_BATTERY_TAPS) : 1;
    this.lastTapAt = now;
    if (this.taps === TOUCH_BATTERY_TAPS) { this.taps = 0; c.showBattery(100, now); return; } // ten taps: the battery readout
    if (c.batteryShowing(now) || c.pauseActive(now)) return;
    if (this.taps <= 2 && doubleTapped) { this.reaction(2, x, y, now); c.centerGaze(now); return; } // double tap: a new zero
    if (this.taps === 5) { c.startTouchAngerPause(now); return; }
    this.reaction(this.taps, x, y, now);
  }
  // One tap in a run: 1 boop (then a giggle), 2 surprise, 3/4 a brief angry huff.
  reaction(streak, x, y, now) {
    const c = this.c;
    this.pointAt(x, y, now);
    const mood = streak >= 3 ? M.ANGRY : streak === 2 ? M.SURPRISED : M.BOOP;
    if (c.react(mood, now, streak >= 3 ? ANGRY_ANIM_MS : streak === 2 ? 1050 : 900) && streak === 1) c.queue(M.GIGGLE, now + 900, 1600);
  }
  swipe(x0, y0, dx, dy, now) {
    const c = this.c;
    if (now - this.lastSwipeAt < 140) return;
    this.lastSwipeAt = now;
    const horizontal = Math.abs(dx) >= Math.abs(dy);
    const sx = horizontal ? (dx >= 0 ? 1 : -1) : 0, sy = horizontal ? 0 : (dy >= 0 ? 1 : -1);
    c.swipeX = sx; c.swipeY = sy; c.setPointer(sx, sy, now);
    c.touchX = clampf(x0 + dx, 0, S - 1); c.touchY = clampf(y0 + dy, 0, S - 1);
    if (!c.react(M.SWIPING, now, 740)) return;
    if (sy < 0) c.queue(M.BATTERY, now + 700, BATTERY_SHOW_MS, 100); // swipe up: the battery readout
    else if (sy > 0) c.queue(M.SAD, now + 700, 1400);
    else if (sx < 0) c.queue(M.SHY, now + 700, 1400);
    else c.queue(M.HAPPY, now + 700, 1400);
  }
}

// Every firmware behaviour by name, with the length the firmware gives it.
const PERFORM = { happy: [M.HAPPY, 1400], sad: [M.SAD, 1400], angry: [M.ANGRY, ANGRY_ANIM_MS], dizzy: [M.DIZZY, DIZZY_ANIM_MS],
  surprised: [M.SURPRISED, 1050], anxious: [M.ANXIOUS, 1600], boop: [M.BOOP, 900], petted: [M.PETTED, 1100], confused: [M.CONFUSED, 700],
  shy: [M.SHY, 1400], shiver: [M.SHIVER, 1700], loved: [M.LOVED, 1400], 'upside-down': [M.UPSIDE_DOWN, 2000], curious: [M.CURIOUS, 1300],
  yawn: [M.YAWN, 1900], 'look-around': [M.LOOK_AROUND, 2300], wink: [M.WINK, 760], playful: [M.PLAYFUL, 1600], stretch: [M.STRETCH, 1700],
  peek: [M.PEEK, 1450], giggle: [M.GIGGLE, 1600], sneeze: [M.SNEEZE, 1250], sassy: [M.SASSY, 1500], 'always-on': [M.ALWAYS_ON, 1800],
  'auto-sleep': [M.AUTO_SLEEP, 1800], recenter: [M.RECENTER, RECENTER_ANIM_MS], battery: [M.BATTERY, BATTERY_SHOW_MS], wake: [M.WAKE_UP, 0] };

export function createStarFace(canvas) {
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(S, S), px = image.data, mixed = new Float32Array(S * S * 3);
  const SEED = 0x5A17C3; // the preview build's unit seed (the device uses its MAC)
  const R = makeRandom(0x9E3779B9);
  const renderer = new Renderer();
  let eyes, creature, touch, motion, t0 = null, lastFrame = 0, lastSample = -1e9, pending = null, lifting = false, charging = false, slow = false;
  let hover = null, turning = [0, 0], imu = null, asked = null, giddy = 0;

  // RGB565 framebuffer to the canvas, scaled by the backlight (PWM duty ~ level^2); the readout drawn over it.
  function present() {
    const fb = renderer.fb, rgb = renderer.rgb, level = creature.blLevel, bl = level * level;
    const bar = smoothRange(.35, 1, renderer.batteryMorph);
    if (bar <= 0) {
      for (let i = 0, j = 0; i < S * S; ++i, j += 4) {
        const s = fb[i] * 3;
        px[j] = rgb[s] * bl; px[j + 1] = rgb[s + 1] * bl; px[j + 2] = rgb[s + 2] * bl; px[j + 3] = 255;
      }
    } else {
      for (let i = 0; i < S * S; ++i) { const s = fb[i] * 3; for (let c = 0; c < 3; ++c) mixed[i * 3 + c] = rgb[s + c] * (1 - bar); }
      renderer.renderBattery(mixed, bar);
      for (let i = 0, j = 0; i < S * S; ++i, j += 4) { px[j] = mixed[i * 3] * bl; px[j + 1] = mixed[i * 3 + 1] * bl; px[j + 2] = mixed[i * 3 + 2] * bl; px[j + 3] = 255; }
    }
    ctx.putImageData(image, 0, 0);
  }

  function update(nowMs) {
    if (t0 === null) {
      t0 = nowMs;
      eyes = new Eyes(R, renderer, SEED, 0);
      creature = new Creature(R, eyes, SEED, 0);
      touch = new Touch(creature);
      motion = new Motion(creature);
      // Star is already awake when the visitor arrives at the desk.
      creature.blLevel = 1;
      eyes.snapOpenness(1);
      lastFrame = -FRAME_MS;
    }
    const now = Math.floor(nowMs - t0);
    if (pending) { touch.move(pending.x, pending.y, now); pending = null; }
    if (lifting) { touch.lift(now); lifting = false; }
    touch.poll(now);
    creature.setPointerHeld(touch.down && !touch.reserved(), now);
    if (creature.charging !== charging || slow) creature.slowCharge = charging && (slow || (creature.slowCharge && creature.charging));
    slow = false;
    creature.charging = charging;
    // The viewer's direction stands in for its tilt: the eyes keep to whoever looks at it.
    creature.tiltX = hover ? hover.x : 0; creature.tiltY = hover ? hover.y : 0;
    if (asked) {
      const [m, ms] = asked; asked = null;
      if (m === M.WAKE_UP) creature.startWake(now); else if (m === M.BATTERY) creature.showBattery(100, now); else { creature.queued = M.IDLE; creature.enterMood(m, now, ms); }
    }
    // The IMU, sampled every 25 ms as handleMotion does; resting on its stand it reads still and upright.
    if (now - lastSample >= 25) {
      lastSample = now;
      motion.feed(imu ? imu.a : [0, 9.81, 0], imu ? imu.g : [turning[1], turning[0], 0], now, touch.down);
      // The room's own rule, not the firmware's (it wants a real shake): a hard spin kept up for about a second makes
      // it dizzy, from `motion`'s gyro or `spin`; without an IMU feed a turn also throws the eyes outward.
      const across = imu ? imu.g[1] : turning[0], up = imu ? imu.g[0] : turning[1], w = Math.hypot(across, up);
      if (!imu) creature.applyInertia(-across * 1.5, up * 1.5);
      giddy = w > 4 ? giddy + .025 * Math.min(2, w / 6) : Math.max(0, giddy - .05);
      if (giddy >= 1) { giddy = 0; creature.impact(-across, up); creature.react(M.DIZZY, now, DIZZY_ANIM_MS, false); }
    }
    // At rest the display stays lit, with fewer texture uploads.
    const resting = !touch.down && !creature.batteryShowing(now) && now - touch.lastActivity >= ALWAYS_ON_REST_MS && now - motion.handledAt >= ALWAYS_ON_REST_MS;
    if (now - lastFrame < (resting ? ALWAYS_ON_REST_FRAME_MS : FRAME_MS)) return false;
    const dt = Math.min(MAX_FRAME_DT, (now - lastFrame) / 1000);
    lastFrame = now;
    creature.update(dt, now);
    renderer.compose(eyes.frame);
    present();
    return true;
  }

  return {
    update,
    // Rewinding or picking Star up starts a new demonstration immediately.
    // A real unplug on the stand still lets the remaining bubbles drain.
    stopCharging() {
      charging = slow = false;
      if (creature) {
        creature.chargeWasOn = false;
        creature.chargeDrainUntil = creature.faceCharge = 0;
      }
    },
    setCharging(on, slowly = false) { charging = !!on; if (!on) slow = false; else if (slowly) slow = true; },
    touch(x, y) { pending = { x: Math.round(x), y: Math.round(y) }; },
    // Where the viewer is, screen px (null: straight ahead); mapped like StarFace.ino pointAt, clamped to -1..1.
    look(x, y) { hover = x == null ? null : { x: clampf((x - CX) / (S / 3), -1, 1), y: clampf((y - CY) / (S / 3), -1, 1) }; },
    release() { lifting = true; },
    motion(a, g) { imu = a ? { a: [...a], g: g ? [...g] : [0, 0, 0] } : null; },
    spin(x, y) { turning = [x || 0, y || 0]; },
    perform(name) { asked = PERFORM[name] || null; return !!asked; },
  };
}
