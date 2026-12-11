/* RESET ENGINE：SMASH / WIPE
   スコア・敗北・時間切れペナルティなし。終了は一度だけ。 */
window.Games = (() => {
  const root = document.getElementById('game');
  const cv = document.getElementById('gameCanvas');
  const ctx = cv.getContext('2d');
  let W, H, dpr, raf = 0, cur = null;

  function size() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const mult = () => FX.mult();
  const hint = (t) => { const h = root.querySelector('.ghint'); h.textContent = t; h.style.opacity = t ? 1 : 0; };

  // 共通：パーティクル
  let parts = [];
  function stepParts(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life -= p.decay * dt;
      if (p.life <= 0 || p.y > H + 80) { parts.splice(i, 1); continue; }
      p.vx *= Math.pow(p.drag ?? 0.985, dt); p.vy = p.vy * Math.pow(p.drag ?? 0.985, dt) + (p.g ?? 0.5) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.r = (p.r || 0) + (p.vr || 0) * dt;
      if (p.bounce && p.y > H - 4) { p.y = H - 4; p.vy *= -p.bounce; }
      ctx.globalAlpha = Math.min(1, p.life * 2);
      ctx.fillStyle = p.c; ctx.strokeStyle = p.c;
      if (p.shape === 'tri') {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.beginPath();
        ctx.moveTo(0, -p.s); ctx.lineTo(p.s * 0.8, p.s * 0.6); ctx.lineTo(-p.s * 0.7, p.s * 0.5); ctx.closePath();
        ctx.fill(); ctx.globalAlpha *= 0.8; ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 0.6; ctx.stroke(); ctx.restore();
      } else if (p.shape === 'rock') {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.beginPath();
        p.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill(); ctx.restore();
      } else if (p.shape === 'ring') {
        p.rad += (p.max - p.rad) * 0.15 * dt; ctx.lineWidth = 2 * p.life; ctx.beginPath(); ctx.arc(p.x, p.y, p.rad, 0, 7); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.2, p.s * (p.shrink ? p.life : 1)), 0, 7); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  // ================= SMASH =================
  const MATS = ['glass', 'stone', 'soft', 'bubble'];
  function smash(done) {
    let objs = [], shake = 0, ended = false, endAt = 0, start = performance.now(), down = false, holding = null;
    const n = 8 + ((Math.random() * 5) | 0);
    const base = Math.min(W, H) * 0.085 + 18;
    // 重ならないように配置
    for (let i = 0; i < n; i++) {
      let tries = 0, o;
      do {
        o = { x: rnd(base * 1.3, W - base * 1.3), y: rnd(base * 1.8 + 50, H - base * 1.6), r: rnd(base * 0.75, base * 1.2), m: MATS[i % 4], seed: Math.random() * 10, sc: 1, hitAt: 0, dead: false };
      } while (tries++ < 60 && objs.some((p) => Math.hypot(p.x - o.x, p.y - o.y) < p.r + o.r + 14));
      o.pts = []; const k = o.m === 'stone' ? 9 : 6;
      for (let j = 0; j < k; j++) { const a = (j / k) * Math.PI * 2; o.pts.push([Math.cos(a) * rnd(o.m === 'stone' ? 0.75 : 0.92, 1.05), Math.sin(a) * rnd(o.m === 'stone' ? 0.75 : 0.92, 1.05)]); }
      objs.push(o);
    }
    hint('タップで壊す');

    function drawObj(o, t) {
      const bob = Math.sin(t / 900 + o.seed) * 3;
      let s = o.sc;
      if (o.hitAt) { const e = t - o.hitAt; s = e < 60 ? 1 - (e / 60) * 0.18 : 0.82; }
      if (holding === o) s = Math.max(0.6, 1 - (t - o.holdAt) / 700);
      ctx.save(); ctx.translate(o.x, o.y + bob);
      if (o.m === 'soft') ctx.scale(s * (1 + (1 - s) * 0.9), s * (1 - (1 - s) * 0.3)); else ctx.scale(s, s);
      const r = o.r;
      if (o.m === 'glass') {
        ctx.beginPath(); o.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * r, y * r) : ctx.moveTo(x * r, y * r))); ctx.closePath();
        const g = ctx.createLinearGradient(-r, -r, r, r); g.addColorStop(0, 'rgba(170,230,255,.45)'); g.addColorStop(1, 'rgba(80,140,220,.12)');
        ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = 'rgba(210,245,255,.85)'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-r * 0.5, -r * 0.35); ctx.lineTo(-r * 0.1, -r * 0.6); ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 3; ctx.stroke();
      } else if (o.m === 'stone') {
        ctx.beginPath(); o.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * r, y * r) : ctx.moveTo(x * r, y * r))); ctx.closePath();
        const g = ctx.createRadialGradient(-r * 0.3, -r * 0.4, r * 0.1, 0, 0, r * 1.1); g.addColorStop(0, '#8d877f'); g.addColorStop(1, '#3d3a37');
        ctx.fillStyle = g; ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,.25)'; for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(Math.cos(i * 2.1 + o.seed) * r * 0.5, Math.sin(i * 1.7 + o.seed) * r * 0.5, 2.5, 0, 7); ctx.fill(); }
      } else if (o.m === 'soft') {
        const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r); g.addColorStop(0, '#ffb3cd'); g.addColorStop(1, '#e24b82');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r * 0.95, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.ellipse(-r * 0.35, -r * 0.4, r * 0.25, r * 0.14, -0.6, 0, 7); ctx.fill();
      } else {
        const g = ctx.createRadialGradient(0, 0, r * 0.5, 0, 0, r); g.addColorStop(0, 'rgba(120,200,255,.03)'); g.addColorStop(0.8, 'rgba(200,140,255,.18)'); g.addColorStop(1, 'rgba(140,255,230,.5)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r * 0.9, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.beginPath(); ctx.ellipse(-r * 0.4, -r * 0.45, r * 0.16, r * 0.08, -0.7, 0, 7); ctx.fill();
      }
      ctx.restore();
    }

    function breakObj(o, last) {
      if (o.dead) return; o.dead = true; // 二重計上しない
      const m = Math.max(0.4, mult()) * (last ? 1.8 : 1), x = o.x, y = o.y, r = o.r;
      if (o.m === 'glass') {
        for (let i = 0; i < 40 * m; i++) { const a = rnd(0, 7), s = rnd(2, 14); parts.push({ shape: 'tri', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 3, s: rnd(2, 8), c: pick(['rgba(180,235,255,.8)', 'rgba(120,190,255,.6)', '#fff']), r: rnd(0, 6), vr: rnd(-0.4, 0.4), life: 1, decay: rnd(0.012, 0.025) }); }
        FX.sound.glass(); shake = Math.max(shake, 3);
      } else if (o.m === 'stone') {
        for (let i = 0; i < 12 * m; i++) { const a = rnd(0, 7), s = rnd(2, 9), sz = rnd(5, r * 0.35), pts = []; for (let j = 0; j < 5; j++) { const b = (j / 5) * 7; pts.push([Math.cos(b) * sz * rnd(0.6, 1), Math.sin(b) * sz * rnd(0.6, 1)]); } parts.push({ shape: 'rock', pts, x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 5, g: 0.9, c: pick(['#5b5650', '#77716a', '#3f3c38']), r: 0, vr: rnd(-0.2, 0.2), life: 1, decay: 0.01, drag: 0.99, bounce: 0.3 }); }
        for (let i = 0; i < 30 * m; i++) { const a = rnd(0, 7), s = rnd(0.5, 4); parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, g: -0.02, s: rnd(4, 12), c: 'rgba(160,150,140,.18)', life: 1, decay: 0.012, drag: 0.95 }); }
        FX.sound.stone(); shake = Math.max(shake, 10); FX.haptic(40);
      } else if (o.m === 'soft') {
        for (let i = 0; i < 26 * m; i++) { const a = rnd(0, 7), s = rnd(2, 11); parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 4, s: rnd(3, 9), c: pick(['#ff7aa8', '#ffb3cd', '#e24b82']), life: 1, decay: 0.012, g: 0.6, bounce: 0.55, shrink: true }); }
        FX.sound.soft(); shake = Math.max(shake, 4); FX.haptic(15);
      } else {
        parts.push({ shape: 'ring', x, y, rad: r * 0.8, max: r * 1.6, c: 'rgba(200,255,240,.8)', life: 1, decay: 0.06, g: 0 });
        for (let i = 0; i < 18 * m; i++) { const a = rnd(0, 7), s = rnd(2, 7); parts.push({ x: x + Math.cos(a) * r * 0.8, y: y + Math.sin(a) * r * 0.8, vx: Math.cos(a) * s, vy: Math.sin(a) * s, s: rnd(1, 3), c: pick(['#bff', '#dbf', '#fff']), life: 1, decay: 0.03, g: 0.15 }); }
        FX.sound.bubble(); FX.haptic(8);
      }
      if (last) { FX.sound.boom(0.9, 4); shake = 16; parts.push({ shape: 'ring', x, y, rad: 10, max: Math.max(W, H), c: 'rgba(255,255,255,.6)', life: 1, decay: 0.025, g: 0 }); }
    }

    function hitAt(x, y, fromDrag) {
      for (const o of objs) {
        if (o.dead || o.hitAt) continue;
        if (Math.hypot(o.x - x, o.y - y) < o.r * 1.05) {
          if (o.m === 'soft' && !fromDrag) { holding = o; o.holdAt = performance.now(); return; } // 押し潰す
          trigger(o);
          return;
        }
      }
    }
    function trigger(o) {
      if (o.hitAt || o.dead) return;
      o.hitAt = performance.now(); hint('');
      setTimeout(() => {
        const alive = objs.filter((p) => !p.dead && p !== o).length;
        breakObj(o, alive === 0);
        if (alive === 0) finish(650);
      }, 120);
    }
    function finish(silence) {
      if (ended) return; ended = true; endAt = performance.now() + silence + 900;
      objs.forEach((o) => { if (!o.dead) o.fading = performance.now(); });
    }

    const onDown = (e) => { down = true; const p = pt(e); hitAt(p.x, p.y, false); };
    const onMove = (e) => { if (!down) return; const p = pt(e); hitAt(p.x, p.y, true); };
    const onUp = () => { down = false; if (holding) { const o = holding; holding = null; trigger(o); } };
    cv.addEventListener('pointerdown', onDown); cv.addEventListener('pointermove', onMove); addEventListener('pointerup', onUp);

    function frame(t) {
      const dt = 1;
      const sx = shake ? rnd(-shake, shake) : 0, sy = shake ? rnd(-shake, shake) : 0; shake *= 0.85; if (shake < 0.3) shake = 0;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const bg = ctx.createRadialGradient(W / 2, H * 0.4, 10, W / 2, H / 2, Math.max(W, H) * 0.8);
      bg.addColorStop(0, '#1a1622'); bg.addColorStop(1, '#060608'); ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      ctx.translate(sx, sy);
      if (holding && t - holding.holdAt > 280) { const o = holding; holding = null; trigger(o); }
      for (const o of objs) {
        if (o.dead) continue;
        if (o.fading) { const k = 1 - (t - o.fading) / 900; if (k <= 0) { o.dead = true; continue; } ctx.globalAlpha = k; }
        drawObj(o, t); ctx.globalAlpha = 1;
      }
      stepParts(dt);
      if (!ended && t - start > 40000) finish(0); // 最大40秒で穏やかに終了
      if (ended && t > endAt && parts.length < 5) { stop(); done(); return; }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return () => { cv.removeEventListener('pointerdown', onDown); cv.removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); };
  }

  // ================= WIPE =================
  function wipe(done) {
    const fog = document.createElement('canvas'); const f = fog.getContext('2d', { willReadFrequently: true });
    const FW = Math.ceil(W / 2), FH = Math.ceil(H / 2); // 半分の解像度で判定
    fog.width = FW; fog.height = FH;
    // 霧：ノイズを拡大して描く
    const nz = document.createElement('canvas'); nz.width = 64; nz.height = 64; const nc = nz.getContext('2d');
    const img = nc.createImageData(64, 64);
    for (let i = 0; i < img.data.length; i += 4) { const v = 90 + Math.random() * 50; img.data[i] = v; img.data[i + 1] = v + 4; img.data[i + 2] = v + 10; img.data[i + 3] = 255; }
    nc.putImageData(img, 0, 0);
    f.imageSmoothingEnabled = true; f.drawImage(nz, 0, 0, FW, FH);
    f.fillStyle = 'rgba(70,72,80,.55)'; f.fillRect(0, 0, FW, FH);
    for (let i = 0; i < 40; i++) { f.fillStyle = `rgba(${pick(['40,40,46', '120,118,110', '90,95,100'])},${rnd(0.1, 0.3)})`; f.beginPath(); f.arc(rnd(0, FW), rnd(0, FH), rnd(10, 80), 0, 7); f.fill(); }

    // 完成後の世界：オリジナルの抽象グラデーション
    const blobs = Array.from({ length: 6 }, () => ({ x: rnd(0, 1), y: rnd(0, 1), r: rnd(0.25, 0.5), c: pick(['#ff7a59', '#ffcf6b', '#6be4ff', '#b48bff', '#ff5fa2', '#5fffc1']) }));
    const amb = FX.sound.ambient();
    let down = false, lastP = null, cleared = 0, ended = false, fadeStart = 0, endAt = 0, start = performance.now(), lastCheck = 0;
    const brush = Math.max(34, Math.min(W, H) * 0.09) / 2;
    hint('なぞって、晴らす');

    function scrub(p) {
      f.globalCompositeOperation = 'destination-out';
      f.lineCap = 'round'; f.lineJoin = 'round'; f.lineWidth = brush * 2;
      f.beginPath();
      if (lastP) { f.moveTo(lastP.x / 2, lastP.y / 2); f.lineTo(p.x / 2, p.y / 2); } else { f.arc(p.x / 2, p.y / 2, brush, 0, 7); f.fill(); }
      f.stroke(); f.globalCompositeOperation = 'source-over';
      const sp = lastP ? Math.hypot(p.x - lastP.x, p.y - lastP.y) : 0;
      const k = Math.min(6, sp / 6) * mult();
      for (let i = 0; i < k; i++) parts.push({ x: p.x + rnd(-brush, brush), y: p.y + rnd(-brush, brush), vx: rnd(-3, 3) + (lastP ? (p.x - lastP.x) * 0.15 : 0), vy: rnd(-3, 1), s: rnd(1.5, 3.5), c: 'rgba(220,240,255,.8)', life: 1, decay: 0.03, g: 0.25 });
      lastP = p;
      if (!hinted) { hinted = true; hint(''); }
    }
    let hinted = false;
    function measure() {
      const d = f.getImageData(0, 0, FW, FH).data; let clear = 0, tot = 0;
      for (let i = 3; i < d.length; i += 4 * 37) { tot++; if (d[i] < 40) clear++; }
      cleared = clear / tot; amb.set(cleared);
      if (cleared > 0.85 && !ended) finish();
    }
    function finish() { if (ended) return; ended = true; fadeStart = performance.now(); endAt = fadeStart + 1400 + 900; FX.sound.chime(4); amb.set(1); }

    const onDown = (e) => { down = true; lastP = null; scrub(pt(e)); };
    const onMove = (e) => { if (down && !ended) scrub(pt(e)); };
    const onUp = () => { down = false; lastP = null; };
    cv.addEventListener('pointerdown', onDown); cv.addEventListener('pointermove', onMove); addEventListener('pointerup', onUp);

    function frame(t) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#2a1f3d'; ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';
      blobs.forEach((b, i) => {
        const x = (b.x + Math.sin(t / 4000 + i) * 0.05) * W, y = (b.y + Math.cos(t / 5000 + i) * 0.05) * H, r = b.r * Math.max(W, H);
        const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, b.c); g.addColorStop(1, 'transparent');
        ctx.globalAlpha = 0.95; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      });
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      let fa = 1; if (ended) fa = Math.max(0, 1 - (t - fadeStart) / 1400); // 残りは自動で溶ける
      if (fa > 0) { ctx.globalAlpha = fa; ctx.drawImage(fog, 0, 0, W, H); ctx.globalAlpha = 1; }
      stepParts(1);
      if (!ended && t - lastCheck > 350) { lastCheck = t; measure(); }
      if (!ended && t - start > 60000) finish(); // 最大60秒
      if (ended && t > endAt) { amb.stop(); stop(); done(); return; }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return () => { amb.stop(); cv.removeEventListener('pointerdown', onDown); cv.removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); };
  }

  function pt(e) { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

  let cleanup = null;
  function start(name, onDone) {
    stop(); size(); parts = [];
    root.querySelector('.gtitle').textContent = name.toUpperCase();
    let finished = false;
    const done = () => { if (finished) return; finished = true; onDone(); }; // 終了は一度だけ
    cur = name;
    cleanup = (name === 'wipe' ? wipe : smash)(done);
    return done;
  }
  function stop() {
    cancelAnimationFrame(raf); raf = 0;
    if (cleanup) { const c = cleanup; cleanup = null; c(); }
    parts = [];
  }
  return { start, stop };
})();
