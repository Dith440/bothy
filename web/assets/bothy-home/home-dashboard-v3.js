// BOTHY_RELEASE3A_HOME_HEALTH_V1
(function () {
  'use strict';
  if (window.__BOTHY_HOME_HEALTH_V3__) return;
  window.__BOTHY_HOME_HEALTH_V3__ = true;
  if (document.body && document.body.dataset.page !== 'home') return;

  // Card status: short words, in the interface language.
  const LABELS = {
    en: { active: 'Running', disabled: 'Off', inactive: 'Not running', failed: 'Error', unknown: 'Unknown',
          libraries: (n) => n === 1 ? '1 library' : `${n} libraries`, noZims: 'No ZIM files yet', mapSize: (gb) => `${gb} GB`, mapReady: 'Ready', mapMissing: 'No map data',
          mapInvalid: 'Map data damaged' },
    de: { active: 'Läuft', disabled: 'Aus', inactive: 'Nicht aktiv', failed: 'Fehler', unknown: 'Unbekannt',
          libraries: (n) => n === 1 ? '1 Bibliothek' : `${n} Bibliotheken`, noZims: 'Noch keine ZIM-Dateien', mapSize: (gb) => `${gb} GB`, mapReady: 'Bereit', mapMissing: 'Keine Kartendaten',
          mapInvalid: 'Kartendaten beschädigt' }
  };
  const L = () => LABELS[String(localStorage.getItem('bothy.lang') || document.documentElement.lang || 'en').toLowerCase().startsWith('de') ? 'de' : 'en'];
  let lastStatus = null;

  const text = (selector, value) => {
    document.querySelectorAll(selector).forEach((node) => {
      const next = String(value ?? '--');
      if (node.textContent !== next) node.textContent = next;
    });
  };

  // The last backup is too old, or the planned one didn't work: a notice that leads to Settings > Backup. A Bothy
  // that never had a backup only shows it in the status, so a new one doesn't start with a warning.
  const NOTICE_KEY = 'bothy.home.backup-notice.v1';  // hidden until this time
  const WEEK = 7 * 86400000;
  const say = (en, de) => L() === LABELS.de ? de : en;
  const madeAgo = (backup) => {
    const days = Math.floor(Number(backup.age_seconds) / 86400);
    return new Intl.RelativeTimeFormat(L() === LABELS.de ? 'de' : 'en', { numeric: 'auto' }).format(-days, 'day');
  };
  const backupMessage = (backup) => {
    const auto = backup.automatic || {};
    const known = Number.isFinite(backup.age_seconds);
    if (auto.state === 'failed') {
      return [say("The last automatic backup didn't work", 'Die letzte automatische Sicherung hat nicht geklappt'),
        known ? say(`Newest backup: ${madeAgo(backup)}.`, `Neueste Sicherung: ${madeAgo(backup)}.`) : say('There is no backup yet.', 'Es gibt noch keine Sicherung.')];
    }
    if (!backup.too_old) return null;
    const title = known ? say(`Last backup: ${madeAgo(backup)}`, `Letzte Sicherung: ${madeAgo(backup)}`) : say('No backup yet', 'Noch keine Sicherung');
    return [title, auto.state === 'waiting' ? say('Bothy is waiting for your USB drive. Plug it in to back up.', 'Bothy wartet auf dein USB-Laufwerk. Steck es zum Sichern ein.')
      : say('Time for a new one, so nothing gets lost.', 'Zeit für eine neue, damit nichts verloren geht.')];
  };
  const backupNotice = (backup) => {
    const box = document.querySelector('[data-home-backup-notice]');
    if (!box) return;
    const message = backupMessage(backup);
    let until = 0;
    try { until = Number(localStorage.getItem(NOTICE_KEY)) || 0; } catch (_) { /* shown every time */ }
    const now = Date.now();
    box.hidden = !message || (until > now && until <= now + WEEK);
    if (box.hidden) return;
    text('[data-home-backup-title]', message[0]);
    text('[data-home-backup-text]', message[1]);
    text('[data-home-backup-open]', say('Open backups', 'Sicherungen öffnen'));
    const hide = box.querySelector('[data-home-backup-hide]');
    const label = say('Hide for a week', 'Eine Woche ausblenden');
    if (hide && hide.title !== label) { hide.title = label; hide.setAttribute('aria-label', label); }
  };
  // The status is in English; what it says about backups is shown in the chosen language.
  const healthSummary = (health, backup) => {
    const issues = Array.isArray(health.issues) ? health.issues : [];
    const first = issues[0];
    if (!/^backup-/.test(first?.code || '')) return health.summary;
    const message = first.code === 'backup-missing' ? [say('No backup yet', 'Noch keine Sicherung')] : backupMessage(backup);
    if (!message) return health.summary;
    return issues.length === 1 ? message[0] : `${message[0]} · +${issues.length - 1} ${say('more', 'weitere')}`;
  };

  const normalizeService = (data, name) => {
    const detail = data?.service_detail?.[name] || data?.service_details?.[name];
    if (detail && typeof detail === 'object') {
      const raw = String(detail.classification || detail.state || detail.active || 'unknown').toLowerCase();
      if (raw === 'active' || raw === 'ready') return { state: 'active', detail };
      if (raw === 'disabled' || raw === 'masked') return { state: 'disabled', detail };
      if (raw === 'failed' || raw === 'error') return { state: 'failed', detail };
      if (raw === 'inactive' || raw === 'deactivating') {
        return { state: detail.intended === 'disabled' || detail.enabled === 'disabled' ? 'disabled' : 'inactive', detail };
      }
      return { state: raw, detail };
    }
    const raw = String(data?.services?.[name] ?? data?.services?.[name.replace(/\.socket$|\.service$/, '')] ?? 'unknown').toLowerCase();
    if (raw === 'active') return { state: 'active', detail: {} };
    if (raw === 'failed') return { state: 'failed', detail: {} };
    if (raw === 'inactive' || raw === 'disabled') return { state: raw, detail: {} };
    return { state: 'unknown', detail: {} };
  };

  const serviceCardLabel = (data, service, state) => {
    const t = L();
    if (service === 'bothy-kiwix' && state === 'active') {
      const count = Number(data?.kiwix_inventory?.count);
      if (Number.isFinite(count) && count > 0) return t.libraries(count);
      if (Number.isFinite(count) && count === 0 && data?.kiwix_inventory?.available !== false) return t.noZims;
    }
    return t[state] || t.inactive;
  };

  const applyStatus = (data) => {
    if (!data || typeof data !== 'object') return;
    lastStatus = data;

    const backup = data.backup || {};
    const backupLabel = backup.label || backup.age_display || backup.status || '--';
    text('[data-home-backup]', backupLabel);
    document.querySelectorAll('[data-home-backup]').forEach((node) => { node.title = backupLabel; });

    const kiwixState = normalizeService(data, 'bothy-kiwix').state;
    const kiwixCount = Number(data?.kiwix_inventory?.count);
    text('[data-cf-kiwix]', kiwixState === 'active' && Number.isFinite(kiwixCount) && kiwixCount > 0 ? `${kiwixCount} ready` : kiwixState === 'active' && kiwixCount === 0 ? 'no ZIM files' : (kiwixState === 'disabled' ? 'disabled' : kiwixState));
    const aiState = normalizeService(data, 'bothy-ask').state;
    text('[data-cf-ai]', aiState === 'active' ? 'active' : aiState === 'disabled' ? 'disabled' : aiState);

    const health = data.health || {};
    const summary = document.querySelector('[data-home-health-summary]');
    if (summary) {
      summary.dataset.level = health.level || 'unknown';
      summary.textContent = healthSummary(health, backup) || 'Status information received.';
    }
    backupNotice(backup);

    document.querySelectorAll('.cf-card[data-home-kind]').forEach((card) => {
      const output = card.querySelector('[data-home-card-state]');
      let state = 'ready';
      let label = output?.textContent || 'Ready';
      const kind = card.dataset.homeKind;

      if (kind === 'service') {
        const service = card.dataset.homeService || '';
        const normalized = normalizeService(data, service);
        state = normalized.state;
        label = serviceCardLabel(data, service, state);
      } else if (kind === 'resource' && card.dataset.homeResource === 'maps') {
        const map = data.map_data || {};
        if (map.valid === true) {
          state = 'ready';
          label = map.size_gb ? L().mapSize(map.size_gb) : L().mapReady;
        } else if (map.exists === false) {
          state = 'failed';
          label = L().mapMissing;
        } else if (map.valid === false) {
          state = 'failed';
          label = L().mapInvalid;
        } else {
          state = 'unknown';
          label = L().unknown;
        }
      } else if (kind === 'static') {
        state = 'ready';
      }

      if (state === 'inactive') state = 'attention';
      card.dataset.homeState = state;
      if (output) output.textContent = label;
    });
  };

  const requestStatus = async (selfTest = false) => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), selfTest ? 6500 : 3000);
    try {
      const url = selfTest ? '/api/status?self_test=1&fresh=1' : '/api/status';
      const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } finally {
      window.clearTimeout(timer);
    }
  };

  const dialog = () => document.getElementById('homeSelfTestDialog');
  const resultsNode = () => document.querySelector('[data-home-self-test-results]');
  const summaryNode = () => document.querySelector('[data-home-self-test-summary]');

  const resultRow = (name, result, detail) => {
    const row = document.createElement('div');
    row.className = 'cd-home-test-row';
    row.dataset.result = result;
    row.setAttribute('role', 'listitem');

    const indicator = document.createElement('span');
    indicator.className = 'cd-home-test-indicator';
    indicator.setAttribute('aria-hidden', 'true');

    const label = document.createElement('span');
    label.className = 'cd-home-test-name';
    label.textContent = name;

    const status = document.createElement('span');
    status.className = 'cd-home-test-detail';
    status.textContent = detail;

    row.append(indicator, label, status);
    return row;
  };

  const fetchCheck = async (name, url, options = {}) => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), options.timeout || 5000);
    try {
      const response = await fetch(url, {
        method: 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
        signal: controller.signal,
        headers: options.headers || {}
      });
      if (!response.ok) return { name, result: 'fail', detail: `HTTP ${response.status}` };
      if (options.expectJson) {
        const value = await response.json();
        if (!value || typeof value !== 'object') return { name, result: 'fail', detail: 'Invalid JSON' };
      }
      return { name, result: 'pass', detail: 'OK' };
    } catch (error) {
      const detail = error?.name === 'AbortError' ? 'Timed out' : 'Unavailable';
      return { name, result: 'fail', detail };
    } finally {
      window.clearTimeout(timer);
    }
  };

  const verifyManifestCritical = async () => {
    try {
      const response = await fetch(`/bothy-web-manifest.json?verify=${Date.now()}`, { cache: 'no-store' });
      if (!response.ok) throw new Error(`manifest HTTP ${response.status}`);
      const manifest = await response.json();
      const files = Array.isArray(manifest.files) ? manifest.files : [];
      if (manifest.schema !== 3 || files.length !== Number(manifest.file_count)) throw new Error('manifest structure mismatch');
      const critical = Array.isArray(manifest.critical) ? manifest.critical : [];
      if (!critical.length) throw new Error('critical file list missing');
      for (const item of critical) {
        const fileResponse = await fetch(`/${item.path}?verify=${Date.now()}`, { cache: 'no-store' });
        if (!fileResponse.ok) throw new Error(`${item.path}: HTTP ${fileResponse.status}`);
        const buffer = await fileResponse.arrayBuffer();
        if (buffer.byteLength !== Number(item.size)) throw new Error(`${item.path}: size mismatch`);
        const hash = await window.bothySha256(buffer);
        if (hash !== item.sha256) throw new Error(`${item.path}: SHA-256 mismatch`);
      }
      return { name: 'Web manifest integrity', result: 'pass', detail: `${critical.length} critical file(s) verified` };
    } catch (error) {
      return { name: 'Web manifest integrity', result: 'fail', detail: error.message || 'Verification failed' };
    }
  };

  const serverChecks = (data) => {
    const checks = [];
    const self = data?.self_test || {};
    const files = Array.isArray(self.critical_files) ? self.critical_files : [];
    files.forEach((item) => {
      checks.push({
        name: item.label || item.path || 'Critical file',
        result: item.ok ? 'pass' : 'fail',
        detail: item.ok ? 'Present' : (item.error || 'Missing')
      });
    });

    const map = data?.map_data || {};
    checks.push({
      name: 'PMTiles basemap',
      result: map.valid ? 'pass' : 'fail',
      detail: map.valid ? `v${map.version || 3} · ${map.size_gb || '?'} GB` : (map.status || 'Invalid or missing')
    });

    const inventory = data?.kiwix_inventory || {};
    checks.push({
      name: 'Kiwix inventory',
      result: Number(inventory.count) > 0 ? 'pass' : 'fail',
      detail: `${Number(inventory.count) || 0} ZIM file(s)`
    });

    const backup = data?.backup || {};
    checks.push({
      name: 'Latest core/state backup',
      result: backup.status === 'verified' ? 'pass' : backup.status === 'missing' ? 'warn' : 'fail',
      detail: backup.label || backup.status || 'Unknown'
    });

    const manifest = self.manifest || data?.web_manifest || {};
    checks.push({
      name: 'Web manifest',
      result: manifest.available ? 'pass' : 'warn',
      detail: manifest.available ? `${manifest.file_count || '?'} files · ${manifest.release || 'generated'}` : 'Not generated yet'
    });
    return checks;
  };

  const dynamicRouteChecks = (data) => {
    const checks = [
      ['Home page', '/'],
      ['Medical dashboard', '/medical/'],
      ['Offline map interface', '/maps/viewer.html'],
      ['Library interface', '/kiwix/'],
      ['Mesh interface', '/mesh/'],
      ['Field Notes', '/ops/'],
      ['Field Tools', '/tools/'],
      ['Translator interface', '/translate/'],
      ['Media interface', '/media/'],
      ['Vault interface', '/vault/'],
      ['Knowledge interface', '/knowledge/'],
      ['Settings interface', '/settings/'],
      ['Read-only status API', '/api/status', { expectJson: true }],
      ['Ask AI or disabled fallback', '/ask/']
    ];

    const optional = [
      ['Native Kiwix service', 'bothy-kiwix', '/kiwix-native/'],
      ['Mesh read API', 'bothy-meshtastic-demo', '/api/mesh/status', { expectJson: true }],
      ['Media read API', 'bothy-media-api', '/api/media/status', { expectJson: true }],
      ['Translator read API', 'bothy-translator-api', '/api/translate/status', { expectJson: true }]
    ];

    const skipped = [];
    optional.forEach(([name, service, url, options]) => {
      const normalized = normalizeService(data, service);
      if (normalized.state === 'active') checks.push([name, url, options || {}]);
      else skipped.push({ name, result: 'skip', detail: normalized.state === 'disabled' ? 'Disabled by profile' : 'Service inactive' });
    });
    return { checks, skipped };
  };

  let testRunning = false;
  const runSelfTest = async () => {
    if (testRunning) return;
    testRunning = true;
    const root = resultsNode();
    const summary = summaryNode();
    const runButton = document.querySelector('[data-home-self-test-run]');
    if (root) root.replaceChildren();
    if (summary) summary.textContent = 'Running read-only checks…';
    if (runButton) runButton.disabled = true;

    const output = [];
    try {
      const data = await requestStatus(true);
      applyStatus(data);
      output.push(...serverChecks(data));
      const routes = dynamicRouteChecks(data);
      const routeResults = await Promise.all(routes.checks.map(([name, url, options]) => fetchCheck(name, url, options || {})));
      output.push(...routeResults, ...routes.skipped);
      output.push(await verifyManifestCritical());
    } catch (error) {
      output.push({ name: 'Detailed system status', result: 'fail', detail: error?.name === 'AbortError' ? 'Timed out' : 'Unavailable' });
    }

    output.forEach((item) => root?.appendChild(resultRow(item.name, item.result, item.detail)));
    const passed = output.filter((item) => item.result === 'pass').length;
    const failed = output.filter((item) => item.result === 'fail').length;
    const warnings = output.filter((item) => item.result === 'warn').length;
    const skipped = output.filter((item) => item.result === 'skip').length;
    if (summary) {
      summary.textContent = failed
        ? `${passed} passed · ${warnings} warning(s) · ${skipped} skipped · ${failed} failed`
        : `${passed} passed · ${warnings} warning(s) · ${skipped} skipped · no failures`;
    }
    testRunning = false;
    if (runButton) runButton.disabled = false;
  };

  const openSelfTest = () => {
    const modal = dialog();
    if (!modal) return;
    if (typeof modal.showModal === 'function') modal.showModal();
    else modal.setAttribute('open', '');
    runSelfTest();
  };

  // The search field opens the search page. The words go behind the #, so they are never sent to the server or logged.
  const bootSearch = () => {
    const form = document.querySelector('[data-home-search]'), input = document.querySelector('[data-home-search-input]');
    if (!form || !input) return;
    const label = () => {
      const text = document.documentElement.lang === 'de' ? 'Diesen Bothy durchsuchen' : 'Search this Bothy';
      input.placeholder = text;
      input.setAttribute('aria-label', text);
    };
    label();
    window.addEventListener('bothyLanguageChanged', label);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const words = input.value.trim();
      window.location.href = '/search/' + (words ? '#q=' + encodeURIComponent(words) : '');
    });
  };

  const boot = () => {
    bootSearch();
    window.addEventListener('bothyStatus', (event) => applyStatus(event.detail));
    window.addEventListener('bothyLanguageChanged', () => { if (lastStatus) applyStatus(lastStatus); });
    document.querySelector('[data-home-self-test-open]')?.addEventListener('click', openSelfTest);
    document.querySelector('[data-home-self-test-run]')?.addEventListener('click', runSelfTest);
    document.querySelector('[data-home-backup-hide]')?.addEventListener('click', () => {
      try { localStorage.setItem(NOTICE_KEY, String(Date.now() + WEEK)); } catch (_) { /* only hidden for now */ }
      document.querySelector('[data-home-backup-notice]').hidden = true;
    });
    dialog()?.addEventListener('click', (event) => {
      const modal = dialog();
      if (modal && event.target === modal) modal.close();
    });
    window.setTimeout(async () => {
      if (lastStatus || document.hidden) return;
      try { applyStatus(await requestStatus(false)); } catch (_) {
        const summary=document.querySelector('[data-home-health-summary]');
        if(summary&&!summary.dataset.level){
          summary.dataset.level='unknown';
          summary.textContent=document.documentElement.lang==='de'?'Gerätestatus nicht erreichbar. Lokale Werkzeuge sind weiterhin verfügbar.':'Device status unavailable. Local tools are still available.';
        }
        /* The shared runtime retries and replaces this state on recovery. */
      }
    }, 2450);
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();

/* Home order is local to this browser. Move the original cards to retain app
   availability, translations, status hooks and keyboard order. */
(function () {
  'use strict';
  const main = document.querySelector('.case-home');
  if (!main) return;
  const cards = new Map([...main.querySelectorAll('a[data-home-id]')].map(a => [a.dataset.homeId, a]));
  const grids = [...main.querySelectorAll('.case-section .cf-grid')];
  if (!grids.length || !cards.size) return;
  const de = () => document.documentElement.lang === 'de';
  const t = (en, german) => de() ? german : en;
  const key = 'bothy.home.layout.v1';
  const defaults = [...cards.keys()];
  const capacities = grids.map(g => g.querySelectorAll('a[data-home-id]').length);
  function clean(list) {
    const seen = new Set(), rows = [];
    for (const row of [...(Array.isArray(list) ? list : []), ...defaults.map(id => ({id}))]) {
      if (!cards.has(row?.id) || seen.has(row.id)) continue;
      seen.add(row.id);
      rows.push({id:row.id, pin:!!row.pin, hide:!!row.hide});
    }
    return rows;
  }
  let layout = clean();
  try { layout = clean(JSON.parse(localStorage.getItem(key))); } catch (_) {}
  function apply() {
    const priority = window.BothyDeck?.mode().apps || [];
    const ordered = [...layout.filter(r=>r.pin), ...layout.filter(r=>!r.pin)];
    const ranked = priority.map(id=>ordered.find(r=>r.id===id)).filter(Boolean);
    const display = [...ranked,...ordered.filter(r=>!ranked.includes(r))];
    const custom = priority.length || layout.some((r,i) => r.pin || r.hide || r.id !== defaults[i]);
    const sections = grids.map(g => g.closest('.case-section'));
    // Keep the original headings for the default grouping.
    sections.forEach((s,i) => {
      s.classList.toggle('deck-custom-grid',custom);
      s.classList.toggle('deck-unused',custom && i !== 0);
    });
    let cursor = 0;
    for (let i=0; i<grids.length; i++) {
      const group = custom ? (i ? [] : display) : layout.slice(cursor,cursor+capacities[i]);
      cursor += capacities[i];
      for (const r of group) {
        const card = cards.get(r.id);
        card.classList.toggle('deck-hidden',r.hide);
        card.classList.toggle('deck-pinned',r.pin && !r.hide);
        grids[i].append(card);
      }
    }
  }
  apply();
  window.addEventListener('bothyMode',apply);
  const bar = document.createElement('div');
  bar.className = 'deck-home-bar';
  bar.innerHTML = '<button type="button" class="cf-btn" data-quick-settings></button><button type="button" class="cf-btn" id="deckArrange"></button>';
  main.querySelector('.case-home-hero').append(bar);
  const activity=document.createElement('button');
  activity.type='button';activity.className='cf-btn';activity.dataset.activityOpen='';
  activity.textContent=t('Activity','Aktivität');bar.append(activity);
  const open=bar.querySelector('#deckArrange');
  const label=()=>{bar.firstElementChild.textContent=t('Quick settings','Schnelleinstellungen');open.textContent=t('Customize Home','Startseite anpassen')};
  label(); window.addEventListener('bothyLanguageChanged',label);
  open.onclick=()=>{
    const d=document.createElement('dialog');
    d.className='deck-sheet';d.id='deckLayout';d.setAttribute('aria-labelledby','deckLayoutTitle');
    d.innerHTML='<header><h2 id="deckLayoutTitle"></h2><p></p></header><div class="deck-list"></div><footer><button type="button" class="cf-btn" data-reset></button><button type="button" class="cf-btn primary" data-save></button></footer>';
    d.querySelector('h2').textContent=open.textContent;
    const hint=d.querySelector('p');
    hint.textContent=t('Pinned apps come first. Changes apply to this browser.','Angeheftete Apps zuerst. Gilt für diesen Browser.');
    const list=d.querySelector('.deck-list');
    let draft=clean(layout);
    const render=(focusId,action)=>{
      list.replaceChildren();
      draft.sort((a,b)=>Number(b.pin)-Number(a.pin));
      let focus;
      draft.forEach((r,i)=>{
        const row=document.createElement('div');
        row.className='deck-row';
        const title=document.createElement('strong');
        title.textContent=cards.get(r.id).querySelector('h2').textContent;
        row.append(title);
        function control(id,text,desc,callback,disabled=false) {
          const b=document.createElement('button');
          b.className='cf-btn'; b.type='button'; b.dataset.move=id;
          b.textContent=text; b.title=desc; b.setAttribute('aria-label',desc+' · '+title.textContent);
          b.disabled=disabled;
          b.onclick=()=>{callback();render(r.id,id)};
          if (focusId===r.id && id===action) focus=b;
          row.append(b);return b;
        }
        control('pin',r.pin?t('Unpin','Lösen'):t('Pin','Fix'),r.pin?t('Unpin','Lösen'):t('Pin','Anheften'),()=>{r.pin=!r.pin;r.hide=false}).setAttribute('aria-pressed',String(r.pin));
        for(const n of [-1,1]) {
          const j=i+n;
          control(n<0?'up':'down',n<0?'↑':'↓',n<0?t('Move up','Nach oben'):t('Move down','Nach unten'),()=>{[draft[i],draft[j]]=[draft[j],draft[i]]},draft[j]?.pin!==r.pin);
        }
        control('visible',r.hide?t('Show','Zeigen'):t('Hide','Aus'),r.hide?t('Show','Anzeigen'):t('Hide','Ausblenden'),()=>{r.hide=!r.hide;r.pin=false});
        row.classList.toggle('is-muted',r.hide);
        list.append(row);
      });
      if(focus) (focus.disabled?focus.parentElement.querySelector('button'):focus).focus({preventScroll:true});
    };
    const reset=d.querySelector('[data-reset]'),save=d.querySelector('[data-save]');
    reset.textContent=t('Reset','Zurücksetzen');reset.onclick=()=>{draft=clean();render()};
    save.textContent=t('Save','Speichern');save.onclick=()=>{
      if(draft.every(r=>r.hide || (!['ask','translate'].includes(r.id) && window.BOTHY_APPS_OFF?.includes(r.id)))){hint.textContent=t('Keep at least one app visible.','Mindestens eine App anzeigen.');return}
      try{localStorage.setItem(key,JSON.stringify(draft))}catch(_){hint.textContent=t('Unable to save.','Speichern nicht möglich.');return}
      layout=draft;apply();d.close();
    };
    render();document.body.append(d);d.addEventListener('close',()=>{d.remove();open.focus()},{once:true});d.showModal();
  };
})();
