// ONE FOCUS / CONVERGE ENGINE / MISSION BUILDER
// 取り組み画面は「今の一つ」だけを見せる。親タスクとサブタスク（＝ミッション）は同じ画面。
// 裏側ではゴール・メモ・問い・判断・ミッションを一つのデータに貯め、全体は THINKING BOARD で見る。
// AI（claude.ai の sample）があるときだけ「AIで…」が出る。なくても全部手で進められる。
(function () {
  window.ConvergeEngine = function (ctx) {
    const { esc, uid, sheet, closeSheet, toast } = ctx;
    const $ = (id) => document.getElementById(id);
    const STAGES = [['DEFINE', 'ゴール'], ['DIVERGE', '吐き出す'], ['SYNTHESIZE', 'まとめる'], ['CONVERGE', '決める'], ['EXECUTE', '動かす']];
    const TYPES = ['VERIFY', 'DECIDE', 'MAKE', 'REVIEW', 'DELIVER'];
    const RES = { s: '概要', b: '根拠', d: '詳細検証' };
    const REASONS = ['新しい重要な事実が出た', '前提が変わった', '論理の欠陥に気づいた'];
    const DEF_STEPS = ['raw', 'output', 'outcome', 'done', 'scope', 'review'];
    let AI = null;
    if (window.claude && typeof window.claude.use === 'function') {
      window.claude.use('sample').then((s) => { AI = s || null; if (AI) { ctx.refresh(); if (bR) renderBuilder(); } }).catch(() => {});
    }

    // ================= データ =================
    const blankDec = () => ({ text: '', reason: '', basis: '', reopen: '', unverified: false, status: 'open', v: 0, at: 0, hist: [] });
    function blank() {
      return { v: 4, stage: 0, raw: '', output: '', outcome: '', before: '', after: '', done: [], oos: '', approved: false, editing: false,
        goalV: 0, goalChanges: [], appetite: '決めない', caps: [], issues: [], active: null, focus: null, summary: '', policy: '',
        story: { status: 'none', secs: [], v: 0, hist: [] }, link: '', undo: null, ui: { step: null }, divAt: 0, divNudged: false, broke: false };
    }
    const isThink = (t) => !!(t && t.type === 'thinking' && t.think && t.think.v >= 3);
    const F = (R) => (R.focus ||= { view: null, mid: null, scroll: 0 });
    const ms = (R) => ctx.kids(R.id);
    const openMs = (R) => ms(R).filter((k) => k.status === 'open');
    const depsOk = (k) => (k.deps || []).every((d) => { const x = ctx.task(d); return !x || x.status !== 'open'; });
    const memos = (R) => (isThink(R) ? R.think.caps : (R.caps ||= []));

    // 旧形式を移す：v1（ウィザード）→ 新形式、v3 の actions → ミッション（サブタスク）
    function migrate(t) {
      let ch = false;
      const o = t.think;
      if (o && !o.v) {
        const th = blank();
        th.outcome = o.goal || ''; th.before = o.before || ''; th.after = o.after || '';
        th.done = (o.conds || []).filter(Boolean); th.oos = o.nogo || ''; th.appetite = o.appetite || '決めない';
        th.approved = !!o.goal; th.goalV = th.approved ? 1 : 0; th.goalChanges = o.goalChanges || []; th.link = o.link || '';
        th.caps = (o.parks || []).map((p) => ({ id: p.id || uid(), raw: p.text, at: p.at || Date.now(), type: null, iss: null, place: p.cls === 'appendix' || p.cls === 'stock' ? p.cls : null }));
        if (o.story && o.story.steps) th.story = { status: o.story.locked ? 'locked' : 'draft', v: 1, hist: [], secs: o.story.steps.map((s) => ({ id: uid(), h: s.label + (s.text ? '：' + s.text : ''), msg: '', ev: '' })) };
        th.stage = th.approved ? [0, 1, 3, 4, 4][o.stage || 0] : 0;
        t.think = th; ch = true;
      }
      const th = t.think;
      if (th && th.v === 3) {
        (th.actions || []).forEach((a) => { const k = ctx.addKid(t, { text: a.title, atype: a.type, iss: a.iss || null }); if (a.done) { k.status = 'done'; k.endKind = 'done'; k.endedAt = a.doneAt || Date.now(); } });
        delete th.actions; th.v = 4; th.ui = { step: null }; ch = true;
      }
      return ch;
    }
    function init(t) { t.type = 'thinking'; if (!t.think) t.think = blank(); else migrate(t); F(t).view = 'think'; return t.think; }

    const iss = (th, id) => th.issues.find((i) => i.id === id);
    const capsOf = (th, id) => th.caps.filter((c) => c.iss === id);
    const unsorted = (R) => memos(R).filter((c) => !c.iss && !c.place);
    const placeOf = (i) => i.place || { adopt: 'main', supp: 'appendix', park: 'stock' }[i.scope] || null;
    const locked = (i) => i.dec && i.dec.status === 'locked';
    function ordered(th) {
      const out = [], seen = new Set();
      const visit = (i, d) => { if (seen.has(i.id) || d > 20) return; (i.deps || []).forEach((x) => { const y = iss(th, x); if (y) visit(y, d + 1); }); seen.add(i.id); out.push(i); };
      th.issues.forEach((i) => visit(i, 0)); return out;
    }
    function current(th) {
      const ok = (i) => i && i.scope !== 'park' && i.scope !== 'supp' && !locked(i);
      if (th.active && ok(iss(th, th.active))) return iss(th, th.active);
      const c = ordered(th).filter(ok);
      return c.find((i) => (i.deps || []).every((d) => !iss(th, d) || locked(iss(th, d)))) || c[0] || null;
    }
    function pickMission(R) {
      const f = F(R), o = openMs(R); if (!o.length) return null;
      const cur = o.find((k) => k.id === f.mid); if (cur && depsOk(cur)) return cur;
      return o.find(depsOk) || null;
    }
    function mode(R) {
      const f = F(R);
      if (f.view === 'clear') return 'clear';
      if (isThink(R) && (f.view === 'think' || (R.think.stage < 4 && !ms(R).length))) return 'think';
      if (ms(R).length) return !openMs(R).length ? 'finish' : pickMission(R) ? 'mission' : 'blocked';
      return 'single';
    }
    function nextMove(R) {
      if (!R) return '';
      if (mode(R) === 'mission') { const M = pickMission(R); return M.next ? `${M.text}：${M.next}` : M.text; }
      if (isThink(R)) { const c = current(R.think); if (c && c.next) return c.next; }
      return R.next || '';
    }
    const goalText = (th) => th.outcome || th.output || th.raw || '';
    const openOfType = (R, ...ty) => openMs(R).filter((k) => ty.includes(k.atype));
    const canMake = (R) => isThink(R) && R.think.story.status === 'locked' && !openOfType(R, 'VERIFY', 'DECIDE').length;

    // 直前状態の復元（ゴール・判断・構成を変える前に取る）
    function snap(th, label) { const c = { ...th }; delete c.undo; th.undo = { label, at: Date.now(), data: JSON.stringify(c) }; }
    function restore(R) {
      const th = R.think; if (!th.undo) return;
      const old = JSON.parse(th.undo.data), ids = new Set(old.caps.map((c) => c.id));
      const newer = th.caps.filter((c) => !ids.has(c.id)).map((c) => ({ ...c, iss: c.iss && old.issues.some((i) => i.id === c.iss) ? c.iss : null }));
      const label = th.undo.label;
      R.think = { ...old, caps: [...old.caps, ...newer], undo: null };
      ctx.save(); ctx.refresh(); toast(`「${label}」の前に戻した`);
    }
    let saveT = 0;
    const saveSoon = () => { ctx.saveLocal(); clearTimeout(saveT); saveT = setTimeout(ctx.save, 700); };

    function clarity(en, jp, color) {
      const X = window.FX; if (!X) return;
      X.sound.stage(); X.haptic(15); X.banner(`<small>${en}</small>${jp}`, 'stage');
      setTimeout(() => X.softGlow(innerWidth / 2, innerHeight / 3), 400);
      if (color) setTimeout(() => X.ring(innerWidth / 2, innerHeight / 3, { c: color, max: 200 }), 500);
    }

    // ================= 部品 =================
    const tx = (path, v, ph, rows, cls = '') => rows
      ? `<textarea class="${cls}" data-cvf="${path}" rows="${rows}" placeholder="${esc(ph || '')}">${esc(v)}</textarea>`
      : `<input class="${cls}" data-cvf="${path}" value="${esc(v)}" placeholder="${esc(ph || '')}">`;
    const fld = (label, inner, extra = '') => `<div class="field ${extra}"><label>${label}</label>${inner}</div>`;
    const aiBtn = (act, label, cls = 'quiet') => (AI ? `<button class="btn small ${cls}" data-cv="${act}">${label}<span class="ai-tag">AI</span></button>` : '');
    const qhead = (k, q, sub) => `<div class="fk">${k}</div>${q ? `<h2 class="fq">${q}</h2>` : ''}${sub ? `<p class="fsubq">${sub}</p>` : ''}`;
    const dots = (n, i) => `<span class="sdots">${Array.from({ length: n }, (_, j) => `<i class="${j < i ? 'on' : j === i ? 'cur' : ''}"></i>`).join('')}</span>`;

    // ================= 取り組み画面 =================
    function render(R) {
      if (migrate(R)) ctx.save();
      const m = mode(R), th = R.think;
      const body = { think: thinkView, mission: missionView, clear: clearView, finish: finishView, blocked: blockedView, single: singleView }[m](R);
      const n = ms(R).length;
      let prog = '';
      if (m === 'think') prog = `STAGE ${th.stage + 1}/5 · ${STAGES[th.stage][1]}`;
      else if (m === 'mission') { const M = pickMission(R); prog = `MISSION ${ms(R).indexOf(M) + 1}/${n}`; }
      else if (n) prog = `MISSION ${n - openMs(R).length}/${n}`;
      document.body.dataset.mood = m === 'think' ? 'think' : 'make';
      $('doingInner').innerHTML = `<div class="bar"><button class="back" data-act="doing-back">← 一覧へ</button><button class="game-btn" data-act="wake" title="ミニゲームで切り替える（タイマーは止まる）"><svg viewBox="0 0 32 20" aria-hidden="true"><path d="M9 2h14a7 7 0 0 1 7 7v2a7 7 0 0 1-12.2 4.7L16.6 14h-1.2l-1.2 1.7A7 7 0 0 1 2 11V9a7 7 0 0 1 7-7z" fill="currentColor"/><path d="M9 6.5v5M6.5 9h5" stroke="#111" stroke-width="2" stroke-linecap="round"/><circle cx="22" cy="7.5" r="1.6" fill="#111"/><circle cx="25" cy="10.5" r="1.6" fill="#111"/></svg><span>GAME</span></button></div>
        <div class="fhead"><span class="pname">${esc(R.text)}</span><span class="prog">${prog}</span>
          <span class="ficons">${ctx.parBtn ? ctx.parBtn() : ''}${n ? '<button data-cv="missions" title="ミッション一覧" aria-label="ミッション一覧">☰</button>' : ''}<button data-cv="board" title="全体を見る" aria-label="全体を見る">◎</button></span></div>
        <div class="trow"><div class="timer" id="timer"></div></div>${ctx.tabs ? ctx.tabs() : ''}
        <div class="focus ${m}">${body.html}</div>`;
      const moya = body.aux == null ? `<div class="moya"><div class="moya-box"><button class="moya-btn" data-moya aria-expanded="false"><svg viewBox="0 0 40 24" aria-hidden="true"><path d="M5 15c-2-4 2-8 6-6 0-5 7-7 10-3 3-3 9-1 9 3 4-1 7 3 5 6-1 3-5 4-7 2-2 3-7 3-9 0-3 3-8 2-9-1-2 1-4 1-5-1z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M13 13c2-2 4 2 6 0s4 2 6 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><span>モヤモヤ</span></button><div class="moya-menu">${defaultAux(R, m)}</div></div></div>` : '';
      $('dockInner').innerHTML = `<div class="fdock">${moya}${body.primary || ''}<div class="dock-ctl">${ctx.pauseBtn ? ctx.pauseBtn() : ''}<button class="btn quiet small stop-btn" data-act="doing-stop" title="タイマーをリセットして一覧に戻る">停止</button></div>${body.aux != null ? `<div class="aux">${body.aux}</div>` : ''}</div>`;
    }
    document.addEventListener('click', (e) => { // モヤモヤ：押すと 詰まった / メモする / 考える が開く
      const b = e.target.closest('[data-moya]'), box = document.querySelector('.moya');
      if (b) { const o = box.classList.toggle('open'); b.setAttribute('aria-expanded', o); return; }
      if (box && box.classList.contains('open') && !e.target.closest('.moya-menu')) { box.classList.remove('open'); box.querySelector('[data-moya]').setAttribute('aria-expanded', false); }
    });
    document.addEventListener('keydown', (e) => { // Esc で閉じる
      const box = document.querySelector('.moya.open');
      if (e.key === 'Escape' && box) { box.classList.remove('open'); const b = box.querySelector('[data-moya]'); b.setAttribute('aria-expanded', false); b.focus(); }
    });
    function defaultAux(R, m) {
      return `<button data-act="stuck">詰まった</button><button data-cv="memo">メモする</button>${m !== 'think' ? `<button data-cv="${isThink(R) ? 'think-open' : 'think-start'}">${isThink(R) ? '考える' : '考える仕事にする'}</button>` : ms(R).length ? '<button data-cv="think-close">ミッションへ</button>' : ''}`;
    }
    const doneLine = (path, v, ph) => `<details class="fdone" ${v ? '' : 'open'}><summary><span class="k">DONE WHEN</span><span class="v">${v ? esc(v) : '<i>どこまでできたら十分？（任意）</i>'}</span></summary>${tx(path, v, ph)}</details>`;

    // ---------- サブタスクなし ----------
    function singleView(R) {
      const th = isThink(R) ? R.think : null;
      return {
        html: `<div class="fk">NOW</div><h1 class="ftitle display">${esc(R.text)}</h1>
          ${th && goalText(th) ? `<div class="fwhy">${esc(goalText(th))}</div>` : ''}
          <div class="fnext"><span class="k">NEXT MOVE</span>${tx('R.next', R.next, '最初の一歩（例：最初の1行を書く）')}</div>
          ${th && th.done.length ? `<div class="fdone static"><span class="k">DONE WHEN</span><span class="v">${th.done.map(esc).join(' / ')}</span></div>` : doneLine('R.doneWhen', R.doneWhen || '', '例：送れる状態のドラフトができた')}
          <div class="fmore"><button class="linkbtn" data-cv="builder">ミッションに分ける${AI ? '（AIが手伝う）' : ''}</button>${th && th.issues.some((i) => i.scope === 'adopt') ? '<button class="linkbtn" data-cv="goto" data-s="3" data-step="plan">決めたことからミッションを作る</button>' : ''}</div>`,
        primary: `<button class="btn primary" data-act="finish">できた → 壊す</button>`,
      };
    }

    // ---------- ミッション ----------
    function missionView(R) {
      const M = pickMission(R), n = ms(R).indexOf(M) + 1;
      F(R).mid = M.id;
      return {
        html: `<div class="fk">MISSION ${String(n).padStart(2, '0')}${M.atype ? ` <span class="ty ty-${M.atype}">${M.atype}</span>` : ''}</div>
          <h1 class="ftitle display">${esc(M.text)}</h1>
          ${M.why ? `<div class="fwhy">${esc(M.why)}</div>` : ''}
          <div class="fnext"><span class="k">NEXT MOVE</span>${tx(`m.${M.id}.next`, M.next || '', '最初の一歩（例：GA4を開く）')}</div>
          ${doneLine(`m.${M.id}.done`, M.done || '', '例：流入数・CVR・問い合わせ件数を確認した')}
          ${M.next ? '<div class="fmore"><button class="linkbtn" data-cv="next-did">次の一手ができた（ミッションはまだ）</button></div>' : ''}`,
        primary: `<button class="btn primary" data-cv="m-done" data-id="${M.id}">このミッションができた</button>`,
      };
    }
    function clearView(R) {
      const f = F(R), D = ctx.task(f.cleared), N = pickMission(R), left = openMs(R).length;
      return {
        html: `<div class="clear-card"><div class="mc display">MISSION CLEAR</div>${D ? `<div class="what">✓ ${esc(D.text)}</div>` : ''}
          ${N ? `<div class="nextm"><span class="k">NEXT MISSION</span><b>${esc(N.text)}</b>${N.done ? `<small>DONE WHEN　${esc(N.done)}</small>` : ''}</div>`
            : left ? '<div class="nextm"><b>残りのミッションは、前提が終わるのを待っている。</b></div>' : `<div class="nextm"><b>${ms(R).every((k) => k.status === 'done') ? '全ミッション完了。' : '全ミッションの処理を終えた。'}</b><small>次は、本体の完成判定。</small></div>`}</div>`,
        primary: N ? `<button class="btn primary" data-cv="go-next">次のミッションを始める</button>` : `<button class="btn primary" data-cv="go-next">${left ? '確かめる' : '完成判定へ'}</button>`,
        aux: `<button data-act="doing-back">ここで区切る</button><button data-cv="missions">一覧を見る</button>`,
      };
    }
    function blockedView(R) {
      const o = openMs(R), dep = (k) => (k.deps || []).map((d) => ctx.task(d)).filter((x) => x && x.status === 'open');
      return {
        html: `${qhead('WAITING', '今すぐ始められるミッションがない', '前提の作業が終わっていない。前提から始めるか、待つ理由を確かめよう。')}
          <div class="blist">${o.map((k) => `<div class="bi"><b>${esc(k.text)}</b><small>前提：${dep(k).map((d) => esc(d.text)).join(' / ') || '—'}</small></div>`).join('')}</div>`,
        primary: `<button class="btn primary" data-cv="unblock">前提を外して、最初のミッションから始める</button>`,
      };
    }
    function finishView(R) {
      const all = ms(R), done = all.filter((k) => k.status === 'done').length, drop = all.length - done;
      return {
        html: qhead('ALL MISSIONS', done === all.length ? '全ミッション完了。' : '全ミッションの処理を終えた。', `完了 ${done}件${drop ? `・中止 ${drop}件` : ''}。ミッションが全部終わっても、本体の成果ができたとは限らない。最後に完成条件と照らす。`),
        primary: `<button class="btn primary" data-act="finish">本体の完成判定へ</button>`,
      };
    }

    // ---------- 思考（1トピック1画面） ----------
    function thinkView(R) {
      const th = R.think, s = Math.min(3, th.stage);
      const v = [defineView, divergeView, synthView, convergeView][s](R, th);
      v.html = `<div class="wz">${STAGES.map(([en, jp], i) => `<button data-cv="goto" data-s="${i}" class="${i === th.stage ? 'cur' : ''} ${i < th.stage ? 'done' : ''}">${jp}</button>`).join('')}</div>${v.html}
        ${th.undo ? `<div class="undo-line">直前の変更：${esc(th.undo.label)} <button class="linkbtn" data-cv="undo">元に戻す</button></div>` : ''}`;
      return v;
    }
    const navRow = (prev, skip) => `<div class="fnav">${prev ? `<button class="linkbtn" data-cv="${prev}">‹ 前へ</button>` : '<span></span>'}${skip ? `<button class="linkbtn" data-cv="${skip}">スキップ</button>` : ''}</div>`;

    function goalRO(th, edit) {
      const row = (k, label, v) => (v ? `<div class="gc"><span>${label}${edit ? ` <button class="linkbtn" data-cv="dstep" data-step="${k}">直す</button>` : ''}</span>${v}</div>` : '');
      return `<div class="gcards ro">${row('output', 'OUTPUT｜作るもの', esc(th.output))}${row('outcome', 'OUTCOME｜変えたいこと', esc(th.outcome) + (th.before || th.after ? `<small>${esc(th.before || '—')} → ${esc(th.after || '—')}</small>` : ''))}
        ${row('done', 'DONE｜完成条件', th.done.filter(Boolean).length ? `<ul>${th.done.filter(Boolean).map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : '')}${row('scope', 'SCOPE｜やらないこと', esc(th.oos))}
        ${!th.output && !th.outcome && th.raw ? row('raw', 'GOAL', esc(th.raw)) : ''}</div>`;
    }
    function defineView(R, th) {
      if (th.approved && !th.editing) {
        return { html: `${qhead('GOAL', 'このゴールで進んでいる')}${goalRO(th)}<div class="fmore"><button class="linkbtn" data-cv="goal-edit">ゴールを修正する（理由を残す）</button></div>`,
          primary: '<button class="btn primary" data-cv="goto" data-s="1">次へ：頭の中を吐き出す</button>' };
      }
      const step = DEF_STEPS.includes(th.ui.step) ? th.ui.step : 'raw', i = DEF_STEPS.indexOf(step);
      const ctxLine = th.raw && step !== 'raw' && step !== 'review' ? `<div class="fctx">あなたのメモ：${esc(th.raw)}</div>` : '';
      const V = {
        raw: () => ({ h: `${qhead('GOAL ' + dots(6, 0), '今回、何を成し遂げたい？', 'まだ曖昧でもいい。思っていることを書いてみよう。')}${tx('raw', th.raw, '例：サイト改善の提案書を作りたい。どこから改善すべきか整理して、先方と次の施策について合意したい', 4, 'fbig')}
            <div class="fmore">${aiBtn('ai-goal', 'AIで下書きして、確認だけにする')}<button class="linkbtn" data-cv="goal-skip">簡単な仕事なので、ゴール設定を飛ばす</button></div>`, p: '次へ' }),
        output: () => ({ h: `${qhead('OUTPUT ' + dots(6, 1), '何を作る？', '成果物を一つ。名詞で短く。')}${ctxLine}${tx('output', th.output, '例：サイト改善の提案書', 0, 'fbig')}`, p: '次へ' }),
        outcome: () => ({ h: `${qhead('OUTCOME ' + dots(6, 2), '何を変えたい？', '相手・自分・チームに起きてほしい変化。')}${ctxLine}${tx('outcome', th.outcome, '例：先方が施策の優先順位を理解し、次の行動を判断できる', 2, 'fbig')}
            <div class="two" style="margin-top:10px">${fld('BEFORE｜今', tx('before', th.before, '例：どこから改善すべきか分からない'))}${fld('AFTER｜終わった後', tx('after', th.after, '例：優先順位と根拠を理解できる'))}</div>`, p: '次へ' }),
        done: () => ({ h: `${qhead('DONE ' + dots(6, 3), 'どこまでできたら十分？', '自分で満たせる条件で。相手の合意そのものは相手次第なので入れない。')}${ctxLine}
            <div class="multi">${(th.done.length ? th.done : ['']).map((d, j) => `<div class="row-x"><input data-cvf="done.${j}" value="${esc(d)}" placeholder="例：優先順位と根拠を明示している"><button class="x" data-cv="done-del" data-i="${j}" aria-label="消す">×</button></div>`).join('')}
            <button class="linkbtn" style="align-self:flex-start" data-cv="done-add">＋ 条件を追加</button></div>`, p: '次へ' }),
        scope: () => ({ h: `${qhead('SCOPE ' + dots(6, 4), '今回は何をやらない？', '決めておくと、途中で増えた論点を手放しやすい。')}${ctxLine}${tx('oos', th.oos, '例：全施策の詳細設計、あらゆる反論への回答', 3, 'fbig')}`, p: '次へ' }),
        review: () => ({ h: `${qhead('CHECK ' + dots(6, 5), 'このゴールで進める？', '直したいところだけ直す。空欄があってもいい。')}${goalRO(th, true)}`, p: 'このゴールで進める', act: 'goal-ok' }),
      }[step]();
      return { html: navRow(i > 0 ? 'dprev' : '', step !== 'raw' && step !== 'review' ? 'dnext' : '') + V.h,
        primary: `<button class="btn primary" data-cv="${V.act || 'dnext'}">${V.p}</button>${th.editing ? '<button class="btn quiet small" data-cv="goal-cancel">修正をやめる</button>' : ''}` };
    }

    function divergeView(R, th) {
      const f = th.focus && iss(th, th.focus), list = (f ? capsOf(th, f.id) : th.caps);
      return {
        html: `${qhead('DIVERGE', f ? 'この問いに答える情報だけ集める' : '今、頭の中にあることを出そう。', f ? esc(f.q) : '順番も、正しさも、重要度も考えなくていい。足りないものは後で足せる。')}
          ${f ? '<div class="fmore" style="margin-top:-6px"><button class="linkbtn" data-cv="unfocus">全体の発散に戻る</button></div>' : ''}
          <textarea id="cvDump" rows="4" class="fbig" placeholder="1行に1つ。メモや資料のテキストをまとめて貼ってもいい（⌘+Enterで追加）"></textarea>
          <div class="fmore"><button class="btn small quiet" data-cv="dump">追加する</button><span class="cnt">${list.length}件</span>${list.length ? '<button class="linkbtn" data-cv="board">全部見る</button>' : ''}</div>
          ${list.length ? `<div class="recent">${list.slice(-3).reverse().map((c) => `<div>・${esc(c.raw)}</div>`).join('')}</div>` : ''}
          <div id="cvDivNudge" class="nudge-in ${th.divNudged ? '' : 'hidden'}">5分たった。ここまでを一度まとめる？ 後からいつでも足せる。</div>`,
        primary: `<button class="btn primary" data-cv="goto" data-s="2" ${th.caps.length ? '' : 'disabled'}>ここまでをまとめる</button>`,
      };
    }

    function synthView(R, th) {
      const step = th.ui.step || 'map', us = unsorted(R);
      if (step === 'sort' && us.length) {
        const c = us[0];
        return {
          html: `${navRow('smap')}${qhead(`SORT　残り ${us.length}`, esc(c.raw), 'このメモは、どの問いに関係する？')}
            <div class="opt-list">${ordered(th).map((i) => `<button class="opt" data-cv="sort-to" data-id="${c.id}" data-v="${i.id}"><span class="ic">→</span><div>${esc(i.q)}</div></button>`).join('')}
              <button class="opt" data-cv="sort-to" data-id="${c.id}" data-v="+new"><span class="ic">＋</span><div>新しい問いにする</div></button></div>
            <div class="fmore"><button class="linkbtn" data-cv="sort-to" data-id="${c.id}" data-v="appendix">補足に置く</button><button class="linkbtn" data-cv="sort-to" data-id="${c.id}" data-v="stock">ストックに置く</button><button class="linkbtn" data-cv="sort-skip">あとで</button></div>`,
          primary: '<button class="btn primary" data-cv="smap">問いの一覧へ</button>',
        };
      }
      if (step.startsWith('iss:') && iss(th, step.slice(4))) return issueView(R, th, iss(th, step.slice(4)));
      const list = ordered(th), c = current(th);
      return {
        html: `${qhead('ISSUE MAP', '何について考えている？', 'ゴールに届くために答える「問い」にまとめる。元のメモは消えない。')}
          <div class="fmore" style="margin-top:0">${aiBtn('ai-issues', 'メモを問いにまとめる', '')}<button class="btn small quiet" data-cv="iss-add">問いを追加</button></div>
          ${us.length ? `<button class="sortbar" data-cv="sort">未整理のメモ ${us.length}件を、一つずつ仕分ける →</button>` : ''}
          <div class="ilist">${list.map((i) => `<button class="irow ${c && c.id === i.id ? 'cur' : ''} ${i.scope === 'park' ? 'parked' : ''}" data-cv="iopen" data-id="${i.id}"><span class="q">${esc(i.q || '（無題の問い）')}</span><span class="m">${c && c.id === i.id ? 'CURRENT・' : ''}メモ${capsOf(th, i.id).length}${locked(i) ? '・判断済み' : ''}</span></button>`).join('') || '<div class="note">まだ問いがない。</div>'}</div>
          ${th.summary ? `<div class="fctx">SUMMARY｜${esc(th.summary)}</div>` : ''}`,
        primary: `<button class="btn primary" data-cv="goto" data-s="3" ${list.length ? '' : 'disabled'}>方針を決める →</button>`,
      };
    }
    function issueView(R, th, i) {
      const cs = capsOf(th, i.id), c = current(th);
      return {
        html: `${navRow('smap')}<div class="fk">ISSUE${c && c.id === i.id ? '・CURRENT' : ''}${locked(i) ? '・判断済み' : ''}</div>
          ${tx(`iss.${i.id}.q`, i.q, '問い（例：問い合わせ減少の主な要因は？）', 2, 'fq-in')}
          ${fld('分かっていること', tx(`iss.${i.id}.known`, i.known, '例：問い合わせが減ったという報告'))}
          ${fld('仮説', tx(`iss.${i.id}.hypo`, i.hypo, '例：CTAが分かりにくい'))}
          ${fld('未確認', tx(`iss.${i.id}.unknown`, i.unknown, '例：流入減かCVR低下か'))}
          ${fld('次の具体的な確認', tx(`iss.${i.id}.next`, i.next, '例：GA4の流入数・CVRを確認する'))}
          <details class="fdet"><summary>元のメモ ${cs.length}件・先に答える問い・統合</summary>
            ${cs.map((x) => `<div class="cap"><span class="t">${esc(x.raw)}</span><button class="linkbtn" data-cv="cap-out" data-id="${x.id}">外す</button></div>`).join('')}
            ${th.issues.length > 1 ? `<div class="chips" style="margin:10px 0">${th.issues.filter((x) => x.id !== i.id).map((x) => `<button class="chip ${(i.deps || []).includes(x.id) ? 'on' : ''}" data-cv="dep" data-id="${i.id}" data-d="${x.id}">先に：${esc(x.q.slice(0, 20))}</button>`).join('')}</div>
            <select data-cvsel="merge" data-id="${i.id}"><option value="">別の問いに統合…</option>${th.issues.filter((x) => x.id !== i.id).map((x) => `<option value="${x.id}">${esc(x.q.slice(0, 30))}</option>`).join('')}</select>` : ''}
          </details>
          <div class="fmore">${(c && c.id === i.id) || locked(i) ? '' : `<button class="linkbtn" data-cv="iss-active" data-id="${i.id}">この問いから取り組む</button>`}<button class="linkbtn" data-cv="iss-focus" data-id="${i.id}">この問いだけ集める</button><button class="linkbtn" data-cv="iss-park" data-id="${i.id}">${i.scope === 'park' ? '扱う論点に戻す' : '今は扱わない'}</button><button class="linkbtn" data-cv="iss-del" data-id="${i.id}">消す</button></div>`,
        primary: '<button class="btn primary" data-cv="smap">問いの一覧へ</button>',
      };
    }

    // CONVERGE：論点ごとに「採用？→深さ→判断」、そのあと構成、ミッション化
    function cseq(th) {
      const out = [];
      ordered(th).forEach((i) => { out.push(`c:${i.id}:scope`); if (i.scope === 'adopt') out.push(`c:${i.id}:depth`, `c:${i.id}:dec`); });
      out.push('story', 'plan'); return out;
    }
    function cstart(th) {
      return cseq(th).find((k) => { const [, id, p] = k.split(':'); const i = id && iss(th, id); return i && ((p === 'scope' && !i.scope) || (p === 'dec' && !locked(i))); }) || (th.story.status === 'locked' ? 'plan' : 'story');
    }
    function convergeView(R, th) {
      const sq = cseq(th);
      if (!sq.includes(th.ui.step)) th.ui.step = cstart(th);
      const step = th.ui.step, k = sq.indexOf(step), nav = navRow(k > 0 ? 'cprev' : '', step !== 'plan' ? 'cnext' : '');
      const issN = ordered(th).length;
      if (step.startsWith('c:')) {
        const [, id, p] = step.split(':'), i = iss(th, id), lab = `論点 ${ordered(th).indexOf(i) + 1}/${issN}`;
        if (p === 'scope') {
          return { html: `${nav}${qhead('SCOPE　' + lab, esc(i.q), 'この論点が、今回の結論を変える？ すべての疑問を解くことは目的にしない。')}
            <div class="opt-list">${[['adopt', '採用する', '結論に関わる。確かめて判断する'], ['supp', '補足に回す', '結論は変えない。聞かれたら出す'], ['park', '今は考えない', '今回の結論を変えない']].map(([v, a, b]) => `<button class="opt ${i.scope === v ? 'on' : ''}" data-cv="scope" data-id="${i.id}" data-v="${v}"><span class="ic">${i.scope === v ? '●' : '○'}</span><div>${a}<small>${b}</small></div></button>`).join('')}</div>
            <p class="note">重大なリスクや前提は、補足や退避に隠さない。</p>`, primary: '' };
        }
        if (p === 'depth') {
          return { html: `${nav}${qhead('RESOLUTION　' + lab, 'どこまで確かめる？', esc(i.q))}
            <div class="chips big">${Object.entries(RES).map(([v, a]) => `<button class="chip ${i.res === v ? 'on' : ''}" data-cv="res" data-id="${i.id}" data-v="${v}">${a}</button>`).join('')}</div>
            ${fld('終わりにする条件', tx(`iss.${i.id}.exit`, i.exit || '', '例：流入とCVRのどちらを優先改善すべきか、妥当な根拠で判断できる', 2), 'mt')}
            <p class="note">深さは、結論への影響とリスクで決める。</p>`, primary: '<button class="btn primary" data-cv="cnext">次へ：判断する</button>' };
        }
        const d = i.dec || blankDec();
        if (d.status === 'locked') {
          return { html: `${nav}${qhead('DECISION　' + lab, esc(d.text), esc(i.q))}<div class="dec locked">${d.reason ? `<div><b>理由</b>${esc(d.reason)}</div>` : ''}${d.basis ? `<div><b>根拠・前提</b>${esc(d.basis)}</div>` : ''}${d.reopen ? `<div><b>見直す条件</b>${esc(d.reopen)}</div>` : ''}<div class="dh" style="margin-top:6px">確定 v${d.v}</div></div>
            <div class="fmore"><button class="linkbtn" data-cv="dec-reopen" data-id="${i.id}">見直す（理由を残す）</button></div>`, primary: '<button class="btn primary" data-cv="cnext">次へ</button>' };
        }
        return { html: `${nav}${qhead('DECISION　' + lab, esc(i.q), d.status === 'tent' ? '今は暫定。根拠を確かめたら確定する。' : d.status === 'recheck' ? '見直し中。関係するところだけ考え直す。' : '結論と理由を一枚に。')}
          ${fld('結論', tx(`dec.${i.id}.text`, d.text, '例：CVR改善を優先する'))}${fld('理由', tx(`dec.${i.id}.reason`, d.reason, '例：流入は前年並みでCVRだけ下がっている'))}
          <details class="fdet"><summary>根拠・前提／見直す条件</summary>${fld('根拠・前提', tx(`dec.${i.id}.basis`, d.basis, '例：GA4の流入・CVR'))}${fld('見直す条件', tx(`dec.${i.id}.reopen`, d.reopen, '例：流入減少が主因と分かったら'))}</details>
          <label class="check sm"><input type="checkbox" data-cvchk="unv" data-id="${i.id}" ${d.unverified ? 'checked' : ''}><span>根拠はまだ確認できていない（暫定にして、確認ミッションを置く）</span></label>
          <div class="fmore"><button class="linkbtn" data-cv="dec-tent" data-id="${i.id}">暫定で置いて次へ</button><button class="linkbtn" data-cv="cnext">まだ決めない</button></div>`,
          primary: `<button class="btn primary" data-cv="dec-lock" data-id="${i.id}">この判断で進める</button>` };
      }
      if (step === 'story') return { html: nav + storyBlock(th), primary: th.story.status === 'locked' ? '<button class="btn primary" data-cv="cnext">次へ：ミッションにする</button>' : `<button class="btn primary" data-cv="story-lock" ${th.story.secs.some((s) => s.h.trim()) ? '' : 'disabled'}>この構成で確定する</button>` };
      const p = proposePlan(R, th); pendingPlan = p;
      return {
        html: `${nav}${qhead('MISSION PLAN', '決めたことを、ミッションにする', '採用した論点と判断から作った案。選んだものだけ加える。今のミッションは消さない。')}
          ${p.length ? `<div id="planList">${p.map((a, n) => `<label class="check"><input type="checkbox" data-n="${n}" checked><span><span class="ty ty-${a.atype}">${a.atype}</span> ${esc(a.text)}</span></label>`).join('')}</div>` : '<p class="fsubq">加えるミッションはない。</p>'}
          ${th.issues.some((i) => i.scope === 'adopt' && !locked(i)) ? '<p class="note">未確定の判断があるので、確認と判断を先に置いた。根拠のない確定はしない。</p>' : ''}
          <div class="fmore"><button class="linkbtn" data-cv="builder">ゴールから考え直す（MISSION BUILDER）</button></div>`,
        primary: p.length ? '<button class="btn primary" data-cv="plan-ok">選んだものをミッションにする</button>' : `<button class="btn primary" data-cv="think-close">${ms(R).length ? 'ミッションへ' : '取り組みへ'}</button>`,
      };
    }
    function storyBlock(th) {
      const st = th.story, lk = st.status === 'locked';
      return `${qhead('STORY', lk ? '伝える構成（確定）' : '伝える構成を一つ決める', `${esc(th.before || '—')} → ${esc(th.after || '—')}　相手の認識から逆算する。`)}
        ${st.secs.length ? `<div class="secs">${st.secs.map((s, n) => lk
          ? `<div class="sec ro"><span class="n">${n + 1}</span><div><div class="h">${esc(s.h)}</div>${s.msg ? `<div class="m">${esc(s.msg)}</div>` : ''}</div></div>`
          : `<div class="sec"><span class="n">${n + 1}</span><div class="f">${tx(`sec.${s.id}.h`, s.h, '見出し')}${tx(`sec.${s.id}.msg`, s.msg, 'この章で相手に理解・判断してもらうこと')}</div><div class="mv"><button data-cv="sec-up" data-id="${s.id}" aria-label="上へ">↑</button><button data-cv="sec-dn" data-id="${s.id}" aria-label="下へ">↓</button><button data-cv="sec-del" data-id="${s.id}" aria-label="消す">×</button></div></div>`).join('')}</div>` : ''}
        <div class="fmore">${lk ? '<button class="linkbtn" data-cv="story-copy">構成をコピー</button><button class="linkbtn" data-cv="story-reopen">構成を修正する（理由を残す）</button>'
          : `${st.secs.length ? '<button class="linkbtn" data-cv="sec-add">＋ 章を追加</button><button class="linkbtn" data-cv="story-copy">コピー</button>' : '<button class="btn small quiet" data-cv="story-tpl">推奨構成を置く</button>'}${aiBtn('ai-story', '相手から逆算した案')}`}</div>
        <p class="note">確定後は、重大な新事実・前提の変化・論理の欠陥があるときだけ見直す。</p>`;
    }

    // 決定事項からミッション案を作る（AI不要）
    function proposePlan(R, th) {
      const out = [], has = (t) => ms(R).some((k) => k.text === t) || out.some((a) => a.text === t);
      const add = (atype, text, o = {}) => { if (text && !has(text)) out.push({ atype, text, ...o }); };
      ordered(th).filter((i) => i.scope === 'adopt' && !locked(i)).forEach((i) => {
        if (i.next) add('VERIFY', i.next, { iss: i.id, why: i.q });
        else if (i.unknown) add('VERIFY', `確認する：${i.unknown}`, { iss: i.id, why: i.q });
        add('DECIDE', `結論を出す：${i.q}`, { iss: i.id, done: i.exit || '判断カードを確定した' });
      });
      if (th.story.status !== 'locked') add('DECIDE', '伝える構成を根拠と照合して確定する', { done: '構成を確定した' });
      if (th.story.secs.length) th.story.secs.forEach((s) => add('MAKE', `「${s.h}」を作る`, { done: s.msg || '' }));
      else add('MAKE', `${th.output || '成果物'}を作る`);
      add('REVIEW', '完成条件と根拠・表現を確認する', { done: th.done.join(' / ') });
      add('DELIVER', '必要な提出・共有を行う');
      return out;
    }
    let pendingPlan = [];

    // ================= MISSION BUILDER =================
    const TEMPLATE = [['材料を集める', '判断に必要な情報をそろえる', '必要なデータ・資料がそろった'], ['課題を特定する', 'どこに手を入れるか決める', '主要な課題と根拠が明確'], ['方針・優先順位を決める', '限られた時間で成果を出す', '方針と判断理由を確定した'], ['成果物を作る', '決めたことを形にする', '本編と必要な補足ができた'], ['確認して届ける', '必要な品質で相手に届ける', '完成条件を確認し、提出・共有した']];
    let bR = null;
    const B = () => bR && (bR.builder ||= { step: 'goal', goal: '', items: [], i: 0, from: 'list' });
    function builder(R, from) {
      bR = R; const b = B(); b.from = from || 'list';
      if (!b.items.length) { b.step = 'goal'; b.goal = b.goal || defaultGoal(R); }
      ctx.show('define'); document.body.dataset.mood = 'think'; renderBuilder();
    }
    function defaultGoal(R) {
      if (isThink(R)) { const th = R.think; return [th.outcome || th.raw, th.done.length ? '完成条件：' + th.done.join('、') : ''].filter(Boolean).join('\n'); }
      return R.doneWhen || '';
    }
    const newItem = (o = {}) => ({ id: uid(), text: '', why: '', done: '', next: '', deps: [], on: true, ...o });
    function renderBuilder() {
      const R = bR, b = B(); if (!R) return;
      const th = isThink(R) ? R.think : null;
      const head = `<div class="bar"><button class="back" data-cv="b-back">← 戻る</button><span class="phase" style="margin:0">MISSION BUILDER</span><span></span></div><div class="fhead"><span class="pname">${esc(R.text)}</span></div>`;
      let html = '', primary = '';
      if (b.step === 'goal') {
        html = `${qhead('GOAL', '何ができれば十分？', th && th.approved ? '決めたゴールを引き継ぐ。ここから逆算して、必要なミッションを出す。' : 'ここから逆算して、必要なミッションを出す。')}
          ${th && th.approved ? goalRO(th) : tx('b.goal', b.goal, '例：優先順位と根拠を示した提案書を出せている', 3, 'fbig')}
          <div class="opt-list" style="margin-top:16px">
            ${AI ? '<button class="opt" data-cv="b-ai"><span class="ic">✦</span><div>AIにミッション案を出してもらう<small>3〜5個。目的・完了条件・最初の一歩つき。仮案なので一つずつ確かめる</small></div></button>' : ''}
            <button class="opt" data-cv="b-tpl"><span class="ic">▤</span><div>型から作る<small>集める → 特定する → 決める → 作る → 届ける。直して使う</small></div></button>
            <button class="opt" data-cv="b-self"><span class="ic">✎</span><div>自分で書く</div></button></div>`;
      } else if (b.step === 'one' && b.items[b.i]) {
        const it = b.items[b.i], n = b.items.length;
        html = `<div class="fnav"><button class="linkbtn" data-cv="b-prev" ${b.i ? '' : 'disabled'}>‹ 前へ</button><button class="linkbtn" data-cv="b-all">まとめて確認する</button></div>
          ${qhead(`MISSION ${String(b.i + 1).padStart(2, '0')} / ${n}　${dots(n, b.i)}`, '', '')}
          ${tx(`bi.${it.id}.text`, it.text, 'ミッション名（例：現状を把握する）', 2, 'fq-in')}
          ${fld('WHY｜なぜ必要？', tx(`bi.${it.id}.why`, it.why, '例：判断材料を集める'))}
          ${fld('DONE WHEN｜何ができれば十分？', tx(`bi.${it.id}.done`, it.done, '例：流入数・CVR・問い合わせ件数を確認した'))}
          ${fld('NEXT MOVE｜最初の一歩', tx(`bi.${it.id}.next`, it.next, '例：GA4を開いて期間を前年と比べる'))}
          ${b.items.length > 1 ? `<div class="field"><label>先に終わっている必要があるミッション</label><div class="chips">${b.items.filter((x) => x.id !== it.id).map((x) => `<button class="chip ${it.deps.includes(x.id) ? 'on' : ''}" data-cv="b-dep" data-d="${x.id}">${esc(x.text.slice(0, 18) || '（無題）')}</button>`).join('')}</div></div>` : ''}`;
        primary = `<button class="btn primary" data-cv="b-take">採用して次へ</button><button class="btn quiet small" data-cv="b-skip">除外して次へ</button>`;
      } else {
        b.step = 'all';
        const n = b.items.filter((x) => x.on && x.text.trim()).length;
        html = `${qhead('MISSION PLAN', 'この順番で進める？', '並べ替え・除外・追加ができる。始めるまで、今の計画は変わらない。')}
          <div class="bplan">${b.items.map((x, j) => `<div class="brow ${x.on ? '' : 'off'}"><button class="ck ${x.on ? 'on' : ''}" data-cv="b-on" data-id="${x.id}" aria-label="採用">${x.on ? '✓' : ''}</button>
            <div class="f">${tx(`bi.${x.id}.text`, x.text, `ミッション ${j + 1}`)}${tx(`bi.${x.id}.done`, x.done, 'DONE WHEN（任意）')}</div>
            <div class="mv"><button data-cv="b-edit" data-id="${x.id}" aria-label="詳しく">✎</button><button data-cv="b-up" data-id="${x.id}" aria-label="上へ">↑</button><button data-cv="b-dn" data-id="${x.id}" aria-label="下へ">↓</button></div></div>`).join('')}</div>
          <div class="fmore"><button class="linkbtn" data-cv="b-add">＋ ミッションを追加</button>${b.items.length ? '<button class="linkbtn" data-cv="b-reset">作り直す</button>' : ''}</div>
          ${openMs(R).length ? `<p class="note">今あるミッション ${openMs(R).length}件の後ろに加える。</p>` : ''}`;
        primary = `<button class="btn primary" data-cv="b-ok" ${n ? '' : 'disabled'}>この計画で始める（${n}件）</button><button class="btn quiet small" data-cv="b-later">あとで（下書き保存）</button>`;
      }
      $('defineInner').innerHTML = `${head}<div class="focus builder">${html}</div><div class="bdock">${primary}</div>`;
    }
    function builderCommit() {
      const R = bR, b = B(), take = b.items.filter((x) => x.on && x.text.trim()); if (!take.length) return;
      const map = {};
      take.forEach((x) => { map[x.id] = ctx.addKid(R, { text: x.text.trim().slice(0, 80), why: x.why.trim(), done: x.done.trim(), next: x.next.trim(), atype: x.atype || null }); });
      take.forEach((x) => { map[x.id].deps = x.deps.map((d) => map[d] && map[d].id).filter(Boolean); });
      R.builder = null; const f = F(R); f.view = null; f.mid = null;
      if (isThink(R)) { R.think.stage = 4; if (!R.think.approved) { R.think.approved = true; R.think.raw ||= b.goal; } }
      else if (b.goal && !R.doneWhen) R.doneWhen = b.goal.trim();
      ctx.save(); bR = null;
      clarity('MISSION PLAN', `${take.length}つのミッション`, '#3ee6b5');
      setTimeout(() => ctx.launch(R), 450);
    }
    function builderBack() {
      const b = B(); ctx.save(); bR = null;
      if (b && b.from === 'doing') ctx.backToDoing(); else ctx.show('today');
    }

    // ================= 全体を見る（THINKING BOARD） =================
    function board(R) {
      const th = isThink(R) ? R.think : null, all = ms(R), us = unsorted(R);
      const sec = (label, items, empty) => `<div class="bd"><div class="lbl">${label}</div>${items.length ? items.join('') : `<div class="note" style="margin:0">${empty}</div>`}</div>`;
      const mrow = (k, n) => `<div class="bi ${k.status !== 'open' ? 'muted' : ''}">${String(n + 1).padStart(2, '0')}　${k.status === 'done' ? '✓ ' : k.status === 'dropped' ? '— ' : ''}${esc(k.text)}${k.done ? `<small>DONE WHEN　${esc(k.done)}</small>` : ''}</div>`;
      let html = `<h2>全体を見る</h2><p class="sub">何を考え、何を決め、何が残っているか。閉じると今の画面に戻る。</p>`;
      if (th) {
        const list = ordered(th), decided = list.filter(locked), open = list.filter((i) => i.scope !== 'park' && i.scope !== 'supp' && !locked(i));
        const checks = [...openOfType(R, 'VERIFY').map((k) => k.text), ...open.filter((i) => i.unknown).map((i) => '未確認：' + i.unknown)];
        const notDo = [th.oos, ...list.filter((i) => i.scope === 'park').map((i) => i.q)].filter(Boolean);
        html += `<div class="bd"><div class="lbl">GOAL</div>${goalRO(th)}</div>
          ${sec('決まったこと', decided.map((i) => `<div class="bi"><b>${esc(i.dec.text)}</b><small>${esc(i.q)}${i.dec.reason ? '｜理由：' + esc(i.dec.reason) : ''}${i.dec.reopen ? '｜見直す条件：' + esc(i.dec.reopen) : ''}</small></div>`), 'まだない')}
          ${sec('まだ決まっていないこと', open.map((i) => `<div class="bi">${esc(i.q)}${i.dec && i.dec.status === 'tent' ? `<small>暫定：${esc(i.dec.text)}</small>` : ''}</div>`), 'なし')}
          ${sec('確認すべきこと', checks.map((c) => `<div class="bi">${esc(c)}</div>`), 'なし')}
          ${sec('今回は扱わないこと', notDo.map((c) => `<div class="bi">${esc(c)}</div>`), 'なし')}`;
      } else if (R.doneWhen) html += `<div class="bd"><div class="lbl">DONE WHEN</div><div class="bi">${esc(R.doneWhen)}</div></div>`;
      html += sec(`ミッション ${all.filter((k) => k.status !== 'open').length}/${all.length}`, all.map(mrow), 'まだない');
      if (th) {
        html += sec(`構成（${th.story.status === 'locked' ? '確定' : th.story.secs.length ? '暫定' : '未作成'}）`, th.story.secs.map((s, n) => `<div class="bi">${n + 1}. ${esc(s.h)}${s.msg ? `<small>${esc(s.msg)}</small>` : ''}</div>`), 'まだない')
          + sec('APPENDIX / STOCK', [...th.issues.filter((i) => ['appendix', 'stock'].includes(placeOf(i))).map((i) => `<div class="bi">${esc(i.q)}<small>${placeOf(i) === 'appendix' ? '補足' : 'ストック'}</small></div>`), ...th.caps.filter((c) => c.place === 'appendix' || c.place === 'stock').map((c) => `<div class="bi">${esc(c.raw)}<small>${c.place === 'appendix' ? '補足' : 'ストック'}</small></div>`)], 'なし');
      }
      html += `<div class="bd"><div class="lbl">未整理のメモ ${us.length}件</div>${us.length ? us.map((c) => `<div class="cap"><span class="t">${esc(c.raw)}</span><select data-cvsel="assign" data-id="${c.id}"><option value="">どうする？</option>${th ? th.issues.map((i) => `<option value="${i.id}">問い：${esc(i.q.slice(0, 24))}</option>`).join('') + '<option value="+new">＋ 新しい問いにする</option>' : ''}<option value="+mission">ミッションにする…</option>${th ? '<option value="appendix">補足に置く</option><option value="stock">ストックに置く</option>' : ''}<option value="del">消す</option></select></div>`).join('') : '<div class="note" style="margin:0">なし</div>'}</div>
        ${th && th.undo ? `<p class="sub">直前の変更：${esc(th.undo.label)} <button class="linkbtn" data-cv="undo">元に戻す</button></p>` : ''}
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">${th ? '<button class="btn quiet small" data-cv="b-goto" data-s="2">整理し直す</button><button class="btn quiet small" data-cv="b-goto" data-s="3">判断を見る</button>' : ''}<button class="btn small" data-act="sheet-close">閉じる</button></div>`;
      sheet(html);
    }
    function missionsSheet(R) {
      const all = ms(R), cur = mode(R) === 'mission' ? pickMission(R) : null;
      sheet(`<h2>ミッション</h2><p class="sub">タップでそのミッションに移る。順番の入れ替え、完了の取り消しもここで。</p>
        <div class="plan">${all.map((k, n) => `<div class="arow ${k.status !== 'open' ? 'done' : ''} ${cur && cur.id === k.id ? 'now' : ''}">
          <span class="ck">${k.status === 'done' ? '✓' : k.status === 'dropped' ? '—' : n + 1}</span>
          <button class="t tbtn" data-cv="${k.status === 'open' ? 'm-sel' : 'm-undo'}" data-id="${k.id}">${esc(k.text)}${k.status === 'open' && !depsOk(k) ? '<small>前提待ち</small>' : ''}${k.status !== 'open' ? `<small>${k.status === 'done' ? '完了' : '中止'}・タップで未完了に戻す</small>` : ''}</button>
          <span class="mv"><button data-cv="m-up" data-id="${k.id}" aria-label="上へ">↑</button><button data-cv="m-dn" data-id="${k.id}" aria-label="下へ">↓</button></span></div>`).join('')}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px"><button class="btn quiet small" data-cv="builder">ミッションを足す</button><button class="btn small" data-act="sheet-close">閉じる</button></div>`);
    }

    // ================= FINISH CHECK（本体） =================
    function finish(R) {
      const th = isThink(R) ? R.think : null, left = openMs(R);
      const items = th ? [...th.done.filter(Boolean).map((d) => '完成条件：' + d), '結論と根拠を説明できる', '相手（自分）が判断・行動できる', '判断に欠かせない未検証のことが残っていない', '必要な提出・共有が済んだ']
        : [R.doneWhen ? '完成条件：' + R.doneWhen : 'やりたかったことが、できた'];
      const warn = th ? th.issues.filter((i) => i.scope === 'adopt' && i.dec && i.dec.status === 'tent').map((i) => '暫定の判断：' + i.q) : [];
      sheet(`<h2>FINISH CHECK</h2><p class="sub">満たしているものにチェック。改善点の網羅ではなく、未達だけを見る。</p>
        ${left.length ? `<div class="warn-box"><div>残りのミッション ${left.length}件：${left.map((k) => esc(k.text)).join(' / ')}</div><div style="margin-top:6px"><button class="linkbtn" data-cv="drop-left">完成条件はもう満たした → 残りを中止して判定する</button></div></div>` : ''}
        ${warn.length ? `<div class="warn-box">${warn.map((w) => `<div>${esc(w)}</div>`).join('')}</div>` : ''}
        <div id="geList">${items.map((x, i) => `<label class="check"><input type="checkbox" data-i="${i}"><span>${esc(x)}</span></label>`).join('')}</div>
        <p class="sub" style="margin-top:14px">「もっと良くできるかも」だけでは再開しない。成果物の品質は、あなたが確かめる。</p>
        <div style="display:flex;flex-direction:column;gap:8px"><button class="btn" id="geGo" data-act="ge-go" disabled>終わらせる → 壊す</button><button class="btn ghost" id="geBack">未達のところに戻る</button></div>`);
      const upd = () => { const all = [...$('geList').querySelectorAll('input')].every((c) => c.checked) && !openMs(R).length; $('geGo').disabled = !all; if (all && window.FX) FX.sound.tick(); };
      $('geList').addEventListener('change', upd); upd();
      $('geBack').onclick = () => {
        const miss = [...$('geList').querySelectorAll('input')].filter((c) => !c.checked).map((c) => items[+c.dataset.i]);
        if (miss[0] && ms(R).length) { const k = ctx.addKid(R, { text: '未達：' + miss[0].replace('完成条件：', ''), atype: 'REVIEW' }); F(R).mid = k.id; }
        else if (miss[0]) R.next = '未達：' + miss[0].replace('完成条件：', '');
        F(R).view = null; ctx.save(); closeSheet(); ctx.refresh();
      };
    }

    // ================= 詰まった / 反論への備え / AI =================
    function stuck(R) {
      const opts = !isThink(R) ? [
        ['🧩', '何から手をつけるか分からない', ms(R).length ? 'ミッションを足す・見直す' : 'ゴールから逆算して、ミッションに分ける', 'builder'],
        ['🪨', '思ったより重い', '考える仕事として整理する', 'think-start'],
        ...(AI ? [['💬', 'AIに一言相談する', '一つの気づき・一つの判断・次の行動だけ返す', 'consult']] : []),
        ...(ms(R).length ? [['🏁', 'もう終えていい？', '完成条件と照らす', 'st-finish']] : []),
        ['🎮', '気分が乗らない', '30秒のミニゲームで切り替える', 'st-reset'],
        ['☁', 'もう疲れた', '画面から離れて休む', 'st-rest'],
      ] : [
        ['🌀', '論点が増えた', 'メモを問いにまとめ直す', 'st-synth'],
        ['🧭', '何のためか分からなくなった', 'ゴールと完成条件を見る', 'st-goal'],
        ['🪢', '伝え方が決まらない', '相手の BEFORE → AFTER から一案にする', 'st-story'],
        ['🛡', '反論が不安・もっと根拠が欲しい', '必要な検証か、補足か、不安かを分ける', 'db'],
        ...(AI ? [['💬', 'AIに一言相談する', '一つの気づき・一つの判断・次の行動だけ返す', 'consult']] : []),
        ['🏁', 'もう終えていい？', '完成条件と照らす', 'st-finish'],
        ['🎮', '気分が乗らない', '30秒のミニゲームで切り替える', 'st-reset'],
        ['☁', 'もう疲れた', '画面から離れて休む', 'st-rest'],
      ];
      sheet(`<h2>どこで詰まってる？</h2><p class="sub">当てはまるものを一つ。戻ってきても、今の画面はそのまま残る。</p>
        <div class="opt-list">${opts.map(([ic, a, b, act]) => `<button class="opt" ${['st-reset', 'st-rest'].includes(act) ? `data-act="${act}"` : `data-cv="${act}"`}><span class="ic">${ic}</span><div>${a}<small>${b}</small></div></button>`).join('')}</div>`);
    }
    let dbQueue = [];
    function defense() {
      sheet(`<h2>反論への備え</h2><p class="sub"><b>その根拠が足りないと、今回の判断を誤る可能性がある？</b><br>当てはまるものを全部。混ざっていていい。</p>
        <div id="dbList">
          <label class="check"><input type="checkbox" value="v"><span>① 結論の妥当性に関わる<small class="d">→ 確認ミッションにする</small></span></label>
          <label class="check"><input type="checkbox" value="a"><span>② 補足的な質問への備え<small class="d">→ Appendix か回答メモに置く</small></span></label>
          <label class="check"><input type="checkbox" value="p"><span>③ 答えられないこと自体が不安<small class="d">→ 想定外の質問への対応を一度練習する</small></span></label>
        </div><button class="btn" style="width:100%;margin-top:14px" data-cv="db-next">次へ</button>`);
    }
    function dbStep() {
      const k = dbQueue.shift();
      if (!k) { closeSheet(); ctx.refresh(); return; }
      if (k === 'v') sheet(`<h2>① 確かめることを一つ</h2><p class="sub">判断に関わるなら、検証は省かない。</p><div class="field"><input id="dbIn" placeholder="例：前年同期間の流入・CVRと比べる"></div><button class="btn" style="width:100%" data-cv="db-v">確認ミッションにする</button>`);
      if (k === 'a') sheet(`<h2>② 補足に置く</h2><p class="sub">想定される質問と、答えの手がかりを一行で。清書は不要。</p><div class="field"><input id="dbIn" placeholder="例：予算は？→ 概算レンジだけ示す"></div><button class="btn" style="width:100%" data-cv="db-a">Appendixに置く</button>`);
      if (k === 'p') sheet(`<h2>③ 一度だけ練習</h2><p class="sub">全部に答えられることは、提出の条件じゃない。たとえば：</p>
        <div class="practice">「現時点ではそこまで検証できていません。その条件で今回の結論が変わるのであれば、優先して確認します。」</div>
        <div class="practice"><b>データ不足を突かれたら</b>「ここは事実、ここは仮説です」と分けて話す。</div>
        <div class="practice"><b>反論が正しかったら</b>「その通りです。そこは修正します」と認識を直す。</div>
        <div class="practice"><b>即答できないなら</b>「何を、いつまでに確認するか」を伝える。</div>
        <button class="btn" style="width:100%;margin-top:14px" data-cv="db-next2">練習した</button>`);
      setTimeout(() => $('dbIn') && $('dbIn').focus(), 300);
    }

    let pendingAI = null;
    function aiConfirm(what, run) {
      pendingAI = run;
      sheet(`<h2>Claudeに送って考えてもらう</h2><p class="sub">次の内容をClaudeに送る。送るのはこの操作のときだけ。結果は仮案で、使うかはあなたが決める。</p>
        <div class="send-list">${what.map((w) => `<div>・${esc(w)}</div>`).join('')}</div>
        <p class="sub">業務の秘密や個人情報が入っているなら、送らずに手で進められる。</p>
        <div style="display:flex;flex-direction:column;gap:8px"><button class="btn" data-cv="ai-send">送る</button><button class="btn quiet" data-act="sheet-close">送らない</button></div>`);
    }
    async function ask(prompt) {
      const r = await AI(prompt, { modelTier: 'default' });
      const m = String((r && r.text) || '').match(/\{[\s\S]*\}/);
      if (!m) throw { code: 'parse' };
      return JSON.parse(m[0]);
    }
    function aiRun(fn) {
      sheet('<h2>考えています…</h2><p class="sub">数秒〜数十秒かかる。閉じても、今のデータはそのまま。</p><div class="ai-wait"><i></i><i></i><i></i></div>');
      fn().catch((e) => {
        const msg = e && e.code === 'rate_limited' ? '混み合っている。少し時間をおいてから試して。' : e && e.code === 'not_granted' ? 'AIの利用が許可されていない。手で進められる。' : 'うまくいかなかった。手で続けられる。';
        sheet(`<h2>AIが使えなかった</h2><p class="sub">${msg}</p><button class="btn quiet" style="width:100%" data-act="sheet-close">閉じる</button>`);
      });
    }
    const goalBrief = (R) => { const th = isThink(R) ? R.think : null; return th ? `成果物:${th.output || '-'} / 目的:${th.outcome || th.raw || '-'} / 完成条件:${th.done.join('、') || '-'} / やらないこと:${th.oos || '-'}` : `完成条件:${R.doneWhen || '-'}`; };
    function aiGoal(R) {
      const th = R.think;
      aiConfirm(['タスク名：' + R.text, 'ゴール欄の文章（' + th.raw.length + '文字）'], () => aiRun(async () => {
        const j = await ask(`あなたは重い仕事のゴール整理を手伝う。次の自由記述から、ゴールの仮案を作る。書かれていない事実は作らない。
相手の合意そのものは相手次第なので完成条件にしない。完成条件は本人が制御できる成果物・提出・判断材料で書く。対外資料でなければ before/after は本人やチームの状態変化にする。
JSONだけを返す：{"output":"成果物（短い名詞句）","outcome":"目的：起きてほしい変化（1文）","before":"相手の今の認識","after":"終わった後の認識","done":["完成条件を2〜4個"],"oos":["今回やらないこと0〜3個"]}
タスク名：${R.text}
自由記述：${th.raw || R.text}`);
        snap(th, 'AIのゴール案');
        th.output = String(j.output || th.output); th.outcome = String(j.outcome || th.outcome); th.before = String(j.before || th.before); th.after = String(j.after || th.after);
        if (Array.isArray(j.done) && j.done.length) th.done = j.done.map(String).slice(0, 6);
        if (Array.isArray(j.oos)) th.oos = j.oos.map(String).join('、') || th.oos;
        th.ui.step = 'review'; ctx.save(); closeSheet(); ctx.refresh(); toast('AIの下書きを入れた。直したいところだけ直す');
      }));
    }
    function aiIssues(R) {
      const th = R.think;
      if (!th.caps.length) { toast('先にメモを出そう'); return; }
      const keepIss = th.issues.filter((i) => i.dec && (i.dec.status === 'locked' || i.dec.status === 'tent'));
      aiConfirm(['ゴール（成果物・目的・完成条件）', `メモ ${th.caps.length}件の原文`, ...(keepIss.length ? [`判断済みの問い ${keepIss.length}件（変更しない）`] : [])], () => aiRun(async () => {
        const j = await ask(`重い仕事のメモを、ゴールに届くために答えるべき「問い」にまとめる。
規則：メモの原文は変えずidで参照する。メモにない事実を作らない。仮説を事実として扱わない。同じ意味のメモは同じ問いに入れる。問いは2〜5個。各メモはどれか1つの問いに入れ、どれにも合わないものは rest に入れる。今取り組むべき問いを1つ選ぶ（他の問いの前提になるもの）。
判断済みの問いは変えず、同じ問いを作らない。関係するメモは keep にその問いのidで入れる。
JSONだけを返す：{"summary":"全体として何を考えているか（2文以内）","issues":[{"q":"問い（？で終える）","capIds":["メモid"],"known":"分かっていること（メモにある事実だけ）","hypo":"仮説","unknown":"未確認のこと","next":"次の具体的な確認を1つ（動詞で終える）","deps":[先に答える問いの番号（0始まり）]}],"current":番号,"types":{"メモid":"事実|仮説|疑問|アイデア|懸念|やること"},"keep":{"メモid":"判断済みの問いid"},"rest":["メモid"]}
ゴール：${goalBrief(R)}
判断済みの問い：${keepIss.map((i) => `[${i.id}] ${i.q}`).join(' / ') || 'なし'}
メモ：
${th.caps.map((c) => `[${c.id}] ${c.raw}`).join('\n')}`);
        const iss2 = Array.isArray(j.issues) ? j.issues.filter((x) => x && x.q) : [];
        if (!iss2.length) throw { code: 'parse' };
        pendingProp = j;
        sheet(`<h2>整理案</h2><p class="sub">${esc(j.summary || '')}</p>
          ${iss2.map((x, n) => `<div class="prop"><b>${n === j.current ? 'CURRENT　' : ''}${esc(x.q)}</b><small>メモ ${(x.capIds || []).length}件${x.unknown ? '｜未確認：' + esc(x.unknown) : ''}${x.next ? '｜NEXT：' + esc(x.next) : ''}</small></div>`).join('')}
          <p class="sub" style="margin-top:12px">${keepIss.length ? `判断済みの問い${keepIss.length}件はそのまま残す。` : ''}${th.issues.length - keepIss.length ? `今の未判断の問い${th.issues.length - keepIss.length}件はこの案で置き換わる（元に戻せる）。` : ''}メモの原文は変わらない。</p>
          <div style="display:flex;flex-direction:column;gap:8px"><button class="btn" data-cv="prop-ok">この整理で反映する</button><button class="btn quiet" data-act="sheet-close">破棄する</button></div>`);
      }));
    }
    let pendingProp = null;
    function applyProp(R) {
      const th = R.think, j = pendingProp; if (!j) return;
      snap(th, 'AIの整理');
      const keep = th.issues.filter((i) => i.dec && (i.dec.status === 'locked' || i.dec.status === 'tent'));
      const keepIds = new Set(keep.map((i) => i.id)), keptQ = new Set(keep.map((i) => i.q.trim()));
      th.caps.forEach((c) => { if (c.iss && !keepIds.has(c.iss)) c.iss = null; });
      const made = j.issues.filter((x) => x && x.q && !keptQ.has(String(x.q).trim())).map((x) => { const i = newIssue({ issues: [] }, String(x.q)); Object.assign(i, { known: String(x.known || ''), hypo: String(x.hypo || ''), unknown: String(x.unknown || ''), next: String(x.next || '') }); return { i, x }; });
      made.forEach(({ i, x }) => { i.deps = (x.deps || []).map((n) => made[n] && made[n].i.id).filter((d) => d && d !== i.id); (x.capIds || []).forEach((cid) => { const c = th.caps.find((z) => z.id === cid); if (c && !c.place) c.iss = i.id; }); });
      Object.entries(j.keep || {}).forEach(([cid, iid]) => { const c = th.caps.find((z) => z.id === cid); if (c && keepIds.has(iid)) c.iss = iid; });
      Object.entries(j.types || {}).forEach(([cid, ty]) => { const c = th.caps.find((z) => z.id === cid); if (c) c.type = String(ty).slice(0, 6); });
      th.issues = [...keep, ...made.map((m) => m.i)];
      if (made[j.current]) th.active = made[j.current].i.id;
      if (j.summary) th.summary = String(j.summary);
      th.ui.step = 'map'; pendingProp = null; ctx.save(); closeSheet(); ctx.refresh();
      clarity('SYNTHESIS', '見えてきた', '#7ea6ff');
    }
    function aiStory(R) {
      const th = R.think, adopted = ordered(th).filter((i) => i.scope === 'adopt');
      aiConfirm(['ゴールと BEFORE → AFTER', `採用した問い ${adopted.length}件と判断`], () => aiRun(async () => {
        const j = await ask(`伝える構成を一つだけ提案する。相手の認識 BEFORE→AFTER から逆算し、各章で相手に何を理解・判断してもらうかを書く。複数案は出さない。未確認の判断を確定として扱わない。結論・判断に不可欠な根拠と重大なリスクは本編に入れる。
JSONだけを返す：{"sections":[{"h":"見出し","msg":"この章で相手に理解・判断してもらうこと（1文）"}],"reason":"この構成にした理由（1文）"}　章は3〜6。
ゴール：${goalBrief(R)}
BEFORE：${th.before || '-'}　AFTER：${th.after || '-'}
採用した問いと判断：${adopted.map((i) => `${i.q}＝${i.dec && i.dec.text ? i.dec.text + '（' + ({ locked: '確定', tent: '暫定' }[i.dec.status] || '未決') + '）' : '未決'}`).join(' / ') || 'なし'}`);
        if (!Array.isArray(j.sections) || !j.sections.length) throw { code: 'parse' };
        snap(th, 'AIの構成案');
        th.story.secs = j.sections.slice(0, 8).map((s) => ({ id: uid(), h: String(s.h || ''), msg: String(s.msg || ''), ev: '' }));
        th.story.status = 'draft';
        ctx.save(); closeSheet(); ctx.refresh(); toast(j.reason ? '構成案：' + String(j.reason).slice(0, 60) : '構成案を入れた');
      }));
    }
    function aiMissions(R) {
      const b = B(), th = isThink(R) ? R.think : null;
      aiConfirm(['タスク名：' + R.text, th && th.approved ? 'ゴール（成果物・目的・完成条件・やらないこと）' : '「何ができれば十分？」の文章', ...(th && th.issues.some(locked) ? ['決まったこと'] : []), ...(openMs(R).length ? [`今あるミッション ${openMs(R).length}件の名前`] : [])], () => aiRun(async () => {
        const j = await ask(`仕事のゴールから逆算して、必要なミッション（サブタスク）を提案する。
手順：ゴール・完成条件・範囲外を把握 → 達成に必要な成果・判断を洗い出す → 実行できるミッションに変える → 順番と依存を整理 → 最初の具体的な一歩を出す。
規則：原則3〜5個。個数合わせのために仕事を増やさない。範囲外のことは入れない。書かれていない事実を作らない（必要なデータがなければ確認のミッションにする）。既にあるミッションと重ねない。
JSONだけを返す：{"missions":[{"title":"ミッション名（動詞で終える、25字以内）","why":"なぜ必要か（短く）","done":"何ができれば十分か（1文）","next":"最初の一歩（具体的に、30字以内）","deps":[先に終わる必要があるミッションの番号（0始まり）],"type":"VERIFY|DECIDE|MAKE|REVIEW|DELIVER"}]}
タスク名：${R.text}
ゴール：${th && th.approved ? goalBrief(R) : b.goal || '-'}
決まったこと：${th ? th.issues.filter(locked).map((i) => i.dec.text).join(' / ') || 'なし' : 'なし'}
今あるミッション：${openMs(R).map((k) => k.text).join(' / ') || 'なし'}`);
        const list = Array.isArray(j.missions) ? j.missions.filter((x) => x && x.title) : [];
        if (!list.length) throw { code: 'parse' };
        const items = list.slice(0, 8).map((x) => newItem({ text: String(x.title), why: String(x.why || ''), done: String(x.done || ''), next: String(x.next || ''), atype: TYPES.includes(x.type) ? x.type : null }));
        list.slice(0, 8).forEach((x, n) => { items[n].deps = (x.deps || []).map((d) => items[d] && items[d].id).filter((d) => d && d !== items[n].id); });
        b.items = items; b.i = 0; b.step = 'one'; ctx.saveLocal(); closeSheet(); renderBuilder();
      }));
    }
    function consult() {
      sheet(`<h2>AIに一言相談</h2><p class="sub">何に詰まってる？ 返すのは「一つの気づき・一つの判断・次の行動」だけ。</p>
        <div class="field"><textarea id="csIn" rows="3" placeholder="例：競合調査をどこまでやるか決められない"></textarea></div>
        <button class="btn" style="width:100%" data-cv="consult-go">相談する</button>`);
      setTimeout(() => $('csIn') && $('csIn').focus(), 300);
    }
    let pendingNext = null;
    function consultGo(R) {
      const th = isThink(R) ? R.think : null, v = ($('csIn') || {}).value || ''; if (!v.trim()) return;
      const c = th && current(th), M = mode(R) === 'mission' ? pickMission(R) : null;
      aiConfirm(['ゴール', M ? '今のミッション：' + M.text : '今の問い：' + (c ? c.q : 'なし'), ...(th ? ['決まったこと'] : []), 'いま書いた相談文'], () => aiRun(async () => {
        const j = await ask(`重い仕事で詰まっている人に短く答えるメンター。長い対話にしない。反論を大量に出さない。心理状態を断定しない。論点が増えたら必要なものを特定し、迷っていたら判断基準と推奨案を示し、根拠不足なら結論を左右する確認を一つに絞る。完成が近ければ当初の完成条件との照合を優先する。
JSONだけを返す：{"insight":"一つの気づき（1文）","decision":"一つの判断（基準と推奨、1文）","next":"具体的な次の行動を1つ（40字以内、動詞で終える）"}
ゴール：${goalBrief(R)}
今の対象：${M ? M.text : c ? c.q : R.text}
決まったこと：${th ? th.issues.filter(locked).map((i) => i.dec.text).join(' / ') || 'なし' : 'なし'}
相談：${v}`);
        pendingNext = String(j.next || '').slice(0, 80);
        sheet(`<h2>ひとこと</h2>
          <div class="cs"><span>気づき</span>${esc(j.insight || '')}</div><div class="cs"><span>判断</span>${esc(j.decision || '')}</div><div class="cs"><span>次の行動</span>${esc(pendingNext)}</div>
          <p class="sub">AIの提案。判断するのはあなた。</p>
          <div style="display:flex;flex-direction:column;gap:8px">${pendingNext ? '<button class="btn" data-cv="cs-next">次の一手にする</button>' : ''}<button class="btn quiet" data-act="sheet-close">閉じる</button></div>`);
      }));
    }

    // ================= 操作 =================
    function setField(R, path, v) {
      const th = R.think, p = path.split('.');
      if (p[0] === 'R') { R[p[1]] = v; return; }
      if (p[0] === 'm') { const k = ctx.task(p[1]); if (k) k[p[2]] = v; return; }
      if (p[0] === 'b') { const b = B(); if (b) b[p[1]] = v; return; }
      if (p[0] === 'bi') {
        const b = B(), it = b && b.items.find((x) => x.id === p[1]); if (!it) return; it[p[2]] = v;
        const ok = $('defineInner').querySelector('[data-cv="b-ok"]');
        if (ok) { const n = b.items.filter((x) => x.on && x.text.trim()).length; ok.disabled = !n; ok.textContent = `この計画で始める（${n}件）`; }
        return;
      }
      if (!th) return;
      if (p[0] === 'done') { th.done[+p[1]] = v; return; }
      if (p[0] === 'iss') { const i = iss(th, p[1]); if (i) i[p[2]] = v; return; }
      if (p[0] === 'dec') { const i = iss(th, p[1]); if (i) { i.dec ||= blankDec(); if (i.dec.status !== 'locked') i.dec[p[2]] = v; } return; }
      if (p[0] === 'sec') { const s = th.story.secs.find((x) => x.id === p[1]); if (s && th.story.status !== 'locked') s[p[2]] = v; return; }
      if (th.approved && !th.editing && ['raw', 'output', 'outcome', 'before', 'after', 'oos'].includes(p[0])) return;
      th[p[0]] = v;
    }
    function newIssue(th, q) { const i = { id: uid(), q: q || '', known: '', hypo: '', unknown: '', next: '', deps: [], scope: null, res: null, exit: '', place: null, dec: blankDec() }; th.issues.push(i); return i; }
    function addCaps(R, text) {
      const th = R.think, lines = text.split(/\n+/).map((s) => s.replace(/^\s*([・\-*●•]|\d+[.)．])\s*/, '').trim()).filter(Boolean);
      lines.forEach((raw) => th.caps.push({ id: uid(), raw, at: Date.now(), type: null, iss: th.focus && iss(th, th.focus) ? th.focus : null, place: null }));
      return lines.length;
    }
    function move(arr, id, d) { const i = arr.findIndex((x) => x.id === id), j = i + d; if (i < 0 || j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; }
    const top = () => { const d = $('doing'); if (d) d.scrollTo({ top: 0 }); };
    function gotoStage(R, s, step) {
      const th = R.think; th.stage = s; th.ui.step = step || null; F(R).view = s === 4 ? null : 'think';
      if (s === 1) { th.divAt = Date.now(); th.divNudged = false; }
      ctx.save(); ctx.refresh(); top();
    }
    function reasonSheet(title, sub, act, id) {
      sheet(`<h2>${title}</h2><p class="sub">${sub}</p><div class="opt-list">
        ${REASONS.map((r) => `<button class="opt" data-cv="${act}" data-r="${r}" ${id ? `data-id="${id}"` : ''}><span class="ic">↩</span><div>${r}</div></button>`).join('')}
        <button class="opt" data-act="sheet-close"><span class="ic">→</span><div>やっぱり、このまま進む</div></button></div>`);
    }
    function stepC(R, d) { const th = R.think, sq = cseq(th), k = Math.max(0, sq.indexOf(th.ui.step)); th.ui.step = sq[Math.max(0, Math.min(sq.length - 1, k + d))]; ctx.save(); ctx.refresh(); top(); }
    function stepD(R, d) { const th = R.think, k = Math.max(0, DEF_STEPS.indexOf(th.ui.step || 'raw')); th.ui.step = DEF_STEPS[Math.max(0, Math.min(DEF_STEPS.length - 1, k + d))]; ctx.save(); ctx.refresh(); top(); }
    function completeMission(R, M) {
      ctx.completeKid(M);
      const f = F(R); f.view = 'clear'; f.cleared = M.id; f.mid = null;
      ctx.pause(); ctx.save(); ctx.refresh(); top();
      const X = window.FX;
      if (X) { X.sound.stage(); X.haptic([10, 30, 10]); setTimeout(() => { const el = document.querySelector('.clear-card .mc'); const r = el ? el.getBoundingClientRect() : { left: innerWidth / 2, top: 200, width: 0, height: 0 }; X.sparks(r.left + r.width / 2, r.top + r.height / 2, 40, { colors: ['#3ee6b5', '#b5ffe9', '#ffffff'], speed: 9 }); }, 120); }
      if (M.atype === 'VERIFY' && M.iss && isThink(R) && iss(R.think, M.iss) && !locked(iss(R.think, M.iss))) setTimeout(() => toast('確認できた。分かったことで判断を更新できる（考える → 決める）'), 900);
      checkBreak(R);
    }
    function checkBreak(R) {
      if (isThink(R) && !R.think.broke && canMake(R)) { R.think.broke = true; ctx.save(); setTimeout(() => clarity('BREAKTHROUGH', '突破した', '#3ee6b5'), 1100); }
    }
    function memoSheet() {
      sheet(`<h2>メモする</h2><p class="sub">浮かんだことを一行で。記録しても、決めたことやミッションは変わらない。整理は「全体を見る」からいつでも。</p>
        <div class="field"><input id="memoIn" maxlength="200" placeholder="例：前年同期間との比較も必要かもしれない" enterkeyhint="done"></div>
        <button class="btn" style="width:100%" data-cv="memo-save">記録する</button>`);
      setTimeout(() => { const i = $('memoIn'); if (i) { i.focus(); i.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); const b = document.querySelector('[data-cv="memo-save"]'); b && b.click(); } }); } }, 250);
    }

    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-cv]'); if (!b) return;
      const a = b.dataset.cv;
      // MISSION BUILDER（取り組み中でなくても使う）
      if (bR && a.startsWith('b-') && a !== 'b-goto') {
        const bb = B(), R = bR, cur = () => bb.items[bb.i];
        switch (a) {
          case 'b-back': builderBack(); return;
          case 'b-ai': aiMissions(R); return;
          case 'b-tpl': bb.items = TEMPLATE.map(([text, why, done]) => newItem({ text, why, done })); bb.i = 0; bb.step = 'one'; break;
          case 'b-self': bb.items = [newItem()]; bb.step = 'all'; break;
          case 'b-prev': bb.i = Math.max(0, bb.i - 1); break;
          case 'b-take': case 'b-skip': if (cur()) cur().on = a === 'b-take'; if (bb.i < bb.items.length - 1) bb.i++; else bb.step = 'all'; break;
          case 'b-all': bb.step = 'all'; break;
          case 'b-dep': { const it = cur(), d = b.dataset.d; it.deps = it.deps.includes(d) ? it.deps.filter((x) => x !== d) : [...it.deps, d]; break; }
          case 'b-on': { const it = bb.items.find((x) => x.id === b.dataset.id); if (it) it.on = !it.on; break; }
          case 'b-edit': bb.i = bb.items.findIndex((x) => x.id === b.dataset.id); bb.step = 'one'; break;
          case 'b-up': move(bb.items, b.dataset.id, -1); break;
          case 'b-dn': move(bb.items, b.dataset.id, 1); break;
          case 'b-add': bb.items.push(newItem()); ctx.saveLocal(); renderBuilder(); setTimeout(() => { const l = $('defineInner').querySelectorAll('.brow input'); if (l.length > 1) l[l.length - 2].focus(); }, 30); return;
          case 'b-reset': bb.items = []; bb.step = 'goal'; break;
          case 'b-ok': builderCommit(); return;
          case 'b-later': builderBack(); toast('下書きを残した。もう一度開くと続きから'); return;
          default: return;
        }
        ctx.saveLocal(); renderBuilder(); const d = $('define'); if (d) d.scrollTo({ top: 0 }); return;
      }
      const R = (bR && $('define') && !$('define').classList.contains('hidden') ? bR : null) || ctx.curTask(); if (!R) return;
      const th = R.think, id = b.dataset.id, I = th && id && th.issues ? iss(th, id) : null;
      const done = (msg) => { ctx.save(); ctx.refresh(); if (msg) toast(msg); };
      switch (a) {
        case 'board': board(R); break;
        case 'missions': missionsSheet(R); break;
        case 'memo': memoSheet(); break;
        case 'memo-save': {
          const v = ($('memoIn') || {}).value; if (!v || !v.trim()) return;
          memos(R).push({ id: uid(), raw: v.trim(), at: Date.now(), type: null, iss: th && th.focus && th.issues && iss(th, th.focus) ? th.focus : null, place: null });
          ctx.save(); closeSheet(); if (window.FX) { FX.sound.park(); FX.haptic(6); } toast('記録した。決めたことは変わらない'); break;
        }
        case 'builder': closeSheet(); builder(R, 'doing'); break;
        case 'think-start': ctx.startThinking(R); break;
        case 'think-open':
          sheet(`<h2>考える</h2><p class="sub">どこから考える？ 戻っても、今のミッションはそのまま。</p><div class="opt-list">
            ${STAGES.slice(0, 4).map(([en, jp], i) => `<button class="opt" data-cv="b-goto" data-s="${i}"><span class="ic">${i + 1}</span><div>${jp}<small>${['目的・完成条件・やらないこと', '頭の中を書き出す', 'メモを問いにまとめる', '採用・判断・構成・ミッション化'][i]}</small></div></button>`).join('')}</div>`);
          break;
        case 'think-close': F(R).view = null; if (th) th.stage = 4; done(); top(); break;
        case 'b-goto': closeSheet(); gotoStage(R, +b.dataset.s); break;
        case 'goto': gotoStage(R, +b.dataset.s, b.dataset.step); break;
        case 'undo': closeSheet(); restore(R); break;
        // ミッション
        case 'm-done': { const M = ctx.task(id); if (M && M.status === 'open') completeMission(R, M); break; }
        case 'go-next': { const f = F(R); f.view = null; f.cleared = null; ctx.resume(); done(); top(); if (!openMs(R).length) setTimeout(() => finish(R), 200); break; }
        case 'next-did': { const M = pickMission(R); if (!M) return; M.next = ''; done('できた。次の一歩を書こう。ミッションが終わったら「できた」'); setTimeout(() => { const i = document.querySelector(`[data-cvf="m.${M.id}.next"]`); i && i.focus(); }, 50); break; }
        case 'm-sel': { const k = ctx.task(id); if (!k) return; if (!depsOk(k)) { toast('前提のミッションがまだ。終わってから始めよう'); return; } const f = F(R); f.mid = id; f.view = null; closeSheet(); done(); top(); break; }
        case 'm-undo': { const k = ctx.task(id); if (!k) return; ctx.reopenKid(k); F(R).mid = id; F(R).view = null; closeSheet(); done('未完了に戻した'); break; }
        case 'm-up': case 'm-dn': { const ids = ms(R).map((k) => k.id), i = ids.indexOf(id), j = i + (a === 'm-up' ? -1 : 1); if (j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j], ids[i]]; ctx.setOrder(ids); ctx.save(); missionsSheet(R); ctx.refresh(); break; }
        case 'unblock': { const o = openMs(R); o.forEach((k) => { k.deps = []; }); F(R).mid = o[0] && o[0].id; done('前提を外した'); break; }
        case 'drop-left':
          sheet(`<h2>残りのミッションを中止する？</h2><p class="sub">完了ではなく「中止」として残す。延期した大事なことや未検証の重大事項は消さない。</p><div class="opt-list">
            ${['完成条件をもう満たした', '不要になった'].map((r) => `<button class="opt" data-cv="drop-go" data-r="${r}"><span class="ic">—</span><div>${r}</div></button>`).join('')}<button class="opt" data-act="sheet-close"><span class="ic">←</span><div>やめる</div></button></div>`);
          break;
        case 'drop-go': openMs(R).forEach((k) => ctx.dropKid(k, b.dataset.r)); ctx.save(); ctx.refresh(); finish(R); break;
        case 'st-finish': closeSheet(); setTimeout(() => finish(R), 280); break;
        // ゴール（1トピック1画面）
        case 'dnext': if (th.ui.step === 'done') th.done = th.done.map((s) => s.trim()).filter(Boolean); stepD(R, 1); break;
        case 'dprev': stepD(R, -1); break;
        case 'dstep': th.ui.step = b.dataset.step; done(); top(); break;
        case 'done-add': th.done.push(''); ctx.save(); ctx.refresh(); setTimeout(() => { const l = document.querySelectorAll('[data-cvf^="done."]'); l.length && l[l.length - 1].focus(); }, 30); break;
        case 'done-del': th.done.splice(+b.dataset.i, 1); done(); break;
        case 'goal-skip': if (!th.raw.trim()) th.raw = R.text; th.approved = true; th.goalV = 1; th.stage = 4; F(R).view = null; done('ゴール設定を飛ばした。必要になったら「考える」から'); break;
        case 'goal-ok': {
          th.done = th.done.map((s) => s.trim()).filter(Boolean);
          if (!th.raw.trim() && !th.output.trim() && !th.outcome.trim()) { toast('一行でいいので、成し遂げたいことを書こう'); return; }
          const wasEdit = th.editing;
          th.approved = true; th.editing = false; th.goalV = (th.goalV || 0) + 1;
          if (wasEdit) th.goalChanges.push({ at: Date.now(), reason: th.editReason || '', v: th.goalV });
          th.editReason = ''; th.ui.step = null; ctx.save();
          if (!wasEdit) { gotoStage(R, 1); clarity('GOAL LOCKED', 'ゴールが決まった'); } else { ctx.refresh(); toast('ゴールを更新した（理由を記録）'); }
          break;
        }
        case 'goal-edit': reasonSheet('ゴールを修正する理由は？', '「もっと良くできそう」だけなら、変えなくていい。', 'goal-edit-go'); break;
        case 'goal-edit-go': snap(th, 'ゴールの修正'); th.editing = true; th.editReason = b.dataset.r; closeSheet(); gotoStage(R, 0, 'review'); break;
        case 'goal-cancel': restore(R); break;
        case 'ai-goal': aiGoal(R); break;
        case 'st-goal': closeSheet(); setTimeout(() => sheet(`<h2>ゴール</h2>${th ? goalRO(th) : `<div class="gc"><span>DONE WHEN</span>${esc(R.doneWhen || '—')}</div>`}<button class="btn small" style="margin-top:12px" data-act="sheet-close">作業に戻る</button>`), 250); break;
        // 吐き出す
        case 'dump': {
          const el = $('cvDump'); const n = el && el.value.trim() ? addCaps(R, el.value) : 0;
          if (!n) { el && el.focus(); return; }
          if (window.FX) { FX.sound.park(); FX.haptic(6); }
          done(`${n}件追加した`); setTimeout(() => $('cvDump') && $('cvDump').focus(), 30); break;
        }
        case 'unfocus': th.focus = null; done(); break;
        case 'iss-focus': th.focus = id; gotoStage(R, 1); break;
        // まとめる
        case 'smap': th.ui.step = 'map'; done(); top(); break;
        case 'sort': th.ui.step = 'sort'; done(); break;
        case 'sort-skip': { const c = unsorted(R)[0]; if (c) { th.caps.splice(th.caps.indexOf(c), 1); th.caps.push(c); } done(); break; }
        case 'sort-to': {
          const c = th.caps.find((x) => x.id === id), v = b.dataset.v; if (!c) return;
          if (v === '+new') { const i = newIssue(th, c.raw.replace(/[。.]$/, '') + (/[?？]$/.test(c.raw) ? '' : '？')); c.iss = i.id; }
          else if (v === 'appendix' || v === 'stock') c.place = v; else c.iss = v;
          if (window.FX) FX.sound.tick();
          if (!unsorted(R).length) { th.ui.step = 'map'; done('仕分けた'); } else done(); break;
        }
        case 'iopen': th.ui.step = 'iss:' + id; done(); top(); break;
        case 'iss-add': { const i = newIssue(th, ''); th.ui.step = 'iss:' + i.id; ctx.save(); ctx.refresh(); setTimeout(() => { const el = document.querySelector(`[data-cvf="iss.${i.id}.q"]`); el && el.focus(); }, 40); break; }
        case 'iss-active': th.active = id; if (window.FX) FX.sound.tick(); done('この問いから取り組む'); break;
        case 'iss-park': if (!I) return; I.scope = I.scope === 'park' ? null : 'park'; if (I.scope === 'park' && th.active === id) th.active = null; if (window.FX && I.scope === 'park') FX.sound.park(); done(I.scope === 'park' ? '軽くなった。いつでも戻せる' : ''); break;
        case 'iss-del': {
          if (!I) return; if (locked(I)) { toast('判断を確定した問いは消せない。見直してから'); return; }
          snap(th, '問いの削除'); th.caps.forEach((c) => { if (c.iss === id) c.iss = null; }); th.issues = th.issues.filter((i) => i !== I); th.issues.forEach((i) => { i.deps = (i.deps || []).filter((d) => d !== id); });
          if (th.active === id) th.active = null; th.ui.step = 'map'; done('問いを消した。メモは未整理に戻した'); break;
        }
        case 'cap-out': { const c = th.caps.find((x) => x.id === id); if (c) c.iss = null; done(); break; }
        case 'dep': { if (!I) return; const d = b.dataset.d; I.deps = (I.deps || []).includes(d) ? I.deps.filter((x) => x !== d) : [...(I.deps || []), d]; done(); break; }
        // 決める
        case 'cnext': stepC(R, 1); break;
        case 'cprev': stepC(R, -1); break;
        case 'scope': {
          if (!I) return; I.scope = b.dataset.v; if (I.scope !== 'adopt' && th.active === id) th.active = null;
          if (window.FX) (I.scope === 'park' ? FX.sound.park() : FX.sound.tick());
          stepC(R, 1); break;
        }
        case 'res': if (!I) return; I.res = I.res === b.dataset.v ? null : b.dataset.v; done(); break;
        case 'dec-tent': case 'dec-lock': {
          if (!I) return; const d = I.dec ||= blankDec();
          if (!d.text.trim()) { toast('結論を一行で書こう'); const el = document.querySelector(`[data-cvf="dec.${id}.text"]`); el && el.focus(); return; }
          if (a === 'dec-tent' || d.unverified) {
            d.status = 'tent';
            const title = `根拠を確認する：${d.basis || I.q}`.slice(0, 80);
            if (d.unverified && !ms(R).some((k) => k.text === title)) ctx.addKid(R, { text: title, atype: 'VERIFY', iss: id, why: I.q, first: true });
            toast(d.unverified ? '暫定にして、確認ミッションを先頭に置いた' : '暫定で置いた'); stepC(R, 1); break;
          }
          snap(th, '判断の確定');
          Object.assign(d, { status: 'locked', v: (d.v || 0) + 1, at: Date.now() });
          if (th.active === id) th.active = null;
          openMs(R).forEach((k) => { if (k.iss === id && k.atype === 'DECIDE') ctx.completeKid(k, true); });
          clarity('DECISION', '決まった', '#7ea6ff'); stepC(R, 1); checkBreak(R); break;
        }
        case 'dec-reopen': reasonSheet('この判断を見直す理由は？', '新しいメモが増えただけなら、確定した判断は変えない。', 'dec-reopen-go', id); break;
        case 'dec-reopen-go': {
          if (!I) return; snap(th, '判断の見直し');
          I.dec.hist = [...(I.dec.hist || []), { at: Date.now(), reason: b.dataset.r, text: I.dec.text, v: I.dec.v }];
          I.dec.status = 'recheck'; closeSheet(); done('見直し中。関係する判断だけを考え直す'); break;
        }
        case 'story-tpl': {
          const base = ['現状と課題', '課題の発生要因', '判断の基準', '推奨する施策', '実行計画'];
          th.story.secs = base.map((h, n) => ({ id: uid(), h, msg: n === 0 ? th.before : n === base.length - 1 ? th.after : '', ev: '' }));
          th.story.status = 'draft'; done('一案を置いた。直して、並べ替えていい'); break;
        }
        case 'sec-add': th.story.secs.push({ id: uid(), h: '', msg: '', ev: '' }); done(); break;
        case 'sec-up': move(th.story.secs, id, -1); done(); break;
        case 'sec-dn': move(th.story.secs, id, 1); done(); break;
        case 'sec-del': th.story.secs = th.story.secs.filter((s) => s.id !== id); done(); break;
        case 'story-lock': {
          if (!th.story.secs.some((s) => s.h.trim())) return;
          snap(th, '構成の確定');
          th.story.secs = th.story.secs.filter((s) => s.h.trim()); th.story.status = 'locked'; th.story.v = (th.story.v || 0) + 1;
          openMs(R).forEach((k) => { if (k.atype === 'DECIDE' && /構成|ストーリー/.test(k.text)) ctx.completeKid(k, true); });
          if (window.FX) { FX.sound.phase(); FX.flash(0.25, '#3ee6b5'); FX.banner('<small>STORY LOCKED</small>筋が決まった', 'stage'); }
          stepC(R, 1); checkBreak(R); break;
        }
        case 'story-reopen': reasonSheet('構成を修正する理由は？', '「もっと良い案があるかも」だけなら、このまま作る。', 'story-reopen-go'); break;
        case 'story-reopen-go': snap(th, '構成の修正'); th.story.hist = [...(th.story.hist || []), { at: Date.now(), reason: b.dataset.r, v: th.story.v }]; th.story.status = 'draft'; th.broke = false; closeSheet(); gotoStage(R, 3, 'story'); break;
        case 'story-copy': {
          const txt = th.story.secs.map((x, n) => `${n + 1}. ${x.h}${x.msg ? '\n   ' + x.msg : ''}`).join('\n');
          Promise.resolve().then(() => navigator.clipboard.writeText(txt)).then(() => toast('コピーした'), () => toast('コピーできなかった'));
          break;
        }
        case 'plan-ok': {
          const keep = [...document.querySelectorAll('#planList input')].filter((c) => c.checked).map((c) => pendingPlan[+c.dataset.n]);
          keep.forEach((x) => ctx.addKid(R, x));
          th.stage = 4; th.ui.step = null; F(R).view = null; F(R).mid = null;
          ctx.save(); ctx.refresh(); top();
          if (keep.length) clarity('MISSION PLAN', `${keep.length}つのミッション`, '#3ee6b5');
          break;
        }
        // 詰まった・AI
        case 'st-synth': closeSheet(); if (isThink(R)) gotoStage(R, 2); else builder(R, 'doing'); break;
        case 'st-story': closeSheet(); if (!isThink(R)) { ctx.startThinking(R); break; } if (th.story.status === 'locked') toast('構成はもう確定している。新しい事実がなければ、そのまま作ろう'); else gotoStage(R, 3, 'story'); break;
        case 'db': defense(); break;
        case 'db-next': dbQueue = [...document.querySelectorAll('#dbList input')].filter((c) => c.checked).map((c) => c.value); if (!dbQueue.length) return; dbStep(); break;
        case 'db-next2': dbStep(); break;
        case 'db-v': { const v = ($('dbIn') || {}).value; if (!v || !v.trim()) return; const k = ctx.addKid(R, { text: v.trim().slice(0, 80), atype: 'VERIFY', first: true }); F(R).mid = k.id; F(R).view = null; ctx.save(); toast('確認ミッションを先頭に置いた'); dbStep(); break; }
        case 'db-a': { const v = ($('dbIn') || {}).value; if (!v || !v.trim()) return; memos(R).push({ id: uid(), raw: v.trim(), at: Date.now(), type: '質問', iss: null, place: 'appendix' }); ctx.save(); toast('Appendixに置いた'); dbStep(); break; }
        case 'consult': consult(); break;
        case 'consult-go': consultGo(R); break;
        case 'cs-next': {
          if (!pendingNext) return;
          const M = mode(R) === 'mission' ? pickMission(R) : null;
          if (M) M.next = pendingNext; else R.next = pendingNext;
          pendingNext = null; closeSheet(); done('次の一手にした'); break;
        }
        case 'ai-issues': aiIssues(R); break;
        case 'ai-story': aiStory(R); break;
        case 'ai-send': if (pendingAI) { const fn = pendingAI; pendingAI = null; fn(); } break;
        case 'prop-ok': applyProp(R); break;
        case 'promote-go': {
          const c = memos(R).find((x) => x.id === id); if (!c) return;
          ctx.addKid(R, { text: c.raw.slice(0, 80), why: '途中で必要と分かった' }); c.place = 'promoted'; c.iss = null;
          ctx.save(); closeSheet(); ctx.refresh(); toast('ミッションの最後に加えた'); break;
        }
      }
    });

    document.addEventListener('input', (e) => {
      const el = e.target.closest('[data-cvf]'); if (!el) return;
      if (bR && e.target.closest('#defineInner')) { setField(bR, el.dataset.cvf, el.value); ctx.saveLocal(); return; }
      const R = ctx.curTask(); if (!R) return;
      setField(R, el.dataset.cvf, el.value); saveSoon();
    });
    document.addEventListener('change', (e) => {
      const R = ctx.curTask(); if (!R) return;
      const th = R.think, el = e.target;
      if (el.matches('[data-cvsel="assign"]')) {
        const list = memos(R), c = list.find((x) => x.id === el.dataset.id), v = el.value; if (!c || !v) return;
        if (v === '+mission') {
          sheet(`<h2>ミッションにする？</h2><p class="sub"><b>これをしないと、今回の完成条件を満たせない？</b></p><div class="practice">${esc(c.raw)}</div>
            <div class="opt-list" style="margin-top:12px"><button class="opt" data-cv="promote-go" data-id="${c.id}"><span class="ic">＋</span><div>満たせない<small>ミッションの最後に加える</small></div></button>
            <button class="opt" data-cv="board"><span class="ic">📎</span><div>満たせる<small>メモのまま残す</small></div></button></div>`);
          return;
        }
        if (v === 'del') list.splice(list.indexOf(c), 1);
        else if (v === '+new' && isThink(R)) { const i = newIssue(th, c.raw.replace(/[。.]$/, '') + (/[?？]$/.test(c.raw) ? '' : '？')); c.iss = i.id; }
        else if (v === 'appendix' || v === 'stock') { c.place = v; c.iss = null; }
        else c.iss = v;
        ctx.save(); board(R); ctx.refresh(); return;
      }
      if (!isThink(R)) return;
      if (el.matches('[data-cvsel="merge"]')) {
        const from = iss(th, el.dataset.id), to = iss(th, el.value); if (!from || !to) return;
        if (locked(from)) { toast('判断を確定した問いは統合できない'); el.value = ''; return; }
        snap(th, '問いの統合');
        th.caps.forEach((c) => { if (c.iss === from.id) c.iss = to.id; });
        ['known', 'hypo', 'unknown'].forEach((k) => { if (from[k]) to[k] = [to[k], from[k]].filter(Boolean).join(' / '); });
        th.issues = th.issues.filter((i) => i !== from); th.issues.forEach((i) => { i.deps = (i.deps || []).filter((d) => d !== from.id); });
        if (th.active === from.id) th.active = to.id; th.ui.step = 'iss:' + to.id;
        ctx.save(); ctx.refresh(); toast('統合した'); return;
      }
      if (el.matches('[data-cvchk="unv"]')) { const i = iss(th, el.dataset.id); if (i) { i.dec ||= blankDec(); i.dec.unverified = el.checked; ctx.save(); } }
    });
    document.addEventListener('keydown', (e) => {
      if (e.target.id === 'cvDump' && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); const b = document.querySelector('[data-cv="dump"]'); b && b.click(); }
    });

    function tick(R) {
      const th = R && isThink(R) ? R.think : null; if (!th || th.stage !== 1 || th.divNudged || !th.divAt || !th.caps.length || mode(R) !== 'think') return;
      if (Date.now() - th.divAt > 5 * 60000) { th.divNudged = true; ctx.saveLocal(); const n = $('cvDivNudge'); if (n) n.classList.remove('hidden'); }
    }
    function chip(t) {
      if (!isThink(t)) return '思考';
      if (ms(t).length && t.think.stage === 4) return canMake(t) ? '作る' : '実行';
      return t.think.stage === 4 ? '実行' : `思考 ${t.think.stage + 1}/5`;
    }
    // 開始画面の「続きから」
    function entryHTML(R) {
      const m = mode(R), th = isThink(R) ? R.think : null;
      let k = '', v = '', s = '';
      if (m === 'mission' || m === 'clear') { const M = pickMission(R); if (M) { k = `続きから　MISSION ${ms(R).indexOf(M) + 1}/${ms(R).length}`; v = M.text; s = M.next ? 'NEXT　' + M.next : M.done ? 'DONE WHEN　' + M.done : ''; } }
      else if (m === 'finish') { k = 'ALL MISSIONS'; v = '本体の完成判定へ'; }
      else if (m === 'blocked') { k = 'WAITING'; v = '前提のミッション待ち'; }
      else if (m === 'think') { k = `続きから　STAGE ${th.stage + 1}/5`; v = STAGES[th.stage][1]; s = goalText(th) ? 'GOAL　' + goalText(th) : ''; }
      else if (th && goalText(th)) { k = 'NOW'; v = goalText(th); s = R.next ? 'NEXT　' + R.next : ''; }
      return k ? `<div class="resume"><span class="k">${k}</span><b>${esc(v)}</b>${s ? `<small>${esc(s)}</small>` : ''}</div>` : '';
    }
    function leave(R) { const d = $('doing'); if (R && d) F(R).scroll = d.scrollTop; }
    function enter(R) { const d = $('doing'); if (R && d) requestAnimationFrame(() => { d.scrollTop = F(R).scroll || 0; }); }

    return { migrate, init, render, tick, chip, nextMove, finish, stuck, board, builder, entryHTML, leave, enter, isThink, mode, focus: F };
  };
})();
