/* BOTHY_MAINTAINABILITY_FOUNDATION_V1 */
(() => {
  'use strict';
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>'"]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[ch]));
  const api = () => window.BothyAPI;
  const state = { status:null, releases:null, routes:null, assets:null, audit:null, browser:null };
  const tr = (en,de) => document.documentElement.lang.toLowerCase().startsWith('de') ? de : en;
  function reportResult(report) {
    if (!report.generated_at) return {label:tr('Not run','Nicht ausgeführt'),date:'',fresh:false};
    const time = Date.parse(report.generated_at);
    const fresh = Number.isFinite(time) && Date.now()-time <= 7*86400000;
    const result = report.ok === true ? tr('Passed','Bestanden') : report.ok === false ? tr('Failed','Fehlgeschlagen') : tr('Incomplete','Unvollständig');
    return {label:(fresh?'':tr('Older test run · ','Älterer Testlauf · '))+result,
      date:Number.isFinite(time)?new Date(time).toLocaleString(tr('en-GB','de-DE'),{dateStyle:'medium',timeStyle:'short'}):String(report.generated_at),fresh};
  }

  function badge(el, text, kind = '') {
    if (!el) return;
    el.textContent = text;
    el.dataset.state = kind;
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
    $('#platformRoutes').textContent = sum.routes ?? '--';
    $('#platformHeader').textContent = sum.header_drift === 0 ? tr('Matched','Einheitlich') : `${sum.header_drift ?? '--'} ${tr('differences','Abweichungen')}`;
    $('#platformReleases').textContent = (Number(sum.managed_releases || 0) + Number(sum.legacy_rollback_points || 0)) || '0';
    $('#platformAtomic').textContent = m.atomic_exchange ? tr('Ready','Bereit') : tr('Unavailable','Nicht verfügbar');
    badge($('#platformManifestState'), m.marker ? tr('Generated','Erstellt') : tr('Missing','Fehlt'), m.marker ? 'ok' : 'fail');
    const facts = [
      [tr('Generated','Erstellt'), m.generated_at || '--'], [tr('Host','Gerät'), m.host || '--'], ['Kernel', m.kernel || '--'],
      ['Web manifest', m.web_manifest?.sha256 ? m.web_manifest.sha256.slice(0,12) : '--'],
      [tr('Route registry','Seitenverzeichnis'), m.route_registry_sha256 ? m.route_registry_sha256.slice(0,12) : '--'],
      [tr('Header','Kopfzeile'), m.canonical_header_sha256 ? m.canonical_header_sha256.slice(0,12) : '--'],
      [tr('Staging','Vorbereitung'), m.staging_root || '--'], [tr('Releases','Versionen'), m.release_root || '--']
    ];
    $('#platformManifestFacts').innerHTML = facts.map(([k,v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
    const a = state.audit || {}, b = state.browser || {};
    const audit=reportResult(a),browser=reportResult(b);
    const rows = [
      [tr('Static audit','Dateiprüfung'),audit.label,audit.date],
      [tr('Browser tests','Browser-Prüfung'),browser.label,browser.date],
      [tr('Header contract','Gemeinsame Kopfzeile'),sum.header_drift === 0 ? tr('Matched','Einheitlich') : tr('Attention','Prüfen')],
      [tr('Atomic exchange','Sicherer Versionswechsel'),m.atomic_exchange ? tr('Available','Verfügbar') : tr('Unavailable','Nicht verfügbar')]
    ];
    $('#platformQualitySummary').innerHTML = rows.map(([k,v,date]) => `<div class="cd-platform-check-row"><span>${esc(k)}</span><div><strong>${esc(v)}</strong>${date?`<small>${esc(date)}</small>`:''}</div></div>`).join('');
    const allPassed=a.ok===true&&b.ok===true&&audit.fresh&&browser.fresh&&sum.header_drift===0;
    const anyKnown=a.generated_at||b.generated_at;
    badge($('#platformQualityState'),allPassed?tr('Passed','Bestanden'):anyKnown?tr('Review checks','Prüfungen ansehen'):tr('Not run','Nicht ausgeführt'),allPassed?'ok':anyKnown?'warn':'');
    $('#platformFooterState').textContent = s.local_actions ? tr('Local actions enabled','Lokale Bedienung freigegeben') : tr('LAN read-only','Im Netzwerk nur lesbar');
    badge($('#platformLocalBadge'), s.local_actions ? tr('Controls on this screen','Bedienung an diesem Bildschirm') : tr('LAN read only','Im Netzwerk nur lesbar'), s.local_actions ? 'ok' : '');
    $$('[data-platform-action]').forEach(btn => btn.disabled = !s.local_actions);
  }
  function renderReleases() {
    const r = state.releases || {};
    const managed = r.managed || [];
    $('#platformManagedReleases').innerHTML = managed.length ? managed.map(item => `<div class="cd-platform-list-item"><div><strong>${esc(item.title || item.id)}</strong><small>${esc(item.version || '')} · ${esc(item.installed_at || '')}</small></div><span class="cf-badge">${esc(item.status || 'installed')}</span></div>`).join('') : '<p>No manager-registered releases yet. Existing rollback packages are listed beside this panel.</p>';
    const legacy = r.legacy_rollback_points || [];
    $('#platformLegacyReleases').innerHTML = legacy.length ? legacy.slice(0,80).map(item => `<div class="cd-platform-list-item"><div><strong>${esc(item.id)}</strong><small>${esc(item.latest_rollback || 'rollback directory')}</small></div><span class="cf-badge">${item.rollback_helper ? 'helper' : 'files'}</span></div>`).join('') : '<p>No legacy rollback directories were detected.</p>';
    const packages = r.available_packages || [];
    $('#platformPackages').innerHTML = packages.length ? `<table><thead><tr><th>Package</th><th>Size</th><th>SHA-256</th></tr></thead><tbody>${packages.map(item => `<tr><td>${esc(item.name)}</td><td>${formatBytes(item.size)}</td><td><code>${esc((item.sha256 || '').slice(0,16))}</code></td></tr>`).join('')}</tbody></table>` : '<p>No Bothy release ZIPs were found in /home/user.</p>';
  }
  function renderRoutes() {
    const filter = ($('#platformRouteFilter').value || '').toLowerCase();
    const routes = (state.routes?.routes || []).filter(item => `${item.route} ${item.title} ${item.page}`.toLowerCase().includes(filter));
    $('#platformRouteRows').innerHTML = routes.map(item => `<tr><td><code>${esc(item.route)}</code></td><td>${esc(item.title || item.page || '—')}</td><td>${item.has_header ? (item.header_hash === state.routes.canonical_header_hash ? 'matched' : 'drift') : 'none'}</td><td>${Number(item.styles?.length||0)+Number(item.scripts?.length||0)}</td></tr>`).join('');
  }
  function renderAssets() {
    const a = state.assets || {}, candidates = a.candidates || [];
    badge($('#platformAssetCount'), `${candidates.length} candidate${candidates.length===1?'':'s'}`, candidates.length ? 'warn' : 'ok');
    $('#platformAssetList').innerHTML = candidates.length ? candidates.slice(0,100).map(item => `<div class="cd-platform-list-item"><div><strong>${esc(item.path)}</strong><small>${formatBytes(item.size)} · ${esc(item.reason || '')}</small></div><code>${esc((item.sha256||'').slice(0,10))}</code></div>`).join('') : '<p>No conservative obsolete-asset candidates were found.</p>';
  }
  async function loadAll() {
    badge($('#platformManifestState'), 'loading');
    try {
      const [status,releases,routes,assets,audit,browser] = await Promise.all([
        api().get('/api/platform/status'), api().get('/api/platform/releases'), api().get('/api/platform/routes'),
        api().get('/api/platform/assets'), api().get('/api/platform/audit'), api().get('/api/platform/browser-tests')
      ]);
      Object.assign(state,{status,releases,routes,assets,audit,browser});
      renderOverview(); renderReleases(); renderRoutes(); renderAssets();
    } catch (error) {
      badge($('#platformManifestState'), 'offline', 'fail');
      $('#platformFooterState').textContent = error.message || 'Platform API unavailable';
    }
  }
  async function runAction(action, button) {
    const endpoint = {audit:'audit','browser-test':'browser-test',screenshots:'screenshots'}[action];
    if (!endpoint) return;
    button.disabled = true; badge($('#platformActionState'), 'working');
    $('#platformActionOutput').textContent = 'Working…';
    try {
      const result = await api().post(`/api/platform/actions/${endpoint}`, {}, { timeout: 900000 });
      $('#platformActionOutput').textContent = JSON.stringify(result, null, 2);
      badge($('#platformActionState'), result.ok || result.command_ok ? 'completed' : 'attention', result.ok || result.command_ok ? 'ok' : 'warn');
      await loadAll();
    } catch (error) {
      $('#platformActionOutput').textContent = error.message || String(error);
      badge($('#platformActionState'), 'failed', 'fail');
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
    window.addEventListener('bothyLanguageChanged',()=>{renderOverview();renderRoutes();});
    new MutationObserver(()=>renderOverview()).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  });
})();
