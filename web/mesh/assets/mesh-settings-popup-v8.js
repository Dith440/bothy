// BOTHY_RELEASE2A_PROTECTED_MESH_SETTINGS_V1
// BOTHY_MESH_SETTINGS_POPUP_V8
(() => {
  const $ = (s, r=document) => r.querySelector(s);
  const $$ = (s, r=document) => Array.from(r.querySelectorAll(s));
  const esc = s => String(s ?? '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  let returnFocus = null;

  function toast(msg, type='ok') {
    const t = document.createElement('div');
    t.className = `mesh-settings-toast-v8 ${type}`;
    t.setAttribute('role', type === 'err' ? 'alert' : 'status');
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 3600);
  }

  function log(msg) {
    const box = $('#meshSettingsLogV8');
    if (!box) return;
    const stamp = new Date().toLocaleTimeString(document.documentElement.lang.startsWith('de')?'de-DE':'en-GB', {hour:'2-digit', minute:'2-digit', second:'2-digit'});
    box.textContent += `[${stamp}] ${msg}\n`;
    box.scrollTop = box.scrollHeight;
  }

  const L = (en, de) => document.documentElement.lang.toLowerCase().startsWith('de') ? de : en;

  async function api(path, opts={}) {
    if (!window.BothyProtectedAPI) throw new Error('Protected controls are unavailable. Reload the page.');
    const normalized = String(path || '').replace(/^\/api/, '');
    const method = String(opts.method || (['/status', '/ports', '/firmware'].includes(normalized) ? 'GET' : 'POST')).toUpperCase();
    return window.BothyProtectedAPI.request(`/mesh-settings${normalized}`, {...opts, method});
  }

  function setBusy(btn, busy=true) {
    if (!btn) return;
    btn.disabled = busy;
    btn.setAttribute('aria-busy', String(busy));
  }

  function statusCell(label, value, cls='') {
    return `<div><span>${esc(label)}</span><strong class="${cls}">${esc(value ?? '--')}</strong></div>`;
  }

  async function refreshSettingsStatus() {
    const grid = $('#meshSettingsStatusGridV8');
    grid.setAttribute('aria-busy', 'true');
    try {
      const data = await api('/api/status');
      const mesh = data.mesh || {};
      grid.innerHTML = [
        statusCell(L('Service','Dienst'), data.bridge_state || '--', data.bridge_state === 'active' ? 'mesh-settings-ok-v8' : 'mesh-settings-warn-v8'),
        statusCell(L('Plugged in at','Angesteckt an'), data.serial || '--'),
        statusCell(L('Mode','Modus'), mesh.mode || '--'),
        statusCell('Mesh', mesh.api || '--', mesh.api === 'online' ? 'mesh-settings-ok-v8' : 'mesh-settings-warn-v8'),
        statusCell(L('Nodes','Knoten'), mesh.node_count ?? '--'),
      ].join('');
      const regions = data.regions || [];
      const presets = data.presets || [];
      const regionSel = $('#meshRegionV8');
      const presetSel = $('#meshPresetV8');
      if (regionSel && regionSel.options.length < 2) regionSel.innerHTML = `<option value="" data-polish-ui-en="Leave as it is" data-polish-ui-de="So lassen" data-polish-ui-source="Leave as it is">Leave as it is</option>` + regions.map(r => `<option value="${esc(r)}">${esc(r)}</option>`).join('');
      if (presetSel && presetSel.options.length < 2) presetSel.innerHTML = presets.map(p => `<option value="${esc(p)}">${esc(p || L('Leave as it is', 'So lassen'))}</option>`).join('');
      log(`${L('Service', 'Dienst')}: ${data.bridge_state || '--'} · ${data.serial || '--'}`);
    } catch (e) {
      const message = e.authenticationRequired ? L('Unlock Settings to see and change the radio’s settings.', 'Entsperre die Einstellungen, um das Funkgerät einzustellen.') : e.message;
      const link = e.authenticationRequired ? '<a href="/settings/" class="cf-btn">' + L('Open Settings', 'Einstellungen öffnen') + '</a>' : '';
      grid.innerHTML = `<div class="mesh-settings-status-message-v8"><p>${esc(message)}</p>${link}</div>`;
      log(`Status: ${message}`);
    } finally {
      grid.setAttribute('aria-busy', 'false');
    }
  }

  async function doAction(btn, label, path, payload={}) {
    setBusy(btn, true);
    $('#meshSettingsActivityV8').open = true;
    log(`Running: ${label}`);
    try {
      const data = await api(path, {method:'POST', body: JSON.stringify(payload)});
      const out = [data.stdout, data.stderr].filter(Boolean).join('\n').trim();
      if (out) log(out.slice(0, 6000));
      if (data.backup_path) log(`Backup saved: ${data.backup_path}`);
      toast(`${label}: ${L('done', 'fertig')}`, 'ok');
      await refreshSettingsStatus();
      return data;
    } catch (e) {
      const message = e.authenticationRequired ? window.BothyProtectedAPI.authMessage() : e.message;
      log(`${label} ERROR: ${message}`);
      toast(`${label}: ${message}`, 'err');
    } finally {
      setBusy(btn, false);
    }
  }

  // BOTHY_RADIO_FIRMWARE_V1: the radio's Meshtastic version, and updating it. The service does the work
  // (services/mesh/bothy_radio_firmware.py) and goes on when this window is closed; the page only asks how far it is.
  const FW_TEXT = {
    en: {
      title: 'Meshtastic firmware', loading: 'Reading the firmware version…', installed: 'Installed', latest: 'Newest stable version',
      board: 'Radio', unknown: 'Unknown', notChecked: 'Not checked yet', checked: when => `Last checked ${when}`,
      intro: 'Checking for a new version needs internet. Nothing is installed until you say so.',
      check: 'Check for updates', checking: 'Checking…', upToDate: 'The radio has the newest stable version.',
      newer: 'The radio runs a newer version than the newest stable one.', available: v => `Version ${v} is available.`,
      notes: 'What\'s new', update: v => `Update to ${v}`, ask: v => `Update the radio to ${v}?`,
      warning: 'It takes a few minutes, and Mesh can\'t send or receive until it is done. Keep the radio plugged in and the Bothy switched on. The radio\'s settings are backed up first; its name, channels and keys stay.',
      start: 'Start update', cancel: 'Cancel', retry: 'Try again', flasher: 'Open Meshtastic\'s web flasher', unlock: 'Unlock Settings to see and update the firmware.', open: 'Unlock',
      updating: v => `Updating the radio to ${v}`, keep: 'Keep the radio plugged in and the Bothy switched on. You can close this window.',
      steps: {download: 'Downloading the firmware', backup: 'Backing up the radio\'s settings', prepare: 'Preparing the radio', write: 'Writing the firmware', restart: 'Waiting for the radio to start'},
      done: v => `The radio now runs ${v}.`, details: 'Details', backupAt: 'Settings backup',
      lost: 'No answer from the Bothy. Trying again…',
      problems: {
        connection: 'Firmware can only be updated over USB. This radio is connected by network or Bluetooth.',
        no_radio: 'No radio is set up.', not_connected: 'No radio is connected. Plug it in by USB and wait until Mesh shows it.',
        unknown_version: 'The radio didn\'t report its firmware version.',
        board: 'Bothy can only update radios with an ESP32 chip. Use Meshtastic\'s web flasher on a computer for this one.',
        unknown_board: 'Bothy can\'t tell exactly which firmware this radio needs. Use Meshtastic\'s web flasher on a computer.',
        no_build: 'Meshtastic has no firmware of this version for this radio.',
        manifest: 'Meshtastic\'s description of this firmware doesn\'t fit this radio. Nothing was changed.',
        missing: 'The firmware file is no longer on Meshtastic\'s server. Check for updates again.',
        offline: 'Meshtastic\'s server can\'t be reached. Check the Bothy\'s internet connection.',
        download: 'The download failed. Try again later.', damaged: 'The downloaded file is damaged. Nothing was changed on the radio.',
        backup: 'The radio\'s settings couldn\'t be backed up, so the update wasn\'t started.',
        busy: 'The radio is busy. Try again in a moment.', no_update: 'There is nothing to update. Check for updates again.',
        not_usb: 'The radio\'s USB port wasn\'t found. Unplug it, plug it in again and wait until Mesh shows it.',
        tool: 'The program that writes firmware is missing. Run the Bothy installer again.',
        wrong_chip: 'The radio has a different chip than this firmware is for. Nothing was changed. Unplug it and plug it in again.',
        connect: 'The radio didn\'t switch to update mode. Nothing was changed. Unplug it, plug it in again and try once more.',
        partitions: 'The radio\'s memory is laid out differently than this firmware expects. Nothing was changed. Use Meshtastic\'s web flasher on a computer.',
        write: 'The firmware wasn\'t written completely, so the radio doesn\'t work at the moment. Unplug it, plug it into the same USB port and try again. This works without internet.',
        unplugged: 'The radio wasn\'t found. Plug it into the same USB port as before.',
        interrupted: 'The update was interrupted.',
        interruptedRetry: 'The update was interrupted while the firmware was being written. Leave the radio in the same USB port and try again.',
        same_version: 'The firmware was written, but the radio still reports its old version. Unplug it, plug it in again and check the version here.',
        no_answer: 'The firmware was written and verified, but the radio hasn\'t answered yet. Unplug it, plug it in again and wait a minute.',
        error: 'Something went wrong during the update.',
      },
    },
    de: {
      title: 'Meshtastic-Firmware', loading: 'Firmware-Version wird gelesen …', installed: 'Installiert', latest: 'Neueste stabile Version',
      board: 'Funkgerät', unknown: 'Unbekannt', notChecked: 'Noch nicht geprüft', checked: when => `Zuletzt geprüft: ${when}`,
      intro: 'Die Suche nach einer neuen Version braucht Internet. Installiert wird erst, wenn du es sagst.',
      check: 'Nach Updates suchen', checking: 'Suche läuft …', upToDate: 'Das Funkgerät hat die neueste stabile Version.',
      newer: 'Das Funkgerät hat eine neuere Version als die neueste stabile.', available: v => `Version ${v} ist verfügbar.`,
      notes: 'Was ist neu', update: v => `Auf ${v} aktualisieren`, ask: v => `Funkgerät auf ${v} aktualisieren?`,
      warning: 'Das dauert einige Minuten. Bis es fertig ist, kann Mesh nichts senden oder empfangen. Lass das Funkgerät eingesteckt und den Bothy eingeschaltet. Vorher werden die Einstellungen des Funkgeräts gesichert; Name, Kanäle und Schlüssel bleiben erhalten.',
      start: 'Update starten', cancel: 'Abbrechen', retry: 'Erneut versuchen', flasher: 'Web-Flasher von Meshtastic öffnen', unlock: 'Entsperre die Einstellungen, um die Firmware zu sehen und zu aktualisieren.', open: 'Entsperren',
      updating: v => `Funkgerät wird auf ${v} aktualisiert`, keep: 'Lass das Funkgerät eingesteckt und den Bothy eingeschaltet. Dieses Fenster kannst du schließen.',
      steps: {download: 'Firmware wird heruntergeladen', backup: 'Einstellungen des Funkgeräts werden gesichert', prepare: 'Funkgerät wird vorbereitet', write: 'Firmware wird geschrieben', restart: 'Warten, bis das Funkgerät startet'},
      done: v => `Das Funkgerät hat jetzt Version ${v}.`, details: 'Details', backupAt: 'Sicherung der Einstellungen',
      lost: 'Keine Antwort vom Bothy. Neuer Versuch …',
      problems: {
        connection: 'Die Firmware lässt sich nur über USB aktualisieren. Dieses Funkgerät ist über Netzwerk oder Bluetooth verbunden.',
        no_radio: 'Es ist kein Funkgerät eingerichtet.', not_connected: 'Kein Funkgerät verbunden. Stecke es per USB an und warte, bis Mesh es anzeigt.',
        unknown_version: 'Das Funkgerät hat seine Firmware-Version nicht gemeldet.',
        board: 'Bothy kann nur Funkgeräte mit ESP32-Chip aktualisieren. Nutze für dieses den Web-Flasher von Meshtastic an einem Computer.',
        unknown_board: 'Bothy kann nicht genau erkennen, welche Firmware dieses Funkgerät braucht. Nutze den Web-Flasher von Meshtastic an einem Computer.',
        no_build: 'Meshtastic hat von dieser Version keine Firmware für dieses Funkgerät.',
        manifest: 'Die Beschreibung dieser Firmware passt nicht zu diesem Funkgerät. Es wurde nichts geändert.',
        missing: 'Die Firmware-Datei liegt nicht mehr auf dem Server von Meshtastic. Suche erneut nach Updates.',
        offline: 'Der Server von Meshtastic ist nicht erreichbar. Prüfe die Internetverbindung des Bothy.',
        download: 'Der Download ist fehlgeschlagen. Versuche es später erneut.', damaged: 'Die heruntergeladene Datei ist beschädigt. Am Funkgerät wurde nichts geändert.',
        backup: 'Die Einstellungen des Funkgeräts ließen sich nicht sichern, deshalb wurde das Update nicht gestartet.',
        busy: 'Das Funkgerät ist beschäftigt. Versuche es gleich noch einmal.', no_update: 'Es gibt nichts zu aktualisieren. Suche erneut nach Updates.',
        not_usb: 'Der USB-Anschluss des Funkgeräts wurde nicht gefunden. Zieh es ab, steck es wieder an und warte, bis Mesh es anzeigt.',
        tool: 'Das Programm zum Schreiben der Firmware fehlt. Führe das Bothy-Installationsprogramm erneut aus.',
        wrong_chip: 'Das Funkgerät hat einen anderen Chip, als diese Firmware braucht. Es wurde nichts geändert. Zieh es ab und steck es wieder an.',
        connect: 'Das Funkgerät ist nicht in den Update-Modus gewechselt. Es wurde nichts geändert. Zieh es ab, steck es wieder an und versuche es noch einmal.',
        partitions: 'Der Speicher des Funkgeräts ist anders aufgeteilt, als diese Firmware erwartet. Es wurde nichts geändert. Nutze den Web-Flasher von Meshtastic an einem Computer.',
        write: 'Die Firmware wurde nicht vollständig geschrieben, deshalb funktioniert das Funkgerät gerade nicht. Zieh es ab, steck es am selben USB-Anschluss wieder an und versuche es erneut. Das geht auch ohne Internet.',
        unplugged: 'Das Funkgerät wurde nicht gefunden. Steck es am selben USB-Anschluss wie vorher an.',
        interrupted: 'Das Update wurde unterbrochen.',
        interruptedRetry: 'Das Update wurde unterbrochen, während die Firmware geschrieben wurde. Lass das Funkgerät am selben USB-Anschluss und versuche es erneut.',
        same_version: 'Die Firmware wurde geschrieben, aber das Funkgerät meldet noch die alte Version. Zieh es ab, steck es wieder an und prüfe die Version hier.',
        no_answer: 'Die Firmware wurde geschrieben und geprüft, aber das Funkgerät hat sich noch nicht gemeldet. Zieh es ab, steck es wieder an und warte eine Minute.',
        error: 'Beim Update ist etwas schiefgegangen.',
      },
    },
  };
  const FW_ICON = {check: 'search', ask: 'download', start: 'download', cancel: 'close', retry: 'refresh', reload: 'refresh', unlock: 'unlock'};
  const firmware = {data: null, error: '', asking: false, busy: false, focus: '', locked: false, lost: false, timer: 0};
  const fwText = () => FW_TEXT[document.documentElement.lang === 'de' ? 'de' : 'en'];
  const shortVersion = v => String(v || '').split('.').slice(0, 3).join('.');
  const firmwareVisible = () => !$('#meshSettingsModalV8')?.hidden && !$('[data-pane="firmware"]')?.hidden;

  function renderFirmware() {
    const card = $('#meshFirmwareV1');
    if (!card) return;
    const t = fwText(), d = firmware.data, job = d?.job || {};
    const tab = $('[data-tab="firmware"]');
    if (card.contains(document.activeElement)) firmware.focus = document.activeElement.dataset.fw || '';
    else if (document.activeElement !== tab) firmware.focus = '';
    const link = (href, label) => `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;
    const button = (act, label, primary) => `<button type="button" class="cf-btn${primary ? ' primary' : ''}" data-fw="${act}" data-cd-icon="${FW_ICON[act]}"${firmware.busy ? ' disabled' : ''}>${esc(label)}</button>`;
    const line = (text, cls = '') => `<p class="mesh-firmware-line-v1 ${cls}">${esc(text)}</p>`;
    let html = `<h3>${esc(t.title)}</h3>`;
    if (firmware.locked) html += `<p>${esc(t.unlock)}</p><div class="mesh-settings-actions-v8">${button('unlock', t.open, true)}</div>`;
    else if (!d) html += firmware.error ? line(firmware.error, 'is-bad') + `<div class="mesh-settings-actions-v8">${button('reload', t.retry)}</div>` : `<p>${esc(t.loading)}</p>`;
    else if (job.state === 'running') {
      const known = Number.isFinite(job.percent);
      const step = t.steps[job.step] || '';
      html += `<p class="mesh-firmware-now-v1">${esc(t.updating(shortVersion(job.version)))}</p>
        <div class="mesh-firmware-step-v1"><span>${esc(step)}</span><span>${known ? `${job.percent}%` : ''}</span></div>
        <progress max="100"${known ? ` value="${job.percent}"` : ''} aria-label="${esc(step)}"></progress>
        <p>${esc(firmware.lost ? t.lost : t.keep)}</p>`;
    } else {
      const problems = t.problems, say = code => problems[code] || problems.error;
      const when = d.checked ? new Date(d.checked).toLocaleString(document.documentElement.lang === 'de' ? 'de-DE' : 'en-GB', {dateStyle: 'medium', timeStyle: 'short'}) : '';
      html += `<div class="mesh-settings-status-v8">${[
        d.board || d.radio.model_name ? statusCell(t.board, d.board || d.radio.model_name.replaceAll('_', ' ')) : '',
        statusCell(t.installed, shortVersion(d.radio.installed) || t.unknown),
        statusCell(t.latest, shortVersion(d.latest) || t.notChecked),
      ].join('')}</div>`;
      if (job.state === 'done') html += line(t.done(shortVersion(job.version)), 'is-good');
      if (job.state === 'failed') html += line(d.retry && job.code === 'interrupted' ? problems.interruptedRetry : say(job.code), 'is-bad');
      if (firmware.error) html += line(firmware.error, 'is-bad');
      if (d.retry) html += `<div class="mesh-settings-actions-v8">${button('retry', t.retry, true)}</div>`;
      else if (d.reason) {
        const elsewhere = ['connection', 'board', 'unknown_board', 'no_build', 'manifest'].includes(d.reason);
        html += (job.state === 'failed' ? '' : line(say(d.reason))) + `<div class="mesh-settings-actions-v8">${['connection', 'no_radio'].includes(d.reason) ? '' : button(d.radio.connected ? 'check' : 'reload', d.radio.connected ? (firmware.busy ? t.checking : t.check) : t.retry)}</div>`
          + (elsewhere ? `<p>${link(d.flasher, t.flasher)}</p>` : '');
      } else if (d.update && firmware.asking) {
        html += `<div class="mesh-firmware-ask-v1" role="group" aria-labelledby="meshFirmwareAskV1"><p class="mesh-firmware-now-v1" id="meshFirmwareAskV1">${esc(t.ask(shortVersion(d.latest)))}</p><p>${esc(t.warning)}</p>
          <div class="mesh-settings-actions-v8">${button('start', t.start, true)}${button('cancel', t.cancel)}</div></div>`;
      } else {
        const unfit = job.state === 'failed' && ['partitions', 'wrong_chip'].includes(job.code);  // it would only fail again
        if (d.update && !unfit) html += `<p class="mesh-firmware-line-v1">${esc(t.available(shortVersion(d.latest)))} ${link(d.notes, t.notes)}</p>`;
        else if (d.latest && !unfit && job.state !== 'done') html += line(shortVersion(d.latest) === shortVersion(d.radio.installed) ? t.upToDate : t.newer);
        html += `<div class="mesh-settings-actions-v8">${d.update && !unfit ? button('ask', t.update(shortVersion(d.latest)), true) : ''}${button('check', firmware.busy ? t.checking : t.check)}</div>`;
        html += `<p>${esc(when ? t.checked(when) : t.intro)}</p>`;
        if (unfit) html += `<p>${link(d.flasher, t.flasher)}</p>`;
      }
      if (job.state !== 'idle' && (job.detail || job.backup)) html += `<details class="mesh-firmware-details-v1"><summary>${esc(t.details)}</summary>${job.backup ? `<p>${esc(t.backupAt)}: <code>${esc(job.backup)}</code></p>` : ''}${job.detail ? `<pre class="mesh-settings-log-v8">${esc(job.detail)}</pre>` : ''}</details>`;
    }
    if (card.dataset.html === html) return;
    const open = card.querySelector('details')?.open;
    card.dataset.html = html;
    card.innerHTML = html;
    if (open && card.querySelector('details')) card.querySelector('details').open = true;
    // Keep the keyboard in the window: on the tab while the buttons are off, then on the button that comes next.
    if (firmware.focus) {
      const next = ['ask', 'cancel'].includes(firmware.focus) ? '[data-fw="start"], [data-fw="ask"]' : `[data-fw="${firmware.focus}"]`;
      const target = firmware.busy ? null : card.querySelector(next) || card.querySelector('[data-fw]');
      (target || tab).focus({preventScroll: true});
      if (target) firmware.focus = '';
    }
  }

  async function firmwareCall(path, body, prompt = true) {
    const wasRunning = firmware.data?.job?.state === 'running';
    clearTimeout(firmware.timer);
    try {
      firmware.data = await api(`/api/firmware${path}`, body ? {body: JSON.stringify(body), prompt} : {prompt});
      Object.assign(firmware, {error: '', locked: false, lost: false});
      if (wasRunning && firmware.data.job.state !== 'running') refreshSettingsStatus();
    } catch (e) {
      const t = fwText();
      if (e.authenticationRequired) firmware.locked = true;
      else if (wasRunning && !path) firmware.lost = true;  // the update goes on without this page
      else firmware.error = t.problems[e.data?.code] || e.message;
    }
    firmware.busy = false;
    renderFirmware();
    if (firmware.data?.job?.state === 'running' && !firmware.locked && firmwareVisible()) firmware.timer = setTimeout(loadFirmware, 2000);
  }

  function loadFirmware() { renderFirmware(); return firmwareCall('', null, false); }

  function firmwareClick(event) {
    const act = event.target.closest('[data-fw]')?.dataset.fw;
    if (!act || firmware.busy) return;
    if (act === 'ask' || act === 'cancel') { firmware.asking = act === 'ask'; renderFirmware(); return; }
    const version = firmware.data?.latest;
    Object.assign(firmware, {busy: true, asking: false, error: ''});
    renderFirmware();
    if (act === 'check') firmwareCall('/check', {});
    else if (act === 'start') firmwareCall('/update', {confirmed: true, version});
    else if (act === 'retry') firmwareCall('/update', {confirmed: true, retry: true});
    else firmwareCall('', null, act === 'unlock');
  }

  function makeModal() {
    if ($('#meshSettingsModalV8')) return;
    const wrap = document.createElement('div');
    wrap.id = 'meshSettingsModalV8';
    wrap.className = 'mesh-settings-modal-v8';
    wrap.hidden = true;
    wrap.innerHTML = `
      <div class="mesh-settings-box-v8" role="dialog" aria-modal="true" aria-labelledby="meshSettingsTitleV8">
        <div class="mesh-settings-head-v8">
          <h2 id="meshSettingsTitleV8" data-polish-ui-en="Radio settings" data-polish-ui-de="Funkeinstellungen" data-polish-ui-source="Radio settings">Radio settings</h2>
          <button type="button" class="cf-btn mesh-settings-close-v8" id="meshSettingsCloseV8" aria-label="Close">Close</button>
        </div>
        <nav class="mesh-settings-tabs-v8" aria-label="Radio settings sections">
          <button class="cf-btn active" type="button" data-tab="overview" aria-pressed="true" data-polish-ui-en="Overview" data-polish-ui-de="Übersicht" data-polish-ui-source="Overview">Overview</button>
          <button class="cf-btn" type="button" data-tab="identity" aria-pressed="false" data-polish-ui-en="Name" data-polish-ui-de="Name" data-polish-ui-source="Name">Name</button>
          <button class="cf-btn" type="button" data-tab="lora" aria-pressed="false">LoRa</button>
          <button class="cf-btn" type="button" data-tab="bluetooth" aria-pressed="false">Bluetooth</button>
          <button class="cf-btn" type="button" data-tab="maint" aria-pressed="false" data-polish-ui-en="Backup" data-polish-ui-de="Sicherung" data-polish-ui-source="Backup">Backup</button>
          <button class="cf-btn" type="button" data-tab="firmware" aria-pressed="false">Firmware</button>
        </nav>
        <div class="mesh-settings-body-v8">
          <section class="mesh-settings-tab-v7" data-pane="overview">
            <div class="mesh-settings-grid-v8">
              <div class="mesh-settings-card-v8"><h3 data-polish-ui-en="Connection" data-polish-ui-de="Verbindung" data-polish-ui-source="Connection">Connection</h3><div id="meshSettingsStatusGridV8" class="mesh-settings-status-v8" aria-live="polite"></div><div class="mesh-settings-actions-v8"><button class="cf-btn" id="meshSettingsRefreshV8" type="button" data-polish-ui-en="Refresh" data-polish-ui-de="Aktualisieren" data-polish-ui-source="Refresh">Refresh</button></div></div>
              <div class="mesh-settings-card-v8"><h3 data-polish-ui-en="Before you change something" data-polish-ui-de="Bevor du etwas änderst" data-polish-ui-source="Before you change something">Before you change something</h3><p data-polish-ui-en="Mesh pauses for a moment while the radio takes on new settings. Make a backup first." data-polish-ui-de="Mesh macht kurz Pause, während das Funkgerät neue Einstellungen übernimmt. Mach vorher eine Sicherung." data-polish-ui-source="Mesh pauses for a moment while the radio takes on new settings. Make a backup first.">Mesh pauses for a moment while the radio takes on new settings. Make a backup first.</p><p class="mesh-settings-note-v8" data-polish-ui-en="You only reach radios with the same LoRa settings." data-polish-ui-de="Du erreichst nur Funkgeräte mit denselben LoRa-Einstellungen." data-polish-ui-source="You only reach radios with the same LoRa settings.">You only reach radios with the same LoRa settings.</p></div>
            </div>
          </section>
          <section class="mesh-settings-tab-v7" data-pane="identity" hidden>
            <div class="mesh-settings-card-v8"><h3 data-polish-ui-en="Name of this radio" data-polish-ui-de="Name dieses Funkgeräts" data-polish-ui-source="Name of this radio">Name of this radio</h3><div class="mesh-settings-form-v8">
              <label><span data-polish-ui-en="Long name" data-polish-ui-de="Langer Name" data-polish-ui-source="Long name">Long name</span> <input id="meshLongNameV8" maxlength="40" placeholder="Bothy"></label>
              <label><span data-polish-ui-en="Short name, up to 4 letters" data-polish-ui-de="Kurzer Name, bis 4 Zeichen" data-polish-ui-source="Short name, up to 4 letters">Short name, up to 4 letters</span> <input id="meshShortNameV8" maxlength="4" placeholder="BTHY"></label>
              <div class="mesh-settings-actions-v8"><button id="meshApplyNameV8" class="cf-btn primary" type="button" data-polish-ui-en="Save name" data-polish-ui-de="Name speichern" data-polish-ui-source="Save name">Save name</button><button id="meshReadInfoV8" class="cf-btn" type="button" data-polish-ui-en="Read radio info" data-polish-ui-de="Funkgerät auslesen" data-polish-ui-source="Read radio info">Read radio info</button></div>
            </div></div>
          </section>
          <section class="mesh-settings-tab-v7" data-pane="lora" hidden>
            <div class="mesh-settings-card-v8"><h3 data-polish-ui-en="LoRa" data-polish-ui-de="LoRa" data-polish-ui-source="LoRa">LoRa</h3><div class="mesh-settings-form-v8">
              <label><span data-polish-ui-en="Region" data-polish-ui-de="Region" data-polish-ui-source="Region">Region</span> <select id="meshRegionV8"><option value="" data-polish-ui-en="Leave as it is" data-polish-ui-de="So lassen" data-polish-ui-source="Leave as it is">Leave as it is</option></select></label>
              <label><span data-polish-ui-en="Speed and range" data-polish-ui-de="Tempo und Reichweite" data-polish-ui-source="Speed and range">Speed and range</span> <select id="meshPresetV8"><option value="" data-polish-ui-en="Leave as it is" data-polish-ui-de="So lassen" data-polish-ui-source="Leave as it is">Leave as it is</option></select></label>
              <label><span data-polish-ui-en="How often others pass a message on" data-polish-ui-de="Wie oft andere eine Nachricht weitergeben" data-polish-ui-source="How often others pass a message on">How often others pass a message on</span> <input id="meshHopV8" type="number" min="0" max="7" placeholder="–"></label>
              <p class="mesh-settings-note-v8" data-polish-ui-en="Choose the region you are in. Other bands may not be allowed there." data-polish-ui-de="Wähle die Region, in der du bist. Andere Bänder sind dort vielleicht nicht erlaubt." data-polish-ui-source="Choose the region you are in. Other bands may not be allowed there.">Choose the region you are in. Other bands may not be allowed there.</p>
              <div class="mesh-settings-actions-v8"><button id="meshApplyLoraV8" class="cf-btn primary" type="button" data-polish-ui-en="Save LoRa settings" data-polish-ui-de="LoRa-Einstellungen speichern" data-polish-ui-source="Save LoRa settings">Save LoRa settings</button></div>
            </div></div>
          </section>
          <section class="mesh-settings-tab-v7" data-pane="bluetooth" hidden>
            <div class="mesh-settings-card-v8"><h3>Bluetooth</h3><div class="mesh-settings-form-v8">
              <label><span data-polish-ui-en="Bluetooth on the radio" data-polish-ui-de="Bluetooth am Funkgerät" data-polish-ui-source="Bluetooth on the radio">Bluetooth on the radio</span> <select id="meshBluetoothV8"><option value="true" data-polish-ui-en="On" data-polish-ui-de="Ein" data-polish-ui-source="On">On</option><option value="false" data-polish-ui-en="Off" data-polish-ui-de="Aus" data-polish-ui-source="Off">Off</option></select></label>
              <p data-polish-ui-en="The Meshtastic app on your phone needs it." data-polish-ui-de="Die Meshtastic-App auf dem Telefon braucht es." data-polish-ui-source="The Meshtastic app on your phone needs it.">The Meshtastic app on your phone needs it.</p>
              <div class="mesh-settings-actions-v8"><button id="meshApplyBluetoothV8" class="cf-btn primary" type="button" data-polish-ui-en="Save" data-polish-ui-de="Speichern" data-polish-ui-source="Save">Save</button></div>
            </div></div>
          </section>
          <section class="mesh-settings-tab-v7" data-pane="maint" hidden>
            <div class="mesh-settings-grid-v8">
              <div class="mesh-settings-card-v8"><h3 data-polish-ui-en="Back up the settings" data-polish-ui-de="Einstellungen sichern" data-polish-ui-source="Back up the settings">Back up the settings</h3><p><span data-polish-ui-en="A copy of the radio’s settings, saved in" data-polish-ui-de="Eine Kopie der Funkeinstellungen, gespeichert in" data-polish-ui-source="A copy of the radio’s settings, saved in">A copy of the radio’s settings, saved in</span> <code>/data/backups/meshtastic-config</code></p><div class="mesh-settings-actions-v8"><button id="meshBackupConfigV8" class="cf-btn primary" type="button" data-polish-ui-en="Back up now" data-polish-ui-de="Jetzt sichern" data-polish-ui-source="Back up now">Back up now</button></div></div>
              <div class="mesh-settings-card-v8"><h3 data-polish-ui-en="If the radio stops answering" data-polish-ui-de="Wenn das Funkgerät nicht antwortet" data-polish-ui-source="If the radio stops answering">If the radio stops answering</h3><p data-polish-ui-en="Start the connection between the Bothy and the radio again." data-polish-ui-de="Starte die Verbindung zwischen Bothy und Funkgerät neu." data-polish-ui-source="Start the connection between the Bothy and the radio again.">Start the connection between the Bothy and the radio again.</p><div class="mesh-settings-actions-v8"><button id="meshRestartBridgeV8" class="cf-btn" type="button" data-polish-ui-en="Reconnect" data-polish-ui-de="Neu verbinden" data-polish-ui-source="Reconnect">Reconnect</button><button id="meshReadInfoV8b" class="cf-btn" type="button" data-polish-ui-en="Read radio info" data-polish-ui-de="Funkgerät auslesen" data-polish-ui-source="Read radio info">Read radio info</button></div></div>
            </div>
          </section>
          <section class="mesh-settings-tab-v7" data-pane="firmware" hidden>
            <div class="mesh-settings-card-v8" id="meshFirmwareV1" data-no-i18n></div>
          </section>
          <details class="mesh-settings-activity-v8" id="meshSettingsActivityV8">
            <summary data-polish-ui-en="Log" data-polish-ui-de="Protokoll" data-polish-ui-source="Log">Log</summary>
            <pre class="mesh-settings-log-v8" id="meshSettingsLogV8" role="log" tabindex="0"></pre>
          </details>
        </div>
      </div>`;
    document.body.appendChild(wrap);

    const close = () => {
      wrap.hidden = true;
      returnFocus?.focus({preventScroll: true});
    };
    $('#meshSettingsCloseV8').addEventListener('click', close);
    wrap.addEventListener('click', e => { if (e.target === wrap) close(); });
    wrap.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
      if (e.key !== 'Tab') return;
      const items = $$('button, input, select, a[href], summary, [tabindex="0"]', wrap)
        .filter(el => !el.disabled && el.getClientRects().length);
      const first = items[0];
      const last = items.at(-1);
      if (e.shiftKey ? document.activeElement === first : document.activeElement === last) {
        e.preventDefault();
        (e.shiftKey ? last : first)?.focus();
      }
    });
    $$('.mesh-settings-tabs-v8 button', wrap).forEach(btn => btn.addEventListener('click', () => {
      $$('.mesh-settings-tabs-v8 button', wrap).forEach(b => {
        b.classList.toggle('active', b === btn);
        b.setAttribute('aria-pressed', String(b === btn));
      });
      const tab = btn.dataset.tab;
      $$('.mesh-settings-tab-v7', wrap).forEach(p => p.hidden = p.dataset.pane !== tab);
      $('.mesh-settings-body-v8', wrap).scrollTop = 0;
      const row = btn.parentElement, side = btn.offsetLeft - row.offsetLeft;  // a phone shows only some of the tabs
      row.scrollLeft = side - (row.clientWidth - btn.offsetWidth) / 2;
      if (tab === 'firmware') loadFirmware();
    }));
    $('#meshFirmwareV1').addEventListener('click', firmwareClick);
    new MutationObserver(renderFirmware).observe(document.documentElement, {attributes: true, attributeFilter: ['lang']});
    $('#meshSettingsRefreshV8').addEventListener('click', e => refreshSettingsStatus());
    $('#meshApplyNameV8').addEventListener('click', e => doAction(e.currentTarget, L('Name', 'Name'), '/api/apply-owner', {longName: $('#meshLongNameV8').value, shortName: $('#meshShortNameV8').value}));
    $('#meshApplyBluetoothV8').addEventListener('click', e => doAction(e.currentTarget, 'Bluetooth', '/api/apply-bluetooth', {enabled: $('#meshBluetoothV8').value === 'true'}));
    $('#meshApplyLoraV8').addEventListener('click', e => {
      const msg = L('Save the LoRa settings? Mesh is offline for a moment. Only use bands that are allowed where you are.', 'LoRa-Einstellungen speichern? Mesh ist kurz offline. Nutze nur Bänder, die bei dir erlaubt sind.');
      if (!confirm(msg)) return;
      doAction(e.currentTarget, 'LoRa', '/api/apply-lora', {region: $('#meshRegionV8').value, preset: $('#meshPresetV8').value, hopLimit: $('#meshHopV8').value, confirmed: true});
    });
    $('#meshBackupConfigV8').addEventListener('click', e => doAction(e.currentTarget, L('Backup', 'Sicherung'), '/api/backup-config'));
    $('#meshRestartBridgeV8').addEventListener('click', e => doAction(e.currentTarget, L('Reconnect', 'Neu verbinden'), '/api/restart-bridge'));
    $('#meshReadInfoV8').addEventListener('click', e => doAction(e.currentTarget, L('Radio info', 'Funkgerät'), '/api/read-info'));
    $('#meshReadInfoV8b').addEventListener('click', e => doAction(e.currentTarget, L('Radio info', 'Funkgerät'), '/api/read-info'));
  }

  function addOpenButton() {
    const actions = document.querySelector('.mesh-hero .mesh-actions') || document.querySelector('.mesh-actions') || document.querySelector('main');
    if (!actions || $('#meshSettingsOpenV8')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'meshSettingsOpenV8';
    btn.className = 'cf-btn mesh-settings-open-v8';
    btn.textContent = 'Radio settings';
    btn.addEventListener('click', async () => {
      makeModal();
      returnFocus = document.activeElement;
      $('#meshSettingsModalV8').hidden = false;
      $('#meshSettingsCloseV8').focus({preventScroll: true});
      await refreshSettingsStatus();
      if (firmwareVisible()) loadFirmware();
    });
    actions.appendChild(btn);
  }

  document.addEventListener('DOMContentLoaded', () => {
    makeModal();
    addOpenButton();
  });
})();
