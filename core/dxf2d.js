/* PlateNest：DXF → 2D 零件（純 JavaScript）
 *
 * 工程圖的 DXF 通常有：零件外形、孔、尺寸標注、文字、圖框、標題欄、中心線、好幾個視圖、Logo（雷雕／印刷）。
 * 這裡只留「要加工的形狀」：
 *   1. 丟掉標注類：DIMENSION、TEXT、MTEXT、LEADER、MULTILEADER、HATCH、TOLERANCE、ATTRIB…
 *   2. 丟掉中心線／虛線（線型 CENTER、DASHED、HIDDEN…）
 *   3. 圖層名稱像標注、圖框、文字、Logo 的（DIM、TEXT、FRAME、BORDER、TITLE、LOGO、MARK、雷雕、印刷、標注、圖框…）先預設不勾，使用者可以改
 *   4. 剩下的線、弧、圓、多段線、樣條、橢圓 → 頭尾相接成封閉迴圈（容差 0.01 mm）
 *   5. 圖框：包住全部、四個邊的大長方形 → 丟掉
 *   6. 依「誰包住誰」分組：每一組＝一個外框＋裡面的孔／槽（一個視圖或一個零件）；Logo 這種在零件裡面、很多小封閉圖形的，
 *      可以用「最小特徵」過濾（比刀還小的不能加工），或在畫面上點掉
 * 回傳：{parts:[{name, loops, outer, bbox, small:[被濾掉的小圖形數]}], layers:[{name, count, keep}], dropped:{種類: 數量}, open: 沒接起來的線段數}
 */
(function (root) {
  'use strict';
  const DROP_TYPES = new Set(['DIMENSION', 'TEXT', 'MTEXT', 'LEADER', 'MULTILEADER', 'MLEADER', 'HATCH', 'TOLERANCE', 'ATTRIB', 'ATTDEF', 'POINT', 'SOLID', 'WIPEOUT', 'IMAGE', 'VIEWPORT', 'XLINE', 'RAY', 'ACAD_TABLE', 'TABLE', '3DFACE', 'REGION']);
  const DROP_LTYPE = /CENTER|DASH|HIDDEN|PHANTOM|DOT|DIVIDE|BORDER/i;
  const DROP_LAYER = /DIM|標注|尺寸|TEXT|文字|NOTE|FRAME|BORDER|TITLE|圖框|標題|LOGO|MARK|雷雕|印刷|ENGRAV|ETCH|CENTER|中心|HATCH|DEFPOINTS/i;

  function readPairs(text) {
    const L = text.split(/\r?\n/); const P = [];
    for (let i = 0; i + 1 < L.length; i += 2) P.push([parseInt(L[i].trim(), 10), L[i + 1].replace(/\s+$/, '')]);
    return P;
  }

  /** 讀 ENTITIES（還有 BLOCKS 給 INSERT 用） */
  function parse(text) {
    const P = readPairs(text); const ents = []; const blocks = {};
    let sec = null, cur = null, blk = null;
    const push = () => { if (cur) { (blk ? blk.ents : (sec === 'ENTITIES' ? ents : null))?.push(cur); cur = null } };
    for (let i = 0; i < P.length; i++) {
      const [c, v] = P[i];
      if (c === 0) {
        push();
        if (v === 'SECTION') { sec = (P[i + 1] || [])[1]; continue }
        if (v === 'ENDSEC') { sec = null; continue }
        if (sec === 'BLOCKS') { if (v === 'BLOCK') { blk = { name: '', ents: [], base: [0, 0] }; cur = null; blk._hdr = true; continue } if (v === 'ENDBLK') { if (blk) blocks[blk.name] = blk; blk = null; continue } }
        if (sec === 'ENTITIES' || (sec === 'BLOCKS' && blk)) { if (blk) blk._hdr = false; cur = { type: v, g: [] } }
        continue;
      }
      if (blk && blk._hdr) { if (c === 2) blk.name = v; if (c === 10) blk.base[0] = +v; if (c === 20) blk.base[1] = +v; continue }
      if (cur) cur.g.push([c, v]);
    }
    push();
    return { ents, blocks };
  }

  const g1 = (e, c, d) => { const x = e.g.find(q => q[0] === c); return x ? x[1] : d };
  const gn = (e, c, d) => { const x = g1(e, c, null); return x == null ? d : parseFloat(x) };

  function arcPts(cx, cy, r, a0, a1, tol) {
    while (a1 <= a0) a1 += 360;
    const step = 2 * Math.acos(Math.max(-1, 1 - tol / Math.max(r, 1e-6))) * 180 / Math.PI || 5;
    const n = Math.max(2, Math.ceil((a1 - a0) / step)); const o = [];
    for (let i = 0; i <= n; i++) { const t = (a0 + (a1 - a0) * i / n) * Math.PI / 180; o.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]) }
    return o;
  }
  function bulgePts(a, b, bulge, tol) {
    if (!bulge) return [a, b];
    const th = 4 * Math.atan(bulge); const d = Math.hypot(b[0] - a[0], b[1] - a[1]); const r = d / (2 * Math.sin(Math.abs(th) / 2));
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; const h = Math.sqrt(Math.max(0, r * r - d * d / 4));
    const ux = (b[0] - a[0]) / d, uy = (b[1] - a[1]) / d; const s = (bulge > 0) === (Math.abs(th) < Math.PI) ? 1 : -1;
    const cx = mx - uy * h * s, cy = my + ux * h * s;
    let a0 = Math.atan2(a[1] - cy, a[0] - cx) * 180 / Math.PI, a1 = Math.atan2(b[1] - cy, b[0] - cx) * 180 / Math.PI;
    const pts = bulge > 0 ? arcPts(cx, cy, r, a0, a1, tol) : arcPts(cx, cy, r, a1, a0, tol).reverse();
    pts[0] = a; pts[pts.length - 1] = b; return pts;
  }
  function splinePts(e, tol) {
    const deg = gn(e, 71, 3); const K = e.g.filter(q => q[0] === 40).map(q => +q[1]);
    const xs = e.g.filter(q => q[0] === 10).map(q => +q[1]), ys = e.g.filter(q => q[0] === 20).map(q => +q[1]);
    const W = e.g.filter(q => q[0] === 41).map(q => +q[1]);
    const P = xs.map((x, i) => [x, ys[i]]);
    if (!K.length || P.length <= deg) { const fx = e.g.filter(q => q[0] === 11).map(q => +q[1]), fy = e.g.filter(q => q[0] === 21).map(q => +q[1]); return fx.length ? fx.map((x, i) => [x, fy[i]]) : P }
    const n = Math.max(64, P.length * 10), t0 = K[deg], t1 = K[K.length - deg - 1], out = [];
    for (let s = 0; s <= n; s++) {
      const t = Math.min(t0 + (t1 - t0) * s / n, t1 - 1e-12 * (t1 - t0)); let span = deg; while (span < P.length - 1 && t >= K[span + 1]) span++;
      const d = []; for (let j = 0; j <= deg; j++) { const p = P[span - deg + j], w = W.length ? W[span - deg + j] : 1; d.push([p[0] * w, p[1] * w, w]) }
      for (let r = 1; r <= deg; r++) for (let j = deg; j >= r; j--) { const i = span - deg + j, den = K[i + deg + 1 - r] - K[i], a = den ? (t - K[i]) / den : 0; d[j] = d[j].map((v, q) => (1 - a) * d[j - 1][q] + a * v) }
      out.push([d[deg][0] / d[deg][2], d[deg][1] / d[deg][2]]);
    }
    return out;
  }

  /** 一個圖元 → 點列（開的或閉的）。M：INSERT 的變換 */
  function toPolys(e, tol, blocks, M, depth, out, stat) {
    const T = ([x, y]) => [M[0] * x + M[1] * y + M[4], M[2] * x + M[3] * y + M[5]];
    const sc = Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2])) || 1;
    const t = e.type;
    if (t === 'LINE') out.push({ pts: [[gn(e, 10, 0), gn(e, 20, 0)], [gn(e, 11, 0), gn(e, 21, 0)]].map(T), closed: false, e });
    else if (t === 'CIRCLE') { const p = arcPts(gn(e, 10, 0), gn(e, 20, 0), gn(e, 40, 0), 0, 360, tol / sc); p.pop(); out.push({ pts: p.map(T), closed: true, e }) }
    else if (t === 'ARC') out.push({ pts: arcPts(gn(e, 10, 0), gn(e, 20, 0), gn(e, 40, 0), gn(e, 50, 0), gn(e, 51, 360), tol / sc).map(T), closed: false, e });
    else if (t === 'LWPOLYLINE') {
      const V = []; let cur = null;
      for (const [c, v] of e.g) { if (c === 10) { cur = [+v, 0, 0]; V.push(cur) } else if (c === 20 && cur) cur[1] = +v; else if (c === 42 && cur) cur[2] = +v }
      const closed = (gn(e, 70, 0) & 1) === 1; const pts = [];
      for (let i = 0; i < V.length - (closed ? 0 : 1); i++) { const a = V[i], b = V[(i + 1) % V.length]; const seg = bulgePts([a[0], a[1]], [b[0], b[1]], a[2], tol / sc); if (pts.length) seg.shift(); pts.push(...seg) }
      if (closed && pts.length > 1) pts.pop();
      if (pts.length > 1) out.push({ pts: pts.map(T), closed, e });
    } else if (t === 'SPLINE') { const p = splinePts(e, tol / sc); const closed = (gn(e, 70, 0) & 1) === 1; if (closed && p.length > 2) p.pop(); out.push({ pts: p.map(T), closed, e }) }
    else if (t === 'ELLIPSE') {
      const cx = gn(e, 10, 0), cy = gn(e, 20, 0), mx = gn(e, 11, 1), my = gn(e, 21, 0), ra = gn(e, 40, 1); let a0 = gn(e, 41, 0), a1 = gn(e, 42, 2 * Math.PI);
      while (a1 <= a0) a1 += 2 * Math.PI; const A = Math.hypot(mx, my), B = A * ra, rot = Math.atan2(my, mx); const n = Math.max(24, Math.ceil((a1 - a0) / (2 * Math.acos(Math.max(-1, 1 - tol / A)))));
      const p = []; for (let i = 0; i <= n; i++) { const s = a0 + (a1 - a0) * i / n; const x = A * Math.cos(s), y = B * Math.sin(s); p.push([cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]) }
      const closed = Math.abs(a1 - a0 - 2 * Math.PI) < 1e-6; if (closed) p.pop(); out.push({ pts: p.map(T), closed, e });
    } else if (t === 'INSERT' && depth < 6) {
      const b = blocks[g1(e, 2, '')]; if (!b) return;
      const ang = gn(e, 50, 0) * Math.PI / 180, sx = gn(e, 41, 1), sy = gn(e, 42, 1), ix = gn(e, 10, 0), iy = gn(e, 20, 0);
      const c = Math.cos(ang), s = Math.sin(ang);
      const L = [c * sx, -s * sy, s * sx, c * sy, 0, 0]; L[4] = ix - (L[0] * b.base[0] + L[1] * b.base[1]); L[5] = iy - (L[2] * b.base[0] + L[3] * b.base[1]);
      const N = [M[0] * L[0] + M[1] * L[2], M[0] * L[1] + M[1] * L[3], M[2] * L[0] + M[3] * L[2], M[2] * L[1] + M[3] * L[3], M[0] * L[4] + M[1] * L[5] + M[4], M[2] * L[4] + M[3] * L[5] + M[5]];
      for (const be of b.ents) { if (DROP_TYPES.has(be.type)) { stat[be.type] = (stat[be.type] || 0) + 1; continue } const lay = g1(be, 8, '0'); const L2 = lay === '0' ? g1(e, 8, '0') : lay; be._layer = L2; toPolys(be, tol, blocks, N, depth + 1, out, stat) }
    } else if (t === 'POLYLINE') { /* 舊式多段線：VERTEX 在後面的圖元裡（parse 時已併進 g），簡化：不處理 3D 網格 */ }
  }

  /** 開的線段頭尾接起來 */
  function chain(open, tol) {
    const loops = [], left = open.slice(); let bad = 0;
    const key = p => Math.round(p[0] / tol) + ',' + Math.round(p[1] / tol);
    while (left.length) {
      let cur = left.pop().pts.slice(); let grown = true;
      while (grown) {
        grown = false;
        const end = cur[cur.length - 1], beg = cur[0];
        if (cur.length > 2 && Math.hypot(end[0] - beg[0], end[1] - beg[1]) <= tol) break;
        for (let i = 0; i < left.length; i++) {
          const q = left[i].pts; const a = q[0], b = q[q.length - 1];
          if (Math.hypot(a[0] - end[0], a[1] - end[1]) <= tol) { cur = cur.concat(q.slice(1)); left.splice(i, 1); grown = true; break }
          if (Math.hypot(b[0] - end[0], b[1] - end[1]) <= tol) { cur = cur.concat(q.slice(0, -1).reverse()); left.splice(i, 1); grown = true; break }
        }
      }
      const end = cur[cur.length - 1], beg = cur[0];
      if (cur.length > 2 && Math.hypot(end[0] - beg[0], end[1] - beg[1]) <= tol) { cur.pop(); loops.push(cur) } else bad++;
    }
    return { loops, bad };
  }

  const area2 = pts => { let s = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a[0] * b[1] - b[0] * a[1] } return s / 2 };
  const bbox = pts => { let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18; for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) } return [x0, y0, x1, y1] };
  const inside = (p, Q) => { let c = false; for (let i = 0; i < Q.length; i++) { const a = Q[i], b = Q[(i + 1) % Q.length]; if ((a[1] > p[1]) !== (b[1] > p[1]) && a[0] + (p[1] - a[1]) * (b[0] - a[0]) / (b[1] - a[1]) > p[0]) c = !c } return c };

  /**
   * text：DXF 內容。opt：{tol 弧切小段誤差（0.02）, join 接線容差（0.01）, layers: {圖層: true/false}（沒給就用預設規則）,
   *                    minFeature 比這個小的內部圖形當 Logo／字丟掉（預設 0＝不丟）, scale 比例（預設 1；工程圖畫 1:2 就填 2）, unitScale}
   */
  function loadDxf(text, baseName, opt) {
    opt = opt || {}; const tol = opt.tol || 0.02, join = opt.join || 0.01, sc = opt.scale || 1;
    const { ents, blocks } = parse(text);
    // 單位（$INSUNITS：1 inch、4 mm、5 cm、6 m）
    const mu = /\$INSUNITS\s*\r?\n\s*70\s*\r?\n\s*(\d+)/.exec(text); const unit = mu ? ({ 1: 25.4, 4: 1, 5: 10, 6: 1000 }[+mu[1]] || 1) : 1;
    const stat = {}; const layers = {};
    const polys = [];
    for (const e of ents) {
      if (DROP_TYPES.has(e.type)) { stat[e.type] = (stat[e.type] || 0) + 1; continue }
      const lay = g1(e, 8, '0'); const lt = g1(e, 6, '');
      layers[lay] = layers[lay] || { name: lay, count: 0, keep: !DROP_LAYER.test(lay) }; layers[lay].count++;
      if (lt && DROP_LTYPE.test(lt)) { stat['中心線／虛線'] = (stat['中心線／虛線'] || 0) + 1; continue }
      const keep = opt.layers && lay in opt.layers ? opt.layers[lay] : layers[lay].keep;
      if (!keep) { stat['不要的圖層'] = (stat['不要的圖層'] || 0) + 1; continue }
      toPolys(e, tol, blocks, [unit * sc, 0, 0, unit * sc, 0, 0], 0, polys, stat);
    }
    const closed = polys.filter(p => p.closed).map(p => p.pts);
    const ch = chain(polys.filter(p => !p.closed), join * unit * sc);
    let loops = closed.concat(ch.loops).filter(l => l.length >= 3 && Math.abs(area2(l)) > 1e-6);
    // 圖框：最大的、是長方形、包住其他全部 → 丟掉（常有內外兩層框，例如 A4 297×210 外框＋裡面一圈）
    const isRect = l => { const b = bbox(l); return Math.abs(Math.abs(area2(l)) - (b[2] - b[0]) * (b[3] - b[1])) < 2e-3 * (b[2] - b[0]) * (b[3] - b[1]) };
    const PAPER = [[297, 210], [420, 297], [594, 420], [841, 594], [1189, 841], [279.4, 215.9], [431.8, 279.4], [210, 148]];
    const paper = b => { const w = Math.max(b[2] - b[0], b[3] - b[1]), h = Math.min(b[2] - b[0], b[3] - b[1]); return PAPER.some(([pw, ph]) => [1, 2, 5, 10].some(k => Math.abs(w - pw * k) < pw * k * 0.04 && Math.abs(h - ph * k) < ph * k * 0.04)) };
    const frames = [], framePolys = [];
    for (let k = 0; k < 4 && loops.length > 1; k++) {
      loops.sort((a, b) => Math.abs(area2(b)) - Math.abs(area2(a)));
      const big = loops[0], A = Math.abs(area2(big)), bb = bbox(big);
      // 圖框不一定是方的（框線跟標題欄的線接在一起，變成有缺角的外形）：只要它的範圍＝整張圖的範圍、而且是紙張大小，也算圖框
      let G = [1e18, 1e18, -1e18, -1e18]; for (const l of loops) { const b = bbox(l); G = [Math.min(G[0], b[0]), Math.min(G[1], b[1]), Math.max(G[2], b[2]), Math.max(G[3], b[3])] }
      const whole = Math.abs(bb[0] - G[0]) + Math.abs(bb[1] - G[1]) + Math.abs(bb[2] - G[2]) + Math.abs(bb[3] - G[3]) < 0.03 * Math.max(G[2] - G[0], G[3] - G[1]);
      if (!isRect(big) && !(whole && paper(bb) && loops.length > 2)) break;
      const inF = isRect(big) ? (l => inside(l[0], big)) : (l => { const b = bbox(l); return b[0] >= bb[0] - 1e-6 && b[1] >= bb[1] - 1e-6 && b[2] <= bb[2] + 1e-6 && b[3] <= bb[3] + 1e-6 });   // 缺角的框：用範圍判斷
      const ins = loops.slice(1).filter(inF).length;
      if (ins < Math.max(1, (loops.length - 1) * 0.8)) break;          // 大部分圖形都在框裡（框外有零星東西也算）
      if (ins < loops.length - 1) { const n0 = loops.length; loops = [big].concat(loops.slice(1).filter(inF)); stat['圖框外的東西'] = (stat['圖框外的東西'] || 0) + n0 - loops.length }
      const rest = loops.slice(1).filter(l => !(isRect(l) && Math.abs(area2(l)) > A * 0.5));      // 裡面那一圈框不算進「填滿多少」
      const fill = rest.reduce((a, l) => a + Math.abs(area2(l)), 0) / A;
      const nextFrame = loops.length > 1 && isRect(loops[1]) && Math.abs(area2(loops[1])) > A * 0.5;
      if (paper(bb) || nextFrame || (loops.length > 2 && fill < 0.5)) { frames.push(bb); if (!isRect(big)) framePolys.push(big); loops.shift(); stat['圖框'] = (stat['圖框'] || 0) + 1 } else break;
    }
    // 標題欄、表格：貼著圖框邊的長方形格子 → 丟掉
    if (frames.length) {
      const fb = frames[frames.length - 1], fw = fb[2] - fb[0], fh = fb[3] - fb[1], eps = Math.max(fw, fh) * 0.01;
      // 貼著圖框（方框的四邊，或缺角圖框的任何一條邊）的 → 標題欄、表格
      const segD = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) };
      const nearPoly = l => framePolys.some(F => l.some(p => F.some((a, i) => segD(p, a, F[(i + 1) % F.length]) < eps * 0.5)));
      const touch = (b, l) => Math.abs(b[0] - fb[0]) < eps || Math.abs(b[2] - fb[2]) < eps || Math.abs(b[1] - fb[1]) < eps || Math.abs(b[3] - fb[3]) < eps || (l && framePolys.length && nearPoly(l));
      const before = loops.length, gone = new Set(), R = loops.map((l, i) => isRect(l) ? { i, b: bbox(l) } : null).filter(Boolean);
      const adj = (p, q) => { const ox = Math.min(p[2], q[2]) - Math.max(p[0], q[0]) > -eps, oy = Math.min(p[3], q[3]) - Math.max(p[1], q[1]) > -eps; return ox && oy };   // 相鄰或重疊的格子
      loops.forEach((l, i) => { if (touch(bbox(l), l)) gone.add(i) });      // 貼著圖框邊的（標題欄、表格，不一定是方的）
      R.forEach(r => { if (gone.has(r.i)) r.t = 1 });
      for (let grow = true; grow;) { grow = false; for (const r of R) if (!gone.has(r.i) && R.some(q => gone.has(q.i) && adj(r.b, q.b))) { gone.add(r.i); grow = true } }   // 跟標題欄連在一起的格子也算
      loops = loops.filter((l, i) => !gone.has(i));
      if (loops.length < before) stat['標題欄'] = (stat['標題欄'] || 0) + before - loops.length;
    }
    // 分組：外框＝沒有被別人包住的；孔＝被包一層的；被包兩層的（孔裡的島）另外當零件
    const info = loops.map(l => ({ l, a: Math.abs(area2(l)), bb: bbox(l) }));
    info.sort((p, q) => q.a - p.a);
    const parent = info.map(() => -1);
    for (let i = 0; i < info.length; i++) for (let j = i - 1; j >= 0; j--) { if (info[j].a > info[i].a && inside(info[i].l[0], info[j].l)) { parent[i] = j; break } }
    const depth = i => { let d = 0, k = parent[i]; while (k >= 0) { d++; k = parent[k] } return d };
    const parts = [];
    const under = (k, i) => { for (let q = parent[k]; q >= 0; q = parent[q]) if (q === i) return true; return false };
    info.forEach((it, i) => {
      if (depth(i) !== 0) return;      // 只有最外面的當零件；裡面的孔、槽、孔裡的圖案全部留在這個零件裡（排版只看外框）
      const holes = info.map((q, k) => k).filter(k => under(k, i));
      const mf = opt.minFeature || 0; let small = 0;
      const keepHoles = holes.filter(k => { const b = info[k].bb; const ok = Math.min(b[2] - b[0], b[3] - b[1]) >= mf; if (!ok) small++; return ok });
      parts.push({ name: '', loops: [it.l].concat(keepHoles.map(k => info[k].l)), outer: 0, bbox: it.bb, small, area: it.a, idx: i });
    });
    // 保險：如果外面那個其實是沒認出來的圖框，框裡面「自己還有孔」的形狀也要能選 → 也列成候選（nested）
    info.forEach((it, i) => {
      if (depth(i) !== 1) return;
      const kids = info.map((q, k) => k).filter(k => under(k, i)); if (!kids.length) return;
      let host = parent[i]; if (it.a < info[host].a * 0.03) return;      // 太小的（孔裡的同心圓）不算
      parts.push({ name: '', loops: [it.l].concat(kids.map(k => info[k].l)), outer: 0, bbox: it.bb, small: 0, area: it.a, nested: parent[i] });
    });
    // 視圖判斷：等角視圖（很多 30°／150° 的邊）、側視圖（很扁、沒有孔）→ 不是要排的外形；有孔、面積大的是正視圖
    for (const p of parts) {
      const L = p.loops[0]; let iso = 0, tot = 0;
      for (let i = 0; i < L.length; i++) { const a = L[i], b = L[(i + 1) % L.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!d) continue; tot += d;
        const ang = ((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI) + 360) % 180; if (Math.abs(ang - 30) < 3 || Math.abs(ang - 150) < 3) iso += d }
      const w = p.bbox[2] - p.bbox[0], h = p.bbox[3] - p.bbox[1], holes = p.loops.length - 1;
      p.view = tot && iso / tot > 0.35 ? 'iso' : (Math.min(w, h) / Math.max(w, h) < 0.12 && holes === 0) ? 'side' : 'main';
      p.score = p.area * (p.view === 'main' ? 1 : 0.01) * (1 + Math.min(holes, 10) * 0.05);
    }
    // 外面那個如果「大到像整張圖／紙張大小」又包著有孔的形狀 → 它多半是圖框，讓裡面的形狀排前面
    let G = [1e18, 1e18, -1e18, -1e18]; for (const p of parts) G = [Math.min(G[0], p.bbox[0]), Math.min(G[1], p.bbox[1]), Math.max(G[2], p.bbox[2]), Math.max(G[3], p.bbox[3])];
    for (const p of parts) if (p.nested == null && parts.some(q => q.nested === p.idx)) {
      const b = p.bbox, whole = Math.abs(b[0] - G[0]) + Math.abs(b[1] - G[1]) + Math.abs(b[2] - G[2]) + Math.abs(b[3] - G[3]) < 0.03 * Math.max(G[2] - G[0], G[3] - G[1]);
      if (paper(b) || whole) { p.score *= 1e-4; p.view = 'frame' } }
    for (const p of parts) if (p.nested != null) { const host = parts.find(q => q.idx === p.nested); if (!host || host.view !== 'frame') p.score *= 0.05 }   // 外面不是圖框時，裡面的形狀只是備選
    parts.sort((a, b) => b.score - a.score);
    // 太小的（箭頭、記號、字）不要當零件
    if (parts.length > 1) { const top = parts[0].area, n0 = parts.length; for (let i = parts.length - 1; i > 0; i--) if (parts[i].area < top * 0.005 && (parts[i].loops.length === 1 || frames.length)) parts.splice(i, 1); /* 工程圖（有圖框）裡的小符號就算有洞也不要 */ if (parts.length < n0) stat['太小的圖形'] = n0 - parts.length }
    parts.forEach((p, i) => p.name = parts.length === 1 ? baseName : `${baseName}-${i + 1}`);
    return { parts, layers: Object.values(layers), dropped: stat, open: ch.bad, unit };
  }

  const api = { loadDxf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Dxf2D = api;
})(this);
