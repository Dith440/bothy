/* BOTHY_GPS_V1: the device's position from its GPS receiver (BOTHY_GPS), for Maps and Tools.
   The position comes through the Settings gateway (/api/settings/gateway/gps/position), so the device's own screen
   gets it straight away and another browser once it is unlocked with the Settings PIN. Needs protected-api-v1.js.

     BothyGPS.position({prompt})   one answer: {enabled, fix, lat, lon, alt, accuracy, speed, track, time, age, stale}
                                   (fix null: no position yet); {locked: true} without a session (prompt asks for
                                   the PIN first); {unavailable: true} when the service doesn't answer
     BothyGPS.watch(callback, ms)  the same answers every few seconds while the page is shown; returns stop()
     BothyGPS.format(lat, lon)     "52.51234° N, 13.41234° E" */
(() => {
  'use strict';
  if (window.BothyGPS) return;

  const ROUTE = '/gps/position';
  let last = null;

  async function position({prompt = false} = {}) {
    const api = window.BothyProtectedAPI;
    if (!api) return {unavailable: true};
    try {
      last = await api.request(ROUTE, {method: 'GET', prompt, timeout: 6000});
    } catch (error) {
      if (error && (error.authenticationRequired || error.status === 401)) last = {locked: true};
      else if (error && /cancel|abgebrochen/i.test(String(error.message))) last = {locked: true, cancelled: true};
      else last = {unavailable: true, error: error ? String(error.message || error) : ''};
    }
    return last;
  }

  function watch(callback, every = 3000) {
    let timer = 0, stopped = false;
    const tick = async () => {
      timer = 0;
      if (stopped) return;
      if (document.hidden) { timer = setTimeout(tick, every); return; }
      const answer = await position();
      if (stopped) return;
      try { callback(answer); } catch (error) { console.warn('BothyGPS watcher', error); }
      // GPS off or no session: ask again now and then (it may be switched on, or the PIN entered elsewhere).
      timer = setTimeout(tick, answer.enabled === false || answer.locked || answer.unavailable ? Math.max(every, 20000) : every);
    };
    const wake = () => { if (!document.hidden && !timer && !stopped) tick(); };
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && timer) { clearTimeout(timer); timer = 0; wake(); }
    });
    tick();
    return {
      stop() { stopped = true; if (timer) clearTimeout(timer); timer = 0; },
      now() { if (timer) { clearTimeout(timer); timer = 0; } if (!stopped) tick(); },
    };
  }

  function format(lat, lon, digits = 5) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return '';
    return `${Math.abs(lat).toFixed(digits)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(digits)}° ${lon >= 0 ? 'E' : 'W'}`;
  }

  window.BothyGPS = Object.freeze({position, watch, format, last: () => last});
})();
