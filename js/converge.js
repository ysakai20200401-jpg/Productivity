// CONVERGE ENGINE — 思考タスクのワークスペース（v0.3 仕様）
// 発散・整理・判断・実行を一つの THINKING BOARD に貯める。ステージはナビゲーションで、順番は強制しない。
// AI（claude.ai の sample）が使えるときだけ「AIで整理」が出る。使えなくても全部手で進められる。
(function () {
  window.ConvergeEngine = function (ctx) {
    const { esc, uid, sheet, closeSheet, toast } = ctx;
    const $ = (id) => document.getElementById(id);
    const STAGES = [['DEFINE', 'ゴールを決める'], ['DIVERGE', '思考を吐き出す'], ['SYNTHESIZE', 'まとめる'], ['CONVERGE', '方針を決める'], ['EXECUTE', '手を動かす']];
    const TYPES = ['VERIFY', 'DECIDE', 'MAKE', 'REVIEW', 'DELIVER'];
    const TYPE_JP = { VERIFY: '確かめる', DECIDE: '決める', MAKE: '作る', REVIEW: '確認する', DELIVER: '届ける' };
    const SCOPE = { adopt: '採用', supp: '補足に回す', park: '今は考えない' };
    const RES = { s: '概要', b: '根拠', d: '詳細検証' };
    const REASONS = ['新しい重要な事実が出た', '前提が変わった', '論理の欠陥に気づいた'];
    let AI = null;
    if (window.claude && typeof window.claude.use === 'function') {
      window.claude.use('sample').then((s) => { AI = s || null; if (AI) ctx.refresh(); }).catch(() => {});
    }

    // ================= データ =================
    const blankDec = () => ({ text: '', reason: '', basis: '', reopen: '', unverified: false, status: 'open', v: 0, at: 0, hist: [] });
    function blank() {
      return { v: 3, stage: 0, raw: '', output: '', outcome: '', before: '', after: '', done: [], oos: '', approved: false, editing: false, cardsOpen: false,
        goalV: 0, goalChanges: [], appetite: '決めない', caps: [], issues: [], active: null, focus: null, summary: '', policy: '',
        story: { status: 'none', secs: [], v: 0, hist: [] }, actions: [], link: '', undo: null, ui: { scroll: 0, open: null }, divAt: 0, divNudged: false, broke: false };
    }
    // 旧版（5ステージのウィザード）のデータを移す
    function migrate(t) {
      const o = t.think; if (!o || o.v === 3) return false;
      const th = blank();
      th.outcome = o.goal || ''; th.before = o.before || ''; th.after = o.after || '';
      th.done = (o.conds || []).filter(Boolean); th.oos = o.nogo || ''; th.appetite = o.appetite || '決めない';
      th.approved = !!o.goal; th.goalV = th.approved ? 1 : 0; th.goalChanges = o.goalChanges || []; th.link = o.link || '';
      th.caps = (o.parks || []).map((p) => ({ id: p.id || uid(), raw: p.text, at: p.at || Date.now(), type: null, iss: null, place: p.cls === 'appendix' || p.cls === 'stock' ? p.cls : null }));
      if (o.story && o.story.steps) th.story = { status: o.story.locked ? 'locked' : 'draft', v: 1, hist: [], secs: o.story.steps.map((s) => ({ id: uid(), h: s.label + (s.text ? '：' + s.text : ''), msg: '', ev: '' })) };
      th.stage = th.approved ? [0, 1, 3, 4, 4][o.stage || 0] : 0;
      t.think = th; return true;
    }
    function init(t) { t.type = 'thinking'; if (!t.think) { t.think = blank(); t.think.raw = ''; } else migrate(t); return t.think; }

    const iss = (th, id) => th.issues.find((i) => i.id === id);
    const capsOf = (th, id) => th.caps.filter((c) => c.iss === id);
    const unsorted = (th) => th.caps.filter((c) => !c.iss && !c.place);
    const placeOf = (i) => i.place || { adopt: 'main', supp: 'appendix', park: 'stock' }[i.scope] || null;
    const locked = (i) => i.dec && i.dec.status === 'locked';
    function ordered(th) { // 先に答える問いが前に来るように
      const out = [], seen = new Set(), list = th.issues;
      const visit = (i, depth) => { if (seen.has(i.id) || depth > 20) return; (i.deps || []).forEach((d) => { const x = iss(th, d); if (x) visit(x, depth + 1); }); seen.add(i.id); out.push(i); };
      list.forEach((i) => visit(i, 0)); return out;
    }
    function current(th) {
      const ok = (i) => i && i.scope !== 'park' && i.scope !== 'supp' && !locked(i);
      if (th.active && ok(iss(th, th.active))) return iss(th, th.active);
      const c = ordered(th).filter(ok);
      return c.find((i) => (i.deps || []).every((d) => !iss(th, d) || locked(iss(th, d)))) || c[0] || null;
    }
    const nextAction = (th) => th.actions.find((a) => !a.done) || null;
    function nextMove(t) {
      const th = t.think; if (!th || th.v !== 3) return t.next || '';
      const a = nextAction(th); if (a) return `${TYPE_JP[a.type]}：${a.title}`;
      const c = current(th); if (c && c.next) return c.next;
      return t.next || '';
    }
    const goalText = (th) => th.outcome || th.output || th.raw || '';
    const thinkingLeft = (th) => th.actions.some((a) => !a.done && (a.type === 'VERIFY' || a.type === 'DECIDE'));
    const canMake = (th) => th.story.status === 'locked' && !thinkingLeft(th);

    // 直前状態の復元（確定データを変える前に必ず取る）
    function snap(th, label) { const c = { ...th }; delete c.undo; th.undo = { label, at: Date.now(), data: JSON.stringify(c) }; }
    function restore(t) {
      const th = t.think; if (!th.undo) return;
      const old = JSON.parse(th.undo.data), ids = new Set(old.caps.map((c) => c.id));
      const newer = th.caps.filter((c) => !ids.has(c.id)).map((c) => ({ ...c, iss: c.iss && old.issues.some((i) => i.id === c.iss) ? c.iss : null }));
      const label = th.undo.label;
      t.think = { ...old, caps: [...old.caps, ...newer], undo: null };
      ctx.save(); ctx.refresh(); toast(`「${label}」の前に戻した`);
    }

    let saveT = 0;
    const saveSoon = () => { ctx.saveLocal(); clearTimeout(saveT); saveT = setTimeout(ctx.save, 700); };

    // ================= 演出（CLARITY） =================
    function clarity(en, jp, color) {
      const F = window.FX; if (!F) return;
      F.sound.stage(); F.haptic(15);
      F.banner(`<small>${en}</small>${jp}`, 'stage');
      setTimeout(() => F.softGlow(innerWidth / 2, innerHeight / 3), 400);
      if (color) setTimeout(() => F.ring(innerWidth / 2, innerHeight / 3, { c: color, max: 200 }), 500);
    }

    // ================= 描画 =================
    const tx = (path, v, ph, rows) => rows
      ? `<textarea data-cvf="${path}" rows="${rows}" placeholder="${esc(ph || '')}">${esc(v)}</textarea>`
      : `<input data-cvf="${path}" value="${esc(v)}" placeholder="${esc(ph || '')}">`;
    const fld = (label, inner, extra = '') => `<div class="field ${extra}"><label>${label}</label>${inner}</div>`;
    const head = (i, q, sub) => `<h3>STAGE ${i + 1} · ${STAGES[i][0]}</h3><div class="q">${q}</div>${sub ? `<div class="sub-q">${sub}</div>` : ''}`;
    const aiBtn = (act, label) => (AI ? `<button class="btn small" data-cv="${act}">${label}<span class="ai-tag">AI</span></button>` : '');

    function commandHTML(t, compact) {
      const th = t.think, c = current(th), nm = nextMove(t), a = nextAction(th);
      return `<div class="cmd ${compact ? 'compact' : ''}">
        <button class="cmd-row cmd-goal" data-cv="goal"><span class="k">GOAL</span><span class="v">${esc(goalText(th)) || '<i>まだ決めていない</i>'}</span>${compact ? '' : '<span class="go">▸</span>'}</button>
        <div class="cmd-row"><span class="k">CURRENT ISSUE</span><span class="v">${c ? esc(c.q) : th.issues.length && th.issues.every((i) => locked(i) || i.scope === 'park' || i.scope === 'supp') ? '<i>答えるべき問いは判断済み</i>' : '<i>まだ問いがない</i>'}</span></div>
        <div class="cmd-row cmd-next"><span class="k">NEXT MOVE</span>${nm ? `<span class="v">${esc(nm)}</span>` : compact ? '<span class="v"><i>まだない</i></span>' : `<input data-cvf="next" value="" placeholder="次の一手を書く（例：GA4の数値を見る）" maxlength="80">`}
          ${!compact && nm ? `<button class="btn small" data-cv="did">${a ? '完了！' : 'この行動ができた'}</button>` : ''}</div>
      </div>`;
    }

    function stageBar(th) {
      const met = [th.approved, th.caps.length > 0, th.issues.length > 0, th.issues.some(locked) || th.story.status === 'locked', false];
      return `<div class="cv-stages">${STAGES.map(([en, jp], i) => `<button data-cv="stage" data-s="${i}" class="${i === th.stage ? 'cur' : ''} ${met[i] ? 'done' : ''}"><b>${i + 1}</b>${jp}</button>`).join('')}</div>`;
    }

    function mainHTML(t) {
      const th = t.think;
      return `${commandHTML(t)}${stageBar(th)}${[pDefine, pDiverge, pSynth, pConverge, pExecute][th.stage](t, th)}
        ${th.undo ? `<div class="undo-line">直前の変更：${esc(th.undo.label)} <button class="linkbtn" data-cv="undo">元に戻す</button></div>` : ''}`;
    }
    function dockHTML(t) {
      const th = t.think, n = unsorted(th).length;
      return `<form class="park-input" id="capForm"><input id="capInput" placeholder="＋ 浮かんだことを記録（整理はあとで）" maxlength="200" enterkeyhint="done"><button type="submit">記録</button></form>
        <div class="acts three"><button class="btn ghost" data-cv="board">ボード${n ? ` <b class="badge">${n}</b>` : ''}</button><button class="btn ghost" data-act="stuck">詰まった</button><button class="btn" data-act="finish">完成した</button></div>`;
    }

    // ---------- STAGE 1 DEFINE ----------
    function goalRO(th) {
      return `<div class="gcards ro">
        ${th.output ? `<div class="gc"><span>OUTPUT</span>${esc(th.output)}</div>` : ''}
        ${th.outcome ? `<div class="gc"><span>OUTCOME</span>${esc(th.outcome)}</div>` : ''}
        ${th.before || th.after ? `<div class="gc"><span>BEFORE → AFTER</span>${esc(th.before || '—')} → ${esc(th.after || '—')}</div>` : ''}
        ${th.done.length ? `<div class="gc"><span>DONE</span><ul>${th.done.map((d) => `<li>${esc(d)}</li>`).join('')}</ul></div>` : ''}
        ${th.oos ? `<div class="gc"><span>OUT OF SCOPE</span>${esc(th.oos)}</div>` : ''}
        ${!th.output && !th.outcome && th.raw ? `<div class="gc"><span>GOAL</span>${esc(th.raw)}</div>` : ''}
      </div>`;
    }
    function goalCards(th) {
      return `<div class="gcards">
        ${fld('OUTPUT｜何を作る・出す？', tx('output', th.output, '例：サイト改善の提案書'))}
        ${fld('OUTCOME｜それで何が変わってほしい？', tx('outcome', th.outcome, '例：先方が施策の優先順位を理解し、次の行動を判断できる'))}
        <div class="two">${fld('BEFORE｜相手（自分）の今', tx('before', th.before, '例：どこから改善すべきか分からない'))}${fld('AFTER｜終わった後', tx('after', th.after, '例：優先順位と根拠を理解できる'))}</div>
        <div class="field"><label>DONE｜完成条件（自分で満たせるもの）</label><div class="multi">
          ${th.done.map((d, i) => `<div class="row-x"><input data-cvf="done.${i}" value="${esc(d)}" placeholder="例：優先順位と根拠を明示している"><button class="x" data-cv="done-del" data-i="${i}" aria-label="消す">×</button></div>`).join('')}
          <button class="linkbtn" style="align-self:flex-start" data-cv="done-add">＋ 条件を追加</button></div></div>
        ${fld('OUT OF SCOPE｜今回やらないこと', tx('oos', th.oos, '例：全施策の詳細設計、あらゆる反論への回答', 2))}
        <p class="note">相手の合意そのものは相手次第。完成条件は「自分が出せる成果物・判断材料・提出」で書く。どの欄も空でいい。</p>
        <div class="act"><button class="btn" data-cv="goal-ok">このゴールで進める</button>${th.editing ? '<button class="btn quiet small" data-cv="goal-cancel">修正をやめる</button>' : ''}</div>
      </div>`;
    }
    function pDefine(t, th) {
      if (th.approved && !th.editing) {
        return `<div class="panel">${head(0, 'ゴール')}${goalRO(th)}
          <div class="act"><button class="btn small" data-cv="stage" data-s="1">次へ：思考を吐き出す</button><button class="btn quiet small" data-cv="goal-edit">ゴールを修正する（理由を残す）</button></div></div>`;
      }
      const showCards = th.cardsOpen || th.output || th.outcome || th.done.length || th.editing;
      return `<div class="panel">${head(0, '今回、何を成し遂げたい？', 'まだ曖昧でもいい。思っていることを書いてみよう。')}
        <div class="field">${tx('raw', th.raw, '例：サイト改善の提案書を作りたい。どこから改善すべきか整理して、先方と次の施策について合意したい', 3)}</div>
        ${th.ask ? `<div class="ai-ask">追加で聞きたいこと：${esc(th.ask)}</div>` : ''}
        ${showCards ? goalCards(th) : `<div class="act" style="margin-top:0">${aiBtn('ai-goal', 'ゴールを整理する')}<button class="btn small ${AI ? 'quiet' : ''}" data-cv="goal-manual">項目に分けて書く</button></div>`}
        ${showCards && AI ? `<div class="act">${aiBtn('ai-goal', 'もう一度AIで整理する')}</div>` : ''}
      </div>`;
    }

    // ---------- STAGE 2 DIVERGE ----------
    function capRow(th, c) {
      const i = c.iss && iss(th, c.iss);
      return `<div class="cap"><span class="t">${esc(c.raw)}</span>${c.type ? `<span class="ty">${esc(c.type)}</span>` : ''}${i ? `<span class="in">→ ${esc(i.q)}</span>` : c.place ? `<span class="in">→ ${c.place === 'appendix' ? '補足' : 'ストック'}</span>` : ''}<button class="linkbtn" data-cv="cap-edit" data-id="${c.id}">編集</button></div>`;
    }
    function pDiverge(t, th) {
      const f = th.focus && iss(th, th.focus);
      const caps = (f ? capsOf(th, f.id) : th.caps).slice().reverse();
      return `<div class="panel">${head(1, f ? 'この問いに答えるための情報だけ集める' : '今、頭の中にあることを出そう。', f ? '' : '順番も、正しさも、重要度も考えなくていい。足りないものは、後で追加すればいい。')}
        ${f ? `<div class="focus">FOCUSED｜${esc(f.q)}${f.exit ? `<small>終了条件：${esc(f.exit)}</small>` : ''}<button class="linkbtn" data-cv="unfocus">全体の発散に戻る</button></div>` : ''}
        <div class="field" style="margin-bottom:8px"><textarea id="cvDump" rows="3" placeholder="1行に1つ。メモや資料のテキストをまとめて貼ってもいい（⌘+Enterで追加）"></textarea></div>
        <div class="act" style="margin-top:0"><button class="btn small" data-cv="dump">追加する</button><span class="cnt">${caps.length}件</span></div>
        <div class="caps">${caps.slice(0, 40).map((c) => capRow(th, c)).join('')}${caps.length > 40 ? `<div class="note">ほか${caps.length - 40}件はボードで見られる</div>` : ''}</div>
        <div id="cvDivNudge" class="nudge-in ${th.divNudged ? '' : 'hidden'}">5分たった。ここまでを一度まとめる？ 後からいつでも追加できる。</div>
        <div class="act"><button class="btn" data-cv="stage" data-s="2" ${th.caps.length ? '' : 'disabled'}>ここまでの思考をまとめる</button></div>
        <p class="note">件数のノルマはない。次に判断する問いが見えそうなら、もう整理していい。</p></div>`;
    }

    // ---------- STAGE 3 SYNTHESIZE（ISSUE MAP） ----------
    function assignSel(th, c) {
      return `<select data-cvsel="assign" data-id="${c.id}"><option value="">論点へ…</option>${th.issues.map((i) => `<option value="${i.id}">${esc(i.q.slice(0, 30))}</option>`).join('')}<option value="+new">＋ 新しい問いにする</option><option value="appendix">補足に置く</option><option value="stock">ストックに置く</option></select>`;
    }
    function issueCard(t, th, i, n, cur) {
      const open = th.ui.open === i.id, cs = capsOf(th, i.id), deps = (i.deps || []).map((d) => iss(th, d)).filter(Boolean);
      const dec = i.dec || blankDec();
      return `<div class="iss ${cur ? 'cur' : ''} ${i.scope === 'park' ? 'parked' : ''}" id="iss-${i.id}">
        <div class="iss-h"><span class="tag">${cur ? 'CURRENT ISSUE' : 'ISSUE ' + n}</span>${i.scope ? `<span class="sc sc-${i.scope}">${SCOPE[i.scope]}</span>` : ''}${dec.status === 'locked' ? '<span class="sc sc-lock">判断確定</span>' : dec.status === 'tent' ? '<span class="sc">暫定</span>' : ''}<button class="linkbtn" data-cv="iss-open" data-id="${i.id}">${open ? '閉じる' : '開く・直す'}</button></div>
        <div class="iss-q">${esc(i.q)}</div>
        ${!open ? `<div class="iss-meta">${i.known ? `<div><b>既知</b>${esc(i.known)}</div>` : ''}${i.hypo ? `<div><b>仮説</b>${esc(i.hypo)}</div>` : ''}${i.unknown ? `<div><b>未確認</b>${esc(i.unknown)}</div>` : ''}${i.next ? `<div class="nx"><b>NEXT</b>${esc(i.next)}</div>` : ''}${deps.length ? `<div><b>先に</b>${deps.map((d) => esc(d.q)).join(' / ')}</div>` : ''}<div class="mm">元のメモ ${cs.length}件</div></div>`
        : `<div class="iss-edit">
          ${fld('問い', tx(`iss.${i.id}.q`, i.q, '例：問い合わせ減少の主な要因は？'))}
          ${fld('分かっていること（原文・根拠）', tx(`iss.${i.id}.known`, i.known, '例：問い合わせが減ったという報告'))}
          ${fld('仮説', tx(`iss.${i.id}.hypo`, i.hypo, '例：CTAが分かりにくい'))}
          ${fld('未確認', tx(`iss.${i.id}.unknown`, i.unknown, '例：流入減かCVR低下か'))}
          ${fld('次の具体的な確認', tx(`iss.${i.id}.next`, i.next, '例：GA4の流入数・CVRを確認する'))}
          ${th.issues.length > 1 ? `<div class="field"><label>先に答える問い</label><div class="chips">${th.issues.filter((x) => x.id !== i.id).map((x) => `<button class="chip ${(i.deps || []).includes(x.id) ? 'on' : ''}" data-cv="dep" data-id="${i.id}" data-d="${x.id}">${esc(x.q.slice(0, 24))}</button>`).join('')}</div></div>` : ''}
          <div class="field"><label>元のメモ（${cs.length}）</label>${cs.length ? cs.map((c) => `<div class="cap"><span class="t">${esc(c.raw)}</span>${c.type ? `<span class="ty">${esc(c.type)}</span>` : ''}<button class="linkbtn" data-cv="cap-out" data-id="${c.id}">外す</button></div>`).join('') : '<div class="note" style="margin:0">まだない。未整理のメモから入れる。</div>'}</div>
          <div class="act">${th.issues.length > 1 ? `<select data-cvsel="merge" data-id="${i.id}"><option value="">別の問いに統合…</option>${th.issues.filter((x) => x.id !== i.id).map((x) => `<option value="${x.id}">${esc(x.q.slice(0, 30))}</option>`).join('')}</select>` : ''}<button class="btn quiet small" data-cv="iss-del" data-id="${i.id}">この問いを消す</button></div>
        </div>`}
        <div class="act">${cur || locked(i) ? '' : `<button class="btn small" data-cv="iss-active" data-id="${i.id}">この問いから取り組む</button>`}${cur && t.think.stage !== 1 ? `<button class="btn small quiet" data-cv="iss-focus" data-id="${i.id}">この問いだけ集める</button>` : ''}<button class="btn quiet small" data-cv="iss-park" data-id="${i.id}">${i.scope === 'park' ? '扱う論点に戻す' : '今は扱わない'}</button></div>
      </div>`;
    }
    function pSynth(t, th) {
      const us = unsorted(th), c = current(th), list = ordered(th);
      return `<div class="panel">${head(2, '何について考えている？', 'ゴールに届くために、答えるべき問いにまとめる。元のメモは消えない。')}
        <div class="act" style="margin-top:0">${aiBtn('ai-issues', 'メモを整理する')}<button class="btn small ${AI ? 'quiet' : ''}" data-cv="iss-add">問いを追加する</button></div>
        ${fld('SUMMARY｜全体として、何を考えている？', tx('summary', th.summary, '例：まず問い合わせ減少の原因を特定し、その結果で施策の優先順位を決める', 2), 'mt')}
        ${us.length ? `<div class="unsorted"><div class="lbl">未整理のメモ ${us.length}件</div>${us.map((x) => `<div class="cap"><span class="t">${esc(x.raw)}</span>${assignSel(th, x)}</div>`).join('')}</div>` : ''}
        <div class="lbl" style="margin-top:16px">ISSUE MAP｜答えるべき問い</div>
        ${list.length ? list.map((i, n) => issueCard(t, th, i, n + 1, c && c.id === i.id)).join('') : `<div class="note">まだ問いがない。${AI ? '「メモを整理する」でAIに案を作らせるか、' : ''}「問いを追加する」で自分で作る。</div>`}
        <div class="act"><button class="btn" data-cv="stage" data-s="3" ${list.length ? '' : 'disabled'}>方針を決める →</button><button class="btn quiet small" data-cv="stage" data-s="1">メモを足す</button></div>
      </div>`;
    }

    // ---------- STAGE 4 CONVERGE ----------
    function decCard(i) {
      const d = i.dec || blankDec();
      if (d.status === 'locked') {
        return `<div class="dec locked"><div class="dh">DECISION｜確定 v${d.v}</div><div class="dq">${esc(i.q)}</div><div class="dt">${esc(d.text)}</div>
          ${d.reason ? `<div><b>理由</b>${esc(d.reason)}</div>` : ''}${d.basis ? `<div><b>根拠・前提</b>${esc(d.basis)}</div>` : ''}${d.reopen ? `<div><b>見直す条件</b>${esc(d.reopen)}</div>` : ''}
          <button class="linkbtn" data-cv="dec-reopen" data-id="${i.id}">見直す（理由を残す）</button></div>`;
      }
      return `<div class="dec"><div class="dh">DECISION｜${d.status === 'tent' ? '暫定・要検証' : d.status === 'recheck' ? '再確認中' : '未決'}</div>
        ${fld('結論', tx(`dec.${i.id}.text`, d.text, '例：CVR改善を優先する'))}
        ${fld('理由', tx(`dec.${i.id}.reason`, d.reason, '例：流入は前年並みでCVRだけ下がっている'))}
        ${fld('根拠・前提', tx(`dec.${i.id}.basis`, d.basis, '例：GA4の流入・CVR（未確認なら下にチェック）'))}
        ${fld('見直す条件', tx(`dec.${i.id}.reopen`, d.reopen, '例：流入減少が主因と分かったら'))}
        <label class="check sm"><input type="checkbox" data-cvchk="unv" data-id="${i.id}" ${d.unverified ? 'checked' : ''}><span>根拠はまだ確認できていない（暫定にして確認タスクを置く）</span></label>
        <div class="act"><button class="btn small" data-cv="dec-lock" data-id="${i.id}">この判断で進める</button><button class="btn quiet small" data-cv="dec-tent" data-id="${i.id}">暫定で置く</button></div></div>`;
    }
    function scopeCard(th, i) {
      const sc = i.scope;
      return `<div class="cv-iss"><div class="iss-q">${esc(i.q)}</div>
        <div class="seg sm">${Object.entries(SCOPE).map(([k, v]) => `<button class="${sc === k ? 'on' : ''}" data-cv="scope" data-id="${i.id}" data-v="${k}">${v}</button>`).join('')}</div>
        ${sc === 'adopt' ? `<div class="res"><span class="lbl">RESOLUTION｜どこまで確かめる？</span><div class="chips">${Object.entries(RES).map(([k, v]) => `<button class="chip ${i.res === k ? 'on' : ''}" data-cv="res" data-id="${i.id}" data-v="${k}">${v}</button>`).join('')}</div>
          ${fld('終了条件', tx(`iss.${i.id}.exit`, i.exit || '', '例：流入とCVRのどちらを優先改善すべきか、妥当な根拠をもって判断できる'), 'mt')}</div>${decCard(i)}` : ''}
        ${sc === 'supp' || sc === 'park' ? `<div class="note" style="margin-top:6px">${sc === 'supp' ? '結論は変えないが、聞かれたら出せるようにする。' : '今回の結論を変えないので、考えない。'}重大なリスクや前提なら採用に戻す。</div>` : ''}
      </div>`;
    }
    function storyBlock(th) {
      const st = th.story, lk = st.status === 'locked';
      const items = (pl) => [...th.issues.filter((i) => placeOf(i) === pl).map((i) => ({ k: 'i', id: i.id, text: i.q })), ...th.caps.filter((c) => c.place === pl).map((c) => ({ k: 'c', id: c.id, text: c.raw }))];
      const list = (pl, label, sub) => { const it = items(pl); return `<div class="apx"><div class="lbl">${label}<small>${sub}</small></div>${it.length ? it.map((x) => `<div class="cap"><span class="t">${esc(x.text)}</span><span class="pl">${['main', 'appendix', 'stock'].filter((p) => p !== pl).map((p) => `<button class="chip" data-cv="place" data-k="${x.k}" data-id="${x.id}" data-v="${p}">${{ main: '本編', appendix: '補足', stock: 'ストック' }[p]}</button>`).join('')}</span></div>`).join('') : '<div class="note" style="margin:0">なし</div>'}</div>`; };
      return `<div class="story ${lk ? 'locked' : ''}"><div class="lbl">STORY ENGINE｜伝える構成 <span class="sc ${lk ? 'sc-lock' : ''}">${lk ? '確定 v' + st.v : st.secs.length ? '暫定' : '未作成'}</span></div>
        ${th.before || th.after ? `<div class="ba">${esc(th.before || '—')} <b>→</b> ${esc(th.after || '—')}</div>` : ''}
        ${st.secs.length ? `<div class="secs">${st.secs.map((s, n) => lk
          ? `<div class="sec ro"><span class="n">${n + 1}</span><div><div class="h">${esc(s.h)}</div>${s.msg ? `<div class="m">${esc(s.msg)}</div>` : ''}${s.ev ? `<div class="e">根拠：${esc(s.ev)}</div>` : ''}</div></div>`
          : `<div class="sec"><span class="n">${n + 1}</span><div class="f">${tx(`sec.${s.id}.h`, s.h, '見出し')}${tx(`sec.${s.id}.msg`, s.msg, 'この章で相手に理解・判断してもらうこと')}${tx(`sec.${s.id}.ev`, s.ev, '根拠（任意）')}</div><div class="mv"><button data-cv="sec-up" data-id="${s.id}" aria-label="上へ">↑</button><button data-cv="sec-dn" data-id="${s.id}" aria-label="下へ">↓</button><button data-cv="sec-del" data-id="${s.id}" aria-label="消す">×</button></div></div>`).join('')}</div>` : '<div class="note">まだ構成がない。相手の BEFORE → AFTER から逆算した一案を置いて、直していく。</div>'}
        ${lk ? '' : `<div class="act">${st.secs.length ? '<button class="btn quiet small" data-cv="sec-add">＋ 章を追加</button>' : '<button class="btn small quiet" data-cv="story-tpl">推奨構成を置く</button>'}${aiBtn('ai-story', '相手から逆算した構成案')}</div>`}
        ${list('appendix', 'APPENDIX', '聞かれたら出す。清書は不要')}${list('stock', 'STOCK', '調査ログ・派生アイデア・将来の検討')}
        <div class="act">${lk ? '<button class="btn quiet small" data-cv="story-copy">構成・見出しをコピー</button><button class="linkbtn" data-cv="story-reopen">構成を修正する（理由を残す）</button>' : `<button class="btn" data-cv="story-lock" ${st.secs.length ? '' : 'disabled'}>ストーリーを確定して制作へ</button><button class="btn quiet small" data-cv="story-copy" ${st.secs.length ? '' : 'disabled'}>構成をコピー</button>`}</div>
        <p class="note">暫定の構成は作りながら直していい。確定後は、重大な新事実・前提の変化・論理の欠陥があるときだけ見直す。</p></div>`;
    }
    function pConverge(t, th) {
      const list = ordered(th), adopted = list.filter((i) => i.scope === 'adopt');
      const checks = adopted.filter((i) => !locked(i) && (i.unknown || i.next)).map((i) => i.next || i.unknown);
      const notDo = [th.oos, ...list.filter((i) => i.scope === 'park').map((i) => i.q)].filter(Boolean);
      return `<div class="panel">${head(3, '今回、考えるべきことを決めよう。', 'この論点が、今回の結論を変えるか？ すべての疑問を解明することは目的にしない。')}
        ${list.length ? `<div class="lbl">SCOPE｜採用範囲${AI ? '' : ''}</div>${list.map((i) => scopeCard(th, i)).join('')}` : `<div class="note">まだ問いがない。<button class="linkbtn" data-cv="stage" data-s="2">まとめる画面で問いを作る</button></div>`}
        <div class="out">
          ${fld('暫定方針', tx('policy', th.policy, '例：流入数とCVRを分けて課題を特定し、効果と工数から施策の優先順位を決める', 2))}
          ${checks.length ? `<div class="kv"><b>必要な確認</b>${checks.map(esc).join(' / ')}</div>` : ''}
          ${notDo.length ? `<div class="kv"><b>今回やらないこと</b>${notDo.map(esc).join(' / ')}</div>` : ''}
        </div>
        ${storyBlock(th)}
        <div class="act"><button class="btn" data-cv="plan">${th.actions.length ? '実行計画を見直す' : '実行計画を作る'} →</button></div>
      </div>`;
    }

    // ---------- STAGE 5 EXECUTE ----------
    function pExecute(t, th) {
      const a = nextAction(th), make = canMake(th);
      const rows = th.actions.map((x, n) => `<div class="arow ${x.done ? 'done' : ''} ${a && a.id === x.id ? 'now' : ''}">
        <button class="ck" data-cv="act-done" data-id="${x.id}" aria-label="${x.done ? '完了を取り消す' : '完了'}">${x.done ? '✓' : ''}</button>
        <span class="ty ty-${x.type}">${x.type}</span><span class="t">${esc(x.title)}</span>
        <span class="mv"><button data-cv="act-up" data-id="${x.id}" aria-label="上へ">↑</button><button data-cv="act-dn" data-id="${x.id}" aria-label="下へ">↓</button><button data-cv="act-del" data-id="${x.id}" aria-label="消す">×</button></span></div>`).join('');
      return `<div class="panel">${head(4, make ? '考えた。あとは作る。' : '次の一手を進めよう。', make ? '構成は確定した。新しい論点は下の欄に記録して、作ることに集中する。' : '大きなタスクではなく、今この瞬間にやることを一つ。')}
        ${a ? `<div class="nowdo"><span class="ty ty-${a.type}">${a.type}</span><div class="t">${esc(a.title)}</div><button class="btn" data-cv="act-done" data-id="${a.id}">完了！</button></div>` : th.actions.length ? '<div class="nowdo"><div class="t">計画はすべて完了。完成判定へ。</div><button class="btn" data-act="finish">完成判定をする</button></div>' : `<div class="note">まだ計画がない。<button class="linkbtn" data-cv="plan">決めたことから実行計画を作る</button></div>`}
        ${rows ? `<div class="lbl" style="margin-top:16px">EXECUTION PLAN <small>${th.actions.filter((x) => x.done).length}/${th.actions.length}</small></div><div class="plan">${rows}</div>` : ''}
        <form class="aadd" id="actForm"><select id="actType">${TYPES.map((x) => `<option value="${x}">${x}</option>`).join('')}</select><input id="actTitle" placeholder="行動を追加" maxlength="80"><button class="btn quiet small" type="submit">追加</button></form>
        ${th.story.status === 'locked' && th.story.secs.length ? `<div class="lbl" style="margin-top:16px">DRAFT｜確定した構成</div><div class="secs">${th.story.secs.map((s, n) => `<div class="sec ro"><span class="n">${n + 1}</span><div><div class="h">${esc(s.h)}</div>${s.msg ? `<div class="m">${esc(s.msg)}</div>` : ''}</div></div>`).join('')}</div>` : ''}
        <div class="field" style="margin-top:16px"><label>成果物のリンク（Google Docs / Figma など）</label>
          <div style="display:flex;gap:6px"><input data-cvf="link" value="${esc(th.link)}" placeholder="https://"><a class="btn quiet small" id="cvLinkOpen" target="_blank" rel="noopener" href="${/^https:\/\//.test(th.link || '') ? esc(th.link) : '#'}" style="text-decoration:none">開く</a></div></div>
        <div class="act"><button class="btn quiet small" data-cv="copy-all">構成・見出し・補足を一括コピー</button><button class="btn small" data-act="finish">FINISH CHECK</button></div>
      </div>`;
    }

    // ================= 操作 =================
    function setField(t, path, v) {
      const th = t.think, p = path.split('.');
      if (p[0] === 'next') { t.next = v; return; }
      if (p[0] === 'done') { th.done[+p[1]] = v; return; }
      if (p[0] === 'iss') { const i = iss(th, p[1]); if (i) i[p[2]] = v; return; }
      if (p[0] === 'dec') { const i = iss(th, p[1]); if (i) { i.dec ||= blankDec(); if (i.dec.status !== 'locked') i.dec[p[2]] = v; } return; }
      if (p[0] === 'sec') { const s = th.story.secs.find((x) => x.id === p[1]); if (s && th.story.status !== 'locked') s[p[2]] = v; return; }
      if (p[0] === 'link') { th.link = v.trim(); const a = $('cvLinkOpen'); if (a) a.href = /^https:\/\//.test(th.link) ? th.link : '#'; return; }
      if (th.approved && !th.editing && ['raw', 'output', 'outcome', 'before', 'after', 'oos'].includes(p[0])) return;
      th[p[0]] = v;
    }
    function newIssue(th, q) { const i = { id: uid(), q: q || '新しい問い？', known: '', hypo: '', unknown: '', next: '', deps: [], scope: null, res: null, exit: '', place: null, dec: blankDec() }; th.issues.push(i); return i; }
    function addCaps(t, text) {
      const th = t.think;
      const lines = text.split(/\n+/).map((s) => s.replace(/^\s*([・\-*●•]|\d+[.)．])\s*/, '').trim()).filter(Boolean);
      lines.forEach((raw) => th.caps.push({ id: uid(), raw, at: Date.now(), type: null, iss: th.focus && iss(th, th.focus) ? th.focus : null, place: null }));
      return lines.length;
    }
    function move(arr, id, d) { const i = arr.findIndex((x) => x.id === id), j = i + d; if (i < 0 || j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; }
    function gotoStage(t, s) {
      const th = t.think; th.stage = s;
      if (s === 1) { th.divAt = Date.now(); th.divNudged = false; }
      ctx.save(); ctx.refresh(); const d = $('doing'); if (d) d.scrollTo({ top: 0, behavior: 'smooth' });
    }
    function reasonSheet(title, sub, act) {
      sheet(`<h2>${title}</h2><p class="sub">${sub}</p><div class="opt-list">
        ${REASONS.map((r) => `<button class="opt" data-cv="${act}" data-r="${r}"><span class="ic">↩</span><div>${r}</div></button>`).join('')}
        <button class="opt" data-act="sheet-close"><span class="ic">→</span><div>やっぱり、このまま進む</div></button></div>`);
    }

    // 決定事項から実行計画を作る（AI不要・決定的に）
    function proposePlan(th) {
      const out = [], has = (title) => th.actions.some((a) => a.title === title) || out.some((a) => a.title === title);
      const add = (type, title, issId) => { if (title && !has(title)) out.push({ id: uid(), type, title, iss: issId || null, done: false, doneAt: 0 }); };
      ordered(th).filter((i) => i.scope === 'adopt' && !locked(i)).forEach((i) => {
        if (i.next) add('VERIFY', i.next, i.id);
        else if (i.unknown) add('VERIFY', `確認する：${i.unknown}`, i.id);
        add('DECIDE', `結論を出す：${i.q}`, i.id);
      });
      if (th.story.status !== 'locked') add('DECIDE', 'ストーリーを根拠と照合して確定する');
      const out1 = th.output || '成果物';
      if (th.story.secs.length) th.story.secs.forEach((s) => add('MAKE', `「${s.h}」を作る`));
      else add('MAKE', `${out1}を作る`);
      add('REVIEW', '完成条件と根拠・表現を確認する');
      add('DELIVER', '必要な提出・共有を行う');
      return out;
    }
    function planSheet(t) {
      const th = t.think, p = proposePlan(th);
      pendingPlan = p;
      sheet(`<h2>実行計画の変更案</h2><p class="sub">採用した論点と判断から作った案。選んだものだけ計画に加える。今の計画は消さない。</p>
        ${p.length ? `<div id="planList">${p.map((a, n) => `<label class="check"><input type="checkbox" data-n="${n}" checked><span><span class="ty ty-${a.type}">${a.type}</span> ${esc(a.title)}</span></label>`).join('')}</div>` : '<p class="sub">追加する行動はない。計画は今のままでいい。</p>'}
        ${th.issues.some((i) => i.scope === 'adopt' && !locked(i)) ? '<p class="sub" style="margin-top:12px">未確定の判断があるので、確認と判断の行動を先に置いた。根拠のない確定はしない。</p>' : ''}
        <div style="display:flex;flex-direction:column;gap:8px;margin-top:14px">${p.length ? '<button class="btn" data-cv="plan-ok">選んだものを計画に入れる</button>' : ''}<button class="btn quiet" data-act="sheet-close">閉じる</button></div>`);
    }
    let pendingPlan = [];

    // ---------- THINKING BOARD ----------
    function board(t) {
      const th = t.think, list = ordered(th), us = unsorted(th);
      const decided = list.filter(locked), open = list.filter((i) => i.scope !== 'park' && i.scope !== 'supp' && !locked(i));
      const checks = [...th.actions.filter((a) => !a.done && a.type === 'VERIFY').map((a) => a.title), ...open.filter((i) => i.unknown).map((i) => '未確認：' + i.unknown)];
      const notDo = [th.oos, ...list.filter((i) => i.scope === 'park').map((i) => i.q)].filter(Boolean);
      const sec = (label, items, empty) => `<div class="bd"><div class="lbl">${label}</div>${items.length ? items.join('') : `<div class="note" style="margin:0">${empty}</div>`}</div>`;
      sheet(`<h2>THINKING BOARD</h2><p class="sub">何を考え、何を決め、何が残っているか。閉じると今の画面に戻る。</p>
        <div class="bd"><div class="lbl">GOAL</div>${goalRO(th)}</div>
        ${sec('決まったこと', decided.map((i) => `<div class="bi"><b>${esc(i.dec.text)}</b><small>${esc(i.q)}${i.dec.reason ? '｜理由：' + esc(i.dec.reason) : ''}${i.dec.reopen ? '｜見直す条件：' + esc(i.dec.reopen) : ''}</small></div>`), 'まだない')}
        ${sec('まだ決まっていないこと', open.map((i) => `<div class="bi">${esc(i.q)}${i.dec && i.dec.status === 'tent' ? `<small>暫定：${esc(i.dec.text)}</small>` : ''}</div>`), 'なし')}
        ${sec('確認すべきこと', checks.map((c) => `<div class="bi">${esc(c)}</div>`), 'なし')}
        ${sec('今回は扱わないこと', notDo.map((c) => `<div class="bi">${esc(c)}</div>`), 'なし')}
        ${sec(`ストーリー（${th.story.status === 'locked' ? '確定' : th.story.secs.length ? '暫定' : '未作成'}）`, th.story.secs.map((s, n) => `<div class="bi">${n + 1}. ${esc(s.h)}${s.msg ? `<small>${esc(s.msg)}</small>` : ''}</div>`), 'まだない')}
        ${sec('APPENDIX / STOCK', [...th.issues.filter((i) => ['appendix', 'stock'].includes(placeOf(i))).map((i) => `<div class="bi">${esc(i.q)}<small>${placeOf(i) === 'appendix' ? '補足' : 'ストック'}</small></div>`), ...th.caps.filter((c) => c.place).map((c) => `<div class="bi">${esc(c.raw)}<small>${c.place === 'appendix' ? '補足' : 'ストック'}</small></div>`)], 'なし')}
        <div class="bd"><div class="lbl">未整理のメモ ${us.length}件</div>${us.length ? us.map((c) => `<div class="cap"><span class="t">${esc(c.raw)}</span>${assignSel(th, c)}</div>`).join('') : '<div class="note" style="margin:0">なし。新しく浮かんだら下の欄から記録できる。</div>'}</div>
        ${th.undo ? `<p class="sub">直前の変更：${esc(th.undo.label)} <button class="linkbtn" data-cv="undo">元に戻す</button></p>` : ''}
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn quiet small" data-cv="b-goto" data-s="2">整理し直す</button><button class="btn quiet small" data-cv="b-goto" data-s="3">判断を見る</button><button class="btn quiet small" data-cv="b-goto" data-s="4">実行計画</button><button class="btn small" data-act="sheet-close">閉じる</button></div>`);
    }

    // ---------- FINISH CHECK ----------
    function finish(t) {
      const th = t.think;
      const items = [...th.done.filter(Boolean).map((d) => '完成条件：' + d), '結論と根拠を説明できる', '相手（自分）が判断・行動できる', '判断に欠かせない未検証のことが残っていない', '必要な提出・共有が済んだ'];
      const warn = [...th.actions.filter((a) => !a.done && a.type === 'VERIFY').map((a) => '未完了の確認：' + a.title), ...th.issues.filter((i) => i.scope === 'adopt' && i.dec && i.dec.status === 'tent').map((i) => '暫定の判断：' + i.q)];
      sheet(`<h2>FINISH CHECK</h2><p class="sub">満たしているものにチェック。改善点の網羅ではなく、未達だけを見る。</p>
        ${warn.length ? `<div class="warn-box">${warn.map((w) => `<div>${esc(w)}</div>`).join('')}</div>` : ''}
        <div id="geList">${items.map((x, i) => `<label class="check"><input type="checkbox" data-i="${i}"><span>${esc(x)}</span></label>`).join('')}</div>
        <p class="sub" style="margin-top:14px">「もっと良くできるかも」だけでは再開しない。成果物の品質は、あなたが確かめる。</p>
        <div style="display:flex;flex-direction:column;gap:8px"><button class="btn" id="geGo" data-act="ge-go" disabled>終わらせる → 壊す</button><button class="btn ghost" id="geBack">未達のところに戻る</button></div>`);
      const upd = () => { const all = [...$('geList').querySelectorAll('input')].every((c) => c.checked); $('geGo').disabled = !all; $('geBack').classList.toggle('hidden', all); if (all && window.FX) FX.sound.tick(); };
      $('geList').addEventListener('change', upd); upd();
      $('geBack').onclick = () => {
        const miss = [...$('geList').querySelectorAll('input')].filter((c) => !c.checked).map((c) => items[+c.dataset.i]);
        if (miss[0]) th.actions.splice(th.actions.findIndex((a) => !a.done) < 0 ? th.actions.length : th.actions.findIndex((a) => !a.done), 0, { id: uid(), type: 'REVIEW', title: '未達：' + miss[0].replace('完成条件：', ''), iss: null, done: false, doneAt: 0 });
        th.stage = 4; ctx.save(); closeSheet(); ctx.refresh();
      };
    }

    // ---------- STUCK / DEFENSE BREAK ----------
    function stuck(t) {
      const opts = [
        ['🌀', '論点が増えた', 'メモを問いにまとめ直す', 'st-synth'],
        ['🧭', '何のためか分からなくなった', 'ゴールと完成条件を見る', 'goal'],
        ['🪢', '伝え方が決まらない', '相手の BEFORE → AFTER から一案にする', 'st-story'],
        ['🛡', '反論が不安・もっと根拠が欲しい', 'DEFENSE BREAK：必要な検証か、補足か、不安かを分ける', 'db'],
        ...(AI ? [['💬', 'AIに一言相談する', '一つの気づき・一つの判断・次の行動だけ返す', 'consult']] : []),
        ['🏁', 'もう終えていい？', '完成条件と照らす', 'st-finish'],
        ['🎮', '気分が乗らない', '30秒のミニゲームで切り替える', 'st-reset'],
        ['☁', 'もう疲れた', '画面から離れて休む', 'st-rest'],
      ];
      sheet(`<h2>どこで詰まってる？</h2><p class="sub">当てはまるものを一つ。戻ってきても、今の問いと次の行動はそのまま残る。</p>
        <div class="opt-list">${opts.map(([ic, a, b, act]) => `<button class="opt" ${['st-reset', 'st-rest'].includes(act) ? `data-act="${act}"` : `data-cv="${act}"`}><span class="ic">${ic}</span><div>${a}<small>${b}</small></div></button>`).join('')}</div>`);
    }
    let dbQueue = [];
    function defense() {
      sheet(`<h2>DEFENSE BREAK</h2><p class="sub"><b>その根拠が足りないと、今回の判断を誤る可能性がある？</b><br>当てはまるものを全部。混ざっていていい。</p>
        <div id="dbList">
          <label class="check"><input type="checkbox" value="v"><span>① 結論の妥当性に関わる<small class="d">→ 必要な検証として計画に入れる</small></span></label>
          <label class="check"><input type="checkbox" value="a"><span>② 補足的な質問への備え<small class="d">→ Appendix か回答メモに置く</small></span></label>
          <label class="check"><input type="checkbox" value="p"><span>③ 答えられないこと自体が不安<small class="d">→ 想定外の質問への対応を一度練習する</small></span></label>
        </div>
        <button class="btn" style="width:100%;margin-top:14px" data-cv="db-next">次へ</button>`);
    }
    function dbStep(t) {
      const k = dbQueue.shift();
      if (!k) { closeSheet(); ctx.refresh(); return; }
      if (k === 'v') sheet(`<h2>① 確かめることを一つ</h2><p class="sub">判断に関わるなら、検証は省かない。何を確かめる？</p><div class="field"><input id="dbIn" placeholder="例：前年同期間の流入・CVRと比べる"></div><button class="btn" style="width:100%" data-cv="db-v">確認タスクにする</button>`);
      if (k === 'a') sheet(`<h2>② 補足に置く</h2><p class="sub">想定される質問と、答えの手がかりを一行で。清書は不要。</p><div class="field"><input id="dbIn" placeholder="例：予算は？→ 概算レンジだけ示せればいい"></div><button class="btn" style="width:100%" data-cv="db-a">Appendixに置く</button>`);
      if (k === 'p') sheet(`<h2>③ 一度だけ練習</h2><p class="sub">全部に答えられることは、提出の条件じゃない。たとえば：</p>
        <div class="practice">「現時点ではそこまで検証できていません。その条件で今回の結論が変わるのであれば、優先して確認します。」</div>
        <div class="practice"><b>データ不足を突かれたら</b>「ここは事実、ここは仮説です」と分けて話す。</div>
        <div class="practice"><b>反論が正しかったら</b>「その通りです。そこは修正します」と認識を直す。</div>
        <div class="practice"><b>即答できないなら</b>「何を、いつまでに確認するか」を伝える。</div>
        <button class="btn" style="width:100%;margin-top:14px" data-cv="db-next2">練習した</button>`);
      setTimeout(() => $('dbIn') && $('dbIn').focus(), 300);
    }

    // ---------- AI ----------
    let pendingAI = null;
    function aiConfirm(t, what, run) {
      pendingAI = run;
      sheet(`<h2>Claudeに送って整理する</h2><p class="sub">次の内容をClaudeに送る。送るのはこの操作のときだけ。結果は仮案で、反映するかはあなたが決める。</p>
        <div class="send-list">${what.map((w) => `<div>・${esc(w)}</div>`).join('')}</div>
        <p class="sub">業務の秘密や個人情報が入っているなら、送らずに手で整理できる。</p>
        <div style="display:flex;flex-direction:column;gap:8px"><button class="btn" data-cv="ai-send">送って整理する</button><button class="btn quiet" data-act="sheet-close">送らない</button></div>`);
    }
    async function ask(prompt) {
      const r = await AI(prompt, { modelTier: 'default' });
      const m = String((r && r.text) || '').match(/\{[\s\S]*\}/);
      if (!m) throw { code: 'parse' };
      return JSON.parse(m[0]);
    }
    function aiRun(fn) {
      sheet('<h2>整理しています…</h2><p class="sub">数秒〜数十秒かかる。閉じても、今のデータはそのまま。</p><div class="ai-wait"><i></i><i></i><i></i></div>');
      fn().catch((e) => {
        const msg = e && e.code === 'rate_limited' ? '混み合っている。少し時間をおいてから試して。' : e && e.code === 'not_granted' ? 'AIの利用が許可されていない。手で整理できる。' : 'うまく整理できなかった。手で続けられる。';
        sheet(`<h2>AIが使えなかった</h2><p class="sub">${msg}</p><button class="btn quiet" style="width:100%" data-act="sheet-close">閉じる</button>`);
      });
    }
    const goalBrief = (th) => `成果物:${th.output || '-'} / 目的:${th.outcome || th.raw || '-'} / 完成条件:${th.done.join('、') || '-'}`;
    function aiGoal(t) {
      const th = t.think; if (!th.raw.trim() && !t.text) return;
      aiConfirm(t, ['タスク名：' + t.text, 'ゴール欄の文章（' + th.raw.length + '文字）'], () => aiRun(async () => {
        const j = await ask(`あなたは重い仕事のゴール整理を手伝う。次の自由記述から、ゴールの仮案を作る。書かれていない事実は作らない。
相手の合意そのものは相手次第なので完成条件にしない。完成条件は本人が制御できる成果物・提出・判断材料で書く。対外資料でなければ before/after は本人やチームの状態変化にする。
JSONだけを返す：{"output":"成果物（短い名詞句）","outcome":"目的：起きてほしい変化（1文）","before":"相手の今の認識","after":"終わった後の認識","done":["完成条件を2〜4個"],"oos":["今回やらないこと0〜3個"],"ask":"判断に欠かせない情報が足りないときだけ追加の質問を1つ。なければ空文字"}
タスク名：${t.text}
自由記述：${th.raw || t.text}`);
        snap(th, 'AIのゴール案');
        th.output = String(j.output || th.output); th.outcome = String(j.outcome || th.outcome); th.before = String(j.before || th.before); th.after = String(j.after || th.after);
        if (Array.isArray(j.done) && j.done.length) th.done = j.done.map(String).slice(0, 6);
        if (Array.isArray(j.oos)) th.oos = j.oos.map(String).join('、') || th.oos;
        th.ask = String(j.ask || ''); th.cardsOpen = true;
        ctx.save(); closeSheet(); ctx.refresh(); toast('AIの仮案を入れた。直してから「このゴールで進める」');
      }));
    }
    function aiIssues(t) {
      const th = t.think;
      if (!th.caps.length) { toast('先にメモを出そう'); return; }
      const keepIss = th.issues.filter((i) => i.dec && (i.dec.status === 'locked' || i.dec.status === 'tent'));
      aiConfirm(t, ['ゴール（成果物・目的・完成条件）', `メモ ${th.caps.length}件の原文`, ...(keepIss.length ? [`判断済みの問い ${keepIss.length}件（変更しない）`] : [])], () => aiRun(async () => {
        const j = await ask(`重い仕事のメモを、ゴールに届くために答えるべき「問い」にまとめる。
規則：メモの原文は変えずidで参照する。メモにない事実を作らない。仮説を事実として扱わない。同じ意味のメモは同じ問いに入れる。問いは2〜5個。各メモはどれか1つの問いに入れ、どれにも合わないものは rest に入れる。今取り組むべき問いを1つ選ぶ（他の問いの前提になるもの）。
判断済みの問いは変えない。関係するメモは keep にその問いのidで入れる。
JSONだけを返す：{"summary":"全体として何を考えているか（2文以内）","issues":[{"q":"問い（？で終える）","capIds":["メモid"],"known":"分かっていること（メモにある事実だけ）","hypo":"仮説","unknown":"未確認のこと","next":"次の具体的な確認を1つ（動詞で終える）","deps":[先に答える問いの番号（0始まり）]}],"current":番号,"types":{"メモid":"事実|仮説|疑問|アイデア|懸念|やること"},"keep":{"メモid":"判断済みの問いid"},"rest":["メモid"]}
ゴール：${goalBrief(th)}
判断済みの問い：${keepIss.map((i) => `[${i.id}] ${i.q}`).join(' / ') || 'なし'}
メモ：
${th.caps.map((c) => `[${c.id}] ${c.raw}`).join('\n')}`);
        const iss2 = Array.isArray(j.issues) ? j.issues.filter((x) => x && x.q) : [];
        if (!iss2.length) throw { code: 'parse' };
        pendingProp = j;
        const keepN = keepIss.length, drop = th.issues.length - keepN;
        sheet(`<h2>整理案</h2><p class="sub">${esc(j.summary || '')}</p>
          ${iss2.map((x, n) => `<div class="prop"><b>${n === j.current ? 'CURRENT　' : ''}${esc(x.q)}</b><small>メモ ${(x.capIds || []).length}件${x.unknown ? '｜未確認：' + esc(x.unknown) : ''}${x.next ? '｜NEXT：' + esc(x.next) : ''}</small></div>`).join('')}
          <p class="sub" style="margin-top:12px">${keepN ? `判断済みの問い${keepN}件はそのまま残す。` : ''}${drop ? `今の未判断の問い${drop}件はこの案で置き換わる（元に戻せる）。` : ''}メモの原文は変わらない。</p>
          <div style="display:flex;flex-direction:column;gap:8px"><button class="btn" data-cv="prop-ok">この整理で反映する</button><button class="btn quiet" data-act="sheet-close">破棄する</button></div>`);
      }));
    }
    let pendingProp = null;
    function applyProp(t) {
      const th = t.think, j = pendingProp; if (!j) return;
      snap(th, 'AIの整理');
      const keep = th.issues.filter((i) => i.dec && (i.dec.status === 'locked' || i.dec.status === 'tent'));
      const keepIds = new Set(keep.map((i) => i.id));
      th.caps.forEach((c) => { if (c.iss && !keepIds.has(c.iss)) c.iss = null; });
      const keptQ = new Set(keep.map((i) => i.q.trim()));
      const made = j.issues.filter((x) => x && x.q && !keptQ.has(String(x.q).trim())).map((x) => { const i = newIssue({ issues: [] }, String(x.q)); Object.assign(i, { known: String(x.known || ''), hypo: String(x.hypo || ''), unknown: String(x.unknown || ''), next: String(x.next || '') }); return { i, x }; });
      made.forEach(({ i, x }) => { i.deps = (x.deps || []).map((n) => made[n] && made[n].i.id).filter((d) => d && d !== i.id); (x.capIds || []).forEach((cid) => { const c = th.caps.find((z) => z.id === cid); if (c && !c.place) c.iss = i.id; }); });
      Object.entries(j.keep || {}).forEach(([cid, iid]) => { const c = th.caps.find((z) => z.id === cid); if (c && keepIds.has(iid)) c.iss = iid; });
      Object.entries(j.types || {}).forEach(([cid, ty]) => { const c = th.caps.find((z) => z.id === cid); if (c) c.type = String(ty).slice(0, 6); });
      th.issues = [...keep, ...made.map((m) => m.i)];
      if (made[j.current]) th.active = made[j.current].i.id;
      if (j.summary) th.summary = String(j.summary);
      pendingProp = null; ctx.save(); closeSheet(); ctx.refresh();
      clarity('SYNTHESIS', '見えてきた', '#7ea6ff');
    }
    function aiStory(t) {
      const th = t.think, adopted = ordered(th).filter((i) => i.scope === 'adopt');
      aiConfirm(t, ['ゴールと BEFORE → AFTER', `採用した問い ${adopted.length}件と判断`, '暫定方針'], () => aiRun(async () => {
        const j = await ask(`伝える構成を一つだけ提案する。相手の認識 BEFORE→AFTER から逆算し、各章で相手に何を理解・判断してもらうかを書く。複数案は出さない。未確認の判断を確定として扱わない。結論・判断に不可欠な根拠と重大なリスクは本編に入れる。
JSONだけを返す：{"sections":[{"h":"見出し","msg":"この章で相手に理解・判断してもらうこと（1文）"}],"reason":"この構成にした理由（1文）"}　章は3〜6。
ゴール：${goalBrief(th)}
BEFORE：${th.before || '-'}　AFTER：${th.after || '-'}
採用した問いと判断：${adopted.map((i) => `${i.q}＝${i.dec && i.dec.text ? i.dec.text + '（' + ({ locked: '確定', tent: '暫定' }[i.dec.status] || '未決') + '）' : '未決'}`).join(' / ') || 'なし'}
暫定方針：${th.policy || '-'}`);
        if (!Array.isArray(j.sections) || !j.sections.length) throw { code: 'parse' };
        snap(th, 'AIの構成案');
        th.story.secs = j.sections.slice(0, 8).map((s) => ({ id: uid(), h: String(s.h || ''), msg: String(s.msg || ''), ev: '' }));
        th.story.status = 'draft';
        ctx.save(); closeSheet(); ctx.refresh(); toast(j.reason ? '構成案：' + String(j.reason).slice(0, 60) : '構成案を入れた。並べ替え・編集できる');
      }));
    }
    function consult(t) {
      sheet(`<h2>AIに一言相談</h2><p class="sub">何に詰まってる？ 返すのは「一つの気づき・一つの判断・次の行動」だけ。</p>
        <div class="field"><textarea id="csIn" rows="3" placeholder="例：競合調査をどこまでやるか決められない"></textarea></div>
        <button class="btn" style="width:100%" data-cv="consult-go">相談する</button>`);
      setTimeout(() => $('csIn') && $('csIn').focus(), 300);
    }
    function consultGo(t) {
      const th = t.think, v = ($('csIn') || {}).value || ''; if (!v.trim()) return;
      const c = current(th);
      aiConfirm(t, ['ゴール（成果物・目的・完成条件）', '今の問い：' + (c ? c.q : 'なし'), '決まったこと・未決の問いの一覧', 'いま書いた相談文'], () => aiRun(async () => {
        const j = await ask(`重い仕事で詰まっている人に短く答えるメンター。長い対話にしない。反論を大量に出さない。心理状態を断定しない。論点が増えたら必要なものを特定し、迷っていたら判断基準と推奨案を示し、根拠不足なら結論を左右する確認を一つに絞る。完成が近ければ当初の完成条件との照合を優先する。
JSONだけを返す：{"insight":"一つの気づき（1文）","decision":"一つの判断（基準と推奨、1文）","next":"具体的な次の行動を1つ（40字以内、動詞で終える）","type":"VERIFY|DECIDE|MAKE|REVIEW|DELIVER"}
ゴール：${goalBrief(th)}
今の問い：${c ? c.q : 'なし'}
決まったこと：${th.issues.filter(locked).map((i) => i.dec.text).join(' / ') || 'なし'}
未決：${th.issues.filter((i) => !locked(i) && i.scope !== 'park').map((i) => i.q).join(' / ') || 'なし'}
相談：${v}`);
        pendingNext = { title: String(j.next || '').slice(0, 80), type: TYPES.includes(j.type) ? j.type : 'VERIFY' };
        sheet(`<h2>ひとこと</h2>
          <div class="cs"><span>気づき</span>${esc(j.insight || '')}</div><div class="cs"><span>判断</span>${esc(j.decision || '')}</div><div class="cs"><span>次の行動</span>${esc(pendingNext.title)}</div>
          <p class="sub">AIの提案。判断するのはあなた。</p>
          <div style="display:flex;flex-direction:column;gap:8px">${pendingNext.title ? '<button class="btn" data-cv="cs-next">次の行動にする</button>' : ''}<button class="btn quiet" data-act="sheet-close">閉じる</button></div>`);
      }));
    }
    let pendingNext = null;

    // ---------- クリック ----------
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-cv]'); if (!b) return;
      const t = ctx.curTask(); if (!t || !t.think || t.think.v !== 3) return;
      const th = t.think, a = b.dataset.cv, id = b.dataset.id, I = id && iss(th, id);
      const done = (msg) => { ctx.save(); ctx.refresh(); if (msg) toast(msg); };
      switch (a) {
        case 'stage': gotoStage(t, +b.dataset.s); break;
        case 'b-goto': closeSheet(); gotoStage(t, +b.dataset.s); break;
        case 'goal': {
          sheet(`<h2>LIGHTHOUSE</h2><p class="sub">ゴール v${th.goalV || 0}${th.goalChanges.length ? `｜修正 ${th.goalChanges.length}回` : ''}</p>${goalRO(th)}
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn quiet small" data-cv="b-goto" data-s="0">ゴールの画面へ</button><button class="btn small" data-act="sheet-close">作業に戻る</button></div>`);
          break;
        }
        case 'goal-manual': th.cardsOpen = true; done(); break;
        case 'done-add': th.done.push(''); ctx.save(); ctx.refresh(); setTimeout(() => { const l = document.querySelectorAll('[data-cvf^="done."]'); l.length && l[l.length - 1].focus(); }, 30); break;
        case 'done-del': th.done.splice(+b.dataset.i, 1); done(); break;
        case 'goal-ok': {
          th.done = th.done.map((s) => s.trim()).filter(Boolean);
          if (!th.raw.trim() && !th.output.trim() && !th.outcome.trim()) { toast('一行でいいので、成し遂げたいことを書こう'); return; }
          const wasEdit = th.editing;
          th.approved = true; th.editing = false; th.goalV = (th.goalV || 0) + 1; th.ask = '';
          if (wasEdit) th.goalChanges.push({ at: Date.now(), reason: th.editReason || '', v: th.goalV });
          th.editReason = '';
          ctx.save();
          if (!wasEdit) { gotoStage(t, 1); clarity('GOAL LOCKED', 'ゴールが決まった'); } else { ctx.refresh(); toast('ゴールを更新した（理由を記録）'); }
          break;
        }
        case 'goal-edit': reasonSheet('ゴールを修正する理由は？', '「もっと良くできそう」だけなら、変えなくていい。', 'goal-edit-go'); break;
        case 'goal-edit-go': snap(th, 'ゴールの修正'); th.editing = true; th.editReason = b.dataset.r; closeSheet(); th.stage = 0; done(); break;
        case 'goal-cancel': restore(t); break;
        case 'ai-goal': aiGoal(t); break;
        case 'dump': {
          const el = $('cvDump'); const n = el && el.value.trim() ? addCaps(t, el.value) : 0;
          if (!n) { el && el.focus(); return; }
          if (window.FX) { FX.sound.park(); FX.haptic(6); }
          done(`${n}件追加した`); setTimeout(() => $('cvDump') && $('cvDump').focus(), 30); break;
        }
        case 'cap-edit': {
          const c = th.caps.find((x) => x.id === id); if (!c) return;
          sheet(`<h2>メモを直す</h2><div class="field"><textarea id="capEd" rows="3">${esc(c.raw)}</textarea></div>
            <div style="display:flex;gap:8px"><button class="btn" style="flex:1" data-cv="cap-save" data-id="${c.id}">保存</button><button class="btn quiet" data-cv="cap-del" data-id="${c.id}">消す</button></div>`);
          break;
        }
        case 'cap-save': { const c = th.caps.find((x) => x.id === id), v = $('capEd').value.trim(); if (c && v) c.raw = v; closeSheet(); done(); break; }
        case 'cap-del': {
          const i = th.caps.findIndex((x) => x.id === id); if (i < 0) return;
          const [c] = th.caps.splice(i, 1); closeSheet(); done();
          toast('メモを消した', () => { th.caps.splice(i, 0, c); ctx.save(); ctx.refresh(); });
          break;
        }
        case 'cap-out': { const c = th.caps.find((x) => x.id === id); if (c) c.iss = null; done(); break; }
        case 'unfocus': th.focus = null; done(); break;
        case 'iss-focus': th.focus = id; gotoStage(t, 1); break;
        case 'iss-add': { const i = newIssue(th, ''); i.q = ''; th.ui.open = i.id; ctx.save(); ctx.refresh(); setTimeout(() => { const el = document.querySelector(`[data-cvf="iss.${i.id}.q"]`); if (el) { el.focus(); el.scrollIntoView({ block: 'center' }); } }, 40); break; }
        case 'iss-open': th.ui.open = th.ui.open === id ? null : id; if (th.ui.open === null) th.issues.forEach((i) => { if (!i.q.trim()) i.q = '（無題の問い）'; }); done(); break;
        case 'iss-active': th.active = id; if (window.FX) FX.sound.tick(); done('この問いから取り組む'); break;
        case 'iss-park': if (!I) return; I.scope = I.scope === 'park' ? null : 'park'; if (I.scope === 'park') { if (th.active === id) th.active = null; if (window.FX) FX.sound.park(); done('軽くなった。結論を変えるなら、いつでも戻せる'); } else done(); break;
        case 'iss-del': {
          if (!I) return; if (locked(I)) { toast('判断を確定した問いは消せない。見直してから'); return; }
          snap(th, '問いの削除'); th.caps.forEach((c) => { if (c.iss === id) c.iss = null; }); th.issues = th.issues.filter((i) => i !== I); th.issues.forEach((i) => { i.deps = (i.deps || []).filter((d) => d !== id); });
          if (th.active === id) th.active = null; done('問いを消した。メモは未整理に戻した'); break;
        }
        case 'dep': { if (!I) return; const d = b.dataset.d; I.deps = (I.deps || []).includes(d) ? I.deps.filter((x) => x !== d) : [...(I.deps || []), d]; done(); break; }
        case 'scope': {
          if (!I) return; const v = b.dataset.v; I.scope = I.scope === v ? null : v;
          if (I.scope !== 'adopt' && th.active === id) th.active = null;
          if (window.FX) (I.scope === 'park' ? FX.sound.park() : FX.sound.tick()); done(); break;
        }
        case 'res': if (!I) return; I.res = I.res === b.dataset.v ? null : b.dataset.v; done(); break;
        case 'dec-tent': case 'dec-lock': {
          if (!I) return; const d = I.dec ||= blankDec();
          if (!d.text.trim()) { toast('結論を一行で書こう'); const el = document.querySelector(`[data-cvf="dec.${id}.text"]`); el && el.focus(); return; }
          if (a === 'dec-tent' || d.unverified) {
            d.status = 'tent';
            const title = `根拠を確認する：${d.basis || I.q}`;
            if (d.unverified && !th.actions.some((x) => x.title === title)) th.actions.unshift({ id: uid(), type: 'VERIFY', title, iss: id, done: false, doneAt: 0 });
            done(d.unverified ? '暫定にして、確認タスクを計画の先頭に置いた' : '暫定で置いた'); break;
          }
          snap(th, '判断の確定');
          Object.assign(d, { status: 'locked', v: (d.v || 0) + 1, at: Date.now() });
          if (th.active === id) th.active = null;
          th.actions.forEach((x) => { if (!x.done && x.iss === id && x.type === 'DECIDE') { x.done = true; x.doneAt = Date.now(); } });
          ctx.save(); ctx.refresh(); clarity('DECISION', '決まった', '#7ea6ff'); checkBreak(t); break;
        }
        case 'dec-reopen': reasonSheet('この判断を見直す理由は？', '新しいメモが増えただけなら、確定した判断は変えない。', 'dec-reopen-go'); pendingReopen = id; break;
        case 'dec-reopen-go': {
          const i = iss(th, pendingReopen); if (!i) return; snap(th, '判断の見直し');
          i.dec.hist = [...(i.dec.hist || []), { at: Date.now(), reason: b.dataset.r, text: i.dec.text, v: i.dec.v }];
          i.dec.status = 'recheck'; closeSheet(); done('見直し中。関係する判断だけを考え直す'); break;
        }
        case 'place': {
          const v = b.dataset.v;
          if (b.dataset.k === 'i') { const i = iss(th, id); if (i) i.place = v; }
          else { const c = th.caps.find((x) => x.id === id); if (c) c.place = v === 'main' ? null : v; }
          done(); break;
        }
        case 'story-tpl': {
          const base = ['現状と課題', '課題の発生要因', '判断の基準', '推奨する施策', '実行計画'];
          th.story.secs = base.map((h, n) => ({ id: uid(), h, msg: n === 0 ? th.before : n === base.length - 1 ? th.after : '', ev: '' }));
          th.story.status = 'draft'; done('一案を置いた。見出しを直して、並べ替えていい'); break;
        }
        case 'sec-add': th.story.secs.push({ id: uid(), h: '', msg: '', ev: '' }); done(); break;
        case 'sec-up': move(th.story.secs, id, -1); done(); break;
        case 'sec-dn': move(th.story.secs, id, 1); done(); break;
        case 'sec-del': th.story.secs = th.story.secs.filter((s) => s.id !== id); done(); break;
        case 'story-lock': {
          if (!th.story.secs.some((s) => s.h.trim())) return;
          const tent = th.issues.filter((i) => i.scope === 'adopt' && !locked(i));
          snap(th, 'ストーリーの確定');
          th.story.secs = th.story.secs.filter((s) => s.h.trim());
          th.story.status = 'locked'; th.story.v = (th.story.v || 0) + 1;
          th.actions.forEach((x) => { if (!x.done && x.type === 'DECIDE' && /ストーリー/.test(x.title)) { x.done = true; x.doneAt = Date.now(); } });
          ctx.save(); ctx.refresh();
          if (window.FX) { FX.sound.phase(); FX.flash(0.25, '#3ee6b5'); FX.banner('<small>STORY LOCKED</small>筋が決まった', 'stage'); }
          if (tent.length) setTimeout(() => toast(`未確定の判断が${tent.length}件ある。確認は計画に残す`), 1400);
          checkBreak(t); break;
        }
        case 'story-reopen': reasonSheet('構成を修正する理由は？', '「もっと良い案があるかも」だけなら、このまま作る。', 'story-reopen-go'); break;
        case 'story-reopen-go': snap(th, '構成の修正'); th.story.hist = [...(th.story.hist || []), { at: Date.now(), reason: b.dataset.r, v: th.story.v }]; th.story.status = 'draft'; th.broke = false; closeSheet(); gotoStage(t, 3); break;
        case 'story-copy': case 'copy-all': {
          const s = th.story.secs.map((x, n) => `${n + 1}. ${x.h}${x.msg ? '\n   ' + x.msg : ''}${x.ev ? '\n   根拠：' + x.ev : ''}`).join('\n');
          let txt = s;
          if (a === 'copy-all') {
            const ap = [...th.issues.filter((i) => placeOf(i) === 'appendix').map((i) => i.q), ...th.caps.filter((c) => c.place === 'appendix').map((c) => c.raw)];
            const dec = th.issues.filter(locked).map((i) => `${i.q} → ${i.dec.text}${i.dec.reason ? '（' + i.dec.reason + '）' : ''}`);
            txt = `# ${th.output || t.text}\n${goalText(th) ? '目的：' + goalText(th) + '\n' : ''}\n## 構成\n${s || '（なし）'}\n${dec.length ? '\n## 判断\n' + dec.map((x) => '- ' + x).join('\n') + '\n' : ''}${ap.length ? '\n## Appendix\n' + ap.map((x) => '- ' + x).join('\n') + '\n' : ''}`;
          }
          Promise.resolve().then(() => navigator.clipboard.writeText(txt)).then(() => toast('コピーした'), () => toast('コピーできなかった'));
          break;
        }
        case 'plan': planSheet(t); break;
        case 'plan-ok': {
          const keep = [...document.querySelectorAll('#planList input')].filter((c) => c.checked).map((c) => pendingPlan[+c.dataset.n]);
          if (keep.length) { snap(th, '実行計画の変更'); th.actions.push(...keep); }
          closeSheet(); gotoStage(t, 4); if (keep.length) toast(`${keep.length}件を計画に入れた`); break;
        }
        case 'did': {
          const x = nextAction(th);
          if (x) { completeAction(t, x); break; }
          const c = current(th);
          if (c && c.next) { th.actions.push({ id: uid(), type: 'VERIFY', title: c.next, iss: c.id, done: true, doneAt: Date.now() }); c.next = ''; done('できた。分かったことを問いに書き足して、次の確認を決めよう'); th.ui.open = c.id; if (th.stage < 2) th.stage = 2; ctx.refresh(); break; }
          if (t.next) { t.next = ''; done('できた。次の一手を書こう'); }
          break;
        }
        case 'act-done': { const x = th.actions.find((y) => y.id === id); if (!x) return; if (x.done) { x.done = false; x.doneAt = 0; done('完了を取り消した'); } else completeAction(t, x); break; }
        case 'act-up': move(th.actions, id, -1); done(); break;
        case 'act-dn': move(th.actions, id, 1); done(); break;
        case 'act-del': { const i = th.actions.findIndex((x) => x.id === id); const [x] = th.actions.splice(i, 1); done(); toast('行動を消した', () => { th.actions.splice(i, 0, x); ctx.save(); ctx.refresh(); }); break; }
        case 'board': board(t); break;
        case 'undo': closeSheet(); restore(t); break;
        case 'ai-issues': aiIssues(t); break;
        case 'ai-story': aiStory(t); break;
        case 'ai-send': if (pendingAI) { const f = pendingAI; pendingAI = null; f(); } break;
        case 'prop-ok': applyProp(t); break;
        case 'st-synth': closeSheet(); gotoStage(t, 2); break;
        case 'st-story': closeSheet(); if (th.story.status === 'locked') toast('構成はもう確定している。新しい事実がなければ、そのまま作ろう'); else { gotoStage(t, 3); setTimeout(() => { const s = document.querySelector('.story'); s && s.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 120); } break;
        case 'st-finish': closeSheet(); setTimeout(() => finish(t), 280); break;
        case 'db': defense(); break;
        case 'db-next': dbQueue = [...document.querySelectorAll('#dbList input')].filter((c) => c.checked).map((c) => c.value); if (!dbQueue.length) return; dbStep(t); break;
        case 'db-next2': dbStep(t); break;
        case 'db-v': { const v = ($('dbIn') || {}).value; if (!v || !v.trim()) return; const i = th.actions.findIndex((x) => !x.done); th.actions.splice(i < 0 ? th.actions.length : i, 0, { id: uid(), type: 'VERIFY', title: v.trim(), iss: (current(th) || {}).id || null, done: false, doneAt: 0 }); ctx.save(); toast('確認タスクを計画の先頭に置いた'); dbStep(t); break; }
        case 'db-a': { const v = ($('dbIn') || {}).value; if (!v || !v.trim()) return; th.caps.push({ id: uid(), raw: v.trim(), at: Date.now(), type: '質問', iss: null, place: 'appendix' }); ctx.save(); toast('Appendixに置いた'); dbStep(t); break; }
        case 'consult': consult(t); break;
        case 'consult-go': consultGo(t); break;
        case 'cs-next': { if (!pendingNext) return; const i = th.actions.findIndex((x) => !x.done); th.actions.splice(i < 0 ? th.actions.length : i, 0, { id: uid(), ...pendingNext, iss: null, done: false, doneAt: 0 }); pendingNext = null; closeSheet(); done('次の行動にした'); break; }
      }
    });
    let pendingReopen = null;
    function completeAction(t, x) {
      const th = t.think; x.done = true; x.doneAt = Date.now();
      if (window.FX) { FX.sound.tick(); FX.haptic(10); }
      ctx.save(); ctx.refresh();
      const n = nextAction(th);
      if (x.type === 'VERIFY' && x.iss && iss(th, x.iss) && !locked(iss(th, x.iss))) toast('確認できた。分かったことで判断カードを更新できる');
      else toast(n ? `次：${n.title}` : '計画はすべて完了。完成判定へ');
      checkBreak(t);
    }
    function checkBreak(t) {
      const th = t.think;
      if (!th.broke && canMake(th)) { th.broke = true; ctx.save(); setTimeout(() => { clarity('BREAKTHROUGH', '突破した', '#3ee6b5'); ctx.refresh(); }, 900); }
    }

    // ---------- 入力 ----------
    document.addEventListener('input', (e) => {
      const el = e.target.closest('[data-cvf]'); if (!el) return;
      const t = ctx.curTask(); if (!t || !t.think || t.think.v !== 3) return;
      setField(t, el.dataset.cvf, el.value); saveSoon();
    });
    document.addEventListener('change', (e) => {
      const t = ctx.curTask(); if (!t || !t.think || t.think.v !== 3) return;
      const th = t.think, el = e.target;
      if (el.matches('[data-cvsel="assign"]')) {
        const c = th.caps.find((x) => x.id === el.dataset.id), v = el.value; if (!c || !v) return;
        if (v === '+new') { const i = newIssue(th, c.raw.replace(/[。.]$/, '') + (/[?？]$/.test(c.raw) ? '' : '？')); c.iss = i.id; }
        else if (v === 'appendix' || v === 'stock') { c.place = v; c.iss = null; }
        else c.iss = v;
        ctx.save(); if ($('sheet').classList.contains('show')) board(t); ctx.refresh(); return;
      }
      if (el.matches('[data-cvsel="merge"]')) {
        const from = iss(th, el.dataset.id), to = iss(th, el.value); if (!from || !to) return;
        if (locked(from)) { toast('判断を確定した問いは統合できない'); el.value = ''; return; }
        snap(th, '問いの統合');
        th.caps.forEach((c) => { if (c.iss === from.id) c.iss = to.id; });
        ['known', 'hypo', 'unknown'].forEach((k) => { if (from[k]) to[k] = [to[k], from[k]].filter(Boolean).join(' / '); });
        th.issues = th.issues.filter((i) => i !== from); th.issues.forEach((i) => { i.deps = (i.deps || []).filter((d) => d !== from.id); });
        if (th.active === from.id) th.active = to.id; th.ui.open = to.id;
        ctx.save(); ctx.refresh(); toast('統合した'); return;
      }
      if (el.matches('[data-cvchk="unv"]')) { const i = iss(th, el.dataset.id); if (i) { i.dec ||= blankDec(); i.dec.unverified = el.checked; ctx.save(); } }
    });
    document.addEventListener('keydown', (e) => {
      if (e.target.id === 'cvDump' && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); const b = document.querySelector('[data-cv="dump"]'); b && b.click(); }
    });

    // 作業画面に描いた後の配線
    function bind(t) {
      const f = $('capForm');
      if (f) f.addEventListener('submit', (e) => {
        e.preventDefault(); const inp = $('capInput'), v = inp.value.trim(); if (!v) return;
        const th = t.think; th.caps.push({ id: uid(), raw: v, at: Date.now(), type: null, iss: th.focus && iss(th, th.focus) ? th.focus : null, place: null });
        ctx.save(); inp.value = '';
        if (window.FX) { FX.sound.park(); FX.haptic(6); }
        const r = inp.getBoundingClientRect(); if (window.FX) FX.softGlow(r.left + r.width - 40, r.top + r.height / 2);
        toast('記録した。決めたことは変わらない。整理はボードからいつでも');
        const keep = document.activeElement === inp; ctx.refresh(); if (keep) setTimeout(() => $('capInput') && $('capInput').focus(), 0);
      });
      const af = $('actForm');
      if (af) af.addEventListener('submit', (e) => {
        e.preventDefault(); const v = $('actTitle').value.trim(); if (!v) return;
        t.think.actions.push({ id: uid(), type: $('actType').value, title: v, iss: null, done: false, doneAt: 0 }); ctx.save(); ctx.refresh();
        setTimeout(() => $('actTitle') && $('actTitle').focus(), 0);
      });
    }
    function tick(t) {
      const th = t && t.think; if (!th || th.v !== 3 || th.stage !== 1 || th.divNudged || !th.divAt || !th.caps.length) return;
      if (Date.now() - th.divAt > 5 * 60000) { th.divNudged = true; ctx.saveLocal(); const n = $('cvDivNudge'); if (n) n.classList.remove('hidden'); }
    }
    function chip(t) { const th = t.think; if (!th || th.v !== 3) return '思考'; return th.stage === 4 && canMake(th) ? '作る' : `思考 ${th.stage + 1}/5`; }

    return { migrate, init, mainHTML, dockHTML, commandHTML, bind, tick, chip, nextMove, finish, stuck, board, isV3: (t) => !!(t && t.think && t.think.v === 3) };
  };
})();
