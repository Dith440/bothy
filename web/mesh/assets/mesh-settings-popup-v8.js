// CYBERDECK_RELEASE2A_PROTECTED_MESH_SETTINGS_V1
// CYBERDECK_MESH_SETTINGS_POPUP_V8
(() => {
  const $ = (s, r=document) => r.querySelector(s);
  const $$ = (s, r=document) => Array.from(r.querySelectorAll(s));
  const esc = s => String(s ?? '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  let lastStatus = null;

  function toast(msg, type='ok') {
    const t = document.createElement('div');
    t.className = `mesh-settings-toast-v8 ${type}`;
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 3600);
  }

  function log(msg) {
    const box = $('#meshSettingsLogV8');
    if (!box) return;
    const stamp = new Date().toLocaleTimeString([], {hour:'2-digit', minute:'2-digit', second:'2-digit'});
    box.textContent += `[${stamp}] ${msg}\n`;
    box.scrollTop = box.scrollHeight;
  }

  async function api(path, opts={}) {
    if (!window.CyberdeckProtectedAPI) throw new Error('Protected controls are unavailable. Reload the page.');
    const normalized = String(path || '').replace(/^\/api/, '');
    const method = String(opts.method || (normalized === '/status' || normalized === '/ports' ? 'GET' : 'POST')).toUpperCase();
    try {
      return await window.CyberdeckProtectedAPI.request(`/mesh-settings${normalized}`, {...opts, method});
    } catch (error) {
      if (error && error.authenticationRequired) throw new Error(window.CyberdeckProtectedAPI.authMessage());
      throw error;
    }
  }

  function setBusy(btn, busy=true) {
    if (!btn) return;
    if (busy) {
      btn.dataset.oldText = btn.textContent;
      btn.textContent = 'Working...';
      btn.disabled = true;
    } else {
      btn.textContent = btn.dataset.oldText || btn.textContent;
      btn.disabled = false;
    }
  }

  function statusCell(label, value, cls='') {
    return `<div><span>${esc(label)}</span><strong class="${cls}">${esc(value ?? '--')}</strong></div>`;
  }

  async function refreshSettingsStatus() {
    try {
      const data = await api('/api/status');
      lastStatus = data;
      const mesh = data.mesh || {};
      $('#meshSettingsStatusGridV8').innerHTML = [
        statusCell('Settings API', data.api || 'online', 'mesh-settings-ok-v8'),
        statusCell('Bridge', data.bridge_state || '--', data.bridge_state === 'active' ? 'mesh-settings-ok-v8' : 'mesh-settings-warn-v8'),
        statusCell('Serial', data.serial || '--'),
        statusCell('Mesh mode', mesh.mode || '--'),
        statusCell('Mesh API', mesh.api || '--', mesh.api === 'online' ? 'mesh-settings-ok-v8' : 'mesh-settings-warn-v8'),
        statusCell('Nodes', mesh.node_count ?? '--'),
      ].join('');
      const regions = data.regions || [];
      const presets = data.presets || [];
      const regionSel = $('#meshRegionV8');
      const presetSel = $('#meshPresetV8');
      if (regionSel && regionSel.options.length < 2) regionSel.innerHTML = `<option value="">Leave unchanged</option>` + regions.map(r => `<option value="${esc(r)}">${esc(r)}</option>`).join('');
      if (presetSel && presetSel.options.length < 2) presetSel.innerHTML = presets.map(p => `<option value="${esc(p)}">${esc(p || 'Leave unchanged')}</option>`).join('');
      log(`Status loaded. Bridge=${data.bridge_state}, serial=${data.serial}`);
    } catch (e) {
      $('#meshSettingsStatusGridV8').innerHTML = statusCell('Error', e.message, 'mesh-settings-danger-v8');
      log(`Status error: ${e.message}`);
    }
  }

  async function doAction(btn, label, path, payload={}) {
    setBusy(btn, true);
    log(`Running: ${label}`);
    try {
      const data = await api(path, {method:'POST', body: JSON.stringify(payload)});
      const out = [data.stdout, data.stderr].filter(Boolean).join('\n').trim();
      if (out) log(out.slice(0, 6000));
      if (data.backup_path) log(`Backup saved: ${data.backup_path}`);
      toast(`${label}: done`, 'ok');
      await refreshSettingsStatus();
      return data;
    } catch (e) {
      log(`${label} ERROR: ${e.message}`);
      toast(`${label}: ${e.message}`, 'err');
    } finally {
      setBusy(btn, false);
    }
  }

  function makeModal() {
    if ($('#meshSettingsModalV8')) return;
    const wrap = document.createElement('div');
    wrap.id = 'meshSettingsModalV8';
    wrap.className = 'mesh-settings-modal-v8';
    wrap.hidden = true;
    wrap.innerHTML = `
      <div class="mesh-settings-box-v8" role="dialog" aria-modal="true" aria-label="Mesh radio settings">
        <div class="mesh-settings-head-v8">
          <div><div class="mesh-settings-kicker-v8">Radio settings</div><h2>Meshtastic device control</h2></div>
          <button type="button" class="mesh-settings-close-v8" id="meshSettingsCloseV8">X</button>
        </div>
        <div class="mesh-settings-body-v8">
          <div class="mesh-settings-tabs-v8">
            <button type="button" data-tab="overview" class="active">Overview</button>
            <button type="button" data-tab="identity">Name</button>
            <button type="button" data-tab="lora">LoRa / band</button>
            <button type="button" data-tab="bluetooth">Bluetooth</button>
            <button type="button" data-tab="maint">Maintenance</button>
          </div>
          <section class="mesh-settings-tab-v7" data-pane="overview">
            <div class="mesh-settings-grid-v8">
              <div class="mesh-settings-card-v8"><h3>Status</h3><div id="meshSettingsStatusGridV8" class="mesh-settings-status-v8"></div><div class="mesh-settings-actions-v8" style="margin-top:12px"><button class="primary" id="meshSettingsRefreshV8" type="button">Refresh status</button></div></div>
              <div class="mesh-settings-card-v8"><h3>Safe workflow</h3><p>Configuration actions briefly pause the serial bridge, apply settings through the Meshtastic CLI, then restart the bridge. Use the correct legal region for your location.</p><p class="mesh-settings-note-v8">Changing region/modem/band can break communication until all nodes use compatible settings.</p></div>
            </div>
          </section>
          <section class="mesh-settings-tab-v7" data-pane="identity" hidden>
            <div class="mesh-settings-card-v8"><h3>Node identity</h3><div class="mesh-settings-form-v8">
              <label>Long name <input id="meshLongNameV8" maxlength="40" placeholder="Cyberdeck Field Node"></label>
              <label>Short name <input id="meshShortNameV8" maxlength="4" placeholder="CYB"></label>
              <div class="mesh-settings-actions-v8"><button id="meshApplyNameV8" class="primary" type="button">Apply name</button><button id="meshReadInfoV8" type="button">Read radio info</button></div>
            </div></div>
          </section>
          <section class="mesh-settings-tab-v7" data-pane="lora" hidden>
            <div class="mesh-settings-card-v8"><h3>LoRa / band</h3><div class="mesh-settings-form-v8">
              <label>Region / band <select id="meshRegionV8"><option value="">Leave unchanged</option></select></label>
              <label>Modem preset <select id="meshPresetV8"><option value="">Leave unchanged</option></select></label>
              <label>Hop limit <input id="meshHopV8" type="number" min="0" max="7" placeholder="Leave blank"></label>
              <p class="mesh-settings-note-v8">Only set a region that is legal for where you operate. For Germany, that is usually EU_868 for 868 MHz Meshtastic hardware.</p>
              <div class="mesh-settings-actions-v8"><button id="meshApplyLoraV8" class="primary" type="button">Apply LoRa settings</button></div>
            </div></div>
          </section>
          <section class="mesh-settings-tab-v7" data-pane="bluetooth" hidden>
            <div class="mesh-settings-card-v8"><h3>Bluetooth</h3><div class="mesh-settings-form-v8">
              <label>Bluetooth state <select id="meshBluetoothV8"><option value="true">Enabled</option><option value="false">Disabled</option></select></label>
              <p>Disable Bluetooth to reduce pairing exposure and save a little power if you only use USB serial. Keep it on if you still pair with the phone app.</p>
              <div class="mesh-settings-actions-v8"><button id="meshApplyBluetoothV8" class="primary" type="button">Apply Bluetooth</button></div>
            </div></div>
          </section>
          <section class="mesh-settings-tab-v7" data-pane="maint" hidden>
            <div class="mesh-settings-grid-v8">
              <div class="mesh-settings-card-v8"><h3>Config backup</h3><p>Export the radio config to /data/backups/meshtastic-config before making major changes.</p><div class="mesh-settings-actions-v8"><button id="meshBackupConfigV8" class="primary" type="button">Backup config</button></div></div>
              <div class="mesh-settings-card-v8"><h3>Bridge</h3><p>Restart the local serial bridge if settings changed or the API gets stuck.</p><div class="mesh-settings-actions-v8"><button id="meshRestartBridgeV8" type="button">Restart bridge</button><button id="meshReadInfoV8b" type="button">Read radio info</button></div></div>
            </div>
          </section>
          <pre class="mesh-settings-log-v8" id="meshSettingsLogV8">Ready.\n</pre>
        </div>
      </div>`;
    document.body.appendChild(wrap);

    $('#meshSettingsCloseV8').addEventListener('click', () => wrap.hidden = true);
    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.hidden = true; });
    $$('.mesh-settings-tabs-v8 button', wrap).forEach(btn => btn.addEventListener('click', () => {
      $$('.mesh-settings-tabs-v8 button', wrap).forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const tab = btn.dataset.tab;
      $$('.mesh-settings-tab-v7', wrap).forEach(p => p.hidden = p.dataset.pane !== tab);
    }));
    $('#meshSettingsRefreshV8').addEventListener('click', e => refreshSettingsStatus());
    $('#meshApplyNameV8').addEventListener('click', e => doAction(e.currentTarget, 'Apply name', '/api/apply-owner', {longName: $('#meshLongNameV8').value, shortName: $('#meshShortNameV8').value}));
    $('#meshApplyBluetoothV8').addEventListener('click', e => doAction(e.currentTarget, 'Apply Bluetooth', '/api/apply-bluetooth', {enabled: $('#meshBluetoothV8').value === 'true'}));
    $('#meshApplyLoraV8').addEventListener('click', e => {
      const msg = 'Apply LoRa/band settings? This may briefly disconnect the mesh bridge and can affect legal compliance.';
      if (!confirm(msg)) return;
      doAction(e.currentTarget, 'Apply LoRa settings', '/api/apply-lora', {region: $('#meshRegionV8').value, preset: $('#meshPresetV8').value, hopLimit: $('#meshHopV8').value, confirmed: true});
    });
    $('#meshBackupConfigV8').addEventListener('click', e => doAction(e.currentTarget, 'Backup config', '/api/backup-config'));
    $('#meshRestartBridgeV8').addEventListener('click', e => doAction(e.currentTarget, 'Restart bridge', '/api/restart-bridge'));
    $('#meshReadInfoV8').addEventListener('click', e => doAction(e.currentTarget, 'Read radio info', '/api/read-info'));
    $('#meshReadInfoV8b').addEventListener('click', e => doAction(e.currentTarget, 'Read radio info', '/api/read-info'));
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
      $('#meshSettingsModalV8').hidden = false;
      await refreshSettingsStatus();
    });
    actions.appendChild(btn);
  }

  document.addEventListener('DOMContentLoaded', () => {
    makeModal();
    addOpenButton();
  });
})();
