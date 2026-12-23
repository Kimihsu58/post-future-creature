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
  if (q.get("shade")) setShade(q.get("shade"));
  if (q.get("cam")) setCam(q.get("cam"));
  if (q.get("env")) setEnv(q.get("env"));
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
  // human71b：預熱 AudioContext（實測 new AudioContext() ~60ms）；成本留在載入期，
  //   避免第一次自主狩獵聲音在動畫中同步建立造成 80ms 掉幀。不能/不該出聲時 gate() 會靜默。
  if (window.SFX && typeof SFX.prewarm === "function") SFX.prewarm();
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

// 以名稱切換環境（深海 ↔ 逆世界；直接改狀態 + 重算要畫的物件/配色）
function setEnv(name) {
  env = name;
  if (levi) levi.setEnv(name);
  lastEvoSig = "";
  syncAutoUI();
}

// 以名稱切換攝影機模式（面板已刪 → 直接改狀態 + 同步 HUD 視角文字）
function setCam(name) {
  if (!(name in CAM_LABELS)) return;           // 不合法的值維持原模式
  camMode = name;
  camSnap = true;                              // 切換瞬間先跳到位，再柔和追蹤
  panUntil = 0;                                // 重新開始自動追蹤生物
  camState.yaw = (name === "orbit") ? lastAbsYaw : 0;   // follow/head：yaw 變成相對偏移
  document.getElementById("view-mode-label").textContent = CAM_LABELS[camMode];
}

// 依名稱設定參數（面板已刪 → 直接寫 params；HUD 頻率數字一併同步）
function setSlider(key, val) {
  params[key] = val;
  if (key === "speed") {
    document.getElementById("stat-freq").textContent = val + "x";
  }
}

// ---------------------------------------------------------------------------
// UI 接線：滑桿、單選鈕、按鈕
// ---------------------------------------------------------------------------
function wireUI() {
  // 滑桿與單選鈕都屬於已刪除的右側面板 → 沒有可接的元素；
  // 參數改走網址（?speed= / ?shade= / ?env= / ?cam=）→ setSlider/setShade/…
  buildEvoPanel();

  // 按鈕（blur 避免空白鍵重複觸發按鈕）
  document.getElementById("btn-pause").addEventListener("click", e => {
    togglePause(); e.target.blur();
  });
  document.getElementById("btn-reset").addEventListener("click", e => {
    resetPose(); e.target.blur();
  });
  document.getElementById("btn-hunt").addEventListener("click", e => {
    tryHunt("btn"); e.target.blur();        // blur：點完按鈕不搶走鍵盤焦點
  });
  // human71：自主同化開關（按鈕 / E 鍵）；狀態文字同步到 tech panel 與同化面板
  const btnAuto = document.getElementById("btn-auto");
  if (btnAuto) {
    btnAuto.addEventListener("click", e => {
      if (levi && levi.autoEvo) {
        levi.setAutoEvo(!levi.autoEvo.enabled);
        syncAutoUI();
      }
      e.target.blur();
    });
  }
  // 音效開關：點按鈕或按 M；按鈕文字反映目前狀態（AudioContext 需第一次互動才解鎖）
  const btnSound = document.getElementById("btn-sound");
  const syncSound = () => {
    if (btnSound) btnSound.textContent = (SFX && SFX.muted) ? "靜音" : "音效";
  };
  if (btnSound) {
    btnSound.addEventListener("click", e => {
      SFX.toggle(); syncSound(); e.target.blur();
    });
    syncSound();
  }
  //（原 ⚙️ 參數面板按鈕 —— 面板已依需求刪除，接線一併移除）
}

function togglePause() {
  paused = !paused;
  document.getElementById("btn-pause").textContent =
    paused ? "繼續" : "暫停";
}

function resetPose() {
  Object.assign(camState, camDefaults);
  if (levi) levi.resetPose();     // 生物回到出生點（human71：保留六器官等級，自主同化重新觀察）
  for (const w of walkers) w.resetPose(); // 地行獸也回出生點（清除被吃狀態）
  lastAbsYaw = camDefaults.yaw;
  panUntil = 0;
  simT = 0;
  lastEvoSig = "";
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
    goal = { tx: P.x, ty: P.y, tz: P.z + 0.4, dist: 9.5 };
    absYaw = Math.PI - P.heading + c.yaw;   // 站在生物正後方 + 使用者偏移
  } else if (camMode === "head") {
    const h = levi ? levi.headWorld(simT) : [0, 1.5, 0.5];
    goal = { tx: h[0], ty: h[1], tz: h[2], dist: 3.4 };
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
// 滑鼠控制：左鍵旋轉 / 右鍵平移 / 滾輪縮放
// ---------------------------------------------------------------------------
function mousePressed() {
  // 只有真正點在畫布上才啟動拖曳（點到參數面板不算）
  const ev = window.event;
  if (!ev || !ev.target || ev.target.tagName !== "CANVAS") { dragging = null; return; }
  lastMouse = { x: mouseX, y: mouseY };
  if (mouseButton === LEFT) dragging = "rot";
  else if (mouseButton === RIGHT) dragging = "pan";
}

function mouseDragged() {
  if (!dragging) return;
  const dx = mouseX - lastMouse.x, dy = mouseY - lastMouse.y;
  lastMouse = { x: mouseX, y: mouseY };
  if (dragging === "rot") {
    camState.yaw -= dx * 0.005;
    camState.pitch = Math.max(-1.45, Math.min(1.45, camState.pitch + dy * 0.005));
  } else if (dragging === "pan") {
    // 平移方向要跟著攝影機的「右」與「上」；6 秒內不自動追蹤生物
    const c = camState;
    const rx = Math.cos(c.yaw), ry = -Math.sin(c.yaw);       // 攝影機右方向（水平）
    const s = c.dist * 0.0016;
    c.tx -= rx * dx * s; c.ty -= ry * dx * s;
    c.tz += dy * s;
    panUntil = millis() + 6000;
  }
}

function mouseReleased() { dragging = null; }

function mouseWheel(event) {
  // 只有滑鼠在畫布上才縮放（在面板上要讓面板正常捲動）
  if (event.target && event.target.tagName !== "CANVAS") return true;
  camState.dist = Math.max(2.2, Math.min(30, camState.dist * (1 + event.delta * 0.0012)));
  return false;                 // 阻止頁面捲動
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

function keyPressed() {
  if (key === " ") { togglePause(); return false; }
  if (key === "r" || key === "R") resetPose();
  if (key === "f" || key === "F") tryHunt("key");   // F 鍵 = 捕食（和「捕食」按鈕同一條路徑）
  if (key === "e" || key === "E") {                 // E 鍵 = 自主同化開關
    if (levi && levi.autoEvo) { levi.setAutoEvo(!levi.autoEvo.enabled); syncAutoUI(); }
  }
  if (key === "m" || key === "M") {                 // M 鍵 = 音效開關
    if (typeof SFX !== "undefined") {
      SFX.toggle();
      const b = document.getElementById("btn-sound");
      if (b) b.textContent = SFX.muted ? "靜音" : "音效";
    }
  }
}

// ── 捕食（F 鍵 / 「捕食」按鈕 共用同一條路徑）──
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
    evlog("fkeyfail", "why=" + encodeURIComponent(why));   // 診斷：失敗原因
    huntMsg("捕食 · " + why);
  } else {
    evlog("fkeyok", "src=" + src);          // 診斷：追擊成功發起
  }
}

function windowResized() { resizeCanvas(windowWidth, windowHeight); }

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
