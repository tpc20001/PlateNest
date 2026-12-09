'use strict';
/* 連線與更新：手機（Tailscale）連線資訊、GitHub 自動更新、常駐／結束程式。
   只在 EXE 的伺服器上有作用（http）；Android App（之後）或直接開 html 檔時自動隱藏。 */
(function () {
  if (!location.protocol.startsWith('http')) return;
  const $ = s => document.querySelector(s);
  const api = (p, b) => fetch(p, b === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then(r => r.json());
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let S_phoneNote = false;
  let info = null, up = null, applying = false, offline = 0, applied = false, installEvt = null, serveBusy = false;
  // https（Tailscale Serve）打開時：註冊 Service Worker → Chrome 可以「安裝」成 App
  if (window.isSecureContext && 'serviceWorker' in navigator && !/^(127\.|localhost)/.test(location.hostname)) navigator.serviceWorker.register('sw.js').catch(() => { });
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; draw() });

  const hdr = document.querySelector('header');
  const bar = document.createElement('span'); bar.style.cssText = 'margin-left:auto;display:flex;gap:8px;align-items:center;flex-wrap:wrap';
  bar.innerHTML = '<button class="sm" id="rmLog" title="下載 LOG（.txt），有問題傳給 Claude">📜 LOG</button><button class="sm acc" id="rmInst" hidden>📲 安裝 App</button><span id="rmLink" class="pill"></span><button class="sm" id="rmUpd" hidden></button><button class="sm" id="rmOpen">⚙ 連線／更新</button>';
  hdr.appendChild(bar);
  const banner = document.createElement('div'); banner.className = 'msg w'; banner.style.cssText = 'margin:8px 14px 0;display:none'; hdr.after(banner);
  const dlg = document.createElement('div');
  dlg.style.cssText = 'position:fixed;inset:0;background:#000a;display:none;align-items:flex-start;justify-content:center;z-index:50;overflow:auto;padding:20px 12px';
  dlg.innerHTML = '<div class="card" style="max-width:620px;width:100%;margin:0"><div class="row" style="justify-content:space-between"><h2 style="margin:0">⚙ 連線與更新</h2><button class="sm" id="rmClose">✕</button></div><div id="rmBody"></div></div>';
  document.body.appendChild(dlg);
  $('#rmOpen').onclick = () => { dlg.style.display = 'flex'; draw() };
  $('#rmClose').onclick = () => dlg.style.display = 'none';
  dlg.onclick = e => { if (e.target === dlg) dlg.style.display = 'none' };
  $('#rmUpd').onclick = () => doApply();
  $('#rmLog').onclick = () => window.LOGX && LOGX.download('PlateNest', (info && info.version) || '');
  $('#rmInst').onclick = async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; draw() };

  function urls() {
    if (!info || !info.tailscale) return [];
    return info.tailscale.ips.map(ip => `http://${ip}:${info.port}/`);
  }
  function upText() {
    if (!up) return '';
    return { idle: '', checking: '檢查中…', norepo: '還沒設定 GitHub 更新來源', latest: `已經是最新版（GitHub：V${esc(up.latest)}）`, newer: `🆕 有新版 V${esc(up.latest)}${up.kind === 'exe' ? '（這次要換外殼，會重開一次）' : '（熱更新，不用重開）'}`, done: '更新好了，重新整理中…',
      downloading: `下載新版中… ${up.pct}%`, restarting: '重新開啟中…', error: '⚠ ' + esc(up.err) }[up.state] || up.state;
  }
  function draw() {
    if (!info) return;
    const fa = document.activeElement; if (fa && fa.tagName === 'INPUT' && dlg.contains(fa)) return;   // 正在打字：先不要重畫（不然打的字會被清掉）
    const s = info.sys || {}, loc = info.local;
    const link = $('#rmLink');
    link.textContent = loc ? (info.remote ? `📱 ${Math.max(0, info.clients.filter(ip => !ip.startsWith('127.') && ip !== '::1').length)} 台手機連線中` : '') : '📱 已連到電腦';
    link.style.display = link.textContent ? '' : 'none';
    $('#rmInst').hidden = !installEvt;
    const u = $('#rmUpd'); u.hidden = !(up && (up.state === 'newer' || up.state === 'downloading' || up.state === 'restarting'));
    u.textContent = up && up.state === 'newer' ? `⬆ 更新到 V${up.latest}` : upText(); u.className = 'sm' + (up && up.state === 'newer' ? ' acc' : '');
    let h = `<div class="kv" style="margin:6px 0 10px"><div><small>這一版</small><b>V${esc(info.version)}</b></div><div><small>GitHub 最新</small><b>${up && up.latest ? 'V' + esc(up.latest) : '—'}</b></div><div><small>狀態</small>${upText() || '—'}</div></div>`;
    h += `<div class="row"><button id="rmChk">🔍 檢查更新</button>${up && up.state === 'newer' ? `<button class="acc" id="rmGo">⬆ 立即更新到 V${esc(up.latest)}</button>` : ''}
      <label class="row"><input type="checkbox" id="rmAuto" ${s.autoUpdate !== false ? 'checked' : ''}>有新版就自動更新</label></div>
      <label class="f" style="margin-top:10px">GitHub 更新來源（帳號/專案，例如 yourname/PlateNest）<input id="rmRepo" value="${esc(s.repo || info.defaultRepo || '')}" placeholder="帳號/PlateNest"></label>`;
    if (loc) h += `<label class="f" style="margin-top:6px">GitHub Token（repo 是私人的才要填；公開的留空）<input id="rmTok" type="password" placeholder="${info.hasToken ? '已經存了（要換再填）' : '公開 repo 留空'}"></label>`;
    h += `<div class="row" style="margin-top:6px"><button class="sm" id="rmSaveRepo">💾 存更新設定</button></div>`;
    if (info.remote) {
      const sv = info.serve || {};
      h += '<h2 style="margin-top:16px">📱 手機連線（Tailscale）</h2>';
      if (!loc) h += '<div class="msg i">你現在就是從手機（或別台裝置）連進來的。' + (location.protocol === 'http:' && sv.on ? `要「安裝」成 App，請改開 <b style="user-select:all">${esc(sv.url)}</b>` : '') + '</div>';
      if (info.tailscale.ok) {
        h += '<div class="mut" style="font-size:12.5px">手機、平板裝 Tailscale，登入跟電腦同一個帳號，顯示 Connected 後，用 Chrome 打開：</div>';
        if (sv.on) h += `<div class="msg i" style="margin-top:6px"><b>📲 可以安裝成 App 的網址（https）</b><div style="font:600 16px monospace;margin:6px 0;user-select:all;word-break:break-all">${esc(sv.url)}</div><div style="font-size:12.5px">Chrome 打開 → 右上 ⋮ →「安裝應用程式」（或畫面上的 📲 安裝 App）。第一次開要等幾秒（Tailscale 在申請憑證）。</div></div>`;
        else h += `<div class="msg w" style="margin-top:6px">現在只有 http 網址：手機只能「建立捷徑」，不能「安裝」。要安裝成 App → 開啟 HTTPS。</div>`;
        h += '<div class="mut" style="font-size:12.5px;margin-top:6px">備用（http，只能建立捷徑）：</div>' + urls().map(x => `<div style="font:600 14px monospace;margin:4px 0;user-select:all;word-break:break-all">${esc(x)}</div>`).join('');
        if (loc) h += `<div class="row" style="margin-top:8px">${sv.on ? '<button class="sm" id="rmSvOff">關掉 Tailscale 上 PlateNest 的埠</button>' : `<button class="acc" id="rmSvOn" ${serveBusy ? 'disabled' : ''}>${serveBusy ? '⏳ 開啟中…（最多 20 秒）' : '🔒 開啟 HTTPS（手機可以安裝成 App）'}</button>`}</div>`;
        if (sv.err) h += `<div class="msg w">⚠ ${esc(sv.err)}</div>`;
        if (sv.fixed443) h += '<div class="msg w">已經把 V0.0.03 誤佔的 443 關掉了（PlateNest 現在用自己的 :' + sv.port + '）。<b>TikLive 的手機網址如果打不開，到 TikLive 裡重新開一次它的 HTTPS。</b></div>';
        if (sv.others && sv.others.length) h += `<div class="mut" style="font-size:12px">Tailscale 上其他程式用的 HTTPS 埠：${sv.others.map(esc).join('、')}（PlateNest 不會動它們）</div>`;
        if (sv.enableUrl) h += `<div class="msg i">第一次要到 Tailscale 網站按「開啟」（只要一次）：<br><a href="${esc(sv.enableUrl)}" target="_blank" style="color:var(--cy);word-break:break-all">${esc(sv.enableUrl)}</a><br>開好後回來再按一次「開啟 HTTPS」。</div>`;
      } else h += '<div class="msg w">這台電腦找不到 Tailscale（沒裝、沒登入，或還在啟動）。裝好登入後按「重新找」。</div>';
      h += `<div class="row" style="margin-top:6px"><button class="sm" id="rmTs">🔄 重新找 Tailscale</button></div>`;
    }
    if (loc) h += `<h2 style="margin-top:16px">🖥 程式</h2>
      <label class="row"><input type="checkbox" id="rmKeep" ${s.keep ? 'checked' : ''}>常駐：電腦視窗關掉後，程式繼續開著給手機用</label>
      <div class="mut" style="font-size:12px">不勾的話：電腦視窗和手機都關掉 20 秒後，程式自己結束。</div>
      <div class="row" style="margin-top:8px"><button class="sm" id="rmQuit">⏻ 結束程式</button></div>`;
    $('#rmBody').innerHTML = h;
    $('#rmChk').onclick = async () => { up = { state: 'checking' }; draw(); up = await api('/api/update/check', {}); draw(); };
    if ($('#rmGo')) $('#rmGo').onclick = () => doApply();
    $('#rmAuto').onchange = e => api('/api/sys', { autoUpdate: e.target.checked }).then(refresh);
    $('#rmSaveRepo').onclick = async () => {
      const b = { repo: $('#rmRepo').value.trim() }; if ($('#rmTok') && $('#rmTok').value) b.ghToken = $('#rmTok').value.trim();
      await api('/api/sys', b); up = { state: 'checking' }; draw(); up = await api('/api/update/check', {}); await refresh();
    };
    if ($('#rmTs')) $('#rmTs').onclick = async () => { await api('/api/tailscale', {}); await refresh() };
    if ($('#rmSvOn')) $('#rmSvOn').onclick = async () => { serveBusy = true; draw(); try { info.serve = await api('/api/serve', { on: true }) } catch (e) { } serveBusy = false; await refresh() };
    if ($('#rmSvOff')) $('#rmSvOff').onclick = async () => { info.serve = await api('/api/serve', { on: false }); await refresh() };
    if ($('#rmKeep')) $('#rmKeep').onchange = e => api('/api/sys', { keep: e.target.checked }).then(refresh);
    if ($('#rmQuit')) $('#rmQuit').onclick = () => { if (confirm('結束 PlateNest？（手機也會斷線）')) api('/api/quit', {}).then(() => { document.body.innerHTML = '<p style="padding:30px">PlateNest 已結束，可以關掉這個視窗。</p>'; try { window.close() } catch (e) { } }) };
  }
  /** 更新：整個畫面變暗，中間「更新中」倒數 3 秒；好了就重新整理，還沒好就「請稍候」 */
  let ov = null;
  function overlay(msg, sub) {
    if (!ov) { ov = document.createElement('div'); ov.style.cssText = 'position:fixed;inset:0;z-index:100;background:#000b;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(2px)'; document.body.appendChild(ov) }
    ov.innerHTML = `<div style="background:var(--card);border:1px solid var(--bd2);border-radius:18px;padding:26px 34px;text-align:center;min-width:240px"><div style="font-size:18px;font-weight:700">🔄 ${msg}</div><div style="font-size:46px;font-weight:800;margin-top:6px">${sub}</div></div>`;
  }
  async function doApply() {
    if (applying) return; applying = true; applied = true;
    await api('/api/update/apply', {}).catch(() => { });
    const t0 = Date.now(); window.LOGX && LOGX.add(`更新：V${info && info.version} → V${up && up.latest}（${up && up.kind === 'exe' ? '換外殼' : '熱更新'}）`);
    const tick = async () => {
      const left = 3 - Math.floor((Date.now() - t0) / 1000);
      try { up = await api('/api/update') } catch (e) { }                 // 換外殼時會連不到（程式在重開），心跳那邊會負責重新整理
      if (up && up.state === 'error') { if (ov) { ov.remove(); ov = null } applying = false; draw(); alert('更新失敗：' + up.err); return }
      if (left > 0) overlay('更新中', left);
      else if (up && up.state === 'done') { overlay('更新好了', '✓'); setTimeout(() => location.reload(), 400); return }
      else overlay('更新中', `<span style="font-size:20px">請稍候…${up && up.pct ? ' ' + up.pct + '%' : ''}</span>`);
      setTimeout(tick, 500);
    };
    tick();
  }
  async function refresh() { try { info = await api('/api/info'); draw() } catch (e) { } }

  // 心跳：電腦離線提示；版本變了（更新完成）→ 自動重新整理
  setInterval(async () => {
    try {
      const p = await fetch('/ping', { cache: 'no-store' }).then(r => r.json());
      if (offline) { banner.style.display = 'none'; offline = 0 }
      if (info && p.version !== info.version) {
        // 電腦這邊（或是自己按的更新）→ 重新整理；手機／平板 → 不打斷，停在原本的版本，提示關掉重開
        if (info.local || applied) location.reload();
        else if (!S_phoneNote) { S_phoneNote = true; banner.className = 'msg i'; banner.style.display = 'block'; banner.textContent = `💡 電腦已經更新到 V${p.version}。這台先用原本的版本，關掉再打開就會換成新版。` }
      }
    } catch (e) {
      offline++;
      if (offline >= 2) { banner.style.display = 'block'; banner.textContent = applied || (up && up.state === 'restarting') ? '⏳ 正在換成新版（重開中），好了會自動重新整理…' : '⚠ 連不到電腦上的 PlateNest（電腦關了、睡著了，或 Tailscale 斷了）。會自動重試。' }
    }
  }, 3000);

  (async () => {
    await refresh();
    for (let i = 0; i < 20; i++) {              // 等開機時的檢查更新結果
      try { up = await api('/api/update') } catch (e) { break }
      if (up.state !== 'idle' && up.state !== 'checking') break;
      await new Promise(r => setTimeout(r, 1000));
    }
    draw();
    if (up && up.state === 'newer' && info.sys.autoUpdate !== false && info.local && !(typeof S !== 'undefined' && S.parts && S.parts.length)) {
      banner.style.display = 'block'; banner.textContent = `🆕 有新版 V${up.latest}，自動更新中…（關掉「自動更新」可以在 ⚙ 裡設定）`; doApply();
    }
  })();
})();
