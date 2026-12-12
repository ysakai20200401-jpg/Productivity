/* PLAN：書いた（話した）文章から、タスクをまとめて作る
   ① claude.ai で開いているとき：アプリ内の Claude（claude.use('sample')）。送る前に毎回確認し、返事からそのまま作る
   ② それ以外（GitHub Pages など）：AIなしで、文や「、」「あと」で区切って作る
   作ったあとは「元に戻す」で取り消せる。 */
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
    const fresh = () => ({ raw: '' });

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

    // ---------- 依頼文（AIがあるとき） ----------
    function todayStr() {
      const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}（${'日月火水木金土'[d.getDay()]}）`;
    }
    function prompt() {
      return `あなたはタスク整理を手伝う。次の自由記述から、今日〜明後日にやるタスクの一覧を作る。
規則：
- 書かれていない仕事を作らない。推測で予定を足さない。
- 1タスクは「動詞で終わる具体的な行動」で40字以内。1文に複数の仕事があれば分ける。
- day は 0=今日 1=明日 2=明後日。「明日」「◯日まで」などの記述から決め、書いていなければ 0。締切が先でも、着手すべき日を選ぶ。
- 30分以上かかりそうな大きいものだけ、missions に小さな行動を2〜4個入れる。それ以外は空配列。
- 質問はしない。曖昧なところは、書かれた言葉のままタスクにする。
- 並び順は、先にやるべきもの（締切が近い・他の前提になる）を上にする。
今日：${todayStr()}
JSONだけを返す。
{"tasks":[{"text":"タスク","day":0,"missions":["小さな行動"]}]}
自由記述：
${P.raw}`;
    }
    function parse(text) {
      const m = String(text || '').match(/\{[\s\S]*\}/);
      if (!m) return null;
      try {
        const j = JSON.parse(m[0]);
        const tasks = (Array.isArray(j.tasks) ? j.tasks : []).filter((t) => t && String(t.text || '').trim()).slice(0, 20).map((t) => ({
          text: String(t.text).trim().slice(0, 80), day: [0, 1, 2].includes(+t.day) ? +t.day : 0,
          missions: (Array.isArray(t.missions) ? t.missions : []).map((x) => String(x).trim().slice(0, 80)).filter(Boolean).slice(0, 5),
        }));
        return tasks.length ? tasks : null;
      } catch (e) { return null; }
    }

    // ---------- AIなしで分ける（GitHub Pages など） ----------
    // 文・改行・「、」「あと」「それと」などで区切り、「明日」「明後日」で日を振り分ける
    function localSplit(raw) {
      const out = [];
      String(raw).replace(/\r/g, '')
        .split(/[\n。．.！!？?]+|、?(?:あと|それと|それから|加えて|ついでに|あとは|次に)、?|、/)
        .map((s) => (s || '').replace(/^[\s・\-*●□☐✓\d.)、]+/, '').trim())
        .filter((s) => s.length >= 2)
        .forEach((s) => {
          let day = 0;
          if (/明後日|あさって/.test(s)) day = 2; else if (/明日|あした/.test(s)) day = 1;
          if (/今日中|今日まで|本日中/.test(s)) day = 0;
          const text = s.replace(/^(?:今日|本日|明日|あした|明後日|あさって)(?:は|に|中に|中|まで(?:に)?)?\s*/, '')
            .replace(/(?:しないと|しなきゃ|しなければ(?:いけない|ならない)?|したい(?:な)?|する予定|も?やる(?:こと)?)$/, (m) => (/したい/.test(m) ? 'する' : /やる/.test(m) ? 'やる' : 'する'))
            .replace(/(?:を)?して(?:おく)?$/, 'する').replace(/([えけせてねべめれげでぜ])たい$/, '$1る').replace(/(今日中|本日中)に/, '').replace(/\s+/g, ' ')
            .trim();
          if (text.length >= 2) out.push({ text: text.slice(0, 80), day, missions: [] });
        });
      return out.slice(0, 20);
    }

    // ---------- 画面 ----------
    function open() { if (!P) P = fresh(); write(); }
    function write() {
      ctx.sheet(`<div class="pl"><h2>AIとまとめて作る</h2>
        <p class="sub">やることを思いつくまま書く（話してもいい）。箇条書きでなくていい。「明日」なども、そのまま書けば振り分ける。</p>
        <div class="pl-rawbox"><textarea id="plRaw" class="pl-raw" rows="6" maxlength="1500" placeholder="例：明日までに提案書。あとA社に返信して、請求書も今日中。来週の会議の資料も少し進めたい">${esc(P.raw)}</textarea>
          ${SR ? '<button type="button" class="pl-mic" data-pl="mic" aria-label="話して入力"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span>話す</span></button>' : ''}</div>
        <div class="pl-live" id="plLive"></div>
        <div class="pl-acts"><button class="btn" data-pl="go">${AI ? 'AIでタスクにする<span class="ai-tag">AI</span>' : 'タスクにする'}</button></div>
        <p class="pl-fine">${AI ? 'Claude が文章を読んでタスクに分け、そのまま作る。送る前に一度だけ確認する。' : 'このブラウザでは AI を使わず、文や「、」「あと」で区切って作る。claude.ai 版なら Claude が整理する。'}${SR ? '' : '<br>スマホならキーボードのマイクで話して入力できる。'}</p></div>`);
      setTimeout(() => { const t = $('plRaw'); if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } }, 300);
    }
    function readRaw() { const t = $('plRaw'); if (t) P.raw = t.value.trim(); return P.raw; }
    function go() {
      micStop(); readRaw();
      if (!P.raw) { ctx.toast('先にやることを書こう'); return; }
      if (AI) return aiConfirm();
      const items = localSplit(P.raw);
      if (!items.length) { ctx.toast('タスクにできる言葉が見つからなかった'); return; }
      done(items);
    }
    function aiConfirm() {
      ctx.sheet(`<h2>Claudeに送ってタスクにする</h2><p class="sub">次の内容をClaudeに送り、返ってきたタスクをそのまま作る（あとで「元に戻す」もできる）。</p>
        <div class="send-list"><div>・あなたが書いた文章（${P.raw.length}文字）</div><div>・今日の日付</div></div>
        <p class="sub">業務の秘密や個人情報が入っているなら、「AIを使わずに作る」で端末の中だけで分けられる。</p>
        <div style="display:flex;flex-direction:column;gap:8px"><button class="btn" data-pl="send">送って作る</button><button class="btn quiet" data-pl="local">AIを使わずに作る</button><button class="btn quiet" data-pl="back">書いた文章に戻る</button></div>`);
    }
    async function aiRun() {
      ctx.sheet('<h2>タスクにしています…</h2><p class="sub">数秒〜数十秒かかる。</p><div class="ai-wait"><i></i><i></i><i></i></div>');
      try {
        const r = await AI(prompt(), { modelTier: 'default' });
        const items = parse(r && r.text);
        if (!items) throw { code: 'parse' };
        done(items);
      } catch (e) {
        const msg = e && e.code === 'rate_limited' ? '混み合っている。少し時間をおいてから試して。' : e && e.code === 'not_granted' ? 'AIの利用が許可されていない。' : 'うまくいかなかった。';
        ctx.sheet(`<h2>AIが使えなかった</h2><p class="sub">${msg}書いた文章は残っている。</p>
          <div style="display:flex;flex-direction:column;gap:8px"><button class="btn" data-pl="local">AIを使わずに作る</button><button class="btn quiet" data-pl="back">書いた文章に戻る</button></div>`);
      }
    }
    function done(items) { ctx.create(items); P = null; ctx.closeSheet(); }

    // ---------- 操作 ----------
    document.addEventListener('click', (e) => {
      if (!P || !e.target.closest('#sheet')) return;
      const b = e.target.closest('[data-pl]'); if (!b) return;
      switch (b.dataset.pl) {
        case 'mic': if (listening) micStop(); else micStart(); break;
        case 'go': go(); break;
        case 'send': if (AI) aiRun(); break;
        case 'local': { const items = localSplit(P.raw); if (items.length) done(items); else { ctx.toast('タスクにできる言葉が見つからなかった'); write(); } break; }
        case 'back': write(); break;
      }
    });
    // 書いている途中で閉じても、文章は残す
    document.addEventListener('input', (e) => { if (P && e.target.id === 'plRaw') P.raw = e.target.value; });

    return { open, hasAI: () => !!AI, split: localSplit };
  };
})();
