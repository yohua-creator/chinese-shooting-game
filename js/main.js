// 畫面切換與選單
(() => {
  const $ = s => document.querySelector(s);
  const S = ZZ.Store;
  let game = null, lastLevel = null, newAvatar = ZZ.AVATARS[0], editingSetId = null;
  let pickMode = 'game';        // 選字表後要開始：game＝射擊遊戲、practice＝練習寫字
  let lastPractice = null;      // 最近一次練習的字表

  function show(id) {
    document.querySelectorAll('.screen').forEach(el => el.classList.toggle('hidden', el.id !== 'scr-' + id));
    const fn = renders[id]; if (fn) fn();
  }
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const allSets = () => ZZ.BUILTIN_SETS.concat(S.customSets());

  // ---------- 各畫面 ----------
  const renders = {
    profiles() {
      const list = $('#profile-list');
      list.innerHTML = S.profiles().map(p =>
        `<button class="profile" data-pid="${p.id}"><span class="av">${p.avatar}</span><span>${esc(p.name)}</span><span class="pcoins">🪙 ${(p.coins || 0).toLocaleString()}</span></button>`).join('') +
        `<button class="profile add" data-act="new-profile"><span class="av">＋</span><span>新增</span></button>`;
      $('#profile-new').classList.add('hidden');
    },
    home() {
      const p = S.current();
      $('#home-player').textContent = `${p.avatar} ${p.name}`;
      const w = S.wallet();
      $('#home-coins').textContent = w.coin.toLocaleString();
      $('#home-thumbs').textContent = w.thumb;
      $('#home-stars').textContent = w.star;
      const pending = S.vouchers().filter(v => v.status === 'pending').length;
      $('#voucher-count').textContent = pending || '';
      $('#voucher-count').classList.toggle('hidden', !pending);
      const n = Object.keys(S.mistakes()).length;
      $('#mistake-count').textContent = n || '';
      $('#mistake-count').classList.toggle('hidden', !n);
    },
    sets() {
      const practice = pickMode === 'practice', treasure = pickMode === 'treasure';
      $('#sets-title').textContent = practice ? '✏️ 選擇要練習寫字的字表' : treasure ? '🎁 選一座寶藏島' : '選擇字表';
      $('#sets-note').textContent = treasure ? '每個寶箱用一個字鎖住：認出字、寫對字就能打開，開出 🪙、👍 或 ⭐！'
        : '每個字先描 3 次，再自己寫 1 次，全部寫完可以拿到完成證明！';
      $('#sets-note').classList.toggle('hidden', !practice && !treasure);
      const log = S.practiceLog();
      $('#set-list').innerHTML = allSets().map(s => {
        let meta;
        if (treasure) {
          const b = S.treasureBest(s.id);
          meta = `<span>🎁 ${s.chars.length} 個寶箱</span><span>${b ? `最多 🥇 ${b.gold} 個　玩過 ${b.plays} 次` : '還沒去過'}</span>`;
        } else if (practice) {
          const n = log.filter(e => e.setId === s.id).length;
          meta = `<span>✏️ ${s.chars.length} 個字</span><span>${n ? `練習過 ${n} 次` : '還沒練習過'}</span>`;
        } else {
          const pr = S.progress(s.id);
          const stars = [1, 2, 3].map(i => `<span class="${pr && pr.stars >= i ? 'on' : ''}">★</span>`).join('');
          meta = `<span class="mini-stars">${stars}</span>${pr ? `<span>最高 ${pr.best} 分</span>` : '<span>還沒玩過</span>'}`;
        }
        return `<button class="set-card${practice ? ' practice' : treasure ? ' treasure' : ''}" data-sid="${s.id}">
          <div class="set-name">${esc(s.name)}${s.builtin ? '' : ' <small class="tag">自訂</small>'}</div>
          <div class="set-chars">${s.chars.map(c => esc(ZZ.Bpmf.char(c.c, c.z))).join(" ")}</div>
          <div class="set-meta">${meta}</div>
        </button>`;
      }).join('');
    },
    mistakes() {
      const ms = Object.values(S.mistakes()).sort((a, b) => b.wrong - a.wrong);
      $('#mistake-list').innerHTML = ms.length ? ms.map(m => `
        <div class="mistake">
          <div class="char-zy"><span class="big-char">${esc(m.c)}</span>${ZZ.zhuyinHTML(m.z)}</div>
          <div class="mw">${esc(m.w || '')}</div>
          <div class="mcount">錯 ${m.wrong} 次 · 答對 ${m.streak}/3</div>
          <button class="speak" data-speak="${esc(m.c)}">🔊</button>
        </div>`).join('') : '<p class="empty">太棒了！錯字本是空的 🎉</p>';
      $('#btn-practice-mistakes').classList.toggle('hidden', ms.length < 1);
    },
    records() {
      const log = S.practiceLog();
      $('#record-list').innerHTML = log.length ? log.map(e => `
        <button class="record" data-rec="${e.id}">
          <div class="record-imgs">${e.items.slice(0, 6).map(it => `<span class="mini-box"><img src="${it.img}" alt=""></span>`).join('')}</div>
          <div class="record-info"><b>${esc(e.setName || '寫字練習')}</b><span>${fmtDate(e.date)}　共 ${e.total} 字　一次寫對 ${e.okCount} 字</span></div>
        </button>`).join('') : '<p class="empty">還沒有練習紀錄，去「✏️ 練習寫字」試試看！</p>';
    },
    settings() {
      const st = S.settings();
      document.querySelectorAll('#seg-mode button').forEach(b => b.classList.toggle('on', b.dataset.mode === st.mode));
      document.querySelectorAll('#seg-judge button').forEach(b => b.classList.toggle('on', b.dataset.judge === st.judge));
      $('#opt-sfx').checked = st.sfx; $('#opt-bgm').checked = st.bgm; $('#opt-tts').checked = st.tts;
      $('#voice-note').textContent = ZZ.Audio.hasVoice() ? '' : '這台裝置找不到中文語音，朗讀功能會自動略過。';
      $('#settings-player').textContent = `${S.current().avatar} ${S.current().name}`;
      const cs = S.customSets();
      $('#custom-list').innerHTML = cs.length ? cs.map(s => `
        <div class="custom-item"><span><b>${esc(s.name)}</b>　${esc(s.chars.map(c => c.c).join(''))}</span>
        <span><button class="btn small alt2" data-edit="${s.id}">編輯</button> <button class="btn small danger" data-del="${s.id}">刪除</button></span></div>`).join('')
        : '<p class="note small">還沒有自訂字表。</p>';
    },
    vouchers() { ZZ.Rewards.renderVouchers(); },
    parent() { ZZ.Rewards.renderParent(); },
  };
  ZZ.UI = { show };

  // ---------- 寶藏島 ----------
  function startTreasure(set) {
    if (game) { game.destroy(); game = null; }
    ZZ.Treasure.start(set, { onQuit: () => show('sets') });
  }

  // ---------- 開始遊戲 ----------
  function startLevel(level) {
    lastLevel = level;
    show('game');
    $('#pause-menu').classList.add('hidden');
    ZZ.Audio.unlock();
    ZZ.Audio.startBgm();
    if (game) game.destroy();
    game = new ZZ.Game($('#game-canvas'), {
      chars: level.chars, setId: level.id, setName: level.name,
      onPause: () => $('#pause-menu').classList.remove('hidden'),
      onEnd: res => setTimeout(() => showResult(res), 600),
    });
    ZZ.currentGame = game; // 方便除錯
  }

  // ---------- 練習寫字 ----------
  function startPractice(set) {
    lastPractice = set;
    show('game');
    $('#pause-menu').classList.add('hidden');
    ZZ.Audio.unlock();
    ZZ.Audio.startBgm();
    if (game) game.destroy();
    game = new ZZ.Game($('#game-canvas'), {
      practice: true, chars: set.chars, setId: set.id, setName: set.name,
      onPause: () => $('#pause-menu').classList.remove('hidden'),
      onEnd: res => setTimeout(() => {
        if (game) { game.destroy(); game = null; }
        if (!res.items.length) { show('home'); return; }
        const entry = S.addPracticeLog({
          date: new Date().toISOString(), setId: set.id, setName: set.name,
          total: res.items.length, okCount: res.items.filter(i => i.ok).length, items: res.items,
        });
        ZZ.Audio.sfx.win();
        showCert(entry, true);
      }, 500),
    });
    ZZ.currentGame = game;
  }

  const fmtDate = iso => { const d = new Date(iso); return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`; };

  function showCert(entry, fresh) {
    const p = S.current();
    $('#cert-text').innerHTML =
      `<b class="cert-name">${p.avatar} ${esc(p.name)}</b> 小朋友<br>完成了「${esc(entry.setName || '寫字練習')}」的寫字練習，` +
      `每個字都描寫了 3 次，再自己寫 1 次，非常認真！`;
    const stars = entry.okCount / Math.max(1, entry.total) >= 0.9 ? 3 : entry.okCount / Math.max(1, entry.total) >= 0.6 ? 2 : 1;
    $('#cert-summary').innerHTML =
      `<span class="cert-stars">${[1, 2, 3].map(i => `<span class="${stars >= i ? 'on' : ''}">★</span>`).join('')}</span>` +
      `<span>共 ${entry.total} 個字　一次就寫對 <b>${entry.okCount}</b> 個字</span>`;
    $('#cert-grid').innerHTML = entry.items.map(it => `
      <div class="cert-cell ${it.ok ? 'ok' : 'retry'}">
        <div class="cert-box"><img src="${it.img}" alt="${esc(it.c)}"></div>
        <div class="cert-ans"><span class="cert-ans-c">${esc(it.c)}</span>${ZZ.zhuyinHTML(it.z || '')}</div>
        <div class="cert-mark">${it.ok ? '✔ 寫對了' : it.skipped ? '跳過' : '△ 再加油'}</div>
      </div>`).join('');
    $('#cert-date').textContent = fmtDate(entry.date);
    // 從紀錄打開時，「再練一次」用同一個字表
    const set = allSets().find(s => s.id === entry.setId);
    $('#cert-again').classList.toggle('hidden', !set);
    lastPractice = set || lastPractice;
    show('cert');
    if (fresh) document.querySelector('#scr-cert').scrollTop = 0;
  }

  function showResult(res) {
    if (game) { game.destroy(); game = null; }
    const isBest = lastLevel.id ? S.saveResult(lastLevel.id, res.score, res.stars) : false;
    $('#res-title').textContent = res.completed ? '🎉 過關了！' : '💥 飛船被打中了，再試一次！';
    $('#res-stars').innerHTML = [1, 2, 3].map(i => `<span class="${res.stars >= i ? 'on' : ''}">★</span>`).join('');
    $('#res-score').innerHTML = `${res.score} 分${isBest ? ' <span class="best">新紀錄！</span>' : ''}`;
    // 分數換成金幣，累加到玩家身上，並用數字跳動呈現
    const before = S.coins();
    const total = S.addCoins(res.score);
    countUp($('#res-coins'), 0, total - before);
    countUp($('#res-total'), before, total);
    $('#res-detail').innerHTML =
      `答對 ${res.correct} / ${res.answered} 題（正確率 ${Math.round(res.accuracy * 100)}%）　最高連擊 ${res.maxCombo}` +
      (res.bonus ? `　時間獎勵 +${res.bonus}` : '');
    $('#res-wrong').innerHTML = res.wrong.map(c => `<button class="chip" data-speak="${esc(c.c)}"><span class="chip-char">${esc(c.c)}</span>${ZZ.zhuyinHTML(c.z)}</button>`).join('');
    $('#res-wrong-wrap').classList.toggle('hidden', !res.wrong.length);
    $('#btn-retry-wrong').classList.toggle('hidden', !res.wrong.length);
    lastLevel.wrong = res.wrong;
    show('result');
  }

  function countUp(el, from, to) {
    const start = performance.now(), dur = 1200;
    const tick = now => {
      const f = Math.min(1, (now - start) / dur);
      el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - f, 3))).toLocaleString();
      if (f < 1) requestAnimationFrame(tick);
    };
    el.textContent = from.toLocaleString();
    requestAnimationFrame(tick);
  }

  // 錯字太少時補一些字，讓認字題有干擾選項
  function padChars(chars) {
    const out = chars.slice();
    if (out.length >= 4) return out;
    const pool = Object.values(ZZ.DICT).filter(c => !out.some(o => o.c === c.c));
    while (out.length < 4 && pool.length) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    return out;
  }

  // ---------- 自訂字表 ----------
  // 解析自訂字表，缺注音的字自動查詢；回傳 { chars, errors, notes }
  let parsing = false;
  async function parseCustom() {
    const rows = [];
    for (const line of $('#custom-text').value.split(/\n/).map(l => l.trim()).filter(Boolean)) {
      const parts = line.split(/[\s,，、]+/).filter(Boolean);
      // 一行只打一串字（例如「貓狗書」）就拆成一個一個字
      if (parts.length === 1 && [...parts[0]].length > 1) [...parts[0]].forEach(c => rows.push({ c, z: '', w: '' }));
      else rows.push({ c: parts[0], z: parts[1] || '', w: parts.slice(2).join('') });
    }
    const chars = [], errors = [], notes = [], seen = new Set();
    const isHan = c => /\p{Script=Han}/u.test(c);
    for (const r of rows) {
      if (!r.c || [...r.c].length !== 1 || !isHan(r.c)) { errors.push(`「${r.c}」不是一個中文字`); continue; }
      if (seen.has(r.c)) continue;
      seen.add(r.c);
      // 注音只能是注音符號；詞語只能是中文字且要包含這個字
      if (r.z && !/^[ㄅ-ㄩˊˇˋ˙]{1,5}$/.test(r.z)) { errors.push(`「${r.c}」的注音「${r.z}」格式不對，請只用注音符號`); r.z = ''; }
      if (r.w && !/^\p{Script=Han}{1,6}$/u.test(r.w)) { errors.push(`「${r.c}」的詞語「${r.w}」只能用中文字（最多 6 個字）`); r.w = ''; }
      const d = ZZ.DICT[r.c];
      if (!r.w && d) r.w = d.w;
      chars.push(r);
    }
    const missing = chars.filter(ch => !ch.z);
    if (missing.length) {
      $('#custom-msg').className = 'note small';
      $('#custom-msg').textContent = `正在查注音（${missing.length} 個字）…`;
      const res = await Promise.all(missing.map(ch => ZZ.Lookup.zhuyin(ch.c)));
      res.forEach((r, i) => {
        const ch = missing[i];
        if (r.readings.length) {
          ch.z = r.readings[0];
          if (r.readings.length > 1) notes.push(`「${ch.c}」有多個讀音：${r.readings.join('、')}，先用 ${ch.z}，需要可以自己改`);
        } else errors.push(r.offline ? `「${ch.c}」查不到注音（沒有網路），請自己填` : `「${ch.c}」查不到注音，請自己填`);
      });
    }
    // 自動找詞：每個字都找候選詞，沒填詞語的先用最推薦的
    $('#custom-msg').className = 'note small';
    $('#custom-msg').textContent = '正在找詞語…';
    const sugg = await Promise.all(chars.map(ch => ZZ.Lookup.words(ch.c)));
    chars.forEach((ch, i) => {
      customSugg[ch.c] = sugg[i];
      if (!ch.w && sugg[i].length) ch.w = sugg[i][0];
    });
    customRows = chars;
    writeCustomText();
    renderSuggest();
    return { chars, errors, notes };
  }

  // 自動找詞的候選清單：點一下換成那個詞
  let customRows = [], customSugg = {};
  function writeCustomText() {
    $('#custom-text').value = customRows.map(ch => [ch.c, ch.z, ch.w].filter(Boolean).join(' ')).join('\n');
  }
  function renderSuggest() {
    const box = $('#custom-suggest');
    const rows = customRows.filter(ch => (customSugg[ch.c] || []).length);
    box.classList.toggle('hidden', !rows.length);
    box.innerHTML = rows.length ? '<h3>詞語建議（點一下換詞）</h3>' + rows.map(ch => `
      <div class="sugg-row"><span class="sugg-char">${esc(ch.c)}</span>${ZZ.zhuyinHTML(ch.z)}
        <span class="sugg-words">${customSugg[ch.c].map(w =>
          `<button class="sugg${w === ch.w ? ' on' : ''}" data-sugg-c="${esc(ch.c)}" data-sugg-w="${esc(w)}">${esc(w)}</button>`).join('')}</span></div>`).join('') : '';
  }

  function customMsg(errors, notes, okText) {
    const el = $('#custom-msg');
    el.className = 'note small' + (errors.length ? ' err' : '');
    el.innerHTML = errors.concat(notes).map(esc).join('<br>') || esc(okText || '');
  }

  function openCustom(id) {
    editingSetId = id || null;
    const set = id ? S.customSets().find(s => s.id === id) : null;
    $('#custom-name').value = set ? set.name : '';
    $('#custom-text').value = set ? set.chars.map(ch => [ch.c, ch.z, ch.w].filter(Boolean).join(' ')).join('\n') : '';
    $('#custom-msg').textContent = '';
    delete $('#custom-text').dataset.confirmed;
    customRows = []; customSugg = {};
    renderSuggest();
    show('custom');
  }

  // ---------- 事件 ----------
  const actions = {
    'new-profile'() {
      $('#profile-new').classList.remove('hidden');
      $('#new-name').value = '';
      newAvatar = ZZ.AVATARS[Math.floor(Math.random() * ZZ.AVATARS.length)];
      $('#avatar-pick').innerHTML = ZZ.AVATARS.map(a => `<button class="${a === newAvatar ? 'on' : ''}" data-av="${a}">${a}</button>`).join('');
      $('#new-name').focus();
    },
    'cancel-new'() { $('#profile-new').classList.add('hidden'); },
    'save-new'() {
      const name = $('#new-name').value.trim();
      if (!name) { $('#new-name').focus(); return; }
      S.addProfile(name, newAvatar);
      show('home');
    },
    'to-profiles'() { show('profiles'); },
    'to-home'() { show('home'); },
    'to-sets'() { pickMode = 'game'; show('sets'); },
    'to-practice-sets'() { pickMode = 'practice'; show('sets'); },
    'to-island-sets'() { ZZ.Treasure.quit(); pickMode = 'treasure'; show('sets'); },
    'to-vouchers'() { show('vouchers'); },
    'to-records'() { show('records'); },
    'print-cert'() { window.print(); },
    'practice-again'() { if (lastPractice) startPractice(lastPractice); },
    'to-mistakes'() { show('mistakes'); },
    'to-settings'() { show('settings'); },
    resume() { $('#pause-menu').classList.add('hidden'); if (game) game.resume(); },
    quit() { if (game) { game.destroy(); game = null; } ZZ.Audio.stopBgm(); show('sets'); },
    replay() { startLevel(lastLevel); },
    'retry-wrong'() {
      startLevel({ id: null, name: '錯字練習', chars: padChars(lastLevel.wrong || []) });
    },
    'practice-mistakes'() {
      const ms = Object.values(S.mistakes()).sort((a, b) => b.wrong - a.wrong).slice(0, 15).map(m => ({ c: m.c, z: m.z, w: m.w }));
      startLevel({ id: null, name: '錯字本練習', chars: padChars(ms) });
    },
    'new-custom'() { openCustom(null); },
    async 'custom-fill'() {
      if (parsing) return;
      parsing = true;
      try {
        const { errors, notes } = await parseCustom();
        customMsg(errors, notes, '注音和詞語都找好了，可以在下面換詞，檢查一下再儲存。');
      } finally { parsing = false; }
    },
    async 'custom-save'() {
      if (parsing) return;
      const name = $('#custom-name').value.trim();
      if (!name) { customMsg(['請輸入字表名稱'], []); return; }
      parsing = true;
      try {
        const { chars, errors, notes } = await parseCustom();
        if (errors.length) { customMsg(errors, notes); return; }
        if (chars.length < 4) { customMsg(['至少要 4 個字'], []); return; }
        if (notes.length) {
          // 有破音字時先讓家長確認，再按一次儲存
          if (!$('#custom-text').dataset.confirmed) {
            $('#custom-text').dataset.confirmed = '1';
            customMsg([], notes.concat(['確認讀音沒問題，再按一次「儲存」']));
            return;
          }
        }
        S.saveCustomSet({ id: editingSetId, name, chars: chars.slice(0, 20) });
        show('settings');
      } finally { parsing = false; }
    },
    'delete-profile'() {
      const p = S.current();
      if (confirm(`確定要刪除「${p.name}」和這位玩家的所有紀錄嗎？`)) { S.removeProfile(p.id); show('profiles'); }
    },
  };

  document.addEventListener('click', e => {
    const t = e.target.closest('button, [data-act]');
    if (!t) return;
    ZZ.Audio.unlock();
    if (t.dataset.act && actions[t.dataset.act]) { ZZ.Audio.sfx.click(); actions[t.dataset.act](); return; }
    if (t.dataset.pid) { S.setCurrent(t.dataset.pid); ZZ.Audio.sfx.click(); show('home'); return; }
    if (t.dataset.av) {
      newAvatar = t.dataset.av;
      document.querySelectorAll('#avatar-pick button').forEach(b => b.classList.toggle('on', b.dataset.av === newAvatar));
      return;
    }
    if (t.dataset.sid) {
      const s = allSets().find(x => x.id === t.dataset.sid);
      if (s) (pickMode === 'practice' ? startPractice(s) : pickMode === 'treasure' ? startTreasure(s) : startLevel(s));
      return;
    }
    if (t.dataset.rec) { const e = S.practiceLog().find(x => x.id === t.dataset.rec); if (e) showCert(e, false); return; }
    if (t.dataset.speak) { const ch = ZZ.DICT[t.dataset.speak] || S.mistakes()[t.dataset.speak] || { c: t.dataset.speak }; ZZ.Audio.speakChar(ch); return; }
    if (t.dataset.mode) { S.setSetting('mode', t.dataset.mode); renders.settings(); return; }
    if (t.dataset.judge) { S.setSetting('judge', t.dataset.judge); renders.settings(); return; }
    if (t.dataset.edit) { openCustom(t.dataset.edit); return; }
    if (t.dataset.suggC) {
      const row = customRows.find(r => r.c === t.dataset.suggC);
      if (row) { row.w = t.dataset.suggW; writeCustomText(); renderSuggest(); ZZ.Audio.speakChar(row); }
      return;
    }
    if (t.dataset.del) {
      const s = S.customSets().find(x => x.id === t.dataset.del);
      if (s && confirm(`確定要刪除字表「${s.name}」嗎？`)) { S.deleteCustomSet(s.id); renders.settings(); }
    }
  });

  ['sfx', 'bgm', 'tts'].forEach(k => $('#opt-' + k).addEventListener('change', e => S.setSetting(k, e.target.checked)));
  $('#custom-text').addEventListener('input', e => delete e.target.dataset.confirmed);
  $('#new-name').addEventListener('keydown', e => { if (e.key === 'Enter') actions['save-new'](); });

  // 防止平板雙指縮放 / 長按選字
  document.addEventListener('gesturestart', e => e.preventDefault());
  document.addEventListener('contextmenu', e => { if (e.target.tagName === 'CANVAS') e.preventDefault(); });
  // 切到背景時自動暫停
  document.addEventListener('visibilitychange', () => { if (document.hidden && game) game.pause(); });

  // 離線快取（網址要是 https 或 localhost 才能用）
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(err => console.warn('離線快取註冊失敗', err)));
  }

  ZZ.Bpmf.watch(document.getElementById("app"));
  show(S.current() ? 'home' : 'profiles');
})();
