/* BOTHY_RELEASE9B1_FIELD_EXCHANGE_REDESIGN_V1
   BOTHY_RELEASE8C1_EXCHANGE_HOTSPOT_V1
   BOTHY_RELEASE8C2_HOTSPOT_UI_FIX_V1
   Compact trusted-LAN file exchange, USB staging and direct field hotspot. */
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
      lead: 'Share files on the trusted Bothy LAN, connect phones directly and stage verified USB bundles without touching active data stores.',
      openFrom: 'Open from another device', copyLink: 'Copy link', copied: 'Copied', refresh: 'Refresh', connectPhone: 'Connect phone', freeLabel: 'FREE',
      trustedTitle: 'Trusted LAN only.',
      trustedText: "Anyone who can open this dashboard can use the exchange Inbox. Keep it on the Bothy’s private field network.",
      tabInbox: 'Inbox', tabHotspot: 'Hotspot', tabUsb: 'USB import', tabExport: 'USB export', tabJobs: 'Activity',
      inboxTitle: 'Inbox', inboxHelp: 'Upload once, then download from any browser connected to the same Bothy network.',
      trash: 'Trash', dropTitle: 'Drop files here', dropHelp: 'Or choose files. Maximum 2 GB per file.', choose: 'Choose files', cancel: 'Cancel',
      filterPlaceholder: 'Filter Inbox files…', sort: 'Sort', sortNewest: 'Newest first', sortOldest: 'Oldest first', sortName: 'Name', sortSize: 'Largest first',
      file: 'File', size: 'Size', received: 'Received', actions: 'Actions', inboxEmptyTitle: 'Inbox is empty', inboxEmptyText: 'Upload a file from this device or another browser on the Bothy LAN.',
      usbTitle: 'Inspect and stage a USB bundle', usbHelp: 'Only structured Bothy bundles are accepted. Paths and sizes are checked during inspection; SHA-256 is verified while staging.', scanUsb: 'Scan devices',
      device: 'Device', bundle: 'Bundle', inspect: 'Inspect', validatedManifest: 'VALIDATED MANIFEST', selectAll: 'Select all', selectNone: 'Select none',
      stagingOnly: 'Staging only', stagingText: 'Selected files go to /data/bothy-imports. Active protected datasets are not changed. Checksums are verified during the copy.', stage: 'Stage selected items',
      exportTitle: 'Export Inbox files to USB', exportHelp: 'Creates a portable directory with a SHA-256 manifest. Original Inbox files remain unchanged.', bundleTitle: 'Bundle title', selectInbox: 'Select Inbox files', createBundle: 'Create verified USB bundle',
      jobsTitle: 'Transfer activity', jobsHelp: 'Staging and export jobs continue after a page refresh. Interrupted jobs are marked clearly after a service restart.', jobsEmpty: 'No transfer jobs yet',
      trashTitle: 'Inbox trash', trashHelp: 'Restore files or permanently remove them. Permanent removal requires confirmation.',
      download: 'Download', copyDownload: 'Copy link', moveTrash: 'Trash', restore: 'Restore', remove: 'Remove',
      selected: 'selected', noDevice: 'No independent removable device detected. Connect and mount a USB drive, then scan again.', noBundles: 'No Bothy bundles found',
      ready: 'READY', offline: 'OFFLINE', files: 'files', fileOne: 'file', hiddenByFilter: 'No files match the current filter.',
      hotspotKicker: 'OFFLINE ACCESS POINT', hotspotTitle: 'Direct phone connection',
      hotspotHelp: 'Create a local Wi-Fi network and open the complete dashboard without a router or internet connection.',
      hotspotSwitchTitle: 'Connection switch', hotspotSwitchText: 'The Bothy has one Wi-Fi radio. Starting the hotspot disconnects its current Wi-Fi connection. Start it from the Bothy’s own screen or over Ethernet when possible. Phones may report “No internet”; choose to stay connected, then open the dashboard at 10.42.0.1.',
      hotspotStatusKicker: 'STATUS', hotspotStatusTitle: 'Field hotspot', network: 'Network', band: 'Band', dashboardAddress: 'Dashboard', seenClients: 'Seen clients',
      hotspotConfigure: 'Edit setup', hotspotApply: 'Apply hotspot settings', hotspotStop: 'Stop hotspot', restorePrevious: 'Restore previous Wi-Fi', unlockSettings: 'Unlock Settings', hotspotReady: 'Ready.',
      hotspotSetupKicker: 'SETUP', hotspotSetupTitle: 'Network and password', generate: 'Generate', networkName: 'Network name (SSID)', hotspotPassword: 'Hotspot password', show: 'Show', hide: 'Hide', wifiBand: 'Wi-Fi band',
      band24: '2.4 GHz — widest compatibility', band5: '5 GHz — shorter range', hotspotPrivacy: 'The passphrase is used only for the connection and QR code. It is not stored in browser storage or Settings history.', hotspotStart: 'Start field hotspot',
      phoneJoinKicker: 'PHONE CONNECTION', phoneJoinTitle: 'Scan to join Wi-Fi', wifiQrHint: 'Enter a hotspot password to create the connection QR code.', qrNetwork: 'Network',
      dashboardQrKicker: 'DASHBOARD', dashboardQrTitle: 'Scan after joining', address: 'Address', clientsKicker: 'LOCAL DEVICES', clientsTitle: 'Clients seen by the Bothy', noClients: 'No clients have been seen yet.',
      passwordNeeded: 'password needed', active: 'ACTIVE', stopped: 'STOPPED', restorePending: 'RESTORE PENDING', unavailable: 'UNAVAILABLE', locked: 'LOCKED',
      hotspotInvalidSsid: 'Use 1–32 letters, numbers, spaces, dots, dashes or underscores for the hotspot name.',
      hotspotInvalidPassword: 'Use 8–63 letters, numbers or common punctuation for the hotspot password.',
      hotspotConfirmStart: 'Start the field hotspot? The current Wi-Fi connection and this browser session may disconnect.',
      hotspotConfirmStop: 'Stop the field hotspot? Connected devices will disconnect. The previous saved Wi-Fi profile will be restored when possible.',
      hotspotConfirmRestore: 'Retry the previous saved Wi-Fi connection?',
      hotspotCommandSent: 'The hotspot command was sent. Reconnect through https://10.42.0.1/ or the restored Wi-Fi network if this browser disconnected.',
      hotspotSwitching: 'Network switching. The hotspot may already be active; connect to BOTHY-PI and open 10.42.0.1.',
      hotspotStatusUnavailable: 'Live status is temporarily unavailable. The last confirmed hotspot state is still shown.',
      hotspotUnlockHint: 'Unlock with the administrator PIN to manage the hotspot.',
      hotspotNoWifi: 'No NetworkManager Wi-Fi adapter is available.',
    },
    de: {
      kicker: 'OFFLINE-AUSTAUSCH', title: 'Dateien',
      lead: 'Dateien im vertrauten Bothy-LAN teilen, Telefone direkt verbinden und geprüfte USB-Pakete bereitstellen, ohne aktive Datenbestände zu verändern.',
      openFrom: 'Auf einem anderen Gerät öffnen', copyLink: 'Link kopieren', copied: 'Kopiert', refresh: 'Aktualisieren', connectPhone: 'Telefon verbinden', freeLabel: 'FREI',
      trustedTitle: 'Nur vertrautes LAN.',
      trustedText: 'Jeder mit Zugriff auf dieses Dashboard kann die Austausch-Inbox verwenden. Nur im privaten Bothy-Feldnetz einsetzen.',
      tabInbox: 'Inbox', tabHotspot: 'Hotspot', tabUsb: 'USB-Import', tabExport: 'USB-Export', tabJobs: 'Aktivität',
      inboxTitle: 'Eingang', inboxHelp: 'Einmal hochladen und anschließend in jedem Browser im selben Bothy-Netz herunterladen.',
      trash: 'Papierkorb', dropTitle: 'Dateien hier ablegen', dropHelp: 'Oder Dateien auswählen. Maximal 2 GB pro Datei.', choose: 'Dateien wählen', cancel: 'Abbrechen',
      filterPlaceholder: 'Inbox-Dateien filtern…', sort: 'Sortieren', sortNewest: 'Neueste zuerst', sortOldest: 'Älteste zuerst', sortName: 'Name', sortSize: 'Größte zuerst',
      file: 'Datei', size: 'Größe', received: 'Empfangen', actions: 'Aktionen', inboxEmptyTitle: 'Inbox ist leer', inboxEmptyText: 'Eine Datei von diesem Gerät oder einem anderen Browser im Bothy-LAN hochladen.',
      usbTitle: 'USB-Paket prüfen und bereitstellen', usbHelp: 'Nur strukturierte Bothy-Pakete werden akzeptiert. Pfade und Größen werden bei der Prüfung kontrolliert; SHA-256 wird beim Kopieren verifiziert.', scanUsb: 'Geräte suchen',
      device: 'Gerät', bundle: 'Paket', inspect: 'Prüfen', validatedManifest: 'GEPRÜFTES MANIFEST', selectAll: 'Alle wählen', selectNone: 'Keine wählen',
      stagingOnly: 'Nur Bereitstellung', stagingText: 'Ausgewählte Dateien werden nach /data/bothy-imports kopiert. Aktive geschützte Datenbestände bleiben unverändert. Prüfsummen werden beim Kopieren verifiziert.', stage: 'Auswahl bereitstellen',
      exportTitle: 'Inbox-Dateien auf USB exportieren', exportHelp: 'Erstellt einen portablen Ordner mit SHA-256-Manifest. Die ursprünglichen Inbox-Dateien bleiben unverändert.', bundleTitle: 'Pakettitel', selectInbox: 'Inbox-Dateien auswählen', createBundle: 'Geprüftes USB-Paket erstellen',
      jobsTitle: 'Übertragungsaktivität', jobsHelp: 'Bereitstellungs- und Exportaufträge laufen nach einem Seiten-Refresh weiter. Unterbrochene Aufträge werden nach einem Dienstneustart klar markiert.', jobsEmpty: 'Noch keine Übertragungsaufträge',
      trashTitle: 'Inbox-Papierkorb', trashHelp: 'Dateien wiederherstellen oder endgültig entfernen. Endgültiges Löschen erfordert eine Bestätigung.',
      download: 'Herunterladen', copyDownload: 'Link kopieren', moveTrash: 'Papierkorb', restore: 'Wiederherstellen', remove: 'Entfernen',
      selected: 'ausgewählt', noDevice: 'Kein unabhängiger Wechseldatenträger erkannt. USB-Laufwerk anschließen und einbinden, dann erneut suchen.', noBundles: 'Keine Bothy-Pakete gefunden',
      ready: 'BEREIT', offline: 'OFFLINE', files: 'Dateien', fileOne: 'Datei', hiddenByFilter: 'Keine Datei entspricht dem aktuellen Filter.',
      hotspotKicker: 'OFFLINE-ZUGANGSPUNKT', hotspotTitle: 'Direkte Telefonverbindung',
      hotspotHelp: 'Erstellt ein lokales WLAN und öffnet das vollständige Dashboard ohne Router oder Internetverbindung.',
      hotspotSwitchTitle: 'Verbindungswechsel', hotspotSwitchText: 'Das Bothy hat ein WLAN-Funkmodul. Beim Start des Hotspots wird die aktuelle WLAN-Verbindung getrennt. Möglichst am Bildschirm des Bothy oder über Ethernet starten. Telefone melden eventuell „Kein Internet“; mit dem Netzwerk verbunden bleiben und danach 10.42.0.1 öffnen.',
      hotspotStatusKicker: 'STATUS', hotspotStatusTitle: 'Feld-Hotspot', network: 'Netzwerk', band: 'Band', dashboardAddress: 'Dashboard', seenClients: 'Erkannte Clients',
      hotspotConfigure: 'Einrichtung bearbeiten', hotspotApply: 'Hotspot-Einstellungen anwenden', hotspotStop: 'Hotspot stoppen', restorePrevious: 'Vorheriges WLAN wiederherstellen', unlockSettings: 'Einstellungen entsperren', hotspotReady: 'Bereit.',
      hotspotSetupKicker: 'EINRICHTUNG', hotspotSetupTitle: 'Netzwerk und Passwort', generate: 'Erzeugen', networkName: 'Netzwerkname (SSID)', hotspotPassword: 'Hotspot-Passwort', show: 'Anzeigen', hide: 'Verbergen', wifiBand: 'WLAN-Band',
      band24: '2,4 GHz — größte Kompatibilität', band5: '5 GHz — kürzere Reichweite', hotspotPrivacy: 'Das Passwort wird nur für die Verbindung und den QR-Code verwendet. Es wird nicht im Browser oder Settings-Protokoll gespeichert.', hotspotStart: 'Feld-Hotspot starten',
      phoneJoinKicker: 'TELEFONVERBINDUNG', phoneJoinTitle: 'Scannen, um WLAN beizutreten', wifiQrHint: 'Hotspot-Passwort eingeben, um den Verbindungs-QR-Code zu erzeugen.', qrNetwork: 'Netzwerk',
      dashboardQrKicker: 'DASHBOARD', dashboardQrTitle: 'Nach dem Verbinden scannen', address: 'Adresse', clientsKicker: 'LOKALE GERÄTE', clientsTitle: 'Vom Bothy erkannte Clients', noClients: 'Noch keine Clients erkannt.',
      passwordNeeded: 'Passwort nötig', active: 'AKTIV', stopped: 'GESTOPPT', restorePending: 'WIEDERHERSTELLUNG AUSSTEHEND', unavailable: 'NICHT VERFÜGBAR', locked: 'GESPERRT',
      hotspotInvalidSsid: 'Für den Hotspot-Namen 1–32 Buchstaben, Zahlen, Leerzeichen, Punkte, Bindestriche oder Unterstriche verwenden.',
      hotspotInvalidPassword: 'Für das Hotspot-Passwort 8–63 Buchstaben, Zahlen oder übliche Satzzeichen verwenden.',
      hotspotConfirmStart: 'Feld-Hotspot starten? Die aktuelle WLAN-Verbindung und diese Browsersitzung können getrennt werden.',
      hotspotConfirmStop: 'Feld-Hotspot stoppen? Verbundene Geräte werden getrennt. Das vorherige gespeicherte WLAN-Profil wird nach Möglichkeit wiederhergestellt.',
      hotspotConfirmRestore: 'Die vorherige gespeicherte WLAN-Verbindung erneut herstellen?',
      hotspotCommandSent: 'Der Hotspot-Befehl wurde gesendet. Bei Verbindungsabbruch über https://10.42.0.1/ oder das wiederhergestellte WLAN neu verbinden.',
      hotspotSwitching: 'Das Netzwerk wird gewechselt. Der Hotspot kann bereits aktiv sein; mit BOTHY-PI verbinden und 10.42.0.1 öffnen.',
      hotspotStatusUnavailable: 'Der Live-Status ist vorübergehend nicht erreichbar. Der zuletzt bestätigte Hotspot-Status bleibt sichtbar.',
      hotspotUnlockHint: 'Mit der Administrator-PIN entsperren, um den Hotspot zu verwalten.',
      hotspotNoWifi: 'Kein NetworkManager-WLAN-Adapter verfügbar.',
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
  function when(value) { if (!value) return '—'; const d = new Date(value); return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString(); }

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
      <td><div class="transfer-file-name"><strong>${esc(item.name)}</strong><small>${esc(item.client || 'LAN')}</small>${/[.]bothy-pack[.]zip$/i.test(item.name || '') ? `<button class="tpk-inbox-link" type="button" data-pack-id="${esc(item.id)}">${lang()==='de'?'Pack-Datei · unter Pakete installieren':'Pack file · install it in Packs'}</button>` : ''}</div></td>
      <td>${bytes(item.size)}</td>
      <td><code class="transfer-hash" title="${esc(item.sha256)}">${esc(String(item.sha256 || '').slice(0,12))}…</code></td>
      <td>${esc(when(item.created_utc))}</td>
      <td><div class="transfer-row-actions">
        <a class="cf-btn transfer-compact" data-cd-ui-button href="${TRANSFER_API}/inbox/${encodeURIComponent(item.id)}/download" download>${t('download')}</a>
        <button class="cf-btn transfer-compact" data-cd-ui-button type="button" data-copy-id="${esc(item.id)}">${t('copyDownload')}</button>
        <button class="cf-btn danger transfer-compact" data-cd-ui-button type="button" data-trash-id="${esc(item.id)}">${t('moveTrash')}</button>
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
    $('manifestItems').innerHTML=manifest.items.map((item)=>`<label class="transfer-select-item"><input type="checkbox" checked data-bundle-id="${esc(item.id)}" data-size="${Number(item.size)||0}"/><span><strong>${esc(item.name)}</strong><span>${bytes(item.size)} · ${esc(item.sha256.slice(0,12))}…</span></span><span class="transfer-kind">${esc(item.kind)}</span></label>`).join('');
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
    if(!$('exportItems'))return;$('exportItems').innerHTML=state.inbox.length?state.inbox.map((item)=>`<label class="transfer-select-item"><input type="checkbox" checked data-export-id="${esc(item.id)}" data-size="${Number(item.size)||0}"/><span><strong>${esc(item.name)}</strong><span>${bytes(item.size)} · ${esc(String(item.sha256||'').slice(0,12))}…</span></span><span class="transfer-kind">file</span></label>`).join(''):`<div class="transfer-empty"><strong>${t('inboxEmptyTitle')}</strong></div>`;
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
  function renderJobs(){
    const root=$('jobRows');if(!root)return;
    root.innerHTML=state.jobs.map((job)=>`<article class="transfer-job" data-state="${esc(job.state)}"><header><div><strong>${esc(job.label)}</strong><span>${esc(job.message||job.state)}</span></div><span class="cf-badge" data-cd-ui-badge data-cd-state="${job.state==='completed'?'ready':job.state==='failed'?'failed':job.state==='running'?'warning':'neutral'}">${esc(String(job.state).toUpperCase())}</span></header><progress max="100" value="${Number(job.progress)||0}"></progress><small>${Number(job.progress)||0}% · ${bytes(job.bytes_done)} / ${bytes(job.bytes_total)} · ${esc(when(job.updated_utc))}${job.result?.path?` · ${esc(job.result.path)}`:''}</small></article>`).join('');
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
