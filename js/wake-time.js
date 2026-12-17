/* GAME（WAKE UP）で過ごした時間の数え方
   開いた時刻〜戻った時刻をそのまま使うと、GAME を開いたまま放置したり
   アプリを閉じたりした時間までゲームとして記録されてしまう。
   そこで画面に GAME が出ている間だけ、数秒ごとの「心拍」で時間を積み上げる（WakeTime.beat）。
   心拍の間が GAP 以上空いた分は、閉じていた・裏に回っていたとみなして数えない。
   REST / NAP だけは画面ロックして仮眠することがあるので、経過時間をそのまま数える（上限 REST_MAX）。 */
(function () {
  const MIN = 60000;
  const GAP = 15000, REST_MAX = 60 * MIN, LEGACY_MAX = 15 * MIN;
  // 心拍：w.act（数えた ms）と w.beat（最後の心拍の時刻）を更新する
  function beat(w, now) {
    if (!w) return;
    if (w.act == null) w.act = 0;
    const d = w.beat != null ? now - w.beat : 0;
    if (d > 0 && d <= GAP) w.act += d;
    w.beat = now;
  }
  // 記録する長さ（ms）
  function spent(w, now) {
    const el = Math.max(0, now - w.at);
    if (w.mode === 'rest') return Math.min(el, REST_MAX);
    if (w.act == null) return Math.min(el, LEGACY_MAX); // 心拍を持たない古い記録
    const tail = w.beat != null ? now - w.beat : 0;
    return Math.min(el, w.act + (tail > 0 && tail <= GAP ? tail : 0));
  }
  window.WakeTime = { beat, spent, GAP, REST_MAX, LEGACY_MAX };
})();
