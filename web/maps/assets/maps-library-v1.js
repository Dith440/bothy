(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const dialog = byId('mapLibrary');
  const files = byId('mapLibraryFiles');
  const region = byId('mapLibraryRegion');
  const zoom = byId('mapLibraryZoom');
  const start = byId('mapLibraryStart');
  const cancel = byId('mapLibraryCancel');
  const remove = byId('mapLibraryRemove');
  const confirmRemove = byId('mapLibraryDelete');
  const empty = byId('mapLibraryEmpty');
  const feedback = byId('mapLibraryFeedback');
  const unlock = byId('mapLibraryUnlock');
  const retry = byId('mapLibraryRetry');
  const progress = byId('mapLibraryProgress');
  const jobStatus = byId('mapLibraryJobStatus');
  const path = name => '/maps/files/pmtiles/' + encodeURIComponent(name);
  const selectedKey = 'bothy.map.selected';
  const explicitFile = new URLSearchParams(location.search).get('file');
  const activeStates = new Set(['preparing', 'estimating', 'downloading', 'cancelling']);
  const copy = {
    en: {
      title: 'Offline maps', intro: 'Download maps to Bothy and open them without internet.',
      close: 'Close', saved: 'On this device', loading: 'Checking installed maps…', empty: 'No maps installed yet.',
      free: '{size} free', downloadTitle: 'Download a map', region: 'Region', detail: 'Detail', download: 'Download',
      checkSize: 'Check size', estimated: 'Estimated size for {name}: {size}.',
      notEnough: 'There is not enough free space for this map.', cancelEstimate: 'Cancel size check',
      europe: 'Europe (whole continent)', 'norway-mainland': 'Norway (mainland)',
      'united-states-mainland': 'United States (contiguous)', 'new-zealand-main-islands': 'New Zealand (main islands)',
      hint: 'Map extracts cover a rectangle, including nearby areas. Internet is needed to check sizes and download.',
      9: 'Compact', 12: 'Standard', 13: 'Detailed', 15: 'Full detail (zoom 15)', dach: 'Germany, Austria & Switzerland', 'central-europe': 'Central Europe',
      basemap: 'Base map', open: 'Open', current: 'Open now', remove: 'Remove', keep: 'Keep map',
      confirm: 'Remove {name} from this device? It will need to be added again for offline use.',
      progress: 'Download progress', cancel: 'Cancel download', unlock: 'Unlock Settings', retry: 'Try again',
      auth: 'Unlock with the administrator PIN to manage offline maps.',
      unavailable: 'The map library is unavailable. Check that Bothy is running and try again.',
      preparing: 'Preparing {name}…', estimating: 'Checking the size of {name}…',
      downloading: 'Downloading {name}…', cancelling: 'Cancelling the download…',
      cancelled: 'Download cancelled.', ready: '{name} is ready to open.', failed: 'Download failed.', removed: 'Map removed.',
      installed: 'Installed'
    },
    de: {
      title: 'Offline-Karten', intro: 'Lade Karten auf Bothy herunter und öffne sie ohne Internet.',
      close: 'Schließen', saved: 'Auf diesem Gerät', loading: 'Installierte Karten werden geprüft…', empty: 'Noch keine Karten installiert.',
      free: '{size} frei', downloadTitle: 'Karte herunterladen', region: 'Region', detail: 'Detailgrad', download: 'Herunterladen',
      checkSize: 'Größe prüfen', estimated: 'Geschätzte Größe für {name}: {size}.',
      notEnough: 'Für diese Karte ist zu wenig Speicherplatz frei.', cancelEstimate: 'Größenprüfung abbrechen',
      europe: 'Europa (ganzer Kontinent)', 'norway-mainland': 'Norwegen (Festland)',
      'united-states-mainland': 'USA (zusammenhängende Bundesstaaten)', 'new-zealand-main-islands': 'Neuseeland (Hauptinseln)',
      hint: 'Kartenausschnitte sind rechteckig und umfassen auch umliegende Gebiete. Größenprüfung und Download benötigen Internet.',
      9: 'Kompakt', 12: 'Standard', 13: 'Detailliert', 15: 'Volle Details (Zoom 15)', dach: 'Deutschland, Österreich und Schweiz', 'central-europe': 'Mitteleuropa',
      basemap: 'Basiskarte', open: 'Öffnen', current: 'Geöffnet', remove: 'Entfernen', keep: 'Karte behalten',
      confirm: '{name} von diesem Gerät entfernen? Für die Offline-Nutzung musst du sie erneut hinzufügen.',
      progress: 'Downloadfortschritt', cancel: 'Download abbrechen', unlock: 'Einstellungen entsperren', retry: 'Erneut versuchen',
      auth: 'Mit der Administrator-PIN entsperren, um Offline-Karten zu verwalten.',
      unavailable: 'Die Kartenbibliothek ist gerade nicht verfügbar. Prüfe, ob Bothy läuft, und versuche es erneut.',
      preparing: '{name} wird vorbereitet…', estimating: 'Größe von {name} wird ermittelt…',
      downloading: '{name} wird heruntergeladen…', cancelling: 'Download wird abgebrochen…',
      cancelled: 'Download abgebrochen.', ready: '{name} kann jetzt geöffnet werden.', failed: 'Download fehlgeschlagen.', removed: 'Karte entfernt.',
      installed: 'Installiert'
    }
  };
  const codes = {germany: 'DE', austria: 'AT', switzerland: 'CH', netherlands: 'NL', belgium: 'BE',
    france: 'FR', uk: 'GB', ireland: 'IE', denmark: 'DK', poland: 'PL', czechia: 'CZ', italy: 'IT', spain: 'ES'};

  let currentFile = explicitFile || '/maps/files/pmtiles/basemap.pmtiles';
  let inventory;
  let pendingRemoval = '';
  let removalTrigger;
  let busy = false;
  let timer;
  let pollRevision = 0;
  let renderKey;
  let fetchPending;

  const lang = () => document.documentElement.lang.toLowerCase().startsWith('de') ? 'de' : 'en';
  const tr = (key, value = {}) => copy[lang()][key].replace(/\{(\w+)\}/g, (_, name) => value[name]);
  function regionName(value) {
    const custom = copy[lang()][value];
    const code = inventory?.regionCodes?.[value] || codes[value];
    if (custom || !code) return custom || value;
    return new Intl.DisplayNames([lang()], {type: 'region'}).of(code);
  }

  function formatBytes(bytes) {
    const [divisor, unit] = bytes >= 1e9 ? [1e9, 'GB'] : bytes >= 1e6 ? [1e6, 'MB'] : [1e3, 'kB'];
    return new Intl.NumberFormat(lang(), {maximumFractionDigits: 1}).format(bytes / divisor) + ' ' + unit;
  }

  function mapLabel(name) {
    if (name === 'basemap.pmtiles') return tr('basemap');
    const match = /^bothy-([a-z-]+)-z(9|12|13|15)\.pmtiles$/.exec(name);
    return match ? regionName(match[1]) + ' · ' + tr(match[2]) : name.replace(/\.pmtiles$/i, '');
  }

  function openUrl(name) {
    const params = new URLSearchParams({file: path(name)});
    return location.pathname + '?' + params;
  }

  function selected() {
    try { return localStorage.getItem(selectedKey); } catch { return null; }
  }

  function remember(name) {
    try {
      if (name) localStorage.setItem(selectedKey, name);
      else localStorage.removeItem(selectedKey);
    } catch {}
  }

  function readLibrary() {
    if (!fetchPending) {
      fetchPending = fetch('/api/maps/library', {cache: 'no-store', signal: AbortSignal.timeout(4500)})
        .then(response => {
          if (!response.ok) throw new Error(tr('unavailable'));
          return response.json();
        })
        .finally(() => { fetchPending = null; });
    }
    return fetchPending;
  }

  async function initialFile() {
    try {
      const data = await readLibrary();
      const preferred = selected();
      const map = [preferred, 'basemap.pmtiles', data.maps[0]?.name]
        .find(name => name && data.maps.some(item => item.name === name));
      currentFile = map ? path(map) : null;
    } catch {}
    return currentFile;
  }

  function fillSelect(select, options, fallback) {
    const old = select.value;
    select.replaceChildren(...options.map(([value, label]) => new Option(label, value)));
    if (options.some(([value]) => String(value) === old)) select.value = old;
    else if (fallback !== undefined) select.value = fallback;
  }

  function matchingEstimate(job) {
    return job?.state === 'estimated' && job.region === region.value && job.zoom === Number(zoom.value);
  }

  function updateForm() {
    const installed = inventory?.maps.some(map => map.name === 'bothy-' + region.value + '-z' + zoom.value + '.pmtiles');
    const job = inventory?.job;
    const estimated = matchingEstimate(job);
    const actionLabel = estimated ? 'download' : 'checkSize';
    start.textContent = tr(installed ? 'installed' : actionLabel);
    start.disabled = busy || !inventory || !region.value || !zoom.value || installed ||
      activeStates.has(job?.state) || (estimated && job.estimate > inventory.free);
    cancel.disabled = busy || inventory?.job?.state === 'cancelling';
    confirmRemove.disabled = busy;
  }

  function showFeedback(message = '', locked = false) {
    feedback.textContent = message;
    feedback.hidden = !message;
    unlock.hidden = !locked;
  }

  function renderList(data) {
    const key = JSON.stringify([lang(), currentFile, data.maps]);
    if (key === renderKey) return;
    renderKey = key;
    files.replaceChildren();
    for (const item of data.maps) {
      const row = document.createElement('li');
      row.className = 'map-library-file';
      const info = document.createElement('div');
      const label = document.createElement('strong');
      label.textContent = mapLabel(item.name);
      const details = document.createElement('small');
      details.textContent = formatBytes(item.bytes);
      info.append(label, details);
      const actions = document.createElement('div');
      actions.className = 'map-library-actions';
      const isCurrent = currentFile === path(item.name);
      const open = document.createElement(isCurrent ? 'span' : 'a');
      open.textContent = tr(isCurrent ? 'current' : 'open');
      if (!isCurrent) {
        open.href = openUrl(item.name);
        open.setAttribute('aria-label', tr('open') + ' ' + label.textContent);
        open.addEventListener('click', () => remember(item.name));
      }
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = tr('remove');
      del.setAttribute('aria-label', tr('remove') + ' ' + label.textContent);
      del.addEventListener('click', () => {
        pendingRemoval = item.name;
        removalTrigger = del;
        showFeedback();
        renderRemoval();
        byId('mapLibraryKeep').focus();
      });
      actions.append(open, del);
      row.append(info, actions);
      files.append(row);
    }
  }

  function renderRemoval() {
    remove.hidden = !pendingRemoval;
    if (pendingRemoval) byId('mapLibraryRemoveText').textContent = tr('confirm', {name: mapLabel(pendingRemoval)});
  }

  function renderJob(job) {
    const visible = job && (job.state !== 'estimated' || matchingEstimate(job));
    byId('mapLibraryJob').hidden = !visible;
    if (!visible) return;
    const notEnough = job.state === 'estimated' && job.estimate > inventory.free;
    const text = tr(job.state, {name: mapLabel(job.name), size: job.estimate ? formatBytes(job.estimate) : ''}) +
      (job.error ? ' ' + job.error : '') + (notEnough ? ' ' + tr('notEnough') : '');
    if (jobStatus.textContent !== text) jobStatus.textContent = text;
    cancel.hidden = !activeStates.has(job.state);
    cancel.textContent = tr(['preparing', 'estimating'].includes(job.state) ? 'cancelEstimate' : 'cancel');
    progress.hidden = cancel.hidden;
    if (job.state === 'downloading' && job.estimate > 0 && job.written > 0) {
      progress.value = Math.min(99, 100 * job.written / job.estimate);
    } else {
      progress.removeAttribute('value');
    }
  }

  function syncZoomOptions() {
    if (!inventory) return;
    const limit = inventory.zoomLimits?.[region.value] || Infinity;
    const options = inventory.zooms.filter(value => value <= limit);
    const key = lang() + options.join();
    if (zoom.dataset.options === key) return;
    zoom.dataset.options = key;
    fillSelect(zoom, options.map(value => [value, tr(value)]), String(options.includes(12) ? 12 : options.at(-1)));
  }

  function selectionChanged() {
    syncZoomOptions();
    renderJob(inventory?.job);
    updateForm();
  }

  function render() {
    if (!inventory) return;
    const data = inventory;
    byId('mapLibraryStorage').textContent = tr('free', {size: formatBytes(data.free)});
    empty.textContent = tr('empty');
    empty.hidden = data.maps.length > 0;
    const controlsKey = lang() + data.regions.join() + data.zooms.join();
    if (region.dataset.options !== controlsKey) {
      region.dataset.options = controlsKey;
      fillSelect(region, data.regions.map(value => [value, regionName(value)])
        .sort((a, b) => a[1].localeCompare(b[1], lang())));
    }
    syncZoomOptions();
    renderList(data);
    renderRemoval();
    renderJob(data.job);
    updateForm();
  }

  async function refresh(revision = ++pollRevision) {
    clearTimeout(timer);
    try {
      const data = await readLibrary();
      if (revision !== pollRevision || !dialog.open) return;
      inventory = data;
      window.BothyActivity?.observe('maps',data);
      if (!retry.hidden) {
        showFeedback();
        retry.hidden = true;
      }
      render();
      if (activeStates.has(data.job?.state)) timer = setTimeout(refresh, 1200);
    } catch {
      if (revision !== pollRevision || !dialog.open) return;
      if (!inventory) empty.hidden = true;
      retry.hidden = false;
      showFeedback(tr('unavailable'));
      updateForm();
    }
  }

  async function action(name, body, done) {
    if (busy) return;
    busy = true;
    showFeedback();
    updateForm();
    try {
      const result = await window.BothyProtectedAPI.request('/maps/' + name, {body: JSON.stringify(body)});
      done?.(result);
      await refresh();
    } catch (error) {
      const locked = error.authenticationRequired;
      showFeedback(locked ? tr('auth') : error.message.slice(0, 240), locked);
      if (locked) unlock.focus();
      else if (error.status === 409) await refresh();
    } finally {
      busy = false;
      updateForm();
    }
  }

  function languageChanged() {
    for (const element of dialog.querySelectorAll('[data-map-copy]')) element.textContent = tr(element.dataset.mapCopy);
    for (const element of dialog.querySelectorAll('[data-map-copy-label]')) {
      element.setAttribute('aria-label', tr(element.dataset.mapCopyLabel));
    }
    byId('mapLibraryBtn').textContent = tr('title');
    render();
  }

  document.addEventListener('click', event => {
    const trigger = event.target.closest('[data-map-library-open]');
    if (!trigger || dialog.open) return;
    pendingRemoval = '';
    renderRemoval();
    showFeedback();
    retry.hidden = true;
    dialog.showModal();
    refresh();
  });
  dialog.addEventListener('close', () => {
    clearTimeout(timer);
    pollRevision += 1;
  });
  dialog.querySelector('.map-library-close').addEventListener('click', () => dialog.close());
  byId('mapLibraryForm').addEventListener('submit', event => {
    event.preventDefault();
    if (start.disabled) return;
    const job = inventory?.job;
    if (matchingEstimate(job)) action('download', {id: job.id});
    else action('estimate', {region: region.value, zoom: Number(zoom.value)});
  });
  region.addEventListener('change', selectionChanged);
  zoom.addEventListener('change', selectionChanged);
  cancel.addEventListener('click', () => action('cancel', {id: inventory.job.id}));
  retry.addEventListener('click', () => refresh());
  byId('mapLibraryKeep').addEventListener('click', () => {
    pendingRemoval = '';
    renderRemoval();
    removalTrigger?.focus();
  });
  confirmRemove.addEventListener('click', () => {
    const name = pendingRemoval;
    action('remove', {name, confirmed: true}, () => {
      if (selected() === name) remember(null);
      if (currentFile === path(name)) {
        location.replace(location.pathname);
        return;
      }
      pendingRemoval = '';
      renderRemoval();
      showFeedback(tr('removed'));
      dialog.querySelector('.map-library-close').focus();
    });
  });
  unlock.addEventListener('click', async () => {
    try {
      await window.BothyProtectedAPI.ensureUnlocked();
      showFeedback();
      refresh();
    } catch (error) {
      showFeedback(error.message, true);
    }
  });
  languageChanged();
  window.addEventListener('bothyLanguageChanged', languageChanged);
  window.BothyMapLibrary = {initialFile};
})();
