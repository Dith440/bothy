// BOTHY_SETTINGS_CONTROL_PLANE_V2
(() => {
  'use strict';
  // BOTHY_RELEASE1_STABILIZATION_V1
  // BOTHY_RELEASE2A1_LAN_PIN_V1
  // BOTHY_RELEASE7A_OPERATIONS_RECOVERY_V1
  // BOTHY_RELEASE8A_RECOVERY_KIT_V1
  const API = '/api/settings';
  const $ = id => document.getElementById(id);
  const $$ = selector => Array.from(document.querySelectorAll(selector));
  const logEl = $('settingsLog');
  const DEFAULT_TEXT = new WeakMap();
  let lastStatus = null;
  let lastOperations = null;
  let csrfToken = '';
  let authenticated = false;
  let refreshTimer = null;

  const escapeHtml = value => String(value ?? '').replace(/[&<>'"]/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[character]));
  const say = text => window.BothySettingsGerman ? window.BothySettingsGerman.say(text) : text;  // settings-german-v1.js
  const PROFILES = {full:'Full', balanced:'Balanced', cool:'Cool', mesh:'Mesh only', maps:'Maps only', manual:'set by hand'};
  const profileName = name => say(PROFILES[name] || name);
  const now = () => new Date().toLocaleTimeString(document.documentElement.lang === 'de' ? 'de-DE' : 'en-GB', {hour:'2-digit', minute:'2-digit', second:'2-digit'});

  function log(message, outcome='') {
    if (!logEl) return;
    const prefix = outcome ? `[${say(outcome).toUpperCase()}] ` : '';
    logEl.textContent = `${now()}  ${prefix}${say(message)}\n` + (logEl.textContent || '');
  }

  function toast(message, outcome='active') {
    let box = $('settingsToast');
    if (!box) {
      box = document.createElement('div');
      box.id = 'settingsToast';
      document.body.appendChild(box);
    }
    box.className = `settings-toast outcome-${outcome}`;
    box.textContent = say(message);
    requestAnimationFrame(() => box.classList.add('show'));
    clearTimeout(box._timer);
    box._timer = setTimeout(() => box.classList.remove('show'), outcome === 'failed' ? 4800 : 3200);
  }

  // The words on a button: a power profile has its name in <strong>, next to a line that explains it.
  const face = button => button.querySelector('strong') || button;

  function rememberText(button) {
    if (button && !DEFAULT_TEXT.has(button)) DEFAULT_TEXT.set(button, face(button).textContent.trim());
  }

  /** A button that switches something says what it will do. It keeps "Done" or "Switching…" until that is over. */
  function setSwitch(button, on) {
    if (!button) return;
    DEFAULT_TEXT.set(button, say(on ? 'Switch off' : 'Switch on'));
    if (!['is-busy', 'is-success', 'is-error'].some(name => button.classList.contains(name))) button.textContent = DEFAULT_TEXT.get(button);
  }

  function setButtonBusy(button, busy=true, label='Working…') {
    if (!button) return;
    rememberText(button);
    button.classList.toggle('is-busy', busy);
    button.disabled = busy;
    button.setAttribute('aria-busy', busy ? 'true' : 'false');
    face(button).textContent = busy ? say(label) : DEFAULT_TEXT.get(button);
  }

  function markButtonResult(button, outcome='active', message='Done') {
    if (!button) return;
    const failed = ['failed', 'unsupported'].includes(outcome);
    button.classList.remove('is-busy');
    button.classList.add(failed ? 'is-error' : 'is-success');
    button.disabled = false;
    button.setAttribute('aria-busy', 'false');
    face(button).textContent = say(failed ? (outcome === 'unsupported' ? 'Unsupported' : 'Failed') : outcome === 'scheduled' ? 'Scheduled' : outcome === 'verified' ? 'Verified' : 'Done');
    toast(message, outcome);
    setTimeout(() => {
      button.classList.remove('is-success', 'is-error');
      face(button).textContent = DEFAULT_TEXT.get(button) || face(button).textContent;
    }, failed ? 2600 : 1700);
  }

  function setText(id, value) {
    const element = $(id);
    // The badges keep the English word: settings-pills-v1.js reads it and writes its own German.
    if (element) element.textContent = (element.classList.contains('settings-pill') ? value : say(value)) ?? '--';
  }

  /* The line under the PIN field. These two only say that the page is locked, which the dialog shows already:
     no red line before anyone typed a PIN. */
  function setAuthError(message) {
    const text = String(message || '');
    setText('settingsAuthError', ['authentication required', 'Enter the Bothy Settings administrator PIN.'].includes(text) ? '' : text);
  }

  function showAuth(message='Enter the Bothy Settings administrator PIN.') {
    authenticated = false;
    csrfToken = '';
    document.body.classList.add('settings-locked');
    delete document.body.dataset.settingsUnlocked;
    const overlay = $('settingsAuthOverlay');
    if (overlay) overlay.hidden = false;
    setAuthError(message);
    setText('authState', 'Controls locked');
    setText('authDetail', 'Remote PIN required');
    setText('authSidebarState', 'Controls locked');
    setTimeout(() => $('settingsPin')?.focus(), 40);
  }

  function hideAuth(auth) {
    authenticated = true;
    csrfToken = String(auth.csrf_token || '');
    document.body.classList.remove('settings-locked');
    document.body.dataset.settingsUnlocked = '1'; // the status beside the title (bothy-icons.js)
    const overlay = $('settingsAuthOverlay');
    if (overlay) overlay.hidden = true;
    const local = Boolean(auth.local_client);
    setText('authState', local ? 'Local kiosk paired' : 'Remote session unlocked');
    setText('authDetail', local ? 'Loopback client · no PIN prompt' : 'Signed session · CSRF protected');
    setText('authSidebarState', local ? 'Local protected controls' : 'Remote protected controls');
    if ($('lockSettings')) $('lockSettings').hidden = local;
    if ($('settingsPin')) $('settingsPin').value = '';
    setText('settingsAuthError', '');
  }

  async function request(path, options={}, retried=false) {
    const headers = new Headers(options.headers || {});
    const method = String(options.method || 'GET').toUpperCase();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && csrfToken && path !== '/auth/login') {
      headers.set('X-Bothy-CSRF', csrfToken);
    }
    const response = await fetch(API + path, {
      ...options,
      method,
      headers,
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const text = await response.text();
    let data;
    try { data = text ? JSON.parse(text) : {}; }
    catch (_) { data = {ok: response.ok, error: text || `HTTP ${response.status}`}; }
    if (response.status === 401 && path !== '/auth/login') {
      showAuth(data.message || data.error || 'Settings session expired.');
    }
    // The session can be renewed meanwhile (the kiosk gets a new one when it expires, and other Settings
    // scripts ask for it): fetch the current token once and send the action again.
    if (response.status === 403 && /csrf/i.test(String(data.error || '')) && !retried && path !== '/auth/status') {
      try {
        const auth = await request('/auth/status');
        if (auth?.authenticated) {
          csrfToken = String(auth.csrf_token || '');
          return request(path, options, true);
        }
      } catch (_) { /* fall through to the original error */ }
    }
    if (!response.ok || data.ok === false) {
      const error = new Error(data.error || data.message || `HTTP ${response.status}`);
      error.status = response.status;
      error.outcome = data.outcome || 'failed';
      error.payload = data;
      throw error;
    }
    return data;
  }

  async function ensureAuth() {
    try {
      const auth = await request('/auth/status');
      hideAuth(auth);
      return true;
    } catch (error) {
      if (error.status !== 401) showAuth(`Settings protection check failed: ${error.message}`);
      return false;
    }
  }

  async function login(event) {
    event.preventDefault();
    const button = $('settingsUnlock');
    setButtonBusy(button, true, 'Unlocking…');
    setText('settingsAuthError', '');
    try {
      const auth = await request('/auth/login', {
        method: 'POST',
        headers: {'Content-Type':'application/json'},
        body: JSON.stringify({pin: $('settingsPin')?.value || ''}),
      });
      hideAuth(auth);
      markButtonResult(button, 'active', 'Settings controls unlocked.');
      await refresh(false);
    } catch (error) {
      setAuthError(error.message);
      markButtonResult(button, 'failed', error.message);
      $('settingsPin')?.select();
    }
  }

  async function logout() {
    const button = $('lockSettings');
    setButtonBusy(button, true, 'Locking…');
    try {
      await request('/auth/logout', {method:'POST', headers:{'Content-Type':'application/json'}, body:'{}'});
    } catch (_) {
      // The local browser may be immediately auto-paired again; clear local state regardless.
    }
    showAuth('Settings controls were locked. Enter the administrator PIN to continue.');
    if (button) setButtonBusy(button, false);
  }

  async function changeLanPin(event) {
    event.preventDefault();
    const button = $('settingsPinChange');
    const currentPin = $('settingsCurrentPin')?.value || '';
    const newPin = $('settingsNewPin')?.value || '';
    const confirmPin = $('settingsConfirmPin')?.value || '';
    const result = $('settingsPinChangeState');
    const setResult = (message, state='') => {
      if (!result) return;
      result.textContent = say(message);
      result.classList.toggle('ok', state === 'ok');
      result.classList.toggle('error', state === 'error');
    };

    if (!/^\d{4,16}$/.test(currentPin)) {
      setResult('Enter the current 4–16 digit PIN.', 'error');
      $('settingsCurrentPin')?.focus();
      return;
    }
    if (!/^\d{4,16}$/.test(newPin)) {
      setResult('The new PIN must contain 4–16 digits.', 'error');
      $('settingsNewPin')?.focus();
      return;
    }
    if (newPin !== confirmPin) {
      setResult('The two new PIN entries do not match.', 'error');
      $('settingsConfirmPin')?.focus();
      return;
    }
    if (newPin === currentPin) {
      setResult('Choose a different PIN.', 'error');
      $('settingsNewPin')?.focus();
      return;
    }

    setButtonBusy(button, true, 'Changing…');
    setResult('Updating the LAN Settings PIN…');
    try {
      const data = await request('/auth/change-pin', {
        method: 'POST',
        headers: {'Content-Type':'application/json'},
        body: JSON.stringify({current_pin:currentPin, new_pin:newPin, confirm_pin:confirmPin}),
      });
      csrfToken = String(data.csrf_token || csrfToken);
      for (const id of ['settingsCurrentPin','settingsNewPin','settingsConfirmPin']) {
        if ($(id)) $(id).value = '';
      }
      const message = data.message || 'LAN Settings PIN changed.';
      setResult(message, 'ok');
      log(message, 'completed');
      markButtonResult(button, 'completed', message);
    } catch (error) {
      setResult(error.message, 'error');
      log(`PIN change: ${error.message}`, 'failed');
      markButtonResult(button, 'failed', error.message);
      $('settingsCurrentPin')?.select();
    }
  }

  function isActive(service) {
    return Boolean(service && service.present !== false && String(service.active || '').trim() === 'active');
  }

  function normalizeProfileButtons() {
    $$('[data-action="profile"]').forEach(button => {
      rememberText(button);
      button.classList.add('profile-btn');
      button.classList.remove('primary');
    });
  }

  function setActiveProfile(mode) {
    normalizeProfileButtons();
    setText('powerMode', mode || 'manual');
    $$('[data-action="profile"]').forEach(button => {
      const active = button.dataset.mode === mode;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function renderServices(catalog) {
    const container = $('serviceList');
    if (!container) return;
    if (!Array.isArray(catalog) || !catalog.length) {
      container.innerHTML = `<p class="settings-muted">${escapeHtml(say('No service catalog was returned.'))}</p>`;
      return;
    }
    container.innerHTML = catalog.map(service => {
      const active = isActive(service);
      const present = service.present !== false;
      const manageable = Boolean(service.manageable && present);
      const state = present ? (service.active || 'unknown') : 'not installed';
      const enabled = present ? (service.enabled || 'unknown') : 'missing';
      const classes = [active ? 'service-active' : 'service-inactive', present ? '' : 'service-missing'].filter(Boolean).join(' ');
      const button = manageable
        ? `<button class="cf-btn" data-cd-icon="${active ? 'stop' : 'play'}" data-service="${escapeHtml(service.key)}" data-enable="${active ? '0' : '1'}">${say(active ? 'Stop' : 'Start')}</button>`
        : `<button class="cf-btn" disabled title="${escapeHtml(say(service.critical ? 'Protected critical service' : (!present && service.hint) || 'Not manageable'))}">${say(service.critical ? 'Protected' : (present ? 'Unavailable' : 'Not installed'))}</button>`;
      return `<div class="service-item ${classes}"><div class="service-copy"><strong>${escapeHtml(say(service.label || service.key))}</strong><small>${escapeHtml(say(service.description || ''))} · ${escapeHtml(service.unit || '')} · ${escapeHtml(say(enabled))}</small></div><span class="settings-pill ${active ? 'ok' : 'muted'}">${escapeHtml(say(state))}</span>${button}</div>`;
    }).join('');
  }

  // Settings > Services > Apps: the same switch as `sudo bothy apps on|off APP`.
  function renderApps(apps) {
    const container = $('appList');
    if (!container) return;
    const de = document.documentElement.lang.startsWith('de');
    if (!apps || !Array.isArray(apps.list)) {
      container.innerHTML = `<p class="settings-muted">${de ? 'Diese Version meldet keine Apps.' : 'This version reports no apps.'}</p>`;
      return;
    }
    container.innerHTML = apps.list.map(app => {
      const name = escapeHtml(de ? app.de : app.en);
      const note = app.services ? (de ? `${app.services} ${app.services === 1 ? 'Dienst' : 'Dienste'}` : `${app.services} ${app.services === 1 ? 'service' : 'services'}`)
        : (de ? 'nur ausgeblendet' : 'only hidden');
      const state = app.on ? (de ? 'an' : 'on') : (de ? 'aus' : 'off');
      const label = app.on ? (de ? 'Ausschalten' : 'Switch off') : (de ? 'Einschalten' : 'Switch on');
      return `<div class="service-item ${app.on ? 'service-active' : 'service-inactive'}" data-app-row="${escapeHtml(app.id)}"><div class="service-copy"><strong>${name}</strong><small>${escapeHtml(note)}</small></div>`
        + `<span class="settings-pill ${app.on ? 'ok' : 'muted'}">${state}</span>`
        + `<button class="cf-btn" data-cd-icon="power" data-app-toggle="${escapeHtml(app.id)}" data-enable="${app.on ? '0' : '1'}">${label}</button></div>`;
    }).join('');
  }

  function setCapability(kind, capability) {
    const available = Boolean(capability?.available);
    const wrapper = $(`${kind}Capability`);
    wrapper?.classList.toggle('unsupported', !available);
    setText(`${kind}Support`, available ? 'supported' : 'unsupported');
    const pill = $(`${kind}Support`);
    pill?.classList.toggle('ok', available);
    pill?.classList.toggle('muted', !available);
    setText(`${kind}Reason`, available ? '' : (capability?.reason || 'Not supported by this hardware stack.'));
    const controls = $(`${kind}Controls`);
    controls?.classList.toggle('settings-controls-disabled', !available);
    controls?.querySelectorAll('button,input,select').forEach(element => { element.disabled = !available; });
  }

  function formatTarget(value) {
    return say(({home:'Home', ask:'Ask AI', medical:'Medical', maps:'Maps', kiwix:'Library', mesh:'Mesh', notes:'Notes', tools:'Field Tools', translate:'Translate', media:'Media', vault:'Vault', knowledge:'Knowledge', settings:'Settings'})[value]) || value || '--';
  }

  function renderKiosk(kiosk) {
    if (!kiosk) return;
    if ($('kioskTarget') && kiosk.target_key) $('kioskTarget').value = kiosk.target_key;
    if ($('kioskZoom') && kiosk.zoom) $('kioskZoom').value = kiosk.zoom;
    const pending = Boolean(kiosk.restart_required);
    setText('kioskState', pending ? 'restart' : '');  // settings-pills-v1.js shows it as "Restart needed"
    setText('kioskConfigured', `${formatTarget(kiosk.target_key)} · ${kiosk.zoom === 'auto' ? say('automatic zoom') : `${Math.round(Number(kiosk.zoom || 0) * 100)}%`}`);
    const active = kiosk.active || {};
    setText('kioskActive', active.running ? `${Math.round(Number(active.zoom || 0) * 100)}%` : 'not running');
    setText('kioskRestartState', pending ? 'restart required' : active.running ? 'not needed' : 'saved for the next start');
    $('kioskRestartState')?.classList.toggle('settings-result-scheduled', pending);
  }

  function renderBackups(backups) {
    const controllerOk = Boolean(backups && backups.ok !== false);
    const destinations = backups?.destinations || {};
    const primary = destinations.primary || {key:'primary'};
    const external = destinations.external || {key:'external'};
    // Backup Center v1 owns the dedicated Backup pane. Keep only the compact
    // Overview summary here so the legacy renderer cannot disable or relabel
    // the guided USB controls while their controller is refreshing.
    if (document.querySelector('.settings-backup-pane-v1')) {
      const made = backups?.last?.created_utc ? new Date(backups.last.created_utc) : null;  // the newest one, on USB too
      setText('backupSummary', !controllerOk ? (document.documentElement.lang.startsWith('de') ? 'Status nicht verfügbar' : 'status unavailable') : made ? made.toLocaleString(document.documentElement.lang.startsWith('de') ? 'de-DE' : 'en-GB', {dateStyle:'medium', timeStyle:'short'}) : (document.documentElement.lang.startsWith('de') ? 'noch keine Sicherung' : 'no backup yet'));
      return;
    }
    const select = $('backupDestination');
    const externalReady = Boolean(controllerOk && external.configured && external.exists && external.writable && (external.independent_device ?? external.separate_filesystem));
    const externalOption = select?.querySelector('option[value="external"]');
    if (externalOption) externalOption.disabled = !externalReady;
    if (select?.value === 'external' && !externalReady) select.value = 'primary';
    const selectedKey = select?.value || 'primary';
    const selected = destinations[selectedKey] || (selectedKey === 'external' ? external : primary);
    const independent = selected.key !== 'external' || Boolean(selected.independent_device ?? selected.separate_filesystem);
    const ready = Boolean(controllerOk && selected.exists && selected.writable && independent);

    let detail;
    if (!controllerOk) {
      detail = `Backup status error: ${backups?.error || 'controller unavailable'}`;
    } else {
      detail = selected.path || (selected.key === 'external' ? 'No independent external destination configured' : 'not configured');
      if (selected.exists) detail += ` · ${selected.free_gb ?? '--'} GB free`;
      if (selected.key === 'external') detail += independent ? ' · independent device' : ` · ${selected.independence_reason || 'not independent'}`;
      if (selected.latest) detail += ` · latest ${String(selected.latest).split('/').pop()}${selected.latest_verified ? ' (verified)' : ''}`;
    }
    setText('backupDestinationDetail', detail);

    let state = 'unavailable';
    if (!controllerOk) state = 'status error';
    else if (ready) state = selected.latest_verified ? 'verified' : 'ready';
    else if (selected.key === 'external' && !selected.configured) state = 'not configured';
    setText('backupState', state);
    const stateNode = $('backupState');
    stateNode?.classList.toggle('ok', ready);
    stateNode?.classList.toggle('failed', !ready && state !== 'not configured');
    stateNode?.classList.toggle('muted', state === 'not configured');

    document.querySelectorAll('[data-action="backup-core"],[data-action="backup-state"]').forEach((button) => {
      button.disabled = !ready;
      button.setAttribute('aria-disabled', String(!ready));
      button.title = ready ? '' : detail;
    });
    const verifyButton = document.querySelector('[data-action="verify-backup"]');
    if (verifyButton) {
      const canVerify = Boolean(ready && selected.latest);
      verifyButton.disabled = !canVerify;
      verifyButton.setAttribute('aria-disabled', String(!canVerify));
      verifyButton.title = canVerify ? '' : ready ? 'No backup archive is available to verify.' : detail;
    }
    setText('backupSummary', !controllerOk ? (document.documentElement.lang.startsWith('de') ? 'Status nicht verfügbar' : 'status unavailable') : primary.latest ? `${String(primary.latest).split('/').pop()}${primary.latest_verified ? ' ✓' : ''}` : (document.documentElement.lang.startsWith('de') ? 'noch keine Sicherung' : 'no backup yet'));
  }

  function relativeTime(value) {
    if (!value) return '--';
    const stamp = new Date(value);
    if (Number.isNaN(stamp.getTime())) return String(value);
    const seconds = Math.max(0, Math.round((Date.now() - stamp.getTime()) / 1000));
    if (seconds < 60) return `${seconds} s ago`;
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 48) return `${hours} h ago`;
    return `${Math.round(hours / 24)} days ago`;
  }

  function renderHealthChart(points) {
    const line = $('healthChartLine');
    const empty = $('healthChartEmpty');
    if (!line) return;
    const usable = (Array.isArray(points) ? points : []).filter(item => Number.isFinite(Number(item?.temperature_c)));
    if (usable.length < 2) {
      line.setAttribute('points', '');
      if (empty) empty.hidden = false;
      return;
    }
    const values = usable.map(item => Number(item.temperature_c));
    const low = Math.min(...values);
    const high = Math.max(...values);
    const range = Math.max(4, high - low);
    const xStep = 700 / Math.max(1, usable.length - 1);
    const coords = usable.map((item, index) => {
      const x = 10 + index * xStep;
      const y = 135 - ((Number(item.temperature_c) - low) / range) * 120;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    line.setAttribute('points', coords.join(' '));
    if (empty) empty.hidden = true;
  }

  function renderExternalDevices(operations) {
    const select = $('externalDeviceSelect');
    if (!select) return;
    const devices = Array.isArray(operations?.external_devices) ? operations.external_devices : [];
    const previous = select.value;
    select.innerHTML = devices.length
      ? devices.map(device => `<option value="${escapeHtml(device.mountpoint)}">${escapeHtml(device.label || device.mountpoint)} · ${escapeHtml(device.free_gb ?? '--')} GB free${device.configured ? ' · current' : ''}</option>`).join('')
      : '<option value="">No independent drive detected</option>';
    if (previous && devices.some(device => device.mountpoint === previous)) select.value = previous;
    const chosen = devices.find(device => device.mountpoint === select.value) || devices[0];
    if (chosen && !select.value) select.value = chosen.mountpoint;
    const detail = chosen
      ? `${chosen.mountpoint} · ${chosen.filesystem || 'filesystem'} · ${chosen.transport || 'device'} · ${chosen.writable ? 'writable' : 'not writable'} · backups will use ${chosen.recommended_path}`
      : 'Connect and mount an independent USB drive, then refresh health.';
    setText('externalDeviceDetail', detail);
    if ($('externalConfigure')) $('externalConfigure').disabled = !chosen || !chosen.writable || !chosen.independent;

    const configured = operations?.configured_external || {};
    const ready = Boolean(configured.configured && configured.exists && configured.writable && configured.independent_device);
    setText('externalBackupState', ready ? 'verified' : configured.configured ? 'attention' : 'not configured');
    $('externalBackupState')?.classList.toggle('ok', ready);
    $('externalBackupState')?.classList.toggle('muted', !configured.configured);
    $('externalBackupState')?.classList.toggle('failed', Boolean(configured.configured && !ready));
    if ($('externalClear')) $('externalClear').disabled = !configured.configured;
    const extOption = $('restoreDestination')?.querySelector('option[value="external"]');
    if (extOption) extOption.disabled = !ready || !configured.latest;
    if ($('restoreDestination')?.value === 'external' && extOption?.disabled) $('restoreDestination').value = 'primary';

    const drills = Array.isArray(operations?.restore_drills) ? operations.restore_drills : [];
    const latestDrill = drills.length ? drills[drills.length - 1] : null;
    setText('restoreDrillState', latestDrill
      ? `${latestDrill.ok ? 'Passed' : 'Failed'} ${relativeTime(latestDrill.time_utc)} · ${latestDrill.destination || '--'} · ${latestDrill.message || ''}`
      : 'A restore drill extracts the latest archive into an isolated temporary directory, verifies it, then removes the drill copy.');
  }

  function formatBytes(value) {
    const bytes = Number(value || 0);
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
    if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
    if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${Math.round(bytes)} B`;
  }

  function renderRecovery(operations) {
    const recovery = operations?.recovery || {};
    const packages = recovery.packages || {};
    const rollback = recovery.rollback || {};
    const manifest = rollback.web_manifest || {};
    const latestByDestination = recovery.latest || {};
    const select = $('recoveryDestination');
    const configured = operations?.configured_external || {};
    const externalReady = Boolean(configured.configured && configured.exists && configured.writable && configured.independent_device);
    const externalOption = select?.querySelector('option[value="external"]');
    if (externalOption) externalOption.disabled = !externalReady;
    if (select?.value === 'external' && !externalReady) select.value = 'primary';
    const destination = select?.value || 'primary';
    const latest = latestByDestination[destination] || {available:false, destination};

    setText('recoveryPackageCount', `${Number(packages.count || 0)} ZIP${Number(packages.count || 0) === 1 ? '' : 's'} · ${formatBytes(packages.total_bytes)}`);
    setText('recoveryWebRelease', manifest.release || 'manifest unknown');
    setText('recoveryRollbackCount', `${Array.isArray(rollback.rollback_helpers) ? rollback.rollback_helpers.length : 0} installed`);
    setText('recoveryKitLatest', latest.available ? `${latest.verified ? 'verified' : 'not verified'} · ${relativeTime(latest.created_utc)}` : 'none');
    setText('recoveryKitPath', latest.available
      ? `${latest.filename || String(latest.archive || '').split('/').pop()} · ${formatBytes(latest.size_bytes)} · ${latest.include_state ? 'core + private state' : 'core only'} · ${latest.archive || ''}`
      : destination === 'external' && !externalReady
        ? 'Configure an independent external backup drive above before creating a kit there.'
        : 'No recovery kit has been created for this destination.');

    const state = latest.available ? latest.verified ? 'verified' : 'attention' : 'none';
    setText('recoveryKitState', state);
    $('recoveryKitState')?.classList.toggle('ok', state === 'verified');
    $('recoveryKitState')?.classList.toggle('pending', state === 'attention');
    $('recoveryKitState')?.classList.toggle('muted', state === 'none');
    if ($('recoveryCreate')) {
      $('recoveryCreate').disabled = destination === 'external' && !externalReady;
      $('recoveryCreate').title = destination === 'external' && !externalReady ? 'Configure an independent external backup destination first.' : '';
    }
    if ($('recoveryVerify')) {
      $('recoveryVerify').disabled = !latest.available;
      $('recoveryVerify').title = latest.available ? '' : 'No recovery kit is available for this destination.';
    }
  }

  // What the Settings service writes down (its action ids), in words.
  const ACTION_NAMES = {
    'wifi-scan': 'Wi-Fi search', 'wifi-connect': 'Wi-Fi connected', 'wifi-connect-saved': 'Wi-Fi connected', 'wifi-disconnect': 'Wi-Fi disconnected',
    'wifi-forget': 'Wi-Fi forgotten', 'wifi-hotspot-start': 'Hotspot started', 'wifi-hotspot-stop': 'Hotspot stopped',
    'bluetooth-scan': 'Bluetooth search', 'bluetooth-pair': 'Bluetooth paired', 'bluetooth-connect': 'Bluetooth connected',
    'bluetooth-disconnect': 'Bluetooth disconnected', 'bluetooth-remove': 'Bluetooth device removed',
    'task-priority': 'Task priority', 'task-weights': 'Task priority', 'storage-analysis': 'Storage check',
    'gaming-emulators-estimate': 'Emulators', 'gaming-emulators-install': 'Emulators', 'gaming-emulators-status': 'Emulators',
    'software-preview': 'Update', 'software-review': 'Update', 'software-rollback': 'Previous version', 'software-update': 'Update',
    adaptive: 'Saving power', volume: 'Volume', profile: 'Power profile', 'previous-profile': 'Power profile', radio: 'Radio switched', app: 'App switched',
    'look-default': 'Look', service: 'Service', brightness: 'Brightness', screen: 'Screen', kiosk: 'Screen', 'kiosk-target': 'Screen', 'kiosk-zoom': 'Screen',
    'refresh-kiwix': 'Library', 'restart-web': 'Pages restarted', 'restart-mesh': 'Mesh restarted', 'audio-output': 'Sound output', 'change-pin': 'PIN changed',
    backup: 'Backup', 'backup-schedule': 'Backup times', 'verify-backup': 'Backup check', 'backup-inspect': 'Backup check', 'backup-drill': 'Restore test',
    'restore-drill': 'Restore test', 'backup-restore': 'Restore', 'set-external-backup': 'USB drive for backups', 'clear-external-backup': 'USB drive for backups',
    'recovery-kit': 'Recovery kit', 'verify-recovery-kit': 'Recovery kit', 'health-snapshot': 'State noted', diagnostics: 'Report for support',
    reboot: 'Restart', shutdown: 'Shut down',
  };
  const actionName = id => say(ACTION_NAMES[id] || String(id || 'Change').replace(/[-_]+/g, ' ').replace(/^./, first => first.toUpperCase()));

  function renderAudit(audit) {
    const valid = Boolean(audit?.valid);
    setText('auditState', valid ? `${audit?.records || 0} verified` : 'chain error');
    $('auditState')?.classList.toggle('ok', valid);
    $('auditState')?.classList.toggle('failed', !valid);
    const list = $('auditList');
    if (!list) return;
    const entries = Array.isArray(audit?.entries) ? audit.entries.slice().reverse().slice(0, 40) : [];
    if (!entries.length) {
      list.innerHTML = `<p class="settings-muted">${escapeHtml(say(valid ? 'Nothing changed yet.' : audit?.error || 'The list is damaged and can’t be shown.'))}</p>`;
      return;
    }
    list.innerHTML = entries.map(entry => {
      const outcome = String(entry.outcome || 'completed');
      const pillClass = ['failed','unsupported'].includes(outcome) ? 'failed' : ['verified','active','completed','accepted','saved'].includes(outcome) ? 'ok' : 'muted';
      return `<div class="settings-audit-item-v7"><span>${escapeHtml(say(relativeTime(entry.time_utc)))}</span><div><strong>${escapeHtml(actionName(entry.action))}</strong><small>${escapeHtml([entry.message && say(entry.message), entry.client && say(entry.client === 'local-kiosk' ? 'on the Bothy' : entry.client)].filter(Boolean).join(' · '))}</small></div>${pillClass === 'ok' ? '' : `<span class="settings-pill ${pillClass}">${escapeHtml(say(outcome))}</span>`}</div>`;
    }).join('');
  }

  function renderOperations(payload) {
    lastOperations = payload;
    const operations = payload?.operations || {};
    const latest = operations.latest || {};
    const summary = operations.summary || {};
    const tempSummary = summary.temperature_24h || {};
    const dataDisk = latest.data_disk || {};
    const smart = latest.smart || {};
    const services = latest.services || {};
    const throttleEvents = Number(summary.throttle_events_24h || 0);
    const attention = operations.ok === false || !latest.time_utc || throttleEvents > 0 || smart.passed === false || Number(services.failed_count || 0) > 0 || (Number.isFinite(Number(dataDisk.free_gb)) && Number(dataDisk.free_gb) < 20);
    setText('opsOverallState', operations.ok === false ? 'unavailable' : attention ? 'attention' : 'ready');
    $('opsOverallState')?.classList.toggle('ok', operations.ok !== false && !attention);
    $('opsOverallState')?.classList.toggle('failed', operations.ok === false);
    $('opsOverallState')?.classList.toggle('pending', operations.ok !== false && attention);
    setText('opsLastSnapshot', latest.time_utc ? relativeTime(latest.time_utc) : '--');
    setText('opsTempNow', Number.isFinite(Number(latest.temperature_c)) ? `${Number(latest.temperature_c).toFixed(1)}°C` : '--');
    setText('opsTemp24', Number.isFinite(Number(tempSummary.min)) && Number.isFinite(Number(tempSummary.max)) ? `${Number(tempSummary.min).toFixed(1)}–${Number(tempSummary.max).toFixed(1)}°C` : '--');
    setText('opsThrottle24', throttleEvents ? `${throttleEvents}× in 24 h` : 'not in 24 h');
    setText('opsStorage', dataDisk.available ? `${dataDisk.free_gb} GB free · ${dataDisk.percent_used}% used` : 'unavailable');
    setText('opsSmart', smart.available ? smart.passed === true ? `passed${smart.temperature_c ? ` · ${smart.temperature_c}°C` : ''}` : smart.passed === false ? 'attention required' : 'available · unknown result' : (smart.reason || 'not available'));
    setText('opsServiceFailures', Number(services.failed_count || 0) || 'none');
    const timer = operations.timer || {};
    const timerLabel = timer.active ? 'active' : timer.installed ? 'inactive' : 'missing';
    setText('opsTimerState', timer.active ? '' : `timer ${timerLabel}`);
    renderHealthChart(operations.recent || []);
    renderExternalDevices(operations);
    renderRecovery(operations);

    const diagnostics = operations.latest_diagnostics || {};
    setText('diagnosticsState', diagnostics.available ? 'ready' : 'none');
    $('diagnosticsState')?.classList.toggle('ok', Boolean(diagnostics.available));
    setText('diagnosticsDetail', diagnostics.available ? `${diagnostics.filename} · ${Math.max(1, Math.round(Number(diagnostics.size_bytes || 0) / 1024))} KB · ${say(relativeTime(diagnostics.created_utc))}` : 'No report yet.');
    if ($('diagnosticsDownload')) $('diagnosticsDownload').disabled = !diagnostics.available;

    const previous = String(payload?.previous_profile || '');
    setText('previousProfileName', profileName(previous) || 'none recorded');
    if ($('previousProfileBtn')) $('previousProfileBtn').disabled = !previous;
    renderAudit(payload?.audit || {});
  }

  async function refreshOperations(showFeedback=false) {
    const button = showFeedback ? $('opsRefresh') : null;
    if (button) setButtonBusy(button, true, 'Refreshing…');
    try {
      const payload = await request('/operations');
      renderOperations(payload);
      if (button) markButtonResult(button, 'active', 'Operations status refreshed.');
      return payload;
    } catch (error) {
      setText('opsOverallState', 'unavailable');
      $('opsOverallState')?.classList.add('failed');
      if (button) markButtonResult(button, error.outcome || 'failed', error.message);
      log(`Operations status: ${error.message}`, error.outcome || 'failed');
      return null;
    }
  }

  function renderStatus(status) {
    lastStatus = status;
    setText('statusHost', status.primary_ip || status.hostname || location.hostname);
    setText('statusTemp', status.temp_display || '--.-°C');
    // "OK", or the firmware's code: its lowest four bits are the present, the others what happened since the start.
    const slowed = /^0x[0-9a-f]+$/i.test(status.throttle_short || '') ? (Number(status.throttle_short) & 15 ? 'yes' : 'earlier') : status.throttle_short === 'OK' ? 'no' : '--';
    setText('statusThrottle', slowed);
    setText('statusCpu', status.cpu ? `${status.cpu.current_mhz || '--'} / ${status.cpu.max_mhz || '--'} MHz` : '--');
    setText('statusDisk', status.data_disk ? `${status.data_disk.percent || '--'} used` : '--');
    const last = status.last_action;
    setText('lastAction', last ? `${actionName(last.action)}${['failed', 'unsupported'].includes(last.outcome) ? ` · ${say(last.outcome)}` : ''}` : 'none');

    const power = status.power || {};
    const inferred = power.inferred_profile || status.power_mode || 'manual';
    const chosen = power.selected_profile && power.selected_profile !== 'manual' ? power.selected_profile : inferred;
    const driftReasons = Array.isArray(power.drift_reasons) ? power.drift_reasons.filter(Boolean) : [];
    // Ask AI has a switch of its own: a profile with it switched on or off is still that profile.
    const drift = Boolean(power.drift) && !(driftReasons.length && driftReasons.every(reason => /^(bothy-ask|ollama)\b/.test(reason)));
    setActiveProfile(chosen);
    setText('powerDrift', drift ? 'changed by hand' : profileName(chosen));
    setText('powerVerification', power.ok === false
      ? (power.error || 'Power status unavailable')
      : drift
        ? `Doesn't match the profile: ${driftReasons.slice(0, 3).join('; ') || 'the selected service/CPU plan no longer matches runtime state.'}`
        : (power.selected_profile || inferred) === 'manual' ? 'No profile chosen, set by hand.' : '');
    $('powerVerification')?.classList.toggle('warn', drift || power.ok === false);
    $('powerVerification')?.classList.toggle('ok', power.ok !== false && !drift);

    const ai = (status.service_catalog || []).filter(service => ['bothy-ask', 'ollama'].includes(service.key));
    const aiButton = document.querySelector('[data-action="ai-toggle"]');
    const aiOn = ai.length > 0 && ai.every(isActive);
    const aiMissing = ai.some(service => service.present === false);
    setText('askAiState', aiMissing ? 'not installed' : 'Answers questions without internet. Uses a lot of power.');
    aiButton?.setAttribute('aria-checked', aiOn ? 'true' : 'false');
    if (aiButton && !aiButton.classList.contains('is-busy')) { aiButton.disabled = aiMissing; aiButton.dataset.enable = aiOn ? '0' : '1'; }

    const radios = status.radios || {};
    setText('wifiState', radios.wifi?.present === false ? 'not detected' : radios.wifi?.blocked ? 'wifi off' : 'wifi on');
    setText('wifiDetail', radios.wifi?.present === false ? 'missing' : radios.wifi?.blocked ? 'off' : 'on');
    setText('btDetail', radios.bluetooth?.present === false ? 'missing' : radios.bluetooth?.blocked ? 'off' : 'on');
    const wifiButton = document.querySelector('[data-action="wifi-toggle"]');
    const bluetoothButton = document.querySelector('[data-action="bluetooth-toggle"]');
    setSwitch(wifiButton, !radios.wifi?.blocked);
    setSwitch(bluetoothButton, !radios.bluetooth?.blocked);
    if (wifiButton) {
      wifiButton.disabled = radios.wifi?.present === false;
      wifiButton.title = radios.wifi?.present === false ? say('No Wi-Fi radio was detected.') : '';
    }
    if (bluetoothButton) {
      bluetoothButton.disabled = radios.bluetooth?.present === false;
      bluetoothButton.title = radios.bluetooth?.present === false ? say('No Bluetooth radio was detected.') : '';
    }

    const display = status.display || {};
    setCapability('brightness', display.brightness || status.brightness || {});
    setCapability('screen', display.screen_power || {});
    const brightness = display.brightness || status.brightness || {};
    if (brightness.available && Number.isFinite(Number(brightness.percent))) {
      $('brightnessRange').value = brightness.percent;
      setText('brightnessValue', `${brightness.percent}%`);
    } else {
      setText('brightnessValue', 'n/a');
    }

    renderKiosk(status.kiosk);
    renderServices(status.service_catalog || Object.values(status.services || {}));
    renderApps(status.apps);
    renderBackups(status.backups || {});
    setText('controlPlaneState', 'protected');
  }

  async function refresh(showFeedback=false, operations=true) {
    if (!authenticated) return;
    const button = showFeedback ? $('refreshAll') : null;
    if (button) setButtonBusy(button, true, 'Refreshing…');
    try {
      const status = await request('/status');
      renderStatus(status);
      if (operations) await refreshOperations(false);
      if (showFeedback) {
        log('Status refreshed.', 'active');
        markButtonResult(button, 'active', 'Status refreshed.');
      }
    } catch (error) {
      if (error.status !== 401) {
        log(`Status error: ${error.message}`, error.outcome || 'failed');
        if (button) markButtonResult(button, error.outcome || 'failed', error.message);
        setText('controlPlaneState', 'error');
      }
    }
  }

  function actionBusyLabel(action, payload) {
    if (action === 'profile') return 'Switching…';
    if (action === 'service') return payload.enable ? 'Starting…' : 'Stopping…';
    if (action === 'app') return payload.enable ? 'Switching on…' : 'Switching off…';
    if (action === 'radio') return 'Switching…';
    if (action === 'kiosk') return 'Saving…';
    if (action === 'backup') return 'Backing up…';
    if (action === 'verify-backup' || action === 'restore-drill') return 'Verifying…';
    if (action === 'health-snapshot') return 'Recording…';
    if (action === 'set-external-backup') return 'Configuring…';
    if (action === 'clear-external-backup') return 'Clearing…';
    if (action === 'diagnostics') return 'Collecting…';
    if (action === 'recovery-kit') return 'Building kit…';
    if (action === 'verify-recovery-kit') return 'Verifying kit…';
    if (action === 'previous-profile') return 'Restoring…';
    if (action.includes('restart')) return 'Restarting…';
    if (action.includes('refresh')) return 'Refreshing…';
    return 'Working…';
  }

  async function act(action, payload={}, button=null) {
    if (button) setButtonBusy(button, true, actionBusyLabel(action, payload));
    try {
      log(`Running ${action}${payload.mode ? ` (${payload.mode})` : ''}…`, 'scheduled');
      const data = await request('/action', {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action, ...payload}),
      });
      const outcome = data.outcome || 'active';
      const message = data.message || `${action} completed.`;
      log(message, outcome);
      if (button) markButtonResult(button, outcome, message);
      if (action !== 'reboot' && action !== 'shutdown') await refresh(false);
      if (['health-snapshot','set-external-backup','clear-external-backup','restore-drill','diagnostics','recovery-kit','verify-recovery-kit','previous-profile'].includes(action)) await refreshOperations(false);
      return data;
    } catch (error) {
      const outcome = error.outcome || (error.status === 409 ? 'unsupported' : 'failed');
      log(`${action}: ${say(error.message)}`, outcome);
      if (button) markButtonResult(button, outcome, error.message);
      if (error.status !== 401) await refresh(false).catch(() => {});
      return null;
    }
  }

  function selectedBackupDestination() {
    return $('backupDestination')?.value || 'primary';
  }

  function wireSoftwareUpdates() {
    const pane = document.querySelector('[data-settings-category="updates"]');
    const checkButton = $('bothyUpdateCheck');
    const installButton = $('bothyUpdateInstall');
    if (!pane || !checkButton || !installButton) return;
    const words = {
      en: {
        idle: 'Check GitHub for a newer stable release.',
        simulation: 'Docker downloads and verifies the package, then tests it in a temporary directory.',
        checking: 'Checking GitHub…', unpublished: 'GitHub currently offers no public Bothy release.',
        current: 'The installed version is up to date.',
        incompatible: 'The latest release has no compatible package with a published checksum.',
        'rate-limited': 'GitHub has limited requests. Try again later.',
        available: 'An update is ready to download.', download: 'Downloading the verified release package…',
        validate: 'Checking the package and testing the installer…', install: 'Installing. Bothy may briefly disconnect.',
        tested: 'The package passed the test installation in Docker.',
        installed: 'Update complete. Reload this page to use the new version.',
        start: 'Install update', test: 'Download and test',
        confirmInstall: 'Install Bothy {version}? Bothy services will restart during the update.',
        confirmTest: 'Download Bothy {version} and test the installer in Docker?',
        error: 'The update check or installation failed.', reconnect: 'Waiting for Bothy to respond…',
        downloaded: '{done} of {total} MB', step: 'step {step} of {steps}',
      },
      de: {
        idle: 'Auf GitHub nach einer neueren stabilen Version suchen.',
        simulation: 'Docker lädt das Paket herunter, prüft es und testet die Installation in einem temporären Ordner.',
        checking: 'GitHub wird geprüft …', unpublished: 'GitHub bietet derzeit keinen öffentlichen Bothy-Release an.',
        current: 'Die installierte Version ist auf dem neuesten Stand.',
        incompatible: 'Der neueste Release enthält kein passendes Paket mit veröffentlichter Prüfsumme.',
        'rate-limited': 'GitHub hat die Anfragen begrenzt. Versuche es später erneut.',
        available: 'Ein Update steht zum Download bereit.', download: 'Release-Paket wird heruntergeladen …',
        validate: 'Paket und Installer werden geprüft …', install: 'Update läuft. Bothy kann kurz nicht erreichbar sein.',
        tested: 'Die Testinstallation in Docker war erfolgreich.',
        installed: 'Update abgeschlossen. Lade die Seite neu, um die neue Version zu verwenden.',
        start: 'Update installieren', test: 'Herunterladen und testen',
        confirmInstall: 'Bothy {version} installieren? Die Bothy-Dienste werden dabei neu gestartet.',
        confirmTest: 'Bothy {version} herunterladen und die Installation in Docker testen?',
        error: 'Die Update-Prüfung oder Installation ist fehlgeschlagen.', reconnect: 'Warte auf die Verbindung zu Bothy …',
        downloaded: '{done} von {total} MB', step: 'Schritt {step} von {steps}',
      },
    };
    const tr = key => (words[document.documentElement.lang.startsWith('de') ? 'de' : 'en'][key] || '');
    const message = (key, detail = '') => setText('bothyUpdateMessage', [tr(key), say(detail)].filter(Boolean).join(' '));
    const activePhases = new Set(['download', 'validate', 'install']);
    let release = null;
    let working = false;
    let observing = false;
    const recovery = document.createElement('section');
    recovery.className = 'deck-diagnostics';
    recovery.innerHTML = '<h3></h3><p></p><button class="cf-btn" type="button" id="deckVerify"></button><button class="cf-btn" type="button" id="deckRollback" hidden></button><pre hidden></pre>';
    $('bothyUpdateCard').after(recovery);
    const copy = (en,de) => document.documentElement.lang.startsWith('de') ? de : en;
    const verify = recovery.querySelector('#deckVerify'), rollback = recovery.querySelector('#deckRollback');
    const report = recovery.querySelector('pre');
    const explain = () => {
      recovery.querySelector('h3').textContent=copy('This installation','Diese Installation');
      recovery.querySelector('p').textContent=copy('See whether any installed files were changed, or go back to the version before. An update needs a checked backup first.','Prüfen, ob installierte Dateien verändert wurden, oder zur Version davor zurückgehen. Vor einem Update braucht es eine geprüfte Sicherung.');
      verify.textContent=copy('Check files','Dateien prüfen');
    };
    explain(); window.addEventListener('bothyLanguageChanged',explain);
    function summary(title, files) {
      report.hidden=false;
      report.textContent=[title,...files].join('\n');
    }
    function command(action, data={}) {
      return request('/action',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action,...data}),signal:AbortSignal.timeout(35000)});
    }
    let previous='', reviewed=false;
    verify.onclick=async()=>{
      if(working || !await ensureAuth())return;
      verify.disabled=true;rollback.hidden=true;
      try{
        const {details}=await command('software-review');
        previous=details.previous;
        summary(details.count ? copy('Local changes · ','Lokale Änderungen · ')+details.count :
          copy('Installed files verified.','Installierte Dateien geprüft.'),details.edits);
        if(previous && !details.count){
          rollback.textContent=copy('Roll back to ','Zurück zu ')+previous;
          rollback.hidden=false;
        }
      }catch(e){summary(e.message,[])}finally{verify.disabled=false}
    };
    rollback.onclick=async()=>{
      if(working || !previous || !confirm(copy('Restore software version ','Softwareversion wiederherstellen · ')+previous+
        copy('? Services will restart. User files stay in place.','? Dienste werden neu gestartet. Eigene Dateien bleiben erhalten.')))return;
      working=true;rollback.hidden=true;
      try{if(!await ensureAuth())return;
        const result=await command('software-rollback');release=null;await watchJob(result.details.id);
      }catch(e){message('error',e.message)}finally{working=false}
    };

    // The bar follows the job's progress (0-100) from bothy_update.py: the download by bytes, then the
    // test install and the real install by the installer's steps. It stays full after an install.
    function showProgress(job) {
      const bar = $('bothyUpdateBar');
      const fill = $('bothyUpdateBarFill');
      const note = $('bothyUpdateProgress');
      if (!bar || !fill || !note) return;
      const phase = job?.phase;
      const done = phase === 'installed' || phase === 'tested';
      if (!activePhases.has(phase) && !done) {
        bar.hidden = true;
        note.hidden = true;
        return;
      }
      const percent = done ? 100 : Math.max(0, Math.min(99, Math.round(Number(job.progress) || 0)));
      fill.style.width = `${percent}%`;
      bar.setAttribute('aria-valuenow', String(percent));
      bar.hidden = false;
      const lang = document.documentElement.lang.startsWith('de') ? 'de-DE' : 'en-GB';
      const mb = bytes => (Number(bytes) / 1024 ** 2).toLocaleString(lang, {minimumFractionDigits: 1, maximumFractionDigits: 1});
      let detail = '';
      if (phase === 'download' && Number(job.total) > 0) {
        detail = tr('downloaded').replace('{done}', mb(job.bytes || 0)).replace('{total}', mb(job.total));
      } else if (Number(job.steps) > 0 && !done) {
        detail = tr('step').replace('{step}', job.step).replace('{steps}', job.steps);
      }
      note.textContent = [lang === 'de-DE' ? `${percent} %` : `${percent}%`, detail].filter(Boolean).join(' · ');
      note.hidden = false;
    }

    function renderVersion(data) {
      setText('bothyUpdateCurrent', data.current || '—');
      installButton.querySelector('span').textContent = tr(data.simulation ? 'test' : 'start');
    }

    async function watchJob(id) {
      working = true;
      checkButton.disabled = true;
      installButton.hidden = true;
      const deadline = Date.now() + 31 * 60 * 1000;
      try {
        while (Date.now() < deadline) {
          try {
            const data = await request('/update', {signal: AbortSignal.timeout(6000)});
            renderVersion(data);
            const job = data.job;
            if (job?.id === id) {
              setText('bothyUpdateLatest', job.tag);
              message(job.phase === 'failed' ? 'error' : job.phase, job.message);
              showProgress(job);
              if(job.phase==='previewed' && release?.digest===job.digest && release.tag===job.tag){
                summary(copy('Changed files · ','Geänderte Dateien · ')+job.count,job.files);
                reviewed=true;
                message('available');
                installButton.querySelector('span').textContent=tr(release.simulation?'test':'start');
                installButton.hidden=false;
              }
              if (!activePhases.has(job.phase)) return;
            }
          } catch (error) {
            if (error.status === 401) return;
            message('reconnect');
          }
          await new Promise(resolve => setTimeout(resolve, 1500));
        }
        message('error');
        showProgress(null);
      } finally {
        working = false;
        checkButton.disabled = false;
      }
    }

    async function showStatus() {
      if (working || observing || !pane.classList.contains('active')) return;
      observing = true;
      try {
        if (!await ensureAuth()) return;
        const data = await request('/update', {signal: AbortSignal.timeout(6000)});
        renderVersion(data);
        if (data.job?.tag) setText('bothyUpdateLatest', data.job.tag);
        if (activePhases.has(data.job?.phase)) {
          void watchJob(data.job.id);
        } else if (!release) {
          const phase = data.job?.phase;
          message(phase === 'failed' ? 'error' : phase || (data.simulation ? 'simulation' : 'idle'), data.job?.message);
        }
      } catch (error) {
        message('error', error.message);
      } finally {
        observing = false;
      }
    }

    checkButton.addEventListener('click', async () => {
      if (working) return;
      working = true;
      checkButton.disabled = true;
      installButton.hidden = true;
      release = null;
      showProgress(null);
      message('checking');
      try {
        if (!await ensureAuth()) return;
        const data = await request('/update/check', {signal: AbortSignal.timeout(22000)});
        renderVersion(data);
        setText('bothyUpdateLatest', data.tag || '—');
        message(data.status);
        if (data.status === 'available') {
          release = data; reviewed=false;
          installButton.querySelector('span').textContent=data.simulation?tr('test'):copy('Preview changes','Änderungen ansehen');
          installButton.hidden = false;
        }
      } catch (error) {
        message('error', error.message);
      } finally {
        working = false;
        checkButton.disabled = false;
      }
    });

    installButton.addEventListener('click', async () => {
      if (working || !release) return;
      if(!reviewed && !release.simulation){
        working=true;installButton.disabled=true;
        try{
          if(!await ensureAuth()) return;
          const result=await command('software-preview',{tag:release.tag,digest:release.digest});
          message('download');
          await watchJob(result.details.id);
        }catch(e){message('error',e.message)}finally{working=false;installButton.disabled=false}
        return;
      }
      const prompt = tr(release.simulation ? 'confirmTest' : 'confirmInstall').replace('{version}', release.tag);
      if (!window.confirm(prompt)) return;
      working = true;
      checkButton.disabled = true;
      installButton.disabled = true;
      try {
        if (!await ensureAuth()) return;
        const response = await request('/action', {
          method: 'POST', headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({action: 'software-update', tag: release.tag, digest: release.digest}),
          signal: AbortSignal.timeout(16000),
        });
        release = null;
        message('download');
        showProgress({phase: 'download', progress: 0});
        await watchJob(response.details.id);
      } catch (error) {
        message('error', error.message);
      } finally {
        working = false;
        checkButton.disabled = false;
        installButton.disabled = false;
      }
    });

    new MutationObserver(showStatus).observe(pane, {attributes: true, attributeFilter: ['class']});
    void showStatus();
  }


  function wireEvents() {
    wireSoftwareUpdates();
    $('settingsAuthForm')?.addEventListener('submit', login);
    $('settingsPinChangeForm')?.addEventListener('submit', changeLanPin);
    $('lockSettings')?.addEventListener('click', logout);
    $('refreshAll')?.addEventListener('click', () => refresh(true));
    $('openHome')?.addEventListener('click', () => { location.href = '/'; });
    $('brightnessRange')?.addEventListener('input', () => setText('brightnessValue', `${$('brightnessRange').value}%`));
    $('brightnessApply')?.addEventListener('click', event => act('brightness', {percent:Number($('brightnessRange').value)}, event.currentTarget));
    $('kioskApply')?.addEventListener('click', event => act('kiosk', {target:$('kioskTarget').value, zoom:$('kioskZoom').value}, event.currentTarget));
    $('backupDestination')?.addEventListener('change', () => renderBackups(lastStatus?.backups || {}));
    $('rebootBtn')?.addEventListener('click', event => {
      if (confirm(say('Restart the Bothy in about three seconds?'))) act('reboot', {}, event.currentTarget);
    });
    $('shutdownBtn')?.addEventListener('click', event => {
      if (confirm(say('Shut down the Bothy? Someone will have to switch it on again by hand.'))) act('shutdown', {}, event.currentTarget);
    });
    $('opsRefresh')?.addEventListener('click', () => refreshOperations(true));
    $('externalDeviceSelect')?.addEventListener('change', () => renderExternalDevices(lastOperations?.operations || {}));
    $('externalConfigure')?.addEventListener('click', async event => {
      const mountpoint = $('externalDeviceSelect')?.value || '';
      if (!mountpoint) return toast('No independent external drive is selected.', 'failed');
      if (confirm(`Use ${mountpoint}/bothy-backups as the external backup destination? Existing files on the drive will not be removed.`)) {
        await act('set-external-backup', {mountpoint}, event.currentTarget);
      }
    });
    $('externalClear')?.addEventListener('click', async event => {
      if (confirm('Clear the configured external backup destination? Existing backup files will remain on the drive.')) {
        await act('clear-external-backup', {}, event.currentTarget);
      }
    });
    $('restoreDrill')?.addEventListener('click', async event => {
      const destination = $('restoreDestination')?.value || 'primary';
      if (confirm(`Run a non-destructive restore drill using the latest ${destination} backup? This can take several minutes and use temporary disk space.`)) {
        await act('restore-drill', {destination}, event.currentTarget);
      }
    });
    $('diagnosticsCreate')?.addEventListener('click', async event => {
      const data = await act('diagnostics', {}, event.currentTarget);
      if (data?.details?.download_url && $('diagnosticsDownload')) $('diagnosticsDownload').disabled = false;
    });
    $('diagnosticsDownload')?.addEventListener('click', () => { location.href = `${API}/diagnostics/latest`; });
    $('recoveryDestination')?.addEventListener('change', () => renderRecovery(lastOperations?.operations || {}));
    $('recoveryCreate')?.addEventListener('click', async event => {
      const destination = $('recoveryDestination')?.value || 'primary';
      const includeState = Boolean($('recoveryIncludeState')?.checked);
      const privacy = includeState
        ? ' This will include a private state backup containing browser-local notes and application state.'
        : '';
      const locationNote = destination === 'external'
        ? 'The kit will be written to the configured independent drive.'
        : 'The kit will be written to the primary Bothy backup disk, so copy it off the Bothy afterwards.';
      if (confirm(`Create a verified ${includeState ? 'core + state' : 'core-only'} recovery kit? ${locationNote}${privacy} The kit is not independently encrypted.`)) {
        await act('recovery-kit', {destination, include_state:includeState}, event.currentTarget);
      }
    });
    $('recoveryVerify')?.addEventListener('click', async event => {
      const destination = $('recoveryDestination')?.value || 'primary';
      await act('verify-recovery-kit', {destination}, event.currentTarget);
    });
    $('previousProfileBtn')?.addEventListener('click', async event => {
      const mode = lastOperations?.previous_profile || '';
      if (mode && confirm(say(`Go back to the power profile ${mode}?`))) await act('previous-profile', {mode}, event.currentTarget);
    });
    $('clearLog')?.addEventListener('click', () => { if (logEl) logEl.textContent = say('Ready.'); toast('Log cleared.', 'active'); });

    document.addEventListener('click', event => {
      const appButton = event.target.closest('[data-app-toggle]');
      if (appButton) {
        act('app', {app:appButton.dataset.appToggle, enable:appButton.dataset.enable === '1'}, appButton);
        return;
      }
      const serviceButton = event.target.closest('[data-service]');
      if (serviceButton) {
        act('service', {service:serviceButton.dataset.service, enable:serviceButton.dataset.enable === '1'}, serviceButton);
        return;
      }
      const button = event.target.closest('[data-action]');
      if (!button) return;
      const action = button.dataset.action;
      if (action === 'profile') act('profile', {mode:button.dataset.mode}, button);
      else if (action === 'ai-toggle') act('profile', {mode:button.dataset.enable === '1' ? 'ai-on' : 'ai-off'}, button);
      else if (action === 'wifi-toggle') act('radio', {radio:'wifi', blocked:!Boolean(lastStatus?.radios?.wifi?.blocked)}, button);
      else if (action === 'bluetooth-toggle') act('radio', {radio:'bluetooth', blocked:!Boolean(lastStatus?.radios?.bluetooth?.blocked)}, button);
      else if (action === 'screen-off') act('screen', {state:'off'}, button);
      else if (action === 'screen-on') act('screen', {state:'on'}, button);
      else if (action === 'refresh-kiwix') act('refresh-kiwix', {}, button);
      else if (action === 'restart-web') act('restart-web', {}, button);
      else if (action === 'restart-mesh') act('restart-mesh', {}, button);
      else if (action === 'backup-core') act('backup', {mode:'core', destination:selectedBackupDestination()}, button);
      else if (action === 'backup-state') {
        if (confirm('State backup may contain private local notes and application state. Continue?')) act('backup', {mode:'state', destination:selectedBackupDestination()}, button);
      }
      else if (action === 'verify-backup') act('verify-backup', {destination:selectedBackupDestination()}, button);
      else if (action === 'health-snapshot') act('health-snapshot', {}, button);
    });
  }

  async function boot() {
    normalizeProfileButtons();
    wireEvents();
    const ok = await ensureAuth();
    if (ok) await refresh(false);
    // The operations part (backups, recovery, health) changes rarely and takes two helper programs: once a minute.
    let ticks = 0;
    refreshTimer = setInterval(() => { if (!document.hidden && authenticated) refresh(false, ++ticks % 3 === 0); }, 20000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && authenticated) refresh(false); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, {once:true});
  else boot();
})();
