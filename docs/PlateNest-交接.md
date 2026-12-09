# PlateNest 板材排版 — 交接文件（給新對話）

> 這份是在「3D STEP 討論版」那個對話裡做的前期準備。新對話請先看這份。
> 原始碼：`PlateNest_Kit_V0.0.04.zip`；GitHub：tpc20001/PlateNest（push main → Actions 自動發 Release）（解壓縮後點 `BUILD_EXE.bat`，桌面會出現一個 `PlateNest.exe`）。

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
