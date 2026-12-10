'use strict';
/* PlateNest 畫面：電腦（Windows EXE 裡的視窗）、手機 App（之後）用同一份 */
const VERSION = '0.0.40';
const WEB = !!window.PN_WEB;      // 網頁版（GitHub Pages）：只有排版這一頁，在自己的瀏覽器算，不存訂單；最下面直接下載 PDF／DXF
const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { const x = parseFloat(String(v).replace(',', '.')); return isFinite(x) ? x : NaN };
const LS = { get(k, d) { if (window.PN_WEB && !['sheets', 'tool', 'sp'].includes(k)) return d; try { const v = localStorage.getItem('pn_' + k); return v == null ? d : JSON.parse(v) } catch (e) { return d } }, set(k, v) { if (window.PN_WEB && !['sheets', 'tool', 'sp'].includes(k)) return; try { localStorage.setItem('pn_' + k, JSON.stringify(v)) } catch (e) { } if (window.PNSync) PNSync(k, v) } };
const L = (m, lvl) => window.LOGX && LOGX.add(m, lvl);
const COLORS = ['#43d9ff', '#f0ad4e', '#45d483', '#ff6b9a', '#b18cff', '#ffd84d', '#4dd0c8', '#ff8a4d'];
const S = {
  parts: [], files: {}, mode: 'qty',       // 只有「每個零件指定數量」（使用者把其他算法都拿掉了）
  fillRest: LS.get('fillRest', true),
  tgtMin: LS.get('tgtMin', ''), tgtMax: LS.get('tgtMax', ''), sortBy: LS.get('sortBy', 'cost'),
  sheets: LS.get('sheets', WEB ? [{ name: '500×400', L: 500, W: 400, border: 5 }, { name: '400×300', L: 400, W: 300, border: 5 }, { name: '300×200', L: 300, W: 200, border: 5 }]
    : [{ name: '電木 300×80', L: 300, W: 80, border: 3 }, { name: '碳纖 300×200', L: 300, W: 200, border: 5 }, { name: '碳纖 400×300', L: 400, W: 300, border: 5 }]),
  cur: LS.get('cur', 0), tool: LS.get('tool', 1.49), sp: LS.get('sp', 3), res: LS.get('res', 0.5), pairs: LS.get('pairs', true), neatLvl: LS.get('neatLvl', LS.get('neat', false) ? 1 : 0), ban: LS.get('ban', {}), result: null, compare: null,
};
$('#ver').textContent = VERSION;
const save = () => { for (const k of ['mode', 'fillRest', 'sheets', 'cur', 'tool', 'sp', 'res', 'pairs', 'tgtMin', 'tgtMax', 'sortBy', 'neat', 'ban']) LS.set(k, S[k]) };
S.sheets.forEach(s => { if (s.on === undefined) s.on = true; if (s.price === undefined) s.price = ''; if (s.stock === undefined) s.stock = '' });

/* ------------------------------------------------------------ 數字欄：▲▼ 按鈕＋滑鼠滾輪（滾一格 ±step） */
function spinify(root) {
  $$('input[data-spin]', root || document).forEach(inp => {
    if (inp.parentElement.classList.contains('spin')) return;
    const step = parseFloat(inp.dataset.spin) || 1, min = inp.dataset.min != null ? parseFloat(inp.dataset.min) : -Infinity;
    const w = document.createElement('span'); w.className = 'spin'; inp.before(w); w.appendChild(inp);
    const sb = document.createElement('span'); sb.className = 'sb'; sb.innerHTML = '<button type="button" tabindex="-1">▲</button><button type="button" tabindex="-1">▼</button>'; w.appendChild(sb);
    const bump = d => {
      if (inp.disabled) return;
      const v = num(inp.value); const nv = Math.max(min, Math.round(((isFinite(v) ? v : 0) + d * step) * 1000) / 1000);
      inp.value = nv; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true }));
    };
    sb.children[0].onclick = () => bump(1); sb.children[1].onclick = () => bump(-1);
    w.addEventListener('wheel', e => { if (inp.disabled) return; e.preventDefault(); bump(e.deltaY < 0 ? 1 : -1) }, { passive: false });
  });
}

/* ------------------------------------------------------------ 讀檔 */
const drop = $('#drop'), fi = $('#fi');
drop.onclick = () => fi.click(); fi.onchange = () => { load([...fi.files]); fi.value = '' };
if (/Android|iPhone|iPad/i.test(navigator.userAgent)) fi.removeAttribute('accept');   // 手機：.step 常被檔案選擇器變灰，改成全部檔案
drop.ondragover = e => { e.preventDefault(); drop.classList.add('hot') }; drop.ondragleave = () => drop.classList.remove('hot');
drop.ondrop = e => { e.preventDefault(); drop.classList.remove('hot'); load([...e.dataTransfer.files]) };
function readLatin1(file) { return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsText(file, 'ISO-8859-1') }) }
let uid = 0;
async function load(files) {
  const bad = [];
  for (const f of files) {
    const ext = f.name.split('.').pop().toLowerCase(), base = f.name.replace(/\.[^.]+$/, '');
    L(`讀檔：${f.name}（${(f.size / 1024).toFixed(0)} KB）`); busy(`讀 ${f.name}…`);
    if (window.LOGX) await LOGX.flush();                       // 先把 LOG 存到電腦，萬一卡住也知道卡在哪個檔
    await new Promise(r => setTimeout(r, 30));
    // 防呆：不是 STEP／DXF、太大、內容不對 → 跳過，不要讓整個畫面掛掉
    if (!['dxf', 'step', 'stp'].includes(ext)) { L(`跳過 ${f.name}：不是 STEP／DXF`, 'err'); bad.push(`${f.name}（不是 STEP／DXF 檔）`); continue }
    if (f.size > 60 * 1024 * 1024) { L(`跳過 ${f.name}：太大`, 'err'); bad.push(`${f.name}（檔案太大，超過 60 MB）`); continue }
    const text = await readLatin1(f); const fid = 'f' + (++uid); const t0 = performance.now(); const n0 = S.parts.length;
    if (ext === 'dxf' ? !/\bSECTION\b/.test(text.slice(0, 200000)) : !/ISO-10303-21/.test(text.slice(0, 2000))) { L(`跳過 ${f.name}：內容不是 ${ext.toUpperCase()}`, 'err'); bad.push(`${f.name}（內容看起來不是 ${ext === 'dxf' ? 'DXF' : 'STEP'}，可能是壞掉或改了副檔名）`); continue }
    try {
      const kind = ext === 'dxf' ? 'dxf' : 'step', opt = kind === 'dxf' ? { minFeature: 0, scale: 1 } : {};
      const pr = await parseBg(kind, text, base, opt, 30000);
      if (kind === 'dxf') { S.files[fid] = { kind, text, base, opt }; addDxf(fid, pr) }
      else { S.files[fid] = { kind, text, base }; addStep(fid, null, pr) }
      for (const p of S.parts.slice(n0)) L(`  → ${p.name}：${p.loops.length} 個圖形（外框 ${p.loops[p.outer].length} 點）、${(p.bbox[2] - p.bbox[0]).toFixed(1)}×${(p.bbox[3] - p.bbox[1]).toFixed(1)} mm${p.thickness ? '、厚 ' + p.thickness : ''}${(p.warnings || []).length ? '；' + p.warnings.join('；') : ''}${(p.ask || []).length ? '；要確認：' + p.ask.join('；') : ''}`);
      L(`  讀好了（${Math.round(performance.now() - t0)} ms，${S.parts.length - n0} 個零件）`);
      // 讀出來的形狀不合理（沒有大小、超大、壞掉的數字）→ 不要
      const odd = S.parts.slice(n0).filter(p => { const w = p.bbox[2] - p.bbox[0], h = p.bbox[3] - p.bbox[1]; return !(w > 0.1 && h > 0.1 && w < 10000 && h < 10000) || p.loops.some(l => l.some(([x, y]) => !isFinite(x) || !isFinite(y))) });
      if (odd.length) { S.parts = S.parts.filter(p => !odd.includes(p)); bad.push(`${f.name}（有 ${odd.length} 個形狀大小不合理，沒加進來）`) }
    } catch (err) { L(`${f.name} 讀不懂：${err && err.stack || err}`, 'err'); S.parts.length = n0; delete S.files[fid]; bad.push(`${f.name}（讀不懂：${String(err && err.message || err).slice(0, 80)}）`) }
  }
  busy(); try { drawParts() } catch (e) { L('畫零件出錯：' + (e && e.stack || e), 'err') }
  if (bad.length) alert('這些檔案沒有加進來：\n' + bad.join('\n'));
}
/** 在背景讀檔；超過時間（怪檔案）就停掉、丟錯誤。背景開不起來就直接在畫面讀 */
function parseBg(kind, text, base, opt, ms) {
  return new Promise((ok, no) => {
    let w; try { w = new Worker('parse.js') } catch (e) { try { ok(kind === 'dxf' ? Dxf2D.loadDxf(text, base, opt) : Step2D.loadStep(text, base, opt)) } catch (err) { no(err) } return }
    const t = setTimeout(() => { w.terminate(); no(new Error(`讀了 ${ms / 1000} 秒還讀不完，可能是很怪或很複雜的檔`)) }, ms);
    w.onmessage = e => { clearTimeout(t); w.terminate(); e.data.ok ? ok(e.data.r) : no(new Error(e.data.message)) };
    w.onerror = e => { clearTimeout(t); w.terminate(); no(new Error(e.message || '讀檔出錯')) };
    w.postMessage({ kind, text, base, opt });
  });
}
function addStep(fid, orient, pre) {
  const F = S.files[fid]; const ps = pre || Step2D.loadStep(F.text, F.base, { orient: orient || {} });
  if (!ps.length) return alert(`${F.base}：找不到板件`);
  for (const p of ps) S.parts.push(mkPart(fid, p, { thickness: p.thickness, warnings: p.warnings, ask: p.ask, axes: p.axes, axis: p.axis, flipped: p.flipped, solid: p.solid }));
}
function addDxf(fid, pre) {
  const F = S.files[fid]; const r = pre || Dxf2D.loadDxf(F.text, F.base, F.opt);
  F.layers = r.layers; F.dropped = r.dropped; F.open = r.open;
  if (!r.parts.length) return alert(`${F.base}：沒找到封閉的外形（線沒有接起來？）`);
  // 工程圖常有好幾個視圖：最大的那個先勾，其他先不勾
  // 一個 DXF 只出一張零件卡：自動挑最像正視圖的輪廓；其他輪廓（側視圖、等角視圖…）點圖片可以換
  F.cands = r.parts.map(p => ({ loops: p.loops, outer: p.outer, bbox: p.bbox, view: p.view, small: p.small }));
  const c = F.cands[0]; S.parts.push(mkPart(fid, { name: F.base, loops: c.loops, outer: c.outer, bbox: c.bbox }, { small: c.small, cand: 0 }));
  if (F.cands.length > 1) { L(`${F.base}：找到 ${F.cands.length} 個輪廓，先用第 1 個（點圖片可以換）`); const np = S.parts[S.parts.length - 1]; setTimeout(() => outlineDlg(np), 300) }
}
/** 選輪廓：整張圖（已拿掉尺寸、圖框）畫出來，每個封閉區域可以點：點一下變藍＝要，再點一下取消。可以選好幾個（各變成一個零件） */
function outlineDlg(p) {
  const F = S.files[p.fid], C = F.cands || []; if (C.length < 2) return;
  const sel = new Set(S.parts.filter(q => q.fid === p.fid).map(q => q.cand || 0));
  let [x0, y0, x1, y1] = [1e18, 1e18, -1e18, -1e18]; for (const c of C) { x0 = Math.min(x0, c.bbox[0]); y0 = Math.min(y0, c.bbox[1]); x1 = Math.max(x1, c.bbox[2]); y1 = Math.max(y1, c.bbox[3]) }
  const m = Math.max(x1 - x0, y1 - y0) * 0.04, sw = Math.max(x1 - x0, y1 - y0) / 500;
  const path = c => c.loops.map(l => 'M' + l.map(([x, y]) => `${x.toFixed(2)},${(-y).toFixed(2)}`).join('L') + 'Z').join(' ');
  const md = document.createElement('div'); md.className = 'modal';
  md.innerHTML = `<div class="box" style="max-width:900px;width:96vw"><div class="row" style="justify-content:space-between"><h2 style="margin:0">選輪廓</h2><button class="sm" id="olX">✕</button></div>
   <p class="mut" style="font-size:12.5px;margin:6px 0">尺寸、圖框已經拿掉了。點要排版的區域（變藍＝要，再點一次取消），或用手指／滑鼠拉一個框把它框起來。裡面的孔、槽都會一起帶走，可以選好幾個。</p>
   <svg class="olSvg" viewBox="${x0 - m} ${-y1 - m} ${x1 - x0 + 2 * m} ${y1 - y0 + 2 * m}">${C.map((c, k) => [c, k]).sort((a, b) => (b[0].bbox[2] - b[0].bbox[0]) * (b[0].bbox[3] - b[0].bbox[1]) - (a[0].bbox[2] - a[0].bbox[0]) * (a[0].bbox[3] - a[0].bbox[1])).map(([c, k]) => `<path class="olReg" data-k="${k}" d="${path(c)}" fill-rule="evenodd" stroke-width="${sw}"><title>${(c.bbox[2] - c.bbox[0]).toFixed(1)} × ${(c.bbox[3] - c.bbox[1]).toFixed(1)}，${c.loops.length - 1} 個孔／槽</title></path>`).join('')}</svg>
   <div class="row" style="justify-content:space-between;margin-top:10px;gap:6px"><div class="row" style="gap:4px"><button class="sm" id="olIn" title="放大">＋</button><button class="sm" id="olOut" title="縮小">－</button><button class="sm" id="olFit" title="看全部">⟲</button><button class="sm tog" id="olPan" title="開著時拖曳＝移動畫面">✋ 移動</button></div><span class="mut" id="olInfo" style="flex:1;text-align:center"></span><button id="olOk" class="acc">確定</button></div>
   <p class="mut" style="font-size:11.5px;margin:4px 0 0">放大縮小：＋／－、滑鼠滾輪、兩隻手指捏；放大後在空白處拖＝移動畫面（或兩隻手指拖、或按「✋ 移動」）</p></div>`;
  document.body.append(md);
  const mark = () => { $$('.olReg', md).forEach(x => x.classList.toggle('on', sel.has(+x.dataset.k))); $('#olInfo', md).textContent = sel.size ? `選了 ${sel.size} 個：` + [...sel].map(k => { const b = C[k].bbox; return `${(b[2] - b[0]).toFixed(1)}×${(b[3] - b[1]).toFixed(1)}` }).join('、') : '還沒選' };
  mark();
  // 點一下＝切換；拉框＝框到（整個在框裡）的區域全部選起來
  const svg = $('.olSvg', md), pt = e => { const P = svg.createSVGPoint(); P.x = e.clientX; P.y = e.clientY; return P.matrixTransform(svg.getScreenCTM().inverse()) };
  // 放大縮小、移動：改 viewBox
  const VB0 = svg.getAttribute('viewBox').split(' ').map(Number); let vb = VB0.slice(), pan = false;
  const setVB = () => svg.setAttribute('viewBox', vb.join(' '));
  const zoom = (f, cx, cy) => { if (cx == null) { cx = vb[0] + vb[2] / 2; cy = vb[1] + vb[3] / 2 } const nw = Math.min(VB0[2] * 1.5, Math.max(VB0[2] / 40, vb[2] / f)), k = nw / vb[2]; vb = [cx - (cx - vb[0]) * k, cy - (cy - vb[1]) * k, nw, vb[3] * k]; setVB() };
  $('#olIn', md).onclick = () => zoom(1.5); $('#olOut', md).onclick = () => zoom(1 / 1.5); $('#olFit', md).onclick = () => { vb = VB0.slice(); setVB() };
  $('#olPan', md).onclick = () => { pan = !pan; $('#olPan', md).classList.toggle('on', pan) };
  svg.onwheel = e => { e.preventDefault(); const q = pt(e); zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, q.x, q.y) };
  const P = new Map(); let pinch = null;
  let d0 = null, box = null;
  svg.onpointerdown = e => { svg.setPointerCapture(e.pointerId); P.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (P.size === 2) { if (box) { box.remove(); box = null } const [a, b] = [...P.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, vb: vb.slice() }; d0 = null; return }
    d0 = { p: pt(e), x: e.clientX, y: e.clientY, k: e.target.dataset && e.target.dataset.k, vb: vb.slice() } };
  const pxs = () => vb[2] / svg.getBoundingClientRect().width;      // 一個螢幕點＝幾 mm
  svg.onpointermove = e => { if (P.has(e.pointerId)) P.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && P.size === 2) { const [a, b] = [...P.values()], d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      vb = pinch.vb.slice(); const s0 = pxs(); vb[0] -= (cx - pinch.cx) * s0; vb[1] -= (cy - pinch.cy) * s0; setVB();
      const r = svg.getBoundingClientRect(), q = pt({ clientX: cx, clientY: cy }); zoom(d / pinch.d, q.x, q.y); return }
    if (!d0) return;
    if (d0.pan == null) { if (Math.hypot(e.clientX - d0.x, e.clientY - d0.y) < 6) return; d0.pan = pan || (vb[2] < VB0[2] * 0.98 && (d0.k == null || d0.k === '')) }   // 放大後在空白處拖＝移動畫面
    if (d0.pan) { const s0 = d0.vb[2] / svg.getBoundingClientRect().width; vb = [d0.vb[0] - (e.clientX - d0.x) * s0, d0.vb[1] - (e.clientY - d0.y) * s0, d0.vb[2], d0.vb[3]]; setVB(); d0.moved = true; return }
    if (!box && Math.hypot(e.clientX - d0.x, e.clientY - d0.y) < 6) return;
    if (!box) { box = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); box.setAttribute('class', 'olBox'); box.setAttribute('stroke-width', sw * 1.5); svg.append(box) }
    const q = pt(e); box.setAttribute('x', Math.min(d0.p.x, q.x)); box.setAttribute('y', Math.min(d0.p.y, q.y)); box.setAttribute('width', Math.abs(q.x - d0.p.x)); box.setAttribute('height', Math.abs(q.y - d0.p.y)) };
  svg.onpointercancel = e => { P.delete(e.pointerId); if (P.size < 2) pinch = null };
  svg.onpointerup = e => { P.delete(e.pointerId); if (pinch) { if (P.size < 2) pinch = null; return } if (!d0) return; if (d0.pan && d0.moved) { d0 = null; return }
    if (box) { const q = pt(e), bx0 = Math.min(d0.p.x, q.x), bx1 = Math.max(d0.p.x, q.x), by0 = -Math.max(d0.p.y, q.y), by1 = -Math.min(d0.p.y, q.y);
      C.forEach((c, k) => { if (c.bbox[0] >= bx0 && c.bbox[2] <= bx1 && c.bbox[1] >= by0 && c.bbox[3] <= by1) sel.add(k) }); box.remove(); box = null }
    else if (d0.k != null && d0.k !== undefined && d0.k !== '') { const k = +d0.k; sel.has(k) ? sel.delete(k) : sel.add(k) }
    d0 = null; mark() };
  const close = () => md.remove(); $('#olX', md).onclick = close; md.onclick = e => { if (e.target === md) close() };
  $('#olOk', md).onclick = () => {
    if (!sel.size) return alert('至少點一個區域');
    const ks = [...sel].sort((a, b) => a - b), base = S.parts.filter(q => q.fid === p.fid), keep = Object.assign({}, p);
    S.parts = S.parts.filter(q => q.fid !== p.fid || q === p);
    ks.forEach((k, n) => { const c = C[k], o = { loops: c.loops, outer: c.outer, bbox: c.bbox, small: c.small, cand: k, angle: 0, name: ks.length > 1 ? `${F.base}-${n + 1}` : F.base };
      if (n === 0) Object.assign(p, o); else { const q = mkPart(p.fid, o, { rots: [...keep.rots], qty: keep.qty, small: c.small, cand: k }); S.parts.splice(S.parts.indexOf(p) + n, 0, q) } });
    L(`${F.base}：選了 ${ks.length} 個輪廓（第 ${ks.map(k => k + 1).join('、')} 個）`); close(); drawParts();
  };
}
function mkPart(fid, p, extra) {
  return Object.assign({ id: 'p' + (++uid), fid, name: p.name, loops: p.loops, outer: p.outer, bbox: p.bbox, use: true, rots: [0], angle: 0, qty: 1, ratio: 1, min: 0, fill: true }, extra);
}

/* ------------------------------------------------------------ 零件清單 */
const MODE_HELP = {
  set: '預設：每個零件填「每套幾個」（例如一台車 A 要 3 個、B 要 5 個），一套一套排，看一片能排幾套。只有一種零件時，一套＝1 個。',
  qty: '每個零件直接填要幾個；排不下的會告訴你差幾個。',
  min: '每個零件填「至少」幾個（清單越上面越優先）；放完之後剩下的空間再照清單順序塞滿（不想再塞的零件把「繼續塞」取消）。',
};
const unitName = () => (S.mode === 'set' && (S.parts.filter(p => p.use).length > 1 || S.parts.some(p => p.use && p.ratio > 1))) ? '套' : '個';
function drawTarget() {
  const u = unitName();
  $('#tgtBox').innerHTML = S.mode === 'min' ? '' : `<div class="row"><span class="mut">🎯 要做多少（可以不填）：</span>
    <span style="white-space:nowrap"><input id="tgtMin" data-spin="1" data-min="0" value="${esc(S.tgtMin)}" placeholder="—" style="width:72px"> ～ <input id="tgtMax" data-spin="1" data-min="0" value="${esc(S.tgtMax)}" placeholder="—" style="width:72px"> ${u}</span></div>
    <div class="mut" style="font-size:12px;margin-top:2px">不填：只看每種板材一片排幾${u}。填了：比較板材時會算要幾片、多出幾${u}、怎麼搭配最省（填範圍，例如 1000～1200，會列出範圍內的方案給客戶選）。</div>`;
  const on = () => { S.tgtMin = $('#tgtMin').value.trim(); S.tgtMax = $('#tgtMax').value.trim(); save(); if (S.compare) drawOut(true) };
  if ($('#tgtMin')) { $('#tgtMin').oninput = $('#tgtMax').oninput = on; spinify($('#tgtBox')) }
}
/** 小圖：照現在的角度轉好，上下左右置中 */
function thumb(p, big) { try { return thumb0(p, big) } catch (e) { return `<svg viewBox="0 0 100 40"><text x="50" y="24" text-anchor="middle" font-size="10" fill="#c4cdd8">（畫不出來）</text></svg>` } }
function thumb0(p, big) {
  const R = p.loops.map(l => Nest.rotPts(l, +p.angle || 0)), [x0, y0, x1, y1] = Nest.bboxOf(R[p.outer]);
  const w = big ? 400 : 78, h = big ? Math.max(120, Math.min(240, 400 * (y1 - y0) / (x1 - x0 || 1) + 20)) : 62, k = Math.min((w - 8) / (x1 - x0 || 1), (h - 8) / (y1 - y0 || 1)), ox = (w - (x1 - x0) * k) / 2, oy = (h - (y1 - y0) * k) / 2;
  return `<svg viewBox="0 0 ${w} ${h}" ${big ? 'class="pv"' : ''}>${R.map((l, i) => `<polygon points="${l.map(([x, y]) => `${((x - x0) * k + ox).toFixed(1)},${(h - oy - (y - y0) * k).toFixed(1)}`).join(' ')}" fill="${i === p.outer ? '#c4cdd822' : 'none'}" stroke="#c4cdd8" stroke-width="${big ? 1.3 : .8}"/>`).join('')}</svg>`;
}
function drawParts() {
  document.body.classList.toggle('hasParts', S.parts.length > 0);

  // 每個零件：上面一張跟欄位一樣寬的大預覽圖，下面是資料和設定
  $('#parts').innerHTML = S.parts.map((p, i) => { const [x0, y0, x1, y1] = p.bbox; const F = S.files[p.fid];
    return `<div class="pcard ${p.use ? '' : 'off'}">${thumb(p, true)}
    <div class="row" style="margin-top:6px;justify-content:space-between"><label class="row" style="gap:6px"><input type="checkbox" data-k="use" data-i="${i}" ${p.use ? 'checked' : ''}><b class="pname" title="${esc(p.name)}">${esc(p.name)}</b></label><button class="sm ghost" data-a="rm" data-i="${i}" title="從清單拿掉">✕</button></div>
    <small class="mut">${(x1 - x0).toFixed(2)} × ${(y1 - y0).toFixed(2)} mm${p.thickness ? '，厚 ' + p.thickness : ''}，${p.loops.length - 1} 個孔／槽${p.small ? `，濾掉 ${p.small} 個小圖形` : ''}${F.cands && F.cands.length > 1 ? `<br><a href="#" data-ol="${i}" style="color:var(--acc)">🔍 點圖片換輪廓（圖裡有 ${F.cands.length} 個）</a>` : ''}</small>
    ${(p.ask || []).map(w => `<span class="pill w">❓ ${esc(w)}</span>`).join('')}
    <div class="row" style="margin-top:6px;gap:14px">
      <label class="f">數量<input class="n" data-spin="1" data-min="0" data-k="qty" data-i="${i}" value="${p.qty}" style="width:90px" ${!p.use ? 'disabled' : ''}></label>
      <div class="f" title="可以用哪些角度（預設只有 0°；板材有直紋、斜紋時不要勾 90°／270°）"><span>可以轉${p.rots.length ? '' : ' <b style="color:var(--warn)">（都沒勾＝0°）</b>'}</span><span class="row" style="gap:6px;margin-top:4px">${[0, 90, 180, 270].map(r => `<label class="row" style="gap:2px"><input type="checkbox" data-rot="${r}" data-i="${i}" ${p.rots.includes(r) ? 'checked' : ''}>${r}°</label>`).join('')}<span class="pbtnIn"><button class="sm" data-a="ang" data-i="${i}" title="調整角度">📐${p.angle ? +(+p.angle).toFixed(1) + '°' : ''}</button>${F.kind === 'step' ? `<button class="sm" data-a="flip" data-i="${i}" title="翻面">🔄</button>` : ''}</span></span></div></div>
    <div class="row pbtnRow" style="margin-top:6px"><button class="sm" data-a="ang" data-i="${i}" title="把歪的零件轉正">📐 調整角度${p.angle ? `（${+(+p.angle).toFixed(2)}°）` : ''}</button>${F.kind === 'step' ? `<button class="sm" data-a="flip" data-i="${i}" title="換另一面朝下（形狀會左右相反，只有程式判斷錯底面時才要按）">🔄 翻面</button>${p.axes > 1 ? `<button class="sm" data-a="axis" data-i="${i}">↪ 換方向</button>` : ''}` : ''}</div>
    ${F.kind === 'dxf' && S.parts.findIndex(q => q.fid === p.fid) === i ? dxfBox(p.fid) : ''}</div>` }).join('') || '<p class="mut" style="margin-top:10px">還沒有零件</p>';
  $$('#parts input[data-k]').forEach(e => e.onchange = e.oninput = () => { const p = S.parts[+e.dataset.i], k = e.dataset.k;
    if (e.type === 'checkbox') { p[k] = e.checked; if (k === 'use') drawParts() } else { p[k] = Math.max(0, parseInt(e.value) || 0); } });
  $$('#parts input[data-rot]').forEach(e => e.onchange = () => { const p = S.parts[+e.dataset.i], r = +e.dataset.rot; p.rots = e.checked ? [...new Set([...p.rots, r])].sort((a, b) => a - b) : p.rots.filter(x => x !== r); L(`${p.name}：可以轉 ${(p.rots.length ? p.rots : [0]).join('／')}°`); drawParts() });
  spinify($('#parts'));
  $$('#parts [data-ol]').forEach(a => a.onclick = e => { e.preventDefault(); outlineDlg(S.parts[+a.dataset.ol]) });
  $$('#parts .pcard .pv').forEach((v, i) => { const p = S.parts[i], F = S.files[p.fid]; if (F.cands && F.cands.length > 1) { v.style.cursor = 'pointer'; v.onclick = () => outlineDlg(p) } });
  $$('#parts button[data-a]').forEach(b => b.onclick = () => { const i = +b.dataset.i, p = S.parts[i], a = b.dataset.a;
    if (a === 'rm') { L(`拿掉零件 ${p.name}`); S.parts.splice(i, 1) }
    if (a === 'ang') return angleDlg(p);
    if (a === 'flip' || a === 'axis') {
      const o = { [p.solid]: a === 'flip' ? { axis: p.axis, flip: !p.flipped } : { axis: (p.axis + 1) % p.axes, flip: false } };
      const np = Step2D.loadStep(S.files[p.fid].text, S.files[p.fid].base, { orient: o }).find(q => q.solid === p.solid);
      if (np) Object.assign(p, { loops: np.loops, outer: np.outer, bbox: np.bbox, thickness: np.thickness, axis: np.axis, flipped: np.flipped, ask: [] });
    }
    drawParts() });
  $$('.dxfl').forEach(e => e.onchange = () => { const F = S.files[e.dataset.f]; F.opt.layers = F.opt.layers || {}; F.opt.layers[e.dataset.l] = e.checked; reDxf(e.dataset.f) });
  $$('.dxfo').forEach(e => e.onchange = () => { const F = S.files[e.dataset.f]; F.opt[e.dataset.k] = num(e.value) || (e.dataset.k === 'scale' ? 1 : 0); reDxf(e.dataset.f) });
}
function dxfBox(fid) {
  const F = S.files[fid]; const dr = Object.entries(F.dropped || {}).map(([k, v]) => `${k} ${v}`).join('、');
  return `<details><summary>DXF 設定（拿掉了：${esc(dr || '沒有')}${F.open ? `；${F.open} 段線沒接起來` : ''}）</summary>
   <div class="row" style="margin-top:6px">${F.layers.map(l => `<label class="row" style="gap:4px"><input type="checkbox" class="dxfl" data-f="${fid}" data-l="${esc(l.name)}" ${((F.opt.layers || {})[l.name] ?? l.keep) ? 'checked' : ''}>${esc(l.name)} <span class="mut">(${l.count})</span></label>`).join('')}</div>
   <div class="row" style="margin-top:6px"><label class="f">比例（圖畫 1:2 填 2）<input class="dxfo n" data-f="${fid}" data-k="scale" value="${F.opt.scale}"></label>
   <label class="f">比這個小的內部圖形丟掉（Logo、字）mm<input class="dxfo n" data-f="${fid}" data-k="minFeature" value="${F.opt.minFeature}"></label></div>
   <div class="mut" style="font-size:12px">圖層勾掉＝不要（尺寸、圖框、Logo 這些預設已經勾掉）。好幾個視圖時，只勾要加工的那個零件。</div></details>`;
}
function reDxf(fid) {
  const keep = S.parts.filter(p => p.fid !== fid); const old = S.parts.filter(p => p.fid === fid);
  S.parts = keep; addDxf(fid);
  S.parts.filter(p => p.fid === fid).forEach((p, i) => { if (old[i]) Object.assign(p, { qty: old[i].qty, ratio: old[i].ratio, min: old[i].min, rots: old[i].rots }) });
  drawParts();
}


/* ------------------------------------------------------------ 板材 */
/** 庫存：沒有「0」，0 或空白＝不限（可以叫貨） */
function stockVal(e) { const v = Math.floor(num(e.value)); if (!(v > 0)) { e.value = ''; return '' } e.value = v; return v }
let sheetEdit = false; const sheetSel = new Set(); let reorderT = 0;
/** 第一頁的板材順序：有勾「比較」的在上面，沒勾的在下面（各自照原本順序）；設定裡不顯示的不列 */
const sheetOrder = () => { const v = S.sheets.map((s, i) => i).filter(i => !S.sheets[i].hide); return [...v.filter(i => S.sheets[i].on !== false), ...v.filter(i => S.sheets[i].on === false)] };
/** 勾了／取消 1 秒後重新排：那一列滑上去（或下去），其他列跟著移；捲動的位置不動 */
function reorderSheets() {
  const box = $('#sheetsBox'), st = box.scrollTop, py = scrollY, before = {};
  $$('#sheets tr[data-row]').forEach(tr => before[tr.dataset.row] = tr.getBoundingClientRect().top);
  drawSheets(); box.scrollTop = st; scrollTo(scrollX, py);
  $$('#sheets tr[data-row]').forEach(tr => {
    const d = before[tr.dataset.row] - tr.getBoundingClientRect().top; if (!d) return;
    tr.style.transition = 'none'; tr.style.transform = `translateY(${d}px)`; if (Math.abs(d) > 40) tr.classList.add('moving');
    requestAnimationFrame(() => requestAnimationFrame(() => { tr.style.transition = 'transform .45s cubic-bezier(.2,.8,.2,1)'; tr.style.transform = ''; setTimeout(() => tr.classList.remove('moving'), 480) }));
  });
}
/** 板材框：預設顯示 5 種的高度；下緣拉桿可以拉長／縮短（最少 3 種，記住） */
function sheetsRowsH(n) { const rows = $$('#sheets tr'); return rows.slice(0, n + 1).reduce((a, r) => a + r.getBoundingClientRect().height, 0) + 2 }
function sizeSheetsBox() {
  const box = $('#sheetsBox'), rows = $$('#sheets tr'); if (!rows.length) return;
  const full = $('#sheets').getBoundingClientRect().height + 2, saved = LS.get('sheetsH', 0);
  box.style.height = Math.min(full, Math.max(sheetsRowsH(3), saved || sheetsRowsH(5))) + 'px';
}
/** 網頁版：板材名稱自動＝長×寬（同尺寸就加 -2、-3） */
function webName(s) { let n = `${s.L}×${s.W}`, k = 2; const base = n; while (S.sheets.some(x => x !== s && x.name === n)) n = `${base}-${k++}`; s.name = n }
function drawSheets() {
  const ed = sheetEdit;
  $('#sheetEditBar').innerHTML = ed ? `<span class="mut">勾要處理的板材：</span><button class="sm" id="seAll">全選</button><button class="sm" id="seDup" ${sheetSel.size ? '' : 'disabled'}>📄 複製（${sheetSel.size}）</button><button class="sm danger" id="seDel" ${sheetSel.size ? '' : 'disabled'}>🗑 刪除（${sheetSel.size}）</button><button class="sm acc" id="seDone">完成</button>` : '<button class="sm ghost" id="seEdit">✏️ 編輯</button>';
  if (WEB) $('#sheets').innerHTML = `<tr><th></th><th>長</th><th>寬</th><th>留邊</th><th>庫存</th><th></th></tr>` + sheetOrder().map(i => { const s = S.sheets[i]; return `<tr data-row="${i}" class="${i === S.cur ? 'pick' : ''}">
   <td><input type="checkbox" data-on="${i}" ${s.on !== false ? 'checked' : ''}></td>
   <td><input data-s="L" data-i="${i}" value="${s.L}" inputmode="decimal"></td><td><input data-s="W" data-i="${i}" value="${s.W}" inputmode="decimal"></td>
   <td><input data-s="border" data-i="${i}" value="${s.border}" inputmode="decimal"></td><td><input data-s="stock" data-i="${i}" value="${esc(s.stock)}" placeholder="不限" inputmode="numeric"></td>
   <td><button class="sm ghost sdel" data-del="${i}" title="刪除">✕</button></td></tr>` }).join('') + '<tr class="saddRow"><td colspan="6"><button class="sm" id="addSheetRow">＋ 增加板材</button></td></tr>';
  else $('#sheets').innerHTML = `<tr>${ed ? '<th>選</th>' : ''}<th title="勾的才會拿來比較">比較</th><th>名稱</th><th>長 X</th><th>寬 Y</th><th title="最外圍不能用的寬度">外圍</th><th title="還有幾片；空白＝不限（可以叫貨）">庫存</th></tr>` + sheetOrder().map(i => { const s = S.sheets[i]; return `<tr data-row="${i}" class="${i === S.cur ? 'pick' : ''}">
   ${ed ? `<td><input type="checkbox" data-sel="${i}" ${sheetSel.has(i) ? 'checked' : ''} style="accent-color:var(--bad)"></td>` : ''}<td><input type="checkbox" data-on="${i}" ${s.on !== false ? 'checked' : ''}></td>
   <td><input data-s="name" data-i="${i}" value="${esc(s.name)}" style="width:120px"></td>
   <td><input data-s="L" data-i="${i}" value="${s.L}" style="width:58px"></td><td><input data-s="W" data-i="${i}" value="${s.W}" style="width:58px"></td>
   <td><input data-s="border" data-i="${i}" value="${s.border}" style="width:44px"></td>
   <td><input data-s="stock" data-i="${i}" data-spin="1" data-min="0" value="${esc(s.stock)}" placeholder="不限" style="width:52px"></td>
   </tr>` }).join('');
  $$('#sheets input[data-on]').forEach(e => e.onchange = () => { S.sheets[+e.dataset.on].on = e.checked; save(); clearTimeout(reorderT); reorderT = setTimeout(reorderSheets, 1000) });
  $$('#sheets input[data-s]').forEach(e => e.onchange = () => { const s = S.sheets[+e.dataset.i], k = e.dataset.s;
    s[k] = k === 'name' ? e.value : k === 'stock' ? stockVal(e) : k === 'price' ? (e.value.trim() === '' ? '' : Math.max(0, num(e.value) || 0)) : num(e.value) || 0;
    if (WEB && (k === 'L' || k === 'W')) webName(s); save() });
  $$('#sheets [data-del]').forEach(b => b.onclick = () => { const s = S.sheets[+b.dataset.del]; if (S.sheets.length <= 1) return alert('至少要留一種板材');
    if (!confirm(`刪除板材 ${s.name}？`)) return; const cn = S.sheets[S.cur] && S.sheets[S.cur].name; S.sheets.splice(+b.dataset.del, 1); S.cur = Math.max(0, S.sheets.findIndex(x => x.name === cn)); save(); drawSheets() });
  if ($('#addSheetRow')) $('#addSheetRow').onclick = () => $('#addSheet').click();
  $$('#sheets input[data-sel]').forEach(e => e.onchange = () => { e.checked ? sheetSel.add(+e.dataset.sel) : sheetSel.delete(+e.dataset.sel); drawSheets() });
  if (ed) {
    $('#seAll').onclick = () => { if (sheetSel.size === S.sheets.length) sheetSel.clear(); else S.sheets.forEach((_, i) => sheetSel.add(i)); drawSheets() };
    $('#seDone').onclick = () => { sheetEdit = false; sheetSel.clear(); drawSheets() };
    $('#seDup').onclick = () => { const add = [...sheetSel].sort((a, b) => a - b).map(i => Object.assign({}, S.sheets[i], { name: S.sheets[i].name + '-02' })); S.sheets.push(...add); sheetSel.clear(); save(); drawSheets() };
    $('#seDel').onclick = () => {
      if (sheetSel.size >= S.sheets.length) return alert('至少要留一種板材');
      const names = [...sheetSel].map(i => S.sheets[i].name);
      if (!confirm(`刪除這 ${names.length} 種板材？\n${names.join('\n')}`)) return;
      L(`刪除板材：${names.join('、')}`);
      const curName = S.sheets[S.cur] && S.sheets[S.cur].name;
      S.sheets = S.sheets.filter((_, i) => !sheetSel.has(i)); sheetSel.clear();
      S.cur = Math.max(0, S.sheets.findIndex(s => s.name === curName)); save(); drawSheets();
    };
  } else $('#seEdit').onclick = () => { sheetEdit = true; drawSheets() };
  spinify($('#sheets'));
  if (!sizeSheetsBox.done) { sizeSheetsBox.done = true; requestAnimationFrame(sizeSheetsBox) }
}
/** 拖曳拉桿（滑鼠、手指都可以）：onMove(dx, dy)，放開時 onEnd() */
function dragBar(el, onStart, onMove, onEnd) {
  el.onpointerdown = e => { e.preventDefault(); el.setPointerCapture(e.pointerId); el.classList.add('on'); const x0 = e.clientX, y0 = e.clientY; onStart();
    el.onpointermove = m => onMove(m.clientX - x0, m.clientY - y0);
    el.onpointerup = el.onpointercancel = () => { el.onpointermove = el.onpointerup = el.onpointercancel = null; el.classList.remove('on'); onEnd() } };
}
{ // 板材表下緣的拉桿：最少 3 種、最多全部
  const box = $('#sheetsBox'); let h0 = 0;
  dragBar($('#sbGrip'), () => { h0 = box.getBoundingClientRect().height }, (dx, dy) => { const full = $('#sheets').getBoundingClientRect().height + 2; box.style.height = Math.min(full, Math.max(sheetsRowsH(3), h0 + dy)) + 'px' }, () => LS.set('sheetsH', Math.round(box.getBoundingClientRect().height)));
  $('#sbGrip').ondblclick = () => { LS.set('sheetsH', 0); sizeSheetsBox() };
}
{ // 左右兩欄中間的分界：拖曳調整左邊寬度（記住）
  const wrap = $('#wrap'), setW = w => { const max = Math.max(300, wrap.clientWidth * 0.7); w = Math.round(Math.min(max, Math.max(260, w))); wrap.style.setProperty('--lw', w + 'px'); return w };
  const saved = LS.get('leftW', 0); if (saved) setW(saved);
  let w0 = 0;
  dragBar($('#split'), () => { w0 = $('#wrap > .col').getBoundingClientRect().width }, dx => setW(w0 + dx), () => LS.set('leftW', Math.round($('#wrap > .col').getBoundingClientRect().width)));
  $('#split').ondblclick = () => { LS.set('leftW', 0); wrap.style.removeProperty('--lw') };
}
$('#addSheet').onclick = () => { const n = { name: '新板材', L: 300, W: 200, border: 0, on: true, price: '', stock: '' }; S.sheets.push(n); if (WEB) webName(n); save(); drawSheets(); if (WEB) { const b = $('#sheetsBox'); b.scrollTop = b.scrollHeight } };
$('#tool').value = S.tool; $('#sp').value = S.sp; 
const NEAT_TXT = ['塞滿', '整齊', '更整齊', '最整齊'], NEAT_HELP = ['放最多，不管整不整齊', '排成整齊的排（一正一反卡緊、排跟排錯開）', '排跟排上下對齊、不錯開', '全部同一個方向的格子'];
const NEAT_MAP = WEB ? [0, 1, 3] : [0, 1, 2, 3];      // 網頁版拿掉「更整齊」
if (WEB) { $('#neat').max = 2; $$('#neatLbl span')[2].remove(); if (!NEAT_MAP.includes(S.neatLvl)) S.neatLvl = 1 }
const drawNeat = () => { const k = NEAT_MAP.indexOf(S.neatLvl); $('#neat').value = k; $$('#neatLbl span').forEach((x, i) => x.classList.toggle('on', i === k)); $('#neatHelp').textContent = NEAT_HELP[S.neatLvl] };
$('#neat').oninput = () => { S.neatLvl = NEAT_MAP[+$('#neat').value]; LS.set('neatLvl', S.neatLvl); drawNeat() };
$$('#neatLbl span').forEach((x, i) => x.onclick = () => { S.neatLvl = NEAT_MAP[i]; LS.set('neatLvl', S.neatLvl); drawNeat() });
drawNeat();
const spHint = () => { const t = num($('#tool').value), s = num($('#sp').value); $('#spHint').textContent = s < t + 0.3 ? `⚠ 間距 ${s} 比刀具 ${t} 加 0.3 還小，相鄰的零件刀路會互相切到` : `零件邊到邊至少 ${s} mm（刀 ${t} 走中間，兩邊各留 ${((s - t) / 2).toFixed(2)}）` };
$('#tool').oninput = $('#sp').oninput = () => { S.tool = num($('#tool').value) || 1.49; S.sp = WEB ? +(S.tool * 1.05).toFixed(2) : num($('#sp').value) || 3; if (WEB) $('#sp').value = S.sp; save(); spHint() };
if (WEB) {      // 網頁版：刀具、間距搬到整齊拉桿右邊（同一列）；「＋ 板材」改成表格最後一列
  $('#tool').closest('label').firstChild.textContent = '刀具直徑'; $('#sp').closest('label').style.display = 'none';      // 使用者：只設刀具，間距＝刀具直徑×1.05
  S.sp = +(S.tool * 1.05).toFixed(2); $('#sp').value = S.sp;
  const row = $('#go').parentElement; row.classList.add('goRow'); row.append($('#tool').closest('label'), $('#sp').closest('label'));
  $('#addSheet').parentElement.style.display = 'none';
}

spHint(); drawSheets(); drawParts();

/* ------------------------------------------------------------ 排版（背景算） */
let worker = null, busyT = 0, busyStart = 0, busyMsg = '';
function busy(msg) {                     // 畫面上顯示：現在在做哪一步、做了幾秒（欄位固定不跳）
  clearInterval(busyT); const b = $('#busy');
  if (!msg) { b.style.display = 'none'; return }
  busyMsg = msg; busyStart = Date.now(); b.style.display = 'inline-flex';
  b.innerHTML = '<button class="sm" id="stopJob">⏹ 停止</button><span class="bsec"></span><span class="bmsg"></span>';
  $('#stopJob').onclick = stopJob;
  const draw = () => {
    const sec = Math.round((Date.now() - busyStart) / 1000), clean = String(busyMsg).replace(/\s*[（(][^（()）]*\d+(\.\d+)?\s*ms[^（()）]*[)）]/gi, '').replace(/\s*\d+(\.\d+)?\s*ms\b/gi, '');
    $('.bsec', b).textContent = `⏳ ${sec} 秒`; const m = $('.bmsg', b); m.textContent = clean; m.title = clean;
    $('#stopJob').style.visibility = worker && $('#go').disabled ? 'visible' : 'hidden';
  };
  draw(); busyT = setInterval(draw, 1000);
}
let jobDone = null;
function stopJob() {
  if (worker) { worker.terminate(); worker = null }
  L(`按了停止（「${busyMsg}」做了 ${Math.round((Date.now() - busyStart) / 1000)} 秒）`, 'warn');
  if (jobDone) jobDone({ ok: false, message: '已停止', stopped: true });
}
function run(msg) {
  return new Promise(ok => {
    if (!worker) { try { worker = new Worker('worker.js') } catch (e) { worker = null; L('背景計算開不起來，改在畫面裡算：' + e, 'warn') } }
    const t0 = Date.now(); L(`▶ ${msg.job === 'compare' ? '比較勾選的板材' : '排 ' + (msg.sheet && msg.sheet.name)}開始`);
    $('#go').disabled = true; busy(msg.job === 'compare' ? '比較板材中…' : '排版中…');
    const done = jobDone = r => { jobDone = null; busy(); $('#go').disabled = false; L(r.ok ? `■ 完成（${((Date.now() - t0) / 1000).toFixed(1)} 秒）` : `■ 失敗：${r.message}`, r.ok ? '' : (r.stopped ? 'warn' : 'err')); ok(r) };
    if (worker) { worker.onmessage = e => { if (e.data.log) { L(e.data.log); busyMsg = e.data.log.trim().slice(0, 60); return } done(e.data) }; worker.onerror = e => done({ ok: false, message: e.message }); worker.postMessage(msg) }
    else setTimeout(() => { try { done(msg.job === 'compare' ? { ok: true, compare: Nest.compare(msg.parts, msg.sheets, msg.opt) } : { ok: true, result: Nest.nest(msg.parts, msg.sheet, msg.opt) }) } catch (e) { done({ ok: false, message: String(e) }) } }, 30);
  });
}
function jobParts() {
  return S.parts.filter(p => p.use && (S.mode !== 'set' || p.ratio > 0)).map(p => ({ id: p.id, name: p.name, outer: p.loops[p.outer], qty: S.mode === 'qty' ? p.qty : 0, ratio: p.ratio, min: p.min, fill: p.fill, rots: p.rots, angle: p.angle || 0 }));
}
const jobOpt = () => ({ spacing: S.sp, res: 0.5,      // 格子固定 0.5 mm（使用者試過 0.25 結果一樣，只是比較慢）
  mode: S.mode === 'set' ? 'ratio' : S.mode, fillRest: false, pairs: true, neat: S.neatLvl > 0, neatLevel: S.neatLvl });      // 互扣永遠開著（排不出比較多就不會用）
/** 看某一種板材的排法（圖）：比較表點一列，或排版完自動顯示最好的那種 */
/** 這次要排的零件和設定：每個零件的數量用最大公因數約成「一套」（260、130 → 一套 2＋1，要 130 套；只有一種零件時一套＝1 個） */
function jobFor() {
  const parts = jobParts(); if (!parts.length) { alert('先拖零件進來（要勾「使用」）'); return null }
  const q = parts.filter(p => p.qty > 0);
  if (!q.length) return { ps: parts.map(p => Object.assign({}, p, { ratio: 1, qty: 0 })), opt: Object.assign({}, jobOpt(), { mode: 'ratio', fillRest: false }), need: 0, unit: parts.length > 1 ? '套' : '個' };   // 沒填數量 → 照 1:1 塞滿
  const gcd = (a, b) => b ? gcd(b, a % b) : a, g = q.reduce((a, p) => gcd(a, p.qty), 0);
  return { ps: q.map(p => Object.assign({}, p, { ratio: p.qty / g, qty: 0 })), opt: Object.assign({}, jobOpt(), { mode: 'ratio', fillRest: false }), need: g, unit: q.length > 1 || q.some(p => p.qty / g > 1) ? '套' : '個' };
}
async function showSheet(i) {
  const J = jobFor(); if (!J) return;
  S.cur = i; save(); drawSheets();
  const sheet = S.sheets[i]; const r = await run({ job: 'nest', parts: J.ps, sheet, opt: J.opt }); const parts = J.ps;
  if (!r.ok) return r.stopped || alert('排版失敗：' + r.message);
  S.result = { r: r.result, sheet, parts }; drawOut();
}
/** ▶ 排版：勾選的板材全部比較 → 自動顯示最好的那種板材的圖 */
$('#go').onclick = async () => {
  S.planPick = 0;
  if (!(await compareRun())) return;
  const cap = c => S.cmpRatio ? c.sets : c.count;
  const best = S.compare.filter(c => c.sheet.on !== false && !bannedBy(c.sheet.name).length && cap(c) > 0).sort((a, b) => cap(b) - cap(a))[0];
  if (!best) { S.result = null; drawOut(); return }
  await showSheet(S.sheets.findIndex(s => s.name === best.sheet.name));
  if (WEB) scrollToEnd();
};
/** 網頁版：排完之後慢慢捲到最下面（看得到下載按鈕），1.6 秒、先快後慢 */
function scrollToEnd(ms = 1600) {
  const el = document.body.classList.contains('web3') ? document.scrollingElement : $('#wrap > .col:last-child'); if (!el) return;
  const y0 = el.scrollTop, y1 = el.scrollHeight - el.clientHeight; if (y1 <= y0 + 2) return;
  const t0 = performance.now(), ease = t => 1 - Math.pow(1 - t, 3);
  let stop = false; const cancel = () => { stop = true }; el.addEventListener('touchstart', cancel, { once: true }); el.addEventListener('wheel', cancel, { once: true });
  const step = now => { if (stop) return; const t = Math.min(1, (now - t0) / ms); el.scrollTop = y0 + (y1 - y0) * ease(t); if (t < 1) requestAnimationFrame(step) };
  requestAnimationFrame(step);
}
async function compareRun() {
  const J = jobFor(); if (!J) return false;
  const ps = J.ps, opt = J.opt; S.cmpNeed = J.need;
  if (!S.sheets.some(s => s.on !== false && !s.hide)) { alert('板材都沒勾「比較」'); return false }
  const sheets = S.sheets.filter(s => !s.hide && s.on !== false);     // 只算有勾的板材（使用者：沒勾的不要算）
  const r = await run({ job: 'compare', parts: ps, sheets, opt });
  if (!r.ok) { if (!r.stopped) alert('比較失敗：' + r.message); return false }
  S.compare = r.compare; S.cmpNeat = !!opt.neat; S.cmpRatio = opt.mode === 'ratio'; S.cmpUnit = J.unit; S.result = null; drawOut();
  return true;
}

/* ------------------------------------------------------------ 結果 */
function placed(pl) {
  const p = S.parts.find(q => q.id === pl.id); const ang = pl.angle + pl.rot;
  const R = p.loops.map(l => Nest.rotPts(l, ang)); const [bx0, by0] = Nest.bboxOf(R[p.outer]);
  return { p, loops: R.map(l => l.map(([x, y]) => [x - bx0 + pl.x, y - by0 + pl.y])) };
}
function drawOut(keepFocus) {
  const o = $('#out'); o.hidden = false; let h = '';
  if (S.compare) {
    const u = S.cmpUnit || '個', need = S.cmpNeed || num(S.tgtMin), hiN = S.cmpNeed ? 0 : num(S.tgtMax), has = need > 0, hasMax = hiN > need;
    const cap = c => S.cmpRatio ? c.sets : c.count, dcap = c => c.dense ? (S.cmpRatio ? c.dense.sets : c.dense.count) : null;
    const on = S.compare.filter(c => c.sheet.on !== false), off = S.compare.filter(c => c.sheet.on === false);
    const priced = on.every(c => +c.sheet.price > 0);
    const stockOf = sh => !(+sh.stock > 0) ? Infinity : +sh.stock;
    const head = () => `<tr><th>板材</th><th class="n">一片</th>${S.cmpNeat ? '<th class="n">塞滿的話</th>' : ''}${WEB ? '' : '<th class="n">外圍也能用</th>'}${has ? `<th class="n">要幾片</th><th class="n">做得出</th><th class="n">多出</th>${priced ? '<th class="n">金額</th>' : ''}${WEB ? '' : '<th class="n">庫存</th>'}` : ''}</tr>`;
    const row = c => { const k = cap(c) ? Math.ceil(need / cap(c)) : 0, made = k * cap(c), st = stockOf(c.sheet), b = bannedBy(c.sheet.name);
      return `<tr class="click ${b.length ? 'ban' : ''}" data-sn="${esc(c.sheet.name)}" title="${b.length ? '🚫 ' + esc(b.join('、')) + ' 不用這種板材（右鍵／長按可以恢復）' : '點一下看排法；右鍵／長按：設定這個零件不用這種板材'}"><td>${esc(c.sheet.name)}${WEB ? '' : `　<span class="mut">${c.sheet.L}×${c.sheet.W}${c.sheet.border ? `，外圍 ${c.sheet.border}` : ''}</span>`}</td>
       <td class="n"><b>${cap(c)}</b> ${u}</td>${S.cmpNeat ? `<td class="n">${dcap(c) ?? '—'}${dcap(c) > cap(c) ? ` <span class="mut">（多 ${dcap(c) - cap(c)}）</span>` : ''}</td>` : ''}${WEB ? '' : `<td class="n">${c.sheet.border ? (c.extra > 0 ? `多 ${c.extra} 個` : '一樣') : '—'}</td>`}
       ${has ? (cap(c) ? `<td class="n"><b>${k}</b> 片</td><td class="n">${made}</td><td class="n" style="color:${hasMax && made > hiN ? 'var(--warn)' : ''}">${made - need ? '+' + (made - need) : '0'}${hasMax && made > hiN ? ' 超過範圍' : ''}</td>${priced ? `<td class="n">${(k * (+c.sheet.price || 0)).toLocaleString()}</td>` : ''}${WEB ? '' : `<td class="n" style="color:${k > st ? 'var(--bad)' : ''}">${st === Infinity ? '不限' : st + (k > st ? `（不夠 ${k - st}）` : '')}</td>`}` : `<td class="n" colspan="${(priced ? 5 : 4) - (WEB ? 1 : 0)}" style="color:var(--bad)">放不下</td>`) : ''}</tr>` };
    h += `<h2>⚖ 每種板材一片排幾${u}${has ? `，做 ${need}${hasMax ? '～' + hiN : ''} ${u}要幾片` : ''}</h2><div style="overflow-x:auto"><table>${head()}${on.map(row).join('')}</table></div>
     <p class="mut webhide" style="font-size:12.5px">點一列 → 用那種板材排、看圖。右鍵（手機長按）→ 設定某個零件不用這種板材。${priced ? '' : '板材填「單價」就能比金額。'}</p><!--RES-->`;
    const optOf = c => ({ name: c.sheet.name, cap: cap(c), area: c.sheet.L * c.sheet.W, price: +c.sheet.price || 0, stock: c.sheet.stock, off: c.sheet.on === false });
    if (has) {
      const okOn = on.filter(c => !bannedBy(c.sheet.name).length), okAll = S.compare.filter(c => !bannedBy(c.sheet.name).length);
      const plans = Nest.planOrder(okOn.map(optOf), need, { max: hasMax ? hiN : 0, sort: 'sheets', n: 8 });   // 使用者：板材片數最少的排第一（一樣多再比省料／省錢）
      h += `<h2 style="margin-top:14px">🧾 怎麼下板（可以混用不同板材，用的板材片數最少的排前面）</h2>`;
      if (!plans.length) h += '<div class="msg w">勾選的板材做不到：都放不下、被設定不用，或庫存不夠。</div>';
      else h += planTable(WEB ? plans.slice(0, 3) : plans, priced, hasMax, u);
      S.lastPlans = plans;
    }
  }
  if (S.result) {
    const { r, sheet } = S.result; const use = S.parts.filter(p => p.use);
    const res = `<h2 style="margin-top:${S.compare ? 14 : 0}px">🧩 ${esc(sheet.name)}${WEB ? (sheet.border ? `（留邊 ${sheet.border}）` : '') : `（${sheet.L}×${sheet.W}${sheet.border ? `，外圍 ${sheet.border} 不能用` : ''}）`}</h2>
     <div class="kv"><div><small>放了</small><span class="big">${r.total}</span> 個</div>${S.cmpUnit === '套' ? `<div><small>整套</small><span class="big">${r.sets}</span> 套</div>` : ''}${r.dense ? `<div><small>塞到最滿的話</small><span class="big">${r.dense.total}</span> 個<br><span class="mut">${r.dense.total > r.total ? `少放 ${r.dense.total - r.total} 個` : '一樣多 👍'}</span></div>` : ''}<div><small>排法</small>${esc(r.strategy)}<br><span class="mut">${(r.time_ms / 1000).toFixed(1)} 秒</span></div></div>
     ${sheetsNeeded(r, sheet, use)}
     <div class="row webhide" style="margin-top:10px;gap:6px"><button class="sm" id="edgeTry" title="外圍不能用的寬度改小一點試算看看（客戶同意才用）">📏 調整外圍試試</button><span id="edgeBox"></span></div>
     <div id="edgeRes"></div>
     <div class="row" style="margin-top:8px;gap:6px"><button class="sm tog ${VIEW.ext ? 'on' : ''}" id="tgExt" title="零件實際用到的範圍（虛線，尾數 0 或 5）">⬚ 實際範圍</button><button class="sm tog ${VIEW.ovl ? 'on' : ''}" id="tgOvl" title="其他有勾的板材從左下角疊上來比大小">⧉ 疊合板材</button></div>
     <div id="prev" style="margin-top:6px">${svgLayout(r, sheet, use, false, 0, VIEW)}</div>`;
    h = h.includes('<!--RES-->') ? h.replace('<!--RES-->', res) : res + h;
    h += WEB ? `<div class="exBig"><div class="row" style="justify-content:center;gap:10px"><button class="acc" id="dlPdf">⬇ 下載 PDF</button><button class="acc" id="dlDxf">⬇ 下載 DXF</button></div><div class="mut" style="font-size:12px">PDF 給廠商看・DXF 給 CAM</div></div>`
      : `<div class="exBig"><button class="acc" id="exOne">📤 轉出</button><div class="mut" style="font-size:12.5px">確認板材 → 估時間、估價 → 存進「訂單」（DXF、PDF 在那邊下載）</div><div id="exDone"></div></div>`;
  }
  o.innerHTML = h;
  $$('tr[data-sn]', o).forEach(tr => {
    let lp = 0, longed = false;
    tr.onclick = () => { if (longed) { longed = false; return } showSheet(S.sheets.findIndex(s => s.name === tr.dataset.sn)) };
    tr.oncontextmenu = e => { e.preventDefault(); banMenu(e.clientX, e.clientY, tr.dataset.sn) };
    tr.onpointerdown = e => { if (e.pointerType === 'mouse') return; lp = setTimeout(() => { longed = true; banMenu(e.clientX, e.clientY, tr.dataset.sn) }, 600) };
    tr.onpointerup = tr.onpointercancel = tr.onpointermove = () => clearTimeout(lp);
  });
  const plansC = () => (S.lastPlans || []).slice(0, 5).map((p, i) => ({ label: (i ? `方案 ${i + 1}` : '⭐ 方案 1') + `（${p.sheets} 片）`, use: p.use.map(x => ({ name: x.name, k: x.k, cap: x.cap })) }));
  if ($('#dlDxf')) {
    const wrapBtn = (id, txt, fn) => { $(id).onclick = async () => { const b = $(id); b.disabled = true; b.textContent = '⏳ 產生中…'; try { await fn() } catch (e) { alert('產生失敗：' + e.message) } b.disabled = false; b.textContent = txt } };
    wrapBtn('#dlDxf', '⬇ 下載 DXF', async () => {
      const items = await webLays();
      if (items.length === 1) dl(layoutDxf(items[0].lay), `${layName(items[0])}.dxf`, 'application/dxf');
      else dlBlob(makeZip(items.map(it => ({ name: `${layName(it)}.dxf`, data: layoutDxf(it.lay) }))), `PlateNest_DXF_${items.map(layName).map(n => n.replace("PlateNest_", "")).join("+")}.zip`, 'application/zip');
      L(`網頁版：下載 DXF（${items.length} 種板材）`) });
    wrapBtn('#dlPdf', '⬇ 下載 PDF', async () => {
      const items = await webLays(), plan = items.length && items[0].k ? (S.lastPlans[S.planPick || 0] || S.lastPlans[0]) : null;
      const foot = plan ? `合計：${plan.use.map(x => `${x.name} ×${x.k} 片`).join(' ＋ ')}　→ 做得出 ${plan.cap}${S.cmpUnit || '個'}${plan.extra ? `（多 ${plan.extra}）` : ''}` : '';
      const raw = atob(await layoutPdfMulti(items, { name: 'PlateNest', cust: '', date: nowStr() }, foot)), u8 = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) u8[i] = raw.charCodeAt(i);
      dlBlob(u8, (items.length === 1 ? layName(items[0]) : 'PlateNest_' + items.map(layName).map(n => n.replace('PlateNest_', '')).join('+')) + '.pdf', 'application/pdf'); L(`網頁版：下載 PDF（${items.length} 頁）`) });
  }
  if ($('#exOne')) $('#exOne').onclick = () => {
    const { r, sheet } = S.result, per = S.cmpUnit === '套' ? r.sets : r.total, need = S.cmpNeed || 0;
    exportDlg([{ label: `${sheet.name}`, use: [{ name: sheet.name, k: need > 0 && per ? Math.ceil(need / per) : 1, cap: per }] }, ...plansC()]);
  };
  $$('#out [data-plan]').forEach(tr => tr.onclick = () => { S.planPick = +tr.dataset.plan; L('選方案 ' + (S.planPick + 1)); $$('#out [data-plan]').forEach(x => { const on = +x.dataset.plan === S.planPick; x.classList.toggle('pick', on); const td = x.firstElementChild, ck = td.querySelector('.ck'); if (on && !ck) td.insertAdjacentHTML('afterbegin', '<b class="ck" style="color:var(--acc)">✔ </b>'); if (!on && ck) ck.remove() }) });
  if ($('#tgExt')) { $('#tgExt').onclick = () => { VIEW.ext = !VIEW.ext; redrawPrev() }; $('#tgOvl').onclick = () => { VIEW.ovl = !VIEW.ovl; redrawPrev() } }
  if ($('#edgeTry')) $('#edgeTry').onclick = () => {
    const sh = S.result.sheet;
    $('#edgeBox').innerHTML = `外圍 ${sh.border || 0} → <input id="edgeV" value="${Math.max(0, (sh.border || 0) - 2)}" data-spin="0.5" data-min="0" style="width:56px"> mm <button class="sm acc" id="edgeGo">試算</button>`;
    spinify($('#edgeBox'));
    $('#edgeGo').onclick = async () => {
      const b2 = Math.max(0, num($('#edgeV').value) || 0), { r: r0, parts } = S.result;
      L(`試算：外圍 ${sh.border || 0} → ${b2} mm`);
      const rr = await run({ job: 'nest', parts, sheet: Object.assign({}, sh, { border: b2 }), opt: jobOpt() }, `試算外圍 ${b2} mm`);
      if (!rr.ok) return;
      const r2 = rr.result, setMode = S.cmpUnit === '套', u = setMode ? '套' : '個';
      const per0 = setMode ? r0.sets : r0.total, per1 = setMode ? r2.sets : r2.total, need = S.cmpNeed || 0;
      let t = `如果外圍改成 <b>${b2} mm</b>：一片 ${per0} → <b>${per1}</b> ${u}${per1 > per0 ? `（多 ${per1 - per0}）` : '（一樣，改了沒幫助）'}`;
      if (need > 0 && per1 > 0 && per0 > 0) { const k0 = Math.ceil(need / per0), k1 = Math.ceil(need / per1); t += `；做 ${need} ${u}：${k0} 片 → <b>${k1} 片</b>，多出 ${k1 * per1 - need}` }
      if (per1 > per0) t += '。可能可以解決，要先問客戶同不同意外圍用到這麼小。';
      $('#edgeRes').innerHTML = `<div class="sug">📏 ${t}</div>`;
    };
  };
}
/** 💬 建議：先顯示最有用的 3 條，其他的點「顯示全部」 */
/** 這種板材被哪些（現在有用的）零件設定成「不用」 */
function bannedBy(sheetName) { return S.parts.filter(p => p.use && (S.ban[p.name] || []).includes(sheetName)).map(p => p.name) }
function planTable(plans, priced, hasMax, u) {
  return `<div style="overflow-x:auto"><table style="margin-top:8px"><tr><th>怎麼下</th><th class="n">片數</th><th class="n">做得出</th><th class="n">多出</th>${priced ? '<th class="n">金額</th>' : ''}${hasMax ? '<th class="n">範圍內</th>' : ''}</tr>
   ${plans.map((p, i) => `<tr class="${i === (S.planPick || 0) ? 'pick' : ''}" data-plan="${i}" style="cursor:pointer"><td>${i === (S.planPick || 0) ? '<b class="ck" style="color:var(--acc)">✔ </b>' : ''}${i === 0 ? '⭐ ' : ''}${p.use.map(x => `${esc(x.name)} <b>×${x.k}</b> <span class="mut">（一片 ${x.cap}）</span>`).join('<br>')}</td>
    <td class="n">${p.sheets}</td><td class="n">${p.cap}</td><td class="n">${p.extra ? '+' + p.extra : '0'}</td>${priced ? `<td class="n">${p.cost.toLocaleString()}</td>` : ''}${hasMax ? `<td class="n">${p.inRange ? '✓' : '<span style="color:var(--warn)">超過</span>'}</td>` : ''}</tr>`).join('')}</table></div>
   <p class="mut" style="font-size:12px">點一列選那個方案（✔），下載 PDF／DXF 就照它。⭐ 是推薦。</p><p class="mut webhide" style="font-size:12.5px">⭐ 第一名。「多出」＝每片都排滿會多做幾${u}（不想多做，最後一片可以不排滿）。${hasMax ? '範圍內的排前面，可以拿給客戶選。' : ''}</p>`;
}
/** 右鍵／長按板材那一列：設定某個零件不用這種板材（或恢復） */
function banMenu(x, y, sheetName) {
  $$('.pop').forEach(q => q.remove());
  const use = S.parts.filter(p => p.use); if (!use.length) return;
  const pop = document.createElement('div'); pop.className = 'pop';
  pop.style.left = Math.min(x, innerWidth - 260) + scrollX + 'px'; pop.style.top = y + scrollY + 'px';
  pop.innerHTML = `<div class="mut" style="font-size:12px;padding:2px 4px">「${esc(sheetName)}」</div>` + use.map((p, i) => { const b = (S.ban[p.name] || []).includes(sheetName);
    return `<button class="sm ${b ? '' : 'danger'}" data-b="${i}">${b ? '✅ 恢復：' : '🚫 不用在：'}${esc(p.name)}</button>` }).join('');
  document.body.appendChild(pop);
  pop.onclick = e => { const i = e.target.dataset.b; if (i == null) return; const p = use[+i], arr = S.ban[p.name] || (S.ban[p.name] = []);
    if (arr.includes(sheetName)) { S.ban[p.name] = arr.filter(n => n !== sheetName); L(`恢復：${p.name} 可以用 ${sheetName}`) } else { arr.push(sheetName); L(`設定：${p.name} 不用 ${sheetName}（客戶說不能用）`) }
    save(); pop.remove(); drawOut() };
  setTimeout(() => document.addEventListener('click', function off() { pop.remove(); document.removeEventListener('click', off) }), 0);
}
/** 一片排好之後：要做的數量要幾片、多出幾個、庫存夠不夠、可以怎麼跟客戶談 */
function sheetsNeeded(r, sheet, use) {
  const stock = !(+sheet.stock > 0) ? Infinity : +sheet.stock;
  const stockTxt = stock === Infinity ? '庫存不限' : `庫存 ${stock} 片`;
  let h = '';
  // 進階：指定數量／至少
  const need = p => S.mode === 'qty' ? p.qty : p.min;
  const rows = use.map(p => { const per = r.counts[p.id] || 0, n = need(p) || 0; return { p, per, n, k: n && per ? Math.ceil(n / per) : n ? Infinity : 0 } });
  const K = Math.max(0, ...rows.map(x => x.k));
  if (!rows.some(x => x.n)) return `<table style="margin-top:8px"><tr><th>零件</th><th class="n">一片放</th></tr>${rows.map((x, i) => `<tr><td><span style="color:${COLORS[i % COLORS.length]}">■</span> ${esc(x.p.name)}</td><td class="n"><b>${x.per}</b></td></tr>`).join('')}</table><div class="mut" style="font-size:12.5px">沒填數量 → 照 1:1 塞滿一片</div>`;
  h += `<table style="margin-top:8px"><tr><th>零件</th><th class="n">一片放</th><th class="n">${S.mode === 'qty' ? '需求' : '至少'}</th><th class="n">要幾片</th><th class="n">做得出</th><th class="n">多出</th></tr>
   ${rows.map((x, i) => `<tr><td><span style="color:${COLORS[i % COLORS.length]}">■</span> ${esc(x.p.name)}</td><td class="n"><b>${x.per}</b></td><td class="n">${x.n}</td>
     <td class="n">${x.k === Infinity ? '<span style="color:var(--bad)">放不下</span>' : x.k || '—'}</td><td class="n">${x.k && x.k !== Infinity ? x.k * x.per : '—'}</td><td class="n">${x.k && x.k !== Infinity && x.k * x.per - x.n ? '+' + (x.k * x.per - x.n) : '—'}</td></tr>`).join('')}</table>`;
  if (K === Infinity) h += '<div class="msg w">⚠ 有零件一片都放不下：換大一點的板材，或多勾幾種板材再排一次。</div>';
  else if (K > 1) h += `<div class="msg i">一片排不完 → <b>要 ${K} 片</b>（${stockTxt}${K > stock ? `，<b style="color:var(--bad)">不夠 ${K - stock} 片</b>` : stock === Infinity ? '' : ' ✓'}）</div>`;
  return h;
}
/** 預覽的兩個切換：實際範圍（虛線框）、疊合板材（其他勾的板材從左下角疊上來） */
const VIEW = { ext: false, ovl: false };
const OVL_C = ['#ffb020', '#43d9ff', '#b98cff', '#7ee081', '#ff7aa8'];
function redrawPrev() {
  if (!S.result) return; const { r, sheet } = S.result;
  $('#prev').innerHTML = svgLayout(r, sheet, S.parts.filter(p => p.use), false, 0, VIEW);
  $('#tgExt').classList.toggle('on', VIEW.ext); $('#tgOvl').classList.toggle('on', VIEW.ovl);
}
function svgLayout(r, sheet, use, light, px, ov) {
  const others = ov && ov.ovl ? S.sheets.filter(s => s.on !== false && !s.hide && s.name !== sheet.name) : [];
  const pad = 4, L = Math.max(sheet.L, ...others.map(s => +s.L)), W = Math.max(sheet.W, ...others.map(s => +s.W)), b = sheet.border || 0, fs = Math.max(L, W) / 45;
  const sL = sheet.L, sW = sheet.W;
  let g = `<rect x="0" y="${-sW}" width="${sL}" height="${sW}" fill="${light ? '#fff' : '#1b232d'}" stroke="${light ? '#333' : '#5a6676'}" stroke-width=".6"/>`;
  if (b) g += `<path d="M0,${-sW}h${sL}v${sW}h${-sL}z M${b},${-sW + b}v${sW - 2 * b}h${sL - 2 * b}v${-(sW - 2 * b)}z" fill="#ff4d6d22" fill-rule="evenodd"/>`;
  for (const pl of r.placements) { const { p, loops } = placed(pl); const c = COLORS[use.findIndex(q => q.id === p.id) % COLORS.length];
    g += `<path d="${loops.map(l => 'M' + l.map(([x, y]) => `${x.toFixed(2)},${(-y).toFixed(2)}`).join('L') + 'Z').join(' ')}" fill="${c}33" fill-rule="evenodd" stroke="${c}" stroke-width=".4"/>` }
  if (ov && ov.ext && r.placements.length) {        // 實際範圍：零件最右、最上 → 進位到 5 的倍數
    let mx = 0, my = 0; for (const pl of r.placements) for (const l of placed(pl).loops) for (const [x, y] of l) { if (x > mx) mx = x; if (y > my) my = y }
    const ex = Math.ceil(mx / 5) * 5, ey = Math.ceil(my / 5) * 5;
    g += `<rect x="0" y="${-ey}" width="${ex}" height="${ey}" fill="none" stroke="#fff" stroke-width="${fs / 8}" stroke-dasharray="${fs / 2} ${fs / 3}"/><text x="${ex - fs * .3}" y="${-ey + fs * 1.1}" text-anchor="end" font-size="${fs}" fill="#fff" style="paint-order:stroke;stroke:#000;stroke-width:${fs / 5}">實際 ${ex}×${ey}</text>`;
  }
  others.forEach((s, k) => { const c = OVL_C[k % OVL_C.length];       // 疊合：從左下角疊上來
    g += `<rect x="0" y="${-s.W}" width="${s.L}" height="${s.W}" fill="${c}10" stroke="${c}" stroke-width="${fs / 7}"/><text x="${s.L - fs * .3}" y="${-s.W - fs * .3}" text-anchor="end" font-size="${fs}" fill="${c}">${esc(s.name)}</text>` });
  if (others.length) g += `<text x="${sL - fs * .3}" y="${-sW - fs * .3}" text-anchor="end" font-size="${fs}" fill="#c4cdd8">${esc(sheet.name)}（現在）</text>`;
  const top = others.length ? fs * 1.4 : 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" ${px ? `width="${px}" height="${Math.round(px * (W + 2 * pad) / (L + 2 * pad))}" ` : ''}viewBox="${-pad} ${-W - pad - top} ${L + 2 * pad} ${W + 2 * pad + top}">${g}</svg>`;
}
function layoutDxf(lay = S.result) {
  const { r, sheet } = lay; const o = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES'];
  const poly = (pts, layer) => { o.push('0', 'LWPOLYLINE', '8', layer, '90', String(pts.length), '70', '1'); for (const [x, y] of pts) o.push('10', x.toFixed(4), '20', y.toFixed(4)) };
  poly([[0, 0], [sheet.L, 0], [sheet.L, sheet.W], [0, sheet.W]], 'SHEET');
  for (const pl of r.placements) { const { p, loops } = placed(pl); const lay = (p.name.replace(/[^A-Za-z0-9_-]/g, '') || 'PART').slice(0, 30); loops.forEach(l => poly(l, lay)) }
  o.push('0', 'ENDSEC', '0', 'EOF'); return o.join('\r\n') + '\r\n';
}
/** 轉出用的 PDF：上面寫訂單／板材／數量，下面是排版圖（白底）。一種板材一頁（橫的或直的看板材）。回傳 base64 */
async function layoutPdf(lay, rec) { return layoutPdfMulti([{ lay }], rec) }
async function pdfPage(lay, rec, k, foot) {
  const { r, sheet } = lay, use = S.parts.filter(p => p.use), PX = 2400, head = foot ? 200 : 150;
  const svg = svgLayout(r, sheet, use, true, PX), img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await img.decode();
  const cv = document.createElement('canvas'); cv.width = PX; cv.height = img.height + head; const c = cv.getContext('2d');
  c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.fillStyle = '#111';
  const F = '"Microsoft JhengHei", "Noto Sans CJK TC", sans-serif';
  c.font = `bold 44px ${F}`; c.fillText(`${rec.name}${rec.cust ? '　' + rec.cust : ''}　${rec.date}${k ? `　　${sheet.name} ×${k} 片` : ''}`, 20, 56);
  c.font = `34px ${F}`;
  c.fillText(`${sheet.name}（${sheet.L}×${sheet.W}，外圍 ${sheet.border || 0}）　一片 ${r.total} 個　${use.map(p => `${p.name} ${r.counts[p.id] || 0}`).join('、')}　刀具 Ø${S.tool}　間距 ${S.sp}`, 20, 120);
  if (foot) { c.font = `bold 34px ${F}`; c.fillText(foot, 20, 176) }
  c.drawImage(img, 0, head);
  return { bin: atob(cv.toDataURL('image/jpeg', 0.9).split(',')[1]), w: cv.width, h: cv.height };
}
/** items: [{lay, k}] → 一個 PDF、一種板材一頁 */
async function layoutPdfMulti(items, rec, foot) {
  const pages = []; for (const it of items) pages.push(await pdfPage(it.lay, rec, it.k, foot));
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', ''];
  const kids = [];
  pages.forEach((pg, n) => {
    const land = pg.w >= pg.h, PW = land ? 842 : 595, PH = land ? 595 : 842, m = 24, sc = Math.min((PW - 2 * m) / pg.w, (PH - 2 * m) / pg.h);
    const dw = (pg.w * sc).toFixed(2), dh = (pg.h * sc).toFixed(2), x = ((PW - dw) / 2).toFixed(2), y = (PH - m - dh).toFixed(2);
    const cs = `q ${dw} 0 0 ${dh} ${x} ${y} cm /Im0 Do Q`, pid = objs.length + 1;
    kids.push(`${pid} 0 R`);
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 ${pid + 1} 0 R >> >> /Contents ${pid + 2} 0 R >>`,
      `<< /Type /XObject /Subtype /Image /Width ${pg.w} /Height ${pg.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pg.bin.length} >>\nstream\n${pg.bin}\nendstream`,
      `<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`);
  });
  objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'; const off = [];
  objs.forEach((o, i) => { off.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n` });
  const xr = out.length; out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + off.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xr}\n%%EOF\n`;
  return btoa(out);      // out 每個字都是 0～255（JPEG 是 atob 出來的位元組）
}
/** 簡單的 ZIP（不壓縮）：files [{name, data: 字串}] → Uint8Array */
function makeZip(files) {
  const enc = new TextEncoder(), T = makeZip.T || (makeZip.T = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 }));
  const crc = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0 };
  const parts = [], cen = []; let off = 0;
  const u16 = n => [n & 255, (n >>> 8) & 255], u32 = n => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
  for (const f of files) {
    const nm = enc.encode(f.name), d = enc.encode(f.data), c = crc(d);
    const head = [...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(c), ...u32(d.length), ...u32(d.length), ...u16(nm.length), ...u16(0)];
    parts.push(new Uint8Array([0x50, 0x4b, 3, 4, ...head]), nm, d);
    cen.push(new Uint8Array([0x50, 0x4b, 1, 2, ...u16(20), ...head, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), nm);
    off += 30 + nm.length + d.length;
  }
  const cl = cen.reduce((a, b) => a + b.length, 0);
  const end = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(files.length), ...u16(files.length), ...u32(cl), ...u32(off), 0, 0]);
  const all = [...parts, ...cen, end], out = new Uint8Array(all.reduce((a, b) => a + b.length, 0)); let p = 0; for (const b of all) { out.set(b, p); p += b.length } return out;
}
/** 網頁版下載：照「怎麼下板」第一名（例如 A 板 ×9 ＋ B 板 ×8），每種板材排一次 → PDF 一種板一頁、DXF 一種板一個檔（好幾個就打包成 ZIP） */
async function webLays() {
  const plan = S.cmpNeed && S.lastPlans && (S.lastPlans[S.planPick || 0] || S.lastPlans[0]);
  if (!plan || !plan.use.length) return [{ lay: S.result, k: 0 }];
  const J = jobFor(), out = [];
  for (const x of plan.use) {
    const sheet = S.sheets.find(s => s.name === x.name); if (!sheet) continue;
    let lay = S.result && S.result.sheet.name === x.name ? S.result : null;
    if (!lay) { const r = await run({ job: 'nest', parts: J.ps, sheet, opt: J.opt }); if (!r.ok) throw new Error(r.message || '排版失敗'); lay = { r: r.result, sheet, parts: J.ps } }
    out.push({ lay, k: x.k });
  }
  return out;
}
const layName = it => `PlateNest_${it.lay.sheet.name.replace(/[^\w一-鿿-]+/g, '_')}${it.k ? '_x' + it.k : ''}`;
function dlBlob(u8, name, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([u8], { type })); a.download = name; a.click() }
async function histFile(h, kind) {
  const f = await storeGet('f_' + h.id, null); if (!f) return alert('找不到這筆的檔案');
  const nm = `${h.name.replace(/[^\w一-鿿-]+/g, '_')}_${h.date.slice(0, 10)}`;
  if (kind === 'dxf') dl(f.dxf, nm + '.dxf', 'application/dxf');
  else { const b = atob(f.pdf), u8 = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u8[i] = b.charCodeAt(i); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([u8], { type: 'application/pdf' })); a.download = nm + '.pdf'; a.click() }
  L(`歷史：下載 ${h.name} ${kind.toUpperCase()}`);
}
function report() {
  const { r, sheet } = S.result; const use = S.parts.filter(p => p.use);
  return [`PlateNest 排版報告　${new Date().toLocaleString()}`, `板材：${sheet.name} ${sheet.L}×${sheet.W}（外圍不能用 ${sheet.border || 0} mm）`, `刀具 Ø${S.tool}、間距 ${S.sp}`,
    `放了 ${r.total} 個${S.mode === 'set' && unitName() === '套' ? `（${r.sets} 整套）` : ''}`, '', ...use.map(p => `${p.name}：${r.counts[p.id] || 0} 個${r.unplaced[p.id] ? `（放不下 ${r.unplaced[p.id]}）` : ''}`), '',
    ...r.placements.map((pl, i) => `${i + 1}. ${S.parts.find(q => q.id === pl.id).name}  X${pl.x.toFixed(3)} Y${pl.y.toFixed(3)}  轉 ${(pl.angle + pl.rot) % 360}°`)].join('\r\n');
}
const fname = () => `PlateNest_${(S.result.sheet.name || 'sheet').replace(/[^\w一-鿿-]+/g, '_')}_${S.result.r.total}`;
function dl(text, name, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click() }

/* 讓 EXE 知道視窗還開著（關掉視窗 → 程式自己結束） */
/** 網頁版：手機切到別的 App 再回來，瀏覽器可能把頁面重新載入 → 先把這一筆（零件、結果）存在這個分頁裡，回來時接著用。
 *  自己按「重新整理」還是全新的。分頁關掉就沒了，不會留在手機上。 */
const SESS_KEYS = ['parts', 'files', 'compare', 'result', 'cmpNeed', 'cmpUnit', 'cmpRatio', 'cmpNeat', 'cur', 'neatLvl', 'lastPlans', 'planPick'];
function sessSave(how) {
  if (!WEB || !S.parts.length) { try { sessionStorage.removeItem('pn_sess') } catch (e) { } return }
  const o = { how, t: Date.now() }; for (const k of SESS_KEYS) o[k] = S[k];
  try { sessionStorage.setItem('pn_sess', JSON.stringify(o)) }
  catch (e) {     // 太大（STEP 檔很大）：不存原始檔，只存零件和結果
    try { const f = {}; for (const [k, v] of Object.entries(S.files)) f[k] = Object.assign({}, v, { text: '' }); o.files = f; sessionStorage.setItem('pn_sess', JSON.stringify(o)) } catch (e2) { } }
}
function sessLoad() {
  let nav = ''; try { nav = performance.getEntriesByType('navigation')[0].type } catch (e) { }
  let o = null; try { o = JSON.parse(sessionStorage.getItem('pn_sess') || 'null') } catch (e) { }
  // 自己按重新整理：關掉頁面（pagehide）後幾秒內就重新載入 → 全新。切到別的 App 很久之後被瀏覽器重新載入 → 接回去
  if (o && nav === 'reload' && !document.wasDiscarded && o.how === 'unload' && Date.now() - o.t < 8000) { try { sessionStorage.removeItem('pn_sess') } catch (e) { } return }
  if (!o || !o.parts || !o.parts.length) return;
  for (const k of SESS_KEYS) if (k in o) S[k] = o[k];
  uid = Math.max(uid, ...Object.keys(S.files || {}).map(k => +k.slice(1) || 0));
  if (S.result && S.result.sheet) { const i = S.sheets.findIndex(x => x.name === S.result.sheet.name); if (i >= 0) S.cur = i }
  L('網頁版：接回上一筆（' + S.parts.length + ' 個零件）'); drawParts(); drawSheets(); drawNeat(); if (S.compare || S.result) drawOut();
}
if (WEB) { let unloading = false; addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && !unloading) sessSave('hide') }); addEventListener('pagehide', () => { unloading = true; sessSave('unload') }); addEventListener('pageshow', () => { unloading = false }); sessLoad() }
if (!WEB && location.protocol.startsWith('http')) setInterval(() => fetch('/ping').catch(() => { }), 4000);

/* ------------------------------------------------------------ 📐 調整角度（放大的零件＋半透明量角器＋細調） */
function angleDlg(p) {
  const orig = +p.angle || 0; let ang = orig;
  const VW = 640, VH = 440, cx = VW / 2, cy = VH / 2 - 20;
  const [x0, y0, x1, y1] = p.bbox, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const k = Math.min(VW * 0.72, VH * 0.72) / Math.hypot(x1 - x0, y1 - y0);        // 用對角線算比例：怎麼轉都不會超出畫面
  const DR = 560, DX = cx, DY = VH + DR - 64;                                     // 量角器：很大的圓，只露出底下一段約 30° 的弧
  const md = document.createElement('div'); md.className = 'modal';
  md.innerHTML = `<div class="box"><div class="row" style="justify-content:space-between"><h2 style="margin:0">📐 調整角度：${esc(p.name)}</h2><button class="sm" id="agX">✕</button></div>
   <div class="mut" style="font-size:12.5px;margin:4px 0">在圖上左右拖動轉盤粗調，用按鈕或滾輪細調。虛線框越小＝越正。</div>
   <svg id="agV" viewBox="0 0 ${VW} ${VH}" style="width:100%;background:#0b0f14;border-radius:12px;touch-action:none;user-select:none;cursor:grab"></svg>
   <div class="row" style="justify-content:center;margin-top:8px">
    <button data-d="-1">−1°</button><button data-d="-0.1">−0.1°</button>
    <input id="agN" style="width:90px;text-align:center;font-size:18px;font-weight:700"><span>°</span>
    <button data-d="0.1">+0.1°</button><button data-d="1">+1°</button></div>
   <div class="row" style="justify-content:center;margin-top:8px"><button id="agAuto" class="acc">✨ 自動擺正</button><button data-d="90">↺ 轉 90°</button><button id="agZero">歸零</button></div>
   <div class="row" style="justify-content:flex-end;margin-top:10px"><button id="agCancel">取消</button><button class="acc" id="agOk">✅ 確定</button></div></div>`;
  document.body.appendChild(md);
  const V = $('#agV', md), N = $('#agN', md);
  const norm = a => { a = ((a + 180) % 360 + 360) % 360 - 180; a = Math.round(a * 1000) / 1000; return a === 0 ? 0 : a };
  function draw() {
    const R = p.loops.map(l => Nest.rotPts(l.map(([x, y]) => [x - mx, y - my]), ang).map(([x, y]) => [cx + x * k, cy - y * k]));
    const O = R[p.outer], xs = O.map(q => q[0]), ys = O.map(q => q[1]);
    const bx0 = Math.min(...xs), bx1 = Math.max(...xs), by0 = Math.min(...ys), by1 = Math.max(...ys);
    let g = '';
    for (let x = cx % 40; x < VW; x += 40) g += `<line x1="${x}" y1="0" x2="${x}" y2="${VH}" stroke="#ffffff0d"/>`;
    for (let y = cy % 40; y < VH; y += 40) g += `<line x1="0" y1="${y}" x2="${VW}" y2="${y}" stroke="#ffffff0d"/>`;
    g += `<line x1="0" y1="${cy}" x2="${VW}" y2="${cy}" stroke="#43d9ff33"/><line x1="${cx}" y1="0" x2="${cx}" y2="${VH}" stroke="#43d9ff33"/>`;
    g += R.map((l, i) => `<polygon points="${l.map(q => q.map(v => v.toFixed(1)).join(',')).join(' ')}" fill="${i === p.outer ? '#c4cdd826' : '#0b0f14'}" stroke="#e8ecf2" stroke-width="1.3"/>`).join('');
    g += `<rect x="${bx0}" y="${by0}" width="${bx1 - bx0}" height="${by1 - by0}" fill="none" stroke="#f0ad4e" stroke-dasharray="6 5"/>`;
    const bw = (bx1 - bx0) / k, bh = (by1 - by0) / k;
    g += `<text x="12" y="22" fill="#f0ad4e" font-size="14">外框 ${bw.toFixed(2)} × ${bh.toFixed(2)} mm</text>`;
    // 轉盤（半透明蓋在零件上）：刻度跟著角度轉，中間的指針不動；只有刻度、沒有數字
    let d = `<defs><linearGradient id="agF" x1="0" x2="1"><stop offset="0" stop-color="#0b0f14" stop-opacity="1"/><stop offset=".18" stop-color="#0b0f14" stop-opacity="0"/><stop offset=".82" stop-color="#0b0f14" stop-opacity="0"/><stop offset="1" stop-color="#0b0f14" stop-opacity="1"/></linearGradient></defs><g opacity=".85">`;
    d += `<path d="M${DX - DR * Math.sin(.3)},${DY - DR * Math.cos(.3)} A${DR},${DR} 0 0 1 ${DX + DR * Math.sin(.3)},${DY - DR * Math.cos(.3)}" fill="none" stroke="#43d9ff55" stroke-width="1"/>`;
    const a0 = Math.floor(ang * 10) / 10;
    for (let t10 = Math.round((a0 - 17) * 10); t10 <= Math.round((a0 + 17) * 10); t10++) {
      const t = t10 / 10; if (Math.abs(t10 % 5) !== 0) continue;           // 每 0.5° 一條
      const rel = (t - ang) * Math.PI / 180, big = t10 % 50 === 0, mid = t10 % 10 === 0;
      const L = big ? 22 : mid ? 13 : 6, sx = DX + Math.sin(rel) * DR, sy = DY - Math.cos(rel) * DR, ex = DX + Math.sin(rel) * (DR + L), ey = DY - Math.cos(rel) * (DR + L);
      d += `<line x1="${sx.toFixed(1)}" y1="${sy.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke="${t10 === 0 ? '#45d483' : '#c4cdd8'}" stroke-width="${big ? 1.6 : mid ? 1 : .6}" stroke-linecap="round"/>`;
    }
    d += `<rect x="0" y="${DY - DR - 30}" width="${VW}" height="${VH - (DY - DR - 30)}" fill="url(#agF)"/>`;
    d += `<path d="M${DX},${DY - DR - 2} l-7,-12 h14 z" fill="#e51e63"/><line x1="${DX}" y1="${DY - DR - 2}" x2="${DX}" y2="${DY - DR + 30}" stroke="#e51e63" stroke-width="2"/></g>`;
    V.innerHTML = g + d;
    if (document.activeElement !== N) N.value = ang;
  }
  const set = a => { ang = norm(a); draw() };
  // 拖：在圖上按住左右拖 → 轉盤跟著手指（往右拖＝刻度往右＝角度變小）
  let drag = null;
  const ux = e => { const r = V.getBoundingClientRect(); return (e.clientX - r.left) * VW / r.width };
  V.onpointerdown = e => { drag = { x: ux(e), a: ang }; V.setPointerCapture(e.pointerId); V.style.cursor = 'grabbing' };
  let lastDeg = null;
  V.onpointermove = e => { if (!drag) return; const dx = ux(e) - drag.x; set(Math.round((drag.a - dx / DR * 180 / Math.PI) * 10) / 10); N.value = ang;
    const dg = Math.floor(ang); if (lastDeg !== null && dg !== lastDeg && navigator.vibrate) { try { navigator.vibrate(dg % 5 === 0 ? 14 : 6) } catch (er) { } } lastDeg = dg };   // 手機／平板：每過 1° 震一下（噠噠噠），每 5° 重一點
  V.onpointerup = V.onpointercancel = () => { drag = null; V.style.cursor = 'grab' };
  V.addEventListener('wheel', e => { e.preventDefault(); set(ang + (e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 1 : 0.1)) }, { passive: false });
  $$('[data-d]', md).forEach(b => b.onclick = () => set(ang + parseFloat(b.dataset.d)));
  N.oninput = () => { const v = num(N.value); if (isFinite(v)) { ang = norm(v); draw() } };
  N.addEventListener('wheel', e => { e.preventDefault(); set(ang + (e.deltaY < 0 ? 0.1 : -0.1)); N.value = ang }, { passive: false });
  $('#agAuto', md).onclick = () => { set(Nest.autoSquare(p.loops[p.outer])); N.value = ang; L(`${p.name}：自動擺正 → ${ang}°`) };
  $('#agZero', md).onclick = () => { set(0); N.value = 0 };
  const close = () => { md.remove(); document.removeEventListener('keydown', key) };
  const key = e => { if (e.key === 'Escape') close() };
  document.addEventListener('keydown', key);
  $('#agX', md).onclick = $('#agCancel', md).onclick = close;
  md.onclick = e => { if (e.target === md) close() };
  $('#agOk', md).onclick = () => { p.angle = ang; if (ang !== orig) L(`${p.name}：角度 ${orig}° → ${ang}°`); close(); drawParts() };
  draw(); N.value = ang;
}


/* ------------------------------------------------------------ 分頁：排版報價／歷史訂單／設定 */
function showPage(pg) {
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.pg === pg));
  $$('.page').forEach(x => x.hidden = x.id !== pg);
  if (pg === 'pgSet') drawSettings(); if (pg === 'pgHist') drawHistory(); if (pg === 'wrap') drawSheets();
  try { sessionStorage.setItem('pn_page', pg) } catch (e) { }
}
$$('#tabs button').forEach(b => b.onclick = () => showPage(b.dataset.pg));

/* ⚙ 設定：完整的板材庫存表。左邊 ☰ 按住拖曳排順序；單價、庫存下面各有一格「日期」（手動填，例如 2026/06/01） */
const SCOL = [['drag', ''], ['hide', '第一頁顯示'], ['name', '名稱', 120], ['note', '備註', 110], ['L', '長 X', 58], ['W', '寬 Y', 58], ['t', '厚度', 46], ['mat', '材質', 70], ['border', '外圍', 44], ['price', '單價（一片）', 80], ['stock', '庫存（空白＝不限）', 66]];
/** 日期：照年月日排，例如 2026/06/01（打 20260601、2026-6-1 也可以） */
function fmtDate(v) {
  v = String(v || '').trim(); if (!v) return '';
  let m = v.match(/^(\d{4})\D*(\d{1,2})\D*(\d{1,2})$/) || v.match(/^(\d{4})(\d{2})(\d{2})$/);
  return m ? `${m[1]}/${String(m[2]).padStart(2, '0')}/${String(m[3]).padStart(2, '0')}` : v;
}
function drawSettings() {
  const cell = (s, i, k, w) => {
    const inp = `<input data-ss="${k}" data-i="${i}" value="${esc(s[k] ?? '')}" ${k === 'stock' ? 'data-spin="1" data-min="0" placeholder="不限"' : k === 'price' ? 'placeholder="—"' : ''} style="width:${w}px">`;
    if (k !== 'price' && k !== 'stock') return `<td>${inp}</td>`;
    return `<td>${inp}<input data-sd="${k}Date" data-i="${i}" value="${esc(s[k + 'Date'] || '')}" placeholder="日期" class="dt"></td>`;
  };
  $('#setSheets').innerHTML = `<tr>${SCOL.map(c => `<th>${c[1]}</th>`).join('')}<th></th></tr>` + S.sheets.map((s, i) => `<tr data-r="${i}" style="${s.hide ? 'opacity:.55' : ''}">${SCOL.map(([k, , w]) =>
      k === 'drag' ? `<td class="drag" data-drag="${i}" title="按住拖曳，排順序">☰</td>`
    : k === 'hide' ? `<td style="text-align:center"><input type="checkbox" data-hide="${i}" ${s.hide ? '' : 'checked'}></td>`
    : cell(s, i, k, w)).join('')}
    <td><button class="sm ghost" data-sdel="${i}" title="刪除">🗑</button></td></tr>`).join('');
  $$('#setSheets input[data-hide]').forEach(e => e.onchange = () => { S.sheets[+e.dataset.hide].hide = !e.checked; if (S.sheets.every(x => x.hide)) { S.sheets[+e.dataset.hide].hide = false; alert('至少要有一種板材顯示在第一頁') } fixCur(); save(); drawSettings() });
  $$('#setSheets input[data-ss]').forEach(e => e.onchange = () => { const s = S.sheets[+e.dataset.i], k = e.dataset.ss;
    s[k] = ['name', 'mat', 'note'].includes(k) ? e.value : k === 'stock' ? stockVal(e) : (k === 'price' || k === 't') ? (e.value.trim() === '' ? '' : Math.max(0, num(e.value) || 0)) : num(e.value) || 0; save() });
  $$('#setSheets input[data-sd]').forEach(e => e.onchange = () => { const s = S.sheets[+e.dataset.i]; e.value = s[e.dataset.sd] = fmtDate(e.value); save() });
  $$('#setSheets [data-sdel]').forEach(b => b.onclick = () => { const i = +b.dataset.sdel; if (S.sheets.length < 2) return alert('至少要留一種板材');
    if (!confirm(`刪除板材「${S.sheets[i].name}」？（只是用不到的話，可以把「第一頁顯示」取消就好）`)) return; L(`設定：刪除板材 ${S.sheets[i].name}`); S.sheets.splice(i, 1); fixCur(); save(); drawSettings() });
  // ☰ 拖曳排順序（滑鼠按住拖；手機長按 0.3 秒再拖）
  $$('#setSheets [data-drag]').forEach(h => h.onpointerdown = e => {
    e.preventDefault(); const from = +h.dataset.drag, tbl = $('#setSheets'), rows = () => $$('#setSheets tr[data-r]');
    let started = e.pointerType === 'mouse', to = from, timer = 0;
    const row = rows()[from];
    const start = () => { started = true; row.classList.add('dragging') };
    if (!started) timer = setTimeout(start, 300); else start();
    const move = ev => {
      if (!started) return; ev.preventDefault();
      const rs = rows(); to = rs.length - 1;
      for (let j = 0; j < rs.length; j++) { const b = rs[j].getBoundingClientRect(); if (ev.clientY < b.top + b.height / 2) { to = j; break } }
      rs.forEach((r, j) => r.classList.toggle('dropAbove', j === to && to !== from && to !== from + 1));
      if (to === rs.length - 1 && ev.clientY > rs[to].getBoundingClientRect().bottom - 4) { rs.forEach(r => r.classList.remove('dropAbove')); rs[to].classList.add('dropBelow'); to = rs.length } else rs.forEach(r => r.classList.remove('dropBelow'));
    };
    const up = () => {
      clearTimeout(timer); document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up);
      if (!started) return;
      const curName = S.sheets[S.cur] && S.sheets[S.cur].name;
      if (to !== from && to !== from + 1) { const [m] = S.sheets.splice(from, 1); S.sheets.splice(to > from ? to - 1 : to, 0, m); L(`設定：板材「${m.name}」移到第 ${(to > from ? to - 1 : to) + 1} 個`) }
      S.cur = Math.max(0, S.sheets.findIndex(x => x.name === curName)); save(); drawSettings();
    };
    document.addEventListener('pointermove', move, { passive: false }); document.addEventListener('pointerup', up);
  });
  spinify($('#setSheets'));
  drawSetMore();
}
function fixCur() { if (!S.sheets[S.cur] || S.sheets[S.cur].hide) S.cur = Math.max(0, S.sheets.findIndex(x => !x.hide)) }
$('#setAdd').onclick = () => { S.sheets.push({ name: '新板材', L: 300, W: 200, border: 0, on: true, price: '', stock: '', t: '', mat: '', note: '' }); save(); drawSettings() };
/* ------------------------------------------------------------ 🛠 加工估算（Contour：同一把刀沿外框和孔切） */
const MACH0 = { feed: 1200, step: 1, plunge: 3, setup: 5, thick: 2 };      // 固定的估算標準（使用者：不用給人調，跟師傅差一個固定倍數，靠回填報價學）
S.mach = Object.assign({}, MACH0);
const perim = l => { let s = 0; for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length]; s += Math.hypot(b[0] - a[0], b[1] - a[1]) } return s };
/** 一個零件切一次要幾分鐘：所有圖形（外框＋孔、槽）周長 × 刀數 ÷ 進給 ＋ 每個圖形每刀的下刀時間 */
function partMin(p, sheet) {
  const t = +p.thickness || +(sheet && sheet.t) || S.mach.thick, passes = Math.max(1, Math.ceil(t / Math.max(0.05, S.mach.step)));
  const L = p.loops.reduce((a, l) => a + perim(l), 0);
  return L * passes / Math.max(1, S.mach.feed) + p.loops.length * passes * S.mach.plunge / 60;
}
/** 一「單位」（一套或一個）要幾分鐘 */
function unitMin(sheet) {
  const use = S.parts.filter(p => p.use);
  if (S.mode === 'set') return use.reduce((a, p) => a + partMin(p, sheet) * (p.ratio || 0), 0);
  return use.length ? use.reduce((a, p) => a + partMin(p, sheet), 0) / use.length : 0;
}
const fmtMin = m => m >= 60 ? `${Math.floor(m / 60)} 小時 ${Math.round(m % 60)} 分` : `${m.toFixed(m < 10 ? 1 : 0)} 分`;
function drawSetMore() {
  $('#setMore').innerHTML = `<h2>🛠 加工時間怎麼估</h2><div class="mut" style="font-size:13px;line-height:1.7">程式用同一套固定的標準估「機台跑多久」（沿外框和孔切）。這個時間跟師傅實際的時間會差一個固定的倍數，
   所以只要在「📜 歷史訂單」回填廠商的報價，程式就會學出「估的時間 → 實際價錢」的換算，越填越準。<br>
   轉出時可以勾「此件為廠商帶料」：廠商帶料和自己買料的報價分開學、分開估。</div>`;
}
/* ------------------------------------------------------------ 存檔（電腦上的 store；沒有電腦時存在這個瀏覽器） */
async function storeGet(name, def) {
  if (!WEB && location.protocol.startsWith('http')) { try { const r = await fetch('/api/store/' + name, { cache: 'no-store' }); if (r.ok) { const j = await r.json(); return j == null ? def : j } } catch (e) { } }
  return LS.get('store_' + name, def);
}
async function storeSet(name, v) {
  if (!WEB && location.protocol.startsWith('http')) { try { const r = await fetch('/api/store/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(v) }); if (r.ok) return } catch (e) { } }
  try { localStorage.setItem('app_store_' + name, JSON.stringify(v)) } catch (e) { }
}

/* ------------------------------------------------------------ 估價：材料費＋估的分鐘 ×「每分鐘多少錢」（從回填的廠商報價學） */
let HIST = [];
/** 每分鐘多少錢：只用同一種（廠商帶料／自己買料）的回填報價學 */
function priceModel(vm) {
  const rows = HIST.filter(h => !!h.vendorMat === !!vm && h.actual && +h.actual.price > 0 && h.estMin > 0).map(h => h.actual.price / h.estMin).filter(r => isFinite(r) && r > 0).sort((a, b) => a - b);
  if (rows.length < 3) return { n: rows.length };
  const q = f => rows[Math.min(rows.length - 1, Math.max(0, Math.round(f * (rows.length - 1))))];
  return { n: rows.length, lo: q(0.2), mid: q(0.5), hi: q(0.8) };
}
/** 估價：廠商帶料＝報價已經含板材；自己買料＝報價只有加工，板材費另外列 */
function estPrice(min, mat, vm) {
  const m = priceModel(vm), kind = vm ? '廠商帶料' : '自己買料';
  const matTxt = !vm && mat ? `（板材費 ${Math.round(mat).toLocaleString()} 元另外算）` : '';
  if (!m.mid) return { txt: '—', note: `還不夠資料：「${kind}」的回填報價有 ${m.n} 筆，要 3 筆以上才估得出來${matTxt}` };
  const lo = Math.round(min * m.lo), hi = Math.round(min * m.hi);
  return { lo, hi, txt: lo === hi ? `${lo.toLocaleString()} 元` : `${lo.toLocaleString()} ～ ${hi.toLocaleString()} 元`, note: `根據 ${m.n} 筆「${kind}」回填${matTxt}` };
}
const nowStr = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}` };

/* ------------------------------------------------------------ 📤 轉出：再確認一次板材 → 估時間、估價 → 存進歷史訂單 */
/** cands：[{label, use:[{name（板材名）, k（幾片）, cap（一片幾個）}]}] */
function exportDlg(cands) {
  const u = S.cmpUnit || '個', need = S.cmpNeed || 0, lay = S.result;     // 數量：約成一套之後的套數（跟比較表一樣）
  const sheetsAll = S.sheets.filter(s => !s.hide);
  let ci = 0; const cur = () => cands[ci];
  const md = document.createElement('div'); md.className = 'modal';
  md.innerHTML = `<div class="box"><div class="row" style="justify-content:space-between"><h2 style="margin:0">📤 轉出</h2><button class="sm" id="exX">✕</button></div>
    <div class="row" style="margin-top:8px"><label class="f">訂單名稱<input id="exName" style="width:200px" placeholder="例如 某某車隊 12 月"></label><label class="f">備註<input id="exNote" style="width:200px" placeholder="可以不填，例如顏色"></label><label class="f">客戶<input id="exCust" style="width:140px"></label></div>
    <div class="mut" style="margin-top:8px">要做：${need ? `<b>${need}</b> ${u}` : '（沒填數量）'}　零件：${S.parts.filter(p => p.use).map(p => esc(p.name) + (S.mode === 'set' ? ' ×' + p.ratio : '')).join('、')}</div>
    <h2 style="margin-top:10px">用哪些板材（可以再調）</h2><div class="seg" id="exC">${cands.map((c, i) => `<button data-c="${i}">${esc(c.label)}</button>`).join('')}</div>
    <div id="exT" style="margin-top:8px"></div><div id="exE"></div>
    <label class="row" style="margin-top:8px"><input type="checkbox" id="exVm">此件為<b>廠商帶料</b>（不勾＝我們自己買料）</label>
    <div class="row" style="justify-content:flex-end;margin-top:10px"><button id="exCancel">取消</button><button class="acc" id="exOk">✅ 確認轉出</button></div></div>`;
  document.body.appendChild(md);
  const rows = () => sheetsAll.map(sh => { const x = cur().use.find(q => q.name === sh.name); return { sh, k: x ? x.k : 0, cap: x ? x.cap : capOf(sh.name) } });
  function capOf(name) { const c = (S.compare || []).find(c => c.sheet.name === name); return c ? (S.cmpRatio ? c.sets : c.count) : (S.result && S.result.sheet.name === name ? (S.cmpUnit === '套' ? S.result.r.sets : S.result.r.total) : 0) }
  let R = rows();
  function calc() {
    const made = R.reduce((a, r) => a + r.k * r.cap, 0), sheets = R.reduce((a, r) => a + r.k, 0);
    const mat = R.reduce((a, r) => a + r.k * (+r.sh.price || 0), 0), priced = R.every(r => !r.k || +r.sh.price > 0);
    const min = R.reduce((a, r) => a + r.k * r.cap * unitMin(r.sh), 0) + sheets * S.mach.setup;
    return { made, sheets, mat: priced ? mat : 0, min };
  }
  function draw() {
    $$('#exC button', md).forEach(b => b.classList.toggle('on', +b.dataset.c === ci));
    $('#exT', md).innerHTML = `<table><tr><th>板材</th><th class="n">一片幾${u}</th><th class="n">幾片</th><th class="n">做得出</th></tr>${R.map((r, i) => `<tr style="${r.k ? '' : 'opacity:.5'}"><td>${esc(r.sh.name)}${r.sh.on === false ? ' <span class="mut">（沒勾）</span>' : ''}</td><td class="n">${r.cap || '—'}</td>
      <td class="n"><input data-k="${i}" data-spin="1" data-min="0" value="${r.k}" style="width:56px" ${r.cap ? '' : 'disabled'}></td><td class="n">${r.k * r.cap}</td></tr>`).join('')}</table>`;
    spinify($('#exT', md));
    $$('#exT input[data-k]', md).forEach(e => e.oninput = () => { R[+e.dataset.k].k = Math.max(0, parseInt(e.value) || 0); drawE() });
    drawE();
  }
  function drawE() {
    const c = calc(), ep = estPrice(c.min, c.mat, $('#exVm', md).checked);
    $$('#exT tr', md).forEach((tr, i) => { if (i && R[i - 1]) tr.lastElementChild.textContent = R[i - 1].k * R[i - 1].cap; tr.style.opacity = i && !R[i - 1].k ? .5 : 1 });
    $('#exE', md).innerHTML = `<div class="kv" style="margin-top:8px"><div><small>共</small><span class="big">${c.sheets}</span> 片</div><div><small>做得出</small><span class="big">${c.made}</span> ${u}${need ? `<br><span class="mut">${c.made >= need ? (c.made - need ? '多出 ' + (c.made - need) : '剛好') : `<b style="color:var(--bad)">還差 ${need - c.made}</b>`}</span>` : ''}</div>
      <div><small>估加工時間</small><span class="big" style="font-size:20px">${fmtMin(c.min)}</span></div><div><small>估價</small><span class="big" style="font-size:20px">${ep.txt}</span><br><span class="mut" style="font-size:12px">${ep.note}</span></div></div>`;
  }
  $$('#exC button', md).forEach(b => b.onclick = () => { ci = +b.dataset.c; R = rows(); draw() });
  $('#exVm', md).onchange = () => drawE();
  const close = () => md.remove();
  $('#exX', md).onclick = $('#exCancel', md).onclick = close;
  $('#exOk', md).onclick = async () => {
    const c = calc(); if (!c.sheets) return alert('至少要用一片板材');
    const vm = $('#exVm', md).checked, ep = estPrice(c.min, c.mat, vm), d = new Date();
    const rec = { id: 'h' + d.getTime(), date: nowStr(), name: $('#exName', md).value.trim() || '（沒命名）', cust: $('#exCust', md).value.trim(), note: $('#exNote', md).value.trim(),
      unit: u, need, mode: S.mode, parts: S.parts.filter(p => p.use).map(p => ({ name: p.name, per: S.mode === 'set' ? p.ratio : S.mode === 'qty' ? p.qty : p.min, w: +(p.bbox[2] - p.bbox[0]).toFixed(2), h: +(p.bbox[3] - p.bbox[1]).toFixed(2), min: +partMin(p).toFixed(3) })),
      plan: R.filter(r => r.k).map(r => ({ sheet: r.sh.name, L: r.sh.L, W: r.sh.W, k: r.k, cap: r.cap, price: +r.sh.price || 0 })),
      made: c.made, sheets: c.sheets, estMin: +c.min.toFixed(2), estMat: c.mat, matPer: c.sheets ? c.mat / c.sheets : 0, est: ep.lo ? { lo: ep.lo, hi: ep.hi } : null, vendorMat: vm, actual: null, mach: Object.assign({}, S.mach, { tool: S.tool, sp: S.sp }) };
    $('#exOk', md).disabled = true; $('#exOk', md).textContent = '⏳ 產生 DXF、PDF…';
    if (lay) { try { const f = { sheet: lay.sheet.name, dxf: layoutDxf(lay), pdf: await layoutPdf(lay, rec) }; await storeSet('f_' + rec.id, f); rec.files = { sheet: lay.sheet.name, total: lay.r.total };
        await storeSet('p_' + rec.id, { layout: svgLayout(lay.r, lay.sheet, S.parts.filter(p => p.use)).replace(/(\d+\.\d)\d/g, '$1'), parts: S.parts.filter(p => p.use).map(p => ({ name: p.name, svg: thumb(p) })) }) } catch (e) { L('轉出檔案失敗：' + e.message) } }
    HIST = await storeGet('history', []); HIST.unshift(rec); await storeSet('history', HIST);
    L(`📤 轉出：${rec.name}（${rec.sheets} 片、做 ${rec.made} ${u}、估 ${fmtMin(rec.estMin)}、估價 ${ep.txt}）`);
    close();
    const dn = $('#exDone'); if (dn) { dn.innerHTML = `<div class="msg i" style="margin-top:8px">✅ 已轉出「${esc(rec.name)}」${rec.files ? '（DXF、PDF 已存）' : ''}　<button class="acc" id="goHist">📋 到訂單看、下載 →</button></div>`; $('#goHist').onclick = () => showPage('pgHist'); dn.scrollIntoView({ block: 'nearest' }) } else showPage('pgHist');
  };
  draw();
}
function exportReport(h) {
  return [`PlateNest 轉出　${h.date}`, `訂單：${h.name}${h.cust ? '　客戶：' + h.cust : ''}`, '', `要做：${h.need || '—'} ${h.unit}　做得出：${h.made} ${h.unit}`, '',
    '零件：', ...h.parts.map(p => `  ${p.name}　${p.w}×${p.h} mm　${h.mode === 'set' ? '每套 ' + p.per : '數量 ' + p.per}`), '',
    '板材：', ...h.plan.map(p => `  ${p.sheet}（${p.L}×${p.W}）× ${p.k} 片，一片 ${p.cap} ${h.unit}`), `  共 ${h.sheets} 片`, '',
    `${h.vendorMat ? '廠商帶料' : '自己買料'}`, `估加工時間：${fmtMin(h.estMin)}（程式的標準時間）`, `估價：${h.est ? h.est.lo + ' ～ ' + h.est.hi + ' 元' : '—'}`, h.note ? '\n備註：' + h.note : ''].join('\r\n');
}

/* ------------------------------------------------------------ 📜 歷史訂單：回填廠商報價、實際張數 → 估價越來越準 */
async function drawHistory() {
  HIST = await storeGet('history', []);
  const ms = [false, true].map(vm => { const m = priceModel(vm), k = vm ? '廠商帶料' : '自己買料'; return m.mid ? `${k}：每分鐘約 <b>${m.lo.toFixed(1)} ～ ${m.hi.toFixed(1)} 元</b>（${m.n} 筆）` : `${k}：回填 ${m.n} 筆，要 3 筆以上才開始估` });
  $('#histBody').innerHTML = `${HIST.length ? HIST.map((h, i) => `<div class="ord">
   <div class="ordPv" data-pv="${i}"><span class="mut">（舊的轉出沒有預覽圖）</span></div>
   <div class="ordInfo">
    <div class="row" style="justify-content:space-between;align-items:flex-start"><div><span class="ordName">${esc(h.name)}</span>${h.note ? ` <span class="pill">${esc(h.note)}</span>` : ''}${h.cust ? `　<span class="mut">${esc(h.cust)}</span>` : ''}<br><span class="mut" style="font-size:12.5px">${esc(h.date)}</span></div>
     <div class="row" style="gap:6px">${h.files ? `<button class="sm acc" data-hf="${i}" data-kind="pdf">⬇ PDF</button><button class="sm acc" data-hf="${i}" data-kind="dxf">⬇ DXF</button>` : ''}<button class="sm ghost" data-hdel="${i}" title="刪除">🗑</button></div></div>
    <div class="ordParts" data-pp="${i}">${h.parts.map(p => `<span class="pill">${esc(p.name)} <span class="mut">${p.w}×${p.h}</span>${p.per ? ` ×${p.per}` : ''}</span>`).join(' ')}</div>
    <div class="kv" style="margin-top:6px">${h.plan.map(p => `<div><small>${esc(p.sheet)}（${p.L}×${p.W}）</small><span class="big">${p.k}</span> 片<br><span class="mut">一片 ${p.cap} ${esc(h.unit)}</span></div>`).join('')}
     <div><small>做得出</small><span class="big">${h.made}</span> ${esc(h.unit)}${h.need ? `<br><span class="mut">要 ${h.need}${h.made > h.need ? '，多 ' + (h.made - h.need) : ''}</span>` : ''}</div>
     <div><small>估加工時間</small><span class="big" style="font-size:18px">${fmtMin(h.estMin)}</span></div><div><small>估價</small><span class="big" style="font-size:18px">${h.est ? h.est.lo.toLocaleString() + '～' + h.est.hi.toLocaleString() : '—'}</span></div></div>
    <div class="row ordAct"><label class="row" style="gap:4px"><input type="checkbox" data-vm="${i}" ${h.vendorMat ? 'checked' : ''}>廠商帶料</label>
     <label class="f">實際報價<input data-ap="${i}" value="${h.actual && h.actual.price || ''}" placeholder="元" style="width:90px"></label>
     <label class="f">實際用幾張<input data-as="${i}" data-spin="1" data-min="0" value="${h.actual && h.actual.sheets || ''}" placeholder="${h.sheets}" style="width:60px"></label>
     <label class="f">回填備註<input data-an="${i}" value="${esc(h.actual && h.actual.note || '')}" style="width:150px"></label></div>
   </div></div>`).join('') : '<p class="mut">還沒有訂單。排好後按最下面的「📤 轉出」。</p>'}
   <div class="msg i" style="margin-top:10px">${ms.join('<br>')}<br><span class="mut" style="font-size:12px">廠商報價出來後，填「實際報價」和「實際用幾張」，估價會越來越準。</span></div>`;
  HIST.forEach(async (h, i) => { if (!h.files) return; const pv = await storeGet('p_' + h.id, null); if (!pv) return;
    const a = $(`[data-pv="${i}"]`); if (a) a.innerHTML = pv.layout;
    const b = $(`[data-pp="${i}"]`); if (b && pv.parts) b.innerHTML = pv.parts.map((p, k) => `<span class="ordPart">${p.svg}<span>${esc(p.name)}${h.parts[k] && h.parts[k].per ? ` <b>×${h.parts[k].per}</b>` : ''}</span></span>`).join('') });
  const saveRow = async i => { const h = HIST[i], p = num($(`[data-ap="${i}"]`).value), k = parseInt($(`[data-as="${i}"]`).value), n = $(`[data-an="${i}"]`).value.trim();
    h.actual = (p > 0 || k > 0 || n) ? { price: p > 0 ? p : 0, sheets: k > 0 ? k : 0, note: n, date: nowStr().slice(0, 10) } : null;
    await storeSet('history', HIST); L(`歷史：${h.name} 回填 實際報價 ${p || '—'}、實際 ${k || '—'} 張`); drawHistory() };
  $$('#histBody input[data-ap], #histBody input[data-as], #histBody input[data-an]').forEach(e => e.onchange = () => saveRow(+(e.dataset.ap ?? e.dataset.as ?? e.dataset.an)));
  $$('#histBody input[data-vm]').forEach(e => e.onchange = async () => { const h = HIST[+e.dataset.vm]; h.vendorMat = e.checked; await storeSet('history', HIST); L(`歷史：${h.name} ${e.checked ? '廠商帶料' : '自己買料'}`); drawHistory() });
  $$('#histBody [data-hf]').forEach(b => b.onclick = () => histFile(HIST[+b.dataset.hf], b.dataset.kind));
  $$('#histBody [data-hdel]').forEach(b => b.onclick = async () => { const i = +b.dataset.hdel; if (!confirm(`刪除「${HIST[i].name}」這筆紀錄？`)) return; L(`歷史：刪除 ${HIST[i].name}`); HIST.splice(i, 1); await storeSet('history', HIST); drawHistory() });
  spinify($('#histBody'));
}
storeGet('history', []).then(h => { HIST = h || [] });
if (WEB) {
  const t = $('#tabs'); if (t) t.style.display = 'none'; try { sessionStorage.removeItem('pn_page') } catch (e) { }
  document.body.classList.add('web');
  { const d = $('#drop'); [...d.childNodes].forEach(n => { if (n.nodeType === 3 || n.tagName === 'BR') n.remove() }); d.querySelector('b').textContent = '📥 選 STEP／DXF 檔' }
  $('#sheetsBox').style.height = '';
  // 手機（窄螢幕）：零件／板材／結果 三塊，中間兩條看不到的分界可以拖
  const A = $('#wrap > .col'), B = $('#wrap > .col:last-child > .card'), gBC = document.createElement('div'); gBC.id = 'gBC'; B.after(gBC);
  const H = { a: 0, b: 0 }, fit = () => { const tot = $('#wrap').clientHeight; { H.a = Math.round(tot * .32); H.b = Math.round(tot * .3) }  /* 手機：三個固定視窗，各自往下滑 */ A.style.flexBasis = H.a + 'px'; B.style.flexBasis = H.b + 'px' };
  const nar = matchMedia('(max-width:860px)'); const mode = () => { document.body.classList.toggle('web3', nar.matches); A.style.flexBasis = B.style.flexBasis = '' };   // 手機：一般網頁，整頁往下捲（使用者改回來）
  nar.addEventListener ? nar.addEventListener('change', mode) : nar.addListener(mode); mode();
  let a0 = 0, b0 = 0;
  const lim = v => Math.max(60, Math.min($('#wrap').clientHeight - 140, v));
  const sp = $('#split'), lr = sp.onpointerdown;      // 寬螢幕：原本的左右拖；窄螢幕：上下拖
  dragBar(sp, () => { a0 = H.a }, (dx, dy) => { H.a = lim(a0 + dy); fit() }, () => { });
  const ud = sp.onpointerdown; sp.onpointerdown = e => (nar.matches ? ud : lr)(e);
  dragBar(gBC, () => { b0 = H.b }, (dx, dy) => { H.b = lim(b0 + dy); fit() }, () => { });
}
fixCur(); drawSheets();
try { const pg = sessionStorage.getItem('pn_page'); if (pg && $('#' + pg)) showPage(pg) } catch (e) { }
