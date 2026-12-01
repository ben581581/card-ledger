# 維護說明書：更新卡片權益、新增卡片

給接手維護 CARDI 的人（或 AI）。照這份做，就能把信用卡活動更新到最新，並把新卡加進帳本或卡庫。

最後更新：2026-12-01。

---

## 0. 先讀這段

**兩份資料，改法不同：**

| | 共用帳本 | 卡庫 |
| --- | --- | --- |
| 內容 | 使用者**持有**的卡、每張卡的活動、消費紀錄 | 市面上約 78 張主流卡的參考資料 |
| 放在哪 | Neon PostgreSQL（`ledgers` 表 `id='shared'` 的一個 JSON），透過 `/api/ledger` 讀寫 | `lib/catalog-data.json`，在 git 裡 |
| 怎麼改 | `scripts/ledger.mjs` 加一個 patch 檔，**寫入後立即生效，不需部署** | 改 JSON → 測試 → commit → push（push 到 main 就會部署） |
| 影響的畫面 | 額度、優惠、記一筆 | 卡庫、優惠頁最下面的「還沒有的卡，這裡更高」 |

「更新卡片權益」幾乎都是改**共用帳本**；「抓新卡片」可能是把使用者新辦的卡加進帳本（第 4 節），或擴充卡庫（第 5 節）。

**規則：**

1. 共用帳本是使用者的真實資料，所有裝置共用。一律先 `pull` 備份、再試跑，確認變更清單後才 `--write`。使用者沒說要更新，就只回報、不寫入。
2. 本機測試只能用 `--base http://localhost:5185`。本機沒有 `DATABASE_URL` 時，開發伺服器讀寫 `work/local-ledger.json`，不會碰雲端。
3. 不要印出、貼出或 commit `DATABASE_URL`、`.env*`。
4. push 到 `main` = Vercel 自動部署。使用者說要部署才推。
5. 權益以**銀行官網**為準。比價網站（例如 twcreditcard.com）只能當線索。
6. 回報時用繁體中文，說清楚改了哪些活動、核對了哪些卡，以及哪些部分**沒有**核對（例如沒有逐一比對通路清單）。
7. 使用者的優先順序：① 額度刷滿了沒 ② 手上卡的優惠 ③ 刷卡匯率。

**正式站：** https://card-ledger-umber.vercel.app ・ GitHub `ben581581/card-ledger`

---

## 1. 指令速查

```bash
node scripts/ledger.mjs pull                                  # 下載帳本到 work/ledger/（備份），列出每張卡的活動與核對日
node scripts/scan-offers.mjs                                  # 掃全部持有卡的官網，列出活動期間
node scripts/scan-offers.mjs Unicard --grep "加碼|登錄"        # 讀某張卡官網中符合關鍵字的段落
node scripts/ledger.mjs apply scripts/patches/<檔>.mjs         # 試跑：只列出會改什麼
node scripts/ledger.mjs apply scripts/patches/<檔>.mjs --write # 真的寫入
npm run catalog:verify                                        # 卡庫：檢查每張卡的回饋率還在不在官網上
node scripts/fetch-card-faces.mjs <card-id>                   # 卡庫：抓卡面縮圖
npm test                                                      # 改完卡庫或程式後一定要跑
```

`work/` 不進 git，備份與快照都放在那裡。

---

## 2. 帳本的資料長什麼樣

### 卡片（Card）

| 欄位 | 意義 |
| --- | --- |
| `name` | 卡名。patch 用它找卡，要**完全相同**（例如 `Unicard（UP選）` 是全形括號） |
| `bank` | 銀行名 |
| `closeDay` | 結帳日（1–31）。`bill` 週期依它計算，結帳日當天屬於本期 |
| `color` | `#RRGGBB`，沒有圖片時的卡面底色 |
| `imageUrl` | 卡面：空字串＝不用圖；`/api/card-images/<uuid>`＝上傳後存在雲端；`/cards/<id>.webp`＝卡庫縮圖；`https://…`＝外部圖 |
| `lookupOnly` | `true`＝只查詢優惠，不出現在首頁、也不能記帳（目前 CUBE、Richart、Unicard、J卡 是這種） |
| `catalogId` | 從卡庫加入時對應的卡庫 id |

### 活動（Campaign）

| 欄位 | 怎麼填 |
| --- | --- |
| `name` | 短名稱，列表會顯示。慣例：`通路｜條件`，例如 `國內餐飲｜月滿5,000加碼3%`。**新一季／新年度的活動另取新名字新增**（例如 `日韓第一季（2027）`），不要直接改舊活動的日期，否則舊的消費會算進新週期 |
| `kind` | `reward`：有**回饋上限**的回饋，`target` 填回饋金額上限（不是消費額）。首頁「還能刷」＝剩餘回饋 ÷ 回饋率<br>`spend`：**消費滿額門檻**，`target` 填要刷到的金額，`rate` 可填達標後的回饋率<br>`unlimited`：無上限回饋或切換型方案，`target` 填 0。同一張卡有多個 `unlimited` 時，優惠頁只取最高的一個（視為擇一） |
| `period` | `month` 日曆月・`bill` 帳單週期（依卡片結帳日）・`quarter` 日曆季・`custom` 整段 `start～end` 共用一個上限（`reward`/`spend` 用 custom 時必填起訖日） |
| `target` / `rate` | 上限（或門檻）與回饋率（%，0–100）。不是現金回饋的優惠（例如電影票 6 折）`rate` 填 0，說明寫在 `rateLabel` |
| `start` / `end` | 活動有效期間，`YYYY-MM-DD`，空字串＝不限。月、季、帳單週期會被裁在這段期間內 |
| `queryOnly` | `true`＝不在首頁追蹤額度，只在優惠頁查得到。用在條件複雜、需要登錄搶名額、或使用者沒在衝的活動 |
| `rateLabel` | 顯示用字（≤80 字）。列表只顯示「・」或「｜」**前面**那段，所以數字放最前面，例如 `3.5～10%・生日月限定` |
| `channels` | 通路關鍵字（≤100 個、每個 ≤80 字），見下方「通路怎麼寫」 |
| `notes` | 條件、排除項目、上限算法（≤500 字）。**結尾固定加上 ` 核對：YYYY-MM-DD。`**，記錄最後一次對照官網的日期，`pull` 會列出來 |
| `registration` | `{type, label, details, url}`：<br>`type`：`required` 需登錄・`setup` 需先設定（切換方案、綁定支付）・`none` 免登錄・`verify` 待核對（從卡庫加入時的預設）<br>`label`：1–40 字的短句，顯示在列表，例如 `每月23日12:00登錄`<br>`details`：≤350 字，登錄方式、名額、時間<br>`url`：官方活動頁，必須是 https。`scan-offers` 也會掃這些網址 |

**通路怎麼寫（`channels`）：** 優惠頁搜尋與「記一筆」自動勾選活動都靠它。

- 以 `一般消費`、`國內一般消費`、`海外一般消費`、`其他海外一般消費` 開頭的通路，代表一般消費，任何通路都適用；其他寫法一律視為**指定通路**。
- 用使用者會輸入的字：`蝦皮`、`全聯`、`Uber Eats`、`日本`。別名與類別在 `lib/channels.ts`（例如 全聯＝pxmart，「網購」包含蝦皮、momo）。常用的新別名加在那裡。
- 除非整個日本都適用，否則指定通路不要只寫 `日本`，不然搜尋「日本」會把只限特定店家的加碼也算進去。

**優惠頁怎麼估算回饋：** 同一張卡的 `unlimited` 取最高，`reward` 加碼往上加，已用滿的上限不算。`queryOnly` 的活動，以及只查詢卡上 `required` 的 `reward`，不算進回饋率，只顯示「需條件」。如果要讓某個活動參與比價，就不要設 `queryOnly`。

**不要動：** 卡片與活動的 `id`（消費紀錄靠活動 id 連結）、`entries`（使用者的消費紀錄）。

---

## 3. 更新卡片權益（標準流程）

銀行權益多半在季末或年底改版（3/31、6/30、9/30、12/31），月底前也常公布下個月的登錄活動。**目前（2026-12-01）多數活動都在 2026-12-31 結束，12 月底到 1 月初需要做一輪更新。**

### 步驟 1：備份並看現況

```bash
node scripts/ledger.mjs pull
```

會存一份到 `work/ledger/`，並列出每張卡的活動、期間與核對日。先看哪些活動快結束、哪些核對日已經很久沒更新。

### 步驟 2：讀官網

```bash
node scripts/scan-offers.mjs              # 全部卡
node scripts/scan-offers.mjs eco J卡       # 只看某幾張
```

會列出每頁的「活動期間」和明年以後的日期，延長或新增的活動通常會從這裡看出來。要讀細則就用 `--grep`：

```bash
node scripts/scan-offers.mjs Unicard --grep "加碼|登錄|上限" --width 400
```

- 持有卡的官網清單在 `scripts/offer-sources.json`。新卡要加進去；帳本活動的 `registration.url` 會自動一起掃。
- 出現「⚠ 內容太少或由 JavaScript 產生」的頁面（例如 CUBE、永豐的登錄頁），要用瀏覽器打開。在 Claude 桌面版可以用內建瀏覽器：`preview_start` 開網址 → `javascript_tool` 執行 `document.body.innerText` 讀全文。
- Python 抓永豐（sinopac）會遇到 SSL 錯誤；`scan-offers` 用 Node，失敗時會自動改用 curl。

### 步驟 3：判斷要改什麼

逐張卡對照 `pull` 的清單，確認：

- [ ] 每個活動的 `start`／`end` 有沒有延長或提早結束
- [ ] 回饋率、上限、上限週期有沒有變
- [ ] 有沒有新活動。和使用者常用通路有關的才加；條件複雜或需要搶名額的，加 `queryOnly: true`
- [ ] 已結束的活動**留著**：首頁會自動收進「非當期活動」，過去的消費也還在。只有建錯的活動才刪
- [ ] 新一季／新年度的活動用新名字新增，不要改舊活動的日期
- [ ] 只有真的逐一對過官網的卡，才更新核對日（`h.checked`）

### 步驟 4：寫 patch 檔

複製 `scripts/patches/_template.mjs`，改名為 `scripts/patches/YYYY-MM-DD-做了什麼.mjs`。實際例子：`scripts/patches/2026-11-22-unicard-eco.mjs`。

patch 檔會拿到 `data`（整份帳本）和 `h`（工具函式）：

| 函式 | 作用 |
| --- | --- |
| `h.add(卡名, 欄位)` | 新增活動。同一張卡已有同名活動時會略過，所以 patch 可以重跑。沒填的欄位預設：`kind:'reward'`、`period:'month'`、`target:0`、`rate:0`、日期空白 |
| `h.update(卡名, 活動名, 欄位)` | 修改活動。活動名只寫開頭也可以，但必須只符合一個；`欄位` 也可以是 `c => ({...})` |
| `h.remove(卡名, 活動名)` | 刪除活動，並讓舊消費不再計入它。盡量少用 |
| `h.checked(卡名, 日期?)` | 把這張卡所有 `核對：日期` 改成指定日期（預設今天） |
| `h.addCard(欄位)` | 新增卡片（同名會略過） |
| `h.card(卡名)`、`h.campaign(卡名, 活動名)`、`h.campaignsOf(卡名)` | 查詢；找不到時會列出所有可用的名字 |
| `h.today` | 台北時間今天的日期 |

### 步驟 5：試跑，再寫入

```bash
node scripts/ledger.mjs apply scripts/patches/2026-12-28-year-end.mjs          # 試跑
node scripts/ledger.mjs apply scripts/patches/2026-12-28-year-end.mjs --write  # 寫入
```

- 試跑會列出 `+` 新增、`~` 修改（含改了哪些欄位）、`-` 刪除。
- 寫入前會依 API 的限制檢查（字數、日期格式、週期、https 網址）。有問題就不寫入，並直接說出是哪個活動的哪個欄位。
- 出現 409（帳本剛被別人改過）時，重跑同一個指令即可。工具每次都會重新下載最新版再套用 patch，不會蓋掉別人的修改。
- 每次 `apply` 都會先備份到 `work/ledger/`。要還原就寫一個 patch，把需要的欄位從備份改回來。

### 步驟 6：在 App 裡確認

- 優惠頁搜尋新活動的通路（例如「全聯」「中油」），看看有沒有出現、標示是否正確。
- 首頁額度：被追蹤的活動（非 `queryOnly`）的「還能刷」與日期是否正確。

### 步驟 7：收尾

- 把 patch 檔 commit 進 git，當作更新紀錄。push 前先問使用者，因為 push 會觸發部署。
- 回報給使用者：新增、延長、刪除了什麼，核對了哪些卡，沒核對的有哪些。

---

## 4. 使用者辦了新卡：加進帳本

**方法 A（建議）：在 App 從卡庫加入。**
卡庫 → 搜尋卡名 → 卡片資訊 → 加入。選擇結帳日，以及是否只查詢。系統會自動建立：

- 基本回饋，變成 `unlimited` 活動（一般消費／國內／海外）
- 卡庫裡每個優惠：有上限且週期是 `bill`／`month`／`quarter` 的，變成被追蹤的 `reward`；沒有上限或週期是 `year`／`event` 的，變成 `unlimited`
- `registration` 預設 `verify`（待核對）

加入後依第 3 節對照官網，用 patch 修正名稱、條件與 `queryOnly`，補上 ` 核對：日期。`。也要把這張卡的官網加進 `scripts/offer-sources.json`。

**方法 B：** 卡庫裡沒有這張卡時，用 patch 的 `h.addCard({ name, bank, closeDay, color })` 新增卡片，再用 `h.add` 新增活動。

**卡面圖片：**

- 卡片編輯畫面可以上傳圖片。上傳後會轉成 960px 的 WebP 存進雲端。
- 「從官網抓卡面」只能抓 `lib/card-images.ts` 的 `cardImages` 清單裡登記過的官方圖片。要支援新卡，就在清單加一筆 `{ id, name, bank, keys, url, source }`（`keys` 是卡名裡會出現的關鍵字），這需要部署。
- 從卡庫加入的卡會自動使用卡庫縮圖（`/cards/<id>.webp`）。

---

## 5. 抓新卡片進卡庫（市售卡參考資料）

卡庫的建置方法與原則詳見 [catalog.md](catalog.md)（英文）。流程：

1. **找候選卡**：從 twcreditcard.com 的列表或各銀行的信用卡總覽頁找。不收錄限定職業、學校、單一商場、公益性質的聯名卡；也不收錄 American Express 這類以點數或哩程計算、無法換算成 % 的卡。
2. **對照官網**，在 `lib/catalog-data.json` 的 `cards` 新增一筆：

   | 欄位 | 說明 |
   | --- | --- |
   | `id` | `銀行-卡名` 的英文小寫短名，例如 `cathay-cube`；也是卡面檔名 |
   | `name`、`bank`、`url` | 卡名、銀行、官方介紹頁（https） |
   | `hue` | 0–359，沒有卡面圖片時繪製卡面的色相 |
   | `match` | 用來辨識「使用者已持有這張卡」的關鍵字（比對帳本卡名） |
   | `domestic`、`overseas` | 國內與海外的基本回饋 % |
   | `fee`、`waiver`、`fxFee`、`income` | 年費、免年費條件、海外手續費 %（0–3）、申辦年收入 |
   | `tags` | 篩選用標籤：`online` `pay` `overseas` `japan` `dining` `travel` `stream` `store` `gas` `nocap` `miles` `nofee` `switch` `cobrand` |
   | `unit` | 回饋形式（現金、點數名稱） |
   | `summary` | 一句話重點 |
   | `perks[]` | 優惠清單，見下表 |
   | `welcome`、`welcomeEnd` | 首刷禮與截止日 |
   | `verified` | `official`＝每個回饋率都在官網上看過；`listing`＝只來自列表、還沒對過官網 |
   | `face` | `/cards/<id>.webp`，由下一步產生 |
   | `miles` | 哩程卡填說明；這類卡不參與現金比價 |

   `perks[]` 每一項：

   | 欄位 | 說明 |
   | --- | --- |
   | `name`、`rate` | 優惠名稱與在該通路的**總**回饋率（設了 `addon` 時改為加碼部分） |
   | `addon` | `true`＝疊加在最佳回饋之上的加碼 |
   | `cap`、`capPeriod` | 回饋上限與週期：`bill` `month` `quarter` `year` `event` |
   | `pool` | 多個優惠共用同一個上限時，填同一個名字 |
   | `channels` | 通路關鍵字，規則同第 2 節 |
   | `start`、`end` | 期間 |
   | `plan`、`note`、`reg` | 切換方案名稱、條件備註、是否需登錄 |
   | `label` | 哩程卡用的顯示文字 |

3. **卡面**：`node scripts/fetch-card-faces.mjs <id>` 會從官網找卡面並存成 `public/cards/<id>.webp`。如果頁面由 JavaScript 產生，就在瀏覽器找出圖片網址，填進 `scripts/card-faces.json`（`"<id>": "https://…"`），再跑一次；找不到乾淨卡面就填 `null`，改用繪製卡面。**產生後要親眼檢查**：有些宣傳橫幅的比例剛好和卡片一樣。
4. 更新 `catalog-data.json` 頂部的 `updatedAt`（畫面會顯示）。
5. `npm test`。`tests/catalog.test.cjs` 會檢查格式，以及幾張卡在官網核對過的回饋率；如果你更新的正好是那幾張卡，測試也要一起改。
6. 問過使用者後再 commit 並 push（會部署）。

**定期維護卡庫：** 每季跑一次 `npm run catalog:verify`。它會標出官網上找不到的回饋率，以及需要用瀏覽器才讀得到的頁面。依官網手動修改 JSON，再更新 `updatedAt`。

---

## 6. 常見陷阱

- **卡名要完全相同**（全形、半形、括號都算）。不確定就先 `pull`，或讓 `h.card` 的錯誤訊息列出所有卡名。
- **字數限制**：`notes` 500、`registration.details` 350、`registration.label` 40、`rateLabel` 80。超過時 `apply` 會擋下並說明是哪一個。
- `custom` 週期的 `reward`／`spend` 一定要填起訖日；`registration.url` 必須是 https。
- 改 `kind` 或 `period` 會讓已記錄的進度重新計算，這是正常的，但要知道會有這個影響。
- 不要用 `remove` 來處理到期的活動，留著就好。
- 「週三」「每週」這類以週計算的上限，帳本沒有週期可以對應。目前用 `month` 搭配單筆上限估算，並在 `notes` 寫明（例子見 2026-11-22 的週三玉山日）。
- 本機開發伺服器沒有 `DATABASE_URL` 時，第一次寫入會從 `work/seed-ledger.json` 建立 `work/local-ledger.json`。測完要回到初始狀態，就刪掉 `local-ledger.json`。
- 程式碼用 Prettier 排版：改完程式跑 `npm run format`，`npm run format:check` 用來檢查。

---

## 7. 相關檔案

| 檔案 | 用途 |
| --- | --- |
| `scripts/ledger.mjs` | 帳本備份、試跑、寫入 |
| `scripts/scan-offers.mjs`、`scripts/offer-sources.json` | 掃描持有卡的官網 |
| `scripts/patches/` | 每次權益更新的 patch 檔（也是更新紀錄） |
| `app/api/ledger/route.ts` | 帳本 API 與欄位驗證（最終的限制以這裡為準） |
| `lib/ledger.ts`、`lib/insights.ts` | 週期、進度、狀態計算 |
| `lib/advise.ts`、`lib/channels.ts` | 優惠比價、通路比對、別名與類別 |
| `lib/catalog-data.json`、`lib/catalog.ts` | 卡庫資料，與加入帳本的轉換 |
| `scripts/verify-catalog.mjs`、`scripts/fetch-card-faces.mjs`、`scripts/card-faces.json` | 卡庫核對與卡面 |
| `lib/card-images.ts` | 帳本卡片可用的官方卡面清單 |
