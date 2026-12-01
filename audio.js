// ============================================================================
// audio.js — Web Audio 程序合成音效（零音檔、離線可用）
// ----------------------------------------------------------------------------
//   human58：整體音色改「玻璃／水晶」系 —— 使用者原話「聲音太噁心」：
//     · 舊版 roar＝tanh 失真鋸齒嘶吼＋氣聲＋次低音、twist＝每秒 22 發爆裂＋
//       Q=14 啾鳴＋低頻呻吟、swallow＝18 發爆裂＋120→38Hz 咕嚕 → 濕黏又兇。
//     · 新版全部換成正弦鈴音（基頻＋2/3/4.16 倍泛音）＋柔和鯨歌＋空氣墊，
//       沒有失真、沒有爆裂、沒有低頻咕嚕 → 清脆、有空間感、不噁心。
//   介面不變：roar / bite / twist / swallow / evolve / toggle（驗證腳本依賴）
//   掛載點：leviathan.js startHunt、walker.js eatenBy/吞完、sketch.js 進食數增加
// ============================================================================
const SFX = {
  ctx: null,
  master: null,
  comp: null,
  verb: null,        // 玻璃殘響：短延遲＋回授＋低通（鈴音餘韻）
  verbSend: null,
  noiseBuf: null,
  muted: (typeof localStorage !== "undefined" && localStorage.getItem("sfxMuted") === "1"),
  // 除錯計數：各音效被呼叫次數（CDP 驗證「事件真的有觸發音效」用）
  counts: { roar: 0, bite: 0, twist: 0, swallow: 0, evolve: 0 },

  // ---- 基礎：惰性建立 AudioContext（瀏覽器要求使用者互動後才能出聲） ----
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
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
    }
    if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
    return this.ctx;
  },

  unlock() { this.ensure(); },

  setMuted(m) {
    this.muted = !!m;
    try { localStorage.setItem("sfxMuted", this.muted ? "1" : "0"); } catch (e) {}
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.85;
  },
  toggle() { this.setMuted(!this.muted); return this.muted; },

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
  // 生物叫聲：低頻「鯨歌」——三角波主音＋五度泛音＋極輕空氣，慢起音、無失真
  // ==========================================================================
  roar({ dur = 1.3, f0 = 96, f1 = 58, amp = 0.40, when = 0 } = {}) {
    this.counts.roar++;
    const c = this.ensure();
    if (!c || this.muted) return;
    const t = c.currentTime + when;
    const out = c.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(amp, t + 0.14);          // 慢起音（不是咆哮）
    out.gain.setValueAtTime(amp, t + dur * 0.60);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 720;
    lp.Q.value = 0.4;
    // 主音：三角波（比鋸齒柔）＋ 4.2Hz 微顫音
    const o = c.createOscillator();
    o.type = "triangle";
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.9);
    const vib = c.createOscillator();
    vib.frequency.value = 4.2;
    const vg = c.createGain();
    vg.gain.value = 6;                                        // ±6 cents
    vib.connect(vg).connect(o.detune);
    // 五度泛音：合唱感（兩支振盪器疊出厚度，不用失真）
    const o2 = c.createOscillator();
    o2.type = "sine";
    o2.frequency.setValueAtTime(f0 * 1.5, t);
    o2.frequency.exponentialRampToValueAtTime(f1 * 1.5, t + dur * 0.9);
    const g2 = c.createGain();
    g2.gain.value = 0.22;
    o.connect(lp);
    o2.connect(g2).connect(lp);
    lp.connect(out);
    this._air(t, dur, amp * 0.16, 760, 420, 0.6, out);        // 極輕氣息
    out.connect(this.master);
    out.connect(this.verbSend);
    for (const n of [o, o2, vib]) { n.start(t); n.stop(t + dur + 0.08); }
  },

  // 咬擊：玻璃輕叩（兩顆高音鈴）＋低頻軟咚（嘴闔上的重量感）
  bite() {
    this.counts.bite++;
    const c = this.ensure();
    if (!c || this.muted) return;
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
    const c = this.ensure();
    if (!c || this.muted) return;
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
    const c = this.ensure();
    if (!c || this.muted) return;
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
    const c = this.ensure();
    if (!c || this.muted) return;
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
