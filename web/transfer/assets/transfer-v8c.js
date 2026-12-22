/* BOTHY_RELEASE9B1_FIELD_EXCHANGE_REDESIGN_V1
   BOTHY_RELEASE8C1_EXCHANGE_HOTSPOT_V1
   BOTHY_RELEASE8C2_HOTSPOT_UI_FIX_V1
   Compact trusted-LAN file exchange, USB staging and direct hotspot. */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const TRANSFER_API = '/api/transfer';
  const SETTINGS_API = '/api/settings';
  const MAX_UPLOAD = 2 * 1024 ** 3;
  const HOTSPOT_URL = 'https://10.42.0.1/';
  const SSID_RE = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,31}$/;
  const PASSWORD_RE = /^[A-Za-z0-9!@#$%^&*()_+\-=\[\]{}:,.?]{8,63}$/;

  const state = {
    inbox: [], trash: [], mounts: [], manifest: null, jobs: [],
    uploadQueue: [], uploading: false, xhr: null, poll: 0, usbLoaded: false,
    csrf: '', authenticated: false, hotspot: null, hotspotBusy: false,
    qrUrls: { wifi: '', dashboard: '' }, hotspotPoll: 0,
  };

  const copy = {
    en: {
      kicker: 'OFFLINE EXCHANGE', title: 'Files',
      lead: 'Share files with devices on this network, connect a phone, or copy to and from a USB drive.',
      openFrom: 'Open from another device', copyLink: 'Copy link', copied: 'Copied', refresh: 'Refresh', connectPhone: 'Connect phone', freeLabel: 'free',
      trustedTitle: 'Only on a network you trust.',
      trustedText: 'Everyone who can open this page can use the Inbox.',
      tabInbox: 'Inbox', tabHotspot: 'Hotspot', tabUsb: 'USB import', tabExport: 'USB export', tabJobs: 'Activity',
      inboxTitle: 'Inbox', inboxHelp: 'Upload a file here and download it on any device in the same network.',
      trash: 'Trash', dropTitle: 'Drop files here', dropHelp: 'Or choose files. Maximum 2 GB per file.', choose: 'Choose files', cancel: 'Cancel',
      filterPlaceholder: 'Search files…', sort: 'Sort', sortNewest: 'Newest first', sortOldest: 'Oldest first', sortName: 'Name', sortSize: 'Largest first',
      file: 'File', size: 'Size', received: 'Received', actions: 'Actions', inboxEmptyTitle: 'The Inbox is empty', inboxEmptyText: 'Upload a file from this device or another one in the network.',
      usbTitle: 'Copy from a USB drive', usbHelp: 'Reads folders that a Bothy has written to a USB drive. Every file is checked while it is copied.', scanUsb: 'Look for drives',
      device: 'Device', bundle: 'Folder', inspect: 'Look inside', validatedManifest: 'Contents', selectAll: 'Select all', selectNone: 'Select none',
      stagingOnly: 'Copied aside first', stagingText: 'The files go to /data/bothy-imports. Nothing the Bothy is using is changed.', stage: 'Copy selected files',
      exportTitle: 'Copy Inbox files to a USB drive', exportHelp: 'Writes a folder with checksums, so another Bothy can check the files. The Inbox stays as it is.', bundleTitle: 'Name of the folder', selectInbox: 'Files from the Inbox', createBundle: 'Copy to USB',
      jobsTitle: 'Activity', jobsHelp: 'Copying goes on when you leave this page.', jobsEmpty: 'Nothing copied yet',
      trashTitle: 'Trash', trashHelp: 'Put files back, or delete them for good.',
      download: 'Download', copyDownload: 'Copy link', moveTrash: 'Trash', restore: 'Restore', remove: 'Delete for good',
      selected: 'selected', noDevice: 'No USB drive found. Plug one in, then look again.', noBundles: 'No folders from a Bothy found',
      ready: 'Ready', offline: 'Offline', files: 'files', fileOne: 'file', hiddenByFilter: 'No file matches the search.',
      hotspotKicker: 'OFFLINE ACCESS POINT', hotspotTitle: 'Connect a phone directly',
      hotspotHelp: 'The Bothy opens its own Wi-Fi, so a phone can use it without a router or the internet.',
      hotspotSwitchTitle: 'The Wi-Fi changes over.', hotspotSwitchText: 'The Bothy has one Wi-Fi radio. The hotspot ends its current Wi-Fi connection, so start it on the Bothy’s own screen or over a cable. If the phone says “No internet”, stay connected and open 10.42.0.1.',
      hotspotStatusKicker: 'STATUS', hotspotStatusTitle: 'Hotspot', network: 'Network', band: 'Band', dashboardAddress: 'Address', seenClients: 'Devices seen',
      hotspotConfigure: 'Change', hotspotApply: 'Apply hotspot settings', hotspotStop: 'Stop hotspot', restorePrevious: 'Restore previous Wi-Fi', unlockSettings: 'Unlock Settings', hotspotReady: 'Ready.',
      hotspotSetupKicker: 'SETUP', hotspotSetupTitle: 'Network and password', generate: 'Suggest one', networkName: 'Network name', hotspotPassword: 'Password', show: 'Show', hide: 'Hide', wifiBand: 'Wi-Fi band',
      band24: '2.4 GHz, works with every phone', band5: '5 GHz, shorter range', hotspotPrivacy: 'The password is only used for the connection and the QR code. It is not saved.', hotspotStart: 'Start hotspot',
      phoneJoinKicker: 'PHONE CONNECTION', phoneJoinTitle: 'Scan to join the Wi-Fi', wifiQrHint: 'Enter a password to get the QR code.', qrNetwork: 'Network',
      dashboardQrKicker: 'DASHBOARD', dashboardQrTitle: 'Then scan to open the Bothy', address: 'Address', clientsKicker: 'LOCAL DEVICES', clientsTitle: 'Devices seen by the Bothy', noClients: 'No devices yet.',
      passwordNeeded: 'Password needed', active: 'On', stopped: 'Off', restorePending: 'Going back to the Wi-Fi', unavailable: 'Not available', locked: 'Locked',
      hotspotInvalidSsid: 'Use 1–32 letters, numbers, spaces, dots, dashes or underscores for the hotspot name.',
      hotspotInvalidPassword: 'Use 8–63 letters, numbers or common punctuation for the hotspot password.',
      hotspotConfirmStart: 'Start the hotspot? The current Wi-Fi connection ends, and this page may lose the Bothy.',
      hotspotConfirmStop: 'Stop the hotspot? Connected devices are cut off. The Bothy then goes back to the Wi-Fi it used before, if it can.',
      hotspotConfirmRestore: 'Try the Wi-Fi from before again?',
      hotspotCommandSent: 'Sent. If this page lost the Bothy, open https://10.42.0.1/ or join the Wi-Fi from before.',
      hotspotSwitching: 'The Wi-Fi is changing over. Connect to BOTHY-PI and open 10.42.0.1.',
      hotspotStatusUnavailable: 'The Bothy isn’t answering right now. This is the last known state.',
      hotspotUnlockHint: 'Unlock Settings with the PIN to change the hotspot.',
      hotspotNoWifi: 'No Wi-Fi adapter found.',
    },
    de: {
      kicker: 'OFFLINE-AUSTAUSCH', title: 'Dateien',
      lead: 'Dateien mit Geräten in diesem Netz teilen, ein Telefon verbinden oder mit einem USB-Laufwerk austauschen.',
      openFrom: 'Auf einem anderen Gerät öffnen', copyLink: 'Link kopieren', copied: 'Kopiert', refresh: 'Aktualisieren', connectPhone: 'Telefon verbinden', freeLabel: 'frei',
      trustedTitle: 'Nur in einem Netz, dem du vertraust.',
      trustedText: 'Jeder, der diese Seite öffnen kann, kann den Eingang benutzen.',
      tabInbox: 'Eingang', tabHotspot: 'Hotspot', tabUsb: 'USB-Import', tabExport: 'USB-Export', tabJobs: 'Aktivität',
      inboxTitle: 'Eingang', inboxHelp: 'Hier eine Datei hochladen und auf jedem Gerät im selben Netz herunterladen.',
      trash: 'Papierkorb', dropTitle: 'Dateien hier ablegen', dropHelp: 'Oder Dateien auswählen. Maximal 2 GB pro Datei.', choose: 'Dateien wählen', cancel: 'Abbrechen',
      filterPlaceholder: 'Dateien suchen …', sort: 'Sortieren', sortNewest: 'Neueste zuerst', sortOldest: 'Älteste zuerst', sortName: 'Name', sortSize: 'Größte zuerst',
      file: 'Datei', size: 'Größe', received: 'Empfangen', actions: 'Aktionen', inboxEmptyTitle: 'Der Eingang ist leer', inboxEmptyText: 'Lade eine Datei von diesem oder einem anderen Gerät im Netz hoch.',
      usbTitle: 'Von einem USB-Laufwerk kopieren', usbHelp: 'Liest Ordner, die ein Bothy auf ein USB-Laufwerk geschrieben hat. Jede Datei wird beim Kopieren geprüft.', scanUsb: 'Laufwerke suchen',
      device: 'Gerät', bundle: 'Ordner', inspect: 'Hineinsehen', validatedManifest: 'Inhalt', selectAll: 'Alle wählen', selectNone: 'Keine wählen',
      stagingOnly: 'Erst einmal beiseite', stagingText: 'Die Dateien kommen nach /data/bothy-imports. Nichts, was der Bothy benutzt, wird verändert.', stage: 'Ausgewählte Dateien kopieren',
      exportTitle: 'Dateien aus dem Eingang auf USB kopieren', exportHelp: 'Schreibt einen Ordner mit Prüfsummen, damit ein anderer Bothy die Dateien prüfen kann. Der Eingang bleibt, wie er ist.', bundleTitle: 'Name des Ordners', selectInbox: 'Dateien aus dem Eingang', createBundle: 'Auf USB kopieren',
      jobsTitle: 'Aktivität', jobsHelp: 'Das Kopieren läuft weiter, wenn du die Seite verlässt.', jobsEmpty: 'Noch nichts kopiert',
      trashTitle: 'Papierkorb', trashHelp: 'Dateien zurückholen oder endgültig löschen.',
      download: 'Herunterladen', copyDownload: 'Link kopieren', moveTrash: 'Papierkorb', restore: 'Wiederherstellen', remove: 'Endgültig löschen',
      selected: 'ausgewählt', noDevice: 'Kein USB-Laufwerk gefunden. Stecke eins ein und suche noch einmal.', noBundles: 'Keine Ordner von einem Bothy gefunden',
      ready: 'Bereit', offline: 'Offline', files: 'Dateien', fileOne: 'Datei', hiddenByFilter: 'Keine Datei passt zur Suche.',
      hotspotKicker: 'OFFLINE-ZUGANGSPUNKT', hotspotTitle: 'Telefon direkt verbinden',
      hotspotHelp: 'Der Bothy macht ein eigenes WLAN auf, damit ein Telefon ihn ohne Router und ohne Internet benutzen kann.',
      hotspotSwitchTitle: 'Das WLAN wird gewechselt.', hotspotSwitchText: 'Der Bothy hat nur ein WLAN-Modul. Der Hotspot beendet die aktuelle WLAN-Verbindung, also starte ihn am Bildschirm des Bothy oder über ein Kabel. Meldet das Telefon „Kein Internet“, bleib verbunden und öffne 10.42.0.1.',
      hotspotStatusKicker: 'STATUS', hotspotStatusTitle: 'Hotspot', network: 'Netzwerk', band: 'Band', dashboardAddress: 'Adresse', seenClients: 'Geräte gesehen',
      hotspotConfigure: 'Ändern', hotspotApply: 'Hotspot-Einstellungen anwenden', hotspotStop: 'Hotspot stoppen', restorePrevious: 'Vorheriges WLAN wiederherstellen', unlockSettings: 'Einstellungen entsperren', hotspotReady: 'Bereit.',
      hotspotSetupKicker: 'EINRICHTUNG', hotspotSetupTitle: 'Netzwerk und Passwort', generate: 'Vorschlagen', networkName: 'Name des Netzes', hotspotPassword: 'Passwort', show: 'Anzeigen', hide: 'Verbergen', wifiBand: 'WLAN-Band',
      band24: '2,4 GHz, geht mit jedem Telefon', band5: '5 GHz, kürzere Reichweite', hotspotPrivacy: 'Das Passwort dient nur der Verbindung und dem QR-Code. Es wird nicht gespeichert.', hotspotStart: 'Hotspot starten',
      phoneJoinKicker: 'TELEFONVERBINDUNG', phoneJoinTitle: 'Scannen und ins WLAN gehen', wifiQrHint: 'Gib ein Passwort ein, dann erscheint der QR-Code.', qrNetwork: 'Netzwerk',
      dashboardQrKicker: 'DASHBOARD', dashboardQrTitle: 'Danach scannen und Bothy öffnen', address: 'Adresse', clientsKicker: 'LOKALE GERÄTE', clientsTitle: 'Vom Bothy gesehene Geräte', noClients: 'Noch keine Geräte.',
      passwordNeeded: 'Passwort fehlt', active: 'An', stopped: 'Aus', restorePending: 'Zurück ins WLAN', unavailable: 'Nicht verfügbar', locked: 'Gesperrt',
      hotspotInvalidSsid: 'Für den Hotspot-Namen 1–32 Buchstaben, Zahlen, Leerzeichen, Punkte, Bindestriche oder Unterstriche verwenden.',
      hotspotInvalidPassword: 'Für das Hotspot-Passwort 8–63 Buchstaben, Zahlen oder übliche Satzzeichen verwenden.',
      hotspotConfirmStart: 'Hotspot starten? Die aktuelle WLAN-Verbindung endet, und diese Seite kann den Bothy verlieren.',
      hotspotConfirmStop: 'Hotspot stoppen? Verbundene Geräte werden getrennt. Der Bothy geht dann zurück ins vorige WLAN, wenn es geht.',
      hotspotConfirmRestore: 'Das vorige WLAN noch einmal versuchen?',
      hotspotCommandSent: 'Gesendet. Hat diese Seite den Bothy verloren, öffne https://10.42.0.1/ oder geh ins vorige WLAN.',
      hotspotSwitching: 'Das WLAN wird gewechselt. Verbinde dich mit BOTHY-PI und öffne 10.42.0.1.',
      hotspotStatusUnavailable: 'Der Bothy antwortet gerade nicht. Das ist der letzte bekannte Stand.',
      hotspotUnlockHint: 'Entsperre die Einstellungen mit der PIN, um den Hotspot zu ändern.',
      hotspotNoWifi: 'Kein WLAN-Modul gefunden.',
    },
  };

  function lang() {
    try { return String(localStorage.getItem('bothy.lang') || document.documentElement.lang || 'en').toLowerCase().startsWith('de') ? 'de' : 'en'; }
    catch (_) { return 'en'; }
  }
  function t(key) { return copy[lang()][key] || copy.en[key] || key; }
  function esc(value) { return String(value ?? '').replace(/[&<>'"]/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;' }[c])); }
  function bytes(value) {
    let amount = Number(value) || 0; const units = ['B','KB','MB','GB','TB']; let i = 0;
    while (amount >= 1024 && i < units.length - 1) { amount /= 1024; i += 1; }
    const digits = i === 0 ? 0 : amount >= 100 ? 0 : amount >= 10 ? 1 : 2;
    return `${amount.toFixed(digits)} ${units[i]}`;
  }
  function when(value) { if (!value) return '—'; const d = new Date(value); return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString(document.documentElement.lang.startsWith('de')?'de-DE':'en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}); }

  function toast(message, kind = 'success') {
    const box = $('transferToast'); if (!box) return;
    box.textContent = message; box.dataset.kind = kind; box.hidden = false;
    clearTimeout(toast.timer); toast.timer = setTimeout(() => { box.hidden = true; }, 4600);
  }
  function setBadge(id, label, stateName = 'neutral') {
    const badge = $(id); if (!badge) return;
    badge.textContent = label; badge.dataset.cdState = stateName; badge.setAttribute('data-cd-ui-badge', '');
  }
  function setHotspotMessage(message, kind = '') {
    const element = $('hotspotMessage'); if (!element) return;
    element.textContent = message || t('hotspotReady'); element.dataset.kind = kind;
  }
  function setBusy(button, busy, text = '') {
    if (!button) return;
    if (busy) { button.dataset.originalText = button.textContent; button.textContent = text || (lang() === 'de' ? 'Wird ausgeführt…' : 'Working…'); }
    else if (button.dataset.originalText) { button.textContent = button.dataset.originalText; delete button.dataset.originalText; }
    button.disabled = busy;
  }

  async function transferApi(path, options = {}) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeout || 30000);
    try {
      const headers = { ...(options.headers || {}) };
      if (options.body && !(options.body instanceof Blob) && !(options.body instanceof FormData) && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
      const response = await fetch(`${TRANSFER_API}${path}`, { cache: 'no-store', credentials: 'same-origin', ...options, headers, signal: controller.signal });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(data.error || `HTTP ${response.status}`);
      return data;
    } catch (error) {
      if (error.name === 'AbortError') throw new Error(lang() === 'de' ? 'Zeitüberschreitung' : 'Request timed out');
      throw error;
    } finally { clearTimeout(timeout); }
  }

  async function settingsAuth() {
    const response = await fetch(`${SETTINGS_API}/auth/status`, { cache: 'no-store', credentials: 'same-origin' });
    const data = await response.json().catch(() => ({}));
    state.authenticated = Boolean(response.ok && data.authenticated);
    state.csrf = state.authenticated ? String(data.csrf_token || '') : '';
    return data;
  }
  async function settingsRequest(path, options = {}) {
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    if (state.csrf) headers['X-Bothy-CSRF'] = state.csrf;
    const response = await fetch(`${SETTINGS_API}${path}`, { cache: 'no-store', credentials: 'same-origin', ...options, headers });
    const data = await response.json().catch(() => ({}));
    const error = new Error(data.error || data.message || `HTTP ${response.status}`); error.status = response.status;
    if (!response.ok || data.ok === false) throw error;
    return data;
  }
  async function connectivityAction(action, payload = {}) {
    return window.BothyProtectedAPI.settingsConnectivity({ action, ...payload });
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); }
    catch (_) {
      const input = document.createElement('textarea'); input.value = text; input.style.position = 'fixed'; input.style.opacity = '0';
      document.body.append(input); input.select(); document.execCommand('copy'); input.remove();
    }
  }

  function applyLanguage() {
    document.querySelectorAll('[data-i18n]').forEach((node) => { const value = t(node.dataset.i18n); if (value) node.textContent = value; });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((node) => { const value = t(node.dataset.i18nPlaceholder); if (value) node.setAttribute('placeholder', value); });
    renderInbox(); renderTrash(); renderMounts(); renderManifest(); renderExportItems(); renderJobs(); renderHotspot();
  }
  function currentAddress() { return `${location.protocol}//${location.host}/transfer/`; }

  async function loadHealth() {
    const ring = $('transferStorageRing');
    try {
      const data = await transferApi('/health');
      setBadge('transferApiBadge', t('ready'), 'ready');
      const free = Number(data.storage?.free);
      const total = Number(data.storage?.total);
      const usedRatio = Number.isFinite(free) && Number.isFinite(total) && total > 0
        ? Math.min(1, Math.max(0, (total - free) / total))
        : 0;
      if (ring) {
        ring.style.setProperty('--used', `${usedRatio * 360}deg`);
        ring.dataset.state = 'ready';
        ring.title = Number.isFinite(free) && Number.isFinite(total)
          ? `${bytes(free)} ${t('freeLabel').toLocaleLowerCase()} · ${bytes(total)} total`
          : 'Local storage';
      }
      $('transferStorage').textContent = Number.isFinite(free)
        ? `${(free / 1024 ** 3).toFixed(1)} GB`
        : '--';
    } catch (error) {
      setBadge('transferApiBadge', t('offline'), 'failed');
      $('transferStorage').textContent = '--';
      if (ring) {
        ring.style.setProperty('--used', '0deg');
        ring.dataset.state = 'failed';
        ring.title = error.message;
      }
    }
  }

  function filteredInbox() {
    const query = String($('inboxFilter')?.value || '').trim().toLocaleLowerCase();
    const sort = $('inboxSort')?.value || 'newest';
    const rows = state.inbox.filter((item) => !query || String(item.name || '').toLocaleLowerCase().includes(query) || String(item.sha256 || '').includes(query));
    rows.sort((a,b) => {
      if (sort === 'oldest') return String(a.created_utc || '').localeCompare(String(b.created_utc || ''));
      if (sort === 'name') return String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' });
      if (sort === 'size') return Number(b.size || 0) - Number(a.size || 0);
      return String(b.created_utc || '').localeCompare(String(a.created_utc || ''));
    });
    return rows;
  }
  async function loadInbox() {
    try { const data = await transferApi('/inbox'); state.inbox = data.items || []; renderInbox(); renderExportItems(); }
    catch (error) { toast(`Inbox: ${error.message}`, 'error'); }
  }
  function renderInbox() {
    if (!$('inboxRows')) return;
    const rows = filteredInbox();
    const total = state.inbox.reduce((sum,item) => sum + Number(item.size || 0), 0);
    $('inboxSummary').textContent = `${state.inbox.length} ${state.inbox.length === 1 ? t('fileOne') : t('files')} · ${bytes(total)}`;
    $('inboxRows').innerHTML = rows.map((item) => `<tr>
      <td><div class="transfer-file-name"><strong${item.sha256 ? ` title="SHA-256: ${esc(item.sha256)}"` : ''}>${esc(item.name)}</strong><small>${esc(item.client || 'LAN')}</small>${/[.]bothy-pack[.]zip$/i.test(item.name || '') ? `<button class="tpk-inbox-link" type="button" data-pack-id="${esc(item.id)}">${lang()==='de'?'Pack-Datei · unter Pakete installieren':'Pack file · install it in Packs'}</button>` : ''}</div></td>
      <td>${bytes(item.size)}</td>
      <td>${esc(when(item.created_utc))}</td>
      <td><div class="transfer-row-actions">
        <a class="cf-btn transfer-compact" data-cd-ui-button href="${TRANSFER_API}/inbox/${encodeURIComponent(item.id)}/download" download>${t('download')}</a>
        <button class="cf-btn transfer-compact" data-cd-ui-button type="button" data-copy-id="${esc(item.id)}">${t('copyDownload')}</button>
        <button class="cf-btn transfer-compact" data-cd-ui-button type="button" data-trash-id="${esc(item.id)}">${t('moveTrash')}</button>
      </div></td></tr>`).join('');
    const empty = $('inboxEmpty'); empty.hidden = rows.length > 0;
    if (!state.inbox.length) { empty.querySelector('strong').textContent = t('inboxEmptyTitle'); empty.querySelector('span').textContent = t('inboxEmptyText'); }
    else if (!rows.length) { empty.querySelector('strong').textContent = t('hiddenByFilter'); empty.querySelector('span').textContent = ''; }
    document.querySelectorAll('[data-trash-id]').forEach((b) => { b.onclick = () => trashItem(b.dataset.trashId); });
    // BOTHY_PACK_MANAGER_V1: a pack file opens Packs, where it can be installed.
    document.querySelectorAll('[data-pack-id]').forEach((b) => { b.onclick = () => { showTab('packs'); window.BothyPackManager?.focusFile(b.dataset.packId); }; });
    document.querySelectorAll('[data-copy-id]').forEach((b) => { b.onclick = async () => { await copyText(`${location.origin}${TRANSFER_API}/inbox/${encodeURIComponent(b.dataset.copyId)}/download`); toast(t('copied')); }; });
  }
  async function trashItem(id) {
    if (!confirm(lang() === 'de' ? 'Diese Datei in den Papierkorb verschieben?' : 'Move this file to Trash?')) return;
    try { await transferApi(`/inbox/${encodeURIComponent(id)}/trash`, { method:'POST', body:'{}' }); await loadInbox(); toast(lang()==='de'?'Datei in den Papierkorb verschoben.':'File moved to Trash.'); }
    catch (error) { toast(error.message,'error'); }
  }
  async function openTrash() {
    try { const data = await transferApi('/trash'); state.trash = data.items || []; renderTrash(); $('trashDialog').showModal(); }
    catch (error) { toast(error.message,'error'); }
  }
  function renderTrash() {
    const root = $('trashRows'); if (!root) return;
    root.innerHTML = state.trash.length ? state.trash.map((item) => `<article class="transfer-trash-item">
      <div><strong>${esc(item.name)}</strong><small>${bytes(item.size)} · ${esc(when(item.trashed_utc || item.created_utc))}</small></div>
      <div><button class="cf-btn transfer-compact" data-cd-ui-button type="button" data-restore-id="${esc(item.id)}">${t('restore')}</button><button class="cf-btn danger transfer-compact" data-cd-ui-button type="button" data-purge-id="${esc(item.id)}">${t('remove')}</button></div>
      </article>`).join('') : `<div class="transfer-empty"><strong>${lang()==='de'?'Papierkorb ist leer':'Trash is empty'}</strong></div>`;
    root.querySelectorAll('[data-restore-id]').forEach((b) => { b.onclick = () => restoreItem(b.dataset.restoreId); });
    root.querySelectorAll('[data-purge-id]').forEach((b) => { b.onclick = () => purgeItem(b.dataset.purgeId); });
  }
  async function restoreItem(id) {
    try { await transferApi(`/trash/${encodeURIComponent(id)}/restore`, { method:'POST', body:'{}' }); const data=await transferApi('/trash'); state.trash=data.items||[]; renderTrash(); await loadInbox(); toast(lang()==='de'?'Datei wiederhergestellt.':'File restored.'); }
    catch (error) { toast(error.message,'error'); }
  }
  async function purgeItem(id) {
    const answer = prompt(lang()==='de'?'Zum endgültigen Löschen DELETE eingeben:':'Type DELETE to permanently remove this file:');
    if (answer !== 'DELETE') return;
    try { await transferApi(`/trash/${encodeURIComponent(id)}/purge`, { method:'POST', body:JSON.stringify({confirm:'DELETE'}) }); const data=await transferApi('/trash'); state.trash=data.items||[]; renderTrash(); toast(lang()==='de'?'Datei endgültig gelöscht.':'File permanently removed.'); }
    catch (error) { toast(error.message,'error'); }
  }

  function queueUploads(files) {
    for (const file of files) { if (file.size > MAX_UPLOAD) toast(`${file.name}: larger than 2 GB`,'error'); else state.uploadQueue.push(file); }
    runUploadQueue();
  }
  function runUploadQueue() {
    if (state.uploading || !state.uploadQueue.length) return;
    const file=state.uploadQueue.shift(); state.uploading=true;
    const panel=$('uploadProgress'), bar=$('uploadBar'), percent=$('uploadPercent'); panel.hidden=false; $('uploadName').textContent=file.name; bar.value=0; percent.textContent='0%';
    const xhr=new XMLHttpRequest(); state.xhr=xhr; xhr.open('PUT',`${TRANSFER_API}/inbox/upload?name=${encodeURIComponent(file.name)}`); xhr.setRequestHeader('Content-Type','application/octet-stream');
    xhr.upload.onprogress=(event)=>{ if(event.lengthComputable){const v=Math.round(event.loaded*100/event.total);bar.value=v;percent.textContent=`${v}%`;}};
    const finish=()=>{state.uploading=false;state.xhr=null;if(state.uploadQueue.length)runUploadQueue();else panel.hidden=true;};
    xhr.onload=async()=>{let data={};try{data=JSON.parse(xhr.responseText||'{}');}catch(_){data={};}if(xhr.status>=200&&xhr.status<300){toast(`${file.name}: uploaded`);await loadInbox();await loadHealth();}else toast(data.error||`${file.name}: upload failed`,'error');finish();};
    xhr.onerror=()=>{toast(`${file.name}: network error`,'error');finish();}; xhr.onabort=()=>{toast(`${file.name}: cancelled`,'error');finish();}; xhr.send(file);
  }

  // BOTHY_USB_AUTOSHOW_V1_BEGIN
  let usbPollTimer = null;
  let usbMountSignature = '';
  function usbPanelVisible(){
    return Boolean(document.querySelector('[data-panel="usb"]:not([hidden]),[data-panel="export"]:not([hidden])'));
  }
  function usbSignature(mounts){
    return JSON.stringify((mounts||[]).map((mount)=>[
      mount.id,mount.path,mount.label,mount.fs_type,Boolean(mount.writable),mount.free_gb,mount.total_gb,
      (mount.bundles||[]).map((bundle)=>[bundle.manifest,Boolean(bundle.valid),bundle.item_count,bundle.error||''])
    ]));
  }
  async function loadUsb(force=false,quiet=false) {
    if (state.usbLoaded && !force) return;
    try {
      const data=await transferApi('/usb',{timeout:45000});
      const mounts=data.mounts||[];
      const signature=usbSignature(mounts);
      state.mounts=mounts;
      state.usbLoaded=true;
      if(signature!==usbMountSignature){usbMountSignature=signature;renderMounts();}
    }
    catch(error){
      const changed=state.mounts.length>0||usbMountSignature!=='';
      state.mounts=[];state.usbLoaded=false;usbMountSignature='';
      if(changed)renderMounts();
      if(!quiet)toast(`USB: ${error.message}`,'error');
    }
  }
  function scheduleUsbPoll(delay=2500){
    clearTimeout(usbPollTimer);
    if(!usbPanelVisible())return;
    usbPollTimer=setTimeout(async()=>{
      if(!document.hidden)await loadUsb(true,true);
      scheduleUsbPoll();
    },delay);
  }
  // BOTHY_USB_AUTOSHOW_V1_END
  function mountLabel(mount){return [mount.label,mount.fs_type,`${mount.free_gb} GB free`,mount.writable?null:'read-only'].filter(Boolean).join(' · ');}
  function renderMounts(){
    const previousUsb=$('usbDevice')?.value||'';
    const previousExport=$('exportDevice')?.value||'';
    const previousBundle=$('usbBundle')?.value||'';
    const options=state.mounts.map((m)=>`<option value="${esc(m.id)}">${esc(mountLabel(m))}</option>`).join('');
    if($('usbDevice')){
      $('usbDevice').innerHTML=options||`<option value="">${esc(t('noDevice'))}</option>`;
      if(previousUsb&&[...$('usbDevice').options].some((option)=>option.value===previousUsb))$('usbDevice').value=previousUsb;
    }
    if($('exportDevice')){
      $('exportDevice').innerHTML=options||`<option value="">${esc(t('noDevice'))}</option>`;
      if(previousExport&&[...$('exportDevice').options].some((option)=>option.value===previousExport))$('exportDevice').value=previousExport;
    }
    renderBundles();
    if(previousBundle&&$('usbBundle')&&[...$('usbBundle').options].some((option)=>option.value===previousBundle))$('usbBundle').value=previousBundle;
    updateDeviceNote();
  }
  function selectedMount(id){const select=$(id);return select?state.mounts.find((item)=>item.id===select.value)||null:null;}
  function updateDeviceNote(){const mount=selectedMount('usbDevice');$('usbDeviceNote').textContent=mount?`${mount.path} · ${mount.fs_type||'filesystem'} · ${mount.free_gb} GB free · ${mount.writable?'writable':'read-only'}`:t('noDevice');}
  function renderBundles(){
    if(!$('usbBundle'))return;const mount=selectedMount('usbDevice'),bundles=mount?.bundles||[];
    $('usbBundle').innerHTML=bundles.map((b)=>`<option value="${esc(b.manifest)}" ${b.valid?'':'disabled'}>${esc(b.title)} · ${b.item_count} item(s)${b.valid?'':` · invalid: ${esc(b.error||'')}`}</option>`).join('')||`<option value="">${esc(t('noBundles'))}</option>`;
    state.manifest=null;$('manifestPanel').hidden=true;
  }
  async function inspectBundle(){
    const mount=selectedMount('usbDevice'),manifest=$('usbBundle').value;if(!mount||!manifest)return toast(lang()==='de'?'Ein gültiges USB-Paket auswählen.':'Select a valid USB bundle.','error');
    try{const data=await transferApi('/usb/inspect',{method:'POST',body:JSON.stringify({mount_id:mount.id,manifest}),timeout:60000});state.manifest=data.manifest;renderManifest();}catch(error){toast(error.message,'error');}
  }
  function renderManifest(){
    const manifest=state.manifest;if(!manifest){if($('manifestPanel'))$('manifestPanel').hidden=true;return;}
    $('manifestPanel').hidden=false;$('manifestTitle').textContent=manifest.title;$('manifestSummary').textContent=`${manifest.items.length} item(s) · ${bytes(manifest.total_size)} · ${manifest.bundle_id}`;
    $('manifestItems').innerHTML=manifest.items.map((item)=>`<label class="transfer-select-item"><input type="checkbox" checked data-bundle-id="${esc(item.id)}" data-size="${Number(item.size)||0}"/><span><strong>${esc(item.name)}</strong><span>${bytes(item.size)}</span></span><span class="transfer-kind">${esc(item.kind)}</span></label>`).join('');
    document.querySelectorAll('[data-bundle-id]').forEach((node)=>{node.onchange=updateBundleSelection;});updateBundleSelection();
  }
  function updateBundleSelection(){const nodes=[...document.querySelectorAll('[data-bundle-id]:checked')];const total=nodes.reduce((s,n)=>s+Number(n.dataset.size||0),0);$('bundleSelectionSummary').textContent=`${nodes.length} ${t('selected')} · ${bytes(total)}`;}
  async function stageBundle(){
    const mount=selectedMount('usbDevice'),manifest=$('usbBundle').value;if(!mount||!manifest||!state.manifest)return;const ids=[...document.querySelectorAll('[data-bundle-id]:checked')].map((n)=>n.dataset.bundleId);
    if(!ids.length)return toast(lang()==='de'?'Mindestens ein Paketobjekt auswählen.':'Select at least one bundle item.','error');
    if(!confirm(lang()==='de'?`${ids.length} Objekt(e) nach /data/bothy-imports kopieren? Aktive Datenbestände bleiben unverändert.`:`Stage ${ids.length} item(s) to /data/bothy-imports? No active dataset will be changed.`))return;
    try{await transferApi('/usb/stage',{method:'POST',body:JSON.stringify({mount_id:mount.id,manifest,item_ids:ids})});toast(lang()==='de'?'Bereitstellungsauftrag gestartet.':'Staging job started.');showTab('jobs');await loadJobs();}catch(error){toast(error.message,'error');}
  }
  function renderExportItems(){
    if(!$('exportItems'))return;$('exportItems').innerHTML=state.inbox.length?state.inbox.map((item)=>`<label class="transfer-select-item"><input type="checkbox" checked data-export-id="${esc(item.id)}" data-size="${Number(item.size)||0}"/><span><strong>${esc(item.name)}</strong><span>${bytes(item.size)}</span></span></label>`).join(''):`<div class="transfer-empty"><strong>${t('inboxEmptyTitle')}</strong></div>`;
    document.querySelectorAll('[data-export-id]').forEach((node)=>{node.onchange=updateExportSelection;});updateExportSelection();
  }
  function updateExportSelection(){const nodes=[...document.querySelectorAll('[data-export-id]:checked')];const total=nodes.reduce((s,n)=>s+Number(n.dataset.size||0),0);if($('exportSelectionSummary'))$('exportSelectionSummary').textContent=`${nodes.length} ${t('selected')} · ${bytes(total)}`;}
  async function exportUsb(){
    const mount=selectedMount('exportDevice'),ids=[...document.querySelectorAll('[data-export-id]:checked')].map((n)=>n.dataset.exportId);
    if(!mount)return toast(lang()==='de'?'Ein beschreibbares USB-Gerät auswählen.':'Select a writable USB device.','error');if(!mount.writable)return toast(lang()==='de'?'Das ausgewählte USB-Gerät ist schreibgeschützt.':'The selected USB device is read-only.','error');if(!ids.length)return toast(lang()==='de'?'Mindestens eine Inbox-Datei auswählen.':'Select at least one Inbox file.','error');
    if(!confirm(lang()==='de'?`${ids.length} Inbox-Datei(en) als geprüftes Paket nach ${mount.label} kopieren?`:`Copy ${ids.length} Inbox file(s) to ${mount.label} as a verified bundle?`))return;
    try{await transferApi('/usb/export',{method:'POST',body:JSON.stringify({mount_id:mount.id,item_ids:ids,title:$('exportBundleTitle').value})});toast(lang()==='de'?'USB-Exportauftrag gestartet.':'USB export job started.');showTab('jobs');await loadJobs();}catch(error){toast(error.message,'error');}
  }

  async function loadJobs(){try{const data=await transferApi('/jobs');state.jobs=data.jobs||[];renderJobs();scheduleJobPoll();}catch(error){toast(`Activity: ${error.message}`,'error');}}
  const JOB_STATES={queued:['Waiting','Wartet'],running:['Copying','Kopiert'],completed:['Done','Fertig'],failed:['Failed','Fehlgeschlagen'],cancelled:['Stopped','Abgebrochen'],interrupted:['Interrupted','Unterbrochen']};
  const jobState=(name)=>(JOB_STATES[name]||[name,name])[lang()==='de'?1:0];
  function renderJobs(){
    const root=$('jobRows');if(!root)return;
    root.innerHTML=state.jobs.map((job)=>`<article class="transfer-job" data-state="${esc(job.state)}"><header><div><strong>${esc(job.label)}</strong>${job.message&&job.message!==jobState(job.state)?`<span>${esc(job.message)}</span>`:''}</div><span class="cf-badge" data-cd-ui-badge data-cd-state="${job.state==='completed'?'ready':job.state==='failed'?'failed':job.state==='running'?'warning':'neutral'}">${esc(jobState(job.state))}</span></header><progress max="100" value="${Number(job.progress)||0}"></progress><small>${Number(job.progress)||0}% · ${bytes(job.bytes_done)} / ${bytes(job.bytes_total)} · ${esc(when(job.updated_utc))}${job.result?.path?` · ${esc(job.result.path)}`:''}</small></article>`).join('');
    $('jobsEmpty').hidden=state.jobs.length>0;
  }
  function scheduleJobPoll(){clearTimeout(state.poll);if(state.jobs.some((job)=>['queued','running'].includes(job.state)))state.poll=setTimeout(loadJobs,1500);}

  function revokeQr(kind){if(state.qrUrls[kind]){URL.revokeObjectURL(state.qrUrls[kind]);state.qrUrls[kind]='';}}
  async function renderQr(kind,text,alt){
    const root=$(kind==='wifi'?'wifiQr':'dashboardQr');if(!root)return;
    revokeQr(kind);
    if(!text){root.innerHTML=`<div class="transfer-qr-placeholder">${esc(t('wifiQrHint'))}</div>`;return;}
    try{
      const response=await fetch(`${TRANSFER_API}/qr`,{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({text})});
      if(!response.ok)throw new Error(`QR HTTP ${response.status}`);const blob=await response.blob();const url=URL.createObjectURL(blob);state.qrUrls[kind]=url;
      root.innerHTML='';const image=document.createElement('img');image.src=url;image.alt=alt;root.append(image);
    }catch(error){root.innerHTML=`<div class="transfer-qr-placeholder">${esc(error.message)}</div>`;}
  }
  function wifiQrEscape(value){return String(value).replace(/([\\;,:"])/g,'\\$1');}
  function renderWifiQr(){
    const ssid=String($('hotspotName')?.value||'').trim();const password=String($('hotspotPassword')?.value||'');
    $('wifiQrNetwork').textContent=ssid||'--';
    if(!SSID_RE.test(ssid)||!PASSWORD_RE.test(password)){setBadge('wifiQrState',t('passwordNeeded'),'warning');renderQr('wifi','',t('phoneJoinTitle'));return;}
    setBadge('wifiQrState',t('ready'),'ready');renderQr('wifi',`WIFI:T:WPA;S:${wifiQrEscape(ssid)};P:${wifiQrEscape(password)};H:false;;`,`${t('phoneJoinTitle')}: ${ssid}`);
  }
  function renderDashboardQr(url=HOTSPOT_URL){
    const normalized=url||HOTSPOT_URL;$('dashboardQrUrl').textContent=normalized;$('hotspotUrl').textContent=normalized;renderQr('dashboard',normalized,t('dashboardQrTitle'));
  }
  function generateHotspotPassword(){
    const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%+-_';const values=new Uint32Array(16);
    if(window.crypto?.getRandomValues)window.crypto.getRandomValues(values);else for(let i=0;i<values.length;i+=1)values[i]=Math.floor(Math.random()*0xffffffff);
    $('hotspotPassword').value=Array.from(values,(value)=>alphabet[value%alphabet.length]).join('');$('hotspotPassword').type='text';$('hotspotShowPassword').textContent=t('hide');$('hotspotShowPassword').setAttribute('aria-pressed','true');renderWifiQr();
  }
  function scheduleHotspotPoll(delay = 5000) {
    clearTimeout(state.hotspotPoll);
    const panel = document.querySelector('[data-panel="hotspot"]');
    if (!panel || panel.hidden || document.hidden) return;
    state.hotspotPoll = setTimeout(() => loadHotspot({ quiet: true }), delay);
  }
  async function readHotspotStatus(prompt = false) {
    if (prompt) await window.BothyProtectedAPI.ensureUnlocked();
    await settingsAuth();
    if (!state.authenticated) {
      const error = new Error(t('hotspotUnlockHint'));
      error.status = 401;
      throw error;
    }
    const data = await settingsRequest('/connectivity');
    return data.hotspot || null;
  }
  async function loadHotspot({ quiet = false } = {}) {
    try {
      const hotspot = await readHotspotStatus(!quiet);
      state.hotspot = hotspot;
      renderHotspot();
      if (!quiet) setHotspotMessage(hotspot?.message || t('hotspotReady'), hotspot?.active ? 'success' : '');
    } catch (error) {
      /* Do not reset a last confirmed ACTIVE state to STOPPED just because the
         browser briefly lost the old Wi-Fi path while NetworkManager switched
         into access-point mode. */
      renderHotspot();
      setHotspotMessage(
        error.status === 401 ? t('hotspotUnlockHint') : (state.hotspot ? t('hotspotStatusUnavailable') : error.message),
        state.hotspot?.active ? 'warning' : 'error'
      );
    } finally {
      scheduleHotspotPoll(state.hotspot?.active ? 3500 : 7000);
    }
  }
  function renderHotspot() {
    const hotspot = state.hotspot || {};
    const active = Boolean(hotspot.active);
    const restorePending = Boolean(hotspot.restore_pending);
    const clients = Array.isArray(hotspot.clients) ? hotspot.clients : [];
    const panel = document.querySelector('[data-panel="hotspot"]');
    if (panel) panel.dataset.hotspotActive = String(active);

    if (hotspot.ssid && !$('hotspotName')?.dataset.userChanged) $('hotspotName').value = hotspot.ssid;
    else if (hotspot.suggested_ssid && !$('hotspotName')?.value) $('hotspotName').value = hotspot.suggested_ssid;
    if (hotspot.band && !$('hotspotBandSelect')?.dataset.userChanged) $('hotspotBandSelect').value = hotspot.band === 'a' ? 'a' : 'bg';

    const url = hotspot.url || HOTSPOT_URL;
    $('hotspotSsid').textContent = hotspot.ssid || hotspot.suggested_ssid || '--';
    $('hotspotBand').textContent = hotspot.band_label || (hotspot.band === 'a' ? '5 GHz' : '2.4 GHz');
    $('hotspotClientCount').textContent = String(Number(hotspot.client_count) || clients.length || 0);
    $('hotspotClientBadge').textContent = String(Number(hotspot.client_count) || clients.length || 0);

    setBadge('hotspotBadge', active ? t('active') : restorePending ? t('restorePending') : hotspot.available === false ? t('unavailable') : state.authenticated ? t('stopped') : t('locked'), active ? 'ready' : restorePending ? 'warning' : hotspot.available === false ? 'failed' : state.authenticated ? 'neutral' : 'warning');
    setBadge('hotspotState', active ? t('active') : restorePending ? t('restorePending') : hotspot.available === false ? t('unavailable') : t('stopped'), active ? 'ready' : restorePending ? 'warning' : hotspot.available === false ? 'failed' : 'neutral');

    $('hotspotStop').hidden = !active && !restorePending;
    $('hotspotStop').textContent = restorePending && !active ? t('restorePrevious') : t('hotspotStop');
    $('hotspotStop').classList.toggle('danger', active);
    $('hotspotStop').classList.toggle('primary', restorePending && !active);
    $('hotspotConfigure').hidden = !state.authenticated;
    $('hotspotUnlock').hidden = state.authenticated;
    $('hotspotStart').textContent = active ? t('hotspotApply') : t('hotspotStart');

    const disabled = state.hotspotBusy || !state.authenticated || hotspot.available === false || Boolean(hotspot.radio?.hard_blocked);
    $('hotspotStart').disabled = disabled;
    $('hotspotConfigure').disabled = disabled;
    $('hotspotStop').disabled = state.hotspotBusy;

    $('hotspotClients').innerHTML = clients.length
      ? clients.map((client) => `<article class="transfer-client-item"><strong>${esc(client.ip || 'client')}</strong><small>${esc(client.mac || '')}${client.state ? ` · ${esc(client.state)}` : ''}</small></article>`).join('')
      : `<div class="transfer-empty"><strong>${t('noClients')}</strong></div>`;

    renderDashboardQr(url);
    renderWifiQr();
  }
  async function confirmHotspotState(expectedActive, attempts = 8) {
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try {
        const hotspot = await readHotspotStatus();
        state.hotspot = hotspot;
        renderHotspot();
        if (Boolean(hotspot?.active) === expectedActive) return true;
      } catch (_) {
        /* A temporary disconnect is expected while the single Wi-Fi radio changes mode. */
      }
      await new Promise((resolve) => setTimeout(resolve, 900 + attempt * 250));
    }
    return false;
  }
  async function startHotspot(event) {
    event.preventDefault();
    if (state.hotspotBusy) return;
    const ssid = String($('hotspotName').value || '').trim();
    const password = String($('hotspotPassword').value || '');
    const band = String($('hotspotBandSelect').value || 'bg');
    if (!SSID_RE.test(ssid) || new TextEncoder().encode(ssid).length > 32) {
      setHotspotMessage(t('hotspotInvalidSsid'), 'error');
      $('hotspotName').focus();
      return;
    }
    if (!PASSWORD_RE.test(password)) {
      setHotspotMessage(t('hotspotInvalidPassword'), 'error');
      $('hotspotPassword').focus();
      return;
    }
    if (!confirm(t('hotspotConfirmStart'))) return;

    state.hotspotBusy = true;
    setBusy($('hotspotStart'), true);
    setBusy($('hotspotConfigure'), true);
    setHotspotMessage(lang() === 'de' ? 'Hotspot wird gestartet…' : 'Starting hotspot…');
    try {
      const response = await connectivityAction('wifi-hotspot-start', { ssid, password, band });
      state.hotspot = response.details?.hotspot || response.hotspot || state.hotspot;
      const confirmed = state.hotspot?.active || await confirmHotspotState(true, 5);
      setHotspotMessage(confirmed ? (response.message || t('hotspotCommandSent')) : t('hotspotSwitching'), confirmed ? 'success' : 'warning');
    } catch (error) {
      const confirmed = await confirmHotspotState(true, 7);
      if (confirmed) {
        setHotspotMessage(t('hotspotCommandSent'), 'success');
      } else if (error instanceof TypeError || !error.status || !navigator.onLine) {
        /* Optimistically retain a pending AP state instead of showing a false
           red failure during the intentional network cutover. */
        state.hotspot = { ...(state.hotspot || {}), ssid, band, band_label: band === 'a' ? '5 GHz' : '2.4 GHz', url: HOTSPOT_URL };
        renderHotspot();
        setHotspotMessage(t('hotspotSwitching'), 'warning');
        toast(t('hotspotSwitching'));
      } else {
        setHotspotMessage(error.message, 'error');
      }
    } finally {
      state.hotspotBusy = false;
      setBusy($('hotspotStart'), false);
      setBusy($('hotspotConfigure'), false);
      renderHotspot();
      scheduleHotspotPoll(1800);
    }
  }
  async function stopHotspot() {
    const restoreOnly = Boolean(state.hotspot?.restore_pending) && !state.hotspot?.active;
    if (state.hotspotBusy || !confirm(t(restoreOnly ? 'hotspotConfirmRestore' : 'hotspotConfirmStop'))) return;
    state.hotspotBusy = true;
    setBusy($('hotspotStop'), true);
    setHotspotMessage(lang() === 'de' ? 'Hotspot wird gestoppt…' : 'Stopping hotspot…');
    try {
      const response = await connectivityAction('wifi-hotspot-stop', { restore_previous: true });
      state.hotspot = response.details?.hotspot || response.hotspot || state.hotspot;
      const confirmed = !state.hotspot?.active || await confirmHotspotState(false, 5);
      setHotspotMessage(confirmed ? (response.message || t('hotspotCommandSent')) : t('hotspotSwitching'), confirmed ? 'success' : 'warning');
    } catch (error) {
      const confirmed = await confirmHotspotState(false, 7);
      if (confirmed) setHotspotMessage(t('hotspotCommandSent'), 'success');
      else if (error instanceof TypeError || !error.status || !navigator.onLine) setHotspotMessage(t('hotspotSwitching'), 'warning');
      else setHotspotMessage(error.message, 'error');
    } finally {
      state.hotspotBusy = false;
      setBusy($('hotspotStop'), false);
      renderHotspot();
      scheduleHotspotPoll(1800);
    }
  }

  function scrollPanelIntoView(name){
    const panel=document.querySelector(`[data-panel="${name}"]`);if(!panel)return;
    // Below the bars across the top: the top bar, or in Rugged the status line (its top bar is a side rail).
    const offset=[$('cf-header'),$('rg-strip')].reduce((max,bar)=>{const r=bar?.getBoundingClientRect();return r&&r.height&&r.top<=1&&r.width>=innerWidth/2?Math.max(max,r.bottom):max;},0)+12;
    const top=Math.max(0,window.scrollY+panel.getBoundingClientRect().top-offset);
    const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({top,behavior:reduced?'auto':'smooth'});
  }
  function showTab(name){
    document.querySelectorAll('.transfer-settings-nav-v2 [data-tab]').forEach((button)=>{const active=button.dataset.tab===name;button.classList.toggle('active',active);button.setAttribute('aria-selected',String(active));if(active)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');});
    document.querySelectorAll('[data-panel]').forEach((panel)=>{const active=panel.dataset.panel===name;panel.classList.toggle('active',active);panel.hidden=!active;});
    const url=new URL(location.href);if(name==='inbox')url.searchParams.delete('tab');else url.searchParams.set('tab',name);history.replaceState(null,'',url);
    clearTimeout(state.hotspotPoll);clearTimeout(usbPollTimer);
    if(name==='packs')window.BothyPackManager?.show();if(name==='jobs')loadJobs();if(name==='usb'||name==='export')loadUsb(true,true).finally(()=>scheduleUsbPoll());if(name==='hotspot')loadHotspot();
  }
  function select(selector,value){document.querySelectorAll(selector).forEach((node)=>{node.checked=value;node.dispatchEvent(new Event('change'));});}

  function bind(){
    $('transferAddress').textContent=currentAddress();
    $('copyAddress').onclick=async()=>{await copyText(currentAddress());toast(t('copied'));};
    $('openHotspot').onclick=()=>{showTab('hotspot');requestAnimationFrame(()=>scrollPanelIntoView('hotspot'));};
    document.querySelectorAll('.transfer-settings-nav-v2 [data-tab]').forEach((button)=>{button.onclick=()=>showTab(button.dataset.tab);});
    $('refreshAll').onclick=async()=>{state.usbLoaded=false;await Promise.all([loadHealth(),loadInbox(),loadJobs()]);if(document.querySelector('[data-panel="hotspot"]:not([hidden])'))await loadHotspot();toast(lang()==='de'?'Aktualisiert.':'Refreshed.');};
    $('chooseFiles').onclick=()=>$('uploadFiles').click();$('uploadFiles').onchange=(event)=>{queueUploads(event.target.files||[]);event.target.value='';};$('cancelUpload').onclick=()=>state.xhr?.abort();
    $('inboxFilter').oninput=renderInbox;$('inboxSort').onchange=renderInbox;
    const drop=$('uploadDrop');for(const type of ['dragenter','dragover'])drop.addEventListener(type,(event)=>{event.preventDefault();drop.classList.add('dragging');});for(const type of ['dragleave','drop'])drop.addEventListener(type,(event)=>{event.preventDefault();drop.classList.remove('dragging');});drop.addEventListener('drop',(event)=>queueUploads(event.dataTransfer?.files||[]));drop.addEventListener('keydown',(event)=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();$('uploadFiles').click();}});
    $('openTrash').onclick=openTrash;$('closeTrash').onclick=()=>$('trashDialog').close();$('trashDialog').onclick=(event)=>{if(event.target===$('trashDialog'))$('trashDialog').close();};
    $('scanUsb').onclick=()=>loadUsb(true,false);$('usbDevice').onchange=()=>{renderBundles();updateDeviceNote();};$('inspectBundle').onclick=inspectBundle;$('selectAllBundle').onclick=()=>select('[data-bundle-id]',true);$('selectNoneBundle').onclick=()=>select('[data-bundle-id]',false);$('stageBundle').onclick=stageBundle;
    $('selectAllExport').onclick=()=>select('[data-export-id]',true);$('selectNoneExport').onclick=()=>select('[data-export-id]',false);$('exportUsb').onclick=exportUsb;$('refreshJobs').onclick=loadJobs;
    $('hotspotUnlock').onclick = () => loadHotspot();
    $('refreshHotspot').onclick=()=>loadHotspot();$('hotspotConfigure').onclick=()=>{$('hotspotPassword').focus();};$('hotspotForm').onsubmit=startHotspot;$('hotspotStop').onclick=stopHotspot;$('hotspotGenerate').onclick=generateHotspotPassword;
    $('hotspotName').addEventListener('input',()=>{$('hotspotName').dataset.userChanged='1';renderWifiQr();});$('hotspotPassword').addEventListener('input',renderWifiQr);$('hotspotBandSelect').addEventListener('change',()=>{$('hotspotBandSelect').dataset.userChanged='1';});
    $('hotspotShowPassword').onclick=()=>{const visible=$('hotspotPassword').type==='text';$('hotspotPassword').type=visible?'password':'text';$('hotspotShowPassword').textContent=visible?t('show'):t('hide');$('hotspotShowPassword').setAttribute('aria-pressed',String(!visible));};
    $('copyHotspotUrl').onclick=async()=>{await copyText(state.hotspot?.url||HOTSPOT_URL);toast(t('copied'));};
    window.addEventListener('bothyLanguageChanged',applyLanguage);window.addEventListener('bothyInboxChanged',loadInbox);window.addEventListener('online',()=>{if(!document.querySelector('[data-panel="hotspot"]')?.hidden)loadHotspot({quiet:true});});document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!document.querySelector('[data-panel="hotspot"]')?.hidden)loadHotspot({quiet:true});});window.addEventListener('beforeunload',()=>{clearTimeout(state.hotspotPoll);clearTimeout(usbPollTimer);revokeQr('wifi');revokeQr('dashboard');});
  }

  async function boot(){
    applyLanguage();bind();
    if(!$('hotspotName').value)$('hotspotName').value='BOTHY-PI';
    renderDashboardQr(HOTSPOT_URL);renderWifiQr();
    await Promise.all([loadHealth(),loadInbox(),loadJobs()]);
    const requested = new URLSearchParams(location.search).get('tab');
    if (['inbox','hotspot','usb','export','jobs','packs'].includes(requested || '')) showTab(requested);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
