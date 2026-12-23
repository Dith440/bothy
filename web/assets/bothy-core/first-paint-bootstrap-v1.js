/* BOTHY_GLOBAL_FIRST_PAINT_BOOTSTRAP_V1
   Applies saved language and appearance before render-blocking stylesheets paint. */
(function () {
  'use strict';
  if (window.__BOTHY_GLOBAL_FIRST_PAINT_BOOTSTRAP_V1__) return;
  window.__BOTHY_GLOBAL_FIRST_PAINT_BOOTSTRAP_V1__ = true;

  var ROOT = document.documentElement;
  var STORAGE_KEY = 'bothy.appearance.v1';
  var COOKIE_KEY = 'bothy_appearance_v1';
  var DEFAULTS = {
    theme: 'mint', background: 'aurora', depth: 'standard', density: 'comfortable',
    text: '100', corners: 'rounded', motion: 'full', shadows: 'soft',
    header: 'glass', contrast: 'standard', customAccent: ''
  };
  var VALID = {
    theme: ['mint', 'amber', 'arctic', 'red', 'violet', 'mono'],
    background: ['aurora', 'clean', 'grid', 'scanlines'],
    depth: ['standard', 'black'], density: ['comfortable', 'compact'],
    text: ['90', '100', '110', '120'], corners: ['rounded', 'compact', 'tactical'],
    motion: ['full', 'reduced', 'off'], shadows: ['soft', 'off'],
    header: ['glass', 'solid'], contrast: ['standard', 'high']
  };
  var THEMES = {
    mint: '#68e5c5', amber: '#f4b85a', arctic: '#66d5ff',
    red: '#ff765f', violet: '#c28cff', mono: '#d0d7d5'
  };
  var ATTRS = ['theme', 'background', 'depth', 'density', 'text', 'corners', 'motion', 'shadows', 'header', 'contrast'];

  function readCookie() {
    try {
      var prefix = COOKIE_KEY + '=';
      var parts = document.cookie.split(';');
      for (var i = 0; i < parts.length; i += 1) {
        var part = parts[i].trim();
        if (part.indexOf(prefix) === 0) return JSON.parse(decodeURIComponent(part.slice(prefix.length)));
      }
    } catch (_) {}
    return null;
  }

  function normalize(input) {
    var data = input && typeof input === 'object' ? input : {};
    var out = {};
    Object.keys(DEFAULTS).forEach(function (key) { out[key] = DEFAULTS[key]; });
    Object.keys(VALID).forEach(function (key) {
      var value = String(data[key]);
      if (VALID[key].indexOf(value) !== -1) out[key] = value;
    });
    out.customAccent = typeof data.customAccent === 'string' && /^#[0-9a-f]{6}$/i.test(data.customAccent.trim())
      ? data.customAccent.trim().toLowerCase() : '';
    return out;
  }

  function sameAsDefaults(settings) {
    return Object.keys(DEFAULTS).every(function (key) {
      return String(settings[key] || '') === String(DEFAULTS[key] || '');
    });
  }

  function hexToRgb(hex) {
    if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return null;
    return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  }

  function readableOn(hex) {
    var rgb = hexToRgb(hex) || [104, 229, 197];
    var linear = rgb.map(function (value) {
      var channel = value / 255;
      return channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
    });
    var luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    return luminance > 0.52 ? '#04110f' : '#ffffff';
  }

  // A browser that has no language yet starts in its own: German if that is what it asks for, English otherwise.
  // Stored at once, because the other scripts read it from there and would each decide for themselves
  // (topbar-first-frame-v1.js does the same for the pages that don't load this file).
  var language = '';
  try { language = localStorage.getItem('bothy.lang') || ''; } catch (_) {}
  var known = !!language;
  language = String(language || navigator.language || 'en').toLowerCase().indexOf('de') === 0 ? 'de' : 'en';
  if (!known) try { localStorage.setItem('bothy.lang', language); } catch (_) { /* private window: this page only */ }
  ROOT.lang = language;

  // The look itself (theme, accent, sizes) is applied by /assets/cabin/look-v1.js, loaded next.

  ROOT.dataset.cdFirstPaint = 'loading';
  var csp = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
  // A page whose own policy forbids inline styles (Vault) gets the rules as a constructed sheet instead.
  var strict = !!(csp && /style-src(?![^;]*unsafe-inline)/.test(csp.content) && document.adoptedStyleSheets);
  function addCss(text, attr, value) {
    if (strict) { var sheet = new CSSStyleSheet(); sheet.replaceSync(text); document.adoptedStyleSheets = document.adoptedStyleSheets.concat(sheet); return sheet; }
    var el = document.createElement('style'); if (attr) el.setAttribute(attr, value); el.textContent = text;
    (document.head || document.documentElement).appendChild(el); return el;
  }
  var style = addCss('html[data-cd-first-paint="loading"] *,html[data-cd-first-paint="loading"] *::before,html[data-cd-first-paint="loading"] *::after{transition:none!important;animation:none!important}html[data-cd-first-paint="loading"] body.bothy-final> *:not(.cf-header):not(#cf-header):not(#mesh-header){visibility:hidden!important}', 'id', 'cdFirstPaintGuardV1');

  function release() {
    if (ROOT.dataset.cdFirstPaint !== 'loading') return;
    ROOT.dataset.cdFirstPaint = 'ready';
    if (strict) document.adoptedStyleSheets = document.adoptedStyleSheets.filter(function (s) { return s !== style; });
    else if (style.parentNode) style.parentNode.removeChild(style);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      if (window.requestAnimationFrame) requestAnimationFrame(release); else setTimeout(release, 0);
    }, { once: true });
  } else {
    release();
  }
  setTimeout(release, 3000);
})();
