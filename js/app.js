/* BUKKOWASU.（仮） v0.2 prototype — app */
(() => {
  // ================= utils =================
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = () => ymd(new Date());
  const parseD = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return ymd(d); };
  const jpDate = (s) => { const d = parseD(s); return `${d.getMonth() + 1}月${d.getDate()}日（${'日月火水木金土'[d.getDay()]}）`; };
  const md = (s) => { const d = parseD(s); return `${d.getMonth() + 1}/${d.getDate()}`; };
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const rnd = (a, b) => a + Math.random() * (b - a);
  const fmt = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };

  // ================= state =================
  const KEY = 'bukkowasu:v1';
  const DEF = { tasks: [], log: [], notes: [], days: {}, settings: { intensity: 'std', sound: true, vibe: true, shake: true }, lastGame: 'smash', imported: false, u: {} };
  let S = load();
  function load() {
    try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) return { ...structuredClone(DEF), ...s, settings: { ...DEF.settings, ...(s.settings || {}) } }; } catch (e) {}
    return structuredClone(DEF);
  }
  function saveLocal() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  function save() { saveLocal(); syncPushAll(); }

  // ================= 同期（claude.ai の db：PCとスマホで同じデータ） =================
  // 1件ずつのドキュメント（タスク / 日ごとの記録 / 設定）に分け、新しい方を採用する
  const Sync = { col: null, pushed: {}, busy: {}, pending: {}, ready: false };
  function syncItems() {
    const o = { meta: { days: S.days, notes: S.notes, settings: S.settings, lastGame: S.lastGame } };
    S.tasks.forEach((t) => { o['t-' + t.id] = t; });
    S.log.forEach((l) => { (o['log-' + l.date] ||= { entries: [] }).entries.push(l); });
    Object.keys(Sync.pushed).forEach((k) => { if (k.startsWith('log-') && !o[k]) o[k] = { entries: [] }; });
    return o;
  }
  function syncPushAll() {
    if (!Sync.ready) return;
    const items = syncItems(); let changed = false;
    for (const k in items) {
      const j = JSON.stringify(items[k]);
      if (Sync.pushed[k] === j) continue;
      Sync.pushed[k] = j; S.u[k] = Date.now(); changed = true; syncWrite(k);
    }
    if (changed) saveLocal();
  }
  function syncWrite(k) {
    if (Sync.busy[k]) { Sync.pending[k] = true; return; }
    Sync.busy[k] = true;
    Promise.resolve().then(() => Sync.col.doc(k).set({ k, u: S.u[k], j: Sync.pushed[k] }))
      .then(() => setSync('on'), () => setSync('off'))
      .finally(() => { Sync.busy[k] = false; if (Sync.pending[k]) { Sync.pending[k] = false; syncWrite(k); } });
  }
  function applyRemote(k, v) {
    if (k === 'meta') { S.days = v.days || {}; S.notes = v.notes || []; S.settings = { ...DEF.settings, ...(v.settings || {}) }; S.lastGame = v.lastGame || 'smash'; applySettings(); }
    else if (k.startsWith('t-')) { const t = task(k.slice(2)); if (t) { Object.keys(t).forEach((x) => delete t[x]); Object.assign(t, v); } else S.tasks.push(v); }
    else if (k.startsWith('log-')) { const d = k.slice(4); S.log = S.log.filter((l) => l.date !== d).concat(v.entries || []).sort((a, b) => a.at - b.at); }
  }
  function onRemote(snap) {
    let changed = false;
    (snap.docs || []).forEach((d) => {
      const r = d.data(); if (!r || typeof r.k !== 'string' || typeof r.j !== 'string') return;
      const lu = S.u[r.k] || 0;
      if (lu >= r.u) { if (lu === r.u) Sync.pushed[r.k] = r.j; return; }
      let v; try { v = JSON.parse(r.j); } catch (e) { return; }
      applyRemote(r.k, v); S.u[r.k] = r.u; Sync.pushed[r.k] = r.j; changed = true;
    });
    if (!Sync.ready && !(snap.metadata && snap.metadata.fromCache)) { Sync.ready = true; setSync('on'); syncPushAll(); }
    if (changed) { saveLocal(); softRefresh(); }
  }
  function softRefresh() {
    if (typeof curScreen === 'undefined') return;
    if (curScreen === 'today') { if (day().closed) showClosed(false); else if (!list.querySelector('.pressing,[data-dying],.dragging') && !(document.activeElement && document.activeElement.id === 'subInput')) render(); }
    else if (curScreen === 'closed' && !day().closed) show('today');
  }
  function setSync(st) {
    const el = document.getElementById('sync'); if (!el) return;
    el.textContent = { on: '・同期オン', wait: '・接続中…', off: '・この端末のみ' }[st] || '';
    el.title = st === 'on' ? 'PCとスマホで同じデータを使えます' : st === 'off' ? '同期できていません。データはこの端末に保存されています' : '';
  }
  (async () => {
    if (!window.claude || typeof window.claude.use !== 'function') return; // ローカルで開いたときは端末内だけ
    setSync('wait');
    const tm = setTimeout(() => { if (!Sync.ready) setSync('off'); }, 10000);
    try {
      const db = await window.claude.use('db'), user = await window.claude.use('user');
      if (!db || !user) { clearTimeout(tm); setSync('off'); return; }
      const id = await user.id();
      Sync.col = db.collection('data/users/' + id);
      Sync.col.onSnapshot((snap) => { clearTimeout(tm); onRemote(snap); }, () => setSync('off'));
    } catch (e) { clearTimeout(tm); setSync('off'); }
  })();
  function day() { const t = today(); return (S.days[t] ||= { round: 1, closed: false, nextId: null }); }
  // 並び順：ord（無ければ作成時刻）。サブタスクは parent に親の id を持つ（1段まで）
  const byOrd = (a, b) => (a.ord ?? a.createdAt) - (b.ord ?? b.createdAt);
  const openToday = () => S.tasks.filter((t) => !t.parent && t.date === today() && t.status === 'open').sort(byOrd);
  const roundTasks = () => S.tasks.filter((t) => !t.parent && t.date === today() && t.round === day().round && t.endKind !== 'release').sort(byOrd);
  const kids = (id) => S.tasks.filter((x) => x.parent === id).sort(byOrd);
  const openKids = (id) => kids(id).filter((x) => x.status === 'open');
  const todayLog = (kind) => S.log.filter((l) => l.date === today() && (!kind || l.kind === kind));
  const task = (id) => S.tasks.find((t) => t.id === id);

  // 前のプロトタイプ（今日の分）を一度だけ取り込む
  if (!S.imported) {
    const d = new Date();
    try {
      const old = JSON.parse(localStorage.getItem(`zettai-${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`));
      if (old && old.items) old.items.forEach((it) => S.tasks.push(newTask(it.text)));
    } catch (e) {}
    S.imported = true; save();
  }

  function applySettings() {
    Object.assign(FX.cfg, S.settings);
    FX.cfg.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  applySettings();

  const STAGES = ['ゴールを決める', '論点を出し切る', '話の筋を決める', '作る', '確認して出す'];
  const PEAK = 2; // ここを越えると「考える」→「作る」
  const STORIES = [
    { k: 'unaware', q: '問題に気づいていない', steps: ['現状', '問題', '影響', '解決策'] },
    { k: 'aware', q: '問題は理解している', steps: ['課題', '解決方針', '具体策'] },
    { k: 'choosing', q: 'やり方に迷っている', steps: ['判断基準', '選択肢の比較', '推奨案', '次の行動'] },
    { k: 'skeptic', q: '提案に懐疑的', steps: ['懸念', '検証・根拠', '妥当性', '提案'] },
    { k: 'agreed', q: '方針は合意済み', steps: ['合意した方針', '実行計画', '役割', '次の行動'] },
    { k: 'new', q: '新しい価値をまだ知らない', steps: ['理想の未来', '現状との差', '新しい価値', '実現方法'] },
    { k: 'structure', q: '全体の構造が見えていない', steps: ['全体像', '構成要素', '関係性', '示唆'] },
  ];
  const HITS = ['DONE.', '粉砕。', '完了。', '片付いた。', 'ナイス。', 'クリア。', '撃破。'];

  function newTask(text) {
    return { id: uid(), text, date: today(), type: 'normal', status: 'open', round: day().round, createdAt: Date.now(), r: +(rnd(-1, 1)).toFixed(2), work: 0, next: '', think: null };
  }

  // ================= TODAY =================
  const list = $('list');
  let fresh = new Set();
  let subOpenFor = null; // サブタスク入力欄を開いている親
  let IG = null; // IGNITION ENGINE（応援・名言）
  let afterReset = false;
  // 一覧で3分なにも触らなければ、ミニゲームをそっと勧める
  let nudge = false, idleT = 0;
  function armIdle() {
    clearTimeout(idleT);
    idleT = setTimeout(() => {
      if (curScreen === 'today' && !nudge && openToday().length && !day().closed && !document.querySelector('.dragging')) { nudge = true; render(); IG && IG.event('stuck'); }
    }, 3 * 60000);
  }
  ['pointerdown', 'keydown'].forEach((ev) => addEventListener(ev, armIdle, { passive: true }));
  armIdle();

  function render() {
    if (curScreen === 'today') document.body.dataset.mood = 'today';
    const d = day(), rt = roundTasks(), open = openToday();
    const openR = rt.filter((t) => t.status === 'open').length;
    $('date').textContent = jpDate(today()) + (d.round > 1 ? `　ROUND ${d.round}` : '');
    $('remain').innerHTML = `${openR}<small>/${rt.length}</small>`;
    $('kills').textContent = todayLog('done').length;
    // ゴールへの距離
    const next = nextTask();
    $('dots').innerHTML = rt.map((t) => `<i class="${t.status !== 'open' ? 'on' : next && t.id === next.id ? 'next' : ''}"></i>`).join('');
    // 世界：残りが減るほど霧が晴れる
    document.body.style.setProperty('--fog', rt.length ? (0.03 + 0.16 * (openR / rt.length)).toFixed(2) : 0.1);

    renderCarry();

    $('nextline').innerHTML = nudge && open.length
      ? `<span class="nudge">手が止まってる？<button class="linkbtn" data-act="reset-menu">30秒だけ壊す</button><button class="linkbtn x" data-act="nudge-x" aria-label="閉じる">×</button></span>`
      : open.length > 1 && next ? `<span>次はこれ →</span><button class="linkbtn" data-act="next-cycle">別のにする</button>` : '';
    if (!open.length) {
      list.innerHTML = rt.length ? '' : '<li class="empty">まだ何もない。殴り書きしよう。</li>';
    } else {
      list.innerHTML = open.map((t, i) => {
        const isNext = next && t.id === next.id;
        const kind = t.type === 'thinking'
          ? `<span class="kind ${t.think && t.think.phase === 'make' ? 'stage' : ''}">${t.think ? (t.think.phase === 'make' ? '作る' : '思考') + ' ' + Math.min(5, t.think.stage + 1) + '/5' : '思考'}</span>`
          : t.work > 60000 ? `<span class="kind">▶ ${Math.round(t.work / 60000)}分</span>` : '';
        const ks = kids(t.id), ok = ks.filter((k) => k.status === 'open');
        const ripe = ks.length > 0 && !ok.length;
        const subChip = ks.length ? `<span class="kind sub ${ripe ? 'ripe' : ''}">${ripe ? '本体を壊せ' : `サブ ${ks.length - ok.length}/${ks.length}`}</span>` : '';
        const adding = subOpenFor === t.id;
        const subs = ok.length || adding ? `<ul class="subs">${ok.map((k) => `<li class="card sub ${fresh.has(k.id) ? '' : 'nofx'}" data-id="${k.id}" tabindex="0" style="--r:${(k.r / 2).toFixed(2)}deg">
            <div class="row"><span class="grip" data-grip title="ドラッグで並び替え">⠿</span><span class="txt">${esc(k.text)}</span></div></li>`).join('')}
            ${adding ? `<li class="subadd"><input id="subInput" maxlength="80" enterkeyhint="done" autocomplete="off" placeholder="サブタスクを書く（Enterで追加）"></li>` : ''}</ul>` : '';
        return `<li class="group" data-gid="${t.id}"><div class="card ${fresh.has(t.id) ? '' : 'nofx'} ${isNext ? 'is-next breathe' : ''} ${ripe ? 'ripe' : ''}" data-id="${t.id}" tabindex="0" style="--r:${t.r}deg">
          ${isNext ? '<span class="tag">NEXT</span>' : ''}
          <div class="row"><span class="grip" data-grip title="ドラッグで並び替え">⠿</span><span class="num">${i + 1}</span><span class="txt">${esc(t.text)}</span>${kind}${subChip}<button class="subbtn" data-act="sub-open" data-id="${t.id}" title="サブタスクを追加" aria-label="サブタスクを追加">＋</button></div>
        </div>${subs}</li>`;
      }).join('');
      list.querySelectorAll('.card').forEach((li) => attachPress(li, task(li.dataset.id)));
      list.querySelectorAll('[data-grip]').forEach((h) => h.addEventListener('pointerdown', gripDown));
      const si = $('subInput');
      if (si) bindSubInput(si);
    }
    if (!open.some((t) => t.id === subOpenFor)) subOpenFor = null;
    fresh.clear();

    // ラウンド終了後
    const cleared = rt.length > 0 && openR === 0;
    const allDone = cleared && rt.every((t) => t.status === 'done');
    $('after').innerHTML = cleared ? `<div class="clear-panel">
        <h2 class="display">${allDone ? 'ALL CLEAR' : 'ROUND END'}</h2>
        <p>${allDone ? '決めたこと、全部やった。' : '全部に判断をつけた。それで十分。'}<br>続けるなら新しいラウンド、終えるなら今日を閉じる。</p>
        <div class="btns"><button class="btn" data-act="day-close">今日を閉じる</button><button class="btn ghost" data-act="focus-add">新しいラウンドを始める</button></div>
      </div>` : '';
    const n = open.length;
    $('addHint').textContent = n >= 6 ? '多めかも。今日のぶんは3〜5個がおすすめ（追加は自由）' : cleared ? '書くと新しいラウンドが始まる' : 'まず3〜5個。Enterで追加 / Shift+Enterで改行';
    $('roundLbl').textContent = '';
    document.dispatchEvent(new CustomEvent('bk:render', { detail: { open: open.length } }));
  }
  document.addEventListener('bk:ask-render', () => document.dispatchEvent(new CustomEvent('bk:render', { detail: { open: openToday().length } })));

  function nextTask() {
    const open = openToday(); if (!open.length) return null;
    return open.find((t) => t.id === day().nextId) || open[0];
  }

  function renderCarry() {
    const old = S.tasks.filter((t) => !t.parent && t.status === 'open' && t.date < today());
    $('carry').innerHTML = old.length ? `<div class="carry">前の日の残り ${old.length}件。今日もやるものだけ選んで入れる（自動では入れない）。
      <div class="row">${old.slice(0, 8).map((t) => `<button class="chip" data-act="carry" data-id="${t.id}">＋ ${esc(t.text)}</button>`).join('')}
      <button class="linkbtn" data-act="carry-drop">残りは手放す</button></div></div>` : '';
  }

  // ---------- input ----------
  const input = $('addInput');
  function autosize() { input.style.height = 'auto'; input.style.height = input.scrollHeight + 'px'; }
  input.addEventListener('input', autosize);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); addFromInput(); }
  });
  $('addForm').addEventListener('submit', (e) => { e.preventDefault(); addFromInput(); });
  function addFromInput() {
    const lines = input.value.split(/\n/).map((s) => s.replace(/^[\s・\-*●□☐✓\d.)、]+/, '').trim()).filter(Boolean);
    if (!lines.length) return;
    const d = day(), rt = roundTasks();
    if (rt.length && rt.every((t) => t.status !== 'open')) d.round++; // 新しいラウンド
    if (d.closed) d.closed = false;
    lines.forEach((l) => { const t = newTask(l.slice(0, 80)); S.tasks.push(t); fresh.add(t.id); });
    input.value = ''; autosize(); save(); render();
    FX.sound.add(); FX.haptic(8);
    IG && IG.event(lines.some((l) => /曲|作曲|音楽|デザイン|作品|創作|描く|絵|脚本|小説|動画/.test(l)) ? 'creative' : 'add');
  }

  // ---------- 直接操作：長押しで圧力→亀裂→破裂 / 横スワイプで切断 ----------
  const HOLD = 560;
  function attachPress(li, t) {
    let st = null;
    const resetVisual = () => {
      if (!st) return;
      cancelAnimationFrame(st.raf); if (st.stopCharge) st.stopCharge();
      li.classList.remove('pressing', 'charging');
      st.crack && st.crack.cv.remove(); st.meter && st.meter.remove();
    };
    const springBack = () => {
      resetVisual(); st = null;
      li.style.transition = 'transform .35s cubic-bezier(.2,1.6,.4,1), filter .2s'; li.style.transform = ''; li.style.filter = '';
      setTimeout(() => { li.style.transition = ''; }, 360);
    };
    li.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (li.dataset.dying || e.target.closest('[data-grip],button,input')) return;
      const r = li.getBoundingClientRect();
      st = { x: e.clientX, y: e.clientY, t0: performance.now(), mode: 'press', cx: e.clientX, cy: e.clientY };
      try { li.setPointerCapture(e.pointerId); } catch (err) {}
      li.classList.add('pressing');
      st.crack = makeCrack(li, e.clientX - r.left, e.clientY - r.top);
      st.meter = document.createElement('div'); st.meter.className = 'press-meter'; li.appendChild(st.meter);
      const loop = (now) => {
        if (!st || st.mode !== 'press') return;
        const el = now - st.t0, p = Math.max(0, (el - 150) / (HOLD - 150));
        if (el > 150 && !st.stopCharge) st.stopCharge = FX.sound.charge();
        if (p > 0) {
          drawCrack(st.crack, Math.min(1, p));
          st.meter.style.width = Math.min(100, p * 100) + '%';
          const j = p * 2.5;
          li.style.transform = `rotate(var(--r)) scale(${1 - 0.05 * p}) translate(${rnd(-j, j)}px,${rnd(-j, j)}px)`;
          if (p > 0.5 && !st.half) { st.half = true; FX.haptic(10); FX.sound.crack(); }
        }
        if (p >= 1) { const o = { x: st.cx, y: st.cy }; resetVisualKeepCrack(); st = null; destroyTask(t, li, o); return; }
        st.raf = requestAnimationFrame(loop);
      };
      const resetVisualKeepCrack = () => { cancelAnimationFrame(st.raf); if (st.stopCharge) st.stopCharge(); st.meter && st.meter.remove(); li.classList.remove('pressing'); };
      st.raf = requestAnimationFrame(loop);
    });
    li.addEventListener('pointermove', (e) => {
      if (!st) return;
      const dx = e.clientX - st.x, dy = e.clientY - st.y;
      st.cx = e.clientX; st.cy = e.clientY;
      if (st.mode === 'press') {
        if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) {
          cancelAnimationFrame(st.raf); if (st.stopCharge) { st.stopCharge(); st.stopCharge = null; }
          st.crack.cv.getContext('2d').clearRect(0, 0, 9999, 9999); st.meter.style.width = 0;
          st.mode = 'swipe';
        } else if (Math.abs(dy) > 14) { springBack(); return; }
      }
      if (st.mode === 'swipe') {
        const w = li.offsetWidth, k = Math.abs(dx) / (w * 0.4);
        li.style.transform = `translateX(${dx}px) rotate(${dx * 0.015}deg)`;
        // 切断線のガイド
        const c = st.crack, g = c.cv.getContext('2d');
        g.clearRect(0, 0, c.w, c.h); g.strokeStyle = k >= 1 ? '#ff5a1f' : 'rgba(20,20,20,.55)'; g.lineWidth = k >= 1 ? 3 : 1.5; g.setLineDash(k >= 1 ? [] : [6, 6]);
        g.beginPath(); g.moveTo(0, c.h * 0.55); g.lineTo(c.w * Math.min(1, k), c.h * 0.45); g.stroke();
        st.meter.style.width = Math.min(100, k * 100) + '%';
        if (k >= 1 && !st.armed) { st.armed = true; FX.haptic(12); FX.sound.tick(); li.style.filter = 'brightness(1.15)'; }
        if (k < 1 && st.armed) { st.armed = false; li.style.filter = ''; }
      }
    });
    li.addEventListener('pointerup', (e) => {
      if (!st) return;
      const el = performance.now() - st.t0;
      if (st.mode === 'swipe') {
        if (st.armed) { const dx = e.clientX - st.x; resetVisual(); st = null; destroyTask(t, li, { slash: Math.sign(dx) || 1, x: e.clientX, y: e.clientY }); }
        else springBack();
      } else if (el < 220) { springBack(); openEntry(t.id); } // タップ＝着手画面へ
      else springBack();
    });
    li.addEventListener('pointercancel', () => st && springBack());
    li.addEventListener('keydown', (e) => {
      if (e.target !== li) return;
      if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); moveBy(t, e.key === 'ArrowUp' ? -1 : 1); return; }
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openEntry(t.id); }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); destroyTask(t, li, {}); }
    });
  }

  // ---------- 並び替え：つまみ（⠿）をドラッグ ----------
  function reorder(ids, top) {
    const ts = ids.map(task).filter(Boolean);
    const vals = ts.map((x) => x.ord ?? x.createdAt).sort((a, b) => a - b);
    for (let i = 1; i < vals.length; i++) if (vals[i] <= vals[i - 1]) vals[i] = vals[i - 1] + 0.001;
    ts.forEach((x, i) => { x.ord = vals[i]; });
    if (top) day().nextId = null; // 一番上が NEXT になる
    save(); render();
  }
  function moveBy(t, d) {
    const sib = t.parent ? openKids(t.parent) : openToday();
    const i = sib.indexOf(t), j = i + d;
    if (i < 0 || j < 0 || j >= sib.length) return;
    [sib[i], sib[j]] = [sib[j], sib[i]];
    reorder(sib.map((x) => x.id), !t.parent); FX.sound.tick();
    const el = list.querySelector(`.card[data-id="${t.id}"]`); el && el.focus();
  }
  function gripDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const h = e.currentTarget, card = h.closest('.card');
    if (card.dataset.dying) return;
    const isSub = card.classList.contains('sub');
    const item = isSub ? card : card.closest('.group'), box = item.parentElement;
    const sel = isSub ? '.card.sub' : '.group';
    const sibs = () => [...box.children].filter((el) => el.matches(sel));
    const before = sibs().map((el) => el.dataset.gid || el.dataset.id).join();
    let startY = e.clientY, lastY = e.clientY, active = true;
    try { h.setPointerCapture(e.pointerId); } catch (err) {}
    item.classList.add('dragging'); document.body.classList.add('is-dragging');
    FX.haptic(8);
    const swap = (n, after) => {
      const oldTop = item.offsetTop, nTop = n.getBoundingClientRect().top;
      // 掴んでいる要素は動かさず、相手の方を移す（動かすとポインタの捕捉が外れる）
      if (after) box.insertBefore(n, item); else box.insertBefore(n, item.nextSibling);
      startY += item.offsetTop - oldTop;
      const d = nTop - n.getBoundingClientRect().top; // 押しのけられた方をなめらかに
      n.style.transition = 'none'; n.style.transform = `translateY(${d}px)`;
      requestAnimationFrame(() => { n.style.transition = 'transform .18s ease'; n.style.transform = ''; });
      FX.sound.tick(); FX.haptic(5);
    };
    const update = () => {
      const s = sibs(), i = s.indexOf(item), prev = s[i - 1], next = s[i + 1];
      const c = item.offsetTop + (lastY - startY) + item.offsetHeight / 2;
      if (prev && c < prev.offsetTop + prev.offsetHeight / 2) swap(prev, false);
      else if (next && c > next.offsetTop + next.offsetHeight / 2) swap(next, true);
      item.style.transform = `translateY(${lastY - startY}px)`;
    };
    const edge = () => { // 画面の端では自動でスクロール
      if (!active) return;
      const E = 70; let v = 0;
      if (lastY < E) v = -(E - lastY) / 4; else if (lastY > innerHeight - E) v = (lastY - (innerHeight - E)) / 4;
      if (v) { const y0 = scrollY; scrollBy(0, v); startY -= scrollY - y0; update(); }
      requestAnimationFrame(edge);
    };
    requestAnimationFrame(edge);
    const pid = e.pointerId;
    const move = (ev) => { if (ev.pointerId !== pid) return; ev.preventDefault(); lastY = ev.clientY; update(); };
    const end = (ev) => {
      if (ev && ev.pointerId !== pid) return;
      active = false;
      removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      item.classList.remove('dragging'); document.body.classList.remove('is-dragging');
      item.style.transform = '';
      const ids = sibs().map((el) => el.dataset.gid || el.dataset.id);
      if (ids.join() !== before) { reorder(ids, !isSub); FX.haptic(10); }
    };
    addEventListener('pointermove', move, { passive: false }); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  }

  // ---------- サブタスク ----------
  function openSubInput(id) { subOpenFor = id; render(); const si = $('subInput'); if (si) { si.focus(); si.scrollIntoView({ block: 'nearest' }); } }
  function bindSubInput(si) {
    si.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') { subOpenFor = null; render(); return; }
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const text = si.value.trim(), p = task(subOpenFor);
      if (!text || !p) { subOpenFor = null; render(); return; }
      const k = newTask(text.slice(0, 80)); k.parent = p.id; k.date = p.date; k.round = p.round;
      S.tasks.push(k); fresh.add(k.id); save();
      openSubInput(p.id); FX.sound.add(); FX.haptic(6);
    });
    si.addEventListener('blur', () => setTimeout(() => {
      if (document.activeElement && document.activeElement.id === 'subInput') return;
      const cur = $('subInput');
      if (subOpenFor && (!cur || !cur.value.trim())) { subOpenFor = null; render(); }
    }, 200));
  }
  const groupSubs = (li) => (li.classList.contains('sub') ? [] : [...(li.closest('.group')?.querySelectorAll('.card.sub') || [])]);

  function destroySub(t, li, o) {
    if (!li || li.dataset.dying) return; li.dataset.dying = '1';
    const r = li.getBoundingClientRect();
    o.x ??= r.left + r.width / 2; o.y ??= r.top + r.height / 2;
    li.style.transition = 'transform .08s ease-in'; li.style.transform = 'scale(.92)';
    let left = 0;
    setTimeout(() => {
      FX.shatter(li, { x: o.x, y: o.y, power: 0.3, slash: o.slash });
      li.classList.add('gone'); FX.flash(0.12);
      if (o.slash) FX.sound.slash();
      FX.sound.boom(0.3, 1); FX.haptic([12, 16]);
      endTask(t, 'done'); popCounters();
      left = openKids(t.parent).length;
      FX.banner(left ? `<small>SUB</small>あと${left}` : '<small>SUB CLEAR</small>本体を壊せ', 'hit');
    }, 120);
    setTimeout(() => collapse(li, render), 520);
  }

  function makeCrack(li, px, py) {
    const cv = document.createElement('canvas'); cv.className = 'crack';
    const w = li.offsetWidth, h = li.offsetHeight, dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = w * dpr; cv.height = h * dpr; li.appendChild(cv);
    const g = cv.getContext('2d'); g.scale(dpr, dpr);
    const rays = [];
    const nR = 5 + ((Math.random() * 3) | 0);
    for (let i = 0; i < nR; i++) {
      let a = (i / nR) * Math.PI * 2 + rnd(-0.3, 0.3), x = px, y = py; const pts = [[x, y]], L = Math.hypot(w, h) * rnd(0.35, 0.7);
      const segs = 6; for (let s = 0; s < segs; s++) { a += rnd(-0.5, 0.5); x += Math.cos(a) * (L / segs); y += Math.sin(a) * (L / segs) * 0.6; pts.push([x, y]); }
      rays.push(pts);
      if (Math.random() < 0.6) { const b = pts[2 + ((Math.random() * 3) | 0)]; const ba = a + rnd(-1.2, 1.2); rays.push([b, [b[0] + Math.cos(ba) * L * 0.25, b[1] + Math.sin(ba) * L * 0.15]]); }
    }
    return { cv, g, rays, w, h };
  }
  function drawCrack(c, p) {
    const g = c.g; g.clearRect(0, 0, c.w, c.h);
    g.lineCap = 'round'; g.lineJoin = 'round';
    c.rays.forEach((pts) => {
      const n = pts.length - 1, upto = p * n;
      g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i <= n; i++) {
        if (i - 1 > upto) break;
        const k = Math.min(1, upto - (i - 1));
        g.lineTo(pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k);
      }
      g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 3; g.stroke();
      g.strokeStyle = 'rgba(20,18,16,.9)'; g.lineWidth = 1.4; g.stroke();
    });
  }

  // ---------- 3つの終わり方 ----------
  // 押し込み 0-80ms → 溜め 80-140ms → 衝撃 140-250ms → 残響 250-600ms → 600ms以降 解放
  function destroyTask(t, li, o = {}) {
    if (t.parent) return destroySub(t, li, o);
    if (!li || li.dataset.dying) return; li.dataset.dying = '1';
    const rt = roundTasks();
    const total = rt.length, doneIdx = rt.filter((x) => x.status !== 'open').length;
    const willAll = rt.filter((x) => x.status === 'open').length === 1 && rt.every((x) => x.status === 'done' || x.id === t.id) && t.status === 'open';
    const power = total ? Math.min(1, (doneIdx + 1) / total) : 0.5;
    const r = li.getBoundingClientRect();
    o.x ??= r.left + r.width / 2; o.y ??= r.top + r.height / 2;
    li.classList.remove('breathe');
    li.style.transition = 'transform .08s ease-in'; li.style.transform = 'rotate(var(--r)) scale(.92)';
    setTimeout(() => { li.classList.add('charging'); li.style.transition = 'transform .06s'; li.style.transform = 'rotate(var(--r)) scale(1.03)'; }, 80);
    setTimeout(() => {
      if (willAll) FX.slowmo(750, 0.2);
      FX.shatter(li, { x: o.x, y: o.y, power: willAll ? 1 : power, slash: o.slash });
      li.classList.add('gone');
      groupSubs(li).forEach((s, i) => setTimeout(() => { FX.shatter(s, { power: 0.3 }); s.classList.add('gone'); }, 70 * (i + 1)));
      FX.flash(willAll ? 0.85 : 0.22 + power * 0.3);
      FX.shake($('today'), willAll || power > 0.6 ? 2 : 1);
      if (o.slash) FX.sound.slash();
      FX.sound.boom(willAll ? 1 : power, doneIdx);
      FX.haptic(willAll ? [30, 40, 90] : [18, 24, 30]);
      endTask(t, 'done');
      popCounters();
      if (!willAll) FX.banner(pick(HITS), 'hit');
    }, 140);
    setTimeout(() => collapse(li, () => {
      render(); if (willAll) allClear();
      // 節目の言葉：ALL CLEAR / 残り一つ / 半分 / 最初の一つ
      const r2 = roundTasks(), dn = r2.filter((x) => x.status === 'done').length, op = r2.filter((x) => x.status === 'open').length;
      const ev = willAll ? 'allclear' : op === 1 && r2.length > 1 ? 'last' : r2.length >= 4 && dn === Math.ceil(r2.length / 2) ? 'half' : dn === 1 ? 'first' : null;
      if (ev && IG) IG.event(ev);
    }), 600);
  }
  function dissolveTask(t, li) {
    if (!li || li.dataset.dying) return; li.dataset.dying = '1';
    FX.dissolve(li); FX.sound.dissolve(); li.classList.add('dissolving'); groupSubs(li).forEach((s) => s.classList.add('dissolving'));
    endTask(t, 'drop'); FX.banner('手放した。', 'soft');
    setTimeout(() => collapse(li, render), 1100);
  }
  function releaseTask(t, li, date) {
    if (!li || li.dataset.dying) return; li.dataset.dying = '1';
    FX.sound.release(); li.classList.add('releasing'); groupSubs(li).forEach((s) => s.classList.add('releasing'));
    endTask(t, 'release', { to: date }); FX.banner(`→ ${md(date)} に回した`, 'soft');
    setTimeout(() => collapse(li, render), 700);
  }
  function collapse(li, cb) {
    li.style.maxHeight = li.offsetHeight + 'px';
    requestAnimationFrame(() => { li.classList.add('collapse'); setTimeout(cb, 330); });
  }
  function popCounters() {
    const k = $('kills'); k.textContent = todayLog('done').length; k.classList.remove('pop'); void k.offsetWidth; k.classList.add('pop');
    const rt = roundTasks(); $('remain').innerHTML = `${rt.filter((t) => t.status === 'open').length}<small>/${rt.length}</small>`;
  }

  function endTask(t, kind, extra = {}) {
    const snap = JSON.stringify(t);
    const ks = t.parent ? [] : openKids(t.id), kSnaps = ks.map((k) => JSON.stringify(k));
    const entry = { id: uid(), at: Date.now(), date: today(), kind, taskId: t.id, text: t.text, ...extra };
    if (kind === 'done') { t.status = 'done'; t.endKind = 'done'; }
    if (kind === 'drop') { t.status = 'dropped'; t.endKind = 'drop'; }
    if (kind === 'release') { t.date = extra.to; t.round = 1; t.releasedFrom = today(); t.endKind = null; }
    t.endedAt = Date.now();
    ks.forEach((k) => {
      if (kind === 'done') { k.status = 'done'; k.endKind = 'done'; }
      if (kind === 'drop') { k.status = 'dropped'; k.endKind = 'drop'; }
      if (kind === 'release') { k.date = extra.to; k.round = 1; }
      k.endedAt = Date.now();
    });
    S.log.push(entry);
    if (day().nextId === t.id) day().nextId = null;
    nudge = false;
    save();
    const label = { done: '壊した', drop: '手放した', release: `${md(extra.to || today())}に回した` }[kind];
    toast(`「${t.text.slice(0, 14)}${t.text.length > 14 ? '…' : ''}」を${label}`, () => {
      const orig = JSON.parse(snap); Object.keys(t).forEach((k) => delete t[k]); Object.assign(t, orig);
      ks.forEach((k, i) => { const o = JSON.parse(kSnaps[i]); Object.keys(k).forEach((x) => delete k[x]); Object.assign(k, o); });
      S.log = S.log.filter((l) => l.id !== entry.id); save(); render();
    });
  }

  function allClear() {
    FX.banner('ALL<br>CLEAR', 'mega'); FX.sound.fanfare(); FX.confettiRain(220);
    let n = 0;
    const iv = setInterval(() => {
      FX.firework(rnd(innerWidth * 0.15, innerWidth * 0.85), rnd(innerHeight * 0.12, innerHeight * 0.5));
      FX.sound.pop(); FX.flash(0.1);
      if (++n >= 8) clearInterval(iv);
    }, 280);
  }

  // ================= 画面遷移 =================
  let curScreen = 'today';
  const SCREENS = ['entry', 'define', 'doing', 'game', 'restart', 'rest', 'closed'];
  function show(name) {
    curScreen = name;
    if (IG) IG.setScreen(name);
    if (name === 'today' && afterReset) { afterReset = false; setTimeout(() => IG && IG.event('reset'), 80); }
    SCREENS.forEach((s) => $(s).classList.toggle('hidden', s !== name));
    $('dock').classList.toggle('hidden', name !== 'doing');
    $('foot').classList.toggle('hidden', name !== 'today');
    if (name !== 'today') { const el = $(name); el.classList.remove('screen-enter'); void el.offsetWidth; el.classList.add('screen-enter'); el.scrollTop = 0; }
    if (name === 'today') render();
  }

  // ================= STAGE ENTRY（着手の瞬間） =================
  const streaks = $('streaks');
  streaks.innerHTML = Array.from({ length: 28 }, (_, i) => `<i style="--a:${(i / 28) * 360 + rnd(-5, 5)}deg;top:${50 + rnd(-2, 2)}%"></i>`).join('');
  let entryId = null;
  function openEntry(id) {
    const t = task(id); if (!t) return; entryId = id;
    const th = t.think;
    const main = t.type === 'thinking' && th
      ? `<button class="btn" data-act="go">再開する</button>
         ${t.next ? `<div style="color:var(--muted);font-size:13px">次の一手：${esc(t.next)}</div>` : ''}
         <button class="btn ghost" data-act="go5">まず5分だけ</button>`
      : `<button class="btn" data-act="go">はじめる</button>
         <button class="btn ghost" data-act="go5">まず5分だけ</button>
         <button class="btn ghost" data-act="go-think">重い仕事として始める<br><small style="font-weight:400;color:var(--muted)">目的と完成条件を先に決める</small></button>`;
    $('entryInner').innerHTML = `
      <div class="label">${t.type === 'thinking' ? 'THINKING STAGE' : 'STAGE'}${th ? ` ${Math.min(5, th.stage + 1)}/5` : ''}</div>
      ${t.parent && task(t.parent) ? `<div class="parentof">「${esc(task(t.parent).text)}」のサブタスク</div>` : ''}
      <h2 class="display">${esc(t.text)}</h2>
      ${IG && IG.eventLine('start') ? `<div class="ign-line">${esc(IG.eventLine('start'))}</div>` : ''}
      <div class="main">${main}</div>
      <div class="ends">
        <button class="btn quiet small" data-act="end-done">終わった → 壊す</button>
        <button class="btn quiet small" data-act="end-drop">やめる</button>
        <button class="btn quiet small" data-act="end-release">延期する</button>
        ${t.parent ? '' : '<button class="btn quiet small" data-act="sub-from-entry">サブタスクに分ける</button>'}
      </div>
      <p style="color:#4b4b52;font-size:12px;margin-top:22px">一覧でカードを長押し / 横スワイプでも壊せる</p>`;
    streaks.classList.remove('go');
    show('entry');
  }
  function launch(t, five) {
    FX.sound.whoosh(); FX.haptic([10, 30, 20]);
    streaks.classList.remove('go'); void streaks.offsetWidth; streaks.classList.add('go');
    FX.banner(five ? '<small>まず5分</small>START' : '<small>STAGE START</small>GO', 'stage');
    setTimeout(() => openDoing(t, five), 420);
  }

  // ================= DEFINE（ゴールロック） =================
  function openDefine(t) {
    document.body.dataset.mood = 'think';
    const th = t.think || {};
    const conds = th.conds || ['', '', ''];
    const lastNote = S.notes[S.notes.length - 1];
    $('defineInner').innerHTML = `
      <div class="bar"><button class="back" data-act="define-back">← 戻る</button><span class="phase" style="margin:0">STAGE 1/5 · ゴールを決める</span><span></span></div>
      <h1 class="doing-title display">${esc(t.text)}</h1>
      ${lastNote ? `<div class="goal" style="cursor:default"><div class="k">前回の発見</div><div class="v">${esc(lastNote.text)}</div></div>` : ''}
      <div class="field"><label>目的：この仕事で、相手に何を判断・行動してほしい？<em>必須</em></label><input id="dfGoal" value="${esc(th.goal)}" placeholder="例：サイト改善の優先順位に合意してもらう"></div>
      <div class="two">
        <div class="field"><label>相手の今の認識（任意）</label><input id="dfBefore" value="${esc(th.before)}" placeholder="例：課題は分かるが何からやるか迷っている"></div>
        <div class="field"><label>終わった後の認識（任意）</label><input id="dfAfter" value="${esc(th.after)}" placeholder="例：まずこの3つからやると決められる"></div>
      </div>
      <div class="field"><label>今日の完成条件（3つまで）<em>1つ以上</em></label><div class="multi">
        ${[0, 1, 2].map((i) => `<input class="dfCond" value="${esc(conds[i] || '')}" placeholder="${['例：課題を特定している', '例：優先順位と根拠を示せる', '例：次の行動を提示できる'][i]}">`).join('')}
      </div></div>
      <div class="field"><label>今回やらないこと（任意）</label><input id="dfNogo" value="${esc(th.nogo)}" placeholder="例：全施策の詳細設計"></div>
      <div class="field"><label>使う時間の目安（任意）</label><div style="display:flex;gap:6px;flex-wrap:wrap" id="dfApp">
        ${['30分', '1時間', '2時間', '半日', '決めない'].map((a) => `<button type="button" class="chip ${(th.appetite || '決めない') === a ? 'on' : ''}" data-act="df-app" data-v="${a}">${a}</button>`).join('')}
      </div></div>
      <p class="note" style="color:var(--muted);font-size:12px;margin:6px 0 18px;line-height:1.7">時間の目安は、品質を下げる理由にはしない。新しい事実で前提が変わったら、理由を残してゴールを変えていい。</p>
      <button class="btn" style="width:100%;padding:16px" data-act="define-go">ゴールを決めて、突入</button>`;
    show('define');
    document.body.dataset.mood = 'think';
    setTimeout(() => $('dfGoal').focus(), 300);
  }

  // ================= NOW DOING =================
  let run = null; // { id, seg: 開始時刻|null, five: 終了時刻|null }
  let timerIv = 0;
  function openDoing(t, five) {
    if (!t.startedAt) t.startedAt = Date.now();
    run = { id: t.id, seg: Date.now(), five: five ? Date.now() + 5 * 60000 : null, prevStage: t.think ? t.think.stage : 0 };
    save(); show('doing'); renderDoing(); startTimer();
  }
  function curTask() { return run && task(run.id); }
  function pauseRun() { const t = curTask(); if (run && run.seg && t) { t.work += Date.now() - run.seg; run.seg = null; save(); } }
  function resumeRun() { if (run && !run.seg) run.seg = Date.now(); }
  function startTimer() { clearInterval(timerIv); timerIv = setInterval(tickTimer, 500); tickTimer(); }
  function tickTimer() {
    const t = curTask(), el = $('timer'); if (!t || !el) return;
    if (run.five) {
      const left = run.five - Date.now();
      if (left <= 0) { run.five = null; fiveDone(); }
      else { el.className = 'timer countdown'; el.innerHTML = `${fmt(left)}<small>まず5分</small>`; return; }
    }
    const ms = t.work + (run.seg ? Date.now() - run.seg : 0);
    el.className = 'timer';
    el.innerHTML = `${fmt(ms)}${t.think && t.think.appetite && t.think.appetite !== '決めない' ? `<small>目安 ${t.think.appetite}</small>` : ''}`;
  }
  function fiveDone() {
    FX.sound.stage(); FX.softGlow(innerWidth / 2, innerHeight / 3); FX.haptic([20, 40, 20]);
    FX.banner('<small>5 MIN</small>着手できた', 'stage');
    sheet(`<h2>5分、着手できた。</h2><p class="sub">これは「始められた」という達成。タスクの完了とは別。<br>続けても、ここで区切ってもいい。</p>
      <div class="opt-list">
        <button class="opt" data-act="sheet-close"><span class="ic">▶</span><div>このまま続ける</div></button>
        <button class="opt" data-act="doing-back"><span class="ic">⏸</span><div>ここで区切る<small>一覧に戻る。次の一手は残る</small></div></button>
      </div>`);
  }

  function hillSVG(stage) {
    const f = (x) => 62 - 52 * Math.exp(-Math.pow((x - 150) / 64, 2));
    let d = ''; for (let x = 0; x <= 300; x += 6) d += (x ? 'L' : 'M') + x + ',' + f(x).toFixed(1);
    let dl = ''; for (let x = 150; x <= 300; x += 6) dl += (x === 150 ? 'M' : 'L') + x + ',' + f(x).toFixed(1);
    const X = [22, 86, 150, 214, 278], x = X[Math.min(4, stage)];
    return { svg: `<svg viewBox="0 -8 300 84" aria-label="考える段階と作る段階">
      <path d="${d}" fill="none" stroke="#2c2c34" stroke-width="2"/>
      <path d="${dl}" fill="none" stroke="${stage > PEAK ? 'var(--accent)' : 'transparent'}" stroke-width="2.5"/>
      <line x1="150" y1="2" x2="150" y2="70" stroke="#2c2c34" stroke-dasharray="3 4"/>
      <text x="62" y="76" fill="#6b6b73" font-size="9" text-anchor="middle" letter-spacing="2">考える（不確実）</text>
      <text x="238" y="76" fill="#6b6b73" font-size="9" text-anchor="middle" letter-spacing="2">作る（決まった）</text>
      <g id="hillDot" style="transition:transform .9s cubic-bezier(.3,1.4,.5,1)" data-x="${x}" data-y="${f(x)}">
        <circle r="10" fill="var(--accent)" opacity=".18"/><circle r="5" fill="var(--accent)"/></g>
    </svg>`, pos: (s) => { const xx = X[Math.min(4, s)]; return [xx, f(xx)]; } };
  }

  function renderDoing(anim) {
    const t = curTask(); if (!t) return;
    const th = t.think;
    const thinking = t.type === 'thinking' && th;
    document.body.dataset.mood = thinking ? (th.phase === 'make' ? 'make' : 'think') : 'make';
    let html = `<div class="bar"><button class="back" data-act="doing-back">← 一覧へ</button><div class="timer" id="timer"></div><button class="reset-btn" data-act="reset" title="気分を切り替えるミニゲーム">RESET</button></div>`;
    html += `<div class="phase">${thinking ? (th.phase === 'make' ? 'MAKING — 作る段階' : 'THINKING — 考える段階') : 'NOW DOING'}</div>`;
    html += `<h1 class="doing-title display">${esc(t.text)}</h1>`;
    if (thinking) {
      html += `<div class="goal" data-act="goal-toggle"><div class="k"><span>目的に戻る</span><span>▾</span></div><div class="v">${esc(th.goal)}</div>
        <div class="detail">
          ${th.before || th.after ? `<div><b>相手</b>${esc(th.before || '—')} → ${esc(th.after || '—')}</div>` : ''}
          <div><b>完成条件</b>${th.conds.map(esc).join(' / ')}</div>
          ${th.nogo ? `<div><b>やらない</b>${esc(th.nogo)}</div>` : ''}
          ${th.appetite && th.appetite !== '決めない' ? `<div><b>目安</b>${esc(th.appetite)}</div>` : ''}
          <div style="margin-top:6px"><button class="linkbtn" data-act="goal-edit">ゴールを変える（理由を残す）</button></div>
        </div></div>`;
      const h = hillSVG(th.stage);
      html += `<div class="hill">${h.svg}</div>`;
      html += `<div class="stages">${STAGES.map((s, i) => `<div class="${i < th.stage ? 'done' : i === th.stage ? 'cur' : ''}">${s}</div>`).join('')}</div>`;
      html += stagePanel(t);
    }
    html += `<div class="next-move"><span class="k">次の一手</span><input id="nextInput" value="${esc(t.next)}" placeholder="${thinking ? nextPh(th.stage) : '例：最初の1行を書く'}" maxlength="80"></div>`;
    if (!thinking) {
      html += `<div class="panel"><h3>GO</h3><div class="q">やることは一つ。終わったら「完成した」で壊しに行く。</div>
        <div class="note">思っていたより重い仕事だったら → <button class="linkbtn" data-act="go-think">ゴールを決めて思考タスクにする</button></div></div>`;
    }
    $('doingInner').innerHTML = html;

    // dock
    $('dockInner').innerHTML = `${thinking ? `<form class="park-input" id="parkForm"><input id="parkInput" placeholder="浮かんだ論点を書いて退避（分類はあとで）" maxlength="120"><button type="button" data-act="park-open">今は考えない <b id="parkN">${th.parks.length}</b></button></form>` : ''}
      <div class="acts"><button class="btn ghost" data-act="stuck">詰まった</button><button class="btn" data-act="finish">完成した</button></div>`;
    if (thinking) $('parkForm').addEventListener('submit', (e) => { e.preventDefault(); parkAdd(); });
    const ni = $('nextInput'); ni.addEventListener('input', () => { t.next = ni.value; save(); });

    if (thinking) {
      const dot = $('hillDot'), h = hillSVG(th.stage);
      const [fx, fy] = h.pos(anim != null ? anim : th.stage), [tx, ty] = h.pos(th.stage);
      dot.style.transform = `translate(${fx}px,${fy}px)`;
      if (anim != null) requestAnimationFrame(() => requestAnimationFrame(() => { dot.style.transform = `translate(${tx}px,${ty}px)`; }));
      if (th.stage === 2) bindStory(t);
      const lk = $('linkInput');
      if (lk) lk.addEventListener('input', () => { const v = lk.value.trim(); t.think.link = v; save(); $('linkOpen').href = /^https:\/\//.test(v) ? v : '#'; });
    }
    tickTimer();
  }
  const nextPh = (s) => ['例：目的を一文で書く', '例：気になっている論点を全部書き出す', '例：相手の今の状態を選ぶ', '例：見出しを3つ書く', '例：完成条件を一つずつ確かめる'][s] || '';

  function stagePanel(t) {
    const th = t.think, s = th.stage;
    const head = (q) => `<h3>STAGE ${s + 1}/5 · ${STAGES[s]}</h3><div class="q">${q}</div>`;
    if (s === 1) {
      const recent = th.parks.slice(-5).reverse();
      return `<div class="panel">${head('浮かんだ論点を下の欄に殴り書きして、頭の外へ出す。分類はあとで。')}
        ${recent.length ? `<div style="display:flex;flex-direction:column;gap:4px;font-size:14px;color:#c9c6bf">${recent.map((p) => `<div>・${esc(p.text)}</div>`).join('')}</div>` : '<div class="note">まだ0件。思いついた順でいい。</div>'}
        <div class="act"><button class="btn" data-act="stage-clear">出し切った → 次へ</button>${th.parks.length ? `<button class="btn quiet small" data-act="park-open">仕分ける（任意）</button>` : ''}</div></div>`;
    }
    if (s === 2) {
      const st = th.story;
      return `<div class="panel">${head('話の筋を決める。相手は今どんな状態？')}
        <div class="patterns">${STORIES.map((p) => `<button data-act="story-pick" data-k="${p.k}" class="${st && st.k === p.k ? 'on' : ''}">${p.q}<small>${p.steps.join(' → ')}</small></button>`).join('')}</div>
        ${st ? `<div class="story-steps" id="storySteps">${st.steps.map((x, i) => `<div class="st"><span>${i + 1}</span><input data-i="${i}" value="${esc(x.text)}" placeholder="${esc(x.label)}：一言で"></div>`).join('')}</div>` : ''}
        <div class="note">候補を並べ続けない。今の最善を一つ選んで、作りながら直す。</div>
        <div class="act"><button class="btn" data-act="story-lock" ${st ? '' : 'disabled'}>この筋で決める</button></div></div>`;
    }
    if (s === 3) {
      const st = th.story;
      return `<div class="panel">${head('決めた筋で、作る。')}
        ${st ? `<div class="story-steps locked">${st.steps.map((x, i) => `<div class="st"><span>${i + 1}</span><input value="${esc(x.text ? x.label + '：' + x.text : x.label)}" readonly tabindex="-1"></div>`).join('')}</div>` : ''}
        <div class="field" style="margin-top:14px" data-act="link-open"><label>成果物のリンク（任意：Google Docs / Figma など）</label>
          <div style="display:flex;gap:6px"><input id="linkInput" value="${esc(th.link)}" placeholder="https://"><a class="btn quiet small" id="linkOpen" target="_blank" rel="noopener" href="${/^https:\/\//.test(th.link || '') ? esc(th.link) : '#'}" style="text-decoration:none">開く</a>${st ? '<button class="btn quiet small" data-act="story-copy">構成をコピー</button>' : ''}</div></div>
        <div class="act"><button class="btn" data-act="stage-clear">作り終えた → 確認へ</button><button class="linkbtn" data-act="back-think">考える段階に戻る</button></div></div>`;
    }
    if (s >= 4) {
      return `<div class="panel">${head('もう終えていい？')}
        <div class="note" style="margin-top:0">完成条件を確かめて、満たしていたら壊しに行く。</div>
        <div class="act"><button class="btn" data-act="finish">完成判定をする</button></div></div>`;
    }
    return '';
  }

  function bindStory(t) {
    const box = $('storySteps'); if (!box) return;
    box.querySelectorAll('input').forEach((inp) => inp.addEventListener('input', () => { t.think.story.steps[+inp.dataset.i].text = inp.value; save(); }));
  }

  function clearStage(t) {
    const th = t.think, from = th.stage;
    th.stage = Math.min(4, from + 1);
    S.log.push({ id: uid(), at: Date.now(), date: today(), kind: 'stage', taskId: t.id, text: t.text, stage: from });
    if (from === PEAK) { th.phase = 'make'; if (th.story) th.story.locked = true; }
    save(); renderDoing(from);
    if (from === PEAK) phaseBreak(); else stageFx(from);
  }
  function stageFx(from) {
    FX.sound.stage(); FX.haptic(15);
    FX.banner(`<small>STAGE ${from + 1}/5 CLEAR</small>${STAGES[from]}`, 'stage');
    const dot = $('hillDot'); const r = dot ? dot.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight / 3, width: 0, height: 0 };
    setTimeout(() => FX.softGlow(r.left + r.width / 2, r.top + r.height / 2), 500);
  }
  function phaseBreak() {
    S.log.push({ id: uid(), at: Date.now(), date: today(), kind: 'phase', taskId: run.id, text: curTask().text });
    save();
    FX.sound.phase(); FX.flash(0.3, '#3ee6b5'); FX.haptic([20, 40, 60]);
    FX.banner('<small>PHASE BREAK</small>筋が決まった', 'stage');
    setTimeout(() => {
      const dot = $('hillDot'); const r = dot ? dot.getBoundingClientRect() : { left: innerWidth / 2, top: 200, width: 0, height: 0 };
      FX.sparks(r.left + r.width / 2, r.top, 90, { colors: ['#3ee6b5', '#b5ffe9', '#ffffff'], speed: 14, confetti: 0.5 });
      FX.ring(r.left + r.width / 2, r.top, { c: '#3ee6b5', max: 220 });
    }, 700);
  }

  // ---------- PARKING（今は考えない） ----------
  function parkAdd() {
    const t = curTask(), inp = $('parkInput'), v = inp.value.trim(); if (!v || !t) return;
    t.think.parks.push({ id: uid(), text: v, cls: null, lvl: null, at: Date.now() });
    S.log.push({ id: uid(), at: Date.now(), date: today(), kind: 'park', taskId: t.id, text: v });
    save();
    // 頭の外へ飛んでいく
    const r = inp.getBoundingClientRect(), to = $('parkN').getBoundingClientRect();
    const ghost = document.createElement('div');
    ghost.textContent = v;
    Object.assign(ghost.style, { position: 'fixed', left: r.left + 16 + 'px', top: r.top + 10 + 'px', zIndex: 90, color: 'var(--ink)', fontSize: '14px', whiteSpace: 'nowrap', pointerEvents: 'none', transition: 'transform .6s cubic-bezier(.5,0,.3,1), opacity .6s', maxWidth: '60vw', overflow: 'hidden', textOverflow: 'ellipsis' });
    document.body.appendChild(ghost);
    requestAnimationFrame(() => { ghost.style.transform = `translate(${to.left - r.left - 16}px, ${to.top - r.top - 10}px) scale(.3)`; ghost.style.opacity = 0; });
    setTimeout(() => { ghost.remove(); const n = $('parkN'); if (n) { n.textContent = t.think.parks.length; n.classList.remove('pop'); void n.offsetWidth; n.classList.add('pop'); } FX.softGlow(to.left + to.width / 2, to.top + to.height / 2); }, 600);
    inp.value = ''; FX.sound.park(); FX.haptic(6);
    if (t.think.stage === 1) setTimeout(() => renderStagePanelOnly(t), 620);
  }
  function renderStagePanelOnly(t) {
    if (curScreen !== 'doing') return;
    const p = $('doingInner').querySelector('.panel'); if (!p) return;
    const tmp = document.createElement('div'); tmp.innerHTML = stagePanel(t); p.replaceWith(tmp.firstElementChild);
  }
  function parkingSheet() {
    const t = curTask(); if (!t) return;
    const ps = t.think.parks;
    const C = { main: '本編', appendix: '補足', stock: 'ストック' }, L = { s: '概要で十分', b: '根拠まで', d: '詳細まで' };
    sheet(`<h2>今は考えない（${ps.length}）</h2>
      <p class="sub">基準は一つ：<b>これ以上詳しく考えると、今回の結論が変わる？</b><br>変わらないなら補足かストックへ。補足は清書しなくていい。聞かれたら出せれば十分。</p>
      ${ps.length ? ps.map((p) => `<div class="park-item"><div class="t"><span>${esc(p.text)}</span><button class="linkbtn" data-act="park-del" data-id="${p.id}">消す</button></div>
        <div class="opts">${Object.entries(C).map(([k, v]) => `<button class="chip ${p.cls === k ? 'on' : ''}" data-act="park-cls" data-id="${p.id}" data-v="${k}">${v}</button>`).join('')}
        <span class="sep"></span>${Object.entries(L).map(([k, v]) => `<button class="chip ${p.lvl === k ? 'on' : ''}" data-act="park-lvl" data-id="${p.id}" data-v="${k}">${v}</button>`).join('')}</div></div>`).join('')
        : '<p class="sub">まだ何もない。浮かんだら下の欄に書いて退避。</p>'}
      <div style="margin-top:18px"><button class="btn quiet" style="width:100%" data-act="sheet-close">作業に戻る</button></div>`);
  }

  // ---------- STUCK（詰まった） ----------
  function stuckSheet() {
    const t = curTask(); if (!t) return;
    const thinking = t.type === 'thinking' && t.think;
    const opts = thinking ? [
      ['🌀', '考えることが増えた', '論点を外に出して、どこまで考えるか決める', 'st-many'],
      ['🧭', '何のためか分からなくなった', '目的と完成条件に戻る', 'st-goal'],
      ['🪢', '話の筋が決まらない', '相手の状態から一つに決める', 'st-story'],
      ['🛡', '反論が不安', '必要な検証か、不安かを切り分ける', 'st-defense'],
      ['🏁', 'もう終えていい？', '完成条件を確かめる', 'finish'],
      ['🎮', '気分が乗らない', '30秒のミニゲームで切り替える', 'st-reset'],
      ['☁', 'もう疲れた', '画面から離れて休む', 'st-rest'],
    ] : [
      ['🎮', '気分が乗らない', '30秒のミニゲームで切り替える', 'st-reset'],
      ['🪨', '思ったより重い', 'ゴールを決めて思考タスクにする', 'go-think'],
      ['☁', 'もう疲れた', '画面から離れて休む', 'st-rest'],
    ];
    sheet(`<h2>どこで詰まってる？</h2><p class="sub">当てはまるものを一つ。分類は厳密じゃなくていい。</p>
      <div class="opt-list">${opts.map(([ic, a, b, act]) => `<button class="opt" data-act="${act}"><span class="ic">${ic}</span><div>${a}<small>${b}</small></div></button>`).join('')}</div>`);
  }

  function defenseSheet(step = 1) {
    const views = {
      1: `<h2>反論が不安</h2><p class="sub">その反論に答えがないと、<b>今回の判断が間違う</b>可能性がある？</p>
        <div class="opt-list">
          <button class="opt" data-act="df-1-yes"><span class="ic">🔍</span><div>ある<small>必要な検証として次の一手にする</small></div></button>
          <button class="opt" data-act="df-1-no"><span class="ic">📎</span><div>ない<small>判断は変わらない</small></div></button>
          <button class="opt" data-act="df-1-unk"><span class="ic">？</span><div>わからない<small>事実か予測かを分ける</small></div></button>
        </div>`,
      yes: `<h2>確かめることを一つ</h2><p class="sub">判断に関わるなら、検証は省かない。何を確かめる？</p>
        <div class="field"><input id="dfVerify" placeholder="例：競合Aの価格を公式サイトで確認する"></div>
        <button class="btn" style="width:100%" data-act="df-verify">次の一手にする</button>`,
      no: `<h2>判断は変わらない</h2><p class="sub">聞かれたときに補足できれば十分？</p>
        <div class="opt-list">
          <button class="opt" data-act="df-appendix"><span class="ic">📎</span><div>十分<small>補足（Appendix）に退避する</small></div></button>
          <button class="opt" data-act="df-practice"><span class="ic">🎙</span><div>答えられない自分が不安<small>対応のしかたを練習する</small></div></button>
        </div>`,
      appendix: `<h2>補足に退避</h2><p class="sub">その反論と、答えの手がかりを一行で。清書は不要。</p>
        <div class="field"><input id="dfApx" placeholder="例：予算は？→ 概算レンジだけ示せればいい"></div>
        <button class="btn" style="width:100%" data-act="df-apx-save">退避する</button>`,
      unk: `<h2>事実？予測？</h2><p class="sub">その反論は、確認できる事実に基づいてる？ それとも「言われるかも」という予測？</p>
        <div class="opt-list">
          <button class="opt" data-act="df-1-yes"><span class="ic">🔍</span><div>事実に関わる<small>検証へ</small></div></button>
          <button class="opt" data-act="df-1-no"><span class="ic">💭</span><div>予測<small>補足か練習へ</small></div></button>
        </div>`,
      practice: `<h2>答え方は4つで足りる</h2><p class="sub">全部に答えられることは、提出の条件じゃない。</p>
        <div class="practice"><b>データ不足を突かれたら</b>「ここは事実、ここは仮説です」と分けて話す。</div>
        <div class="practice"><b>反論が正しかったら</b>「その通りです。そこは修正します」と認識を直す。</div>
        <div class="practice"><b>想定外の質問なら</b>「それで結論が変わるか」を一緒に確かめる。</div>
        <div class="practice"><b>即答できないなら</b>「何を、いつまでに確認するか」を伝える。</div>
        <div style="margin-top:16px"><button class="btn" style="width:100%" data-act="sheet-close">作業に戻る</button></div>`,
    };
    sheet(views[step]);
  }

  function goodEnoughSheet() {
    const t = curTask(); if (!t) return;
    const th = t.think;
    const items = [...th.conds.map((c) => '完成条件：' + c), '結論と根拠を説明できる', '相手が判断・次の行動を取れる', '判断を左右する未検証のことが残っていない'];
    sheet(`<h2>もう終えていい？</h2><p class="sub">満たしているものにチェック。未達があれば、そこだけに戻る。</p>
      <div id="geList">${items.map((x, i) => `<label class="check"><input type="checkbox" data-i="${i}"><span>${esc(x)}</span></label>`).join('')}</div>
      <p class="sub" style="margin-top:14px">「もっと良くできるかも」だけでは再開しない。提出・送付など実際に必要な作業は省かない。</p>
      <div style="display:flex;flex-direction:column;gap:8px"><button class="btn" id="geGo" data-act="ge-go" disabled>終わらせる → 壊す</button><button class="btn ghost" id="geBack" data-act="ge-back">未達のところに戻る</button></div>`);
    const upd = () => {
      const cbs = [...$('geList').querySelectorAll('input')], all = cbs.every((c) => c.checked);
      $('geGo').disabled = !all; $('geBack').classList.toggle('hidden', all);
      if (all) FX.sound.tick();
    };
    $('geList').addEventListener('change', upd); upd();
    $('geBack').onclick = () => {
      const miss = [...$('geList').querySelectorAll('input')].filter((c) => !c.checked).map((c) => items[+c.dataset.i]);
      if (miss[0]) t.next = '未達：' + miss[0].replace('完成条件：', '');
      if (t.think.stage >= 4) t.think.stage = 3;
      save(); closeSheet(); renderDoing();
    };
  }

  // 作業画面から一覧へ戻って、カードを壊す
  function finishFromDoing() {
    const t = curTask(); if (!t) return;
    pauseRun(); clearInterval(timerIv);
    const id = t.id; run = null; closeSheet();
    show('today');
    setTimeout(() => {
      const li = list.querySelector(`.card[data-id="${id}"]`); if (!li) return;
      li.scrollIntoView({ block: 'center', behavior: 'smooth' });
      setTimeout(() => destroyTask(task(id), li, {}), 380);
    }, 250);
  }

  // ================= RESET（ミニゲーム） =================
  let restReturn = 'restart', gameFrom = null;
  function startReset(game) {
    const t = curTask();
    pauseRun(); closeSheet();
    if (t) { (t.resets ||= []).push(Date.now()); save(); }
    S.lastGame = game; save();
    gameFrom = t ? t.id : null; nudge = false; afterReset = true;
    show('game'); document.body.dataset.mood = 'today';
    FX.audio();
    Games.start(game, onGameEnd);
    $('gameSwitch').textContent = game === 'smash' ? 'WIPE にする' : 'SMASH にする';
  }
  function onGameEnd() { Games.stop(); openRestart(); }
  $('gameExit').onclick = onGameEnd;
  $('gameSwitch').onclick = () => startResetSwitch(S.lastGame === 'smash' ? 'wipe' : 'smash');
  function startResetSwitch(g) { S.lastGame = g; save(); Games.start(g, onGameEnd); $('gameSwitch').textContent = g === 'smash' ? 'WIPE にする' : 'SMASH にする'; }

  function resetMenu() {
    const fromList = !curTask();
    sheet(`<h2>切り替える</h2><p class="sub">${fromList ? '30〜60秒。終わったら、一つだけ選んで始める。' : '15〜60秒。スコアも失敗もない。終わったら仕事に戻る。'}</p><div class="opt-list">
      <button class="opt" data-act="game" data-g="smash"><span class="ic">💥</span><div>SMASH<small>何も考えずに壊す（衝撃・発散）</small></div></button>
      <button class="opt" data-act="game" data-g="wipe"><span class="ic">🫧</span><div>WIPE<small>曇りを拭って晴らす（混乱 → 明快）</small></div></button></div>`);
  }
  // 一覧から来たとき：次にやるもの（NEXT にサブタスクがあればその先頭）
  function pickOne() { const n = nextTask(); return n ? openKids(n.id)[0] || n : null; }

  function openRestart() {
    const t = curTask();
    if (!t) return openRestartList();
    document.body.dataset.mood = 'make';
    const recent = t && t.resets ? t.resets.filter((x) => Date.now() - x < 20 * 60000).length : 0;
    const suggest = t && recent >= 3 && !t.resetSuggested;
    if (suggest) { t.resetSuggested = true; save(); }
    $('restartInner').innerHTML = `
      <div class="ign-line" style="margin-bottom:10px">${esc((IG && IG.eventLine('reset')) || 'ここから、もう一度。')}</div>
      <div class="one display">一つだけ。</div>
      ${t ? `<div class="task">${esc(t.text)}</div>
        <div class="nm"><input id="restartNext" value="${esc(t.next)}" placeholder="次の一手（例：結論を一文書く）" maxlength="80"></div>` : ''}
      <div class="btns">
        <button class="btn" data-act="rs-go">まずやってみる</button>
        <button class="btn ghost" data-act="rs-stuck">まだ詰まっている</button>
        <button class="btn quiet" data-act="rs-rest">もう少し休む</button>
      </div>
      ${suggest ? '<div class="warn">何度か切り替えてるね。仕事の進め方を見直す？ →「まだ詰まっている」</div>' : ''}`;
    show('restart');
  }
  function openRestartList() {
    document.body.dataset.mood = 'make';
    const p = pickOne(), par = p && p.parent ? task(p.parent) : null;
    $('restartInner').innerHTML = `
      <div class="ign-line" style="margin-bottom:10px">${esc((IG && IG.eventLine('reset')) || 'ここから、もう一度。')}</div>
      <div class="one display">一つだけ。</div>
      ${p ? `<div class="task">${par ? `「${esc(par.text)}」の、まずこれ` : '次はこれ'}</div>
        <div class="pick">${esc(p.text)}</div>
        <div class="btns">
          <button class="btn" data-act="rs-pick-go">これをはじめる</button>
          <button class="btn ghost" data-act="rs-pick-5">まず5分だけ</button>
          <button class="btn quiet" data-act="rs-list">一覧から選ぶ</button>
          <button class="btn quiet" data-act="rs-rest">もう少し休む</button>
        </div>`
      : `<div class="task">今日やることを、一つ書こう。</div>
        <div class="btns" style="margin-top:20px">
          <button class="btn" data-act="rs-write">一つ書く</button>
          <button class="btn quiet" data-act="rs-rest">もう少し休む</button>
        </div>`}`;
    show('restart');
  }
  function openRest(ret) {
    restReturn = ret; pauseRun();
    document.body.dataset.mood = 'rest';
    $('restInner').innerHTML = `<div class="breath"></div><h2 class="display" style="font-size:28px;margin-bottom:14px">休憩</h2>
      <p>画面から離れて大丈夫。<br>水を飲む、伸びをする、外を見る。<br>戻ったら、一つだけやろう。</p>
      <button class="btn ghost" data-act="rest-back">戻る</button>`;
    show('rest');
  }

  // ================= DAY CLOSED =================
  function closeSheetDay() {
    const open = openToday();
    sheet(`<h2>今日を閉じる</h2><p class="sub">全部を終わらせなくていい。残っているものに、それぞれ判断をつける。</p>
      ${open.length ? open.map((t) => `<div class="park-item"><div class="t"><span>${esc(t.text)}</span></div><div class="opts">
        <button class="chip" data-act="dc-done" data-id="${t.id}">終わった</button>
        <button class="chip" data-act="dc-drop" data-id="${t.id}">やめる</button>
        <button class="chip" data-act="dc-rel" data-id="${t.id}">明日に回す</button></div></div>`).join('') : '<p class="sub">判断が必要なものは残っていない。</p>'}
      <div style="margin-top:18px;display:flex;flex-direction:column;gap:8px">
        <button class="btn" data-act="dc-close">${open.length ? `残り${open.length}件は明日に回して閉じる` : '今日を閉じる'}</button>
        <button class="btn quiet" data-act="sheet-close">まだやる</button></div>`);
  }
  function doCloseDay() {
    openToday().forEach((t) => {
      const from = today();
      t.date = addDays(from, 1); t.round = 1; t.releasedFrom = from;
      openKids(t.id).forEach((k) => { k.date = t.date; k.round = 1; });
      S.log.push({ id: uid(), at: Date.now(), date: from, kind: 'release', taskId: t.id, text: t.text, to: t.date });
    });
    day().closed = true; save(); closeSheet();
    showClosed(true);
  }
  function showClosed(animate) {
    const c = (k) => todayLog(k).length;
    document.body.dataset.mood = 'close';
    $('closedInner').innerHTML = `
      <div class="lbl">DAY CLOSED</div>
      <h2 class="display">おつかれさま。</h2>
      ${IG && IG.eventLine('closed') ? `<p class="ign-line" style="margin:-6px 0 18px">${esc(IG.eventLine('closed'))}</p>` : ''}
      <div class="sum"><div><b>${c('done')}</b>壊した</div><div><b>${c('drop')}</b>手放した</div><div><b>${c('release')}</b>回した</div><div><b>${c('park')}</b>切り離した論点</div></div>
      <div class="disc"><input id="discInput" placeholder="今日の発見（任意）例：論点を3つ切り離せた" maxlength="120"></div>
      <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap"><button class="btn" data-act="disc-save">残す</button><button class="btn ghost" data-act="reopen">もう少しやる</button></div>`;
    show('closed');
    const el = $('closed'); el.classList.remove('show');
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('show')));
    if (animate) {
      FX.sound.close();
      for (let i = 0; i < 60; i++) FX.add({ k: 'dust', x: Math.random() * innerWidth, y: innerHeight + Math.random() * 40, vx: rnd(-0.3, 0.3), vy: rnd(-1.6, -0.6), s: rnd(1, 2.5), c: '#ffe4c4', seed: Math.random() * 10, life: 1, decay: rnd(0.004, 0.008) });
    }
  }

  // ================= sheets / toast =================
  function sheet(html) {
    $('sheetInner').innerHTML = '<div class="grab"></div>' + html;
    $('sheet').classList.remove('hidden'); $('sheetBack').classList.remove('hidden');
    if (IG) IG.setSheet(true);
    requestAnimationFrame(() => { $('sheet').classList.add('show'); $('sheetBack').classList.add('show'); });
  }
  function closeSheet() {
    $('sheet').classList.remove('show'); $('sheetBack').classList.remove('show');
    if (IG) IG.setSheet(false);
    setTimeout(() => { if (!$('sheet').classList.contains('show')) { $('sheet').classList.add('hidden'); $('sheetBack').classList.add('hidden'); } }, 320);
  }
  $('sheetBack').addEventListener('click', closeSheet);
  let toastT = 0, toastUndo = null;
  function toast(text, undo) {
    $('toastText').textContent = text; toastUndo = undo;
    $('toastBtn').classList.toggle('hidden', !undo);
    $('toast').classList.add('show'); clearTimeout(toastT);
    toastT = setTimeout(() => { $('toast').classList.remove('show'); toastUndo = null; }, 5000);
  }
  $('toastBtn').onclick = () => { if (toastUndo) toastUndo(); toastUndo = null; $('toast').classList.remove('show'); };

  function releaseSheet(t) {
    const td = today();
    const nextMon = (() => { const d = parseD(td); const k = (8 - d.getDay()) % 7 || 7; return addDays(td, k); })();
    sheet(`<h2>いつやる？</h2><p class="sub">「${esc(t.text)}」を今日の対象から外す。消えずにその日に戻ってくる。</p>
      <div class="opt-list">
        <button class="opt" data-act="rel-to" data-d="${addDays(td, 1)}"><span class="ic">→</span><div>明日<small>${jpDate(addDays(td, 1))}</small></div></button>
        <button class="opt" data-act="rel-to" data-d="${addDays(td, 2)}"><span class="ic">⇢</span><div>明後日<small>${jpDate(addDays(td, 2))}</small></div></button>
        <button class="opt" data-act="rel-to" data-d="${nextMon}"><span class="ic">▣</span><div>来週の月曜<small>${jpDate(nextMon)}</small></div></button>
      </div>
      <div class="field" style="margin-top:14px"><label>日付を選ぶ</label><div style="display:flex;gap:8px"><input type="date" id="relDate" min="${addDays(td, 1)}"><button class="btn small" data-act="rel-custom">決定</button></div></div>`);
  }

  function historySheet() {
    const L = todayLog().filter((l) => ['done', 'drop', 'release', 'phase'].includes(l.kind)).reverse();
    const K = { done: ['壊した', 'done'], drop: ['手放した', ''], release: ['回した', ''], phase: ['筋が決まった', ''] };
    const notes = S.notes.slice(-8).reverse();
    sheet(`<h2>今日の記録</h2><p class="sub">画面からは消えても、ここには残る。</p>
      ${L.length ? L.map((l) => {
        const t = task(l.taskId); const can = t && l.kind !== 'phase' && ((l.kind === 'release' && t.date === l.to && t.status === 'open') || (l.kind !== 'release' && t.status !== 'open'));
        return `<div class="log-item"><span class="k ${K[l.kind][1]}">${K[l.kind][0]}</span><span class="t">${esc(l.text)}</span>${can ? `<button class="linkbtn" data-act="hist-undo" data-id="${l.id}">戻す</button>` : ''}</div>`;
      }).join('') : '<p class="sub">まだない。</p>'}
      <h2 style="margin-top:26px">今日の発見</h2><p class="sub">何をやったかではなく、どんな判断ができたか。</p>
      ${notes.length ? notes.map((n) => `<div class="log-item"><span class="k">${md(n.date)}</span><span class="t">${esc(n.text)}</span></div>`).join('') : '<p class="sub">一日を閉じるときに、任意で一行残せる。</p>'}
      <div style="margin-top:22px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn quiet small" data-act="export">データをコピー（JSON）</button><button class="btn quiet small" data-act="sheet-close">閉じる</button></div>`);
  }
  function histUndo(logId) {
    const l = S.log.find((x) => x.id === logId), t = l && task(l.taskId); if (!t) return;
    t.status = 'open'; t.endKind = null; t.date = today(); t.round = day().round;
    S.log = S.log.filter((x) => x.id !== logId); save(); render(); historySheet();
  }

  function settingsSheet() {
    const s = S.settings;
    const tg = (k, label, sub) => `<div class="setting-row"><div>${label}${sub ? `<div style="font-size:12px;color:var(--muted)">${sub}</div>` : ''}</div><button class="toggle ${s[k] ? 'on' : ''}" data-act="set-toggle" data-k="${k}" aria-label="${label}"></button></div>`;
    sheet(`<h2>設定</h2><p class="sub">演出の強さは、いつでも変えられる。</p>
      <div style="margin-bottom:8px;font-size:13px;color:var(--muted)">演出の強さ</div>
      <div class="seg">${[['quiet', '静か'], ['std', '標準'], ['loud', '派手']].map(([k, v]) => `<button class="${s.intensity === k ? 'on' : ''}" data-act="set-int" data-v="${k}">${v}</button>`).join('')}</div>
      ${tg('sound', '効果音')}${tg('vibe', '振動', '対応している端末のみ')}${tg('shake', '画面の揺れ')}
      <p class="sub" style="margin-top:14px">端末の「視差効果を減らす」設定がオンなら、動きと点滅は自動で弱くなる。${FX.cfg.reduced ? '（現在オン）' : ''}</p>
      ${IG ? IG.settingsHTML() : ''}
      <button class="btn quiet" style="width:100%" data-act="sheet-close">閉じる</button>`);
  }

  // ================= actions =================
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act, t = curTask();
    const et = () => task(entryId);
    const cardOf = (id) => list.querySelector(`.card[data-id="${id}"]`);
    // エントリー画面から一覧に戻ってから演出する
    const fromEntry = (fn) => { const tk = et(); show('today'); setTimeout(() => { const li = cardOf(tk.id); if (li) { li.scrollIntoView({ block: 'center' }); fn(tk, li); } }, 120); };
    switch (a) {
      case 'next-cycle': {
        const open = openToday(), cur = nextTask(); const i = open.indexOf(cur);
        day().nextId = open[(i + 1) % open.length].id; save(); render(); FX.sound.tick(); break;
      }
      case 'carry': { const tk = task(b.dataset.id); tk.date = today(); tk.round = day().round; openKids(tk.id).forEach((k) => { k.date = tk.date; k.round = tk.round; }); fresh.add(tk.id); save(); render(); FX.sound.add(); break; }
      case 'sub-open': openSubInput(b.dataset.id); break;
      case 'sub-from-entry': { const id = entryId; show('today'); openSubInput(id); break; }
      case 'carry-drop': S.tasks.filter((x) => x.status === 'open' && x.date < today()).forEach((x) => { x.status = 'dropped'; x.endKind = 'drop'; S.log.push({ id: uid(), at: Date.now(), date: today(), kind: 'drop', taskId: x.id, text: x.text }); }); save(); render(); break;
      case 'focus-add': input.focus(); break;
      case 'entry-close': show('today'); break;
      case 'go': { const tk = et(); if (tk.type === 'thinking' && !tk.think) openDefine(tk); else launch(tk, false); break; }
      case 'go5': { const tk = et(); if (tk.type === 'thinking' && !tk.think) openDefine(tk); else launch(tk, true); break; }
      case 'go-think': {
        const tk = curScreen === 'doing' ? t : et();
        closeSheet(); if (curScreen === 'doing') { pauseRun(); clearInterval(timerIv); }
        entryId = tk.id; openDefine(tk); break;
      }
      case 'end-done': fromEntry((tk, li) => destroyTask(tk, li, {})); break;
      case 'end-drop': fromEntry((tk, li) => dissolveTask(tk, li)); break;
      case 'end-release': releaseSheet(et()); break;
      case 'rel-to': { const d = b.dataset.d; closeSheet(); fromEntry((tk, li) => releaseTask(tk, li, d)); break; }
      case 'rel-custom': { const d = $('relDate').value; if (!d || d <= today()) return; closeSheet(); fromEntry((tk, li) => releaseTask(tk, li, d)); break; }

      case 'df-app': document.querySelectorAll('#dfApp .chip').forEach((c) => c.classList.toggle('on', c === b)); break;
      case 'define-back': { const tk = et(); if (run && run.id === tk.id) { show('doing'); resumeRun(); startTimer(); renderDoing(); } else openEntry(tk.id); break; }
      case 'define-go': {
        const tk = et(), goal = $('dfGoal').value.trim();
        const conds = [...document.querySelectorAll('.dfCond')].map((i) => i.value.trim()).filter(Boolean);
        if (!goal) { $('dfGoal').focus(); FX.shake($('define'), 1); return; }
        if (!conds.length) { document.querySelector('.dfCond').focus(); FX.shake($('define'), 1); return; }
        const app = document.querySelector('#dfApp .chip.on');
        const prev = tk.think;
        const isEdit = !!prev;
        tk.type = 'thinking';
        tk.think = { ...(prev || { stage: 0, story: null, parks: [], phase: 'think', link: '', goalChanges: [] }), goal, before: $('dfBefore').value.trim(), after: $('dfAfter').value.trim(), conds, nogo: $('dfNogo').value.trim(), appetite: app ? app.dataset.v : '決めない' };
        if (isEdit) { tk.think.goalChanges = [...(prev.goalChanges || []), { at: Date.now(), reason: goalReason || '' }]; goalReason = null; }
        save();
        if (run && run.id === tk.id) { show('doing'); resumeRun(); startTimer(); renderDoing(); if (!isEdit || tk.think.stage === 0) clearStage(tk); }
        else { openDoing(tk, false); if (tk.think.stage === 0) setTimeout(() => clearStage(tk), 350); }
        break;
      }
      case 'goal-toggle': if (!e.target.closest('.linkbtn')) b.classList.toggle('open'); break;
      case 'goal-edit':
        sheet(`<h2>ゴールを変える理由は？</h2><p class="sub">「もっと良くできそう」だけなら、変えなくていい。</p><div class="opt-list">
          ${['新しい重要な事実が出た', '前提が変わった', '重大なリスクに気づいた'].map((r) => `<button class="opt" data-act="goal-edit-go" data-r="${r}"><span class="ic">→</span><div>${r}</div></button>`).join('')}
          <button class="opt" data-act="sheet-close"><span class="ic">✓</span><div>やっぱり、このまま進む</div></button></div>`);
        break;
      case 'goal-edit-go': goalReason = b.dataset.r; closeSheet(); pauseRun(); clearInterval(timerIv); entryId = t.id; openDefine(t); break;

      case 'doing-back': pauseRun(); clearInterval(timerIv); run = null; closeSheet(); show('today'); break;
      case 'reset': startReset(S.lastGame || 'smash'); break;
      case 'stage-clear': clearStage(t); break;
      case 'story-pick': {
        const p = STORIES.find((x) => x.k === b.dataset.k);
        const old = t.think.story;
        t.think.story = { k: p.k, steps: p.steps.map((l, i) => ({ label: l, text: old && old.k === p.k ? old.steps[i].text : '' })), locked: false };
        save(); renderDoing(); FX.sound.tick(); break;
      }
      case 'story-lock': clearStage(t); break;
      case 'story-copy': {
        const txt = t.think.story.steps.map((x, i) => `${i + 1}. ${x.label}${x.text ? '：' + x.text : ''}`).join('\n');
        navigator.clipboard && navigator.clipboard.writeText(txt).then(() => toast('構成をコピーした'), () => toast('コピーできなかった'));
        break;
      }
      case 'link-open': break;
      case 'back-think':
        sheet(`<h2>考える段階に戻る？</h2><p class="sub">「もっと良い筋があるかも」だけなら、戻らなくていい。</p><div class="opt-list">
          ${['新しい重要な事実が出た', '前提が変わった', '重大なリスクに気づいた'].map((r) => `<button class="opt" data-act="back-think-go" data-r="${r}"><span class="ic">↩</span><div>${r}</div></button>`).join('')}
          <button class="opt" data-act="sheet-close"><span class="ic">→</span><div>やっぱり、このまま作る</div></button></div>`);
        break;
      case 'back-think-go':
        t.think.stage = 2; t.think.phase = 'think'; if (t.think.story) t.think.story.locked = false;
        (t.think.goalChanges ||= []).push({ at: Date.now(), reason: '思考に戻る：' + b.dataset.r });
        save(); closeSheet(); renderDoing(3); FX.sound.tick(); break;
      case 'park-open': parkingSheet(); break;
      case 'park-del': t.think.parks = t.think.parks.filter((p) => p.id !== b.dataset.id); save(); parkingSheet(); renderStagePanelOnly(t); $('parkN').textContent = t.think.parks.length; break;
      case 'park-cls': case 'park-lvl': {
        const p = t.think.parks.find((x) => x.id === b.dataset.id), k = a === 'park-cls' ? 'cls' : 'lvl';
        p[k] = p[k] === b.dataset.v ? null : b.dataset.v; save(); parkingSheet(); FX.sound.tick(); break;
      }
      case 'stuck': stuckSheet(); break;
      case 'st-many': parkingSheet(); break;
      case 'st-goal': closeSheet(); { const g = document.querySelector('#doingInner .goal'); if (g) { g.classList.add('open'); $('doing').scrollTo({ top: 0, behavior: 'smooth' }); } } break;
      case 'st-story':
        closeSheet();
        if (t.think.phase === 'make') { toast('筋はもう決まってる。新しい事実がなければ、そのまま作ろう'); }
        else if (t.think.stage !== 2) { const from = t.think.stage; t.think.stage = 2; save(); renderDoing(from); }
        break;
      case 'st-defense': defenseSheet(1); break;
      case 'df-1-yes': defenseSheet('yes'); setTimeout(() => $('dfVerify') && $('dfVerify').focus(), 350); break;
      case 'df-1-no': defenseSheet('no'); break;
      case 'df-1-unk': defenseSheet('unk'); break;
      case 'df-practice': defenseSheet('practice'); break;
      case 'df-appendix': defenseSheet('appendix'); setTimeout(() => $('dfApx') && $('dfApx').focus(), 350); break;
      case 'df-verify': { const v = $('dfVerify').value.trim(); if (!v) return; t.next = '確認：' + v; save(); closeSheet(); renderDoing(); toast('次の一手にした'); break; }
      case 'df-apx-save': { const v = $('dfApx').value.trim(); if (!v) return; t.think.parks.push({ id: uid(), text: v, cls: 'appendix', lvl: null, at: Date.now() }); S.log.push({ id: uid(), at: Date.now(), date: today(), kind: 'park', taskId: t.id, text: v }); save(); closeSheet(); renderDoing(); FX.sound.park(); toast('補足に退避した'); break; }
      case 'st-reset': case 'reset-menu': resetMenu(); break;
      case 'nudge-x': nudge = false; render(); break;
      case 'rs-pick-go': case 'rs-pick-5': {
        const p = pickOne(); if (!p) { show('today'); break; }
        entryId = p.id;
        if (p.type === 'thinking' && !p.think) openDefine(p); else launch(p, a === 'rs-pick-5');
        break;
      }
      case 'rs-list': show('today'); break;
      case 'rs-write': show('today'); setTimeout(() => input.focus(), 50); break;
      case 'game': startReset(b.dataset.g); break;
      case 'st-rest': closeSheet(); openRest('doing'); break;
      case 'finish':
        if (t.type === 'thinking' && t.think) goodEnoughSheet(); else finishFromDoing();
        break;
      case 'ge-go': finishFromDoing(); break;
      case 'ge-back': break;

      case 'rs-go': { if (t && $('restartNext')) { t.next = $('restartNext').value.trim(); save(); } backToDoing(); break; }
      case 'rs-stuck': if (t && $('restartNext')) { t.next = $('restartNext').value.trim(); save(); } backToDoing(); setTimeout(stuckSheet, 300); break;
      case 'rs-rest': openRest('restart'); break;
      case 'rest-back': if (restReturn === 'restart') openRestart(); else backToDoing(); break;

      case 'day-close': closeSheetDay(); break;
      case 'dc-done': case 'dc-drop': case 'dc-rel': {
        const tk = task(b.dataset.id);
        if (a === 'dc-done') { endTask(tk, 'done'); FX.sound.boom(0.4, 2); FX.haptic(20); }
        if (a === 'dc-drop') { endTask(tk, 'drop'); FX.sound.dissolve(); }
        if (a === 'dc-rel') { endTask(tk, 'release', { to: addDays(today(), 1) }); FX.sound.release(); }
        render(); closeSheetDay(); break;
      }
      case 'dc-close': doCloseDay(); break;
      case 'disc-save': { const v = $('discInput').value.trim(); if (!v) return; S.notes.push({ id: uid(), date: today(), text: v }); save(); $('discInput').value = ''; $('discInput').placeholder = '残した。'; FX.sound.chime(2); break; }
      case 'reopen': day().closed = false; save(); show('today'); break;

      case 'hist-undo': histUndo(b.dataset.id); break;
      case 'export': {
        const txt = JSON.stringify(S, null, 2);
        Promise.resolve().then(() => navigator.clipboard.writeText(txt)).then(() => toast('データをコピーした'), () => toast('コピーできなかった'));
        break;
      }
      case 'set-int': S.settings.intensity = b.dataset.v; save(); applySettings(); settingsSheet(); FX.sound.boom(0.3, 1); break;
      case 'set-toggle': S.settings[b.dataset.k] = !S.settings[b.dataset.k]; save(); applySettings(); settingsSheet(); break;
      case 'sheet-close': closeSheet(); break;
    }
  });
  let goalReason = null;

  function backToDoing() {
    if (!gameFrom && !curTask()) { show('today'); return; }
    afterReset = false;
    show('doing'); resumeRun(); startTimer(); renderDoing();
  }

  $('btnReset').onclick = resetMenu;
  $('btnClose').onclick = closeSheetDay;
  $('btnHistory').onclick = historySheet;
  $('btnSettings').onclick = settingsSheet;
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if ($('sheet').classList.contains('show')) closeSheet();
    else if (curScreen === 'entry') show('today');
  });
  // 初回操作で音を有効化（ブラウザの自動再生制限）
  const unlock = () => { if (S.settings.sound) try { FX.audio(); } catch (e) {} };
  ['pointerdown', 'touchend', 'click'].forEach((ev) => addEventListener(ev, unlock, { passive: true }));
  list.addEventListener('contextmenu', (e) => e.preventDefault());
  // 日付が変わったら描き直す
  let lastDay = today();
  setInterval(() => { if (today() !== lastDay) { lastDay = today(); if (curScreen === 'today' || curScreen === 'closed') show('today'); } }, 30000);

  // ================= boot =================
  if (window.IgniteEngine) {
    IG = IgniteEngine({ S: () => S, saveLocal, sheet, closeSheet, toast, esc, reopenSettings: () => settingsSheet() });
    IG.mount($('ign'));
  }
  if (day().closed) showClosed(false); else { show('today'); if (IG) setTimeout(() => IG.event('open'), 400); }
  autosize();
})();
