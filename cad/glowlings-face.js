// Glowlings "Star" keychain face: a browser port of the StarFace firmware
// (Keychains/Star/StarFace). The eye maths, springs, timings, colours and the
// per-pixel renderer follow EyeRenderer.cpp, Eyes.cpp, CreatureAnimator.cpp,
// Blinker.h, GazeController.h, IdleBehavior.h, TouchTracker.h, ChargeFlow.h and
// the touch handling in StarFace.ino. The device is emulated in always-on mode
// with a full battery and no motion sensor.
//
//   const face = createStarFace(canvas240);  // 240x240 round GC9A01 screen
//   face.update(nowMs);                       // every animation frame
//   face.setCharging(true | false);
//   face.touch(x, y); face.release();         // screen px, 0..240
//   face.look(x, y); face.look(null);         // hover gaze, no touch reactions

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

// ---- AnimMath.h ----
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const clampf = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const mix = (a, b, t) => a + (b - a) * t;
const easeOut = t => { t = 1 - clamp01(t); return 1 - t * t * t; };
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
const B_NORMAL = 0, B_FAST = 1, B_LONG = 2, B_HALF = 3, B_SLOW = 4, B_UNEVEN = 6, SETTLE_MS = 110;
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
  lidRound: 0, pupilX: 0, pupilY: 0, pupilR: 0, pupilSX: 1, pupilSY: 1, rightEye: right });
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
      this.gaze.lookAt(clampf(this.idle.gazeX * .8, -1, 1), clampf(this.idle.gazeY * .8, -1, 1), this.idle.fast ? 1.45 : 1);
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
    this.bodyX.update(sdt, this.bodyF, this.bodyZ); this.bodyY.update(sdt, this.bodyF, this.bodyZ);
    this.bodyX.pos = clampf(this.bodyX.pos, -INERTIA_LIMIT_X * S, INERTIA_LIMIT_X * S);
    this.bodyY.pos = clampf(this.bodyY.pos, -INERTIA_LIMIT_Y * S, INERTIA_LIMIT_Y * S);
    for (let i = 0; i < 2; ++i) for (let c = 0; c < 4; ++c) { const j = this.jitS[i][c]; j.target = this.jit[i][c]; j.update(sdt, 16, .8); }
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
      // heart pulse omitted: no reachable mood uses heart pupils (s[12] stays 0)
      const life = 1 + .035 * PUPIL_LIFE * (1 - joy) * noise1(clock * .25, seed + 61);
      let pr = PUPIL_SIZE * EHW * s[2] * grow * s[11] * smoothstep(.2, .45, s[11]) * life * clampf(this.dilateS.pos, .5, 1.4);
      pr *= 1 - smoothstep(.45, .72, c);
      const roomX = Math.max(0, rx - pr * .9) * MAX_PUPIL_MOVE, roomY = Math.max(0, ry - pr * .9) * MAX_PUPIL_MOVE;
      const openTop = Math.max(-ry, f.topA), openBottom = Math.min(ry, f.botA);
      f.pupilX = clampf(gx, -1.15, 1.15) * roomX;
      f.pupilY = clampf(gy, -1.15, 1.15) * roomY + .45 * (openTop + openBottom);
      f.pupilR = pr;
      f.pupilSX = 1 - .20 * Math.min(1, gx * gx);
      f.pupilSY = (1 - .14 * Math.min(1, gy * gy)) * (1 - .25 * ce);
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
const smax = (a, b, k, invK) => { const h = Math.max(k - Math.abs(a - b), 0) * invK; return Math.max(a, b) + h * h * k * .25; };
const shade = a => { const i = Math.trunc(a * 255 + .5); return i < 0 ? 0 : i > 255 ? 255 : i; }; // EyeRenderer::eyeShade index

class Renderer {
  constructor() {
    this.fb = new Uint8Array(S * S);   // shade index per pixel (0 = black)
    this.rgb = new Uint8Array(256 * 3); // RGB565 shades of the eye colour, as the panel shows them
    this.eyeColor = -1; this.setEyeColor(EYE_COLOR);
    this.faceCharge = 0; this.faceChargePhase = 0; this.faceChargeStop = -1;
    this.alwaysOn = false; this.modeCue = 0; this.sparkleClock = 0;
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
    const reach = pr * Math.max(e.pupilSX, e.pupilSY) + 2, pcx = e.cx + e.pupilX, pcy = e.cy + e.pupilY;
    // Always-on starfall: little stars fall out of the middle of each pupil.
    const awakeMark = (this.alwaysOn ? 1 : clamp01(this.modeCue)) * smoothRange(.2, .65, aperture);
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
        const aP = cover((Math.sqrt(sx * sx + sy * sy) - pr) * pScale);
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
  compose(eyes) {
    this.fb.fill(0);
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
}

// ---- CreatureAnimator.cpp (the moods a still, always-on star can reach by touch) ----
const M = { IDLE: 0, HAPPY: 1, SAD: 2, ANGRY: 3, SURPRISED: 6, WAKE_UP: 8, BOOP: 10, PETTED: 11, SWIPING: 12,
  FOLLOWING: 13, SHY: 15, GIGGLE: 26 };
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

class Creature {
  constructor(R, eyes, seed, now) {
    Object.assign(this, { R, eyes, seed, clock: 0, current: M.IDLE, previous: M.IDLE, moodStart: now, moodUntil: now, age: 0, prevAge: -1,
      intensity: 1, queued: M.IDLE, queuedAt: 0, queuedDuration: 0, angrySquintUntil: 0, nextAngrySquint: 0,
      touchAngerProtected: false, touchAngerSince: 0, wakeVariant: 0, wakeScale: 1, wakeGazeScale: 1, wakeSwap: false,
      scriptGX: 0, scriptGY: 0, scriptGazeSpeed: 1, ownedGaze: false, pointerX: 0, pointerY: 0, pointerAt: 0, holdSince: 0,
      pointerHeld: false, hover: null, holdAnnoy: 0, angerResidue: 1, grumpy: 0, touchX: 120, touchY: 120, swipeX: 0, swipeY: 0, boopFar: -1,
      charging: false, faceCharge: 0, chargeWasOn: false, alwaysOn: true, chargeStopPhase: -1, chargeDrainUntil: 0,
      colorR: (EYE_COLOR >> 16) & 255, colorG: (EYE_COLOR >> 8) & 255, colorB: EYE_COLOR & 255, blLevel: 0 });
    eyes.snapOpenness(.02); // starts shut; the wake script opens it
  }
  pauseActive(now) { return this.touchAngerProtected && now - this.touchAngerSince < TOUCH_ANGER_PAUSE_MS; }
  activeAt(now) { return this.current !== M.IDLE && now - this.moodUntil < 0; }
  crossed(ms) { return this.prevAge < ms && this.age >= ms; }
  finishingCharge() { return !this.charging && this.clock / 3.2 < this.chargeDrainUntil; }
  react(m, now, ms) { if (this.pauseActive(now)) return false; this.queued = M.IDLE; this.enterMood(m, now, ms); return true; }
  queue(m, at, ms) { this.queued = m; this.queuedAt = at; this.queuedDuration = ms; }
  huff(amount, now) {
    if (this.pauseActive(now)) return;
    amount = clamp01(amount); this.queued = M.IDLE;
    this.enterMood(M.ANGRY, now, 450 + Math.trunc(900 * amount), .55 + .45 * amount);
    this.angerResidue = amount;
  }
  startTouchAngerPause(now) {
    this.touchAngerProtected = true; this.touchAngerSince = now; this.queued = M.IDLE; this.pointerHeld = false;
    this.enterMood(M.ANGRY, now, TOUCH_ANGER_PAUSE_MS);
  }
  startWake(now) { // startWake(now, fromShake = false, touched = false)
    const R = this.R;
    this.touchAngerProtected = false;
    const r = R.frand();
    this.wakeVariant = r < .45 ? 0 : r < .65 ? 1 : r < .80 ? 2 : 3;
    this.wakeScale = R.frand(.88, 1.15);
    this.wakeGazeScale = R.frand(.8, 1.2) * (R.chance(.5) ? 1 : -1);
    this.wakeSwap = R.chance(.5);
    if (this.blLevel <= .01) this.eyes.snapOpenness(.02);
    const keys = WAKE_SCRIPTS[this.wakeVariant];
    this.queued = M.IDLE;
    this.enterMood(M.WAKE_UP, now, Math.trunc(keys[keys.length - 1][0] * this.wakeScale));
  }
  setPointer(x, y, now) { if (this.pauseActive(now)) return; this.pointerX = clampf(x, -1, 1); this.pointerY = clampf(y, -1, 1); this.pointerAt = now; }
  setPointerHeld(held, now) {
    if (this.pauseActive(now)) { this.pointerHeld = false; return; }
    if (held && !this.pointerHeld) this.holdSince = now;
    this.pointerHeld = held;
  }
  enterMood(m, now, ms, strength = 1) {
    const eyes = this.eyes;
    this.previous = this.current; this.current = m;
    if (this.previous === M.ANGRY && m !== M.ANGRY) this.grumpy = Math.max(this.grumpy, this.angerResidue);
    this.moodStart = now; this.moodUntil = now + ms; this.age = 0; this.prevAge = -1;
    this.intensity = this.R.frand(.88, 1.08) * strength;
    if (m === M.BOOP) {
      const nearEye = this.touchX < CX ? 0 : 1;
      this.boopFar = 1 - nearEye;
      eyes.shape[nearEye][ES_HEIGHT].kick(-5); eyes.shape[nearEye][ES_WIDTH].kick(1.6);
      const dx = clampf((this.touchX - CX) / 100, -1, 1), dy = clampf((this.touchY - CY) / 100, -1, 1);
      eyes.bodyX.kick(-dx * 90); eyes.bodyY.kick(-dy * 70);
    } else if (m === M.ANGRY) {
      this.nextAngrySquint = now + this.R.randMs(700, 1300); this.angrySquintUntil = 0; this.angerResidue = 1;
    } else if (m === M.SURPRISED) eyes.bodyY.kick(-45);
    else if (m === M.HAPPY || m === M.PETTED) eyes.bodyY.kick(-70);
    else if (m === M.GIGGLE) this.lookSide = this.R.chance(.5) ? 1 : -1;
  }
  update(dt, now) {
    const eyes = this.eyes;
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
    const colorSpeed = this.charging ? 4 : 3;
    this.colorR = approach(this.colorR, (c >> 16) & 255, colorSpeed, dt);
    this.colorG = approach(this.colorG, (c >> 8) & 255, colorSpeed, dt);
    this.colorB = approach(this.colorB, c & 255, colorSpeed, dt);
    eyes.renderer.setEyeColor((Math.trunc(this.colorR + .5) << 16) | (Math.trunc(this.colorG + .5) << 8) | Math.trunc(this.colorB + .5));
    this.updateMoodTimeline(now);
    this.updateFace(dt, now);
    this.faceCharge = approach(this.faceCharge, visualCharge ? 1 : 0, visualCharge ? 5 : 3, dt);
    const r = eyes.renderer;
    r.faceCharge = visualCharge ? this.faceCharge : 0; r.faceChargePhase = phase; r.faceChargeStop = this.charging ? -1 : this.chargeStopPhase;
    r.alwaysOn = this.alwaysOn; r.modeCue = 0; r.sparkleClock = eyes.clock;
    this.updateGaze(now);
    this.updateBody();
    this.updateEffects();
    this.blLevel = this.current === M.WAKE_UP
      ? Math.max(this.blLevel, easeOut(this.age / (this.wakeVariant === WAKE_STARTLED_INDEX ? 150 : 380)))
      : Math.min(1, this.blLevel + dt * 5);
    eyes.update(dt, now);
    this.prevAge = this.age;
  }
  updateMoodTimeline(now) {
    if (this.touchAngerProtected && !this.pauseActive(now)) this.touchAngerProtected = false;
    if (this.queued !== M.IDLE && now - this.queuedAt >= 0) { const m = this.queued; this.queued = M.IDLE; this.enterMood(m, now, this.queuedDuration); }
    if (this.current === M.FOLLOWING && this.pointerHeld && this.moodUntil - now < 250) this.moodUntil = now + 250;
    this.holdAnnoy = this.pointerHeld ? smoothstep(HOLD_ANGER_START_MS, HOLD_ANGER_FULL_MS, now - this.holdSince) : 0;
    if (this.current !== M.IDLE && now - this.moodUntil >= 0) this.enterMood(M.IDLE, now, 0);
    this.age = now - this.moodStart;
    this.eyes.idle.liveliness = IDLE_LIVELINESS; this.eyes.idle.eyeContact = 0;
  }
  updateFace(dt, now) {
    const eyes = this.eyes, age = this.age, sec = age / 1000, open = [1, 1];
    this.grumpy = approach(this.grumpy, 0, 3 / ANGER_COOLDOWN_S, dt);
    let e = E.NEUTRAL, b = E.NEUTRAL, t = 0, k = this.intensity, speed = 1, openSpeed = 1, blinkOK = true, pace = 1;
    for (let i = 0; i < 2; ++i) eyes.setShapeAccent(i, 1, 1);
    switch (this.current) {
      case M.IDLE: k = 1; if (this.grumpy > .01) { b = E.ANNOYED; t = this.grumpy; } break;
      case M.HAPPY:
        e = E.HAPPY; pace = .9; speed = 1.35;
        for (let i = 0; i < 2; ++i) eyes.setShapeAccent(i, 1.04, .94 + .05 * Math.sin(sec * TAU * 2.2 + i * .5));
        break;
      case M.SAD: e = E.SAD; pace = 1.35; break;
      case M.ANGRY:
        if (age < 110) { e = E.SQUINT; k = .4; speed = 2; } else e = E.ANGRY;
        if (this.crossed(110)) { for (const sh of eyes.shape) sh[ES_TOP].kick(2); eyes.bodyY.kick(30); }
        if (age >= 110 && now - this.nextAngrySquint >= 0) {
          this.angrySquintUntil = now + this.R.randMs(180, 280); this.nextAngrySquint = now + this.R.randMs(900, 1700);
        }
        if (now - this.angrySquintUntil < 0) { open[0] = .82; open[1] = .80; openSpeed = 2; }
        pace = 1.25;
        break;
      case M.SURPRISED:
        if (age < 100) { e = E.SQUINT; k = .65; speed = 2.5; for (let i = 0; i < 2; ++i) eyes.setShapeAccent(i, 1.13, .72); }
        else {
          e = age < 700 ? E.SURPRISED : E.CURIOUS; speed = 1.7;
          for (let i = 0; i < 2; ++i) eyes.setShapeAccent(i, age < 280 ? .92 : 1, age < 280 ? 1.16 : 1);
        }
        blinkOK = age > 700;
        break;
      case M.BOOP:
        blinkOK = false; speed = 2; openSpeed = 2;
        if (age < 130) { e = E.SQUINT; k = .9; for (let i = 0; i < 2; ++i) eyes.setShapeAccent(i, 1.12, i === this.boopFar ? .9 : .64); }
        else if (age < 350) { e = E.SURPRISED; k = .55; open[0] = 1.08; open[1] = 1.13; }
        else { e = E.NEUTRAL; b = E.HAPPY; t = .32; }
        if (this.crossed(420)) eyes.blinker.wink(eyes.now, this.boopFar);
        break;
      case M.PETTED:
        e = E.HAPPY; k *= 1.05; pace = 1.3;
        for (let i = 0; i < 2; ++i) eyes.setShapeAccent(i, 1.04, .95 + .06 * Math.sin(sec * TAU * 1.4 + i * .7));
        break;
      case M.SWIPING:
        if (age < 260) {
          if (this.swipeX > 0) open[0] = .8; else if (this.swipeX < 0) open[1] = .8; else open[0] = open[1] = .9;
          openSpeed = 2;
        }
        blinkOK = false;
        break;
      case M.FOLLOWING: e = E.NEUTRAL; b = E.ANGRY; t = this.holdAnnoy; k = 1; break;
      case M.GIGGLE: {
        blinkOK = false; speed = 1.8;
        e = age < 150 ? E.NEUTRAL : age < 1250 ? E.HAPPY : E.NEUTRAL;
        const pulse = Math.max(0, Math.sin(TAU * 3 * (sec - .15))) * (1 - smoothstep(.95, 1.3, sec));
        for (let i = 0; i < 2; ++i) eyes.setShapeAccent(i, 1 + .10 * pulse, 1 - .14 * pulse, .035 * Math.sin(sec * TAU * 3 + i));
        const lookSide = this.lookSide;
        if (this.crossed(220) || this.crossed(520) || this.crossed(820)) { eyes.bodyX.kick(lookSide * 22); eyes.bodyY.kick(-110); }
        if (this.crossed(1300)) eyes.blinker.blink(eyes.now, B_FAST);
        break;
      }
      case M.SHY: e = E.WORRIED; k *= .7; open[0] = .62; open[1] = .52; break;
      case M.WAKE_UP: {
        blinkOK = false;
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
    eyes.setExpressionMix(e, b, t, k, speed);
    const joyfulRest = this.current === M.IDLE || this.current === M.HAPPY || this.current === M.PETTED ||
      (this.current === M.FOLLOWING && this.holdAnnoy < .05);
    eyes.joyTarget = clamp01(joyfulRest && this.grumpy < .1 ? this.faceCharge : 0);
    eyes.setOpenness(open[0], open[1], openSpeed);
    eyes.blinker.allowed = blinkOK;
    eyes.blinkPace = pace * (this.grumpy > .3 ? 1.2 : 1);
    eyes.drowsy = 0; // always-on: StarFace.ino keeps drowsiness at zero
  }
  updateGaze(now) {
    const eyes = this.eyes, cur = this.current, age = this.age;
    const awake = !(cur === M.WAKE_UP && age < 1200), expressive = cur !== M.IDLE;
    eyes.presence.target = awake ? (expressive ? .75 : 0) : 0; eyes.presenceGazeGrowth = awake;
    eyes.dilateTarget = 1 + .08 * Math.min(1, this.pointerHeld ? .6 : 0);
    const usePointer = this.pointerHeld || (now - this.pointerAt < 1300 &&
      (cur === M.HAPPY || cur === M.BOOP || cur === M.PETTED || cur === M.SWIPING || cur === M.FOLLOWING));
    // look(): a hovering cursor steers the gaze like a held finger, minus the touch reactions.
    const hover = !usePointer && this.hover;
    let own = usePointer || !!hover, gx = hover ? hover.x : this.pointerX, gy = hover ? hover.y : this.pointerY, speed = 1.3;
    switch (cur) {
      case M.SAD: own = true; gx = 0; gy = .72; speed = .35; break;
      case M.SHY: { own = true; gx = -.85; gy = .2; speed = .8; const cycle = age % 1700; if (age > 600 && cycle > 1100 && cycle < 1450) gx = -.25; break; }
      case M.ANGRY: own = true; gx = .05 * noise1(this.clock * .8, this.seed + 5); gy = -.12; speed = 1.3; break;
      case M.SURPRISED: own = true; gx = age < 420 ? 0 : age < 650 ? -.45 : age < 850 ? .4 : 0; gy = -.08; speed = 2.2; break;
      case M.WAKE_UP: own = true; gx = this.scriptGX; gy = this.scriptGY; speed = this.scriptGazeSpeed; break;
      case M.GIGGLE: own = true; gx = .12 * Math.sin(age * .012); gy = -.12; speed = 1.5; break;
      case M.SWIPING: own = true; gx = this.swipeX; gy = this.swipeY; speed = 1.5; break;
    }
    if (own) eyes.lookAt(gx, gy, speed);
    else if (this.ownedGaze) eyes.lookOwned = false; // lookAround()
    this.ownedGaze = own;
    eyes.gaze.sacOn = !(cur === M.WAKE_UP && age < 900) && !this.touchAngerProtected;
    eyes.gaze.tense = cur === M.ANGRY;
  }
  updateBody() {
    const t = this.age / 1000, age = this.age;
    let tx = 0, ty = 0, f = 3, z = .36;
    switch (this.current) {
      case M.IDLE: tx = .9 * Math.sin(this.clock * TAU / 5.3); ty = .8 * Math.sin(this.clock * TAU / 4.1); f = 2.8; z = .8; break;
      case M.GIGGLE:
        tx = 3 * Math.sin(TAU * 3 * t) * (1 - smoothstep(1, 1.5, t));
        ty = -5.5 * Math.max(0, Math.sin(TAU * 3 * (t - .15))) * (1 - smoothstep(1, 1.5, t)); f = 7; z = .55; break;
      case M.FOLLOWING: if (this.pointerHeld) { tx = this.pointerX * 2.5; ty = this.pointerY * 2; } break;
      case M.SWIPING:
        if (age < 260) { const u = easeOut(age / 260); tx = this.swipeX * 15 * u; ty = this.swipeY * 12 * u; }
        f = 4.5; z = .32; break;
      case M.PETTED: tx = 2.2 * Math.sin(TAU * .45 * t); ty = .8 * Math.sin(TAU * .9 * t); f = 2; z = .9; break;
      case M.HAPPY: {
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
  }
  updateEffects() {
    const jit = this.eyes.jit, t = this.age / 1000, clock = this.clock, seed = this.seed;
    for (let i = 0; i < 2; ++i) jit[i][0] = jit[i][1] = jit[i][2] = jit[i][3] = 0;
    if (this.current === M.GIGGLE) {
      const env = smoothstep(.12, .25, t) * (1 - smoothstep(1.05, 1.4, t));
      for (let i = 0; i < 2; ++i) jit[i][1] += 1.5 * env * Math.sin(TAU * 3 * t + i * .7);
    }
    if (this.current === M.FOLLOWING && this.holdAnnoy > .6) {
      const a = (this.holdAnnoy - .6) / .4;
      for (let i = 0; i < 2; ++i) {
        jit[i][0] += 1.8 * a * noise1(clock * 17 + i * 2.3, seed + 101 + i);
        jit[i][1] += 1.0 * a * noise1(clock * 15 + i * 1.1, seed + 111 + i);
      }
    }
    if (!this.touchAngerProtected && this.current === M.ANGRY)
      for (let i = 0; i < 2; ++i) { jit[i][2] += .05 * noise1(clock * 9, seed + 11 + i); jit[i][3] += .04 * noise1(clock * 9, seed + 21 + i); }
  }
}

// ---- TouchTracker.h + StarFace.ino handleTouch ----
class Touch {
  constructor(creature) { this.c = creature; this.down = false; this.hist = []; this.taps = 0; this.lastTapAt = 0; this.lastActionAt = -1e9; this.lastSwipeAt = -1e9; }
  pointAt(x, y, now) { this.c.touchX = x; this.c.touchY = y; this.c.setPointer((x - CX) / (S / 3), (y - CY) / (S / 3), now); }
  move(x, y, now) {
    const press = !this.down;
    if (press) { this.down = true; this.startX = x; this.startY = y; this.startAt = now; this.hist.length = 0; }
    this.lastX = x; this.lastY = y;
    if (this.hist.length === 12) this.hist.shift();
    this.hist.push({ x, y, t: now });
    if (this.c.pauseActive(now)) return;
    this.pointAt(x, y, now);
    if (press) this.c.react(M.FOLLOWING, now, 600); // follows the finger for as long as it stays down
  }
  lift(now) {
    if (!this.down) return;
    this.down = false;
    const c = this.c, h = this.hist, x = this.lastX, y = this.lastY, heldMs = now - this.startAt;
    const total = Math.hypot(x - this.startX, y - this.startY);
    let k = h.length - 1;
    while (k > 0 && now - h[k - 1].t <= 180) --k;
    const fx = x - h[k].x, fy = y - h[k].y, flick = Math.hypot(fx, fy), flickMs = now - h[k].t;
    const speed = flickMs > 5 ? flick * 1000 / flickMs : 0;
    if (heldMs <= TAP_MAX_MS && total < TAP_MAX_MOVE_PX) return this.tap(x, y, now);
    if (c.pauseActive(now)) return;
    let dx = 0, dy = 0;
    if (flick >= SWIPE_MIN_PX && speed >= SWIPE_MIN_SPEED) { dx = fx; dy = fy; }
    else if (heldMs <= SWIPE_MAX_SHORT_MS && total >= SWIPE_MIN_PX) { dx = x - this.startX; dy = y - this.startY; }
    if ((dx || dy) && c.holdAnnoy <= .35) return this.swipe(x - Math.trunc(dx), y - Math.trunc(dy), Math.trunc(dx), Math.trunc(dy), now);
    // finishHold: held on too long, a huff; a short gentle press feels nice
    if (c.holdAnnoy > .35) c.huff(c.holdAnnoy, now);
    else if (heldMs < HOLD_ANGER_START_MS) c.react(M.PETTED, now, 1100);
  }
  tap(x, y, now) {
    const c = this.c;
    if (now - this.lastActionAt < 75) return;
    this.lastActionAt = now;
    this.taps = this.taps && now - this.lastTapAt <= TOUCH_TAP_RUN_GAP_MS ? Math.min(this.taps + 1, TOUCH_BATTERY_TAPS) : 1;
    this.lastTapAt = now;
    if (this.taps === TOUCH_BATTERY_TAPS) { this.taps = 0; return; } // the battery readout is not emulated
    if (c.pauseActive(now)) return;
    if (this.taps === 5) { c.startTouchAngerPause(now); return; }
    const streak = this.taps;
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
    if (sy > 0) c.queue(M.SAD, now + 700, 1400);
    else if (sx < 0) c.queue(M.SHY, now + 700, 1400);
    else if (sy === 0) c.queue(M.HAPPY, now + 700, 1400);
    // swipe up shows the battery readout on the device; not emulated
  }
}

export function createStarFace(canvas) {
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(S, S), px = image.data;
  const SEED = 0x5A17C3; // the preview build's unit seed (the device uses its MAC)
  const R = makeRandom(0x9E3779B9);
  const renderer = new Renderer();
  let eyes, creature, touch, t0 = null, lastFrame = 0, pending = null, lifting = false, charging = false, hover = null;

  // RGB565 framebuffer to the canvas, scaled by the backlight (PWM duty ~ level^2).
  function present() {
    const fb = renderer.fb, rgb = renderer.rgb, bl = creature.blLevel * creature.blLevel;
    for (let i = 0, j = 0; i < S * S; ++i, j += 4) {
      const s = fb[i] * 3;
      px[j] = rgb[s] * bl; px[j + 1] = rgb[s + 1] * bl; px[j + 2] = rgb[s + 2] * bl; px[j + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
  }

  function update(nowMs) {
    if (t0 === null) {
      t0 = nowMs;
      eyes = new Eyes(R, renderer, SEED, 0);
      creature = new Creature(R, eyes, SEED, 0);
      touch = new Touch(creature);
      creature.startWake(0); // the device wakes with the face shut, then opens it
      lastFrame = -FRAME_MS;
    }
    const now = Math.floor(nowMs - t0);
    if (pending) { touch.move(pending.x, pending.y, now); pending = null; }
    if (lifting) { touch.lift(now); lifting = false; }
    creature.setPointerHeld(touch.down, now);
    creature.charging = charging; creature.hover = hover; // BatteryState at 100%: only the cable changes
    if (now - lastFrame < FRAME_MS) return;
    const dt = Math.min(MAX_FRAME_DT, (now - lastFrame) / 1000);
    lastFrame = now;
    creature.update(dt, now);
    renderer.compose(eyes.frame);
    present();
  }

  return {
    update,
    setCharging(on) { charging = !!on; },
    touch(x, y) { pending = { x: Math.round(x), y: Math.round(y) }; },
    // Gaze target in screen px (null stops); mapped like StarFace.ino pointAt, clamped to -1..1.
    look(x, y) { hover = x == null ? null : { x: clampf((x - CX) / (S / 3), -1, 1), y: clampf((y - CY) / (S / 3), -1, 1) }; },
    release() { lifting = true; },
  };
}
