// 日付が変わったとき、取り組んでいたタスクを今日へ自動で引き継ぐ（Carry.pick）
const fs = require('fs'), path = require('path');
global.window = {};
new Function(fs.readFileSync(path.join(__dirname, '../js/carry.js'), 'utf8'))();
const { pick } = window.Carry;
let fail = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fail++; console.log('✗ ' + msg); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const T = (id, o) => Object.assign({ id, status: 'open', date: '2026-12-12', parent: null }, o);
const D = '2026-12-13';

ok(same(pick([T('a', { startedAt: 1 })], D, []), ['a']), '着手済みで未完了の前日タスクは引き継ぐ');
ok(same(pick([T('a')], D, []), []), '手を付けていない前日タスクは引き継がない（手動のまま）');
ok(same(pick([T('a')], D, ['a']), ['a']), 'タイマーで動いているタスクは着手記録がなくても引き継ぐ');
ok(same(pick([T('a', { startedAt: 1, status: 'done' })], D, []), []), '終わったタスクは引き継がない');
ok(same(pick([T('a', { startedAt: 1, date: D })], D, []), []), '今日のタスクはそのまま');
ok(same(pick([T('a', { startedAt: 1, date: '2026-12-20' })], D, []), []), '未来のタスクは動かさない');
ok(same(pick([T('a', { startedAt: 1, date: null })], D, []), []), 'ストック（日付なし）は動かさない');
ok(same(pick([T('k', { startedAt: 1, parent: 'p' })], D, []), []), 'サブタスク単体は対象外（親と一緒に動く）');
ok(same(pick([T('a', { startedAt: 1, date: '2026-12-01' })], D, []), ['a']), '数日前に着手したものも引き継ぐ');

console.log(`${n - fail}/${n} ok`);
if (fail) process.exit(1);
