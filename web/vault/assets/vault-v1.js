/* CYBERDECK_SECURE_VAULT_V1 CYBERDECK_RELEASE7B_VAULT_BRIDGE_V1 */
(() => {
  'use strict';

  const API = 'http://127.0.0.1:8100/api';
  const LOCAL_PAGE = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  let eventsBound = false;
  const state = {
    token: '',
    status: null,
    items: [],
    files: [],
    section: 'overview',
    search: '',
    expiresIn: 0,
    timeout: 600,
    sessionTimer: 0,
    currentDocument: null,
    currentDocumentBlob: null,
    confirmResolve: null,
    clipboardTimer: 0,
    clipboardValue: '',
  };

  const I18N = {
    en: {
      localOnly: 'Local-only vault', unavailableTitle: 'Vault service unavailable', unavailableText: 'The local vault service could not be reached. Try again or check the service in Settings.', remoteTitle: 'Open the vault on your Pi', remoteText: 'The encrypted vault is available only on the Raspberry Pi itself. Open Vault on its touchscreen to continue.', retry: 'Retry', openSettings: 'Open settings',
      kicker: 'Encrypted local storage', localBadge: 'LOCAL ONLY', heroText: 'Store passwords, private notes, and sensitive documents encrypted on this Raspberry Pi.', memoryOnly: 'Keys in memory only', securityModel: 'Security model', protectedByDesign: 'Protected by design', locked: 'Locked', unlocked: 'Unlocked', access: 'Access', thisPiOnly: 'This Pi only', storage: 'Storage', encryptedAtRest: 'Encrypted at rest', network: 'Network', noCloud: 'No cloud', recovery: 'Recovery', masterRequired: 'Master passphrase required', securityWarning: 'There is no password recovery. Keep an encrypted backup and remember the master passphrase.',
      firstSetup: 'First setup', createVault: 'Create your vault', setupText: 'Choose a long passphrase. It derives the encryption key and is never stored.', masterPassphrase: 'Master passphrase', confirmPassphrase: 'Confirm passphrase', autoLock: 'Automatic lock', acknowledge: 'I understand that forgotten master passphrases cannot be recovered.', createAndUnlock: 'Create and unlock', welcomeBack: 'Welcome back', unlockVault: 'Unlock vault', unlockText: 'The key exists only in memory and is removed when the session locks.', unlock: 'Unlock', passwords: 'Passwords', secureNotes: 'Secure notes', documents: 'Documents', whatProtected: 'What is protected', passwordEntries: 'Password entries', passwordEntriesText: 'Usernames, passwords, URLs and private notes.', privateNotes: 'Private notes', privateNotesText: 'Recovery codes, serial numbers and confidential text.', identityDocuments: 'Identity documents', identityDocumentsText: 'JPEG, PNG, WebP and PDF files up to 20 MB.',
      secureStorage: 'Secure storage', searchVault: 'Search vault...', overview: 'Overview', generator: 'Generator', backupSecurity: 'Backup + security', autoLocksIn: 'Auto-locks in', lockNow: 'Lock now', vaultOverview: 'Vault overview', memoryOnlyShort: 'KEY IN MEMORY', newNote: 'New note', newPassword: 'New password', recentActivity: 'Recent activity', recentItems: 'Recent items', viewAll: 'View all', localSecurity: 'Local security', currentSession: 'Current session', active: 'Active', connection: 'Connection', masterKey: 'Master key', ramOnly: 'RAM only', fileLimit: 'File limit', session: 'Session', reviewSecurity: 'Review security',
      passwordSectionText: 'Encrypted credentials with quick copy and automatic concealment.', addPassword: 'Add password', noPasswords: 'No passwords yet', noPasswordsText: 'Create the first encrypted login entry.', noteSectionText: 'Private text for recovery codes, serials, instructions and confidential notes.', addSecureNote: 'Add secure note', noNotes: 'No secure notes yet', noNotesText: 'Create an encrypted note for sensitive text.', documentSectionText: 'Encrypted identity images and PDF documents. Files never leave this Pi.', addDocument: 'Add document', dropDocument: 'Drop a document here', dropDocumentText: 'JPEG, PNG, WebP or PDF · maximum 20 MB', noDocuments: 'No documents yet', noDocumentsText: 'Add an encrypted ID image or PDF.',
      passwordGenerator: 'Password generator', generateStrongPassword: 'Generate a strong password', length: 'Length', uppercase: 'Uppercase', lowercase: 'Lowercase', numbers: 'Numbers', symbols: 'Symbols', generate: 'Generate', saveAsEntry: 'Save as entry', generatorPrivacy: 'Generator privacy', generatedInBrowser: 'Generated in the browser', generatorPrivacyText: 'Random values come from the browser cryptographic generator. Nothing is sent outside the local page.', uniquePerAccount: 'Use a unique password per account.', preferLong: 'Prefer longer random passwords.', keepMasterSeparate: 'Never reuse the vault master passphrase.',
      encryptedBackup: 'Encrypted backup', exportVault: 'Export the vault', backupText: 'The downloaded archive contains only encrypted database records and encrypted document blobs. The master passphrase is still required after restoration.', downloadBackup: 'Download encrypted backup', backupAdvice: 'Keep at least one copy on a separate encrypted drive.', sessionSecurity: 'Session security', automaticLocking: 'Automatic locking', enabled: 'Enabled', saveTimeout: 'Save timeout', lockAndClear: 'Lock and clear memory key', important: 'Important', limitsOfProtection: 'Limits of protection', screenRisk: 'Anyone with access to an unlocked screen can read the open vault.', malwareRisk: 'A compromised Raspberry Pi or browser can access data while unlocked.', backupRisk: 'Losing both the passphrase and every backup means permanent data loss.',
      title: 'Title', username: 'Username', url: 'Website / URL', password: 'Password', notes: 'Notes', note: 'Note', tags: 'Tags', favorite: 'Favorite', delete: 'Delete', cancel: 'Cancel', save: 'Save', encryptedDocument: 'Encrypted document', download: 'Download', close: 'Close',
      setupComplete: 'Vault created and unlocked.', unlockFailed: 'Unable to unlock the vault.', saved: 'Saved.', deleted: 'Deleted.', copied: 'Copied to clipboard.', lockedNow: 'Vault locked.', sessionExpired: 'Vault session expired.', uploadComplete: 'Document encrypted and stored.', backupStarted: 'Encrypted backup downloaded.', clipboardScheduled: 'Clipboard clear scheduled for 30 seconds.', clipboardCleared: 'Clipboard cleared.', clipboardChanged: 'Clipboard changed; the copied secret is no longer present.', clipboardUnverified: 'Clipboard could not be checked. Clear it manually if needed.', clipboardIdle: 'No copied secret is scheduled for clearing.', timeoutSaved: 'Automatic lock timeout saved.', localUnavailable: 'The local Vault service could not be reached.', noResults: 'No matching items.', untitled: 'Untitled', passwordEntry: 'Password', secureNote: 'Secure note', document: 'Document', updated: 'Updated', created: 'Created', confirmDeleteTitle: 'Delete encrypted item?', confirmDeleteText: 'This action cannot be undone.', confirmDocumentDelete: 'Delete encrypted document?', fileTooLarge: 'The file exceeds the 20 MB limit.', unsupportedFile: 'Only JPEG, PNG, WebP and PDF documents are supported.', invalidFileSignature: 'The selected file contents do not match its document type.', loading: 'Loading...', emptyRecent: 'No recent items yet.',
      fiveMinutes: '5 minutes', tenMinutes: '10 minutes', fifteenMinutes: '15 minutes', thirtyMinutes: '30 minutes', sixtyMinutes: '60 minutes'
    },
    de: {
      localOnly: 'Lokaler Tresor', unavailableTitle: 'Tresor-Dienst nicht erreichbar', unavailableText: 'Der lokale Tresor-Dienst antwortet nicht. Versuche es erneut oder prüfe den Dienst in den Einstellungen.', remoteTitle: 'Tresor auf dem Pi öffnen', remoteText: 'Der verschlüsselte Tresor ist nur direkt auf dem Raspberry Pi verfügbar. Öffne ihn auf dessen Touchscreen, um fortzufahren.', retry: 'Erneut versuchen', openSettings: 'Einstellungen öffnen',
      kicker: 'Verschlüsselter lokaler Speicher', localBadge: 'NUR LOKAL', heroText: 'Speichere Passwörter, private Notizen und sensible Dokumente verschlüsselt auf diesem Raspberry Pi.', memoryOnly: 'Schlüssel nur im Arbeitsspeicher', securityModel: 'Sicherheitsmodell', protectedByDesign: 'Von Grund auf geschützt', locked: 'Gesperrt', unlocked: 'Entsperrt', access: 'Zugriff', thisPiOnly: 'Nur dieser Pi', storage: 'Speicher', encryptedAtRest: 'Verschlüsselt gespeichert', network: 'Netzwerk', noCloud: 'Keine Cloud', recovery: 'Wiederherstellung', masterRequired: 'Master-Passphrase erforderlich', securityWarning: 'Es gibt keine Passwort-Wiederherstellung. Bewahre ein verschlüsseltes Backup auf und merke dir die Master-Passphrase.',
      firstSetup: 'Ersteinrichtung', createVault: 'Tresor erstellen', setupText: 'Wähle eine lange Passphrase. Daraus wird der Verschlüsselungsschlüssel abgeleitet; sie wird niemals gespeichert.', masterPassphrase: 'Master-Passphrase', confirmPassphrase: 'Passphrase bestätigen', autoLock: 'Automatisch sperren', acknowledge: 'Mir ist bewusst, dass eine vergessene Master-Passphrase nicht wiederhergestellt werden kann.', createAndUnlock: 'Erstellen und entsperren', welcomeBack: 'Willkommen zurück', unlockVault: 'Tresor entsperren', unlockText: 'Der Schlüssel liegt nur im Arbeitsspeicher und wird beim Sperren entfernt.', unlock: 'Entsperren', passwords: 'Passwörter', secureNotes: 'Sichere Notizen', documents: 'Dokumente', whatProtected: 'Geschützte Inhalte', passwordEntries: 'Passwort-Einträge', passwordEntriesText: 'Benutzernamen, Passwörter, URLs und private Notizen.', privateNotes: 'Private Notizen', privateNotesText: 'Wiederherstellungscodes, Seriennummern und vertrauliche Texte.', identityDocuments: 'Ausweisdokumente', identityDocumentsText: 'JPEG-, PNG-, WebP- und PDF-Dateien bis 20 MB.',
      secureStorage: 'Sicherer Speicher', searchVault: 'Tresor durchsuchen ...', overview: 'Übersicht', generator: 'Generator', backupSecurity: 'Backup + Sicherheit', autoLocksIn: 'Automatische Sperre in', lockNow: 'Jetzt sperren', vaultOverview: 'Tresor-Übersicht', memoryOnlyShort: 'SCHLÜSSEL IM RAM', newNote: 'Neue Notiz', newPassword: 'Neues Passwort', recentActivity: 'Letzte Aktivität', recentItems: 'Zuletzt bearbeitet', viewAll: 'Alle anzeigen', localSecurity: 'Lokale Sicherheit', currentSession: 'Aktuelle Sitzung', active: 'Aktiv', connection: 'Verbindung', masterKey: 'Master-Schlüssel', ramOnly: 'Nur RAM', fileLimit: 'Dateigrenze', session: 'Sitzung', reviewSecurity: 'Sicherheit prüfen',
      passwordSectionText: 'Verschlüsselte Zugangsdaten mit schnellem Kopieren und automatischem Verbergen.', addPassword: 'Passwort hinzufügen', noPasswords: 'Noch keine Passwörter', noPasswordsText: 'Erstelle den ersten verschlüsselten Zugang.', noteSectionText: 'Private Texte für Wiederherstellungscodes, Seriennummern, Anweisungen und vertrauliche Notizen.', addSecureNote: 'Sichere Notiz hinzufügen', noNotes: 'Noch keine sicheren Notizen', noNotesText: 'Erstelle eine verschlüsselte Notiz für sensible Texte.', documentSectionText: 'Verschlüsselte Ausweisbilder und PDF-Dokumente. Dateien verlassen diesen Pi nicht.', addDocument: 'Dokument hinzufügen', dropDocument: 'Dokument hier ablegen', dropDocumentText: 'JPEG, PNG, WebP oder PDF · maximal 20 MB', noDocuments: 'Noch keine Dokumente', noDocumentsText: 'Füge ein verschlüsseltes Ausweisbild oder PDF hinzu.',
      passwordGenerator: 'Passwortgenerator', generateStrongPassword: 'Starkes Passwort erzeugen', length: 'Länge', uppercase: 'Großbuchstaben', lowercase: 'Kleinbuchstaben', numbers: 'Zahlen', symbols: 'Sonderzeichen', generate: 'Erzeugen', saveAsEntry: 'Als Eintrag speichern', generatorPrivacy: 'Generator-Datenschutz', generatedInBrowser: 'Im Browser erzeugt', generatorPrivacyText: 'Zufallswerte stammen aus dem kryptografischen Zufallsgenerator des Browsers. Nichts verlässt die lokale Seite.', uniquePerAccount: 'Verwende für jedes Konto ein eigenes Passwort.', preferLong: 'Bevorzuge lange, zufällige Passwörter.', keepMasterSeparate: 'Verwende die Master-Passphrase niemals erneut.',
      encryptedBackup: 'Verschlüsseltes Backup', exportVault: 'Tresor exportieren', backupText: 'Das heruntergeladene Archiv enthält nur verschlüsselte Datenbankeinträge und verschlüsselte Dokumentdateien. Zur Wiederherstellung wird weiterhin die Master-Passphrase benötigt.', downloadBackup: 'Verschlüsseltes Backup laden', backupAdvice: 'Bewahre mindestens eine Kopie auf einem separaten verschlüsselten Datenträger auf.', sessionSecurity: 'Sitzungssicherheit', automaticLocking: 'Automatische Sperre', enabled: 'Aktiv', saveTimeout: 'Zeitlimit speichern', lockAndClear: 'Sperren und Schlüssel aus RAM löschen', important: 'Wichtig', limitsOfProtection: 'Grenzen des Schutzes', screenRisk: 'Wer Zugriff auf den entsperrten Bildschirm hat, kann den geöffneten Tresor lesen.', malwareRisk: 'Ein kompromittierter Raspberry Pi oder Browser kann im entsperrten Zustand auf Daten zugreifen.', backupRisk: 'Wenn Passphrase und alle Backups verloren gehen, sind die Daten dauerhaft verloren.',
      title: 'Titel', username: 'Benutzername', url: 'Website / URL', password: 'Passwort', notes: 'Notizen', note: 'Notiz', tags: 'Tags', favorite: 'Favorit', delete: 'Löschen', cancel: 'Abbrechen', save: 'Speichern', encryptedDocument: 'Verschlüsseltes Dokument', download: 'Herunterladen', close: 'Schließen',
      setupComplete: 'Tresor erstellt und entsperrt.', unlockFailed: 'Der Tresor konnte nicht entsperrt werden.', saved: 'Gespeichert.', deleted: 'Gelöscht.', copied: 'In die Zwischenablage kopiert.', lockedNow: 'Tresor gesperrt.', sessionExpired: 'Tresor-Sitzung abgelaufen.', uploadComplete: 'Dokument verschlüsselt gespeichert.', backupStarted: 'Verschlüsseltes Backup heruntergeladen.', clipboardScheduled: 'Zwischenablage wird nach 30 Sekunden geleert.', clipboardCleared: 'Zwischenablage geleert.', clipboardChanged: 'Die Zwischenablage wurde geändert; das kopierte Geheimnis ist nicht mehr vorhanden.', clipboardUnverified: 'Die Zwischenablage konnte nicht geprüft werden. Leere sie bei Bedarf manuell.', clipboardIdle: 'Kein kopiertes Geheimnis ist zum Löschen vorgemerkt.', timeoutSaved: 'Zeitlimit für automatische Sperre gespeichert.', localUnavailable: 'Der lokale Vault-Dienst ist nicht erreichbar.', noResults: 'Keine passenden Einträge.', untitled: 'Ohne Titel', passwordEntry: 'Passwort', secureNote: 'Sichere Notiz', document: 'Dokument', updated: 'Aktualisiert', created: 'Erstellt', confirmDeleteTitle: 'Verschlüsselten Eintrag löschen?', confirmDeleteText: 'Diese Aktion kann nicht rückgängig gemacht werden.', confirmDocumentDelete: 'Verschlüsseltes Dokument löschen?', fileTooLarge: 'Die Datei überschreitet die Grenze von 20 MB.', unsupportedFile: 'Unterstützt werden nur JPEG, PNG, WebP und PDF.', invalidFileSignature: 'Der Inhalt der ausgewählten Datei passt nicht zu ihrem Dateityp.', loading: 'Wird geladen ...', emptyRecent: 'Noch keine Einträge vorhanden.',
      fiveMinutes: '5 Minuten', tenMinutes: '10 Minuten', fifteenMinutes: '15 Minuten', thirtyMinutes: '30 Minuten', sixtyMinutes: '60 Minuten'
    }
  };

  const SECTION_META = {
    overview: ['overview', 'vaultOverview'],
    passwords: ['passwords', 'passwords'],
    notes: ['secureNotes', 'secureNotes'],
    documents: ['documents', 'documents'],
    generator: ['generator', 'passwordGenerator'],
    backup: ['backupSecurity', 'backupSecurity'],
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const lang = () => {
    try {
      return String(localStorage.getItem('cyberdeck.lang') || document.documentElement.lang || navigator.language || 'en').toLowerCase().startsWith('de') ? 'de' : 'en';
    } catch (_) {
      return 'en';
    }
  };
  const tr = key => I18N[lang()]?.[key] || I18N.en[key] || key;

  function applyLanguage() {
    document.documentElement.lang = lang();
    $$('[data-i18n]').forEach(el => {
      const key = !LOCAL_PAGE && el.dataset.i18n === 'unavailableTitle' ? 'remoteTitle' : !LOCAL_PAGE && el.dataset.i18n === 'unavailableText' ? 'remoteText' : el.dataset.i18n;
      const value = tr(key);
      if (value) el.textContent = value;
    });
    $$('[data-i18n-placeholder]').forEach(el => {
      const value = tr(el.dataset.i18nPlaceholder);
      if (value) el.setAttribute('placeholder', value);
    });
    const options = {
      300: tr('fiveMinutes'), 600: tr('tenMinutes'), 900: tr('fifteenMinutes'), 1800: tr('thirtyMinutes'), 3600: tr('sixtyMinutes')
    };
    ['setupTimeout', 'sessionTimeoutSelect'].forEach(id => {
      const select = document.getElementById(id);
      if (!select) return;
      [...select.options].forEach(option => { if (options[option.value]) option.textContent = options[option.value]; });
    });
    updateWorkspaceTitles();
    renderAll();
  }

  async function api(path, options = {}) {
    const headers = new Headers(options.headers || {});
    if (state.token) headers.set('X-Vault-Session', state.token);
    if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    const response = await fetch(API + path, { ...options, headers, cache: 'no-store' });
    const type = response.headers.get('content-type') || '';
    if (!response.ok) {
      let payload = {};
      if (type.includes('application/json')) {
        try { payload = await response.json(); } catch (_) {}
      }
      const error = new Error(payload.error || `HTTP ${response.status}`);
      error.code = payload.code || '';
      error.status = response.status;
      if (response.status === 401 && state.token) handleSessionLoss(error.code);
      throw error;
    }
    if (state.token) { state.expiresIn = state.timeout; updateSessionMeter(); }
    if (options.binary) return response.blob();
    return type.includes('application/json') ? response.json() : response.text();
  }

  function showOnly(id) {
    ['vaultOffline', 'vaultGate', 'vaultApp'].forEach(name => {
      const el = document.getElementById(name);
      if (el) el.hidden = name !== id;
    });
  }

  async function initialize() {
    applyLanguage();
    bindEvents();
    if (!LOCAL_PAGE) {
      showOnly('vaultOffline');
      $('#retryApi').hidden = true;
      return;
    }
    try {
      const status = await api('/status');
      state.status = status;
      state.timeout = status.session_timeout || 600;
      fillLockedCounts(status.counts || {});
      if (!status.initialized) {
        showOnly('vaultGate');
        $('#setupCard').hidden = false;
        $('#unlockCard').hidden = true;
        $('#gateStateBadge span').textContent = tr('locked');
      } else {
        showLocked();
      }
    } catch (error) {
      showOnly('vaultOffline');
      toast(tr('localUnavailable'), 'error');
    }
    generatePassword();
  }

  function showLocked() {
    stopSessionTimer();
    clearClipboardSchedule();
    state.token = '';
    state.items = [];
    state.files = [];
    state.currentDocument = null;
    revokeDocumentBlob();
    showOnly('vaultGate');
    window.dispatchEvent(new CustomEvent('cyberdeckVaultLocked'));
    $('#setupCard').hidden = true;
    $('#unlockCard').hidden = false;
    $('#unlockPassword').value = '';
    $('#unlockMessage').textContent = '';
    $('#gateStateBadge span').textContent = tr('locked');
    api('/status').then(status => {
      state.status = status;
      fillLockedCounts(status.counts || {});
    }).catch(() => {});
  }

  async function showUnlocked(expiresIn) {
    state.expiresIn = Number(expiresIn || state.timeout || 600);
    state.timeout = Number(state.status?.session_timeout || state.timeout || 600);
    showOnly('vaultApp');
    window.dispatchEvent(new CustomEvent('cyberdeckVaultUnlocked'));
    $('#sessionTimeoutSelect').value = String(state.timeout);
    $('#sessionTimeoutLabel').textContent = durationLabel(state.timeout);
    await loadData();
    setSection('overview');
    startSessionTimer();
  }

  function fillLockedCounts(counts) {
    $('#lockedPasswordCount').textContent = counts.passwords || 0;
    $('#lockedNoteCount').textContent = counts.notes || 0;
    $('#lockedFileCount').textContent = counts.files || 0;
  }

  async function loadData() {
    const [itemsResult, filesResult] = await Promise.all([api('/items'), api('/files')]);
    state.items = itemsResult.items || [];
    state.files = filesResult.files || [];
    renderAll();
  }

  function renderAll() {
    if ($('#vaultApp')?.hidden !== false) return;
    updateCounts();
    renderRecent();
    renderPasswords();
    renderNotes();
    renderDocuments();
  }

  function updateCounts() {
    const passwords = state.items.filter(item => item.kind === 'password').length;
    const notes = state.items.filter(item => item.kind === 'note').length;
    const files = state.files.length;
    const total = passwords + notes + files;
    const values = {
      navAllCount: total,
      navPasswordCount: passwords,
      navNoteCount: notes,
      navFileCount: files,
      overviewPasswordCount: passwords,
      overviewNoteCount: notes,
      overviewFileCount: files,
    };
    Object.entries(values).forEach(([id, value]) => { const el = document.getElementById(id); if (el) el.textContent = String(value); });
  }

  function matches(item) {
    const query = state.search.trim().toLowerCase();
    if (!query) return true;
    return [item.title, item.username, item.url, item.tags, item.preview, item.name, item.notes, item.mime]
      .filter(Boolean).join(' ').toLowerCase().includes(query);
  }

  function renderRecent() {
    const target = $('#recentList');
    if (!target) return;
    target.replaceChildren();
    const combined = [
      ...state.items.map(item => ({ ...item, type: item.kind, name: item.title })),
      ...state.files.map(file => ({ ...file, type: 'file', title: file.name }))
    ].sort((a, b) => Number(b.updated) - Number(a.updated)).slice(0, 6);
    if (!combined.length) {
      const empty = document.createElement('p'); empty.className = 'vault-muted'; empty.textContent = tr('emptyRecent'); target.append(empty); return;
    }
    combined.forEach(item => {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'vault-compact-item';
      const icon = document.createElement('span'); icon.className = `vault-card-icon ${item.type === 'password' ? 'vault-key-icon' : item.type === 'note' ? 'vault-note-icon' : 'vault-doc-icon'}`;
      const copy = document.createElement('div'); const title = document.createElement('strong'); title.textContent = item.title || item.name || tr('untitled');
      const sub = document.createElement('small'); sub.textContent = item.type === 'password' ? (item.username || tr('passwordEntry')) : item.type === 'note' ? tr('secureNote') : formatBytes(item.size || 0);
      copy.append(title, sub);
      const time = document.createElement('time'); time.textContent = formatDate(item.updated);
      button.append(icon, copy, time);
      button.addEventListener('click', () => item.type === 'file' ? openDocument(item.id) : openItem(item.id));
      target.append(button);
    });
  }

  function renderPasswords() {
    const list = $('#passwordList'); const empty = $('#passwordEmpty'); if (!list || !empty) return;
    list.replaceChildren();
    const items = state.items.filter(item => item.kind === 'password' && matches(item));
    empty.hidden = items.length !== 0;
    items.forEach(item => list.append(passwordCard(item)));
    if (!items.length && state.search) renderNoResults(list);
  }

  function passwordCard(item) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'vault-card';
    const top = document.createElement('div'); top.className = 'vault-card-top';
    const icon = document.createElement('span'); icon.className = 'vault-card-icon vault-key-icon'; top.append(icon);
    if (item.favorite) { const star = document.createElement('span'); star.className = 'vault-card-favorite'; star.textContent = '★'; top.append(star); }
    const title = document.createElement('h3'); title.textContent = item.title || tr('untitled');
    const username = document.createElement('p'); username.textContent = item.username || item.url || tr('passwordEntry');
    const footer = document.createElement('div'); footer.className = 'vault-card-footer';
    const tag = document.createElement('span'); tag.className = 'vault-card-tag'; tag.textContent = item.tags || tr('passwordEntry');
    const time = document.createElement('time'); time.textContent = formatDate(item.updated); footer.append(tag, time);
    button.append(top, title, username, footer); button.addEventListener('click', () => openItem(item.id)); return button;
  }

  function renderNotes() {
    const list = $('#noteList'); const empty = $('#noteEmpty'); if (!list || !empty) return;
    list.replaceChildren();
    const items = state.items.filter(item => item.kind === 'note' && matches(item));
    empty.hidden = items.length !== 0;
    items.forEach(item => {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'vault-card';
      const top = document.createElement('div'); top.className = 'vault-card-top'; const icon = document.createElement('span'); icon.className = 'vault-card-icon vault-note-icon'; top.append(icon);
      if (item.favorite) { const star = document.createElement('span'); star.className = 'vault-card-favorite'; star.textContent = '★'; top.append(star); }
      const title = document.createElement('h3'); title.textContent = item.title || tr('untitled'); const preview = document.createElement('p'); preview.textContent = item.preview || tr('secureNote');
      const footer = document.createElement('div'); footer.className = 'vault-card-footer'; const tag = document.createElement('span'); tag.className = 'vault-card-tag'; tag.textContent = item.tags || tr('secureNote'); const time = document.createElement('time'); time.textContent = formatDate(item.updated); footer.append(tag, time);
      button.append(top, title, preview, footer); button.addEventListener('click', () => openItem(item.id)); list.append(button);
    });
    if (!items.length && state.search) renderNoResults(list);
  }

  function renderDocuments() {
    const list = $('#documentList'); const empty = $('#documentEmpty'); if (!list || !empty) return;
    list.replaceChildren();
    const files = state.files.filter(matches);
    empty.hidden = files.length !== 0;
    files.forEach(file => {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'vault-card';
      const preview = document.createElement('div'); preview.className = 'vault-document-card-preview'; const type = document.createElement('span'); type.className = 'vault-file-type'; type.textContent = file.mime === 'application/pdf' ? 'PDF' : 'IMAGE'; preview.append(type);
      const title = document.createElement('h3'); title.textContent = file.name || tr('document'); const meta = document.createElement('p'); meta.textContent = `${formatBytes(file.size || 0)}${file.tags ? ' · ' + file.tags : ''}`;
      const footer = document.createElement('div'); footer.className = 'vault-card-footer'; const tag = document.createElement('span'); tag.className = 'vault-card-tag'; tag.textContent = file.notes || tr('encryptedDocument'); const time = document.createElement('time'); time.textContent = formatDate(file.updated); footer.append(tag, time);
      button.append(preview, title, meta, footer); button.addEventListener('click', () => openDocument(file.id)); list.append(button);
    });
    if (!files.length && state.search) renderNoResults(list);
  }

  function renderNoResults(target) {
    const el = document.createElement('p'); el.className = 'vault-muted'; el.textContent = tr('noResults'); target.append(el);
  }

  function setSection(section) {
    if (!SECTION_META[section]) section = 'overview';
    state.section = section;
    $$('.vault-nav button').forEach(button => button.classList.toggle('active', button.dataset.section === section));
    $$('.vault-section').forEach(panel => panel.classList.toggle('active', panel.dataset.vaultSection === section));
    updateWorkspaceTitles();
    $('#vaultWorkspaceScroll')?.scrollTo({ top: 0, behavior: 'instant' });
  }

  function updateWorkspaceTitles() {
    const meta = SECTION_META[state.section] || SECTION_META.overview;
    if ($('#workspaceKicker')) $('#workspaceKicker').textContent = tr(meta[0]);
    if ($('#workspaceTitle')) $('#workspaceTitle').textContent = tr(meta[1]);
  }

  async function openItem(id) {
    try {
      const result = await api(`/items/${encodeURIComponent(id)}`);
      const item = result.item;
      fillItemModal(item.kind, item);
      showModal('itemModal');
    } catch (error) { toast(error.message, 'error'); }
  }

  function newItem(kind, generated = '') {
    fillItemModal(kind, null);
    if (kind === 'password' && generated) $('#itemPassword').value = generated;
    showModal('itemModal');
    setTimeout(() => $('#itemTitle')?.focus(), 60);
  }

  function fillItemModal(kind, item) {
    const payload = item?.payload || {};
    $('#itemId').value = item?.id || '';
    $('#itemKind').value = kind;
    $('#itemModalKicker').textContent = kind === 'password' ? tr('passwordEntry').toUpperCase() : tr('secureNote').toUpperCase();
    $('#itemModalTitle').textContent = item ? (payload.title || tr('untitled')) : (kind === 'password' ? tr('newPassword') : tr('newNote'));
    $('#itemTitle').value = payload.title || '';
    $('#itemTags').value = payload.tags || '';
    $('#itemFavorite').checked = Boolean(payload.favorite);
    $('#passwordFields').hidden = kind !== 'password';
    $('#noteFields').hidden = kind !== 'note';
    $('#itemUsername').value = payload.username || '';
    $('#itemUrl').value = payload.url || '';
    $('#itemPassword').value = payload.password || '';
    $('#itemPassword').type = 'password';
    $('#itemPasswordNotes').value = payload.notes || '';
    $('#itemNoteBody').value = payload.body || '';
    $('#deleteItem').hidden = !item;
  }

  async function saveItem(event) {
    event.preventDefault();
    const id = $('#itemId').value;
    const kind = $('#itemKind').value;
    const payload = { title: $('#itemTitle').value.trim(), tags: $('#itemTags').value.trim(), favorite: $('#itemFavorite').checked };
    if (kind === 'password') Object.assign(payload, { username: $('#itemUsername').value, url: $('#itemUrl').value, password: $('#itemPassword').value, notes: $('#itemPasswordNotes').value });
    else Object.assign(payload, { body: $('#itemNoteBody').value });
    try {
      if (id) await api(`/items/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify({ kind, payload }) });
      else await api('/items', { method: 'POST', body: JSON.stringify({ kind, payload }) });
      closeModal('itemModal'); await loadData(); toast(tr('saved'), 'success');
    } catch (error) { toast(error.message, 'error'); }
  }

  async function deleteCurrentItem() {
    const id = $('#itemId').value; if (!id) return;
    const accepted = await confirmAction(tr('confirmDeleteTitle'), tr('confirmDeleteText'));
    if (!accepted) return;
    try { await api(`/items/${encodeURIComponent(id)}`, { method: 'DELETE' }); closeModal('itemModal'); await loadData(); toast(tr('deleted'), 'success'); } catch (error) { toast(error.message, 'error'); }
  }

  async function handleFile(file) {
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) { toast(tr('fileTooLarge'), 'error'); return; }
    if (!['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(file.type)) { toast(tr('unsupportedFile'), 'error'); return; }
    try {
      toast(tr('loading'));
      const data = await fileToBase64(file);
      await api('/files', { method: 'POST', body: JSON.stringify({ name: file.name, mime: file.type, data, notes: '', tags: '' }) });
      await loadData(); setSection('documents'); toast(tr('uploadComplete'), 'success');
    } catch (error) { toast(error.code === 'invalid_file_signature' ? tr('invalidFileSignature') : error.message, 'error'); }
  }

  async function openDocument(id) {
    const file = state.files.find(entry => entry.id === id); if (!file) return;
    try {
      revokeDocumentBlob();
      const blob = await api(`/files/${encodeURIComponent(id)}/content`, { binary: true });
      state.currentDocument = file;
      state.currentDocumentBlob = URL.createObjectURL(blob);
      $('#documentModalTitle').textContent = file.name;
      $('#documentNotes').value = file.notes || '';
      $('#documentTags').value = file.tags || '';
      const viewer = $('#documentViewer'); viewer.replaceChildren();
      if (file.mime === 'application/pdf') {
        const frame = document.createElement('iframe'); frame.src = state.currentDocumentBlob; frame.title = file.name; viewer.append(frame);
      } else {
        const image = document.createElement('img'); image.src = state.currentDocumentBlob; image.alt = file.name; viewer.append(image);
      }
      showModal('documentModal');
    } catch (error) { toast(error.message, 'error'); }
  }

  function revokeDocumentBlob() {
    if (state.currentDocumentBlob) URL.revokeObjectURL(state.currentDocumentBlob);
    state.currentDocumentBlob = null;
  }

  async function saveDocumentMetadata() {
    const file = state.currentDocument; if (!file) return;
    try {
      await api(`/files/${encodeURIComponent(file.id)}`, { method: 'PUT', body: JSON.stringify({ notes: $('#documentNotes').value, tags: $('#documentTags').value, favorite: file.favorite }) });
      closeModal('documentModal'); await loadData(); toast(tr('saved'), 'success');
    } catch (error) { toast(error.message, 'error'); }
  }

  async function deleteCurrentDocument() {
    const file = state.currentDocument; if (!file) return;
    const accepted = await confirmAction(tr('confirmDocumentDelete'), tr('confirmDeleteText'));
    if (!accepted) return;
    try { await api(`/files/${encodeURIComponent(file.id)}`, { method: 'DELETE' }); closeModal('documentModal'); await loadData(); toast(tr('deleted'), 'success'); } catch (error) { toast(error.message, 'error'); }
  }

  function downloadCurrentDocument() {
    if (!state.currentDocument || !state.currentDocumentBlob) return;
    const anchor = document.createElement('a'); anchor.href = state.currentDocumentBlob; anchor.download = state.currentDocument.name; document.body.append(anchor); anchor.click(); anchor.remove();
  }

  async function downloadBackup() {
    try {
      const blob = await api('/backup', { binary: true });
      const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = `cyberdeck-vault-backup-${timestampName()}.zip`; document.body.append(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000); toast(tr('backupStarted'), 'success');
    } catch (error) { toast(error.message, 'error'); }
  }

  async function saveTimeout() {
    const seconds = Number($('#sessionTimeoutSelect').value || 600);
    try {
      const result = await api('/settings', { method: 'PUT', body: JSON.stringify({ session_timeout: seconds }) });
      state.timeout = result.session_timeout; state.expiresIn = result.session_timeout; $('#sessionTimeoutLabel').textContent = durationLabel(state.timeout); toast(tr('timeoutSaved'), 'success');
    } catch (error) { toast(error.message, 'error'); }
  }

  function generatePassword() {
    const length = Number($('#generatorLength')?.value || 24);
    const pools = [];
    if ($('#genUpper')?.checked !== false) pools.push('ABCDEFGHJKLMNPQRSTUVWXYZ');
    if ($('#genLower')?.checked !== false) pools.push('abcdefghijkmnopqrstuvwxyz');
    if ($('#genNumbers')?.checked !== false) pools.push('23456789');
    if ($('#genSymbols')?.checked !== false) pools.push('!@#$%^&*()-_=+[]{}:,.?');
    if (!pools.length) pools.push('abcdefghijkmnopqrstuvwxyz23456789');
    const all = pools.join('');
    const chars = pools.map(pool => secureChoice(pool));
    while (chars.length < length) chars.push(secureChoice(all));
    secureShuffle(chars);
    const value = chars.slice(0, length).join('');
    if ($('#generatedPassword')) $('#generatedPassword').value = value;
    if ($('#generatorLengthValue')) $('#generatorLengthValue').textContent = String(length);
    return value;
  }

  function secureChoice(pool) {
    const limit = Math.floor(256 / pool.length) * pool.length;
    const array = new Uint8Array(1);
    do { crypto.getRandomValues(array); } while (array[0] >= limit);
    return pool[array[0] % pool.length];
  }

  function secureShuffle(array) {
    for (let i = array.length - 1; i > 0; i -= 1) {
      const bytes = new Uint32Array(1); crypto.getRandomValues(bytes); const j = bytes[0] % (i + 1); [array[i], array[j]] = [array[j], array[i]];
    }
  }

  function setClipboardStatus(key, type = '') {
    const el = $('#clipboardStatus');
    if (!el) return;
    el.textContent = tr(key);
    el.dataset.state = type;
  }

  function clearClipboardSchedule(resetText = true) {
    if (state.clipboardTimer) window.clearTimeout(state.clipboardTimer);
    state.clipboardTimer = 0;
    state.clipboardValue = '';
    if (resetText) setClipboardStatus('clipboardIdle', 'idle');
  }

  async function copyText(value) {
    clearClipboardSchedule(false);
    try {
      await navigator.clipboard.writeText(value);
      state.clipboardValue = value;
      setClipboardStatus('clipboardScheduled', 'scheduled');
      toast(tr('copied'), 'success');
      state.clipboardTimer = window.setTimeout(async () => {
        const expected = state.clipboardValue;
        state.clipboardTimer = 0;
        state.clipboardValue = '';
        try {
          const current = await navigator.clipboard.readText();
          if (current === expected) {
            await navigator.clipboard.writeText('');
            setClipboardStatus('clipboardCleared', 'cleared');
          } else {
            setClipboardStatus('clipboardChanged', 'changed');
          }
        } catch (_) {
          setClipboardStatus('clipboardUnverified', 'warning');
        }
      }, 30000);
    } catch (_) {
      const area = document.createElement('textarea'); area.value = value; area.style.position = 'fixed'; area.style.opacity = '0'; document.body.append(area); area.select(); document.execCommand('copy'); area.remove();
      setClipboardStatus('clipboardUnverified', 'warning');
      toast(tr('copied'), 'success');
    }
  }

  function startSessionTimer() {
    stopSessionTimer();
    updateSessionMeter();
    state.sessionTimer = window.setInterval(() => {
      state.expiresIn -= 1;
      updateSessionMeter();
      if (state.expiresIn <= 0) handleSessionLoss('session_expired');
    }, 1000);
  }

  function stopSessionTimer() { if (state.sessionTimer) window.clearInterval(state.sessionTimer); state.sessionTimer = 0; }
  function updateSessionMeter() {
    const seconds = Math.max(0, state.expiresIn); const minutes = Math.floor(seconds / 60); const rest = seconds % 60;
    if ($('#sessionCountdown')) $('#sessionCountdown').textContent = `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
    if ($('#sessionMeter')) $('#sessionMeter').style.width = `${Math.max(0, Math.min(100, (seconds / Math.max(1, state.timeout)) * 100))}%`;
  }

  function handleSessionLoss(code) {
    if (!state.token) return;
    showLocked();
    toast(code === 'session_expired' ? tr('sessionExpired') : tr('lockedNow'), 'error');
  }

  async function lockVault() {
    const token = state.token;
    state.token = '';
    try { if (token) await fetch(API + '/lock', { method: 'POST', headers: { 'X-Vault-Session': token }, keepalive: true }); } catch (_) {}
    showLocked(); toast(tr('lockedNow'), 'success');
  }

  function showModal(id) { const modal = document.getElementById(id); if (!modal) return; modal.hidden = false; document.body.classList.add('vault-modal-open'); }
  function closeModal(id) { const modal = document.getElementById(id); if (!modal) return; modal.hidden = true; if (id === 'documentModal') { revokeDocumentBlob(); state.currentDocument = null; } if (!$$('.vault-modal-backdrop:not([hidden]),.vault-confirm:not([hidden])').length) document.body.classList.remove('vault-modal-open'); }

  function confirmAction(title, text) {
    $('#confirmTitle').textContent = title; $('#confirmText').textContent = text; $('#confirmDialog').hidden = false; document.body.classList.add('vault-modal-open');
    return new Promise(resolve => { state.confirmResolve = resolve; });
  }
  function finishConfirm(value) { $('#confirmDialog').hidden = true; document.body.classList.remove('vault-modal-open'); const resolve = state.confirmResolve; state.confirmResolve = null; if (resolve) resolve(value); }

  function toast(message, type = '') {
    const stack = $('#vaultToasts'); if (!stack) return; const el = document.createElement('div'); el.className = `vault-toast ${type}`.trim(); el.textContent = message; stack.append(el); setTimeout(() => el.remove(), 4200);
  }

  function durationLabel(seconds) { return ({ 300: tr('fiveMinutes'), 600: tr('tenMinutes'), 900: tr('fifteenMinutes'), 1800: tr('thirtyMinutes'), 3600: tr('sixtyMinutes') })[Number(seconds)] || `${Math.round(seconds / 60)} min`; }
  function formatDate(value) { try { return new Date(Number(value) * 1000).toLocaleDateString(lang() === 'de' ? 'de-DE' : 'en-GB', { day: '2-digit', month: 'short' }); } catch (_) { return '--'; } }
  function formatBytes(value) { const bytes = Number(value || 0); if (bytes < 1024) return `${bytes} B`; if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`; return `${(bytes / 1024 ** 2).toFixed(1)} MB`; }
  function timestampName() { const date = new Date(); return date.toISOString().replace(/[:T]/g, '-').replace(/\..+/, ''); }
  function fileToBase64(file) { return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1] || ''); reader.onerror = () => reject(reader.error || new Error('File read failed')); reader.readAsDataURL(file); }); }

  function bindEvents() {
    if (eventsBound) return;
    eventsBound = true;
    window.addEventListener('cyberdeckLanguageChanged', applyLanguage);
    $('#retryApi')?.addEventListener('click', initialize);
    $('#setupPassword')?.addEventListener('input', event => {
      const length = event.target.value.length; const width = Math.min(100, (length / 24) * 100); const bar = $('#setupStrength'); bar.style.width = `${width}%`; bar.style.background = length >= 20 ? 'var(--vault-accent)' : length >= 14 ? 'var(--vault-warn)' : 'var(--vault-danger)';
    });
    $$('[data-toggle-password]').forEach(button => button.addEventListener('click', () => { const input = document.getElementById(button.dataset.togglePassword); if (input) input.type = input.type === 'password' ? 'text' : 'password'; }));
    $('#setupForm')?.addEventListener('submit', async event => {
      event.preventDefault(); const message = $('#setupMessage'); message.textContent = '';
      try {
        const result = await api('/setup', { method: 'POST', body: JSON.stringify({ password: $('#setupPassword').value, confirm: $('#setupConfirm').value, timeout: Number($('#setupTimeout').value) }) });
        state.token = result.token; state.timeout = Number($('#setupTimeout').value); state.status = { ...(state.status || {}), initialized: true, session_timeout: state.timeout }; message.classList.add('success'); message.textContent = tr('setupComplete'); await showUnlocked(result.expires_in); toast(tr('setupComplete'), 'success');
      } catch (error) { message.classList.remove('success'); message.textContent = error.message; }
    });
    $('#unlockForm')?.addEventListener('submit', async event => {
      event.preventDefault(); const message = $('#unlockMessage'); message.textContent = '';
      try {
        const result = await api('/unlock', { method: 'POST', body: JSON.stringify({ password: $('#unlockPassword').value }) }); state.token = result.token; state.timeout = state.status?.session_timeout || 600; await showUnlocked(result.expires_in);
      } catch (error) { message.textContent = error.message || tr('unlockFailed'); }
    });
    $$('.vault-nav button').forEach(button => button.addEventListener('click', () => setSection(button.dataset.section)));
    $$('[data-open-section]').forEach(button => button.addEventListener('click', () => setSection(button.dataset.openSection)));
    $$('[data-action="new-password"]').forEach(button => button.addEventListener('click', () => newItem('password')));
    $$('[data-action="new-note"]').forEach(button => button.addEventListener('click', () => newItem('note')));
    $('#itemForm')?.addEventListener('submit', saveItem);
    $('#deleteItem')?.addEventListener('click', deleteCurrentItem);
    $$('[data-close-modal]').forEach(button => button.addEventListener('click', () => closeModal(button.dataset.closeModal)));
    $$('.vault-modal-backdrop').forEach(backdrop => backdrop.addEventListener('mousedown', event => { if (event.target === backdrop) closeModal(backdrop.id); }));
    $('#confirmCancel')?.addEventListener('click', () => finishConfirm(false)); $('#confirmAccept')?.addEventListener('click', () => finishConfirm(true));
    $('#vaultSearch')?.addEventListener('input', event => { state.search = event.target.value; $('#clearSearch').hidden = !state.search; renderAll(); });
    $('#clearSearch')?.addEventListener('click', () => { state.search = ''; $('#vaultSearch').value = ''; $('#clearSearch').hidden = true; renderAll(); $('#vaultSearch').focus(); });
    $('#documentInput')?.addEventListener('change', event => { handleFile(event.target.files?.[0]); event.target.value = ''; });
    $('#documentDropInput')?.addEventListener('change', event => { handleFile(event.target.files?.[0]); event.target.value = ''; });
    const dropzone = $('#documentDropzone');
    dropzone?.addEventListener('click', () => $('#documentDropInput').click());
    ['dragenter', 'dragover'].forEach(type => dropzone?.addEventListener(type, event => { event.preventDefault(); dropzone.classList.add('dragover'); }));
    ['dragleave', 'drop'].forEach(type => dropzone?.addEventListener(type, event => { event.preventDefault(); dropzone.classList.remove('dragover'); if (type === 'drop') handleFile(event.dataTransfer?.files?.[0]); }));
    $('#saveDocumentMeta')?.addEventListener('click', saveDocumentMetadata); $('#deleteDocument')?.addEventListener('click', deleteCurrentDocument); $('#downloadDocument')?.addEventListener('click', downloadCurrentDocument);
    $('#downloadBackup')?.addEventListener('click', downloadBackup); $('#saveSessionTimeout')?.addEventListener('click', saveTimeout);
    ['sidebarLock', 'securityLock'].forEach(id => document.getElementById(id)?.addEventListener('click', lockVault));
    $('#generatorLength')?.addEventListener('input', generatePassword); ['genUpper', 'genLower', 'genNumbers', 'genSymbols'].forEach(id => document.getElementById(id)?.addEventListener('change', generatePassword));
    $('#generatePassword')?.addEventListener('click', generatePassword); $('#copyGenerated')?.addEventListener('click', () => copyText($('#generatedPassword').value)); $('#useGenerated')?.addEventListener('click', () => newItem('password', $('#generatedPassword').value)); $('#generateIntoItem')?.addEventListener('click', () => { $('#itemPassword').value = generatePassword(); });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        const open = $$('.vault-modal-backdrop:not([hidden])').at(-1); if (open) { closeModal(open.id); return; }
        if (!$('#confirmDialog').hidden) { finishConfirm(false); return; }
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f' && !$('#vaultApp').hidden) { event.preventDefault(); $('#vaultSearch').focus(); }
    });
    window.addEventListener('pagehide', () => {
      const token = state.token; if (!token) return; state.token = '';
      try { fetch(API + '/lock', { method: 'POST', headers: { 'X-Vault-Session': token }, keepalive: true }); } catch (_) {}
    });
  }

  window.CyberdeckVault = Object.freeze({
    api,
    getToken: () => state.token,
    isUnlocked: () => Boolean(state.token),
    reload: loadData,
    showLocked,
    setSection,
    toast,
    tr,
    language: lang,
    formatBytes,
  });

  // Reserve space for status messages inside an open dialog instead of covering its actions.
  function placeDialogToasts() {
    const stack = $('#vaultToasts');
    if (!stack) return;
    const confirm = document.querySelector('#confirmDialog:not([hidden]) > section');
    const modal = confirm || document.querySelector('.vault-modal-backdrop:not([hidden]) > .vault-modal');
    const target = modal || document.body;
    if (stack.parentElement !== target) target.append(stack);
    stack.classList.toggle('vault-dialog-toasts', Boolean(modal));
  }
  for (const layer of document.querySelectorAll('.vault-modal-backdrop, #confirmDialog')) {
    new MutationObserver(placeDialogToasts).observe(layer, {attributes:true, attributeFilter:['hidden']});
  }
  placeDialogToasts();

  initialize();
})();
