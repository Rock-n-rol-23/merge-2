// Весь звук синтезируется в WebAudio: файлов нет, вес нулевой, выключается мгновенно.
type Wave = OscillatorType;
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16]; // C D E G A C D E
const hz = (semi: number, base = 523.25) => base * 2 ** (semi / 12);
/** Звон прилёта награды — не чаще 8 раз в секунду. Отклик счётчика идёт в том же ритме. */
export const DING_MS = 125;

export class GameAudio {
  private ctx: BaseAudioContext | null = null;
  /** Он же, когда звук настоящий. Под тестом его нет. */
  private live: AudioContext | null = null;
  private sfx!: GainNode;
  private music!: GainNode;
  private noise!: AudioBuffer;
  private musicTimer = 0;
  private nextBar = 0;
  private bar = 0;
  private lastDing = 0;
  private paused = false;
  musicOn = true;
  sfxOn = true;
  /** Площадка просит тишину (CrazyGames muteAudio). */
  forceMute: () => boolean = () => false;

  /** Вызывать из обработчика касания: до него браузеры звук не дают. */
  unlock() {
    if (this.ctx) { if (!this.paused && this.live && this.live.state !== "running") void this.live.resume(); return; }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    // Проверки играют молча: браузер под управлением теста звучал бы через колонки, даже когда окна не видно. Руками — ?mute.
    // Офлайновый контекст проходит тот же код, но звуковую карту не открывает.
    const quiet = navigator.webdriver || new URLSearchParams(location.search).has("mute");
    const ctx: BaseAudioContext = quiet ? new OfflineAudioContext(1, 1, 44100) : (this.live = new Ctx());
    this.ctx = ctx;
    const master = ctx.createDynamicsCompressor();
    master.threshold.value = -14; master.ratio.value = 4;
    master.connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.connect(master);
    this.music = ctx.createGain(); this.music.connect(master);
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.apply();
    this.startAmbience();
    if (this.paused) void this.live?.suspend();
  }
  apply() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, mute = this.forceMute();
    // Без плавного ухода: выключение должно быть мгновенным.
    this.sfx.gain.cancelScheduledValues(t); this.music.gain.cancelScheduledValues(t);
    this.sfx.gain.setValueAtTime(this.sfxOn && !mute ? 0.55 : 0, t);
    this.music.gain.setValueAtTime(this.musicOn && !mute ? 0.2 : 0, t);
  }
  pause() { this.paused = true; void this.live?.suspend(); }
  resume() { this.paused = false; void this.live?.resume(); }

  private tone(f: number, dur: number, vol: number, wave: Wave = "sine", at = 0, out = this.sfx, attack = 0.004) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = wave; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02);
  }
  private hiss(dur: number, vol: number, freq: number, q = 1, at = 0, type: BiquadFilterType = "bandpass") {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.sfx); s.start(t, Math.random()); s.stop(t + dur + 0.02);
  }
  /** Маримба: основной тон и быстро гаснущий обертон ×4. */
  private marimba(f: number, vol = 0.5, at = 0, dur = 0.42) {
    this.tone(f, dur, vol, "sine", at);
    this.tone(f * 3.93, dur * 0.28, vol * 0.3, "sine", at);
    this.hiss(0.02, vol * 0.25, 2400, 1, at);
  }

  merge(combo: number, top: boolean) {
    const step = PENTA[Math.min(combo, PENTA.length - 1)]!;
    this.marimba(hz(step), 0.5);
    this.marimba(hz(step + 7), 0.2, 0.045);
    if (top) [0, 4, 7, 12, 16].forEach((s, i) => this.tone(hz(s), 1.1, 0.24, "sine", 0.06 + i * 0.06));
  }
  pick() { this.tone(660, 0.05, 0.12, "sine"); }
  put() { this.tone(230, 0.08, 0.22, "sine"); this.hiss(0.03, 0.1, 900); }
  back() { this.tone(190, 0.1, 0.16, "sine"); }
  tap() { this.tone(330 + Math.random() * 24, 0.07, 0.3, "triangle"); this.hiss(0.025, 0.16, 1500, 1.4); }
  empty() { this.tone(140, 0.12, 0.2, "sine"); }
  crate() { this.hiss(0.16, 0.4, 700, 0.8); this.tone(170, 0.09, 0.25, "triangle"); }
  web() { this.hiss(0.2, 0.12, 4200, 0.7); }
  sell() { this.tone(hz(7), 0.1, 0.2); this.tone(hz(12), 0.16, 0.2, "sine", 0.06); }
  order() {
    [0, 4, 7, 12].forEach((s, i) => this.tone(hz(s, 392), 0.55, 0.26, "triangle", i * 0.055));
    this.hiss(0.25, 0.08, 6500, 2, 0.1);
  }
  /** Прилёт награды: не чаще 8 раз в секунду. */
  ding(kind: "coins" | "gems" | "stars" | "energy") {
    const t = performance.now();
    if (t - this.lastDing < DING_MS) return;
    this.lastDing = t;
    const s = { coins: 16, gems: 21, stars: 19, energy: 12 }[kind];
    this.tone(hz(s), 0.22, 0.13); this.tone(hz(s + 12), 0.12, 0.05);
  }
  pop() { this.tone(900, 0.06, 0.2, "sine"); this.tone(420, 0.09, 0.14, "sine", 0.03); }
  chest() { this.crate(); [0, 4, 7, 11, 14].forEach((s, i) => this.tone(hz(s), 0.5, 0.16, "sine", 0.1 + i * 0.05)); }
  dust() { this.hiss(0.7, 0.22, 1100, 0.5); this.hiss(0.5, 0.12, 2600, 0.6, 0.15); }
  restore() {
    [0, 7, 12, 16, 19].forEach((s, i) => this.tone(hz(s, 261.63), 2.2, 0.2, i < 2 ? "triangle" : "sine", i * 0.03, this.sfx, 0.03));
    [24, 28, 31, 36].forEach((s, i) => this.tone(hz(s, 261.63), 0.7, 0.07, "sine", 0.35 + i * 0.09));
  }
  level() { [0, 4, 7, 12, 16, 19].forEach((s, i) => this.marimba(hz(s, 392), 0.35, i * 0.08, 0.6)); }
  /** Луч маяка: три тихие ноты вверх и лёгкий шелест света. */
  beam() { [7, 12, 19].forEach((n, i) => this.tone(hz(n), 0.42, 0.13, "sine", i * 0.07)); this.hiss(0.32, 0.07, 5200, 0.8); }
  ui() { this.tone(520, 0.05, 0.14, "sine"); }

  // ── фон: море, чайки, спокойное фортепиано ──
  private startAmbience() {
    const c = this.ctx!;
    const src = c.createBufferSource(), lp = c.createBiquadFilter(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
    src.buffer = this.noise; src.loop = true; lp.type = "lowpass"; lp.frequency.value = 520;
    g.gain.value = 0.16; lfo.frequency.value = 0.11; lg.gain.value = 0.1;
    lfo.connect(lg).connect(g.gain); src.connect(lp).connect(g).connect(this.music); src.start(); lfo.start();
    this.nextBar = c.currentTime + 0.4;
    this.musicTimer = window.setInterval(() => this.schedule(), 500);
  }
  private schedule() {
    const c = this.ctx;
    if (!c || (this.live && this.live.state !== "running") || !this.musicOn) { if (c) this.nextBar = Math.max(this.nextBar, c.currentTime + 0.2); return; }
    const BAR = 3.6; // ~67 ударов в минуту
    // F — C/E — Dm — Bb, вторая половина с Am: мягкий круг без напряжённых аккордов.
    const chords = [[-7, 0, 5, 9], [-8, 0, 4, 7], [-10, -3, 2, 5], [-14, -2, 2, 5], [-7, 0, 5, 9], [-15, -3, 0, 4], [-14, -2, 2, 5], [-12, 0, 4, 7]];
    const melody = [[12, 9, 14], [12, 7, 9], [5, 9, 12], [10, 9, 5], [17, 14, 12], [12, 9, 7], [10, 14, 12], [7, 9, 12]];
    while (this.nextBar < c.currentTime + 1.5) {
      const at = this.nextBar - c.currentTime, k = this.bar % 8, ch = chords[k]!;
      ch.forEach((s, i) => this.piano(hz(s, 261.63), at + i * 0.45, i ? 0.3 : 0.42));
      // Мелодия отдыхает каждый третий круг, чтобы не приедалась.
      if (Math.floor(this.bar / 8) % 3 !== 2) melody[k]!.forEach((s, i) => { if ((this.bar + i) % 4 !== 3) this.piano(hz(s, 523.25 / 2), at + 0.9 + i * 0.9, 0.34); });
      if (this.bar % 11 === 5) this.gull(at + 1.3);
      this.nextBar += BAR; this.bar++;
    }
  }
  private piano(f: number, at: number, vol: number) {
    this.tone(f, 2.6, vol, "sine", at, this.music, 0.012);
    this.tone(f * 2, 1.3, vol * 0.3, "sine", at, this.music, 0.01);
    this.tone(f * 3, 0.6, vol * 0.1, "sine", at, this.music, 0.008);
  }
  private gull(at: number) {
    const c = this.ctx!;
    for (let i = 0; i < 3; i++) {
      const t = c.currentTime + at + i * 0.32, o = c.createOscillator(), g = c.createGain();
      o.type = "triangle"; o.frequency.setValueAtTime(1150, t); o.frequency.linearRampToValueAtTime(1500, t + 0.07); o.frequency.exponentialRampToValueAtTime(900, t + 0.26);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.045, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.27);
      o.connect(g).connect(this.music); o.start(t); o.stop(t + 0.3);
    }
  }
  dispose() { clearInterval(this.musicTimer); void this.live?.close(); }
}
