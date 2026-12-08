# 字字太空戰（第一版）

國小低年級的中文字練習網頁遊戲：先看注音射擊正確的字，再寫字打倒 Boss。規劃見 [PRD.md](PRD.md)。

## 怎麼玩
- **最簡單**：直接用瀏覽器打開 `index.html`。
- **本機伺服器**（給平板連線用）：
  ```powershell
  powershell -ExecutionPolicy Bypass -File serve.ps1
  ```
  然後打開 http://localhost:8080/
- 寫字階段的筆劃資料從網路（jsDelivr 上的 hanzi-writer-data）載入，**需要連網**。
- 自訂字表的「自動找注音和詞語」：
  - 注音查萌典（教育部國語辭典資料），**需要連網**；查過的字會記在本機。
  - 詞語先從內建的兒童常用詞（`js/data.js` 的 `KID_WORDS`）找，不夠再從萌典兩岸詞典的詞目依常用字排序補上；每個字列出最多 6 個建議，點一下就能換。
- 每關分數會 1:1 換成金幣，累加在玩家身上（首頁、玩家選擇畫面可看到）。

## 線上版（GitHub Pages）
網址：`https://<GitHub 帳號>.github.io/chinese-shooting-game/`，平板、電腦打開就能玩，也可以「加入主畫面」。

**更新線上版**：改完檔案後，把 `sw.js` 裡的 `VERSION` 加 1（例如 `v1` → `v2`），再執行
```powershell
git add -A; git commit -m "更新遊戲"; git push
```
約 1 分鐘後線上版就會更新。

**安全性與穩定性設計**
- 純靜態網頁，沒有伺服器、沒有帳號密碼、不收集任何資料；存檔只存在玩家自己的瀏覽器。
- Content-Security-Policy：只允許執行本網站的程式，對外只能連筆劃資料（jsDelivr）和萌典；自訂字表的注音、詞語都有格式檢查與跳脫，防止插入網頁程式碼。
- 筆劃資料固定版本（hanzi-writer-data@2.0.1），並檢查資料格式。
- 離線快取（`sw.js`）：第一次開啟後，遊戲檔案和內建字表的筆劃資料會存在裝置上，網路不穩或斷線也能玩；查過的注音、詞語也會快取。
- `PRD.md`、`.claude/` 不上傳（見 `.gitignore`）。
- 注意：同一個 GitHub 帳號底下的其他 GitHub Pages 網站共用同一個網域，理論上能讀到這個遊戲的本機存檔（只有玩家名字和練習紀錄，沒有敏感資料）。

## 用平板玩（同一個網路）
電腦當伺服器，平板用瀏覽器連進來。電腦和平板要連在同一台路由器（同一個家用網路）。

**第一次設定（只要做一次）**：在開始功能表搜尋 PowerShell →「以系統管理員身分執行」，貼上：
```powershell
netsh http add urlacl url=http://+:8080/ "sddl=D:(A;;GX;;;WD)"
New-NetFirewallRule -DisplayName "字字太空戰 8080" -Direction Inbound -Protocol TCP -LocalPort 8080 -Action Allow -Profile Private
Set-NetConnectionProfile -InterfaceAlias "乙太網路" -NetworkCategory Private
```
（第三行把家裡的網路設成「私人網路」，防火牆規則才會生效；只在家用網路這樣設。）

**每次要玩**：在專案資料夾執行
```powershell
powershell -ExecutionPolicy Bypass -File serve.ps1 -Lan
```
畫面會顯示平板要開的網址，例如 `http://192.168.0.131:8080/`，在平板的 Safari／Chrome 打開即可。
- 平板上可以「加入主畫面」，之後像 App 一樣點開（電腦伺服器要開著）。
- 存檔（玩家、金幣、錯字本、練習紀錄）存在**各自的裝置**裡，平板和電腦不共用。
- 不玩時關掉伺服器視窗即可。要移除設定：`netsh http delete urlacl url=http://+:8080/`、`Remove-NetFirewallRule -DisplayName "字字太空戰 8080"`。

## 練習寫字模式
- 首頁「✏️ 練習寫字」→ 選字表，依序練習每個字：
  1. 描紅 3 次（格子裡一直有淡淡的字），寫完按「✔ 寫好了」，描對才算一次。
  2. 空白格子自己寫 1 次；寫錯會標出沒寫對的筆劃，最多試 3 次。
  3. 自己寫的字跡縮小放到左邊，換下一個字。
- 全部寫完顯示所有字跡＋完成證明（可列印或存成 PDF，有家長簽名欄）。
- 每次練習都會存在「📜 練習紀錄（家長）」，每位玩家保留最近 30 次。
- 描紅次數、自己寫的嘗試次數：`js/game.js` 的 `PRACTICE_TRACES`、`PRACTICE_FREE_TRIES`。

## 寶藏島模式（開寶箱）
- 首頁「🎁 寶藏島」→ 選字表。每個寶箱用一個字鎖住：
  1. **認字鎖**（隨機一種）：看注音選字、聽發音選字、詞語填空、看字選注音。
  2. **寫字鎖**：田字格手寫，最多試 3 次，可看提示。
- 寶箱等級：🥇 金（一次過、沒提示）、🥈 銀（沒提示）、🪵 木（用了提示）。答錯的寶箱最後可以再開一次（最多木寶箱）。
- 開箱三選一：80% 🪙 金幣（數量依等級）、15% 👍、5% ⭐；連續 19 個沒出 ⭐，第 20 個必出。全部開完後的「島主大寶箱」必出 ⭐。
- 🔖 是錯字本的字，打開多 5 金幣。
- 「🎟️ 兌換券」：孩子用 🪙／👍／⭐ 換家長設定的獎勵；家長答對算術題才能「兌現」或「退回」，也能進「家長設定」編輯獎勵、看各字寶箱等級紀錄。
- 介面文字都用注音字型（每個字右邊有注音）；認字題的答案選項不加注音，以免看出答案。寫字的參照字（描紅、提示、答案）用新細明體，沒有新細明體的裝置（例如 iPad）會改用其他明體。
- 機率、金幣範圍：`js/storage.js` 的 `CHEST_ODDS`、`CHEST_COINS`、`STAR_PITY`；寫字次數、島主字數：`js/treasure.js` 開頭。

## 檔案
| 檔案 | 內容 |
|---|---|
| `index.html` / `css/style.css` | 各個畫面與樣式 |
| `js/data.js` | 內建字表（4 組）、形近字 |
| `js/storage.js` | 玩家、設定、錯字本、進度、自訂字表（localStorage） |
| `js/audio.js` | 合成音效、背景音樂、中文朗讀 |
| `js/lookup.js` | 自訂字表自動查注音 |
| `js/strokes.js` | 筆劃資料載入、不限筆順的筆劃比對 |
| `js/game.js` | 遊戲主體（認字射擊＋寫字 Boss 戰） |
| `js/treasure.js` | 寶藏島（開寶箱）模式 |
| `js/rewards.js` | 兌換券、家長確認（算術題）、家長設定 |
| `fonts/` | 注音粉圓字型（BpmfHuninn，介面文字自動帶注音；OFL 授權，來源 github.com/ButTaiwan/bpmfvs） |
| `js/bpmf.js`、`js/bpmf-table.js` | 破音字讀音：生字依它的注音、詞語依教育部《重編國語辭典修訂本》（規則在 `bpmf.js` 的 `RULES`，格式「詞\|第幾個字\|讀音」） |
| `js/main.js` | 畫面切換與選單 |

## 可調整的參數
- `js/game.js` 開頭：階段一時間、寫字數量、挑戰模式每字秒數。
- `js/audio.js` 的 `RATE`（語速）、`GAP_MS`（字和詞語之間的停頓）。
- 寫字判定：設定頁可選「寬鬆／標準／嚴格」；對應數值在 `js/strokes.js` 的 `LEVELS`（數字越大越寬鬆）。
  判定方式：寫完按「✔ 寫好了」，把整個字縮放對齊標準字後，逐筆配對（不限筆順、方向），比較形狀、頭尾位置和長短；標準筆劃都對到、沒有多寫的筆才算對（6 筆以上的字容許差一筆）。
