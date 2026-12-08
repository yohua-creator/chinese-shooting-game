// 寶藏島：每個寶箱用一個生字鎖住，過了「認字鎖」和「寫字鎖」才打得開
// 寶箱等級（金／銀／木）決定開到金幣時的數量；開箱三選一：80% 金幣、15% 👍、5% ⭐（⭐ 10 次保底，見 storage.js）
window.ZZ = window.ZZ || {};

ZZ.Treasure = (() => {
  const $ = s => document.querySelector(s);
  const S = ZZ.Store;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const shuffle = arr => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  const WRITE_TRIES = 3;     // 寫字鎖最多試幾次
  const BOSS_WRITES = 3;     // 島主大寶箱要寫幾個字
  const MARK_BONUS = 5;      // 錯字本的字（🔖）打開額外金幣
  const TIER = {
    gold: { icon: '🥇', name: '金寶箱' },
    silver: { icon: '🥈', name: '銀寶箱' },
    wood: { icon: '🪵', name: '木寶箱' },
  };
  const REWARD = { coin: '🪙', thumb: '👍', star: '⭐' };

  let R = null;      // 這一輪的狀態
  let cb = {};       // main.js 給的回呼：onQuit、onEnd
  let pad = null;    // 目前的手寫格

  // ---------- 開始一輪 ----------
  function start(set, callbacks) {
    cb = callbacks || {};
    const seen = new Set();
    const chars = set.chars.filter(ch => ch && ch.c && !seen.has(ch.c) && seen.add(ch.c));
    const mistakes = S.mistakes();
    const token = {};
    R = {
      token, set, chars,
      chests: shuffle(chars).map((ch, i) => ({ i, ch, state: 'new', marked: !!mistakes[ch.c], tier: null, reward: null, trouble: false })),
      strokes: {},
      earned: { coin: 0, thumb: 0, star: 0 },
      firstRight: 0, wrong: new Map(), cur: null, boss: null, busy: false,
    };
    // 先把筆劃資料抓下來（沒有網路或缺字的字就跳過寫字鎖）
    R.strokeReady = Promise.all(chars.map(ch => Promise.resolve(ZZ.Strokes.load(ch.c)).then(d => { if (R && R.token === token) R.strokes[ch.c] = d || null; })));
    hideOverlays();
    renderIsland();
    ZZ.UI.show('island');
    $('#scr-island').scrollTop = 0;
    ZZ.Audio.unlock();
    ZZ.Audio.startBgm();
  }

  function hideOverlays() {
    $('#isl-challenge').classList.add('hidden');
    $('#isl-open').classList.add('hidden');
    if (pad) { pad.destroy(); pad = null; }
  }

  // ---------- 島上地圖 ----------
  function chestArt(cls) {
    return `<div class="chest ${cls}"><div class="lid"></div><div class="body"><span class="lock"></span></div></div>`;
  }

  function renderIsland() {
    const w = S.wallet();
    $('#isl-title').textContent = `🏝️ ${R.set.name}`;
    $('#isl-wallet').textContent = `🪙 ${w.coin.toLocaleString()}　👍 ${w.thumb}　⭐ ${w.star}`;
    $('#isl-grid').innerHTML = R.chests.map(ch => {
      let cls = 'plain', status = '', label;
      if (ch.state === 'opened') {
        cls = `${ch.tier} open`;
        status = `${TIER[ch.tier].icon} ${REWARD[ch.reward.type]}${ch.reward.type === 'coin' ? ' ' + ch.reward.amount : ''}`;
        label = `<span class="chest-char">${esc(ZZ.Bpmf.char(ch.ch.c, ch.ch.z))}</span>`;
      } else if (ch.state === 'locked') {
        cls = 'plain locked'; status = '🔁 再開一次';
      } else if (ch.state === 'failed') {
        cls = 'plain failed'; status = '下次加油';
        label = `<span class="chest-char">${esc(ZZ.Bpmf.char(ch.ch.c, ch.ch.z))}</span>`;
      }
      const lockedRetryWait = ch.state === 'locked' && R.chests.some(x => x.state === 'new');
      const disabled = ch.state === 'opened' || ch.state === 'failed' || lockedRetryWait;
      return `<button class="chest-card st-${ch.state}${disabled ? ' off' : ''}" data-t="chest" data-i="${ch.i}"${disabled ? ' disabled' : ''}>
        ${ch.marked ? '<span class="mark" title="錯字本的字">🔖</span>' : ''}
        ${chestArt(cls)}
        <div class="chest-label">${label || ZZ.zhuyinHTML(ch.ch.z)}</div>
        <div class="chest-status">${status}</div>
      </button>`;
    }).join('');

    const left = R.chests.filter(c => c.state === 'new').length;
    const locked = R.chests.filter(c => c.state === 'locked').length;
    const note = $('#isl-note');
    const boss = $('#isl-boss');
    if (left) {
      note.textContent = `點一個寶箱，認出字、寫對字就能打開！還有 ${left} 個寶箱。` + (R.chests.some(c => c.marked && c.state === 'new') ? '　🔖 是錯字本的字，打開多 5 金幣' : '');
      boss.classList.add('hidden');
    } else if (locked) {
      note.textContent = `還有 ${locked} 個寶箱鎖著，再開一次看看！（最多開成木寶箱）`;
      boss.classList.add('hidden');
    } else {
      note.textContent = '所有寶箱都開過了，島主大寶箱出現了！';
      boss.classList.remove('hidden');
      const nb = bossChars().length;
      boss.innerHTML = `<button class="boss-chest" data-t="boss">${chestArt('gold boss')}<div><b>👑 島主大寶箱</b><br>${nb ? `再寫 ${nb} 個字，` : ''}一定開出 ⭐</div></button>`;
    }
  }

  // 詞語拆成一個一個字（每個字帶著選好的讀音）：生字用它自己的注音，其他字依詞的讀音規則
  function wordUnits(ch) {
    const full = ZZ.Bpmf.apply([...ch.w].map(x => (x === ch.c ? ZZ.Bpmf.char(x, ch.z) : x)).join(''));
    const units = [];
    for (const cp of Array.from(full)) {
      if (units.length && /[\u{E0100}-\u{E01EF}]/u.test(cp)) units[units.length - 1] += cp;
      else units.push(cp);
    }
    return units;
  }

  // ---------- 認字鎖 ----------
  function quizTypes(ch) {
    const t = [];
    if (ch.z) t.push('zy');
    if (ch.z && S.settings().tts && ZZ.Audio.hasVoice()) t.push('audio');
    if (ch.w && [...ch.w].length >= 2 && ch.w.includes(ch.c)) t.push('word');
    if (ch.z && zhuyinOptions(ch).length === 3) t.push('char2zy');
    return t.length ? t : ['char2zy'];
  }

  // 所有知道注音的字（這座島＋內建字庫）
  function pool() {
    const m = new Map();
    R.chars.concat(Object.values(ZZ.DICT)).forEach(ch => { if (ch.c && !m.has(ch.c)) m.set(ch.c, ch); });
    return [...m.values()];
  }
  const sylls = z => ZZ.parseZhuyin(z).syms.join('');

  // 干擾字：同音（不同調）、形近字、這座島的字、其他字；不能和答案同音同調（會有兩個正確答案）
  function charOptions(ch, type) {
    const P = pool();
    const zOf = c => (P.find(x => x.c === c) || {}).z;
    const ok = c => c && c !== ch.c && (!zOf(c) || zOf(c) !== ch.z);
    const sameSound = shuffle(P.filter(x => x.z && sylls(x.z) === sylls(ch.z)).map(x => x.c));
    const similar = shuffle(ZZ.SIMILAR[ch.c] || []);
    const island = shuffle(R.chars.map(x => x.c));
    const rest = shuffle(P.map(x => x.c));
    const order = type === 'audio' ? [sameSound, island, similar, rest] : [similar, sameSound, island, rest];
    const out = [];
    for (const list of order) for (const c of list) { if (out.length >= 3) break; if (ok(c) && !out.includes(c)) out.push(c); }
    return shuffle(out.concat(ch.c)).map(c => ({ v: c, right: c === ch.c }));
  }

  // 干擾注音：只從真的存在的讀音挑（避免造出不存在的音），優先同音不同調、同聲母、同韻母
  function zhuyinOptions(ch) {
    const all = [...new Set(pool().map(x => x.z).filter(Boolean))].filter(z => z !== ch.z);
    const a = ZZ.parseZhuyin(ch.z).syms;
    const score = z => {
      const b = ZZ.parseZhuyin(z).syms;
      if (b.join('') === a.join('')) return 3;
      if (b[0] === a[0] || b[b.length - 1] === a[a.length - 1]) return 2;
      return 0;
    };
    return shuffle(all).sort((x, y) => score(y) - score(x)).slice(0, 3);
  }

  function openChallenge(chest) {
    if (R.busy) return;
    const ch = chest.ch;
    const types = quizTypes(ch);
    const qtype = types[Math.floor(Math.random() * types.length)];
    R.cur = { chest, ch, qtype, recogOK: null, hintUsed: false, fails: 0, writeOK: null, noData: false, retry: chest.state === 'locked' };
    let prompt, opts;
    if (qtype === 'char2zy') {
      prompt = `<div class="q-label">這個字怎麼念？</div><div class="q-char">${esc(ch.c)}</div>`;
      opts = shuffle(zhuyinOptions(ch).map(z => ({ v: z, right: false })).concat({ v: ch.z, right: true }));
    } else {
      opts = charOptions(ch, qtype);
      if (qtype === 'zy') prompt = `<div class="q-label">哪一個字念</div><div class="q-zy">${ZZ.zhuyinHTML(ch.z)}</div>`;
      else if (qtype === 'audio') prompt = `<div class="q-label">聽聽看，是哪一個字？</div><button class="speak-big" data-t="say">🔊</button>`;
      else {
        const i = [...ch.w].indexOf(ch.c);
        const word = wordUnits(ch).map((u, k) => (k === i ? '<span class="blank">？</span>' : esc(u))).join('');
        prompt = `<div class="q-label">哪一個字可以填進去？</div><div class="q-word">${word}</div><button class="speak-small" data-t="say-word">🔊</button>`;
      }
    }
    R.cur.opts = opts;
    const el = $('#isl-challenge');
    el.innerHTML = `<div class="ch-panel">
      ${stepsHTML(1)}
      <div class="ch-prompt">${prompt}</div>
      <div class="ch-options ${qtype === 'char2zy' ? 'zy-opts' : ''}">
        ${opts.map((o, k) => `<button class="opt" data-t="opt" data-k="${k}">${qtype === 'char2zy' ? ZZ.zhuyinHTML(o.v) : esc(o.v)}</button>`).join('')}
      </div>
      <div class="ch-msg" id="ch-msg">${R.cur.retry ? '再試一次！這次打開會是木寶箱' : '&nbsp;'}</div>
      <button class="btn ghost small ch-close" data-t="close">✕ 先不開</button>
    </div>`;
    el.classList.remove('hidden');
    if (qtype === 'audio') setTimeout(() => sayChar(ch), 300);
    if (qtype === 'word') setTimeout(() => ZZ.Audio.speak(ch.w), 300);
  }

  function stepsHTML(n) {
    const boss = R.boss && R.cur && R.cur.boss;
    if (boss) return `<div class="ch-steps"><span class="on">👑 島主大寶箱：第 ${R.boss.idx + 1} / ${R.boss.list.length} 個字</span></div>`;
    return `<div class="ch-steps"><span class="${n === 1 ? 'on' : 'ok'}">🔒 第一道鎖：認字</span><span class="arrow">➜</span><span class="${n === 2 ? 'on' : ''}">✏️ 第二道鎖：寫字</span></div>`;
  }

  const sayChar = ch => ZZ.Audio.speakChar(ch);

  function pickOption(k) {
    const c = R.cur; if (!c || c.recogOK !== null) return;
    const o = c.opts[k]; if (!o) return;
    const btns = document.querySelectorAll('#isl-challenge .opt');
    const rightK = c.opts.findIndex(x => x.right);
    btns.forEach(b => { b.disabled = true; });
    const closeBtn = document.querySelector('#isl-challenge .ch-close');
    if (closeBtn) closeBtn.classList.add('hidden');
    btns[rightK].classList.add('right');
    if (o.right) {
      c.recogOK = true;
      ZZ.Audio.sfx.unlock();
      $('#ch-msg').textContent = '答對了！第一道鎖打開了 🔓';
      sayChar(c.ch);
      setTimeout(() => toWrite(c), 1300);
    } else {
      c.recogOK = false;
      btns[k].classList.add('wrong');
      ZZ.Audio.sfx.wrong();
      $('#ch-msg').innerHTML = `正確答案是「<b>${esc(c.ch.c)}</b>」，念「${esc(c.ch.z)}」。還是來寫寫看！`;
      sayChar(c.ch);
      setTimeout(() => toWrite(c), 2600);
    }
  }

  // ---------- 寫字鎖 ----------
  async function toWrite(c) {
    if (!c || R.cur !== c) return;
    await R.strokeReady;
    if (R.cur !== c) return;
    const data = R.strokes[c.ch.c];
    if (!data) { c.noData = true; c.writeOK = true; finishChest(); return; }
    const el = $('#isl-challenge');
    const w = c.ch.w && c.ch.w.includes(c.ch.c) ? wordUnits(c.ch).map(u => (Array.from(u)[0] === c.ch.c ? '<span class="blank">？</span>' : esc(u))).join('') : '';
    el.innerHTML = `<div class="ch-panel write">
      ${stepsHTML(2)}
      <div class="w-wrap">
        <div class="w-left">
          <div class="q-label">寫出這個字</div>
          <div class="q-zy">${ZZ.zhuyinHTML(c.ch.z)}</div>
          ${w ? `<div class="q-word small">${w}</div>` : ''}
          <button class="speak-small" data-t="say">🔊</button>
        </div>
        <div class="w-pad"><canvas id="w-canvas"></canvas></div>
        <div class="w-btns">
          <button class="btn alt2" data-t="hint">💡 提示</button>
          <button class="btn alt" data-t="clear">🧽 重寫</button>
          <button class="btn go" data-t="done">✔ 寫好了</button>
        </div>
      </div>
      <div class="ch-msg" id="ch-msg">第 1 / ${WRITE_TRIES} 次${c.boss ? '' : c.recogOK ? '' : '（這次寶箱打不開，但要練習寫）'}</div>
    </div>`;
    el.classList.remove('hidden');
    if (pad) pad.destroy();
    pad = new Pad($('#w-canvas'), data, c.ch.c);
  }

  function submitWrite() {
    const c = R.cur; if (!c || !pad || pad.locked) return;
    if (!pad.inks.length) { $('#ch-msg').textContent = '先寫字喔！'; return; }
    const res = ZZ.Strokes.judge(pad.data, pad.userStrokes());
    if (res.ok) {
      c.writeOK = true; pad.success();
      ZZ.Audio.sfx.unlock();
      $('#ch-msg').textContent = c.fails || c.hintUsed ? '寫對了！🔓' : '太棒了！一次就寫對 🔓';
      setTimeout(() => (c.boss ? nextBossChar() : finishChest()), 1400);
      return;
    }
    c.fails++;
    ZZ.Audio.sfx.wrong();
    if (c.fails >= WRITE_TRIES) {
      c.writeOK = false; pad.locked = true;
      pad.reveal();
      $('#ch-msg').textContent = '沒關係！看看正確的字，下次再加油';
      sayChar(c.ch);
      setTimeout(() => (c.boss ? nextBossChar() : finishChest()), 2600);
    } else {
      pad.check(res.missing);
      $('#ch-msg').textContent = `看看紅色的筆劃，再寫一次（第 ${c.fails + 1} / ${WRITE_TRIES} 次）`;
      setTimeout(() => { if (pad) pad.reset(); }, 1800);
    }
  }

  // ---------- 開箱 ----------
  function finishChest() {
    const c = R.cur; if (!c) return;
    const chest = c.chest, ch = c.ch;
    const success = c.recogOK && c.writeOK;
    if (!c.retry) {
      if (c.recogOK) R.firstRight++;
      chest.trouble = !success || c.hintUsed || c.fails > 0;
    }
    let tier = null;
    if (success) {
      if (c.retry || c.hintUsed) tier = 'wood';
      else if (c.noData) tier = 'silver';
      else tier = c.fails === 0 ? 'gold' : 'silver';
    }
    S.pushTierHist(ch, tier || 'locked');
    if (!success) {
      S.recordWrong(ch);
      R.wrong.set(ch.c, ch);
      chest.state = c.retry ? 'failed' : 'locked';
      R.cur = null;
      hideOverlays();
      renderIsland();
      return;
    }
    if (tier !== 'wood') S.recordRight(ch);
    chest.state = 'opened'; chest.tier = tier;
    chest.reward = S.openChest(tier);
    if (chest.marked) S.addCoins(MARK_BONUS);
    R.earned[chest.reward.type] += chest.reward.type === 'coin' ? chest.reward.amount : 1;
    if (chest.marked) R.earned.coin += MARK_BONUS;
    R.cur = null;
    $('#isl-challenge').classList.add('hidden');
    if (pad) { pad.destroy(); pad = null; }
    playOpen(tier, chest.reward, chest.marked ? MARK_BONUS : 0, ch).then(() => renderIsland());
  }

  // 開箱動畫：搖晃 → 彈開 → 獎勵飛出（約 1 秒），點一下可以跳過
  function playOpen(tier, reward, bonus, ch, title) {
    return new Promise(resolve => {
      R.busy = true;
      const el = $('#isl-open');
      const what = reward.type === 'coin' ? `🪙 ${reward.amount} 金幣` : reward.type === 'thumb' ? '👍 一個讚！' : '⭐ 一顆星星！';
      el.innerHTML = `<div class="open-stage rw-${reward.type}">
        ${chestArt(`${tier} big opening`)}
        <div class="reward-pop">${REWARD[reward.type]}</div>
        <div class="open-text"><b>${esc(title || TIER[tier].name)}</b><br>${what}${bonus ? `　🔖 +${bonus} 金幣` : ''}</div>
        <div class="open-tap">點一下繼續</div>
      </div>`;
      el.classList.remove('hidden');
      ZZ.Audio.sfx.chest();
      const t1 = setTimeout(() => { el.classList.add('revealed'); ZZ.Audio.sfx[reward.type](); }, 800);
      if (ch) setTimeout(() => sayChar(ch), 1100);
      let done = false;
      const close = () => {
        if (done) return; done = true;
        clearTimeout(t1); clearTimeout(t2);
        el.removeEventListener('click', onTap);
        el.classList.add('hidden'); el.classList.remove('revealed');
        R.busy = false;
        resolve();
      };
      const onTap = () => {
        if (!el.classList.contains('revealed')) { el.classList.add('revealed'); clearTimeout(t1); ZZ.Audio.sfx[reward.type](); return; }
        close();
      };
      const t2 = setTimeout(close, 3200);
      el.addEventListener('click', onTap);
    });
  }

  // ---------- 島主大寶箱 ----------
  function bossChars() {
    const hasData = ch => R.strokes[ch.c];
    let list = R.chests.filter(c => c.trouble && hasData(c.ch)).map(c => c.ch);
    if (!list.length) list = shuffle(R.chests.filter(c => hasData(c.ch)).map(c => c.ch));
    return list.slice(0, BOSS_WRITES);
  }

  function startBoss() {
    if (R.busy || R.boss) return;
    R.boss = { list: bossChars(), idx: -1 };
    nextBossChar();
  }

  function nextBossChar() {
    const B = R.boss;
    B.idx++;
    if (B.idx >= B.list.length) { openBoss(); return; }
    const ch = B.list[B.idx];
    R.cur = { boss: true, ch, recogOK: true, hintUsed: false, fails: 0, writeOK: null };
    sayChar(ch);
    toWrite(R.cur);
  }

  function openBoss() {
    R.cur = null;
    $('#isl-challenge').classList.add('hidden');
    if (pad) { pad.destroy(); pad = null; }
    S.addStar(1);
    R.earned.star += 1;
    ZZ.Audio.sfx.win();
    playOpen('gold', { type: 'star', amount: 1 }, 0, null, '👑 島主大寶箱').then(showResult);
  }

  // ---------- 結算 ----------
  function showResult() {
    ZZ.Audio.stopBgm();
    const n = R.chests.length;
    const count = t => R.chests.filter(c => c.tier === t).length;
    const gold = count('gold');
    const isBest = R.set.id ? S.saveTreasure(R.set.id, gold, n) : false;
    const w = S.wallet();
    const wrong = [...R.wrong.values()];
    R.lastWrong = wrong;
    $('#isl-result').innerHTML = `
      <h2>🎉 寶藏島探險完成！</h2>
      <div class="tier-row">
        <span>🥇 金 <b>${gold}</b></span><span>🥈 銀 <b>${count('silver')}</b></span><span>🪵 木 <b>${count('wood')}</b></span>
        <span>🔒 沒打開 <b>${R.chests.filter(c => c.state !== 'opened').length}</b></span>
      </div>
      ${isBest ? '<div><span class="best">金寶箱新紀錄！</span></div>' : ''}
      <div class="earn-row">
        <div class="earn"><span>🪙</span><b>+${R.earned.coin}</b><small>金幣</small></div>
        <div class="earn"><span>👍</span><b>+${R.earned.thumb}</b><small>讚</small></div>
        <div class="earn"><span>⭐</span><b>+${R.earned.star}</b><small>星星</small></div>
      </div>
      <div class="res-detail">認字一次就答對 ${R.firstRight} / ${n} 個　·　我現在有 🪙 ${w.coin.toLocaleString()}　👍 ${w.thumb}　⭐ ${w.star}</div>
      ${wrong.length ? `<h3>這次要再加油的字</h3><div class="char-chips">${wrong.map(c => `<button class="chip" data-speak="${esc(c.c)}"><span class="chip-char">${esc(c.c)}</span>${ZZ.zhuyinHTML(c.z)}</button>`).join('')}</div>` : ''}
      <div class="row wrap">
        ${wrong.length ? '<button class="btn alt" data-t="retry-wrong">再挑戰錯字</button>' : ''}
        <button class="btn" data-t="replay">再玩一次</button>
        <button class="btn alt2" data-act="to-island-sets">選其他字表</button>
        <button class="btn alt3" data-act="to-vouchers">🎟️ 去兌換</button>
      </div>`;
    ZZ.UI.show('island-result');
    if (cb.onEnd) cb.onEnd();
  }

  // ---------- 手寫格 ----------
  class Pad {
    constructor(canvas, data, ch) {
      this.cv = canvas; this.data = data; this.ch = ch; this.c = canvas.getContext('2d');
      this.inks = []; this.stroke = null; this.locked = false;
      this.hint = false; this.missing = null; this.revealed = false;
      const r = canvas.getBoundingClientRect();
      this.size = r.width || 360;
      this.dpr = Math.min(3, window.devicePixelRatio || 1);
      canvas.width = canvas.height = Math.round(this.size * this.dpr);
      this.k = this.size / 1024;
      this.onDown = e => {
        if (this.locked) return;
        e.preventDefault();
        try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        this.stroke = [this.pos(e)]; this.draw();
      };
      this.onMove = e => {
        if (!this.stroke) return;
        e.preventDefault();
        const p = this.pos(e), q = this.stroke[this.stroke.length - 1];
        if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 2) return;
        this.stroke.push(p); this.draw();
      };
      this.onUp = () => { if (!this.stroke) return; this.inks.push(this.stroke); this.stroke = null; this.draw(); };
      canvas.addEventListener('pointerdown', this.onDown);
      canvas.addEventListener('pointermove', this.onMove);
      canvas.addEventListener('pointerup', this.onUp);
      canvas.addEventListener('pointercancel', this.onUp);
      this.draw();
    }
    pos(e) {
      const r = this.cv.getBoundingClientRect();
      const f = this.size / (r.width || this.size);
      return [Math.max(0, Math.min(this.size, (e.clientX - r.left) * f)), Math.max(0, Math.min(this.size, (e.clientY - r.top) * f))];
    }
    // 轉成筆劃資料的座標（1024，y 軸朝上，基線 900）
    userStrokes() { return this.inks.map(st => st.map(([x, y]) => [x / this.k, 900 - y / this.k])); }
    template(fill) {
      const c = this.c;
      c.save(); c.scale(this.k, -this.k); c.translate(0, -900);
      this.data.paths.forEach((p, i) => { c.fillStyle = typeof fill === 'function' ? fill(i) : fill; c.fill(p); });
      c.restore();
    }
    draw() {
      const c = this.c;
      c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      c.clearRect(0, 0, this.size, this.size);
      // 參照字用新細明體
      const ref = color => ZZ.Strokes.drawRef(c, this.ch, 0, 0, this.size, color);
      if (this.revealed) ref('rgba(255,107,154,0.8)');
      else if (this.good) ref('rgba(60,200,120,0.5)'); // 寫對了：綠色的正確字疊在字跡下面
      else if (this.hint) ref('rgba(120,120,170,0.22)');
      c.strokeStyle = c.fillStyle = this.revealed ? 'rgba(31,26,51,0.4)' : '#1f1a33';
      c.lineCap = c.lineJoin = 'round';
      c.lineWidth = Math.max(6, this.size * 0.045);
      for (const st of this.inks.concat(this.stroke ? [this.stroke] : [])) {
        if (st.length === 1) { c.beginPath(); c.arc(st[0][0], st[0][1], c.lineWidth / 2, 0, Math.PI * 2); c.fill(); continue; }
        c.beginPath(); c.moveTo(st[0][0], st[0][1]);
        for (let i = 1; i < st.length; i++) c.lineTo(st[i][0], st[i][1]);
        c.stroke();
      }
      // 寫錯：淡淡的正確字（新細明體）＋紅色標出沒寫對的筆劃（筆劃資料）
      if (this.missing) { ref('rgba(255,120,150,0.3)'); this.template(i => (this.missing.has(i) ? 'rgba(255,60,100,0.75)' : 'rgba(0,0,0,0)')); }
    }
    toggleHint() { this.hint = !this.hint; this.draw(); return this.hint; }
    check(missing) { this.locked = true; this.missing = new Set(missing); this.draw(); }
    reset() { this.inks = []; this.missing = null; this.locked = false; this.draw(); }
    clear() { if (this.locked) return; this.inks = []; this.draw(); }
    reveal() { this.revealed = true; this.missing = null; this.draw(); }
    success() { this.locked = true; this.good = true; this.draw(); }
    destroy() {
      const cv = this.cv;
      cv.removeEventListener('pointerdown', this.onDown);
      cv.removeEventListener('pointermove', this.onMove);
      cv.removeEventListener('pointerup', this.onUp);
      cv.removeEventListener('pointercancel', this.onUp);
    }
  }

  // ---------- 事件 ----------
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-t]');
    if (!t || !R) return;
    const act = t.dataset.t;
    if (act === 'chest') {
      const chest = R.chests[+t.dataset.i];
      if (chest && (chest.state === 'new' || (chest.state === 'locked' && !R.chests.some(c => c.state === 'new')))) { ZZ.Audio.sfx.click(); openChallenge(chest); }
    } else if (act === 'opt') pickOption(+t.dataset.k);
    else if (act === 'say') { if (R.cur) sayChar(R.cur.ch); }
    else if (act === 'say-word') { if (R.cur) ZZ.Audio.speak(R.cur.ch.w); }
    else if (act === 'close') { R.cur = null; hideOverlays(); }
    else if (act === 'hint') {
      if (!pad || pad.locked) return;
      const on = pad.toggleHint();
      if (on && R.cur) {
        R.cur.hintUsed = true;
        if (!R.cur.boss) $('#ch-msg').textContent = '用了提示，這個寶箱會變成木寶箱';
      }
      t.classList.toggle('on', on);
    } else if (act === 'clear') { if (pad) pad.clear(); }
    else if (act === 'done') submitWrite();
    else if (act === 'boss') startBoss();
    else if (act === 'quit') {
      if (confirm('要離開寶藏島嗎？已經開到的金幣、👍、⭐ 都會保留。')) { quit(); if (cb.onQuit) cb.onQuit(); }
    } else if (act === 'replay') start(R.set, cb);
    else if (act === 'retry-wrong') {
      const wrong = R.lastWrong || [];
      if (wrong.length) start({ id: null, name: '再挑戰錯字', chars: wrong }, cb);
    }
  });

  function quit() {
    hideOverlays();
    ZZ.Audio.stopBgm();
    if (R) { R.token = null; R.cur = null; }
  }

  return {
    start, quit,
    // 測試用
    _state: () => R,
    _zhuyinOptions: ch => zhuyinOptions(ch),
    _charOptions: (ch, type) => charOptions(ch, type),
  };
})();
