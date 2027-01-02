/* BOTHY_LOOK_V1 — the Cabin look: themes, accent colour and layout choices.

   Runs in <head> before anything is drawn. It reads the saved look (this browser), works out
   the accent colour's shades for the chosen theme so text in that colour always stays readable
   (4.5:1 against the page), and sets them on <html> for cabin.css:

     data-bothy-design   classic | rugged | ranger | signal | hearth   (rugged.css, ranger.css, signal.css and hearth.css
                         draw theirs on top of cabin.css; design-styles-v1.js loads the one in use)
     data-bothy-theme    the design's theme: stone | peat | night | snow, field | signal | whiteout | redlight,
                         forest | daylight | starlight, amber | green | red, or lamplight | birch | ember
     data-cab-theme      stone | peat | night | snow   (another design's theme sets the Classic theme closest to it,
                                                       so cabin.css still gives every page a matching base)
     data-cab-dark       peat | black          (how dark Peat is)
     data-cab-bg         plain | grid | lines
     data-cab-corners    rounded | small | square
     data-cab-density    comfortable | compact
     data-cab-contrast   standard | strong
     data-cab-text       90 … 130              (text size in percent)
     data-bothy-nav      side                  (the top bar is a sidebar, side-nav-v1.css; absent = at the top, and
                                                in Rugged and Hearth, which have a sidebar of their own)
     data-cd-motion      reduced | off         (absent = full; the motion code reads it)
     --cab-accent, --cab-accent-rgb, --cab-on-accent, --cab-accent-text, --cab-accent-soft

   window.BothyLook is the API the Settings › Appearance panel uses. The look before Cabin
   (bothy.appearance.v1) is carried over once.

   A browser that hasn't saved a look of its own starts with the device's design and theme:
   /bothy/look.js (bothy look, the installer's Design step) sets window.BOTHY_DEVICE_LOOK before this
   runs. A look saved before designs existed has no design, so it follows the device's design too. */
(function () {
  'use strict';
  if (window.BothyLook) return;

  var ROOT = document.documentElement;
  var KEY = 'bothy.look.v1', COOKIE = 'bothy_look_v1';
  var OLD_KEY = 'bothy.appearance.v1', OLD_COOKIE = 'bothy_appearance_v1';

  // Per theme: the surface (and, where it is darker, the page) the accent is checked against and the ink it is darkened towards (cabin.css,
  // rugged.css and ranger.css hold the full palettes), the Classic theme cabin.css draws underneath, whether a
  // dark theme lightens the accent (Peat does; the other designs keep it at full strength), whether everything
  // stays red (night vision) and the accent a design switch starts with. Signal's themes are one colour each
  // (glow): it is the accent too, whatever accent is saved.
  var THEMES = {
    stone:    { surface: '#FBFBF9', page: '#EEEDE9', ink: '#1E2220', dark: false, base: 'stone', accent: 'blue' },
    peat:     { surface: '#1F2321', ink: '#E8E7E2', dark: true, lift: true, base: 'peat', accent: 'blue' },
    night:    { surface: '#130707', ink: '#FF7A6B', dark: true, red: true, base: 'night', accent: 'blue' },
    snow:     { surface: '#FFFFFF', ink: '#000000', dark: false, base: 'snow', accent: 'blue' },
    field:    { surface: '#151912', ink: '#E6E8DC', dark: true, base: 'peat', baseDark: 'peat', accent: 'hazard' },
    signal:   { surface: '#0E1118', ink: '#DDE6F2', dark: true, base: 'peat', baseDark: 'black', accent: 'cyan' },
    whiteout: { surface: '#F4F3EE', page: '#ECEBE4', ink: '#141510', dark: false, base: 'snow', accent: 'ember' },
    redlight: { surface: '#130707', ink: '#FF7A6B', dark: true, red: true, base: 'night', accent: 'hazard' },
    forest:    { surface: '#1A2A21', ink: '#ECE7D6', dark: true, base: 'peat', baseDark: 'peat', accent: 'blaze' },
    daylight:  { surface: '#FAF7EE', page: '#EEE8D6', ink: '#1C2A22', dark: false, base: 'stone', accent: 'blaze' },
    starlight: { surface: '#130707', ink: '#FF7A6B', dark: true, red: true, base: 'night', accent: 'blaze' },
    amber:     { surface: '#0B0904', ink: '#FFB000', dark: true, base: 'peat', baseDark: 'black', accent: 'glow', glow: '#FFB000' },
    green:     { surface: '#050B06', ink: '#5BFF7A', dark: true, base: 'peat', baseDark: 'black', accent: 'glow', glow: '#5BFF7A' },
    red:       { surface: '#0D0403', ink: '#FF5A47', dark: true, red: true, base: 'night', accent: 'glow', glow: '#FF5A47' },
    lamplight: { surface: '#2A1F18', ink: '#F3E6D3', dark: true, base: 'peat', baseDark: 'peat', accent: 'lamp' },
    birch:     { surface: '#FBF7EF', page: '#F4EDE1', ink: '#2E2119', dark: false, base: 'stone', accent: 'lamp' },
    ember:     { surface: '#160807', ink: '#FF7A6B', dark: true, red: true, base: 'night', accent: 'lamp' }
  };
  // Each design: its themes (in the order Settings shows them), the theme it starts with, its accents and whether
  // its apps are in a sidebar already (then the menu's place can't be chosen).
  // Keep in step with DESIGNS in services/common/bothy_look.py.
  var DESIGNS = {
    classic: { themes: ['stone', 'peat', 'night', 'snow'], theme: 'peat',
               accents: ['blue', 'teal', 'moss', 'amber', 'rust', 'plum', 'slate'] },
    rugged:  { themes: ['field', 'signal', 'whiteout', 'redlight'], theme: 'field',
               accents: ['hazard', 'cyan', 'lime', 'magenta', 'bone', 'ember'], sidebar: true },
    ranger:  { themes: ['forest', 'daylight', 'starlight'], theme: 'forest',
               accents: ['blaze', 'sun', 'lake', 'fern', 'birch', 'berry'] },
    signal:  { themes: ['amber', 'green', 'red'], theme: 'amber', accents: ['glow'] },
    hearth:  { themes: ['lamplight', 'birch', 'ember'], theme: 'lamplight',
               accents: ['lamp', 'madder', 'ochre', 'sage', 'heather', 'loch'], sidebar: true }
  };
  var ACCENTS = {
    blue: '#2F62C9', teal: '#127A74', moss: '#2F5D43', amber: '#B7791F',
    rust: '#B4462A', plum: '#7A3E8E', slate: '#475467',
    hazard: '#F5A524', cyan: '#36E3F5', lime: '#8BD450', magenta: '#FF6FBF', bone: '#E6E8DC', ember: '#C2410C',
    blaze: '#FF7A2F', sun: '#F2D16B', lake: '#7FB6E0', fern: '#9BD17A', birch: '#ECE7D6', berry: '#E8504A',
    glow: '#FFB000',
    lamp: '#F2A65A', madder: '#C25039', ochre: '#D9A441', sage: '#9DBB8A', heather: '#B79AD1', loch: '#7FA9C9'
  };
  var NIGHT_ACCENT = '#FF7A6B';  // night and red light keep everything red, whatever the accent
  var DEFAULTS = {
    design: 'classic', theme: 'peat', accent: 'blue', custom: '', text: '100', density: 'comfortable',
    corners: 'rounded', background: 'plain', dark: 'peat', motion: 'full', contrast: 'standard', nav: 'top'
  };
  var VALID = {
    design: Object.keys(DESIGNS), theme: Object.keys(THEMES), accent: Object.keys(ACCENTS).concat('custom'),
    text: ['90', '95', '100', '105', '110', '115', '120', '125', '130'], density: ['comfortable', 'compact'],
    corners: ['rounded', 'small', 'square'], background: ['plain', 'grid', 'lines'], dark: ['peat', 'black'],
    motion: ['full', 'reduced', 'off'], contrast: ['standard', 'strong'], nav: ['top', 'side']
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
    var theme = THEMES[look.theme] || THEMES.peat;
    var base = theme.glow ? theme.glow : theme.red ? NIGHT_ACCENT : (look.accent === 'custom' && isHex(look.custom) ? look.custom : ACCENTS[look.accent] || ACCENTS[theme.accent]);
    var fill = theme.lift ? mix(base, '#FFFFFF', 0.35) : base;
    var on = ratio(fill, '#FFFFFF') >= ratio(fill, '#111111') ? '#FFFFFF' : '#111111';
    var soft = mix(theme.surface, fill, theme.dark ? 0.18 : 0.12);
    // Text stands on cards, on the page itself and on chosen rows: it has to read on all three.
    var grounds = [theme.surface, theme.page || theme.surface, soft];
    function reads(c) { return Math.min.apply(null, grounds.map(function (g) { return ratio(c, g); })); }
    var text = fill, adjusted = false;
    for (var i = 0; i < 14 && reads(text) < 4.5; i += 1) { text = mix(text, theme.ink, 0.15); adjusted = true; }
    return {
      base: base, fill: fill, on: on, text: text, adjusted: adjusted,
      soft: soft,
      buttonRatio: ratio(fill, on), textRatio: ratio(text, theme.surface)
    };
  }

  // ---- storage -----------------------------------------------------------------------------
  function normalize(input) {
    var data = input && typeof input === 'object' ? input : {};
    var start = device();
    var out = {};
    Object.keys(DEFAULTS).forEach(function (key) {
      var value = data[key] == null ? '' : String(data[key]);
      out[key] = VALID[key] && VALID[key].indexOf(value) !== -1 ? value : DEFAULTS[key];
    });
    // No design (a new browser, or a look saved before designs existed): the device's. The theme and accent
    // must belong to the design; otherwise the device's theme (or the design's first) and the theme's accent.
    if (VALID.design.indexOf(String(data.design)) === -1) out.design = start.design;
    var design = DESIGNS[out.design];
    if (design.themes.indexOf(String(data.theme)) === -1) out.theme = out.design === start.design ? start.theme : design.theme;
    if (out.accent !== 'custom' && design.accents.indexOf(out.accent) === -1) out.accent = THEMES[out.theme].accent;
    out.custom = isHex(data.custom) ? String(data.custom).toUpperCase() : '';
    if (out.accent === 'custom' && !out.custom) out.accent = THEMES[out.theme].accent;
    return out;
  }

  /** The device's design and theme from /bothy/look.js, or Classic when there is none or it's unknown. */
  function device() {
    var given = window.BOTHY_DEVICE_LOOK;
    var design = given && DESIGNS.hasOwnProperty(given.design) ? given.design : 'classic';
    var theme = given && DESIGNS[design].themes.indexOf(given.theme) !== -1 ? given.theme : DESIGNS[design].theme;
    return { design: design, theme: theme };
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

    var theme = THEMES[clean.theme];
    ROOT.setAttribute('data-bothy-design', clean.design);
    ROOT.setAttribute('data-bothy-theme', clean.theme);
    ROOT.setAttribute('data-cab-theme', theme.base);
    ROOT.setAttribute('data-cab-dark', theme.baseDark || clean.dark);
    ROOT.setAttribute('data-cab-bg', clean.background);
    ROOT.setAttribute('data-cab-corners', clean.corners);
    ROOT.setAttribute('data-cab-density', clean.density);
    ROOT.setAttribute('data-cab-contrast', clean.contrast);
    ROOT.setAttribute('data-cab-text', clean.text);
    if (clean.nav === 'side' && !DESIGNS[clean.design].sidebar) ROOT.setAttribute('data-bothy-nav', 'side'); else ROOT.removeAttribute('data-bothy-nav');
    if (clean.motion === 'full') ROOT.removeAttribute('data-cd-motion'); else ROOT.setAttribute('data-cd-motion', clean.motion);

    ROOT.style.setProperty('--cab-accent', accent.fill);
    ROOT.style.setProperty('--cab-accent-rgb', rgb(accent.fill).join(','));
    ROOT.style.setProperty('--cab-on-accent', accent.on);
    ROOT.style.setProperty('--cab-accent-text', accent.text);
    ROOT.style.setProperty('--cab-accent-soft', accent.soft);

    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', {
      stone: '#F6F5F2', peat: clean.dark === 'black' ? '#000000' : '#1A1D1B', night: '#000000', snow: '#FFFFFF',
      field: '#0D0F0B', signal: '#07080C', whiteout: '#F4F3EE', redlight: '#000000',
      forest: '#142019', daylight: '#EEE8D6', starlight: '#000000', amber: '#000000', green: '#000000', red: '#000000',
      lamplight: '#1F1712', birch: '#F4EDE1', ember: '#000000'
    }[clean.theme]);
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
    // A design's accents ({id: hex}) and themes, in the order Settings shows them; without a design, the
    // current look's.
    accents: function (design) {
      var out = {};
      (DESIGNS[design] || DESIGNS[current.design]).accents.forEach(function (id) { out[id] = ACCENTS[id]; });
      return out;
    },
    themes: function (design) { return (DESIGNS[design] || DESIGNS[current.design]).themes.slice(); },
    designs: function () { return Object.keys(DESIGNS); },
    hasSidebar: function (design) { return DESIGNS[design].sidebar === true; },   // of its own
    device: device                           // the look a browser starts with (/bothy/look.js)
  };
})();
