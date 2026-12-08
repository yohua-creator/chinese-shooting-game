// 本機資料：玩家檔案、設定、錯字本、進度、自訂字表（localStorage）
window.ZZ = window.ZZ || {};

ZZ.Store = (() => {
  const KEY = 'zizi-space.v1';
  const MASTERED_STREAK = 3; // 連續答對 3 次移出錯字本

  const defaultSettings = () => ({ mode: 'practice', judge: 'normal', sfx: true, bgm: true, tts: true });

  let db = load();

  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY));
      if (raw && Array.isArray(raw.profiles)) {
        raw.customSets = raw.customSets || [];
        if (!Array.isArray(raw.rewards)) raw.rewards = defaultRewards();
        return raw;
      }
    } catch (e) { /* 資料壞掉就重來 */ }
    return { profiles: [], currentId: null, customSets: [], rewards: defaultRewards() };
  }

  // 家長兌換獎勵（全家共用）：cur = coin／thumb／star
  function defaultRewards() {
    return [
      { id: 'r1', name: '看一集卡通', cost: 100, cur: 'coin' },
      { id: 'r2', name: '晚 15 分鐘睡覺', cost: 5, cur: 'thumb' },
      { id: 'r3', name: '吃冰淇淋', cost: 3, cur: 'star' },
    ];
  }

  // 寶藏島：每位玩家的 👍、⭐、保底計數、兌換券、寶箱紀錄
  const STAR_PITY = 20;            // 連續 19 個沒出 ⭐，第 20 個必出
  const CHEST_ODDS = { star: 0.05, thumb: 0.15 }; // 其餘 80% 是金幣
  const CHEST_COINS = { gold: [25, 40], silver: [15, 25], wood: [5, 10] };
  function tp(p) {
    p.thumbs = p.thumbs || 0; p.stars = p.stars || 0; p.starPity = p.starPity || 0;
    p.vouchers = p.vouchers || [];
    p.treasure = p.treasure || {};
    p.treasure.best = p.treasure.best || {};
    p.treasure.hist = p.treasure.hist || {};
    p.treasure.opened = p.treasure.opened || 0;
    return p;
  }
  const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { console.warn('無法儲存', e); }
  }

  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  return {
    profiles: () => db.profiles,
    current: () => db.profiles.find(p => p.id === db.currentId) || null,
    setCurrent(id) { db.currentId = id; save(); },

    addProfile(name, avatar) {
      const p = { id: uid(), name, avatar, coins: 0, settings: defaultSettings(), mistakes: {}, progress: {} };
      db.profiles.push(p); db.currentId = p.id; save();
      return p;
    },
    removeProfile(id) {
      db.profiles = db.profiles.filter(p => p.id !== id);
      if (db.currentId === id) db.currentId = null;
      save();
    },

    settings() { const p = this.current(); return p ? Object.assign(defaultSettings(), p.settings) : defaultSettings(); },
    setSetting(k, v) { const p = this.current(); if (!p) return; p.settings[k] = v; save(); },

    // 錯字本
    mistakes() { const p = this.current(); return p ? p.mistakes : {}; },
    recordWrong(ch) {
      const p = this.current(); if (!p) return;
      const m = p.mistakes[ch.c] || { c: ch.c, z: ch.z, w: ch.w, wrong: 0, streak: 0 };
      m.wrong += 1; m.streak = 0; m.last = Date.now();
      p.mistakes[ch.c] = m; save();
    },
    recordRight(ch) {
      const p = this.current(); if (!p) return;
      const m = p.mistakes[ch.c];
      if (!m) return;
      m.streak += 1;
      if (m.streak >= MASTERED_STREAK) delete p.mistakes[ch.c];
      save();
    },
    removeMistake(c) { const p = this.current(); if (!p) return; delete p.mistakes[c]; save(); },

    // 進度
    progress(setId) { const p = this.current(); return (p && p.progress[setId]) || null; },
    saveResult(setId, score, stars) {
      const p = this.current(); if (!p || !setId) return false;
      const old = p.progress[setId] || { best: 0, stars: 0, plays: 0 };
      const isBest = score > old.best;
      p.progress[setId] = { best: Math.max(old.best, score), stars: Math.max(old.stars, stars), plays: old.plays + 1 };
      save();
      return isBest;
    },

    // 金幣：每關分數 1:1 換成金幣，累加在玩家身上
    coins() { const p = this.current(); return (p && p.coins) || 0; },
    addCoins(n) {
      const p = this.current(); if (!p) return 0;
      p.coins = (p.coins || 0) + Math.max(0, Math.round(n));
      save();
      return p.coins;
    },

    // 練習寫字紀錄（完成證明），每位玩家保留最近 30 次
    practiceLog() { const p = this.current(); return (p && p.practiceLog) || []; },
    addPracticeLog(entry) {
      const p = this.current(); if (!p) return null;
      entry.id = uid();
      p.practiceLog = [entry].concat(p.practiceLog || []).slice(0, 30);
      save();
      return entry;
    },
    deletePracticeLog(id) { const p = this.current(); if (!p) return; p.practiceLog = (p.practiceLog || []).filter(e => e.id !== id); save(); },

    // 自訂字表（所有玩家共用，由家長/老師管理）
    customSets: () => db.customSets,
    saveCustomSet(set) {
      if (!set.id) { set.id = 'c-' + uid(); db.customSets.push(set); }
      else {
        const i = db.customSets.findIndex(s => s.id === set.id);
        if (i >= 0) db.customSets[i] = set; else db.customSets.push(set);
      }
      save();
      return set;
    },
    deleteCustomSet(id) { db.customSets = db.customSets.filter(s => s.id !== id); save(); },

    // ---------- 寶藏島 ----------
    wallet() {
      const p = this.current(); if (!p) return { coin: 0, thumb: 0, star: 0 };
      tp(p); return { coin: p.coins || 0, thumb: p.thumbs, star: p.stars };
    },
    // 開一個寶箱（tier = gold／silver／wood），三選一：80% 金幣、15% 👍、5% ⭐，⭐ 有保底
    // rng 可傳入測試用亂數
    openChest(tier, rng = Math.random) {
      const p = this.current(); if (!p) return null;
      tp(p);
      let type;
      if (p.starPity >= STAR_PITY - 1) type = 'star';
      else {
        const r = rng();
        type = r < CHEST_ODDS.star ? 'star' : r < CHEST_ODDS.star + CHEST_ODDS.thumb ? 'thumb' : 'coin';
      }
      p.starPity = type === 'star' ? 0 : p.starPity + 1;
      p.treasure.opened += 1;
      let amount = 1;
      if (type === 'coin') { const [a, b] = CHEST_COINS[tier] || CHEST_COINS.wood; amount = randInt(a, b); p.coins = (p.coins || 0) + amount; }
      else if (type === 'thumb') p.thumbs += 1;
      else p.stars += 1;
      save();
      return { type, amount, pity: p.starPity };
    },
    // 島主大寶箱：必出 ⭐，不影響保底計數
    addStar(n = 1) { const p = this.current(); if (!p) return; tp(p); p.stars += n; save(); },
    starPity() { const p = this.current(); return p ? tp(p).starPity : 0; },
    treasureBest(setId) { const p = this.current(); return p && setId ? tp(p).treasure.best[setId] || null : null; },
    saveTreasure(setId, gold, total) {
      const p = this.current(); if (!p || !setId) return false;
      tp(p);
      const old = p.treasure.best[setId] || { gold: 0, total, plays: 0 };
      const isBest = gold > old.gold;
      p.treasure.best[setId] = { gold: Math.max(old.gold, gold), total, plays: old.plays + 1 };
      save();
      return isBest;
    },
    // 每個字最近 5 次的寶箱等級（給家長看）
    pushTierHist(ch, tier) {
      const p = this.current(); if (!p) return;
      tp(p);
      const h = p.treasure.hist[ch.c] || { c: ch.c, z: ch.z, tiers: [] };
      h.tiers = h.tiers.concat(tier).slice(-5); h.last = Date.now();
      p.treasure.hist[ch.c] = h; save();
    },
    tierHist() { const p = this.current(); return p ? Object.values(tp(p).treasure.hist) : []; },

    // ---------- 家長兌換券 ----------
    rewards: () => db.rewards,
    saveRewards(list) { db.rewards = list; save(); },
    newRewardId: () => 'r-' + uid(),
    vouchers() { const p = this.current(); return p ? tp(p).vouchers : []; },
    redeem(rewardId) {
      const p = this.current(); if (!p) return null;
      tp(p);
      const r = db.rewards.find(x => x.id === rewardId); if (!r) return null;
      const have = r.cur === 'coin' ? p.coins || 0 : r.cur === 'thumb' ? p.thumbs : p.stars;
      if (have < r.cost) return null;
      if (r.cur === 'coin') p.coins -= r.cost; else if (r.cur === 'thumb') p.thumbs -= r.cost; else p.stars -= r.cost;
      const v = { id: uid(), name: r.name, cost: r.cost, cur: r.cur, date: Date.now(), status: 'pending' };
      p.vouchers = [v].concat(p.vouchers).slice(0, 50);
      save();
      return v;
    },
    // 家長確認：done＝已兌現、returned＝退回（還給孩子）
    settleVoucher(id, status) {
      const p = this.current(); if (!p) return;
      tp(p);
      const v = p.vouchers.find(x => x.id === id);
      if (!v || v.status !== 'pending') return;
      v.status = status; v.settled = Date.now();
      if (status === 'returned') {
        if (v.cur === 'coin') p.coins = (p.coins || 0) + v.cost; else if (v.cur === 'thumb') p.thumbs += v.cost; else p.stars += v.cost;
      }
      save();
    },
  };
})();
