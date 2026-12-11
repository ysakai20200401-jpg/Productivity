/* FX: パーティクル・画面演出・効果音・振動  */
window.FX = (() => {
  const cfg = { intensity: 'std', sound: true, vibe: true, shake: true, reduced: false };
  const mult = () => (cfg.reduced ? 0.3 : { quiet: 0.35, std: 1, loud: 1.8 }[cfg.intensity] || 1);

  // ---------- canvas ----------
  const cv = document.getElementById('fx');
  const ctx = cv.getContext('2d');
  let W = 0, H = 0;
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  addEventListener('resize', resize); resize();

  const P = []; // all particles
  let running = false, timeScale = 1, slowUntil = 0, last = 0;

  function add(p) { P.push(p); if (!running) { running = true; last = performance.now(); requestAnimationFrame(tick); } }

  function tick(now) {
    let dt = Math.min(48, now - last) / 16.67; last = now;
    if (now < slowUntil) dt *= timeScale;
    ctx.clearRect(0, 0, W, H);
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.life -= p.decay * dt;
      if (p.life <= 0 || p.y > H + 120) { P.splice(i, 1); continue; }
      draw[p.k](p, dt);
    }
    ctx.globalAlpha = 1;
    if (P.length) requestAnimationFrame(tick);
    else { running = false; ctx.clearRect(0, 0, W, H); }
  }

  const draw = {
    spark(p, dt) {
      p.vx *= Math.pow(0.95, dt); p.vy = p.vy * Math.pow(0.95, dt) + 0.42 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      ctx.globalAlpha = Math.min(1, p.life * 1.6);
      ctx.strokeStyle = p.c; ctx.lineWidth = p.s; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 1.6, p.y - p.vy * 1.6); ctx.stroke();
    },
    dot(p, dt) {
      p.vx *= Math.pow(0.96, dt); p.vy = p.vy * Math.pow(0.96, dt) + (p.g ?? 0.3) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      ctx.globalAlpha = Math.min(1, p.life * 1.5); ctx.fillStyle = p.c;
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.1, p.s * p.life), 0, 7); ctx.fill();
    },
    confetti(p, dt) {
      if (p.float) { p.vx += Math.sin((p.y + p.seed) * 0.02) * 0.08 * dt; p.vy = Math.min(p.vy + 0.04 * dt, 3.2); }
      else { p.vx *= Math.pow(0.96, dt); p.vy = p.vy * Math.pow(0.96, dt) + 0.35 * dt; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
      ctx.globalAlpha = Math.min(1, p.life * 2); ctx.fillStyle = p.c;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.scale(1, Math.cos(p.r * 2));
      ctx.fillRect(-p.s, -p.s * 0.4, p.s * 2, p.s * 0.8); ctx.restore();
    },
    shard(p, dt) {
      p.vx *= Math.pow(0.985, dt); p.vy += 0.75 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
      ctx.globalAlpha = Math.min(1, p.life * 2.5);
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
      ctx.fillStyle = p.c; ctx.strokeStyle = p.e || '#000'; ctx.lineWidth = 1;
      ctx.beginPath(); p.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
      ctx.fill(); ctx.stroke(); ctx.restore();
    },
    char(p, dt) {
      p.vx *= Math.pow(0.985, dt); p.vy += 0.65 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
      ctx.globalAlpha = Math.min(1, p.life * 2);
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
      ctx.font = `900 ${p.s * (1 + (1 - p.life) * 0.5)}px ${p.f}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = p.c;
      ctx.fillText(p.ch, 0, 0); ctx.restore();
    },
    dust(p, dt) { // 静かに沈んで消える（DISSOLVE）
      p.vx *= Math.pow(0.97, dt); p.vy = p.vy * Math.pow(0.97, dt) + 0.02 * dt;
      p.x += p.vx * dt + Math.sin((p.life + p.seed) * 6) * 0.15; p.y += p.vy * dt;
      ctx.globalAlpha = p.life * 0.7; ctx.fillStyle = p.c;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, 7); ctx.fill();
    },
    ring(p) {
      p.rad += (p.max - p.rad) * 0.13;
      ctx.globalAlpha = Math.max(0, p.life); ctx.strokeStyle = p.c; ctx.lineWidth = p.w * p.life;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.rad, 0, 7); ctx.stroke();
    },
    slash(p) {
      const t = 1 - p.life;
      ctx.globalAlpha = p.life; ctx.strokeStyle = p.c; ctx.lineWidth = 6 * p.life + 1; ctx.lineCap = 'round';
      const k = Math.min(1, t * 4);
      ctx.beginPath(); ctx.moveTo(p.x1, p.y1); ctx.lineTo(p.x1 + (p.x2 - p.x1) * k, p.y1 + (p.y2 - p.y1) * k); ctx.stroke();
    },
  };

  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];
  const accent = () => getComputedStyle(document.body).getPropertyValue('--accent').trim() || '#ff5a1f';
  const accent2 = () => getComputedStyle(document.body).getPropertyValue('--accent2').trim() || '#ffd23f';
  const HOT = ['#ff5a1f', '#ffd23f', '#ff8a00', '#ffffff', '#ff2d6f', '#38e1ff'];

  function sparks(x, y, n, opts = {}) {
    n = Math.round(n * mult());
    const cols = opts.colors || HOT;
    for (let i = 0; i < n; i++) {
      const a = rnd(0, Math.PI * 2), s = rnd(3, opts.speed || 22);
      const conf = Math.random() < (opts.confetti ?? 0.35);
      add(conf
        ? { k: 'confetti', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 3, s: rnd(3, 7), c: pick(cols), r: rnd(0, 6), vr: rnd(-0.3, 0.3), life: 1, decay: rnd(0.008, 0.016) }
        : { k: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 3, s: rnd(1.5, 3.5), c: pick(cols), life: 1, decay: rnd(0.015, 0.03) });
    }
  }
  function ring(x, y, opts = {}) {
    add({ k: 'ring', x, y, rad: 4, max: (opts.max || 200) * Math.sqrt(mult()), w: opts.w || 8, c: opts.c || accent2(), life: 1, decay: opts.decay || 0.035, delay: opts.delay || 0 });
  }

  // カード（白い板）を割る
  function shatter(el, opts = {}) {
    const rect = el.getBoundingClientRect();
    const cx = opts.x ?? rect.left + rect.width / 2, cy = opts.y ?? rect.top + rect.height / 2;
    const power = opts.power ?? 0.5; // 0..1 ラウンドが進むほど強く
    const m = mult();
    // 文字
    const txt = el.querySelector('.txt');
    if (txt && txt.firstChild) {
      const st = getComputedStyle(txt), node = txt.firstChild, range = document.createRange();
      for (let i = 0; i < node.length; i++) {
        range.setStart(node, i); range.setEnd(node, i + 1);
        const r = range.getBoundingClientRect(); if (!r.width) continue;
        const dir = opts.slash ? Math.sign(opts.slash) : 0;
        add({ k: 'char', ch: node.data[i], x: r.left + r.width / 2, y: r.top + r.height / 2,
          vx: dir ? dir * rnd(6, 20) : (r.left - cx) * 0.06 + rnd(-10, 10), vy: rnd(-16, -5),
          r: 0, vr: rnd(-0.4, 0.4), s: parseFloat(st.fontSize), f: st.fontFamily, c: '#141414', life: 1, decay: rnd(0.008, 0.014) });
      }
    }
    // 板の破片（不規則な多角形）
    const n = Math.round((18 + power * 22) * Math.max(0.5, m));
    for (let i = 0; i < n; i++) {
      const sz = rnd(8, 34), pts = [];
      const sides = 3 + ((Math.random() * 3) | 0);
      for (let j = 0; j < sides; j++) { const a = (j / sides) * Math.PI * 2 + rnd(-0.4, 0.4); pts.push([Math.cos(a) * sz * rnd(0.5, 1), Math.sin(a) * sz * rnd(0.4, 0.9)]); }
      const x = rect.left + Math.random() * rect.width, y = rect.top + Math.random() * rect.height;
      const dir = opts.slash ? Math.sign(opts.slash) : 0;
      add({ k: 'shard', x, y, pts, vx: dir ? dir * rnd(4, 22) + rnd(-3, 3) : (x - cx) * 0.08 + rnd(-12, 12), vy: rnd(-17, -3),
        r: rnd(0, 6), vr: rnd(-0.35, 0.35), c: Math.random() < 0.8 ? '#ece7dc' : '#b9b2a3', e: '#5a554c', life: 1, decay: rnd(0.008, 0.016) });
    }
    sparks(cx, cy, 70 + power * 140, { speed: 16 + power * 12 });
    ring(cx, cy, { max: 160 + power * 120 });
    if (power > 0.5) ring(cx, cy, { max: 260 + power * 120, delay: 5, w: 4, c: accent() });
    if (opts.slash) {
      const y = cy + rnd(-6, 6);
      add({ k: 'slash', x1: rect.left - 30, y1: y + 10, x2: rect.right + 30, y2: y - 10, c: '#fff', life: 1, decay: 0.05 });
    }
  }

  function dissolve(el) { // 静かに溶かす
    const rect = el.getBoundingClientRect();
    const n = Math.round(70 * Math.max(0.5, mult()));
    for (let i = 0; i < n; i++) {
      add({ k: 'dust', x: rect.left + Math.random() * rect.width, y: rect.top + Math.random() * rect.height,
        vx: rnd(-0.4, 0.4), vy: rnd(0.2, 1), s: rnd(1, 3), c: '#cfc9bd', seed: Math.random() * 10, life: 1, decay: rnd(0.006, 0.012) });
    }
  }

  function confettiRain(n = 200) {
    n = Math.round(n * mult());
    const cols = ['#ff5a1f', '#ffd23f', '#ff2d6f', '#38e1ff', '#7cff4f', '#ffffff'];
    for (let i = 0; i < n; i++) {
      add({ k: 'confetti', float: true, x: Math.random() * W, y: -20 - Math.random() * H * 0.9, vx: rnd(-1.5, 1.5), vy: rnd(1.5, 3),
        s: rnd(4, 8), c: pick(cols), r: rnd(0, 6), vr: rnd(-0.2, 0.2), seed: Math.random() * 100, life: 1, decay: 0.0028 });
    }
  }
  function firework(x, y) {
    const c = pick(['#ff5a1f', '#ffd23f', '#ff2d6f', '#38e1ff', '#7cff4f']);
    sparks(x, y, 90, { colors: [c, c, '#fff'], speed: 12, confetti: 0.25 });
    ring(x, y, { max: 120, w: 3, c });
  }
  function softGlow(x, y, c) { // ステージクリアなどの軽い報酬
    for (let i = 0; i < Math.round(36 * Math.max(0.5, mult())); i++) {
      const a = rnd(0, Math.PI * 2), s = rnd(1, 6);
      add({ k: 'dot', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, g: -0.02, s: rnd(1.5, 3.5), c: c || accent2(), life: 1, decay: rnd(0.012, 0.022) });
    }
    ring(x, y, { max: 110, w: 3, c: c || accent2(), decay: 0.03 });
  }

  function slowmo(ms, scale) { if (cfg.reduced) return; timeScale = scale; slowUntil = performance.now() + ms; }

  // ---------- 画面 ----------
  const flashEl = document.getElementById('flash');
  function flash(o = 0.5, color = '#fff') {
    if (cfg.reduced) o = Math.min(o, 0.1);
    o *= Math.min(1, mult());
    flashEl.style.background = color;
    flashEl.style.transition = 'none'; flashEl.style.opacity = o;
    requestAnimationFrame(() => requestAnimationFrame(() => { flashEl.style.transition = 'opacity .38s'; flashEl.style.opacity = 0; }));
  }
  function shake(el, level = 2) {
    if (!cfg.shake || cfg.reduced || cfg.intensity === 'quiet') return;
    el.classList.remove('shake-1', 'shake-2'); void el.offsetWidth; el.classList.add(level > 1 ? 'shake-2' : 'shake-1');
  }
  const bannerEl = document.getElementById('bannerText');
  function banner(html, cls = 'hit') {
    bannerEl.innerHTML = html; bannerEl.className = 't'; void bannerEl.offsetWidth; bannerEl.className = 't ' + cls;
  }
  function haptic(p) { if (cfg.vibe && navigator.vibrate) try { navigator.vibrate(p); } catch (e) {} }

  // ---------- サウンド（WebAudio で合成。素材なし） ----------
  let ac, master;
  function audio() {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createGain(); master.gain.value = 0.7;
      const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6;
      master.connect(comp).connect(ac.destination);
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }
  const vol = () => ({ quiet: 0.45, std: 0.8, loud: 1 }[cfg.intensity] || 0.8);
  function noiseBuf(a, sec, curve = 2.5) {
    const len = Math.floor(a.sampleRate * sec), b = a.createBuffer(1, len, a.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, curve);
    return b;
  }
  function tone(a, { type = 'sine', f0, f1, t = 0, dur = 0.2, g = 0.3, attack = 0.005, filter }) {
    const st = a.currentTime + t, o = a.createOscillator(), gn = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, st); if (f1) o.frequency.exponentialRampToValueAtTime(f1, st + dur);
    gn.gain.setValueAtTime(0.0001, st); gn.gain.linearRampToValueAtTime(g * vol(), st + attack); gn.gain.exponentialRampToValueAtTime(0.0001, st + dur);
    let node = o.connect(gn);
    if (filter) { const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = filter; gn.connect(lp); node = lp; }
    node.connect(master); o.start(st); o.stop(st + dur + 0.05);
  }
  function noise(a, { t = 0, dur = 0.5, g = 0.6, from = 5000, to = 200, type = 'lowpass', q = 0.7, curve = 2.5 }) {
    const st = a.currentTime + t, n = a.createBufferSource(); n.buffer = noiseBuf(a, dur, curve);
    const f = a.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(from, st); f.frequency.exponentialRampToValueAtTime(to, st + dur);
    const gn = a.createGain(); gn.gain.value = g * vol();
    n.connect(f).connect(gn).connect(master); n.start(st);
  }
  const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
  const note = (base, step) => base * Math.pow(2, PENTA[Math.max(0, Math.min(PENTA.length - 1, step))] / 12);

  const S = {
    add() { if (!cfg.sound) return; const a = audio(); tone(a, { type: 'square', f0: 240, f1: 110, dur: 0.09, g: 0.12, filter: 1800 }); noise(a, { dur: 0.06, g: 0.2, from: 3000, to: 800 }); },
    // 長押し中のチャージ音。stop() を返す
    charge() {
      if (!cfg.sound) return () => {};
      const a = audio(), st = a.currentTime, o = a.createOscillator(), g = a.createGain(), lp = a.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(70, st); o.frequency.exponentialRampToValueAtTime(420, st + 0.6);
      lp.type = 'lowpass'; lp.frequency.setValueAtTime(300, st); lp.frequency.exponentialRampToValueAtTime(3000, st + 0.6);
      g.gain.setValueAtTime(0.0001, st); g.gain.linearRampToValueAtTime(0.09 * vol(), st + 0.15);
      o.connect(lp).connect(g).connect(master); o.start(st);
      return () => { const t = a.currentTime; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06); o.stop(t + 0.08); };
    },
    crack() { if (!cfg.sound) return; const a = audio(); noise(a, { dur: 0.05, g: 0.25, from: 6000, to: 2500, type: 'highpass' }); },
    // 破壊音。power が上がるほど音が厚くなる（完了数で演出が積み上がる）
    boom(power = 0.5, step = 0) {
      if (!cfg.sound) return; const a = audio();
      noise(a, { dur: 0.7 + power * 0.4, g: 0.8, from: 4500, to: 160 });
      noise(a, { dur: 0.25, g: 0.35, from: 9000, to: 3000, type: 'highpass', curve: 4 });
      tone(a, { f0: 150, f1: 38, dur: 0.5, g: 0.9 });
      const base = 523.25;
      tone(a, { type: 'triangle', f0: note(base, step), t: 0.04, dur: 0.5, g: 0.16 });
      if (power > 0.35) tone(a, { type: 'triangle', f0: note(base, step + 2), t: 0.08, dur: 0.6, g: 0.12 });
      if (power > 0.7) tone(a, { type: 'sine', f0: note(base * 2, step + 4), t: 0.12, dur: 0.8, g: 0.1 });
    },
    slash() { if (!cfg.sound) return; const a = audio(); noise(a, { dur: 0.22, g: 0.55, from: 8000, to: 1200, type: 'bandpass', q: 2, curve: 1.2 }); },
    dissolve() { if (!cfg.sound) return; const a = audio(); tone(a, { f0: 660, f1: 330, dur: 1.2, g: 0.08, attack: 0.2 }); noise(a, { dur: 1.2, g: 0.12, from: 2000, to: 300, curve: 1 }); },
    release() { if (!cfg.sound) return; const a = audio(); noise(a, { dur: 0.5, g: 0.25, from: 600, to: 4000, type: 'bandpass', q: 1.5, curve: 0.8 }); tone(a, { f0: 392, f1: 523, dur: 0.4, g: 0.08, attack: 0.05 }); },
    whoosh() { if (!cfg.sound) return; const a = audio(); noise(a, { dur: 0.45, g: 0.5, from: 300, to: 6000, type: 'bandpass', q: 1.2, curve: 0.6 }); tone(a, { type: 'sawtooth', f0: 110, f1: 440, dur: 0.4, g: 0.08, filter: 1500 }); },
    park() { if (!cfg.sound) return; const a = audio(); noise(a, { dur: 0.25, g: 0.2, from: 1200, to: 5000, type: 'bandpass', q: 2, curve: 1 }); tone(a, { f0: 880, f1: 1320, dur: 0.12, g: 0.06 }); },
    stage() { if (!cfg.sound) return; const a = audio(); [659.25, 987.77].forEach((f, i) => tone(a, { type: 'triangle', f0: f, t: i * 0.09, dur: 0.5, g: 0.13 })); },
    phase() {
      if (!cfg.sound) return; const a = audio();
      noise(a, { dur: 0.6, g: 0.3, from: 400, to: 8000, type: 'bandpass', q: 1, curve: 0.7 });
      [392, 523.25, 659.25, 783.99].forEach((f, i) => tone(a, { type: 'triangle', f0: f, t: 0.15 + i * 0.07, dur: 1.4, g: 0.1, attack: 0.02 }));
    },
    tick() { if (!cfg.sound) return; const a = audio(); tone(a, { f0: 1200, dur: 0.04, g: 0.05 }); },
    fanfare() {
      if (!cfg.sound) return; const a = audio();
      [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((f, i) => tone(a, { type: 'sawtooth', f0: f, t: 0.1 + i * 0.13, dur: i === 5 ? 1.1 : 0.16, g: 0.14, attack: 0.02, filter: 2600 }));
      tone(a, { f0: 130.8, t: 0.75, dur: 1.4, g: 0.25 });
    },
    close() { if (!cfg.sound) return; const a = audio(); [261.63, 329.63, 392, 493.88].forEach((f, i) => tone(a, { type: 'sine', f0: f, t: i * 0.35, dur: 2.6, g: 0.07, attack: 0.4 })); },
    pop() { if (!cfg.sound) return; const a = audio(); tone(a, { f0: rnd(600, 1100), f1: 90, dur: 0.25, g: 0.25 }); },
    // ミニゲーム素材の音
    glass() { if (!cfg.sound) return; const a = audio(); noise(a, { dur: 0.35, g: 0.5, from: 9000, to: 3000, type: 'highpass', curve: 3 }); [2093, 2637, 3136].forEach((f, i) => tone(a, { type: 'sine', f0: f * rnd(0.97, 1.03), t: i * 0.012, dur: 0.4, g: 0.05 })); },
    stone() { if (!cfg.sound) return; const a = audio(); tone(a, { f0: 110, f1: 40, dur: 0.35, g: 0.8 }); noise(a, { dur: 0.4, g: 0.6, from: 1200, to: 120 }); },
    soft() { if (!cfg.sound) return; const a = audio(); tone(a, { f0: 220, f1: 90, dur: 0.18, g: 0.4 }); noise(a, { dur: 0.15, g: 0.2, from: 900, to: 200 }); },
    bubble() { if (!cfg.sound) return; const a = audio(); tone(a, { f0: rnd(700, 1100), f1: rnd(1600, 2200), dur: 0.08, g: 0.2 }); },
    chime(step = 0) { if (!cfg.sound) return; const a = audio(); tone(a, { type: 'sine', f0: note(392, step), dur: 1.4, g: 0.1, attack: 0.01 }); },
    // WIPE の環境音：拭くほど明瞭に
    ambient() {
      if (!cfg.sound) return { set() {}, stop() {} };
      const a = audio(), n = a.createBufferSource(), len = a.sampleRate * 4, b = a.createBuffer(1, len, a.sampleRate), d = b.getChannelData(0);
      let lastV = 0; for (let i = 0; i < len; i++) { lastV = lastV * 0.98 + (Math.random() * 2 - 1) * 0.02; d[i] = lastV * 6; }
      n.buffer = b; n.loop = true;
      const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 250;
      const g = a.createGain(); g.gain.setValueAtTime(0.0001, a.currentTime); g.gain.linearRampToValueAtTime(0.35 * vol(), a.currentTime + 1);
      const pad = a.createOscillator(), pg = a.createGain(); pad.type = 'sine'; pad.frequency.value = 196; pg.gain.value = 0;
      n.connect(lp).connect(g).connect(master); pad.connect(pg).connect(master); n.start(); pad.start();
      return {
        set(k) { lp.frequency.setTargetAtTime(250 + k * 3500, a.currentTime, 0.3); pg.gain.setTargetAtTime(k * 0.04 * vol(), a.currentTime, 0.5); },
        stop() { if (this.stopped) return; this.stopped = true; const t = a.currentTime; g.gain.setTargetAtTime(0.0001, t, 0.4); pg.gain.setTargetAtTime(0.0001, t, 0.4); n.stop(t + 2); pad.stop(t + 2); },
      };
    },
  };

  return { cfg, mult, add, rnd, pick, sparks, ring, shatter, dissolve, confettiRain, firework, softGlow, slowmo, flash, shake, banner, haptic, sound: S, audio };
})();
