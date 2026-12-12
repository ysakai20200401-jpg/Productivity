// ラウンド単位のシミュレーション（無入力・二重入力・長押し・自動リリース・中断）
const fs = require('fs'), path = require('path');
global.window = {}; global.matchMedia = () => ({ matches: false });
new Function(fs.readFileSync(path.join(__dirname, '../js/arcade.js'), 'utf8'))();
const { GAMES, J } = window.Arcade;
const sfx = new Proxy({}, { get: () => () => {} });
const cfg = (o = {}) => Object.assign({ diff: 'easy', sfx }, o);
let fail = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fail++; console.log('✗ ' + msg); } };
const runUntil = (R, until, dt = 1 / 120) => { for (let t = 0; t <= until; t += dt) { const r = R.update(t); if (r) return { r, t }; } return null; };

// CHICKEN：無入力 → OVER、押した瞬間には止まらない、二重入力は無効
{ const R = GAMES.chicken.make(0, cfg()); const x = runUntil(R, 10); ok(x && x.r.grade === 'OVER', 'chicken 無入力で OVER'); }
{ const R = GAMES.chicken.make(0, cfg()); runUntil(R, 1.0); const xb = R.x, r = R.down(1.0); ok(r && R.braked.stop > xb, 'chicken ブレーキ後も惰性で進む'); ok(R.down(1.1) === null, 'chicken 二重入力は無効'); ok(r.grade === 'TOO EARLY', 'chicken 早すぎ → TOO EARLY'); }
{ const R = GAMES.chicken.make(2, cfg()); ok(R.P.L === 0.9, 'chicken 3ラウンド目は L=0.9 を表示つきで変更'); }
// CHICKEN CHARGE：無入力 → SKIP、1.5秒で自動リリース
{ const R = GAMES.chicken.make(0, cfg({ chickenMode: 'charge' })); const x = runUntil(R, 6); ok(x && x.r.skip, 'charge 無入力で SKIP'); }
{ const R = GAMES.chicken.make(0, cfg({ chickenMode: 'charge' })); R.down(0.5); const x = runUntil(R, 3); ok(x && !x.r.skip && R.braked, 'charge 長押し 1.5秒で自動リリース'); }
// HOME RUN：無入力 → MISS、ジャストで HOME RUN、二重入力無効
{ const R = GAMES.homerun.make(0, cfg()); const x = runUntil(R, 3); ok(x && x.r.grade === 'MISS', 'homerun 無入力で MISS'); }
{ const R = GAMES.homerun.make(0, cfg({ diff: 'normal' })); const r = R.down(R.pd + 0.03); ok(r.grade === 'HOME RUN', 'homerun +30ms → HOME RUN'); ok(R.down(R.pd + 0.05) === null, 'homerun 1球1回'); }
{ const R = GAMES.homerun.make(0, cfg({ diff: 'normal' })); ok(R.down(R.pd - 0.18).grade === 'FOUL' && /引きつける/.test(GAMES.homerun.make(0, cfg({ diff: 'normal' })).down(R.pd - 0.18).hint), 'homerun 早い → FOUL ＋ 引きつけるヒント'); }
// POWER：頂点で MAX、放置で TIME（自動成功しない）
{ const R = GAMES.power.make(0, cfg()); ok(R.down(R.per / 2).grade === 'MAX SMASH', 'power 頂点で MAX SMASH'); }
{ const R = GAMES.power.make(0, cfg()); const x = runUntil(R, 5); ok(x && x.r.grade === 'TIME', 'power 放置で TIME'); }
// BULLSEYE：中心通過 T/4 で BULLSEYE、両方向、無入力 MISS、確定後は的が動いても結果不変
{ for (let k = 0; k < 6; k++) { const R = GAMES.bullseye.make(0, cfg({ diff: 'normal' })); const r = R.down(R.T / 4); ok(r.grade === 'BULLSEYE', `bullseye T/4 で中心（φ=${R.phi.toFixed(2)}）`); const R2 = GAMES.bullseye.make(0, cfg()), r2 = R2.down((3 * R2.T) / 4); ok(r2.grade === 'BULLSEYE', 'bullseye 逆方向の通過 3T/4'); } }
{ const R = GAMES.bullseye.make(0, cfg()); const x = runUntil(R, 6); ok(x && x.r.grade === 'MISS', 'bullseye 無入力で MISS'); }
{ const R = GAMES.bullseye.make(0, cfg()); const r = R.down(0.2); const o = R.lock.o; R.update(1); ok(R.lock.o === o && r.grade, 'bullseye 確定後に結果が変わらない'); }
// SHOT：理想パワー位相で HOLE IN、強すぎ OVER / 弱すぎ SHORT の符号
{ const R = GAMES.shot.make(0, cfg({ diff: 'normal' })); const p = J.shotIdeal(R.dt), u = p / 2; ok(R.down(u * R.per).grade === 'HOLE IN', 'shot 理想パワーでカップイン'); }
{ const R = GAMES.shot.make(0, cfg({ diff: 'normal' })); ok(R.down(0.5 * R.per).grade === 'OVER', 'shot 最大パワー → OVER'); }
{ const R = GAMES.shot.make(0, cfg({ diff: 'normal' })); ok(R.down(0.1 * R.per).grade === 'SHORT', 'shot 弱い → SHORT'); }
// LANDING：0.7秒で PERFECT（C=0.5）、1.6秒で自動リリース、無入力 SKIP、中断でジャンプしない、2タップ
{ const R = GAMES.landing.make(0, cfg({ diff: 'normal' })); R.down(1); const r = R.up(1.7); ok(r.grade === 'PERFECT', 'landing 0.7秒 → PERFECT'); }
{ const R = GAMES.landing.make(0, cfg()); R.down(0.5); const x = runUntil(R, 3); ok(x && Math.abs(R.lock.hold - 1.6) < 1e-9 && Math.abs(R.lock.q - 1) < 1e-9, 'landing 1.6秒で自動リリース・q=1'); }
{ const R = GAMES.landing.make(0, cfg()); const x = runUntil(R, 6); ok(x && x.r.skip, 'landing 無入力で SKIP'); }
{ const R = GAMES.landing.make(0, cfg()); R.down(0.3); const r = R.cancel(); ok(r && r.skip && !R.lock.D, 'landing 中断でジャンプしない'); }
{ const R = GAMES.landing.make(0, cfg({ twoTap: true, diff: 'normal' })); ok(R.down(1) === null && R.up(1.2) === null, 'landing 2タップ：1回目と離しは跳ばない'); ok(R.down(1.7).grade === 'PERFECT', 'landing 2タップ：同じ距離モデル'); }
{ const R = GAMES.landing.make(0, cfg()); R.down(0); const r = R.up(0); ok(r && Math.abs(R.lock.D - 0.18) < 1e-9, 'landing 押下0秒 → D=0.18'); }
console.log(fail ? `${fail} / ${n} 件 失敗` : `全 ${n} 件 OK`);
process.exit(fail ? 1 : 0);
