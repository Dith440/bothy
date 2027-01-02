/* BOTHY_CABIN_APPEARANCE_V1 — Settings › Appearance.

   Every choice is shown at once on the whole page (BothyLook.preview); Apply saves it in this
   browser (BothyLook.save). Undo goes back to the saved look; "Back to the standard look" picks
   the defaults (Apply then saves them). Export and Import move a look between devices as a
   small JSON file. Replaces the panel of customization-v2.js.

   The design (Classic, Rugged, Ranger, Signal or Hearth) comes first: picking one draws the panel again with that design's themes
   and accents. "Use as this device's default" sends the design and theme to the settings API (look-default,
   behind the Settings PIN), which writes /bothy/look.js: the look browsers start with until they pick their own.
   On the device's own screen Apply also tells the device the look it shows, for the boot splash (screen-look). */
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
      nav: 'Menu', navNote: 'On phones and in narrow windows the menu stays at the top.', navOwn: '{design} always has its menu at the side.',
      spacing: 'Spacing', corners: 'Corners', surfaces: 'Surfaces and motion', background: 'Background', darkTheme: 'Dark theme',
      motion: 'Motion', contrast: 'Contrast', stronger: 'Stronger text and edges', standard: 'Back to the standard look',
      export: 'Export look', import: 'Import look', preview: 'Preview', previewNote: 'The preview shows colour, size, spacing and corners. A new design or place for the menu shows on the whole page at once.',
      design: 'Interface design', designHint: 'Layout, shapes and type. The theme below sets the colours.',
      designs: { classic: ['Classic', 'Calm and rounded, with a bar along the top'], rugged: ['Rugged', 'Angular and high-contrast, with a side rail'],
                 ranger: ['Ranger', 'Trail-map look, with the day’s light and a compass on Home'],
                 signal: ['Signal', 'A radio’s front panel: one colour on black, a big clock and meters on Home'],
                 hearth: ['Hearth', 'A warm, lamp-lit hut: round shapes, wool colours and a greeting on Home'] },
      oneColour: 'Signal draws everything in its theme’s one colour: pick Amber, Green or Red above.',
      cut: { rounded: 'Cut', small: 'Small cut', square: 'Square' },
      device: 'Device default', deviceNow: 'This device starts every browser with {look}.',
      makeDefault: "Use as this device's default", isDefault: "This is the device's default",
      defaultHint: "Browsers that haven't picked their own look start with the device's design and theme. Needs the Settings PIN.",
      defaultBusy: 'Saving…', defaultSaved: '{look} is now the device default.', defaultFailed: "The device default wasn't changed: {why}",
      night: 'This theme keeps everything red to protect your night vision. Your colour comes back with the other themes.',
      white: 'White text', darkText: 'Dark text', easy: 'easy to read', large: 'large text only', darkened: 'shade adjusted for text',
      imported: 'Look imported. Apply keeps it.', badFile: 'This file is not a Bothy look.',
      themes: { stone: ['Stone', 'Light, warm'], peat: ['Peat', 'Dark, warm'], night: ['Night', 'Red, for the dark'], snow: ['Snow', 'Sunlight, most contrast'],
                field: ['Field kit', 'Dark, olive'], signal: ['Night signal', 'Dark, cool'], whiteout: ['Whiteout', 'Sunlight, most contrast'],
                redlight: ['Red light', 'Red, for the dark'], forest: ['Forest', 'Dark, green'], daylight: ['Daylight', 'Light, paper'],
                starlight: ['Starlight', 'Red, for the dark'], amber: ['Amber', 'Warm, on black'], green: ['Green', 'Terminal green, on black'],
                red: ['Red', 'Red, for the dark'], lamplight: ['Lamplight', 'Dark, warm'], birch: ['Birch', 'Light, cream'],
                ember: ['Ember', 'Red, for the dark'] },
      accents: { blue: 'Blue', teal: 'Teal', moss: 'Moss', amber: 'Amber', rust: 'Rust', plum: 'Plum', slate: 'Slate',
                 hazard: 'Hazard', cyan: 'Cyan', lime: 'Lime', magenta: 'Magenta', bone: 'Bone', ember: 'Ember',
                 blaze: 'Blaze', sun: 'Sun', lake: 'Lake', fern: 'Fern', birch: 'Birch', berry: 'Berry', glow: 'Theme colour',
                 lamp: 'Lamp', madder: 'Madder', ochre: 'Ochre', sage: 'Sage', heather: 'Heather', loch: 'Loch' },
      options: { top: 'At the top', side: 'At the side', comfortable: 'Comfortable', compact: 'Compact', rounded: 'Rounded', small: 'Small', square: 'Square',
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
      nav: 'Menü', navNote: 'Auf Handys und in schmalen Fenstern bleibt das Menü oben.', navOwn: '{design} hat sein Menü immer an der Seite.',
      spacing: 'Abstände', corners: 'Ecken', surfaces: 'Flächen und Bewegung', background: 'Hintergrund', darkTheme: 'Dunkles Schema',
      motion: 'Bewegung', contrast: 'Kontrast', stronger: 'Kräftigere Schrift und Linien', standard: 'Zurück zum Standard',
      export: 'Aussehen exportieren', import: 'Aussehen importieren', preview: 'Vorschau', previewNote: 'Die Vorschau zeigt Farbe, Größe, Abstände und Ecken. Ein neues Design oder ein anderer Platz fürs Menü ist sofort auf der ganzen Seite zu sehen.',
      design: 'Oberflächendesign', designHint: 'Aufbau, Formen und Schrift. Die Farben kommen vom Farbschema darunter.',
      designs: { classic: ['Klassisch', 'Ruhig und abgerundet, mit Leiste oben'], rugged: ['Rugged', 'Kantig und kontrastreich, mit Seitenleiste'],
                 ranger: ['Ranger', 'Wie eine Wanderkarte, mit Tageslicht und Kompass auf der Startseite'],
                 signal: ['Signal', 'Wie die Front eines Funkgeräts: eine Farbe auf Schwarz, große Uhr und Anzeigen auf der Startseite'],
                 hearth: ['Hearth', 'Eine warme Hütte bei Lampenlicht: runde Formen, Wollfarben und ein Gruß auf der Startseite'] },
      oneColour: 'Signal zeichnet alles in der einen Farbe seines Farbschemas: Bernstein, Grün oder Rot oben.',
      cut: { rounded: 'Abgeschrägt', small: 'Leicht abgeschrägt', square: 'Eckig' },
      device: 'Gerätestandard', deviceNow: 'Dieses Gerät startet jeden Browser mit {look}.',
      makeDefault: 'Als Standard für dieses Gerät', isDefault: 'Das ist der Gerätestandard',
      defaultHint: 'Browser ohne eigenes Aussehen starten mit Design und Farbschema des Geräts. Dafür ist die Einstellungen-PIN nötig.',
      defaultBusy: 'Wird gespeichert …', defaultSaved: '{look} ist jetzt der Gerätestandard.', defaultFailed: 'Der Gerätestandard wurde nicht geändert: {why}',
      night: 'Dieses Schema bleibt ganz rot, damit deine Augen an die Dunkelheit gewöhnt bleiben. Deine Farbe gilt wieder in den anderen Schemata.',
      white: 'Weiße Schrift', darkText: 'Dunkle Schrift', easy: 'gut lesbar', large: 'nur große Schrift', darkened: 'für Text angepasst',
      imported: 'Aussehen importiert. Übernehmen speichert es.', badFile: 'Diese Datei ist kein Bothy-Aussehen.',
      themes: { stone: ['Stein', 'Hell, warm'], peat: ['Torf', 'Dunkel, warm'], night: ['Nacht', 'Rot, für die Dunkelheit'], snow: ['Schnee', 'Sonnenlicht, höchster Kontrast'],
                field: ['Feldausrüstung', 'Dunkel, oliv'], signal: ['Nachtsignal', 'Dunkel, kühl'], whiteout: ['Whiteout', 'Sonnenlicht, höchster Kontrast'],
                redlight: ['Rotlicht', 'Rot, für die Dunkelheit'], forest: ['Wald', 'Dunkel, grün'], daylight: ['Tageslicht', 'Hell, wie Papier'],
                starlight: ['Sternenlicht', 'Rot, für die Dunkelheit'], amber: ['Bernstein', 'Warm, auf Schwarz'], green: ['Grün', 'Terminalgrün, auf Schwarz'],
                red: ['Rot', 'Rot, für die Dunkelheit'], lamplight: ['Lampenlicht', 'Dunkel, warm'], birch: ['Birke', 'Hell, cremefarben'],
                ember: ['Glut', 'Rot, für die Dunkelheit'] },
      accents: { blue: 'Blau', teal: 'Petrol', moss: 'Moos', amber: 'Bernstein', rust: 'Rost', plum: 'Pflaume', slate: 'Schiefer',
                 hazard: 'Warngelb', cyan: 'Cyan', lime: 'Limette', magenta: 'Magenta', bone: 'Elfenbein', ember: 'Glut',
                 blaze: 'Signalorange', sun: 'Sonne', lake: 'See', fern: 'Farn', birch: 'Birke', berry: 'Beere', glow: 'Farbe des Schemas',
                 lamp: 'Lampe', madder: 'Krapprot', ochre: 'Ocker', sage: 'Salbei', heather: 'Heidekraut', loch: 'Bergsee' },
      options: { top: 'Oben', side: 'An der Seite', comfortable: 'Großzügig', compact: 'Kompakt', rounded: 'Rund', small: 'Leicht', square: 'Eckig',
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
    whiteout: { bg: '#ECEBE4', ink: '#141510', edge: '#A3A092' }, redlight: { bg: '#000000', ink: '#FF7A6B', edge: '#4A1510' },
    // Ranger's themes (web/assets/ranger/ranger.css).
    forest: { bg: '#142019', ink: '#ECE7D6', edge: '#3B5646' }, daylight: { bg: '#EEE8D6', ink: '#1C2A22', edge: '#A89F84' },
    starlight: { bg: '#050202', ink: '#FF7A6B', edge: '#4A1510' },
    // Signal's themes (web/assets/signal/signal.css).
    amber: { bg: '#030201', ink: '#FFB000', edge: '#5A3F00' }, green: { bg: '#020302', ink: '#5BFF7A', edge: '#22592B' },
    red: { bg: '#030000', ink: '#FF5A47', edge: '#5A1810' },
    // Hearth's themes (web/assets/hearth/hearth.css).
    lamplight: { bg: '#1F1712', ink: '#F3E6D3', edge: '#5A4433' }, birch: { bg: '#F4EDE1', ink: '#2E2119', edge: '#B8A78D' },
    ember: { bg: '#070202', ink: '#FF7A6B', edge: '#501812' }
  };
  var SEGMENTS = {
    nav: ['top', 'side'], density: ['comfortable', 'compact'], corners: ['rounded', 'small', 'square'],
    background: ['plain', 'grid', 'lines'], dark: ['peat', 'black'], motion: ['full', 'reduced', 'off']
  };

  var draft = Look.current();
  var root = null, message = '';
  var drawn = '';                       // the design the theme and accent choices were drawn for
  var device = { busy: false, saved: null, why: '' };   // the last "device default" result, worded when drawn
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var same = function (a, b) { return JSON.stringify(Look.normalize(a)) === JSON.stringify(Look.normalize(b)); };
  /** "Rugged · Field kit" */
  var lookName = function (design, theme) { var t = de() ? T.de : T.en; return t.designs[design][0] + ' · ' + t.themes[theme][0]; };

  // A small drawing of each design: Classic's bar along the top and round tiles, Rugged's side rail, status
  // line and cut tiles, Ranger's pill bar, compass and blazed tiles, Signal's big clock and meter, Hearth's
  // blanket stripe, sidebar and wool badges. Fixed colours (Peat, Field kit, Forest, Amber and Lamplight), so they read the same whatever is shown now.
  var DESIGN_SKETCH = {
    classic: '<span class="cab-ap-dz cab-ap-dz-classic" aria-hidden="true"><i class="cab-ap-dz-bar"></i><i class="cab-ap-dz-tile"></i><i class="cab-ap-dz-tile"></i></span>',
    rugged: '<span class="cab-ap-dz cab-ap-dz-rugged" aria-hidden="true"><i class="cab-ap-dz-rail"></i><i class="cab-ap-dz-strip"></i><i class="cab-ap-dz-tile"></i><i class="cab-ap-dz-tile"></i></span>',
    ranger: '<span class="cab-ap-dz cab-ap-dz-ranger" aria-hidden="true"><i class="cab-ap-dz-bar"></i><i class="cab-ap-dz-dial"></i><i class="cab-ap-dz-tile"></i><i class="cab-ap-dz-tile"></i></span>',
    signal: '<span class="cab-ap-dz cab-ap-dz-signal" aria-hidden="true"><i class="cab-ap-dz-bar"></i><i class="cab-ap-dz-clock">12:00</i><i class="cab-ap-dz-meter"></i></span>',
    hearth: '<span class="cab-ap-dz cab-ap-dz-hearth" aria-hidden="true"><i class="cab-ap-dz-strip"></i><i class="cab-ap-dz-rail"></i><i class="cab-ap-dz-tile"></i><i class="cab-ap-dz-tile"></i></span>'
  };

  function markup() {
    var t = de() ? T.de : T.en;
    var accents = Look.accents(draft.design);
    var seg = function (key, only) {
      return '<div class="cab-ap-seg" role="group"' + (only ? ' data-only="' + only + '"' : '') + '>' + SEGMENTS[key].map(function (v) {
        // Rugged cuts its corners rather than rounding them.
        var label = key === 'corners' && draft.design === 'rugged' ? t.cut[v] : t.options[v];
        return '<button type="button" class="cab-ap-btn cab-ap-seg-item" data-set="' + key + '" data-value="' + v + '">' + esc(label) + '</button>';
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
        '<section class="cab-ap-card"><div class="cab-ap-head"><h3>' + esc(t.design) + '</h3><span>' + esc(t.designHint) + '</span></div>' +
          '<div class="cab-ap-designs" role="radiogroup" aria-label="' + esc(t.design) + '">' +
          Look.designs().map(function (id) {
            return '<button type="button" class="cab-ap-btn cab-ap-design" role="radio" data-set="design" data-value="' + id + '">' +
              DESIGN_SKETCH[id] + '<b>' + esc(t.designs[id][0]) + '</b><span>' + esc(t.designs[id][1]) + '</span></button>';
          }).join('') + '</div>' +
          '<div class="cab-ap-device"><div><b>' + esc(t.device) + '</b><span id="cabApDevice"></span></div>' +
            '<button type="button" class="cab-ap-btn cab-ap-secondary" id="cabApDefault"></button></div>' +
          '<p class="cab-ap-note" id="cabApDeviceNote" role="status"></p>' +
        '</section>' +
        '<section class="cab-ap-card"><h3>' + esc(t.theme) + '</h3><div class="cab-ap-themes" role="radiogroup" aria-label="' + esc(t.theme) + '">' +
          Look.themes(draft.design).map(function (id) {
            var sw = THEME_SWATCH[id];
            return '<button type="button" class="cab-ap-btn cab-ap-theme" role="radio" data-set="theme" data-value="' + id + '">' +
              '<span class="cab-ap-swatch" style="background:' + sw.bg + ';border-color:' + sw.edge + '"><span class="cab-ap-swatch-bar" data-theme-bar="' + id + '"></span><span style="color:' + sw.ink + '">Aa</span></span>' +
              '<b>' + esc(t.themes[id][0]) + '</b><span>' + esc(t.themes[id][1]) + '</span></button>';
          }).join('') + '</div></section>' +
        '<section class="cab-ap-card"><div class="cab-ap-head"><h3>' + esc(t.accent) + '</h3><span>' + esc(t.accentHint) + '</span></div>' +
          // Signal has no accent of its own: its theme's colour is the accent.
          '<p class="cab-ap-note" data-only="signal">' + esc(t.oneColour) + '</p>' +
          '<div class="cab-ap-row cab-ap-accents" data-not="signal" role="radiogroup" aria-label="' + esc(t.accent) + '">' +
            Object.keys(accents).map(function (id) {
              return '<button type="button" class="cab-ap-btn cab-ap-dot" role="radio" data-set="accent" data-value="' + id + '" aria-label="' + esc(t.accents[id]) + '" title="' + esc(t.accents[id]) + '"><span style="background:' + accents[id] + '"></span></button>';
            }).join('') +
            '<span class="cab-ap-divider"></span>' +
            '<label class="cab-ap-own" id="cabApOwn"><input type="color" id="cabApColor" aria-label="' + esc(t.own) + '">' + esc(t.own) + '</label>' +
            '<label class="cab-ap-hex">' + esc(t.hex) + ' <input type="text" id="cabApHex" maxlength="7" spellcheck="false" autocomplete="off"></label>' +
          '</div>' +
          '<div class="cab-ap-checks" data-not="signal"><div class="cab-ap-check"><span class="cab-ap-sample-btn">' + esc(t.button) + '</span><span id="cabApCheckBtn"></span></div>' +
          '<div class="cab-ap-check cab-ap-check-surface"><span class="cab-ap-sample-link">' + esc(t.linkText) + '</span><span id="cabApCheckText"></span></div></div>' +
          '<p class="cab-ap-note" id="cabApNight" hidden>' + esc(t.night) + '</p>' +
        '</section>' +
        '<section class="cab-ap-card"><h3>' + esc(t.layout) + '</h3><div class="cab-ap-grid">' +
          // Where the apps are. Rugged and Hearth have a sidebar of their own.
          '<span>' + esc(t.nav) + '</span>' + (Look.hasSidebar(draft.design)
            ? '<p class="cab-ap-note">' + esc(t.navOwn.replace('{design}', t.designs[draft.design][0])) + '</p>'
            : '<div class="cab-ap-nav">' + seg('nav') + '<p class="cab-ap-note">' + esc(t.navNote) + '</p></div>') +
          '<label for="cabApText">' + esc(t.textSize) + '</label>' +
          '<div class="cab-ap-range"><span class="cab-ap-a-small">A</span><input type="range" id="cabApText" min="90" max="130" step="5"><span class="cab-ap-a-big">A</span><output id="cabApTextOut" for="cabApText"></output></div>' +
          '<span>' + esc(t.spacing) + '</span>' + seg('density') +
          '<span>' + esc(t.corners) + '</span>' + seg('corners') +
        '</div></section>' +
        '<section class="cab-ap-card"><h3>' + esc(t.surfaces) + '</h3><div class="cab-ap-grid">' +
          '<span>' + esc(t.background) + '</span>' + seg('background') +
          // Only Classic's Peat has a darker variant; Rugged's themes are fixed.
          '<span data-only="classic">' + esc(t.darkTheme) + '</span>' + seg('dark', 'classic') +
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

  /** Draws the panel again when the design changed: its themes, accents and corner names differ. */
  function redraw() {
    var focused = document.activeElement && root.contains(document.activeElement) ? document.activeElement : null;
    var keep = focused && focused.hasAttribute('data-set') ? '[data-set="' + focused.getAttribute('data-set') + '"][data-value="' + focused.getAttribute('data-value') + '"]' : '';
    root.innerHTML = markup();
    drawn = draft.design;
    wire();
    var again = keep && root.querySelector(keep);
    if (again) again.focus({ preventScroll: true });
  }

  function updateDevice(t) {
    var start = Look.device();
    var isDefault = start.design === draft.design && start.theme === draft.theme;
    root.querySelector('#cabApDevice').textContent = t.deviceNow.replace('{look}', lookName(start.design, start.theme));
    var button = root.querySelector('#cabApDefault');
    button.textContent = device.busy ? t.defaultBusy : isDefault ? t.isDefault : t.makeDefault;
    button.disabled = device.busy || isDefault || !window.BothyProtectedAPI;
    root.querySelector('#cabApDeviceNote').textContent =
      device.saved ? t.defaultSaved.replace('{look}', lookName(device.saved.design, device.saved.theme))
        : device.why ? t.defaultFailed.replace('{why}', device.why) : t.defaultHint;
  }

  function makeDefault() {
    var api = window.BothyProtectedAPI;
    var look = { design: draft.design, theme: draft.theme };
    if (!api || device.busy) return;
    device.busy = true; device.saved = null; device.why = ''; update();
    api.settingsAction({ action: 'look-default', design: look.design, theme: look.theme }).then(function () {
      // The page's copy of /bothy/look.js, so this panel and Look.defaults() agree without a reload.
      window.BOTHY_DEVICE_LOOK = look;
      device.saved = look;
    }).catch(function (error) {
      // The API answers with a short message; anything else (an error page) is shown by its status alone.
      var why = String((error && error.message) || '');
      device.why = !why || /^\s*</.test(why) || why.length > 160 ? (error && error.status ? 'HTTP ' + error.status : '?') : why;
    }).then(function () { device.busy = false; update(); });
  }

  // On the device's own screen (the kiosk, at 127.0.0.1) an applied look is what the screen shows, so the boot
  // splash should show it too: tell the device (the settings API takes this from the device itself only, with
  // the session the kiosk gets without a PIN). The loading page (web/boot/) says it again at every start.
  function reportScreenLook(look) {
    var api = window.BothyProtectedAPI;
    if (!api || !/^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname)) return;
    api.authStatus(true).then(function (auth) {
      if (!auth || !auth.csrf_token) return;
      return fetch('/api/settings/screen-look', {
        method: 'POST', cache: 'no-store', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-Bothy-CSRF': auth.csrf_token },
        body: JSON.stringify({ design: look.design, theme: look.theme })
      });
    }).catch(function () {});
  }

  function update() {
    if (!root) return;
    if (drawn !== draft.design) redraw();
    var t = de() ? T.de : T.en;
    var accent = Look.accentFor(draft);
    root.querySelectorAll('[data-only]').forEach(function (el) { el.hidden = el.getAttribute('data-only') !== draft.design; });
    root.querySelectorAll('[data-not]').forEach(function (el) { el.hidden = el.getAttribute('data-not') === draft.design; });
    updateDevice(t);
    root.querySelectorAll('[data-set]').forEach(function (el) {
      var on = draft[el.getAttribute('data-set')] === el.getAttribute('data-value');
      el.setAttribute(el.getAttribute('role') === 'radio' ? 'aria-checked' : 'aria-pressed', on ? 'true' : 'false');
    });
    root.querySelectorAll('[data-theme-bar]').forEach(function (el) {
      el.style.background = Look.accentFor(Object.assign({}, draft, { theme: el.getAttribute('data-theme-bar') })).fill;
    });
    var own = draft.accent === 'custom';
    root.querySelector('#cabApOwn').setAttribute('data-on', own ? 'true' : 'false');
    var hex = own ? draft.custom : Look.accents(draft.design)[draft.accent];
    var color = root.querySelector('#cabApColor');
    if (color.value.toUpperCase() !== hex.toUpperCase()) color.value = hex.toLowerCase();
    var hexInput = root.querySelector('#cabApHex');
    if (document.activeElement !== hexInput) hexInput.value = hex.toUpperCase();
    root.querySelector('#cabApCheckBtn').textContent = (accent.on === '#FFFFFF' ? t.white : t.darkText) + ' · ' + accent.buttonRatio.toFixed(1) + ':1 · ' + (accent.buttonRatio >= 4.5 ? t.easy : t.large);
    root.querySelector('#cabApCheckText').textContent = accent.textRatio.toFixed(1) + ':1 · ' + (accent.adjusted ? t.darkened : t.easy);
    root.querySelector('#cabApNight').hidden = !/^(night|redlight|starlight|ember)$/.test(draft.theme);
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
      reportScreenLook(draft);
    } else if (el.id === 'cabApUndo') {
      draft = Look.current(); message = ''; Look.revert(); update();
    } else if (el.id === 'cabApDefault') {
      makeDefault();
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
    grid.prepend(root);
    root.addEventListener('click', onClick);
    // Picking a design shows it at once: get the other designs' stylesheets when the panel comes into view.
    var styles = window.BothyDesignStyles;
    if (styles && window.IntersectionObserver) {
      new IntersectionObserver(function (entries, seen) {
        if (!entries.some(function (entry) { return entry.isIntersecting; })) return;
        seen.disconnect();
        styles.all();
      }).observe(root);
    }
    redraw();
    update();
    var intro = document.querySelector('[data-settings-category="appearance"] .settings-pane-heading-v3 p');
    if (intro) intro.textContent = de() ? 'Design, Farbschema, Akzentfarbe, Textgröße und Abstände.' : 'Design, theme, accent colour, text size and spacing.';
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
      redraw(); update(); mount();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
