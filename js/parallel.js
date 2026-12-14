// 並行タスク：経過時間を並んでいるタスク数で等分し、重ならない連続区間として返す（ダッシュボードの帯が重ならないように）
(() => {
  function split(seg, now, ids) {
    if (!ids || !ids.length || !(now > seg)) return [];
    const each = Math.floor((now - seg) / ids.length);
    return ids.map((id, i) => ({ id, at: seg + each * i, end: i === ids.length - 1 ? now : seg + each * (i + 1) }));
  }
  // 生きていないタスクを外す。表示中が外れたら直前（無ければ次）のタスクを表示中にする
  function prune(ids, shown, isLive) {
    const keep = ids.filter((id) => isLive(id));
    if (!keep.length) return { ids: [], id: null };
    if (keep.includes(shown)) return { ids: keep, id: shown };
    const i = ids.indexOf(shown), prev = ids.slice(0, Math.max(0, i)).reverse().find((id) => keep.includes(id));
    return { ids: keep, id: prev || keep[0] };
  }
  window.Parallel = { split, prune, MAX: 10 };
})();
