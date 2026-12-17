/* BOTHY_SEARCH_PAGE_V1: one search for the whole Bothy (/search/). Everything happens in this browser: the page loads the
   apps' own content files and lists (search-live-v1.js) and searches them here (search-sources-v1.js, search-match-v1.js).
   Only the books in the Library are searched by Kiwix on the Bothy, which gets the words for it; nginx doesn't log them.
   The words are kept in the address after "#", which browsers never send. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const Match = window.BothySearchMatch, Sources = window.BothySearchSources, Live = window.BothySearchLive;
  const input = $('srInput'), results = $('srResults'), state = $('srState'), start = $('srStart'), clear = $('srClear'), lock = $('srLock');
  const FIRST = 5;
  const off = window.BOTHY_APPS_OFF || [];

  const COPY = {
    en: {title: 'Search', lead: 'Find anything on this Bothy.', prompt: 'What are you looking for?', clear: 'Clear', try: 'For example', where: 'This searches',
      medical: 'Medical', knowledge: 'Knowledge', tools: 'Field tools', settings: 'Settings', apps: 'Apps', notes: 'Notes', places: 'Waypoints', media: 'Media', gaming: 'Games', library: 'Library',
      protocol: 'Protocol', medication: 'Medication', document: 'Document', topic: 'Topic', section: 'Section', guide: 'Entry', species: 'Animal', knot: 'Knot', term: 'Term',
      reference: 'Reference card', page: 'Page', tool: 'Tool', setting: 'Setting', app: 'App',
      note: 'Note', place: 'Waypoint', movie: 'Film', series: 'Series', episode: 'Episode', photo: 'Photo', music: 'Music', recording: 'Recording', game: 'Game', book: 'Book', article: 'Article',
      count: (n, more) => n === 1 ? '1 result' : `${n}${more ? '+' : ''} results`, all: n => `Show all ${n}`, less: 'Show fewer', loading: 'Loading …',
      asking: 'Still searching the Library …', cut: (name, n) => `${name}: only the first ${n} were searched.`, nearToo: n => `Also showing results for “${n}”.`, anyToo: 'Some results have only some of these words.',
      locked: 'Your notes and waypoints on the Bothy can be searched after you enter the Settings PIN.', pin: 'Enter PIN',
      none: q => `Nothing found for “${q}”.`, noneHelp: 'Try a shorter or different word.', near: (q, n) => `Nothing found for “${q}”. Showing results for “${n}”.`,
      any: 'No result has all these words. These have some of them.', failed: names => `${names} couldn’t be searched. Reload the page to try again.`,
      examples: ['Bleeding', 'Ibuprofen', 'Coordinates', 'Wi-Fi', 'Backup']},
    de: {title: 'Suche', lead: 'Finde alles auf diesem Bothy.', prompt: 'Was suchst du?', clear: 'Leeren', try: 'Zum Beispiel', where: 'Durchsucht werden',
      medical: 'Medizin', knowledge: 'Wissen', tools: 'Feldwerkzeuge', settings: 'Einstellungen', apps: 'Apps', notes: 'Notizen', places: 'Wegpunkte', media: 'Medien', gaming: 'Spiele', library: 'Bibliothek',
      protocol: 'Protokoll', medication: 'Medikament', document: 'Dokument', topic: 'Thema', section: 'Bereich', guide: 'Eintrag', species: 'Tier', knot: 'Knoten', term: 'Begriff',
      reference: 'Referenzkarte', page: 'Seite', tool: 'Werkzeug', setting: 'Einstellung', app: 'App',
      note: 'Notiz', place: 'Wegpunkt', movie: 'Film', series: 'Serie', episode: 'Folge', photo: 'Foto', music: 'Musik', recording: 'Aufnahme', game: 'Spiel', book: 'Buch', article: 'Artikel',
      count: (n, more) => `${n}${more ? '+' : ''} Treffer`, all: n => `Alle ${n} zeigen`, less: 'Weniger zeigen', loading: 'Wird geladen …',
      asking: 'Die Bibliothek wird noch durchsucht …', cut: (name, n) => `${name}: Nur die ersten ${n} wurden durchsucht.`, nearToo: n => `Auch Treffer für „${n}“ werden gezeigt.`, anyToo: 'Einige Treffer enthalten nur einen Teil der Wörter.',
      locked: 'Deine Notizen und Wegpunkte auf dem Bothy können durchsucht werden, wenn du die Einstellungen-PIN eingibst.', pin: 'PIN eingeben',
      none: q => `Nichts gefunden für „${q}“.`, noneHelp: 'Versuche ein kürzeres oder anderes Wort.', near: (q, n) => `Nichts gefunden für „${q}“. Hier sind Treffer für „${n}“.`,
      any: 'Kein Treffer enthält alle Wörter. Diese enthalten einige davon.', failed: names => `Nicht durchsucht werden konnte: ${names}. Lade die Seite neu, um es noch einmal zu versuchen.`,
      examples: ['Blutung', 'Ibuprofen', 'Koordinaten', 'WLAN', 'Sicherung']},
  };
  const language = () => { try { return localStorage.getItem('bothy.lang') === 'de' ? 'de' : 'en'; } catch (_) { return document.documentElement.lang === 'de' ? 'de' : 'en'; } };
  const lang = language(), t = COPY[lang];  // the language switch is in Settings; every page reads it when it opens

  const ICONS = {
    medical: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>',
    pill: '<path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z"/><path d="m8.5 8.5 7 7"/>',
    book: '<path d="M12 6.5C10 5 7 4.5 3 4.5v14c4 0 7 .5 9 2 2-1.5 5-2 9-2v-14c-4 0-7 .5-9 2Z"/><path d="M12 6.5v14"/>',
    tools: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94z"/>',
    settings: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    note: '<path d="M6 3.5h8.5L19 8v12.5H6z"/><path d="M14 3.5V8.5h5M9 12.5h7M9 16h5"/>',
    place: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.4"/>',
    film: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="m10.5 9 4.5 3-4.5 3z"/>',
    music: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
    photo: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m4.5 17 5-4 3 2.2 3.5-3.7 4 4"/>',
    game: '<rect x="2.5" y="7" width="19" height="11" rx="5.5"/><path d="M8 10.5v4M6 12.5h4"/><path d="M15.5 13.8h.01M18 11.4h.01"/>',
    library: '<path d="M4.5 4.5h4v15h-4zM8.5 4.5h4v15h-4zM13 5.5l3.8-1 3.7 14.4-3.8 1z"/>',
    apps: '<rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/>',
  };
  const icon = name => `<svg class="sr-icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  function marked(text, words) {
    let html = '', at = 0;
    for (const [from, to] of Match.places(text, words)) { html += `${esc(text.slice(at, from))}<mark>${esc(text.slice(from, to))}</mark>`; at = to; }
    return html + esc(text.slice(at));
  }

  // ---- what can be searched. Each part is there as soon as it is loaded.
  const GROUPS = ['medical', 'knowledge', 'notes', 'places', 'tools', 'media', 'gaming', 'settings', 'apps', 'library'];
  const APP = {notes: 'notes', places: 'maps'};  // the app a group belongs to, when it has another name
  const isOff = group => off.includes(APP[group] || group);
  let entries = [...Sources.apps(off), ...Sources.settings()];
  const waiting = new Set(), failed = new Set(), cut = new Map();

  function script(src) {
    return new Promise((done, fail) => {
      const tag = document.createElement('script');
      tag.src = src; tag.async = true;
      tag.onload = () => done(); tag.onerror = () => fail(new Error(src));
      document.head.appendChild(tag);
    });
  }
  // The same files the apps load. The content's are written by the pack builder; "no-cache" in nginx keeps them fresh.
  const PARTS = {
    tools: {files: [document.body.dataset.srTools], read: () => Sources.tools(window.BothyFieldToolsList)},
    knowledge: {files: [document.body.dataset.srStructure, '/knowledge/data/content.js'], read: () => Sources.knowledge(window.KNOWLEDGE_HUB_STRUCTURE, window.KNOWLEDGE_HUB_CONTENT)},
    medical: {files: ['/medical/data/content.js'], read: () => Sources.medical(window.BOTHY_MEDICAL_CONTENT)},
  };
  // Gets the texts ready a few at a time while nobody types, so the first search is as quick as the next ones.
  function warm(at = 0) {
    const until = performance.now() + 12;
    while (at < entries.length && performance.now() < until) Match.prepare(entries[at++]);
    if (at < entries.length) setTimeout(warm, 8, at);
  }
  function load() {
    for (const [name, part] of Object.entries(PARTS)) {
      if (off.includes(name)) continue;
      add(name, Promise.all(part.files.map(script)).then(() => part.read()));
    }
    if (!isOff('media')) add('media', Live.media().then(found => { if (found.cut) cut.set('media', found.items.length); return Sources.media(found.items); }));
    if (!isOff('gaming')) add('gaming', Live.games().then(found => { if (found.cut) cut.set('gaming', found.items.length); return Sources.games(found.items); }));
    if (!isOff('library')) add('library', Live.books().then(found => { books = found; return Sources.books(found); }));
    loadOwn();
  }
  // One group's entries, once they are there. Its old ones stay until then, and when it can't be reached.
  function add(name, found) {
    waiting.add(name);
    return found.then(list => { entries = entries.filter(entry => entry.group !== name).concat(list); failed.delete(name); })
      .catch(error => { console.warn(`Search: ${name}`, error); failed.add(name); })
      .finally(() => { waiting.delete(name); if (input.value.trim()) show(); else if (!waiting.size) warm(); });
  }

  // ---- notes and waypoints: the ones on the Bothy, or as Notes and Maps do, this browser's own when it is locked
  const OWN = [['notes', 'note'], ['places', 'place']];
  let locked = false;
  async function loadOwn(prompt = false) {
    let shut = false;
    for (const [name, kind] of OWN) {  // one after the other: a PIN is asked for once
      if (isOff(name)) continue;
      await add(name, Live.own(kind, prompt && !shut).catch(error => {
        entries = entries.filter(entry => entry.group !== name).concat(Sources[name](Live.local(kind)));
        if (!error.authenticationRequired && error.status !== 401 && error.status !== 403 && !prompt) throw error;
        shut = true;
        return null;
      }).then(list => list ? Sources[name](list) : Sources[name](Live.local(kind))));
    }
    locked = shut;
    lock.hidden = !locked;
  }

  // ---- the books: Kiwix looks for the words, a moment after the last letter
  let books = [], asked = null;  // {query, instead, busy, items, more, stop}
  let askTimer = 0;
  function ask(query, instead) {
    if (asked && asked.query === query && asked.instead === instead) return;
    asked?.stop.abort();
    clearTimeout(askTimer);
    const mine = asked = {query, instead, busy: query.length > 2 && books.length > 0, items: [], more: false, stop: new AbortController()};
    if (!mine.busy) return;
    askTimer = setTimeout(async () => {
      try {
        let found = await Live.articles(query, books, lang, mine.stop.signal);
        if (!found.items.length && instead) { found = await Live.articles(instead, books, lang, mine.stop.signal); mine.corrected = true; }
        mine.items = Sources.articles(found.items); mine.more = found.more;
        failed.delete('library');
      } catch (error) {
        if (mine.stop.signal.aborted) return;
        console.warn('Search: library', error); failed.add('library');
      }
      mine.busy = false;
      if (asked === mine) show();
    }, 350);
  }

  // ---- results
  const open = new Set();  // groups that show all their results
  function row({entry, words}, near) {
    const title = entry.title[lang], sub = entry.sub[lang], used = near || words;
    let line = marked(sub, used);
    // Words that are only in the text: show where.
    if (!Match.places(title, used).length && !Match.places(sub, used).length) {
      const text = entry.body?.[lang], part = used.every(word => Match.places(text, [word]).length) ? Match.excerpt(text, used) : '';
      if (part) line = marked(part, used);
      else { const key = (entry.group === 'medical' && entry.keys || []).find(word => Match.places(word, used).length); if (key) line = `${marked(key, used)} · ${esc(sub)}`; }
    }
    return `<li><a class="sr-item" data-rf-no-icons href="${esc(entry.url)}">${icon(entry.icon)}<span class="sr-text"><strong>${marked(title, used)}</strong>${line ? `<small>${line}</small>` : ''}</span><span class="sr-kind">${esc(t[entry.kind])}</span></a></li>`;
  }

  function show() {
    const query = input.value.trim().slice(0, 120);
    clear.hidden = !input.value;
    start.hidden = Boolean(query);
    if (!query) { asked?.stop.abort(); asked = null; results.innerHTML = ''; state.textContent = ''; state.hidden = true; return; }
    const {hits: found, mode, instead, words} = Match.find(entries, query, lang);
    if (!waiting.has('library')) ask(query, mode === 'near' ? instead : '');
    const known = new Set(found.map(hit => hit.entry.url)), articles = (asked?.query === query ? asked.items : []).filter(entry => !known.has(entry.url));
    const hits = found.concat(articles.map(entry => ({entry, score: -1, words})));  // always last, so nothing moves when they come
    const more = articles.length > 0 && asked.more, busy = Boolean(asked?.query === query && asked.busy);
    const groups = GROUPS.map(name => ({name, hits: hits.filter(hit => hit.entry.group === name)})).filter(group => group.hits.length)
      .sort((a, b) => b.hits[0].score - a.hits[0].score);
    const notes = [];
    if (found.length && mode === 'near') notes.push(articles.length && !asked.corrected ? t.nearToo(instead) : t.near(query, instead));
    if (found.length && mode === 'any') notes.push(articles.length ? t.anyToo : t.any);
    if (!hits.length && !waiting.size && !busy) notes.push(`${t.none(query)} ${t.noneHelp}`);
    if (failed.size) notes.push(t.failed(new Intl.ListFormat(lang).format([...failed].map(name => t[name]))));
    cut.forEach((n, name) => notes.push(t.cut(t[name], n)));
    state.textContent = [hits.length && (mode === 'all' || articles.length) ? `${t.count(hits.length, more)}${notes.length ? '.' : ''}` : '', ...notes, waiting.size ? t.loading : busy ? t.asking : ''].filter(Boolean).join(' ');
    state.hidden = false;
    const focused = results.contains(document.activeElement) ? document.activeElement.getAttribute('href') : '';
    results.innerHTML = groups.map(group => {
      const all = open.has(group.name), shown = group.hits.slice(0, all || group.hits.length === FIRST + 1 ? undefined : FIRST), rest = group.hits.length > FIRST + 1;
      return `<section class="sr-group" aria-labelledby="sr-${group.name}"><h2 id="sr-${group.name}">${esc(t[group.name])} <span>${group.hits.length}${group.name === 'library' && more ? '+' : ''}</span></h2><ol class="sr-list">${shown.map(hit => row(hit, mode === 'near' ? words : null)).join('')}</ol>${
        rest ? `<button type="button" class="sr-more" data-rf-no-icons data-more="${group.name}" aria-expanded="${all}">${esc(all ? t.less : t.all(group.hits.length))}</button>` : ''}</section>`;
    }).join('');
    if(!hits.length && window.BothyDeck){
      if(waiting.size || busy)BothyDeck.skeleton(results);
      else {
        const card=BothyDeck.empty(results,lang==='de'?'Keine Treffer':'No results');
        const reset=document.createElement('button');
        reset.className='cf-btn';reset.type='button';
        reset.textContent=lang==='de'?'Suche löschen':'Clear search';
        reset.onclick=()=>clear.click();card.append(reset);
      }
    }
    if (focused) [...results.querySelectorAll('.sr-item')].find(item => item.getAttribute('href') === focused)?.focus({preventScroll: true});
  }

  // ---- the address keeps the words, so Back returns to the same results
  const fromAddress = () => { const found = location.hash.match(/^#q=(.*)$/); try { return found ? decodeURIComponent(found[1]) : ''; } catch (_) { return ''; } };
  function remember() {
    const query = input.value.trim();
    history.replaceState(null, '', query ? `#q=${encodeURIComponent(query)}` : location.pathname);
  }
  let timer = 0;
  function typed(now) {
    clearTimeout(timer);
    timer = setTimeout(() => { open.clear(); remember(); show(); }, now ? 0 : 90);
  }

  input.addEventListener('input', () => typed(false));
  clear.addEventListener('click', () => { input.value = ''; typed(true); input.focus(); });
  $('srForm').addEventListener('submit', event => {
    event.preventDefault(); clearTimeout(timer); remember(); show();
    const first = results.querySelector('.sr-item');
    if (first) first.focus(); else input.blur();
  });
  results.addEventListener('click', event => {
    const more = event.target.closest('[data-more]');
    if (!more) return;
    const name = more.dataset.more;
    if (open.has(name)) open.delete(name); else open.add(name);
    show();
    results.querySelector(`[data-more="${name}"]`)?.focus({preventScroll: true});
  });
  start.addEventListener('click', event => {
    const example = event.target.closest('[data-example]');
    if (example) { input.value = example.dataset.example; typed(true); input.focus(); }
  });
  $('srPin').addEventListener('click', () => loadOwn(true));
  // Back from another page with this one still in memory: notes may have changed, or the Bothy was locked.
  window.addEventListener('pageshow', event => { if (event.persisted) loadOwn(); });
  window.addEventListener('hashchange', () => { input.value = fromAddress(); show(); });

  document.documentElement.lang = lang;
  document.title = `${t.title} · Bothy`;
  $('srTitle').textContent = t.title; $('srLead').textContent = t.lead;
  input.placeholder = t.prompt; input.setAttribute('aria-label', t.prompt);
  clear.setAttribute('aria-label', t.clear); clear.title = t.clear;
  $('srLockText').textContent = t.locked; $('srPin').textContent = t.pin;
  const parts = GROUPS.filter(name => !isOff(name));
  start.innerHTML = `<p class="sr-start-title">${esc(t.try)}</p><p class="sr-examples">${t.examples.filter((_, n) => !(n < 2 && off.includes('medical')) && !(n === 2 && off.includes('tools')))
    .map(word => `<button type="button" class="sr-example" data-rf-no-icons data-example="${esc(word)}">${esc(word)}</button>`).join('')}</p><p class="sr-where">${esc(t.where)}: ${parts.map(name => esc(t[name])).join(', ')}.</p>`;
  load();
  input.value = fromAddress();
  show();
  // The page stays hidden until its top bar is ready (topbar-stability-v1), and a hidden field can't have the cursor.
  const root = document.documentElement;
  // The page may still be fading in, and a hidden field can't take the cursor: try again for up to two seconds.
  const ready = (until = performance.now() + 2000) => {
    if (input.value || (document.activeElement && document.activeElement !== document.body)) return;
    input.focus({preventScroll: true});
    if (document.activeElement !== input && performance.now() < until) setTimeout(ready, 50, until);
  };
  if (root.dataset.cdPageBoot !== 'loading') ready();
  else {
    const watch = new MutationObserver(() => { if (root.dataset.cdPageBoot !== 'loading') { watch.disconnect(); ready(); } });
    watch.observe(root, {attributes: true, attributeFilter: ['data-cd-page-boot']});
  }
})();
