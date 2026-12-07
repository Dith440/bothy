/* BOTHY_SIGNAL_V1 — the Signal design's Home panel and its font (signal.css draws them).

   Runs in <head>, right after ranger.js. On Home, in every design (signal.css shows it only in Signal, so
   Settings › Appearance can switch designs without a reload), it adds #sg-radio under the title, like a radio's
   front panel:
     - a big clock (this browser's time) and the date;
     - meters of twenty segments for the battery (when the device has one: the top bar's own reading, from the
       UPS button), the storage in use, the CPU temperature and, with a GPS receiver, the satellites in use;
     - whether all services are up.
   The values come from the top bar's own /api/status refresh (classic-runtime-v2.js sends them as "bothyStatus");
   no request of its own, and the position is never read. The day's light under it is ranger.js's (#rn-day),
   which signal.css draws as a tuning dial.

   The older style layers name "Bothy UI" (and "Segoe UI") as their font, which cabin.css points at Figtree. In
   Signal they point at JetBrains Mono instead, as rugged.js does with Chakra Petch: faces added from a script
   come after cabin.css's, so they win, and they are only there while the design is Signal. */
(function () {
  'use strict';
  if (window.BothySignal) return;

  var ROOT = document.documentElement;
  var FONT = '/assets/fonts/JetBrainsMono.ttf?v=48715a42ec';
  var SEGMENTS = 20;
  var WORDS = {
    en: {
      label: 'Clock and meters', battery: 'Battery', storage: 'Storage', temp: 'CPU', gps: 'GPS',
      used: function (p) { return p + '% used'; }, sats: function (n) { return n + (n === 1 ? ' satellite' : ' satellites'); },
      searching: 'searching', none: 'no signal',
      up: 'All services up', down: function (n) { return n + (n === 1 ? ' service down' : ' services down'); }, wait: 'Services …'
    },
    de: {
      label: 'Uhr und Anzeigen', battery: 'Akku', storage: 'Speicher', temp: 'CPU', gps: 'GPS',
      used: function (p) { return p + ' % belegt'; }, sats: function (n) { return n + (n === 1 ? ' Satellit' : ' Satelliten'); },
      searching: 'sucht', none: 'kein Signal',
      up: 'Alle Dienste laufen', down: function (n) { return n + (n === 1 ? ' Dienst gestört' : ' Dienste gestört'); }, wait: 'Dienste …'
    }
  };

  var radio = null, status = null, faces = null, ticker = 0, observer = null;

  function signal() { return ROOT.getAttribute('data-bothy-design') === 'signal'; }
  function words() { return /^de\b/i.test(ROOT.lang || '') ? WORDS.de : WORDS.en; }
  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function number(value) {
    var n = typeof value === 'number' ? value : parseFloat(String(value == null ? '' : value).replace(',', '.'));
    return isFinite(n) ? n : null;
  }

  function syncFaces() {
    if (!document.fonts || typeof FontFace !== 'function') return;
    if (!signal()) {
      if (faces) { faces.forEach(function (face) { document.fonts.delete(face); }); faces = null; }
      return;
    }
    if (faces) return;
    // The same three weight ranges as cabin.css's faces for these names, or the browser keeps picking those.
    faces = [];
    ['Bothy UI', 'Segoe UI'].forEach(function (family) {
      ['100 449', '450 619', '620 1000'].forEach(function (weight) {
        var face = new FontFace(family, 'url("' + FONT + '") format("truetype")', { weight: weight, style: 'normal', display: 'swap' });
        document.fonts.add(face);
        faces.push(face);
      });
    });
  }

  /** The battery as the top bar's UPS button shows it ("82%"), or null when the device has none. */
  function battery() {
    var shown = document.querySelector('#cd-ups-v3-button .ups-v3-percent');
    return shown ? number(shown.textContent) : null;
  }

  /** One meter: its name, twenty segments with `share` (0 to 1) of them lit, and its value in words. */
  function meter(name, share, value, warn) {
    var row = el('div', 'sg-meter');
    if (warn) row.setAttribute('data-level', 'warn');
    row.appendChild(el('dt', '', name));
    var segs = el('span', 'sg-segs');
    segs.setAttribute('aria-hidden', 'true');
    var lit = Math.max(0, Math.min(SEGMENTS, Math.round(share * SEGMENTS)));
    for (var i = 0; i < SEGMENTS; i += 1) segs.appendChild(el('i', i < lit ? 'on' : ''));
    row.appendChild(segs);
    row.appendChild(el('dd', '', value));
    return row;
  }

  function draw() {
    if (!radio) return;
    var w = words(), now = new Date(), lang = /^de\b/i.test(ROOT.lang || '') ? 'de-DE' : 'en-GB';
    var clock = el('div', 'sg-clock');
    var time = el('time', 'sg-time', ('0' + now.getHours()).slice(-2) + ':' + ('0' + now.getMinutes()).slice(-2));
    time.setAttribute('datetime', now.toISOString());
    clock.appendChild(time);
    clock.appendChild(el('span', 'sg-date', now.toLocaleDateString(lang, { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).replace(/\./g, '')));

    var meters = el('dl', 'sg-meters'), d = status || {};
    var power = battery();
    if (power != null) meters.appendChild(meter(w.battery, power / 100, Math.round(power) + '%', power < 35));
    var disk = number(d.data_disk && d.data_disk.percent);
    if (disk != null) meters.appendChild(meter(w.storage, disk / 100, w.used(Math.round(disk)), disk >= 90));
    var temp = number(d.temp_c);
    if (temp != null) meters.appendChild(meter(w.temp, (temp - 30) / 55, temp.toFixed(1) + ' °C', temp >= 75));
    if (d.gps && d.gps.enabled) {
      var used = d.gps.satellites && typeof d.gps.satellites.used === 'number' ? d.gps.satellites.used : null;
      var state = String(d.gps.state || '');
      meters.appendChild(meter(w.gps, used != null ? used / 12 : 0,
        state === 'fix' && used != null ? w.sats(used) : state === 'searching' ? w.searching : w.none, state !== 'fix'));
    }

    var counts = d.health && d.health.service_counts, failed = null;
    if (counts && typeof counts === 'object') failed = Number(counts.failed || 0);
    else if (d.services && typeof d.services === 'object') {
      failed = Object.keys(d.services).filter(function (k) { return d.services[k] === 'failed'; }).length;
    }
    var services = el('p', 'sg-services', failed == null ? w.wait : failed ? w.down(failed) : w.up);
    services.setAttribute('data-level', failed == null ? 'unknown' : failed ? 'bad' : 'ok');

    radio.setAttribute('aria-label', w.label);
    radio.replaceChildren(clock, meters, services);
  }

  /** Keep the clock going (and watch the battery) only while the panel can be seen: Signal, on Home. */
  function sync() {
    syncFaces();
    var want = signal() && !!radio;
    if (want && !ticker) {
      // On the minute, then every minute.
      ticker = setTimeout(function tick() { draw(); ticker = setTimeout(tick, 60000 - Date.now() % 60000 + 50); }, 60000 - Date.now() % 60000 + 50);
    }
    if (!want && ticker) { clearTimeout(ticker); ticker = 0; }
    if (want && !observer && window.MutationObserver) {
      var ups = document.querySelector('#cd-ups-v3-button');
      if (ups) { observer = new MutationObserver(draw); observer.observe(ups, { subtree: true, characterData: true, childList: true }); }
    }
    if (!want && observer) { observer.disconnect(); observer = null; }
    if (want) draw();
  }

  function add() {
    var title = document.querySelector('main.case-home #case-home-title');
    if (title && !radio) {
      radio = el('section'); radio.id = 'sg-radio';
      title.parentNode.insertBefore(radio, title.nextSibling);
    }
    sync();
  }

  window.addEventListener('bothyStatus', function (event) {
    var d = event.detail;
    if (!d || typeof d !== 'object') return;
    status = d;
    if (signal()) { if (!observer) sync(); else draw(); }
  });
  window.addEventListener('bothyLookChanged', sync);
  window.addEventListener('bothyLanguageChanged', draw);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add);
  else add();
  syncFaces();

  window.BothySignal = { draw: draw };
})();
