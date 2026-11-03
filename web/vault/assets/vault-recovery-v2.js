/* CYBERDECK_RELEASE7B_VAULT_RECOVERY_V1 */
(() => {
  'use strict';

  const core = window.CyberdeckVault;
  if (!core) return;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const state = {
    token: '',
    preview: null,
    file: null,
    busy: false,
  };

  const I18N = {
    en: {
      recoveryKicker: 'Recovery', restoreTitle: 'Inspect or restore a backup', restoreText: 'Validate an encrypted backup in a clean temporary workspace before merging it or replacing this vault.', openRecovery: 'Open recovery workflow', restoreAdvice: 'Nothing is changed until the inspected preview is confirmed.',
      integrityKicker: 'Integrity', integrityTitle: 'Verify encrypted storage', notChecked: 'Not checked', integrityText: 'Authenticate every encrypted record and document, check SQLite, and detect missing or orphaned blobs.', runIntegrity: 'Run integrity check', notRun: 'No integrity check has been run in this session.', backupFormat: 'Backup format', recordEncryption: 'Records', keyDerivation: 'Key derivation',
      recoveryModalTitle: 'Encrypted backup recovery', selectBackup: 'Select encrypted backup', selectBackupHelp: 'ZIP backups up to 512 MB are staged privately on this Pi.', noFile: 'No backup selected', chooseFile: 'Choose file', backupPassphrase: 'Backup master passphrase', inspectBackup: 'Inspect and run restore drill', waitingForBackup: 'Select a backup and enter its passphrase.', uploading: 'Uploading encrypted backup…', inspecting: 'Restoring into a clean temporary workspace and authenticating encrypted contents…',
      verifiedPreview: 'Verified preview', verifiedPreviewHelp: 'The archive was restored into a clean temporary workspace and every encrypted record was authenticated.', formatVersion: 'Format', passwordCount: 'Passwords', noteCount: 'Notes', documentCount: 'Documents', archiveSize: 'Archive', restoreDrill: 'Restore drill', passed: 'Passed',
      chooseAction: 'Choose recovery action', chooseActionHelp: 'Merge is safest. Replace creates an encrypted pre-restore backup and then locks the vault.', mergeTitle: 'Merge into this vault', mergeText: 'Imported data is re-encrypted with the current vault key.', replaceTitle: 'Replace this vault', replaceText: 'Use the backup exactly as it was and unlock afterward with the backup passphrase.', collisionPolicy: 'When an item ID already exists', keepBoth: 'Keep both', skipImported: 'Skip imported copy', replaceExisting: 'Replace existing copy', typeReplace: 'Type REPLACE to confirm', cancel: 'Cancel', applyRecovery: 'Apply recovery',
      verifiedReady: 'Backup verified. Choose merge or replace.', applyingMerge: 'Merging verified backup…', applyingReplace: 'Creating a pre-restore backup and replacing the vault…', mergeDone: 'Backup merged successfully.', replaceDone: 'Vault replaced. Unlock with the backup passphrase.', recoveryCancelled: 'Recovery session cleared.', selectFirst: 'Choose a backup ZIP first.', enterPassphrase: 'Enter the backup master passphrase.', inspectFirst: 'Inspect the backup before applying it.', confirmReplace: 'Type REPLACE to confirm full replacement.',
      integrityWorking: 'Checking every encrypted record and document…', integrityPassed: 'Integrity verified', integrityFailed: 'Integrity check failed', integritySummary: '{passwords} passwords · {notes} notes · {documents} documents · {duration} ms',
      securityUnavailable: 'Security format details are unavailable.',
    },
    de: {
      recoveryKicker: 'Wiederherstellung', restoreTitle: 'Backup prüfen oder wiederherstellen', restoreText: 'Prüfe ein verschlüsseltes Backup in einer sauberen temporären Umgebung, bevor es zusammengeführt oder der Tresor ersetzt wird.', openRecovery: 'Wiederherstellung öffnen', restoreAdvice: 'Bis zur Bestätigung der geprüften Vorschau wird nichts geändert.',
      integrityKicker: 'Integrität', integrityTitle: 'Verschlüsselten Speicher prüfen', notChecked: 'Nicht geprüft', integrityText: 'Authentifiziert jeden verschlüsselten Eintrag und jedes Dokument, prüft SQLite und erkennt fehlende oder verwaiste Blobs.', runIntegrity: 'Integrität prüfen', notRun: 'In dieser Sitzung wurde noch keine Integritätsprüfung ausgeführt.', backupFormat: 'Backup-Format', recordEncryption: 'Einträge', keyDerivation: 'Schlüsselableitung',
      recoveryModalTitle: 'Verschlüsselte Backup-Wiederherstellung', selectBackup: 'Verschlüsseltes Backup auswählen', selectBackupHelp: 'ZIP-Backups bis 512 MB werden privat auf diesem Pi zwischengespeichert.', noFile: 'Kein Backup ausgewählt', chooseFile: 'Datei wählen', backupPassphrase: 'Master-Passphrase des Backups', inspectBackup: 'Prüfen und Wiederherstellungstest ausführen', waitingForBackup: 'Wähle ein Backup und gib dessen Passphrase ein.', uploading: 'Verschlüsseltes Backup wird hochgeladen …', inspecting: 'Wiederherstellung in einer sauberen temporären Umgebung und Authentifizierung der verschlüsselten Inhalte …',
      verifiedPreview: 'Geprüfte Vorschau', verifiedPreviewHelp: 'Das Archiv wurde in einer sauberen temporären Umgebung wiederhergestellt und jeder verschlüsselte Eintrag wurde authentifiziert.', formatVersion: 'Format', passwordCount: 'Passwörter', noteCount: 'Notizen', documentCount: 'Dokumente', archiveSize: 'Archiv', restoreDrill: 'Wiederherstellungstest', passed: 'Bestanden',
      chooseAction: 'Wiederherstellungsaktion wählen', chooseActionHelp: 'Zusammenführen ist am sichersten. Ersetzen erstellt zuerst ein verschlüsseltes Backup und sperrt danach den Tresor.', mergeTitle: 'In diesen Tresor zusammenführen', mergeText: 'Importierte Daten werden mit dem aktuellen Tresorschlüssel neu verschlüsselt.', replaceTitle: 'Diesen Tresor ersetzen', replaceText: 'Verwendet das Backup exakt wie gespeichert; danach mit dessen Passphrase entsperren.', collisionPolicy: 'Wenn eine Eintrags-ID bereits existiert', keepBoth: 'Beide behalten', skipImported: 'Importierte Kopie überspringen', replaceExisting: 'Vorhandene Kopie ersetzen', typeReplace: 'Zur Bestätigung REPLACE eingeben', cancel: 'Abbrechen', applyRecovery: 'Wiederherstellung anwenden',
      verifiedReady: 'Backup geprüft. Wähle Zusammenführen oder Ersetzen.', applyingMerge: 'Geprüftes Backup wird zusammengeführt …', applyingReplace: 'Vorab-Backup wird erstellt und der Tresor ersetzt …', mergeDone: 'Backup erfolgreich zusammengeführt.', replaceDone: 'Tresor ersetzt. Mit der Backup-Passphrase entsperren.', recoveryCancelled: 'Wiederherstellungssitzung gelöscht.', selectFirst: 'Wähle zuerst ein Backup-ZIP.', enterPassphrase: 'Gib die Master-Passphrase des Backups ein.', inspectFirst: 'Prüfe das Backup vor der Anwendung.', confirmReplace: 'Gib REPLACE ein, um den vollständigen Ersatz zu bestätigen.',
      integrityWorking: 'Jeder verschlüsselte Eintrag und jedes Dokument wird geprüft …', integrityPassed: 'Integrität bestätigt', integrityFailed: 'Integritätsprüfung fehlgeschlagen', integritySummary: '{passwords} Passwörter · {notes} Notizen · {documents} Dokumente · {duration} ms',
      securityUnavailable: 'Details zum Sicherheitsformat sind nicht verfügbar.',
    },
  };

  function lang() {
    return core.language() === 'de' ? 'de' : 'en';
  }

  function tr(key) {
    return I18N[lang()]?.[key] || I18N.en[key] || key;
  }

  function applyLanguage() {
    $$('[data-recovery-i18n]').forEach(element => {
      const value = tr(element.dataset.recoveryI18n);
      if (value) element.textContent = value;
    });
    if (!state.file) $('#recoveryFileName').textContent = tr('noFile');
  }

  function setBusy(value) {
    state.busy = Boolean(value);
    $('#inspectRecovery').disabled = state.busy;
    $('#applyRecovery').disabled = state.busy || !state.preview;
    $('#cancelRecovery').disabled = state.busy;
    $('#closeRecovery').disabled = state.busy;
  }

  function setRecoveryStatus(message, stateName = 'idle') {
    const element = $('#recoveryStatus');
    element.textContent = message;
    element.dataset.state = stateName;
  }

  function resetPreview() {
    state.preview = null;
    $('#recoveryPreview').hidden = true;
    $('#recoveryApplyStep').hidden = true;
    $('#applyRecovery').disabled = true;
    $('#replaceConfirmation').value = '';
    setRecoveryStatus(tr('waitingForBackup'), 'idle');
  }

  async function clearRecoveryToken() {
    const token = state.token;
    state.token = '';
    if (!token || !core.isUnlocked()) return;
    try {
      await core.api(`/recovery/${encodeURIComponent(token)}`, { method: 'DELETE' });
    } catch (_) {}
  }

  async function openRecovery() {
    if (!core.isUnlocked()) return;
    await clearRecoveryToken();
    state.file = null;
    $('#recoveryFile').value = '';
    $('#recoveryFileName').textContent = tr('noFile');
    $('#recoveryPassword').value = '';
    resetPreview();
    $('#recoveryModal').hidden = false;
    document.body.classList.add('vault-modal-open');
    $('#recoveryFile').focus();
  }

  async function closeRecovery(showToast = false) {
    if (state.busy) return;
    await clearRecoveryToken();
    $('#recoveryModal').hidden = true;
    document.body.classList.remove('vault-modal-open');
    state.preview = null;
    state.file = null;
    if (showToast) core.toast(tr('recoveryCancelled'));
  }

  function updateMode() {
    const mode = $('input[name="recoveryMode"]:checked')?.value || 'merge';
    const replacing = mode === 'replace';
    $('#collisionField').hidden = replacing;
    $('#replaceConfirmationField').hidden = !replacing;
  }

  function showPreview(preview) {
    state.preview = preview;
    $('#previewFormat').textContent = `v${preview.format_version}${preview.legacy_format ? ' (legacy)' : ''}`;
    $('#previewPasswords').textContent = String(preview.passwords || 0);
    $('#previewNotes').textContent = String(preview.notes || 0);
    $('#previewDocuments').textContent = String(preview.documents || 0);
    $('#previewSize').textContent = core.formatBytes(preview.archive_size || 0);
    $('#recoveryPreview').hidden = false;
    $('#recoveryApplyStep').hidden = false;
    setRecoveryStatus(tr('verifiedReady'), 'verified');
    updateMode();
  }

  async function inspectBackup() {
    if (state.busy) return;
    const file = state.file;
    const passwordInput = $('#recoveryPassword');
    const password = passwordInput.value;
    if (!file) {
      setRecoveryStatus(tr('selectFirst'), 'failed');
      return;
    }
    if (!password) {
      setRecoveryStatus(tr('enterPassphrase'), 'failed');
      passwordInput.focus();
      return;
    }
    if (file.size > 512 * 1024 * 1024) {
      setRecoveryStatus('Backup exceeds the 512 MB recovery limit.', 'failed');
      return;
    }
    setBusy(true);
    resetPreview();
    try {
      await clearRecoveryToken();
      setRecoveryStatus(tr('uploading'), 'working');
      const upload = await core.api('/recovery/upload', {
        method: 'POST',
        body: file,
        headers: { 'Content-Type': file.type || 'application/zip' },
      });
      state.token = upload.recovery_token;
      setRecoveryStatus(tr('inspecting'), 'working');
      const result = await core.api('/recovery/inspect', {
        method: 'POST',
        body: JSON.stringify({ recovery_token: state.token, password }),
      });
      passwordInput.value = '';
      showPreview(result.preview || {});
    } catch (error) {
      passwordInput.value = '';
      setRecoveryStatus(error.message || tr('integrityFailed'), 'failed');
      await clearRecoveryToken();
    } finally {
      setBusy(false);
    }
  }

  async function applyRecovery() {
    if (state.busy) return;
    if (!state.preview || !state.token) {
      setRecoveryStatus(tr('inspectFirst'), 'failed');
      return;
    }
    const mode = $('input[name="recoveryMode"]:checked')?.value || 'merge';
    const confirmation = $('#replaceConfirmation').value.trim();
    if (mode === 'replace' && confirmation !== 'REPLACE') {
      setRecoveryStatus(tr('confirmReplace'), 'failed');
      $('#replaceConfirmation').focus();
      return;
    }
    setBusy(true);
    setRecoveryStatus(mode === 'replace' ? tr('applyingReplace') : tr('applyingMerge'), 'working');
    try {
      const token = state.token;
      const result = await core.api('/recovery/apply', {
        method: 'POST',
        body: JSON.stringify({
          recovery_token: token,
          mode,
          collision: $('#recoveryCollision').value,
          confirmation,
        }),
      });
      state.token = '';
      state.preview = null;
      $('#recoveryModal').hidden = true;
      document.body.classList.remove('vault-modal-open');
      if (mode === 'replace') {
        core.showLocked();
        core.toast(tr('replaceDone'), 'success');
      } else {
        await core.reload();
        core.setSection('backup');
        const summary = result.result || {};
        const detail = `${tr('mergeDone')} ${Number(summary.items_imported || 0)} + ${Number(summary.documents_imported || 0)}`;
        core.toast(detail, 'success');
      }
    } catch (error) {
      setRecoveryStatus(error.message || tr('integrityFailed'), 'failed');
    } finally {
      setBusy(false);
    }
  }

  async function runIntegrity() {
    if (!core.isUnlocked()) return;
    const button = $('#runVaultIntegrity');
    const resultBox = $('#integrityResult');
    const badge = $('#integrityBadge span');
    button.disabled = true;
    resultBox.dataset.state = 'working';
    resultBox.textContent = tr('integrityWorking');
    badge.textContent = tr('notChecked');
    try {
      const response = await core.api('/integrity', { method: 'POST', body: '{}' });
      const result = response.integrity || {};
      const template = tr('integritySummary');
      resultBox.textContent = template
        .replace('{passwords}', String(result.passwords || 0))
        .replace('{notes}', String(result.notes || 0))
        .replace('{documents}', String(result.documents || 0))
        .replace('{duration}', String(result.duration_ms || 0));
      resultBox.dataset.state = 'verified';
      badge.textContent = tr('integrityPassed');
    } catch (error) {
      resultBox.textContent = error.message || tr('integrityFailed');
      resultBox.dataset.state = 'failed';
      badge.textContent = tr('integrityFailed');
    } finally {
      button.disabled = false;
    }
  }

  async function loadSecurityFormat() {
    if (!core.isUnlocked()) return;
    try {
      const response = await core.api('/security');
      $('#backupFormatValue').textContent = `v${response.backup_format_version || '--'}`;
      $('#recordEncryptionValue').textContent = response.algorithms?.record_encryption || 'AES-256-GCM';
      $('#keyDerivationValue').textContent = `${response.algorithms?.key_derivation || 'Argon2id'} + HKDF`;
    } catch (_) {
      $('#backupFormatValue').textContent = '--';
    }
  }

  function bind() {
    applyLanguage();
    $('#openRecovery')?.addEventListener('click', openRecovery);
    $('#closeRecovery')?.addEventListener('click', () => closeRecovery(true));
    $('#cancelRecovery')?.addEventListener('click', () => closeRecovery(true));
    $('#recoveryModal')?.addEventListener('mousedown', event => {
      if (event.target === $('#recoveryModal')) closeRecovery(true);
    });
    $('#recoveryFile')?.addEventListener('change', event => {
      state.file = event.target.files?.[0] || null;
      $('#recoveryFileName').textContent = state.file ? `${state.file.name} · ${core.formatBytes(state.file.size)}` : tr('noFile');
      resetPreview();
    });
    $('#toggleRecoveryPassword')?.addEventListener('click', () => {
      const input = $('#recoveryPassword');
      input.type = input.type === 'password' ? 'text' : 'password';
    });
    $('#inspectRecovery')?.addEventListener('click', inspectBackup);
    $('#applyRecovery')?.addEventListener('click', applyRecovery);
    $$('input[name="recoveryMode"]').forEach(input => input.addEventListener('change', updateMode));
    $('#runVaultIntegrity')?.addEventListener('click', runIntegrity);
    window.addEventListener('cyberdeckLanguageChanged', applyLanguage);
    window.addEventListener('cyberdeckVaultUnlocked', loadSecurityFormat);
    window.addEventListener('cyberdeckVaultLocked', () => {
      if (!$('#recoveryModal').hidden) {
        state.token = '';
        state.preview = null;
        $('#recoveryModal').hidden = true;
        document.body.classList.remove('vault-modal-open');
      }
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !$('#recoveryModal').hidden) {
        event.preventDefault();
        closeRecovery(true);
      }
    });
    if (core.isUnlocked()) loadSecurityFormat();
  }

  bind();
})();
