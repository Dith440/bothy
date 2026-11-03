/* CYBERDECK_GLOBAL_FIRST_PAINT_BOOTSTRAP_V1
   Applies saved language and appearance before render-blocking stylesheets paint. */
(function () {
  'use strict';
  if (window.__CYBERDECK_GLOBAL_FIRST_PAINT_BOOTSTRAP_V1__) return;
  window.__CYBERDECK_GLOBAL_FIRST_PAINT_BOOTSTRAP_V1__ = true;

  var ROOT = document.documentElement;
  var STORAGE_KEY = 'cyberdeck.appearance.v1';
  var COOKIE_KEY = 'cyberdeck_appearance_v1';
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

  try {
    var savedLanguage = localStorage.getItem('cyberdeck.lang');
    if (savedLanguage) ROOT.lang = String(savedLanguage).toLowerCase().indexOf('de') === 0 ? 'de' : 'en';
  } catch (_) {}

  var raw = null;
  try { raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch (_) { raw = null; }
  if (!raw) raw = readCookie();
  var settings = normalize(raw);

  if (!sameAsDefaults(settings)) {
    ROOT.dataset.cdCustomized = '1';
    ATTRS.forEach(function (key) { ROOT.setAttribute('data-cd-' + key, settings[key]); });
    if (settings.customAccent) {
      var rgb = hexToRgb(settings.customAccent);
      ROOT.style.setProperty('--cd-custom-accent', settings.customAccent);
      ROOT.style.setProperty('--cd-custom-accent-rgb', rgb.join(','));
      ROOT.style.setProperty('--cd-custom-accent-text', readableOn(settings.customAccent));
    }
  }

  var accent = settings.customAccent || THEMES[settings.theme] || THEMES.mint;
  var themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) themeMeta.setAttribute('content', settings.depth === 'black' ? '#020405' : accent);

  ROOT.dataset.cdFirstPaint = 'loading';
  var style = document.createElement('style');
  style.id = 'cdFirstPaintGuardV1';
  style.textContent = 'html[data-cd-first-paint="loading"] *,html[data-cd-first-paint="loading"] *::before,html[data-cd-first-paint="loading"] *::after{transition:none!important;animation:none!important}html[data-cd-first-paint="loading"] body.cyberdeck-final> *:not(.cf-header):not(#cf-header):not(#mesh-header){visibility:hidden!important}';
  (document.head || ROOT).appendChild(style);

  function release() {
    if (ROOT.dataset.cdFirstPaint !== 'loading') return;
    ROOT.dataset.cdFirstPaint = 'ready';
    if (style.parentNode) style.parentNode.removeChild(style);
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
