# PlateNest 板材排版 — 交接文件（給新對話）

> 這份是在「3D STEP 討論版」那個對話裡做的前期準備。新對話請先看這份。
> 原始碼：`PlateNest_Kit_V0.0.15.zip`；GitHub：tpc20001/PlateNest（push main → Actions 自動發 Release）（解壓縮後點 `BUILD_EXE.bat`，桌面會出現一個 `PlateNest.exe`）。

## 1. 這套軟體要做什麼
- 只負責**排版**：把零件（STEP 或 DXF）放進一塊或好幾種長方形板材，算出一片最多放幾個、怎麼放最省料。
- 跟 **PlateCut**（另外一套，出 NC 的）**完全分開、不相通**，各自獨立。
- **可以傳給朋友用**：Windows 上就是**一個 `PlateNest.exe`**，點兩下就開。

## 2. 使用者的需求（照原話整理）
### 平台
- **Windows**：一定要。BAT 做出單一 EXE，可以直接傳給朋友。
- **Android**：要做 APK，手機、平板都要能用，功能不閹割。電腦版和手機版**不相通**，各自是獨立的 App。
- **Apple（iOS）**：先不要。iOS 要 Mac 和每年付費的開發者帳號才能裝。

### 輸入
- **STEP**（SolidWorks 轉出）：2D 板件。
  - 自動判斷哪一面朝下。
  - 判斷不出來時讓使用者選：要有 3D 預覽的懸浮窗，像「3D 設計討論板」那種介面。
- **DXF**：可能是**工程圖**，上面有尺寸標注、圖框、標題欄、中心線、好幾個視圖、要雷雕或印刷的 **Logo**。
  - 只留「要加工的」：外輪廓，加上裡面要加工的孔和槽。
  - 尺寸、圖框、文字、Logo 都要拿掉。

### 零件設定
- 可以勾「可旋轉／不可旋轉」。
  - 可旋轉：**只能 0、90、180、270 度**，不能有特殊角度，**不能鏡射**。
  - 不可旋轉：先在左邊的零件分頁把它擺正（設好方向），再開始排。
- 零件在 2D 圖裡可能是歪的：要能先擺正，自動擺正或手動設角度都可以。

### 數量
1. **指定數量**：每個零件要幾個。
2. **比例**：例如 1：2：3，一套一套放。
3. **至少**：例如第一個 STEP 一定要多少個，再推算其他零件還能塞多少。
4. **多種條件搭配**。設定互相衝突的時候，衝突的選項要**反白／變灰**。

### 排版
- 照**真實外形**排：例如 C 形零件要能**互扣**，不能只用外框方塊排。
- **多種板材比較**：可以存好幾種板材尺寸，看哪一種排最多。
- **外圍不能用的邊**：例如碳纖板最外圍 5 mm 不能用。
  - 要算出「如果這 5 mm 也能用，可以多排幾個」，讓使用者自己評估。
- **刀具、間距可以設定**：零件之間要留刀路的空間。

### 交接要求
- 這一套要搬到**另一個對話**繼續做。
- 給一份 MD（就是這份）和一個安裝檔。

## 3. 目前做好的（V0.0.01，前期）
| 項目 | 狀態 | 在哪裡 |
|---|---|---|
| STEP 讀取（純 JS，不用套件） | ✅ 跟 PlateCut 的 Python 版結果一樣；可翻面、換板厚方向 | `core/step2d.js` |
| DXF 讀取＋清理工程圖 | ✅ 自動拿掉尺寸／文字／中心線／圖框／不要的圖層；線頭尾接成封閉；好幾個視圖分開；最小特徵過濾 Logo；比例、單位 | `core/dxf2d.js` |
| 真實外形排版 | ✅ 點陣（0.5／0.25 mm）、0／90／180／270、不鏡射、可勾不可旋轉、自動擺正 | `core/nest.js` |
| 互扣 | ✅ 自動找「兩個一組」的最好扣法（L 形 300×200：互扣 21 個 vs 方框 12 個） | `findPair()` |
| 數量模式 | ✅ 指定數量／比例（一套一套，可再多塞）／至少＋塞滿／塞滿 | `runOnce()` |
| 比較板材＋外圍 5 mm 試算 | ✅ | `compare()` |
| 間距檢查 | ✅ 排完逐一量真實距離，保證 ≥ 間距、不重疊 | `verify()` |
| 畫面 | ✅ 電腦、手機同一份；背景計算（Web Worker）不卡；預覽圖；匯出 DXF／SVG／報告 | `web/` |
| Windows 單一 EXE | ✅ 寫好了，**還沒在 Windows 上實際跑過** | `build/` |
| Android APK | ⏸ 開發期先用 Tailscale＋手機 Chrome「加到主畫面」 | `web/remote.js` |
| STEP 選底面的 3D 懸浮窗 | ⚠️ 目前只有「🔄 翻面／↪ 換方向」按鈕，3D 視窗要從 PlateCut 搬過來 | PlateCut `app.js` 的 `view3d()` |
| 衝突選項反白 | ⚠️ 換數量模式時，不用的欄位會變灰；更細的衝突檢查還沒做 | — |

測試：`node tests/run_tests.js`（17 項全過）。測試檔有 BM0101 STEP、工程圖 DXF 範例、L 形 DXF。

## 3b. V0.0.02（開發環境）
- **開發期間**：電腦和手機用 **Tailscale** 互連（使用者要求，參考他的 VideoSift Kit 做法；VideoSift Kit 這次沒收到，細節之後再對齊）。
  - EXE 伺服器開 `0.0.0.0:8491`，但只讓 127.0.0.1、100.64.0.0/10、fd7a:115c:a1e0::/48 連（⚙ 裡可開 allowLan，只能電腦本機改）。
  - 手機：Chrome 開 `http://<Tailscale IP>:8491/` → 加到主畫面。畫面同一份，功能一樣；排版在手機上算。
  - 設定存電腦 `%APPDATA%\PlateNest\settings.json`（`/api/settings`），`web/sync.js` 開頁時同步進 localStorage。
- **自動更新**：`/api/update/check` 查 GitHub Releases latest（`web/update.json` 的 repo，或 ⚙ 裡設定），有新版 `PlateNest.exe` → 下載成 `.new.exe` → bat 等舊程式結束 → 換檔 → `--reuse` 重開 → 舊視窗、手機看到版本變了自動重新整理。
- **GitHub Actions**：`.github/workflows/release.yml`，push main → 讀 `app.js` 的 VERSION → 沒有這個 Release 就測試、做 EXE、發 `v版本`。
- 檔案：`build/nestapp.py`（伺服器、更新）、`web/remote.js`（⚙ 連線／更新 畫面）、`web/sync.js`、`web/manifest.webmanifest`、`docs/GitHub設定.md`。
- `build.ps1` 參數：`-CI`（雲端用）、`-Repo 帳號/專案`、`-Edition dev|customer`。

## 3b-2. V0.0.03：手機「安裝」成 App
- Chrome 安裝 PWA 一定要 https → 用 **Tailscale Serve**：`tailscale serve --bg 8491` → `https://電腦名.tailnet.ts.net/` 轉到本機 8491。
- ⚙ 裡「🔒 開啟 HTTPS」（只有電腦本機能按）；第一次 Tailscale 會回一個 login.tailscale.com 的網址要開 Serve／HTTPS 憑證，畫面會顯示。開成功後記住（_sys.serve），下次開程式自動確認。
- 經過 Serve 進來的連線 IP 是 127.0.0.1 → 用 Host（ts.net）和 `Tailscale-User-Login` 判斷不是本機（`is_local()`），不能改 Token／HTTPS／結束程式。
- `web/sw.js`：只做離線頁，不快取（保證拿到最新）。`icon-512.png`、manifest 有 id／scope。
- V0.0.04：**Tailscale HTTPS 埠一律用 本機埠＋1000＝9491**，`serve --bg --https=9491 http://127.0.0.1:8491`；關閉只關 9491。**絕不碰 443（TikLive）、不跑 serve reset。** V0.0.03 誤用 443，開程式時 `fix_old_443()` 只在 443 全部指到 8491 時才關掉。

## 3b-3. 讀過 VideoSift Kit V0.6.76（SortCut）的做法（使用者說：已經做到的不用硬改，先了解）
| 項目 | VideoSift | PlateNest 現在 | 之後要不要跟 |
|---|---|---|---|
| Tailscale HTTPS | 自己的埠＝本機埠＋1000（TikLive 443、FusionStitch 9361、SortCut 9461）；顯示其他程式的埠 | ✅ V0.0.04 照做（9491） | — |
| 本機伺服器 | 只聽 127.0.0.1；Tailscale IP／區網 http 是選項（預設關） | 0.0.0.0，只放本機＋100.64/10 | 可以改成預設只聽 127.0.0.1 |
| 手機登入 | PIN（雜湊加鹽、錯 4 次鎖 5 分鐘、token cookie、唯讀 PIN、登出所有手機） | 沒有（靠 Tailscale 帳號） | 建議加，尤其以後給朋友用 |
| 更新 | Releases 放 update.json＋程式 zip（熱更新不用關）＋外殼 zip；SHA-256 檢查；開 1 分鐘後、每 6 小時檢查；按了才更新；內附 cacert（有些 Windows 缺 GitHub 根憑證） | 直接換整個 EXE；開程式就檢查、預設自動 | 加 SHA-256、cacert；檔案大了再考慮熱更新 |
| Actions | 編譯檢查、模組檢查、畫面 smoke test、截圖推 ui-shots 分支給 AI 看、`--latest`；可用 RELEASE_TOKEN 放到另一個公開 repo | 測試＋打包＋發版 | 可以加畫面截圖 |
| 手機 | 連線狀態列、QR code（hz_qr.py 純 Python）、PNG 圖示自己畫 | 有斷線提示；沒有 QR | QR 可以加 |

## 3b-4. V0.0.05
- **訂單下板最省料**（`Nest.planOrder`）：比較板材後填「要做幾個」→ 每種板材幾片、最多混 3 種，照板材總面積→片數→種類數→多出排。使用者原話：訂 1000 片，一片放 334 做 3 片 OK；一片放 800 要做 2 片浪費 600 不選；也要能大的 2 片＋小的 1 片這種搭配。
- 指定數量模式按比較：用 ratio＝qty 塞滿算一片幾套。
- **LOG**（`web/log.js`）：每一步寫 LOG，存電腦 `%APPDATA%\PlateNest\LOG\日期.log`；📜 LOG 下載 .txt。使用者偏好：有問題他手動傳 LOG 檔，不要自動上傳 GitHub。
- 計算中顯示步驟＋秒數＋⏹ 停止。精度改名「排版格子大小」。
- STEP 只留外框＋穿透孔（上下兩面都有的洞），Pocket 忽略。使用者說 V0.0.02 拖一個有 Pocket 的零件會卡住 → **還沒拿到檔案**，等他傳 STEP 或 LOG。
- 開發起手包 AppKit（通用版，Example）另外做好了，以後新軟體都用它開始。

## 3b-5. V0.0.06（使用者語音交代的一大串）
- 數量：主模式 `set`（每套幾個＝ratio，內部用 ratio 模式、不多塞）；「要做多少」tgtMin～tgtMax 可不填／先填／後填／範圍。舊「指定數量」「至少＋塞滿」收進「進階算法」；「塞滿」「比例」併進 set。客戶的說法是「一套 A 三個、B 五個」，不要叫比例。
- 數字欄 ▲▼＋滾輪（`spinify()`，`data-spin`）。
- 📐 調整角度對話框（`angleDlg()`）：放大零件、格線、虛線外框＋尺寸、下方半透明扇形量角器（−90～+90，指針往左＝逆時針＝正）、±1／±0.1、滾輪 0.1（Shift 1）、自動擺正、轉 90、歸零。使用者說卡榫板常有斜的，擺正很重要；想要像手機相機那種轉盤。
- 板材：on（勾選比較）、price、stock（''＝不限）。刪除改到「⋯」選單（還有複製），要 confirm。
- planOrder 加 price／stock／max／sort。使用者說：最划算不一定是排最多的，大板／特殊板比較貴，要能自己選。
- 使用者 V0.0.05 填 80 個可以跑了（V0.0.02 卡 5～6 分鐘，原因不明；有 LOG 了，再卡就看 LOG）。

## 3b-6. V0.0.07
- 自動更新：bat 換成隱藏的 PowerShell（等 pid 和 ppid：單一檔案 EXE 是兩個程式），LOG 寫在 LOG\日期.log「[更新]」。使用者 V0.0.04→05 時黑框卡住，手動把 .new.exe 改名才好。
- 一行一行：改成「沿對角線鏡射零件 → 照列排 → 鏡射回來」（`mirPart`），零件只有旋轉，從左下角開始。快取改 WeakMap（之前 Object.assign 會把 _pair 帶到複製的零件）。
- 整齊排列 `runNeat`：每種零件一段、格子、同方向（可以用互扣的一對當格子），ratio 用二分找最多套。使用者說整齊的廠商報價比較低，寧願少幾個。
- 板材刪除：像淘寶購物車，「✏️ 編輯」→ 勾 → 刪除／複製 → 完成。
- Actions 多「試開 EXE」：開 --stay、ping、/api/quit。
- 使用者問過：EXE 給別人會不會跳警告 → 防火牆只有開發版（對外開埠）；藍色 SmartScreen 要簽章或上架 Microsoft Store；他不想註冊。也提過網頁版（GitHub Pages）可以完全不跳警告，還沒決定。

## 3b-7. V0.0.08（使用者語音一大串）
- 旋轉：`p.rots`（[90,180,270] 勾選）→ `Nest.rotsOf()`；鏡射策略把 r 換成 −r。使用者：直紋／斜紋板不能轉 90°。
- 整齊排列多零件：直的區塊，清單順序左到右，寬度照需要數量；不同零件不混。
- 單片結果 `sheetsNeeded()`：要幾片／做得出／多出／庫存；「放不下」只在庫存不夠。例：一片 50、要 260 → 6 片、多 40。
- 💬 跟客戶談：下修到 (k−1) 片剛好的數量、做滿當備品、加沒勾的板材的搭配。比較時沒勾的板材也算（分開列）。
- 板材結果右鍵／長按 → 零件不用這種板材（`S.ban[零件名]`，存起來、寫 LOG）；顯示變灰＋刪除線，不進推薦。使用者怕以後又能用 → 不要隱藏。
- 轉盤：大圓只露 ~30° 弧、刻度沒數字、指針固定、左右拖。
- STEP 拿掉 Pocket 過濾（使用者：小於 3 mm 的不見了；圖案要原封不動，只用外框排）。
- 自動更新：V0.0.05→06 一樣卡黑框（舊版的 bat）；V0.0.07 起是新的 PowerShell 版本，07→08 才會用到新的。使用者推測跟平板連線有關（應該不是）；他說平板停在舊版也沒關係。
- 起手包 Example（tpc20001/Example）雲端打包＋試開 EXE＋update.json 都成功。

## 3b-8. V0.0.09：熱更新（使用者很討厭換外殼）
- `build/nestapp.py` 的 **`SHELL_VERSION`**（現在 2）。**改了 nestapp.py 而且舊外殼跑不動新程式時才加一** → 那次才換 EXE；平常只熱更新。
- Release 檔案：`PlateNest.exe`、`PlateNest_app_V<版本>.zip`（web/＋core＋pkg.json {version, shell}）、`update.json` {version, shell, app{url,sha256}, exe{url,sha256}, notes}。
- 外殼讀 `releases/latest/download/update.json`；shell ≤ 自己 → 下載程式包 → SHA-256 → 解壓到 `%APPDATA%\PlateNest\app\<版本>` → 切換 WEB（不重開）→ 畫面倒數 3 秒重新整理。開機時 `pick_web()` 選最新、外殼跑得動的那份。留現在＋上一版。
- V0.0.07／08 的舊外殼還是用 API 找 `PlateNest.exe`（還有發）→ 換一次 EXE 到 V0.0.09 之後就都是熱更新。
- **通用存檔區** `/api/store/<名稱>`（GET／POST JSON，`%APPDATA%\PlateNest\store\`，每天留一份 .bak）：歷史訂單、加工設定都用它 → 不用改外殼。
- 分頁：排版報價／歷史訂單／設定。設定＝板材庫存完整表（hide＝第一頁不顯示、不比較）。第一頁拿掉單價。
- 📏 調整外圍試試：結果左上，按了才算（使用者：預設 5 mm，背景不要算 3 mm）。
- 💬 建議最多 3 條；比較表照樣全部列。

## 3b-9. V0.0.10（做了；第一個熱更新版）
- **加工時間估算**：同一把刀沿外框＋孔切（Contour），路徑長／進給＋下刀時間；設定頁填刀具、進給、每刀深度、下刀時間。
- **📤 轉出**：再確認一次板材選擇（可以調）→ 估價（資料不夠顯示「—」，夠了顯示範圍，越來越窄）→ 存進歷史。
- **歷史訂單**：之後回填廠商實際報價、實際用了幾張板材（廠商可能說要 6 張）→ 每筆拿來修正「時間→價錢」的換算（滾動調整、資料越多越準）。
- 用 `/api/store/history`（熱更新就能上，不用換外殼）。
- 實作：`partMin()`（周長×刀數÷進給＋圖形數×刀數×下刀秒）、`unitMin()`（一套／一個）、`exportDlg(cands)`、`priceModel()`（每分鐘價錢＝(實際報價−[含板材時的板材費])÷估分鐘，取 20%／50%／80% 分位數，≥3 筆才估）、`drawHistory()`。
- 設定 `S.mach`：feed、step、plunge、setup、thick、inclMat（廠商報價含不含板材費，預設不含）。**還沒問使用者廠商報價含不含板材費。**

## 3b-10. V0.0.11
- 板材框 `#sheetsBox`：預設 5 列高、可以拉（`resize:vertical`，存 `sheetsH`）、可以鎖（`sheetsLock`）；`sheetOrder()` 勾的在上；`reorderSheets()` 1 秒後 FLIP 動畫，捲動位置不動（使用者：挑的時候畫面不能跑掉）。
- V0.0.10 起是熱更新（shell 2）。

## 3b-11. V0.0.12
- 使用者截圖（V0.0.10 新外殼）：AN0104A（85.5×44，只轉 180°）整齊 40 vs 塞滿 58 → 「交疊浪費了」。整齊排列改成 **lattice**：每個單位算排內間距 px、排距 dy、雙排錯開 sx；加 `rowPairs()`（B 轉角度放 A 旁邊、試多種上下錯開，取外框最小的 4 組）當整齊用的單位，實際排排看選最多的。測試楔形：35 → 40（塞滿 45）、L 形整齊＝塞滿。
- 比較板材＋「每個零件指定數量」顯示 0 個 → 數量用最大公因數約成一套（S.cmpNeed）。
- 庫存 0＝不限；轉盤震動；手機不自動重新整理（提示關掉重開）；💬 3 條＋顯示全部。
- 使用者的刀具設 3、間距 3（畫面有警告：間距比刀具＋0.3 小）。

## 3b-12. V0.0.13（使用者 V0.0.12 試用後）
- 可以轉：0°／90°／180°／270° 四個勾；**每次新零件預設只勾 0°**（不記住）。0° 沒勾時 buildUnits 先轉到第一個可以的角度（NORM 快取）。
- 精度選單拿掉（固定 0.5）；試互扣勾選拿掉（永遠開）。
- **只剩一顆 ▶ 排版**：勾「比較」的板材全部比較 → 自動 `showSheet()` 最好的；板材表的「排版」radio 拿掉。整齊排列放在排版按鈕旁邊。
- 小圖照角度轉、置中；翻面移到調整角度下面；表格「要」→「需求」。
- 使用者間距改 3.5（刀具 3）。

## 3b-13. V0.0.14（使用者大改左邊）
- **只剩「每個零件指定數量」**（S.mode 固定 'qty'）：`jobFor()` 把數量用最大公因數約成一套 → 比較和單片排法都用 ratio 模式，S.cmpNeed＝套數。拿掉要做多少（範圍）、進階算法、一套一套、至少＋塞滿。
- 左邊：每個零件一張大預覽（`thumb(p, true)`），資料在下面。
- 整齊排列拉桿 `neatLevel` 0～3：0 塞滿、1 整齊（可以錯開、一對）、2 更整齊（不錯開）、3 最整齊（只用單一零件）。
- 拿掉利用率。

## 3b-14. V0.0.15
- 加工估算參數固定（MACH0），設定頁只剩說明。使用者：師傅做法幾乎都一樣 → 跟程式差固定倍數，靠回填學。
- **廠商帶料**（record.vendorMat）：priceModel(vm) 分開學；自己買料時板材費另外列。取代舊的 inclMat 設定。
- 設定板材表：☰ 拖曳（滑鼠直接拖、手機長按 0.3 秒）、備註在名稱後、price/stock 下面有 priceDate／stockDate（手動、`fmtDate` 轉成 2026/06/01）。使用者想留以前價格的紀錄 → 日期手動。
- 連線／更新視窗：changelog 可捲動（最新在上）；手機連線改成步驟；拿掉 repo／token 欄位（還是可以從 settings 設）。
- 拿掉板材面積欄。
- 使用者說更新後板材好像被刷新過（V0.0.12 沒有），他會再觀察 → 如果再發生要查 sync.js／settings.json。

## 3b-15. V0.0.16
- 「💬 可以跟客戶談」：tips 改成物件 `{tag, use:[{sh,k,per}], txt}`，`sugBox(tips, foot)` 畫成「選擇一／二／三」卡片；`sheetIcon(sh,k,per)` 照所有板材最大長寬等比例畫小 SVG（沒勾的板材虛線框）。前 3 個顯示，其他在「顯示全部」。字串 tip 也還能用。使用者要求：小圖、不要干擾閱讀。
- 狀態列 `busy()`：固定排版 `[⏹ 停止][⏳ N 秒][訊息固定寬度、省略號]`，停止鈕用 visibility 隱藏（位置不跳），訊息去掉「(… ms)」。

## 3b-16. V0.0.17（使用者：轉出很慢、按鈕會按錯）
- 拿掉 💬 建議（sugBox／sheetIcon 刪掉）；compareRun 只算有勾的板材；怎麼下板固定 sort 'cost'。
- 沒填數量：jobFor 回傳全部 ratio 1、need 0 → 1:1 塞滿。
- drawOut：比較表後面放 `<!--RES-->`，排版圖（🧩）插在那裡；最下面一顆 `.exBig #exOne` 大按鈕。拿掉 exPlan、DXF／SVG／報告按鈕。
- 轉出：exportDlg 確認時 `layoutDxf(lay)`＋`layoutPdf(lay, rec)`（白底 SVG → canvas → JPEG → 自己寫的一頁 PDF，base64）存到 `/api/store/f_<rec.id>`，rec.files；歷史訂單「檔案」欄 ⬇ DXF／⬇ PDF（`histFile`）。轉出後 `#exDone` 顯示「到歷史訂單下載 →」。刪歷史紀錄不會刪 f_ 檔（之後可清）。
- 設定板材表 ☰ 拖曳（V0.0.15 就有）；第一頁順序＝設定的順序（勾的在上）。
- 分頁「歷史訂單」改名「📋 訂單」：drawHistory 每筆一張 `.ord` 卡片（左預覽、右資料＋回填）；預覽存在 `/api/store/p_<id>` {layout svg, parts[{name,svg}]}，畫完再非同步補上。轉出視窗備註移到名稱後面。

## 3b-17. V0.0.18／V0.0.19
- V0.0.18 做了單價／庫存改了日期自動填今天；使用者馬上說**日期手動就好** → V0.0.19 拿掉（stampDate 刪了）。日期格式 2026/06/01（fmtDate）。

## 3b-18. V0.0.20
- remote.js 手機連線區：`.pflow` 小圖（電腦—Tailscale—手機，連上變綠實線）、`.pstat` 狀態、`.psteps` 三步驟（step 1 沒 Tailscale／2 沒開 serve／3 已開），只顯示目前那一步；網址 📋 複製（#rmCopy）。

## 3b-19. V0.0.21／V0.0.22
- V0.0.21：手機連線拿掉「關閉手機連線」。
- V0.0.22：`#split`（#wrap 改成 `var(--lw) 14px 1fr`，LS leftW，260～70%，雙擊恢復；手機寬度隱藏）；`#sbGrip` 板材表下緣拉桿（`dragBar()` pointer capture，`sheetsRowsH(n)`，最少 3、預設 5、最多全部，LS sheetsH，雙擊恢復）；拿掉 sheetsLock／sbLock／CSS resize。調整角度／翻面位置使用者說不動。

## 3b-20. V0.0.23：網頁版（GitHub Pages）
- 使用者要一個「大家都能用、不經過電腦、檔案不互通」的介面；只要第一頁的排版，不要訂單。
- `build/make_site.py <out>`：複製 web＋core，index.html 把 sync.js 換成 `window.PN_WEB = 1`、拿掉 remote.js、刪 update.json。
- `.github/workflows/pages.yml`：push main（web/core）→ 測試 → make_site → deploy-pages。網址 https://tpc20001.github.io/PlateNest/（Pages build_type=workflow）。
- app.js `WEB`：隱藏分頁、storeGet/storeSet 不打 /api、最下面 ⬇ 下載 PDF／DXF（layoutPdf／layoutDxf）取代轉出。log.js 網頁版不送 /api/log。設定存各自瀏覽器 localStorage。
- 手機（<860px）本來就是一欄：零件 → 板材 → 結果。

## 3b-21. V0.0.24：網頁版精簡（使用者用手機開、傳給朋友）
- LS：網頁版（window.PN_WEB，在 log.js 之前設）只讀寫 `sheets`，其他一律不存 → 重新整理就是全新的。預設板材 500×400／400×300／300×200 留邊 5。
- 板材表 WEB：用／長／寬／留邊，`webName()` 名稱＝長×寬（重複加 -2）。比較表拿掉外圍也能用、庫存；說明加 `.webhide`；plans 只列 3 個；不打 /ping、/api。
- 窄螢幕 `body.web3`：#wrap 改 flex column，左欄＝上塊，右欄 display:contents → 板材卡＝中塊、#out＝下塊，各自 overflow:auto；`#split`（窄＝上下拖 A 高度，寬＝原本左右拖）＋`#gBC`（拖 B 高度），看不到線。尺寸只在記憶體。
- 網頁版搬到**組織 PlateNest**（使用者不想網址看到帳號）：倉庫 `PlateNest/PlateNest.github.io`（public，從 main 根目錄自動 Pages），網址 **https://platenest.github.io/**。tpc20001/PlateNest 的 pages.yml 已刪。
- **每次發版後手動更新網頁版**：`python3 build/make_site.py /tmp/site` → 複製到 `/home/claude/platenest.github.io`（clone `PlateNest/platenest.github.io`，需 add_repo push）→ commit 用 `-c user.name=PlateNest -c user.email=platenest@users.noreply.github.com` → push main。make_site 會拿掉 CHANGELOG／remote／sync／update.json（不要出現 tpc20001）。

## 3b-22. V0.0.25
- 網頁版只顯示「刀具」，間距自動＝刀具＋0.5（#spLbl 隱藏）。電腦版不變。

## 3b-23. V0.0.26（網頁版手機 body.web3）
- `hasParts`：.drop 隱藏、#addMore「📥 加檔」在零件標題旁；`.pbtnIn` 角度／翻面小按鈕在 270° 旁（`.pbtnRow` 隱藏）；`.pname` 可以左右滑；#split／#gBC 6px 高、::after「☰」把手壓在邊框上。只影響手機寬度的網頁版。

## 3b-24. V0.0.27（網頁版）
- 板材表 WEB：無標題列（.sTitle 隱藏）、欄 ✓ 長 寬 留邊 庫存 ✕（data-del＋confirm）、最後一列 #addSheetRow；`NEAT_MAP` 網頁版 [0,1,3]；刀具／間距移到 .goRow（拉桿右邊），間距不再自動。
- 手機：三個固定視窗（32%／30%／其餘），#split／#gBC 只當 8px 空隙（使用者最後決定不要拖曳）；板材卡 flex column，#sheetsBox 捲、goRow 固定在下面。`#sheets tr:first-child{will-change:auto}` 讓表頭 sticky 正常。

## 3b-25. V0.0.28
- 網頁版 #go 完成後 `scrollToEnd()`：rAF 1.6 秒 ease-out 捲到底（手機捲 #out，寬螢幕捲右欄），touch／wheel 中斷。

## 3b-26. V0.0.30（0.0.29 沒發，併進來）
- runNeat `gapFill`：lvl<3、一種零件（或 fill 模式）時，格子排完用 units.single 的每個方向一排一排補空（排距 dy0、排內靠左、px 間隔），最多 4 輪挑補最多的方向。最整齊不補。測：100×30 在 400×300：整齊 24→28、T 形 20→21；最整齊不變。
- nest()：塞滿＋一種零件＋不互扣時多試「格子補空」（runNeat lvl1），取多的。
- 網頁版 LS 白名單 sheets／tool／sp；.pname 單行省略號（title 看全名）。

- 網頁版下載：`webLays()` 照 S.lastPlans[0]（有填數量才有）每種板材排一次 → `layoutPdfMulti(items, rec, foot)` 一種板一頁＋合計；DXF 多種用 `makeZip()`（不壓縮、UTF-8 檔名）。檔名 `layName()` 只用 ASCII（中文檔名在 blob 下載會被吃掉）。
- 網頁版 session：`sessSave(how)` 存 parts／files／compare／result… 到 sessionStorage（太大就不存原始檔）；visibilitychange hidden＝'hide'、pagehide＝'unload'（pagehide 後不再被 hidden 蓋掉）。載入時 nav=reload 且 8 秒內 unload → 使用者自己重新整理 → 清掉；其他（被瀏覽器丟掉再載入、document.wasDiscarded）→ 接回。

## 3b-27. V0.0.31
- 使用者更正：怎麼下板改 sort 'sheets'（片數最少優先，再 cost/area、extra）。

## 3b-28. V0.0.32
- `VIEW {ext, ovl}`（不存）＋ #tgExt／#tgOvl 切換按鈕；svgLayout 第 6 參數 ov：ext＝零件最大 x/y 進位到 5 的虛線框；ovl＝其他勾的板材從左下角疊（OVL_C 顏色＋名稱），viewBox 用最大的板。PDF 不畫。
- 使用者確認：重新整理＝全新（不改）。選檔本來就可以複選。

## 3b-29. V0.0.33
- 手機網頁版拿掉三視窗（web3 只剩加檔小按鈕、角度按鈕、名稱省略），整頁捲；scrollToEnd 在手機捲 document.scrollingElement。
- 怎麼下板列 `data-plan` 可點，`S.planPick`（#go 重設 0、session 也存）；webLays／PDF 合計照選的方案。✔ 用 `.ck`。

## 3b-30. V0.0.34（客戶 DXF：A4 圖框 297×210 被當成零件、裡面空白）
- dxf2d 圖框：最多 4 層，條件＝長方形包住全部且（紙張尺寸 A/Letter×1/2/5/10 ±4%、或下一個也是大框、或填滿<50%，內框不算填滿）。標題欄＝貼最內框邊、和與它相連的長方形格子 → 丟。
- 視圖：`p.view` iso（外框 30°/150° 邊 >35%）／side（扁 <0.12 且沒孔）／main；`score` 排序；面積 <0.5% 且沒孔的小圖形丟掉。app addDxf 只勾第一個（和夠大的 main），名稱標（側視圖？）（等角視圖？）。測試檔 tests/A4_three_views.dxf。
- 還沒拿到客戶的實際檔案，拿到要再驗證。

## 3b-31. V0.0.35
- 網頁版：間距欄隱藏，S.sp＝S.tool×1.05（客戶問刀徑和間距差在哪，使用者決定只留刀具）。電腦版不變。

## 3b-32. V0.0.37（0.0.36 沒發；客戶檔 as21z301_h_bar.dxf，Pro/E A3）
- 使用者：之後只針對網頁版更新。
- 圖框：≥80% 圖形在框內就算（框外的丟掉，stat 圖框外的東西）；貼最內框邊的任何圖形（標題欄）都丟；有圖框時 <0.5% 面積的小圖形就算有洞也丟。結果＝客戶手挑的 _pcs.dxf：109×67、9 孔。測試檔 tests/ProE_A3_h_bar.dxf。

- dxf2d：只有 depth 0 當零件，所有子孫 loop 都放進 loops（細節全留，排版只用 outer）。
- app：addDxf 只建一張卡（F.cands＝所有輪廓，p.cand），>1 個輪廓自動 `outlineDlg`：整張圖 SVG，`.olReg` 點選切換、拉框（pointer capture，框內 bbox 全包的加入）；選多個＝多張卡（-1、-2）。卡片圖片／「🔍 點圖片換輪廓」再開。

## 3b-33. V0.0.38
- load()：只收 dxf/step/stp、≤60MB、內容要有 SECTION／ISO-10303-21；讀檔改 `parseBg()`（web/parse.js worker，30 秒逾時 terminate）；不合理形狀（<0.1、>10m、NaN）丟；失敗一次 alert 列出。thumb 包 try。
- outlineDlg：viewBox 縮放（＋－⟲、滾輪、雙指捏）、移動（放大後空白處拖、雙指拖、✋ 模式）；沒放大時拖＝框選。

## 3b-34. V0.0.39（使用者截圖：缺角的圖框被當成一個區域）
- 圖框：不是長方形也行，條件＝範圍≈全部圖形範圍（3%）＋紙張大小＋>2 個 loop；框內判斷改用 bbox。framePolys 記缺角框，標題欄＝離框任何一條邊 <eps/2 的圖形。測試 tests/A4_notched_frame.dxf。

## 3b-35. V0.0.40
- dxf2d 保險：depth 1、自己有子孫、面積 ≥ host 3% 的 → 也當候選（nested）；host 是紙張大小或≈全部範圍又包著 nested → view 'frame'、score 壓低；host 不是 frame 時 nested score×0.05。選輪廓 SVG 大的先畫、小的在上面。測試 tests/odd_frame.dxf。

## 3c. 之後：V1.0.0 客戶正式版（使用者先交代，記住）
- V1.0.0 是大改版。要做一個**完整的電腦版**，**不連手機**，是要**發售給客戶**的。
- 對使用者來說叫 **Light 版**，對客戶來說就是**正式版**。
- **拿掉 Tailscale 那些功能**，介面簡單化；客戶**點開 EXE 就能用，什麼都不用裝**。
- 已預留：`build.ps1 -Edition customer` → 伺服器只開 127.0.0.1、不找 Tailscale、⚙ 裡不顯示手機。到時還要決定：客戶版要不要自動更新（用另一個 repo／另一個 Release 管道）、授權／序號、簽章。

## 4. 架構
```
PlateNest_Kit/
  core/            ← 真正的程式（純 JavaScript，電腦、手機共用）
    step2d.js      STEP → 2D 外形
    dxf2d.js       DXF（含工程圖）→ 2D 外形
    nest.js        排版、比較板材、檢查
  web/             ← 畫面（index.html、app.js、worker.js；build 時會把 core/*.js 複製到 web/core/）
  build/
    nestapp.py     EXE 外殼：在 127.0.0.1:8491 放網頁，用 Edge／Chrome 的 App 視窗打開；視窗關掉 20 秒後自己結束
    build.ps1      裝 Python、PyInstaller → 做出單一檔案 PlateNest.exe → 複製到桌面
  BUILD_EXE.bat    點兩下就做
  tests/           node tests/run_tests.js
```
- **為什麼用 JavaScript**：同一份程式可以放進 Windows 的 EXE 視窗，也可以放進 Android App 的 WebView。
- **設定存哪裡**：板材清單、刀具、間距存在瀏覽器的 localStorage，所以埠固定是 8491。朋友的電腦各自存自己的。
- **排版演算法**：
  1. 每個零件的外框往外膨脹「間距的一半」，轉成點陣，每一列存成幾個區段。保守計算，所以實際距離一定 ≥ 間距。
  2. 放零件時，每個方向找「最下、最左」放得下的位置。用「下一個被佔用的格子」直接跳，所以很快。
  3. 同一個點陣上次找到的位置會記住，因為板子只會越來越滿，下次一定在它之後。
  4. 互扣：同一個零件，A 不動，B 試每個方向和位置，挑合起來外框面積最小的。比兩個分開省 8% 以上才當成一組。
  5. 每次排版跑最多 4 種：一列一列／一行一行（板子轉 90°），乘上要不要互扣，挑放最多的。

## 5. 下一步（建議順序）
1. **在 Windows 上跑 `BUILD_EXE.bat`**，確認 EXE 能開。
   - 沒簽章的 EXE 第一次開，Windows 可能跳「保護你的電腦」：按「其他資訊 → 仍要執行」。
2. **Android APK**：用 Capacitor 把 `web/` 包成 APK。
   - 建議放 GitHub Actions 在雲端打包，跟 SortCut 一樣。在本機打包要裝 JDK 和 Android SDK，大約 1 GB。
   - Worker 要用 Capacitor 的本機 https 網址，不能用 file://。
3. **3D 選底面懸浮窗**：從 PlateCut 的 `view3d()` 搬過來（canvas 自己畫，不用 three.js）。
4. **衝突檢查和反白**，例如：
   - 「至少」加起來放不下時，標紅並告訴使用者差多少。
   - 比例模式下，數量欄位變灰。
   - 不可旋轉又放不進板子時，提示「轉 90° 就放得下」。
5. **刀具和間距**：刀具清單（直徑），間距預設「刀徑 + 1.5」，可以改。
6. **速度**：手機比較慢。
   - 可以先用 0.5 mm 粗算，最後一次用 0.25 mm 確認。
   - 互扣的配對可以先在 1 mm 點陣上找。
7. **更好的排法（之後）**：
   - 多零件之間的互扣，例如小零件塞進大零件的凹口。
   - 孔裡面放小零件。
   - 遺傳演算法或模擬退火，試不同的排列順序。
8. **匯出**：目前有 DXF、SVG、報告。之後可以考慮直接交給 PlateCut 出 NC，但使用者說兩套要分開，要先問。

## 6. DXF 工程圖怎麼取出加工形狀（回答使用者的問題）
1. **先自動丟掉標注類**：尺寸、文字、引線、剖面線、表格、點。
2. **丟掉中心線和虛線**：看線型 CENTER、DASHED、HIDDEN…
3. **圖層**：名字像 DIM、TEXT、FRAME、TITLE、LOGO、MARK、雷雕、印刷、標注、圖框、中心的，預設不勾。畫面上可以自己勾回來或勾掉。
4. **圖框**：最大、是長方形、包住全部的那個框，自動丟掉。
5. **好幾個視圖**：依「誰包住誰」分組，每一組是一個外框加裡面的孔和槽。最大的那組先勾，其他先不勾，例如側視圖。
6. **Logo**：
   - 放在自己的圖層：勾掉那個圖層就好。
   - 混在 0 圖層：設「比這個小的內部圖形丟掉」。比刀還小的本來就切不了。
   - 之後可以加：在預覽上直接點掉。
7. **比例**：工程圖如果畫 1:2，比例填 2。
   - 之後可以加自動判斷：比對尺寸標注的數字（DIMENSION 的 42 碼）和實際長度。

## 7. 給新對話的注意事項
- 使用者講國語，語音輸入，回覆用**繁體中文**、精簡。
- 版本號規則：0.0.01 → 0.0.99 → 0.1.01，沒有 00、沒有 100。每次發版都要加，並寫進 CHANGELOG。
- 存檔不覆蓋，同名依序加 -02、-03…
- 安裝方式參考使用者自己的 VideoSift／SortCut 安裝包：BAT 加 build.ps1，自動裝 Python。
- **不要**把這套和 PlateCut 接在一起，除非使用者要求。
