// GAME で過ごした時間：放置・アプリを閉じていた時間は数えない（WakeTime）
const fs = require('fs'), path = require('path');
global.window = {};
new Function(fs.readFileSync(path.join(__dirname, '../js/wake-time.js'), 'utf8'))();
const { beat, spent, REST_MAX, LEGACY_MAX } = window.WakeTime;
let fail = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fail++; console.log('✗ ' + msg); } };
const S = 1000, M = 60 * S, H = 60 * M;
const play = (w, from, to, step = 5 * S) => { for (let t = from; t <= to; t += step) beat(w, t); };

let w = { at: 0, mode: 'quick' }; play(w, 0, 2 * M);
ok(spent(w, 2 * M) === 2 * M, '画面を出して遊んだ2分は2分');
ok(spent(w, 2 * M + 3 * S) === 2 * M + 3 * S, '最後の心拍から数秒後に戻っても、その数秒は数える');
ok(spent(w, 2 * M + 48 * H) === 2 * M, '開いたまま2日放置して戻っても、遊んだ2分だけ');

w = { at: 0, mode: 'quick' }; play(w, 0, M); play(w, M + 30 * M, M + 30 * M + M);
ok(spent(w, 32 * M) === 2 * M, '途中で30分アプリを閉じていた分は数えない');

w = { at: 0, mode: 'quick' }; play(w, 0, M, 10 * S);
ok(spent(w, M) === M, '心拍が10秒おき（GAP以内）なら間も数える');

w = { at: 0, mode: 'rest' };
ok(spent(w, 20 * M) === 20 * M, 'REST / NAP は画面ロック中も数える（20分仮眠）');
ok(spent(w, 5 * H) === REST_MAX, 'REST / NAP は上限60分');

w = { at: 0, mode: 'quick' };
ok(spent(w, 48 * H) === LEGACY_MAX, '心拍のない古い記録は最大15分');
ok(spent({ at: 0 }, 3 * M) === 3 * M, '古い記録でも短ければそのまま');

w = { at: 0, mode: 'quick' }; beat(w, 0);
ok(spent(w, 48 * H) === 0, '開いた直後に放置したら0');

console.log(`${n - fail}/${n} ok`);
if (fail) process.exit(1);
