/* CYBERDECK_RELEASE5B_REFERENCE_ASSURANCE_V1 */
(() => {
  'use strict';

  const stateByRoot = new WeakMap();
  const commonLabels = {
    en: {
      kicker: 'SOURCE ASSURANCE', title: 'Search original source pages',
      lead: 'Search runs entirely on this Cyberdeck and opens the exact physical PDF page.',
      query: 'Search source pages', placeholder: 'Enter two or more characters…', search: 'Search pages', clear: 'Clear',
      loadingManifest: 'Loading source manifest…', loadingIndex: 'Loading offline page index…',
      ready: 'Offline index ready', docs: 'documents', pages: 'pages', indexed: 'indexed',
      checksum: 'SHA-256', openPage: 'Open page', openDocument: 'Open document', page: 'Page',
      sourceFiles: 'Source files and provenance', noResults: 'No matching source pages.',
      enterQuery: 'Enter a search term to search the original PDFs.', results: 'results', result: 'result',
      limited: 'Showing the first 60 ranked results.', failed: 'The local source index could not be loaded.',
      retry: 'Retry', current: 'Current in local dashboard', review: 'Review due', archived: 'Archived',
      manufacturer: 'Manufacturer guide', historical: 'Historical', modern: 'Modern reference', mixed: 'Mixed / high consequence',
      ownerMissing: 'Review owner not assigned', localCopy: 'Local copy', scope: 'Scope and review warning',
      size: 'Size', year: 'Year', identifier: 'Identifier', license: 'License/status', checksumRecorded: 'Checksum recorded',
      exactPage: 'Exact PDF page', searchHint: 'Tip: use specific terms; all words must appear on the same page.',
      indexEmpty: 'The index contains no searchable page text.', unavailable: 'Unavailable'
    },
    de: {
      kicker: 'QUELLENPRÜFUNG', title: 'Originalquellen seitenweise durchsuchen',
      lead: 'Die Suche läuft vollständig auf diesem Cyberdeck und öffnet die genaue physische PDF-Seite.',
      query: 'Quellseiten durchsuchen', placeholder: 'Mindestens zwei Zeichen eingeben…', search: 'Seiten suchen', clear: 'Leeren',
      loadingManifest: 'Quellenmanifest wird geladen…', loadingIndex: 'Offline-Seitenindex wird geladen…',
      ready: 'Offline-Index bereit', docs: 'Dokumente', pages: 'Seiten', indexed: 'indexiert',
      checksum: 'SHA-256', openPage: 'Seite öffnen', openDocument: 'Dokument öffnen', page: 'Seite',
      sourceFiles: 'Quelldateien und Herkunft', noResults: 'Keine passenden Quellseiten.',
      enterQuery: 'Suchbegriff eingeben, um die Original-PDFs zu durchsuchen.', results: 'Treffer', result: 'Treffer',
      limited: 'Die ersten 60 bewerteten Treffer werden angezeigt.', failed: 'Der lokale Quellenindex konnte nicht geladen werden.',
      retry: 'Erneut versuchen', current: 'Im lokalen Dashboard aktuell', review: 'Prüfung fällig', archived: 'Archiviert',
      manufacturer: 'Herstelleranleitung', historical: 'Historisch', modern: 'Moderne Referenz', mixed: 'Gemischt / risikoreich',
      ownerMissing: 'Prüfverantwortung nicht zugewiesen', localCopy: 'Lokale Kopie', scope: 'Geltungs- und Prüfhinweis',
      size: 'Größe', year: 'Jahr', identifier: 'Kennung', license: 'Lizenz/Status', checksumRecorded: 'Prüfsumme erfasst',
      exactPage: 'Genaue PDF-Seite', searchHint: 'Tipp: spezifische Begriffe verwenden; alle Wörter müssen auf derselben Seite vorkommen.',
      indexEmpty: 'Der Index enthält keinen durchsuchbaren Seitentext.', unavailable: 'Nicht verfügbar'
    }
  };

  function language() {
    try { return localStorage.getItem('cyberdeck.lang') === 'de' ? 'de' : 'en'; }
    catch { return document.documentElement.lang === 'de' ? 'de' : 'en'; }
  }
  function labels(extra = {}) {
    const lang = language();
    return Object.assign({}, commonLabels[lang], (extra[lang] || {}));
  }
  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function normalize(value) {
    return String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().replace(/ß/g, 'ss').replace(/\s+/g, ' ').trim();
  }
  function bytes(value) {
    const n = Number(value) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / 1024 ** 2).toFixed(1)} MB`;
  }
  function titleOf(doc) {
    const lang = language();
    return typeof doc.title === 'object' ? (doc.title[lang] || doc.title.en || Object.values(doc.title)[0]) : String(doc.title || doc.file || 'PDF');
  }
  function scopeOf(value) {
    const lang = language();
    if (typeof value === 'object' && value) return value[lang] || value.en || Object.values(value)[0] || '';
    return String(value || '');
  }
  function statusLabel(doc, l) {
    const raw = String(doc.status || '').toLowerCase();
    if (raw === 'current') return l.current;
    if (raw === 'review') return l.review;
    if (raw === 'archived') return l.archived;
    if (raw === 'manufacturer') return l.manufacturer;
    if (raw.includes('historical')) return l.historical;
    if (raw.includes('modern')) return l.modern;
    if (raw.includes('mixed')) return l.mixed;
    return raw || l.localCopy;
  }
  function statusClass(doc) {
    const raw = String(doc.status || '').toLowerCase();
    if (raw === 'current' || raw.includes('modern')) return 'ok';
    if (raw === 'review' || raw.includes('mixed')) return 'warn';
    if (raw === 'archived' || raw.includes('historical')) return 'archive';
    if (raw === 'manufacturer') return 'info';
    return 'neutral';
  }
  function viewerUrl(config, doc, page = 1) {
    const params = new URLSearchParams();
    params.set('src', doc.url);
    params.set('title', titleOf(doc));
    params.set('page', String(page));
    params.set('back', config.backUrl || location.pathname);
    return `${config.viewerPath}?${params.toString()}`;
  }
  function tokenPattern(tokens) {
    if (!tokens.length) return null;
    return new RegExp(`(${tokens.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'ig');
  }
  function highlighted(text, tokens) {
    const pattern = tokenPattern(tokens);
    if (!pattern) return escapeHtml(text);
    let last = 0; let output = '';
    String(text).replace(pattern, (match, _group, offset) => {
      output += escapeHtml(String(text).slice(last, offset));
      output += `<mark>${escapeHtml(match)}</mark>`;
      last = offset + match.length;
      return match;
    });
    output += escapeHtml(String(text).slice(last));
    return output;
  }
  function snippet(text, tokens) {
    const raw = String(text || '').replace(/\s+/g, ' ').trim();
    if (!raw) return '';
    const n = normalize(raw);
    let pos = -1;
    for (const token of tokens) {
      const found = n.indexOf(token);
      if (found >= 0 && (pos < 0 || found < pos)) pos = found;
    }
    const start = Math.max(0, pos < 0 ? 0 : pos - 120);
    const end = Math.min(raw.length, start + 360);
    return `${start > 0 ? '…' : ''}${raw.slice(start, end)}${end < raw.length ? '…' : ''}`;
  }
  function documentSearchText(doc) {
    return normalize([titleOf(doc), doc.file, doc.code, doc.identifier, doc.year, doc.source_type].filter(Boolean).join(' '));
  }
  function searchRows(state, query) {
    const phrase = normalize(query);
    const tokens = [...new Set(phrase.split(/[^\p{L}\p{N}]+/u).filter(t => t.length >= 2))].slice(0, 8);
    if (!tokens.length) return {tokens, total:0, rows:[]};
    const scored = [];
    for (const row of state.searchRows) {
      const [docIndex, page, text, normalizedText] = row;
      const doc = state.manifest.documents[docIndex];
      if (!doc) continue;
      const titleText = state.docSearch[docIndex];
      if (!tokens.every(t => normalizedText.includes(t) || titleText.includes(t))) continue;
      let score = normalizedText.includes(phrase) ? 80 : 0;
      for (const token of tokens) {
        let p = 0; let count = 0;
        while ((p = normalizedText.indexOf(token, p)) >= 0 && count < 8) { count += 1; p += token.length; }
        score += count * 3;
        if (titleText.includes(token)) score += 12;
      }
      score += Math.max(0, 5 - page / 100);
      scored.push({docIndex, page, text, score});
    }
    scored.sort((a,b) => b.score - a.score || a.docIndex - b.docIndex || a.page - b.page);
    return {tokens, total:scored.length, rows:scored.slice(0,60)};
  }

  function panelMarkup(state) {
    const l = labels(state.config.labels);
    return `<div class="cdref-head">
      <div><p class="cdref-kicker">${escapeHtml(l.kicker)}</p><h3>${escapeHtml(l.title)}</h3><p>${escapeHtml(l.lead)}</p></div>
      <div class="cdref-badges" data-cdref-summary><span>${escapeHtml(l.loadingManifest)}</span></div>
    </div>
    <aside class="cdref-scope" data-cdref-scope hidden><strong>${escapeHtml(l.scope)}</strong><span></span></aside>
    <form class="cdref-search" data-cdref-form role="search">
      <label><span class="cdref-sr-only">${escapeHtml(l.query)}</span><input data-cdref-input type="search" autocomplete="off" spellcheck="false" placeholder="${escapeHtml(l.placeholder)}" minlength="2" maxlength="120"></label>
      <button type="submit" class="cdref-primary" data-cdref-submit>${escapeHtml(l.search)}</button>
      <button type="button" data-cdref-clear>${escapeHtml(l.clear)}</button>
    </form>
    <p class="cdref-hint">${escapeHtml(l.searchHint)}</p>
    <div class="cdref-status" data-cdref-status aria-live="polite">${escapeHtml(l.enterQuery)}</div>
    <div class="cdref-results" data-cdref-results></div>
    <details class="cdref-sources" data-cdref-sources><summary>${escapeHtml(l.sourceFiles)}</summary><div class="cdref-source-grid" data-cdref-source-grid></div></details>`;
  }

  function renderManifest(state) {
    const l = labels(state.config.labels);
    const m = state.manifest;
    const summary = state.root.querySelector('[data-cdref-summary]');
    summary.innerHTML = `<span class="ok">${m.document_count} ${escapeHtml(l.docs)}</span><span>${m.page_count} ${escapeHtml(l.pages)}</span><span>${escapeHtml(l.checksumRecorded)}</span>`;
    const scope = state.root.querySelector('[data-cdref-scope]');
    scope.hidden = false;
    scope.querySelector('span').textContent = scopeOf(m.content_scope);
    const grid = state.root.querySelector('[data-cdref-source-grid]');
    grid.innerHTML = m.documents.map(doc => {
      const year = doc.year || doc.digital_year || '—';
      const license = doc.license ? `<span><b>${escapeHtml(l.license)}:</b> ${escapeHtml(doc.license)}</span>` : '';
      return `<article class="cdref-source-card" data-cdref-source="${escapeHtml(doc.id)}">
        <div class="cdref-source-title"><span class="cdref-state ${statusClass(doc)}">${escapeHtml(statusLabel(doc,l))}</span><h4>${escapeHtml(titleOf(doc))}</h4></div>
        <p>${escapeHtml(scopeOf(doc.summary || doc.scope || ''))}</p>
        <div class="cdref-source-meta">
          <span><b>${escapeHtml(l.year)}:</b> ${escapeHtml(year)}</span>
          <span><b>${escapeHtml(l.identifier)}:</b> ${escapeHtml(doc.identifier || doc.code || l.localCopy)}</span>
          <span><b>${escapeHtml(l.pages)}:</b> ${doc.pages}</span>
          <span><b>${escapeHtml(l.size)}:</b> ${bytes(doc.bytes)}</span>
          <span><b>${escapeHtml(l.checksum)}:</b> <code>${escapeHtml(String(doc.sha256).slice(0,16))}…</code></span>
          ${license}
          <span class="warn"><b>${escapeHtml(l.ownerMissing)}</b></span>
        </div>
        <a class="cdref-open" href="${escapeHtml(viewerUrl(state.config,doc,1))}">${escapeHtml(l.openDocument)}</a>
      </article>`;
    }).join('');
    state.config.onManifest?.(m, state);
  }

  async function loadManifest(state, force = false) {
    if (state.manifest && !force) return state.manifest;
    const response = await fetch(state.config.manifestUrl, {cache:'no-store'});
    if (!response.ok) throw new Error(`manifest HTTP ${response.status}`);
    const value = await response.json();
    if (!value || value.schema !== 1 || !Array.isArray(value.documents)) throw new Error('manifest structure');
    state.manifest = value;
    state.docSearch = value.documents.map(documentSearchText);
    renderManifest(state);
    return value;
  }

  async function loadIndex(state, force = false) {
    if (state.index && !force) return state.index;
    const l = labels(state.config.labels);
    state.root.querySelector('[data-cdref-status]').textContent = l.loadingIndex;
    const response = await fetch(state.config.indexUrl, {cache:'no-store'});
    if (!response.ok) throw new Error(`index HTTP ${response.status}`);
    const value = await response.json();
    if (!value || value.schema !== 1 || !Array.isArray(value.pages)) throw new Error('index structure');
    if (value.document_count !== state.manifest.document_count || value.page_count !== state.manifest.page_count) throw new Error('index/manifest count mismatch');
    state.index = value;
    state.searchRows = value.pages.map(row => [Number(row[0]), Number(row[1]), String(row[2] || ''), normalize(row[2] || '')]);
    state.root.querySelector('[data-cdref-status]').textContent = `${l.ready} · ${value.page_count} ${l.pages}`;
    return value;
  }

  function renderResults(state, result) {
    const l = labels(state.config.labels);
    const root = state.root.querySelector('[data-cdref-results]');
    const status = state.root.querySelector('[data-cdref-status]');
    if (!result.tokens.length) {
      root.innerHTML = '';
      status.textContent = l.enterQuery;
      return;
    }
    if (!result.total) {
      root.innerHTML = `<div class="cdref-empty">${escapeHtml(l.noResults)}</div>`;
      status.textContent = l.noResults;
      return;
    }
    status.textContent = `${result.total} ${result.total === 1 ? l.result : l.results}${result.total > 60 ? ` · ${l.limited}` : ''}`;
    root.innerHTML = result.rows.map(item => {
      const doc = state.manifest.documents[item.docIndex];
      const text = snippet(item.text, result.tokens);
      return `<article class="cdref-result">
        <div class="cdref-result-top"><span class="cdref-state ${statusClass(doc)}">${escapeHtml(statusLabel(doc,l))}</span><span>${escapeHtml(l.exactPage)} ${item.page}</span></div>
        <h4>${escapeHtml(titleOf(doc))}</h4>
        <p>${highlighted(text,result.tokens)}</p>
        <div class="cdref-result-foot"><span>${escapeHtml(doc.identifier || doc.code || doc.file)} · ${escapeHtml(l.page)} ${item.page}</span><a href="${escapeHtml(viewerUrl(state.config,doc,item.page))}">${escapeHtml(l.openPage)} →</a></div>
      </article>`;
    }).join('');
  }

  async function runSearch(state) {
    const input = state.root.querySelector('[data-cdref-input]');
    const query = input.value.trim();
    const l = labels(state.config.labels);
    if (normalize(query).length < 2) {
      state.root.querySelector('[data-cdref-status]').textContent = l.enterQuery;
      state.root.querySelector('[data-cdref-results]').innerHTML = '';
      input.focus();
      return;
    }
    const submit = state.root.querySelector('[data-cdref-submit]');
    submit.disabled = true;
    try {
      await loadManifest(state);
      await loadIndex(state);
      renderResults(state, searchRows(state,query));
    } catch (error) {
      state.root.querySelector('[data-cdref-status]').textContent = `${l.failed} ${error.message || ''}`.trim();
      state.root.querySelector('[data-cdref-results]').innerHTML = `<button type="button" data-cdref-retry>${escapeHtml(l.retry)}</button>`;
      state.root.querySelector('[data-cdref-retry]')?.addEventListener('click', () => { state.index=null; state.manifest=null; runSearch(state); }, {once:true});
    } finally { submit.disabled = false; }
  }

  function refreshLanguage(state) {
    const query = state.root.querySelector('[data-cdref-input]')?.value || '';
    const wasOpen = state.root.querySelector('[data-cdref-sources]')?.open || false;
    state.root.innerHTML = panelMarkup(state);
    state.root.querySelector('[data-cdref-input]').value = query;
    bind(state);
    if (state.manifest) renderManifest(state);
    state.root.querySelector('[data-cdref-sources]').open = wasOpen;
    if (state.index && query.trim()) renderResults(state, searchRows(state,query));
  }

  function bind(state) {
    const form = state.root.querySelector('[data-cdref-form]');
    form.addEventListener('submit', event => { event.preventDefault(); runSearch(state); });
    state.root.querySelector('[data-cdref-clear]').addEventListener('click', () => {
      const input = state.root.querySelector('[data-cdref-input]');
      input.value='';
      state.root.querySelector('[data-cdref-results]').innerHTML='';
      state.root.querySelector('[data-cdref-status]').textContent=labels(state.config.labels).enterQuery;
      input.focus();
    });
    state.root.querySelector('[data-cdref-input]').addEventListener('keydown', event => {
      if (event.key === 'Escape') state.root.querySelector('[data-cdref-clear]').click();
    });
  }

  function mount(config) {
    const root = typeof config.root === 'string' ? document.querySelector(config.root) : config.root;
    if (!root) throw new Error(`Reference assurance root not found: ${config.root}`);
    const state = {root, config, manifest:null, index:null, searchRows:[], docSearch:[]};
    stateByRoot.set(root,state);
    root.innerHTML = panelMarkup(state);
    root.dataset.cdrefMounted='1';
    bind(state);
    loadManifest(state).catch(error => {
      root.querySelector('[data-cdref-summary]').innerHTML = `<span class="warn">${escapeHtml(labels(config.labels).failed)}</span>`;
      root.querySelector('[data-cdref-status]').textContent = String(error.message || error);
    });
    return {root, refreshLanguage:()=>refreshLanguage(state), focus:()=>root.querySelector('[data-cdref-input]')?.focus(), getState:()=>state};
  }

  document.addEventListener('click', event => {
    if (!event.target.closest('.cf-lang [data-lang]')) return;
    setTimeout(() => {
      document.querySelectorAll('[data-cdref-mounted="1"]').forEach(root => {
        const state=stateByRoot.get(root); if (state) refreshLanguage(state);
      });
    }, 30);
  });
  window.addEventListener('storage', event => {
    if (event.key !== 'cyberdeck.lang') return;
    document.querySelectorAll('[data-cdref-mounted="1"]').forEach(root => {
      const state=stateByRoot.get(root); if (state) refreshLanguage(state);
    });
  });

  window.CyberdeckReferenceAssurance = Object.freeze({mount, normalize, searchRows});
})();
