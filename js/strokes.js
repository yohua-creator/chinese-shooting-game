// 字形筆劃資料載入與「不限筆順」的筆劃比對
// 資料來源：hanzi-writer-data（座標系 1024x1024，y 軸朝上，基線位移 900）
window.ZZ = window.ZZ || {};

ZZ.Strokes = (() => {
  // 固定版本，避免資料更新造成判定結果改變
  const CDN = 'https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0.1/';
  const valid = d => d && Array.isArray(d.strokes) && Array.isArray(d.medians) && d.strokes.length > 0 &&
    d.strokes.length === d.medians.length && d.strokes.every(s => typeof s === 'string' && /^[MLQCZ\d\s.\-]+$/.test(s)) &&
    d.medians.every(m => Array.isArray(m) && m.length > 0 && m.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)));
  const cache = {};

  function load(c) {
    if (!cache[c]) {
      cache[c] = fetch(CDN + encodeURIComponent(c) + '.json')
        .then(r => (r.ok ? r.json() : null))
        .then(d => (valid(d) ? {
          paths: d.strokes.map(s => new Path2D(s)),
          medians: d.medians,
          medLens: d.medians.map(pathLength),
        } : null))
        .catch(() => { delete cache[c]; return null; });
    }
    return cache[c];
  }

  function pathLength(pts) {
    let L = 0;
    for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    return L;
  }

  // 依弧長重新取樣成 n 個點
  function resample(pts, n) {
    if (pts.length === 1) return Array.from({ length: n }, () => pts[0]);
    const total = pathLength(pts);
    if (total === 0) return Array.from({ length: n }, () => pts[0]);
    const step = total / (n - 1);
    const out = [pts[0]];
    let acc = 0, i = 1, prev = pts[0];
    while (out.length < n - 1 && i < pts.length) {
      const cur = pts[i];
      const d = Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
      if (acc + d >= step && d > 0) {
        const t = (step - acc) / d;
        const p = [prev[0] + t * (cur[0] - prev[0]), prev[1] + t * (cur[1] - prev[1])];
        out.push(p); prev = p; acc = 0;
      } else { acc += d; prev = cur; i++; }
    }
    while (out.length < n) out.push(pts[pts.length - 1]);
    return out;
  }

  function meanDist(a, b) {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += Math.hypot(a[i][0] - b[i][0], a[i][1] - b[i][1]);
    return s / a.length;
  }

  const N = 16;
  const THRESHOLD = 175;   // 平均距離門檻（1024 單位），越大越寬鬆

  // user: 使用者筆劃點（已轉為字形座標）；done: 已完成的筆劃 index 集合
  // 回傳最符合的未完成筆劃 index，或 -1
  function match(data, user, done) {
    if (user.length < 2) return -1;
    const uLen = pathLength(user);
    const u = resample(user, N);
    const uRev = u.slice().reverse();
    let best = -1, bestD = Infinity;
    data.medians.forEach((med, i) => {
      if (done.has(i)) return;
      const mLen = data.medLens[i];
      // 長度要差不多（點這類短筆劃放寬）
      const ratio = uLen / Math.max(mLen, 1);
      if (mLen > 150 && (ratio < 0.35 || ratio > 2.6)) return;
      if (mLen <= 150 && uLen > 380) return;
      const m = resample(med, N);
      // 只看字形：方向寫反也接受
      const d = Math.min(meanDist(u, m), meanDist(uRev, m));
      if (d < bestD) { bestD = d; best = i; }
    });
    return bestD <= THRESHOLD ? best : -1;
  }

  // ---------- 整個字的比對（寫完按「寫好了」才判定） ----------
  // 1. 把小朋友寫的字依整體外框縮放、移到標準字的位置（寫太小、寫偏都沒關係）
  // 2. 每一筆和標準筆劃配對（不限筆順、方向），找最接近的
  // 3. 標準筆劃都有對到、沒有多寫的筆，就算寫對
  // 判定寬鬆度（設定頁可調）：數字越大越寬鬆
  const LEVELS = { loose: 230, normal: 200, strict: 170 };
  let JUDGE_THRESHOLD = null; // 測試用覆寫

  function bbox(strokes) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    strokes.forEach(s => s.forEach(([x, y]) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }));
    return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  }

  function normalize(user, medians) {
    const ub = bbox(user), tb = bbox(medians);
    const us = Math.max(ub.w, ub.h, 1), ts = Math.max(tb.w, tb.h, 1);
    const s = Math.min(3, Math.max(0.4, ts / us));
    return user.map(st => st.map(([x, y]) => [tb.cx + (x - ub.cx) * s, tb.cy + (y - ub.cy) * s]));
  }

  // ---------- 和字型比對（新細明體、標楷體） ----------
  // 把字型的字畫成小圖，看小朋友的字跡是不是都落在字上、字的每個部分是不是都有寫到
  const KAI_FONT = '"BiauKai","標楷體","DFKai-SB","TW-Kai","Kaiti TC","STKaiti"';
  const G = 128;                                    // 比對用的小圖大小
  // 判定寬鬆度（設定頁可調）：tol＝容許偏差（字的大小的比例）、pass＝字跡在字上和字被寫到的比例都要達到、relax＝筆劃比對放寬幾倍
  const FONT_LEVELS = { loose: { tol: 0.12, pass: 0.88, relax: 1.6 }, normal: { tol: 0.11, pass: 0.9, relax: 1.5 }, strict: { tol: 0.095, pass: 0.92, relax: 1.4 } };
  const fontLevel = () => FONT_LEVELS[ZZ.Store.settings().judge] || FONT_LEVELS.normal;
  const fontOK = {}, glyphCache = {};
  let gcv = null;
  const gctx = () => { if (!gcv) { gcv = document.createElement('canvas'); gcv.width = gcv.height = G; } return gcv.getContext('2d', { willReadFrequently: true }); };

  // 裝置上有沒有這個字型（沒有的話瀏覽器會換別的字型，不能拿來比對）
  function hasFont(list) {
    if (list in fontOK) return fontOK[list];
    const c = gctx(), sig = f => { c.font = `64px ${f}`; const m = c.measureText('永國'); return [m.width, m.actualBoundingBoxAscent, m.actualBoundingBoxLeft].join(); };
    const base = ['serif', 'sans-serif', 'monospace'].map(sig);
    return (fontOK[list] = ['serif', 'sans-serif', 'monospace'].some((g, i) => sig(`${list},${g}`) !== base[i]));
  }

  // 距離轉換：每一格到最近的「有墨」格子的距離（格子數）
  function distMap(ink) {
    const INF = 1e9, d = new Float32Array(G * G);
    for (let i = 0; i < G * G; i++) d[i] = ink[i] ? 0 : INF;
    const a = 1, b = Math.SQRT2;
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
      const i = y * G + x; let v = d[i];
      if (x > 0) v = Math.min(v, d[i - 1] + a);
      if (y > 0) { v = Math.min(v, d[i - G] + a); if (x > 0) v = Math.min(v, d[i - G - 1] + b); if (x < G - 1) v = Math.min(v, d[i - G + 1] + b); }
      d[i] = v;
    }
    for (let y = G - 1; y >= 0; y--) for (let x = G - 1; x >= 0; x--) {
      const i = y * G + x; let v = d[i];
      if (x < G - 1) v = Math.min(v, d[i + 1] + a);
      if (y < G - 1) { v = Math.min(v, d[i + G] + a); if (x < G - 1) v = Math.min(v, d[i + G + 1] + b); if (x > 0) v = Math.min(v, d[i + G - 1] + b); }
      d[i] = v;
    }
    return d;
  }

  function glyph(ch, font) {
    const key = font + '|' + ch;
    if (glyphCache[key]) return glyphCache[key];
    const c = gctx();
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, G, G);
    drawRef(c, ch, 8, 8, G - 16, '#000', font);
    const px = c.getImageData(0, 0, G, G).data, ink = new Uint8Array(G * G), pts = [];
    let x0 = G, y0 = G, x1 = -1, y1 = -1;
    for (let i = 0; i < G * G; i++) if (px[i * 4 + 3] > 110) {
      ink[i] = 1; const x = i % G, y = (i / G) | 0; pts.push(i);
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    return (glyphCache[key] = pts.length ? { dist: distMap(ink), pts, box: { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, s: Math.max(x1 - x0, y1 - y0, 1) } } : null);
  }

  // user：字形座標（1024，y 軸朝上）的筆劃
  function fontMatch(ch, user, font) {
    const g = glyph(ch, font); if (!g) return false;
    // 字跡依外框縮放、移到字的位置（和 normalize 一樣）
    const flat = user.map(st => st.map(([x, y]) => [x, 900 - y]));
    const ub = bbox(flat), us = Math.max(ub.w, ub.h, 1);
    const k = g.box.s / Math.max(us, 30);
    const toG = ([x, y]) => [g.box.cx + (x - ub.cx) * k, g.box.cy + (y - ub.cy) * k];
    const { tol: t, pass } = fontLevel(), tol = t * g.box.s;
    // 字跡上的點（每 1 格取一點）
    const pts = [];
    flat.forEach(st => {
      const s = st.map(toG);
      if (s.length === 1) { pts.push(s[0]); return; }
      for (let i = 1; i < s.length; i++) {
        const n = Math.max(1, Math.ceil(Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1])));
        for (let t = 0; t < n; t++) pts.push([s[i - 1][0] + (s[i][0] - s[i - 1][0]) * t / n, s[i - 1][1] + (s[i][1] - s[i - 1][1]) * t / n]);
      }
      pts.push(s[s.length - 1]);
    });
    const at = (d, [x, y]) => { const xi = Math.round(x), yi = Math.round(y); return xi < 0 || yi < 0 || xi >= G || yi >= G ? 1e9 : d[yi * G + xi]; };
    // 1. 字跡要落在字上
    const onGlyph = pts.filter(p => at(g.dist, p) <= tol).length / pts.length;
    if (onGlyph < pass) return false;
    // 2. 字的每個部分都要寫到
    const ink = new Uint8Array(G * G);
    pts.forEach(([x, y]) => { const xi = Math.round(x), yi = Math.round(y); if (xi >= 0 && yi >= 0 && xi < G && yi < G) ink[yi * G + xi] = 1; });
    const ud = distMap(ink);
    const covered = g.pts.filter(i => ud[i] <= tol).length / g.pts.length;
    return covered >= pass;
  }

  // 寫得像新細明體或標楷體其中一種就算對：
  // 先用筆劃比對（筆劃資料是楷體字形）；沒過的話，筆劃放寬一些再比一次，
  // 而且整個字要和新細明體或標楷體的字形對得上（明體和楷體有些筆劃的寫法、位置不太一樣）
  function fontJudge(ch, user) {
    return !!ch && [REF_FONT, KAI_FONT].some(f => hasFont(f) && fontMatch(ch, user, f));
  }

  // ch：要寫的字（有給才和字型比對）
  function judge(data, userStrokes, ch) {
    const res = strokeJudge(data, userStrokes, 1);
    if (res.ok || !ch) return res;
    const loose = strokeJudge(data, userStrokes, fontLevel().relax);
    if (loose.ok && fontJudge(ch, userStrokes.filter(s => s.length >= 1))) return { ...res, ok: true, byFont: true };
    return res;
  }

  function strokeJudge(data, userStrokes, relax) {
    const T = data.medians.length;
    const user = userStrokes.filter(s => s.length >= 1).map(s => (s.length === 1 ? [s[0], [s[0][0] + 1, s[0][1]]] : s));
    if (!user.length) return { ok: false, matched: 0, total: T, extra: 0, missing: [...Array(T).keys()] };
    const norm = normalize(user, data.medians);
    const meds = data.medians.map(m => resample(m, N));
    const pairs = [];
    norm.forEach((st, i) => {
      const u = resample(st, N), ur = u.slice().reverse();
      const uLen = pathLength(st);
      meds.forEach((m, j) => {
        const mLen = data.medLens[j];
        // 形狀距離＋頭尾位置距離（分辨「土／士」「田／由」這類筆劃長短、出頭不同的字）
        const score = a => meanDist(a, m) + 0.5 * Math.max(Math.hypot(a[0][0] - m[0][0], a[0][1] - m[0][1]), Math.hypot(a[N - 1][0] - m[N - 1][0], a[N - 1][1] - m[N - 1][1]));
        let d = Math.min(score(u), score(ur));
        // 筆劃長短差越多扣越多（點不算）
        if (mLen > 150) d += 120 * Math.abs(Math.log(Math.max(uLen, 1) / mLen));
        pairs.push({ i, j, d });
      });
    });
    pairs.sort((a, b) => a.d - b.d);
    const limit = (JUDGE_THRESHOLD || LEVELS[ZZ.Store.settings().judge] || LEVELS.normal) * relax;
    const uUsed = new Set(), tUsed = new Set();
    for (const p of pairs) {
      if (p.d > limit) break;
      if (uUsed.has(p.i) || tUsed.has(p.j)) continue;
      uUsed.add(p.i); tUsed.add(p.j);
    }
    const matched = tUsed.size, extra = user.length - uUsed.size;
    // 筆劃少的字要全部寫對；6 筆以上的字容許差一筆
    const ok = T <= 5 ? (matched === T && extra === 0) : (matched >= T - 1 && extra <= 1 && user.length <= T + 1);
    return { ok, matched, total: T, extra, missing: [...Array(T).keys()].filter(j => !tUsed.has(j)) };
  }

  // 手寫參照字（描紅、提示、顯示答案）用新細明體；沒有新細明體的裝置改用其他明體
  const REF_FONT = '"PMingLiU","新細明體","MingLiU","細明體","Apple LiSung","LiSong Pro","Songti TC","Noto Serif TC",serif';
  // 在 (x, y) 開始、邊長 size 的格子裡，把字畫在正中間
  function drawRef(c, ch, x, y, size, color, font = REF_FONT) {
    c.save();
    c.font = `${Math.round(size * 0.84)}px ${font}`;
    c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    const m = c.measureText(ch);
    const w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
    const h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    c.fillStyle = color;
    c.fillText(ch, x + (size - w) / 2 + m.actualBoundingBoxLeft, y + (size - h) / 2 + m.actualBoundingBoxAscent);
    c.restore();
  }

  // 寫錯時：只把新細明體字裡「沒寫對的筆劃」那一塊塗成 color
  // （用筆劃資料的位置當遮罩，筆劃放粗一點涵蓋明體和楷體的位置差）
  let off = null;
  function drawRefMissing(c, ch, data, missing, x, y, size, color) {
    if (!missing || !missing.size) return;
    const dpr = c.getTransform().a || 1;
    const px = Math.ceil(size * dpr);
    if (!off) off = document.createElement('canvas');
    off.width = px; off.height = px;
    const o = off.getContext('2d');
    o.setTransform(dpr, 0, 0, dpr, 0, 0);
    o.save();
    const k = size / 1024;
    o.scale(k, -k); o.translate(0, -900);
    o.fillStyle = o.strokeStyle = '#000'; o.lineWidth = 70; o.lineJoin = o.lineCap = 'round';
    data.paths.forEach((p, i) => { if (missing.has(i)) { o.fill(p); o.stroke(p); } });
    o.restore();
    o.globalCompositeOperation = 'source-in';
    drawRef(o, ch, 0, 0, size, color);
    o.globalCompositeOperation = 'source-over';
    c.save();
    c.drawImage(off, 0, 0, px, px, x, y, size, size);
    c.restore();
  }

  return { load, match, judge, drawRef, drawRefMissing, REF_FONT, KAI_FONT, setThreshold: t => { JUDGE_THRESHOLD = t; } };
})();
