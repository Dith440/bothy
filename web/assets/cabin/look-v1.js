/* BOTHY_LOOK_V1 — the Cabin look: themes, accent colour and layout choices.

   Runs in <head> before anything is drawn. It reads the saved look (this browser), works out
   the accent colour's shades for the chosen theme so text in that colour always stays readable
   (4.5:1 against the page), and sets them on <html> for cabin.css:

     data-cab-theme      stone | peat | night | snow
     data-cab-dark       peat | black          (how dark Peat is)
     data-cab-bg         plain | grid | lines
     data-cab-corners    rounded | small | square
     data-cab-density    comfortable | compact
     data-cab-contrast   standard | strong
     data-cab-text       90 … 130              (text size in percent)
     data-cd-motion      reduced | off         (absent = full; the motion code reads it)
     --cab-accent, --cab-accent-rgb, --cab-on-accent, --cab-accent-text, --cab-accent-soft

   window.BothyLook is the API the Settings › Appearance panel uses. The look before Cabin
   (bothy.appearance.v1) is carried over once. */
(function () {
  'use strict';
  if (window.BothyLook) return;

  var ROOT = document.documentElement;
  var KEY = 'bothy.look.v1', COOKIE = 'bothy_look_v1';
  var OLD_KEY = 'bothy.appearance.v1', OLD_COOKIE = 'bothy_appearance_v1';

  // Surfaces the accent is checked against, per theme (cabin.css holds the full palettes).
  var THEMES = {
    stone: { surface: '#FBFBF9', ink: '#1E2220', dark: false },
    peat:  { surface: '#1F2321', ink: '#E8E7E2', dark: true },
    night: { surface: '#130707', ink: '#FF7A6B', dark: true },
    snow:  { surface: '#FFFFFF', ink: '#000000', dark: false }
  };
  var ACCENTS = {
    blue: '#2F62C9', teal: '#127A74', moss: '#2F5D43', amber: '#B7791F',
    rust: '#B4462A', plum: '#7A3E8E', slate: '#475467'
  };
  var NIGHT_ACCENT = '#FF7A6B';  // night keeps everything red, whatever the accent
  var DEFAULTS = {
    theme: 'peat', accent: 'blue', custom: '', text: '100', density: 'comfortable',
    corners: 'rounded', background: 'plain', dark: 'peat', motion: 'full', contrast: 'standard'
  };
  var VALID = {
    theme: ['stone', 'peat', 'night', 'snow'], accent: ['blue', 'teal', 'moss', 'amber', 'rust', 'plum', 'slate', 'custom'],
    text: ['90', '95', '100', '105', '110', '115', '120', '125', '130'], density: ['comfortable', 'compact'],
    corners: ['rounded', 'small', 'square'], background: ['plain', 'grid', 'lines'], dark: ['peat', 'black'],
    motion: ['full', 'reduced', 'off'], contrast: ['standard', 'strong']
  };
  // ---- colour maths ------------------------------------------------------------------------
  function isHex(value) { return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value); }
  function rgb(hex) { var n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function hex(c) { return '#' + c.map(function (v) { return ('0' + Math.round(v).toString(16)).slice(-2); }).join('').toUpperCase(); }
  function mix(a, b, f) { var p = rgb(a), q = rgb(b); return hex(p.map(function (v, i) { return v + (q[i] - v) * f; })); }
  function luminance(h) {
    var w = [0.2126, 0.7152, 0.0722];
    return rgb(h).reduce(function (sum, v, i) { var c = v / 255; return sum + w[i] * (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)); }, 0);
  }
  function ratio(a, b) { var x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }

  /** The accent's shades for one look: fill (buttons), on (text on it), text (links, icons), soft (tints). */
  function accentFor(look) {
    var theme = THEMES[look.theme];
    var base = look.theme === 'night' ? NIGHT_ACCENT : (look.accent === 'custom' && isHex(look.custom) ? look.custom : ACCENTS[look.accent] || ACCENTS.blue);
    var fill = theme.dark && look.theme !== 'night' ? mix(base, '#FFFFFF', 0.35) : base;
    var on = ratio(fill, '#FFFFFF') >= ratio(fill, '#111111') ? '#FFFFFF' : '#111111';
    var text = fill, adjusted = false;
    for (var i = 0; i < 14 && ratio(text, theme.surface) < 4.5; i += 1) { text = mix(text, theme.ink, 0.15); adjusted = true; }
    return {
      base: base, fill: fill, on: on, text: text, adjusted: adjusted,
      soft: mix(theme.surface, fill, theme.dark ? 0.18 : 0.12),
      buttonRatio: ratio(fill, on), textRatio: ratio(text, theme.surface)
    };
  }

  // ---- storage -----------------------------------------------------------------------------
  function normalize(input) {
    var data = input && typeof input === 'object' ? input : {};
    var out = {};
    Object.keys(DEFAULTS).forEach(function (key) {
      var value = data[key] == null ? '' : String(data[key]);
      out[key] = VALID[key] && VALID[key].indexOf(value) !== -1 ? value : DEFAULTS[key];
    });
    out.custom = isHex(data.custom) ? String(data.custom).toUpperCase() : '';
    if (out.accent === 'custom' && !out.custom) out.accent = DEFAULTS.accent;
    return out;
  }

  /** The look from before Cabin, in Cabin's terms. Old themes were all dark, so they map to Peat. */
  function migrate(old) {
    if (!old || typeof old !== 'object') return null;
    var accent = { amber: 'amber', arctic: 'blue', violet: 'plum', mono: 'slate', mint: 'blue' }[old.theme] || 'blue';
    var text = String(old.text || '100');
    return normalize({
      theme: old.theme === 'red' ? 'night' : 'peat',
      dark: old.depth === 'black' ? 'black' : 'peat',
      accent: isHex(old.customAccent) ? 'custom' : accent,
      custom: isHex(old.customAccent) ? old.customAccent : '',
      text: text, density: old.density,
      corners: { rounded: 'rounded', compact: 'small', tactical: 'square' }[old.corners] || 'rounded',
      background: { grid: 'grid', scanlines: 'lines' }[old.background] || 'plain',
      motion: old.motion, contrast: old.contrast === 'high' ? 'strong' : 'standard'
    });
  }

  function readCookie(name) {
    try {
      var prefix = name + '=';
      var part = document.cookie.split(';').map(function (x) { return x.trim(); }).filter(function (x) { return x.indexOf(prefix) === 0; })[0];
      return part ? JSON.parse(decodeURIComponent(part.slice(prefix.length))) : null;
    } catch (_) { return null; }
  }
  function readJSON(key) { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (_) { return null; } }

  function load() {
    var saved = readJSON(KEY) || readCookie(COOKIE);
    if (saved) return normalize(saved);
    var old = readJSON(OLD_KEY) || readCookie(OLD_COOKIE);
    return old ? migrate(old) : normalize(null);
  }

  function save(look) {
    var clean = normalize(look);
    try {
      // An explicit choice of Standard must take precedence over a legacy look.
      localStorage.setItem(KEY, JSON.stringify(clean));
    } catch (_) {}
    try {
      document.cookie = COOKIE + '=' + encodeURIComponent(JSON.stringify(clean)) + '; max-age=31536000' + '; path=/; SameSite=Lax';
    } catch (_) {}
    current = clean;
    apply(clean);
    return clean;
  }

  // ---- applying ----------------------------------------------------------------------------
  var OLD_ATTRS = ['customized', 'theme', 'background', 'depth', 'density', 'text', 'corners', 'shadows', 'header', 'contrast'];

  function apply(look) {
    var clean = normalize(look);
    var accent = accentFor(clean);
    // The look before Cabin drew its own colours from these; Cabin replaces them.
    OLD_ATTRS.forEach(function (name) { ROOT.removeAttribute('data-cd-' + name); });
    ['--cd-custom-accent', '--cd-custom-accent-rgb', '--cd-custom-accent-text'].forEach(function (p) { ROOT.style.removeProperty(p); });

    ROOT.setAttribute('data-cab-theme', clean.theme);
    ROOT.setAttribute('data-cab-dark', clean.dark);
    ROOT.setAttribute('data-cab-bg', clean.background);
    ROOT.setAttribute('data-cab-corners', clean.corners);
    ROOT.setAttribute('data-cab-density', clean.density);
    ROOT.setAttribute('data-cab-contrast', clean.contrast);
    ROOT.setAttribute('data-cab-text', clean.text);
    if (clean.motion === 'full') ROOT.removeAttribute('data-cd-motion'); else ROOT.setAttribute('data-cd-motion', clean.motion);

    ROOT.style.setProperty('--cab-accent', accent.fill);
    ROOT.style.setProperty('--cab-accent-rgb', rgb(accent.fill).join(','));
    ROOT.style.setProperty('--cab-on-accent', accent.on);
    ROOT.style.setProperty('--cab-accent-text', accent.text);
    ROOT.style.setProperty('--cab-accent-soft', accent.soft);

    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', { stone: '#F6F5F2', peat: clean.dark === 'black' ? '#000000' : '#1A1D1B', night: '#000000', snow: '#FFFFFF' }[clean.theme]);
    try { window.dispatchEvent(new CustomEvent('bothyLookChanged', { detail: { look: clean, accent: accent } })); } catch (_) {}
    return clean;
  }

  var current = load();
  apply(current);

  window.BothyLook = {
    defaults: function () { return normalize(null); },
    current: function () { return normalize(current); },
    load: load, save: save, normalize: normalize,
    preview: apply,                          // show without saving
    revert: function () { return apply(current); },
    accentFor: accentFor, ratio: ratio,
    accents: function () { return JSON.parse(JSON.stringify(ACCENTS)); },
    themes: function () { return Object.keys(THEMES); }
  };
})();
