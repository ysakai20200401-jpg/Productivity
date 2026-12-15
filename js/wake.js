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
    const GN = { reaction: 'REACTION', brain: 'BRAIN IGNITION', switch: 'SWITCH', rhythm: 'RHYTHM RUSH', trace: 'TRACE', mindful: 'MINDFUL 1分', mix: 'QUICK MIX', homerun: 'HOME RUN', chicken: 'CHICKEN DASH', power: 'POWER SMASH', bullseye: 'BULLSEYE', shot: 'PERFECT SHOT', landing: 'PERFECT LANDING' };
    const AR = () => window.Arcade;
    const AS = () => (ctx.S().arcade ||= { diff: 'easy', chickenMode: 'brake', twoTap: false, guide: false, brainHard: false });
    const retLabel = () => (W() && W().from === 'list' ? '一覧に戻る' : '仕事に戻る');
    let course = null; // FULL RUSH の進行 { steps, i, judge }
    let game = null; // 実行中のゲーム { stop() }

    function stopGame() { if (game) { game.stop(); game = null; } }
    function mood(m) { document.body.dataset.mood = m; }
    function paint(html, cls) { const r = root(); r.className = 'inner wk ' + (cls || ''); r.innerHTML = (course ? courseBar() : '') + html; $('wake').scrollTop = 0; }
    // ゲームが終わったら：FULL RUSH 中なら次のステージへ、そうでなければ SESSION END
    function gameDone(res) { game = null; if (course && res) return courseNext(res); endView(res); }
    function timerNote() {
      const w = W(); if (!w || !w.snap) return '';
      return `<div class="wk-tnote">${w.snap.phase === 'break' ? 'リセットタイム' : 'ポモドーロ'}は <b>${mmss(w.snap.left)}</b> で止めてある。仕事に戻ると、ここから再開。</div>`;
    }
    // GAME のメニュー画面の左上：一覧（または仕事）に戻る
    const topBar = () => `<div class="bar wk-top"><button class="back" data-wk="ret">← ${retLabel()}</button></div>`;
    function lastGame() { return ctx.S().wakeGame || 'reaction'; }
    function mark(k, v) { const w = W(); if (w) { w[k] = v; ctx.save(); } }

    // ---------- GAME：今、どんな状態？ → ゲームを選ぶ ----------
    function open() { stopGame(); ctx.show('wake'); mood('wake'); focusView(); }
    function resume(res) { stopGame(); ctx.show('wake'); mood('wake'); endView(res); }
    function focusView() {
      paint(`${topBar()}<div class="wk-k">GAME</div>
        <h2 class="wk-q display">今、どんな状態？</h2>
        <div class="wk-opts wk-two">
          <button class="wk-state st-switch" data-wk="switch"><i>⚡</i><b>頭を切り替えたい</b><small>モヤモヤ・行き詰まり・飽きた</small></button>
          <button class="wk-state st-sleepy" data-wk="sleepy"><i>💤</i><b>眠気がする</b><small>ぼんやり・まぶたが重い</small></button>
        </div>
        ${timerNote()}`);
    }
    function switchView() {
      mark('state', 'switch');
      const lg = ctx.S().lastGame;
      paint(`${topBar()}<div class="wk-k">GAME · 切り替え</div><h2 class="wk-q display">どれで切り替える？</h2>
        <div class="wk-opts">
          <button class="wk-opt ${lg !== 'wipe' ? 'cur' : ''}" data-wk="play" data-g="smash"><b>💥 SMASH</b><small>何も考えずに壊す（衝撃・発散）</small></button>
          <button class="wk-opt ${lg === 'wipe' ? 'cur' : ''}" data-wk="play" data-g="wipe"><b>🫧 WIPE</b><small>曇りを拭って晴らす（混乱 → 明快）</small></button>
          <button class="wk-opt" data-wk="g" data-g="switch"><b>🔀 SWITCH</b><small>形・色・向きを瞬間で見分ける・25秒</small></button>
          <button class="wk-opt" data-wk="g" data-g="brain"><b>🧮 BRAIN IGNITION</b><small>暗算して、数字を壊す・45秒</small></button>
          <button class="wk-opt" data-wk="g" data-g="rhythm"><b>🥁 RHYTHM RUSH</b><small>曲に合わせて4レーンをタップ・約40秒</small></button>
          <button class="wk-opt" data-wk="g" data-g="trace"><b>〰️ TRACE</b><small>光の道をゆっくりなぞる・約40秒</small></button>
          <button class="wk-opt" data-wk="g" data-g="mindful"><b>🍃 MINDFUL 1分</b><small>声のガイドで呼吸に戻る・目を閉じてもいい・1分</small></button>
          <button class="wk-opt wk-arc" data-wk="arcade"><b>🕹 ARCADE（6種）</b><small>HOME RUN・CHICKEN DASH・POWER SMASH ほか</small></button>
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
      paint(`${topBar()}<div class="wk-k">GAME · WAKE UP</div><h2 class="wk-q display">どれで目を覚ます？</h2>
        <div class="wk-opts">
          <button class="wk-opt ${lg === 'reaction' ? 'cur' : ''}" data-wk="g" data-g="reaction"><b>👆 REACTION</b><small>光ったターゲットを押す・30秒</small></button>
          <button class="wk-opt ${lg === 'switch' ? 'cur' : ''}" data-wk="g" data-g="switch"><b>🔀 SWITCH</b><small>形・色・向きを瞬間で見分ける・25秒</small></button>
          <button class="wk-opt ${lg === 'brain' ? 'cur' : ''}" data-wk="g" data-g="brain"><b>🧮 BRAIN IGNITION</b><small>暗算して、数字を壊す・45秒</small></button>
          <button class="wk-opt ${lg === 'rhythm' ? 'cur' : ''}" data-wk="g" data-g="rhythm"><b>🥁 RHYTHM RUSH</b><small>曲に合わせて4レーンをタップ・約40秒</small></button>
          <button class="wk-opt wk-arc" data-wk="arcade"><b>🕹 ARCADE（6種）</b><small>HOME RUN・CHICKEN DASH・POWER SMASH ほか</small></button>
          <button class="wk-opt" data-wk="body"><b>🚶 BODY BOOST</b><small>立って軽く歩く・約3分</small></button>
          <button class="wk-opt" data-wk="rush"><b>🏁 FULL RUSH</b><small>BODY BOOST → REACTION → BRAIN → RETURN・約4分</small></button>
          <button class="wk-opt wk-restopt" data-wk="rest"><b>😴 かなり眠い。休みたい</b><small>仮眠・休息へ</small></button>
        </div>
        <p class="wk-note">寝落ちしそう・睡眠不足のときは、ゲームより休息を優先して。</p>
        ${hint ? '<p class="wk-hint">この仕事で何度か眠気を感じているね。ゲームより、少し休むほうが合っているかも。</p>' : ''}
        <div class="wk-sub"><button data-wk="focus">← 戻る</button></div>`);
    }
    function startGame(g) {
      ctx.S().wakeGame = g; if (!course) mark('mode', 'quick'); mark('game', g);
      stopGame(); mood('wake');
      const A = AR();
      if (A && (A.GAMES[g] || g === 'mix')) { // WAKE UP ARCADE
        const cf = AS(), learned = ctx.S().arcadeLearned || [];
        const ids = g === 'mix' ? shuffle(learned.slice()).slice(0, Math.min(5, Math.max(3, learned.length))) : [g];
        paint('', 'playing');
        game = A.run({ root: root(), ids, mix: g === 'mix', cfg: cf, capMs: course ? 30000 : 45000, FX, onDone: (r) => {
          if (g !== 'mix' && r.reason !== 'quit' && !/^遊んだ/.test(r.note)) { const L = (ctx.S().arcadeLearned ||= []); if (!L.includes(g)) { L.push(g); ctx.save(); } }
          gameDone({ game: r.game, note: `${GN[r.game] || ''} ${r.note}`.trim() });
        } });
        return;
      }
      if (g === 'trace' && A) { paint('', 'playing'); game = A.trace({ root: root(), FX, onDone: (r) => gameDone(r) }); return; }
      game = ({ brain: () => brain(), switch: sw, rhythm, reaction, mindful })[g]();
    }

    // ---------- GAME CENTER：WAKE UP ARCADE ----------
    function arcadeView() {
      const A = AR(); if (!A) return;
      const cf = AS(), learned = ctx.S().arcadeLearned || [], lg = ctx.S().wakeGame;
      const T = { homerun: '8球・約30秒', chicken: '5回・約20秒', power: '5回・約20秒', bullseye: '5回・約20秒', shot: '5回・約30秒', landing: '5回・約25秒' };
      const IC = { homerun: '⚾', chicken: '🏎', power: '🔨', bullseye: '🎯', shot: '⛳', landing: '🦘' };
      const seg = (k, v, label) => `<button class="${cf[k] === v ? 'on' : ''}" data-wk="acfg" data-k="${k}" data-v="${v}">${label}</button>`;
      paint(`${topBar()}<div class="wk-k">GAME CENTER · ARCADE</div><h2 class="wk-q display">ONE MORE ROUND.</h2>
        <div class="wk-opts">${A.ids.map((id) => { const G = A.GAMES[id]; return `<button class="wk-opt ${lg === id ? 'cur' : ''}" data-wk="g" data-g="${id}"><b>${IC[id]} ${G.name}</b><small>${G.ins} ${G.line}・${T[id]}・${id === 'landing' && cf.twoTap ? '2タップ' : id === 'chicken' && cf.chickenMode === 'charge' ? '長押し' : G.input}</small></button>`; }).join('')}
          <button class="wk-opt" data-wk="g" data-g="mix" ${learned.length >= 3 ? '' : 'disabled'}><b>🎲 QUICK MIX</b><small>${learned.length >= 3 ? `遊んだことのある ${learned.length}種から、1ラウンドずつ切り替え・最大45秒` : `3種類以上遊ぶと使える（いま ${learned.length}種）`}</small></button>
        </div>
        <div class="wk-cfg">
          <div><span>難易度</span><span class="seg">${seg('diff', 'easy', 'EASY')}${seg('diff', 'normal', 'NORMAL')}</span></div>
          <div><span>CHICKEN DASH</span><span class="seg">${seg('chickenMode', 'brake', 'BRAKE')}${seg('chickenMode', 'charge', 'CHARGE')}</span></div>
          <div><span>PERFECT LANDING の操作</span><span class="seg">${seg('twoTap', false, '長押し')}${seg('twoTap', true, '2タップ')}</span></div>
          <div><span>ガイド（停止予測・軌道など）</span><span class="seg">${seg('guide', false, '最初だけ')}${seg('guide', true, 'いつも')}</span></div>
          <div><span>BRAIN IGNITION</span><span class="seg">${seg('brainHard', false, 'NORMALまで')}${seg('brainHard', true, 'HARDも')}</span></div>
        </div>
        <p class="wk-note">失敗してもペナルティはない。もう一度遊ぶときは、ここから選ぶ。</p>
        <div class="wk-sub"><button data-wk="${W() && W().state === 'switch' ? 'switch' : 'sleepy'}">← 戻る</button></div>`);
    }

    // ---------- FULL RUSH（WAKE UP RUSH）＋ WORLD IGNITION ----------
    const STG = [['boot', 'BOOT'], ['react', 'REACT'], ['ignite', 'IGNITE'], ['return', 'RETURN']];
    function courseBar() { const i = course.i; return `<div class="rush-bar">${STG.map(([k, n], j) => `<span class="${j < i ? 'done' : j === i ? 'cur' : ''}">${n}</span>`).join('<i></i>')}</div>`; }
    function setStage(k) { const el = $('wake'); if (k) el.dataset.stage = k; else delete el.dataset.stage; }
    function rushIntro() {
      const j = AS().rushJudge || 'brain';
      paint(`<div class="wk-k">FULL RUSH · WAKE UP RUSH</div><h2 class="wk-q display">4分で、身体から起こす。</h2>
        <div class="rush-steps"><div><b>BOOT</b>BODY BOOST · 立って軽く歩く 3分</div><div><b>REACT</b>REACTION · 座って 30秒</div><div><b>IGNITE</b>${j === 'switch' ? 'SWITCH · 25秒' : 'BRAIN IGNITION · 30秒'}</div><div><b>RETURN</b>仕事に戻る準備 · 約10秒</div></div>
        <div class="wk-cfg"><div><span>判断パート</span><span class="seg"><button class="${j === 'brain' ? 'on' : ''}" data-wk="rjudge" data-v="brain">BRAIN IGNITION</button><button class="${j === 'switch' ? 'on' : ''}" data-wk="rjudge" data-v="switch">SWITCH</button></span></div></div>
        <div class="wk-btns"><button class="btn" data-wk="rgo">はじめる</button><button class="btn quiet" data-wk="rgo" data-skip="1">身体活動はスキップして始める</button></div>
        <p class="wk-note">立ち上がる準備・着席・確認の時間は別にかかる。めまいや痛みがあれば、すぐやめて休んで。</p>
        <div class="wk-sub"><button data-wk="sleepy">← 戻る</button></div>`);
    }
    function rushStart(skipBody) {
      mark('mode', 'rush'); mark('game', 'rush');
      course = { i: skipBody ? 0 : -1, judge: AS().rushJudge || 'brain', results: [] };
      if (skipBody) course.results.push({ game: 'body', note: 'スキップ' });
      courseNext();
    }
    function courseNext(res) {
      if (res) course.results.push(res);
      course.i++;
      const i = course.i, k = STG[i] && STG[i][0];
      if (!k) return;
      setStage(k); snd('chime', i * 2 + 1); FX.haptic([10, 40, 10]);
      if (k === 'return') return returnView();
      const label = { boot: ['BOOT', 'BODY BOOST', '安全な場所で、ゆっくり立ち上がろう'], react: ['REACT', 'REACTION', '座って、画面に戻ろう'], ignite: ['IGNITE', course.judge === 'switch' ? 'SWITCH' : 'BRAIN IGNITION', '頭に火を入れる'] }[k];
      paint(`<div class="rush-next"><small>STAGE ${i + 1} · ${label[0]}</small><b class="display">${label[1]}</b><span>${label[2]}</span></div>`);
      const go = () => { if (!course || course.i !== i) return; if (k === 'boot') body('stand'); else if (k === 'react') startGame('reaction'); else if (course.judge === 'switch') startGame('switch'); else { ctx.S().wakeGame = 'brain'; stopGame(); game = brain(30000); } };
      setTimeout(go, 1700);
    }
    function returnView() {
      const w = W(), info = w && ctx.info(w.taskId); let left = 10;
      paint(`<div class="wk-k">RETURN</div><h2 class="wk-q display">戻る準備。</h2>
        <p class="wk-lead">深く息を吸って、吐く。次にやることを1つだけ見る。</p>
        ${info ? `<div class="wk-back"><div class="wk-bk">${esc(info.title)}${info.mission ? `<span>MISSION · ${esc(info.mission)}</span>` : ''}${info.next ? `<span>次の一手 · ${esc(info.next)}</span>` : ''}</div></div>` : ''}
        <div class="rush-count display" id="rushCnt">10</div>
        <div class="wk-btns"><button class="btn" data-wk="ret" data-s="ok">今すぐ${retLabel()}</button></div>`);
      const iv = setInterval(() => { left--; const el = $('rushCnt'); if (!el || !course) { clearInterval(iv); return; } el.textContent = left; if (left <= 0) { clearInterval(iv); const n = course.results.filter((r) => r.note !== 'スキップ').length; endView({ game: 'rush', note: `FULL RUSH 完走 · ${n}ステージ` }); } }, 1000);
      game = { stop() { clearInterval(iv); } };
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
      function finish() { if (done) return; stop(); game = null; snd('chime', 2); gameDone({ game: 'reaction', note: `${hits}回 押した` }); }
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
      } else if (level === 'hard') { // HARD：二桁×一桁・穴埋め・式の比較（任意設定）
        type = pickT(['mulx', 'fill', 'cmp']);
        if (type === 'mulx') { const a = ri(12, 49), b = ri(2, 9); prompt = `${a} × ${b}`; ans = a * b; }
        else if (type === 'fill') { const a = ri(6, 39), b = ri(4, 29); prompt = `? + ${b} = ${a + b}`; ans = a; if (ans !== a + b - b) return makeQ(level); }
        else { let a, b, c, d; do { a = ri(3, 9); b = ri(3, 9); c = ri(3, 9); d = ri(3, 9); } while (a * b === c * d); prompt = `${a}×${b} と ${c}×${d}`; ans = Math.max(a * b, c * d);
          const opts = shuffle([a * b, c * d, ...[ans + 2, Math.min(a * b, c * d) - 1].filter((x) => x > 0 && x !== a * b && x !== c * d)].slice(0, 4));
          while (opts.length < 4) { const x = ans + ri(3, 9); if (!opts.includes(x)) opts.push(x); }
          return { type, level, prompt, ans, options: shuffle(opts) }; }
        const opts = new Set([ans]); let guard = 0; while (opts.size < 4 && guard++ < 100) { const x = ans + ri(-12, 12); if (x >= 0 && x !== ans) opts.add(x); }
        return { type, level, prompt, ans, options: shuffle([...opts]) };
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
    // ---------- 共通クイズエンジン（BRAIN IGNITION / SWITCH）：出題・4択・正誤・スキップ・終了 ----------
    function quiz(cfg) {
      const t0 = Date.now(), st = { qi: 0, correct: 0, skipped: 0, streak: 0, miss: 0 };
      let q = null, locked = false, done = false; const tm = [];
      paint(`<div class="wk-ghud"><span class="wk-gn">${cfg.name}</span><span class="wk-gt" id="wkT">${mmss(cfg.dur)}</span><button class="wk-x" data-wk="quit">終える</button></div>
        <div class="wk-qn" id="wkQn"></div>
        ${cfg.ins ? '<div class="wk-ins wk-qins" id="wkIns"></div>' : ''}
        <div class="wk-prob display ${cfg.cls || ''}" id="wkProb"></div>
        <div class="wk-ans ${cfg.cls || ''}" id="wkAns">${[0, 1, 2, 3].map((i) => `<button class="wk-a" data-a="${i}"><span class="kb">${i + 1}</span><b></b></button>`).join('')}</div>
        <div class="wk-foot"><button class="linkbtn" data-wk="skip">スキップ</button> · 1〜4キーでも答えられる。間違えても大丈夫。</div>`, 'playing');
      const later = (f, ms) => tm.push(setTimeout(f, ms));
      const btns = [...$('wkAns').children];
      function next() {
        if (done) return;
        if (st.qi >= cfg.maxQ || Date.now() - t0 >= cfg.dur) return finish();
        q = cfg.gen(st); st.qi++; locked = false;
        $('wkQn').textContent = `${st.qi} / ${cfg.maxQ}`;
        if (cfg.ins) { const n = $('wkIns'); n.textContent = q.ins; n.classList.remove('flip'); void n.offsetWidth; n.classList.add('flip'); }
        const p = $('wkProb'); p.className = `wk-prob display ${cfg.cls || ''}${q.long ? ' long' : ''}`; p.innerHTML = q.prompt;
        btns.forEach((b, i) => { b.className = 'wk-a'; b.querySelector('b').innerHTML = q.opts[i]; b.disabled = false; });
      }
      function answer(i) {
        if (locked || done || !q) return; locked = true;
        const ok = i === q.ans, b = btns[i], p = $('wkProb');
        btns.forEach((x) => (x.disabled = true));
        if (ok) {
          st.correct++; st.streak++; st.miss = 0;
          b.classList.add('ok');
          if (q.reveal != null) { p.textContent = q.reveal; p.classList.add('smash'); }
          const r = (q.reveal != null ? p : b).getBoundingClientRect();
          FX.sparks(r.left + r.width / 2, r.top + r.height / 2, 16 + Math.min(st.streak, 6) * 3, { speed: 11 + Math.min(st.streak, 6) }); snd('pop'); if (st.streak >= 3) snd('chime', Math.min(st.streak, 7)); FX.haptic(10);
          later(next, cfg.okDelay || 650);
        } else {
          st.streak = 0; st.miss++;
          b.classList.add('ng'); btns[q.ans].classList.add('ok'); snd('soft');
          later(next, 1000);
        }
        cfg.update && cfg.update(st, ok);
      }
      function skip() { if (locked || done || !q) return; locked = true; st.skipped++; st.streak = 0; btns[q.ans].classList.add('ok'); later(next, 700); }
      const onClick = (e) => { const b = e.target.closest('.wk-a'); if (b) answer(+b.dataset.a); else if (e.target.closest('[data-wk="skip"]')) skip(); };
      const onKey = (e) => { const n = +e.key; if (n >= 1 && n <= 4) { e.preventDefault(); answer(n - 1); } };
      root().addEventListener('click', onClick); addEventListener('keydown', onKey);
      const iv = setInterval(() => { const left = cfg.dur - (Date.now() - t0); const el = $('wkT'); if (el) el.textContent = mmss(left); if (left <= 0 && !locked) finish(); }, 200);
      next();
      function stop() { done = true; clearInterval(iv); tm.forEach(clearTimeout); removeEventListener('keydown', onKey); root().removeEventListener('click', onClick); }
      function finish() { if (done) return; stop(); game = null; snd('chime', 2); gameDone({ game: cfg.id, note: `${st.qi}問 · ${st.correct}問 正解${st.skipped ? ` · ${st.skipped}問 スキップ` : ''}` }); }
      return { stop };
    }

    // ---------- W05 BRAIN IGNITION ----------
    function brain(dur) {
      let level = 'easy'; const hard = !!AS().brainHard;
      return quiz({ id: 'brain', name: 'BRAIN IGNITION', dur: dur || 45000, maxQ: dur ? 10 : 12,
        gen(st) {
          if (st.qi >= 3 && level === 'easy' && st.streak >= 2) level = 'normal';
          else if (hard && level === 'normal' && st.streak >= 3) level = 'hard';
          const m = makeQ(level);
          return { prompt: esc(m.prompt), opts: m.options.map(String), ans: m.options.indexOf(m.ans), reveal: m.ans + '!', long: m.prompt.length > 9 };
        },
        update(st, ok) { if (!ok && st.miss >= 2 && level !== 'easy') { level = level === 'hard' ? 'normal' : 'easy'; st.miss = 0; } },
      });
    }

    // ---------- W02 SWITCH：瞬間判断（形・色・向き・仲間はずれ・大きい数） ----------
    const SHP = {
      circle: '<circle cx="20" cy="20" r="15"/>',
      square: '<rect x="6" y="6" width="28" height="28" rx="3"/>',
      tri: '<path d="M20 4l17 30H3z"/>',
      star: '<path d="M20 3l4.9 10.6 11.6 1.3-8.6 7.9 2.4 11.4L20 28.4 9.7 34.2l2.4-11.4-8.6-7.9 11.6-1.3z"/>',
      dia: '<path d="M20 2l17 18-17 18L3 20z"/>',
      hex: '<path d="M11 4h18l9 16-9 16H11L2 20z"/>',
    };
    const COL = [['#ff5a5a', '赤'], ['#4a8cff', '青'], ['#3ee6b5', '緑'], ['#ffcf4a', '黄'], ['#b07cff', '紫']];
    const shp = (s, c, big) => `<svg class="wk-shp${big ? ' big' : ''}" viewBox="0 0 40 40"><g fill="${c}">${SHP[s]}</g></svg>`;
    const pickN = (arr, n) => shuffle(arr.slice()).slice(0, n);
    function makeSwitch(type) {
      const S = Object.keys(SHP);
      if (type === 'shape') {
        const [tg, ...others] = pickN(S, 4), cols = COL.map((c) => c[0]);
        const opts = shuffle([tg, ...others]);
        return { ins: '同じ形を選べ！', prompt: shp(tg, '#e8e6ef', true), opts: opts.map((s) => shp(s, cols[ri(0, cols.length - 1)])), ans: opts.indexOf(tg) };
      }
      if (type === 'color') {
        const cs = pickN(COL, 4), tg = cs[0], opts = shuffle(cs.slice()), shapes = S;
        return { ins: '同じ色を選べ！', prompt: `<span class="wk-chip" style="background:${tg[0]}"></span><span class="wk-cname">${tg[1]}</span>`,
          opts: opts.map((c) => `${shp(shapes[ri(0, shapes.length - 1)], c[0])}<span class="wk-cl">${c[1]}</span>`), ans: opts.indexOf(tg) };
      }
      if (type === 'dir') {
        const D = [['上', 0], ['右', 90], ['下', 180], ['左', 270]], tg = ri(0, 3);
        return { ins: '矢印の向きは？', prompt: `<svg class="wk-shp big wk-arrow" viewBox="0 0 40 40" style="transform:rotate(${D[tg][1]}deg)"><path d="M20 3l14 15h-9v19h-10V18H6z" fill="#e8e6ef"/></svg>`,
          opts: D.map((d) => `<span class="wk-dir">${['↑', '→', '↓', '←'][D.indexOf(d)]} ${d[0]}</span>`), ans: tg };
      }
      if (type === 'odd') {
        const [a, b] = pickN(S, 2), c = COL[ri(0, COL.length - 1)][0], k = ri(0, 3);
        return { ins: '1つだけ違うのは？', prompt: '<span class="wk-qmark">？</span>', opts: [0, 1, 2, 3].map((i) => shp(i === k ? b : a, c)), ans: k };
      }
      const ns = new Set(); while (ns.size < 4) ns.add(ri(12, 98));
      const opts = shuffle([...ns]), mx = Math.max(...opts);
      return { ins: 'いちばん大きい数は？', prompt: '<span class="wk-qmark">MAX</span>', opts: opts.map(String), ans: opts.indexOf(mx) };
    }
    function sw() {
      let prev = null;
      return quiz({ id: 'switch', name: 'SWITCH', dur: 25000, maxQ: 12, ins: true, cls: 'sw', okDelay: 380,
        gen(st) {
          const pool = st.qi < 4 ? ['shape', 'number'] : ['shape', 'color', 'dir', 'odd', 'number'];
          let t; do { t = pool[ri(0, pool.length - 1)]; } while (t === prev && pool.length > 1);
          prev = t; return makeSwitch(t);
        },
      });
    }

    // ---------- W04 RHYTHM RUSH：4レーン・オリジナル曲・ミスしても止まらない ----------
    function rhythm() {
      const BPM = 112, B = 60 / BPM, BARS = 16, LEAD = 4 * B, TRAVEL = 1.7, WIN = 0.2;
      const KEYS = ['d', 'f', 'j', 'k'];
      // コード進行（C: Am - F - C - G）。どのレーンを押しても進行内の音が鳴る
      const PROG = [[57, 60, 64, 69], [53, 57, 60, 65], [48, 55, 60, 64], [55, 59, 62, 67]];
      const BASS = [45, 41, 36, 43];
      const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
      // 譜面：最初は4分、中盤で8分を少し混ぜ、最後は小節頭でしめる
      const notes = []; let lastLane = -1;
      const lane = () => { let l; do { l = ri(0, 3); } while (l === lastLane); lastLane = l; return l; };
      for (let bar = 0; bar < BARS; bar++) {
        for (let bt = 0; bt < 4; bt++) {
          const t = LEAD + (bar * 4 + bt) * B;
          if (bar < 4) { if (bt % 2 === 0 || bar >= 2) notes.push({ t, l: lane() }); }
          else if (bar < 12) { notes.push({ t, l: lane() }); if ((bt === 1 || bt === 3) && Math.random() < 0.35) notes.push({ t: t + B / 2, l: lane() }); }
          else if (bar < BARS - 1) { notes.push({ t, l: lane() }); if (bt % 2 === 1) notes.push({ t: t + B / 2, l: lane() }); }
          else if (bt === 0) { notes.push({ t, l: 1 }); notes.push({ t, l: 2 }); }
        }
      }
      const END = LEAD + BARS * 4 * B + B * 4; // 最後の和音が鳴り終わるまで
      const sound = !!(FX.cfg && FX.cfg.sound) && FX.audio;
      let ac = null, out = null, a0 = 0, p0 = 0, done = false, hits = 0, raf = 0; const live = new Map();
      paint(`<div class="wk-ghud"><span class="wk-gn">RHYTHM RUSH</span><span class="wk-gt" id="wkT"></span><button class="wk-x" data-wk="quit">終える</button></div>
        <div class="wk-ins">GET INTO THE RHYTHM</div>
        <div class="wk-rr" id="wkRR">${[0, 1, 2, 3].map((i) => `<div class="wk-lane" data-l="${i}"><i class="wk-hitline"></i><span class="wk-key">${KEYS[i].toUpperCase()}</span></div>`).join('')}<div class="wk-fb" id="wkFb"></div><div class="wk-count display" id="wkCnt"></div></div>
        <div class="wk-foot">落ちてくる音に合わせてレーンをタップ（D F J K キーでも）。ミスしても曲は止まらない。${sound ? '' : '<br>音はOFF：光のガイドだけで遊べる。'}</div>`, 'playing');
      const rr = $('wkRR'), lanes = [...rr.querySelectorAll('.wk-lane')], fb = $('wkFb'), cnt = $('wkCnt');
      // ---- 音（WebAudio 合成のオリジナル曲） ----
      if (sound) {
        try {
          ac = FX.audio(); out = ac.createGain(); out.gain.value = 0.55;
          const comp = ac.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5;
          out.connect(comp).connect(ac.destination);
          a0 = ac.currentTime + 0.25; schedule();
        } catch (e) { ac = null; }
      }
      p0 = performance.now() + 250;
      const now = () => (ac ? ac.currentTime - a0 : (performance.now() - p0) / 1000);
      function env(g, t, peak, dur, att = 0.005) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); }
      function osc(type, f, t, dur, peak, att, f1) {
        const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
        env(g, t, peak, dur, att); o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05);
      }
      let nb = null;
      function nz(t, dur, peak, hp) {
        if (!nb) { const len = ac.sampleRate * 0.3; nb = ac.createBuffer(1, len, ac.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; }
        const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = nb; f.type = 'highpass'; f.frequency.value = hp;
        env(g, t, peak, dur, 0.002); s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + dur + 0.02);
      }
      function schedule() {
        for (let i = 0; i < 4; i++) osc('square', i === 3 ? 1320 : 880, a0 + i * B, 0.06, 0.08); // カウントイン
        for (let bar = 0; bar < BARS; bar++) {
          const ch = PROG[bar % 4], bs = BASS[bar % 4], sec = bar < 4 ? 0 : bar < 12 ? 1 : 2;
          for (let bt = 0; bt < 4; bt++) {
            const t = a0 + LEAD + (bar * 4 + bt) * B;
            osc('sine', 150, t, 0.32, sec === 0 && bt % 2 ? 0.0001 : 0.9, 0.002, 45); // キック
            if (bt % 2 === 1 && sec > 0) nz(t, 0.16, 0.35, 1400); // クラップ
            nz(t + B / 2, 0.04, sec === 2 ? 0.16 : 0.1, 7000); if (sec > 0) nz(t, 0.03, 0.08, 7000); // ハット
            osc('triangle', hz(bs), t, B * 0.45, 0.32, 0.01); osc('triangle', hz(bs + (bt % 2 ? 12 : 0)), t + B / 2, B * 0.4, 0.22, 0.01); // ベース
          }
          ch.forEach((m) => osc('sawtooth', hz(m), a0 + LEAD + bar * 4 * B, 4 * B * 0.95, 0.025, 0.25)); // パッド
          if (sec > 0) [0, 1.5, 3].forEach((k, j) => osc('triangle', hz(ch[(bar + j) % 4] + 12), a0 + LEAD + (bar * 4 + k) * B, B * 0.9, 0.07, 0.01)); // メロディの断片
        }
        const tEnd = a0 + LEAD + BARS * 4 * B; // 最後は C の和音で完結
        osc('sine', 150, tEnd, 0.4, 0.9, 0.002, 45); nz(tEnd, 0.5, 0.25, 3000);
        [48, 55, 60, 64, 67, 72].forEach((m) => osc('triangle', hz(m), tEnd, 2.6, 0.09, 0.01));
      }
      function pluck(l, soft) {
        if (!ac) return;
        const bar = Math.max(0, Math.floor((now() - LEAD) / (4 * B))), ch = PROG[Math.min(bar, BARS - 1) % 4];
        osc('triangle', hz(ch[l] + 12), ac.currentTime, 0.35, soft ? 0.06 : 0.16, 0.003);
      }
      // ---- 入力 ----
      function press(l) {
        if (done) return;
        const t = now(); let best = null, bd = 9;
        notes.forEach((n) => { if (!n.hit && n.l === l) { const d = Math.abs(n.t - t); if (d < bd) { bd = d; best = n; } } });
        const ln = lanes[l]; ln.classList.remove('press'); void ln.offsetWidth; ln.classList.add('press');
        if (best && bd <= WIN) {
          best.hit = true; hits++; pluck(l);
          const el = live.get(best); if (el) { el.classList.add('hit'); live.delete(best); setTimeout(() => el.remove(), 260); }
          const r = ln.querySelector('.wk-hitline').getBoundingClientRect();
          FX.sparks(r.left + r.width / 2, r.top, bd < 0.08 ? 16 : 9, { speed: 9 }); FX.haptic(6);
          fb.textContent = bd < 0.08 ? 'GREAT!' : 'NICE'; fb.className = 'wk-fb on l' + l; void fb.offsetWidth; fb.className = 'wk-fb on show l' + l;
        } else pluck(l, true);
      }
      const onDown = (e) => { const ln = e.target.closest('.wk-lane'); if (ln) { e.preventDefault(); press(+ln.dataset.l); } };
      const onKey = (e) => { const i = KEYS.indexOf(e.key.toLowerCase()); if (i >= 0 && !e.repeat) { e.preventDefault(); press(i); } };
      rr.addEventListener('pointerdown', onDown); addEventListener('keydown', onKey);
      // ---- 描画 ----
      function frame() {
        if (done) return;
        const t = now(), H = lanes[0].clientHeight, hitY = H - 64;
        notes.forEach((n) => {
          const dt = n.t - t;
          if (!n.hit && dt < TRAVEL && dt > -0.35) {
            let el = live.get(n);
            if (!el) { el = document.createElement('i'); el.className = 'wk-nt'; lanes[n.l].appendChild(el); live.set(n, el); }
            el.style.transform = `translateY(${hitY * (1 - dt / TRAVEL) - 11}px)`;
            if (dt < -WIN) el.classList.add('miss');
          } else if (live.has(n) && !n.hit) { live.get(n).remove(); live.delete(n); }
        });
        const ph = ((t % B) + B) % B / B; rr.style.setProperty('--pulse', (1 - ph) ** 3);
        if (t < LEAD) cnt.textContent = t < 0 ? '' : String(4 - Math.floor(t / B)); else if (cnt.textContent) cnt.textContent = '';
        const left = (END - t) * 1000; const el = $('wkT'); if (el) el.textContent = mmss(Math.min(left, (END - 0) * 1000));
        if (t >= END) return finish();
        raf = requestAnimationFrame(frame);
      }
      raf = requestAnimationFrame(frame);
      function stop() {
        done = true; cancelAnimationFrame(raf); rr.removeEventListener('pointerdown', onDown); removeEventListener('keydown', onKey);
        if (out) { try { out.gain.setTargetAtTime(0.0001, ac.currentTime, 0.05); const o = out; setTimeout(() => o.disconnect(), 400); } catch (e) {} out = null; }
      }
      function finish() { if (done) return; stop(); game = null; gameDone({ game: 'rhythm', note: hits ? `${hits}回 リズムに乗った` : '1曲 聴ききった' }); }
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
      stopGame(); if (!course) mark('mode', 'body'); mood('wake');
      const steps = BODY[variant], total = steps.reduce((n, s) => n + s.d, 0) * 1000, t0 = Date.now();
      let si = -1, done = false;
      paint(`<div class="wk-ghud"><span class="wk-gn">BODY BOOST</span><span class="wk-gt"></span><button class="wk-x" data-wk="quit">終える</button></div>
        <div class="wk-ins">CHARGE YOUR ENERGY</div>
        <div class="wk-steps">${steps.map((s, i) => `<div class="wk-step" data-s="${i}"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">${FIG[s.f]}</svg><b>${s.k}</b></div>`).join('')}</div>
        <div class="wk-now" id="wkNow"></div>
        <div class="wk-big display" id="wkBig"></div>
        <div class="wk-energy"><i id="wkBar"></i></div>
        <p class="wk-note">画面は見なくて大丈夫。区切りで音が鳴る。<br>めまい・痛み・息苦しさがあれば、すぐやめて休んで。</p>
        <div class="wk-sub">${variant === 'stand' ? '<button data-wk="seat">座ったままにする</button>' : '<button data-wk="body">立って歩くにする</button>'}${course ? '<button data-wk="cskip">身体はスキップ</button>' : ''}<button data-wk="rest">休息にする</button></div>`, 'playing');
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
      function finish() { if (done) return; stop(); game = null; snd('chime', 4); gameDone({ game: 'body', note: variant === 'seat' ? '座ったまま、身体を動かした' : '立って、身体を動かした' }); }
      game = { stop, kind: 'body' };
    }

    // ---------- MINDFUL 1分：声と円のガイドで、呼吸に注意を戻す（吸う4秒・吐く6秒 × 4回） ----------
    const MF = [ // [秒, 画面の言葉, 声]
      [0, '1分だけ、今に戻ろう。', '1分だけ、今に戻ろう。背すじを軽く伸ばして、肩の力を抜きます。'],
      [8, '目を閉じても、円を見ていてもいい。', '目を閉じても、円を見ていても大丈夫です。'],
      [52, '周りの音に、ひとつ気づいてみる。', '周りの音に、ひとつだけ気づいてみましょう。'],
      [56, 'ゆっくり目を開けて。', 'ゆっくり目を開けて。準備ができたら、戻りましょう。'],
    ];
    const MF_EX = ['ゆっくり吐いて', '吐く息で、肩の力を抜く', '考えが浮かんだら、気づいて、呼吸に戻る', '顔の力もゆるめる'];
    function mindful() {
      stopGame(); if (!course) mark('mode', 'calm'); mood('rest');
      const cf = AS(); if (cf.mindVoice == null) cf.mindVoice = true;
      const B0 = 12, IN = 4, OUT = 6, CYC = 4, END = 60, t0 = Date.now();
      let done = false, last = -1, phase = '', said = new Set();
      paint(`<div class="wk-ghud"><span class="wk-gn">MINDFUL 1分</span><span class="wk-gt" id="mfT">1:00</span><button class="wk-x" data-wk="quit">終える</button></div>
        <div class="mf-stage"><div class="mf-ring"></div><div class="mf-orb" id="mfOrb"></div><div class="mf-cue" id="mfCue"></div></div>
        <p class="mf-say" id="mfSay"></p>
        <div class="wk-sub"><button data-wk="mfvoice" id="mfVoice">${cf.mindVoice ? '🔈 声のガイド：ON' : '🔇 声のガイド：OFF'}</button></div>
        <p class="wk-note">画面は見なくて大丈夫。うまくやろうとしなくていい。</p>`, 'playing');
      const say = (txt) => {
        if (!AS().mindVoice || !window.speechSynthesis) return;
        try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(txt); u.lang = 'ja-JP'; u.rate = 0.88; u.pitch = 0.95; u.volume = 0.9;
          const v = speechSynthesis.getVoices().find((x) => /^ja/i.test(x.lang)); if (v) u.voice = v; speechSynthesis.speak(u); } catch (e) {}
      };
      const orb = (scale, sec) => { const o = $('mfOrb'); if (!o) return; o.style.transition = `transform ${sec}s cubic-bezier(.45,0,.55,1)`; o.style.transform = `scale(${scale})`; };
      snd('chime', 0); orb(0.62, 1.5);
      const iv = setInterval(tick, 100); tick();
      function tick() {
        if (done) return;
        const el = (Date.now() - t0) / 1000;
        if (el >= END) return finish();
        const sec = Math.floor(el);
        if (sec !== last) { last = sec; const t = $('mfT'); if (t) t.textContent = mmss((END - sec) * 1000); }
        MF.forEach(([at, text, voice], i) => { if (el >= at && !said.has('m' + i)) { said.add('m' + i); $('mfSay').textContent = text; say(voice); } });
        const b = el - B0;
        if (b >= 0 && b < IN * CYC + OUT * CYC) {
          const c = Math.floor(b / (IN + OUT)), inC = b - c * (IN + OUT), ph = inC < IN ? 'in' : 'out';
          if (ph + c !== phase) {
            phase = ph + c; FX.haptic(ph === 'in' ? 8 : [4, 30, 4]);
            if (ph === 'in') { orb(1, IN); say('吸って'); $('mfSay').textContent = `${c + 1} / ${CYC}`; }
            else { orb(0.62, OUT); say(MF_EX[c]); $('mfSay').textContent = MF_EX[c]; }
          }
          const left = ph === 'in' ? IN - inC : IN + OUT - inC;
          $('mfCue').innerHTML = `<b>${ph === 'in' ? '吸って' : '吐いて'}</b><small>${Math.ceil(left)}</small>`;
        } else if (b >= IN * CYC + OUT * CYC && phase !== 'after') { phase = 'after'; orb(0.8, 2); $('mfCue').innerHTML = ''; }
      }
      function stop(keepVoice) { done = true; clearInterval(iv); if (!keepVoice) try { window.speechSynthesis && speechSynthesis.cancel(); } catch (e) {} }
      function finish() { if (done) return; stop(true); game = null; snd('chime', 4); FX.haptic([10, 60, 10]); gameDone({ game: 'mindful', note: '1分、呼吸に戻った' }); }
      return { stop, kind: 'calm' };
    }

    // ---------- REST / NAP ----------
    function restView() {
      course = null; setStage(null); stopGame(); mark('mode', W() && W().mode ? W().mode : 'rest'); mood('rest');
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
      course = null; setStage(null); stopGame(); mood('wake');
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
        <p class="wk-note">答えなくてもいい。作業の状態とタイマーはそのまま保存してある。</p>
        <div class="wk-sub"><button data-wk="${AR() && AR().GAMES[w.game] || w.game === 'mix' ? 'arcade' : w.state === 'switch' ? 'switch' : 'sleepy'}">ゲーム一覧に戻る</button></div>`);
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
          <button class="btn" data-wk="ret">戻った。${retLabel()}</button>
          <button class="btn quiet" data-wk="rest">もっと休む</button>
        </div>`);
    }

    // ---------- 操作 ----------
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-wk]'); if (!b || !$('wake').contains(b) || !W()) return;
      const a = b.dataset.wk;
      switch (a) {
        case 'switch': switchView(); break;
        case 'arcade': arcadeView(); break;
        case 'mfvoice': { const cf = AS(); cf.mindVoice = !cf.mindVoice; ctx.save(); b.textContent = cf.mindVoice ? '🔈 声のガイド：ON' : '🔇 声のガイド：OFF'; if (!cf.mindVoice) try { speechSynthesis.cancel(); } catch (e) {} break; }
        case 'acfg': { const v = b.dataset.v; AS()[b.dataset.k] = v === 'true' ? true : v === 'false' ? false : v; ctx.save(); arcadeView(); break; }
        case 'rush': rushIntro(); break;
        case 'rjudge': AS().rushJudge = b.dataset.v; ctx.save(); rushIntro(); break;
        case 'rgo': rushStart(!!b.dataset.skip); break;
        case 'cskip': if (course) { stopGame(); courseNext({ game: 'body', note: 'スキップ' }); } break;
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
        case 'ret': if (b.dataset.s) mark('after', b.dataset.s); course = null; setStage(null); stopGame(); ctx.ret(); break;
        case 'leave': course = null; setStage(null); stopGame(); ctx.leave(); break;
      }
    });
    // 画面が隠れたら：短いゲームは音と入力を止めてセッション終了（BODY BOOST は画面を見なくていいので続ける）
    document.addEventListener('visibilitychange', () => { if (document.hidden && game && game.kind !== 'body' && game.kind !== 'calm' && W() && (W().mode === 'quick' || W().mode === 'rush')) { stopGame(); mark('endReason', 'cancelled'); endView(); } });

    return { open, resume, stop: stopGame };
  };
})();
