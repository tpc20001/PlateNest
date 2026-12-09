'use strict';
/* PlateNest 畫面：電腦（Windows EXE 裡的視窗）、手機 App（之後）用同一份 */
const VERSION = '0.0.05';
const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { const x = parseFloat(String(v).replace(',', '.')); return isFinite(x) ? x : NaN };
const LS = { get(k, d) { try { const v = localStorage.getItem('pn_' + k); return v == null ? d : JSON.parse(v) } catch (e) { return d } }, set(k, v) { try { localStorage.setItem('pn_' + k, JSON.stringify(v)) } catch (e) { } if (window.PNSync) PNSync(k, v) } };
const L = (m, lvl) => window.LOGX && LOGX.add(m, lvl);
const COLORS = ['#43d9ff', '#f0ad4e', '#45d483', '#ff6b9a', '#b18cff', '#ffd84d', '#4dd0c8', '#ff8a4d'];
const S = {
  parts: [], files: {}, mode: LS.get('mode', 'qty'), fillRest: LS.get('fillRest', true),
  sheets: LS.get('sheets', [{ name: '電木 300×80', L: 300, W: 80, border: 3 }, { name: '碳纖 300×200', L: 300, W: 200, border: 5 }, { name: '碳纖 400×300', L: 400, W: 300, border: 5 }]),
  cur: LS.get('cur', 0), tool: LS.get('tool', 1.49), sp: LS.get('sp', 3), res: LS.get('res', 0.5), pairs: LS.get('pairs', true), need: LS.get('need', ''), result: null, compare: null,
};
$('#ver').textContent = VERSION;
const save = () => { for (const k of ['mode', 'fillRest', 'sheets', 'cur', 'tool', 'sp', 'res', 'pairs']) LS.set(k, S[k]) };

/* ------------------------------------------------------------ 讀檔 */
const drop = $('#drop'), fi = $('#fi');
drop.onclick = () => fi.click(); fi.onchange = () => { load([...fi.files]); fi.value = '' };
if (/Android|iPhone|iPad/i.test(navigator.userAgent)) fi.removeAttribute('accept');   // 手機：.step 常被檔案選擇器變灰，改成全部檔案
drop.ondragover = e => { e.preventDefault(); drop.classList.add('hot') }; drop.ondragleave = () => drop.classList.remove('hot');
drop.ondrop = e => { e.preventDefault(); drop.classList.remove('hot'); load([...e.dataTransfer.files]) };
function readLatin1(file) { return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsText(file, 'ISO-8859-1') }) }
let uid = 0;
async function load(files) {
  for (const f of files) {
    const ext = f.name.split('.').pop().toLowerCase(), base = f.name.replace(/\.[^.]+$/, '');
    L(`讀檔：${f.name}（${(f.size / 1024).toFixed(0)} KB）`); busy(`讀 ${f.name}…`);
    if (window.LOGX) await LOGX.flush();                       // 先把 LOG 存到電腦，萬一卡住也知道卡在哪個檔
    await new Promise(r => setTimeout(r, 30));
    const text = await readLatin1(f); const fid = 'f' + (++uid); const t0 = performance.now(); const n0 = S.parts.length;
    try {
      if (ext === 'dxf') { S.files[fid] = { kind: 'dxf', text, base, opt: { minFeature: 0, scale: 1 } }; addDxf(fid) }
      else { S.files[fid] = { kind: 'step', text, base }; addStep(fid) }
      for (const p of S.parts.slice(n0)) L(`  → ${p.name}：${p.loops.length} 個圖形（外框 ${p.loops[p.outer].length} 點）、${(p.bbox[2] - p.bbox[0]).toFixed(1)}×${(p.bbox[3] - p.bbox[1]).toFixed(1)} mm${p.thickness ? '、厚 ' + p.thickness : ''}${(p.warnings || []).length ? '；' + p.warnings.join('；') : ''}${(p.ask || []).length ? '；要確認：' + p.ask.join('；') : ''}`);
      L(`  讀好了（${Math.round(performance.now() - t0)} ms，${S.parts.length - n0} 個零件）`);
    } catch (err) { L(`${f.name} 讀不懂：${err && err.stack || err}`, 'err'); alert(`${f.name} 讀不懂：${err}`) }
  }
  busy(); drawParts();
}
function addStep(fid, orient) {
  const F = S.files[fid]; const ps = Step2D.loadStep(F.text, F.base, { orient: orient || {} });
  if (!ps.length) return alert(`${F.base}：找不到板件`);
  for (const p of ps) S.parts.push(mkPart(fid, p, { thickness: p.thickness, warnings: p.warnings, ask: p.ask, axes: p.axes, axis: p.axis, flipped: p.flipped, solid: p.solid }));
}
function addDxf(fid) {
  const F = S.files[fid]; const r = Dxf2D.loadDxf(F.text, F.base, F.opt);
  F.layers = r.layers; F.dropped = r.dropped; F.open = r.open;
  if (!r.parts.length) return alert(`${F.base}：沒找到封閉的外形（線沒有接起來？）`);
  // 工程圖常有好幾個視圖：最大的那個先勾，其他先不勾
  r.parts.forEach((p, i) => S.parts.push(mkPart(fid, p, { use: i === 0 || r.parts.length <= 1 || p.area > r.parts[0].area * 0.5, small: p.small })));
}
function mkPart(fid, p, extra) {
  return Object.assign({ id: 'p' + (++uid), fid, name: p.name, loops: p.loops, outer: p.outer, bbox: p.bbox, use: true, allowRotate: true, angle: 0, qty: 1, ratio: 1, min: 0, fill: true }, extra);
}

/* ------------------------------------------------------------ 零件清單 */
const MODE_HELP = {
  qty: '每個零件填要幾個；排不下的會告訴你差幾個。',
  ratio: '填比例（例如 1：2：3），一套一套放，看一片能放幾整套。可以勾「剩下的空間再多塞」。',
  min: '每個零件填「至少」幾個（清單越上面越優先）；放完之後剩下的空間再照清單順序塞滿（不想再塞的零件把「繼續塞」取消）。',
  fill: '每種零件都盡量多（輪流放），看一片最多能放幾個。',
};
function thumb(p) {
  const [x0, y0, x1, y1] = p.bbox, w = 78, h = 62, k = Math.min((w - 8) / (x1 - x0 || 1), (h - 8) / (y1 - y0 || 1));
  return `<svg viewBox="0 0 ${w} ${h}">${p.loops.map((l, i) => `<polygon points="${l.map(([x, y]) => `${((x - x0) * k + 4).toFixed(1)},${(h - 4 - (y - y0) * k).toFixed(1)}`).join(' ')}" fill="${i === p.outer ? '#c4cdd822' : 'none'}" stroke="#c4cdd8" stroke-width=".8"/>`).join('')}</svg>`;
}
function drawParts() {
  $$('#mode button').forEach(b => b.classList.toggle('on', b.dataset.m === S.mode));
  $('#modeHelp').innerHTML = MODE_HELP[S.mode] + (S.mode === 'ratio' ? ` <label><input type="checkbox" id="fr" ${S.fillRest ? 'checked' : ''}> 剩下的空間再多塞</label>` : '');
  if ($('#fr')) $('#fr').onchange = e => { S.fillRest = e.target.checked; save() };
  const m = S.mode;
  $('#parts').innerHTML = S.parts.map((p, i) => { const [x0, y0, x1, y1] = p.bbox; const F = S.files[p.fid];
    return `<div class="part ${p.use ? '' : 'off'}">${thumb(p)}<div class="i"><label class="row" style="gap:6px"><input type="checkbox" data-k="use" data-i="${i}" ${p.use ? 'checked' : ''}><b>${esc(p.name)}</b></label>
    <small>${(x1 - x0).toFixed(2)} × ${(y1 - y0).toFixed(2)}${p.thickness ? '，厚 ' + p.thickness : ''}，${p.loops.length - 1} 個孔／槽${p.small ? `，濾掉 ${p.small} 個小圖形` : ''}</small>
    ${(p.ask || []).map(w => `<span class="pill w">❓ ${esc(w)}</span>`).join('')}
    <div class="row" style="margin-top:6px">
      <label class="f">${m === 'ratio' ? '比例' : m === 'min' ? '至少' : '數量'}<input class="n" data-k="${m === 'ratio' ? 'ratio' : m === 'min' ? 'min' : 'qty'}" data-i="${i}" value="${m === 'ratio' ? p.ratio : m === 'min' ? p.min : p.qty}" ${m === 'fill' || !p.use ? 'disabled' : ''}></label>
      ${m === 'min' ? `<label class="row" style="margin-top:14px;gap:4px"><input type="checkbox" data-k="fill" data-i="${i}" ${p.fill ? 'checked' : ''}>繼續塞</label>` : ''}
      <label class="row" style="margin-top:14px;gap:4px"><input type="checkbox" data-k="allowRotate" data-i="${i}" ${p.allowRotate ? 'checked' : ''}>可旋轉</label>
      <label class="f">擺正角度<input class="n" data-k="angle" data-i="${i}" value="${p.angle}"></label>
      <button class="sm" data-a="sq" data-i="${i}" style="margin-top:14px">自動擺正</button><button class="sm" data-a="r90" data-i="${i}" style="margin-top:14px">↺90</button>
      ${F.kind === 'step' ? `<button class="sm" data-a="flip" data-i="${i}" style="margin-top:14px" title="換另一面朝下">🔄 翻面</button>${p.axes > 1 ? `<button class="sm" data-a="axis" data-i="${i}" style="margin-top:14px">↪ 換方向</button>` : ''}` : ''}
      <button class="sm" data-a="rm" data-i="${i}" style="margin-top:14px">✕</button></div>
    ${F.kind === 'dxf' && S.parts.findIndex(q => q.fid === p.fid) === i ? dxfBox(p.fid) : ''}</div></div>` }).join('') || '<p class="mut">還沒有零件</p>';
  $$('#parts input[data-k]').forEach(e => e.onchange = e.oninput = () => { const p = S.parts[+e.dataset.i], k = e.dataset.k;
    if (e.type === 'checkbox') { p[k] = e.checked; if (k === 'use') drawParts() } else p[k] = k === 'angle' ? num(e.value) || 0 : Math.max(0, parseInt(e.value) || 0) });
  $$('#parts button[data-a]').forEach(b => b.onclick = () => { const i = +b.dataset.i, p = S.parts[i], a = b.dataset.a;
    if (a === 'rm') S.parts.splice(i, 1);
    if (a === 'sq') p.angle = Math.round(Nest.autoSquare(p.loops[p.outer]) * 1000) / 1000;
    if (a === 'r90') p.angle = ((p.angle || 0) + 90) % 360;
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
  S.parts.filter(p => p.fid === fid).forEach((p, i) => { if (old[i]) Object.assign(p, { qty: old[i].qty, ratio: old[i].ratio, min: old[i].min, allowRotate: old[i].allowRotate }) });
  drawParts();
}
$$('#mode button').forEach(b => b.onclick = () => { S.mode = b.dataset.m; save(); drawParts() });

/* ------------------------------------------------------------ 板材 */
function drawSheets() {
  $('#sheets').innerHTML = `<tr><th></th><th>名稱</th><th>長 X</th><th>寬 Y</th><th>外圍不能用</th><th></th></tr>` + S.sheets.map((s, i) => `<tr class="${i === S.cur ? 'pick' : ''}">
   <td><input type="radio" name="cur" data-i="${i}" ${i === S.cur ? 'checked' : ''}></td><td><input data-s="name" data-i="${i}" value="${esc(s.name)}" style="width:130px"></td>
   <td><input data-s="L" data-i="${i}" value="${s.L}" style="width:64px"></td><td><input data-s="W" data-i="${i}" value="${s.W}" style="width:64px"></td>
   <td><input data-s="border" data-i="${i}" value="${s.border}" style="width:54px"></td><td><button class="sm" data-del="${i}">✕</button></td></tr>`).join('');
  $$('#sheets input[type=radio]').forEach(e => e.onchange = () => { S.cur = +e.dataset.i; save(); drawSheets() });
  $$('#sheets input[data-s]').forEach(e => e.onchange = () => { const s = S.sheets[+e.dataset.i]; s[e.dataset.s] = e.dataset.s === 'name' ? e.value : num(e.value) || 0; save() });
  $$('#sheets [data-del]').forEach(b => b.onclick = () => { if (S.sheets.length < 2) return; S.sheets.splice(+b.dataset.del, 1); S.cur = Math.min(S.cur, S.sheets.length - 1); save(); drawSheets() });
}
$('#addSheet').onclick = () => { S.sheets.push({ name: '新板材', L: 300, W: 200, border: 0 }); save(); drawSheets() };
$('#tool').value = S.tool; $('#sp').value = S.sp; $('#res').value = String(S.res); $('#pairs').checked = S.pairs;
const spHint = () => { const t = num($('#tool').value), s = num($('#sp').value); $('#spHint').textContent = s < t + 0.3 ? `⚠ 間距 ${s} 比刀具 ${t} 加 0.3 還小，相鄰的零件刀路會互相切到` : `零件邊到邊至少 ${s} mm（刀 ${t} 走中間，兩邊各留 ${((s - t) / 2).toFixed(2)}）` };
$('#tool').oninput = $('#sp').oninput = () => { S.tool = num($('#tool').value) || 1.49; S.sp = num($('#sp').value) || 3; save(); spHint() };
$('#res').onchange = () => { S.res = num($('#res').value); save() }; $('#pairs').onchange = e => { S.pairs = e.target.checked; save() };
spHint(); drawSheets(); drawParts();

/* ------------------------------------------------------------ 排版（背景算） */
let worker = null, busyT = 0, busyStart = 0, busyMsg = '';
function busy(msg) {                     // 畫面上顯示：現在在做哪一步、做了幾秒
  clearInterval(busyT); const b = $('#busy');
  if (!msg) { b.style.display = 'none'; return }
  busyMsg = msg; busyStart = Date.now(); b.style.display = 'inline';
  const draw = () => { const sec = Math.round((Date.now() - busyStart) / 1000); b.innerHTML = `⏳ ${esc(busyMsg)} <span class="mut">${sec} 秒</span>${worker && $('#go').disabled ? ' <button class="sm" id="stopJob">⏹ 停止</button>' : ''}`; const st = $('#stopJob'); if (st) st.onclick = stopJob };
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
    const t0 = Date.now(); L(`▶ ${msg.job === 'compare' ? '比較全部板材' : '排版'}開始`);
    $('#go').disabled = $('#cmp').disabled = true; busy(msg.job === 'compare' ? '比較板材中…' : '排版中…');
    const done = jobDone = r => { jobDone = null; busy(); $('#go').disabled = $('#cmp').disabled = false; L(r.ok ? `■ 完成（${((Date.now() - t0) / 1000).toFixed(1)} 秒）` : `■ 失敗：${r.message}`, r.ok ? '' : (r.stopped ? 'warn' : 'err')); ok(r) };
    if (worker) { worker.onmessage = e => { if (e.data.log) { L(e.data.log); busyMsg = e.data.log.trim().slice(0, 60); return } done(e.data) }; worker.onerror = e => done({ ok: false, message: e.message }); worker.postMessage(msg) }
    else setTimeout(() => { try { done(msg.job === 'compare' ? { ok: true, compare: Nest.compare(msg.parts, msg.sheets, msg.opt) } : { ok: true, result: Nest.nest(msg.parts, msg.sheet, msg.opt) }) } catch (e) { done({ ok: false, message: String(e) }) } }, 30);
  });
}
function jobParts() {
  return S.parts.filter(p => p.use).map(p => ({ id: p.id, name: p.name, outer: p.loops[p.outer], qty: S.mode === 'qty' ? p.qty : 0, ratio: p.ratio, min: p.min, fill: p.fill, allowRotate: p.allowRotate, angle: p.angle || 0 }));
}
const jobOpt = () => ({ spacing: S.sp, res: S.res, mode: S.mode, fillRest: S.fillRest, pairs: S.pairs });
$('#go').onclick = async () => {
  const parts = jobParts(); if (!parts.length) return alert('先拖零件進來（要勾「使用」）');
  if (S.mode === 'qty' && !parts.some(p => p.qty > 0)) return alert('數量都是 0');
  const sheet = S.sheets[S.cur]; const r = await run({ job: 'nest', parts, sheet, opt: jobOpt() });
  if (!r.ok) return r.stopped || alert('排版失敗：' + r.message);
  S.result = { r: r.result, sheet, parts }; if (!S.keepCmp) S.compare = null; S.keepCmp = false; drawOut();
};
$('#cmp').onclick = async () => {
  const parts = jobParts(); if (!parts.length) return alert('先拖零件進來');
  let opt = jobOpt(), ps = parts;
  if (S.mode === 'qty') {          // 比較板材＝一片最多放幾個（幾套）：指定數量的比例當一套，塞滿整片
    ps = parts.filter(p => p.qty > 0).map(p => Object.assign({}, p, { ratio: p.qty, qty: 0 }));
    if (!ps.length) return alert('數量都是 0');
    opt = Object.assign({}, opt, { mode: 'ratio', fillRest: false });
  }
  const r = await run({ job: 'compare', parts: ps, sheets: S.sheets, opt });
  if (!r.ok) return r.stopped || alert('比較失敗：' + r.message);
  S.compare = r.compare; S.cmpSets = opt.mode === 'ratio' && ps.length > 1; S.cmpRatio = opt.mode === 'ratio'; drawOut();
};

/* ------------------------------------------------------------ 結果 */
function placed(pl) {
  const p = S.parts.find(q => q.id === pl.id); const ang = pl.angle + pl.rot;
  const R = p.loops.map(l => Nest.rotPts(l, ang)); const [bx0, by0] = Nest.bboxOf(R[p.outer]);
  return { p, loops: R.map(l => l.map(([x, y]) => [x - bx0 + pl.x, y - by0 + pl.y])) };
}
function drawOut() {
  const o = $('#out'); o.hidden = false; let h = '';
  const focusNeed = document.activeElement && document.activeElement.id === 'need';
  if (S.compare) {
    h += `<h2>⚖ 哪一種板材排最多</h2><table><tr><th>板材</th><th class="n">${S.mode === 'ratio' ? '套數／' : ''}個數</th><th class="n">外圍也能用的話</th><th class="n">利用率</th></tr>
     ${S.compare.map(c => `<tr class="click" data-sn="${esc(c.sheet.name)}"><td>${esc(c.sheet.name)}　<span class="mut">${c.sheet.L}×${c.sheet.W}${c.sheet.border ? `，外圍 ${c.sheet.border}` : ''}</span></td>
     <td class="n"><b>${S.mode === 'ratio' ? c.sets + ' 套／' : ''}${c.count}</b></td><td class="n">${c.sheet.border ? `${c.ifBorder}（${c.extra > 0 ? '+' + c.extra : '一樣'}）` : '—'}</td><td class="n">${c.util}%</td></tr>`).join('')}</table>
     <p class="mut" style="font-size:12.5px">點一列 → 用那種板材排、看圖。</p>`;
    const unit = S.cmpSets ? '套' : '個';
    const opts = S.compare.map(c => ({ name: c.sheet.name, cap: S.cmpRatio ? c.sets : c.count, area: c.sheet.L * c.sheet.W, sheet: c.sheet }));
    h += `<h2 style="margin-top:14px">🧾 訂單怎麼下板最省料</h2>
     <div class="row"><label class="f">要做幾${unit}<input id="need" style="width:100px" value="${esc(S.need || '')}" placeholder="例如 1000"></label>
     <span class="mut" style="font-size:12.5px;margin-top:14px">可以混用不同板材；照「買的板材總面積」最少排</span></div>`;
    const need = num(S.need);
    if (need > 0) {
      const plans = Nest.planOrder(opts, need, 8);
      if (!plans.length) h += '<div class="msg w">每種板材都放不下，先調整零件或板材。</div>';
      else {
        const best = plans[0].area;
        h += `<table style="margin-top:8px"><tr><th>怎麼下</th><th class="n">片數</th><th class="n">做得出</th><th class="n">多出</th><th class="n">板材面積</th><th class="n">比最省多用</th></tr>
         ${plans.map((p, i) => `<tr class="${i === 0 ? 'pick' : ''}"><td>${i === 0 ? '⭐ ' : ''}${p.use.map(u => `${esc(u.name)} <b>×${u.k}</b> <span class="mut">（一片 ${u.cap}）</span>`).join('<br>')}</td>
          <td class="n">${p.sheets}</td><td class="n">${p.cap}</td><td class="n">${p.extra ? '+' + p.extra : '0'}</td><td class="n">${(p.area / 1e6).toFixed(3)} m²</td>
          <td class="n">${i === 0 ? '—' : '+' + Math.round((p.area / best - 1) * 1000) / 10 + '%'}</td></tr>`).join('')}</table>
         <p class="mut" style="font-size:12.5px">⭐ 最省料。「多出」＝最後一片排滿會多做幾${unit}（不想多做可以不排滿）。</p>`;
      }
    }
  }
  if (S.result) {
    const { r, sheet } = S.result; const use = S.parts.filter(p => p.use);
    h += `<h2 style="margin-top:${S.compare ? 14 : 0}px">🧩 ${esc(sheet.name)}（${sheet.L}×${sheet.W}${sheet.border ? `，外圍 ${sheet.border} 不能用` : ''}）</h2>
     <div class="kv"><div><small>放了</small><span class="big">${r.total}</span> 個</div>${S.mode === 'ratio' ? `<div><small>整套</small><span class="big">${r.sets}</span> 套</div>` : ''}<div><small>利用率</small><span class="big">${r.util}%</span></div><div><small>排法</small>${esc(r.strategy)}<br><span class="mut">${(r.time_ms / 1000).toFixed(1)} 秒</span></div></div>
     <table style="margin-top:8px"><tr><th>零件</th><th class="n">放了</th><th class="n">${S.mode === 'qty' ? '要' : S.mode === 'min' ? '至少' : S.mode === 'ratio' ? '比例' : ''}</th><th class="n">放不下</th></tr>
     ${use.map((p, i) => `<tr><td><span style="color:${COLORS[i % COLORS.length]}">■</span> ${esc(p.name)}</td><td class="n"><b>${r.counts[p.id] || 0}</b></td><td class="n">${S.mode === 'qty' ? p.qty : S.mode === 'min' ? p.min : S.mode === 'ratio' ? p.ratio : ''}</td><td class="n" style="color:${r.unplaced[p.id] ? 'var(--bad)' : ''}">${r.unplaced[p.id] || ''}</td></tr>`).join('')}</table>
     ${Object.values(r.unplaced).some(v => v) ? '<div class="msg w">⚠ 有零件放不下：換大一點的板材、減少數量，或按「⚖ 比較全部板材」。</div>' : ''}
     <div id="prev" style="margin-top:10px">${svgLayout(r, sheet, use)}</div>
     <div class="row" style="margin-top:10px"><button id="exDxf">⬇ 匯出 DXF（給 CAM）</button><button id="exSvg">⬇ 匯出圖（SVG）</button><button id="exTxt">⬇ 報告</button></div>`;
  }
  o.innerHTML = h;
  $$('tr[data-sn]', o).forEach(tr => tr.onclick = () => { S.cur = S.sheets.findIndex(s => s.name === tr.dataset.sn); save(); drawSheets(); S.keepCmp = true; $('#go').click() });
  const ni = $('#need', o);
  if (ni) {
    ni.oninput = () => { S.need = ni.value; LS.set('need', S.need); const pos = ni.selectionStart; drawOut(); const n2 = $('#need'); n2.focus(); try { n2.setSelectionRange(pos, pos) } catch (e) { } };
    if (focusNeed) ni.focus();
  }
  if ($('#exDxf')) { $('#exDxf').onclick = () => dl(layoutDxf(), `${fname()}.dxf`, 'application/dxf'); $('#exSvg').onclick = () => dl($('#prev').innerHTML, `${fname()}.svg`, 'image/svg+xml'); $('#exTxt').onclick = () => dl(report(), `${fname()}.txt`, 'text/plain') }
}
function svgLayout(r, sheet, use) {
  const pad = 4, L = sheet.L, W = sheet.W, b = sheet.border || 0;
  let g = `<rect x="0" y="${-W}" width="${L}" height="${W}" fill="#1b232d" stroke="#5a6676" stroke-width=".6"/>`;
  if (b) g += `<path d="M0,${-W}h${L}v${W}h${-L}z M${b},${-W + b}v${W - 2 * b}h${L - 2 * b}v${-(W - 2 * b)}z" fill="#ff4d6d22" fill-rule="evenodd"/>`;
  for (const pl of r.placements) { const { p, loops } = placed(pl); const c = COLORS[use.findIndex(q => q.id === p.id) % COLORS.length];
    g += `<path d="${loops.map(l => 'M' + l.map(([x, y]) => `${x.toFixed(2)},${(-y).toFixed(2)}`).join('L') + 'Z').join(' ')}" fill="${c}33" fill-rule="evenodd" stroke="${c}" stroke-width=".4"/>` }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-W - pad} ${L + 2 * pad} ${W + 2 * pad}">${g}</svg>`;
}
function layoutDxf() {
  const { r, sheet } = S.result; const o = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES'];
  const poly = (pts, layer) => { o.push('0', 'LWPOLYLINE', '8', layer, '90', String(pts.length), '70', '1'); for (const [x, y] of pts) o.push('10', x.toFixed(4), '20', y.toFixed(4)) };
  poly([[0, 0], [sheet.L, 0], [sheet.L, sheet.W], [0, sheet.W]], 'SHEET');
  for (const pl of r.placements) { const { p, loops } = placed(pl); const lay = (p.name.replace(/[^A-Za-z0-9_-]/g, '') || 'PART').slice(0, 30); loops.forEach(l => poly(l, lay)) }
  o.push('0', 'ENDSEC', '0', 'EOF'); return o.join('\r\n') + '\r\n';
}
function report() {
  const { r, sheet } = S.result; const use = S.parts.filter(p => p.use);
  return [`PlateNest 排版報告　${new Date().toLocaleString()}`, `板材：${sheet.name} ${sheet.L}×${sheet.W}（外圍不能用 ${sheet.border || 0} mm）`, `刀具 Ø${S.tool}、間距 ${S.sp}、精度 ${S.res}`,
    `放了 ${r.total} 個${S.mode === 'ratio' ? `（${r.sets} 整套）` : ''}，利用率 ${r.util}%`, '', ...use.map(p => `${p.name}：${r.counts[p.id] || 0} 個${r.unplaced[p.id] ? `（放不下 ${r.unplaced[p.id]}）` : ''}`), '',
    ...r.placements.map((pl, i) => `${i + 1}. ${S.parts.find(q => q.id === pl.id).name}  X${pl.x.toFixed(3)} Y${pl.y.toFixed(3)}  轉 ${(pl.angle + pl.rot) % 360}°`)].join('\r\n');
}
const fname = () => `PlateNest_${(S.result.sheet.name || 'sheet').replace(/[^\w一-鿿-]+/g, '_')}_${S.result.r.total}`;
function dl(text, name, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click() }

/* 讓 EXE 知道視窗還開著（關掉視窗 → 程式自己結束） */
if (location.protocol.startsWith('http')) setInterval(() => fetch('/ping').catch(() => { }), 4000);
