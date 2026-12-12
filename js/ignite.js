/* IGNITION ENGINE｜応援・名言の表示
   一覧の上に固定高のカード。約5秒ごとに切り替え、節目では文脈に合う言葉を出す。
   使い方：const IG = IgniteEngine(ctx); IG.mount(el); IG.setScreen(name); IG.event('add') など */
window.IgniteEngine = function (ctx) {
  const CATS = ['PERSONAL', 'LEGENDS', 'HEROES'];
  const CAT_JA = { PERSONAL: 'あなたへ', LEGENDS: '偉人・表現者', HEROES: 'ヒーロー', IGNITION: '節目' };
  const TONES = [['HOT', '熱血'], ['COOL', 'ストイック'], ['BUDDY', '相棒'], ['ARTIST', 'クリエイター']];
  const SPEEDS = [3, 5, 10, 15];
  const HOLD_EVENT = 10000; // 節目の言葉はしばらく残す
  const esc = ctx.esc, FX = window.FX;
  const DEF = { enabled: true, cats: { PERSONAL: true, LEGENDS: true, HEROES: true }, auto: true, sec: 5, tone: 'HOT' };

  // ---------- 状態（端末内だけに保存。同期しない） ----------
  function st() {
    const S = ctx.S();
    const g = (S.ign ||= {});
    g.set = { ...DEF, ...(g.set || {}), cats: { ...DEF.cats, ...((g.set && g.set.cats) || {}) } };
    g.fav ||= {}; g.hid ||= {}; g.seen ||= {}; g.mine ||= [];
    return g;
  }
  let saveT = 0;
  const persist = (now) => { clearTimeout(saveT); if (now) ctx.saveLocal(); else saveT = setTimeout(ctx.saveLocal, 1500); };

  // ---------- 候補 ----------
  const mine = () => st().mine.map((m) => ({ id: m.id, cat: 'PERSONAL', type: 'ORIGINAL', text: m.text, author: '自分', mine: true, theme: 'action', energy: 4, verified: true, rights: 'ok' }));
  const all = () => (window.QUOTES || []).concat(mine());
  const byId = (id) => all().find((q) => q.id === id);
  function candidates() {
    const g = st();
    return all().filter((q) => q.verified && q.enabled !== false && g.set.cats[q.cat] && !g.hid[q.id]);
  }

  // ---------- 表示ラベル（創作文を本人の発言に見せない） ----------
  function byline(q) {
    if (q.mine) return '自作メッセージ';
    if (q.cat === 'IGNITION') return 'オリジナル';
    switch (q.type) {
      case 'ORIGINAL': return 'オリジナル';
      case 'DIRECT': return `${q.author}｜本人の言葉`;
      case 'TRANSLATION': return `${q.author}｜意訳`;
      case 'SUMMARY': return `${q.author}｜思想の要約`;
      case 'INSPIRED': return `${q.author}${q.work && q.cat === 'HEROES' ? `（${q.work}）` : ''}の思想を参考にした創作文`;
      default: return q.author || '';
    }
  }

  // ---------- 順番：カテゴリーを順に回し、各カテゴリーの中はシャッフルして一巡するまで重複なし ----------
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  let catOrder = [], queues = {}, lastCat = null, lastId = null;
  function pick() {
    const pool = candidates();
    if (!pool.length) return null;
    const by = {}; pool.forEach((q) => (by[q.cat] ||= []).push(q.id));
    const cats = CATS.filter((c) => by[c]);
    catOrder = catOrder.filter((c) => by[c]);
    if (!catOrder.length) { catOrder = shuffle(cats.slice()); if (catOrder.length > 1 && catOrder[0] === lastCat) catOrder.push(catOrder.shift()); }
    const cat = catOrder.shift();
    let q = (queues[cat] || []).filter((id) => by[cat].includes(id));
    if (!q.length) { q = shuffle(by[cat].slice()); if (q.length > 1 && q[0] === lastId) q.push(q.shift()); }
    const id = q.shift(); queues[cat] = q; lastCat = cat;
    return byId(id);
  }

  // ---------- DOM ----------
  let el = null, cur = null, hist = [], timer = 0, t0 = 0, dur = 0, eventUntil = 0;
  const reasons = new Set(); // 止める理由：input / screen / hidden / manual / sheet
  function mount(node) {
    el = node;
    el.innerHTML = `
      <div class="ign-top">
        <span class="ign-cat"></span><span class="ign-pos"></span><span class="sp"></span>
        <button type="button" data-ig="prev" aria-label="前の言葉">‹</button>
        <button type="button" data-ig="pause" aria-label="一時停止"></button>
        <button type="button" data-ig="next" aria-label="次の言葉">›</button>
        <button type="button" data-ig="fav" aria-label="お気に入り"></button>
        <button type="button" data-ig="fire" class="ign-fire" aria-label="気合いを入れる" title="気合いを入れる">⚡</button>
      </div>
      <div class="ign-body" data-ig="detail" role="button" tabindex="-1"><p class="ign-text"></p><div class="ign-by"></div></div>
      <div class="ign-bar"><i></i></div>`;
    el.setAttribute('role', 'region'); el.setAttribute('aria-label', '応援メッセージ'); el.setAttribute('aria-live', 'off'); el.tabIndex = 0;
    el.addEventListener('click', onClick);
    el.addEventListener('keydown', (e) => {
      if (e.target !== el) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); manual(1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); manual(-1); }
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); togglePause(); }
    });
    bindGestures(el.querySelector('.ign-body'));
    // 入力中は切り替えない
    document.addEventListener('focusin', (e) => { if (e.target.matches('input,textarea')) setReason('input', true); });
    document.addEventListener('focusout', () => setTimeout(() => { const a = document.activeElement; setReason('input', !!(a && a.matches('input,textarea'))); }, 0));
    document.addEventListener('visibilitychange', () => setReason('hidden', document.hidden));
    refresh(true);
  }

  // 左右スワイプで切り替え / 長押しで固定 / タップで詳細
  function bindGestures(body) {
    let s = null;
    body.addEventListener('pointerdown', (e) => {
      s = { x: e.clientX, y: e.clientY, t: performance.now(), lp: setTimeout(() => { if (s) { s.done = true; togglePause(); FX.haptic(10); } }, 550) };
    });
    body.addEventListener('pointermove', (e) => { if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 10) clearTimeout(s.lp); });
    const up = (e) => {
      if (!s) return; clearTimeout(s.lp);
      const dx = e.clientX - s.x, dy = e.clientY - s.y;
      if (!s.done) {
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) manual(dx < 0 ? 1 : -1);
        else if (Math.hypot(dx, dy) < 10 && performance.now() - s.t < 400) detail();
      }
      s = null;
    };
    body.addEventListener('pointerup', up);
    body.addEventListener('pointercancel', () => { if (s) clearTimeout(s.lp); s = null; });
  }

  function onClick(e) {
    const b = e.target.closest('[data-ig]'); if (!b || b.dataset.ig === 'detail') return;
    switch (b.dataset.ig) {
      case 'prev': manual(-1); break;
      case 'next': manual(1); break;
      case 'pause': togglePause(); break;
      case 'fav': toggleFav(); break;
      case 'fire': fire(b); break;
    }
  }

  // ---------- 表示 ----------
  const readMs = (q) => Math.round(1.5 * Math.min(15000, Math.max(st().set.sec * 1000, 1800 + [...q.text].length * 110))); // 長文は読み切れる長さに
  function show(q, o = {}) {
    if (!el) return;
    if (!q) { el.classList.add('hidden'); cur = null; stop(); return; }
    el.classList.remove('hidden');
    const swap = () => {
      cur = q;
      el.dataset.cat = q.cat;
      el.querySelector('.ign-cat').textContent = q.cat === 'IGNITION' ? 'IGNITION' : q.cat;
      el.querySelector('.ign-cat').title = CAT_JA[q.cat] || '';
      el.querySelector('.ign-text').textContent = q.text;
      el.querySelector('.ign-by').textContent = '— ' + byline(q);
      updateChrome();
      if (q.id && !q.event) { const s = (st().seen[q.id] ||= { c: 0, t: 0 }); s.c++; s.t = Date.now(); persist(); }
      el.classList.remove('fading');
    };
    if (o.instant || FX.cfg.reduced || !cur) swap();
    else { el.classList.add('fading'); setTimeout(swap, 220); }
  }
  function updateChrome() {
    if (!el) return;
    const g = st(), n = candidates().length;
    el.querySelector('[data-ig="fav"]').textContent = cur && g.fav[cur.id] ? '♥' : '♡';
    el.querySelector('[data-ig="fav"]').classList.toggle('on', !!(cur && g.fav[cur.id]));
    el.querySelector('[data-ig="fav"]').disabled = !cur || !!cur.event;
    const paused = reasons.has('manual') || !g.set.auto;
    el.querySelector('[data-ig="pause"]').classList.toggle('is-play', paused);
    el.querySelector('[data-ig="pause"]').setAttribute('aria-label', paused ? '自動切り替えを再開' : '一時停止');
    el.classList.toggle('paused', paused);
    el.classList.toggle('single', n <= 1);
    const pos = cur && !cur.event ? candidates().filter((q) => q.cat === cur.cat) : [];
    el.querySelector('.ign-pos').textContent = cur && cur.event ? CAT_JA.IGNITION : pos.length ? `${CAT_JA[cur.cat]}・${pos.length}件` : '';
  }

  // ---------- タイマー（止める理由が全部なくなった時だけ動く。戻ったら新しく数え直す） ----------
  function running() { return st().set.enabled && st().set.auto && !reasons.size && candidates().length > 1; }
  function stop() { clearTimeout(timer); timer = 0; freezeBar(); }
  function arm() {
    clearTimeout(timer); timer = 0;
    if (!cur || !running()) { freezeBar(); return; }
    dur = Math.max(readMs(cur), eventUntil - Date.now());
    t0 = Date.now();
    runBar(dur);
    timer = setTimeout(() => { eventUntil = 0; advance(); }, dur);
  }
  function runBar(ms) {
    const i = el && el.querySelector('.ign-bar i'); if (!i) return;
    i.style.transition = 'none'; i.style.width = '0%'; void i.offsetWidth;
    i.style.transition = `width ${ms}ms linear`; i.style.width = '100%';
  }
  function freezeBar() {
    const i = el && el.querySelector('.ign-bar i'); if (!i) return;
    const w = getComputedStyle(i).width; i.style.transition = 'none'; i.style.width = w;
  }
  function advance() { const q = pick(); if (q) { pushHist(q); show(q); } arm(); }
  const pushHist = (q) => { hist.push(q.id); if (hist.length > 30) hist.shift(); };
  function setReason(r, on) {
    const had = reasons.has(r);
    if (on) reasons.add(r); else reasons.delete(r);
    if (had !== on) { updateChrome(); if (reasons.size) stop(); else arm(); }
  }

  function manual(d) {
    eventUntil = 0;
    if (d > 0) advance();
    else {
      // 履歴を戻る
      if (hist.length > 1) { hist.pop(); const q = byId(hist[hist.length - 1]); if (q) show(q); }
      arm();
    }
    FX.sound.tick();
  }
  function togglePause() { setReason('manual', !reasons.has('manual')); FX.sound.tick(); }
  function toggleFav() {
    if (!cur || cur.event) return;
    const g = st(); if (g.fav[cur.id]) delete g.fav[cur.id]; else { g.fav[cur.id] = Date.now(); FX.sound.pop(); FX.haptic(8); }
    persist(true); updateChrome();
  }

  // ---------- 節目（I04）：文脈に合う言葉をしばらく出して、通常の順番に戻る ----------
  function eventLine(kind) { const ev = (window.IGNITION_EVENTS || {})[kind]; return ev ? ev[st().set.tone] || ev.HOT : ''; }
  function event(kind) {
    if (!el || !st().set.enabled) return;
    const text = eventLine(kind); if (!text) return;
    eventUntil = Date.now() + HOLD_EVENT;
    show({ id: 'ev-' + kind, cat: 'IGNITION', type: 'ORIGINAL', text, event: true }, { instant: false });
    arm();
  }

  // ---------- 気合いボタン（I05/I11） ----------
  function fire(btn) {
    const g = st();
    const hot = candidates().filter((q) => q.energy >= 5);
    const lines = (window.IGNITION_FIRE || {})[g.set.tone] || [];
    let q;
    if (hot.length && (Math.random() < 0.5 || !lines.length)) q = hot[(Math.random() * hot.length) | 0];
    else q = { id: 'fire', cat: 'IGNITION', type: 'ORIGINAL', text: lines[(Math.random() * lines.length) | 0], event: true };
    eventUntil = Date.now() + HOLD_EVENT;
    show(q, { instant: true });
    if (!q.event) pushHist(q);
    arm();
    if (!FX.cfg.reduced) {
      el.classList.remove('ignite'); void el.offsetWidth; el.classList.add('ignite');
      setTimeout(() => el && el.classList.remove('ignite'), 800);
      const r = btn.getBoundingClientRect();
      FX.sparks(r.left + r.width / 2, r.top + r.height / 2, 46, { colors: ['#ff5a1f', '#ffd23f', '#fff'], speed: 9 });
    } else { el.classList.remove('ignite-calm'); void el.offsetWidth; el.classList.add('ignite-calm'); }
    FX.sound.stage(); FX.haptic([12, 30, 18]);
  }

  // ---------- 詳細シート（出典・原文・非表示） ----------
  function detail() {
    if (!cur) return;
    const q = cur, g = st();
    if (q.event) { ctx.sheet(`<h2>IGNITION</h2><p class="ign-big">${esc(q.text)}</p><p class="sub">節目に出るオリジナルの言葉。トーンは設定で変えられる。</p><button class="btn quiet" style="width:100%" data-act="sheet-close">閉じる</button>`); return; }
    const row = (k, v) => (v ? `<div class="ign-src"><span>${k}</span><div>${esc(v)}</div></div>` : '');
    const typeJa = { DIRECT: '本人の言葉（短い抜粋）', TRANSLATION: '意訳', SUMMARY: '思想の要約（本人の逐語引用ではない）', INSPIRED: '思想を参考にした創作文（本人の発言ではない）', ORIGINAL: q.mine ? '自作' : 'オリジナル（実在人物の発言ではない）' }[q.type];
    ctx.sheet(`<div class="ign-dcat" data-cat="${q.cat}">${q.cat}<small>${CAT_JA[q.cat]}</small></div>
      <p class="ign-big">${esc(q.text)}</p>
      ${row('人物', q.author && !q.mine ? q.author : '')}${row('作品・出典', q.work)}${row('箇所', q.loc)}${row('原文', q.orig)}${row('種別', typeJa)}${row('メモ', q.note)}
      ${q.url && /^https:\/\//.test(q.url) ? `<p><a href="${esc(q.url)}" target="_blank" rel="noopener">出典を開く ↗</a></p>` : ''}
      <div style="display:flex;flex-direction:column;gap:8px;margin-top:16px">
        <button class="btn ${g.fav[q.id] ? '' : 'ghost'}" data-igs="fav" data-id="${q.id}">${g.fav[q.id] ? '♥ お気に入り（解除する）' : '♡ お気に入りにする'}</button>
        <button class="btn quiet" data-igs="hide" data-id="${q.id}">この言葉を表示しない</button>
        <button class="btn quiet" data-act="sheet-close">閉じる</button></div>`);
  }

  // ---------- 設定（I07/I09/I10） ----------
  function settingsHTML() {
    const s = st().set, g = st();
    const nFav = Object.keys(g.fav).filter(byId).length, nHid = Object.keys(g.hid).filter(byId).length;
    const tog = (on, k, label, sub) => `<div class="setting-row"><div>${label}${sub ? `<div style="font-size:12px;color:var(--muted)">${sub}</div>` : ''}</div><button class="toggle ${on ? 'on' : ''}" data-igs="${k}" aria-label="${label}"></button></div>`;
    return `<div class="ign-set">
      <div class="ign-set-h">IGNITION<small>応援・名言</small></div>
      ${tog(s.enabled, 'enabled', '一覧の上に表示する')}
      ${s.enabled ? `
      <div class="set-lbl">表示するカテゴリー</div>
      <div class="seg multi">${CATS.map((c) => `<button class="${s.cats[c] ? 'on' : ''}" data-igs="cat" data-v="${c}">${CAT_JA[c]}</button>`).join('')}</div>
      ${tog(s.auto, 'auto', '自動で切り替える')}
      <div class="set-lbl">切り替えの間隔</div>
      <div class="seg">${SPEEDS.map((v) => `<button class="${s.sec === v ? 'on' : ''}" data-igs="sec" data-v="${v}">${v}秒</button>`).join('')}</div>
      <div class="set-lbl">トーン（節目と気合いボタンの言葉）</div>
      <div class="seg">${TONES.map(([k, v]) => `<button class="${s.tone === k ? 'on' : ''}" data-igs="tone" data-v="${k}">${v}</button>`).join('')}</div>
      <div class="ign-links">
        <button class="linkbtn" data-igs="mine">自作メッセージ（${g.mine.length}）</button>
        <button class="linkbtn" data-igs="favs">お気に入り（${nFav}）</button>
        <button class="linkbtn" data-igs="hids">非表示にした言葉（${nHid}）</button>
      </div>` : ''}
    </div>`;
  }
  function listSheet(kind) {
    const g = st();
    const ids = Object.keys(kind === 'favs' ? g.fav : g.hid).filter(byId);
    ctx.sheet(`<h2>${kind === 'favs' ? 'お気に入り' : '非表示にした言葉'}</h2>
      ${ids.length ? ids.map((id) => { const q = byId(id); return `<div class="park-item"><div class="t"><span>${esc(q.text)}<br><small style="color:var(--muted)">${esc(byline(q))}</small></span>
        <button class="linkbtn" data-igs="${kind === 'favs' ? 'unfav' : 'unhide'}" data-id="${id}">${kind === 'favs' ? '解除' : '戻す'}</button></div></div>`; }).join('') : '<p class="sub">まだない。</p>'}
      <button class="btn quiet" style="width:100%;margin-top:14px" data-igs="back">設定に戻る</button>`);
  }
  function mineSheet(focus) {
    const g = st();
    ctx.sheet(`<h2>自作メッセージ</h2><p class="sub">自分に向けた言葉。「あなたへ」に混ざって表示される（この端末だけに保存）。</p>
      ${g.mine.map((m) => `<div class="park-item"><div class="t"><input class="ign-edit" data-mine="${m.id}" value="${esc(m.text)}" maxlength="80" aria-label="メッセージを編集">
        <button class="linkbtn" data-igs="mine-del" data-id="${m.id}">消す</button></div></div>`).join('')}
      <div class="ign-addrow"><input id="ignMineNew" maxlength="80" placeholder="例：今日の自分を、昨日の自分が見たら驚く"><button class="btn small" data-igs="mine-add">足す</button></div>
      <button class="btn quiet" style="width:100%;margin-top:14px" data-igs="back">設定に戻る</button>`);
    if (focus) setTimeout(() => { const i = document.getElementById('ignMineNew'); i && i.focus(); }, 340);
  }

  // シート内の操作
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-igs]'); if (!b) return;
    const g = st(), s = g.set, k = b.dataset.igs, id = b.dataset.id;
    const again = () => { persist(true); ctx.reopenSettings(); refresh(false); };
    switch (k) {
      case 'enabled': s.enabled = !s.enabled; again(); break;
      case 'auto': s.auto = !s.auto; again(); break;
      case 'cat': s.cats[b.dataset.v] = !s.cats[b.dataset.v]; catOrder = []; again(); break;
      case 'sec': s.sec = +b.dataset.v; again(); break;
      case 'tone': s.tone = b.dataset.v; again(); break;
      case 'mine': mineSheet(true); break;
      case 'favs': case 'hids': listSheet(k); break;
      case 'back': ctx.reopenSettings(); break;
      case 'unfav': delete g.fav[id]; persist(true); listSheet('favs'); updateChrome(); break;
      case 'unhide': delete g.hid[id]; persist(true); listSheet('hids'); refresh(false); break;
      case 'fav': if (g.fav[id]) delete g.fav[id]; else g.fav[id] = Date.now(); persist(true); updateChrome(); detail(); break;
      case 'hide': g.hid[id] = Date.now(); persist(true); ctx.closeSheet(); ctx.toast('この言葉を表示しないようにした', () => { delete g.hid[id]; persist(true); updateChrome(); }); eventUntil = 0; advance(); break;
      case 'mine-add': {
        const i = document.getElementById('ignMineNew'); const t = i && i.value.trim(); if (!t) return;
        g.mine.push({ id: 'M' + Date.now().toString(36), text: t.slice(0, 80) }); persist(true); mineSheet(true); refresh(false); break;
      }
      case 'mine-del': g.mine = g.mine.filter((m) => m.id !== id); persist(true); mineSheet(false); refresh(false); break;
    }
  });
  document.addEventListener('change', (e) => {
    const i = e.target.closest('[data-mine]'); if (!i) return;
    const m = st().mine.find((x) => x.id === i.dataset.mine); if (!m) return;
    const t = i.value.trim(); if (t) { m.text = t.slice(0, 80); persist(true); } else i.value = m.text;
  });
  document.addEventListener('keydown', (e) => {
    if (e.target.id === 'ignMineNew' && e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); document.querySelector('[data-igs="mine-add"]').click(); }
  });

  // 設定変更・候補の増減を反映（0件なら隠す、1件なら固定）
  function refresh(first) {
    if (!el) return;
    if (!st().set.enabled) { el.classList.add('hidden'); stop(); return; }
    const pool = candidates();
    if (!pool.length) { show(null); return; }
    if (first || !cur || (!cur.event && !pool.some((q) => q.id === cur.id))) { const q = pick(); pushHist(q); show(q, { instant: true }); }
    else { el.classList.remove('hidden'); updateChrome(); }
    arm();
  }

  return {
    mount,
    event,
    eventLine,
    settingsHTML,
    refresh: () => refresh(false),
    setScreen(name) { setReason('screen', name !== 'today'); },
    setSheet(open) { setReason('sheet', open); },
  };
};
