/* BOTHY_RANGER_V1 — the Ranger design's Home extras: the day's light and a compass (ranger.css draws them).

   Runs in <head>, right after rugged.js. On Home, in every design (ranger.css shows them only in Ranger, so
   Settings › Appearance can switch designs without a reload), it adds two parts to the page (Signal shows the
   first too, as a tuning dial: signal.css; Hearth says it in words under its greeting: hearth.js, from light()):
     - #rn-day across the top: today from midnight to midnight with the hours of daylight, a marker for now, the
       sunrise and sunset and how much light is left (or when the sun comes up again);
     - #rn-sky on the left: "Where am I", a compass ring with the sun's direction, or by night the Pole Star (the
       Southern Cross south of the equator), and a tip for finding north from it; the fix, the satellites and
       where the clock comes from.
   Both need the device's position, from its GPS receiver (BothyGPS, gps-v1.js): the device's own screen gets it
   at once, another browser once it is unlocked with the Settings PIN. Without a GPS receiver neither is shown;
   with one but no position yet, only the compass panel, saying so (or offering to unlock). The position never leaves this page: it
   isn't shown, stored or sent anywhere; only the sun's times and direction worked out from it are shown.
   Everything is worked out here, offline (the sun's place from the date, the time and the position). */
(function () {
  'use strict';
  if (window.BothyRanger) return;

  var ROOT = document.documentElement;
  var EVERY = 30000;            // ask for the position this often while the page is shown
  var WORDS = {
    en: {
      title: 'Where am I', fix: function (m) { return 'Fix' + (m != null ? ' · ±' + m + ' m' : ''); }, old: function (n) { return 'Last fix ' + n + ' min ago'; },
      searching: 'Searching', sats: 'Satellites', satsValue: function (u, s) { return u + ' used of ' + s + ' heard'; },
      clock: 'Clock', clocks: { gps: 'from GPS', network: 'from the network', none: 'not set yet', unknown: '–' }, height: 'Height',
      sun: function (deg, dir) { return 'Sun at ' + deg + '° · ' + dir; },
      sunTip: function (h) { return 'Face the sun: north is at your ' + h + ' o’clock.'; },
      north: 'North by the Pole Star', northTip: 'Find the Plough and follow its two end stars upwards to the Pole Star. North is straight below it.',
      south: 'South by the Southern Cross', southTip: 'Follow the Southern Cross’s long arm four and a half times its length. South is straight below that point.',
      none: 'No position yet', noneTip: 'The compass and the day’s light appear once the GPS has a fix. Outside, with a view of the sky, that takes a few minutes.',
      locked: 'Position locked', lockedTip: 'This browser needs the Settings PIN to see the device’s position.', unlock: 'Unlock',
      map: 'Open on the map', ring: function (what) { return 'Compass ring: ' + what; },
      sunrise: 'Sunrise', sunset: 'Sunset', now: 'Now', left: function (t) { return t + ' of light left'; }, until: function (t) { return 'Sunrise in ' + t; },
      up: 'The sun stays up today', down: 'The sun stays down today', day: 'Daylight today',
      dirs: ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'], letters: ['N', 'E', 'S', 'W']
    },
    de: {
      title: 'Wo bin ich', fix: function (m) { return 'Position' + (m != null ? ' · ±' + m + ' m' : ''); }, old: function (n) { return 'Letzte Position vor ' + n + ' min'; },
      searching: 'Sucht', sats: 'Satelliten', satsValue: function (u, s) { return u + ' genutzt von ' + s + ' empfangen'; },
      clock: 'Uhrzeit', clocks: { gps: 'vom GPS', network: 'aus dem Netz', none: 'noch nicht gestellt', unknown: '–' }, height: 'Höhe',
      sun: function (deg, dir) { return 'Sonne bei ' + deg + '° · ' + dir; },
      sunTip: function (h) { return 'Schau zur Sonne: Norden liegt auf ' + h + ' Uhr.'; },
      north: 'Norden am Polarstern', northTip: 'Such den Großen Wagen und verlängere seine zwei hinteren Sterne nach oben bis zum Polarstern. Norden liegt genau darunter.',
      south: 'Süden am Kreuz des Südens', southTip: 'Verlängere den langen Arm des Kreuz des Südens um das Viereinhalbfache. Süden liegt genau unter diesem Punkt.',
      none: 'Noch keine Position', noneTip: 'Kompass und Tageslicht erscheinen, sobald das GPS eine Position hat. Draußen mit freiem Himmel dauert das ein paar Minuten.',
      locked: 'Position gesperrt', lockedTip: 'Dieser Browser braucht die Settings-PIN, um die Position des Geräts zu sehen.', unlock: 'Entsperren',
      map: 'Auf der Karte zeigen', ring: function (what) { return 'Kompassring: ' + what; },
      sunrise: 'Sonnenaufgang', sunset: 'Sonnenuntergang', now: 'Jetzt', left: function (t) { return 'noch ' + t + ' Tageslicht'; }, until: function (t) { return 'Sonnenaufgang in ' + t; },
      up: 'Die Sonne geht heute nicht unter', down: 'Die Sonne geht heute nicht auf', day: 'Tageslicht heute',
      dirs: ['Norden', 'Nordosten', 'Osten', 'Südosten', 'Süden', 'Südwesten', 'Westen', 'Nordwesten'], letters: ['N', 'O', 'S', 'W']
    }
  };
  var RAD = Math.PI / 180;

  var light = null;             // today's light in times only (see drawDay), for hearth.js
  var day = null, sky = null, gps = null, place = null, locked = false, watcher = null, ticker = 0;

  function ranger() { return /^(ranger|signal|hearth)$/.test(ROOT.getAttribute('data-bothy-design') || ''); }
  function home() { return document.body && document.body.getAttribute('data-page') === 'home'; }
  function words() { return /^de\b/i.test(ROOT.lang || '') ? WORDS.de : WORDS.en; }

  // ---- the sun ------------------------------------------------------------------------------------------
  /** The sun's direction (degrees from north, clockwise) and height above the horizon (degrees) at a moment
      and a place: the usual low-precision formulas (about 0.01°), plenty for a compass and sunrise times. */
  function sunAt(when, lat, lon) {
    var d = (when.getTime() - Date.UTC(2000, 0, 1, 12)) / 86400000;
    var g = (357.529 + 0.98560028 * d) * RAD;
    var q = 280.459 + 0.98564736 * d;
    var l = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD;
    var e = (23.439 - 0.00000036 * d) * RAD;
    var ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
    var dec = Math.asin(Math.sin(e) * Math.sin(l));
    var gmst = (18.697374558 + 24.06570982441908 * d) % 24;
    var h = (gmst * 15 + lon) * RAD - ra;
    var phi = lat * RAD;
    var alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(h));
    var az = Math.atan2(Math.sin(h), Math.cos(h) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)) / RAD + 180;
    return { azimuth: (az % 360 + 360) % 360, altitude: alt / RAD };
  }

  /** Sunrise and sunset on the day that starts at `midnight` (local), found where the sun's top edge crosses
      the horizon (-0.833°, with refraction). Null when it doesn't cross that day (polar day or night). */
  function sunTimes(midnight, lat, lon) {
    var edge = -0.833, step = 10 * 60000, rise = null, set = null;
    var above = function (t) { return sunAt(new Date(t), lat, lon).altitude > edge; };
    var start = midnight.getTime(), was = above(start), upAtMidnight = was;
    for (var t = start + step; t <= start + 86400000; t += step) {
      var is = above(t);
      if (is !== was) {
        var lo = t - step, hi = t;
        for (var i = 0; i < 12; i += 1) { var mid = (lo + hi) / 2; if (above(mid) === was) lo = mid; else hi = mid; }
        if (is && rise == null) rise = new Date(hi); else if (!is && set == null) set = new Date(hi);
        was = is;
      }
    }
    return { rise: rise, set: set, up: upAtMidnight };
  }

  function midnightOf(date, add) { return new Date(date.getFullYear(), date.getMonth(), date.getDate() + (add || 0)); }
  function clockTime(date) { return ('0' + date.getHours()).slice(-2) + ':' + ('0' + date.getMinutes()).slice(-2); }
  function span(ms) {
    var minutes = Math.max(0, Math.round(ms / 60000)), h = Math.floor(minutes / 60), m = minutes % 60;
    return h ? h + ' h ' + m + ' min' : m + ' min';
  }
  function dayShare(date) { return (date.getTime() - midnightOf(date).getTime()) / 86400000 * 100; }

  // ---- drawing ------------------------------------------------------------------------------------------
  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  /** Keep whether the sun is up and when it next sets or rises, and say so ("bothyLight"); never the position. */
  function tell(next) {
    if (!light && !next) return;
    light = next;
    try { window.dispatchEvent(new CustomEvent('bothyLight', { detail: next })); } catch (_) {}
  }

  function drawDay(now) {
    if (!day) return;
    var w = words();
    if (!place) { day.hidden = true; tell(null); return; }
    var today = sunTimes(midnightOf(now), place.lat, place.lon);
    var track = el('div', 'rn-track'), times = el('div', 'rn-times');
    var hours = el('div', 'rn-hours');
    ['00', '03', '06', '09', '12', '15', '18', '21', '24'].forEach(function (h) { hours.appendChild(el('span', '', h)); });
    var from = today.rise ? dayShare(today.rise) : 0, to = today.set ? dayShare(today.set) : 100;
    var lit = !today.rise && !today.set ? (today.up ? [[0, 100]] : []) : from < to ? [[from, to]] : [[0, to], [from, 100]];
    lit.forEach(function (part) {
      var light = el('span', 'rn-light');
      light.style.left = part[0] + '%'; light.style.width = (part[1] - part[0]) + '%';
      track.appendChild(light);
      var spent = Math.min(part[1], dayShare(now)) - part[0];
      if (spent > 0) {
        var gone = el('span', 'rn-gone');
        gone.style.left = part[0] + '%'; gone.style.width = spent + '%';
        track.appendChild(gone);
      }
    });
    var marker = el('span', 'rn-now');
    marker.style.left = dayShare(now) + '%';
    track.appendChild(marker);
    var add = function (label, value) {
      var item = el('span', '', label + ' ');
      item.appendChild(el('b', '', value));
      times.appendChild(item);
    };
    if (today.rise) add(w.sunrise, clockTime(today.rise));
    if (today.set) add(w.sunset, clockTime(today.set));
    // Up now: light left until the next sunset; down: the next sunrise (today's or tomorrow's).
    var note, up = sunAt(now, place.lat, place.lon).altitude > -0.833;
    var next = function (key) {
      if (today[key] && today[key] > now) return today[key];
      return sunTimes(midnightOf(now, 1), place.lat, place.lon)[key];
    };
    if (!today.rise && !today.set) note = today.up ? w.up : w.down;
    else if (up) note = next('set') ? w.left(span(next('set') - now)) : w.up;
    else note = next('rise') ? w.until(span(next('rise') - now)) : w.down;
    tell({ up: up, never: !today.rise && !today.set, next: !today.rise && !today.set ? null : next(up ? 'set' : 'rise') || null });
    times.appendChild(el('span', 'rn-left', w.now + ' ' + clockTime(now) + ' · ' + note));
    day.setAttribute('aria-label', w.day);
    day.replaceChildren(hours, track, times);
    day.hidden = false;
  }

  /** The compass ring: 260 x 240, its middle at (130, 120). `body` is where the sun or the star is (degrees from
      north), or null; `label` says what the ring shows. */
  function ring(body, sun, label) {
    var at = function (deg, r) { return [130 + r * Math.sin(deg * RAD), 120 - r * Math.cos(deg * RAD)]; };
    var w = words(), svg = '<svg viewBox="0 0 260 240" role="img" aria-label="' + w.ring(label).replace(/"/g, '') + '">' +
      '<circle class="rn-ring" cx="130" cy="120" r="100"/><circle class="rn-ticks" cx="130" cy="120" r="100"/>' +
      '<circle class="rn-inner" cx="130" cy="120" r="70"/>' +
      '<path class="rn-cardinal" d="M130 20v16M230 120h-16M130 220v-16M30 120h16"/>';
    [[0, 46], [90, 126], [180, 206], [270, 126]].forEach(function (p, i) {
      var x = [130, 210, 130, 50][i];
      svg += '<text class="rn-letter' + (i === 0 ? ' rn-north' : '') + '" x="' + x + '" y="' + p[1] + '">' + w.letters[i] + '</text>';
    });
    if (body != null) {
      var end = at(body, 62), mark = at(body, 100);
      svg += '<path class="rn-ray" d="M130 120L' + end[0].toFixed(1) + ' ' + end[1].toFixed(1) + '"/>';
      if (sun) svg += '<circle class="rn-body" cx="' + mark[0].toFixed(1) + '" cy="' + mark[1].toFixed(1) + '" r="11"/>';
      else {
        // A five-pointed star on the ring.
        var pts = [];
        for (var i = 0; i < 10; i += 1) {
          var r = i % 2 ? 5 : 12, a = i * 36 * RAD;
          pts.push((mark[0] + r * Math.sin(a)).toFixed(1) + ',' + (mark[1] - r * Math.cos(a)).toFixed(1));
        }
        svg += '<polygon class="rn-body" points="' + pts.join(' ') + '"/>';
      }
    }
    return svg + '<circle class="rn-centre" cx="130" cy="120" r="4"/></svg>';
  }

  function drawSky(now) {
    if (!sky) return;
    var w = words();
    if (!gps || !gps.enabled) { sky.hidden = true; return; }
    var head = el('div', 'rn-sky-head');
    head.appendChild(el('h2', '', w.title));
    var fix = el('span', 'rn-fix');
    if (place && !place.stale) fix.textContent = '● ' + w.fix(place.accuracy != null ? Math.round(place.accuracy) : null);
    else if (place) { fix.textContent = w.old(Math.max(1, Math.round((place.age || 0) / 60))); fix.setAttribute('data-level', 'wait'); }
    else { fix.textContent = locked ? w.locked : w.searching; fix.setAttribute('data-level', 'wait'); }
    head.appendChild(fix);

    var what = el('p', 'rn-what'), tip = el('p', 'rn-tip'), picture = document.createElement('div');
    var unlock = null;
    if (!place && locked) {
      what.textContent = w.locked; tip.textContent = w.lockedTip; picture.innerHTML = ring(null, false, w.locked);
      unlock = el('button', 'rn-map', w.unlock);
      unlock.type = 'button';
      unlock.addEventListener('click', function () {
        window.BothyGPS.position({ prompt: true }).then(function (answer) { onPosition(answer); if (watcher) watcher.now(); });
      });
    } else if (!place) {
      what.textContent = w.none; tip.textContent = w.noneTip; picture.innerHTML = ring(null, false, w.none);
    } else {
      var sun = sunAt(now, place.lat, place.lon);
      if (sun.altitude > -0.833) {
        var deg = Math.round(sun.azimuth) % 360, dir = w.dirs[Math.round(deg / 45) % 8];
        // Facing the sun, north is (360 - azimuth) degrees round to the right: as a clock face, 12 straight ahead.
        var hour = Math.round(((360 - deg) % 360) / 30) % 12 || 12;
        what.textContent = w.sun(deg, dir); tip.textContent = w.sunTip(hour);
        picture.innerHTML = ring(deg, true, what.textContent);
      } else if (place.lat >= 0) {
        what.textContent = w.north; tip.textContent = w.northTip; picture.innerHTML = ring(0, false, w.north);
      } else {
        what.textContent = w.south; tip.textContent = w.southTip; picture.innerHTML = ring(180, false, w.south);
      }
    }
    var facts = document.createElement('dl');
    var fact = function (label, value) { facts.appendChild(el('dt', '', label)); facts.appendChild(el('dd', '', value)); };
    var sats = gps.satellites || {};
    if (typeof sats.used === 'number' && typeof sats.seen === 'number') fact(w.sats, w.satsValue(sats.used, sats.seen));
    fact(w.clock, w.clocks[gps.clock] || w.clocks.unknown);
    if (place && typeof place.alt === 'number') fact(w.height, Math.round(place.alt) + ' m');
    var map = el('a', 'rn-map', w.map);
    map.href = '/maps/viewer.html';
    sky.replaceChildren(head, picture.firstChild, what, tip, facts, unlock || map);
    sky.hidden = false;
  }

  function draw() {
    if (!day || !sky) return;
    var now = new Date();
    drawDay(now);
    drawSky(now);
  }

  // ---- the position ---------------------------------------------------------------------------------------
  function onPosition(answer) {
    if (answer && !answer.unavailable) locked = !!answer.locked;
    if (answer && typeof answer.lat === 'number' && typeof answer.lon === 'number' && answer.fix) {
      place = { lat: answer.lat, lon: answer.lon, alt: answer.alt, accuracy: answer.accuracy, age: answer.age, stale: !!answer.stale };
    } else if (answer && (answer.locked || answer.enabled === false)) {
      place = null;
    }
    // No answer from the service (unavailable): keep the last position; the sun moves slowly.
    draw();
  }

  /** Watch the position only while it can be shown: Ranger, Signal or Hearth, Home, a GPS receiver switched on. */
  function sync() {
    var want = ranger() && home() && gps && gps.enabled && window.BothyGPS;
    if (want && !watcher) watcher = window.BothyGPS.watch(onPosition, EVERY);
    if (!want && watcher) { watcher.stop(); watcher = null; place = null; locked = false; }
    if (want && !ticker) ticker = setInterval(draw, 60000);
    if (!want && ticker) { clearInterval(ticker); ticker = 0; }
    draw();
  }

  function add() {
    var main = document.querySelector('main.case-home');
    if (!main || day) return;
    day = el('section'); day.id = 'rn-day'; day.hidden = true;
    sky = el('aside'); sky.id = 'rn-sky'; sky.hidden = true; sky.setAttribute('aria-live', 'polite');
    main.insertBefore(sky, main.firstChild);
    main.insertBefore(day, sky);
    sync();
  }

  window.addEventListener('bothyStatus', function (event) {
    var d = event.detail;
    if (!d || typeof d !== 'object') return;
    var g = d.gps && typeof d.gps === 'object' ? d.gps : null;
    gps = g && g.enabled ? { enabled: true, state: String(g.state || ''), satellites: g.satellites || {}, clock: String(g.clock || 'unknown') } : null;
    sync();
  });
  window.addEventListener('bothyLookChanged', sync);
  window.addEventListener('bothyLanguageChanged', draw);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add);
  else add();

  window.BothyRanger = { sunAt: sunAt, sunTimes: sunTimes, light: function () { return light; } };
})();
