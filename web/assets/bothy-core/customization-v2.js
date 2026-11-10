/* BOTHY_CUSTOMIZATION_V2
   Lightweight, local appearance engine for every Bothy page.
   It applies saved settings immediately, then adds an Appearance panel to /settings/. */
(function () {
  'use strict';
  // The Cabin look (/assets/cabin/look-v1.js) replaced this engine and its panel.
  if (window.BothyLook) return;

  const VERSION = 1;
  const STORAGE_KEY = 'bothy.appearance.v1';
  const COOKIE_KEY = 'bothy_appearance_v1';
  const ROOT = document.documentElement;

  const DEFAULTS = Object.freeze({
    theme: 'mint',
    background: 'aurora',
    depth: 'standard',
    density: 'comfortable',
    text: '100',
    corners: 'rounded',
    motion: 'full',
    shadows: 'soft',
    header: 'glass',
    contrast: 'standard',
    customAccent: ''
  });

  const VALID = Object.freeze({
    theme: ['mint', 'amber', 'arctic', 'red', 'violet', 'mono'],
    background: ['aurora', 'clean', 'grid', 'scanlines'],
    depth: ['standard', 'black'],
    density: ['comfortable', 'compact'],
    text: ['90', '100', '110', '120'],
    corners: ['rounded', 'compact', 'tactical'],
    motion: ['full', 'reduced', 'off'],
    shadows: ['soft', 'off'],
    header: ['glass', 'solid'],
    contrast: ['standard', 'high']
  });

  const THEMES = Object.freeze({
    mint:   { name: { en: 'Cyber Mint', de: 'Cyber Mint' }, accent: '#68e5c5' },
    amber:  { name: { en: 'Field Amber', de: 'Feld Bernstein' }, accent: '#f4b85a' },
    arctic: { name: { en: 'Arctic Blue', de: 'Arktis Blau' }, accent: '#66d5ff' },
    red:    { name: { en: 'Night Red', de: 'Nacht Rot' }, accent: '#ff765f' },
    violet: { name: { en: 'Violet Signal', de: 'Violett Signal' }, accent: '#c28cff' },
    mono:   { name: { en: 'Monochrome', de: 'Monochrom' }, accent: '#d0d7d5' }
  });

  const PROFILES = Object.freeze({
    standard: { ...DEFAULTS },
    field: {
      theme: 'amber', background: 'grid', depth: 'standard', density: 'compact',
      text: '100', corners: 'tactical', motion: 'full', shadows: 'soft',
      header: 'solid', contrast: 'high', customAccent: ''
    },
    night: {
      theme: 'red', background: 'clean', depth: 'black', density: 'compact',
      text: '100', corners: 'compact', motion: 'full', shadows: 'off',
      header: 'solid', contrast: 'high', customAccent: ''
    },
    arctic: {
      theme: 'arctic', background: 'clean', depth: 'standard', density: 'comfortable',
      text: '110', corners: 'rounded', motion: 'full', shadows: 'off',
      header: 'glass', contrast: 'high', customAccent: ''
    },
    violet: {
      theme: 'violet', background: 'aurora', depth: 'standard', density: 'comfortable',
      text: '100', corners: 'rounded', motion: 'full', shadows: 'soft',
      header: 'glass', contrast: 'standard', customAccent: ''
    },
    lowpower: {
      theme: 'mint', background: 'clean', depth: 'black', density: 'compact',
      text: '100', corners: 'compact', motion: 'off', shadows: 'off',
      header: 'solid', contrast: 'standard', customAccent: ''
    }
  });

  const I18N = Object.freeze({
    en: {
      kicker: 'Appearance', title: 'Interface customization',
      intro: 'Personalize every Bothy page without changing its content or the shared header layout. Changes are previewed live and stay local to this browser.',
      current: 'Current', quick: 'Quick profiles', standard: 'Standard', field: 'Field amber', night: 'Night red', arcticProfile: 'Arctic', violetProfile: 'Violet', lowpower: 'Low power',
      colorSystem: 'Color system', theme: 'Theme', customAccent: 'Custom accent', clearAccent: 'Use theme color',
      atmosphere: 'Atmosphere', background: 'Background', depth: 'Surface depth', header: 'Header surface',
      layout: 'Layout', density: 'Density', corners: 'Corners', textSize: 'Text size',
      comfort: 'Comfortable', compact: 'Compact', rounded: 'Rounded', compactCorners: 'Compact', tactical: 'Tactical',
      readability: 'Readability + effects', contrast: 'Contrast', motion: 'Motion', shadows: 'Shadows',
      standardContrast: 'Standard', highContrast: 'High', fullMotion: 'Full', reducedMotion: 'Reduced', off: 'Off', soft: 'Soft',
      aurora: 'Aurora', clean: 'Clean', grid: 'Grid', scanlines: 'Scanlines', standardDepth: 'Standard', blackDepth: 'Deep black', glass: 'Glass', solid: 'Solid',
      preview: 'Live preview', previewTitle: 'Field console', previewText: 'Panels, buttons, accents and typography update immediately across the dashboard.', primary: 'Primary', outline: 'Outline', statusReady: 'SYSTEM READY',
      apply: 'Apply everywhere', undo: 'Undo preview', reset: 'Reset defaults', export: 'Export', import: 'Import',
      saved: 'Appearance saved for all Bothy pages.', reverted: 'Preview reverted to the last saved appearance.', defaults: 'Default appearance is being previewed. Press Apply everywhere to save it.', imported: 'Theme file imported and previewed.', invalidFile: 'The selected file is not a valid Bothy theme.', exported: 'Theme file exported.', unsaved: 'Previewing changes — not saved yet.', noChanges: 'This is the currently saved appearance.',
      customHint: 'Optional. Theme colors remain the fallback.', localOnly: 'Stored locally · no service restart',
      themeNames: { mint: 'Cyber Mint', amber: 'Field Amber', arctic: 'Arctic Blue', red: 'Night Red', violet: 'Violet Signal', mono: 'Monochrome' }
    },
    de: {
      kicker: 'Darstellung', title: 'Oberfläche anpassen',
      intro: 'Passe alle Bothy-Seiten an, ohne Inhalte oder das gemeinsame Header-Layout zu verändern. Änderungen werden live angezeigt und nur in diesem Browser gespeichert.',
      current: 'Aktuell', quick: 'Schnellprofile', standard: 'Standard', field: 'Feld Bernstein', night: 'Nacht Rot', arcticProfile: 'Arktis', violetProfile: 'Violett', lowpower: 'Energiesparen',
      colorSystem: 'Farbsystem', theme: 'Farbschema', customAccent: 'Eigene Akzentfarbe', clearAccent: 'Themenfarbe verwenden',
      atmosphere: 'Atmosphäre', background: 'Hintergrund', depth: 'Flächentiefe', header: 'Header-Oberfläche',
      layout: 'Layout', density: 'Dichte', corners: 'Ecken', textSize: 'Textgröße',
      comfort: 'Komfortabel', compact: 'Kompakt', rounded: 'Rund', compactCorners: 'Kompakt', tactical: 'Taktisch',
      readability: 'Lesbarkeit + Effekte', contrast: 'Kontrast', motion: 'Bewegung', shadows: 'Schatten',
      standardContrast: 'Standard', highContrast: 'Hoch', fullMotion: 'Voll', reducedMotion: 'Reduziert', off: 'Aus', soft: 'Sanft',
      aurora: 'Aurora', clean: 'Sauber', grid: 'Raster', scanlines: 'Scanlines', standardDepth: 'Standard', blackDepth: 'Tiefschwarz', glass: 'Glas', solid: 'Massiv',
      preview: 'Live-Vorschau', previewTitle: 'Feldkonsole', previewText: 'Flächen, Schaltflächen, Akzente und Typografie werden sofort im gesamten Dashboard aktualisiert.', primary: 'Primär', outline: 'Kontur', statusReady: 'SYSTEM BEREIT',
      apply: 'Überall anwenden', undo: 'Vorschau zurück', reset: 'Standardwerte', export: 'Exportieren', import: 'Importieren',
      saved: 'Darstellung für alle Bothy-Seiten gespeichert.', reverted: 'Vorschau auf die zuletzt gespeicherte Darstellung zurückgesetzt.', defaults: 'Standarddarstellung wird als Vorschau angezeigt. Zum Speichern „Überall anwenden“ drücken.', imported: 'Theme-Datei importiert und als Vorschau geladen.', invalidFile: 'Die ausgewählte Datei ist kein gültiges Bothy-Theme.', exported: 'Theme-Datei exportiert.', unsaved: 'Änderungen werden nur als Vorschau angezeigt.', noChanges: 'Dies ist die aktuell gespeicherte Darstellung.',
      customHint: 'Optional. Die Themenfarbe bleibt der Rückfallwert.', localOnly: 'Lokal gespeichert · kein Dienstneustart',
      themeNames: { mint: 'Cyber Mint', amber: 'Feld Bernstein', arctic: 'Arktis Blau', red: 'Nacht Rot', violet: 'Violett Signal', mono: 'Monochrom' }
    }
  });

  function clone(value) { return JSON.parse(JSON.stringify(value)); }

  function isHexColor(value) {
    return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value.trim());
  }

  function normalize(input) {
    const out = { ...DEFAULTS };
    const data = input && typeof input === 'object' ? input : {};
    Object.keys(VALID).forEach((key) => {
      if (VALID[key].includes(String(data[key]))) out[key] = String(data[key]);
    });
    out.customAccent = isHexColor(data.customAccent) ? data.customAccent.toLowerCase() : '';
    return out;
  }

  function settingsEqual(a, b) {
    return Object.keys(DEFAULTS).every((key) => String(a[key] ?? '') === String(b[key] ?? ''));
  }

  function readCookie() {
    try {
      const prefix = COOKIE_KEY + '=';
      const part = document.cookie.split(';').map((x) => x.trim()).find((x) => x.startsWith(prefix));
      if (!part) return null;
      try { return JSON.parse(decodeURIComponent(part.slice(prefix.length))); } catch (_) { return null; }
    } catch (_) {
      return null;
    }
  }

  function writeCookie(data) {
    try {
      const value = encodeURIComponent(JSON.stringify(data));
      document.cookie = `${COOKIE_KEY}=${value}; path=/; max-age=31536000; SameSite=Lax`;
    } catch (_) {}
  }

  function clearCookie() {
    try { document.cookie = `${COOKIE_KEY}=; path=/; max-age=0; SameSite=Lax`; } catch (_) {}
  }

  function loadSaved() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch (_) { raw = null; }
    if (!raw) raw = readCookie();
    return normalize(raw);
  }

  function saveSettings(settings) {
    const clean = normalize(settings);
    if (settingsEqual(clean, DEFAULTS)) {
      try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
      clearCookie();
    } else {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(clean)); } catch (_) {}
      writeCookie(clean);
    }
    return clean;
  }

  function hexToRgb(hex) {
    if (!isHexColor(hex)) return null;
    return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  }

  function readableOn(hex) {
    const rgb = hexToRgb(hex) || [104, 229, 197];
    const linear = rgb.map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    const lum = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    return lum > 0.52 ? '#04110f' : '#ffffff';
  }

  const ATTRS = ['theme', 'background', 'depth', 'density', 'text', 'corners', 'motion', 'shadows', 'header', 'contrast'];

  function removeApplied() {
    delete ROOT.dataset.cdCustomized;
    ATTRS.forEach((key) => ROOT.removeAttribute(`data-cd-${key}`));
    ['--cd-custom-accent', '--cd-custom-accent-rgb', '--cd-custom-accent-text'].forEach((name) => ROOT.style.removeProperty(name));
  }

  function applySettings(settings, options) {
    const clean = normalize(settings);
    const preview = Boolean(options && options.preview);
    const customized = preview || !settingsEqual(clean, DEFAULTS);
    removeApplied();

    if (customized) {
      ROOT.dataset.cdCustomized = '1';
      ATTRS.forEach((key) => ROOT.setAttribute(`data-cd-${key}`, clean[key]));
      if (clean.customAccent) {
        const rgb = hexToRgb(clean.customAccent);
        ROOT.style.setProperty('--cd-custom-accent', clean.customAccent);
        ROOT.style.setProperty('--cd-custom-accent-rgb', rgb.join(','));
        ROOT.style.setProperty('--cd-custom-accent-text', readableOn(clean.customAccent));
      }
    }

    const accent = clean.customAccent || THEMES[clean.theme].accent;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', clean.depth === 'black' ? '#020405' : accent);
    window.dispatchEvent(new CustomEvent('bothyAppearanceChanged', { detail: clone(clean) }));
    return clean;
  }

  let committed = loadSaved();
  let draft = clone(committed);
  applySettings(committed, { preview: false });

  function currentLang() {
    let lang = 'en';
    try { lang = localStorage.getItem('bothy.lang') || document.documentElement.lang || navigator.language || 'en'; } catch (_) {}
    return String(lang).toLowerCase().startsWith('de') ? 'de' : 'en';
  }

  function tr(key) {
    const lang = currentLang();
    return (I18N[lang] && I18N[lang][key]) || I18N.en[key] || key;
  }

  function themeName(theme) {
    const lang = currentLang();
    return (I18N[lang].themeNames && I18N[lang].themeNames[theme]) || THEMES[theme].name[lang] || THEMES[theme].name.en;
  }

  function option(value, label, selected) {
    return `<option value="${value}"${selected === value ? ' selected' : ''}>${label}</option>`;
  }

  function segmented(name, values, current) {
    return `<div class="cd-custom-segment" data-cd-control="${name}">${values.map(([value, label]) => `<button type="button" class="cd-custom-choice${current === value ? ' is-selected' : ''}" data-cd-value="${value}" aria-pressed="${current === value ? 'true' : 'false'}">${label}</button>`).join('')}</div>`;
  }

  function profileButton(id, label, theme) {
    return `<button type="button" class="cd-custom-profile" data-cd-profile="${id}"><span class="cd-profile-swatch" data-theme="${theme}"></span><span>${label}</span></button>`;
  }

  function panelHtml() {
    const lang = currentLang();
    const themeOptions = Object.keys(THEMES).map((id) => option(id, themeName(id), draft.theme)).join('');
    return `
      <div class="settings-head cd-custom-head">
        <div><p class="cf-kicker">${tr('kicker')}</p><h2>${tr('title')}</h2></div>
        <span class="settings-pill" id="cdCurrentTheme">${tr('current')}: ${themeName(committed.theme)}</span>
      </div>
      <p class="settings-muted cd-custom-intro">${tr('intro')}</p>

      <div class="cd-custom-quick">
        <div class="cd-custom-section-label">${tr('quick')}</div>
        <div class="cd-custom-profile-row">
          ${profileButton('standard', tr('standard'), 'mint')}
          ${profileButton('field', tr('field'), 'amber')}
          ${profileButton('night', tr('night'), 'red')}
          ${profileButton('arctic', tr('arcticProfile'), 'arctic')}
          ${profileButton('violet', tr('violetProfile'), 'violet')}
          ${profileButton('lowpower', tr('lowpower'), 'mono')}
        </div>
      </div>

      <div class="cd-custom-layout">
        <div class="cd-custom-controls">
          <section class="cd-custom-group">
            <div class="cd-custom-group-title"><span>01</span>${tr('colorSystem')}</div>
            <label class="cd-custom-field"><span>${tr('theme')}</span><select id="cdThemeSelect" class="cf-select">${themeOptions}</select></label>
            <label class="cd-custom-field cd-color-field"><span>${tr('customAccent')}</span><div><input id="cdAccentPicker" type="color" value="${draft.customAccent || THEMES[draft.theme].accent}" aria-label="${tr('customAccent')}"><button type="button" class="cf-btn cd-small-btn" id="cdClearAccent">${tr('clearAccent')}</button></div><small>${tr('customHint')}</small></label>
          </section>

          <section class="cd-custom-group">
            <div class="cd-custom-group-title"><span>02</span>${tr('atmosphere')}</div>
            <label class="cd-custom-field"><span>${tr('background')}</span>${segmented('background', [['aurora', tr('aurora')], ['clean', tr('clean')], ['grid', tr('grid')], ['scanlines', tr('scanlines')]], draft.background)}</label>
            <label class="cd-custom-field"><span>${tr('depth')}</span>${segmented('depth', [['standard', tr('standardDepth')], ['black', tr('blackDepth')]], draft.depth)}</label>
            <label class="cd-custom-field"><span>${tr('header')}</span>${segmented('header', [['glass', tr('glass')], ['solid', tr('solid')]], draft.header)}</label>
          </section>

          <section class="cd-custom-group">
            <div class="cd-custom-group-title"><span>03</span>${tr('layout')}</div>
            <label class="cd-custom-field"><span>${tr('density')}</span>${segmented('density', [['comfortable', tr('comfort')], ['compact', tr('compact')]], draft.density)}</label>
            <label class="cd-custom-field"><span>${tr('corners')}</span>${segmented('corners', [['rounded', tr('rounded')], ['compact', tr('compactCorners')], ['tactical', tr('tactical')]], draft.corners)}</label>
            <label class="cd-custom-field"><span>${tr('textSize')}</span><div class="cd-text-scale"><input id="cdTextScale" type="range" min="90" max="120" step="10" value="${draft.text}"><output id="cdTextScaleValue">${draft.text}%</output></div></label>
          </section>

          <section class="cd-custom-group">
            <div class="cd-custom-group-title"><span>04</span>${tr('readability')}</div>
            <label class="cd-custom-field"><span>${tr('contrast')}</span>${segmented('contrast', [['standard', tr('standardContrast')], ['high', tr('highContrast')]], draft.contrast)}</label>
            <label class="cd-custom-field"><span>${tr('motion')}</span>${segmented('motion', [['full', tr('fullMotion')], ['reduced', tr('reducedMotion')], ['off', tr('off')]], draft.motion)}</label>
            <label class="cd-custom-field"><span>${tr('shadows')}</span>${segmented('shadows', [['soft', tr('soft')], ['off', tr('off')]], draft.shadows)}</label>
          </section>
        </div>

        <aside class="cd-custom-preview" aria-label="${tr('preview')}">
          <div class="cd-preview-grid"></div>
          <div class="cd-preview-top"><span class="cd-preview-dot"></span><span>${tr('preview')}</span><strong>V${VERSION}</strong></div>
          <div class="cd-preview-content">
            <p class="cf-kicker">${tr('statusReady')}</p>
            <h3>${tr('previewTitle')}</h3>
            <p>${tr('previewText')}</p>
            <div class="cd-preview-actions"><button type="button" class="cf-btn primary">${tr('primary')}</button><button type="button" class="cf-btn">${tr('outline')}</button></div>
            <div class="cd-preview-meter"><span></span><i style="width:74%"></i></div>
            <div class="cd-preview-stats"><span>CPU <strong>600 MHz</strong></span><span>TEMP <strong>49.7°C</strong></span></div>
          </div>
        </aside>
      </div>

      <div class="cd-custom-footer">
        <div class="cd-custom-actions">
          <button type="button" class="cf-btn primary" id="cdApplyTheme">${tr('apply')}</button>
          <button type="button" class="cf-btn" id="cdUndoTheme">${tr('undo')}</button>
          <button type="button" class="cf-btn" id="cdResetTheme">${tr('reset')}</button>
          <button type="button" class="cf-btn" id="cdExportTheme">${tr('export')}</button>
          <button type="button" class="cf-btn" id="cdImportTheme">${tr('import')}</button>
          <input type="file" id="cdImportThemeFile" accept="application/json,.json" hidden>
        </div>
        <div class="cd-custom-state"><span id="cdCustomizationState">${settingsEqual(draft, committed) ? tr('noChanges') : tr('unsaved')}</span><small>${tr('localOnly')}</small></div>
      </div>`;
  }

  function setState(message, tone) {
    const el = document.getElementById('cdCustomizationState');
    if (!el) return;
    el.textContent = message;
    el.dataset.tone = tone || '';
  }

  function updatePanelSelection() {
    const panel = document.getElementById('cdAppearancePanel');
    if (!panel) return;
    const select = document.getElementById('cdThemeSelect');
    if (select) select.value = draft.theme;
    const picker = document.getElementById('cdAccentPicker');
    if (picker) picker.value = draft.customAccent || THEMES[draft.theme].accent;
    const range = document.getElementById('cdTextScale');
    const rangeValue = document.getElementById('cdTextScaleValue');
    if (range) range.value = draft.text;
    if (rangeValue) rangeValue.textContent = `${draft.text}%`;
    panel.querySelectorAll('[data-cd-control]').forEach((group) => {
      const key = group.dataset.cdControl;
      group.querySelectorAll('[data-cd-value]').forEach((button) => {
        const selected = draft[key] === button.dataset.cdValue;
        button.classList.toggle('is-selected', selected);
        button.setAttribute('aria-pressed', selected ? 'true' : 'false');
      });
    });
    panel.querySelectorAll('[data-cd-profile]').forEach((button) => {
      const profile = normalize(PROFILES[button.dataset.cdProfile]);
      const selected = settingsEqual(draft, profile);
      button.classList.toggle('is-selected', selected);
      button.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
    const pill = document.getElementById('cdCurrentTheme');
    if (pill) pill.textContent = `${tr('current')}: ${themeName(committed.theme)}`;
    setState(settingsEqual(draft, committed) ? tr('noChanges') : tr('unsaved'), settingsEqual(draft, committed) ? '' : 'pending');
  }

  function previewDraft() {
    draft = normalize(draft);
    applySettings(draft, { preview: !settingsEqual(draft, DEFAULTS) || !settingsEqual(committed, DEFAULTS) });
    updatePanelSelection();
  }

  function downloadJson() {
    const payload = {
      type: 'bothy-appearance', version: VERSION,
      exportedAt: new Date().toISOString(), settings: normalize(draft)
    };
    const blob = new Blob([JSON.stringify(payload, null, 2) + '\n'], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `bothy-theme-${draft.theme}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 500);
    setState(tr('exported'), 'ok');
  }

  async function importJson(file) {
    try {
      const parsed = JSON.parse(await file.text());
      const source = parsed && parsed.settings ? parsed.settings : parsed;
      draft = normalize(source);
      previewDraft();
      setState(tr('imported'), 'ok');
    } catch (_) {
      setState(tr('invalidFile'), 'error');
    }
  }

  function wirePanel() {
    const panel = document.getElementById('cdAppearancePanel');
    if (!panel) return;

    panel.addEventListener('click', (event) => {
      const profile = event.target.closest('[data-cd-profile]');
      if (profile) {
        draft = clone(PROFILES[profile.dataset.cdProfile]);
        previewDraft();
        return;
      }
      const choice = event.target.closest('[data-cd-value]');
      if (choice) {
        const group = choice.closest('[data-cd-control]');
        if (group && Object.prototype.hasOwnProperty.call(DEFAULTS, group.dataset.cdControl)) {
          draft[group.dataset.cdControl] = choice.dataset.cdValue;
          previewDraft();
        }
      }
    });

    const theme = document.getElementById('cdThemeSelect');
    if (theme) theme.addEventListener('change', () => {
      draft.theme = theme.value;
      if (!draft.customAccent) {
        const picker = document.getElementById('cdAccentPicker');
        if (picker) picker.value = THEMES[draft.theme].accent;
      }
      previewDraft();
    });

    const picker = document.getElementById('cdAccentPicker');
    if (picker) picker.addEventListener('input', () => {
      draft.customAccent = picker.value;
      previewDraft();
    });

    const clearAccent = document.getElementById('cdClearAccent');
    if (clearAccent) clearAccent.addEventListener('click', () => {
      draft.customAccent = '';
      previewDraft();
    });

    const textScale = document.getElementById('cdTextScale');
    if (textScale) textScale.addEventListener('input', () => {
      draft.text = String(textScale.value);
      const out = document.getElementById('cdTextScaleValue');
      if (out) out.textContent = `${draft.text}%`;
      previewDraft();
    });

    document.getElementById('cdApplyTheme')?.addEventListener('click', () => {
      committed = saveSettings(draft);
      draft = clone(committed);
      applySettings(committed, { preview: false });
      updatePanelSelection();
      setState(tr('saved'), 'ok');
    });

    document.getElementById('cdUndoTheme')?.addEventListener('click', () => {
      draft = clone(committed);
      applySettings(committed, { preview: false });
      updatePanelSelection();
      setState(tr('reverted'), 'ok');
    });

    document.getElementById('cdResetTheme')?.addEventListener('click', () => {
      draft = clone(DEFAULTS);
      applySettings(draft, { preview: true });
      updatePanelSelection();
      setState(tr('defaults'), 'pending');
    });

    document.getElementById('cdExportTheme')?.addEventListener('click', downloadJson);
    const fileInput = document.getElementById('cdImportThemeFile');
    document.getElementById('cdImportTheme')?.addEventListener('click', () => fileInput?.click());
    fileInput?.addEventListener('change', () => {
      if (fileInput.files && fileInput.files[0]) importJson(fileInput.files[0]);
      fileInput.value = '';
    });
  }

  function injectPanel() {
    if (!document.body || !document.body.classList.contains('settings-page')) return;
    const staticTarget = document.querySelector('[data-settings-category="appearance"] .settings-pane-grid-v3');
    const legacyGrid = document.querySelector('.settings-grid');
    const target = staticTarget || legacyGrid;
    if (!target) return;
    document.getElementById('cdAppearancePanel')?.remove();
    const card = document.createElement('section');
    card.className = 'cf-panel settings-card cd-customization-card';
    card.id = 'cdAppearancePanel';
    card.innerHTML = panelHtml();

    if (staticTarget) {
      staticTarget.appendChild(card);
    } else {
      const maintenance = Array.from(legacyGrid.children).find((element) => element.querySelector('h2')?.textContent.trim().toLowerCase() === 'maintenance');
      if (maintenance) legacyGrid.insertBefore(card, maintenance);
      else legacyGrid.appendChild(card);
    }
    wirePanel();
    updatePanelSelection();
  }

  function boot() {
    injectPanel();
    document.addEventListener('click', (event) => {
      if (event.target.closest('.cf-lang [data-lang]')) setTimeout(injectPanel, 0);
    });
    window.addEventListener('storage', (event) => {
      if (event.key === STORAGE_KEY) {
        committed = loadSaved();
        draft = clone(committed);
        applySettings(committed, { preview: false });
        injectPanel();
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();

  window.bothyAppearance = Object.freeze({
    version: VERSION,
    get: () => clone(committed),
    preview: (value) => applySettings(normalize(value), { preview: true }),
    save: (value) => {
      committed = saveSettings(value);
      draft = clone(committed);
      applySettings(committed, { preview: false });
      injectPanel();
      return clone(committed);
    },
    reset: () => {
      committed = saveSettings(DEFAULTS);
      draft = clone(committed);
      applySettings(committed, { preview: false });
      injectPanel();
      return clone(committed);
    }
  });
})();
