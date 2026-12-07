/* BOTHY_HEARTH_V1 — the Hearth design's greeting, "the hut" tiles and its font (hearth.css draws them).

   Runs in <head>, right after signal.js. On Home, in every design (hearth.css shows it only in Hearth, so
   Settings › Appearance can switch designs without a reload), it adds #hh-hut under the title:
     - a greeting for the time of day, the date and, when the device has a GPS position, when the light goes or
       comes back (ranger.js works it out and says it as "bothyLight": times only, never the position);
     - up to four tiles: the battery (when the device has one: the top bar's own reading, from the UPS button), the
       GPS fix (with a receiver), the space left, the warmth of the processor and how long the device has been up.
   The values come from the top bar's own /api/status refresh (classic-runtime-v2.js sends them as "bothyStatus");
   no request of its own, and the position is never read.

   The older style layers name "Bothy UI" (and "Segoe UI") as their font, which cabin.css points at Figtree. In
   Hearth they point at Nunito instead, as rugged.js does with Chakra Petch: faces added from a script come after
   cabin.css's, so they win, and they are only there while the design is Hearth. */
(function () {
  'use strict';
  if (window.BothyHearth) return;

  var ROOT = document.documentElement;
  var FONT = '/assets/fonts/Nunito.ttf?v=bb55a5ca5c';
  var WORDS = {
    en: {
      label: 'The hut', morning: 'Good morning', afternoon: 'Good afternoon', evening: 'Good evening',
      goes: ['the light goes at ', ', in '], comes: ['the light comes back at ', ', in '],
      up: 'the sun stays up today', down: 'the sun stays down today',
      power: 'Power', full: 'plenty left', low: 'getting low', mains: 'plugged in',
      where: 'Where', fix: 'Fix', searching: 'Searching', none: 'No signal', sky: 'needs a view of the sky', receiver: 'check the receiver',
      sats: function (n) { return n + (n === 1 ? ' satellite' : ' satellites'); },
      space: 'Space', free: function (p) { return 'free, ' + p + '% used'; },
      warmth: 'Warmth', warm: 'the processor is fine', hot: 'the processor is hot',
      awake: 'Awake', allUp: 'all services up', failed: function (n) { return n + (n === 1 ? ' service down' : ' services down'); }
    },
    de: {
      label: 'Die Hütte', morning: 'Guten Morgen', afternoon: 'Guten Tag', evening: 'Guten Abend',
      goes: ['das Licht geht um ', ', in '], comes: ['das Licht kommt um ', ' zurück, in '],
      up: 'die Sonne geht heute nicht unter', down: 'die Sonne geht heute nicht auf',
      power: 'Strom', full: 'reicht noch gut', low: 'geht zur Neige', mains: 'am Netz',
      where: 'Standort', fix: 'Gefunden', searching: 'Sucht', none: 'Kein Signal', sky: 'braucht freien Himmel', receiver: 'Empfänger prüfen',
      sats: function (n) { return n + (n === 1 ? ' Satellit' : ' Satelliten'); },
      space: 'Platz', free: function (p) { return 'frei, ' + p + ' % belegt'; },
      warmth: 'Wärme', warm: 'dem Prozessor geht es gut', hot: 'der Prozessor ist heiß',
      awake: 'Wach seit', allUp: 'alle Dienste laufen', failed: function (n) { return n + (n === 1 ? ' Dienst gestört' : ' Dienste gestört'); }
    }
  };

  var hut = null, status = null, light = null, faces = null, ticker = 0, observer = null;

  function hearth() { return ROOT.getAttribute('data-bothy-design') === 'hearth'; }
  function german() { return /^de\b/i.test(ROOT.lang || ''); }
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
  function clock(date) { return ('0' + date.getHours()).slice(-2) + ':' + ('0' + date.getMinutes()).slice(-2); }
  function span(ms) {
    var minutes = Math.max(0, Math.round(ms / 60000)), h = Math.floor(minutes / 60), m = minutes % 60;
    return h ? h + ' h ' + m + ' min' : m + ' min';
  }

  function syncFaces() {
    if (!document.fonts || typeof FontFace !== 'function') return;
    if (!hearth()) {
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

  /** "Monday 7 December · the light goes at 16:24, in 1 h 52 min" */
  function dateLine(w, now) {
    var line = el('p', 'hh-date', now.toLocaleDateString(german() ? 'de-DE' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^(\w+),(?= \d+ )/, german() ? '$1,' : '$1'));
    if (!light) return line;
    line.appendChild(document.createTextNode(' · '));
    if (light.never || !light.next) line.appendChild(document.createTextNode(light.up ? w.up : w.down));
    else {
      var text = light.up ? w.goes : w.comes;
      line.appendChild(document.createTextNode(text[0]));
      line.appendChild(el('b', '', clock(light.next)));
      line.appendChild(document.createTextNode(text[1] + span(light.next - now)));
    }
    return line;
  }

  function tile(label, value, note, level) {
    var box = el('div', 'hh-tile');
    if (level) box.setAttribute('data-level', level);
    box.appendChild(el('dt', '', label));
    box.appendChild(el('dd', 'hh-value', value));
    box.appendChild(el('dd', 'hh-note', note));
    return box;
  }

  function tiles(w) {
    var d = status || {}, out = [];
    // The battery as the top bar's UPS button shows it ("82%"); no button, "--%" or "offline": there is none to show.
    var ups = document.querySelector('#cd-ups-v3-button'), shown = ups && ups.querySelector('.ups-v3-percent');
    var power = shown && ups.getAttribute('data-state') !== 'offline' ? number(shown.textContent) : null;
    if (power != null) {
      var mains = ups.getAttribute('data-external') === '1', low = power < 35 && !mains;
      out.push(tile(w.power, Math.round(power) + (german() ? ' %' : '%'), mains ? w.mains : low ? w.low : w.full, low ? 'warn' : ''));
    }
    if (d.gps && d.gps.enabled) {
      var state = String(d.gps.state || ''), used = d.gps.satellites && d.gps.satellites.used;
      out.push(state === 'fix' ? tile(w.where, w.fix, typeof used === 'number' ? w.sats(used) : 'GPS')
        : state === 'searching' ? tile(w.where, w.searching, w.sky) : tile(w.where, w.none, w.receiver, 'warn'));
    }
    var free = number(d.data_disk && d.data_disk.free_gb), disk = number(d.data_disk && d.data_disk.percent);
    if (free != null && disk != null) out.push(tile(w.space, Math.round(free) + ' GB', w.free(Math.round(disk)), disk >= 90 ? 'warn' : ''));
    var temp = number(d.temp_c);
    if (temp != null) out.push(tile(w.warmth, Math.round(temp) + ' °C', temp >= 75 ? w.hot : w.warm, temp >= 75 ? 'warn' : ''));
    if (d.uptime && d.uptime.display) {
      var counts = d.health && d.health.service_counts, failed = Number(counts && counts.failed || 0);
      out.push(tile(w.awake, String(d.uptime.display), failed ? w.failed(failed) : w.allUp, failed ? 'warn' : ''));
    }
    return out.slice(0, 4);
  }

  function draw() {
    if (!hut) return;
    var w = german() ? WORDS.de : WORDS.en, now = new Date(), h = now.getHours();
    var parts = [el('p', 'hh-hello', h >= 5 && h < 12 ? w.morning : h >= 12 && h < 18 ? w.afternoon : w.evening), dateLine(w, now)];
    var boxes = tiles(w);
    if (boxes.length) {
      var list = el('dl', 'hh-tiles');
      boxes.forEach(function (box) { list.appendChild(box); });
      parts.push(list);
    }
    hut.setAttribute('aria-label', w.label);
    hut.replaceChildren.apply(hut, parts);
  }

  /** Keep the greeting going (and watch the battery) only while it can be seen: Hearth, on Home. */
  function sync() {
    syncFaces();
    var want = hearth() && !!hut;
    if (want && !ticker) {
      // On the minute, then every minute.
      ticker = setTimeout(function tick() { draw(); ticker = setTimeout(tick, 60000 - Date.now() % 60000 + 50); }, 60000 - Date.now() % 60000 + 50);
    }
    if (!want && ticker) { clearTimeout(ticker); ticker = 0; }
    if (want && !observer && window.MutationObserver) {
      var ups = document.querySelector('#cd-ups-v3-button');
      if (ups) {
        observer = new MutationObserver(draw);
        observer.observe(ups, { subtree: true, characterData: true, childList: true, attributes: true, attributeFilter: ['data-external', 'data-state'] });
      }
    }
    if (!want && observer) { observer.disconnect(); observer = null; }
    if (want) draw();
  }

  function add() {
    var hero = document.querySelector('main.case-home .case-home-hero');
    if (hero && !hut) {
      hut = el('section'); hut.id = 'hh-hut';
      hero.appendChild(hut);
      light = window.BothyRanger && window.BothyRanger.light ? window.BothyRanger.light() : null;
    }
    sync();
  }

  window.addEventListener('bothyStatus', function (event) {
    var d = event.detail;
    if (!d || typeof d !== 'object') return;
    status = d;
    if (hearth()) { if (!observer) sync(); else draw(); }
  });
  window.addEventListener('bothyLight', function (event) { light = event.detail || null; if (hearth()) draw(); });
  window.addEventListener('bothyLookChanged', sync);
  window.addEventListener('bothyLanguageChanged', draw);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add);
  else add();
  syncFaces();

  window.BothyHearth = { draw: draw };
})();
