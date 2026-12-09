# GitHub 自動更新

Repo：**https://github.com/tpc20001/PlateNest**（程式裡已經設好這個來源）

## 一次性設定（只要做一次）
1. 確認 repo 是 **Public**（公開）。如果是 Private，每台電腦要在 PlateNest「⚙ 連線／更新」填 Token（見最下面）。
   - 看法：repo 首頁名稱旁邊寫 Public 或 Private。改：Settings → 最下面 Danger Zone → Change visibility。
2. **Settings → Actions → General** → 最下面 **Workflow permissions** → 選 **Read and write permissions** → **Save**。
   （沒做這步，雲端做好 EXE 也發不了 Release。）

## 每次更新怎麼跑
1. Claude 把新版程式推上 GitHub（你不用動手）。
2. GitHub 自己在雲端做 EXE：repo 上面 **Actions** 分頁可以看到「Build & Release PlateNest.exe」在跑，約 5 分鐘，綠色勾勾＝成功。
3. 做好後 repo 右邊 **Releases** 會多一個「PlateNest V0.0.xx」，裡面有 `PlateNest.exe`。
4. 你電腦上的 PlateNest **下次打開**就會發現新版 → 自動下載 → 換掉自己 → 重開。
   - 開著的時候想馬上更新：⚙ 連線／更新 →「🔍 檢查更新」→「⬆ 立即更新」。
   - 手機、平板不用更新：它們用的是電腦上的畫面，電腦更新完會自動重新整理。

## 第一次要手動裝一次
自動更新要「有一個能自動更新的版本」才開始。所以第一次：
- 到 Releases 下載 `PlateNest.exe`，放到桌面（蓋掉舊的），打開。以後就自動了。
- 或者用 zip 裡的 `BUILD_EXE.bat` 自己做也可以。

## 有紅色叉叉（失敗）
點進那次 Actions → 看哪一步紅色 → 截圖給 Claude。

## （只有 Private repo 才要）Token
GitHub 右上頭像 → Settings → 最下面 Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token：
- Repository access：Only select repositories → PlateNest
- Repository permissions → **Contents：Read-only**
- 產生後複製，貼到 PlateNest「⚙ 連線／更新」→ GitHub Token → 💾 存更新設定。
