"""PlateNest 視窗程式（PyInstaller 打包成一個 PlateNest.exe）.

V0.0.02 起：
- 伺服器開在 8491，只讓「本機」和「Tailscale 網路（100.64.0.0/10）」連進來 → 手機裝 Tailscale 就能用瀏覽器打開，加到主畫面當 App。
  同一個 Wi-Fi 的其他人連不進來。
- 設定（板材、刀具、間距…）存在這台電腦 %APPDATA%\\PlateNest\\settings.json，電腦和手機共用。
- 自動更新：去 GitHub Releases 找新版 PlateNest.exe → 下載 → 換掉自己 → 重新開。
- 電腦視窗和手機都關掉 20 秒後，程式自己結束（設定「常駐」就不結束，用畫面上的「結束程式」關）。
"""
import os, sys, re, json, time, threading, subprocess, webbrowser, socket, ipaddress, urllib.request, tempfile
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path

PORT = 8491
HTTPS_PORT = PORT + 1000   # Tailscale 上 PlateNest 自己的 HTTPS 埠（照 VideoSift 規則：本機埠＋1000）。絕不碰 443（TikLive 在用），也不跑 serve reset
WEB = Path(getattr(sys, '_MEIPASS', Path(__file__).resolve().parent.parent)) / 'web'
NO_WINDOW = 0x08000000 if os.name == 'nt' else 0
FROZEN = bool(getattr(sys, 'frozen', False))
EXE = Path(sys.executable) if FROZEN else None
DATA = Path(os.environ.get('APPDATA') or Path.home() / '.config') / 'PlateNest'
DATA.mkdir(parents=True, exist_ok=True)
SETTINGS = DATA / 'settings.json'
LOG = DATA / 'platenest.log'
LOGDIR = DATA / 'LOG'
LOGDIR.mkdir(exist_ok=True)
last = [time.time()]
clients = {}          # ip → 最後一次 ping 時間
lock = threading.Lock()


def log(*a):
    try:
        with open(LOG, 'a', encoding='utf-8') as f: f.write(time.strftime('%Y-%m-%d %H:%M:%S ') + ' '.join(map(str, a)) + '\n')
    except Exception: pass


def read_version():
    try:
        m = re.search(r"VERSION\s*=\s*'([\d.]+)'", (WEB / 'app.js').read_text(encoding='utf-8'))
        return m.group(1) if m else '0.0.00'
    except Exception: return '0.0.00'


VERSION = read_version()
DEFAULT_REPO, EDITION = '', 'dev'
try:
    _u = json.loads((WEB / 'update.json').read_text(encoding='utf-8'))
    DEFAULT_REPO, EDITION = _u.get('repo', ''), _u.get('edition', 'dev')
except Exception: pass
REMOTE = EDITION != 'customer'      # 客戶正式版（V1.0.0 之後）：不開放手機連線、不找 Tailscale


def vtuple(v): return tuple(int(x) for x in re.findall(r'\d+', v or '0'))


# ------------------------------------------------------------------ 設定（電腦、手機共用）
def load_settings():
    try: return json.loads(SETTINGS.read_text(encoding='utf-8'))
    except Exception: return {}


def save_settings(d):
    tmp = SETTINGS.with_suffix('.tmp'); tmp.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding='utf-8'); os.replace(tmp, SETTINGS)


def sys_opt(k, d=None):
    return load_settings().get('_sys', {}).get(k, d)


# ------------------------------------------------------------------ 誰可以連
NETS = [ipaddress.ip_network(n) for n in ('127.0.0.0/8', '::1/128', '100.64.0.0/10', 'fd7a:115c:a1e0::/48')]


def allowed(ip):
    if not REMOTE: return ip in ('127.0.0.1', '::1')
    try:
        a = ipaddress.ip_address(ip.split('%')[0])
        if a.version == 6 and a.ipv4_mapped: a = a.ipv4_mapped
        if any(a in n for n in NETS): return True
        return bool(sys_opt('allowLan')) and a.is_private
    except Exception: return False


# ------------------------------------------------------------------ Tailscale 位址
ts_info = {'ips': [], 'dns': '', 'ok': False}


TS_EXE = [None]


def ts_cmd(*args, timeout=10):
    """跑 tailscale 指令，回傳 (returncode, 輸出文字)。找不到 tailscale → (-1, '')"""
    exes = [TS_EXE[0]] if TS_EXE[0] else (['tailscale'] if os.name != 'nt' else
            [os.path.expandvars(r'%ProgramFiles%\Tailscale\tailscale.exe'), os.path.expandvars(r'%ProgramFiles(x86)%\Tailscale\tailscale.exe'), 'tailscale'])
    for t in exes:
        try:
            out = subprocess.run([t, *args], capture_output=True, timeout=timeout, creationflags=NO_WINDOW)
            TS_EXE[0] = t
            return out.returncode, (out.stdout + out.stderr).decode('utf-8', 'ignore')
        except FileNotFoundError: continue
        except subprocess.TimeoutExpired as e:
            TS_EXE[0] = t
            return -2, ((e.stdout or b'') + (e.stderr or b'')).decode('utf-8', 'ignore')
        except Exception as e: return -1, str(e)
    return -1, ''


def find_tailscale():
    ips, dns = set(), ''
    for _ in (0,):
        try:
            rc, txt = ts_cmd('status', '--json', timeout=6)
            if rc == 0:
                j = json.loads(txt[txt.index('{'):]); s = j.get('Self') or {}
                for ip in s.get('TailscaleIPs') or []:
                    if '.' in ip: ips.add(ip)
                dns = (s.get('DNSName') or '').rstrip('.')
                break
        except Exception: pass
    try:
        for fam, *_, sa in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            if ipaddress.ip_address(sa[0]) in NETS[2]: ips.add(sa[0])
    except Exception: pass
    ts_info.update(ips=sorted(ips), dns=dns, ok=bool(ips))
    log('tailscale', ts_info)


# ------------------------------------------------------------------ Tailscale Serve：給手機一個 https 網址 → 可以「安裝」成 App
serve = {'on': False, 'url': '', 'enableUrl': '', 'err': '', 'busy': False, 'out': '', 'others': [], 'fixed443': False, 'port': HTTPS_PORT}


def serve_url():
    return f'https://{ts_info["dns"]}:{HTTPS_PORT}/' if ts_info.get('dns') else ''


def serve_json():
    rc, txt = ts_cmd('serve', 'status', '--json', timeout=6)
    if rc != 0 or '{' not in txt: return {}
    try: return json.loads(txt[txt.index('{'):])
    except Exception: return {}


def serve_status():
    j = serve_json(); tcp = {str(k) for k in (j.get('TCP') or {})}
    on = str(HTTPS_PORT) in tcp
    serve.update(on=on, url=serve_url() if on else '', others=sorted(p for p in tcp if p != str(HTTPS_PORT)))
    return serve


def fix_old_443():
    """V0.0.03 開 HTTPS 時誤用了 443（會蓋掉 TikLive）。只有 443 整個都指到 PlateNest（8491）才關掉它；有別的程式的設定就不動。"""
    try:
        web = serve_json().get('Web') or {}
        for host, cfg in web.items():
            if not str(host).endswith(':443'): continue
            prox = [str(h.get('Proxy') or '') for h in (cfg.get('Handlers') or {}).values()]
            if prox and all(f':{PORT}' in x for x in prox):
                rc, txt = ts_cmd('serve', '--https=443', 'off', timeout=15)
                serve['fixed443'] = True; log('fix 443 (V0.0.03 leftover) →', rc, txt[-200:])
    except Exception as e: log('fix 443 fail', e)


def serve_enable():
    """tailscale serve --bg --https=9491 http://127.0.0.1:8491：https://電腦名.xxx.ts.net:9491/ → 本機 8491。第一次可能要先在 Tailscale 網站按「開啟」。"""
    if serve['busy']: return serve
    serve.update(busy=True, err='', enableUrl='')
    try:
        if not ts_info.get('dns'): find_tailscale()
        rc, txt = ts_cmd('serve', '--bg', f'--https={HTTPS_PORT}', f'http://127.0.0.1:{PORT}', timeout=40)
        serve['out'] = txt[-800:]
        m = re.search(r'https://login\.tailscale\.com/\S+', txt)
        if m: serve['enableUrl'] = m.group(0)
        if rc == 0:
            serve.update(on=True, url=serve_url())
        elif rc == -1 and not txt:
            serve['err'] = '找不到 Tailscale（電腦沒裝？）'
        elif serve['enableUrl']:
            serve['err'] = '要先在 Tailscale 網站開啟 Serve／HTTPS（點下面的連結，開完再按一次）'
        elif 'access denied' in txt.lower() or 'permission' in txt.lower():
            serve['err'] = 'Tailscale 不給改設定：在 Tailscale 圖示右鍵確認是你登入的，或用系統管理員開一次 PlateNest'
        else:
            serve['err'] = '開啟失敗：' + (txt.strip().splitlines() or ['?'])[-1][:200]
        if serve['on']:
            d = load_settings(); d.setdefault('_sys', {})['serve'] = True; save_settings(d)
        log('serve', rc, serve)
    finally:
        serve['busy'] = False
    return serve


def serve_disable():
    rc, txt = ts_cmd('serve', f'--https={HTTPS_PORT}', 'off', timeout=20)
    serve.update(on=False, url='', err='' if rc == 0 else txt.strip()[-200:])
    d = load_settings(); d.setdefault('_sys', {})['serve'] = False; save_settings(d)
    return serve


def ts_startup():
    find_tailscale()
    if not ts_info['ok']: return
    fix_old_443()
    serve_status()
    if sys_opt('serve') and not serve['on']: serve_enable()


# ------------------------------------------------------------------ 更新（GitHub Releases）
upd = {'state': 'idle', 'latest': '', 'notes': '', 'asset': '', 'err': '', 'pct': 0, 'checked': 0}


def gh_open(url, accept='application/vnd.github+json', timeout=15):
    req = urllib.request.Request(url, headers={'User-Agent': 'PlateNest/' + VERSION, 'Accept': accept})
    tok = sys_opt('ghToken')
    if tok: req.add_header('Authorization', 'Bearer ' + tok)
    return urllib.request.urlopen(req, timeout=timeout)


def check_update():
    repo = (sys_opt('repo') or DEFAULT_REPO or '').strip().strip('/')
    if not repo:
        upd.update(state='norepo', err='還沒設定 GitHub 更新來源'); return upd
    upd.update(state='checking', err='')
    try:
        j = json.loads(gh_open(f'https://api.github.com/repos/{repo}/releases/latest').read().decode('utf-8'))
        tag = (j.get('tag_name') or '').lstrip('vV')
        asset = next((a for a in j.get('assets', []) if a.get('name', '').lower() == 'platenest.exe'), None)
        upd.update(latest=tag, notes=j.get('body') or '', asset=(asset or {}).get('url', ''), checked=time.time())
        if vtuple(tag) > vtuple(VERSION) and asset: upd['state'] = 'newer'
        elif vtuple(tag) > vtuple(VERSION): upd.update(state='error', err=f'V{tag} 還沒有 PlateNest.exe（可能還在打包，等幾分鐘）')
        else: upd['state'] = 'latest'
    except urllib.error.HTTPError as e:
        upd.update(state='error', err='GitHub 找不到這個 repo 或還沒有發版（%d）' % e.code if e.code == 404 else f'GitHub 回應 {e.code}')
    except Exception as e:
        upd.update(state='error', err=f'連不到 GitHub：{e}')
    log('check', upd['state'], upd['latest'], upd['err'])
    return upd


def apply_update():
    if not FROZEN: upd.update(state='error', err='原始碼執行中，不能自己更新（要用 EXE）'); return
    if upd['state'] != 'newer': return
    upd.update(state='downloading', pct=0)
    try:
        new = EXE.with_name(EXE.stem + '.new.exe')
        r = gh_open(upd['asset'], accept='application/octet-stream', timeout=60)
        total = int(r.headers.get('Content-Length') or 0); got = 0
        with open(new, 'wb') as f:
            while True:
                b = r.read(1 << 16)
                if not b: break
                f.write(b); got += len(b)
                if total: upd['pct'] = int(got * 100 / total)
        if got < 1_000_000: raise RuntimeError('下載的檔案太小，可能不完整')
        pid, ppid = os.getpid(), os.getppid()        # 單一檔案 EXE 其實是兩個程式（外層解壓的＋裡面的 Python），兩個都要等
        q = lambda x: str(x).replace("'", "''")
        ps1 = Path(tempfile.gettempdir()) / f'{EXE.stem}_update.ps1'
        logf = LOGDIR / time.strftime('%Y-%m-%d.log')
        ps1.write_text(f"""$ErrorActionPreference = 'Continue'
function W($m) {{ try {{ Add-Content -LiteralPath '{q(logf)}' -Value ((Get-Date -Format 'HH:mm:ss') + ' [更新] ' + $m) -Encoding UTF8 }} catch {{}} }}
W '開始：等舊版關掉'
$exe = '{q(EXE)}'
foreach ($id in @({pid}, {ppid})) {{
  $p = Get-Process -Id $id -ErrorAction SilentlyContinue
  if ($p -and ($id -eq {pid} -or $p.Path -eq $exe)) {{ try {{ Wait-Process -Id $id -Timeout 20 -ErrorAction Stop }} catch {{ W "舊版 $id 20 秒還沒關 → 強制關掉"; Stop-Process -Id $id -Force -ErrorAction SilentlyContinue }} }}
}}
$ok = $false
for ($i = 0; $i -lt 40; $i++) {{ try {{ Move-Item -LiteralPath '{q(new)}' -Destination $exe -Force -ErrorAction Stop; $ok = $true; break }} catch {{ Start-Sleep -Milliseconds 500 }} }}
if ($ok) {{ W '換好了，重新打開' }} else {{ W ('換不了（檔案被鎖住？）：' + $Error[0]) }}
Start-Process -FilePath $exe -ArgumentList '--reuse'
Remove-Item -LiteralPath $MyInvocation.MyCommand.Path -Force -ErrorAction SilentlyContinue
""", encoding='utf-8-sig')
        subprocess.Popen(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', str(ps1)],
                         creationflags=NO_WINDOW | 0x00000200, close_fds=True)     # 沒有黑框；CREATE_NEW_PROCESS_GROUP
        upd['state'] = 'restarting'; log('update → restart', upd['latest'])
        threading.Timer(1.0, lambda: os._exit(0)).start()
    except Exception as e:
        upd.update(state='error', err=f'下載失敗：{e}'); log('update fail', e)


# ------------------------------------------------------------------ 網頁伺服器
class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=str(WEB), **k)
    def log_message(self, *a): pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store'); super().end_headers()

    def js(self, obj, code=200):
        b = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code); self.send_header('Content-Type', 'application/json; charset=utf-8'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)

    def gate(self):
        ip = self.client_address[0]
        if not allowed(ip):
            self.send_error(403, 'PlateNest: only this PC and Tailscale devices'); return False
        last[0] = time.time()
        with lock: clients[self.who()] = time.time()
        return True

    def is_local(self):
        """電腦本機：來自 127.0.0.1，而且不是經過 Tailscale Serve（Serve 會帶 ts.net 的 Host 和 Tailscale-User-Login）"""
        host = (self.headers.get('Host') or '').split(':')[0].lower()
        return self.client_address[0] in ('127.0.0.1', '::1') and host in ('127.0.0.1', 'localhost', '') and not self.headers.get('Tailscale-User-Login')

    def who(self):
        if self.is_local(): return '127.0.0.1'
        fw = (self.headers.get('X-Forwarded-For') or '').split(',')[0].strip()
        return fw or self.headers.get('Tailscale-User-Login') or self.client_address[0]

    def body(self):
        n = int(self.headers.get('Content-Length') or 0)
        return json.loads(self.rfile.read(n).decode('utf-8') or '{}') if n else {}

    def do_GET(self):
        if not self.gate(): return
        p = self.path.split('?')[0]
        if p == '/ping': return self.js({'app': 'PlateNest', 'version': VERSION})
        if p == '/api/info':
            now = time.time()
            with lock: act = sorted(ip for ip, t in clients.items() if now - t < 12)
            loc = self.is_local()
            st = load_settings().get('_sys', {})
            return self.js({'version': VERSION, 'frozen': FROZEN, 'edition': EDITION, 'remote': REMOTE, 'port': PORT, 'tailscale': ts_info,
                            'me': self.who(), 'local': loc, 'serve': serve,
                            'clients': act, 'sys': {k: st.get(k) for k in ('repo', 'autoUpdate', 'keep', 'allowLan', 'serve')},
                            'hasToken': bool(st.get('ghToken')), 'defaultRepo': DEFAULT_REPO})
        if p == '/api/settings':
            d = load_settings(); d.pop('_sys', None); return self.js(d)
        if p == '/api/update': return self.js(upd)
        if p == '/api/log/export':                 # 最近 7 天的 LOG＋程式 LOG → 一個文字檔
            parts = []
            for f in sorted(LOGDIR.glob('*.log'))[-7:]: parts.append(f'===== {f.name} =====\r\n' + f.read_text(encoding='utf-8', errors='replace'))
            try: parts.append('===== platenest.log（程式）=====\r\n' + ''.join(LOG.read_text(encoding='utf-8', errors='replace').splitlines(True)[-400:]))
            except Exception: pass
            b = '\r\n'.join(parts).encode('utf-8')
            self.send_response(200); self.send_header('Content-Type', 'text/plain; charset=utf-8'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b); return
        return super().do_GET()

    def do_POST(self):
        if not self.gate(): return
        p = self.path.split('?')[0]
        try: b = self.body()
        except Exception: return self.js({'err': 'bad json'}, 400)
        if p == '/api/settings':                   # 一般設定：整包或部分
            with lock:
                d = load_settings(); sysd = d.get('_sys', {}); d.update({k: v for k, v in b.items() if k != '_sys'}); d['_sys'] = sysd; save_settings(d)
            return self.js({'ok': True})
        if p == '/api/sys':                        # 系統設定：更新來源、常駐…（只有電腦本機能改 token 和 allowLan）
            local = self.is_local()
            with lock:
                d = load_settings(); s = d.setdefault('_sys', {})
                for k in ('repo', 'autoUpdate', 'keep'):
                    if k in b: s[k] = b[k]
                if local:
                    for k in ('ghToken', 'allowLan'):
                        if k in b: s[k] = b[k]
                save_settings(d)
            return self.js({'ok': True})
        if p == '/api/log':
            who = 'PC' if self.is_local() else '手機 ' + self.who()
            try:
                with lock, open(LOGDIR / time.strftime('%Y-%m-%d.log'), 'a', encoding='utf-8') as f:
                    for ln in (b.get('lines') or [])[:500]: f.write(f'[{who}] {str(ln)[:2000]}\n')
            except Exception as e: log('log write fail', e)
            return self.js({'ok': True})
        if p == '/api/update/check':
            return self.js(check_update())
        if p == '/api/update/apply':
            threading.Thread(target=apply_update, daemon=True).start(); return self.js({'ok': True})
        if p == '/api/quit' and not self.is_local():
            return self.js({'err': '只能在電腦上結束'}, 403)
        if p == '/api/quit':
            self.js({'ok': True}); threading.Timer(0.5, lambda: os._exit(0)).start(); return
        if p == '/api/tailscale':
            find_tailscale(); serve_status(); return self.js(ts_info)
        if p == '/api/serve':                       # 開／關 https（只有電腦本機能改）
            if not self.is_local(): return self.js({'err': '只能在電腦上改'}, 403)
            return self.js(serve_enable() if b.get('on') else serve_disable())
        return self.js({'err': 'not found'}, 404)


H.extensions_map.update({'.js': 'application/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8',
                         '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webmanifest': 'application/manifest+json'})


def running():
    try:
        op = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        return json.loads(op.open(f'http://127.0.0.1:{PORT}/ping', timeout=1).read()).get('version', '')
    except Exception:
        return None


def open_window():
    url = f'http://127.0.0.1:{PORT}/'
    if os.name == 'nt':
        for c in (r'%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe', r'%ProgramFiles%\Microsoft\Edge\Application\msedge.exe',
                  r'%ProgramFiles%\Google\Chrome\Application\chrome.exe', r'%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe'):
            c = os.path.expandvars(c)
            if os.path.isfile(c):
                subprocess.Popen([c, f'--app={url}', '--window-size=1400,900'], creationflags=NO_WINDOW); return
    webbrowser.open(url)


def main():
    old = running()
    if old is not None:
        if vtuple(old) >= vtuple(VERSION): open_window(); return
        try:   # 舊版還開著 → 叫它結束，換新版
            op = urllib.request.build_opener(urllib.request.ProxyHandler({}))
            op.open(urllib.request.Request(f'http://127.0.0.1:{PORT}/api/quit', data=b'{}', method='POST'), timeout=2)
        except Exception: pass
        time.sleep(1.5)
    # 清掉更新留下的檔案
    if FROZEN:
        try: EXE.with_name(EXE.stem + '.new.exe').unlink(missing_ok=True)
        except Exception: pass
    try:
        srv = ThreadingHTTPServer(('0.0.0.0' if REMOTE else '127.0.0.1', PORT), H)
    except OSError as e:
        log('bind fail', e); open_window(); return
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    if REMOTE: threading.Thread(target=ts_startup, daemon=True).start()
    threading.Thread(target=check_update, daemon=True).start()
    log('start', VERSION, 'frozen' if FROZEN else 'src')
    if '--reuse' not in sys.argv: open_window()      # 自動更新後重開：舊視窗自己重新整理，不再開一個
    while True:
        time.sleep(5)
        if '--stay' in sys.argv or sys_opt('keep'): continue
        if time.time() - last[0] > 20: break      # 電腦視窗、手機都關了
        if upd['state'] in ('downloading', 'restarting'): continue
    srv.shutdown()


if __name__ == '__main__':
    main()
