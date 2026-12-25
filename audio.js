// ============================================================================
// audio.js — Web Audio 程序合成音效（零音檔、離線可用）
// ----------------------------------------------------------------------------
//   human58：整體音色改「玻璃／水晶」系 —— 使用者原話「聲音太噁心」：
//     · 舊版 roar＝tanh 失真鋸齒嘶吼＋氣聲＋次低音、twist＝每秒 22 發爆裂＋
//       Q=14 啾鳴＋低頻呻吟、swallow＝18 發爆裂＋120→38Hz 咕嚕 → 濕黏又兇。
//     · 新版全部換成正弦鈴音（基頻＋2/3/4.16 倍泛音）＋柔和鯨歌＋空氣墊，
//       沒有失真、沒有爆裂、沒有低頻咕嚕 → 清脆、有空間感、不噁心。
//   human68：叫聲再進化為「深淵呼喚」——暖諧波雙聲主音 → 雙共振峰掃頻＋
//     立體緩移＋次低音＋氣息墊；保留無失真、不噁心的玻璃鯨歌方向。
//   介面不變：roar / bite / twist / swallow / evolve / toggle（驗證腳本依賴）
//   掛載點：leviathan.js startHunt、walker.js eatenBy/吞完、sketch.js 進食數增加
//   human75：加入兩種環境的常駐氛圍（ambient：深海低頻水壓／逆世界風暴）、
//     與閃電同步的遠雷（thunder）、共鳴與信標的玻璃回聲（sonar）；全部仍為程序合成。
// ============================================================================
const SFX = {
  ctx: null,
  master: null,
  comp: null,
  verb: null,        // 玻璃殘響：短延遲＋回授＋低通（鈴音餘韻）
  verbSend: null,
  noiseBuf: null,
  userActive: false,       // 第一次指標/鍵盤互動後才允許排聲音
  audioFailed: false,      // AudioContext 無法建立時不再重試，也不能讓 setup 掛掉
  muted: (typeof localStorage !== "undefined" && localStorage.getItem("sfxMuted") === "1"),
  // 除錯計數：各音效被呼叫次數（CDP 驗證「事件真的有觸發音效」用）
  counts: { roar: 0, bite: 0, twist: 0, swallow: 0, evolve: 0, sonar: 0, thunder: 0 },
  // human75：常駐環境音（由 sketch.js setEnv 指定；首次互動解鎖後才真的建構節點）
  ambientEnv: "up",
  _ambientNodes: null,
  _ambientEnvActive: null,

  // ---- 基礎：AudioContext（瀏覽器要求使用者互動後才能出聲） ----
  // human71b：new AudioContext() 實測同步阻塞 ~60ms（macOS Chromium）。在 setup 先預熱，
  //   把成本放進載入期，避免第 6 秒第一次自主狩獵（或吞食）時在動畫中掉幀。
  //   被自動播放政策暫停時 gate() 回 null → 不排入稍後才補播的殘留節點。
  prewarm() { this.ensure(); },

  ensure() {
    if (!this.ctx && !this.audioFailed) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { this.audioFailed = true; return null; }
      try {
        this.ctx = new AC();
        // 2 秒白噪音 buffer（空氣墊的原料，只做一次）
        const n = Math.floor(this.ctx.sampleRate * 2);
        this.noiseBuf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
        const d = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
        // master → 壓限器 → 喇叭（多層鈴音疊加時不破音）
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.85;
        this.comp = this.ctx.createDynamicsCompressor();
        this.comp.threshold.value = -16;
        this.comp.ratio.value = 4;
        this.comp.knee.value = 14;
        this.master.connect(this.comp);
        this.comp.connect(this.ctx.destination);
        // 玻璃殘響：0.17 秒延遲＋0.30 回授＋2.2kHz 低通 → 鈴音在空間裡輕輕迴盪
        this.verb = this.ctx.createDelay(0.5);
        this.verb.delayTime.value = 0.17;
        const fb = this.ctx.createGain();
        fb.gain.value = 0.30;
        const damp = this.ctx.createBiquadFilter();
        damp.type = "lowpass";
        damp.frequency.value = 2200;
        this.verbSend = this.ctx.createGain();
        this.verbSend.gain.value = 0.34;
        this.verbSend.connect(this.verb);
        this.verb.connect(damp);
        damp.connect(fb);
        fb.connect(this.verb);
        damp.connect(this.master);
      } catch (e) {
        this.ctx = null;
        this.audioFailed = true;
        return null;
      }
    }
    if (!this.ctx) return null;
    if (this.userActive && this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
    return this.ctx;
  },

  // 只有「已建立且正在運作」的 context 才排聲音（靜音 / 尚未互動 / 暫停中都不排）
  gate() {
    if (this.muted) return null;
    const c = this.ctx || this.ensure();
    return c && c.state === "running" ? c : null;
  },

  unlock() {
    this.userActive = true;
    const c = this.ensure();
    if (c && c.state === "suspended") {
      c.resume().then(() => this.ambient(this.ambientEnv)).catch(() => {});
    } else if (c) {
      this.ambient(this.ambientEnv);
    }
  },

  setMuted(m) {
    this.muted = !!m;
    try { localStorage.setItem("sfxMuted", this.muted ? "1" : "0"); } catch (e) {}
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.85;
    // 靜音時把常駐氛圍節點停掉（省 CPU）；解除靜音後接回來（尚未互動時 unlock 會再呼叫）
    if (this.muted) this._stopAmbient(true);
    else if (this.userActive) this.unlock();
  },
  toggle() { this.setMuted(!this.muted); return this.muted; },

  // --------------------------------------------------------------------------
  // human75：常駐環境氛圍（零音檔、程序合成）
  //   深海 = 低頻水壓噪音＋緩慢呼吸的玻璃諧波；逆世界 = 風暴風切＋遠方低鳴
  //   只在 gate() 放行（已解鎖、未靜音、context running）時建構；切換環境會交叉淡出。
  // --------------------------------------------------------------------------
  _stopAmbient(fast = false) {
    const n = this._ambientNodes;
    this._ambientNodes = null;
    this._ambientEnvActive = null;
    if (!n) return;
    try {
      const now = this.ctx ? this.ctx.currentTime : 0;
      if (n.bus && n.bus.gain) {
        n.bus.gain.cancelScheduledValues(now);
        n.bus.gain.setValueAtTime(Math.max(0.0001, n.bus.gain.value), now);
        n.bus.gain.exponentialRampToValueAtTime(0.0001, now + (fast ? 0.2 : 0.9));
      }
      setTimeout(() => {
        for (const s of n.sources) { try { s.stop(); } catch (e) {} }
        try { n.bus.disconnect(); } catch (e) {}
      }, fast ? 320 : 1100);
    } catch (e) {}
  },

  _startAmbient(c, envName) {
    const t = c.currentTime;
    const bus = c.createGain();
    bus.gain.setValueAtTime(0.0001, t);
    bus.gain.exponentialRampToValueAtTime(1.0, t + 2.4);
    bus.connect(this.master);
    const sources = [];

    // 噪音層：loop 白噪音 → 濾波；LFO 慢慢推動音量或濾波中心頻率（海浪／風的呼吸）
    const noiseLayer = (type, freq, q, gain, lfoRate, lfoDepth, target = "gain") => {
      const src = c.createBufferSource();
      src.buffer = this.noiseBuf; src.loop = true;
      const f = c.createBiquadFilter();
      f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = c.createGain(); g.gain.value = gain;
      src.connect(f).connect(g).connect(bus);
      src.start(t, Math.random() * 1.5);
      sources.push(src);
      if (lfoRate) {
        const lfo = c.createOscillator();
        lfo.type = "sine"; lfo.frequency.value = lfoRate;
        const lg = c.createGain(); lg.gain.value = lfoDepth;
        lfo.connect(lg).connect(target === "freq" ? f.frequency : g.gain);
        lfo.start(t); sources.push(lfo);
      }
    };
    // 低頻以正弦為主，慢慢脈動；第二泛音讓音色不至於像測試訊號
    const drone = (freq, gain, type, pan, lfoRate, lfoDepth) => {
      const o = c.createOscillator();
      o.type = type; o.frequency.value = freq;
      const g = c.createGain(); g.gain.value = gain;
      if (lfoRate) {
        const lfo = c.createOscillator();
        lfo.type = "sine"; lfo.frequency.value = lfoRate;
        const lg = c.createGain(); lg.gain.value = lfoDepth;
        lfo.connect(lg).connect(g.gain);
        lfo.start(t); sources.push(lfo);
      }
      let dest = g;
      if (pan && typeof c.createStereoPanner === "function") {
        const p = c.createStereoPanner(); p.pan.value = pan;
        g.connect(p); dest = p;
      }
      o.connect(g);
      dest.connect(bus);
      o.start(t);
      sources.push(o);
    };

    if (envName === "sea") {
      noiseLayer("lowpass", 210, 0.65, 0.115, 0.07, 0.035, "gain");
      noiseLayer("bandpass", 680, 1.3, 0.018, 0.11, 120, "freq");
      drone(54.5, 0.038, "sine", -0.25, 0.055, 0.018);
      drone(81.8, 0.020, "sine", 0.25, 0.08, 0.010);
    } else {
      noiseLayer("bandpass", 360, 0.62, 0.060, 0.11, 0.024, "gain");
      noiseLayer("bandpass", 360, 0.62, 0.060, 0.085, 95, "freq");
      noiseLayer("lowpass", 150, 0.8, 0.060, 0.05, 0.022, "gain");
      noiseLayer("highpass", 2400, 0.4, 0.006, 0.09, 500, "freq");
      drone(48.9, 0.036, "sine", 0.18, 0.045, 0.015);
      drone(73.4, 0.012, "triangle", -0.2, 0.07, 0.006);
    }
    this._ambientNodes = { bus, sources };
    this._ambientEnvActive = envName;
  },

  ambient(envName) {
    if (envName === "sea" || envName === "up") this.ambientEnv = envName;
    // 不在這裡 ensure()：避免設定環境時就偷建 AudioContext；尚未解鎖/靜音就只記住 env
    const c = this.ctx;
    if (!c || c.state !== "running" || this.muted) return;
    if (this._ambientEnvActive === this.ambientEnv && this._ambientNodes) return;
    this._stopAmbient();
    try { this._startAmbient(c, this.ambientEnv); }
    catch (e) { this._ambientNodes = null; this._ambientEnvActive = null; }
  },

  // 遠雷（逆世界閃電時呼叫）：低通噪音＋低頻滾動，營造距離感
  thunder({ when = 0, strength = 1 } = {}) {
    this.counts.thunder++;
    const c = this.gate();
    if (!c) return;
    const t = c.currentTime + when;
    const k = Math.max(0.3, Math.min(1.5, strength));
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const lp = c.createBiquadFilter();
    lp.type = "lowpass"; lp.Q.value = 0.5;
    lp.frequency.setValueAtTime(180 + 320 * k, t);
    lp.frequency.exponentialRampToValueAtTime(65, t + 1.7);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.26 * k, t + 0.055);
    g.gain.exponentialRampToValueAtTime(0.07 * k, t + 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.0);
    src.connect(lp).connect(g);
    g.connect(this.master); g.connect(this.verbSend);
    src.start(t, Math.random() * 1.3); src.stop(t + 2.05);
    const o = c.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(58, t);
    o.frequency.exponentialRampToValueAtTime(30, t + 1.5);
    const og = c.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.linearRampToValueAtTime(0.16 * k, t + 0.08);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 1.7);
    o.connect(og).connect(this.master);
    o.start(t); o.stop(t + 1.75);
  },

  // 共鳴／信標的玻璃回聲（不刺耳；環境不同可改頻率）
  sonar({ freq = 783.99, amp = 0.075, dur = 1.2, pan = 0 } = {}) {
    this.counts.sonar++;
    const c = this.gate();
    if (!c) return;
    const t = c.currentTime;
    this._bell(t, freq, amp, dur, pan);
    this._bell(t + 0.14, freq * 1.5, amp * 0.42, dur * 0.8, -pan);
    this._air(t + 0.02, dur * 0.65, amp * 0.35, 1700, 3000, 1.15);
  },

  // --------------------------------------------------------------------------
  // 玻璃鈴音：正弦基頻＋泛音（2.01 / 3.02 / 4.16 倍）→ 清脆、不刺耳
  //   amp = 峰值音量、dur = 餘韻長度、pan = -1~1 立體定位
  // --------------------------------------------------------------------------
  _bell(t, f, amp = 0.22, dur = 1.2, pan = 0) {
    const c = this.ctx;
    const out = c.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(amp, t + 0.006);   // 快起音（敲擊）
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);  // 指數餘韻
    let dest = out;
    if (pan && typeof c.createStereoPanner === "function") {
      const p = c.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      out.connect(p);
      dest = p;
    }
    const parts = [[1, 1.0], [2.01, 0.40], [3.02, 0.18], [4.16, 0.09]];
    for (const [mul, gv] of parts) {
      const o = c.createOscillator();
      o.type = "sine";
      o.frequency.value = f * mul;
      const g = c.createGain();
      g.gain.value = gv;
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
    dest.connect(this.master);
    dest.connect(this.verbSend);
  },

  // --------------------------------------------------------------------------
  // 空氣墊：帶通噪音（柔和的「氣息」，不是爆裂）→ 玻璃空間感
  // --------------------------------------------------------------------------
  _air(t, dur, amp = 0.04, f0 = 900, f1 = 1600, q = 0.8, dest = null) {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = q;
    bp.frequency.setValueAtTime(f0, t);
    bp.frequency.exponentialRampToValueAtTime(Math.max(60, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(amp, t + dur * 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp).connect(g);
    g.connect(dest || this.master);
    if (!dest) g.connect(this.verbSend);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
  },

  // ==========================================================================
  // 生物叫聲（human68）：深淵呼喚 — 暖諧波雙聲主音 → 雙共振峰掃頻、立體緩移、
  //   次低音與氣息墊；沒有失真／爆裂，仍是玻璃鯨歌的方向，但更像活物。
  // ==========================================================================
  roar({ dur = 1.3, f0 = 96, f1 = 58, amp = 0.40, when = 0 } = {}) {
    this.counts.roar++;
    const c = this.gate();
    if (!c) return;
    const t = c.currentTime + when;
    const D = Math.max(0.5, dur);
    const out = c.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(amp * 0.58, t + D * 0.10);
    out.gain.linearRampToValueAtTime(amp * 0.92, t + D * 0.30);
    out.gain.linearRampToValueAtTime(amp * 0.64, t + D * 0.46);
    out.gain.linearRampToValueAtTime(amp, t + D * 0.64);
    out.gain.exponentialRampToValueAtTime(0.0001, t + D);

    // 主音：自訂諧波（基頻＋2~5 次，暖而不刺）＋一支微去諧正弦 → 雙聲厚度
    const real = new Float32Array(6), imag = new Float32Array(6);
    imag[1] = 1.0; imag[2] = 0.44; imag[3] = 0.26; imag[4] = 0.15; imag[5] = 0.08;
    const wave = c.createPeriodicWave(real, imag, { disableNormalization: false });
    const voice = c.createGain();
    voice.gain.value = 0.95;
    const fA = Math.max(24, f0 * 0.88);
    const fB = Math.max(28, f0 * 1.12);
    const fC = Math.max(22, f1);
    const o1 = c.createOscillator();
    o1.setPeriodicWave(wave);
    const o2 = c.createOscillator();
    o2.type = "sine";
    o2.detune.value = 7;
    const o3 = c.createOscillator();
    o3.type = "sine";
    const o4 = c.createOscillator();
    o4.type = "sine";
    const sub = c.createOscillator();
    sub.type = "sine";
    const contour = (o, mul) => {
      o.frequency.setValueAtTime(fA * mul, t);
      o.frequency.exponentialRampToValueAtTime(fB * mul, t + D * 0.32);
      o.frequency.exponentialRampToValueAtTime(fC * mul, t + D * 0.90);
    };
    contour(o1, 1); contour(o2, 1); contour(o3, 1.5); contour(o4, 2); contour(sub, 0.5);
    const g2 = c.createGain(); g2.gain.value = 0.26;
    const g3 = c.createGain(); g3.gain.value = 0.11;
    const g4 = c.createGain(); g4.gain.value = 0.045;
    const gs = c.createGain(); gs.gain.value = 0.08;
    o1.connect(voice);
    o2.connect(g2).connect(voice);
    o3.connect(g3).connect(voice);
    o4.connect(g4).connect(voice);
    const subLp = c.createBiquadFilter();
    subLp.type = "lowpass"; subLp.frequency.value = 140; subLp.Q.value = 0.5;
    sub.connect(gs).connect(subLp).connect(out);

    // 身體低通：開頭暗、中段張開、尾段收暗
    const body = c.createBiquadFilter();
    body.type = "lowpass";
    body.Q.value = 0.55;
    body.frequency.setValueAtTime(820, t);
    body.frequency.exponentialRampToValueAtTime(1450, t + D * 0.34);
    body.frequency.exponentialRampToValueAtTime(520, t + D);
    const bodyG = c.createGain(); bodyG.gain.value = 0.55;
    voice.connect(body).connect(bodyG).connect(out);

    // 兩個共振峰掃頻：讓叫聲有「喉腔母音」的起伏（不是糊成一團的低頻）
    const vowel = (q, fSeq, gain) => {
      const f = c.createBiquadFilter();
      f.type = "bandpass"; f.Q.value = q;
      f.frequency.setValueAtTime(fSeq[0], t);
      f.frequency.exponentialRampToValueAtTime(fSeq[1], t + D * 0.34);
      f.frequency.exponentialRampToValueAtTime(fSeq[2], t + D);
      const g = c.createGain(); g.gain.value = gain;
      voice.connect(f).connect(g).connect(out);
    };
    vowel(2.1, [300, 760, 360], 0.50);
    vowel(2.9, [880, 1420, 720], 0.20);

    // 微顫音：延遲進場、由淺到深（活物的呼吸感）
    const vib = c.createOscillator();
    vib.frequency.value = 5.1;
    const vg = c.createGain();
    vg.gain.setValueAtTime(0, t);
    vg.gain.linearRampToValueAtTime(7, t + D * 0.25);
    vg.gain.linearRampToValueAtTime(3, t + D);
    vib.connect(vg);
    vg.connect(o1.detune);
    vg.connect(o2.detune);

    // 氣息墊：低音量帶通噪音，隨叫聲一起呼吸（收斂高頻，避免蓋掉共振峰）
    this._air(t + D * 0.04, D * 0.92, amp * 0.075, 700, 300, 1.3, out);

    // 立體緩移：從左後方慢慢移到右前方，拉出空間感
    let dest = out;
    if (typeof c.createStereoPanner === "function") {
      const p = c.createStereoPanner();
      p.pan.setValueAtTime(-0.28, t);
      p.pan.linearRampToValueAtTime(0.28, t + D * 0.58);
      p.pan.linearRampToValueAtTime(-0.04, t + D);
      out.connect(p);
      dest = p;
    }
    dest.connect(this.master);
    dest.connect(this.verbSend);

    for (const n of [o1, o2, o3, o4, sub, vib]) { n.start(t); n.stop(t + D + 0.12); }
  },

  // 咬擊：玻璃輕叩（兩顆高音鈴）＋低頻軟咚（嘴闔上的重量感）
  bite() {
    this.counts.bite++;
    const c = this.gate();
    if (!c) return;
    const t = c.currentTime;
    this._bell(t, 1760, 0.10, 0.20, -0.25);
    this._bell(t + 0.012, 2349, 0.06, 0.16, 0.25);
    const o = c.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(112, t);
    o.frequency.exponentialRampToValueAtTime(64, t + 0.15);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.28, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.28);
  },

  // ==========================================================================
  // 水晶琶音（取代舊版「扭塑膠」爆裂）：D 大調五聲音階的隨機鈴音微光
  //   → 吞食過程像玻璃風鈴，不再是濕黏噼啪
  // ==========================================================================
  twist({ dur = 1.2, when = 0 } = {}) {
    this.counts.twist++;
    const c = this.gate();
    if (!c) return;
    const t = c.currentTime + when;
    const SCALE = [587.33, 659.25, 783.99, 880.0, 987.77, 1174.66];   // D 大調五聲
    const n = Math.max(3, Math.round(dur * 5));               // 每秒約 5 顆（疏＝不吵）
    for (let i = 0; i < n; i++) {
      const tt = t + (i / n) * dur * 0.92;
      const f = SCALE[(Math.random() * SCALE.length) | 0] * (Math.random() < 0.22 ? 2 : 1);
      this._bell(tt, f, 0.045 + Math.random() * 0.040,
                 0.5 + Math.random() * 0.5, (Math.random() * 2 - 1) * 0.7);
    }
    this._air(t, dur * 0.9, 0.030, 1500, 2600, 1.1);          // 空氣微光墊
  },

  // 吞食完成：下行玻璃琶音（最後一顆顆粒落下）＋柔和低頻「吞」的重量
  swallow() {
    this.counts.swallow++;
    const c = this.gate();
    if (!c) return;
    const t = c.currentTime;
    const NOTES = [1174.66, 987.77, 830.61, 659.25, 523.25];
    NOTES.forEach((f, i) => this._bell(t + i * 0.075, f, 0.11 - i * 0.012,
                                      0.7, i % 2 ? 0.35 : -0.35));
    const o = c.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(70, t + 0.30);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.40);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.45);
  },

  // 進化（解鎖/強化特徵）：上行玻璃琶音＋暖墊長音 → 莊嚴的「升級」儀式感
  evolve() {
    this.counts.evolve++;
    const c = this.gate();
    if (!c) return;
    const t = c.currentTime;
    const NOTES = [392.00, 493.88, 587.33, 783.99, 987.77];
    NOTES.forEach((f, i) => this._bell(t + i * 0.11, f, 0.12, 1.6, i % 2 ? 0.40 : -0.40));
    const o = c.createOscillator();
    o.type = "triangle";
    o.frequency.setValueAtTime(196, t);
    o.frequency.linearRampToValueAtTime(261.63, t + 1.4);
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 900;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.10, t + 0.30);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
    o.connect(lp).connect(g);
    g.connect(this.master);
    g.connect(this.verbSend);
    o.start(t);
    o.stop(t + 1.9);
  },
};

// 瀏覽器自動播放政策：第一次互動解鎖 AudioContext（之後所有呼叫才能出聲）
if (typeof window !== "undefined") {
  const un = () => SFX.unlock();
  window.addEventListener("pointerdown", un, { passive: true });
  window.addEventListener("keydown", un);
  window.SFX = SFX;   // 明確掛到 window：leviathan.js/walker.js 的 `if (window.SFX)` 才看得到
}
