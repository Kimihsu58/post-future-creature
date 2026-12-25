// ============================================================================
// sketch.js — p5.js 入口：攝影機控制、UI 接線、HUD 即時數值
// ----------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// 全域狀態
// ---------------------------------------------------------------------------
const params = {
  speed: 1.9,    // 游動波速（時間倍率）
  spine: 43,     // 脊椎波幅 px
  wing: 35,      // 蝠翼扇拍 px
  belly: 15,     // 腹膜蠕動 px
  tent: 26,      // 觸手水流擺動 px
  bio: 1.0,      // 螢光亮度
  abs: 75,       // 抽象形變（0=原始蝠翼造型 → 100=完全不定形）
                 // ★human57：浮動八面體碎片在特徵模式下＝畫面白色硬方塊雜訊 → 碎片永久退場
                 //   （leviathan.js ⑦ MUT_EVOLVE 分支），但身體抽象形變保留 → 皺面/法線層次留著
};
let shadeMode = "skin";        // skin / wire / glow
let camMode = "orbit";         // orbit / follow / head
let env = "up";                // up = 逆世界（怪奇物語）/ sea = 深海
let flashV = 0, flashNext = 4, flashT = -1;   // 紅色閃電狀態機
let flashFixed = null;         // ?flash=N 強制固定閃電亮度（除錯用）
let camSnap = false;           // true = 下一幀直接跳到目標視角（切換瞬間用）
let paused = false;

// ---- human75：互動狀態（導覽／隱藏介面／截圖／滑鼠與觸控 Pointer Events） ----
let uiHidden = false;          // 純觀察模式（H）
let tour = { open: false, index: 0, saved: null };
let resonanceCount = 0;        // 共鳴觸發次數（點牠／Q／導覽）
let snapshotCount = 0;         // 成功產生的 PNG 張數
let lastSnapshot = null;       // 最近一張截圖：{ name, size, type, w, h, at }
const activePointers = new Map();   // pointerId → { x, y, type }
let pointerDrag = null;        // 單指／滑鼠拖曳狀態
let pinch = null;              // 雙指縮放上次距離
let lastPointerState = "mouse";

// ---- 遠端診斷信標（網址加 ?dbg=1 才啟動；一般使用完全不運作） ----
//   把「頁面錯誤 / F 鍵按下了沒 / 每 5 秒心率」送回伺服器 log，用來抓「無聲失敗」
const DBG = new URLSearchParams(location.search).has("dbg");
function evlog(kind, data) {
  if (!DBG) return;
  try { fetch("/__evlog?kind=" + kind + "&" + data).catch(() => {}); } catch (e) {}
}
if (DBG) {
  window.addEventListener("error", e =>
    evlog("error", "msg=" + encodeURIComponent(String(e.message).slice(0, 120)) +
      "&src=" + encodeURIComponent(String(e.filename || "").split("/").pop().slice(0, 40)) +
      "&ln=" + e.lineno));
}
let simT = 0;                  // 模擬時間（暫停時不累積）
let fbScene = null;            // 場景 framebuffer（後製的來源畫面）
// ★human59 自適應解析度：沒指定 ?ss= 時，依實際幀時自動調整超取樣倍率
let ssDensity = 2;             // 目前 framebuffer 超取樣倍率（2 → 1.5 → 1）
let ssAuto = false;            // 只有「網址沒指定 ?ss=」才自動調整
let ssAcc = 0, ssN = 0;        // 幀時累加器（每 60 幀評估一次）
let ssCool = 0;                // 換檔冷卻（避免來回跳）
let ssSmooth = 0;              // 連續「很順」的評估次數（要撐幾秒才升回）
let lastMeals = -1;            // 上一幀的進食數（變了就更新 HUD）
let lastMutSig = "";           // 上一幀的六器官等級簽名（muts.join → 變了就更新 HUD）
let lastEvoSig = "";           // human71：上一幀的自主同化狀態簽名（變了才更新 HUD/按鈕/面板）

// 階段式演化的六段階梯：每吃一隻解鎖一個新的「身體改造」（walker.js 的吞食提示也會用）
// 階段名 = 「人類演化」敘事（march-of-progress）：弓身 → 低首 → 前肢 → 後肢 → 佝僂直立 → 挺身行走
const STAGES = ["原始", "Ⅰ 弓身撐起", "Ⅱ 低首成形", "Ⅲ 前肢垂落",
                "Ⅳ 後肢萌生", "Ⅴ 佝僂直立", "Ⅵ 挺身行走"];
function stageName(m) {
  return STAGES[Math.min(Math.max(m | 0, 0), 6)];
}
let postShader = null;         // 後製 shader（泛光/色散/銳化…）
let postOn = true;             // ?post=0 關閉後製（A/B 比較）
let skyCloudTex = null;        // ★human65：程序生成的天空雲層（零檔案；後製取樣，避免幾何雲的糊塊感）
let flipY = 1.0;               // framebuffer Y 翻轉（實測校正；?flipy=0 可切換）
let fxOn = true;               // ?fx=0 → 後製全關（純取樣，除錯用）
let postDebug = 0;             // ?depthdbg=1 顯示深度 / =2 顯示 AO（除錯用）

// 攝影機球座標（z 為上）；目標點預設對準生物出生位置 (0, 0, -4)
//（tx/ty 是水平面 x/y，tz 才是「深度」— 別搞混！）
const camDefaults = { yaw: 1.05, pitch: -0.02, dist: 9.4, tx: 0, ty: 0, tz: -3.9 };
const camState = { ...camDefaults };
let dragging = null;           // "rot" | "pan" | null
let lastMouse = { x: 0, y: 0 };
let levi = null;               // Leviathan 模型實例
let walkers = [];               // 地行獸群（逆世界紅土上的六腳甲獸，預設 3 隻）
let lastAbsYaw = camDefaults.yaw;  // 最後一幀的「絕對」yaw（切回自由軌道無縫銜接）
let panUntil = 0;              // 自由環視：手動平移後這段時間內暫停自動追蹤

const CAM_LABELS = { orbit: "自由軌道", follow: "跟隨追蹤", head: "頭部特寫" };

// human75：直向窄畫面（手機）橫向視野較窄，寬體利維坦會左右被裁掉 →
//   依畫面比例把相機距離放大（桌面／橫向比例 ≥0.96 完全不變；旋轉裝置即時換算）。
let camAspectK = 1;
function aspectCamScale() {
  const a = (typeof width === "number" && typeof height === "number" && width > 0 && height > 0)
    ? width / height : 1;
  return Math.max(1, Math.min(1.95, 0.96 / a));
}
function camDist(base) { return base * camAspectK; }
function refreshAspectCamScale() {
  if (typeof width !== "number" || typeof height !== "number" || width <= 0 || height <= 0) return camAspectK;
  const k = aspectCamScale();
  if (Math.abs(k - camAspectK) > 1e-4) {
    camState.dist = Math.max(2.2, Math.min(30, camState.dist * (k / camAspectK)));
    camAspectK = k;
    camSnap = true;
  }
  return camAspectK;
}

// ---------------------------------------------------------------------------
// 顯示致命錯誤：大紅條（模型載入失敗等，絕不靜默）
// ---------------------------------------------------------------------------
function showFatal(msg) {
  if (typeof clearTimeout === "function") clearTimeout(window.__bootWatch);
  window.__bootOK = true;   // 已走明確錯誤路徑，不讓載入監看覆寫訊息
  const el = document.getElementById("load-error");
  el.hidden = false;
  el.textContent = "⚠️ " + msg;
}

// ---------------------------------------------------------------------------
// ★human65：程序化天空雲層
//   p5 幾何雲在大面積半透明時很容易變成一團抹布；這裡改用一次生成的可平鋪
//   噪聲紋理，後製只做一次取樣 → 雲有結構、有細邊，效能反而更穩。
//   r = 密度 / g = 受光邊 / b = 細絲
// ---------------------------------------------------------------------------
function buildSkyCloudTexture() {
  const W = 768, H = 384;
  const img = createImage(W, H);
  img.loadPixels();
  const fract = v => v - Math.floor(v);
  const hash = (x, y, px, py) => {
    x = ((x % px) + px) % px;
    y = ((y % py) + py) % py;
    const h = Math.sin(x * 127.1 + y * 311.7 + px * 13.7 + py * 7.3) * 43758.5453;
    return h - Math.floor(h);
  };
  const smooth = t => t * t * (3.0 - 2.0 * t);
  const smoothstep = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const vnoise = (x, y, px, py) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = smooth(xf), v = smooth(yf);
    const a = hash(xi, yi, px, py);
    const b = hash(xi + 1, yi, px, py);
    const c = hash(xi, yi + 1, px, py);
    const d = hash(xi + 1, yi + 1, px, py);
    return a * (1 - u) * (1 - v) + b * u * (1 - v)
         + c * (1 - u) * v + d * u * v;
  };
  const fbm = (x, y, px, py, oct) => {
    let sum = 0, amp = 0.56, norm = 0;
    for (let o = 0; o < oct; o++) {
      const fx = px * (1 << o), fy = py * (1 << o);
      sum += amp * vnoise(x * fx, y * fy, fx, fy);
      norm += amp;
      amp *= 0.5;
    }
    return sum / norm;
  };
  for (let y = 0; y < H; y++) {
    const ny = y / H;
    for (let x = 0; x < W; x++) {
      const nx = x / W;
      // 三層尺度：長條風暴帶、中尺度團塊、細絲邊緣
      const n1 = fbm(nx + 0.17, ny * 0.92 + 0.31, 3, 7, 5);
      const n2 = fbm(nx * 1.23 + 0.63, ny * 1.08 + 0.11, 6, 4, 4);
      const n3 = fbm(nx * 2.75 + 0.09, ny * 2.10 + 0.47, 13, 9, 3);
      // 把低頻噪聲拉成水平風暴帶；保留一些垂直中斷，讓雲不是一片牆
      const band = 0.5 + 0.5 * Math.sin(ny * Math.PI * 2.0 * 3.0
                 + Math.sin(nx * Math.PI * 2.0 * 2.0) * 1.7);
      let d = n1 * 0.64 + n2 * 0.26 + band * 0.10;
      d = Math.max(0, Math.min(1, d));
      let dens = smoothstep(0.43, 0.70, d);
      // 細絲只在雲邊出現，不要變成滿天芝麻
      const edge = 1.0 - smoothstep(0.62, 0.88, d);
      const wisp = smoothstep(0.54, 0.76, n3) * smoothstep(0.16, 0.54, dens) * edge;
      let lit = smoothstep(0.50, 0.66, d) * (1.0 - smoothstep(0.68, 0.86, d));
      lit = Math.max(0, Math.min(1, lit * 0.78 + smoothstep(0.64, 0.85, n2) * 0.28 + n3 * 0.08));
      const idx = (y * W + x) * 4;
      img.pixels[idx]     = Math.round(dens * 255);
      img.pixels[idx + 1] = Math.round(lit * 255);
      img.pixels[idx + 2] = Math.round(wisp * 255);
      img.pixels[idx + 3] = 255;
    }
  }
  img.updatePixels();
  return img;
}

// 日蝕的螢幕座標（後製天空層用；和 p5 攝影機同一組 eye/target/up）
function eclipseScreenInfo() {
  if (!levi) return { uv: [0.5, 0.5], r: 0.0, vis: 0 };
  const e = levi.camEye, t = levi.camTarget;
  let fx = t[0] - e[0], fy = t[1] - e[1], fz = t[2] - e[2];
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl; fy /= fl; fz /= fl;
  // p5 的 up 傳 (0,0,-1)；right = cross(forward, up)
  let rx = fy * -1 - fz * 0, ry = fz * 0 - fx * -1, rz = 0;
  const rl = Math.hypot(rx, ry, rz) || 1;
  rx /= rl; ry /= rl; rz /= rl;
  // upScreen = cross(forward, right) → 世界 +z 在畫面上方
  const ux = fy * rz - fz * ry;
  const uy = fz * rx - fx * rz;
  const uz = fx * ry - fy * rx;
  const R = 132;
  const ce = Math.sqrt(Math.max(0, 1 - ECLIPSE.el * ECLIPSE.el));
  const ex = Math.cos(ECLIPSE.az) * ce * R - e[0];
  const ey = Math.sin(ECLIPSE.az) * ce * R - e[1];
  const ez = ECLIPSE.el * R - e[2];
  const depth = ex * fx + ey * fy + ez * fz;
  if (depth <= 0.1) return { uv: [0.5, 0.5], r: 0.0, vis: 0 };
  const thf = Math.tan(PI / 6), aspect = width / height;
  const ndcX = (ex * rx + ey * ry + ez * rz) / (depth * thf * aspect);
  const ndcY = (ex * ux + ey * uy + ez * uz) / (depth * thf);
  const r = 0.5 * (ECLIPSE.body / depth) / thf;
  return { uv: [0.5 + 0.5 * ndcX, 0.5 + 0.5 * ndcY], r, vis: 1 };
}

// 相機的世界基向量（後製天空雲層用；和 p5 camera() 同一組 eye/target/up）
function skyCamBasis() {
  if (!levi) return { fwd: [0, 1, 0], right: [1, 0, 0], up: [0, 0, 1] };
  const e = levi.camEye, t = levi.camTarget;
  let fx = t[0] - e[0], fy = t[1] - e[1], fz = t[2] - e[2];
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl; fy /= fl; fz /= fl;
  let rx = fy * -1, ry = fx, rz = 0;          // cross(forward, (0,0,-1))
  const rl = Math.hypot(rx, ry) || 1e-6;
  rx /= rl; ry /= rl;
  // upScreen = cross(forward, right) → 世界 +z 在畫面上方
  const ux = fy * rz - fz * ry;
  const uy = fz * rx - fx * rz;
  const uz = fx * ry - fy * rx;
  return { fwd: [fx, fy, fz], right: [rx, ry, rz], up: [ux, uy, uz] };
}

// 生物螢光背光暈的螢幕座標（後製柔光用；不寫 depth）
function auraScreenInfo() {
  if (!levi || !levi.pose) return { uv: [0.5, 0.5], r: 0.2, vis: 0 };
  const e = levi.camEye, t = levi.camTarget;
  let fx = t[0] - e[0], fy = t[1] - e[1], fz = t[2] - e[2];
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl; fy /= fl; fz /= fl;
  let rx = fy * -1, ry = fx, rz = 0;
  const rl = Math.hypot(rx, ry, rz) || 1e-6;
  rx /= rl; ry /= rl;
  const ux = fy * rz - fz * ry;
  const uy = fz * rx - fx * rz;
  const uz = fx * ry - fy * rx;
  const p = levi.pose;
  const ex = p.x - e[0], ey = p.y - e[1], ez = p.z + 0.6 - e[2];
  const depth = ex * fx + ey * fy + ez * fz;
  if (depth <= 0.1) return { uv: [0.5, 0.5], r: 0.2, vis: 0 };
  const thf = Math.tan(PI / 6), aspect = width / height;
  const ndcX = (ex * rx + ey * ry + ez * rz) / (depth * thf * aspect);
  const ndcY = (ex * ux + ey * uy + ez * uz) / (depth * thf);
  const r = 0.5 * (2.7 / depth) / thf;
  return { uv: [0.5 + 0.5 * ndcX, 0.5 + 0.5 * ndcY], r, vis: 1 };
}

// ---------------------------------------------------------------------------
// p5 setup
// ---------------------------------------------------------------------------
function setup() {
  // 檢查模型資料（data/leviathan.js 應該在這裡之前就載好了）
  if (!window.LEVIATAN || !LEVIATAN.parts || !LEVIATAN.parts.length) {
    showFatal("模型資料 data/leviathan.js 載入失敗 — 請先執行 blender/build_leviathan.py");
    createCanvas(windowWidth, windowHeight, WEBGL);
    noLoop();
    return;
  }
  // 環境道具資料（石頭/枯樹/藤蔓變體，Blender 產生）
  if (!window.ENV_MESHES || !ENV_MESHES.groups ||
      !ENV_MESHES.groups.rocks || !ENV_MESHES.groups.rocks.length) {
    showFatal("環境資料 data/env.js 載入失敗 — 請先執行 blender/build_env.py");
    createCanvas(windowWidth, windowHeight, WEBGL);
    noLoop();
    return;
  }

  const canvas = createCanvas(windowWidth, windowHeight, WEBGL);
  canvas.parent("sketch-holder");
  // 右鍵拖曳平移：禁止瀏覽器選單
  canvas.elt.addEventListener("contextmenu", e => e.preventDefault());

  levi = new Leviathan(LEVIATAN);
  levi.shader = createShader(LEVI_VERT, LEVI_FRAG);
  levi.retainEnv = new URLSearchParams(location.search).get("geom") !== "0";   // ★human59 靜態環境保留模式（?geom=0 對照）
  // 地行獸群：預設 3 隻（?walkers=N 可改 1~5；互相保持距離出生）
  const wq = new URLSearchParams(location.search);
  const nW = Math.max(1, Math.min(5, parseInt(wq.get("walkers") || "3", 10) || 3));
  walkers = [];
  levi.walkers = walkers;                 // 讓地行獸互相看得到同伴（分散/讓位用）
  for (let i = 0; i < nW; i++) walkers.push(new GroundWalker(levi, i));   // human55：出生依序取六色（重生再輪色）

  // ── 畫質升級：場景先畫進 framebuffer，再由後製 shader 統一上質感 ──
  // framebuffer = 離屏畫布（GPU 紋理），後製 pass 會對整張畫面做泛光/色散/銳化…
  // density=2 → 以 2 倍解析度渲染再縮-down（超取樣，邊緣變平滑）；?ss=1 關、?ss=3 三倍（更鋒但更吃 GPU）
  const ssQ = new URLSearchParams(location.search).get("ss");
  ssAuto = ssQ === null;                                // ★human59：預設允許自動調整（?ss= 固定則不調）
  ssDensity = ssQ === "1" ? pixelDensity() : (ssQ === "3" ? 3 : 2);
  fbScene = createFramebuffer({
    textureFiltering: LINEAR,                          // 後製縮放時較平順
    density: ssDensity,
    antialias: false,                                  // ★human61：關 MSAA → depth texture 才真的可取樣（SSAO/DOF 用；AA 交給 2× 超取樣＋FXAA）
    depthFormat: FLOAT,
  });
  postShader = createShader(POST_VERT, POST_FRAG);
  // ★human65：天空雲層改在世界座標的 shader 裡程序生成（見 post.js），
  //   不再需要預先烘焙 768×384 紋理 → 啟動更快、鏡頭轉動時雲也不會滑動。
  // ?post=0 可關閉後製（A/B 比較用）；?flipy=0/1 校正 framebuffer 上下方向
  const pq = new URLSearchParams(location.search);
  postOn = pq.get("post") !== "0";
  if (pq.has("flipy")) flipY = pq.get("flipy") === "1" ? 1.0 : 0.0;
  if (pq.get("fx") === "0") fxOn = false;   // 後製效果全關（只留純取樣）
  postDebug = parseFloat(pq.get("depthdbg") || "0") || 0;   // 1=深度、2=AO（除錯）

  // HUD：頂點/面數（模型 + 深海環境的即時總計）
  let tv = 0, tf = 0;
  for (const pt of levi.parts) { tv += pt.base.length / 3; tf += pt.faces.length / 3; }
  document.getElementById("stat-verts").textContent = tv.toLocaleString();
  document.getElementById("stat-polys").textContent = tf.toLocaleString();

  // 版本徽章：磁碟版 BUILD_TAG vs 實際載入的 LEVI_BUILD → 不符＝瀏覽器吃到舊快取/Service Worker
  const bv = document.getElementById("stat-build-v");
  if (bv) {
    if (typeof LEVI_BUILD === "string" && LEVI_BUILD === window.BUILD_TAG) {
      bv.textContent = LEVI_BUILD.replace("human", "v") + " ✓";
    } else {
      bv.textContent = (window.BUILD_TAG || "?") + " ⚠腳本過期";
      document.getElementById("stat-build").style.borderColor = "#ff5a5a";
      bv.style.color = "#ff5a5a";
      if (DBG) evlog("stale", "tag=" + window.BUILD_TAG +
        "&levi=" + (typeof LEVI_BUILD !== "undefined" ? LEVI_BUILD : "none"));
      console.warn("[build] 腳本版本不符：index=" + window.BUILD_TAG +
        " leviathan=" + (typeof LEVI_BUILD !== "undefined" ? LEVI_BUILD : "none") +
        " → 請 Cmd+Shift+R 強制重載");
    }
  }

  wireUI();

  // 支援網址參數設定初始狀態（例：?shade=glow&cam=head&speed=2.5&yaw=1.5）
  const q = new URLSearchParams(location.search);
  refreshAspectCamScale();   // human75：直向窄畫面先套用相機距離倍率（?dist= 仍可明確覆寫）
  if (q.get("shade")) setShade(q.get("shade"));
  if (q.get("cam")) setCam(q.get("cam"));
  if (q.get("env")) setEnv(q.get("env"), { silent: true });
  for (const key of ["speed", "spine", "wing", "belly", "tent", "bio", "abs"]) {
    if (q.has(key)) setSlider(key, parseFloat(q.get(key)));
  }
  // ?flash=N 強制固定紅色閃電亮度 0~1（除錯/截圖用）
  if (q.has("flash")) flashFixed = Math.max(0, Math.min(1, parseFloat(q.get("flash")) || 0));
  // ?hunt=1 → 開場立即發動捕食（自動鎖定最近的一隻）；?burst=1 → 原地放一團爆點
  if (q.get("hunt")) levi.startHunt(walkers);
  if (q.get("burst")) levi.spawnBurst(levi.pose.x, levi.pose.y, levi.pose.z);
  // ?meals=N → 預設進食數（human55：只影響 HUD 計數，人形化已鎖 0）
  if (q.has("meals")) levi.meals = Math.max(0, parseInt(q.get("meals"), 10) || 0);
  // ?mut=red:2,blue:1 → 預設六器官等級（human71 除錯/截圖用；key 見 MUT_DEFS，上限 Ⅴ）
  if (q.has("mut")) {
    const MUT_IDX = Object.fromEntries(MUT_DEFS.map((d, i) => [d.key, i]));
    for (const seg of q.get("mut").split(",")) {
      const [k, v] = seg.split(":");
      if (k && k in MUT_IDX) levi.muts[MUT_IDX[k]] = Math.max(0, Math.min(5, parseInt(v, 10) || 0));
    }
  }
  // human71：自主同化預設開啟（一般觀眾不用按 F）；除錯/重現參數預設關閉，
  // ?auto=1 可強制開啟、?auto=0 可強制關閉；?autodelay=N 調整開場觀察秒數。
  const autoQ = q.get("auto");
  const autoDebug = q.has("dbg") || q.has("roamsec") || q.has("hunt") ||
                    q.has("swallow") || q.has("mut") || q.has("meals");
  const autoOn = autoQ === "1" ? true : autoQ === "0" ? false : !autoDebug;
  const autoDelay = q.has("autodelay") ? Math.max(0, parseFloat(q.get("autodelay")) || 0) : 6;
  levi.setAutoEvo(autoOn, { delay: autoDelay });
  syncAutoUI();
  // ?swallow=1 → 開場就讓「離利維坦最近的一隻」開始被吞；?swallow=hold → 凍結在半路（截圖用）
  if (q.get("swallow")) {
    let w0 = walkers[0], bd = 1e9;
    for (const w of walkers) {
      if (w.eaten) continue;
      const d = Math.hypot(w.x - levi.pose.x, w.y - levi.pose.y);
      if (d < bd) { bd = d; w0 = w; }
    }
    if (w0) {
      w0.eatenBy(levi);
      if (q.get("swallow") === "hold" && w0.swallow) {
        w0.swallow.t = 0.64;              // k≈0.75 → 位移 56%、縮到 ~47%
        w0.swallow.hold = true;           // updateSwallow 釘住不前進
      }
    }
  }
  // ?bolt=x,y → 強制閃電劈在指定位置（除錯/截圖用；不設就是隨機）
  if (q.has("bolt")) {
    const [bx, by] = q.get("bolt").split(",").map(Number);
    if (isFinite(bx) && isFinite(by)) levi.forcedBolt = { x: bx, y: by };
  }
  // 除錯用：?roamsec=N → 先同步跑 N 秒漫遊（固定步長，headless 也能重現路徑）
  if (q.has("roamsec")) {
    const n = parseFloat(q.get("roamsec")) || 0;
    for (let s = 0; s < n; s += 0.05) {
      levi.roam(params, 0.05);
      for (const w of walkers) w.update(0.05, s);   // 地行獸也同步預跑（走路驗證用）
    }
    camSnap = true;   // 相機直接跳到生物目前位置
  }
  if (q.has("yaw")) camState.yaw = parseFloat(q.get("yaw"));
  if (q.has("pitch")) camState.pitch = parseFloat(q.get("pitch"));
  if (q.has("dist")) camState.dist = parseFloat(q.get("dist"));
  frameRate(60);
  // human75：把目前環境／視角／音效／提示同步到新 UI（HTML 若被舊快取影響也能對上）
  setEnv(env, { silent: true });
  syncCamUI();
  syncSoundUI();
  syncFullscreenUI();
  syncHintForPointer();
  syncTourGap();
  // human71b：預熱 AudioContext（實測 new AudioContext() ~60ms）；成本留在載入期，
  //   避免第一次自主狩獵聲音在動畫中同步建立造成 80ms 掉幀。不能/不該出聲時 gate() 會靜默。
  if (window.SFX && typeof SFX.prewarm === "function") SFX.prewarm();
  if (window.SFX && typeof SFX.ambient === "function") SFX.ambient(env);
  // human71b：載入完成 → 撤掉載入監看（若剛才慢載入已顯示提示，一併收掉）
  window.__bootOK = true;
  clearTimeout(window.__bootWatch);
  if (window.__bootWatchFired) {
    const le = document.getElementById("load-error");
    if (le) le.hidden = true;
  }
  console.log(`[setup] walkers=${walkers.length} meals=${levi.meals} env=${env}`);  // 除錯：初始狀態
}

// 以名稱切換着色模式（面板已刪 → 直接改狀態；不合法的值維持原模式）
function setShade(name) {
  if (!["skin", "wire", "glow"].includes(name)) return;
  shadeMode = name;
}

// 以名稱切換環境（深海 ↔ 逆世界；直接改狀態 + 重算要畫的物件/配色 + 同步 UI/氛圍音）
function setEnv(name, opts = {}) {
  if (name !== "sea" && name !== "up") return;
  const prev = env;
  const changed = prev !== name;
  env = name;
  if (levi) {
    // 切到深海時：地行獸不在深海，進行中的追擊先收手（保留短冷卻，切回不會立刻又撲）
    if (changed && env === "sea" && levi.hunt && levi.hunt.active) {
      levi.hunt.active = false;
      levi.hunt.walker = null;
      levi.hunt.auto = false;
      levi.hunt.cd = Math.max(levi.hunt.cd, 1.5);
    }
    levi.setEnv(env);
    if (changed && typeof levi.setLure === "function") levi.lure = null;
  }
  if (changed) {
    flashV = 0; flashT = -1;
    flashNext = env === "up" ? 2.2 + Math.random() * 2.4 : 4;
    const layer = document.getElementById("fx-layer");
    if (layer) layer.innerHTML = "";          // 切換世界時清掉上一世界的殘影
  }
  lastEvoSig = "";
  syncAutoUI();
  const btn = document.getElementById("btn-env");
  if (btn) {
    btn.textContent = env === "sea" ? "深海" : "逆世界";
    btn.dataset.env = env;
    btn.classList.toggle("is-sea", env === "sea");
    btn.title = `B 切換環境（目前：${env === "sea" ? "深海" : "逆世界"}）`;
  }
  const st = document.getElementById("stat-env");
  if (st) st.textContent = env === "sea" ? "深海" : "逆世界";
  document.body.dataset.env = env;
  if (window.SFX && typeof SFX.ambient === "function") SFX.ambient(env);
  if (!opts.silent && changed) {
    huntMsg(env === "sea" ? "環境 · 深海（點水面或海床可引導）" : "環境 · 逆世界（點甲獸可鎖定捕食）");
  } else if (!opts.silent && !changed) {
    huntMsg(env === "sea" ? "目前已在深海" : "目前已在逆世界");
  }
}

function toggleEnv() {
  setEnv(env === "up" ? "sea" : "up");
}

// 以名稱切換攝影機模式（面板已刪 → 直接改狀態 + 同步 HUD 視角文字）
function setCam(name, opts = {}) {
  if (!(name in CAM_LABELS)) return;           // 不合法的值維持原模式
  camMode = name;
  camSnap = true;                              // 切換瞬間先跳到位，再柔和追蹤
  panUntil = 0;                                // 重新開始自動追蹤生物
  camState.yaw = (name === "orbit") ? lastAbsYaw : 0;   // follow/head：yaw 變成相對偏移
  // human75：切換視角時把距離帶回該模式預設，避免「頭部特寫 3.4」殘留到自由軌道
  // （URL ?dist= 在 setup 較晚才套用；導覽卡也會在 setCam 後自己指定距離。）
  camState.dist = camDist((name === "orbit") ? 9.4 : (name === "follow") ? 9.5 : 3.4);
  syncCamUI();
  if (opts.announce) huntMsg("視角 · " + CAM_LABELS[camMode]);
}

function syncCamUI() {
  const lbl = document.getElementById("view-mode-label");
  if (lbl) lbl.textContent = CAM_LABELS[camMode] || camMode;
  const btn = document.getElementById("btn-cam");
  if (btn) {
    btn.classList.toggle("mode-follow", camMode === "follow");
    btn.classList.toggle("mode-head", camMode === "head");
    btn.title = `C 切換視角（目前：${CAM_LABELS[camMode] || camMode}）`;
  }
}

function cycleCam() {
  const order = ["orbit", "follow", "head"];
  setCam(order[(order.indexOf(camMode) + 1) % order.length], { announce: true });
}

// 依名稱設定參數（面板已刪 → 直接寫 params；HUD 頻率數字一併同步）
function setSlider(key, val) {
  params[key] = val;
  if (key === "speed") {
    document.getElementById("stat-freq").textContent = val + "x";
  }
}

// ---------------------------------------------------------------------------
// UI 接線：按鈕、導覽卡、音效／全螢幕狀態、畫布 Pointer Events
// ---------------------------------------------------------------------------
function syncSoundUI() {
  const btnSound = document.getElementById("btn-sound");
  if (!btnSound) return;
  const muted = !!(typeof SFX !== "undefined" && SFX.muted);
  btnSound.textContent = muted ? "靜音" : "音效";
  btnSound.classList.toggle("muted", muted);
  btnSound.title = muted ? "M 音效（目前靜音）" : "M 音效（目前開啟）";
}

function toggleSound() {
  if (typeof SFX === "undefined") return;
  SFX.toggle();
  syncSoundUI();
  huntMsg(SFX.muted ? "音效 · 已靜音" : "音效 · 已開啟（含環境氛圍與遠雷）");
}

// 觸控裝置與滑鼠顯示不同操作提示（桌機保留完整快捷鍵）
function syncHintForPointer() {
  const el = document.getElementById("hud-hint");
  if (!el) return;
  const coarse = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
  el.textContent = coarse
    ? "單指環視 · 雙指縮放 · 點利維坦共鳴 · 點水面／地面引導 · 點甲獸捕食"
    : "拖曳環視 · 右鍵平移 · 滾輪縮放 · 點利維坦共鳴 · 點水面／地面引導 · 點甲獸捕食 · T 導覽";
}

// human75：手機導覽卡浮在「實際控制列高度」上方 12px，不寫死 122px →
//   320px 窄機型控制列多折一行、或系統字體變大時也不會被按鈕壓住。
function syncTourGap() {
  const ctr = document.querySelector(".controls");
  const root = document.documentElement;
  if (!ctr || !root || !window.innerHeight) return;
  const r = ctr.getBoundingClientRect();
  if (r.height <= 0 || r.top <= 0) return;
  root.style.setProperty("--tour-gap", Math.ceil(window.innerHeight - r.top + 12) + "px");
}

function wireUI() {
  buildEvoPanel();
  const on = (id, fn) => {
    const el = document.getElementById(id);
    if (!el) return null;
    el.addEventListener("click", e => {
      fn(e);
      if (e.currentTarget && e.currentTarget.blur) e.currentTarget.blur();
    });
    return el;
  };

  on("btn-pause", () => togglePause());
  on("btn-reset", () => resetPose());
  on("btn-hunt", () => tryHunt("btn"));
  on("btn-cam", () => cycleCam());
  on("btn-env", () => toggleEnv());
  on("btn-call", () => triggerResonance("button"));
  on("btn-tour", () => toggleTour());
  on("btn-photo", () => triggerSnapshot("button"));
  on("btn-full", () => toggleFullscreen());
  on("btn-hide", () => toggleUiHidden());

  // human71：自主同化開關（按鈕／E 鍵）；狀態文字同步到 tech panel 與同化面板
  on("btn-auto", () => {
    if (levi && levi.autoEvo) {
      levi.setAutoEvo(!levi.autoEvo.enabled);
      syncAutoUI();
    }
  });
  on("btn-sound", () => toggleSound());

  // human75：導覽卡按鈕、隱藏介面時的恢復入口
  on("tour-prev", () => prevTourStep());
  on("tour-next", () => nextTourStep());
  on("tour-exit", () => endTour(false));
  on("ui-restore", () => setUiHidden(false));

  // 全螢幕狀態同步（Esc 或瀏覽器 UI 退出時按鈕文字要跟著還原）
  document.addEventListener("fullscreenchange", syncFullscreenUI);
  document.addEventListener("webkitfullscreenchange", syncFullscreenUI);

  // 觸控裝置提示文字（媒體查詢變化時也更新：接滑鼠的平板等）
  const mqCoarse = window.matchMedia ? window.matchMedia("(pointer: coarse)") : null;
  if (mqCoarse) {
    if (mqCoarse.addEventListener) mqCoarse.addEventListener("change", syncHintForPointer);
    else if (mqCoarse.addListener) mqCoarse.addListener(syncHintForPointer);
  }

  // human75：滑鼠／觸控／手寫筆統一的畫布操作（不再用 p5 全域 mousePressed 等，避免雙重觸發）
  const cv = document.querySelector("#sketch-holder canvas");
  if (cv) wireCanvasInput(cv);
  // 說明列的滑鼠提示（setup 尾端還會再呼叫，確保 p5 就緒）
  syncSoundUI();
  syncHintForPointer();
  syncTourGap();
}

function togglePause() {
  paused = !paused;
  const btn = document.getElementById("btn-pause");
  if (btn) {
    btn.textContent = paused ? "繼續" : "暫停";
    btn.classList.toggle("on", paused);
    btn.setAttribute("aria-pressed", paused ? "true" : "false");
  }
}

function resetPose() {
  Object.assign(camState, camDefaults);
  camState.dist = camDist(camDefaults.dist);   // human75：直向窄畫面維持相同構圖
  if (levi) levi.resetPose();     // 生物回到出生點（human71：保留六器官等級，自主同化重新觀察）
  for (const w of walkers) w.resetPose(); // 地行獸也回出生點（清除被吃狀態）
  lastAbsYaw = camDefaults.yaw;
  panUntil = 0;
  simT = 0;
  lastEvoSig = "";
  const layer = document.getElementById("fx-layer");
  if (layer) layer.innerHTML = "";
  syncAutoUI();
}

// ---------------------------------------------------------------------------
// 攝影機：球座標環繞目標點，三種模式只差「目標點在哪 / yaw 怎麼算」
//   orbit  自由環視：目標軟跟生物（平移後 6 秒不干擾），yaw 完全由使用者
//   follow 跟隨追蹤：鏡頭追在正後方，yaw = π−heading + 使用者偏移
//   head   頭部特寫：鏡頭在頭的正前方回望，yaw = −heading + 使用者偏移
// ---------------------------------------------------------------------------
function applyCamera(p) {
  const c = camState;
  const P = levi ? levi.pose : { x: 0, y: 0, z: -4, heading: 0 };
  let goal = null;
  let absYaw = c.yaw;                       // 「絕對」球座標 yaw

  if (camMode === "orbit") {
    if (levi && millis() > panUntil) {
      goal = { tx: P.x, ty: P.y, tz: P.z + 0.1 };   // 軟跟著生物
    }
  } else if (camMode === "follow") {
    if (levi && millis() > panUntil) goal = { tx: P.x, ty: P.y, tz: P.z + 0.4, dist: camDist(9.5) };
    absYaw = Math.PI - P.heading + c.yaw;   // 站在生物正後方 + 使用者偏移
  } else if (camMode === "head") {
    if (levi && millis() > panUntil) {
      const h = levi.headWorld(simT);
      goal = { tx: h[0], ty: h[1], tz: h[2], dist: camDist(3.4) };
    }
    absYaw = -P.heading + c.yaw;            // 正前方回望臉 + 使用者偏移
  }

  if (goal) {
    if (camSnap) {
      // 切換視角的瞬間：直接跳到位
      c.tx = goal.tx; c.ty = goal.ty; c.tz = goal.tz;
      if (goal.dist) c.dist = goal.dist;    // 距離只在切換時校正（滾輪仍可自由縮放）
      camSnap = false;
    } else {
      const k = camMode === "orbit" ? 0.06 : 0.15;   // 跟隨追得緊一點
      c.tx += (goal.tx - c.tx) * k;
      c.ty += (goal.ty - c.ty) * k;
      c.tz += (goal.tz - c.tz) * k;
    }
  } else {
    camSnap = false;
  }

  const r = c.dist * Math.cos(c.pitch);
  const eye = [
    c.tx + r * Math.sin(absYaw),
    c.ty + r * Math.cos(absYaw),
    c.tz + c.dist * Math.sin(c.pitch),
  ];
  lastAbsYaw = absYaw;
  if (levi) levi.setCamEye(eye[0], eye[1], eye[2], c.tx, c.ty, c.tz);  // 着色器視線 + 線寬換算用
  // 注意：p5 的攝影機有 y-flip，要讓世界 +z 出現在螢幕上方，up 要傳 (0,0,-1)
  p.camera(eye[0], eye[1], eye[2], c.tx, c.ty, c.tz, 0, 0, -1);
}

// ---------------------------------------------------------------------------
// human75：畫布投影／射線 → 直接點擊互動（滑鼠、觸控、手寫筆統一 Pointer Events）
//   投影與 p5 攝影機同一組 eye/target、垂直 FOV = PI/3；螢幕 y 向下。
// ---------------------------------------------------------------------------
function fxLayer() { return document.getElementById("fx-layer"); }

function canvasPointFromEvent(e, cv) {
  const el = cv || document.querySelector("#sketch-holder canvas");
  if (!el) return { x: 0, y: 0 };
  const rect = el.getBoundingClientRect();
  const cw = (typeof width === "number" && width) || rect.width || 1;
  const ch = (typeof height === "number" && height) || rect.height || 1;
  return {
    x: (e.clientX - rect.left) * cw / Math.max(1, rect.width),
    y: (e.clientY - rect.top) * ch / Math.max(1, rect.height),
  };
}

// 世界座標 → 螢幕像素；depth<=0 代表在鏡頭後方（不可點）
function worldToScreen(wx, wy, wz) {
  if (!levi || !levi.camEye || !levi.camTarget) return null;
  const e = levi.camEye, b = skyCamBasis();
  const vx = wx - e[0], vy = wy - e[1], vz = wz - e[2];
  const depth = vx * b.fwd[0] + vy * b.fwd[1] + vz * b.fwd[2];
  if (depth <= 0.12) return null;
  const thf = Math.tan(PI / 6), aspect = width / height;
  const ndcX = (vx * b.right[0] + vy * b.right[1] + vz * b.right[2]) / (depth * thf * aspect);
  const ndcY = (vx * b.up[0] + vy * b.up[1] + vz * b.up[2]) / (depth * thf);
  const sx = (0.5 + 0.5 * ndcX) * width;
  const sy = (0.5 - 0.5 * ndcY) * height;      // p5 螢幕 y 向下；up 在 NDC +y
  return {
    x: sx, y: sy, depth,
    pxPerUnit: (height * 0.5) / (depth * thf),
    visible: sx > -120 && sx < width + 120 && sy > -120 && sy < height + 120,
  };
}

// 螢幕像素 → 世界射線（單位方向）
function screenRay(mx, my) {
  if (!levi || !levi.camEye || !levi.camTarget) return null;
  const e = levi.camEye, b = skyCamBasis();
  const thf = Math.tan(PI / 6), aspect = width / height;
  const nx = (mx / width) * 2 - 1;
  const ny = 1 - (my / height) * 2;
  let dx = b.fwd[0] + b.right[0] * nx * thf * aspect + b.up[0] * ny * thf;
  let dy = b.fwd[1] + b.right[1] * nx * thf * aspect + b.up[1] * ny * thf;
  let dz = b.fwd[2] + b.right[2] * nx * thf * aspect + b.up[2] * ny * thf;
  const l = Math.hypot(dx, dy, dz) || 1;
  return { ox: e[0], oy: e[1], oz: e[2], dx: dx / l, dy: dy / l, dz: dz / l };
}

// 點到利維坦了嗎？（身體中心＋頭＋尾三段投影，半徑依透視距離換算）
function pickCreature(mx, my) {
  if (!levi || !levi.pose) return false;
  const P = levi.pose;
  const fx = -Math.sin(P.heading), fy = Math.cos(P.heading);
  const h = (typeof levi.headWorld === "function") ? levi.headWorld(simT) : [P.x + fx * 2.5, P.y + fy * 2.5, P.z];
  const pts = [
    { w: [P.x, P.y, P.z + 0.2], r: 2.05 },
    { w: [h[0], h[1], h[2]], r: 1.15 },
    { w: [P.x - fx * 1.9, P.y - fy * 1.9, P.z + 0.15], r: 1.35 },
  ];
  for (const c of pts) {
    const s = worldToScreen(c.w[0], c.w[1], c.w[2]);
    if (!s) continue;
    const rr = Math.max(28, c.r * s.pxPerUnit);
    if (Math.hypot(mx - s.x, my - s.y) <= rr) return true;
  }
  return false;
}

// 點到哪隻地行獸？（只挑沒被吃、沒被吞、最近的；深海沒有）
function pickWalker(mx, my, slack = 1) {
  if (env !== "up" || !walkers || !walkers.length) return null;
  let best = null, bestD = 1;
  for (const w of walkers) {
    if (!w || w.eaten || w.swallow) continue;
    const s = worldToScreen(w.x, w.y, w.z + 0.32);
    if (!s || !s.visible) continue;
    const rr = Math.max(28, 1.35 * s.pxPerUnit) * slack;
    const d = Math.hypot(mx - s.x, my - s.y) / rr;
    if (d <= 1 && d < bestD) { bestD = d; best = w; }
  }
  return best;
}

// 點空白處 → 引導點：先試海床（真正的地面高度），射線太水平就取水中一點
function screenToGuidePoint(mx, my) {
  const ray = screenRay(mx, my);
  if (!ray) return null;
  if (ray.dz < -0.015) {
    let plane = -11.2, hit = null;
    for (let i = 0; i < 3; i++) {
      const t = (plane - ray.oz) / ray.dz;
      if (!(t > 0.4 && t < 85)) break;
      const hx = ray.ox + ray.dx * t, hy = ray.oy + ray.dy * t;
      if (Math.hypot(hx, hy) > 27) break;
      const zf = (levi && typeof levi.floorZ === "function" ? levi.floorZ(hx, hy) : -11.2) + 0.06;
      if (Math.abs(zf - plane) < 0.07) { hit = { x: hx, y: hy, z: zf, kind: "ground" }; break; }
      plane = zf;
    }
    if (hit) return hit;
  }
  if (ray.dz > 0.30) return null;               // 明顯朝天空 → 不放置
  const dist = Math.max(4.6, Math.min(13.5, camState.dist || 9.4));
  let px = ray.ox + ray.dx * dist, py = ray.oy + ray.dy * dist, pz = ray.oz + ray.dz * dist;
  const rr = Math.hypot(px, py);
  if (rr > 23) { const k = 23 / rr; px *= k; py *= k; }
  pz = Math.max(-8.6, Math.min(-2.8, pz));
  return { x: px, y: py, z: pz, kind: "water" };
}

function creatureScreenPos() {
  if (!levi || !levi.pose) return null;
  const P = levi.pose;
  return worldToScreen(P.x, P.y, P.z + 0.35);
}

function panForScreenX(x) {
  const w = (typeof width === "number" && width) ? width : 1;
  return Math.max(-0.65, Math.min(0.65, (x / w - 0.5) * 1.25));
}

function spawnSonarFx(x, y, envName, scale = 1) {
  const layer = fxLayer();
  if (!layer) return;
  const el = document.createElement("div");
  el.className = "fx-sonar " + (envName === "sea" ? "is-sea" : "is-up");
  el.style.left = x.toFixed(1) + "px";
  el.style.top = y.toFixed(1) + "px";
  el.style.setProperty("--s", Math.max(0.7, Math.min(2.1, scale)).toFixed(2));
  el.innerHTML = "<span></span><span></span><span></span>";
  layer.appendChild(el);
  setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 1900);
}

function spawnBeaconFx(x, y, envName) {
  const layer = fxLayer();
  if (!layer) return;
  const el = document.createElement("div");
  el.className = "fx-beacon " + (envName === "sea" ? "is-sea" : "is-up");
  el.style.left = x.toFixed(1) + "px";
  el.style.top = y.toFixed(1) + "px";
  el.innerHTML = '<i class="pulse"></i><i class="pulse"></i><i class="pulse"></i><i class="core"></i>';
  layer.appendChild(el);
  setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 2800);
}

// 共鳴（點利維坦／Q／共鳴按鈕）：實際吼聲＋身體柔光波＋屏幕聲納漣漪；逆世界還會驚嚇附近甲獸
function triggerResonance(source = "button") {
  if (!levi) return;
  if (paused) { huntMsg("先解除暫停才能共鳴"); return; }
  resonanceCount++;
  if (typeof levi.resonancePulse === "function") levi.resonancePulse(env);
  if (env === "up") {
    for (const w of walkers) {
      if (w && !w.eaten && !w.swallow) w.startleT = 1.5 + Math.random() * 0.5;
    }
  }
  const s = creatureScreenPos();
  if (s) {
    const sc = Math.max(0.75, Math.min(1.9, s.pxPerUnit / 78));
    spawnSonarFx(s.x, s.y, env, sc);
  }
  if (window.SFX) {
    try {
      if (typeof SFX.roar === "function") {
        SFX.roar(env === "sea"
          ? { dur: 1.5, f0: 92, f1: 46, amp: 0.30 }
          : { dur: 1.05, f0: 132, f1: 58, amp: 0.34 });
      }
      if (typeof SFX.sonar === "function") {
        SFX.sonar({ freq: env === "sea" ? 587.33 : 783.99, amp: 0.07, dur: 1.35, pan: panForScreenX(s ? s.x : width * 0.5) });
      }
    } catch (err) {}
  }
  const btn = document.getElementById("btn-call");
  if (btn) {
    btn.classList.remove("struck"); void btn.offsetWidth; btn.classList.add("struck");
    setTimeout(() => btn.classList.remove("struck"), 700);
  }
  huntMsg(env === "up" ? "共鳴 · 地行獸受驚" : "共鳴 · 深海回聲");
  evlog("resonate", "src=" + source + "&env=" + env);
}

// 聲納／引導信標：點空白水面或地面（12 秒內利維坦會轉向游過去）
function placeBeacon(mx, my) {
  if (!levi || typeof levi.setLure !== "function") return false;
  const p = screenToGuidePoint(mx, my);
  if (!p) return false;
  const depthZ = p.kind === "water" ? Math.max(-8.0, Math.min(-3.4, p.z)) : null;
  levi.setLure(p.x, p.y, p.z, 12, depthZ);
  spawnBeaconFx(mx, my, env);
  if (window.SFX && typeof SFX.sonar === "function") {
    SFX.sonar({ freq: env === "sea" ? 880 : 987.77, amp: 0.042, dur: 0.9, pan: panForScreenX(mx) });
  }
  huntMsg(env === "sea" ? "聲納信標 · 引導利維坦前往" : "引導信標 · 引導利維坦前往");
  evlog("beacon", "kind=" + p.kind + "&x=" + p.x.toFixed(1) + "&y=" + p.y.toFixed(1));
  return true;
}

// 一次點擊（沒有拖曳）的優先順序：甲獸 → 捕食；利維坦 → 共鳴；空白 → 信標
function handleCanvasTap(mx, my, pointerType) {
  if (!levi) return;
  const slack = (pointerType === "touch" || pointerType === "pen") ? 1.25 : 1.0;
  const w = pickWalker(mx, my, slack);
  if (w) { tryHuntTarget(w, "tap"); return; }
  if (pickCreature(mx, my)) { triggerResonance("tap"); return; }
  if (placeBeacon(mx, my)) return;
  huntMsg("點利維坦共鳴 · 點甲獸捕食 · 點水面或地面引導");
}

function updateHoverCursor(cv, clientX, clientY) {
  if (!cv || !levi) return;
  const p = canvasPointFromEvent({ clientX, clientY }, cv);
  const hit = pickWalker(p.x, p.y, 1.0) || pickCreature(p.x, p.y);
  cv.style.cursor = hit ? "pointer" : "grab";
}

// ---- 畫布 Pointer Events：單指／左鍵環視、雙指捏合縮放、右／中鍵平移、輕點互動 ----
function resetPointerState() {
  activePointers.clear();
  pointerDrag = null;
  pinch = null;
  const cv = document.querySelector("#sketch-holder canvas");
  if (cv) { cv.classList.remove("dragging"); cv.style.cursor = ""; }
}

function pinchDistance() {
  if (activePointers.size < 2) return null;
  const pts = Array.from(activePointers.values());
  return {
    d: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
    cx: (pts[0].x + pts[1].x) * 0.5,
    cy: (pts[0].y + pts[1].y) * 0.5,
  };
}

function wireCanvasInput(cv) {
  cv.addEventListener("pointerdown", onCanvasPointerDown);
  cv.addEventListener("pointermove", onCanvasPointerMove);
  cv.addEventListener("pointerup", onCanvasPointerUp);
  cv.addEventListener("pointercancel", onCanvasPointerCancel);
  cv.addEventListener("pointerleave", onCanvasPointerLeave);
  cv.addEventListener("wheel", onCanvasWheel, { passive: false });
  cv.addEventListener("contextmenu", e => e.preventDefault());   // 右鍵拖曳平移：禁止瀏覽器選單
  cv.addEventListener("dragstart", e => e.preventDefault());
  window.addEventListener("blur", resetPointerState);
}

function onCanvasPointerDown(e) {
  const cv = e.currentTarget;
  if (e.pointerType === "mouse" && e.button !== 0 && e.button !== 1 && e.button !== 2) return;
  try { cv.setPointerCapture(e.pointerId); } catch (err) {}
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
  lastPointerState = e.pointerType;
  if (activePointers.size === 1) {
    const mode = (e.pointerType === "mouse" && e.button !== 0) ? "pan" : "rot";
    pointerDrag = {
      id: e.pointerId, mode, x: e.clientX, y: e.clientY,
      sx: e.clientX, sy: e.clientY, t0: performance.now(), moved: 0, type: e.pointerType,
    };
    pinch = null;
  } else {
    pointerDrag = null;            // 多指手勢不算點擊、也不再環視，只做捏合縮放
    pinch = pinchDistance();
  }
  cv.classList.add("dragging");
  if (e.cancelable) e.preventDefault();   // 阻止觸控選字／中鍵自動捲動；touch-action:none 另外擋手勢
}

function onCanvasPointerMove(e) {
  const cv = e.currentTarget;
  if (!activePointers.has(e.pointerId)) {
    if (e.pointerType === "mouse" && activePointers.size === 0) updateHoverCursor(cv, e.clientX, e.clientY);
    return;
  }
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
  if (activePointers.size >= 2) {
    const now = pinchDistance();
    if (now && pinch && pinch.d > 4 && now.d > 4) {
      // 雙指張開（距離變大）→ 靠近（dist 變小）
      camState.dist = Math.max(2.2, Math.min(30, camState.dist * (pinch.d / now.d)));
    }
    pinch = now;
    if (e.cancelable) e.preventDefault();
    return;
  }
  if (!pointerDrag || pointerDrag.id !== e.pointerId) return;
  const dx = e.clientX - pointerDrag.x, dy = e.clientY - pointerDrag.y;
  pointerDrag.x = e.clientX; pointerDrag.y = e.clientY;
  pointerDrag.moved += Math.hypot(dx, dy);
  const sens = pointerDrag.type === "touch" ? 1.15 : 1.0;
  const c = camState;
  if (pointerDrag.mode === "rot") {
    c.yaw -= dx * 0.0052 * sens;
    c.pitch = Math.max(-1.45, Math.min(1.45, c.pitch + dy * 0.0048 * sens));
  } else {
    // 平移方向跟著攝影機目前的水平朝向（跟隨／頭部特寫也正確）；6 秒內不自動追蹤
    const ang = lastAbsYaw;
    const rx = Math.cos(ang), ry = -Math.sin(ang);
    const sc = c.dist * 0.0016;
    c.tx -= rx * dx * sc; c.ty -= ry * dx * sc;
    c.tz += dy * sc;
    panUntil = millis() + 6000;
  }
  if (e.cancelable) e.preventDefault();
}

function onCanvasPointerUp(e) {
  const cv = e.currentTarget;
  if (!activePointers.has(e.pointerId)) return;
  const drag = (pointerDrag && pointerDrag.id === e.pointerId) ? pointerDrag : null;
  const wasOnly = activePointers.size === 1;
  activePointers.delete(e.pointerId);
  try { cv.releasePointerCapture(e.pointerId); } catch (err) {}
  if (activePointers.size === 0) {
    pointerDrag = null;
    pinch = null;
    cv.classList.remove("dragging");
    if (drag && wasOnly) {
      const elapsed = performance.now() - drag.t0;
      if (drag.moved <= 9 && elapsed <= 700) {
        const p = canvasPointFromEvent(e, cv);
        handleCanvasTap(p.x, p.y, drag.type);          // 沒拖動 → 視為點擊／輕點
      }
    }
    if (e.pointerType === "mouse") updateHoverCursor(cv, e.clientX, e.clientY);
  } else {
    pointerDrag = null;            // 還有手指在畫面上 → 等全部離開才算結束
    pinch = pinchDistance();
  }
  if (e.cancelable) e.preventDefault();
}

function onCanvasPointerCancel(e) {
  const cv = e.currentTarget;
  if (!activePointers.has(e.pointerId)) return;
  activePointers.delete(e.pointerId);
  try { cv.releasePointerCapture(e.pointerId); } catch (err) {}
  if (activePointers.size === 0) {
    pointerDrag = null; pinch = null;
    cv.classList.remove("dragging");
  } else {
    pointerDrag = null; pinch = pinchDistance();
  }
}

function onCanvasPointerLeave(e) {
  if (e.pointerType === "mouse" && activePointers.size === 0 && e.currentTarget) {
    e.currentTarget.style.cursor = "";
  }
}

function onCanvasWheel(e) {
  if (e.target !== e.currentTarget) return;
  e.preventDefault();
  let dy = e.deltaY;
  if (e.deltaMode === 1) dy *= 16;
  else if (e.deltaMode === 2) dy *= ((typeof height === "number" && height) || 800);
  const k = e.ctrlKey ? 0.007 : 0.0014;        // 觸控板 pinch 送的是 ctrl+wheel，步幅較小
  camState.dist = Math.max(2.2, Math.min(30, camState.dist * Math.exp(dy * k)));
}

// ---------------------------------------------------------------------------
// 捕食事件的 HUD 提示（leviathan.js / walker.js 會呼叫這個全域函式）
// ---------------------------------------------------------------------------
let huntMsgTimer = null;
function huntMsg(text) {
  console.log("[hunt]", text);          // 主控台留一份事件紀錄（除錯用）
  const el = document.getElementById("hunt-msg");
  if (!el) return;
  el.textContent = text;
  el.classList.add("show");
  clearTimeout(huntMsgTimer);
  huntMsgTimer = setTimeout(() => el.classList.remove("show"), 2400);
}

// human71：六器官線稿圖示（標本帳頁用；單色 stroke，跟 UI 同一套 currentColor）
const MUT_GLYPHS = [
  // 脊刺：背脊骨針
  `<path d="M12 21V6"/><path d="M12 16.5 6.5 12.5M12 16.5l5.5-4M12 11.5 7.2 8M12 11.5l4.8-3.5"/>` +
  `<path d="M12 3.2 10.4 6.8h3.2Z" fill="currentColor" stroke="none"/><path d="M4.5 21h15"/>`,
  // 翼膜：蝠翼骨架與張膜
  `<path d="M2.8 8.2c3.8-2.2 7.8-2 11 1.2 2.4-2.6 4.6-3.2 7.4-3.4-1.8 3-2.8 6.2-2.5 10.8-2.6-2.4-5.2-3.2-8.4-3-2.6.1-5-.8-7.2-2.8 3.2.5 5.6-.2 7.6-1.8-2.2-.6-4.6-.8-7.9-.2Z"/>` +
  `<path d="M10.2 8.4 13 6.6M12.2 10.6 15.2 8.2M12.8 13.6 17.6 10.4"/>`,
  // 甲殼：六角板節與接縫
  `<path d="M12 2.8 19.4 6.2v6.3c0 4.1-3.1 7.1-7.4 8.7-4.3-1.6-7.4-4.6-7.4-8.7V6.2Z"/>` +
  `<path d="M4.6 10h14.8M12 2.8v18.3M8 5.9l4 4.1 4-4.1"/>`,
  // 代謝：循環與脈搏
  `<circle cx="12" cy="12" r="8.4"/><path d="M3.5 12h4.1l1.5-3.8 2.8 7.4 1.8-3.6h6.8"/>`,
  // 觸手：三束神經觸手
  `<path d="M8.6 21c-.2-3.8-2.2-5.3-1.3-8.8C8 9.9 8.3 7.6 7.4 4.5"/><path d="M12.5 21c0-3.2 1.6-4.8.8-8-.7-2.6-.5-5 .5-7.6"/>` +
  `<path d="M16.4 21c-.3-2.7 2.5-4.4 1.6-7.8"/><circle cx="7.4" cy="4.3" r="1.15" fill="currentColor" stroke="none"/>` +
  `<circle cx="13.8" cy="5.1" r="1.15" fill="currentColor" stroke="none"/><circle cx="18.1" cy="12.9" r="1" fill="currentColor" stroke="none"/>`,
  // 聲納：回聲弧與掃描線
  `<circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><path d="M7.8 16.2a6 6 0 1 1 8.4 0"/>` +
  `<path d="M5 19.4a10 10 0 1 1 14 0"/><path d="M12 12l5.9-5.9" opacity=".8"/>`,
];
const mutGlyphSVG = i =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.25" ` +
  `stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${MUT_GLYPHS[i] || ""}</svg>`;

// human71：建立右下角「深淵同化」標本帳頁（六列：線稿圖示 / 五道組織刻痕 / 羅馬等級；
//   上方另有一條 6×5 的同化量尺；不顯示大字階段名，維持深色檢體感）
function buildEvoPanel() {
  const list = document.getElementById("evo-list");
  if (!list || list.children.length) return;
  list.innerHTML = MUT_DEFS.map((d, i) =>
    `<li data-hue="${i}" style="--accent: ${d.accent.join(" ")}">` +
      `<span class="evo-glyph">${mutGlyphSVG(i)}</span>` +
      `<span class="evo-idx">${String(i + 1).padStart(2, "0")}</span>` +
      `<span class="evo-ident"><span class="evo-name">${d.name}</span><span class="evo-code">${d.code}</span></span>` +
      `<span class="evo-pips" aria-hidden="true">${"<i></i>".repeat(5)}</span>` +
      `<span class="evo-lv">—</span>` +
    `</li>`).join("");
  const scale = document.getElementById("evo-scale");
  if (scale && !scale.children.length) {
    scale.innerHTML = MUT_DEFS.map((d, i) =>
      `<span class="evo-grp" data-hue="${i}" aria-hidden="true">${"<i class=\"evo-tick\"></i>".repeat(5)}</span>`
    ).join("");
  }
}

// human71：同步「自主」按鈕、tech panel 與右下角同化帳頁（狀態/總分/六器官刻度/目前目標）
function syncAutoUI() {
  if (!levi || !levi.autoEvo) return;
  const a = levi.autoEvo;
  const label = levi.autoEvoLabel();
  const btn = document.getElementById("btn-auto");
  if (btn) {
    btn.classList.toggle("on", !!a.enabled);
    btn.setAttribute("aria-pressed", a.enabled ? "true" : "false");
    btn.title = "E 自主同化 · " + label;
  }
  const el = document.getElementById("stat-evo");
  if (el) el.textContent = label;

  const total = levi.muts.reduce((s, v) => s + Math.max(0, Math.min(5, v | 0)), 0);
  const stageEl = document.getElementById("evo-stage");
  if (stageEl) {
    stageEl.textContent = levi.autoEvoStage();
    stageEl.classList.toggle("complete", levi.autoEvoComplete());
  }
  const totalEl = document.getElementById("evo-total");
  if (totalEl) totalEl.textContent = String(total).padStart(2, "0");
  const stateText = a.enabled ? a.state : "休眠";
  const stateEl = document.getElementById("evo-state");
  if (stateEl) stateEl.textContent = stateText;

  const panel = document.getElementById("evo-panel");
  if (panel) {
    panel.dataset.state = stateText;
    panel.dataset.auto = a.enabled ? "on" : "off";
    panel.classList.toggle("is-complete", levi.autoEvoComplete());
  }

  // 目前焦點：自主鎖定目標，或手動追擊中的那隻獵物（只有這一列吃性狀微光）
  const huntHue = levi.hunt && levi.hunt.active && levi.hunt.walker && !levi.hunt.walker.eaten
    ? (levi.hunt.walker.hue | 0) : -1;
  const focusIdx = huntHue >= 0 ? huntHue
    : (a.enabled && levi.env === "up" && !levi.autoEvoComplete() && a.target >= 0 ? a.target : -1);
  const focusDef = MUT_DEFS[focusIdx];
  if (panel) panel.style.setProperty("--accent", focusDef ? focusDef.accent.join(" ") : "217 154 108");

  document.querySelectorAll("#evo-list li").forEach((li, i) => {
    const lv = Math.max(0, Math.min(5, levi.muts[i] | 0));
    li.classList.toggle("is-empty", lv === 0);
    li.classList.toggle("is-five", lv === 5);
    li.classList.toggle("is-target", i === focusIdx);
    const lvEl = li.querySelector(".evo-lv");
    if (lvEl) lvEl.textContent = MUT_ROMAN[lv];
    li.querySelectorAll(".evo-pips i").forEach((pip, j) => pip.classList.toggle("on", j < lv));
  });

  document.querySelectorAll("#evo-scale .evo-grp").forEach((grp, i) => {
    const lv = Math.max(0, Math.min(5, levi.muts[i] | 0));
    grp.classList.toggle("is-target", i === focusIdx);
    grp.querySelectorAll(".evo-tick").forEach((tick, j) => tick.classList.toggle("on", j < lv));
  });

  const targetEl = document.getElementById("evo-target");
  if (targetEl) {
    let txt = "自主同化 · 休眠";
    if (a.enabled) {
      if (levi.env !== "up") txt = "自主同化 · 深海潛伏";
      else if (levi.autoEvoComplete()) txt = "自主同化 · 完全體";
      else if (a.target >= 0 && MUT_DEFS[a.target]) {
        const nextLv = Math.min(5, (levi.muts[a.target] | 0) + 1);
        txt = `自主同化 · 鎖定 ${MUT_DEFS[a.target].name} ${MUT_ROMAN[nextLv]}`;
      } else txt = `自主同化 · ${a.state}`;
    }
    targetEl.textContent = txt;
  }
}

// ---------------------------------------------------------------------------
// human75：導覽（T／導覽按鈕）——六步非模態導覽卡，逐步操作環境、視角、共鳴與同化
// ---------------------------------------------------------------------------
const TOUR_STEPS = [
  {
    title: "風暴裡的玻璃標本",
    body: "這裡是逆世界：紅色閃電掠過荒原，三隻甲獸在礁岩間遊蕩。牠以玻璃為骨、以記憶為肉——拖曳可環視，滾輪或雙指能靠近。",
    enter() {
      setEnv("up", { silent: true });
      setCam("orbit");
      Object.assign(camState, { yaw: 1.02, pitch: -0.03, dist: camDist(10.6) });
      camSnap = true;
      flashNext = Math.min(flashNext, 1.1);
    },
  },
  {
    title: "共鳴：讓牠回應你",
    body: "點一下利維坦，或按 Q：牠會發出深淵共鳴，身體亮起一道冷光，附近的甲獸也會受驚逃開。再點水面或地面，就能放下信標引導牠游過去。",
    enter() {
      setEnv("up", { silent: true });
      setCam("follow");
      Object.assign(camState, { yaw: 0, pitch: -0.02, dist: camDist(9.5) });
      camSnap = true;
      triggerResonance("tour");
    },
  },
  {
    title: "切換環境：潛入深海",
    body: "同一個身體，兩種棲地。按 B 或「環境」切到深海：沒有甲獸、沒有自主同化，只剩低頻水壓、海雪與更長的玻璃回聲。",
    enter() {
      setEnv("sea", { silent: true });
      setCam("orbit");
      Object.assign(camState, { yaw: lastAbsYaw, pitch: -0.05, dist: camDist(9.8) });
      camSnap = true;
    },
  },
  {
    title: "六器官：用吞食寫下演化",
    body: "吞下一隻甲獸，就同化牠的性狀：脊刺、翼膜、甲殼、代謝、觸手、聲納各有五級，右下角標本帳頁會記下每一等。按 F 或點甲獸可主動捕食，E 切換自主同化。",
    highlight: true,
    enter() {
      setEnv("up", { silent: true });
      setCam("orbit");
      Object.assign(camState, { yaw: 1.05, pitch: -0.08, dist: camDist(9.3) });
      camSnap = true;
      // 若場上還有活甲獸且不在冷卻中，直接示範一次追擊（不影響導覽結束後的自主設定）
      if (levi && levi.env === "up" && !levi.hunt.active && levi.hunt.cd <= 0 &&
          walkers.some(w => w && !w.eaten && !w.swallow)) {
        levi.startHunt(walkers);
      }
    },
  },
  {
    title: "靠近：頭部與眼",
    body: "按 C 或「視角」可切換自由軌道、跟隨追蹤與頭部特寫。右鍵拖曳可平移；手機上單指環視、雙指捏合縮放。",
    enter() {
      setEnv("up", { silent: true });
      setCam("head");
      Object.assign(camState, { yaw: 0, pitch: -0.02, dist: camDist(3.4) });
      camSnap = true;
    },
  },
  {
    title: "帶走一張標本照",
    body: "按 H 隱藏介面，得到乾淨的觀察畫面；按 P 儲存一張不含介面的 PNG 標本照；按 U 進入全螢幕。準備好就開始自由探索吧。",
    enter() {
      setEnv("up", { silent: true });
      setCam("orbit");
      Object.assign(camState, { yaw: 0.98, pitch: -0.025, dist: camDist(8.2) });
      camSnap = true;
    },
  },
];

function applyTourStep(i, opts = {}) {
  const step = TOUR_STEPS[i];
  if (!step) return;
  tour.index = i;
  const count = document.getElementById("tour-count");
  const title = document.getElementById("tour-title");
  const body = document.getElementById("tour-body");
  const prev = document.getElementById("tour-prev");
  const next = document.getElementById("tour-next");
  const card = document.getElementById("tour-card");
  if (count) count.textContent = String(i + 1).padStart(2, "0") + " / " + String(TOUR_STEPS.length).padStart(2, "0");
  if (title) title.textContent = step.title;
  if (body) body.textContent = step.body;
  if (prev) prev.disabled = (i === 0);
  if (next) next.textContent = (i === TOUR_STEPS.length - 1) ? "完成導覽" : "下一步";
  const panel = document.getElementById("evo-panel");
  if (panel) panel.classList.toggle("tour-highlight", !!step.highlight);
  if (card && !opts.noAnim) {
    card.classList.remove("tour-anim"); void card.offsetWidth; card.classList.add("tour-anim");
  }
  if (!opts.manual && typeof step.enter === "function") {
    try { step.enter(); } catch (err) { console.warn("[tour] step enter failed:", err); }
  }
}

function startTour() {
  if (!levi || tour.open) return;
  if (uiHidden) setUiHidden(false, { silent: true });
  const saved = {
    auto: !!(levi.autoEvo && levi.autoEvo.enabled),
    delay: levi.autoEvo ? levi.autoEvo.delay : 6,
    paused: paused,
  };
  tour.open = true;
  tour.index = 0;
  tour.saved = saved;
  if (paused) togglePause();                 // 導覽需要動態，先恢復播放；結束時還原
  if (levi.autoEvo) {
    levi.setAutoEvo(false);                  // 導覽期間暫停自主同化，避免鏡頭示範被自動狩獵打斷
    syncAutoUI();
  }
  const card = document.getElementById("tour-card");
  if (card) card.hidden = false;
  document.body.classList.add("tour-on");
  const btn = document.getElementById("btn-tour");
  if (btn) { btn.classList.add("on"); btn.textContent = "導覽中"; }
  applyTourStep(0);
  syncTourGap();                             // human75：按鈕文字／卡片內容都更新後，再依控制列實際高度留 12px 間距
  huntMsg("導覽開始 · 共 " + TOUR_STEPS.length + " 步 · 按 T 或 Esc 可結束");
  evlog("tour", "start&auto=" + (saved.auto ? 1 : 0));
}

function nextTourStep() {
  if (!tour.open) return;
  if (tour.index >= TOUR_STEPS.length - 1) { endTour(true); return; }
  applyTourStep(tour.index + 1);
}

function prevTourStep() {
  if (!tour.open || tour.index <= 0) return;
  applyTourStep(tour.index - 1);
}

function endTour(completed = false) {
  if (!tour.open) return;
  const saved = tour.saved;
  tour.open = false;
  tour.index = 0;
  tour.saved = null;
  const card = document.getElementById("tour-card");
  if (card) card.hidden = true;
  document.body.classList.remove("tour-on");
  const btn = document.getElementById("btn-tour");
  if (btn) { btn.classList.remove("on"); btn.textContent = "導覽"; }
  const panel = document.getElementById("evo-panel");
  if (panel) panel.classList.remove("tour-highlight");
  if (saved && levi && levi.autoEvo) {
    levi.setAutoEvo(saved.auto, { delay: saved.delay });
    syncAutoUI();
  }
  if (saved && saved.paused && !paused) togglePause();
  huntMsg(completed ? "導覽完成 · 開始自由探索" : "導覽已結束");
  evlog("tour", "end&completed=" + (completed ? 1 : 0));
}

function toggleTour() {
  if (tour.open) endTour(false);
  else startTour();
}

// ---------------------------------------------------------------------------
// human75：純觀察模式（H）／PNG 標本截圖（P）／全螢幕（U）
// ---------------------------------------------------------------------------
function setUiHidden(hide, opts = {}) {
  hide = !!hide;
  const changed = hide !== uiHidden;
  uiHidden = hide;
  document.body.classList.toggle("ui-hidden", hide);
  const restore = document.getElementById("ui-restore");
  if (restore) restore.hidden = !hide;
  const btnHide = document.getElementById("btn-hide");
  if (btnHide) {
    btnHide.classList.toggle("on", hide);
    btnHide.setAttribute("aria-pressed", hide ? "true" : "false");
  }
  if (!opts.silent && changed) {
    huntMsg(hide ? "介面已隱藏 · 按 H 或點右下角恢復" : "介面已恢復");
  }
}

function toggleUiHidden() { setUiHidden(!uiHidden); }

function syncFullscreenUI() {
  const on = !!(document.fullscreenElement || document.webkitFullscreenElement);
  const btn = document.getElementById("btn-full");
  if (!btn) return;
  btn.textContent = on ? "退出全螢幕" : "全螢幕";
  btn.classList.toggle("on", on);
  btn.title = on ? "U 退出全螢幕" : "U 全螢幕";
}

function toggleFullscreen() {
  const d = document;
  const el = d.documentElement;
  try {
    if (!(d.fullscreenElement || d.webkitFullscreenElement)) {
      const req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (!req) { huntMsg("此瀏覽器不支援全螢幕 · 可按 F11"); return; }
      const p = req.call(el);
      if (p && typeof p.catch === "function") {
        p.catch(() => huntMsg("瀏覽器未允許全螢幕 · 可按 F11 或系統快捷鍵"));
      }
    } else {
      const exit = d.exitFullscreen || d.webkitExitFullscreen;
      if (exit) {
        const p = exit.call(d);
        if (p && typeof p.catch === "function") p.catch(() => {});
      }
    }
  } catch (err) {
    huntMsg("此瀏覽器不支援全螢幕 · 可按 F11");
  }
}

function snapshotTimestamp(d) {
  const p = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

// 觸發快門白閃＋下載目前畫布（p5 保留 drawing buffer，PNG 為純場景、不含任何 HUD）
function triggerSnapshot(source = "key") {
  const cv = document.querySelector("#sketch-holder canvas");
  if (!cv) { huntMsg("找不到畫布，暫時無法儲存截圖"); return; }
  const shutter = document.getElementById("shutter");
  if (shutter) {
    shutter.classList.remove("flash"); void shutter.offsetWidth; shutter.classList.add("flash");
  }
  const name = `leviathan-${env}-${snapshotTimestamp(new Date())}.png`;
  const finish = blob => {
    if (!blob) { huntMsg("截圖失敗 · 瀏覽器沒有回傳影像"); return; }
    let downloaded = false;
    try {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = name; a.rel = "noopener"; a.style.display = "none";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      downloaded = true;
    } catch (err) { downloaded = false; }
    snapshotCount++;
    lastSnapshot = {
      name, size: blob.size, type: blob.type || "image/png",
      w: cv.width, h: cv.height, at: Date.now(), downloaded,
    };
    window.__lastSnapshot = lastSnapshot;
    huntMsg("已儲存觀察截圖 · " + name);
    evlog("snapshot", "size=" + blob.size + "&w=" + cv.width + "&h=" + cv.height + "&src=" + source);
  };
  try {
    if (typeof cv.toBlob === "function") cv.toBlob(finish, "image/png");
    else {
      const data = cv.toDataURL("image/png");
      const bin = atob(data.split(",")[1]);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      finish(new Blob([arr], { type: "image/png" }));
    }
  } catch (err) {
    huntMsg("截圖失敗 · " + (err && err.message ? err.message : "未知錯誤"));
  }
}

// ── 鍵盤快捷鍵（保留既有 Space / R / F / E / M，新增 C / B / Q / T / H / P / U / Esc）──
function keyPressed() {
  const me = window.event;
  if (me && (me.metaKey || me.ctrlKey || me.altKey)) return;   // 不攔 Cmd/Ctrl 組合鍵
  if (key === " " || keyCode === 32) { togglePause(); return false; }
  if (key === "Escape" || keyCode === 27) {
    if (tour.open) { endTour(false); return false; }
    if (uiHidden) { setUiHidden(false); return false; }
    return;
  }
  const k = (typeof key === "string" ? key : "").toLowerCase();
  if (k === "r") resetPose();
  else if (k === "f") tryHunt("key");                      // F 鍵 = 捕食
  else if (k === "e") {                                    // E 鍵 = 自主同化開關
    if (levi && levi.autoEvo) { levi.setAutoEvo(!levi.autoEvo.enabled); syncAutoUI(); }
  }
  else if (k === "m") toggleSound();                       // M 鍵 = 音效開關
  else if (k === "c") cycleCam();                          // C = 切換視角
  else if (k === "b") toggleEnv();                         // B = 切換環境
  else if (k === "q") triggerResonance("key");             // Q = 共鳴
  else if (k === "t") toggleTour();                        // T = 導覽
  else if (k === "h") toggleUiHidden();                    // H = 隱藏介面
  else if (k === "p") triggerSnapshot("key");              // P = 儲存 PNG
  else if (k === "u") toggleFullscreen();                  // U = 全螢幕
}

// ── 捕食（F 鍵 / 「捕食」按鈕 / 點擊甲獸 共用同一條路徑）──
//   失敗一定要講清楚原因（不再無聲失敗）
function tryHunt(src) {
  evlog("fkey", "src=" + src);              // 診斷：有沒有送到頁面
  if (paused) { huntMsg("先解除暫停才能捕食"); return; }
  const ok = levi && levi.startHunt(walkers);
  if (!ok) {
    let why = "現在不能捕食";
    if (!levi) why = "頁面還沒準備好，再試一次";
    else if (levi.env !== "up") why = "深海沒有獵物 —— 要在逆世界（?env=up）";
    else if (levi.hunt.active) why = "正在追擊中…等牠咬到或放棄";
    else if (levi.hunt.cd > 0) why = `捕食冷卻中（剩 ${Math.ceil(levi.hunt.cd)} 秒）`;
    else if (!walkers.some(w => w && !w.eaten && !w.swallow)) why = "場上暫時沒有可追的甲獸";
    evlog("fkeyfail", "why=" + encodeURIComponent(why));   // 診斷：失敗原因
    huntMsg("捕食 · " + why);
  } else {
    evlog("fkeyok", "src=" + src);          // 診斷：追擊成功發起
  }
}

// human75：點擊指定甲獸 → 鎖定那一隻追擊（失敗沿用清楚的原因提示）
function tryHuntTarget(w, src = "tap") {
  if (!w) return false;
  evlog("taphunt", "hue=" + w.hue + "&src=" + src);
  if (paused) { huntMsg("先解除暫停才能捕食"); return false; }
  if (!levi) return false;
  if (levi.env !== "up") { huntMsg("捕食 · 深海沒有獵物"); return false; }
  if (levi.hunt.active) { huntMsg("捕食 · 正在追擊中…等牠咬到或放棄"); return false; }
  if (levi.hunt.cd > 0) { huntMsg(`捕食 · 冷卻中（剩 ${Math.ceil(levi.hunt.cd)} 秒）`); return false; }
  const ok = levi.startHunt(walkers, { target: w });
  if (!ok) { huntMsg("捕食 · 這隻甲獸暫時無法鎖定"); return false; }
  const def = (typeof MUT_DEFS !== "undefined") ? MUT_DEFS[w.hue | 0] : null;
  if (def) huntMsg("捕食 · 鎖定 " + def.name + "性狀");
  return true;
}

// 除錯／自動化驗證用快照（不影響一般操作）
window.__h75 = function () {
  const a = levi && levi.autoEvo;
  return {
    build: (typeof LEVI_BUILD !== "undefined") ? LEVI_BUILD : null,
    buildTag: window.BUILD_TAG || null,
    env, cam: camMode, camState: { ...camState },
    paused, uiHidden,
    tour: { open: tour.open, index: tour.index, saved: tour.saved ? { ...tour.saved } : null },
    lure: (levi && levi.lure) ? { ...levi.lure } : null,
    resonanceCount, snapshotCount,
    lastSnapshot: lastSnapshot ? { ...lastSnapshot } : null,
    auto: a ? { enabled: !!a.enabled, state: a.state, target: a.target, delay: a.delay } : null,
    hunt: levi ? {
      active: !!levi.hunt.active, auto: !!levi.hunt.auto, cd: +(levi.hunt.cd || 0).toFixed(2),
      hue: levi.hunt.walker ? (levi.hunt.walker.hue | 0) : null,
    } : null,
    levi: levi ? {
      x: +levi.pose.x.toFixed(3), y: +levi.pose.y.toFixed(3), z: +levi.pose.z.toFixed(3),
      heading: +levi.pose.heading.toFixed(3),
      meals: levi.meals, muts: [...levi.muts],
      assim: levi.assim ? { t: +(+levi.assim.t).toFixed(2), dur: levi.assim.dur, hue: levi.assim.hue, soft: !!levi.assim.soft } : null,
    } : null,
    walkers: walkers.map(w => ({
      hue: w.hue, x: +w.x.toFixed(2), y: +w.y.toFixed(2), z: +w.z.toFixed(2),
      eaten: !!w.eaten, swallow: !!w.swallow, startleT: +(w.startleT || 0).toFixed(2),
    })),
    sfx: (typeof SFX !== "undefined") ? {
      muted: SFX.muted, counts: { ...SFX.counts },
      ctx: SFX.ctx ? SFX.ctx.state : null,
      ambientEnv: SFX.ambientEnv, ambientActive: SFX._ambientEnvActive,
      ambientNodes: !!SFX._ambientNodes,
    } : null,
    pointers: activePointers.size,
    lastPointer: lastPointerState,
    fullscreen: !!(document.fullscreenElement || document.webkitFullscreenElement),
    size: { w: (typeof width === "number" ? width : 0), h: (typeof height === "number" ? height : 0) },
  };
};

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  refreshAspectCamScale();
  syncHintForPointer();
  syncTourGap();
}

// ★human59 重建場景 framebuffer（自適應解析度換檔用）；舊的先 remove 釋放 GPU 記憶體
function rebuildFbScene() {
  try { if (fbScene && typeof fbScene.remove === "function") fbScene.remove(); } catch (e) {}
  fbScene = createFramebuffer({
    textureFiltering: LINEAR, density: ssDensity,
    antialias: false, depthFormat: FLOAT,              // ★human61：保留可取樣的 depth（SSAO/DOF）
  });
}

// ---------------------------------------------------------------------------
// 每幀繪製
// ---------------------------------------------------------------------------
let fpsCounter = 0;

function draw() {
  if (!levi) { background(4, 11, 24); return; }
  // 診斷心率：每 5 秒回報「畫面迴圈還活著嗎 + 狩獵狀態」
  if (DBG && frameCount % 300 === 0 && frameCount > 0) {
    evlog("beat", "fc=" + frameCount + "&meals=" + levi.meals +
      "&hunt=" + (levi.hunt.active ? 1 : 0) + "&cd=" + Math.round(levi.hunt.cd) +
      "&paused=" + (paused ? 1 : 0) + "&fps=" + Math.round(frameRate()));
  }
  perspective(PI / 3, width / height, 0.1, 250);   // z-up 相機要大一點的 far（天空穹頂 r150）

  // 暫停：時間不走，但相機還能動（所以不用 noLoop）
  const dt = paused ? 0 : Math.min(deltaTime / 1000, 0.05);
  if (!paused) simT += dt * params.speed;

  // ★human59 自適應解析度：實際幀時長期 >22ms（<45fps）→ 自動降超取樣；
  //   連續 4 秒都 <17.2ms（穩 60）才升回。避免 2× 超取樣把動作拖卡。
  if (ssAuto && frameCount > 60) {
    const dtm = Math.min(deltaTime, 50);            // 夾住分頁切換造成的巨量單幀
    ssAcc += dtm; ssN++;
    if (ssCool > 0) ssCool -= dtm / 1000;           // 冷卻以「秒」計（慢機也能連降兩階）
    if (ssAcc >= 1000) {
      const avg = ssAcc / ssN;
      ssAcc = 0; ssN = 0;
      if (ssCool <= 0 && avg > 22 && ssDensity > 1.0) {
        ssDensity = ssDensity >= 2 ? 1.5 : 1.0;
        rebuildFbScene(); ssCool = 3; ssSmooth = 0;
        if (DBG) evlog("ss", "density=" + ssDensity + "&avg=" + avg.toFixed(1));
      } else if (ssCool <= 0 && avg < 17.2 && ssDensity < 2) {
        if (++ssSmooth >= 4) {
          ssDensity = ssDensity <= 1.0 ? 1.5 : 2;
          rebuildFbScene(); ssCool = 3; ssSmooth = 0;
          if (DBG) evlog("ss", "density=" + ssDensity + "&avg=" + avg.toFixed(1));
        }
      } else if (avg >= 17.2) {
        ssSmooth = 0;
      }
    }
  }

  // ── 紅色閃電（只在逆世界）：每 5~13 秒一次「雙閃」包絡，紅光掃過整個場景 ──
  const flashWasOn = flashT >= 0;
  if (flashFixed !== null) {
    flashV = flashFixed;                       // ?flash=N 強制固定亮度（除錯用）
  } else if (env !== "up" || paused) {
    flashV = 0;
  } else {
    if (flashT >= 0) {
      flashT -= dt;
      if (flashT < 0) flashNext = 3.5 + Math.random() * 5;   // 結束 → 排下一次（更頻繁 → 戲劇感）
    } else {
      flashNext -= dt;
      if (flashNext <= 0) flashT = 0.55;                   // 觸發：0.55 秒閃電
    }
    const e = flashT >= 0 ? 0.55 - flashT : -1;            // 閃電經過秒數
    if (e < 0) {
      // 雲隙微閃：兩道閃電之間，天空偶爾微微亮一下（雲後遠雷的感覺）
      const f1 = Math.max(0, Math.sin(simT * 0.43));
      const f2 = Math.max(0, Math.sin(simT * 0.91 + 2.1));
      flashV = 0.05 * (Math.pow(f1, 14) + 0.7 * Math.pow(f2, 22));
    } else if (e < 0.07) flashV = 1;        // 第 1 閃
    else if (e < 0.13) flashV = 0.25;     // 暗下
    else if (e < 0.24) flashV = 0.9;      // 第 2 閃
    else flashV = Math.max(0, 1 - (e - 0.24) / 0.31);      // 拖尾衰減
  }
  // human75：閃電點亮的那一瞬間排一聲遠雷（延遲 0.16~0.44 秒 → 先見光後聞雷）
  if (flashFixed === null && env === "up" && !paused && !flashWasOn && flashT >= 0 &&
      window.SFX && typeof SFX.thunder === "function") {
    SFX.thunder({ when: 0.16 + Math.random() * 0.28, strength: 0.85 + Math.random() * 0.25 });
  }
  levi.flash = flashV;

  // 背景 = 霧色（閃電時一起紅移 → 地平線沒有色縫）
  const fog = envFogRGB(env, shadeMode === "glow", flashV);

  // ── 畫質升級 Pass 1：整個 3D 場景畫進 framebuffer（離屏畫布） ──
  //（?post=0 時不走 framebuffer → 直接畫到畫布，方便 A/B 比較）
  const usePost = postOn && fbScene;
  levi.postSky = !!usePost;                     // 後製天空層開啟時，關掉舊的幾何日蝕/雲（避免雙重）
  if (usePost) fbScene.begin();
  // 注意：fb.begin() 會換成 framebuffer 自己的預設相機（近裁面超遠 → 近景全被裁掉），
  // 所以 perspective() 必須在 begin() 之後重設一次才會生效
  perspective(PI / 3, width / height, 0.1, 250);
  background(fog[0], fog[1], fog[2]);

  levi.autoEvoStep(dt, walkers); // ①a human70：自動演化總監（觀察/挑色/自動追擊）
  levi.roam(params, dt);        // ① 自主漫遊：世界位置 / 朝向 / 海雪
  applyCamera(window);          // ② 相機（三種模式都追著生物）
  levi.update(params, simT);    // ③ 頂點波浪 + 抽象形變
  if (env === "up") for (const w of walkers) w.update(dt, simT);  // ③b 地行獸步態（深海不出現）
  levi.fbMode = usePost;        // framebuffer 內繞序會反 → shader 的 gl_FrontFacing 判斷要跟著切
  levi.render(window, shadeMode, params, simT,
              env === "up" ? walkers : null);   // ④ 環境 + 生物 + 複眼 + 海雪（逆世界加畫地行獸群）

  // ── Pass 2：後製 — 把 framebuffer 用滿版 quad 掛上 shader 送進螢幕 ──
  if (usePost) {
    fbScene.end();
    clear();                    // 清畫布 + 深度（不然上一幀的深度會擋掉這張 quad）
    shader(postShader);
    postShader.setUniform("uScene", fbScene);     // p5 會自動取 framebuffer 的顏色紋理
    postShader.setUniform("uDepth", fbScene.depthP5Texture);   // ★human61：depth texture（SSAO/DOF）
    postShader.setUniform("uRes", [width, height]);
    postShader.setUniform("uTime", millis() / 1000);
    postShader.setUniform("uNear", 0.1);
    postShader.setUniform("uFar", 250);
    postShader.setUniform("uDebug", postDebug);
    // ★human61：depth-aware 後製（SSAO/DOF）
    postShader.setUniform("uAO", 0.62);           // 環境光遮蔽：接觸暗部（0=關）
    postShader.setUniform("uDOF", 0.76);          // 景深：遠景柔化＋一點前景散景（0=關）
    postShader.setUniform("uFocus", levi.camDist || 9.5);
    postShader.setUniform("uTanHalfFov", Math.tan(PI / 6));
    postShader.setUniform("uAspect", width / height);
    // 各效果強度（想調氣氛直接改這裡；0 = 該效果關閉）
    postShader.setUniform("uBloom", 0.92);        // ★human65：泛光略抬，日蝕/玻璃邊光要有底片溢光
    postShader.setUniform("uCA", 0.55);           // ★human65：色散收斂，避免數位髒邊
    postShader.setUniform("uVig", 1.12);          // 暗角：四角壓暗（畫廊式聚光）
    postShader.setUniform("uGrain", 0.30);        // ★human65：顆粒收在一點底片感，不搶材質
    postShader.setUniform("uSharp", 0.40);        // ★human65：銳化讓位給景深與柔光
    postShader.setUniform("uContrast", 0.96);     // 對比：filmic S 曲線（拉強 → 整體更立體）
    postShader.setUniform("uGrade", 1.25);        // 分級：暗部冷青藍、亮部暖（冷暖層次）
    postShader.setUniform("uStreak", env === "up" ? 0.30 : 0.10);  // 變形鏡頭水平光條
    const hazePost = env === "up"
      ? [0.40, 0.155, 0.115]                      // ★human65：逆世界遠山暖霾（和近景霧色脫鉤）
      : envHazeRGB(env, shadeMode === "glow", flashV);
    postShader.setUniform("uHazeColor", Array.isArray(hazePost) && hazePost[0] <= 1
      ? hazePost : [hazePost[0] / 255, hazePost[1] / 255, hazePost[2] / 255]);
    postShader.setUniform("uSkyCloud", env === "up" ? 1.0 : 0.0);
    postShader.setUniform("uSkyShift", [simT * 0.0016, Math.sin(simT * 0.011) * 0.08]);
    const cb = skyCamBasis();
    postShader.setUniform("uCamFwd", cb.fwd);
    postShader.setUniform("uCamRight", cb.right);
    postShader.setUniform("uCamUp", cb.up);
    const ce = Math.sqrt(Math.max(0, 1 - ECLIPSE.el * ECLIPSE.el));
    postShader.setUniform("uEclipseDir", [
      Math.cos(ECLIPSE.az) * ce, Math.sin(ECLIPSE.az) * ce, ECLIPSE.el,
    ]);
    const ecl = eclipseScreenInfo();
    postShader.setUniform("uEclipseUV", ecl.uv);
    postShader.setUniform("uEclipseR", ecl.r);
    postShader.setUniform("uEclipseVis", env === "up" ? ecl.vis : 0.0);
    const au = auraScreenInfo();
    postShader.setUniform("uAuraUV", au.uv);
    postShader.setUniform("uAuraR", au.r);
    postShader.setUniform("uAuraVis", env === "up" ? au.vis : 0.0);
    postShader.setUniform("uFlipY", flipY);       // framebuffer Y 軸方向（實測校正）
    if (!fxOn) {   // ?fx=0 → 純取樣（除錯：確認 framebuffer 內容本身對不對）
      postShader.setUniform("uBloom", 0);
      postShader.setUniform("uCA", 0);
      postShader.setUniform("uVig", 0);
      postShader.setUniform("uGrain", 0);
      postShader.setUniform("uSharp", 0);
      postShader.setUniform("uContrast", 0);
      postShader.setUniform("uGrade", 0);
      postShader.setUniform("uAO", 0);
      postShader.setUniform("uDOF", 0);
      postShader.setUniform("uStreak", 0);
      postShader.setUniform("uSkyCloud", 0);
      postShader.setUniform("uEclipseVis", 0);
    }
    noStroke();
    // 滿版四邊形：直接給 NDC 座標 -1~1（不依賴相機矩陣 → 一定剛好蓋滿畫面）
    beginShape(TRIANGLES);
    vertex(-1, -1, 0, 0, 0);   // x, y, z, u, v
    vertex(1, -1, 0, 1, 0);
    vertex(1, 1, 0, 1, 1);
    vertex(-1, -1, 0, 0, 0);
    vertex(1, 1, 0, 1, 1);
    vertex(-1, 1, 0, 0, 1);
    endShape();
    resetShader();
  }

  // FPS + 進食/人形化 顯示（FPS 每 20 幀更新；進食數一變就立刻更新）
  if (++fpsCounter % 20 === 0) {
    document.getElementById("stat-fps").textContent = Math.round(frameRate());
  }
  const mutSig = levi.muts.join(",");
  if (levi.meals !== lastMeals || mutSig !== lastMutSig) {
    lastMeals = levi.meals;
    lastMutSig = mutSig;
    document.getElementById("stat-meals").textContent = lastMeals;
    // human71：已同化器官（名稱＋羅馬等級；0 不列）
    document.getElementById("stat-alien").textContent =
      MUT_DEFS.map((d, i) => {
        const lv = Math.max(0, Math.min(5, levi.muts[i] | 0));
        return lv > 0 ? d.name + MUT_ROMAN[lv] : null;
      }).filter(Boolean).join(" · ") || "—";
  }
  // human71：自主同化狀態（消化秒數/目標器官變了才更新 DOM）
  const evoSig = levi.autoEvo
    ? [levi.autoEvo.enabled ? 1 : 0, levi.autoEvo.state, levi.autoEvo.target, levi.env, mutSig].join("|")
    : "";
  if (evoSig !== lastEvoSig) { lastEvoSig = evoSig; syncAutoUI(); }
}
