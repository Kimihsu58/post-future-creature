# 深海圖靈利維坦 — 生物簡報

11 頁、16:9 的繁體中文簡報，介紹 `human70` 版本的深海圖靈利維坦：外觀解剖、兩種棲地、六色特徵、狩獵循環、自動演化、移動避障、聲音與畫面、技術管線，以及線上觀賞方式。

## 檔案

| 檔案 | 說明 |
| --- | --- |
| `abyssal-leviathan-presentation.pptx` | 11 頁 16:9 簡報，滿版畫面＋每頁講者備忘稿；適合直接放映，版面以 HTML 原始碼為準 |
| `abyssal-leviathan-presentation.pdf` | 11 頁、13.333 × 7.5 in（16:9），適合分享與列印 |
| `index.html` + `deck.css` + `assets/` | 可互動的網頁版簡報原始碼；畫面截圖取自本地 `human70` 實機 |
| `renders/` | 供 PPTX 使用的 2400 × 1350 單頁 PNG（本機中介檔，不影響觀看） |

## 網頁版操作

直接用桌面版 Chrome / Edge 開啟 `index.html`：

- `←` / `→`、`空白鍵`、`PageUp` / `PageDown`：切換頁面
- `Home` / `End`：第一頁 / 最後一頁
- `F`：進入或離開全螢幕
- `?slide=7`：直接跳到第 7 頁
- `?capture=1`：隱藏底部提示，供截圖使用

瀏覽器列印時會套用 print CSS，一頁一張 16:9 投影片。

## 頁面列表

1. 封面
2. 生物檔案
3. 外觀解剖
4. 兩種環境（深海 / 逆世界）
5. 六色特徵
6. 狩獵循環
7. 自動演化（human70）
8. 移動與避障
9. 聲音與畫面
10. 技術內核
11. 線上觀察

## 資料來源

- 畫面：`assets/` 截圖皆取自本地 `http://localhost:8083/` 的 `human70` 實機（1920×1080）。
- 數據：`README.md`、`DEBUG_LOG.md` 與 human70 驗證紀錄，例如自動吞食 12 餐後六色皆 Lv2（43.4 秒）、60 秒實際幀測試 3,596 幀無翻轉／停頓、dpr2 59.6 FPS 等。
- 線上版：<https://kimihsu58.github.io/post-future-creature/>
