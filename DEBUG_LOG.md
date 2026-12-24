# 🐛 除錯指南 ＋ 修復紀錄（DEBUG_LOG）

> 這份檔案做兩件事：
> ① 教你**逐行 debug**（兩條路線，都開源）
> ② **記住所有已修正的問題**——修過的不再重犯，回歸檢查也靠它
>
> 每次修完一個 bug，就在「二、修復紀錄」補一筆（模板在最後）。

---

## 一、逐行除錯怎麼用

### 路線 A：Chrome DevTools（零安裝，馬上就能用）✅ 先用這個

來源：Chromium 開源專案 `chromium/devtools-frontend`（你 Chrome 裡內建的就是它）

| 步驟 | 操作 |
|---|---|
| 1 | 開 `http://localhost:8083`，按 **F12**（或 Cmd+Option+I）開 DevTools → **Sources** 面板 |
| 2 | 左側檔案清單找 `leviathan.js` / `walker.js` / `sketch.js` |
| 3 | **點行號左邊的灰色邊** → 出現紅點 = 斷點（execution 會停在那行） |
| 4 | 觸發那段程式（按 🍖、按 R、等動畫跑到）→ 畫面暫停、該行高亮 |
| 5 | 逐行控制（除錯工具列按鈕或鍵盤）：<br>• **F10** 跳過（執行下一行，不鑽進函式）<br>• **F11** 進入（鑽進該行呼叫的函式）<br>• **⇧F11** 跳出（回到上一層）<br>• **F8** 繼續跑到下一個斷點 |
| 6 | 看值：滑鼠**懸停變數**直接顯示、右側 **Scope/Watch** 面板、**Console** 打變數名求值 |

**「記住」機制**：
- 斷點存在瀏覽器裡，**重新整理後還在**（同網址）；右鍵斷點可 Disable / Remove
- 沒開 DevTools 時執行到 `debugger;` 這行程式碼會**自動停下**（DevTools 開著就生效）——適合埋在懷疑的那段邏輯裡

**三個進階技巧**：
- **條件斷點**：右鍵斷點 → *Edit breakpoint* → 輸入 `this.meals >= 6` → 只在條件成立時才停（不用一直按繼續）
- **Logpoint**：右鍵斷點 → *Add logpoint* → 輸入 `{this.walkPhase}` → 每次經過**只印值、不暫停**，完全不用改程式碼
- **例外暫停**：Sources → 右上 ⚙ → 勾選 *Pause on exceptions* → 有錯誤當場停住看 call stack

---

### 路線 B：VS Code ＋ vscode-js-debug（GitHub 開源，功能更強）

工具：**[microsoft/vscode-js-debug](https://github.com/microsoft/vscode-js-debug)**（MIT 授權，2k+ star）
→ 這就是 VS Code 內建的 JavaScript 除錯器，支援附加/啟動 Chrome 逐行 debug。
你的電腦已裝 VS Code，我已建好 `.vscode/launch.json`（JSON 已驗證）。

使用步驟：
1. 用 VS Code 開本專案資料夾（`post-future-creature`）
2. 打開 `leviathan.js` → **點行號左邊灰邊**（或按 F9）下紅點斷點
3. 按 **⌘⇧D**（Run and Debug 面板）→ 選 **「▶ 啟動除錯 Chrome（逐行 debug）」** → 按 **F5**
4. VS Code 會自己開一個除錯版 Chrome 到 `localhost:8083`，執行到斷點就停
5. 逐行：**F10** 跳過 / **F11** 進入 / **F5** 繼續；左側 **Variables / Watch / Call Stack** 看值
   - 對變數右鍵 → *Add to Watch* 可持續監看
   - 暫停時在 **Debug Console** 打任何表示式可即時求值（例如 `this.walkPhase`）
6. **斷點會存進工作區狀態，關掉 VS Code 再開還在** ✅

> ⚙ 附加模式（第二個設定）是給「已有 Chrome 開著除錯埠」時用的進階選項，一般用路線 A/B 就夠。

### 我（AI 助手）的除錯管線（維持不變）
- `$T/*.py` 的 CDP 腳本（`nav_check` console 檢查、`tentcap`/`walkcap` 逐幀連拍、`tentprobe` 數值探測）＋ headless Chrome——你說「怪」的時候我就是用這些定位的。

---

## 二、修復紀錄（已修正 = 不會重犯）

### 2026-11-01

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human46 | 「蛻皮塌陷、翼板殘留、觸手收太慢、毛狀冠」；修復驗收時又發現**臉前方掛一塊黑色板狀物**（黑板）；最後量測定位出**長刀狀翼膜**橫貫畫面 | 七個疊加根因：①**蛻皮塌陷**——`_sw` 交叉淡變期間新舊兩具軀幹都只有 ~60% 大小 → 整隻「塌陷再長回」②**翼板殘留**——翼梢水平收束吃標準 hT 曲線，Ⅲ 隻前收不完③**觸手收太慢**——`hK=1−hT` 要到 hT=1 才收光④**毛狀冠**——觸鬚頭髮沒有退場閘，佝僂姿態時頭頂一叢亂鬚⑤⑤g 觸手可見性在 `_sw` 觸發後仍滿顯⑥**黑板＝瞳孔雙根因**：(a) `eyeBallR>0.001` 不成立時整個區塊跳過不寫 → 14 個瞳孔頂點**凍在上次的雲端座標**（黑板本體，頂點傾印 34 收攏/14 散開實證）；(b) `eyeBallR` 量的是「頂點→窩目標點距離」＝**剩餘位移**（hE<1 時可達 0.4+）而非球半徑 → 瞳孔畫成 0.25 世界單位大黑盤⑦**長刀翼膜＝腹膜 belK 完全反向**：`belK=max(0,1−hT×1.7)` 卻寫成 `pos += (0−pos)×belK`（實際保留 `1−belK=clamp(hT×1.7)`）→ **hT 越大腹膜越大**：m2(hT0.559) 保留 95%、hT≥0.59 永遠 100% = 變形中途一把 2.55×3.26×1.88 的長刀（`diag_blade.py` 各部件外框量測：腹膜比軀幹大一倍）＋成人腰部穿過一張大桌面；human45 無此問題＝human46「加速改寫」時把語意寫反 | ①`_sw>0.001` 即先把殘體水平收薄 15%（rk×0.85）②翼梢水平改 `hTh=1−(1−hT)²` 加速收束③`hK=max(0,1−hT*1.5)`④⑤i 頭髮 `hk=min(1,hHd*1.25)*max(0,1−hPost/0.5)`⑤⑤g `show=(hT>=0.999)?1:swv`⑥瞳孔：不滿足時 **else 寫臉錨點** `P(su,0.06,0)`（零面積隱形）＋`eyeBallR` 改量「各組頂點對該組目前質心的最大距離」＝真實球半徑⑦腹膜改 `pos[i] *= belK`（乘**殘存比例**：hT 0→1 時 1→0 線性收光，x/y 收、z 不動） | ✅ |
| | **驗證**：`verify.py`（fc>10 就緒閘門→心跳 simT 前進→hT 階梯 0.45→0.559→0.669→0.779→0.889→1→蛻皮期間 maxX/hMx/zSpan 全程不塌→console 0 錯誤）；`fix2_iso`（hT0.5 冷凍重現態黑板消失）、`fix2_m1~m6`（長刀翼膜全程消失、腰部桌面消失、中段頭臉/五指手/帶爪腳可辨）、`fix2_moltmid`（蛻皮中段舊殼包新身不塌陷）；診斷工具：`$T/diag_blade.py`（各部件世界外框量測）、`$T/diag_dead.py`/`diag_load.py`（fc=0 假死之謎→實為 p5 起跑前窗口＋老 Chrome 退化，重開乾淨 Chrome 後 0.5s 就緒） | | | |

### 2026-11-01 — 頭漂浮修復

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human46 | 「頭會漂浮」→進化中段（m2/m3）整顆頭懸在軀幹上方，縫隙 0.11 世界單位；臉錨點（眼球）更單獨飛出頭外 | 根因 A：頭的公式 `hp = B + (hb − B)×k` 是「整顆頭從頸根 B 往建模位縮放」。建模期頭的脖子往下伸到 z=1.25（埋進身體 0.45），但中途頸根 B 只長到 z=0.94——於是以 B 為基準縮放時，脖子底被拉到 B 上方 (1.7−Bz)×k，懸空浮頭。根因 B：臉錨點 `cz = Bz + (2.24−Bz)×hF` 再套 `(cz−Hz)×hF` 兩次 hF → 中途臉飛出頭球外（眼球漂浮在頭側）。| ①**頭縮放基準改至頸口常數**：`hp = B + (hb − neckRim)×k`，其中 `neckRim = [0, 0.02, 1.7]`（人類頸口建造常數）。以頸口為基準縮放：k=0 收在頸根、k=1 且 B=頸口時 hp=hb（終型一樣）。m2 時脖子底 = B+(1.25−1.7)×0.547 = 0.69，永遠埋進軀幹 0.45×k，絕不再浮空。②**臉錨點雙重 hF 修正**：`cz = Bz + (2.24−1.7)×hF`（只套一次 hF），`cy = By + (0.05−0.02)×hF + 0.46×hF`。終型 m6 cz=2.24、faceAnchor z=2.24 不變；過渡階段臉正確落在頭球內部。③同步 `neckRim` 變數存在 `this.neckRim` 供 ⑤i 髮鬚參考。| ✅ |
| | **驗證**：CDP 量測 m1~m6 gapZ（頭最低點 vs 軀幹最高點） 原 m2:+0.11 浮空→修復後 −0.306 埋進；m3 從 +0.05 變 −0.327；m4~m6 全變更更負（更深埋）。faceAnchor z 正確收斂：m5 從 2.084 變 1.99（終型 2.24 一樣）。console 0 錯誤、心跳 simT 正常、p5 frameCount>10 就緒。| | | |

### 2026-11-01 — 手部比例三連修（手太怪／手過大／拇指分太開／手指太長）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human46 | 「手部太奇怪了」「手部過大 大拇指分太開」「手指太長了」 | ①拇指方向向量橫向分量 `-0.75` 過大 → 歸一化後橫向外插 ≈0.76，拇指明顯飛出手掌線；②四指根部扇開角 `[-0.33,-0.11,0.11,0.33]` 過寬 → 手掌像張開的耙子；③指長 `Lfing=0.58` 相對掌長 `Lpalm=0.33` 約 1.75 倍，過長 | leviathan.js `handPaths()`：①拇指 `td = nrm([-0.75*side,…])` → `[-0.60*side,…]`（行 2256，橫向外插 0.76→0.69）；②`spreads` → `[-0.25,-0.07,0.07,0.25]`（行 2242，扇開收窄 24%）；③`Lfing` 0.58 → **0.45**（行 2222，縮 22%，指長/掌長 1.75→1.36） | ✅ |
| | **驗證**：curl 五檔全 200；CDP `diag_hand.py` 量測 m1~m6：hAr 成長曲線正常（m3=0.497→m6=1.0）、m6 手部包圍盒 1.833×1.135×2.491、心跳 simT OK；截圖 `hdh_m1~m6.png`、`hand_front.png`（正面手部）、`hand_close.png`；console 錯誤僅 2 個已知 404＝`/__evlog` 心跳端點（非問題）；伺服器已重啟並 curl 確認新碼上線 | | | |

### 2026-11-01 — 手部解剖重做（手掌錐形怪狀／四指等長像耙子／拇指鏡像錯）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human46 | 三連修後手仍「像手套不像人手」：手掌是錐形香腸、四指等長平行像耙子、拇指位置不對（左右手鏡像錯） | ①`palm` 管從 r0=0.15 直錐到 r1=0.03 → 指根只剩 0.03 半徑的尖錐＝「手怪」主因；且圓管橫截面完全沒有扁平化（手掌應扁，厚/寬≈0.3）②四指共用同一 `Lfing`＋固定 `spreads`：等長、平行、無指節、無自然彎曲③舊拇指 `td=[−0.60*side,…]`：手掌朝 +y 前方時拇指指向**身體中線**（內側）＝鏡像錯（解剖學標準姿：掌朝前時拇指在外側）；四指也沒按「拇指側→小指側」排序 | leviathan.js：①`tube()`／`writeTubeAt()` 加第 7 參 `flat`（每環 y 向壓扁係數，建拓撲與每幀重寫同一規則）②`handPaths()` 整段重寫＝9 主 spec＋5 爪：手掌拆 `palmA`（腕→掌中→指節線 r 0.108→0.135、flat [0.72,0.52,0.36]）＋`palmB`（指節→+0.02 收口 r 0.135→0.105、下游環≥上游×1.1 藏開口）；`DIGITS` 四指不等長（中 1.00／無名 0.95／食 0.90／小 0.76 × 掌長 0.30）、指根弧線（中指最遠、小指藏掌內 kz −0.040）、三節指骨 44/31/25%＋放鬆彎 12°/22°/8° 朝掌側、外展 +0.13~−0.14；拇指改 `+lat` 外側：cmc＝腕+0.045·distal+0.078·lat、方向 nrm(0.85·distal+0.42·lat+0.30·palmN) 與食指≈30°，掌骨 `thumbM`（3 環 r 0.048→0.040、sides 7）＋指骨 `thumb`（2 節 0.098/0.088、只在 IP 彎）→ 接環切線一致完全密合；爪 sides 5→6/7、r0 0.021→0.015＝指尖 r1 → 爪環與指尖環完全重合不外露；`buildAlienHands` 與 ⑤c 都傳 `spec.flat` | ✅ |
| | **驗證**：curl 八檔全 200（index/style/lib/p5/data/leviathan/walker/post/sketch）、新碼（DIGITS/palmA/thumbM）已上線；CDP `shot_hand2/3.py`：nSpecs=9、nClaws=5、手部件 420 頂點、console 僅 2 個已知 `/__evlog` 404（非問題）、frameCount 844；四視角截圖 `hp_front`（掌面朝前、拇指在外側＝chirality 正確）、`hp_side`（側面可見扁掌＋手指微彎）、`hp_back`（四指不等長＋黑爪尖、腕接縫無破洞）、`new_hand_front`（全身正面雙手拇指朝外） | | | |

### 2026-11-01 — 穿石修正＋場景精緻（怪奇物語「逆世界」）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human46 | 「角色不要直接穿過石頭」 | ①迴避只有「軟轉向」（`want` 加權、非狩獵轉速上限 0.7/s），狩獵時更被 ②c 強制轉向整個蓋掉 → 轉不開就走進去；②石頭障礙半徑寫死 `s×1.15`，但變形後頂點最遠水平外殼 ≈1.6×s → 迴避「生效中」身體照樣蹭進石皮；③全系統沒有任何「位置推回」的硬碰撞 | leviathan.js＋walker.js：①`buildRocks()` 改**量頂點最遠水平距離**當碰撞半徑（+0.15 邊際）＋記 `zTop` 石頂（樹 `gz+h+2`、巨影 `gz+40` 同步補）；②`roam()` ②b 軟轉向加**垂直閘門**（身體最低點 `bDrop`＝站著 0.7+腿長／游著 1.6，低於障礙頂才迴避 → 飛得比石頭高就直接越過去）；③新增 ④b **硬推開**：位置積分後把 pose 推回 `o.r+bR` 圓柱外（人形 bR=0.95、蝠形 1.6；轉向只是「想繞開」、這行是「推回去」），狩獵中也生效；④`walker.js` ⑤b 同款硬推開（地行獸 0.7） | ✅ |
| human46 | 「參考怪奇物語的世界幫我精緻畫場景」 | 場景已有枯樹/閃電/霧/餘燼，但缺逆世界三大標誌：樹上**沒有垂掛有機藤蔓**、地面**沒有發光孢子群落**、懸浮微粒是快速下沉的「海洋雪」不是慢飄灰燼 | leviathan.js：①`buildTrees()` 每棵掛 **3~6 條垂掛藤蔓**（從樹枝掛點垂2.2~6.2、微彎扭、不垂進地裡；建進同一 part → 自動套用樹的風擺權重）②新增 `buildPods()`：**6 群×4~7 顆地面孢子囊**（`drawParticles` 加法批次畫軟光點、蒼白青綠 120,240,215、~7 秒慢呼吸、貼 floorZ 起伏）③`updateSnow()` 逆世界落灰**下沉×0.45＋橫漂×2.4**、繪製顆粒×1.3 → 慢飄灰燼感（深海參數不變） | ✅ |
| | **驗證**：curl 八檔全 200、新碼（`buildPods`/`zTop`/垂掛藤蔓/walker 硬推開）確認上線；CDP `verify_scene.py`——**A** 傳送最大石頭(r=6.85)正中央 → 0.7 秒後 d=9.44 ≥ 7.80 **推開 pass**、**B** 自然漫遊 8 秒×1,440 樣本 → **最小淨空 2.81 > 0（零穿模）**；`redo_rock.py` dRock 7.39 ≥ 6.87；截圖 `sc_wide`（全身＋石頭同框）、`sc_rock3`（角色站在石頭外、石頭在正後方）、`sc_tree2`（垂掛藤蔓剪影＋地面蜿蜒藤蔓＋飄灰）、`sc_pods`（青綠孢子光點）；console 僅 2 個已知 `/__evlog` 404；頂點 14,913→16,043（藤蔓 +1,130）、FPS 59~63 | | | |

### 2026-11-06 — Blender 環境升級（石頭/枯樹/藤蔓改用 Blender 建模）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human47 | 「你可以用更高端的建模軟體來優化這個環境 還是太簡陋」 | 環境幾何全是 leviathan.js 即時拼的低模——石頭＝4 條正弦疊出來的橢球、枯樹＝6 邊方管＋ sine 起伏、藤蔓＝均勻粗細管，跟 Blender 管線做的身體不同等級 | 新增 **`blender/build_env.py`**（Blender 5.2 headless）→ 產 `data/env.js`（`window.ENV_MESHES`）＋ `models/env.obj`：① **石頭×5 變體**＝手寫細分 icosphere（642 頂點）＋多倍頻柏林位移＋底部收圓＋崩缺削邊；② **枯樹×4 變體**＝根張樹幹（6 稜波瓣板根、平行傳輸框架圓管）＋下垂枯枝＋垂掛藤蔓；③ **遠景樹×2**（低面數剪影）；④ **地面藤蔓×3 變體**＝蜿蜒路徑＋疙瘩半徑起伏。JS 端新增 `addInstanced()` 只做實例化（平移/縮放/繞 z 旋轉/藤蔓逐頂點貼地），**位置、障礙半徑實測、陰影、風擺、配色邏輯全部不動**；`buildRocks/Trees/Vines` 缺資料時 throw＋sketch.js 顯示紅色防呆（沿用 showFatal 慣例）；`?v=` bump human46→47 | ✅ |
| | **驗證**：curl 八檔全 200（新增 `data/env.js` 236KB、`models/env.obj` 790KB）；CDP `verify_env.py`——**A** 傳送最大石頭(r=5.26)正中央 → 0.7 秒 d=7.42 ≥ 6.21 **推開 pass**、**B** 自然漫遊 8 秒×1,440 樣本 → **minClear 0.95（＝硬推開半徑、零穿模）**、C2 角色與石頭同框 dRock 4.76 ≥ 4.55；截圖 `ev_wide`（全身場景）、`ev_rock`（角色＋Blender 巨礫同框）、`ev_tree2`（樹＋垂掛藤蔓剪影）、`ev_vine2`（藤蔓疙瘩/漸細/貼地清楚可見）、`ev_sea`（深海環境 0 錯誤）；console 僅 2 個已知 `/__evlog` 404；**FPS 58~63**（頂點 16,043→21,650、多邊形 26,581→38,365、Blender 統計 5,458 頂點/10,518 面） | | | |

### 2026-11-06 — 現實感材質紋理（shader 內程序化紋理，四種材質）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human48 | 「不夠精緻 要向現實世界的那些紋理」（Blender 幾何升級後表面仍是純色打光，近看一片平） | 著色器只有**單倍頻**值噪聲（`vn(vP*2.1)`）且全場同一套頻率——沒有粗細層次、沒有裂、沒有裂縫/溝紋/斑點等材質特徵，岩/樹皮/泥土/藤蔓共用一個表面，近看就是光滑塑膠 | `leviathan.js` 著色器新增**材質系統**：① uniform `uMat`（0=身體 1=岩 2=樹皮 3=泥土 4=藤蔓）＋多倍頻 `fbm3/fbm4`、山脊線 `ridge3`（裂縫網）、材質高度場 `matH`（各材質不同微觀地形）② 顏色紋理區塊：岩＝大尺度色塊＋裂縫網沉暗＋雲母晶點/黑礦斑、樹皮＝縱向溝紋（xy 高頻 z 低頻）＋枯木深裂＋稜線風化灰、泥土＝團粒＋細砂＋嵌入礫石、藤蔓＝深色腐斑＋細孔（高頻細節依距離淡出防閃）③ 凹凸擾動改走 `matH` 梯度＋各材質強度（樹皮 0.32 最立體、岩 0.26；預設 0.16 舊版身體完全不變）④ `drawParts` 每部件設 `uMat`，seabed/litter=3、rock/peb=1、tree/farTree=2、vine=4；高頻細節 `close` 距離淡出；`?v=` bump human47→48 | ✅ |
| | **驗證**：curl 全 200；CDP `verify_tex.py`——材質標記 probe 全中（seabed:3 rock:1 tree:2 farTree:2 vine:4 litter:3 peb:1）、**console 0 真錯誤**（shader 編譯通過，僅 2 個已知 `/__evlog` 404）、**FPS 58（特寫）~68（全景）** 無效能衰退；截圖 `tex_rock`（岩面色塊斑駁＋裂縫網＋凹凸起伏）、`tex_bark`（樹幹縱向溝紋＋餘燼透裂）、`tex_soil`（土壤團粒/礫石亮點）、`tex_vine`（地表紋理＋裂縫脈絡強烈）、`tex_wide`（全景層次正常） | | | |

### 2026-11-12 — 全面升級（物件空間紋理＋甲殼/皮膚新材質）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human49 | 「在全面升級一下」（承接「整體再優化」）——盤點後鎖定三弱點：①紋理全用**世界座標**取樣 → 生物移動時紋理「游泳」滑過表面（地行獸走路時甲殼花紋會紋會飄）②地行獸＝純色平塗（104,50,54 一片死板）③身體皮膚只有單倍頻皺褶＋血管，近看沒有毛孔/血色層次 | ①LEVI_FRAG 所有噪聲取樣直接吃 `vP`（世界座標）→ 物件動、花紋不動＝滑動②walker 五種部件都沒標 `mat` → 走預設 0 分支（無紋理）③身體部件同樣 mat=0，uAlien 區只有 wrinkle/vein 兩層 | ①**物件空間紋理**：新 uniform `uTexOrg`(vec3)+`uTexYaw`(float)，main() 開頭把 vP 旋轉平移回物件框架得 `tp`，所有紋理取樣（底色微變/斑駁/四種材質/uAlien/凹凸 matH）改吃 `tp`；render() 三群組邊界各設一組——環境=[0,0,0]+0（≡世界座標，行為不變）、身體=[pose]+heading、地行獸迴圈每隻=[w.x,w.y,w.z]+w.heading；霧/距離/裂縫餘燼維持世界座標（正確）②**新材質 uMat=6 甲殼**：橫向板節帶 `sin(tp.y*9)`（物件 Y＝身體長軸）＋接縫沉暗＋幾丁質顆粒＋沿身體縱向刮痕＋硬殼亮斑，bAmp=0.32 板節立體；walker 五部件全標 mat:6③**新材質 uMat=5 皮膚**：毛孔顆粒(24頻)＋細皺層(fbm 9頻)＋血色斑塊（偏紅/偏青冷雙向）；uAlien 區再加毛孔壓暗＋屍斑式紅斑沉澱；`drawParts` 預設改「有標籤用標籤、無標籤環境(world)=0、身體部件=5」→ 不用改數十個身體部件字面量；matH/bAmp 補 5、6 分支（原本 `>3.5` 會把新材質誤判成藤蔓）；`?v=` bump human48→49 | ✅ |
| human50 | 「升級看不出成效」（human49 全是微距紋理，預設全景距離下幾乎無感；且無法判斷分頁有沒有吃到新版） | ①高頻細節 `close` 淡出係數 0.045 → 約 22 單位外全淡出，一般觀看距離（dist 7~8）讀不到紋理②打光係數偏低（top 0.70 / fill 0.45 / rim 0.22）整體偏平③天空地平線/雲對比不足、逆世界沒有光柱④HUD 無版本顯示 → 瀏覽器吃到舊快取時完全無察覺（違反「痛恨靜默失敗」） | ①`close` 0.045→0.026＋六材質顏色對比全面拉大（岩 0.62+0.72*broad、樹皮 0.52+0.80、泥土 0.70+0.56、藤蔓 0.66+0.58、皮膚 0.84+0.28、甲殼 0.72+0.48、環境斑駁 0.50+0.92）＋bAmp 各 +0.06~0.10②打光 top 0.70→0.82、fill 0.45→0.50、身體 rim 0.22→0.32③天空地平線拉亮（up [66,20,18]、sea [13,46,88]）、雲 9→14 朵且更亮、閃電間隔 5~13s→3.5~8.5s、`drawRays` 改雙環境（逆世界＝暖紅穿雲光柱 alpha 58、下端落地 floorZ；render 呼叫放開不限 sea）④後製 uBloom 0.85→0.95、uContrast 0.7→0.8、uGrade 0.9→1.0⑤**版本徽章**：index.html inline `BUILD_TAG`＋leviathan.js `LEVI_BUILD`，setup 比對 → HUD 顯示 `v50 ✓`，不符則紅框 `⚠腳本過期`＋console.warn＋evlog（舊快取/Service Worker 一眼可辨）；`?v=` bump human49→50。**驗收配方定案**：拍前 `paused=true` 凍結＋`panUntil` 鎖定＋target 明指 pose＋讀回 eye/camState；深色角色在整張縮圖下易誤判「角色不見」→ 裁切中央放大再看（本次誤判即此） | ✅ |
| | **驗證**：curl 九檔 200；CDP `verify_full.py`＋`reshoot.py`（鏡頭設定後等 2 秒＋**截圖前讀回 eye/camState 確認到位**）——材質 probe：walker 五部件全=6、環境標記全保留；**console 0 真錯誤**（僅已知 `/__evlog` 404×2/次導航）；**FPS 58（逆世界）/62（深海）**；截圖 `up_chitin`（甲殼板節＋幾丁質斑駁＋刮痕）、`up_skin`（人形皮膚毛孔/屍斑紅沉澱/血色不均）、`up_wide49`（全身回歸正常）、`sea_wide49`（深海回歸＋身體皮膚顆粒可見）、`sea_bed49`（海床砂粒＋貝殼亮點＋岩塊斑駁）；另 diag_cam.py 證明 applyCamera 的 eye 1.5s 內與 camState 精確一致（截圖延遲是等待時間不足，非功能 bug） | | | |

### 2026-11-12 — Godot 4 遷移（畫質驗證版）＋ 天空黑屏三重破案

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| godot1 | 「完全不行 所有的光線運染被景那些都不夠精細 可以運用遊戲引擎」→ p5.js 畫質被否決，選定 **Godot 4.7.2**（Metal 4.0 / Forward+ / Apple M5 Pro 實跑驗證） | 網頁版幾何是唯一真相源，不得重做角色 → 採**傾印管線**：headless Chrome CDP 傾印執行中頁面的 `wpos/faces/color/mat` → JSON → Blender 轉 GLB → Godot 匯入 | ①`dump_geom.py`（$T）傾印 up 126 parts/38,365 tris、sea 96 parts/15,223 verts（77+49 部件、mats0-6 全標）②`blender/export_godot.py` → `godot/assets/{up,sea}.glb`（修「同 mat 共用色」bug：材質名 `m{mat}_{r}_{g}_{b}`）③`layout.json` 存相機目標/地面（座標 p5 z-up → Godot y-up 用 `(x, z, −y)`）④Godot 專案：Forward+、MSAA 4x、`main.gd` 動態組場景（GLB 載入＋材質升級 m5 皮膚 clearcoat/rim、m6 甲殼、eyes emission＋SDFGI/SSAO/glow/ACES/體積霧＋主補光＋閃電包絡＋軌道鏡頭）⑤**遷移不破網頁版**：8083 服務全程照跑 | ✅ |
| godot1 | **自訂天空 shader 輸出全黑**（雲/漸層/閃電全看不到；連 `COLOR=vec3(1,0,0)` 極簡版都黑），但內建 ProceduralSkyMaterial 綠天正常、BG_COLOR 綠背景正常 | 三重根因：①**`.gdshader` 不吃 `#` 註解**——GDShader tokenizer 對 `#` 報 `Unknown character #35` 但**載入路徑靜默吞錯**（無任何 console/log 訊息、`load()` 仍回非 null、`Shader.code` 印出確認檔案有讀到）→ shader 無效 → 天空回退預設黑；我檔頭全用 `#` 中文註解 → 全滅②**間歇黑屏＝金屬管線首次編譯沒趕上截圖**（暖機僅15幀）——修完①後同檔仍偶發黑，`sky_px` 像素讀值證實後來 3/3 穩定③中間被「紅色渲染成功/綠色失敗」小樣本巧合誤導（實際是①②疊加），單幀 `SCREEN_UV` 左紅右綠分割測試一圖翻案 | ①**shader 檔一律 `//` 註解＋純 ASCII**（`.gd` 的中文註解沒問題，只有 `.gdshader` 不行）②截圖暖機 15→**90 幀**（~1.5s，等 PSO 首編）③新增兩件除錯儀器：`--probe` 神諭（一次 `Shader.new()` 編譯8個變體、用 `get_shader_uniform_list()` 長度判定誰掛——揪出 `#` 兇手的關鍵）、`sky_px` 像素讀值（每張截圖印天空像素 RGB，不再靠眼睛猜）④破案後移除 `--test=cloud` 關霧分支與 `_dump_tree`（保留 `--probe` 供日後用） | ✅ |
| | **驗證**：`--env=up`／`--env=sea` 三角截圖 **6/6 全過、0 SCRIPT/ERROR**——up `sky_px=(0.675,0.306,0.282)`（暖紅地平線，a2 天頂漸層 0.48 較暗）、sea `sky_px=(0.090,0.455,0.694)`（深藍天＋地平線亮帶）；`render_mode disable_fog` 生效（霧全開天空值不變＝深度/體積霧不染天）；截圖 `godot/shots/{up,sea}_a0~a2.png`；Godot log 檔位置 `~/Library/Application Support/Godot/app_userdata/深海圖靈利維坦 Godot/logs/godot.log`（console 沒印的錯誤去這裡翻） | | | |

### 2026-11-15 — Godot 紋理輪：身體青斑破案＋「地板不見」根因（繞序剔除）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| godot2 | ①程序化紋理掛上後**身體變白＋青綠斑塊**、樹白斑（應是紅膚暗棕樹）②**地板完全平滑無紋理**——使用者訴求「地板不見了要回來」 | ①青斑＝fresnel rim 的法線空間搞錯：世界→視圖誤用 `INV_VIEW_MATRIX`（反方向，應為 `VIEW_MATRIX`）→ dot 兩個不同旋轉系的向量 → fresnel 碎成內部位斑；白＝up 主光誤用近白 (1,0.93,0.85)×2.2，而網頁 ENV_PALETTE up 頂光是**鮭魚紅 (1.0,0.45,0.36)**，蒼白底色(172,150,143)被白光照白②**地板根本沒渲染**：seabed/litter/ridge 是 JSON→Blender 的**開放平面片**，`bmesh.ops.recalc_face_normals` 對開放片繞序方向不保 → 三張地面全**朝下** → 從上方看是背面被 backface culling 剔除 → 看到的「地面」其實是天空 shader 的地底色（暗紅漸層、無紋理、無陰影、無裂縫）——中間被**讀圖工具回錯圖**（連全新路徑都回舊內容）誤導多輪，最後改用像素讀值才定案 | ①`levi_tex.gdshader` 加 `render_mode cull_disabled` ＋ fragment `if (!FRONT_FACING) Nv = -Nv`（背面翻法線，正面物件不受影響）②法線流程統一走 fragment 內建 `NORMAL`（Godot 保證 view space）→ `INV_VIEW_MATRIX` 轉 world 做 bump 框架 → `VIEW_MATRIX` 轉回 view 輸出；fresnel 改用**未擾動**法線（bump 後的 fresnel 會散斑）③up 主光改 `(1.0,0.45,0.36)×1.6`；bump 補回網頁 uBump 係數（皮膚0.55、甲殼0.8）④`orbit_cam.auto_enabled`：截圖模式停自動環繞（暖機90幀不再漂構圖）⑤新增**像素驗證儀器**：`Godot --headless --script px_*.gd` 直接讀 PNG 實際像素（網格掃 G/R/K 標記、綠自發光二分定位地面），不再信任讀取端圖像 | ✅ |
| | **驗證**：up 地面＝seabed 本體（**自發光綠二分**：emissive green 鋪滿 y=450-600 整個地面＝seabed 蓋滿視野 ✓）；最終雙環境像素全過——up sky `(0.518,0.216,0.208)` 紅、up ground `(0.137,0,0)`/`(0.216,0.01,0.004)` 暗紅帶紋理、**殘綠 0 px**、sea sky `(0.090,0.455,0.694)` 藍、sea ground `(0.063,0.329,0.592)` 藍；地面餘燼裂縫呼吸＋mottle 色斑可見、樹皮溝紋、皮膚斑駁血色、青色只剩輪廓 rim；雙環境 **0 SCRIPT/ERROR**（stdout＋log 都掃過）；8083 curl 200；截圖 `godot/shots/{up,sea}_a0~a2.png`（注意：PNG 本體 1600×900 正常，偶發橫向拉伸是讀取端顯示問題） | | | |

### 2026-11-19 — 網頁版音效輪（生物叫聲＋扭塑膠聲，Web Audio 程序合成）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human51 | 「生物的叫聲加上扭塑膠的聲音」→ 專案零音檔、完全靜音 | —（新功能） | ①新增 **`audio.js`**：`SFX` 物件程序合成五種音（嘶吼/咬擊/扭塑擠壓/吞食爆響/進化），零音檔離線可用；`_pop`（帶通白噪噼啪）＋`_creak`（高 Q 頻率階梯＝stick-slip 啾鳴）＋`_groan`（低鳴底層）組成「扭塑膠」②掛 `huntMsg` 事件鏈：`startHunt`→嘶吼、`eatenBy`→咬擊+整段扭聲、吞完→爆響、meals+1→進化扭+吼③HUD 加 🔊 按鈕＋M 鍵靜音（localStorage 持久化）④master 接壓限器防破音 | ✅ |
| | **靜默失敗（本輪抓到的真 bug）**：掛載點寫 `if (window.SFX)` 但 `const SFX` 是詞法綁定**不上 window** → 音效從未被呼叫，API 測試卻全過（測試直接呼叫 `SFX.*` 走的是同一詞法綁定，看不出來） | 測試與生產走不同存取路徑 | `audio.js` 尾部 `window.SFX = SFX` 明確掛載；`SFX.counts` 計數器入正式碼（CDP 直接讀 counts 驗證觸發，不再靠 spy 包函式） | ✅ |
| | **驗證**：CDP 兩套腳本 **19/19 全過**——`audio_verify` 12 項（載入/徽章 v51 ✓/API 六函式/AudioContext running/toggle/F 鍵捕食鏈/huntMsg 流/0 錯誤/無非預期 404）、`swallow_verify` 7 項（`?swallow=1` 全鏈：**counts = roar:2 bite:1 twist:2 swallow:1 evolve:1**、meals=1、console 0 錯誤）；headless 需 `--autoplay-policy=no-user-gesture-required` 才會 running | | | |

### 2026-11-22 — 網頁版材質輪（六材質紋理對比＋環境特效軟邊）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human53 | 「材質包調一下」→ 選「整體質感再升級」。勘察七特寫（$T/mat_survey.mjs）發現五弱點：①岩面近看＝軟雲狀（`?fx=0` A/B 證明是紋理本身、不是後製）②海床有生硬多邊形亮片③光柱左右硬邊像塑膠布④walker 眼睛＝生硬黃方塊、青 rim 整圈包住像鋁箔⑤岩/泥土/藤蔓對比不足 | ①岩色只有 `fbm3(0.75)` 低頻雲＋對比 0.62+0.72、無中頻角狀層，grit 幅度僅 ±7%；貼到 6 單位內時大尺度雲狀佔滿畫面＝「軟糊」元凶②`drawCaustics` TRIANGLE_FAN 整片單一 alpha（fill 只呼叫一次、每個頂點同值）③`drawRays` QUADS 只有垂直漸層，左右邊緣全 alpha 硬切④`drawEyes` 是 fill 後畫兩個 TRIANGLES 硬方塊；walker uRim 0.6 整圈高亮⑤六材質對比係數保守 | ①岩：中頻 `ridge3(1.7)` 角狀稜面＋裂縫閾值 0.72~0.97→0.64~0.94、強度 0.68→0.74＋`rough=fbm3(7.5)` 中高頻碎屑＋ grit 幅度 0.14→0.30×closeH＋**極近 LOD**（`macro=1-dist*0.16`：6 單位內壓低 broad 雲狀權重 0.82→0.37，平均亮度恆 0.96、遠景零變動）②caustics 改每頂點 alpha（中心 a → 邊 0 徑向漸層）③rays 改 7 欄 TRIANGLE_STRIP＋`pow(1−|u|,1.35)` 水平軟邊，峰值 sea 46→80／up 58→95、底 4×f④eyes 改 TRIANGLE_FAN 柔邊光點（中心 alpha 235 → 邊 0、半徑 0.08→0.13）；walker uRim 0.6→0.45⑤樹皮溝紋 0.50+0.86／細紋 0.84+0.30、泥土團粒 0.66+0.64／砂 0.88+0.26、藤蔓斑 0.58+0.72＋沿管纖維紋＋pores 0.20、甲殼 plate 整體明暗＋seam 0.58→0.64；bAmp 岩 0.32→0.40／泥 0.26→0.32／藤 0.24→0.30；`LEVI_BUILD`+`BUILD_TAG`→human53 | ✅ |
| | **靜默失敗（本輪抓到）**：重跑勘察截圖徽章停在 **v52**——舊 `/tmp/cdp_mat` Chrome profile 快取餵舊 index.html，首批「human53 截圖」其實拍的是 human52 程式；修法後首批 walker 舊黃方塊＝快取假象 | 持久化 headless profile 會快取 HTML/JS | 勘察與 A/B 腳本全改 `--user-data-dir=/tmp/…_${Date.now()}`（每次全新 profile）＋導航帶 `?cb=53`；驗證時先看徽章 v53 ✓ 才看圖 | ✅ |
| | **驗證**：mat_survey 七特寫 0 JS 錯誤、徽章 v53 ✓——岩面 dist 8/15 脆裂紋理＋暗裂縫網、dist 4.5 極近為鏡頭貼岩面掠射角的邊緣情況（後製 A/B：fx=0 更糊 → 後製反而在修補）；海床多邊形亮片消失、光柱柔暈、walker 眼柔光＋rim 壓低、樹皮縱紋/藤蔓纖維/甲殼板節到位；`fps.mjs` **60.5／0 錯誤**、`audio_verify` **12/12**（音效零回歸） | | | |

### 2026-11-26 — 網頁版拓樸／陰影／餘燼 gating 三修（walker 面片＋接觸陰影圓環＋樹石染裂縫）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human54 | 三弱點：①walker 甲殼近看「碎紙團面片感」（低模棱面亂反光）②海床接觸陰影出現**同心圓硬環**（靶心狀）③樹幹被餘燼裂縫染出「燃燒環」、巨石滿身橙脈（地面才該有的餘燼爬到樹石上） | ①**quad 面片錯字**：`walker.js` 三處（lathe 主體 53 行、腿 151 行、管 177 行）寫 `A[k], A[k2], B[k2], A[k], A[k2], B[k]`——第四頂點重複 `A[k]`＝退化三角＋繞序錯，法線亂掉才會棱面亂反光；`leviathan.js` tube() 三處本來就寫對 `A[k], B[k2], B[k]` ②`drawContactShadows` 四圈**同 alpha 疊加**、最外圈硬切 `a×0.15` → 同心圓硬邊 ③`uCrack`（餘燼裂縫）是**全域 uniform**，樹/巨石等 `mat≠3` 部件照吃到裂縫紋理 | ①walker.js 三處面片全改 `A[k], B[k2], B[k]`（與 leviathan.js tube 一致）②`drawContactShadows` 改**單圈徑向漸層**（中心 a → 邊 0，每頂點 alpha 連續衰減，無硬切）③render 端設 `_gCrack = env==="up" ? 1 : 0`，`drawParts` 只給 `part.mat===3`（seabed/litter 地面）→ 樹/巨石/身體不再吃裂縫、**地面餘燼保留**；`LEVI_BUILD`＋`BUILD_TAG`→human54 | ✅ |
| | **靜默失敗（本輪抓到）**：勘察三張「sea」截圖拍到的是 **up 環境**（檔案名 sea、內容 red 逆世界）冒充驗收——固定埠 **9344 被殘留 Chrome 搶走**（舊 run `Browser.close` 未 settle 的已知問題），新 run `target()` 連到舊頁面（其最後狀態＝up 迭代），環境切換根本沒發生 | 固定除錯埠＋殘留 Chrome＋連錯頁面不報錯 | 勘察腳本改**隨機埠** `9400+Date.now()%400` ＋**環境斷言**（導航後讀 `location.search` 與 `levi.env`，`≠ env` 就 throw `ENV MISMATCH` 大聲炸，絕不拍錯環境的圖）＋跑前 `pkill -f "user-data-dir=/tmp/cdp_"` 清殘留 | ✅ |
| | **驗證**：乾淨一輪 mat_survey——環境斷言通過 `at: ["?env=sea&cb=54","sea"]`／`["?env=up&cb=54","up"]`、**0 JS 錯誤**、徽章 v54 ✓；海床硬圓環消失（只剩軟漸層陰影＋caustics 軟光斑）、樹幹燃燒環／巨石橙脈消失（地面餘燼仍在）、walker 甲殼平滑無紙團面片；`fps.mjs` **60.2／0 錯誤**、`audio_verify` **12/12**（音效零回歸） | | | |

### 2026-12-01 — 網頁版「整體環境玻璃感」輪（human60）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human60 | 「整體環境也加上玻璃感」（生物上輪已是玻璃質感，環境仍偏霧面） | human58 只給環境 `uSpec 0.16 / uShine 20` 的濕玻璃微光，沒有鏡面反射、清漆亮點與邊緣透光 → 岩石/紅土/海床近看仍是粗糙霧面，跟玻璃生物不同調 | shader 新增 `uGlass`（環境群組=1、生物/地行獸=0，六色特徵完全不吃）；玻璃釉層＝①**天空漸層鏡面**：反彈向量取 `R.z` 混「地平線亮帶↔天頂暗色」（逆世界暖橘 `(0.92,0.48,0.26)`／深海冷青 `(0.30,0.55,0.90)`，`warmK` 自動分離）＋4.5% 基礎反射（任何角度都微微映天）②清漆級雙光源亮點 `pow(NH,130)/(80)` 冷白玻璃光③玻璃邊緣透光 `pow(fres,1.3)`④低角度太陽長條反光 `pow(NH_sun,60)`（乘 `warmK`，深海不啟用）；材質權重：岩 1.00／藤蔓 0.92／樹皮 0.84／泥土 0.70（濕釉保留粗糙感）。玻璃區塊只在 `uMode<0.5` 有機皮層內 → glow 模式不受影響 | ✅ |
| | **驗證**：`fps` **60.4／0 錯誤**；`perf_probe` dpr2 **avg 16.66 / p90 17.20 / p99 18.10 / max 24.00 / 0 幀 >25ms**（玻璃 shader 未吃掉效能餘裕）；`mut_verify` **22/22**（六色特徵、吞食、黃疾走全過）、`audio_verify` **12/12**（音效零回歸）；`cmp_pair` up/sea 前後視＋`shade=glow`／`wire=1` 冒煙全部 0 錯誤；`mat_survey` 近景特寫（海岩/海床/枯樹/紅土礫）確認玻璃釉層到位：岩石邊稜白亮清漆、地面濕玻璃反光、枯樹上釉。截圖 `/tmp/h60c_up_front.png`、`/tmp/h60c_up_back.png`、`/tmp/h60c_sea_front.png`、`/tmp/mat_sea_rock.png`、`/tmp/mat_up_tree.png`、`/tmp/mat_sea_bed.png` | | | |

### 2026-12-02 — 網頁版「3A 生存遊戲寫實」輪（human61）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human61 | 「把網頁版利維坦升級到 3A 生存遊戲寫實」：只升光照/材質/陰影/環境細節/後製/氛圍，**不改場景布局、物件位置、遊戲機制、角色設計** | ①場景只有顏色 framebuffer、沒有 depth → 無法做 SSAO/DOF；岩石/生物與地面接觸處只靠假暗斑，遠景沒有鏡頭景深 ②海床 27×27 折線粗、地表只有 40 litter/36 pebbles，近景空 ③主光 `Lsun` 與天空暖光方位不一致、沒有太陽盤 ④沒有投影長影/高度霧，遠景只剩距離霧 | **後製**：framebuffer 改 `antialias:false`＋`depthFormat:FLOAT`（MSAA 會讓 depth texture 無效）；`post.js` 新增 depth-aware SSAO（8 taps，鄰近 depth 重建法線）＋DOF（6 taps，對焦 `levi.camDist`）、Bloom 32→24 taps、ACES/分級/暗角/顆粒/Dither；`?fx=0` 關 AO/DOF、`?depthdbg=1/2` 除錯。**環境**：海床 27→64（8,192 三角面）；`uMat` 7/8/9＝草/落葉/貝殼；`buildGroundCover()` 合併乾草/海草/枯枝/落葉/三色碎石/貝殼（`noWire`、不加 obstacle、不影響碰撞/吞食/角色位置）；`setEnv` 支援 sea-only 部件；高度霧只給環境 `uGlass=1`。**光照**：`SUN_DIR=(0.78,-0.42,0.26)` 與 shader `Lsun`／天空太陽盤／長影／玻璃反光同步；天空加太陽盤＋大氣暈；逆世界低角度長投影陰影（5 段柔邊 blob，上限 16 單位）；透明粒子/特效 `depthMask(false)` 不污染 SSAO/DOF。**材質**：草縱向纖維/根部暗梢亮、落葉葉脈/腐斑、貝殼放射肋；玻璃權重草 0.28/落葉 0.40/貝殼 0.72 | ✅ |
| | **驗證**：`perf_probe` dpr2 up **avg 16.66 / p90 17.60 / p99 19.70 / max 21.40 / 0 幀 >25ms**、sea **p99 18.20 / max 19.20**；`mut_verify` **22/22**（六色特徵/吞食/黃疾走；截圖 `/tmp/mut_*`）；`audio_verify` **14/14**（重建版，含原 12 項＋版本同步/404；API/counts/F 鍵/吞食鏈/M 鍵）、`audio_render_check` **15/15**（五音峰值/RMS/ZCR 正常）；`cmp_pair` up/sea/`shade=glow`/`shade=wire` 全 0 錯誤；太陽盤固定鏡頭 `/tmp/h61_sun1.png`、`/tmp/h61_sun2.png` 可見且與主光同向；最終截圖 `/tmp/h61_final_up_front.png`、`h61_final_sea_front.png`、`h61_final_glow_front.png`、`h61_final_wire_front.png`。wire 模式是全場景線框、human60 基準 dpr1 即 8 FPS（本輪 7 FPS 同級，非遊戲模式）；normal 60 FPS、0 JS/shader 錯誤 | | | |

### 2026-12-03 — 網頁版「場景精緻寫實」輪（human62）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human62 | 「場景能不能再精實一點」→ 確認要**更精緻寫實**；只升材質/光影/大氣/接地感，不改布局、物件位置、碰撞、吞食、機制、角色設計 | ①岩石白雲母閃點＋高頻凹凸在 2x DPR 下像積雪/白噪，海岩又像鈣質斑點②逆世界地面 `uCrack` 裂縫太密太亮，像滿地發光血管③骨骸沿用 mat 0＋高玻璃權重，被暖紅光染成紅亮塑膠管④光柱是固定灰帶、遠山是死黑剪影、天空只有單一漸層⑤長觸手梢離地卻沒有接地暗斑，玻璃生物像飄著 | **材質**：新增 `uMat=10` 骨骸（鈣質細孔＋縱向骨紋＋土漬/骨黃，`uGlassK=0.30`）；新增 `uGlassK` 每部件玻璃權重（枯枝 0.25、草/落葉 0.45、貝殼 0.65、碎石 0.50）；岩石 gK 1.00→0.72、樹皮 0.84→0.68、骨骸 0.26、清漆亮點 0.75→0.38；環境 `uBump 1.0→0.88`、`uSpec 0.16→0.12`、岩 bAmp 0.40→0.34；岩石白閃點 0.15→0.022、grit 0.30→0.18，加沉積層理＋低對比礦脈；骨骸色不再被紅光主導。**地面**：乾裂泥板暗線＋逆世界表層乾灰、風成波痕；`uCrack` 頻率 1.55→1.15、門檻 0.93→0.955、亮度 0.34→0.16（只留少量餘燼）。**大氣/光**：光柱 alpha 95→58（深海 80→48）＋慢呼吸 flicker＋暖色收斂；地平霾 up [44,18,16]、sea [12,28,50]；高空薄雲 8 朵＋低空塵帶＋深海表面微光；`drawContactShadows` 加 16 條觸手梢接地暗斑（只畫 3 單位內）。**後製/玻璃**：AO 0.62→0.58、DOF 0.50→0.46、Bloom 0.95→0.86、Grain 0.50→0.36、Sharp 0.45→0.50；生物 `uBump 0.32→0.28`、`uSpec 0.95→0.84`、`uShine 60→52`（玻璃亮點更整片、少碎鑽粉塵）。生物 `uGlass=0` 不變 → 六色特徵完全不受環境玻璃影響 | ✅ |
| | **驗證**：`mut_verify` **22/22**（六色特徵/吞食/黃疾走；徽章 v62 ✓、截圖 `/tmp/mut_*`）；`ycount` 六色前視像素峰值：紅 64219（其他狀態 593~699）／綠 30542（832~1912）／黃 10207（161~3266）／紫 4438（415~959）→ 環境與後製沒有蓋掉特徵色；`audio_verify` **14/14**（本輪零音檔、零新音效，故不重跑 audio_render_check；API/counts/F 鍵/吞食鏈/M 鍵/版本同步/0 404 全過）；`perf_probe` dpr2 up **avg 16.67 / p90 17.30 / p99 18.70 / max 22.10 / 0 幀 >25ms**、sea **avg 16.66 / p90 16.90 / p99 18.60 / max 19.30 / 0 幀 >25ms**；`cmp_pair` up/sea/`shade=glow`/`shade=wire` 全 0 錯誤；最終截圖 `/tmp/h62_final_up_front.png`、`h62_final_sea_front.png`、`h62_final_glow_front.png`、`h62_final_wire_front.png`；`node --check leviathan.js`、`sketch.js` 過；HUD 60 FPS、0 JS/shader 錯誤；線上 commit `927c766` 部署後 `online62.mjs` **ALL PASS**（v62 ✓、LEVI_BUILD 同步、骨骸 10/0.30、uGlassK、霾色、8 朵高空雲、0 JS/404） | | | |

### 2026-12-03 — 網頁版「真實閃電＋自然樹木」輪（human63）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human63 | 「閃電特效太假 然後數目用的真實點 勿要下寬上窄」（「數目」＝樹木）；只改環境視覺，不動布局/物件位置/碰撞/吞食/機制/角色設計 | ①舊閃電是 **單一折線＋固定 strokeWidth 的紅霓虹**：隨機亂折、只有 1~2 條分叉、0.5 秒殘影，透視讓近端（下方）較粗＝下寬上窄，且常劈在鏡頭背後看不到②樹木樹幹收斂 60%＋根張 2.4×，只有 5 條枝、沒有領枝/細枝，遠看像下寬上窄的枯胡蘿蔔 | **閃電**：新增 `jagPath()` 5 層中點位移（主通道 32 段）＋4~6 條分叉與子分叉；藍白四層 ribbon（外暈/內暈/白熱核心），寬度乘 `距離/camDist` 抵銷透視、主通道上粗下細 `w0=1.00→w1=0.62`；壽命 0.20 秒＋隨 `fl` 淡出；預設劈在鏡頭前方 ±31° 視野內，地面加冷白打擊光；`?bolt=x,y` 除錯保留。**樹木**：`blender/build_env.py` 樹幹收斂 60%→34%、根張 2.4→0.90（指數 1.8）、波瓣 0.40→0.26；上段加 2~3 條粗領枝、近樹 7／遠樹 4 條枝、每枝再加 1~2 條細枝；重新執行 Blender 產生 `data/env.js`＋`models/env.obj`（樹木位置/障礙半徑/風擺仍由 `leviathan.js` 決定，完全沒動） | ✅ |
| | **驗證**：`node --check` 全過；`mut_verify` **22/22**（徽章 v63 ✓、六色 zero、吞食鏈、黃疾走 2.47→4.45）；`audio_verify` **14/14**（零音檔、零新增音效，故不跑 audio_render_check）；`ycount` 前視峰值：紅 **63,690**／青（翼面）**31,142**／綠 **29,509**／黃 **9,984**／紫 **3,904**／🔷青 **12,037**，六色皆未被新環境蓋掉；`perf_probe` dpr2 up **avg 16.66 / p99 17.80 / max 19.00 / 0 幀 >25ms**、sea **avg 16.67 / p99 18.00 / max 19.70 / 0 幀 >25ms**；`cmp_pair` up/sea/glow/wire **全 0 錯誤**（v63 ✓）；閃電實測 **11 條線**、`w0=1 / w1=0.62 / life=0.136 / strike=true`；樹木幾何 **6 變體（4 near＋2 far）**、上段/下段半徑比 **[1.50, 0.97, 1.26, 1.39, 1.39, 2.03]**＝全部沒有下寬上窄；截圖 `/tmp/h63_p_up_front.png`、`h63_p_up_back.png`、`h63_p_sea_front.png`、`h63_p_glow_front.png`、`h63_p_wire_front.png`、`/tmp/h63_bolt_view3.png`、`/tmp/h63_bolt_near1.png`；線上 commit `b4eba2c` 部署後 `online63.mjs` **ALL PASS**（v63 ✓、LEVI_BUILD 同步、實際觸發分叉閃電、樹冠比例、0 JS/404） | | | |

### 2026-12-10 — 網頁版「紫背觸手改貼蝠鱝背脊」輪（human66）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human66 | 「然後被觸手增生長在一個很奇怪的地方」→ 紫·背觸手在預設視角像從頸部／頭頂／嘴邊長出一團粉色冠毛；低等級甚至只剩一顆光點 | 背觸手沿用人形軀幹的垂直脊柱 root（x±0.1、y=-0.08、z=1.38→0.18）；但 `MUT_EVOLVE` 鎖 0、現在是抽象蝠鱝（軀幹 x±2.44、y -4..2.3、背表面 z≈0.31~0.40）。舊 root z=1.38 在蝠鱝背上方，整排觸手從背中央／頸根往下拱，才會看起來長在頭頸；且低 lv 只顯示最靠頭的前幾排，最容易被誤讀成嘴邊／頭頂增生 | **背脊重錨**：`buildBackTents()` root 改 `y=0..-2.82`（頭後→尾前 7 排）、`z=0.365-|y|*0.018`（貼背表面 0.375→0.314）、`x=±0.10~0.13`；**反序建**（尾端先），低 lv 先長尾端 row4~6，lv4 才補滿 14 條。**形狀**：idle 由「中段拱回背」改成單調往後上方長（rise=f^0.8、tip 最高）、前排低後排高（hv=0.60+0.09row）、前排外張後排收窄（xv=0.90-0.05row）、每條 d.ph 高度／外張差＋末梢微勾；SIDES 6→8 更平滑。**顏色／光**：紫膚色改 150+35pk／120-50pk／180+60pk（偏紫不偏粉），尖端紫光改 140／65+50pk／245、alpha 55+45pk、core 0.30（減少白爆）。**捕食路徑**：K 途經點改「背脊抬起→繞體側上方→獵物」，不再往體內鑽。版本同步 human66 / v66 ✓ / 五個 `?v=human66` | ✅ |
| | **驗證**：`node --check leviathan.js`；`verify66_local.mjs` **ALL PASS**——版本／五 script／badge v66、camDefaults、post uniforms／日蝕／背光暈、HUD IDs、人形鎖、六色全 4 與像素辨識（紫 125,096）、**背觸手 14 條 root y -2.82..0.035／z 0.314..0.375／\|x\|≤0.13、lv1 shown=6 rows=4,5,6、tip z↑y↓、紫 lv1 預設視角紫色像素 268,707（門檻 >150，含翼面藍紫底噪）**、黃 gSpeed 2.47→4.25、`?swallow=1` meals=1／升級／音效 counts、音效零檔案、sea／post=0、0 JS/404。**dpr2**：`perf66.mjs` 3200×1800 3 秒 180 幀＝**60fps / 16.67ms / 0 errors**。**截圖**：`/tmp/h66m_p1.png`（lv1 尾端兩條）、`/tmp/h66m_p4.png`（lv4 背脊整排）、`/tmp/h66m_p4_side.png`（側面背脊 row 清楚）、`/tmp/h66m_swallow.png`；另 `h66l_p1/p2/p4` 為反序前對照。**線上**：commit `a7fde82` 推送後 GitHub Pages 已上 v66，`online66.mjs` **ONLINE human66: ALL PASS**——badge v66 ✓、LEVI_BUILD 與 BUILD_TAG 同步、五個 `?v=human66`、背觸手 14 條根部 y -2.82..0.035／z 0.314..0.375／\|x\|≤0.13、lv1 先尾端 row 4,5,6、idle 往後上方長、紫 lv1 有可辨識像素、零檔案音效 ctx=running、0 JS/console/非預期 404 | | | |

### 2026-12-13 — 叫聲改版＋全量更新（human68）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human68 | 「修改其叫聲」＋「全部再更新一次」→ 舊叫聲是單一主音＋五度泛音、固定 720Hz 低通，音高單調下降、共鳴位置不動，聽起來像平直的合成器下滑音，缺少活物的喉腔／呼吸層次 | 舊 `roar()` 只有三角波主音（96→58 或狩獵 170→60）＋一支五度 sine＋極輕空氣；低通固定 720Hz、顫音固定 4.2Hz／6 cents，沒有隨音高移動的共振峰、雙聲厚度與空間移動 → 叫聲無「母音」變化 | **深淵呼喚**：①主音改自訂諧波波（基頻＋2~5 次，暖而不刺）＋一支 +7 cents 微去諧 sine → 雙聲厚度；②音高輪廓改 `0.88×f0 → 1.12×f0 → f1`（先升起再下沉），狩獵時 150→190→60Hz；③音量改成雙段 swell（0.10／0.30／0.46／0.64）＋長尾；④兩組共振峰掃頻（300→760→360Hz、880→1420→720Hz，Q 2.1／2.9）做出喉腔母音；⑤顫音延遲進場 0→7→3 cents；⑥新增 0.5× 次低音（140Hz 低通）＋收斂後的低量氣息墊；⑦立體聲緩移 −0.28→+0.28→−0.04。保留無失真、不爆裂、零音檔；`roar` 介面與狩獵參數不變。版本同步 human68 / v68 ✓ / 五個 `?v=human68` | ✅ |
| | **驗證**：`node --check audio.js`；實際以 ScriptProcessor 從 `SFX.comp` 擷取狩獵叫聲 WAV（48kHz）→ `dur 1.707s`、`peak 0.4335`、`RMS 0.0817`、`nonzero 75.4%`、`roar count 1`、0 錯誤；頻譜圖 `h68_roar_spec_log.png` 可見 150→190→60Hz 諧波弧線、兩條共振峰帶與殘響尾，波形 `h68_roar_wave.png` 為雙段 swell＋長尾；區域回歸 `verify68_local.mjs` **LOCAL human68: ALL PASS**（含即時叫聲波形 `peak 0.433／RMS 0.087`、六色、吞食、背觸手、**石頭繞行 minD 8.71／clear 1.37／9.3 秒／push 0**、60 秒漫遊 0 接觸、音效零檔案、sea／post=0、0 JS/404）。**dpr2**：`perf68.mjs` 3200×1800 **59.6fps / 16.77ms / 0 errors**。**截圖**：`/tmp/h68_final_hud.png`（badge v68 ✓）。**線上**：commit `291c917` 已推；`online68.mjs` **ONLINE human68: ALL PASS**（叫聲波形 `peak 0.432／RMS 0.087`、岩石繞行 `minD 8.71／9.3 秒／push 0`、60 秒漫遊 0 接觸、零音檔、0 JS/404） | | | |

### 2026-12-17 — 網頁版「六色自動演化＋繞石遲滯」輪（human70）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human70 | 「持續更新 然後開發自動演化系統」→ 一般觀看仍要手動按 F 才會吃色升級；希望系統自己挑目前最缺的顏色、追擊、吞食、進化，同時完整保留既有六色／岩石／零音檔音效流程 | —（新功能；沿用既有 `startHunt` → `GroundWalker` 吞食 → `muts[hue]++` 流程，不另造假獵物或假升級） | ①`leviathan.js` 新增 `autoEvo` 狀態（`enabled/delay/nextIn/state/target/targetWalker/lastHue/cycles/maxLv:5`）＋`autoEvoComplete/autoEvoStage/autoEvoLabel/setAutoEvo/pickAutoTarget/autoEvoStep`：挑「目前等級最低」的活獵物，同級比距離，上一隻吃過的顏色加 120 分懲罰讓六色均衡；六色全 Lv5（30/30）停「完全體」，深海進「深海休眠」，無獵物時等待；關閉只中止自動追擊、不動手動 F；R 重置保留六色等級並重新觀察②`startHunt(walkers, opts={})` 支援 `opts.auto/target/hue`，手動 F 仍選最近；自動嘶吼較輕、提示 `🧬 自動演化：鎖定…`③`sketch.js` 一般模式預設開啟（觀察 6 秒），`dbg/roamsec/hunt/swallow/mut/meals` 預設關閉，`?auto=1/0` 強制開關、`?autodelay=N` 調整觀察期；HUD 加「自動」按鈕／`stat-evo`／E 鍵並同步階段、`aria-pressed`④`walker.js` 吞食訊息加「🧬 自動演化 ·」前綴並回饋 `lastHue`⑤`index.html`、`style.css`、`README.md` 同步；版本 `human70`、五個 `?v=human70`、`LEVI_BUILD="human70"`，人形仍鎖 0 | ✅ |
| | **繞石細修（同輪 60 秒審計）**：人形69 60 秒實際幀審計在 `t≈40s` 的枯樹 `(-26.7,-9.4,r=2.2)` 旁出現停滯 → 左右候選分數接近時仍會換邊，且貼石硬推會抵銷前進 | ①避障候選只有上一幀轉角遲滯，沒有「已選繞行側」承諾②滑行切線依每幀 `avoidW/heading` 重挑，可能左右翻③只有位移掉到 <55% 才補滑行，太晚介入 | ①新增 `_avoidSide`：選定左/右後同側候選 `+0.65`、對側 `−0.65`，通過障礙才清零②新增 `_slideT`：貼障礙時沿用上一幀切線方向，首次接觸才依 heading 決定③位移掉到 <85% 即沿切線補到 95% 期望位移，再迭代推開重疊與邊界夾回；`resetPose`／無近障礙時清空。正常巡游路徑不觸發 | ✅ |
| | **驗證（local）**：`node --check` 全過；`verify70_local.mjs` **LOCAL human70: ALL PASS**（版本／五 script／badge、六色特徵全 4 與像素、紫背觸手 14 條貼蝠鱝背脊、真實岩石繞行、實際幀運動、自動演化、零音檔音效、深海／`post=0` fallback、0 JS/非預期 404）；`probe_auto70.mjs` **AUTO70 PROBE: ALL PASS**；`probe_auto_multi70.mjs` **AUTO70 MULTI: ALL PASS**（預設模式自動開局、12 次自動吞食 43.4 秒、`muts=2,2,2,2,2,2` 六色各 Lv2、13 輪追擊、HUD/按鈕同步、E 鍵 `true→false→true`）。**60 秒實際幀**：3596 幀、速度 min **2.083**／p5 2.151、heading 翻轉 **0**、`slowFrames=0`、`stepStalls=0`、minGap **0.608**。**真實岩石**：719 幀、minD **8.67**／clear **1.33**／passT **9.75s**、`pushFrames=0`、`slowFrames=0`。**手動狩獵**：1 餐、59.8fps、`slowFrames=0`、>100ms 停頓 **0**、minGap 0.162。**dpr2**：`perf70.mjs` 3200×1800 **59.6fps / 16.77ms / 0 errors** | | |
| | **驗證（online，commit `0cf2c15`）**：GitHub Pages 已更新 human70（badge v70 ✓、`LEVI_BUILD`/`BUILD_TAG` 同步、五 script `?v=human70`）；`online70.mjs` **ONLINE human70: ALL PASS**——一般模式預設開啟自動演化（觀察 6s、未提前獵食）、`dbg` 預設關閉（按鈕/HUD 同步）、`?auto=1&autodelay=0` 立刻自動追擊並實際吞食升級（HUD 階段/六色同步，此輪吃掉 🟢 綠色→`muts 0,0,1,0,0,0`）、E 鍵開關、正面岩石 clear **1.35**／passT **9.65s**／push **0**、60 秒 fixed-dt 漫遊 minGap **0.15**／contact **0**、7 秒實際幀 417 幀／flips **0**／stalls **0**、零檔案音效 `ctx=running`、叫聲 peak **0.432**／RMS **0.087**、0 JS/非預期 404 | | | |

### 2026-12-22 — 網頁版「深淵同化」整體進化表現重做輪（human71）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human71 | 「我覺得那個演化好太幼稚了 幫我改成一個厲害一點的」→ 要求整體進化表現（生物外觀、同化特效、右下角面板）更成熟、有壓迫感 | human70 面板以遊戲感彩色點點與大字階段名呈現；同化特效只有基本波紋，沒有器官組織增生／掃描同化的生物機械質感 | ①`index.html`／`style.css`／`sketch.js`：右下角 `#evo-panel` 改深色「檢體帳頁」——骨白細線、單一餘燼指示、六個線稿 SVG 器官圖示、6×5 同化量尺（30 道蝕刻）、每列五道單色刻痕、羅馬數字；只有目前鎖定／手動追擊的器官列與量尺組吃該性狀柔和 accent；`--accent` 全面改空格分隔 RGB（預設 `217 154 108`、翼膜 `92 138 170`），JS inline style 用 `d.accent.join(" ")`；`#evo-stage` 保留 DOM 但 `visibility:hidden`＋`clip-path`，不再顯示大字階段名；響應式 304px → ≤1080px 262px、≤860px 或高度 ≤560px 隱藏。②`leviathan.js`：新增 `orgVis` 視覺平滑（吞食後約 1 秒漸進長成、差 >1.35 snap，玩法仍讀 `muts`）；多頻道掃描同化 shader（主波帶、前導回聲、細胞格、縱向筋膜、白熱細線、wake 回染、ignition 輪廓閃）；`drawAssimFx`／`drawFeatGlow`／`drawFury`／`drawSenseFx` 加入軀幹水平光環、普通 3／完全體 5 道地面震波與回聲、48／72 刻痕旋轉刻盤與掃描臂；器官專屬增幅（甲殼 `+0.24`、翼膜 `+0.18`、代謝 `+0.20`、聲納 `+0.18`，僅 shader 視覺係數）；背部聲納刻度盤、代謝體側熱槽；不使用霓虹彩虹。③簡報 `presentation/` 全面同步：11 頁新截圖（`hero_default`／`profile`／`anatomy`／`traits_lv2`／`sea_world`／`up_world`／`walker`／`head`／`ui_default`／`ui_panel`／`assimilation`）、第 5 頁新檢體帳頁 mockup、第 7 頁新稽核與同化波縮圖、第 10 頁新 QA／效能、第 11 頁 live 30/30 同化波＋面板放大；PDF/PPTX 重建並更新 metadata 為 human71；`README.md`、`presentation/README.md` 同步。玩法、六器官 key、Ⅰ–Ⅴ 等級、觀察 6s／冷卻 10s／同色 +120／30-30 停止與 `?mut=` URL 相容性不變；版本維持 `human71`／`v71 ✓`／`?v=human71` | ✅ |
| | **驗證（local）**：`verify71_local.mjs` **20/20**、零 console 錯誤（新增 **panel focus**：休眠 focus null；鎖定翼膜時僅目標列與量尺 group 1 吃 accent `92 138 170`、其餘列 pips `rgba(232, 221, 202, 0.86)`；新增 **orgVis 視覺平滑不改玩法**：`muts[0]=1; orgVis[0]=0` 後 180ms vis≈0.623、1.78s 後 vis=1、`muts` 全程保持 1；既有版本／徽章／快取、自主觀察、6 器官／6 圖示／6 量尺／30 ticks／羅馬／無 emoji、`#evo-stage` 隱藏、E/F、sea 潛伏、reset、`?mut` clamp、responsive 262px、完成只觸發一次全數通過）。**同化波壓力測**（headless Chrome）：1600×900 dpr2 畫布 3200×1800、ssDensity 2，閒置／普通同化／完全體／反覆真實波 59.99／59.98／59.98／59.86 FPS；1920×1080 dpr1 畫布 1920×1080，59.98／60.09／59.98／59.93 FPS；console errors `[]`。**自主同化稽核（新跑）**：零起始 125 秒 → 9 餐、`muts=[1,1,2,1,2,2]`、總分 9、階段同化、10 迴圈、回收 0、違規 0、平均 60.0／最高 60.1 FPS；完全體 28/30（`red:4,blue:4,green:5,yellow:5,purple:5,cyan:5`）→ 2 餐、14.5 秒到 30/30、公告一次；另 `purple:4,cyan:4` 起始長時間稽核 5 餐／3 次回收／62.7 秒完成。**舊回歸**：48 秒零起始 4 餐、75 秒完成 4 餐全 5；繞障探針 18 障礙、9,900 步、穿透 0、慢幀 0、minGap 0.15。**簡報**：11 頁 16:9 重新 render，PDF 11 頁 960×540pt、PPTX 11 頁＋11 份 notes＋notesMasterIdLst 已插入，版面 overflow 檢查 0 溢出、notes 全部隱藏。 | | | |
| | **驗證（online）**：commit `f9c3d99` 已推至 `main`，GitHub Pages 服務 human71（`https://kimihsu58.github.io/post-future-creature/`）。線上 smoke test（headless Chrome，`/tmp/online71.log`）：徽章「v71 ✓」、`BUILD_TAG`／`LEVI_BUILD` human71、五個 script 與 CSS 皆 `?v=human71`；一般模式預設自主同化觀察 6 秒；新檢體帳頁 304px／6 線稿圖示／6×5 刻痕與量尺／總分 00、`#evo-stage` hidden、HUD／面板無 emoji；鎖定翼膜時僅目標列與量尺組吃 accent `92 138 170`、其餘 5 列骨白 `rgba(232, 221, 202, 0.86)`；28/30 起始 2 餐、14.2 秒完成完全體、30/30 六列 Ⅴ、30 道量尺全亮、`completeAnnounced=true`、3.8 秒 hue=-1 同化波；無 console error／非預期 404。線上簡報 11 頁、12 張圖全載入、notes 全隱藏；`index.html`、`presentation/index.html`、PDF（17,370,987 B）、PPTX（17,971,794 B）、`assimilation.jpg`、`ui_panel.jpg`、`hero_default.jpg` 皆 200 且 SHA-256 與本地一致。 | | | |

### 2026-12-23 — human71b 音訊預熱與載入監看熱修

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human71b | 使用者回報「看不到生物」與「感覺角色有點卡卡」 | **卡頓（已實測）**：120Hz ProMotion headed Chrome（1512×982 dpr2）第一次自主狩獵（約 6.4 秒）出現 78–79ms 長幀；human70 也有 79ms、human71 draw JS 8.68ms vs human70 8.62ms，非新視覺回歸。拆解 `SFX.ensure()` 首次 65.1ms，其中 `new AudioContext()` 同步建立 60.1ms（noise buffer 0.7ms、節點 <0.2ms）；`SFX.roar()` 在狩獵 draw 內首次建立 AudioContext。**看不到生物**：本地／`file://`／線上桌面與 390×844 手機模擬重測皆可見生物，無法重現持續空白；曾遇一次 GitHub Pages 載入 transient（HTML 到手、腳本未執行、badge `--`），重測即恢復。 | ①`audio.js`：新增 `userActive`／`audioFailed`／`prewarm()`／`gate()`；`ensure()` 首次建立包 try/catch，AudioContext 不可用或建立失敗即安全降級（不阻斷 setup）；`gate()` 僅在 context `state==="running"` 且未靜音才排音，避免 suspended 時排入延遲補播；`unlock()` 首次 pointer/key 設 `userActive=true` 並 resume；五個音效改用 `gate()`。②`sketch.js`：`setup()` 先 `SFX.prewarm()` 把建立成本移入載入期、設 `__bootOK`、清除 watchdog；`showFatal()` 取消 watchdog 並保留明確錯誤。③`index.html`：inline 8 秒載入 watchdog，外部腳本卡住／太慢時顯示 `#load-error`「載入尚未完成 — 請重新整理；若一直沒有畫面，請確認瀏覽器已開啟 WebGL。」；`audio.js?v=human71b`／`sketch.js?v=human71b` 選擇性破快取，其餘 `?v=human71`；`LEVI_BUILD`／`BUILD_TAG`／徽章維持 `human71`／`v71 ✓`。④`README.md`、`presentation/index.html`、`presentation/README.md` 同步並重建 PDF/PPTX。 | ✅ |
| | **驗證（local）**：`node --check audio.js sketch.js` 過；`verify71b_local.mjs` **21/21**、0 console error（含 selective cache、watchdog 清除／`#load-error` 隱藏、SFX 預熱 ctx 存在）。**修正前** headed 120Hz `/tmp/headed_local2.json`：game rAF 115.56Hz、draw 間隔 mean 16.77ms、6.36 秒出現 77.5ms gap（drawJS max 74.6ms）；headless 30s `/tmp/pd71_local.json`：6.396 秒 80ms 級 gap。**修正後** headed `/tmp/headed_fix1.json`：10.9 秒 630 draw、draw JS mean 8.73／max 18.4ms、draw 間隔 mean 16.67／p95 17.2／p99 19.2／max 20.1ms，6.4 秒 78ms hitch 消失；headless 30 秒 `/tmp/pd71_fix1.json`：draw JS mean 8.82／max 18.6ms，僅 startup 231ms 與一次進食 32.8ms 長幀。**autoplay policy**（`gesture_probe.mjs`）：載入後 ctx suspended；6.6 秒自主狩獵仍 suspended、`counts.roar=1` 但 gate 跳過、無新 >25ms gap；受信任 CDP 點擊後 running／`userActive=true`、點擊周邊無 >20ms gap、解鎖後 `SFX.roar()` 1ms 且 bite／twist counts 增加。**watchdog**（`watchdog_probe.mjs`）：封鎖 `*sketch.js*` 時 3 秒前 banner hidden、9 秒後顯示提示且 `watchFired=true`／badge `--`、0 script exception。**AudioContext 失敗模擬**（`audio_fail_probe.mjs`）：ctor throw 時 `__bootOK=true`、badge `v71 ✓`、133 frames、`audioFailed=true`、`SFX.roar()` 不丟錯、0 error。**壓力測**：`perf_assim71.mjs` 四段 59.81–60.05 FPS、errors=[]。**註**：後續 headed 重測遇系統高負載噪音（與狩獵首次建聲無關，drawJS 未同步升高），乾淨基準採 `/tmp/headed_fix1.json`。 | | |
| | **驗證（online，commit `a03e785`）**：GitHub Pages 已更新 human71b（`audio.js?v=human71b`、`sketch.js?v=human71b`、其餘 `?v=human71`、徽章 `v71 ✓`）。`online71b.mjs` **18/18 ALL PASS**：watchdog 清除＋`#load-error` 隱藏、SFX 預熱 ctx 存在 running 且無 `audioFailed`、一般模式預設自主觀察 6 秒、面板 304px／6×5 刻痕／30 量尺、focus 翼膜唯一 accent、完全體 2 餐 14.4 秒到 30/30 只公告一次、3.8 秒完全體同化波、線上簡報 11 頁／12 圖全載入／notes 隱藏、`index.html`／簡報 HTML／PDF（17,374,375 B）／PPTX（17,978,718 B）／assets 三圖 SHA-256 與本地一致、0 console error／非預期 404。另線上預設 autoplay 政策（`gesture_probe.mjs`）：載入後預熱 ctx suspended、6.6 秒自主狩獵仍 suspended（`counts.roar=1` 被 gate 跳過）、無狩獵新增 >25ms gap（全程僅 startup 188.4ms 與 33.8ms）；受信任點擊後 running／`unlocked=true`、點擊周邊無 >20ms gap、解鎖後 `SFX.roar()` 1.2ms（日誌僅 favicon 404）。 | | |

### 2026-12-24 — 角色配色與表面材質重做（human74）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human74 | 使用者回饋「角色顏色跟材質還需要修」。檢視 human73 截圖與 shader：整隻生物偏粉紫、帶蠟質塑膠感與細碎砂紙閃點；甲殼偏暗橄欖、翼膜近黑只剩粗亮條紋、觸手偏紫羅蘭 | ①所有生物部件共用同一套 `skin` 微表面（`vn(tp*24)`＋`fbm3(tp*9)`）與同一組高反光／透光倍率，沒有表面別；②舊 `warm=(1.0,0.30,0.52)` 洋紅、膚色色調斑塊（偏血紅 0.68／偏青冷 0.40）與 `uRim 0.52`、`uBump 0.34`、`uSpec 0.58`、SSS 0.16 讓表面偏粉紫蠟質；③舊甲殼 shader 以高反差綠紫染色（`0.66+0.42×mBand`、`1−0.58×mSeam`、tint 0.76/0.90/0.82），翼膜底色近黑 `(0.012,0.022,0.045)` 且 `wingCut` 壓暗 86%、翼脈粗亮（phase 15×、`smoothstep(0.90,0.995)`）；④舊觸手底色 `[44,58,100]`／`[178,132,148]`／`[150,106,126]` 偏紫粉，背棘動態色往灰藍上升；⑤地行獸共用 `uMat<5.5` skin 分支，直接改常數會污染獵物 | ①`leviathan.js` 新增 `uSurf`（0 環境／地行獸、1 皮膚／翼膜、2 神經觸手、3 鈣化骨棘）；`finalizeBodyPart` 預設 1，`tentacles/backTents/hairTents` 標 2，`spines` 標 3，`drawParts` 每部件設定，環境與地行獸顯式 0。②深淵色盤：軀幹 `[34,64,96]`、腹膜 `[48,74,100]`、殘片 `[54,76,96]`；觸手 `[38,42,58]`（動態 `34+6k/38+6k/54+12k`）；骨棘基部 `[30,32,36]`（`28+4gl/30+4gl/34+4gl`）。③`skin` 分支依 `uSurf` 分流：骨棘縱向鈣質紋＋細孔＋土漬風化斑，且 `smoothstep(0.55,1.95,tp.z)×0.72` mix 冷調骨白 `(0.36,0.42,0.41)`；觸手縱向筋束＋低對比皮質；皮膚低頻柔皺＋同色明暗；翼膜低頻薄膜；`bAmp` 骨棘 0.10／觸手 0.08／皮膚 0.11。④甲殼改鐵青板節 `sin(tp.y*6.2+sin(tp.x*1.4+tp.z*0.9)*0.55)`：板面 `0.80+0.28×mBand`、窄接縫 `1−0.46×mSeam`、tint `(0.85,0.96,0.94)` mix 0.88、rim `(0.26,0.42,0.40)×0.32`、`chitGlow×0.26` 冷綠 `(0.11,0.29,0.23)`。⑤翼膜 `wingDeep (0.034,0.056,0.070)`→`wingEdge (0.084,0.140,0.162)`，膜面厚薄＋薄膜褶＋柔暈、細放射翼脈（約舊 1/3 寬）＋次級斜脈，`wingCut` 只壓暗 45%；未解鎖翼膜留同色系極淡皮紋。⑥生物光照收斂：`rim=(0.16,0.64,0.72)`、`warm=(0.70,0.20,0.16)`、`coolFill=(0.030,0.058,0.070)`；`surfSpec/surfGlass/sssK` 皮膚 `.62/.42/.68`、觸手 `.46/.30/.38`、骨棘 `.16/.10/.20`；`uRim .50`、`uBump .28`、`uSpec .50`、`uShine 58`。⑦保留六器官辨識（暗琥珀脊刺餘燼、冷青翼脈、冷綠板縫、代謝暖色、觸手末梢神經微光、聲納青）；環境與地行獸維持 `uSurf=0`、不套生物 rim/warm 與反光倍率（地行獸僅共用較低頻 skin 微表面）；枯樹環境資料未改。⑧版本升 `human74`：`LEVI_BUILD`／`BUILD_TAG` 改 human74，七個外部資源全部 `?v=human74`（含 `data/env.js`） | ✅ |
| | **驗證（local）**：`node --check leviathan.js`、`node --check sketch.js` 過；`verify74_local.mjs` **22/22 passed**、0 console error（徽章「版本 v74 ✓」、七個 `?v=human74`、枯樹 4＋2 變體與有限頂點／面數、watchdog／SFX、自主觀察 6 秒、面板六器官／圖示／量尺／30 ticks／focus 唯一 accent、orgVis 平滑不改 `muts`、完全體 30/30 只公告一次、響應式 262px）。角色多角度／多環境預覽（`/tmp/h74prev/after1..3_*`，0 console error）：`lv0` 深藍灰皮層無粉紫與砂紙閃點、墨青翼膜層次＋細放射脈、暗灰靛藍觸手、鐵青甲殼、骨棘縱紋／細孔／風化斑與炭黑根→骨白尖端。`perf_assim71.mjs` human74：1600×900 dpr2（畫布 3200×1800）閒置／普通同化／完全體／反覆波 **60.00／59.99／59.98／59.92 FPS**；1920×1080 dpr1 **59.81／59.81／59.99／59.99 FPS**；errors `[]`。簡報：重拍 11 張 human74 截圖（`/tmp/deck74caps`、`/tmp/deck74wave`，errors `[]`），完全體波實跑凍結於 `hue=-1 t=0.789 dur=3.8 total=30 state=完全體`、`pose=(-16.13,9.23,-4.83)`，選 `wave_a`（yaw 1.05、pitch 0.26、dist 10.6）無前景遮擋且 HUD 顯示 `v74 ✓`；重建 11 頁 renders、PDF（**19,595,594 B**、11 頁 960×540pt）與 PPTX（**18,825,446 B**、11 slides／11 notes／`notesMasterIdLst`，metadata `human74`）；版面檢查第 1、2、4–11 頁 0 issues，第 3 頁僅既有 6 筆 `pin 35>28` 警告（非本輪改動）。 | | |
| | **驗證（online，commit `7c073bc`）**：GitHub Pages 已服務 human74（七個外部資源全部 `?v=human74`，含 `data/env.js?v=human74`；徽章 `v74 ✓`）。`online74.mjs` **22/22 ALL PASS**：版本／快取、`uSurf` 部件分流（`spines=3`、`tentacles/backTents/hairTents=2`、`shards/torso/belly/head=1`、全部本地生物部件有 surf、地行獸 33 個部件與環境無 surf）、`ENV_MESHES.stats` 9,480 頂點／17,042 面與枯樹 4＋2 變體、watchdog／SFX 預熱、一般模式自主觀察 6 秒、面板 304px／六器官、focus 翼膜唯一 accent、完全體 2 餐 **15.7 秒** 到 30/30 只公告一次、3.8 秒完全體同化波、線上簡報 11 頁／12 圖全載入且含 `HUMAN74`／深淵生物色盤／`uSurf`／`HUMAN71 行為基線` 文案、`index.html`／簡報 HTML／PDF（19,595,594 B）／PPTX（18,825,446 B）／`assimilation.jpg`／`ui_panel.jpg`／`hero_default.jpg`／`ui_default.jpg`／`up_world.jpg`／`data/env.js` SHA-256 與本地一致、0 console error／非預期 404。另 live 預設 autoplay `gesture_probe.mjs`：徽章 `v74 ✓`、載入後 ctx suspended 且預熱完成、6 秒自主狩獵 `roar=1` 被 gate 跳過、受信任點擊後 running／`unlocked=true`、點擊周邊無 >20ms gap、解鎖後 `SFX.roar()` 0.9ms 且 roar 計數 1→2 正常；長幀僅載入 startup 217.5ms、日誌僅 favicon 404。 | | |

### 2026-12-24 — 最大枯樹低分岔 S 彎重做（human73）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human73 | 使用者回饋「最大的那棵樹沒有改到」；檢視 human72 預設逆世界畫面，最大近景枯樹（`tree4`／variant 0，另 `tree5`／variant 1 為最高近景樹）仍像直筒光禿樹幹，枝葉集中在頂端，看起來沒有被重做 | human72 只重做上段分岔與細枝，主幹分岔仍在 0.57–0.66，前置大樹低處仍是直筒；樹冠集中頂端，巨大前景樹只露出像光禿直筒的樹幹 | ①`blender/build_env.py` `build_tree()` 重寫為低分岔＋明顯 S 彎＋低側枝＋中央續勢主枝：樹幹分岔降至 `z_fork` 0.38–0.48（遠景 0.40–0.50）、雙軸 S 彎 `lean` 0.13–0.21、基部 34% 波瓣板根；主幹不再平截，中央續勢主枝以近同半徑覆蓋樹幹頂。②近景 3 主枝（中央＋兩側）／遠景 2 主枝；低側枝近景 2 條（af 0.58、0.81）／遠景 1 條（0.72），再以 `grow()` 四層遞迴（depth 3→0）生成次枝、細枝、末梢，細枝末梢微垂；垂掛藤蔓近景 5–9 條／遠景 2–4 條。③末端正規化：`target_top` 近景 0.975–1.011、遠景 0.995／1.015，x/y 壓縮 ×0.88 避免樹冠過寬；位置、碰撞半徑 2.2、陰影、風擺與配色不變。④重建 `data/env.js`／`models/env.obj`：`ENV_MESHES.stats` **9,480 頂點／17,042 三角面**（human72 9,015／16,279），近景 4 變體 1,144／1,386／1,195／1,276 頂點（1,946／2,325／2,025／2,149 三角面，z≈−0.15..0.975／−0.17..0.993／−0.18..1.011／−0.17..0.975）、遠景 2 變體 425／409 頂點（689／662 三角面，z≈−0.19..0.995／−0.16..1.015）；`data/env.js` 407,967 B（原 387,040 B）、`models/env.obj` 1,326,308 B（原 1,261,228 B）。⑤版本升 `human73`：`BUILD_TAG`／`LEVI_BUILD` 改 `human73`、七個外部資源全部 `?v=human73`（含 `data/env.js?v=human73`）；JS 生成邏輯未動，僅版本常數與樹註解；簡報十張截圖重拍、11 頁 renders／PDF／PPTX 同步重建，metadata 更新 `human73` | ✅ |
| | **驗證（local）**：`python3 -m py_compile blender/build_env.py`、`node --check leviathan.js`、`node --check sketch.js` 過；`verify73_local.mjs` **22/22 passed**、0 console error（徽章「版本 v73 ✓」、七個 `?v=human73`、枯樹 4＋2 變體與有限頂點／z 範圍／面數，連同既有自主同化／面板 focus／視覺平滑／watchdog／SFX 全過）。視覺抽查：軟體光柵化 `/tmp/env_compare_h73.png`、預設畫面 `/tmp/tree_probe/default_nohud.png` 與實機近景 `/tmp/h73_close/tree0.png`…`tree5.png`，近景大樹呈明顯低分岔、歪斜粗幹、低位展開枝條與多層細枝，不再只剩直筒；0 console error。`perf_assim71.mjs` 新樹效能：1600×900 dpr2（畫布 3200×1800）閒置／普通同化／完全體／反覆波四段皆 **59.99 FPS**；1920×1080 dpr1 **59.82／59.99／59.98／59.99 FPS**，errors=[]。簡報：重拍含 human73 枯樹與 `v73` 徽章的十張截圖（`sea_world.jpg` 沿用無樹深海畫面）、11 頁 PNG、PDF（16,435,366 B、11 頁 960×540pt）／PPTX（17,818,150 B，11 slides／11 notes／notesMasterIdLst）重建，metadata `human73`；版面檢查第 10 頁 0 issues，第 3 頁僅 6 筆既有 `pin 35>28` 警告（非本輪改動）。 | | |
| | **驗證（online，commit `6302d31`）**：GitHub Pages 已服務 human73（七個外部資源全部 `?v=human73`，含 `data/env.js?v=human73`；徽章 `v73 ✓`）。`online73.mjs` **22/22 ALL PASS**：版本／快取、`ENV_MESHES.stats` 9,480 頂點／17,042 面與枯樹 4＋2 變體、watchdog／SFX 預熱、一般模式自主觀察 6 秒、面板 304px／六器官、focus 翼膜唯一 accent、完全體 2 餐 **19.2 秒** 到 30/30 只公告一次、3.8 秒完全體同化波、線上簡報 11 頁／12 圖全載入、`index.html`／簡報 HTML／PDF（16,435,366 B）／PPTX（17,818,150 B）／`assimilation.jpg`／`ui_panel.jpg`／`hero_default.jpg`／`ui_default.jpg`／`up_world.jpg`／`data/env.js` SHA-256 與本地一致、0 console error／非預期 404。另 live 預設 autoplay `gesture_probe.mjs`：徽章 `v73 ✓`、載入後 ctx suspended、6 秒自主狩獵 `roar=1` 被 gate 跳過、受信任點擊後 running／`unlocked=true`、點擊周邊無 >20ms gap、解鎖後 `SFX.roar()` 1.1ms 且 roar／bite／twist 正常計數（日誌僅 favicon 404）。 | | |

### 2026-12-23 — 逆世界枯樹自然分枝重建（human72）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human72 | 使用者「樹的部分還需要調整」；檢視預設逆世界與近景截圖，枯樹仍像直立圓柱／電話筒，樹頂平截，只有少數粗短鹿角狀枝，缺少細枝與樹冠層次 | human64 版為避免「下寬上窄」把主幹收斂率降到 24%，但 74% 高度以上仍是一根直筒直衝到頂，只有 4 條粗主枝＋9 條短枝、枝端半徑偏粗且分叉少，輪廓像仙人掌／鹿角 | ①`blender/build_env.py` 重寫 `build_tree()`：微彎＋緩收斂的根張樹幹（基部 22% 波瓣板根、z≈-0.10 → 分岔 0.57–0.66），樹幹不再直筒到頂；②上段分岔主枝（近景 3／遠景 2）以四層遞迴 `grow()` 長出次枝→細枝→末梢（`depth 3→0`，每層子枝 2–3 條，半徑漸細至末梢 `min 0.0011`，尖端封閉不截斷，細枝末梢微垂但不穿地）；③垂掛藤蔓由主枝／次枝中段垂下（近景 3–6 條、遠景 2 條，下垂不穿地）；④重建 `data/env.js`／`models/env.obj`：`window.ENV_MESHES.stats` 9,015 頂點／16,279 三角面（原 8,622／15,788），近景枯樹 4 變體 1,156／1,177／1,097／1,224 頂點、遠景 2 變體各 358 頂點（原 322）；⑤版本升 `human72`：`BUILD_TAG`／`LEVI_BUILD` 改 `human72`、七個外部資源全部 `?v=human72`（新增 `data/env.js?v=human72`）；樹木位置、障礙半徑 2.2、陰影、風擺、配色、玩法、六器官、URL 參數皆不動；簡報 11 頁截圖與 PDF／PPTX 同步重建（`sea_world.jpg` 沿用無樹深海畫面） | ✅ |
| | **驗證（local）**：`python3 -m py_compile blender/build_env.py`、`node --check leviathan.js` 過；`verify72_local.mjs` **22/22 passed**、0 console error（徽章「版本 v72 ✓」、七個 `?v=human72`、枯樹 4＋2 變體與有限頂點／z 範圍／面數、既有自主同化／面板 focus／視覺平滑／watchdog／SFX 全過）。視覺抽查 `/tmp/tree_probe/`（`default_nohud`／`toward_nearest`／`close_1`／`close_5`／`close_8`／`wide`）：彎曲根張樹幹、上段分岔、多層細枝與末梢自然展開，近景與遠景都不再像直筒＋粗鹿角；0 console error。`perf_assim71.mjs` 新樹效能：1600×900 dpr2（畫布 3200×1800）閒置／普通同化／完全體／反覆波 59.99／59.89／59.98／60.03 FPS；1920×1080 dpr1 59.98／59.97／59.98／59.99 FPS，errors=[]。簡報：11 頁 PNG 重拍、PDF／PPTX 重建（PPTX 11 slides／11 notes／notesMasterIdLst），版面檢查第 10 頁 0 issues；第 3 頁僅 6 筆既有 `pin 35>28` 警告（非本輪改動）。 | | |
| | **驗證（online，commit `e9880b5`）**：GitHub Pages 已服務 human72（7 個外部資源全部 `?v=human72`，含 `data/env.js?v=human72`；徽章 `v72 ✓`）。`online72.mjs` **22/22 ALL PASS**：版本／快取、`ENV_MESHES.stats`／枯樹 4＋2 變體、watchdog／SFX 預熱、預設自主觀察 6 秒、面板 304px／六器官、focus 翼膜唯一 accent、完全體 2 餐 **14.3 秒** 到 30/30 只公告一次、3.8 秒完全體同化波、線上簡報 11 頁／12 圖全載入、`index.html`／簡報 HTML／PDF（19,560,672 B）／PPTX（18,743,556 B）／`assimilation.jpg`／`ui_panel.jpg`／`hero_default.jpg`／`ui_default.jpg`／`up_world.jpg`／`data/env.js` SHA-256 與本地一致、0 console error／非預期 404。另 live 預設 autoplay `gesture_probe.mjs`：徽章 `v72 ✓`、載入後 ctx suspended、6 秒自主狩獵 `roar=1` 被 gate 跳過、受信任點擊後 running／`unlocked=true`、點擊周邊無 >20ms gap、解鎖後 `SFX.roar()` 1.1ms 且 roar／bite／twist 正常計數。 | | |

### 2026-12-13 — 網頁版「生物移動一跳一跳／繞石停頓」輪（human69）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human69 | 「生物移動很卡」→ 追問後確認為 Chrome 桌機：「生物移動一跳一跳」「繞石頭時停頓」；不是整體掉幀（本機 Chrome dpr2 實測 59～60fps） | ①human67 的避障候選沒有時間遲滯：左右切線分數常只差 0.01，最佳 heading 每幀翻面，身體以 ±70°/s 追目標 → 60 秒實際幀量到 **914 次 heading 正負翻轉**、角加速度 p95 **7267°/s²**、近石 heading rate p50 **54°/s**，看起來像抽動②只平滑目標、沒有處理硬推：貼到軟墊邊界時，朝內的前進被硬推完全抵銷，實測 60 秒出現 **188 幀 step stall**（速度近 0、gap=0.15），就是「繞石頭時停頓」③原本 maxTurn 每幀可瞬間反向，大型身體沒有角速度慣性 | ①`leviathan.js` `roam()` 新增避障狀態：`_avoidH/_avoidOff/_avoidU/_turnRate`；候選加入「上一幀避障方向」＋同側遲滯紅利（沿用 +0.30、同側 +0.04、換邊 −0.12）②目標 heading 一階低通（curGap<1 時 urgency 12，其餘 6），`avoidU` 也平滑③實際轉向角速度一階平滑：巡游 τ≈0.1s、狩獵 τ≈0.055s，避免瞬間反向④貼石防停頓：若本幀實際位移 < 55% 預期且接觸障礙，沿切線補上缺額（最多 0.98×v·dt）再解重疊；正常路徑不觸發⑤`resetPose()` 清空上述狀態。版本同步 human69 / v69 ✓ / 五個 `?v=human69` | ✅ |
| | **驗證**：`node --check leviathan.js`；`verify69_local.mjs` **LOCAL human69: ALL PASS**——版本／五 script／badge、六色全 4 與像素辨識、紫背觸手 14 條背脊、**7 秒實際幀翻轉 0／停頓 0／minStep 0.029／平均速度 2.47**、**正面岩石 9.35 秒繞過、clear 1.35、push 0**、**60 秒漫遊 minGap 0.137、hitSteps 0、最長貼石 0 秒**、吞食、音效零檔案、sea／post=0、0 JS/404。**60 秒實際幀**：heading 正負翻轉 **0**、角加速度 p99 **792°/s²**（max 1071）、近石 heading p50 **18°/s**、速度 min **2.064**、`slowFrames=0`、`stepStalls=0`、minGap **0.218**。**單顆岩石實際幀**：passT **9.47s**、clear **1.17**、push **0**、無慢幀；**狩獵**：meals 0→1、2.41s 完成、無停頓。**dpr2**：`perf69.mjs` 3200×1800 **59.5fps / 16.79ms / 0 errors**。**線上**（commit 46f2f7a）：`online69.mjs` **ONLINE human69: ALL PASS**——線上版號／五 script、正面岩石 clear 1.34／passT 9.35／push 0、60 秒漫遊 minGap 0.137／hitSteps 0、7 秒實際幀 420 幀／flips 0／stalls 0、音效 peak 0.432／RMS 0.087、0 JS 錯誤／0 非預期 404 | | | |

### 2026-12-13 — 網頁版「撞到石頭直接繞開」輪（human67）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human67 | 「撞到石頭要能直接繞開」→ 原本接近礁岩／枯樹／巨影時會先往障礙正後方轉，像 U 轉或原地大迴圈；有時邊緣擦著石頭滑行，翼／頭部看起來穿模 | ①舊 `want += (away-want)*k` 的 `away` 是「從障礙中心指向自己」→ 正面接近時等於往回轉；轉速 0.7 rad/s、速度 1.9×1.3≈2.47，迴轉半徑 ~3.5 → 來不及沿邊繞②只在 `d < o.r+3.5` 才觸發，看到得太晚③水平半徑只算 1.6，蝠鱝軀幹 x±2.44、頭 y≈2.3，視覺上頭／翼先碰到④硬推是逐顆序列推，重疊障礙會互相推回，留下小穿模 | **前探轉向**：②b 改為 15 個候選航向（0、±0.28…±1.75、±2.4、±π），在 0.25／0.9／1.8 秒後的位置取樣，對所有前方障礙算最小淨空；分數＝淨空（上限 2）×1.8＋與原想去的方向對齊×0.9－轉角懲罰，安全且最接近原方向就選它 → 正面石頭會直接往左／右切，不再正後方 U 轉。大角度反向候選只有被圍住時才用（額外懲罰）。**提早＋貼邊**：前方走廊 `along > -body*0.35`、距離 `body+10` 內就納入；目前淨空 <0.8 立刻加 urgency，避免貼著磨。**身體半徑**：蝠形 `bR=2.35`＋軟墊 `bPad=0.15`（人形 0.95），水平含頭／軀幹，翼尖只允許視覺擦邊；垂直閘門保留（飛得比障礙高就過）。**轉向／速度**：非狩獵 `maxTurn=0.7*(1+0.75*avoidU)`、速度 `×(1-0.16*avoidU)`；狩獵仍以追擊為主，迴避權重 0.55。**硬推**：改成 4 次「平均推力」迭代＋推出後邊界再夾回，只當最後保險。版本同步 human67 / v67 ✓ / 五個 `?v=human67` | ✅ |
| | **驗證**：`node --check leviathan.js`；`verify67_local.mjs` **LOCAL human67: ALL PASS**——版本／五 script／badge v67、六色全 4 與像素辨識、背觸手 14 條 root 背脊（y -2.82..0.035／z 0.314..0.375）、**真實岩石 0（r=4.99、低空 z=-8）正面 15 單位接近：minD 8.71（比身體半徑多 1.37）、9.3 秒直接繞過、硬推 0 幀**、**60 秒自主漫遊 minGap 0.15／接觸 0 幀／最長貼石 0 秒**、黃 gSpeed 2.47→4.25、`?swallow=1` meals=1／升級／音效 counts、音效零檔案、sea／post=0、0 JS/404。**dpr2**：`perf67.mjs` 3200×1800 3 秒 180 幀＝**60fps / 16.68ms / 0 errors**。**截圖**：`/tmp/h67_final_hud.png`（v67 ✓ 展覽 HUD）、`/tmp/h67_rock_pass.png`（正面接近後側繞，機身不再壓進障礙）。**線上**：commit `3f9f9d0` 推送後 GitHub Pages 已上 v67，`online67.mjs` **ONLINE human67: ALL PASS**——badge v67 ✓、LEVI_BUILD 與 BUILD_TAG 同步、五個 `?v=human67`、背觸手 14 條根部背脊與尾端優先、**正面岩石 minD 8.71／clear 1.37／9.3 秒繞過／push 0**、**60 秒自主漫遊 minGap 0.15／hitSteps 0／maxContact 0 秒**、零檔案音效 ctx=running、0 JS/console/非預期 404 | | | |

### 2026-12-09 — 網頁版「展覽級藝術品質」輪（human65）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human65 | 「這是要當作一件藝術品的 品質不夠」→ 不只調閃電/樹，而是整體藝術執導：構圖、光線、大氣、材質、HUD 都要像展覽作品；只改網頁版，不動布局/物件位置/碰撞/吞食/機制/角色設計 | ①天空雲是螢幕空間貼圖，鏡頭一動雲就黏在畫面上②生物背光暈用幾何加法繪製，雖 `depthMask(false)` 仍寫 near depth，在天空/雲/日蝕上打洞③遠景 haze 和 shader 霧同一色，把近景樹木一起洗淡④HUD 像遊戲面板，標題/按鈕/技術資訊都在搶畫面⑤預設鏡頭 8.8 讓前景巨礫過大、遮住生物下半⑥翼面材質在受光側出現高頻白斑，左右翼像兩種材質⑦按鈕文字在互動後變成「🔊 音效 (M)」破壞極簡 HUD | **HUD/CSS**：改成展覽式極簡外框——左上 eyebrow＋襯線標題＋副題、左下小按鈕列＋鍵盤提示、右上「系統資訊」details 收起、右下版本徽章、細線 frame；所有舊 DOM ID 保留，預設收起技術資訊。**天空**：post.js 改世界座標程序雲（hash12/value noise/fbm、相機基向量 uCamFwd/Right/Up、日蝕周圍讓空、高度分層受光、日蝕側暖邊），移除 uSkyTex 取樣；雲不再隨鏡頭滑動。**背光暈**：改在 post 以螢幕座標柔光（uAuraUV/uAuraR/uAuraVis），以背景深度 `smoothstep(13,24,zBg)` 遮罩，只亮天空/遠景、不寫 depth、不穿生物/前景岩；幾何 drawAura 移除。**日蝕**：保留後製黑盤＋金環＋藍暈，diamond glint 0.16；雲在日蝕方向讓開。**大氣**：fog 與 post haze 脫鉤——`ENV_PALETTE.up.haze=[48,20,17]`、post `uHazeColor=[0.40,0.155,0.115]` 只抹 55~145 單位遠景，近景樹木保留暗部。**生物材質**：翼面改根深→邊亮漸層、uRim 0.52、uSpec 0.58、uShine 52；觸手/背觸手改用皮膚 mat 5。**鏡頭**：預設 yaw 1.05 / pitch -0.02 / dist 8.8→9.4，讓巨礫下移、生物與環境呼吸。**文字**：音效/暫停按鈕統一「音效／靜音」「暫停／繼續」，不再出現 emoji/快捷鍵長字。版本同步 human65 / v65 ✓ / 五個 `?v=human65` | ✅ |
| | **驗證**：`node --check` 全過；`verify65_local.mjs` **全數 PASS**：版本與五 script 同步、badge v65 ✓、camDefaults 1.05/-0.02/9.4、後製 uniforms uCamFwd/uCamRight/uCamUp/uEclipseDir/uAuraUV/uAuraR/uAuraVis/uSkyCloud 齊全且 uSkyTex 已移除、日蝕 uv 0.766/0.712 與背光暈 uv 0.500/0.545 都在鏡頭前方、HUD 13 個舊 ID 全保留、初始六色 0、按鈕文字「音效／暫停」、`?meals=6` hT/hAr/walkK=0（人形鎖）、六色全 4 與 HUD 六色同步、六色像素可辨（藍翼 22,553／綠 4,058／黃 16,513／青 2,598；紅/紫含環境底色）、黃疾走 gSpeed **2.47→4.25**、`?swallow=1` meals=1＋突變升級＋解鎖訊息＋HUD 同步＋音效 counts bite/twist/swallow/evolve=1、音效五函式與 AudioContext running、M/按鈕靜音文字同步、零音訊檔請求、sea 與 `?post=0` fallback 正常、全部 0 JS/console/非預期 404。**dpr2 效能**：`perf65.mjs` canvas 3200×1800，3 秒 180 幀＝**60fps / avg 16.68ms / 0 errors**。**截圖**：`/tmp/h65_final_clean.png`（無 HUD 預設）、`h65_final_hud.png`（展覽 HUD）、`h65_final_tech.png`（系統資訊展開）、`h65_final_sea.png`、`h65_final_fallback.png`、`/tmp/v65_mut_all.png`（六色全開）；六色/材質/日蝕/雲/遠景霾/接地感皆以讀圖確認。**線上**：commit `c1acaf3`（程式）＋`386e5d2`（紀錄）推送後 GitHub Pages 已上 v65，`online65.mjs` **ALL PASS**——badge v65 ✓、LEVI_BUILD 同步、五 script `?v=human65`、camDefaults 1.05/-0.02/9.4、世界座標雲/日蝕/背光暈 uniforms 齊全且 uSkyTex 已移除、日蝕 uv 0.758/0.709、背光暈 uv 0.489/0.550、展覽標題/副題/系統資訊預設收起、按鈕「音效／暫停」、初始六色 0、human64 閃電 10 線（w0=1/w1=0.62/life 0.136/strike）、樹冠比例全 ≥0.9、海床/材質/玻璃/霾 up 48,20,17、零檔案音效 ctx=running、0 JS/console/非預期 404 | | | |

### 2026-12-07 — 網頁版「閃電再加強＋樹冠再上移」輪（human64）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human64 | 「再修」→ 接續 human63，閃電仍偏細、常只看到一小段；樹木雖然有枝但下段仍偏熱鬧、樹冠不夠集中 | ①human63 閃電主通道只有 0.0042 世界寬，遠景白線太細、對比不足；top 17~24 太高，預設俯視鏡頭容易只剩最上緣②樹枝起點 0.32 太低、領枝只有 3 條，視覺上還是下段枝多、上段枝少 | **閃電**：世界寬 0.0042→0.0058、核心/內暈/外暈同步加粗；主通道振幅 3.0→3.6、分叉 4~6→5~7 條、子分叉機率 0.72→0.78；落點半徑 30~60→26~56、top 17~24→15~21；新增雲底局部冷光（單一 TRIANGLE_FAN 中心 alpha→邊緣 0，避免多圈靶心環）；地面打擊光保留。**樹木**：樹幹收斂 34%→24%、根張 0.90→0.55、波瓣 0.26→0.20；領枝 3→4（遠 2→3）、樹枝 7→9（遠 4→5）且起點 0.32→0.42、細枝 2→3（遠 1→2）；Blender 重新產生 `data/env.js`＋`models/env.obj`，位置/障礙/風擺仍由 `leviathan.js` 決定 | ✅ |
| | **驗證**：`node --check` 全過；`mut_verify` **22/22**（徽章 v64 ✓、六色 zero、吞食鏈、黃疾走 2.47→4.45）；`audio_verify` **14/14**（零音檔、零新增音效，故不跑 audio_render_check）；`ycount` 前視峰值：紅 **63,539**／青（翼面）**37,910**／綠 **29,579**／黃 **5,532**（該幀閃爍相位）／紫 **4,183**／🔷青 **11,542**，六色仍清楚主導；`perf_probe` dpr2 up **avg 16.66 / p99 17.90 / max 19.60 / 0 幀 >25ms**、sea **avg 16.67 / p99 20.00 / max 20.10 / 0 幀 >25ms**；`cmp_pair` up/sea/glow/wire **全 0 錯誤**（v64 ✓）；線上實測觸發 **11 條線**、`w0=1 / w1=0.62 / life=0.136 / strike=true`；樹木 **6 變體**、最小 322 頂點、上段/下段半徑比 **[2.28, 1.49, 1.59, 1.44, 2.73, 3.18]**＝全部上段不窄於下段；截圖 `/tmp/h64_final_up_front.png`、`h64_final_up_back.png`、`h64_final_sea_front.png`、`h64_final_glow_front.png`、`h64_final_wire_front.png`、`/tmp/h64_bolt_final.png`、`/tmp/h64_bolt_ingame_final.png`；線上 commit `ccd6ff5` 部署後 `online64.mjs` **ALL PASS**（v64 ✓、LEVI_BUILD 同步、實際觸發分叉閃電、樹冠比例、0 JS/404） | | | |

### 2026-12-01 — 網頁版「紫觸手浮誇＋地形燈光寫實＋動作順暢」輪（human59）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human59 | ①「被（背）觸手增生看不太出來」②「把地形跟燈光都修的寫實一點」③「角色動作不要這麼卡」（累） | ①紫背觸手 idle 路徑是「貼著背往後垂」→ 幾乎整條埋在胸腔/翼後，背視只露根部、前視更看不到；lv1 只有 5 條（`2+lv*3`）、根半徑僅 0.090 ②泥土材質只有團粒＋細砂＋礫石、光照只有單一頂光＋冷補光 → 地表沒有方向性長光、沒有風蝕/乾濕層次 ③「卡」的真因（量測）：**`levi.render` 每幀 14.03ms JS**（`update` 只 0.47ms）——38,749 面全走 p5 立即模式（每幀 116k 次 `p.vertex/normal`，每個 corner 都 new Vector）；且鏡頭後方/視野外的環境部件照樣送頂點 | ①觸手：idle 改「穿出背脊 → **側後方拱起張開的扇形**」（x 往側邊超出肩寬、y 用 sin 中段拱最高、z 往後掠縮短）；`shown=3+lv*3`（lv1=6 條）、長度 ×(1+1.25pk)、半徑 ×(1+1.1pk)、根 r0 0.108、len 0.58+row*0.10；`glow()` 加 `core` 參數（紫尖 0.40 → 紫粉不白爆）、R 0.13+0.18pk、alpha 105+95pk ②地形/燈光：泥土 shader 加風蝕砂紋 `ridge3`（沿單一風向拉長）、乾濕冷暗斑、黑礫、谷線壓暗；`matH` 加砂紋；新增低角度暖陽 `Lsun=(0.78,-0.42,0.26)`，`warmK` 依 `uTopColor` 分離冷暖（深海純冷光），生物只吃 35% ③效能三招：`_cullPart()` 視錐剔除靜態環境（包圍球惰性快取）→ drawn tris 38,749→23,835；`_geomFor()` 靜態環境轉 `p5.Geometry`＋`p.model()` 保留模式（GPU buffer 只上傳一次；`?geom=0` 回退立即模式）；`sketch.js` 自適應超取樣（ssDensity 2→1.5→1，>22ms 降、<17.2ms 連續 4 秒升、秒級冷卻、`rebuildFbScene()`；`?ss=` 固定時不自調） | ✅ |
| | **驗證**：`js_probe` render **14.03 → 9.57（剔除）→ 6.56ms（保留模式）**、update 0.47ms；`perf_probe` dpr2 **avg 16.67 / p99 18.7 / max 22.7 / 0 幀 >25ms**（改善前 p99 31.6、8 幀 >25ms）、dpr1 p99 19.1（1 幀）；`fps` 60.4；紫像素 `ycount`：背視 **4,896**（基線 231）、前視 **1,573**（基線 470）；`ss_verify` **6/6**（8× CPU 節流 2→1.5→1、解除後回 2）；`mut_verify` **22/22**、`audio_verify` **12/12**、`audio_render_check` **15/15**、`respawn_verify` **8/8**；`?geom=0` A/B 畫面一致、wire/sea/全特徵截圖 0 錯誤 | | | |

### 2026-12-01 — 網頁版「玻璃質感＋音效淨化」輪（human58）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human58 | ①「聲音太噁心」②「地形獸吃完一隻其他的維持原色就好」③「畫質呈現玻璃狀最好」 | ①舊音效全是「噁心」配方：`roar`＝tanh 失真鋸齒吼＋氣聲＋次低音、`twist`＝每秒 22 發爆裂＋Q=14 啾鳴＋低頻呻吟、`swallow`＝18 發爆裂＋120→38Hz 咕嚕 ②**真 bug**：`drawParts` 會用 per-part 快取 `_gChit/_gWing/_gFury` 覆寫 `uChitin/uWing/uFury`（`uChitin = part.noChit ? 0 : (this._gChit||0)`）；畫地形獸前只歸零了「uniform」、沒歸零「快取」→ 吃掉綠色地形獸後**所有地形獸一起發綠光**（藍翼／黃狂暴同理）＝玩家看到的「其他隻也換色」③表面偏乾燥塑膠，缺鏡面反射/透光 | ①`audio.js` 全重寫成玻璃／水晶系：正弦鈴音（基頻＋2.01/3.02/4.16 倍泛音）＋短延遲回授殘響；`roar`＝鯨歌（三角波＋五度泛音＋慢起音，無失真）、`twist`＝D 大調五聲隨機鈴音微光、`swallow`＝下行玻璃琶音、`evolve`＝上行琶音＋暖墊、`bite`＝玻璃輕叩＋低頻軟咚；爆裂/啾鳴/咕嚕/失真全移除（API 與 `counts` 不變）②`render()` 獵物群組把 `_gChit/_gWing/_gFury` 一起歸零 → 獵物永遠自己的色板原色；`walker.js` 重生換色改「取下一個其他同伴沒在用的顏色」→ 其他隻全程原色、重生那隻也不撞色 ③shader 加「菲涅爾天空反射 `pow(fres,1.6)*0.30`＋清漆鏡面 `pow(NH,uShine*3.5)*0.45*uSpec`」；生物 `uSpec 0.55→0.95`／`uShine 28→60`／`uBump 0.55→0.32`（平滑玻璃反光）／SSS `0.12→0.16`；地形獸 `0.35/16→0.60/40`（上釉甲殼）；環境 `0.10/10→0.16/20`（濕玻璃微光） | ✅ |
| | **驗證**：`fps` **60+／0 錯誤**；截圖讀圖：生物＝平滑半透明玻璃（整片乾淨反光、無碎鑽粉塵）、深海＝玻璃水母感、全特徵合體無過曝；綠特徵照：**地形獸不再發綠光**（各自原色板：紅殼琥珀眼／紫殼）；`audio_verify` **12/12**、新增 `audio_render_check` **15/15**（OfflineAudioContext 實渲染：五音效都有聲、peak<0.95 不破音、ZCR 低＝鈴音非噪音）、`respawn_verify` **8/8**（新規則：僅被吃那隻換色＋不撞同伴色＋其他維持原色，真實吞食流也驗）、`mut_verify` **22/22** | | | |

### 2026-12-01 — 網頁版整體畫質輪（human57：場景質感全面提升）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human57 | 「幫我整體畫質大提升」→ 全畫面質感升級（不玩法） | 本輪診斷：①天空漂浮的**白色硬方塊＝抽象碎片（7 顆八面體）**，特徵模式下純屬畫面雜訊（裁切放大確認：帶硬邊的多面體亮面）②生物受光偏平（單向頂光＋鏡頭補光 → 終結線硬、暗面死黑）③天空漸層單調（缺大氣散射層次）④後製顆粒/色散偏重 → 數位髒感 | ①`leviathan.js ⑦`：`MUT_EVOLVE` 時碎片永久收原點（**身體抽象形變保留** → 皺面/法線層次不丟；`?abs=` 不再影響碎片）②shader 光照：wrap 半蘭伯特軟終結線（`0.58*diff + 0.20*diffSoft`）＋冷青紫背向補光（`fillBack` 暗面立體）＋雙瓣高光（緊濕點＋寬柔澤 0.05）；`bumpFade` 0.024→0.032（中距離少高頻閃爍）③`drawSky`：地平線散射亮帶 `exp(-e²·300)·24` ＋方位餘暉輝光（up 暖紅 az=2.35／sea 冷白 az=0.9，±1rad 低空 72）④後製：grain 0.8→0.5、CA 1.0→0.7、sharp 0.6→0.45、contrast 0.85 ⑤`BUILD_TAG`＋五 `?v=`＋`LEVI_BUILD`→human57 | ✅ |
| | **驗證**：`fps` **60.4／0 錯誤**；基線截圖讀圖：**白方塊全消失**、身體立體明暗回來（深靛翼底＋電光青緣）、暖色地平線輝光＋霧層、地面碎屑層次清楚；深海場景：青藍水平輝光＋柔光雪粒；**特徵像素健檢**（畫質改動不掉漆）：紅 61,907／藍 70,507／黃 8,439／綠 24,974 皆為主導色；全特徵合體 53fps 六特徵同框全可見；回歸 `mut_verify` **22/22**（徽章動態 v57 ✓）、`audio_verify` **12/12**、`respawn_verify` **8/8** | | | |

### 2026-11-30 — 網頁版特徵浮誇化輪（human56：六特徵「一眼暴擊」）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human56 | 「看不出特徵的變化 要做的浮誇一點」「每一個特徵都要非常明顯 不要有什麼強化或張開之類的」→ 六特徵全部升級為中距離一眼可辨的浮誇視覺，不再只是數值強化/默默變寬；lv1 就給 0.6 起步（第一擊就明顯） | —（強化需求）＋本輪抓到兩真 bug：①起步式曲線 `0.40+0.22*lv` 在 **lv0 殘留 0.40**＝特徵沒解鎖卻半開（黃圖 HUD 🟡4 卻見綠紋）②硬邊 billboard 方塊像貼紙、餘燻假黃 4,038px（量測出的） | ①shader 加 `uWing`（翼區 `\|tp.x\|` smoothstep 熾藍染色＋`wingGlow` 自發光）與 `uFury`（全身 fresnel 熾黃邊光）；`drawParts` 每部件設 `uChitin/uWing = part.noChit ? 0 : _g*`、`uFury=_gFury`，env/body/faceHoles/walker 群組邊界設 `_gChit/_gWing/_gFury`；spines/backTents/tentacles/hairTents 加 `noChit:true`（修紫觸手被染苔綠）②六曲線全改 `lv>0 ? 0.30~0.45+a*lv : 0`（紅棘 0.30+0.34、翼展 0.35+0.25、甲殼 0.40+0.22、狂暴 0.40+0.25、觸手 0.45+0.25、感應 0.40+0.22）＋排數 `2+lv*3`（lv4=14 條）、棘長 `0.10+1.40g`③`drawFeatGlow`：quad 硬方塊→`disc()` TRIANGLE_FAN 柔邊圓盤＋雙層暈（外圈大淡＋內核提亮），鏡像曲線同步主公式；`drawFury`：電弧半徑 1.0~2.2→**2.2~4.6 脫離身體輪廓**＋線寬 ×2（0.005→0.010）＋速度線 7~13 條、長 2.2+、線寬 0.011；`drawSenseFx`：聲呐 alpha 140→190、環寬線寬抬、掃描光束 46→80 加寬；`BUILD_TAG`＋五 `?v=`＋`LEVI_BUILD`→human56 | ✅ |
| | **驗證（量測為地面真相）**：`ycount.mjs`（CDP canvas 數像素文字回傳）六色各自主導色像素——🔴紅 46,681／🔵青（翼面）**70,579**／🟢綠 35,853／🟡黃 2,786（18fps 閃爍單幀，f56 混染時 8,134）／🟣紫 2,184／🔷青 10,099（紅土上加色偏白故低估，讀圖目視大環明顯）；**lv0 殘留修復後污染清零**（紅圖綠像素 4,099→381、青 7,257→~500 基噪）②**六色讀圖目視**：紅巨型猩紅棘暴＋棘梢軟暈火光（金硬方塊消失）、藍整對翼面熾藍發光（蒼白矩形問題解）、綠全身毒綠板節＋發光接縫、黃粗電弧環身暴閃＋翼緣熾黃熱邊＋拖地速度線、紫背觸手全紫無綠染（noChit 生效）、青腳下多道聲呐環擴散＋雙眼掃描光束 ③回歸：`mut_verify` **22/22**（徽章動態 v56 ✓）、`audio_verify` **12/12**、`respawn_verify` **8/8**（徽章斷言改動態比對 `BUILD_TAG`）、`fps.mjs` **60.5／0 錯誤** ④天空白色方塊＝既有地景粒子（全特徵關時仍在，非本輪程式）；讀圖管線仍會串位→一律以 ycount 數值＋0 JS 錯誤為驗收依據 | | | |

### 2026-11-29 — 網頁版特徵輪（六色吞噬→身體特徵，人形進化退役）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human55 | 「吃掉不同顏色的地形獸可以獲得不同的身體特徵（長尖刺、長翅膀之類），就不要變成人形了」→ 核心玩法大改：meals 0~6 人形進化整套退役，改**六色特徵收集** | —（新功能） | ①`leviathan.js`：`MUT_DEFS` 六色對應＋`MUT_EVOLVE` 人形鎖（humanStage 全 0、alien/eyePale 恆 0、t2/sk 鎖 1、背棘改吃紅 lv、`this.muts=[0×6]`）——🔴背棘 `g=min(1.6,lv×0.34)`／🔵蝠翼展 `bk=min(1,lv×0.3)`（軀幹 flap＋腹膜 span）／🟢甲殼 `chitK=min(1,lv×0.3)`＋shader 板節帶（sin(tp.y×9) 帶＋接縫沉暗42%）／🟡疾走 `×(1+min(0.8,lv×0.18))`（v 與 gSpeed 同源）／🟣背觸手 `pk=min(1,lv×0.5)`＋排數 `min(10,2+lv×2)`／🔷感應 `sense=min(1,lv×0.3)` 眼增亮＋walker uRim `0.45+0.12sense`＋獵物腳下雙圈青環；`LEVI_BUILD`→human55 ②`walker.js`：六色 `PALETTES`、constructor `hue`、build/recolor 取色板、重生 `hue+1` 輪色、吞食完成 `muts[hue]++`＋解鎖/強化訊息（`🧬 解鎖新特徵：🟢甲殼硬化！`）、眼色跟隨 ③`sketch.js`：出生 `new GroundWalker(levi,i)`、`?mut=red:3` 參數、HUD 人形化%→六色 emoji+lv（`lastMutSig`）④`index.html`：chip 改「🧬 特徵」、`BUILD_TAG`＋五 script `?v=`→human55 | ✅ |
| | **靜默失敗（本輪抓到）**：🔵獵物青環首版程式有畫、畫面上卻看不見——`fill(80,255,240,34)` 低 alpha 青**疊紅土只會「變淡不顯青」**（34alpha 混出來 ≈(167,103,84) 淡紅），雙圈再大也讀不出是青環；且 z=+0.06 與海床格線插值同高有沉床風險 | 低 alpha 冷色疊暖底＝去飽和不是變青（alpha 疊色的色彩學陷阱） | 環改 `blendMode(ADD)` 加色疊光（青＋紅土→亮青白）＋半徑 1.05→1.5、alpha 34/70→46/96、z +0.06→+0.10；畫完立刻回 `BLEND`（霧/光柱/雪都吃 BLEND） | ✅ |
| | **驗證**：`mut_verify.mjs` **22/22 全過**——徽章 v55 ✓、HUD 六色 0、`?meals=6`→`hT,hAr,walkK=0,0,0`（人形永不出現）、六色板套用（`104-50-54｜54-72-118｜58-96-60`）、六特徵狀態寫入各 0 錯誤、全特徵 4,4,4,4,4,4、吞食流 sum=1＋解鎖訊息＋HUD 更新、黃 gSpeed **2.47→4.45**；`respawn_verify.mjs` **8/8**（出生依序取色 0,1,2、**六輪重生輪色 0→1→…→5→0 迴圈＋每輪色板套用全對**、輪色不動 muts、真實吞食流 5 秒重生 hue 1→2 色板 `58,96,60` 綠、0 錯誤）；**六特徵讀圖驗收**（背棘尖刺／翼展外擴／甲殼板節帶壓膚／背觸手 8-10 條扇 vs 基線 2／眼增亮＋獸青邊／青環）；**青環 A/B 像素**：感應開 **75,761** vs 關 **3,381** 青像素；**人形零回歸**：`git worktree` 掛 human54 同配方對拍（cmp54 vs cmp55 正背四張逐處相同——藍青翼膜是原版造型，mat_up_tree 的紅是遠景霧＋側面視角假象）；`fps.mjs` **60.4／0 錯誤**、`audio_verify` **12/12**（青環改動後重跑）；全特徵合體截圖 `$T/../../tmp/combo_1796020464_{back,front}.png`（讀圖管線當輪凍結未自動過目，狀態 4,4,4,4,4,4＋0 錯誤已驗） | | | |
| | **驗證工具（本輪踩雷）**：讀圖 media 串位加劇——讀 A 回 B 的舊圖，連 `cp` 唯一名都擋不住；可靠三招：①`sips -c … --cropOffset` 裁 HUD 標籤讀小圖（小圖不易被串）②CDP 把截圖塞回頁面 canvas 數像素、**以文字回傳**（青環 75,761 vs 3,381、chitin A/B 32 vs 動畫底噪 12）③`git worktree` 掛舊版同配方對拍做零回歸證明 | | | |

### 2026-11-19 — 網頁版畫質輪（後製管線／陰影立體／環境細節／幾何紋理四面向）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human52 | 四項畫質弱點全選：①後製缺抗鋸齒/ACES/大範圍暈光、天空漸層有色帶②接地陰影看不見、AO 偏弱③遠山＝純色死黑剪影貼紙、水面是一條死平線④魚鰭有「面片感」、遠景皮膚紋理像噪點 | ①POST_FRAG 只有單層 14px bloom＋純 S 曲線，無 FXAA/ACES/dither②利維坦陰影 `max(25, 105−lift×7)`（懸浮即掉到 25 幾乎不可見）、岩 90/樹 80/巨影 65 偏淡、uAO 0.60③`buildRidge` 無 `mat`（uMat=0 零紋理）＋環境濃霧 0.05 在 95 單位外吃掉 94% → 只剩霧色剪影；天空 RINGS 14 帶 8-bit 量化④**面片感真兇**：軀幹法線只在 `hT>0`（636 行）重算、腹膜只在 `absEff>0`（710 行）重算、shards 自轉後從不重算 → abs=0 時或碎片的法線凍結在建模姿態＝光照不跟表面走；毛孔(24頻)/晶點(26頻)高頻吃 `close`(0.026) 淡出太慢 → 遠景成噪點 | ①**post.js 全重寫**：FXAA（console 版 3.11，9 取樣邊緣感知）＋ ACES tone map（Narkowicz，uContrast 控混合量）＋ 三層 bloom（近光暈5px/主體14px/外圈56px）＋ 輸出端 TDF dither ±1 LSB 治色帶②陰影強化：利維坦 105→140 底/下限 25→40、walker 95→115、岩 90→105、樹 80→95、巨影 65→85、litter 60→75；環境 uAO 0.60→0.68③遠山：`mat:1` 岩理＋色值提亮（sea [30,44,70] / up [34,18,15]）＋ **per-part 霧覆寫**（drawParts 讀 `part.fogStart/fogDens` 回退群組值，render 端記 `_gFog*`；ridge 55/0.020 → 95 單位外只吃 55%，岩理透出來）；天空 RINGS 14→24、SEG 28→40；sea 地平線微光（方位×時間三重正弦 ±8 色階）；深海水柱 alpha 30→46④法線解凍：636 行改無條件重算、腹膜②尾無條件重算、shards 自轉後重算；高頻紋理新變數 `closeH`(0.055) 快速淡出（毛孔/晶點用）、bumpFade 0.018→0.024；超取樣加 `?ss=3` 選項（預設維持 2＋FXAA 補邊） | ✅ |
| | **驗證**：CDP 三視角截圖（up 頭特寫/sea 全景/up 軌道）**0 JS 錯誤**、徽章 v52 ✓；前後對比：遠山死黑剪影→岩理＋霧分層、天空色帶消失、邊緣平滑、生物正下方與岩石下出現接地暗斑、碎片自轉光照跟隨；**FPS A/B**（git stash 基準 vs 新版，三視角各量 4s）皆 60 封頂＝零效能回歸；`audio_verify` 12/12（捕食鏈走遍變形＋法線重算路徑無炸；腳本版本預期改為與 BUILD_TAG 比對） | | | |

### 2026-11-15 — Godot 進化輪：動畫烘焙管線（CDP 七階段 → morph → AnimationPlayer）

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| godot3 | 四需求「角色會動／可進化」→ Godot 端角色是靜態模型，既不動也不會進化；要把網頁版 meals 0~6 七階段進化搬進遊戲引擎 | 網頁版進化是每幀程式重算頂點（`human[]` 平滑趨近 `humanStage()` 目標），Godot 無此邏輯 → 必須**離線烘焙**：同一 session 凍結 pose，把七階段頂點位置烘成形變目標（morph targets）進 GLB，Godot 用 AnimationPlayer 驅動權重。**另抓到靜默失敗**：⑤d 瞳孔公式除以 `fS=0.885×hHd`，meals 0~1 頭未長（hHd=0）→ 除零 → 14 頂點 NaN（JSON 序列化變 null，渲染端三角形隨 GPU 消失） | ①`dump_morph.py`（$T）：CDP 9444 導航 meals=6 暖 9s → `paused=true` 凍結 pose/simT → 傾 `full6.json`（126 parts 完整場景＝basis）＋逐階段設 `levi.meals=N`、`Object.assign(human, humanStage())` 跳平滑、強制 `_sw` 收斂 → `stage_0..6.json`（各 16 身體部件）；拓樸驗證：faces/頂點數（5,547v/9,522t）七階段全同、NaN=0、full6 body≡stage_6 ②**修 leviathan.js ⑤d 根因**：瞳孔分支加 `fS > 1e-6` 防護，fS=0 時收攏在臉錨點（零面積隱形，與眼窩/嘴縫乘 fS 的行為一致）③`blender/bake_morph.py`：basis=stage6＋6 個 shape key（絕對座標，glTF 匯出自動轉 delta）＋basis 對齊全數比對＋匯出後解析 GLB 驗 targets 數 ④`main.gd`：`evo_progress` 屬性（0~6）→ 權重 `w[k]=1-f, w[k+1]=f`（t=6 全 0＝basis＝現況不變）；`--evo=N` 強制截圖、`--evolve` 播動畫、**E 鍵**互動重播進化／**R** 回現況 | ✅ |
| | **驗證**：GLB **16 meshes × 6 targets = 96 morph**；Godot 印 `morph meshes=16 shapes=6 stage0..5 index-aligned=true`；四狀態截圖 `up_a0`（evo=6 現況回歸）、`up_e0_a0`（蝠翼）、`up_e3_a0`（中段，眼窩已浮現）、`up_eanim_a0`（動畫 evo 1.09→1.32→1.55 推進＝軌道真的在動）；**像素差證明 morph 生效**（中央框：e6↔e0 **14.45%**、e6↔e3 7.57%、e0↔e3 10.93%、e6↔eanim 8.95%——若權重全零會趨近 0%）；up+sea 雙環境 **0 SCRIPT/ERROR**（stdout＋godot.log 都掃）；網頁版 `console_check.py` **0 錯誤**（leviathan.js 修復無回歸）；8083 curl **200**；互動視窗已重開（新代碼） | | | |

### 2026-10-28

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human33~35 | 「還是很醜 頭髮也都加觸鬚上去」→ 觸鬚頭髮程式寫好了、頂點 +1,080 都在、0 NaN、也在繪製清單裡，**畫面上卻完全看不見**（或只在頭頂疊成一根小柱） | 三個疊加根因：①舊 Chrome profile（`chrome-prof`）被殘留 **Service Worker** 污染，攔截 8083 的腳本請求餵改裝版——頁面裡的 buildHairTents 比磁碟多出兩行 ring() 呼叫，curl 查檔永遠是對的、唯獨瀏覽器拿到被換過的腳本②髮根公式漏算「上」分量（θ 的 cos 項）→ 根掉進頭骨裡③成人形後**幼體軀幹退場**、hv 頂點法線歸零 → `headAxes()` 回傳零向量 → 24 條髮的水平分量全塌成 0、全疊在頭頂垂直軸上 | ①換全新 profile（`chrome-prof3`）＋驗證工具改用 **9444 埠**（9333 是共用埠會被外來導航干擾）②`leviathan.js` ⑤i 根部補回 `+ up·cosθ·0.42`③⑤i 改用跟 ⑤d 臉同一套「原始法線用 hHd 插值到 +Y」的座標軸，不再依賴 headAxes() | ✅ |
| human36~39 | 「角色能不能再精致億點」→ 新增四組細節：軀幹解剖（鎖骨/胸肌/腹肌溝/白線/肚臍/背脊溝）、手指甲＋腳趾＋腳爪（深色角質 `claws` 部件）、上下唇（`faceRidge` 唇管）、頸部鰓裂（`gills` 部件）。**驗收時鰓裂在哪都看不見** | ①鰓裂建在 z1.33/1.46/1.59——但軀幹「斜方肌」在 z1.28~1.65 是寬 0.20~0.64 的實體 mesh，把頸側整條**埋進軀幹裡**（數值驗證：自由頸段只有 z1.65~1.78，頭球底 z1.80）②診斷外推打在 `gills.pos` → 被 ⑤f 每幀從 base 重寫覆蓋 → 推了等於沒推③`panUntil = 1e12` 從 Runtime.evaluate 拋 ReferenceError → 整個鎖定表達式第一句就掛、鏡頭留在預設目標④第一版嘴唇太粗（半徑0.017/0.019、外凸0.010）→ 小丑紅筆微笑⑤順手抓到舊 bug：拇指 pts 沒過 `sc()`（k<1 時拇指留在原尺寸）、addClaw 對已 sc 的 pts 再 sc 一次會把爪拉向肩膀 | ①鰓裂移到 z1.665/1.740 每側 2 道、轉 26° 朝臉側（human39）②診斷改推 `gills.base`（實測 pos 存活 0.8s）③鏡頭改用 `setCam('head')`＋延後寫 camState（照 facecap 模式）④唇收斂到半徑0.011/0.013、外凸0.005（human37）⑤thumbPts.map(sc)＋addClaw 改吃未縮放 raw pts | ✅ |
| human40~41 | 「變形的過程太奇怪，很像是忽然多了一顆人頭，沒有循序漸進感覺」 | 根因：`update()` 每幀 `this.human = this.humanStage()` —— 那是**純 meals 的瞬跳函數**，吃一隻的瞬間 hHd 一幀內 0→0.55（實測舊版一幀到位）、臉的 kU/kL 也是階梯值 → 頭、五官、眼睛、軀幹、腿全是「啪」地上。另有兩個隱藏雷：五官整體縮放 `fS=0.885` 是固定值、眼球眼距也是固定 0.128 → 一旦放慢長出來就會「大臉浮在小頭上」 | ①`humanStage()` 降級成「目標值」，`update()` 開頭改為**每幀指數平滑趨近**（`ea = 1−exp(−dtw×0.6)`，dtw=牆上時間差上限0.1；τ_wall≈0.9 秒、~3 秒長完 95%）套用在 hT/hHd/hAr/hLg/hEy/hFa/walkK 七個值②臉上/下半拆成 `hEy`/`hFa` 兩個可平滑目標（⑤d 改讀 `this.human.hEy/hFa`）③`fS = 0.885×hF`、眼球眼距 `×eO`、眼球直徑 `×eS`（全部跟著頭縮放）→ 變形中途五官永遠跟頭成比例 | ✅ |
| human42~43 | 「變形的過程太不規則，能不能做成像是人類演化那種過程」（march-of-progress 弧線） | 根因：雖然每個值都已平滑，但**姿態沒有「演化弧線」**——身體在 Ⅰ 隻就直起來、之後每階段只是「零件分批冒出來」，中間剪影不成形（彎不起來、頭不低、不像猿人→人那條曲線）；HUD 階段名「Ⅰ 軀幹直立」也跟佝僂畫面矛盾 | ①`humanStage()` 新增 `hPost`（佝僂係數）：Ⅰ 隻 1.0（55° 深彎、頭放低朝前下）→ 每隻線性減 0.2 → 第 6 隻 0（挺直），納入同一組平滑隊列 → 每餐後 ~3 秒「挺直一截」②`poseFrame()` 咽喉處把 `Rx(−hPost×0.96rad)` 乘進全身姿態矩陣 → 渲染、頭相機、腳貼地 IK、海床夾制自動一致（一個矩陣改完全系統跟著演化）③HUD 階段名改演化敘事：弓身撐起→低首成形→前肢垂落→後肢萌生→佝僂直立→挺身行走 | ✅ |
| human44~45 | 「演化過程常常不同物件各自漂浮在空中，要沒有違和感的演化」 | 四個疊加根因：①**抽象扭轉/呼吸全程滿力**——`if (absA > 0)` 完全沒有 hT 閘，人形化途中軀幹被最大 65° 扭轉＋±30% 呼吸不斷扭動，錨在身上的頭/臉/手臂相對漂移②**碎片只縮尺寸、中心不收攏**——sk 隨 (1−hT) 縮小但軌道中心照樣離體 1.3 單位繞 → 變形期一顆顆浮在空中③**觸手根部是建模期固定座標**——身體形變後根留在原地（探針實證：meal 2 觸手 y 伸到 1.67、軀幹只到 0.63，整束懸空 1 單位）且③觸手塊跑在⑤扭轉**之前**，根吃不到扭轉後的表面位移④腹膜收向**固定質心**——身體變形後質心已在新身體外面 → 膜片收完浮在體外 | ①新增 `absEff = absA × (1−hT)`「有效抽象度」：扭轉/呼吸（②b 搬移後的抽象形變塊）、眼球雲漂移 amp、碎片可見性閘門全部改吃 absEff → 變形期軀幹穩定、hT=1 完全靜止②碎片中心 `(cx,cy,cz) × cc=(1−hT)` 向原點收 → 殼片一路「被吸回體內」而非飄在旁邊③觸手塊**移到抽象扭轉之後**；每條觸手惰性找離根最近的軀幹頂點 `d.rootVi`，根部改為 `d.root + (tp−base)` 套用該頂點當幀總位移（形變＋波＋扭轉呼吸全跟）→ 根永遠黏在變形後的表面④腹膜改「水平收進身體中軸 (0,0,z)、保住高度」→ 永遠滑進當時的軀幹核心＝被吸收而不是飄走 | ✅ |
| | **驗證**：8 張環繞截圖（`$T/shots/hair5_*.png`）觸手髮冠 360° 都看得到；位置表根部距頭心 0.42、φ 全週散開；console 0 錯誤、FPS 60、HUD 14,341 頂點；human45 六階段側面長廊 `evo7_m1~m6.png`（absEff 0.42→0.17→0 淡出、m2 觸手冠貼頭、m4/m6 四肢連體、0 錯誤）＋座標探針（m2 觸手與軀幹同域） | | | |

### 2026-10-22

| 版本 | 症狀 | 根因 | 修法 | 狀態 |
|---|---|---|---|---|
| human29~32 | 「角色的臉有點太醜了」（近看：黑豆眼、黑膠帶嘴、鼻條插嘴、額頭一條紅頭帶＋3/4 有紅垂鉤） | ①眼窩圓黑豆＋眼球收攏後只有 0.12 倍（探針 ballR=0.0216）→ 黑洞裡一顆小反光點＝空洞娃娃眼 ②嘴縫半寬 0.48（佔臉寬46%）＋厚 0.056＋嘴角下垂 → 黑色膠帶；鼻頭下緣正好接上嘴帶 ③眉脊管 n 凸出＋錨點在「頭表面」而額頭往後傾 → 管子浮在額頭前 0.08，上緣吃血光＝紅頭帶＋側面紅垂鉤（調了三次粗細/後退都沒用，最後用零半徑收掉） | 眼：窩改杏仁形（寬0.105×高0.055）＋眼球放大 0.58 倍填滿＋**瞳孔**（近黑圓盤，深度/半徑跟著每幀量到的 `eyeBallR` 自動貼合）＋球心後收到 0.025 不暴眼；嘴：半寬 0.48→0.30、厚 0.028→0.015、嘴角微微上揚、貼臉弧度收進臉頰；鼻：縮短收小與嘴留出人中間隔；眉脊：整根零半徑隱形（臉＝眼＋鼻＋嘴的乾淨素額頭）；工具：新增 `$T/facecap.py`（resetPose+`setCam('head')` 穩定拍臉特寫＋眼球半徑探針）、`$T/browtest.py`（鎖 headWorld 拍臉＋印 human 係數） | ✅ |
| human28 | 「那些石頭可以改一下」（低模像馬鈴薯/寶石面、跟紅土同色系看不出來） | 巨礫只有 10×6 段、碎石 6×4 段＋單頻變形 → 光滑橢球；逆世界石色是暗紅褐＝地面同色 | 幾何：巨礫 14×8 段＋四頻變形＋頂點微抖＋每顆壓扁度不同、碎石 8×5 段＋兩頻＋微抖；顏色：逆世界改**冷灰岩**（46,41,39↑）/碎石灰褐（80,72,64↑）→ 跟紅土拉開冷暖；環境 AO 0.45→0.60（側面/縫隙更深、更接地） | ✅ |
| human27 | 「再細緻一點」（human26 的地面裂紋太粗曠像地圖、粒子偏大） | 裂縫頻率太低（長掃曲線）、環6段偏角、粒子尺寸偏大、色斑缺細尺度 | 裂縫頻率 0.72→1.55＋髮絲帶(0.93~0.998)＋強度降 0.34＋近景淡出收快；粒子環 6→8 段更圓、雪 300→360 顆、兩者尺寸收小；色斑加第三層細顆粒 `m3`（0.7單位）；驗證加近景特寫鏡位 | ✅ |
| human26 | 環境「還是不太行」：粒子像廉價方塊、地面一大片均勻暗紅、遠景直接黑掉沒層次 | ①粒子＝單色硬邊四邊形（無光暈）②色斑振幅太小、地面沒有任何程序化細節③距離霧只有一組參數（9單位才起）且霧色＝近黑背景 → 遠景直接變黑、沒有大氣過渡 | ①頂點 alpha 軟光點（中心亮、邊緣0 內插出光暈）＋餘燼改加法疊光＋每顆大小/亮度不一②色斑振幅加大＋逆世界裂縫餘燼 `uCrack`（ridged noise 細縫＋大尺度斷續＋呼吸，只在部分區塊亮）③霧參數化：環境 4.2/0.050 早起濃、生物 9/0.035 不變；霧色改「地平霾」`haze`（比背景亮 → 遠景融進大氣）；霧團 7→11 且改軟邊；post 加分級調色（暗部冷青藍、亮部暖） | ✅ |
| human25 | 觸手從身體**前面**穿出來，不是背後 | 暴射路徑是一條直線貝茲「背根→獵物」，獵物在前方時弧線**穿過胸腔** | `⑤h` 改 7 途經點 Catmull-Rom 繞行：背根→穿出背後(y=−0.50)→繞過體側(|x|=0.80>肩寬0.66)→獵物 | ✅ |
| human23-24 | 背觸手做好了但**完全看不見** | ①配色太暗（暗紫紅溶進背景）②垂墜只到 y=−0.22，整條**埋在胸腔內**（背表面 y=−0.34） | 調亮淡紫膚色＋根部加粗；idle 前 38% 就穿出背表面（em 快速外衝） | ✅ |
| human21 | 地行獸重生太慢 | 原本寫死 7 秒 | `walker.js` `respawnT = 7 → 5`（訊息同步改） | ✅ |
| human19 | **走路方式奇怪**（4 根因） | ①walkPhase 用 simT 累加但 simT=dt×1.9 → 步頻變 4.5 步/秒狂踩②`swing` 全域一個值 → 雙手**同相**擺（殭屍同步）③stride 固定 0.55 與速度/頻率沒對齊 → 腳底打滑④身體完全無起伏 | ①牆上頻率 ÷speed 換算再累加②對側交替 `cos(walkPhase)·(side>0?-1:1)`③動態零滑步 stride＝gSpeed×1.2π/(2×牆上頻率)＋站立期 60%/擺動期 40%＋站著不動 stride=0④2×步頻 bob（過腿高、跨步低）＋手肘攜帶角＋指扇收窄 | ✅ |
| human18 | 肩膀連接處露出**平面開環**、手臂太細 | 前臂管第一環是平切口、沒有埋進身體 | 第 4 點 `S0` 往體內伸 0.22（圓口從肉裡長出）＋上臂/手掌/手指全面放大 | ✅ |
| human17 | 胯部有顆**紅色菱形**（一直找不到） | 不是腿也不是軀幹——是 `⑦` 抽象碎片：gate 跳過整個區塊後**碎片座標永遠凍在建模位置**，一顆八面體剛好停在恥骨 | gate 失敗時把所有碎片頂點收攏到原點（等於隱形） | ✅ |
| human16 | 大腿根部與骨盆露出開口 | HIPX 太寬＋頂環索引 bug：`rings[len−2]` 拿到的是底部閉合環 | HIPX 0.27→0.21、腿粗→0.17、改用 `rings[15]` | ✅ |
| human15 | 最終人形殘留蝠翼部件、表面不規則 | 舊軀幹是變形网格，蛻變時新舊共存 | 全新乾淨 `buildHumanTorso`（16 環橢圓 loft）＋`_sw` 交叉淡變（蝠翼縮回原點、新軀幹長出）＋脖子錨點混合 | ✅ |
| human14 | 腿和身體斷開 | 腿根沒有埋進骨盆 | 接合點重算 | ✅ |
| human11 | 軀幹表面凹凸不規則 | 變形网格頂點雜訊 | 軀幹規整化（平滑輪廓） | ✅ |

### 更早（已結案，僅列標題）
- ✅ 右側參數面板移除 → 全改 URL 參數（HUD chips 保留）
- ✅ F 鍵到不了頁面（焦點被搶）→ 🍖 捕食按鈕成為主要入口
- ✅ 6 隻人形階段進化流程（躯幹→頭→手→腿→行走）
- ✅ 中階段去抽象化（碎片/背棘/複眼不再亂飄）
- ✅ 地行獸 AI、吞食動畫、進食計數與進化提示
- ✅ 模型管線：Blender 5.2 headless → `leviathan.obj` + `data/leviathan.js`（改模型只改 `blender/build_leviathan.py`，**不要手改產生檔**）

---

## 三、新增紀錄模板（每次修完複製一筆填）

```markdown
### ✅ 2026-10-XX humanXX —〈一句話講清症狀〉
- **症狀**：（用戶原話／截圖描述）
- **根因**：（真正的原因，不是猜的——附探測證據）
- **修法**：（檔案＋段落，例如 leviathan.js ⑤h）
- **驗證**：（怎麼證明修好了：截圖/數值/console 0 錯誤）
```

### 開放清單（還沒修的，下次 debug 從這裡挑）
- （中優先）Godot 端細節四項還欠兩項：**臉部五官**、**身體比例/輪廓**（表面紋理質感＋光照立體感已在 godot2 完成）
- （中優先）**走路/移動**：本輪烘焙 pose 是凍結的（只烘進化 morph）；walk cycle 與 roam 移動要另烘一組動畫幀（同管線：CDP 改採 walkPhase 0..2π → morph → AnimationPlayer）
- （低優先）腳趾爪凍結殘渣：`claws` 部件在 hLg=0（腿還沒長）時頂點不被覆蓋，停在建模期座標——極小、目前無使用者回報
- （低優先）②腹膜 z 向未收：belK 只收 x/y，z 保留 → hT≥0.59 後腹膜收成一條零面積的貼體直線（已隱形，不影響畫面；若要更乾淨可加 zK=max(0,1−hT*1.2) 三軸全收）
