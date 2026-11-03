/* CYBERDECK_BACKUP_CENTER_V1 */
(() => {
  'use strict';
  const API = '/api/settings';
  const $ = id => document.getElementById(id);
  let csrf = '';
  let center = null;
  let poll = 0;
  let refreshPromise = null;
  let lastInspection = null;

  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const formatBytes = value => {
    const bytes = Number(value || 0);
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    const units = ['B','KB','MB','GB','TB'];
    const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
    const number = bytes / Math.pow(1024, index);
    return `${number >= 100 || index === 0 ? number.toFixed(0) : number.toFixed(1)} ${units[index]}`;
  };
  const relativeTime = value => {
    const date = new Date(value || 0);
    if (!Number.isFinite(date.getTime())) return 'unknown';
    const seconds = Math.max(0, Math.round((Date.now() - date.getTime()) / 1000));
    if (seconds < 60) return 'just now';
    if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
    if (seconds < 86400) return `${(seconds / 3600).toFixed(seconds < 7200 ? 1 : 0)} h ago`;
    return `${(seconds / 86400).toFixed(seconds < 172800 ? 1 : 0)} d ago`;
  };

  function log(message, outcome='') {
    const node = $('settingsLog');
    if (!node) return;
    const time = new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'});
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

  function busy(button, state, label='Working…') {
    if (!button) return;
    if (!button.dataset.backupDefaultHtml) button.dataset.backupDefaultHtml = button.innerHTML;
    button.disabled = state;
    button.classList.toggle('is-busy', state);
    button.setAttribute('aria-busy', state ? 'true' : 'false');
    if (state) button.textContent = label;
    else button.innerHTML = button.dataset.backupDefaultHtml;
  }

  async function auth() {
    const response = await fetch(`${API}/auth/status`, {credentials:'same-origin',cache:'no-store'});
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.authenticated) throw new Error(data.error || data.message || 'Settings must be unlocked first.');
    csrf = String(data.csrf_token || '');
    return data;
  }

  async function getCenter() {
    await auth();
    const response = await fetch(`${API}/backup-center`, {credentials:'same-origin',cache:'no-store'});
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok === false) throw new Error(data.error || 'Backup Center is unavailable.');
    return data;
  }

  async function action(name, payload={}) {
    await auth();
    const response = await fetch(`${API}/action`, {
      method:'POST',credentials:'same-origin',cache:'no-store',
      headers:{'Content-Type':'application/json','X-Cyberdeck-CSRF':csrf},
      body:JSON.stringify({action:name,...payload}),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok === false) {
      const error = new Error(data.error || data.message || `HTTP ${response.status}`);
      error.outcome = data.outcome || 'failed';
      throw error;
    }
    return data;
  }

  function selectedDestination() { return $('backupDestination')?.value || 'primary'; }
  function restoreDestination() { return $('backupRestoreDestination')?.value || 'primary'; }
  function archives(destination=restoreDestination()) { return Array.isArray(center?.archives?.[destination]) ? center.archives[destination] : []; }
  function selectedArchive() { return $('backupArchiveSelect')?.value || ''; }
  function recordFor(name=selectedArchive(), destination=restoreDestination()) { return archives(destination).find(item => item.name === name) || null; }

  function renderDevices() {
    const devices = Array.isArray(center?.external_devices) ? center.external_devices : [];
    const select = $('externalDeviceSelect');
    if (select) {
      const previous = select.value;
      select.innerHTML = '';
      if (!devices.length) {
        const option = new Option('No independent USB drive detected', '');
        select.add(option);
      } else {
        devices.forEach(device => {
          const label = `${device.label || 'USB drive'} · ${device.free_gb ?? '?'} GB free${device.configured ? ' · in use' : ''}`;
          const option = new Option(label, device.mountpoint || '');
          option.disabled = !device.writable || !device.independent;
          select.add(option);
        });
        const chosen = devices.find(item => item.mountpoint === previous) || devices.find(item => item.configured) || devices.find(item => item.writable && item.independent);
        if (chosen) select.value = chosen.mountpoint;
      }
    }
    const chosen = devices.find(item => item.mountpoint === select?.value) || null;
    const detail = chosen
      ? `${chosen.mountpoint} · ${chosen.filesystem || 'filesystem'} · ${chosen.free_gb ?? '?'} GB free · ${chosen.writable ? 'writable' : 'read-only'}`
      : 'Plug in a mounted USB drive. It will appear here automatically.';
    if ($('externalDeviceDetail')) $('externalDeviceDetail').textContent = detail;
    if ($('externalConfigure')) $('externalConfigure').disabled = !chosen || !chosen.writable || !chosen.independent;
  }

  function renderDestination() {
    const destinations = center?.backups?.destinations || {};
    const primary = destinations.primary || {};
    const external = destinations.external || {};
    const devices = Array.isArray(center?.external_devices) ? center.external_devices : [];
    const selectedDevice = devices.find(item => item.mountpoint === $('externalDeviceSelect')?.value)
      || devices.find(item => item.configured)
      || devices.find(item => item.writable && item.independent)
      || null;
    const externalReady = Boolean(external.configured && external.exists && external.writable && external.independent_device);
    const detectedReady = Boolean(selectedDevice?.writable && selectedDevice?.independent);
    const externalPossible = externalReady || detectedReady;
    const select = $('backupDestination');
    const extOption = select?.querySelector('option[value="external"]');
    if (extOption) {
      extOption.disabled = !externalPossible;
      extOption.textContent = externalReady
        ? 'Configured USB drive — recommended'
        : detectedReady
          ? 'Detected USB drive — configure automatically'
          : 'USB drive — plug one in first';
    }
    if (select) {
      if (!select.dataset.userChosen) select.value = externalPossible ? 'external' : 'primary';
      else if (select.value === 'external' && !externalPossible) select.value = 'primary';
    }
    const wantsExternal = selectedDestination() === 'external';
    const chosen = wantsExternal
      ? externalReady
        ? external
        : selectedDevice
          ? {path:selectedDevice.recommended_path || `${selectedDevice.mountpoint}/cyberdeck-backups`, free_gb:selectedDevice.free_gb, writable:detectedReady}
          : {}
      : primary;
    const state = wantsExternal
      ? externalReady ? 'USB ready' : detectedReady ? 'USB detected' : 'USB unavailable'
      : primary.writable ? 'Internal ready' : 'Unavailable';
    if ($('backupCenterOverallState')) $('backupCenterOverallState').textContent = state;
    $('backupCenterOverallState')?.classList.toggle('ok', Boolean(chosen.writable));
    if ($('backupDestinationDetail')) {
      $('backupDestinationDetail').textContent = chosen.path
        ? `${chosen.path} · ${chosen.free_gb ?? '?'} GB free${wantsExternal ? externalReady ? ' · independent USB' : ' · will be configured when backup starts' : ' · same SSD as the system'}`
        : wantsExternal ? 'Plug in a writable USB drive to create an independent backup.' : 'No writable backup destination is available.';
    }
    const pending = Boolean(center?.restore?.pending);
    const canCreate = Boolean(chosen.writable) && !pending;
    const create = $('backupQuickCreate');
    if (create) {
      create.dataset.internal = wantsExternal ? '0' : '1';
      create.textContent = wantsExternal ? 'Create complete backup on USB' : 'Create complete backup on internal SSD';
      create.disabled = !canCreate;
    }
    if ($('backupCoreCreate')) $('backupCoreCreate').disabled = !canCreate;
    if ($('backupLocationLabel')) $('backupLocationLabel').textContent = wantsExternal ? externalReady ? 'USB drive' : 'USB drive (auto setup)' : 'Internal SSD';

    const restoreSelect = $('backupRestoreDestination');
    const restoreExternal = restoreSelect?.querySelector('option[value="external"]');
    if (restoreExternal) restoreExternal.disabled = !(external.configured && external.exists);
    if (restoreSelect?.value === 'external' && restoreExternal?.disabled) restoreSelect.value = 'primary';
  }


  function renderLatest() {
    const list = archives(selectedDestination());
    const latest = list[0] || null;
    if ($('backupLatestName')) $('backupLatestName').textContent = latest?.name || 'none';
    if ($('backupLatestSize')) $('backupLatestSize').textContent = latest ? formatBytes(latest.size_bytes) : '--';
    if ($('backupLatestAge')) $('backupLatestAge').textContent = latest ? relativeTime(latest.created_utc) : '--';
    if ($('backupLatestVerified')) $('backupLatestVerified').textContent = latest ? (latest.verified ? 'verified' : 'needs verification') : '--';
    if ($('backupVerifyLatest')) $('backupVerifyLatest').disabled = !latest;
  }

  function renderArchives() {
    const select = $('backupArchiveSelect');
    if (!select) return;
    const previous = select.value;
    const list = archives();
    select.innerHTML = '';
    if (!list.length) {
      select.add(new Option('No backup archives found', ''));
      select.disabled = true;
    } else {
      select.disabled = false;
      list.forEach(item => {
        const mode = item.mode === 'state' ? 'complete' : item.mode === 'core' ? 'system' : item.mode;
        select.add(new Option(`${item.created_utc?.replace('T',' ').replace('Z','') || item.name} · ${mode} · ${formatBytes(item.size_bytes)}`, item.name));
      });
      select.value = list.some(item => item.name === previous) ? previous : list[0].name;
    }
    renderArchiveDetail();
  }

  function renderArchiveDetail() {
    const record = recordFor();
    const detail = $('backupArchiveDetail');
    if (!detail) return;
    if (!record) {
      detail.innerHTML = 'Choose a backup archive to verify, test or restore.';
    } else {
      const mode = record.mode === 'state' ? 'Complete backup' : record.mode === 'core' ? 'System-only backup' : 'Full data archive';
      detail.innerHTML = `<strong>${escapeHtml(mode)}</strong> · ${escapeHtml(formatBytes(record.size_bytes))} · ${escapeHtml(relativeTime(record.created_utc))}<br>${record.verified ? 'Previously verified' : 'Verification required'}${record.hostname ? ` · host ${escapeHtml(record.hostname)}` : ''}${record.dashboard_restore_supported ? '' : '<br>Full data archives cannot be restored from the dashboard.'}`;
    }
    const disabled = !record || Boolean(center?.restore?.pending);
    if ($('backupInspect')) $('backupInspect').disabled = disabled;
    if ($('backupDrill')) $('backupDrill').disabled = disabled;
    if ($('backupRestore')) $('backupRestore').disabled = disabled || !record?.dashboard_restore_supported;
  }

  function renderRestoreState() {
    const state = center?.restore?.status || {};
    const node = $('backupRestoreState');
    if (!node) return;
    const status = String(state.state || (center?.restore?.pending ? 'queued' : 'idle'));
    node.dataset.state = status;
    node.textContent = state.message || (status === 'idle' ? 'No restore is queued.' : status);
    const pending = Boolean(center?.restore?.pending);
    document.querySelectorAll('#backupQuickCreate,#backupCoreCreate,#backupVerifyLatest,#backupInspect,#backupDrill,#backupRestore').forEach(button => {
      if (pending) button.disabled = true;
    });
  }

  function render() {
    renderDevices();
    renderDestination();
    renderLatest();
    renderArchives();
    renderRestoreState();
  }

  async function refresh(show=true) {
    if (refreshPromise) return refreshPromise;
    const button = show ? $('backupRefresh') : null;
    busy(button, Boolean(button), 'Refreshing…');
    refreshPromise = (async () => {
      try {
        center = await getCenter();
        render();
        if (show) toast('Backup devices and archives refreshed.', 'active');
        return center;
      } catch (error) {
        if ($('backupCenterOverallState')) $('backupCenterOverallState').textContent = 'unavailable';
        if ($('backupRestoreState')) $('backupRestoreState').textContent = error.message;
        if (show) toast(error.message, 'failed');
        throw error;
      } finally {
        busy(button, false);
        refreshPromise = null;
      }
    })();
    return refreshPromise;
  }


  async function runAction(button, name, payload, label) {
    busy(button, true, label);
    try {
      log(`Running ${name}…`, 'scheduled');
      const result = await action(name, payload);
      const message = result.message || `${name} completed.`;
      log(message, result.outcome || 'completed');
      toast(message, result.outcome || 'completed');
      await refresh(false);
      return result;
    } catch (error) {
      log(`${name}: ${error.message}`, 'failed');
      toast(error.message, 'failed');
      await refresh(false).catch(() => {});
      return null;
    } finally {
      busy(button, false);
    }
  }

  async function createComplete() {
    const button = $('backupQuickCreate');
    let destination = selectedDestination();
    if (destination === 'external') {
      const ext = center?.backups?.destinations?.external || {};
      if (!(ext.configured && ext.exists && ext.writable && ext.independent_device)) {
        const mountpoint = $('externalDeviceSelect')?.value || '';
        if (!mountpoint) return toast('Plug in and select a writable USB drive first.', 'failed');
        const configured = await runAction(button, 'set-external-backup', {mountpoint}, 'Preparing USB…');
        if (!configured) return;
        destination = 'external';
      }
    }
    const location = destination === 'external' ? 'the selected USB drive' : 'the internal SSD';
    if (!confirm(`Create a complete Cyberdeck backup on ${location}? It includes the dashboard, configuration, browser-local notes and application state. The archive is verified automatically but is not independently encrypted.`)) return;
    await runAction(button, 'backup', {mode:'state',destination}, 'Creating backup…');
  }

  function openRestoreDialog() {
    const record = recordFor();
    if (!record) return toast('Select a backup archive first.', 'failed');
    lastInspection = null;
    const layer = $('backupRestoreDialog');
    const input = $('backupRestoreConfirmText');
    const summary = $('backupRestoreDialogSummary');
    if (summary) summary.innerHTML = `<strong>${escapeHtml(record.name)}</strong><br>${escapeHtml(record.mode === 'state' ? 'Complete backup' : 'System-only backup')} · ${escapeHtml(formatBytes(record.size_bytes))} · ${escapeHtml(record.created_utc || '')}`;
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
    const record = recordFor();
    const confirmation = $('backupRestoreConfirmText')?.value || '';
    if (!record || confirmation !== 'RESTORE') return;
    const button = $('backupRestoreConfirmButton');
    busy(button, true, 'Preparing rollback…');
    try {
      const result = await action('backup-restore', {destination:restoreDestination(),name:record.name,confirmation});
      closeRestoreDialog();
      const message = result.message || 'Restore scheduled. The Pi will reboot.';
      log(message, 'scheduled');
      toast(message, 'scheduled');
      if ($('backupRestoreState')) {
        $('backupRestoreState').dataset.state = 'queued';
        $('backupRestoreState').textContent = message;
      }
    } catch (error) {
      toast(error.message, 'failed');
      log(`backup-restore: ${error.message}`, 'failed');
    } finally {
      busy(button, false);
    }
  }

  function paneActive() { return document.querySelector('[data-settings-category="backup"]')?.getAttribute('aria-hidden') === 'false'; }
  function startPolling() {
    clearInterval(poll);
    poll = window.setInterval(() => { if (!document.hidden && paneActive()) refresh(false).catch(() => {}); }, 15000);
  }

  function wire() {
    $('backupRefresh')?.addEventListener('click', () => refresh(true).catch(() => {}));
    $('backupDestination')?.addEventListener('change', event => { event.currentTarget.dataset.userChosen='1'; renderDestination(); renderLatest(); });
    $('externalDeviceSelect')?.addEventListener('change', renderDevices);
    $('externalConfigure')?.addEventListener('click', () => setTimeout(() => refresh(false).catch(() => {}), 1000));
    $('externalClear')?.addEventListener('click', () => setTimeout(() => refresh(false).catch(() => {}), 1000));
    $('backupQuickCreate')?.addEventListener('click', createComplete);
    $('backupCoreCreate')?.addEventListener('click', () => {
      const destination = selectedDestination();
      if (confirm('Create a smaller system-only backup? Browser-local notes and application state are not included.')) runAction($('backupCoreCreate'),'backup',{mode:'core',destination},'Creating system backup…');
    });
    $('backupVerifyLatest')?.addEventListener('click', () => runAction($('backupVerifyLatest'),'verify-backup',{destination:selectedDestination()},'Verifying…'));
    $('backupRestoreDestination')?.addEventListener('change', renderArchives);
    $('backupArchiveSelect')?.addEventListener('change', renderArchiveDetail);
    $('backupInspect')?.addEventListener('click', async () => {
      const name = selectedArchive(); if (!name) return;
      const result = await runAction($('backupInspect'),'backup-inspect',{destination:restoreDestination(),name},'Inspecting…');
      if (result?.details) {
        lastInspection = result.details;
        const overview = result.details.overview || {};
        const inventory = result.details.inventory || {};
        if ($('backupArchiveDetail')) {
          const preserved = Array.isArray(overview.preserved_current_paths) ? overview.preserved_current_paths.length : 0;
          $('backupArchiveDetail').innerHTML = `<strong>Verified ${escapeHtml(String(overview.mode || 'backup'))}</strong> · ${escapeHtml(formatBytes(inventory.bytes || recordFor()?.size_bytes))}<br>${Number(inventory.files || 0).toLocaleString()} files · created ${escapeHtml(String(overview.created_utc || 'unknown'))}${(overview.missing_paths || []).length ? `<br>${overview.missing_paths.length} optional path(s) were absent when backed up.` : ''}${preserved ? `<br>${preserved} current boot, mount or Backup Center path(s) will be preserved.` : ''}`;
        }
      }
    });
    $('backupDrill')?.addEventListener('click', () => {
      const name = selectedArchive(); if (!name) return;
      if (confirm('Run a non-destructive restore test? The archive will be extracted into an isolated temporary directory, verified, then removed.')) runAction($('backupDrill'),'backup-drill',{destination:restoreDestination(),name},'Testing restore…');
    });
    $('backupRestore')?.addEventListener('click', openRestoreDialog);
    $('backupRestoreCancel')?.addEventListener('click', closeRestoreDialog);
    $('backupRestoreDialog')?.addEventListener('click', event => { if (event.target === event.currentTarget) closeRestoreDialog(); });
    $('backupRestoreConfirmText')?.addEventListener('input', event => { if ($('backupRestoreConfirmButton')) $('backupRestoreConfirmButton').disabled = event.currentTarget.value !== 'RESTORE'; });
    $('backupRestoreConfirmButton')?.addEventListener('click', confirmRestore);
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && !$('backupRestoreDialog')?.hidden) closeRestoreDialog(); });
    document.querySelector('[data-settings-category-target="backup"]')?.addEventListener('click', () => setTimeout(() => refresh(false).catch(() => {}), 60));
    document.addEventListener('visibilitychange', () => { if (!document.hidden && paneActive()) refresh(false).catch(() => {}); });
    startPolling();
  }

  async function boot() {
    wire();
    try { await refresh(false); } catch (_) { /* main Settings auth overlay handles locked sessions */ }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, {once:true});
  else boot();
})();
