// 並行タスク：経過時間を並んでいるタスク数で等分し、重ならない連続区間として返す（ダッシュボードの帯が重ならないように）
(() => {
  function split(seg, now, ids) {
    if (!ids || !ids.length || !(now > seg)) return [];
    const each = Math.floor((now - seg) / ids.length);
    return ids.map((id, i) => ({ id, at: seg + each * i, end: i === ids.length - 1 ? now : seg + each * (i + 1) }));
  }
  window.Parallel = { split, MAX: 3 };
})();
