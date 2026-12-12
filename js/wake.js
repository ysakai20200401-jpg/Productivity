/* GAME（切り替え / WAKE UP ENGINE v0.3 MVP）
   今の状態（頭を切り替えたい / 眠気がする）→ SMASH・WIPE / REACTION / BRAIN IGNITION / BODY BOOST / REST・NAP → REACTION / BRAIN IGNITION / BODY BOOST / REST・NAP → 状態確認 → 仕事に戻る
   作業状態の保存・ポモドーロの一時停止と再開は app.js 側（ctx.ret / ctx.leave）が受け持つ。 */
(function () {
  window.WakeEngine = function (ctx) {
    const $ = (id) => document.getElementById(id), esc = ctx.esc;
    const FX = window.FX || { sound: {}, haptic() {}, sparks() {}, ring() {} };
    const snd = (k, ...a) => { try { FX.sound[k] && FX.sound[k](...a); } catch (e) {} };
    const rnd = (a, b) => a + Math.random() * (b - a), ri = (a, b) => Math.floor(rnd(a, b + 1));
    const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = ri(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
    const root = () => $('wakeInner');
    const W = () => ctx.S().wake;
    const GN = { reaction: 'REACTION', brain: 'BRAIN IGNITION' };
    let game = null; // 実行中のゲーム { stop() }

    function stopGame() { if (game) { game.stop(); game = null; } }
    function mood(m) { document.body.dataset.mood = m; }
    function paint(html, cls) { const r = root(); r.className = 'inner wk ' + (cls || ''); r.innerHTML = html; $('wake').scrollTop = 0; }
    function timerNote() {
      const w = W(); if (!w || !w.snap) return '';
      return `<div class="wk-tnote">${w.snap.phase === 'break' ? 'リセットタイム' : 'ポモドーロ'}は <b>${mmss(w.snap.left)}</b> で止めてある。仕事に戻ると、ここから再開。</div>`;
    }
    function lastGame() { return ctx.S().wakeGame || 'reaction'; }
    function mark(k, v) { const w = W(); if (w) { w[k] = v; ctx.save(); } }

    // ---------- GAME：今、どんな状態？ → ゲームを選ぶ ----------
    function open() { stopGame(); ctx.show('wake'); mood('wake'); focusView(); }
    function resume(res) { stopGame(); ctx.show('wake'); mood('wake'); endView(res); }
    function focusView() {
      paint(`<div class="wk-k">GAME</div>
        <h2 class="wk-q display">今、どんな状態？</h2>
        <div class="wk-opts wk-two">
          <button class="wk-state st-switch" data-wk="switch"><i>⚡</i><b>頭を切り替えたい</b><small>モヤモヤ・行き詰まり・飽きた</small></button>
          <button class="wk-state st-sleepy" data-wk="sleepy"><i>💤</i><b>眠気がする</b><small>ぼんやり・まぶたが重い</small></button>
        </div>
        ${timerNote()}
        <div class="wk-sub"><button data-wk="ret">仕事に戻る</button></div>`);
    }
    function switchView() {
      mark('state', 'switch');
      const lg = ctx.S().lastGame;
      paint(`<div class="wk-k">GAME · 切り替え</div><h2 class="wk-q display">どれで切り替える？</h2>
        <div class="wk-opts">
          <button class="wk-opt ${lg !== 'wipe' ? 'cur' : ''}" data-wk="play" data-g="smash"><b>💥 SMASH</b><small>何も考えずに壊す（衝撃・発散）</small></button>
          <button class="wk-opt ${lg === 'wipe' ? 'cur' : ''}" data-wk="play" data-g="wipe"><b>🫧 WIPE</b><small>曇りを拭って晴らす（混乱 → 明快）</small></button>
          <button class="wk-opt" data-wk="g" data-g="brain"><b>🧮 BRAIN IGNITION</b><small>暗算して、数字を壊す・45秒</small></button>
        </div>
        <div class="wk-sub"><button data-wk="focus">← 戻る</button></div>`);
    }
    function sleepyView() {
      mark('state', 'sleepy');
      const w = W(), t = w && ctx.task(w.taskId);
      const recent = (ctx.S().wakeLog || []).filter((l) => l.taskId === (w && w.taskId) && l.state !== 'switch' && Date.now() - l.at < 45 * 60000).length;
      const hint = t && recent >= 2 && !t.wakeHinted;
      if (hint) { t.wakeHinted = true; ctx.save(); }
      const lg = lastGame();
      paint(`<div class="wk-k">GAME · WAKE UP</div><h2 class="wk-q display">どれで目を覚ます？</h2>
        <div class="wk-opts">
          <button class="wk-opt ${lg === 'reaction' ? 'cur' : ''}" data-wk="g" data-g="reaction"><b>👆 REACTION</b><small>光ったターゲットを押す・30秒</small></button>
          <button class="wk-opt ${lg === 'brain' ? 'cur' : ''}" data-wk="g" data-g="brain"><b>🧮 BRAIN IGNITION</b><small>暗算して、数字を壊す・45秒</small></button>
          <button class="wk-opt" data-wk="body"><b>🚶 BODY BOOST</b><small>立って軽く歩く・約3分</small></button>
          <button class="wk-opt wk-restopt" data-wk="rest"><b>😴 かなり眠い。休みたい</b><small>仮眠・休息へ</small></button>
        </div>
        <p class="wk-note">寝落ちしそう・睡眠不足のときは、ゲームより休息を優先して。</p>
        ${hint ? '<p class="wk-hint">この仕事で何度か眠気を感じているね。ゲームより、少し休むほうが合っているかも。</p>' : ''}
        <div class="wk-sub"><button data-wk="focus">← 戻る</button></div>`);
    }
    function startGame(g) {
      ctx.S().wakeGame = g; mark('mode', 'quick'); mark('game', g);
      stopGame(); mood('wake');
      game = g === 'brain' ? brain() : reaction();
    }

    // ---------- W01 REACTION ----------
    function reaction() {
      const DUR = 30000, N = 15, t0 = Date.now();
      let cur = -1, prev = -1, hits = 0, done = false; const tm = [];
      paint(`<div class="wk-ghud"><span class="wk-gn">REACTION</span><span class="wk-gt" id="wkT">0:30</span><button class="wk-x" data-wk="quit">終える</button></div>
        <div class="wk-ins">光ったターゲットを押せ！</div>
        <div class="wk-grid" id="wkGrid">${Array.from({ length: N }, (_, i) => `<button class="wk-cell" data-i="${i}" tabindex="-1" aria-label="ターゲット"><i></i></button>`).join('')}</div>
        <div class="wk-foot">スペースキーでも押せる。見逃しても大丈夫。</div>`, 'playing');
      const grid = $('wkGrid'), cells = [...grid.children];
      const later = (f, ms) => tm.push(setTimeout(f, ms));
      function spawn() {
        if (done) return;
        if (Date.now() - t0 > DUR - 1600) return; // 終了間際は出さない
        let i; do { i = ri(0, N - 1); } while (i === prev);
        prev = i; const c = cells[i];
        c.classList.add('pre');
        later(() => {
          if (done) return; c.classList.remove('pre'); c.classList.add('on'); cur = i;
          const me = i;
          later(() => { if (cur === me) { c.classList.remove('on'); cur = -1; later(spawn, rnd(300, 700)); } }, 1700);
        }, 180);
      }
      function hit() {
        if (cur < 0 || done) return;
        const c = cells[cur]; cur = -1; hits++;
        c.classList.remove('on'); c.classList.add('pop'); later(() => c.classList.remove('pop'), 320);
        const r = c.getBoundingClientRect();
        FX.sparks(r.left + r.width / 2, r.top + r.height / 2, 14, { speed: 10, confetti: 0.2 }); FX.ring(r.left + r.width / 2, r.top + r.height / 2, { max: 70, w: 4, decay: 0.07 });
        snd('pop'); FX.haptic(8);
        later(spawn, rnd(250, 550));
      }
      const onDown = (e) => { const c = e.target.closest('.wk-cell'); if (c && +c.dataset.i === cur) hit(); };
      const onKey = (e) => { if (e.code === 'Space' || e.key === 'Enter') { e.preventDefault(); hit(); } };
      grid.addEventListener('pointerdown', onDown); addEventListener('keydown', onKey);
      const iv = setInterval(() => {
        const left = DUR - (Date.now() - t0); const el = $('wkT'); if (el) el.textContent = mmss(left);
        if (left <= 0) finish();
      }, 200);
      later(spawn, 700);
      function stop() { done = true; clearInterval(iv); tm.forEach(clearTimeout); removeEventListener('keydown', onKey); }
      function finish() { if (done) return; stop(); game = null; snd('chime', 2); endView({ game: 'reaction', note: `${hits}回 押した` }); }
      return { stop };
    }

    // ---------- W05 BRAIN IGNITION ----------
    function makeQ(level) {
      let prompt, ans, type;
      const pickT = (arr) => arr[ri(0, arr.length - 1)];
      if (level === 'easy') {
        type = pickT(['add', 'sub']);
        if (type === 'add') { const a = ri(1, 9), b = ri(1, 9); prompt = `${a} + ${b}`; ans = a + b; }
        else { const a = ri(2, 9), b = ri(1, a); prompt = `${a} − ${b}`; ans = a - b; }
      } else {
        type = pickT(['add', 'sub', 'mul', 'div']);
        if (type === 'add') { const a = ri(11, 49), b = ri(5, 39); prompt = `${a} + ${b}`; ans = a + b; }
        else if (type === 'sub') { const a = ri(20, 99), b = ri(6, a - 5); prompt = `${a} − ${b}`; ans = a - b; }
        else if (type === 'mul') { const a = ri(2, 9), b = ri(2, 9); prompt = `${a} × ${b}`; ans = a * b; }
        else { const b = ri(2, 9), q = ri(2, 9); prompt = `${b * q} ÷ ${b}`; ans = q; }
      }
      // 正解の検証（生成した式を計算し直す）
      const chk = Function('"use strict";return (' + prompt.replace('−', '-').replace('×', '*').replace('÷', '/') + ')')();
      if (chk !== ans || !Number.isInteger(ans) || ans < 0) return makeQ(level);
      const opts = new Set([ans]); const spread = ans >= 20 ? 10 : 4; let guard = 0;
      while (opts.size < 4 && guard++ < 100) { const d = ans + ri(-spread, spread); if (d >= 0 && d !== ans) opts.add(d); }
      for (let d = 1; opts.size < 4; d++) opts.add(ans + d);
      return { type, level, prompt, ans, options: shuffle([...opts]) };
    }
    function brain() {
      const DUR = 45000, MAXQ = 12, t0 = Date.now();
      let qi = 0, q = null, locked = false, done = false, level = 'easy', streak = 0, miss = 0, correct = 0, skipped = 0; const tm = [];
      paint(`<div class="wk-ghud"><span class="wk-gn">BRAIN IGNITION</span><span class="wk-gt" id="wkT">0:45</span><button class="wk-x" data-wk="quit">終える</button></div>
        <div class="wk-qn" id="wkQn"></div>
        <div class="wk-prob display" id="wkProb"></div>
        <div class="wk-ans" id="wkAns">${[0, 1, 2, 3].map((i) => `<button class="wk-a" data-a="${i}"><span class="kb">${i + 1}</span><b></b></button>`).join('')}</div>
        <div class="wk-foot"><button class="linkbtn" data-wk="skip">スキップ</button> · 1〜4キーでも答えられる。間違えても大丈夫。</div>`, 'playing');
      const later = (f, ms) => tm.push(setTimeout(f, ms));
      const btns = [...$('wkAns').children];
      function next() {
        if (done) return;
        if (qi >= MAXQ || Date.now() - t0 >= DUR) return finish();
        if (qi >= 3 && level === 'easy' && streak >= 2) level = 'normal';
        q = makeQ(level); qi++; locked = false;
        $('wkQn').textContent = `${qi} / ${MAXQ}`;
        const p = $('wkProb'); p.className = 'wk-prob display'; p.textContent = q.prompt;
        btns.forEach((b, i) => { b.className = 'wk-a'; b.querySelector('b').textContent = q.options[i]; b.disabled = false; });
      }
      function answer(i) {
        if (locked || done || !q) return; locked = true;
        const ok = q.options[i] === q.ans, b = btns[i], p = $('wkProb');
        btns.forEach((x) => (x.disabled = true));
        if (ok) {
          correct++; streak++; miss = 0;
          b.classList.add('ok'); p.textContent = q.ans + '!'; p.classList.add('smash');
          const r = p.getBoundingClientRect();
          FX.sparks(r.left + r.width / 2, r.top + r.height / 2, 18 + Math.min(streak, 6) * 3, { speed: 12 + Math.min(streak, 6) }); snd('pop'); if (streak >= 3) snd('chime', Math.min(streak, 7)); FX.haptic(10);
          later(next, 650);
        } else {
          streak = 0; miss++; if (miss >= 2 && level !== 'easy') { level = 'easy'; miss = 0; }
          b.classList.add('ng'); btns[q.options.indexOf(q.ans)].classList.add('ok'); snd('soft');
          later(next, 1000);
        }
      }
      function skip() { if (locked || done) return; locked = true; skipped++; streak = 0; btns[q.options.indexOf(q.ans)].classList.add('ok'); later(next, 700); }
      const onClick = (e) => { const b = e.target.closest('.wk-a'); if (b) answer(+b.dataset.a); else if (e.target.closest('[data-wk="skip"]')) skip(); };
      const onKey = (e) => { const n = +e.key; if (n >= 1 && n <= 4) { e.preventDefault(); answer(n - 1); } };
      root().addEventListener('click', onClick); addEventListener('keydown', onKey);
      const iv = setInterval(() => { const left = DUR - (Date.now() - t0); const el = $('wkT'); if (el) el.textContent = mmss(left); if (left <= 0 && !locked) finish(); }, 200);
      next();
      function stop() { done = true; clearInterval(iv); tm.forEach(clearTimeout); removeEventListener('keydown', onKey); root().removeEventListener('click', onClick); }
      function finish() { if (done) return; stop(); game = null; snd('chime', 2); endView({ game: 'brain', note: `${qi}問 · ${correct}問 正解${skipped ? ` · ${skipped}問 スキップ` : ''}` }); }
      return { stop };
    }

    // ---------- W03 BODY BOOST ----------
    const FIG = {
      stand: '<circle cx="32" cy="12" r="6"/><path d="M32 18v22M32 26l-10 8M32 26l10 8M32 40l-7 16M32 40l7 16"/>',
      walk: '<circle cx="34" cy="11" r="6"/><path d="M33 17l-3 21M31 25l-10 5M31 25l11 2M30 38l-9 17M30 38l10 16"/>',
      arms: '<circle cx="32" cy="12" r="6"/><path d="M32 18v22M32 24l-14-8M32 24l14-8M32 40l-7 16M32 40l7 16"/>',
      seat: '<circle cx="28" cy="12" r="6"/><path d="M28 18v20h16v18M28 38l-4 18M16 40h32"/><path d="M28 25l12 4"/>',
    };
    const BODY = {
      stand: [
        { f: 'stand', k: '立つ', s: '安全な場所で、椅子からゆっくり立ち上がる', d: 20 },
        { f: 'walk', k: '歩く', s: '自分のペースで軽く歩く。画面は見なくていい', d: 130 },
        { f: 'arms', k: '肩・腕', s: '肩を回す、腕を軽く伸ばす（しなくてもいい）', d: 30 },
      ],
      seat: [
        { f: 'seat', k: '足踏み', s: '座ったまま、ゆっくり足踏み', d: 80 },
        { f: 'arms', k: '肩・腕', s: '肩を回す、腕を軽く上に伸ばす', d: 60 },
        { f: 'seat', k: '姿勢', s: '背すじを伸ばして、遠くを見る', d: 40 },
      ],
    };
    function body(variant = 'stand') {
      stopGame(); mark('mode', 'body'); mood('wake');
      const steps = BODY[variant], total = steps.reduce((n, s) => n + s.d, 0) * 1000, t0 = Date.now();
      let si = -1, done = false;
      paint(`<div class="wk-ghud"><span class="wk-gn">BODY BOOST</span><span class="wk-gt"></span><button class="wk-x" data-wk="quit">終える</button></div>
        <div class="wk-ins">CHARGE YOUR ENERGY</div>
        <div class="wk-steps">${steps.map((s, i) => `<div class="wk-step" data-s="${i}"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">${FIG[s.f]}</svg><b>${s.k}</b></div>`).join('')}</div>
        <div class="wk-now" id="wkNow"></div>
        <div class="wk-big display" id="wkBig"></div>
        <div class="wk-energy"><i id="wkBar"></i></div>
        <p class="wk-note">画面は見なくて大丈夫。区切りで音が鳴る。<br>めまい・痛み・息苦しさがあれば、すぐやめて休んで。</p>
        <div class="wk-sub">${variant === 'stand' ? '<button data-wk="seat">座ったままにする</button>' : '<button data-wk="body">立って歩くにする</button>'}<button data-wk="rest">休息にする</button></div>`, 'playing');
      const iv = setInterval(tick, 250); tick();
      function tick() {
        if (done) return;
        const el = Date.now() - t0; let acc = 0, i = 0;
        for (; i < steps.length; i++) { acc += steps[i].d * 1000; if (el < acc) break; }
        if (el >= total) return finish();
        if (i !== si) {
          si = i; if (i > 0) { snd('chime', i * 2); FX.haptic([15, 40, 15]); }
          root().querySelectorAll('.wk-step').forEach((s, j) => { s.classList.toggle('cur', j === i); s.classList.toggle('done', j < i); });
          $('wkNow').textContent = steps[i].s;
        }
        $('wkBig').textContent = mmss(total - el);
        $('wkBar').style.width = Math.min(100, (el / total) * 100) + '%';
      }
      function stop() { done = true; clearInterval(iv); }
      function finish() { if (done) return; stop(); game = null; snd('chime', 4); endView({ game: 'body', note: variant === 'seat' ? '座ったまま、身体を動かした' : '立って、身体を動かした' }); }
      game = { stop };
    }

    // ---------- REST / NAP ----------
    function restView() {
      stopGame(); mark('mode', W() && W().mode ? W().mode : 'rest'); mood('rest');
      paint(`<div class="wk-k">REST / NAP</div><h2 class="wk-q display">休もう。</h2>
        <p class="wk-lead">休むのも、ちゃんとした選択。</p>
        <div class="wk-cards">
          <div class="wk-card"><b>仮眠するなら 15〜20分</b><span>スマホや時計の<strong>標準アラーム</strong>を15〜20分後にセットしてから目を閉じる。<br>（このアプリからの通知は、画面ロック中に鳴る保証がない）</span></div>
          <div class="wk-card"><b>日中なら</b><span>明るい場所へ移る、水を飲む、少し外を見る。</span></div>
          <div class="wk-card"><b>かなり眠い・睡眠不足なら</b><span>今日は作業を終えて、しっかり眠るのもいい。</span></div>
        </div>
        ${timerNote()}
        <div class="wk-btns">
          <button class="btn" data-wk="end">休んだ。今の状態を確認する</button>
          <button class="btn quiet" data-wk="leave">一覧に戻る（このポモドーロは終える）</button>
        </div>
        <p class="wk-fine">強い眠気が続く・日中に意図せず眠ってしまう・生活に支障があるときは、医療機関に相談を。運転中や危険な作業中には使わないで。</p>`);
      mark('endReason', 'rest');
    }

    // ---------- SESSION END：今の状態はどう？ ----------
    function endView(res) {
      stopGame(); mood('wake');
      const w = W(); if (!w) return ctx.leave();
      if (res) { w.result = res; w.endReason = w.endReason || 'completed'; ctx.save(); }
      const info = ctx.info(w.taskId);
      paint(`<div class="wk-k">SESSION END</div>
        ${w.result && w.result.note ? `<div class="wk-res">${esc(w.result.note)}</div>` : ''}
        <h2 class="wk-q display">今の状態はどう？</h2>
        <div class="wk-opts">
          <div class="wk-back">
            <div class="wk-bk">${info ? `${esc(info.title)}${info.mission ? `<span>MISSION · ${esc(info.mission)}</span>` : ''}${info.next ? `<span>次の一手 · ${esc(info.next)}</span>` : ''}` : ''}</div>
            <button class="wk-main" data-wk="ret" data-s="ok"><b>仕事に戻れそう</b><small>${w.snap ? `タイマー ${mmss(w.snap.left)} から再開` : '元の画面に戻る'}</small></button>
          </div>
          ${w.state === 'switch' ? `<button class="wk-opt" data-wk="switch"><b>もう一回、切り替える</b><small>別のゲームをする</small></button>
          <button class="wk-opt" data-wk="sleepy"><b>実は眠い</b><small>目を覚ますゲーム・休息へ</small></button>` : `<button class="wk-opt" data-wk="drowsy"><b>まだ少し眠い</b><small>画面を離れて、少し休む</small></button>
          <button class="wk-opt" data-wk="rest" data-s="very"><b>かなり眠い・休みたい</b><small>仮眠・休息へ</small></button>`}
        </div>
        <p class="wk-note">答えなくてもいい。作業の状態とタイマーはそのまま保存してある。</p>`);
    }
    function drowsyView() {
      mark('after', 'drowsy'); mood('rest');
      paint(`<div class="wk-k">SESSION END</div><h2 class="wk-q display">少し、画面を離れよう。</h2>
        <div class="wk-cards">
          <div class="wk-card"><b>明るい場所へ</b><span>日中なら、窓の近くや外の光を見に行く。</span></div>
          <div class="wk-card"><b>短い休憩</b><span>水を飲む、伸びをする。戻ってきたら、一つだけやろう。</span></div>
        </div>
        ${timerNote()}
        <div class="wk-btns">
          <button class="btn" data-wk="ret">戻った。仕事に戻る</button>
          <button class="btn quiet" data-wk="rest">もっと休む</button>
        </div>`);
    }

    // ---------- 操作 ----------
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-wk]'); if (!b || !$('wake').contains(b) || !W()) return;
      const a = b.dataset.wk;
      switch (a) {
        case 'switch': switchView(); break;
        case 'sleepy': sleepyView(); break;
        case 'play': mark('mode', 'switch'); mark('game', b.dataset.g); stopGame(); ctx.play(b.dataset.g); break;
        case 'g': startGame(b.dataset.g); break;
        case 'focus': focusView(); break;
        case 'body': body('stand'); break;
        case 'seat': body('seat'); break;
        case 'rest': if (b.dataset.s) mark('after', b.dataset.s); restView(); break;
        case 'quit': stopGame(); mark('endReason', 'skipped'); endView(); break;
        case 'end': endView(); break;
        case 'drowsy': drowsyView(); break;
        case 'ret': if (b.dataset.s) mark('after', b.dataset.s); stopGame(); ctx.ret(); break;
        case 'leave': stopGame(); ctx.leave(); break;
      }
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden && game && W() && W().mode === 'quick') { stopGame(); mark('endReason', 'cancelled'); endView(); } });

    return { open, resume, stop: stopGame };
  };
})();
