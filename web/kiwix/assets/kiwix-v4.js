// BOTHY_RELEASE3B_KIWIX_LIVE_UI_V1
(function(){
  'use strict';
  const nativeBase = '/kiwix-native';
  const state = {items: [], filter: 'all', catalog: null};
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

  function nativeUrl(raw){
    if(!raw) return nativeBase + '/';
    try{
      const url = new URL(raw, location.origin + nativeBase + '/');
      if(!/^https?:$/.test(url.protocol)) return nativeBase + '/';
      let path = url.pathname || '/';
      if(!path.startsWith(nativeBase + '/') && path !== nativeBase){
        path = nativeBase + (path.startsWith('/') ? path : '/' + path);
      }
      if(path === nativeBase) path += '/';
      return path + url.search + url.hash;
    }catch(_error){
      return nativeBase + '/';
    }
  }

  function wrapperUrl(url){
    return '/kiwix/viewer.html?u=' + encodeURIComponent(nativeUrl(url));
  }

  function currentSearchLang(){
    const select = $('kiwixLang');
    let value = select ? select.value : 'current';
    if(!value || value === 'current'){
      const language = localStorage.getItem('bothy.lang') || (navigator.language || 'en').slice(0, 2);
      value = String(language).toLowerCase().startsWith('de') ? 'deu' : 'eng';
    }
    return value === 'de' ? 'deu' : value === 'en' ? 'eng' : value;
  }

  function categoryOf(item){
    const haystack = `${item.title || ''} ${item.description || ''} ${item.category || ''} ${item.file || ''}`.toLowerCase();
    if(/medical|mdwiki|medicine|health|doctor|first aid|emergency/.test(haystack)) return 'medical';
    if(/ifixit|repair|tech|water|knots|prepper|disaster|food|survival/.test(haystack)) return 'tech';
    return item.category || 'library';
  }

  function dateLabel(item){
    const raw = item.issued || item.updated || item.modified_utc || '';
    return /^\d{4}-\d{2}/.test(raw) ? raw.slice(0, 10) : '';
  }

  function generatedLabel(raw){
    if(!raw) return '--';
    const date = new Date(raw);
    if(Number.isNaN(date.getTime())) return String(raw).slice(0, 10);
    return date.toLocaleString(document.documentElement.lang.startsWith('de')?'de-DE':'en-GB', {month:'short', day:'2-digit', hour:'2-digit', minute:'2-digit'});
  }

  async function loadJson(path){
    const response = await fetch(path + '?ts=' + Date.now(), {cache:'no-store'});
    if(!response.ok) throw new Error(path + ' HTTP ' + response.status);
    return response.json();
  }

  function normalizeItem(item){
    return {
      id: item.id || item.filename || item.file || item.title || '',
      title: item.title || item.name || item.file || 'Kiwix book',
      description: item.description || item.summary || 'Open in the local Kiwix viewer.',
      url: nativeUrl(item.url || '/'),
      image: item.image ? nativeUrl(item.image) : '',
      category: categoryOf(item),
      lang: item.lang || item.language || '',
      size: item.size || '',
      size_bytes: Number(item.size_bytes || 0),
      file: item.file || item.path || '',
      filename: item.filename || (item.file ? String(item.file).split('/').pop() : ''),
      issued: item.issued || '',
      updated: item.updated || '',
      modified_utc: item.modified_utc || '',
      article_count: item.article_count,
      available: item.available !== false
    };
  }

  function updateCatalogSummary(){
    const catalog = state.catalog || {};
    const count = state.items.length;
    document.querySelectorAll('[data-kfv-count]').forEach(element => { element.textContent = String(count); });
    document.querySelectorAll('[data-kfv-native]').forEach(element => { element.textContent = count ? 'Indexed' : 'Unavailable'; });
    const catalogState = catalog.count_match === false ? 'Mismatch' : catalog.source === 'filesystem' ? 'File scan' : 'Synced';
    document.querySelectorAll('[data-kfv-catalog]').forEach(element => { element.textContent = catalogState; });
    document.querySelectorAll('[data-kfv-generated]').forEach(element => { element.textContent = generatedLabel(catalog.generated_utc || catalog.generated); });

    const note = $('kiwixCatalogNote');
    if(!note) return;
    const warnings = Array.isArray(catalog.warnings) ? catalog.warnings.filter(Boolean) : [];
    if(warnings.length){
      note.className = 'kfv-catalog-note attention';
      note.textContent = warnings.join(' · ');
    }else if(count){
      note.className = 'kfv-catalog-note ready';
      note.textContent = `${count} local ZIM file${count === 1 ? '' : 's'} indexed from the live library.`;
    }else{
      note.className = 'kfv-catalog-note attention';
      note.textContent = 'No local ZIM files were found. Use Settings → Refresh Kiwix index after adding a library.';
    }
  }

  async function probeNative(){
    const nodes = document.querySelectorAll('[data-kfv-native]');
    try{
      const response = await fetch(nativeBase + '/', {cache:'no-store'});
      nodes.forEach(element => { element.textContent = response.ok ? 'Online' : `HTTP ${response.status}`; });
    }catch(_error){
      nodes.forEach(element => { element.textContent = 'Stopped'; });
    }
  }

  async function loadLibrary(){
    const grid=$('bookGrid');
    if(grid&&!grid.children.length)window.BothyDeck?.skeleton(grid);
    let data = null;
    let lastError = null;
    for(const path of [
      '/kiwix/assets/library-live.json',
      '/kiwix/assets/library-final.json',
      '/kiwix/assets/library.json',
      '/kiwix/assets/kiwix-files.json'
    ]){
      try{
        data = await loadJson(path);
        break;
      }catch(error){
        lastError = error;
      }
    }

    const rawItems = data ? (data.items || data.files || []) : [];
    state.catalog = data || {warnings:[lastError ? lastError.message : 'Catalog unavailable']};
    state.items = rawItems
      .filter(item => item && !/nojs endpoint/i.test(`${item.title || ''} ${item.description || ''} ${item.url || ''}`))
      .map(normalizeItem)
      .filter(item => item.title && item.available);

    $('bookGrid').dataset.catalog = !data ? 'error' : state.items.length ? 'ready' : 'empty';
    $('nativeKiwix').href = nativeBase + '/';
    updateCatalogSummary();
    probeNative();
    renderFilters();
    renderBooks();
  }

  function renderFilters(){
    const categories = ['all', ...Array.from(new Set(state.items.map(item => item.category).filter(Boolean))).sort()];
    if(!categories.includes(state.filter)) state.filter = 'all';
    const de=document.documentElement.lang==='de';
    const labels=de?{all:'Alle Bücher',medical:'Medizin',tech:'Praxiswissen',library:'Nachschlagewerke'}:{all:'All books',medical:'Medical',tech:'Practical skills',library:'Reference'};
    const box = $('categoryFilters');
    if(!box) return;
    box.innerHTML = categories.map(category => (
      `<button type="button" class="kfv-chip ${category === state.filter ? 'active' : ''}" aria-pressed="${category === state.filter}" data-cat="${esc(category)}">${esc(labels[category]||category)}</button>`
    )).join('');
    box.querySelectorAll('[data-cat]').forEach(button => button.addEventListener('click', () => {
      state.filter = button.dataset.cat || 'all';
      renderFilters();
      renderBooks();
    }));
  }

  window.addEventListener('bothyLanguageChanged', () => { renderFilters(); renderBooks(); });

  function renderBooks(){
    const grid = $('bookGrid');
    if(!grid) return;
    const query = ($('kiwixSearch')?.value || '').trim().toLowerCase();
    let items = state.items;
    if(state.filter !== 'all') items = items.filter(item => item.category === state.filter);
    if(query){
      items = items.filter(item => `${item.title} ${item.description} ${item.category} ${item.filename} ${item.lang}`.toLowerCase().includes(query));
    }
    if(grid.dataset.catalog === 'error'){
      grid.textContent = document.documentElement.lang === 'de' ? 'Der lokale Katalog konnte nicht geladen werden. Bitte neu laden.' : 'The local catalogue could not be loaded. Refresh to retry.';
      return;
    }
    if(!state.items.length){
      // Nothing in the catalogue at all: a fresh install. Say where ZIM files go instead of blaming the filter.

      const de = document.documentElement.lang === 'de';
      grid.innerHTML = `<div class="kfv-empty"><strong>${de ? 'Keine Offline-Bücher installiert.' : 'No offline books installed.'}</strong><p>${de ? 'Lade Bücher von Kiwix direkt auf Bothy herunter und lies sie ohne Internet.' : 'Download books from Kiwix to Bothy and read them without internet.'}</p><button class="cf-btn primary" type="button" data-library-downloads>${de ? 'Bücher herunterladen' : 'Download books'}</button></div>`;
      return;
    }
    if(!items.length){
      const de=document.documentElement.lang==='de';
      grid.innerHTML='<div class="kfv-empty"><strong></strong><button type="button" class="cf-btn"></button></div>';
      grid.querySelector('strong').textContent=de?'Keine passenden Bücher':'No matching books';
      const reset=grid.querySelector('button');
      reset.textContent=de?'Filter zurücksetzen':'Clear filters';
      reset.onclick=()=>{state.filter='all';$('kiwixSearch').value='';renderFilters();renderBooks();$('kiwixSearch').focus()};
      return;
    }
    grid.innerHTML = items.map(item => {
      const cover = item.image
        ? `<img class="kfv-cover" src="${esc(item.image)}" alt="" loading="lazy">`
        : `<span class="cf-badge">${esc((item.category || 'ZIM').slice(0, 8))}</span>`;
      const metadata = [
        item.category,
        item.lang ? item.lang.toUpperCase() : '',
        item.size,
        dateLabel(item)
      ].filter(Boolean).map(value => `<span class="kfv-tag">${esc(value)}</span>`).join('');
      const articleCount = Number.isFinite(Number(item.article_count)) && Number(item.article_count) > 0
        ? `<span class="kfv-file-note">${Number(item.article_count).toLocaleString(document.documentElement.lang.startsWith('de')?'de-DE':'en-GB')} articles</span>`
        : '';
      const de = document.documentElement.lang.startsWith('de');
      const remove = item.filename ? `<div class="kfv-book-actions"><button class="cf-btn kfv-remove" type="button" data-library-remove="${esc(item.file || item.filename)}" data-book-title="${esc(item.title)}" data-cd-icon="trash" aria-label="${esc((de ? 'Buch löschen: ' : 'Delete book: ') + item.title)}">${de ? 'Löschen' : 'Delete'}</button></div>` : '';
      return `<div class="kfv-book-tile"><a class="kfv-book-card" href="${esc(wrapperUrl(item.url))}" title="${esc(item.filename || item.title)}">${cover}<h2>${esc(item.title)}</h2><p>${esc(item.description)}</p><span class="kfv-file-note">${esc(item.filename)}</span>${articleCount}<span class="kfv-book-meta">${metadata}</span></a>${remove}</div>`;
    }).join('');
    grid.querySelectorAll('img.kfv-cover').forEach(image => image.addEventListener('error', () => { image.hidden = true; }, {once:true}));
  }

  function cleanText(value){
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  function parseNativeResults(html){
    const documentValue = new DOMParser().parseFromString(html, 'text/html');
    const results = [];
    const seen = new Set();
    for(const anchor of Array.from(documentValue.querySelectorAll('a[href]'))){
      const title = cleanText(anchor.textContent);
      const href = anchor.getAttribute('href') || '';
      if(!title || title.length < 2) continue;
      if(href.startsWith('#') || href.startsWith('javascript:') || href.includes('/search?')) continue;
      if(/\.(css|js|png|jpg|jpeg|svg|ico|webp|woff2?)($|[?#])/i.test(href)) continue;
      const url = nativeUrl(href);
      const key = title + url;
      if(seen.has(key)) continue;
      seen.add(key);
      const parent = anchor.closest('li,article,div,p') || anchor.parentElement;
      const snippet = parent ? cleanText(parent.textContent).replace(title, '').slice(0, 260) : '';
      results.push({title, url, snippet});
      if(results.length >= 24) break;
    }
    return results;
  }

  async function runSearch(query, pushState = true){
    query = (query || '').trim();
    if(!query){
      renderBooks();
      return;
    }
    const language = currentSearchLang();
    const parameters = new URLSearchParams({'books.filter.lang': language, pattern: query});
    const nativeSearch = `${nativeBase}/search?${parameters.toString()}`;
    $('nativeSearchLink').href = nativeSearch;
    $('searchResultsPanel').hidden = false;
    $('searchResultsTitle').textContent = `Results for “${query}”`;
    $('searchStatus').textContent = 'Searching native Kiwix…';
    $('searchResults').innerHTML = '';
    if(pushState){
      const url = new URL(location.href);
      url.searchParams.set('q', query);
      url.searchParams.set('lang', language);
      url.hash = 'kiwix-results';
      history.replaceState(null, '', url.toString());
    }
    try{
      const response = await fetch(nativeSearch, {cache:'no-store'});
      if(!response.ok) throw new Error('Native Kiwix HTTP ' + response.status);
      const results = parseNativeResults(await response.text());
      $('searchStatus').textContent = results.length
        ? `${results.length} result cards parsed from the local Kiwix search.`
        : 'No styled results were parsed. The native results remain available.';
      $('searchResults').innerHTML = results.length
        ? results.map(result => `<article class="kfv-result-card"><h3>${esc(result.title)}</h3><p>${esc(result.snippet)}</p><div class="kfv-result-actions"><a class="cf-btn primary" href="${esc(wrapperUrl(result.url))}">Open styled</a><a class="cf-btn" href="${esc(result.url)}">Native</a></div></article>`).join('')
        : '<div class="kfv-empty">No parsed results. Try the native results.</div>';
      $('searchResultsPanel').scrollIntoView({block:'start'});
    }catch(error){
      $('searchStatus').textContent = 'Search failed: ' + error.message;
      $('searchResults').innerHTML = `<div class="kfv-empty">Could not parse local Kiwix search. <a href="${esc(nativeSearch)}">Open native results</a>.</div>`;
    }
  }

  window.addEventListener('bothyLibraryUpdated', loadLibrary);

  document.addEventListener('DOMContentLoaded', async () => {
    $('nativeKiwix').href = nativeBase + '/';
    const parameters = new URLSearchParams(location.search);
    const initialQuery = parameters.get('q') || parameters.get('pattern') || '';
    const initialLanguage = parameters.get('lang') || parameters.get('books.filter.lang') || '';
    if(initialLanguage && $('kiwixLang')) $('kiwixLang').value = initialLanguage;
    if(initialQuery && $('kiwixSearch')) $('kiwixSearch').value = initialQuery;

    await loadLibrary();
    $('kiwixSearch')?.addEventListener('input', renderBooks);
    $('kiwixSearchForm')?.addEventListener('submit', event => {
      event.preventDefault();
      runSearch($('kiwixSearch').value, true);
    });
    if(initialQuery) runSearch(initialQuery, false);
  });
})();
