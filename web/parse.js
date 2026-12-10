// 讀 STEP／DXF 也在背景做：怪檔案卡住時畫面不會跟著掛掉（主畫面等太久就把這個背景停掉）
importScripts('core/step2d.js', 'core/dxf2d.js');
onmessage = e => {
  const { kind, text, base, opt } = e.data;
  try { postMessage({ ok: true, r: kind === 'dxf' ? Dxf2D.loadDxf(text, base, opt) : Step2D.loadStep(text, base, opt || {}) }) }
  catch (err) { postMessage({ ok: false, message: String(err && err.message || err) }) }
};
