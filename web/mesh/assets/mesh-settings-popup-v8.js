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
    const stamp = new Date().toLocaleTimeString([], {hour:'2-digit', minute:'2-digit', second:'2-digit'});
    box.textContent += `[${stamp}] ${msg}\n`;
    box.scrollTop = box.scrollHeight;
  }

  async function api(path, opts={}) {
    if (!window.BothyProtectedAPI) throw new Error('Protected controls are unavailable. Reload the page.');
    const normalized = String(path || '').replace(/^\/api/, '');
    const method = String(opts.method || (normalized === '/status' || normalized === '/ports' ? 'GET' : 'POST')).toUpperCase();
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
      const message = e.authenticationRequired ? 'Unlock Settings to read and change radio settings.' : e.message;
      const link = e.authenticationRequired ? '<a href="/settings/" class="cf-btn">Open Settings</a>' : '';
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
      toast(`${label}: done`, 'ok');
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

  function makeModal() {
    if ($('#meshSettingsModalV8')) return;
    const wrap = document.createElement('div');
    wrap.id = 'meshSettingsModalV8';
    wrap.className = 'mesh-settings-modal-v8';
    wrap.hidden = true;
    wrap.innerHTML = `
      <div class="mesh-settings-box-v8" role="dialog" aria-modal="true" aria-labelledby="meshSettingsTitleV8">
        <div class="mesh-settings-head-v8">
          <h2 id="meshSettingsTitleV8">Meshtastic device control</h2>
          <button type="button" class="cf-btn mesh-settings-close-v8" id="meshSettingsCloseV8" aria-label="Close">Close</button>
        </div>
        <nav class="mesh-settings-tabs-v8" aria-label="Radio settings sections">
          <button class="cf-btn active" type="button" data-tab="overview" aria-pressed="true">Overview</button>
          <button class="cf-btn" type="button" data-tab="identity" aria-pressed="false">Identity</button>
          <button class="cf-btn" type="button" data-tab="lora" aria-pressed="false">LoRa</button>
          <button class="cf-btn" type="button" data-tab="bluetooth" aria-pressed="false">Bluetooth</button>
          <button class="cf-btn" type="button" data-tab="maint" aria-pressed="false">Maintenance</button>
        </nav>
        <div class="mesh-settings-body-v8">
          <section class="mesh-settings-tab-v7" data-pane="overview">
            <div class="mesh-settings-grid-v8">
              <div class="mesh-settings-card-v8"><h3>Connection status</h3><div id="meshSettingsStatusGridV8" class="mesh-settings-status-v8" aria-live="polite"></div><div class="mesh-settings-actions-v8"><button class="cf-btn" id="meshSettingsRefreshV8" type="button">Refresh status</button></div></div>
              <div class="mesh-settings-card-v8"><h3>Before making changes</h3><p>Applying settings briefly pauses the serial bridge. Back up the radio configuration in Maintenance before making major changes.</p><p class="mesh-settings-note-v8">LoRa settings must be compatible across the radios you want to reach.</p></div>
            </div>
          </section>
          <section class="mesh-settings-tab-v7" data-pane="identity" hidden>
            <div class="mesh-settings-card-v8"><h3>Node identity</h3><div class="mesh-settings-form-v8">
              <label>Long name <input id="meshLongNameV8" maxlength="40" placeholder="Bothy Field Node"></label>
              <label>Short name <input id="meshShortNameV8" maxlength="4" placeholder="BTHY"></label>
              <div class="mesh-settings-actions-v8"><button id="meshApplyNameV8" class="cf-btn primary" type="button">Apply name</button><button id="meshReadInfoV8" class="cf-btn" type="button">Read radio info</button></div>
            </div></div>
          </section>
          <section class="mesh-settings-tab-v7" data-pane="lora" hidden>
            <div class="mesh-settings-card-v8"><h3>LoRa settings</h3><div class="mesh-settings-form-v8">
              <label>Region / band <select id="meshRegionV8"><option value="">Leave unchanged</option></select></label>
              <label>Modem preset <select id="meshPresetV8"><option value="">Leave unchanged</option></select></label>
              <label>Hop limit <input id="meshHopV8" type="number" min="0" max="7" placeholder="Leave blank"></label>
              <p class="mesh-settings-note-v8">Use the region required for your location and radio hardware.</p>
              <div class="mesh-settings-actions-v8"><button id="meshApplyLoraV8" class="cf-btn primary" type="button">Apply LoRa settings</button></div>
            </div></div>
          </section>
          <section class="mesh-settings-tab-v7" data-pane="bluetooth" hidden>
            <div class="mesh-settings-card-v8"><h3>Bluetooth</h3><div class="mesh-settings-form-v8">
              <label>Bluetooth state <select id="meshBluetoothV8"><option value="true">Enabled</option><option value="false">Disabled</option></select></label>
              <p>Keep Bluetooth enabled if you pair the radio with the phone app.</p>
              <div class="mesh-settings-actions-v8"><button id="meshApplyBluetoothV8" class="cf-btn primary" type="button">Apply Bluetooth</button></div>
            </div></div>
          </section>
          <section class="mesh-settings-tab-v7" data-pane="maint" hidden>
            <div class="mesh-settings-grid-v8">
              <div class="mesh-settings-card-v8"><h3>Configuration backup</h3><p>Save a copy of the radio configuration to <code>/data/backups/meshtastic-config</code>.</p><div class="mesh-settings-actions-v8"><button id="meshBackupConfigV8" class="cf-btn primary" type="button">Back up configuration</button></div></div>
              <div class="mesh-settings-card-v8"><h3>Serial bridge</h3><p>Read the radio information or restart the bridge if it stops responding.</p><div class="mesh-settings-actions-v8"><button id="meshRestartBridgeV8" class="cf-btn" type="button">Restart bridge</button><button id="meshReadInfoV8b" class="cf-btn" type="button">Read radio info</button></div></div>
            </div>
          </section>
          <details class="mesh-settings-activity-v8" id="meshSettingsActivityV8">
            <summary>Activity log</summary>
            <pre class="mesh-settings-log-v8" id="meshSettingsLogV8" role="log" tabindex="0">Ready.\n</pre>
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
      returnFocus = document.activeElement;
      $('#meshSettingsModalV8').hidden = false;
      $('#meshSettingsCloseV8').focus({preventScroll: true});
      await refreshSettingsStatus();
    });
    actions.appendChild(btn);
  }

  document.addEventListener('DOMContentLoaded', () => {
    makeModal();
    addOpenButton();
  });
})();
