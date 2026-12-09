// 排版在背景算（畫面不會卡住）；每一步都傳 LOG 回畫面
importScripts('core/nest.js');
onmessage = e => {
  const { job, parts, sheet, sheets } = e.data; const opt = Object.assign({}, e.data.opt, { log: m => postMessage({ log: m }) });
  try {
    if (job === 'compare') postMessage({ ok: true, compare: Nest.compare(parts, sheets, opt).map(c => ({ sheet: c.sheet, count: c.count, sets: c.sets, util: c.util, ifBorder: c.ifBorder, extra: c.extra, dense: c.dense })) });
    else {
      const r = Nest.nest(parts, sheet, opt);
      if (opt.neat) { opt.log('── 也算一次「塞滿」來比較'); const d = Nest.nest(parts, sheet, Object.assign({}, opt, { neat: false })); r.dense = { total: d.total, sets: d.sets } }
      postMessage({ ok: true, result: r });
    }
  } catch (err) { postMessage({ ok: false, message: String(err && err.stack || err) }) }
};
