// WAKE UP ARCADE v0.2 の判定境界テスト（node tests/arcade-judge.test.js）
const fs = require('fs'), path = require('path');
global.window = {}; global.matchMedia = () => ({ matches: false });
new Function(fs.readFileSync(path.join(__dirname, '../js/arcade.js'), 'utf8'))();
const { J } = window.Arcade;
let fail = 0, n = 0;
const eq = (got, want, msg) => { n++; if (got !== want) { fail++; console.log(`✗ ${msg}: ${got} (want ${want})`); } };
const near = (a, b, msg) => { n++; if (Math.abs(a - b) > 1e-9) { fail++; console.log(`✗ ${msg}: ${a} (want ${b})`); } };

// AR01 CHICKEN DASH
[[-0.0001, 'OVER'], [0, 'PERFECT'], [0.025, 'PERFECT'], [0.0251, 'GREAT'], [0.06, 'GREAT'], [0.0601, 'GOOD'], [0.18, 'GOOD'], [0.1801, 'TOO EARLY']].forEach(([e, g]) => eq(J.chicken(e, 'normal'), g, `chicken normal e=${e}`));
[[-0.0001, 'OVER'], [0, 'PERFECT'], [0.08, 'PERFECT'], [0.0801, 'GREAT'], [0.14, 'GREAT'], [0.1401, 'GOOD'], [0.25, 'GOOD'], [0.2501, 'TOO EARLY']].forEach(([e, g]) => eq(J.chicken(e, 'easy'), g, `chicken easy e=${e}`));
const ex = (stop, L = 1) => (L - stop) / L;
eq(J.chicken(ex(0.982), 'normal'), 'PERFECT', 'chicken 例 xStop=0.982'); eq(J.chicken(ex(0.91), 'normal'), 'GOOD', 'chicken 例 xStop=0.91'); eq(J.chicken(ex(1.01), 'normal'), 'OVER', 'chicken 例 xStop=1.01');
eq(J.chicken(ex(1.1 * 0.99, 1.1), 'normal'), 'PERFECT', 'chicken L=1.1 で e の定義が一致');
near(J.stopPos(0.5, 0.6, 1.35), 0.5 + 0.36 / 2.7, 'chicken 停止位置 x + v²/2b');
// AR02 HOME RUN
[[0, 'HOME RUN'], [60, 'HOME RUN'], [-60, 'HOME RUN'], [61, 'GREAT'], [100, 'GREAT'], [-101, 'HIT'], [150, 'HIT'], [151, 'FOUL'], [-240, 'FOUL'], [241, 'MISS']].forEach(([d, g]) => eq(J.homerun(d, 'normal'), g, `homerun normal Δ=${d}`));
[[100, 'HOME RUN'], [101, 'GREAT'], [140, 'GREAT'], [200, 'HIT'], [201, 'FOUL'], [300, 'FOUL'], [301, 'MISS']].forEach(([d, g]) => eq(J.homerun(d, 'easy'), g, `homerun easy Δ=${d}`));
eq(J.homerun(-35, 'normal'), 'HOME RUN', 'homerun 例 −35'); eq(J.homerun(92, 'normal'), 'GREAT', 'homerun 例 +92'); eq(J.homerun(-180, 'normal'), 'FOUL', 'homerun 例 −180');
// AR03 POWER SMASH
near(J.gauge(0), 0, 'gauge u=0'); near(J.gauge(0.5), 1, 'gauge u=0.5'); near(J.gauge(0.25), 0.5, 'gauge u=0.25'); near(J.gauge(1.5), 1, 'gauge 2周目');
[[0, 'CRACK'], [0.5499, 'CRACK'], [0.55, 'GOOD'], [0.7999, 'GOOD'], [0.8, 'GREAT'], [0.9499, 'GREAT'], [0.95, 'MAX SMASH'], [1, 'MAX SMASH']].forEach(([q, g]) => eq(J.power(q, 'normal'), g, `power normal q=${q}`));
[[0.8999, 'GREAT'], [0.9, 'MAX SMASH']].forEach(([q, g]) => eq(J.power(q, 'easy'), g, `power easy q=${q}`));
// AR04 BULLSEYE
[[0, 'BULLSEYE'], [0.15, 'BULLSEYE'], [0.1501, 'GREAT'], [0.4, 'GREAT'], [0.4001, 'HIT'], [1, 'HIT'], [1.0001, 'MISS']].forEach(([e, g]) => eq(J.bullseye(e, 'normal'), g, `bullseye normal e=${e}`));
[[0.25, 'BULLSEYE'], [0.2501, 'GREAT']].forEach(([e, g]) => eq(J.bullseye(e, 'easy'), g, `bullseye easy e=${e}`));
eq(J.bullseye(5 / 50, 'normal'), 'BULLSEYE', 'bullseye 例 ずれ5'); eq(J.bullseye(30 / 50, 'normal'), 'HIT', 'bullseye 例 ずれ30');
// AR05 PERFECT SHOT
[[0, 'HOLE IN'], [0.025, 'HOLE IN'], [-0.025, 'HOLE IN'], [0.0251, 'GREAT'], [0.075, 'GREAT'], [-0.0751, 'GOOD'], [0.15, 'GOOD'], [0.1501, 'OVER'], [-0.1501, 'SHORT']].forEach(([e, g]) => eq(J.shot(e, 'normal'), g, `shot normal e=${e}`));
[[0.08, 'HOLE IN'], [0.0801, 'GREAT'], [0.13, 'GREAT'], [0.1301, 'GOOD'], [0.2, 'GOOD'], [-0.2001, 'SHORT']].forEach(([e, g]) => eq(J.shot(e, 'easy'), g, `shot easy e=${e}`));
eq(J.shot(J.shotDist(J.shotIdeal(0.49)) - 0.49, 'normal'), 'HOLE IN', 'shot 理想パワーで必ずカップイン');
[0.35, 0.75].forEach((d) => eq(J.shot(J.shotDist(J.shotIdeal(d)) - d, 'normal'), 'HOLE IN', `shot カップ距離の端 ${d}`));
eq(J.shot(J.shotDist(0.75) - 0.49, 'normal'), 'GREAT', 'shot 例 p=0.75'); eq(J.shot(J.shotDist(0.55) - 0.49, 'normal'), 'SHORT', 'shot 例 p=0.55');
// AR06 PERFECT LANDING
near(J.landQ(0), 0, 'landing 押下0秒'); near(J.landQ(0.7), 0.5, 'landing 押下0.7秒'); near(J.landQ(1.4), 1, 'landing 押下1.4秒'); near(J.landQ(1.6), 1, 'landing 押下1.6秒（上限）');
near(J.landD(0.5), 0.5, 'landing q=0.5 → D=0.50');
eq(J.landing(Math.abs(J.landD(0.5) - 0.5), 'normal'), 'PERFECT', 'landing 例 C=0.5 q=0.5'); eq(J.landing(Math.abs(J.landD(0.65) - 0.5), 'normal'), 'MISS', 'landing 例 q=0.65 NORMAL');
[[0.025, 'PERFECT'], [0.0251, 'GREAT'], [0.05, 'GREAT'], [0.0501, 'LAND'], [0.07, 'LAND'], [0.0701, 'MISS']].forEach(([e, g]) => eq(J.landing(e, 'normal'), g, `landing normal e=${e}`));
[[0.045, 'PERFECT'], [0.0451, 'GREAT'], [0.075, 'GREAT'], [0.1, 'LAND'], [0.1001, 'MISS']].forEach(([e, g]) => eq(J.landing(e, 'easy'), g, `landing easy e=${e}`));
console.log(fail ? `${fail} / ${n} 件 失敗` : `全 ${n} 件 OK`);
process.exit(fail ? 1 : 0);
