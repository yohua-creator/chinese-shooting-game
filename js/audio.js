// 音效（Web Audio 合成，不需音檔）、背景音樂、中文朗讀
window.ZZ = window.ZZ || {};

ZZ.Audio = (() => {
  let ctx = null, master = null, bgmGain = null, bgmTimer = null, bgmStep = 0, bgmNext = 0;

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 0.6; master.connect(ctx.destination);
      bgmGain = ctx.createGain(); bgmGain.gain.value = 0.12; bgmGain.connect(master);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  const sfxOn = () => ZZ.Store.settings().sfx;

  function tone({ freq = 440, to = null, type = 'sine', dur = 0.2, vol = 0.3, delay = 0, out = null }) {
    if (!ensure()) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(out || master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function noise({ dur = 0.4, vol = 0.4, cutoff = 1200 }) {
    if (!ensure()) return;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff;
    const g = ctx.createGain(); g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(master);
    src.start();
  }

  const sfx = {
    laser() { if (sfxOn()) tone({ freq: 1400, to: 220, type: 'square', dur: 0.18, vol: 0.12 }); },
    boom() { if (sfxOn()) { noise({ dur: 0.5, vol: 0.5, cutoff: 900 }); tone({ freq: 120, to: 40, type: 'sine', dur: 0.4, vol: 0.4 }); } },
    wrong() { if (sfxOn()) { tone({ freq: 220, type: 'triangle', dur: 0.18, vol: 0.25 }); tone({ freq: 165, type: 'triangle', dur: 0.3, vol: 0.25, delay: 0.16 }); } },
    stroke() { if (sfxOn()) tone({ freq: 880, to: 1320, type: 'sine', dur: 0.1, vol: 0.12 }); },
    strokeBad() { if (sfxOn()) tone({ freq: 200, type: 'sine', dur: 0.12, vol: 0.15 }); },
    combo() { if (sfxOn()) [523, 659, 784, 1047].forEach((f, i) => tone({ freq: f, type: 'square', dur: 0.12, vol: 0.08, delay: i * 0.07 })); },
    cannon() { if (sfxOn()) { tone({ freq: 300, to: 60, type: 'sawtooth', dur: 0.5, vol: 0.2 }); noise({ dur: 0.6, vol: 0.3, cutoff: 600 }); } },
    win() { if (sfxOn()) [523, 659, 784, 659, 784, 1047].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.22, vol: 0.2, delay: i * 0.13 })); },
    lose() { if (sfxOn()) [392, 330, 262, 196].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.3, vol: 0.2, delay: i * 0.2 })); },
    click() { if (sfxOn()) tone({ freq: 660, type: 'sine', dur: 0.06, vol: 0.12 }); },
    // 寶藏島
    unlock() { if (sfxOn()) { tone({ freq: 1200, type: 'square', dur: 0.05, vol: 0.1 }); tone({ freq: 1600, type: 'square', dur: 0.06, vol: 0.1, delay: 0.07 }); } },
    chest() { if (sfxOn()) { noise({ dur: 0.25, vol: 0.25, cutoff: 500 }); tone({ freq: 330, to: 660, type: 'triangle', dur: 0.35, vol: 0.2, delay: 0.1 }); } },
    coin() { if (sfxOn()) [988, 1319].forEach((f, i) => tone({ freq: f, type: 'square', dur: 0.12, vol: 0.08, delay: i * 0.08 })); },
    thumb() { if (sfxOn()) [523, 784, 1047].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.18, vol: 0.18, delay: i * 0.09 })); },
    star() { if (sfxOn()) [784, 988, 1175, 1568, 1976, 2349].forEach((f, i) => tone({ freq: f, type: 'sine', dur: 0.3, vol: 0.18, delay: i * 0.08 })); },
  };

  // 背景音樂：簡單的太空感琶音循環
  const BGM_NOTES = [
    [220, 330, 440, 330], [196, 294, 392, 294], [175, 262, 349, 262], [196, 294, 392, 494],
  ];
  function scheduleBgm() {
    const stepDur = 0.22;
    while (bgmNext < ctx.currentTime + 0.5) {
      const bar = BGM_NOTES[Math.floor(bgmStep / 8) % BGM_NOTES.length];
      const n = bar[bgmStep % 4];
      const delay = Math.max(0, bgmNext - ctx.currentTime);
      tone({ freq: n * (bgmStep % 8 < 4 ? 1 : 2), type: 'triangle', dur: stepDur * 0.9, vol: 0.5, delay, out: bgmGain });
      if (bgmStep % 8 === 0) tone({ freq: bar[0] / 2, type: 'sine', dur: stepDur * 7, vol: 0.6, delay, out: bgmGain });
      bgmNext += stepDur; bgmStep++;
    }
  }
  function startBgm() {
    if (!ZZ.Store.settings().bgm || bgmTimer || !ensure()) return;
    bgmNext = ctx.currentTime + 0.1;
    bgmTimer = setInterval(scheduleBgm, 120);
  }
  function stopBgm() { clearInterval(bgmTimer); bgmTimer = null; }

  // 朗讀：放慢速度，字和詞語分開念，中間停一下
  const RATE = 0.6;          // 語速（1 = 正常）
  const GAP_MS = 450;        // 字和詞語之間停頓
  let zhVoice = null, speakToken = 0;
  function pickVoice() {
    if (!('speechSynthesis' in window)) return;
    const vs = speechSynthesis.getVoices();
    // 優先台灣口音，並優先音質較好的自然語音（Natural / Online / Google）
    const score = v => {
      let s = 0;
      if (/zh[-_]TW/i.test(v.lang)) s += 100; else if (/zh[-_]HK/i.test(v.lang)) s += 40; else if (/^zh/i.test(v.lang)) s += 30; else return -1;
      if (/natural|online|neural/i.test(v.name)) s += 20;
      if (/google/i.test(v.name)) s += 10;
      if (/yating|hsiaochen|hsiaoyu|meijia|美佳/i.test(v.name)) s += 5; // 咬字較清楚的女聲
      return s;
    };
    zhVoice = vs.filter(v => score(v) >= 0).sort((a, b) => score(b) - score(a))[0] || null;
  }
  if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }

  function utter(text) {
    const u = new SpeechSynthesisUtterance(text);
    u.voice = zhVoice; u.lang = zhVoice.lang; u.rate = RATE; u.pitch = 1; u.volume = 1;
    return u;
  }

  // parts：依序念出的片段，片段之間停頓
  function speak(...parts) {
    if (!ZZ.Store.settings().tts || !('speechSynthesis' in window)) return;
    if (!zhVoice) pickVoice();
    if (!zhVoice) return; // 沒有中文語音就只顯示文字
    const token = ++speakToken;
    speechSynthesis.cancel();
    const next = i => {
      if (token !== speakToken || i >= parts.length) return;
      const u = utter(parts[i]);
      u.onend = () => setTimeout(() => next(i + 1), GAP_MS);
      speechSynthesis.speak(u);
    };
    next(0);
  }
  const speakChar = ch => (ch.w ? speak(ch.c, ch.w) : speak(ch.c));
  const hasVoice = () => { pickVoice(); return !!zhVoice; };

  return { unlock: ensure, sfx, startBgm, stopBgm, speak, speakChar, hasVoice };
})();
