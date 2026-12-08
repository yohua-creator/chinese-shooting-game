// 注音字型的破音字：在字後面加「異體字選擇子」選讀音（U+E01E0＝第 1 個讀音、U+E01E1＝第 2 個…）
// 讀音順序見 bpmf-table.js；詞的讀音依教育部《重編國語辭典修訂本》
window.ZZ = window.ZZ || {};

ZZ.Bpmf = (() => {
  const VS0 = 0xE01E0;
  const isVS = cp => cp >= VS0 && cp <= VS0 + 15;
  let table = null;
  function T() {
    if (!table) {
      table = {};
      (ZZ.BPMF_TABLE || '').split(';').forEach(e => { const [c, ...rest] = Array.from(e); if (c) table[c] = rest.join('').split(','); });
    }
    return table;
  }
  const norm = z => { const p = ZZ.parseZhuyin(z); return p.syms.join('') + p.tone; };
  // 讀音在字型裡是第幾個（0 起算），找不到回傳 -1
  function readingIndex(c, z) {
    const list = T()[c];
    return list && z ? list.map(norm).indexOf(norm(z)) : -1;
  }
  const vs = i => String.fromCodePoint(VS0 + i);

  // 詞的讀音（只列字型預設讀音不對的字）：詞|第幾個字|讀音
  // 依教育部《重編國語辭典修訂本》；「重寫、重來、每行、還給、寫得」辭典沒有收詞，依字義判斷
  const RULES = `
寶藏|1|ㄗㄤˋ 家長|1|ㄓㄤˇ 長大|0|ㄓㄤˇ 打中|1|ㄓㄨㄥˋ 打倒|1|ㄉㄠˇ 音樂|1|ㄩㄝˋ 高興|1|ㄒㄧㄥˋ
一個|1|˙ㄍㄜ 這個|1|˙ㄍㄜ 沒關係|2|˙ㄒㄧ
重寫|0|ㄔㄨㄥˊ 重來|0|ㄔㄨㄥˊ 重新|0|ㄔㄨㄥˊ 每行|1|ㄏㄤˊ 還給|0|ㄏㄨㄢˊ 寫得|1|˙ㄉㄜ
木頭|1|˙ㄊㄡ 石頭|1|˙ㄊㄡ 舌頭|1|˙ㄊㄡ 耳朵|1|˙ㄉㄨㄛ 嘴巴|1|˙ㄅㄚ 葡萄|1|˙ㄊㄠ 謝謝|1|˙ㄒㄧㄝ
爸爸|1|˙ㄅㄚ 媽媽|1|˙ㄇㄚ 哥哥|1|˙ㄍㄜ 弟弟|1|˙ㄉㄧ 妹妹|1|˙ㄇㄟ 爺爺|1|˙ㄧㄝ 奶奶|1|˙ㄋㄞ
叔叔|1|˙ㄕㄨ 伯伯|1|˙ㄅㄛ 舅舅|1|˙ㄐㄧㄡ
孩子|1|˙ㄗ 本子|1|˙ㄗ 村子|1|˙ㄗ 肚子|0|ㄉㄨˇ 肚子|1|˙ㄗ 兔子|1|˙ㄗ 房子|1|˙ㄗ 杯子|1|˙ㄗ 桌子|1|˙ㄗ
帽子|1|˙ㄗ 椅子|1|˙ㄗ 猴子|1|˙ㄗ 獅子|1|˙ㄗ 筷子|1|˙ㄗ 鞋子|1|˙ㄗ 鴨子|1|˙ㄗ 襪子|1|˙ㄗ 褲子|1|˙ㄗ
`.trim().split(/\s+/).map(r => { const [w, i, z] = r.split('|'); return { w: Array.from(w), i: +i, z }; })
    .sort((a, b) => b.w.length - a.w.length);

  // 套用詞的讀音規則（已經選過讀音的字不再改）
  function apply(text) {
    if (!text || !/[一-鿿]/.test(text)) return text;
    const cps = Array.from(text);
    const pick = new Array(cps.length).fill(-1);
    const fixed = i => i + 1 < cps.length && isVS(cps[i + 1].codePointAt(0));
    for (const r of RULES) {
      for (let s = 0; s + r.w.length <= cps.length; s++) {
        let ok = true;
        // 比對時跳過已有的選擇子
        let k = s, j = 0, pos = -1;
        for (; j < r.w.length; j++) {
          if (k >= cps.length || cps[k] !== r.w[j]) { ok = false; break; }
          if (j === r.i) pos = k;
          k++;
          if (k < cps.length && isVS(cps[k].codePointAt(0))) k++;
        }
        if (!ok || pos < 0 || fixed(pos) || pick[pos] >= 0) continue;
        const idx = readingIndex(r.w[r.i], r.z);
        if (idx > 0) pick[pos] = idx;
      }
    }
    if (pick.every(p => p < 0)) return text;
    return cps.map((c, i) => (pick[i] >= 0 ? c + vs(pick[i]) : c)).join('');
  }

  // 生字：依它的注音選讀音（預設讀音不加選擇子：字型不支援 U+E01E0，加了注音會消失）
  function char(c, z) {
    const i = readingIndex(c, z);
    return i > 0 ? c + vs(i) : c;
  }

  // 自動處理畫面上的文字（輸入框除外）
  const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'OPTION']);
  function fixNode(n) {
    if (n.nodeType === 3) {
      const p = n.parentNode;
      if (!p || SKIP.has(p.nodeName)) return;
      const t = apply(n.data);
      if (t !== n.data) n.data = t;
    } else if (n.nodeType === 1 && !SKIP.has(n.nodeName)) {
      const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
      const list = []; while (w.nextNode()) list.push(w.currentNode);
      list.forEach(fixNode);
    }
  }
  function watch(root) {
    fixNode(root);
    new MutationObserver(ms => ms.forEach(m => {
      if (m.type === 'characterData') fixNode(m.target);
      else m.addedNodes.forEach(fixNode);
    })).observe(root, { childList: true, subtree: true, characterData: true });
  }

  // 畫布上的文字（太空戰）也套用
  const fill = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
    return fill.call(this, /Bpmf/.test(this.font) ? apply(String(text)) : text, ...rest);
  };

  return { apply, char, watch, readingIndex };
})();
