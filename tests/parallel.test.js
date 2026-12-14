// 並行タスクの作業時間按分（Parallel.split）
const fs = require('fs'), path = require('path');
global.window = {};
new Function(fs.readFileSync(path.join(__dirname, '../js/parallel.js'), 'utf8'))();
const { split, MAX } = window.Parallel;
let fail = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fail++; console.log('✗ ' + msg); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

ok(same(split(1000, 4000, ['a']), [{ id: 'a', at: 1000, end: 4000 }]), '1タスクは全部そのタスク');
ok(same(split(0, 3000, ['a', 'b', 'c']), [{ id: 'a', at: 0, end: 1000 }, { id: 'b', at: 1000, end: 2000 }, { id: 'c', at: 2000, end: 3000 }]), '3タスクで等分・連続区間');
{
  const r = split(0, 1000, ['a', 'b', 'c']);
  ok(r.reduce((s, x) => s + x.end - x.at, 0) === 1000, '端数があっても合計は経過時間');
  ok(r[r.length - 1].end === 1000, '最後の end は now');
  ok(r.every((x, i) => i === 0 || r[i - 1].end === x.at), '区間は途切れず重ならない');
}
ok(same(split(0, 1000, []), []), 'タスク0件なら空');
ok(same(split(5000, 5000, ['a']), []), '経過0なら空');
ok(MAX === 10, '上限は10');

// prune：終わった／延期されたタスクを外し、表示中タスクを決め直す
{
  const { prune } = window.Parallel;
  const live = (set) => (id) => set.includes(id);
  ok(same(prune(['a', 'b'], 'a', live(['a', 'b'])), { ids: ['a', 'b'], id: 'a' }), 'prune 全部生きていれば変えない');
  ok(same(prune(['a', 'b', 'c'], 'b', live(['a', 'c'])), { ids: ['a', 'c'], id: 'a' }), 'prune 表示中が消えたら直前のタスクへ');
  ok(same(prune(['a', 'b'], 'a', live(['b'])), { ids: ['b'], id: 'b' }), 'prune 先頭が消えたら次のタスクへ');
  ok(same(prune(['a', 'b'], 'a', live([])), { ids: [], id: null }), 'prune 全部終わったら空（run を止める）');
  ok(same(prune(['a'], 'a', live([])), { ids: [], id: null }), 'prune 最後の1つが終わっても空になる');
}

console.log(`${n - fail}/${n} ok`);
if (fail) process.exit(1);
