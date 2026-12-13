// Browser port of the Aloez mini mini camera's LVGL UI (Digital-Camera/mainCamera:
// main_ui, camera_ui + camera_view, picture_ui + gallery_navigation, ui_theme,
// battery_status, storage_format). FNK0102A 1.14" ST7789, TFT_DIRECTION 1: 240x135 landscape.
// No sensor here: the viewfinder is a procedural scene and photos live in memory, on a card that
// outlasts the camera being switched off and on.

export const CAMERA_SCREEN = { width: 240, height: 135 };

const W = 240, H = 135;
const BG = '#0B0F12', PANEL = '#192126', MUTED = '#98A6AC', ACCENT = '#E6B85C', TEXT = '#F3F5F4';
const BAR = 'rgba(11,15,18,0.9)'; // ui_status_bar / ui_footer: UI_BG at LV_OPA_90
const FONT = '14px Montserrat, "Helvetica Neue", Arial, sans-serif'; // LVGL default Montserrat 14
const UP = '↑', DOWN = '↓', SD = '▤';                    // stand-ins for LV_SYMBOL_*
const SD_TOTAL = 31.3e9, PHOTO_BYTES = 54 + W * H * 2;                  // RGB565 BMP per shot
const BATTERY = 90;                                                     // healthy, shown after first 21-sample window

function storageFormat(used, total) { // storage_format.h
  let amount;
  if (used < 1e6) amount = `${Math.floor((used + 999) / 1000)}K`;
  else {
    const unit = used < 1e9 ? 1e6 : 1e9, tenths = Math.floor((used * 10 + unit / 2) / unit);
    amount = `${Math.floor(tenths / 10)}.${tenths % 10}${unit === 1e6 ? 'M' : 'G'}`;
  }
  const t = Math.floor((total + 5e7) / 1e8);
  return `${amount}/${Math.floor(t / 10)}.${t % 10}G`;
}

function rrect(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }

// view, if given, draws what the lens sees (the viewer renders a real scene through it).
export function createCameraUI(canvas, { view, card = { photos: [], next: 0 }, scale = 1 } = {}) {
  canvas.width = W*scale; canvas.height = H*scale;
  const g = canvas.getContext('2d');
  g.scale(scale,scale);
  const live = document.createElement('canvas'); live.width = W; live.height = H;
  const lg = live.getContext('2d');

  // Procedural viewfinder: a slow handheld pan over hills at dusk.
  function scene(c, t) {
    if (view && view(c, W, H)) return;
    const pan = t * 6, sway = Math.sin(t * 1.3) * 1.5, bob = Math.sin(t * 0.9) * 1.2;
    const sky = c.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#6f8fae'); sky.addColorStop(0.6, '#d9b98f'); sky.addColorStop(1, '#c9a57a');
    c.fillStyle = sky; c.fillRect(0, 0, W, H);
    c.fillStyle = '#f2dc9c'; c.beginPath(); c.arc(((150 - pan * 0.3) % 340 + 340) % 340 - 50 + sway, 34 + bob, 12, 0, 7); c.fill();
    for (const [base, amp, k, speed, col] of [[78, 22, 0.021, 0.5, '#5b5a66'], [96, 14, 0.035, 1, '#2f5a45'], [118, 6, 0.08, 2, '#24382c']]) {
      c.fillStyle = col; c.beginPath(); c.moveTo(0, H);
      for (let x = 0; x <= W; x += 4) {
        const u = (x + pan * speed + sway) * k;
        c.lineTo(x, base + bob + amp * (Math.sin(u) * 0.7 + Math.sin(u * 2.3 + 1) * 0.3));
      }
      c.lineTo(W, H); c.fill();
    }
  }

  // Firmware-numbered photos (photoN.bmp), newest first like cache_picture_list. Kept on the card passed in.
  const photos = card.photos;
  function save(src) {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    c.getContext('2d').drawImage(src, 0, 0);
    photos.unshift({ n: card.next++, img: c });
  }
  // A picture already on the card (the portfolio's project photos), cropped to fill the frame as
  // the sensor would. Added oldest first, so the last one added shows first.
  function addPhoto(image) {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const w = image.naturalWidth || image.width, h = image.naturalHeight || image.height, k = Math.max(W / w, H / h);
    c.getContext('2d').drawImage(image, (W - w * k) / 2, (H - h * k) / 2, w * k, h * k);
    photos.unshift({ n: card.next++, img: c });
  }

  // ---- text with LVGL symbol glyphs ----
  const SYM = { [UP]: 14, [DOWN]: 14, [SD]: 12 };
  const parts = s => s.split(new RegExp(`([${UP}${DOWN}${SD}])`)).filter(Boolean);
  const width = s => parts(s).reduce((a, p) => a + (SYM[p] || g.measureText(p).width), 0);
  function glyph(p, x, b, color) {
    g.strokeStyle = g.fillStyle = color;
    if (p === SD) { // SD card: notched top-left corner, contact stripes
      g.beginPath(); g.moveTo(x + 3, b - 12); g.lineTo(x + 10, b - 12); g.lineTo(x + 10, b + 1);
      g.lineTo(x, b + 1); g.lineTo(x, b - 9); g.closePath(); g.fill();
      g.fillStyle = BG; for (let i = 0; i < 3; i++) g.fillRect(x + 3.5 + i * 2, b - 10, 1, 3);
      return;
    }
    const y0 = p === UP ? b - 3 : b - 8.5, y1 = p === UP ? b - 8.5 : b - 3;
    g.lineWidth = 2.4; g.lineCap = 'square'; g.lineJoin = 'miter';
    g.beginPath(); g.moveTo(x + 2, y0); g.lineTo(x + 6.5, y1); g.lineTo(x + 11, y0); g.stroke();
  }
  // y = top of a 16px Montserrat-14 line box (baseline 13 below)
  function label(s, x, y, color = TEXT, align = 'left') {
    g.font = FONT; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    if (align === 'center') x -= width(s) / 2; else if (align === 'right') x -= width(s);
    const b = y + 13;
    for (const p of parts(s)) {
      if (SYM[p]) { glyph(p, x, b, color); x += SYM[p]; }
      else { g.fillStyle = color; g.fillText(p, x, b); x += g.measureText(p).width; }
    }
  }

  // ---- shared chrome (ui_theme.cpp, battery_status.cpp) ----
  let t0 = null;
  function statusBar(now) {
    g.fillStyle = BAR; g.fillRect(0, 0, W, 23);
    label(`${SD} ${storageFormat(32768 + photos.length * PHOTO_BYTES, SD_TOTAL)}`, 5, 3, MUTED);
    const known = now - t0 >= 1050, pct = known ? BATTERY : -1;   // 21 samples x 50 ms before the first estimate
    const fill = pct < 0 ? 0 : pct < 15 ? 3 : pct < 50 ? 6.5 : pct < 85 ? 10 : 13;
    const col = pct < 0 ? MUTED : pct < 15 ? '#F28B82' : pct < 30 ? ACCENT : '#A8CBA4';
    g.strokeStyle = g.fillStyle = col; g.lineWidth = 1.5;
    g.strokeRect(160.75, 7.75, 16.5, 8.5); g.fillRect(178, 10, 2, 4); g.fillRect(162.5, 9.5, fill, 5);
    label(pct < 0 ? '--%' : `~${pct}%`, 236, 4, TEXT, 'right');
  }
  function footer(s) { g.fillStyle = BAR; g.fillRect(0, H - 20, W, 20); label(s, W / 2, H - 18, MUTED, 'center'); }

  // ---- state ----
  let screen = 'main', focus = 0, pressedUntil = 0;            // main: 0 SHOOT, 1 PLAYBACK
  let saving = 0, flashUntil = 0, feedback = '', feedbackUntil = 0;
  let index = 0, grid = false, loadedPage = -1, thumbs = 0, thumbAt = 0;
  const HOME_HINT = `OK Shutter   ${UP} Home`;
  let now = 0;

  function openCamera() { screen = 'camera'; saving = 0; flashUntil = 0; feedback = HOME_HINT; feedbackUntil = 0; }
  function openPicture() { screen = 'picture'; index = 0; grid = false; loadedPage = -1; }
  function home() { screen = 'main'; focus = 0; }

  function finishSave() { // capture_result = 1 picked up by camera_preview_timer_cb
    save(live); saving = 0;
    feedback = `Saved to SD   ${UP} Home`; feedbackUntil = now + 2000;
  }

  const inputs = ['up', 'down', 'left', 'right', 'press'];
  // driver_button ladder -> display.cpp keys: press=ENTER, left/right=LV_KEY_LEFT/RIGHT, down='D', up='B'
  function press(input) {
    if (pressedUntil) return;
    if (screen === 'main') {
      if (input === 'left' || input === 'right') focus ^= 1;      // lv_group_focus_prev/next, two cards, wraps
      else if (input === 'press') pressedUntil = now + 120;          // pressed colour, opens on release
    } else if (screen === 'camera') {
      if (input === 'press' && !saving) {
        feedback = 'Saving to SD...'; feedbackUntil = 0; flashUntil = now + 160; saving = now + 300;
      } else if (input === 'up') { if (saving) finishSave(); home(); }
    } else {
      const count = photos.length;
      if (input === 'up') { if (!grid) return home(); grid = false; }   // GalleryNavigation::up_exits
      else if (input === 'down') { if (count) grid = true; }
      else if (input === 'press') grid = false;
      else if (input === 'left' && index > 0) index--;
      else if (input === 'right' && index < count - 1) index++;
    }
  }

  // ---- screens ----
  function cameraIcon(cx, cy) {
    g.fillStyle = '#F7FAFC';
    rrect(g, cx - 21, cy - 14.5, 42, 29, 7); g.fill();
    rrect(g, cx - 7 - 9.5, cy - 18 - 3.5, 19, 7, 3); g.fill();
    g.fillStyle = '#9FB3C8'; g.beginPath(); g.arc(cx, cy, 8.5, 0, 7); g.fill();
    g.fillStyle = '#27364A'; g.beginPath(); g.arc(cx, cy, 5.5, 0, 7); g.fill();
  }
  function galleryIcon(cx, cy) {
    g.fillStyle = '#A7C4BC'; rrect(g, cx - 4 - 19.5, cy - 4 - 15.5, 39, 31, 5); g.fill();
    g.fillStyle = '#DDEAE6'; rrect(g, cx + 3 - 19.5, cy + 3 - 15.5, 39, 31, 5); g.fill();
    g.fillStyle = '#F7FAFC'; rrect(g, cx + 3 - 17.5, cy + 3 - 13.5, 35, 27, 3); g.fill();
    g.fillStyle = '#E6A23C'; g.beginPath(); g.arc(cx + 9, cy - 6, 4, 0, 7); g.fill();
    g.font = FONT; glyph(UP, cx + 1 - 7, cy + 8 + 5, '#4C6B63');
  }
  function drawMain() {
    g.fillStyle = BG; g.fillRect(0, 0, W, H);
    const cw = (W - 30) / 2 | 0, ch = H - 56;
    [[10, 'SHOOT', cameraIcon], [20 + cw, 'PLAYBACK', galleryIcon]].forEach(([x, name, icon], i) => {
      g.fillStyle = i === focus && pressedUntil ? '#353126' : PANEL;
      rrect(g, x, 29, cw, ch, 8); g.fill();
      if (i === focus) { g.strokeStyle = ACCENT; g.lineWidth = 2; rrect(g, x + 1, 30, cw - 2, ch - 2, 7); g.stroke(); }
      icon(x + cw / 2, 29 + (ch - 23) / 2);
      label(name, x + cw / 2, 29 + ch - 5 - 16, TEXT, 'center');
    });
    statusBar(now);
    footer('Aloez mini mini  /  OK Select');
  }
  function drawCamera(frozen = false) {
    if (!frozen && !saving) scene(lg, now / 1000);                            // preview frozen while the shot is written
    g.drawImage(live, 0, 0);
    g.fillStyle = TEXT;
    const x0 = 18, x1 = W - 19, y0 = 31, y1 = H - 29;
    for (let i = 0; i < 4; i++) {
      const x = i & 1 ? x1 : x0, y = i & 2 ? y1 : y0;
      g.fillRect(x - (i & 1 ? 9 : 0), y, 10, 1); g.fillRect(x, y - (i & 2 ? 9 : 0), 1, 10);
    }
    g.fillRect(W / 2 - 3, H / 2 | 0, 7, 1); g.fillRect(W / 2, (H / 2 | 0) - 3, 1, 7);
    statusBar(now);
    footer(feedback);
    if (now < flashUntil) { g.fillStyle = 'rgba(243,245,244,0.5)'; g.fillRect(0, 0, W, H); }
  }
  function drawPicture() {
    const count = photos.length;
    g.fillStyle = BG; g.fillRect(0, 0, W, H);
    if (!count) label('No photos yet', W / 2, H / 2 - 8, MUTED, 'center');
    else if (!grid) g.drawImage(photos[index].img, 0, 0);
    else {
      const page = (index / 8 | 0) * 8;
      if (loadedPage !== page) { loadedPage = page; thumbs = 0; thumbAt = now; }
      while (thumbs < 8 && now - thumbAt >= 20) { thumbs++; thumbAt += 20; } // picture_tick: one thumbnail per 20 ms
      const ts = Math.min((W - 30) / 4 | 0, (H - 49) / 2 | 0);
      const sx = (W - (ts * 4 + 12)) / 2 | 0, sy = 24 + ((H - 45 - (ts * 2 + 4)) / 2 | 0);
      for (let i = 0; i < 8 && page + i < count; i++) {
        const x = sx + (i % 4) * (ts + 4), y = sy + (i / 4 | 0) * (ts + 4);
        g.fillStyle = PANEL; rrect(g, x, y, ts, ts, 3); g.fill();
        if (i < thumbs) g.drawImage(photos[page + i].img, (W - H) / 2, 0, H, H, x + 2, y + 2, ts - 4, ts - 4);
        g.strokeStyle = page + i === index ? ACCENT : PANEL; g.lineWidth = 2;
        rrect(g, x + 1, y + 1, ts - 2, ts - 2, 2); g.stroke();
      }
    }
    statusBar(now);
    footer(!count ? `${UP} Home to start shooting`
      : grid ? `${index + 1}/${count}   ${UP} Open   OK View` : `${index + 1}/${count}   ${DOWN} Grid   ${UP} Home`);
  }

  // The private demo card uses the same buttons, menus and drawing code as
  // the live camera. Rebuild from Home when scrubbing back across an input.
  // The first five gestures demonstrate the switch and enter the viewfinder.
  const tour = [...inputs, 'press', 'up', 'right', 'press', 'down', 'right', 'press', 'up'];
  let example = null;
  function guide(p, v1, estimate) {
    if (!example) {
      for (const t of [12,28,47]) { scene(lg,t); save(live); }
      example = {step:0};
    }
    const step = v1 ? -1 : p < .65 ? Math.max(0,(p-.53)/.12*5) : Math.min(tour.length,5+(p-.65)/.13*8);
    example.dirty ||= example.step !== step || example.estimate !== estimate;
    example.estimate = estimate;
    example.step = step;
    const i=Math.floor(step), u=step-i;
    const amount=Math.min(1,Math.sin(Math.PI*u)*1.65);
    return {input:tour[i], amount};
  }
  function drawExample() {
    const {step,estimate} = example;
    if (step<0) {
      // V1 had no LCD. Only the shutter and status light are active.
      g.fillStyle=BG; g.fillRect(0,0,W,H);
      return;
    }
    const done=Math.min(tour.length,Math.floor(step+.58));
    if (done!==example.done) {
      example.done=done;
      home(); pressedUntil=saving=flashUntil=0;
      // A fixed snapshot at the shutter position makes capture reversible.
      if (photos[0]===example.photo) photos.shift();
      for (let i=0; i<done; i++) {
        press(tour[i]);
        if (pressedUntil) { pressedUntil=0; focus ? openPicture() : openCamera(); }
        if (saving) {
          if (!example.photo) {
            scene(lg,63); save(live); example.photo=photos.shift();
          }
          photos.unshift(example.photo);
          saving=0;
        }
      }
    }
    t0=now-1100;
    if (screen==='camera') {
      feedback=done===6 ? 'Saved to SD' : HOME_HINT;
      flashUntil=step>5.42 && step<5.68 ? now+1 : 0;
      // The shot freezes and becomes the newest gallery image.
      scene(lg,63+Math.min(0,step-5.42)*8);
      drawCamera(true);
    } else if (screen==='picture') {
      loadedPage=0; thumbs=photos.length;
      drawPicture();
    } else drawMain();
    if (estimate) {
      g.fillStyle='#362915'; g.fillRect(184,1,55,21);
      g.strokeStyle=ACCENT; g.lineWidth=1;
      g.strokeRect(184.5,1.5,54,20);
      label(`~${BATTERY}%`,236,4,ACCENT,'right');
    }
  }
  function update(nowMs) {
    if (example) {
      if (!example.dirty) return false;
      now=nowMs; drawExample(); example.dirty=false;
      return;
    }
    now = nowMs; if (t0 === null) t0 = now;
    if (pressedUntil && now >= pressedUntil) { pressedUntil = 0; focus ? openPicture() : openCamera(); }
    if (saving && now >= saving) finishSave();
    if (feedbackUntil && now >= feedbackUntil) { feedback = HOME_HINT; feedbackUntil = 0; }
    (screen === 'main' ? drawMain : screen === 'camera' ? drawCamera : drawPicture)();
  }

  // The WS2812 status LED: solid purple while a shot is written (camera_ui.cpp), off otherwise.
  const ledOn = () => saving > 0;
  return { canvas, update, press, inputs, addPhoto, ledOn, guide,
    get page() { return screen==='picture' && grid ? 'grid' : screen; }
  };
}
