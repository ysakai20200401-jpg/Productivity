/* BUTTAOSU. v0.2 prototype — app */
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
  const kills = () => todayLog('done').filter((l) => !l.sub).length; // 親を1件として数える。サブタスクは進捗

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

  const HITS = ['DONE.', '粉砕。', '完了。', '片付いた。', 'ナイス。', 'クリア。', '撃破。'];

  function newTask(text) {
    return { id: uid(), text, date: today(), type: 'normal', status: 'open', round: day().round, createdAt: Date.now(), r: +(rnd(-1, 1)).toFixed(2), work: 0, next: '', think: null };
  }

  // ================= TODAY =================
  const list = $('list');
  let fresh = new Set();
  let subOpenFor = null; // サブタスク入力欄を開いている親
  let editFor = null; // タスク名を編集中のタスク
  let tab = 0; // 0=今日 1=明日 2=明後日。ストックはモーダルで開く
  const dayTasks = (off) => S.tasks.filter((t) => !t.parent && !t.stock && t.status === 'open' && t.date === addDays(today(), off)).sort(byOrd);
  const DAYNAME = ['今日', '明日', '明後日'];
  const stockTasks = () => S.tasks.filter((t) => !t.parent && t.stock && t.status === 'open').sort(byOrd);
  // タグ：プリセット＋自分で足したもの
  const PRESET_TAGS = ['簡単そう', '楽しそう', '重そう', '急ぎ'];
  const allTags = () => [...PRESET_TAGS, ...(S.customTags || []).filter((x) => !PRESET_TAGS.includes(x))];
  const tagCls = (g) => ({ 簡単そう: 'easy', 楽しそう: 'fun', 重そう: 'heavy', 急ぎ: 'rush' }[g] || 'etc');
  const tagChips = (t) => (t.tags || []).map((g) => `<span class="tg tg-${tagCls(g)}">${esc(g)}</span>`).join('');
  const customTags = () => (S.customTags || []).filter((x) => !PRESET_TAGS.includes(x));
  // タグの行。「編集」で自分で足したタグの名前変更（タップ）・削除（×）ができる。最初からある4つは固定
  let tagManage = false;
  const tagRow = (t) => {
    if (tagManage && !customTags().length) tagManage = false;
    const chips = tagManage
      ? PRESET_TAGS.map((g) => `<span class="tg tg-${tagCls(g)} tg-fixed" title="最初からあるタグは変えられない">${esc(g)}</span>`).join('')
        + customTags().map((g) => `<span class="tg tg-etc tg-m"><button data-act="tag-ren" data-id="${t.id}" data-g="${esc(g)}" title="名前を変える">${esc(g)} ✎</button><button class="x" data-act="tag-del" data-id="${t.id}" data-g="${esc(g)}" title="タグを削除" aria-label="${esc(g)} を削除">×</button></span>`).join('')
        + `<button class="tg tg-add tg-done" data-act="tag-manage" data-id="${t.id}">完了</button>`
      : allTags().map((g) => `<button class="tg tg-${tagCls(g)} ${(t.tags || []).includes(g) ? 'on' : ''}" data-act="tag" data-id="${t.id}" data-g="${esc(g)}">${esc(g)}</button>`).join('')
        + `<button class="tg tg-add" data-act="tag-new" data-id="${t.id}">＋ タグ</button>`
        + (customTags().length ? `<button class="tg tg-add tg-edit" data-act="tag-manage" data-id="${t.id}" title="自分で足したタグの名前変更・削除">編集</button>` : '');
    return `<div class="tagrow${tagManage ? ' managing' : ''}" id="tagRow" data-id="${t.id}">${chips}</div>`;
  };
  // 自分で足したタグを、すべてのタスクで一緒に変える（to が null なら削除）
  function renameTag(from, to) {
    S.customTags = (S.customTags || []).flatMap((x) => (x !== from ? [x] : to && !allTags().includes(to) ? [to] : []));
    S.tasks.forEach((x) => {
      if (!(x.tags || []).includes(from)) return;
      const ts = x.tags.flatMap((g) => (g === from ? (to ? [to] : []) : [g]));
      x.tags = ts.filter((g, i) => ts.indexOf(g) === i);
    });
    save(); render();
  }
  function refreshTagRow(t) { const r = $('tagRow'); if (r) r.outerHTML = tagRow(t); }
  let IG = null; // IGNITION ENGINE（応援・名言）
  let CV = null; // CONVERGE ENGINE（思考タスク）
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

  // 日付が変わったら、取り組んでいたタスクは今日へ引き継ぐ（サブタスクも一緒に）。手を付けていない残りは「前の日の残り」から手動で
  function autoCarry() {
    let running = []; try { running = run ? run.ids : []; } catch (e) { /* 起動直後（run 宣言前）は空 */ }
    const ids = Carry.pick(S.tasks, today(), running); if (!ids.length) return;
    ids.forEach((id) => { const tk = task(id); tk.date = today(); tk.round = day().round; openKids(id).forEach((k) => { k.date = tk.date; k.round = tk.round; }); });
    save();
  }
  function render() {
    autoCarry(); renderResume();
    if (curScreen === 'today') document.body.dataset.mood = 'today';
    const d = day(), rt = roundTasks(), open = openToday();
    const openR = rt.filter((t) => t.status === 'open').length;
    $('date').textContent = jpDate(today()) + (d.round > 1 ? `　ROUND ${d.round}` : '');
    $('remain').innerHTML = `${openR}<small>/${rt.length}</small>`;
    $('kills').textContent = kills();
    $('tabs').innerHTML = DAYNAME.map((n, i) => `<button class="${tab === i ? 'on' : ''}" data-act="tab" data-t="${i}">${n}<b>${i ? dayTasks(i).length : open.length}</b></button>`).join('')
      + `<span class="top-acts"><button class="ico-btn game" data-act="wake" title="GAME" aria-label="GAME（気分を切り替える）"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="7" width="19" height="11" rx="5.5"/><path d="M7.5 10.5v4M5.5 12.5h4"/><circle cx="15.5" cy="11.3" r="1" fill="currentColor" stroke="none"/><circle cx="17.8" cy="13.7" r="1" fill="currentColor" stroke="none"/></svg></button><button class="ico-btn" data-act="dash" title="今日の生産性" aria-label="今日の生産性（ダッシュボード）"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M5 20V12M12 20V5M19 20v-6"/></svg></button>`
      + `<button class="ico-btn" data-act="menu" id="menuBtn" title="メニュー" aria-label="メニュー（今日を閉じる・履歴・設定）" aria-haspopup="menu" aria-expanded="false"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button></span>`;
    const sf = $('stockFab'), sn = stockTasks().length;
    sf.setAttribute('aria-label', `ストック（${sn}件）`); sf.querySelector('b').textContent = sn || '';
    $('dots').classList.toggle('hidden', tab !== 0);
    $('tabsum').innerHTML = tabsumHTML(rt, openR);
    $('stockN').textContent = stockTasks().length || '';
    input.placeholder = `${DAYNAME[tab]}やることを書く（複数行OK）`;
    if (tab) { renderFuture(tab); return; }
    // ゴールへの距離
    const next = nextTask();
    $('dots').innerHTML = rt.map((t) => `<i class="${t.status !== 'open' ? 'on' : next && t.id === next.id ? 'next' : ''}"></i>`).join('');
    // 世界：残りが減るほど霧が晴れる
    document.body.style.setProperty('--fog', rt.length ? (0.03 + 0.16 * (openR / rt.length)).toFixed(2) : 0.1);

    renderCarry();

    $('nextline').innerHTML = nudge && open.length
      ? `<span class="nudge">手が止まってる？<button class="linkbtn" data-act="reset-menu">30秒だけ壊す</button><button class="linkbtn x" data-act="nudge-x" aria-label="閉じる">×</button></span>`
      : '';
    if (!open.length) {
      list.innerHTML = rt.length ? '' : '<li class="empty">まだ何もない。殴り書きしよう。</li>';
    } else {
      const prevEdit = $('editInput'), editVal = prevEdit && prevEdit.dataset.id === editFor ? prevEdit.value : null, editFocused = !!prevEdit && document.activeElement === prevEdit;
      const nameCell = (x, extra) => (editFor === x.id
        ? `<span class="txt"><input class="edit-in" id="editInput" data-id="${x.id}" maxlength="80" enterkeyhint="done" autocomplete="off" aria-label="タスク名" value="${esc(editVal ?? x.text)}"></span>`
        : `<span class="txt">${esc(x.text)}${extra || ''}</span>`);
      const editBtn = (x) => (editFor === x.id ? '' : `<button class="subbtn editbtn" data-act="edit-open" data-id="${x.id}" title="タスク名を編集" aria-label="タスク名を編集">✎</button>`);
      list.innerHTML = open.map((t, i) => {
        const isNext = next && t.id === next.id;
        const kind = t.type === 'thinking'
          ? `<span class="kind ${CV && CV.chip(t) === '作る' ? 'stage' : ''}">${CV ? CV.chip(t) : '思考'}</span>`
          : t.work > 60000 ? `<span class="kind">▶ ${Math.round(t.work / 60000)}分</span>` : '';
        const ks = kids(t.id), ok = ks.filter((k) => k.status === 'open');
        const ripe = ks.length > 0 && !ok.length;
        const subChip = ks.length ? `<span class="kind sub ${ripe ? 'ripe' : ''}">${ripe ? '本体を壊せ' : `サブ ${ks.length - ok.length}/${ks.length}`}</span>` : '';
        const adding = subOpenFor === t.id;
        const subs = ok.length || adding ? `<ul class="subs">${ok.map((k) => `<li class="card sub ${fresh.has(k.id) ? '' : 'nofx'}" data-id="${k.id}" tabindex="0" style="--r:${(k.r / 2).toFixed(2)}deg">
            <div class="row"><span class="grip" data-grip title="ドラッグで並び替え">⠿</span>${nameCell(k, k.tags && k.tags.length ? `<span class="tgs">${tagChips(k)}</span>` : '')}${editBtn(k)}</div></li>`).join('')}
            ${adding ? `<li class="subadd"><input id="subInput" maxlength="80" enterkeyhint="done" autocomplete="off" placeholder="サブタスクを書く（Enterで追加）"><button class="linkbtn" data-act="sub-builder" data-id="${t.id}">ゴールから考える</button></li>` : ''}</ul>` : '';
        return `<li class="group" data-gid="${t.id}"><div class="card ${fresh.has(t.id) ? '' : 'nofx'} ${isNext ? 'is-next breathe' : ''} ${ripe ? 'ripe' : ''}" data-id="${t.id}" tabindex="0" style="--r:${t.r}deg">
          ${isNext ? '<span class="tag">NEXT</span>' : ''}
          <div class="row"><span class="grip" data-grip title="ドラッグで並び替え">⠿</span><span class="num">${i + 1}</span>${nameCell(t, t.tags && t.tags.length ? `<span class="tgs">${tagChips(t)}</span>` : '')}${kind}${subChip}${editBtn(t)}<button class="subbtn" data-act="sub-open" data-id="${t.id}" title="サブタスクを追加" aria-label="サブタスクを追加">＋</button></div>
        </div>${subs}</li>`;
      }).join('');
      list.querySelectorAll('.card').forEach((li) => attachPress(li, task(li.dataset.id)));
      list.querySelectorAll('[data-grip]').forEach((h) => h.addEventListener('pointerdown', gripDown));
      const si = $('subInput');
      if (si) bindSubInput(si);
      const ei = $('editInput');
      if (ei) bindEditInput(ei, editFocused);
    }
    if (!open.some((t) => t.id === subOpenFor)) subOpenFor = null;
    if (editFor && !(task(editFor) && task(editFor).status === 'open' && $('editInput'))) editFor = null;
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

  // ---------- のこり件数の箱：残りに応じてイラストと言葉が変わる ----------
  const ILL = {
    empty: '<path d="M44 8l12 12-30 30-14 2 2-14z"/><path d="M38 14l12 12"/><path d="M10 56h44"/>',
    calm: '<path d="M14 30h30v8a15 15 0 0 1-30 0z"/><path d="M44 33h4a6 6 0 0 1 0 12h-5"/><path class="steam" d="M22 22c-3-4 3-6 0-10M30 22c-3-4 3-6 0-10M38 22c-3-4 3-6 0-10"/><path d="M10 57h40"/>',
    mid: '<path d="M4 56 24 22l9 14 7-10 20 30z"/><path d="M24 22v-12l9 4-9 4"/><circle class="climber" cx="34" cy="40" r="3.5" fill="currentColor"/>',
    spurt: '<circle cx="42" cy="13" r="5"/><path d="M40 19 33 34"/><path d="M37 24l9 5M37 24l-9 1"/><path d="M33 34l9 8-3 11M33 34l-9 7-9-3"/><path class="speed" d="M4 24h12M2 33h11M6 42h11"/>',
    last: '<path class="flame" d="M32 5c3 10 15 15 15 30a15 15 0 0 1-30 0c0-8 6-11 6-19 4 4 6 8 6 13 3-7 3-15 3-24z"/><path d="M32 36c2 4 6 6 6 11a6 6 0 0 1-12 0c0-4 4-6 6-11z"/>',
    done: '<path d="M20 10h24v12a12 12 0 0 1-24 0z"/><path d="M20 14h-6a6 6 0 0 0 6 10M44 14h6a6 6 0 0 1-6 10"/><path d="M32 34v8M22 54h20M26 42h12M26 42v12M38 42v12"/><path class="spark" d="M8 8l3 3M56 8l-3 3M6 30h4M54 30h4"/>',
    later: '<rect x="10" y="14" width="44" height="40" rx="5"/><path d="M10 26h44M22 8v10M42 8v10"/><path d="M22 38h6M36 38h6M22 46h6"/>',
  };
  function tabsumHTML(rt, openR) {
    let st, msg, num = '';
    if (tab) { st = 'later'; msg = `${DAYNAME[tab]}やること`; num = `<b>${dayTasks(tab).length}</b><span class="u">個</span>`; }
    else if (!rt.length) { st = 'empty'; msg = '今日やることを書こう'; }
    else {
      const done = rt.length - openR, r = openR / rt.length;
      num = `<b>${openR}</b><span class="u">個</span><span class="of">/ ${rt.length}</span>`;
      if (!openR) { st = 'done'; msg = '全部ぶったおした！'; num = `<b>${done}</b><span class="u">個 やりきった</span>`; }
      else if (openR === 1) { st = 'last'; msg = 'ラスト1個！いけ！'; }
      else if (done && (openR === 2 || r <= 1 / 3)) { st = 'spurt'; msg = 'あと少し！スパート！'; }
      else if (done && r <= 2 / 3) { st = 'mid'; msg = 'いい流れ。この調子'; }
      else { st = 'calm'; msg = 'まずは1つ。落ち着いていこう'; }
    }
    const pct = !tab && rt.length ? Math.round(((rt.length - openR) / rt.length) * 100) : 0;
    return `<div class="sumbox st-${st}"><svg class="ill" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ILL[st]}</svg>
      <div class="sumtx"><div class="msg">${msg}</div>${num ? `<div class="num">${!tab && rt.length && openR ? '<span class="k">のこり</span>' : ''}${num}</div>` : ''}
      ${!tab && rt.length ? `<div class="bar"><i style="width:${pct}%"></i></div>` : ''}</div></div>`;
  }
  function renderCarry() {
    const old = S.tasks.filter((t) => !t.parent && t.status === 'open' && t.date < today());
    $('carry').innerHTML = old.length ? `<div class="carry">前の日の残り ${old.length}件。今日もやるものだけ選んで入れる（自動では入れない）。
      <div class="row">${old.slice(0, 8).map((t) => `<button class="chip" data-act="carry" data-id="${t.id}">＋ ${esc(t.text)}</button>`).join('')}
      <button class="linkbtn" data-act="carry-stock">残りはストックへ</button><button class="linkbtn" data-act="carry-drop">残りは手放す</button></div></div>` : '';
  }
  // ---------- 明日・明後日 ----------
  function renderFuture(off) {
    const ts = dayTasks(off);
    $('carry').innerHTML = ''; $('after').innerHTML = '';
    $('nextline').innerHTML = `<span>${md(addDays(today(), off))}（${DAYNAME[off]}）にやること。「今日へ」で今日の一覧に入る。</span>`;
    list.innerHTML = ts.length ? ts.map((t) => `<li class="group"><div class="card later nofx" data-id="${t.id}" style="--r:${(t.r / 2).toFixed(2)}deg">
        <div class="row"><button class="txt tbtn" data-act="later-open" data-id="${t.id}">${esc(t.text)}${t.tags && t.tags.length ? `<span class="tgs">${tagChips(t)}</span>` : ''}</button>
        <button class="today-btn" data-act="to-today" data-id="${t.id}">今日へ →</button></div></div></li>`).join('')
      : `<li class="empty">${DAYNAME[off]}の予定はまだない。下に書くと${DAYNAME[off]}の一覧に入る。</li>`;
    fresh.clear();
    $('addHint').textContent = `Enterで${DAYNAME[off]}に追加 / Shift+Enterで改行`;
  }
  function laterSheet(t) {
    const off = [1, 2].find((i) => t.date === addDays(today(), i)) || 1, other = off === 1 ? 2 : 1;
    sheet(`<h2>${esc(t.text)}</h2><p class="sub">${DAYNAME[off]}にやる予定。</p>
      ${tagRow(t)}
      <div style="display:flex;flex-direction:column;gap:8px;margin-top:18px">
        <button class="btn" data-act="to-today" data-id="${t.id}">今日やる</button>
        <button class="btn quiet" data-act="to-day" data-d="${other}" data-id="${t.id}">${DAYNAME[other]}にする</button>
        <button class="btn quiet" data-act="to-stock" data-id="${t.id}">ストックに入れる</button>
        <button class="btn quiet" data-act="stock-del" data-id="${t.id}">消す</button></div>`);
  }
  // ---------- ストック（いつかやる箱）：モーダルで開く ----------
  // 開いている親（サブタスク表示中）・サブタスク追加中の親・名前を編集中のタスク
  const Stk = { open: new Set(), subFor: null, edit: null };
  function stockModal(focus) {
    const stk = stockTasks();
    const name = (x, cls, inner) => (Stk.edit === x.id
      ? `<input class="stk-edit ${cls}" id="stkEdit" data-id="${x.id}" maxlength="80" enterkeyhint="done" autocomplete="off" aria-label="名前" value="${esc(x.text)}">`
      : inner);
    const editBtn = (x) => (Stk.edit === x.id ? '' : `<button class="sbtn" data-act="stk-edit" data-id="${x.id}" title="名前を編集" aria-label="名前を編集">✎</button>`);
    const row = (t) => {
      const ks = openKids(t.id), shown = Stk.open.has(t.id) || Stk.subFor === t.id;
      const tog = ks.length ? `<button class="stog" data-act="stk-tog" data-id="${t.id}" aria-expanded="${shown}" title="サブタスクを${shown ? '隠す' : '表示'}">${shown ? '▾' : '▸'}<small>${ks.length}</small></button>` : '<span class="stog-sp"></span>';
      const subs = shown ? `<div class="ssubs">${ks.map((k) => `<div class="ssub"><span class="dot">・</span>${name(k, 'sub', `<button class="t tbtn" data-act="stk-subopen" data-id="${k.id}" title="タグをつける">${esc(k.text)}${k.tags && k.tags.length ? `<span class="tgs">${tagChips(k)}</span>` : ''}</button>`)}${editBtn(k)}</div>`).join('')}
        ${Stk.subFor === t.id ? `<div class="ssub"><span class="dot">＋</span><input class="stk-subin" id="stkSubIn" maxlength="80" enterkeyhint="done" autocomplete="off" placeholder="サブタスクを書く（Enterで追加）"></div>` : ''}</div>` : '';
      return `<div class="sgrp" data-id="${t.id}"><div class="srow"><span class="grip sgrip" data-sgrip title="ドラッグで並び替え">⠿</span>${tog}${name(t, '', `<button class="t tbtn" data-act="stock-open" data-id="${t.id}">${esc(t.text)}${t.tags && t.tags.length ? `<span class="tgs">${tagChips(t)}</span>` : ''}</button>`)}
        ${editBtn(t)}<button class="sbtn" data-act="stk-sub" data-id="${t.id}" title="サブタスクを追加" aria-label="サブタスクを追加">＋</button>
        <button class="today-btn" data-act="to-day" data-d="${tab}" data-id="${t.id}" data-from="stock">${DAYNAME[tab]}へ</button></div>${subs}</div>`;
    };
    sheet(`<h2>ストック</h2><p class="sub">いつかやること。タップでタグ付け（サブタスクも）、⠿で並び替え、✎で名前を直す、＋でサブタスク、「${DAYNAME[tab]}へ」で${DAYNAME[tab]}の一覧に入る。</p>
      <div class="stock-add"><input id="stockIn" maxlength="80" placeholder="いつかやることを書く（Enterで追加）" enterkeyhint="done" autocomplete="off"></div>
      <div class="stock-list">${stk.length ? stk.map(row).join('') : '<p class="sub" style="margin:8px 0 0">まだ空っぽ。思いついた「いつか」をここに。</p>'}</div>
      <button class="btn small" style="margin-top:16px" data-act="sheet-close">閉じる</button>`);
    const i = $('stockIn');
    i.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
      e.preventDefault(); const v = i.value.trim(); if (!v) return;
      const t = newTask(v.slice(0, 80)); t.stock = true; t.date = null; S.tasks.push(t); save(); render();
      FX.sound.add(); FX.haptic(6); stockModal(true);
    });
    $('sheetInner').querySelectorAll('[data-sgrip]').forEach((g) => g.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      dragSort(e, g.closest('.sgrp'), '.sgrp', $('sheet'), (ids) => { reorder(ids, false); stockModal(); });
    }));
    const ed = $('stkEdit');
    if (ed) {
      const id = ed.dataset.id; let done = false; // Enter / Esc で閉じた後の blur（描き直しで欄が消えるとき）は無視
      ed.addEventListener('keydown', (e) => {
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done = true; Stk.edit = null; stockModal(); }
        else if (e.key === 'Enter') { e.preventDefault(); done = true; stkSaveEdit(ed); Stk.edit = null; stockModal(); }
      });
      // 欄の外へ：値はすぐ保存。ほかのボタンを押した場合はそちらの描画に任せる
      ed.addEventListener('blur', () => { if (done) return; done = true; stkSaveEdit(ed); setTimeout(() => { if (Stk.edit === id && document.activeElement !== $('stkEdit')) { Stk.edit = null; stockModal(); } }, 200); });
      ed.focus(); ed.setSelectionRange(ed.value.length, ed.value.length);
    }
    const si = $('stkSubIn');
    if (si) {
      const pid = Stk.subFor;
      si.addEventListener('keydown', (e) => {
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); Stk.subFor = null; stockModal(); return; }
        if (e.key !== 'Enter') return;
        e.preventDefault(); const v = si.value.trim(), p = task(pid);
        if (!v || !p) { Stk.subFor = null; stockModal(); return; }
        const k = newTask(v.slice(0, 80)); k.parent = p.id; k.date = p.date; k.round = p.round; k.ord = Date.now();
        S.tasks.push(k); save(); FX.sound.add(); FX.haptic(6); Stk.open.add(pid); stockModal();
      });
      si.addEventListener('blur', () => setTimeout(() => {
        if (Stk.subFor === pid && document.activeElement !== $('stkSubIn') && !$('stkSubIn')?.value.trim()) { Stk.subFor = null; stockModal(); }
      }, 200));
      if (!ed) si.focus();
    }
    if (focus) setTimeout(() => $('stockIn') && $('stockIn').focus(), 30);
  }
  function stkSaveEdit(ed = $('stkEdit')) {
    const t = ed && task(ed.dataset.id); if (!t) return;
    const v = ed.value.replace(/\s+/g, ' ').trim().slice(0, 80);
    if (v && v !== t.text) { t.text = v; save(); render(); FX.sound.tick(); }
  }
  function toToday(t) {
    const d = day(), rt = roundTasks();
    if (rt.length && rt.every((x) => x.status !== 'open')) d.round++;
    if (d.closed) d.closed = false;
    t.stock = false; t.date = today(); t.round = d.round; t.ord = Date.now();
    kids(t.id).forEach((k) => { k.date = t.date; k.round = t.round; });
    fresh.add(t.id);
  }
  function toStock(t) {
    t.stock = true; t.date = null; t.ord = Date.now();
    kids(t.id).forEach((k) => { k.date = null; });
    if (day().nextId === t.id) day().nextId = null;
  }
  function toDay(t, off) {
    if (!off) return toToday(t);
    t.stock = false; t.date = addDays(today(), off); t.round = 1; t.ord = Date.now();
    kids(t.id).forEach((k) => { k.date = t.date; k.round = 1; });
    if (day().nextId === t.id) day().nextId = null;
  }
  // ストックのサブタスク：タグをつける
  function stockSubSheet(k) {
    const p = task(k.parent);
    sheet(`<button class="linkbtn" data-act="stock" style="margin:-6px 0 8px">‹ ストック一覧</button>${p ? `<div class="parentof">「${esc(p.text)}」のサブタスク</div>` : ''}<h2>${esc(k.text)}</h2><p class="sub">タグをつけておくと、やるものを選びやすい。</p>
      ${tagRow(k)}`);
  }
  function stockSheet(t) {
    sheet(`<button class="linkbtn" data-act="stock" style="margin:-6px 0 8px">‹ ストック一覧</button><h2>${esc(t.text)}</h2><p class="sub">タグをつけておくと、やるものを選びやすい。</p>
      ${tagRow(t)}
      <div style="display:flex;flex-direction:column;gap:8px;margin-top:18px">
        <button class="btn" data-act="to-today" data-id="${t.id}" data-from="stock">今日やる</button>
        <div class="two"><button class="btn quiet" data-act="to-day" data-d="1" data-id="${t.id}">明日やる</button><button class="btn quiet" data-act="to-day" data-d="2" data-id="${t.id}">明後日やる</button></div>
        <button class="btn quiet" data-act="stock-del" data-id="${t.id}" data-from="stock">消す</button></div>`);
  }

  // ---------- input ----------
  const input = $('addInput');
  function autosize() { input.style.height = 'auto'; input.style.height = input.scrollHeight + 'px'; $('addForm').classList.toggle('has-text', !!input.value.trim()); }
  // 虹色の点線枠：入力欄の大きさに合わせる
  (() => {
    const svg = document.querySelector('.inbox .rainbow'), rect = svg && svg.querySelector('rect'); if (!rect) return;
    const fit = () => { const r = svg.getBoundingClientRect(); rect.setAttribute('width', Math.max(0, r.width - 2)); rect.setAttribute('height', Math.max(0, r.height - 2)); };
    new ResizeObserver(fit).observe(svg); fit();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) svg.querySelectorAll('animateTransform').forEach((x) => x.remove());
  })();
  input.addEventListener('input', autosize);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); addFromInput(); }
  });
  $('addForm').addEventListener('submit', (e) => { e.preventDefault(); addFromInput(); });
  function addFromInput() {
    const lines = input.value.split(/\n/).map((s) => s.replace(/^[\s・\-*●□☐✓\d.)、]+/, '').trim()).filter(Boolean);
    if (!lines.length) return;
    if (tab) {
      lines.forEach((l) => { const t = newTask(l.slice(0, 80)); t.date = addDays(today(), tab); t.round = 1; S.tasks.push(t); });
      input.value = ''; autosize(); save(); render(); FX.sound.add(); FX.haptic(8);
      return;
    }
    const d = day(), rt = roundTasks();
    if (rt.length && rt.every((t) => t.status !== 'open')) d.round++; // 新しいラウンド
    if (d.closed) d.closed = false;
    lines.forEach((l) => { const t = newTask(l.slice(0, 80)); S.tasks.push(t); fresh.add(t.id); });
    input.value = ''; autosize(); save(); render();
    requestAnimationFrame(() => { const c = list.querySelectorAll('.card:not(.sub)'); const last = c[c.length - 1]; if (last && last.getBoundingClientRect().bottom > innerHeight - 90) last.scrollIntoView({ block: 'center', behavior: 'smooth' }); });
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
    const card = e.currentTarget.closest('.card');
    if (card.dataset.dying) return;
    const isSub = card.classList.contains('sub');
    dragSort(e, isSub ? card : card.closest('.group'), isSub ? '.card.sub' : '.group', null, (ids) => reorder(ids, !isSub));
  }
  // つまみで並び替え（一覧・ストック共通）。scroller は端で自動スクロールする要素（null なら画面）
  function dragSort(e, item, sel, scroller, done) {
    const h = e.currentTarget, box = item.parentElement;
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
      const top = scroller ? scroller.getBoundingClientRect().top : 0, bottom = scroller ? scroller.getBoundingClientRect().bottom : innerHeight;
      if (lastY < top + E) v = -(top + E - lastY) / 4; else if (lastY > bottom - E) v = (lastY - (bottom - E)) / 4;
      const sy = () => (scroller ? scroller.scrollTop : scrollY);
      if (v) { const y0 = sy(); if (scroller) scroller.scrollTop += v; else scrollBy(0, v); startY -= sy() - y0; update(); }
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
      if (ids.join() !== before) { done(ids); FX.haptic(10); }
    };
    addEventListener('pointermove', move, { passive: false }); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  }

  // ---------- サブタスク ----------
  // ---------- タスク名の編集（✎）：Enter / 欄の外で確定、Esc で取り消し ----------
  function saveEditValue() {
    const ei = $('editInput'), t = task(editFor);
    if (!ei || !t) return;
    const v = ei.value.replace(/\s+/g, ' ').trim().slice(0, 80);
    if (v && v !== t.text) { t.text = v; save(); FX.sound.tick(); }
  }
  function openEdit(id) {
    if (editFor && editFor !== id) saveEditValue(); // 別のタスクの ✎ を押したら、編集中だったほうを確定
    editFor = id; subOpenFor = null; render();
    const ei = $('editInput'); if (ei) { ei.focus(); ei.setSelectionRange(ei.value.length, ei.value.length); }
  }
  function closeEdit(commit) {
    if (commit) saveEditValue();
    editFor = null; render();
  }
  function bindEditInput(ei, refocus) {
    if (refocus) { ei.focus(); ei.setSelectionRange(ei.value.length, ei.value.length); }
    ei.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') { e.preventDefault(); closeEdit(false); }
      else if (e.key === 'Enter') { e.preventDefault(); closeEdit(true); }
    });
    ei.addEventListener('blur', () => setTimeout(() => {
      if (!editFor || document.activeElement === $('editInput')) return; // 再描画で付け直しただけ
      closeEdit(true);
    }, 150));
  }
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
    const k = $('kills'); k.textContent = kills(); k.classList.remove('pop'); void k.offsetWidth; k.classList.add('pop');
    const rt = roundTasks(); $('remain').innerHTML = `${rt.filter((t) => t.status === 'open').length}<small>/${rt.length}</small>`;
  }

  function endTask(t, kind, extra = {}) {
    const snap = JSON.stringify(t);
    const ks = t.parent ? [] : openKids(t.id), kSnaps = ks.map((k) => JSON.stringify(k));
    const entry = { id: uid(), at: Date.now(), date: today(), kind, taskId: t.id, text: t.text, ...(t.parent ? { sub: true } : {}), ...extra };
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
  const SCREENS = ['entry', 'define', 'doing', 'game', 'restart', 'rest', 'wake', 'closed', 'dash'];
  function show(name) {
    curScreen = name;
    if (IG) IG.setScreen(name);
    if (name === 'today' && afterReset) { afterReset = false; setTimeout(() => IG && IG.event('reset'), 80); }
    SCREENS.forEach((s) => $(s).classList.toggle('hidden', s !== name));
    $('dock').classList.toggle('hidden', name !== 'doing');
    menuClose();
    $('stockFab').classList.toggle('hidden', name !== 'today');
    if (name !== 'today') { const el = $(name); el.classList.remove('screen-enter'); void el.offsetWidth; el.classList.add('screen-enter'); el.scrollTop = 0; }
    if (name === 'today') render(); else renderResume();
  }

  // ================= STAGE ENTRY（着手の瞬間） =================
  const streaks = $('streaks');
  streaks.innerHTML = Array.from({ length: 28 }, (_, i) => `<i style="--a:${(i / 28) * 360 + rnd(-5, 5)}deg;top:${50 + rnd(-2, 2)}%"></i>`).join('');
  let entryId = null;
  function openEntry(id) {
    tagManage = false;
    const t = task(id); if (!t) return; entryId = id;
    if (CV.migrate(t)) save();
    const th = CV.isThink(t) ? t.think : null;
    const resume = t.parent ? '' : CV.entryHTML(t);
    const main = resume || th || t.parent
      ? `${resume}
         <button class="btn" data-act="go">${resume ? '続きから始める' : '作業を始める'}</button>
         <button class="btn ghost" data-act="go5">まず5分だけ</button>`
      : `<button class="btn" data-act="go">はじめる</button>
         <button class="btn ghost" data-act="go5">まず5分だけ</button>
         <button class="btn ghost" data-act="go-think">考える仕事として始める<br><small style="font-weight:400;color:var(--muted)">ゴール → 吐き出す → まとめる → 決める → 動かす</small></button>`;
    $('entryInner').innerHTML = `
      <div class="label">${t.parent ? 'MISSION' : t.type === 'thinking' ? 'THINKING STAGE' : 'STAGE'}</div>
      ${t.parent && task(t.parent) ? `<div class="parentof">「${esc(task(t.parent).text)}」のサブタスク</div>` : ''}
      <h2 class="display">${esc(t.text)}</h2>
      ${tagRow(t)}
      ${IG && IG.eventLine('start') ? `<div class="ign-line">${esc(IG.eventLine('start'))}</div>` : ''}
      <div class="main">${main}</div>
      <div class="ends">
        <button class="btn quiet small" data-act="end-done">終わった → 壊す</button>
        <button class="btn quiet small" data-act="end-drop">やめる</button>
        <button class="btn quiet small" data-act="end-release">延期する</button>
        ${t.parent ? '' : '<button class="btn quiet small" data-act="end-stock">ストックに戻す</button>'}
        ${t.parent ? '' : `<button class="btn quiet small" data-act="sub-from-entry">${kids(t.id).length ? 'ミッションを足す' : 'ミッションに分ける'}</button>`}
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

  // ================= 思考タスク（CONVERGE ENGINE：js/converge.js） =================
  function startThinking(t, five) {
    CV.init(t); save();
    if (run && run.ids.includes(t.id)) { run.id = t.id; resumeDoing(); return; }
    launch(t, five);
  }
  // サブタスク（ミッション）は親の取り組み画面で開く
  function startTask(tk, five) {
    if (run && run.ids.includes(tk.id)) { run.id = tk.id; resumeDoing(); return; } // 並行中のタスクは今の集中画面へ戻り、止めたタイマーを続きから
    if (tk.parent && task(tk.parent)) { const R = task(tk.parent); Object.assign(CV.focus(R), { mid: tk.id, view: null }); save(); entryId = R.id; return launch(R, five); }
    launch(tk, five);
  }
  // ================= NOW DOING =================
  let run = null; // { ids: 並んでいるタスク（表示順）, id: 表示中タスク, seg: 開始時刻|null, pomo }
  let timerIv = 0;
  function openDoing(t, five) {
    if (!t.startedAt) t.startedAt = Date.now();
    awayEnd(); pauseRun(); // 動いている run を置き換える前に、ここまでの時間を記録
    run = { ids: [t.id], id: t.id, seg: Date.now(), pomo: null };
    pomoStart('work', five ? 5 * MIN : WORK, five ? 'まず5分' : '集中');
    if (five) run.pomo.then20 = true;
    save(); show('doing'); renderDoing(); startTimer();
    CV.enter(t);
  }
  function curTask() { return run && task(run.id); }
  // ダッシュボード用：時間の記録（作業・ゲーム・休憩）。日ごとの記録として同期される
  function logTime(what, start, end, extra) {
    if (!start || !(end - start >= 5000)) return; // 5秒未満は記録しない
    S.log.push({ id: uid(), at: start, end, date: ymd(new Date(start)), kind: 'time', what, ...extra });
  }
  // 作業時間は並んでいるタスク数で等分して記録（Parallel.split）
  function pauseRun() {
    if (!run || !run.seg) return;
    const now = Date.now();
    Parallel.split(run.seg, now, run.ids).forEach((x) => { const t = task(x.id); if (!t) return; t.work += x.end - x.at; logTime('work', x.at, x.end, { taskId: t.id, text: t.text }); });
    run.seg = null; save();
  }
  function resumeRun() { if (run && !run.seg) run.seg = Date.now(); }
  // ---------- 一時停止（別件）：作業タイマーを止め、止めている間は「別件」として記録 ----------
  function awayStart() {
    if (!run || run.away || !run.pomo || run.pomo.phase !== 'work') return;
    pauseRun(); pomoHold(); run.away = Date.now(); save(); renderDoing(); FX.sound.tick(); FX.haptic(8);
  }
  // resume=true なら作業タイマーを続きから動かす。false は別件を締めるだけ（一覧へ・停止・完了など）
  function awayEnd(resume) {
    if (!run || !run.away) return;
    logTime('other', run.away, Date.now(), { label: '別件', taskId: run.id });
    run.away = null;
    if (resume) { pomoGo(); resumeRun(); }
    save();
  }
  const pauseBtn = () => (!run || !run.pomo || (run.pomo.phase !== 'work' && !run.away) ? ''
    : run.away ? '<button class="btn small pause-btn on" data-act="doing-resume" title="別件を終えて、作業タイマーを続きから動かす">▶ 再開</button>'
      : '<button class="btn quiet small pause-btn" data-act="doing-pause" title="タイマーを止める。止めている間は「別件」として記録">一時停止</button>');
  // ---------- 並行タスク：タイマーは1つ、表示中のタスクを切り替えて行き来する ----------
  const runIds = () => (run ? run.ids : []);
  function addParallel(t) {
    if (!run || !t || run.ids.includes(t.id) || run.ids.length >= Parallel.MAX) return false;
    const going = !!run.seg; pauseRun(); // ここまでを今の分母で確定
    run.ids.push(t.id); if (!t.startedAt) t.startedAt = Date.now();
    CV.leave(curTask()); run.id = t.id;
    if (going) resumeRun(); save(); return true;
  }
  function dropParallel(id) {
    if (!run || !run.ids.includes(id)) return;
    const going = !!run.seg; pauseRun();
    const i = run.ids.indexOf(id); run.ids.splice(i, 1);
    if (run.id === id) run.id = run.ids[Math.max(0, i - 1)];
    if (going && run.ids.length) resumeRun(); save();
  }
  function showTask(id) {
    if (!run || !run.ids.includes(id) || run.id === id) return;
    CV.leave(curTask()); run.id = id;
    const p = run.pomo; if (p && p.phase === 'work' && p.left == null) resumeRun(); // 別タスクのクリア画面で止まった計測を再開
    renderDoing(); CV.enter(curTask());
  }
  // 一覧へ：タイマーを止めて一覧に戻る。run は残し、一覧右下の「再開」で続きから
  function parkRun() {
    const t = curTask(); if (t) CV.leave(t);
    awayEnd(); pauseRun(); const p = run && run.pomo; if (p && p.left == null) p.left = Math.max(0, p.end - Date.now());
    clearInterval(timerIv); closeSheet(); show('today');
  }
  function resumeDoing() {
    if (!run || !curTask()) { show('today'); return; }
    show('doing'); pomoGo(); if (!run.pomo || run.pomo.phase === 'work') resumeRun(); startTimer(); renderDoing(); CV.enter(curTask());
  }
  // 停止：タイマーをリセットして一覧へ（ここまでの作業時間は記録済み）
  function stopRun() {
    const t = curTask(); if (t) CV.leave(t);
    awayEnd(); pauseRun(); clearInterval(timerIv); run = null; closeSheet(); show('today');
  }
  function renderResume() {
    let r = null; try { r = run; } catch (e) { return; } // 起動直後（run 宣言前）
    if (r && curScreen === 'today') pruneRun();
    const b = $('resumeFab'), on = !!run && !run.seg && curScreen === 'today' && !!curTask();
    b.classList.toggle('hidden', !on); if (!on) return;
    const p = run.pomo, n = run.ids.length;
    b.querySelector('small').textContent = `${p ? fmt(Math.max(0, pomoLeft(p)) + 999) : ''}${n > 1 ? `・${n}件` : ''}`;
    b.title = `再開：${curTask().text}`;
  }
  function startTimer() { clearInterval(timerIv); timerIv = setInterval(tickTimer, 500); tickTimer(); }
  // ---------- ポモドーロ：25分集中 → 3分リセット → 25分…（まず5分なら 5分 → 20分 → 3分 → 25分…） ----------
  const MIN = 60000, WORK = 25 * MIN, BREAK = 3 * MIN;
  function pomoStart(phase, ms, label) { run.pomo = { phase, end: Date.now() + ms, total: ms, left: null, label }; }
  function pomoLeft(p) { return p.left != null ? p.left : p.end - Date.now(); }
  function pomoHold() { const p = run && run.pomo; if (p && p.phase === 'work' && p.left == null) p.left = Math.max(0, p.end - Date.now()); }
  function pomoGo() { const p = run && run.pomo; if (p && p.left != null) { p.end = Date.now() + p.left; p.left = null; } }
  function onDoing() { return !$('doing').classList.contains('hidden'); }
  function pomoNext() {
    const p = run.pomo;
    if (p.phase === 'work' && p.then20) {
      pomoStart('work', 20 * MIN, '集中');
      FX.sound.stage(); FX.haptic([20, 40, 20]); FX.banner('<small>5分 着手できた</small>このまま20分', 'stage');
    } else if (p.phase === 'work') {
      pauseRun(); pomoStart('break', BREAK, 'リセット');
      FX.sound.stage(); FX.softGlow(innerWidth / 2, innerHeight / 3); FX.haptic([20, 40, 20]);
      FX.banner('<small>25 MIN</small>おつかれ！', 'stage');
      if (onDoing()) breakSheet();
    } else {
      if ($('breakSheet')) closeSheet();
      logTime('rest', p.end - p.total, Date.now(), { label: 'ポモドーロ休憩' });
      resumeRun(); pomoStart('work', WORK, '集中');
      FX.sound.whoosh(); FX.haptic([10, 30, 20]); FX.banner('<small>RESET OK</small>次の25分', 'stage');
    }
  }
  function breakSheet() {
    sheet(`<div id="breakSheet"></div><h2>25分、おつかれ。</h2><p class="sub">3分のリセットタイム。ミニゲームで頭を切り替えてもいい。<br>終わると次の25分が自動で始まる。</p>
      <div class="opt-list">
        <button class="opt" data-act="game" data-g="smash"><span class="ic">💥</span><div>SMASH<small>何も考えずに壊す（衝撃・発散）</small></div></button>
        <button class="opt" data-act="game" data-g="wipe"><span class="ic">🫧</span><div>WIPE<small>曇りを拭って晴らす（混乱 → 明快）</small></div></button>
        <button class="opt" data-act="sheet-close"><span class="ic">☕</span><div>そのまま休む<small>画面から離れて、伸びをする</small></div></button>
      </div>`);
  }
  const RING = 2 * Math.PI * 44;
  function tickTimer() {
    if (pruneRun() && curScreen === 'doing') { renderDoing(); return; } // 表示中タスクが変わったら描き直す（renderDoing が tickTimer を呼ぶ）
    const t = curTask(), el = $('timer'); if (!t || !el || !run || !run.pomo) return;
    if (t.think) CV.tick(t);
    let p = run.pomo;
    if (p.left == null && p.end - Date.now() <= 0) { pomoNext(); p = run.pomo; }
    const left = Math.max(0, pomoLeft(p));
    if (!el.querySelector('.gauge')) el.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="trk" cx="50" cy="50" r="44"/><circle class="gauge" cx="50" cy="50" r="44" stroke-dasharray="${RING}"/></svg><div class="tm"><b></b><small></small></div>`;
    el.className = `timer pomo ph-${p.phase}${p.left != null ? ' held' : ''}`;
    el.querySelector('.gauge').style.strokeDashoffset = RING * (1 - left / p.total);
    el.querySelector('.tm b').textContent = fmt(left + 999);
    el.querySelector('.tm small').textContent = run.away ? `別件 ${fmt(Date.now() - run.away)}` : p.left != null ? '一時停止' : p.label;
  }

  // 並行中に別の経路で終わったタスクは外す
  // 終わった・やめた・今日延期したタスクは並行から外す（延期は status が open のまま日付だけ動く）
  const liveTask = (id) => { const x = task(id); return !!x && x.status === 'open' && !(x.releasedFrom === today() && x.date > today()); };
  function pruneRun() {
    if (!run || run.ids.every(liveTask)) return;
    const going = !!run.seg; pauseRun();
    const r = Parallel.prune(run.ids, run.id, liveTask);
    if (!r.ids.length) { awayEnd(); clearInterval(timerIv); run = null; if (curScreen === 'doing') show('today'); return; }
    run.ids = r.ids; run.id = r.id; if (going) resumeRun(); save();
    return true;
  }
  function tabsHtml() {
    const ids = runIds(); if (ids.length < 2) return '';
    return `<div class="ptabs" role="tablist">${ids.map((id) => { const x = task(id); return `<div class="ptab${id === run.id ? ' on' : ''}"><button data-act="ptab" data-id="${id}" role="tab" aria-selected="${id === run.id}">${esc(x ? x.text : '')}</button><button class="ptab-x" data-act="ptab-x" data-id="${id}" aria-label="並行から外す">×</button></div>`; }).join('')}${ids.length < Parallel.MAX ? '<button class="ptab-add" data-act="par-add" title="並行で追加" aria-label="並行で追加">＋</button>' : ''}</div>`;
  }
  const parBtn = () => (runIds().length === 1 ? '<button data-act="par-add" title="並行で追加" aria-label="並行で追加">＋</button>' : '');
  function parAddSheet() {
    const c = roundTasks().filter((x) => x.status === 'open' && !runIds().includes(x.id));
    sheet(`<h2>並行で進める</h2><p class="sub">タイマーは1つのまま、タブで行き来できる（最大${Parallel.MAX}つ）。作業時間は並べた数で割って記録する。</p>
      ${c.length ? `<div class="opt-list">${c.map((x) => `<button class="opt" data-act="par-pick" data-id="${x.id}"><span class="ic">＋</span><div>${esc(x.text)}</div></button>`).join('')}</div>` : '<p class="sub">今日のタスクがほかにない</p>'}`);
  }
  // 左右スワイプで前後のタスクへ（入力欄の中で始まったタッチは無視）
  let swX = null, swY = 0;
  $('doing').addEventListener('touchstart', (e) => { const q = e.touches[0]; swX = runIds().length > 1 && !e.target.closest('textarea,input') ? q.clientX : null; swY = q.clientY; }, { passive: true });
  $('doing').addEventListener('touchend', (e) => {
    if (swX == null) return; const q = e.changedTouches[0], dx = q.clientX - swX, dy = q.clientY - swY; swX = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const ids = runIds(), i = ids.indexOf(run.id), j = i + (dx < 0 ? 1 : -1); if (j < 0 || j >= ids.length) return;
    showTask(ids[j]); const f = $('doingInner').querySelector('.focus'); if (f) f.classList.add(dx < 0 ? 'slide-l' : 'slide-r');
  });
  function renderDoing() {
    pruneRun();
    const t = curTask(); if (!t) return;
    CV.render(t);
    const bar = $('doingInner').querySelector('.ptabs'), on = bar && bar.querySelector('.ptab.on'); // 並びが長いとき、表示中のタブを見える位置へ
    if (on) { const br = bar.getBoundingClientRect(), r = on.getBoundingClientRect(); if (r.left < br.left || r.right > br.right) bar.scrollLeft += r.left - br.left - (br.width - r.width) / 2; }
    tickTimer();
  }
  // ---------- STUCK（詰まった） ----------
  function stuckSheet() {
    const t = curTask(); if (!t) return;
    return CV.stuck(t);
  }
  // 作業画面から一覧へ戻って、カードを壊す
  function finishFromDoing() {
    const t = curTask(); if (!t) return;
    const id = t.id, rest = runIds().length > 1;
    if (rest) { CV.leave(t); dropParallel(id); } else { awayEnd(); pauseRun(); clearInterval(timerIv); run = null; } // 並行中ならタイマーは止めない
    closeSheet();
    show('today');
    setTimeout(() => {
      if (rest) setTimeout(() => { if (run && curScreen === 'today') { show('doing'); renderDoing(); } }, 380 + 1400); // 壊した後、残りのタスクへ戻る
      const li = list.querySelector(`.card[data-id="${id}"]`); if (!li) return;
      li.scrollIntoView({ block: 'center', behavior: 'smooth' });
      setTimeout(() => destroyTask(task(id), li, {}), 380);
    }, 250);
  }

  // ================= RESET（ミニゲーム） =================
  let restReturn = 'restart', gameFrom = null, gameAt = 0;
  function startReset(game) {
    const t = curTask();
    pauseRun(); pomoHold(); closeSheet();
    if (t) { (t.resets ||= []).push(Date.now()); save(); }
    S.lastGame = game; gameAt = Date.now(); save();
    gameFrom = t ? t.id : null; nudge = false; afterReset = true;
    show('game'); document.body.dataset.mood = 'today';
    FX.audio();
    Games.start(game, onGameEnd);
    $('gameSwitch').textContent = game === 'smash' ? 'WIPE にする' : 'SMASH にする';
  }
  let gameViaWake = false; // GAME ボタン（WAKE セッション）から始めた SMASH / WIPE
  function onGameEnd() { Games.stop(); if (gameViaWake && S.wake) { gameViaWake = false; WK.resume({ game: S.lastGame, note: (S.lastGame === 'wipe' ? 'WIPE' : 'SMASH') + ' で切り替えた' }); } else { gameViaWake = false; logTime('game', gameAt, Date.now(), { game: S.lastGame }); gameAt = 0; save(); openRestart(); } }
  function wakePlay(g) { // タイマーは wakeStart で止めて保存済み
    const t = curTask() || (S.wake && task(S.wake.taskId));
    if (t) { (t.resets ||= []).push(Date.now()); }
    S.lastGame = g; save(); nudge = false; gameViaWake = true;
    show('game'); document.body.dataset.mood = 'today'; FX.audio();
    Games.start(g, onGameEnd);
    $('gameSwitch').textContent = g === 'smash' ? 'WIPE にする' : 'SMASH にする';
  }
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
        <div class="nm"><input id="restartNext" value="${esc(CV.nextMove(t))}" ${CV.nextMove(t) !== (t.next || '') ? 'readonly' : ''} placeholder="次の一手（例：結論を一文書く）" maxlength="80"></div>` : ''}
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
    restReturn = ret; pauseRun(); pomoHold();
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
    const c = (k) => (k === 'done' ? kills() : todayLog(k).length);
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
    tagManage = false;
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
      case 'sub-open': editFor = null; openSubInput(b.dataset.id); break;
      case 'edit-open': openEdit(b.dataset.id); break;
      case 'tab': tab = +b.dataset.t; subOpenFor = null; render(); window.scrollTo({ top: 0 }); FX.sound.tick(); break;
      case 'stock': Stk.edit = null; Stk.subFor = null; stockModal(); break;
      case 'dash': DB.open(); break;
      case 'menu': if ($('menuPop').classList.contains('hidden')) menuOpen(); else menuClose(); break;
      case 'later-open': { const tk = task(b.dataset.id); if (tk) laterSheet(tk); break; }
      case 'to-stock': { const tk = task(b.dataset.id); if (!tk) break; toStock(tk); save(); closeSheet(); render(); toast('ストックに入れた'); break; }
      case 'stock-pick': stockModal(); break;
      case 'plan': PL.open(); break;
      case 'to-day': {
        const tk = task(b.dataset.id), off = +b.dataset.d; if (!tk) break; toDay(tk, off); save(); render(); FX.sound.add(); FX.haptic(8);
        if (b.dataset.from === 'stock' && stockTasks().length) stockModal(); else closeSheet();
        toast(`「${tk.text.slice(0, 14)}」を${DAYNAME[off]}に入れた`); break;
      }
      case 'to-today': {
        const tk = task(b.dataset.id); if (!tk) break; toToday(tk); save(); render(); FX.sound.add(); FX.haptic(8);
        if (b.dataset.from === 'stock') stockModal(); else closeSheet();
        toast(`「${tk.text.slice(0, 14)}」を今日に入れた`); break;
      }
      case 'stock-open': { const tk = task(b.dataset.id); if (tk) stockSheet(tk); break; }
      case 'stk-subopen': { const tk = task(b.dataset.id); if (tk) stockSubSheet(tk); break; }
      case 'stk-tog': { const id = b.dataset.id; if (Stk.open.has(id)) { Stk.open.delete(id); if (Stk.subFor === id) Stk.subFor = null; } else Stk.open.add(id); stockModal(); break; }
      case 'stk-sub': stkSaveEdit(); Stk.edit = null; Stk.subFor = b.dataset.id; Stk.open.add(b.dataset.id); stockModal(); break;
      case 'stk-edit': stkSaveEdit(); Stk.edit = b.dataset.id; Stk.subFor = null; stockModal(); break;
      case 'stock-del': {
        const tk = task(b.dataset.id); if (!tk) break;
        const gone = S.tasks.filter((x) => x.id === tk.id || x.parent === tk.id);
        S.tasks = S.tasks.filter((x) => !gone.includes(x)); save(); render(); if (b.dataset.from === 'stock') stockModal(); else closeSheet();
        toast('消した', () => { S.tasks.push(...gone); save(); render(); }); break;
      }
      case 'end-stock': { const tk = et(); toStock(tk); save(); show('today'); toast('ストックに戻した'); break; }
      case 'carry-stock': S.tasks.filter((x) => !x.parent && x.status === 'open' && x.date && x.date < today()).forEach(toStock); save(); render(); toast('ストックに移した'); break;
      case 'tag': {
        const tk = task(b.dataset.id), g = b.dataset.g; if (!tk) break;
        tk.tags = (tk.tags || []).includes(g) ? tk.tags.filter((x) => x !== g) : [...(tk.tags || []), g];
        save(); refreshTagRow(tk); FX.sound.tick(); break;
      }
      case 'tag-new': {
        const r = $('tagRow'); if (!r || r.querySelector('input')) break;
        b.insertAdjacentHTML('beforebegin', `<input class="tg-in" maxlength="10" placeholder="新しいタグ" enterkeyhint="done" autocomplete="off">`);
        const i = r.querySelector('input'), id = b.dataset.id; i.focus();
        let done = false; // Enter で確定したあと、描き直しで欄が消えるときの blur は無視
        const commit = (keep) => {
          if (done) return; done = true;
          const g = i.value.trim().slice(0, 10), tk = task(id); if (!tk) return;
          if (keep && g) { if (!allTags().includes(g)) (S.customTags ||= []).push(g); if (!(tk.tags || []).includes(g)) tk.tags = [...(tk.tags || []), g]; save(); render(); FX.sound.tick(); }
          refreshTagRow(tk);
        };
        // Enter で直接登録する（blur 頼みだと、フォーカスが外れない環境で登録されなかった）
        i.addEventListener('keydown', (e) => {
          if (e.isComposing || e.keyCode === 229) return;
          if (e.key === 'Enter') { e.preventDefault(); commit(true); }
          else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); commit(false); }
        });
        i.addEventListener('blur', () => commit(true));
        break;
      }
      case 'tag-manage': { tagManage = !tagManage; const tk = task(b.dataset.id); if (tk) refreshTagRow(tk); break; }
      case 'tag-del': {
        const g = b.dataset.g, tk = task(b.dataset.id);
        const snap = { custom: (S.customTags || []).slice(), tags: S.tasks.filter((x) => (x.tags || []).includes(g)).map((x) => [x.id, x.tags.slice()]) };
        renameTag(g, null); if (tk) refreshTagRow(tk);
        toast(`タグ「${g}」を消した${snap.tags.length ? `（${snap.tags.length}件のタスクから外した）` : ''}`, () => {
          S.customTags = snap.custom; snap.tags.forEach(([id, ts]) => { const x = task(id); if (x) x.tags = ts; }); save(); render();
          const cur = $('tagRow') && task($('tagRow').dataset.id); if (cur) refreshTagRow(cur);
        });
        break;
      }
      case 'tag-ren': {
        const g = b.dataset.g, chip = b.closest('.tg-m'), id = b.dataset.id; if (!chip || chip.querySelector('input')) break;
        chip.innerHTML = `<input class="tg-in" maxlength="10" value="${esc(g)}" enterkeyhint="done" autocomplete="off" aria-label="タグの名前">`;
        const i = chip.querySelector('input'); i.focus(); i.select();
        let done = false;
        const commit = (keep) => {
          if (done) return; done = true;
          const v = i.value.trim().slice(0, 10);
          if (keep && v && v !== g) {
            if (allTags().includes(v)) toast(`「${v}」はもうある。まとめた`);
            renameTag(g, v); FX.sound.tick();
          }
          const tk = task(id); if (tk) refreshTagRow(tk);
        };
        i.addEventListener('keydown', (e) => {
          if (e.isComposing || e.keyCode === 229) return;
          if (e.key === 'Enter') { e.preventDefault(); commit(true); }
          else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); commit(false); }
        });
        i.addEventListener('blur', () => commit(true));
        break;
      }
      case 'sub-from-entry': CV.builder(et(), 'list'); break;
      case 'sub-builder': subOpenFor = null; CV.builder(task(b.dataset.id), 'list'); break;
      case 'carry-drop': S.tasks.filter((x) => x.status === 'open' && x.date < today()).forEach((x) => { x.status = 'dropped'; x.endKind = 'drop'; S.log.push({ id: uid(), at: Date.now(), date: today(), kind: 'drop', taskId: x.id, text: x.text }); }); save(); render(); break;
      case 'focus-add': input.focus(); break;
      case 'entry-close': show('today'); break;
      case 'go': case 'go5': startTask(et(), a === 'go5'); break;
      case 'go-think': {
        const tk = curScreen === 'doing' ? t : et();
        closeSheet(); entryId = tk.id; startThinking(tk, false); break;
      }
      case 'end-done': fromEntry((tk, li) => destroyTask(tk, li, {})); break;
      case 'end-drop': fromEntry((tk, li) => dissolveTask(tk, li)); break;
      case 'end-release': releaseSheet(et()); break;
      case 'rel-to': { const d = b.dataset.d; closeSheet(); fromEntry((tk, li) => releaseTask(tk, li, d)); break; }
      case 'rel-custom': { const d = $('relDate').value; if (!d || d <= today()) return; closeSheet(); fromEntry((tk, li) => releaseTask(tk, li, d)); break; }

      case 'ptab': showTask(b.dataset.id); break;
      case 'ptab-x': dropParallel(b.dataset.id); renderDoing(); break;
      case 'par-add': parAddSheet(); break;
      case 'par-pick': closeSheet(); if (addParallel(task(b.dataset.id))) { renderDoing(); FX.haptic(10); } break;
      case 'doing-back': parkRun(); break;
      case 'doing-stop': stopRun(); break;
      case 'doing-pause': awayStart(); break;
      case 'doing-resume': awayEnd(true); renderDoing(); FX.sound.whoosh(); FX.haptic(8); break;
      case 'resume': resumeDoing(); break;
      case 'reset': startReset(S.lastGame || 'smash'); break;
      case 'wake': awayEnd(true); wakeStart(); break; // 別件を締めて、GAME の時間へ
      case 'stuck': stuckSheet(); break;
      case 'st-reset': case 'reset-menu': resetMenu(); break;
      case 'nudge-x': nudge = false; render(); break;
      case 'rs-pick-go': case 'rs-pick-5': {
        const p = pickOne(); if (!p) { show('today'); break; }
        entryId = p.id;
        startTask(p, a === 'rs-pick-5');
        break;
      }
      case 'rs-list': show('today'); break;
      case 'rs-write': show('today'); setTimeout(() => input.focus(), 50); break;
      case 'game': startReset(b.dataset.g); break;
      case 'st-rest': closeSheet(); openRest('doing'); break;
      case 'finish':
        if (!CV.isThink(t) && !kids(t.id).length) finishFromDoing(); else CV.finish(t);
        break;
      case 'ge-go': finishFromDoing(); break;

      case 'rs-go': { if (t && $('restartNext') && !$('restartNext').readOnly) { t.next = $('restartNext').value.trim(); save(); } backToDoing(); break; }
      case 'rs-stuck': if (t && $('restartNext') && !$('restartNext').readOnly) { t.next = $('restartNext').value.trim(); save(); } backToDoing(); setTimeout(stuckSheet, 300); break;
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

  function backToDoing() {
    if (!gameFrom && !curTask()) { show('today'); return; }
    afterReset = false;
    show('doing'); pomoGo(); if (!run || !run.pomo || run.pomo.phase === 'work') resumeRun(); startTimer(); renderDoing();
  }

  $('btnClose').onclick = closeSheetDay;
  const DB = DashEngine({ esc, S: () => S, task: (id) => task(id), show: (n) => show(n) });
  // 右上メニュー（今日を閉じる / 履歴 / 設定）
  function menuOpen() {
    const b = $('menuBtn'), m = $('menuPop'); if (!b) return;
    const r = b.getBoundingClientRect();
    m.classList.remove('hidden'); m.style.top = (r.bottom + 8) + 'px';
    m.style.left = Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, r.left)) + 'px';
    b.setAttribute('aria-expanded', 'true'); FX.haptic(4);
  }
  function menuClose() { $('menuPop').classList.add('hidden'); const b = $('menuBtn'); if (b) b.setAttribute('aria-expanded', 'false'); }
  $('menuPop').addEventListener('click', (e) => { if (e.target.closest('button')) menuClose(); });
  document.addEventListener('pointerdown', (e) => { if (!$('menuPop').classList.contains('hidden') && !e.target.closest('#menuPop, #menuBtn')) menuClose(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') menuClose(); });
  addEventListener('resize', menuClose);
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
  setInterval(() => { if (today() !== lastDay) { lastDay = today(); autoCarry(); if (curScreen === 'today' || curScreen === 'closed') show('today'); } }, 30000);

  // ================= GAME（切り替え / WAKE UP）：作業状態とポモドーロを止めて保存 → 仕事に戻るときだけ残り時間から再開 =================
  let WK = null;
  function wakeStart() {
    if (S.wake) { WK.open(); return; } // 多重起動しない
    const fromDoing = curScreen === 'doing' && curTask();
    const fromList = curScreen === 'today';
    const t = fromDoing ? curTask() : fromList ? null : task(entryId); if (!t && !fromList) return;
    let snap = null;
    if (fromDoing && run.pomo) {
      const p = run.pomo, wasRunning = p.left == null, left = Math.max(0, pomoLeft(p));
      snap = { phase: p.phase, left, total: p.total, label: p.label, then20: !!p.then20, wasRunning, ids: run.ids.slice() };
      p.left = left; // 止める
    }
    if (fromDoing) pauseRun(); // 作業時間に WAKE UP の時間を足さない
    closeSheet();
    S.wake = { id: uid(), taskId: t ? t.id : null, from: fromDoing ? 'doing' : fromList ? 'list' : 'entry', snap, at: Date.now(), mode: null, game: null, act: 0, beat: Date.now() };
    save(); FX.haptic(10);
    WK.open();
  }
  // GAME で過ごした時間は、画面に出ていた間だけ数える（放置・アプリを閉じていた時間は除く。WakeTime）
  function wakeLog(w, how) {
    const end = w.at + WakeTime.spent(w, Date.now());
    (S.wakeLog ||= []).push({ id: w.id, taskId: w.taskId, at: w.at, end, state: w.state || null, mode: w.mode, game: w.game, endReason: w.endReason || how, after: w.after || null });
    logTime(w.mode === 'rest' || w.mode === 'calm' ? 'rest' : w.mode === 'body' ? 'move' : 'game', w.at, end, { game: w.game, mode: w.mode, taskId: w.taskId });
    if (S.wakeLog.length > 200) S.wakeLog = S.wakeLog.slice(-200);
  }
  function wakeReturn() {
    const w = S.wake; if (!w) return; // 復帰は一度だけ
    S.wake = null; wakeLog(w, 'return'); save();
    if (w.from === 'list') { show('today'); return; }
    if (w.from === 'entry') { const t = task(w.taskId); if (t && t.status === 'open') { openEntry(t.id); return; } show('today'); toast('元のタスクはもう終わっている'); return; }
    // 並行中のタスクは、再読み込みで run が消えても snap から戻す。終わったタスクは外して残りで続ける
    const was = run && run.ids.includes(w.taskId) ? run.ids : (w.snap && w.snap.ids) || [w.taskId];
    const r = Parallel.prune(was, w.taskId, liveTask);
    if (!r.ids.length) { run = null; clearInterval(timerIv); show('today'); toast('元のタスクはもう終わっている'); return; }
    if (!run || !run.ids.includes(w.taskId)) run = { ids: r.ids, id: r.id, seg: null, pomo: null };
    run.ids = r.ids; run.id = r.id;
    if (w.snap) {
      const s = w.snap;
      run.pomo = { phase: s.phase, total: s.total, label: s.label, then20: s.then20, left: s.left, end: Date.now() + s.left };
      if (s.wasRunning) run.pomo.left = null;
    }
    const p = run.pomo;
    if (p && p.left == null && p.phase === 'work') resumeRun();
    show('doing'); renderDoing(); startTimer();
  }
  function wakeLeave() {
    const w = S.wake; if (w) { S.wake = null; wakeLog(w, 'leave'); save(); }
    if (run && w && run.id === w.taskId) { pauseRun(); clearInterval(timerIv); run = null; }
    show('today');
  }
  // 心拍：GAME（とそこから開く SMASH / WIPE）が見えている間だけ、数秒ごとに時間を積み上げる
  function wakeBeat() {
    if (!S.wake || document.visibilityState !== 'visible' || (curScreen !== 'wake' && curScreen !== 'game')) return;
    WakeTime.beat(S.wake, Date.now()); saveLocal();
  }
  setInterval(wakeBeat, 5000);
  document.addEventListener('visibilitychange', wakeBeat);
  WK = WakeEngine({ esc, save, S: () => S, task: (id) => task(id), show: (n) => show(n), ret: wakeReturn, leave: wakeLeave, play: wakePlay,
    info(id) {
      const t = task(id); if (!t) return null;
      const f = CV.focus(t), m = f && f.mid && task(f.mid);
      return { title: t.text, mission: m && m.status === 'open' ? m.text : '', next: CV.nextMove(t) || '' };
    } });

  // ================= PLAN（AIとまとめて作る） =================
  function createPlanned(items) {
    let n = 0, later = 0; const made = [];
    if (items.some((x) => !x.day)) { const d = day(), rt = roundTasks(); if (rt.length && rt.every((t) => t.status !== 'open')) d.round++; if (d.closed) d.closed = false; }
    items.forEach((it) => {
      const t = newTask(it.text.slice(0, 80));
      if (it.day) { t.date = addDays(today(), it.day); t.round = 1; later++; } else fresh.add(t.id);
      S.tasks.push(t); n++; made.push(t.id);
      (it.missions || []).forEach((m, i) => { const k = newTask(m.slice(0, 80)); k.parent = t.id; k.date = t.date; k.round = t.round; k.ord = Date.now() + i; S.tasks.push(k); made.push(k.id); });
    });
    save(); render(); FX.sound.add(); FX.haptic([8, 30, 8]);
    toast(`${n}個 作った${later ? `（うち${later}個は明日以降のタブ）` : ''}`, () => { const ids = new Set(made); S.tasks = S.tasks.filter((t) => !ids.has(t.id)); save(); render(); toast('元に戻した'); });
  }
  const PL = PlanEngine({ esc, sheet, closeSheet, toast, create: createPlanned });

  // ================= boot =================
  if (window.IgniteEngine) {
    IG = IgniteEngine({ S: () => S, saveLocal, sheet, closeSheet, toast, esc, reopenSettings: () => settingsSheet() });
    IG.mount($('ign'));
  }
  CV = ConvergeEngine({ esc, uid, sheet, closeSheet, toast, save, saveLocal, curTask: () => curTask(), tabs: () => tabsHtml(), parBtn: () => parBtn(), pauseBtn: () => pauseBtn(),
    refresh: () => { if (curScreen === 'doing' && curTask()) renderDoing(); },
    kids: (id) => kids(id), task: (id) => task(id), show: (n) => show(n),
    addKid(R, o) {
      const { first, ...f } = o, k = Object.assign(newTask(String(f.text || '').slice(0, 80)), f, { parent: R.id, date: R.date, round: R.round });
      const ks = kids(R.id), fo = ks.find((x) => x.status === 'open');
      k.ord = first && fo ? (fo.ord ?? fo.createdAt) - 1 : ks.length ? (ks[ks.length - 1].ord ?? ks[ks.length - 1].createdAt) + 1 : Date.now();
      S.tasks.push(k); fresh.add(k.id); return k;
    },
    completeKid(k) { k.status = 'done'; k.endKind = 'done'; k.endedAt = Date.now(); S.log.push({ id: uid(), at: Date.now(), date: today(), kind: 'done', taskId: k.id, text: k.text, sub: true }); },
    dropKid(k, reason) { k.status = 'dropped'; k.endKind = 'drop'; k.dropReason = reason; k.endedAt = Date.now(); S.log.push({ id: uid(), at: Date.now(), date: today(), kind: 'drop', taskId: k.id, text: k.text, sub: true, reason }); },
    reopenKid(k) { k.status = 'open'; k.endKind = null; k.endedAt = null; S.log = S.log.filter((l) => !(l.taskId === k.id && l.date === today() && (l.kind === 'done' || l.kind === 'drop'))); },
    setOrder(ids) { ids.forEach((id, i) => { const k = task(id); if (k) k.ord = i; }); },
    pause: () => pauseRun(), resume: () => { resumeRun(); startTimer(); },
    launch(R) { if (run && run.ids.includes(R.id)) { run.id = R.id; show('doing'); renderDoing(); CV.enter(R); } else { entryId = R.id; launch(R, false); } },
    backToDoing: () => backToDoing(),
    startThinking: (R) => startThinking(R, false) });
  if (S.tasks.filter((t) => !t.parent).reduce((n, t) => n + (CV.migrate(t) ? 1 : 0), 0)) save();
  if (S.wake && S.wake.from === 'list') { wakeLog(S.wake, 'reload'); S.wake = null; save(); }
  if (S.wake && task(S.wake.taskId)) WK.resume(); // 再読み込みしても、止めた残り時間と作業状態を保つ
  else if (day().closed) showClosed(false); else { show('today'); if (IG) setTimeout(() => IG.event('open'), 400); }
  autosize();
})();
