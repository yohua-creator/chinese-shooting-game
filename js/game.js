// 遊戲主體：階段一認字射擊 → 階段二寫字 Boss 戰
window.ZZ = window.ZZ || {};

ZZ.Game = (() => {
  const W = 1280, H = 720;
  const KAI = '"BiauKai","標楷體","DFKai-SB","Kaiti TC","STKaiti","Noto Serif TC","PMingLiU",serif';
  const SANS = '"BpmfHuninn","Noto Sans TC","Microsoft JhengHei","PingFang TC",sans-serif';
  const PHASE1_TIME = 180;           // 秒
  const WRITE_COUNT = 5;             // 階段二寫字數
  const WRITE_TIME_CHALLENGE = 30;   // 挑戰模式每字秒數
  const LANES = [320, 535, 750, 965, 1170];
  const SHIP_X1 = 745;                         // 階段一飛船位置
  const PROMPT1 = { x: 110, y: 330 };          // 階段一直式注音題目框中心
  const BOSS_X = 440, BOSS_SWING = 90, BOSS_SCALE = 0.85;
  const GALLERY = { x: 20, y: 122, size: 90, gap: 10 }; // 左邊的「我寫的字」縮圖
  const PRACTICE_TRACES = 3;      // 練習寫字：描紅次數
  const PRACTICE_FREE_TRIES = 3;  // 練習寫字：自己寫最多試幾次
  const PROMPT2 = { x: 762, y: 426 };          // 階段二題目框中心（手寫格左邊）
  const GROUND = 585;
  const PAD = { x: 840, y: 236, size: 380 };
  const BTNS = [
    { id: 'hint', label: '💡提示', x: 840, y: 636, w: 84, h: 56 },
    { id: 'clear', label: '↺重寫', x: 932, y: 636, w: 84, h: 56 },
    { id: 'skip', label: '⏭跳過', x: 1024, y: 636, w: 84, h: 56 },
    { id: 'done', label: '✔ 寫好了', x: 1116, y: 636, w: 104, h: 56 },
  ];
  const PAUSE_BTN = { x: 1232, y: 44, r: 28 };

  const rand = (a, b) => a + Math.random() * (b - a);
  const shuffle = arr => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  class Game {
    constructor(canvas, { chars, setId, setName, onEnd, onPause, practice = false }) {
      this.practiceMode = practice;    // 練習寫字模式（沒有射擊和 Boss）
      this.cv = canvas;
      this.ctx = canvas.getContext('2d');
      this.chars = chars;
      this.setId = setId; this.setName = setName;
      this.onEnd = onEnd; this.onPause = onPause;
      this.challenge = ZZ.Store.settings().mode === 'challenge';
      this.score = 0; this.combo = 0; this.maxCombo = 0;
      this.lives = this.challenge ? 3 : Infinity;
      this.answered = 0; this.correct = 0;
      this.wrongSet = new Set();       // 本關答錯的字
      this.particles = []; this.texts = []; this.lasers = []; this.timers = [];
      this.gallery = [];               // 寫過的字跡
      this.stars = Array.from({ length: 140 }, () => ({ x: rand(0, W), y: rand(0, H), z: rand(0.3, 1.5) }));
      this.ship = { x: SHIP_X1, y: 650, angle: 0 };
      this.paused = false; this.over = false;
      this.t = 0;
      // 預先載入筆劃資料
      this.strokeData = {};
      this.strokeReady = Promise.all(chars.map(ch => ZZ.Strokes.load(ch.c).then(d => { this.strokeData[ch.c] = d; })));

      this.bindInput();
      this.resize();
      this._onResize = () => this.resize();
      window.addEventListener('resize', this._onResize);
      if (this.practiceMode) this.startPractice(); else this.startPhase1Intro();
      this.last = performance.now();
      this._loop = now => this.loop(now);
      this.raf = requestAnimationFrame(this._loop);
    }

    destroy() {
      this.over = true;
      cancelAnimationFrame(this.raf);
      window.removeEventListener('resize', this._onResize);
      this.cv.onpointerdown = this.cv.onpointermove = this.cv.onpointerup = this.cv.onpointercancel = null;
    }

    // ---------- 基礎 ----------
    resize() {
      const box = this.cv.parentElement.getBoundingClientRect();
      const k = Math.min(box.width / W, box.height / H);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.cv.style.width = W * k + 'px';
      this.cv.style.height = H * k + 'px';
      this.cv.width = Math.round(W * k * dpr);
      this.cv.height = Math.round(H * k * dpr);
      this.k = this.cv.width / W;
    }

    after(sec, fn) { this.timers.push({ t: sec, fn }); }

    loop(now) {
      if (this.over) return;
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      if (!this.paused) this.update(dt);
      this.draw();
      this.raf = requestAnimationFrame(this._loop);
    }

    pause() { if (this.paused || this.over) return; this.paused = true; ZZ.Audio.stopBgm(); this.onPause(); }
    resume() { this.paused = false; this.last = performance.now(); ZZ.Audio.startBgm(); }

    toLogical(e) {
      const r = this.cv.getBoundingClientRect();
      return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
    }

    bindInput() {
      this.cv.onpointerdown = e => {
        e.preventDefault();
        ZZ.Audio.unlock();
        const p = this.toLogical(e);
        if (Math.hypot(p.x - PAUSE_BTN.x, p.y - PAUSE_BTN.y) < PAUSE_BTN.r + 8) { this.pause(); return; }
        if (this.paused) return;
        if (this.phase === 'p1') this.p1Tap(p);
        else if (this.phase === 'p2') this.p2Down(p, e);
      };
      this.cv.onpointermove = e => { if (this.phase === 'p2' && !this.paused) this.p2Move(this.toLogical(e)); };
      this.cv.onpointerup = this.cv.onpointercancel = e => { if (this.phase === 'p2' && !this.paused) this.p2Up(); };
    }

    banner(text, sub, dur = 1.8) { this.bannerInfo = { text, sub, t: dur, dur }; }

    addScore(base, x, y) {
      const mult = this.multiplier();
      const pts = Math.round(base * mult);
      this.score += pts;
      this.texts.push({ x, y, text: '+' + pts, life: 1, color: '#ffe066', size: 40 });
    }
    multiplier() { return Math.min(3, 1 + 0.5 * Math.floor(this.combo / 5)); }

    hitRight(ch, x, y) {
      this.combo++; this.maxCombo = Math.max(this.maxCombo, this.combo);
      if (this.combo % 5 === 0) {
        ZZ.Audio.sfx.combo();
        this.texts.push({ x: W / 2, y: 300, text: `連擊 ${this.combo}！得分 ×${this.multiplier()}`, life: 1.4, color: '#7cf3ff', size: 44 });
      }
      this.answered++; this.correct++;
      ZZ.Store.recordRight(ch);
    }

    hitWrong(ch) {
      this.combo = 0; this.answered++;
      this.wrongSet.add(ch.c);
      ZZ.Store.recordWrong(ch);
      ZZ.Audio.sfx.wrong();
      if (this.challenge) {
        this.lives--;
        this.shake = 0.4;
        if (this.lives <= 0) { this.after(1.2, () => this.finish(false)); return false; }
      }
      return true;
    }

    explode(x, y, n = 40, colors = ['#ffe066', '#ff8fab', '#7cf3ff', '#b28dff', '#ffffff']) {
      for (let i = 0; i < n; i++) {
        const a = rand(0, Math.PI * 2), s = rand(80, 420);
        this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.5, 1.1), max: 1.1, color: colors[i % colors.length], size: rand(3, 8), star: Math.random() < 0.3 });
      }
    }

    // ---------- 階段一：認字射擊 ----------
    startPhase1Intro() {
      this.phase = 'intro1';
      this.banner('階段一：認字射擊', '看注音，點選正確的字！');
      const mist = ZZ.Store.mistakes();
      const inBook = shuffle(this.chars.filter(c => mist[c.c]));
      const others = shuffle(this.chars.filter(c => !mist[c.c]));
      this.queue = inBook.concat(others);
      this.requeued = new Set();
      this.timeLeft = PHASE1_TIME;
      this.rocks = [];
      this.after(1.8, () => { this.phase = 'p1'; this.nextQuestion(); });
    }

    pickDistractors(target, k) {
      const tz = target.z;
      const ok = c => c !== target.c && (!ZZ.DICT[c] || ZZ.DICT[c].z !== tz);
      let cands = [];
      if (this.challenge) cands = shuffle((ZZ.SIMILAR[target.c] || []).filter(ok)).slice(0, 2);
      const pool = shuffle(this.chars.filter(ch => ch.z !== tz && ch.c !== target.c).map(ch => ch.c));
      for (const c of pool) if (cands.length < k && !cands.includes(c)) cands.push(c);
      if (cands.length < k) {
        const extra = shuffle(Object.keys(ZZ.DICT).filter(c => ok(c) && !cands.includes(c)));
        while (cands.length < k && extra.length) cands.push(extra.pop());
      }
      return cands.slice(0, k);
    }

    nextQuestion() {
      if (this.over) return;
      if (!this.queue.length || this.timeLeft <= 0) { this.endPhase1(); return; }
      const target = this.queue.shift();
      this.target = target;
      this.resolving = false;
      this.qWrong = false;
      const k = this.challenge ? 3 : 2;
      const labels = shuffle([target.c, ...this.pickDistractors(target, k)]);
      const lanes = shuffle(LANES).slice(0, labels.length);
      const progress = 1 - this.queue.length / Math.max(1, this.chars.length);
      const speed = (this.challenge ? 58 : 34) + progress * (this.challenge ? 22 : 10);
      const hues = shuffle([280, 200, 20, 330, 160]);
      this.rocks = labels.map((c, i) => ({
        c, correct: c === target.c,
        x: lanes[i] + rand(-25, 25), y: -70 - i * rand(30, 70),
        vy: speed, r: 58, hue: hues[i], rot: rand(0, 6), spin: rand(-0.6, 0.6),
        alive: true, shakeT: 0, fade: 1, craters: Array.from({ length: 3 }, () => ({ a: rand(0, 6.28), d: rand(0.3, 0.7), r: rand(6, 12) })),
      }));
    }

    p1Tap(p) {
      if (this.resolving) return;
      const rock = this.rocks.find(r => r.alive && Math.hypot(r.x - p.x, r.y - p.y) < r.r + 14);
      if (!rock) return;
      if (rock.correct) this.shootRock(rock, true);
      else {
        rock.shakeT = 0.5;
        this.revealAnswer();
      }
    }

    shootRock(rock, scored) {
      this.resolving = true;
      const s = this.ship;
      s.angle = Math.atan2(rock.y - s.y, rock.x - s.x) + Math.PI / 2;
      this.lasers.push({ x1: s.x, y1: s.y - 30, x2: rock.x, y2: rock.y, life: 0.25, color: scored ? '#7cf3ff' : '#9dffb0' });
      ZZ.Audio.sfx.laser();
      this.after(0.12, () => {
        rock.alive = false;
        ZZ.Audio.sfx.boom();
        this.explode(rock.x, rock.y);
        if (scored) { this.hitRight(this.target, rock.x, rock.y); this.addScore(10, rock.x, rock.y - 40); }
        ZZ.Audio.speakChar(this.target);
        if (this.target.w) this.texts.push({ x: rock.x, y: rock.y + 10, text: this.target.w, life: 2.2, color: '#ffffff', size: 40, font: KAI });
        this.rocks.forEach(r => { if (r.alive) r.leaving = true; });
      });
      this.after(2.4, () => this.nextQuestion()); // 等朗讀念完
    }

    revealAnswer() {
      this.resolving = true;
      const cont = this.hitWrong(this.target);
      if (!this.requeued.has(this.target.c)) { this.requeued.add(this.target.c); this.queue.push(this.target); }
      const right = this.rocks.find(r => r.correct);
      if (right) { right.reveal = true; right.vy = 0; right.revealY = Math.min(GROUND - 40, Math.max(300, right.y)); }
      if (!cont) return;
      this.after(1.4, () => { if (right && right.alive) this.shootRock(right, false); else this.nextQuestion(); });
    }

    updatePhase1(dt) {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0 && !this.resolving) { this.timeLeft = 0; this.endPhase1(); return; }
      for (const r of this.rocks) {
        if (!r.alive) continue;
        r.rot += r.spin * dt;
        if (r.shakeT > 0) r.shakeT -= dt;
        if (r.leaving) { r.fade -= dt * 2; r.y -= 60 * dt; if (r.fade <= 0) r.alive = false; continue; }
        if (r.revealY != null) r.y += (r.revealY - r.y) * Math.min(1, dt * 6);
        r.y += r.vy * dt;
        if (r.correct && r.y > GROUND && !this.resolving) { r.y = GROUND; this.revealAnswer(); }
        if (!r.correct && r.y > GROUND + 40) { r.fade -= dt * 2; if (r.fade <= 0) r.alive = false; }
      }
      // 船頭慢慢回正
      this.ship.angle *= 0.92;
    }

    endPhase1() {
      if (this.phase !== 'p1') return;
      this.phase = 'intro2';
      this.p1Bonus = Math.max(0, Math.round(this.timeLeft / 2));
      this.rocks = [];
      this.banner('階段二：寫字 Boss 戰', '寫出正確的字，用主砲打倒 Boss！', 2.2);
      this.strokeReady.then(() => this.after(2.2, () => this.startPhase2()));
    }

    // ---------- 階段二：寫字 Boss 戰 ----------
    startPhase2() {
      if (this.over) return;
      const has = this.chars.filter(ch => this.strokeData[ch.c]);
      if (!has.length) {
        this.texts.push({ x: W / 2, y: H / 2, text: '筆劃資料載入失敗（需要網路），略過寫字階段', life: 2.5, color: '#ffb3b3', size: 32 });
        this.after(2.5, () => this.finish(true));
        return;
      }
      const mist = ZZ.Store.mistakes();
      const a = shuffle(has.filter(c => this.wrongSet.has(c.c)));
      const b = shuffle(has.filter(c => !this.wrongSet.has(c.c) && mist[c.c]));
      const c = shuffle(has.filter(x => !this.wrongSet.has(x.c) && !mist[x.c]));
      this.writeQueue = a.concat(b, c).slice(0, Math.min(WRITE_COUNT, has.length));
      this.boss = { x: BOSS_X, y: 190, hp: this.writeQueue.length, max: this.writeQueue.length, hitT: 0, t: 0, enter: 0 };
      this.ship.x = BOSS_X; this.ship.angle = 0;
      this.phase = 'p2';
      this.nextWrite();
    }

    nextWrite() {
      if (this.over) return;
      if (!this.writeQueue.length) { this.endPhase2(); return; }
      const ch = this.writeQueue.shift();
      this.w = {
        ch, data: this.strokeData[ch.c], inks: [], stroke: null,
        hintUsed: false, showHint: false, locked: false, check: null, wrongOnce: false,
        timeLeft: WRITE_TIME_CHALLENGE, reveal: 0,
      };
    }

    inPad(p) { return p.x >= PAD.x && p.x <= PAD.x + PAD.size && p.y >= PAD.y && p.y <= PAD.y + PAD.size; }

    p2Down(p, e) {
      const w = this.w; if (!w || w.locked) return;
      const btn = BTNS.find(b => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
      if (btn) { ZZ.Audio.sfx.click(); this.p2Button(btn.id); return; }
      if (this.inPad(p)) {
        w.stroke = [{ x: p.x, y: p.y, w: 16 }];
        try { this.cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      }
    }
    // 筆跡：寫得快筆畫細、寫得慢筆畫粗，像毛筆／鉛筆的字跡
    p2Move(p) {
      const w = this.w; if (!w || !w.stroke) return;
      const last = w.stroke[w.stroke.length - 1];
      const d = Math.hypot(p.x - last.x, p.y - last.y);
      if (d < 2) return;
      const target = Math.max(9, Math.min(22, 22 - d * 0.45));
      w.stroke.push({ x: Math.min(PAD.x + PAD.size, Math.max(PAD.x, p.x)), y: Math.min(PAD.y + PAD.size, Math.max(PAD.y, p.y)), w: last.w * 0.65 + target * 0.35 });
    }
    p2Up() {
      const w = this.w; if (!w || !w.stroke) return;
      w.inks.push(w.stroke); w.stroke = null;
    }

    p2Button(id) {
      const w = this.w;
      if (id === 'hint') { if (w.stage === 'trace') return; w.showHint = !w.showHint; w.hintUsed = true; }
      else if (id === 'clear') { w.inks = []; }
      else if (id === 'skip') { if (this.practiceMode) this.practiceSkip(); else this.writeFail(); }
      else if (id === 'done') this.submitWrite();
    }

    // ---------- 練習寫字模式 ----------
    // 每個字：描紅 3 次（格子裡一直有淡淡的字）→ 空白格子自己寫 1 次 → 字跡放到左邊 → 下一個字
    startPractice() {
      this.phase = 'intro-pw';
      this.banner('✏️ 練習寫字', '每個字先描 3 次，再自己寫 1 次', 2.2);
      this.strokeReady.then(() => this.after(2.2, () => {
        this.pQueue = this.chars.filter(ch => this.strokeData[ch.c]);
        this.pTotal = this.pQueue.length;
        if (!this.pTotal) {
          this.texts.push({ x: W / 2, y: H / 2, text: '筆劃資料載入失敗（需要網路）', life: 2.5, color: '#ffb3b3', size: 32 });
          this.after(2.5, () => this.finishPractice());
          return;
        }
        this.phase = 'p2';
        this.nextPractice();
      }));
    }

    nextPractice() {
      if (this.over) return;
      if (!this.pQueue.length) { this.finishPractice(); return; }
      const ch = this.pQueue.shift();
      this.w = {
        ch, data: this.strokeData[ch.c], inks: [], stroke: null,
        hintUsed: false, showHint: true, locked: false, check: null, wrongOnce: false,
        stage: 'trace', traced: 0, freeFails: 0, reveal: 0, timeLeft: Infinity,
      };
      ZZ.Audio.speakChar(ch);
    }

    practiceSubmit(res) {
      const w = this.w;
      if (w.stage === 'trace') {
        if (res.ok) {
          w.traced++; w.locked = true; w.good = 0.001;
          ZZ.Audio.sfx.stroke();
          const done = w.traced >= PRACTICE_TRACES;
          this.texts.push({ x: PAD.x + PAD.size / 2, y: PAD.y - 70, text: done ? '描好了！換你自己寫寫看' : `很好！描寫 ${w.traced} / ${PRACTICE_TRACES}`, life: 1.3, color: '#9dffb0', size: 32 });
          this.after(0.9, () => {
            w.inks = []; w.locked = false; w.good = 0;
            if (done) { w.stage = 'free'; w.showHint = false; w.hintUsed = false; }
          });
        } else this.practiceRetry(res, '沿著淡淡的字再描一次');
        return;
      }
      // 自己寫
      if (res.ok) {
        w.locked = true; w.good = 0.001;
        if (!w.wrongOnce) ZZ.Store.recordRight(w.ch);
        this.gallery.push({ c: w.ch.c, z: w.ch.z, inks: w.inks, ok: !w.wrongOnce && !w.hintUsed });
        ZZ.Audio.sfx.combo();
        this.explode(PAD.x + PAD.size / 2, PAD.y + PAD.size / 2, 50);
        this.texts.push({ x: PAD.x + PAD.size / 2, y: PAD.y - 70, text: w.wrongOnce || w.hintUsed ? '寫對了！' : '太棒了！一次就寫對', life: 1.6, color: '#9dffb0', size: 34 });
        this.after(0.3, () => ZZ.Audio.speakChar(w.ch));
        this.after(2.6, () => this.nextPractice());
      } else {
        w.freeFails++;
        if (!w.wrongOnce) { w.wrongOnce = true; ZZ.Store.recordWrong(w.ch); }
        if (w.freeFails >= PRACTICE_FREE_TRIES) {
          // 試了幾次還是不對：留下字跡、標示要再加油，換下一個字
          w.locked = true; w.check = { t: 0, missing: new Set(res.missing) };
          ZZ.Audio.sfx.wrong();
          this.gallery.push({ c: w.ch.c, z: w.ch.z, inks: w.inks, ok: false });
          this.texts.push({ x: PAD.x + PAD.size / 2, y: PAD.y - 70, text: '沒關係，下次再加油！', life: 2, color: '#ffd166', size: 32 });
          this.after(2.4, () => this.nextPractice());
        } else this.practiceRetry(res, '看看紅色的筆劃，再寫一次');
      }
    }

    practiceRetry(res, msg) {
      const w = this.w;
      w.locked = true; w.check = { t: 0, missing: new Set(res.missing) };
      ZZ.Audio.sfx.wrong();
      this.texts.push({ x: PAD.x + PAD.size / 2, y: PAD.y - 70, text: msg, life: 2, color: '#ffb3b3', size: 30 });
      this.after(2.0, () => { if (this.w === w) { w.inks = []; w.check = null; w.locked = false; } });
    }

    practiceSkip() {
      const w = this.w; if (w.locked) return;
      w.locked = true; w.reveal = 0.001;
      if (!w.wrongOnce) { w.wrongOnce = true; ZZ.Store.recordWrong(w.ch); }
      this.gallery.push({ c: w.ch.c, z: w.ch.z, inks: w.inks, ok: false, skipped: true });
      ZZ.Audio.speakChar(w.ch);
      this.after(2.4, () => this.nextPractice());
    }

    // 字跡轉成小圖片（透明底，給完成證明用）
    inkImage(inks, size = 160) {
      const cv = document.createElement('canvas');
      cv.width = cv.height = size;
      this.drawInk(cv.getContext('2d'), inks, 0, 0, size / PAD.size, '#1f1a33');
      return cv.toDataURL('image/png');
    }

    finishPractice() {
      if (this.finished) return;
      this.finished = true;
      this.over = true;
      cancelAnimationFrame(this.raf);
      ZZ.Audio.stopBgm();
      this.onEnd({
        practice: true,
        items: this.gallery.map(g => ({ c: g.c, z: g.z, ok: g.ok, skipped: !!g.skipped, img: this.inkImage(g.inks) })),
      });
    }

    // 寫好了：比對整個字
    submitWrite() {
      const w = this.w;
      if (!w.inks.length) {
        this.texts.push({ x: PAD.x + PAD.size / 2, y: PAD.y + PAD.size / 2, text: '先寫字喔！', life: 1, color: '#ff8fab', size: 40 });
        return;
      }
      const s = PAD.size / 1024;
      const user = w.inks.map(st => st.map(p => [(p.x - PAD.x) / s, 900 - (p.y - PAD.y) / s]));
      const res = ZZ.Strokes.judge(w.data, user);
      if (this.practiceMode) this.practiceSubmit(res);
      else if (res.ok) this.writeSuccess();
      else this.writeWrong(res);
    }

    // 寫錯：顯示正確的字疊在字跡上，再讓小朋友重寫一次（之後寫對只拿提示分）
    writeWrong(res) {
      const w = this.w;
      w.locked = true; w.hintUsed = true;
      w.check = { t: 0, missing: new Set(res.missing) };
      this.texts.push({ x: PAD.x + PAD.size / 2, y: PAD.y - 70, text: '不太對，看看正確的字再寫一次', life: 2, color: '#ffb3b3', size: 30 });
      let cont = true;
      if (!w.wrongOnce) { w.wrongOnce = true; cont = this.hitWrong(w.ch); }
      else { this.combo = 0; ZZ.Audio.sfx.wrong(); }
      if (!cont) { this.gallery.push({ c: w.ch.c, inks: w.inks, ok: false }); return; }
      this.after(2.2, () => { if (this.w === w) { w.inks = []; w.check = null; w.locked = false; } });
    }

    writeSuccess() {
      const w = this.w; w.locked = true; w.good = 0.001;
      this.gallery.push({ c: w.ch.c, inks: w.inks, ok: true });
      if (w.wrongOnce) { this.combo++; this.maxCombo = Math.max(this.maxCombo, this.combo); } // 這個字已算過一次錯
      else this.hitRight(w.ch);
      const b = this.boss;
      this.lasers.push({ x1: this.ship.x, y1: this.ship.y - 30, x2: b.x, y2: b.y + 40, life: 0.5, color: '#ffe066', width: 18 });
      ZZ.Audio.sfx.cannon();
      this.after(0.2, () => {
        b.hp--; b.hitT = 0.5;
        this.explode(b.x + rand(-80, 80), b.y + rand(0, 50), 50);
        this.addScore(w.hintUsed ? 10 : 30, b.x, b.y - 40);
        ZZ.Audio.speakChar(w.ch);
        this.texts.push({ x: PAD.x + PAD.size / 2, y: PAD.y - 70, text: w.hintUsed ? '寫對了！' : '太棒了！', life: 1.2, color: '#9dffb0', size: 40 });
      });
      this.after(2.6, () => this.nextWrite()); // 等朗讀念完
    }

    // 跳過或時間到：顯示正確的字，換下一個
    writeFail() {
      const w = this.w; if (w.locked) return;
      w.locked = true; w.reveal = 0.001;
      this.gallery.push({ c: w.ch.c, inks: w.inks, ok: false });
      let cont = true;
      if (!w.wrongOnce) { w.wrongOnce = true; cont = this.hitWrong(w.ch); }
      else { this.combo = 0; ZZ.Audio.sfx.wrong(); }
      ZZ.Audio.speakChar(w.ch);
      if (cont) this.after(2.8, () => this.nextWrite());
    }

    updatePhase2(dt) {
      const b = this.boss;
      if (b) {
        b.t += dt; b.enter = Math.min(1, b.enter + dt);
        b.x = BOSS_X + Math.sin(b.t * 0.7) * BOSS_SWING;
        if (b.hitT > 0) b.hitT -= dt;
        this.ship.x += (b.x - this.ship.x) * Math.min(1, dt * 2);
      }
      const w = this.w;
      if (!w) return;
      if (w.check) w.check.t += dt;
      if (w.reveal > 0) w.reveal += dt;
      if (w.good > 0) w.good += dt;
      if (this.challenge && !w.locked) {
        w.timeLeft -= dt;
        if (w.timeLeft <= 0) { w.timeLeft = 0; this.writeFail(); }
      }
    }

    endPhase2() {
      this.phase = 'outro';
      if (this.boss.hp <= 0) {
        this.explode(this.boss.x, this.boss.y, 120);
        ZZ.Audio.sfx.boom();
        this.boss.dead = true;
        this.banner('打倒 Boss 了！', '', 1.6);
      } else {
        this.boss.flee = true;
        this.banner('Boss 逃走了！', '下次把它打倒吧', 1.6);
      }
      this.after(1.8, () => this.finish(true));
    }

    finish(completed) {
      if (this.finished) return;
      this.finished = true;
      ZZ.Audio.stopBgm();
      const bonus = completed ? (this.p1Bonus || 0) : 0;
      this.score += bonus;
      const acc = this.answered ? this.correct / this.answered : 0;
      const stars = !completed ? 0 : acc >= 0.9 ? 3 : acc >= 0.7 ? 2 : 1;
      completed ? ZZ.Audio.sfx.win() : ZZ.Audio.sfx.lose();
      this.over = true;
      cancelAnimationFrame(this.raf);
      this.onEnd({
        completed, score: this.score, bonus, stars, accuracy: acc,
        answered: this.answered, correct: this.correct, maxCombo: this.maxCombo,
        wrong: this.chars.filter(c => this.wrongSet.has(c.c)),
      });
    }

    // ---------- 更新 ----------
    update(dt) {
      this.t += dt;
      for (const s of this.stars) { s.y += s.z * 40 * dt; if (s.y > H) { s.y = 0; s.x = rand(0, W); } }
      for (let i = this.timers.length - 1; i >= 0; i--) {
        const tm = this.timers[i]; tm.t -= dt;
        if (tm.t <= 0) { this.timers.splice(i, 1); tm.fn(); if (this.over) return; }
      }
      if (this.bannerInfo) { this.bannerInfo.t -= dt; if (this.bannerInfo.t <= 0) this.bannerInfo = null; }
      if (this.shake > 0) this.shake -= dt;
      if (this.phase === 'p1') this.updatePhase1(dt);
      else if (this.phase === 'p2') this.updatePhase2(dt);
      else if (this.phase === 'outro' && this.boss) { this.boss.t += dt; if (this.boss.flee) this.boss.y -= 200 * dt; }
      for (const p of this.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.97; p.vy *= 0.97; p.life -= dt; }
      this.particles = this.particles.filter(p => p.life > 0);
      for (const t of this.texts) { t.y -= 30 * dt; t.life -= dt; }
      this.texts = this.texts.filter(t => t.life > 0);
      for (const l of this.lasers) l.life -= dt;
      this.lasers = this.lasers.filter(l => l.life > 0);
      if (this.badStrokeTrail) { this.badStrokeTrail.life -= dt; if (this.badStrokeTrail.life <= 0) this.badStrokeTrail = null; }
    }

    // ---------- 繪圖 ----------
    draw() {
      const c = this.ctx;
      c.setTransform(this.k, 0, 0, this.k, 0, 0);
      // 背景
      const g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#0b0630'); g.addColorStop(1, '#1d1257');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      if (this.shake > 0) c.translate(rand(-8, 8) * this.shake, rand(-8, 8) * this.shake);
      for (const s of this.stars) {
        c.globalAlpha = 0.4 + 0.4 * Math.sin(this.t * 2 + s.x);
        c.fillStyle = '#fff'; c.fillRect(s.x, s.y, s.z * 2, s.z * 2);
      }
      c.globalAlpha = 1;
      this.drawPlanet(c);

      if (this.phase === 'p1' || this.phase === 'intro1') this.drawPhase1(c);
      if (this.boss && (this.phase === 'p2' || this.phase === 'outro')) this.drawBoss(c);
      if (!this.practiceMode) this.drawShip(c, this.ship.x, this.ship.y, this.ship.angle);
      if (this.phase === 'p2' && this.w) this.drawPad(c);
      if (this.practiceMode && this.phase === 'p2' && this.w) this.drawPracticeSteps(c);
      if ((this.phase === 'p2' || this.phase === 'outro') && this.gallery.length) this.drawGallery(c);

      for (const l of this.lasers) {
        c.save();
        c.globalAlpha = Math.min(1, l.life * 5);
        c.strokeStyle = l.color; c.lineWidth = l.width || 8; c.lineCap = 'round';
        c.shadowColor = l.color; c.shadowBlur = 25;
        c.beginPath(); c.moveTo(l.x1, l.y1); c.lineTo(l.x2, l.y2); c.stroke();
        c.strokeStyle = '#fff'; c.lineWidth = (l.width || 8) / 3; c.stroke();
        c.restore();
      }
      for (const p of this.particles) {
        c.globalAlpha = Math.max(0, p.life / p.max);
        c.fillStyle = p.color;
        if (p.star) this.starShape(c, p.x, p.y, p.size * 1.6);
        else { c.beginPath(); c.arc(p.x, p.y, p.size, 0, Math.PI * 2); c.fill(); }
      }
      c.globalAlpha = 1;
      for (const t of this.texts) {
        c.globalAlpha = Math.min(1, t.life * 2);
        c.font = `bold ${t.size}px ${t.font || SANS}`;
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.lineWidth = 6; c.strokeStyle = 'rgba(0,0,0,0.6)'; c.strokeText(t.text, t.x, t.y);
        c.fillStyle = t.color; c.fillText(t.text, t.x, t.y);
      }
      c.globalAlpha = 1;
      this.drawHud(c);
      if (this.bannerInfo) this.drawBanner(c);
    }

    starShape(c, x, y, r) {
      c.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r;
        c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      c.closePath(); c.fill();
    }

    drawPlanet(c) {
      c.save();
      const g = c.createRadialGradient(1120, 760, 40, 1120, 800, 260);
      g.addColorStop(0, '#6a5cff'); g.addColorStop(1, 'rgba(60,40,160,0)');
      c.fillStyle = g; c.beginPath(); c.arc(1120, 820, 260, 0, Math.PI * 2); c.fill();
      c.restore();
    }

    drawShip(c, x, y, angle) {
      c.save(); c.translate(x, y); c.rotate(angle);
      // 火焰
      const fl = 18 + Math.sin(this.t * 30) * 6;
      c.fillStyle = '#ffb347';
      c.beginPath(); c.moveTo(-12, 28); c.lineTo(0, 28 + fl); c.lineTo(12, 28); c.fill();
      // 機翼
      c.fillStyle = '#ff6b9a';
      c.beginPath(); c.moveTo(-14, 0); c.lineTo(-46, 30); c.lineTo(-14, 26); c.fill();
      c.beginPath(); c.moveTo(14, 0); c.lineTo(46, 30); c.lineTo(14, 26); c.fill();
      // 機身
      const g = c.createLinearGradient(-20, 0, 20, 0);
      g.addColorStop(0, '#c9d6ff'); g.addColorStop(0.5, '#ffffff'); g.addColorStop(1, '#9fb0ff');
      c.fillStyle = g;
      c.beginPath(); c.moveTo(0, -42); c.quadraticCurveTo(24, -6, 18, 30); c.lineTo(-18, 30); c.quadraticCurveTo(-24, -6, 0, -42); c.fill();
      c.fillStyle = '#4ad7ff';
      c.beginPath(); c.ellipse(0, -8, 9, 14, 0, 0, Math.PI * 2); c.fill();
      c.restore();
    }

    drawPhase1(c) {
      // 地面警戒線
      c.strokeStyle = 'rgba(255,120,150,0.35)'; c.setLineDash([12, 10]); c.lineWidth = 3;
      c.beginPath(); c.moveTo(0, GROUND + 60); c.lineTo(W, GROUND + 60); c.stroke(); c.setLineDash([]);
      for (const r of (this.rocks || [])) {
        if (!r.alive) continue;
        const sx = r.shakeT > 0 ? Math.sin(r.shakeT * 60) * 10 : 0;
        c.save(); c.globalAlpha = Math.max(0, r.fade);
        c.translate(r.x + sx, r.y);
        if (r.reveal) {
          const pulse = 1 + 0.08 * Math.sin(this.t * 10);
          c.strokeStyle = '#9dffb0'; c.lineWidth = 8; c.shadowColor = '#9dffb0'; c.shadowBlur = 30;
          c.beginPath(); c.arc(0, 0, r.r * 1.25 * pulse, 0, Math.PI * 2); c.stroke();
          c.shadowBlur = 0;
        }
        c.save(); c.rotate(r.rot);
        const g = c.createRadialGradient(-18, -18, 8, 0, 0, r.r);
        const wrongTint = r.shakeT > 0;
        g.addColorStop(0, wrongTint ? '#ff9a9a' : `hsl(${r.hue},80%,72%)`);
        g.addColorStop(1, wrongTint ? '#b02a2a' : `hsl(${r.hue},60%,38%)`);
        c.fillStyle = g;
        c.beginPath(); c.arc(0, 0, r.r, 0, Math.PI * 2); c.fill();
        c.fillStyle = 'rgba(0,0,0,0.15)';
        for (const cr of r.craters) { c.beginPath(); c.arc(Math.cos(cr.a) * r.r * cr.d, Math.sin(cr.a) * r.r * cr.d, cr.r, 0, Math.PI * 2); c.fill(); }
        c.restore();
        c.font = `bold 66px ${KAI}`; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.lineWidth = 8; c.strokeStyle = 'rgba(20,10,50,0.75)'; c.strokeText(r.c, 0, 4);
        c.fillStyle = '#fff'; c.fillText(r.c, 0, 4);
        c.restore();
      }
      // 題目框
      if (this.target && this.phase === 'p1') {
        this.drawPrompt(c, PROMPT1.x, PROMPT1.y, this.target.z, '找出這個字', 150, 300, 68);
        // 時間條（題目框下方）
        const f = Math.max(0, this.timeLeft / PHASE1_TIME);
        const bx = PROMPT1.x - 75, by = PROMPT1.y + 170;
        c.fillStyle = 'rgba(255,255,255,0.15)'; this.rr(c, bx, by, 150, 12, 6); c.fill();
        c.fillStyle = f > 0.25 ? '#7cf3ff' : '#ff8fab'; this.rr(c, bx, by, 150 * f, 12, 6); c.fill();
      }
    }

    // 直式注音題目框
    drawPrompt(c, x, y, zhuyin, label, bw, bh, size) {
      c.save();
      c.fillStyle = 'rgba(255,255,255,0.95)';
      this.rr(c, x - bw / 2, y - bh / 2, bw, bh, 22); c.fill();
      c.strokeStyle = '#ffd166'; c.lineWidth = 5; c.stroke();
      c.fillStyle = '#ff6b9a'; this.rr(c, x - 64, y - bh / 2 - 16, 128, 30, 15); c.fill();
      c.font = `bold 18px ${SANS}`; c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(label, x, y - bh / 2 - 1);
      this.drawZhuyin(c, x - size * 0.12, y + 6, zhuyin, size, '#2b1c6b');
      c.restore();
    }

    // 直式注音：符號由上往下排，聲調在右側，輕聲在上方
    drawZhuyin(c, x, y, z, size, color) {
      const { syms, tone } = ZZ.parseZhuyin(z);
      const step = size * 0.92;
      const top = y - (syms.length * step) / 2;
      c.save();
      c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = `bold ${size}px ${KAI}`;
      syms.forEach((s, i) => c.fillText(s, x, top + step * (i + 0.5)));
      if (tone === '˙') {
        c.fillText('˙', x, top - step * 0.3);
      } else if (tone) {
        // 聲調放在最後一個符號的右上方
        const last = top + step * (syms.length - 0.5);
        c.font = `bold ${size * 0.8}px ${KAI}`;
        c.fillText(tone, x + size * 0.62, syms.length > 1 ? last - step * 0.45 : last - step * 0.1);
      }
      c.restore();
    }

    drawBoss(c) {
      const b = this.boss;
      if (b.dead) return;
      c.save();
      const enterY = b.y - (1 - b.enter) * 300;
      c.translate(b.x, enterY);
      c.scale(BOSS_SCALE, BOSS_SCALE);
      if (b.hitT > 0) c.translate(rand(-6, 6), rand(-6, 6));
      // 光束底座
      const g = c.createRadialGradient(0, 0, 20, 0, 0, 200);
      g.addColorStop(0, b.hitT > 0 ? '#ffb3b3' : '#c38bff'); g.addColorStop(1, '#4b1d9e');
      c.fillStyle = g;
      c.beginPath(); c.ellipse(0, 20, 190, 62, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = 'rgba(160,240,255,0.85)';
      c.beginPath(); c.ellipse(0, -10, 80, 64, 0, Math.PI, 0); c.fill();
      // 眼睛
      c.fillStyle = '#2b1c6b';
      c.beginPath(); c.arc(-26, -30, 12, 0, Math.PI * 2); c.arc(26, -30, 12, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#fff';
      c.beginPath(); c.arc(-22, -34, 4, 0, Math.PI * 2); c.arc(30, -34, 4, 0, Math.PI * 2); c.fill();
      // 燈
      for (let i = -3; i <= 3; i++) {
        c.fillStyle = (Math.floor(this.t * 4) + i) % 2 ? '#ffe066' : '#ff6b9a';
        c.beginPath(); c.arc(i * 48, 34, 9, 0, Math.PI * 2); c.fill();
      }
      c.restore();
      // 血條
      const bw = 300, x = b.x - bw / 2, y = enterY - 110;
      c.fillStyle = 'rgba(0,0,0,0.4)'; this.rr(c, x - 4, y - 4, bw + 8, 26, 12); c.fill();
      c.fillStyle = '#ff5d8f'; this.rr(c, x, y, bw * Math.max(0, b.hp) / b.max, 18, 9); c.fill();
      c.font = `bold 18px ${SANS}`; c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(`BOSS ${Math.max(0, b.hp)} / ${b.max}`, b.x, y + 9);
    }

    drawPad(c) {
      const w = this.w, s = PAD.size / 1024;
      this.drawPrompt(c, PROMPT2.x, PROMPT2.y, w.ch.z, '寫出這個字', 110, 300, 62);
      // 底板
      c.save();
      c.fillStyle = '#fffdf5'; this.rr(c, PAD.x, PAD.y, PAD.size, PAD.size, 18); c.fill();
      c.strokeStyle = '#ff6b6b'; c.lineWidth = 4; c.stroke();
      c.setLineDash([10, 8]); c.lineWidth = 2; c.strokeStyle = 'rgba(255,107,107,0.6)';
      c.beginPath();
      c.moveTo(PAD.x + PAD.size / 2, PAD.y); c.lineTo(PAD.x + PAD.size / 2, PAD.y + PAD.size);
      c.moveTo(PAD.x, PAD.y + PAD.size / 2); c.lineTo(PAD.x + PAD.size, PAD.y + PAD.size / 2);
      c.stroke(); c.setLineDash([]);
      // 標準字形（提示＝淡灰色描紅；跳過＝粉紅色顯示答案）
      const drawTemplate = fill => {
        c.save();
        c.beginPath(); c.rect(PAD.x, PAD.y, PAD.size, PAD.size); c.clip();
        c.translate(PAD.x, PAD.y); c.scale(s, -s); c.translate(0, -900);
        w.data.paths.forEach((p, i) => { c.fillStyle = typeof fill === 'function' ? fill(i) : fill; c.fill(p); });
        c.restore();
      };
      // 參照字用新細明體；寫錯時的紅色筆劃仍用筆劃資料標出沒寫對的那一筆
      const ref = color => ZZ.Strokes.drawRef(c, w.ch.c, PAD.x, PAD.y, PAD.size, color);
      if (w.reveal > 0) ref(`rgba(255,107,154,${Math.min(0.85, w.reveal * 1.5)})`);
      else if (w.good > 0) ref(`rgba(60,200,120,${Math.min(0.5, w.good * 1.5)})`); // 寫對了：綠色的正確字疊在字跡下面
      else if (w.showHint) ref(w.stage === 'trace' ? 'rgba(120,120,170,0.28)' : 'rgba(120,120,160,0.18)');
      // 小朋友的字跡
      const ink = w.inks.concat(w.stroke ? [w.stroke] : []);
      this.drawInk(c, ink, PAD.x, PAD.y, 1, w.reveal > 0 ? 'rgba(31,26,51,0.45)' : '#1f1a33');
      // 寫錯時：把正確的字疊上去比較
      // 沒寫對的筆劃顏色較深
      if (w.check) {
        const a = Math.min(1, w.check.t * 2);
        ref(`rgba(255,120,150,${0.35 * a})`);
        drawTemplate(i => (w.check.missing.has(i) ? `rgba(255,60,100,${0.75 * a})` : 'rgba(0,0,0,0)'));
      }
      c.restore();
      // 按鈕
      for (const b of BTNS) {
        const dark = b.id === 'skip', go = b.id === 'done';
        const off = b.id === 'hint' && w.stage === 'trace'; // 描紅時本來就看得到字
        c.fillStyle = off ? 'rgba(255,255,255,0.25)' : dark ? '#5a4a9e' : go ? '#4cd98a' : (b.id === 'hint' && w.showHint ? '#ffe9a8' : '#ffd166');
        this.rr(c, b.x, b.y, b.w, b.h, 16); c.fill();
        c.font = `bold ${go ? 21 : 19}px ${SANS}`; c.fillStyle = dark ? '#fff' : '#2b1c6b';
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
      }
      c.font = `bold 20px ${SANS}`; c.fillStyle = '#cfc6ff'; c.textAlign = 'left';
      if (this.practiceMode) {
        c.fillStyle = w.stage === 'trace' ? '#cfc6ff' : '#ffd166';
        c.fillText(w.stage === 'trace' ? `描寫 ${Math.min(w.traced + 1, PRACTICE_TRACES)} / ${PRACTICE_TRACES}：沿著淡淡的字寫` : '自己寫寫看！', PAD.x, PAD.y - 16);
      } else c.fillText(`寫了 ${w.inks.length} 筆`, PAD.x, PAD.y - 16);
      if (this.challenge && !w.locked) {
        const f = w.timeLeft / WRITE_TIME_CHALLENGE;
        c.fillStyle = 'rgba(255,255,255,0.15)'; this.rr(c, PAD.x + 160, PAD.y - 24, 220, 12, 6); c.fill();
        c.fillStyle = f > 0.3 ? '#7cf3ff' : '#ff8fab'; this.rr(c, PAD.x + 160, PAD.y - 24, 220 * f, 12, 6); c.fill();
      }
    }

    // 畫字跡：strokes 是手寫格座標，(ox, oy) 是要畫的位置，k 是縮放比例
    drawInk(c, strokes, ox, oy, k, color) {
      c.save();
      c.strokeStyle = color; c.fillStyle = color; c.lineCap = 'round'; c.lineJoin = 'round';
      const X = p => ox + (p.x - PAD.x) * k, Y = p => oy + (p.y - PAD.y) * k;
      for (const st of strokes) {
        if (!st.length) continue;
        if (st.length === 1) { c.beginPath(); c.arc(X(st[0]), Y(st[0]), st[0].w * k / 2, 0, Math.PI * 2); c.fill(); continue; }
        for (let i = 1; i < st.length; i++) {
          c.lineWidth = Math.max(1, (st[i - 1].w + st[i].w) / 2 * k);
          c.beginPath(); c.moveTo(X(st[i - 1]), Y(st[i - 1])); c.lineTo(X(st[i]), Y(st[i])); c.stroke();
        }
      }
      c.restore();
    }

    // 左邊「我寫的字」縮圖
    drawGallery(c) {
      const G = GALLERY;
      c.save();
      c.font = `bold 18px ${SANS}`; c.fillStyle = '#cfc6ff'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('我寫的字', G.x + G.size / 2, G.y - 14);
      const k = G.size / PAD.size;
      // 遊戲模式排一直排（最多 5 個）；練習模式排成 4 欄的格子（最多 16 個）
      const cols = this.practiceMode ? 4 : 1;
      this.gallery.slice(this.practiceMode ? -16 : -5).forEach((g, i) => {
        const x = G.x + (i % cols) * (G.size + G.gap), y = G.y + Math.floor(i / cols) * (G.size + G.gap);
        c.fillStyle = '#fffdf5'; this.rr(c, x, y, G.size, G.size, 10); c.fill();
        c.strokeStyle = g.ok ? '#4cd98a' : '#ff8f8f'; c.lineWidth = 3; c.stroke();
        c.strokeStyle = 'rgba(255,107,107,0.35)'; c.lineWidth = 1; c.setLineDash([4, 4]);
        c.beginPath(); c.moveTo(x + G.size / 2, y); c.lineTo(x + G.size / 2, y + G.size); c.moveTo(x, y + G.size / 2); c.lineTo(x + G.size, y + G.size / 2); c.stroke();
        c.setLineDash([]);
        this.drawInk(c, g.inks, x, y, k, '#1f1a33');
        // 對錯標記＋正確的字
        c.fillStyle = g.ok ? '#4cd98a' : '#ff6b6b';
        c.beginPath(); c.arc(x + G.size - 4, y + 4, 13, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#fff'; c.font = `bold 16px ${SANS}`; c.textAlign = 'center';
        c.fillText(g.ok ? '✔' : '✘', x + G.size - 4, y + 5);
        if (!g.ok) { c.font = `bold 22px ${KAI}`; c.fillStyle = '#ff6b9a'; c.fillText(g.c, x + 14, y + G.size - 14); }
      });
      c.restore();
    }

    // 練習寫字：中間的步驟進度（描 1、描 2、描 3、自己寫）
    drawPracticeSteps(c) {
      const w = this.w, x = 575;
      const steps = [...Array(PRACTICE_TRACES).keys()].map(i => `描 ${i + 1}`).concat(['自己寫']);
      const cur = w.stage === 'trace' ? w.traced : PRACTICE_TRACES;
      c.save();
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = `bold 20px ${SANS}`; c.fillStyle = '#cfc6ff';
      c.fillText(`第 ${this.pTotal - this.pQueue.length} / ${this.pTotal} 個字`, x, 230);
      steps.forEach((label, i) => {
        const y = 290 + i * 78;
        if (i < steps.length - 1) { c.strokeStyle = i < cur ? '#4cd98a' : 'rgba(255,255,255,0.2)'; c.lineWidth = 4; c.beginPath(); c.moveTo(x, y + 28); c.lineTo(x, y + 50); c.stroke(); }
        const done = i < cur, now = i === cur;
        c.fillStyle = done ? '#4cd98a' : now ? '#ffd166' : 'rgba(255,255,255,0.15)';
        c.beginPath(); c.arc(x, y, now ? 28 : 24, 0, Math.PI * 2); c.fill();
        c.fillStyle = done || now ? '#2b1c6b' : '#cfc6ff';
        c.font = `bold ${i === steps.length - 1 ? 15 : 18}px ${SANS}`;
        c.fillText(done ? '✔' : label, x, y + 1);
      });
      c.restore();
    }

    drawHud(c) {
      c.save();
      c.textAlign = 'left'; c.textBaseline = 'middle';
      c.font = `bold 30px ${SANS}`; c.fillStyle = '#ffe066';
      if (this.practiceMode) c.fillText(`✏️ 練習寫字　${this.setName || ''}`, 24, 40);
      else c.fillText(`🪙 ${this.score}`, 24, 40);
      if (this.practiceMode) { /* 練習模式不顯示連擊、生命 */ }
      else if (this.combo >= 2) {
        c.font = `bold 22px ${SANS}`; c.fillStyle = '#7cf3ff';
        c.fillText(`連擊 ${this.combo}${this.multiplier() > 1 ? `  ×${this.multiplier()}` : ''}`, 24, 80);
      }
      if (this.practiceMode) { /* 不顯示 */ }
      else if (this.challenge) {
        c.font = `30px ${SANS}`; c.textAlign = 'right';
        c.fillText('❤️'.repeat(Math.max(0, this.lives)) + '🖤'.repeat(3 - Math.max(0, this.lives)), PAUSE_BTN.x - 44, 44);
      } else {
        c.font = `bold 18px ${SANS}`; c.textAlign = 'right'; c.fillStyle = '#9dffb0';
        c.fillText('練習模式', PAUSE_BTN.x - 44, 44);
      }
      // 暫停鈕
      c.fillStyle = 'rgba(255,255,255,0.2)';
      c.beginPath(); c.arc(PAUSE_BTN.x, PAUSE_BTN.y, PAUSE_BTN.r, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#fff';
      c.fillRect(PAUSE_BTN.x - 9, PAUSE_BTN.y - 11, 6, 22); c.fillRect(PAUSE_BTN.x + 3, PAUSE_BTN.y - 11, 6, 22);
      c.restore();
    }

    drawBanner(c) {
      const b = this.bannerInfo;
      const a = Math.min(1, (b.dur - b.t) * 4, b.t * 3);
      c.save(); c.globalAlpha = a;
      c.fillStyle = 'rgba(10,5,40,0.7)'; c.fillRect(0, H / 2 - 90, W, 180);
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = `bold 60px ${SANS}`; c.fillStyle = '#ffe066';
      c.fillText(b.text, W / 2, H / 2 - (b.sub ? 22 : 0));
      if (b.sub) { c.font = `26px ${SANS}`; c.fillStyle = '#fff'; c.fillText(b.sub, W / 2, H / 2 + 44); }
      c.restore();
    }

    rr(c, x, y, w, h, r) {
      r = Math.min(r, w / 2, h / 2);
      c.beginPath();
      c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
      c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
    }
  }

  return Game;
})();
