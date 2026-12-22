/* BOTHY_BACKUP_CENTER_V1 + BOTHY_BACKUP_CLEAR_V2
   The Backup pane in plain words: where to save, what to save, the list of backups, and the
   recovery kit. Same Settings API actions as before; English and German follow the top-bar language. */
(() => {
  'use strict';
  const API = '/api/settings';
  const $ = id => document.getElementById(id);
  const LIST_SHORT = 5;
  let csrf = '';
  let center = null;
  let operations = null;
  let loadError = '';
  let poll = 0;
  let refreshPromise = null;
  let working = '';          // the action that is running; one at a time
  let place = '';            // chosen save place: 'primary', 'external' or 'usb:<mountpoint>'
  let placePicked = false;   // true once the user picked a place; until then the best one is chosen
  let openKey = '';          // the backup whose actions are shown
  let showAll = false;
  const results = new Map(); // backup key -> {state, text} after Check / Test restore
  let painted = {};          // signatures of what is on screen, so polling doesn't redraw for nothing
  let mounts = null;         // mounted USB sticks last seen; a change means "look again"
  let usbPoll = 0;
  let plan = null;           // the automatic backups being set up (every, weekday, time, place); null = as saved

  const T = {
    title: ['Backup', 'Sicherung'],
    lead: ['Keep a copy of your settings, notes and data, so you can get them back if something goes wrong.',
      'Bewahre eine Kopie deiner Einstellungen, Notizen und Daten auf, damit du sie zurückholen kannst, wenn etwas schiefgeht.'],
    checking: ['Checking your backups…', 'Sicherungen werden geprüft …'],
    checkLatest: ['Check this backup', 'Diese Sicherung prüfen'],
    makeTitle: ['Make a backup', 'Sicherung erstellen'],
    whereLabel: ['Save it on', 'Speichern auf'],
    findDrives: ['Look for USB drives again', 'Erneut nach USB-Laufwerken suchen'],
    forgetDrive: ['Forget this USB drive', 'Dieses USB-Laufwerk vergessen'],
    whatLabel: ['What to save', 'Was gesichert wird'],
    kindAllTitle: ['Everything', 'Alles'],
    kindAllText: ['Settings, notes, Knowledge, Files, app data and the Vault. Recommended.', 'Einstellungen, Notizen, Wissen, Dateien, App-Daten und der Tresor. Empfohlen.'],
    kindCoreTitle: ['Settings and system only', 'Nur Einstellungen und System'],
    kindCoreText: ['Smaller. Leaves out notes, Knowledge, files and app data.', 'Kleiner. Ohne Notizen, Wissen, Dateien und App-Daten.'],
    notIncluded: ['Not included: maps, Library files, media, games, videos in Knowledge, and anything over 100 MB in Files. They are too big; copy them separately if you need them.',
      'Nicht enthalten: Karten, Bibliotheksdateien, Medien, Spiele, Videos im Wissen und alles über 100 MB unter Dateien. Sie sind zu groß; kopiere sie bei Bedarf separat.'],
    backUpNow: ['Back up now', 'Jetzt sichern'],
    backUpUsb: ['Back up to the USB drive', 'Auf das USB-Laufwerk sichern'],
    backUpHere: ['Back up to this Bothy', 'Auf diesem Bothy sichern'],
    private: ['Backups are not encrypted. Keep the drive somewhere safe.', 'Sicherungen sind nicht verschlüsselt. Bewahre das Laufwerk sicher auf.'],
    autoTitle: ['Automatic backups', 'Automatische Sicherungen'],
    autoEvery: ['How often', 'Wie oft'],
    autoOff: ['Off', 'Aus'],
    autoDaily: ['Every day', 'Jeden Tag'],
    autoWeekly: ['Every week', 'Jede Woche'],
    autoDay: ['Day', 'Tag'],
    autoTime: ['Time', 'Uhrzeit'],
    autoSave: ['Save', 'Speichern'],
    listTitle: ['Your backups', 'Deine Sicherungen'],
    kitTitle: ['Emergency recovery kit', 'Notfall-Wiederherstellungspaket'],
    kitText: ['One file that can rebuild Bothy on a new SD card or SSD: a system backup, the installed Bothy version and step-by-step instructions.',
      'Eine Datei, mit der sich Bothy auf einer neuen SD-Karte oder SSD wieder aufbauen lässt: eine Systemsicherung, die installierte Bothy-Version und eine Schritt-für-Schritt-Anleitung.'],
    kitWhere: ['Save the kit on', 'Paket speichern auf'],
    kitPrivate: ['Also include notes and app data', 'Notizen und App-Daten mit einpacken'],
    kitLatest: ['Latest kit', 'Letztes Paket'],
    kitVersion: ['Bothy version', 'Bothy-Version'],
    kitPackages: ['Install packages', 'Installationspakete'],
    kitHelpers: ['Undo helpers', 'Rückgängig-Helfer'],
    kitCreate: ['Make a recovery kit', 'Paket erstellen'],
    kitVerify: ['Check the kit', 'Paket prüfen'],
    dlgTitle: ['Restore this backup?', 'Diese Sicherung wiederherstellen?'],
    dlgStep1: ['Bothy first saves a backup of how it is now, so you can go back.', 'Bothy sichert zuerst den jetzigen Stand, damit du zurück kannst.'],
    dlgStep2: ['The screen disconnects for a few minutes while the backup is put back.', 'Der Bildschirm ist ein paar Minuten getrennt, während die Sicherung zurückgespielt wird.'],
    dlgStep3: ['Bothy checks the result and restarts. If anything fails, it undoes the restore by itself.', 'Bothy prüft das Ergebnis und startet neu. Wenn etwas fehlschlägt, macht es die Wiederherstellung selbst rückgängig.'],
    dlgKeeps: ['Stays as it is now: maps, Library files, media, games, the boot and drive setup, and this backup drive.',
      'Bleibt wie jetzt: Karten, Bibliotheksdateien, Medien, Spiele, Start- und Laufwerkseinstellungen und dieses Sicherungslaufwerk.'],
    cancel: ['Cancel', 'Abbrechen'],
    dlgGo: ['Restore and restart', 'Wiederherstellen und neu starten'],
  };
  const de = () => (document.documentElement.lang || '').toLowerCase().startsWith('de');
  const t = key => (T[key] || [key, key])[de() ? 1 : 0];
  const say = (en, deText) => de() ? deText : en;

  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const locale = () => de() ? 'de-DE' : 'en-GB';
  const formatBytes = value => {
    const bytes = Number(value || 0);
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    const units = ['B','KB','MB','GB','TB'];
    const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
    const number = bytes / Math.pow(1024, index);
    return `${number.toLocaleString(locale(), {maximumFractionDigits: number >= 100 || index === 0 ? 0 : 1})} ${units[index]}`;
  };
  const gb = value => value == null ? '?' : Number(value).toLocaleString(locale(), {maximumFractionDigits: 1});
  const when = value => {
    const date = new Date(value || 0);
    if (!Number.isFinite(date.getTime()) || !date.getTime()) return say('unknown date', 'unbekanntes Datum');
    const options = {weekday:'short', day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'};
    if (date.getFullYear() !== new Date().getFullYear()) options.year = 'numeric';
    return date.toLocaleString(locale(), options);
  };
  const ago = value => {
    const date = new Date(value || 0);
    if (!Number.isFinite(date.getTime()) || !date.getTime()) return '';
    const seconds = (date.getTime() - Date.now()) / 1000;
    const rtf = new Intl.RelativeTimeFormat(de() ? 'de' : 'en', {numeric:'auto'});
    if (Math.abs(seconds) < 60) return say('just now', 'gerade eben');
    if (Math.abs(seconds) < 3600) return rtf.format(Math.round(seconds / 60), 'minute');
    if (Math.abs(seconds) < 86400) return rtf.format(Math.round(seconds / 3600), 'hour');
    return rtf.format(Math.round(seconds / 86400), 'day');
  };
  const ageDays = value => (Date.now() - new Date(value || 0).getTime()) / 86400000;
  const kindName = mode => mode === 'state' ? t('kindAllTitle') : mode === 'core' ? say('Settings and system', 'Einstellungen und System') : say('Full archive', 'Vollarchiv');
  const placeName = destination => destination === 'external' ? say('USB drive', 'USB-Laufwerk') : say('this Bothy', 'diesem Bothy');
  const keyOf = record => `${record.destination}/${record.name}`;

  function log(message, outcome='') {
    const node = $('settingsLog');
    if (!node) return;
    const time = new Date().toLocaleTimeString(document.documentElement.lang.startsWith('de')?'de-DE':'en-GB', {hour:'2-digit',minute:'2-digit',second:'2-digit'});
    node.textContent = `${time}  ${outcome ? `[${outcome.toUpperCase()}] ` : ''}${message}\n` + (node.textContent || '');
  }

  function toast(message, outcome='active') {
    let box = $('settingsToast');
    if (!box) {
      box = document.createElement('div');
      box.id = 'settingsToast';
      document.body.appendChild(box);
    }
    box.className = `settings-toast outcome-${outcome}`;
    box.textContent = message;
    requestAnimationFrame(() => box.classList.add('show'));
    clearTimeout(box._backupTimer);
    box._backupTimer = setTimeout(() => box.classList.remove('show'), outcome === 'failed' ? 5200 : 3400);
  }

  // Helper errors arrive wrapped once per layer ('bothy-backup-center failed: {"ok":false,"error":"{\"error\":…}"}');
  // show only the innermost reason.
  function plainError(message) {
    let text = String(message || '');
    for (let depth = 0; depth < 6; depth += 1) {
      const start = text.indexOf('{');
      if (start < 0) break;
      try {
        const inner = JSON.parse(text.slice(start));
        if (!inner || typeof inner.error !== 'string' || !inner.error) break;
        text = inner.error;
      } catch (_) { break; }
    }
    if (text.startsWith('Another backup is being made')) return say('Another backup is being made right now. Try again when it is finished.', 'Gerade läuft schon eine Sicherung. Versuche es noch einmal, wenn sie fertig ist.');
    return text.replace(/^[\w-]+ failed:\s*/, '').trim() || String(message || '');
  }

  async function auth() {
    const response = await fetch(`${API}/auth/status`, {credentials:'same-origin',cache:'no-store'});
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.authenticated) throw new Error(data.error || data.message || 'Settings must be unlocked first.');
    csrf = String(data.csrf_token || '');
    return data;
  }

  async function getJson(path) {
    const response = await fetch(`${API}${path}`, {credentials:'same-origin',cache:'no-store'});
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok === false) throw new Error(data.error || data.message || `HTTP ${response.status}`);
    return data;
  }

  async function action(name, payload={}) {
    await auth();
    const response = await fetch(`${API}/action`, {
      method:'POST',credentials:'same-origin',cache:'no-store',
      headers:{'Content-Type':'application/json','X-Bothy-CSRF':csrf},
      body:JSON.stringify({action:name,...payload}),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok === false) {
      const error = new Error(plainError(data.error || data.message || `HTTP ${response.status}`));
      error.outcome = data.outcome || 'failed';
      throw error;
    }
    return data;
  }

  // Data ---------------------------------------------------------------------------------------------

  const destinations = () => center?.backups?.destinations || {};
  const devices = () => Array.isArray(center?.external_devices) ? center.external_devices : [];
  function externalReady() {
    const external = destinations().external || {};
    return Boolean(external.configured && external.exists && external.writable && external.independent_device);
  }
  function allBackups() {
    const archives = center?.archives || {};
    return ['external', 'primary']
      .flatMap(destination => (Array.isArray(archives[destination]) ? archives[destination] : []).map(item => ({...item, destination})))
      .sort((a, b) => String(b.created_utc || '').localeCompare(String(a.created_utc || '')));
  }
  const findBackup = key => allBackups().find(item => keyOf(item) === key) || null;

  // Where a new backup can go: every USB drive the deck sees, the configured drive if it's unplugged, and the SSD.
  function places() {
    const list = [];
    const external = destinations().external || {};
    const primary = destinations().primary || {};
    devices().forEach(device => {
      const usable = Boolean(device.writable && device.independent);
      const ntfs = /ntfs/i.test(String(device.filesystem || ''));
      const why = !device.writable && ntfs
        ? say('Read-only: Windows marked this drive as needing a check. Repair it on a Windows PC (Check, then Repair), or format it as exFAT.', 'Schreibgeschützt: Windows hat dieses Laufwerk als prüfungsbedürftig markiert. Repariere es an einem Windows-PC (Prüfen, dann Reparieren) oder formatiere es als exFAT.')
        : !device.writable ? say('Read-only: Bothy can\'t write to it.', 'Schreibgeschützt: Bothy kann nicht darauf schreiben.')
        : !device.independent ? say('Same disk as Bothy itself, so it wouldn\'t protect anything.', 'Dieselbe Platte wie Bothy selbst, schützt also nicht.') : '';
      list.push({
        id: `usb:${device.mountpoint || ''}`, kind: 'usb', mountpoint: device.mountpoint || '', usable, configured: Boolean(device.configured),
        // A stick without a name gets the automount folder's name (BOTHY-USB-sdb1-…): say "USB drive" and its size.
        title: device.label && !/^BOTHY-USB-/.test(device.label) ? device.label
          : `${device.model || say('USB drive', 'USB-Laufwerk')}${device.size_gb ? ` · ${gb(device.size_gb)} GB` : ''}`,
        tag: !usable ? '' : device.configured ? say('Backup drive', 'Sicherungslaufwerk') : say('Recommended', 'Empfohlen'),
        detail: why || say(`${gb(device.free_gb)} GB free · keeps your backups safe if the SSD breaks`, `${gb(device.free_gb)} GB frei · schützt deine Sicherungen, wenn die SSD kaputtgeht`),
      });
    });
    if (external.configured && !devices().some(device => device.configured)) {
      list.push({
        id: 'external', kind: 'external', usable: externalReady(), configured: true,
        title: say('Your backup USB drive', 'Dein Sicherungs-USB-Laufwerk'),
        tag: say('Backup drive', 'Sicherungslaufwerk'),
        detail: externalReady() ? say(`${gb(external.free_gb)} GB free`, `${gb(external.free_gb)} GB frei`) : say('Not plugged in. Plug it in to save backups on it.', 'Nicht eingesteckt. Steck es ein, um darauf zu sichern.'),
      });
    }
    list.push({
      id: 'primary', kind: 'primary', usable: Boolean(primary.writable), configured: false,
      title: say('This Bothy (internal SSD)', 'Dieser Bothy (interne SSD)'),
      tag: '',
      detail: primary.writable
        ? say(`${primary.free_gb == null ? '' : `${gb(primary.free_gb)} GB free · `}A quick copy only: lost if the SSD breaks.`, `${primary.free_gb == null ? '' : `${gb(primary.free_gb)} GB frei · `}Nur eine schnelle Kopie: weg, wenn die SSD kaputtgeht.`)
        : say('Not available right now.', 'Gerade nicht verfügbar.'),
    });
    return list;
  }
  function chosenPlace(list=places()) {
    const keep = placePicked && list.find(item => item.id === place && item.usable);
    if (keep) return keep;
    return list.find(item => item.kind !== 'primary' && item.configured && item.usable)
      || list.find(item => item.kind !== 'primary' && item.usable)
      || list.find(item => item.usable) || null;
  }

  // Automatic backups: what is saved, and what is on screen while it's being changed.
  const schedule = () => center?.backups?.schedule || null;
  function planPlace(list=places()) {  // the place's id in places() for a saved plan, or the best one for a new one
    const saved = schedule() || {};
    if (saved.every !== 'off' && saved.destination === 'primary') return 'primary';
    const drive = list.find(item => item.kind !== 'primary' && item.configured);
    if (drive) return drive.id;
    return (list.find(item => item.kind !== 'primary' && item.usable) || {id: 'primary'}).id;
  }
  function planNow() {
    const saved = schedule() || {every: 'off', weekday: 6, time: '03:00'};
    return plan || {every: saved.every, weekday: saved.weekday, time: saved.time, place: planPlace()};
  }
  function planChanged() {
    const saved = schedule();
    if (!saved || !plan) return false;
    if (plan.every === 'off' || saved.every === 'off') return plan.every !== saved.every;
    return plan.every !== saved.every || plan.time !== saved.time || plan.place !== planPlace()
      || (plan.every === 'weekly' && plan.weekday !== saved.weekday);
  }

  // Painting -----------------------------------------------------------------------------------------

  function paintWords() {
    document.querySelectorAll('[data-bk-t]').forEach(node => {
      if (!node.closest('.settings-backup-pane-v2, #backupRestoreDialog')) return;
      if (node.dataset.bkBusy) return;
      node.textContent = t(node.dataset.bkT);
    });
    const label = $('backupRestoreConfirmLabel');
    if (label) label.innerHTML = say('Type <code>RESTORE</code> to continue', 'Tippe <code>RESTORE</code> ein, um fortzufahren');
    const kitPlace = $('bkKitPlace');
    if (kitPlace) {
      kitPlace.options[0].textContent = say('USB drive', 'USB-Laufwerk');
      kitPlace.options[1].textContent = say('This Bothy (internal SSD)', 'Dieser Bothy (interne SSD)');
    }
  }

  function paintStatus() {
    const box = $('bkStatus');
    if (!box) return;
    const title = $('bkStatusTitle');
    const detail = $('bkStatusDetail');
    const check = $('bkVerifyLatest');
    const latest = allBackups()[0] || null;
    const last = center?.backups?.last || {};  // also one on a USB drive that isn't plugged in
    const away = last.created_utc && !last.connected && (!latest || last.created_utc > latest.created_utc);
    const restore = center?.restore || {};
    let state = 'ok';
    let head = '';
    let text = '';
    if (!center) {
      state = loadError ? 'bad' : 'checking';
      head = loadError ? say('Backup status isn\'t available', 'Sicherungsstatus nicht verfügbar') : t('checking');
      text = loadError;
    } else if (restore.pending) {
      state = 'busy';
      head = say('A restore is running', 'Eine Wiederherstellung läuft');
      text = say('Bothy will restart when it is done.', 'Bothy startet neu, wenn sie fertig ist.');
    } else if (!latest && !away) {
      state = 'warn';
      head = say('No backup yet', 'Noch keine Sicherung');
      text = say('Make your first backup below. A USB drive keeps it safest.', 'Erstelle unten deine erste Sicherung. Am sichersten auf einem USB-Laufwerk.');
    } else {
      const made = away ? last.created_utc : latest.created_utc;
      const checked = away || latest.verified ? say('checked', 'geprüft') : say('not checked yet', 'noch nicht geprüft');
      head = say(`Last backup ${ago(made)}`, `Letzte Sicherung ${ago(made)}`);
      text = away ? say(`${kindName(last.mode)} · on a USB drive that isn't plugged in`, `${kindName(last.mode)} · auf einem USB-Laufwerk, das nicht eingesteckt ist`)
        : `${kindName(latest.mode)} · ${say('on', 'auf')} ${placeName(latest.destination)} · ${checked}`;
      const onUsb = away || allBackups().some(item => item.destination === 'external');
      const old = schedule() ? schedule().too_old : ageDays(made) > 14;
      const notes = [];
      if (!onUsb) {
        state = 'warn';
        notes.push(say('It only exists on this Bothy: if the SSD breaks, it is gone too.', 'Sie liegt nur auf diesem Bothy: Geht die SSD kaputt, ist sie auch weg.'));
      }
      if (old) {
        state = 'warn';
        notes.push(say('That was a while ago: time for a new one.', 'Das ist eine Weile her: Zeit für eine neue.'));
      }
      if (notes.length) text += `. ${notes.join(' ')}`;
    }
    box.dataset.state = state;
    if (title) title.textContent = head;
    if (detail) detail.textContent = text;
    if (check) {
      check.hidden = !(latest && !latest.verified && !restore.pending);
      if (!check.dataset.bkBusy) check.textContent = t('checkLatest');
      check.disabled = Boolean(working);
    }
  }

  function paintPlaces() {
    const box = $('bkPlaces');
    if (!box) return;
    const list = places();
    const chosen = chosenPlace(list);
    if (chosen) place = chosen.id;
    const signature = JSON.stringify([de(), place, list]);
    if (painted.places !== signature) {
      painted.places = signature;
      box.innerHTML = list.map(item => `
        <label class="bk-choice${item.usable ? '' : ' is-off'}">
          <input type="radio" name="bkPlace" value="${escapeHtml(item.id)}"${item.id === place ? ' checked' : ''}${item.usable ? '' : ' disabled'}/>
          <span class="bk-choice-body"><strong>${escapeHtml(item.title)}${item.tag ? ` <em class="bk-tag">${escapeHtml(item.tag)}</em>` : ''}</strong><small>${escapeHtml(item.detail)}</small></span>
        </label>`).join('') + (devices().length || (destinations().external || {}).configured ? '' : `<p class="bk-empty-line">${escapeHtml(say('No USB drive found. Plug one in to keep backups off this Bothy.', 'Kein USB-Laufwerk gefunden. Steck eins ein, um Sicherungen außerhalb dieses Bothy aufzubewahren.'))}</p>`);
    }
    const forget = $('bkForgetDrive');
    if (forget) forget.hidden = !(destinations().external || {}).configured;
    const create = $('bkCreate');
    if (create && !create.dataset.bkBusy) {
      create.textContent = !chosen ? t('backUpNow') : chosen.kind === 'primary' ? t('backUpHere') : t('backUpUsb');
      create.disabled = Boolean(working) || !chosen || Boolean(center?.restore?.pending);
    }
    ['bkFindDrives', 'bkForgetDrive'].forEach(id => { if ($(id) && !$(id).dataset.bkBusy) $(id).disabled = Boolean(working); });
  }

  // The options are only built again when they change, so an open list doesn't close while the page refreshes.
  function fillSelect(node, options, value) {
    if (!node) return;
    const signature = JSON.stringify(options);
    if (node.dataset.options !== signature) {
      node.dataset.options = signature;
      node.innerHTML = options.map(([id, label, off]) => `<option value="${escapeHtml(id)}"${off ? ' disabled' : ''}>${escapeHtml(label)}</option>`).join('');
    }
    if (node.value !== String(value)) node.value = String(value);
  }

  function paintAuto() {
    const card = $('bkAuto');
    if (!card) return;
    const saved = schedule();
    card.hidden = Boolean(center) && !saved;
    const now = planNow();
    const list = places();
    if (!list.some(item => item.id === now.place)) now.place = planPlace(list);  // its USB drive was pulled out
    document.querySelectorAll('input[name="bkEvery"]').forEach(input => { input.checked = input.value === now.every; input.disabled = !saved || Boolean(working); });
    const weekdays = de() ? ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag']
      : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const times = [...new Set([...Array(24).keys()].map(hour => `${String(hour).padStart(2, '0')}:00`).concat(now.time))].sort();
    $('bkAutoFields').hidden = now.every === 'off';
    $('bkAutoDayField').hidden = now.every !== 'weekly';
    fillSelect($('bkAutoDay'), weekdays.map((name, index) => [String(index), name]), now.weekday);
    fillSelect($('bkAutoTime'), times.map(time => [time, time]), now.time);
    fillSelect($('bkAutoPlace'), list.map(item => [item.id,
      item.kind === 'external' && !item.usable ? say(`${item.title} (not plugged in)`, `${item.title} (nicht eingesteckt)`) : item.title,
      !item.usable && item.kind !== 'external']), now.place);
    ['bkAutoDay', 'bkAutoTime', 'bkAutoPlace'].forEach(id => { $(id).disabled = Boolean(working); });
    const keep = Number(saved?.keep || 6);
    $('bkAutoNote').textContent = say(`Saves everything. If Bothy is off at that time, the backup is made once it is on again. The newest ${keep} are kept, older ones are deleted.`,
      `Sichert alles. Ist Bothy zu dieser Zeit aus, wird die Sicherung nachgeholt, sobald das Gerät wieder an ist. Die neuesten ${keep} bleiben, ältere werden gelöscht.`)
      + (now.place === 'primary' ? say(' A USB drive is safer: backups on this Bothy are lost if its SSD breaks.', ' Ein USB-Laufwerk ist sicherer: Sicherungen auf diesem Bothy sind weg, wenn die SSD kaputtgeht.') : '');
    const save = $('bkAutoSave');
    if (!save.dataset.bkBusy) { save.hidden = !planChanged(); save.disabled = Boolean(working); save.textContent = t('autoSave'); }
    const note = $('bkAutoState');
    if (!note || working === 'auto') return;
    const reasons = {
      space: say('there is not enough space on the drive', 'auf dem Laufwerk ist nicht genug Platz'),
      'drive-gone': say('the drive disconnected while it was saving', 'das Laufwerk wurde beim Speichern getrennt'),
      interrupted: say('Bothy was switched off while it was saving', 'Bothy wurde beim Speichern ausgeschaltet'),
    };
    const next = saved?.next_utc ? say(`Next backup: ${when(saved.next_utc)}`, `Nächste Sicherung: ${when(saved.next_utc)}`) : '';
    let state = '';
    let text = '';
    if (!saved) text = '';
    else if (saved.every === 'off') text = say('Off. Bothy only makes a backup when you press the button.', 'Aus. Bothy sichert nur, wenn du auf den Knopf drückst.');
    else if (saved.state === 'running') text = say('An automatic backup is running now.', 'Gerade läuft eine automatische Sicherung.');
    else if (saved.state === 'failed') {
      state = 'bad';
      text = say(`The last automatic backup didn't work: ${reasons[saved.reason] || saved.error}. Bothy tries again in a few hours.`,
        `Die letzte automatische Sicherung hat nicht geklappt: ${reasons[saved.reason] || saved.error}. Bothy versucht es in ein paar Stunden noch einmal.`);
    } else if (saved.state === 'waiting') {
      state = 'warn';
      text = say('Waiting for your USB drive. Plug it in, and the backup starts within 15 minutes.', 'Wartet auf dein USB-Laufwerk. Steck es ein, dann startet die Sicherung innerhalb von 15 Minuten.');
    } else { state = 'ok'; text = next; }
    note.dataset.state = state;
    if (note.textContent !== text) note.textContent = text;
  }

  function paintList() {
    const list = $('bkList');
    if (!list) return;
    const backups = allBackups();
    if (openKey && !backups.some(item => keyOf(item) === openKey)) openKey = '';
    const shown = showAll ? backups : backups.slice(0, LIST_SHORT);
    const pending = Boolean(center?.restore?.pending);
    const signature = JSON.stringify([de(), openKey, showAll, working, pending, [...results], backups.map(item => [keyOf(item), item.verified, item.size_bytes, item.dashboard_restore_supported])]);
    if (painted.list !== signature) {
      painted.list = signature;
      if (!center) list.innerHTML = '';
      else if (!backups.length) list.innerHTML = `<li class="bk-empty">${escapeHtml(say('No backups yet. They will show up here.', 'Noch keine Sicherungen. Sie erscheinen hier.'))}</li>`;
      else list.innerHTML = shown.map(item => {
        const key = keyOf(item);
        const open = key === openKey;
        const result = results.get(key);
        const restorable = item.dashboard_restore_supported !== false;
        const chip = item.verified ? `<span class="bk-chip ok">${escapeHtml(say('Checked', 'Geprüft'))}</span>` : `<span class="bk-chip">${escapeHtml(say('Not checked', 'Ungeprüft'))}</span>`;
        const busy = working && working.endsWith(key);
        return `<li class="bk-item${open ? ' is-open' : ''}" data-key="${escapeHtml(key)}">
          <button class="bk-item-main" type="button" aria-expanded="${open}" data-bk-open="${escapeHtml(key)}">
            <span class="bk-item-text"><strong>${escapeHtml(when(item.created_utc))}</strong><small>${escapeHtml(kindName(item.mode))} · ${escapeHtml(formatBytes(item.size_bytes))} · ${escapeHtml(say('on', 'auf'))} ${escapeHtml(placeName(item.destination))}</small></span>${chip}
          </button>
          ${open ? `<div class="bk-item-body">
            <div class="bk-row-actions">
              <button class="cf-btn" type="button" data-cd-icon="refresh" data-bk-do="inspect" ${working ? 'disabled' : ''}>${escapeHtml(busy && working.startsWith('inspect') ? say('Checking…', 'Wird geprüft …') : say('Check', 'Prüfen'))}</button>
              <button class="cf-btn" type="button" data-cd-icon="refresh" data-bk-do="drill" ${working ? 'disabled' : ''}>${escapeHtml(busy && working.startsWith('drill') ? say('Testing…', 'Wird getestet …') : say('Test restore', 'Testen'))}</button>
              <button class="cf-btn danger" type="button" data-cd-icon="reboot" data-bk-do="restore" ${working || pending || !restorable ? 'disabled' : ''}>${escapeHtml(say('Restore…', 'Wiederherstellen …'))}</button>
            </div>
            <p class="bk-explain">${escapeHtml(say('Check reads the whole backup and makes sure nothing is damaged. Test restore unpacks it into a temporary folder to prove it works, without changing anything.', 'Prüfen liest die ganze Sicherung und stellt sicher, dass nichts beschädigt ist. Testen entpackt sie in einen Testordner, um zu zeigen, dass sie funktioniert, ohne etwas zu ändern.'))}</p>
            ${restorable ? '' : `<p class="bk-explain warn">${escapeHtml(say('A full archive can\'t be restored from this page.', 'Ein Vollarchiv lässt sich nicht über diese Seite wiederherstellen.'))}</p>`}
            ${result ? `<p class="bk-result" data-state="${escapeHtml(result.state)}">${escapeHtml(result.text)}</p>` : ''}
          </div>` : ''}
        </li>`;
      }).join('');
    }
    const count = $('bkCount');
    if (count) count.textContent = backups.length ? String(backups.length) : '';
    const more = $('bkMore');
    if (more) {
      more.hidden = backups.length <= LIST_SHORT;
      more.textContent = showAll ? say('Show fewer', 'Weniger anzeigen') : say(`Show all ${backups.length}`, `Alle ${backups.length} anzeigen`);
    }
    const node = $('bkRestoreState');
    const status = center?.restore?.status || {};
    const state = String(status.state || (pending ? 'queued' : 'idle'));
    if (node) {
      node.dataset.state = state;
      node.hidden = state === 'idle' || !state;
      const words = {
        queued: say('A restore is queued. Bothy will restart.', 'Eine Wiederherstellung ist eingeplant. Bothy startet neu.'),
        running: say('A restore is running. Bothy will restart.', 'Eine Wiederherstellung läuft. Bothy startet neu.'),
        completed: say('The last restore finished.', 'Die letzte Wiederherstellung ist fertig.'),
        failed: say('The last restore failed. Nothing was changed.', 'Die letzte Wiederherstellung ist fehlgeschlagen. Es wurde nichts geändert.'),
        rolled_back: say('The last restore failed and was undone.', 'Die letzte Wiederherstellung ist fehlgeschlagen und wurde rückgängig gemacht.'),
      };
      const when_ = status.finished_utc || status.updated_utc || status.created_utc;
      node.textContent = `${words[state] || status.message || state}${when_ ? ` (${ago(when_)})` : ''}`;
      node.title = status.message || '';
    }
  }

  function paintKit() {
    const recovery = operations?.operations?.recovery || operations?.recovery || null;
    const select = $('bkKitPlace');
    const ready = externalReady();
    if (select) {
      const usb = select.querySelector('option[value="external"]');
      if (usb) usb.disabled = !ready;
      if (!select.dataset.userChosen) select.value = ready ? 'external' : 'primary';
      if (select.value === 'external' && !ready) select.value = 'primary';
    }
    const destination = select?.value || 'primary';
    const latest = (recovery?.latest || {})[destination] || {};
    const manifest = recovery?.rollback?.web_manifest || {};
    const packages = recovery?.packages || {};
    const helpers = Array.isArray(recovery?.rollback?.rollback_helpers) ? recovery.rollback.rollback_helpers.length : null;
    const set = (id, value) => { if ($(id)) $(id).textContent = value; };
    set('bkKitLatest', !recovery ? '–' : latest.available ? `${ago(latest.created_utc)} · ${latest.verified ? say('checked', 'geprüft') : say('not checked', 'ungeprüft')}` : say('none yet', 'noch keins'));
    set('bkKitVersion', manifest.release || '–');
    set('bkKitPackages', recovery ? `${Number(packages.count || 0)} · ${formatBytes(packages.total_bytes)}` : '–');
    set('bkKitHelpers', helpers == null ? '–' : String(helpers));
    const anyKit = Object.values(recovery?.latest || {}).filter(item => item?.available).sort((a, b) => String(b.created_utc || '').localeCompare(String(a.created_utc || '')))[0];
    set('bkKitSummary', anyKit ? say(`Last kit ${ago(anyKit.created_utc)}`, `Letztes Paket ${ago(anyKit.created_utc)}`) : say('For when this Bothy\'s disk breaks', 'Für den Fall, dass die Platte dieses Bothy kaputtgeht'));
    const create = $('bkKitCreate');
    if (create && !create.dataset.bkBusy) create.disabled = Boolean(working);
    const verify = $('bkKitVerify');
    if (verify && !verify.dataset.bkBusy) verify.disabled = Boolean(working) || !latest.available;
    const note = $('bkKitState');
    if (note && !working.startsWith('kit')) note.textContent = latest.available && latest.filename ? `${latest.filename} · ${formatBytes(latest.size_bytes)}${latest.include_state ? say(' · with notes and app data', ' · mit Notizen und App-Daten') : ''}` : '';
  }

  function paint() {
    paintWords();
    paintStatus();
    paintPlaces();
    paintAuto();
    paintList();
    paintKit();
  }

  async function refresh(show=false) {
    if (refreshPromise) return refreshPromise;
    refreshPromise = (async () => {
      try {
        await auth();
        // Only the recovery kit needs the (slower) operations status: read it once, then while the kit is open.
        const wantOperations = !operations || Boolean($('bkKit')?.open);
        const [backupData, operationsData] = await Promise.all([getJson('/backup-center'), wantOperations ? getJson('/operations').catch(() => null) : null]);
        center = backupData;
        if (operationsData) operations = operationsData;
        loadError = '';
        paint();
        if (show) toast(say('Looked for drives and backups again.', 'Laufwerke und Sicherungen neu gesucht.'), 'active');
        return center;
      } catch (error) {
        loadError = error.message;
        paint();
        if (show) toast(error.message, 'failed');
        throw error;
      } finally {
        refreshPromise = null;
      }
    })();
    return refreshPromise;
  }

  // Actions ------------------------------------------------------------------------------------------

  function busyButton(button, label) {
    if (!button) return () => {};
    button.dataset.bkBusy = '1';
    button.disabled = true;
    button.classList.add('is-busy');
    button.setAttribute('aria-busy', 'true');
    if (label) button.textContent = label;
    return () => {
      delete button.dataset.bkBusy;
      button.classList.remove('is-busy');
      button.setAttribute('aria-busy', 'false');
    };
  }

  // Runs one action; the pane is repainted afterwards. Returns the API result or null.
  async function run(id, name, payload, {button=null, label='', done='', progress=null}={}) {
    if (working) return null;
    working = id;
    const release = busyButton(button, label);
    if (progress) { progress.hidden = false; progress.dataset.state = 'busy'; progress.textContent = say('Working… This can take a few minutes. You can keep using Bothy.', 'Läuft … Das kann ein paar Minuten dauern. Du kannst Bothy weiter benutzen.'); }
    paint();
    try {
      log(`Running ${name}…`, 'scheduled');
      const result = await action(name, payload);
      log(result.message || `${name} completed.`, result.outcome || 'completed');
      if (done) toast(done, 'completed');
      if (progress) { progress.dataset.state = 'ok'; progress.textContent = done || result.message || ''; }
      return result;
    } catch (error) {
      log(`${name}: ${error.message}`, 'failed');
      const message = say(`That didn't work: ${error.message}`, `Das hat nicht geklappt: ${error.message}`);
      toast(message, 'failed');
      if (progress) { progress.dataset.state = 'bad'; progress.textContent = message; }
      error.shown = message;
      throw error;
    } finally {
      working = '';
      release();
      painted = {};
      await refresh(false).catch(() => {});
    }
  }

  // Progress bar while a backup runs: bothy-backup reports its phase, the bytes written so far and the
  // size of the last backup of the same kind (the best guess for this one).
  function showProgress(value) {
    const bar = $('bkBar');
    const fill = $('bkBarFill');
    const note = $('bkCreateState');
    if (!bar || !fill || !note) return;
    const gbText = bytes => (bytes / 1024 ** 3).toLocaleString(locale(), {maximumFractionDigits: 1});
    const phase = value?.phase || 'preparing';
    if (phase === 'done' || phase === 'failed') return;  // the action's own result says how it ended
    let percent = null;
    let text = say('Getting ready: listing the files…', 'Wird vorbereitet: Dateien werden erfasst …');
    if (phase === 'archiving') {
      const done = Number(value.bytes || 0);
      const expected = Number(value.expected_bytes || 0);
      if (expected > 0) {
        percent = Math.min(97, Math.round(done / expected * 100));
        text = say(`Saving: ${gbText(done)} of about ${gbText(expected)} GB`, `Wird gespeichert: ${gbText(done)} von etwa ${gbText(expected)} GB`);
      } else {
        text = say(`Saving: ${gbText(done)} GB so far`, `Wird gespeichert: bisher ${gbText(done)} GB`);
      }
    } else if (phase === 'checking') {
      percent = 98;
      text = say('Checking the backup…', 'Sicherung wird geprüft …');
    }
    bar.hidden = false;
    bar.classList.toggle('is-unknown', percent === null);
    fill.style.width = percent === null ? '' : `${percent}%`;
    if (percent === null) bar.removeAttribute('aria-valuenow'); else bar.setAttribute('aria-valuenow', String(percent));
    note.hidden = false;
    note.dataset.state = 'busy';
    note.textContent = text;
  }

  function followProgress() {
    showProgress(null);
    let stopped = false;
    const tick = async () => {
      if (stopped) return;
      try { const value = await getJson('/backup-progress'); if (!stopped) showProgress(value); } catch (_) { /* keep the last state */ }
      if (!stopped) timer = setTimeout(tick, 1000);
    };
    let timer = setTimeout(tick, 600);
    return () => { stopped = true; clearTimeout(timer); if ($('bkBar')) $('bkBar').hidden = true; };
  }

  async function createBackup() {
    const chosen = chosenPlace();
    if (!chosen) return toast(say('Choose where to save the backup first.', 'Wähle zuerst, wo die Sicherung gespeichert wird.'), 'failed');
    const mode = document.querySelector('input[name="bkKind"]:checked')?.value === 'core' ? 'core' : 'state';
    const button = $('bkCreate');
    const progress = $('bkCreateState');
    let destination = chosen.kind === 'primary' ? 'primary' : 'external';
    try {
      // A USB drive that isn't the backup drive yet becomes it first (existing files on it stay).
      if (chosen.kind === 'usb' && !(chosen.configured && externalReady())) {
        await run('setup', 'set-external-backup', {mountpoint: chosen.mountpoint}, {button, label: say('Preparing the USB drive…', 'USB-Laufwerk wird vorbereitet …'), progress});
        destination = 'external';
      }
      const stop = followProgress();
      let result = null;
      try {
        result = await run('create', 'backup', {mode, destination}, {
          button, label: say('Backing up…', 'Wird gesichert …'), progress,
          done: say(`Backup saved on ${placeName(destination)} and checked.`, `Sicherung auf ${placeName(destination)} gespeichert und geprüft.`),
        });
      } finally {
        stop();
      }
      const freed = (result?.details?.made_room || []).length;
      if (freed && progress) {
        progress.textContent += say(` To make room, ${freed} older backup${freed === 1 ? ' was' : 's were'} deleted.`,
          ` Um Platz zu schaffen, ${freed === 1 ? 'wurde 1 ältere Sicherung' : `wurden ${freed} ältere Sicherungen`} gelöscht.`);
      }
      const leftOut = (result?.details?.left_out_files || []).map(file => file.name).join(', ');
      if (leftOut && progress) progress.textContent += say(` Not included, over 100 MB: ${leftOut}.`, ` Nicht enthalten, über 100 MB: ${leftOut}.`);
    } catch (_) { /* shown */ }
  }

  function changePlan(change) {
    plan = {...planNow(), ...change};
    if (!planChanged()) plan = null;
    paintAuto();
  }

  async function savePlan() {
    if (!planChanged()) return;
    const wanted = {...planNow()};
    const chosen = places().find(item => item.id === wanted.place);
    const options = {button: $('bkAutoSave'), label: say('Saving…', 'Wird gespeichert …')};
    try {
      if (wanted.every !== 'off' && chosen?.kind === 'usb' && !chosen.configured) {
        await run('auto', 'set-external-backup', {mountpoint: chosen.mountpoint}, {...options, label: say('Preparing the USB drive…', 'USB-Laufwerk wird vorbereitet …')});
      }
      await run('auto', 'backup-schedule', {every: wanted.every, time: wanted.time, weekday: Number(wanted.weekday), destination: wanted.place === 'primary' ? 'primary' : 'external'},
        {...options, done: wanted.every === 'off' ? say('Automatic backups are off.', 'Automatische Sicherungen sind aus.') : say('Automatic backups are on.', 'Automatische Sicherungen sind an.')});
      plan = null;
      paintAuto();
    } catch (_) { /* shown */ }
  }

  async function forgetDrive() {
    const stops = schedule()?.every !== 'off' && schedule()?.destination === 'external';
    if (!confirm(say(`Stop using this USB drive for backups? The backups already on it stay there.${stops ? ' Automatic backups are switched off too.' : ''}`,
      `Dieses USB-Laufwerk nicht mehr für Sicherungen verwenden? Die Sicherungen darauf bleiben erhalten.${stops ? ' Automatische Sicherungen werden auch ausgeschaltet.' : ''}`))) return;
    await run('forget', 'clear-external-backup', {}, {button: $('bkForgetDrive'), label: say('Forgetting…', 'Wird entfernt …'), done: say('The USB drive is no longer used for backups.', 'Das USB-Laufwerk wird nicht mehr für Sicherungen verwendet.')}).catch(() => {});
  }

  async function checkLatest() {
    const latest = allBackups()[0];
    if (!latest) return;
    await run(`verify:${keyOf(latest)}`, 'verify-backup', {destination: latest.destination}, {button: $('bkVerifyLatest'), label: say('Checking…', 'Wird geprüft …'), done: say('The latest backup is complete and undamaged.', 'Die letzte Sicherung ist vollständig und unbeschädigt.')}).catch(() => {});
  }

  async function rowAction(kind, key) {
    const record = findBackup(key);
    if (!record) return;
    if (kind === 'restore') return openRestoreDialog(record);
    const payload = {destination: record.destination, name: record.name};
    try {
      if (kind === 'inspect') {
        const result = await run(`inspect:${key}`, 'backup-inspect', payload, {});
        const files = Number(result?.details?.inventory?.files || result?.inventory?.files || 0);
        results.set(key, {state: 'ok', text: files
          ? say(`Checked: all ${files.toLocaleString('en-GB')} files are there and undamaged.`, `Geprüft: alle ${files.toLocaleString('de-DE')} Dateien sind da und unbeschädigt.`)
          : say('Checked: the backup is complete and undamaged.', 'Geprüft: Die Sicherung ist vollständig und unbeschädigt.')});
      } else {
        await run(`drill:${key}`, 'backup-drill', payload, {});
        results.set(key, {state: 'ok', text: say('Test passed: this backup can be restored.', 'Test bestanden: Diese Sicherung lässt sich wiederherstellen.')});
      }
    } catch (error) {
      results.set(key, {state: 'bad', text: error.shown || error.message});
    }
    painted.list = '';
    paintList();
  }

  let dialogRecord = null;
  function openRestoreDialog(record) {
    dialogRecord = record;
    const layer = $('backupRestoreDialog');
    const input = $('backupRestoreConfirmText');
    const summary = $('backupRestoreDialogSummary');
    paintWords();
    if (summary) summary.innerHTML = `<strong>${escapeHtml(when(record.created_utc))}</strong><span>${escapeHtml(kindName(record.mode))} · ${escapeHtml(formatBytes(record.size_bytes))} · ${escapeHtml(say('on', 'auf'))} ${escapeHtml(placeName(record.destination))}</span>`;
    if (input) input.value = '';
    if ($('backupRestoreConfirmButton')) $('backupRestoreConfirmButton').disabled = true;
    if (layer) {
      layer.hidden = false;
      layer.setAttribute('aria-hidden','false');
      setTimeout(() => input?.focus(), 40);
    }
  }

  function closeRestoreDialog() {
    const layer = $('backupRestoreDialog');
    if (layer) { layer.hidden = true; layer.setAttribute('aria-hidden','true'); }
  }

  async function confirmRestore() {
    const record = dialogRecord;
    const confirmation = ($('backupRestoreConfirmText')?.value || '').trim().toUpperCase();
    if (!record || confirmation !== 'RESTORE') return;
    const button = $('backupRestoreConfirmButton');
    const release = busyButton(button, say('Saving the current state first…', 'Jetziger Stand wird zuerst gesichert …'));
    try {
      const result = await action('backup-restore', {destination: record.destination, name: record.name, confirmation});
      closeRestoreDialog();
      log(result.message || 'Restore scheduled.', 'scheduled');
      toast(say('Restore started. Bothy will restart.', 'Wiederherstellung gestartet. Bothy startet neu.'), 'scheduled');
    } catch (error) {
      toast(say(`That didn't work: ${error.message}`, `Das hat nicht geklappt: ${error.message}`), 'failed');
      log(`backup-restore: ${error.message}`, 'failed');
    } finally {
      release();
      if (button) button.textContent = t('dlgGo');
      painted = {};
      refresh(false).catch(() => {});
    }
  }

  async function kitAction(name) {
    const destination = $('bkKitPlace')?.value || 'primary';
    const includeState = Boolean($('bkKitPrivate')?.checked);
    const progress = $('bkKitState');
    if (name === 'recovery-kit') {
      await run('kit-create', name, {destination, include_state: includeState}, {button: $('bkKitCreate'), label: say('Making the kit…', 'Paket wird erstellt …'), progress,
        done: say('Recovery kit made and checked.', 'Wiederherstellungspaket erstellt und geprüft.')}).catch(() => {});
    } else {
      await run('kit-verify', name, {destination}, {button: $('bkKitVerify'), label: say('Checking…', 'Wird geprüft …'), progress,
        done: say('The recovery kit is complete and undamaged.', 'Das Wiederherstellungspaket ist vollständig und unbeschädigt.')}).catch(() => {});
    }
  }

  // Wiring -------------------------------------------------------------------------------------------

  function paneActive() { return document.querySelector('[data-settings-category="backup"]')?.getAttribute('aria-hidden') === 'false'; }

  function wire() {
    $('bkPlaces')?.addEventListener('change', event => { if (event.target.name === 'bkPlace') { place = event.target.value; placePicked = true; paintPlaces(); } });
    $('bkFindDrives')?.addEventListener('click', () => { painted = {}; refresh(true).catch(() => {}); });
    $('bkForgetDrive')?.addEventListener('click', forgetDrive);
    $('bkCreate')?.addEventListener('click', createBackup);
    $('bkVerifyLatest')?.addEventListener('click', checkLatest);
    $('bkAuto')?.addEventListener('change', event => {
      const {name, id, value} = event.target;
      if (name === 'bkEvery') changePlan({every: value});
      else if (id === 'bkAutoDay') changePlan({weekday: Number(value)});
      else if (id === 'bkAutoTime') changePlan({time: value});
      else if (id === 'bkAutoPlace') changePlan({place: value});
    });
    $('bkAutoSave')?.addEventListener('click', savePlan);
    $('bkList')?.addEventListener('click', event => {
      const opener = event.target.closest('[data-bk-open]');
      if (opener) { openKey = openKey === opener.dataset.bkOpen ? '' : opener.dataset.bkOpen; paintList(); return; }
      const button = event.target.closest('[data-bk-do]');
      const key = button?.closest('.bk-item')?.dataset.key;
      if (button && key) rowAction(button.dataset.bkDo, key);
    });
    $('bkMore')?.addEventListener('click', () => { showAll = !showAll; paintList(); });
    $('bkKit')?.addEventListener('toggle', event => { if (event.currentTarget.open) refresh(false).catch(() => {}); });
    $('bkKitPlace')?.addEventListener('change', event => { event.currentTarget.dataset.userChosen = '1'; paintKit(); });
    $('bkKitCreate')?.addEventListener('click', () => kitAction('recovery-kit'));
    $('bkKitVerify')?.addEventListener('click', () => kitAction('verify-recovery-kit'));
    $('backupRestoreCancel')?.addEventListener('click', closeRestoreDialog);
    $('backupRestoreDialog')?.addEventListener('click', event => { if (event.target === event.currentTarget) closeRestoreDialog(); });
    $('backupRestoreConfirmText')?.addEventListener('input', event => {
      if ($('backupRestoreConfirmButton')) $('backupRestoreConfirmButton').disabled = event.currentTarget.value.trim().toUpperCase() !== 'RESTORE';
    });
    $('backupRestoreConfirmButton')?.addEventListener('click', confirmRestore);
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && !$('backupRestoreDialog')?.hidden) closeRestoreDialog(); });
    document.querySelector('[data-settings-category-target="backup"]')?.addEventListener('click', () => setTimeout(() => refresh(false).catch(() => {}), 60));
    document.addEventListener('visibilitychange', () => { if (!document.hidden && paneActive()) refresh(false).catch(() => {}); });
    let shownLanguage = de();
    const relabel = () => { if (de() === shownLanguage) return; shownLanguage = de(); painted = {}; paint(); };
    window.addEventListener('bothyLanguageChanged', relabel);
    new MutationObserver(relabel).observe(document.documentElement, {attributes: true, attributeFilter: ['lang']});
    clearInterval(poll);
    poll = window.setInterval(() => { if (!document.hidden && paneActive() && !working) refresh(false).catch(() => {}); }, 15000);
    // A USB stick plugged in or pulled out shows up within a few seconds: a cheap list of mounts every 3 s,
    // and the full (slower) refresh only when it changes.
    clearInterval(usbPoll);
    usbPoll = window.setInterval(async () => {
      if (document.hidden || !paneActive() || working) return;
      try {
        const now = JSON.stringify((await getJson('/usb-mounts')).mounts || []);
        if (mounts !== null && now !== mounts) { painted = {}; refresh(false).catch(() => {}); }
        mounts = now;
      } catch (_) { /* locked or offline; the next tick tries again */ }
    }, 3000);
  }

  async function boot() {
    wire();
    paint();
    try { await refresh(false); } catch (_) { /* the main Settings unlock overlay handles locked sessions */ }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, {once:true});
  else boot();
})();
