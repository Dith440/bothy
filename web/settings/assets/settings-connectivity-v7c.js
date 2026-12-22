/* BOTHY_RELEASE8C1_EXCHANGE_HOTSPOT_V1 */
/* BOTHY_RELEASE7C_CONNECTIVITY_MANAGER_V1
   BOTHY_RELEASE7D_FIELD_HOTSPOT_V1
   Protected same-origin Wi-Fi and Bluetooth manager for Bothy Settings. */
(() => {
  'use strict';

  if (window.__BOTHY_SETTINGS_CONNECTIVITY_V7C__) return;
  window.__BOTHY_SETTINGS_CONNECTIVITY_V7C__ = true;

  const API = '/api/settings';
  const $ = id => document.getElementById(id);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[character]));

  const COPY = {
    en: {
      manage: 'Manage', close: 'Close', wifi: 'Wi-Fi', bluetooth: 'Bluetooth',
      title: 'Wi-Fi + Bluetooth', subtitle: 'Connect the Bothy to a network or a device nearby.',
      ready: 'Ready.', loading: 'Loading…', working: 'Working…',
      scanWifi: 'Look for networks', scanBt: 'Look for devices', refresh: 'Refresh',
      turnWifiOn: 'Turn Wi-Fi on', turnBtOn: 'Turn Bluetooth on', disconnect: 'Disconnect',
      otherNetwork: 'Another network', connect: 'Connect', connected: 'Connected',
      connectSaved: 'Connect', forget: 'Forget', pair: 'Pair', pairConnect: 'Pair and connect',
      remove: 'Remove', cancel: 'Cancel', hiddenNetwork: 'Hidden network',
      noNetworks: 'No networks yet. Press Look for networks.',
      noSaved: 'No saved networks.', noDevices: 'No devices yet. Put a device into pairing mode and press Look for devices.',
      openNetwork: 'Open', securedNetwork: 'Secured', saved: 'Saved', active: 'Active',
      unsupportedEnterprise: 'Company network, not supported here', passwordOptional: 'Password (leave empty for open networks)',
      passwordRequired: 'Password', current: 'Current', unavailable: 'Unavailable', missing: 'Not detected',
      radioOn: 'On', radioOff: 'Off', hardBlocked: 'Switched off by a hardware switch', notConnected: 'Not connected',
      scanComplete: 'Done.', statusUpdated: '',
      wifiDisconnectConfirm: 'Disconnect the Wi-Fi? If this browser uses it, you may lose the Bothy.',
      wifiForgetConfirm: 'Forget this network? You will need its password to connect again.',
      btDisconnectConfirm: 'Disconnect this Bluetooth device?', btRemoveConfirm: 'Remove this Bluetooth device?',
      unlockFirst: 'Unlock Settings first.', invalidSsid: 'Enter the name of the network.',
      invalidPin: 'The PIN can only have digits.', remoteWarning: 'If you change the Wi-Fi, this browser may lose the Bothy. Use a cable or the Bothy’s own screen.',
      pairHint: 'Most devices need no PIN: leave this empty. Some keyboards show a code that you type on the keyboard itself.',
      enterpriseHint: 'Company networks (802.1X) can’t be set up here.',
      wifiFormHint: 'The password stays on the Bothy and isn’t written to any log.',
      noIpv4: 'none', serviceInactive: 'Bluetooth isn’t available', powered: 'on', discovering: 'searching', idle: 'idle',
      paired: 'paired', trusted: 'trusted', signal: 'signal', channel: 'channel',
      networkMayHaveChanged: 'The Bothy is changing its Wi-Fi. If this page stops answering, open the Bothy at its new address.',
      hotspotConfigure: 'Set up', hotspotStop: 'Stop hotspot', hotspotRestore: 'Back to the last Wi-Fi', hotspotRefresh: 'Refresh', hotspotQr: 'Code for phones',
      hotspotStart: 'Start hotspot', hotspotGenerate: 'Suggest one', hotspotActive: 'on', hotspotStopped: 'off',
      hotspotNoClients: 'No devices yet.', hotspotConfirmStart: 'Start the hotspot? The current Wi-Fi connection ends, and this page may stop answering.',
      hotspotConfirmStop: 'Stop the hotspot? Its devices are disconnected. The Bothy then goes back to its last Wi-Fi if it can.',
      hotspotConfirmRestore: 'Try the last Wi-Fi again?',
      hotspotInvalidSsid: 'The name can have 1–32 letters, numbers, spaces, dots, dashes or underscores.',
      hotspotInvalidPassword: 'The password needs 8–63 letters, numbers or common signs.',
      hotspotChanged: 'The hotspot is changing. If this page stops answering, open https://10.42.0.1/ or go back to your Wi-Fi.'
    },
    de: {
      manage: 'Verwalten', close: 'Schließen', wifi: 'WLAN', bluetooth: 'Bluetooth',
      title: 'WLAN + Bluetooth', subtitle: 'Verbinde den Bothy mit einem Netz oder einem Gerät in der Nähe.',
      ready: 'Bereit.', loading: 'Wird geladen…', working: 'Wird ausgeführt…',
      scanWifi: 'Netze suchen', scanBt: 'Geräte suchen', refresh: 'Aktualisieren',
      turnWifiOn: 'WLAN einschalten', turnBtOn: 'Bluetooth einschalten', disconnect: 'Trennen',
      otherNetwork: 'Anderes Netz', connect: 'Verbinden', connected: 'Verbunden',
      connectSaved: 'Verbinden', forget: 'Vergessen', pair: 'Koppeln', pairConnect: 'Koppeln und verbinden',
      remove: 'Entfernen', cancel: 'Abbrechen', hiddenNetwork: 'Verstecktes Netz',
      noNetworks: 'Noch keine Netze. Drücke „Netze suchen“.',
      noSaved: 'Keine gespeicherten Netze.', noDevices: 'Noch keine Geräte. Schalte am Gerät die Kopplung ein und drücke „Geräte suchen“.',
      openNetwork: 'Offen', securedNetwork: 'Gesichert', saved: 'Gespeichert', active: 'Aktiv',
      unsupportedEnterprise: 'Firmennetz, hier nicht möglich', passwordOptional: 'Passwort (bei offenen Netzen leer lassen)',
      passwordRequired: 'Passwort', current: 'Aktuell', unavailable: 'Nicht verfügbar', missing: 'Nicht erkannt',
      radioOn: 'Ein', radioOff: 'Aus', hardBlocked: 'Am Schalter ausgeschaltet', notConnected: 'Nicht verbunden',
      scanComplete: 'Fertig.', statusUpdated: '',
      wifiDisconnectConfirm: 'WLAN trennen? Wenn dieser Browser es benutzt, verlierst du vielleicht den Bothy.',
      wifiForgetConfirm: 'Dieses Netz vergessen? Für die nächste Verbindung brauchst du wieder das Passwort.',
      btDisconnectConfirm: 'Dieses Bluetooth-Gerät trennen?', btRemoveConfirm: 'Dieses Bluetooth-Gerät entfernen?',
      unlockFirst: 'Entsperre zuerst die Einstellungen.', invalidSsid: 'Gib den Namen des Netzes ein.',
      invalidPin: 'Die PIN darf nur Ziffern haben.', remoteWarning: 'Wenn du das WLAN änderst, kann dieser Browser den Bothy verlieren. Nimm ein Kabel oder den Bildschirm des Bothy.',
      pairHint: 'Die meisten Geräte brauchen keine PIN: Lass das Feld leer. Manche Tastaturen zeigen einen Code, den du auf der Tastatur selbst eingibst.',
      enterpriseHint: 'Firmennetze (802.1X) lassen sich hier nicht einrichten.',
      wifiFormHint: 'Das Passwort bleibt auf dem Bothy und steht in keinem Protokoll.',
      noIpv4: 'keine', serviceInactive: 'Bluetooth ist nicht verfügbar', powered: 'ein', discovering: 'sucht', idle: 'bereit',
      paired: 'gekoppelt', trusted: 'vertraut', signal: 'Signal', channel: 'Kanal',
      networkMayHaveChanged: 'Der Bothy wechselt das WLAN. Wenn diese Seite nicht mehr antwortet, öffne den Bothy unter seiner neuen Adresse.',
      hotspotConfigure: 'Einrichten', hotspotStop: 'Hotspot stoppen', hotspotRestore: 'Zurück zum letzten WLAN', hotspotRefresh: 'Aktualisieren', hotspotQr: 'Code fürs Telefon',
      hotspotStart: 'Hotspot starten', hotspotGenerate: 'Vorschlagen', hotspotActive: 'an', hotspotStopped: 'aus',
      hotspotNoClients: 'Noch keine Geräte.', hotspotConfirmStart: 'Hotspot starten? Die jetzige WLAN-Verbindung endet, und diese Seite antwortet vielleicht nicht mehr.',
      hotspotConfirmStop: 'Hotspot stoppen? Seine Geräte werden getrennt. Der Bothy geht dann, wenn möglich, zurück ins letzte WLAN.',
      hotspotConfirmRestore: 'Das letzte WLAN noch einmal versuchen?',
      hotspotInvalidSsid: 'Der Name darf 1–32 Buchstaben, Zahlen, Leerzeichen, Punkte, Binde- oder Unterstriche haben.',
      hotspotInvalidPassword: 'Das Passwort braucht 8–63 Buchstaben, Zahlen oder übliche Zeichen.',
      hotspotChanged: 'Der Hotspot wechselt. Wenn diese Seite nicht mehr antwortet, öffne https://10.42.0.1/ oder geh zurück in dein WLAN.'
    }
  };

  const state = {
    csrf: '',
    wifi: null,
    hotspot: null,
    bluetooth: null,
    activeTab: 'wifi',
    previousFocus: null,
    busy: false,
    lastWifiNetworks: [],
    lastWifiSaved: [],
    lastBluetoothDevices: []
  };

  function language() {
    try {
      const stored = localStorage.getItem('bothy.lang');
      return String(stored || document.documentElement.lang || navigator.language || 'en').toLowerCase().startsWith('de') ? 'de' : 'en';
    } catch (_) {
      return 'en';
    }
  }

  function t(key) {
    return (COPY[language()] || COPY.en)[key] ?? COPY.en[key] ?? key;
  }

  const say = text => window.BothySettingsGerman ? window.BothySettingsGerman.say(text) : text;  // settings-german-v1.js

  function setText(id, value) {
    const element = $(id);
    if (element) element.textContent = value ?? '--';
  }

  function setMessage(message, type = '') {
    const element = $('connectivityMessage');
    if (!element) return;
    element.textContent = say(message) || t('ready');
    element.classList.toggle('ok', type === 'ok');
    element.classList.toggle('error', type === 'error');
  }

  function setBusy(button, busy, label = t('working')) {
    if (!button) return;
    if (!button.dataset.defaultLabel) button.dataset.defaultLabel = button.textContent.trim();
    button.disabled = busy;
    button.setAttribute('aria-busy', busy ? 'true' : 'false');
    button.textContent = busy ? label : button.dataset.defaultLabel;
  }

  async function authStatus() {
    const response = await fetch(`${API}/auth/status`, {
      credentials: 'same-origin', cache: 'no-store', headers: {'Accept': 'application/json'}
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.authenticated) {
      const error = new Error(data.error || data.message || t('unlockFirst'));
      error.status = response.status;
      throw error;
    }
    state.csrf = String(data.csrf_token || '');
    return data;
  }

  async function apiRequest(path, options = {}) {
    const method = String(options.method || 'GET').toUpperCase();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) await authStatus();
    const headers = new Headers(options.headers || {});
    headers.set('Accept', 'application/json');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) headers.set('X-Bothy-CSRF', state.csrf);
    let response;
    try {
      response = await fetch(`${API}${path}`, {
        ...options,
        method,
        headers,
        credentials: 'same-origin',
        cache: 'no-store'
      });
    } catch (cause) {
      const error = new Error('The Bothy connection changed before the browser received a reply.');
      error.status = 0;
      error.cause = cause;
      throw error;
    }
    const text = await response.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; }
    catch (_) { data = {ok: response.ok, error: text || `HTTP ${response.status}`}; }
    if (!response.ok || data.ok === false) {
      const error = new Error(data.error || data.message || `HTTP ${response.status}`);
      error.status = response.status;
      error.payload = data;
      throw error;
    }
    return data;
  }

  async function getConnectivity() {
    await authStatus();
    return apiRequest('/connectivity');
  }

  async function connectivityAction(action, payload = {}) {
    return apiRequest('/connectivity', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({action, ...payload})
    });
  }

  async function settingsAction(action, payload = {}) {
    return apiRequest('/action', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({action, ...payload})
    });
  }

  function actionDetails(payload) {
    return payload && payload.details && typeof payload.details === 'object' ? payload.details : (payload || {});
  }

  function applyPayload(payload) {
    const details = actionDetails(payload);
    if (details.wifi) {
      state.wifi = details.wifi;
      renderWifi();
    }
    if (details.hotspot) {
      state.hotspot = details.hotspot;
      renderHotspot();
    }
    if (details.bluetooth) {
      state.bluetooth = details.bluetooth;
      renderBluetooth();
    }
    if (!details.wifi && payload?.wifi) {
      state.wifi = payload.wifi;
      renderWifi();
    }
    if (!details.hotspot && payload?.hotspot) {
      state.hotspot = payload.hotspot;
      renderHotspot();
    }
    if (!details.bluetooth && payload?.bluetooth) {
      state.bluetooth = payload.bluetooth;
      renderBluetooth();
    }
  }

  function radioDescription(radio) {
    if (!radio || radio.present === false) return t('missing');
    if (radio.hard_blocked) return t('hardBlocked');
    return radio.blocked ? t('radioOff') : t('radioOn');
  }

  function syncPowerPaneLabels() {
    const wifi = state.wifi;
    const bluetooth = state.bluetooth;
    if (wifi) {
      const radio = wifi.radio || {};
      const current = wifi.current || {};
      setText('wifiState', radio.present === false ? t('missing') : radio.blocked ? 'wifi off' : current.mode === 'hotspot' ? 'hotspot' : current.connected ? 'wifi on' : 'wifi ready');
      setText('wifiDetail', current.connected ? (current.ssid || current.profile || t('connected')) : radioDescription(radio).toLowerCase());
    }
    if (bluetooth) {
      const radio = bluetooth.radio || {};
      const controller = bluetooth.controller || {};
      setText('btDetail', radio.present === false ? t('missing') : radio.blocked ? say('blocked') : controller.powered ? say('powered') : say('unblocked'));
    }
  }

  function isEnterpriseSecurity(value) {
    return /802\.1x|enterprise|eap/i.test(String(value || ''));
  }

  function isOpenSecurity(value) {
    return !String(value || '').trim() || /^(--|none|open)$/i.test(String(value || '').trim());
  }

  function renderWifi() {
    const wifi = state.wifi || {};
    const radio = wifi.radio || {};
    const current = wifi.current || {};
    const networks = Array.isArray(wifi.networks) ? wifi.networks : [];
    const saved = Array.isArray(wifi.saved) ? wifi.saved : [];
    state.lastWifiNetworks = networks;
    state.lastWifiSaved = saved;

    setText('wifiManagerRadio', radioDescription(radio));
    setText('wifiManagerDevice', wifi.device || (wifi.available === false ? t('unavailable') : '--'));
    setText('wifiManagerCurrent', current.connected ? (current.ssid || current.profile || t('connected')) : t('notConnected'));
    setText('wifiManagerIp', current.ip4 || t('noIpv4'));
    setText('wifiNetworkCount', String(networks.length));
    setText('wifiSavedCount', String(saved.length));

    const scan = $('wifiScan');
    const radioOn = $('wifiRadioOn');
    const disconnect = $('wifiDisconnect');
    if (scan) scan.disabled = state.busy || radio.present === false || radio.hard_blocked;
    if (radioOn) {
      radioOn.hidden = radio.present !== false && !radio.blocked;
      radioOn.disabled = state.busy || radio.present === false || radio.hard_blocked;
    }
    if (disconnect) disconnect.disabled = state.busy || !current.connected;

    const networkList = $('wifiNetworks');
    if (networkList) {
      networkList.innerHTML = networks.length ? networks.map((network, index) => {
        const signal = clamp(Number(network.signal) || 0, 0, 100);
        const security = String(network.security || '');
        const open = isOpenSecurity(security);
        const enterprise = isEnterpriseSecurity(security);
        const meta = [
          `${signal}% ${t('signal')}`,
          network.channel ? `${t('channel')} ${network.channel}` : '',
          open ? t('openNetwork') : security || t('securedNetwork'),
          network.saved_uuid ? t('saved') : ''
        ].filter(Boolean).join(' · ');
        let action = `<button class="cf-btn primary" type="button" data-wifi-network="${index}">${escapeHtml(t('connect'))}</button>`;
        if (network.active) action = `<button class="cf-btn" type="button" disabled>${escapeHtml(t('connected'))}</button>`;
        else if (enterprise) action = `<button class="cf-btn" type="button" disabled title="${escapeHtml(t('enterpriseHint'))}">802.1X</button>`;
        return `<article class="settings-connectivity-item-v7c${network.active ? ' active' : ''}">
          <div class="settings-connectivity-item-copy-v7c">
            <strong title="${escapeHtml(network.ssid)}">${escapeHtml(network.ssid)}</strong>
            <small><span class="settings-connectivity-signal-v7c" aria-hidden="true"><i style="width:${signal}%"></i></span>${escapeHtml(meta)}</small>
          </div>
          <div class="settings-connectivity-item-actions-v7c">${action}</div>
        </article>`;
      }).join('') : `<div class="settings-connectivity-empty-v7c">${escapeHtml(say(wifi.error) || t('noNetworks'))}</div>`;
    }

    const savedList = $('wifiSaved');
    if (savedList) {
      savedList.innerHTML = saved.length ? saved.map((profile, index) => {
        const active = Boolean(profile.active || (current.uuid && profile.uuid === current.uuid));
        return `<article class="settings-connectivity-item-v7c${active ? ' active' : ''}">
          <div class="settings-connectivity-item-copy-v7c"><strong title="${escapeHtml(profile.ssid || profile.name)}">${escapeHtml(profile.ssid || profile.name || 'Wi-Fi')}</strong><small>${escapeHtml(profile.name || profile.uuid || '')}${profile.autoconnect ? ' · auto' : ''}${active ? ` · ${escapeHtml(t('active'))}` : ''}</small></div>
          <div class="settings-connectivity-item-actions-v7c">
            ${active ? `<button class="cf-btn" type="button" disabled>${escapeHtml(t('connected'))}</button>` : `<button class="cf-btn primary" type="button" data-wifi-saved="${index}">${escapeHtml(t('connectSaved'))}</button>`}
            <button class="cf-btn danger" type="button" data-wifi-forget="${index}">${escapeHtml(t('forget'))}</button>
          </div>
        </article>`;
      }).join('') : `<div class="settings-connectivity-empty-v7c">${escapeHtml(t('noSaved'))}</div>`;
    }
    renderHotspot();
    syncPowerPaneLabels();
  }

  function renderHotspot() {
    const hotspot = state.hotspot || {};
    const active = Boolean(hotspot.active);
    const restorePending = Boolean(hotspot.restore_pending);
    const clients = Array.isArray(hotspot.clients) ? hotspot.clients : [];
    setText('wifiHotspotState', active ? t('hotspotActive') : restorePending ? t('hotspotRestore') : t('hotspotStopped'));
    setText('wifiHotspotSsid', hotspot.ssid || hotspot.suggested_ssid || '--');
    setText('wifiHotspotUrl', hotspot.url || 'https://10.42.0.1/');
    setText('wifiHotspotBand', hotspot.band_label || (hotspot.band === 'a' ? '5 GHz' : '2.4 GHz'));
    setText('wifiHotspotClientCount', String(Number(hotspot.client_count) || clients.length || 0));
    setText('wifiHotspotClientBadge', String(Number(hotspot.client_count) || clients.length || 0));
    const statePill = $('wifiHotspotState');
    if (statePill) {
      statePill.classList.toggle('ok', active);
      statePill.classList.toggle('muted', !active);
    }
    const configure = $('wifiHotspotConfigure');
    const stop = $('wifiHotspotStop');
    const refresh = $('wifiHotspotRefresh');
    if (configure) {
      configure.textContent = t('hotspotConfigure');
      configure.disabled = state.busy || hotspot.available === false || Boolean(hotspot.radio?.hard_blocked);
    }
    if (stop) {
      stop.hidden = !active && !restorePending;
      stop.disabled = state.busy;
      stop.textContent = restorePending && !active ? t('hotspotRestore') : t('hotspotStop');
      stop.classList.toggle('danger', active);
      stop.classList.toggle('primary', restorePending && !active);
    }
    if (refresh) {
      refresh.disabled = state.busy;
      refresh.textContent = t('hotspotRefresh');
    }
    const clientsBox = $('wifiHotspotClients');
    if (clientsBox) clientsBox.hidden = !active;
    const list = $('wifiHotspotClientList');
    if (list) {
      list.innerHTML = clients.length ? clients.map(client => `<article class="settings-connectivity-item-v7c">
        <div class="settings-connectivity-item-copy-v7c"><strong>${escapeHtml(client.ip || 'client')}</strong><small>${escapeHtml(client.mac || '')}${client.state ? ` · ${escapeHtml(client.state)}` : ''}</small></div>
      </article>`).join('') : `<div class="settings-connectivity-empty-v7c">${escapeHtml(t('hotspotNoClients'))}</div>`;
    }
    const hotspotName = $('wifiHotspotName');
    if (hotspotName && !hotspotName.value) hotspotName.value = hotspot.ssid || hotspot.suggested_ssid || 'BOTHY-PI';
    const bandSelect = $('wifiHotspotBandSelect');
    if (bandSelect && !bandSelect.dataset.userChanged) bandSelect.value = hotspot.band === 'a' ? 'a' : 'bg';

    // Scanning or changing client networks while AP mode is active would stop the hotspot.
    for (const id of ['wifiScan', 'wifiOther', 'wifiDisconnect']) {
      const button = $(id);
      if (button) button.disabled = state.busy || active;
    }
  }

  function renderBluetooth() {
    const bluetooth = state.bluetooth || {};
    const radio = bluetooth.radio || {};
    const controller = bluetooth.controller || {};
    const devices = Array.isArray(bluetooth.devices) ? bluetooth.devices : [];
    state.lastBluetoothDevices = devices;

    setText('bluetoothManagerRadio', radioDescription(radio));
    setText('bluetoothManagerController', controller.alias || controller.name || controller.address || (bluetooth.available === false ? t('unavailable') : '--'));
    setText('bluetoothManagerPowered', controller.powered ? t('radioOn') : t('radioOff'));
    setText('bluetoothManagerDiscovery', controller.discovering ? t('discovering') : t('idle'));
    setText('bluetoothDeviceCount', String(devices.length));

    const scan = $('bluetoothScan');
    const radioOn = $('bluetoothRadioOn');
    if (scan) scan.disabled = state.busy || radio.present === false || radio.hard_blocked;
    if (radioOn) {
      radioOn.hidden = radio.present !== false && !radio.blocked && controller.powered;
      radioOn.disabled = state.busy || radio.present === false || radio.hard_blocked;
    }

    const list = $('bluetoothDevices');
    if (list) {
      list.innerHTML = devices.length ? devices.map((device, index) => {
        const paired = Boolean(device.paired || device.bonded);
        const statuses = [device.connected ? t('connected') : '', paired ? t('paired') : '', device.trusted ? t('trusted') : '', Number.isFinite(Number(device.rssi)) ? `RSSI ${device.rssi}` : ''].filter(Boolean).join(' · ');
        let primary = `<button class="cf-btn primary" type="button" data-bluetooth-pair="${index}">${escapeHtml(t('pair'))}</button>`;
        if (paired && !device.connected) primary = `<button class="cf-btn primary" type="button" data-bluetooth-connect="${index}">${escapeHtml(t('connect'))}</button>`;
        if (device.connected) primary = `<button class="cf-btn" type="button" data-bluetooth-disconnect="${index}">${escapeHtml(t('disconnect'))}</button>`;
        const remove = paired ? `<button class="cf-btn danger" type="button" data-bluetooth-remove="${index}">${escapeHtml(t('remove'))}</button>` : '';
        return `<article class="settings-connectivity-item-v7c${device.connected ? ' active' : ''}">
          <div class="settings-connectivity-item-copy-v7c"><strong title="${escapeHtml(device.alias || device.name || device.address)}">${escapeHtml(device.alias || device.name || device.address)}</strong><small>${escapeHtml(device.address || '')}${statuses ? ` · ${escapeHtml(statuses)}` : ''}</small></div>
          <div class="settings-connectivity-item-actions-v7c">${primary}${remove}</div>
        </article>`;
      }).join('') : `<div class="settings-connectivity-empty-v7c">${escapeHtml(say(bluetooth.error) || t('noDevices'))}</div>`;
    }
    syncPowerPaneLabels();
  }

  function updateCopy() {
    setText('openWifiManager', t('manage'));
    setText('openBluetoothManager', t('manage'));
    setText('connectivityTitle', t('title'));
    setText('connectivitySubtitle', t('subtitle'));
    setText('connectivityTabWifi', t('wifi'));
    setText('connectivityTabBluetooth', t('bluetooth'));
    setText('wifiScan', t('scanWifi'));
    setText('wifiOther', t('otherNetwork'));
    setText('wifiDisconnect', t('disconnect'));
    setText('wifiRadioOn', t('turnWifiOn'));
    setText('wifiConnectCancel', t('cancel'));
    setText('wifiConnectSubmit', t('connect'));
    setText('wifiConnectHint', t('wifiFormHint'));
    setText('wifiHotspotConfigure', t('hotspotConfigure'));
    setText('wifiHotspotStop', t('hotspotStop'));
    setText('wifiHotspotRefresh', t('hotspotRefresh'));
    setText('wifiHotspotQr', t('hotspotQr'));
    setText('wifiHotspotGenerate', t('hotspotGenerate'));
    setText('wifiHotspotStart', t('hotspotStart'));
    setText('bluetoothScan', t('scanBt'));
    setText('bluetoothRadioOn', t('turnBtOn'));
    setText('bluetoothRefresh', t('refresh'));
    setText('bluetoothPairCancel', t('cancel'));
    setText('bluetoothPairSubmit', t('pairConnect'));
    setText('connectivityDone', t('close'));
    const close = $('connectivityClose');
    if (close) close.setAttribute('aria-label', t('close'));
    const warning = document.querySelector('#connectivityPanelWifi .settings-connectivity-warning-v7c span');
    if (warning) warning.textContent = t('remoteWarning');
    const pairHint = document.querySelector('#bluetoothPairForm .settings-capability-note');
    if (pairHint) pairHint.textContent = t('pairHint');
    if (state.wifi) renderWifi();
    if (state.hotspot) renderHotspot();
    if (state.bluetooth) renderBluetooth();
  }

  function activateTab(tab) {
    state.activeTab = tab === 'bluetooth' ? 'bluetooth' : 'wifi';
    document.querySelectorAll('[data-connectivity-tab]').forEach(button => {
      const active = button.dataset.connectivityTab === state.activeTab;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', active ? 'true' : 'false');
      button.tabIndex = active ? 0 : -1;
    });
    document.querySelectorAll('[data-connectivity-panel]').forEach(panel => {
      const active = panel.dataset.connectivityPanel === state.activeTab;
      panel.hidden = !active;
      panel.classList.toggle('active', active);
    });
  }

  function focusableElements() {
    const dialog = document.querySelector('#connectivityManager [role="dialog"]');
    if (!dialog) return [];
    return Array.from(dialog.querySelectorAll('button:not([disabled]):not([hidden]), input:not([disabled]):not([hidden]), select:not([disabled]):not([hidden]), [href], [tabindex]:not([tabindex="-1"])')).filter(element => element.offsetParent !== null);
  }

  async function openManager(tab) {
    const layer = $('connectivityManager');
    if (!layer) return;
    state.previousFocus = document.activeElement;
    activateTab(tab);
    updateCopy();
    layer.hidden = false;
    layer.setAttribute('aria-hidden', 'false');
    document.body.classList.add('settings-connectivity-open-v7c');
    setMessage(t('loading'));
    requestAnimationFrame(() => (tab === 'bluetooth' ? $('connectivityTabBluetooth') : $('connectivityTabWifi'))?.focus());
    await refreshConnectivity();
  }

  function closeManager() {
    const layer = $('connectivityManager');
    if (layer) {
      layer.hidden = true;
      layer.setAttribute('aria-hidden', 'true');
    }
    document.body.classList.remove('settings-connectivity-open-v7c');
    closeWifiForm();
    closeHotspotForm();
    closeBluetoothForm();
    if (state.previousFocus && typeof state.previousFocus.focus === 'function') state.previousFocus.focus();
  }

  async function refreshConnectivity(button = null) {
    setBusy(button, true, t('working'));
    state.busy = true;
    try {
      const payload = await getConnectivity();
      state.wifi = payload.wifi || null;
      state.hotspot = payload.hotspot || null;
      state.bluetooth = payload.bluetooth || null;
      renderWifi();
      renderHotspot();
      renderBluetooth();
      setMessage(payload.message || t('statusUpdated'), 'ok');
    } catch (error) {
      setMessage(error.message, 'error');
    } finally {
      state.busy = false;
      setBusy(button, false);
      if (state.wifi) renderWifi();
      if (state.hotspot) renderHotspot();
      if (state.bluetooth) renderBluetooth();
    }
  }

  async function runConnectivity(action, payload, button, successMessage = '') {
    if (state.busy) return null;
    state.busy = true;
    setBusy(button, true, t('working'));
    setMessage(t('working'));
    try {
      const response = await connectivityAction(action, payload);
      applyPayload(response);
      setMessage(response.message || successMessage || t('ready'), 'ok');
      return response;
    } catch (error) {
      if (action === 'wifi-connect' || action === 'wifi-connect-saved' || action === 'wifi-disconnect' || action === 'wifi-hotspot-start' || action === 'wifi-hotspot-stop') {
        const changedMessage = action.startsWith('wifi-hotspot-') ? t('hotspotChanged') : t('networkMayHaveChanged');
        setMessage((error instanceof TypeError || error.status === 0 || typeof error.status === 'undefined') ? changedMessage : error.message, 'error');
      } else {
        setMessage(error.message, 'error');
      }
      return null;
    } finally {
      state.busy = false;
      setBusy(button, false);
      if (state.wifi) renderWifi();
      if (state.hotspot) renderHotspot();
      if (state.bluetooth) renderBluetooth();
    }
  }

  async function turnRadioOn(radio, button) {
    if (state.busy) return;
    state.busy = true;
    setBusy(button, true, t('working'));
    try {
      const response = await settingsAction('radio', {radio, blocked: false});
      setMessage(response.message || `${radio} enabled.`, 'ok');
      await refreshConnectivity();
    } catch (error) {
      setMessage(error.message, 'error');
    } finally {
      state.busy = false;
      setBusy(button, false);
    }
  }

  function closeWifiForm() {
    const form = $('wifiConnectForm');
    if (form) form.hidden = true;
    if ($('wifiConnectPassword')) { $('wifiConnectPassword').value = ''; $('wifiConnectPassword').type = 'password'; }
    if ($('wifiPasswordShow')) $('wifiPasswordShow').checked = false;
    if ($('wifiConnectUuid')) $('wifiConnectUuid').value = '';
    if (form) {
      delete form.dataset.security;
      delete form.dataset.bssid;
    }
  }

  function showWifiForm(network = null, hidden = false) {
    const form = $('wifiConnectForm');
    if (!form) return;
    const ssid = network?.ssid || '';
    const security = String(network?.security || '');
    const open = isOpenSecurity(security);
    if (isEnterpriseSecurity(security)) {
      setMessage(t('enterpriseHint'), 'error');
      return;
    }
    $('wifiConnectSsid').value = ssid;
    $('wifiConnectSsid').readOnly = Boolean(network && ssid);
    $('wifiConnectPassword').value = '';
    $('wifiConnectPassword').type = 'password';
    if ($('wifiPasswordShow')) $('wifiPasswordShow').checked = false;
    $('wifiConnectPassword').required = !open && Boolean(network);
    $('wifiConnectHidden').checked = Boolean(hidden);
    $('wifiConnectUuid').value = '';
    form.dataset.security = security;
    form.dataset.bssid = String(network?.bssid || '');
    setText('wifiConnectHeading', ssid || t('otherNetwork'));
    setText('wifiPasswordLabel', open ? t('passwordOptional') : t('passwordRequired'));
    form.hidden = false;
    requestAnimationFrame(() => (ssid ? $('wifiConnectPassword') : $('wifiConnectSsid'))?.focus());
  }

  async function submitWifi(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = $('wifiConnectSubmit');
    const ssid = String($('wifiConnectSsid')?.value || '').trim();
    const password = String($('wifiConnectPassword')?.value || '');
    const hidden = Boolean($('wifiConnectHidden')?.checked);
    const security = String(form.dataset.security || (password ? 'secured' : 'open'));
    const bssid = String(form.dataset.bssid || '');
    if (!ssid) {
      setMessage(t('invalidSsid'), 'error');
      $('wifiConnectSsid')?.focus();
      return;
    }
    const response = await runConnectivity('wifi-connect', {ssid, password, hidden, security, bssid}, button);
    if (response) closeWifiForm();
  }

  function closeHotspotForm() {
    const form = $('wifiHotspotForm');
    if (form) form.hidden = true;
    const password = $('wifiHotspotPassword');
    if (password) { password.value = ''; password.type = 'password'; }
    const show = $('wifiHotspotShowPassword');
    if (show) show.checked = false;
  }

  function generateHotspotPassword() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%+-_';
    const bytes = new Uint32Array(16);
    if (window.crypto?.getRandomValues) window.crypto.getRandomValues(bytes);
    else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 0xffffffff);
    const value = Array.from(bytes, number => alphabet[number % alphabet.length]).join('');
    const field = $('wifiHotspotPassword');
    if (field) { field.value = value; field.type = 'text'; }
    const show = $('wifiHotspotShowPassword');
    if (show) show.checked = true;
  }

  function showHotspotForm() {
    const form = $('wifiHotspotForm');
    if (!form) return;
    const hotspot = state.hotspot || {};
    $('wifiHotspotName').value = hotspot.ssid || hotspot.suggested_ssid || 'BOTHY-PI';
    $('wifiHotspotBandSelect').value = hotspot.band === 'a' ? 'a' : 'bg';
    $('wifiHotspotPassword').value = '';
    $('wifiHotspotPassword').type = 'password';
    $('wifiHotspotShowPassword').checked = false;
    form.hidden = false;
    requestAnimationFrame(() => $('wifiHotspotPassword')?.focus());
  }

  async function submitHotspot(event) {
    event.preventDefault();
    const ssid = String($('wifiHotspotName')?.value || '').trim();
    const password = String($('wifiHotspotPassword')?.value || '');
    const band = String($('wifiHotspotBandSelect')?.value || 'bg');
    if (!/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,31}$/.test(ssid) || new TextEncoder().encode(ssid).length > 32) {
      setMessage(t('hotspotInvalidSsid'), 'error');
      $('wifiHotspotName')?.focus();
      return;
    }
    if (!/^[A-Za-z0-9!@#$%^&*()_+\-=\[\]{}:,.?]{8,63}$/.test(password)) {
      setMessage(t('hotspotInvalidPassword'), 'error');
      $('wifiHotspotPassword')?.focus();
      return;
    }
    if (!window.confirm(t('hotspotConfirmStart'))) return;
    const response = await runConnectivity('wifi-hotspot-start', {ssid, password, band}, $('wifiHotspotStart'));
    if (response) closeHotspotForm();
  }

  async function stopHotspot() {
    const restoreOnly = Boolean(state.hotspot?.restore_pending) && !state.hotspot?.active;
    if (!window.confirm(t(restoreOnly ? 'hotspotConfirmRestore' : 'hotspotConfirmStop'))) return;
    await runConnectivity('wifi-hotspot-stop', {restore_previous: true}, $('wifiHotspotStop'));
  }

  function closeBluetoothForm() {
    const form = $('bluetoothPairForm');
    if (form) form.hidden = true;
    if ($('bluetoothPairPin')) $('bluetoothPairPin').value = '';
    if ($('bluetoothPairAddress')) $('bluetoothPairAddress').value = '';
  }

  function showBluetoothForm(device) {
    const form = $('bluetoothPairForm');
    if (!form || !device) return;
    setText('bluetoothPairName', device.alias || device.name || device.address || 'Bluetooth device');
    $('bluetoothPairAddress').value = String(device.address || '');
    $('bluetoothPairPin').value = '';
    form.hidden = false;
    requestAnimationFrame(() => $('bluetoothPairPin')?.focus());
  }

  async function submitBluetooth(event) {
    event.preventDefault();
    const address = String($('bluetoothPairAddress')?.value || '');
    const pin = String($('bluetoothPairPin')?.value || '').trim();
    if (pin && !/^\d{1,16}$/.test(pin)) {
      setMessage(t('invalidPin'), 'error');
      $('bluetoothPairPin')?.focus();
      return;
    }
    const response = await runConnectivity('bluetooth-pair', {address, pin}, $('bluetoothPairSubmit'));
    if (response) closeBluetoothForm();
  }

  async function handleDelegatedAction(event) {
    const networkButton = event.target.closest('[data-wifi-network]');
    if (networkButton) {
      const network = state.lastWifiNetworks[Number(networkButton.dataset.wifiNetwork)];
      if (!network || network.active) return;
      if (network.saved_uuid) {
        await runConnectivity('wifi-connect-saved', {uuid: network.saved_uuid}, networkButton);
      } else {
        showWifiForm(network, false);
      }
      return;
    }

    const savedButton = event.target.closest('[data-wifi-saved]');
    if (savedButton) {
      const profile = state.lastWifiSaved[Number(savedButton.dataset.wifiSaved)];
      if (profile?.uuid) await runConnectivity('wifi-connect-saved', {uuid: profile.uuid}, savedButton);
      return;
    }

    const forgetButton = event.target.closest('[data-wifi-forget]');
    if (forgetButton) {
      const profile = state.lastWifiSaved[Number(forgetButton.dataset.wifiForget)];
      if (profile?.uuid && window.confirm(t('wifiForgetConfirm'))) await runConnectivity('wifi-forget', {uuid: profile.uuid}, forgetButton);
      return;
    }

    const pairButton = event.target.closest('[data-bluetooth-pair]');
    if (pairButton) {
      showBluetoothForm(state.lastBluetoothDevices[Number(pairButton.dataset.bluetoothPair)]);
      return;
    }

    for (const [attribute, action, confirmation] of [
      ['data-bluetooth-connect', 'bluetooth-connect', ''],
      ['data-bluetooth-disconnect', 'bluetooth-disconnect', t('btDisconnectConfirm')],
      ['data-bluetooth-remove', 'bluetooth-remove', t('btRemoveConfirm')]
    ]) {
      const button = event.target.closest(`[${attribute}]`);
      if (!button) continue;
      const index = Number(button.getAttribute(attribute));
      const device = state.lastBluetoothDevices[index];
      if (!device?.address) return;
      if (confirmation && !window.confirm(confirmation)) return;
      await runConnectivity(action, {address: device.address}, button);
      return;
    }
  }

  function wire() {
    $('openWifiManager')?.addEventListener('click', () => openManager('wifi'));
    $('openBluetoothManager')?.addEventListener('click', () => openManager('bluetooth'));
    $('connectivityClose')?.addEventListener('click', closeManager);
    $('connectivityDone')?.addEventListener('click', closeManager);
    $('connectivityTabWifi')?.addEventListener('click', () => activateTab('wifi'));
    $('connectivityTabBluetooth')?.addEventListener('click', () => activateTab('bluetooth'));

    $('wifiScan')?.addEventListener('click', event => runConnectivity('wifi-scan', {}, event.currentTarget));
    $('wifiOther')?.addEventListener('click', () => showWifiForm(null, true));
    $('wifiDisconnect')?.addEventListener('click', event => {
      if (window.confirm(t('wifiDisconnectConfirm'))) runConnectivity('wifi-disconnect', {}, event.currentTarget);
    });
    $('wifiRadioOn')?.addEventListener('click', event => turnRadioOn('wifi', event.currentTarget));
    $('wifiConnectCancel')?.addEventListener('click', closeWifiForm);
    $('wifiConnectForm')?.addEventListener('submit', submitWifi);
    $('wifiPasswordShow')?.addEventListener('change', event => {
      const password = $('wifiConnectPassword');
      if (password) password.type = event.currentTarget.checked ? 'text' : 'password';
    });
    $('wifiHotspotConfigure')?.addEventListener('click', showHotspotForm);
    $('wifiHotspotCancel')?.addEventListener('click', closeHotspotForm);
    $('wifiHotspotForm')?.addEventListener('submit', submitHotspot);
    $('wifiHotspotStop')?.addEventListener('click', stopHotspot);
    $('wifiHotspotRefresh')?.addEventListener('click', event => refreshConnectivity(event.currentTarget));
    $('wifiHotspotGenerate')?.addEventListener('click', generateHotspotPassword);
    $('wifiHotspotShowPassword')?.addEventListener('change', event => {
      const password = $('wifiHotspotPassword');
      if (password) password.type = event.currentTarget.checked ? 'text' : 'password';
    });
    $('wifiHotspotBandSelect')?.addEventListener('change', event => { event.currentTarget.dataset.userChanged = '1'; });

    $('bluetoothScan')?.addEventListener('click', event => runConnectivity('bluetooth-scan', {}, event.currentTarget));
    $('bluetoothRadioOn')?.addEventListener('click', event => turnRadioOn('bluetooth', event.currentTarget));
    $('bluetoothRefresh')?.addEventListener('click', event => refreshConnectivity(event.currentTarget));
    $('bluetoothPairCancel')?.addEventListener('click', closeBluetoothForm);
    $('bluetoothPairForm')?.addEventListener('submit', submitBluetooth);

    document.addEventListener('click', handleDelegatedAction);
    $('connectivityManager')?.addEventListener('mousedown', event => {
      if (event.target === $('connectivityManager')) closeManager();
    });

    document.addEventListener('keydown', event => {
      const layer = $('connectivityManager');
      if (!layer || layer.hidden) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closeManager();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = focusableElements();
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });

    window.addEventListener('bothyLanguageChanged', updateCopy);
    document.addEventListener('click', event => {
      if (event.target.closest('.cf-lang [data-lang]')) setTimeout(updateCopy, 0);
    });
    updateCopy();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire, {once: true});
  else wire();
})();
