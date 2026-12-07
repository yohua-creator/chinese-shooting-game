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
        return raw;
      }
    } catch (e) { /* 資料壞掉就重來 */ }
    return { profiles: [], currentId: null, customSets: [] };
  }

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
  };
})();
