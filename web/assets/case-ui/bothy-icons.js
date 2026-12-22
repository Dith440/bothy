/* Bothy icon layer.
   Gives buttons, chips and controls an icon from bothy-icons.css by
   setting data-cd-icon. It never changes text, listeners or structure, so app
   logic and translations keep working; an element that already has an icon
   (data-cd-icon, an inline <svg> or <img>) is left alone. */
(function () {
  'use strict';

  // Exact element ids, checked first.
  const BY_ID = {
    openTrash: 'trash', importNotes: 'import', emptyNew: 'add', deleteNote: 'trash', saveNote: 'save',
    notesBackupNow: 'download', ft3SearchClear: 'close', visualPrev: 'chevron-left', visualNext: 'chevron-right',
    exportMessagesBtn: 'export', meshSettingsOpenV8: 'sliders', meshPrefsBtn: 'sliders', nodesBtn: 'refresh',
    refreshBtn: 'refresh', reconnectBtn: 'add', sendBtn: 'send', khTextSize: 'type',
    interruptBtn: 'interrupt', clearBtn: 'eraser',
    copyAddress: 'copy', openHotspot: 'phone', chooseFiles: 'upload', refreshAll: 'refresh',
    platformRefresh: 'refresh',
    lockSettings: 'lock', settingsUnlock: 'unlock', openWifiManager: 'sliders', openBluetoothManager: 'sliders',
    askSubmit: 'ai', stopBtn: 'stop', copyAnswer: 'copy',
    focusInput: 'edit', clearSource: 'eraser', useOutput: 'swap', copyResult: 'copy', speakResult: 'speaker',
    presentResult: 'maximize', translateButton: 'translate', openPacks: 'download', swapLanguages: 'swap',
    browserAddBookmark: 'add', bwEdit: 'edit', bwRecheck: 'refresh',
    khTextSize: 'type', waypointBtn: 'pin',
    resumeHero: 'play', openMediaFolder: 'folder', scanLibrary: 'scan',
    scanLibraryBtn: 'scan', launchMenuBtn: 'controller', refreshLibraryBtn: 'refresh',
    favoriteFilter: 'star', recentFilter: 'clock',
    ft4DataButton: 'book', ft3ResetFavorites: 'reset',
    nativeKiwix: 'open', clearSearch: 'close', retryApi: 'refresh', inboxSortBtn: 'filter'
  };

  // Label words in English and German, checked in order.
  const BY_LABEL = [
    [/\b(trash|papierkorb|move to trash|in den papierkorb)\b/, 'trash'],
    [/\b(delete|löschen|remove|entfernen)\b/, 'trash'],
    [/\b(undo|rückgängig)\b/, 'reset'],
    [/\b(run again|retry|erneut|nochmal)\b/, 'refresh'],
    [/\b(refresh|aktualisieren|reload|neu laden)\b/, 'refresh'],
    [/\b(scan|scannen)\b/, 'scan'],
    [/\bexport/, 'export'],
    [/\bimport/, 'import'],
    [/\b(copy|kopieren)\b/, 'copy'],
    [/\b(save|speichern)\b/, 'save'],
    [/\b(unlock|entsperren)\b/, 'unlock'],
    [/\b(lock|sperren|pin)\b/, 'lock'],
    [/\b(clear|leeren)\b/, 'eraser'],
    [/\b(search|suchen|inspect|prüfen)\b/, 'search'],
    [/\b(reset|zurücksetzen)\b/, 'reset'],
    [/\b(generate|generieren|erzeugen)\b/, 'ai'],
    [/\b(edit|bearbeiten)\b/, 'edit'],
    [/\b(hotspot)\b/, 'hotspot'],
    [/\b(new|neu|neue|neuer|add|hinzufügen|create|erstellen)\b/, 'add'],
    [/\b(settings|einstellungen)\b/, 'settings'],
    [/\b(manage|verwalten|preferences|configure|konfigurieren)\b/, 'sliders'],
    [/\b(run|check|checks|audit|tests?|verify|review|done|fertig|apply|anwenden|select|auswählen|stage)\b/, 'check'],
    [/\b(back up|backup|sicherung|sichern)\b/, 'backup'],
    [/\b(screenshots?|capture)\b/, 'image'],
    [/\b(reply|reverse|use output|use result)\b/, 'swap'],
    [/\b(theme|colou?r|farbe)\b/, 'appearance'],
    [/\b(browse|topics|themen)\b/, 'list'],
    [/\b(kiwix|library|bibliothek)\b/, 'library'],
    [/\b(knowledge|wissen)\b/, 'knowledge'],
    [/\b(status|pack)\b/, 'info'],
    [/\b(enable|aktivieren)\b/, 'power'],
    [/\b(send|senden)\b/, 'send'],
    [/\b(translate|übersetzen)\b/, 'translate'],
    [/\b(info|details)\b/, 'info'],
    [/\b(launch|play|resume|fortsetzen|abspielen)\b/, 'play'],
    [/\b(cancel|abbrechen|dismiss|later|später)\b/, 'close'],
    [/\b(stop|stopp)\b/, 'stop'],
    [/\b(download|herunterladen)\b/, 'download'],
    [/\b(upload|hochladen|choose files|dateien wählen)\b/, 'upload'],
    [/\b(reboot|restart|neustart|neu starten)\b/, 'reboot'],
    [/\b(shutdown|shut down|herunterfahren|ausschalten)\b/, 'power'],
    [/\b(favou?rites?|favoriten)\b/, 'star'],
    [/\b(recent|zuletzt)\b/, 'clock'],
    [/\b(close|schließen)\b/, 'close'],
    [/\b(home|startseite)\b/, 'home'],
    [/\b(maps?|karten?)\b/, 'map'],
    [/\b(write a note|notiz)\b/, 'edit'],
    [/\b(connect|verbinden)\b/, 'link'],
    [/\b(view all|show all|alle anzeigen)\b/, 'arrow-right'],
    [/\b(show|anzeigen|graphic|grafik)\b/, 'eye'],
    [/\b(open|öffnen)\b/, 'open'],
    [/\b(toggle|umschalten)\b/, 'power']
  ];

  // Filter chips keyed by their data-filter value.
  const BY_FILTER = {
    all: 'apps', movie: 'film', movies: 'film', series: 'tv', show: 'tv', tv: 'tv',
    photo: 'image', photos: 'image', image: 'image', music: 'music', audio: 'music',
    recording: 'mic', recordings: 'mic', favorite: 'star', favorites: 'star', favourites: 'star'
  };

  // Text-glyph "icons" the apps used in place of real ones.
  const BY_GLYPH = { '×': 'close', '✕': 'close', 'X': 'close', '★': 'star', '☆': 'star', '▶': 'play', '↻': 'refresh', '⟳': 'refresh', '⌁': 'folder', '+': 'add', '▦': 'apps', '☷': 'list', '⇄': 'swap', '⇆': 'swap', '⌕': 'search', '←': 'chevron-left', '→': 'chevron-right' };

  const CANDIDATES = '[data-cd-ui-button], .media-chip, .kfv-chip, .gaming-toggle, .cf-btn';
  // Regions whose controls keep their own look.
  const SKIP_WITHIN = '#cf-header, .cf-header, .maplibregl-ctrl, .mapboxgl-ctrl';
  // Clickable cards: the card itself gets no icon, buttons inside it can.
  const SKIP_SELF = '.cf-card, .kh-category-card, .tr-phrase-card, .media-resume-card, .media-card, .bw-tile, .bw-seg, .bw-chip-open, .bw-text, ' +
    '.med20-priority, .med20-cabcde-step, .med20-protocol-card, .ft3-tool-card, .kfv-book-card, .gaming-game-card, ' +
    // The Knowledge editor's own controls: their + and ✕ are part of the text, as on the community site.
    '.kem-add, .kem-module-add, .kem-field-remove, .kem-mod-tool, .kem-tool';
  const FILLED_GLYPHS = new Set(['★']);

  function labelOf(el) {
    const clone = el.cloneNode(true);
    clone.querySelectorAll('[aria-hidden="true"], svg, img').forEach((n) => n.remove());
    return (clone.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function pick(el, label) {
    if (el.id && BY_ID[el.id]) return BY_ID[el.id];
    const filter = (el.dataset.filter || '').toLowerCase();
    if (filter && BY_FILTER[filter]) return BY_FILTER[filter];
    const glyph = (el.textContent || '').trim();
    if (glyph.length === 1 && BY_GLYPH[glyph]) return BY_GLYPH[glyph];
    const hidden = el.querySelector('.media-icon');
    const text = (label || el.getAttribute('aria-label') || el.title || '').toLowerCase();
    for (const [re, name] of BY_LABEL) if (re.test(text)) return name;
    if (hidden && BY_GLYPH[(hidden.textContent || '').trim()]) return BY_GLYPH[hidden.textContent.trim()];
    return '';
  }

  function decorate(el) {
    if (el.matches(SKIP_SELF) || el.closest(SKIP_WITHIN) || el.closest('[data-rf-no-icons]')) return;
    if (el.querySelector('svg, img')) return;
    const glyph = (el.textContent || '').trim();
    const isGlyph = glyph.length === 1 && Boolean(BY_GLYPH[glyph]);
    if (isGlyph) {
      // Glyph toggles (☆/★) change their character; mirror that as a state.
      if (FILLED_GLYPHS.has(glyph)) el.dataset.rfOn = '1'; else delete el.dataset.rfOn;
    }
    if (el.dataset.cdIcon && !isGlyph) { el.dataset.rfIcon = '1'; return; }
    const label = labelOf(el);
    const name = pick(el, label);
    if (!name) return;
    if (el.dataset.cdIcon !== name) el.dataset.cdIcon = name;
    el.dataset.rfIcon = '1';
    if (isGlyph) el.dataset.rfGlyph = '1';
    if (!label || isGlyph) el.dataset.cdIconOnly = '1';
  }

  // App icons on Home tiles and in the Apps menu, keyed by app. Two apps
  // shipped with borrowed icons (File exchange: media, Web browser: open).
  const APP_ICONS = { transfer: 'exchange', webbrowser: 'web' };
  function fixAppIcons(root) {
    for (const [app, icon] of Object.entries(APP_ICONS)) {
      root.querySelectorAll(`[data-home-id="${app}"] .cf-badge[data-cd-icon], a[data-cd-icon][href*="/${app}/"]`)
        .forEach((el) => { if (el.dataset.cdIcon !== icon) el.dataset.cdIcon = icon; });
    }
  }

  // Section tabs: an icon per destination, by label (EN/DE).
  const TABS = '.med20-tabs > button';
  const BY_TAB = [
    [/dashboard|übersicht/, 'overview'], [/body map|körper/, 'medical'], [/protocols?|protokoll/, 'list'],
    [/visuals?|grafik|bilder/, 'image'], [/library|bibliothek/, 'library']
  ];
  function decorateTab(el) {
    if (el.querySelector('svg, img')) return;
    const text = labelOf(el).toLowerCase();
    for (const [re, name] of BY_TAB) {
      if (re.test(text)) { if (el.dataset.cdIcon !== name) el.dataset.cdIcon = name; el.dataset.rfIcon = '1'; return; }
    }
  }

  // Medical emergency cards: an icon per protocol instead of letters and symbols.
  const MED = '.med20-priority-icon, .med20-card-icon';
  const BY_PROTOCOL = {
    cpr: 'medical', bleeding: 'droplet', anaphylaxis: 'syringe', sepsis: 'thermometer', airway: 'wind', asthma: 'wind',
    shock: 'activity', burns: 'flame', trauma: 'bandage', childbirth: 'baby', pregnancy: 'baby', io: 'syringe', cabcde: 'list', xabcde: 'list'
  };
  function decorateMedical(el) {
    const id = (el.closest('[data-open-protocol]') || {}).dataset?.openProtocol;
    const name = id && BY_PROTOCOL[id];
    if (!name) return;
    if (el.dataset.cdIcon !== name) el.dataset.cdIcon = name;
    el.dataset.rfIcon = '1';
    el.dataset.rfGlyph = '1';
  }

  // Status dropdowns ("Status" on every page) open with a pulse icon;
  // Knowledge's "Quick access" menu gets a bolt instead.
  function decorateStatus(el) {
    if (el.querySelector('svg, img')) return;
    const name = /quick access|schnellzugriff/.test(labelOf(el).toLowerCase()) ? 'zap' : 'activity';
    if (el.dataset.cdIcon !== name) el.dataset.cdIcon = name;
    el.dataset.rfIcon = '1';
  }

  // Empty states: one icon per app above the message.
  const EMPTY = {
    '.notes-empty': 'notes', '.transfer-empty': 'folder', '.media-empty': 'media', '.tr-history-empty': 'history',
    '.vault-empty-state': 'vault', '.ft3-empty': 'tools', '.ask-source-empty': 'library', '.map-waypoint-empty': 'pin',
    '.med20-empty-state': 'search', '.mesh-empty': 'mesh'
  };
  const EMPTY_SEL = Object.keys(EMPTY).join(', ');
  function decorateEmpty(el) {
    if (el.dataset.rfEmpty || el.querySelector('svg, img, [class*="icon"]')) return;
    for (const [sel, name] of Object.entries(EMPTY)) {
      if (el.matches(sel)) { el.dataset.cdIcon = name; el.dataset.rfEmpty = '1'; return; }
    }
  }

  // Sidebar navigation: the shared icon set replaces each app's own drawings.
  const SIDE = '.media-side-item, .gaming-nav-item, .transfer-settings-sidebar-v2 [id^="transfer-tab-"], ' +
    '.settings-sidebar-v3 nav button, .cd-platform-sidebar button, .ft3-category-button';
  const BY_SIDE = [
    [/overview|übersicht/, 'overview'], [/movies|filme/, 'film'], [/series|serien/, 'tv'], [/photos|fotos|bilder/, 'image'],
    [/music|musik/, 'music'], [/recordings|aufnahmen/, 'mic'], [/favou?rites|favoriten/, 'star'], [/all tools|alle werkzeuge/, 'apps'],
    [/usb import|usb-import/, 'usb'], [/usb export|usb-export/, 'export'], [/inbox|eingang/, 'folder'], [/hotspot/, 'hotspot'],
    [/setup|einrichtung/, 'settings'], [/activity|aktivität/, 'activity'], [/library|bibliothek/, 'library'],
    [/power|energie|radios|funk/, 'power'], [/services|dienste/, 'services'], [/display|anzeige|bildschirm/, 'display'],
    [/audio|ton/, 'speaker'], [/appearance|darstellung|aussehen/, 'appearance'], [/input|eingabe/, 'keyboard'],
    [/maintenance|wartung/, 'maintenance'], [/operations|betrieb/, 'activity'], [/backup|sicherung/, 'backup'],
    [/releases|versionen/, 'history'], [/routes|routen/, 'map'], [/quality|qualität/, 'check'], [/assets/, 'folder'],
    [/build tools|build/, 'tools'], [/navigation/, 'navigation'], [/measurement|messen|messung/, 'ruler'],
    [/medical|medizin/, 'medical'], [/survival|überleben/, 'tent'], [/communications?|kommunikation/, 'comms'],
    [/electrical|elektrik|strom/, 'zap'], [/water|wasser/, 'droplet'], [/weather|wetter/, 'wind'], [/time|zeit|timer/, 'timer']
  ];
  // The icon is painted onto the item's existing leading icon slot (CSS),
  // so the sidebars keep their own ::before markers for the active item.
  function decorateSide(el) {
    const slot = el.firstElementChild;
    if (!slot || !slot.matches('svg, [data-cds-leading], .media-side-glyph, .gaming-nav-icon')) return;
    const text = labelOf(el).toLowerCase();
    for (const [re, name] of BY_SIDE) {
      if (re.test(text)) { if (el.dataset.rfSideIcon !== name) el.dataset.rfSideIcon = name; return; }
    }
  }

  // Decorative glyph art (File exchange drop zone "⇧") becomes a real icon.
  const ART = { '.transfer-drop-icon': 'upload', '.media-source-icon': 'folder', '.notes-empty-icon': 'edit' };
  const ART_SEL = Object.keys(ART).join(', ');
  function decorateArt(el) {
    for (const [sel, name] of Object.entries(ART)) {
      if (el.matches(sel)) { if (el.dataset.cdIcon !== name) el.dataset.cdIcon = name; el.dataset.rfGlyph = '1'; return; }
    }
  }

  // Knowledge category cards: the sidebar's line icon for the same category
  // replaces the illustrated art, so cards and sidebar match.
  function decorateKhVisual(visual) {
    const card = visual.closest('[data-route]');
    const route = card && card.dataset.route;
    const use = route && document.querySelector(`.kh-nav-item[data-route="${route}"] use`);
    if (!use) return;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'kh-icon cd-kh-icon');
    svg.setAttribute('aria-hidden', 'true');
    const ref = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    ref.setAttribute('href', use.getAttribute('href'));
    svg.appendChild(ref);
    visual.appendChild(svg);
    visual.dataset.rfArt = '1';
  }

  function scan(root) {
    if (!root || !root.querySelectorAll) return;
    const badges = '.media-readonly,.media-live-badge,.tr-status-pill,.terminal-pill,.gaming-status-pill,.med20-badge,.cf-badge';
    if (root.matches?.(badges)) root.classList.add('bothy-status-badge');
    root.querySelectorAll(badges).forEach(el => el.classList.add('bothy-status-badge'));

    if (root.matches && root.matches(CANDIDATES)) decorate(root);
    root.querySelectorAll(CANDIDATES).forEach(decorate);
    root.querySelectorAll(TABS).forEach(decorateTab);
    root.querySelectorAll(MED).forEach(decorateMedical);
    root.querySelectorAll('details.case-disclosure > summary').forEach(decorateStatus);
    root.querySelectorAll(EMPTY_SEL).forEach(decorateEmpty);
    root.querySelectorAll(SIDE).forEach(decorateSide);
    root.querySelectorAll(ART_SEL).forEach(decorateArt);
    root.querySelectorAll('.kh-category-visual:not([data-rf-art])').forEach(decorateKhVisual);
    fixAppIcons(root);
  }

  // Browser tab titles follow the interface language ("Medien · Bothy").
  // Only plain "<App> · Bothy" titles are touched; apps that build their
  // own titles (Knowledge) keep them.
  const TITLES = {
    '/media/': ['Media', 'Medien'], '/gaming/': ['Games', 'Spiele'], '/radio/': ['Radio', 'Radio'], '/transfer/': ['Files', 'Dateien'],
    '/tools/': ['Tools', 'Werkzeuge'], '/ops/': ['Notes', 'Notizen'], '/kiwix/': ['Library', 'Bibliothek'],
    '/system/': ['System', 'System'], '/webbrowser/': ['Browser', 'Browser'], '/medical/': ['Medical', 'Medizin'],
    '/mesh/': ['Mesh', 'Mesh'], '/terminal/': ['Terminal', 'Terminal'], '/translate/': ['Translate', 'Übersetzen'],
    '/vault/': ['Vault', 'Tresor'], '/settings/': ['Settings', 'Einstellungen'], '/maps/': ['Maps', 'Karten'],
    '/ask/': ['Ask AI', 'KI fragen']
  };
  function syncTitle() {
    const entry = Object.entries(TITLES).find(([path]) => location.pathname.startsWith(path));
    if (!entry) return;
    const names = entry[1];
    if (!names.some((n) => document.title === `${n} · Bothy`)) return;
    const want = `${names[(document.documentElement.lang || '').startsWith('de') ? 1 : 0]} · Bothy`;
    if (document.title !== want) document.title = want;
  }

  // Sidebar apps (Knowledge, Notes, Tools, Settings, System) carried their
  // title inside the sidebar card. They get the same page header as every
  // other app: the title on the page, above sidebar and content. The text
  // mirrors the sidebar title, which the apps translate (EN/DE).
  const SIDE_APPS = 'main.kh-app, main.notes-shell, main.ft3-shell, main.settings-shell, main.cd-platform-shell';
  const SIDE_TITLE = '[data-case-side-head] h1, .notes-sidebar-head h1';
  function pageHeader() {
    const main = document.querySelector(SIDE_APPS);
    const src = main && main.querySelector(SIDE_TITLE);
    if (!src) return;
    let head = main.querySelector(':scope > .cd-page-header');
    if (!head) {
      head = document.createElement('header');
      head.className = 'cd-page-header';
      head.appendChild(document.createElement('h1'));
      main.prepend(head);
      document.documentElement.dataset.cdPageHeader = '1';
    }
    const text = (src.textContent || '').trim();
    const h1 = head.firstElementChild;
    if (text && h1.textContent !== text) h1.textContent = text;
  }

  // Page-wide actions sit in the title row. A button is shown there as a copy
  // that clicks the original, so the app's own handlers, state and re-renders
  // keep working; the original stays in place, visually hidden. Controls that
  // are not plain buttons (a search form, a dropdown) are moved instead.
  const HEAD_ACTIONS = [
    { path: '/knowledge/', row: 'main.kh-app > .cd-page-header', copy: ['#khReading', '#khCommunity', '#khEditToggle', '#khHomeButton', '#khTextSize'], move: ['.kh-hero > details.kh-quick-panel'] },
    { path: '/tools/', row: 'main.ft3-shell > .cd-page-header', copy: ['#ft3ResetFavorites'] },
    { path: '/ops/', row: 'main.notes-shell > .cd-page-header', copy: ['#pinFilter', '#newNote'], label: ['#pinFilter', '#newNote'] },
    { path: '/settings/', row: 'main.settings-shell > .cd-page-header', copy: ['#lockSettings'] },
    { path: '/system/', row: 'main.cd-platform-shell > .cd-page-header', copy: ['#platformRefresh'] },
    { path: '/terminal/', row: 'main.terminal-shell > .terminal-intro', copy: ['#interruptBtn', '#clearBtn', '#logoutBtn', '#reconnectBtn'] },
    { path: '/webbrowser/', row: '#browserApp > .browser-start', copy: ['#browserAddBookmark'] },
    { path: '/kiwix/', row: '.kfv-hero', move: ['#kiwixSearchForm'] },
    { path: '/gaming/', row: '.gaming-hero', into: '.gaming-hero-actions', copy: ['#refreshLibraryBtn'] }
  ];
  const copies = [];
  // Hidden by the app itself; a container hidden by the design (an emptied
  // toolbar) does not count.
  function shown(el) { return el.isConnected && !el.closest('[hidden]') && getComputedStyle(el).display !== 'none'; }
  function syncCopy(c) {
    const html = c.src.outerHTML;
    if (html !== c.html) {
      c.html = html;
      const fresh = c.src.cloneNode(true);
      fresh.removeAttribute('data-cd-promoted');
      [fresh, ...fresh.querySelectorAll('[id]')].forEach((n) => n.removeAttribute('id'));
      fresh.type = 'button';
      fresh.dataset.cdCopy = '1';
      fresh.dataset.cdCopyOf = c.sel;
      // Some apps strip icon attributes from their own buttons; the copy keeps its icon regardless.
      const srcId = c.sel.replace(/^#/, '');
      if (!fresh.dataset.cdIcon && BY_ID[srcId]) { fresh.dataset.cdIcon = BY_ID[srcId]; fresh.dataset.rfIcon = '1'; }
      // One button style in every title row: the standard outlined button.
      fresh.removeAttribute('data-cd-variant');
      fresh.removeAttribute('data-cd-ui-nav-item');
      fresh.dataset.cdUiButton = '1';
      // An icon alone would be unclear in the title row: show its name too.
      if (c.label) {
        const name = c.src.getAttribute('aria-label') || c.src.title;
        if (name) { const s = document.createElement('span'); s.textContent = name; fresh.appendChild(s); fresh.dataset.cdLabelled = '1'; fresh.removeAttribute('data-cd-icon-only'); }
      }
      fresh.addEventListener('click', (e) => { e.preventDefault(); c.src.click(); });
      if (c.el) c.el.replaceWith(fresh);
      c.el = fresh;
    }
    c.el.hidden = !shown(c.src);
  }
  function headActions() {
    const cfg = HEAD_ACTIONS.find((h) => location.pathname.startsWith(h.path));
    if (!cfg) return;
    const row = document.querySelector(cfg.row);
    if (!row) return;
    let box = cfg.into ? row.querySelector(cfg.into) : row.querySelector(':scope > .cd-head-actions');
    if (!box) {
      box = document.createElement('div');
      box.className = 'cd-head-actions';
      const status = row.querySelector(':scope > details.case-disclosure');
      row.insertBefore(box, status);
    }
    box.classList.add('cd-head-actions');
    document.documentElement.dataset.cdHeadActions = '1';
    (cfg.copy || []).forEach((sel, i) => {
      const src = document.querySelector(sel + ':not([data-cd-copy])');
      if (!src) return;
      // Give the original its icon first, so the copy never starts without it.
      if (src.matches(CANDIDATES)) decorate(src);
      let c = copies.find((x) => x.sel === sel);
      if (!c) { c = { sel, src, label: (cfg.label || []).includes(sel) }; copies.push(c); syncCopy(c); box.insertBefore(c.el, box.children[i] || null); }
      else if (c.src !== src) { c.src = src; c.html = null; syncCopy(c); }
      src.dataset.cdPromoted = '1';
    });
    (cfg.move || []).forEach((sel) => {
      // A moved control leaves with its old container when the app re-renders.
      box.querySelectorAll(':scope > [data-cd-moved]').forEach((m) => { if (m.cdOrigin && !m.cdOrigin.isConnected) m.remove(); });
      const el = document.querySelector(sel);
      if (!el || el.closest('.cd-head-actions')) return;
      el.cdOrigin = el.parentElement;
      el.dataset.cdMoved = '1';
      box.appendChild(el);
    });
    if (cfg.status && !row.querySelector(':scope > .cd-head-status')) {
      const items = row.querySelector(cfg.status);
      if (items) {
        const d = document.createElement('details');
        d.className = 'case-disclosure cd-head-status';
        const s = document.createElement('summary');
        s.dataset.cdIcon = 'activity';
        s.dataset.rfIcon = '1';
        s.textContent = 'Status';
        // The shared popover script picks this up like every other Status dropdown.
        const body = document.createElement('div');
        body.className = 'case-disclosure-body cd-head-status-body';
        body.appendChild(items);
        d.append(s, body);
        row.appendChild(d);
      }
    }
  }

  // Compact layouts: small pieces join the row next to them instead of taking
  // a row of their own. Moving keeps the app's references and handlers; apps
  // that re-render a container simply get the piece moved again.
  const RELOCATE = [
    { path: '/knowledge/', sel: '.kh-hero .kh-stat-row', into: '.kh-section-block > .kh-section-heading' },
    { path: '/kiwix/', sel: '#kiwixCatalogNote', into: '.kfv-system > .case-disclosure-body' },
    { path: '/translate/', sel: '.tr-workbench-head > #routeIndicator', into: '.tr-language-bar' },
    { path: '/translate/', sel: '.tr-workbench-head > #translateButton', into: '.tr-language-bar' }
  ];
  function relocate() {
    RELOCATE.forEach((r) => {
      if (!location.pathname.startsWith(r.path)) return;
      const el = document.querySelector(r.sel);
      const box = el && document.querySelector(r.into);
      if (!box || box.contains(el)) return;
      box.insertBefore(el, (r.before && box.querySelector(r.before)) || null);
    });
  }

  // Standard title row: title, then Status, then (on the right) search and
  // actions, with the one main button last. Status shows a dot, one state
  // word and at most one key figure; loose badges and stat tiles move into
  // its dropdown. Existing Status dropdowns are moved next to the title;
  // pages without one get a new one, which the shared popover script adopts.
  const WORDS = {
    empty: ['No offline books', 'Keine Offline-Bücher'], noModel: ['No AI model', 'Kein KI-Modell'], ready: ['Ready', 'Bereit'], attention: ['Attention', 'Achtung'], error: ['Error', 'Fehler'], online: ['Online', 'Online'],
    offline: ['Offline', 'Offline'], connected: ['Connected', 'Verbunden'], disconnected: ['Disconnected', 'Getrennt'],
    locked: ['Locked', 'Gesperrt'], unlocked: ['Unlocked', 'Entsperrt'], open: ['Open', 'Offen'], idle: ['Idle', 'Leerlauf'],
    playing: ['Playing', 'Läuft'], readonly: ['Read only', 'Nur lesen'], checking: ['Checking', 'Prüfe']
  };
  const FIG = {
    books: ['books', 'Bücher', 'book', 'Buch'], sources: ['sources', 'Quellen', 'source', 'Quelle'], categories: ['categories', 'Kategorien', 'category', 'Kategorie'], games: ['games', 'Spiele', 'game', 'Spiel'], free: ['free', 'frei']
  };
  const $ = (s) => document.querySelector(s);
  const txt = (s) => (($(s) || {}).textContent || '').trim();
  const num = (s) => (txt(s).match(/\d+/) || [''])[0];
  const fig = (n, key) => (n ? `${n} ${FIG[key][(isDe() ? 1 : 0) + (n === '1' ? 2 : 0)]}` : '');
  function isDe() { return (document.documentElement.lang || '').toLowerCase().startsWith('de'); }
  const STATUS = [
    { path: '/', exact: true, row: '.case-home-hero', status: ':scope > details.case-disclosure',
      state: () => { const l = ($('[data-home-health-summary]') || {}).dataset?.level || 'ok'; return l === 'attention' ? ['attention', 'warn'] : /crit|error|fail/.test(l) ? ['error', 'bad'] : ['ready', 'ok']; } },
    { path: '/ask/', row: '.ask-hero', status: '.case-ask-utilities > details.cf-system',
      state: () => {
        const state = document.getElementById('modelStatus')?.dataset.askState || 'checking';
        return [state, state === 'ready' ? 'ok' : state === 'offline' ? 'bad' : 'off'];
      } },
    { path: '/mesh/', row: '.mesh-hero', lift: ['.mesh-actions'], status: 'details.mesh-system',
      state: () => (/^(connected|verbunden)/i.test(txt('#statusConnection')) && !/off/i.test(txt('#statusApi')) ? ['connected', 'ok'] : ['disconnected', 'bad']) },
    { path: '/translate/', row: '.tr-hero', lift: ['.tr-hero-actions'], status: 'details.tr-engine',
      state: () => { const p = $('#enginePill'); return p && p.classList.contains('is-online') ? ['ready', 'ok'] : /check|prüf/i.test(txt('#enginePillText')) ? ['checking', 'off'] : ['offline', 'bad']; } },
    { path: '/terminal/', row: 'main.terminal-shell > .terminal-intro', into: ['.terminal-summary'],
      state: () => { const s = txt('#sessionText'); return /lock|gesperrt/i.test(s) ? ['locked', 'off'] : /open|activ|connect|offen|aktiv/i.test(s) ? ['open', 'ok'] : ['checking', 'off']; } },
    { path: '/kiwix/', row: '.kfv-hero', status: 'details.kfv-system',
      state: () => {
        const catalog = document.getElementById('bookGrid')?.dataset.catalog;
        if (!catalog) return ['checking', 'off'];
        if (catalog === 'error') return ['error', 'bad'];
        if (catalog === 'empty') return ['empty', 'off'];
        const online = /^online$/i.test(txt('[data-kfv-native]'));
        return [online ? 'online' : 'offline', online ? 'ok' : 'bad', fig(num('[data-kfv-count]'), 'books')];
      } },
    { path: '/media/', row: '.media-hero', lift: ['.media-hero-actions'], into: ['#mediaLiveBadge'], status: 'details.media-telemetry',
      state: () => (($('#mediaLiveBadge') || { classList: { contains: () => false } }).classList.contains('online') ? ['online', 'ok'] : ['offline', 'bad']) },
    { path: '/medical/', row: '.med20-hero', into: ['.med20-eyebrow-row'],
      state: () => ['ready', 'ok', fig(num('[data-ui="sourceBadge"]'), 'sources')] },
    { path: '/knowledge/', row: 'main.kh-app > .cd-page-header', into: ['#khStatusPanel'],
      // The page fills the panel once its content is loaded.
      state: () => { const n = ($('#khStatusPanel') || {}).dataset?.categories; return [n ? 'ready' : 'checking', n ? 'ok' : 'off', fig(n, 'categories')]; } },
    { path: '/transfer/', row: 'section.transfer-command', into: ['#transferApiBadge', '.transfer-storage-ring', '.transfer-access-copy', 'main.transfer-shell [data-case-side-foot]'],
      state: () => { const s = ($('#transferApiBadge') || {}).dataset?.cdState || ''; const free = txt('#transferStorage'); return [/ready|ok/.test(s) ? 'ready' : s ? 'error' : 'checking', /ready|ok/.test(s) ? 'ok' : s ? 'bad' : 'off', free ? `${free} ${FIG.free[isDe() ? 1 : 0]}` : '']; } },
    { path: '/gaming/', row: '.gaming-hero', into: ['.gaming-hero-stats'],
      state: () => { const s = ($('#heroSessionState') || {}).dataset?.state || 'idle'; return [s === 'idle' ? 'idle' : 'playing', s === 'idle' ? 'off' : 'ok', fig(num('#heroGameCount'), 'games')]; } },
    { path: '/settings/', row: 'main.settings-shell > .cd-page-header', into: ['#settingsAuthStrip'],
      state: () => (document.body.dataset.settingsUnlocked ? ['unlocked', 'ok'] : ['locked', 'off']) },
    { path: '/system/', row: 'main.cd-platform-shell > .cd-page-header', into: ['#platformLocalBadge'],
      state: () => (/read|lan|lesen/i.test(txt('#platformLocalBadge')) ? ['readonly', 'off'] : ['ready', 'ok']) },
    { path: '/webbrowser/', row: '#browserApp > .browser-start', into: ['#bwPillInfo'],
      // The page keeps the word, level and extra (where websites open) on #bwPillInfo.
      state: () => { const d = ($('#bwPillInfo') || {}).dataset || {}; return [WORDS[d.word] ? d.word : 'checking', d.level || 'off', d.extra || '']; } }
  ];
  function statusRow() {
    const cfg = STATUS.find((s) => (s.exact ? location.pathname === s.path : location.pathname.startsWith(s.path)));
    if (!cfg) return;
    const row = $(cfg.row);
    const h1 = row && row.querySelector('h1');
    if (!h1) return;
    row.dataset.cdStdRow = '1';
    document.documentElement.dataset.cdStdRows = '1';
    let title = h1;
    while (title.parentElement !== row) title = title.parentElement;
    title.dataset.cdSlot = 'title';
    // Action groups nested in the title block become row items of their own.
    (cfg.lift || []).forEach((s) => { const g = title.querySelector(s); if (g) row.appendChild(g); });
    let det = row.querySelector(':scope > [data-cd-slot="status"]') ||
      (cfg.status ? row.querySelector(cfg.status) : row.querySelector(':scope > details.cd-head-status'));
    // A page's own Status may be built after this runs: wait for it.
    if (!det && cfg.status) return;
    if (!det) {
      det = document.createElement('details');
      det.className = 'case-disclosure cd-head-status';
      const sum = document.createElement('summary');
      const body = document.createElement('div');
      body.className = 'case-disclosure-body cd-head-status-body';
      det.append(sum, body);
    }
    if (title.nextElementSibling !== det) title.after(det);
    det.dataset.cdSlot = 'status';
    const body = det.querySelector(':scope > .case-disclosure-body') || det.lastElementChild;
    (cfg.into || []).forEach((s) => { const el = document.querySelector(s); if (el && !det.contains(el)) body.appendChild(el); });
    const sum = det.querySelector(':scope > summary');
    sum.dataset.cdStatus = '1';
    let label = sum.querySelector(':scope > .cd-st');
    if (!label) { label = document.createElement('span'); label.className = 'cd-st'; sum.appendChild(label); }
    const [word, level, extra] = cfg.state(cfg);
    const html = `<i class="cd-st-dot" data-level="${level}"></i><span>${WORDS[word][isDe() ? 1 : 0]}</span>${extra ? `<span class="cd-st-extra">· ${extra}</span>` : ''}`;
    if (label.innerHTML !== html) label.innerHTML = html;
    sum.setAttribute('aria-label', `Status: ${label.textContent}`);
  }

  // German text the System and Settings apps never translated. Text nodes are
  // swapped both ways, so switching back to English restores the original.
  const LEFTOVER_DE = {
    'Refresh registry': 'Verzeichnis aktualisieren', 'registered pages': 'registrierte Seiten', 'Header': 'Kopfzeile',
    'canonical contract': 'verbindliche Vorlage', 'managed + rollback': 'verwaltet, mit Rücknahme', 'Atomic deploy': 'Sichere Umschaltung',
    'directory exchange': 'Verzeichniswechsel', 'Web manifest': 'Web-Manifest',
    'Controls locked': 'Steuerung gesperrt', 'Remote PIN required': 'PIN für entfernte Geräte nötig', 'Live status': 'Live-Status',
    'Throttle': 'Drosselung', 'Last action': 'Letzte Aktion', 'Power drift': 'Spannungsabweichung',
    'Advanced recovery options': 'Erweiterte Wiederherstellung', 'Field recovery': 'Wiederherstellung im Feld',
    'Offline recovery kit': 'Offline-Wiederherstellungspaket',
    'Build one portable archive containing a fresh verified core backup, release packages, rollback inventory, the web manifest and emergency instructions.':
      'Erstellt ein tragbares Archiv mit einem frisch geprüften Kern-Backup, Versionspaketen, Rücknahme-Inventar, dem Web-Manifest und Notfallanleitungen.',
    'Release packages': 'Versionspakete', 'Web release': 'Web-Version', 'Latest kit': 'Letztes Paket', 'Rollback helpers': 'Rücknahme-Helfer',
    'Kit destination': 'Speicherort', 'Include private state backup': 'Privaten Zustand einschließen',
    'Add browser-local notes and application state. Leave off for a smaller core-only kit.': 'Fügt Notizen und App-Zustand aus dem Browser hinzu. Aus lassen für ein kleineres Kern-Paket.',
    'Recovery kits are not independently encrypted. Keep the drive physically controlled.': 'Wiederherstellungspakete sind nicht eigens verschlüsselt. Das Laufwerk sicher verwahren.',
    'Create recovery kit': 'Paket erstellen', 'Verify latest': 'Letztes prüfen', 'No recovery kit has been created.': 'Noch kein Wiederherstellungspaket erstellt.',
    'Radio settings': 'Funkeinstellungen', 'Meshtastic device control': 'Meshtastic-Gerätesteuerung',
    'No user text messages yet.': 'Noch keine Textnachrichten.',
    'Protected controls': 'Geschützte Steuerung', 'Enter the Bothy Settings administrator PIN.': 'Administrator-PIN für die Einstellungen eingeben.'
  };
  const LEFTOVER_EN = Object.fromEntries(Object.entries(LEFTOVER_DE).map(([en, de]) => [de, en]));
  function translateLeftovers(de) {
    if (!/^\/(system|settings|mesh)\//.test(location.pathname)) return;
    const map = de ? LEFTOVER_DE : LEFTOVER_EN;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      const t = n.textContent.trim();
      if (t && map[t] && !n.parentElement.closest('#cf-header, script, style')) n.textContent = n.textContent.replace(t, map[t]);
    }
  }

  // Cleaner cards: each fact once, in one quiet line. Apps re-render their
  // cards, so this runs again on every change; text it wrote is recognised
  // and left alone.
  const LANG_NAMES = { ENG: ['English', 'Englisch'], DEU: ['German', 'Deutsch'], FRA: ['French', 'Französisch'], SPA: ['Spanish', 'Spanisch'] };
  function setText(el, text) { if (el && el.textContent !== text) el.textContent = text; }
  const LOAD_WAIT = 8000;  // ms: how long an empty field on Settings counts as still loading
  function changedCards(selector, roots) {
    if (!roots) return document.querySelectorAll(selector);
    const cards = new Set();
    for (const root of roots) {
      const card = root.closest?.(selector);
      if (card) cards.add(card);
      root.querySelectorAll(selector).forEach(item => cards.add(item));
    }
    return cards;
  }
  function decorateCards(roots) {
    const de = isDe();
    const locale = de ? 'de-DE' : 'en-GB';
    // Library: "363,797 articles · 2.1 GB · English · Nov 2025" and one category chip.
    changedCards('.kfv-book-card', roots).forEach((card) => {
      const tags = [...card.querySelectorAll(':scope > .kfv-book-meta > .kfv-tag')].map((t) => t.textContent.trim());
      const notes = card.querySelectorAll(':scope > .kfv-file-note');
      if (tags.length < 4) return;
      const count = Number(((notes[1] || {}).textContent || '').replace(/\D/g, ''));
      const date = new Date(tags[3]);
      const lang = LANG_NAMES[tags[1]] ? LANG_NAMES[tags[1]][de ? 1 : 0] : tags[1];
      // Document collections report a single article; that count says nothing.
      const parts = [
        count > 1 ? `${count.toLocaleString(locale)} ${de ? 'Artikel' : 'articles'}` : '',
        tags[2], lang,
        Number.isNaN(date.getTime()) ? tags[3] : date.toLocaleDateString(locale, { month: 'short', year: 'numeric' })
      ].filter(Boolean);
      let meta = card.querySelector(':scope > .cd-book-meta');
      if (!meta) { meta = document.createElement('span'); meta.className = 'cd-book-meta'; card.appendChild(meta); }
      setText(meta, parts.join(' · '));
      let chip = card.querySelector(':scope > .cd-book-chip');
      if (!chip) { chip = document.createElement('span'); chip.className = 'cd-book-chip'; card.appendChild(chip); }
      const filter = document.querySelector(`#categoryFilters [data-cat="${CSS.escape(tags[0])}"]`);
      setText(chip, filter ? filter.textContent.trim() : tags[0].charAt(0).toUpperCase() + tags[0].slice(1));
      card.dataset.cdBook = '1';
    });
    // Media: no year in the title when it is in the details, no repeated
    // format, size in the details line, and a plain action word.
    changedCards('.media-card', roots).forEach((card) => {
      const h = card.querySelector('.media-card-body > h3');
      const sub = card.querySelector('.media-card-sub');
      const foot = card.querySelector('.media-card-foot');
      if (!h || !sub || !foot) return;
      const spans = [...sub.querySelectorAll(':scope > span')];
      const year = spans.find((s) => /^\d{4}$/.test(s.textContent.trim()));
      if (year) setText(h, h.textContent.replace(new RegExp(`\\s*\\(${year.textContent.trim()}\\)\\s*$`), ''));
      const format = (card.querySelector('.media-format-badge') || {}).textContent;
      spans.forEach((s) => { if (format && s.textContent.trim() === format.trim()) { s.dataset.cdDup = '1'; if (s.previousElementSibling && s.previousElementSibling.tagName === 'I') s.previousElementSibling.dataset.cdDup = '1'; } });
      const size = foot.querySelector(':scope > span');
      if (size) { const sep = document.createElement('i'); sub.append(sep, size); }
      const act = foot.querySelector(':scope > strong');
      if (act && /^(Try playback|Wiedergabe versuchen)$/.test(act.textContent.trim())) setText(act, de ? 'Abspielen' : 'Play');
    });
    // Home: "Running" on every service card says nothing; only a problem is shown.
    document.querySelectorAll('.case-home [data-home-card-state]').forEach((s) => {
      const t = s.textContent.trim();
      const state = /^(Running|Läuft)$/.test(t) ? 'ok' : /^(Error|Fehler|Failed)$/i.test(t) ? 'bad'
        : /^(Not running|Nicht aktiv|Off|Aus|Unknown|Unbekannt)$/.test(t) ? 'warn' : '';
      if ((s.dataset.cdState || '') !== state) { if (state) s.dataset.cdState = state; else delete s.dataset.cdState; }
    });
    // Tools: the tool's name is in the header; the panel below does not repeat it.
    const toolTitle = (document.getElementById('ft3ToolTitle') || {}).textContent;
    document.querySelectorAll('.ft3-panel-head h3').forEach((h) => {
      const dup = Boolean(toolTitle) && h.textContent.trim() === toolTitle.trim();
      if (dup !== Boolean(h.dataset.cdDup)) { if (dup) h.dataset.cdDup = '1'; else delete h.dataset.cdDup; }
    });
    // Notes: the empty list pointed to a "+" button that is now "New note".
    document.querySelectorAll('.notes-empty-inline > span').forEach((s) => {
      if (/^(Create one with \+\.|Mit \+ eine Notiz erstellen\.)$/.test(s.textContent.trim())) s.dataset.cdDup = '1'; else delete s.dataset.cdDup;
    });
    // Medical: the source disclaimer is a footnote, not one of the four panels.
    document.querySelectorAll('.med20-modal-grid > .med20-modal-section').forEach((sec) => {
      const h = sec.querySelector(':scope > h3');
      if (h && /^(Source status reflects|Der Quelle)/.test(h.textContent.trim())) sec.dataset.cdFootnote = '1';
    });
    // Media: an empty category says so (the whole library is not empty).
    const mediaEmpty = document.getElementById('emptyTitle');
    const activeSide = document.querySelector('.media-side-item[aria-current="page"]');
    const allSide = document.querySelector('.media-side-item[data-side-filter="all"]');
    if (mediaEmpty && activeSide && allSide) {
      const total = Number((allSide.textContent.match(/(\d+)\s*$/) || [0, 0])[1]);
      const filter = activeSide.dataset.sideFilter;
      const names = { movie: ['films', 'Filme'], series: ['series', 'Serien'], photo: ['photos', 'Fotos'], photos: ['photos', 'Fotos'], audio: ['music', 'Musik'], music: ['music', 'Musik'], recording: ['recordings', 'Aufnahmen'], recordings: ['recordings', 'Aufnahmen'], favorite: ['favourites', 'Favoriten'], favorites: ['favourites', 'Favoriten'] };
      if (filter !== 'all' && total > 0) {
        const label = names[filter] || [activeSide.textContent.replace(/\d+\s*$/, '').trim().toLowerCase(), activeSide.textContent.replace(/\d+\s*$/, '').trim()];
        const text = de ? `Noch keine ${label[1]}` : `No ${label[0]} yet`;
        if (mediaEmpty.textContent !== text) { if (!mediaEmpty.dataset.cdCategoryEmpty) mediaEmpty.dataset.cdOriginal = mediaEmpty.textContent; setText(mediaEmpty, text); }
        mediaEmpty.dataset.cdCategoryEmpty = '1';
      } else if (mediaEmpty.dataset.cdCategoryEmpty) {
        delete mediaEmpty.dataset.cdCategoryEmpty;
        setText(mediaEmpty, mediaEmpty.dataset.cdOriginal || mediaEmpty.textContent);
      }
    }
    // Files: the USB export list has its own empty message.
    document.querySelectorAll('#exportItems .transfer-empty > strong').forEach((s) => {
      if (/^(Inbox is empty|Posteingang ist leer)$/.test(s.textContent.trim())) setText(s, de ? 'Noch nichts zum Exportieren' : 'Nothing to export yet');
    });
    // Maps: the Display options get an icon like the other toolbar buttons.
    const mapDisplay = document.querySelector('.map-controls details.case-map-options > summary');
    if (mapDisplay && mapDisplay.dataset.cdIcon !== 'sliders') { mapDisplay.dataset.cdIcon = 'sliders'; mapDisplay.dataset.rfIcon = '1'; }
    // Media: a plain storage name instead of the device and file system.
    const mount = document.getElementById('mountInfo');
    if (mount) {
      const t = mount.textContent.trim();
      if (/^\/dev\/root\b/.test(t)) setText(mount, de ? 'Interner Speicher' : 'Internal storage');
      else if (/^\/dev\//.test(t)) setText(mount, de ? 'Externes Laufwerk' : 'External drive');
    }
    // Knowledge: no internal content-status panel; safety notes get a plain title.
    document.querySelectorAll('.kh-info-panel').forEach((p) => {
      const h = p.querySelector(':scope > h3');
      if (h && /^(Content status|Inhaltsstatus)$/.test(h.textContent.trim())) p.dataset.cdHide = '1';
    });
    document.querySelectorAll('.kh-content-note h3').forEach((h) => setText(h, de ? 'Grenzen dieser Anleitung' : 'Limits of this guide'));
    // Medical body map: no text arrows.
    document.querySelectorAll('.med20-region-link, .med20-region-link *').forEach((el) => {
      if (el.children.length) return;
      const t = el.textContent.trim();
      if (t === '→') el.dataset.cdArrow = '1';
      else if (/\s*→\s*$/.test(t)) { setText(el, t.replace(/\s*→\s*$/, '')); el.dataset.cdGo = '1'; }
    });
    // Settings: readable words where a value is not available. The page is sent with "--" in every field, so until
    // its scripts have answered that means "still loading": "…", and "Not available" only when a script writes
    // "--" itself or nothing has come after some seconds.
    const waited = performance.now() > LOAD_WAIT;
    document.querySelectorAll('main.settings-shell :is(strong, .settings-pill)').forEach((el) => {
      if (el.children.length) return;
      const t = el.textContent.trim();
      let to = null;
      const none = /^(--|--\.-°C|--%|--\.--V)$/.test(t);
      if (!waited && ((none && !el.dataset.cdWait) || (t === '…' && el.dataset.cdWait))) { el.dataset.cdWait = '1'; setText(el, '…'); el.dataset.cdNa = '1'; return; }
      if (none || /^(Not available|Nicht verfügbar)$/.test(t) || (t === '…' && el.dataset.cdWait)) to = de ? 'Nicht verfügbar' : 'Not available';
      else if (el.id === 'lastAction' && /^(none|Keine|None yet|Noch keine)$/i.test(t)) to = de ? 'Noch keine' : 'None yet';
      else if (el.matches('.settings-pill') && /^(checking|Wird geprüft|Checking…|Wird geprüft…)$/i.test(t)) to = de ? 'Wird geprüft…' : 'Checking…';
      if (to) { setText(el, to); el.dataset.cdNa = '1'; } else delete el.dataset.cdNa;
    });
    translateLeftovers(de);
    // Ask AI: an idle answer box says what will appear there, not "Ready." again.
    const out = document.getElementById('output');
    if (out && location.pathname.startsWith('/ask/')) {
      const t = out.textContent.trim();
      const hint = de ? 'Die Antwort erscheint hier.' : 'Your answer will appear here.';
      if (/^(Ready\.|Bereit\.)$/.test(t)) setText(out, hint);
      if (out.textContent.trim() === hint) out.dataset.cdIdle = '1'; else delete out.dataset.cdIdle;
      const phase = document.getElementById('askPhase');
      if (phase) { if (phase.dataset.state === 'ready') phase.dataset.cdIdle = '1'; else delete phase.dataset.cdIdle; }
    }
    // Knowledge: "2 guides", like the dashboard's "10 guides" (German nouns stay capitalised).
    if (!de) document.querySelectorAll('.kh-section-count').forEach((s) => {
      const m = s.textContent.trim().match(/^(\d+) (Guides?|Sections?|Sources?)$/);
      if (m) setText(s, `${m[1]} ${m[2].toLowerCase()}`);
    });
    // The page lowercases card counts ("10 anleitungen · 6 bereiche"); German nouns take a capital.
    if (de) document.querySelectorAll('.kh-card-meta').forEach((meta) => meta.childNodes.forEach((n) => {
      if (n.nodeType !== 3) return;
      const fixed = n.textContent.replace(/(?<!\p{L})(anleitung(?:en)?|bereich(?:e)?|quelle(?:n)?|kategorie(?:n)?)(?!\p{L})/gu, (w) => w[0].toUpperCase() + w.slice(1));
      if (fixed !== n.textContent) n.textContent = fixed;
    }));
    // System: "1 differences" → "1 difference".
    document.querySelectorAll('main.cd-platform-shell strong').forEach((s) => {
      const t = s.textContent.trim();
      if (t === '1 differences') setText(s, '1 difference');
      else if (t === '1 Abweichungen') setText(s, '1 Abweichung');
    });
    // Medical: "2 sources" instead of "Source: 2", and no text arrows.
    document.querySelectorAll('.med20-card-footer > span').forEach((s) => {
      const t = s.textContent.trim();
      const m = t.match(/^(?:Source|Sources|Quelle|Quellen):\s*(\d+)$/);
      if (m) { const n = Number(m[1]); setText(s, de ? `${n} ${n === 1 ? 'Quelle' : 'Quellen'}` : `${n} ${n === 1 ? 'source' : 'sources'}`); return; }
      if (/\s*→\s*$/.test(t)) { setText(s, t.replace(/\s*→\s*$/, '')); s.dataset.cdGo = '1'; }
    });
  }

  // Apps menu: grouped like Home (Everyday, then Media & system, with
  // Settings added). Entries that only show on narrow screens (Library,
  // Mesh, Ask AI) stay first, without a group name.
  const MENU_GROUPS = [
    [['Everyday', 'Alltag'], ['ops', 'tools', 'translate', 'transfer', 'vault', 'webbrowser']],
    [['Media & system', 'Medien & System'], ['media', 'gaming', 'radio', 'terminal', 'settings']]
  ];
  function appsMenu() {
    const menu = document.querySelector('#cf-header .cf-apps-menu');
    if (!menu) return;
    const de = isDe();
    if (!menu.querySelector('a[data-page="settings"]')) {
      const a = document.createElement('a');
      a.href = '/settings/';
      a.setAttribute('role', 'menuitem');
      a.dataset.page = 'settings';
      a.dataset.cdIcon = 'settings';
      a.dataset.labelEn = 'Settings';
      a.dataset.labelDe = 'Einstellungen';
      const span = document.createElement('span');
      span.dataset.cdMenuLabel = '';
      a.appendChild(span);
      menu.appendChild(a);
    }
    setText(menu.querySelector('a[data-page="settings"] > span'), de ? 'Einstellungen' : 'Settings');
    const grouped = new Set(MENU_GROUPS.flatMap(([, pages]) => pages));
    const order = [...menu.querySelectorAll(':scope > a')].filter((a) => !grouped.has(a.dataset.page));
    MENU_GROUPS.forEach(([names, pages], i) => {
      let label = menu.querySelector(`:scope > .cd-menu-group[data-group="${i}"]`);
      if (!label) { label = document.createElement('div'); label.className = 'cd-menu-group'; label.dataset.group = String(i); label.setAttribute('role', 'presentation'); }
      setText(label, names[de ? 1 : 0]);
      order.push(label, ...pages.map((p) => menu.querySelector(`:scope > a[data-page="${p}"]`)).filter(Boolean));
    });
    // Re-append only when the order differs, so this settles after one pass.
    const now = [...menu.children].filter((c) => c.matches('a, .cd-menu-group'));
    if (now.length !== order.length || now.some((c, i) => c !== order[i])) order.forEach((el) => menu.appendChild(el));
  }

  // Nothing smaller than 12 px: the kiosk renders at 80 %, so smaller text
  // ends up around 7–8 px tall. Text below 12 px is marked with its size
  // relative to its parent; the CSS keeps that ratio (so "Larger text"
  // still scales it) but never goes under 12 px.
  // The same pass also tags small uppercase labels (one label style) and
  // snaps corner radii to the scale: 8 controls and tags, 12 cards and
  // panels, 16 dialogs.
  const MIN_SKIP = 'svg, #cf-header, .terminal-panel';
  const OFF_COLORS = {
    'rgb(118, 155, 148)': 'muted', 'rgb(240, 138, 126)': 'danger',
    'rgb(232, 192, 106)': 'warn', 'rgb(244, 200, 109)': 'warn', 'rgb(255, 208, 138)': 'warn'
  };
  const CONTROL = 'button, input, select, textarea, summary, a[class*="btn"], [class*="btn"], [class*="chip"], [class*="badge"], [class*="pill"], [class*="tag"], [class*="button"]';
  const DIALOG = 'dialog, [role="dialog"], [class*="modal-card"], [class*="dialog"], .mesh-settings-box-v8';
  // The chosen look's own corner sizes (cabin.css). A design or setting with tighter corners than the usual
  // 8/12/16 px keeps them: nothing on a page may be rounder than its own scale.
  function cornerScale() {
    const root = getComputedStyle(document.documentElement);
    const px = (name, usual) => { const v = parseFloat(root.getPropertyValue(name)); return Number.isFinite(v) ? v : usual; };
    return { ctl: px('--cab-r-ctl', 8), card: px('--cab-r-card', 12) };
  }
  function snapRadius(el, s, scale) {
    if (el.dataset.cdR) return;  // measured before; its rule follows the look by itself
    const r = s.borderTopLeftRadius;
    if (!r.endsWith('px') || r !== s.borderTopRightRadius || r !== s.borderBottomLeftRadius || r !== s.borderBottomRightRadius) return;
    const px = parseFloat(r);
    if (!px || px >= 40) return;
    if ((px === 8 && scale.ctl >= 8) || (px === 12 && scale.card >= 12) || (px === 16 && scale.card >= 16)) return;
    if (scale.card < 8 && (px === scale.card || px === scale.ctl)) return;
    const boxed = parseFloat(s.borderTopWidth) > 0 || s.backgroundColor !== 'rgba(0, 0, 0, 0)' || s.boxShadow !== 'none' || el.tagName === 'IMG';
    if (!boxed) return;
    let to;
    if (px < 8) to = '8';
    else if (px < 12) to = el.matches(CONTROL) ? '8' : '12';
    else if (px < 20) to = el.matches(DIALOG) ? '16' : '12';
    else to = '16';
    return to;
  }
  // Hidden parts (display: none, such as Settings' other tabs) are measured when they show, not on load:
  // reading a hidden element's style makes Chromium work it out on its own, one element at a time. On
  // Settings that was 938 of 1125 elements and nearly all of this pass, seconds on a small device. ResizeObserver
  // reports a part that appears after layout and before paint, so it is never seen unmeasured.
  const NEVER_SHOWN = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'LINK', 'META', 'NOSCRIPT']);
  const waiting = new WeakSet();
  const appearing = typeof ResizeObserver === 'function' ? new ResizeObserver((entries) => {
    const roots = [];
    for (const entry of entries) {
      const el = entry.target;
      if (el.isConnected && !el.getClientRects().length) continue;
      appearing.unobserve(el);
      waiting.delete(el);
      if (el.isConnected) roots.push(el);
    }
    if (roots.length) minFont(roots);
  }) : null;
  function later(el) {
    if (!waiting.has(el)) { waiting.add(el); appearing.observe(el); }
  }
  function minFont(roots) {
    const apply = [];
    const elements = [];
    const scale = cornerScale();
    const visit = (el) => {
      if (el.closest(MIN_SKIP) || NEVER_SHOWN.has(el.tagName)) return;  // and everything inside it
      if (appearing && getComputedStyle(el).display === 'none') { later(el); return; }
      elements.push(el);
      for (const child of el.children) visit(child);
    };
    for (const root of roots) {
      if (!root.isConnected) continue;
      // A part added inside something hidden waits for that to show.
      if (appearing && !root.closest(MIN_SKIP) && !root.getClientRects().length && root !== document.body) { later(root); continue; }
      visit(root);
    }
    {
      for (const el of elements) {
        const style = getComputedStyle(el);
        const radius = snapRadius(el, style, scale);
        const role = OFF_COLORS[style.color];
        const hasText = !el.closest('[data-rf-glyph]') &&
          [...el.childNodes].some(node => node.nodeType === 3 && node.textContent.trim());
        const size = hasText ? parseFloat(style.fontSize) : 0;
        const caps = size > 0 && size <= 13 && style.textTransform === 'uppercase' &&
          (!el.matches(CONTROL) || el.matches('summary'));
        let ratio;
        if (!el.dataset.cdMinFont && size > 0 && size < 12) {
          const parent = el.parentElement ? parseFloat(getComputedStyle(el.parentElement).fontSize) : 16;
          ratio = String(Math.round((size / (parent || 16)) * 1000) / 1000);
        }
        if ((radius && el.dataset.cdR !== radius) || (role && el.dataset.cdC !== role) ||
            (caps && !el.dataset.cdCaps) || ratio) apply.push({el, radius, role, caps, ratio});
      }
    }
    // Measure first, then write. Interleaving these invalidates computed styles on every card.
    for (const {el, radius, role, caps, ratio} of apply) {
      if (radius && el.dataset.cdR !== radius) el.dataset.cdR = radius;
      if (role && el.dataset.cdC !== role) el.dataset.cdC = role;
      if (caps && !el.dataset.cdCaps) el.dataset.cdCaps = '1';
      if (ratio) {
        el.style.setProperty('--cd-fs', ratio);
        el.dataset.cdMinFont = '1';
      }
    }
  }

  // Media: "Continue watching" arrives after a fetch and pushed the library
  // down. Keep its space while loading when it had items last time.
  function resumeSlot() {
    const section = document.getElementById('continueSection');
    if (!section) return;
    const KEY = 'bothy.media.resumeSlot';
    const root = document.documentElement;
    let saved = 0;
    try { saved = Number(localStorage.getItem(KEY)) || 0; } catch (e) {}
    const remember = (h) => { try { localStorage.setItem(KEY, String(h)); } catch (e) {} };
    const release = () => { root.removeAttribute('data-cd-resume-slot'); root.style.removeProperty('--cd-resume-slot'); };
    if (saved && section.hidden) {
      root.dataset.cdResumeSlot = '';
      root.style.setProperty('--cd-resume-slot', saved + 'px');
    }
    const settle = () => {
      if (section.hidden) return;
      release();
      remember(section.offsetHeight);
      watch.disconnect();
    };
    const watch = new MutationObserver(settle);
    watch.observe(section, { attributes: true, attributeFilter: ['hidden'] });
    settle();
    // Nothing to resume any more: give the space back and stop reserving it.
    setTimeout(() => { if (section.hidden) { release(); remember(0); watch.disconnect(); } }, 4000);
  }

  // Motion, phase 2: the parts CSS can't know about (which tab came before, when
  // a value changed, when a refresh finished). Only opacity, translate and small
  // elements move. Off under the same switches as the CSS: the system setting,
  // Settings → Appearance → Motion, and data-rf-still (set by the release checks).
  const EASE = 'cubic-bezier(.2, .7, .2, 1)';
  function still() {
    return document.documentElement.matches('[data-cd-motion="off"], [data-cd-motion="reduced"], [data-rf-still]') ||
      !matchMedia('(prefers-reduced-motion: no-preference)').matches;
  }
  // Tabs only slide after a tap, never when a page restores its last tab on load.
  let lastInput = -1e9;
  const byUser = () => performance.now() - lastInput < 600;

  // Tabs: the marker slides from the old tab to the new one and the new content
  // comes in from that side.
  const TAB_ITEMS = '[data-case-side-item], .med20-tabs > button, .kh-tabs .kh-tab';
  const TAB_ACTIVE = '.active, .is-active, [aria-current="page"], [aria-current="true"], [aria-selected="true"]';
  const tabState = new WeakMap();
  let flying = null, flyingTo = null;
  function tabGroup(t) { return t.closest('[role="tablist"], nav, aside, .med20-region-list') || t.parentElement; }
  function lookOf(t) { const s = getComputedStyle(t); return { bg: s.backgroundColor, shadow: s.boxShadow, radius: s.borderRadius }; }
  // The visible area of a scrolling sidebar, so the marker never flies outside it.
  function clipOf(el) {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (getComputedStyle(p).overflowY !== 'visible') return p.getBoundingClientRect();
    }
    return { top: 0, bottom: innerHeight, left: 0, right: innerWidth };
  }
  const inside = (r, c) => r.width > 0 && r.top >= c.top - 1 && r.bottom <= c.bottom + 1 && r.left >= c.left - 1 && r.right <= c.right + 1;
  // The marker and the "Updated" note are made once, when the page loads, and only shown and
  // hidden after that: adding or removing a child of <body> made Chromium restyle the whole
  // page (100+ ms on System in motion-check), apparently because of the :has() rules.
  const overlays = {};
  function overlay(tag, cls) {
    let el = overlays[cls];
    if (!el || !el.isConnected) {
      el = overlays[cls] = document.createElement(tag);
      el.className = cls;
      el.setAttribute('aria-hidden', 'true');
      el.style.visibility = 'hidden';
      document.body.appendChild(el);
    }
    return el;
  }
  function slideTab(group, prev, next, items) {
    // A list that only picks what the page shows next to it (the Medical body map's regions) opts out with
    // data-cd-no-slide: the choice changes at once, nothing flies and nothing slides in.
    if (group.closest('[data-cd-no-slide]')) return;
    const a = prev.getBoundingClientRect(), b = next.getBoundingClientRect(), clip = clipOf(group);
    if (!inside(a, clip) || !inside(b, clip)) return;
    // The marker copies the new tab's highlight. Its colour fade (phase 1) is stopped first,
    // so the copy is the finished look; the press spring-back keeps running.
    next.style.setProperty('transition', `scale .16s ${EASE}`, 'important');
    const look = lookOf(next), ghost = overlay('i', 'cd-tab-ghost');
    // Which way it flies: Cabin draws the marker as a line, at the left edge in a sidebar or under a row tab.
    ghost.dataset.axis = Math.abs(a.top - b.top) < 2 ? 'row' : 'column';
    Object.assign(ghost.style, { left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px',
      background: look.bg, boxShadow: look.shadow, borderRadius: look.radius, visibility: 'visible' });
    // The marker is the old highlight now, so the old tab lets go at once instead of fading.
    prev.dataset.cdTabHandover = '';
    next.dataset.cdTabHandover = '';
    // A second tap while the marker flies: the first marker lands at once.
    if (flying) flying.cancel();
    flyingTo = next;
    // Move and scale only, so the compositor runs it without layout. Sidebar tabs scale
    // only up and down and row tabs only sideways, so the highlight edge keeps its width.
    const move = flying = ghost.animate([
      { translate: `${a.left - b.left}px ${a.top - b.top}px`, scale: `${a.width / b.width} ${a.height / b.height}` },
      { translate: '0 0', scale: '1 1' }
    ], { duration: 260, easing: EASE });
    move.finished.catch(() => {}).then(() => {
      // Hand over in one frame: the tab's own highlight appears exactly where the marker stops
      // (its colour fade is still stopped from the start).
      if (flying === move) flying = null;
      // After a second tap, the tab the newer marker flies to keeps waiting for it.
      [prev, next].forEach((t) => {
        if (flying && t === flyingTo) return;
        delete t.dataset.cdTabHandover;
        getComputedStyle(t).backgroundColor;
        t.style.removeProperty('transition');
      });
      if (!flying) ghost.style.visibility = 'hidden';
    });
    // The new content comes in from the side of the new tab (from below in a sidebar).
    const across = Math.abs(a.top - b.top) < 2, dir = items.indexOf(next) > items.indexOf(prev) ? 1 : -1;
    const panel = panelOf(next, group);
    if (panel && panel.getClientRects().length) panel.animate([
      { opacity: 0, translate: across ? `${24 * dir}px 0` : `0 ${16 * dir}px` }, { opacity: 1, translate: '0 0' }
    ], { duration: 280, easing: EASE });
  }
  // The content a tab shows: its aria-controls panel, or the column next to a sidebar.
  function panelOf(tab, group) {
    const id = tab.getAttribute('aria-controls');
    if (id) return document.getElementById(id);
    const side = group.getBoundingClientRect();
    for (let el = group; el && el !== document.body; el = el.parentElement) {
      const sib = el.nextElementSibling;
      if (!sib) continue;
      const r = sib.getBoundingClientRect();
      if (r.left >= side.right - 1 && r.width > 300 && r.top < side.bottom && r.bottom > side.top) return sib;
    }
    return null;
  }
  function tabsCheck() {
    const groups = new Set();
    document.querySelectorAll(TAB_ITEMS).forEach((t) => groups.add(tabGroup(t)));
    groups.forEach((g) => {
      const items = [...g.querySelectorAll(TAB_ITEMS)];
      const now = items.find((t) => t.matches(TAB_ACTIVE)) || null;
      const s = tabState.get(g);
      if (!s) { tabState.set(g, { active: now, index: items.indexOf(now) }); return; }
      if (now === s.active) return;
      // Apps that re-render their tab list: the old tab is found again by position.
      const prev = s.active && s.active.isConnected ? s.active : items[s.index];
      if (now && prev && prev !== now && byUser() && !still()) slideTab(g, prev, now, items);
      s.active = now;
      s.index = items.indexOf(now);
    });
  }

  // Opening a page: the card rows rise in one after another (340 ms + 60 ms a row),
  // once the page is ready. Not when coming back with the back button.
  const ENTER = '.cf-grid > .cf-card, .kh-category-grid > .kh-category-card, #bookGrid > .kfv-book-tile, ' +
    '#gameGrid > .gaming-game-card, #ft3ToolGrid > .ft3-tool-card';
  const entered = new WeakSet();
  let enterUntil = 0;
  function enter() {
    if (still()) return;
    const items = [...document.querySelectorAll(ENTER)].filter((e) => {
      if (entered.has(e)) return false;
      entered.add(e);
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.top < innerHeight && r.bottom > 0;
    });
    const rows = [...new Set(items.map((e) => Math.round(e.getBoundingClientRect().top)))].sort((x, y) => x - y);
    items.forEach((e) => e.animate([{ opacity: 0, translate: '0 16px' }, { opacity: 1, translate: '0 0' }],
      { duration: 340, delay: Math.min(rows.indexOf(Math.round(e.getBoundingClientRect().top)), 6) * 60, easing: EASE, fill: 'backwards' }));
  }
  function pageReady() {
    if (performance.getEntriesByType('navigation')[0]?.type === 'back_forward') return;
    // Cards a page renders just after it is ready still join in.
    enterUntil = performance.now() + 1500;
    enter();
  }

  // Battery panel: the ring and bar fill up to the charge when it opens.
  function fillBattery(panel) {
    if (still()) return;
    const ring = panel.querySelector('.ups-v3-ring-meter'), bar = panel.querySelector('.ups-v3-progress-fill');
    const o = { duration: 800, delay: 80, easing: EASE, fill: 'backwards' };
    if (ring) ring.animate([{ strokeDashoffset: ring.getAttribute('stroke-dasharray') + 'px' }, { strokeDashoffset: ring.getAttribute('stroke-dashoffset') + 'px' }], o);
    if (bar) bar.animate([{ scale: '0 1' }, { scale: '1 1' }], o);
  }

  // Live values: a reading that changes rolls in with the design’s accent. Compared by
  // position, because the battery panel rebuilds its contents on every update.
  const LIVE = '[data-cf-temp], #cd-ups-v3-button .ups-v3-percent, #cd-ups-v3-panel :is(.ups-v3-big, .ups-v3-metric-value), ' +
    'strong[id^="status"], #platformRoutes, #platformHeader, #platformReleases';
  const liveSeen = new Map();
  function liveScan() {
    const n = {};
    document.querySelectorAll(LIVE).forEach((el) => {
      const kind = el.id || el.className || el.tagName;
      const key = kind + '#' + (n[kind] = (n[kind] || 0) + 1);
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) { liveSeen.delete(key); return; }
      // Only the numbers count: a language switch ("4.2 W" → "4,2 W") or a placeholder isn't a change.
      const nums = (el.textContent.match(/\d+/g) || []).join(' ');
      const before = liveSeen.get(key);
      liveSeen.set(key, nums);
      if (!before || !nums || before === nums || el.closest('[data-cd-loading]') || still()) return;
      el.animate([
        { opacity: 0, translate: '0 6px', color: 'var(--cab-accent-text, currentColor)' }, { opacity: 1, translate: '0 0', color: 'var(--cab-accent-text, currentColor)', offset: .3 },
        { color: getComputedStyle(el).color }
      ], { duration: 700, easing: 'ease-out' });
    });
  }

  // Library and Media: the list fades in when it arrives after the page opened.
  const LISTS = [['#bookGrid', '.kfv-book-tile'], ['#mediaGrid', '.media-card']];
  const listFilled = new WeakMap();
  function listScan() {
    LISTS.forEach(([sel, item]) => {
      const g = document.querySelector(sel);
      if (!g) return;
      const has = !!g.querySelector(':scope > ' + item), was = listFilled.get(g);
      listFilled.set(g, has);
      if (has && was === false && document.documentElement.dataset.cdPageBoot === 'ready' && performance.now() > enterUntil && !still()) {
        g.animate([{ opacity: 0, translate: '0 10px' }, { opacity: 1, translate: '0 0' }], { duration: 280, easing: EASE });
      }
    });
  }

  // Refresh: the icon turns while the deck asks, the values shimmer if the answer takes
  // longer than 150 ms, and "Updated" confirms it when the app has no answer of its own.
  // A refresh is the fetches started by the tap (and any started while those run).
  const REFRESH = '[data-cd-icon="refresh"]';
  const isRefresh = (b) => /refresh/i.test(b.id || b.dataset.cdCopyOf || '') || /^(refresh|aktualis|neu laden)/i.test(b.textContent.trim());
  let refreshing = null;
  // The button people see: a promoted original is only visually hidden, so its title-row copy comes first.
  function shownButton(b) { return (b.id && document.querySelector(`[data-cd-copy-of="#${b.id}"]:not([hidden])`)) || b; }
  function onRefreshTap(e) {
    lastInput = performance.now();
    let b = e.target.closest && e.target.closest(REFRESH);
    if (!b || b.disabled || !isRefresh(b)) return;
    // A title-row copy forwards its tap to the original, which the app listens to.
    if (b.dataset.cdCopyOf) b = document.querySelector(b.dataset.cdCopyOf) || b;
    if (refreshing && refreshing.btn === b) { refreshing.until = performance.now() + 300; return; }
    if (refreshing || still()) return;
    const r = refreshing = { btn: b, text: b.textContent.trim(), until: performance.now() + 300, pending: 0, ok: true, settled: 0, values: [] };
    // A tap that started no fetch at all isn't a refresh to show.
    setTimeout(() => { if (refreshing === r && !r.btn.dataset.cdBusy) refreshing = null; }, 320);
  }
  function refreshDone(r) {
    if (refreshing !== r) return;
    refreshing = null;
    clearTimeout(r.shimmer);
    delete r.btn.dataset.cdBusy;
    copies.forEach(syncCopy);
    r.values.forEach((v) => { delete v.dataset.cdLoading; if (!still()) v.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' }); });
    if (still() || !r.ok || r.btn.textContent.trim() !== r.text) return;
    const b = shownButton(r.btn), rect = b.getBoundingClientRect();
    if (!rect.width) return;
    const note = overlay('span', 'cd-updated');
    note.dataset.cdIcon = 'check';
    note.setAttribute('role', 'status');
    note.removeAttribute('aria-hidden');
    note.textContent = isDe() ? 'Aktualisiert' : 'Updated';
    Object.assign(note.style, { left: rect.left + 'px', top: rect.top + 'px', minWidth: rect.width + 'px', height: rect.height + 'px',
      borderRadius: getComputedStyle(b).borderRadius, visibility: 'visible' });
    note.getAnimations().forEach((a) => a.cancel());
    clearTimeout(note.cdHide);
    note.animate([{ opacity: 0, scale: .98 }, { opacity: 1, scale: 1.04 }, { opacity: 1, scale: 1 }], { duration: 250, easing: 'ease-out' });
    note.cdHide = setTimeout(() => note.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200 }).finished
      .then(() => { note.style.visibility = 'hidden'; note.setAttribute('aria-hidden', 'true'); }, () => {}), 1500);
  }
  // Apps that mark their button busy (Settings: aria-busy, System: disabled) say themselves
  // when they are done; they may read and draw one answer before asking for the next.
  const appBusy = (b) => b.matches(':disabled, [aria-busy="true"], .is-busy');
  function refreshSettled(r) {
    if (r.pending || refreshing !== r) return;
    if (appBusy(r.btn)) setTimeout(() => refreshSettled(r), 100);
    else refreshDone(r);
  }
  function trackFetch(p) {
    const r = refreshing, now = performance.now();
    if (!r || (now > r.until && !r.pending && now > r.settled + 80 && !appBusy(r.btn))) return;
    if (!r.pending++ && !r.btn.dataset.cdBusy) {
      r.btn.dataset.cdBusy = '';
      copies.forEach(syncCopy);
      r.shimmer = setTimeout(() => {
        const scope = shownButton(r.btn).closest('main') || document.body;
        r.values = [...scope.querySelectorAll(LIVE)].filter((v) => v.checkVisibility());
        r.values.forEach((v) => { v.dataset.cdLoading = ''; });
      }, 150);
      // Never spins for ever (System's registry refresh may take up to two minutes).
      setTimeout(() => refreshDone(r), 120000);
    }
    p.then((res) => { if (!res.ok) r.ok = false; }, () => { r.ok = false; }).finally(() => {
      r.settled = performance.now();
      // A fetch that leads to another one keeps the refresh going.
      if (!--r.pending) setTimeout(() => refreshSettled(r), 80);
    });
  }

  // Finite feedback only. No polling, scroll interception or delayed actions.
  // Stop in-flight effects too when Appearance changes or the OS requests less motion.
  function interactionMotion() {
    const running = new Set();
    function play(el, frames, options) {
      const fx = el.animate(frames, options);
      running.add(fx);
      fx.onfinish = fx.oncancel = () => running.delete(fx);
    }
    function stopIfStill() {
      if (still()) running.forEach(fx => fx.cancel());
    }
    addEventListener('bothyLookChanged', stopIfStill);
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', stopIfStill);

    // Keep the real button, its focus and accessible name. Blend only the small
    // masked icon (e.g. Edit/Done and Play/Pause), never a copy of the label.
    const blend = CSS.supports('mask-image', '-webkit-cross-fade(url(a), url(b), 50%)');
    function swapIcon(button, from) {
      const to = getComputedStyle(button, '::before').maskImage;
      if (!from.startsWith('url(') || !to.startsWith('url(') || from === to) return;
      const frames = blend ? Array.from({ length: 9 }, (_, i) => ({
        maskImage: `-webkit-cross-fade(${from}, ${to}, ${i / 8})`,
        filter: `blur(${Math.sin(Math.PI * i / 8) * 1.1}px)`
      })) : [
        { maskImage: from, opacity: 1 }, { maskImage: from, opacity: 0, offset: .49 },
        { maskImage: to, opacity: 0, offset: .5 }, { maskImage: to, opacity: 1 }
      ];
      play(button, frames, { pseudoElement: '::before', duration: 180, easing: 'ease-in-out' });
    }
    document.addEventListener('click', event => {
      const button = event.target.closest?.('button, [role="button"]');
      if (!button || still() || button.matches(':disabled, [aria-disabled="true"]')) return;
      const icon = button.dataset.cdIcon;
      const from = icon && getComputedStyle(button, '::before').maskImage;
      const apply = button.id === 'cabApApply';
      if (!from && !apply) return;
      requestAnimationFrame(() => {
        if (still() || !button.isConnected) return;
        // Appearance disables Apply only once the draft matches the saved look.
        if (apply && button.disabled) {
          play(button, [{ scale: 1 }, { scale: 1.045 }, { scale: 1 }], { duration: 240, easing: 'ease-out' });
        }
        if (from && icon !== button.dataset.cdIcon) swapIcon(button, from);
      });
    }, true);

    // A small recoil of visible rows at the end of an inner list. Leave the
    // scroll position, sticky headings, native momentum and page scroll alone.
    const lists = '[data-case-side-nav], [role="listbox"], [data-case-popover-panel], ' +
      '.mesh-messages, .notes-list, .media-episode-list, .vault-workspace-scroll, ' +
      '.transfer-manifest-list, .med20-region-list, .settings-nav-v3, .bw-recent-list';
    const lastEdge = new WeakMap();
    let touchY = null;
    function recoil(target, delta) {
      if (Math.abs(delta) < 1) return;
      const list = target.closest?.(lists);
      if (!list || performance.now() - (lastEdge.get(list) ?? -Infinity) < 360 || still() || target.closest('input, textarea, select, [contenteditable]')) return;
      const end = list.scrollHeight - list.clientHeight;
      if (end < 2 || (delta < 0 ? list.scrollTop > 1 : list.scrollTop < end - 1)) return;
      if (!/auto|scroll/.test(getComputedStyle(list).overflowY)) return;
      lastEdge.set(list, performance.now());
      const direction = delta < 0 ? 1 : -1;
      let row = direction > 0 ? list.firstElementChild : list.lastElementChild;
      for (let i = 0, visited = 0; row && i < 4 && visited < 10; visited++, row = direction > 0 ? row.nextElementSibling : row.previousElementSibling) {
        if (row.matches('details, header, form, [data-cd-tab-handover]') || !row.getClientRects().length ||
            /sticky|fixed|absolute/.test(getComputedStyle(row).position)) continue;
        play(row, [{ translate: '0 0' }, { translate: `0 ${direction * (6 - i)}px`, offset: .28 },
          { translate: '0 0' }], { duration: 245, easing: EASE });
        i++;
      }
    }
    document.addEventListener('wheel', e => {
      if (!e.ctrlKey && !e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) recoil(e.target, e.deltaY);
    }, { passive: true });
    document.addEventListener('touchstart', e => {
      touchY = e.touches.length === 1 ? e.touches[0].clientY : null;
    }, { passive: true });
    document.addEventListener('touchmove', e => {
      if (e.touches.length !== 1) touchY = null;
      if (touchY === null) return;
      const delta = touchY - e.touches[0].clientY;
      if (Math.abs(delta) < 8) return;
      touchY = e.touches[0].clientY;
      recoil(e.target, delta);
    }, { passive: true });
  }

  function motion() {
    const realFetch = window.fetch;
    window.fetch = function (...args) { const p = realFetch.apply(this, args); trackFetch(p); return p; };
    addEventListener('pointerdown', () => { lastInput = performance.now(); }, true);
    addEventListener('keydown', () => { lastInput = performance.now(); }, true);
    document.addEventListener('click', onRefreshTap, true);
    addEventListener('bothyPageReady', pageReady);
    overlay('i', 'cd-tab-ghost');
    overlay('span', 'cd-updated');
    tabsCheck();
    liveScan();
    listScan();
    let scanQueued = false;
    new MutationObserver((records) => {
      let tabs = false, scan = false;
      for (const r of records) {
        const t = r.target;
        if (r.type === 'attributes') {
          if (r.attributeName === 'data-open') { if (t.id === 'cd-ups-v3-panel' && t.dataset.open === '1' && r.oldValue !== '1') fillBattery(t); }
          else if (!tabs && t.matches(TAB_ITEMS)) tabs = true;
          continue;
        }
        scan = true;
        if (!tabs) for (const n of r.addedNodes) if (n.nodeType === 1 && (n.matches(TAB_ITEMS) || n.querySelector(TAB_ITEMS))) { tabs = true; break; }
      }
      // Tabs right away (before the next frame); values and lists once per frame.
      if (tabs) tabsCheck();
      if (scan && !scanQueued) {
        scanQueued = true;
        requestAnimationFrame(() => { scanQueued = false; liveScan(); listScan(); if (performance.now() < enterUntil) enter(); });
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeOldValue: true,
      attributeFilter: ['class', 'aria-selected', 'aria-current', 'data-open'] });
  }

  let queued = false;
  const pending = new Set();
  function flush() {
    queued = false;
    const roots = [...pending].filter(node => {
      if (!node.isConnected) return false;
      for (let parent = node.parentElement; parent; parent = parent.parentElement) {
        if (pending.has(parent)) return false;
      }
      return true;
    });
    pending.clear();
    roots.forEach(scan);
    minFont(roots);
    pageHeader();
    headActions();
    // Copies follow their originals right away (not only on the 1 s tick),
    // so a freshly decorated original never shows as an old-looking copy.
    copies.forEach(syncCopy);
    relocate();
    statusRow();
    decorateCards(roots);
    appsMenu();
    // Cards rendered before the sidebar get their icon once it exists.
    document.querySelectorAll('.kh-category-visual:not([data-rf-art])').forEach(decorateKhVisual);
  }
  function queue(node) {
    if (document.hidden) return;
    pending.add(node);
    if (!queued) { queued = true; requestAnimationFrame(flush); }
  }

  function start() {
    resumeSlot();
    scan(document.body);
    pageHeader();
    headActions();
    relocate();
    statusRow();
    decorateCards();
    appsMenu();
    if (document.querySelector('main.settings-shell')) setTimeout(() => decorateCards(), Math.max(0, LOAD_WAIT + 100 - performance.now()));
    window.addEventListener('bothyLanguageChanged', () => setTimeout(() => { decorateCards(); appsMenu(); }, 0));
    minFont([document.body]);
    // Copies follow their originals; the Status label follows the page's state.
    // Card text depends on tab state that apps change through attributes only.
    const refreshState = () => {
      if (document.hidden) return;
      copies.forEach(syncCopy);
      statusRow();
      decorateCards();
    };
    document.addEventListener('change', () => requestAnimationFrame(refreshState));
    document.addEventListener('click', () => requestAnimationFrame(refreshState));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) queue(document.body); });
    document.addEventListener('bothyStatusChanged', refreshState);
    syncTitle();
    new MutationObserver(syncTitle).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === 'attributes') { if (r.oldValue !== r.target.getAttribute(r.attributeName)) queue(r.target); }
        else if (r.type === 'characterData') { const p = r.target.parentElement; if (p) queue(p.closest(CANDIDATES) || p); }
        else {
          // The motion marker and "Updated" note need no decorating pass.
          r.addedNodes.forEach((n) => { if (n.nodeType === 1 && !n.matches('.cd-tab-ghost, .cd-updated')) queue(n); });
          // Text set later (textContent) is checked for the 12 px floor too.
          if (r.target.nodeType === 1 && [...r.addedNodes].some((n) => n.nodeType === 3)) queue(r.target);
          // A button whose text was replaced (☆ → ★) is re-checked too.
          if (r.target.nodeType === 1 && r.target.matches(CANDIDATES)) queue(r.target);
        }
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeOldValue: true, attributeFilter: ['data-cd-ui-button', 'data-cd-state', 'data-state', 'aria-pressed', 'disabled'] });
    motion();
    if (Element.prototype.animate) interactionMotion();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
