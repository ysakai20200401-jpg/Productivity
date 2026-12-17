/* DASHBOARD：その日の生産性をまとめる（作業時間・ゲーム・休憩・壊した数・7日間の推移）
   記録は S.log の kind:'time'（app.js の logTime）と done / drop。色は作業=オレンジ / ゲーム=ティール / 休憩・身体=ブルー（色覚チェック済み）/ 別件（作業画面の一時停止）=グレー */
function DashEngine(ctx) {
  const $ = (id) => document.getElementById(id);
  const { esc } = ctx;
  const CAT = [
    { k: 'work', name: '作業', c: '#ff5a1f' },
    { k: 'game', name: 'ゲーム', c: '#2fb396' },
    { k: 'rest', name: '休憩・身体', c: '#7c8cff' },
    { k: 'other', name: '別件', c: '#a39d90' },
  ];
  const catOf = (l) => (l.what === 'work' ? 'work' : l.what === 'game' ? 'game' : l.what === 'other' ? 'other' : 'rest');
  const GNAME = { smash: 'SMASH', wipe: 'WIPE', reaction: 'REACTION', brain: 'BRAIN IGNITION', switch: 'SWITCH', rhythm: 'RHYTHM RUSH', trace: 'TRACE', mix: 'QUICK MIX',
    homerun: 'HOME RUN', chicken: 'CHICKEN DASH', power: 'POWER SMASH', bullseye: 'BULLSEYE', shot: 'PERFECT SHOT', landing: 'PERFECT LANDING', rush: 'FULL RUSH', mindful: 'MINDFUL 1分' };
  const MIN = 60000;
  let off = 0; // 0 = 今日、1 = 昨日 …

  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const dayKey = (o) => { const d = new Date(); d.setDate(d.getDate() - o); return ymd(d); };
  const dur = (ms) => { const m = Math.round(ms / MIN); if (m < 60) return `${m}<small>分</small>`; return `${Math.floor(m / 60)}<small>時間</small>${String(m % 60).padStart(2, '0')}<small>分</small>`; };
  const durT = (ms) => dur(ms).replace(/<\/?small>/g, '');
  const hm = (t) => { const d = new Date(t); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const times = (date) => ctx.S().log.filter((l) => l.kind === 'time' && l.date === date);
  const sum = (arr, k) => arr.filter((l) => catOf(l) === k).reduce((a, l) => a + (l.end - l.at), 0);

  function open() { off = 0; render(); ctx.show('dash'); }

  function render() {
    const S = ctx.S(), date = dayKey(off), T = times(date).sort((a, b) => a.at - b.at);
    const done = S.log.filter((l) => l.date === date && l.kind === 'done' && !l.sub).length;
    const subs = S.log.filter((l) => l.date === date && l.kind === 'done' && l.sub).length;
    const drop = S.log.filter((l) => l.date === date && l.kind === 'drop' && !l.sub).length;
    const w = sum(T, 'work'), g = sum(T, 'game'), r = sum(T, 'rest'), o = sum(T, 'other');
    const d = new Date(); d.setDate(d.getDate() - off);
    const label = off === 0 ? '今日' : off === 1 ? '昨日' : `${d.getMonth() + 1}/${d.getDate()}`;
    const anyEver = S.log.some((l) => l.kind === 'time');
    $('dashInner').innerHTML = `
      <div class="db-head">
        <button class="db-x" data-db="close" aria-label="閉じる">×</button>
        <div class="db-k">PRODUCTIVITY</div>
        <div class="db-day"><button data-db="prev" ${off >= 6 ? 'disabled' : ''} aria-label="前の日">‹</button><h2>${label}<small>${d.getMonth() + 1}月${d.getDate()}日</small></h2><button data-db="next" ${off === 0 ? 'disabled' : ''} aria-label="次の日">›</button></div>
      </div>
      <div class="db-kpi">
        ${tile('作業時間', dur(w), CAT[0].c, `${T.filter((l) => l.what === 'work').length}回 集中`)}
        ${tile('ゲーム', dur(g), CAT[1].c, `${T.filter((l) => catOf(l) === 'game').length}回 切り替え`)}
        ${tile('休憩・身体', dur(r), CAT[2].c, '')}
        ${tile('別件', dur(o), CAT[3].c, o ? `${T.filter((l) => catOf(l) === 'other').length}回 一時停止` : '')}
        ${tile('壊した', `${done}<small>件</small>`, '', [subs ? `ミッション ${subs}` : '', drop ? `手放した ${drop}` : ''].filter(Boolean).join(' · '))}
      </div>
      ${T.length ? `${timeline(T)}${taskBars(T)}${gameBars(T)}` : `<div class="db-empty">${anyEver || off ? 'この日の時間の記録はまだない。' : '時間の記録はここから始まる。<br>タスクを「はじめる」と作業時間、GAME で遊ぶとゲーム時間がたまっていく。'}</div>`}
      ${week()}
      ${T.length ? table(T) : ''}`;
  }
  const tile = (k, v, c, sub) => `<div class="db-tile">${c ? `<i style="background:${c}"></i>` : ''}<span>${k}</span><b class="display">${v}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
  const legend = () => `<div class="db-legend">${CAT.map((c) => `<span><i style="background:${c.c}"></i>${c.name}</span>`).join('')}</div>`;

  // 1日のタイムライン：最初の記録〜最後の記録（最低3時間）を横一列に
  function timeline(T) {
    let a = new Date(T[0].at); a.setMinutes(0, 0, 0); a = +a;
    let b = new Date(Math.max(...T.map((l) => l.end))); b.setMinutes(0, 0, 0); b = +b + 60 * MIN;
    if (b - a < 3 * 60 * MIN) b = a + 3 * 60 * MIN;
    const span = b - a, pct = (t) => ((t - a) / span) * 100;
    const ticks = []; for (let t = a; t <= b; t += 60 * MIN) ticks.push(t);
    const step = ticks.length > 13 ? 3 : ticks.length > 7 ? 2 : 1;
    return `<section class="db-card"><h3>1日の流れ</h3>${legend()}
      <div class="db-tl">${T.map((l) => { const c = CAT.find((x) => x.k === catOf(l)); return `<i class="seg" style="left:${pct(l.at)}%;width:max(3px, calc(${pct(l.end) - pct(l.at)}% - 2px));background:${c.c}" data-tip="${esc(`${hm(l.at)}–${hm(l.end)} · ${c.name} ${durT(l.end - l.at)}${what(l) ? ' · ' + what(l) : ''}`)}"></i>`; }).join('')}</div>
      <div class="db-ticks">${ticks.map((t, i) => (i % step ? '' : `<span style="left:${pct(t)}%">${new Date(t).getHours()}時</span>`)).join('')}</div></section>`;
  }
  const what = (l) => (l.what === 'work' ? l.text || '' : l.what === 'other' ? '一時停止中' : l.what === 'game' ? GNAME[l.game] || 'GAME' : l.label || (l.game === 'mindful' ? 'MINDFUL 1分' : l.what === 'move' ? 'BODY BOOST' : '休憩'));

  // 横棒：タスク別の作業時間 / ゲーム別の時間（1系列なので凡例なし、値は棒の右に）
  function bars(title, rows, color, note) {
    if (!rows.length) return '';
    const max = Math.max(...rows.map((r) => r.ms));
    return `<section class="db-card"><h3>${title}</h3>${rows.map((r) => `<div class="db-bar" data-tip="${esc(`${r.name} · ${durT(r.ms)}${r.n ? ` · ${r.n}回` : ''}`)}"><span class="n">${esc(r.name)}</span><span class="b"><i style="width:${Math.max(1.5, (r.ms / max) * 100)}%;background:${color}"></i></span><span class="v">${durT(r.ms)}${r.n ? `<small> · ${r.n}回</small>` : ''}</span></div>`).join('')}${note || ''}</section>`;
  }
  function group(T, k, keyFn, nameFn) {
    const m = new Map();
    T.filter((l) => catOf(l) === k).forEach((l) => { const key = keyFn(l); const o = m.get(key) || { name: nameFn(l), ms: 0, n: 0 }; o.ms += l.end - l.at; o.n++; m.set(key, o); });
    return [...m.values()].sort((x, y) => y.ms - x.ms);
  }
  function taskBars(T) {
    const rows = group(T, 'work', (l) => l.taskId, (l) => (ctx.task(l.taskId) || {}).text || l.text || 'タスク');
    const top = rows.slice(0, 6), rest = rows.slice(6);
    if (rest.length) top.push({ name: `その他 ${rest.length}件`, ms: rest.reduce((a, r) => a + r.ms, 0) });
    return bars('タスク別の作業時間', top.map((r) => ({ name: r.name, ms: r.ms })), CAT[0].c);
  }
  const gameBars = (T) => bars('ゲーム別の時間', group(T, 'game', (l) => l.game || '-', (l) => GNAME[l.game] || 'GAME（選んでいた）'), CAT[1].c);

  // 7日間：作業・ゲーム・休憩の積み上げ縦棒
  function week() {
    const days = []; for (let o = 6; o >= 0; o--) { const k = dayKey(o), T = times(k); days.push({ o, k, v: CAT.map((c) => sum(T, c.k)) }); }
    const max = Math.max(60 * MIN, ...days.map((d) => d.v.reduce((a, b) => a + b, 0)));
    const WD = ['日', '月', '火', '水', '木', '金', '土'];
    return `<section class="db-card"><h3>7日間の時間</h3>${legend()}<div class="db-week">${days.map((d) => {
      const tot = d.v.reduce((a, b) => a + b, 0), dt = new Date(d.k + 'T00:00');
      return `<button class="col ${d.o === off ? 'on' : ''}" data-db="day" data-o="${d.o}" data-tip="${esc(`${dt.getMonth() + 1}/${dt.getDate()} · ${CAT.map((c, i) => `${c.name} ${durT(d.v[i])}`).join(' / ')}`)}">
        <span class="tot">${tot ? durT(tot) : ''}</span>
        <span class="stack" style="height:${(tot / max) * 100}%">${d.v.map((v, i) => (v ? `<i style="flex:${v};background:${CAT[i].c}"></i>` : '')).reverse().join('')}</span>
        <span class="lb">${d.o === 0 ? '今日' : WD[dt.getDay()]}</span></button>`;
    }).join('')}</div></section>`;
  }

  // 表で見る（色に頼らない確認用）
  function table(T) {
    return `<details class="db-card db-table"><summary>記録を表で見る（${T.length}件）</summary><table><thead><tr><th>時間</th><th>種類</th><th>内容</th><th>長さ</th></tr></thead><tbody>${T.map((l) => `<tr><td>${hm(l.at)}–${hm(l.end)}</td><td>${CAT.find((c) => c.k === catOf(l)).name}</td><td>${esc(what(l))}</td><td>${durT(l.end - l.at)}</td></tr>`).join('')}</tbody></table></details>`;
  }

  // ツールチップ（hover / タップ）
  const tip = document.createElement('div'); tip.className = 'db-tip'; document.body.appendChild(tip);
  function showTip(el, x, y) { tip.textContent = el.dataset.tip; tip.classList.add('show'); const w = tip.offsetWidth; tip.style.left = Math.min(innerWidth - w - 8, Math.max(8, x - w / 2)) + 'px'; tip.style.top = Math.max(8, y - tip.offsetHeight - 12) + 'px'; }
  const root = $('dash');
  root.addEventListener('pointermove', (e) => { const el = e.target.closest('[data-tip]'); if (el) showTip(el, e.clientX, e.clientY); else tip.classList.remove('show'); });
  root.addEventListener('pointerleave', () => tip.classList.remove('show'));
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-db]'); if (!b) return;
    const a = b.dataset.db;
    if (a === 'close') { tip.classList.remove('show'); ctx.show('today'); return; }
    if (a === 'prev') off = Math.min(6, off + 1);
    if (a === 'next') off = Math.max(0, off - 1);
    if (a === 'day') off = +b.dataset.o;
    render();
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !root.classList.contains('hidden')) ctx.show('today'); });
  return { open, render };
}
