/* PlateNest 排版引擎（純 JavaScript；電腦、手機同一份）
 *
 * 照「真實外形」排：C 形可以互扣、凹口塞小零件。做法是點陣（raster）：
 *   - 板子切成很小的格子（預設 0.25 mm），記哪些格子被用掉
 *   - 每個零件（含間距的一半往外膨脹）也變成格子，每一列存成幾段 [起, 迄]
 *   - 一個一個放：每個允許的方向（0／90／180／270，不鏡射）找「最下、最左」放得下的位置，挑最好的
 *   - 檢查一列時用「下一個被佔用的格子在哪」直接跳，很快
 * 格子一定往外多算（保守），所以零件之間的實際距離 ≥ 設定的間距，不會太近。
 *
 * 數量三種：
 *   - 指定數量：每個零件要幾個（排不下的回報）
 *   - 比例：例如 1：2：3，一套一套放，看能放幾整套；可選「剩下的空間再照比例多塞」
 *   - 塞滿：每種都盡量多（照清單順序輪流）
 */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------- 幾何小工具
  function rotPts(pts, deg) {
    const d = ((deg % 360) + 360) % 360;
    const ex = { 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] }[d];
    const c = ex ? ex[0] : Math.cos(d * Math.PI / 180), s = ex ? ex[1] : Math.sin(d * Math.PI / 180);
    return pts.map(([x, y]) => [x * c - y * s, x * s + y * c]);
  }
  function bboxOf(pts) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of pts) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y } return [x0, y0, x1, y1] }
  function area2(pts) { let s = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a[0] * b[1] - b[0] * a[1] } return s / 2 }

  /** 自動擺正：試外框每一條夠長的直邊的方向，挑外框長方形面積最小的角度（-45～45 度） */
  function autoSquare(outer) {
    const cands = new Set([0]);
    for (let i = 0; i < outer.length; i++) {
      const a = outer[i], b = outer[(i + 1) % outer.length];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1) continue;
      let ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
      ang = ((ang + 45) % 90 + 90) % 90 - 45; cands.add(Math.round(-ang * 1e4) / 1e4);
    }
    let best = null;
    for (const a of cands) { const [x0, y0, x1, y1] = bboxOf(rotPts(outer, a)); const ar = (x1 - x0) * (y1 - y0); if (!best || ar < best[0] - 1e-6) best = [ar, a] }
    return best[1];
  }

  // ---------------------------------------------------------------- 零件 → 點陣
  /** 外框點列 → 每一列的格子區段。外框先轉 deg 度；膨脹 R（mm）；res 格子大小。
   * 回傳 {rows:[[a,b,a,b...]...], w, h, ox, oy}：格子 (0,0) 的左下角在 (ox, oy)（零件座標） */
  function rasterize(outer, deg, R, res) {
    const polys = Array.isArray(outer[0][0]) ? outer : [outer];
    const PP = polys.map(q => rotPts(q, deg)); const [x0, y0, x1, y1] = bboxOf(PP.flat());
    const pad = R + 2 * res;
    const ox = x0 - pad, oy = y0 - pad;
    const w = Math.ceil((x1 - x0 + 2 * pad) / res), h = Math.ceil((y1 - y0 + 2 * pad) / res);
    const grid = new Uint8Array(w * h);
    // 1) 裡面：每列在格子中心做掃描線
    for (let j = 0; j < h; j++) {
      const y = oy + (j + 0.5) * res;
      for (const P of PP) {
        const xs = [];
        for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1])) }
        xs.sort((p, q) => p - q);
        for (let k = 0; k + 1 < xs.length; k += 2) { const ia = Math.max(0, Math.ceil((xs[k] - ox) / res - 0.5)), ib = Math.min(w - 1, Math.floor((xs[k + 1] - ox) / res - 0.5)); for (let i = ia; i <= ib; i++) grid[j * w + i] = 1 }
      }
    }
    // 2) 邊：每隔 res/2 取一點，標它所在的格子（細的地方才不會漏）
    for (const P of PP) for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); const n = Math.max(1, Math.ceil(L / (res / 2)));
      for (let k = 0; k <= n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, y = a[1] + (b[1] - a[1]) * k / n; const ci = Math.floor((x - ox) / res), cj = Math.floor((y - oy) / res); if (ci >= 0 && ci < w && cj >= 0 && cj < h) grid[cj * w + ci] = 1 }
    }
    // 3) 膨脹：格子中心距離 ≤ R + 1.42 res 都算（保守）
    const rr = R / res + 1.42, r = Math.ceil(rr);
    const rowsIn = []; for (let j = 0; j < h; j++) rowsIn.push(runs(grid, j * w, w));
    const rows = [];
    for (let j = 0; j < h; j++) {
      let segs = [];
      for (let dy = -r; dy <= r; dy++) {
        const jj = j + dy; if (jj < 0 || jj >= h) continue;
        const ww = Math.floor(Math.sqrt(Math.max(0, rr * rr - dy * dy))); const src = rowsIn[jj];
        for (let k = 0; k < src.length; k += 2) segs.push([Math.max(0, src[k] - ww), Math.min(w - 1, src[k + 1] + ww)]);
      }
      segs.sort((p, q) => p[0] - q[0]); const m = [];
      for (const s of segs) { if (m.length && s[0] <= m[m.length - 1][1] + 1) m[m.length - 1][1] = Math.max(m[m.length - 1][1], s[1]); else m.push(s.slice()) }
      rows.push(m.flat());
    }
    // 去掉上下全空的列
    let j0 = 0, j1 = h - 1; while (j0 < h && !rows[j0].length) j0++; while (j1 > j0 && !rows[j1].length) j1--;
    let i0 = w, i1 = 0; for (let j = j0; j <= j1; j++) { const r_ = rows[j]; if (r_.length) { i0 = Math.min(i0, r_[0]); i1 = Math.max(i1, r_[r_.length - 1]) } }
    const out = []; for (let j = j0; j <= j1; j++) out.push(rows[j].map(v => v - i0));
    return { rows: out, w: i1 - i0 + 1, h: j1 - j0 + 1, ox: ox + i0 * res, oy: oy + j0 * res, cells: out.reduce((a, r_) => { for (let k = 0; k < r_.length; k += 2) a += r_[k + 1] - r_[k] + 1; return a }, 0) };
  }
  function runs(g, off, w) { const o = []; let i = 0; while (i < w) { if (g[off + i]) { const a = i; while (i < w && g[off + i]) i++; o.push(a, i - 1) } else i++ } return o }

  // ---------------------------------------------------------------- 板子
  function Sheet(L, W, edge, res) {
    // 格子蓋住整塊板；零件的格子已經含「間距的一半」，所以板邊只要再擋 (edge − 間距一半) 就好（呼叫的人算好傳 edgeCells）
    const w = Math.floor(L / res), h = Math.floor(W / res);
    const occ = new Uint8Array(w * h); const next = new Int32Array(w * h);
    const S = { w, h, occ, next, res, dirty: new Set() };
    S.block = (i0, j0, i1, j1) => { for (let j = Math.max(0, j0); j <= Math.min(h - 1, j1); j++) { for (let i = Math.max(0, i0); i <= Math.min(w - 1, i1); i++) occ[j * w + i] = 1; S.dirty.add(j) } };
    S.refresh = () => { for (const j of S.dirty) { let nx = w; for (let i = w - 1; i >= 0; i--) { if (occ[j * w + i]) nx = i; next[j * w + i] = nx } } S.dirty.clear() };
    for (let j = 0; j < h; j++) S.dirty.add(j);
    S.blockEdge = e => { if (e <= 0) return; S.block(0, 0, e - 1, h - 1); S.block(w - e, 0, w - 1, h - 1); S.block(0, 0, w - 1, e - 1); S.block(0, h - e, w - 1, h - 1) };
    S.blockEdge(edge);
    S.refresh();
    /** 放得下？放不下時回傳「至少要往右跳到哪」 */
    S.test = (m, x, y) => {
      let need = -1;
      for (let k = 0; k < m.rows.length; k++) {
        const r = m.rows[k]; if (!r.length) continue; const base = (y + k) * w;
        for (let q = 0; q < r.length; q += 2) {
          const a = x + r[q], b = x + r[q + 1]; const n = next[base + a];
          if (n <= b) { const jump = n - r[q] + 1; if (jump > need) need = jump }
        }
      }
      return need;           // -1 = 放得下
    };
    S.put = (m, x, y) => { for (let k = 0; k < m.rows.length; k++) { const r = m.rows[k]; const base = (y + k) * w; for (let q = 0; q < r.length; q += 2) for (let i = x + r[q]; i <= x + r[q + 1]; i++) occ[base + i] = 1; S.dirty.add(y + k) } S.refresh() };
    /** 找第一個放得下的位置：mode 'y'＝先最下再最左（一列一列排），'x'＝先最左再最下（一行一行排） */
    S.find = (m, startY, startX) => {
      if (m.w > w || m.h > h) return null;
      for (let y = startY || 0; y <= h - m.h; y++) {
        let x = y === startY ? (startX || 0) : 0;
        while (x <= w - m.w) { const need = S.test(m, x, y); if (need < 0) return [x, y]; x = Math.max(x + 1, need) }
      }
      return null;
    };
    return S;
  }

  // ---------------------------------------------------------------- 排版單位：單一零件，或「兩個互扣的一對」
  /** 一個排版單位在某個方向的點陣。members：放下去之後每個零件的 {rot, offx, offy}（零件轉好後外框左下角，相對點陣原點，mm） */
  function unitMask(polysWithRot, t, R, res) {
    // polysWithRot: [{pts（已轉 base angle、外框左下角在單位座標裡的位置）, rot}]，整個單位再轉 t 度
    const m = rasterize(polysWithRot.map(q => q.pts), t, R, res);
    m.members = polysWithRot.map(q => { const P = rotPts(q.pts, t); const [x0, y0] = bboxOf(P); return { rot: q.rot, offx: x0 - m.ox, offy: y0 - m.oy } });
    return m;
  }
  function placeAt0(pts) { const [x0, y0] = bboxOf(pts); return pts.map(([x, y]) => [x - x0, y - y0]) }

  /** 找最好的一對：A 不動（0°），B 試每個允許的方向、每個位置，挑兩個合起來外框面積最小的。比兩個分開放省 8% 以上才用 */
  function findPair(p, R, res) {
    const base = p.angle || 0; const A = rasterize(p.outer, base, R, res);
    const rots = rotsOf(p);
    const Bs = rots.map(r => { const m = rasterize(p.outer, base + r, R, res); m.rot = r; return m });
    const mw = Math.max(...Bs.map(m => m.w)), mh = Math.max(...Bs.map(m => m.h));
    const S = Sheet((A.w + 2 * mw) * res, (A.h + 2 * mh) * res, 0, res);
    S.put(A, mw, mh);
    const single = A.w * A.h; let best = null;
    for (const B of Bs) {
      for (let y = 0; y <= S.h - B.h; y++) {
        let x = 0;
        while (x <= S.w - B.w) {
          const need = S.test(B, x, y);
          if (need >= 0) { x = Math.max(x + 1, need); continue }
          const X0 = Math.min(mw, x), X1 = Math.max(mw + A.w, x + B.w), Y0 = Math.min(mh, y), Y1 = Math.max(mh + A.h, y + B.h);
          const ar = (X1 - X0) * (Y1 - Y0);
          if (!best || ar < best.ar - 1e-9 || (ar === best.ar && Math.abs((X1 - X0) - (Y1 - Y0)) < best.sq)) best = { ar, sq: Math.abs((X1 - X0) - (Y1 - Y0)), B, dx: x - mw, dy: y - mh };
          x++;
        }
      }
    }
    if (!best || best.ar > 2 * single * 0.92) return null;
    // 換成 mm：A 外框左下角 (0,0)；B 外框左下角
    const PA = placeAt0(rotPts(p.outer, base)); const PBr = rotPts(p.outer, base + best.B.rot);
    const [ax0, ay0] = bboxOf(rotPts(p.outer, base)); const [bx0, by0] = bboxOf(PBr);
    const bx = best.dx * res + (bx0 - best.B.ox) - (ax0 - A.ox), by = best.dy * res + (by0 - best.B.oy) - (ay0 - A.oy);
    const PB = placeAt0(PBr).map(([x, y]) => [x + bx, y + by]);
    return { members: [{ pts: PA, rot: 0 }, { pts: PB, rot: best.B.rot }], gain: 1 - best.ar / (2 * single) };
  }

  /** 整齊排列用的「一排的一對」：B 轉某個角度放在 A 旁邊（上下錯開幾種高度），挑合起來外框最小的幾組。
   *  回傳 [{members:[{pts,rot}]}]（跟 findPair 一樣的格式），之後在整齊排列裡實際排排看，選最多的那組 */
  function rowPairs(p, R, res) {
    const base = p.angle || 0, A = rasterize(p.outer, base, R, res), rots = rotsOf(p);
    const out = [];
    for (const r of rots) {
      const B = rasterize(p.outer, base + r, R, res); B.rot = r;
      const S = Sheet((A.w + 2 * B.w + 4) * res, (A.h + 2 * B.h + 4) * res, 0, res); const ax = B.w + 2, ay = B.h + 2; S.put(A, ax, ay);
      const step = Math.max(1, Math.round(A.h / 16));
      for (let oy = -Math.floor(A.h * 0.75); oy <= Math.floor(A.h * 0.75); oy += step) {
        const y = ay + oy; if (y < 0 || y + B.h > S.h) continue;
        let bestX = null;
        for (let x = 0; x <= S.w - B.w; x++) {
          if (S.test(B, x, y) >= 0) continue;
          const X0 = Math.min(ax, x), X1 = Math.max(ax + A.w, x + B.w), Y0 = Math.min(ay, y), Y1 = Math.max(ay + A.h, y + B.h);
          const ar = (X1 - X0) * (Y1 - Y0);
          if (!bestX || ar < bestX.ar) bestX = { ar, dx: x - ax, dy: y - ay };
        }
        if (bestX) out.push({ ar: bestX.ar, B, dx: bestX.dx, dy: bestX.dy });
      }
    }
    out.sort((a, b) => a.ar - b.ar);
    const pick = [];
    for (const c of out) { if (pick.length >= 4) break; if (!pick.some(q => q.B.rot === c.B.rot && Math.abs(q.dx - c.dx) < 3 && Math.abs(q.dy - c.dy) < 3)) pick.push(c) }
    const [ax0, ay0] = bboxOf(rotPts(p.outer, base)), PA = placeAt0(rotPts(p.outer, base));
    return pick.map(c => {
      const PBr = rotPts(p.outer, base + c.B.rot), [bx0, by0] = bboxOf(PBr);
      const bx = c.dx * res + (bx0 - c.B.ox) - (ax0 - A.ox), by = c.dy * res + (by0 - c.B.oy) - (ay0 - A.oy);
      return { members: [{ pts: PA, rot: 0 }, { pts: placeAt0(PBr).map(([x, y]) => [x + bx, y + by]), rot: c.B.rot }] };
    });
  }

  /** 每個零件的排版單位：single（4 個方向或只有 0°）、pair（有的話；一對也可以轉 0／90／180／270） */
  function buildUnits(parts, R, res, extra, usePairs, neat) {
    return parts.map(p0 => {
      // 0° 不能用（例如只能轉 90°）：先把零件轉到第一個可以的角度當「0」，排完再把角度加回去
      const r0 = rotsOf(p0)[0];
      let p = p0;
      if (r0) { p = NORM.get(p0); if (!p) NORM.set(p0, p = Object.assign({}, p0, { angle: (p0.angle || 0) + r0, rots: rotsOf(p0).map(r => (r - r0 + 360) % 360) })) }
      const U = buildOne(p, R, res, extra, usePairs, neat);
      if (r0) for (const k of ['single', 'pair', 'rowp']) for (const m of (U[k] || [])) for (const q of m.members) if (!q._r0) { q.rot = (q.rot + r0) % 360; q._r0 = 1 }
      return U;
    });
  }
  function buildOne(p, R, res, extra, usePairs, neat) {
    {
      const base = p.angle || 0; const rots = rotsOf(p);
      const PA = placeAt0(rotPts(p.outer, base));
      const single = rots.map(r => { const m = unitMask([{ pts: PA, rot: 0 }], r + extra, R, res); m.rot = r; m.members.forEach(q => q.rot = (q.rot + r) % 360); return m });
      let pair = null;
      if (usePairs) {
        let pc = PAIRS.get(p); if (!pc) PAIRS.set(p, pc = {});
        const key = R + '|' + res; const pr = key in pc ? pc[key] : (pc[key] = findPair(p, R, res));
        if (pr) pair = rots.map(r => { const m = unitMask(pr.members, r + extra, R, res); m.rot = r; m.members.forEach(q => q.rot = (q.rot + r) % 360); return m });
      }
      let rowp = null;
      if (neat) {
        let pc = PAIRS.get(p); if (!pc) PAIRS.set(p, pc = {});
        const key = 'row|' + R + '|' + res; const rp = key in pc ? pc[key] : (pc[key] = rowPairs(p, R, res));
        rowp = rp.flatMap(pr => rots.map(r => { const m = unitMask(pr.members, r + extra, R, res); m.rot = r; m.members.forEach(q => q.rot = (q.rot + r) % 360); return m }));
      }
      return { single, pair, rowp };
    }
  }

  /**
   * parts: [{id, name, outer:[[x,y]..], qty, ratio, min, allowRotate, angle}]
   * sheet: {L, W, border}   border＝外圍不能用的寬度（mm）
   * opt: {spacing（零件間距，預設 3）, edge（離可用區邊緣再多留，預設 0）, res（預設 0.25）,
   *       mode: 'qty'（指定數量）|'ratio'（比例，一套一套）|'fill'（塞滿）|'min'（每種至少 min 個，剩下的照清單順序塞）,
   *       fillRest（比例模式剩下的空間再塞）, pairs（試互扣的一對，預設 true）}
   * 回傳 {placements:[{id, x, y, rot, angle}], counts, sets, unplaced, total, util, strategy, time_ms}
   *   placement：零件先轉 angle（擺正）再轉 rot，轉完之後外框左下角放在 (x, y)
   */
  function nest(parts, sheet, opt) {
    opt = opt || {}; const t0 = Date.now(); const log = opt.log || (() => { });
    const res = opt.res || 0.25, sp = opt.spacing == null ? 3 : opt.spacing;
    log(`排版開始：板材 ${sheet.name || ''} ${sheet.L}×${sheet.W}（外圍 ${sheet.border || 0}）、間距 ${sp}、格子 ${res} mm、算法 ${opt.mode || 'qty'}、互扣 ${opt.pairs !== false}`);
    for (const p of parts) { const [x0, y0, x1, y1] = bboxOf(p.outer); log(`  零件 ${p.name || p.id}：外框 ${p.outer.length} 點、${(x1 - x0).toFixed(1)}×${(y1 - y0).toFixed(1)} mm、數量 ${p.qty || 0}／比例 ${p.ratio || 0}／至少 ${p.min || 0}、可以轉 ${rotsOf(p).join('／')}°`) }
    const R = sp / 2;
    const edge = Math.max(0, (sheet.border || 0) + (opt.edge || 0));
    const edgeCells = Math.max(0, Math.ceil((edge - R) / res));
    let best = null;
    for (const usePairs of (opt.pairs === false ? [false] : [false, true])) {
      for (const tr of (opt.transpose === false ? [false] : opt.transpose === 'only' ? [true] : [false, true])) {
        const name = (opt.neat ? ['', '整齊', '更整齊', '最整齊'][opt.neatLevel || 1] + '・' : '') + (tr ? '一行一行' : '一列一列') + (usePairs ? '＋互扣' : ''); let t1 = Date.now();
        log(`  試「${name}」：準備零件形狀…`);
        // 一行一行：把零件沿對角線「鏡射」後在轉過的板子上照列排，排完再鏡射回來 → 零件本身只有旋轉（沒有鏡射），而且一樣從左下角開始排
        const P2 = tr ? parts.map(mirPart) : parts;
        const units = buildUnits(P2, R, res, 0, usePairs, opt.neat);
        log(`    形狀好了（${Date.now() - t1} ms）${usePairs ? '，互扣：' + units.map(u => u.pair ? '有' : '沒有').join('、') : ''}`);
        if (usePairs && opt.neat && (opt.neatLevel || 1) >= 3) continue;      // 最整齊：只用單一零件
        if (usePairs && units.every(u => !u.pair)) { log('    沒有比較省的互扣，跳過'); continue }
        const sh = tr ? { L: sheet.W, W: sheet.L } : sheet; t1 = Date.now();
        const tries = [[name, () => (opt.neat ? runNeat : runOnce)(P2, units, sh, res, edgeCells, opt)]];
        // 塞滿：多試一種「整齊的格子＋剩下的空位補滿」，常常比一個一個塞更多（同一種零件時）
        if (!opt.neat && !usePairs && P2.length === 1 && opt.mode !== 'qty') tries.push([name + '・格子補空', () => runNeat(P2, buildUnits(P2, R, res, 0, usePairs, true), sh, res, edgeCells, Object.assign({}, opt, { neat: true, neatLevel: 1 }))]);
        for (const [nm, fn] of tries) {
          t1 = Date.now(); const r = fn();
          log(`    ${nm}：放了 ${r.total} 個${opt.mode === 'ratio' ? '（' + r.sets + ' 套）' : ''}（${Date.now() - t1} ms）`);
          if (tr) r.placements = r.placements.map(pl => ({ id: pl.id, x: pl.y, y: pl.x, rot: (360 - pl.rot) % 360, angle: (parts.find(q => q.id === pl.id).angle) || 0 }));
          r.strategy = nm;
          if (!best || score(r, opt) > score(best, opt)) best = r;
        }
      }
    }
    const A = parts.reduce((a, p) => a + Math.abs(area2(p.outer)) * (best.counts[p.id] || 0), 0);
    best.util = Math.round(1000 * A / (sheet.L * sheet.W)) / 10;
    best.time_ms = Date.now() - t0; best.res = res;
    log(`排版完成：用「${best.strategy}」放 ${best.total} 個、利用率 ${best.util}%、共 ${best.time_ms} ms`);
    return best;
  }
  /** 沿對角線鏡射（x↔y）：先把擺正角度轉進去；排完 (x,y)→(y,x)、轉角 r→−r 就是原本的零件（只有旋轉） */
  /** 這個零件可以轉哪些角度：p.rots＝[0,90,180,270] 裡勾的（都沒勾＝0°）；舊的 allowRotate:false＝只能 0° */
  function rotsOf(p) {
    if (Array.isArray(p.rots)) { const r = [...new Set(p.rots.map(r => ((r % 360) + 360) % 360).filter(r => r % 90 === 0))].sort((a, b) => a - b); return r.length ? r : [0] }
    return p.allowRotate === false ? [0] : [0, 90, 180, 270];
  }
  const PAIRS = new WeakMap(), MIRS = new WeakMap(), LAT = new WeakMap(), NORM = new WeakMap();      // 快取：用零件物件本身當 key（複製出來的零件不會拿到舊的）
  function mirPart(p) {
    let m = MIRS.get(p);
    if (!m) MIRS.set(p, m = Object.assign({}, p, { outer: rotPts(p.outer, p.angle || 0).map(([x, y]) => [y, x]), angle: 0, rots: rotsOf(p).map(r => (360 - r) % 360) }));   // 鏡射後轉 r ＝ 原本轉 −r
    return m;
  }
  function score(r, opt) { return (opt.mode === 'ratio' ? r.sets * 1e6 : 0) + r.total * 1e3 - r.spread * 1e-3 }

  /** 轉 90° 的板子上的位置 → 原本板子的位置（轉過的板＝原板逆時針轉 90°：x' = W − y、y' = x；倒回來 x = y'、y = W − x'） */
  function untranspose(pl, parts, sheet) {
    const p = parts.find(q => q.id === pl.id);
    const Pt = rotPts(p.outer, pl.angle + pl.rot + 90); const [bx0, by0] = bboxOf(Pt);
    const back = Pt.map(([x, y]) => [x - bx0 + pl.x, y - by0 + pl.y]).map(([x, y]) => [y, sheet.W - x]);
    const [cx0, cy0] = bboxOf(back);
    return { id: pl.id, x: cx0, y: cy0, rot: pl.rot, angle: pl.angle };
  }

  /** 整齊排列：每種零件一個「直的區塊」（清單第一個在最左邊，第二個在它右邊…），區塊裡排成格子（同方向、行列對齊），
   *  區塊寬度照需要的數量（每套幾個）分配；不同零件不混在一起。可能比塞滿少幾個，但好加工、好報價。用同一套點陣，間距一樣有保證。 */
  function runNeat(parts, units, sheet, res, edgeCells, opt) {
    const S = Sheet(sheet.L, sheet.W, edgeCells, res);
    const e = Math.max(0, edgeCells), Wc = S.w - 2 * e, Hc = S.h - 2 * e;
    const lvl = opt.neatLevel || 1;     // 1 整齊（可以錯開、可以一對）、2 更整齊（排跟排不錯開）、3 最整齊（單一零件、同方向的格子）
    const optsOf = i => (lvl >= 3 ? units[i].single : [...units[i].single, ...(units[i].pair || []), ...(units[i].rowp || [])]).filter(m => m.w <= Wc && m.h <= Hc);
    /** 一個單位怎麼「規則地」排最緊：同一排的間距 px、排跟排的間距 dy、單數排往右錯開 sx（雙排一循環，看起來還是整齊的） */
    function lattice(m) {
      let L = LAT.get(m); if (L) return L;
      const T = Sheet((m.w * 5 + 4) * res, (m.h * 4 + 4) * res, 0, res), bx = 2 * m.w + 2, by = m.h + 2;
      T.put(m, bx, by);
      let px = 1; while (px < m.w && T.test(m, bx + px, by) >= 0) px++;
      for (const k of [-2, -1, 1, 2]) T.put(m, bx + k * px, by);          // 一整排
      const dyFor = sx => { let dy = 1; while (dy < m.h && T.test(m, bx + sx, by + dy) >= 0) dy++; return dy };
      const dy0 = dyFor(0); let best = { sx: 0, dy: dy0 };
      if (px > 1) for (let sx = 1; sx < px; sx++) { const dy = dyFor(sx); if (2 * dy >= dy0 && dy < best.dy - 0.01) best = { sx, dy } }
      L = { px, dy0, sx: best.sx, dy: best.dy }; LAT.set(m, L); return L;
    }
    /** 用 W 格寬、整個高度，能放幾個（照這個單位的規則排法） */
    function countIn(m, L, W, alt) {
      const dy = alt ? L.dy : L.dy0, rows = Math.floor((Hc - m.h) / dy) + 1; let n = 0;
      for (let r = 0; r < rows; r++) { const x0 = alt && r % 2 ? L.sx : 0; if (W - x0 >= m.w) n += Math.floor((W - x0 - m.w) / L.px) + 1 }
      return n * m.members.length;
    }
    /** 放 n 個最窄要多寬（格子數）。n＝Infinity：給 avail 寬度能放最多的 */
    function fit(i, n, avail) {
      let best = null;
      for (const m of optsOf(i)) {
        const L = lattice(m);
        for (const alt of (L.sx && lvl < 2 ? [false, true] : [false])) {
          let W;
          if (isFinite(n)) { W = m.w; while (W <= avail && countIn(m, L, W, alt) < n) W += L.px; if (W > avail) W = avail }
          else W = avail;
          const can = Math.min(isFinite(n) ? n : Infinity, countIn(m, L, W, alt)); if (!can) continue;
          if (!best || can > best.can || (can === best.can && (W < best.w || (W === best.w && !alt && best.alt)))) best = { m, L, alt, can, w: W };
        }
      }
      return best;
    }
    function lay(needs, place) {
      let x = e; const got = parts.map(() => 0), pls = [];
      parts.forEach((p, i) => {
        const n = needs[i]; if (!n) return;
        const f = fit(i, n, e + Wc - x); if (!f) return;
        const { m, L, alt } = f, dy = alt ? L.dy : L.dy0, rows = Math.floor((Hc - m.h) / dy) + 1; let k = 0, used = 0;
        for (let r = 0; r < rows && k < f.can; r++) {
          const x0 = alt && r % 2 ? L.sx : 0;
          for (let cx = x + x0; cx + m.w <= x + f.w && k < f.can; cx += L.px) {
            const py = e + r * dy;
            if (place) {
              if (S.test(m, cx, py) >= 0) continue;
              S.put(m, cx, py);
              for (const q of m.members) { if (k >= f.can) break; pls.push({ id: p.id, x: cx * res + q.offx, y: py * res + q.offy, rot: q.rot, angle: p.angle || 0 }); k++ }
            } else k += Math.min(m.members.length, f.can - k);
            used = Math.max(used, cx + m.w - x);
          }
        }
        got[i] = k; x += Math.max(used, 1);
      });
      return { got, pls };
    }
    const mode = opt.mode || 'qty'; let needs, sets = 0;
    const ratio = mode === 'ratio' ? parts.map(p => Math.max(0, Math.round(p.ratio == null ? 1 : p.ratio))) : parts.map(() => 1);
    if (mode === 'qty') needs = parts.map(p => p.qty || 0);
    else if (mode === 'min') {           // 「至少」先放，最後一個要繼續塞的零件吃掉剩下的寬度
      const fi = parts.map((p, i) => i).filter(i => parts[i].fill !== false).pop();
      needs = parts.map((p, i) => i === fi ? Infinity : (p.min || 0));
      if (fi != null) { const t = lay(needs, false); if (t.got[fi] < (parts[fi].min || 0)) needs[fi] = parts[fi].min || 0 }
    } else if (parts.length === 1) needs = [Infinity];
    else if (ratio.every(x => !x)) needs = ratio;
    else {
      let lo = 0, hi = 1;
      const fits = N => { const t = lay(ratio.map(x => x * N), false); return t.got.every((g, i) => g >= ratio[i] * N) };
      while (fits(hi) && hi < 1e6) { lo = hi; hi *= 2 }
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (fits(mid)) lo = mid; else hi = mid }
      sets = lo; needs = ratio.map(x => x * lo);
    }
    const { got, pls } = lay(needs, true);
    // 補空：格子排完，剩下的空位（例如右邊一條）用其他允許的方向（90°／270°…）一排一排補滿；最整齊不補（只要一種方向）
    if (lvl < 3 && (mode === 'fill' || (parts.length === 1 && mode !== 'qty' && mode !== 'min'))) {
      parts.forEach((p, i) => { if (isFinite(needs[i])) return; got[i] += gapFill(i, p, pls) });
    }
    function gapFill(i, p, pls) {
      const masks = units[i].single.filter(m => m.w <= Wc && m.h <= Hc); let added = 0;
      const pass = (m, place) => {      // 一排一排：排跟排照這個方向的排距，排裡面靠左塞
        const L = lattice(m); let n = 0;
        for (let y = e; y + m.h <= e + Hc; y += L.dy0) {
          let x = e;
          while (x + m.w <= e + Wc) { const need = S.test(m, x, y); if (need >= 0) { x = Math.max(x + 1, need); continue }
            S.put(m, x, y); n++; if (place) for (const q of m.members) pls.push({ id: p.id, x: x * res + q.offx, y: y * res + q.offy, rot: q.rot, angle: p.angle || 0 });
            x += L.px }
        }
        return n;
      };
      for (let round = 0; round < 4; round++) {
        let best = null; const snap = S.occ.slice();
        for (const m of masks) { const n = pass(m, false); S.occ.set(snap); for (let j = 0; j < S.h; j++) S.dirty.add(j); S.refresh(); if (n && (!best || n > best.n)) best = { m, n } }
        if (!best) break;
        added += pass(best.m, true) * best.m.members.length;
      }
      return added;
    }
    const counts = {}, unplaced = {};
    parts.forEach((p, i) => { counts[p.id] = got[i]; unplaced[p.id] = isFinite(needs[i]) ? Math.max(0, needs[i] - got[i]) : 0 });
    if (mode === 'ratio' && !sets) { const s2 = Math.min(...parts.map((p, i) => ratio[i] ? Math.floor(got[i] / ratio[i]) : Infinity)); sets = isFinite(s2) ? s2 : 0 }
    let spread = 0; for (const pl of pls) spread = Math.max(spread, pl.y);
    return { placements: pls, counts, unplaced, sets, total: pls.length, spread };
  }

  function runOnce(parts, units, sheet, res, edgeCells, opt) {
    const S = Sheet(sheet.L, sheet.W, edgeCells, res);
    const start = new Map();          // 每個點陣上次找到的位置（板子只會越來越滿，所以下一次一定在它之後）
    const placements = [], counts = {}, unplaced = {}; parts.forEach(p => { counts[p.id] = 0; unplaced[p.id] = 0 });
    const tryUnit = (i, masks) => {
      let pick = null;
      for (const m of masks) {
        const st = start.get(m) || [0, 0]; if (st[0] < 0) continue;
        const pos = S.find(m, st[0], st[1]);
        if (!pos) { start.set(m, [-1, 0]); continue }
        start.set(m, [pos[1], pos[0]]);
        if (!pick || pos[1] < pick.pos[1] || (pos[1] === pick.pos[1] && pos[0] < pick.pos[0])) pick = { pos, m };
      }
      if (!pick) return 0;
      S.put(pick.m, pick.pos[0], pick.pos[1]);
      const p = parts[i];
      for (const q of pick.m.members) placements.push({ id: p.id, x: pick.pos[0] * res + q.offx, y: pick.pos[1] * res + q.offy, rot: q.rot, angle: p.angle || 0 });
      counts[p.id] += pick.m.members.length; return pick.m.members.length;
    };
    const one = i => tryUnit(i, units[i].single) > 0;
    const two = i => units[i].pair ? tryUnit(i, units[i].pair) > 0 : false;
    const order = parts.map((p, i) => i).sort((a, b) => units[b].single[0].cells - units[a].single[0].cells);   // 大的先排
    const mode = opt.mode || 'qty'; let sets = 0;
    const want = (i, n) => { let k = 0; while (k + 1 < n && units[i].pair && two(i)) k += 2; while (k < n && one(i)) k++; return k };
    if (mode === 'qty') {
      for (const i of order) { const q = parts[i].qty || 0; const k = want(i, q); unplaced[parts[i].id] = q - k }
    } else if (mode === 'min') {
      // 每種先放「至少」的數量（清單順序＝優先順序），再照清單順序把剩下的空間塞滿
      const pri = parts.map((p, i) => i);
      for (const i of pri) { const q = parts[i].min || 0; const k = want(i, q); unplaced[parts[i].id] = q - k }
      let more = true; while (more) { more = false; for (const i of pri) if ((parts[i].fill !== false) && (two(i) || one(i))) more = true }
    } else if (mode === 'ratio') {
      const full = parts.map(p => Math.max(0, Math.round(p.ratio == null ? 1 : p.ratio)));
      let ok = true;
      while (ok && sets < 100000) {
        const snap = { occ: S.occ.slice(), n: placements.length, counts: Object.assign({}, counts) };
        for (const i of order) { if (want(i, full[i]) < full[i]) { ok = false; break } }
        if (ok) sets++;
        else { S.occ.set(snap.occ); for (let j = 0; j < S.h; j++) S.dirty.add(j); S.refresh(); start.clear(); placements.length = snap.n; Object.assign(counts, snap.counts) }
      }
      if (opt.fillRest) { let more = true; while (more) { more = false; for (const i of order) if (full[i] > 0 && (two(i) || one(i))) more = true } }
    } else {             // fill：輪流塞，每種都盡量多
      let more = true; while (more) { more = false; for (const i of order) if (two(i) || one(i)) more = true }
    }
    const total = placements.length;
    let spread = 0; for (const pl of placements) spread = Math.max(spread, pl.y);
    return { placements, counts, unplaced, sets, total, spread };
  }

  /** 比較好幾種板材：每種算「外圍不能用」和「外圍也能用」兩種，看哪一種排最多 */
  function compare(parts, sheets, opt) {
    const log = opt.log || (() => { });
    return sheets.map((sh, i) => {
      log(`── 比較板材 ${i + 1}／${sheets.length}：${sh.name}`);
      const a = nest(parts, sh, opt);
      const b = sh.border ? nest(parts, Object.assign({}, sh, { border: 0 }), opt) : a;
      const d = opt.neat ? nest(parts, sh, Object.assign({}, opt, { neat: false })) : null;
      return { sheet: sh, count: a.total, sets: a.sets, util: a.util, dense: d ? { count: d.total, sets: d.sets } : null, ifBorder: b.total, extra: b.total - a.total, perArea: a.total / (sh.L * sh.W) * 1e4, result: a };
    }).sort((p, q) => q.count - p.count || q.perArea - p.perArea);
  }

  /** 訂單怎麼下板最省料。
   *  opts：[{name, cap（一片放幾個／幾套）, area（一片面積）, price（一片單價，可不填）, stock（庫存幾片，不填＝不限）}]
   *  need：至少要幾個；o：{max（最多幾個，範圍上限，可不填）, sort：'cost'（最省錢／省料）|'extra'（多出最少）|'sheets'（片數最少）, n}
   *  每種板材幾片（最多混 3 種）、加起來 ≥ need、不超過庫存。在範圍內的排前面。 */
  function planOrder(opts, need, o) {
    if (typeof o === 'number') o = { n: o };
    o = o || {}; need = Math.max(1, Math.floor(need)); const n = o.n || 8, maxN = o.max > need ? Math.floor(o.max) : need;
    const T = opts.map((x, i) => Object.assign({ i }, x)).filter(x => x.cap > 0);
    if (!T.length) return [];
    const priced = T.every(t => t.price > 0);
    const stock = t => !(+t.stock > 0) || !isFinite(t.stock) ? Infinity : Math.floor(t.stock);    // 庫存 0／空白＝不限
    const plans = new Map();
    const add = cnt => {
      if (cnt.some((k, j) => k > stock(T[j]))) return;
      const key = cnt.join(','); if (plans.has(key)) return;
      let cap = 0, area = 0, sheets = 0, cost = 0;
      cnt.forEach((k, j) => { cap += k * T[j].cap; area += k * T[j].area; sheets += k; cost += k * (T[j].price || 0) });
      if (cap < need || !sheets) return;
      plans.set(key, { use: cnt.map((k, j) => ({ name: T[j].name, i: T[j].i, k, cap: T[j].cap })).filter(x => x.k), cap, extra: cap - need, area, sheets, cost: priced ? cost : null, inRange: cap <= maxN, eff: Math.round(need / cap * 1000) / 10 });
    };
    const max = T.map(t => Math.min(Math.ceil(need / t.cap), stock(t)));
    const z = () => T.map(() => 0);
    for (let a = 0; a < T.length; a++) {
      const c = z(); c[a] = Math.ceil(need / T[a].cap); add(c);
      for (let b = a + 1; b < T.length; b++) for (let ka = 0; ka <= max[a]; ka++) {
        const rest = need - ka * T[a].cap; const c2 = z(); c2[a] = ka; c2[b] = Math.max(0, Math.ceil(rest / T[b].cap)); add(c2);
        for (let d = b + 1; d < T.length; d++) for (let kb = 1; kb <= max[b] && ka * T[a].cap + kb * T[b].cap < need; kb++) {
          const c3 = z(); c3[a] = ka; c3[b] = kb; c3[d] = Math.ceil((need - ka * T[a].cap - kb * T[b].cap) / T[d].cap); add(c3);
        }
      }
    }
    const key = p => o.sort === 'extra' ? [p.extra, priced ? p.cost : p.area, p.sheets] : o.sort === 'sheets' ? [p.sheets, priced ? p.cost : p.area, p.extra] : [priced ? p.cost : p.area, p.sheets, p.use.length, p.extra];
    const cmp = (p, q) => { if (p.inRange !== q.inRange) return p.inRange ? -1 : 1; const a = key(p), b = key(q); for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return p.use.length - q.use.length };
    const all = [...plans.values()].sort(cmp);
    const out = all.slice(0, n);
    for (const t of T) { const one = all.find(p => p.use.length === 1 && p.use[0].i === t.i); if (one && !out.includes(one)) out.push(one) }
    return out;
  }

  /** 檢查：轉好、放好之後，任兩個零件的外框距離 ≥ 間距（回傳最小距離） */
  function verify(parts, placements, spacing) {
    const byId = Object.fromEntries(parts.map(p => [p.id, p]));
    const shapes = placements.map(pl => {
      const p = byId[pl.id]; const P = rotPts(p.outer, pl.angle + pl.rot); const [bx0, by0] = bboxOf(P);
      const Q = P.map(([x, y]) => [x - bx0 + pl.x, y - by0 + pl.y]); return { Q, bb: bboxOf(Q) };
    });
    let minD = Infinity, overlap = 0;
    const segD = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1]; const L2 = dx * dx + dy * dy; let t = L2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) };
    const inside = (p, Q) => { let c = false; for (let i = 0; i < Q.length; i++) { const a = Q[i], b = Q[(i + 1) % Q.length]; if ((a[1] > p[1]) !== (b[1] > p[1]) && a[0] + (p[1] - a[1]) * (b[0] - a[0]) / (b[1] - a[1]) > p[0]) c = !c } return c };
    for (let i = 0; i < shapes.length; i++) for (let j = i + 1; j < shapes.length; j++) {
      const A = shapes[i], B = shapes[j];
      if (A.bb[0] > B.bb[2] + spacing || B.bb[0] > A.bb[2] + spacing || A.bb[1] > B.bb[3] + spacing || B.bb[1] > A.bb[3] + spacing) continue;
      for (const p of A.Q) { if (inside(p, B.Q)) overlap++; for (let k = 0; k < B.Q.length; k++) minD = Math.min(minD, segD(p, B.Q[k], B.Q[(k + 1) % B.Q.length])) }
      for (const p of B.Q) { if (inside(p, A.Q)) overlap++; for (let k = 0; k < A.Q.length; k++) minD = Math.min(minD, segD(p, A.Q[k], A.Q[(k + 1) % A.Q.length])) }
    }
    return { minDist: minD, overlap, shapes };
  }

  const api = { nest, compare, planOrder, rotsOf, verify, autoSquare, rasterize, rotPts, bboxOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Nest = api;
})(this);
