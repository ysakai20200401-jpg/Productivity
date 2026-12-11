/* iPhone / iPad などでホーム画面に追加したとき用。Claude の中で開いたときは何もしない */
(() => {
  if (window.claude || !('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
})();
