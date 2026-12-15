(() => {
  var __create = Object.create;
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getProtoOf = Object.getPrototypeOf;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
    get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
  }) : x)(function(x) {
    if (typeof require !== "undefined") return require.apply(this, arguments);
    throw Error('Dynamic require of "' + x + '" is not supported');
  });
  var __commonJS = (cb, mod) => function __require2() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
    // If the importer is in node compatibility mode or this is not an ESM
    // file that has been converted to a CommonJS file using a Babel-
    // compatible transform (i.e. "__esModule" has not been set), then set
    // "default" to the CommonJS "module.exports" for node compatibility.
    isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
    mod
  ));

  // src/robot-addresses.cjs
  var require_robot_addresses = __commonJS({
    "src/robot-addresses.cjs"(exports, module) {
      "use strict";
      function normalizeUrl2(value) {
        if (typeof value !== "string" || !value.trim() || value.length > 2048) throw Error("Enter the robot IP address or URL.");
        const raw = value.trim(), u = new URL(raw.includes("://") ? raw : `http://${raw}`);
        if (!["http:", "https:"].includes(u.protocol) || u.username || u.password) throw Error("Use an HTTP or HTTPS address. Enter passwords in the sign-in prompt.");
        return u.href;
      }
      function cleanSsid(value) {
        const s = String(value || "").trim();
        if (new TextEncoder().encode(s).length > 32 || /[\r\n\0]/.test(s)) throw Error("Wi-Fi names must be at most 32 bytes.");
        return s;
      }
      var RobotAddresses2 = class {
        constructor() {
          this.data = { version: 2, robots: [], lastId: null };
        }
        list(ssid = "") {
          return [...this.data.robots].sort((a, b) => Number(b.ssid === ssid && !!ssid) - Number(a.ssid === ssid && !!ssid) || (b.lastOpened || 0) - (a.lastOpened || 0) || a.name.localeCompare(b.name));
        }
        find(id) {
          return this.data.robots.find((p) => p.id === id);
        }
        get(id) {
          const p = this.find(id);
          if (!p) throw Error("Saved robot was not found.");
          return p;
        }
        upsert(input, { opened = false, connected = false, title = "" } = {}) {
          const url = normalizeUrl2(input.url), ssid = cleanSsid(input.ssid), typed = String(input.name || "").trim().slice(0, 90);
          const old = input.id ? this.get(input.id) : this.data.robots.find((p2) => p2.url === url && p2.ssid === ssid);
          const explicit = !!typed && !(old?.autoName && typed === old.name), kind = ["web", "ftc"].includes(input.kind) ? input.kind : input.kind === "auto" ? void 0 : old?.url === url ? old.kind : void 0;
          const controllerCount = input.controllerCount === void 0 ? old?.controllerCount || 1 : Number(input.controllerCount);
          if (![1, 2].includes(controllerCount)) throw Error("Choose one or two controllers.");
          const p = { id: old?.id || globalThis.crypto.randomUUID(), name: explicit ? typed : title.slice(0, 90) || old?.name || ssid || new URL(url).hostname, url, ssid, controllerCount, autoName: !explicit, createdAt: old?.createdAt || Date.now(), lastOpened: opened ? Date.now() : old?.lastOpened || 0 };
          if (connected) p.lastConnectedAt = Date.now();
          else if (old?.lastConnectedAt) p.lastConnectedAt = old.lastConnectedAt;
          if (kind) p.kind = kind;
          this.data.robots = this.data.robots.filter((p2) => p2.id !== p.id);
          this.data.robots.push(p);
          if (opened) this.data.lastId = p.id;
          this.save();
          return p;
        }
        updateTitle(id, title) {
          const p = this.get(id);
          if (p.autoName && title && title !== "about:blank") {
            p.name = String(title).slice(0, 90);
            this.save();
          }
          return p;
        }
        remove(id) {
          this.get(id);
          this.data.robots = this.data.robots.filter((p) => p.id !== id);
          if (this.data.lastId === id) this.data.lastId = null;
          this.save();
        }
      };
      module.exports = { RobotAddresses: RobotAddresses2, normalizeUrl: normalizeUrl2, cleanSsid };
    }
  });

  // src/sim-geometry.cjs
  var require_sim_geometry = __commonJS({
    "src/sim-geometry.cjs"(exports, module) {
      "use strict";
      var deflectionFor = (size) => size > 60 * 1024 * 1024 ? 0.04 : size > 15 * 1024 * 1024 ? 0.025 : 0.012;
      function merge(meshes) {
        let vertices = 0, triangles = 0;
        for (const m of meshes) {
          vertices += m.position.length / 3;
          triangles += m.index.length / 3;
        }
        const positions = new Float32Array(vertices * 3), normals = new Float32Array(vertices * 3), colors = new Uint8Array(vertices * 3), index = new Uint32Array(triangles * 3), part = new Float32Array(vertices);
        let v = 0, t = 0;
        for (const [k, m] of meshes.entries()) {
          const p = m.position, n = m.normal, c = (m.color || [0.62, 0.65, 0.7]).map((x) => Math.round(Math.max(0, Math.min(1, x)) * 255)), count = p.length / 3;
          positions.set(p, v * 3);
          if (n && n.length === p.length) normals.set(n, v * 3);
          for (let i = 0; i < count; i++) {
            colors[(v + i) * 3] = c[0];
            colors[(v + i) * 3 + 1] = c[1];
            colors[(v + i) * 3 + 2] = c[2];
          }
          const idx = m.index;
          for (let i = 0; i < idx.length; i++) index[t + i] = idx[i] + v;
          part.fill(k, v, v + count);
          v += count;
          t += idx.length;
        }
        return { positions, normals, colors, index, part, parts: meshes.length, triangles };
      }
      var SHOOTER_WORDS = /turret|shoot|launch|cannon/i;
      var SHOOTER_PARTS = /fly ?wheel|\bhood\b/i;
      var MECHANISM_WORDS = /turret|shoot|launch|fly ?wheel|cannon|intake|ramp|kicker|deploy|sweeper|collector/i;
      var HARDWARE_WORDS = /\b(ring|gear|bearing|plate|base|mount|bracket|spacer|shaft|axle|bolt|screw|nut|washer|standoff|belt|pulley|motor|servo|roller|(?<!fly ?)wheel)s?\b/i;
      var SIDE_WORDS = /* @__PURE__ */ new Set(["left", "right", "front", "back", "rear", "l", "r", "lh", "rh", "a", "b", "one", "two", "first", "second", "1st", "2nd", "top", "bottom", "upper", "lower", "inner", "outer"]);
      var copyBase = (name) => String(name || "").toLowerCase().replace(/<(\d+)>/g, " $1 ").replace(/([a-z])(\d)/g, "$1 $2").replace(/(\d)([a-z])/g, "$1 $2").split(/[^a-z0-9]+/).filter((w) => w && !SIDE_WORDS.has(w) && !/^\d+$/.test(w)).join(" ");
      function mechanismsIn(n, all) {
        const partOf = (c) => SHOOTER_WORDS.test(n.name || "") && !/(turret|shooter|launcher|cannon)s\b/i.test(n.name || "") && SHOOTER_PARTS.test(c.name) && !SHOOTER_WORDS.test(c.name);
        const kids = [...n.children.values()].filter((c) => all(c).length >= 2 && MECHANISM_WORDS.test(c.name) && !HARDWARE_WORDS.test(c.name) && !partOf(c));
        const copies = kids.filter((c) => kids.some((d) => d !== c && d.name.trim().toLowerCase() !== c.name.trim().toLowerCase() && copyBase(c.name) && copyBase(c.name) === copyBase(d.name)));
        const shooters = kids.filter((c) => /turret|shoot|launch|fly ?wheel|cannon/i.test(c.name));
        return copies.length >= 2 ? copies : shooters.length >= 2 ? shooters : [];
      }
      function groups(meshes) {
        const tree2 = { children: /* @__PURE__ */ new Map(), meshes: [] };
        meshes.forEach((m, i) => {
          let node = tree2;
          for (const name of m.path || []) {
            let next = node.children.get(name);
            if (!next) node.children.set(name, next = { name, key: (node.key ? node.key + "/" : "") + name, children: /* @__PURE__ */ new Map(), meshes: [] });
            node = next;
          }
          node.meshes.push(i);
        });
        let level = tree2;
        while (level.children.size === 1 && !level.meshes.length) level = [...level.children.values()][0];
        if (level.children.size < 2) return [];
        const instanceOf = (node, x) => node.startsWith(x) && /^(\s*<\d+>|[-_ ]\d+|\s+v\d+:\d+|:\d+)?$/.test(node.slice(x.length));
        const own = (n) => [...new Set(n.meshes.map((i) => String(meshes[i].name || "")).filter((x) => x && !instanceOf(String(n.name || ""), x)))];
        const all = (n, out2 = []) => {
          out2.push(...n.meshes);
          for (const c of n.children.values()) all(c, out2);
          return out2;
        }, inner = (n, out2 = []) => {
          for (const x of own(n)) if (out2.length < 24) out2.push(x);
          for (const c of n.children.values()) {
            if (out2.length < 24) out2.push(c.name);
            inner(c, out2);
          }
          return out2;
        };
        const group = (n, list, names2) => {
          const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
          for (const i of list) {
            const p = meshes[i].position;
            for (let k = 0; k < p.length; k += 3) for (let a = 0; a < 3; a++) {
              const v = p[k + a];
              if (v < lo[a]) lo[a] = v;
              if (v > hi[a]) hi[a] = v;
            }
          }
          return lo.every(Number.isFinite) ? { name: String(n.name || "").slice(0, 80), key: n.key, inner: names2.map((v) => String(v).slice(0, 80)), box: [...lo, ...hi].map((v) => +v.toFixed(3)) } : null;
        };
        const out = [], visit = (n, depth) => {
          const inside = depth < 2 ? mechanismsIn(n, all) : [];
          if (!inside.length) {
            out.push(group(n, all(n), inner(n)));
            return;
          }
          const rest = [...n.meshes], restNames = own(n);
          for (const c of n.children.values()) if (!inside.includes(c)) {
            rest.push(...all(c));
            restNames.push(c.name, ...inner(c));
          }
          if (rest.length) out.push(group(n, rest, restNames.slice(0, 24)));
          for (const c of inside) visit(c, depth + 1);
        };
        for (const n of level.children.values()) visit(n, 0);
        return out.filter(Boolean).slice(0, 64);
      }
      function tree(meshes) {
        const nodes = [], key = /* @__PURE__ */ new Map(), node = (name, parent) => {
          const k = parent + "/" + name;
          let i = key.get(k);
          if (i === void 0) {
            i = nodes.length;
            key.set(k, i);
            nodes.push({ name: String(name).slice(0, 80), parent });
          }
          return i;
        };
        const leaf = meshes.map((m) => {
          let at = -1;
          for (const name of m.path || []) at = node(name, at);
          const own = String(m.name || "");
          if (own && own !== String((m.path || []).at(-1) || "").replace(/\s*<\d+>$/, "")) at = node(own, at);
          return at < 0 ? node("Part", -1) : at;
        });
        return { nodes, leaf };
      }
      function names(meshes) {
        const out = /* @__PURE__ */ new Set();
        for (const m of meshes) for (const name of [...m.path || [], m.name]) if (name && out.size < 2e3) out.add(String(name).replace(/\s*<\d+>$/, "").slice(0, 80));
        return [...out];
      }
      module.exports = { merge, groups, tree, names, deflectionFor };
    }
  });

  // ui/controllers.js
  var require_controllers = __commonJS({
    "ui/controllers.js"(exports, module) {
      "use strict";
      (function(root, factory) {
        if (typeof module === "object" && module.exports) module.exports = factory();
        else root.DeckControllers = factory();
      })(typeof self !== "undefined" ? self : exports, function() {
        const signatures = { steamdeck: /steam\s*deck|28de[\s\S]*1205/i, ally: /rog\s*(?:xbox\s*)?ally|0b05[\s\S]*(?:1abe|1b4c)/i, legion: /legion\s*go/i };
        const vendors = { "045e": ["Microsoft Xbox", "xbox"], "054c": ["Sony PlayStation", "playstation"], "057e": ["Nintendo", "nintendo"], "046d": ["Logitech"], "2dc8": ["8BitDo"], "0f0d": ["HORI"], "0e6f": ["PDP"], "24c6": ["PowerA"], "20d6": ["PowerA"], "1532": ["Razer"], "0738": ["Mad Catz"], "1038": ["SteelSeries"], "3537": ["GameSir"], "05ac": ["Apple"], "0b05": ["ASUS"], "17ef": ["Lenovo"], "146b": ["Nacon"], "3285": ["Nacon"], "10f5": ["Turtle Beach"], "2e24": ["Hyperkin"], "044f": ["Thrustmaster"], "06a3": ["Saitek"], "2c22": ["Qanba"], "11c0": ["Betop"], "2563": ["ShanWan"], "0079": ["DragonRise"], "1949": ["Amazon Luna"], "18d1": ["Google Stadia"], "2f24": ["GameSir"], "1bad": ["Harmonix"], "12bd": ["Gembird"], "0583": ["Padix"], "1a34": ["ACRUX"], "2833": ["Meta"], "0955": ["NVIDIA SHIELD"], "0c12": ["Zeroplus"], "1689": ["Razer"], "15e4": ["Numark"], "3767": ["Fanatec"] };
        function connected(pads) {
          return Array.from(pads || []).filter((p) => p?.connected).sort((a, b) => a.index - b.index);
        }
        function defaultPad(pads, hardware2) {
          const all = connected(pads).filter((p) => p.mapping === "standard"), signature = signatures[hardware2.controllerFamily || (hardware2.steamDeck ? "steamdeck" : "")];
          return signature && all.find((p) => signature.test(p.id)) || all.find((p) => /built[ -]?in|integrated|internal|handheld/i.test(p.id)) || all.find((p) => p.mapping === "standard") || null;
        }
        function orderedPads(pads, hardware2) {
          const all = connected(pads), builtin = defaultPad(all, hardware2);
          return builtin ? [builtin, ...all.filter((p) => p.index !== builtin.index)] : all;
        }
        function identity(pad, hardware2 = {}) {
          if (!pad) return { name: "No controller assigned", art: "generic", known: false, note: "Connect a controller and press a button." };
          const id = String(pad.id || ""), prefix = id.match(/^([\da-f]{4})-([\da-f]{4})-/i), vendor = (id.match(/vendor:\s*([\da-f]{4})/i)?.[1] || prefix?.[1])?.toLowerCase(), product = (id.match(/product:\s*([\da-f]{4})/i)?.[1] || prefix?.[2])?.toLowerCase();
          const result = (name, art = "generic", note = "Model identified from the controller\u2019s reported product name.") => ({ name, art, known: true, note });
          const usbNames = { "054c:0ce6": ["DualSense controller", "playstation"], "054c:0df2": ["DualSense Edge controller", "playstation"], "054c:05c4": ["DualShock 4 controller", "playstation"], "054c:09cc": ["DualShock 4 controller", "playstation"], "054c:0ba0": ["DualShock 4 USB receiver", "playstation"], "054c:0268": ["DualShock 3 / SIXAXIS controller", "playstation"], "054c:0e5f": ["PlayStation Access controller", "playstation"], "057e:2009": ["Nintendo Switch Pro controller", "nintendo"], "057e:2006": ["Nintendo Joy-Con (L)", "nintendo"], "057e:2007": ["Nintendo Joy-Con (R)", "nintendo"], "057e:200e": ["Nintendo Joy-Con pair / charging grip", "nintendo"], "046d:c21d": ["Logitech F310 controller"], "046d:c21e": ["Logitech F510 controller"], "046d:c21f": ["Logitech F710 controller"] };
          const usbName = usbNames[vendor + ":" + product];
          if (usbName) return result(usbName[0], usbName[1] || "generic", "Identified from the reported vendor and product IDs. Virtual drivers can hide the physical model.");
          if (/steam\s*deck/i.test(id) || vendor === "28de" && product === "1205") return result(hardware2.controllerFamily === "steamdeck" && hardware2.model ? hardware2.model + " controls" : "Steam Deck controls", "steamdeck");
          if (/rog\s*(?:xbox\s*)?ally/i.test(id)) return result(/ally x\b/i.test(id) ? "ROG Ally X controls" : "ROG Ally controls");
          if (/legion\s*go/i.test(id)) return result(/legion go s\b/i.test(id) ? "Lenovo Legion Go S controls" : /legion go 2\b/i.test(id) ? "Lenovo Legion Go 2 controls" : "Lenovo Legion Go controls");
          if (/dualsense/i.test(id)) return result(/edge/i.test(id) ? "DualSense Edge controller" : "DualSense controller", "playstation");
          if (/dualshock\s*4|\bps4\b/i.test(id)) return result("DualShock 4 controller", "playstation");
          if (/xbox.*series|series [xs].*controller/i.test(id)) return result("Xbox Series controller", "xbox");
          if (/xbox\s*one/i.test(id)) return result("Xbox One controller", "xbox");
          if (/switch.*pro controller|pro controller.*switch/i.test(id)) return result("Nintendo Switch Pro controller", "nintendo");
          if (vendor === "046d" && ["c216", "c218", "c219"].includes(product)) return result("Logitech controller", "generic", "This DirectInput product ID is shared by multiple Logitech models.");
          if (/logitech|8bitdo|gamesir|gulikit|steelseries|razer|powera|\bpdp\b|\bhori\b|nacon|turtle beach|\bscuf\b/i.test(id)) return result(id.replace(/\s*\(.*$/, "").replace(/\s*\b(?:vendor|product):.*$/i, "").trim().slice(0, 80));
          const brand = vendor && !(vendor === "045e" && product === "028e") && vendors[vendor];
          if (brand) return result(brand[0] + " controller", brand[1] || "generic", "Brand identified from the reported vendor ID; this product ID is not in the catalog.");
          return { name: "Generic controller", art: "generic", known: false, note: /xinput|x.?box|28de/i.test(id) ? "This Xbox-compatible or virtual driver does not reliably identify the physical controller." : "The physical model is not identifiable from this driver description." };
        }
        function buttonLabels(pad) {
          const labels = ["A \xB7 South", "B \xB7 East", "X \xB7 West", "Y \xB7 North", "LB", "RB", "LT", "RT", "Back / View", "Start / Menu", "Left stick click", "Right stick click", "D-pad up", "D-pad down", "D-pad left", "D-pad right", "Guide / Home"];
          if (pad && pad.mapping !== "standard") return labels.map((_, i) => "Raw button " + i);
          const identified = identity(pad), art = identified.art;
          if (art === "nintendo") labels.splice(0, 10, "B \xB7 South", "A \xB7 East", "Y \xB7 West", "X \xB7 North", "L", "R", "ZL", "ZR", "Minus", "Plus");
          if (/Joy-Con \([LR]\)/.test(identified.name)) labels.splice(0, 10, "South", "East", "West", "North", "Left shoulder", "Right shoulder", "Left trigger", "Right trigger", "Back / View", "Start / Menu");
          if (art === "playstation") labels.splice(0, 10, "Cross \xB7 South", "Circle \xB7 East", "Square \xB7 West", "Triangle \xB7 North", "L1", "R1", "L2", "R2", "Share / Create", "Options");
          return labels;
        }
        class Assignments {
          constructor() {
            this.users = { 1: null, 2: null };
            this.identities = { 1: null, 2: null };
            this.automaticUser1 = false;
          }
          assign(user, pad, { swap = false, automatic = false } = {}) {
            const other = 3 - user, released = [];
            if (user === 1 || this.users[other] === pad.index) this.automaticUser1 = user === 1 && automatic;
            if (this.users[user] === pad.index && this.identities[user] === pad.id) return { changed: false, released };
            if (this.users[other] === pad.index) {
              this.users[other] = swap ? this.users[user] : null;
              this.identities[other] = swap ? this.identities[user] : null;
              released.push(other);
            }
            this.users[user] = pad.index;
            this.identities[user] = pad.id;
            return { changed: true, released };
          }
          sync(pads, hardware2) {
            const all = connected(pads), disconnected = [];
            for (const user of [1, 2]) if (this.users[user] !== null && !all.some((p) => p.index === this.users[user] && p.id === this.identities[user])) {
              this.users[user] = null;
              this.identities[user] = null;
              disconnected.push(user);
            }
            const candidate = this.users[1] === null || this.automaticUser1 ? defaultPad(all.filter((p) => p.index !== this.users[2]), hardware2) : null;
            const automatic = candidate && candidate.index !== this.users[1] ? candidate : null;
            if (automatic) this.assign(1, automatic, { automatic: true });
            return { disconnected, automatic };
          }
          snapshot(pads) {
            const all = connected(pads);
            return [1, 2].map((user) => {
              const p = all.find((p2) => p2.index === this.users[user] && p2.id === this.identities[user]);
              return p ? { id: p.id, index: p.index, mapping: p.mapping, connected: true } : null;
            });
          }
        }
        return { defaultPad, orderedPads, Assignments, identity, buttonLabels };
      });
    }
  });

  // ui/controller-calibration.js
  var require_controller_calibration = __commonJS({
    "ui/controller-calibration.js"(exports, module) {
      "use strict";
      (function(root, factory) {
        if (typeof module === "object" && module.exports) module.exports = factory();
        else root.DeckCalibration = factory();
      })(typeof self !== "undefined" ? self : exports, function() {
        const clamp = (v) => Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0;
        function deadzone2(value) {
          if (!Number.isFinite(value) || value < 0 || value > 0.3) throw Error("Choose a deadzone between 0% and 30%.");
          return Math.round(value * 100) / 100;
        }
        function axes(values, zone = 0) {
          const out = Array.from({ length: 4 }, (_, i) => clamp(values?.[i]));
          if (!zone) return out;
          for (const i of [0, 2]) {
            const radius = Math.hypot(out[i], out[i + 1]);
            const scale = radius <= zone ? 0 : (Math.min(1, radius) - zone) / (1 - zone) / radius;
            out[i] *= scale;
            out[i + 1] *= scale;
          }
          return out;
        }
        class DriftSample {
          constructor() {
            this.count = 0;
            this.max = [0, 0];
            this.sum = [0, 0, 0, 0];
            this.min = [1, 1, 1, 1];
            this.high = [-1, -1, -1, -1];
          }
          add(values) {
            const a = axes(values);
            this.count++;
            a.forEach((v, i) => {
              this.sum[i] += v;
              this.min[i] = Math.min(this.min[i], v);
              this.high[i] = Math.max(this.high[i], v);
            });
            for (const [s, i] of [[0, 0], [1, 2]]) this.max[s] = Math.max(this.max[s], Math.min(1, Math.hypot(a[i], a[i + 1])));
            return this.result();
          }
          result() {
            return { count: this.count, peak: this.max.slice(), center: this.sum.map((v) => this.count ? v / this.count : 0), min: this.min.slice(), max: this.high.slice(), recommended: Math.min(0.3, Math.ceil((Math.max(...this.max) + 0.02) * 100 - 1e-9) / 100) };
          }
        }
        return { axes, deadzone: deadzone2, DriftSample };
      });
    }
  });

  // src/controller-hub.cjs
  var require_controller_hub = __commonJS({
    "src/controller-hub.cjs"(exports, module) {
      "use strict";
      var { Assignments } = require_controllers();
      var { axes: calibratedAxes } = require_controller_calibration();
      var key = (p) => p ? `${p.index}:${p.id}` : "";
      var normalizeValues = (items, max, min = 0) => Array.isArray(items) ? items.slice(0, max).map((v) => Number.isFinite(v) ? Math.max(min, Math.min(1, v)) : 0) : [];
      var flags = (values, buttons, threshold) => buttons.map((value, i) => Array.isArray(values) && i < values.length ? values[i] === true : value > threshold);
      var ControllerHub2 = class {
        constructor({ hardware: hardware2 = {}, preferred = [], persist = () => {
        }, zoneFor = () => 0 } = {}) {
          this.hardware = hardware2;
          this.preferred = preferred;
          this.persist = persist;
          this.zoneFor = zoneFor;
          this.assignments = new Assignments();
          this.pads = [];
          this.count = 2;
          this.capture = null;
          this.blocked = /* @__PURE__ */ new Set();
          this.assignment = null;
        }
        axesActive(p) {
          const zone = this.zoneFor(p.id);
          return zone > 0 && p.mapping === "standard" && p.axes.length >= 2 ? calibratedAxes(p.axes, zone).some((v) => Math.abs(v) > 0.08) : p.axesActive;
        }
        setCount(count) {
          if (![1, 2].includes(count)) throw Error("Choose one or two controllers.");
          this.count = count;
        }
        begin(slot, now = Date.now()) {
          if (![1, 2].includes(slot)) throw Error("Choose controller 1 or controller 2.");
          this.capture = { slot, deadline: now + 15e3, waiting: new Set(this.pads.filter((p) => p.pressed || this.axesActive(p)).map(key)) };
        }
        automatic() {
          this.cancel();
          this.assignments = new Assignments();
          this.preferred = [null, null];
          this.ingest(this.pads);
          this.assignments.automaticUser1 = true;
          this.persist(this.preferred);
          for (const p of this.assignments.snapshot(this.pads)) if (p) this.blocked.add(key(p));
        }
        cancel() {
          this.capture = null;
        }
        // Only on an explicit choice (leaving keyboard mode): never promote Controller 2 on a disconnect.
        promote() {
          const a = this.assignments;
          if (a.users[1] !== null || a.users[2] === null) return;
          const p = this.pads.find((p2) => p2.index === a.users[2] && p2.id === a.identities[2]);
          if (p) a.assign(1, p);
        }
        tick(now = Date.now()) {
          if (this.capture && now >= this.capture.deadline) this.capture = null;
        }
        // pin: a device id (the keyboard) that must hold Controller pinSlot (1 or 2) whenever it is present.
        ingest(values, { pin, pinSlot = 1 } = {}) {
          const seen = /* @__PURE__ */ new Set();
          this.pads = Array.from(Array.isArray(values) ? values : []).slice(0, 16).filter((p) => p && p.connected && Number.isInteger(p.index) && p.index >= 0 && p.index < 16 && typeof p.id === "string" && p.id.length <= 2048 && !seen.has(p.index) && seen.add(p.index)).map((p) => {
            const buttons = normalizeValues(p.buttons, 24);
            return { id: p.id, index: p.index, mapping: p.mapping === "standard" ? "standard" : "", connected: true, pressed: !!p.pressed, axesActive: !!p.axesActive, axes: normalizeValues(p.axes, 4, -1), buttons, buttonPressed: flags(p.buttonPressed, buttons, 0.5), buttonTouched: flags(p.buttonTouched, buttons, 0) };
          });
          for (const slot2 of [1, 2]) if (!this.pads.some((p) => p.index === this.assignments.users[slot2] && p.id === this.assignments.identities[slot2])) {
            this.assignments.users[slot2] = null;
            this.assignments.identities[slot2] = null;
          }
          this.tick();
          for (const p of this.pads) if (!p.pressed && !this.axesActive(p)) this.blocked.delete(key(p));
          if (this.capture) {
            for (const p of this.pads) if (!p.pressed && (p.mapping !== "standard" || !this.axesActive(p))) this.capture.waiting.delete(key(p));
            const selected = this.pads.find((p) => p.id !== pin && p.pressed && !this.capture.waiting.has(key(p)));
            if (selected) {
              const slot2 = this.capture.slot;
              this.assignments.assign(slot2, selected, { swap: true });
              this.assignment = { slot: slot2, id: selected.id, serial: (this.assignment?.serial || 0) + 1 };
              this.capture = null;
              for (const p of this.assignments.snapshot(this.pads)) if (p) this.blocked.add(key(p));
              this.preferred = this.assignments.snapshot(this.pads);
              this.persist(this.preferred);
            }
          }
          for (const slot2 of [1, 2]) if (this.assignments.users[slot2] === null) {
            const wanted = this.preferred[slot2 - 1], pad = wanted && this.pads.find((p) => p.id === wanted.id && p.index === wanted.index) || wanted && this.pads.find((p) => p.id === wanted.id);
            if (pad && this.assignments.users[3 - slot2] !== pad.index) this.assignments.assign(slot2, pad);
          }
          const pinned = pin && this.pads.find((p) => p.id === pin), slot = pinSlot === 2 ? 2 : 1;
          if (pinned && slot === 2 && this.assignments.users[2] !== pinned.index) this.assignments.assign(2, pinned);
          this.assignments.sync(this.pads, this.hardware);
          if (pinned && (this.assignments.users[slot] !== pinned.index || this.assignments.identities[slot] !== pinned.id)) this.assignments.assign(slot, pinned);
          if (pinned && slot === 2 && this.assignments.users[1] === null) this.assignments.sync(this.pads, this.hardware);
          if (this.assignments.users[2] === null) {
            const second = this.pads.find((p) => p.mapping === "standard" && p.index !== this.assignments.users[1]);
            if (second) this.assignments.assign(2, second);
          }
          const present = new Set(this.pads.map(key));
          for (const blocked of this.blocked) if (!present.has(blocked)) this.blocked.delete(blocked);
        }
        state() {
          const slots = this.assignments.snapshot(this.pads);
          return { count: this.count, slots, devices: this.pads.map(({ id, index, mapping }) => ({ id, index, mapping })), readings: slots.map((slot) => slot ? this.pads.find((p) => key(p) === key(slot)) : null), automatic: this.assignments.automaticUser1, capture: this.capture ? { slot: this.capture.slot, deadline: this.capture.deadline } : null, blocked: [...this.blocked], assignment: this.assignment };
        }
      };
      module.exports = { ControllerHub: ControllerHub2 };
    }
  });

  // src/controller-output.cjs
  var require_controller_output = __commonJS({
    "src/controller-output.cjs"(exports, module) {
      "use strict";
      var { axes: calibratedAxes } = require_controller_calibration();
      function controllerOutput2({ count, slots = [], readings = [], paused, capture, blocked = [], deadzones = [] }) {
        return [0, 1].map((slot) => {
          const selected = slot < count && slots[slot], reading = readings[slot];
          if (!selected || !reading || selected.id !== reading.id || selected.index !== reading.index) return null;
          const rest = paused || capture || selected.mapping !== "standard" || blocked.includes(`${selected.index}:${selected.id}`);
          const axes = rest ? reading.axes.map(() => 0) : calibratedAxes(reading.axes, deadzones[slot] || 0);
          const buttons = reading.buttons.map((value, i) => ({ value: rest ? 0 : value, pressed: !rest && !!reading.buttonPressed?.[i], touched: !rest && !!reading.buttonTouched?.[i] }));
          return { id: selected.id, index: slot, mapping: selected.mapping, connected: true, axes, buttons };
        });
      }
      module.exports = { controllerOutput: controllerOutput2 };
    }
  });

  // ui/keyboard-layout.js
  var require_keyboard_layout = __commonJS({
    "ui/keyboard-layout.js"(exports, module) {
      "use strict";
      (function(root, factory) {
        if (typeof module === "object" && module.exports) module.exports = factory();
        else root.DeckKeyboard = factory();
      })(typeof self !== "undefined" ? self : exports, function() {
        const ID = "Keyboard (Deck Driver Station standard layout)", INDEX = 15;
        const buttons = [["Space"], ["KeyC"], ["KeyR"], ["KeyF"], ["KeyQ"], ["KeyE"], ["ShiftLeft"], ["KeyG"], ["Backquote"], ["Enter"], ["KeyX"], ["KeyM"], ["KeyI"], ["KeyK"], ["KeyJ"], ["KeyL"], []];
        const axes = [["KeyA", "KeyD"], ["KeyW", "KeyS"], ["ArrowLeft", "ArrowRight"], ["ArrowUp", "ArrowDown"]];
        const used = /* @__PURE__ */ new Set([...buttons.flat(), ...axes.flat()]);
        function code(input) {
          return input.code || (/^[a-z]$/i.test(input.key || "") ? "Key" + input.key.toUpperCase() : /^[0-9]$/.test(input.key || "") ? "Digit" + input.key : { " ": "Space", Shift: "ShiftLeft", "`": "Backquote" }[input.key] || input.key);
        }
        function stick(x, y) {
          const length = Math.hypot(x, y);
          return length > 1 ? [x / length, y / length] : [x, y];
        }
        const sticks = [["ls-up", "Left stick up", 1, 0], ["ls-left", "Left stick left", 0, 0], ["ls-down", "Left stick down", 1, 1], ["ls-right", "Left stick right", 0, 1], ["rs-up", "Right stick up", 3, 0], ["rs-left", "Right stick left", 2, 0], ["rs-down", "Right stick down", 3, 1], ["rs-right", "Right stick right", 2, 1]];
        const buttonNames = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "Back", "Start", "Left stick click", "Right stick click", "D-pad up", "D-pad down", "D-pad left", "D-pad right"];
        const INPUTS = [...sticks.map(([id, name, axis, side]) => ({ id, name, axis, side })), ...buttonNames.map((name, button) => ({ id: "b" + button, name, button }))];
        const DEFAULT_KEYS = Object.freeze(Object.fromEntries(INPUTS.map((input) => [input.id, input.button !== void 0 ? buttons[input.button][0] : axes[input.axis][input.side]])));
        const DEFAULT_NAME = "Default";
        const clean = (keys) => Object.fromEntries(INPUTS.map((input) => [input.id, typeof keys?.[input.id] === "string" ? keys[input.id] : ""]));
        function bindingOf(keys = DEFAULT_KEYS) {
          keys = clean(keys);
          const id = (axis, side) => INPUTS.find((input) => input.axis === axis && input.side === side).id;
          return { buttons: Array.from({ length: 17 }, (_, i) => keys["b" + i] ? [keys["b" + i]] : []), axes: [0, 1, 2, 3].map((axis) => [keys[id(axis, 0)], keys[id(axis, 1)]]) };
        }
        function usedOf(keys = DEFAULT_KEYS) {
          return new Set(Object.values(clean(keys)).filter(Boolean));
        }
        function refused(value) {
          if (typeof value !== "string" || !/^[A-Za-z][A-Za-z0-9]{0,23}$/.test(value)) return "Torque cannot tell where that key is, so it cannot be a control.";
          if (value === "Escape") return "Esc cancels, so it cannot be a control.";
          if (/^F([1-9]|1[0-9]|2[0-4])$/.test(value)) return "The F-keys are Torque\u2019s own shortcuts, so they cannot be controls.";
          if (/^(Control|Alt|Meta|OS)(Left|Right)$|^(CapsLock|NumLock|ScrollLock|ContextMenu|Fn|FnLock)$/.test(value)) return "That key changes other keys, so it cannot be a control.";
          return "";
        }
        function assign(keys, id, value) {
          if (!INPUTS.some((input) => input.id === id)) throw Error("Pick a control first.");
          const next = clean(keys), moved = value ? INPUTS.find((input) => input.id !== id && next[input.id] === value) || null : null;
          if (moved) next[moved.id] = "";
          next[id] = value || "";
          return { keys: next, moved };
        }
        const inputName = (id) => INPUTS.find((input) => input.id === id)?.name || id;
        function profileName(value) {
          const name = String(value ?? "").replace(/[\x00-\x1f\x7f]+/g, " ").trim().replace(/\s+/g, " ");
          if (!name) throw Error("Type a name for the profile first.");
          if (name.length > 40) throw Error("Keep the profile name to 40 characters or fewer.");
          if (name.toLowerCase() === DEFAULT_NAME.toLowerCase()) throw Error("Default is the set of keys Torque starts with. Pick another name.");
          return name;
        }
        const FILE_KIND = "torque-keybinds";
        const fileOf = (name, keys) => ({ kind: FILE_KIND, version: 1, name, keys: clean(keys) });
        function readFile(text) {
          let data;
          try {
            data = JSON.parse(String(text).replace(/^﻿/, ""));
          } catch {
            throw Error("This file is not a Torque keybind profile. It is not JSON text.");
          }
          if (!data || typeof data !== "object" || data.kind !== FILE_KIND) throw Error("This file is not a Torque keybind profile. Export one from Controller \u2192 Keyboard \u2192 Change keybinds.");
          if (data.version !== 1) throw Error("This keybind profile was made by a newer Torque. Update Torque, then import it again.");
          const name = String(data.name ?? "").trim().toLowerCase() === DEFAULT_NAME.toLowerCase() ? DEFAULT_NAME + " copy" : profileName(data.name);
          if (!data.keys || typeof data.keys !== "object" || Array.isArray(data.keys)) throw Error("This keybind profile has no keys in it.");
          const unknown = Object.keys(data.keys).filter((id) => !INPUTS.some((input) => input.id === id));
          if (unknown.length) throw Error(`This keybind profile names controls Torque does not have: ${unknown.slice(0, 4).join(", ")}.`);
          const keys = clean(data.keys), seen = /* @__PURE__ */ new Map();
          for (const input of INPUTS) {
            const value = data.keys[input.id];
            if (value === void 0 || value === "") continue;
            if (typeof value !== "string") throw Error(`In this keybind profile, ${input.name} is not set to a key.`);
            const why = refused(value);
            if (why) throw Error(`In this keybind profile, ${input.name} uses ${/^[A-Za-z][A-Za-z0-9]{0,23}$/.test(value) ? label(value) : "a key Torque does not know"}. ${why}`);
            if (seen.has(value)) throw Error(`In this keybind profile, ${seen.get(value)} and ${input.name} both use ${label(value)}. A key can press only one control.`);
            seen.set(value, input.name);
          }
          return { name, keys };
        }
        function pad(down, keys = DEFAULT_KEYS) {
          const binding = bindingOf(keys), held = (code2) => code2 && down.has(code2) ? 1 : 0, raw = binding.axes.map(([negative, positive]) => held(positive) - held(negative));
          const values = [...stick(raw[0], raw[1]), ...stick(raw[2], raw[3])], pressed = binding.buttons.map((codes) => codes.some((code2) => down.has(code2)) ? 1 : 0);
          return { id: ID, index: INDEX, mapping: "standard", connected: true, pressed: pressed.some(Boolean), axesActive: values.some(Boolean), axes: values, buttons: pressed, buttonPressed: pressed.map(Boolean), buttonTouched: pressed.map(Boolean) };
        }
        const isKeyboard = (p) => p?.id === ID;
        function detect(map, language = "") {
          const k = (code2) => String((map && typeof map.get === "function" ? map.get(code2) : map?.[code2]) || "").toLowerCase(), region = String(language).split("-")[1]?.toUpperCase() || "";
          if (!k("KeyQ")) return { family: "", name: "Keyboard", known: false };
          const q = k("KeyQ"), w = k("KeyW"), y = k("KeyY"), z = k("KeyZ"), semicolon = k("Semicolon"), quote = k("Quote"), bracket = k("BracketLeft"), minus = k("Minus"), backslash = k("Backslash");
          const family = !/^[a-z',;]$/.test(q) ? "Non-Latin" : q === "a" && w === "z" ? "AZERTY" : y === "z" && z === "y" ? "QWERTZ" : q === "'" && w === "," ? "Dvorak" : k("KeyE") === "f" && k("KeyR") === "p" ? "Colemak" : q === "q" && w === "w" && y === "y" ? "QWERTY" : "Other";
          let country = "";
          if (family === "QWERTY") {
            if (quote === ":") country = "Japanese";
            else if (semicolon === ";" && quote === "'") country = backslash === "#" ? "English (UK)" : region === "CA" ? "English (Canada)" : region === "AU" ? "English (Australia)" : region === "IE" ? "English (Ireland)" : "English (US)";
            else if (semicolon === "\xF1") country = region === "ES" || !region ? "Spanish" : "Spanish (Latin America)";
            else if (semicolon === "\xE7") country = quote === "~" || region === "BR" ? "Portuguese (Brazil)" : "Portuguese";
            else if (semicolon === "\xF2") country = "Italian";
            else if (semicolon === "\xF6" && quote === "\xE4") country = region === "FI" ? "Finnish" : "Swedish";
            else if (semicolon === "\xF8" && quote === "\xE6") country = "Norwegian";
            else if (semicolon === "\xE6" && quote === "\xF8") country = "Danish";
            else if (semicolon === "\u015F") country = "Turkish";
            else if (semicolon === ";" && bracket === "[") country = "English";
          } else if (family === "QWERTZ") {
            if (semicolon === "\xF6" && bracket === "\xFC") country = minus === "\xDF" ? "German" : minus === "'" ? "Swiss" : "German";
            else if (semicolon === "\u016F") country = "Czech";
            else if (semicolon === "\xF4") country = "Slovak";
            else if (semicolon === "\xE9") country = "Hungarian";
            else if (semicolon === "\u010D") country = "Croatian / Slovenian";
            else if (semicolon === "\u0142") country = "Polish";
          } else if (family === "AZERTY") country = region === "BE" ? "Belgian" : "French";
          const name = family === "Non-Latin" ? "Keyboard \xB7 non-Latin layout" : `${country ? country + " " : ""}${family} keyboard`;
          return { family, country, name, known: family !== "Other" };
        }
        const names = { Space: "Space", ShiftLeft: "Shift", ShiftRight: "Right Shift", Enter: "Enter", NumpadEnter: "Num Enter", Tab: "Tab", Backspace: "Backspace", Delete: "Delete", Insert: "Insert", Home: "Home", End: "End", PageUp: "Page Up", PageDown: "Page Down", ArrowLeft: "\u2190", ArrowRight: "\u2192", ArrowUp: "\u2191", ArrowDown: "\u2193", Backquote: "`" };
        function label(code2, map) {
          if (!code2) return "";
          if (/^Numpad/.test(code2) && !names[code2]) return "Num " + code2.slice(6).replace("Decimal", ".").replace("Add", "+").replace("Subtract", "\u2212").replace("Multiply", "\xD7").replace("Divide", "/");
          const key = map && typeof map.get === "function" ? map.get(code2) : map?.[code2];
          if (names[code2] && (code2 !== "Backquote" || !key)) return names[code2];
          return key ? String(key).toUpperCase() : code2.replace(/^Key|^Digit/, "");
        }
        return { ID, INDEX, buttons, axes, used, code, pad, isKeyboard, detect, label, INPUTS, DEFAULT_KEYS, DEFAULT_NAME, bindingOf, usedOf, refused, assign, inputName, profileName, fileOf, readFile };
      });
    }
  });

  // src/keyboard-input.cjs
  var require_keyboard_input = __commonJS({
    "src/keyboard-input.cjs"(exports, module) {
      "use strict";
      var Keyboard = require_keyboard_layout();
      var KeyboardInput2 = class {
        down = /* @__PURE__ */ new Set();
        blocked = /* @__PURE__ */ new Set();
        constructor({ used = () => Keyboard.used } = {}) {
          this.used = used;
        }
        key(input) {
          input = { ...input, code: Keyboard.code(input) };
          if (!this.used().has(input.code)) return false;
          const held = this.down.has(input.code);
          if (input.type === "keyUp") {
            this.down.delete(input.code);
            this.blocked.delete(input.code);
          } else if (input.type === "keyDown" && !input.control && !input.meta && !input.alt) {
            if (this.blocked.has(input.code) && input.isAutoRepeat === false) this.blocked.delete(input.code);
            if (!this.blocked.has(input.code)) this.down.add(input.code);
          }
          return held !== this.down.has(input.code);
        }
        release() {
          const changed = this.down.size > 0;
          for (const code of this.down) this.blocked.add(code);
          this.down.clear();
          return changed;
        }
        reset() {
          this.down.clear();
          this.blocked.clear();
        }
      };
      module.exports = { KeyboardInput: KeyboardInput2 };
    }
  });

  // src/keybinds.cjs
  var require_keybinds = __commonJS({
    "src/keybinds.cjs"(exports, module) {
      "use strict";
      var K = require_keyboard_layout();
      var MAX_PROFILES = 50;
      var KeybindStore2 = class {
        constructor({ file = null, storage = null } = {}) {
          this.file = file;
          this.storage = storage;
          this.profiles = /* @__PURE__ */ new Map();
          this.active = { 1: K.DEFAULT_NAME, 2: K.DEFAULT_NAME };
        }
        load() {
          if (!this.file && !this.storage) return this;
          let data;
          try {
            data = this.storage ? this.storage.read() : JSON.parse(__require("node:fs").readFileSync(this.file, "utf8"));
          } catch {
            return this;
          }
          for (const [name, keys] of Object.entries(data?.profiles || {}).slice(0, MAX_PROFILES)) {
            try {
              const checked = K.readFile(JSON.stringify(K.fileOf(name, keys)));
              this.profiles.set(checked.name, checked.keys);
            } catch {
            }
          }
          for (const slot of [1, 2]) {
            const name = data?.active?.[slot];
            if (this.profiles.has(name)) this.active[slot] = name;
          }
          return this;
        }
        save() {
          if (!this.file && !this.storage) return;
          const data = { version: 1, profiles: Object.fromEntries(this.profiles), active: this.active };
          if (this.storage) return this.storage.write(data);
          const fs = __require("node:fs");
          fs.writeFileSync(this.file + ".tmp", JSON.stringify(data, null, 1), { mode: 384 });
          fs.renameSync(this.file + ".tmp", this.file);
        }
        slot(slot) {
          if (![1, 2].includes(slot)) throw Error("Choose controller 1 or controller 2.");
          return slot;
        }
        keys(slot) {
          const name = this.active[this.slot(slot)];
          return { ...this.profiles.get(name) || K.DEFAULT_KEYS };
        }
        state() {
          return { names: [K.DEFAULT_NAME, ...[...this.profiles.keys()].sort((a, b) => a.localeCompare(b))], active: { ...this.active }, keys: { 1: this.keys(1), 2: this.keys(2) } };
        }
        free(base) {
          if (!this.taken(base)) return base;
          for (let i = 2; ; i++) {
            const name = `${base.slice(0, 36)} ${i}`;
            if (!this.taken(name)) return name;
          }
        }
        taken(name) {
          return name.toLowerCase() === K.DEFAULT_NAME.toLowerCase() || [...this.profiles.keys()].some((n) => n.toLowerCase() === name.toLowerCase());
        }
        room() {
          if (this.profiles.size >= MAX_PROFILES) throw Error(`Torque keeps up to ${MAX_PROFILES} keybind profiles. Delete one first.`);
        }
        use(slot, name) {
          this.slot(slot);
          if (name !== K.DEFAULT_NAME && !this.profiles.has(name)) throw Error("That keybind profile is no longer saved.");
          this.active[slot] = name;
          this.save();
          return {};
        }
        // Put a key on a control in this controller's profile. On Default, the change becomes a new profile first.
        set(slot, id, code) {
          this.slot(slot);
          if (code) {
            const why = K.refused(code);
            if (why) throw Error(why);
          }
          let created = "";
          if (this.active[slot] === K.DEFAULT_NAME) {
            this.room();
            created = this.free("My keybinds");
            this.profiles.set(created, { ...K.DEFAULT_KEYS });
            this.active[slot] = created;
          }
          const { keys, moved } = K.assign(this.keys(slot), id, code);
          this.profiles.set(this.active[slot], keys);
          this.save();
          return { created, moved: moved?.id || "" };
        }
        defaults(slot) {
          this.slot(slot);
          const name = this.active[slot];
          if (name === K.DEFAULT_NAME) return {};
          this.profiles.set(name, { ...K.DEFAULT_KEYS });
          this.save();
          return {};
        }
        saveAs(slot, value) {
          this.slot(slot);
          const name = K.profileName(value);
          if (this.taken(name)) throw Error(`There is already a profile called ${name}. Pick another name.`);
          this.room();
          this.profiles.set(name, this.keys(slot));
          this.active[slot] = name;
          this.save();
          return { name };
        }
        remove(slot) {
          this.slot(slot);
          const name = this.active[slot];
          if (name === K.DEFAULT_NAME) throw Error("Default cannot be deleted.");
          this.profiles.delete(name);
          for (const s of [1, 2]) if (this.active[s] === name) this.active[s] = K.DEFAULT_NAME;
          this.save();
          return { name };
        }
        exported(slot) {
          const name = this.active[this.slot(slot)];
          return { name, text: JSON.stringify(K.fileOf(name, this.keys(slot)), null, 2) + "\n" };
        }
        // A checked file joins the profiles under its own name, or a numbered one if that name is taken, and is picked.
        imported(slot, text) {
          this.slot(slot);
          const { name, keys } = K.readFile(text);
          this.room();
          const saved = this.free(name);
          this.profiles.set(saved, keys);
          this.active[slot] = saved;
          this.save();
          return { name: saved, renamed: saved !== name };
        }
      };
      module.exports = { KeybindStore: KeybindStore2 };
    }
  });

  // web/runtime.js
  var import_robot_addresses = __toESM(require_robot_addresses());
  var geometry = __toESM(require_sim_geometry());

  // web/controllers.js
  var import_controller_hub = __toESM(require_controller_hub());
  var import_controller_output = __toESM(require_controller_output());
  var import_keyboard_input = __toESM(require_keyboard_input());
  var import_keybinds = __toESM(require_keybinds());
  var import_controller_calibration = __toESM(require_controller_calibration());
  function controllers({ read: read2, write: write2, download: download2, practice }) {
    const keys = window.DeckKeyboard;
    const zones = Object.assign(/* @__PURE__ */ Object.create(null), read2("zones", {}));
    const hub2 = new import_controller_hub.ControllerHub({ preferred: read2("preferred", []), persist: (p) => write2("preferred", p), zoneFor: (id) => zones[id] || 0 });
    const profiles = new import_keybinds.KeybindStore({ storage: { read: () => read2("profiles", {}), write: (data) => write2("profiles", data) } }).load();
    let slot = read2("keyboard", 0), listening = false, last = "", lastPoll = 0;
    const keyboard = new import_keyboard_input.KeyboardInput({ used: () => keys.usedOf(profiles.keys(slot || 1)) });
    const handlers = /* @__PURE__ */ new Set();
    const typing = () => document.activeElement?.matches("input,textarea,select,[contenteditable=true]");
    const dialog = () => document.querySelector("dialog[open],#menu:not([hidden]),#wifi-popover:not([hidden])");
    let driving = false;
    window.TorquePhysics.onSim((event) => {
      if (event.type === "frame") driving = event.playing && event.practice?.phase === "teleop";
      if (event.type === "host-exit") driving = false;
    });
    function release() {
      keyboard.release();
      window.TorquePhysics.practiceInput(null);
    }
    window.addEventListener("blur", release);
    document.addEventListener("visibilitychange", release);
    document.addEventListener("focusin", () => {
      if (typing() || dialog()) release();
    });
    document.addEventListener("close", release, true);
    for (const type of ["keydown", "keyup"]) window.addEventListener(type, (event) => {
      if (!slot || listening || event.isComposing) return;
      if (type === "keydown") {
        const testing = event.target.closest('#controller-dialog[data-source="keyboard"]:not([data-editing])');
        if (typing() || document.hidden || !document.hasFocus() || !testing && (dialog() || slot !== 1 || !practice() || !driving)) return;
        if (event.key === "Tab") return;
        if (!event.ctrlKey && !event.metaKey && !event.altKey && keyboard.used().has(keys.code(event))) event.preventDefault();
        if (event.repeat) return;
      }
      keyboard.key({
        type: type === "keydown" ? "keyDown" : "keyUp",
        code: event.code,
        key: event.key,
        control: event.ctrlKey,
        meta: event.metaKey,
        alt: event.altKey,
        isAutoRepeat: event.repeat
      });
    });
    function state() {
      const pads = [];
      for (const p of navigator.getGamepads?.() || []) {
        if (!p || !p.connected || slot && p.index === keys.INDEX) continue;
        pads.push({
          id: p.id,
          index: p.index,
          mapping: p.mapping,
          connected: true,
          axes: p.axes,
          axesActive: p.axes.some((x) => Math.abs(x) > 0.2),
          buttons: p.buttons.map((b) => b.value),
          buttonPressed: p.buttons.map((b) => b.pressed),
          buttonTouched: p.buttons.map((b) => b.touched),
          pressed: p.buttons.some((b) => b.pressed)
        });
      }
      if (slot) pads.push(keys.pad(keyboard.down, profiles.keys(slot)));
      hub2.ingest(pads, { pin: slot ? keys.ID : null, pinSlot: slot || 1 });
      const value = hub2.state();
      return {
        ...value,
        source1: slot === 1 ? "keyboard" : "controller",
        keyboardSlot: slot,
        keybinds: profiles.state(),
        keybindListening: listening,
        deadzones: value.slots.map((p) => p ? zones[p.id] || 0 : 0),
        paused: !!dialog() || document.hidden || !document.hasFocus() || !!typing()
      };
    }
    function poll(time) {
      requestAnimationFrame(poll);
      if (time - lastPoll < 30) return;
      lastPoll = time;
      const info = state(), stamp = JSON.stringify(info);
      if (stamp !== last) {
        last = stamp;
        for (const fn of handlers) fn(info);
      }
      if (practice()) {
        const pad = info.slots[0];
        const blocked = info.paused || info.capture || !pad || info.blocked.includes(pad.index + ":" + pad.id);
        window.TorquePhysics.practiceInput(blocked ? null : (0, import_controller_output.controllerOutput)(info)[0]);
      }
    }
    requestAnimationFrame(poll);
    return {
      controllerInfo: async () => state(),
      onControllerState: (fn) => {
        handlers.add(fn);
        return () => handlers.delete(fn);
      },
      controllerCapture: async (n) => {
        hub2.begin(n);
        return state();
      },
      controllerAutomatic: async () => {
        hub2.automatic();
        return state();
      },
      controllerCancel: async () => {
        hub2.cancel();
        return state();
      },
      controllerCalibration: async (n, zone) => {
        const pad = state().slots[n - 1];
        if (!pad || pad.mapping !== "standard") throw Error("Connect a mapped controller first.");
        zones[pad.id] = (0, import_controller_calibration.deadzone)(zone);
        write2("zones", zones);
        hub2.blocked.add(pad.index + ":" + pad.id);
        return state();
      },
      controllerSource: async (source, n = 1) => {
        const was = slot;
        slot = source === "keyboard" ? n : slot === n ? 0 : slot;
        if (slot && was && slot !== was) profiles.use(slot, profiles.active[was]);
        write2("keyboard", slot);
        keyboard.reset();
        state();
        if (was === 1 && slot !== 1) hub2.promote();
        return state();
      },
      keybinds: async (action, data) => {
        const { slot: n, name, id, code } = data;
        let result;
        switch (action) {
          case "listen":
            listening = data.on;
            keyboard.reset();
            return state();
          case "use":
            result = profiles.use(n, name);
            break;
          case "set":
            result = profiles.set(n, id, code);
            listening = false;
            break;
          case "defaults":
            result = profiles.defaults(n);
            break;
          case "save-as":
            result = profiles.saveAs(n, name);
            break;
          case "delete":
            result = profiles.remove(n);
            break;
          case "export": {
            const p = profiles.exported(n), file = p.name + ".torque-keybinds.json";
            download2(file, p.text);
            return { file };
          }
          case "import": {
            if (!window.showOpenFilePicker) throw Error("Allow local file access to import keybinds.");
            try {
              const [handle] = await showOpenFilePicker(), file = await handle.getFile();
              if (file.size > 65536) throw Error("Choose a Torque keybinds file under 64 KB.");
              result = profiles.imported(n, await file.text());
            } catch (e) {
              if (e.name === "AbortError") return null;
              throw e;
            }
            break;
          }
          default:
            throw Error("Unknown keybind action.");
        }
        keyboard.reset();
        return { ...result, state: state() };
      }
    };
  }

  // web/screen.js
  var $ = (selector) => document.querySelector(selector);
  var hub = window.TorqueHub;
  var readyText = "Ready offline";
  var registration;
  function offlineStatus(text) {
    $("#web-offline").textContent = text;
  }
  var offline = {
    async start() {
      if (!("serviceWorker" in navigator)) return offlineStatus("Offline storage is disabled in this browser.");
      offlineStatus("Saving Torque for offline use\u2026");
      try {
        registration = await navigator.serviceWorker.register("./sw.js", { scope: "./", updateViaCache: "none" });
        const installed = () => {
          if (registration.waiting) return offlineStatus("Update ready. Close all Torque tabs and reopen Torque.");
          if (registration.active?.state === "activated") return offlineStatus(readyText);
          if (registration.active || registration.installing) return;
          offlineStatus("Offline setup failed. Reconnect and reload Torque.");
        };
        const watch = () => registration.installing?.addEventListener("statechange", installed);
        registration.addEventListener("updatefound", watch);
        watch();
        installed();
        navigator.serviceWorker.ready.then((reg) => {
          reg.active?.addEventListener("statechange", installed);
          installed();
        });
      } catch {
        offlineStatus("Offline setup failed. Check site storage and reload Torque.");
      }
    },
    async check() {
      if (!registration) return { message: "Offline storage is unavailable." };
      try {
        await registration.update();
      } catch {
        return { message: "Reconnect to the internet to check for updates." };
      }
      if (registration.waiting) return { message: "Update ready. Close all Torque tabs and reopen Torque." };
      if (registration.installing) return { message: "Saving the new version for offline use\u2026" };
      return { status: "current", message: "Torque is up to date." };
    }
  };
  async function usbLabel() {
    if (!hub.supported) return;
    const devices = await hub.devices().catch(() => []);
    $("#open-usb").lastChild.textContent = devices.length === 1 ? "Check connected Hub" : "Check USB";
  }
  function showUSB(device, message, code) {
    const dialog = $("#web-hub"), list = dialog.querySelector("dl");
    list.replaceChildren();
    const hex = (value) => value.toString(16).padStart(4, "0");
    if (device) for (const [k, v] of [
      ["Device", device.model || device.name],
      ["USB ID", hex(device.vendorId) + ":" + hex(device.productId)],
      ["Hub OS", device.os],
      ["Android", device.android],
      ["Robot Controller", device.rc]
    ]) {
      if (!v) continue;
      const title = document.createElement("dt"), value = document.createElement("dd");
      title.textContent = k;
      value.textContent = v;
      list.append(title, value);
    }
    dialog.querySelector("p").textContent = message;
    $("#web-release").hidden = code !== "busy";
    $("#web-retry").hidden = !["busy", "open", "configure", "read", "claim", "protocol", "timeout", "active", "disconnected"].includes(code);
    $("#web-choose").hidden = !device;
    if (!dialog.open) dialog.showModal();
  }
  var inspecting = false;
  async function inspectUSB(reuse = true) {
    if (inspecting) return;
    inspecting = true;
    const modal = $("#web-hub");
    for (const id of ["#web-choose", "#web-retry", "#rs-read"]) $(id).disabled = true;
    if (modal.open) modal.querySelector("p").textContent = "Checking USB\u2026";
    try {
      const d = await hub.choose({ reuse });
      showUSB(d, d.rc ? "Version check complete. Torque released the USB connection." : "No Robot Controller version was reported.");
    } catch (e) {
      if (e.code !== "cancelled") showUSB(e.device, e.message, e.code);
      else if (modal.open) modal.close();
    } finally {
      inspecting = false;
      for (const id of ["#web-choose", "#web-retry", "#rs-read"]) $(id).disabled = false;
      void usbLabel();
    }
  }
  function setupBrowserUI({ app: app2 }) {
    $("#welcome").insertAdjacentHTML("beforeend", '<p class="hint" id="web-offline" role="status"></p>');
    document.body.insertAdjacentHTML("beforeend", `<dialog id="web-hub" aria-labelledby="web-hub-title"><h2 id="web-hub-title">USB details</h2><dl></dl><p role="status"></p>
    <details id="web-release" hidden><summary>Release the Hub from ADB</summary>
      <p>On a computer with ADB installed, run <code>adb devices -l</code> in a terminal. Find the Control Hub\u2019s transport ID. With a libusb backend, use <code>adb -t ID detach</code>, replacing ID with that number. Then select Try again.</p>
      <p>To return it to ADB later, use <code>adb -t ID attach</code>. On a managed computer, ask the administrator to check USB permissions.</p>
    </details>
    <form method="dialog" class="button-row"><button type="button" id="web-choose" class="secondary">Choose another Hub</button>
    <button type="button" id="web-retry" class="primary">Try again</button><button id="web-done" class="secondary">Done</button></form></dialog>`);
    $("#web-retry").onclick = () => void inspectUSB();
    $("#web-choose").onclick = () => void inspectUSB(false);
    $("#other-connection").insertAdjacentHTML("afterend", `
    <details id="web-maintenance">
      <summary>Hub updates and backups</summary>
      <p class="hint">Before switching to the Hub\u2019s Wi-Fi, download the file for the update you need. Follow FIRST\u2019s instructions for the
        <a rel="noopener noreferrer" target="_blank" href="https://ftc-docs.firstinspires.org/en/latest/ftc_sdk/updating/controlhub_os/Updating-the-Control-Hub-OS.html">Hub OS</a>,
        <a rel="noopener noreferrer" target="_blank" href="https://ftc-docs.firstinspires.org/en/latest/ftc_sdk/updating/hub_firmware/Updating-Hub-Firmware.html">Hub firmware</a> or
        <a rel="noopener noreferrer" target="_blank" href="https://ftc-docs.firstinspires.org/en/latest/ftc_sdk/updating/rc_app/Updating-the-RC-App.html">Robot Controller app</a>.</p>
      <p class="hint">On the Hub\u2019s Wi-Fi, open Program &amp; Manage and select Manage. The Hub handles the update.</p>
      <p class="hint">Save file in Setup saves your Torque project. It does not back up the Hub\u2019s code. Full Hub backup, restore and recovery are unavailable here.</p>
    </details>`);
    $("#open-wifi").lastChild.textContent = "Program & Manage";
    $("#open-wifi").title = "Open the Robot Controller Console in a new tab";
    $("#open-usb").lastChild.textContent = "Check USB";
    $("#open-usb").title = "Choose your Control Hub to read USB details and software versions";
    $("#rs-read").textContent = "Check USB";
    $("#rs-read").onclick = () => $("#open-usb").click();
    $("#rs-scan").hidden = true;
    for (const list of [$("#menu-shortcuts-list"), $("#shortcuts-dialog")]) {
      const [global, robot] = list.querySelectorAll(".shortcut-group");
      global.querySelector("dt").innerHTML = "<kbd>Alt</kbd> <kbd>Shift</kbd> <kbd>1</kbd> / <kbd>2</kbd>";
      robot.remove();
    }
    window.addEventListener("keydown", (e) => {
      if (!e.altKey || !e.shiftKey || e.metaKey || e.ctrlKey || e.repeat || e.defaultPrevented || $("dialog[open]")) return;
      if (e.code === "Digit1" || e.code === "Digit2") {
        e.preventDefault();
        $(e.code === "Digit1" ? "#drive-tab" : "#menu-settings").click();
      }
    });
    $("#drive-practice").textContent = "Live FTC driving needs a Driver Station. Use Simulate to practice with a controller.";
    $("#recent-empty").textContent = "Robot pages you open will appear here.";
    $("#robot-discovery").hidden = true;
    for (const s of ["#refresh-wifi", "#system-wifi", "#wifi-list", "#update-channel-label", ".update-channels", "#menu-quit", "#update-ready"]) $(s).hidden = true;
    $("#menu-quit").parentElement.hidden = true;
    $("#update-dialog > p:last-child").hidden = true;
    $("#bug-form .hint").textContent = "Save a copy with your notes and pictures to share later. Leave out names and passwords.";
    $("#bug-send").textContent = "Save report";
    $("#menu-version").textContent = "Torque " + app2.version + " \xB7 Web";
    $("#about-version").textContent = "Torque " + app2.version + " \xB7 Web";
    hub.watch(() => void usbLabel());
    void usbLabel();
    void offline.start();
  }
  function programmerButton(box, kind, notice2) {
    const axon = kind === "axon";
    box.querySelector(axon ? "#axon-level" : ".swyft-level").hidden = true;
    const button = document.createElement("button"), transport = window.TorqueServos;
    button.type = "button";
    button.className = "secondary";
    button.dataset.webConnect = kind;
    const paint = () => button.textContent = transport.connected(kind) ? "Disconnect" : "Connect programmer";
    button.onclick = async () => {
      button.disabled = true;
      try {
        await transport[kind](transport.connected(kind) ? "disconnect" : "connect");
      } catch (e) {
        notice2(e.message);
      } finally {
        button.disabled = false;
        paint();
      }
    };
    transport[axon ? "onAxon" : "onSwyft"](paint);
    paint();
    box.querySelector(".axon-top").append(button);
  }

  // web/runtime.js
  var read = (key, fallback) => {
    try {
      return JSON.parse(localStorage.getItem("torque-web:" + key)) ?? fallback;
    } catch {
      return fallback;
    }
  };
  var write = (key, data) => localStorage.setItem("torque-web:" + key, JSON.stringify(data));
  var app = { version: "2.4.44", channel: "testing" };
  var hardware = { model: "Chromium browser", platform: "web", display: { width: screen.width, height: screen.height, scale: devicePixelRatio } };
  var network = { native: false, connected: false, ssid: "" };
  var BrowserRobots = class extends import_robot_addresses.RobotAddresses {
    constructor() {
      super();
      const saved = read("robots", null);
      if (Array.isArray(saved?.robots)) this.data = saved;
    }
    save() {
      write("robots", this.data);
    }
  };
  var robots = new BrowserRobots();
  var page = "drive";
  var onState;
  var notice;
  var awake = false;
  var lock;
  var snapshot = () => ({ page, network, loading: false, url: "", title: "", error: "", robot: null, robots: robots.list() });
  function render() {
    onState?.(snapshot());
  }
  function openTab(address) {
    const url = (0, import_robot_addresses.normalizeUrl)(address);
    const tab = window.open("about:blank", "_blank");
    if (!tab) throw Error("Allow pop-ups for Torque to open this page.");
    tab.opener = null;
    tab.location.replace(url);
  }
  async function open(input) {
    const r = input.id ? robots.get(input.id) : input;
    const url = new URL((0, import_robot_addresses.normalizeUrl)(r.url));
    if (url.hostname === "usb.control-hub") return inspectUSB();
    if (r.kind === "ftc" && !url.port) url.port = "8080";
    openTab(url.href);
    robots.upsert(r, { opened: true });
    render();
  }
  function download(name, content) {
    const href = URL.createObjectURL(new Blob([content])), a = document.createElement("a");
    a.href = href;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 3e4);
    return name;
  }
  var db;
  async function appearance(store, action, data) {
    if (action === "export-colour") return download(data.name + ".torque-colour.json", data.text);
    db ??= new Promise((resolve, reject) => {
      const r = indexedDB.open("torque-appearance", 1);
      r.onupgradeneeded = () => {
        for (const s of ["themes", "fonts"]) r.result.createObjectStore(s, { keyPath: "id" });
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const database = await db;
    return new Promise((resolve, reject) => {
      const tx = database.transaction(store, action === "list" ? "readonly" : "readwrite"), items = tx.objectStore(store);
      const value = action === "save" && store === "fonts" ? { ...data, id: "font-" + crypto.randomUUID() } : data;
      const req = action === "list" ? items.getAll() : action === "remove" ? items.delete(data) : items.put(value);
      tx.oncomplete = () => resolve(action === "save" ? value : req.result);
      tx.onabort = () => reject(tx.error);
    });
  }
  async function keepAwake(enabled) {
    awake = enabled;
    if (!awake) {
      await lock?.release();
      lock = null;
      return;
    }
    if (document.hidden || !navigator.wakeLock || lock && !lock.released) return;
    lock = await navigator.wakeLock.request("screen");
    if (!awake) await lock.release();
  }
  document.addEventListener("visibilitychange", () => {
    if (awake) void keepAwake(true).catch(() => {
    });
  });
  window.TorqueModel = { ...geometry, convertStep: (file) => new Promise((resolve, reject) => {
    const worker = new Worker("cad-worker.js");
    const stop = () => {
      clearTimeout(timer);
      worker.terminate();
    };
    const timer = setTimeout(() => {
      stop();
      reject(Error("This model took too long to read. Try a smaller file."));
    }, 12e5);
    worker.onmessage = ({ data }) => {
      stop();
      data.error ? reject(Error(data.error)) : resolve(data.value);
    };
    worker.onerror = (e) => {
      stop();
      reject(Error(e.message || "The CAD reader stopped."));
    };
    worker.postMessage(file);
  }) };
  var readOnly = "Check USB reads the Hub\u2019s software versions. Changes to your robot stay in this project.";
  async function robotLink(action) {
    switch (action) {
      case "detect":
        return { usb: { found: false, message: readOnly }, wifi: null };
      case "robots":
        return robots.list().filter((r) => r.kind === "ftc");
      case "usb-watch":
      case "net-log":
        return;
      default:
        throw Error(readOnly);
    }
  }
  var ignore = async () => {
  };
  window.deck = {
    web: true,
    bootstrap: async () => ({ app, hardware, state: snapshot() }),
    ...controllers({ read, write, download, practice: () => page === "simulation" }),
    ...window.TorqueFiles,
    ...window.TorqueServos,
    fieldCamera: window.TorqueCamera,
    motionModule: window.TorqueMotionModule,
    sim: window.TorquePhysics.sim,
    onSim: window.TorquePhysics.onSim,
    robotLink,
    onState: (fn) => {
      onState = fn;
    },
    onNotice: (fn) => {
      notice = fn;
    },
    onNetwork: () => {
    },
    onAuth: () => {
    },
    onWindowState: (fn) => document.addEventListener("visibilitychange", () => fn({ hidden: document.hidden })),
    page: async (next) => {
      if (page === "simulation" && next !== page) window.TorquePhysics.practiceInput(null);
      page = next;
      render();
    },
    save: async (data) => {
      robots.upsert(data);
      render();
    },
    remove: async (id) => {
      robots.remove(id);
      render();
    },
    devicePhoto: async (tag) => {
      const file = window.DeckDeviceArt.PHOTOS[tag]?.[2]?.file;
      return file ? "assets/mechanisms/" + file : null;
    },
    open,
    openExternal: async (address) => openTab(address),
    bounds: ignore,
    overlay: ignore,
    touchKeyboard: ignore,
    keepAwake,
    network: async () => network,
    scan: async () => [],
    fullscreen: () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(),
    themes: (action, data) => appearance("themes", action, data),
    fonts: (action, data) => appearance("fonts", action, data),
    themeGuide: async () => openTab(new URL("THEMES.txt", location.href).href),
    savePinout: async ({ name, data, kind }) => download(name + "." + kind, kind === "png" ? Uint8Array.from(atob(data), (x) => x.charCodeAt(0)) : data),
    bugReport: async (report) => {
      download("Torque report.json", JSON.stringify(report, null, 2));
      return { saved: true };
    },
    updateInfo: async () => app,
    updateState: async () => app,
    updateCheck: offline.check,
    programmerButton: (box, kind) => programmerButton(box, kind, (text) => notice?.(text)),
    webReady: () => setupBrowserUI({ app })
  };
})();
