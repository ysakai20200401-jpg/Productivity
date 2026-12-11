/* Macアプリ化（Claude デスクトップアプリの「アプリとしてインストール」）
   - ブラウザ等：インストール / アプリで開く ボタンを出す
   - インストールしたアプリの窓：アイコン、窓の見た目、Dock の残り数バッジ */
(() => {
  if (!window.claude || typeof window.claude.use !== 'function') return;
  const btn = document.getElementById('btnInstall');

  function drawIcon() {
    const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d');
    const r = 56, m = 14; // macOS 風の余白と角丸
    g.beginPath(); g.moveTo(m + r, m); g.arcTo(S - m, m, S - m, S - m, r); g.arcTo(S - m, S - m, m, S - m, r); g.arcTo(m, S - m, m, m, r); g.arcTo(m, m, S - m, m, r); g.closePath();
    const bg = g.createLinearGradient(0, m, 0, S - m); bg.addColorStop(0, '#26242a'); bg.addColorStop(1, '#0b0b0d');
    g.fillStyle = bg; g.fill();
    g.save(); g.clip();
    const glow = g.createRadialGradient(S / 2, S * 0.42, 4, S / 2, S * 0.42, S * 0.5); glow.addColorStop(0, 'rgba(255,90,31,.35)'); glow.addColorStop(1, 'rgba(255,90,31,0)');
    g.fillStyle = glow; g.fillRect(0, 0, S, S);
    // 白い板（タスク）
    g.translate(S / 2, S * 0.47); g.rotate(-0.12);
    g.fillStyle = '#b9b2a3'; g.fillRect(-82, -40 + 9, 164, 80);
    g.fillStyle = '#ece7dc'; g.fillRect(-82, -40, 164, 80);
    // 亀裂
    g.strokeStyle = '#141414'; g.lineWidth = 4; g.lineJoin = 'round'; g.lineCap = 'round';
    g.beginPath(); g.moveTo(8, -40); g.lineTo(-4, -14); g.lineTo(14, 2); g.lineTo(-2, 22); g.lineTo(6, 40); g.stroke();
    g.lineWidth = 3; g.beginPath(); g.moveTo(14, 2); g.lineTo(44, -6); g.lineTo(60, 8); g.stroke();
    g.beginPath(); g.moveTo(-4, -14); g.lineTo(-34, -22); g.stroke();
    g.restore();
    // 破片と火花
    g.fillStyle = '#ece7dc';
    [[196, 70, 12], [62, 196, 9], [206, 178, 7]].forEach(([x, y, s]) => { g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s, y + s * 0.6); g.lineTo(x - s * 0.8, y + s * 0.5); g.closePath(); g.fill(); });
    g.fillStyle = '#ff5a1f'; g.beginPath(); g.arc(186, 196, 13, 0, 7); g.fill();
    g.fillStyle = '#ffd23f'; [[70, 72, 4], [214, 120, 3.5], [48, 140, 3]].forEach(([x, y, s]) => { g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); });
    return c.toDataURL('image/png');
  }

  async function offer(desktop) {
    const st = await desktop.install.state().catch(() => 'unavailable');
    const open = st === 'installed' && desktop.install.open;
    if (st !== 'available' && !open) { btn.classList.add('hidden'); return; }
    btn.textContent = open ? 'アプリで開く' : 'Macアプリにする';
    btn.classList.remove('hidden');
    btn.onclick = async () => {
      const r = await desktop.install[open ? 'open' : 'request']().catch(() => 'failed');
      if (r === 'installed') { btn.textContent = 'インストール中…'; setTimeout(() => offer(desktop), 4000); }
      else if (r === 'failed') btn.textContent = 'うまくいかなかった。もう一度';
    };
  }

  async function inApp(desktop) {
    document.body.classList.add('desktop-app');
    desktop.app.dock.setIcon(drawIcon()).catch(() => {});
    // 毎回同じ値を渡す（違うと窓が作り直されて再読み込みになる）
    desktop.window.setOptions({
      titleBarStyle: 'hiddenInset', dragHeight: 36, backgroundColor: '#0e0e10',
      width: 760, height: 920, minWidth: 380, minHeight: 560,
    }).catch(() => {});
    // Dock に今日の残り数
    let last = null;
    document.addEventListener('bk:render', (e) => {
      const n = e.detail && e.detail.open;
      const txt = n ? String(n) : '';
      if (txt === last) return; last = txt;
      desktop.app.dock.setBadge(txt).catch(() => {});
    });
    document.dispatchEvent(new CustomEvent('bk:ask-render'));
  }

  (async () => {
    let desktop = null;
    try { desktop = await window.claude.use('desktop'); } catch (e) { return; }
    if (!desktop) return;
    if (desktop.window && desktop.app) inApp(desktop);
    else if (desktop.install) offer(desktop);
  })();
})();
