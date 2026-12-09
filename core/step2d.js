/* PlateNest：STEP → 2D 板件外形（純 JavaScript，不用任何套件；電腦、手機 App 都用同一份）
 * 從 PlateCut 的 step2d.py 移植，只留排版需要的：
 *   - 每個實體＝一個零件；自動找板厚方向（面積最大的那組平行平面）、底面
 *   - 外形＝底面的所有邊界（外框＋孔），線、圓弧、B-spline、橢圓都切成小直線（誤差 ≤ tol）
 *   - 可以指定板厚方向（axis）、翻面（flip）：判斷不出來時讓使用者選
 * 輸出：[{name, thickness, loops:[[[x,y],...],...], outer: 外框的 index, bbox:[x0,y0,x1,y1], axes, ask:[...]}]
 */
(function (root) {
  'use strict';
  const TOL = 1e-3;

  // ---------------------------------------------------------------- 讀 STEP 文字
  function parseArgs(s, i) {               // s[i] === '('
    i++; const out = []; const n = s.length;
    while (i < n) {
      const c = s[i];
      if (c === ' ' || c === '\t' || c === '\r' || c === '\n' || c === ',') { i++; continue }
      if (c === ')') return [out, i + 1];
      if (c === '(') { const r = parseArgs(s, i); out.push(r[0]); i = r[1]; continue }
      if (c === "'") {
        let j = i + 1, buf = '';
        while (j < n) { if (s[j] === "'") { if (s[j + 1] === "'") { buf += "'"; j += 2; continue } break } buf += s[j]; j++ }
        out.push({ s: buf }); i = j + 1; continue;
      }
      if (c === '#') { let j = i + 1; while (j < n && s[j] >= '0' && s[j] <= '9') j++; out.push({ r: +s.slice(i + 1, j) }); i = j; continue }
      if (c === '.') { const m = /^\.([A-Z_0-9]+)\./.exec(s.slice(i, i + 40)); if (m) { out.push({ e: m[1] }); i += m[0].length; continue } }
      if (c === '$' || c === '*') { out.push(null); i++; continue }
      const mn = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/.exec(s.slice(i, i + 40));
      if (mn) { out.push(parseFloat(mn[0])); i += mn[0].length; continue }
      const mt = /^([A-Z_][A-Z_0-9]*)\s*/.exec(s.slice(i, i + 80));
      if (mt) { const j = i + mt[0].length; if (s[j] === '(') { const r = parseArgs(s, j); out.push({ t: mt[1], v: r[0] }); i = r[1]; continue } out.push({ e: mt[1] }); i = j; continue }
      i++;
    }
    return [out, i];
  }

  function readEntities(text) {
    const a = text.indexOf('DATA;'), b = text.lastIndexOf('ENDSEC;');
    let body = text.slice(a + 5, b > a ? b : text.length).replace(/\/\*[\s\S]*?\*\//g, '');
    const E = new Map(); let start = 0, inq = false;
    for (let i = 0; i < body.length; i++) {
      const c = body[i];
      if (c === "'") inq = !inq;
      else if (c === ';' && !inq) { one(body.slice(start, i)); start = i + 1 }
    }
    function one(p) {
      const m = /^\s*#(\d+)\s*=\s*/.exec(p); if (!m) return;
      const id = +m[1]; const rest = p.slice(m[0].length).trim();
      try {
        if (rest[0] === '(') {
          const sub = {}; let j = 1;
          while (j < rest.length) {
            const mm = /^\s*([A-Z_][A-Z_0-9]*)\s*/.exec(rest.slice(j)); if (!mm) break;
            const k = j + mm[0].length;
            if (rest[k] === '(') { const r = parseArgs(rest, k); sub[mm[1]] = r[0]; j = r[1] } else j = k;
          }
          E.set(id, ['COMPLEX', sub]);
        } else {
          const mm = /^([A-Z_][A-Z_0-9]*)\s*/.exec(rest); if (!mm) return;
          E.set(id, [mm[1], parseArgs(rest, mm[0].length)[0]]);
        }
      } catch (e) { }
    }
    return E;
  }

  function decodeName(s) {
    s = s.replace(/\\X2\\([0-9A-Fa-f]+)\\X0\\/g, (m, h) => { let o = ''; for (let i = 0; i + 3 < h.length; i += 4) o += String.fromCharCode(parseInt(h.slice(i, i + 4), 16)); return o });
    return s;
  }

  // ---------------------------------------------------------------- 向量
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = a => Math.hypot(a[0], a[1], a[2]), norm = a => { const L = len(a); return L > 1e-15 ? mul(a, 1 / L) : [0, 0, 1] };

  function Model(text) {
    const E = readEntities(text); let scale = 1;
    for (const [t, a] of E.values()) {
      if (t !== 'COMPLEX' || !a.LENGTH_UNIT) continue;
      if (a.SI_UNIT) { const pre = a.SI_UNIT[0] && a.SI_UNIT[0].e; scale = { MILLI: 1, CENTI: 10, DECI: 100, MICRO: 0.001 }[pre] || (pre ? 1 : 1000); break }
      if (a.CONVERSION_BASED_UNIT) { const nm = ((a.CONVERSION_BASED_UNIT[0] || {}).s || '').toUpperCase(); if (nm.includes('INCH')) scale = 25.4; else if (nm.includes('FOOT')) scale = 304.8; break }
    }
    const get = r => E.get(r && r.r !== undefined ? r.r : r) || [null, null];
    function point(r) { const [t, a] = get(r); if (t === 'VERTEX_POINT') return point(a[1]); const c = a[1]; return [c[0] * scale, c[1] * scale, (c[2] || 0) * scale] }
    function direction(r) { const [t, a] = get(r); if (t === 'VECTOR') return direction(a[1]); const c = a[1]; return norm([c[0], c[1], c[2] || 0]) }
    function placement(r) {
      const [, a] = get(r); const o = point(a[1]); const z = a[2] ? direction(a[2]) : [0, 0, 1];
      let x = a[3] ? direction(a[3]) : null;
      if (!x || Math.abs(dot(x, z)) > 0.999) x = Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
      x = norm(sub(x, mul(z, dot(x, z)))); return [o, x, cross(z, x), z];
    }
    return { E, scale, get, point, direction, placement };
  }

  // ---------------------------------------------------------------- 曲線 → 點
  function bspline(deg, P, knots, W, t) {
    const n = P.length - 1; let span = deg;
    while (span < n && t >= knots[span + 1]) span++;
    const d = [];
    for (let j = 0; j <= deg; j++) { const p = P[span - deg + j], w = W ? W[span - deg + j] : 1; d.push([p[0] * w, p[1] * w, p[2] * w, w]) }
    for (let r = 1; r <= deg; r++) for (let j = deg; j >= r; j--) {
      const i = span - deg + j, den = knots[i + deg + 1 - r] - knots[i], a = Math.abs(den) < 1e-15 ? 0 : (t - knots[i]) / den;
      d[j] = d[j].map((v, q) => (1 - a) * d[j - 1][q] + a * v);
    }
    const w = d[deg][3] || 1; return [d[deg][0] / w, d[deg][1] / w, d[deg][2] / w];
  }

  function edgePoints(M, oe, tol) {
    const [, oa] = M.get(oe); const ori = oa[4] && oa[4].e === 'T';
    const [, ea] = M.get(oa[3]);                               // EDGE_CURVE
    const p0 = M.point(ea[1]), p1 = M.point(ea[2]); const same = ea[4] && ea[4].e === 'T';
    let [gt, ga] = M.get(ea[3]);
    if (gt === 'SURFACE_CURVE' || gt === 'SEAM_CURVE' || gt === 'INTERSECTION_CURVE') [gt, ga] = M.get(ga[1]);
    if (gt === 'TRIMMED_CURVE') [gt, ga] = M.get(ga[1]);
    let pts;
    if (gt === 'LINE') pts = [p0, p1];
    else if (gt === 'CIRCLE' || gt === 'ELLIPSE') {
      const [o, x, y] = M.placement(ga[1]); const A = ga[2] * M.scale, B = (gt === 'ELLIPSE' ? ga[3] : ga[2]) * M.scale;
      const par = p => { const d = sub(p, o); return Math.atan2(dot(d, y) / B, dot(d, x) / A) };
      let t0 = par(p0), t1 = par(p1);
      if (!same) [t0, t1] = [t1, t0];
      if (len(sub(p0, p1)) < TOL) t1 = t0 + 2 * Math.PI; else while (t1 <= t0 + 1e-12) t1 += 2 * Math.PI;
      const R = Math.max(A, B), step = 2 * Math.acos(Math.max(-1, 1 - tol / R)) || 0.1;
      const k = Math.max(2, Math.ceil((t1 - t0) / step));
      pts = []; for (let i = 0; i <= k; i++) { const t = t0 + (t1 - t0) * i / k; pts.push(add(o, add(mul(x, A * Math.cos(t)), mul(y, B * Math.sin(t))))) }
      if (!same) pts.reverse();
      pts[0] = p0; pts[pts.length - 1] = p1;
    } else if (gt === 'B_SPLINE_CURVE_WITH_KNOTS' || gt === 'COMPLEX') {
      try {
        let deg, P, mult, kv, W = null;
        if (gt === 'COMPLEX') { const bs = ga.B_SPLINE_CURVE, kn = ga.B_SPLINE_CURVE_WITH_KNOTS; deg = bs[0]; P = bs[1].map(M.point); mult = kn[0]; kv = kn[1]; W = ga.RATIONAL_B_SPLINE_CURVE ? ga.RATIONAL_B_SPLINE_CURVE[0] : null }
        else { deg = ga[1]; P = ga[2].map(M.point); mult = ga[6]; kv = ga[7] }
        const knots = []; mult.forEach((m, i) => { for (let q = 0; q < m; q++) knots.push(kv[i]) });
        const t0 = knots[deg], t1 = knots[knots.length - deg - 1], k = Math.max(64, P.length * 10);
        pts = []; for (let i = 0; i <= k; i++) pts.push(bspline(deg, P, knots, W, t0 + (t1 - t0) * i / k));
        if (len(sub(pts[0], p0)) > len(sub(pts[0], p1))) pts.reverse();
        pts[0] = p0; pts[pts.length - 1] = p1;
      } catch (e) { pts = [p0, p1] }
    } else pts = [p0, p1];
    return ori ? pts : pts.slice().reverse();
  }

  function faceLoops(M, f, tol) {
    const [, a] = M.get(f); const out = [];
    for (const b of a[1]) {
      const [bt, ba] = M.get(b); const [lt, la] = M.get(ba[1]); if (lt !== 'EDGE_LOOP') continue;
      let pts = [];
      for (const oe of la[1]) { const p = edgePoints(M, oe, tol); if (pts.length) p.shift(); pts = pts.concat(p) }
      if (pts.length > 1 && len(sub(pts[0], pts[pts.length - 1])) < TOL) pts.pop();
      out.push(pts);
    }
    return out;
  }

  function planeOf(M, f) {
    const [, a] = M.get(f); const [st, sa] = M.get(a[2]); if (st !== 'PLANE') return null;
    const [o, , , z] = M.placement(sa[1]); return [o, (a[3] && a[3].e === 'T') ? z : mul(z, -1)];
  }

  function frame(n) {
    let ref = [1, 0, 0];
    if (Math.abs(n[0]) > 0.9 && Math.abs(n[2]) < 0.9) ref = [0, 1, 0];
    const u = norm(sub(ref, mul(n, dot(ref, n)))); return [u, cross(n, u)];
  }

  const area2 = pts => { let s = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a[0] * b[1] - b[0] * a[1] } return s / 2 };

  function analyze(M, name, faces, opt) {
    const tol = opt.tol || 0.02;
    const planes = [];
    for (const f of faces) { const pl = planeOf(M, f); if (pl) planes.push({ f, o: pl[0], n: pl[1], loops: faceLoops(M, f, tol) }) }
    const part = { name, thickness: 0, loops: [], outer: 0, bbox: [0, 0, 0, 0], axes: 1, axis: 0, flipped: false, ask: [], warnings: [] };
    if (!planes.length) { part.warnings.push('沒有平面，不是板件'); return part }
    const groups = [];
    for (const p of planes) {
      const [u, v] = frame(p.n); let A = 0;
      p.loops.forEach((pl, i) => { const a = Math.abs(area2(pl.map(q => [dot(sub(q, p.o), u), dot(sub(q, p.o), v)]))); A += i === 0 ? a : -a });
      const g = groups.find(g => Math.abs(Math.abs(dot(g.n, p.n)) - 1) < 1e-6);
      if (g) g.area += Math.abs(A); else groups.push({ n: p.n, area: Math.abs(A) });
    }
    groups.sort((a, b) => b.area - a.area);
    const big = groups.filter(g => g.area >= groups[0].area * 0.15);
    part.axes = big.length;
    const ai = Number.isInteger(opt.axis) && opt.axis >= 0 && opt.axis < big.length ? opt.axis : 0;
    part.axis = ai;
    let n = big[ai].n;
    if (big.length > 1 && big[1].area > big[0].area * 0.6 && opt.axis == null) part.ask.push('板厚方向不確定（有兩組差不多大的平面）');
    let par = planes.filter(p => Math.abs(Math.abs(dot(p.n, n)) - 1) < 1e-6).map(p => Object.assign({}, p, { h: dot(p.o, n) }));
    let hi = Math.max(...par.map(p => p.h)), lo = Math.min(...par.map(p => p.h));
    let mids = par.filter(p => p.h > lo + 1e-4 && p.h < hi - 1e-4);
    const up = mids.filter(p => dot(p.n, n) > 0).length, down = mids.length - up;
    const autoFlip = down > up || (!mids.length && n[2] < -0.5);
    if (up && down && opt.axis == null) part.ask.push('兩面都有凹槽，不確定哪一面朝上');
    if (!mids.length && Math.abs(n[2]) < 0.5 && opt.axis == null) part.ask.push('看不出哪一面是底面');
    if (autoFlip !== !!opt.flip) { n = mul(n, -1); par = par.map(p => Object.assign(p, { h: -p.h })); [hi, lo] = [-lo, -hi] }
    part.flipped = !!opt.flip;
    part.thickness = Math.round((hi - lo) * 1e4) / 1e4;
    const [u, v] = frame(n); const O = mul(n, hi);
    const to2 = q => [dot(sub(q, O), u), dot(sub(q, O), v)];
    const bot = [], top = [];
    for (const p of par.filter(p => Math.abs(p.h - lo) < 1e-4)) for (const pl of p.loops) bot.push(pl.map(to2));
    for (const p of par.filter(p => Math.abs(p.h - hi) < 1e-4)) for (const pl of p.loops) top.push(pl.map(to2));
    // 外框＝面積最大的；排版只要外框＋「穿透」的孔（上下兩面都有同一個洞）。Pocket（不穿透的凹槽）不算
    let best = 0, bi = 0; bot.forEach((pl, i) => { const a = Math.abs(area2(pl)); if (a > best) { best = a; bi = i } });
    const sig = pl => { const a = Math.abs(area2(pl)); let cx = 0, cy = 0; for (const q of pl) { cx += q[0]; cy += q[1] } return [a, cx / pl.length, cy / pl.length] };
    const topSig = top.map(sig); let dropped = 0;
    bot.forEach((pl, i) => {
      if (i === bi) { part.outer = part.loops.length; part.loops.push(pl); return }
      const [a, cx, cy] = sig(pl);
      const through = !top.length || topSig.some(([b, x, y]) => Math.abs(a - b) <= Math.max(0.02 * a, 0.05) && Math.hypot(cx - x, cy - y) < 0.2);
      if (through) part.loops.push(pl); else dropped++;
    });
    if (dropped) part.warnings.push(`忽略 ${dropped} 個不穿透的凹槽（Pocket），排版只看外框和穿透孔`);
    bi = part.outer;
    const xs = part.loops[bi] ? part.loops[bi].map(q => q[0]) : [0], ys = part.loops[bi] ? part.loops[bi].map(q => q[1]) : [0];
    part.bbox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    return part;
  }

  /** 讀 STEP。text：檔案內容（latin-1 字串）。opt：{orient: {實體序號: {axis, flip}}, tol}。回傳零件陣列 */
  function loadStep(text, baseName, opt) {
    opt = opt || {};
    const M = Model(text); const sols = [];
    for (const [id, [t, a]] of [...M.E.entries()].sort((x, y) => x[0] - y[0])) {
      if (t === 'MANIFOLD_SOLID_BREP' || t === 'BREP_WITH_VOIDS') { const [st, sa] = M.get(a[1]); sols.push({ name: a[0] ? decodeName(a[0].s) : '', faces: st ? sa[1] : [] }) }
    }
    if (!sols.length) for (const [id, [t, a]] of M.E) if (t === 'SHELL_BASED_SURFACE_MODEL') for (const sh of a[1]) sols.push({ name: '', faces: M.get(sh)[1][1] });
    const out = [];
    sols.forEach((s, i) => {
      const o = (opt.orient || {})[i] || {};
      const p = analyze(M, sols.length === 1 ? baseName : `${baseName}-${i + 1}`, s.faces, { axis: o.axis, flip: o.flip, tol: opt.tol });
      p.solid = i;
      if (p.loops.length) out.push(p);
    });
    return out;
  }

  const api = { loadStep, area2 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Step2D = api;
})(this);
