'use strict';
/* LOG：每一步都記下來（讀檔、排版的每個方法、花多久、錯誤）。
   有電腦伺服器時存到電腦 %APPDATA%\PlateNest\LOG\日期.log（手機的也存在電腦上）；右上「📜 LOG」下載成 .txt 傳給 Claude。 */
(function () {
  const lines = [], q = []; let t = 0;
  const http = location.protocol.startsWith('http') && !window.PN_WEB;   // 網頁版：只留在這個瀏覽器，不送出去
  const ts = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3, '0')}` };
  function flush() {
    clearTimeout(t); if (!http || !q.length) return Promise.resolve();
    const b = q.splice(0); return fetch('/api/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lines: b }), keepalive: true }).catch(() => { });
  }
  function add(msg, lvl) {
    const line = `${ts()} ${lvl === 'err' ? '❌ ' : lvl === 'warn' ? '⚠ ' : ''}${msg}`;
    lines.push(line); if (lines.length > 3000) lines.splice(0, 1000);
    q.push(line); clearTimeout(t); t = setTimeout(flush, 800);
    try { if (lvl === 'err') console.error(line); } catch (e) { }
  }
  async function download(appName, ver) {
    await flush();
    let text = '';
    if (http) { try { const r = await fetch('/api/log/export'); if (r.ok) text = await r.text() } catch (e) { } }
    if (!text) text = lines.join('\r\n');
    const head = `${appName} V${ver}　${new Date().toLocaleString()}\r\n${navigator.userAgent}\r\n螢幕 ${screen.width}×${screen.height}\r\n\r\n`;
    const d = new Date(), p = n => String(n).padStart(2, '0');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + head + text], { type: 'text/plain;charset=utf-8' }));
    a.download = `${appName}_LOG_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.txt`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 1000);
  }
  window.addEventListener('error', e => add(`程式錯誤：${e.message}（${(e.filename || '').split('/').pop()}:${e.lineno}）`, 'err'));
  window.addEventListener('unhandledrejection', e => add(`程式錯誤：${e.reason && (e.reason.stack || e.reason.message) || e.reason}`, 'err'));
  window.addEventListener('pagehide', flush);
  window.LOGX = { add, flush, download, lines };
  add(`── 打開畫面（${/Android|iPhone|iPad/i.test(navigator.userAgent) ? '手機／平板' : '電腦'}，${location.host || '本機檔案'}）`);
})();
