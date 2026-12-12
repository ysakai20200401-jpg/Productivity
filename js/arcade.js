/* WAKE UP ARCADE v0.2（AR01〜AR06）＋ PERFECT ENGINE（共通基盤）＋ QUICK MIX ＋ TRACE（W06）
   判定はすべて純粋関数（Arcade.J）。入力時刻はイベントの timeStamp（performance.now と同じ時計）で取り、
   描画フレームの時刻では判定しない。ラウンド：READY → ACTIVE（CHARGING）→ LOCKED → RESULT → 次へ。
   セッションは最大45秒（コース組込は30秒）。残り時間が次の最低ラウンド時間を下回れば新しいラウンドを始めない。 */
(function () {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const LIME = '#c6ff3d';

  // ================= 判定（純粋関数） =================
  const J = {
    chicken(e, diff) { const b = diff === 'normal' ? [0.025, 0.06, 0.18] : [0.08, 0.14, 0.25]; if (e < 0) return 'OVER'; if (e <= b[0]) return 'PERFECT'; if (e <= b[1]) return 'GREAT'; if (e <= b[2]) return 'GOOD'; return 'TOO EARLY'; },
    stopPos(x, v, b) { return x + (v * v) / (2 * b); },
    homerun(dms, diff) { const b = diff === 'normal' ? [60, 100, 150, 240] : [100, 140, 200, 300]; const a = Math.abs(dms); if (a <= b[0]) return 'HOME RUN'; if (a <= b[1]) return 'GREAT'; if (a <= b[2]) return 'HIT'; if (a <= b[3]) return 'FOUL'; return 'MISS'; },
    hrWindow(diff) { return diff === 'normal' ? 240 : 300; },
    gauge(u) { u = ((u % 1) + 1) % 1; return 1 - Math.abs(2 * u - 1); },
    power(q, diff) { if (q >= (diff === 'normal' ? 0.95 : 0.9)) return 'MAX SMASH'; if (q >= 0.8) return 'GREAT'; if (q >= 0.55) return 'GOOD'; return 'CRACK'; },
    bullseye(e, diff) { if (e <= (diff === 'normal' ? 0.15 : 0.25)) return 'BULLSEYE'; if (e <= 0.4) return 'GREAT'; if (e <= 1) return 'HIT'; return 'MISS'; },
    shot(e, diff) { const b = diff === 'normal' ? [0.025, 0.075, 0.15] : [0.08, 0.13, 0.2]; const a = Math.abs(e); if (a <= b[0]) return 'HOLE IN'; if (a <= b[1]) return 'GREAT'; if (a <= b[2]) return 'GOOD'; return e < 0 ? 'SHORT' : 'OVER'; },
    shotDist(p) { return p * p; },
    shotIdeal(dt) { return Math.sqrt(dt); },
    landQ(holdSec) { return clamp(holdSec / 1.4, 0, 1); },
    landD(q) { return 0.18 + 0.64 * q; },
    landing(e, diff) { const b = diff === 'normal' ? [0.025, 0.05, 0.07] : [0.045, 0.075, 0.1]; if (e <= b[0]) return 'PERFECT'; if (e <= b[1]) return 'GREAT'; if (e <= b[2]) return 'LAND'; return 'MISS'; },
  };
  // 成功度（0〜3）。BESTはセッション内だけで使う
  const TIER = { PERFECT: 3, 'HOME RUN': 3, 'MAX SMASH': 3, BULLSEYE: 3, 'HOLE IN': 3, GREAT: 2, GOOD: 1, HIT: 1, LAND: 1, FOUL: 0.5, CRACK: 0.5 };
  const tierOf = (g) => TIER[g] || 0;

  // ================= ゲーム定義 =================
  // 各ゲームの make(ri, cfg) はラウンド1つ分のオブジェクトを返す：
  //  ready 秒 / text / update(t)→結果|null / down(t) / up(t) / cancel() / lockDur / draw(g, s)
  const GAMES = {};

  // ---------- AR01 CHICKEN DASH ----------
  GAMES.chicken = {
    id: 'chicken', name: 'CHICKEN DASH', ins: 'ギリギリで止まれ！', line: 'ブレーキ後の惰性を読んで、ラインの手前で止める', input: '1タップ', rounds: 5, minRound: 3.2, btn: 'BRAKE!', aspect: 0.5,
    make(ri, cfg) {
      if (cfg.chickenMode === 'charge') return chickenCharge(ri, cfg);
      const P = { v0: 0.24, a: 0.13, vmax: 0.62, b: 1.35, L: 1 };
      const VAR = [null, null, ['L', 0.9, 'ラインが近い'], ['v0', 0.264, 'スタートが速い'], ['L', 1.1, 'ラインが遠い']];
      const vr = VAR[ri % 5]; if (vr) P[vr[0]] = vr[1];
      const tMax = (P.vmax - P.v0) / P.a, xMax = P.v0 * tMax + 0.5 * P.a * tMax * tMax;
      const run = (t) => (t < tMax ? { x: P.v0 * t + 0.5 * P.a * t * t, v: P.v0 + P.a * t } : { x: xMax + P.vmax * (t - tMax), v: P.vmax });
      const R = { ready: 0.6, text: vr ? `ギリギリで止まれ！ · ${vr[2]}` : 'ギリギリで止まれ！', P, x: 0, v: P.v0, braked: null, over: false, lockDur: 0.6, guide: cfg.guide || ri === 0 ? 1 : ri === 1 ? 0.45 : 0, cfg };
      R.update = (t) => {
        if (R.braked) return null;
        const s = run(t); R.x = s.x; R.v = s.v; cfg.sfx.engine(R.v / P.vmax);
        if (R.x > P.L) { // 無入力でラインを越えた
          R.over = true; R.braked = { t, x: R.x, v: R.v, stop: R.x + (R.v * R.v) / (2 * 3) , b: 3 }; cfg.sfx.engine(0);
          R.lockDur = R.v / 3 + 0.25;
          const e = (P.L - R.braked.stop) / P.L;
          return { grade: 'OVER', sub: `${(-e * 100).toFixed(1)}% オーバー`, hint: '少し早めに止める', e };
        }
        return null;
      };
      R.down = (t) => {
        if (R.braked) return null;
        const s = run(t), stop = J.stopPos(s.x, s.v, P.b), e = (P.L - stop) / P.L, grade = J.chicken(e, cfg.diff);
        R.braked = { t, x: s.x, v: s.v, stop, b: P.b }; R.lockDur = s.v / P.b + (grade === 'PERFECT' ? 0.08 : 0) + 0.2;
        cfg.sfx.engine(0); cfg.sfx.brake();
        return { grade, e, sub: e >= 0 ? `残り ${(e * 100).toFixed(1)}%` : `${(-e * 100).toFixed(1)}% オーバー`, hint: grade === 'OVER' ? '少し早めに止める' : grade === 'TOO EARLY' ? 'もう少し引きつける' : grade === 'GOOD' ? 'あと少し引きつけられる' : '' };
      };
      R.pos = (s) => { // 描画用の位置（判定と同じ式）
        if (!R.braked) return R.x;
        const B = R.braked, tau = s.phase === 'active' ? 0 : s.tl, tStop = B.v / B.b;
        return tau >= tStop ? B.stop : B.x + B.v * tau - 0.5 * B.b * tau * tau;
      };
      R.draw = (g, s) => drawChicken(g, s, R);
      return R;
    },
  };
  function chickenCharge(ri, cfg) { // 拡張 CHARGE モード：長押しで初速をため、離すと滑走
    const P = { L: [1, 1, 0.9, 1, 1.1][ri % 5], bg: 1.2 };
    const R = { ready: 0.6, text: '長押しでためて、離すと滑走。ギリギリで止まれ！', P, x: 0, v: 0, braked: null, charging: null, lockDur: 1, guide: cfg.guide || ri === 0 ? 1 : 0, cfg, charge: true, q: 0 };
    R.update = (t) => {
      if (R.braked) return null;
      if (R.charging != null) { R.q = clamp((t - R.charging) / 1.2, 0, 1); cfg.sfx.engine(R.q * 0.9); if (t - R.charging >= 1.5) return R.up(t); }
      else if (t > 5) return { grade: 'SKIP', skip: true, sub: '押さなかった', hint: '' };
      return null;
    };
    R.down = (t) => { if (R.charging == null && !R.braked) { R.charging = t; } return null; };
    R.up = (t) => {
      if (R.charging == null || R.braked) return null;
      const q = clamp((t - R.charging) / 1.2, 0, 1), v = 0.5 + q * 1.5, stop = (v * v) / (2 * P.bg), e = (P.L - stop) / P.L, grade = J.chicken(e, cfg.diff);
      R.braked = { t, x: 0, v, stop, b: P.bg }; R.lockDur = v / P.bg + 0.2; cfg.sfx.engine(0); cfg.sfx.launch();
      return { grade, e, sub: e >= 0 ? `残り ${(e * 100).toFixed(1)}%` : `${(-e * 100).toFixed(1)}% オーバー`, hint: grade === 'OVER' ? '少し短くためる' : grade === 'TOO EARLY' ? 'もう少し長くためる' : '' };
    };
    R.cancel = () => (R.charging != null && !R.braked ? { grade: 'SKIP', skip: true, sub: '中断した', hint: '' } : null);
    R.pos = (s) => { if (!R.braked) return 0; const B = R.braked, tau = s.phase === 'active' ? 0 : s.tl, tStop = B.v / B.b; return tau >= tStop ? B.stop : B.v * tau - 0.5 * B.b * tau * tau; };
    R.draw = (g, s) => drawChicken(g, s, R);
    return R;
  }
  function drawChicken(g, s, R) {
    const { W, H } = s, P = R.P, diff = R.cfg.diff;
    const x0 = -0.12, x1 = Math.max(P.L, 1) + 0.16, X = (x) => ((x - x0) / (x1 - x0)) * W, gy = H * 0.7;
    const x = R.pos(s), speed = R.braked ? 0 : R.charge ? 0 : R.v;
    // 空と流線（速度で流れる）
    g.fillStyle = '#121218'; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255,255,255,.07)'; g.lineWidth = 2;
    const off = (x * 900) % 60;
    for (let i = -1; i < W / 60 + 2; i++) { const lx = i * 60 - off; g.beginPath(); g.moveTo(lx, gy - 60); g.lineTo(lx - 30 - speed * 40, gy - 60); g.stroke(); g.beginPath(); g.moveTo(lx + 20, gy - 110); g.lineTo(lx - 10 - speed * 60, gy - 110); g.stroke(); }
    // 路面
    g.fillStyle = '#26262e'; g.fillRect(0, gy, W, H - gy);
    g.fillStyle = 'rgba(255,255,255,.18)'; for (let i = 0; i < W / 40 + 2; i++) g.fillRect(i * 40 - ((x * 600) % 40), gy + 18, 20, 3);
    // 停止ゾーン（GOOD → GREAT → PERFECT）
    const b = diff === 'normal' ? [0.025, 0.06, 0.18] : [0.08, 0.14, 0.25];
    [[b[2], 'rgba(126,166,255,.10)'], [b[1], 'rgba(62,230,181,.16)'], [b[0], 'rgba(198,255,61,.28)']].forEach(([w, c]) => { g.fillStyle = c; g.fillRect(X(P.L * (1 - w)), gy - 70, X(P.L) - X(P.L * (1 - w)), 70); });
    // 限界ラインと安全クッション
    g.fillStyle = 'rgba(126,166,255,.25)'; g.fillRect(X(P.L) + 4, gy - 46, W - X(P.L), 46);
    g.strokeStyle = 'rgba(126,166,255,.5)'; for (let i = 0; i < 6; i++) { g.strokeRect(X(P.L) + 8 + i * 22, gy - 42, 18, 38); }
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#fff' : '#ff4d5e'; g.fillRect(X(P.L) - 3, gy - 90 + i * 11.25, 6, 11.25); }
    g.fillStyle = '#ff4d5e'; g.font = '700 11px system-ui'; g.textAlign = 'center'; g.fillText('LIMIT', X(P.L), gy - 96);
    // ゴースト矢印（減速開始→停止）：初回だけ。押した瞬間に止まらないことを見せる
    if (R.guide && !R.braked && !R.charge && s.phase === 'active') {
      const stop = J.stopPos(x, R.v, P.b);
      g.globalAlpha = 0.85 * R.guide; g.strokeStyle = '#fff6d0'; g.setLineDash([6, 6]); g.lineWidth = 2;
      g.beginPath(); g.moveTo(X(x), gy - 30); g.lineTo(X(stop), gy - 30); g.stroke(); g.setLineDash([]);
      g.beginPath(); g.moveTo(X(stop), gy - 30); g.lineTo(X(stop) - 8, gy - 36); g.lineTo(X(stop) - 8, gy - 24); g.closePath(); g.fillStyle = '#fff6d0'; g.fill();
      g.font = '11px system-ui'; g.fillText('今押すとここで止まる', X(stop), gy - 40); g.globalAlpha = 1;
    }
    // マシン（先端 = x）
    const fx = X(x), len = 0.13 * (W / (x1 - x0)), braking = R.braked && s.phase !== 'active' && s.tl < R.braked.v / R.braked.b;
    g.save(); g.translate(fx, gy); if (braking) g.rotate(0.05); // ブレーキで前に沈む
    g.fillStyle = '#ffcf4a'; g.beginPath(); g.moveTo(0, -12); g.lineTo(-len * 0.25, -30); g.lineTo(-len, -30); g.lineTo(-len, -10); g.lineTo(-4, -6); g.closePath(); g.fill();
    g.fillStyle = '#1a1505'; g.fillRect(-len * 0.62, -27, len * 0.26, 10);
    g.fillStyle = '#111'; [-len * 0.2, -len * 0.8].forEach((wx) => { g.beginPath(); g.arc(wx, -7, 8, 0, 7); g.fill(); g.strokeStyle = '#777'; g.lineWidth = 2; g.stroke(); });
    g.restore();
    if (braking && Math.random() < 0.7) s.parts.burst(fx - len * 0.2, gy - 2, 2, { c: '#ffb23f', sp: 3, up: 2 });
    // CHARGE：ためメーター
    if (R.charge && !R.braked) { g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(fx - len, gy - 52, len, 8); g.fillStyle = '#ffcf4a'; g.fillRect(fx - len, gy - 52, len * R.q, 8); }
    // 結果：停止位置と残り距離
    if (s.phase === 'result' && R.braked) {
      g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(X(R.braked.stop), gy - 76); g.lineTo(X(R.braked.stop), gy + 6); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.5)'; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(X(R.braked.stop), gy - 62); g.lineTo(X(P.L), gy - 62); g.stroke(); g.setLineDash([]);
    }
    if (s.res && s.res.grade === 'PERFECT' && s.phase === 'result') ringFx(g, X(P.L), gy - 30, s.tr, LIME);
  }

  // ---------- AR02 HOME RUN ----------
  GAMES.homerun = {
    id: 'homerun', name: 'HOME RUN', ins: '芯で捉えろ！', line: 'ボールがリングに重なる瞬間にスイング', input: '1タップ', rounds: 8, minRound: 2.6, btn: 'SWING!', aspect: 0.62, unit: '球',
    make(ri, cfg) {
      const SP = { SLOW: 1.8, NORMAL: 1.5, FAST: 1.15 }, kind = ri < 2 ? 'NORMAL' : ['SLOW', 'NORMAL', 'FAST'][Math.floor(Math.random() * 3)];
      const pd = SP[kind], win = J.hrWindow(cfg.diff) / 1000;
      const R = { ready: 0.45, text: ri < 2 ? '芯で捉えろ！ · リングに重なる瞬間' : `芯で捉えろ！ · ${kind}`, pd, kind, swing: null, lockDur: 0.6, cfg };
      R.update = (t) => (!R.swing && t > pd + win + 0.05 ? (R.swing = { t, miss: true, none: true }, { grade: 'MISS', sub: '見送り', hint: 'ボールがリングに重なる瞬間に振る' }) : null);
      R.down = (t) => {
        if (R.swing) return null;
        const d = (t - pd) * 1000, grade = J.homerun(d, cfg.diff), late = d > 0;
        R.swing = { t, d, grade, s: t / pd };
        R.lockDur = { 'HOME RUN': 1.2, GREAT: 1.0, HIT: 0.8, FOUL: 0.7, MISS: 0.55 }[grade];
        cfg.sfx.bat(grade);
        const dist = { 'HOME RUN': Math.round(122 + Math.random() * 18), GREAT: Math.round(92 + Math.random() * 12), HIT: Math.round(55 + Math.random() * 15) }[grade];
        return { grade, sub: `${d > 0 ? '+' : ''}${Math.round(d)}ms ${Math.abs(d) < 15 ? 'JUST' : late ? 'LATE' : 'EARLY'}${dist ? ` · 飛距離 ${dist}m` : ''}`, hint: grade === 'HOME RUN' ? '' : late ? '少し早めに振る' : 'もう少し引きつける', hitstop: grade === 'HOME RUN' ? 0.08 : 0 };
      };
      R.draw = (g, s) => drawHomerun(g, s, R);
      return R;
    },
  };
  function drawHomerun(g, s, R) {
    const { W, H } = s, horizon = H * 0.3, mound = { x: W / 2, y: H * 0.4 }, hit = { x: W / 2, y: H * 0.8 };
    const sky = g.createLinearGradient(0, 0, 0, horizon); sky.addColorStop(0, '#0d1430'); sky.addColorStop(1, '#22305a'); g.fillStyle = sky; g.fillRect(0, 0, W, horizon);
    g.fillStyle = '#163d26'; g.beginPath(); g.moveTo(0, horizon); g.lineTo(W, horizon); g.lineTo(W, H); g.lineTo(0, H); g.fill();
    g.fillStyle = '#1d4d30'; g.beginPath(); g.moveTo(W / 2, H * 1.05); g.lineTo(W * 0.04, horizon + 6); g.lineTo(W * 0.96, horizon + 6); g.closePath(); g.fill();
    g.fillStyle = '#0f2a1b'; g.fillRect(0, horizon - 10, W, 12); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(0, horizon - 10, W, 2); // フェンス
    g.fillStyle = '#7a5a3a'; g.beginPath(); g.ellipse(mound.x, mound.y, 28, 8, 0, 0, 7); g.fill();
    const ballAt = (sv) => { const k = clamp(sv, 0, 1.3), y = lerp(mound.y, hit.y, k * k * 0.35 + k * 0.65); return { x: W / 2 + (k > 1 ? (k - 1) * 30 : 0), y, r: lerp(3.5, 15, Math.min(k, 1.15)) }; };
    // 固定のインパクトリング
    const pulse = s.phase === 'active' ? 0.6 + 0.4 * Math.sin(s.t * 10) : 0.5;
    g.strokeStyle = `rgba(255,207,74,${pulse})`; g.lineWidth = 3; g.beginPath(); g.arc(hit.x, hit.y, 20, 0, 7); g.stroke();
    // バット
    const sw = R.swing && !R.swing.none, swt = sw ? clamp((s.phase === 'active' ? 0 : s.tl) / 0.12, 0, 1) : 0;
    g.save(); g.translate(hit.x - 62, hit.y + 26); g.rotate(lerp(-1.25, 0.55, easeOut(swt))); g.fillStyle = '#e8d3a8'; g.beginPath(); g.roundRect(0, -5, 84, 10, 5); g.fill(); g.restore();
    let b;
    if (!R.swing || s.phase === 'active' || s.phase === 'ready') b = ballAt(s.phase === 'ready' ? -1 : s.t / R.pd);
    if ((s.phase === 'locked' || s.phase === 'result') && R.swing) {
      const S = R.swing, c = ballAt(S.s), tl = s.phase === 'locked' ? s.tl : 9, stop = (s.res && s.res.hitstop) || 0;
      if (S.none || S.grade === 'MISS') b = ballAt(S.none ? s.t / R.pd : S.s + (tl * 1.3)); // 空振り：そのまま通過
      else {
        const f = Math.max(0, tl - stop), k = clamp(f / ({ 'HOME RUN': 1.0, GREAT: 0.85, HIT: 0.65, FOUL: 0.55 }[S.grade]), 0, 1);
        const T = { 'HOME RUN': [W / 2 + (S.d || 0) * 0.6, -60, 260], GREAT: [W / 2 + (S.d || 0) * 0.8, horizon + 14, 150], HIT: [W / 2 + (S.d || 0), lerp(hit.y, horizon, 0.55), 40], FOUL: [S.d < 0 ? -40 : W + 40, horizon + 30, 90] }[S.grade];
        const bx = lerp(c.x, T[0], k), by = lerp(c.y, T[1], k) - Math.sin(Math.PI * Math.min(k, 1)) * T[2] * 0.6;
        b = { x: bx, y: by, r: lerp(c.r, S.grade === 'HOME RUN' ? 2 : 3, k) };
        if (f === 0 || tl < stop + 0.02) { s.parts.burst(c.x, c.y, S.grade === 'HOME RUN' ? 3 : 1, { c: '#fff6d0', sp: 6 }); }
        g.strokeStyle = S.grade === 'HOME RUN' ? 'rgba(198,255,61,.55)' : 'rgba(255,255,255,.3)'; g.lineWidth = S.grade === 'HOME RUN' ? 3 : 2;
        g.beginPath(); for (let i = 0; i <= 20; i++) { const kk = (k * i) / 20, xx = lerp(c.x, T[0], kk), yy = lerp(c.y, T[1], kk) - Math.sin(Math.PI * kk) * T[2] * 0.6; i ? g.lineTo(xx, yy) : g.moveTo(xx, yy); } g.stroke();
        if (S.grade === 'HOME RUN' && by < horizon - 10 && s.phase === 'locked') { g.fillStyle = LIME; g.font = '900 28px "Dela Gothic One", system-ui'; g.textAlign = 'center'; g.fillText('HOME RUN!!', W / 2, horizon - 24); }
      }
    }
    if (b && b.y > -20) { g.fillStyle = '#fff'; g.beginPath(); g.arc(b.x, b.y, b.r, 0, 7); g.fill(); g.strokeStyle = '#e04848'; g.lineWidth = Math.max(1, b.r / 6); g.beginPath(); g.arc(b.x - b.r * 0.5, b.y, b.r * 0.7, -0.9, 0.9); g.stroke(); }
    if (R.swing && R.swing.grade === 'HOME RUN' && s.phase === 'locked' && s.tl < 0.25) { g.fillStyle = `rgba(255,246,208,${0.25 - s.tl})`; g.fillRect(0, 0, W, H); }
  }

  // ---------- AR03 POWER SMASH ----------
  const MATS = [
    { k: 'stone', n: '石', c: '#8d8a84', e: '#5b5852' }, { k: 'glass', n: 'ガラス', c: 'rgba(170,220,255,.55)', e: '#d8f0ff' },
    { k: 'ice', n: '氷', c: '#9fe3f0', e: '#e6fbff' }, { k: 'metal', n: '金属', c: '#9aa3ad', e: '#d9dee4' }, { k: 'crystal', n: 'クリスタル', c: '#b48cff', e: '#efe3ff' },
  ];
  GAMES.power = {
    id: 'power', name: 'POWER SMASH', ins: '頂点で叩け！', line: '往復するゲージの頂点で、最大の力を解放', input: '1タップ', rounds: 5, minRound: 2.6, btn: 'SMASH!', aspect: 0.6,
    make(ri, cfg) {
      const per = cfg.diff === 'normal' ? 1.8 : 2.0, mat = MATS[ri % MATS.length];
      const pts = Array.from({ length: 9 }, (_, i) => { const a = (i / 9) * Math.PI * 2; return [Math.cos(a) * rnd(0.8, 1.05), Math.sin(a) * rnd(0.75, 1)]; });
      const R = { ready: 0.5, text: `頂点で叩け！ · ${mat.n}`, per, mat, pts, q: 0, lock: null, lockDur: 0.7, cfg };
      R.update = (t) => {
        if (R.lock) return null;
        R.q = J.gauge(t / per); cfg.sfx.charge(R.q);
        if (t >= per * 2) { cfg.sfx.charge(-1); R.lock = { q: 0, none: true }; return { grade: 'TIME', sub: '押さなかった', hint: 'ゲージの頂点で押す' }; }
        return null;
      };
      R.down = (t) => {
        if (R.lock) return null;
        const u = ((t / per) % 1 + 1) % 1, q = J.gauge(t / per), grade = J.power(q, cfg.diff);
        R.lock = { q, u }; cfg.sfx.charge(-1); cfg.sfx.smash(mat.k, q);
        return { grade, sub: `パワー ${Math.round(q * 100)}%`, hint: tierOf(grade) >= 3 ? '' : u < 0.5 ? 'もう少し待って、頂点で' : '少し早めに（下がり始めていた）', hitstop: grade === 'MAX SMASH' ? 0.07 : 0, shake: grade === 'MAX SMASH' };
      };
      R.draw = (g, s) => drawPower(g, s, R);
      return R;
    },
  };
  function drawPower(g, s, R) {
    const { W, H } = s, cx = W * 0.44, cy = H * 0.58, rr = Math.min(W, H) * 0.2, gy = cy + rr * 0.95, mat = R.mat, L = R.lock;
    g.fillStyle = '#141318'; g.fillRect(0, 0, W, H); g.fillStyle = '#211f26'; g.fillRect(0, gy, W, H - gy);
    const q = L ? L.q : R.q, tl = s.phase === 'active' || s.phase === 'ready' ? -1 : s.tl, dmg = L && !L.none && tl >= 0.08 ? q * q : 0;
    // 地面の亀裂（MAX）
    if (dmg > 0.8) { g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 3; for (let i = 0; i < 7; i++) { const a = Math.PI + (i / 6) * Math.PI; g.beginPath(); g.moveTo(cx, gy); g.lineTo(cx + Math.cos(a) * -rr * 2.2 * Math.min(1, (tl - 0.08) * 4), gy + Math.abs(Math.sin(a)) * 18); g.stroke(); } }
    // 物体（全面粉砕なら消える）
    const gone = dmg > 0.88 && tl > 0.12;
    if (!gone) {
      g.save(); g.translate(cx, cy); if (L && tl >= 0 && tl < 0.25 && !L.none) g.translate(rnd(-1, 1) * 6 * dmg, 0);
      g.fillStyle = mat.c; g.strokeStyle = mat.e; g.lineWidth = 2; g.beginPath(); R.pts.forEach(([x, y], i) => (i ? g.lineTo(x * rr, y * rr) : g.moveTo(x * rr, y * rr))); g.closePath(); g.fill(); g.stroke();
      if (dmg > 0) { g.strokeStyle = '#111'; g.lineWidth = 2; const n = Math.floor(2 + dmg * 12); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + 0.3; g.beginPath(); g.moveTo(0, -rr * 0.2); let px = 0, py = -rr * 0.2; for (let j = 1; j <= 3; j++) { px += Math.cos(a + (j % 2 ? 0.3 : -0.3)) * rr * 0.32 * (0.4 + dmg); py += Math.sin(a + (j % 2 ? 0.3 : -0.3)) * rr * 0.32 * (0.4 + dmg); g.lineTo(px, py); } g.stroke(); } }
      g.restore();
    }
    if (L && !L.none && tl >= 0.08 && !L.fx) { L.fx = true; s.parts.burst(cx, cy - rr * 0.2, Math.floor(6 + dmg * 50), { c: mat.e, sp: 4 + dmg * 10, size: 2 + dmg * 5, grav: 0.35 }); s.parts.burst(cx, gy, Math.floor(4 + dmg * 20), { c: '#8a8070', sp: 2 + dmg * 4, size: 3, grav: -0.02, up: 1 }); }
    // ハンマー：チャージで振り上がり、確定で振り下ろす
    const ang = L ? (tl < 0 ? -0.2 - q * 1.6 : lerp(-0.2 - q * 1.6, 0.15, clamp(tl / 0.08, 0, 1))) : -0.2 - R.q * 1.6;
    g.save(); g.translate(cx + rr * 1.35, cy - rr * 0.1); g.rotate(ang); g.fillStyle = '#6b4a2b'; g.fillRect(-4, -rr * 1.5, 8, rr * 1.5); g.fillStyle = '#c9ced6'; g.fillRect(-rr * 0.45, -rr * 1.75, rr * 0.9, rr * 0.42); g.restore();
    // パワーゲージ（縦）：MAX帯・向きの矢印
    const gx = W * 0.86, gh = H * 0.7, gt = H * 0.15, maxB = R.cfg.diff === 'normal' ? 0.95 : 0.9;
    g.fillStyle = '#26252c'; g.fillRect(gx, gt, 22, gh);
    const Y = (v) => gt + gh * (1 - v);
    [[maxB, 1, LIME], [0.8, maxB, '#3ee6b5'], [0.55, 0.8, '#7ea6ff']].forEach(([lo, hi, c]) => { g.fillStyle = c; g.globalAlpha = 0.25; g.fillRect(gx, Y(hi), 22, Y(lo) - Y(hi)); g.globalAlpha = 1; });
    g.fillStyle = LIME; g.fillRect(gx - 4, gt + gh * (1 - maxB) - 1, 30, 2); g.font = '700 10px system-ui'; g.textAlign = 'left'; g.fillText('MAX', gx + 26, gt + 8);
    const yq = gt + gh * (1 - q); const grd = g.createLinearGradient(0, gt + gh, 0, gt); grd.addColorStop(0, '#7ea6ff'); grd.addColorStop(0.7, '#ffcf4a'); grd.addColorStop(1, '#ff5a5a');
    g.fillStyle = grd; g.fillRect(gx + 3, yq, 16, gt + gh - yq);
    g.fillStyle = '#fff'; g.fillRect(gx - 6, yq - 1.5, 34, 3);
    if (!L) { const up = ((s.t / R.per) % 1) < 0.5; g.fillStyle = '#fff'; g.beginPath(); g.moveTo(gx - 12, yq + (up ? 5 : -5)); g.lineTo(gx - 18, yq + (up ? 5 : -5)); g.lineTo(gx - 15, yq + (up ? -3 : 3)); g.fill(); }
    if (s.res && s.res.grade === 'MAX SMASH' && s.phase === 'result') ringFx(g, cx, cy, s.tr, LIME);
  }

  // ---------- AR04 BULLSEYE ----------
  GAMES.bullseye = {
    id: 'bullseye', name: 'BULLSEYE', ins: '真ん中を狙え！', line: '動く的の中心が照準に重なる瞬間に撃つ', input: '1タップ', rounds: 5, minRound: 2.4, btn: 'SHOOT!', aspect: 0.55,
    make(ri, cfg) {
      const T = cfg.diff === 'normal' ? 2.1 : 2.4, AR = 1.7, phi = Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2; // 端から始め、T/4 で必ず中心を通る
      const R = { ready: 0.4, text: '真ん中を狙え！', T, AR, phi, lock: null, lockDur: 0.45, cfg };
      const off = (t) => AR * Math.sin((2 * Math.PI * t) / T + phi); // 的中心のずれ（R単位）
      R.off = off;
      R.update = (t) => (!R.lock && t >= T * 2 ? ((R.lock = { t, o: off(t), none: true }), { grade: 'MISS', sub: '撃たなかった', hint: '的が照準に来る少し前に押す' }) : null);
      R.down = (t) => {
        if (R.lock) return null;
        const o = off(t), e = Math.abs(o), grade = J.bullseye(e, cfg.diff), vel = Math.cos((2 * Math.PI * t) / T + phi), approaching = o * vel < 0;
        R.lock = { t, o }; cfg.sfx.shoot(grade);
        return { grade, sub: `中心から ${Math.round(e * 50)}`, hint: tierOf(grade) >= 3 ? '' : approaching ? 'もう少し待つ（中心の手前だった）' : '少し早めに（中心を過ぎていた）' };
      };
      R.draw = (g, s) => drawBull(g, s, R);
      return R;
    },
  };
  function drawBull(g, s, R) {
    const { W, H } = s, cy = H * 0.5, Rpx = Math.min(W / (2 * R.AR + 2.6), H * 0.3), cx = W / 2;
    g.fillStyle = '#0f1016'; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255,255,255,.05)'; for (let i = 0; i < W; i += 24) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, H); g.stroke(); }
    const o = R.lock ? R.lock.o : s.phase === 'ready' ? R.off(0) : R.off(s.t), tx = cx + o * Rpx;
    const cb = R.cfg.diff === 'normal' ? 0.15 : 0.25;
    // 的：外周（HIT）・GREAT・中心帯（色＋線の太さで区別）
    [[1, '#2a3550', 2], [0.4, '#3a5a8a', 3], [cb, '#ffcf4a', 4]].forEach(([k, c, lw]) => { g.fillStyle = c; g.beginPath(); g.arc(tx, cy, Rpx * k, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.globalAlpha = 0.5; g.lineWidth = lw; g.stroke(); g.globalAlpha = 1; });
    // 照準（固定）
    let conv = 1; if (s.res && s.res.grade === 'BULLSEYE' && s.phase !== 'active') conv = 1 - easeOut((s.phase === 'locked' ? s.tl : 0.45) / 0.4) * 0.6;
    g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, 14 * conv + 4, 0, 7); g.stroke();
    g.beginPath(); g.moveTo(cx - 26, cy); g.lineTo(cx - 8, cy); g.moveTo(cx + 8, cy); g.lineTo(cx + 26, cy); g.moveTo(cx, cy - 26); g.lineTo(cx, cy - 8); g.moveTo(cx, cy + 8); g.lineTo(cx, cy + 26); g.stroke();
    // 着弾マーカー（入力時の位置を的に残す）
    if (R.lock && !R.lock.none) {
      const k = s.phase === 'locked' ? clamp(s.tl / 0.12, 0, 1) : 1;
      g.strokeStyle = '#fff6d0'; g.globalAlpha = 1 - k * 0.6; g.lineWidth = 3; g.beginPath(); g.moveTo(cx, H); g.lineTo(cx, lerp(H, cy, k)); g.stroke(); g.globalAlpha = 1;
      if (k >= 1) { g.strokeStyle = s.res && s.res.grade === 'MISS' ? 'rgba(255,255,255,.45)' : '#111'; g.lineWidth = 3; g.beginPath(); g.moveTo(cx - 6, cy - 6); g.lineTo(cx + 6, cy + 6); g.moveTo(cx + 6, cy - 6); g.lineTo(cx - 6, cy + 6); g.stroke(); }
    }
    if (s.res && s.res.grade === 'BULLSEYE' && s.phase === 'result') ringFx(g, cx, cy, s.tr, LIME);
  }

  // ---------- AR05 PERFECT SHOT ----------
  GAMES.shot = {
    id: 'shot', name: 'PERFECT SHOT', ins: 'ちょうどいい強さで！', line: 'カップまでの距離に合わせて力を決める', input: '1タップ', rounds: 5, minRound: 3.4, btn: 'SHOT!', aspect: 0.5,
    make(ri, cfg) {
      const per = cfg.diff === 'normal' ? 2.2 : 2.6, dt = ri < 2 ? 0.49 : Math.round(rnd(0.35, 0.75) * 100) / 100;
      const R = { ready: 0.5, text: ri < 2 ? 'ちょうどいい強さで！ · 光る帯で止める' : 'ちょうどいい強さで！ · カップが動いた', per, dt, p: 0, lock: null, lockDur: 1.35, cfg, wide: ri === 0 || cfg.guide };
      R.update = (t) => {
        if (R.lock) return null;
        R.p = J.gauge(t / per);
        if (t >= per * 2) { R.lock = { p: 0, none: true }; R.lockDur = 0.3; return { grade: 'TIME', sub: '打たなかった', hint: 'ゲージが光る帯に来たら押す' }; }
        return null;
      };
      R.down = (t) => {
        if (R.lock) return null;
        const p = J.gauge(t / per), D = J.shotDist(p), e = D - dt, grade = J.shot(e, cfg.diff);
        R.lock = { p, D, e }; cfg.sfx.putt();
        return { grade, sub: grade === 'HOLE IN' ? 'カップイン' : `${e < 0 ? 'カップまで' : 'カップを'} ${Math.abs(e * 100).toFixed(1)}% ${e < 0 ? '足りない' : '越えた'}`, hint: grade === 'HOLE IN' ? '' : e < 0 ? '少し強く' : '少し弱く' };
      };
      R.draw = (g, s) => drawShot(g, s, R);
      return R;
    },
  };
  function drawShot(g, s, R) {
    const { W, H } = s, m = 30, X = (d) => m + d * (W - 2 * m), gy = H * 0.56, diff = R.cfg.diff;
    g.fillStyle = '#0f1a14'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#1f5a36'; g.beginPath(); g.roundRect(m - 16, gy - 14, W - 2 * m + 32, 28, 14); g.fill();
    g.fillStyle = 'rgba(255,255,255,.25)'; for (let d = 0.1; d < 1; d += 0.1) g.fillRect(X(d) - 1, gy + 16, 2, 6);
    // カップと旗
    g.fillStyle = '#081008'; g.beginPath(); g.ellipse(X(R.dt), gy, 9, 4, 0, 0, 7); g.fill();
    g.strokeStyle = '#ddd'; g.lineWidth = 2; g.beginPath(); g.moveTo(X(R.dt), gy); g.lineTo(X(R.dt), gy - 52); g.stroke(); g.fillStyle = '#ff5a5a'; g.beginPath(); g.moveTo(X(R.dt), gy - 52); g.lineTo(X(R.dt) + 22, gy - 45); g.lineTo(X(R.dt), gy - 38); g.fill();
    // ボール
    let bx = X(0), by = gy - 3, br = 6, inCup = false;
    if (R.lock && !R.lock.none && s.phase !== 'active') {
      const tl = s.phase === 'locked' ? s.tl : 9, D = R.lock.D, fly = 0.55 * D, t1 = 0.45, t2 = 1.15;
      if (tl < t1) { const k = tl / t1; bx = X(fly * k); by = gy - 3 - Math.sin(Math.PI * k) * (20 + 70 * D); }
      else { const k = easeOut((tl - t1) / (t2 - t1)); bx = X(lerp(fly, D, k)); if (tl >= t2 && s.res && s.res.grade === 'HOLE IN') { inCup = true; br = Math.max(0, 6 - (tl - t2) * 40); } }
      if (inCup && !R.lock.cup) { R.lock.cup = true; R.cfg.sfx.cup(); }
    }
    if (br > 0) { g.fillStyle = '#fff'; g.beginPath(); g.arc(bx, by, br, 0, 7); g.fill(); }
    // パワーゲージ（推奨帯を逆算して表示）
    const gy2 = H * 0.82, gw = W - 2 * m, b = diff === 'normal' ? [0.025, 0.075, 0.15] : [0.08, 0.13, 0.2];
    const band = (tol) => [Math.sqrt(clamp(R.dt - tol, 0, 1)), Math.sqrt(clamp(R.dt + tol, 0, 1))];
    g.fillStyle = '#25252c'; g.fillRect(m, gy2, gw, 16);
    if (R.wide) { const [a, c] = band(b[2]); g.fillStyle = 'rgba(126,166,255,.3)'; g.fillRect(m + a * gw, gy2, (c - a) * gw, 16); }
    { const [a, c] = band(b[1]); g.fillStyle = 'rgba(62,230,181,.35)'; g.fillRect(m + a * gw, gy2, (c - a) * gw, 16); }
    { const [a, c] = band(b[0]); g.fillStyle = LIME; g.globalAlpha = 0.75; g.fillRect(m + a * gw, gy2, Math.max(2, (c - a) * gw), 16); g.globalAlpha = 1; }
    const p = R.lock ? R.lock.p : R.p; g.fillStyle = '#fff'; g.fillRect(m + p * gw - 2, gy2 - 6, 4, 28);
    g.fillStyle = 'rgba(255,255,255,.5)'; g.font = '10px system-ui'; g.textAlign = 'left'; g.fillText('POWER', m, gy2 - 6);
    if (s.phase === 'result' && s.res && s.res.grade === 'HOLE IN') ringFx(g, X(R.dt), gy, s.tr, LIME);
  }

  // ---------- AR06 PERFECT LANDING ----------
  GAMES.landing = {
    id: 'landing', name: 'PERFECT LANDING', ins: '長押し → 離してジャンプ', line: '押した長さで距離が決まる。中心に着地', input: '長押し', rounds: 5, minRound: 3.2, btn: 'HOLD → JUMP', aspect: 0.55, hold: true,
    make(ri, cfg) {
      const C = ri === 0 ? 0.5 : Math.round(rnd(0.38, 0.65) * 100) / 100, w = cfg.diff === 'normal' ? 0.09 : 0.12;
      const R = { ready: 0.5, text: cfg.twoTap ? '1回押してためる → もう1回でジャンプ' : '長押しでためる → 離してジャンプ', C, w, charging: null, q: 0, lock: null, lockDur: 0.95, cfg, guide: cfg.guide || ri === 0 };
      const release = (t) => {
        const hold = t - R.charging, q = J.landQ(hold), D = J.landD(q), e = Math.abs(D - C), grade = J.landing(e, cfg.diff);
        R.lock = { q, D, e, hold }; cfg.sfx.charge(-1); cfg.sfx.boing();
        return { grade, sub: `ためた時間 ${hold.toFixed(2)}秒 · 中心から ${(e * 100).toFixed(1)}`, hint: grade === 'PERFECT' ? '' : D < C ? '少し長く押す' : '少し短く押す' };
      };
      R.update = (t) => {
        if (R.lock) return null;
        if (R.charging != null) { R.q = J.landQ(t - R.charging); cfg.sfx.charge(R.q); if (t - R.charging >= 1.6) return release(R.charging + 1.6); } // 1.6秒で自動リリース
        else if (t > 5) { R.lock = { none: true }; R.lockDur = 0.2; return { grade: 'SKIP', skip: true, sub: '押さなかった', hint: '' }; }
        return null;
      };
      R.down = (t) => { if (R.lock) return null; if (R.charging == null) { R.charging = t; return null; } return cfg.twoTap ? release(t) : null; };
      R.up = (t) => (cfg.twoTap || R.lock || R.charging == null ? null : release(t));
      R.cancel = () => (R.charging != null && !R.lock ? ((R.lock = { none: true }), cfg.sfx.charge(-1), { grade: 'SKIP', skip: true, sub: '中断した（ジャンプしていない）', hint: '' }) : null);
      R.draw = (g, s) => drawLanding(g, s, R);
      return R;
    },
  };
  function drawLanding(g, s, R) {
    const { W, H } = s, m = 40, X = (x) => m + ((x + 0.06) / 0.86) * (W - 2 * m), py = H * 0.62, u = (W - 2 * m) / 0.86;
    g.fillStyle = '#10131c'; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(126,166,255,.35)'; g.lineWidth = 1; for (let i = 0; i < W; i += 14) { g.beginPath(); g.moveTo(i, H - 18); g.lineTo(i + 7, H - 8); g.lineTo(i + 14, H - 18); g.stroke(); } // 安全ネット
    g.fillStyle = '#3a3f52'; g.fillRect(X(-0.06), py, X(0.06) - X(-0.06), H - py);
    const glow = s.res && s.res.grade === 'PERFECT' && s.phase === 'result';
    g.fillStyle = glow ? LIME : '#4d5670'; g.fillRect(X(R.C - R.w), py, X(R.C + R.w) - X(R.C - R.w), H - py);
    g.fillStyle = '#ffcf4a'; g.fillRect(X(R.C) - 2, py - 4, 4, 8);
    const pb = R.cfg.diff === 'normal' ? 0.025 : 0.045; g.fillStyle = 'rgba(198,255,61,.35)'; g.fillRect(X(R.C - pb), py - 3, X(R.C + pb) - X(R.C - pb), 3);
    // キャラクター（中心 = 着地点）
    let cx = X(0), cy = py, sq = 1;
    if (R.charging != null && !R.lock) sq = 1 - R.q * 0.45;
    if (R.lock && !R.lock.none && s.phase !== 'active') {
      const tl = s.phase === 'locked' ? s.tl : 9, k = clamp(tl / 0.7, 0, 1), miss = s.res && s.res.grade === 'MISS';
      cx = X(lerp(0, R.lock.D, k)); cy = py - Math.sin(Math.PI * k) * (H * 0.3 + R.lock.D * 40);
      if (k >= 1 && miss) cy = lerp(py, H - 22, clamp((tl - 0.7) / 0.2, 0, 1));
      if (k >= 1 && !miss) sq = tl < 0.8 ? 0.8 : 1;
      if (k >= 1 && !R.lock.landed) { R.lock.landed = true; R.cfg.sfx.land(!miss); if (!miss) s.parts.burst(cx, py, 8, { c: '#ddd', sp: 3, up: 1 }); }
    }
    // 軌道ゴースト（初回・ガイド維持時）
    if (R.guide && R.charging != null && !R.lock) { const D = J.landD(R.q); g.strokeStyle = 'rgba(255,246,208,.6)'; g.setLineDash([4, 6]); g.beginPath(); for (let i = 0; i <= 24; i++) { const k = i / 24; const xx = X(D * k), yy = py - Math.sin(Math.PI * k) * (H * 0.3 + D * 40) - 14; i ? g.lineTo(xx, yy) : g.moveTo(xx, yy); } g.stroke(); g.setLineDash([]); }
    g.fillStyle = '#ffcf4a'; g.beginPath(); g.ellipse(cx, cy - 14 * sq, 11 / Math.sqrt(sq), 14 * sq, 0, 0, 7); g.fill();
    g.fillStyle = '#1a1505'; g.fillRect(cx + 2, cy - 18 * sq, 3, 3);
    if (R.charging != null && !R.lock) { g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(cx - 24, cy + 10, 48, 6); g.fillStyle = R.q >= 1 ? '#ff5a5a' : '#ffcf4a'; g.fillRect(cx - 24, cy + 10, 48 * R.q, 6); }
    if (glow) ringFx(g, X(R.C), py, s.tr, LIME);
    void u;
  }

  function ringFx(g, x, y, t, c) { const k = clamp(t / 0.6, 0, 1); g.strokeStyle = c; g.globalAlpha = 1 - k; g.lineWidth = 4 * (1 - k) + 1; g.beginPath(); g.arc(x, y, 12 + k * 70, 0, 7); g.stroke(); g.globalAlpha = 1; }

  // ================= サウンド（ゲームごとの質感） =================
  function makeSfx(FX) {
    let ac = null, out = null, eng = null, chg = null;
    const on = () => !!(FX && FX.cfg && FX.cfg.sound);
    function A() {
      if (!on()) return null;
      if (!ac) { try { ac = FX.audio(); out = ac.createGain(); out.gain.value = 0.5; const c = ac.createDynamicsCompressor(); c.threshold.value = -16; out.connect(c).connect(ac.destination); } catch (e) { ac = null; } }
      return ac;
    }
    function tone(type, f, dur, peak, f1, delay = 0) { const a = A(); if (!a) return; const t = a.currentTime + delay, o = a.createOscillator(), gn = a.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur); gn.gain.setValueAtTime(0.0001, t); gn.gain.linearRampToValueAtTime(peak, t + 0.004); gn.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(gn).connect(out); o.start(t); o.stop(t + dur + 0.05); }
    function noise(dur, peak, type, f, f1, delay = 0) { const a = A(); if (!a) return; const t = a.currentTime + delay, len = Math.floor(a.sampleRate * dur), b = a.createBuffer(1, len, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2); const s = a.createBufferSource(), fl = a.createBiquadFilter(), gn = a.createGain(); s.buffer = b; fl.type = type; fl.frequency.setValueAtTime(f, t); if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + dur); gn.gain.value = peak; s.connect(fl).connect(gn).connect(out); s.start(t); }
    function loop(cur, level, base, span, type) { // 連続音（エンジン・チャージ）。level<=0 で止める
      const a = A(); if (!a) return null;
      if (level <= 0) { if (cur) { try { cur.g.gain.setTargetAtTime(0.0001, a.currentTime, 0.03); const c = cur; setTimeout(() => c.o.stop(), 200); } catch (e) {} } return null; }
      if (!cur) { const o = a.createOscillator(), g = a.createGain(), f = a.createBiquadFilter(); o.type = type; f.type = 'lowpass'; f.frequency.value = 900; g.gain.value = 0.0001; o.connect(f).connect(g).connect(out); o.start(); cur = { o, g }; }
      cur.o.frequency.setTargetAtTime(base + level * span, a.currentTime, 0.03); cur.g.gain.setTargetAtTime(0.05 + level * 0.06, a.currentTime, 0.05);
      return cur;
    }
    return {
      engine(l) { eng = loop(eng, l, 55, 120, 'sawtooth'); },
      charge(l) { chg = loop(chg, l < 0 ? 0 : Math.max(0.02, l), 110, 420, 'triangle'); },
      brake() { noise(0.45, 0.5, 'bandpass', 2600, 900); tone('sine', 70, 0.25, 0.5, 40); },
      launch() { noise(0.3, 0.3, 'lowpass', 1500, 300); tone('sawtooth', 90, 0.4, 0.15, 180); },
      bat(gr) {
        if (gr === 'HOME RUN') { tone('sine', 95, 0.22, 0.9, 45); tone('square', 1900, 0.05, 0.25); noise(0.12, 0.6, 'highpass', 2500); tone('sine', 660, 0.6, 0.12, 990, 0.1); }
        else if (gr === 'GREAT') { tone('sine', 120, 0.16, 0.6, 60); noise(0.1, 0.45, 'highpass', 2000); }
        else if (gr === 'HIT') { tone('sine', 160, 0.12, 0.4, 90); noise(0.07, 0.3, 'highpass', 1800); }
        else if (gr === 'FOUL') { noise(0.06, 0.3, 'bandpass', 1500); }
        else noise(0.25, 0.25, 'bandpass', 600, 2400); // 空振りの風切り音
      },
      smash(mat, q) {
        const k = 0.35 + q * 0.65;
        tone('sine', 70, 0.35, 0.9 * k, 35); noise(0.5 * k + 0.1, 0.6 * k, 'lowpass', 2500, 200);
        if (mat === 'glass') { noise(0.3, 0.5 * k, 'highpass', 4000); [2200, 3100, 4100].forEach((f, i) => tone('sine', f, 0.5, 0.06 * k, null, 0.02 * i)); }
        if (mat === 'ice') { for (let i = 0; i < 5; i++) noise(0.05, 0.3 * k, 'highpass', 3000, null, 0.05 * i); }
        if (mat === 'metal') { tone('square', 220, 0.7, 0.12 * k, 180); tone('square', 331, 0.7, 0.08 * k, 270); }
        if (mat === 'crystal') [1320, 1760, 2640].forEach((f, i) => tone('sine', f, 0.9, 0.08 * k, null, 0.04 * i));
        if (mat === 'stone') noise(0.7 * k, 0.4 * k, 'lowpass', 600, 120);
      },
      shoot(gr) { tone('square', 1400, 0.03, 0.12); if (gr === 'BULLSEYE') { tone('sine', 880, 0.25, 0.2, 440, 0.05); tone('sine', 1760, 0.4, 0.08, null, 0.12); } else if (gr !== 'MISS') tone('sine', 700, 0.12, 0.12, 500, 0.04); },
      putt() { noise(0.04, 0.5, 'highpass', 3000); tone('sine', 900, 0.05, 0.15); setTimeout(() => noise(0.7, 0.08, 'lowpass', 400, 200), 450); },
      cup() { tone('sine', 520, 0.12, 0.35, 380); tone('sine', 1040, 0.3, 0.12, null, 0.08); },
      boing() { tone('sine', 180, 0.25, 0.4, 520); },
      land(ok) { if (ok) { tone('sine', 110, 0.15, 0.6, 60); noise(0.08, 0.3, 'lowpass', 800); } else noise(0.3, 0.2, 'bandpass', 900, 300); },
      result(t) { if (t >= 3) { tone('sine', 523, 0.5, 0.18); tone('sine', 784, 0.6, 0.14, null, 0.08); tone('sine', 1046, 0.7, 0.1, null, 0.16); } else if (t >= 1) tone('sine', 659, 0.35, 0.14); else tone('sine', 330, 0.2, 0.08); },
      end() { tone('sine', 392, 0.9, 0.12); tone('sine', 523, 1.1, 0.1, null, 0.15); },
      stop() { eng = loop(eng, 0); chg = loop(chg, 0); },
    };
  }

  // ================= PERFECT ENGINE：セッション =================
  // run(o)：o = { root, ids:[ゲーム], mix, cfg:{diff, guide, twoTap, chickenMode}, capMs, FX, onDone(res) }
  function run(o) {
    const FX = o.FX || window.FX || {}, sfx = makeSfx(FX), reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const cfg = Object.assign({ diff: 'easy' }, o.cfg, { sfx });
    const mix = !!o.mix, ids = o.ids, first = GAMES[ids[0]];
    const total = mix ? ids.length : first.rounds, t0 = performance.now(), deadline = t0 + (o.capMs || 45000);
    let ri = -1, game = null, R = null, phase = 'idle', tPhase = 0, res = null, done = false, raf = 0, best = null, played = 0;
    const held = { key: false, ptr: null };
    o.root.innerHTML = `<div class="wk-ghud"><span class="wk-gn" id="arName">${mix ? 'QUICK MIX' : first.name}</span><span class="ar-rd" id="arRd"></span><span class="wk-gt" id="wkT"></span><button class="wk-x" data-wk="quit">終える</button></div>
      <div class="wk-ins ar-ins" id="arIns"></div>
      <div class="ar-stage" id="arStage"><canvas id="arCv"></canvas><div class="ar-res" id="arRes"></div></div>
      <button class="ar-btn" id="arBtn" type="button"></button>
      <div class="wk-foot">${cfg.diff === 'normal' ? 'NORMAL' : 'EASY'} · Space キーでも押せる。失敗してもペナルティはない。</div>`;
    const cv = o.root.querySelector('#arCv'), stage = o.root.querySelector('#arStage'), btn = o.root.querySelector('#arBtn'), resEl = o.root.querySelector('#arRes');
    const g = cv.getContext('2d');
    let W = 0, H = 0;
    function size() { const r = stage.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1); W = r.width; H = Math.min(W * (game ? game.aspect : 0.55), innerHeight * 0.52); stage.style.height = H + 'px'; cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px'; g.setTransform(dpr, 0, 0, dpr, 0, 0); }
    // 粒子（キャンバス内）
    const P = [];
    const parts = { burst(x, y, n, op = {}) { const k = reduced ? 0.4 : 1; for (let i = 0; i < Math.ceil(n * k); i++) { const a = op.up ? -Math.PI * Math.random() : Math.random() * Math.PI * 2, sp = (op.sp || 4) * (0.4 + Math.random()); P.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (op.up || 0), l: 1, c: op.c || '#fff', s: op.size || 2.5, gr: op.grav ?? 0.25 }); } } };
    function drawParts() { for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; p.x += p.vx; p.y += p.vy; p.vy += p.gr; p.l -= 0.025; if (p.l <= 0) { P.splice(i, 1); continue; } g.globalAlpha = p.l; g.fillStyle = p.c; g.fillRect(p.x, p.y, p.s, p.s); } g.globalAlpha = 1; }

    function nextRound() {
      const now = performance.now();
      ri++;
      if (ri >= total) return end('completed');
      game = GAMES[mix ? ids[ri] : ids[0]];
      if (deadline - now < game.minRound * 1000) return end('time'); // 残り時間が足りなければ始めない
      size(); R = game.make(mix ? 0 : ri, cfg); res = null; P.length = 0;
      phase = 'ready'; tPhase = now;
      o.root.querySelector('#arName').textContent = mix ? `QUICK MIX · ${game.name}` : game.name;
      o.root.querySelector('#arRd').textContent = `${game.unit === '球' ? 'BALL' : 'ROUND'} ${String(ri + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
      o.root.querySelector('#arIns').textContent = R.text;
      btn.textContent = game.id === 'chicken' && cfg.chickenMode === 'charge' ? 'HOLD → GO' : game.id === 'landing' && cfg.twoTap ? 'TAP → TAP' : game.btn;
      btn.disabled = true; resEl.className = 'ar-res'; resEl.innerHTML = '';
    }
    function lock(r, at) {
      if (!r || phase !== 'active') return;
      res = r; phase = 'locked'; tPhase = at || performance.now(); btn.disabled = true;
      if (r.shake && !reduced) { stage.classList.remove('shake'); void stage.offsetWidth; stage.classList.add('shake'); }
      if (!r.skip && tierOf(r.grade) >= 3 && FX.haptic) FX.haptic([12, 30, 18]);
    }
    function toResult() {
      phase = 'result'; tPhase = performance.now();
      if (!res.skip) { played++; const t = tierOf(res.grade); if (t >= 1 && (!best || t > tierOf(best))) best = res.grade; sfx.result(t); }
      const t = tierOf(res.grade);
      resEl.innerHTML = `<b class="t${Math.floor(t)}">${res.grade}${t >= 3 ? '!!' : ''}</b>${res.sub ? `<span>${res.sub}</span>` : ''}${res.hint ? `<em>${res.hint}</em>` : ''}`;
      resEl.className = 'ar-res show';
    }
    function end(reason) {
      if (done) return; done = true; cancelAnimationFrame(raf); sfx.stop(); unbind();
      if (reason !== 'quit') sfx.end();
      const note = played ? `${played}${first.unit && !mix ? '球' : 'ラウンド'}${best ? ` · BEST ${best}` : ''}` : '遊んだ';
      o.onDone && o.onDone({ game: mix ? 'mix' : ids[0], note, reason });
    }
    // 入力：ACTIVE（長押しは CHARGING を含む）のときだけ受理。キーリピート・複数ポインターは無視
    const tAct = (e) => ((e && e.timeStamp ? e.timeStamp : performance.now()) - tPhase) / 1000;
    function press(e) { if (phase !== 'active' || !R) return; const r = R.down(tAct(e)); if (r) lock(r, e.timeStamp); }
    function release(e) { if (phase !== 'active' || !R || !R.up) return; const r = R.up(tAct(e)); if (r) lock(r, e.timeStamp); }
    function cancel() { if (phase === 'active' && R && R.cancel) { const r = R.cancel(); if (r) lock(r); } held.key = false; held.ptr = null; }
    const onPD = (e) => { if (held.ptr != null) return; if (e.button != null && e.button > 0) return; e.preventDefault(); held.ptr = e.pointerId; try { btn.setPointerCapture(e.pointerId); } catch (x) {} press(e); };
    const onPU = (e) => { if (held.ptr !== e.pointerId) return; held.ptr = null; release(e); };
    const onPC = (e) => { if (held.ptr === e.pointerId) cancel(); };
    const onKD = (e) => { if (e.code !== 'Space') return; e.preventDefault(); if (e.repeat || held.key) return; held.key = true; press(e); };
    const onKU = (e) => { if (e.code !== 'Space') return; e.preventDefault(); if (!held.key) return; held.key = false; release(e); };
    const onBlur = () => cancel();
    [btn, stage].forEach((el) => { el.addEventListener('pointerdown', onPD); el.addEventListener('pointerup', onPU); el.addEventListener('pointercancel', onPC); el.addEventListener('lostpointercapture', onPC); });
    addEventListener('keydown', onKD); addEventListener('keyup', onKU); addEventListener('blur', onBlur); addEventListener('resize', size);
    function unbind() { [btn, stage].forEach((el) => { el.removeEventListener('pointerdown', onPD); el.removeEventListener('pointerup', onPU); el.removeEventListener('pointercancel', onPC); el.removeEventListener('lostpointercapture', onPC); }); removeEventListener('keydown', onKD); removeEventListener('keyup', onKU); removeEventListener('blur', onBlur); removeEventListener('resize', size); }

    let lastF = performance.now(), slow = 0;
    function frame(now) {
      if (done) return;
      const dt = now - lastF; lastF = now;
      if (now >= deadline && phase !== 'result') return end('time');
      if (phase === 'active' && dt > 250) { slow++; } // 大きな処理落ちは、そのラウンドを無効にする
      const t = (now - tPhase) / 1000;
      if (phase === 'ready' && t >= R.ready) { phase = 'active'; tPhase = now; btn.disabled = false; }
      else if (phase === 'active') {
        if (slow) { slow = 0; R.cancel && R.cancel(); res = { grade: 'SKIP', skip: true, sub: '画面が止まったので、このラウンドは数えない', hint: '' }; phase = 'locked'; tPhase = now; R.lockDur = 0.2; btn.disabled = true; sfx.engine(0); sfx.charge(-1); }
        else { const r = R.update(t); if (r) lock(r, now); }
      } else if (phase === 'locked' && t >= R.lockDur) toResult();
      else if (phase === 'result' && t >= (res && res.skip ? 0.7 : 1.0)) { if (deadline - now < 300) return end('time'); nextRound(); if (done) return; }
      const ts = (now - tPhase) / 1000;
      const s = { W, H, phase, t: phase === 'active' ? ts : phase === 'ready' ? 0 : R._tAct || 0, tl: phase === 'locked' ? ts : phase === 'result' ? 9 : 0, tr: phase === 'result' ? ts : 0, res, parts };
      if (phase === 'active') R._tAct = ts;
      g.clearRect(0, 0, W, H); R.draw(g, s); drawParts();
      const left = deadline - now, el = o.root.querySelector('#wkT'); if (el) el.textContent = Math.max(0, Math.ceil(left / 1000)) + 's';
      raf = requestAnimationFrame(frame);
    }
    nextRound(); if (!done) raf = requestAnimationFrame(frame);
    return { stop() { if (!done) { done = true; cancelAnimationFrame(raf); sfx.stop(); unbind(); } } };
  }

  // ================= W06 TRACE：なぞる（スコア・時間内の達成を求めない） =================
  function trace(o) {
    const FX = o.FX || window.FX || {}, sfx = makeSfx(FX), t0 = performance.now(), cap = 40000;
    o.root.innerHTML = `<div class="wk-ghud"><span class="wk-gn">TRACE</span><span class="ar-rd" id="arRd"></span><span class="wk-gt" id="wkT"></span><button class="wk-x" data-wk="quit">終える</button></div>
      <div class="wk-ins">光の道を、指やマウスでなぞる</div>
      <div class="ar-stage" id="arStage" style="touch-action:none"><canvas id="arCv"></canvas></div>
      <div class="wk-foot">正確でなくていい。ゆっくり、気持ちよく。3本なぞると終わる。</div>`;
    const stage = o.root.querySelector('#arStage'), cv = o.root.querySelector('#arCv'), g = cv.getContext('2d');
    let W = 0, H = 0, path = [], prog = 0, n = 0, done = false, raf = 0, trail = [], down = false, last = 0;
    function size() { const r = stage.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1); W = r.width; H = Math.min(W * 0.6, innerHeight * 0.5); stage.style.height = H + 'px'; cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px'; g.setTransform(dpr, 0, 0, dpr, 0, 0); }
    function newPath() {
      size(); const amp = rnd(0.18, 0.3) * H, f = rnd(1.2, 2.2), ph = rnd(0, 6), N = 120;
      path = Array.from({ length: N }, (_, i) => { const k = i / (N - 1); return { x: lerp(W * 0.08, W * 0.92, k), y: H / 2 + Math.sin(k * Math.PI * 2 * f / 2 + ph) * amp * Math.sin(Math.PI * k * 0.9 + 0.2) }; });
      prog = 0; o.root.querySelector('#arRd').textContent = `${n + 1} / 3`;
    }
    const pt = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    function move(e) {
      if (!down) return; const p = pt(e); trail.push({ ...p, l: 1 });
      for (let i = prog; i < Math.min(path.length, prog + 14); i++) { const q = path[i]; if (Math.hypot(q.x - p.x, q.y - p.y) < 30) { prog = i + 1; } }
      const now = performance.now(); if (now - last > 90) { last = now; sfx.result(prog / path.length > 0.5 ? 1 : 0); }
      if (prog >= path.length - 1) { n++; FX.sparks && FX.sparks(e.clientX, e.clientY, 18, { speed: 8 }); sfx.result(3); if (n >= 3) return end(); newPath(); }
    }
    const onD = (e) => { e.preventDefault(); down = true; try { stage.setPointerCapture(e.pointerId); } catch (x) {} move(e); };
    const onU = () => { down = false; };
    stage.addEventListener('pointerdown', onD); stage.addEventListener('pointermove', move); stage.addEventListener('pointerup', onU); stage.addEventListener('pointercancel', onU);
    function frame(now) {
      if (done) return;
      if (now - t0 > cap) return end();
      g.clearRect(0, 0, W, H); g.fillStyle = '#0e0f16'; g.fillRect(0, 0, W, H);
      g.lineCap = 'round'; g.lineJoin = 'round';
      g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 22; g.beginPath(); path.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke();
      const grd = g.createLinearGradient(0, 0, W, 0); grd.addColorStop(0, '#7ea6ff'); grd.addColorStop(0.5, '#3ee6b5'); grd.addColorStop(1, '#ffcf4a');
      g.strokeStyle = grd; g.lineWidth = 8; g.shadowColor = '#3ee6b5'; g.shadowBlur = 14; g.beginPath(); path.slice(0, prog + 1).forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke(); g.shadowBlur = 0;
      const head = path[Math.min(prog, path.length - 1)]; g.fillStyle = '#fff6d0'; g.beginPath(); g.arc(head.x, head.y, 7 + Math.sin(now / 200) * 2, 0, 7); g.fill();
      for (let i = trail.length - 1; i >= 0; i--) { const p = trail[i]; p.l -= 0.04; if (p.l <= 0) { trail.splice(i, 1); continue; } g.globalAlpha = p.l * 0.6; g.fillStyle = '#fff'; g.beginPath(); g.arc(p.x, p.y, 4, 0, 7); g.fill(); } g.globalAlpha = 1;
      const el = o.root.querySelector('#wkT'); if (el) el.textContent = Math.max(0, Math.ceil((cap - (now - t0)) / 1000)) + 's';
      raf = requestAnimationFrame(frame);
    }
    function end() { if (done) return; done = true; cancelAnimationFrame(raf); sfx.end(); stage.removeEventListener('pointerdown', onD); stage.removeEventListener('pointermove', move); o.onDone && o.onDone({ game: 'trace', note: n ? `${n}本 なぞった` : 'ゆっくり なぞった' }); }
    newPath(); raf = requestAnimationFrame(frame);
    return { stop() { if (!done) { done = true; cancelAnimationFrame(raf); sfx.stop(); } } };
  }

  window.Arcade = { J, GAMES, TIER, run, trace, ids: ['homerun', 'chicken', 'power', 'bullseye', 'shot', 'landing'] };
})();
