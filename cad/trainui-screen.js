// The TrainUI XL departure board (standard edition, timertest.py) drawn on a 2D canvas with
// live MTA and Open-Meteo data, for the 3D model of the board. Portrait: the Pi rotates its
// 1024x600 panel 270 degrees, so the app lays out on 600x1024.

export const TRAIN_SCREEN = { width: 600, height: 1024 };

// Roosevelt Island, the Cornell Tech stop, as the installer's catalog names it (B06): the F, and the
// M when it runs that way. Each card's badge is whichever of them comes next.
const ROUTE_IDS = ['F', 'FX', 'M'], BADGE = 'F', ROUTE_COLOR = '#EB6800', ROUTE_TEXT = '#FFFFFF';
const SERVICE = 'F and M train', STATION = 'Roosevelt Island', SUBTITLE = 'Manhattan · F / M train';
const STATION_ID = 'B06', NORTH = 'B06N', SOUTH = 'B06S', NORTH_LABEL = 'Queens', SOUTH_LABEL = 'Downtown';
const MTA = 'https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/';
const TRAIN_URL = MTA + 'nyct%2Fgtfs-bdfm', ALERT_URL = MTA + 'camsys%2Fall-alerts';
// Where the board reads its weather; the room's window (nyc-window.js) reads the same place.
export const WEATHER_AT = { lat: 40.7592, lon: -73.9531 };
const WEATHER_URL = `https://api.open-meteo.com/v1/forecast?latitude=${WEATHER_AT.lat}&longitude=${WEATHER_AT.lon}`
  + '&current=temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m'
  + '&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=America%2FNew_York';

const BG = '#05070d', CARD = '#111926', BORDER = '#1f2b40', RIM = '#46618f', SEP = '#1b2534';
const WHITE = '#f4f7fd', MUTED = '#93a8c8', DIM = '#5c7291', CYAN = '#28d4f2', LIGHT_BLUE = '#8fd4ff';
const RED = '#ff6b6b', GREEN = '#3ddc97', AMBER = '#ffc857';
const W = TRAIN_SCREEN.width, H = TRAIN_SCREEN.height, GAP = 12, R = 18, RAIL = 5;
const FAMILY = '"DejaVu Sans", Verdana, "Bitstream Vera Sans", sans-serif';
const px = pt => Math.round(pt * 4 / 3); // Tk points on Raspberry Pi OS (tk scaling 1.33)
const ls = pt => Math.ceil(px(pt) * 1.164); // DejaVu Sans linespace
const labelH = (pt, lines = 1) => lines * ls(pt) + 4; // Tk label: 1px pad + 1px border each side
const spaced = s => [...s].join(' ');

const WEATHER_NAMES = { 0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Foggy',
  48: 'Freezing fog', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 56: 'Freezing drizzle',
  57: 'Heavy freezing drizzle', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain',
  67: 'Heavy freezing rain', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains',
  80: 'Rain showers', 81: 'Rain showers', 82: 'Heavy showers', 85: 'Snow showers', 86: 'Heavy snow showers',
  95: 'Thunderstorms', 96: 'Thunderstorms with hail', 99: 'Severe thunderstorms with hail' };
const ICON_KINDS = { clear: [0, 1], partly: [2], fog: [45, 48], drizzle: [51, 53, 55, 56, 57],
  rain: [61, 63, 65, 66, 67, 80, 81, 82], snow: [71, 73, 75, 77, 85, 86], storm: [95, 96, 99] };
const iconKind = code => Object.keys(ICON_KINDS).find(k => ICON_KINDS[k].includes(code)) || 'cloud';

function lerp(a, b, f) {
  f = Math.max(0, Math.min(1, f));
  let out = '#';
  for (let i = 1; i < 7; i += 2) {
    const x = parseInt(a.slice(i, i + 2), 16), y = parseInt(b.slice(i, i + 2), 16);
    out += Math.trunc(x + (y - x) * f).toString(16).padStart(2, '0');
  }
  return out;
}

// ---- Minimal protobuf (GTFS-realtime) reader -------------------------------------------
const utf8 = new TextDecoder();
function pb(b, p, end, cb) { // cb(field, wire, valueOrStart, end)
  const varint = () => { let v = 0, m = 1, c; do { c = b[p++]; v += (c & 127) * m; m *= 128; } while (c & 128); return v; };
  while (p < end) {
    const key = varint(), f = Math.floor(key / 8), wire = key % 8;
    if (wire === 0) cb(f, 0, varint());
    else if (wire === 2) { const n = varint(); cb(f, 2, p, p + n); p += n; }
    else if (wire === 1) p += 8;
    else if (wire === 5) p += 4;
    else throw new Error('Unsupported protobuf wire type ' + wire);
  }
}
const str = (b, s, e) => utf8.decode(b.subarray(s, e));

// parse_arrivals: next three distinct minute counts for each stop.
function parseArrivals(b, nowSec) {
  const out = { [NORTH]: [], [SOUTH]: [] }, lead = {}, soonest = {};
  pb(b, 0, b.length, (f, w, s, e) => { if (f !== 2 || w !== 2) return;
    pb(b, s, e, (f, w, s, e) => { if (f !== 3 || w !== 2) return;
      let route = ''; const stops = [];
      pb(b, s, e, (f, w, s, e) => {
        if (w !== 2) return;
        if (f === 1) pb(b, s, e, (g, w, s, e) => { if (g === 5 && w === 2) route = str(b, s, e); });
        else if (f === 2) {
          let id = '', arr = 0, dep = 0;
          pb(b, s, e, (g, w, s, e) => {
            if (g === 4 && w === 2) id = str(b, s, e);
            else if ((g === 2 || g === 3) && w === 2) pb(b, s, e, (h, w, v) => { if (h === 2 && w === 0) g === 2 ? arr = v : dep = v; });
          });
          stops.push([id, arr || dep]);
        }
      });
      if (route && !ROUTE_IDS.includes(route)) return;
      for (const [id, t] of stops) if (out[id] && t) {
        const minutes = Math.max(0, Math.floor((t - nowSec + 30) / 60));
        out[id].push(minutes);
        // The express F runs as FX; its badge is still F.
        if (!(minutes >= soonest[id])) { soonest[id] = minutes; lead[id] = route.replace(/X$/, '') || BADGE; }
      }
    });
  });
  for (const k in out) out[k] = [...new Set(out[k])].sort((a, b) => a - b).slice(0, 3);
  out.lead = lead;
  return out;
}

// refresh_status: header text of every alert naming the route or the station.
function parseAlerts(b) {
  const messages = [], mine = [STATION_ID, NORTH, SOUTH];
  pb(b, 0, b.length, (f, w, s, e) => { if (f !== 2 || w !== 2) return;
    pb(b, s, e, (f, w, s, e) => { if (f !== 5 || w !== 2) return;
      let hit = false, text = null;
      pb(b, s, e, (f, w, s, e) => {
        if (w !== 2) return;
        if (f === 5) pb(b, s, e, (g, w, s, e) => {
          if (w === 2 && ((g === 2 && ROUTE_IDS.includes(str(b, s, e))) || (g === 4 && mine.includes(str(b, s, e))))) hit = true;
        });
        else if (f === 10) pb(b, s, e, (g, w, s, e) => {
          if (g === 1 && w === 2 && text === null) pb(b, s, e, (h, w, s, e) => { if (h === 1 && w === 2) text = str(b, s, e); });
        });
      });
      if (hit) messages.push((text ?? `${SERVICE} service change`).replace(/\n/g, ' '));
    });
  });
  return messages;
}

// ---- Board ---------------------------------------------------------------------------
export function createTrainScreen(canvas) {
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const stat = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H });
  const c = stat.getContext('2d');
  const loadedAt = Date.now();

  // State, named and initialised as in Dashboard.__init__.
  const S = {
    north: null, south: null, messages: [], arrivalError: null, weather: null,
    footer: spaced('UPDATING...'), system: null, rx: 0, tx: 0, lastNet: Date.now(),
    status: { color: GREEN, title: spaced('SERVICE STATUS'), main: 'Checking service...',
      ticker: `${SERVICE} service is operating normally.    •    ` },
  };
  let dirty = true, t0, lastNow = 0, tickerStart = 0, tickerW = 1, clockKey = '', clock, anim, warned = false;

  const font = (ctx, pt) => { ctx.font = `bold ${px(pt)}px ${FAMILY}`; };
  const measure = (ctx, text, pt) => { font(ctx, pt); return ctx.measureText(text).width; };
  function wrap(ctx, text, maxW) { // Tk greedy word wrap; a word wider than a line breaks mid-word
    const lines = []; let cur = '';
    for (const word of text.split(/ +/).filter(Boolean)) {
      const cand = cur ? cur + ' ' + word : word;
      if (cur && ctx.measureText(cand).width > maxW) { lines.push(cur); cur = word; } else cur = cand;
      while (cur.length > 1 && ctx.measureText(cur).width > maxW) {
        let i = cur.length - 1; while (i > 1 && ctx.measureText(cur.slice(0, i)).width > maxW) i--;
        lines.push(cur.slice(0, i)); cur = cur.slice(i);
      }
    }
    lines.push(cur);
    return lines;
  }
  function fitted(text, maxW, max, min) { // fitted_word_size: no word split, at most two lines
    for (let pt = max; pt >= min; pt--) {
      font(c, pt);
      if (text.split(/ +/).some(word => c.measureText(word).width > maxW)) continue;
      if (wrap(c, text, maxW).length <= 2) return pt;
    }
    return min;
  }
  // A wrapping label at (x, y) of width w: returns its height. align 'right' anchors at x + w.
  function label(ctx, text, x, y, w, pt, color, align = 'left', draw = true) {
    font(ctx, pt);
    const lines = wrap(ctx, text, w - 4);
    if (draw) {
      ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
      lines.forEach((line, i) => ctx.fillText(line, align === 'right' ? x + w - 2 : x + 2, y + 2 + i * ls(pt) + Math.round(px(pt) * 0.928)));
      ctx.textAlign = 'left';
    }
    return labelH(pt, lines.length);
  }
  const text1 = (ctx, t, x, y, pt, color) => { // a plain one-line label, returns its width
    font(ctx, pt); ctx.fillStyle = color; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(t, x + 2, y + 2 + Math.round(px(pt) * 0.928));
    return ctx.measureText(t).width + 4;
  };
  const disc = (ctx, cx, cy, r, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); };

  function card(x, y, w, h, rail) { // render_card_surface: flat face, hairline, lit top rim, rail
    c.fillStyle = BORDER; c.beginPath(); c.roundRect(x, y, w, h, R); c.fill();
    c.save(); c.beginPath(); c.roundRect(x + 1, y + 1, w - 2, h - 2, R - 1); c.clip();
    c.fillStyle = CARD; c.fillRect(x, y, w, h);
    if (rail) { c.fillStyle = rail; c.fillRect(x, y, RAIL, h); }
    const rim = c.createLinearGradient(x + R, 0, x + w - R, 0);
    for (let i = 0; i <= 10; i++) rim.addColorStop(i / 10, lerp(CARD, RIM, Math.sin(Math.PI * i / 10) ** 0.5));
    c.fillStyle = rim; c.fillRect(x + R, y + 1, w - 2 * R, 1);
    c.restore();
  }

  function weatherIcon(kind, x, y, size) { // render_weather_icon, laid out on a 100 unit square
    const u = size / 100;
    const circle = (cx, cy, r, fill) => disc(c, x + cx * u, y + cy * u, r * u, fill);
    const stroke = (x1, y1, x2, y2, color, width = 6) => {
      c.strokeStyle = color; c.lineWidth = width * u; c.lineCap = 'butt';
      c.beginPath(); c.moveTo(x + x1 * u, y + y1 * u); c.lineTo(x + x2 * u, y + y2 * u); c.stroke();
    };
    const sun = (cx, cy, r) => {
      circle(cx, cy, r, AMBER);
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4, cs = Math.cos(a), sn = Math.sin(a);
        stroke(cx + cs * r * 1.35, cy + sn * r * 1.35, cx + cs * r * 1.95, cy + sn * r * 1.95, AMBER, 5);
      }
    };
    const cloud = (cx, cy, width, fill = MUTED) => {
      c.fillStyle = fill; c.beginPath(); c.roundRect(x + (cx - width / 2) * u, y + (cy - 4) * u, width * u, 20 * u, 10 * u); c.fill();
      circle(cx - width * 0.24, cy - 2, width * 0.21, fill);
      circle(cx - width * 0.01, cy - 11, width * 0.27, fill);
      circle(cx + width * 0.26, cy - 1, width * 0.19, fill);
    };
    if (kind === 'clear') sun(50, 50, 21);
    else if (kind === 'partly') { sun(38, 34, 16); cloud(54, 62, 62); }
    else if (kind === 'fog') { cloud(50, 42, 68); for (const o of [0, 13, 26]) stroke(22, 70 + o, 78, 70 + o, DIM); }
    else if (kind === 'drizzle' || kind === 'rain') {
      cloud(50, 40, 68); const len = kind === 'drizzle' ? 10 : 18;
      for (const sx of [32, 50, 68]) stroke(sx + 5, 68, sx - 3, 68 + len, CYAN);
    } else if (kind === 'snow') { cloud(50, 40, 68); for (const sx of [32, 50, 68]) circle(sx, 76, 5, WHITE); }
    else if (kind === 'storm') {
      cloud(50, 38, 68); c.fillStyle = AMBER; c.beginPath();
      [[54, 60], [38, 84], [49, 84], [44, 100], [64, 74], [52, 74], [60, 60]].forEach(([px_, py], i) => c[i ? 'lineTo' : 'moveTo'](x + px_ * u, y + py * u));
      c.fill();
    } else cloud(50, 48, 72);
  }

  function clockParts(date) {
    const parts = {};
    for (const p of new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit',
      hour12: true, weekday: 'long', month: 'long', day: 'numeric' }).formatToParts(date)) parts[p.type] = p.value;
    return { hours: parts.hour, mins: parts.minute, ampm: parts.dayPeriod,
      date: `${parts.weekday} - ${parts.month} ${parts.day}`, key: parts.hour + parts.minute + parts.day };
  }

  // Rows as _apply_arrivals writes them: [value, unit] for each of the three rows.
  function arrivalRows(times) {
    if (!times) return [['--', 'MIN'], ['--', 'MIN'], ['--', 'MIN']];
    return [0, 1, 2].map(i => {
      const t = i < times.length ? (times[i] === 0 ? 'DUE' : String(times[i])) : (!times.length && i < 2 ? '--' : '');
      return [t, t && t !== 'DUE' ? 'MIN' : ''];
    });
  }

  function stats() {
    if (!S.system) return ['CPU Temp: --°F', 'RAM: --%', 'Disk: --%', 'Load Avg: --', 'Uptime: --', 'IP: --', 'Connection: --', 'Download: --', 'Upload: --'];
    return S.system;
  }

  // ---- Static layer: everything but the LIVE pulse, the ticker and the first arrival rows.
  function drawStatic() {
    c.fillStyle = BG; c.fillRect(0, 0, W, H);
    const X = GAP, CW = W - 2 * GAP;
    anim = { rows: [] };

    // Measure the hugging rows first: the departures take whatever height is left.
    const ix = X + RAIL + 13, iw = CW - RAIL - 13 - 18;
    const tickerH = Math.max(42, ls(26) + 8);
    const statusH = 8 + label(c, S.status.title, ix, 0, iw, 15, '', 'left', false) + 4
      + label(c, S.status.main, ix, 0, iw, 34, '', 'left', false) + 6 + tickerH + 8;

    const temp = S.weather ? S.weather[0] : '--°F';
    const blockW = Math.max(measure(c, spaced('WEATHER'), 11), measure(c, temp, 32)) + 4;
    const blockH = labelH(11) + labelH(32), wLeftH = Math.max(46, blockH);
    const wRightX = X + 16 + 46 + 10 + blockW + 12, wRightW = X + CW - 18 - wRightX;
    const cond = S.weather ? S.weather[1] : 'Connecting weather...', hum = S.weather ? S.weather[2] : 'Humidity: --%';
    const wRightH = 4 + label(c, cond, wRightX, 0, wRightW, 14, '', 'left', false) + 2 + label(c, hum, wRightX, 0, wRightW, 13, '', 'left', false);
    const weatherH = 8 + Math.max(wLeftH, wRightH) + 8;

    const colW = (CW - 44 - 16) / 2, readings = stats().map(r => { const i = r.indexOf(': '); return i < 0 ? ['', r] : [r.slice(0, i).toUpperCase(), r.slice(i + 2)]; });
    const cells = readings.map(([cap, val]) => { const capW = cap ? measure(c, cap, 10) + 4 : 4; const vw = colW - capW - 5;
      return { cap, val, capW, vw, h: Math.max(labelH(10), label(c, val, 0, 0, vw, 10, '', 'left', false)) }; });
    const rowHs = []; for (let i = 0; i < cells.length; i += 2) rowHs.push(Math.max(cells[i].h, cells[i + 1]?.h || 0));
    const sysH = 10 + labelH(10) + 6 + rowHs.reduce((a, b) => a + b, 0) + 2 * (rowHs.length - 1) + 10;
    const footerH = label(c, S.footer, X, 0, CW, 10, '', 'left', false);

    // 1. Hero: LIVE, clock, station.
    let y = GAP;
    const lx = X + 18, ty = y + 9;
    const liveW = 32 + measure(c, spaced('LIVE'), 11) + 4;
    const hoursW = measure(c, clock.hours, 50) + 4, minsW = measure(c, clock.mins, 50) + 4;
    const leftW = Math.max(liveW, hoursW + 24 + minsW), leftH = 24 + 1 + labelH(50);
    const rx = lx + leftW + 10 + 8, rw = X + CW - 18 - rx;
    const stPt = fitted(STATION, rw - 4, 26, 16), subPt = fitted(SUBTITLE, rw - 4, 15, 11);
    const rowH = Math.max(leftH, label(c, STATION, rx, 0, rw, stPt, '', 'right', false) + 3 + label(c, SUBTITLE, rx, 0, rw, subPt, '', 'right', false));
    const heroH = 9 + rowH + 7 + 1 + 6 + label(c, clock.date, lx, 0, CW - 36, 16, '', 'left', false) + 9;
    card(X, y, CW, heroH);
    anim.live = [lx, ty];
    text1(c, spaced('LIVE'), lx + 32, ty + (24 - labelH(11)) / 2, 11, CYAN);
    const cy = ty + 25;
    text1(c, clock.hours, lx, cy, 50, WHITE);
    const colonX = lx + hoursW + 2, colonY = cy + (labelH(50) - 58) / 2;
    disc(c, colonX + 10, colonY + 22, 4, WHITE); disc(c, colonX + 10, colonY + 40, 4, WHITE);
    text1(c, clock.mins, colonX + 22, cy, 50, WHITE);
    const stH = label(c, STATION, rx, ty, rw, stPt, WHITE, 'right');
    label(c, SUBTITLE, rx, ty + stH + 3, rw, subPt, MUTED, 'right');
    c.fillStyle = SEP; c.fillRect(lx, ty + rowH + 7, CW - 36, 1);
    label(c, clock.date, lx, ty + rowH + 14, CW - 36, 16, MUTED);
    y += heroH + GAP;

    // 2. Departures.
    const depH = H - GAP - y - (statusH + GAP) - (weatherH + GAP) - (sysH + GAP) - footerH - GAP;
    const half = CW / 2;
    [[NORTH_LABEL, S.north], [SOUTH_LABEL, S.south]].forEach(([dest, times], col) => {
      const x = X + col * half + (col ? GAP / 2 : 0), w = half - GAP / 2;
      card(x, y, w, depH);
      const dx = x + 14 + 36 + 10, dw = w - 14 - 36 - 10 - 14, dPt = fitted(dest, dw - 4, 20, 13);
      const dH = label(c, dest, dx, 0, dw, dPt, '', 'left', false), topH = Math.max(36, dH);
      const by = y + 8 + (topH - 36) / 2;
      disc(c, x + 14 + 18, by + 18, 16, ROUTE_COLOR);
      const badge = S.lead?.[col ? SOUTH : NORTH] || BADGE;
      let bPt = 17; while (bPt > 8 && measure(c, badge, bPt) > 27) bPt--;
      font(c, bPt); c.fillStyle = ROUTE_TEXT; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(badge, x + 14 + 18, by + 18); c.textAlign = 'left'; c.textBaseline = 'alphabetic';
      label(c, dest, dx, y + 8 + (topH - dH) / 2, dw, dPt, WHITE);

      const tx = x + 12, tw = w - 24, tTop = y + 8 + topH + 2 + 2, th = y + depH - 8 - tTop;
      const natural = [labelH(38), labelH(24), labelH(24)], spare = (th - natural.reduce((a, b) => a + b) - 10) / 3;
      const rows = arrivalRows(times);
      let ry = tTop;
      rows.forEach(([value, unit], i) => {
        if (i === 1) { c.fillStyle = SEP; c.fillRect(tx, ry + 4, tw, 1); ry += 10; }
        const pt = i ? 24 : 38, rh = natural[i] + spare, top = ry + (rh - labelH(pt)) / 2;
        const unitX = tx + Math.max(measure(c, value, pt) + 4, measure(c, '120', pt)) + 10;
        // shortcut: MIN never needs to stack under its countdown at 600px wide; reflow if the size changes.
        const row = { x: tx, y: ry, w: tw, h: rh, top, unitX, value, unit, minutes: times && times[0] };
        if (i) { text1(c, value, tx, top, pt, MUTED); if (unit) text1(c, unit, unitX, top, pt, lerp(MUTED, CARD, 0.5)); }
        else anim.rows.push(row);
        ry += rh;
      });
    });
    y += depH + GAP;

    // 3. Service status, with its marquee band left for the animation.
    card(X, y, CW, statusH, S.status.color);
    let sy = y + 8;
    sy += label(c, S.status.title, ix, sy, iw, 15, S.status.color) + 4;
    sy += label(c, S.status.main, ix, sy, iw, 34, WHITE) + 6;
    anim.ticker = [ix, sy, iw, tickerH];
    y += statusH + GAP;

    // 4. Weather.
    card(X, y, CW, weatherH);
    if (S.weather) weatherIcon(iconKind(S.weather[3]), X + 16, y + 8 + (wLeftH - 46) / 2, 46);
    const bx = X + 16 + 56, byy = y + 8 + (wLeftH - blockH) / 2;
    text1(c, spaced('WEATHER'), bx, byy, 11, DIM);
    text1(c, temp, bx, byy + labelH(11), 32, WHITE);
    const ch = label(c, cond, wRightX, y + 12, wRightW, 14, WHITE);
    label(c, hum, wRightX, y + 12 + ch + 2, wRightW, 13, MUTED);
    y += weatherH + GAP;

    // 5. System health, two columns.
    card(X, y, CW, sysH);
    text1(c, spaced('SYSTEM HEALTH'), X + 22, y + 10, 10, MUTED);
    let gy = y + 10 + labelH(10) + 6;
    rowHs.forEach((rh, r) => {
      for (let k = 0; k < 2; k++) {
        const cell = cells[r * 2 + k]; if (!cell) continue;
        const cx = X + 22 + k * (colW + 16), top = gy + (rh - cell.h) / 2;
        if (cell.cap) text1(c, cell.cap, cx, top + (cell.h - labelH(10)) / 2, 10, DIM);
        label(c, cell.val, cx + cell.capW + 5, top, cell.vw, 10, WHITE);
      }
      gy += rh + 2;
    });
    y += sysH + GAP;

    // 6. Footer.
    label(c, S.footer, X, y, CW, 10, DIM);
  }

  // ---- Animated parts, time-based so a caller at a few frames a second still sees them right.
  function drawAnimated(now, full) {
    const step = Math.floor(now / 33) % 18;
    const snappy = ((Math.sin(step * 50 * Math.PI / 180) + 1) / 2) ** 4;
    const restore = (x, y, w, h) => { if (!full) g.drawImage(stat, x, y, w, h, x, y, w, h); };

    const [lx, ly] = anim.live; // pulse rings round the LIVE dot
    restore(lx, ly, 32, 24);
    g.save(); g.beginPath(); g.rect(lx, ly, 32, 24); g.clip(); g.lineWidth = 2;
    for (const [p, from] of [[step / 18, LIGHT_BLUE], [((step + 9) % 18) / 18, CYAN]]) {
      g.strokeStyle = lerp(from, CARD, p); g.beginPath(); g.arc(lx + 16, ly + 12, 4 + 10 * p, 0, Math.PI * 2); g.stroke();
    }
    g.restore();
    disc(g, lx + 16, ly + 12, 4, CYAN);

    for (const row of anim.rows) { // _apply_tier_flashing on the next arrival
      const m = row.minutes;
      const color = m == null ? CYAN : m <= 3 ? lerp(MUTED, RED, snappy) : m <= 5 ? lerp(MUTED, CYAN, snappy) : CYAN;
      if (!full && color === row.drawn) continue;
      row.drawn = color;
      restore(row.x, row.y, row.w, row.h);
      text1(g, row.value, row.x, row.top, 38, color);
      if (row.unit) text1(g, row.unit, row.unitX, row.top, 38, lerp(color, CARD, 0.5));
    }

    const [tx, ty, tw, th] = anim.ticker; // the marquee, 300 px/s
    restore(tx, ty, tw, th);
    const pos = -((Math.max(0, now - tickerStart) / 1000 * 300) % tickerW);
    g.save(); g.beginPath(); g.rect(tx, ty, tw, th); g.clip();
    font(g, 26); g.fillStyle = MUTED; g.textBaseline = 'middle'; g.textAlign = 'left';
    g.fillText(S.status.ticker, tx + pos, ty + th / 2); g.fillText(S.status.ticker, tx + pos + tickerW, ty + th / 2);
    g.restore(); g.textBaseline = 'alphabetic';
  }

  // _set_status
  function setStatus() {
    const alert = S.messages.length > 0, err = !!S.arrivalError && !alert;
    const next = alert ? { color: AMBER, title: spaced('SERVICE ALERT'), main: 'Service Change', msg: S.messages[0] }
      : err ? { color: AMBER, title: spaced('LIVE DATA STATUS'), main: 'Connection Issue', msg: `MTA arrivals unavailable. Retrying automatically. ${S.arrivalError}` }
      : { color: GREEN, title: spaced('SERVICE STATUS'), main: 'Good Service', msg: `${SERVICE} service is operating normally.` };
    next.ticker = `${next.msg}    •    `;
    if (next.ticker !== S.status.ticker) tickerStart = lastNow;
    S.status = next;
    tickerW = Math.max(1, measure(g, next.ticker, 26));
  }

  // ---- Data, on timertest.py's schedule (first run offset, then interval).
  async function get(url) {
    const res = await fetch(url, { signal: AbortSignal.timeout(12000), cache: 'no-store' });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText} for url: ${url}`);
    const buf = await res.arrayBuffer();
    S.rx += buf.byteLength; S.tx += 400; // feeds the Download/Upload readout
    return new Uint8Array(buf);
  }
  const fmtSpeed = b => b > 1048576 ? `${(b / 1048576).toFixed(1)} MB/s` : b > 1024 ? `${(b / 1024).toFixed(1)} KB/s` : `${Math.trunc(b)} B/s`;
  const jobs = {
    // If the live feed fails (offline, blocked, MTA down) the board runs a simulated F train instead
    // of an error card, so a visitor still sees it working: one every 8 minutes each way.
    trains: [0, 30000, async () => {
      try { return parseArrivals(await get(TRAIN_URL), Date.now() / 1000); }
      catch {
        const minute = Math.floor(Date.now() / 60000), due = offset => [0, 8, 16].map(k => (8 - (minute + offset) % 8) % 8 + k);
        return { [NORTH]: due(0), [SOUTH]: due(3), lead: { [NORTH]: 'F', [SOUTH]: 'F' } };
      }
    }, v => {
      S.arrivalError = null; S.north = v[NORTH]; S.south = v[SOUTH]; S.lead = v.lead; setStatus();
      const cl = clockParts(new Date()); S.footer = `UPDATED AT ${cl.hours}:${cl.mins} ${cl.ampm}`;
    }],
    system: [1000, 5000, async () => { // simulated: the browser has no Pi to read
      const now = Date.now(), dt = (now - S.lastNet) / 1000 || 5, up = 187020 + (now - loadedAt) / 1000;
      const out = ['CPU Temp: 129°F (54°C)', 'RAM: 241MB / 427MB (56%)', 'Disk: 5.7GB / 28.8GB (20%)',
        'Load Avg: 0.86, 0.91, 0.88', `Uptime: ${Math.floor(up / 3600)}h ${Math.floor(up % 3600 / 60)}m`,
        'IP: 192.168.1.50', 'Connection: Home Wi-Fi', `Download: ${fmtSpeed(S.rx / dt)}`, `Upload: ${fmtSpeed(S.tx / dt)}`];
      S.rx = S.tx = 0; S.lastNet = now;
      return out;
    }, v => { S.system = v; }],
    weather: [2500, 600000, async () => {
      try {
        const cur = JSON.parse(utf8.decode(await get(WEATHER_URL))).current, code = Math.trunc(cur.weather_code);
        return [Math.round(cur.temperature_2m), WEATHER_NAMES[code] || 'Conditions unavailable', Math.round(cur.wind_speed_10m), Math.round(cur.relative_humidity_2m), code];
      } catch { return [72, 'Conditions unavailable', 5, 50, 0]; } // what refresh_weather falls back to
    }, ([t, cond, wind, hum, code]) => { S.weather = [`${t}°F`, `${cond} • ${wind} mph wind`, `Humidity: ${hum}%`, code]; }],
    status: [5000, 300000, async () => parseAlerts(await get(ALERT_URL)), v => { S.messages = v; setStatus(); }],
  };
  const busy = {}, due = {};
  function schedule(elapsed) {
    for (const kind in jobs) {
      const [first, every, run, apply] = jobs[kind];
      due[kind] ??= first;
      if (elapsed < due[kind]) continue;
      due[kind] = Math.max(due[kind] + every, elapsed); // after a pause, run once and carry on
      if (busy[kind]) continue;
      busy[kind] = true;
      run().then(apply, err => {
        S.footer = 'LAST UPDATE FAILED - RETRYING AUTOMATICALLY';
        if (kind === 'trains') { S.arrivalError = err?.message || String(err); setStatus(); }
      }).catch(e => console.warn('trainui-screen:', e)).finally(() => { busy[kind] = false; dirty = true; });
    }
  }

  tickerW = Math.max(1, measure(g, S.status.ticker, 26));
  return {
    // The live data, for TrainUI Mini beside it to show the same trains.
    state: S,
    // Draws a frame; returns true when the canvas changed (always while the ticker runs).
    update(nowMs) {
      try {
        lastNow = nowMs;
        if (t0 === undefined) t0 = nowMs;
        schedule(nowMs - t0);
        const cl = clockParts(new Date());
        if (cl.key !== clockKey) { clockKey = cl.key; clock = cl; dirty = true; }
        const full = dirty;
        if (dirty) { drawStatic(); dirty = false; g.drawImage(stat, 0, 0); }
        drawAnimated(nowMs, full);
        return true;
      } catch (e) {
        if (!warned) { warned = true; console.warn('trainui-screen:', e); }
        return false;
      }
    },
  };
}
