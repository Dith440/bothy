/* BOTHY_CABIN_APPEARANCE_V1 — Settings › Appearance.

   Every choice is shown at once on the whole page (BothyLook.preview); Apply saves it in this
   browser (BothyLook.save). Undo goes back to the saved look; "Back to the standard look" picks
   the defaults (Apply then saves them). Export and Import move a look between devices as a
   small JSON file. Replaces the panel of customization-v2.js. */
(function () {
  'use strict';
  if (!window.BothyLook || window.__BOTHY_CABIN_APPEARANCE__) return;
  window.__BOTHY_CABIN_APPEARANCE__ = true;

  var Look = window.BothyLook;
  var de = function () { return String(document.documentElement.lang || '').toLowerCase().indexOf('de') === 0; };
  var T = {
    en: {
      intro: 'Changes show at once. Apply keeps them on this device; other devices keep their own look.',
      undo: 'Undo changes', apply: 'Apply', saved: 'Saved on this device', unsaved: 'Not applied yet',
      theme: 'Theme', accent: 'Accent colour', accentHint: 'Buttons, the active page, links and icons',
      own: 'Own colour', hex: 'Hex', button: 'Button', linkText: 'Link text', layout: 'Layout', textSize: 'Text size',
      spacing: 'Spacing', corners: 'Corners', surfaces: 'Surfaces and motion', background: 'Background', darkTheme: 'Dark theme',
      motion: 'Motion', contrast: 'Contrast', stronger: 'Stronger text and edges', standard: 'Back to the standard look',
      export: 'Export look', import: 'Import look', preview: 'Preview', previewNote: 'The top bar and every page keep their layout; only colour, size, spacing and corners change.',
      night: 'This theme keeps everything red to protect your night vision. Your colour comes back with the other themes.',
      white: 'White text', darkText: 'Dark text', easy: 'easy to read', large: 'large text only', darkened: 'shade adjusted for text',
      imported: 'Look imported. Apply keeps it.', badFile: 'This file is not a Bothy look.',
      themes: { stone: ['Stone', 'Light, warm'], peat: ['Peat', 'Dark, warm'], night: ['Night', 'Red, for the dark'], snow: ['Snow', 'Sunlight, most contrast'],
                field: ['Field kit', 'Dark, olive'], signal: ['Night signal', 'Dark, cool'], whiteout: ['Whiteout', 'Sunlight, most contrast'],
                redlight: ['Red light', 'Red, for the dark'] },
      accents: { blue: 'Blue', teal: 'Teal', moss: 'Moss', amber: 'Amber', rust: 'Rust', plum: 'Plum', slate: 'Slate',
                 hazard: 'Hazard', cyan: 'Cyan', lime: 'Lime', magenta: 'Magenta', bone: 'Bone', ember: 'Ember' },
      options: { comfortable: 'Comfortable', compact: 'Compact', rounded: 'Rounded', small: 'Small', square: 'Square',
                 plain: 'Plain', grid: 'Grid', lines: 'Lines', peat: 'Peat', black: 'Black (saves power)', full: 'Full', reduced: 'Reduced', off: 'Off' },
      sample: { home: 'Home', medical: 'Medical', medicalDesc: 'First aid and protocols', ready: 'Ready', maps: 'Maps', mapsDesc: 'Offline maps',
                noMaps: 'No map data yet', mesh: 'Mesh', meshDesc: 'Messages over LoRa', notes: 'Notes', notesDesc: 'Notes and checklists',
                download: 'Download books', cancel: 'Cancel', open: 'Open guide' }
    },
    de: {
      intro: 'Änderungen sind sofort zu sehen. Übernehmen speichert sie auf diesem Gerät; andere Geräte behalten ihr Aussehen.',
      undo: 'Änderungen verwerfen', apply: 'Übernehmen', saved: 'Auf diesem Gerät gespeichert', unsaved: 'Noch nicht übernommen',
      theme: 'Farbschema', accent: 'Akzentfarbe', accentHint: 'Schaltflächen, aktive Seite, Links und Symbole',
      own: 'Eigene Farbe', hex: 'Hex', button: 'Schaltfläche', linkText: 'Linktext', layout: 'Darstellung', textSize: 'Textgröße',
      spacing: 'Abstände', corners: 'Ecken', surfaces: 'Flächen und Bewegung', background: 'Hintergrund', darkTheme: 'Dunkles Schema',
      motion: 'Bewegung', contrast: 'Kontrast', stronger: 'Kräftigere Schrift und Linien', standard: 'Zurück zum Standard',
      export: 'Aussehen exportieren', import: 'Aussehen importieren', preview: 'Vorschau', previewNote: 'Die Kopfleiste und alle Seiten behalten ihren Aufbau; nur Farbe, Größe, Abstände und Ecken ändern sich.',
      night: 'Dieses Schema bleibt ganz rot, damit deine Augen an die Dunkelheit gewöhnt bleiben. Deine Farbe gilt wieder in den anderen Schemata.',
      white: 'Weiße Schrift', darkText: 'Dunkle Schrift', easy: 'gut lesbar', large: 'nur große Schrift', darkened: 'für Text angepasst',
      imported: 'Aussehen importiert. Übernehmen speichert es.', badFile: 'Diese Datei ist kein Bothy-Aussehen.',
      themes: { stone: ['Stein', 'Hell, warm'], peat: ['Torf', 'Dunkel, warm'], night: ['Nacht', 'Rot, für die Dunkelheit'], snow: ['Schnee', 'Sonnenlicht, höchster Kontrast'],
                field: ['Feldausrüstung', 'Dunkel, oliv'], signal: ['Nachtsignal', 'Dunkel, kühl'], whiteout: ['Whiteout', 'Sonnenlicht, höchster Kontrast'],
                redlight: ['Rotlicht', 'Rot, für die Dunkelheit'] },
      accents: { blue: 'Blau', teal: 'Petrol', moss: 'Moos', amber: 'Bernstein', rust: 'Rost', plum: 'Pflaume', slate: 'Schiefer',
                 hazard: 'Warngelb', cyan: 'Cyan', lime: 'Limette', magenta: 'Magenta', bone: 'Elfenbein', ember: 'Glut' },
      options: { comfortable: 'Großzügig', compact: 'Kompakt', rounded: 'Rund', small: 'Leicht', square: 'Eckig',
                 plain: 'Schlicht', grid: 'Raster', lines: 'Linien', peat: 'Torf', black: 'Schwarz (spart Strom)', full: 'Voll', reduced: 'Reduziert', off: 'Aus' },
      sample: { home: 'Start', medical: 'Medizin', medicalDesc: 'Erste Hilfe und Protokolle', ready: 'Bereit', maps: 'Karten', mapsDesc: 'Offline-Karten',
                noMaps: 'Noch keine Kartendaten', mesh: 'Mesh', meshDesc: 'Nachrichten über LoRa', notes: 'Notizen', notesDesc: 'Notizen und Checklisten',
                download: 'Bücher laden', cancel: 'Abbrechen', open: 'Anleitung öffnen' }
    }
  };
  var THEME_SWATCH = {
    stone: { bg: '#EEEDE9', ink: '#1E2220', edge: '#D6D3CB' }, peat: { bg: '#151816', ink: '#E8E7E2', edge: '#343A36' },
    night: { bg: '#000000', ink: '#FF7A6B', edge: '#3A120E' }, snow: { bg: '#FFFFFF', ink: '#000000', edge: '#000000' },
    // Rugged's themes (web/assets/rugged/rugged.css): the page, its text and its panel edges.
    field: { bg: '#0D0F0B', ink: '#E6E8DC', edge: '#3A4431' }, signal: { bg: '#07080C', ink: '#DDE6F2', edge: '#24405A' },
    whiteout: { bg: '#ECEBE4', ink: '#141510', edge: '#A3A092' }, redlight: { bg: '#000000', ink: '#FF7A6B', edge: '#4A1510' }
  };
  var SEGMENTS = {
    density: ['comfortable', 'compact'], corners: ['rounded', 'small', 'square'],
    background: ['plain', 'grid', 'lines'], dark: ['peat', 'black'], motion: ['full', 'reduced', 'off']
  };

  var draft = Look.current();
  var root = null, message = '';
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var same = function (a, b) { return JSON.stringify(Look.normalize(a)) === JSON.stringify(Look.normalize(b)); };

  function markup() {
    var t = de() ? T.de : T.en;
    var accents = Look.accents();
    var seg = function (key) {
      return '<div class="cab-ap-seg" role="group">' + SEGMENTS[key].map(function (v) {
        return '<button type="button" class="cab-ap-btn cab-ap-seg-item" data-set="' + key + '" data-value="' + v + '">' + esc(t.options[v]) + '</button>';
      }).join('') + '</div>';
    };
    return '' +
      '<div class="cab-ap-bar">' +
        '<p class="cab-ap-intro">' + esc(t.intro) + '</p>' +
        '<span class="cab-ap-state" id="cabApState" role="status"></span>' +
        '<button type="button" class="cab-ap-btn cab-ap-quiet" id="cabApUndo">' + esc(t.undo) + '</button>' +
        '<button type="button" class="cab-ap-btn cab-ap-primary" id="cabApApply">' + esc(t.apply) + '</button>' +
      '</div>' +
      '<div class="cab-ap-cols"><div class="cab-ap-main">' +
        '<section class="cab-ap-card"><h3>' + esc(t.theme) + '</h3><div class="cab-ap-themes" role="radiogroup" aria-label="' + esc(t.theme) + '">' +
          Look.themes().map(function (id) {
            var sw = THEME_SWATCH[id];
            return '<button type="button" class="cab-ap-btn cab-ap-theme" role="radio" data-set="theme" data-value="' + id + '">' +
              '<span class="cab-ap-swatch" style="background:' + sw.bg + ';border-color:' + sw.edge + '"><span class="cab-ap-swatch-bar" data-theme-bar="' + id + '"></span><span style="color:' + sw.ink + '">Aa</span></span>' +
              '<b>' + esc(t.themes[id][0]) + '</b><span>' + esc(t.themes[id][1]) + '</span></button>';
          }).join('') + '</div></section>' +
        '<section class="cab-ap-card"><div class="cab-ap-head"><h3>' + esc(t.accent) + '</h3><span>' + esc(t.accentHint) + '</span></div>' +
          '<div class="cab-ap-row cab-ap-accents" role="radiogroup" aria-label="' + esc(t.accent) + '">' +
            Object.keys(accents).map(function (id) {
              return '<button type="button" class="cab-ap-btn cab-ap-dot" role="radio" data-set="accent" data-value="' + id + '" aria-label="' + esc(t.accents[id]) + '" title="' + esc(t.accents[id]) + '"><span style="background:' + accents[id] + '"></span></button>';
            }).join('') +
            '<span class="cab-ap-divider"></span>' +
            '<label class="cab-ap-own" id="cabApOwn"><input type="color" id="cabApColor" aria-label="' + esc(t.own) + '">' + esc(t.own) + '</label>' +
            '<label class="cab-ap-hex">' + esc(t.hex) + ' <input type="text" id="cabApHex" maxlength="7" spellcheck="false" autocomplete="off"></label>' +
          '</div>' +
          '<div class="cab-ap-checks"><div class="cab-ap-check"><span class="cab-ap-sample-btn">' + esc(t.button) + '</span><span id="cabApCheckBtn"></span></div>' +
          '<div class="cab-ap-check cab-ap-check-surface"><span class="cab-ap-sample-link">' + esc(t.linkText) + '</span><span id="cabApCheckText"></span></div></div>' +
          '<p class="cab-ap-note" id="cabApNight" hidden>' + esc(t.night) + '</p>' +
        '</section>' +
        '<section class="cab-ap-card"><h3>' + esc(t.layout) + '</h3><div class="cab-ap-grid">' +
          '<label for="cabApText">' + esc(t.textSize) + '</label>' +
          '<div class="cab-ap-range"><span class="cab-ap-a-small">A</span><input type="range" id="cabApText" min="90" max="130" step="5"><span class="cab-ap-a-big">A</span><output id="cabApTextOut" for="cabApText"></output></div>' +
          '<span>' + esc(t.spacing) + '</span>' + seg('density') +
          '<span>' + esc(t.corners) + '</span>' + seg('corners') +
        '</div></section>' +
        '<section class="cab-ap-card"><h3>' + esc(t.surfaces) + '</h3><div class="cab-ap-grid">' +
          '<span>' + esc(t.background) + '</span>' + seg('background') +
          '<span>' + esc(t.darkTheme) + '</span>' + seg('dark') +
          '<span>' + esc(t.motion) + '</span>' + seg('motion') +
          '<span>' + esc(t.contrast) + '</span><button type="button" class="cab-ap-btn cab-ap-switch" role="switch" id="cabApContrast"><span class="cab-ap-track"><span class="cab-ap-knob"></span></span>' + esc(t.stronger) + '</button>' +
        '</div></section>' +
        '<div class="cab-ap-footer">' +
          '<button type="button" class="cab-ap-btn cab-ap-link" id="cabApStandard">' + esc(t.standard) + '</button><span class="cab-ap-spacer"></span>' +
          '<button type="button" class="cab-ap-btn cab-ap-secondary" id="cabApExport">' + esc(t.export) + '</button>' +
          '<button type="button" class="cab-ap-btn cab-ap-secondary" id="cabApImport">' + esc(t.import) + '</button>' +
          '<input type="file" id="cabApFile" accept="application/json,.json" hidden>' +
        '</div>' +
      '</div>' +
      '<aside class="cab-ap-preview" aria-label="' + esc(t.preview) + '"><span class="cab-ap-preview-label">' + esc(t.preview) + '</span>' +
        '<div class="cab-ap-pv"><div class="cab-ap-pv-bar"><b>Bothy</b><span class="cab-ap-pv-on">' + esc(t.sample.home) + '</span><span>' + esc(t.sample.maps) + '</span></div>' +
          '<div class="cab-ap-pv-body"><b class="cab-ap-pv-h">' + esc(t.sample.home) + '</b>' +
            '<div class="cab-ap-pv-tiles"><span class="cab-ap-pv-tile"><b>' + esc(t.sample.medical) + '</b><small>' + esc(t.sample.medicalDesc) + '</small><em>' + esc(t.sample.ready) + '</em></span>' +
            '<span class="cab-ap-pv-tile"><b>' + esc(t.sample.maps) + '</b><small>' + esc(t.sample.mapsDesc) + '</small><em class="cab-ap-pv-warn">' + esc(t.sample.noMaps) + '</em></span></div>' +
            '<span class="cab-ap-pv-list"><span><b>' + esc(t.sample.mesh) + '</b><small>' + esc(t.sample.meshDesc) + '</small></span><span><b>' + esc(t.sample.notes) + '</b><small>' + esc(t.sample.notesDesc) + '</small></span></span>' +
            '<span class="cab-ap-pv-actions"><span class="cab-ap-pv-primary">' + esc(t.sample.download) + '</span><span class="cab-ap-pv-secondary">' + esc(t.sample.cancel) + '</span><span class="cab-ap-pv-link">' + esc(t.sample.open) + '</span></span>' +
          '</div></div><p class="cab-ap-preview-note">' + esc(t.previewNote) + '</p></aside>' +
      '</div>';
  }

  function update() {
    if (!root) return;
    var t = de() ? T.de : T.en;
    var accent = Look.accentFor(draft);
    root.querySelectorAll('[data-set]').forEach(function (el) {
      var on = draft[el.getAttribute('data-set')] === el.getAttribute('data-value');
      el.setAttribute(el.getAttribute('role') === 'radio' ? 'aria-checked' : 'aria-pressed', on ? 'true' : 'false');
    });
    root.querySelectorAll('[data-theme-bar]').forEach(function (el) {
      el.style.background = Look.accentFor(Object.assign({}, draft, { theme: el.getAttribute('data-theme-bar') })).fill;
    });
    var own = draft.accent === 'custom';
    root.querySelector('#cabApOwn').setAttribute('data-on', own ? 'true' : 'false');
    var hex = own ? draft.custom : Look.accents()[draft.accent];
    var color = root.querySelector('#cabApColor');
    if (color.value.toUpperCase() !== hex.toUpperCase()) color.value = hex.toLowerCase();
    var hexInput = root.querySelector('#cabApHex');
    if (document.activeElement !== hexInput) hexInput.value = hex.toUpperCase();
    root.querySelector('#cabApCheckBtn').textContent = (accent.on === '#FFFFFF' ? t.white : t.darkText) + ' · ' + accent.buttonRatio.toFixed(1) + ':1 · ' + (accent.buttonRatio >= 4.5 ? t.easy : t.large);
    root.querySelector('#cabApCheckText').textContent = accent.textRatio.toFixed(1) + ':1 · ' + (accent.adjusted ? t.darkened : t.easy);
    root.querySelector('#cabApNight').hidden = draft.theme !== 'night' && draft.theme !== 'redlight';
    var range = root.querySelector('#cabApText');
    range.value = draft.text;
    root.querySelector('#cabApTextOut').textContent = draft.text + ' %';
    root.querySelector('#cabApContrast').setAttribute('aria-checked', draft.contrast === 'strong' ? 'true' : 'false');
    var applied = same(draft, Look.current());
    root.querySelector('#cabApState').textContent = message || (applied ? t.saved : t.unsaved);
    root.querySelector('#cabApApply').disabled = applied;
    root.querySelector('#cabApUndo').disabled = applied;
  }

  function change(next, note) {
    draft = Look.normalize(Object.assign({}, draft, next));
    message = note || '';
    Look.preview(draft);
    update();
  }

  function onClick(event) {
    var el = event.target.closest('button');
    if (!el || !root.contains(el)) return;
    if (el.hasAttribute('data-set')) {
      var patch = {}; patch[el.getAttribute('data-set')] = el.getAttribute('data-value');
      change(patch);
    } else if (el.id === 'cabApApply') {
      draft = Look.save(draft); message = ''; update();
    } else if (el.id === 'cabApUndo') {
      draft = Look.current(); message = ''; Look.revert(); update();
    } else if (el.id === 'cabApStandard') {
      change(Look.defaults());
    } else if (el.id === 'cabApContrast') {
      change({ contrast: draft.contrast === 'strong' ? 'standard' : 'strong' });
    } else if (el.id === 'cabApExport') {
      var blob = new Blob([JSON.stringify({ type: 'bothy-look', version: 1, look: Look.normalize(draft) }, null, 2)], { type: 'application/json' });
      var link = document.createElement('a');
      link.href = URL.createObjectURL(blob); link.download = 'bothy-look.json';
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
    } else if (el.id === 'cabApImport') {
      root.querySelector('#cabApFile').click();
    }
  }

  function wire() {
    root.querySelector('#cabApColor').addEventListener('input', function (event) {
      change({ accent: 'custom', custom: event.target.value.toUpperCase() });
    });
    root.querySelector('#cabApHex').addEventListener('input', function (event) {
      var v = event.target.value.trim();
      if (/^#?[0-9a-f]{6}$/i.test(v)) change({ accent: 'custom', custom: (v[0] === '#' ? v : '#' + v).toUpperCase() });
    });
    root.querySelector('#cabApText').addEventListener('input', function (event) { change({ text: String(event.target.value) }); });
    root.querySelector('#cabApFile').addEventListener('change', function (event) {
      var file = event.target.files && event.target.files[0];
      event.target.value = '';
      if (!file || file.size > 20000) { message = (de() ? T.de : T.en).badFile; update(); return; }
      file.text().then(function (text) {
        var data = JSON.parse(text);
        if (!data || data.type !== 'bothy-look' || typeof data.look !== 'object') throw new Error('not a look');
        change(data.look, (de() ? T.de : T.en).imported);
      }).catch(function () { message = (de() ? T.de : T.en).badFile; update(); });
    });
  }

  function mount() {
    var grid = document.querySelector('[data-settings-category="appearance"] .settings-pane-grid-v3');
    if (!grid) return false;
    var old = document.getElementById('cdAppearancePanel');
    if (old) old.remove();
    if (root && root.isConnected) return true;
    root = document.createElement('section');
    root.id = 'cabAppearance';
    root.className = 'cab-ap';
    root.setAttribute('data-rf-no-icons', '');
    root.innerHTML = markup();
    grid.prepend(root);
    root.addEventListener('click', onClick);
    wire();
    update();
    var intro = document.querySelector('[data-settings-category="appearance"] .settings-pane-heading-v3 p');
    if (intro) intro.textContent = de() ? 'Farbschema, Akzentfarbe, Textgröße und Abstände.' : 'Theme, accent colour, text size and spacing.';
    return true;
  }

  function start() {
    if (!mount()) {
      var tries = 0, timer = setInterval(function () { if (mount() || ++tries > 50) clearInterval(timer); }, 100);
    }
    // Settings rebuilds parts of the page; keep the panel in place.
    new MutationObserver(function () { if (!root || !root.isConnected) mount(); }).observe(document.body, { childList: true, subtree: true });
    window.addEventListener('bothyLanguageChanged', function () {
      if (!root) return;
      root.innerHTML = markup(); wire(); update(); mount();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
