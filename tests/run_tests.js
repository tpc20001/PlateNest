// node tests/run_tests.js：讀 BM0101、做 C 形零件，跑排版、比較板材、檢查間距
const fs = require('fs'), S = require('../core/step2d.js'), N = require('../core/nest.js');
let fail = 0; const ok = (n, c, info) => { console.log(`  [${c ? 'PASS' : 'FAIL'}] ${n}${info !== undefined ? '  (' + info + ')' : ''}`); if (!c) fail++ };
const bm = S.loadStep(fs.readFileSync(__dirname + '/BM0101-20260717.STEP', 'latin1'), 'BM0101')[0];
const P = { id: 'bm', name: 'BM0101', outer: bm.loops[bm.outer], qty: 10, allowRotate: true, angle: 0 };
// 1) BM0101 × 10 在 300×80（離邊 3、間距 3）：一定排得下（Mastercam 手動排是 5×2）
let r = N.nest([P], { L: 300, W: 80, border: 3 }, { spacing: 3 });
ok('BM0101 ×10 在 300×80', r.total === 10, `${r.total} 個，${r.time_ms} ms`);
let v = N.verify([P], r.placements, 3); ok('間距 ≥ 3、沒有重疊', v.minDist >= 3 - 1e-6 && v.overlap === 0, v.minDist.toFixed(3));
// 2) 塞滿：300×80 能放幾個 BM0101
r = N.nest([P], { L: 300, W: 80, border: 3 }, { spacing: 3, mode: 'fill' });
ok('BM0101 塞滿 300×80 ≥ 10', r.total >= 10, `${r.total} 個（${r.strategy}）`);
v = N.verify([P], r.placements, 3); ok('塞滿也不重疊', v.minDist >= 3 - 1e-6 && v.overlap === 0, v.minDist.toFixed(3));
// 3) C 形：40×40，開口 24×20（可以互扣）
const C = [[0, 0], [40, 0], [40, 10], [16, 10], [16, 30], [40, 30], [40, 40], [0, 40]];
const PC = { id: 'c', name: 'C', outer: C, qty: 0, allowRotate: true, angle: 0 };
const rectArea = 40 * 40, sheet = { L: 300, W: 200, border: 0 };
const boxCount = Math.floor((300 + 3) / 43) * Math.floor((200 + 3) / 43);
r = N.nest([PC], sheet, { spacing: 3, mode: 'fill' });
v = N.verify([PC], r.placements, 3);
ok('C 形至少跟方框一樣多', r.total >= boxCount, `${r.total} 個 vs 方框 ${boxCount} 個，${r.time_ms} ms`);
ok('C 形間距 ≥ 3、沒有重疊', v.minDist >= 3 - 1e-6 && v.overlap === 0, v.minDist.toFixed(3));
const r2 = N.nest([Object.assign({}, PC, { allowRotate: false })], sheet, { spacing: 3, mode: 'fill' });
ok('不可旋轉：全部 0°', r2.placements.every(p => p.rot === 0), `${r2.total} 個`);
// 3b) L 形：兩個轉 180° 互扣成一個方塊，應該比方框多很多
const Lsh = [[0, 0], [60, 0], [60, 14], [14, 14], [14, 60], [0, 60]];
const PL = { id: 'L', name: 'L', outer: Lsh, allowRotate: true, angle: 0 };
const boxL = Math.floor(303 / 63) * Math.floor(203 / 63);
r = N.nest([PL], sheet, { spacing: 3, mode: 'fill' }); v = N.verify([PL], r.placements, 3);
ok('L 形互扣比方框多', r.total > boxL, `互扣 ${r.total} 個 vs 方框 ${boxL} 個（${r.strategy}，${r.time_ms} ms）`);
ok('L 形間距 ≥ 3、沒有重疊', v.minDist >= 3 - 1e-6 && v.overlap === 0, v.minDist.toFixed(3));
// 3c) 至少：L 至少 6 個，剩下塞 C
r = N.nest([Object.assign({}, PL, { min: 6 }), Object.assign({}, PC, { min: 0 })], sheet, { spacing: 3, mode: 'min' }); v = N.verify([PL, PC], r.placements, 3);
ok('至少 6 個 L，剩下塞 C', r.counts.L >= 6 && r.counts.c > 0 && v.overlap === 0 && v.minDist >= 3 - 1e-6, `L ${r.counts.L}、C ${r.counts.c}`);
// 4) 比例 1：2
const T = { id: 't', name: 'T', outer: [[0, 0], [30, 0], [30, 8], [19, 8], [19, 30], [11, 30], [11, 8], [0, 8]], ratio: 2, allowRotate: true, angle: 0 };
r = N.nest([Object.assign({}, PC, { ratio: 1 }), T], sheet, { spacing: 3, mode: 'ratio' });
ok('比例 1：2 整套', r.counts.c === r.sets && r.counts.t === 2 * r.sets && r.sets > 0, `${r.sets} 套（C ${r.counts.c}、T ${r.counts.t}）`);
v = N.verify([PC, T], r.placements, 3); ok('比例模式不重疊', v.minDist >= 3 - 1e-6 && v.overlap === 0, v.minDist.toFixed(3));
// 5) 比較板材＋外圍 5 mm
const cmp = N.compare([Object.assign({}, PC, { qty: 0 })], [{ name: '碳纖 300×200', L: 300, W: 200, border: 5 }, { name: '碳纖 400×300', L: 400, W: 300, border: 5 }], { spacing: 3, mode: 'fill' });
ok('比較板材', cmp.length === 2 && cmp[0].count >= cmp[1].count, cmp.map(c => `${c.sheet.name}：${c.count} 個（外圍也用 → ${c.ifBorder}，+${c.extra}）`).join('；'));
// 6) 擺正：轉 17° 的長方形自動轉回來
const rect = N.rotPts([[0, 0], [50, 0], [50, 20], [0, 20]], 17);
ok('自動擺正', Math.abs(Math.abs(N.autoSquare(rect)) % 90 - 17) < 0.01 || Math.abs(Math.abs(N.autoSquare(rect)) - 73) < 0.01, N.autoSquare(rect));
// 7) DXF 工程圖：拿掉圖框、尺寸、文字、中心線、Logo 圖層；零件 80×50＋3 個孔／槽；側視圖另外一個
const D = require('../core/dxf2d.js');
const dx = D.loadDxf(fs.readFileSync(__dirname + '/sample_drawing.dxf', 'latin1'), 'PART-A');
const p0 = dx.parts[0];
ok('DXF 工程圖：取出零件', dx.parts.length === 2 && Math.abs(p0.bbox[2] - p0.bbox[0] - 80) < 0.01 && Math.abs(p0.bbox[3] - p0.bbox[1] - 50) < 0.01 && p0.loops.length === 4, `${dx.parts.length} 個圖形；拿掉 ${JSON.stringify(dx.dropped)}`);
const dx2 = D.loadDxf(fs.readFileSync(__dirname + '/sample_drawing.dxf', 'latin1'), 'PART-A', { layers: { LOGO: true } });
ok('Logo 圖層勾回來 → 多 5 個小圖形', dx2.parts[0].loops.length === 9, dx2.parts[0].loops.length);
const dx3 = D.loadDxf(fs.readFileSync(__dirname + '/sample_drawing.dxf', 'latin1'), 'PART-A', { layers: { LOGO: true }, minFeature: 2 });
ok('最小特徵 2 mm → Logo 又被濾掉', dx3.parts[0].loops.length === 4 && dx3.parts[0].small === 5, dx3.parts[0].small);
// 從左下角開始排（兩種排法都一樣），零件只有旋轉
{
  const tall = { id: 't', name: 'T', outer: [[0, 0], [12, 0], [12, 70], [0, 70]], qty: 0, allowRotate: true, angle: 0 };
  const sh = { L: 300, W: 200, border: 5 };
  for (const tr of [false, true]) {
    const rr = N.nest([Object.assign({}, tall)], sh, { spacing: 3, mode: 'fill', res: 0.5, pairs: false, transpose: tr ? 'only' : false });
    const minX = Math.min(...rr.placements.map(q => q.x)), minY = Math.min(...rr.placements.map(q => q.y)), vv = N.verify([tall], rr.placements, 3);
    ok(`${rr.strategy}：從左下角開始、不重疊`, minX < 8 && minY < 8 && vv.overlap === 0 && vv.minDist >= 3 - 1e-6, `${rr.total} 個，起點 ${minX.toFixed(1)},${minY.toFixed(1)}`);
  }
}
// 整齊排列：同方向、格子、不重疊、間距夠
{
  const sh = { L: 300, W: 200, border: 5 };
  const rn = N.nest([Object.assign({}, PL)], sh, { spacing: 3, mode: 'fill', res: 0.5, neat: true });
  const vn = N.verify([PL], rn.placements, 3), rd = N.nest([Object.assign({}, PL)], sh, { spacing: 3, mode: 'fill', res: 0.5 });
  ok('整齊排列：不重疊、間距 ≥ 3', vn.overlap === 0 && vn.minDist >= 3 - 1e-6, `${rn.total} 個（塞滿 ${rd.total}）、${rn.strategy}`);
  const xs = new Set(rn.placements.map(q => q.x.toFixed(2))), ys = new Set(rn.placements.map(q => q.y.toFixed(2)));
  ok('整齊排列：排成格子（x、y 只有幾種值）', xs.size * ys.size <= rn.total * 2, `${xs.size} 欄 × ${ys.size} 列`);
}
// 整齊排列不要比塞滿差太多（楔形零件，只能轉 180°：一正一反排成整齊的排）
{
  const Wg = [[0, 0], [30, 0], [85.5, 16], [85.5, 28], [30, 44], [0, 44]], sh = { L: 520, W: 380, border: 5 };
  const d = N.nest([{ id: 'w', name: 'W', outer: Wg, rots: [180] }], sh, { spacing: 3, mode: 'fill', res: 0.5 });
  const q = { id: 'w', name: 'W', outer: Wg, rots: [180] }, n = N.nest([q], sh, { spacing: 3, mode: 'fill', res: 0.5, neat: true }), v = N.verify([q], n.placements, 3);
  ok('整齊排列（楔形、只轉 180°）≥ 塞滿的 85%、不重疊', n.total >= d.total * 0.85 && v.overlap === 0 && v.minDist >= 3 - 1e-6, `整齊 ${n.total} vs 塞滿 ${d.total}`);
}
// 只能轉 90°（0° 不行）：全部都是 90°、不重疊
{
  const q = { id: 't', name: 'T', outer: [[0, 0], [60, 0], [60, 20], [0, 20]], rots: [90] }, sh = { L: 300, W: 200, border: 5 };
  for (const tr of [false, 'only']) { const r = N.nest([q], sh, { spacing: 3, mode: 'fill', res: 0.5, transpose: tr }); ok(`只勾 90°（${tr ? '一行一行' : '一列一列'}）：全部 90°`, r.total > 0 && r.placements.every(p => p.rot === 90) && N.verify([q], r.placements, 3).overlap === 0, `${r.total} 個`) }
}
// 整齊排列＋只有一種零件＋一套一套：套數要對（之前是 0）
{ const q = { id: 'b', name: 'B', outer: P.outer, ratio: 1, rots: [0] }; const r = N.nest([q], { L: 400, W: 300, border: 5 }, { spacing: 3, mode: 'ratio', res: 0.5, neat: true, neatLevel: 2 }); ok('整齊＋一種零件：套數＝個數', r.sets === r.total && r.total > 0, `${r.sets} 套`) }
// DXF 工程圖：A4 外框＋內框＋標題欄＋三視圖（正、側、等角）＋尺寸箭頭 → 第一個是正視圖 100×60、4 個孔
{ const D2 = require('../core/dxf2d.js'); const r = D2.loadDxf(fs.readFileSync(__dirname + '/A4_three_views.dxf', 'latin1'), 'A4'); const p = r.parts[0];
  ok('DXF A4 三視圖：丟掉圖框和標題欄，正視圖排第一', p.view === 'main' && Math.round(p.bbox[2] - p.bbox[0]) === 100 && Math.round(p.bbox[3] - p.bbox[1]) === 60 && p.loops.length === 5 && r.parts.length === 3, r.parts.map(q => q.view + ' ' + Math.round(q.bbox[2] - q.bbox[0]) + '×' + Math.round(q.bbox[3] - q.bbox[1])).join('、')) }
// 圖框不是方的（框線跟標題欄接在一起，有缺角）→ 也要拿掉，標題欄格子也拿掉
{ const D2 = require('../core/dxf2d.js'); const r = D2.loadDxf(fs.readFileSync(__dirname + '/A4_notched_frame.dxf', 'latin1'), 'N'); const p = r.parts[0];
  ok('DXF 缺角圖框：拿掉框和標題欄，正視圖排第一', Math.round(p.bbox[2] - p.bbox[0]) === 100 && Math.round(p.bbox[3] - p.bbox[1]) === 60 && r.parts.length === 3, r.parts.map(q => q.view + ' ' + Math.round(q.bbox[2] - q.bbox[0]) + '×' + Math.round(q.bbox[3] - q.bbox[1])).join('、')) }
// 認不出來的怪圖框（不是紙張大小、不是方的）：裡面有孔的零件要排第一
{ const D2 = require('../core/dxf2d.js'); const r = D2.loadDxf(fs.readFileSync(__dirname + '/odd_frame.dxf', 'latin1'), 'O'); const p = r.parts[0];
  ok('DXF 怪圖框：自動選裡面的零件', Math.round(p.bbox[2] - p.bbox[0]) === 120 && p.loops.length === 4, r.parts.map(q => q.view + ' ' + Math.round(q.bbox[2] - q.bbox[0]) + '×' + Math.round(q.bbox[3] - q.bbox[1])).join('、')) }
// 客戶的 Pro/E 工程圖（A3、尺寸、標題欄、側視圖）→ 抓出跟他手挑的一樣：109×67、9 個孔
{ const D2 = require('../core/dxf2d.js'); const r = D2.loadDxf(fs.readFileSync(__dirname + '/ProE_A3_h_bar.dxf', 'latin1'), 'H'); const p = r.parts[0];
  ok('DXF Pro/E A3 工程圖：抓出正視圖 109×67，裡面 17 個孔／圖案全部保留', Math.round(p.bbox[2] - p.bbox[0]) === 109 && Math.round(p.bbox[3] - p.bbox[1]) === 67 && p.loops.length === 18 && r.parts.filter(q => q.view === 'main').length === 1, r.parts.map(q => q.view + ' ' + Math.round(q.bbox[2] - q.bbox[0]) + '×' + Math.round(q.bbox[3] - q.bbox[1]) + ' 孔' + (q.loops.length - 1)).join('、')) }
const plan = N.planOrder([{ name: '大', cap: 800, area: 720000 }, { name: '中', cap: 334, area: 300000 }, { name: '小', cap: 120, area: 120000 }], 1000);
ok('訂單 1000 個：最省是 中×3（多 2 個）', plan[0].use.length === 1 && plan[0].use[0].name === '中' && plan[0].use[0].k === 3 && plan[0].extra === 2, plan[0].use.map(u => u.name + '×' + u.k).join('+'));
ok('訂單：大×2（浪費 600）排在後面', plan.findIndex(p => p.use.length === 1 && p.use[0].name === '大') > 0);
const pl2 = N.planOrder([{ name: '大', cap: 800, area: 720000 }, { name: '中', cap: 334, area: 300000, stock: 2 }, { name: '小', cap: 120, area: 120000 }], 1000);
ok('庫存：中只剩 2 片 → 不會出現 中×3', pl2.every(p => p.use.every(u => u.name !== '中' || u.k <= 2)), pl2[0].use.map(u => u.name + '×' + u.k).join('+'));
const pl3 = N.planOrder([{ name: '大', cap: 800, area: 720000, price: 900 }, { name: '小', cap: 120, area: 120000, price: 400 }], 1000, { max: 1200 });
ok('單價：照金額排（大×1＋小×2＝1700 最便宜）', pl3[0].cost === 1700 && pl3[0].inRange, pl3[0].cost);
const pl4 = N.planOrder([{ name: '大', cap: 800, area: 720000 }], 1000, { max: 1200 });
ok('範圍 1000～1200：大×2＝1600 超過範圍', pl4[0].inRange === false);
fs.writeFileSync(require('path').join(require('os').tmpdir(), 'nest_demo.json'), JSON.stringify({ L: Lsh, res: N.nest([PL], sheet, { spacing: 3, mode: 'fill' }), bm: P.outer, bmres: N.nest([P], { L: 300, W: 80, border: 3 }, { spacing: 3, mode: 'fill' }) }));
console.log(fail ? `\n${fail} FAIL` : '\nALL PASS'); process.exit(fail ? 1 : 0);
