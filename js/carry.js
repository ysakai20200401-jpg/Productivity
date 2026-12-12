// 日付が変わったとき、取り組んでいたタスク（着手済み・タイマーで動いている）を今日へ引き継ぐ。
// 手を付けていない前日の残りは「前の日の残り」から手動で選ぶ（今まで通り）
(() => {
  function pick(tasks, today, runningIds) {
    return tasks.filter((t) => !t.parent && t.status === 'open' && t.date && t.date < today && (t.startedAt || runningIds.includes(t.id))).map((t) => t.id);
  }
  window.Carry = { pick };
})();
