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
  /** 每一版的更新紀錄（CHANGELOG.json，最新在上） */
  let CL = null;
  fetch('CHANGELOG.json', { cache: 'no-store' }).then(r => r.json()).then(j => { CL = j; const b = document.querySelector('#rmLog2'); if (b) b.innerHTML = changeLog() }).catch(() => { });
  function changeLog() {
    if (!CL) return '<span class="mut">讀取中…</span>';
    return CL.map(v => `<div style="margin-bottom:8px"><b>V${esc(v.version)}</b> <span class="mut">${esc(v.date || '')}</span><ul style="margin:2px 0 0;padding-left:18px">${(v.items || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>`).join('');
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
      <div class="mut" style="font-size:12.5px;margin:10px 0 4px">📋 每一版改了什麼（最新的在最上面）</div>
      <div id="rmLog2" style="max-height:220px;overflow:auto;border:1px solid var(--bd2);border-radius:10px;padding:8px 10px;font-size:12.5px;background:var(--input)">${changeLog()}</div>`;
    if (info.remote) {
      const sv = info.serve || {};
      const step = !loc ? 3 : !info.tailscale.ok ? 1 : !sv.on ? 2 : 3, ok = !loc || sv.on;
      const dot = (n, t) => `<span class="pstep ${step > n || ok ? 'done' : step === n ? 'cur' : ''}">${step > n || ok ? '✓' : n} ${t}</span>`;
      h += `<h2 style="margin-top:16px">📱 用手機／平板操作</h2>
      <div class="pflow"><div class="pdev">💻<small>這台電腦</small></div><div class="pline ${ok ? 'on' : ''}"><span>🔒 Tailscale（私人連線）</span></div><div class="pdev">📱<small>手機／平板</small></div></div>
      <div class="mut" style="font-size:12.5px;text-align:center">開了以後，手機上就有一個跟電腦<b>一模一樣</b>的 PlateNest：可以放零件、排版、轉出。<br>東西都存在這台電腦，所以電腦要開著。只有你自己的手機連得到，別人連不到。</div>
      <div class="pstat ${ok ? 'on' : ''}">${ok ? '🟢 手機可以連了' : '⚪ 手機還不能連'}</div>
      <div class="psteps">${dot(1, '裝 Tailscale')}${dot(2, '開啟連線')}${dot(3, '手機打開')}</div>`;
      if (!loc) h += '<div class="msg i">✅ 你現在就是用手機／平板連進來的。</div>';
      else if (step === 1) h += `<div class="msg w"><b>現在要做：</b>電腦和手機都裝 <b>Tailscale</b>（免費 App），登入<b>同一個帳號</b>。<br>裝好後按 → <button class="sm" id="rmTs">🔄 好了，重新檢查</button></div>`;
      else if (step === 2) {
        h += `<div class="msg i"><b>現在要做：</b>按這個按鈕 → <button class="acc sm" id="rmSvOn" ${serveBusy ? 'disabled' : ''}>${serveBusy ? '⏳ 開啟中…' : '📱 開啟手機連線'}</button></div>`;
        if (sv.enableUrl) h += `<div class="msg w">第一次要到 Tailscale 網站按一下「開啟」（只要一次）：<br><a href="${esc(sv.enableUrl)}" target="_blank" style="color:var(--cy);word-break:break-all">${esc(sv.enableUrl)}</a><br>開好後回來再按一次「開啟手機連線」。</div>`;
        if (sv.err && !sv.enableUrl) h += `<div class="msg w">⚠ ${esc(sv.err)}</div>`;
      } else {
        h += `<div class="msg i"><b>手機上這樣做：</b>打開 Tailscale → 用 Chrome 開這個網址：<div class="row" style="margin:6px 0;gap:6px"><span style="font:600 15px monospace;user-select:all;word-break:break-all">${esc(sv.url)}</span><button class="sm" id="rmCopy">📋 複製</button></div>再按右上「⋮ → <b>安裝應用程式</b>」，手機桌面就會多一個 PlateNest 圖示，以後點它就好。</div>`;
        if (loc) h += '<details style="margin-top:4px"><summary>其他</summary><div class="row" style="margin-top:6px"><button class="sm" id="rmSvOff">關閉手機連線</button></div></details>';
      }
    }
    if (loc) h += `<h2 style="margin-top:16px">🖥 程式</h2>
      <label class="row"><input type="checkbox" id="rmKeep" ${s.keep ? 'checked' : ''}>常駐：電腦視窗關掉後，程式繼續開著給手機用</label>
      <div class="mut" style="font-size:12px">不勾的話：電腦視窗和手機都關掉 20 秒後，程式自己結束。</div>
      <div class="row" style="margin-top:8px"><button class="sm" id="rmQuit">⏻ 結束程式</button></div>`;
    $('#rmBody').innerHTML = h;
    $('#rmChk').onclick = async () => { up = { state: 'checking' }; draw(); up = await api('/api/update/check', {}); draw(); };
    if ($('#rmGo')) $('#rmGo').onclick = () => doApply();
    $('#rmAuto').onchange = e => api('/api/sys', { autoUpdate: e.target.checked }).then(refresh);
    if ($('#rmTs')) $('#rmTs').onclick = async () => { await api('/api/tailscale', {}); await refresh() };
    if ($('#rmSvOn')) $('#rmSvOn').onclick = async () => { serveBusy = true; draw(); try { info.serve = await api('/api/serve', { on: true }) } catch (e) { } serveBusy = false; await refresh() };
    if ($('#rmSvOff')) $('#rmSvOff').onclick = async () => { info.serve = await api('/api/serve', { on: false }); await refresh() };
    if ($('#rmKeep')) $('#rmKeep').onchange = e => api('/api/sys', { keep: e.target.checked }).then(refresh);
    if ($('#rmCopy')) $('#rmCopy').onclick = () => { const u = (info.serve || {}).url || ''; (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => { $('#rmCopy').textContent = '✓ 已複製' }, () => prompt('複製這個網址', u)) };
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
