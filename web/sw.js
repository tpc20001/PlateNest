/* PlateNest Service Worker：讓手機可以「安裝」成 App。
   不快取程式（每次都拿電腦上最新的），只有電腦連不到時顯示離線頁。 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || e.request.mode !== 'navigate') return;
  e.respondWith(fetch(e.request).catch(() => new Response(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="background:#0e1116;color:#e8ecf2;font:16px system-ui;padding:28px">' +
    '<h2>📡 連不到電腦上的 PlateNest</h2><p>請確認：</p><ol><li>電腦開著，PlateNest 有打開（或勾了「常駐」）</li><li>手機的 Tailscale 是「Connected」</li></ol>' +
    '<button onclick="location.reload()" style="font-size:16px;padding:10px 18px;border-radius:10px;border:0;background:#e51e63;color:#fff">🔄 再試一次</button></body>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});
