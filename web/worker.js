// 排版在背景算（畫面不會卡住）
importScripts('core/nest.js');
onmessage = e => {
  const { job, parts, sheet, sheets, opt } = e.data;
  try {
    if (job === 'compare') postMessage({ ok: true, compare: Nest.compare(parts, sheets, opt).map(c => ({ sheet: c.sheet, count: c.count, sets: c.sets, util: c.util, ifBorder: c.ifBorder, extra: c.extra })) });
    else postMessage({ ok: true, result: Nest.nest(parts, sheet, opt) });
  } catch (err) { postMessage({ ok: false, message: String(err && err.stack || err) }) }
};
