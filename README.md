# 深海圖靈利維坦 • 深淵同化

Blender 5.2 Model & Topology × p5.js WEBGL · **human74**（角色配色與表面材質重做：深淵色盤、uSurf 表面分流、鐵青甲殼、墨青翼膜與風化骨白脊刺；沿用 human73 最大枯樹低分岔 S 彎重做、human71 深淵同化與 human71b 音訊／載入熱修）

一隻程序化建模的深海蝠翼利維坦，在瀏覽器裡即時做頂點波浪游動、
Voronoi 腹膜蠕動、生物螢光發光，並**自主漫遊一整片環境**。
環境有兩種可即時切換：**深海**（海床沙丘、礁岩、海洋雪）與
**逆世界（怪奇物語風）**（枯樹、地面藤蔓、碎石、獵物骨骸堆、灰燼、
紅色雙閃閃電、背後襯著紅色風暴光暈的遠處巨影）。另有**抽象形變**參數，
把角色從可辨認的蝠翼造型扭成不定形的東西（流場位移、軸向扭轉、漂浮碎片、脫離頭部的複眼）。

逆世界裡有 **3 隻六腳地行獸**在紅土上游蕩；按 F 可手動捕食，也可以讓
**自主同化**接管——整隻拖進嘴裡吞下。每隻地行獸帶一種色相，吃下後會解鎖／強化對應的
**六種器官**：脊刺、翼膜、甲殼、代謝、觸手、聲納，各 Ⅰ–Ⅴ 級。自主同化會先觀察 6 秒，
再自己挑「目前等級最低」的器官追擊；30/30 後停在「完全體」。模型資料由 Blender 5.2
腳本產生，p5.js 直接讀取後在 WEBGL 即時渲染與動畫。

## ▶ 線上遊玩

**https://kimihsu58.github.io/post-future-creature/**

## 生物簡報

11 頁 16:9 簡報（深淵解剖、兩種環境、六種器官、狩獵、自主同化、移動避障、聲音與表面、技術與線上觀察）：

- [網頁版簡報](presentation/index.html) ・ [PDF](presentation/abyssal-leviathan-presentation.pdf) ・ [PPTX](presentation/abyssal-leviathan-presentation.pptx)
- 講稿：[`presentation/lecture-script.md`](presentation/lecture-script.md)（約 5–6 分鐘，依 11 頁簡報編排，附 30 秒短版）
- 檔案與操作說明：[`presentation/README.md`](presentation/README.md)

## 怎麼跑

```bash
cd /Users/kimihsu/post-future-creature
python3 -m http.server 8083
# 瀏覽器開 http://localhost:8083
```

直接雙擊 `index.html` 也可以，p5.js 與模型資料都是本地檔案、不需網路。

## 操作

| 操作 | 功能 |
| --- | --- |
| 左鍵拖曳 | 自由環視 |
| 右鍵拖曳 | 平移視角 |
| 滾輪 | 縮放 |
| 空白鍵 | 暫停 / 繼續 |
| R | 重置位置與計時（保留已同化的器官） |
| F | **手動捕食**（逆世界）：鎖定最近的活地行獸俯衝追擊（速度 ×2.6、20 秒未果放棄）；抓到後 0.85 秒吞下、5 秒後遠處重生；成功冷卻 10 秒、失敗冷卻 4 秒 |
| E / 自主 | **自主同化開關**（一般模式預設開啟）：觀察 6 秒 → 挑最低等器官 → 追擊 → 吞食 → 冷卻 10 秒；30/30 完全體停止。手動 F 仍可隨時使用 |
| M / 音效 | **音效開關**（狀態存 `localStorage.sfxMuted`） |
| 網址參數 | 見下方「網址參數」 |

## 深淵同化（human71；human74 角色外觀重做）

### 角色配色與表面材質（human74）

- **深淵生物色盤**：深藍青墨皮膚（`torso [34,64,96]`、`belly [48,74,100]`、`shards [54,76,96]`）、暗灰靛藍神經觸手（`[38,42,58]`）、炭黑根→冷調風化骨白尖端的鈣化脊刺（基部 `[30,32,36]`，隨等級 `28+4gl / 30+4gl / 34+4gl`）、鐵青甲殼板節與窄暗縫冷綠微光、墨青黑翼根→深海青灰翼梢的翼膜；複眼電光青 `[80,240,255]` 不變。
- **`uSurf` 表面分流**：`0` 環境／地行獸、`1` 皮膚／翼膜、`2` 神經觸手、`3` 鈣化骨棘。`finalizeBodyPart` 預設 `surf=1`；`tentacles`／`backTents`／`hairTents` builders 與動態上色標 `surf=2`（隨等級 `34+6×k / 38+6×k / 54+12×k`，全滿收斂到 `[38,42,58]`）；`spines` builder 標 `surf=3`；環境與地行獸在 render 顯式設 `uSurf=0`。`skin` 分支依 `uSurf` 切換：骨棘縱向鈣質紋＋細孔＋根部土漬／尖端風化斑，觸手縱向筋束＋低對比皮質，皮膚低頻柔皺＋同色系明暗，翼膜低頻薄膜起伏與翼膜分支；未解鎖翼膜（lv0）僅留同色系極淡皮紋。
- **甲殼與翼膜重繪**：鐵青板節 `sin(tp.y*6.2 + sin(tp.x*1.4 + tp.z*0.9)*0.55)`，板面 `0.80+0.28×mBand`、窄接縫 `1−0.46×mSeam`，板縫冷綠微光 `(0.11,0.29,0.23)×chitGlow×0.26`，只覆蓋軀幹並向翼面淡出；翼膜 `wingDeep (0.034,0.056,0.070)` → `wingEdge (0.084,0.140,0.162)`，低對比膜面與薄膜褶，細放射翼脈 `wFine`、柔暈 `wHalo` 與外半翼次級斜脈 `wSec`，深翼區再乘 `wingDamp`（最多壓暗 45%）。
- **反光收斂**：`bAmp` 骨棘 0.10／觸手 0.08／皮膚 0.11；`surfSpec / surfGlass / sssK` 皮膚 `0.62 / 0.42 / 0.68`、觸手 `0.46 / 0.30 / 0.38`、骨棘 `0.16 / 0.10 / 0.20`；生物 `rim = (0.16,0.64,0.72)`、`warm = (0.70,0.20,0.16)`、`coolFill = (0.030,0.058,0.070)`；頂層 `uRim 0.50`、`uBump 0.28`、`uSpec 0.50`、`uShine 58.0`，移除舊粉紫蠟質高光與高頻砂紙閃點。
- **保留六器官辨識**：脊刺暗琥珀餘燼（`drawFeatGlow`）、翼膜冷青翼脈、甲殼冷綠板縫、代謝暖色、觸手末梢紫光、聲納青色；完全體同化波、面板與玩法數值不變。環境／枯樹資料未改（`ENV_MESHES.stats` 維持 9,480 頂點／17,042 三角面）。

- **六器官、五等級**：脊刺、翼膜、甲殼、代謝、觸手、聲納；每項 0 顯示「—」，1–5 顯示羅馬數字 Ⅰ–Ⅴ，總分滿 30/30 為完全體。
- **深色檢體帳頁 `#evo-panel`**：右下角 304px 單欄面板（寬度 ≤1080px 縮為 262px；≤860px 或高度 ≤560px 隱藏）。骨白細線、六個線稿 SVG 器官圖示、6×5 同化量尺（30 道刻痕）與每列五道單色蝕刻刻痕；**只有目前鎖定或手動追擊的器官列與對應量尺組**吃該性狀的柔和 accent。不再顯示彩色點點或大字階段名。
- **階段只供內部判定**：原生 0、初生 1+、同化 6+、畸變 12+、深淵 18+、臨界 24+、完全體 30。`#evo-stage` 仍在 DOM 中但視覺隱藏，面板不顯示階段名。
- **視覺平滑**：`orgVis` 讓吞噬後新器官約 1 秒漸進長成；玩法數值仍一律讀 `muts`。實際等級差 >1.35 時直接 snap（除錯／測試行為）。
- **同化回饋**：普通同化為 2.6 秒多頻道掃描波（主掃描帶、前導回聲、細胞格、縱向筋膜、白熱細線、wake 回染、ignition 輪廓閃），加上軀幹水平光環、3 道地面震波與 48 道刻痕旋轉刻盤；完全體為 3.8 秒儀式、5 道蒼白地面震波、72 道刻盤與掃描臂。全程不使用霓虹彩虹。
- **器官專屬視覺**：
  - 脊刺：`g=min(1.25, 0.22+0.26×lv)`；`uSurf=3` 鈣化骨棘，炭黑根→冷調風化骨白尖端（`smoothstep(0.55,1.95,tp.z)`×0.72 混入骨色），疊縱向鈣質紋、細孔與根部土漬／尖端風化斑；尖端保留一點暗琥珀餘燼，同化時白熱輪廓一瞬。
  - 翼膜：翼展係數 `bk=min(1, 0.30+0.18×lv)`，最大翼展 ×1.50；render 端 `wingK=min(1, 0.42+0.14×lv)`；墨青黑翼根→深海青灰翼梢，低對比放射翼脈＋柔暈＋次級斜脈；同化時斜向掃描帶留下細胞格與筋膜紋理。
  - 甲殼：`chitK=min(1, 0.30+0.14×lv)`；鐵青甲殼板節只覆蓋軀幹、向翼面淡出；板面 `0.80+0.28×mBand`、窄接縫 `1−0.46×mSeam` 沉暗，只在接縫滲一線冷綠微光；同化增幅最強（視覺接種 +0.24）。
  - 代謝：速度 `1+min(0.8, lv×0.18)`（Ⅰ ×1.18 → Ⅴ ×1.80）；體側 2–4 道熱槽裂隙、稀疏短弧與地面熱痕，不是全身閃電。
  - 觸手：背側觸手 `4+2×lv`（Ⅰ 6 條 → Ⅴ 14 條）＋原本 16 條程序化主觸手；`pk=min(1, 0.30+0.16×lv)`；`uSurf=2` 暗灰靛藍神經觸手（縱向筋束＋低對比皮質，末梢保留神經微光）。
  - 聲納：`sense=min(1, 0.26+0.15×lv)`（Ⅰ 0.41 → Ⅴ 1.0）；地面 2–3 圈低調聲納環、腳下 32 道旋轉刻度盤與窄幅眼部掃描錐。
- **同化期間視覺增幅**（只影響 shader 視覺係數，不改玩法公式）：甲殼 +0.24、翼膜 +0.18、代謝 +0.20、聲納 +0.18。
- **自主同化狀態機**：一般模式預設開啟；先觀察 6 秒，接著從六器官挑目前等級最低的活獵物；同等級挑最近；上一餐同色在目標評分加 +120 權重以避開連續同色。深海 `?env=sea` 不進行自主狩獵（HUD「深海潛伏 · 0/30」、面板 footer「自主同化 · 深海潛伏」）。全場色相都已滿級時回收最近的地行獸當獵物（器官保持 Ⅴ、訊息「已成熟」），5 秒重生把色相輪到缺少的顏色；總分 30/30 後停止並只公告一次完全體。
- **面板狀態**：休眠、感知 Ns、鎖定、消化 Ns、等待獵物、等待時機、手動狩獵、深海潛伏、完全體。按 E 關閉時 HUD 顯示「休眠 · N/30」、面板 footer 顯示「自主同化 · 休眠」，但手動 F 仍可捕食。手動狩獵中啟用自主會顯示「手動狩獵」。
- **CSS `--accent` 格式**：空格分隔 RGB（例如面板預設 `217 154 108`、翼膜 `92 138 170`）；JS inline style 使用 `d.accent.join(" ")`，不要改回逗號格式。

## 音效（Web Audio 程序合成 · 零音檔）

全部即時合成、不載任何音檔（離線可用），`audio.js` 一個檔案搞定：

| 聲音 | 觸發時機 | 音色 |
| --- | --- | --- |
| `roar` 深淵呼喚 | 狩獵開始、完全體儀式 | 暖諧波雙聲主音、雙共振峰掃頻、次低音與氣息墊 |
| `bite` 咬擊 | 咬住／吞食開始 | 兩顆玻璃高音鈴，加一記低頻軟咚 |
| `twist` 水晶琶音 | 吞食動畫過程 | D 大調五聲音階隨機鈴音微光 |
| `swallow` 吞下 | 吞下完成 | 下行玻璃琶音，尾巴一記柔和低頻 |
| `evolve` 進化 | 每次同化完成 | 上行玻璃琶音，暖墊長音拉出儀式感 |

- 瀏覽器自動播放政策：第一次點擊／按鍵解鎖 AudioContext。`setup()` 先呼叫 `SFX.prewarm()`，把 `new AudioContext()` 約 60ms 的同步建立成本移入載入期；`gate()` 只在 context `state === "running"` 且未靜音時排聲音（尚未互動或被暫停時靜默、避免延遲補播），首次點擊／按鍵再由 `unlock()` 恢復。
- master 後接壓限器與玻璃殘響；靜音狀態持久化（`localStorage.sfxMuted`）。

### 網址參數（方便分享 / 除錯）

```
index.html?env=up&auto=1&autodelay=0&mut=red:4,blue:4,green:4,yellow:3,purple:4,cyan:3&cam=head
```

- `shade` = skin / wire / glow　`cam` = orbit / follow / head　`env` = up / sea
- `speed,spine,wing,belly,tent,bio,abs` = 七組參數數值（`tent` 觸手擺動、`abs` 抽象形變 0~100）
- `yaw,pitch,dist` = 初始相機
- `auto=1|0` = 強制開啟／關閉自主同化（一般模式預設開啟；`dbg`、`roamsec`、`hunt`、`swallow`、`mut`、`meals` 等除錯參數預設關閉，避免干擾重現）
- `autodelay=N` = 自主同化開場觀察秒數（預設 6；`0` = 立刻開始）
- `roamsec=N` = 開場前先同步跑 N 秒漫遊（固定步長；地行獸一起預跑）
- `hunt=1` = 開場立即發動手動捕食
- `walkers=N` = 地行獸數量（1~5，預設 3）
- `meals=N` = 預設進食次數（只影響 HUD 進食計數）
- `mut=red:2,blue:1,...` = 預設六器官等級（0–5，超出會 clamp；key：`red/blue/green/yellow/purple/cyan`，依序對應脊刺／翼膜／甲殼／代謝／觸手／聲納）
- `swallow=1` = 開場就讓最近的一隻地行獸開始被吞（`swallow=hold` 凍結在半路，截圖用）
- `burst=1` = 原地放一團捕食爆點（除錯用）
- `flash=N` = 強制固定紅色閃電亮度 0~1
- `bolt=x,y` = 強制閃電劈在指定世界座標（配合 `flash=1`；不設為隨機）
- `post=0` = 關閉後製管線；`fx=0` = 只留 framebuffer 純取樣；`ss=1` = 關閉 2× 超取樣
- `flipy=0/1` = 校正 framebuffer 上下方向

## 兩種環境與自主漫遊

- **利維坦自主巡游**：正弦合成游走方向、限制轉速、入彎側傾、上浮抬頭／下潛低頭；深度 −9.2 ~ −1.6 起伏，水平半徑 20 起柔性拉回、硬邊界 34。前方 15 個候選偏移方向（0、±0.28、±0.58、±0.95、±1.35、±1.75、±2.4、±3.14 弧度）搭配 0.25／0.9／1.8 秒三個前視取樣；同側 +0.65／對側 −0.65 遲滯；貼障礙時在 85% 位移處觸發切線滑行並補償到 95%。`?speed=` 同時控制波浪頻率與前進速度。
- **三種相機**：自由環視（目標點軟跟生物）、跟隨追蹤、頭部特寫。
- **深海（sea）**：110×110 海床沙丘、8 顆半埋礁岩（半徑 9–41）、360 顆海洋雪＋80 顆上升氣泡、6 道冷白光柱、3 處鯨落殘骨、40 片地面碎屑。
- **逆世界（up，怪奇物語風）**：同片海床換成乾裂暗紅土；9 棵近景枯樹＋14 棵遠景剪影（沿用 human73 重做：樹幹分岔降至 z_fork 0.38–0.48／遠景 0.40–0.50，雙軸 S 彎根張樹幹、明顯低位側枝、續勢中央主枝，再以四層遞迴分枝〔主枝→次枝→細枝→末梢〕與垂掛藤蔓展開，4＋2 變體；human74 未改環境資料）、5 條藤蔓、360 顆灰燼＋80 顆上升餘燼、40 片地面碎屑、3 處骨骸堆、中央遠處巨大四足黑影（高塔＋撐地粗腳＋垂落觸鬚）與 8 層紅色風暴光暈。紅色雙閃初始等待 4 秒、閃 0.55 秒、後續間隔 `3.5 + random×5` 秒（約每 4–9 秒一次），伴隨地面折線電光與 9 朵暗紅雲團。樹木位置、障礙半徑、陰影、風擺與配色不變。
- **畫質後製**（`post.js`）：場景先畫進 framebuffer、2× 超取樣（`ssDensity=2`，平均幀時偏高時自動降檔），再經 Bloom、FXAA、ACES、色散、銳化、暗角與顆粒。`?post=0`、`?fx=0`、`?ss=1` 可做 A/B 比對。
- **材質與氛圍**：程序化微觀凹凸、Blinn-Phong 高光、假環境光遮蔽、半球環境光、森林風擺、上升微粒、雲隙微閃、深海光柱、大尺度地表色斑、遠景山脊、接地陰影與深海底光。human74 另把角色表面以 `uSurf` 分流為皮膚／翼膜、神經觸手與鈣化骨棘三套材質，降低蠟質反光與高頻閃點；環境與地行獸維持 `uSurf=0`。

## 地行獸與狩獵

- **六腳地行獸 ×3**（`walker.js`，`?walkers=N` 可改 1~5）：甲殼／頭／尾刺旋轉體、六條腿與雙觸鬚每幀重算管子路徑；交替三角步態、走停聞地、自動避開枯樹與礁岩；同伴間距 `clear=2.2`；六種色相；吞食動畫 0.85 秒縮到 5%、5 秒後遠處重生並輪替色相避開其他存活者；深海不出現。
- **狩獵**：被追的獵物狂奔（速度 2.15），附近約 10 內的同伴散開（速度 1.7）；利維坦追擊速度 ×2.6、20 秒 timeout；成功冷卻 10 秒、失敗 4 秒。吞下後對應器官 +1（手動或自主同一套流程），並觸發同化波。
- **人形化已退役**：`MUT_EVOLVE` 鎖 0、`humanStage()` 回全 0，人形部件程式碼保留但不觸發。

## 部件與統計

1. **主軀幹** — 變形 UV 球 → 蝠翼流線體，向後傳遞流體波動
2. **腹膜** — 網格膜，p5 端 Voronoi 細胞呼吸蠕動
3. **複眼** — 貼著頭表的電光青小球群（呼吸脈動）
4. **程序化觸手 ×16** — 頭頂環 6＋面下腕足 6＋腹部垂鬚 4；每幀重算路徑，`?tent=` 控制晃幅
5. **六器官部件** — 背棘、蝠翼擴張、甲殼、代謝熱槽、背觸手、聲納刻度盤／環等，依 `orgVis` 平滑生長

實測本體全場景 **49,576 頂點 / 74,517 多邊形**，執行時 **135 個部件**（`levi.parts`）。逆世界環境（`window.ENV_MESHES`）為 **9,480 頂點 / 17,042 三角面**（沿用 human73；原 human72 9,015 / 16,279），其中近景枯樹 4 變體 1,144／1,386／1,195／1,276 頂點、遠景 2 變體 425／409 頂點。
六器官每項 5 級，總分 30；`LEVI_BUILD`／`BUILD_TAG` 與 HUD 徽章為 `human74`／「版本 v74 ✓」。七個外部資源全部使用破快取查詢：`style.css?v=human74`、`data/env.js?v=human74`、`audio.js?v=human74`、`leviathan.js?v=human74`、`walker.js?v=human74`、`post.js?v=human74`、`sketch.js?v=human74`（`data/leviathan.js` 未變更、不帶查詢）。

## 重建模型

```bash
/Applications/Blender.app/Contents/MacOS/Blender --background \
  --python blender/build_leviathan.py
```

輸出 `models/leviathan.obj`（Blender 拓撲）與 `data/leviathan.js`（p5.js 讀取的資料，請勿手改）。

逆世界環境（石頭 ×5、枯樹 ×4、遠景樹 ×2、藤蔓 ×3）：

```bash
/Applications/Blender.app/Contents/MacOS/Blender --background \
  --python blender/build_env.py
```

輸出 `models/env.obj` 與 `data/env.js`（`window.ENV_MESHES`）。`human73` 的 `build_tree()` 將樹幹分岔降至 `z_fork` 0.38–0.48（遠景 0.40–0.50），以雙軸 S 彎根張樹幹、明顯低位側枝、續勢中央主枝與兩側主枝，再以四層遞迴分枝、末梢漸細與垂掛藤蔓重做枯樹；JS 端只做實例化，不動位置、碰撞、陰影與風擺。

## 近期驗證（本機 headless Chrome + `http://localhost:8083`）

### human74 角色配色與表面材質重做（2026-12-24）

- **症狀**：使用者回饋「角色顏色跟材質還需要修」。檢視 human73 截圖與 shader：整個生物（皮膚、翼膜、甲殼、骨棘、觸手）仍共用同一套高頻 `skin` 微表面（`vn(tp*24)`＋`fbm3(tp*9)`）與同一組高反光／透光比例，舊粉洋紅 `warm`、膚色色調斑塊（偏血紅／偏青冷）與 dark-olive 甲殼、近黑翼膜讓角色顯得偏粉紫、蠟質塑膠感且有砂紙閃點；地行獸也共用同一個 `uMat<5.5` skin 分支，不能直接改常數。
- **修法（`leviathan.js`）**：
  - 新增 `uniform float uSurf`：`0` 環境／地行獸、`1` 皮膚／翼膜、`2` 神經觸手、`3` 鈣化骨棘。`finalizeBodyPart` 預設 `surf=1`；`buildTentacles`／`buildBackTents`／`buildHairTents` 標 `surf=2` 並把顏色改為暗灰靛藍 `[38,42,58]`（動態 `34+6k / 38+6k / 54+12k`）；`buildAlienSpines` 標 `surf=3`、基部 `[30,32,36]`（動態 `28+4gl / 30+4gl / 34+4gl`）；`drawParts` 每部件 `setUniform("uSurf", part.surf || 0)`；`drawEnvironment` 與地行獸顯式 `uSurf=0`。
  - 深淵色盤：軀幹 `[34,64,96]`、腹膜 `[48,74,100]`、殘片 `[54,76,96]`、複眼 `[80,240,255]`；skin 分支依 `uSurf` 分流——骨棘炭黑根→冷調風化骨白尖端（`smoothstep(0.55,1.95,tp.z)*0.72` mix `(0.36,0.42,0.41)`）＋縱向鈣質紋（`vn(x*4.2,y*4.2,z*11)`）、細孔與根部土漬／尖端風化斑；觸手縱向筋束＋低對比皮質；皮膚低頻柔皺與同色系明暗；翼膜低頻薄膜起伏與翼膜分支。凹凸 `bAmp` 收斂為骨棘 0.10／觸手 0.08／皮膚 0.11。
  - 甲殼改鐵青板節：`sin(tp.y*6.2 + sin(tp.x*1.4+tp.z*0.9)*0.55)`，板面 `0.80+0.28×mBand`、窄接縫 `1−0.46×mSeam`，tint 往鐵青 `(0.85,0.96,0.94)` mix 0.88、rim `(0.26,0.42,0.40)`×0.32，接縫冷綠微光 `(0.11,0.29,0.23)×chitGlow×0.26`，仍只覆蓋軀幹並向翼面淡出。
  - 翼膜改墨青黑翼根→深海青灰翼梢：`wingDeep (0.034,0.056,0.070)`、`wingEdge (0.084,0.140,0.162)`，低對比膜面厚薄＋放射薄膜褶＋柔暈、細放射翼脈（`wFine` 約舊版 1/3 寬）與外半翼次級斜脈，`wingCut` 只壓暗 45%（舊 86% 的死黑）；未解鎖翼膜保留同色系極淡放射皮紋。
  - 光照收斂：生物 `rim=(0.16,0.64,0.72)`、`warm=(0.70,0.20,0.16)`、`coolFill=(0.030,0.058,0.070)`（只作用 `uSurf≥1`）；`surfSpec / surfGlass / sssK` 皮膚 `0.62/0.42/0.68`、觸手 `0.46/0.30/0.38`、骨棘 `0.16/0.10/0.20`，乘入方向高光、玻璃菲涅爾、清漆點、月緣光與 SSS；生物頂層 `uRim 0.50`、`uBump 0.28`、`uSpec 0.50`、`uShine 58.0`（原 `0.52/0.34/0.58/52.0`）。
  - 保留六器官辨識（脊刺暗琥珀餘燼 via `drawFeatGlow`、翼膜冷青翼脈、甲殼冷綠板縫、代謝暖色、觸手末梢神經微光、聲納青色）。環境與地行獸維持 `uSurf=0`、不套生物 rim/warm 與反光倍率；地行獸僅共用較低頻 skin 微表面；枯樹環境資料未改（9,480 頂點／17,042 三角面）。
  - 版本升 `human74`：`LEVI_BUILD="human74"`、`BUILD_TAG="human74"`，七個外部資源全部 `?v=human74`（含 `data/env.js?v=human74`）。
- **驗證**：
  - `node --check leviathan.js`、`node --check sketch.js` 通過；`verify74_local.mjs` **22/22 passed**、0 console error（徽章「版本 v74 ✓」、七個 `?v=human74`、枯樹 4＋2 變體與有限頂點／面數、watchdog／SFX、一般模式自主觀察 6 秒、面板六器官／圖示／量尺／30 ticks／focus 單一 accent、orgVis 平滑不改 `muts`、完全體 30/30 只公告一次、響應式 262px 等）。
  - 角色多角度／多環境預覽（`/tmp/h74prev/after1..3_*`，0 console error）：`lv0` 深藍灰皮層無粉紫與砂紙閃點、暗青翼膜層次＋細放射脈、暗灰靛藍觸手、鐵青甲殼、骨棘鈣質縱紋／細孔／風化斑與炭黑根→骨白尖端；`up` 暖光下骨棘略轉暖、`sea` 灰骨色皆為光照預期。
  - `perf_assim71.mjs` human74：1600×900 dpr2（畫布 3200×1800）閒置／普通同化／完全體／反覆波 **60.00／59.99／59.98／59.92 FPS**、errors `[]`；1920×1080 dpr1 **59.81／59.81／59.99／59.99 FPS**、errors `[]`。
  - 簡報同步：重拍 11 張 human74 截圖（`/tmp/deck74caps`、`/tmp/deck74wave`，errors `[]`）；完全體波以 `auto=1&autodelay=0&mut=red:5,blue:4,green:5,yellow:5,purple:5,cyan:5` 實跑，凍結於 `hue=-1 t=0.789 dur=3.8 total=30 state=完全體`、`pose=(-16.13,9.23,-4.83)`，選 `wave_a`（yaw 1.05、pitch 0.26、dist 10.6）無前景遮擋，HUD 版徽章 `v74 ✓`。重建 11 頁 renders、PDF（**19,595,594 B**、11 頁 960×540pt）與 PPTX（**18,825,446 B**、11 slides／11 notes／`notesMasterIdLst`，metadata `human74`）；版面檢查第 1、2、4–11 頁 0 issues，第 3 頁僅既有 6 筆 `pin 35>28` 警告（非本輪改動）；DOM fit 檢查無文字裁切／重疊（第 5 頁 6 張 trait 卡僅既有裝飾層水平溢出）。
  - **線上（commit `7c073bc`）**：GitHub Pages 已服務 human74（七個外部資源全部 `?v=human74`，含 `data/env.js?v=human74`；徽章 `v74 ✓`）。`online74.mjs` **22/22 ALL PASS**：版本／快取、`uSurf` 部件分流（`spines=3`、`tentacles/backTents/hairTents=2`、`shards/torso/belly/head=1`、全部本地生物部件有 surf、地行獸與環境無 surf）、`ENV_MESHES.stats` 9,480 頂點／17,042 面與枯樹 4＋2 變體、watchdog／SFX 預熱、一般模式自主觀察 6 秒、面板 304px／六器官、focus 翼膜唯一 accent、完全體 2 餐 **15.7 秒** 到 30/30 只公告一次、3.8 秒完全體同化波、線上簡報 11 頁／12 圖全載入且含 `HUMAN74`／深淵生物色盤／`uSurf`／`HUMAN71 行為基線` 文案、`index.html`／簡報 HTML／PDF（19,595,594 B）／PPTX（18,825,446 B）／`assimilation.jpg`／`ui_panel.jpg`／`hero_default.jpg`／`ui_default.jpg`／`up_world.jpg`／`data/env.js` SHA-256 與本地一致、0 console error／非預期 404。另 live 預設 autoplay `gesture_probe.mjs`：徽章 `v74 ✓`、載入後 ctx suspended 且預熱完成、6 秒自主狩獵 `roar=1` 被 gate 跳過、受信任點擊後 running／`unlocked=true`、點擊周邊無 >20ms gap、解鎖後 `SFX.roar()` 0.9ms 且 roar 計數 1→2 正常；長幀僅載入 startup 217.5ms（日誌僅 favicon 404）。

### human73 最大枯樹低分岔 S 彎重做（2026-12-24）

- **症狀**：使用者回饋「最大的那棵樹沒有改到」。檢視 human72 預設逆世界畫面，最大近景枯樹（`tree4`／variant 0，另 `tree5`／variant 1 為最高近景樹）仍像直筒光禿樹幹，枝葉集中在頂端；低分岔前的樹冠使前景大樹看上去沒有被重做。
- **修法**：`blender/build_env.py` `build_tree()` 重寫為低分岔＋明顯 S 彎＋低側枝＋中央續勢主枝：
  - 樹幹分岔降至 `z_fork` 0.38–0.48（遠景 0.40–0.50），雙軸 S 彎 `lean` 0.13–0.21；基部 34% 波瓣板根；主幹不再平截，由近同半徑的中央續勢主枝覆蓋樹幹頂。
  - 近景 3 主枝（中央＋兩側）／遠景 2 主枝；低側枝近景 2 條（af 0.58、0.81）／遠景 1 條（0.72），再以 `grow()` 四層遞迴（depth 3→0）生成次枝、細枝、末梢；細枝末梢微垂；垂掛藤蔓近景 5–9 條／遠景 2–4 條。
  - 末端正規化：`target_top` 近景 0.975–1.011、遠景 0.995／1.015，x/y 壓縮 ×0.88 避免樹冠過寬；位置、碰撞半徑 2.2、陰影、風擺與配色不變。
  - 重建 `data/env.js`／`models/env.obj`：`ENV_MESHES.stats` **9,480 頂點／17,042 三角面**（human72 為 9,015／16,279），近景 4 變體 1,144／1,386／1,195／1,276 頂點（1,946／2,325／2,025／2,149 三角面，z≈−0.15..0.975／−0.17..0.993／−0.18..1.011／−0.17..0.975）、遠景 2 變體 425／409 頂點（689／662 三角面，z≈−0.19..0.995／−0.16..1.015）；`data/env.js` 407,967 B（原 387,040 B）、`models/env.obj` 1,326,308 B（原 1,261,228 B）。
  - 版本升 `human73`：`BUILD_TAG="human73"`、`LEVI_BUILD="human73"`，七個外部資源全部 `?v=human73`（含 `data/env.js?v=human73`）；JS 生成邏輯未動，僅版本與樹註解。
- **驗證**：
  - `python3 -m py_compile blender/build_env.py`、`node --check leviathan.js`、`node --check sketch.js` 通過；`verify73_local.mjs` **22/22 passed**、0 console error（徽章「版本 v73 ✓」、七個 `?v=human73`、枯樹 4＋2 變體與有限頂點／z 範圍／面數，連同既有自主同化／面板 focus／視覺平滑／watchdog／SFX 檢查）。
  - 視覺抽查：軟體光柵化 `/tmp/env_compare_h73.png`、預設畫面 `/tmp/tree_probe/default_nohud.png` 與實機近景 `/tmp/h73_close/tree0.png`…`tree5.png`：近景大樹呈低分岔、歪斜粗幹、低位展開枝條與多層細枝，不再只剩直筒；0 console error。
  - `perf_assim71.mjs`（閒置／普通同化／完全體／反覆波）：1600×900 dpr2（畫布 3200×1800）四段皆 **59.99 FPS**；1920×1080 dpr1 **59.82／59.99／59.98／59.99 FPS**；errors `[]`。
  - 簡報同步：重拍含 human73 枯樹與 `v73` 徽章的十張截圖（`sea_world.jpg` 沿用無樹深海畫面），重建 11 頁 renders、PDF（**16,435,366 B**、11 頁 960×540pt）與 PPTX（**17,818,150 B**、11 slides／11 notes／`notesMasterIdLst`，metadata `human73`）；版面檢查第 10 頁 **0 issues**，第 3 頁僅既有 6 筆 `pin 35>28` 警告（非本輪改動）。
  - **線上（commit `6302d31`）**：GitHub Pages 已服務 human73（七個外部資源全部 `?v=human73`，含 `data/env.js?v=human73`；徽章 `v73 ✓`）。`online73.mjs` **22/22 ALL PASS**：版本／快取、`ENV_MESHES.stats` 9,480 頂點／17,042 面與枯樹 4＋2 變體、watchdog／SFX 預熱、一般模式自主觀察 6 秒、面板 304px／六器官、focus 翼膜唯一 accent、完全體 2 餐 **19.2 秒** 到 30/30 只公告一次、3.8 秒完全體同化波、線上簡報 11 頁／12 圖全載入、`index.html`／簡報 HTML／PDF（16,435,366 B）／PPTX（17,818,150 B）／`assimilation.jpg`／`ui_panel.jpg`／`hero_default.jpg`／`ui_default.jpg`／`up_world.jpg`／`data/env.js` SHA-256 與本地一致、0 console error／非預期 404。另 live 預設 autoplay `gesture_probe.mjs`：徽章 `v73 ✓`、載入後 ctx suspended、6 秒自主狩獵 `roar=1` 被 gate 跳過、受信任點擊後 running／`unlocked=true`、點擊周邊無 >20ms gap、解鎖後 `SFX.roar()` 1.1ms 且 roar／bite／twist 正常計數。

### human72 逆世界枯樹自然分枝重建（2026-12-23）

- **症狀**：使用者回饋「樹的部分還需要調整」。檢視預設逆世界與近景截圖，枯樹仍像直立圓柱／電話筒、樹頂平截，只有少數粗短鹿角狀枝；缺少細枝、樹冠層次與自然收尖。
- **根因**：human64 為避免「下寬上窄」把樹幹收斂率降到 24%，但 74% 高度以上仍是一根直筒直衝到頂；僅 4 條粗主枝＋9 條短枝，枝端半徑偏粗且分叉少。
- **修法**：`blender/build_env.py` `build_tree()` 重寫：
  - 微彎＋緩收斂的根張樹幹（基部 22% 波瓣板根，z≈-0.10 → 分岔高度 0.57–0.66），不再直筒到頂。
  - 上段分岔主枝（近景 3／遠景 2）以四層遞迴 `grow()` 長出次枝→細枝→末梢（depth 3→0，每層子枝 2–3 條，半徑漸細至末梢最小 0.0011，尖端封閉不截斷，細枝微垂不穿地）。
  - 主枝／次枝中段垂掛藤蔓（近景 3–6 條、遠景 2 條，蜿蜒不穿地）。
  - `data/env.js`／`models/env.obj` 重建：`ENV_MESHES.stats` **9,015 頂點／16,279 三角面**（原 8,622／15,788），近景枯樹 4 變體 1,156／1,177／1,097／1,224 頂點、遠景 2 變體各 358 頂點（原 322）；`data/env.js` 387,040 B（原 369,514 B）、`models/env.obj` 1,261,228 B（原 1,218,707 B）。
  - 版本升 `human72`：`BUILD_TAG="human72"`、`LEVI_BUILD="human72"`，七個外部資源全部 `?v=human72`（新增 `data/env.js?v=human72`）。樹木位置、障礙半徑 2.2、陰影、風擺與配色沿用，玩法／六器官／URL 參數不變。
- **驗證**：
  - `python3 -m py_compile blender/build_env.py`、`node --check leviathan.js` 通過；`verify72_local.mjs` **22/22 passed**、0 console error（版本徽章「版本 v72 ✓」、七個 `?v=human72`、枯樹 4＋2 變體與有限頂點／z 範圍／面數，連同既有自主同化／面板 focus／視覺平滑／watchdog／SFX 檢查）。
  - 視覺抽查 `/tmp/tree_probe/`（`default_nohud`、`toward_nearest`、`close_1`、`close_5`、`close_8`、`wide`）：微彎根張樹幹、上段分岔、多層細枝與漸細末梢，近景與遠景 silhouette 皆不再像直筒＋粗鹿角；0 console error。
  - `perf_assim71.mjs` 新樹效能（閒置／普通同化／完全體／反覆波）：1600×900 dpr2（畫布 3200×1800）**59.99／59.89／59.98／60.03 FPS**；1920×1080 dpr1 **59.98／59.97／59.98／59.99 FPS**；errors `[]`。
  - 簡報同步：重拍含新樹／`v72` 徽章的 up-world 圖片，重建 11 頁 renders、PDF（**19,560,672 B**、11 頁 960×540pt）與 PPTX（**18,743,556 B**、11 slides／11 notes／`notesMasterIdLst`，metadata `human72`）；版面檢查第 10 頁 **0 issues**，第 3 頁僅既有 6 筆 `pin 35>28` 警告（非本輪改動）。
  - **線上（commit `e9880b5`）**：GitHub Pages 已服務 human72（`index.html` 全部 7 個 `?v=human72`，含 `data/env.js?v=human72`；徽章 `v72 ✓`）。`online72.mjs` **22/22 ALL PASS**：版本／快取、`ENV_MESHES.stats` 9,015 頂點／16,279 面與枯樹 4＋2 變體、載入 watchdog 與 SFX 預熱、一般模式自主觀察 6 秒、面板 304px／六器官、focus 翼膜唯一 accent、完全體 2 餐 14.3 秒 30/30 只公告一次、3.8 秒完全體同化波、線上簡報 11 頁／12 圖全載入、`index.html`／簡報 HTML／PDF／PPTX／`assimilation.jpg`／`ui_panel.jpg`／`hero_default.jpg`／`ui_default.jpg`／`up_world.jpg`／`data/env.js` SHA-256 與本地一致、0 console error／非預期 404。另 `gesture_probe.mjs` 線上預設 autoplay 政策：徽章 `v72 ✓`、載入後 ctx suspended、6 秒自主狩獵 `roar` 被 gate 跳過、受信任點擊後 running、點擊周邊無 >20ms gap、解鎖後 roar/bite/twist 正常。

### human71b 音訊／載入熱修（2026-12-23）

- **症狀**：使用者回報「感覺角色有點卡卡」與「看不到生物」。
- **根因（實測）**：120Hz ProMotion（1512×982 dpr2）headed Chrome 中，第一次自主狩獵（約 6.4 秒）出現 78–79ms 長幀；human70 也有 79ms，human71 draw JS 平均 8.68ms vs human70 8.62ms（非新視覺造成）。拆解 `SFX.ensure()` 首次 65.1ms，其中 `new AudioContext()` 同步建立 60.1ms；`SFX.roar()` 在狩獵開始的 draw 內一次建立 AudioContext。
- **修法**：`audio.js` 新增 `prewarm()`／`gate()`／`audioFailed`；`setup()` 先預熱（成本移入載入期），`gate()` 只在 context `state==="running"` 且未靜音時排聲，`unlock()` 於首次 pointer/key 互動恢復；`new AudioContext()` 失敗安全降級不阻斷啟動。`index.html` 加 8 秒 inline 載入 watchdog：外部腳本卡住／太慢時顯示 `#load-error`（「載入尚未完成 — 請重新整理；若一直沒有畫面，請確認瀏覽器已開啟 WebGL。」），setup 成功清除、`showFatal()` 保留明確錯誤。`audio.js`／`sketch.js` 改 `?v=human71b`，其餘維持 `?v=human71`，徽章仍 `v71 ✓`。
- **驗證**：
  - `verify71b_local.mjs`：**21/21 通過**，0 console error（含選擇性快取、watchdog 清除、SFX 預熱）。
  - 120Hz headed Chrome 乾淨重測（10.9 秒、630 draw）：draw JS 平均 8.73／max **18.4ms**，draw 間隔平均 **16.67ms**／p95 17.2／p99 19.2／max **20.1ms**；6.4 秒原本的 78ms 建立 hitch 消失。`AudioContext` 建構失敗模擬：頁面照常啟動（`__bootOK=true`、badge `v71 ✓`、133 frames、`audioFailed=true`、0 error）。
  - headless 30 秒（1512×982 dpr2）：draw JS 平均 8.82／max 18.6ms；全段僅 startup 231ms 與一次進食 32.8ms 長幀，無 6 秒 80ms 停頓。
  - 真實 Chrome 自動播放政策（`gesture_probe.mjs`）：載入後 context 存在且 suspended；6.5 秒自主狩獵進行中仍 suspended、`counts.roar=1` 但不排音、無新增 >25ms gap；CDP 受信任點擊後 `running`、`userActive=true`、點擊周邊無 >20ms gap；解鎖後 `SFX.roar()` 1ms、bite/twist counts 正常增加。
  - `watchdog_probe.mjs`：封鎖 `sketch.js*` 時 3 秒前 banner 隱藏；9 秒後顯示上述提示（`watchFired=true`、badge `--`、0 script exception）。
  - `perf_assim71.mjs` 四段壓力測 59.81–60.05 FPS、errors=[]。
  - 「看不到生物」：本地、`file://`、線上桌面與 390×844 手機模擬重測皆可見生物；曾遇一次 GitHub Pages 載入 transient（只到 HTML、腳本未執行、badge `--`），重測即恢復，未能重現持續空白，故加入 watchdog 明確提示。
  - 註：後續 headed 重測遇系統高負載／Chrome 啟動排程噪音（與首次狩獵音訊建立無關，draw JS 未同步升高），乾淨基準以本次 10.9 秒重測為主。
  - **線上（commit `a03e785`）**：GitHub Pages 已服務 human71b（`audio.js?v=human71b`、`sketch.js?v=human71b`、其餘 `?v=human71`、徽章 `v71 ✓`）。`online71b.mjs` **18/18 ALL PASS**（watchdog 清除／`#load-error` 隱藏、SFX 預熱 ctx running、預設自主觀察、面板 304px／六器官完整體 2 餐 14.4 秒 30/30、線上簡報 11 頁 12 圖、`index.html`／簡報 HTML／PDF 17,374,375 B／PPTX 17,978,718 B／assets 三圖 SHA-256 與本地一致、0 error／非預期 404）。線上預設 autoplay 政策實測：載入後 ctx suspended、6.6 秒狩獵仍 suspended（`roar` 計數 1 但跳過）、無新增 >25ms 長幀（僅 startup 188.4ms／33.8ms）；受信任點擊後 running、點擊周邊無 >20ms gap、解鎖後 `SFX.roar()` 1.2ms。

### human71 基線

- `verify71_local.mjs`：**20/20 通過**，含下列新檢查與既有回歸，全數零 console 錯誤：
  - **panel focus**：休眠時 focus 為 null；鎖定翼膜時僅目標列與量尺 group 1 吃 accent `92 138 170`，其他列維持骨白 `rgba(232, 221, 202, 0.86)`。
  - **orgVis 視覺平滑不改玩法**：`muts[0]=1; orgVis[0]=0` 後 180ms 視覺值約 0.623、1.78s 後為 1，`muts` 全程保持 1。
  - 版本徽章／快取、自主同化觀察 6 秒、冷卻 10 秒、深海潛伏、`?mut` clamp、E/F 切換、完成只觸發一次、面板 6 器官／6 圖示／6 量尺／30 ticks／羅馬數字／無 emoji、`#evo-stage` 視覺隱藏、響應式 262px 等。
- **同化波壓力測**（1600×900 dpr2 畫布 3200×1800；1920×1080 dpr1）：閒置／普通同化／完全體／反覆真實同化波四段，全部 **59.86–60.09 FPS**，零 console 錯誤。
- **自主同化稽核**：
  - 零起始 125 秒：9 餐，六器官 `[1,1,2,1,2,2]`、總分 9（內部階段「同化」），10 個迴圈、0 次回收、0 次違規，平均 60.0 FPS（最高 60.1）。
  - 完全體：由 28/30（`red:4, blue:4, green:5, yellow:5, purple:5, cyan:5`）出發，14.5 秒內 2 餐補到 30/30，只公告一次；另以 `purple:4, cyan:4` 起始的長時間稽核也完成（5 餐、3 次回收、62.7 秒達 30/30）。
- **繞障探針**：18 個障礙、90 秒 × dt 1/60、1/30、0.05 秒（5,400 / 2,700 / 1,800 步，共 9,900 步），穿透 0、慢於 1 m/s 的幀 0、最小淨空 0.15 m；60 Hz 方向翻面 0。

## 檔案結構

```
index.html          UI（HUD、右下角檢體帳頁 #evo-panel、載入警告；舊 #evo-stage 視覺隱藏）
style.css           深淵炭黑主題、檢體帳頁面板、響應式規則（--accent 空格分隔 RGB）
sketch.js           p5 入口：攝影機、UI 接線、閃電狀態機、HUD、網址參數、面板建構與同步
leviathan.js        模型容器 + 漫遊/游動/觸手路徑/抽象形變 + 雙環境 + GLSL 著色器
                    + 六器官 MUT_DEFS、orgVis 視覺平滑、同化 shader 與 drawAssimFx
                    + 自主同化狀態機（autoEvoStep）與狩獵（startHunt）
walker.js           地行獸群：六腳步態、避障、同伴讓位、吞食與色相輪替重生
post.js             後製著色器：Bloom/FXAA/ACES/色散/銳化/暗角/顆粒
audio.js            Web Audio 程序合成音效（roar/bite/twist/swallow/evolve）
blender/build_leviathan.py   Blender 5.2 程序化建模腳本（本體）
blender/build_env.py         Blender 5.2 程序化建模腳本（石頭／枯樹／遠景樹／藤蔓）
data/leviathan.js   模型資料（自動產生）
data/env.js         逆世界環境變體資料（自動產生；沿用 human73 枯樹重做；human74 未改環境）
lib/p5.min.js       p5.js 1.9.4 本地版
models/leviathan.obj  Blender 匯出的 OBJ
models/env.obj       Blender 匯出的環境 OBJ
presentation/       11 頁繁中簡報（HTML/CSS + assets + renders + PDF + PPTX）
_old/               專案舊檔（保留備份）
```

## 着色模式

- **有機深海皮層** — 環境光＋頂光（深海白、逆世界風暴暗紅）＋攝影機探照燈補光＋菲涅爾螢光邊＋次表面暖光；閃電時所有表面疊紅色片光
- **線框骨骼 (Wire)** — 全模型唯一邊線框（線寬依相機距離換算），世界線框依環境過濾
- **純生物發光** — 身體壓暗，只留電光青螢光輪廓與脈動複眼

## 抽象形變（`?abs=` 參數，0~100，預設 75）

把「可辨認的蝠翼動物」扭成不確定是什麼的東西；0 = 原始造型，越高越抽象：
軸向扭轉、非均勻比例呼吸、徑向流場位移、複眼脫離、7 顆抽象碎片與氣息微動；抽象 < 5% 時碎片自動收起。
