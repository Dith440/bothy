/* BOTHY_TOPBAR_FIRST_FRAME_V1
   Finishes the top bar before the browser draws it.

   The language highlight, the German labels, the temperature and the battery were filled
   in by page scripts after the first frame, so every page change showed an unfinished top
   bar for a moment (EN grey, "--.-°C", "--%") and then the finished one: a flicker. This
   runs in <head>, before the top bar is read in, and fills each part in as soon as it has
   been read. MutationObserver callbacks run before the browser gets to draw, so the first
   frame is already the finished top bar. The page scripts later set the same values, so
   nothing changes on screen. Only sets what the page scripts would set; never adds
   anything of its own (except the kiosk's loading screen, below). */
(function () {
  'use strict';
  if (window.__BOTHY_TOPBAR_FIRST_FRAME_V1__ || document.readyState !== 'loading' || !window.MutationObserver) return;
  window.__BOTHY_TOPBAR_FIRST_FRAME_V1__ = true;

  var ROOT = document.documentElement;

  // BOTHY_KIOSK_LOADING_V1: opened by the kiosk's loading page (web/boot/), the page keeps that page's look
  // (the boot splash's background, Bothy mark and spinner, Classic's or Rugged's) over everything, top bar and scroll bar included,
  // until it is ready (data-cd-page-boot, topbar-stability-v1.js). So the kiosk never shows a half-built
  // page and nothing moves: the spinner goes on turning where it was. The loading page leaves a note, with
  // its pictures, for the one page it opens.
  (function () {
    var note = null;
    try {
      note = JSON.parse(sessionStorage.getItem('bothy.kiosk.loading') || 'null');
      sessionStorage.removeItem('bothy.kiosk.loading');
    } catch (_) {}
    if (!note || typeof note.at !== 'number' || Date.now() - note.at > 15000) return;
    if (ROOT.getAttribute('data-cd-page-boot') !== 'loading') return;
    function picture(value) {
      return typeof value === 'string' && /^url\("data:image\/png;base64,[A-Za-z0-9+\/=]+"\)$/.test(value) ? value : 'none';
    }
    // At the very pixels the loading page used (the boot splash's places on this screen, web/boot/), in page
    // pixels as it has them: screen pixels divided by the kiosk's zoom.
    var dpr = window.devicePixelRatio || 1;
    function place(r) {
      return r instanceof Array && r.length === 4 && r.every(function (n) { return typeof n === 'number' && isFinite(n) && n >= 0; })
        ? r.map(function (n) { return n / dpr; }) : null;
    }
    var places = note.places || {};
    var mark = place(places.mark), spin = place(places.spin);
    var on = 'html[data-cd-page-boot="loading"]';
    // The splash's background: Classic's, Rugged's or Ranger's (web/boot/ picks it from the device's design).
    var bg = typeof note.bg === 'string' && /^#[0-9a-fA-F]{6}$/.test(note.bg) ? note.bg : '#151816';
    var css = on + '{overflow:hidden!important;scrollbar-width:none!important;background:' + bg + '!important}' +
      on + '::-webkit-scrollbar{display:none!important}' +
      on + '::after{content:"";position:fixed;inset:0;z-index:2147483646;pointer-events:auto;background:' + bg +
      (mark ? ' ' + picture(note.mark) + ' no-repeat ' + mark[0] + 'px ' + mark[1] + 'px/' + mark[2] + 'px ' + mark[3] + 'px' : '') + '}';
    var spinner = picture(note.spinner);
    if (spin && spinner !== 'none') {
      // The spinner goes on turning where it was.
      var turned = typeof note.spin === 'number' ? ((Date.now() - note.spin) % 1000) / 1000 : 0;
      css += '@keyframes bothy-kiosk-turn{to{transform:rotate(360deg)}}' +
        on + '::before{content:"";position:fixed;z-index:2147483647;pointer-events:none;' +
        'left:' + spin[0] + 'px;top:' + spin[1] + 'px;width:' + spin[2] + 'px;height:' + spin[3] + 'px;' +
        'background:' + spinner + ' no-repeat center/100% 100%;' +
        'animation:bothy-kiosk-turn 1s linear infinite;animation-delay:-' + turned.toFixed(3) + 's}';
    }
    var style = document.createElement('style');
    style.setAttribute('data-bothy-kiosk-loading', '');
    style.textContent = css;
    (document.head || ROOT).appendChild(style);
  })();

  var TEMP_KEY = 'bothy.topbar.temp';                // last temperature shown, this tab only
  var UPS_KEY = 'bothy.ups.v3.lastStatus.3.3';       // the battery widget's own cache (widget.js)
  var UPS_STALE_SECONDS = 45;                        // same as widget.js
  var done = {};

  function language() {
    var saved = null;
    try { saved = localStorage.getItem('bothy.lang'); } catch (_) {}
    // None yet: the browser's own, kept for the other scripts and pages (as first-paint-bootstrap-v1.js does).
    var value = String(saved || navigator.language || 'en').toLowerCase().indexOf('de') === 0 ? 'de' : 'en';
    if (!saved) try { localStorage.setItem('bothy.lang', value); } catch (_) {}
    return value;
  }
  var lang = language();
  // The page language as well, as first-paint-bootstrap-v1.js does: Ask AI doesn't load that, and its
  // scripts (polish.js) would otherwise label the top bar in English first, then in German.
  ROOT.lang = lang;

  // Every page keeps room for a scrollbar at the right edge (scrollbar-gutter: stable), so
  // the top bar ends at the same place whether a page scrolls or not. Maps can't (its map
  // would end short of the edge), so it pads its top bar instead. How wide that room is
  // depends on the browser (0 with overlay scrollbars, 10-17 px otherwise): measure it here,
  // where stylesheets have loaded but nothing is drawn yet, for that padding to use.
  // (clientWidth ignores room kept for a scrollbar that isn't there, so a probe block measures it.)
  try {
    var probe = document.createElement('div');
    probe.style.cssText = 'display:block;position:static;height:0;margin:0;padding:0;border:0';
    ROOT.appendChild(probe);
    ROOT.style.setProperty('scrollbar-gutter', 'auto', 'important');
    var full = probe.getBoundingClientRect().width;
    ROOT.style.setProperty('scrollbar-gutter', 'stable', 'important');
    var gutter = Math.max(0, Math.round(full - probe.getBoundingClientRect().width));
    ROOT.style.removeProperty('scrollbar-gutter');
    ROOT.removeChild(probe);
    ROOT.style.setProperty('--cd-gutter', gutter + 'px');
  } catch (_) {}

  function sessionGet(key) { try { return sessionStorage.getItem(key); } catch (_) { return null; } }
  function sessionSet(key, value) { try { sessionStorage.setItem(key, value); } catch (_) {} }

  // EN/DE: the saved language is the active one (classic-runtime-v2.js labels()).
  function syncLanguage(header) {
    var buttons = header.querySelectorAll('.cf-lang [data-lang]');
    if (buttons.length < 2) return false;
    for (var i = 0; i < buttons.length; i += 1) {
      var on = buttons[i].getAttribute('data-lang') === lang;
      buttons[i].classList.toggle('active', on);
      buttons[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    return true;
  }

  // German: the labels the page carries for it (polish.js and labels() set the same text).
  function syncLabels(header) {
    if (lang !== 'de') return;
    var links = header.querySelectorAll('.cf-nav > a[data-label-de]');
    for (var i = 0; i < links.length; i += 1) {
      var link = links[i], label = link.getAttribute('data-label-de');
      if (link.__bothyLabelled || !label) continue;
      for (var n = link.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === 3 && n.textContent.trim()) { n.textContent = label; link.__bothyLabelled = true; break; }
      }
    }
    var apps = header.querySelector('[data-cd-apps-label]');
    if (apps && apps.textContent !== 'Mehr') apps.textContent = 'Mehr';
    var gear = header.querySelector('.cf-gear:not(.cf-search)'), search = header.querySelector('.cf-search');
    if (gear) { gear.title = 'Einstellungen'; gear.setAttribute('aria-label', 'Einstellungen'); }
    if (search) { search.title = 'Suche'; search.setAttribute('aria-label', 'Suche'); }
  }

  // Temperature: the last value this tab showed, until the next reading arrives.
  function syncTemperature(header) {
    var el = header.querySelector('[data-cf-temp]');
    if (!el || !el.firstChild) return false;
    var last = sessionGet(TEMP_KEY);
    if (last && el.textContent.trim().indexOf('--') === 0) el.textContent = last;
    return true;
  }

  // Battery: the widget's cached reading, drawn the way widget.js render() draws it.
  function syncBattery(header) {
    var button = header.querySelector('#cd-ups-v3-button');
    if (!button || !button.querySelector('.ups-v3-voltage')) return false;
    // A device without a battery: widget.js leaves the button out; do the same before the first frame.
    var none = null;
    try { none = localStorage.getItem('bothy.ups.none'); } catch (_) {}
    if (none === '1') {
      var slot = button.closest('[data-cd-ups-v3-slot]') || button;
      slot.style.setProperty('display', 'none', 'important');
      return true;
    }
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem(UPS_KEY) || 'null'); } catch (_) { raw = null; }
    if (!raw) return true;
    var percent = Number(raw.percent), voltage = raw.voltage === null ? null : Number(raw.voltage);
    var sampled = Number(raw.sampledAt) > 0 ? Number(raw.sampledAt) : Number(raw.savedAt);
    if (!isFinite(percent) || !isFinite(sampled)) return true;
    if ((Date.now() - sampled) / 1000 > UPS_STALE_SECONDS) return true;   // stale: stays "offline", as widget.js shows it
    percent = Math.max(0, Math.min(100, percent));
    button.setAttribute('data-state', percent < 15 ? 'critical' : percent < 35 ? 'low' : 'normal');
    button.setAttribute('data-external', raw.external === true ? '1' : '0');
    var fill = button.querySelector('.ups-v3-fill');
    if (fill) fill.setAttribute('width', String(Math.max(1, Math.round(17 * percent / 100))));
    var p = button.querySelector('.ups-v3-percent');
    if (p) p.textContent = Math.round(percent) + '%';
    var v = button.querySelector('.ups-v3-voltage');
    if (v && voltage !== null && isFinite(voltage)) v.textContent = voltage.toFixed(2) + 'V';
    return true;
  }

  // Notification bell: deck-tools.js only runs once the page has been read, so the bell used to be missing at
  // first on every page. The same button is put in here; deck-tools.js makes it work and leaves a note of how it
  // last looked (unread dot, and its place in the designs that measure it).
  var BELL_KEY = 'bothy.topbar.bell';
  var bellOn = window === window.top;
  try { if (localStorage.getItem('bothy.deck.bell') === 'false') bellOn = false; } catch (_) {}
  if (bellOn) ROOT.setAttribute('data-dk-bell', '');   // deck-controls.css makes room for it
  function syncBell(header) {
    if (!bellOn || document.getElementById('dkBell')) return true;
    var status = header.querySelector('.cf-status');
    if (!status || status.parentNode !== header) return false;
    var last = null;
    try { last = JSON.parse(localStorage.getItem(BELL_KEY) || 'null'); } catch (_) {}
    last = last && typeof last === 'object' ? last : {};
    var bell = document.createElement('button');
    bell.type = 'button';
    bell.id = 'dkBell';
    bell.className = 'cf-btn';
    bell.setAttribute('data-rf-no-icons', '');
    bell.setAttribute('data-unread', last.unread === true ? 'true' : 'false');
    bell.title = lang === 'de' ? 'Meldungen' : 'Notifications';
    bell.setAttribute('aria-label', bell.title);
    bell.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" class="dk-icon"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>';
    if (typeof last.right === 'number' && isFinite(last.right) && last.width === window.innerWidth &&
        last.design === ROOT.getAttribute('data-bothy-design')) bell.style.setProperty('--dk-bell-right', last.right + 'px');
    header.insertBefore(bell, status);
    return true;
  }

  // Apps: highlighted on the pages it lists (apps-active-v14.js).
  var APP_PAGES = { ops: 1, translate: 1, media: 1, gaming: 1, vault: 1, tools: 1, transfer: 1, terminal: 1 };
  var APP_PATH = /^\/(?:ops|translate|media|gaming|vault|tools|transfer|terminal)(?:\/|$)/;
  function syncApps(header) {
    var apps = header.querySelector('details.cf-apps');
    var body = document.body;
    if (!apps || !body) return false;
    var page = body.getAttribute('data-page') || '';
    if (APP_PAGES[page] || body.classList.contains('vault-page') || APP_PATH.test(location.pathname || '/')) {
      apps.classList.add('active');
      apps.setAttribute('data-app-active', '1');
      var summary = apps.querySelector('summary');
      if (summary) summary.setAttribute('aria-current', 'page');
    }
    return true;
  }

  // Tablet widths (900-1279 px) use a shorter top bar (polish.js tabletNavigation()).
  function syncTablet(header) {
    if (window.matchMedia) header.classList.toggle('case-tablet-nav', matchMedia('(min-width:900px) and (max-width:1279px)').matches);
  }

  function sync() {
    var header = document.getElementById('cf-header');
    if (!header) return;
    if (!done.tablet) { syncTablet(header); done.tablet = true; }
    if (!done.apps) done.apps = syncApps(header);
    if (!done.lang) done.lang = syncLanguage(header);
    syncLabels(header);
    if (!done.temp) done.temp = syncTemperature(header);
    if (!done.battery) done.battery = syncBattery(header);
    if (!done.bell) done.bell = syncBell(header);
  }

  var observer = new MutationObserver(sync);
  observer.observe(ROOT, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', function () {
    sync();
    observer.disconnect();
    // Remember each temperature reading for the next page in this tab.
    var temp = document.querySelector('#cf-header [data-cf-temp]');
    if (!temp) return;
    var save = function () { var t = temp.textContent.trim(); if (t && t.indexOf('--') !== 0) sessionSet(TEMP_KEY, t); };
    save();
    new MutationObserver(save).observe(temp, { childList: true, characterData: true, subtree: true });
  }, { once: true });
})();
