/* Browser v5: one address bar for websites and searches, saved websites as tiles, recent sites as chips,
   and the apps that work without internet. Opening a page is always an explicit user action. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  if (!$('browserApp') || !$('bwForm')) return;
  const cfg = window.BOTHY_NATIVE_WEBBROWSER_CONFIG || {};
  const onDevice = ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(location.hostname);
  const MAX_SAVED = 24, MAX_RECENT = 6;
  const KEYS = {saved: 'bothy.browser.bookmarks.v4', recent: 'bothy.browser.recent.v4', mode: 'bothy.browser.mode.v5'};

  const words = {
    en: {
      heading: 'Browser', heroLabel: 'Search the web or open a website', address: 'Website address or search',
      placeholder: 'Type a website or what you are looking for', open: 'Open', opening: 'Opening…',
      openIn: 'Open in', native: 'Bothy window', tab: 'New tab', recent: 'Recent', clear: 'Clear', clearInput: 'Clear the address',
      hintIdle: 'An address like wikipedia.org opens the website; anything else is searched with DuckDuckGo.',
      hintUrl: 'Opens {x}', hintSearch: 'Searches DuckDuckGo for “{x}”',
      invalid: 'That isn’t a website address. Use an address like example.com, or type words to search.',
      opened: 'Opened {x}.', openedWindow: 'Opened {x} in the Bothy window.',
      failed: 'The Bothy window didn’t open. Open the website in a new tab instead:',
      blocked: 'The new tab was blocked. Open the website here:',
      direct: 'Open {x} in a new tab ↗',
      bookmarks: 'Saved websites', add: 'Add website', edit: 'Edit', done: 'Done', addTitle: 'Add a website', editTitle: 'Edit website',
      website: 'Website address', name: 'Name (optional)', save: 'Save', cancel: 'Cancel', delete: 'Remove',
      count: '{n} of {max}', full: 'You can save up to {max} websites. Remove one first.',
      bookmarkInvalid: 'Enter a website address, such as example.com.', duplicate: 'That website is already saved.',
      noBookmarks: 'Websites you save appear here.', editHint: 'Tap a website to change or remove it.',
      editLabel: 'Edit {x}', removeRecent: 'Remove {x} from recent',
      local: 'Works without internet', library: 'Library', libraryText: 'Wikipedia and your other books',
      knowledge: 'Knowledge', knowledgeText: 'Guides for the field', medical: 'Medical', medicalText: 'First aid and medications',
      maps: 'Maps', mapsText: 'Offline maps and places',
      offlineTitle: 'No network connection.', offlineLink: 'Wi-Fi settings',
      offlineText: 'Websites won’t load until the device is online. Everything under “Works without internet” still does.',
      recheck: 'Check again', checking: 'Checking the Bothy window…',
      infoReady: 'Websites open in the Bothy window, with an address bar, back button and tabs. Choose New tab below the address bar to use a browser tab instead.',
      infoRemote: 'Websites open in a new tab of the browser you are using now.',
      infoMissing: 'The Bothy window isn’t installed on this device, so websites open in a new tab.',
      infoDesktop: 'The Bothy window needs the desktop session, which isn’t running. Websites open in a new tab.',
      infoDown: 'The Bothy window isn’t responding. Websites open in a new tab.',
      storage: 'This browser doesn’t allow saving: changes last until the page is closed.'
    },
    de: {
      heading: 'Browser', heroLabel: 'Im Web suchen oder eine Website öffnen', address: 'Webadresse oder Suchbegriff',
      placeholder: 'Website oder Suchbegriff eingeben', open: 'Öffnen', opening: 'Wird geöffnet…',
      openIn: 'Öffnen in', native: 'Bothy-Fenster', tab: 'Neuer Tab', recent: 'Zuletzt', clear: 'Leeren', clearInput: 'Adresse löschen',
      hintIdle: 'Eine Adresse wie wikipedia.org öffnet die Website; alles andere wird mit DuckDuckGo gesucht.',
      hintUrl: 'Öffnet {x}', hintSearch: 'Sucht mit DuckDuckGo nach „{x}“',
      invalid: 'Das ist keine Webadresse. Gib eine Adresse wie example.com ein oder Wörter für die Suche.',
      opened: '{x} geöffnet.', openedWindow: '{x} im Bothy-Fenster geöffnet.',
      failed: 'Das Bothy-Fenster hat sich nicht geöffnet. Öffne die Website stattdessen in einem neuen Tab:',
      blocked: 'Der neue Tab wurde blockiert. Öffne die Website hier:',
      direct: '{x} in einem neuen Tab öffnen ↗',
      bookmarks: 'Gespeicherte Websites', add: 'Website hinzufügen', edit: 'Bearbeiten', done: 'Fertig', addTitle: 'Website hinzufügen', editTitle: 'Website bearbeiten',
      website: 'Webadresse', name: 'Name (optional)', save: 'Speichern', cancel: 'Abbrechen', delete: 'Entfernen',
      count: '{n} von {max}', full: 'Du kannst bis zu {max} Websites speichern. Entferne zuerst eine.',
      bookmarkInvalid: 'Gib eine Webadresse ein, zum Beispiel example.com.', duplicate: 'Diese Website ist schon gespeichert.',
      noBookmarks: 'Gespeicherte Websites erscheinen hier.', editHint: 'Tippe auf eine Website, um sie zu ändern oder zu entfernen.',
      editLabel: '{x} bearbeiten', removeRecent: '{x} aus „Zuletzt“ entfernen',
      local: 'Funktioniert ohne Internet', library: 'Bibliothek', libraryText: 'Wikipedia und deine anderen Bücher',
      knowledge: 'Wissen', knowledgeText: 'Anleitungen für draußen', medical: 'Medizin', medicalText: 'Erste Hilfe und Medikamente',
      maps: 'Karten', mapsText: 'Offline-Karten und Orte',
      offlineTitle: 'Keine Netzwerkverbindung.', offlineLink: 'WLAN-Einstellungen',
      offlineText: 'Websites laden erst, wenn das Gerät online ist. Alles unter „Funktioniert ohne Internet“ geht trotzdem.',
      recheck: 'Erneut prüfen', checking: 'Bothy-Fenster wird geprüft…',
      infoReady: 'Websites öffnen sich im Bothy-Fenster, mit Adressleiste, Zurück-Taste und Tabs. Unter der Adressleiste lässt sich stattdessen „Neuer Tab“ wählen.',
      infoRemote: 'Websites öffnen sich in einem neuen Tab des Browsers, den du gerade benutzt.',
      infoMissing: 'Das Bothy-Fenster ist auf diesem Gerät nicht installiert, daher öffnen sich Websites in einem neuen Tab.',
      infoDesktop: 'Das Bothy-Fenster braucht die Desktop-Sitzung, die gerade nicht läuft. Websites öffnen sich in einem neuen Tab.',
      infoDown: 'Das Bothy-Fenster antwortet nicht. Websites öffnen sich in einem neuen Tab.',
      storage: 'Dieser Browser erlaubt kein Speichern: Änderungen gelten, bis die Seite geschlossen wird.'
    }
  };
  const lang = () => (document.documentElement.lang || '').toLowerCase().startsWith('de') ? 'de' : 'en';
  const t = (key, vars = {}) => (words[lang()][key] || words.en[key] || key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');

  // Addresses ----------------------------------------------------------------------------------------
  const HOSTLIKE = /^(localhost|[\w-]+(?:\.[\w-]+)+|\[[0-9a-f:]+\])(?::\d+)?(?:[/?#].*)?$/i;
  const LAN = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\]|\[f[cd]|\[fe[89ab])/i;
  function normalize(value, websiteOnly = false) {
    let raw = String(value || '').trim();
    if (!raw || raw.length > 4096 || /[\x00-\x1f\x7f]/.test(raw)) throw new Error('invalid');
    if (HOSTLIKE.test(raw) && !/\s/.test(raw)) {
      const name = new URL('http://' + raw).hostname.toLowerCase();
      raw = (LAN.test(name) || name.endsWith('.local') ? 'http://' : 'https://') + raw;
    }
    if (/^https?:\/\//i.test(raw)) {
      const url = new URL(raw);
      if (!url.hostname || url.username || url.password) throw new Error('invalid');
      return url.href;
    }
    if (websiteOnly || /^[a-z][a-z0-9+.-]*:/i.test(raw)) throw new Error('invalid');
    return 'https://duckduckgo.com/?q=' + encodeURIComponent(raw);
  }
  const hostOf = url => new URL(url).host.replace(/^www\./, '');
  const isSearch = url => /^https:\/\/duckduckgo\.com\/\?q=/.test(url);
  function label(url) {
    if (isSearch(url)) return '“' + new URL(url).searchParams.get('q') + '”';
    const u = new URL(url), path = u.pathname === '/' ? '' : u.pathname.replace(/\/$/, '');
    return hostOf(url) + (path.length > 24 ? path.slice(0, 22) + '…' : path);
  }
  function nameFor(url) {
    const parts = hostOf(url).split(':')[0].split('.');
    const main = parts.length > 2 && parts[parts.length - 2].length <= 3 ? parts[parts.length - 3] : parts[Math.max(0, parts.length - 2)];
    return (main || hostOf(url)).replace(/^./, c => c.toUpperCase()).slice(0, 40);
  }
  function hue(text) {
    let h = 0;
    for (const c of text) h = (h * 31 + c.charCodeAt(0)) % 360;
    return h;
  }

  // Storage ------------------------------------------------------------------------------------------
  let storageWarned = false;
  function read(key, fallback) {
    try { const value = JSON.parse(localStorage.getItem(key)); return value ?? fallback; }
    catch { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch { if (!storageWarned) { storageWarned = true; hint('storage', {}, 'error'); } }
  }
  function clean(items, limit) {
    if (!Array.isArray(items)) return [];
    const seen = new Set(), out = [];
    for (const item of items) {
      try {
        if (!item || typeof item.url !== 'string') continue;
        const url = normalize(item.url, !item.search && !isSearch(item.url));
        if (seen.has(url)) continue;
        seen.add(url);
        out.push({name: typeof item.name === 'string' && item.name.trim() ? item.name.trim().slice(0, 40) : nameFor(url), url});
      } catch { /* drop broken entries */ }
    }
    return out.slice(0, limit);
  }
  let saved = clean(read(KEYS.saved, [
    {name: 'DuckDuckGo', url: 'https://duckduckgo.com/'}, {name: 'Wikipedia', url: 'https://www.wikipedia.org/'},
    {name: 'OpenStreetMap', url: 'https://www.openstreetmap.org/'}
  ]), MAX_SAVED);
  let recent = clean(read(KEYS.recent, []).map(item => ({...item, search: true})), MAX_RECENT);

  // Small helpers ------------------------------------------------------------------------------------
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  function svg(path) {
    const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', path); s.append(p);
    return s;
  }
  let hintState = {key: '', vars: {}, kind: ''};
  function hint(key, vars = {}, kind = '') {
    hintState = {key, vars, kind};
    $('bwHint').textContent = key ? t(key, vars) : '';
    $('bwHint').dataset.kind = kind;
  }
  function direct(url) {
    if (!url) { $('bwDirect').hidden = true; return; }
    $('bwDirect').href = url;
    $('bwDirect').textContent = t('direct', {x: label(url)});
    $('bwDirect').hidden = false;
  }
  function preview() {
    const value = $('bwAddress').value;
    $('bwClear').hidden = !value;
    direct('');
    if (!value.trim()) return hint('hintIdle');
    try {
      const url = normalize(value);
      hint(isSearch(url) ? 'hintSearch' : 'hintUrl', {x: isSearch(url) ? value.trim() : label(url)}, 'preview');
    } catch { hint('invalid', {}, 'error'); }
  }

  // Where websites open --------------------------------------------------------------------------------
  // windowState: 'checking' | 'ready' | 'missing' | 'desktop' | 'down' | 'remote'
  let windowState = onDevice ? 'checking' : 'remote';
  let mode = 'tab';
  function setMode(next) {
    mode = next === 'native' && windowState === 'ready' ? 'native' : 'tab';
    document.querySelectorAll('#bwModes [data-mode]').forEach(button => {
      const on = button.dataset.mode === mode;
      button.setAttribute('aria-checked', on ? 'true' : 'false');
      button.tabIndex = on ? 0 : -1;
    });
  }
  function pill() {
    const info = $('bwPillInfo');
    const text = {checking: 'checking', ready: 'infoReady', remote: 'infoRemote', missing: 'infoMissing', desktop: 'infoDesktop', down: 'infoDown'}[windowState];
    $('bwModeInfo').textContent = t(text);
    $('bwRecheck').hidden = !onDevice || windowState === 'checking' || windowState === 'ready';
    // Read by the shared title row (bothy-icons.js) to draw the status pill.
    info.dataset.word = !navigator.onLine ? 'offline' : windowState === 'checking' ? 'checking' : 'ready';
    info.dataset.level = !navigator.onLine ? 'bad' : windowState === 'checking' ? 'off' : 'ok';
    info.dataset.extra = windowState === 'ready' && mode === 'native' ? t('native') : windowState === 'checking' ? '' : t('tab');
  }
  async function request(path, options = {}) {
    if (!cfg.api) throw new Error('unavailable');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), path === '/open' ? 6000 : 3000);
    try {
      const response = await fetch(cfg.api + path, {...options, signal: controller.signal, cache: 'no-store',
        headers: {'Content-Type': 'application/json', 'X-Bothy-Token': cfg.token}});
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error('unavailable');
      return result;
    } finally { clearTimeout(timer); }
  }
  let checkSerial = 0;
  async function check() {
    const serial = ++checkSerial;
    if (!onDevice) { windowState = 'remote'; $('bwModes').hidden = true; setMode('tab'); pill(); return; }
    windowState = 'checking'; pill();
    let next = 'down';
    try {
      const health = await request('/health');
      next = health.pyqt6 && health.display_ready ? 'ready' : !health.pyqt6 ? 'missing' : 'desktop';
    } catch { next = 'down'; }
    if (serial !== checkSerial) return;
    windowState = next;
    $('bwModes').hidden = windowState !== 'ready';
    setMode(read(KEYS.mode, 'native'));
    pill();
  }

  // Opening --------------------------------------------------------------------------------------------
  function appearance() {
    const settings = window.bothyAppearance?.get() || {};
    const palette = {};
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none';
    document.body.append(probe);
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d', {willReadFrequently: true});
    if (context) {
      for (const name of ['bg', 'panel', 'raised', 'line', 'muted', 'text', 'accent', 'soft', 'header']) {
        probe.style.color = name === 'header' ? getComputedStyle($('cf-header')).backgroundColor : `var(--case-${name})`;
        context.clearRect(0, 0, 1, 1); context.fillStyle = getComputedStyle(probe).color; context.fillRect(0, 0, 1, 1);
        const rgb = context.getImageData(0, 0, 1, 1).data;
        palette[name] = '#' + [...rgb].slice(0, 3).map(n => n.toString(16).padStart(2, '0')).join('');
      }
    }
    probe.remove();
    return {settings, look: window.BothyLook?.current(), palette, language: lang()};
  }
  function remember(url) {
    const entry = {name: isSearch(url) ? label(url) : nameFor(url), url};
    recent = [entry, ...recent.filter(item => item.url !== url)].slice(0, MAX_RECENT);
    write(KEYS.recent, recent); renderRecent();
  }
  let busy = false;
  function setBusy(on) {
    busy = on;
    $('bwGo').disabled = on;
    $('bwGo').querySelector('span').textContent = t(on ? 'opening' : 'open');
    $('bwGo').setAttribute('aria-label', t(on ? 'opening' : 'open'));
    $('bwForm').toggleAttribute('aria-busy', on);
  }
  async function open(value) {
    if (busy) return;
    let url;
    try { url = normalize(value); }
    catch { hint('invalid', {}, 'error'); $('bwAddress').focus(); return; }
    direct('');
    if (mode !== 'native') {
      // Opened synchronously inside the tap, so it isn't blocked; detached before it leaves for the website.
      const tab = window.open('about:blank', '_blank');
      if (tab) { tab.opener = null; tab.location.replace(url); remember(url); hint('opened', {x: label(url)}, 'ok'); }
      else { hint('blocked', {}, 'error'); direct(url); }
      return;
    }
    setBusy(true);
    try {
      await request('/open', {method: 'POST', body: JSON.stringify({url, display_scale: window.devicePixelRatio || 1, appearance: appearance()})});
      remember(url); hint('openedWindow', {x: label(url)}, 'ok');
    } catch { hint('failed', {}, 'error'); direct(url); }
    finally { setBusy(false); }
  }

  // Saved websites ---------------------------------------------------------------------------------------
  let editing = false, editIndex = -1;
  function renderSaved() {
    const box = $('bwBookmarks');
    box.replaceChildren();
    box.classList.toggle('is-editing', editing);
    $('bwCount').textContent = saved.length ? t('count', {n: saved.length, max: MAX_SAVED}) : '';
    $('bwEdit').hidden = !saved.length && !editing;
    $('bwEdit').textContent = t(editing ? 'done' : 'edit');
    $('bwEdit').setAttribute('aria-pressed', editing ? 'true' : 'false');
    $('bwEdit').dataset.cdIcon = editing ? 'check' : 'edit';
    saved.forEach((item, index) => {
      const tile = el('button', 'bw-tile');
      tile.type = 'button';
      tile.title = item.url;
      const mark = el('span', 'bw-mark', item.name.slice(0, 1).toUpperCase());
      mark.style.setProperty('--bw-hue', hue(hostOf(item.url)));
      mark.setAttribute('aria-hidden', 'true');
      const text = el('span', 'bw-tile-text');
      text.append(el('strong', '', item.name), el('small', '', label(item.url)));
      tile.append(mark, text);
      if (editing) {
        tile.append(svg('M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z'));
        tile.setAttribute('aria-label', t('editLabel', {x: item.name}));
        tile.addEventListener('click', () => showForm(index));
      } else {
        tile.addEventListener('click', () => open(item.url));
      }
      box.append(tile);
    });
    if (editing && saved.length) box.append(el('p', 'bw-edit-hint', t('editHint')));
    if (!editing && saved.length < MAX_SAVED) {
      const add = el('button', 'bw-tile bw-tile-add');
      add.type = 'button';
      const plus = el('span', 'bw-mark'); plus.append(svg('M12 5v14M5 12h14')); plus.setAttribute('aria-hidden', 'true');
      const text = el('span', 'bw-tile-text');
      text.append(el('strong', '', t('add')), el('small', '', saved.length ? '' : t('noBookmarks')));
      add.append(plus, text);
      add.addEventListener('click', () => showForm(-1));
      box.append(add);
    }
  }
  function formError(key) {
    $('bwFormError').textContent = key ? t(key, {max: MAX_SAVED}) : '';
    $('bwFormError').hidden = !key;
  }
  function showForm(index) {
    if (index < 0 && saved.length >= MAX_SAVED) { hint('full', {max: MAX_SAVED}, 'error'); return; }
    editIndex = index;
    const item = saved[index];
    $('bwFormTitle').textContent = t(item ? 'editTitle' : 'addTitle');
    $('bwFormTitle').dataset.browserI18n = item ? 'editTitle' : 'addTitle';
    $('bwDeleteBookmark').hidden = !item;
    let suggested = '';
    if (!item) { try { const u = normalize($('bwAddress').value, true); suggested = u; } catch { /* nothing typed */ } }
    $('bwBookmarkUrl').value = item ? item.url : suggested;
    $('bwBookmarkName').value = item ? item.name : '';
    $('bwBookmarkName').placeholder = $('bwBookmarkUrl').value ? (() => { try { return nameFor(normalize($('bwBookmarkUrl').value, true)); } catch { return ''; } })() : '';
    formError('');
    $('bwBookmarkForm').hidden = false;
    $('bwBookmarkForm').scrollIntoView({block: 'nearest', behavior: 'smooth'});
    (item || !suggested ? $('bwBookmarkUrl') : $('bwBookmarkName')).focus();
  }
  function hideForm() {
    $('bwBookmarkForm').hidden = true;
    $('bwBookmarkForm').reset();
    formError('');
    editIndex = -1;
  }
  function saveForm(event) {
    event.preventDefault();
    let url;
    try { url = normalize($('bwBookmarkUrl').value, true); }
    catch { formError('bookmarkInvalid'); $('bwBookmarkUrl').focus(); return; }
    if (saved.some((item, i) => item.url === url && i !== editIndex)) { formError('duplicate'); $('bwBookmarkUrl').focus(); return; }
    const name = $('bwBookmarkName').value.trim().slice(0, 40) || nameFor(url);
    if (editIndex >= 0) saved[editIndex] = {name, url};
    else {
      if (saved.length >= MAX_SAVED) { formError('full'); return; }
      saved.push({name, url});
    }
    write(KEYS.saved, saved);
    hideForm(); renderSaved();
  }
  function deleteFromForm() {
    if (editIndex < 0) return;
    saved.splice(editIndex, 1);
    write(KEYS.saved, saved);
    hideForm();
    if (!saved.length) editing = false;
    renderSaved();
    $('bwEdit').hidden ? $('bwAddress').focus() : $('bwEdit').focus();
  }

  // Recent -----------------------------------------------------------------------------------------------
  function renderRecent() {
    const list = $('bwRecent');
    list.replaceChildren();
    $('bwRecentRow').hidden = !recent.length;
    recent.forEach((item, index) => {
      const chip = el('span', 'bw-chip');
      const go = el('button', 'bw-chip-open', label(item.url));
      go.type = 'button'; go.title = item.url;
      go.addEventListener('click', () => open(item.url));
      const drop = el('button', 'bw-chip-remove');
      drop.type = 'button';
      drop.setAttribute('aria-label', t('removeRecent', {x: label(item.url)}));
      drop.append(svg('M18 6 6 18M6 6l12 12'));
      drop.addEventListener('click', () => { recent.splice(index, 1); write(KEYS.recent, recent); renderRecent(); $('bwAddress').focus(); });
      chip.append(go, drop);
      list.append(chip);
    });
  }

  // Network ------------------------------------------------------------------------------------------------
  function network() { $('bwOffline').hidden = navigator.onLine; pill(); }

  // Labels ----------------------------------------------------------------------------------------------------
  function labels() {
    document.querySelectorAll('#browserApp [data-browser-i18n]').forEach(node => { node.textContent = t(node.dataset.browserI18n); });
    $('bwAddress').placeholder = t('placeholder');
    $('bwClear').setAttribute('aria-label', t('clearInput'));
    $('bwGo').querySelector('span').textContent = t(busy ? 'opening' : 'open');
    $('bwGo').setAttribute('aria-label', t(busy ? 'opening' : 'open'));
    if (hintState.key && hintState.kind !== 'preview') hint(hintState.key, hintState.vars, hintState.kind); else preview();
    if (!$('bwDirect').hidden) direct($('bwDirect').href);
    pill(); renderSaved(); renderRecent();
  }

  // Wiring ------------------------------------------------------------------------------------------------------
  $('bwForm').addEventListener('submit', event => { event.preventDefault(); open($('bwAddress').value); });
  $('bwAddress').addEventListener('input', preview);
  $('bwAddress').addEventListener('keydown', event => {
    if (event.key === 'Escape' && $('bwAddress').value) { event.preventDefault(); $('bwAddress').value = ''; preview(); }
  });
  $('bwClear').addEventListener('click', () => { $('bwAddress').value = ''; preview(); $('bwAddress').focus(); });
  $('bwModes').addEventListener('click', event => {
    const button = event.target.closest('[data-mode]');
    if (!button) return;
    setMode(button.dataset.mode); write(KEYS.mode, mode); pill();
  });
  $('bwModes').addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    setMode(mode === 'native' ? 'tab' : 'native'); write(KEYS.mode, mode); pill();
    $('bwModes').querySelector(`[data-mode="${mode}"]`).focus();
  });
  $('bwRecheck').addEventListener('click', check);
  $('bwClearRecent').addEventListener('click', () => { recent = []; write(KEYS.recent, recent); renderRecent(); $('bwAddress').focus(); });
  $('browserAddBookmark').addEventListener('click', () => { editing = false; renderSaved(); showForm(-1); });
  $('bwEdit').addEventListener('click', () => { editing = !editing; hideForm(); renderSaved(); });
  $('bwBookmarkForm').addEventListener('submit', saveForm);
  $('bwBookmarkUrl').addEventListener('input', () => {
    formError('');
    try { $('bwBookmarkName').placeholder = nameFor(normalize($('bwBookmarkUrl').value, true)); } catch { $('bwBookmarkName').placeholder = ''; }
  });
  $('bwCancelBookmark').addEventListener('click', () => { hideForm(); $('browserAddBookmark').focus(); });
  $('bwDeleteBookmark').addEventListener('click', deleteFromForm);
  $('bwBookmarkForm').addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); hideForm(); } });
  // "/" jumps to the address bar from anywhere on the page.
  document.addEventListener('keydown', event => {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target.closest('input, textarea, select, [contenteditable]')) return;
    event.preventDefault(); $('bwAddress').focus();
  });
  window.addEventListener('online', network);
  window.addEventListener('offline', network);
  window.addEventListener('bothyLanguageChanged', labels);
  new MutationObserver(labels).observe(document.documentElement, {attributes: true, attributeFilter: ['lang']});

  setMode('tab');
  labels(); network(); check();
})();
