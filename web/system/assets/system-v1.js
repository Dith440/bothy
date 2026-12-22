/* BOTHY_MAINTAINABILITY_FOUNDATION_V1 */
(() => {
  'use strict';
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>'"]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[ch]));
  const api = () => window.BothyAPI;
  const state = { status:null, releases:null, routes:null, assets:null, audit:null, browser:null, ran:false };
  const tr = (en,de) => document.documentElement.lang.toLowerCase().startsWith('de') ? de : en;
  function reportResult(report) {
    if (!report.generated_at) return {label:tr('Not run','Nicht ausgeführt'),date:'',fresh:false};
    const time = Date.parse(report.generated_at);
    const fresh = Number.isFinite(time) && Date.now()-time <= 7*86400000;
    const result = report.ok === true ? tr('Passed','Bestanden') : report.ok === false ? tr('Failed','Fehlgeschlagen') : tr('Incomplete','Unvollständig');
    return {label:(fresh?'':tr('Older test run · ','Älterer Testlauf · '))+result,
      date:Number.isFinite(time)?new Date(time).toLocaleString(tr('en-GB','de-DE'),{dateStyle:'medium',timeStyle:'short'}):String(report.generated_at),fresh};
  }

  function when(value) {
    const time = Date.parse(value);
    return Number.isFinite(time) ? new Date(time).toLocaleString(tr('en-GB','de-DE'),{dateStyle:'medium',timeStyle:'short'}) : value || '--';
  }
  function badge(el, text, kind = '') {
    if (!el) return;
    el.textContent = text;
    el.dataset.state = kind;
    el.hidden = !text;
  }
  function formatBytes(bytes) {
    const n = Number(bytes || 0); if (!n) return '0 B';
    const units=['B','KB','MB','GB','TB']; let i=0,v=n;
    while(v>=1024&&i<units.length-1){v/=1024;i++;}
    return `${v.toFixed(v>=10||i===0?0:1)} ${units[i]}`;
  }
  function switchTab(name) {
    $$('[data-platform-tab]').forEach(btn => {
      const active = btn.dataset.platformTab === name;
      btn.classList.toggle('active', active); btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    $$('[data-platform-pane]').forEach(pane => {
      const active = pane.dataset.platformPane === name;
      pane.classList.toggle('active', active); pane.hidden = !active;
    });
    history.replaceState(null, '', `#${name}`);
  }
  function renderOverview() {
    const s = state.status || {}, m = s.manifest || {}, sum = s.summary || {};
    if (!state.ran) $('#platformActionOutput').textContent = tr('Nothing checked here yet.','Hier wurde noch nichts geprüft.');
    $('#platformRoutes').textContent = sum.routes ?? '--';
    $('#platformHeader').textContent = sum.header_drift === 0 ? tr('Same','Gleich') : `${sum.header_drift ?? '--'} ${tr('differences','Abweichungen')}`;
    $('#platformReleases').textContent = (Number(sum.managed_releases || 0) + Number(sum.legacy_rollback_points || 0)) || '0';
    $('#platformAtomic').textContent = m.atomic_exchange ? tr('Ready','Bereit') : tr('Unavailable','Nicht verfügbar');
    badge($('#platformManifestState'), m.marker ? '' : tr('Missing','Fehlt'), m.marker ? 'ok' : 'fail');
    const facts = [
      [tr('As of','Stand'), when(m.generated_at)], [tr('Device','Gerät'), m.host || '--'], [tr('Linux version','Linux-Version'), m.kernel || '--'],
      [tr('Checksum, files','Prüfsumme Dateien'), m.web_manifest?.sha256 ? m.web_manifest.sha256.slice(0,12) : '--'],
      [tr('Checksum, pages','Prüfsumme Seiten'), m.route_registry_sha256 ? m.route_registry_sha256.slice(0,12) : '--'],
      [tr('Checksum, top bar','Prüfsumme Kopfleiste'), m.canonical_header_sha256 ? m.canonical_header_sha256.slice(0,12) : '--'],
      [tr('Test folder','Testordner'), m.staging_root || '--'], [tr('Versions folder','Versionsordner'), m.release_root || '--']
    ].filter(([, v]) => v !== '--');
    $('#platformManifestFacts').innerHTML = facts.map(([k,v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
    const a = state.audit || {}, b = state.browser || {};
    const audit=reportResult(a),browser=reportResult(b);
    const rows = [
      [tr('Files','Dateien'),audit.label,audit.date],
      [tr('Pages in the browser','Seiten im Browser'),browser.label,browser.date]
    ];
    $('#platformQualitySummary').innerHTML = rows.map(([k,v,date]) => `<div class="cd-platform-check-row"><span>${esc(k)}</span><div><strong>${esc(v)}</strong>${date?`<small>${esc(date)}</small>`:''}</div></div>`).join('');
    const allPassed=a.ok===true&&b.ok===true&&audit.fresh&&browser.fresh&&sum.header_drift===0;
    const anyKnown=a.generated_at||b.generated_at;
    badge($('#platformQualityState'),allPassed?tr('Passed','Bestanden'):anyKnown?tr('Review checks','Prüfungen ansehen'):'',allPassed?'ok':anyKnown?'warn':'');
    $('#platformFooterState').textContent = s.local_actions ? tr('Checks can be started here','Prüfungen lassen sich hier starten') : tr('Read only from this device','Von diesem Gerät nur lesbar');
    badge($('#platformLocalBadge'), s.local_actions ? tr('Checks can be started here','Prüfungen lassen sich hier starten') : tr('Read only from this device','Von diesem Gerät nur lesbar'), s.local_actions ? 'ok' : '');
    $$('[data-platform-action]').forEach(btn => btn.disabled = !s.local_actions);
  }
  function renderReleases() {
    const r = state.releases || {};
    const managed = r.managed || [];
    $('#platformManagedReleases').innerHTML = managed.length ? managed.map(item => `<div class="cd-platform-list-item"><div><strong>${esc(item.title || item.id)}</strong><small>${esc([item.version, item.installed_at && when(item.installed_at)].filter(Boolean).join(' · '))}</small></div><span class="cf-badge">${esc(item.status || tr('installed','installiert'))}</span></div>`).join('') : `<p>${tr('None yet.','Noch keine.')}</p>`;
    const legacy = r.legacy_rollback_points || [];
    $('#platformLegacyReleases').innerHTML = legacy.length ? legacy.slice(0,80).map(item => `<div class="cd-platform-list-item"><div><strong>${esc(item.id)}</strong>${item.latest_rollback ? `<small>${esc(item.latest_rollback)}</small>` : ''}</div>${item.rollback_helper ? `<span class="cf-badge">${tr('with command','mit Befehl')}</span>` : ''}</div>`).join('') : `<p>${tr('None found.','Keine gefunden.')}</p>`;
    const packages = r.available_packages || [];
    $('#platformPackages').innerHTML = packages.length ? `<table><thead><tr><th>${tr('File','Datei')}</th><th>${tr('Size','Größe')}</th><th>${tr('Checksum','Prüfsumme')}</th></tr></thead><tbody>${packages.map(item => `<tr><td>${esc(item.name)}</td><td>${formatBytes(item.size)}</td><td><code>${esc((item.sha256 || '').slice(0,16))}</code></td></tr>`).join('')}</tbody></table>` : `<p>${tr('None found.','Keine gefunden.')}</p>`;
  }
  function renderRoutes() {
    const filter = ($('#platformRouteFilter').value || '').toLowerCase();
    const routes = (state.routes?.routes || []).filter(item => `${item.route} ${item.title} ${item.page}`.toLowerCase().includes(filter));
    $('#platformRouteRows').innerHTML = routes.map(item => `<tr><td><code>${esc(item.route)}</code></td><td>${esc(item.title || item.page || '—')}</td><td>${item.has_header ? (item.header_hash === state.routes.canonical_header_hash ? tr('same','gleich') : tr('different','abweichend')) : tr('none','keine')}</td><td>${Number(item.styles?.length||0)+Number(item.scripts?.length||0)}</td></tr>`).join('');
  }
  function renderAssets() {
    const a = state.assets || {}, candidates = a.candidates || [];
    $('.cd-platform-note').hidden = !candidates.length;
    badge($('#platformAssetCount'), !candidates.length ? '' : `${candidates.length} ${candidates.length===1?tr('file','Datei'):tr('files','Dateien')}`, candidates.length ? 'warn' : 'ok');
    $('#platformAssetList').innerHTML = candidates.length ? candidates.slice(0,100).map(item => `<div class="cd-platform-list-item"><div><strong>${esc(item.path)}</strong><small>${formatBytes(item.size)} · ${esc(item.reason || '')}</small></div><code>${esc((item.sha256||'').slice(0,10))}</code></div>`).join('') : `<p>${tr('None. Every file is used.','Keine. Jede Datei wird gebraucht.')}</p>`;
  }
  async function loadAll() {
    badge($('#platformManifestState'), tr('Loading','Wird geladen'));
    try {
      const [status,releases,routes,assets,audit,browser] = await Promise.all([
        api().get('/api/platform/status'), api().get('/api/platform/releases'), api().get('/api/platform/routes'),
        api().get('/api/platform/assets'), api().get('/api/platform/audit'), api().get('/api/platform/browser-tests')
      ]);
      Object.assign(state,{status,releases,routes,assets,audit,browser});
      renderOverview(); renderReleases(); renderRoutes(); renderAssets();
    } catch (error) {
      badge($('#platformManifestState'), tr('Offline','Offline'), 'fail');
      $('#platformFooterState').textContent = error.message || tr('System information is not available','Systeminformationen nicht verfügbar');
    }
  }
  async function runAction(action, button) {
    const endpoint = {audit:'audit','browser-test':'browser-test',screenshots:'screenshots'}[action];
    if (!endpoint) return;
    state.ran = true; button.disabled = true; badge($('#platformActionState'), tr('Running','Läuft'));
    $('#platformActionOutput').textContent = tr('Checking…','Wird geprüft…');
    try {
      const result = await api().post(`/api/platform/actions/${endpoint}`, {}, { timeout: 900000 });
      $('#platformActionOutput').textContent = JSON.stringify(result, null, 2);
      badge($('#platformActionState'), result.ok || result.command_ok ? tr('Done','Fertig') : tr('Look at the result','Ergebnis ansehen'), result.ok || result.command_ok ? 'ok' : 'warn');
      await loadAll();
    } catch (error) {
      $('#platformActionOutput').textContent = error.message || String(error);
      badge($('#platformActionState'), tr('Failed','Fehlgeschlagen'), 'fail');
    } finally { button.disabled = !state.status?.local_actions; }
  }
  document.addEventListener('DOMContentLoaded', () => {
    const gear = document.querySelector('.cf-gear:not(.cf-search)'); if (gear) { gear.classList.add('active'); gear.setAttribute('aria-current','page'); }
    $$('[data-platform-tab]').forEach(btn => btn.addEventListener('click', () => switchTab(btn.dataset.platformTab)));
    const initial = location.hash.replace('#',''); if ($(`[data-platform-tab="${CSS.escape(initial)}"]`)) switchTab(initial);
    $('#platformRouteFilter').addEventListener('input', renderRoutes);
    $('#platformRefresh').addEventListener('click', async () => {
      const btn=$('#platformRefresh'); btn.disabled=true;
      try { if(state.status?.local_actions) await api().post('/api/platform/actions/refresh',{}, {timeout:120000}); await loadAll(); }
      finally { btn.disabled=false; }
    });
    $$('[data-platform-action]').forEach(btn => btn.addEventListener('click', () => runAction(btn.dataset.platformAction, btn)));
    loadAll();
    window.addEventListener('bothyLanguageChanged',()=>{renderOverview();renderReleases();renderRoutes();renderAssets();});
    new MutationObserver(()=>{renderOverview();renderReleases();renderRoutes();renderAssets();}).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  });
})();
