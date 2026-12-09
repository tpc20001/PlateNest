# PlateNest 板材排版

STEP／DXF（含工程圖）→ 照真實外形排版（可互扣，0／90／180／270，不鏡射）→ 看一片放幾個、哪種板材最划算。
Windows：點 `BUILD_EXE.bat` → 桌面出現一個 `PlateNest.exe`（單一檔案，可以直接傳給朋友）。手機（開發版）：裝 Tailscale，用 Chrome 打開 ⚙ 裡的網址、加到主畫面。自動更新：見 `docs/GitHub設定.md`。

- `core/`：程式本體（純 JavaScript，電腦、手機共用）— `step2d.js`、`dxf2d.js`、`nest.js`
- `web/`：畫面（`index.html`、`app.js`、`worker.js`）
- `build/`：EXE 外殼 `nestapp.py`（伺服器、Tailscale、自動更新）、`build.ps1`
- `.github/workflows/release.yml`：推上 GitHub 自動做 EXE、發 Release
- `tests/`：`node tests/run_tests.js`
- `docs/PlateNest-交接.md`：需求、做到哪、下一步（新對話先看這份）
