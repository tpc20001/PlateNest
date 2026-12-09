'use strict';
/* 設定同步：電腦 EXE 有開伺服器時，板材、刀具、間距…存在電腦上，電腦視窗和手機共用同一份。
   在 app.js 之前載入：先把電腦上的設定放進這個瀏覽器的 localStorage，app.js 照舊讀。 */
(function () {
  if (!location.protocol.startsWith('http')) return;
  try {
    const x = new XMLHttpRequest(); x.open('GET', '/api/settings', false); x.send();
    if (x.status === 200) { const d = JSON.parse(x.responseText || '{}'); for (const k in d) localStorage.setItem('pn_' + k, JSON.stringify(d[k])) }
  } catch (e) { }
  let q = {}, t = 0;
  window.PNSync = (k, v) => {
    q[k] = v; clearTimeout(t);
    t = setTimeout(() => { const b = q; q = {}; fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).catch(() => { }) }, 400);
  };
})();
