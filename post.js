// ============================================================================
// post.js — 後製著色器：場景先畫進 framebuffer，再用這支 shader 統一「上質感」
// ----------------------------------------------------------------------------
// 效果（全部可調、疊在同一個 fragment shader 裡）：
//   0. FXAA 抗鋸齒    — 邊緣感知的反鋸齒（治邊緣鋸齒，補超取樣的不足）
//   1. SSAO 環境光遮蔽 — ★human61：用 depth 重建視空間位置/法線，岩石/樹根/生物
//                        與地面接觸處自然變暗（讓物件「坐」在地上而不是飄著）
//   2. DOF 景深        — ★human61：依深度做柔和散景，遠景融開、主體保持銳利
//   3. Bloom 泛光      — 亮部三層暈開（近光暈 5px / 主體 14px / 外圈 56px）
//   4. 色散 CA         — 畫面邊緣 R/B 輕微分離，像真實鏡頭
//   5. 銳化           — 補償雙線性縮放的柔，細節更「利」
//   6. ACES Tone Map  — 電影感的高光滾降（替代純 S 曲線，亮部不再死白）
//   7. 分級調色       — 暗部冷青藍 / 亮部暖（紅色場景拉出冷暖層次）
//   8. 暗角 Vignette  — 四角壓暗，目光自然集中到中央的生物
//   9. 膠片顆粒 Grain  — 極輕微的動態雜訊，消除數位乾淨感
//  10. Dither 去色帶   — 輸出端 ±1 LSB 三角抖動（治天空漸層色帶）
// ============================================================================

// 頂點：直接把座標當成 -1~1 的全螢幕四邊形（不經矩陣變換 → 相機狀態無關）
const POST_VERT = `
attribute vec3 aPosition;   // p5 自動提供（這裡就是 -1~1 的裁切座標）
attribute vec2 aTexCoord;   // 0~1 紋理座標
varying vec2 vUv;
void main() {
  vUv = aTexCoord;
  gl_Position = vec4(aPosition.xy, 0.0, 1.0);
}`;

const POST_FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uScene;    // 場景 framebuffer 的顏色
uniform sampler2D uDepth;    // ★human61 場景 depth texture（SSAO / DOF 用）
uniform vec2 uRes;           // 畫布解析度（CSS px）
uniform float uTime;         // 秒（顆粒用）
uniform float uNear;         // 相機近裁面
uniform float uFar;          // 相機遠裁面
uniform float uBloom;        // 泛光強度 0~1
uniform float uCA;           // 色散強度 0~1
uniform float uVig;          // 暗角強度 0~1
uniform float uGrain;        // 顆粒強度 0~1
uniform float uSharp;        // 銳化強度 0~1
uniform float uContrast;     // 對比 / ACES 強度 0~1
uniform float uGrade;        // 分級調色 0~1（暗部冷青藍、亮部暖）
uniform float uAO;           // ★human61 SSAO 強度 0~1
uniform float uDOF;          // ★human61 景深強度 0~1
uniform float uFocus;        // 對焦距離（相機到主體）
uniform float uTanHalfFov;   // tan(FOV/2)（視空間重建用）
uniform float uAspect;       // 畫面寬高比
uniform float uFlipY;        // framebuffer 座標 Y 是否翻轉（p5 相依，除錯用）
uniform float uDebug;        // 0=正常 / 1=深度 / 2=AO（除錯）
uniform float uStreak;       // ★human65 變形鏡頭水平光條（日蝕/玻璃邊光拉成電影光斑）
uniform vec3 uHazeColor;     // ★human65 遠景大氣色（讓遠山/天空融成同一口氣）
uniform vec2 uSkyShift;      // ★human65 天空雲層隨時間漂移
uniform vec2 uEclipseUV;     // ★human65 黑日的螢幕座標
uniform float uEclipseR;     // ★human65 黑日半徑（UV y 單位）
uniform float uEclipseVis;   // ★human65 是否在鏡頭前方
uniform float uSkyCloud;     // ★human65 天空雲層強度（0=關）
uniform vec3 uCamFwd;        // ★human65 相機基向量（世界空間）→ 天空雲層貼在世界天空上
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uEclipseDir;    // ★human65 黑日的世界方向（雲層避讓 + 邊光）
uniform vec2 uAuraUV;        // ★human65 生物螢光背光暈的螢幕座標
uniform float uAuraR;        // ★human65 生物螢光背光暈的半徑（UV y 單位）
uniform float uAuraVis;      // ★human65 是否在鏡頭前方

// 單通道 pseudo-random（膠片顆粒 / dither）
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

// ── ★human65 世界天空雲層：週期性 value-noise（方位角無接縫）──
float hash12(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float skyNoise(vec2 p, float period) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float x0 = mod(i.x, period);
  float x1 = mod(i.x + 1.0, period);
  float a = hash12(vec2(x0, i.y));
  float b = hash12(vec2(x1, i.y));
  float c = hash12(vec2(x0, i.y + 1.0));
  float d = hash12(vec2(x1, i.y + 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float skyFbm(vec2 p, float period) {
  float s = 0.0, a = 0.56, norm = 0.0;
  for (int i = 0; i < 5; i++) {
    s += a * skyNoise(p, period);
    norm += a;
    p = p * 2.0 + vec2(1.7, 9.2);
    period *= 2.0;
    a *= 0.5;
  }
  return s / norm;
}

// 採樣場景（統一入口，方便插入翻轉/色散）
vec3 scene(vec2 uv) {
  return texture2D(uScene, vec2(uv.x, mix(uv.y, 1.0 - uv.y, uFlipY))).rgb;
}

// ★human61：取樣 depth 並線性化成「視線距離」（世界單位）
float depthRaw(vec2 uv) {
  return texture2D(uDepth, vec2(uv.x, mix(uv.y, 1.0 - uv.y, uFlipY))).r;
}
float linZ(float d) {
  float z = d * 2.0 - 1.0;                       // WebGL depth [0,1] → NDC [-1,1]
  return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
}

// 由 depth 重建視空間座標（z 朝鏡頭為正）
vec3 viewPos(vec2 uv) {
  float z = linZ(depthRaw(uv));
  vec2 ndc = uv * 2.0 - 1.0;
  return vec3(ndc.x * z * uTanHalfFov * uAspect,
              ndc.y * z * uTanHalfFov,
              -z);
}

// 由鄰近 depth 重建視空間法線（不用 dFdx：WebGL1/2 都能跑）
vec3 normalAt(vec2 uv) {
  vec2 e = 1.5 / uRes;
  vec3 P  = viewPos(uv);
  vec3 Px = viewPos(clamp(uv + vec2(e.x, 0.0), vec2(0.001), vec2(0.999)));
  vec3 Py = viewPos(clamp(uv + vec2(0.0, e.y), vec2(0.001), vec2(0.999)));
  vec3 n = cross(Px - P, Py - P);
  float l = length(n);
  if (l < 1e-6) return vec3(0.0, 0.0, 1.0);
  n /= l;
  if (n.z < 0.0) n = -n;                          // 面向鏡頭
  return n;
}

// ★human61 SSAO：半球取樣 + 深度斷崖保護（8 taps，固定螺旋 → 不閃爍）
float ssao(vec2 uv) {
  float d = depthRaw(uv);
  float z = linZ(d);
  if (z > 70.0 || d > 0.9995) return 1.0;         // 遠景/天空不做 AO
  vec3 P = viewPos(uv);
  vec3 N = normalAt(uv);
  float radius = 0.42;                            // 世界單位（岩石/樹根尺度）
  float px = (radius / max(z, 0.6)) * (uRes.y * 0.5) / uTanHalfFov;
  px = clamp(px, 1.5, 26.0);                      // 螢幕空間上限（避免近景爆量）
  float ao = 0.0;
  float valid = 0.0;
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    float a = fi * 2.399963 + 0.7;                // 黃金角螺旋
    float rr = sqrt((fi + 0.5) / 8.0);
    vec2 off = vec2(cos(a), sin(a)) * rr * px / uRes;
    vec2 suv = clamp(uv + off, vec2(0.001), vec2(0.999));
    float zN = linZ(depthRaw(suv));
    vec3 Q = viewPos(suv);
    vec3 dv = Q - P;
    float dist = length(dv);
    if (dist < 0.0001) continue;
    float dz = abs(zN - z) / max(z, 1.0);
    float edge = 1.0 - smoothstep(0.18, 0.65, dz);   // 深度斷崖（物件輪廓）不誤遮
    float occ = max(0.0, dot(N, dv / dist) - 0.06);
    float fall = 1.0 - smoothstep(radius * 0.55, radius * 1.5, dist);
    ao += occ * fall * edge;
    valid += 1.0;
  }
  ao = ao / max(valid, 1.0);
  ao = 1.0 - clamp(ao * 2.4, 0.0, 0.72);
  ao = mix(1.0, ao, 1.0 - smoothstep(45.0, 75.0, z));  // 遠景淡出
  return clamp(ao, 0.0, 1.0);
}

// ★human61 DOF：依深度做 6 點散景；主體（uFocus）保持銳利、遠景柔化
vec3 dof(vec2 uv, vec3 col) {
  float d = depthRaw(uv);
  float z = linZ(d);
  // ★human65：天空/雲/日蝕不寫 depth，若跟著天空遠深度做 DOF 會整片糊成抹布。
  //   直接讓天空層保持銳利，只把「有實體深度」的中遠景與近景柔化。
  if (z > 95.0) return col;
  float farCoc = smoothstep(uFocus * 1.42, uFocus * 4.0, z) * uDOF;
  // 前景也給一點點散景：焦點留給生物，最近的大岩石/地面自然退開。
  float nearCoc = (1.0 - smoothstep(uFocus * 0.38, uFocus * 0.92, z)) * uDOF * 0.42;
  float coc = max(farCoc, nearCoc);
  if (coc < 0.010) return col;
  float rad = min(4.6, coc * 3.6);                // CSS px
  vec3 sum = col;
  for (int i = 0; i < 6; i++) {
    float a = float(i) * 1.0471975 + 0.35;
    vec2 off = vec2(cos(a), sin(a)) * rad / uRes;
    sum += scene(uv + off);
  }
  return sum / 7.0;
}

float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

// ── FXAA（console 版 3.11 精簡）：邊緣感知反鋸齒 ──
// 5 點偵測亮度差 → 決定邊緣方向 → 沿邊緣做 4 點加權平均。
// 只在有邊緣處模糊（平坦區完全不動），比全畫面 MSAA 便宜也更銳利。
vec3 fxaa(vec2 uv, vec2 rcp) {
  vec3 rgbNW = scene(uv + vec2(-rcp.x,  rcp.y));
  vec3 rgbNE = scene(uv + vec2( rcp.x,  rcp.y));
  vec3 rgbSW = scene(uv + vec2(-rcp.x, -rcp.y));
  vec3 rgbSE = scene(uv + vec2( rcp.x, -rcp.y));
  vec3 rgbM  = scene(uv);
  float lNW = lum(rgbNW), lNE = lum(rgbNE);
  float lSW = lum(rgbSW), lSE = lum(rgbSE), lM = lum(rgbM);
  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));

  vec2 dir;
  dir.x = -((lNW + lNE) - (lSW + lSE));
  dir.y =  ((lNW + lSW) - (lNE + lSE));
  float dirReduce = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);
  float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
  dir = clamp(dir * rcpDirMin, vec2(-8.0), vec2(8.0)) * rcp;

  vec3 rgbA = 0.5 * (scene(uv + dir * (1.0 / 3.0 - 0.5)) +
                      scene(uv + dir * (2.0 / 3.0 - 0.5)));
  vec3 rgbB = rgbA * 0.5 + 0.25 * (scene(uv - dir * 0.5) +
                                    scene(uv + dir * 0.5));
  float lB = lum(rgbB);
  return (lB < lMin || lB > lMax) ? rgbA : rgbB;
}

// ── ACES 電影 tone mapping（Narkowicz 擬合）：高光滾降、暗部保留層次 ──
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14),
               0.0, 1.0);
}

void main() {
  vec2 uv = vUv;
  vec2 dir = uv - 0.5;                 // 離畫面中心的向量
  float r = length(dir);               // 中心 0 → 四角 ~0.7
  vec2 px = 1.0 / uRes;

  // ── 0. FXAA 抗鋸齒（先於所有效果，拿到乾淨的邊緣） ──
  vec3 col = fxaa(uv, px);

  // ── 1. SSAO：接觸暗部（岩石/樹根/生物與地面貼合處） ──
  float aoDbg = 1.0;
  if (uAO > 0.001) {
    aoDbg = ssao(uv);
    col *= mix(1.0, aoDbg, uAO);
  }

  // ── 2. DOF：遠景柔化（對焦在主體；不要糊掉六色特徵） ──
  if (uDOF > 0.001) col = dof(uv, col);

  // ── 3. 色散：R 往外推、B 往內收（只有邊緣明顯，像鏡頭色差） ──
  float ca = uCA * r * r * 0.004;
  if (ca > 0.00001) {
    vec3 cOff;
    cOff.r = scene(uv + dir * ca).r;
    cOff.b = scene(uv - dir * ca).b;
    col.r = mix(col.r, cOff.r, 0.8);
    col.b = mix(col.b, cOff.b, 0.8);
  }

  // ── 4. 銳化（unsharp mask）：原圖減去四周模糊值 → 細節更利 ──
  vec3 blur = (scene(uv + vec2(px.x, 0.0)) + scene(uv - vec2(px.x, 0.0)) +
               scene(uv + vec2(0.0, px.y)) + scene(uv - vec2(0.0, px.y))) * 0.25;
  col += (col - blur) * uSharp * 0.9;

  // ── 4b. ★human65 天空合成：世界座標風暴雲 + 後製黑日 ──
  //   雲層不再用螢幕貼圖（鏡頭一轉就會滑動、解析度也不夠），改成把視線方向
  //   投影到世界天空：方位角無接縫的週期噪聲 → 雲真的掛在天空上，轉鏡頭會
  //   有正確的視差與邊緣；黑日周圍留出乾淨的風暴眼，讓天體成為構圖主角。
  float skyZ = linZ(depthRaw(uv));
  float skyMask = smoothstep(122.0, 146.0, skyZ);   // 只吃天空穹頂，不蓋到 95 單位的山脊
  vec3 cloudCol = vec3(0.0);
  float cloudDensity = 0.0;
  if (uSkyCloud > 0.001) {
    vec2 ndc = uv * 2.0 - 1.0;
    vec3 ray = normalize(uCamFwd
      + uCamRight * (ndc.x * uTanHalfFov * uAspect)
      + uCamUp * (ndc.y * uTanHalfFov));
    float az = atan(ray.y, ray.x);
    float el = asin(clamp(ray.z, -1.0, 1.0));
    float ang = az * 0.15915494 + 0.5;                 // 0..1 一圈
    vec2 q = vec2(ang * 22.0 + uSkyShift.x, el * 17.0 + uSkyShift.y);
    float warp = skyFbm(vec2(ang * 9.0, el * 8.0) + vec2(2.3, 5.1), 9.0);
    q += vec2((warp - 0.5) * 3.4, (warp - 0.5) * 1.15);
    float base = skyFbm(q, 22.0);
    float detail = skyFbm(q * 2.0 + vec2(13.0, 3.0), 44.0);
    float dn = base * 0.64 + detail * 0.36;
    // 兩條風暴帶：低空薄幕 + 高空厚積雲；其餘天空留白
    float belt = exp(-pow((el - 0.065) / 0.065, 2.0)) * 0.75
               + exp(-pow((el - 0.245) / 0.125, 2.0)) * 1.0;
    belt = clamp(belt, 0.0, 1.0);
    float dens = smoothstep(0.43, 0.66, dn) * (0.34 + 0.66 * belt);
    dens *= smoothstep(0.004, 0.042, el);               // 地平線下淡出
    vec3 edir = normalize(uEclipseDir);
    float eang = acos(clamp(dot(ray, edir), -1.0, 1.0));
    dens *= smoothstep(0.090, 0.240, eang);             // 黑日風暴眼
    cloudDensity = dens;
    // 高度決定雲色：低空帶塵土的暖褐，高空轉為深茄紫
    float h = clamp(el / 0.42, 0.0, 1.0);
    vec3 cloudLow = vec3(0.100, 0.028, 0.020);
    vec3 cloudHigh = vec3(0.020, 0.006, 0.016);
    cloudCol = mix(cloudLow, cloudHigh, smoothstep(0.0, 0.75, h));
    float lit = smoothstep(0.46, 0.64, dn) * (1.0 - smoothstep(0.70, 0.86, dn));
    cloudCol += vec3(0.34, 0.11, 0.05) * lit * 0.20;
    // 朝黑日那側的雲緣被照亮（不是整片均勻加亮）
    float rim = smoothstep(0.35, 0.50, dn) * (1.0 - smoothstep(0.52, 0.70, dn));
    float eSide = max(dot(ray, edir), 0.0);
    cloudCol += vec3(1.00, 0.52, 0.28) * rim * (0.04 + 0.50 * eSide * eSide);
    float wisp = smoothstep(0.58, 0.78, detail) * (1.0 - dens);
    float cm = dens * skyMask * 0.52 * uSkyCloud;
    col = mix(col, cloudCol, cm);
    col += vec3(0.30, 0.10, 0.05) * wisp * skyMask * 0.10 * uSkyCloud;
  }

  if (uEclipseVis > 0.5 && uSkyCloud > 0.001) {
    float er = max(uEclipseR, 0.004);
    vec2 ed = (uv - uEclipseUV) * vec2(uAspect, 1.0);
    float d = length(ed);
    float aa = er * 0.014 + 0.0006;
    float disc = 1.0 - smoothstep(er - aa, er + aa, d);
    float corona = exp(-max(d - er, 0.0) / (er * 0.62));
    corona *= 1.0 - smoothstep(er * 2.35, er * 3.20, d);
    corona *= smoothstep(er * 1.01, er * 1.10, d);   // 不讓冠冕滲進黑日本體
    float ring = exp(-pow((d - er * 1.025) / (er * 0.030 + 0.0004), 2.0));
    float halo = exp(-pow((d - er * 1.34) / (er * 0.27 + 0.0004), 2.0));
    float em = skyMask * uSkyCloud;
    col = mix(col, vec3(0.0030, 0.0018, 0.0055), disc * em);
    col += (vec3(0.10, 0.22, 0.40) * corona * 0.42
          + vec3(1.00, 0.58, 0.30) * ring * 1.45
          + vec3(0.32, 0.46, 0.64) * halo * 0.10) * em;
    // 日冕邊緣的一點鑽石光（不對稱，避免像貼紙）
    float da = -0.62;
    vec2 dpt = vec2(cos(da), sin(da)) * er * 1.015;
    float diamond = exp(-length(ed - dpt) / (er * 0.085 + 0.0004));
    col += vec3(1.00, 0.93, 0.78) * diamond * 0.16 * em;
    // 一小片雲從黑日前方掠過（不是蓋死，是讓天體有空間感）
    col = mix(col, cloudCol, cloudDensity * em * 0.10);
  }

  // ── 4c. ★human65 生物螢光背光暈（螢幕空間，不寫 depth） ──
  //   舊版用 22 層幾何圓盤畫在生物背後，會把 depth 寫成近景 → 天空雲/黑日
  //   被挖出一個大洞。改成後製的柔光暈：只加在「生物後方」的遠深度，
  //   生物本體與前景岩石不會被染色，雲層也能完整通過。
  if (uAuraVis > 0.5) {
    float ar = max(uAuraR, 0.004);
    vec2 ad = (uv - uAuraUV) * vec2(uAspect, 1.0);
    float adist = length(ad);
    float zBg = linZ(depthRaw(uv));
    float bgMask = smoothstep(13.0, 24.0, zBg);
    float auraCore = exp(-pow(adist / (ar * 1.30 + 0.0001), 2.0));
    float auraWide = exp(-pow(adist / (ar * 3.40 + 0.0001), 1.35)) * 0.30;
    col += vec3(0.06, 0.16, 0.34) * (auraCore + auraWide) * bgMask * 0.70;
  }

  // ── 5. 分層 Bloom：三圈 poisson 近似 ──
  //    近光暈（~5px）＋ 主體（14px）＋ 外圈大半徑（56px）→ 有核心也有大範圍暈光
  const int N = 8;
  vec3 bloom = vec3(0.0);
  float wSum = 0.0;
  // 外圈大半徑（8 點，門檻稍低讓中亮部也參與）
  {
    vec2 bloomR = px * 56.0;
    for (int i = 0; i < 8; i++) {
      float a = 6.28318 * (float(i) + 0.5) / 8.0;
      vec3 s = scene(uv + vec2(cos(a), sin(a)) * bloomR);
      bloom += s * smoothstep(0.52, 1.0, lum(s)) * 0.8;
      wSum += 0.8;
    }
  }
  // 主體圈（14px）
  {
    vec2 bloomR = px * 14.0;
    for (int i = 0; i < N; i++) {
      float a = 6.28318 * float(i) / float(N);
      vec3 s = scene(uv + vec2(cos(a), sin(a)) * bloomR);
      bloom += s * smoothstep(0.62, 1.0, lum(s));
      wSum += 1.0;
    }
  }
  // 近光暈（5px，加權最高 → 核心最亮）
  {
    vec2 bloomR = px * 5.0;
    for (int i = 0; i < N; i++) {
      float a = 6.28318 * (float(i) + 0.5) / float(N);
      vec3 s = scene(uv + vec2(cos(a), sin(a)) * bloomR);
      bloom += s * smoothstep(0.62, 1.0, lum(s)) * 1.6;
      wSum += 1.6;
    }
  }
  bloom /= wSum;
  // ★human65：泛光帶一點暖 halation（高光不再只是白色光暈，像底片乳劑的暖溢光）
  col += bloom * uBloom * 2.2 * mix(vec3(1.0), vec3(1.10, 0.86, 0.68), 0.34);

  // ── 5b. 變形鏡頭水平光條：只讓真正的高光往左右拉，不把整張圖提亮 ──
  if (uStreak > 0.001) {
    vec3 streak = vec3(0.0);
    float sw = 0.0;
    for (int i = 1; i <= 4; i++) {
      float o = float(i) * 7.0;
      vec2 off = vec2(o / uRes.x, 0.0);
      vec3 a = scene(uv + off);
      vec3 b = scene(uv - off);
      float wa = 1.0 / float(i);
      streak += (a * max(lum(a) - 0.56, 0.0) + b * max(lum(b) - 0.56, 0.0)) * wa;
      sw += wa;
    }
    col += (streak / max(sw, 0.001)) * vec3(0.30, 0.48, 1.0) * uStreak;
  }

  // ── 6. ACES tone mapping：電影感高光滾降（uContrast 控制混合量） ──
  //    比純 S 曲線好處：亮部平滑壓縮不死白、暗部自然抬一點點
  col *= 0.94;                                           // 進 ACES 前壓半格，保留黑位
  col = mix(col, aces(col * 1.18), clamp(uContrast, 0.0, 1.0));
  float lumNow = lum(col);
  col = mix(vec3(lumNow), col, 1.0 + uContrast * 0.24);   // 飽和微增（避免塑膠過豔）

  // ── 6b. 分級調色：暗部推冷青藍、亮部推暖 → 紅色場景拉出冷暖層次 ──
  float l2 = lum(col);
  float shadowW = 1.0 - smoothstep(0.04, 0.44, l2);
  float highW = smoothstep(0.42, 0.92, l2);
  col += uGrade * (shadowW * vec3(-0.020, 0.002, 0.043)
                 + highW * vec3(0.034, 0.016, -0.018));
  col = max(col, vec3(0.0));

  // ★human65：遠景大氣色 —— 只抹在 55~145 單位的遠山/地平帶（近景樹木不碰），
  //   和 shader 的深色霧脫鉤：遠山有暖霾、近景仍保有暗部錨點。
  float zAtmo = linZ(depthRaw(uv));
  float atmo = smoothstep(55.0, 82.0, zAtmo) * (1.0 - smoothstep(100.0, 145.0, zAtmo)) * 0.150;
  col = mix(col, uHazeColor, atmo);

  // ── 7. 暗角：四角壓暗（順滑，最外圈 ~65%） ──
  col *= 1.0 - smoothstep(0.28, 0.86, r) * uVig * 0.62;

  // ── 8. 膠片顆粒：極輕微、隨時間抖動（暗部略多） ──
  float g = hash(uv * uRes + fract(uTime) * 100.0);
  col += (g - 0.5) * uGrain * (0.035 + 0.055 * (1.0 - lum(col)));

  // ── 9. Dither 去色帶：輸出端 ±1 LSB 三角機率密度（TPDF）──
  //    8-bit 量化會把平滑漸層（天空）切成色帶；±1 LSB 的抖動把帶打散成人眼看不見的顆粒
  float d1 = hash(uv * uRes + fract(uTime * 13.7) * 71.0);
  float d2 = hash(uv * uRes + fract(uTime * 7.3) * 37.0 + 19.19);
  col += ((d1 + d2) - 1.0) * (1.0 / 255.0);

  // ★human61 除錯：?depthdbg=1 看線性深度（近=白）、=2 看 SSAO
  if (uDebug > 0.5) {
    if (uDebug < 1.5) {
      float z = linZ(depthRaw(uv));
      col = vec3(clamp(1.0 - z / 60.0, 0.0, 1.0));
    } else {
      col = vec3(aoDbg);
    }
  }

  gl_FragColor = vec4(col, 1.0);
}`;
