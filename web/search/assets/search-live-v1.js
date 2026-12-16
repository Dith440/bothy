/* BOTHY_SEARCH_PAGE_V1: what the search gets from the Bothy's services: notes and waypoints, media, games and the Library.
   It only reads. Notes and waypoints come through the Settings gateway: on the Bothy's own screen straight away, on
   another device after the Settings PIN. All lists are searched in the browser; only the books in the Library are searched
   by Kiwix on the Bothy (nginx keeps those searches out of its log).

     await BothySearchLive.own('note' | 'place', prompt)   [record with id], the ones on the Bothy; throws when locked
     BothySearchLive.local('note' | 'place')               the ones in this browser only, as Notes and Maps show them then
     await BothySearchLive.media() / games()               {items, cut}; cut: there are more than it takes
     await BothySearchLive.books()                         [{id, title, summary, languages, url}]
     await BothySearchLive.articles(words, books, lang, signal)   {items: [{title, text, book, url}], more} */
(function (root) {
  'use strict';
  const MOST = 5000, PAGE = {media: 500, games: 250};
  const KIWIX = '/kiwix-native';

  async function get(url, {signal, type = 'json'} = {}) {
    const limit = AbortSignal.timeout(25000);
    const response = await fetch(url, {cache: 'no-store', signal: signal && AbortSignal.any ? AbortSignal.any([signal, limit]) : signal || limit});
    if (!response.ok) throw Object.assign(new Error(`${url.split('?')[0]}: ${response.status}`), {status: response.status});
    if (type !== 'json') return response.text();
    const data = await response.json();
    if (data && data.ok === false) throw new Error(data.error || url.split('?')[0]);
    return data;
  }

  // ---- notes and waypoints (services/notes/bothy_notes.py): all of them, in as many parts as it takes
  async function own(kind, prompt = false) {
    const found = new Map(), writer = `search-${Math.random().toString(36).slice(2)}`;
    let epoch = '', since = 0, more = true;
    while (more) {
      const answer = await root.BothyProtectedAPI.request('/notes/sync', {method: 'POST', prompt, timeout: 20000,
        body: JSON.stringify({kind, epoch, since, writer, label: '', changes: []})});
      if (answer.epoch !== epoch) found.clear();
      for (const item of answer.items || []) {
        if (item.state === 'live' && item.record) found.set(item.id, {...item.record, id: item.id});
        else found.delete(item.id);
      }
      more = Boolean(answer.more);
      ({epoch, cursor: since} = answer);
    }
    return [...found.values()];
  }
  function local(kind) {
    try {
      const value = JSON.parse(localStorage.getItem(kind === 'note' ? 'bothy.notes.v3' : 'bothy.maps.waypoints.v1') || '{}');
      const list = kind === 'note' ? value.notes : value.items;
      return Array.isArray(list) ? list.filter(item => item && typeof item.id === 'string') : [];
    } catch (_) { return []; }
  }

  // ---- media and games, in pages
  async function pages(url, list, size, most) {
    const found = new Map();
    for (let offset = 0; offset < most; offset += size) {
      const page = list(await get(`${url}limit=${size}&offset=${offset}`)) || [];
      for (const item of page) found.set(item.id, item);
      if (page.length < size) return {items: [...found.values()], cut: false};
    }
    return {items: [...found.values()], cut: true};
  }
  async function media() {
    const items = [];
    let cut = false;
    for (const kind of ['series', 'movie', 'music', 'recording', 'episode', 'photo']) {  // photos last: their names say the least
      if (items.length >= MOST) { cut = true; break; }
      const part = await pages(`/api/media/items?kind=${kind}&`, data => data.items, PAGE.media, MOST - items.length);
      items.push(...part.items);
      cut = cut || part.cut;
    }
    return {items, cut};
  }
  const games = () => pages('/api/gaming/library?', data => data.games, PAGE.games, MOST);

  // ---- the Library
  const inside = value => {  // only pages of Kiwix on this Bothy
    try {
      const url = new URL(value, `${location.origin}${KIWIX}/`);
      return url.origin === location.origin && url.pathname.startsWith(`${KIWIX}/`) ? url.pathname + url.search + url.hash : '';
    } catch (_) { return ''; }
  };
  const reader = url => `/kiwix/viewer.html?u=${encodeURIComponent(url)}`;
  const parse = text => {
    const page = new DOMParser().parseFromString(text, 'text/xml');
    if (page.querySelector('parsererror')) throw new Error('Kiwix: not XML');
    return page;
  };
  const child = (node, name) => [...node.children].find(item => item.localName === name)?.textContent.replace(/\s+/g, ' ').trim() || '';

  async function books() {
    const page = parse(await get(`${KIWIX}/catalog/v2/entries?count=-1`, {type: 'text'}));
    return [...page.getElementsByTagName('entry')].map(entry => {
      const url = inside([...entry.getElementsByTagName('link')].find(link => link.getAttribute('type') === 'text/html')?.getAttribute('href') || '');
      return {id: url.split('/').pop(), title: child(entry, 'title'), summary: child(entry, 'summary'),
        languages: child(entry, 'language').split(',').map(value => value.trim()).filter(Boolean), url: url && reader(url)};
    }).filter(book => book.url && book.title);
  }

  // Kiwix searches the books of one language at a time, and answers 400 when none of them can be searched.
  async function inLanguage(words, language, signal, start = 1, count = 25) {
    let page;
    try {
      page = parse(await get(`${KIWIX}/search?${new URLSearchParams({pattern: words, 'books.filter.lang': language, start: String(start), pageLength: String(count), format: 'xml'})}`, {signal, type: 'text'}));
    } catch (error) {
      if (error.status === 400 || error.status === 404) return {items: [], more: false};
      // One article with "{{" in its text breaks Kiwix's whole page of results (error 500): ask again in small
      // parts, and leave out only the part that article is in.
      if (error.status !== 500 || count <= 5) throw error;
      const parts = await Promise.all([1, 6, 11, 16, 21].map(from => inLanguage(words, language, signal, from, 5).catch(again => { if (again.status !== 500) throw again; return null; })));
      const good = parts.filter(Boolean);
      if (!good.length) throw error;
      return {items: good.flatMap(part => part.items), more: good.length < parts.length || good.some(part => part.total > 25)};
    }
    const items = [...page.getElementsByTagName('item')].map(item => {
      const book = [...item.children].find(node => node.localName === 'book');
      return {title: child(item, 'title'), text: child(item, 'description').replace(/<[^>]*>/g, ''), book: book ? child(book, 'title') : '', link: inside(child(item, 'link'))};
    });
    const total = Number((page.getElementsByTagName('opensearch:totalResults')[0]?.textContent || '').replace(/\D/g, '')) || 0;  // "3,021"
    return {items, total, more: total > items.length};
  }
  // Titles that go on from what was typed ("photosy"), for words Kiwix doesn't find as whole ones.
  async function titles(words, book, signal) {
    let found;
    try { found = await get(`${KIWIX}/suggest?${new URLSearchParams({content: book.id, term: words, count: '10'})}`, {signal}); }
    catch (error) { if (error.status) return []; throw error; }
    return (Array.isArray(found) ? found : []).filter(item => item.kind === 'path' && item.path)
      .map(item => ({title: String(item.value || ''), text: '', book: book.title, link: inside(`${KIWIX}/content/${book.id}/${String(item.path).split('/').map(encodeURIComponent).join('/')}`)}));
  }
  // The article that is called just what was typed. In a big book Kiwix puts it far down its list, or leaves it out:
  // "Berlin" found lists about Berlin. Of "MOND" and "Mond", the everyday spelling comes first.
  function called(words, found) {
    const same = text => root.BothySearchMatch.fold(text).trim(), wanted = same(words), shouted = item => Number(item.title !== words && item.title === item.title.toUpperCase());
    return found.filter(item => item.link && same(item.title) === wanted).sort((a, b) => shouted(a) - shouted(b));
  }
  async function articles(words, list, lang, signal) {
    const mine = lang === 'de' ? 'deu' : 'eng';
    const languages = [...new Set(list.flatMap(book => book.languages))].sort((a, b) => Number(b === mine) - Number(a === mine)).slice(0, 4);
    const first = [...list].sort((a, b) => Number(b.languages.includes(mine)) - Number(a.languages.includes(mine))).slice(0, 8);
    const [byTitle, ...parts] = await Promise.all([Promise.all(first.map(book => titles(words, book, signal))), ...languages.map(language => inLanguage(words, language, signal))]);
    let found = {items: [], more: parts.some(part => part.more)};
    for (let n = 0; n < 25; n++) for (const part of parts) if (part.items[n]) found.items.push(part.items[n]);  // in turns, the best of each first
    if (!found.items.length) found = {items: byTitle.flat().slice(0, 20), more: false};
    const exact = called(words, byTitle.flatMap(items => called(words, items).slice(0, 2)));
    found.items = exact.map(item => found.items.find(other => other.link === item.link) || item).concat(found.items);
    const seen = new Set();
    found.items = found.items.filter(item => item.link && item.title && !seen.has(item.link) && seen.add(item.link)).map(({link, ...item}) => ({...item,
      title: /^(home|index|main page)$/i.test(item.title) ? item.book || item.title : item.title, url: reader(link)}));
    return found;
  }

  root.BothySearchLive = {own, local, media, games, books, articles};
})(window);
