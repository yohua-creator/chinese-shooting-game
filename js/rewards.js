// 家長兌換券：孩子用 🪙／👍／⭐ 兌換家長設定的獎勵；家長答對算術題才能確認兌現或退回
window.ZZ = window.ZZ || {};

ZZ.Rewards = (() => {
  const $ = s => document.querySelector(s);
  const S = ZZ.Store;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CUR = { coin: { icon: '🪙', name: '金幣' }, thumb: { icon: '👍', name: '讚' }, star: { icon: '⭐', name: '星星' } };
  const TIER_ICON = { gold: '🥇', silver: '🥈', wood: '🪵', locked: '🔒' };
  const price = r => `${r.cost.toLocaleString()} ${CUR[r.cur].icon}`;
  const fmt = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };

  // ---------- 孩子：兌換券 ----------
  function renderVouchers() {
    const w = S.wallet();
    $('#v-wallet').innerHTML = Object.keys(CUR).map(k => `<span class="wallet-item">${CUR[k].icon} <b>${w[k].toLocaleString()}</b> <small>${CUR[k].name}</small></span>`).join('');
    const rs = S.rewards();
    $('#v-rewards').innerHTML = rs.length ? rs.map(r => {
      const lack = r.cost - w[r.cur];
      return `<div class="reward-card">
        <div class="reward-name">${esc(r.name)}</div>
        <div class="reward-price">${price(r)}</div>
        ${lack > 0 ? `<button class="btn small ghost" disabled>還差 ${lack.toLocaleString()} ${CUR[r.cur].icon}</button>`
                   : `<button class="btn small" data-r="redeem" data-id="${esc(r.id)}">兌換</button>`}
      </div>`;
    }).join('') : '<p class="empty">家長還沒設定獎勵，請爸爸媽媽到「家長設定」新增。</p>';
    const vs = S.vouchers();
    $('#v-list').innerHTML = vs.length ? vs.map(v => `
      <div class="voucher st-${v.status}">
        <div class="v-main"><b>🎟️ ${esc(v.name)}</b><small>${fmt(v.date)}　${price(v)}</small></div>
        ${v.status === 'pending'
          ? `<div class="v-act"><span class="v-tag">等家長確認</span>
               <button class="btn small alt3" data-r="settle" data-s="done" data-id="${esc(v.id)}">✔ 兌現</button>
               <button class="btn small ghost" data-r="settle" data-s="returned" data-id="${esc(v.id)}">↩ 退回</button></div>`
          : `<span class="v-tag">${v.status === 'done' ? '✔ 已兌現' : '↩ 已退回'}</span>`}
      </div>`).join('') : '<p class="note">還沒有兌換券。去寶藏島開寶箱收集 🪙👍⭐ 吧！</p>';
  }

  // ---------- 家長確認：算術題 ----------
  let gateResolve = null;
  function ask(why) {
    return new Promise(resolve => {
      gateResolve = resolve;
      const a = 12 + Math.floor(Math.random() * 87), b = 3 + Math.floor(Math.random() * 7);
      $('#gate').dataset.ans = String(a * b);
      $('#gate-why').textContent = why || '請家長回答';
      $('#gate-q').textContent = `${a} × ${b} = ?`;
      $('#gate-in').value = '';
      $('#gate-msg').textContent = '';
      $('#gate').classList.remove('hidden');
      setTimeout(() => $('#gate-in').focus(), 50);
    });
  }
  function gateDone(ok) {
    $('#gate').classList.add('hidden');
    const r = gateResolve; gateResolve = null;
    if (r) r(ok);
  }
  function gateCheck() {
    if ($('#gate-in').value.trim() === $('#gate').dataset.ans) { gateDone(true); return; }
    $('#gate-msg').textContent = '答案不對，換一題';
    const why = $('#gate-why').textContent;
    const r = gateResolve; gateResolve = null;
    setTimeout(() => { ask(why).then(r); $('#gate-msg').textContent = '答案不對，再試一題'; }, 700);
  }

  // ---------- 家長設定 ----------
  let draft = [];
  function renderParent() {
    draft = S.rewards().map(r => Object.assign({}, r));
    drawEditor();
    const hist = S.tierHist().sort((a, b) => (b.last || 0) - (a.last || 0));
    $('#p-hist').innerHTML = hist.length ? hist.map(h => {
      const need = h.tiers.filter(t => t === 'wood' || t === 'locked').length;
      return `<div class="hist-row${need >= 2 ? ' need' : ''}"><span class="hist-c">${esc(h.c)}</span>${ZZ.zhuyinHTML(h.z)}<span class="hist-t">${h.tiers.map(t => TIER_ICON[t] || '').join(' ')}</span></div>`;
    }).join('') : '<p class="note small">這位玩家還沒玩過寶藏島。</p>';
    $('#p-player').textContent = `${S.current().avatar} ${S.current().name}`;
    $('#p-msg').textContent = '';
  }
  function drawEditor() {
    $('#p-rewards').innerHTML = draft.map((r, i) => `
      <div class="p-row">
        <input class="p-name" data-i="${i}" maxlength="20" value="${esc(r.name)}" placeholder="獎勵名稱">
        <input class="p-cost" data-i="${i}" type="number" inputmode="numeric" min="1" max="99999" value="${r.cost}">
        <select class="p-cur" data-i="${i}">${Object.keys(CUR).map(k => `<option value="${k}"${k === r.cur ? ' selected' : ''}>${CUR[k].icon} ${CUR[k].name}</option>`).join('')}</select>
        <button class="btn small danger" data-r="p-del" data-i="${i}">刪除</button>
      </div>`).join('') || '<p class="note small">沒有獎勵，按「＋ 新增獎勵」。</p>';
  }
  function readEditor() {
    document.querySelectorAll('#p-rewards .p-row').forEach(row => {
      const i = +row.querySelector('.p-name').dataset.i;
      draft[i].name = row.querySelector('.p-name').value.trim();
      draft[i].cost = Math.round(Number(row.querySelector('.p-cost').value));
      draft[i].cur = row.querySelector('.p-cur').value;
    });
  }
  function saveEditor() {
    readEditor();
    const bad = draft.find(r => !r.name || !Number.isFinite(r.cost) || r.cost < 1 || r.cost > 99999 || !CUR[r.cur]);
    if (bad) { $('#p-msg').className = 'note small err'; $('#p-msg').textContent = '每個獎勵都要有名稱，價格是 1 到 99999。'; return; }
    S.saveRewards(draft.map(r => ({ id: r.id, name: r.name.slice(0, 20), cost: r.cost, cur: r.cur })));
    $('#p-msg').className = 'note small'; $('#p-msg').textContent = '已儲存 ✔';
  }

  // ---------- 事件 ----------
  document.addEventListener('click', async e => {
    const t = e.target.closest('[data-r]');
    if (!t) return;
    const act = t.dataset.r;
    if (act === 'redeem') {
      const r = S.rewards().find(x => x.id === t.dataset.id); if (!r) return;
      if (!confirm(`要用 ${price(r)} 兌換「${r.name}」嗎？`)) return;
      if (S.redeem(r.id)) { ZZ.Audio.sfx.win(); renderVouchers(); }
    } else if (act === 'settle') {
      const ok = await ask(t.dataset.s === 'done' ? '家長確認：已經給孩子這個獎勵了' : '家長確認：退回這張券，把點數還給孩子');
      if (ok) { S.settleVoucher(t.dataset.id, t.dataset.s); ZZ.Audio.sfx.click(); renderVouchers(); }
    } else if (act === 'parent') {
      if (await ask('進入家長設定')) ZZ.UI.show('parent');
    } else if (act === 'p-add') { readEditor(); draft.push({ id: S.newRewardId(), name: '', cost: 10, cur: 'coin' }); drawEditor(); }
    else if (act === 'p-del') { readEditor(); draft.splice(+t.dataset.i, 1); drawEditor(); }
    else if (act === 'p-save') saveEditor();
    else if (act === 'gate-ok') gateCheck();
    else if (act === 'gate-cancel') gateDone(false);
  });
  $('#gate-in').addEventListener('keydown', e => { if (e.key === 'Enter') gateCheck(); });

  return { renderVouchers, renderParent, ask };
})();
