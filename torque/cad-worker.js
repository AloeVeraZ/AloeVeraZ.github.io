(() => {
  var __create = Object.create;
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getProtoOf = Object.getPrototypeOf;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __commonJS = (cb, mod) => function __require() {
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

  // src/step-hull.cjs
  var require_step_hull = __commonJS({
    "src/step-hull.cjs"(exports, module) {
      "use strict";
      var num = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;
      var coords = (t) => {
        const open = t.lastIndexOf("("), close = t.indexOf(")", open);
        return (t.slice(open + 1, close).match(num) || []).map(Number);
      };
      var sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
      var cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      var dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      var unit = (a) => {
        const l = Math.hypot(...a) || 1;
        return a.map((v) => v / l);
      };
      function args(t, open) {
        const out = [];
        let depth = 0, q = false, from = open + 1;
        for (let i = open; i < t.length; i++) {
          const c = t[i];
          if (c === "'") {
            q = !q;
            continue;
          }
          if (q) continue;
          if (c === "(") {
            depth++;
            continue;
          }
          if (c === ")") {
            if (--depth === 0) {
              out.push(t.slice(from, i).trim());
              return out;
            }
            continue;
          }
          if (c === "," && depth === 1) {
            out.push(t.slice(from, i).trim());
            from = i + 1;
          }
        }
        return out;
      }
      var list = (a) => a.replace(/^\(|\)$/g, "").split(",").map((v) => v.trim()).filter(Boolean);
      var part = (t, name) => {
        const m = new RegExp("(^|[^A-Z_])" + name + "\\s*\\(").exec(t);
        return m ? args(t, m.index + m[0].length - 1) : null;
      };
      function splineCurve(t, pointOf) {
        const simple = part(t, "B_SPLINE_CURVE_WITH_KNOTS"), base = simple && simple.length >= 8 ? simple : part(t, "B_SPLINE_CURVE"), knots = simple && simple.length >= 8 ? simple.slice(-3) : part(t, "B_SPLINE_CURVE_WITH_KNOTS"), weights = part(t, "RATIONAL_B_SPLINE_CURVE");
        if (!base || !knots) return [];
        const at = base.length >= 8 || simple && simple.length >= 8 ? 1 : 0, p = +base[at], ids = list(base[at + 1]).map((v) => +v.slice(1)), cps = ids.map(pointOf);
        if (!(p >= 1) || cps.some((c) => !c || c.length !== 3)) return [];
        const mult = list(knots[0]).map(Number), kv = list(knots[1]).map(Number), U = [];
        mult.forEach((m, i) => {
          for (let j = 0; j < m; j++) U.push(kv[i]);
        });
        const w = weights ? list(weights[0]).map(Number) : cps.map(() => 1), n = cps.length;
        if (U.length !== n + p + 1 || w.length !== n) return [];
        const lo = U[p], hi = U[n], steps = Math.min(400, Math.max(16, n * 4)), out = [];
        for (let s = 0; s <= steps; s++) {
          const u = lo + (hi - lo) * s / steps;
          let k = p;
          while (k < n - 1 && u >= U[k + 1]) k++;
          const d = [];
          for (let j = 0; j <= p; j++) {
            const c = cps[k - p + j], wt = w[k - p + j];
            d.push([c[0] * wt, c[1] * wt, c[2] * wt, wt]);
          }
          for (let r = 1; r <= p; r++) for (let j = p; j >= r; j--) {
            const i = k - p + j, den = U[i + p - r + 1] - U[i], a = den > 0 ? (u - U[i]) / den : 0;
            for (let c = 0; c < 4; c++) d[j][c] = (1 - a) * d[j - 1][c] + a * d[j][c];
          }
          const h = d[p];
          if (h[3] !== 0) out.push([h[0] / h[3], h[1] / h[3], h[2] / h[3]]);
        }
        return out;
      }
      function solidPoints(s, root) {
        const { text, refAt, refs, types, typeNames } = s, T = (name) => typeNames.indexOf(name), seen = /* @__PURE__ */ new Set([root]), order = [root];
        for (let i = 0; i < order.length; i++) {
          const k = order[i];
          for (let z = refAt[k]; z < refAt[k + 1]; z++) {
            const y = refs[z];
            if (y >= 0 && !seen.has(y)) {
              seen.add(y);
              order.push(y);
            }
          }
        }
        const body = (k) => text.slice(s.starts[k], s.ends[k]), point = (k) => coords(body(k)), ref = (k, i) => refAt[k] + i < refAt[k + 1] ? refs[refAt[k] + i] : -1;
        const POINT = T("CARTESIAN_POINT"), VERTEX = T("VERTEX_POINT"), POLYLINE = T("POLYLINE"), EDGE = T("EDGE_CURVE"), CIRCLE = T("CIRCLE"), ELLIPSE = T("ELLIPSE"), complex = T("");
        const wrappers = new Set(["SURFACE_CURVE", "SEAM_CURVE", "BOUNDED_SURFACE_CURVE", "TRIMMED_CURVE"].map(T));
        const pts = [], add = (c) => {
          if (c && c.length === 3 && c.every(Number.isFinite)) pts.push(c);
        };
        for (const k of order) if (types[k] === VERTEX || types[k] === POLYLINE) for (let z = refAt[k]; z < refAt[k + 1]; z++) {
          const y = refs[z];
          if (y >= 0 && types[y] === POINT) add(point(y));
        }
        const placement = (k) => {
          const o = point(ref(k, 0)), zAxis = ref(k, 1) >= 0 ? unit(point(ref(k, 1))) : [0, 0, 1], xRef = ref(k, 2) >= 0 ? point(ref(k, 2)) : Math.abs(zAxis[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
          const x = unit(sub(xRef, zAxis.map((v) => v * dot(xRef, zAxis))));
          return { o, x, y: cross(zAxis, x) };
        };
        const vertex = (v) => v >= 0 && types[v] === VERTEX ? point(ref(v, 0)) : null;
        for (const k of order) {
          if (types[k] !== EDGE) continue;
          let curve = ref(k, 2);
          for (let i = 0; i < 3 && curve >= 0 && wrappers.has(types[curve]); i++) curve = ref(curve, 0);
          if (curve < 0) continue;
          const v0 = vertex(ref(k, 0)), v1 = vertex(ref(k, 1)), loop = ref(k, 0) === ref(k, 1);
          if (!v0 || !v1) continue;
          if (types[curve] === CIRCLE || types[curve] === ELLIPSE) {
            const r = coords(body(curve).replace(/#\d+/g, "")), r1 = r[0], r2 = types[curve] === ELLIPSE ? r[1] : r1, ax = ref(curve, 0);
            if (!(r1 > 0 && r2 > 0) || ax < 0) continue;
            const { o, x, y } = placement(ax), angle = (v) => {
              const p = sub(v, o);
              return Math.atan2(dot(p, y) / r2, dot(p, x) / r1);
            };
            const sense = !/\.F\.\s*\)\s*;?\s*$/.test(body(k));
            let a = angle(v0), b = angle(v1);
            if (!sense) [a, b] = [b, a];
            let span = b - a;
            while (span <= 1e-9) span += Math.PI * 2;
            if (loop) span = Math.PI * 2;
            const steps = Math.max(2, Math.ceil(span / (Math.PI * 2) * 32));
            for (let i = 0; i <= steps; i++) {
              const t = a + span * i / steps, c = Math.cos(t) * r1, d = Math.sin(t) * r2;
              add([o[0] + x[0] * c + y[0] * d, o[1] + x[1] * c + y[1] * d, o[2] + x[2] * c + y[2] * d]);
            }
          } else if (/B_SPLINE_CURVE/.test(types[curve] === complex ? body(curve) : typeNames[types[curve]])) {
            const byId = /* @__PURE__ */ new Map();
            for (let z = refAt[curve]; z < refAt[curve + 1]; z++) if (refs[z] >= 0) byId.set(s.ids[refs[z]], refs[z]);
            const samples = splineCurve(body(curve), (id) => byId.has(id) ? point(byId.get(id)) : null);
            if (!samples.length) continue;
            const near = (v) => {
              let best = 0, d = Infinity;
              samples.forEach((p, i) => {
                const e = Math.hypot(...sub(p, v));
                if (e < d) {
                  d = e;
                  best = i;
                }
              });
              return best;
            };
            const i0 = near(v0), i1 = near(v1), [from, to] = loop ? [0, samples.length - 1] : [Math.min(i0, i1), Math.max(i0, i1)];
            for (let i = from; i <= to; i++) add(samples[i]);
          }
        }
        return pts;
      }
      function hull(input) {
        if (input.length < 4) return null;
        const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
        for (const p of input) for (let a = 0; a < 3; a++) {
          lo[a] = Math.min(lo[a], p[a]);
          hi[a] = Math.max(hi[a], p[a]);
        }
        const diag = Math.hypot(...sub(hi, lo));
        if (!(diag > 0)) return null;
        const cell = diag / 200, grid = /* @__PURE__ */ new Map();
        for (const p of input) {
          const key = p.map((v) => Math.round(v / cell)).join(",");
          if (!grid.has(key)) grid.set(key, p);
        }
        const pts = [...grid.values()];
        let seed = 1;
        const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
        for (let i = pts.length - 1; i > 0; i--) {
          const j = Math.floor(rand() * (i + 1));
          [pts[i], pts[j]] = [pts[j], pts[i]];
        }
        for (const tol of [1e-6, 1e-4, 1e-3]) {
          const h = grow(pts, diag, diag * tol);
          if (h && closed(h)) return h;
        }
        return box(lo, hi);
      }
      var closed = (h) => {
        const e = /* @__PURE__ */ new Set();
        for (const f of h.faces) for (let i = 0; i < 3; i++) e.add(f[i] + "," + f[(i + 1) % 3]);
        return h.faces.length >= 4 && h.faces.every((f) => [0, 1, 2].every((i) => e.has(f[(i + 1) % 3] + "," + f[i])));
      };
      function grow(pts, diag, eps) {
        let a = 0, b = 0;
        for (let i = 0; i < pts.length; i++) {
          if (pts[i][0] < pts[a][0]) a = i;
          if (pts[i][0] > pts[b][0]) b = i;
        }
        const ab = sub(pts[b], pts[a]);
        let c = -1, best = 0;
        for (let i = 0; i < pts.length; i++) {
          const d2 = Math.hypot(...cross(ab, sub(pts[i], pts[a])));
          if (d2 > best) {
            best = d2;
            c = i;
          }
        }
        if (c < 0 || best < eps * diag) return null;
        const n0 = cross(ab, sub(pts[c], pts[a]));
        let d = -1;
        best = 0;
        for (let i = 0; i < pts.length; i++) {
          const v = Math.abs(dot(n0, sub(pts[i], pts[a])));
          if (v > best) {
            best = v;
            d = i;
          }
        }
        if (d < 0 || best < eps * Math.hypot(...n0)) return null;
        const centre = [0, 1, 2].map((k) => (pts[a][k] + pts[b][k] + pts[c][k] + pts[d][k]) / 4);
        const face = (v, n) => ({ v, n, off: dot(n, pts[v[0]]), len: Math.hypot(...n) });
        let faces = [];
        const add = (i, j, k) => {
          let n = cross(sub(pts[j], pts[i]), sub(pts[k], pts[i]));
          if (dot(n, sub(pts[i], centre)) < 0) {
            [j, k] = [k, j];
            n = n.map((v) => -v);
          }
          faces.push(face([i, j, k], n));
        };
        add(a, b, c);
        add(a, b, d);
        add(a, c, d);
        add(b, c, d);
        const used = /* @__PURE__ */ new Set([a, b, c, d]);
        for (let p = 0; p < pts.length; p++) {
          if (used.has(p)) continue;
          const q = pts[p];
          const visible = faces.filter((f) => dot(f.n, q) - f.off > eps * f.len);
          if (!visible.length) continue;
          const edges = /* @__PURE__ */ new Set();
          for (const f of visible) for (let e = 0; e < 3; e++) edges.add(f.v[e] + "," + f.v[(e + 1) % 3]);
          const horizon = [];
          for (const f of visible) for (let e = 0; e < 3; e++) {
            const i = f.v[e], j = f.v[(e + 1) % 3];
            if (!edges.has(j + "," + i)) horizon.push([i, j]);
          }
          const gone = new Set(visible);
          faces = faces.filter((f) => !gone.has(f));
          for (const [i, j] of horizon) faces.push(face([i, j, p], cross(sub(pts[j], pts[i]), sub(q, pts[i]))));
          if (faces.length > 8e3) return null;
        }
        const keep = /* @__PURE__ */ new Map(), vertices = [];
        const at = (i) => {
          if (!keep.has(i)) {
            keep.set(i, vertices.length);
            vertices.push(pts[i]);
          }
          return keep.get(i);
        };
        return { vertices, faces: faces.filter((f) => f.len > 0).map((f) => f.v.map(at)) };
      }
      function box(lo, hi) {
        const t = Math.max(1e-3, Math.hypot(...sub(hi, lo)) * 1e-3), a = lo.map((v, i) => hi[i] - v < t ? v - t / 2 : v), b = hi.map((v, i) => v - lo[i] < t ? v + t / 2 : v);
        const vertices = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]]);
        return { vertices, faces: [[0, 2, 3], [0, 3, 1], [4, 5, 7], [4, 7, 6], [0, 1, 5], [0, 5, 4], [2, 6, 7], [2, 7, 3], [0, 4, 6], [0, 6, 2], [1, 3, 7], [1, 7, 5]] };
      }
      var MARK = (i) => 3 + i / 100;
      function markerStep(id, name, index, next) {
        const corners = [[0, 0, 0], [1, 0, 0], [0, 2, 0], [0, 0, MARK(index)]], out = [], P = [], f = (v) => {
          const s = (+v.toPrecision(12)).toString();
          return /[.eE]/.test(s) ? s : s + ".";
        }, q = (s) => `'${String(s).replace(/'/g, "''")}'`;
        for (const v of corners) {
          P.push(next);
          out.push(`#${next++}=CARTESIAN_POINT('',(${v.map(f).join(",")}));`);
        }
        const faces = [];
        for (const [i, j, k] of [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]]) {
          const a = corners[i], n = unit(cross(sub(corners[j], a), sub(corners[k], a))), x = unit(sub(corners[j], a));
          const loop = next++, bound = next++, dn = next++, dx = next++, ax = next++, plane = next++, face = next++;
          out.push(
            `#${loop}=POLY_LOOP('',(#${P[i]},#${P[j]},#${P[k]}));`,
            `#${bound}=FACE_OUTER_BOUND('',#${loop},.T.);`,
            `#${dn}=DIRECTION('',(${n.map(f).join(",")}));`,
            `#${dx}=DIRECTION('',(${x.map(f).join(",")}));`,
            `#${ax}=AXIS2_PLACEMENT_3D('',#${P[i]},#${dn},#${dx});`,
            `#${plane}=PLANE('',#${ax});`,
            `#${face}=FACE_SURFACE('',(#${bound}),#${plane},.T.);`
          );
          faces.push(face);
        }
        const shell = next++;
        out.push(`#${shell}=CLOSED_SHELL('',(${faces.map((v) => "#" + v).join(",")}));`, `#${id}=MANIFOLD_SOLID_BREP(${q(name)},#${shell});`);
        return { text: out.join("\n"), next };
      }
      function readMarker(corners) {
        if (corners.length !== 4) return null;
        for (const o of corners) {
          const rest = corners.filter((c) => c !== o).map((c) => ({ c, d: Math.hypot(...sub(c, o)) })).sort((a, b) => a.d - b.d), u = rest[0].d;
          if (!(u > 0)) continue;
          const ratioY = rest[1].d / u, ratioZ = rest[2].d / u;
          if (Math.abs(ratioY - 2) > 2e-3 || ratioZ < 2.99) continue;
          const i = Math.round((ratioZ - 3) * 100);
          if (i < 0 || Math.abs(MARK(i) - ratioZ) > 2e-3) continue;
          const [X, Y, Z] = rest.map((r) => r.c);
          if (Math.abs(Math.hypot(...sub(X, Y)) / u - Math.sqrt(5)) > 3e-3) continue;
          return { index: i, o, x: sub(X, o), y: sub(Y, o).map((v) => v / 2), z: sub(Z, o).map((v) => v / MARK(i)) };
        }
        return null;
      }
      function swapMarkers(mesh, shapes) {
        const { position: P, index: I } = mesh, N = mesh.normal, at = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
        const corners = (t) => {
          const cs = [];
          for (let c = 0; c < 12; c++) {
            const p = at(I[t + c]);
            if (!cs.some((q) => Math.hypot(...sub(q, p)) < 1e-4 * (1 + Math.hypot(...q)))) cs.push(p);
            if (cs.length > 4) return null;
          }
          return cs;
        };
        const swaps = /* @__PURE__ */ new Map();
        for (let t = 0; t + 12 <= I.length; t += 3) {
          const cs = corners(t);
          if (!cs || cs.length !== 4) continue;
          const m = readMarker(cs), h = m && shapes[m.index];
          if (h) {
            swaps.set(t, { h, m });
            t += 9;
          }
        }
        if (!swaps.size) return null;
        const pos = [], nor = [], idx = [];
        let v = 0;
        for (let t = 0; t < I.length; t += 3) {
          const swap = swaps.get(t);
          if (!swap) {
            for (let c = 0; c < 3; c++) {
              const i = I[t + c];
              pos.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
              nor.push(...N ? [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]] : [0, 0, 0]);
              idx.push(v++);
            }
            continue;
          }
          const { h, m } = swap, T = (p) => [0, 1, 2].map((a) => m.o[a] + m.x[a] * p[0] + m.y[a] * p[1] + m.z[a] * p[2]), V = h.vertices.map(T);
          for (const [i, j, k] of h.faces) {
            const n = unit(cross(sub(V[j], V[i]), sub(V[k], V[i])));
            for (const p of [V[i], V[j], V[k]]) {
              pos.push(...p);
              nor.push(...n);
              idx.push(v++);
            }
          }
          t += 9;
        }
        return { position: Float32Array.from(pos), normal: Float32Array.from(nor), index: Uint32Array.from(idx), hulls: swaps.size };
      }
      module.exports = { solidPoints, hull, markerStep, readMarker, swapMarkers };
    }
  });

  // src/step-split.cjs
  var require_step_split = __commonJS({
    "src/step-split.cjs"(exports, module) {
      "use strict";
      var SOLIDS = /* @__PURE__ */ new Set(["MANIFOLD_SOLID_BREP", "BREP_WITH_VOIDS", "FACETED_BREP", "SHELL_BASED_SURFACE_MODEL", "TESSELLATED_SOLID", "TESSELLATED_SHELL", "TRIANGULATED_FACE", "COMPLEX_TRIANGULATED_FACE", "TRIANGULATED_SURFACE_SET", "COMPLEX_TRIANGULATED_SURFACE_SET"]);
      var TOPOLOGY = /* @__PURE__ */ new Set([...SOLIDS, "CLOSED_SHELL", "OPEN_SHELL", "ORIENTED_CLOSED_SHELL", "ADVANCED_FACE", "FACE_SURFACE", "ORIENTED_FACE", "FACE_BOUND", "FACE_OUTER_BOUND", "EDGE_LOOP", "ORIENTED_EDGE", "EDGE_CURVE", "VERTEX_POINT", "VERTEX_LOOP", "POLY_LOOP"]);
      var digit = (c) => c >= 48 && c <= 57;
      function parse(text) {
        const data = text.indexOf("DATA;"), end = text.lastIndexOf("ENDSEC;");
        if (data < 0 || end < data) throw Error("That is not a STEP file.");
        let cap = 1 << 16, n = 0, ids = new Int32Array(cap), starts = new Int32Array(cap), ends = new Int32Array(cap), types = new Uint16Array(cap), refAt = new Int32Array(cap + 1);
        let rcap = 1 << 18, rn = 0, refIds = new Int32Array(rcap);
        const typeCode = /* @__PURE__ */ new Map(), typeNames = [];
        const grow = (a, size) => {
          const b = new a.constructor(size);
          b.set(a);
          return b;
        };
        let i = data + 5;
        while (i < end) {
          const hash = text.indexOf("#", i);
          if (hash < 0 || hash >= end) break;
          let j = hash + 1, id = 0, c;
          while (digit(c = text.charCodeAt(j))) {
            id = id * 10 + c - 48;
            j++;
          }
          while (text.charCodeAt(j) <= 32) j++;
          if (text.charCodeAt(j) !== 61) {
            i = j;
            continue;
          }
          j++;
          while (text.charCodeAt(j) <= 32) j++;
          let t = j;
          while ((c = text.charCodeAt(t)) >= 65 && c <= 90 || digit(c) || c === 95) t++;
          const type = text.slice(j, t);
          let code = typeCode.get(type);
          if (code === void 0) {
            code = typeNames.length;
            typeCode.set(type, code);
            typeNames.push(type);
          }
          if (n === cap) {
            cap *= 2;
            ids = grow(ids, cap);
            starts = grow(starts, cap);
            ends = grow(ends, cap);
            types = grow(types, cap);
            refAt = grow(refAt, cap + 1);
          }
          refAt[n] = rn;
          let q = false;
          for (; j < end; j++) {
            c = text.charCodeAt(j);
            if (c === 39) q = !q;
            else if (!q) {
              if (c === 59) break;
              if (c === 35) {
                let k = j + 1, v = 0;
                while (digit(c = text.charCodeAt(k))) {
                  v = v * 10 + c - 48;
                  k++;
                }
                if (k > j + 1) {
                  if (rn === rcap) {
                    rcap *= 2;
                    refIds = grow(refIds, rcap);
                  }
                  refIds[rn++] = v;
                }
                j = k - 1;
              }
            }
          }
          ids[n] = id;
          starts[n] = hash;
          ends[n] = j + 1;
          types[n] = code;
          n++;
          i = j + 1;
        }
        refAt[n] = rn;
        let max = 0;
        for (let k = 0; k < n; k++) if (ids[k] > max) max = ids[k];
        const index = new Int32Array(max + 1).fill(-1);
        for (let k = 0; k < n; k++) index[ids[k]] = k;
        const refs = new Int32Array(rn);
        for (let r = 0; r < rn; r++) refs[r] = refIds[r] <= max ? index[refIds[r]] : -1;
        return { text, head: text.slice(0, data + 5), tail: text.slice(end), n, ids, starts, ends, types, typeNames, refAt, refs, index };
      }
      function filterRefs(body, gone) {
        const eq = body.indexOf("=");
        let j = eq + 1;
        while (body.charCodeAt(j) <= 32) j++;
        const attrDepth = body[j] === "(" ? 2 : 1;
        let out = body.slice(0, j), last = j, depth = 0, q = false;
        for (; j < body.length; j++) {
          const c = body.charCodeAt(j);
          if (c === 39) {
            q = !q;
            continue;
          }
          if (q) continue;
          if (c === 40) {
            depth++;
            continue;
          }
          if (c === 41) {
            depth--;
            continue;
          }
          if (c !== 35) continue;
          let k = j + 1, v = 0, d;
          while (digit(d = body.charCodeAt(k))) {
            v = v * 10 + d - 48;
            k++;
          }
          if (!gone.has(v)) {
            j = k - 1;
            continue;
          }
          if (depth <= attrDepth) return null;
          let next = k;
          while (body.charCodeAt(next) <= 32) next++;
          const prior = (out + body.slice(last, j)).replace(/\s+$/, "");
          if (prior.endsWith("(") && body[next] === ")") return null;
          if (body[next] === ",") {
            out += body.slice(last, j);
            last = next + 1;
          } else {
            out = prior.endsWith(",") ? prior.slice(0, -1) : prior;
            last = k;
          }
          j = last - 1;
        }
        return out + body.slice(last);
      }
      var HULL_MIN = 150 * 1024;
      var HULL_BYTES = 2 * 1024;
      function plan2(text, count, { exact = Infinity } = {}) {
        const s = parse(text), { n, refAt, refs, types, typeNames } = s, solid = new Uint8Array(typeNames.length), topo = new Uint8Array(typeNames.length);
        typeNames.forEach((t, c) => {
          solid[c] = SOLIDS.has(t) ? 1 : 0;
          topo[c] = TOPOLOGY.has(t) ? 1 : 0;
        });
        const roots = [];
        for (let k = 0; k < n; k++) if (solid[types[k]]) roots.push(k);
        const geometry = new Uint8Array(n), sizes = new Float64Array(roots.length), stack = [];
        roots.forEach((root, r) => {
          stack.push(root);
          while (stack.length) {
            const k = stack.pop();
            if (geometry[k]) continue;
            geometry[k] = 1;
            sizes[r] += s.ends[k] - s.starts[k];
            for (let x = refAt[k]; x < refAt[k + 1]; x++) {
              const y = refs[x];
              if (y >= 0 && !geometry[y]) stack.push(y);
            }
          }
        });
        const hulls = /* @__PURE__ */ new Map(), shapes = [];
        let next = s.ids.reduce((m, v) => Math.max(m, v), 0) + 1;
        if (Number.isFinite(exact)) {
          const { solidPoints, hull, markerStep } = require_step_hull();
          let used = 0;
          for (const r of [...roots.keys()].sort((a, b) => sizes[a] - sizes[b])) {
            if (used + sizes[r] <= exact || sizes[r] < HULL_MIN) {
              used += sizes[r];
              continue;
            }
            const h = hull(solidPoints(s, roots[r]));
            if (!h) {
              used += sizes[r];
              continue;
            }
            const k = roots[r], name = /'((?:[^']|'')*)'/.exec(text.slice(s.starts[k], s.ends[k]))?.[1]?.replace(/''/g, "'") || "", out = markerStep(s.ids[k], name, shapes.length, next);
            next = out.next;
            shapes.push(h);
            hulls.set(r, out.text);
            sizes[r] = HULL_BYTES;
          }
        }
        if (roots.length < 2 || count < 2) {
          if (!hulls.size) return { count: 1, solids: roots.length, hulls: 0, shapes, entities: n, loads: [1], piece: () => text };
          count = 1;
        }
        const pieces = Math.max(1, Math.min(count, roots.length)), load = new Float64Array(pieces), of = new Int32Array(roots.length);
        for (const r of [...roots.keys()].sort((a, b) => sizes[b] - sizes[a])) {
          let best = 0;
          for (let p = 1; p < pieces; p++) if (load[p] < load[best]) best = p;
          of[r] = best;
          load[best] += sizes[r];
        }
        const hullText = new Map([...hulls].map(([r, t]) => [roots[r], t]));
        const shared = [];
        for (let k = 0; k < n; k++) if (!geometry[k]) shared.push(k);
        const referred = new Uint8Array(n);
        for (let r = 0; r < refs.length; r++) if (refs[r] >= 0) referred[refs[r]] = 1;
        const tops = shared.filter((k) => !referred[k]);
        const slice = (k) => text.slice(s.starts[k], s.ends[k]);
        function piece(p) {
          const inside = new Uint8Array(n), reach = (x) => {
            stack.push(x);
            while (stack.length) {
              const k = stack.pop();
              if (inside[k]) continue;
              inside[k] = 1;
              for (let z = refAt[k]; z < refAt[k + 1]; z++) {
                const y = refs[z];
                if (y >= 0 && !inside[y]) stack.push(y);
              }
            }
          };
          roots.forEach((root, r) => {
            if (of[r] !== p) return;
            if (hulls.has(r)) inside[root] = 2;
            else reach(root);
          });
          const absent = /* @__PURE__ */ new Set();
          for (const k of shared) for (let z = refAt[k]; z < refAt[k + 1]; z++) {
            const y = refs[z];
            if (y < 0 || !geometry[y] || inside[y]) continue;
            if (topo[types[y]]) absent.add(s.ids[y]);
            else reach(y);
          }
          const body = /* @__PURE__ */ new Map(), touches = (k) => {
            for (let z = refAt[k]; z < refAt[k + 1]; z++) {
              const y = refs[z];
              if (y >= 0 && absent.has(s.ids[y])) return true;
            }
            return false;
          };
          let changed = absent.size > 0;
          while (changed) {
            changed = false;
            for (const k of shared) {
              const was = body.get(k);
              if (was === null || !touches(k)) continue;
              const t = filterRefs(was ?? slice(k), absent);
              if (t === null) {
                body.set(k, null);
                absent.add(s.ids[k]);
                changed = true;
              } else if (t !== was) body.set(k, t);
            }
          }
          const live = new Uint8Array(n), queue = [], keep = (y) => y >= 0 && !live[y] && (geometry[y] ? inside[y] > 0 : body.get(y) !== null);
          for (const k of tops) if (keep(k)) {
            live[k] = 1;
            queue.push(k);
          }
          while (queue.length) {
            const k = queue.pop();
            if (inside[k] === 2) continue;
            const b = body.get(k);
            if (typeof b === "string") {
              for (const m of b.slice(b.indexOf("=") + 1).matchAll(/#(\d+)/g)) {
                const id = +m[1], y = id < s.index.length ? s.index[id] : -1;
                if (keep(y)) {
                  live[y] = 1;
                  queue.push(y);
                }
              }
            } else for (let z = refAt[k]; z < refAt[k + 1]; z++) {
              const y = refs[z];
              if (keep(y)) {
                live[y] = 1;
                queue.push(y);
              }
            }
          }
          const parts = [s.head];
          for (let k = 0; k < n; k++) {
            if (!live[k]) continue;
            if (geometry[k]) {
              parts.push(inside[k] === 2 ? hullText.get(k) : slice(k));
              continue;
            }
            const b = body.get(k);
            parts.push(b ?? slice(k));
          }
          parts.push(s.tail);
          return parts.join("\n");
        }
        return { count: pieces, solids: roots.length, hulls: hulls.size, shapes, entities: n, loads: [...load], piece };
      }
      module.exports = { parse, plan: plan2, filterRefs };
    }
  });

  // src/sim-geometry.cjs
  var require_sim_geometry = __commonJS({
    "src/sim-geometry.cjs"(exports, module) {
      "use strict";
      var deflectionFor2 = (size) => size > 60 * 1024 * 1024 ? 0.04 : size > 15 * 1024 * 1024 ? 0.025 : 0.012;
      function merge2(meshes) {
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
      function groups2(meshes) {
        const tree3 = { children: /* @__PURE__ */ new Map(), meshes: [] };
        meshes.forEach((m, i) => {
          let node = tree3;
          for (const name of m.path || []) {
            let next = node.children.get(name);
            if (!next) node.children.set(name, next = { name, key: (node.key ? node.key + "/" : "") + name, children: /* @__PURE__ */ new Map(), meshes: [] });
            node = next;
          }
          node.meshes.push(i);
        });
        let level = tree3;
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
        const group = (n, list, names3) => {
          const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
          for (const i of list) {
            const p = meshes[i].position;
            for (let k = 0; k < p.length; k += 3) for (let a = 0; a < 3; a++) {
              const v = p[k + a];
              if (v < lo[a]) lo[a] = v;
              if (v > hi[a]) hi[a] = v;
            }
          }
          return lo.every(Number.isFinite) ? { name: String(n.name || "").slice(0, 80), key: n.key, inner: names3.map((v) => String(v).slice(0, 80)), box: [...lo, ...hi].map((v) => +v.toFixed(3)) } : null;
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
      function tree2(meshes) {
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
      function names2(meshes) {
        const out = /* @__PURE__ */ new Set();
        for (const m of meshes) for (const name of [...m.path || [], m.name]) if (name && out.size < 2e3) out.add(String(name).replace(/\s*<\d+>$/, "").slice(0, 80));
        return [...out];
      }
      module.exports = { merge: merge2, groups: groups2, tree: tree2, names: names2, deflectionFor: deflectionFor2 };
    }
  });

  // web/cad-worker.js
  var import_step_split = __toESM(require_step_split());
  var import_sim_geometry = __toESM(require_sim_geometry());
  self.onmessage = async ({ data: file }) => {
    try {
      importScripts("occt/occt-import-js.js");
      const occt = await self.occtimportjs({ locateFile: (file2) => new URL("occt/" + file2, self.location.href).href });
      const bytes = new Uint8Array(await file.arrayBuffer()), pieceSize = 2.5 * 1024 * 1024;
      let text = "";
      for (let offset = 0; offset < bytes.length; offset += 32768) text += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
      const planned = (0, import_step_split.plan)(text, Math.min(64, Math.ceil(bytes.length / pieceSize) || 1));
      const meshes = [];
      for (let i = 0; i < planned.count; i++) {
        let walk = function(node, parents) {
          const trail = node.name ? [...parents, node.name] : parents;
          for (const index of node.meshes || []) paths[index] = trail;
          for (const child of node.children || []) walk(child, trail);
        };
        const src = planned.piece(i), input = new Uint8Array(src.length);
        for (let j = 0; j < input.length; j++) input[j] = src.charCodeAt(j);
        const result = occt.ReadStepFile(input, { linearUnit: "inch", linearDeflectionType: "absolute_value", linearDeflection: (0, import_sim_geometry.deflectionFor)(bytes.length), angularDeflection: 0.5 });
        if (!result.success) throw Error("Torque could not read that STEP file. Try STEP AP214 or AP242.");
        const paths = [];
        if (result.root) walk(result.root, []);
        result.meshes.forEach((m, j) => meshes.push({
          name: m.name || "",
          path: paths[j] || [],
          color: m.color,
          position: Float32Array.from(m.attributes.position.array),
          normal: m.attributes.normal ? Float32Array.from(m.attributes.normal.array) : null,
          index: Uint32Array.from(m.index.array)
        }));
      }
      if (!meshes.length) throw Error("No solid parts were found in this STEP file.");
      const value = { name: file.name, ...(0, import_sim_geometry.merge)(meshes), groups: (0, import_sim_geometry.groups)(meshes), names: (0, import_sim_geometry.names)(meshes), tree: (0, import_sim_geometry.tree)(meshes), pieces: planned.count, simplified: 0 };
      self.postMessage({ value }, [value.positions, value.normals, value.colors, value.index, value.part].map((x) => x.buffer));
    } catch (e) {
      self.postMessage({ error: e.message });
    }
  };
})();
