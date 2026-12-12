/* PLAN：AIと話して、タスクをまとめて作る
   ① claude.ai で開いているとき：アプリ内の AI（claude.use('sample')）。送る前に毎回確認する
   ② それ以外（GitHub Pages など）：依頼文をコピー → 好きなチャットAIに貼る → 返事を貼り戻す
   どちらも最後は「案」を一覧で確かめてから作る。 */
(function () {
  window.PlanEngine = function (ctx) {
    const $ = (id) => document.getElementById(id), esc = ctx.esc;
    const DAYS = ['今日', '明日', '明後日'];
    let AI = null;
    if (window.claude && typeof window.claude.use === 'function') {
      window.claude.use('sample').then((s) => { AI = s || null; }).catch(() => {});
    }
    // 会話の状態（シートを閉じても、開き直せば続きから）
    let P = null;
    const fresh = () => ({ raw: '', qa: [], questions: [], items: null, rounds: 0 });

    // ---------- 音声入力（Web Speech API：無料。Chrome は音声を Google の認識サーバーで文字にする） ----------
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
    let rec = null, listening = false, restarts = 0;
    function micUI() {
      const b = document.querySelector('.pl-mic'); if (b) { b.classList.toggle('on', listening); b.querySelector('span').textContent = listening ? '止める' : '話す'; }
      const l = $('plLive'); if (l && !listening) l.textContent = '';
    }
    function appendText(t) {
      const ta = $('plRaw'); if (!ta || !t) return;
      const cur = ta.value.replace(/\s+$/, '');
      ta.value = (cur ? cur + (/[。、！？!?.,\n]$/.test(cur) ? '' : '。') : '') + t.trim();
      P.raw = ta.value; ta.scrollTop = ta.scrollHeight;
    }
    function micStart() {
      if (!SR || listening) return;
      try {
        rec = new SR(); rec.lang = 'ja-JP'; rec.continuous = true; rec.interimResults = true;
        rec.onresult = (e) => {
          let interim = '';
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const r = e.results[i];
            if (r.isFinal) appendText(r[0].transcript); else interim += r[0].transcript;
          }
          const l = $('plLive'); if (l) l.textContent = interim ? '… ' + interim : '聞いています…';
        };
        rec.onerror = (e) => {
          listening = false; micUI();
          if (e.error === 'not-allowed' || e.error === 'service-not-allowed') ctx.toast('マイクが使えない。スマホならキーボードのマイクでも話せる');
          else if (e.error === 'no-speech') ctx.toast('声が聞こえなかった。もう一度「話す」を押して');
          else if (e.error !== 'aborted') ctx.toast('音声入力が止まった。もう一度「話す」を押して');
        };
        rec.onend = () => {
          // 途中で切れたら（Safari など）数回だけつなぎ直す
          if (listening && restarts < 3 && $('plRaw')) { restarts++; try { rec.start(); return; } catch (x) {} }
          listening = false; micUI();
        };
        rec.start(); listening = true; restarts = 0; micUI();
        const l = $('plLive'); if (l) l.textContent = '聞いています…';
      } catch (e) { listening = false; micUI(); ctx.toast('音声入力を始められなかった'); }
    }
    function micStop() { listening = false; if (rec) { try { rec.stop(); } catch (e) {} } micUI(); }
    // シートを閉じた・画面が変わったら止める
    new MutationObserver(() => { if (listening && !$('plRaw')) micStop(); }).observe(document.body, { childList: true, subtree: true });

    // ---------- 依頼文 ----------
    function todayStr() {
      const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}（${'日月火水木金土'[d.getDay()]}）`;
    }
    function prompt(forChat) {
      return `あなたはタスク整理を手伝う。次の自由記述から、今日〜明後日にやるタスクの一覧を作る。
規則：
- 書かれていない仕事を作らない。推測で予定を足さない。
- 1タスクは「動詞で終わる具体的な行動」で40字以内。1文に複数の仕事があれば分ける。
- day は 0=今日 1=明日 2=明後日。「明日」「◯日まで」などの記述から決め、書いていなければ 0。締切が先でも、着手すべき日を選ぶ。
- 30分以上かかりそうな大きいものだけ、missions に小さな行動を2〜4個入れる。それ以外は空配列。
- 本当に決められない点があるときだけ、questions に短い質問を最大2個。なければ空配列。${P.rounds >= 2 ? '今回は質問しない（空配列）。' : ''}
- 並び順は、先にやるべきもの（締切が近い・他の前提になる）を上にする。
今日：${todayStr()}
${P.qa.length ? `これまでの質問と回答：\n${P.qa.map((x) => `Q：${x.q}\nA：${x.a || '（回答なし）'}`).join('\n')}\n` : ''}${forChat ? 'JSONだけを、```json のコードブロックで返して。説明は不要。' : 'JSONだけを返す。'}
{"tasks":[{"text":"タスク","day":0,"missions":["小さな行動"]}],"questions":["質問"]}
自由記述：
${P.raw}`;
    }
    // ---------- 返事を読む（JSON / だめなら1行1タスク） ----------
    function parse(text) {
      const s = String(text || '');
      const m = s.match(/\{[\s\S]*\}/);
      if (m) {
        try {
          const j = JSON.parse(m[0]);
          const tasks = (Array.isArray(j.tasks) ? j.tasks : []).filter((t) => t && String(t.text || '').trim()).slice(0, 20).map((t) => ({
            on: true, text: String(t.text).trim().slice(0, 80), day: [0, 1, 2].includes(+t.day) ? +t.day : 0,
            missions: (Array.isArray(t.missions) ? t.missions : []).map((x) => String(x).trim().slice(0, 80)).filter(Boolean).slice(0, 5),
          }));
          tasks.forEach((t) => (t.split = t.missions.length > 0));
          const questions = (Array.isArray(j.questions) ? j.questions : []).map((q) => String(q).trim()).filter(Boolean).slice(0, 2);
          if (tasks.length) return { tasks, questions };
        } catch (e) {}
      }
      const lines = s.split(/\n/).map((l) => l.replace(/^[\s・\-*●□☐✓\d.)、]+/, '').replace(/[`#]/g, '').trim()).filter((l) => l && l.length <= 80);
      if (!lines.length) return null;
      return { tasks: lines.slice(0, 20).map((text) => ({ on: true, text, day: 0, missions: [], split: false })), questions: [] };
    }

    // ---------- 画面 ----------
    function open() {
      if (!P) P = fresh();
      if (P.items) return review();
      write();
    }
    function write() {
      ctx.sheet(`<div class="pl"><h2>AIとまとめて作る</h2>
        <p class="sub">やることを思いつくまま書く。箇条書きでなくていい。締切や「明日」なども、そのまま書けば振り分ける。</p>
        <div class="pl-rawbox"><textarea id="plRaw" class="pl-raw" rows="6" maxlength="1500" placeholder="例：明日までに提案書。あとA社に返信して、請求書も今日中。来週の会議の資料も少し進めたい">${esc(P.raw)}</textarea>
          ${SR ? '<button type="button" class="pl-mic" data-pl="mic" aria-label="話して入力"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span>話す</span></button>' : ''}</div>
        <div class="pl-live" id="plLive"></div>
        ${SR ? '' : '<p class="pl-fine">このブラウザはアプリ内の音声入力に対応していない。スマホならキーボードのマイクボタンで話して入力できる。</p>'}
        <div class="pl-acts">
          ${AI ? '<button class="btn" data-pl="ai">AIに整理してもらう<span class="ai-tag">AI</span></button>' : ''}
          <button class="btn ${AI ? 'quiet' : ''}" data-pl="copy">${AI ? '自分のチャットAIで整理する' : '依頼文をコピーして、チャットAIに貼る'}</button>
        </div>
        <p class="pl-fine">${AI ? 'AIに送るのは、確認してからだけ。' : 'ChatGPT・Claude・Gemini など、ふだん使っているチャットAIでOK。このアプリから外には何も送らない。'}</p></div>`);
      setTimeout(() => { const t = $('plRaw'); if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } }, 300);
    }
    function readRaw() { const t = $('plRaw'); if (t) P.raw = t.value.trim(); return P.raw; }

    // ① アプリ内 AI
    function aiSend() {
      if (!P.raw) { ctx.toast('先にやることを書こう'); return; }
      const what = [`あなたが書いた文章（${P.raw.length}文字）`, ...(P.qa.length ? [`質問への回答 ${P.qa.filter((x) => x.a).length}件`] : []), '今日の日付'];
      ctx.sheet(`<h2>Claudeに送って整理してもらう</h2><p class="sub">次の内容をClaudeに送る。送るのはこの操作のときだけ。結果は案で、作るかはあなたが決める。</p>
        <div class="send-list">${what.map((w) => `<div>・${esc(w)}</div>`).join('')}</div>
        <p class="sub">業務の秘密や個人情報が入っているなら、送らずに「自分のチャットAI」か手で作れる。</p>
        <div style="display:flex;flex-direction:column;gap:8px"><button class="btn" data-pl="send">送る</button><button class="btn quiet" data-pl="back">送らない</button></div>`);
    }
    async function aiRun() {
      ctx.sheet('<h2>整理しています…</h2><p class="sub">数秒〜数十秒かかる。</p><div class="ai-wait"><i></i><i></i><i></i></div>');
      try {
        const r = await AI(prompt(false), { modelTier: 'default' });
        const res = parse(r && r.text);
        if (!res) throw { code: 'parse' };
        take(res);
      } catch (e) {
        const msg = e && e.code === 'rate_limited' ? '混み合っている。少し時間をおいてから試して。' : e && e.code === 'not_granted' ? 'AIの利用が許可されていない。' : 'うまくいかなかった。';
        ctx.sheet(`<h2>AIが使えなかった</h2><p class="sub">${msg}書いた文章は残っている。自分のチャットAIでも整理できる。</p>
          <div style="display:flex;flex-direction:column;gap:8px"><button class="btn" data-pl="copy">自分のチャットAIで整理する</button><button class="btn quiet" data-pl="back">書いた文章に戻る</button></div>`);
      }
    }
    // ② コピー＆ペースト
    async function copyFlow() {
      if (!P.raw) { ctx.toast('先にやることを書こう'); return; }
      const text = prompt(true);
      let copied = false;
      try { await navigator.clipboard.writeText(text); copied = true; } catch (e) {}
      ctx.sheet(`<div class="pl"><h2>チャットAIに貼る</h2>
        <ol class="pl-steps">
          <li>${copied ? '<b>依頼文をコピーした。</b>' : '下の依頼文を<b>全部コピー</b>する。'}</li>
          <li>ChatGPT・Claude・Gemini などに貼って送る。</li>
          <li>返ってきた答えを<b>まるごとコピー</b>して、下に貼る。</li>
        </ol>
        <details class="pl-prompt" ${copied ? '' : 'open'}><summary>依頼文を見る・コピーし直す</summary><textarea id="plPrompt" readonly rows="6">${esc(text)}</textarea><button class="btn quiet small" data-pl="recopy">コピーする</button></details>
        <textarea id="plPaste" class="pl-raw" rows="5" placeholder="ここにAIの答えを貼る"></textarea>
        <div class="pl-acts"><button class="btn" data-pl="paste">読み込む</button><button class="btn quiet" data-pl="back">書いた文章に戻る</button></div></div>`);
    }
    function pasteIn() {
      const v = ($('plPaste') || {}).value || '';
      if (!v.trim()) { ctx.toast('AIの答えを貼ろう'); return; }
      const res = parse(v);
      if (!res) { ctx.toast('読み取れなかった。答えをまるごと貼ってみて'); return; }
      P.via = 'paste'; take(res);
    }
    function take(res) {
      P.items = res.tasks; P.questions = P.rounds < 2 ? res.questions : []; P.rounds++;
      review();
    }

    // ---------- 案を確かめる ----------
    function review() {
      const it = P.items, n = it.filter((x) => x.on).length;
      ctx.sheet(`<div class="pl"><h2>この内容で作る？</h2>
        <p class="sub">外したいものはチェックを外す。名前と日にちは直せる。</p>
        ${P.questions.length ? `<div class="pl-qs"><b>AIからの確認</b><small>答えると、より合った案に作り直す（答えなくてもいい）</small>
          ${P.questions.map((q, i) => `<label>${esc(q)}<input class="pl-qa" data-i="${i}" maxlength="200" placeholder="答え（任意）"></label>`).join('')}
          <button class="btn quiet small" data-pl="${P.via === 'paste' ? 'answer-copy' : 'answer'}">答えて作り直す</button></div>` : ''}
        <div class="pl-list">${it.map((t, i) => `<div class="pl-row ${t.on ? '' : 'off'}" data-i="${i}">
          <label class="pl-ck"><input type="checkbox" data-pli="on" ${t.on ? 'checked' : ''}><i></i></label>
          <div class="pl-main">
            <input class="pl-text" data-pli="text" value="${esc(t.text)}" maxlength="80">
            <div class="pl-meta"><span class="pl-days">${DAYS.map((d, k) => `<button class="${t.day === k ? 'on' : ''}" data-pld="${k}">${d}</button>`).join('')}</span>
            ${t.missions.length ? `<label class="pl-split"><input type="checkbox" data-pli="split" ${t.split ? 'checked' : ''}>ミッションに分けて作る</label>` : ''}</div>
            ${t.missions.length ? `<ul class="pl-ms ${t.split ? '' : 'off'}">${t.missions.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}
          </div></div>`).join('')}</div>
        <div class="pl-acts"><button class="btn" data-pl="make" ${n ? '' : 'disabled'}>${n}個 作る</button>
          <button class="btn quiet" data-pl="back">書いた文章に戻る</button></div></div>`);
    }
    function readQA() {
      document.querySelectorAll('.pl-qa').forEach((x) => { const q = P.questions[+x.dataset.i]; if (q) P.qa.push({ q, a: x.value.trim() }); });
      P.questions = [];
    }
    function make() {
      const items = P.items.filter((t) => t.on && t.text.trim());
      if (!items.length) return;
      ctx.create(items.map((t) => ({ text: t.text.trim(), day: t.day, missions: t.split ? t.missions : [] })));
      P = null; ctx.closeSheet();
    }

    // ---------- 操作 ----------
    document.addEventListener('click', (e) => {
      if (!P || !e.target.closest('#sheet')) return;
      const b = e.target.closest('[data-pl]'), d = e.target.closest('[data-pld]');
      if (d) { const row = d.closest('.pl-row'), t = P.items[+row.dataset.i]; t.day = +d.dataset.pld; row.querySelectorAll('[data-pld]').forEach((x) => x.classList.toggle('on', x === d)); return; }
      if (!b) return;
      switch (b.dataset.pl) {
        case 'mic': if (listening) micStop(); else micStart(); break;
        case 'ai': micStop(); readRaw(); aiSend(); break;
        case 'copy': micStop(); readRaw(); P.via = 'paste'; copyFlow(); break;
        case 'send': if (AI) aiRun(); break;
        case 'back': P.items = null; P.questions = []; write(); break;
        case 'recopy': { const t = $('plPrompt'); t.select(); navigator.clipboard.writeText(t.value).then(() => ctx.toast('コピーした'), () => { try { document.execCommand('copy'); ctx.toast('コピーした'); } catch (x) {} }); break; }
        case 'paste': pasteIn(); break;
        case 'answer': readQA(); aiSend(); break;
        case 'answer-copy': readQA(); copyFlow(); break;
        case 'make': make(); break;
      }
    });
    document.addEventListener('input', (e) => {
      if (!P || !P.items || !e.target.closest('#sheet')) return;
      const el = e.target.closest('[data-pli]'); if (!el) return;
      const row = el.closest('.pl-row'), t = P.items[+row.dataset.i];
      if (el.dataset.pli === 'text') t.text = el.value;
      else if (el.dataset.pli === 'on') { t.on = el.checked; row.classList.toggle('off', !t.on); const n = P.items.filter((x) => x.on).length, mk = document.querySelector('[data-pl="make"]'); if (mk) { mk.textContent = `${n}個 作る`; mk.disabled = !n; } }
      else if (el.dataset.pli === 'split') { t.split = el.checked; const ul = row.querySelector('.pl-ms'); if (ul) ul.classList.toggle('off', !t.split); }
    });
    // 書いている途中で閉じても、文章は残す
    document.addEventListener('input', (e) => { if (P && e.target.id === 'plRaw') P.raw = e.target.value; });

    return { open, hasAI: () => !!AI };
  };
})();
