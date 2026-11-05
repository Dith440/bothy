/* Bothy Library: official Kiwix catalogue and background downloads. */
(() => {
  'use strict';
  const de = () => document.documentElement.lang.startsWith('de');
  const t = (en, german) => de() ? german : en;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const size = bytes => new Intl.NumberFormat(de() ? 'de-DE' : 'en-GB', {maximumFractionDigits: 1}).format(bytes >= 1e9 ? bytes / 1e9 : bytes / 1e6) + (bytes >= 1e9 ? ' GB' : ' MB');
  let dialog, items = [], status = {files: [], job: {}}, page = 0, total = 0, next = null;
  let selected = null, query = '', language = '', serial = 0, searching = false, busy = false, timer, completed = '';
  const $ = id => dialog.querySelector('#' + id);

  async function api(path, body) {
    if (body !== undefined) {
      if (!window.BothyProtectedAPI) throw new Error(t('Please reload the page and try again.', 'Bitte die Seite neu laden und erneut versuchen.'));
      return window.BothyProtectedAPI.request('/library/' + path, {body: JSON.stringify(body)});
    }
    const response = await fetch('/api/library/' + path, {cache: 'no-store', signal: AbortSignal.timeout(30000)});
    const data = await response.json();
    if (!response.ok || data.ok === false) throw new Error(data.error || `HTTP ${response.status}`);
    return data;
  }

  function notify(error) {
    const auth = [401, 403].includes(error.status);
    $('ld-message').hidden = false;
    $('ld-message').replaceChildren(document.createTextNode(auth
      ? t('Unlock the administrator controls in Settings, then try again.', 'Entsperre die Administrator-Steuerung in den Einstellungen und versuche es erneut.')
      : error.message || t('The request failed. Please try again.', 'Die Anfrage ist fehlgeschlagen. Bitte erneut versuchen.')));
    if (auth) {
      const link = document.createElement('a');
      link.href = '/settings/';
      link.textContent = t('Open Settings', 'Einstellungen öffnen');
      $('ld-message').append(' ', link);
    }
  }

  function renderResults() {
    $('ld-results').setAttribute('aria-busy', String(searching));
    if (searching) {
      $('ld-results').innerHTML = `<p class="ld-empty">${t('Searching the Kiwix catalogue…', 'Kiwix-Katalog wird durchsucht…')}</p>`;
    } else if (!items.length) {
      $('ld-results').innerHTML = `<p class="ld-empty">${t('No books found. Try another search, language or category.', 'Keine Bücher gefunden. Versuche einen anderen Suchbegriff, eine andere Sprache oder Kategorie.')}</p>`;
    } else {
      $('ld-results').innerHTML = items.map(item => {
        const installed = status.files.includes(item.filename);
        const active = status.job.filename === item.filename && status.job.state && status.job.state !== 'ready';
        const tags = [item.language, item.flavour, item.updated.slice(0, 10)].filter(Boolean);
        return `<article class="ld-book"><div class="ld-book-info"><h3>${esc(item.title)}</h3><p>${esc(item.summary)}</p><small>${esc(tags.join(' · '))}</small></div><div class="ld-book-action"><strong>${size(item.size)}</strong><button type="button" class="cf-btn" data-book="${esc(item.id)}" ${installed || active || busy ? 'disabled' : ''}>${installed ? t('Downloaded', 'Heruntergeladen') : active ? t('In progress', 'In Bearbeitung') : t('Download', 'Herunterladen')}</button></div></article>`;
      }).join('');
    }
    $('ld-count').textContent = searching ? '' : total ? t(`${page + 1}–${Math.min(page + items.length, total)} of ${total} books`, `${page + 1}–${Math.min(page + items.length, total)} von ${total} Büchern`) : '';
    $('ld-prev').disabled = page === 0 || searching;
    $('ld-next').disabled = next === null || searching;
  }

  function renderSelection() {
    const box = $('ld-selection');
    box.hidden = !selected;
    if (!selected) return;
    const enough = status.free >= selected.size + 210e6;
    box.innerHTML = `<div><strong>${esc(selected.title)}</strong><p>${t('Download approximately', 'Ungefähr')} ${size(selected.size)} ${t('to this device? The exact size is checked before downloading.', 'auf dieses Gerät herunterladen? Die genaue Größe wird vor dem Download geprüft.')}</p>${enough ? '' : `<p class="ld-warning">${t('There may not be enough free space for this book.', 'Für dieses Buch ist möglicherweise nicht genügend Speicherplatz frei.')}</p>`}</div><div class="ld-actions"><button class="cf-btn" type="button" data-action="cancel-selection">${t('Cancel', 'Abbrechen')}</button><button class="cf-btn primary" type="button" data-action="confirm" ${busy || !enough ? 'disabled' : ''}>${t('Download book', 'Buch herunterladen')}</button></div>`;
  }

  function renderJob() {
    const job = status.job || {}, active = ['preparing','downloading','verifying','indexing','pausing'].includes(job.state);
    const labels = {
      preparing: t('Preparing download', 'Download wird vorbereitet'), downloading: t('Downloading', 'Wird heruntergeladen'),
      verifying: t('Checking the downloaded book', 'Buch wird überprüft'), indexing: t('Adding to Library', 'Wird zur Bibliothek hinzugefügt'),
      pausing: t('Pausing…', 'Wird pausiert…'), paused: t('Paused', 'Pausiert'), failed: t('Download interrupted', 'Download unterbrochen'),
      index_failed: t('Downloaded · refresh needed', 'Heruntergeladen · Aktualisierung nötig'), ready: t('Ready to read', 'Bereit zum Lesen')
    };
    const box = $('ld-job');
    box.hidden = !job.state;
    if (!job.state) return;
    const percent = Math.max(0, Math.min(100, Math.floor((job.downloaded || 0) * 100 / (job.size || 1))));
    const canPause = ['preparing','downloading','verifying'].includes(job.state);
    const canResume = ['paused','failed','index_failed'].includes(job.state);
    const markup = `<div class="ld-job-heading"><div><strong>${esc(job.title)}</strong><p role="status">${labels[job.state] || esc(job.state)}${job.state === 'downloading' ? ` · ${percent}%` : ''}</p></div><span>${size(job.downloaded || 0)} / ${size(job.size || 0)}</span></div><progress aria-label="${t('Download progress', 'Download-Fortschritt')}" max="100" value="${percent}"></progress>${job.error && job.state !== 'paused' ? `<p class="ld-warning">${esc(job.error)}</p>` : ''}<div class="ld-actions">${canPause ? `<button class="cf-btn" type="button" data-action="pause" ${busy ? 'disabled' : ''}>${t('Pause', 'Pausieren')}</button>` : ''}${canResume ? `<button class="cf-btn primary" type="button" data-action="resume" ${busy ? 'disabled' : ''}>${job.state === 'index_failed' ? t('Add to Library', 'Zur Bibliothek hinzufügen') : t('Resume', 'Fortsetzen')}</button>` : ''}${!active ? `<button class="cf-btn" type="button" data-action="discard" ${busy ? 'disabled' : ''}>${job.state === 'ready' || job.state === 'index_failed' ? t('Dismiss', 'Schließen') : t('Discard partial download', 'Unvollständigen Download löschen')}</button>` : ''}${job.state === 'ready' ? `<button class="cf-btn primary" type="button" data-action="read">${t('View Library', 'Bibliothek anzeigen')}</button>` : ''}</div>`;
    if (box.dataset.markup !== markup) { box.innerHTML = markup; box.dataset.markup = markup; }
  }

  async function poll() {
    clearTimeout(timer);
    try {
      status = await api('downloads');
      $('ld-space').textContent = t(`${size(status.free)} free`, `${size(status.free)} frei`);
      renderJob();
      // Keep result buttons and selected-book space checks up to date.
      dialog.querySelectorAll('[data-book]').forEach(button => {
        const item = items.find(book => book.id === button.dataset.book);
        if (!item) return;
        const installed = status.files.includes(item.filename);
        const active = status.job.filename === item.filename && status.job.state && status.job.state !== 'ready';
        button.disabled = !!(installed || active || busy);
        button.textContent = installed ? t('Downloaded', 'Heruntergeladen') : active ? t('In progress', 'In Bearbeitung') : t('Download', 'Herunterladen');
      });
      if (status.job.state === 'ready' && completed !== status.job.filename) {
        completed = status.job.filename;
        window.dispatchEvent(new Event('bothyLibraryUpdated'));
      }
    } catch (error) {
      notify(error);
    }
    if (dialog.open) timer = setTimeout(poll, 1800);
  }

  async function search(start = 0) {
    const request = ++serial;
    query = $('ld-query').value.trim();
    language = $('ld-language').value;
    const category = $('ld-category').value;
    page = start;
    selected = null;
    renderSelection();
    $('ld-message').hidden = true;
    searching = true;
    renderResults();
    try {
      const data = await api('catalogue?' + new URLSearchParams({q: query, language, category, start}));
      if (request !== serial) return;
      updateCategories(data.categories || []);
      items = data.items;
      total = data.total;
      next = data.next;
    } catch (error) {
      if (request !== serial) return;
      items = []; total = 0; next = null;
      notify(error);
    }
    if (request === serial) { searching = false; renderResults(); }
  }

  function updateCategories(categories) {
    const select = $('ld-category');
    const selectedCategory = select.value;
    const names = {
      gutenberg: t('Books · Gutenberg', 'Bücher · Gutenberg'), iFixit: t('Repair · iFixit', 'Reparatur · iFixit'),
      mooc: t('Online courses', 'Online-Kurse'), other: t('Other', 'Sonstiges'),
      phet: t('Simulations · PhET', 'Simulationen · PhET'), psiram: 'Psiram',
      stack_exchange: 'Stack Exchange', ted: 'TED', vikidia: 'Vikidia', wikibooks: 'Wikibooks',
      wikipedia: 'Wikipedia', wikiquote: 'Wikiquote', wikisource: 'Wikisource',
      wikiversity: 'Wikiversity', wikivoyage: 'Wikivoyage', wiktionary: 'Wiktionary'
    };
    const options = [...new Set(categories)].filter(value => /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(value))
      .map(value => [value, names[value] || value]).sort((a, b) => a[1].localeCompare(b[1], de() ? 'de' : 'en'));
    if (!options.length) return;
    const signature = JSON.stringify(options);
    if (select.dataset.options === signature) return;
    select.replaceChildren(new Option(t('All categories', 'Alle Kategorien'), 'all'),
      ...options.map(([value, label]) => new Option(label, value)));
    select.dataset.options = signature;
    select.value = [...select.options].some(option => option.value === selectedCategory) ? selectedCategory : 'all';
  }

  async function action(name) {
    if (name === 'cancel-selection') { selected = null; renderSelection(); return; }
    if (name === 'read') { window.dispatchEvent(new Event('bothyLibraryUpdated')); dialog.close(); return; }
    if (busy) return;
    if (name === 'discard' && ['paused','failed'].includes(status.job.state) && !confirm(t('Delete the unfinished download? Completed books will be kept.', 'Unvollständigen Download löschen? Fertige Bücher bleiben erhalten.'))) return;
    busy = true;
    $('ld-message').hidden = true;
    renderSelection(); renderJob();
    try {
      await api(name === 'confirm' ? 'download' : name, name === 'confirm' ? {id: selected.id} : {});
      selected = null;
    } catch (error) { notify(error); }
    finally { busy = false; renderSelection(); await poll(); }
  }

  function create() {
    dialog = document.createElement('dialog');
    dialog.id = 'library-downloads';
    dialog.setAttribute('aria-labelledby', 'ld-title');
    dialog.innerHTML = `<header class="ld-header"><div><h2 id="ld-title">${t('Download books', 'Bücher herunterladen')}</h2><p>${t('Save books from Kiwix and read them offline on Bothy.', 'Bücher von Kiwix speichern und auf Bothy offline lesen.')}</p></div><button class="cf-btn ld-close" type="button" aria-label="${t('Close', 'Schließen')}" data-close><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header><div class="ld-body"><div class="ld-source"><span>${t('Official Kiwix catalogue · Internet required', 'Offizieller Kiwix-Katalog · Internet erforderlich')}</span><strong id="ld-space"></strong></div><div id="ld-message" class="ld-message" role="alert" hidden></div><section id="ld-job" class="ld-job" aria-label="${t('Current download', 'Aktueller Download')}" hidden></section><form id="ld-search" class="ld-search"><label><span>${t('Find a book', 'Buch suchen')}</span><input class="cf-input" id="ld-query" type="search" maxlength="160" placeholder="Wikipedia, iFixit, …" autocomplete="off"></label><label><span>${t('Content language', 'Inhaltssprache')}</span><select class="cf-select" id="ld-language"><option value="eng">English</option><option value="deu">Deutsch</option><option value="fra">Français</option><option value="spa">Español</option><option value="ita">Italiano</option><option value="por">Português</option><option value="ukr">Українська</option><option value="all">${t('All languages', 'Alle Sprachen')}</option></select></label><label><span>${t('Category', 'Kategorie')}</span><select class="cf-select" id="ld-category"><option value="all">${t('All categories', 'Alle Kategorien')}</option></select></label><button class="cf-btn primary" type="submit">${t('Search', 'Suchen')}</button></form><section id="ld-selection" class="ld-selection" aria-label="${t('Confirm download', 'Download bestätigen')}" hidden></section><div id="ld-results" class="ld-results"></div><footer class="ld-pagination"><span id="ld-count"></span><div class="ld-actions"><button class="cf-btn" type="button" id="ld-prev">${t('Previous', 'Zurück')}</button><button class="cf-btn" type="button" id="ld-next">${t('Next', 'Weiter')}</button></div></footer><p class="ld-hint">${t('Downloads continue when you leave this page. One book at a time; existing books are kept.', 'Downloads laufen beim Verlassen der Seite weiter. Ein Buch gleichzeitig; vorhandene Bücher bleiben erhalten.')}</p></div>`;
    document.body.appendChild(dialog);
    $('ld-language').value = de() ? 'deu' : 'eng';
    dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => { clearTimeout(timer); });
    dialog.addEventListener('click', event => {
      if (event.target === dialog) {
        const rect = dialog.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
      }
      const button = event.target.closest('[data-book]');
      if (button && !button.disabled) {
        selected = items.find(book => book.id === button.dataset.book);
        renderSelection();
        $('ld-selection').scrollIntoView({block: 'nearest', behavior: 'smooth'});
        $('ld-selection').querySelector('[data-action="confirm"]').focus({preventScroll: true});
      }
      const control = event.target.closest('[data-action]');
      if (control) action(control.dataset.action);
    });
    $('ld-search').addEventListener('submit', event => { event.preventDefault(); search(); });
    $('ld-language').addEventListener('change', () => search());
    $('ld-category').addEventListener('change', () => search());
    $('ld-prev').addEventListener('click', () => search(Math.max(0, page - 24)));
    $('ld-next').addEventListener('click', () => search(next));
  }

  function open() {
    if (!dialog) create();
    dialog.showModal();
    dialog.querySelector('.ld-body').scrollTop = 0;
    poll();
    if (!items.length) search();
    $('ld-query').focus({preventScroll: true});
  }

  document.addEventListener('click', event => {
    if (event.target.closest('[data-library-downloads]')) open();
  });
  window.addEventListener('bothyLanguageChanged', () => {
    if (dialog && !dialog.open) { dialog.remove(); dialog = null; items = []; }
  });
})();
