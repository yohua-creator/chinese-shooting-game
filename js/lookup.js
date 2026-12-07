// 自動查注音：先查內建字典，再查萌典（教育部國語辭典資料，需連網）
window.ZZ = window.ZZ || {};

ZZ.Lookup = (() => {
  const KEY = 'zizi-space.zhuyin-cache';
  let cache = {};
  try { cache = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { cache = {}; }
  const ZY = /^[ㄅ-ㄩ]+[ˊˇˋ˙]?$|^˙[ㄅ-ㄩ]+$/;

  // 回傳 { readings: ['ㄕㄢ', ...] }，查不到回傳 readings: []
  async function zhuyin(c) {
    if (ZZ.DICT[c]) return { readings: [ZZ.DICT[c].z] };
    if (cache[c]) return { readings: cache[c] };
    try {
      const r = await fetch('https://www.moedict.tw/a/' + encodeURIComponent(c) + '.json');
      if (!r.ok) return { readings: [] };
      const j = await r.json();
      const readings = [];
      (j.h || []).forEach(h => {
        const b = String(h.b || '').replace(/[（(].*?[）)]/g, '').trim().replace(/\s+/g, '');
        // 輕聲符號在萌典寫在前面，統一放在最後處理（顯示時會畫在上方）
        if (b && ZY.test(b) && !readings.includes(b)) readings.push(b);
      });
      if (readings.length) {
        cache[c] = readings;
        try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch (e) { /* 忽略 */ }
      }
      return { readings };
    } catch (e) {
      return { readings: [], offline: true };
    }
  }

  // ---------- 自動找詞 ----------
  // 字頻（越前面越常用），用來替辭典裡的詞排序，挑出小朋友比較熟的
  const FREQ = '的一是不了人我在有他這中大來上個國到說們為子和你地出道也時年得就那要下以生會自著去之過家學對可她裡後小麼心多天而能好都然沒日於起還發成事只作當想看文無開手十用主行方又如前所本見經頭面公同三已老從動兩長知民樣現分將外但身些與高意進把法此實回二理美點月明其種聲全工己話兒者向情部正名定女問力機給等幾很業最間新什打便位因重被走電四第門相次東海口使教西再平真聽世氣信北少關並內加化由代入先山五太水萬市眼體別處才場師書比住九笑通目報立馬命活難神數件安表原車白應路期叫常感金更反合放做計光王果親界今物台象記邊共風干接許八特覺望直服毛林題建南度色字請交愛讓認算百吃科元結六功思非流每青夫遠跟帶花快條變言往展近留紅保辦半候七必城父強步完深即求品士轉量空輕告江語英基滿式息寫識極黃收臉錢早房音火首單影失拿香似石兵弟誰校讀飛觀包組落視喜離壞切玩右左朋魚鳥狗貓牛羊草樹葉雨雲雪冬春夏秋爸媽哥姐妹爺奶球跑跳唱歌畫筆紙桌椅窗衣鞋帽洗澡睡飯菜米麵蛋肉湯杯碗喝樂';
  const rank = ch => { const i = FREQ.indexOf(ch); return i < 0 ? 3000 : i; };
  const KEY_W = 'zizi-space.word-cache';
  let wcache = {};
  try { wcache = JSON.parse(localStorage.getItem(KEY_W)) || {}; } catch (e) { wcache = {}; }
  // 不適合小朋友的詞不推薦
  const BLOCK = /[死殺屍毒賭嫖娼淫屁屎尿鬼魔罵]/;
  const BLOCK_WORDS = ['走狗', '狗命', '瘋狗', '狗屁', '病貓', '笨蛋', '混蛋', '壞蛋', '王八'];
  let indexPromise = null;
  // 萌典兩岸詞典的詞目清單（約 700KB，只在需要時下載一次）
  const loadIndex = () => (indexPromise = indexPromise || fetch('https://www.moedict.tw/c/index.json')
    .then(r => r.json()).then(list => list.filter(w => w.length === 2))
    .catch(() => { indexPromise = null; return []; }));

  // 回傳最多 max 個詞語候選（第一個是最推薦的）
  async function words(c, max = 6) {
    const out = [];
    const add = w => { if (w && w.includes(c) && !out.includes(w) && !BLOCK.test(w) && !BLOCK_WORDS.includes(w)) out.push(w); };
    if (ZZ.DICT[c]) add(ZZ.DICT[c].w);
    ZZ.KID_WORDS.forEach(add);
    if (out.length >= max) return out.slice(0, max);
    if (wcache[c]) { wcache[c].forEach(add); return out.slice(0, max); }
    const idx = await loadIndex();
    const found = idx.filter(w => w.includes(c) && w !== c + c && !BLOCK.test(w) && !BLOCK_WORDS.includes(w))
      .map(w => ({ w, r: rank(w[0] === c ? w[1] : w[0]) }))
      .filter(x => x.r < 3000)
      .sort((a, b) => a.r - b.r)
      .slice(0, max)
      .map(x => x.w);
    if (idx.length) {
      wcache[c] = found;
      try { localStorage.setItem(KEY_W, JSON.stringify(wcache)); } catch (e) { /* 忽略 */ }
    }
    found.forEach(add);
    return out.slice(0, max);
  }

  return { zhuyin, words };
})();
