'use strict';

window.GameAnalytics = (() => {
  const endpoint = 'https://script.google.com/macros/s/AKfycbzdzwn1vFjzuPWza-gw_um9IFG93s4qYRGs4ffvmTToS8D1izWAK4llS_3vdeWHTWzJlw/exec';
  let current = null;
  let lastSettings = '';

  const enabled = () => endpoint.startsWith('https://script.google.com/macros/s/') && !endpoint.includes('PASTE_');
  const send = (event, fields) => {
    if (!enabled()) return;
    const payload = Object.assign({ event }, fields);
    const body = new Blob([JSON.stringify(payload)], { type: 'text/plain' });
    if (navigator.sendBeacon && navigator.sendBeacon(endpoint, body)) return;
    fetch(endpoint, { method: 'POST', body, mode: 'no-cors', keepalive: true }).catch(() => {});
  };
  const tracked = () => !net.on || net.host;
  const metadata = () => ({
    mode: net.on ? 'webrtc' : mode,
    theme: document.body.dataset.theme || 'sand',
    my_color: myColor,
    foe_color: foeColor,
    first_side: first,
    time_limit_min: minutes,
    per_side_min: perSideMin
  });

  return {
    gameStart(track = true) {
      if (!track || !tracked()) {
        current = null;
        return;
      }
      current = { createdAt: Date.now(), startedAt: null, reported: false, data: metadata() };
    },
    firstMove() {
      if (!current || current.reported || current.startedAt) return;
      current.startedAt = Date.now();
      send('game_start', current.data);
    },
    gameEnd(result) {
      if (!current || current.reported || !tracked()) return;
      current.reported = true;
      const startedAt = current.startedAt || current.createdAt;
      send('game_end', Object.assign({}, current.data, {
        result,
        winner_side: winner,
        duration_ms: Math.max(0, Date.now() - startedAt),
        moves: moves.length
      }));
      current = null;
    },
    settingsApplied() {
      const data = metadata();
      const key = JSON.stringify(data);
      if (key === lastSettings) return;
      lastSettings = key;
      send('settings_apply', data);
    },
    networkEvent(name) {
      send('network_event', { mode: 'webrtc', network_event: name });
    }
  };
})();
