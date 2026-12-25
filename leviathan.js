// ============================================================================
// leviathan.js — 深海圖靈利維坦：模型容器 + 游動動畫 + 着色
// ----------------------------------------------------------------------------
// 模型資料來自 Blender（data/leviathan.js，window.LEVIATAN，原始 7 部件）：
//   torso（軀幹） belly（腹膜） eyes（複眼） —— 採用
//   horn_base/mid/tip（角冠） antenna（羽鬚） —— 已依需求刪除，載入時丟棄
// 另在 JS 端程序化建立觸手 ×16（buildTentacles）與環境物件（海床/礁岩/枯樹/…）。
// 每幀：把「基礎頂點」按物理規則位移 → 「動畫頂點」，再丟給 WEBGL 畫。
// ============================================================================

const LEVI_BUILD = "human75";   // 腳本版本（與 index.html 的 BUILD_TAG 比對 → HUD 徽章防舊快取）

// ---------------------------------------------------------------------------
// human71 深淵同化：吃「對應性狀」的地形獸 → 把獵物併入身體、長出器官（不再收集六色）
//   脊刺／翼膜／甲殼／代謝／神經觸手／聲納 —— 六種器官各自 Lv1→Lv5
//   性狀色只用來辨識獵物與器官微光；身體本身走暗色幾丁質、骨質與濕膜，不用霓虹彩虹。
//   人形化鎖 0（MUT_EVOLVE）：humanStage() 永遠回全 0、uAlien 恆 0 → 臉/手/腿/站姿永不出現
// ---------------------------------------------------------------------------
const MUT_EVOLVE = true;
const MUT_DEFS = [
  { key: "red",    name: "脊刺",   code: "DORSAL SPINES",      accent: [178, 90, 70],  glow: [236, 132, 88] },
  { key: "blue",   name: "翼膜",   code: "PECTORAL MEMBRANE",  accent: [92, 138, 170], glow: [118, 178, 214] },
  { key: "green",  name: "甲殼",   code: "CHITIN PLATING",     accent: [104, 142, 120], glow: [132, 184, 156] },
  { key: "yellow", name: "代謝",   code: "METABOLIC DRIVE",    accent: [178, 142, 78], glow: [216, 176, 104] },
  { key: "purple", name: "觸手",   code: "NEURAL TENDRILS",    accent: [128, 98, 154], glow: [158, 128, 190] },
  { key: "cyan",   name: "聲納",   code: "SONAR ORGAN",        accent: [100, 164, 174], glow: [132, 198, 204] },
];
const MUT_ROMAN = ["—", "Ⅰ", "Ⅱ", "Ⅲ", "Ⅳ", "Ⅴ"];
const mutRoman = lv => MUT_ROMAN[Math.max(0, Math.min(5, lv | 0))];

// ---------------------------------------------------------------------------
// GLSL 着色器：有機深海皮層 / 純生物發光 都靠它
//   - 漫射光（固定方向的深海頂光）
//   - 菲涅爾邊緣光（生物螢光的青色輪廓）
//   - 假次表面散射（背光處透出的暖洋紅）
// ---------------------------------------------------------------------------
const LEVI_VERT = `
attribute vec3 aPosition;
attribute vec3 aNormal;
uniform mat4 uModelViewMatrix;
uniform mat4 uProjectionMatrix;
varying vec3 vN;      // 世界空間法線（模型不整體旋轉 → 直接用 aNormal）
varying vec3 vP;      // 世界空間位置
void main() {
  vP = aPosition;
  vN = aNormal;
  gl_Position = uProjectionMatrix * uModelViewMatrix * vec4(aPosition, 1.0);
}`;

const LEVI_FRAG = `
precision highp float;
varying vec3 vN;
varying vec3 vP;
uniform vec4 uMaterialColor;   // p5 自動把 fill() 的顏色塞進來
uniform float uBio;            // 生物螢光亮度 0~2
uniform float uMode;           // 0 = 有機皮層 / 1 = 純發光
uniform float uRim;            // 螢光邊強度（環境物件調低，避免海床整片發亮）
uniform vec3 uCamEye;          // 攝影機世界座標（算視線用）
uniform vec3 uFogColor;        // 環境底色（遠處霧化的目標色，= background）
uniform vec3 uAmb;             // 環境光（深海=灰 / 逆世界=暗紫紅）
uniform vec3 uTopColor;        // 頂光顏色（深海=白 / 逆世界=風暴暗紅）
uniform float uFlash;          // 怪奇物語式紅色閃電片光 0~1
uniform float uBump;           // 微觀凹凸強度（表面「材質顆粒」感，0=塑膠般光滑）
uniform float uSpec;           // 高光強度（濕潤表皮的反光斑）
uniform float uShine;          // 高光銳度（大=小而亮的濕點、小=大而柔的光澤）
uniform float uAO;             // 假環境光遮蔽強度（朝下的面變深 → 貼地感）
uniform float uFFlip;          // framebuffer 內渲染時投影會上下翻轉（繞序跟著反）→ gl_FrontFacing 判斷要對調
uniform float uAlien;          // 人形化程度 0~1（每吞一隻地行獸累積）→ 蒼白人膚 + 黑紅血管皺褶（威可那）
uniform float uChitin;         // 🟢甲殼硬化 0~1（human55 特徵）→ 幾丁質板節帶爬上皮膚（只有身體繪製群組給非 0）
uniform float uWing;           // 🔵蝠翼展開 0~1（human56）→ 翼區（物件 |x| 大）染熾藍＋自發光（不再只是默默變寬）
uniform float uSurf;           // human74 生物表面材質：0=環境/地行獸 1=皮膚・翼膜 2=神經觸手 3=鈣化骨棘
uniform float uFury;           // 🟡疾走狂暴 0~1（human56）→ 全身熾黃邊光（放電感，一眼可辨）
uniform float uMottle;         // 環境地表大尺度色斑 0/1（只給海床/紅土開 → 斑駁更寫實）
uniform float uGlass;          // ★human60 環境玻璃釉層 0/1（只給環境群組；生物/地行獸不吃）
uniform float uGlassK;         // ★human62 每部件玻璃權重（骨骸/枯枝較乾；預設 1）
uniform float uFogStart;       // 距離霧起始距離（環境近起 → 景深；生物晚起 → 主體清楚）
uniform float uFogDens;        // 距離霧密度（越大越快融進地平霾）
uniform float uCrack;          // 逆世界乾裂地縫的餘燼微光 0/1（只開地面群組）
uniform float uT;              // 時間（裂縫餘燼呼吸用）
uniform float uAssim;          // human71：同化波及強度 0~1（只有生物身體吃）
uniform float uAssimT;         // 同化波沿 Y 軸的進度 0~1（頭→尾）
uniform vec3  uAssimColor;     // 同化波的性狀色（低飽和）
uniform float uAssimFull;      // 1＝完全體的蒼白大震波（掃描線更亮）
uniform float uMat;            // 材質：0=無 1=岩 2=樹皮 3=泥土 4=藤蔓 5=皮膚 6=甲殼 7=草 8=落葉 9=貝殼 10=骨骸
uniform vec3 uTexOrg;          // 物件空間原點（紋理「黏」在物件上，移動時不游泳；0=靜態環境）
uniform float uTexYaw;         // 物件朝向繞 Z 弧度（0 → 物件空間＝世界空間）

// ---- 程序化材質用的 3D 值噪聲（不需要貼圖，純數學）----
float h31(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float vn(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);                 // 平滑插值
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x),
                 mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x),
                 mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
}

// ---- 多倍頻 fbm / ridged：單倍頻噪声太糊，真材質要有粗有細 ----
float fbm3(vec3 p) {                              // 3 倍頻（粗+中+細）
  float s = 0.500 * vn(p);
  s += 0.250 * vn(p * 2.03 + 11.3);
  s += 0.125 * vn(p * 4.11 + 23.7);
  return s * 1.143;                               // 權重和 0.875 → 歸一到 ~0..1
}
float fbm4(vec3 p) {                              // 4 倍頻（岩塊面用，細節再多一層）
  float s = 0.500 * vn(p);
  s += 0.250 * vn(p * 2.03 + 11.3);
  s += 0.125 * vn(p * 4.11 + 23.7);
  s += 0.0625 * vn(p * 8.29 + 41.1);
  return s * 1.0667;                              // 權重和 0.9375
}
float ridge3(vec3 p) {                            // 山脊線：峰在 n=0.5 → 連成「線狀裂縫網」
  float s = 0.55 * (1.0 - abs(2.0 * vn(p) - 1.0));
  s += 0.30 * (1.0 - abs(2.0 * vn(p * 2.13 + 7.7) - 1.0));
  s += 0.15 * (1.0 - abs(2.0 * vn(p * 4.41 + 19.1) - 1.0));
  return s;
}

// 各材質的「微觀地形」高度場（給法線擾動 → 光打上去有真的凹凸起伏）
float matH(vec3 p) {
  if (uMat > 9.5) return fbm3(p * 5.0) * 0.52 + vn(vec3(p.x * 3.2, p.y * 3.2, p.z * 15.0)) * 0.48; // 骨骸：鈣質細孔＋縱向骨紋
  if (uMat > 8.5) return fbm3(p * 5.2) * 0.55 + ridge3(vec3(p.x * 7.0, p.y * 2.0, p.z * 7.0) + 13.0) * 0.45; // 貝殼：放射肋
  if (uMat > 7.5) return fbm3(p * 7.0) * 0.62 + ridge3(vec3(p.x * 9.0, p.y * 9.0, p.z * 3.0) + 29.0) * 0.38; // 落葉：葉脈
  if (uMat > 6.5) return vn(vec3(p.x * 13.0, p.y * 13.0, p.z * 3.0)) * 0.70 + vn(p * 4.0 + 7.0) * 0.30; // 草：縱向纖維
  if (uMat > 5.5 && uMat < 6.5) {                                      // 甲殼：板節帶起伏 + 幾丁質顆粒
    return fbm3(p * 6.0) * 0.55 + (0.5 + 0.5 * sin(p.y * 9.0)) * 0.45;
  }
  if (uMat > 4.5) {                                                    // 皮膚：細皺 + 毛孔顆粒（human74：降低頻率避免砂紙閃點）
    if (uSurf > 2.5) return fbm3(vec3(p.x * 4.5, p.y * 4.5, p.z * 12.0)) * 0.70 + vn(vec3(p.x * 14.0, p.y * 14.0, p.z * 5.0)) * 0.30;   // 骨棘：鈣質直紋
    if (uSurf > 1.5) return fbm3(vec3(p.x * 5.5, p.y * 1.6, p.z * 5.5)) * 0.72 + vn(vec3(p.x * 10.0, p.y * 2.5, p.z * 10.0)) * 0.28;    // 觸手：縱向筋束
    if (uSurf > 0.5 && uWing > 0.1 && abs(p.x) > 0.75) return fbm3(vec3(p.x * 2.0, p.y * 1.0, p.z * 2.0)) * 0.75;   // 翼膜：低頻薄膜起伏
    return fbm3(p * 4.2) * 0.72 + vn(p * 10.0) * 0.28;                 // 軀幹皮膚：較軟的細皺
  }
  if (uMat > 3.5) return fbm3(p * 3.6);                                // 藤蔓：皺皮斑塊
  if (uMat > 2.5) return fbm3(p * 3.0) * 0.54 + vn(p * 12.0) * 0.24
                      + ridge3(vec3(p.x * 2.4, p.y * 0.55, p.z * 2.4) + 31.0) * 0.22;   // 泥土：團粒 + 細砂 + 風蝕砂紋
  if (uMat > 1.5) {                                                    // 樹皮：縱向溝紋（xy 高頻、z 低頻 → 條紋沿樹幹直走）
    vec3 q = vec3(p.x * 5.2, p.y * 5.2, p.z * 1.15);
    return vn(q) * 0.72 + vn(q * 2.6 + 5.0) * 0.28;
  }
  if (uMat > 0.5) return fbm4(p * 1.55) * 0.68 + ridge3(p * 4.6) * 0.32;  // 岩：塊面 + 碎裂
  return vn(p * 2.1);                                                  // 預設：跟舊版一模一樣（身體皮膚不變）
}

void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(uCamEye - vP);         // 指向攝影機
  float dist = length(uCamEye - vP);        // 距離（霧 / 裂縫淡出共用）
  // ---- 物件空間紋理座標 tp：把世界座標轉回「物件自己的方向」→ 紋理黏在表面 ----
  //（uTexOrg/uTexYaw = 0 時 tp ≡ vP → 靜態環境行為完全不變）
  vec3 dv = vP - uTexOrg;
  float cty = cos(uTexYaw), sty = sin(uTexYaw);
  vec3 tp = vec3(dv.x * cty + dv.y * sty, -dv.x * sty + dv.y * cty, dv.z);
  // p5 用 CW 當正面（跟標準 GL 相反）→ 反過來判斷
  //（畫進 framebuffer 時 p5 的 framebuffer 相機會把投影上下翻轉 → 繞序反了 → 判斷要對調）
  if (gl_FrontFacing == (uFFlip < 0.5)) N = -N;
  vec3 Ltop = normalize(vec3(0.2, 0.32, 0.92));   // 世界空間「深海頂光」
  vec3 Lcam = normalize(V + vec3(0.0, 0.0, 0.45)); // 攝影機方向補光（探照燈）

  // ---- 微觀凹凸：材質高度場的梯度擾動法線 → 表面有顆粒/溝紋/皺褶，不再像光滑塑膠 ----
  //     離太遠會閃爍 → 依距離淡出
  float bumpFade = clamp(1.0 - length(uCamEye - vP) * 0.032, 0.0, 1.0);   // ★human57：0.024→0.032（中距離少一點高頻閃爍）
  if (uMode < 0.5 && uBump > 0.0 && bumpFade > 0.01) {
    vec3 T = normalize(cross(N, abs(N.z) < 0.99 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0)));
    vec3 B = cross(N, T);
    float e = 0.09;
    float h0 = matH(tp);
    float hT = matH(tp + T * e);
    float hB = matH(tp + B * e);
    // 各材質凹凸強度（樹皮溝紋最立體、岩塊碎裂次之；預設 0.16 = 舊版身體皮膚）
    float bAmp = 0.16;
    if (uMat > 0.5 && uMat < 1.5) bAmp = 0.34;        // ★human62：岩面凹凸收斂（0.40→0.34）→ 減少白點閃爍
    else if (uMat > 1.5 && uMat < 2.5) bAmp = 0.40;   // 樹皮：溝紋立體
    else if (uMat > 2.5 && uMat < 3.5) bAmp = 0.32;   // 泥土：團粒起伏（0.26→0.32）
    else if (uMat > 3.5 && uMat < 4.5) bAmp = 0.30;   // 藤蔓：皺皮（0.24→0.30）
    else if (uMat > 4.5 && uMat < 5.5) {               // human74：依表面收斂凹凸 —— 骨棘最乾、觸手筋束、皮膚柔皺
      if (uSurf > 2.5) bAmp = 0.10;
      else if (uSurf > 1.5) bAmp = 0.08;
      else bAmp = 0.11;
    }
    else if (uMat > 5.5 && uMat < 6.5) bAmp = 0.42;   // 甲殼：板節立體
    else if (uMat > 6.5 && uMat < 7.5) bAmp = 0.20;   // 草：葉片縱向纖維
    else if (uMat > 7.5 && uMat < 8.5) bAmp = 0.16;   // 落葉：葉脈
    else if (uMat > 9.5) bAmp = 0.22;                 // 骨骸：乾燥細孔（不吃濕亮）
    else if (uMat > 8.5) bAmp = 0.26;                 // 貝殼：肋紋
    N = normalize(N - (T * (hT - h0) + B * (hB - h0)) / e * uBump * bAmp * bumpFade);
  }

  float diff = max(dot(N, Ltop), 0.0);                    // 頂光漫射
  float fill = max(dot(N, Lcam), 0.0);                    // 補光漫射
  float fres = pow(1.0 - abs(dot(N, V)), 3.0);            // 菲涅爾邊緣
  float sss  = pow(max(dot(-N, Ltop), 0.0), 2.0);         // 背光透光(次表面)

  vec3 rim  = vec3(0.15, 0.95, 1.0);   // 電光青
  vec3 warm = vec3(1.0, 0.30, 0.52);   // 次表面暖洋紅
  vec3 base = uMaterialColor.rgb;
  float groundWet = 0.0;                     // ★human65：逆世界濕地/鹽斑權重（供玻璃反射使用）
  // 顏色微變化：大尺度噪聲讓平面色不再死板（樹皮/沙地/皮層各自的斑駁）
  if (uMode < 0.5) base *= 0.90 + 0.20 * vn(tp * 0.55 + 13.7);
  // 環境地表斑駁（uMottle）：更大尺度的明暗 + 色相漂移 → 沙丘/紅土有大片色塊變化
  if (uMode < 0.5 && uMottle > 0.5) {
    float m1 = vn(tp * 0.09 + 71.0);          // 超大尺度（~10 單位色塊）
    float m2 = vn(tp * 0.33 + 37.0);          // 中尺度（~3 單位斑點）
    float m3 = vn(tp * 1.45 + 17.0);          // 細尺度（~0.7 單位顆粒）→ 近看有微紋理
    base *= 0.50 + 0.92 * m1;                 // 明暗差再拉大 → 近景地面大塊色斑看得見
    base = mix(base, base * vec3(1.24, 0.94, 0.76), m2 * 0.60 * (1.0 - uAlien * 0.75));   // 斑處偏暖（沙/鏽）；人形期淡出 → 均勻蒼白膚
    base *= 0.92 + 0.16 * m3;                 // 顆粒級微調 → 近看「細緻」不平
  }
  // ---- 材質紋理（uMat）：模擬現實材質的顏色紋理（岩理/樹皮溝紋/土壤團粒/藤蔓斑）----
  if (uMode < 0.5 && uMat > 0.5) {
    float close = clamp(1.0 - dist * 0.026, 0.0, 1.0);   // 高頻細節中距離就可見（遠了才淡出防閃）
    // ★超高頻（毛孔/晶點級）用更快的淡出：遠景看是「噪點」，近看才該開
    float closeH = clamp(1.0 - dist * 0.055, 0.0, 1.0);
    if (uMat < 1.5) {
      // ===== 岩石：大尺度色塊 + 中頻角狀稜面 + 裂縫網 + 礦物晶點（花崗/玄武岩感）=====
      float broad = fbm3(tp * 0.75 + 5.0);
      float macro = clamp(1.0 - dist * 0.16, 0.0, 1.0);  // ★只有貼到 6 單位內才算「極近」
      float bw = 0.82 - 0.45 * macro;                    // ★極近時壓低大尺度雲狀 → 雲狀佔滿畫面就是「軟糊」元凶
      float mid = ridge3(tp * 1.7 + 9.0);                // ★中頻山脊線＝角狀稜面（只有 fbm 會像雲一樣軟）
      float crack = smoothstep(0.64, 0.94, ridge3(tp * 2.6 + 17.0));   // 閾值放寬 → 裂縫網更清楚
      base *= (0.96 - bw * 0.5) + bw * broad;            // 明暗色塊（平均亮度恆 0.96，遠近一致）
      base *= 0.80 + 0.32 * mid;                         // ★角狀明暗層 → 近看是「岩石稜面」不是軟雲
      base = mix(base, base * vec3(1.12, 1.03, 0.88), smoothstep(0.55, 0.82, broad)); // 亮塊偏暖（石英/鏽斑）
      base *= 1.0 - 0.66 * crack;                        // 裂縫沉暗（有深度感）
      // ★human62：白雲母閃點太像雪/雜訊 → 改成少量低對比礦物脈；黑斑也收斂
      float speck = vn(tp * 26.0 + 61.0);
      base += vec3(0.022, 0.020, 0.018) * step(0.997, speck) * closeH;
      base *= 1.0 - 0.22 * step(speck, 0.022) * closeH;
      float strata = 0.5 + 0.5 * sin(tp.z * 6.5 + fbm3(tp * 0.8 + 5.0) * 5.0);
      base *= 0.94 + 0.10 * strata;                       // 沉積層理（水平細帶）
      float vein = smoothstep(0.90, 0.995, ridge3(vec3(tp.x * 2.0, tp.y * 2.0, tp.z * 1.0) + 37.0));
      base = mix(base, base * vec3(1.10, 1.05, 0.96), vein * 0.24 * close); // 低對比礦脈
      float grit = vn(tp * 44.0 + 23.0);                 // ★超細顆粒（近看砂紙感）
      base *= 0.90 + 0.18 * grit * closeH;               // ★human62：收斂（0.30→0.18）→ 少一點白噪
      float rough = fbm3(tp * 7.5 + 3.0);                // ★中高頻碎石面（0.08–0.3u 碎屑 → 極近看是「碎石脆面」不是軟雲）
      base *= 0.85 + 0.30 * rough;
    } else if (uMat < 2.5) {
      // ===== 樹皮：縱向溝紋（深溝暗、稜線風化偏灰白）+ 枯木深裂 =====
      vec3 q = vec3(tp.x * 4.6, tp.y * 4.6, tp.z * 1.05);
      float grooves = vn(q);                             // 頻率沿 z 拉長 → 直向紋
      float fine = vn(q * 3.1 + 9.0);
      float crackT = smoothstep(0.76, 0.98, ridge3(vec3(tp.x * 3.0, tp.y * 3.0, tp.z * 0.8) + 31.0));
      base *= 0.50 + 0.86 * grooves;                     // 溝紋明暗對比（拉大 → 遠一點也讀得到）
      base *= 0.84 + 0.30 * fine;                        // 細紋理
      base *= 1.0 - 0.55 * crackT;                       // 深裂（枯木開裂）
      base = mix(base, base * vec3(1.16, 1.07, 0.90), smoothstep(0.62, 0.88, grooves) * 0.55); // 稜線風化
    } else if (uMat < 3.5) {
      // ===== 泥土：團粒 + 細砂 + 嵌入的小礫石 + 風蝕砂紋 + 乾濕暗斑 =====
      float clump = fbm3(tp * 2.2 + 13.0);
      float sand = vn(tp * 17.0 + 3.0);
      float grit = vn(tp * 9.0 + 77.0);
      base *= 0.66 + 0.64 * clump;                       // 大小團粒（對比加大）
      // ★human59 寫實：風蝕砂紋 —— 沿單一風向拉長的脊線（近看才開，遠景避免閃爍）
      float wind = ridge3(vec3(tp.x * 3.4, tp.y * 0.85, tp.z * 3.4) + 121.0);
      base *= 0.85 + 0.32 * wind * close;
      base *= 0.87 + 0.30 * sand * close;                // 細砂粒（近看）
      float ripple = 0.5 + 0.5 * sin(tp.x * 1.35 + tp.y * 0.35 + fbm3(tp * 0.7 + 33.0) * 4.0);
      base *= 0.96 + 0.07 * ripple;                       // 大尺度風成波痕（不是單色平面）
      base = mix(base, base * 1.40 + vec3(0.02), step(0.905, grit) * close * 0.8);  // 礫石微亮
      // ★human59 寫實：細碎黑礫（近看地面有「雜質」而不是單色塗料）
      float darkGrit = vn(tp * 23.0 + 155.0);
      base *= 1.0 - 0.35 * step(darkGrit, 0.055) * close;
      // ★human59 寫實：大片乾濕/鹽斑（濕處偏冷暗 → 地表不再一片均勻紅）
      float damp = fbm3(tp * 0.62 + 201.0);
      base = mix(base, base * vec3(0.68, 0.73, 0.82), smoothstep(0.60, 0.86, damp) * 0.45);
      // ★human59 寫實：凹陷（風蝕谷線）壓暗 → 地面有真的「溝壑凹感」
      float cav = ridge3(tp * 1.9 + 301.0);
      base *= 0.82 + 0.18 * smoothstep(0.20, 0.70, cav);
      // ★human62：乾裂泥板（暗線）＋逆世界表層乾灰（深海不啟用）
      float plate = ridge3(vec3(tp.x * 1.15, tp.y * 1.15, tp.z * 0.8) + 401.0);
      base *= 1.0 - 0.28 * smoothstep(0.80, 0.96, plate);
      float dryK = clamp((uTopColor.r - uTopColor.b) * 1.5, 0.0, 1.0);
      float ashPatch = smoothstep(0.55, 0.86, fbm3(tp * 0.85 + 173.0));
      base = mix(base, base * vec3(1.16, 1.10, 0.98), ashPatch * 0.20 * dryK);

      // ★human65：鹽霜／乾泥大片淺斑（讓紅土不再是單一紅色地毯）
      float salt = smoothstep(0.54, 0.82, fbm3(tp * 0.135 + 401.0))
                 * smoothstep(0.20, 0.75, fbm3(tp * 0.52 + 77.0));
      base = mix(base, vec3(0.47, 0.40, 0.34), salt * 0.30 * dryK);
      base *= 1.0 - 0.16 * salt * dryK;

      // ★human65：低窪濕地（after rain 的黑亮泥/薄水膜）
      //   風化谷線 + 低頻噪聲決定水窪；只在逆世界開啟（dryK>0），深海保持原樣。
      float basin = 1.0 - smoothstep(0.34, 0.74, ridge3(tp * 0.42 + 611.0));
      float puddle = smoothstep(0.50, 0.74, fbm3(tp * 0.235 + 527.0))
                   * (0.35 + 0.65 * basin) * dryK;
      groundWet = puddle;
      base = mix(base, base * vec3(0.50, 0.55, 0.68), puddle * 0.60);
      // 水膜邊緣的鹽圈：濕→乾交界先析出一圈淺鹽
      float rimSalt = smoothstep(0.38, 0.52, puddle) * (1.0 - smoothstep(0.58, 0.78, puddle));
      base = mix(base, vec3(0.58, 0.50, 0.43), rimSalt * 0.22 * dryK);
    } else if (uMat < 4.5) {
      // ===== 藤蔓皮：深色斑塊（腐斑/苔斑）+ 細孔 =====
      float blotch = fbm3(tp * 2.8 + 27.0);
      float pores = vn(tp * 14.0 + 5.0);
      float fiber = vn(vec3(tp.x * 11.0, tp.y * 2.6, tp.z * 11.0) + 63.0);  // ★沿管走向纖維紋
      base *= 0.58 + 0.72 * blotch;                      // 斑塊對比拉大（0.66+0.58 → 軟陶感消除）
      base = mix(base, base * vec3(0.70, 0.60, 0.60), smoothstep(0.62, 0.9, blotch) * 0.7);
      base *= 0.90 + 0.20 * pores * close;
      base *= 0.92 + 0.16 * fiber * close;               // ★纖維細紋（藤蔓像肌束/繩不是軟陶）
    } else if (uMat < 5.5) {
      // ===== 生物表面（human74）：依 uSurf 分材質 —— 皮膚/翼膜、神經觸手、鈣化骨棘各自一套 =====
      if (uSurf > 2.5) {
        // 鈣化骨棘：先做炭黑根→風化骨白尖端，再疊鈣質縱紋+細孔+土漬（不然尖端會被混色洗成素面）
        float cal = vn(vec3(tp.x * 4.2, tp.y * 4.2, tp.z * 11.0) + 17.0);
        float poreB = vn(tp * 22.0 + 9.0);
        float tipB = smoothstep(0.55, 1.95, tp.z);
        base = mix(base, vec3(0.36, 0.42, 0.41), tipB * 0.72);   // 冷調風化骨白（暖光下才轉象牙）
        base *= 0.84 + 0.24 * cal * close;                       // 縱向鈣質紋
        base *= 0.94 + 0.10 * poreB * closeH;                    // 細孔
        float stainB = fbm3(vec3(tp.x * 1.9, tp.y * 1.9, tp.z * 1.2) + 41.0);
        base = mix(base, base * vec3(0.68, 0.64, 0.58),
                   smoothstep(0.56, 0.86, stainB) * (0.16 + 0.38 * tipB));   // 根部土漬／尖端風化斑
      } else if (uSurf > 1.5) {
        // 神經觸手：縱向筋束 + 低對比皮質（暗灰靛藍濕膜，不再出現紫粉彩色花斑）
        float fiber = fbm3(vec3(tp.x * 3.6, tp.y * 1.15, tp.z * 3.6) + 11.0);
        float ridge = 0.5 + 0.5 * sin(tp.y * 5.0 + fbm3(tp * 1.7 + 23.0) * 2.1);
        base *= 0.92 + 0.12 * fiber;
        base *= 0.985 + 0.03 * ridge * close;
        base *= 0.985 + 0.03 * vn(tp * 20.0 + 7.0) * closeH;
      } else {
        // 軀幹 / 腹膜：濕潤有機皮層 —— 細皺低對比、同色系明暗（不再紫/青/粉花斑）
        float pore = vn(tp * 25.0 + 7.0);
        float micro = fbm3(tp * 9.5 + 61.0);
        float tone = fbm3(tp * 1.55 + 88.0);
        base *= 0.93 + 0.14 * micro;
        base *= 0.975 + 0.05 * pore * closeH;
        base = mix(base, base * vec3(1.045, 0.985, 0.95), smoothstep(0.56, 0.84, tone) * 0.26);
        base = mix(base, base * vec3(0.955, 0.99, 1.025), smoothstep(0.56, 0.84, 1.0 - tone) * 0.20);
      }
    } else if (uMat < 6.5) {
      // ===== 甲殼（地行獸）：橫向板節帶 + 幾丁質顆粒 + 縱向刮痕 =====
      float plate = 0.5 + 0.5 * sin(tp.y * 9.0);        // 板節（物件空間 Y＝身體長軸 → 一節一節）
      float seam = smoothstep(0.84, 1.0, plate);        // 板節接縫（暗線）
      float chitin = fbm3(tp * 6.5 + 43.0);             // 幾丁質顆粒
      float scratch = ridge3(vec3(tp.x * 9.0, tp.y * 1.3, tp.z * 9.0) + 66.0);  // 沿身體拉長的刮痕
      base *= 0.72 + 0.48 * chitin;
      base *= 0.90 + 0.14 * plate;                       // ★板節整體明暗（每節微差 → 立體分節讀得出來）
      base *= 1.0 - 0.64 * seam;                        // 接縫沉暗（立體分節）
      base *= 1.0 - 0.32 * smoothstep(0.80, 0.97, scratch) * close;  // 戰鬥刮痕（近看）
      base = mix(base, base * vec3(1.28, 1.14, 1.06), smoothstep(0.55, 0.88, chitin) * 0.45);  // 硬殼亮斑
    } else if (uMat < 7.5) {
      // ===== 草/海草：縱向纖維 + 根部沉暗、葉尖偏亮 =====
      float fiber = vn(vec3(tp.x * 15.0, tp.y * 15.0, tp.z * 3.2) + 41.0);
      float tip = smoothstep(-11.6, -9.5, tp.z);
      base *= 0.55 + 0.75 * fiber;
      base = mix(base * 0.70, base * 1.22, tip);              // 根部暗、梢部亮
      base = mix(base, base * vec3(1.25, 1.12, 0.82),
                 smoothstep(0.60, 0.90, fiber) * 0.35 * close);
      base *= 0.92 + 0.12 * vn(tp * 6.0 + 5.0);               // 葉片大尺度色差
    } else if (uMat < 8.5) {
      // ===== 落葉：葉脈 + 腐斑（紅土上的一片鏽色/枯黃）=====
      float vein = ridge3(vec3(tp.x * 8.0, tp.y * 8.0, tp.z * 4.0) + 53.0);
      float blot = fbm3(tp * 3.0 + 17.0);
      base *= 0.70 + 0.45 * blot;
      base = mix(base, base * vec3(1.25, 1.05, 0.75),
                 smoothstep(0.55, 0.85, vein) * 0.50);
      base *= 0.86 + 0.24 * vein;
      base *= 1.0 - 0.22 * smoothstep(0.68, 0.92, blot);      // 腐斑沉暗
    } else if (uMat < 9.5) {
      // ===== 貝殼/珊瑚碎屑：放射肋 + 鈣質亮斑 =====
      float band = 0.5 + 0.5 * sin(length(tp.xy) * 9.0 + fbm3(tp * 3.0 + 3.0) * 4.0);
      base *= 0.78 + 0.35 * band;
      base = mix(base, base * vec3(1.18, 1.12, 1.02),
                 smoothstep(0.60, 0.90, band) * 0.50);
      base *= 0.92 + 0.14 * vn(tp * 14.0 + 71.0);             // 鈣質顆粒
    } else {
      // ===== 骨骸：乾燥鈣質、細孔、土漬/骨黃（不再是紅亮塑膠管）=====
      float calcium = fbm3(tp * 4.0 + 13.0);
      float pore = vn(tp * 22.0 + 7.0);
      float stain = smoothstep(0.60, 0.88, fbm3(tp * 1.7 + 41.0));
      base *= 0.78 + 0.30 * calcium;
      base = mix(base, base * vec3(1.10, 1.04, 0.90),
                 smoothstep(0.55, 0.85, calcium) * 0.50);
      base = mix(base, base * vec3(0.78, 0.70, 0.58), stain * 0.35);  // 土漬/骨黃
      base *= 0.94 + 0.12 * pore * closeH;
    }
  }
  // 人形化皮膚（uAlien）：威可那式 —— 蒼白人膚 + 黑紅血管網 + 高頻皺褶
  float veinGlow = 0.0;                      // 血管發光量（稍後疊進最終顏色）
  float chitGlow = 0.0;                      // 甲殼接縫發光量（稍後疊進 col）
  float wingGlow = 0.0;                      // 翼脈發光量（稍後疊進 col）
  float wingCut = 0.0;                       // human71：翼區壓暗量（避免翼膜被高光洗白）
  if (uAlien > 0.001) {
    vec3 pallid = vec3(0.71, 0.66, 0.63);    // 蒼白灰粉人膚（偏灰 → 像屍皮而不是生肉）
    float wrinkle = vn(tp * 5.5 + 23.0);     // 高頻皺褶（人皮鬆皺感）
    float vein = smoothstep(0.58, 0.86, vn(tp * 2.8 + 51.0));  // 血管網（清楚一點）
    float pore2 = vn(tp * 24.0 + 15.0);      // 毛孔（蒼白皮也要有皮膚顆粒）
    float blot2 = fbm3(tp * 1.9 + 95.0);     // 血色斑（屍斑式深淺不均）
    base = mix(base, pallid * (0.70 + 0.44 * wrinkle), uAlien * 0.92);  // 蒼白膚 + 皺褶明暗
    base *= 1.0 - 0.10 * pore2 * uAlien;     // 毛孔壓暗顆粒
    base = mix(base, base * vec3(1.05, 0.88, 0.87), smoothstep(0.58, 0.85, blot2) * 0.5 * uAlien);  // 紅斑沉澱
    base = mix(base, vec3(0.22, 0.03, 0.05), vein * uAlien * 0.90);     // 黑紅血管沉進皮膚
    rim = mix(rim, vec3(0.95, 0.82, 0.76), uAlien * 0.70);     // 邊光轉蒼白骨感
    warm = mix(warm, vec3(0.55, 0.10, 0.12), uAlien * 0.70);   // 透光轉暗紅血色
    veinGlow = vein * uAlien * (0.35 + 0.45 * uBio);           // 血管微微暗紅發光
  }
  // ★human74：生物底色定調 —— 收斂成冷青/深赭低飽和邊光，移除洋紅透光造成的粉紫蠟感
  if (uSurf > 0.5) {
    rim = vec3(0.16, 0.64, 0.72);              // 冷青輪廓（不霓虹、不偏藍紫）
    warm = vec3(0.70, 0.20, 0.16);             // 深赭紅次表面（僅背光薄邊微透，不再粉洋紅）
  }
  // 🟢甲殼（uChitin，human74 深淵裝甲）：鐵青幾丁質板節 —— 板面暗、板縫窄，只滲一線冷綠微光
  //   舊版綠紫高反差條紋像彩繪／貼紙；新版把板節收成同色系裝甲，只作用在中央軀幹。
  float chitZone = 1.0 - smoothstep(0.42, 0.85, abs(tp.x));
  float chK = uChitin * chitZone;
  if (chK > 0.001) {
    float mB = sin(tp.y * 6.2 + sin(tp.x * 1.4 + tp.z * 0.9) * 0.55);   // 較寬、不規則的橫向板節
    float mBand = 0.5 + 0.5 * mB;
    float mSeam = smoothstep(0.90, 1.0, abs(mB));       // 窄接縫（暗線，不是亮綠帶）
    vec3 mChit = base * (0.80 + 0.28 * mBand);          // 板面明暗（對比收斂）
    mChit *= 1.0 - 0.46 * mSeam;                        // 接縫沉暗（立體板縫）
    mChit = mix(mChit, mChit * vec3(0.85, 0.96, 0.94), chK);   // 只推往鐵青，不染亮綠
    mChit *= 1.0 + 0.08 * pow(mBand, 5.0);              // 板面微弱濕光
    base = mix(base, mChit, chK * 0.88);
    rim = mix(rim, vec3(0.26, 0.42, 0.40), chK * 0.32);
    chitGlow = pow(mSeam, 3.0) * chK;                   // 接縫微光量（col 端只加一點冷綠）
  }
  // 🔵翼膜（uWing，human74 深海薄膜）：墨青黑翼根 → 深海青灰翼梢，薄膜有厚薄與次級斜脈
  //   舊版翼面被整體壓成近純黑、只剩粗亮條紋；新版保留暗青層次，翼脈改細＋柔暈。
  if (uWing > 0.001) {
    float wk = smoothstep(0.45, 0.95, abs(tp.x)) * uWing;           // 翼根就切換成翼膜（避免混到皮膚雜色）
    float wGrad = smoothstep(0.78, 2.35, abs(tp.x));                // 翼根深、翼尖稍亮
    float wAng = atan(tp.y - 0.25, max(abs(tp.x) - 0.45, 0.001));   // 由翼根向外輻射的翼脈座標
    float wPhase = sin(wAng * 14.0 + wGrad * 1.1 + sin(tp.y * 1.7 + tp.z * 0.6) * 0.30);
    float wRad = smoothstep(0.12, 0.55, abs(tp.x) - 0.45);
    float wFine = smoothstep(0.986, 0.9992, abs(wPhase)) * wRad;     // 細翼脈（約舊版 1/3 寬）
    float wHalo = smoothstep(0.86, 0.995, abs(wPhase)) * wRad;      // 翼脈柔暈
    float wSec = smoothstep(0.993, 0.9998, abs(sin(wAng * 31.0 + wGrad * 3.4 + sin(tp.y * 2.3) * 0.5)));
    wSec *= smoothstep(0.95, 1.75, abs(tp.x));                      // 外半翼的次級斜脈
    float mGrain = fbm3(vec3(tp.x * 2.6, tp.y * 1.15, tp.z * 2.6) + 41.0);
    float mFold = 0.5 + 0.5 * sin(wAng * 4.0 + wGrad * 2.2 + mGrain * 1.4);
    vec3 wingDeep = vec3(0.034, 0.056, 0.070);   // 翼根墨青黑
    vec3 wingEdge = vec3(0.084, 0.140, 0.162);   // 翼梢深海青灰
    vec3 wingC = mix(wingDeep, wingEdge, wGrad * 0.85);
    wingC *= 0.85 + 0.24 * mGrain;               // 膜面厚薄（低對比）
    wingC *= 0.95 + 0.08 * mFold;                // 放射狀薄膜褶
    wingC += vec3(0.085, 0.195, 0.215) * wHalo * (0.12 + 0.16 * wGrad);
    wingC += vec3(0.14, 0.32, 0.33) * wFine * (0.32 + 0.26 * wGrad);
    wingC += vec3(0.075, 0.165, 0.19) * wSec * 0.34;
    base = mix(base, wingC, wk * 0.985);                             // 乾淨暗翼膜覆蓋底層皮膚
    rim = mix(rim, vec3(0.22, 0.40, 0.44), wk * 0.40);
    wingGlow = wk * (wFine * (0.16 + 0.34 * wGrad) + wSec * 0.20 + wHalo * 0.05);
    wingCut = smoothstep(0.15, 0.60, abs(tp.x)) * uWing;
  }

  // ★human74：未解鎖翼膜（lv0）的翼面保留極淡放射皮紋 —— 只做同色系明暗，不再加藍色霓虹
  if (uGlass < 0.5 && uMottle < 0.5 && uWing < 0.5) {
    float wingMask = smoothstep(0.55, 1.25, abs(tp.x));
    float veinN = abs(sin(tp.x * 4.6 + sin(tp.y * 2.8) * 1.8 + tp.z * 1.3));
    float veinLine = smoothstep(0.90, 0.995, veinN) * wingMask;
    base *= 1.0 - 0.12 * veinLine;
    base += vec3(0.020, 0.038, 0.044) * veinLine * 0.14;
  }

  vec3 col;
  if (uMode > 0.5) {
    // 純生物發光：身體壓暗，只剩螢光輪廓 + 微弱透光
    col = base * 0.10
        + rim * fres * (0.9 + 1.4 * uBio) * uRim
        + warm * sss * 0.10 * uBio;
  } else {
    // ★human74：依部件表面調降反光/透光比例 —— 皮膚柔濕、觸手緞面、骨棘啞光，避免全隻同蠟質
    float surfSpec = 1.0, surfGlass = 1.0, sssK = 1.0;
    if (uSurf > 0.5) {
      if (uSurf < 1.5) { surfSpec = 0.62; surfGlass = 0.42; sssK = 0.68; }
      else if (uSurf < 2.5) { surfSpec = 0.46; surfGlass = 0.30; sssK = 0.38; }
      else { surfSpec = 0.16; surfGlass = 0.10; sssK = 0.20; }
    }
    // 有機皮層：環境光 + 頂光（顏色依環境：深海=白、逆世界=風暴暗紅）
    //（螢光邊係數調柔：薄翼面在斜角會出現大片掠射區，太強會整片洗白）
    // ★human57 畫質升級：wrap 半蘭伯特（柔和終結線→皮膚肉感）＋冷色背向補光（暗面不死黑、色彩分離）
    float wrap = 0.5 + 0.5 * dot(N, Ltop);              // 環繞漫射 0..1
    float diffSoft = pow(wrap, 1.7);                    // 軟終結線（沒有 CG 硬邊）
    float wingDamp = 1.0 - 0.92 * wingCut;              // human74：翼膜面保留薄膜層次，只壓方向高光

    vec3 Lback = normalize(vec3(-0.55, -0.62, 0.32));   // 與頂光反向的冷補光
    float fillBack = max(dot(N, Lback), 0.0);
    vec3 coolFill = uSurf > 0.5 ? vec3(0.030, 0.058, 0.070) : vec3(0.035, 0.060, 0.110);
    col = base * (uAmb + uTopColor * (0.58 * diff + 0.20 * diffSoft) + vec3(0.40) * fill)
        + coolFill * fillBack * 0.45                        // 冷青暗面（立體層次，避免紫灰）
        + warm * sss * 0.16 * sssK
        + rim * fres * (0.20 + 0.42 * uBio) * uRim;

    // ---- ★human59 寫實光照：低角度暖陽（方位對應地平線餘暉）----
    //   地表/岩面出現「側向長光」，背光面落冷影 → 環境有真實的黃昏方向感；
    //   逆世界＝暖陽、深海＝冷光（依 uTopColor 自動分離，深海不被染成紫紅）；
    //   生物只吃 35%（uMottle=0）→ 暖光不干擾六色特徵辨識
    vec3 Lsun = normalize(vec3(0.78, -0.42, 0.26));     // 低空、從側後方打來（z 略高於地平）
    float sunD = max(dot(N, Lsun), 0.0);
    float sunW = 0.35 + 0.65 * uMottle;
    float warmK = clamp((uTopColor.r - uTopColor.b) * 1.5, 0.0, 1.0);
    vec3 sunC = mix(vec3(0.55, 0.72, 0.95), vec3(1.00, 0.55, 0.30), warmK);
    col += sunC * sunD * 0.17 * sunW * (0.35 + 0.65 * warmK);          // 低角度主光
    col += vec3(1.00, 0.42, 0.20) * pow(sunD, 5.0) * 0.10 * sunW * warmK;  // 掠射暖邊（餘暉貼著平面）

    // ---- 假 AO：朝下的面偏暗（腋下/貼地處自然變深 →「落地感」）----
    col *= mix(1.0, 0.55 + 0.45 * (0.5 + 0.5 * N.z), uAO);
    // ---- Blinn-Phong 高光：雙瓣（緊緻濕點＋寬柔光澤）→ 濕潤有機表皮 ----
    vec3 H1 = normalize(Ltop + V);
    vec3 H2 = normalize(Lcam + V);
    float sp = pow(max(dot(N, H1), 0.0), uShine) * 0.80
             + pow(max(dot(N, H2), 0.0), uShine * 0.55) * 0.42;
    float sheen = pow(max(dot(N, H1), 0.0), max(2.0, uShine * 0.16)) * 0.05;  // 寬柔澤（第二瓣，收斂防洗白）
    col += uTopColor * (sp + sheen) * uSpec * surfSpec * wingDamp;
    // ---- ★human58 玻璃質感：菲涅爾環境反射 + 清漆鏡面點（使用者要「玻璃狀」）----
    //   ① 掠射角映出天空/霧色（像玻璃邊緣反光），② 超緊白色鏡面點（晶晶亮點）
    vec3 skyRefl = uFogColor * 0.75 + uTopColor * 0.25;
    col += skyRefl * pow(fres, 1.6) * 0.36 * surfGlass * wingDamp;
    col += vec3(0.85, 0.95, 1.00) * pow(max(dot(N, H1), 0.0), uShine * 3.5) * 0.52 * uSpec * surfSpec * surfGlass * wingDamp;

    // ★human65 玻璃升級：日蝕的冷側光在背光邊緣形成一道薄冰藍；
    //   另加非常低幅度的薄膜虹彩（只加在斜面上，不改變六色特徵的辨識）。
    vec3 Lmoon = normalize(vec3(-0.55, -0.78, 0.30));
    float moonEdge = pow(1.0 - abs(dot(N, V)), 2.0)
                   * (0.34 + 0.66 * max(dot(N, Lmoon), 0.0));
    col += vec3(0.24, 0.52, 0.92) * moonEdge * 0.32 * uRim * surfGlass * wingDamp;
    // 低角度暖陽的定向邊光：只出現在朝光的一側，不再沿整圈輪廓發霓虹光
    float sunEdge = pow(1.0 - abs(dot(N, V)), 2.0)
                  * max(dot(N, Lsun), 0.0);
    col += vec3(1.00, 0.48, 0.22) * sunEdge * 0.30 * uRim * sunW * surfGlass * wingDamp;
    float irid = 0.5 + 0.5 * sin(dot(N, V) * 5.2 + tp.z * 1.7 + uT * 0.12);
    col += mix(vec3(0.16, 0.40, 0.62), vec3(0.50, 0.34, 0.52), irid)
         * fres * 0.085 * uRim * surfGlass * wingDamp;
    // 低角度暖陽的濕玻璃長條反射（和冷邊光形成冷暖分離）
    vec3 Hm = normalize(Lsun + V);
    col += vec3(1.00, 0.68, 0.38) * pow(max(dot(N, Hm), 0.0), 86.0) * 0.30 * uSpec * sunW * surfSpec * wingDamp;

    // ---- ★human60 環境玻璃釉層（uGlass=1，只給環境群組）----
    //   使用者要「整體環境也加上玻璃感」：整片地貌像上了一層透明玻璃/濕釉。
    //   ① 掠射角的天空鏡面（地面往地平線看會映出天空色）——玻璃的靈魂
    //   ② 清漆級超緊亮點（稜線/砂紋上跳的冷白玻璃光）
    //   ③ 玻璃邊緣透光（暗面邊緣透出環境色 → 厚度感）
    //   生物與地行獸 uGlass=0 → 六色特徵辨識完全不受影響。
    if (uGlass > 0.001) {
      float gK = 0.70;                                  // 泥土＝濕釉（保留粗糙感）
      if (uMat > 0.5 && uMat < 1.5) gK = 0.72;          // 岩：濕石（不再像拋光玻璃）
      else if (uMat > 1.5 && uMat < 2.5) gK = 0.68;     // 樹皮：微濕
      else if (uMat > 3.5 && uMat < 4.5) gK = 0.82;     // 藤蔓：亮面
      else if (uMat > 6.5 && uMat < 7.5) gK = 0.28;     // 草：絨面（不要塑膠亮）
      else if (uMat > 7.5 && uMat < 8.5) gK = 0.40;     // 落葉：微濕
      else if (uMat > 9.5) gK = 0.26;                   // 骨骸：乾燥、幾乎不上釉
      else if (uMat > 8.5) gK = 0.62;                   // 貝殼：鈣質微光
      gK *= uGlassK;                                    // ★human62：每部件乾濕權重（枯枝/骨骸更乾）
      float gF = pow(1.0 - abs(dot(N, V)), 2.2);        // 菲涅爾（掠射最強）
      // 反射「天空漸層」而不是單一色：平貼地面往地平線看 → 映到地平線亮帶（濕玻璃的關鍵）；
      // 俯視 → 映到較暗的天頂。逆世界暖橘、深海冷青（warmK 自動分離）。
      vec3 R = reflect(-V, N);
      float upR = clamp(R.z, 0.0, 1.0);
      vec3 horiz = mix(vec3(0.92, 0.48, 0.26), vec3(0.30, 0.55, 0.90), 1.0 - warmK);
      vec3 zen   = mix(vec3(0.10, 0.05, 0.055), vec3(0.015, 0.05, 0.13), 1.0 - warmK);
      vec3 reflC = mix(horiz, zen, smoothstep(0.03, 0.60, upR));
      // 濕地：把天空鏡面與低角度日路徑集中到水膜上（乾地保留原本的霧面釉光）
      float wetGain = 1.0 + 2.6 * groundWet;
      col += reflC * (0.045 + gF * 0.60 * wetGain) * gK * uGlass;
      vec3 Hs = normalize(Lsun + V);
      float sunG = pow(max(dot(N, Hs), 0.0), 60.0);
      col += vec3(1.00, 0.62, 0.35) * sunG * (0.30 + 1.15 * groundWet) * gK * warmK * uGlass;
      // 水膜上的冷天光長條（日蝕/風暴的冷反射，和暖色日光路徑形成雙色反光）
      float moonG = pow(max(dot(N, normalize(vec3(-0.55, -0.78, 0.30) + V)), 0.0), 42.0);
      col += vec3(0.36, 0.58, 0.88) * moonG * groundWet * 0.34 * gK * uGlass;
      float gS = pow(max(dot(N, H1), 0.0), 130.0)
               + pow(max(dot(N, H2), 0.0), 80.0) * 0.55; // 清漆亮點（雙光源）
      col += vec3(0.92, 0.97, 1.00) * gS * 0.38 * gK * uGlass;   // human62：清漆亮點再收斂，減少白石斑
      col += vec3(0.45, 0.65, 0.90) * pow(fres, 1.3) * 0.16 * gK * uGlass;  // 玻璃邊緣
    }
  }

  // ---- 乾裂地縫的餘燼微光（只開逆世界地面 uCrack=1）：細縫透紅熱、緩慢呼吸 ----
  if (uCrack > 0.5 && uMode < 0.5) {
    float cr = 1.0 - abs(vn(vP * 1.15 + 91.0) * 2.0 - 1.0);   // ridged noise → 稀疏裂縫網
    cr = smoothstep(0.955, 0.999, cr);                        // 只留少量細縫（不再滿地發光血管）
    cr *= smoothstep(0.48, 0.70, vn(vP * 0.42 + 55.0));       // 斷續：只在部分區塊亮
    float breathe = 0.70 + 0.30 * sin(uT * 1.2 + vP.x * 0.21 + vP.y * 0.17);  // 餘燼呼吸
    float nearFade = clamp(1.0 - dist * 0.030, 0.0, 1.0);     // 只在近中景透光（遠了細線會閃）
    col += vec3(1.0, 0.30, 0.08) * cr * breathe * nearFade * 0.16;
  }

  // ---- 人形化血管：黑紅細紋微微發光（疊在着色結果上）----
  col += vec3(0.55, 0.07, 0.10) * veinGlow * 0.50;

  // ---- human74：器官微光收斂（深淵同化）—— 只亮接縫/翼脈/邊緣，翼膜保留暗青層次不再壓成死黑 ----
  col *= 1.0 - 0.45 * wingCut;                  // 翼膜整體壓暗（抑制受光面的斑駁高光；保留暗青薄膜層次）
  col += vec3(0.11, 0.29, 0.23) * chitGlow * 0.26;
  col += vec3(0.11, 0.27, 0.34) * wingGlow * 0.30;
  col += vec3(0.60, 0.40, 0.16) * uFury * (0.012 + 0.085 * fres);

  // ---- human71：同化波 —— 吞下獵物後一道性狀色組織改寫波沿背脊（頭→尾）掃過：
  //   前導細線 → 主掃描帶 → 身後壓暗 + 細胞/筋膜紋理重寫。完全體時轉蒼白大震波。
  if (uAssim > 0.001) {
    float yN = clamp((2.40 - tp.y) / 6.40, 0.0, 1.0);       // 頭 0 → 尾 1
    float s = yN - uAssimT;
    float wave = exp(-pow(s * 10.0, 2.0));                   // 主波帶（只染到經過的組織）
    float edge = exp(-pow(s * 36.0, 2.0));                   // 極細掃描線（主輪廓）
    float lead = exp(-pow((s - 0.045) * 62.0, 2.0));         // 前導回聲細線
    float wake = exp(-pow((s + 0.11) * 5.0, 2.0));           // 身後壓暗的改寫帶
    float behind = 1.0 - smoothstep(-0.34, -0.015, s);       // 已掃過的區域
    float cellN = vn(tp * vec3(13.0, 29.0, 13.0) + 21.0);    // 細胞格
    float cell = smoothstep(0.72, 0.90, cellN);
    float mem = smoothstep(0.56, 0.66, cellN) * (1.0 - smoothstep(0.68, 0.80, cellN));
    float fiber = smoothstep(0.58, 0.88, vn(tp * vec3(7.0, 46.0, 7.0) + 5.0));   // 縱向筋膜
    float ignition = exp(-uAssimT * 5.0) * uAssim;          // 吞下瞬間的整圈輪廓閃
    float hair = exp(-pow(s * 76.0, 2.0));                  // 主掃描帶中央的白熱細線
    col *= 1.0 - 0.30 * wake * uAssim;                       // 身後留下一段壓暗帶
    col *= 1.0 - 0.14 * behind * uAssim * (1.0 - cell);      // 改寫中的組織微微變深
    col += uAssimColor * wave * uAssim * (0.045 + 0.30 * fres) * (0.78 + 0.30 * uAssimFull);
    col += uAssimColor * edge * uAssim * (0.25 + 0.42 * fres) * (0.62 + 0.60 * uAssimFull);
    col += mix(uAssimColor, vec3(0.90, 0.94, 0.92), 0.55) * lead * uAssim * (0.07 + 0.28 * fres);
    col += uAssimColor * cell * edge * uAssim * 0.28;        // 掃描線上的細胞格
    col += uAssimColor * mem * behind * uAssim * 0.10;       // 已改寫區域的細胞膜微光（壓低、不蓋過器官）
    col += uAssimColor * fiber * behind * uAssim * 0.13;     // 縱向筋膜
    col += uAssimColor * behind * uAssim * (0.020 + 0.035 * fres);   // 改寫區微微回染性狀色
    col += vec3(0.90, 0.95, 0.94) * pow(edge, 2.0) * uAssim * (0.16 + 0.22 * uAssimFull);
    col += mix(uAssimColor, vec3(0.95, 0.97, 0.94), 0.62) * hair * uAssim * (0.26 + 0.18 * uAssimFull);
    col += mix(uAssimColor, vec3(0.86, 0.92, 0.92), 0.35) * ignition * (0.05 + fres * 0.40);
  }

  // ---- ★human65：枯樹/岩石的冷暖雙邊光（背光仍讀得到輪廓，不再是一團黑）----
  if (uGlass > 0.5 && uMottle > 0.5 && (uMat < 2.5 || uMat > 8.5)) {
    float envRim = fres * 0.34;
    col += mix(vec3(0.95, 0.42, 0.24), vec3(0.30, 0.55, 0.88), 0.55) * envRim;
  }
  // ---- 怪奇物語式紅色片光：閃電瞬間替所有表面加一層紅光（掠射面最亮）----
  col += vec3(1.0, 0.28, 0.20) * uFlash * (0.10 + 0.90 * fres);

  // ---- 距離霧：起點/密度每群組各一組（環境早起濃 → 景深；生物晚起 → 主體清楚）----
  float fog = clamp(1.0 - exp(-max(dist - uFogStart, 0.0) * uFogDens), 0.0, 0.94);
  // ★human61 高度霧：貼地一層較濃的霾（只給環境 uGlass=1；生物/地行獸不受影響）
  //   近景（<8 單位）不壓 → 地面細節保留；中遠景慢慢融進地平霾 → 空氣透視
  float hFog = (1.0 - smoothstep(-11.8, -6.0, vP.z))
             * smoothstep(8.0, 42.0, dist) * 0.30 * uGlass;
  fog = clamp(fog + hFog * (1.0 - fog), 0.0, 0.94);
  col = mix(col, uFogColor, fog);

  gl_FragColor = vec4(col, 1.0);
}`;

// ---------------------------------------------------------------------------
// 環境配色：background() 與霧色共用同一份資料（閃電時兩者要一起紅移）
//   bg / glowBg：一般皮層與純發光模式的背景底色（0~255）
//   amb / top：着色器的環境光與頂光顏色（0~1）
//   ash：飄落粒子（海洋雪 / 灰燼）的基色
// ---------------------------------------------------------------------------
const ENV_PALETTE = {
  sea: { bg: [4, 11, 24], glowBg: [2, 4, 9], haze: [12, 28, 50],
         amb: [0.16, 0.16, 0.16], top: [1.0, 1.0, 1.0], ash: [150, 205, 230] },
  up:  { bg: [9, 4, 8],  glowBg: [4, 2, 4],  haze: [48, 20, 17],
         amb: [0.10, 0.07, 0.08], top: [1.0, 0.45, 0.36], ash: [155, 143, 136] },
};

// ★human61：低角度暖陽方向（世界空間，指向太陽）。必須跟 shader 裡的 Lsun 同步；
//   投影陰影 / 天空太陽盤 / 玻璃反光都吃同一個方向 → 光影不會各說各話。
const SUN_DIR = { x: 0.78, y: -0.42, z: 0.26 };

// ★human65：畫面正前方的「日蝕」——不是第二顆太陽，是壓在風暴裡的黑日。
//   方位刻意選在預設鏡頭的正前方（yaw≈1.05 → 看向 az≈-2.09），
//   低仰角 0.21（約 12°）讓它被遠山與雲帶切過，形成展覽式的主視覺。
const ECLIPSE = { az: -2.08, el: 0.21, r: 132, body: 10.5 };

// 某環境目前的背景/霧色（0~255）；閃電 flash(0~1) 會把它瞬間紅移
function envFogRGB(envName, glow, flash) {
  const pal = ENV_PALETTE[envName] || ENV_PALETTE.sea;
  const c = glow ? pal.glowBg : pal.bg;
  if (flash <= 0) return c.slice();
  const k = flash * 0.55;
  return [c[0] + (95 - c[0]) * k, c[1] + (16 - c[1]) * k, c[2] + (18 - c[2]) * k];
}

// 霧的目標色「地平霾」：比 bg 稍亮、帶環境色 → 遠景融進大氣而不是純黑（景深關鍵）
function envHazeRGB(envName, glow, flash) {
  const pal = ENV_PALETTE[envName] || ENV_PALETTE.sea;
  const c = glow ? pal.haze.map(v => v * 0.45) : pal.haze;
  if (flash <= 0) return c.slice();
  const k = flash * 0.55;
  return [c[0] + (95 - c[0]) * k, c[1] + (16 - c[1]) * k, c[2] + (18 - c[2]) * k];
}

// 霧色/背景/頂光已全部收進上面的 ENV_PALETTE + envFogRGB（兩種環境共用）

// 關掉自訂 shader、回到 p5 預設（p5 的函式叫 resetShader，不是 noShader）
function shaderOff(p) {
  if (typeof p.resetShader === "function") p.resetShader();
  else if (typeof p5 !== "undefined" && p5.instance) p5.instance.resetShader();
}

// 部位配色（RGB 0~255）
const PART_COLORS = {
  torso:     [34, 64, 96],     // human74：深淵墨青（冷藍青皮層；暖光下仍沉穩不偏粉紫）
  belly:     [48, 74, 100],    // 灰青腹膜（同色系較淺）
  //（horn_base/mid/tip 角冠與 antenna 羽鬚 —— 已依需求刪除，不再建構）
  eyes:      [80, 240, 255],   // 電光青
};


class Leviathan {
  constructor(data) {
    // ---- 把 JSON 資料拆成每個部件的 typed array ----
    //（角冠 horn_* 與羽鬚 antenna = 頭頂的怪東西，已依需求刪除 → 載入時直接丟棄）
    this.parts = [];
    for (const p of data.parts) {
      if (p.id.startsWith("horn") || p.id === "antenna") continue;
      const base = new Float32Array(p.vertices);           // 原始座標
      const pos = new Float32Array(base);                  // 每幀改寫的動畫座標
      const faces = new Uint32Array(p.faces);
      const part = {
        id: p.id,
        world: false,        // 模型部件跟著生物姿態動
        base, pos, faces,
        normals: new Float32Array(base.length),
        // 世界座標版（每幀渲染前由姿態矩陣換算；着色器的光/霧都吃世界座標）
        wpos: new Float32Array(base.length),
        wnorm: new Float32Array(base.length),
        color: PART_COLORS[p.id] || [160, 160, 160],
        surf: 1,             // human74：軀幹/頭/四肢＝皮膚翼膜材質
      };
      this.computeNormals(part);
      this.parts.push(part);
      this[p.id] = part;                                   // this.torso / this.belly ...
    }

    // ---- 程序化觸手：取代角冠/羽鬚（16 條；拓撲先建、位置每幀重算） ----
    this.buildTentacles();
    this.buildBackTents();       // 人形完成體的「背觸手」（⑤h 每幀驅動）

    // ---- 腹膜 Voronoi 細胞中心（u,v 平面 + 每顆自己的相位） ----
    this.bellyCells = [];
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 10; i++) {
      this.bellyCells.push({
        u: (rnd() * 2 - 1) * 0.85,
        v: (rnd() * 2 - 1) * 0.85,
        ph: rnd() * 6.28,
      });
    }

    // ---- 深海 / 逆世界環境（世界座標，不隨生物動） ----
    this.obstacles = [];      // 迴避用：礁岩 / 枯樹 / 巨影的腳
    this.trees = [];
    this.shadows = [];        // 接地陰影的投射物清單（樹/巖/巨影 → 暗斑）
    this.bolt = null;         // 目前這道閃電的折線頂點（每次打閃重建）
    this.prevFlash = 0;       // 上一幀的閃電亮度（偵測「亮起瞬間」）
    this.assim = { t: 99, dur: 2.6, hue: -1 };   // human71：同化波狀態（t=經過模擬秒、dur=持續、hue=-1 完全體白波）
    this.buildEyeGroups();    // 複眼球體分組（抽象模式下各自脫離漂浮）
    this.buildSeabed();
    this.buildRocks();
    this.buildTrees();
    this.buildVines();
    for (const pt of this.parts) if (pt.id.startsWith("vine"))   // 藤蔓：整條微微蠕動
      pt.sway = { gz: 0, h: 0, ph: Math.random() * 6.28, amp: 0.05 };
    this.buildLitter();   // 紅土碎屑斑塊
    this.buildPebbles();  // 地表碎石/貝殼殘骸（兩種環境共用 → 地面不再空蕩）
    this.buildGroundCover(); // ★human61：乾草/海草/枯枝/落葉/碎石/貝殼（合併部件、純視覺）
    this.buildBones();    // 獵物骨骸堆（吃剩的殘渣 → 生存痕跡）
    this.buildPods();     // 地面孢子囊光點（逆世界蒼白青綠微光，緩慢呼吸）
    this.buildColossus();
    this.buildRidge();    // 遠景山脊剪影（地平線不再是一條平線）
    this.buildSnow();
    this.buildShards();       // ← 這是身體部件（跟著姿態），但一樣在這裡建
    this.buildAlienSpines();  // ← 異形背棘（每吞一隻長一批； meals=0 時縮著不畫）
    this.buildAlienFace();    // ← 異形人臉：眉脊/鼻梁 + 眼窩/嘴縫（威可那人形化）
    this.buildAlienHands();   // ← 異形人手：前臂 + 手掌 + 五指（越吃越像人）
    this.buildHumanHead();    // ← 人形部件：頸 + 蛋形頭（Ⅱ 隻解鎖）
    this.buildGills();        // ← 頸部鰓裂 ×3/側（深海生物細節；跟著頭部一起長）
    this.buildHumanLimbs();   // ← 人形部件：雙腿 大腿/小腿/腳掌（Ⅳ 隻解鎖）
    this.buildHumanTorso();   // ← 全新人形躯幹（Ⅵ 隻「蛻皮」接班：乾淨拓撲、不帶蝠翼頂點）
    this.buildHairTents();    // ← 觸鬚頭髮：頭頂一圈圈觸手當「髮」（光頭蛋 → 觸手髮雕塑）

    // ---- 進食累積：每吞一隻地行獸 +1（human55：人形化已鎖 0 → 只作 HUD 進食計數） ----
    this.meals = 0;
    // ---- human55 六色特徵等級：吃對應顏色的地形獸 +1（red/blue/green/yellow/purple/cyan） ----
    this.muts = [0, 0, 0, 0, 0, 0];
    // human71：視覺專用器官等級（只給造型/微光平滑長出用；玩法一律讀 this.muts）
    this.orgVis = [0, 0, 0, 0, 0, 0];
    this._orgVisInit = false;
    // 階段式人形化各部件的生長量（每幀由 humanStage() 更新；render 也會讀）
    this.human = { M: 0, hT: 0, hHd: 0, hAr: 0, hLg: 0, hEy: 0, hFa: 0, hPost: 0, walkK: 0 };
    this.walkPhase = 0;       // 步行週期相位（Ⅵ 隻開始走路時累加）
    this.gSpeed = 1.3;        // 平滑過的地面速度（步頻跟它連動 → 腳掌不打滑）

    // ---- human71 自主同化總監：不用按 F，挑「目前表現最低的器官」對應性狀的獵物 → 吞食 → 同化 ----
    //   enabled 由 sketch.js 依 ?auto= 與除錯參數決定；maxLv=5 是六種器官的滿級。
    this.autoEvo = {
      enabled: false,
      delay: 6,             // 開場/開啟後先觀察幾秒，避免一載入就撲獵物
      nextIn: 6,
      state: "休眠",
      target: -1,           // 目標特徵索引（MUT_DEFS 同序）
      targetWalker: null,   // 目前鎖定的地行獸
      lastHue: -1,          // 上一隻吃掉的顏色（避免連續同色）
      cycles: 0,            // 自動發動捕食次數
      maxLv: 5,
      completeAnnounced: false,  // human71：完全體只宣告/觸發一次
    };

    // ---- 分組：身體（跟姿態） vs 環境（世界固定） ----
    this.worldParts = this.parts.filter(pt => pt.world);
    this.bodySolid = this.parts.filter(pt => !pt.world && pt.id !== "eyes");
    this.bodySolidNoShards = this.bodySolid.filter(pt => pt.id !== "shards");
    // 眼窩/嘴縫/鰓裂/角質爪必須維持近黑 → 從「會被 uAlien 染成蒼白」的皮膚群組排除（之後單獨畫）
    this.bodySolidSkin = this.bodySolid.filter(pt => pt.id !== "faceHoles" && pt.id !== "gills" && pt.id !== "claws");
    this.bodySolidNoShardsSkin = this.bodySolidNoShards.filter(pt => pt.id !== "faceHoles" && pt.id !== "gills" && pt.id !== "claws");

    // ---- 線框模式用的邊（身體 / 環境各一份，去重後的唯一邊） ----
    const [edgesBody, edgesWorld] = this.buildEdges();
    this.edgesBody = edgesBody;
    this.edgesWorld = edgesWorld;

    // ---- 漫遊狀態（世界位置 + 朝向） ----
    this.resetPose();
    this.env = "up";          // 預設環境：逆世界（怪奇物語）
    this.flash = 0;           // 閃電亮度（sketch.js 每幀寫入）
    this.setEnv("up");        // 依環境挑要畫的物件/線框 + 配色

    this.shader = null;   // 由 sketch.js 建好後掛上來
    this.fbMode = false;  // true = 正畫進 framebuffer（繞序會反 → shader 內 gl_FrontFacing 判斷要對調）
    this.postSky = false;       // ★human65：後製天空層啟用時，關掉舊的幾何日蝕/雲/光柱
    this.camEye = [10, 8, 6];   // 攝影機世界座標（每幀由 applyCamera 更新）
    this.camTarget = [0, 0, -3.9];   // 相機看著的點（海雪公告牌用）
    this.camDist = 9.5;        // 攝影機到目標的距離（線寬換算用）
  }

  // 攝影機每幀更新：eye = 眼睛座標、tgt = 看向的點
  setCamEye(x, y, z, tx, ty, tz) {
    this.camEye = [x, y, z];
    this.camTarget = [tx, ty, tz];
    // p5 WEBGL 的線寬是「世界單位」→ 要依相機距離換算才能維持穩定像素寬
    this.camDist = Math.hypot(x - tx, y - ty, z - tz);
  }

  // -------------------------------------------------------------------------
  // 由三角面算平滑法線（每個頂點 = 相鄰面法線的平均）
  //   computeNormals(part) → 讀 base（建模時）
  //   computeNormalsFrom(part, src) → 讀指定座標列（抽象形變後讀 pos）
  // -------------------------------------------------------------------------
  computeNormals(part) {
    this.computeNormalsFrom(part, part.base);
  }

  computeNormalsFrom(part, src) {
    const { faces, normals } = part;
    normals.fill(0);
    for (let i = 0; i < faces.length; i += 3) {
      const a = faces[i] * 3, b = faces[i + 1] * 3, c = faces[i + 2] * 3;
      const abx = src[b] - src[a], aby = src[b + 1] - src[a + 1], abz = src[b + 2] - src[a + 2];
      const acx = src[c] - src[a], acy = src[c + 1] - src[a + 1], acz = src[c + 2] - src[a + 2];
      const nx = aby * acz - abz * acy;
      const ny = abz * acx - abx * acz;
      const nz = abx * acy - aby * acx;
      for (const v of [a, b, c]) {        // 法線累加到三個頂點
        normals[v] += nx; normals[v + 1] += ny; normals[v + 2] += nz;
      }
    }
    for (let i = 0; i < normals.length; i += 3) {
      const l = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
      normals[i] /= l; normals[i + 1] /= l; normals[i + 2] /= l;
    }
  }

  // -------------------------------------------------------------------------
  // 線框模式的唯一邊（三角形三邊去重）→ 回傳 [身體邊, 環境邊]
  // 鍵值含 part.id：避免不同部件的相同索引互相撞掉
  // -------------------------------------------------------------------------
  buildEdges() {
    const seen = new Set();
    const body = [], world = [];
    for (const part of this.parts) {
      if (part.noWire) continue;              // ★human61：草/落葉/碎石不進線框（避免幾萬條邊拖垮 wire 模式）
      const out = part.world ? world : body;
      const f = part.faces;
      for (let i = 0; i < f.length; i += 3) {
        const tri = [f[i], f[i + 1], f[i + 2]];
        for (let k = 0; k < 3; k++) {
          let a = tri[k], b = tri[(k + 1) % 3];
          if (a > b) { const t = a; a = b; b = t; }
          const key = part.id + "_" + a + "_" + b;
          if (!seen.has(key)) { seen.add(key); out.push(part, a, b); }
        }
      }
    }
    return [body, world];   // 扁平三元組：part, idxA, idxB
  }

  // ==========================================================================
  // 每幀動畫：依物理規則位移頂點
  //   params = {speed, spine, wing, belly, ant, bio}（px 單位 ÷100 → 模型單位）
  // ==========================================================================
  // ==========================================================================
  // 階段式「人形化」生長量：第 u 隻解鎖 → 解鎖當下就有 first 的量 → 第 6 隻長滿
  //   Ⅰ軀幹 / Ⅱ頭 / Ⅲ手臂 / Ⅳ腿 / Ⅴ腿長滿站立 / Ⅵ開始用腳走路
  // ==========================================================================
  humanStage() {
    const M = Math.min(this.meals || 0, 6);
    // ★ human55：人形化鎖 0（MUT_EVOLVE）→ 永遠回全 0，臉/手/腿/站姿/步行永不觸發。
    //   meals 只留作 HUD 進食計數；身體特徵改由 this.muts 六色系統驅動。
    if (MUT_EVOLVE) return { M, hT: 0, hHd: 0, hAr: 0, hLg: 0, hEy: 0, hFa: 0, hPost: 0, walkK: 0 };
    const grow = (u, first) => M < u ? 0
      : Math.min(1, first + (1 - first) * (M - u) / (6 - u));
    return {
      M,
      hT:  grow(1, 0.45),     // Ⅰ 隻：蝠翼身站起來收成人形軀幹
      hHd: grow(2, 0.55),     // Ⅱ 隻：頸 + 蛋形頭 + 臉/眼球移到頭上
      hAr: grow(3, 0.50),     // Ⅲ 隻：手臂（肩 → 肘 → 腕 → 五指）
      hLg: grow(4, 0.50),     // Ⅳ 隻：雙腿（大腿 + 小腿 + 腳掌）
      hEy: M < 2 ? 0 : Math.min(1, 0.6 + 0.4 * (M - 2) / 4),  // 臉上半（眉脊/眼窩）Ⅱ 隻
      hFa: M < 3 ? 0 : Math.min(1, 0.5 + 0.5 * (M - 3) / 3),  // 臉下半（鼻/嘴/唇）Ⅲ 隻
      // ★「演化前傾」弧線（人類演化 march-of-progress）：Ⅰ 隻整身深彎 55°（猿人佝僂、
      //   頭放低在前下方）→ 每吃一隻逐漸挺直（2:44° 3:33° 4:22° 5:11°）→ 第 6 隻 0° 完全直立行走
      hPost: M < 1 ? 0 : Math.min(1, (6 - M) / 5),   // 1=最佝僂 0=挺直
      walkK: M >= 6 ? 1 : 0,  // Ⅵ 隻：開始用腳走路（步行週期 + 貼地 IK）
    };
  }

  update(params, t) {
    const spine = params.spine / 100, wing = params.wing / 100;
    const belAmp = params.belly / 100, tentAmp = params.tent / 100;
    const absA = (params.abs == null ? 75 : params.abs) / 100;   // 抽象形變強度 0~1

    // ---- 階段式人形化：先算各部件「目標」生長量（下面①~⑦ 都會用） ----
    // 牆上時間差先算（下面的「平滑長出來」要用）：上限 0.1 → 背景分頁回來也不會大跳
    const dtw = Math.min(0.1, Math.max(0, t - (this._lastT == null ? t : this._lastT)));
    if (this.assim && this.assim.t < this.assim.dur) this.assim.t = Math.min(this.assim.dur, this.assim.t + dtw);   // human71：同化波前進
    // human71：器官「長出來」的視覺平滑（玩法仍讀實際 this.muts → 數值/規則不變）
    //   第一次更新才快照目前等級（?mut 初始值直接到位）；之後每吞一隻，新器官約 1 秒長成。
    if (!this._orgVisInit) {
      for (let i = 0; i < 6; i++) this.orgVis[i] = Math.max(0, Math.min(5, this.muts[i] | 0));
      this._orgVisInit = true;
    } else {
      const eo = 1 - Math.exp(-dtw * 2.8);
      for (let i = 0; i < 6; i++) {
        const tgv = Math.max(0, Math.min(5, this.muts[i] | 0));
        const dv = Math.abs(tgv - this.orgVis[i]);
        if (dv > 1.35) this.orgVis[i] = tgv;      // 除錯/測試直接跳級 → 立刻到位
        else if (dv > 1e-3) this.orgVis[i] += (tgv - this.orgVis[i]) * eo;
        else this.orgVis[i] = tgv;
      }
    }
    this._lastT = t;
    // ★ 漸進變形：humanStage() 是「目標」（純 meals 函數、會瞬跳），現值每幀指數趨近它 →
    //   每吃一隻，部件用約 3 秒「長出來」而不是一幀啪上去（頭不再忽然多一顆）。
    //   rate=0.6 配合 simT 快進 1.9x → 牆上 τ≈0.9 秒（rate 小 = 慢、大 = 快）
    const tg = this.humanStage();
    const ea = 1 - Math.exp(-dtw * 0.6);          // τ_sim≈1.7 秒 → 牆上約 0.9 秒、~3 秒長完 95%
    for (const key of ["hT", "hHd", "hAr", "hLg", "hEy", "hFa", "hPost", "walkK"])
      this.human[key] += (tg[key] - this.human[key]) * ea;
    this.human.M = tg.M;
    const hT = this.human.hT;                    // 軀幹人形化程度 0~1（已平滑）
    // ★「有效抽象度」：抽象扭轉/呼吸/漂移隨人形化淡出（(1−hT)）→
    //   變形中途身體不再持續亂扭、碎片/眼球雲各漂各的（hT=1 → 0，人形完全穩定）
    const absEff = absA * (1 - hT);
    // human55 特徵係數（①軀幹翼展與②腹膜共用）：🔵蝠翼展開 lv → 翼展/扇拍增幅
    const bkL = this.orgVis[1] || 0;             // human71：視覺平滑等級（實際翼展最終值不變）
    const bk = bkL > 0 ? Math.min(1, 0.30 + 0.18 * bkL) : 0;   // human71：翼膜增幅收斂（lv1=0.48、lv5=1.0）；未解鎖恆 0
    // ---- 「蛻皮」交叉淡變：第 6 隻（hT 滿）時蝠翼殘體縮沒、新人形躯幹 (~1秒) 長出 ----
    //   目標是階梯（只在第 6 隻觸發），每幀平滑趨近 → 有一段蛻皮過程而不是瞬跳
    const swT = hT >= 0.999 ? 1 : 0;
    // ★ 觸發瞬間先跳到 0.15（殘體立刻收薄 15% → 立刻躲在新軀幹輪廓裡面），再平滑爬到 1；
    //   配合 ⑤g 新軀幹「全尺寸直接呈現」→ 蛻皮全程外輪廓不縮小 = 沒有塌陷
    this._sw = (this._sw == null ? swT
      : Math.max(this._sw + (swT - this._sw) * 0.03, swT * 0.15));
    // 步行週期：速率跟「地面速度」連動 → 腳掌踩點不打滑
    if (this.human.walkK > 0) {
      // ⚠ 時鐘陷阱：walkPhase 用 simT 累加，但 simT = dt × speed（speed=1.9 → simT 跑得比
      //   牆上時間快 1.9 倍）。原式直接乘 gSpeed(牆上速度) → 步頻變 1.9 倍快（4.5 步/秒，
      //   狂踩），所以先把「牆上頻率」算好、再 ÷speed 換算成 simT 頻率。
      const ps = Math.max(0.01, (params && params.speed) || 1);
      const rateWall = Math.max(1.6, Math.min(9, this.gSpeed * Math.PI / 1.1));  // 牆上設計頻率
      this._wRate = rateWall / ps;                     // → simT 頻率（⑤e 算步長會用）
      this.walkPhase += dtw * this._wRate;
    }

    // ---------- ① 軀幹：脊椎波動（沿 Y 軸向後傳遞） + 蝠翼扇拍 ----------
    {
      const { base, pos } = this.torso;
      for (let i = 0; i < base.length; i += 3) {
        const x = base[i], y = base[i + 1], z = base[i + 2];
        // 越靠近尾巴，波幅越大（頭部相對穩定）
        const g = 0.30 + 0.70 * Math.min(1, Math.max(0, (0.8 - y) / 2.6));
        const wave = Math.sin(y * 1.15 - t * 2.0);
        let nx = x + Math.sin(y * 1.15 - t * 2.0 + 0.9) * spine * 0.22 * g;  // 側向 S 形
        let nz = z + wave * spine * g;                                        // 垂直波
        // 蝠翼扇拍：|x| 大的翼梢拍得最明顯
        const wt = Math.pow(Math.min(1, Math.max(0, (Math.abs(x) - 0.9) / 1.7)), 1.2);
        nz += Math.sin(t * 2.6) * wing * wt * (1 + 1.6 * bk);   // ★扇拍更有力（human56 浮誇化）
        if (bk > 0) nx *= 1 + 0.50 * bk * wt;                   // human71：翼展外擴收斂（最大 1.50×，保留蝠鱝輪廓）
        // ===== Ⅰ 隻人形化：蝠翼身「站起來」→ 直立人形軀幹（臉朝 +Y、脊椎朝 +Z） =====
        if (hT > 0) {
          const y01 = Math.min(1, Math.max(0, (y + 4.0) / 6.3));   // 躯幹 y 實測 −4.0~2.3
          // ---- 人的軀幹輪廓（y01: 0=骨盆底 → 1=頸根；smoothstep 分段拼出人形曲線）----
          const ss = (a, b, v) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
          // 半寬：骨盆圓收 → 髖 → 腰細 → 胸 → 肩台（全身上最寬）→ 斜方肌下滑 → 頸
          const W = 0.34 + 0.18 * ss(0.02, 0.24, y01)      // 骨盆→髖
                          - 0.11 * ss(0.30, 0.46, y01)      // 髖→腰收細
                          + 0.15 * ss(0.50, 0.70, y01)      // 腰→胸脹
                          + 0.10 * ss(0.56, 0.74, y01)      // 胸→肩加寬（肩台）
                          - 0.50 * ss(0.84, 1.00, y01);     // 肩→頸（斜方肌）；頸端 0.16 跟頭部頸環 0.18 銜接
          // 半厚：骨盆 → 腰 → 胸 → 頸（頸端留厚一點，跟頭部頸環 0.18 銜接不露縫）
          const D = 0.20 + 0.07 * ss(0.02, 0.24, y01)
                         - 0.06 * ss(0.30, 0.46, y01)
                         + 0.10 * ss(0.50, 0.72, y01)
                         - 0.18 * ss(0.80, 0.98, y01);
          // ---- 橢圓橫截面：每個高度的截面 =「完美橢圓」（輪廓 W×D）→ 表面平滑規則 ----
          //   角度取自原本蝠翼截面（保留頂點分布）；原始凹凸「不保留」→ 消除疙瘩/棱線
          if (this._hm == null) {                    // 惰性量一次模型極值（只算一次）
            let xm = 0, zm = 0;
            for (let j = 0; j < base.length; j += 3) {
              const ax = Math.abs(base[j]), az = Math.abs(base[j + 2]);
              if (ax > xm) xm = ax;
              if (az > zm) zm = az;
            }
            this._hm = [xm || 2.44, zm || 0.15];
          }
          const xn = x / this._hm[0], zn = z / this._hm[1];
          const th = Math.atan2(zn, xn);              // 截面角度（保留原本頂點疏密）
          let tx = Math.cos(th) * W;                  // 左右寬
          let ty = Math.sin(th) * D;                  // 前後厚
          // 尾巴區（y01<0.06，蝠翼細尾）：收進體內 → 不在骨盆表面形成
          // 密集頂點斑塊（胯下的「菱形」就是尾巴環被吸附到表面造成的）
          if (y01 < 0.06) {
            const rf2 = 0.25 + 0.75 * (y01 / 0.06);
            tx *= rf2; ty *= rf2;
          }
          const tz = -0.9 + y01 * 2.6;                // 骨盆(−0.9) → 頸根(+1.7)（不動：頸/肩/臉錨點都靠它）
          // ★ 水平收束用加速曲線 hTh（寬/厚比「高度」收得快）：翼梢先貼身 →
          //   變形中途體側不再殘留一塊翼板；頭/臉錨點也提早回到身體上方（比例更像人）
          const hTh = 1 - (1 - hT) * (1 - hT);
          nx += (tx - nx) * hTh;
          nz += (tz - nz) * hT;                      // 高度照標準曲線長 → 有「逐漸長高」的生長感
          let px = nx, pz = nz, py = y + (ty - y) * hTh;
          if (this._sw > 0.001) {
            // ★ 蛻皮改「水平朝中軸收薄」（x/y→0、高度 z 不動）→ 殘體縮進新軀幹「裡面」消失，
            //   頸根高度不跳、頭臉錨點不動。舊版是整體朝原點縮放＋新軀幹同時從原點長大 →
            //   中途兩具都只有 ~60% 大小＝整隻「塌陷再長回」（違和感來源）
            const rk = 1 - this._sw;
            px *= rk; py *= rk;
          }
          pos[i] = px; pos[i + 1] = py; pos[i + 2] = pz;
          continue;
        }
        pos[i] = nx; pos[i + 1] = y; pos[i + 2] = nz;
      }
      // ★每幀無條件重算法線：軀幹的脊椎波＋扇拍位移每幀都在動，
      //   舊版只有 hT>0（人形化）才重算 → 幼體/原始蝠翼造型的法線凍結在建模姿態，
      //   光照不跟表面走 ＝ 魚鰭「面片感」的元凶（absEff>0 時②b 會再算一次，無妨）
      this.computeNormalsFrom(this.torso, pos);
    }

    // ---------- ② 腹膜：Voronoi 細胞呼吸蠕動 ----------
    {
      const { base, pos } = this.belly;
      for (let i = 0; i < base.length; i += 3) {
        const x = base[i], y = base[i + 1], z = base[i + 2];
        // u,v 是腹膜的正規化座標（對應建模時的 -1~1 網格）
        const u = x / (1.45 * Math.max(0.2, 1 - 0.22 * (y / 1.80) ** 2));
        const v = y / 1.80;
        // Voronoi 位移 = 所有細胞影響取最大值（最近細胞勝出 → 細胞膜效果）
        let m = 0;
        for (const c of this.bellyCells) {
          const du = (u - c.u) * 2.1, dv = v - c.v;
          const d2 = du * du + dv * dv;
          const infl = Math.exp(-d2 / 0.09);
          const pulse = 0.55 + 0.45 * Math.sin(t * 1.7 + c.ph + d2 * 3.0);
          if (infl * pulse > m) m = infl * pulse;
        }
        pos[i] = x; pos[i + 1] = y; pos[i + 2] = z - m * belAmp;   // 向外(下)鼓出
      }
      // 人形化：腹膜是蝠翼腹面的膜 → 加速「收進身體中軸」後退場：
      //   ①收向中軸 (0,0,z)（不收向固定質心——身體變形後質心已在新身體外面 → 膜片收完浮在體外）
      //   ②★退場加速 belK（hT×1.7）：Ⅲ 隻前（hT≈0.6）就收光 → 變形中途不會在身體下方
      //     拖著一片「暗色大膜＋光點網」（黑板感的來源）；hT=0 幼體仍是完整腹膜
      if (hT > 0) {
        const belK = Math.max(0, 1 - hT * 1.7);   // 殘存比例：1＝幼體全大 → hT≈0.59 收光
        for (let i = 0; i < pos.length; i += 3) {
          pos[i]     *= belK;   // ★乘殘存比例收向中軸 (0,0)
          pos[i + 1] *= belK;   //   舊版寫成 += (0−pos)×belK ＝只收掉「belK 這麼多」→
        }                       //   實際保留 clamp(hT×1.7)：hT 越大腹膜越大（完全反向），
                                //   m2(hT.56) 保留 95%、hT≥0.59 永遠 100% ＝變形中途的長刀翼膜
                                //   乘法才對：hT 0→1 時 1→0 線性收光（x/y 收、z 不動）
      }
      // 🔵蝠翼展開（human55）：腹膜翼展同步外擴 —— 翼梢 |x| 大 → 擴得多（每幀從 base 重算，不累積）
      if (bk > 0) {
        for (let i = 0; i < pos.length; i += 3) {
          const wtm = Math.pow(Math.min(1, Math.max(0, (Math.abs(pos[i]) - 0.9) / 1.7)), 1.2);
          pos[i] *= 1 + 0.50 * bk * wtm;   // human71：腹膜翼展同步收斂（最大 1.50×）
        }
      }
      // ★腹膜每幀 Voronoi 呼吸都在動 → 無條件重算法線（absEff>0 時 ②b 會再算一次）
      this.computeNormalsFrom(this.belly, pos);
    }

    // ---------- ②b 抽象形變：沿軸扭轉 + 非均勻比例呼吸 + 徑向流場位移 ----------
    // 目的：把「可辨認的蝠翼動物」扭成不確定是什麼的不定形東西（滑桿 0 = 原始）
    // ★位置說明：原在③ 觸手之後 → 搬到這（② 之後）→ 觸手/背棘的「根部黏表面」位移
    //   才吃得到扭轉後的座標（舊順序下根部跟表面差一段扭轉量 → 變形期部件懸空違和）
    // 人形化收束：扭轉/呼吸幅度吃 absEff（(1−hT) 淡出）→ 變形期軀幹穩定，
    // 錨在身上的頭/臉/手臂不會被甩得「各自漂浮」；hT=1 時完全靜止（走路動畫仍活著）
    if (absEff > 0) {
      const tw = 1.5 * absEff * Math.sin(t * 0.37);                // 扭轉量（隨時間變）
      const kx = 1 + 0.30 * absEff * Math.sin(t * 0.43);            // 三軸比例各自呼吸
      const kz = 1 + 0.30 * absEff * Math.sin(t * 0.51 + 2.0);
      const ky = 1 + 0.18 * absEff * Math.sin(t * 0.29 + 1.0);
      for (const id of ["torso", "belly"]) {
        const part = this[id];
        if (!part) continue;
        const pos = part.pos;
        for (let i = 0; i < pos.length; i += 3) {
          const x = pos[i], y0 = pos[i + 1], z = pos[i + 2];
          // (a) 繞身體 Y 軸扭轉（離頭越遠扭越多 → 蝠翼被扭成抽象帶狀）
          const a = tw * y0, ca = Math.cos(a), sa = Math.sin(a);
          let x2 = x * ca - z * sa, z2 = x * sa + z * ca;
          // (b) 非均勻比例呼吸（身體一直在「不像動物」的比例之間變形）
          const y = y0 * ky;
          x2 *= kx; z2 *= kz;
          // (c) 徑向流場：只留「低頻、平滑」的大瓣起伏 → 軀幹線條整齊
          //     （把高頻皺褶拿掉：sin(rr*3) 半徑波波長 < 頂點間距 → 表面結塊的元凶）
          //     沿身頻率 2.1→1.1（不到半波）、角向 3→2 瓣、幅度 0.45→0.35：
          //     相鄰頂點幾乎位移相同 → 三角面保持平整 → 陰影平滑
          const rr = Math.hypot(x2, z2);
          const ang = Math.atan2(z2, x2);
          const n = Math.sin(y * 1.1 + t * 1.3) * Math.cos(ang * 2 + t * 0.9);
          const disp = 0.35 * absEff * n;
          const sx = rr > 1e-4 ? x2 / rr : 0, sz = rr > 1e-4 ? z2 / rr : 0;
          pos[i]     = x2 + sx * disp;
          pos[i + 1] = y + 0.22 * absEff * Math.sin(x2 * 0.9 - t * 1.1);
          pos[i + 2] = z2 + sz * disp;
        }
        // 表面被大幅變形 → 每幀重算法線，光照才會貼著新表面
        this.computeNormalsFrom(part, pos);
      }
    }

    // ---------- ③ 觸手：每幀重算 16 條路徑（行進波晃動 + 重力下垂 + 不穿地） ----------
    if (this.tentacles) {
      // Ⅱ 階段（第 2 隻解鎖）：觸手逐步收短收斂（讓之後的「人手」搶戲）
      const m = Math.min(this.meals || 0, 6);
      // human55：人形化鎖 0 → meals 不再收短觸手（t2 恆 0，觸手維持滿擺）
      const t2 = MUT_EVOLVE ? 0 : (m <= 1 ? 0 : (m - 1) / 5);   // m1=0 / m2=0.2 / m6=1
      const amp = tentAmp * 1.6 * (1 - 0.30 * t2);     //「觸手水流擺動」滑桿 → 世界單位晃幅
      // 人形化：人沒有觸手 → 軀幹站起來後整批「完全」收進身體裡
      // ★ 收乾淨係數加快（×1.5）：Ⅲ 隻（hT≈0.67）觸手就完全退場 →
      //  變形中途頭上不再插著一圈細長觸手冠；之後頭部識別交給「臉」接手
      const hK = Math.max(0, 1 - hT * 1.5);
      const lenK = (1 - 0.40 * t2) * hK;
      const { pos } = this.tentacles;
      // human74：暗灰靛藍神經觸手（低反差、紫調只留在末梢微光）
      const tpL = Math.min(1, (this.orgVis[4] || 0) / 5);
      const tc = this.tentacles.color;
      tc[0] = 34 + 6 * tpL; tc[1] = 38 + 6 * tpL; tc[2] = 54 + 12 * tpL;
      const F = this.poseFrame(t);          // 局部→世界（海床夾制用；與渲染同一個 t）
      const tp = this.torso.pos, tb = this.torso.base;   // 軀幹「變形後 / 建模期」頂點
      for (const d of this.tentacleDefs) {
        // ★ 根部黏表面：建模期根部是蝠翼座標 → 身體一形變，原位置就懸在空氣裡（違和漂浮）。
        //   做法＝取離根最近的「軀幹頂點」，把它當幀的總位移量（形變＋波＋扭轉呼吸）加到根上
        //   → 根永遠貼著變形後的表面走（惰性找一次頂點索引 d.rootVi，之後每幀只做加法）
        if (d.rootVi == null) {
          let best = 0, bd = 1e18;
          for (let vi = 0; vi < tb.length; vi += 3) {
            const ex = tb[vi] - d.root[0], ey = tb[vi + 1] - d.root[1], ez = tb[vi + 2] - d.root[2];
            const dd = ex * ex + ey * ey + ez * ez;
            if (dd < bd) { bd = dd; best = vi / 3; }
          }
          d.rootVi = best;
        }
        const ri = d.rootVi * 3;
        const rx = d.root[0] + (tp[ri]     - tb[ri]);     // 變形後的根部座標
        const ry = d.root[1] + (tp[ri + 1] - tb[ri + 1]);
        const rz = d.root[2] + (tp[ri + 2] - tb[ri + 2]);
        // 垂直於觸手軸的一組基底（side / up），整條共用
        const dx = d.dir;
        let ux = -dx[1], uy = dx[0], uz = 0;
        let ul = Math.hypot(ux, uy, uz);
        if (ul < 1e-4) { ux = 1; uy = 0; uz = 0; ul = 1; }
        ux /= ul; uy /= ul; uz /= ul;
        const vx = dx[1] * uz - dx[2] * uy,
              vy = dx[2] * ux - dx[0] * uz,
              vz = dx[0] * uy - dx[1] * ux;
        // --- 1) 路徑中心：根部固定，梢部隨行進波大幅甩動 ---
        const P = d.path;                   // Float32Array(3*(segs+1))，建模時配好
        for (let i = 0; i <= d.segs; i++) {
          const f = i / d.segs, bend = f * f;   // 平方 → 根不動、梢最大
          const w1 = Math.sin(t * d.w + d.ph + f * 3.2) * amp * bend;
          const w2 = Math.cos(t * d.w * 0.7 + d.ph * 1.3 + f * 2.6) * amp * 0.7 * bend;
          // 所有「離開根部的位移」（長度＋水波晃動＋下垂）都乘 hK → 最終人形時整條貼回根部＝隱形
          const x = rx + (dx[0] * d.len * lenK * f + ux * w1 + vx * w2) * hK;
          const y = ry + (dx[1] * d.len * lenK * f + uy * w1 + vy * w2) * hK;
          const z = rz + (dx[2] * d.len * lenK * f + uz * w1 + vz * w2 - d.droop * bend) * hK;
          // 海床夾制：世界座標低於海床 +0.25 就抬回（避免垂鬚插進沙裡）
          const wx = F.T[0] + F.R[0] * x + F.R[1] * y + F.R[2] * z;
          const wy = F.T[1] + F.R[3] * x + F.R[4] * y + F.R[5] * z;
          const wz = F.T[2] + F.R[6] * x + F.R[7] * y + F.R[8] * z;
          const floor = this.floorZ(wx, wy) + 0.25;
          P[i * 3]     = x;
          P[i * 3 + 1] = y;
          P[i * 3 + 2] = (wz < floor && F.R[8] > 0.3) ? z + (floor - wz) / F.R[8] : z;
        }
        // --- 2) 沿路徑重建管子頂點：中心 + (框u·cosθ + 框v·sinθ)·半徑 ---
        const n = d.sides;
        for (let i = 0; i <= d.segs; i++) {
          const a3 = Math.max(0, i - 1) * 3, b3 = Math.min(d.segs, i + 1) * 3;
          let tx = P[b3] - P[a3], ty = P[b3 + 1] - P[a3 + 1], tz = P[b3 + 2] - P[a3 + 2];
          const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
          let ax = -ty, ay = tx, az = 0;           // 切線 × 世界z（退化時備案）
          let al = Math.hypot(ax, ay, az);
          if (al < 1e-4) { ax = 1; ay = 0; az = 0; al = 1; }
          ax /= al; ay /= al; az /= al;
          const bx = ty * az - tz * ay, by = tz * ax - tx * az, bz = tx * ay - ty * ax;
          const f = i / d.segs;
          const r = (d.r0 + (d.r1 - d.r0) * f) * hK;   // 根粗梢細；hK=0 → 半徑歸零（隱形）
          const cx = P[i * 3], cy = P[i * 3 + 1], cz = P[i * 3 + 2];
          for (let k = 0; k < n; k++) {
            const a = (k / n) * Math.PI * 2;
            const c = Math.cos(a) * r, s = Math.sin(a) * r;
            const vi = (d.start + i * n + k) * 3;
            pos[vi]     = cx + ax * c + bx * s;
            pos[vi + 1] = cy + ay * c + by * s;
            pos[vi + 2] = cz + az * c + bz * s;
          }
        }
      }
      this.computeNormalsFrom(this.tentacles, pos);   // 變形後重算法線
    }

    // ---------- ⑤b 異形背棘：根部貼著「變形後的背脊」，依🔴紅·尖刺特徵等級往外長 ----------
    if (this.spines && this.spineDefs && this.spineDefs.length) {
      // human55：背棘改吃「紅·尖刺」特徵（lv1 就冒尖、同色強化越長越暴；不再看 meals）
      // ★human56 浮誇化：棘長×2.5、外掃×2.5、根粗×3 → 中距離一眼看到「背長滿骨刺」
      const gL = this.orgVis[0] || 0;              // human71：視覺平滑等級（玩法仍讀 this.muts）
      const g = gL > 0 ? Math.min(1.25, 0.22 + 0.26 * gL) : 0;  // human71：骨棘生長收斂（lv1=0.48、lv5=1.25）／未解鎖恆 0
      const gl = Math.min(1, g);
      const sc = this.spines.color;                  // ★動態上色：lv 越高越亮紅（自發光感）
      sc[0] = 28 + 4 * gl; sc[1] = 30 + 4 * gl; sc[2] = 34 + 4 * gl;   // human74：炭黑骨棘根（尖端由 shader 漸層骨白）
      const { pos } = this.spines;
      const tp = this.torso.pos;                        // 變形後的軀幹頂點
      const tn = this.torso.normals;
      for (const d of this.spineDefs) {
        const v3 = d.v * 3;
        const rx = tp[v3], ry = tp[v3 + 1], rz = tp[v3 + 2];
        // 人形化：背棘 →「短而圓鈍的脊椎骨節」；最終人形（hT=1）整批消失（人沒有背鰭）
        const sK = 1 - hT;                    // 收乾淨係數：最終型 → 0（完全不畫）
        const len = d.len * (0.10 + 0.88 * g) * sK;   // human71：骨棘長度收斂（lv5 約 ×1.20，保留骨刺感）
        const out = (0.12 + 0.48 * g) * sK;           // 外掃收斂（扇開但不炸成海膽）
        const nx = tn[v3], ny = tn[v3 + 1], nz = tn[v3 + 2];
        const pts = [];
        for (let i = 0; i < d.RINGS; i++) {
          const f = i / (d.RINGS - 1);
          pts.push([
            rx + (nx * out + Math.sin(d.ph) * 0.18) * len * f,
            ry - 0.32 * len * f + ny * out * 0.4 * len * f,
            rz + len * f + nz * out * 0.35 * len * f,
          ]);
        }
        const sw = sK;                                  // 寬度也縮到 0 → 最終型完全不畫出
        const r0 = d.r0 * (0.28 + 1.10 * g) * sw;       // human71：根粗收斂（lv5 約 ×1.66，不再像塑膠管）
        this.writeTubeAt(pos, d.start, pts, r0, 0.03 * (0.4 + 0.9 * g) * sw, d.SIDES);
      }
      this.computeNormalsFrom(this.spines, pos);
    }

    // ---------- ⑤c 人形手臂：貼著「變形後的肩點」重寫肩→肘→腕→五指 ----------
    if (this.hands && this.handDefs && this.handDefs.length) {
      const k = this.human.hAr;                       // Ⅲ 隻解鎖：手臂 0.5 起步長滿
      const tp = this.torso.pos;
      const { pos } = this.hands;
      for (const d of this.handDefs) {
        // 擺臂：左右手「交替」，且與同側腳相反（legDefs[0]=右腿：φ=0 右腳在前 → 右手往後）
        //（舊版全域共用一個 swing → 雙手同步前後＝殭屍同步擺，就是「手部動作奇怪」的來源）
        const swing = this.human.walkK > 0
          ? Math.cos(this.walkPhase) * (d.side > 0 ? -1 : 1) * 0.34
          : Math.sin(t * 0.9 + (d.side > 0 ? 0 : Math.PI)) * 0.10;   // 站立時左右微微不同步晃
        const v3 = d.v * 3;
        // 肩點：身體頂點 → 人形肩（上胸兩側 ±0.62＝貼著新肩台邊緣），跟著軀幹人形化插值
        //（不然肩膀會縮在身體中線，雙手整個擠到肚子上）
        const ht = this.human.hT;
        const S = [ tp[v3] + (d.side * 0.62 - tp[v3]) * ht,
                    tp[v3 + 1] + (0.0 - tp[v3 + 1]) * ht,
                    tp[v3 + 2] + (1.00 - tp[v3 + 2]) * ht ];
        const { main: specs, claws: clawSpecs } = this.handPaths(d, S, k, swing);
        for (let i = 0; i < specs.length; i++) {
          const sp = specs[i];
          this.writeTubeAt(pos, d.starts[i], sp.pts, sp.r0, sp.r1, sp.sides, sp.flat);
        }
        // 指甲跟著手指同步重寫（同一組座標 → 爪永遠黏在指尖上）
        if (this.claws) {
          const cp = this.claws.pos;
          for (let i = 0; i < clawSpecs.length; i++) {
            const sp = clawSpecs[i];
            this.writeTubeAt(cp, d.cstarts[i], sp.pts, sp.r0, sp.r1, sp.sides, sp.flat);
          }
        }
      }
      this.computeNormalsFrom(this.hands, pos);
      if (this.claws) this.computeNormalsFrom(this.claws, this.claws.pos);
    }

    // ---------- ⑤d 人臉：眉脊/鼻梁/眼窩/嘴縫；Ⅱ 隻跟著「人頭」浮現 ----------
    if (this.faceRidge && this.faceHoles && this.faceDef) {
      // Ⅱ 隻：眉脊 + 深色眼窩；Ⅲ 隻：鼻梁 + 嘴縫（目標值在 humanStage()，這裡吃「已平滑」的現值 → 跟頭一起慢慢浮現）
      const kU = this.human.hEy;
      const kL = this.human.hFa;
      const f = this.faceDef;
      const tp = this.torso.pos, tn = this.torso.normals;
      const v3 = f.hv * 3;
      let Hx = tp[v3], Hy = tp[v3 + 1], Hz = tp[v3 + 2];
      let Nx = tn[v3], Ny = tn[v3 + 1], Nz = tn[v3 + 2];
      const nl = Math.hypot(Nx, Ny, Nz) || 1; Nx /= nl; Ny /= nl; Nz /= nl;
      // Ⅱ 隻：臉從「吻端」搬去「人頭正面」
      // 頸根 = 軀幹「吻端」頂點變形後的位置 → 頭/臉/眼球都長在這（不會浮空）
      const nb = f.hv * 3;
      const Bx = tp[nb], By = tp[nb + 1], Bz = tp[nb + 2];
      const swN = this._sw || 0;                // 蝻皮中：頸根逐漸改錨定「新人形躯幹」頸口
      this.neckB = [Bx + (0 - Bx) * swN,
                    By + (0.02 - By) * swN,
                    Bz + (1.7 - Bz) * swN];     //（頭/臉/眼球錨點跟著平滑搬過去）
      // ★ 人類頸口常數（建造期「新人形軀幹」的頸口中心）：
      //   頭/臉/髮一律以它當縮放基準——中途頸根 B 還沒長到 1.7 時，
      //   頭脖子（建造底 z=1.25）仍會「往下插進」B 下方，不會懸空浮頭
      this.neckRim = [0, 0.02, 1.7];
      const hF = this.human.hHd;
      if (hF > 0) {
        // 臉面 = 頭「中心」的正前方。頭中心 = 頸根 B + (建造中心 − 頸口)×hF（跟 ⑤f 同一條曲線）：
        //   舊版把 hF 套了兩次（cz 已含 hF、再 += (cz−Hz)*hF）→ 中途臉錨點飛出頭球外（眼球漂浮）
        const cy = By + (0.05 - 0.02) * hF + 0.46 * hF;   // 頭前表面高度（中心 + 半徑 0.46×hF）
        const cz = Bz + (2.24 - 1.7) * hF;                // 頭中心高度
        Hx = Bx;                                          // H 起點就是同一個吻端頂點
        Hy = cy;
        Hz = cz;
        Nx += (0 - Nx) * hF;   Ny += (1 - Ny) * hF;   Nz += (0 - Nz) * hF;
      }
      this.faceAnchor = [Hx, Hy, Hz];   // ⑥ 眼球入窩：跟臉共用同一個錨點
      const fS = 0.885 * hF;            // 臉部五官整體縮放：×hF → 頭還小的時候五官跟著小（漸進變形才不成比例）；hF=1 時 = 原值 0.885
      // 臉部座標軸：N = 朝前、right = z × N（左右）、up = N × right（上下）
      let rx = -Ny, ry = Nx, rz = 0;
      const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl;
      const ux = Ny * rz - Nz * ry, uy = Nz * rx - Nx * rz, uz = Nx * ry - Ny * rx;
      const P = (u, v, n) => [
        Hx + (rx * u + ux * v + Nx * n) * fS,
        Hy + (ry * u + uy * v + Ny * n) * fS,
        Hz + (rz * u + uz * v + Nz * n) * fS ];
      // 眉脊（6 環）+ 鼻梁（3 環）：眉脊吃 kU、鼻梁吃 kL
      const brow = [];
      for (let i = 0; i < 6; i++) {
        // 眉脊整根「縮成零半徑」藏起來：錨點在頭表面、額頭又往後傾 →
        // 管子只要有任何 n 凸出就會浮成「紅頭帶＋垂鉤」。要復原立體眉：
        // 半徑改 0.030/0.024，且每點 n 要改成「貼頭球面的後退量」(0.46 − √(0.46²−u²−v²))
        brow.push(P(0, 0.205 * kU, -0.09 * kU));
      }
      this.writeTubeAt(this.faceRidge.pos, f.browStart, brow, 0, 0, 5);
      // 鼻子縮短收小（下端 −0.055、鼻頭半徑 0.05）→ 鼻頭與嘴之間留出皮膚間隔（人中）
      const nose = [P(0, 0.10 * kL, 0.03 * kL), P(0, 0.02 * kL, 0.07 * kL), P(0, -0.055 * kL, 0.09 * kL)];
      this.writeTubeAt(this.faceRidge.pos, f.noseStart, nose, 0.035 * kL, 0.05 * kL, 5);
      this.computeNormalsFrom(this.faceRidge, this.faceRidge.pos);
      // 眼窩（中心 + 8 圈 ×2）—— Ⅳ 階段
      const hp = this.faceHoles.pos;
      for (let si = 0; si < 2; si++) {
        const su = si === 0 ? -0.145 : 0.145;
        let vi = f.sockStart[si] * 3;
        const c = P(su * kU, 0.06 * kU, 0.045 * kU);
        hp[vi++] = c[0]; hp[vi++] = c[1]; hp[vi++] = c[2];
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * 6.28318;
          // 眼窩改杏仁形（寬 0.105 × 高 0.055 ≈ 2:1）→ 不再是圓黑豆
          const q = P((su + Math.cos(a) * 0.105) * kU,
                      (0.06 + Math.sin(a) * 0.055) * kU, 0.012 * kU);
          hp[vi++] = q[0]; hp[vi++] = q[1]; hp[vi++] = q[2];
        }
      }
      // 嘴縫（8 段 × 上下兩排）—— Ⅴ 階段
      let vi = f.mouthStart * 3;
      for (let i = 0; i < 8; i++) {
        const uu = i / 7 - 0.5, q = uu * 2;
        const zm = (-0.195 + 0.020 * q * q) * kL;   // 比鼻頭低一截；嘴角微微上揚（不再苦臉）
        const nn = (0.035 - 0.030 * q * q) * kL;    // 中央貼臉、兩端收進臉頰
        const top = P(uu * 0.30 * kL, zm + 0.015 * kL, nn);
        const bot = P(uu * 0.30 * kL, zm - 0.015 * kL, nn);
        hp[vi++] = top[0]; hp[vi++] = top[1]; hp[vi++] = top[2];
        hp[vi++] = bot[0]; hp[vi++] = bot[1]; hp[vi++] = bot[2];
      }
      // 唇形：跟嘴縫同一組曲線、微微外凸 → 跟嘴一起長出來（kL=0 → 收攏不畫）
      const lipW = (dv) => { const arr = [];
        for (let i = 0; i < 8; i++) { const uu = i / 7 - 0.5, q = uu * 2;
          arr.push(P(uu * 0.300 * kL,
                     (-0.195 + 0.020 * q * q) * kL + dv * kL,
                     (0.040 - 0.026 * q * q) * kL)); }
        return arr; };
      this.writeTubeAt(this.faceRidge.pos, f.lipStart, lipW( 0.020), 0.011 * kL, 0.011 * kL, 5);
      this.writeTubeAt(this.faceRidge.pos, f.lipStart + 40, lipW(-0.022), 0.013 * kL, 0.013 * kL, 5);
      // 瞳孔：近黑小圓盤貼在眼球正前方（深度/半徑跟著「上一幀量到的眼球半徑」走 → 自動貼合）
      // ★ 退場時也要「寫」到臉錨點（零面積＝隱形）：舊版 eyeBallR 小時直接跳過不寫 →
      //   頂點凍在上次寫入的位置（幼體雲端座標）→ 十幾片近黑圓盤懸在體外＝演化期的「黑板」
      for (let si = 0; si < 2; si++) {
        const su = si === 0 ? -0.145 : 0.145;
        let pvi = f.pupilStart[si] * 3;
        // ★ fS=0（hHd=0，第 0~1 隻頭還沒長）時下面兩式會除零 → NaN 頂點
        //   （靜默失敗：JSON 倾印變 null、渲染端三角形隨 GPU 消失）→ 收攏在臉錨點＝零面積隱形
        if (this.eyeBallR > 0.001 && fS > 1e-6) {
          const nv = (0.025 + this.eyeBallR + 0.005) / fS;  // 世界深度 → 臉部座標
          const pr = (this.eyeBallR * 0.62) / fS;            // 瞳孔約為眼球直徑 62%
          const c = P(su, 0.06, nv);
          hp[pvi++] = c[0]; hp[pvi++] = c[1]; hp[pvi++] = c[2];
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * 6.28318;
            const q = P(su + Math.cos(a) * pr, 0.06 + Math.sin(a) * pr, nv);
            hp[pvi++] = q[0]; hp[pvi++] = q[1]; hp[pvi++] = q[2];
          }
        } else {
          const c = P(su, 0.06, 0);                          // 收攏在臉錨點上（7 個頂點重疊＝零面積）
          for (let i = 0; i < 7; i++) { hp[pvi++] = c[0]; hp[pvi++] = c[1]; hp[pvi++] = c[2]; }
        }
      }
      this.computeNormalsFrom(this.faceHoles, hp);
    }

    // ---------- ⑤i 觸鬚頭髮：每幀重算「上揚→垂落」弧線 + 搖曳（跟著頭部 hHd 一起長） ----------
    if (this.hairTents && this.hairDefs && this.hairDefs.length) {
      const hHd = this.human.hHd || 0;                  // 頭部生長 0~1（Ⅱ 隻解鎖）
      // ★ 觸鬚髮改由「挺直過程」驅動（hPost：Ⅰ 隻 1.0 → 第 6 隻 0）：
      //  前 4 隻（hPost>0.5）幾乎無髮 → 演化中途頭上乾淨、不插觸鬚冠；
      //  挺得越直髮越長 → 第 6 隻完全直立＝觸手髮雕塑（保留原本的最終造型）
      const hp2 = this.human.hPost || 0;
      const hk = Math.min(1, hHd * 1.25) * Math.max(0, 1 - hp2 / 0.5);
      const fdH = this.faceDef;
      const tpH = this.torso.pos, v3H = fdH.hv * 3;     // 頸根錨點（跟 ⑤d 臉同一個）
      const nbxH = tpH[v3H], nbyH = tpH[v3H + 1], nbzH = tpH[v3H + 2];
      // 頭中心（跟 ⑤d 同一條插值曲線：hHd=1 → 建造座標 (0, 0.05, 2.24)）
      const hcx = nbxH;
      const hcy = nbyH + (0.05 - nbyH) * hHd;
      const hcz = nbzH + (2.24 - nbzH) * hHd;
      // 臉部座標軸（跟 ⑤d 同一套插值，不用 headAxes()——
      //   幼體軀幹退場後 hv 法線會歸零，必須用 hHd 插值到 +Y 才有定義）
      const tnH = this.torso.normals;
      let fxH = tnH[v3H], fyH = tnH[v3H + 1], fzH = tnH[v3H + 2];
      fxH += (0 - fxH) * hHd;  fyH += (1 - fyH) * hHd;  fzH += (0 - fzH) * hHd;   // hHd=1 → 朝前 +Y
      const flH = Math.hypot(fxH, fyH, fzH) || 1; fxH /= flH; fyH /= flH; fzH /= flH;
      let uxH = -fxH * fzH, uyH = -fyH * fzH, uzH = 1 - fzH * fzH;   // up = 世界Z 投影到 ⊥f
      const ulH = Math.hypot(uxH, uyH, uzH) || 1; uxH /= ulH; uyH /= ulH; uzH /= ulH;
      const rxH = fyH * uzH - fzH * uyH;    // r = f × u（右）
      const ryH = fzH * uxH - fxH * uzH;
      const rzH = fxH * uyH - fyH * uxH;
      const hpH = this.hairTents.pos;
      for (const d of this.hairDefs) {
        const P2 = d.path;
        // 根部方向：頭皮上的單位向量（theta = 離頂角、phi = 繞頭角）
        const ctH = Math.cos(d.theta), stH = Math.sin(d.theta);
        const cpH = Math.cos(d.phi), spH = Math.sin(d.phi);
        const dx = (fxH * cpH + rxH * spH) * stH;       // 水平分量（離頭方向）
        const dy = (fyH * cpH + ryH * spH) * stH;
        const dz = (fzH * cpH + rzH * spH) * stH;
        // 根部 = 頭中心 + 單位方向 × 0.42（0.42 < 頭半徑 0.46 → 根部半埋進頭皮）
        // 單位方向 = 水平分量(sinθ) + 上分量(cosθ)——漏掉 cosθ 會讓髮根掉進頭骨裡！
        const rX = hcx + (dx + uxH * ctH) * 0.42;
        const rY = hcy + (dy + uyH * ctH) * 0.42;
        const rZ = hcz + (dz + uzH * ctH) * 0.42;
        // 側向搖擺軸 = 上 × 頭皮法線（讓髮往兩側甩，不會前後戳）
        let wx = uyH * dz - uzH * dy, wy = uzH * dx - uxH * dz, wz = uxH * dy - uyH * dx;
        const wlH = Math.hypot(wx, wy, wz) || 1; wx /= wlH; wy /= wlH; wz /= wlH;
        // 1) 沿「上揚 → 垂落」圓弧積分出路徑（梢部加慢擺）
        for (let i = 0; i <= d.segs; i++) {
          const fH = i / d.segs;
          const a = d.a0 + (d.a1 - d.a0) * fH
                  + Math.sin(t * 1.6 + d.ph + fH * 2.4) * 0.09 * fH;
          const ds = d.len * hk / d.segs;
          const ox = dx * Math.cos(a) + uxH * Math.sin(a);
          const oy = dy * Math.cos(a) + uyH * Math.sin(a);
          const oz = dz * Math.cos(a) + uzH * Math.sin(a);
          if (i === 0) { P2[0] = rX; P2[1] = rY; P2[2] = rZ; }
          else {
            P2[i * 3]     = P2[(i - 1) * 3]     + ox * ds;
            P2[i * 3 + 1] = P2[(i - 1) * 3 + 1] + oy * ds;
            P2[i * 3 + 2] = P2[(i - 1) * 3 + 2] + oz * ds;
          }
          const sw = Math.sin(t * 1.1 + d.ph2 + fH * 3.2) * 0.05 * fH * fH * hk;
          P2[i * 3]     += wx * sw;
          P2[i * 3 + 1] += wy * sw;
          P2[i * 3 + 2] += wz * sw;
        }
        // 2) 沿路徑重建管子頂點（同 ⑤h 的切線框算法；半徑 × hk → 頭沒長好前縮著）
        const n2 = d.sides;
        for (let i = 0; i <= d.segs; i++) {
          const a3 = Math.max(0, i - 1) * 3, b3 = Math.min(d.segs, i + 1) * 3;
          let tx = P2[b3] - P2[a3], ty = P2[b3 + 1] - P2[a3 + 1], tz = P2[b3 + 2] - P2[a3 + 2];
          const tlH = Math.hypot(tx, ty, tz) || 1; tx /= tlH; ty /= tlH; tz /= tlH;
          let axv = -ty, ayv = tx, azv = 0;              // 切線 × 世界z（退化時備案）
          let alv = Math.hypot(axv, ayv, azv);
          if (alv < 1e-4) { axv = 1; ayv = 0; azv = 0; alv = 1; }
          axv /= alv; ayv /= alv; azv /= alv;
          const bxh = ty * azv - tz * ayv, byh = tz * axv - tx * azv, bzh = tx * ayv - ty * axv;
          const ffH = i / d.segs;
          const rrH = (d.r0 + (0.010 - d.r0) * ffH) * hk;  // 根粗梢細；hk=0 → 半徑 0 隱形
          const cxh = P2[i * 3], cyh = P2[i * 3 + 1], czh = P2[i * 3 + 2];
          for (let k = 0; k < n2; k++) {
            const ang = (k / n2) * 6.28318;
            const c2 = Math.cos(ang) * rrH, s2 = Math.sin(ang) * rrH;
            const vi = (d.start + i * n2 + k) * 3;
            hpH[vi]     = cxh + axv * c2 + bxh * s2;
            hpH[vi + 1] = cyh + ayv * c2 + byh * s2;
            hpH[vi + 2] = czh + azv * c2 + bzh * s2;
          }
        }
      }
      this.computeNormalsFrom(this.hairTents, hpH);
    }

    // ---------- ⑤e 人形雙腿：步行週期 + 兩段 IK 貼地（Ⅳ 隻解鎖、Ⅵ 隻開始走） ----------
    if (this.legs && this.legDefs && this.legDefs.length) {
      const k = this.human.hLg;                       // 腿生長 0~1
      const { pos } = this.legs;
      const F = this.poseFrame(t);                    // 與渲染同一個 t（腳要貼地）
      const P = this.pose;
      const L = 2.2 * k;                              // 腿總長：0 → 滿長（k=0 完全退化）
      const L1 = L / 2, L2 = L / 2;
      const HIPZ = -0.7, HIPX = 0.21;                 // 髖關節（0.21 → 大腿頂環整個埋進骨盆、不露開口）
      const fx = -Math.sin(P.heading), fy = Math.cos(P.heading);   // 世界前方
      const rx = Math.cos(P.heading), ry = Math.sin(P.heading);    // 世界右方
      // 半步長：跟速度/步頻自動配速 → 站立期腳底「相對地面零滑動」
      //  數學（全部以牆上時間計）：2·stride = gSpeed × 站立期秒數 = gSpeed × (1.2π / 牆上頻率)
      //  站著不動 gSpeed=0 → stride=0 → 雙腳定地不動（不會原地踏步）
      const ps2 = Math.max(0.01, (params && params.speed) || 1);
      const rateWall = Math.max(0.01, (this._wRate || 0) * ps2);   // simT 頻率 × speed = 牆上頻率
      const stride = Math.min(0.85, Math.max(0, this.gSpeed * 1.2 * Math.PI / (2 * rateWall)));
      const rr = (0.62 + 0.38 * k) * k;               // 腿的粗細跟著長（k=0 → 半徑 0）
      const TOE_SP = [-0.30, 0, 0.30];                // 腳趾扇開角（跟 buildHumanLimbs 一致）
      for (let li = 0; li < this.legDefs.length; li++) {
        const d = this.legDefs[li];
        const off = li === 0 ? 0 : Math.PI;           // 兩腳相位差半步
        const H = [HIPX * d.side, 0, HIPZ];
        let knee, ank;                                // IK 解出來的膝/踝（局部）
        if (k <= 0.001) {
          knee = H; ank = H;                          // 還沒長腿 → 全收進髖點（退化不畫）
        } else {
        // ① 期望「世界」腳底位置：走路跨步貼地 / 站立時踩在髖正下方
        let fFwd = 0, fLift = 0;
        if (this.human.walkK > 0) {
          let ph = (this.walkPhase + off) % 6.28318;
          if (ph < 0) ph += 6.28318;
          const ST = Math.PI * 1.2;                    // 站立期 60%（擺動期 40% → 真人步態比例）
          if (ph < ST) {                               // 站立期：貼地直線後退
            fFwd = stride * (1 - 2 * (ph / ST));
          } else {                                     // 擺動期：抬腳弧線前跨（較短較快）
            const s = (ph - ST) / (6.28318 - ST);
            fFwd = stride * (-1 + 2 * s * s * (3 - 2 * s));
            fLift = 0.55 * stride * Math.sin(Math.PI * s);
          }
        }
        const gx = P.x + fx * fFwd + rx * HIPX * d.side * 1.04;
        const gy = P.y + fy * fFwd + ry * HIPX * d.side * 1.04;
        const footW = [gx, gy, this.floorZ(gx, gy) + 0.06 + fLift];
        // ② 反算回局部（旋轉的逆矩陣 = 轉置）→ 給 worldize 轉回世界時正好落地
        const rx2 = footW[0] - F.T[0], ry2 = footW[1] - F.T[1], rz2 = footW[2] - F.T[2];
        const fl = [F.R[0] * rx2 + F.R[3] * ry2 + F.R[6] * rz2,
                    F.R[1] * rx2 + F.R[4] * ry2 + F.R[7] * rz2,
                    F.R[2] * rx2 + F.R[5] * ry2 + F.R[8] * rz2];
        // ③ 兩段 IK（在側面 YZ 平面解；膝朝前 +Y 彎 → 人腳的彎向）
        let ky = fl[1] - H[1], kz = fl[2] - H[2];
        let dst = Math.hypot(ky, kz);
        const maxD = L1 + L2 - 0.03;
        if (dst > maxD) { ky *= maxD / dst; kz *= maxD / dst; dst = maxD; }
        else if (dst < 1e-4) { kz = -1e-4; dst = 1e-4; }
        const ang = Math.atan2(ky, kz);
        const ca = Math.max(-1, Math.min(1, (L1 * L1 + dst * dst - L2 * L2) / (2 * L1 * dst)));
        const ka = ang - Math.acos(ca);                // 膝在髖→腳方向的「前方」側
        knee = [H[0], H[1] + Math.sin(ka) * L1, H[2] + Math.cos(ka) * L1];
        ank = [H[0], H[1] + ky, H[2] + kz];
        }
        const mid1 = [(H[0] + knee[0]) / 2, (H[1] + knee[1]) / 2, (H[2] + knee[2]) / 2];
        const mid2 = [(knee[0] + ank[0]) / 2, (knee[1] + ank[1]) / 2, (knee[2] + ank[2]) / 2];
        const toe = [ank[0], ank[1] + 0.30 * k, ank[2] - 0.02 * k];
        // 大腿頂端 0.17：寫成「無蓋開口管」，若頂環大過骨盆表面會從胯下看進管內（暗洞＝菱形）
        // 髖 x=0.21 時骨盆表面半厚 0.19 > 7邊形角點 0.182 → 完全埋住
        this.writeTubeAt(pos, d.starts[0], [H, mid1, knee], 0.17 * rr, 0.16 * rr, 7);
        // 膝蓋重疊：小腿第一環往大腿裡埋一截 → 走路彎膝時不會露出接縫黑洞
        const kOver = [knee[0] + (knee[0] - mid2[0]) * 0.35,
                       knee[1] + (knee[1] - mid2[1]) * 0.35,
                       knee[2] + (knee[2] - mid2[2]) * 0.35];
        // 注意：管的「環數」必須跟建拓撲時一致（writeTubeAt 只寫頂點、面是預建的）
        //   加環會超出區間蓋掉別的管 → 小腿曾因此斷在半路
        this.writeTubeAt(pos, d.starts[1], [knee, mid2, ank], 0.16 * rr, 0.10 * rr, 7);
        this.writeTubeAt(pos, d.starts[2], [ank, toe], 0.13 * rr, 0.07 * rr, 6);
        // 腳趾×3＋角質爪：座標公式跟 buildHumanLimbs 建拓撲時一致（環數也必須一致）
        for (let ti = 0; ti < 3; ti++) {
          const s = TOE_SP[ti];
          let tx = Math.sin(s) * 0.9, ty = 0.92 - Math.abs(s) * 0.1, tz = -0.14;
          const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
          const t1 = [toe[0] + tx * 0.11 * k, toe[1] + ty * 0.11 * k, toe[2] + tz * 0.11 * k];
          const t2 = [toe[0] + tx * 0.20 * k, toe[1] + ty * 0.20 * k, toe[2] + tz * 0.20 * k];
          this.writeTubeAt(pos, d.tstarts[ti], [toe, t1, t2], 0.052 * rr, 0.024 * rr, 5);
          if (this.claws) {
            const c1 = [t2[0] + tx * 0.04 * k, t2[1] + ty * 0.04 * k, t2[2] + tz * 0.04 * k];
            const c2 = [t2[0] + tx * 0.075 * k, t2[1] + ty * 0.075 * k, t2[2] + tz * 0.075 * k - 0.012 * k];
            this.writeTubeAt(this.claws.pos, d.cstarts[ti], [t2, c1, c2], 0.021 * rr, 0.002 * rr, 5);
          }
        }
      }
      this.computeNormalsFrom(this.legs, pos);
      if (this.claws) this.computeNormalsFrom(this.claws, this.claws.pos);
    }

    // ---------- ⑤f 人形頭部：頸 + 蛋形頭從「頸根」長出來（Ⅱ 隻解鎖） ----------
    if (this.head) {
      const k = this.human.hHd;
      const hp = this.head.pos, hb = this.head.base;
      const B = this.neckB || [0, 0.03, 1.25];      // 生長基點 = 變形後的頸根
      const R = this.neckRim || [0, 0.02, 1.7];     // 縮放基準 = 人類頸口常數（不是頸根 B）
      // ★ hp = B + (hb − 頸口)×k —— 以頸口為基準縮放：
      //   建造期頭的脖子往下伸到 z=1.25（埋進身體 0.45）；k 中段時頸根 B 才長到 z~0.94，
      //   用 B 當基準會把脖子底「拉到 B 上方 (1.7−Bz)×k」→ hT<0.74 的階段整顆頭懸空浮著。
      //   改以頸口(0,0.02,1.7)為基準後：脖子底 = B + (1.25−1.7)×k 永遠往下插進軀幹 0.45×k，
      //   k=0 收在頸根、k=1 且 B=頸口時 hp=hb（終型與舊版完全一致）。
      for (let i = 0; i < hp.length; i += 3) {
        hp[i]     = B[0] + (hb[i]     - R[0]) * k;
        hp[i + 1] = B[1] + (hb[i + 1] - R[1]) * k;
        hp[i + 2] = B[2] + (hb[i + 2] - R[2]) * k;
      }
      this.computeNormalsFrom(this.head, hp);
      // 頸部鰓裂：跟頭部同一條縮放曲線（k=0 → 全收在頸根 = 看不見）
      if (this.gills) {
        const gp = this.gills.pos, gb = this.gills.base;
        for (let i = 0; i < gp.length; i += 3) {
          gp[i]     = B[0] + (gb[i]     - R[0]) * k;
          gp[i + 1] = B[1] + (gb[i + 1] - R[1]) * k;
          gp[i + 2] = B[2] + (gb[i + 2] - R[2]) * k;
        }
        this.computeNormalsFrom(this.gills, gp);
      }
    }

    // ---------- ⑤g 第 6 隻「新人形躯幹」：乾淨拓撲從原點長出、接班蝠翼殘體 ----------
    if (this.humanTorso) {
      const swv = this._sw || 0;
      const tp2 = this.humanTorso.pos, hb2 = this.humanTorso.base;
      // ★ 全尺寸只在「蛻皮進行中/完成」（hT≥0.999）時成立：輪廓跟變形後蝠翼幾乎一致 →
      //   讀作「同一具身體長出解剖細節」。若 meals 倒帶（hT<0.999、_sw 還在衰減），
      //   改回跟 swv 縮放淡出 → 不會跟半變形蝠翼「兩具身體疊一起」（曾出現一塊黑板殘影）
      const show = (this.human && this.human.hT >= 0.999) ? 1 : swv;
      if (show < 0.002) {
        for (let i = 0; i < tp2.length; i++) tp2[i] = 0;             // 未蛻皮/已倒帶 → 收在原點（退場不畫）
      } else {
        for (let i = 0; i < hb2.length; i++) tp2[i] = hb2[i] * show;
      }
    }

    // ---------- ⑤h 背觸手（蝠鱝背脊）：平時沿背脊往後上方長出；捕食時暴射→纏住→拖回 ----------
    if (this.backTents && this.backTentDefs && this.backTentDefs.length) {
      // human55：顯形改吃「紫·背觸手」特徵（lv1 半量、lv2 滿顯）；人形蛻皮 _sw 仍保留（雙閘取大）
      const pkL = this.orgVis[4] || 0;             // human71：視覺平滑等級（顯形條數仍由 this.muts 決定）
      const pk = pkL > 0 ? Math.min(1, 0.30 + 0.16 * pkL) : 0;   // human71：觸手生長收斂（lv1=0.46、lv5=1.0）；未解鎖恆 0
      // human74：暗灰靛藍神經束（低反差、微光只在末梢）
      const tc = this.backTents.color;
      tc[0] = 34 + 6 * pk; tc[1] = 38 + 6 * pk; tc[2] = 54 + 12 * pk;
      const swK = Math.max(Math.max(0, Math.min(1, this._sw || 0)), pk);   // 進度→觸手顯形/隱形
      const F5 = this.poseFrame(t), R5 = F5.R, T5 = F5.T;   // 世界↔本體局部轉換
      const cl = (v) => Math.max(0, Math.min(1, v));
      const ssm = (v) => { v = cl(v); return v * v * (3 - 2 * v); };
      // --- 狩獵狀態：th.t 累進（shoot 0.28s 竄出 → 之後持續纏繞）；獵物消失 → 收尾回縮 ---
      let th = this.tentHunt;
      if (th) {
        if (th.w && th.w.swallow) th.t += dtw;
        else { th.rt = (th.rt || 0) + dtw; if (th.rt > 0.5) this.tentHunt = null; }
      }
      th = this.tentHunt;
      const shoot = th ? ssm(cl(th.t / 0.28)) : 0;         // 竄出進度（突然、快）
      const retract = th && th.rt ? 1 - ssm(th.rt / 0.5) : 1;
      const eT = shoot * retract;                          // 0=伏貼背上 1=伸向獵物
      const wrapT = th ? Math.max(0, th.t - 0.28) : 0;     // 纏繞計時（打圈用）
      // --- 獵物中心（世界 → 本體局部：R 轉置 + 平移） ---
      let tgt = null;
      if (th && th.w && eT > 0) {
        const w = th.w;
        const dx = w.x - T5[0], dy = w.y - T5[1], dz = (w.z + 0.35) - T5[2];
        tgt = [R5[0] * dx + R5[3] * dy + R5[6] * dz,
               R5[1] * dx + R5[4] * dy + R5[7] * dz,
               R5[2] * dx + R5[5] * dy + R5[8] * dz];
      }
      const cmr = (K, s, c, u) => {           // Catmull-Rom：穿過途經點的平滑曲線
        const p0 = K[s * 3 + c], p1 = K[(s + 1) * 3 + c],
              p2 = K[(s + 2) * 3 + c], p3 = K[(s + 3) * 3 + c];
        const u2 = u * u, u3 = u2 * u;
        return 0.5 * (2 * p1 + (-p0 + p2) * u +
                      (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 +
                      (-p0 + 3 * p1 - 3 * p2 + p3) * u3);
      };
      const { pos } = this.backTents;
      // 紫·增生：反序建（尾端先），低 lv 先長尾端幾排，lv 越高往前補滿
      // ★human66：3+lv*3（lv1=6 條從尾端長出、遠離頭頸；lv4=14 滿排）
      const shown = Math.min(this.backTentDefs.length, 4 + (this.muts[4] || 0) * 2);   // human71：lv1=6、lv3=10、lv5=14
      for (let ti = 0; ti < this.backTentDefs.length; ti++) {
        const d = this.backTentDefs[ti];
        const vis = ti < shown ? 1 : 0;
        const P = d.path, sd = d.side, r0p = d.root[0], r1p = d.root[1], r2p = d.root[2];   // 根/路徑參照
        // --- 獵物模式的 7 個途經點：背根 → 穿出背表面 → 繞過體側 → 獵物（不穿身體） ---
        let K = null;
        if (tgt) {
          // 纏繞：尖端繞獵物打圈（半徑收緊）→ 視覺上「把牠包起來」
          const a = wrapT * 8 + d.ph;
          const rad = 0.52 - 0.32 * cl(wrapT / 0.6);
          const tx2 = tgt[0] + (wrapT > 0 ? Math.cos(a) * rad : 0);
          const ty2 = tgt[1] + (wrapT > 0 ? Math.sin(a) * rad * 0.55 : 0);
          const tz2 = tgt[2] + (wrapT > 0 ? Math.sin(a * 0.7 + 1.3) * rad * 0.5 : 0);
          K = [r0p, r1p, r2p,                            // 0,1 起點（背脊表面）×2
               r0p, r1p, r2p,
               r0p + sd * 0.26, r1p - 0.12, r2p + 0.34,   // 2 先從背脊抬起（不往體內鑽）
               sd * 1.05, (r1p + ty2) * 0.5, r2p + 0.16,  // 3 繞到體側上方
               tx2, ty2, tz2,                             // 4,5,6 獵物端 ×3
               tx2, ty2, tz2, tx2, ty2, tz2];
        }
        // --- 1) 路徑中心：二次貝茲 idle（垂墜）↔ aim（伸向獵物＋纏繞軌道） ---
        for (let i = 0; i <= d.segs; i++) {
          const f = i / d.segs;
          // idle：★human66 貼合蝠鱝背脊 —— 從背表面往「後上方」單調長出，
          //   末端最高、往尾後拖曳；每條用 d.ph 給不同高度/外張，避免排成一堵牆。
          const sway = Math.sin(t * 1.3 + d.ph) * (0.03 + 0.03 * pk) * f;
          const em = ssm(cl(f / 0.28));                  // 0→1：前 28% 就離開背
          const rise = Math.pow(cl(f), 0.80);            // 末端最高（不是中段拱回背）
          const rv = Math.sin(d.ph * 1.7) * (0.06 + 0.04 * pk);   // 每條高度差
          const sv = Math.cos(d.ph * 1.3) * 0.06;                 // 每條外張差
          const hv = 0.60 + 0.09 * d.row;                // 前排低、後排高 → 冠毛往尾端升起
          const xv = 0.90 - 0.05 * d.row;                // 前排足夠外張（lv1 就看得到）、後排收窄
          const curl = ssm(cl((f - 0.72) / 0.28)) * (0.06 + 0.06 * pk);  // 末梢微勾
          let x = r0p + sd * (0.10 + (0.50 + 0.36 * pk + sv) * rise * xv + curl) * em + sway;
          let y = r1p - (0.08 + (0.52 + 0.22 * pk) * rise) * em - 0.12 * f - curl * 0.4;
          let z = r2p + (0.05 + (0.48 + 0.30 * pk + rv) * rise * hv) * em;
          if (K) {
            // 沿「背 → 繞側 → 獵物」的平滑路線取樣（0.25 一段共 4 段）
            const s4 = Math.min(3, Math.floor(f * 4));
            const u4 = Math.min(1, f * 4 - s4);
            const bx = cmr(K, s4, 0, u4), by = cmr(K, s4, 1, u4), bz = cmr(K, s4, 2, u4);
            x += (bx - x) * eT; y += (by - y) * eT; z += (bz - z) * eT;
          }
          P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
        }
        // --- 2) 沿路徑重建管子頂點（同③觸手的切線框算法） ---
        const n = d.sides;
        for (let i = 0; i <= d.segs; i++) {
          const a3 = Math.max(0, i - 1) * 3, b3 = Math.min(d.segs, i + 1) * 3;
          let tx = P[b3] - P[a3], ty = P[b3 + 1] - P[a3 + 1], tz = P[b3 + 2] - P[a3 + 2];
          const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
          let ax = -ty, ay = tx, az = 0;                 // 切線 × 世界z（退化時備案）
          let al = Math.hypot(ax, ay, az);
          if (al < 1e-4) { ax = 1; ay = 0; az = 0; al = 1; }
          ax /= al; ay /= al; az /= al;
          const bx2 = ty * az - tz * ay, by2 = tz * ax - tx * az, bz2 = tx * ay - ty * ax;
          const f = i / d.segs;
          const r = (d.r0 + (d.r1 - d.r0) * f) * (1 + 0.65 * pk) * swK * vis;   // human71：觸手收細（1.1→0.65）；swK=0 或超出 lv 排數 → 半徑0隱形
          const cx = P[i * 3], cy = P[i * 3 + 1], cz = P[i * 3 + 2];
          for (let k = 0; k < n; k++) {
            const a = (k / n) * Math.PI * 2;
            const c = Math.cos(a) * r, s2 = Math.sin(a) * r;
            const vi = (d.start + i * n + k) * 3;
            pos[vi]     = cx + ax * c + bx2 * s2;
            pos[vi + 1] = cy + ay * c + by2 * s2;
            pos[vi + 2] = cz + az * c + bz2 * s2;
          }
        }
      }
      this.computeNormalsFrom(this.backTents, pos);       // 變形後重算法線
    }

    // ---------- ⑥ 複眼：抽象模式下脫離頭部、各自鬆散漂浮 ----------
    if (this.eyes) {
      const { base, pos } = this.eyes;
      pos.set(base);
      const amp = absEff * 0.6;                 // 人形化淡出 → 眼球雲收束、不再在體外亂飄
      if (amp > 0.001 && this.eyeGroups) {
        for (const g of this.eyeGroups) {
          // 每顆眼有自己的漂浮頻率/相位 → 雲團式散開（抽象=複眼不再鑲在頭上）
          const ox = Math.sin(t * g.w0 + g.ph) * amp;
          const oy = Math.sin(t * g.w1 + g.ph * 1.7) * amp * 0.8;
          const oz = Math.cos(t * g.w2 + g.ph * 0.6) * amp;
          for (const vi of g.verts) {
            pos[vi * 3]     = base[vi * 3] + ox;
            pos[vi * 3 + 1] = base[vi * 3 + 1] + oy;
            pos[vi * 3 + 2] = base[vi * 3 + 2] + oz;
          }
        }
      }
      // Ⅱ 隻人形化：眼球群收攏到「人頭眼窩」上（蒼白死眼鑲進黑色眼窩）
      const hE = Math.min(1, this.human.hHd * 1.6);   // 眼球移動比頭快 → 第 3 隻就完全入位
      const fa = this.faceAnchor;                     // 臉錨點（⑤d 算的「頭正面中心」）
      // ★ 眼距/眼球大小 ×hHd：頭還小的時候眼睛跟著小、距離跟著窄 → 漸進變形時不成比例大眼
      const eO = Math.min(1, this.human.hHd);         // 眼距縮放（滿頭 = 1）
      const eS = 0.58 * eO;                           // 眼球直徑縮放（0.58 = 滿頭時的原值）
      if (hE > 0 && fa && this.eyeGroups) {
        for (const g of this.eyeGroups) {
          const side = g.cx >= 0 ? 1 : -1;
          // 眼窩中心 = 臉錨點 + 左右 ±0.128、前 0.025（往後收 → 不暴眼）、上 0.053
          const tx = fa[0] + side * 0.128 * eO;
          const ty = fa[1] + 0.025 * eO;
          const tz = fa[2] + 0.053 * eO;
          for (const vi of g.verts) {
            const i3 = vi * 3;
            // 眼球放大（0.30 → 0.58）：蒼白眼球幾乎填滿杏仁眼窩（探針：球半徑≈0.041）
            pos[i3]     += (tx + (base[i3] - g.cx) * eS - pos[i3]) * hE;
            pos[i3 + 1] += (ty + (base[i3 + 1] - g.cy) * eS - pos[i3 + 1]) * hE;
            pos[i3 + 2] += (tz + (base[i3 + 2] - g.cz) * eS - pos[i3 + 2]) * hE;
          }
        }
        this.computeNormalsFrom(this.eyes, pos);
        // 量「眼球實際半徑」（各組頂點對「該組目前質心」的最大距離）→ 下一幀 ⑤d 畫瞳孔用
        // ★ 舊版量的是「頂點 → 眼窩目標點」的距離：眼睛還沒入窩（hE<1）時量到的是
        //   剩餘位移距離（可達 0.4+，不是眼球半徑！）→ 瞳孔被畫成 0.4×0.62 的大黑盤
        //   ＝演化中途浮在吻端的「黑板」。改量「對自己組的質心」→ 量到的永遠是眼球本身
        //   的半徑（入窩中、雲端漂移中都成立）→ 瞳孔尺寸全程合理。
        let br = 0;
        for (const g of this.eyeGroups) {
          const n = g.verts.length;
          let cx = 0, cy = 0, cz = 0;
          for (const vi of g.verts) { const i3 = vi * 3; cx += pos[i3]; cy += pos[i3 + 1]; cz += pos[i3 + 2]; }
          cx /= n; cy /= n; cz /= n;                 // 該組目前質心（隨入窩/漂移一起動）
          for (const vi of g.verts) {
            const i3 = vi * 3;
            const d = Math.hypot(pos[i3] - cx, pos[i3 + 1] - cy, pos[i3 + 2] - cz);
            if (d > br) br = d;
          }
        }
        this.eyeBallR = br;
      }
    }

    // ---------- ⑦ 抽象碎片：繞身體鬆散漂移 + 自轉（抽象度 < 5% 收起來不畫） ----------
    if (this.shards && this.shardDefs) {
      const { base, pos } = this.shards;
      // 抽象度 < 5% 或人形化收束（absEff=(1−hT) 淡出）→ 整批碎片「收到原點」不畫
      //（舊版是整個 if 跳過、不改寫 pos → 碎片永遠凍在建造時的位置 →
      //  胯下那顆暗紅菱形＝凍結的八面體碎片，改軀幹/髖都除不掉就是這個原因）
      // ★human57 畫質：特徵模式（MUT_EVOLVE）下碎片永久退場 —— 漂浮八面體在正式畫面裡
      //   就是「白色硬方塊雜訊」最刺眼的一項；身體的抽象形變（absEff）照常保留。
      if (MUT_EVOLVE || !(absEff > 0.05)) {
        for (let i = 0; i < pos.length; i++) pos[i] = 0;
      } else {
        // Ⅲ 階段（第 3 隻解鎖）：鰓片碎片縮小 → 輪廓更接近人
        const m = Math.min(this.meals || 0, 6);
        // 人形化：抽象碎片是「異形感/漂浮異物」來源 → 尺寸 sk 與中心距離 cc 同步收：
        //   舊版只縮尺寸、中心照漂（離體 1.3 單位照繞）→ 變形期一顆顆浮在空中；
        //   中心 ×cc 向原點收 → 殼片一路「被吸回體內」而不是飄在旁邊
        // human55：人形化鎖 0 → 碎片不再被 meals 收縮（sk 恆 1×(1−hT)，維持滿尺寸漂浮）
        const sk = (MUT_EVOLVE ? 1 : 1 - 0.35 * (m <= 2 ? 0 : (m - 2) / 4)) * (1 - hT);
        const cc = 1 - hT;                      // ★ 中心距離收攏（1=原軌道 → 0=體內原點）
        for (const s of this.shardDefs) {
          const cx = (s.ox + Math.sin(t * s.w + s.ph) * 1.3) * cc;
          const cy = (s.oy + Math.sin(t * s.w * 0.8 + s.ph * 1.4) * 0.9) * cc;
          const cz = (s.oz + Math.cos(t * s.w * 1.1 + s.ph) * 1.0) * cc;
          const a = t * s.spin + s.ph;
          const ca = Math.cos(a), sa = Math.sin(a);
          for (let k = 0; k < 6; k++) {           // 每片 6 個頂點（八面體）
            const v = (s.start + k) * 3;
            const bx = base[v] * sk, by = base[v + 1] * sk, bz = base[v + 2] * sk;
            pos[v]     = bx * ca - by * sa + cx;
            pos[v + 1] = bx * sa + by * ca + cy;
            pos[v + 2] = bz + cz;
          }
        }
      }
      // ★碎片每幀自轉 → 每幀重算法線（舊版凍結在建造姿態 → 自轉時光照不跟著轉，
      //   讀起來像一片片「死的方形貼紙」；收到原點時退化成零面積，算不算是無害）
      this.computeNormalsFrom(this.shards, pos);
    }

    // ---------- ⑧ 逆世界巨影：離地越高擺得越明顯（只在逆世界更新） ----------
    if (this.colossus && this.env === "up") {
      const { base, pos } = this.colossus;
      for (let i = 0; i < base.length; i += 3) {
        const h = Math.max(0, base[i + 2] - this.colossusBaseZ);
        pos[i]     = base[i]     + Math.sin(t * 0.13 + h * 0.16) * h * 0.055;
        pos[i + 1] = base[i + 1] + Math.cos(t * 0.11 + h * 0.13) * h * 0.045;
        pos[i + 2] = base[i + 2];
      }
      this.computeNormalsFrom(this.colossus, pos);
    }

    // ---------- ⑨ 森林風擺：樹離地越高擺越大；閃電瞬間陣風加劇 ----------
    if (this.env === "up") {
      const gust = 1 + (this.flash || 0) * 1.6;   // 閃電陣風
      for (const part of this.parts) {
        const sw = part.sway;
        if (!sw) continue;
        const { base, pos } = part;
        const amp = sw.amp * gust;
        for (let i = 0; i < base.length; i += 3) {
          // 權重 = 離地高度^1.6（樹梢擺最大、根部不動；藤蔓 h=0 → 整條微動）
          const wgt = sw.h > 0
            ? Math.pow(Math.max(0, (base[i + 2] - sw.gz) / sw.h), 1.6) : 1;
          pos[i]     = base[i]     + Math.sin(t * 0.55 + sw.ph + base[i + 2] * 0.25) * amp * wgt;
          pos[i + 1] = base[i + 1] + Math.cos(t * 0.47 + sw.ph * 1.3 + base[i + 2] * 0.20) * amp * 0.7 * wgt;
        }
      }
    }
  }

  // ==========================================================================
  // 深海環境：海床 / 礁岩 / 海洋雪（世界座標，不隨生物姿態變動）
  // ==========================================================================

  // 陣列 → typed array + 算平滑法線 + 收進 this.parts（環境與模型共用）
  finalizePart(part) {
    part.base = new Float32Array(part.base);
    part.pos = new Float32Array(part.base);
    part.faces = new Uint32Array(part.faces);
    part.normals = new Float32Array(part.base.length);
    this.computeNormals(part);
    // 環境部件不動 → 世界座標版直接指向同一份資料（省記憶體也省運算）
    part.wpos = part.pos;
    part.wnorm = part.normals;
    this.parts.push(part);
  }

  // 海床高度（礁岩「貼地」用同一條公式）
  floorZ(x, y) {
    return -12
      + 1.3 * Math.sin(x * 0.09 + 1.4) * Math.cos(y * 0.075)
      + 0.5 * Math.sin((x * 0.6 + y * 0.8) * 0.11 + 3);
  }

  // 海床：64×64 格、覆蓋 110×110 世界單位的起伏沙丘
  //   ★human61：27→64（8,192 三角面）→ 沙丘稜線/斜面光影更細，近景不再看到大片折線
  buildSeabed() {
    const N = 64, S = 110;
    const part = { id: "seabed", world: true, base: [], faces: [], pos: null, normals: null,
                   mat: 3,                        // 材質＝泥土（團粒/細砂/礫石紋理）
                   color: [34, 46, 74],
                   colorSea: [34, 46, 74],     // 深海：藍灰沙
                   colorUp: [46, 30, 26] };    // 逆世界：乾裂暗紅土
    const gi = (i, j) => i * (N + 1) + j;
    for (let i = 0; i <= N; i++) {
      for (let j = 0; j <= N; j++) {
        const x = (j / N - 0.5) * S, y = (i / N - 0.5) * S;
        part.base.push(x, y, this.floorZ(x, y));
      }
    }
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const a = gi(i, j), b = gi(i, j + 1), c = gi(i + 1, j + 1), d = gi(i + 1, j);
        part.faces.push(a, b, c, a, c, d);
      }
    }
    this.finalizePart(part);
  }

  // 礁岩：8 顆不規則巨礫（變形球 + 三個正弦隆起），散布在半徑 9~41 的環帶
  // ==========================================================================
  // 巨礫：Blender 變體（data/env.js）+ 每顆自己的縮放/壓扁/旋轉
  //   變體是「單位半徑」的雕刻岩石（多倍頻柏林位移 + 崩缺削邊），
  //   這裡只做實例化；位置、配色、碰撞量測邏輯與舊版一致
  // ==========================================================================
  buildRocks() {
    const meshes = ((window.ENV_MESHES || {}).groups || {}).rocks;
    if (!meshes || !meshes.length) {
      throw new Error("環境資料 data/env.js 缺少 rocks — 請先執行 blender/build_env.py");
    }
    let seed = 99;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 8; k++) {
      const ang = rnd() * Math.PI * 2;
      const rad = 9 + rnd() * 32;
      const cx = Math.cos(ang) * rad, cy = Math.sin(ang) * rad;
      const s = 1.6 + rnd() * 3.2;
      // 舊版四個「相位」rnd：ph1 改當每顆的旋轉角、ph2~4 保留抽樣 →
      //   亂數序列不變 → 8 顆石頭的位置/配色跟舊版完全一致
      const ph1 = rnd() * 6.28; rnd(); rnd(); rnd();
      const squash = 0.62 + rnd() * 0.26;          // 每顆壓扁度不同（有扁有圓）
      const cs = [26 + Math.floor(rnd() * 10), 34 + Math.floor(rnd() * 10),
                  56 + Math.floor(rnd() * 12)];               // 深海：藍灰岩
      const cu = [46 + Math.floor(rnd() * 14), 41 + Math.floor(rnd() * 10),
                  39 + Math.floor(rnd() * 10)];    // 逆世界：冷灰岩（跟紅土拉開、冷暖對比）
      const part = { id: "rock" + k, world: true, base: [], faces: [], pos: null,
                     normals: null, mat: 1, color: cs.slice(),
                     colorSea: cs, colorUp: cu };
      this.shadows.push({ x: cx, y: cy, r: s * 1.5, a: 105, h: s * 1.0 }); // 接地陰影（比物體大一圈）
      const gz = this.floorZ(cx, cy);
      // 實例化：xy 乘 s、z 乘 s*squash、底部半埋 +s*0.15
      this.addInstanced(part, meshes[k % meshes.length],
                        { x: cx, y: cy, z: gz + s * 0.15, s, sz: s * squash,
                          yaw: ph1 });
      // 穿石修正：碰撞半徑 = 頂點「實測」最遠水平距離（不是寫死估的）
      let maxR = 0, topZ = -1e9;
      const b = part.base;
      for (let i = 0; i < b.length; i += 3) {
        const rr = Math.hypot(b[i] - cx, b[i + 1] - cy);
        if (rr > maxR) maxR = rr;
        if (b[i + 2] > topZ) topZ = b[i + 2];      // 石頂高度 → 飛得比它高就不用繞
      }
      this.obstacles.push({ x: cx, y: cy, r: maxR + 0.15, zTop: topZ });
      this.finalizePart(part);
    }
  }

  // 海洋雪：300 顆懸浮微粒（不是網格，render 裡畫成朝向鏡頭的小方塊）
  buildSnow() {
    let seed = 555;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    this.snow = [];
    for (let i = 0; i < 360; i++) {            // 360 顆（更細密的懸浮塵）
      this.snow.push({
        x: (rnd() - 0.5) * 52,
        y: (rnd() - 0.5) * 52,
        z: -1.0 - rnd() * 9.5,
        sp: 0.10 + rnd() * 0.22,   // 下沉速度
        ph: rnd() * 6.28,          // 橫向漂移相位
        vs: 0.55 + rnd() * 1.15,   // 每顆大小不同（軟光點尺寸）
      });
    }
    // 餘燼 / 氣泡：往「上升」的微粒（逆世界=紅熱餘燼、深海=青白氣泡），畫法同海雪
    this.motes = [];
    for (let i = 0; i < 80; i++) {
      this.motes.push({
        x: (rnd() - 0.5) * 52,
        y: (rnd() - 0.5) * 52,
        z: -10.4 + rnd() * 9.0,
        sp: 0.25 + rnd() * 0.35,   // 上升速度
        ph: rnd() * 6.28,
        vs: 0.7 + rnd() * 1.4,     // 每顆大小不同（餘燼光點更大更亮）
      });
    }
  }

  // 海雪永遠圍在生物四周：沉到底回水面重生、水平方向圍著生物捲動
  updateSnow(dt, cx, cy) {
    if (dt <= 0) return;
    // 逆世界＝怪奇物語的「灰燼飄落」：掉得更慢、橫向漂移更大（深海維持海洋雪快速下沉）
    const ashK = this.env === "up" ? 0.45 : 1;      // 下沉速度倍率
    const ashD = this.env === "up" ? 2.4 : 1;       // 橫向漂移倍率
    for (const s of this.snow) {
      s.z -= s.sp * ashK * dt;
      s.x += Math.sin(this.wt * 0.35 + s.ph) * 0.18 * ashD * dt;
      if (s.z < -10.6) s.z = -1.0;
      while (s.x < cx - 26) s.x += 52;
      while (s.x > cx + 26) s.x -= 52;
      while (s.y < cy - 26) s.y += 52;
      while (s.y > cy + 26) s.y -= 52;
    }
    // 餘燼/氣泡：反向 —— 往上升、到頂重生，一樣圍著生物捲動
    for (const s of this.motes) {
      s.z += s.sp * dt;
      s.x += Math.sin(this.wt * 0.5 + s.ph * 2) * 0.22 * dt;
      if (s.z > -1.2) s.z = -10.4;
      while (s.x < cx - 26) s.x += 52;
      while (s.x > cx + 26) s.x -= 52;
      while (s.y < cy - 26) s.y += 52;
      while (s.y > cy + 26) s.y -= 52;
    }
  }

  // ==========================================================================
  // 管子擠出：枯樹 / 樹枝 / 藤蔓 / 遠處巨影 都用它
  //   part = 要寫入的部件（base 先是普通陣列，之後再 finalize）
  //   pts  = 路徑點 [[x,y,z], ...]；r0→r1 半徑；sides 環邊數；bump 半徑起伏
  // ==========================================================================
  // flat：可選陣列（每環一個值）＝把該環的 y 向厚度乘上該係數
  //   用途：手掌是「扁的」（厚度/寬度≈0.3），圓管做出來是香腸 → 用 y 向壓扁做出掌形
  tube(part, pts, r0, r1, sides, bump, flat) {
    const rings = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const pPrev = pts[Math.max(0, i - 1)], pNext = pts[Math.min(pts.length - 1, i + 1)];
      let tx = pNext[0] - pPrev[0], ty = pNext[1] - pPrev[1], tz = pNext[2] - pPrev[2];
      const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      // 造一組與切線垂直的基底（t × z，退化時備案）
      let ux = -ty, uy = tx, uz = 0;
      let ul = Math.hypot(ux, uy, uz);
      if (ul < 1e-4) { ux = 1; uy = 0; uz = 0; ul = 1; }
      ux /= ul; uy /= ul; uz /= ul;
      const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;
      const f = pts.length > 1 ? i / (pts.length - 1) : 0;
      const r = (r0 + (r1 - r0) * f) * (1 + bump * Math.sin(i * 2.3 + 1.1));
      const fl = flat ? flat[i] : 1;                    // 該環的 y 向壓扁係數
      const ring = [];
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * Math.PI * 2;
        const c = Math.cos(a) * r, s = Math.sin(a) * r;
        part.base.push(p[0] + ux * c + vx * s, p[1] + (uy * c + vy * s) * fl, p[2] + uz * c + vz * s);
        ring.push(part.base.length / 3 - 1);
      }
      rings.push(ring);
    }
    // 環與環之間接面（每個四邊形拆兩個三角形）
    for (let i = 0; i < rings.length - 1; i++) {
      const A = rings[i], B = rings[i + 1];
      for (let k = 0; k < sides; k++) {
        const k2 = (k + 1) % sides;
        part.faces.push(A[k], A[k2], B[k2], A[k], B[k2], B[k]);
      }
    }
  }

  // ==========================================================================
  // Blender 變體實例化：把 data/env.js 的變體網格套上「平移/縮放/旋轉」寫進 part
  //   變體都在原點、單位尺寸（石頭半徑≈1、樹高≈1）→ 這裡乘上世界尺寸
  //   m = { x,y,z 平移, s xy 縮放, sz z 縮放(預設=s), yaw 繞 z 旋轉(弧度) }
  // ==========================================================================
  addInstanced(part, mesh, m) {
    const v = mesh.vertices;                     // 交錯 [x,y,z, x,y,z, ...]
    const off = part.base.length / 3;            // 面索引要加上「已有的頂點數」
    const yaw = m.yaw || 0;
    const cyw = Math.cos(yaw), syw = Math.sin(yaw);
    const s = m.s, sz = (m.sz === undefined) ? m.s : m.sz;
    for (let i = 0; i < v.length; i += 3) {
      let x = v[i] * s, y = v[i + 1] * s, z = v[i + 2] * sz;
      if (yaw) { const rx = x * cyw - y * syw; y = x * syw + y * cyw; x = rx; }
      part.base.push(m.x + x, m.y + y, m.z + z);
    }
    const f = mesh.faces;
    for (let i = 0; i < f.length; i++) part.faces.push(off + f[i]);
  }

  // 身體部件版的收尾（跟 finalizePart 差在 wpos/wnorm 必須是獨立陣列 —
  // 每幀 worldize 會邊讀 pos 還寫 wpos，同個陣列會互踩）
  finalizeBodyPart(part) {
    if (part.surf == null) part.surf = 1;   // human74：身體部件預設皮膚材質（環境/地行獸不經此處 → 維持 0）
    part.base = new Float32Array(part.base);
    part.pos = new Float32Array(part.base);
    part.faces = new Uint32Array(part.faces);
    part.normals = new Float32Array(part.base.length);
    part.wpos = new Float32Array(part.base.length);
    part.wnorm = new Float32Array(part.base.length);
    this.computeNormals(part);
    this.parts.push(part);
  }

  // ==========================================================================
  // 複眼球體分組：用面的相連性找出「每一顆眼」的頂點集合（抽象模式下各自漂浮）
  // ==========================================================================
  buildEyeGroups() {
    const eyes = this.eyes;
    const n = eyes.base.length / 3;
    const adj = Array.from({ length: n }, () => []);
    const f = eyes.faces;
    for (let i = 0; i < f.length; i += 3) {
      adj[f[i]].push(f[i + 1], f[i + 2]);
      adj[f[i + 1]].push(f[i], f[i + 2]);
      adj[f[i + 2]].push(f[i], f[i + 1]);
    }
    const seen = new Uint8Array(n);
    const groups = [];
    for (let s = 0; s < n; s++) {
      if (seen[s]) continue;
      const verts = [];
      const stack = [s];
      seen[s] = 1;
      while (stack.length) {
        const v = stack.pop();
        verts.push(v);
        for (const w of adj[v]) if (!seen[w]) { seen[w] = 1; stack.push(w); }
      }
      // 每顆眼的中心點（人形化 Ⅱ 隻：眼球群要收攏進「人頭眼窩」用）
      let cx = 0, cy = 0, cz = 0;
      for (const v of verts) {
        cx += eyes.base[v * 3]; cy += eyes.base[v * 3 + 1]; cz += eyes.base[v * 3 + 2];
      }
      cx /= verts.length; cy /= verts.length; cz /= verts.length;
      groups.push({
        verts, cx, cy, cz,
        w0: 0.9 + (groups.length % 5) * 0.17,   // 毎顆眼各自的漂浮頻率/相位
        w1: 0.7 + (groups.length % 4) * 0.23,
        w2: 1.1 + (groups.length % 3) * 0.19,
        ph: (groups.length * 2.399) % 6.28,
      });
    }
    this.eyeGroups = groups;
  }

  // ==========================================================================
  // 逆世界：枯樹（低分岔 S 彎樹幹 + 低側枝 + 多層次分枝 + 細枝末梢；human73 Blender 重建）
  // ==========================================================================
  buildTrees() {
    const M = ((window.ENV_MESHES || {}).groups || {});
    if (!M.trees || !M.trees.length || !M.treesFar || !M.treesFar.length) {
      throw new Error("環境資料 data/env.js 缺少 trees — 請先執行 blender/build_env.py");
    }
    let seed = 777;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 9; k++) {
      const ang = rnd() * Math.PI * 2;
      const rad = 14 + rnd() * 30;
      const cx = Math.cos(ang) * rad, cy = Math.sin(ang) * rad;
      const gz = this.floorZ(cx, cy);
      const part = { id: "tree" + k, world: true, env: "up", base: [], faces: [],
                     pos: null, normals: null, wpos: null, wnorm: null,
                     mat: 2,                        // 樹皮紋理（縱向溝紋）
                     color: [24, 16, 15] };
      // Blender 變體是「單位高 1、基座 z≈0」的雕刻枯樹（根張+下垂枯枝+垂掛藤蔓）
      // → 乘樹高 h、放到 gz-1.2 → 樹梢正好 gz-1.2+h（風擺權重 0→1 對齊）
      const h = 7 + rnd() * 4.5;                 // 高 7~11.5
      this.addInstanced(part, M.trees[k % M.trees.length],
                        { x: cx, y: cy, z: gz - 1.2, s: h, sz: h,
                          yaw: rnd() * Math.PI * 2 });
      this.finalizePart(part);
      part.sway = { gz: gz - 1.2, h, ph: rnd() * 6.28, amp: 0.26 + rnd() * 0.16 };
      this.trees.push({ x: cx, y: cy, r: 2.2 });
      this.obstacles.push({ x: cx, y: cy, r: 2.2, zTop: gz + h + 2 });  // +2 = 樹枝高度餘裕
      this.shadows.push({ x: cx, y: cy, r: 3.2, a: 95, h: h * 0.55 });   // 樹根陰影
    }

    // ---- 遠景枯樹剪影：圍在活動範圍外（r 48~78），更高大、近黑 → 霧吃成剪影 ----
    for (let k = 0; k < 14; k++) {
      const ang = rnd() * Math.PI * 2;
      const rad = 48 + rnd() * 30;
      const cx = Math.cos(ang) * rad, cy = Math.sin(ang) * rad;
      const gz = this.floorZ(cx, cy);
      const part = { id: "farTree" + k, world: true, env: "up", base: [], faces: [],
                     pos: null, normals: null, wpos: null, wnorm: null,
                     mat: 2,                        // 樹皮紋理（遠景也吃，剪影更有層次）
                     color: [14, 9, 10] };
      const h = 12 + rnd() * 9;                      // 比近樹更高大
      this.addInstanced(part, M.treesFar[k % M.treesFar.length],
                        { x: cx, y: cy, z: gz - 2, s: h, sz: h,
                          yaw: rnd() * Math.PI * 2 });
      this.finalizePart(part);
      part.sway = { gz: gz - 2, h, ph: rnd() * 6.28, amp: 0.45 + rnd() * 0.3 };
      // 遠景樹不做障礙物（生物游不到那裡）
    }
  }

  // ==========================================================================
  // 逆世界：地面碎屑／乾裂深色斑塊（40 片貼著地表的深色多邊形 → 紅土有細節）
  // ==========================================================================
  buildLitter() {
    let seed = 1212;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const part = { id: "litter", world: true, env: "up", base: [], faces: [],
                   pos: null, normals: null, wpos: null, wnorm: null,
                   mat: 3,                        // 土壤碎屑 → 泥土紋理
                   color: [20, 11, 10] };
    for (let k = 0; k < 40; k++) {
      const ang = rnd() * 6.28, rad = 3 + rnd() * 46;
      const cx = Math.cos(ang) * rad, cy = Math.sin(ang) * rad;
      const r = 0.8 + rnd() * 2.6, n = 5 + Math.floor(rnd() * 3);
      const rot = rnd() * 6.28;
      const vi = part.base.length / 3;
      part.base.push(cx, cy, this.floorZ(cx, cy) + 0.06);   // 中心點
      for (let i = 0; i < n; i++) {
        const a = rot + (i / n) * 6.28;
        const rr = r * (0.6 + rnd() * 0.7);                 // 邊緣不規則
        const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
        part.base.push(x, y, this.floorZ(x, y) + 0.06);
      }
      for (let i = 0; i < n; i++) {
        part.faces.push(vi, vi + 1 + i, vi + 1 + ((i + 1) % n));
      }
    }
    this.finalizePart(part);
  }

  // ==========================================================================
  // 逆世界：地面藤蔓（沿海床蜿蜒爬行、疙瘩起伏）
  // ==========================================================================
  buildVines() {
    const meshes = ((window.ENV_MESHES || {}).groups || {}).vines;
    if (!meshes || !meshes.length) {
      throw new Error("環境資料 data/env.js 缺少 vines — 請先執行 blender/build_env.py");
    }
    let seed = 313;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 5; k++) {
      const part = { id: "vine" + k, world: true, env: "up", base: [], faces: [],
                     pos: null, normals: null, wpos: null, wnorm: null,
                     mat: 4,                        // 藤蔓皮紋理（斑塊+細孔）
                     color: [58, 26, 26] };
      const a = rnd() * Math.PI * 2;
      const x0 = Math.cos(a) * (10 + rnd() * 8), y0 = Math.sin(a) * (10 + rnd() * 8);
      const yaw = rnd() * Math.PI * 2;
      const mesh = meshes[k % meshes.length];
      // Blender 變體：蜿蜒+疙瘩的藤蔓管、中心線在局部 z=0
      // → 逐頂點旋轉/平移後「貼地」（每個頂點各自量 floorZ → 跟著地形起伏）
      const v = mesh.vertices;
      const cyw = Math.cos(yaw), syw = Math.sin(yaw);
      for (let i = 0; i < v.length; i += 3) {
        const x = x0 + v[i] * cyw - v[i + 1] * syw;
        const y = y0 + v[i] * syw + v[i + 1] * cyw;
        part.base.push(x, y, this.floorZ(x, y) + 0.30 + v[i + 2]);
      }
      const f = mesh.faces;
      for (let i = 0; i < f.length; i++) part.faces.push(f[i]);
      this.finalizePart(part);
    }
  }

  // ==========================================================================
  // 逆世界：地面孢子囊光點（怪奇物語「逆世界」的蒼白青綠微光）
  //   不是網格 —— drawParticles 裡畫成朝向鏡頭的軟光點（加法疊光、慢呼吸脈動）
  // ==========================================================================
  buildPods() {
    let seed = 909;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    this.pods = [];
    for (let c = 0; c < 6; c++) {                    // 6 群、每群 4~7 顆（成簇才像群落）
      const ang = rnd() * Math.PI * 2;
      const rad = 7 + rnd() * 22;                    // 活動範圍內（半徑 7~29）
      const ccx = Math.cos(ang) * rad, ccy = Math.sin(ang) * rad;
      const n = 4 + Math.floor(rnd() * 4);
      for (let i = 0; i < n; i++) {
        const x = ccx + (rnd() - 0.5) * 4.5;
        const y = ccy + (rnd() - 0.5) * 4.5;
        this.pods.push({
          x, y,
          z: this.floorZ(x, y) + 0.18,               // 貼著起伏地面（跟著地形高低）
          vs: 0.6 + rnd() * 1.0,                     // 每顆大小不同
          ph: rnd() * 6.28,                          // 呼吸相位錯開（不會整群同步閃）
        });
      }
    }
  }

  // ==========================================================================
  // 逆世界：遠處的巨大黑影（歪扭高塔 + 撐地粗腳，緩慢擺動、大半隱在霧裡）
  // ==========================================================================
  buildColossus() {
    const gx = 28, gy = 22;                       // 半徑 ~35.6（霧裡只露剪影、又不會太遠）
    const gz = this.floorZ(gx, gy);
    const part = { id: "colossus", world: true, env: "up", base: [], faces: [],
                   pos: null, normals: null, wpos: null, wnorm: null,
                   color: [12, 7, 10] };
    // 主塔：地面向上 ~29 的 S 形巨柱，半徑劇烈起伏 → 歪扭剪影
    const pts = [];
    let x = gx, y = gy, z = gz - 2;
    for (let i = 0; i <= 9; i++) {
      pts.push([x, y, z]);
      z += 3.2;
      x += Math.sin(i * 0.9 + 1.3) * 1.4 + 0.4;
      y += Math.cos(i * 0.7 + 0.4) * 1.2;
    }
    this.tube(part, pts, 5.2, 0.7, 8, 0.45);
    // 4 隻撐地的粗腳
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.5;
      const bp = [
        [gx + Math.cos(a) * 1.5, gy + Math.sin(a) * 1.5, gz + 3],
        [gx + Math.cos(a) * 4.5, gy + Math.sin(a) * 4.5, gz + 1],
        [gx + Math.cos(a) * 8.5, gy + Math.sin(a) * 8.5, gz - 1.5],
      ];
      this.tube(part, bp, 1.6, 0.5, 6, 0.30);
    }
    // 2 條高處垂落的觸鬚
    for (let k = 0; k < 2; k++) {
      const a = k * Math.PI + 0.8;
      const tp = [
        [pts[6][0], pts[6][1], pts[6][2]],
        [pts[6][0] + Math.cos(a) * 3, pts[6][1] + Math.sin(a) * 3, pts[6][2] - 3],
        [pts[6][0] + Math.cos(a) * 5, pts[6][1] + Math.sin(a) * 5, pts[6][2] - 8],
      ];
      this.tube(part, tp, 0.9, 0.15, 5, 0.4);
    }
    this.finalizePart(part);
    this.colossus = part;
    this.colossusBaseZ = gz;
    this.obstacles.push({ x: gx, y: gy, r: 9, zTop: gz + 40 });   // 腿腳的迴避範圍（巨塔永遠高過生物）
    this.shadows.push({ x: gx, y: gy, r: 10.5, a: 85, h: 10 });   // 巨影腳下大片暗斑
    // 巨影背後的紅色風暴光暈：同一條射線更遠處 → 黑塔永遠襯在紅光前（剪影才讀得出來）
    this.stormGlow = { x: gx * 1.5, y: gy * 1.5, z: gz + 17, r: 15 };
  }

  // ==========================================================================
  // 遠景山脊：地平線外一圈高低起伏的黑色丘陵剪影（深海=海底山脊 / 逆世界=焦黑山群）
  //   半徑 95~125 → 大半沉在霧裡，只剩頂緣輪廓 → 地平線有「遠近」層次
  // ==========================================================================
  buildRidge() {
    let seed = 4242;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const NSEG = 96;                        // 一圈 96 段（剪影要夠密才順）
    const part = { id: "ridge", world: true, base: [], faces: [], pos: null, normals: null,
                   mat: 1,                        // ★岩石紋理（fbm4+ridge3）→ 山有岩理層次而不是死黑剪影
                   fogStart: 55, fogDens: 0.020,  // ★自己的淡霧（環境的 0.05 在 95 單位外會吃掉 94%）
                   color: [10, 6, 9],
                   colorSea: [30, 44, 70],  // 深海：藍灰海底山脊（提亮 → 不再死黑）
                   colorUp: [34, 18, 15] };  // 逆世界：焦黑帶紅的山群
    // 每個角度一「根」山：先用三個不同頻率的正弦疊出山峰高低，再加抖動
    const hAt = a =>
      4 + 10 * Math.max(0, Math.sin(a * 2.7 + 1.1))
        + 6 * Math.max(0, Math.sin(a * 6.1 + 4.0))
        + 3 * Math.sin(a * 13.7) + rnd() * 2.2;
    const gi = (i, ring) => i * 2 + ring;   // 頂點編號：每段 [底, 頂]
    for (let i = 0; i < NSEG; i++) {
      const a = (i / NSEG) * Math.PI * 2;
      const r = 95 + Math.sin(a * 3.3) * 12 + rnd() * 8;   // 半徑也起伏 → 不是正圓牆
      const h = hAt(a);
      const gz = this.floorZ(Math.cos(a) * r, Math.sin(a) * r);
      part.base.push(Math.cos(a) * r, Math.sin(a) * r, gz - 6);        // 底（埋進地平线下）
      part.base.push(Math.cos(a) * r, Math.sin(a) * r, gz - 6 + h);    // 頂（山脊線）
    }
    for (let i = 0; i < NSEG; i++) {
      const j = (i + 1) % NSEG;
      part.faces.push(gi(i, 0), gi(j, 0), gi(j, 1),
                      gi(i, 0), gi(j, 1), gi(i, 1));
    }
    this.finalizePart(part);
  }

  // ==========================================================================
  // 觸手 ×16：取代已刪除的角冠/羽鬚 —— 頭頂環 6 + 面下腕足 6 + 腹部垂鬚 4
  //   拓撲用共用的 tube() 一次建好；「位置」每幀在 update() ③ 從路徑重算
  // ==========================================================================
  buildTentacles() {
    const part = { id: "tentacles", world: false, base: [], faces: [],
                   pos: null, normals: null, wpos: null, wnorm: null,
                   noChit: true, mat: 5, color: [38, 42, 58], surf: 2 };   // human74：暗灰靛藍神經觸手（不吃甲殼/翼染）
    this.tentacleDefs = [];
    let seed = 2026;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const SEGS = 8, SIDES = 6;

    // 一條觸手 = 掛點 + 方向 + 長度 + 粗細 + 晃動頻率 + 下垂量
    const add = (root, dir, len, r0, r1, w, droop) => {
      const dl = Math.hypot(dir[0], dir[1], dir[2]);
      const d = { root, dir: [dir[0] / dl, dir[1] / dl, dir[2] / dl], len, r0, r1,
                  w, droop, ph: rnd() * 6.28,
                  start: part.base.length / 3, segs: SEGS, sides: SIDES };
      // rest 路徑（只用來建管狀拓撲；真實位置每幀由 update 重算）
      const pts = [];
      for (let i = 0; i <= SEGS; i++) {
        const f = i / SEGS;
        pts.push([d.root[0] + d.dir[0] * len * f,
                  d.root[1] + d.dir[1] * len * f,
                  d.root[2] + d.dir[2] * len * f - droop * f * f]);
      }
      this.tube(part, pts, r0, r1, SIDES, 0);
      d.path = new Float32Array(3 * (SEGS + 1));   // 每幀的路徑中心（平陣列不產生垃圾）
      this.tentacleDefs.push(d);
    };

    // ① 頭頂環 6 條：原本長角冠/羽鬚的位置 → 現在是一叢往前上方散開的觸手
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      add([Math.cos(a) * 0.28, 1.44 + rnd() * 0.16, 0.26 + rnd() * 0.10],
          [Math.cos(a) * 0.5, 0.9, 0.42 + rnd() * 0.25],
          1.8 + rnd() * 1.0, 0.15 + rnd() * 0.05, 0.03,
          1.0 + rnd() * 0.7, 0.10);
    }
    // ② 面下（口器側）6 條：往前下張開，像烏賊的腕足
    for (let k = 0; k < 6; k++) {
      const a = ((k + 0.5) / 6) * Math.PI * 2;
      add([Math.cos(a) * 0.34, 1.02 + rnd() * 0.28, -0.20 - rnd() * 0.10],
          [Math.cos(a) * 0.55, 0.8, -0.5],
          2.2 + rnd() * 0.9, 0.16 + rnd() * 0.05, 0.03,
          0.8 + rnd() * 0.6, 0.40);
    }
    // ③ 腹部垂鬚 4 條：往後下拖曳，游動時在身體下方飄（有海床夾制不插沙）
    for (let k = 0; k < 4; k++) {
      const s = k % 2 === 0 ? 1 : -1;
      add([s * (0.45 + rnd() * 0.45), 0.45 - rnd() * 0.9, -0.34],
          [s * 0.28, -0.4, -0.85],
          2.3 + rnd() * 0.8, 0.18, 0.035,
          0.6 + rnd() * 0.5, 0.25);
    }
    this.finalizeBodyPart(part);
    this.tentacles = part;
  }

  // ==========================================================================
  // 背觸手（蝠鱝背脊專屬）：沿背脊長滿一排觸手 ——
  //   平時往後上方長出；捕食時 walker.eatenBy 設 this.tentHunt →
  //   ⑤h 每幀重算路徑：暴射而出 → 纏住獵物打圈 → 跟著拖回嘴邊
  // ==========================================================================
  buildBackTents() {
    const part = { id: "backTents", world: false, base: [], faces: [],
                   pos: null, normals: null, wpos: null, wnorm: null,
                   noChit: true, mat: 5, color: [38, 42, 58], surf: 2 };     // human74：暗灰靛藍（不吃甲殼/翼染）
    this.backTentDefs = [];
    let seed = 517;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const SEGS = 8, SIDES = 8;
    // ★human66：背觸手改貼合「抽象蝠鱝」的背脊 ——
    //   舊版沿用人形軀幹的垂直脊柱（root z=1.38→0.18），在蝠鱝身上會從
    //   頭頂/頸部中央長成一團「粉色冠毛」，也就是使用者看到的「很奇怪的地方」。
    //   蝠鱝的背脊是水平軸：頭後 y≈0.0 → 尾前 y≈-2.85，背表面 z≈0.36→0.31。
    //   7 列 × 左右 2 支 = 14 條，根部略埋進背表面，沿背脊往後/往上扇形展開。
    for (let row = 6; row >= 0; row--) {   // ★反序建：低等級先長尾端（離頭最遠），避免 lv1 從頸部冒出一根
      for (const s of [1, -1]) {
        const y = 0.00 - row * 0.47 + rnd() * 0.05;      // 7 排鋪滿背脊（頭後→尾前）
        const z = 0.365 - Math.max(0, -y) * 0.018 + rnd() * 0.02;  // 貼著背表面、略埋入
        const len = 0.58 + row * 0.10 + rnd() * 0.12;     // 越往尾越長（拖曳感）
        const r0 = 0.108 + rnd() * 0.016;              // 根部加粗 → 一眼看出「背長滿觸手」
        const d = {
          root: [s * (0.10 + rnd() * 0.03), y, z],
          len, r0, r1: 0.012, side: s, ph: rnd() * 6.28, row,
          start: part.base.length / 3, segs: SEGS, sides: SIDES,
        };
        // rest 路徑：往後上方揚起（只用來建管狀拓撲；真實位置每幀由⑤h 重算）
        const pts = [];
        for (let i = 0; i <= SEGS; i++) {
          const f = i / SEGS;
          pts.push([d.root[0] + s * 0.12 * f,
                    d.root[1] - 0.12 * f,
                    d.root[2] + 0.16 * f]);
        }
        this.tube(part, pts, r0, d.r1, SIDES, 0);
        d.path = new Float32Array(3 * (SEGS + 1));       // 每幀的路徑中心（平陣列不產生垃圾）
        this.backTentDefs.push(d);
      }
    }
    this.finalizeBodyPart(part);
    this.backTents = part;
  }

  // ==========================================================================
  // 觸鬚頭髮：頭皮一圈圈長出的觸手「頭髮」——
  //   頭頂冠（噴泉散開）、後腦長瀑、臉側長鎖、額前短劉海（左右分線）
  //   錨點每幀從「頸根 → 頭中心」插值（跟⑤d 臉同一組）→ 跟著頭部縮放/姿態
  //   拓撲照 backTents：tube() 建管狀、path Float32Array 每幀由 ⑤f 重寫
  // ==========================================================================
  buildHairTents() {
    const part = { id: "hairTents", world: false, base: [], faces: [],
                   pos: null, normals: null, wpos: null, wnorm: null,
                   noChit: true, color: [38, 42, 58], surf: 2 };    // human74：暗灰靛藍（不吃甲殼/翼染）
    this.hairDefs = [];
    let seed = 5321;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const SEGS = 8, SIDES = 5;
    // 一圈布丁：theta = 離頭頂的角度；phi = 繞頭角度（0 = 臉正前方、±π = 後腦）
    const ring = (theta, phiFrom, phiTo, count, len, a1) => {
      for (let i = 0; i < count; i++) {
        const k = count === 1 ? 0.5 : i / (count - 1);
        const d = {
          theta: theta + (rnd() - 0.5) * 0.14,
          phi: phiFrom + (phiTo - phiFrom) * k + (rnd() - 0.5) * 0.18,
          len: len * (0.85 + rnd() * 0.30),        // 長短不一 → 自然
          a0: 0.90 + rnd() * 0.30,                 // 離頭皮的起始角（上揚）
          a1,                                      // 末端角（負 = 垂下；越負越垂直）
          r0: 0.050 + rnd() * 0.014,               // 根部粗
          ph: rnd() * 6.28, ph2: rnd() * 6.28,     // 各自的擺動相位
          start: part.base.length / 3, segs: SEGS, sides: SIDES,
        };
        // rest 路徑：只用來建管狀拓撲（真實位置每幀由 ⑤f 重算）
        const ct = Math.cos(d.theta), st = Math.sin(d.theta);
        const cp = Math.cos(d.phi), sp = Math.sin(d.phi);
        const pts = [];
        for (let s = 0; s <= SEGS; s++) {
          const f = s / SEGS;
          pts.push([(cp * st) * 0.42, (sp * st) * 0.42,
                    ct * 0.42 - d.len * f * f]);
        }
        this.tube(part, pts, d.r0, 0.010, SIDES, 0);
        d.path = new Float32Array(3 * (SEGS + 1));   // 每幀的路徑中心（平陣列不產生垃圾）
        this.hairDefs.push(d);
      }
    };
    ring(0.32, -Math.PI, Math.PI, 6, 0.95, -1.05);  // 頭頂冠：一圈向四周噴泉垂落
    ring(0.95, 2.35, 3.95, 6, 1.50, -1.45);         // 後腦：長瀑披到背後
    ring(1.00, 1.05, 1.75, 3, 1.15, -1.40);         // 臉側長鎖（左）
    ring(1.00, -1.75, -1.05, 3, 1.15, -1.40);       // 臉側長鎖（右）
    ring(0.60, 0.32, 1.05, 3, 0.30, -1.50);         // 劉海左（分線在臉中央 → 不蓋眼）
    ring(0.60, -1.05, -0.32, 3, 0.30, -1.50);       // 劉海右
    this.finalizeBodyPart(part);
    this.hairTents = part;
  }

  // ==========================================================================
  // 抽象碎片：7 顆繞著生物鬆散自轉的八面體（抽象度 > 5% 才畫）
  // ==========================================================================
  buildShards() {
    let seed = 4242;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const part = { id: "shards", world: false, base: [], faces: [],
                   pos: null, normals: null, wpos: null, wnorm: null,
                   color: [54, 76, 96], surf: 1 };
    this.shardDefs = [];
    for (let k = 0; k < 7; k++) {
      const size = 0.14 + rnd() * 0.24;
      const start = part.base.length / 3;
      part.base.push(
        size, 0, 0,   -size, 0, 0,   0, size * 1.7, 0,
        0, -size * 1.7, 0,   0, 0, size,   0, 0, -size
      );
      const F = [0, 2, 4, 2, 1, 4, 1, 3, 4, 3, 0, 4,
                 0, 5, 2, 2, 5, 1, 1, 5, 3, 3, 5, 0];
      for (const idx of F) part.faces.push(start + idx);
      this.shardDefs.push({
        start, w: 0.5 + rnd() * 0.7, ph: rnd() * 6.28,
        ox: (rnd() - 0.5) * 3.4, oy: (rnd() - 0.5) * 3.2, oz: (rnd() - 0.5) * 2.6 + 0.6,
        spin: (rnd() - 0.5) * 1.8,
      });
    }
    this.finalizeBodyPart(part);
    this.shards = part;
  }

  // ==========================================================================
  // 動態管子寫入：從 part.pos 的 start（頂點編號）開始覆寫一節節環
  //   數學與 tube()/觸手重建完全一致 → 面（拓撲）建一次、位置每幀重算
  // ==========================================================================
  // flat：跟 tube() 同一套壓扁規則（建拓撲與每幀重寫必須完全一致，否則手掌會跳動）
  writeTubeAt(arr, start, pts, r0, r1, sides, flat) {
    let vi = start * 3;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const pPrev = pts[Math.max(0, i - 1)], pNext = pts[Math.min(pts.length - 1, i + 1)];
      let tx = pNext[0] - pPrev[0], ty = pNext[1] - pPrev[1], tz = pNext[2] - pPrev[2];
      const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      let ux = -ty, uy = tx, uz = 0;                       // 與切線垂直的基底
      let ul = Math.hypot(ux, uy, uz);
      if (ul < 1e-4) { ux = 1; uy = 0; uz = 0; ul = 1; }
      ux /= ul; uy /= ul; uz /= ul;
      const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;
      const f = pts.length > 1 ? i / (pts.length - 1) : 0;
      const r = r0 + (r1 - r0) * f;
      const fl = flat ? flat[i] : 1;                    // 跟 tube() 同一套壓扁
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * Math.PI * 2;
        const c = Math.cos(a) * r, s = Math.sin(a) * r;
        arr[vi++] = p[0] + ux * c + vx * s;
        arr[vi++] = p[1] + (uy * c + vy * s) * fl;
        arr[vi++] = p[2] + uz * c + vz * s;
      }
    }
  }

  // ==========================================================================
  // 異形背棘：沿背脊 7 根骨刺，根部錨定「變形後的軀幹頂點」→ 棘刺貼背長
  //   生長量 = 進食數（meals 0→6）：0 隻 = 小凸起，越吃越長越彎（像異形）
  // ==========================================================================
  buildAlienSpines() {
    const part = { id: "spines", world: false, base: [], faces: [],
                   pos: null, normals: null, wpos: null, wnorm: null,
                   noChit: true, color: [30, 32, 36], surf: 3 };   // human74：炭黑骨棘根（尖端由 shader 漸層骨白）
    const SIDES = 5, RINGS = 4;
    this.spineDefs = [];
    let seed = 808;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // 背脊目標高度（頭後 → 尾前）；錨點 = 軀幹上最接近、且在「背上」的頂點
    const ys = [1.15, 0.78, 0.40, 0.02, -0.38, -0.80, -1.22];
    const tb = this.torso.base;
    for (let k = 0; k < ys.length; k++) {
      let best = -1, bd = 1e9;
      for (let i = 0; i < tb.length; i += 3) {     // 背上 = |x| 小、z 朝上
        if (Math.abs(tb[i]) > 0.32 || tb[i + 2] < 0.15) continue;
        const d = Math.abs(tb[i + 1] - ys[k]);
        if (d < bd) { bd = d; best = i / 3; }
      }
      if (best < 0) continue;
      const root = [tb[best * 3], tb[best * 3 + 1], tb[best * 3 + 2]];
      const len = 1.0 + rnd() * 0.7;             // 靜止長度（生長係數另外乘）
      const r0 = 0.16 + rnd() * 0.09;
      const start = part.base.length / 3;
      // 拓撲：rest 路徑（每幀由 update() 依變形後的背脊重寫）
      const pts = [];
      for (let i = 0; i < RINGS; i++) {
        const f = i / (RINGS - 1);
        pts.push([root[0], root[1] - 0.32 * len * f, root[2] + len * f]);
      }
      this.tube(part, pts, r0, 0.012, SIDES, 0);
      this.spineDefs.push({ v: best, start, len, r0, SIDES, RINGS,
                            ph: rnd() * 6.28 });
    }
    this.finalizeBodyPart(part);
    this.spines = part;
  }

  // ==========================================================================
  // 頭部座標軸（人臉/人手共用）：fwd = 吻端朝向（吃吻端法線）、up = 上下、right = 左右
  //   每幀從「變形後的軀幹」重算 → 五官與手臂永遠貼著身體
  // ==========================================================================
  headAxes() {
    const i3 = this.faceDef.hv * 3;
    const tn = this.torso.normals;
    let fx = tn[i3], fy = tn[i3 + 1], fz = tn[i3 + 2];
    const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
    // up = 世界 z(0,0,1) 投影到「垂直於 fwd」的平面（身體沒有側滾時 ≈ +Z）
    let ux = -fx * fz, uy = -fy * fz, uz = 1 - fz * fz;
    const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
    // right = fwd × up
    const rx = fy * uz - fz * uy, ry = fz * ux - fx * uz, rz = fx * uy - fy * ux;
    return { f: [fx, fy, fz], u: [ux, uy, uz], r: [rx, ry, rz] };
  }

  // ==========================================================================
  // 異形人臉（威可那人形化）：
  //   faceRidge = 眉脊 + 鼻梁（皮膚色 → 吃 uAlien 蒼白化，跟着身體一起着色）
  //   faceHoles = 深色眼窩×2 + 嘴縫（近黑 → 之後用預設着色器單獨畫，永遠是黑洞）
  //   錨點 = 軀幹「吻端」頂點（+Y 最前端）；尺寸隨進食數 k 從吻端長出來
  // ==========================================================================
  buildAlienFace() {
    const tb = this.torso.base;
    // 找吻端中心：|x| 很小、y 最大的軀幹頂點
    let hv = -1, by = -1e9;
    for (let i = 0; i < tb.length; i += 3) {
      if (Math.abs(tb[i]) > 0.30) continue;
      if (tb[i + 1] > by) { by = tb[i + 1]; hv = i / 3; }
    }
    if (hv < 0) return;
    this.faceDef = { hv };                    // headAxes() 會讀這個
    const H = [tb[hv * 3], tb[hv * 3 + 1], tb[hv * 3 + 2]];
    const ax = this.headAxes();
    // P(u, v, n) = 吻端 + 左右*u + 上下*v + 朝前*n（建模時用全尺寸）
    const P = (u, v, n) => [
      H[0] + ax.r[0] * u + ax.u[0] * v + ax.f[0] * n,
      H[1] + ax.r[1] * u + ax.u[1] * v + ax.f[1] * n,
      H[2] + ax.r[2] * u + ax.u[2] * v + ax.f[2] * n,
    ];

    // ---- 眉脊（6 環管）+ 鼻梁（3 環管）：皮膚色、拓撲先建、每幀重寫位置 ----
    const ridge = { id: "faceRidge", world: false, base: [], faces: [],
                    pos: null, normals: null, wpos: null, wnorm: null,
                    color: [178, 156, 148] };        // 蒼白膚色（uAlien 再加深）
    const browStart = 0;
    const browPts = [];
    for (let i = 0; i < 6; i++) {
      const uu = i / 5 - 0.5, q = uu * 2;
      browPts.push(P(uu * 0.60, 0.20 + 0.05 * (1 - q * q), 0.06 - 0.03 * q * q));
    }
    this.tube(ridge, browPts, 0.055, 0.045, 5, 0);        // 眉脊：橫跨額頭、中央略高
    const noseStart = ridge.base.length / 3;
    this.tube(ridge, [P(0, 0.10, 0.03), P(0, 0.01, 0.07), P(0, -0.08, 0.10)],
              0.035, 0.06, 5, 0);                          // 鼻樑：下端 = 鼻頭
    // ---- 唇形：上下兩條細管貼著嘴縫（有嘴唇 → 不再是「一條黑膠帶」貼在臉上）----
    //（半徑小、只微微外凸 0.005 → 是「唇」不是插在臉上的兩根管子）
    const lipStart = ridge.base.length / 3;
    const lipPts = (dv) => { const arr = [];
      for (let i = 0; i < 8; i++) { const uu = i / 7 - 0.5, q = uu * 2;
        arr.push(P(uu * 0.300, -0.195 + 0.020 * q * q + dv, 0.040 - 0.026 * q * q)); }
      return arr; };
    this.tube(ridge, lipPts( 0.020), 0.011, 0.011, 5, 0);   // 上唇（薄）
    this.tube(ridge, lipPts(-0.022), 0.013, 0.013, 5, 0);   // 下唇（略厚）
    this.finalizeBodyPart(ridge);
    this.faceRidge = ridge;

    // ---- 眼窩（橢圓凸面盤：中心 + 8 圈，左右各一）+ 嘴縫（8 段帶狀）----
    const holes = { id: "faceHoles", world: false, base: [], faces: [],
                    pos: null, normals: null, wpos: null, wnorm: null,
                    color: [12, 7, 8] };                  // 近黑（不吃 uAlien，保持黑洞）
    const sockStart = [];
    for (const su of [-0.15, 0.15]) {
      sockStart.push(holes.base.length / 3);
      const c = P(su, 0.06, 0.045);                       // 中心微凸（深色眼球感）
      holes.base.push(c[0], c[1], c[2]);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * 6.28318;
        const q = P(su + Math.cos(a) * 0.105, 0.06 + Math.sin(a) * 0.055, 0.012);
        holes.base.push(q[0], q[1], q[2]);
      }
      const s = sockStart[sockStart.length - 1];
      for (let i = 0; i < 8; i++)
        holes.faces.push(s, s + 1 + i, s + 1 + ((i + 1) % 8));
    }
    const mouthStart = holes.base.length / 3;
    for (let i = 0; i < 8; i++) {
      const uu = i / 7 - 0.5, q = uu * 2;
      const zm = -0.195 + 0.020 * q * q;                  // 略低於鼻頭、嘴角微微上揚（跟動畫一致）
      const nn = 0.035 - 0.030 * q * q;                   // 中央貼臉、兩端收進臉頰
      const top = P(uu * 0.30, zm + 0.015, nn);
      const bot = P(uu * 0.30, zm - 0.015, nn);
      holes.base.push(top[0], top[1], top[2], bot[0], bot[1], bot[2]);
    }
    for (let i = 0; i < 7; i++) {                         // 帶狀四邊形 → 三角形
      const a = mouthStart + i * 2, b = a + 2;
      holes.faces.push(a, a + 1, b + 1, a, b + 1, b);
    }
    // 瞳孔 ×2（中心 + 6 圈近黑小圓盤）：位置每幀由 ⑤d 重算、貼到眼球正前方
    const pupilStart = [];
    for (const su of [-0.145, 0.145]) {
      pupilStart.push(holes.base.length / 3);
      const c = P(su, 0.06, 0.09);                       // 占位座標（動畫每幀覆寫）
      holes.base.push(c[0], c[1], c[2]);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * 6.28318;
        const q = P(su + Math.cos(a) * 0.03, 0.06 + Math.sin(a) * 0.03, 0.09);
        holes.base.push(q[0], q[1], q[2]);
      }
      const s = pupilStart[pupilStart.length - 1];
      for (let i = 0; i < 6; i++)
        holes.faces.push(s, s + 1 + i, s + 1 + ((i + 1) % 6));
    }
    this.finalizeBodyPart(holes);
    this.faceHoles = holes;
    Object.assign(this.faceDef, { browStart, noseStart, lipStart, sockStart, mouthStart, pupilStart });
  }

  // ==========================================================================
  // 異形人手（威可那人形化）：左右各一隻 —— 前臂 + 手掌 + 四指 + 拇指
  //   錨點 = 軀幹「肩點」（身體前段側緣）；整隻手隨進食數 k 長出來
  // ==========================================================================
  buildAlienHands() {
    if (!this.faceDef) return;                  // 人臉沒建成 → 沒有座標軸可用（保險閘）
    const part = { id: "hands", world: false, base: [], faces: [],
                   pos: null, normals: null, wpos: null, wnorm: null,
                   color: [166, 144, 138] };        // 蒼白膚色（uAlien 染成人膚）
    // 爪部件（手指甲＋腳爪共用）：深色角質 → 不吃 uAlien 蒼白化、跟眼窩同一個繪製 pass
    this.claws = { id: "claws", world: false, base: [], faces: [],
                   pos: null, normals: null, wpos: null, wnorm: null,
                   color: [42, 30, 32] };           // 暗褐角質
    const tb = this.torso.base;
    this.handDefs = [];
    for (const side of [1, -1]) {
      // 肩點：y 在身體前段、z 在側面高度、找 |x| ≈ 0.85 的頂點（太外側 = 翼尖）
      let best = -1, bd = 1e9;
      for (let i = 0; i < tb.length; i += 3) {
        const x = tb[i], y = tb[i + 1], z = tb[i + 2];
        if (y < 0.5 || y > 1.4 || z < -0.28 || z > 0.05) continue;
        if ((x > 0 ? 1 : -1) !== side) continue;
        const d = Math.abs(Math.abs(x) - 0.85);
        if (d < bd) { bd = d; best = i / 3; }
      }
      if (best < 0) continue;
      const def = { side, v: best, starts: [], cstarts: [] };
      const S = [tb[best * 3], tb[best * 3 + 1], tb[best * 3 + 2]];
      // 拓撲：與 handPaths() 完全同順序建管子（建模時 k=1 全尺寸）
      const { main, claws } = this.handPaths(def, S, 1, 0);
      for (const spec of main) {
        def.starts.push(part.base.length / 3);
        this.tube(part, spec.pts, spec.r0, spec.r1, spec.sides, 0, spec.flat);
      }
      // 指甲：建進獨立 claws 部件（環數必須跟 handPaths 回傳的爪 spec 完全一致）
      for (const spec of claws) {
        def.cstarts.push(this.claws.base.length / 3);
        this.tube(this.claws, spec.pts, spec.r0, spec.r1, spec.sides, 0, spec.flat);
      }
      this.handDefs.push(def);
    }
    if (!this.handDefs.length) return;
    this.finalizeBodyPart(part);
    this.hands = part;
  }

  // 算一隻手的全部管子路徑：constructor 建拓撲（k=1）、update 每幀重寫（k=進食數）
  // 人形姿勢：肩 → 肘 → 腕自然下垂，走路時前後擺（swing 正 = 往前）
  // ★2026-11-01 參照「人類手部解剖」重做：
  //   · 手掌扁平（厚度/寬度≈0.3，用 flat 陣列壓 y 向），腕端圓接前臂、指節端收扁
  //   · 四指不等長：中指 1.0×掌長最長、食指 0.90、無名 0.95、小指 0.76 最短
  //   · 每指三節指骨（近節44%、中節31%、遠節25%）＋放鬆時朝手掌側彎（12°/22°/8°）
  //   · 指根弧線：中指指節最遠端、小指指節最靠近手腕（長在掌內）
  //   · 拇指＝掌骨＋兩節指骨，從手腕橈側（魚際）斜出，與食指約30°（不再分太開）
  //   · 左右手共用 lat=[side,0,0] 鏡像 → 食指永遠緊鄰拇指（舊版左手手指順序是反的）
  handPaths(d, S, k, swing) {
    const side = d.side;
    const nrm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1;
                       return [a[0] / l, a[1] / l, a[2] / l]; };
    const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
    // 整隻手往肩點縮放（k=0 → 全部收在肩點裡 = 完全看不見）
    const sc = p => [S[0] + (p[0] - S[0]) * k,
                     S[1] + (p[1] - S[1]) * k,
                     S[2] + (p[2] - S[2]) * k];
    // ---- 本機座標軸（手掌朝 +y 前方＝解剖學標準姿勢：拇指在外側）----
    const distal = nrm([0.10 * side, swing * 0.3, -1]);  // 手指延伸方向（往下、走動時微朝前）
    const lat = [side, 0, 0];                             // 拇指側＝外側（遠離身體中線）
    const palmN = [0, 1, 0];                              // 手掌法線（手掌面朝前方）
    const Larm = 1.30;                                    // 肩→腕
    const Lp = 0.30;                                      // 掌長（腕→指節）；掌寬≈0.27＝0.9×掌長
    // 手肘微往後 → 前臂自然朝前彎（放鬆時的攜帶角，不是僵直木棍）
    const elbow = [S[0] + 0.06 * side, S[1] + swing * 0.55 - 0.05, S[2] - Larm * 0.5];
    const wrist = [S[0] + 0.10 * side, S[1] + swing * 1.15, S[2] - Larm];
    // 肩接縫修復：手臂第一環改從「體內」長出來（S0 往內 0.20、往上 0.22 → 整環埋進軀幹），
    // 管子從身體內部鑽出表面 → 肩膀是圓弧接合，看不到平口開環（舊版「沒連結好」的來源）
    const S0 = [S[0] - 0.20 * side, S[1], S[2] + 0.22];
    const knuckleC = add(wrist, mul(distal, Lp));         // 指節線中心（掌長末端）
    const specs = [
      // 前臂：肩端粗→腕端細；y 向壓扁（前臂橫截面是橢圓，寬>厚）
      { key: "fore", pts: [S0, S, elbow, wrist].map(sc),
        r0: 0.21 * k, r1: 0.095 * k, sides: 8,
        flat: [1, 1, 0.90, 0.70] },
      // 手掌前半：腕端圓（半徑略大於前臂末端 → 前臂開口藏得進來）→ 掌中最厚 → 指節線扁
      { key: "palmA",
        pts: [ wrist,
               add(wrist, mul(distal, Lp * 0.55)),
               knuckleC ].map(sc),
        r0: 0.108 * k, r1: 0.135 * k, sides: 8,
        flat: [0.72, 0.52, 0.36] },
      // 手掌後半（指節→收口）：半徑往內收，把掌端開口藏進指根叢裡（開口朝下、被四指遮住）
      { key: "palmB",
        pts: [ knuckleC,
               add(knuckleC, mul(distal, 0.02)) ].map(sc),
        r0: 0.135 * k, r1: 0.105 * k, sides: 8,
        flat: [0.36, 0.30] },
    ];
    // ---- 四指（食→中→無名→小，由拇指側排到小指側）----
    //  x：指根橫向（lat 正＝拇指側）；len：指長×掌長；sp：外展角（正＝朝拇指側張開）
    //  kz：指根遠近（負＝較靠近手腕；小指指節藏在掌內最不突出）
    const DIGITS = [
      { key: "index",  x:  0.088, len: 0.90, sp:  0.13, kz: -0.010, r0: 0.030 },
      { key: "middle", x:  0.030, len: 1.00, sp:  0.03, kz:  0.000, r0: 0.031 },
      { key: "ring",   x: -0.028, len: 0.95, sp: -0.05, kz: -0.006, r0: 0.029 },
      { key: "little", x: -0.085, len: 0.76, sp: -0.14, kz: -0.040, r0: 0.026 },
    ];
    const fingerRaw = [];                          // 未縮放原座標（給指甲算切線用，避免 sc 兩次）
    for (const dg of DIGITS) {
      const L = Lp * dg.len;
      const b0 = add(add(knuckleC, mul(lat, dg.x)), mul(distal, dg.kz));
      // 指向：沿掌向＋外展角（食指朝拇指側微張、小指朝外側張開）
      let dir = nrm(add(mul(distal, Math.cos(dg.sp)), mul(lat, Math.sin(dg.sp))));
      // 三節指骨：近節44%、中節31%、遠節25%；逐節往手掌側彎（放鬆的手）
      const seg = [0.44, 0.31, 0.25];
      const curl = [0.21, 0.38, 0.14];              // 各關節彎曲角≈12°/22°/8°（總42°）
      const pts = [b0];
      let p = b0;
      for (let j = 0; j < 3; j++) {
        dir = nrm(add(mul(dir, Math.cos(curl[j])), mul(palmN, Math.sin(curl[j]))));
        p = add(p, mul(dir, L * seg[j]));
        pts.push(p);
      }
      fingerRaw.push(pts);
      specs.push({ key: dg.key, pts: pts.map(sc),
                   r0: dg.r0 * k, r1: 0.015 * k, sides: 6 });
    }
    // ---- 拇指：掌骨（魚際）＋兩節指骨，從手腕橈側斜出、與食指約 30° ----
    const tLen = [0.135, 0.098, 0.088];             // 掌骨/近節/遠節（總長0.321≈掌長）
    const cmc = add(add(add(wrist, mul(distal, 0.045)), mul(lat, 0.078)), [0, 0.008, 0]);
    // 掌骨方向：往下＋朝外側＋微微朝前（拇指相對手掌外展約30°）
    let tdir = nrm(add(add(mul(distal, 0.85), mul(lat, 0.42)),
                       mul(palmN, 0.30 + swing * 0.15)));
    // 掌骨分兩段走（第二段微朝手掌側）→ 魚際有自然弧度
    const mcp1 = add(cmc, mul(tdir, tLen[0] * 0.55));
    tdir = nrm(add(tdir, mul(palmN, 0.12)));
    const mcp = add(mcp1, mul(tdir, tLen[0] * 0.45));
    //（跟四指一樣過 sc()：不然 k<1 手還沒長滿時，拇指會整根留在原尺寸）
    specs.push({ key: "thumbM", pts: [cmc, mcp1, mcp].map(sc),
                 r0: 0.048 * k, r1: 0.040 * k, sides: 7 });
    // 指骨兩節：近節沿掌骨方向（切線一致 → 與掌骨環完全密合）、遠節朝手掌彎＝輕微對掌
    let tdir2 = tdir;
    const ip = add(mcp, mul(tdir2, tLen[1]));
    tdir2 = nrm(add(mul(tdir2, Math.cos(0.16)), mul(palmN, Math.sin(0.16))));
    const thumbPts = [mcp, ip, add(ip, mul(tdir2, tLen[2]))];
    specs.push({ key: "thumb", pts: thumbPts.map(sc),
                 r0: 0.040 * k, r1: 0.015 * k, sides: 7 });
    // ---- 指甲：每根指尖續接一小段深色角質爪（同曲線延伸、爪尖微微下鉤）----
    const claws = [];
    const addClaw = (last3, sides) => {
      const T = last3[2], Pm = last3[1];                  // 指尖環、前一環（切線用）
      const cd = nrm([T[0] - Pm[0], T[1] - Pm[1], T[2] - Pm[2]]);
      const c1 = add(T, mul(cd, 0.035));
      const c2 = add(add(T, mul(cd, 0.065)), [0, -0.010, -0.012]);   // 爪尖下鉤
      // r0 = 指尖半徑、sides 與該指相同 → 爪環跟指尖環完全密合（開口不外露）
      claws.push({ pts: [T, c1, c2].map(sc), r0: 0.015 * k, r1: 0.002 * k, sides });
    };
    for (let i = 0; i < 4; i++) {
      const f2 = fingerRaw[i];                          // 未縮放原座標（specs 裡已是 sc 過的）
      addClaw([f2[1], f2[2], f2[3]], 6);
    }
    addClaw(thumbPts, 7);                               // 拇指：也是未縮放的原始 pts
    return { main: specs, claws };
  }

  // ==========================================================================
  // 人形頭部（Ⅱ 隻解鎖）：頸（3 環）+ 蛋形頭（7 環）
  //   拓撲先建；⑤f 每幀從「頸根」依 hHd 縮放 → 第 2 隻長出頭
  // ==========================================================================
  buildHumanHead() {
    const part = { id: "head", world: false, base: [], faces: [],
                   pos: null, normals: null, wpos: null, wnorm: null,
                   color: [172, 150, 143] };        // 蒼白膚色（吃 uAlien 蒼白化）
    // 頸：從軀幹頸根（z≈1.25）往上接頭（半徑 0.16~0.18，跟軀幹頸端 0.16×0.13 銜接不露縫）
    this.ringStack(part,
      [[0, 0.05, 1.25], [0, 0.03, 1.55], [0, 0.02, 1.85]],
      [0.16, 0.18, 0.18], 8);
    // 蛋形頭：7 環、半徑 = 0.46*sqrt(1−u²)（u = −1..1，微微前凸）
    const cs = [], rs = [];
    for (let i = 0; i < 7; i++) {
      const u = (i / 6) * 2 - 1;
      cs.push([0, 0.02 + 0.03 * (1 - u * u), 2.24 + u * 0.42]);
      rs.push(0.46 * Math.sqrt(Math.max(0.02, 1 - u * u)));
    }
    this.ringStack(part, cs, rs, 9);
    this.finalizeBodyPart(part);
    this.head = part;
  }

  // ==========================================================================
  // 全新人形躯幹（第 6 隻「蛻皮」）：乾淨橢圓環堆疊拓撲，不帶任何蝠翼頂點
  //   輪廓曲線 = ① 人形變形同一組 W/D；髖段加厚 0.04 藏住大腿頂環；
  //   底部多兩環收口 → 胯下圓潤閉合（舊變形的「尾巴頂點斑塊」問題根除）
  // ==========================================================================
  buildHumanTorso() {
    const part = { id: "humanTorso", world: false, base: [], faces: [],
                   pos: null, normals: null, wpos: null, wnorm: null,
                   color: [172, 150, 143] };         // 蒼白膚（跟頭同色、吃 uAlien）
    const ss = (a, b, v) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
    // 半寬：骨盆 → 髖 → 腰 → 胸 → 肩台 → 斜方肌 → 頸（跟①同一組曲線）
    const Wof = y01 => 0.34 + 0.18 * ss(0.02, 0.24, y01)
                          - 0.11 * ss(0.30, 0.46, y01)
                          + 0.15 * ss(0.50, 0.70, y01)
                          + 0.10 * ss(0.56, 0.74, y01)
                          - 0.50 * ss(0.84, 1.00, y01);
    // 半厚：同①；髖段 +0.04 加厚 → 大腿頂環（半徑0.19@x±0.27）完全埋進骨盆、不再刺出
    const Dof = y01 => 0.20 + 0.07 * ss(0.02, 0.24, y01)
                          - 0.06 * ss(0.30, 0.46, y01)
                          + 0.10 * ss(0.50, 0.72, y01)
                          - 0.18 * ss(0.80, 0.98, y01)
                          + 0.04 * ss(0.02, 0.15, y01);
    // 環清單：16 節主體（z −0.9 → 1.7）＋ 2 環底部收口
    const R = [];
    for (let i = 0; i < 16; i++) {
      const y01 = i / 15;
      R.push([-0.9 + y01 * 2.6, Wof(y01), Dof(y01)]);
    }
    R.push([-0.96, Wof(0) * 0.62, Dof(0) * 0.62]);   // 收口環 1
    R.push([-1.00, Wof(0) * 0.18, Dof(0) * 0.18]);   // 收口環 2（近尖 → 胯底圓潤閉合）
    const SIDES = 14, rings = [];
    // ---- 精緻化：解剖細節位移（鎖骨/胸肌/腹肌溝/肚臍/背脊溝）----
    // 沿表面外法線（近似 xy 方向）微量推出/凹入 → 光影下看得到骨點與肌肉起伏，
    // 不再是光滑的「洗衣板」；⑤g 是等比縮放 → 位移烘在 base 裡會自動跟著縮放
    const g1 = (x, s) => Math.exp(-(x / s) * (x / s));        // 高斯鐘形（中心 0、寬 s）
    const win = (z, a2, b2) => ss(a2 - 0.04, a2 + 0.04, z) * ss(b2 + 0.04, b2 - 0.04, z);
    const detail = (ca, sa, z) => {
      const fr = Math.max(0, sa), bk = Math.max(0, -sa), ax = Math.abs(ca);
      let dOut = 0;
      if (fr > 0) {
        // 鎖骨：胸骨柄(z≈1.17)往兩側微微下斜的橫「S」隆起
        dOut += 0.030 * g1(z - (1.17 - 0.14 * ax), 0.05) * fr
                    * ss(0.06, 0.16, ax) * ss(0.98, 0.80, ax);
        // 胸肌：左右各一塊（中心 ax≈0.42）；中間胸骨一條淺溝分開兩塊
        dOut += 0.026 * g1(z - 0.92, 0.11) * g1(ax - 0.42, 0.24) * fr
              - 0.014 * g1(ca, 0.12) * g1(z - 0.92, 0.14) * fr;
        // 腹肌：三條橫溝（z≈0.42/0.22/0.02）＋中央白線＋肚臍凹
        dOut -= 0.014 * (g1(z - 0.42, 0.030) + g1(z - 0.22, 0.030) + g1(z - 0.02, 0.030))
                    * fr * ss(0.55, 0.35, ax) * win(z, -0.06, 0.50);
        dOut -= 0.010 * g1(ca, 0.07) * fr * win(z, -0.08, 0.55);   // 白線（腹中縱溝）
        dOut -= 0.028 * g1(z + 0.12, 0.05) * g1(ca, 0.14) * fr;    // 肚臍凹
      }
      // 背脊溝：沿脊椎一條淺槽（背影更像人）
      dOut -= 0.018 * g1(ca, 0.11) * bk * win(z, -0.55, 1.05);
      return dOut;
    };
    for (let ri = 0; ri < R.length; ri++) {
      const z = R[ri][0], W = R[ri][1], D = R[ri][2];
      const ring = [];
      for (let k = 0; k < SIDES; k++) {
        const a = (k / SIDES) * 6.28318;
        const ca = Math.cos(a), sa = Math.sin(a);
        const dOut = ri < 16 ? detail(ca, sa, z) : 0;   // 只給主體 16 環加細節（收口環保持乾淨）
        part.base.push(ca * (W + dOut), sa * (D + dOut), z);
        ring.push(part.base.length / 3 - 1);
      }
      rings.push(ring);
    }
    // 側面：相鄰兩環之間一整圈四邊形（繞向跟 ringStack 一致 → 法線朝外）
    for (let i = 0; i < rings.length - 1; i++) {
      const A = rings[i], B = rings[i + 1];
      for (let k = 0; k < SIDES; k++) {
        const k2 = (k + 1) % SIDES;
        part.faces.push(A[k], A[k2], B[k2], A[k], B[k2], B[k]);
      }
    }
    // 頸口三角扇封口（法線朝上；外面被頸管蓋住，只防止看到體內）
    // 注意：主體環是 rings[0..15]（16..17 是底部收口環）→ 頸口要接 rings[15]
    const top = rings[15];
    part.base.push(0, 0, 1.7); const tc = part.base.length / 3 - 1;
    for (let k = 0; k < SIDES; k++) part.faces.push(top[k], top[(k + 1) % SIDES], tc);
    // 胯底三角扇封口（法線朝下）
    const bot = rings[rings.length - 1];
    part.base.push(0, 0, -1.01); const bc = part.base.length / 3 - 1;
    for (let k = 0; k < SIDES; k++) part.faces.push(bot[(k + 1) % SIDES], bot[k], bc);
    this.finalizeBodyPart(part);
    this.humanTorso = part;
  }

  // ==========================================================================
  // 頸部鰓裂：每側 3 道斜裂（深海生物的呼吸痕跡 → 細節感）
  //   建在「頭部建造空間」（頸管 z 1.25~1.85、半徑 0.16~0.18）→ ⑤f 每幀用跟
  //   頭同一條「頸根縮放」曲線重寫 → 跟著頭一起長出來（hHd=0 全收在頸根＝隱形）
  //   近黑角質色 → 不吃 uAlien 蒼白化（跟眼窩/嘴縫同一個繪製 pass）
  // ==========================================================================
  buildGills() {
    const part = { id: "gills", world: false, base: [], faces: [],
                   pos: null, normals: null, wpos: null, wnorm: null,
                   color: [18, 11, 12] };          // 近黑（裂縫＝陰影色）
    // ★ 位置鐵則：z 必須 > 1.65 —— 軀幹「斜方肌」在 z1.28~1.65 是 0.2~0.64 寬的實體，
    //   低於此高度的頸側裂縫會被埋進軀幹 mesh（實測 z1.33/1.46/1.59 全部隱形）；
    //   頭球底在 z≈1.80（該 xy 偏移處）→ 自由頸段只有 1.65~1.78，每側塞 2 道剛好
    for (const s of [1, -1]) {
      for (let i = 0; i < 2; i++) {
        const z = 1.665 + i * 0.075;               // 由下而上 1.665 / 1.740
        const rN = (0.165 + (z - 1.40) * 0.03) * 1.05;  // 頸半徑 ×1.05 → 半嵌表面、微微外凸
        // 從「正側」往臉前方轉 26° → 鬢側無髮遮擋、正面 3/4 角也看得到
        const th = 0.45;
        const cx = Math.cos(th) * rN * s, cy = 0.04 + Math.sin(th) * rN;
        // 裂縫 = 細的兩點管（上端朝前、下端朝後 → 斜裂像魚鰓）
        this.tube(part, [[cx, cy + 0.028, z + 0.022], [cx, cy - 0.028, z - 0.022]],
                  0.015, 0.013, 5, 0);
      }
    }
    this.finalizeBodyPart(part);
    this.gills = part;
  }

  // 垂直堆環（環平面 = XY、軸 = +Z）：建「頸/蛋形頭」這類直立管狀部件的拓撲
  ringStack(part, centers, radii, sides) {
    const rings = [];
    for (let i = 0; i < centers.length; i++) {
      const c = centers[i], r = radii[i];
      const ring = [];
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * 6.28318;
        part.base.push(c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, c[2]);
        ring.push(part.base.length / 3 - 1);
      }
      rings.push(ring);
    }
    for (let i = 0; i < rings.length - 1; i++) {
      const A = rings[i], B = rings[i + 1];
      for (let k = 0; k < sides; k++) {
        const k2 = (k + 1) % sides;
        part.faces.push(A[k], A[k2], B[k2], A[k], B[k2], B[k]);
      }
    }
  }

  // ==========================================================================
  // 人形雙腿（Ⅳ 隻解鎖）：每側 大腿(3 環) + 小腿(3 環) + 腳掌(2 環)
  //   拓撲先建；⑤e 每幀用「步行週期 + 兩段 IK」重寫位置 → 腳掌貼地走路
  // ==========================================================================
  buildHumanLimbs() {
    const part = { id: "legs", world: false, base: [], faces: [],
                   pos: null, normals: null, wpos: null, wnorm: null,
                   color: [166, 144, 138] };        // 蒼白膚色
    this.legDefs = [];
    for (const side of [1, -1]) {
      const def = { side, starts: [] };
      const H = [0.32 * side, 0, -0.7];
      const knee = [H[0], H[1] + 0.25, H[2] - 1.1];
      const ank = [H[0], H[1], H[2] - 2.2];
      const toe = [ank[0], ank[1] + 0.42, ank[2] - 0.02];
      const specs = [
        { pts: [H, [(H[0] + knee[0]) / 2, (H[1] + knee[1]) / 2, (H[2] + knee[2]) / 2],
                knee], r0: 0.30, r1: 0.19, sides: 7 },
        { pts: [knee, [(knee[0] + ank[0]) / 2, (knee[1] + ank[1]) / 2, (knee[2] + ank[2]) / 2],
                ank], r0: 0.18, r1: 0.10, sides: 7 },
        { pts: [ank, toe], r0: 0.13, r1: 0.07, sides: 6 },
      ];
      for (const sp of specs) {
        def.starts.push(part.base.length / 3);
        this.tube(part, sp.pts, sp.r0, sp.r1, sp.sides, 0);
      }
      // ---- 腳趾×3（扇形）＋深色角質爪（爪建進獨立 claws 部件）----
      //（座標公式必須跟 ⑤e 每幀重寫時用的一模一樣，環數也要一致）
      def.tstarts = []; def.cstarts = [];
      for (const s of [-0.30, 0, 0.30]) {
        const td = [Math.sin(s) * 0.9, 0.92 - Math.abs(s) * 0.1, -0.14];
        const tl = Math.hypot(td[0], td[1], td[2]) || 1;
        td[0] /= tl; td[1] /= tl; td[2] /= tl;
        const t1 = [toe[0] + td[0] * 0.11, toe[1] + td[1] * 0.11, toe[2] + td[2] * 0.11];
        const t2 = [toe[0] + td[0] * 0.20, toe[1] + td[1] * 0.20, toe[2] + td[2] * 0.20];
        def.tstarts.push(part.base.length / 3);
        this.tube(part, [toe, t1, t2], 0.052, 0.024, 5, 0);
        if (this.claws) {
          const c1 = [t2[0] + td[0] * 0.04, t2[1] + td[1] * 0.04, t2[2] + td[2] * 0.04];
          const c2 = [t2[0] + td[0] * 0.075, t2[1] + td[1] * 0.075, t2[2] + td[2] * 0.075 - 0.012];
          def.cstarts.push(this.claws.base.length / 3);
          this.tube(this.claws, [t2, c1, c2], 0.021, 0.002, 5, 0);
        }
      }
      this.legDefs.push(def);
    }
    this.finalizeBodyPart(part);
    this.legs = part;
    if (this.claws) { this.finalizeBodyPart(this.claws); }   // 爪：手指甲＋腳爪一起定案
  }

  // ==========================================================================
  // 地表碎石 / 貝殼殘片：兩種環境共用（各 36 顆小變形球散布在地面）
  //   → 海床與紅土都不再「空一大片」，近景地面有細節可看
  // ==========================================================================
  buildPebbles() {
    let seed = 3131;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 36; k++) {
      const ang = rnd() * Math.PI * 2, rad = 4 + rnd() * 40;
      const cx = Math.cos(ang) * rad, cy = Math.sin(ang) * rad;
      const s = 0.28 + rnd() * 0.55;
      const gz = this.floorZ(cx, cy);
      const ph1 = rnd() * 6.28, ph2 = rnd() * 6.28, ph3 = rnd() * 6.28;
      const part = { id: "peb" + k, world: true, base: [], faces: [],
                     pos: null, normals: null,
                     mat: 1,                        // 小礫石 → 岩石紋理
                     color: null,
                     colorSea: [58 + rnd() * 30 | 0, 64 + rnd() * 26 | 0,
                                76 + rnd() * 26 | 0],           // 貝殼灰白
                     colorUp: [80 + rnd() * 20 | 0, 72 + rnd() * 14 | 0,
                               64 + rnd() * 14 | 0] };          // 逆世界：灰褐石（紅土上跳得出來）
      part.color = part.colorUp.slice();
      const NU = 8, NV = 5;
      for (let i = 0; i <= NV; i++) {
        const phi = (i / NV) * Math.PI;
        for (let j = 0; j <= NU; j++) {
          const th = (j / NU) * Math.PI * 2;
          // 兩頻變形 + 頂點微抖 → 磨損碎石，不再是低模寶石面
          const r = 1 + 0.34 * Math.sin(th * 3 + ph1) * Math.sin(phi * 2 + ph2)
                       + 0.15 * Math.sin(th * 7 + phi * 5 + ph3)
                       + 0.05 * (rnd() - 0.5);
          part.base.push(cx + Math.cos(th) * Math.sin(phi) * r * s,
                         cy + Math.sin(th) * Math.sin(phi) * r * s,
                         gz + Math.cos(phi) * r * s * 0.62 + s * 0.18);
        }
      }
      for (let i = 0; i < NV; i++) {
        for (let j = 0; j < NU; j++) {
          const a = i * (NU + 1) + j, b = a + 1, c = a + NU + 2, d = a + NU + 1;
          part.faces.push(a, b, c, a, c, d);
        }
      }
      this.finalizePart(part);
      if (s > 0.6) this.shadows.push({ x: cx, y: cy, r: s * 1.5, a: 75, h: s * 0.6 });
    }
  }

  // ==========================================================================
  // ★human61 地表植被/碎屑：乾草、枯枝、落葉、碎石、海草、貝殼
  //   - 全部 deterministic、合併成少數部件 → draw call 不爆
  //   - 純視覺：不加 obstacle、不影響碰撞/吞食/角色位置
  //   - 逆世界：乾草/枯枝/落葉；深海：海草/貝殼；碎石兩種環境共用
  // ==========================================================================
  buildGroundCover() {
    let seed = 9107;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const mk = (id, env, mat, color) => ({ id, world: true, env, base: [], faces: [],
                                           pos: null, normals: null, mat, color, noWire: true });
    const up = mk("coverGrassUp", "up", 7, [110, 84, 46]);
    const sea = mk("coverGrassSea", "sea", 7, [36, 78, 58]);
    const twigs = mk("coverTwigs", "up", 2, [44, 28, 22]);
    const leavesA = mk("coverLeavesA", "up", 8, [106, 46, 28]);
    const leavesB = mk("coverLeavesB", "up", 8, [122, 82, 38]);
    const shells = mk("coverShells", "sea", 9, [126, 122, 108]);
    // ★human62：植被/枯枝比岩石更乾，降低玻璃釉權重（不再像紅亮塑膠）
    up.glassK = 0.45; sea.glassK = 0.45;
    twigs.glassK = 0.25;
    leavesA.glassK = 0.45; leavesB.glassK = 0.45;
    shells.glassK = 0.65;
    // 碎石：三種色階、兩種環境共用（colorSea/colorUp）
    const gravel = [
      { id: "gravelA", world: true, base: [], faces: [], pos: null, normals: null,
        mat: 1, noWire: true, colorSea: [42, 48, 60], colorUp: [54, 46, 42] },
      { id: "gravelB", world: true, base: [], faces: [], pos: null, normals: null,
        mat: 1, noWire: true, colorSea: [66, 72, 84], colorUp: [82, 72, 60] },
      { id: "gravelC", world: true, base: [], faces: [], pos: null, normals: null,
        mat: 1, noWire: true, colorSea: [92, 94, 98], colorUp: [108, 96, 80] },
    ];
    for (const g of gravel) g.glassK = 0.50;

    // ---- 乾草/海草：叢生（先抽叢中心，再在周圍長 4~7 根）----
    const tuft = (part, cx, cy, count, hMin, hMax, wMin, wMax, lean) => {
      for (let i = 0; i < count; i++) {
        const x = cx + (rnd() - 0.5) * 1.6;
        const y = cy + (rnd() - 0.5) * 1.6;
        const z = this.floorZ(x, y) + 0.02;
        const h = hMin + rnd() * (hMax - hMin);
        const w = wMin + rnd() * (wMax - wMin);
        const yaw = rnd() * Math.PI * 2;
        const lx = Math.cos(yaw + Math.PI * 0.5), ly = Math.sin(yaw + Math.PI * 0.5);
        this.addBlade(part, x, y, z, h, w, yaw,
                      lx * lean * (0.6 + rnd() * 0.8),
                      ly * lean * (0.6 + rnd() * 0.8));
      }
    };
    for (let c = 0; c < 60; c++) {                       // 逆世界：外圈乾草
      const ang = rnd() * Math.PI * 2, rad = 4.5 + rnd() * 43;
      tuft(up, Math.cos(ang) * rad, Math.sin(ang) * rad,
           4 + Math.floor(rnd() * 4), 0.40, 1.40, 0.040, 0.085, 0.55);
    }
    for (let c = 0; c < 30; c++) {                       // 中近景再加一層（鏡頭附近有草可看）
      const ang = rnd() * Math.PI * 2, rad = 3.5 + rnd() * 15;
      tuft(up, Math.cos(ang) * rad, Math.sin(ang) * rad,
           4 + Math.floor(rnd() * 4), 0.35, 1.20, 0.035, 0.080, 0.65);
    }
    for (const tr of this.trees) {                       // 樹根附近更密、更長
      for (let c = 0; c < 3; c++) {
        tuft(up, tr.x + (rnd() - 0.5) * 5.5, tr.y + (rnd() - 0.5) * 5.5,
             3 + Math.floor(rnd() * 4), 0.60, 1.90, 0.045, 0.100, 0.75);
      }
    }
    for (let c = 0; c < 50; c++) {                       // 深海：海草（更高、更寬、偏冷綠）
      const ang = rnd() * Math.PI * 2, rad = 4.5 + rnd() * 43;
      tuft(sea, Math.cos(ang) * rad, Math.sin(ang) * rad,
           4 + Math.floor(rnd() * 4), 0.9, 2.8, 0.070, 0.160, 0.9);
    }
    for (let c = 0; c < 20; c++) {
      const ang = rnd() * Math.PI * 2, rad = 3.5 + rnd() * 15;
      tuft(sea, Math.cos(ang) * rad, Math.sin(ang) * rad,
           4 + Math.floor(rnd() * 4), 0.8, 2.4, 0.060, 0.140, 0.9);
    }

    // ---- 枯枝：3 段折線（用 tube，低面數）----
    for (let k = 0; k < 72; k++) {
      const ang = rnd() * Math.PI * 2, rad = 3.5 + rnd() * 44;
      const x = Math.cos(ang) * rad, y = Math.sin(ang) * rad;
      const z = this.floorZ(x, y) + 0.05;
      const yaw = rnd() * Math.PI * 2;
      const len = 0.6 + rnd() * 2.2;
      const bend = (rnd() - 0.5) * 0.8;
      const pts = [
        [x, y, z],
        [x + Math.cos(yaw) * len * 0.55, y + Math.sin(yaw) * len * 0.55, z + 0.06 + rnd() * 0.12],
        [x + Math.cos(yaw + bend) * len, y + Math.sin(yaw + bend) * len, z + 0.02],
      ];
      this.tube(twigs, pts, 0.035 + rnd() * 0.055, 0.012 + rnd() * 0.02, 4, 0);
    }

    // ---- 落葉：兩色（鏽紅 / 枯黃），樹根附近與隨機地面都有 ----
    const leaf = (part, x, y, s) => {
      const z = this.floorZ(x, y) + 0.015;
      const yaw = rnd() * Math.PI * 2;
      const tilt = (rnd() - 0.5) * 0.18;
      this.addLeaf(part, x, y, z, s, yaw, tilt);
    };
    for (let k = 0; k < 260; k++) {
      const ang = rnd() * Math.PI * 2, rad = 3 + rnd() * 45;
      leaf(rnd() < 0.55 ? leavesA : leavesB,
           Math.cos(ang) * rad, Math.sin(ang) * rad, 0.10 + rnd() * 0.22);
    }
    for (const tr of this.trees) {
      for (let k = 0; k < 16; k++) {
        leaf(rnd() < 0.5 ? leavesA : leavesB,
             tr.x + (rnd() - 0.5) * 7, tr.y + (rnd() - 0.5) * 7,
             0.08 + rnd() * 0.20);
      }
    }

    // ---- 碎石：三色階、由小到大；集中在中近景（遠景交給霧）----
    for (let k = 0; k < 240; k++) {
      const ang = rnd() * Math.PI * 2, rad = 3 + rnd() * 44;
      const x = Math.cos(ang) * rad, y = Math.sin(ang) * rad;
      const s = 0.055 + Math.pow(rnd(), 1.7) * 0.34;
      const part = gravel[(rnd() * 3) | 0];
      this.addStone(part, x, y, this.floorZ(x, y) + s * 0.12, s);
    }

    // ---- 貝殼：深海扇形鈣質殘片 ----
    for (let k = 0; k < 110; k++) {
      const ang = rnd() * Math.PI * 2, rad = 3.5 + rnd() * 42;
      const x = Math.cos(ang) * rad, y = Math.sin(ang) * rad;
      this.addShell(shells, x, y, this.floorZ(x, y) + 0.02,
                    0.12 + rnd() * 0.34, rnd() * Math.PI * 2);
    }

    for (const part of [up, sea, twigs, leavesA, leavesB, shells, ...gravel]) this.finalizePart(part);
    // 不 push obstacle：這些只是視覺裝飾，不影響移動/吞食/角色位置
  }

  // 一片草葉：3 段、2 個四邊形；根部寬、梢部收尖
  addBlade(part, x, y, z, h, w, yaw, leanX, leanY) {
    const wx = Math.cos(yaw), wy = Math.sin(yaw);
    const base = part.base.length / 3;
    const levels = [0, 0.55, 1];
    for (let i = 0; i < 3; i++) {
      const t = levels[i];
      const cx = x + leanX * t * t, cy = y + leanY * t * t, cz = z + h * t;
      const ww = w * (1 - t * 0.92);
      part.base.push(cx - wx * ww, cy - wy * ww, cz,
                     cx + wx * ww, cy + wy * ww, cz);
    }
    for (let i = 0; i < 2; i++) {
      const a = base + i * 2, b = a + 1, c = a + 3, d = a + 2;
      part.faces.push(a, b, c, a, c, d);
    }
  }

  // 一片落葉：菱形（4 頂點、2 三角），尖端微微翹起
  addLeaf(part, x, y, z, s, yaw, tilt) {
    const wx = Math.cos(yaw), wy = Math.sin(yaw);
    const lx = -wy, ly = wx;
    const base = part.base.length / 3;
    part.base.push(
      x - lx * s * 0.55, y - ly * s * 0.55, z + 0.01,
      x + wx * s * 0.34, y + wy * s * 0.34, z,
      x + lx * s * 0.95, y + ly * s * 0.95, z + tilt * s,
      x - wx * s * 0.34, y - wy * s * 0.34, z
    );
    part.faces.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  // 小碎石：低面數變形球（5×3 段），底部半埋；相位由座標決定 → deterministic
  addStone(part, x, y, z, s) {
    const NU = 5, NV = 3;
    const base = part.base.length / 3;
    const ph1 = Math.sin(x * 12.9898 + y * 78.233) * 6.28;
    const ph2 = Math.sin(x * 39.346 + y * 11.135) * 6.28;
    for (let i = 0; i <= NV; i++) {
      const phi = (i / NV) * Math.PI;
      for (let j = 0; j <= NU; j++) {
        const th = (j / NU) * Math.PI * 2;
        const r = 1 + 0.28 * Math.sin(th * 3 + ph1) * Math.sin(phi * 2 + ph2);
        part.base.push(x + Math.cos(th) * Math.sin(phi) * r * s,
                       y + Math.sin(th) * Math.sin(phi) * r * s,
                       z + Math.cos(phi) * r * s * 0.62);
      }
    }
    for (let i = 0; i < NV; i++) {
      for (let j = 0; j < NU; j++) {
        const a = base + i * (NU + 1) + j, b = a + 1, c = a + NU + 2, d = a + NU + 1;
        part.faces.push(a, b, c, a, c, d);
      }
    }
  }

  // 貝殼：扇形（中心微拱、外圈貼地），6 個三角面
  addShell(part, x, y, z, s, yaw) {
    const base = part.base.length / 3;
    part.base.push(x, y, z + s * 0.18);          // 殼頂（微拱）
    const N = 6;
    for (let i = 0; i <= N; i++) {
      const a = yaw + (i / N) * Math.PI;          // 半圓扇
      const rr = s * (0.85 + 0.15 * Math.sin(i * 2.3 + yaw));
      part.base.push(x + Math.cos(a) * rr, y + Math.sin(a) * rr, z + 0.01);
    }
    for (let i = 0; i < N; i++) part.faces.push(base, base + 1 + i, base + 2 + i);
  }

  // ==========================================================================
  // 獵物骨骸：3 處吃剩的殘骸（肋骨拱 + 脊椎條）→ 生存痕跡、環境更寫實
  // ==========================================================================
  buildBones() {
    let seed = 6262;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const part = { id: "bones", world: true, base: [], faces: [],
                   pos: null, normals: null, mat: 10, glassK: 0.30,
                   color: null,
                   colorSea: [150, 148, 136],     // 深海：鯨落骨（蒼白）
                   colorUp: [176, 164, 142] };    // 逆世界：曬白殘骨
    part.color = part.colorUp.slice();
    for (let k = 0; k < 3; k++) {
      const ang = rnd() * Math.PI * 2, rad = 9 + rnd() * 26;
      const cx = Math.cos(ang) * rad, cy = Math.sin(ang) * rad;
      const dirA = rnd() * Math.PI * 2;           // 骨堆走向
      const dx = Math.cos(dirA), dy = Math.sin(dirA);
      // 脊椎條：貼地一長條
      const sp = [];
      for (let i = 0; i <= 6; i++) {
        const x = cx + dx * (i - 3) * 0.9, y = cy + dy * (i - 3) * 0.9;
        sp.push([x, y, this.floorZ(x, y) + 0.16]);
      }
      this.tube(part, sp, 0.17, 0.13, 5, 0.45);
      // 肋骨：5 支半圓拱（一端插地、拱起、另一端插地）
      for (let b = 0; b < 5; b++) {
        const off = (b - 2) * 0.62;
        const rr = 1.0 + rnd() * 0.7;
        const pts = [];
        for (let i = 0; i <= 6; i++) {
          const a = (i / 6) * Math.PI;            // 0 → π 半圓
          const x = cx + dx * off + (-dy) * Math.cos(a) * rr;
          const y = cy + dy * off + (dx) * Math.cos(a) * rr;
          pts.push([x, y, this.floorZ(x, y) + Math.sin(a) * rr * 0.95]);
        }
        this.tube(part, pts, 0.10, 0.07, 5, 0);
      }
    }
    this.finalizePart(part);
  }

  // ==========================================================================
  // 環境切換：深海 ↔ 逆世界（配色 + 只畫此環境的物件/線框）
  // ==========================================================================
  setEnv(name) {
    this.env = name === "sea" ? "sea" : "up";
    const up = this.env === "up";
    // 可見的環境物件：只畫「無 env」或「目前 env」的部件
    //   ★human61：支援 sea-only 的海草/貝殼（舊版只排除 env:"up"，up 模式會把 sea-only 也畫出來）
    this.worldVis = this.worldParts.filter(pt => !pt.env || pt.env === this.env);
    // 配色（海床/礁岩依環境換色）
    for (const pt of this.worldParts) {
      if (pt.colorSea) pt.color = up && pt.colorUp ? pt.colorUp : pt.colorSea;
    }
    // 線框可見集（扁平三元組）
    this.edgesWorldVis = [];
    const e = this.edgesWorld;
    for (let i = 0; i < e.length; i += 3) {
      if (e[i].env && e[i].env !== this.env) continue;
      this.edgesWorldVis.push(e[i], e[i + 1], e[i + 2]);
    }
  }

  // ==========================================================================
  // human75：共鳴波（點擊利維坦／Q）——短促柔和的頭→尾組織波，不動玩法數值；
  //   hue = -3 且 soft=true，讓 render 用中性冷光/暖光取代器官色與完全體白波。
  // ==========================================================================
  resonancePulse(envName) {
    this.assim = { t: 0, dur: 1.7, hue: -3, soft: true };
    this.assimSoftColor = (envName || this.env) === "sea" ? [148, 224, 255] : [255, 196, 150];
  }

  // ==========================================================================
  // human75：聲納信標（點擊地面／水面）——引導漫遊方向與深度，12 秒未到自動失效
  //   實際轉向與下潛寫在 roam() 的 ②a 與 ⑤；狩獵優先時信標自動讓位。
  // ==========================================================================
  setLure(x, y, z, seconds = 12, depthZ = null) {
    // depthZ：水中點擊時直接指定巡航深度；省略（地面信標）則在 roam 取 z+4 的懸浮高度
    this.lure = {
      x, y, z,
      depthZ: Number.isFinite(depthZ) ? depthZ : null,
      until: this.wt + Math.max(2, seconds),
    };
    return this.lure;
  }

  // ==========================================================================
  // 捕食（F 鍵 / ?hunt=1）：鎖定「最近的活地行獸」追擊；roam() 內的②c 接管導航
  //   walkers = 地行獸陣列（也可傳單隻，內部統一成陣列）
  // ==========================================================================
  startHunt(walkers, opts = {}) {
    const list = Array.isArray(walkers) ? walkers : (walkers ? [walkers] : []);
    if (this.env !== "up" || !list.length) return false;          // 深海/沒有獵物
    if (this.hunt.active || this.hunt.cd > 0) return false;       // 進行中/冷卻中
    this.lure = null;                                             // 狩獵優先於信標引導
    // 挑「沒被吃掉、也沒正在被吞」的獵物；手動 F = 最近一隻，
    // 自動演化（opts.auto）可指定目標或指定顏色（挑該色最近的一隻）。
    const alive = w => w && !w.eaten && !w.swallow;
    let best = null, bd = 1e9;
    if (opts.target && list.includes(opts.target) && alive(opts.target)) best = opts.target;
    else {
      for (const w of list) {
        if (!alive(w)) continue;
        if (opts.hue !== undefined && w.hue !== opts.hue) continue;
        const d = Math.hypot(w.x - this.pose.x, w.y - this.pose.y);
        if (d < bd) { bd = d; best = w; }
      }
    }
    if (!best) return false;
    this.hunt.active = true;
    this.hunt.t = 0;
    this.hunt.walker = best;
    this.hunt.auto = !!opts.auto;
    this.hunt.targetHue = best.hue | 0;
    this.hunt.log = -1;
    if (opts.auto) {
      const def = MUT_DEFS[best.hue] || { name: "未知器官", code: "UNKNOWN" };
      const lv = this.muts[best.hue] || 0;
      huntMsg(`自主同化 · 鎖定 ${def.name} ${mutRoman(lv + 1)}`);
      if (window.SFX) SFX.roar({ dur: 0.8, f0: 132, f1: 62, amp: 0.24 });
    } else {
      huntMsg("捕食開始 · 追擊地行獸");
      if (window.SFX) SFX.roar({ dur: 1.0, f0: 170, f1: 60, amp: 0.5 });   // 發現獵物的嘶吼
    }
    return true;
  }

  // human71：被同化的性狀 → 觸發一道沿身體掃過的組織改寫波（頭→尾）
  onAssimilate(hue) {
    this.assim = { t: 0, dur: 2.6, hue: hue == null ? -1 : (hue | 0) };
  }

  // human71：六器官全 Lv5 → 完全體白波 + 一次性公告（不再重複洗版）
  onCompleteForm() {
    this.assim = { t: 0, dur: 3.8, hue: -1 };
    if (typeof huntMsg === "function") huntMsg("完全體 · 六種器官成熟");
    if (window.SFX) SFX.roar({ dur: 1.4, f0: 88, f1: 36, amp: 0.46 });
  }

  // 捕食爆點：一團暗色墨霧 + 少數蒼白餘燼（billboard 微粒；dt 在 roam() 裡推進）
  spawnBurst(x, y, z) {
    this.burst = [];
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * 6.283, sp = 1.6 + Math.random() * 3.2;
      this.burst.push({
        x, y, z,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        vz: 0.6 + Math.random() * 1.6, life: 1,
        cool: (i % 6) === 0,             // human71：少數蒼白餘燼，其餘是暗色墨霧
      });
    }
  }

  updateBurst(dt) {
    if (!this.burst || !this.burst.length) return;
    for (const b of this.burst) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.z += b.vz * dt; b.vz -= 3.5 * dt;                // 拋物線落下
      b.vx *= (1 - dt * 0.8); b.vy *= (1 - dt * 0.8);    // 空氣阻力
      b.life -= dt * 0.75;
    }
    this.burst = this.burst.filter(b => b.life > 0);
  }

  drawBurst(p) {
    const cam = this.camEye;
    const g = p.drawingContext;
    if (g && g.depthMask) g.depthMask(false);          // 透明特效不寫 depth
    p.blendMode(p.BLEND);
    p.noStroke();
    // human71：柔邊圓盤粒子（取代舊版硬角方塊）——暗墨霧在後、少數蒼白餘燼在後段
    const disc = (b, R, r, gr, bl, a) => {
      let fx = cam[0] - b.x, fy = cam[1] - b.y, fz = cam[2] - b.z;
      const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
      let rx = fy, ry = -fx;
      const rl = Math.hypot(rx, ry) || 1; rx /= rl; ry /= rl;
      const ux = ry * fz, uy = -rx * fz, uz = rx * fy - ry * fx;
      p.beginShape(p.TRIANGLE_FAN);
      p.fill(r, gr, bl, a);
      p.vertex(b.x, b.y, b.z);
      const N = 10;
      for (let s = 1; s <= N; s++) {
        const ang = (s / N) * Math.PI * 2, dx = Math.cos(ang) * R, dy = Math.sin(ang) * R;
        p.fill(r, gr, bl, 0);
        p.vertex(b.x + rx * dx + ux * dy, b.y + ry * dx + uy * dy, b.z + uz * dy);
      }
      p.endShape(p.CLOSE);
    };
    for (const b of this.burst) {
      const life = Math.max(0, Math.min(1, b.life));
      if (b.cool) {
        disc(b, 0.045 + 0.025 * life, 208, 204, 188, 74 * life * life);          // 蒼白餘燼：小、淡、很快熄
      } else {
        const f = 1 - life;
        disc(b, 0.07 + 0.11 * f + 0.05 * life, 34 + 18 * f, 16 + 9 * f, 20 + 9 * f, 86 * life);  // 暗紅墨霧
      }
    }
    p.blendMode(p.BLEND);
    if (g && g.depthMask) g.depthMask(true);
  }

  // ==========================================================================
  // ★human71 器官尖端微光：脊刺餘燼 / 翼梢冷光 / 觸手尖神經光
  //   全部收成小半徑、低 alpha、低白熱（core≈0.15）→ 像生物發光器官，而不是霓虹燈。
  // ==========================================================================
  drawFeatGlow(p, t) {
    const lv0 = this.orgVis[0] || 0, lv1 = this.orgVis[1] || 0, lv4 = this.orgVis[4] || 0;
    if (!lv0 && !lv1 && !lv4) return;
    const am = this.assim;
    const aOn = !!(am && am.t < am.dur && am.hue >= 0);
    const aRem = aOn ? Math.pow(1 - am.t / am.dur, 1.35) : 0;
    const boost = i => (aOn && am.hue === i ? aRem : 0);   // human71：同化當下對應器官的神經叢閃亮
    const gctx = p.drawingContext;
    if (gctx && gctx.depthMask) gctx.depthMask(false);   // ★human61：發光特效不寫 depth
    const cam = this.camEye;
    // ★human56：柔邊光點（billboard 圓盤：中心亮 → 邊 0，walker 眼同款 TRIANGLE_FAN 柔光法）
    //   舊版 quad 方塊有硬稜角＝看起來像貼紙；圓盤雙層暈才像「燒著的光」
    const disc = (x, y, z, R, r, g, b, a) => {
      let fx = cam[0] - x, fy = cam[1] - y, fz = cam[2] - z;
      const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
      let rx = fy, ry = -fx;                            // dir × 世界up → 水平右向量
      const rl = Math.hypot(rx, ry) || 1; rx /= rl; ry /= rl;
      const ux = ry * fz, uy = -rx * fz, uz = rx * fy - ry * fx;
      p.beginShape(p.TRIANGLE_FAN);
      p.fill(r, g, b, a);                               // 中心
      p.vertex(x, y, z);
      const N = 14;
      for (let s = 1; s <= N; s++) {
        const ang = (s / N) * Math.PI * 2;
        const dx = Math.cos(ang) * R, dy = Math.sin(ang) * R;
        p.fill(r, g, b, 0);                             // 邊 alpha 0 → 無稜角柔邊
        p.vertex(x + rx * dx + ux * dy, y + ry * dx + uy * dy, z + uz * dy);
      }
      p.endShape(p.CLOSE);
    };
    // 兩層暈：外圈大而淡（暈開的光暈）＋內核小而提亮白熱（光點的「心」）
    // ★human59：core 參數可調「白熱程度」（紫觸手尖用 0.4 → 保持紫粉而不是疊成白爆）
    const glow = (x, y, z, R, r, g, b, a, core = 1) => {
      disc(x, y, z, R * 2.1, r, g, b, a * 0.5);
      disc(x, y, z, R, Math.min(255, r + 90 * core), Math.min(255, g + 70 * core),
           Math.min(255, b + 60 * core), a);
    };
    p.blendMode(p.ADD);
    p.noStroke();
    const pulse = (ph) => 0.72 + 0.28 * Math.sin(t * 5.0 + ph);
    // 脊刺：每根骨棘尖端一點暗琥珀餘燼（不是紅熱火星）；同化當下轉蒼白骨火
    if (lv0 > 0 && this.spines && this.spineDefs && this.spines.wpos) {
      const g = Math.min(1, 0.30 + 0.18 * lv0);        // human71：與⑤b 同向收斂
      const b0 = boost(0), w = this.spines.wpos;
      for (let i = 0; i < this.spineDefs.length; i++) {
        const d = this.spineDefs[i];
        const base = (d.start + (d.RINGS - 1) * d.SIDES) * 3;
        let x = 0, y = 0, z = 0;
        for (let k = 0; k < d.SIDES; k++) {
          x += w[base + k * 3]; y += w[base + k * 3 + 1]; z += w[base + k * 3 + 2];
        }
        const pu = pulse(i) * (1 + 0.22 * b0);
        glow(x / d.SIDES, y / d.SIDES, z / d.SIDES, (0.075 + 0.13 * g) * pu * (1 + 0.24 * b0),
             214 + 14 * b0, 108 + 52 * g + 56 * b0, 76 + 54 * b0,
             Math.min(180, (44 + 40 * g) * pu * (1 + 0.70 * b0)), 0.18 + 0.12 * b0);
      }
    }
    // 翼膜：翼梢一小點冷青藍微光（跟翼梢移動、與扇拍同相）；同化時翼膜神經發亮
    if (lv1 > 0 && this.torso && this.torso.wpos) {
      const bk = Math.min(1, 0.35 + 0.25 * lv1);       // ★與① 主公式同步（human56 起步曲線）
      const b1 = boost(1);
      if (this._wingTipV == null) {                    // 懶算：軀幹 |x| 最大/最小頂點 = 左右翼梢
        const tb = this.torso.base; let mx = -1, mn = -1, ax = 0, bn = 0;
        for (let i = 0; i < tb.length; i += 3) {
          if (tb[i] > ax) { ax = tb[i]; mx = i / 3; }
          if (-tb[i] > bn) { bn = -tb[i]; mn = i / 3; }
        }
        this._wingTipV = [mx, mn];
      }
      const w = this.torso.wpos;
      const fl2 = (0.7 + 0.3 * Math.sin(t * 2.6)) * (1 + 0.30 * b1);   // 跟扇拍同相
      for (const vi of this._wingTipV) {
        if (vi < 0) continue;
        glow(w[vi * 3], w[vi * 3 + 1], w[vi * 3 + 2], (0.10 + 0.18 * bk) * fl2 * (1 + 0.35 * b1),
             76 + 44 * b1, 142 + 34 * bk + 20 * b1, 188 - 22 * b1,
             Math.min(170, (28 + 42 * bk) * fl2 * (1 + 0.80 * b1)), 0.14 + 0.10 * b1);
      }
    }
    // 觸手：每條顯形觸手尖端一點暗紫神經光；同化時神經叢沿背脊逐條閃過
    if (lv4 > 0 && this.backTents && this.backTentDefs && this.backTents.wpos) {
      const pk = Math.min(1, 0.30 + 0.16 * lv4);       // human71：與⑤h 同向收斂
      const shown = Math.min(this.backTentDefs.length, 4 + (this.muts[4] | 0) * 2);
      const b4 = boost(4), w = this.backTents.wpos;
      for (let i = 0; i < shown; i++) {
        const d = this.backTentDefs[i];
        const base = (d.start + d.segs * d.sides) * 3;
        let x = 0, y = 0, z = 0;
        for (let k = 0; k < d.sides; k++) {
          x += w[base + k * 3]; y += w[base + k * 3 + 1]; z += w[base + k * 3 + 2];
        }
        const seq = b4 * (0.55 + 0.45 * Math.max(0, Math.sin(t * 9.0 - i * 0.65)));   // 逐條傳導
        const pu = pulse(i + 7) * (1 + 0.30 * seq);
        glow(x / d.sides, y / d.sides, z / d.sides, (0.06 + 0.075 * pk) * pu * (1 + 0.35 * seq),
             126 + 30 * seq, 92 + 22 * pk + 26 * seq, 170 + 16 * seq,
             Math.min(170, (26 + 24 * pk) * pu * (1 + 0.95 * seq)), 0.12 + 0.12 * seq);
      }
    }
    p.blendMode(p.BLEND);
    if (gctx && gctx.depthMask) gctx.depthMask(true);
  }

  // ==========================================================================
  // human71 代謝：低速暗琥珀火星／貼地熱流殘影（不再全圈黃色閃電）
  //   速度倍率仍是本體效果；視覺只負責讓「代謝超頻」讀得出來，不搶畫面。
  // ==========================================================================
  drawFury(p, t) {
    const lv3 = this.orgVis[3] || 0;
    if (lv3 < 1) return;
    const am = this.assim;
    const b3 = (am && am.t < am.dur && am.hue === 3) ? Math.pow(1 - am.t / am.dur, 1.3) : 0;
    const gctx = p.drawingContext;
    if (gctx && gctx.depthMask) gctx.depthMask(false);   // 電弧不寫 depth
    const k = Math.min(1, 0.22 + 0.14 * lv3);
    const P = this.pose;
    const seed = Math.floor(t * 7);                    // 慢速閃動（不再 18fps 一直劈）
    const rnd = (i) => { const x = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453; return x - Math.floor(x); };
    p.blendMode(p.ADD);
    p.noFill();
    // (a) 少量短弧：貼近背部/體側，暗琥珀色、低 alpha（像體熱放電）；同化時代謝熱流暴增
    const arcs = 1 + Math.round(k * 2) + Math.min(2, Math.round(b3 * 2));
    p.strokeWeight(this.camDist * 0.006);
    p.beginShape(p.LINES);
    for (let a = 0; a < arcs; a++) {
      const r0a = 1.5 + rnd(a * 3 + 1) * 1.2;
      const a0 = rnd(a * 3 + 2) * 6.283;
      const sweep = 0.7 + rnd(a * 3 + 3) * 1.0;
      const zc = P.z + 0.35 + rnd(a * 5 + 4) * 1.0;
      p.stroke(206 + 16 * b3, 150 + 22 * b3, 82 + 18 * b3,
               Math.min(225, (42 + 44 * k) * (0.55 + 0.45 * rnd(a * 7 + seed % 5)) * (1 + 0.95 * b3)));
      const steps = 5, vx = [], vy = [], vz = [];
      for (let s = 0; s <= steps; s++) {
        const f = s / steps, ang = a0 + sweep * f;
        const rr = r0a + (rnd(a * 31 + s * 3 + seed % 7) - 0.5) * 0.35;
        vx.push(P.x + Math.cos(ang) * rr); vy.push(P.y + Math.sin(ang) * rr);
        vz.push(zc + (rnd(a * 17 + s + seed % 3) - 0.5) * 0.4);
      }
      for (let s = 0; s < steps; s++) {
        p.vertex(vx[s], vy[s], vz[s]);
        p.vertex(vx[s + 1], vy[s + 1], vz[s + 1]);
      }
    }
    p.endShape();
    // (b) 貼地熱流殘影：短而暗的琥珀擦痕（只在身後，不形成長條霓虹）
    const hd = P.heading;
    const f2x = -Math.sin(hd), f2y = Math.cos(hd);
    const pxx = Math.cos(hd), pyy = Math.sin(hd);
    const streaks = 4 + Math.round(k * 5) + Math.min(3, Math.round(b3 * 3));
    p.strokeWeight(this.camDist * 0.006);
    for (let i = 0; i < streaks; i++) {
      const off = (rnd(i * 11 + 5) - 0.5) * 2.6;
      const back = 0.8 + rnd(i * 13 + 6) * 1.4;
      const len = (1.2 + rnd(i * 17 + 7) * 1.6) * (0.6 + k) * (1 + 0.35 * b3);
      const sx = P.x + pxx * off - f2x * back, sy = P.y + pyy * off - f2y * back;
      const fz = this.floorZ(sx, sy) + 0.09 + rnd(i * 19 + 8) * 0.25;
      p.stroke(208 + 16 * b3, 156 + 18 * b3, 90 + 18 * b3,
               Math.min(220, (26 + 44 * k) * (0.45 + 0.55 * rnd(i * 23 + seed % 6)) * (1 + 1.1 * b3)));
      p.line(sx, sy, fz, sx - f2x * len, sy - f2y * len, fz);
    }
    // (c) 體側熱槽：沿軀幹兩側排列的短裂隙（Lv1 兩道、Lv5 四道；同化時亮起）
    const ventN = 2 + Math.round(k * 2);
    const ventLen = 0.16 + 0.10 * k;
    p.strokeWeight(this.camDist * 0.0046);
    p.stroke(220, 160, 90, Math.min(215, 34 + 44 * k + 125 * b3));
    p.beginShape(p.LINES);
    for (const side of [1, -1]) {
      for (let v = 0; v < ventN; v++) {
        const along = -0.62 + v * (1.28 / Math.max(1, ventN - 1));
        const lat = 0.50 * side;
        const hx = P.x + pxx * lat + f2x * along;
        const hy = P.y + pyy * lat + f2y * along;
        const hz = P.z + 0.14 + 0.10 * (v % 2) - 0.10 * Math.max(0, along);
        p.vertex(hx - f2x * ventLen, hy - f2y * ventLen, hz);
        p.vertex(hx + f2x * ventLen, hy + f2y * ventLen, hz);
      }
    }
    p.endShape();
    p.blendMode(p.BLEND);
    p.noStroke();
    if (gctx && gctx.depthMask) gctx.depthMask(true);
  }

  // ==========================================================================
  // human71 聲納：腳下低調擴散環（2 道、細線）＋窄幅掃描錐。
  //   高 Lv 是更廣的感知半徑與更清楚的光束，而不是把畫面打亮成霓虹雷達。
  // ==========================================================================
  drawSenseFx(p, t) {
    const lv5 = this.orgVis[5] || 0;
    if (lv5 < 1) return;
    const am = this.assim;
    const b5 = (am && am.t < am.dur && am.hue === 5) ? Math.pow(1 - am.t / am.dur, 1.3) : 0;
    const gctx = p.drawingContext;
    if (gctx && gctx.depthMask) gctx.depthMask(false);
    const k = Math.min(1, 0.25 + 0.15 * lv5);
    const P = this.pose;
    p.blendMode(p.ADD);
    p.noFill();
    // (a) 聲納環：2–3 道相位錯開的細環，緩慢往外擴散
    const fz = this.floorZ(P.x, P.y) + 0.13;
    p.strokeWeight(this.camDist * 0.005);
    const wdt = 0.10 + 0.07 * k;
    const ringN = 2 + (lv5 >= 4 ? 1 : 0);
    for (let i = 0; i < ringN; i++) {
      const ph = (t * 0.42 + i / ringN) % 1;
      const rr = 0.9 + ph * 9.2;
      const aa = (1 - ph) * (1 - ph) * 96 * k * (1 + 0.95 * b5);
      if (aa < 4) continue;
      p.stroke(126 + 24 * b5, 204 + 12 * b5, 208, Math.min(220, aa));
      p.beginShape(p.TRIANGLE_STRIP);
      const N = 40;
      for (let s = 0; s <= N; s++) {
        const ang = (s / N) * Math.PI * 2;
        const cx2 = Math.cos(ang), cy2 = Math.sin(ang);
        p.vertex(P.x + cx2 * (rr - wdt), P.y + cy2 * (rr - wdt), fz);
        p.vertex(P.x + cx2 * rr, P.y + cy2 * rr, fz);
      }
      p.endShape();
    }
    // (a2) 聲納刻度盤：腳下 32 道細刻痕緩慢旋轉（標本式感測環；不刺眼）
    const senseK = Math.min(1, 0.26 + 0.15 * lv5);
    const fz2 = fz + 0.012;
    const rDial = 1.62 + 0.48 * senseK;
    const rotD = t * 0.16;
    p.strokeWeight(this.camDist * 0.0038);
    p.stroke(132 + 20 * b5, 202 + 12 * b5, 206, Math.min(190, (30 + 36 * k) * (1 + 1.3 * b5)));
    p.beginShape(p.LINES);
    for (let i = 0; i < 32; i++) {
      const major = (i % 4) === 0;
      const ang = rotD + (i / 32) * Math.PI * 2;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const r0 = rDial + (major ? 0.05 : 0.11);
      const r1 = rDial + (major ? 0.36 : 0.22);
      p.vertex(P.x + ca * r0, P.y + sa * r0, fz2);
      p.vertex(P.x + ca * r1, P.y + sa * r1, fz2);
    }
    p.endShape();
    // (b) 雙眼掃描錐：窄幅、低 alpha；狩獵/自主同化時略亮
    if (this.faceDef && this.torso && this.torso.wpos) {
      const hv = this.faceDef.hv;
      const w = this.torso.wpos;
      const hx = w[hv * 3], hy = w[hv * 3 + 1], hz = w[hv * 3 + 2];
      const f2x = -Math.sin(P.heading), f2y = Math.cos(P.heading);
      const pxx = Math.cos(P.heading), pyy = Math.sin(P.heading);
      const alert = (this.hunt.active || (this.autoEvo && this.autoEvo.enabled)) ? 1.5 : 0.8;
      p.fill(118, 190, 196, Math.min(110, 30 * k * alert * (1 + 1.4 * b5)));
      p.beginShape(p.TRIANGLES);
      for (const side of [1, -1]) {
        const bx = hx + pxx * 0.11 * side, by = hy + pyy * 0.11 * side;
        const tx = hx + f2x * 6.2 + pxx * 1.15 * side;
        const ty = hy + f2y * 6.2 + pyy * 1.15 * side;
        p.vertex(bx - pxx * 0.10, by - pyy * 0.10, hz);
        p.vertex(bx + pxx * 0.10, by + pyy * 0.10, hz);
        p.vertex(tx, ty, hz - 0.30);
      }
      p.endShape();
    }
    p.blendMode(p.BLEND);
    p.noStroke();
    if (gctx && gctx.depthMask) gctx.depthMask(true);
  }

  // ==========================================================================
  // human71：同化回饋 —— 獵物被併入時：
  //   ① 地面震波：寬暈 + 細亮蕊，三 / 五道遞減回聲（完全體蒼白大震波）
  //   ② 標本刻盤：48 / 72 道放射刻痕 + 一根掃描臂，隨同化波旋轉淡出
  //   只吃低 alpha 加法疊光，不寫 depth → 像儀器讀取，不像遊戲爆炸。
  // ==========================================================================
  drawAssimFx(p, t) {
    const a = this.assim;
    if (!a || a.t >= a.dur) return;
    const elapsed = a.t;
    const gctx = p.drawingContext;
    if (gctx && gctx.depthMask) gctx.depthMask(false);
    const P = this.pose;
    const complete = a.hue < 0;
    const c = complete ? [206, 220, 222] : (MUT_DEFS[a.hue] ? MUT_DEFS[a.hue].glow : [190, 200, 200]);
    const core = [236, 230, 216];
    p.blendMode(p.ADD);
    p.noStroke();
    const fz = this.floorZ(P.x, P.y) + 0.11;
    const strip = (rr, wd, r, g, b, aa, zz) => {
      if (aa < 2 || rr <= 0.2) return;
      const zr = zz === undefined ? fz : zz;
      p.fill(r, g, b, Math.min(255, aa));
      p.beginShape(p.TRIANGLE_STRIP);
      const N = 52;
      for (let s = 0; s <= N; s++) {
        const ang = (s / N) * Math.PI * 2;
        const cx2 = Math.cos(ang), cy2 = Math.sin(ang);
        p.vertex(P.x + cx2 * (rr - wd), P.y + cy2 * (rr - wd), zr);
        p.vertex(P.x + cx2 * rr, P.y + cy2 * rr, zr);
      }
      p.endShape();
    };
    // (a) 地面震波：每道 = 寬暈 + 細亮蕊；回聲半徑依次收斂
    const ringDur = complete ? 3.0 : 1.85;
    const ringN = complete ? 5 : 3;
    const maxR = complete ? 18.5 : 7.4;
    const stepT = complete ? 0.24 : 0.17;
    for (let i = 0; i < ringN; i++) {
      const q = (elapsed - i * stepT) / ringDur;
      if (q <= 0 || q >= 1) continue;
      const e = 1 - Math.pow(1 - q, 2.2);
      const rr = 1.15 + maxR * (1 - i * 0.085) * e;
      const fade = Math.pow(1 - q, 1.5) * (1 - i * 0.13);
      const wd = complete ? 0.065 : 0.040;
      strip(rr, wd * 4.2, c[0], c[1], c[2], fade * (complete ? 34 : 26));
      strip(rr, wd, c[0] * 0.5 + core[0] * 0.5, c[1] * 0.5 + core[1] * 0.5,
            c[2] * 0.5 + core[2] * 0.5, fade * (complete ? 142 : 115));
    }
    // (a2) 體側光環：一圈從軀幹腰部向外擴張的水平細環（像斷層掃描貼著身體繞過）
    const haloLife = complete ? 2.2 : 1.45;
    if (elapsed < haloLife) {
      const qh = elapsed / haloLife;
      const eh = 1 - Math.pow(1 - qh, 2.4);
      const rr = 1.55 + (complete ? 4.6 : 2.4) * eh;
      const zh = P.z + 0.34 + (complete ? 0.30 : 0.10) * eh;
      const fade = Math.pow(1 - qh, 1.1);
      const wd = complete ? 0.060 : 0.040;
      strip(rr, wd * 4.5, c[0], c[1], c[2], fade * (complete ? 42 : 30), zh);
      strip(rr, wd, core[0] * 0.68 + c[0] * 0.32, core[1] * 0.68 + c[1] * 0.32,
            core[2] * 0.68 + c[2] * 0.32, fade * (complete ? 132 : 92), zh);
    }
    // (b) 標本刻盤：放射刻痕 + 掃描臂，前 1.9s（完全體 3.3s）旋轉淡出
    const tickLife = complete ? 3.3 : 1.9;
    if (elapsed < tickLife) {
      const f = elapsed / tickLife;
      const grow = 1 - Math.pow(1 - Math.min(1, elapsed / 0.7), 2.0);
      const rad0 = 2.25 + (complete ? 2.0 : 1.25) * grow;
      const fade = Math.pow(1 - f, 1.4);
      const N = complete ? 72 : 48;
      const rot = elapsed * (complete ? 0.22 : 0.30);
      const mixCore = complete ? 0.70 : 0.35;
      const tr = Math.round(c[0] * (1 - mixCore) + core[0] * mixCore);
      const tg2 = Math.round(c[1] * (1 - mixCore) + core[1] * mixCore);
      const tb = Math.round(c[2] * (1 - mixCore) + core[2] * mixCore);
      p.strokeWeight(this.camDist * 0.0042);
      p.stroke(tr, tg2, tb, Math.min(190, (complete ? 120 : 92) * fade));
      p.beginShape(p.LINES);
      for (let i = 0; i < N; i++) {
        const major = (i % (complete ? 6 : 4)) === 0;
        const ang = rot + (i / N) * Math.PI * 2;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        const r0 = rad0 + (major ? 0.06 : 0.13);
        const r1 = rad0 + (major ? 0.52 : 0.25) * (complete ? 1.15 : 1.0) * (0.7 + 0.3 * grow);
        p.vertex(P.x + ca * r0, P.y + sa * r0, fz + 0.012);
        p.vertex(P.x + ca * r1, P.y + sa * r1, fz + 0.012);
      }
      p.endShape();
      p.strokeWeight(this.camDist * 0.0055);
      p.stroke(core[0], core[1], core[2], Math.min(180, 150 * fade));
      const a0 = -elapsed * 2.6;
      const ca = Math.cos(a0), sa = Math.sin(a0);
      const armOut = complete ? 0.9 : 0.62;
      p.beginShape(p.LINES);
      p.vertex(P.x + ca * (rad0 - 0.20), P.y + sa * (rad0 - 0.20), fz + 0.016);
      p.vertex(P.x + ca * (rad0 + armOut), P.y + sa * (rad0 + armOut), fz + 0.016);
      p.endShape();
    }
    p.blendMode(p.BLEND);
    p.noStroke();
    if (gctx && gctx.depthMask) gctx.depthMask(true);
  }

  // ==========================================================================
  // 自主漫遊：緩慢巡游的方向 + 邊界轉回 + 深度起伏
  // ==========================================================================
  resetPose() {
    this.pose = { x: 0, y: 0, z: -4, heading: 0.6, bank: 0, nose: 0 };
    this.baseDir = 0.6;    // 漫遊基底方向（heading 空間）
    this.wt = 7;           // 漫遊相位
    this.lure = null;      // human75：重置時清除聲納信標引導
    this.hunt = { active: false, t: 0, cd: 0, walker: null,
                  auto: false, targetHue: -1, log: -1 };   // 捕食狀態
    // human69：避障轉向的平滑狀態（避免左右候選每幀翻面 → 身體抖動/看起來停頓）
    this._avoidH = null;      // 平滑後的避障目標 heading（絕對角）
    this._avoidOff = null;    // 上一幀選中的相對轉角（做遲滯，不讓左右一直翻）
    this._avoidSide = 0;      // human70：已選定的繞行側（±1；避免貼障礙時左右反覆翻面）
    this._avoidU = 0;         // 平滑後的避障權重
    this._slideT = null;      // 貼石滑行切線方向（沿用上一幀，避免切線左右翻）
    this._turnRate = 0;       // 平滑後的實際轉向角速度（rad/s；大型生物不瞬間反轉）
    // human70：R 重置只回出生點，不清六色等級；自動演化重新進入觀察期
    if (this.autoEvo) {
      this.autoEvo.target = -1;
      this.autoEvo.targetWalker = null;
      this.autoEvo.nextIn = this.autoEvo.delay;
      this.autoEvo.state = this.autoEvo.enabled ? "觀察" : "休眠";
    }
  }

  // ★human70 自動演化：六色都到 maxLv 就停止自動捕食，留下「完全體」狀態
  autoEvoComplete() {
    const maxLv = this.autoEvo ? this.autoEvo.maxLv : 5;
    return this.muts.every(v => (v || 0) >= maxLv);
  }

  autoEvoStage() {
    const total = this.muts.reduce((s, v) => s + (v || 0), 0);
    if (this.autoEvoComplete()) return "完全體";
    if (total >= 24) return "臨界";
    if (total >= 18) return "深淵";
    if (total >= 12) return "畸變";
    if (total >= 6) return "同化";
    if (total >= 1) return "初生";
    return "原生";
  }

  autoEvoLabel() {
    const a = this.autoEvo;
    if (!a) return "";
    const total = this.muts.reduce((s, v) => s + (v || 0), 0);
    const maxTotal = a.maxLv * this.muts.length;
    if (!a.enabled) return `休眠 · ${total}/${maxTotal}`;
    if (this.env !== "up") return `深海潛伏 · ${total}/${maxTotal}`;
    if (this.autoEvoComplete()) return `完全體 · ${maxTotal}/${maxTotal}`;
    const tgt = a.target >= 0 && MUT_DEFS[a.target]
      ? ` · ${MUT_DEFS[a.target].name} ${mutRoman(Math.min(5, (this.muts[a.target] || 0) + 1))}` : "";
    return `${this.autoEvoStage()} ${total}/${maxTotal} · ${a.state}${tgt}`;
  }

  // 開關自動演化；opts.delay 可覆寫觀察期（?autodelay=N / 測試用）
  setAutoEvo(on, opts = {}) {
    const a = this.autoEvo;
    if (!a) return false;
    if (opts.delay !== undefined) {
      const d = Number(opts.delay);
      a.delay = Number.isFinite(d) ? Math.max(0, d) : a.delay;
    }
    a.enabled = !!on;
    a.target = -1;
    a.targetWalker = null;
    a.nextIn = a.delay;
    a.state = a.enabled ? "觀察" : "休眠";
    // 關閉時若正在自動追擊 → 立即收手（手動 F 發起的追擊不受影響）
    if (!a.enabled && this.hunt.active && this.hunt.auto) {
      this.hunt.active = false;
      this.hunt.walker = null;
      this.hunt.auto = false;
      this.hunt.cd = Math.max(this.hunt.cd, 2);
      if (typeof huntMsg === "function") huntMsg("自主同化 · 已暫停");
    }
    return a.enabled;
  }

  // 選「目前等級最低、又出現在場上」的活獵物；同級先選近的，並避開上一隻的顏色
  pickAutoTarget(walkers) {
    const list = Array.isArray(walkers) ? walkers : (walkers ? [walkers] : []);
    const avail = list.filter(w => !w.eaten && !w.swallow);
    if (!avail.length) return null;
    const a = this.autoEvo;
    const maxLv = a ? a.maxLv : 5;
    let best = null, bestScore = Infinity;
    let fallback = null, fallbackD = Infinity;         // human71：全場只剩已成熟性狀時的回收獵物
    for (const w of avail) {
      const lv = this.muts[w.hue] || 0;
      const d = Math.hypot(w.x - this.pose.x, w.y - this.pose.y);
      if (d < fallbackD) { fallbackD = d; fallback = w; }
      if (lv >= maxLv) continue;
      let score = lv * 1000 + d;
      if (a && w.hue === a.lastHue) score += 120;      // 還有很多選擇時不要連續吃同色
      if (score < bestScore) { bestScore = score; best = w; }
    }
    // 沒有可再升級的性狀、但場上還有活獵物 → 吞一隻已成熟的，讓牠 5 秒後重生輪替出新性狀
    //   （否則三隻都停在已滿級顏色時，自動同化會永遠等不到缺的顏色）
    return best || fallback;
  }

  // 每幀由 sketch.js 在 roam() 前呼叫：觀察 → 鎖定 → 自動追擊 → 冷卻 → 下一隻
  autoEvoStep(dt, walkers) {
    const a = this.autoEvo;
    if (!a) return;
    if (!a.enabled) { a.state = "休眠"; a.target = -1; a.targetWalker = null; return; }
    if (this.env !== "up") { a.state = "深海潛伏"; a.target = -1; a.targetWalker = null; return; }
    if (dt <= 0) return;                                // 暫停時不推進
    if (this.hunt.active) {
      a.state = this.hunt.auto ? "鎖定" : "手動狩獵";
      a.targetWalker = this.hunt.walker;
      if (this.hunt.walker) a.target = this.hunt.walker.hue | 0;
      return;
    }
    if (this.autoEvoComplete()) {
      a.state = "完全體";
      a.target = -1;
      a.targetWalker = null;
      if (!a.completeAnnounced) { a.completeAnnounced = true; this.onCompleteForm(); }
      return;
    }
    if (this.hunt.cd > 0) {
      a.state = `消化 ${Math.ceil(this.hunt.cd)}s`;
      a.targetWalker = null;
      return;
    }
    a.nextIn -= dt;
    if (a.nextIn > 0) {
      a.state = `感知 ${Math.ceil(a.nextIn)}s`;
      a.target = -1;
      a.targetWalker = null;
      return;
    }
    const pick = this.pickAutoTarget(walkers);
    if (!pick) {
      a.state = "等待獵物";
      a.target = -1;
      a.targetWalker = null;
      a.nextIn = 2;
      return;
    }
    a.target = pick.hue | 0;
    a.targetWalker = pick;
    const ok = this.startHunt(walkers, { auto: true, target: pick, hue: pick.hue });
    if (ok) { a.state = "鎖定"; a.cycles++; }
    else { a.state = "等待時機"; a.nextIn = 1.5; }
  }

  // 把角度差收進 ±π（轉向時走最短路徑）
  wrapPi(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }

  roam(params, dt) {
    if (dt <= 0) return;   // 暫停時完全不動
    this.wt += dt;
    const w = this.wt, P = this.pose;

    // ① 想去的方向 = 緩慢漂移的基底方向 + 兩道正弦擺動（看起來像隨機巡游）
    this.baseDir += Math.sin(w * 0.13) * dt * 0.12;
    let want = this.baseDir + Math.sin(w * 0.19) * 1.1 + Math.sin(w * 0.47 + 2.0) * 0.5;

    // ② 半徑 20 起被「拉回中心」的權重越來越大（範圍比之前大 → 走得更自由）
    const R = Math.hypot(P.x, P.y);
    if (R > 1 && !this.hunt.active) {
      const toC = Math.atan2(P.x / R, -P.y / R);        // 朝向中心的 heading
      const k = Math.min(1, Math.max(0, (R - 20) / 7)); // 20→0、27→1
      want += this.wrapPi(toC - want) * k;
    }

    // ②a human75：聲納信標引導（點擊地面／水面）──在障礙迴避前先把方向偏過去，
    //    讓 ②b 仍能用前探候選方向繞開礁岩；抵達 1.55 單位內或 12 秒到期就清除。
    if (this.lure) {
      const dx = this.lure.x - P.x, dy = this.lure.y - P.y;
      const dd = Math.hypot(dx, dy);
      if (this.hunt.active || this.wt >= this.lure.until) {
        this.lure = null;
      } else if (dd < 1.55) {
        this.lure = null;
        if (typeof huntMsg === "function") huntMsg("已抵達聲納信標");
      } else {
        const lh = Math.atan2(-dx / dd, dy / dd);       // 朝信標的 heading（forward = -sin, cos）
        const pull = 0.58 + 0.34 * Math.min(1, dd / 6.0);
        want += this.wrapPi(lh - want) * pull;
      }
    }

    const lureAim = !!(this.lure && !this.hunt.active);   // human75：聲納信標引導中

    // ②b 障礙迴避（human67）：前方有礁岩/枯樹/巨影 → 選一側「切線」直接繞過。
    //    舊版把 want 轉向障礙的「正後方」，大角度繞回 → 看起來像撞到後 U 轉／原地打圈；
    //    新版只看前方走廊，對最近/最急的障礙取切線方向，接近時提早轉、略減速。
    //    bDrop = pose 到身體最低點（站著腳踩地；游著身體半徑）
    //    bR    = 水平導航半徑（人形 0.95；蝠形含頭/軀幹 2.35，翼尖僅擦邊可接受）
    const bDrop = (this.human && this.human.hLg > 0)
      ? (0.7 + 0.55 + 1.65 * this.human.hLg) : 1.6;
    const bR = (this.human && this.human.hT > 0.5) ? 0.95 : 2.35;
    const bPad = 0.15;                                // 軟墊：不貼著障礙表面磨
    const zTopOf = o => (o.zTop !== undefined ? o.zTop : 1e9);   // 沒記高度的障礙 → 永遠算會撞
    const hfx = -Math.sin(P.heading), hfy = Math.cos(P.heading);
    let avoidW = 0, avoidU = 0;
    // 篩出前方可能撞到的障礙（垂直閘門：飛得比它高就跳過）
    const nearObs = [];
    for (const o of this.obstacles) {
      const ox = o.x - P.x, oy = o.y - P.y;
      const d = Math.hypot(ox, oy);
      if (d < 1e-4 || P.z - bDrop >= zTopOf(o)) continue;
      const body = bR + o.r + bPad;
      const along = ox * hfx + oy * hfy;               // >0：障礙在前方
      if (along < -body * 0.35 && d > body + 0.9) continue;  // 已在身後且不貼身 → 忽略
      if (d > body + 10) continue;                     // 還太遠
      nearObs.push(o);
    }
    // 前探多個方向，選「不會撞到、又最接近原本想去的方向」的一條；
    // 不再只對單一障礙做正後方排斥 → 碰到石頭會直接沿邊切過去，而不是停頓/U 轉。
    if (nearObs.length) {
      const vProbe = Math.max(0.8, this.gSpeed || 0, 1.3 * params.speed);
      const looks = [0.25, 0.9, 1.8];                  // 近距也探 → 不會貼著石頭磨
      const offs = [0, -0.28, 0.28, -0.58, 0.58, -0.95, 0.95,
                    -1.35, 1.35, -1.75, 1.75, -2.4, 2.4, -3.14, 3.14];
      // human75：一般巡游仍以「目前朝向」為基準（維持原來的平滑繞行）；
      // 聲納信標引導時改用「想去方向」當基準，否則遇到礁岩時候選永遠偏袒原方向，
      // 就算信標在背後也不肯大迴轉，只會越游越遠。
      const baseH = lureAim ? want : P.heading;
      let curGap = 1e9, curClear = 1e9, bestH = baseH, bestOff = 0, bestScore = -1e9;
      for (const o of nearObs) {
        const g = Math.hypot(P.x - o.x, P.y - o.y) - (o.r + bR + bPad);
        if (g < curClear) curClear = g;
      }
      // human69：把上一幀的避障方向也放進候選，並給「沿用同側」一點遲滯紅利。
      // 舊版左右兩側分數常常只差 0.01，卻每幀翻面 → heading 以 ±70°/s 來回抖，
      // 遠看就像生物「一跳一跳」或繞石頭時停頓。遲滯讓它選定一側後先走完。
      const prevOff = this._avoidH == null ? null : this.wrapPi(this._avoidH - baseH);
      const cands = prevOff == null ? offs : [prevOff, ...offs];
      for (const off of cands) {
        const h = baseH + off;
        const fx = -Math.sin(h), fy = Math.cos(h);
        let gap = 1e9;
        for (const t of looks) {
          const px = P.x + fx * vProbe * t, py = P.y + fy * vProbe * t;
          for (const o of nearObs) {
            const g = Math.hypot(px - o.x, py - o.y) - (o.r + bR + bPad);
            if (g < gap) gap = g;
          }
        }
        if (off === 0) curGap = gap;
        const align = Math.cos(this.wrapPi(h - want));
        const escape = Math.abs(off) > 2.0 ? (lureAim ? 0.08 : 1.4) : 0;  // 只在真的被圍住時才大迴轉
        let score = Math.min(gap, 2.0) * 1.8 + align * 0.9 - Math.abs(off) * (lureAim ? 0.05 : 0.12) - escape;
        if (this._avoidOff != null) {
          const dPrev = Math.abs(this.wrapPi(off - this._avoidOff));
          if (dPrev < 0.18) score += 0.30;             // 沿用上一幀方向
          else if (Math.abs(off) > 0.1) {
            if (Math.sign(off) === Math.sign(this._avoidOff)) score += 0.04;
            else score -= 0.12;                        // 換邊要真的有比較好
          }
        }
        // human70：一旦選定繞行側（左/右），在通過這組障礙前大幅優待同側。
        // 舊版在單一枯樹前會左右兩側交替獲勝 → 原地繞著樹左右擺、速度掉到 0.2。
        if (this._avoidSide !== 0 && Math.abs(off) > 0.1) {
          score += (Math.sign(off) === this._avoidSide) ? 0.65 : -0.65;
        }
        if (score > bestScore) { bestScore = score; bestH = h; bestOff = off; }
      }
      if (this._avoidSide === 0 && Math.abs(bestOff) > 0.1) this._avoidSide = Math.sign(bestOff);
      // 目標角再做時間平滑：就算分數仍有小抖動，也不會變成每幀 ±180° 的指令。
      if (this._avoidH == null) this._avoidH = bestH;
      else {
        const urgency = curGap < 1.0 ? 12 : 6;         // 快撞到才快速修正，其餘柔和帶開
        this._avoidH += this.wrapPi(bestH - this._avoidH) * (1 - Math.exp(-dt * urgency));
      }
      this._avoidOff = bestOff;
      avoidW = this._avoidH;
      const targetU = Math.max(
        Math.min(1, Math.max(0, (1.5 - curGap) / 2.0)),
        Math.min(1, Math.max(0, (0.8 - curClear) / 1.0))   // 已貼邊 → 立刻往外帶開
      );
      this._avoidU += (targetU - this._avoidU) * (1 - Math.exp(-dt * 8));
      avoidU = this._avoidU;
    } else {
      this._avoidH = null;
      this._avoidOff = null;
      this._avoidSide = 0;
      this._avoidU = 0;
      this._slideT = null;
    }

    // ②c 捕食模式：強制轉向獵物、壓低俯衝；12 秒追不到就放棄，抓到交給 walker 處理
    if (this.hunt.active) {
      const W = this.hunt.walker;
      const dx = W.x - P.x, dy = W.y - P.y;
      const d = Math.hypot(dx, dy) || 1;
      want = Math.atan2(-dx / d, dy / d);        // 朝獵物的 heading（同款 forward 慣例）
      this.hunt.t += dt;
      this.hunt.d = d;                           // 距離給③④做「近距離收斂」用
      // 除錯：每秒記一行追擊狀態（t=追了幾秒、d=水平距離、z=高度）
      if (Math.floor(this.hunt.t) !== this.hunt.log) {
        this.hunt.log = Math.floor(this.hunt.t);
        console.log(`[hunt] t=${this.hunt.t.toFixed(1)} d=${d.toFixed(1)} z=${P.z.toFixed(1)} preyZ=${W.z.toFixed(1)}`);
      }
      // 抓到判定：水平咬到半徑 + 俯衝到位（人形站著時嘴比較高 → 用相對高度放寬）
      //   追擊期獵物會狂奔（2.15），半徑太小 + 時限太短會幾乎永遠追不到 → 看起來「F 不會吃」
      const grab = 4.5 + 1.8;                    // 咬到半徑（追擊期放大 → 一定追得上）
      if (d < grab && P.z < W.z + 4.2) {
        this.hunt.active = false;
        this.hunt.cd = 10;                       // 捕食後休息 10 秒
        W.eatenBy(this);
      } else if (this.hunt.t > 20) {
        this.hunt.active = false;
        this.hunt.cd = 4;
        huntMsg("地行獸逃走了…");
      }
    } else if (this.hunt.cd > 0) this.hunt.cd -= dt;

    // ②b 套用：把切線方向混入最終想去的方向（狩獵時仍保留追擊權重）
    if (avoidU > 0) {
      const aw = avoidU * (this.hunt.active ? 0.55 : 0.92);
      want += this.wrapPi(avoidW - want) * aw;
    }

    // ③ 限制轉速地轉過去；入彎時身體側傾
    const dth = this.wrapPi(want - P.heading);
    // 追擊時轉更快；近距離（<8）再加倍 → 不會被急轉的獵物甩開繞圈
    // 非追擊遇到障礙時也暫時放大轉速 → 半徑縮小，才來得及沿石頭切線繞過
    const hd = this.hunt.active ? (this.hunt.d || 99) : 99;
    // human75：點擊聲納信標時也要「立刻有反應」→ 引導期間放大轉速（U 轉約 2 秒內完成），
    // 信標消失/抵達就回到原本巡游轉速，平常行為不變。
    const maxRate = this.hunt.active ? (hd < 8 ? 3.6 : 2.2)
                                    : lureAim ? 1.7 * (1 + 0.3 * avoidU)
                                    : 0.7 * (1 + 0.75 * avoidU);
    const wantRate = Math.max(-maxRate, Math.min(maxRate, dth / Math.max(dt, 1e-4)));
    // human69：轉向角速度也做一階平滑；目標左右翻面時身體不會瞬間反向抖動。
    // 狩獵時用較快的追蹤（τ≈0.055s），平常巡游 τ≈0.1s。
    const turnK = 1 - Math.exp(-dt * (this.hunt.active ? 18 : 10));
    this._turnRate += (wantRate - this._turnRate) * turnK;
    P.heading += this._turnRate * dt;
    const bankGoal = Math.max(-0.4, Math.min(0.4, dth * 4))
      * (1 - 0.8 * (this.human ? this.human.hT : 0));   // 人形化：站直後不側傾
    P.bank += (bankGoal - P.bank) * Math.min(1, dt * 3);

    // ④ 前進（游速跟「游動波速」滑桿連動）
    // 追擊加速；貼近獵物時減速配速（不然大迴轉會一直掃圈咬不到）
    const vHunt = this.hunt.active
      ? 2.6 * Math.max(0.5, Math.min(1, hd / 6)) : 1;
    // 🟡疾走狂暴（human55）：地行速度倍率（gSpeed 平滑後跟著變大 → 步幅/步頻同步拉高）
    const v = 1.3 * params.speed * vHunt
      * (1 + Math.min(0.8, (this.muts[3] || 0) * 0.18))   // lv1×1.18 … lv5×1.8
      * (1 - 0.16 * avoidU * (this.hunt.active ? 0 : 1)); // 接近障礙略減速（迴轉半徑更小）
    const stepX0 = P.x, stepY0 = P.y;
    P.x += -Math.sin(P.heading) * v * dt;
    P.y += Math.cos(P.heading) * v * dt;
    // 保險硬邊界
    let R2 = Math.hypot(P.x, P.y);
    if (R2 > 34) { P.x *= 34 / R2; P.y *= 34 / R2; }
    // ④b 硬推開（穿石修正）：②b 的前探轉向是主要避障；
    //    這裡只做最後保險，且用「平均推力」迭代 4 次 → 重疊的礁岩/枯樹不會互相推回。
    for (let iter = 0; iter < 4; iter++) {
      let mx = 0, my = 0, n = 0;
      for (const o of this.obstacles) {
        if (P.z - bDrop >= zTopOf(o)) continue;          // 最低點高於障礙頂 → 從上方飛過
        const dx = P.x - o.x, dy = P.y - o.y;
        const d = Math.hypot(dx, dy);
        const minD = o.r + bR + bPad;                  // human67：蝠形含頭/軀幹 + 軟墊
        if (d < minD) {
          if (d < 1e-5) { mx += minD; n++; }             // 正中重合（幾乎不可能）→ 往 +x 推出
          else { const push = minD - d; mx += dx / d * push; my += dy / d * push; n++; }
        }
      }
      if (!n) break;
      P.x += mx / n; P.y += my / n;
      R2 = Math.hypot(P.x, P.y);
      if (R2 > 34) { P.x *= 34 / R2; P.y *= 34 / R2; }   // 推開後仍留在場內
    }
    // ④c human69：貼石防停頓。若硬推把這幀的前進幾乎全抵銷，
    //    沿障礙切線補上被吃掉的前進 → 繞石時保持移動，不原地抖/停。
    //    只在「真的被擋住」時觸發；正常巡游與正面繞行完全不走這條路。
    const moved = Math.hypot(P.x - stepX0, P.y - stepY0);
    if (moved < v * dt * 0.85) {
      let cnx = 0, cny = 0, contacts = 0;
      for (const o of this.obstacles) {
        if (P.z - bDrop >= zTopOf(o)) continue;
        const dx = P.x - o.x, dy = P.y - o.y;
        const d = Math.hypot(dx, dy);
        if (d > 1e-5 && d < o.r + bR + bPad + 0.04) {
          cnx += dx / d; cny += dy / d; contacts++;
        }
      }
      if (contacts) {
        const nl = Math.hypot(cnx, cny) || 1;
        cnx /= nl; cny /= nl;
        let tx = -cny, ty = cnx;                          // 障礙切線
        // human70：貼石滑行沿用上一幀的切線方向（不隨避障目標左右翻）；
        // 第一次接觸才用 avoidW/heading 決定要往哪一側滑。
        if (this._slideT) {
          if (tx * this._slideT[0] + ty * this._slideT[1] < 0) { tx = -tx; ty = -ty; }
        } else {
          const refH = (avoidU > 0.02 && avoidW !== 0) ? avoidW : P.heading;
          if (tx * -Math.sin(refH) + ty * Math.cos(refH) < 0) { tx = -tx; ty = -ty; }
        }
        this._slideT = [tx, ty];
        const slide = Math.min(v * dt * 0.98, Math.max(0, v * dt * 0.95 - moved));
        P.x += tx * slide;
        P.y += ty * slide;
        for (let iter = 0; iter < 2; iter++) {
          let mx = 0, my = 0, n = 0;
          for (const o of this.obstacles) {
            if (P.z - bDrop >= zTopOf(o)) continue;
            const dx = P.x - o.x, dy = P.y - o.y;
            const d = Math.hypot(dx, dy);
            const minD = o.r + bR + bPad;
            if (d < minD) {
              if (d < 1e-5) { mx += minD; n++; }
              else { const push = minD - d; mx += dx / d * push; my += dy / d * push; n++; }
            }
          }
          if (!n) break;
          P.x += mx / n; P.y += my / n;
          R2 = Math.hypot(P.x, P.y);
          if (R2 > 34) { P.x *= 34 / R2; P.y *= 34 / R2; }
        }
      } else {
        this._slideT = null;
      }
    }
    // 平滑過的地面速度 → 步行週期速率用（腳掌踩點才不會打滑）
    this.gSpeed += (v - this.gSpeed) * Math.min(1, dt * 3);

    // ⑤ 深度：正弦巡游 + 硬邊界（-9.2 ~ -1.6，離海床至少 0.6）
    const prevZ = P.z;
    let zt = -5.2 + 3.0 * Math.sin(w * 0.11 + 1.0);
    if (this.hunt.active) zt = this.hunt.walker.z + 0.8;   // 俯衝壓低追獵物
    // human75：信標引導時往目標上方下潛（雲端深度限制在 -8.7 ~ -3.4，不貼地穿模）
    if (this.lure && !this.hunt.active) {
      const rawZ = this.lure.depthZ !== null && this.lure.depthZ !== undefined
        ? this.lure.depthZ : this.lure.z + 4.0;
      const lureZ = Math.max(-8.7, Math.min(-3.4, rawZ));
      zt += (lureZ - zt) * 0.72;
    }
    const hg = this.human;
    if (!this.hunt.active && hg && hg.hLg > 0) {
      // Ⅳ 隻起：腿長出來的同時「降到地面」→ 站高 = 地板 + 腿長 + 髖高補償
      const LEG = 0.55 + 1.65 * hg.hLg;
      const ztStand = this.floorZ(P.x, P.y) + 0.7 + LEG;
      zt += (ztStand - zt) * hg.hLg;
    }
    P.z += (zt - P.z) * Math.min(1, dt * 0.5);
    P.z = Math.max(-9.2 - 3 * (hg ? hg.hLg : 0), Math.min(-1.6, P.z));

    // ⑥ 俯仰 = 垂直速度對前進速度的仰角（上浮抬頭、下潛低頭）
    // 人形化：身體站直 → 俯仰大幅收斂（人不會像飛行一樣點頭）
    const upright = hg ? 1 - 0.85 * hg.hT : 1;
    const vz = (P.z - prevZ) / Math.max(dt, 1e-4);
    const noseGoal = Math.max(-0.3, Math.min(0.3, Math.atan2(vz, Math.max(v, 1e-3)))) * upright;
    P.nose += (noseGoal - P.nose) * Math.min(1, dt * 1.5);

    this.updateSnow(dt, P.x, P.y);
    this.updateBurst(dt);     // 捕食爆點粒子（沒有的話直接跳過）
  }

  // ==========================================================================
  // 姿態：把「旋轉 + 平移」算成 3×3 矩陣 R + 平移 T（JS 端做，不用 GL push）
  //   好處：頂點/法線都變成真正的世界座標 → 光照、距離霧在生物游走時依然正確
  //   旋轉順序 = Rz(heading) · Ry(bank) · Rx(nose)（跟原本 p5 的呼叫順序一致）
  // ==========================================================================
  poseFrame(t) {
    const P = this.pose;
    const bank = P.bank + Math.sin(t * 0.5) * 0.02;   // 微翻身併入側傾角
    const cx = Math.cos(P.nose), sx = Math.sin(P.nose);
    const cy = Math.cos(bank), sy = Math.sin(bank);
    const cz = Math.cos(P.heading), sz = Math.sin(P.heading);
    const R = [
      cz * cy,          -sz * cx + cz * sy * sx,   sz * sx + cz * sy * cx,
      sz * cy,           cz * cx + sz * sy * sx,  -cz * sx + sz * sy * cx,
      -sy,               cy * sx,                  cy * cx,
    ];
    // 呼吸微動 + 走路起伏：跨步(φ=0/π 兩腳分開)時低、過腿(φ=π/2)單腿撐直時高
    //（2×步頻、−cos(2φ)：φ=0→−A 低、φ=π/2→+A 高 ✓；只有Ⅵ 隻走路時才加）
    const bob = (this.human && this.human.walkK > 0)
      ? -Math.cos(this.walkPhase * 2) * 0.07 : 0;
    // ★「演化前傾」：在全身姿態矩陣上再乘一個局部 X 旋轉（臉朝 +Y、直立朝 +Z →
    //   負角 = 整身向前下方倒 → 猿人佝僂、頭放低）；hPost 在 humanStage 定義並已平滑。
    //   折在這裡是「唯一咽喉」：渲染、頭部相機、腳貼地 IK、海床夾制全部自動一致。
    const hch = -(this.human ? (this.human.hPost || 0) : 0) * 0.96;  // 最大 0.96 rad ≈ 55°
    const chx = Math.cos(hch), shx = Math.sin(hch);
    const R2 = [
      R[0],            R[1] * chx + R[2] * shx,  -R[1] * shx + R[2] * chx,
      R[3],            R[4] * chx + R[5] * shx,  -R[4] * shx + R[5] * chx,
      R[6],            R[7] * chx + R[8] * shx,  -R[7] * shx + R[8] * chx,
    ];
    const T = [P.x, P.y, P.z + Math.sin(t * 0.75) * 0.05 + bob];
    return { R: R2, T };
  }

  // 部件頂點/法線：局部 → 世界（pos/normals → wpos/wnorm，每幀渲染前跑一次）
  worldize(part, F) {
    const { pos, normals, wpos, wnorm } = part;
    const R = F.R, T = F.T;
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i], y = pos[i + 1], z = pos[i + 2];
      wpos[i]     = R[0] * x + R[1] * y + R[2] * z + T[0];
      wpos[i + 1] = R[3] * x + R[4] * y + R[5] * z + T[1];
      wpos[i + 2] = R[6] * x + R[7] * y + R[8] * z + T[2];
      const nx = normals[i], ny = normals[i + 1], nz = normals[i + 2];
      wnorm[i]     = R[0] * nx + R[1] * ny + R[2] * nz;   // 旋轉不變長度 → 不用正規化
      wnorm[i + 1] = R[3] * nx + R[4] * ny + R[5] * nz;
      wnorm[i + 2] = R[6] * nx + R[7] * ny + R[8] * nz;
    }
  }

  // 頭部的世界座標（特寫相機的看點）：人形化後看點搬去「人頭」位置
  headWorld(t) {
    const F = this.poseFrame(t || 0);
    const hH = this.human ? this.human.hHd : 0;
    const lx = 0, ly = 1.55 + (0.05 - 1.55) * hH, lz = 0.35 + (2.3 - 0.35) * hH;
    return [
      F.T[0] + F.R[0] * lx + F.R[1] * ly + F.R[2] * lz,
      F.T[1] + F.R[3] * lx + F.R[4] * ly + F.R[5] * lz,
      F.T[2] + F.R[6] * lx + F.R[7] * ly + F.R[8] * lz,
    ];
  }

  // ★human59 效能：視錐剔除（只剔除「靜態環境」部件）——
  //   本機實測 render 每幀 14ms（116k 次 p.vertex），環境佔一半以上；鏡頭後方/視野外的
  //   石頭、枯樹、卵石直接跳過，零畫質損失。生物部件會形變 → 不剔除。
  _cullPart(part) {
    if (!part.world || !part.wpos) return false;
    let bs = part._bs;                                   // 惰性快取包圍球（環境是靜態的）
    if (!bs) {
      const w = part.wpos;
      let x0 = Infinity, y0 = Infinity, z0 = Infinity;
      let x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let i = 0; i < w.length; i += 3) {
        const x = w[i], y = w[i + 1], z = w[i + 2];
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
      const cx = (x0 + x1) * 0.5, cy = (y0 + y1) * 0.5, cz = (z0 + z1) * 0.5;
      let rr = 0;
      for (let i = 0; i < w.length; i += 3) {
        const dx = w[i] - cx, dy = w[i + 1] - cy, dz = w[i + 2] - cz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > rr) rr = d2;
      }
      bs = part._bs = { x: cx, y: cy, z: cz, r: Math.sqrt(rr) };
    }
    const e = this.camEye, tg = this.camTarget;
    let fx = tg[0] - e[0], fy = tg[1] - e[1], fz = tg[2] - e[2];
    const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
    const dx = bs.x - e[0], dy = bs.y - e[1], dz = bs.z - e[2];
    const dist = Math.hypot(dx, dy, dz) || 1e-6;
    if (dist - bs.r > 260) return true;                  // 遠裁面外
    const cosA = (dx * fx + dy * fy + dz * fz) / dist;
    if (cosA < -bs.r / dist) return true;                // 整顆在鏡頭背後
    const half = Math.PI / 6 + Math.asin(Math.min(1, bs.r / dist));  // 垂直 FOV 60° + 球角半徑
    return cosA < Math.cos(half);                        // 視野外
  }

  // ★human59 效能：靜態環境部件 → 轉成 p5.Geometry「保留模式」——
  //   幾何只上傳 GPU 一次，之後每幀只發一次 draw call（不再逐頂點餵 p.vertex）；
  //   生物會形變 → 仍走立即模式。失敗（p5 版本不同）就自動回退，不會靜默壞畫面。
  _geomFor(p, part) {
    if (part._geom) return part._geom;
    if (part._geomFail || !window.p5 || !p5.Geometry || !p5.Vector) return null;
    try {
      const geom = new p5.Geometry(1, 1);
      const { wpos, wnorm, faces } = part;
      const gv = geom.vertices, gn = geom.vertexNormals, gu = geom.uvs;
      for (let i = 0; i < wpos.length; i += 3) {
        gv.push(new p5.Vector(wpos[i], wpos[i + 1], wpos[i + 2]));
        gn.push(new p5.Vector(wnorm[i], wnorm[i + 1], wnorm[i + 2]));
        gu.push(0, 0);
      }
      for (let i = 0; i < faces.length; i += 3) {
        geom.faces.push([faces[i], faces[i + 1], faces[i + 2]]);
      }
      geom.gid = "env|" + part.id + "|" + part.base.length;   // 唯一 gid（避免所有部件共用同一塊 buffer）
      part._geom = geom;
      return geom;
    } catch (e) {
      part._geomFail = true;
      console.warn("[levi] retained geometry 失敗 → 回退立即模式", part.id, e);
      return null;
    }
  }

  // 立即模式畫三角面（環境與身體共用，一律吃「世界座標版」wpos/wnorm）
  drawParts(p, parts) {
    // 群組霧的回退值（render() 每個繪製群組前會更新 _gFog*）
    const gfS = this._gFogStart != null ? this._gFogStart : 4.2;
    const gfD = this._gFogDens != null ? this._gFogDens : 0.050;
    for (const part of parts) {
      if (this._cullPart(part)) continue;   // ★human59 視錐剔除（只在鏡頭看得到時才送頂點）
      // 材質紋理分支：有標籤用標籤；沒標籤 → 環境(靜態 world)=0 不加、身體部件=5 皮膚毛孔
      if (this.shader) {
        this.shader.setUniform("uMat",
          part.mat != null ? part.mat : (part.world ? 0 : 5));
        this.shader.setUniform("uSurf", part.surf || 0);   // human74：0=環境/地行獸 1=皮膚翼膜 2=觸手 3=骨棘
        this.shader.setUniform("uGlassK", part.glassK != null ? part.glassK : 1.0);  // ★human62
        // ★human56 per-part 特徵 uniform：noChit 部件（背棘/觸手/髮）不吃甲殼/翼染，
        //   避免紫觸手被染成苔綠（群組級 uniform 會跨部件殘留 → 改每部件都設）
        this.shader.setUniform("uChitin", part.noChit ? 0 : (this._gChit || 0));
        this.shader.setUniform("uWing", part.noChit ? 0 : (this._gWing || 0));
        this.shader.setUniform("uFury", this._gFury || 0);
        // ★每部件霧覆寫：遠山用「更淡的霧」讓岩理透出來（環境的 0.05 濃霧在 95 單位外
        //   會把山吃成 94% 純色 → 讀起來像死黑剪影貼紙；淡霧才分得出遠近層次）
        this.shader.setUniform("uFogStart",
          part.fogStart != null ? part.fogStart : gfS);
        this.shader.setUniform("uFogDens",
          part.fogDens != null ? part.fogDens : gfD);
        // ★每部件餘燼 gating：只有地面族（mat 3 地面/litter）吃裂縫餘燼。
        //   舊版整個環境群組共用 uCrack → 世界座標橫紋畫到樹幹＝一圈圈「燃燒環」
        if (this._gCrack != null) {
          this.shader.setUniform("uCrack", part.mat === 3 ? this._gCrack : 0);
        }
      }
      p.fill(part.color[0], part.color[1], part.color[2]);
      p.noStroke();
      if (part.world && this.retainEnv !== false) {
        const geom = this._geomFor(p, part);
        if (geom) { p.model(geom); continue; }   // 保留模式：buffer 已快取 → 一次 draw call
      }
      p.beginShape(p.TRIANGLES);
      const { wpos, wnorm, faces } = part;
      // 註：曾試「直接寫 p5 immediate-mode 緩衝」跳過 vertex() 包裝 → 反而更慢
      //   （RenderBuffer.push 每次 dirty 檢查的開銷 > new Vector），故保留標準 API。
      for (let i = 0; i < faces.length; i++) {
        const v = faces[i] * 3;
        p.normal(wnorm[v], wnorm[v + 1], wnorm[v + 2]);
        p.vertex(wpos[v], wpos[v + 1], wpos[v + 2]);
      }
      p.endShape();
    }
  }

  // 立即模式畫線框邊（扁平三元組：part, idxA, idxB；吃 wpos）
  drawEdges(p, edges) {
    p.beginShape(p.LINES);
    for (let i = 0; i < edges.length; i += 3) {
      const part = edges[i], a = edges[i + 1] * 3, b = edges[i + 2] * 3;
      p.vertex(part.wpos[a], part.wpos[a + 1], part.wpos[a + 2]);
      p.vertex(part.wpos[b], part.wpos[b + 1], part.wpos[b + 2]);
    }
    p.endShape();
  }

  // 距離霧（跟 GLSL 同一條公式，海雪在 JS 端算）
  //   env=true → 用環境群組的「早起濃」參數（粒子/霧跟世界同步融進地平霾）
  fogK(dist, env) {
    const st = env ? 4.2 : 9, dn = env ? 0.050 : 0.035;
    return Math.min(0.94, 1 - Math.exp(-Math.max(dist - st, 0) * dn));
  }

  // ==========================================================================
  // 天空穹頂：垂直漸層的巨型反球（r=150）
  //   預設著色器 + 每頂點填色（顏色直接烘焙、不吃 GLSL 霧）→ 比 background()
  //   的單色多出「大氣層次」；閃電時整片天空一起紅移
  // ==========================================================================
  drawSky(p, mode, fl, t = 0) {
    const R = 150;
    const fog = envFogRGB(this.env, mode === "glow", fl);
    const dim = mode === "glow" ? 0.30 : 1;            // 純發光模式：天空壓暗
    const zen = this.env === "up" ? [4, 6, 17] : [2, 8, 20];    // 天頂：帶冷靛藍，和紅土/日蝕暖金拉開
    const hor = this.env === "up" ? [82, 25, 21] : [13, 46, 88]; // 地平線（亮帶拉強 → 天空有戲劇感）
    const flAdd = this.env === "up" ? [60, 14, 10] : [24, 34, 46]; // 閃電增亮色
    const cl = v => (v > 255 ? 255 : v < 0 ? 0 : v);
    // ★human61：太陽方位/仰角（跟 SUN_DIR 同一個方向 → 天空亮斑對得上主光）
    const sl = Math.hypot(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z) || 1;
    const sunAz = Math.atan2(SUN_DIR.y, SUN_DIR.x);
    const sunEl = Math.asin(SUN_DIR.z / sl);
    // 仰角 e = z/R：>0 天空（地平線→天頂）、<0 地平線下（快速融進霧色 → 無色縫）
    //   az = 方位角（海面微光用）
    const colAt = (e, az) => {
      let c;
      if (e >= 0) {
        const k = Math.pow(e, 0.5);                   // 近地平線變色快、高空大片深色
        c = [0, 1, 2].map(i => hor[i] + (zen[i] - hor[i]) * k);
      } else {
        const k = Math.min(1, -e * 2.5);
        c = [0, 1, 2].map(i => hor[i] + (fog[i] - hor[i]) * k);
      }
      // ★human57 大氣升級：地平線散射亮帶（e≈0 一圈）＋方位性餘暉輝光（遠方光源感）
      const warmSky = this.env === "up";
      const band = Math.exp(-e * e * 300.0) * 24;                     // 地平線細亮帶
      let dAz = az - (warmSky ? 2.35 : 0.9);
      dAz = Math.abs(Math.atan2(Math.sin(dAz), Math.cos(dAz)));       // 收進 ±π 的方位角差
      const glow = Math.exp(-dAz * dAz * 2.6) *
                   Math.exp(-(e - 0.02) * (e - 0.02) * 30.0) * 72;    // 餘暉輝光（低空）
      const gcol = warmSky ? [1.0, 0.36, 0.22] : [0.34, 0.64, 0.92];
      // ★human61：太陽周圍的大氣暈（低空、方位對齊 SUN_DIR；太陽盤另外畫）
      let dAzS = az - sunAz;
      dAzS = Math.abs(Math.atan2(Math.sin(dAzS), Math.cos(dAzS)));
      const sunHalo = warmSky
        ? Math.exp(-dAzS * dAzS * 9.0) * Math.exp(-(e - sunEl) * (e - sunEl) * 55.0) * 34 : 0;
      const sunCol = warmSky ? [1.0, 0.52, 0.28] : [0, 0, 0];
      const boost = 0.45 + 0.55 * (1 - Math.abs(e));  // 閃電時地平線一帶更亮
      // ★human62：逆世界低空「塵帶」——讓天空不是單一漸層，遠景有空氣層次
      const dust = warmSky
        ? Math.exp(-Math.pow((e - 0.18) / 0.13, 2))
          * (0.55 + 0.45 * Math.sin(az * 3.0 + t * 0.02)) * 9 : 0;
      const out = [0, 1, 2].map(i => cl((c[i] + gcol[i] * (band + glow)
        + sunCol[i] * sunHalo + flAdd[i] * fl * boost
        + (warmSky ? [0.65, 0.30, 0.18][i] * dust : 0)) * dim));
      // 深海水面微光：地平線一帶緩慢明暗波動（往上看水面光斑漂移 → 水平線不再是死平線）
      if (this.env === "sea" && t && e > -0.02 && e < 0.26) {
        const k2 = 1 - e / 0.26;
        const sh = Math.sin(az * 5 + t * 0.5) * Math.sin(az * 9 - t * 0.8)
                 * Math.sin(e * 42 + t * 0.35);
        const sh2 = Math.sin(az * 13 + t * 0.7 + e * 30) * Math.cos(e * 55 - t * 0.3);
        const g2 = (sh * 11 + sh2 * 4) * k2;
        return out.map(v => cl(v + g2));
      }
      return out;
    };
    shaderOff(p);
    p.noStroke();
    // 24 經度帶（14 → 24：帶間插值誤差減半 → 漸層更平滑，色帶另由 post dither 治）
    const SEG = 40, RINGS = 24;
    for (let j = 0; j < RINGS; j++) {                 // 緯度帶一圈圈畫（TRIANGLE_STRIP）
      const e0 = -1 + (2 * j) / RINGS, e1 = -1 + (2 * (j + 1)) / RINGS;
      const r0 = Math.sqrt(Math.max(0, 1 - e0 * e0)) * R;
      const r1 = Math.sqrt(Math.max(0, 1 - e1 * e1)) * R;
      p.beginShape(p.TRIANGLE_STRIP);
      for (let i = 0; i <= SEG; i++) {
        const a = (i / SEG) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        const c0 = colAt(e0, a);
        p.fill(c0[0], c0[1], c0[2]);
        p.vertex(r0 * ca, r0 * sa, e0 * R);
        const c1 = colAt(e1, a);
        p.fill(c1[0], c1[1], c1[2]);
        p.vertex(r1 * ca, r1 * sa, e1 * R);
      }
      p.endShape();
    }
  }

  // ==========================================================================
  // ★human65：風暴裡的黑日（日蝕）＋冷光冠冕
  //   畫在天空穹頂之後、雲層之前；不寫深度 → 後面的山脊/枯樹會正確遮住它。
  //   黑日不是第二個光源，而是構圖上的「洞口」：邊緣暖金、外冠冷青，
  //   和紅土/藍玻璃生物形成互補色的三角。
  // ==========================================================================
  drawEclipse(p, mode, t = 0) {
    if (this.env !== "up" || mode === "wire") return;
    const eye = this.camEye;
    const R = ECLIPSE.r;
    const ce = Math.sqrt(Math.max(0, 1 - ECLIPSE.el * ECLIPSE.el));
    const cx = Math.cos(ECLIPSE.az) * ce * R;
    const cy = Math.sin(ECLIPSE.az) * ce * R;
    const cz = ECLIPSE.el * R;
    let fx = eye[0] - cx, fy = eye[1] - cy, fz = eye[2] - cz;
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl; fy /= fl; fz /= fl;
    let rx = fy, ry = -fx;
    const rl = Math.hypot(rx, ry) || 1e-6;
    rx /= rl; ry /= rl;
    const ux = ry * fz, uy = -rx * fz, uz = rx * fy - ry * fx;
    const body = ECLIPSE.body * (0.985 + 0.015 * Math.sin(t * 0.19));
    const dim = mode === "glow" ? 0.35 : 1;
    const pulse = 0.93 + 0.07 * Math.sin(t * 0.31 + 1.2);
    const g = p.drawingContext;
    if (g && g.depthMask) g.depthMask(false);
    shaderOff(p); p.noStroke();

    // ★human65 修正：p5 WEBGL 的立即模式對「同平面、半透明、逐頂點 alpha」的
    //   大面積扇形會出現 Moiré/風車紋。這裡全部改成「定色同心圓 + 深度錯位」：
    //   每一層都是常數 alpha，沒有任何逐頂點漸層，靠層數堆出柔邊。
    const disc = (off, rad, cr, cg, cb, a, blend) => {
      const X = cx + fx * off, Y = cy + fy * off, Z = cz + fz * off;
      p.blendMode(blend);
      p.fill(cr, cg, cb, a * dim);
      p.beginShape(p.TRIANGLES);
      for (let i = 0; i < 56; i++) {
        const a0 = (i / 56) * Math.PI * 2, a1 = ((i + 1) / 56) * Math.PI * 2;
        p.vertex(X, Y, Z);
        p.vertex(X + rx * Math.cos(a0) * rad + ux * Math.sin(a0) * rad,
                 Y + ry * Math.cos(a0) * rad + uy * Math.sin(a0) * rad,
                 Z + uz * Math.sin(a0) * rad);
        p.vertex(X + rx * Math.cos(a1) * rad + ux * Math.sin(a1) * rad,
                 Y + ry * Math.cos(a1) * rad + uy * Math.sin(a1) * rad,
                 Z + uz * Math.sin(a1) * rad);
      }
      p.endShape();
    };

    // 外冠：30 層同心圓，半徑越大 alpha 越低 → 柔和冷光；每層往後錯開 0.18
    const GLOW_N = 24;
    for (let i = GLOW_N - 1; i >= 0; i--) {
      const k = i / (GLOW_N - 1);                    // 0 內圈、1 外圈
      const rad = body * (1.02 + 1.35 * Math.pow(k, 1.6));
      const warm = 1.0 - k;
      const cr = 110 + 138 * warm, cg = 150 + 8 * warm, cb = 205 - 110 * warm;
      const a = (0.55 + 1.65 * warm) * pulse;
      disc(-0.2 - i * 0.16, rad, cr, cg, cb, a, p.ADD);
    }

    // 黑日本體：常數不透明色（避免任何 alpha 漸層）
    disc(0, body, 4, 3, 7, 255, p.BLEND);
    disc(0.12, body * 0.985, 9, 5, 9, 78, p.BLEND);   // 極淡的內盤，讓黑不是死黑

    // 金色細環：用固定色 annular quad，不用逐頂點 alpha
    const ring = (off, rIn, rOut, cr, cg, cb, a, blend) => {
      const X = cx + fx * off, Y = cy + fy * off, Z = cz + fz * off;
      p.blendMode(blend);
      p.fill(cr, cg, cb, a * dim);
      p.beginShape(p.TRIANGLES);
      for (let i = 0; i < 72; i++) {
        const a0 = (i / 72) * Math.PI * 2, a1 = ((i + 1) / 72) * Math.PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        const v = (cc, ss, rr) => p.vertex(
          X + rx * cc * rr + ux * ss * rr,
          Y + ry * cc * rr + uy * ss * rr,
          Z + uz * ss * rr);
        v(c0, s0, rIn); v(c0, s0, rOut); v(c1, s1, rOut);
        v(c0, s0, rIn); v(c1, s1, rOut); v(c1, s1, rIn);
      }
      p.endShape();
    };
    ring(0.35, body * 1.000, body * 1.052, 255, 206, 158, 34, p.ADD);
    ring(0.48, body * 1.010, body * 1.030, 255, 232, 196, 92, p.ADD);
    ring(0.60, body * 0.988, body * 1.006, 255, 246, 220, 52, p.ADD);

    // 鑽石光：幾層常數圓盤
    const da = -0.62, dcs = Math.cos(da), dsn = Math.sin(da);
    const dx = cx + rx * dcs * body + ux * dsn * body;
    const dy = cy + ry * dcs * body + uy * dsn * body;
    const dz = cz + uz * dsn * body;
    for (let i = 0; i < 7; i++) {
      const rr = body * (0.055 + i * 0.026);
      p.blendMode(p.ADD); p.fill(255, 220, 168, (46 - i * 6) * dim);
      p.beginShape(p.TRIANGLES);
      for (let j = 0; j < 24; j++) {
        const a0 = (j / 24) * Math.PI * 2, a1 = ((j + 1) / 24) * Math.PI * 2;
        p.vertex(dx, dy, dz);
        p.vertex(dx + rx * Math.cos(a0) * rr + ux * Math.sin(a0) * rr,
                 dy + ry * Math.cos(a0) * rr + uy * Math.sin(a0) * rr,
                 dz + uz * Math.sin(a0) * rr);
        p.vertex(dx + rx * Math.cos(a1) * rr + ux * Math.sin(a1) * rr,
                 dy + ry * Math.cos(a1) * rr + uy * Math.sin(a1) * rr,
                 dz + uz * Math.sin(a1) * rr);
      }
      p.endShape();
    }
    p.blendMode(p.BLEND);
    if (g && g.depthMask) g.depthMask(true);
  }

  // ==========================================================================
  // ★human61：天空太陽盤（低角度暖陽）＋大氣暈
  //   位置 = SUN_DIR × 142（跟 shader 主光、投影陰影、玻璃反光同一方向）
  //   畫在天空穹頂之後、雲層之前 → 雲會蓋住太陽（正確的遮擋層次）
  // ==========================================================================
  drawSun(p, mode) {
    if (this.env !== "up") return;
    const dim = mode === "glow" ? 0.28 : 1;
    const R = 142;
    const sl = Math.hypot(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z) || 1;
    const sx = SUN_DIR.x / sl * R, sy = SUN_DIR.y / sl * R, sz = SUN_DIR.z / sl * R;
    const eye = this.camEye;
    let fx = eye[0] - sx, fy = eye[1] - sy, fz = eye[2] - sz;
    const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
    let rx = fy, ry = -fx;                            // 公告牌水平右向量
    const rl = Math.hypot(rx, ry) || 1e-6; rx /= rl; ry /= rl;
    const ux = ry * fz, uy = -rx * fz, uz = rx * fy - ry * fx;
    const g = p.drawingContext;
    if (g && g.depthMask) g.depthMask(false);
    shaderOff(p);
    p.noStroke();
    p.blendMode(p.ADD);
    const disc = (rad, cr, cg, cb, a) => {
      p.beginShape(p.TRIANGLE_FAN);
      p.fill(cr, cg, cb, a);
      p.vertex(sx, sy, sz);
      p.fill(cr, cg, cb, 0);
      const SEG = 28;
      for (let i = 0; i <= SEG; i++) {
        const ang = (i / SEG) * Math.PI * 2;
        const dx = Math.cos(ang) * rad, dy = Math.sin(ang) * rad;
        p.vertex(sx + rx * dx + ux * dy,
                 sy + ry * dx + uy * dy,
                 sz + uz * dy);
      }
      p.endShape(p.CLOSE);
    };
    // 三層：大氣暈 → 日冕 → 白熱核心（post bloom 會再把核心暈開）
    disc(20.0, 255, 118, 64, 12 * dim);
    disc(9.0, 255, 158, 86, 26 * dim);
    disc(4.6, 255, 208, 142, 58 * dim);
    disc(2.4, 255, 244, 214, 145 * dim);
    p.blendMode(p.BLEND);
    if (g && g.depthMask) g.depthMask(true);
  }

  // ==========================================================================
  // 逆世界：高空緩移的暗紅雲層（壓扁橢圓、慢速環繞）—— 閃電時被照亮
  //   depthMask 關掉 → 雲不寫深度，後畫的枯樹/生物能正確蓋在雲前面
  // ==========================================================================
  drawClouds(p, mode, t, fl) {
    if (!this.clouds) {                               // 第一次畫時才建（懶人建構）
      let seed = 909;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      this.clouds = [];
      // ★human65：把雲從「一顆圓餅」改成「一團多球」的風暴積雲。
      //   每朵 3~5 個 billboard 軟球，重疊成有厚度、有暗底的雲團；
      //   低層靠近地平線，高層拉出風暴的垂直尺度。
      for (let k = 0; k < 18; k++) {
        const a = rnd() * 6.28;
        const r = 18 + rnd() * 46;
        const z = 8 + rnd() * 15;
        const sz = 11 + rnd() * 15;
        const puffs = [];
        const np = 4 + ((rnd() * 4) | 0);
        for (let j = 0; j < np; j++) {
          puffs.push({
            dx: (rnd() - 0.5) * sz * 1.55,
            dy: (rnd() - 0.5) * sz * 0.78,
            dz: (rnd() - 0.5) * sz * 0.36,
            rr: sz * (0.26 + rnd() * 0.42),
            al: 0.52 + rnd() * 0.44,
            ph: rnd() * 6.28,
          });
        }
        this.clouds.push({
          a, r, z, sz, spd: 0.003 + rnd() * 0.006,
          ph: rnd() * 6.28, al: 58 + rnd() * 50, puffs,
          lit: rnd(),
        });
      }
      // ★human65：固定雲帶 —— 隨機雲很容易全部落在鏡頭外或山後。
      //   在預設視角的正前方（az≈-2.09）掛幾團低層風暴雲，讓天空有可讀的形狀；
      //   其中一團刻意壓在黑日下緣，形成「黑日從雲裡升起」的構圖。
      const bank = (a, r, z, sz, al, np = 5) => {
        const puffs = [];
        for (let j = 0; j < np; j++) {
          puffs.push({
            dx: (rnd() - 0.5) * sz * 1.70,
            dy: (rnd() - 0.5) * sz * 0.92,
            dz: (rnd() - 0.5) * sz * 0.40,
            rr: sz * (0.20 + rnd() * 0.42),
            al: 0.58 + rnd() * 0.42,
            ph: rnd() * 6.28,
          });
        }
        this.clouds.push({
          a, r, z, sz, spd: 0.0012 + rnd() * 0.0018,
          ph: rnd() * 6.28, al, puffs, lit: rnd(),
        });
      };
      bank(ECLIPSE.az + 0.04, 88, 12.0, 19, 76, 10);   // 黑日下緣的雲帶
      bank(ECLIPSE.az - 0.25, 70, 16.0, 21, 68, 9);    // 右側大團
      bank(ECLIPSE.az + 0.34, 54, 14.0, 17, 62, 8);    // 左側小團
      bank(-2.62, 62, 12.5, 20, 66, 9);                // 左地平線
      bank(2.10, 74, 15.0, 22, 60, 8);                 // 右地平線（鏡頭轉向時有戲）

      // 兩三片固定薄幕：刻意掛在日蝕方位，讓黑日被雲帶切過（不是一顆貼紙）
      this.veils = [];
      for (let k = 0; k < 3; k++) {
        this.veils.push({
          a: ECLIPSE.az + (k - 1) * 0.105 + (rnd() - 0.5) * 0.035,
          r: 62 + k * 8 + rnd() * 5,
          z: 13 + rnd() * 7,
          sz: 14 + rnd() * 10, al: 12 + rnd() * 12,
          ph: rnd() * 6.28, spd: 0.0015 + rnd() * 0.002,
        });
      }
      // 高空薄雲（更高、更大、更淡）→ 天空有第二層尺度
      this.highClouds = [];
      for (let k = 0; k < 10; k++) {
        this.highClouds.push({
          a: rnd() * 6.28, r: 20 + rnd() * 40, z: 28 + rnd() * 16,
          sz: 22 + rnd() * 30, spd: 0.0015 + rnd() * 0.003,
          ph: rnd() * 6.28, al: 18 + rnd() * 30,
        });
      }
    }
    const dim = mode === "glow" ? 0.35 : 1;
    const eye = this.camEye;
    const g = p.drawingContext;
    if (g && g.depthMask) g.depthMask(false);
    shaderOff(p);
    p.noStroke();

    const basis = (cx, cy, cz) => {
      let fx = eye[0] - cx, fy = eye[1] - cy, fz = eye[2] - cz;
      const d = Math.hypot(fx, fy, fz) || 1;
      fx /= d; fy /= d; fz /= d;
      let rx = fy, ry = -fx;
      const rl = Math.hypot(rx, ry) || 1e-6;
      rx /= rl; ry /= rl;
      return [rx, ry, ry * fz, -rx * fz, rx * fy - ry * fx];
    };
    // 一個柔邊、壓扁的 billboard 雲球；中心 alpha → 邊緣 0
    const puff = (cx, cy, cz, rr, cr, cg, cb, al, seg = 16, squash = 0.56) => {
      const [rx, ry, ux, uy, uz] = basis(cx, cy, cz);
      // 用 12 層「常數色同心橢圓」堆出柔邊；不用逐頂點 alpha（避免 p5 的大面積接縫）
      const N = 12;
      for (let j = 0; j < N; j++) {
        const t = j / (N - 1);                         // 0 外圈、1 內圈
        const layerR = rr * (1.0 - 0.68 * t);
        const layerA = al * (0.10 + 0.90 * t) / N * 1.55;
        if (layerA < 0.3) continue;
        p.fill(cr, cg, cb, Math.min(160, layerA));
        p.beginShape(p.TRIANGLES);
        for (let i = 0; i < seg; i++) {
          const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
          const r0 = layerR * (0.92 + 0.08 * Math.sin(a0 * 3 + 1.7));
          const r1 = layerR * (0.92 + 0.08 * Math.sin(a1 * 3 + 1.7));
          const c0 = Math.cos(a0) * r0, s0 = Math.sin(a0) * r0 * squash;
          const c1 = Math.cos(a1) * r1, s1 = Math.sin(a1) * r1 * squash;
          p.vertex(cx, cy, cz);
          p.vertex(cx + rx * c0 + ux * s0, cy + ry * c0 + uy * s0, cz + uz * s0);
          p.vertex(cx + rx * c1 + ux * s1, cy + ry * c1 + uy * s1, cz + uz * s1);
        }
        p.endShape();
      }
    };

    // ---- 高空薄雲（先畫遠的，低層雲再壓上來）----
    p.blendMode(p.BLEND);
    for (const c of this.highClouds) {
      const a = c.a + t * c.spd;
      const cx = Math.cos(a) * c.r, cy = Math.sin(a) * c.r;
      const cz = c.z + Math.sin(t * 0.06 + c.ph) * 1.3;
      const cr = Math.min(255, (78 + 120 * fl) * dim);
      const cg = Math.min(255, (34 + 78 * fl) * dim);
      const cb = Math.min(255, (34 + 96 * fl) * dim);
      puff(cx, cy, cz, c.sz, cr, cg, cb,
           Math.min(70, c.al * (0.70 + 0.55 * fl)), 14, 0.28);
    }

    // ---- 低層風暴積雲：暗底（暗紅/炭黑）----
    for (const c of this.clouds) {
      const a = c.a + t * c.spd;
      const cx0 = Math.cos(a) * c.r, cy0 = Math.sin(a) * c.r;
      const cz0 = c.z + Math.sin(t * 0.10 + c.ph) * 0.9;
      const [rx, ry, ux, uy, uz] = basis(cx0, cy0, cz0);
      const cr = Math.min(255, (27 + 200 * fl) * dim);
      const cg = Math.min(255, (12 + 178 * fl) * dim);
      const cb = Math.min(255, (16 + 184 * fl) * dim);
      for (const q of c.puffs) {
        const wob = 0.10 * Math.sin(t * 0.22 + q.ph);
        const px = cx0 + rx * (q.dx + wob * q.rr) + ux * q.dy;
        const py = cy0 + ry * (q.dx + wob * q.rr) + uy * q.dy;
        const pz = cz0 + q.dz + uz * q.dy;
        puff(px, py, pz, q.rr, cr, cg, cb,
             Math.min(125, c.al * q.al * (0.72 + 0.55 * fl)), 16, 0.58);
      }
    }

    // ---- 日蝕前的薄幕：稍微壓暗黑日邊緣，讓它像被大氣/雲切過 ----
    for (const v of this.veils) {
      const a = v.a + t * v.spd;
      const cx = Math.cos(a) * v.r, cy = Math.sin(a) * v.r;
      const cz = v.z + Math.sin(t * 0.08 + v.ph) * 1.2;
      const dark = Math.min(255, (18 + 40 * fl) * dim);
      puff(cx, cy, cz, v.sz, dark, dark * 0.55, dark * 0.62,
           Math.min(55, v.al * (0.75 + 0.5 * fl)), 18, 0.22);
    }

    // ---- 被日蝕/閃電照亮的雲緣：加色的小內暈（不改變雲的剪影，只提亮受光面）----
    p.blendMode(p.ADD);
    for (const c of this.clouds) {
      const a = c.a + t * c.spd;
      const cx0 = Math.cos(a) * c.r, cy0 = Math.sin(a) * c.r;
      const cz0 = c.z + Math.sin(t * 0.10 + c.ph) * 0.9;
      for (const q of c.puffs) {
        const litA = (11 + 20 * fl + 5 * Math.sin(t * 0.4 + q.ph)) * dim;
        if (litA <= 1) continue;
        const cr = Math.min(255, (220 + 35 * fl) * dim);
        const cg = Math.min(255, (124 + 80 * fl) * dim);
        const cb = Math.min(255, (88 + 118 * fl) * dim);
        const px = cx0 + q.dx * 0.82;
        const py = cy0 + q.dy * 0.82;
        const pz = cz0 + q.dz * 0.82 + 0.60;
        puff(px, py, pz, q.rr * 0.58, cr, cg, cb, litA, 12, 0.52);
        // 受光面的小突起：讓雲團有「花椰菜」顆粒，而不是一整塊柔邊貼紙
        puff(px + q.rr * 0.16, py + q.rr * 0.34, pz + q.rr * 0.10,
             q.rr * 0.30, 255, 166, 112, litA * 0.85, 10, 0.46);
      }
    }
    p.blendMode(p.BLEND);
    if (g && g.depthMask) g.depthMask(true);
  }

  // ==========================================================================
  // 貼地霧團：朝向鏡頭的軟圓盤（公告牌），沿地面緩飄 —— 兩種環境都用
  //   比霧色稍亮一點才有「團」的感覺；畫在實體之後 → 正確疊在遠景上
  // ==========================================================================
  drawMist(p, mode, t, fl) {
    if (!this.mists) {                                // 第一次畫時才建
      let seed = 555;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      this.mists = [];
      for (let k = 0; k < 11; k++) {
        this.mists.push({
          x: (rnd() - 0.5) * 80, y: (rnd() - 0.5) * 80,
          z: -10.4 + rnd() * 2.6, r: 7 + rnd() * 12,
          al: 34 + rnd() * 30, ph: rnd() * 6.28,
        });
      }
    }
    const eye = this.camEye;
    const hz = envHazeRGB(this.env, mode === "glow", fl);
    const dim = mode === "glow" ? 0.5 : 1;
    const mr = Math.min(255, hz[0] * 1.35 * dim),
          mg = Math.min(255, hz[1] * 1.35 * dim),
          mb = Math.min(255, hz[2] * 1.35 * dim);
    const g = p.drawingContext;
    if (g && g.depthMask) g.depthMask(false);
    shaderOff(p);
    p.noStroke();
    for (const m of this.mists) {
      const mx = m.x + Math.sin(t * 0.05 + m.ph) * 2.5;
      const my = m.y + Math.cos(t * 0.04 + m.ph * 1.7) * 2.5;
      let fx = eye[0] - mx, fy = eye[1] - my, fz = eye[2] - m.z;
      const d = Math.hypot(fx, fy, fz) || 1;
      fx /= d; fy /= d; fz /= d;
      let rx = fy, ry = -fx;
      const rl = Math.hypot(rx, ry) || 1e-6;
      rx /= rl; ry /= rl;
      const ux = ry * fz, uy = -rx * fz, uz = rx * fy - ry * fx;
      // 定色同心層 → 沒有逐頂點 alpha 的大面積接縫；霧團邊緣不再出現蕾絲圈
      const N = 10;
      for (let j = 0; j < N; j++) {
        const k = j / (N - 1);
        const rad = m.r * (1.0 - 0.64 * k);
        const a = m.al * (0.08 + 0.92 * k) / N * 1.65;
        if (a < 0.4) continue;
        p.beginShape(p.TRIANGLES);
        p.fill(mr, mg, mb, a);
        for (let i = 0; i < 18; i++) {
          const a0 = (i / 18) * Math.PI * 2, a1 = ((i + 1) / 18) * Math.PI * 2;
          const r0 = rad * (0.8 + 0.2 * Math.sin(a0 * 3 + m.ph));
          const r1 = rad * (0.8 + 0.2 * Math.sin(a1 * 3 + m.ph));
          const c0 = Math.cos(a0) * r0, s0 = Math.sin(a0) * r0 * 0.60;
          const c1 = Math.cos(a1) * r1, s1 = Math.sin(a1) * r1 * 0.60;
          p.vertex(mx, my, m.z);
          p.vertex(mx + rx * c0 + ux * s0, my + ry * c0 + uy * s0, m.z + uz * s0);
          p.vertex(mx + rx * c1 + ux * s1, my + ry * c1 + uy * s1, m.z + uz * s1);
        }
        p.endShape();
      }
    }
    if (g && g.depthMask) g.depthMask(true);
  }

  // ==========================================================================
  // ★human65：生物背光暈 —— 讓巨大薄翼從紅土背景浮起來，而不是貼紙
  //   定色同心圓 + 加色混合；畫在實體前，所以只會在輪廓外留下冷光。
  // ==========================================================================
  drawAura(p, t) {
    const P = this.pose, eye = this.camEye;
    const cx = P.x, cy = P.y, cz = P.z + 0.15;
    let fx = eye[0] - cx, fy = eye[1] - cy, fz = eye[2] - cz;
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl; fy /= fl; fz /= fl;
    let rx = fy, ry = -fx;
    const rl = Math.hypot(rx, ry) || 1e-6;
    rx /= rl; ry /= rl;
    const ux = ry * fz, uy = -rx * fz, uz = rx * fy - ry * fx;
    const g = p.drawingContext;
    if (g && g.depthMask) g.depthMask(false);
    shaderOff(p);
    p.noStroke();
    p.blendMode(p.ADD);
    const N = 22;
    for (let i = N - 1; i >= 0; i--) {
      const k = i / (N - 1);                         // 0 內圈、1 外圈
      const rad = 3.0 + 5.2 * k;
      const a = (0.9 + 2.1 * (1.0 - k)) * (0.94 + 0.06 * Math.sin(t * 0.23));
      const cr = 24 + 22 * (1.0 - k), cg = 62 + 26 * (1.0 - k), cb = 118 + 34 * (1.0 - k);
      // 每層稍微挪向鏡頭，避免同平面的 alpha 疊出接縫
      const X = cx + fx * (k * 0.25), Y = cy + fy * (k * 0.25), Z = cz + fz * (k * 0.25);
      p.fill(cr, cg, cb, a);
      p.beginShape(p.TRIANGLES);
      for (let j = 0; j < 40; j++) {
        const a0 = (j / 40) * Math.PI * 2, a1 = ((j + 1) / 40) * Math.PI * 2;
        p.vertex(X, Y, Z);
        p.vertex(X + rx * Math.cos(a0) * rad + ux * Math.sin(a0) * rad * 0.84,
                 Y + ry * Math.cos(a0) * rad + uy * Math.sin(a0) * rad * 0.84,
                 Z + uz * Math.sin(a0) * rad * 0.84);
        p.vertex(X + rx * Math.cos(a1) * rad + ux * Math.sin(a1) * rad * 0.84,
                 Y + ry * Math.cos(a1) * rad + uy * Math.sin(a1) * rad * 0.84,
                 Z + uz * Math.sin(a1) * rad * 0.84);
      }
      p.endShape();
    }
    p.blendMode(p.BLEND);
    if (g && g.depthMask) g.depthMask(true);
  }

  // ==========================================================================
  // 接地陰影：每個投射物（樹/巖/巨影）+ 兩隻生物腳下的柔軟暗斑
  //   貼著地形的壓扁圓盤（每圈頂點都重新貼 floorZ → 跨在沙丘斜面上也不浮空）
  //   畫在實體之後、霧團之前 → 疊在地面正確、又被霧遠遠吃掉
  // ==========================================================================
  drawContactShadows(p, mode, walkers, t = 0) {
    const ws = walkers ? (Array.isArray(walkers) ? walkers : [walkers]) : [];
    const dim = mode === "glow" ? 0.35 : 1;     // 純發光模式：陰影也壓淡
    const g = p.drawingContext;
    if (g && g.depthMask) g.depthMask(false);   // 不寫深度 → 不會擋到後畫的霧
    shaderOff(p);
    p.noStroke();
    // 一塊「柔邊」暗斑：中心不透明 → 邊緣 0 的徑向漸層
    //   （舊版四圈同 alpha 疊加，最外圈仍有 a×0.15 硬切到 0 → 海床看得見一圈圈圓環痕）
    const blob = (cx, cy, r, a) => {
      const SEG2 = 16;
      p.beginShape(p.TRIANGLE_FAN);
      p.fill(0, 0, 0, a * dim);                     // 中心濃
      p.vertex(cx, cy, this.floorZ(cx, cy) + 0.07);
      p.fill(0, 0, 0, 0);                           // 邊緣 0 → 完全羽化，無可見圓邊
      for (let i = 0; i <= SEG2; i++) {
        const ang = (i / SEG2) * Math.PI * 2;
        const x = cx + Math.cos(ang) * r, y = cy + Math.sin(ang) * r;
        p.vertex(x, y, this.floorZ(x, y) + 0.07);
      }
      p.endShape();
    };
    // 靜態投射物（建造時收集的清單）
    for (const s of this.shadows) blob(s.x, s.y, s.r, s.a);

    // ★human61：低角度太陽的投影長影（只逆世界；深海是頂光 → 用接地暗斑即可）
    //   影子方向 = 背光方向（-SUN_DIR 的水平分量），長度 = 高度 / 太陽仰角（上限 16 防爆走）
    //   用一串柔邊 blob 疊成「長條軟影」→ 樹/岩石不再像漂浮的貼紙
    const hx = -SUN_DIR.x, hy = -SUN_DIR.y;
    const hl = Math.hypot(hx, hy) || 1;
    const sux = hx / hl, suy = hy / hl;
    if (this.env === "up") {
      for (const s of this.shadows) {
        const h = s.h || s.r * 0.9;
        const len = Math.min(h / Math.max(SUN_DIR.z, 0.12) * 0.80, 16);
        for (let i = 1; i <= 5; i++) {
          const f = i / 5;
          blob(s.x + sux * len * f, s.y + suy * len * f,
               s.r * (0.75 + 0.55 * f), s.a * 0.32 * (1 - f * 0.60));
        }
      }
    }

    // 利維坦：離地越高 → 陰影越大越淡（懸浮感）
    //   提強（105→140 底、下限 25→40）：深海懸浮時 lift 大，舊參數掉到 25 幾乎看不見 → 沒有接地感
    const P = this.pose;
    const lift = Math.max(0, P.z - this.floorZ(P.x, P.y));
    blob(P.x, P.y, 3.4 + lift * 0.32, Math.max(40, 140 - lift * 6));
    // ★human61：主體的投影方向（往背光側偏移 → 懸浮也有明確光源）
    if (this.env === "up") {
      const off = Math.min(lift * 0.8, 4.5);
      blob(P.x + sux * off, P.y + suy * off,
           3.4 + lift * 0.34, Math.max(24, 80 - lift * 3.5));
    }
    // ★human62：觸手尖的接地暗斑（只畫靠近地面的梢部 → 長觸手不再像飄在空中）
    if (this.tentacles && this.tentacleDefs && this.tentacleDefs.length) {
      const F = this.poseFrame(t);
      for (const d of this.tentacleDefs) {
        const i = d.segs * 3;
        const lx = d.path[i], ly = d.path[i + 1], lz = d.path[i + 2];
        const wx = F.T[0] + F.R[0] * lx + F.R[1] * ly + F.R[2] * lz;
        const wy = F.T[1] + F.R[3] * lx + F.R[4] * ly + F.R[5] * lz;
        const wz = F.T[2] + F.R[6] * lx + F.R[7] * ly + F.R[8] * lz;
        const h = wz - this.floorZ(wx, wy);
        if (h > 3.0) continue;
        const k = Math.max(0, 1 - h / 3.0);
        blob(wx, wy, 0.35 + 0.55 * k, 85 * k);
      }
    }
    // 地行獸：貼地小暗斑（吞食中會跟著縮小，最後消失）
    for (const w of ws) {
      if (w.eaten) continue;
      const sc = w.swallow ? Math.max(0.1, 1 - (w.swallow.t / w.swallow.dur) * 0.9) : 1;
      blob(w.x, w.y, 1.9 * sc, 115 * sc);
      if (this.env === "up") blob(w.x + sux * 0.45, w.y + suy * 0.45, 1.7 * sc, 55 * sc);
    }
    // ★human63：閃電打地瞬間的冷白接地光（畫在地面之後才不會被地形蓋掉）
    if (this.env === "up" && this.bolt && this.bolt.life > 0 && this.bolt.strike) {
      const k = Math.max(0, Math.min(1, this.bolt.life / 0.20)) * Math.min(1, (this.flash || 0) * 1.6);
      if (k > 0.02) {
        const s = this.bolt.strike, R = 2.6;
        p.blendMode(p.ADD);
        p.beginShape(p.TRIANGLE_FAN);
        p.fill(205, 225, 255, 105 * k);
        p.vertex(s[0], s[1], this.floorZ(s[0], s[1]) + 0.10);
        p.fill(120, 155, 255, 0);
        for (let i = 0; i <= 18; i++) {
          const a = (i / 18) * Math.PI * 2;
          const x = s[0] + Math.cos(a) * R, y = s[1] + Math.sin(a) * R;
          p.vertex(x, y, this.floorZ(x, y) + 0.10);
        }
        p.endShape();
        p.blendMode(p.BLEND);
      }
    }
    if (g && g.depthMask) g.depthMask(true);
  }

  // ==========================================================================
  // 閃電實體：打閃瞬間從雲底劈到地面的折線電光（主幹 + 分叉）
  //   亮度跟著 flashV 衰減；用「相機距離 × 係數」換算線寬（WEBGL 線寬是世界單位）
  //   depthMask 關掉 → 電光疊在所有實體上（閃電本來就最亮、蓋過一切）
  // ==========================================================================
  // 中點位移：把一條線段遞迴折成有粗有細的自然閃電路徑
  //   amp 逐層 ×0.55；z 保持單調往下，避免往回勾成「閃電毛毛蟲」
  jagPath(a, b, amp, levels, rnd) {
    let pts = [a.slice(), b.slice()];
    for (let l = 0; l < levels; l++) {
      const out = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const p = pts[i], q = pts[i + 1];
        const mid = [
          (p[0] + q[0]) * 0.5 + (rnd() - 0.5) * amp,
          (p[1] + q[1]) * 0.5 + (rnd() - 0.5) * amp,
          (p[2] + q[2]) * 0.5 + (rnd() - 0.5) * amp * 0.35,
        ];
        const zlo = Math.min(p[2], q[2]), zhi = Math.max(p[2], q[2]);
        mid[2] = Math.max(zlo, Math.min(zhi, mid[2]));
        out.push(mid, q);
      }
      pts = out;
      amp *= 0.55;
    }
    return pts;
  }

  drawBolt(p, mode, fl) {
    // 偵測「亮起瞬間」（fl 從低跳到 >0.4）→ 重建一條新的閃電樹
    if (fl > 0.4 && this.prevFlash <= 0.4) {
      let seed = (Math.random() * 1e9) | 0;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      // ?bolt=x,y 指定劈落位置（除錯用）；預設落在鏡頭前方視野內，避免劈在背後看不到
      const camFwdA = Math.atan2(this.camTarget[1] - this.camEye[1],
                                 this.camTarget[0] - this.camEye[0]);
      const ang = camFwdA + (Math.random() - 0.5) * 1.10;
      const rad = 26 + Math.random() * 30;
      const bx = this.forcedBolt ? this.forcedBolt.x : this.camTarget[0] + Math.cos(ang) * rad;
      const by = this.forcedBolt ? this.forcedBolt.y : this.camTarget[1] + Math.sin(ang) * rad;
      const zTop = 15 + rnd() * 6;
      const gx = bx + (rnd() - 0.5) * 6;
      const gy = by + (rnd() - 0.5) * 6;
      const gz = this.floorZ(gx, gy) + 0.55;
      // 主通道：5 層中點位移 → 32 段；上粗下細（w0 1.0 → w1 0.62）
      const main = this.jagPath([bx, by, zTop], [gx, gy, gz], 3.6, 5, rnd);
      const lines = [{ pts: main, w0: 1.00, w1: 0.62 }];
      // 分叉：從主幹上/中段長出，帶 1 層子分叉；不全部落地
      const addBranch = (start, dirA, len, depth, w0) => {
        const end = [
          start[0] + Math.cos(dirA) * len,
          start[1] + Math.sin(dirA) * len,
          start[2] - (len * 0.42 + rnd() * 2.2),
        ];
        end[2] = Math.max(this.floorZ(end[0], end[1]) + 0.35, end[2]);
        const bp = this.jagPath(start, end, Math.max(0.55, len * 0.20), 3, rnd);
        for (const pt of bp) pt[2] = Math.max(this.floorZ(pt[0], pt[1]) + 0.30, pt[2]);
        lines.push({ pts: bp, w0, w1: w0 * 0.28 });
        if (depth > 0 && rnd() < 0.78) {
          const from = bp[1 + ((rnd() * (bp.length - 3)) | 0)];
          addBranch(from, dirA + (rnd() - 0.5) * 1.7, len * 0.56, depth - 1, w0 * 0.55);
        }
      };
      const nb = 5 + ((rnd() * 3) | 0);
      for (let b = 0; b < nb; b++) {
        const from = main[2 + ((rnd() * (main.length * 0.48)) | 0)];
        addBranch(from, rnd() * Math.PI * 2, 4.5 + rnd() * 7.5, 1, 0.65 + rnd() * 0.17);
      }
      this.bolt = { lines, life: 0.20, top: [bx, by, zTop], strike: [gx, gy, gz] };
    }
    this.prevFlash = fl;
    if (!this.bolt || this.bolt.life <= 0) return;
    this.bolt.life -= 0.016;
    const lifeK = Math.max(0, this.bolt.life / 0.20);
    const a = Math.min(1, fl * 1.5) * lifeK;
    if (a < 0.01) return;
    const eye = this.camEye;
    const baseW = this.camDist * 0.0058;               // 世界寬度；再乘距離 → 螢幕寬度不因透視下寬上窄
    const g = p.drawingContext;
    if (g && g.depthMask) g.depthMask(false);
    shaderOff(p);
    p.noStroke();
    // 一條線 = 世界空間的三角形緞帶；寬度沿路徑上粗下細
    const drawRibbon = (line, col, alpha, widthMul) => {
      const pts = line.pts, n = pts.length;
      p.beginShape(p.TRIANGLE_STRIP);
      for (let i = 0; i < n; i++) {
        const p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(n - 1, i + 1)];
        const tx = p1[0] - p0[0], ty = p1[1] - p0[1], tz = p1[2] - p0[2];
        const vx = eye[0] - pts[i][0], vy = eye[1] - pts[i][1], vz = eye[2] - pts[i][2];
        let px = ty * vz - tz * vy, py = tz * vx - tx * vz, pz = tx * vy - ty * vx;
        const pl = Math.hypot(px, py, pz) || 1e-6;
        px /= pl; py /= pl; pz /= pl;
        const s = i / Math.max(1, n - 1);
        const wf = line.w0 + (line.w1 - line.w0) * s;
        const d = Math.hypot(vx, vy, vz);
        const w = baseW * (d / this.camDist) * wf * widthMul;
        const edge = 0.66 + 0.34 * (1 - s);            // 上亮下淡（不是等寬白管）
        p.fill(col[0], col[1], col[2], alpha * edge);
        p.vertex(pts[i][0] + px * w, pts[i][1] + py * w, pts[i][2] + pz * w);
        p.fill(col[0], col[1], col[2], alpha * edge);
        p.vertex(pts[i][0] - px * w, pts[i][1] - py * w, pts[i][2] - pz * w);
      }
      p.endShape();
    };
    // 三層：藍白電暈 → 內暈 → 白熱核心（不是紅霓虹管）
    p.blendMode(p.ADD);
    for (const line of this.bolt.lines) drawRibbon(line, [62, 95, 245], 34 * a, 4.8);
    for (const line of this.bolt.lines) drawRibbon(line, [115, 160, 255], 52 * a, 2.7);
    for (const line of this.bolt.lines) drawRibbon(line, [198, 220, 255], 82 * a, 1.35);
    p.blendMode(p.BLEND);
    for (const line of this.bolt.lines) drawRibbon(line, [255, 253, 245], 238 * a, 0.62);
    // 雲底局部冷光：讓雷電不是憑空出現的一條白線
    const top = this.bolt.top;
    if (top) {
      let fx = eye[0] - top[0], fy = eye[1] - top[1], fz = eye[2] - top[2];
      const fl = Math.hypot(fx, fy, fz) || 1;
      fx /= fl; fy /= fl; fz /= fl;
      let rx = fy, ry = -fx;
      const rl = Math.hypot(rx, ry) || 1e-6;
      rx /= rl; ry /= rl;
      const ux = ry * fz, uy = -rx * fz, uz = rx * fy - ry * fx;
      p.blendMode(p.ADD);
      // 單一 fan：中心有 alpha、邊緣 alpha=0，頂點內插成柔邊（多圈疊加會出現靶心環）
      const R = 5.5 + 2.5 * a;
      p.beginShape(p.TRIANGLE_FAN);
      p.fill(135, 175, 255, 30 * a);
      p.vertex(top[0], top[1], top[2]);
      p.fill(135, 175, 255, 0);
      for (let i = 0; i <= 24; i++) {
        const th = (i / 24) * Math.PI * 2;
        const cs = Math.cos(th) * R, sn = Math.sin(th) * R;
        p.vertex(top[0] + rx * cs + ux * sn,
                 top[1] + ry * cs + uy * sn,
                 top[2] + uz * sn);
      }
      p.endShape();
      p.blendMode(p.BLEND);
    }
    if (g && g.depthMask) g.depthMask(true);
  }

  // ==========================================================================
  // 深海底光：海床上緩移的柔亮光斑（模擬上方透下的散射光在沙丘上游走）
  //   貼地壓扁圓盤、每圈貼 floorZ；緩慢漂移 + 明暗呼吸 → 海床不再是一片死平
  // ==========================================================================
  drawCaustics(p, mode, t) {
    if (!this.caustics) {
      let seed = 31415;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      this.caustics = [];
      for (let k = 0; k < 10; k++) {
        this.caustics.push({
          x: (rnd() - 0.5) * 70, y: (rnd() - 0.5) * 70,
          r: 3.5 + rnd() * 5.5, ph: rnd() * 6.28,
          sp: 0.05 + rnd() * 0.08, br: 0.6 + rnd() * 0.4,
        });
      }
    }
    const dim = mode === "glow" ? 0.4 : 1;
    const g = p.drawingContext;
    if (g && g.depthMask) g.depthMask(false);
    shaderOff(p);
    p.noStroke();
    for (const c of this.caustics) {
      const cx = c.x + Math.sin(t * c.sp + c.ph) * 3.5;
      const cy = c.y + Math.cos(t * c.sp * 0.7 + c.ph * 1.6) * 3.5;
      const breathe = 0.62 + 0.38 * Math.sin(t * 0.5 + c.ph * 2);  // 明暗呼吸
      const a = 26 * breathe * c.br * dim;
      // ★中心亮→邊緣透明的徑向漸層（舊版整片同一 alpha ＝ 生硬多邊形亮片貼在地上）
      p.beginShape(p.TRIANGLE_FAN);
      p.fill(120, 190, 235, a);
      p.vertex(cx, cy, this.floorZ(cx, cy) + 0.09);
      for (let i = 0; i <= 16; i++) {
        const ang = (i / 16) * Math.PI * 2;
        const rr = c.r * (0.8 + 0.2 * Math.sin(ang * 3 + c.ph));   // 邊緣不規則
        const x = cx + Math.cos(ang) * rr, y = cy + Math.sin(ang) * rr;
        p.fill(120, 190, 235, 0);                                  // 邊緣全透明 → 柔和光斑
        p.vertex(x, y, this.floorZ(x, y) + 0.09);
      }
      p.endShape();
    }
    if (g && g.depthMask) g.depthMask(true);
  }

  // ==========================================================================
  // 深海光柱：高處透下的柔和光帶（鏡頭朝向的直立公告牌、頂端緩擺、上亮下淡）
  //   不寫深度 → 實體仍然正確遮擋；遠的沉進霧色
  // ==========================================================================
  drawRays(p, mode, t) {
    if (!this.rays) {
      let seed = 888;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      this.rays = [];
      for (let k = 0; k < 6; k++) {
        const ang = rnd() * 6.28, rad = 6 + rnd() * 30;
        this.rays.push({
          x: Math.cos(ang) * rad, y: Math.sin(ang) * rad,
          w: 2.5 + rnd() * 4, ph: rnd() * 6.28,
          lean: 1.5 + rnd() * 2.5, sp: 0.10 + rnd() * 0.08,
        });
      }
    }
    const eye = this.camEye;
    const up = this.env === "up";                      // 逆世界：穿雲而出的暖紅光柱
    const fog = envFogRGB(this.env, mode === "glow", 0);
    const dim = mode === "glow" ? 0.5 : 1;             // 純發光模式壓暗
    const g = p.drawingContext;
    if (g && g.depthMask) g.depthMask(false);
    shaderOff(p);
    p.noStroke();
    for (const r of this.rays) {
      // 直立公告牌：水平右向量 = 讓直立平面朝向鏡頭
      let fx = eye[0] - r.x, fy = eye[1] - r.y;
      const fl2 = Math.hypot(fx, fy) || 1;
      fx /= fl2; fy /= fl2;
      const rx = fy, ry = -fx;
      const sw = Math.sin(t * r.sp + r.ph) * r.lean;   // 頂端搖擺
      const d = Math.hypot(r.x - eye[0], r.y - eye[1], 3 - eye[2]);
      const k = this.fogK(d);
      // 光柱色：深海＝蒼白藍光；逆世界＝風暴縫隙暖紅光（human62 降低灰霧感）
      const r0 = up ? 255 : 160, r1 = up ? 132 : 205, r2 = up ? 72 : 255;
      const cr = Math.min(255, (r0 + (fog[0] * 255 - r0) * k) * dim);
      const cg = Math.min(255, (r1 + (fog[1] * 255 - r1) * k) * dim);
      const cb = Math.min(255, (r2 + (fog[2] * 255 - r2) * k) * dim);
      const bz = up ? this.floorZ(r.x, r.y) + 0.4 : -11.5;   // 下端：up 落在起伏地面上
      const flick = 0.72 + 0.28 * Math.sin(t * 0.7 + r.ph * 2.3);  // 緩慢呼吸，避免像固定灰帶
      // ★7 欄水平漸層：中心亮、兩側透明 → 柔和光柱
      const COLS = 7;
      p.beginShape(p.TRIANGLE_STRIP);
      for (let i = 0; i < COLS; i++) {
        const u = -1 + (2 * i) / (COLS - 1);
        const f = Math.pow(Math.max(0, 1 - Math.abs(u)), 1.35);   // 水平軟邊衰減
        p.fill(cr, cg, cb, (up ? 58 : 48) * f * flick);        // 上端：柔亮（95→58，不再壓過場景）
        p.vertex(r.x + rx * (sw + u * r.w * 0.3), r.y + ry * (sw + u * r.w * 0.3), 26);
        p.fill(cr, cg, cb, 3 * f * flick);                     // 下端：淡出
        p.vertex(r.x + rx * (u * r.w * 0.5), r.y + ry * (u * r.w * 0.5), bz);
      }
      p.endShape();
    }
    if (g && g.depthMask) g.depthMask(true);
  }

  // 逆世界專用：巨影背後的紅色風暴光暈
  //   畫法 = 螢幕朝向的同心圓盤（公告牌），疊 3 層外淡內亮 → 偽徑向漸層；
  //   顏色先按距離霧往天空色沉（遠看是暗紅餘燼，不會像貼紙一樣突兀）
  drawStormGlow(p, mode, t) {
    const g = this.stormGlow;
    if (!g) return;
    const eye = this.camEye;
    // 公告牌基底：法線 = 光暈 → 攝影機；右/上向量算法跟海洋雪一致
    let fx = eye[0] - g.x, fy = eye[1] - g.y, fz = eye[2] - g.z;
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl; fy /= fl; fz /= fl;
    let rx = fy, ry = -fx;                        // cross(法線, 世界上方 z)
    const rl = Math.hypot(rx, ry) || 1e-6;
    rx /= rl; ry /= rl;
    const ux = ry * fz, uy = -rx * fz, uz = rx * fy - ry * fx;   // cross(右, 法線)

    // 霧化：光暈比實體耐霧一點（0.75 折扣）→ 紅光仍能透出來
    const k = this.fogK(fl) * 0.75;
    const bg = envFogRGB(this.env, mode === "glow", this.flash || 0);
    const sink = c => [0, 1, 2].map(i => c[i] * (1 - k) + bg[i] * k);

    shaderOff(p);
    p.noStroke();
    const pulse = 0.92 + 0.08 * Math.sin(t * 0.9);       // 緩慢呼吸，像風暴在悶燒
    // 多層同心圓疊加：每層只加一點透明度 → 合成後是平滑的徑向漸層（層數少會看到硬邊圓環）
    const layers = [                                      // [半徑比例, 透明度, 紅光色]
      [1.00, 30, [150, 34, 26]],
      [0.87, 34, [158, 36, 27]],
      [0.74, 38, [168, 38, 28]],
      [0.62, 44, [178, 41, 30]],
      [0.50, 50, [190, 44, 32]],
      [0.39, 58, [204, 50, 35]],
      [0.28, 68, [220, 58, 39]],
      [0.18, 82, [236, 74, 44]],
    ];
    for (const [rf, al, col] of layers) {
      const c = sink(col);
      p.fill(c[0], c[1], c[2], al * pulse);
      p.beginShape(p.TRIANGLE_FAN);
      p.vertex(g.x, g.y, g.z);                          // 圓心
      const rad = g.r * rf;
      for (let i = 0; i <= 24; i++) {                   // 24 段外圈（更圓）
        const a = (i / 24) * Math.PI * 2;
        const cs = Math.cos(a) * rad, sn = Math.sin(a) * rad;
        p.vertex(g.x + rx * cs + ux * sn,
                 g.y + ry * cs + uy * sn,
                 g.z + uz * sn);
      }
      p.endShape();
    }
  }

  // 海洋雪：朝向鏡頭的「軟光點」（中心亮、邊緣0 的漸變圓盤）—— 不再是硬方塊
  drawSnow(p, mode, t) {
    const gctx = p.drawingContext;
    if (gctx && gctx.depthMask) gctx.depthMask(false);   // ★human61：海雪/餘燼不寫 depth（避免 SSAO/DOF 假邊）
    const eye = this.camEye, tgt = this.camTarget;
    // 視線方向 → 螢幕平面的「右 / 上」（方塊對稱，正負方向不影響外觀）
    let fx = tgt[0] - eye[0], fy = tgt[1] - eye[1], fz = tgt[2] - eye[2];
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl; fy /= fl; fz /= fl;
    let rx = fy, ry = -fx;                        // cross(視線, 世界上方 z)
    const rl = Math.hypot(rx, ry) || 1e-6;
    rx /= rl; ry /= rl;
    const ux = ry * fz, uy = -rx * fz, uz = rx * fy - ry * fx;   // cross(右, 視線)

    // 底色依環境：海洋雪（深海）/ 灰燼（逆世界），且跟 background() 同一份值
    const fog255 = envFogRGB(this.env, mode === "glow", this.flash || 0);
    const ash = ENV_PALETTE[this.env].ash;
    const mix3 = (a, b, k) => [0, 1, 2].map(i => a[i] * (1 - k) + b[i] * k);

    // 8 段環的偏移方向（所有粒子共用；實際半徑 = 尺寸 × 環點）→ 比 6 段更圓
    const ring = [];
    for (let i = 0; i < 8; i++) {
      const an = (i / 8) * 6.28319, cs = Math.cos(an), sn = Math.sin(an);
      ring.push([rx * cs + ux * sn, ry * cs + uy * sn, uz * sn]);
    }
    // 一顆軟光點：中心頂點 (alpha=a) + 8 段邊 (alpha=0)
    //   → p5 WEBGL 頂點顏色內插，徑向淡出 = 柔和光暈（方塊 → 光塵）
    const dot = (x, y, z, sz, cr, cg, cb, a) => {
      if (a <= 4) return;
      for (let i = 0; i < 8; i++) {
        const r0 = ring[i], r1 = ring[(i + 1) % 8];
        p.fill(cr, cg, cb, a);
        p.vertex(x, y, z);
        p.fill(cr, cg, cb, 0);
        p.vertex(x + r0[0] * sz, y + r0[1] * sz, z + r0[2] * sz);
        p.vertex(x + r1[0] * sz, y + r1[1] * sz, z + r1[2] * sz);
      }
    };

    shaderOff(p);
    p.noStroke();
    // ---- 海洋雪：單批次軟光點（每顆依霧化程度調色+淡出 → 比 3 階帶更順）----
    p.beginShape(p.TRIANGLES);
    for (const s of this.snow) {
      const d = Math.hypot(s.x - eye[0], s.y - eye[1], s.z - eye[2]);
      const k = this.fogK(d, true);                      // 環境霧參數（跟世界同步融解）
      if (k > 0.92) continue;
      const c = mix3(ash, fog255, Math.min(1, k * 0.85)); // 遠的融進底色
      const a = 215 * Math.pow(1 - k, 1.3);               // 遠的變淡
      const sz = (0.0042 * d + 0.005) * (0.65 + s.vs * 0.85)
               * (this.env === "up" ? 1.3 : 1);      // 逆世界灰燼稍大顆（螢幕約 4~9 px）
      dot(s.x, s.y, s.z, sz, c[0], c[1], c[2], a);
    }
    p.endShape();

    // ---- 餘燼（逆世界，紅熱上升、忽明忽暗、加法疊光）/ 氣泡（深海，青白上升）----
    const em = this.env === "up";
    if (em && p.blendMode) p.blendMode(p.ADD);             // 發光疊加：餘燼會「亮起來」
    p.beginShape(p.TRIANGLES);
    for (const s of this.motes) {
      const d = Math.hypot(s.x - eye[0], s.y - eye[1], s.z - eye[2]);
      const k = this.fogK(d, true);
      if (k > 0.85) continue;                          // 太遠融進霧 → 不畫
      const tw = 0.5 + 0.5 * Math.sin(t * 2.6 + s.ph * 5);   // 每顆獨立閃爍
      const al = (em ? 230 : 155) * (1 - k) * (em ? 0.3 + 0.7 * tw : 1);
      const cr = em ? 255 : 170, cg = em ? 96 + 70 * tw : 225, cb = em ? 40 : 255;
      const sz = (0.005 * d + 0.0065) * (0.75 + s.vs * 0.8);   // 餘燼光點（比雪塵大、收更細）
      dot(s.x, s.y, s.z, sz, cr, cg, cb, al);
    }
    // ---- 孢子囊（逆世界）：貼地蒼白青綠光點，慢呼吸脈動（跟餘燼同一個加法批次）----
    if (em && this.pods) {
      for (const s of this.pods) {
        const d = Math.hypot(s.x - eye[0], s.y - eye[1], s.z - eye[2]);
        const k = this.fogK(d, true);
        if (k > 0.88) continue;                          // 太遠融進霧 → 不畫
        const br = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 0.9 + s.ph));  // 慢呼吸（~7 秒一週期）
        const al = 190 * (1 - k) * br;
        const sz = (0.0045 * d + 0.006) * (0.7 + s.vs * 0.8) * (0.75 + 0.35 * br);
        dot(s.x, s.y, s.z, sz, 120, 240, 215, al);       // 蒼白青綠（紅土世界裡的冷光對比）
      }
    }
    p.endShape();
    if (em && p.blendMode) p.blendMode(p.BLEND);            // 還原一般混合（後面還有別的 draw）
    if (gctx && gctx.depthMask) gctx.depthMask(true);
  }

  // ==========================================================================
  // 繪製：① 環境（世界座標） → ② 生物（姿態座標） → ③ 複眼 → ④ 海雪
  //   mode: "skin" 有機皮層 / "wire" 線框 / "glow" 純發光
  // ==========================================================================
  render(p, mode, params, t, walkers) {
    // walkers = 地行獸「陣列」（可為 null；深海不畫）—— 在正確的繪製階段幫忙插畫
    const ws = walkers ? (Array.isArray(walkers) ? walkers : [walkers]) : [];
    const bio = params.bio;
    const fl = this.flash || 0;                          // 紅色閃電亮度 0~1
    const pal = ENV_PALETTE[this.env] || ENV_PALETTE.sea;
    const m = Math.min(this.meals || 0, 6);              // 已進食數（0~6 隻）
    // 階段式演化：吃第 1 隻皮膚就明顯蒼白（30% 起步）、之後每隻 +12%
    // ★ human55：人形化鎖 0 → 蒼白人膚（uAlien）與蒼白死眼（eyePale）恆 0，原始蝠翼膚色永遠在
    const alien = MUT_EVOLVE ? 0 : (m > 0 ? 0.30 + 0.70 * (m / 6) : 0);
    const eyePale = MUT_EVOLVE ? 0 : (m >= 2 ? 1 : 0);   // Ⅱ 階段（第 2 隻）：複眼定型為蒼白死眼
    // human55→56 特徵係數（render 內共用）：★lv>0 才啟動、lv1 就給 0.6 起步 → 第一擊就「非常明顯」
    //   ★★ 未解鎖必須恆 0：起步式 0.40+ 在 lv0 會殘留 0.40 ＝特徵沒解鎖卻半開（human56 監看抓到的 bug）
    // human71：器官視覺等級（平滑長出；實際規則/數值仍看 this.muts）
    const v1 = this.orgVis[1] || 0, v2 = this.orgVis[2] || 0,
          v3 = this.orgVis[3] || 0, v5 = this.orgVis[5] || 0;
    const amR = this.assim;
    const aOnR = !!(amR && amR.t < amR.dur && amR.hue >= 0);
    const aRemR = aOnR ? Math.pow(1 - amR.t / amR.dur, 1.2) : 0;
    const aHueR = aOnR ? amR.hue : -1;
    const gk = h => (aHueR === h ? aRemR : 0);        // 同化波及到這項器官時的短暫「接種」增幅
    const chitK = Math.min(1, (v2 > 0 ? Math.min(1, 0.30 + 0.14 * v2) : 0) + 0.24 * gk(2));   // lv1=0.44、lv5=1.0
    const wingK = Math.min(1, (v1 > 0 ? Math.min(1, 0.42 + 0.14 * v1) : 0) + 0.18 * gk(1));   // lv1=0.56、lv5=1.0
    const furyK = Math.min(1, (v3 > 0 ? Math.min(1, 0.20 + 0.16 * v3) : 0) + 0.20 * gk(3));   // lv1=0.36、lv5=1.0
    const sense = Math.min(1, (v5 > 0 ? Math.min(1, 0.26 + 0.15 * v5) : 0) + 0.18 * gk(5));   // lv1=0.41、lv5=1.0

    // ====== 先把身體部件「局部 → 世界」（姿態矩陣在 JS 端算，GL 不做變換） ======
    const F = this.poseFrame(t);
    for (const pt of this.bodySolid) this.worldize(pt, F);
    this.worldize(this.eyes, F);

    // ====== 天空穹頂 + 高空雲層（最底層；雲用 depthMask 關深度 → 實體能蓋住雲） ======
    this.drawSky(p, mode, fl, t);
    if (this.env === "up" && mode !== "wire" && !this.postSky) this.drawEclipse(p, mode, t);
    if (this.env === "up" && mode !== "wire") this.drawSun(p, mode);
    if (this.env === "up" && mode !== "wire" && !this.postSky) this.drawClouds(p, mode, t, fl);

    // ====== 閃電實體：打閃瞬間劈落的折線電光（疊在天空/雲上，被實體蓋住） ======
    if (this.env === "up" && mode !== "wire") this.drawBolt(p, mode, fl);

    // ====== 逆世界：巨影背後的紅色風暴光暈（先畫，後畫的實體會正確遮擋） ======
    if (this.env === "up" && mode !== "wire") this.drawStormGlow(p, mode, t);

    if (mode === "wire") {
      // ====== 線框骨骼：不着色、只畫唯一邊 ======
      // 注意：p5 WEBGL 線寬是世界單位 → 乘相機距離換算成約 1.6px
      shaderOff(p);
      p.stroke(60, 220, 255, 190);
      p.strokeWeight(this.camDist * 0.002);
      p.noFill();
      this.drawEdges(p, this.edgesWorldVis);   // 目前環境的世界線框（枯樹/藤蔓/巨影只在逆世界）
      this.drawEdges(p, this.edgesBody);       // 生物骨架（已是世界座標）
      for (const w of ws) if (!w.eaten) w.drawWire(p);   // 地行獸線框（吞食中照畫、吃完先藏）
    } else {
      // ====== 着色模式（皮層 / 純發光）：走自訂 GLSL + 距離霧 ======
      p.shader(this.shader);
      this.shader.setUniform("uMode", mode === "glow" ? 1 : 0);
      this.shader.setUniform("uBio", bio);
      this.shader.setUniform("uCamEye", this.camEye);
      // 環境光 / 頂光顏色依環境（深海=白頂光、逆世界=風暴暗紅）+ 閃電片光
      this.shader.setUniform("uAmb", pal.amb);
      this.shader.setUniform("uTopColor", pal.top);
      this.shader.setUniform("uFlash", fl);
      this.shader.setUniform("uT", t);                // 時間（裂縫餘燼呼吸）
      this.shader.setUniform("uFogColor",
        envHazeRGB(this.env, mode === "glow", fl).map(v => v / 255));   // 霧目標 = 地平霾（景深）
      // ---- 材質組參數（每個繪製群組各給一組：粗糙/濕潤/甲殼） ----
      // uBump=微觀凹凸強度 uSpec=高光強度 uShine=高光銳度 uAO=假環境光遮蔽
      this.shader.setUniform("uRim", 0.22);         // 環境：螢光邊壓低
      this.shader.setUniform("uFFlip", this.fbMode ? 1.0 : 0.0);   // framebuffer 繞序修正
      this.shader.setUniform("uBump", 0.88);        // ★human62：環境顆粒微收（1.0→0.88）→ 減少高頻白噪
      this.shader.setUniform("uSpec", 0.12);        // ★human62：環境高光收斂（0.16→0.12）
      this.shader.setUniform("uShine", 20.0);       // ★human58 玻璃：高光收緊一點（10→20）
      this.shader.setUniform("uAO", 0.68);          // 環境 AO 加深（0.60→0.68）→ 石縫/側面更立體、更接地
      this.shader.setUniform("uMottle", 1.0);       // 環境：地表大尺度色斑（更寫實）
      this.shader.setUniform("uGlass", 1.0);        // ★human60：環境玻璃釉層開
      this.shader.setUniform("uAlien", 0.0);        // 環境不異形化
      this.shader.setUniform("uChitin", 0.0);       // 環境不吃甲殼硬化（uniform 會跨群組殘留 → 每群組都歸零）
      this.shader.setUniform("uWing", 0.0); this.shader.setUniform("uFury", 0.0);
      this.shader.setUniform("uSurf", 0.0);   // 環境＝一般表面材質（不吃生物 uSurf 分流）
      this.shader.setUniform("uAssim", 0.0); this.shader.setUniform("uAssimT", 0.0); this.shader.setUniform("uAssimColor", [0, 0, 0]); this.shader.setUniform("uAssimFull", 0.0);
      this._gChit = 0; this._gWing = 0; this._gFury = 0;   // ★per-part 特徵 uniform：環境群組全關
      // ---- 景深霧：環境 4.2 單位就起霧、密度 0.05 → 遠景分層融進地平霾 ----
      this.shader.setUniform("uFogStart", 4.2);
      this.shader.setUniform("uFogDens", 0.050);
      this._gFogStart = 4.2; this._gFogDens = 0.050;   // drawParts 霧覆寫的回退值
      this.shader.setUniform("uCrack", this.env === "up" ? 1.0 : 0.0);  // 逆世界地面：裂縫餘燼
      this._gCrack = this.env === "up" ? 1.0 : 0.0;   // drawParts 每部件再按 mat 閘（只有地面族吃到）
      this.shader.setUniform("uTexOrg", [0, 0, 0]);   // 環境＝靜態 → 紋理座標＝世界座標
      this.shader.setUniform("uTexYaw", 0);
      this.drawParts(p, this.worldVis);             // 只畫目前環境的物件
      this.shader.setUniform("uMottle", 0.0);       // 生物：不加地表色斑
      this.shader.setUniform("uGlass", 0.0);        // ★human60：生物不吃環境玻璃釉（六色特徵不受影響）
      this.shader.setUniform("uAlien", alien);      // 生物：異形化程度（human55 恆 0）
      this.shader.setUniform("uChitin", chitK);     // 🟢甲殼硬化只掛身體群組（env/walker 已歸零）
      this._gChit = chitK; this._gWing = wingK; this._gFury = furyK;   // ★per-part 特徵 uniform：身體群組開
      this.shader.setUniform("uFogStart", 9.0);     // 生物：9 單位內不進霧（主體清楚）
      this.shader.setUniform("uFogDens", 0.035);
      this._gFogStart = 9.0; this._gFogDens = 0.035;
      this.shader.setUniform("uCrack", 0.0);        // 生物不長裂縫光
      this._gCrack = null;                          // null = drawParts 不覆寫（維持 0）
      this.shader.setUniform("uRim", 0.50);         // ★human74：邊光收斂成柔光暈，低模輪廓不再像霓虹線
      this.shader.setUniform("uBump", 0.28);        // 皮膚微凹凸（降低高頻砂紙感）
      this.shader.setUniform("uSpec", 0.50);        // ★human74：保留柔濕光澤，收斂成不刺眼的斑點
      this.shader.setUniform("uShine", 58.0);       // 較緊的濕膜亮點
      this.shader.setUniform("uAO", 0.4);
      this.shader.setUniform("uTexOrg", [this.pose.x, this.pose.y, this.pose.z]);  // 皮膚紋理掛在身體框架
      this.shader.setUniform("uTexYaw", this.pose.heading);                        // → 移動/轉向時不游泳
      // ★human65：背光暈已移到 post.js 的螢幕空間柔光（不寫 depth，雲層不會被挖洞）
      p.shader(this.shader);
      // human71：同化波參數（只有生物本體吃；頭→尾前進、強度隨時間淡出）
      const aState = this.assim;
      const aOn = !!(aState && aState.t < aState.dur);
      const aSoft = !!(aState && aState.soft);             // human75：共鳴波不觸發完全體白波
      const aK = aOn ? Math.pow(1 - aState.t / aState.dur, 0.75) * (aSoft ? 0.78 : 1) : 0;
      const aT = aOn ? Math.min(1, aState.t / aState.dur) : 1;
      const aGlow = aSoft
        ? (this.assimSoftColor || [160, 224, 255])
        : (aState && aState.hue >= 0 && MUT_DEFS[aState.hue] ? MUT_DEFS[aState.hue].glow : [208, 220, 224]);
      this.shader.setUniform("uAssim", aK);
      this.shader.setUniform("uAssimT", aT);
      this.shader.setUniform("uAssimColor", aGlow.map(v => v / 255));
      this.shader.setUniform("uAssimFull", aOn && !aSoft && aState.hue < 0 ? 1.0 : 0.0);
      // 抽象碎片：抽象度 < 5% 收起來（讓「原始蝠翼造型」能完整重現）
      //（Skin 版 = 排除 faceHoles：眼窩/嘴縫不吃 uAlien 蒼白化，要保持近黑）
      const solid = (params.abs == null ? 75 : params.abs) >= 5
        ? this.bodySolidSkin : this.bodySolidNoShardsSkin;
      this.drawParts(p, solid);
      if (ws.length) {
        // 地行獸：半螢光（比較像環境生物，不搶主角的戲）+ 甲殼材質
        this.shader.setUniform("uAlien", 0.0);      // 獵物不會異形化（只有利維坦會）
        this.shader.setUniform("uChitin", 0.0);     // 獵物不吃利維坦的甲殼硬化（歸零防殘留）
        this.shader.setUniform("uWing", 0.0);       // ★獵物不吃翼面熾藍
        this.shader.setUniform("uSurf", 0.0);       // ★human74：獵物維持環境材質（不吃利維坦皮膚/骨棘分流）
        this.shader.setUniform("uFury", 0.0);       // ★獵物不吃狂暴邊光
        // ★★human58 修 bug：drawParts 會用「per-part 快取」覆寫 uChitin/uWing/uFury
        //   （見 drawParts：uChitin = part.noChit ? 0 : (this._gChit || 0)）。
        //   舊版這裡只歸零了 uniform，_gChit/_gWing/_gFury 還是利維坦的係數
        //   → 吃了綠色地形獸後「其他地形獸全部跟著發綠光」＝玩家看到的「其他隻也換色」。
        //   三個快取一起歸零 → 獵物永遠維持自己的色板原色。
        this._gChit = 0; this._gWing = 0; this._gFury = 0;
        this.shader.setUniform("uAssim", 0.0); this.shader.setUniform("uAssimT", 0.0); this.shader.setUniform("uAssimColor", [0, 0, 0]); this.shader.setUniform("uAssimFull", 0.0);
        this.shader.setUniform("uRim", 0.45 + 0.10 * Math.min(1, sense));   // 聲納：獸殼冷青邊小幅增亮（0.45→0.55）
        this.shader.setUniform("uBump", 0.8);
        this.shader.setUniform("uSpec", 0.60);      // ★human58 玻璃：甲殼更亮（0.35→0.60）→ 上釉的甲蟲感
        this.shader.setUniform("uShine", 40.0);     // ★human58 玻璃：高光收緊（16→40）
        this.shader.setUniform("uAO", 0.55);        // 低伏生物 → 貼地遮蔽更重
        for (const w of ws) if (!w.eaten) {
          this.shader.setUniform("uTexOrg", [w.x, w.y, w.z]);   // 甲殼紋理掛在地行獸框架
          this.shader.setUniform("uTexYaw", w.heading);
          w.drawSolid(p);
        }
      }
    }

    // ====== 接地陰影：樹/巖/巨影 + 兩隻生物腳下的柔軟暗斑（讓所有東西「落地」） ======
    if (mode !== "wire") this.drawContactShadows(p, mode, ws, t);
    // ====== 深海底光：海床上緩移的散射光斑（只在深海） ======
    if (this.env === "sea" && mode !== "wire") this.drawCaustics(p, mode, t);

    // ====== 複眼：自發光脈動（預設着色器、世界座標） ======
    // 用「填色」而非描邊（p5 WEBGL 描邊寬度是世界單位、會失控變巨塊）
    shaderOff(p);
    const eyes = this.eyes;
    const pulse = 0.7 + 0.3 * Math.sin(t * 3.0);
    const g = Math.min(246, 104 + 100 * pulse * bio + 72 * sense * pulse);   // human71：複眼微光收斂（不再青白爆亮）
    p.noStroke();
    // Ⅱ 階段（第 2 隻）：從「電光青」定型成「威可那式蒼白死眼」（骨白、不再脈動）
    p.fill((46 * pulse * bio + 22 + 42 * sense * pulse) * (1 - eyePale) + 238 * eyePale,
           g * (1 - eyePale) + 226 * eyePale,
           255 * (1 - eyePale) + 214 * eyePale);
    p.beginShape(p.TRIANGLES);
    const { wpos: ep, faces: ef } = eyes;
    for (let i = 0; i < ef.length; i++) {
      const v = ef[i] * 3;
      p.vertex(ep[v], ep[v + 1], ep[v + 2]);
    }
    p.endShape();
    // 光暈第二層：眼球輪廓細線（線寬 = 相機距離 × 係數 → 約 3px，隨縮放穩定）
    if (mode !== "skin") {
      p.noFill();
      p.stroke(112, 204, 210, 34 + 52 * sense);
      p.strokeWeight(this.camDist * 0.003);
      p.beginShape(p.LINES);
      for (let i = 0; i < ef.length; i += 3) {
        const a = ef[i] * 3, b = ef[i + 1] * 3, c = ef[i + 2] * 3;
        p.vertex(ep[a], ep[a + 1], ep[a + 2]); p.vertex(ep[b], ep[b + 1], ep[b + 2]);
        p.vertex(ep[b], ep[b + 1], ep[b + 2]); p.vertex(ep[c], ep[c + 1], ep[c + 2]);
      }
      p.endShape();
    }

    // 異形人臉的眼窩/嘴縫 + 頸鰓裂 + 角質爪：近黑無光（皮膚色部件已隨身體着色器畫過）
    this._gChit = 0; this._gWing = 0; this._gFury = 0;   // ★眼窩/爪群組不吃特徵 uniform（歸零防殘留）
    if (mode !== "wire") this.drawParts(p, [this.faceHoles, this.gills, this.claws].filter(q => q));

    for (const w of ws) if (!w.eaten) w.drawEyes(p, t);   // 地行獸的琥珀色雙眼（脈動微光）

    // 🔷獵殺感應（human55）：每隻獵物腳下浮現脈動青色索敵標記（雙圈軟光＝鎖定感）
    //   ★ 用 ADD 加色疊光：alpha 疊色在紅土上只會「變淡不顯青」（34alpha 混出來≈淡紅），
    //     加色才讀得出「青環」；畫完立刻回 BLEND（霧/光柱/雪都吃 BLEND）
    if (sense > 0 && mode !== "wire") {
      p.blendMode(p.ADD);
      for (const w of ws) {
        if (w.eaten || w.swallow) continue;
        const fz = this.floorZ(w.x, w.y) + 0.10;   // +0.10：地形格線插值可能高於解析 floorZ，微抬防沉進海床
        const pr = 1.7 + 0.42 * sense + 0.14 * Math.sin(t * 2.6 + w.x);
        const locked = (this.hunt && this.hunt.active && this.hunt.walker === w) || (this.autoEvo && this.autoEvo.targetWalker === w);
        const lk = locked ? 1.45 : 0.50;
        const ring = (rr, aa) => {
          p.fill(98, 192, 198, aa);
          p.beginShape(p.TRIANGLE_FAN);
          p.vertex(w.x, w.y, fz);
          for (let k = 0; k <= 28; k++) {
            const ang = (k / 28) * Math.PI * 2;
            p.vertex(w.x + Math.cos(ang) * rr, w.y + Math.sin(ang) * rr, fz);
          }
          p.endShape();
        };
        ring(pr, 58 * sense * lk);        // 外圈：淡索敵盤；被鎖定的獵物（手動/自主同化）才加亮
        ring(pr * 0.58, 96 * sense * lk); // 內圈：鎖定核
      }
      p.blendMode(p.BLEND);
    }
    if (this.burst && this.burst.length) this.drawBurst(p);   // 捕食爆點餘燼

    // ====== ★human56 特徵浮誇化：三組特效（預設著色器、純 fill 加色；全 0 特徵時各自零成本）======
    if (mode !== "wire") {
      this.drawAssimFx(p, t);    // human71：同化地面波紋（完全體蒼白大震波）
      this.drawFeatGlow(p, t);   // 棘梢餘燼 / 翼梢冷光 / 觸手尖神經光
      this.drawFury(p, t);       // 代謝：少量暗琥珀熱弧 + 貼地熱流殘影
      this.drawSenseFx(p, t);    // 聲納：低調擴散環 + 窄幅掃描錐
    }

    // ====== 貼地霧團（畫在實體之後 → 透明混合疊在遠景上） ======
    if (mode !== "wire") this.drawMist(p, mode, t, fl);
    // ====== 光柱（兩種環境：深海蒼白藍、逆世界穿雲暖紅；上亮下淡、頂端緩擺） ======
    if (mode !== "wire" && !(this.postSky && this.env === "up")) this.drawRays(p, mode, t);

    // ====== 海洋雪：飄在世界中的懸浮微粒 ======
    this.drawSnow(p, mode, t);
  }
}
