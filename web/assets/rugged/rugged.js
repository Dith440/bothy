/* BOTHY_RUGGED_V1 — the Rugged design's status line and the More menu on phones (rugged.css draws them).

   Runs in <head>, right after look-v1.js, like topbar-first-frame-v1.js: it finishes its part as soon as the
   top bar has been read in, before the browser draws, so the first frame already has the status line and
   nothing jumps. It adds, in every design (rugged.css shows them only in Rugged, so Settings › Appearance can
   switch designs without a reload):
     - #rg-strip after the top bar: the services, storage, uptime, the GPS fix (when the device has a GPS
       receiver; never the position) and the device's time. The values come
       from the top bar's own /api/status refresh (classic-runtime-v2.js sends them as "bothyStatus"); no
       request of its own. The last ones are kept for this tab, so the next page starts with them.
     - copies of the Mesh, Library and Radio links at the top of the Apps menu, which the phone's bottom bar
       (Home, Ask AI, Medical, Maps, Knowledge, More) has no room for.
   The battery and the temperature stay the top bar's own; rugged.css places them in the line, and this script
   measures them so the line's gaps stay even (fitStrip). */
(function () {
  'use strict';
  if (window.BothyRugged || !window.MutationObserver) return;

  var ROOT = document.documentElement;
  var STORE = 'bothy.rugged.strip.v1';
  var MORE = { mesh: 'mesh', kiwix: 'library', radio: 'radio' };  // page: its icon in the menu
  var WORDS = {
    en: { label: 'Device status', up: 'All services up', down: function (n) { return n + (n === 1 ? ' service down' : ' services down'); },
          wait: 'Services …', storage: 'Storage', uptime: 'Uptime',
          gps: { fix: function (f, n) { return f + (n != null ? ' · ' + n + ' sat' : ''); }, searching: 'searching', none: 'no signal' } },
    de: { label: 'Gerätestatus', up: 'Alle Dienste laufen', down: function (n) { return n + (n === 1 ? ' Dienst gestört' : ' Dienste gestört'); },
          wait: 'Dienste …', storage: 'Speicher', uptime: 'Laufzeit',
          gps: { fix: function (f, n) { return f + (n != null ? ' · ' + n + ' Sat' : ''); }, searching: 'sucht', none: 'kein Signal' } }
  };
  // The older style layers name "Bothy UI" (and "Segoe UI") as their font, which cabin.css points at Figtree.
  // In Rugged they point at Chakra Petch instead: faces added from a script come after cabin.css's, so they
  // win, and they are only there while the design is Rugged (Settings › Appearance can switch back without a
  // reload). A script's faces, unlike a <style> element, are allowed where a page's CSP has style-src 'self'.
  var FONTS = [
    ['/assets/fonts/ChakraPetch-Medium.ttf?v=d480f4f974', '100 449'],
    ['/assets/fonts/ChakraPetch-SemiBold.ttf?v=45264de320', '450 619'],
    ['/assets/fonts/ChakraPetch-Bold.ttf?v=65fbf76d95', '620 1000']
  ];
  var strip = null, last = null, done = false, faces = null;

  function rugged() { return ROOT.getAttribute('data-bothy-design') === 'rugged'; }

  function preloadFonts() {
    if (!rugged() || !document.head) return;
    FONTS.slice(0, 2).forEach(function (font) {
      var link = document.createElement('link');
      link.rel = 'preload'; link.as = 'font'; link.type = 'font/ttf'; link.crossOrigin = 'anonymous'; link.href = font[0];
      document.head.appendChild(link);
    });
  }

  function syncFaces() {
    if (!document.fonts || typeof FontFace !== 'function') return;
    if (!rugged()) {
      if (faces) { faces.forEach(function (face) { document.fonts.delete(face); }); faces = null; }
      return;
    }
    if (faces) return;
    faces = [];
    ['Bothy UI', 'Segoe UI'].forEach(function (family) {
      FONTS.forEach(function (font) {
        var face = new FontFace(family, 'url("' + font[0] + '") format("truetype")', { weight: font[1], style: 'normal', display: 'swap' });
        document.fonts.add(face);
        faces.push(face);
      });
    });
  }

  function words() { return /^de\b/i.test(ROOT.lang || '') ? WORDS.de : WORDS.en; }

  /** What the line shows, from an /api/status answer. */
  function summary(d) {
    if (!d || typeof d !== 'object') return null;
    var counts = d.health && d.health.service_counts, failed = null;
    if (counts && typeof counts === 'object') failed = Number(counts.failed || 0);
    else if (d.services && typeof d.services === 'object') {
      failed = Object.keys(d.services).filter(function (k) { return d.services[k] === 'failed'; }).length;
    }
    return {
      failed: failed,
      storage: d.data_disk && d.data_disk.percent ? String(d.data_disk.percent) : '',
      uptime: d.uptime && d.uptime.display ? String(d.uptime.display) : '',
      time: d.local_time ? String(d.local_time) : '',
      gps: d.gps && d.gps.enabled ? {
        state: String(d.gps.state || ''), fix: d.gps.fix ? String(d.gps.fix).toUpperCase() : '',
        used: d.gps.satellites && typeof d.gps.satellites.used === 'number' ? d.gps.satellites.used : null
      } : null
    };
  }

  function part(cls, label, value) {
    var span = document.createElement('span');
    span.className = cls;
    if (label) span.appendChild(document.createTextNode(label + ' '));
    var b = document.createElement('b');
    b.textContent = value || '--';
    span.appendChild(b);
    return span;
  }

  function render() {
    if (!strip) return;
    var w = words(), s = last || {};
    var services = document.createElement('span');
    services.className = 'rg-services';
    services.setAttribute('data-level', s.failed == null ? 'unknown' : s.failed ? 'bad' : 'ok');
    services.textContent = s.failed == null ? w.wait : s.failed ? w.down(s.failed) : w.up;
    var time = document.createElement('span');
    time.className = 'rg-time';
    time.textContent = s.time || '';
    var parts = [services, part('rg-storage', w.storage, s.storage), part('rg-uptime', w.uptime, s.uptime)];
    if (s.gps) {
      var gps = part('rg-gps', 'GPS', s.gps.state === 'fix' ? w.gps.fix(s.gps.fix, s.gps.used)
        : s.gps.state === 'searching' ? w.gps.searching : w.gps.none);
      gps.setAttribute('data-level', s.gps.state === 'fix' ? 'ok' : s.gps.state === 'searching' ? 'wait' : 'bad');
      parts.push(gps);
    }
    parts.push(time);
    strip.replaceChildren.apply(strip, parts);
    strip.setAttribute('aria-label', w.label);
  }

  /** The temperature sits at the line's right end; the battery one gap before it, and the line's own text ends
      one gap before the battery. Their widths change with the values, so they are measured. Only in Rugged
      (rugged.css fixes them in the line); in Classic they are in the top bar and nothing is set. */
  function fitStrip() {
    var header = document.getElementById('cf-header');
    var status = header && header.querySelector('.cf-status');
    if (!strip || !status) return;
    if (!rugged() || getComputedStyle(status).position !== 'fixed' || !status.offsetWidth) {
      strip.style.removeProperty('--rg-strip-end');
      return;
    }
    var width = ROOT.clientWidth, gap = parseFloat(getComputedStyle(strip).columnGap) || 22;
    var edge = status.getBoundingClientRect().left;
    var slot = header.querySelector('.cd-ups-v3-slot'), button = slot && slot.querySelector('#cd-ups-v3-button');
    if (slot && button && button.offsetWidth) {
      // The button has 8 px of air at each side of its icon and number; the gap counts from what is drawn.
      var air = parseFloat(getComputedStyle(button).paddingRight) || 0;
      slot.style.setProperty('--rg-ups-right', Math.round(width - edge + gap - air) + 'px');
      edge = button.getBoundingClientRect().left + (parseFloat(getComputedStyle(button).paddingLeft) || 0);
    }
    strip.style.setProperty('--rg-strip-end', Math.max(0, Math.round(width - edge + gap)) + 'px');
  }

  var fitting = 0;
  function refit() {
    if (fitting) return;
    var run = function () { fitting = 0; fitStrip(); };
    fitting = window.requestAnimationFrame ? window.requestAnimationFrame(run) : setTimeout(run, 16);
  }

  function addStrip(header) {
    if (strip || !header.parentNode) return;
    strip = document.createElement('div');
    strip.id = 'rg-strip';
    strip.setAttribute('role', 'group');
    header.parentNode.insertBefore(strip, header.nextSibling);
    render();
    // The battery and the temperature change width with their values; the battery's slot is filled in later.
    if (window.ResizeObserver) {
      var sizes = new ResizeObserver(refit);
      var watchParts = function () {
        [header.querySelector('.cf-status'), header.querySelector('#cd-ups-v3-button')].forEach(function (el) {
          if (el && !el.hasAttribute('data-rg-watched')) { el.setAttribute('data-rg-watched', ''); sizes.observe(el); }
        });
      };
      watchParts();
      new MutationObserver(function () { watchParts(); refit(); }).observe(header, { childList: true, subtree: true });
    }
    window.addEventListener('resize', refit);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(refit);
    refit();
  }

  function addMoreLinks(header) {
    var menu = header.querySelector('.cf-apps-menu');
    if (!menu) return;
    Object.keys(MORE).reverse().forEach(function (page) {
      var link = header.querySelector('.cf-nav > a[data-page="' + page + '"]');
      if (!link || menu.querySelector('.rg-more-link[data-page="' + page + '"]')) return;
      // Built like the menu's own entries: an icon (bothy-icons.js draws it) and the name in a label.
      var copy = link.cloneNode(false);
      copy.classList.remove('active');
      copy.removeAttribute('aria-current');
      copy.classList.add('rg-more-link');
      copy.setAttribute('role', 'menuitem');
      copy.setAttribute('data-cd-icon', MORE[page]);
      var label = document.createElement('span');
      label.setAttribute('data-cd-menu-label', '');
      label.textContent = link.textContent.trim();
      copy.appendChild(label);
      menu.insertBefore(copy, menu.firstChild);
    });
  }

  /** Once the top bar has been read in completely (its last part, the temperature, is there). */
  function finish(force) {
    if (done) return true;
    var header = document.getElementById('cf-header');
    if (!header || (!force && !header.querySelector('.cf-status') && !header.nextSibling)) return false;
    done = true;
    syncFaces();
    addStrip(header);
    addMoreLinks(header);
    return true;
  }

  try { last = JSON.parse(sessionStorage.getItem(STORE) || 'null'); } catch (_) { last = null; }

  window.addEventListener('bothyStatus', function (event) {
    var next = summary(event.detail);
    if (!next) return;
    last = next;
    try { sessionStorage.setItem(STORE, JSON.stringify(next)); } catch (_) {}
    render();
  });
  window.addEventListener('bothyLanguageChanged', render);
  window.addEventListener('bothyLookChanged', function () { if (done) { syncFaces(); refit(); } });

  preloadFonts();
  if (!finish(false)) {
    var watch = new MutationObserver(function () { if (finish(false)) watch.disconnect(); });
    watch.observe(ROOT, { childList: true, subtree: true });
    document.addEventListener('DOMContentLoaded', function () { watch.disconnect(); finish(true); });
  }

  window.BothyRugged = { summary: summary, render: render };
})();
